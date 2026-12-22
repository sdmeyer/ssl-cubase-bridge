"""
Mouse-wheel emulation on macOS for the UF8 FOCUS encoder mode: one encoder
click scrolls whatever is under the mouse pointer (a plug-in knob, a list, the
project window), like SSL 360's Focus mode. Uses CoreGraphics through ctypes,
so no extra packages. macOS asks once for Accessibility permission for the
program running the bridge (Terminal, or Python for the background agent).
"""

import ctypes
import ctypes.util
import sys

from core.common import log

_cg = None
_cf = None
_warned = False


def _load():
    global _cg, _cf
    if _cg is not None or sys.platform != "darwin":
        return _cg
    try:
        _cg = ctypes.CDLL(ctypes.util.find_library("ApplicationServices"))
        _cf = ctypes.CDLL(ctypes.util.find_library("CoreFoundation"))
        # Not the variadic CGEventCreateScrollWheelEvent: variadic calls through
        # ctypes are unreliable on Apple silicon. The "2" form has fixed args.
        f = _cg.CGEventCreateScrollWheelEvent2
        f.restype = ctypes.c_void_p
        f.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_uint32,
                      ctypes.c_int32, ctypes.c_int32, ctypes.c_int32]
        _cg.CGEventPost.argtypes = [ctypes.c_uint32, ctypes.c_void_p]
        _cf.CFRelease.argtypes = [ctypes.c_void_p]
    except (OSError, AttributeError) as e:
        log("focus mode: mouse-wheel emulation unavailable (%s)" % e)
        _cg = False
    return _cg


def hscroll(direction):
    """Horizontal scroll of the window under the mouse (the project timeline,
    like Shift + mouse wheel). +1 = right."""
    from core import settings
    n = int(settings.SETTINGS["timeline_scroll"].get("lines", 4))
    if not _load():
        return
    ev = _cg.CGEventCreateScrollWheelEvent2(None, 1, 2, 0, -direction * n, 0)
    if ev:
        _cg.CGEventPost(0, ev)
        _cf.CFRelease(ev)


def scroll(lines):
    """Positive = scroll up (encoder clockwise)."""
    global _warned
    if not _load():
        if not _warned:
            _warned = True
            log("focus mode needs macOS; encoder turns ignored")
        return
    ev = _cg.CGEventCreateScrollWheelEvent2(None, 1, 1, int(lines), 0, 0)   # 1 = line units
    if ev:
        _cg.CGEventPost(0, ev)                                              # 0 = HID event tap
        _cf.CFRelease(ev)
