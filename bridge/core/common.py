"""
Shared plumbing for the SSL controller bridge: USB device lifecycle with
hot-plug / sleep-wake recovery, and the virtual MIDI port each surface uses.
"""

from core.outqueue import OutQueue
from ui import mirror
import os
import queue
import subprocess
import sys
import threading
import time

_log_lock = threading.Lock()


def log(*a):
    with _log_lock:
        print(time.strftime("%Y-%m-%d %H:%M:%S"), *a, flush=True)


def ssl360_processes():
    """SSL 360 (or SSL360Core), which holds the controllers and the plug-in ports: its processes, or []"""
    try:
        out = subprocess.run(["pgrep", "-il", "SSL360|SSL 360"], capture_output=True, text=True, timeout=3).stdout
    except Exception:
        return []
    return [n for n in out.splitlines() if n.strip() and not n.startswith("%d " % os.getpid())]


# ------------------------------------------------------------------ libusb

_backend = None


def usb_backend():
    global _backend
    if _backend is not None:
        return _backend
    try:
        import libusb_package
        _backend = libusb_package.get_libusb1_backend()
    except ImportError:
        import usb.backend.libusb1 as lb
        for path in ("/opt/homebrew/lib/libusb-1.0.dylib",
                     "/usr/local/lib/libusb-1.0.dylib"):
            _backend = lb.get_backend(find_library=lambda _x, p=path: p)
            if _backend:
                break
    return _backend


def _is_gone(err):
    """True when a USBError means the device is no longer there."""
    no = getattr(err, "errno", None)
    s = str(err).lower()
    return no in (19, 5, 6) or "no such device" in s or "not found" in s \
        or "input/output" in s or "no device" in s


def _is_timeout(err):
    no = getattr(err, "errno", None)
    return no in (60, 110, 7) or "timed out" in str(err).lower() \
        or type(err).__name__ == "USBTimeoutError"


class UsbDevice:
    """One SSL controller on vendor-USB. Subclasses implement:
         initialize(write)   run once after claim; write() sends immediately
         periodic(now)       -> frames that must go out on a timer (heartbeats)
         feed(data)          raw bulk-IN bytes
    The supervisor calls try_open() until it succeeds and close() when lost."""

    NAME = "?"
    VID = 0x31E9
    PID = 0
    EP_OUT = 0x02
    EP_IN = 0x81
    READ_SIZE = 64
    TICK = 0.005
    MAX_WAITING = 6000               # a repaint is a few hundred; past this it won't catch up

    def __init__(self, trace=False):
        self.trace = trace
        self.dev = None
        self.q = OutQueue(self.latest_key)
        self.urgent = queue.Queue()      # goes out before anything queued (a motor going limp)
        self.ready = threading.Event()
        self.stop = threading.Event()
        self.lost = threading.Event()
        self.on_ready = None             # callback when init finished
        self.busy_logged = False
        self.absent_logged = False
        self._errs = 0
        self.refused = 0                 # times in a row it refused the start-up handshake
        self._retry_at = 0.0

    # ---------------------------------------------------------- lifecycle

    def finish_start(self, until):
        """wait for a start-up under way: a UF8 left in the middle of its handshake refuses every later one
        until its power is cut"""
        while self.is_open and time.monotonic() < until:
            if self.ready.is_set() or self.lost.is_set() or self.stop.is_set() or self.refused:
                return
            time.sleep(0.02)

    def _unstick(self):
        """it refuses the handshake: once, a USB reset, which can bring it back without the cable"""
        if self.refused != 1 or ssl360_processes():
            return
        log("%s: resetting its USB connection" % self.NAME)
        try:
            self.dev.reset()
        except Exception as e:
            log("%s: reset: %s" % (self.NAME, e))

    def try_open(self):
        if self.refused > 1 and time.monotonic() < self._retry_at:
            return False
        import usb.core
        import usb.util
        dev = usb.core.find(idVendor=self.VID, idProduct=self.PID, backend=usb_backend())
        if dev is None:
            if not self.absent_logged:
                log("%s: not connected (will keep looking)" % self.NAME)
                self.absent_logged = True
            return False
        self.absent_logged = False
        try:
            dev.set_configuration()
        except usb.core.USBError:
            pass
        try:
            usb.util.claim_interface(dev, 0)
        except usb.core.USBError as e:
            if not self.busy_logged:
                log("%s: present but busy (%s). Is SSL 360° or SSL360Core running? "
                    "Will retry." % (self.NAME, e))
                self.busy_logged = True
            try:
                usb.util.dispose_resources(dev)
            except Exception:
                pass
            return False
        self.busy_logged = False
        for ep in (self.EP_OUT, self.EP_IN):
            try:
                dev.clear_halt(ep)
            except usb.core.USBError:
                pass
        self.dev = dev
        self.stop.clear()
        self.lost.clear()
        self.ready.clear()
        self._errs = 0
        self.q.clear()
        self.urgent = queue.Queue()
        try:
            serial = usb.util.get_string(dev, dev.iSerialNumber)
        except Exception:
            serial = "?"
        if self.refused < 2:                     # stuck: said already
            log("%s: opened (serial %s, firmware rev %04x)" % (self.NAME, serial, dev.bcdDevice))
        self.pre_threads()
        threading.Thread(target=self._reader, name=self.NAME + "-in", daemon=True).start()
        threading.Thread(target=self._writer, name=self.NAME + "-out", daemon=True).start()
        threading.Thread(target=self._init, name=self.NAME + "-init", daemon=True).start()
        return True

    def close(self):
        self.stop.set()
        self.ready.clear()
        mirror.online(self.NAME, False)
        time.sleep(0.15)
        if self.dev is not None:
            self._unstick()
            try:
                import usb.util
                usb.util.release_interface(self.dev, 0)
            except Exception:
                pass
            try:
                import usb.util
                usb.util.dispose_resources(self.dev)
            except Exception:
                pass
        self.dev = None

    @property
    def is_open(self):
        return self.dev is not None

    # ---------------------------------------------------------- hooks

    def pre_threads(self):
        pass

    def initialize(self, write):
        pass

    def periodic(self, now):
        return []

    def feed(self, data):
        pass

    def latest_key(self, frame):
        """which waiting frame a newer one replaces (core/outqueue.py); None: none"""
        return None

    # ---------------------------------------------------------- io

    def write_now(self, frame, timeout=500, quiet=False):
        """Write one frame now. A timeout (the device busy for a moment, e.g.
        during its startup flood) is retried once with a longer wait; heartbeat
        frames pass quiet=True because the next one follows in 20 ms anyway."""
        if self.dev is None or self.stop.is_set():
            return False
        for attempt in (0, 1):
            try:
                self.dev.write(self.EP_OUT, frame, timeout if attempt == 0 else 1000)
                self._errs = 0
                mirror.out(self.NAME, frame)         # the on-screen mirror (SSL Bridge app)
                return True
            except Exception as e:
                if _is_timeout(e) and attempt == 0 and not quiet:
                    continue
                if _is_timeout(e) and quiet:
                    self._timeouts = getattr(self, "_timeouts", 0) + 1
                    if self._timeouts >= 250:          # ~5 s of nothing getting through
                        log("%s: not responding (%s)" % (self.NAME, e))
                        self.lost.set()
                        self.stop.set()
                    return False
                self._errs += 1
                if _is_gone(e) or self._errs >= 50:
                    if not self.lost.is_set() and self.refused < 2:
                        log("%s: lost (%s)" % (self.NAME, e))
                    self.lost.set()
                    self.stop.set()
                elif self._errs == 1:
                    if self.refused < 2:
                        log("%s: write error after retry: %s" % (self.NAME, e))
                    if not self.ready.is_set() and "Pipe" in str(e):
                        self.refused += 1
                        self._retry_at = time.monotonic() + 5
                        mirror.refused(self.NAME, True)
                        if self.refused <= 2:
                            log("%s: it refused the start-up handshake. Usually another program has it "
                                "open: SSL 360 / SSL360Core, or a second copy of the bridge. If neither, "
                                "unplug it for 10 s and plug it back in." % self.NAME)
                return False
        return False

    def send(self, frame):
        if self.ready.is_set():
            self.q.put(frame)
            if self.q.qsize() > self.MAX_WAITING and not self.lost.is_set():
                log("%s: too far behind (%d messages waiting), reconnecting" % (self.NAME, self.q.qsize()))
                self.lost.set()              # the supervisor reopens it and repaints from our own state
                self.stop.set()

    def send_first(self, frame):
        """ahead of the queue: for frames a hand is waiting on (the motor letting go)"""
        if self.ready.is_set():
            self.urgent.put(frame)

    def send_many(self, frames):
        for f in frames:
            self.send(f)

    def _init(self):
        try:
            self.initialize(self.write_now)
        except Exception as e:
            log("%s: init failed: %s" % (self.NAME, e))
            self.lost.set()
            self.stop.set()
            return
        if self.stop.is_set():
            return
        if self.refused:
            log("%s: it answers again" % self.NAME)
            self.refused = 0
        self.ready.set()
        mirror.refused(self.NAME, False)
        mirror.online(self.NAME, True)
        if self.on_ready:
            try:
                self.on_ready()
            except Exception as e:
                log("%s: repaint error: %s" % (self.NAME, e))

    def _writer(self):
        while not self.stop.is_set():
            for f in self.periodic(time.monotonic()):
                if self.write_now(f, 100, quiet=True):
                    self._timeouts = 0
            n = 0
            try:
                while n < 48:
                    try:
                        while True:              # urgent frames first, every time round
                            self.write_now(self.urgent.get_nowait())
                    except queue.Empty:
                        pass
                    f = self.q.get(timeout=self.TICK if n == 0 else 0)
                    self.write_now(f)
                    n += 1
            except queue.Empty:
                pass

    def _reader(self):
        import usb.core
        while not self.stop.is_set():
            dev = self.dev
            if dev is None:
                return
            try:
                data = dev.read(self.EP_IN, self.READ_SIZE, 100)
            except usb.core.USBError as e:
                if _is_timeout(e):
                    continue
                if _is_gone(e):
                    if not self.lost.is_set():
                        log("%s: lost (%s)" % (self.NAME, e))
                    self.lost.set()
                    self.stop.set()
                    return
                time.sleep(0.1)
                continue
            except Exception:
                if self.stop.is_set():
                    return
                time.sleep(0.1)
                continue
            if data:
                if self.trace:
                    b = bytes(data)
                    if len(b) > 2:
                        log("%s IN  %s" % (self.NAME, b.hex(" ")))
                try:
                    self.feed(bytes(data))
                except Exception as e:
                    log("%s: input handler error: %s" % (self.NAME, e))


# ------------------------------------------------------------------ MIDI

def _stable_ids(name):
    """Give our virtual ports fixed CoreMIDI unique IDs.

    python-rtmidi leaves kMIDIPropertyUniqueID unset, so macOS picks a random
    one at every launch, and Cubase (which remembers ports by that ID) sees
    brand-new ports each time: "Show in All MIDI Inputs" comes back on, etc.
    The ID is derived from the port name, so it is the same on every run."""
    if sys.platform != "darwin":
        return
    import ctypes
    import zlib
    try:
        cm = ctypes.cdll.LoadLibrary("/System/Library/Frameworks/CoreMIDI.framework/CoreMIDI")
        cf = ctypes.cdll.LoadLibrary("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")
        k_name = ctypes.c_void_p.in_dll(cm, "kMIDIPropertyName")
        k_uid = ctypes.c_void_p.in_dll(cm, "kMIDIPropertyUniqueID")
        cm.MIDIGetNumberOfSources.restype = ctypes.c_ulong
        cm.MIDIGetNumberOfDestinations.restype = ctypes.c_ulong
        cm.MIDIGetSource.restype = ctypes.c_uint32
        cm.MIDIGetSource.argtypes = [ctypes.c_ulong]
        cm.MIDIGetDestination.restype = ctypes.c_uint32
        cm.MIDIGetDestination.argtypes = [ctypes.c_ulong]
        cm.MIDIObjectGetStringProperty.argtypes = [ctypes.c_uint32, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]
        cm.MIDIObjectGetIntegerProperty.argtypes = [ctypes.c_uint32, ctypes.c_void_p, ctypes.POINTER(ctypes.c_int32)]
        cm.MIDIObjectSetIntegerProperty.argtypes = [ctypes.c_uint32, ctypes.c_void_p, ctypes.c_int32]
        cf.CFStringGetCString.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_long, ctypes.c_uint32]
        cf.CFRelease.argtypes = [ctypes.c_void_p]

        def name_of(ep):
            ref = ctypes.c_void_p()
            if cm.MIDIObjectGetStringProperty(ep, k_name, ctypes.byref(ref)) != 0 or not ref.value:
                return None
            buf = ctypes.create_string_buffer(256)
            cf.CFStringGetCString(ref, buf, 256, 0x08000100)       # UTF-8
            cf.CFRelease(ref)
            return buf.value.decode("utf-8", "replace")

        for kind, count, get in (("src", cm.MIDIGetNumberOfSources, cm.MIDIGetSource),
                                 ("dst", cm.MIDIGetNumberOfDestinations, cm.MIDIGetDestination)):
            want = zlib.crc32(("ssl-cubase-bridge/%s/%s" % (kind, name)).encode()) & 0x7FFFFFFF
            for i in range(count()):
                ep = get(i)
                if name_of(ep) != name:
                    continue
                have = ctypes.c_int32()
                cm.MIDIObjectGetIntegerProperty(ep, k_uid, ctypes.byref(have))
                if have.value == want:
                    break
                err = cm.MIDIObjectSetIntegerProperty(ep, k_uid, want)
                if err != 0:                 # -10843 kMIDIIDNotUnique: an old copy is still around
                    log('MIDI port "%s": could not fix its ID (CoreMIDI error %d)' % (name, err))
                break
    except Exception as e:
        log('MIDI port "%s": could not fix its ID (%s)' % (name, e))


MIDI_TRACE = False                  # --trace-midi: log every message to / from Cubase


def _midi_text(msg):
    return " ".join("%02X" % b for b in msg[:24]) + (" ..." if len(msg) > 24 else "")


def _midi_noise(msg):
    """meters, clock and other streams that would drown the trace"""
    if not msg:
        return True
    if msg[0] == 0xF0 and len(msg) > 4 and msg[4] in (0x05, 0x06, 0x08, 0x12, 0x14, 0x37):
        return True                                  # meters, time, polls, call-backs
    if (msg[0] & 0xF0) == 0xD0:                      # channel pressure (meters)
        return True
    return False


class MidiPort:
    """A virtual CoreMIDI source + destination pair with one name."""

    def __init__(self, name, on_message):
        import rtmidi
        self.name = name
        self.out = rtmidi.MidiOut()
        self.out.open_virtual_port(name)
        self.inp = rtmidi.MidiIn()
        self.inp.ignore_types(sysex=False, timing=True, active_sense=True)
        self.inp.open_virtual_port(name)
        def _in(ev, _d=None, _name=name):
            if MIDI_TRACE and not _midi_noise(ev[0]):
                log("MIDI  Cubase -> %-11s %s" % (_name, _midi_text(ev[0])))
            on_message(ev[0])
        self.inp.set_callback(_in)
        self.lock = threading.Lock()
        _stable_ids(name)

    def send(self, msg):
        if MIDI_TRACE and not _midi_noise(msg):
            log("MIDI  %-11s -> Cubase %s" % (self.name, _midi_text(msg)))
        with self.lock:
            self.out.send_message(msg)


# ------------------------------------------------------------------ helpers

def ascii_text(data):
    return "".join(chr(c) for c in data if 32 <= c < 127)


class Detents:
    """Counts-to-detents for encoders that send 3-4 counts per click
    (port of Rea-Sixty's uc1::stepDetents)."""

    def __init__(self, ticks=3):
        self.acc = 0
        self.last = 0.0
        self.ticks = ticks

    def step(self, delta):
        now = time.monotonic()
        if self.last and now - self.last > 0.1:
            self.acc = 0
        self.last = now
        if (delta > 0 > self.acc) or (delta < 0 < self.acc):
            self.acc = 0
        self.acc += delta
        step = int(self.acc / self.ticks)
        self.acc -= step * self.ticks
        return step


def smart_abbrev(src, max_len):
    """Port of Rea-Sixty's abbreviateTrackName_ (TrackName.cpp, smart mode):
    drop separators, then vowels after each word's first letter, then doubled
    consonants, then share the remaining width across words (digit runs kept)."""
    if max_len <= 0 or len(src) <= max_len:
        return src
    tokens, cur = [], ""
    for c in src:
        if c in " \t-_/":
            if cur:
                tokens.append(cur)
                cur = ""
        else:
            cur += c
    if cur:
        tokens.append(cur)
    if not tokens:
        return src[:max_len]
    if len("".join(tokens)) <= max_len:
        return "".join(tokens)

    def vowel(c):
        return c.lower() in "aeiou"

    abbr = []
    for t in tokens:
        if 2 <= len(t) <= 4 and all(c.isupper() for c in t):
            abbr.append(t)
            continue
        a = "".join(c for i, c in enumerate(t) if i == 0 or not vowel(c)) or t[0]
        abbr.append(a)
    if len("".join(abbr)) <= max_len:
        return "".join(abbr)
    comp = []
    for a in abbr:
        c = ""
        for ch in a:
            if c and c[-1] == ch and ch.isalpha() and not vowel(ch):
                continue
            c += ch
        comp.append(c)
    abbr = comp
    if sum(len(a) for a in abbr) <= max_len:
        return "".join(abbr)

    def digits_run(s):
        d = 0
        for ch in reversed(s):
            if ch.isdigit():
                d += 1
            else:
                break
        return d if d >= 2 else 0

    splits = []
    reserved = letter_tokens = 0
    for t in abbr:
        d = digits_run(t)
        splits.append((t[:len(t) - d], t[len(t) - d:]))
        reserved += d
        if splits[-1][0]:
            letter_tokens += 1
    budget = max_len - reserved
    if reserved >= max_len or budget < letter_tokens:
        return "".join(abbr)[:max_len]
    flex = budget - letter_tokens
    denom = max(1, sum(len(l) - 1 for l, _ in splits if l))
    out, remaining, done = "", budget, 0
    for letters, digs in splits:
        if letters:
            if done == letter_tokens - 1:
                take = remaining
            else:
                take = 1 + int(flex * (len(letters) - 1) / denom + 0.5)
            take = max(0, min(take, len(letters)))
            out += letters[:take]
            remaining -= take
            done += 1
        out += digs
    return out[:max_len]
