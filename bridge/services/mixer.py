"""
The app's Mixer view (ui/web/mixer.html).

The UF8 script (cubase/src/UF8/190_mixer_feed.js) tells us about the eight strips the UF8
shows: volume, pan and sends 1-8 always (SysEx 50); while the Mixer page is open also each
strip's inserts (51), the controls of the insert shown on it (52: the UC1's knob numbers, the
plug-in's own value text and parameter name; bK~on for the switches SSL's maps name), the
send destinations (53), the shown insert's EQ (54, as for the UF1's graph) and whether the
UF8 is in PLUGIN mode (55: the page shows plug-in controls then, otherwise the sends).
An insert shows by the name you gave the plug-in on the Plugins page (plugin_names), if any. Levels come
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
"""

import json
import math
import threading
import time

from services import eq_curve, plugin_names
from ui import mirror

DEV = 0x38                     # the UF8 script's SysEx device byte
OPEN_FOR = 6.0
SENDS = 8
_uf8 = None
_last_open = 0.0
_on = False
_next_meter = 0.0
_lock = threading.Lock()


def _strip():
    return {"name": "", "colour": [0, 0, 0], "number": "",
            "vol": [0.0, ""], "pan": [0.5, ""], "sends": [[0.0, "", ""] for _ in range(SENDS)],
            "inserts": [], "shown": 0, "controls": {}, "keys": {}, "eq": None,
            "level": -60.0, "gr": None, "solo": False, "cut": False, "sel": False}


mirror.STATE["mixer"] = {"open": False, "plugin_mode": True, "strips": [_strip() for _ in range(8)]}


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
    """a SysEx 50-55 from the UF8 script: strip s, payload data"""
    if not 0 <= s < 8:
        return
    ins = None
    if cmd == 0x51:                     # the inserts, with your names (looked up outside the lock)
        ins = []
        for row in _text(data).split("|"):
            f = row.split("~", 4)
            if len(f) == 5 and f[0].isdigit():
                try:
                    short = plugin_names.short_for(f[4])
                except Exception:
                    short = None
                ins.append({"slot": int(f[0]), "kind": f[1], "on": f[2] == "1", "mapped": f[3] == "1",
                            "name": f[4], "short": short or f[4]})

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
    _update(apply)


def _send(cmd, s, *data):
    if _uf8 is not None:
        try:
            _uf8.midi([0xF0, 0x7D, 0x55, DEV, cmd, s & 0x7F] + [int(d) & 0x7F for d in data] + [0xF7])
        except Exception:
            pass


def handle(path, body):
    """POST /mixer/<action>: (status, content type, body)"""
    global _last_open
    try:
        a = json.loads(body.decode() or "{}") if body else {}
    except ValueError:
        a = {}
    act = path.rsplit("/", 1)[-1]
    s = int(a.get("strip", 0))
    if act == "open":
        _last_open = time.monotonic()
        if not _on:
            tick(force=True)
    elif not 0 <= s < 8:
        return 400, "application/json", b'{"message":"strip"}'
    elif act == "pick":
        _send(0x1D, s, int(a.get("slot", 0)), 0)
    elif act == "bypass":
        _send(0x1D, s, int(a.get("slot", 0)), 1)
    elif act == "turn":
        _send(0x1E, s, int(a.get("knob", 0)), 64 + max(-63, min(63, int(a.get("steps", 0)))))
    elif act == "key":
        _send(0x1E, s, 64 + int(a.get("key", 0)), 64)
    elif act == "set":
        n = max(0, min(16383, int(round(float(a.get("value", 0)) * 16383))))
        _send(0x1F, s, int(a.get("field", 0)), n >> 7, n & 0x7F)
    else:
        return 404, "application/json", b'{"message":"unknown"}'
    return 200, "application/json", b'{"ok":true}'


def tick(force=False):
    """from the UF8's tick (~30 Hz): the feed on / off as the page comes and goes;
    names, colours, levels and gain reduction ~15 times a second while it is open"""
    global _on, _next_meter
    now = time.monotonic()
    want = now - _last_open < OPEN_FOR
    if want != _on or force:
        _on = want
        _send(0x1C, 0, 1 if want else 0)
        _update(lambda st: st.__setitem__("open", want))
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
