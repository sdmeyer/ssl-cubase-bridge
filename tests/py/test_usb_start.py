"""v0.74.1: a UF8 left in the middle of its start-up refuses every later one until its power is cut. The bridge waits for
a start under way before it quits, resets the USB of one that refuses, and the app says what to do."""
import sys
import threading
import time
import types

import harness                                       # noqa: F401  (paths, stubs)
from core import common
from ui import appinfo, mirror


class Dev:
    bcdDevice, iSerialNumber = 0x1000, 0

    def __init__(self):
        self.stuck, self.resets, self.cure = False, 0, True

    def set_configuration(self): pass
    def clear_halt(self, ep): pass

    def write(self, ep, frame, timeout):
        if self.stuck:
            raise OSError(32, "Pipe error")
        return len(frame)

    def read(self, ep, n, timeout):
        time.sleep(0.01)
        return b""

    def reset(self):
        self.resets += 1
        self.stuck = self.stuck and not self.cure


class Unit(common.UsbDevice):
    NAME = "UF8"

    def initialize(self, write):
        for _ in range(60):
            if self.stop.is_set():
                self.cut = True
                return
            write(b"x")
            time.sleep(0.005)


def _usb(dev):
    core = types.ModuleType("usb.core")
    util = types.ModuleType("usb.util")
    core.USBError = OSError
    core.find = lambda **k: dev
    util.claim_interface = util.release_interface = lambda d, n: None
    util.dispose_resources = lambda d: None
    util.get_string = lambda d, n: "S"
    usb = types.ModuleType("usb")
    usb.core, usb.util = core, util
    return {"usb": usb, "usb.core": core, "usb.util": util}


def _with(dev, run):
    names = ("usb", "usb.core", "usb.util")
    was = {n: sys.modules.get(n) for n in names}
    keep = common.usb_backend, common.log, common.ssl360_processes, common.UsbDevice.try_open
    said = []
    sys.modules.update(_usb(dev))
    common.usb_backend = lambda: None
    common.log = lambda *a: said.append(" ".join(map(str, a)))
    common.ssl360_processes = lambda: []
    online = mirror.STATE["uf8"].get("online")
    try:
        run(Unit(), said)
    finally:
        common.usb_backend, common.log, common.ssl360_processes, common.UsbDevice.try_open = keep
        for n, m in was.items():
            sys.modules.pop(n, None)
            if m:
                sys.modules[n] = m
        mirror.refused("UF8", False)
        mirror.online("UF8", bool(online))


def _until(ok, s=3):
    end = time.monotonic() + s
    while not ok() and time.monotonic() < end:
        time.sleep(0.01)
    assert ok()


def test_quitting_waits_for_a_start_under_way():
    def run(u, said):
        assert u.try_open()
        time.sleep(0.05)
        assert not u.ready.is_set()
        u.finish_start(time.monotonic() + 3)
        assert u.ready.is_set()
        t = time.monotonic()
        u.finish_start(t + 3)                        # started already: no wait
        u.close()
        u.finish_start(t + 3)                        # nor for one that is closed
        assert time.monotonic() - t < 1 and not getattr(u, "cut", False)
    _with(Dev(), run)


def test_one_that_refuses_is_reset_once_and_comes_back():
    dev = Dev()

    def run(u, said):
        dev.stuck = True
        assert u.try_open()
        _until(lambda: u.refused == 1)
        t = time.monotonic()
        u.finish_start(t + 3)                        # nothing to wait for
        assert time.monotonic() - t < 0.5
        u.close()
        assert dev.resets == 1 and not dev.stuck
        assert u.try_open()
        _until(u.ready.is_set)
        assert u.refused == 0 and "UF8: it answers again" in said and mirror.STATE["bridge"].get("refused") == []
        u.close()
        assert dev.resets == 1                       # a healthy one is never reset
    _with(dev, run)


def test_one_that_stays_stuck_is_said_once_and_shown():
    dev = Dev()

    def run(u, said):
        dev.stuck, dev.cure = True, False
        for n in range(1, 6):
            u._retry_at = 0
            assert u.try_open()
            _until(lambda: u.refused == n)
            u.close()
        assert dev.resets == 1
        assert not u.try_open(), "a pause between tries"
        assert sum("refused the start-up" in x for x in said) == 2 and len(said) < 10, said
        st = dict(mirror.STATE, uf8={"online": False}, uf1={"online": True}, uc1={"online": True})
        note = [n for n in appinfo.notices(st, True, False, True, "0.0.0", False) if n["id"] == "refused"]
        assert note and "UF8 is connected but doesn't answer" in note[0]["text"], note
        assert not [n for n in appinfo.notices(st, True, True, True, "0.0.0", False) if n["id"] == "refused"]
        dev.stuck = False                            # its power was cut
        u._retry_at = 0
        assert u.try_open()
        _until(u.ready.is_set)
        u.close()
    _with(dev, run)


def test_ssl_360_is_left_alone():
    dev = Dev()

    def run(u, said):
        common.ssl360_processes = lambda: ["99 SSL360Core"]
        dev.stuck = True
        assert u.try_open()
        _until(lambda: u.refused == 1)
        u.close()
        assert dev.resets == 0
    _with(dev, run)
    assert threading.active_count() < 60
