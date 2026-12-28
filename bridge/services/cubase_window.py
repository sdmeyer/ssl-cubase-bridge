"""
Cubase's MixConsole as the active window (macOS), for the commands Cubase gives to whichever of its windows is active:
the visibility undo and Show All, which end a spill (cubase/src/UF8/197_spill.js). Seen on Cubase 16: with another app in
front, the bridge's own window say, opening the MixConsole by command shows it but doesn't make it the active one, and the
Project window gets the command. So the bridge does what a click would: Cubase to the front, its MixConsole window on top
and focused, checked by asking which window has the focus; after the command, the app that was in front comes back.

macOS does this through Accessibility (the permission scrolling and shortcut keys use) with ctypes. Without the
permission macOS is asked once to offer it, and Cubase is only brought to the front.
"""

import ctypes
import ctypes.util
import os
import re
import subprocess
import sys
import threading
import time

from core.common import log

ALLOW = ("Allow SSL Bridge in System Settings > Privacy & Security > Accessibility (macOS 27: Device Control and Data Access), "
         "so it can bring the MixConsole to the front")
UTF8 = 0x08000100
_busy = threading.Lock()
_back_to = None                 # the app that was in front: its process number


def _run(*cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=3).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


class Mac:
    """the few things asked of macOS; the tests have their own"""
    def __init__(self):
        self.ax = ctypes.CDLL(ctypes.util.find_library("ApplicationServices"))
        self.cf = ctypes.CDLL(ctypes.util.find_library("CoreFoundation"))
        P, ax, cf = ctypes.c_void_p, self.ax, self.cf
        for lib, name, res, args in (
                (ax, "AXIsProcessTrusted", ctypes.c_bool, []), (ax, "AXIsProcessTrustedWithOptions", ctypes.c_bool, [P]),
                (ax, "AXUIElementCreateApplication", P, [ctypes.c_int32]), (ax, "AXUIElementCreateSystemWide", P, []),
                (ax, "AXUIElementGetPid", ctypes.c_int32, [P, ctypes.POINTER(ctypes.c_int32)]),
                (ax, "AXUIElementCopyAttributeValue", ctypes.c_int32, [P, P, ctypes.POINTER(P)]),
                (ax, "AXUIElementSetAttributeValue", ctypes.c_int32, [P, P, P]),
                (ax, "AXUIElementPerformAction", ctypes.c_int32, [P, P]),
                (ax, "AXUIElementSetMessagingTimeout", ctypes.c_int32, [P, ctypes.c_float]),
                (cf, "CFStringCreateWithCString", P, [P, ctypes.c_char_p, ctypes.c_uint32]),
                (cf, "CFStringGetCString", ctypes.c_bool, [P, ctypes.c_char_p, ctypes.c_long, ctypes.c_uint32]),
                (cf, "CFGetTypeID", ctypes.c_ulong, [P]), (cf, "CFStringGetTypeID", ctypes.c_ulong, []),
                (cf, "CFArrayGetCount", ctypes.c_long, [P]), (cf, "CFArrayGetValueAtIndex", P, [P, ctypes.c_long]),
                (cf, "CFDictionaryCreate", P, [P, ctypes.POINTER(P), ctypes.POINTER(P), ctypes.c_long, P, P]),
                (cf, "CFRetain", P, [P]), (cf, "CFRelease", None, [P])):
            f = getattr(lib, name)
            f.restype, f.argtypes = res, args
        self.true = P.in_dll(cf, "kCFBooleanTrue")
        self.false = P.in_dll(cf, "kCFBooleanFalse")
        self.system = ax.AXUIElementCreateSystemWide()
        self.names = {}
        self.pid = None

    def _s(self, text):
        if text not in self.names:
            self.names[text] = self.cf.CFStringCreateWithCString(None, text.encode(), UTF8)
        return self.names[text]

    def _get(self, el, what):
        out = ctypes.c_void_p()
        return out.value if el and self.ax.AXUIElementCopyAttributeValue(el, self._s(what), ctypes.byref(out)) == 0 else None

    def _text(self, el, what):
        v = self._get(el, what)
        if not v:
            return ""
        buf = ctypes.create_string_buffer(1024)
        ok = self.cf.CFGetTypeID(v) == self.cf.CFStringGetTypeID() and self.cf.CFStringGetCString(v, buf, 1024, UTF8)
        self.cf.CFRelease(v)
        return buf.value.decode("utf-8", "replace") if ok else ""

    def trusted(self):
        return self.ax.AXIsProcessTrusted()

    def ask(self):                               # macOS shows its own window for it
        P = ctypes.c_void_p
        k, v = (P * 1)(P.in_dll(self.ax, "kAXTrustedCheckOptionPrompt").value), (P * 1)(self.true.value)
        d = self.cf.CFDictionaryCreate(None, k, v, 1, None, None)
        self.ax.AXIsProcessTrustedWithOptions(d)
        self.cf.CFRelease(d)

    def cubase(self):
        """its process number"""
        if self.pid:
            try:
                os.kill(self.pid, 0)             # still there (asking costs a program of its own)
                return self.pid
            except OSError:
                self.pid = None
        for line in _run("pgrep", "-il", "cubase").splitlines():
            pid, _, name = line.partition(" ")
            if re.match(r"cubase( \w+)*$", name.rsplit("/", 1)[-1].strip(), re.I) and "bridge" not in name.lower():
                self.pid = int(pid)
                return self.pid
        return None

    def front(self):
        """the process number of the app in front: from Accessibility, which is quick, else from lsappinfo"""
        el = self._get(self.system, "AXFocusedApplication") if self.trusted() else None
        if el:
            pid = ctypes.c_int32()
            ok = self.ax.AXUIElementGetPid(el, ctypes.byref(pid)) == 0
            self.cf.CFRelease(el)
            if ok and pid.value > 0:
                return pid.value
        m = re.search(r'"?pid"?\s*=\s*(\d+)', _run("lsappinfo", "info", "-only", "pid", _run("lsappinfo", "front").strip()))
        return int(m.group(1)) if m else None

    def to_front(self, pid):
        if self.trusted():
            el = self.ax.AXUIElementCreateApplication(pid)
            self.ax.AXUIElementSetAttributeValue(el, self._s("AXFrontmost"), self.true)
            self.cf.CFRelease(el)
        else:
            m = re.match(r"(.*?\.app)/", _run("ps", "-p", str(pid), "-o", "comm="))
            if m:
                _run("open", "-a", m.group(1))

    def windows(self, pid):
        """[(window, its title)], kept until let go"""
        el = self.ax.AXUIElementCreateApplication(pid)
        self.ax.AXUIElementSetMessagingTimeout(el, 1.0)
        arr, out = self._get(el, "AXWindows"), []
        if arr:
            for i in range(self.cf.CFArrayGetCount(arr)):
                w = self.cf.CFRetain(self.cf.CFArrayGetValueAtIndex(arr, i))
                out.append((w, self._text(w, "AXTitle")))
            self.cf.CFRelease(arr)
        self.cf.CFRelease(el)
        return out

    def let_go(self, windows):
        for w, _ in windows:
            self.cf.CFRelease(w)

    def focused(self, pid):
        """the title of the window with the focus"""
        el = self.ax.AXUIElementCreateApplication(pid)
        w = self._get(el, "AXFocusedWindow")
        t = self._text(w, "AXTitle")
        if w:
            self.cf.CFRelease(w)
        self.cf.CFRelease(el)
        return t

    def raise_(self, w):
        self.ax.AXUIElementSetAttributeValue(w, self._s("AXMinimized"), self.false)
        self.ax.AXUIElementPerformAction(w, self._s("AXRaise"))
        self.ax.AXUIElementSetAttributeValue(w, self._s("AXMain"), self.true)
        self.ax.AXUIElementSetAttributeValue(w, self._s("AXFocused"), self.true)


_mac = None
_asked = False


def _until(what, seconds):
    end = time.monotonic() + seconds
    while True:
        got = what()
        if got or time.monotonic() > end:
            return got
        time.sleep(0.02)


def is_mix(title):
    return "mixconsole" in title.lower()


def mixconsole_front(open_it, mac=None):
    """The MixConsole made Cubase's active window. open_it(): gives Cubase its command to open one.
    -> (True: it is, and has the focus; False: can't be told, why not: words for the user or "")"""
    global _mac, _asked, _back_to
    m = mac or _mac
    if m is None:
        if sys.platform != "darwin":
            return False, ""
        m = _mac = Mac()
    pid = m.cubase()
    if not pid:
        log("MixConsole to the front: no Cubase found")
        return False, ""
    began = time.monotonic()
    was = m.front()
    if was == pid and m.trusted() and is_mix(m.focused(pid)):
        return True, ""
    if was != pid:
        _back_to = was
    if not m.trusted():
        log("MixConsole to the front: macOS has not allowed it (Accessibility); only Cubase is")
        if not _asked:
            _asked = True
            m.ask()
        m.to_front(pid)
        _until(lambda: m.front() == pid, 1.5)
        return False, ALLOW
    m.to_front(pid)
    here = _until(lambda: m.front() == pid, 1.5)

    def find():
        ws = m.windows(pid)
        mix = [w for w in ws if is_mix(w[1])]
        if not mix:
            m.let_go(ws)
            return None
        m.let_go([w for w in ws if w is not mix[0]])
        return mix[0]
    had = find()
    if not had:
        open_it()
    w = had or _until(find, 4.0)
    if not w:
        ws = m.windows(pid)
        log("MixConsole to the front: no such window; Cubase's: %s" % (", ".join(repr(t) for _, t in ws) or "none told"))
        m.let_go(ws)
        return False, ""
    ok = False
    for _ in range(3):
        m.raise_(w[0])
        ok = _until(lambda: is_mix(m.focused(pid)), 0.7)
        if ok:
            break
    m.let_go([w])
    log("MixConsole to the front: Cubase %s, the window %s, focus %s, %d ms" % (
        "in front" if here else "NOT in front", "was open" if had else "opened", "on it" if ok else "on %r" % m.focused(pid), (time.monotonic() - began) * 1000))
    if ok:
        time.sleep(0.1)                          # Cubase takes notice in its own time
    return bool(ok and here), ""


def refocus(mac=None):
    """The focus to another of Cubase's windows and back to the MixConsole: a new focus makes Cubase tell the scripts of
    channels shown and hidden that it kept to itself."""
    m = mac or _mac
    pid = m.cubase() if m and m.trusted() else None
    if not pid:
        return
    ws = m.windows(pid)
    mix, other = [w for w in ws if is_mix(w[1])], [w for w in ws if w[1] and not is_mix(w[1])]
    if mix and other:
        m.raise_(other[0][0])
        _until(lambda: not is_mix(m.focused(pid)), 0.5)
        m.raise_(mix[0][0])
        _until(lambda: is_mix(m.focused(pid)), 0.5)
    m.let_go(ws)
    log("MixConsole: focus away and back%s" % ("" if mix and other else ": no other window for it"))


def closed(mac=None):
    """True: Cubase has no MixConsole window (nothing shown or hidden there then); False: it has, or it can't be told"""
    m = mac or _mac
    if m is None and sys.platform == "darwin":
        mixer_mac()
        m = _mac
    pid = m.cubase() if m and m.trusted() else None
    if not pid:
        return False
    ws = m.windows(pid)
    m.let_go(ws)
    return bool(ws) and not any(is_mix(t) for _, t in ws)


def mixer_mac():
    global _mac
    if _mac is None:
        _mac = Mac()


def go_back(mac=None):
    """the app that was in front, unless you have gone elsewhere meanwhile"""
    global _back_to
    m, pid = mac or _mac, _back_to
    _back_to = None
    if m and pid and m.trusted() and m.front() == m.cubase():
        m.to_front(pid)


def in_thread(fn):
    """fn, one at a time, off the MIDI thread"""
    def run():
        with _busy:
            try:
                fn()
            except Exception as e:               # whatever macOS says: the spill goes on without it
                log("MixConsole to the front: %s: %s" % (type(e).__name__, e))
    threading.Thread(target=run, daemon=True).start()
