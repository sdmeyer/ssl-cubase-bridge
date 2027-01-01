"""
On-screen mirror of the three controllers, for screen-recorded demos.

Every frame the bridge writes to a controller passes through out() and is decoded
into a plain state model (names, screens, lamps, rings, meters, fader positions);
a few input taps add what the hardware does on its own (a fader under the hand,
a key being pressed). A small local web server serves that state:

    http://127.0.0.1:8760/          the mirror page (also shown in the SSL Bridge app)
    http://127.0.0.1:8760/state     the state as JSON
    http://127.0.0.1:8760/events    the state, pushed on every change (Server-Sent Events,
                                    at most 30 a second)

Only 127.0.0.1 is served: nothing leaves the Mac. Nothing here can make the
bridge fail: every decoder error is swallowed.
"""

import json
import os
import threading
import time
from http.server import ThreadingHTTPServer

from core import oops
from core import httpsec
from core import key
from ui import session

PORT = int(os.environ.get("SSL_BRIDGE_MIRROR_PORT", "8760"))
UI_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web")

_lock = threading.Lock()
_changed = threading.Condition(_lock)
_version = 0


def _led_rgb(a, b):
    """UF8 / UF1 key LED colour bytes (a = g<<4 | r, b = 0xF0 | blue), 4 bits each -> 0-255"""
    def c(n):
        return int(round(((n & 0x0F) / 15.0) ** (1 / 2.2) * 255))
    return [c(a), c(a >> 4), c(b)]


# The colour each UF8 key lamp is meant to show (the colour the DAW Control page draws it in),
# from the bridge as it paints the lamp: the LED's 4-bit levels alone come out too dark on screen.
_UF8_INTENT = {}
# keys whose dim lamp still means "shown in its colour" (PLUGIN and CHANNEL on, the chosen
# encoder mode, TRIM / TOUCH / LATCH with jobs of their own): full colour, as DAW Control draws them; any other dim
# colour (a LAYER key not in use, a bypassed slot, READ / WRITE waiting, an automation mode that isn't on) is drawn dim
_DIM_SHOWN = {"PLUG-IN", "CHANNEL", "NAV", "NUDGE", "FOCUS", "TRIM", "TOUCH", "LATCH"}
_ONE_OF = set()                  # of those, the keys that hold an automation mode now: dim is off


def _to255(c):
    return [min(255, x * 2 + (x >> 6)) for x in c]


def _lamp_shown(name, a, b, decoded):
    """the colour to draw a UF8 key lamp: its own colour (as DAW Control shows it) when lit, or
    when dim but coloured on a key that shows its colour dim; else dimmed as DAW Control does"""
    want = _UF8_INTENT.get(name)
    nib = (a & 0x0F, a >> 4 & 0x0F, b & 0x0F)
    if not want or not any(nib):
        return decoded
    if max(nib) > 1:                                     # lit
        return list(want)
    if want[0] == want[1] == want[2]:                    # dim white: as the LED shows it
        return decoded
    if name in _DIM_SHOWN and name not in _ONE_OF:
        return list(want)
    return [round(x * 0.32 + 28 * 0.68) for x in want]   # dim, as DAW Control draws a dim LAYER key


def uf8_lamp(bid, rgb127, one_of=False):
    """the bridge is about to paint UF8 key `bid` in rgb127 (0-127): the colour it is meant to show.
    one_of: it holds one mode of several, so its dim lamp says that this one is off"""
    name = UF8_KEYS.get(bid)
    if name:
        (_ONE_OF.add if one_of else _ONE_OF.discard)(name)
        _UF8_INTENT[name] = _to255(rgb127)


def _text(bs):
    return "".join(chr(x) if 32 <= x < 127 else ("" if x == 0 else " ") for x in bs).rstrip()


# ------------------------------------------------------------------ UF8

UF8_KEYS = {
    0x40: "LAYER 1", 0x41: "LAYER 2", 0x42: "LAYER 3", 0x43: "QUICK 1", 0x44: "QUICK 2",
    0x45: "QUICK 3", 0x46: "360", 0x48: "SEND 1", 0x49: "SEND 2", 0x4A: "SEND 3",
    0x4B: "SEND 4", 0x4C: "SEND 5", 0x4D: "SEND 6", 0x4E: "SEND 7", 0x4F: "SEND 8",
    0x50: "PLUG-IN", 0x51: "CHANNEL", 0x52: "PAGE <", 0x53: "PAGE >", 0x54: "FLIP",
    0x58: "OFF", 0x59: "READ", 0x5A: "WRITE", 0x5B: "TRIM", 0x5C: "LATCH", 0x5D: "TOUCH",
    0x68: "V-POT", 0x69: "SOFT 1", 0x6A: "SOFT 2", 0x6B: "SOFT 3", 0x6C: "SOFT 4",
    0x6D: "SOFT 5", 0x6E: "PAN", 0x6F: "FINE", 0x70: "NORM", 0x71: "REC", 0x72: "AUTO",
    0x73: "NAV", 0x74: "NUDGE", 0x75: "FOCUS", 0x78: "BANK <", 0x79: "BANK >",
    0x7A: "ZOOM UP", 0x7B: "ZOOM LEFT", 0x7C: "ZOOM", 0x7D: "ZOOM RIGHT", 0x7E: "ZOOM DOWN",
}
_UF8_CELL = {}                       # LED cell -> ("key", bid) | ("strip", s, cls) | ("soft", s)
FADER8_MAX = 15583


def _uf8_cells():
    try:
        from protocol.uf8_global_leds import GLOBAL_LEDS
        for bid in GLOBAL_LEDS:
            _UF8_CELL[bytes.fromhex(GLOBAL_LEDS[bid]["off"][0])[3]] = ("key", bid)
    except Exception:
        oops.note()
    for s in range(8):
        for cls in range(3):
            _UF8_CELL[(0x17 - 3 * s - cls) & 0xFF] = ("strip", s, cls)
        _UF8_CELL[0x1F - s] = ("soft", s)


_uf8_cells()


def _uf8_new():
    return {
        "online": False,
        "strips": [{"name": "", "lower": "", "value": "", "readout": "", "unit": "", "number": "",
                    "type": "", "param": "", "colour": 0, "ring": 0, "ringMode": 1,
                    "meterIn": 0, "meterOut": 0, "comp": 0, "gate": 0, "fader": 0.0,
                    "touched": False, "solo": [0, 0, 0], "cut": [0, 0, 0], "sel": [0, 0, 0],
                    "soft": [0, 0, 0], "pot": 0} for _ in range(8)],
        "selMask": 0, "bank": 0,
        "keys": {name: [0, 0, 0] for name in UF8_KEYS.values()},
        "pressed": [],
    }


def _uf8_out(st, f):
    op = f[1]
    if op == 0x66 and len(f) >= 5:
        zone = f[3]
        if f[2] == 0x21 and len(f) >= 21:                           # meters: in, out per strip
            if f[3] == 0x09 and len(f) < 64:                        # (not the 64-byte heartbeat)
                lv = f[4:20]
                for s in range(8):
                    st["strips"][s]["meterIn"], st["strips"][s]["meterOut"] = lv[2 * s], lv[2 * s + 1]
            return True
        if zone == 0x0B:
            st["strips"][f[4]]["name"] = _text(f[5:-1])
        elif zone == 0x0E:
            key = "lower" if f[2] == 0x09 else "value"
            st["strips"][f[4]][key] = _text(f[5:-1]) if key == "value" else _text(f[5:-1])
            if key == "value":
                st["strips"][f[4]]["valueRaw"] = "".join(chr(x) if 32 <= x < 127 else " " for x in f[5:-1])
        elif zone == 0x0C:
            st["strips"][f[4]]["readout"] = _text(f[5:11])
            st["strips"][f[4]]["unit"] = _text(f[11:13])
        elif zone == 0x14:
            st["strips"][f[4]]["number"] = _text(f[5:-1]).strip()
        elif zone == 0x17:
            st["strips"][f[4]]["type"] = _text(f[5:-1])
        elif zone == 0x04 and f[2] >= 2 and f[4] < 8:
            st["strips"][f[4]]["param"] = _text(f[5:-1]).strip()
        elif zone == 0x18:
            for s in range(8):
                st["strips"][s]["colour"] = f[4 + s]
        elif zone == 0x0F:
            for s in range(8):
                st["strips"][s]["ring"] = f[4 + 2 * s]
        elif zone == 0x0D:
            for s in range(8):
                st["strips"][s]["ringMode"] = f[4 + s]
        elif zone == 0x06:
            st["selMask"] = f[4] | (f[5] << 8)
        elif zone in (0x15, 0x16) and f[2] == 0x09:
            for s in range(8):
                st["strips"][s]["comp" if zone == 0x15 else "gate"] = f[4 + s]
        else:
            return False
        return True
    if op == 0x1E and len(f) >= 6 and f[3] < 8:
        st["strips"][f[3]]["fader"] = min(1.0, ((f[4] & 0x7F) | ((f[5] & 0x7F) << 7)) / FADER8_MAX)
        return True
    if op == 0x38 and len(f) >= 7:
        where = _UF8_CELL.get(f[3])
        if not where:
            return False
        rgb = _led_rgb(f[5], f[6])
        if where[0] == "key":
            name = UF8_KEYS.get(where[1])
            if name:
                st["keys"][name] = _lamp_shown(name, f[5], f[6], rgb)
        elif where[0] == "strip":
            st["strips"][where[1]][("solo", "cut", "sel")[where[2]]] = rgb
        else:
            st["strips"][where[1]]["soft"] = rgb
        return True
    return False


# ------------------------------------------------------------------ UF1

UF1_KEYS = {
    0x08: "POT", 0x09: "V1", 0x0A: "V2", 0x0B: "V3", 0x0C: "V4", 0x0D: "CHANNEL", 0x18: "CH SOFT",
    0x19: "SOFT 1", 0x1A: "SOFT 2", 0x1B: "SOFT 3", 0x1C: "SOFT 4", 0x1D: "SOLO", 0x1E: "CUT",
    0x1F: "SEL", 0x20: "MODE", 0x21: "BANK <", 0x22: "5-8", 0x23: "BANK >", 0x24: "<",
    0x25: "360", 0x26: ">", 0x27: "SCRUB", 0x28: "NAV UP", 0x29: "NAV LEFT", 0x2A: "NAV",
    0x2B: "NAV RIGHT", 0x2C: "NAV DOWN", 0x30: "T <", 0x31: "T >", 0x32: "CYCLE",
    0x33: "CLICK", 0x34: "1", 0x35: "2", 0x36: "SHIFT", 0x38: "FLIP", 0x39: "MASTER",
    0x3A: "REW", 0x3B: "FWD", 0x3C: "STOP", 0x3D: "PLAY", 0x3E: "REC",
}
_SEG_CHAR = {}


def _uf1_segs():
    try:
        from protocol import uf1_protocol as F
        for ch, v in F._SEG.items():
            if v not in _SEG_CHAR or ch.isdigit():
                _SEG_CHAR[v] = ch
    except Exception:
        oops.note()
    _SEG_CHAR[0] = " "


_uf1_segs()


def _uf1_new():
    return {
        "online": False, "name": "", "value": "", "db": "", "number": "", "type": "", "chSoft": "",
        "colour": 0, "active": False, "bar": 0, "barStyle": 1,
        "meter": [0, 0], "peak": [0, 0], "comp": 0, "gate": 0,
        "clock": "", "lines": ["", "", "", ""], "bars": [[0, 3]] * 4, "soft": ["", "", "", ""],
        "softHL": 0, "header": [""] * 8, "eq": [], "fader": 0.0, "touched": False,
        "keys": {name: [0, 0, 0] for name in UF1_KEYS.values()}, "on": {}, "pressed": [],
    }


def _seg_text(payload):
    out = ""
    for b in payload[1:11]:
        ch = _SEG_CHAR.get(b >> 1, "?") if b >> 1 else " "
        out += ch
        if b & 1:
            out += "."
    return out


def _uf1_out(st, f):
    op = f[1]
    if op == 0x67 and len(f) >= 6:
        addr, p = (f[3] << 8) | f[4], f[5:-1]
        txt = _text(p[1:]) if p else ""
        if addr == 0x000B:
            st["name"] = txt
        elif addr == 0x000E:
            st["value"] = "".join(chr(x) if 32 <= x < 127 else " " for x in p[1:]).rstrip()
        elif addr == 0x000C:
            st["db"] = txt
        elif addr == 0x0014:
            st["number"] = txt.strip()
        elif addr == 0x0017:
            st["type"] = txt
        elif addr == 0x0004:
            st["chSoft"] = txt
        elif addr == 0x0018 and p:
            st["colour"] = p[0]
        elif addr == 0x0006 and p:
            st["active"] = bool(p[0])
        elif addr == 0x000F and p:
            st["bar"] = p[0] - 256 if p[0] > 127 else p[0]
        elif addr == 0x000D and p:
            st["barStyle"] = p[0]
        elif addr == 0x0009 and len(p) >= 2:
            st["meter"] = [p[0], p[1]]
        elif addr == 0x000A and len(p) >= 2:
            st["peak"] = [p[0], p[1]]
        elif addr == 0x0015 and p:
            st["comp"] = p[0]
        elif addr == 0x0016 and p:
            st["gate"] = p[0]
        elif addr == 0x0119:
            st["clock"] = _seg_text(p)
        elif addr == 0x010E and p and p[0] < 4:
            st["lines"][p[0]] = "".join(chr(x) if 32 <= x < 127 else " " for x in p[1:]).rstrip()
        elif addr == 0x010F and len(p) >= 8:
            st["bars"] = [[p[2 * i] - 256 if p[2 * i] > 127 else p[2 * i], st["bars"][i][1]] for i in range(4)]
        elif addr == 0x010D and len(p) >= 4:
            st["bars"] = [[st["bars"][i][0], p[i]] for i in range(4)]
        elif addr == 0x0104 and p and p[0] < 4:
            st["soft"][p[0]] = txt
        elif addr == 0x0102 and p:
            st["softHL"] = p[0]
        elif addr == 0x011C and len(p) >= 1:
            raw = p[1:]
            st["header"] = [_text(raw[i * 25:(i + 1) * 25]) for i in range(8)]
        elif addr == 0x0122 and len(p) > 100:            # [00 01] + column heights, 100 = 0 dB
            st["eq"] = list(p[2:])
        elif addr == 0x0122:
            pass
        else:
            return False
        return True
    if op == 0x1E and len(f) >= 7:
        st["fader"] = min(1.0, (f[4] | (f[5] << 8)) / 0x7FFF)
        return True
    if op in (0x38, 0x3B) and len(f) >= 7:
        name = UF1_KEYS.get(f[3] + 0x18)
        if not name:
            return False
        if op == 0x3B:
            st["on"][name] = bool(f[5])
            if not f[5]:
                st["keys"][name] = [0, 0, 0]
        else:
            st["keys"][name] = _led_rgb(f[5], f[6]) if st["on"].get(name, True) else [0, 0, 0]
        return True
    return False


# ------------------------------------------------------------------ UC1

def _uc1_new():
    return {
        "online": False, "label": "", "csName": "", "bcName": "", "csReadout": "", "bcReadout": "",
        "colour": 0, "mode": 1, "header": "", "sub": "", "lcdValue": "", "unit": "", "presets": [],
        "arc": 0, "routing": 0, "gr": 0.0, "number": "", "rings": {}, "keys": {}, "meterIn": [0, 0],
        "meterOut": [0, 0], "grComp": [0] * 5, "grGate": [0] * 5, "pressed": [], "turned": {},
    }


_uc1_sel = {}        # (b5, cell) -> bank-1 state
_uc1_bri = {}        # (b5, cell) -> bank-2 brightness
_UC1_SEG_BITS = {}   # 7-seg pattern -> digit


def _uc1_tables():
    try:
        from protocol import uc1_protocol as U
        for d, bits in enumerate(U._DIGITS):
            _UC1_SEG_BITS[bits] = str(d)
        return U
    except Exception:
        return None


_U = _uc1_tables()
UC1_KNOB_NAMES = {v: k for k, v in (_U.KNOB.items() if _U else [])}
UC1_BTN_NAMES = {v: k for k, v in (_U.BTN.items() if _U else [])}


def _uc1_level(key):
    if key in _uc1_bri:
        return _uc1_bri[key] / 255.0 if (_uc1_sel.get(key, 1) or _uc1_bri[key] < 0xFF) else 0.0
    return 1.0 if _uc1_sel.get(key) else 0.0


def _uc1_derive(st):
    U = _U
    if not U:
        return
    for knob, (cells, _) in U.RING_CELLS.items():
        out = []
        for i, c in enumerate(cells):
            b5 = U._BC_RELEASE_B5[i] if knob == 0x11 else U.ring_b5(knob)
            out.append(round(_uc1_level((b5, c)), 2))
        st["rings"][UC1_KNOB_NAMES.get(knob, str(knob))] = out
    for bid, (bank, cell) in U.LED_CELL.items():
        b5 = 0x01 if bid in U._DYN else 0x00 if bid in U._EQ else 0x01
        st["keys"][UC1_BTN_NAMES.get(bid, str(bid))] = round(_uc1_level((b5, cell)), 2)
    for name, cell in (("ROUTING", U.CELL_ROUTING_DOT), ("PRESETS", U.CELL_PRESETS_DOT), ("BC", U.CELL_BC_DOT)):
        st["keys"][name + " DOT"] = round(_uc1_level((0x01, cell)), 2)
    st["grComp"] = [round(_uc1_level((0x01, U.GR_COMP_CELL + i)), 2) for i in range(5)]
    st["grGate"] = [round(_uc1_level((0x01, U.GR_GATE_CELL + i)), 2) for i in range(5)]

    def meter(base, b5):
        lv = [0, 0]
        for i in range(16):
            for side in (0, 1):
                if _uc1_sel.get((b5, base + 2 * i + side)):
                    lv[side] = i + 1
        return lv
    st["meterIn"] = meter(0xA0, 0x00)
    st["meterOut"] = meter(0x18, 0x01)
    num = ""
    for base in (0x00, 0x08, 0x10):
        bits = sum((1 << s) for s in range(7) if _uc1_sel.get((0x00, base + s)))
        num += _UC1_SEG_BITS.get(bits, " ") if bits else " "
    st["number"] = num.strip()


def _uc1_out(st, f):
    op = f[1]
    if op == 0x13 and len(f) >= 7:
        bank, cell, b5, state = f[3], f[4], f[5], f[6]
        (_uc1_sel if bank == 0x01 else _uc1_bri)[(b5, cell)] = state
        st["_dirty"] = True
        return True
    if op == 0x5B and len(f) >= 6:
        st["gr"] = ((f[3] << 8) | f[4]) / 10.0
        return True
    if op == 0x66 and len(f) >= 4:
        d = f[3:-1]
        zone, body = d[0], d[1:]
        if zone == 0x00 and len(body) >= 1:
            st["mode"] = body[0]
        elif zone == 0x01:
            st["label"] = st["header"] = "".join(chr(x) for x in body if 32 <= x < 256).strip()
        elif zone == 0x02 and len(body) >= 36:
            st["csName"] = _text(body[12:24]).strip()
        elif zone == 0x04 and len(body) >= 42:
            st["bcName"] = _text(body[14:28]).strip()
            st["bcPrev"], st["bcNext"] = _text(body[0:14]).strip(), _text(body[28:42]).strip()
        elif zone == 0x03:
            st["csReadout"] = _text(body)
        elif zone == 0x05:
            st["bcReadout"] = _text(body)
        elif zone == 0x07:
            st["sub"] = "".join(chr(x) for x in body if 32 <= x < 256).strip()
        elif zone == 0x0E:
            st["lcdValue"] = _text(body).strip()
        elif zone == 0x0F:
            st["unit"] = _text(body).strip()
        elif zone == 0x06:
            st["presets"] = [_text(body[i * 15:(i + 1) * 15]).strip() for i in range(5)]
        elif zone == 0x0A and body:
            st["routing"] = body[0]
        elif zone == 0x0D and len(body) >= 3:
            n = bin(body[0]).count("1") + bin(body[1]).count("1") + bin(body[2] & 0x0F).count("1")
            st["arc"] = n / 23.0
        elif zone == 0x11 and body:
            st["colour"] = body[0]
        else:
            return False
        return True
    return False


# ------------------------------------------------------------------ state

STATE = {"transport": {"clock": "", "lit": []}, "uf8": _uf8_new(), "uf1": _uf1_new(), "uc1": _uc1_new(), "track": "", "bridge": {"version": "", "started": 0}}
_DECODE = {"UF8": ("uf8", _uf8_out), "UF1": ("uf1", _uf1_out), "UC1": ("uc1", _uc1_out)}
_press_until = {}


def _bump():
    global _version
    _version += 1
    _changed.notify_all()


def out(dev_name, frame):
    """a frame that went to a controller"""
    try:
        key, dec = _DECODE[dev_name]
        f = bytes(frame)
        if len(f) < 3 or f[0] != 0xFF:
            return
        with _lock:
            st = STATE[key]
            st["online"] = True
            if dec(st, f):
                if key == "uc1" and st.pop("_dirty", False):
                    _uc1_derive(st)
                _bump()
    except Exception:
        oops.note()


def lights(state):
    """'awake', 'dimmed' or 'asleep': shown in the app's bar (the mirror itself stays lit,
    so a recording never goes dark)"""
    try:
        with _lock:
            STATE["bridge"]["lights"] = state
            _bump()
    except Exception:
        oops.note()


def refused(dev_name, on):
    """a controller that is there but refuses the start-up handshake: the app says what to do"""
    try:
        key = _DECODE[dev_name][0]
        with _lock:
            stuck = STATE["bridge"].setdefault("refused", [])
            if on and key not in stuck:
                stuck.append(key)
            elif not on and key in stuck:
                stuck.remove(key)
            _bump()
    except Exception:
        oops.note()


def online(dev_name, on):
    try:
        key = _DECODE[dev_name][0]
        with _lock:
            if not on:
                STATE[key] = {"uf8": _uf8_new, "uf1": _uf1_new, "uc1": _uc1_new}[key]()
                if key == "uc1":
                    _uc1_sel.clear()
                    _uc1_bri.clear()
            STATE[key]["online"] = on
            _bump()
    except Exception:
        oops.note()


def fader(dev_name, strip, norm, touched=None):
    """a fader moved by hand (the bridge sends no frame for that)"""
    try:
        with _lock:
            if dev_name == "UF8":
                s = STATE["uf8"]["strips"][strip]
                s["fader"] = max(0.0, min(1.0, norm))
                if touched is not None:
                    s["touched"] = touched
            elif dev_name == "UF1":
                STATE["uf1"]["fader"] = max(0.0, min(1.0, norm))
                if touched is not None:
                    STATE["uf1"]["touched"] = touched
            _bump()
    except Exception:
        oops.note()


def touch(dev_name, strip, on):
    try:
        with _lock:
            if dev_name == "UF8":
                STATE["uf8"]["strips"][strip]["touched"] = on
            else:
                STATE["uf1"]["touched"] = on
            if on:
                _hand("uf8" if dev_name == "UF8" else "uf1", "fader", strip)
            _bump()
    except Exception:
        oops.note()


_hand_seq = [0]


def _hand(key, kind, ident):
    """the last control a hand used (under _lock): the mapping pages select it (touch to select)"""
    _hand_seq[0] += 1
    h = {"seq": _hand_seq[0], "dev": key, "kind": kind, "id": ident, "t": time.time()}
    if key == "uf1" and STATE["uf1"].get("usermode"):
        h["user"] = STATE["uf1"]["usermode"]
    STATE["bridge"]["hand"] = h


def uf1_mode(uset, page):
    """the UF1's USER mode (0-2) and V-Pot page, or uset None outside USER 1-3"""
    try:
        with _lock:
            STATE["uf1"]["usermode"] = None if uset is None else [uset, page]
            _bump()
    except Exception:
        oops.note()


def press(dev_name, ident, pressed):
    """a key held down: the page outlines it (keys light only when Cubase says so)"""
    try:
        key = _DECODE[dev_name][0]
        names = {"uf8": UF8_KEYS, "uf1": UF1_KEYS, "uc1": UC1_BTN_NAMES}[key]
        name = names.get(ident)
        if name is None and key == "uf8" and 0x20 <= ident <= 0x37:
            s, cls = divmod(ident - 0x20, 3)
            name = "%s %d" % (("SOLO", "CUT", "SEL")[cls], s + 1)
        elif name is None and key == "uf8" and 0x18 <= ident <= 0x1F:
            name = "SOFT %d" % (ident - 0x17) + " STRIP"
        elif name is None and key == "uf8" and 0x08 <= ident <= 0x0F:
            name = "VPOT %d" % (ident - 0x07)
        if name is None:
            name = "0x%02X" % ident
        with _lock:
            lst = STATE[key]["pressed"]
            if pressed:
                _hand(key, "key", ident)
            if pressed and name not in lst:
                lst.append(name)
            elif not pressed and name in lst:
                lst.remove(name)
            _bump()
    except Exception:
        oops.note()


def turned(dev_name, ident):
    """a pot / knob turned: the page lights its cap briefly"""
    try:
        key = _DECODE[dev_name][0]
        with _lock:
            h = STATE["bridge"].get("hand")
            if not (h and h["dev"] == key and h["kind"] == "pot" and h["id"] == ident and time.time() - h["t"] < 0.4):
                _hand(key, "pot", ident)       # a new turn (not every step of the same one)
            elif h:
                h["t"] = time.time()
            if key == "uc1":
                STATE["uc1"]["turned"][UC1_KNOB_NAMES.get(ident, str(ident))] = time.time()
            elif key == "uf8" and ident < 8:
                STATE["uf8"]["strips"][ident]["pot"] = time.time()
            else:
                STATE["uf1"].setdefault("turned", {})[str(ident)] = time.time()
            _bump()
    except Exception:
        oops.note()


def uf8_bank(n):
    """the soft-key bank SOFT 1-5 (6-10: with SHIFT) has on the top soft keys (0: none), for DAW Control"""
    try:
        with _lock:
            if STATE["uf8"].get("bank") != n:
                STATE["uf8"]["bank"] = n
                _bump()
    except Exception:
        oops.note()


def uf1_user(names):
    """what USER 1-3's 24 V-Pots are mapped to in Cubase ("" = nothing), for Key Mapping"""
    try:
        with _lock:
            if STATE["uf1"].get("user") != names:
                STATE["uf1"]["user"] = list(names)
                _bump()
    except Exception:
        oops.note()


def track(name):
    """the track selected in Cubase, its whole name (24 characters at most), whatever the screens show and whichever page
    is open. From the UC1's script. Bridge Rack reads it from /state"""
    try:
        with _lock:
            if STATE["track"] != name:
                STATE["track"] = name
                _bump()
    except Exception:
        oops.note()


def transport(clock=None, lit=None):
    """Cubase's time (the UF1's display bytes) and the transport keys it lights, from the UF1's
    script: it runs in Cubase whether or not a UF1 is connected"""
    try:
        with _lock:
            t = STATE["transport"]
            if clock is not None:
                t["clock"] = _seg_text(clock)
            if lit is not None:
                t["lit"] = list(lit)
            _bump()
    except Exception:
        oops.note()


def cubase(scripts):
    """the Cubase scripts' state (services/scriptcheck.py): unit -> ok / old / none"""
    try:
        with _lock:
            if STATE.get("cubase", {}).get("scripts") != scripts:
                STATE["cubase"] = {"scripts": dict(scripts)}
                _bump()
    except Exception:
        oops.note()


DIAG = None                     # set by ssl_bridge.py: what Copy diagnostics asks the bridge for


def diag():
    """{"errors": {...}, "scripts": {unit: {...}}, "usb": {unit: {...}}}: counts only, no names"""
    try:
        return DIAG() if DIAG else {}
    except Exception:
        oops.note()
        return {}


def snapshot():
    with _lock:
        return json.dumps(STATE, separators=(",", ":")), _version


# ------------------------------------------------------------------ server

class _Handler(httpsec.Handler):
    def _send(self, code, ctype, body):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        httpsec.cors(self)                            # local pages only (core/httpsec.py)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _session(self, method):
        """session recording, playback files and export (ui/session.py)"""
        try:
            from ui import session
            path, _, query = self.path.partition("?")
            r = session.handle(method, path, query)
        except Exception as e:
            r = (500, "application/json", json.dumps({"message": str(e)}).encode())
        if r is None:
            return False
        self._send(*r)
        return True

    def do_POST(self):
        if not httpsec.may_change(self.headers):      # another web site, or a DNS name for us
            self._send(403, "text/plain", b"forbidden")
            return
        if not key.ok(self.headers, self.path):       # a program on this Mac without the key (core/key.py)
            self._send(401, "text/plain", b"key")
            return
        if self.path.startswith("/mixer/"):          # the app's Mixer view (services/mixer.py)
            try:
                from services import mixer
                n = httpsec.body_length(self.headers)
                if n is None:
                    self._send(413, "text/plain", b"too large")
                    return
                self._send(*mixer.handle(self.path.split("?")[0], self.rfile.read(n) if n else b""))
            except Exception as e:
                self._send(500, "application/json", json.dumps({"message": str(e)}).encode())
            return
        if not self._session("POST"):
            self._send(404, "text/plain", b"not found")

    def do_GET(self):
        path = self.path.split("?")[0]
        if not httpsec.may_read(self.headers):
            self._send(403, "text/plain", b"forbidden")
            return
        if (path in ("/state", "/diag", "/events") or path.startswith("/mixer/") or session.owns(path)) and not key.ok(self.headers, self.path):
            self._send(401, "text/plain", b"key")
            return
        if self._session("GET"):
            return
        if path == "/state":
            self._send(200, "application/json", snapshot()[0].encode())
        elif path == "/diag":                         # the app's Copy diagnostics
            self._send(200, "application/json", json.dumps(diag()).encode())
        elif path == "/mixer/plugins":                # the Mixer's plug-in browser (services/mixer.py)
            try:
                from services import mixer
                self._send(200, "application/json", json.dumps(mixer.catalogue()).encode())
            except Exception as e:
                self._send(500, "application/json", json.dumps({"message": str(e)}).encode())
        elif path == "/events":
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            httpsec.cors(self)
            self.end_headers()
            seen = -1
            try:
                while True:
                    with _lock:
                        if _version == seen:
                            _changed.wait(1.0)
                    body, v = snapshot()
                    if v != seen:
                        seen = v
                        self.wfile.write(b"data: " + body.encode() + b"\n\n")
                    else:
                        self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
                    time.sleep(1 / 30)
            except Exception:
                return
        else:
            name = "index.html" if path in ("/", "") else path.lstrip("/")
            full = httpsec.inside(UI_DIR, name)
            if not full or not os.path.isfile(full):
                self._send(404, "text/plain", b"not found")
                return
            ctype = {"html": "text/html; charset=utf-8", "js": "text/javascript",
                     "css": "text/css", "svg": "image/svg+xml", "png": "image/png", "woff2": "font/woff2", "otf": "font/otf"}.get(full.rsplit(".", 1)[-1], "application/octet-stream")
            with open(full, "rb") as fh:
                self._send(200, ctype, fh.read())


_server = None


def start(version=""):
    global _server
    STATE["bridge"] = {"version": version, "started": time.time()}
    try:
        _server = ThreadingHTTPServer(("127.0.0.1", PORT), _Handler)
        _server.daemon_threads = True
        threading.Thread(target=_server.serve_forever, name="mirror", daemon=True).start()
        return True
    except Exception as e:
        try:
            from core.common import log
            log("mirror: not started (%s)" % e)
        except Exception:
            pass
        return False
