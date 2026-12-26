"""
Keyboard shortcuts for the UF1's user keys: a key can fire a sequence of
shortcuts into the app in front (Cubase), like SSL 360's user keys.

Written in settings.json as text, comma-separated steps:
    "cmd+s"                       one shortcut
    "cmd+k, wait 200, enter"      a sequence, with a pause in milliseconds
    ["alt+num1", "f3"]            or a list
Modifiers: cmd, shift, alt (or opt / option), ctrl. Keys: a-z, 0-9, f1-f20,
enter / return, tab, space, esc, backspace, delete, up, down, left, right, home,
end, pageup, pagedown, num0-num9, num. num+ num- num* num/ numenter num=, and
the punctuation keys , . / ; ' [ ] \\ - = `  (US key positions).

Uses CoreGraphics through ctypes, like the FOCUS mode's mouse wheel. macOS asks
once for Accessibility permission for the program running the bridge.
"""

import ctypes
import ctypes.util
import sys
import threading
import time

from core.common import log

KEYCODES = {
    "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11,
    "q": 12, "w": 13, "e": 14, "r": 15, "y": 16, "t": 17, "1": 18, "2": 19, "3": 20, "4": 21,
    "6": 22, "5": 23, "=": 24, "9": 25, "7": 26, "-": 27, "8": 28, "0": 29, "]": 30, "o": 31,
    "u": 32, "[": 33, "i": 34, "p": 35, "return": 36, "enter": 36, "l": 37, "j": 38, "'": 39,
    "k": 40, ";": 41, "\\": 42, ",": 43, "/": 44, "n": 45, "m": 46, ".": 47, "tab": 48,
    "space": 49, "`": 50, "backspace": 51, "esc": 53, "escape": 53,
    "f1": 122, "f2": 120, "f3": 99, "f4": 118, "f5": 96, "f6": 97, "f7": 98, "f8": 100,
    "f9": 101, "f10": 109, "f11": 103, "f12": 111, "f13": 105, "f14": 107, "f15": 113,
    "f16": 106, "f17": 64, "f18": 79, "f19": 80, "f20": 90,
    "home": 115, "pageup": 116, "delete": 117, "end": 119, "pagedown": 121,
    "left": 123, "right": 124, "down": 125, "up": 126,
    "num.": 65, "num*": 67, "num+": 69, "numclear": 71, "num/": 75, "numenter": 76,
    "num-": 78, "num=": 81, "num0": 82, "num1": 83, "num2": 84, "num3": 85, "num4": 86,
    "num5": 87, "num6": 88, "num7": 89, "num8": 91, "num9": 92,
}
MODS = {"shift": 0x20000, "ctrl": 0x40000, "control": 0x40000, "alt": 0x80000, "opt": 0x80000,
        "option": 0x80000, "cmd": 0x100000, "command": 0x100000}

_cg = None
_cf = None


MAX_STEPS = 64                                   # a key's sequence: at most this many steps


def parse(spec):
    """settings text or list -> [("key", code, flags) | ("wait", seconds)], or raise ValueError"""
    steps = spec if isinstance(spec, list) else str(spec).split(",")
    if len(steps) > MAX_STEPS:
        raise ValueError("more than %d steps" % MAX_STEPS)
    out = []
    for raw in steps:
        s = str(raw).strip().lower()
        if not s:
            continue
        if s.startswith("wait"):
            out.append(("wait", max(0, min(5000, int(s[4:].strip() or 100))) / 1000.0))
            continue
        parts = s.replace("num+", "numplus").split("+")   # "+" joins; the keypad + is num+
        key, flags = parts[-1].strip().replace("numplus", "num+"), 0
        for m in parts[:-1]:
            m = m.strip()
            if m not in MODS:
                raise ValueError("unknown modifier %r in %r" % (m, raw))
            flags |= MODS[m]
        if key not in KEYCODES:
            raise ValueError("unknown key %r in %r" % (key, raw))
        out.append(("key", KEYCODES[key], flags))
    return out


def _load():
    global _cg, _cf
    if _cg is not None or sys.platform != "darwin":
        return _cg
    try:
        _cg = ctypes.CDLL(ctypes.util.find_library("ApplicationServices"))
        _cf = ctypes.CDLL(ctypes.util.find_library("CoreFoundation"))
        _cg.CGEventCreateKeyboardEvent.restype = ctypes.c_void_p
        _cg.CGEventCreateKeyboardEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint16, ctypes.c_bool]
        _cg.CGEventSetFlags.argtypes = [ctypes.c_void_p, ctypes.c_uint64]
        _cg.CGEventPost.argtypes = [ctypes.c_uint32, ctypes.c_void_p]
        _cf.CFRelease.argtypes = [ctypes.c_void_p]
        try:
            trusted = ctypes.CDLL(ctypes.util.find_library("ApplicationServices")).AXIsProcessTrusted
            trusted.restype = ctypes.c_bool
            if not trusted():
                log("user keys: macOS has not allowed this program to send keystrokes yet "
                    "(System Settings > Privacy & Security > Accessibility)")
        except AttributeError:
            pass
    except (OSError, AttributeError) as e:
        log("user keys: keyboard shortcuts unavailable (%s)" % e)
        _cg = False
    return _cg


def _post(code, flags, down):
    ev = _cg.CGEventCreateKeyboardEvent(None, code, down)
    if ev:
        _cg.CGEventSetFlags(ev, flags)
        _cg.CGEventPost(0, ev)                     # 0 = HID event tap: the app in front
        _cf.CFRelease(ev)


def _run(steps):
    for st in steps:
        if st[0] == "wait":
            time.sleep(st[1])
            continue
        _, code, flags = st
        _post(code, flags, True)
        time.sleep(0.008)
        _post(code, 0, False)
        time.sleep(0.012)


def send(spec, label=""):
    """fire a shortcut sequence (in the background; waits don't hold up the surface)"""
    try:
        steps = parse(spec)
    except ValueError as e:
        log("user keys: %s: %s" % (label or "key", e))
        return False
    if not steps:
        return False
    if not _load():
        log("user keys: %s -> %s (keystrokes need macOS)" % (label or "key", spec))
        return False
    threading.Thread(target=_run, args=(steps,), daemon=True).start()
    return True
