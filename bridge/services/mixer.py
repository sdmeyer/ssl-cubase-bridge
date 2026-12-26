"""
The app's Mixer view (ui/web/mixer.html).

The UF8 script (cubase/src/UF8/190_mixer_feed.js) tells us about the eight strips the UF8
shows: volume, pan and sends 1-8 always (SysEx 50); while the Mixer page is open also each
strip's inserts (51), the controls of the insert shown on it (52: the UC1's knob numbers, the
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
  bypass  strip slot    insert on / off
  turn    strip knob steps   a control of the shown insert (steps +-1 = 0.5 %, the script
                        steps on until the plug-in's value text changes)
  key     strip key     a switch of the shown insert (SSL's maps)
  set     strip field value  0 volume, 1 pan, 2-9 sends 1-8 (value 0..1)
  load    strip slot uid    put that plug-in into the slot (Cubase 15.0.20+: its Plugin Manager);
                        the result comes back as STATE["mixer"]["load"]
  remove  strip slot   take the plug-in out of the slot (answer as for load)
  catalogue  strip      ask Cubase for its plug-in list (kept in cubase_plugins.json)
  probe   strip slot action [uid]   the Plugin Manager test: 0 read, 1 load, 2 clear (empty ID),
                        3 clear (effect type); its log goes to probes/<time> plugin manager.txt
GET /mixer/plugins: the plug-ins the browser offers (see catalogue()).
"""

import json
import math
import os
import re
import threading
import time

from services import eq_curve, plugin_names
from ui import mirror
from core import paths as _paths

DEV = 0x38                     # the UF8 script's SysEx device byte
OPEN_FOR = 6.0
SENDS = 8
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


def _strip():
    return {"name": "", "colour": [0, 0, 0], "number": "",
            "vol": [0.0, ""], "pan": [0.5, ""], "sends": [[0.0, "", ""] for _ in range(SENDS)],
            "inserts": [], "shown": 0, "controls": {}, "keys": {}, "eq": None,
            "level": -60.0, "gr": None, "solo": False, "cut": False, "sel": False}


mirror.STATE["mixer"] = {"open": False, "plugin_mode": True, "strips": [_strip() for _ in range(8)],
                         "probe": None, "load": None, "catalogue": None}
_probe = None                  # the test log being written: {"title", "lines"}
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
        pass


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
    """a SysEx 50-5D from the UF8 script: strip s, payload data"""
    if 0x56 <= cmd <= 0x5D and cmd != 0x5A:
        return _plugin_manager(cmd, _text(data))
    if not 0 <= s < 8:
        return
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
                ins.append({"slot": int(f[0]), "kind": f[1], "on": f[2] == "1", "mapped": f[3] == "1",
                            "name": name, "short": short or name, "cid": cid.upper()})
        _scan_unknown(s, ins)

    def apply(st):
        m = st["strips"][s]
        if cmd == 0x55:
            st["plugin_mode"] = bool(data and data[0])
        elif cmd == 0x50 and len(data) >= 3 and data[0] < 2 + SENDS:
            v, t = ((data[1] << 7) | data[2]) / 16383.0, _text(data[3:])
            if data[0] == 0:
                m["vol"] = [v, t]
            elif data[0] == 1:
                m["pan"] = [v, t]
            else:
                m["sends"][data[0] - 2][:2] = [v, t]
        elif cmd == 0x51:
            m["inserts"] = ins
        elif cmd == 0x52 and data:
            controls, keys = {}, {}
            for row in _text(data[1:]).split("|"):
                f = row.split("~")
                if len(f) == 2 and f[0][:1] == "b" and f[0][1:].isdigit():
                    keys[f[0][1:]] = f[1] == "1"
                elif len(f) >= 3 and f[0].isdigit():
                    try:
                        v = int(f[1]) / 1000.0
                    except ValueError:
                        v = 0.0
                    controls[f[0]] = [v, f[2], f[3] if len(f) > 3 else ""]
            m["shown"], m["controls"], m["keys"] = data[0], controls, keys
        elif cmd == 0x53 and data and data[0] < SENDS:
            m["sends"][data[0]][2] = _text(data[1:])
        elif cmd == 0x54:
            m["eq"] = _curve(data)
        elif cmd == 0x5A and len(data) >= 2:
            st["load"] = {"strip": s, "slot": data[0], "ok": bool(data[1]), "text": _text(data[2:]), "t": time.time()}
    _update(apply)


# ---------------------------------------------------------------- the Plugin Manager
from core import paths
PROBES = os.path.join(paths.ROOT, "probes")                  # the Plugin Manager test logs
CUBASE_LIST = os.path.join(paths.ROOT, "cubase_plugins.json")  # Cubase's plug-in list, as it last sent it


def _hex(u):
    return re.sub(r"[^0-9A-F]", "", str(u or "").upper())


def _plugin_manager(cmd, text):
    """the test log (56 begin, 57 line, 59 end) and Cubase's plug-in list (5B begin, 5C entry,
    5D end); 58 continues the last line of either"""
    global _probe, _list, _stream
    text = re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m.group(1), 16)), text)   # the script escapes non-ASCII (and tabs)
    if cmd == 0x56:
        _probe, _stream = {"title": text, "lines": [], "t": time.strftime("%Y-%m-%d %H:%M:%S")}, "probe"
        _update(lambda st: st.__setitem__("probe", {"running": True, "title": text, "tail": [], "file": None, "summary": ""}))
    elif cmd == 0x57 and _probe is not None:
        _probe["lines"].append(text)
        _stream = "probe"
        _probe_state()
    elif cmd == 0x58:
        if _stream == "probe" and _probe and _probe["lines"]:
            _probe["lines"][-1] += text
        elif _stream == "list" and _list:
            _list[-1] += text
    elif cmd == 0x59 and _probe is not None:
        _probe_end(text)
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
        _list, _stream = None, ("probe" if _probe is not None else None)
        cat = {"taken": time.strftime("%Y-%m-%d %H:%M:%S"), "note": note, "entries": entries}
        if entries:                                      # an empty answer doesn't replace a good list
            try:
                _paths.write_json(CUBASE_LIST, cat, indent=1)
            except OSError:
                pass
        if _probe is not None:
            _probe["catalogue"] = entries
            _probe["lines"].append("Cubase's plug-in list: %d plug-ins (%s)" % (len(entries), note))
        _update(lambda st: st.__setitem__("catalogue", {"count": len(entries), "note": note, "taken": cat["taken"]}))


def _probe_state(summary="", running=True, path=None):
    tail = list(_probe["lines"][-80:]) if _probe else []
    _update(lambda st: st.__setitem__("probe", {"running": running, "title": _probe["title"] if _probe else "",
                                                "tail": tail, "file": path, "summary": summary}))


def _probe_end(summary):
    """write the log, with how Cubase's IDs compare with the library's and the VST3 folders'"""
    global _probe
    p, lines = _probe, list(_probe["lines"])
    ents = p.get("catalogue") or []
    if ents:
        try:
            from services import plugin_library, vst3_inventory
            lib = {_hex(c) for c in plugin_library.plugins()}
            inv = {_hex(x.get("cid")) for x in ((vst3_inventory.load() or {}).get("plugins") or []) if x.get("cid")}
            ids = [_hex(e["uid"]) for e in ents]
            lines += ["", "IDs: %d in Cubase's list; %d of them match the library's class IDs, %d match the VST3 folders'"
                      % (len(ids), sum(1 for u in ids if u in lib), sum(1 for u in ids if u in inv)),
                      "ID examples: " + ", ".join(e["uid"] for e in ents[:5])]
        except Exception as e:
            lines.append("ID comparison failed: %s" % e)
    lines += ["", "Result: " + summary]
    path = None
    try:
        os.makedirs(PROBES, exist_ok=True)
        path = os.path.join(PROBES, "%s plugin manager.txt" % time.strftime("%Y-%m-%d %H%M%S"))
        with open(path, "w", encoding="utf-8") as f:
            f.write("\n".join(["Plugin Manager test: " + p["title"], "Taken " + p["t"] + " by ssl_bridge", ""] + lines) + "\n")
    except OSError:
        path = None
    p["lines"] = lines
    _probe_state(summary, False, path)
    _probe = None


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
            pass
        try:
            for x in (vst3_inventory.load() or {}).get("plugins") or []:
                if x.get("cid") and x.get("kind") != "instrument":
                    add(x["cid"], x.get("name") or "", x.get("vendor") or "", x.get("category") or "", "vst3")
        except Exception:
            pass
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
    if _on:
        _last_on = time.monotonic()
        _send(0x1C, 0, 1, 1)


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
            _send(0x2E, s, it["slot"])


def _send(cmd, s, *data):
    if _uf8 is not None:
        try:
            _uf8.midi([0xF0, 0x7D, 0x55, DEV, cmd, s & 0x7F] + [int(d) & 0x7F for d in data] + [0xF7])
        except Exception:
            pass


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
    global _last_open
    s = int(a.get("strip", 0))
    if act == "open":
        _last_open = time.monotonic()
        if not _on:
            tick(force=True)
    elif not 0 <= s < 8:
        return 400, "application/json", b'{"message":"strip"}'
    elif act == "pick":
        _send(0x1D, s, _b(a.get("slot", 0)), 0)
    elif act == "bypass":
        _send(0x1D, s, _b(a.get("slot", 0)), 1)
    elif act == "turn":
        _send(0x1E, s, _b(a.get("knob", 0)), 64 + _b(a.get("steps", 0), -63, 63))
    elif act == "key":
        _send(0x1E, s, 64 + _b(a.get("key", 0), 0, 63), 64)
    elif act == "set":
        n = max(0, min(16383, int(round(float(a.get("value", 0)) * 16383))))
        _send(0x1F, s, _b(a.get("field", 0)), n >> 7, n & 0x7F)
    elif act == "load":
        uid = str(a.get("uid") or "")
        if not uid or not 1 <= int(a.get("slot", 0)) <= 16:
            return 400, "application/json", b'{"message":"slot and uid"}'
        _update(lambda st: st.__setitem__("load", {"strip": s, "slot": int(a["slot"]), "ok": None, "text": "loading", "t": time.time()}))
        _send(0x25, s, int(a["slot"]), *[ord(c) & 0x7F for c in uid[:120]])
        _burst()
    elif act == "remove":
        if not 1 <= int(a.get("slot", 0)) <= 16:
            return 400, "application/json", b'{"message":"slot"}'
        _update(lambda st: st.__setitem__("load", {"strip": s, "slot": int(a["slot"]), "ok": None, "text": "removing", "t": time.time()}))
        _send(0x27, s, int(a["slot"]))
        _burst()
    elif act == "catalogue":
        _send(0x26, s)
    elif act == "probe":
        action, uid = _b(a.get("action", 0)), str(a.get("uid") or "")
        _send(0x24, s, _b(a.get("slot", 1)), action, *[ord(c) & 0x7F for c in uid[:120]])
    else:
        return 404, "application/json", b'{"message":"unknown"}'
    return 200, "application/json", b'{"ok":true}'


def tick(force=False):
    """from the UF8's tick (~30 Hz): the feed on / off as the page comes and goes;
    names, colours, levels and gain reduction ~15 times a second while it is open"""
    global _on, _next_meter, _last_on, _last_burst
    now = time.monotonic()
    want = now - _last_open < OPEN_FOR
    if want != _on or force:
        _on = want
        _last_on = now
        _send(0x1C, 0, 1 if want else 0, 1)          # on: everything, fresh
        _update(lambda st: st.__setitem__("open", want))
    elif _on and now < _burst_until and now - _last_burst >= 0.12:
        _last_burst = _last_on = now                 # Cubase loads / removes a moment later: look again soon
        _send(0x1C, 0, 1, 0)
    elif _on and now - _last_on >= KEEP_ON:
        # again while the page is open: a script Cubase has just reloaded starts with the feed
        # off and would never hear that the page is open
        _last_on = now
        _send(0x1C, 0, 1, 0)
    if not _on or _uf8 is None or now < _next_meter:
        return
    _next_meter = now + 1 / 15.0
    try:
        from services import sslcore
        core = sslcore.get()
    except Exception:
        core = None
    u = _uf8
    rows = []
    for s in range(8):
        name = u.track_names[s] if s < len(u.track_names) else ""
        fresh = now - u.meter_t[s] < 0.5
        level = (u.meters[s] / 127.0 * 60.0 - 60.0) if fresh else -60.0
        gr = None
        if core and name:
            try:
                g = core.strip_gr(name)
                if g:
                    gr = {"comp": round(g[0], 1), "gate": round(g[1], 1)}
                else:
                    b = core.bus_gr(name)
                    if b is not None:
                        gr = {"bus": round(b, 1)}
            except Exception:
                gr = None
        lamp = [bool(u.leds.get((s, k))) for k in (0, 1, 2)]      # SOLO, CUT, SEL as Cubase lights them
        rows.append((name, list(u.colours[s]), u.numbers[s], round(level, 1), gr, lamp))

    def apply(st):
        for s, (name, col, num, level, gr, lamp) in enumerate(rows):
            m = st["strips"][s]
            m["name"], m["colour"], m["number"], m["level"], m["gr"] = name, col, num, level, gr
            m["solo"], m["cut"], m["sel"] = lamp
    _update(apply)
