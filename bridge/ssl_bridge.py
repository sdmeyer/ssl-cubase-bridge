#!/usr/bin/env python3
"""
SSL UF8 / UC1 / UF1  <->  Cubase MIDI Remote bridge.

Owns the controllers over vendor USB (in place of SSL 360°) and publishes one
virtual MIDI port pair per controller ("UF8 Bridge", "UC1 Bridge",
"UF1 Bridge") for the matching Cubase MIDI Remote scripts.

Controllers can be plugged, unplugged, and survive sleep/wake: the bridge keeps
looking for them and repaints from its own state when one comes back.

    python3 ssl_bridge.py                 run (normally started by the launch agent)
    python3 ssl_bridge.py --test          hardware self test, no Cubase needed
    python3 ssl_bridge.py --only uf8,uc1  limit to some controllers
    python3 ssl_bridge.py --trace         log raw input frames
"""

import argparse
import os
from services import eq_curve
import math
import signal
import sys
import threading
import time

from core import settings
from core.common import log
from services import lights
from services import maps
from services import shift

VERSION = "0.72.0"


def build(names, trace):
    surfaces = {}
    if "uf8" in names:
        from surfaces.uf8 import UF8Surface
        surfaces["uf8"] = UF8Surface(trace)
    if "uc1" in names:
        from surfaces.uc1 import UC1Surface
        surfaces["uc1"] = UC1Surface(trace)
        from services import sslcore                       # SSL plug-ins' own COMP / GATE meters
        sslcore.start()
    if "uf1" in names:
        from surfaces.uf1 import UF1Surface
        surfaces["uf1"] = UF1Surface(trace)
        lights.set_busy(surfaces["uf1"].transport_running)   # a running transport keeps them lit
    for s in surfaces.values():          # surfaces pass a few messages to each other
        s.peers = surfaces
    return surfaces


def diag(surfaces):
    """for Copy diagnostics: errors caught here and in Cubase's scripts, and each USB queue"""
    from core import oops
    from services import scriptcheck
    usb = {}
    for name, s in surfaces.items():
        q = s.dev.q
        usb[name] = {"waiting": q.qsize(), "deepest": q.deepest, "replaced": q.replaced}
    return {"scripts": scriptcheck.caught_errors(list(surfaces.values())), "errors": oops.counts(), "usb": usb}


def supervise(surfaces, stop, demo=None):
    last_scan = 0.0
    last_maps = 0.0
    hello_at = time.monotonic() + 1.0
    period = 1 / 30
    next_t = time.monotonic()
    while not stop.is_set():
        now = time.monotonic()
        if hello_at and now >= hello_at:
            hello_at = 0
            for s in surfaces.values():
                s.hello()
        if now - last_scan >= 2.0:
            last_scan = now
            for s in surfaces.values():
                d = s.dev
                if d.is_open and d.lost.is_set():
                    log("%s: reconnecting" % d.NAME)
                    d.close()
                if not d.is_open:
                    try:
                        d.try_open()
                    except Exception as e:
                        log("%s: open failed: %s" % (d.NAME, e))
                        d.close()
        for name, s in surfaces.items():
            try:
                s.tick()
            except Exception as e:
                log("tick error: %s" % e)
            ready = s.dev.ready.is_set()           # brightness after every (re)connect
            if ready and not getattr(s, "_lit", False):
                lights.apply(surfaces, name)
            s._lit = ready
        lights.tick(surfaces)
        shift.check(surfaces)                  # its controller unplugged while held: let go
        if now - last_maps >= 1.0:            # the app saved plug-in maps: pass them on
            last_maps = now
            settings.reload_if_changed()       # whichever controllers are connected
            try:
                from services import scriptcheck
                from ui import mirror
                mirror.cubase(scriptcheck.status([n.upper() for n in surfaces]))
            except Exception as e:
                log("scriptcheck: %s" % e)
            try:
                maps.reload_if_changed(surfaces)
            except Exception as e:
                log("maps: %s" % e)
        if demo:
            demo(now)
        next_t += period                      # fixed schedule, no drift
        delay = next_t - time.monotonic()
        if delay < -0.25:                     # fell far behind (e.g. a slow reconnect)
            next_t = time.monotonic()
            delay = 0
        if delay > 0:
            time.sleep(delay)


# ------------------------------------------------------------------ self test

def sx(dev_byte, cmd, *data):
    return [0xF0, 0x7D, 0x55, dev_byte, cmd] + [b & 0x7F for b in data] + [0xF7]


def txt(s):
    return [ord(c) for c in s]


def make_demo(surfaces):
    """Feeds each surface what Cubase would send, and plays host for its
    input, so the self test runs the same code paths as real use."""
    names = ["Kick", "Snare", "Bass DI", "Gtr L", "Gtr R", "Keys", "Lead Vocal", "FX Return"]
    rgbs = [(127, 0, 0), (127, 64, 0), (127, 127, 0), (0, 127, 0),
            (0, 127, 127), (0, 0, 127), (96, 0, 127), (127, 0, 64)]
    state = {"uc1": {}, "uf8_led": {}, "uf1_led": {}, "uf1_qc": [0.5] * 4}
    t0 = time.monotonic()

    if "uf8" in surfaces:
        u = surfaces["uf8"]
        orig = u.midi

        def uf8_out(msg):
            if msg[0] & 0xF0 == 0xE0:
                s = msg[0] & 0x0F
                v = msg[1] | (msg[2] << 7)
                u.on_midi(sx(0x38, 0x04, s, *txt("%d" % v)))
                u.on_midi(list(msg))          # Cubase echoes the fader back
            elif msg[0] == 0x91 and msg[2]:
                key = msg[1]
                on = not state["uf8_led"].get(key, False)
                state["uf8_led"][key] = on
                u.on_midi([0x91, key, 127 if on else 0])
                log("UF8 key 0x%02X %s" % (key, "on" if on else "off"))
            elif msg[0] == 0xB0:
                log("UF8 V-Pot/encoder CC %d %s" % (msg[1], "+" if msg[2] < 64 else "-"))
            elif msg[0] == 0x90:
                log("UF8 touch fader %d %s" % (msg[1] - 103, "on" if msg[2] else "off"))
            orig(msg)
        u.midi = uf8_out

    if "uc1" in surfaces:
        c = surfaces["uc1"]
        orig_c = c.midi

        def uc1_out(msg):
            if msg[:5] == [0xF0, 0x7D, 0x55, 0x43, 0x10]:
                k, d = msg[5], msg[6] - 64
                v = min(1.0, max(0.0, state["uc1"].get(k, 0.5) + d / 100.0))
                state["uc1"][k] = v
                hv = int(v * 16383)
                c.on_midi(sx(0x43, 0x03, k, hv >> 7, hv & 0x7F, 0))
                sec = 1 if 0x0E <= k <= 0x14 else 0
                c.on_midi(sx(0x43, 0x04, sec, *txt("Knob %02X" % k), 9, *txt("%d%%" % int(v * 100))))
                log("UC1 knob 0x%02X %+d" % (k, d))
            elif msg[0] == 0x91 and msg[2]:
                on = not state["uc1"].get(("b", msg[1]), False)
                state["uc1"][("b", msg[1])] = on
                c.on_midi(sx(0x43, 0x08, msg[1], 1 if on else 0))
                log("UC1 key 0x%02X" % msg[1])
            elif msg[0] == 0x92 and msg[2]:
                log("UC1 encoder step note %d" % msg[1])
            orig_c(msg)
        c.midi = uc1_out

    if "uf1" in surfaces:
        f = surfaces["uf1"]
        orig_f = f.midi

        def uf1_out(msg):
            if msg[0] == 0xE0:
                v = msg[1] | (msg[2] << 7)
                f.on_midi(sx(0x46, 0x04, *txt("%d" % (v * 100 // 16383))))
                f.on_midi(list(msg))
            elif msg[0] == 0x91 and msg[2]:
                key = msg[1]
                if key in (0x1D, 0x1E):
                    on = not state["uf1_led"].get(key, False)
                    state["uf1_led"][key] = on
                    f.on_midi([0x91, key, 127 if on else 0])
                log("UF1 key 0x%02X" % key)
            elif msg[0] == 0xB0:
                enc = msg[1] - 16
                d = msg[2] if msg[2] < 64 else -(msg[2] - 64)
                if 1 <= enc <= 4:
                    i = enc - 1
                    state["uf1_qc"][i] = min(1.0, max(0.0, state["uf1_qc"][i] + d / 100.0))
                    f.on_midi(sx(0x46, 0x09, i, *txt("Quick %d" % enc), 9,
                                 *txt("%d" % int(state["uf1_qc"][i] * 100))))
                    f.on_midi(sx(0x46, 0x0A, i, int(state["uf1_qc"][i] * 127), 0, 0))
                log("UF1 encoder %d %+d" % (enc, d))
            elif msg[0] == 0x90 and msg[1] == 104:
                log("UF1 fader touch %s" % ("on" if msg[2] else "off"))
            orig_f(msg)
        f.midi = uf1_out

    painted = set()

    def demo(now):
        t = now - t0
        if "uf8" in surfaces:
            u = surfaces["uf8"]
            if u.dev.ready.is_set():
                if "uf8" not in painted:
                    painted.add("uf8")
                    for s in range(8):
                        u.on_midi(sx(0x38, 0x01, s, *txt(names[s])))
                        u.on_midi(sx(0x38, 0x02, s, *rgbs[s], 1))
                        u.on_midi(sx(0x38, 0x03, s, *txt("C")))
                        u.on_midi(sx(0x38, 0x06, s, 64))
                        pb = 2000 + s * 1800
                        u.on_midi([0xE0 | s, pb & 0x7F, pb >> 7])
                    for k in (0x6E, 0x59):
                        u.on_midi(sx(0x38, 0x07, k, 2))
                    log("UF8 demo painted: names, colours, stepped faders, meters. "
                        "Touch faders, turn pots, press keys.")
                for s in range(8):
                    lvl = int(63 + 63 * math.sin(t * 2 + s))
                    u.on_midi(sx(0x38, 0x05, s, lvl))
            else:
                painted.discard("uf8")
        if "uc1" in surfaces:
            c = surfaces["uc1"]
            if c.dev.ready.is_set():
                if "uc1" not in painted:
                    painted.add("uc1")
                    c.on_midi(sx(0x43, 0x01, *txt("Lead Vocal")))
                    c.on_midi(sx(0x43, 0x0A, *txt("Drum Bus")))
                    c.on_midi(sx(0x43, 0x02, 96, 0, 127, 1))
                    c.on_midi(sx(0x43, 0x05, *txt("SELF TEST")))
                    c.on_midi(sx(0x43, 0x09, 0, 7))
                    for k in range(0x1E):
                        if k not in (0x0D, 0x15):
                            c.on_midi(sx(0x43, 0x03, k, 64, 0, 0))
                    log("UC1 demo painted: names, colour, rings at 12 o'clock, number 7. "
                        "Turn knobs, press keys.")
                lv = int(63 + 63 * math.sin(t * 3))
                c.on_midi(sx(0x43, 0x06, lv, 127 - lv))
                gr = int(60 + 50 * math.sin(t))
                c.on_midi(sx(0x43, 0x07, gr >> 7, gr & 0x7F))
            else:
                painted.discard("uc1")
        if "uf1" in surfaces:
            f = surfaces["uf1"]
            if f.dev.ready.is_set():
                if "uf1" not in painted:
                    painted.add("uf1")
                    f.on_midi(sx(0x46, 0x01, *txt("Lead Vocal")))
                    f.on_midi(sx(0x46, 0x02, 96, 0, 127, 1))
                    f.on_midi(sx(0x46, 0x06, *txt("7")))
                    f.on_midi(sx(0x46, 0x07, *txt("TEST")))
                    f.on_midi(sx(0x46, 0x03, *txt("Pan               C")))
                    f.on_midi(sx(0x46, 0x05, 64, 1))
                    f.on_midi(sx(0x46, 0x0B, *txt("SELF TEST|QC")))
                    for i in range(4):
                        f.on_midi(sx(0x46, 0x09, i, *txt("Quick %d" % (i + 1)), 9, *txt("50")))
                        f.on_midi(sx(0x46, 0x0A, i, 64, 0, 0))
                    f.on_midi([0xE0, 0x00, 0x50])
                    log("UF1 demo painted: name, colour, pan bar, quick controls, running "
                        "clock, fader at ~60%, and a moving EQ curve (80 Hz high-pass, +6 dB "
                        "low shelf, a 1 kHz bell sweeping +/-10 dB). Touch the fader, turn pots, "
                        "press keys.")
                g = 10 * math.sin(t * 1.5)
                f.on_midi([0xF0, 0x7D, 0x55, 0x46, 0x11] + eq_curve.encode(True, [
                    (3, 3, 80, 0, 0.7), (1, 2, 200, 6, 0.7), (0, 2, 1000, g, 1.2)]) + [0xF7])
                bars = int(t) // 2 + 1
                beat = int(t * 2) % 4 + 1
                f.on_midi(sx(0x46, 0x08, *txt("%d.%d.1.000" % (bars, beat))))
            else:
                painted.discard("uf1")
    return demo


LOCK_PATH = os.path.expanduser("~/Library/Logs/SSL-Cubase-Bridge.lock")


def single_instance():
    """Only one bridge may own the controllers: a second one makes both fail
    (the UF8 answers its handshake with a USB pipe error). Returns the held lock
    file, or None when another bridge already runs."""
    import fcntl
    try:
        os.makedirs(os.path.dirname(LOCK_PATH), exist_ok=True)
        f = open(LOCK_PATH, "a+")
    except OSError:
        return True                                   # can't check: carry on
    try:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        f.seek(0)
        other = f.read().strip() or "?"
        log("Another copy of the bridge is already running (pid %s) and has the controllers. "
            "Stop it first: ./agent.sh uninstall for the background one, or Ctrl-C in the "
            "Terminal running ./run.sh." % other)
        return None
    f.seek(0)
    f.truncate()
    f.write(str(os.getpid()))
    f.flush()
    return f


def warn_ssl360():
    """SSL 360 (or SSL360Core) holds the controllers and the plug-in ports"""
    import subprocess
    try:
        out = subprocess.run(["pgrep", "-il", "SSL360|SSL 360"], capture_output=True,
                             text=True, timeout=3).stdout
    except Exception:
        return
    found = [l for l in out.splitlines() if l.strip() and not l.startswith(str(os.getpid()) + " ")]
    if found:
        log("SSL 360 is running and will fight the bridge for the controllers: quit SSL 360 "
            "and SSL360Core (Activity Monitor). Found: %s" % "; ".join(found)[:300])


def main():
    ap = argparse.ArgumentParser(description="SSL controllers <-> Cubase MIDI Remote bridge")
    ap.add_argument("--test", action="store_true", help="hardware self test, no Cubase")
    ap.add_argument("--only", default="uf8,uc1,uf1", help="comma list: uf8,uc1,uf1")
    ap.add_argument("--trace", action="store_true", help="log raw input frames")
    ap.add_argument("--trace-midi", action="store_true",
                    help="log every MIDI message to and from Cubase (no meters or clock)")
    a = ap.parse_args()
    if a.trace_midi:
        from core import common
        common.MIDI_TRACE = True
    names = {n.strip().lower() for n in a.only.split(",") if n.strip()}
    lock = single_instance()
    if lock is None:
        sys.exit(1)
    warn_ssl360()
    log("SSL Cubase bridge %s starting (%s)%s" % (VERSION, ", ".join(sorted(names)),
                                                  " - SELF TEST" if a.test else ""))
    surfaces = build(names, a.trace)
    for s in surfaces.values():
        log('%s: virtual MIDI port "%s" is up' % (s.dev.NAME, s.port.name))
    from ui import mirror
    mirror.DIAG = lambda: diag(surfaces)
    if mirror.start(VERSION):
        log("Mirror: http://127.0.0.1:%d (the SSL Bridge app shows it)" % mirror.PORT)
    stop = threading.Event()

    def bye(*_):
        stop.set()

    signal.signal(signal.SIGINT, bye)
    signal.signal(signal.SIGTERM, bye)
    demo = make_demo(surfaces) if a.test else None
    try:
        supervise(surfaces, stop, demo)
    finally:
        log("Shutting down")
        for s in surfaces.values():
            try:
                s.blank()
            except Exception:
                pass
        time.sleep(0.3)
        for s in surfaces.values():
            s.dev.close()


if __name__ == "__main__":
    # Finder can launch universal Python under Rosetta even when pip installed
    # native wheels. Retry before taking the instance lock or opening devices.
    if sys.platform == "darwin" and os.uname().machine == "x86_64":
        try:
            import rtmidi
        except ImportError as exc:
            if "have 'arm64', need 'x86_64'" not in str(exc):
                raise
            print("MIDI library requires Apple silicon. Restarting in arm64 mode.", flush=True)
            os.execv("/usr/bin/arch", ["arch", "-arm64", sys.executable, *sys.argv])
    main()
