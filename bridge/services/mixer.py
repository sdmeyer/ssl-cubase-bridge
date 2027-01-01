"""
The app's Mixer view (ui/web/mixer.html).

The page shows every channel the MixConsole shows (48 at a time), not only the UF8's eight. The UF8 script
(cubase/src/UF8/182_mixer_channels.js, 190_mixer_feed.js) tells us about them while the page is open. In its
messages strip 8 is the page's first channel (0-7 are the UF8's own): FIRST here. Name and color (SysEx 5F),
number and type (60), levels (61), volume, pan, switches and sends (50), each
channel's inserts (51), the controls of the insert shown on it (52: the UC1's knob numbers, the
plug-in's own value text and parameter name; bK~on for the switches SSL's maps name), the
send destinations (53), the shown insert's EQ (54, as for the UF1's graph) and whether the
UF8 is in PLUGIN mode (55: the page shows plug-in controls then, otherwise the sends).
An insert shows by the name you gave the plug-in on the Plugins page (plugin_names), if any. A
plug-in the library has no scan of is scanned once (SysEx 2E: its slot only, saved in scans/ as
the 360 key's scans), so the app can work out its starting map. Levels come
from the script's meters (05) and gain reduction from SSL's plug-ins (services/sslcore.py):
Cubase gives scripts no gain-reduction meter, so only SSL's channel strips and bus
compressors have one.

All of it goes into the mirror's state as STATE["mixer"], which the page reads from
http://127.0.0.1:8760/events. The page's actions come back as POST /mixer/<action> (JSON):
  open                  the page is showing (sent every 2 s; the feed stops 6 s after the last)
  pick    strip slot    show that insert on the strip
  bypass  strip slot    insert on / off (slot 0: Cubase's channel EQ)
  bank    bank          DAW Control: put soft-key bank 1-10 on the UF8 (the app's DAW Control page)
  turn    strip knob steps   a control of the shown insert (steps +-1 = 0.5 %, the script
                        steps on until the plug-in's value text changes)
  key     strip key     a switch of the shown insert (SSL's maps)
  set     strip field value  0 volume, 1 pan, 2-9 sends 1-8, 10 mute, 11 solo, 12 select (0..1)
  only    strip what    "solo": that strip alone, "cut": every mute off (as SHIFT + SOLO / CUT)
  load    strip slot uid    put that plug-in into the slot (Cubase 15.0.20+: its Plugin Manager);
                        the result comes back as STATE["mixer"]["load"]
  remove  strip slot   take the plug-in out of the slot (answer as for load)
  catalogue  strip      ask Cubase for its plug-in list (kept in cubase_plugins.json)
GET /mixer/plugins: the plug-ins the browser offers (see catalogue()).
"""

import json
import math
import os
import re
import sys
import threading
import time

from core import oops, settings
from core.common import log
from services import cubase_window, eq_curve, plugin_names, solo_mute, surface_config, views
from ui import mirror
from core import paths as _paths

DEV = 0x38                     # the UF8 script's SysEx device byte
OPEN_FOR = 6.0
FIRST, MOST = 8, 48             # the page's first channel in the script's strip numbers, and how many it has
SENDS = 8
SWITCH = 10                    # the script's fields: 10 mute, 11 solo, 12 select
SEND_ON = 13                   # the script's fields: 13-20 send 1-8 on, 21-28 pre-fader
AUTO = 29                      # 29 automation read, 30 write
CUES, CUE = 4, 31              # 31-34 cue sends 1-4, 35-38 on, 39-42 pre-fader
_uf8 = None
_last_open = 0.0
_on = False
_next_meter = 0.0
_last_on = 0.0                 # when the feed was last told "on" (it is told again every few seconds)
KEEP_ON = 3.0
_burst_until = 0.0             # after a load or removal: the strips re-read quickly for a moment
_last_burst = 0.0
BURST = 3.0
_lock = threading.Lock()
_wide = False                  # the script has channels of the page's own (it was heard for one)
_levels, _levels_t = [], 0.0   # SysEx 61, and when
_view = [0, 8]                 # the channels in the page's view: from, how many


NONE = 127                     # "shown": no insert


def _strip():
    return {"name": "", "type": "", "colour": [0, 0, 0], "number": "",
            "vol": [0.0, ""], "pan": [0.5, ""], "sends": [[0.0, "", "", False, False] for _ in range(SENDS)],
            "cues": [[0.0, "", "", False, False] for _ in range(CUES)], "input": "", "output": "", "read": False, "write": False,
            "inserts": [], "shown": NONE, "controls": {}, "keys": {}, "eq": None,
            "bc": {"slot": NONE, "controls": {}},          # the compressor in its BUS COMP section
            "more": {"controls": {}, "keys": {}}, "order": "", "sc": "", "behind": NONE,
            "level": -60.0, "gr": None, "solo": False, "cut": False, "sel": False}


mirror.STATE["mixer"] = {"open": False, "plugin_mode": True, "strips": [_strip() for _ in range(8)],
                         "load": None, "catalogue": None, "kinds": {}, "clip": None, "paste": None, "spill": None,
                         "at": 0, "wide": False}             # at: the channel the UF8 starts at (-1: none of these)
_list = None                   # Cubase's plug-in list coming in: [entries]
_stream = None                 # which of the two 0x58 continues
_scan_asked = set()            # class IDs asked for a scan this run


def attach(uf8):
    global _uf8
    _uf8 = uf8


def _text(data):
    return "".join(chr(c) for c in data if 32 <= c < 127)


def _update(fn):
    """change STATE["mixer"] under the mirror's lock and push it to the page"""
    try:
        with mirror._lock:
            fn(mirror.STATE["mixer"])
            mirror._bump()
    except Exception:
        oops.note()


def _copied(op, ok, text):
    """SysEx 59: what was copied (the page then offers to paste it), and how a paste went"""
    name, track, cid = (text.split("|") + ["", ""])[:3] if ok else ("", "", "")
    said = {"op": ("copy", "paste", "undo")[min(2, op)], "ok": ok, "name": name, "track": track, "why": "" if ok else text, "t": time.time()}
    if ok and name:
        try:
            said["name"] = plugin_names.short_for(name) or name
        except Exception:
            oops.note()
    log("UF8: %s" % ({"copy": "copied %s on '%s'", "paste": "pasted %s to '%s'", "undo": "undid the paste of %s on '%s'"}[said["op"]] % (name, track)
                     if ok else "no %s: %s" % (said["op"], text)))

    def fn(st):
        st["paste"] = said
        if op == 0 and ok:
            st["clip"] = {"name": name, "cid": cid.upper(), "track": track}
        elif op == 1 and ok:                     # pasted: no more offers (Cmd-V still does it again)
            st["clip"] = None
    _update(fn)


def _spilled(what, track):
    """SysEx 5E: a track spilled (1), everything back (0), Cubase didn't do it (2), or the script needs the MixConsole
    to be Cubase's active window (3): made so, then the script told (2F 124: it is, 123: can't be told); 4: the focus away from it and back"""
    if what == 3:
        return cubase_window.in_thread(_front)
    if what == 4:
        return cubase_window.in_thread(cubase_window.refocus)
    cubase_window.in_thread(cubase_window.go_back)
    log("UF8: %s" % ("spilled '%s'" % track if what == 1 else "every channel is back" if what == 0 else "couldn't spill '%s'" % track if track else "couldn't bring every channel back"))
    if what == 2:
        _update(lambda st: st.__setitem__("paste", {"op": "spill", "ok": False, "name": "", "track": track, "why": _why, "t": time.time()}))
    else:
        _update(lambda st: st.__setitem__("spill", track if what else None))


_why = ""                       # what the user can do about a spill that failed


def _front(tell=True):
    global _why
    sure = False
    _why = ""
    try:
        sure, _why = cubase_window.mixconsole_front(lambda: _send(0x2F, 125))
    finally:
        if tell:
            _send(0x2F, 124 if sure else 123)


def track_type(s, text):
    """the strip's track: AUDIO, INST, BUS, FX, VCA ... (the UF8's 3F)"""
    if not _wide and mirror.STATE["mixer"]["strips"][s].get("type") != text:
        _update(lambda st: st["strips"][s].__setitem__("type", text))


def _to(s):
    """the page's channel s in the script's strip numbers"""
    return s + FIRST if _wide else s


def spill(strip):
    """only this strip's track and what's connected to it, or back; 127: the selected one, 126: back.
    0-7 are the UF8's strips, the page's channels start at FIRST. With no MixConsole window Cubase does nothing: it is
    opened first, so the script needn't find that out"""
    def go():
        try:
            if strip < 126 and cubase_window.closed():
                _front(tell=False)
        finally:
            _send(0x2F, strip)
    if sys.platform == "darwin":
        cubase_window.in_thread(go)
    else:
        _send(0x2F, strip)


def _named(st, s, data):
    """SysEx 5F: a channel's color and name. The list is as long as the channels go, eight at least"""
    name = _text(data[4:]) if data[3] else ""
    L = st["strips"]
    if not st["wide"]:
        L[:] = [_strip() for _ in range(8)]
    st["wide"] = True
    while name and len(L) <= s:
        L.append(_strip())
    if s < len(L):
        if L[s]["name"] != name:                     # another track: nothing of the one before it stays
            keep = {k: L[s][k] for k in ("vol", "pan", "read", "write", "cut", "solo", "sel")}      # (these come by themselves)
            L[s] = dict(_strip(), **keep)
        L[s]["name"], L[s]["colour"] = name, [min(255, c * 2 + (c >> 6)) for c in data[:3]]
    while len(L) > FIRST and not L[-1]["name"]:
        L.pop()


def _curve(data):
    """SysEx 54 (the UF1's EQ bytes) -> 48 points of dB from 20 Hz to 20 kHz, or None"""
    try:
        on, bands = eq_curve.decode(data)
    except Exception:
        return None
    if not on or not bands:
        return None
    out = []
    for x in range(48):
        f = 20.0 * 1000 ** (x / 47.0)
        db = sum(eq_curve.band_db(b, f) for b in bands)
        out.append(round(max(-24.0, min(24.0, db if math.isfinite(db) else 0.0)), 2))
    return out


def on_script(cmd, s, data):
    """a SysEx 50-62 from the UF8 script: strip s, payload data"""
    global _wide, _levels, _levels_t
    if cmd in (0x58, 0x5B, 0x5C, 0x5D):
        return _plugin_manager(cmd, _text(data))
    if cmd == 0x59 and len(data) >= 2:  # a plug-in's settings copied, pasted, or the paste undone
        return _copied(data[0], bool(data[1]), _text(data[2:]))
    if cmd == 0x5E and data:
        return _spilled(data[0], _text(data[1:]))
    if cmd == 0x61:
        _levels, _levels_t = list(data), time.monotonic()
        return
    if s >= FIRST:
        s -= FIRST
        _wide = True
    if not 0 <= s < MOST:
        return
    if cmd == 0x5F and len(data) >= 4:
        return _update(lambda st: _named(st, s, data))
    ins = None
    if cmd == 0x51:                     # the inserts, with your names (looked up outside the lock)
        ins = []
        for row in _text(data).split("|"):
            f = row.split("~", 4)
            if len(f) == 5 and f[0].isdigit():
                name, _, cid = f[4].partition("~")       # the class ID after the name (since v0.26)
                try:
                    short = plugin_names.short_for(name)
                except Exception:
                    short = None
                ins.append({"slot": int(f[0]), "kind": f[1], "on": f[2] == "1", "mapped": f[3] in ("1", "2"),
                            "name": name, "short": short or name, "cid": cid.upper()})
                if ins[-1]["slot"] == 0:        # Cubase's own channel: before the inserts, or after them
                    ins[-1]["before"] = f[3] == "2"
        _scan_unknown(s, ins)

    def apply(st):
        if s >= len(st["strips"]):                   # its name comes first; without one it isn't there
            return
        m = st["strips"][s]
        if cmd == 0x60:
            m["number"], _, m["type"] = _text(data).partition("|")
        elif cmd == 0x50 and len(data) >= 3 and SWITCH <= data[0] < SWITCH + 3:
            m[("cut", "solo", "sel")[data[0] - SWITCH]] = data[1] >= 64
        elif cmd == 0x55:
            st["plugin_mode"] = bool(data and data[0])
        elif cmd == 0x50 and len(data) >= 3 and data[0] < 2 + SENDS:
            v, t = ((data[1] << 7) | data[2]) / 16383.0, _text(data[3:])
            if data[0] == 0:
                m["vol"] = [v, t]
            elif data[0] == 1:
                m["pan"] = [v, t]
            else:
                m["sends"][data[0] - 2][:2] = [v, t]
        elif cmd == 0x50 and len(data) >= 3 and SEND_ON <= data[0] < SEND_ON + 2 * SENDS:
            k = data[0] - SEND_ON                    # a send on, or pre-fader
            m["sends"][k % SENDS][3 + k // SENDS] = data[1] >= 64
        elif cmd == 0x50 and len(data) >= 3 and AUTO <= data[0] <= AUTO + 1:
            m["read" if data[0] == AUTO else "write"] = data[1] >= 64
        elif cmd == 0x50 and len(data) >= 3 and CUE <= data[0] < CUE + 3 * CUES:
            k = data[0] - CUE                        # a cue send: its level, on, pre-fader
            c = m["cues"][k % CUES]
            if k < CUES:
                c[:2] = [((data[1] << 7) | data[2]) / 16383.0, _text(data[3:])]
            else:
                c[2 + k // CUES] = data[1] >= 64
        elif cmd == 0x57 and data and data[0] < 2 + CUES:
            if data[0] < 2:
                m["output" if data[0] else "input"] = _text(data[1:])
            else:
                m["cues"][data[0] - 2][2] = _text(data[1:])
        elif cmd == 0x51:
            m["inserts"] = ins
        elif cmd in (0x52, 0x56, 0x62) and data:
            controls, keys, order, behind = {}, {}, ("", ""), NONE
            for row in _text(data[1:]).split("|"):
                f = row.split("~")
                if f[0] == "o" and len(f) == 3 and sorted(f[1]) == ["D", "E", "F"]:
                    order = (f[1], f[2])
                elif f[0] == "p" and len(f) == 2 and f[1].isdigit():
                    behind = int(f[1])
                elif len(f) == 2 and f[0][:1] == "b" and f[0][1:].isdigit():
                    keys[f[0][1:]] = f[1] == "1"
                elif len(f) >= 3 and f[0].isdigit():
                    try:
                        v = int(f[1]) / 1000.0
                    except ValueError:
                        v = 0.0
                    controls[f[0]] = [v, f[2], f[3] if len(f) > 3 else ""]
            if cmd == 0x52:
                m["shown"], m["controls"], m["keys"] = data[0], controls, keys
            elif cmd == 0x62:
                m["bc"] = {"slot": data[0], "controls": controls}
            else:                       # the input and output stages, the parts' order, the insert behind Cubase CS
                m["more"] = {"controls": controls, "keys": keys}
                (m["order"], m["sc"]), m["behind"] = order, behind
        elif cmd == 0x53 and data and data[0] < SENDS:
            m["sends"][data[0]][2] = _text(data[1:])
        elif cmd == 0x54:
            m["eq"] = _curve(data)
        elif cmd == 0x5A and len(data) >= 2:
            st["load"] = {"strip": s, "slot": data[0], "ok": bool(data[1]), "text": _text(data[2:]), "t": time.time()}
    _update(apply)


# ---------------------------------------------------------------- the Plugin Manager
from core import paths
CUBASE_LIST = os.path.join(paths.ROOT, "cubase_plugins.json")  # Cubase's plug-in list, as it last sent it


def _hex(u):
    return re.sub(r"[^0-9A-F]", "", str(u or "").upper())


def _plugin_manager(cmd, text):
    """Cubase's plug-in list (5B begin, 5C entry, 5D end; 58 continues the last entry)"""
    global _list, _stream
    text = re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m.group(1), 16)), text)   # the script escapes non-ASCII (and tabs)
    if cmd == 0x58:
        if _stream == "list" and _list:
            _list[-1] += text
    elif cmd == 0x5B:
        _list, _stream = [], "list"
    elif cmd == 0x5C and _list is not None:
        _list.append(text)
        _stream = "list"
    elif cmd == 0x5D and _list is not None:
        count, _, note = text.partition("\t")
        entries = []
        for row in _list:
            f = (row.split("\t") + [""] * 5)[:5]
            if f[0]:
                entries.append({"uid": f[0], "name": f[1], "vendor": f[2], "category": f[3], "collection": f[4]})
        _list, _stream = None, None
        cat = {"taken": time.strftime("%Y-%m-%d %H:%M:%S"), "note": note, "entries": entries}
        if entries:                                      # an empty answer doesn't replace a good list
            try:
                _paths.write_json(CUBASE_LIST, cat, indent=1)
            except OSError:
                pass
        _update(lambda st: st.__setitem__("catalogue", {"count": len(entries), "note": note, "taken": cat["taken"]}))


def _norm(s):
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


KIND_RULES = [("strip", r"channel ?strip|console|\bstrip\b|9099|4000|vision cs|32classic"),
              ("eq", r"\beq\b|equali|pultec|filter|eqp"),
              ("comp", r"comp|limit|dynamic|gate|expan|de-?ess|1176|la-?2a|la-?3a|fairchild|distressor|2500|clip"),
              ("fx", r"verb|delay|echo|chorus|flang|phas|mod|tremolo|lexicon|plate|space|224")]


def _kind(name, category):
    c = str(category or "").lower()
    if "eq" in c.split("|"):
        return "eq"
    if "dynamics" in c:
        return "comp"
    if any(w in c for w in ("reverb", "delay", "modulation")):
        return "fx"
    t = (str(name) + " " + c).lower()
    for k, rx in KIND_RULES:
        if re.search(rx, t):
            return k
    return "other"


def catalogue():
    """the insert plug-ins the browser offers: Cubase's own list when it has sent one (its IDs
    are what loading needs), else the library's scans and the VST3 folders (by class ID);
    with your names, makers and a kind for the colours"""
    from services import plugin_library, plugin_names, vst3_inventory
    names = plugin_names.load()
    out, by = [], {}

    def add(uid, name, vendor, category, source, instrument=False):
        k = _hex(uid) or _norm(name)
        if not k or instrument:
            return
        if k in by:
            e = by[k]
            e["vendor"] = e["vendor"] or vendor
            e["category"] = e["category"] or category
            return
        e = {"uid": uid, "name": name, "short": names.get(_hex(uid)) or "", "vendor": vendor, "category": category,
             "kind": _kind(name, category), "source": source}
        by[k] = e
        out.append(e)

    cub = None
    try:
        with open(CUBASE_LIST) as f:
            cub = json.load(f)
    except (OSError, ValueError):
        cub = None
    if cub and cub.get("entries"):
        for e in cub["entries"]:
            cat = e.get("category") or ""
            add(e["uid"], e.get("name") or "", e.get("vendor") or "", cat, "cubase",
                instrument=bool(re.search(r"instrument|synth|sampler", cat, re.I)))
    else:
        try:
            for cid, p in plugin_library.inserts().items():
                add(cid, p["name"], p.get("vendor") or "", "", "library")
        except Exception:
            oops.note()
        try:
            for x in (vst3_inventory.load() or {}).get("plugins") or []:
                if x.get("cid") and x.get("kind") != "instrument":
                    add(x["cid"], x.get("name") or "", x.get("vendor") or "", x.get("category") or "", "vst3")
        except Exception:
            oops.note()
    for e in out:                                        # fill in makers the library knows
        if not e["short"]:
            e["short"] = names.get(_hex(e["uid"])) or ""
    out.sort(key=lambda e: (e["short"] or e["name"]).lower())
    return {"source": "cubase" if cub and cub.get("entries") else "library",
            "taken": cub.get("taken") if cub else None, "plugins": out}


def _burst():
    global _burst_until
    _burst_until = time.monotonic() + BURST


def hello():
    """the UF8 script (re)started (its 7F): if the page is open, the feed again, fresh"""
    global _last_on
    global _wide
    _wide = False                                                # heard for again, if it has channels of the page's own
    _update(lambda st: st.update(clip=None, spill=None, wide=False, at=0, strips=(st["strips"] + [_strip() for _ in range(8)])[:8]))      # a script just loaded holds none of it
    if _on:
        _last_on = time.monotonic()
        _send(0x1C, 0, 1, 1, *_view)


def _scan_unknown(s, ins):
    """ask the script to scan a plug-in on the strip the library knows nothing of (once a run)"""
    want = [it for it in ins if it["cid"] and it["cid"] not in _scan_asked]
    if not want:
        return
    try:
        from services import plugin_library
        known = plugin_library.plugins()
    except Exception:
        return
    for it in want:
        _scan_asked.add(it["cid"])
        if it["cid"] not in known:
            _send(0x2E, _to(s), it["slot"])


def _send(cmd, s, *data):
    if _uf8 is not None:
        try:
            _uf8.midi([0xF0, 0x7D, 0x55, DEV, cmd, s & 0x7F] + [int(d) & 0x7F for d in data] + [0xF7])
        except Exception:
            oops.note()


def handle(path, body):
    """POST /mixer/<action>: (status, content type, body)"""
    try:
        a = json.loads(body.decode() or "{}") if body else {}
    except ValueError:
        a = {}
    if not isinstance(a, dict):
        a = {}
    try:
        return _act(path.rsplit("/", 1)[-1], a)
    except (TypeError, ValueError, OverflowError):
        return 400, "application/json", b'{"message":"bad value"}'


def _b(v, lo=0, hi=127):
    """a SysEx data byte from the page's number: always 0-127"""
    return max(lo, min(hi, int(v)))


def _act(act, a):
    global _last_open, _view
    s = int(a.get("strip", 0))
    n = len(mirror.STATE["mixer"]["strips"])
    if act == "open":
        _last_open = time.monotonic()
        view = [_b(a.get("from", 0), 0, MOST - 1), _b(a.get("many", 8), 1, MOST)]
        moved, _view = view != _view, view
        if not _on:
            tick(force=True)
        elif moved:
            _send(0x1C, 0, 1, 0, *_view)
    elif act == "view":                 # which parts the page has open: the UF8's keys for them are lit
        views.heard(a.get("open"))
    elif act == "window":               # the app: its window was hidden or quit
        views.closed()
    elif act == "spill":                # strip: that one, or back if it is the spilled one; none: back
        spill(_to(_b(a["strip"], 0, n - 1)) if "strip" in a else 126)
    elif act == "unpaste":
        _send(0x30, 0, 0, 2)
    elif act == "bank":                 # not the Mixer's: DAW Control's soft-key bank on the UF8
        ok = _uf8 is not None and _uf8.app_bank(_b(a.get("bank", 0), 0, 10))
        return 200, "application/json", json.dumps({"ok": bool(ok)}).encode()
    elif act == "channels":             # the page's own bank: from the start, or the next 48
        if _wide:
            _send(0x31, 127 if a.get("next") else 126)
    elif not 0 <= s < n:
        return 400, "application/json", b'{"message":"strip"}'
    elif act == "uf8":                  # the UF8's eight to this channel
        if _wide:
            _send(0x31, _to(s))
    elif act == "pick":                 # slot 0: Cubase's own channel; 127: back to the insert before it
        slot = _b(a.get("slot", 0))
        _send(0x1D, _to(s), slot, 0)
        if 1 <= slot <= 16 and s == _selected():
            _uc1(0x12, slot)               # the UC1 goes to it too, as when the UF8 opens it
    elif act == "cs":                   # Cubase's own channel, opened or closed on every track
        _send(0x1D, 0, 0, 2 if a.get("open") else 3)
    elif act == "only":                 # Shift-click: SOLO this strip alone, CUT every mute off
        if _uf8 is not None:
            m, i = mirror.STATE["mixer"]["strips"][s], _to(s)
            if _wide:
                solo_mute.shifted("cut" if a.get("what") == "cut" else "solo", m["name"], m["solo"], lambda what: _send(0x16, i, what))
            else:
                _uf8.solo_mute(s, "cut" if a.get("what") == "cut" else "solo")
    elif act in ("copy", "paste"):      # the settings of the plug-in in a slot
        _send(0x30, _to(s), _b(a.get("slot", 0), 0, 16), act == "paste")
    elif act == "bypass":
        _send(0x1D, _to(s), _b(a.get("slot", 0)), 1)
    elif act == "turn":
        _send(0x1E, _to(s), _b(a.get("knob", 0)), 64 + _b(a.get("steps", 0), -63, 63))
    elif act == "default":              # Cmd-click: a knob to what it is in a fresh plug-in
        _send(0x20, _to(s), _b(a.get("knob", 0)))
    elif act == "text":                 # a value typed in
        text = [ord(c) for c in str(a.get("text") or "").strip()[:24] if 32 <= ord(c) < 127]
        if not text:
            return 400, "application/json", b'{"message":"text"}'
        _send(0x21, _to(s), _b(a.get("knob", 0)), *text)
    elif act == "key":
        _send(0x1E, _to(s), 64 + _b(a.get("key", 0), 0, 63), 64)
    elif act == "set":
        v = max(0, min(16383, int(round(float(a.get("value", 0)) * 16383))))
        _send(0x1F, _to(s), _b(a.get("field", 0)), v >> 7, v & 0x7F)
    elif act == "load":
        uid = str(a.get("uid") or "")
        if not uid or not 1 <= int(a.get("slot", 0)) <= 16:
            return 400, "application/json", b'{"message":"slot and uid"}'
        _update(lambda st: st.__setitem__("load", {"strip": s, "slot": int(a["slot"]), "ok": None, "text": "loading", "t": time.time()}))
        _send(0x25, _to(s), int(a["slot"]), *[ord(c) & 0x7F for c in uid[:120]])
        _burst()
    elif act == "remove":
        if not 1 <= int(a.get("slot", 0)) <= 16:
            return 400, "application/json", b'{"message":"slot"}'
        _update(lambda st: st.__setitem__("load", {"strip": s, "slot": int(a["slot"]), "ok": None, "text": "removing", "t": time.time()}))
        _send(0x27, _to(s), int(a["slot"]))
        _burst()
    elif act == "catalogue":
        _send(0x26, _to(s))
    else:
        return 404, "application/json", b'{"message":"unknown"}'
    return 200, "application/json", b'{"ok":true}'


def _uc1(cmd, value):
    u = (getattr(_uf8, "peers", None) or {}).get("uc1")
    if u is not None:
        try:
            u.midi([0xF0, 0x7D, 0x55, 0x43, cmd, value & 0x7F, 0xF7])
        except Exception:
            oops.note()


def _selected():
    """the strip of the selected track (its SEL lamp), or None"""
    if _wide:
        return next((s for s, m in enumerate(mirror.STATE["mixer"]["strips"]) if m["sel"] and m["name"]), None)
    if _uf8 is None:
        return None
    return next((s for s in range(8) if _uf8.leds.get((s, 2))), None)


_held, _held_t = False, 0.0


def _hold_uc1(now):
    """the UC1's knobs stay on Cubase's own channel while the page is open with the selected
    track's Cubase CS open; told again now and then, for a script Cubase has just reloaded"""
    global _held, _held_t
    want = False
    s = _selected() if _on else None
    if s is not None:
        with mirror._lock:
            m = mirror.STATE["mixer"]["strips"][min(s, len(mirror.STATE["mixer"]["strips"]) - 1)]
            want = m["shown"] == 0 and any(i["slot"] == 0 for i in m["inserts"])
    if want != _held or (want and now - _held_t >= KEEP_ON):
        _held, _held_t = want, now
        _uc1(0x28, 1 if want else 0)


_told, _telling, _telling_t = None, None, 0.0


def _tell_uc1(now):
    """another track selected: the UC1 goes to the plug-ins its strip shows here, both of them. A moment later,
    since a new track makes the UC1's script start from the first ones"""
    global _told, _telling, _telling_t
    s = _selected() if _on else None
    if s is None:
        return
    with mirror._lock:
        L = mirror.STATE["mixer"]["strips"]
        m = L[min(s, len(L) - 1)]
        at = (m["name"], m["shown"], m["bc"]["slot"])
    if at == _told:
        return
    if at != _telling:
        _telling, _telling_t = at, now
    elif now - _telling_t > 0.35:
        _told = at
        for slot in at[1:]:
            if 1 <= slot <= 16:
                _uc1(0x12, slot)


def _uf8_at(names, uf8):
    """where in the page's channels the UF8's eight are, or -1"""
    uf8 = [n for n in uf8 if n]
    if not uf8:
        return -1
    return next((k for k in range(len(names) - len(uf8) + 1) if names[k:k + len(uf8)] == uf8), -1)


_kinds_for = None


def _kinds():
    """your colours for the kinds of plug-in, when the settings changed"""
    global _kinds_for
    if _kinds_for is settings.SETTINGS:
        return
    _kinds_for = settings.SETTINGS
    try:
        k = surface_config.kind_colours()
        _update(lambda st: st.__setitem__("kinds", k))
    except Exception:
        oops.note()


def tick(force=False):
    """from the UF8's tick (~30 Hz): the feed on / off as the page comes and goes;
    names, colours, levels and gain reduction ~15 times a second while it is open"""
    global _on, _next_meter, _last_on, _last_burst
    now = time.monotonic()
    want = now - _last_open < OPEN_FOR
    if want != _on or force:
        _on = want
        _last_on = now
        _send(0x1C, 0, 1 if want else 0, 1, *_view)          # on: everything, fresh
        _update(lambda st: st.__setitem__("open", want))
    elif _on and now < _burst_until and now - _last_burst >= 0.12:
        _last_burst = _last_on = now                 # Cubase loads / removes a moment later: look again soon
        _send(0x1C, 0, 1, 0, *_view)
    elif _on and now - _last_on >= KEEP_ON:
        # again while the page is open: a script Cubase has just reloaded starts with the feed
        # off and would never hear that the page is open
        _last_on = now
        _send(0x1C, 0, 1, 0, *_view)
    _hold_uc1(now)
    _tell_uc1(now)
    _kinds()
    if not _on or _uf8 is None or now < _next_meter:
        return
    _next_meter = now + 1 / 15.0
    try:
        from services import sslcore
        core = sslcore.get()
    except Exception:
        core = None
    u = _uf8

    def reduction(name):
        gr = None
        if core and name:
            try:
                g, b = core.strip_gr(name), core.bus_gr(name)
                gr = {"comp": round(g[0], 1), "gate": round(g[1], 1)} if g else {}
                if b is not None:
                    gr["bus"] = round(b, 1)
                gr = gr or None
            except Exception:
                gr = None
        return gr

    if _wide:
        names = [m["name"] for m in mirror.STATE["mixer"]["strips"]]
        fresh = now - _levels_t < 1.0
        level = [round(v / 127.0 * 60.0 - 60.0, 1) for v in _levels] if fresh else []
        gr = [reduction(n) if n else None for n in names]
        at = _uf8_at(names, u.track_names)

        def wide(st):
            for s, m in enumerate(st["strips"]):
                m["level"], m["gr"] = level[s] if s < len(level) else -60.0, gr[s] if s < len(gr) else None
            st["at"] = at
        _update(wide)
        return
    rows = []
    for s in range(8):
        name = u.track_names[s] if s < len(u.track_names) else ""
        fresh = now - u.meter_t[s] < 0.5
        level = (u.meters[s] / 127.0 * 60.0 - 60.0) if fresh else -60.0
        gr = reduction(name)
        lamp = [bool(u.leds.get((s, k))) for k in (0, 1, 2)]      # SOLO, CUT, SEL as Cubase lights them
        rows.append((name, list(u.colours[s]), u.numbers[s], round(level, 1), gr, lamp))

    def apply(st):
        for s, (name, col, num, level, gr, lamp) in enumerate(rows):
            m = st["strips"][s]
            m["name"], m["colour"], m["number"], m["level"], m["gr"] = name, col, num, level, gr
            m["solo"], m["cut"], m["sel"] = lamp
    _update(apply)
