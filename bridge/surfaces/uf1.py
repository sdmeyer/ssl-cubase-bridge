"""
SSL UF1: vendor-USB device + surface state, bridged to the "UF1 Bridge" port.

The SysEx with the Cubase script is listed, with every command, in protocol/commands.py
(docs/cubase-protocol.md); tests/run.py checks this file against it. Below, the plain MIDI
and notes.

The UF1's channel follows Cubase's selected track; the four large-display
V-Pots follow Cubase's Focus Quick Controls; the transport keys drive Cubase.

MIDI protocol with Community_UF1_Bridge.js (channels 1-based):
  bridge -> Cubase
    Pitch bend ch 1            fader (only while touched)
    Note 104 ch 1              fader touch
    CC 16-22 ch 1              encoders 0-6 (above-fader pot, V-Pot 1-4,
                               channel encoder, jog), relative signed-bit
    Note 112-118 ch 1          encoder touch
    Note <id> ch 2             any button
    Note 0/1 ch 3              channel encoder one step ccw / cw
    Note 2/3 ch 3              jog one step ccw / cw
    SysEx F0 7D 55 46 7F F7    hello: "send me everything again"
    SysEx F0 7D 55 46 10 i 64+d F7   V-Pot i (0-3) turned d steps, while 0E is on
  Cubase -> bridge
    Pitch bend ch 1            motor target
    Note 0x1D-0x1F ch 2        Solo / Cut / Sel LEDs
    Note <id> ch 2             lit / dim, for any key given a lamp with 0C
    SysEx F0 7D 55 46 <cmd> <data> F7
      01 name   02 r g b active   03 value line   04 dB text   05 bar pos bipolar
      06 channel number   07 colour-bar text (CS type)   08 time display text
      09 i <label> 09 <value>   0A i pos bipolar empty   0B header text
      0C <key> <0 dark|1 dim|2 lit|3 dim, lit by Cubase's note on> [r g b [r g b when dim]]   a key's lamp
         (white without r g b); keys never given a lamp stay dark
      0D <0|1> scroll the window under the mouse left / right (timeline)
      0E <0|1> V-Pots 1-4 as SysEx 10 (synth controls) / as CC (Quick Controls)
      11 <on> <8 bytes a band>   EQ graph of the selected track (see eq_curve.py)
      0F <i> <text>   label under display soft key i (0-3), 13 characters
      16 <slot>       an EQ key was pressed: the UC1 follows insert <slot>
      1B <text>       label of the SOFT key above the channel display
      17 <level>      the shown strip's level, 0-127 = -60..0 dB (channel meter above the fader)
    Bridge -> script: 15 <mode>   MODE chosen (hold MODE, press a soft key): 0 none, 1 EQ,
                                  2-4 USER 1-3 (sent again when the menu closes)
    Note set*20+key ch 5       USER 1-3: soft key 0-3 pressed / released
    CC 16+set*8+n ch 5         USER 1-3: V-Pot n (0-7: page 1 = 0-3, page 2 = 4-7) turned,
                               relative signed-bit. The script binds neither to anything: they
                               are for Cubase's MIDI Remote Mapping Assistant
    Script -> bridge: 1C slot <label> 09 <value> / 1D slot pos empty: what USER V-Pot slot
                               (set*8+n) is mapped to, as Cubase reports it
    to the script: 12   poll, ~7 a second: re-read the EQ (send 11 if it changed)
      7F repaint request
"""

from core import oops
from services import scriptcheck, shift, solo_mute
from ui import mirror
import re
import threading

from services import lights
import time

from protocol import uf1_protocol as F
from services import keys, mixer
from core import settings
from services import surface_config as SC
from services import eq_curve
from core.common import UsbDevice, MidiPort, ascii_text, log, smart_abbrev
from protocol.init_data_uc1_uf1 import UF1_INIT

PORT_NAME = "UF1 Bridge"
DEV_BYTE = 0x46
SHIFT_KEY = 0x36
FOOT = (0x00, 0x01)                   # the foot switches' ids
# the keys the app's transport shows, as Cubase lights them
TRANSPORT = {0x3A: "REW", 0x3B: "FWD", 0x3C: "STOP", 0x3D: "PLAY", 0x3E: "REC", 0x32: "CYCLE", 0x33: "CLICK"}
CH_STRIP, CH_BUTTON, CH_PULSE = 0, 1, 2
FLIP_KEY, UF8_FLIP = 0x38, 0x54      # UF1 FLIP drives the UF8's FLIP
MODE_KEY = 0x20
SOFT_KEYS = (0x19, 0x1A, 0x1B, 0x1C)  # the four keys above the big screen
MODE_HOLD = 0.4                      # seconds held before the MODE menu shows
MODES = ["EQ", "USER 1", "USER 2", "USER 3"]   # what soft key 1-4 picks in the MODE menu
USER_MODES = (2, 3, 4)               # USER 1-3: eight V-Pots (two pages of four) and four soft keys each
PAGE_KEY = 0x22                      # the 5-8 key: V-Pots 5-8 in USER mode
CH_USER = 4                          # user keys go to Cubase on channel 5
PEAK_HOLD = 2.0                      # the UF1 meter's peak mark holds this long, then falls
CLOCK_RUN_GAP = 0.3                  # time updates closer than this: the transport is running
CLOCK_RUN_INTERVAL = 0.08            # then redraw at most ~12 times a second
BANK_RGB = [(255, 255, 255), (0, 200, 255), (255, 200, 0), (200, 0, 255), (255, 90, 0)]
MODE_RGB = (160, 255, 0)             # the menu's key colour (EQ mode's yellow-green)


class UF1Device(UsbDevice):
    NAME = "UF1"
    PID = F.PID
    READ_SIZE = 512

    # frames that carry only a current value: the clock, the channel meter and the fader
    _LIVE = (0x0009, 0x000A, 0x0015, 0x0016, F.TIMECODE)

    def latest_key(self, f):
        if f[1] == 0x67:
            a = (f[3] << 8) | f[4]
            return ("latest", "screen", a) if a in self._LIVE else ("barrier", "screen")
        if f[1] == 0x1E:
            return ("latest", "fader", 0)
        if f[1] == 0x1D:
            return ("barrier", "fader")
        return None

    def __init__(self, on_frame, trace=False):
        super().__init__(trace)
        self.on_frame = on_frame
        self.awake = threading.Event()
        self.residual = b""
        self._ka = 0.0
        self._kac = 0

    def pre_threads(self):
        self.awake.clear()
        self.residual = b""
        dev = self.dev
        for kind, req, val, idx in F.VENDOR_EP0:
            try:
                if kind == "sleep":
                    time.sleep(req / 1000.0)
                elif kind == "out":
                    dev.ctrl_transfer(0x40, req, val, idx, None, 1000)
                else:
                    dev.ctrl_transfer(0xC0, req, val, idx, 2, 1000)
            except Exception:
                oops.note()   # best effort, as in Rea-Sixty
        for ep in (self.EP_OUT, self.EP_IN):
            try:
                dev.clear_halt(ep)
            except Exception:
                pass

    def initialize(self, write):
        t0 = time.time()
        time.sleep(0.05)
        write(bytes(256), 1000)                       # parser flush SSL sends first
        time.sleep(0.002)
        first = True
        for delay, hx in UF1_INIT:
            if self.stop.is_set():
                return
            f = bytes.fromhex(hx)
            if f[1] in (0x1D, 0x1E):                  # no fader dance
                continue
            if delay:
                time.sleep(delay / 1000.0)
            if not write(f, 1000):
                raise RuntimeError("init write failed")
            if first:
                first = False
                if not self.awake.wait(0.5):
                    raise RuntimeError("no answer to the wake (just switched on?)")
            time.sleep(0.002)
        for addr, payload in F.PLUGIN_LAYOUT:
            write(F.screen(addr, payload))
            time.sleep(0.002)
        write(bytes([0xFF, 0x54, 0x00, 0x54]))
        time.sleep(0.1)
        write(F.motor_enable(True))
        log("UF1: ready (init %.1f s)" % (time.time() - t0))

    def periodic(self, now):
        if now - self._ka >= 0.150:
            self._ka = now
            k = F.keepalive(self._kac)
            self._kac = (self._kac + 1) & 3
            return [k]
        return []

    def feed(self, data):
        if not self.awake.is_set():
            for i in range(len(data) - 2):
                if data[i] == 0xFF and data[i + 1] == 0x01 and data[i + 2] == 0x02:
                    self.awake.set()
                    break
        buf = self.residual + data
        used = F.parse(buf, self.on_frame)
        tail = buf[used:]
        self.residual = tail if len(tail) <= 64 else b""


class UF1Surface:
    def __init__(self, trace=False):
        self.dev = UF1Device(self.on_frame, trace)
        self.dev.on_ready = self.repaint
        self.lock = threading.RLock()
        self.touched = False
        self.hand = 0
        self.target = 0
        self.release_at = 0.0                # debounced fader-touch release due then
        self.name = ""
        self.colour = (0, 0, 0)
        self.active = False
        self.value_line = ""
        self.db = ""
        self.bar = (0.5, True)
        self.number = ""
        self.cs_type = ""
        self.timecode = ""
        self.clock_msgs = 0
        self.clock_dirty = False
        self.clock_layout = F.ClockLayout()
        self.clock_shown = None
        self.clock_drawn = 0.0
        self.clock_coarse = False            # ticks shown as 0 while running
        self.clock_gap = 9.0                 # seconds between the last two time updates
        self.clock_last = 0.0
        self.clock_gaps = []
        self.clock_report = time.monotonic()
        self.clock_reports = 0
        self.trace = trace
        self.header = "CUBASE"
        self.lines = [""] * 4
        self.bars = [(0.0, False, True)] * 4
        self.leds = {0x1D: False, 0x1E: False, 0x1F: False}
        self.lamps = {}                      # other keys: id -> 0 dark / 1 dim / 2 lit
        self.lamp_follow = set()             # keys whose lamp Cubase drives (note on / off)
        self.lamp_rgb = {}                   # id -> (r, g, b) 0-255; white if absent
        self.lamp_off_rgb = {}               # id -> (r, g, b) for the dim (off) state, when it differs
        self.lamp_src = {}                   # id -> (colour, off colour or None) as the script sent them (0-127)
        self.held_shortcut = set()           # keys whose press fired your shortcut (release too)
        self.peers = {}
        self.vpot_sysex = False
        self.pot_sx = False                  # the pot sets a combined panner's width (SysEx 18)              # synth on V-Pots 1-4: turns go to the script as SysEx 10
        self.eq = (False, [])                # EQ graph: (on, bands)
        self.eq_dirty = True
        self.eq_shown = None
        self.host = False                    # has Cubase talked to us yet?
        self.eq_updates = 0
        self.eq_report = 0.0
        self.eq_poll = 0.0
        self.ch_soft = ""                   # label of the channel display's SOFT key
        self.sk_label = [""] * 4             # the script's labels under the soft keys
        self.full_name = ""                  # the strip's track, unabbreviated (SSL plug-in meters)
        self.meter = 0                       # the strip's level, 0-127 = -60..0 dB
        self.meter_t = 0.0
        self.meter_shown = None
        self.meter_drawn = 0.0
        self.peak = 0                        # peak-hold mark, 0-31
        self.peak_t = 0.0
        self.mode = 1                        # 0 none, 1 EQ (index into MODES + 1)
        self.mode_down = None                # when MODE went down
        self.menu = False                    # MODE menu on the soft keys
        self.pages = [0, 0, 0]               # each USER mode's V-Pot page: 0 = 1-4, 1 = 5-8
        self.ukeys = [settings.user_keys(u)[0] for u in range(3)]
        self.uvpots = [settings.user_vpots(u) for u in range(3)]
        self.uv = [("", "", 0.0, True) for _ in range(24)]   # USER V-Pot slot: (Cubase's name, value, pos, empty)
        self.uheld = set()                   # user keys held down
        self.bank_flash = 0.0                # until when the labels say "V-POTS 5-8"
        self.shift = False
        self.lit_told = None
        self.settings_seen = settings.GEN[0]
        self.clock_told, self.clock_told_at, self.app_clock = None, 0.0, F.ClockLayout()
        self.settings_check = 0.0
        self.port = MidiPort(PORT_NAME, self.on_midi)

    def midi(self, msg):
        self.port.send(msg)

    def hello(self):
        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x7F, 0xF7])

    # ---------------------------------------------------------- UF1 -> Cubase

    def transport_running(self):
        """Cubase sends the time only while it changes: updates close together = playing"""
        return time.monotonic() - self.clock_last < 1.0 and self.clock_gap < CLOCK_RUN_GAP

    def on_frame(self, op, p):
        if op == 0x22 and len(p) >= 3:              # only a hand keeps the surfaces lit (lights.py)
            if lights.hand("uf1", p[0], arrives=bool(p[2]), swallow=p[0] not in FOOT):
                return                               # it woke them from sleep: nothing else (a foot switch works even so)
        elif op == 0x24 and len(p) >= 2:
            if lights.hand("uf1"):
                return
        elif op == 0x23 and len(p) >= 2:
            lights.hand("uf1", arrives=bool(p[1]), swallow=False)
        elif op == 0x20 and len(p) >= 2:
            lights.hand("uf1", arrives=p[1] != 0, swallow=False)
        elif op == 0x21 and self.touched:
            lights.hand("uf1", arrives=False)
        try:
            if op == 0x22 and len(p) >= 3:
                mirror.press("UF1", p[0], bool(p[2]))
            elif op == 0x20 and len(p) >= 2:
                mirror.touch("UF1", 0, p[1] != 0)
            elif op == 0x24 and len(p) >= 2:
                mirror.turned("UF1", p[0])
        except Exception:
            oops.note()
        if op == 0x21 and len(p) >= 3:
            if not self.touched:
                return
            self.hand = p[1] | (p[2] << 8)
            n = F.fader_norm(self.hand)
            with self.lock:                        # the motor goes back here on release
                self.target = int(round(n * F.FADER_MAX))
            mirror.fader("UF1", 0, n)
            v = int(round(n * 16383))
            self.midi([0xE0, v & 0x7F, (v >> 7) & 0x7F])
        elif op == 0x20 and len(p) >= 2:
            # the motor lets go at once (ahead of anything queued); the release is
            # debounced, so a bouncing sensor under the finger doesn't re-engage it
            on = p[1] != 0
            with self.lock:
                if not on:
                    if self.touched:
                        self.release_at = time.monotonic() + 0.15
                    return
                self.release_at = 0.0
                if self.touched:
                    return
                self.touched = True
                self.dev.send_first(F.motor_enable(False))
            self.midi([0x90 | CH_STRIP, 104, 127])
        elif op == 0x22 and len(p) >= 3 and p[0] == MODE_KEY:
            with self.lock:                        # hold MODE: the mode menu (tick opens it)
                if p[2]:
                    self.mode_down = time.monotonic()
                else:
                    self.mode_down = None
                    if self.menu:
                        self.menu = False
                        self.paint_keys()
                        self.tell_mode()           # again: the script repaints the EQ keys now the menu is gone
        elif op == 0x22 and len(p) >= 3 and self.menu and p[0] in SOFT_KEYS:
            if p[2]:                               # a soft key in the menu picks its mode
                i = SOFT_KEYS.index(p[0])
                if MODES[i]:
                    with self.lock:
                        self.mode = 0 if self.mode == i + 1 else i + 1
                        self.uheld.clear()
                        self.tell_mode()
                        self.paint_menu()
        elif op == 0x22 and len(p) >= 3 and self.user and not self.menu \
                and (p[0] in SOFT_KEYS or p[0] == PAGE_KEY):
            with self.lock:
                self.user_key(p[0], bool(p[2]))
        elif op == 0x22 and len(p) >= 3 and p[0] in self.held_shortcut and not p[2]:
            self.held_shortcut.discard(p[0])       # the release of a key that fired your shortcut
        elif op == 0x22 and len(p) >= 3 and p[2] and p[0] in (0x1D, 0x1E) and self.shift:
            self.held_shortcut.add(p[0])           # SHIFT + SOLO / CUT: this one alone, every mute off
            solo_mute.shifted("solo" if p[0] == 0x1D else "cut", self.name, bool(self.leds.get(0x1D)),
                              lambda what: self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x16, what, 0xF7]))
        elif op == 0x22 and len(p) >= 3 and p[2] and SC.shortcut("uf1", p[0], self.shift):
            self.held_shortcut.add(p[0])           # your keyboard shortcut on this key: not Cubase's
            keys.send(SC.shortcut("uf1", p[0], self.shift), "UF1 key")
        elif op == 0x22 and len(p) >= 3:
            if p[0] == SHIFT_KEY:
                self.shift = bool(p[2])
            elif p[0] == 0x1D and p[2]:
                solo_mute.plain()
            uf8 = self.peers.get("uf8")
            if p[0] == FLIP_KEY and uf8:           # FLIP is the UF8's FLIP (its lamp follows it)
                uf8.midi([0x90 | CH_BUTTON, UF8_FLIP, 127 if p[2] else 0])
                return
            self.midi([0x90 | CH_BUTTON, p[0] & 0x7F, 127 if p[2] else 0])
            if p[0] == SHIFT_KEY:                  # SHIFT also modifies the UF8's keys and the
                shift.hold(self.shift, "uf1", self.peers)   # UC1's (learn: Shift + turn = forget)
            if p[0] == SHIFT_KEY and self.lamps.get(SHIFT_KEY):
                with self.lock:                    # lit while held
                    self.lamps[SHIFT_KEY] = 2 if p[2] else 1
                    self.paint_lamp(SHIFT_KEY)
        elif op == 0x23 and len(p) >= 2 and p[0] < 7:
            self.midi([0x90 | CH_STRIP, 112 + p[0], 127 if p[1] else 0])
        elif op == 0x24 and len(p) >= 2 and p[0] < 7:
            raw = p[1] & 0x3F
            d = raw - 64 if raw & 0x20 else raw
            if d == 0:
                return
            mag = min(63, abs(d))
            if self.user and not self.menu and 1 <= p[0] <= 4:   # USER V-Pots: for the Mapping Assistant
                self.midi([0xB0 | CH_USER, 16 + self.uslot(p[0] - 1), mag if d > 0 else 64 + mag])
                return
            if self.pot_sx and p[0] == 0:          # the pot sets a combined panner's width (script)
                self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x18, 64 + (mag if d > 0 else -mag), 0xF7])
                return
            if self.vpot_sysex and 1 <= p[0] <= 4:
                self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x10, p[0] - 1, 64 + (mag if d > 0 else -mag), 0xF7])
                return
            self.midi([0xB0 | CH_STRIP, 16 + p[0], mag if d > 0 else 64 + mag])
            if p[0] in (F.ENC_CHANNEL, F.ENC_JOG):
                base = 0 if p[0] == F.ENC_CHANNEL else 2
                note = base + (1 if d > 0 else 0)
                for _ in range(min(mag, 4)):
                    self.midi([0x90 | CH_PULSE, note, 127])
                    self.midi([0x90 | CH_PULSE, note, 0])

    # ---------------------------------------------------------- Cubase -> UF1

    def on_midi(self, msg):
        if not msg:
            return
        if not self.host:                    # Cubase is here: SOLO / CUT can show their state
            self.host = True
            if self.dev.ready.is_set():
                with self.lock:
                    for bid in (0x1D, 0x1E):
                        self.paint_led(bid)
        st = msg[0]
        with self.lock:
            if st == 0xF0:
                self.on_sysex(msg)
            elif st == 0xE0 and len(msg) >= 3:
                v = msg[1] | (msg[2] << 7)
                if not self.touched:                 # the hand has it: no late echoes
                    self.target = min(F.FADER_MAX, int(round(v / 16383.0 * F.FADER_MAX)))
                    self.dev.send(F.motor_position(self.target))
            elif (st & 0xF0) in (0x90, 0x80) and (st & 0x0F) == CH_BUTTON and len(msg) >= 3:
                on = (st & 0xF0) == 0x90 and msg[2] > 0
                if msg[1] in self.leds:
                    self.leds[msg[1]] = on
                    self.paint_led(msg[1])
                elif msg[1] in self.lamp_follow:     # a key Cubase lights: lit / dim
                    self.lamps[msg[1]] = 2 if on else 1
                    self.paint_lamp(msg[1])

    def ask_errors(self):
        """diagnostics: the script answers with the errors it caught (7D)"""
        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x7D, 0xF7])

    def on_sysex(self, msg):
        if len(msg) < 6 or msg[1] != 0x7D or msg[2] != 0x55 or msg[3] != DEV_BYTE:
            return
        cmd, data = msg[4], list(msg[5:-1])
        dev = self.dev
        scriptcheck.heard("UF1")
        if cmd == 0x7D:                      # an error the script caught (diagnostics)
            scriptcheck.caught("UF1", "".join(chr(c) for c in data))
            return
        if cmd == 0x7E:                      # which build of the script Cubase runs (scriptcheck.py)
            scriptcheck.report("UF1", "".join(chr(c) for c in data))
            return
        if cmd == 0x7F:
            self.repaint()
            self.tell_mode()
        elif cmd == 0x17 and data:
            self.meter = data[0]
            self.meter_t = time.monotonic()
        elif cmd == 0x10:                        # its Spill key: the UF8's script does it
            mixer.spill(127)
        elif cmd == 0x16 and data:
            uc1 = self.peers.get("uc1")
            if uc1:
                uc1.midi([0xF0, 0x7D, 0x55, 0x43, 0x12, data[0] & 0x7F, 0xF7])
        elif cmd == 0x0F and data and data[0] < 4:
            self.sk_label[data[0]] = ascii_text(data[1:])[:13]
            if not self.menu and not self.user:
                self.paint_soft_row()
        elif cmd == 0x01:
            self.full_name = ascii_text(data)
            self.name = smart_abbrev(ascii_text(data), 8)
            dev.send(F.screen(F.TRACK_NAME, F.plain_text(self.name)))
        elif cmd == 0x02 and len(data) >= 4:
            self.colour = tuple(min(255, c * 2 + (c >> 6)) for c in data[:3])
            self.active = bool(data[3])
            self.paint_colour()
        elif cmd == 0x03:
            self.value_line = ascii_text(data)[:19]
            dev.send(F.screen(F.VALUE_LINE, F.plain_text(self.value_line)))
        elif cmd == 0x04:
            self.db = ascii_text(data)[:6]
            dev.send(F.screen(F.OUTPUT_DB, F.plain_text(self.db)))
        elif cmd == 0x05 and len(data) >= 2:
            self.bar = (data[0] / 127.0, bool(data[1]))
            self.paint_bar()
        elif cmd == 0x06:
            self.number = ascii_text(data)[:3]
            dev.send(F.screen(F.CH_NUMBER, F.plain_text(self.number)))
        elif cmd == 0x07:
            self.cs_type = ascii_text(data)[:12]
            dev.send(F.screen(F.CS_TYPE, F.plain_text(self.cs_type)))
        elif cmd == 0x08:
            # Only remember it: tick() paints the latest time at a steady 30 Hz,
            # the way Rea-Sixty does, so bursts from Cubase can't make the
            # digits stutter.
            self.timecode = ascii_text(data)
            self.clock_dirty = True
            self.clock_msgs += 1
            now = time.monotonic()
            if self.clock_last:
                self.clock_gaps.append(now - self.clock_last)
                self.clock_gap = now - self.clock_last
            self.clock_last = now
            if self.clock_msgs <= 3:
                log("UF1: clock from Cubase #%d: %r" % (self.clock_msgs, self.timecode))
        elif cmd == 0x09 and data and data[0] < 4:
            i = data[0]
            raw = ascii_text([c if c != 9 else 0x7E for c in data[1:]])
            label, _, value = raw.partition("~")
            self.lines[i] = F.uf1_value_line(label, value) if raw else ""
            if not self.user:
                dev.send(F.screen(F.FOCUSED_PARAM, F.indexed_text(i, self.lines[i])))
        elif cmd == 0x0A and len(data) >= 4 and data[0] < 4:
            self.bars[data[0]] = (data[1] / 127.0, bool(data[2]), bool(data[3]))
            if not self.user:
                self.paint_bars()
        elif cmd == 0x0B:
            self.header = ascii_text(data)
            if not self.user:
                self.paint_header()
        elif cmd == 0x1C and data and data[0] < 24:  # what a USER V-Pot is mapped to in Cubase
            raw = ascii_text([c if c != 9 else 0x7E for c in data[1:]])
            label, _, value = raw.partition("~")
            pos = self.uv[data[0]][2]
            self.uv[data[0]] = (label.strip(), value.strip(), pos, False) if label.strip() else ("", "", 0.0, True)
            try:
                mirror.uf1_user([u[0] for u in self.uv])
            except Exception:
                oops.note()
            if self.user and data[0] // 4 == self.uset * 2 + self.page:
                self.paint_vpots()
        elif cmd == 0x1D and len(data) >= 3 and data[0] < 24:
            name, val, _, _ = self.uv[data[0]]
            self.uv[data[0]] = (name, val, data[1] / 127.0, bool(data[2]) or not name)
            if self.user and data[0] // 4 == self.uset * 2 + self.page:
                self.paint_vpots()
        elif cmd == 0x0C and len(data) >= 2 and 0x18 <= data[0] <= 0x3E and data[0] not in self.leds:
            if data[1] == 3:                       # 3 = dim until Cubase lights it
                self.lamp_follow.add(data[0])
            else:
                self.lamp_follow.discard(data[0])
            self.lamp_src[data[0]] = (tuple(data[2:5]) if len(data) >= 5 else (127, 127, 127),
                                      tuple(data[5:8]) if len(data) >= 8 else None)
            self.colour_lamp(data[0])
            self.lamps[data[0]] = min(2, data[1])
            if (self.menu or self.user) and (data[0] in SOFT_KEYS or data[0] == PAGE_KEY):
                return                             # the menu / USER mode has these keys for now
            self.paint_lamp(data[0])
            if data[0] in SOFT_KEYS:
                self.paint_highlight()
        elif cmd == 0x18 and data:                 # the pot's turns as SysEx 18 (combined panner)
            self.pot_sx = bool(data[0])
        elif cmd == 0x1B:
            self.ch_soft = ascii_text(data)[:8]
            dev.send(F.screen(F.CH_SOFT, F.plain_text(self.ch_soft)))
        elif cmd == 0x1A and data:                 # pot push: width mode, mirrored on the UF8 strip
            uf8 = self.peers.get("uf8")
            if uf8:
                uf8.midi([0xF0, 0x7D, 0x55, 0x38, 0x17, 0, 1 if data[0] else 0, 0xF7])
        elif cmd == 0x0E and data:                 # V-Pots 1-4: 1 = synth (SysEx 10), 0 = Quick Controls
            self.vpot_sysex = bool(data[0])
        elif cmd == 0x11:                          # EQ graph: drawn by tick() at most 30 times a second
            self.eq = eq_curve.decode(data)
            self.eq_dirty = True
            shape = (self.eq[0], len(self.eq[1]))
            if shape != getattr(self, "eq_logged", None):   # once per change of source, not per knob turn
                self.eq_logged = shape
                log("UF1: EQ graph %s" % ("%d band(s)" % shape[1] if shape[0] else "off (no EQ on this track)"))
        elif cmd == 0x0D and data:                 # scroll the timeline under the mouse
            from services import scroll
            scroll.hscroll(1 if data[0] else -1)

    # ---------------------------------------------------------- painting

    def paint_led(self, bid):
        if not self.host:                    # dark until Cubase has talked to us
            led = F.LED_SOLO if bid == 0x1D else F.LED_CUT if bid == 0x1E else None
            if led is not None:
                self.dev.send(F.led_onoff(led, False))
            return
        on = self.leds[bid]
        if bid == 0x1D:
            self.dev.send_many(F.strip_led(F.LED_SOLO, on))
        elif bid == 0x1E:
            self.dev.send_many(F.strip_led(F.LED_CUT, on))

    def mirror_lamp(self, bid, state):
        """a lamp owned by another device (FLIP from the UF8)"""
        with self.lock:
            self.lamps[bid] = state
            if self.dev.ready.is_set():
                self.paint_lamp(bid)

    @property
    def user(self):
        """in USER 1-3"""
        return self.mode in USER_MODES

    @property
    def uset(self):
        return max(0, self.mode - 2)

    @property
    def page(self):
        return self.pages[self.uset]

    @page.setter
    def page(self, v):
        self.pages[self.uset] = v

    def uslot(self, i):
        """USER V-Pot i (0-3) on the page shown -> slot 0-23 (set * 8 + n)"""
        return self.uset * 8 + self.page * 4 + i

    def tell_mode(self):
        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x15, self.mode, 0xF7])
        self.paint_screen()
        self.tell_mirror()

    def tell_mirror(self):
        try:
            mirror.uf1_mode(self.uset if self.user else None, self.page)
        except Exception:
            oops.note()

    def paint_screen(self):
        """the V-Pot rows, bars and header for the mode in force"""
        if not self.dev.ready.is_set():
            return
        if self.user:
            self.paint_vpots()
            return
        for i in range(4):
            self.dev.send(F.screen(F.FOCUSED_PARAM, F.indexed_text(i, self.lines[i])))
        self.paint_bars()
        self.paint_header()

    def vpot_shown(self, i):
        """USER V-Pot i (0-3) on the page shown -> (label, value, pos, empty)"""
        s = self.uslot(i)
        n = s % 8
        name, val, pos, empty = self.uv[s]
        mine = self.uvpots[self.uset][n]["label"]
        if empty and not name:
            return (mine or "V-Pot %d" % (n + 1)), "-", 0.0, True
        return (mine or name), val, pos, empty

    def paint_vpots(self):
        bars, styles = [], []
        for i in range(4):
            label, value, pos, empty = self.vpot_shown(i)
            self.dev.send(F.screen(F.FOCUSED_PARAM, F.indexed_text(i, F.uf1_value_line(label, value))))
            b, st = F.vpot_bar_bytes(pos, False, empty)
            bars += [b, 0x80]
            styles.append(st)
        self.dev.send(F.screen(F.VPOT_BARS, bytes(bars)))
        self.dev.send(F.screen(F.VPOT_STYLE, bytes(styles)))
        save, self.header = self.header, "CUBASE|USER %d  V-POTS %s" % (self.uset + 1, "5-8" if self.page else "1-4")
        self.paint_header()
        self.header = save

    def commit(self):
        self.dev.send(F.screen(F.HEADER_HL, b"\x00"))   # makes the UF1 draw (see tick)

    def paint_highlight(self, mask=None):
        """0x0102: the on-screen highlight under the labels, a bit a key"""
        if mask is None:
            mask = sum(1 << i for i, k in enumerate(SOFT_KEYS) if self.lamps.get(k, 0) == 2)
        self.dev.send(F.screen(F.SOFTKEY_HL, bytes([mask])))
        self.commit()

    def paint_soft_row(self):
        for i, k in enumerate(SOFT_KEYS):
            self.dev.send(F.screen(F.SOFTKEY_LABEL, F.indexed_text(i, self.sk_label[i])))
            self.paint_lamp(k)
        self.paint_highlight()

    def paint_keys(self):
        """the four soft keys and 5-8, for the mode in force"""
        if self.user:
            self.paint_user()
        else:
            self.paint_soft_row()
            self.paint_lamp(PAGE_KEY)

    # ---------------------------------------------------------- USER mode

    def user_key(self, bid, down):
        if bid == PAGE_KEY:                      # 5-8: the other page of V-Pots
            if down:
                self.page = 1 - self.page
                self.bank_flash = time.monotonic() + 0.8
                self.tell_mirror()
                self.paint_user()
                self.paint_vpots()
            return
        i = SOFT_KEYS.index(bid)
        note = self.uset * 20 + i                # as USER 1-3's bank 1 before v0.27: mappings carry on
        self.midi([0x90 | CH_USER, note, 127 if down else 0])   # for the Mapping Assistant
        k = self.ukeys[self.uset][i]
        if down:
            self.uheld.add(i)
            press, shift = SC.user_key(0, i, self.uset)
            c = shift if self.shift else press
            if c and c[0] == "keys":             # your shortcut (a Cubase command: the script's)
                keys.send(c[1], "USER %d key %d" % (self.uset + 1, i + 1))
        else:
            self.uheld.discard(i)
        self.dev.send_many(F.key_lamp(bid, 2 if down else 1, k["rgb"]))

    def user_label(self, i):
        if time.monotonic() < self.bank_flash:
            return ("V-POTS %s" % ("5-8" if self.page else "1-4")) if i == 0 else ""
        return self.ukeys[self.uset][i]["label"] or "USER %d.%d" % (self.uset + 1, i + 1)

    def paint_user(self):
        for i, k in enumerate(SOFT_KEYS):
            self.dev.send(F.screen(F.SOFTKEY_LABEL, F.indexed_text(i, self.user_label(i))))
            self.dev.send_many(F.key_lamp(k, 2 if i in self.uheld else 1, self.ukeys[self.uset][i]["rgb"]))
        self.dev.send_many(F.key_lamp(PAGE_KEY, 2 if self.page else 1,
                                      SC.own_colour("uf1", "USER V-Pot page", BANK_RGB[1])))
        self.paint_highlight(0)

    def paint_menu(self):
        for i, k in enumerate(SOFT_KEYS):
            self.dev.send(F.screen(F.SOFTKEY_LABEL, F.indexed_text(i, MODES[i])))
            st = (2 if self.mode == i + 1 else 1) if MODES[i] else 0
            self.dev.send_many(F.key_lamp(k, st, SC.own_colour("uf1", "Mode menu", MODE_RGB)))
        self.paint_highlight(1 << (self.mode - 1) if self.mode else 0)

    def colour_lamp(self, bid):
        """a lamp's colours from what the script sent, with yours (settings.json "surfaces")"""
        on, off = self.lamp_src[bid]
        up = lambda c: tuple(min(255, x * 2 + (x >> 6)) for x in c)
        self.lamp_rgb[bid] = up(SC.lamp_colour("uf1", bid, on, "on"))
        if off is not None:                        # a second colour: the dim (off) state's
            self.lamp_off_rgb[bid] = up(SC.lamp_colour("uf1", bid, off, "off"))
        else:
            self.lamp_off_rgb.pop(bid, None)

    def recolour(self):
        """put your colours on every lamp again (saved in the app)"""
        for bid in list(self.lamp_src):
            self.colour_lamp(bid)
            if not ((self.menu or self.user) and (bid in SOFT_KEYS or bid == PAGE_KEY)):
                self.paint_lamp(bid)
        if self.menu:
            self.paint_menu()
        elif self.user:
            self.paint_user()

    def paint_lamp(self, bid):
        st = self.lamps.get(bid, 0)
        rgb = self.lamp_off_rgb.get(bid) if st == 1 and bid in self.lamp_off_rgb else \
            self.lamp_rgb.get(bid, (255, 255, 255))
        self.dev.send_many(F.key_lamp(bid, st, rgb))

    def paint_colour(self):
        from protocol.uf8_protocol import bar_index_for_rgb
        r, g, b = self.colour if self.active else (0, 0, 0)
        self.dev.send(F.led_onoff(F.LED_SEL, True))
        self.dev.send(F.colour_rgb(F.LED_SEL, r, g, b))
        self.dev.send(F.led_level(F.LED_SEL, F.FF39_LIT))
        self.dev.send(F.screen(F.COLOUR_BAR, bytes([bar_index_for_rgb(self.colour)
                                                    if self.active else 0])))
        self.dev.send(F.screen(F.CH_ACTIVE, bytes([1 if self.active else 0])))

    def paint_bar(self):
        norm, bip = self.bar
        pos = max(-100, min(100, int(round((norm - 0.5) * 200)))) if bip \
            else max(0, min(100, int(round(norm * 100))))
        self.dev.send(F.screen(F.VPOT_READOUT_BAR, bytes([pos & 0xFF, 0x80])))
        self.dev.send(F.screen(F.BAR_STYLE, bytes([0x08 if bip else 0x01])))

    def paint_bars(self):
        bars, styles = [], []
        for norm, bip, empty in self.bars:
            pos, style = F.vpot_bar_bytes(norm, bip, empty)
            bars += [pos, 0x80]
            styles.append(style)
        self.dev.send(F.screen(F.VPOT_BARS, bytes(bars)))
        self.dev.send(F.screen(F.VPOT_STYLE, bytes(styles)))

    def paint_header(self):
        fields = (self.header.split("|") + [""] * 8)[:8]
        raw = b""
        for fld in fields:
            b = bytes(ord(c) for c in fld if 32 <= ord(c) < 127)[:24]
            raw += b + bytes(25 - len(b))
        self.dev.send(F.screen(F.HEADER_ROW, b"\x00" + raw))

    def repaint(self):
        with self.lock:
            d = self.dev
            d.send(F.screen(F.TRACK_NAME, F.plain_text(self.name)))
            d.send(F.screen(F.VALUE_LINE, F.plain_text(self.value_line)))
            d.send(F.screen(F.OUTPUT_DB, F.plain_text(self.db)))
            d.send(F.screen(F.CH_NUMBER, F.plain_text(self.number)))
            d.send(F.screen(F.CS_TYPE, F.plain_text(self.cs_type)))
            d.send(F.screen(F.CH_SOFT, F.plain_text(self.ch_soft)))
            self.clock_shown = self.clock_layout.payload(self.timecode)
            d.send(F.screen(F.TIMECODE, self.clock_shown))
            self.paint_colour()
            self.paint_bar()
            self.paint_screen()
            for bid in (0x1D, 0x1E):
                self.paint_led(bid)
            for bid in F.LAMP_KEYS:                # keys without a job stay dark
                self.paint_lamp(bid)
            self.paint_menu() if self.menu else self.paint_keys()
            if not self.touched:                   # never yank the fader out of the hand
                d.send(F.motor_enable(True))
                d.send(F.motor_position(self.target))
            self.eq_shown = None
            self.eq_dirty = True
            self.meter_shown = None

    def tick(self):
        """Called by the supervisor at ~30 Hz."""
        now_p = time.monotonic()
        self.tell_transport(now_p)                   # the app shows it with or without a UF1
        if not self.dev.ready.is_set():
            return
        if self.release_at and now_p >= self.release_at:
            with self.lock:                        # the touch ended: the motor takes the fader back
                self.release_at = 0.0
                self.touched = False
                self.dev.send(F.motor_enable(True))
                self.dev.send(F.motor_position(self.target))
            self.midi([0x90 | CH_STRIP, 104, 0])
        if self.mode_down is not None and not self.menu and now_p - self.mode_down >= MODE_HOLD:
            with self.lock:
                self.menu = True
                self.paint_menu()
        if self.bank_flash and now_p >= self.bank_flash:
            self.bank_flash = 0.0
            if self.user and not self.menu:
                with self.lock:
                    self.paint_user()
        if now_p - self.settings_check >= 2.0:       # settings.json saved: new user keys
            self.settings_check = now_p
            changed, self.settings_seen = settings.changed_since(self.settings_seen)
            if changed:
                with self.lock:
                    self.ukeys = [settings.user_keys(u)[0] for u in range(3)]
                    self.uvpots = [settings.user_vpots(u) for u in range(3)]
                    if self.user and not self.menu:
                        self.paint_vpots()
                    self.recolour()
                    if self.user and not self.menu:
                        self.paint_user()
        if now_p - self.eq_poll >= 0.15:             # ask the script to re-read the EQ
            self.eq_poll = now_p
            self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x12, 0xF7])
        if self.eq_dirty:
            self.eq_dirty = False
            if self.eq != self.eq_shown:             # only when the curve's inputs change
                self.eq_shown = self.eq
                self.dev.send_many(eq_curve.frames(self.eq[0], self.eq[1], F.screen))
                # 0x011d closes SSL 360's idle screen cycle and is what makes the
                # UF1 draw (Rea-Sixty: "an image-less commit"). SSL streams that
                # cycle constantly; we don't, so without it an update could sit
                # undrawn: the graph showed once and then never changed.
                self.dev.send(F.screen(F.HEADER_HL, b"\x00"))
                self.eq_updates += 1
        now0 = time.monotonic()
        if self.eq_updates and now0 - self.eq_report >= 2.0:
            self.eq_report = now0
            log("UF1: EQ graph redrawn %d time(s) in the last 2 s" % self.eq_updates)
            self.eq_updates = 0
        self.paint_clock(now_p)
        if now_p - self.meter_drawn >= 0.04:         # the channel meter, ~24 times a second like SSL
            self.meter_drawn = now_p
            self.paint_meter(now_p)
        now = time.monotonic()
        if now - self.clock_report >= 10.0:
            self.clock_report = now
            gaps, self.clock_gaps = self.clock_gaps, []
            if gaps and (self.trace or self.clock_reports < 3):
                self.clock_reports += 1
                gaps.sort()
                log("UF1: clock updates from Cubase in the last 10 s: %d (typical gap %d ms, "
                    "longest %d ms)" % (len(gaps) + 1, gaps[len(gaps) // 2] * 1000,
                                        gaps[-1] * 1000))

    def paint_meter(self, now):
        """The channel meter above the fader, as SSL's UF1 channel view: level L/R
        (0x0009, the UF8 strip scale), peak-hold marks L/R (0x000A, same scale: found
        with a probe build in v0.11.8), and the SSL channel strip's COMP (0x0015) and GATE
        (0x0016) gain reduction. A level Cubase stops sending falls away."""
        from services import sslcore
        from protocol import uf8_protocol as P8
        if self.meter and now - self.meter_t > 0.3:
            self.meter = max(0, self.meter - 2)
        lv = P8.vu_byte(self.meter / 127.0 * 60.0 - 60.0)
        if lv >= self.peak:                          # peak hold: the highest recent level for 2 s,
            self.peak, self.peak_t = lv, now         # then it falls like the meter
        elif now - self.peak_t > PEAK_HOLD:
            self.peak = max(lv, self.peak - 1)
        core = sslcore.get()
        gr = core.strip_gr(self.full_name) if core and self.full_name else None
        comp, gate = (P8.gr_byte(gr[0]), P8.gr_byte(gr[1])) if gr else (0, 0)
        shown = (lv, self.peak, comp, gate)
        if shown == self.meter_shown:
            return
        self.meter_shown = shown
        self.dev.send(F.screen(0x0009, bytes([lv, lv, 0, 0])))
        self.dev.send(F.screen(0x000A, bytes([self.peak, self.peak, 0, 0])))   # peak marks L / R
        self.dev.send(F.screen(0x0015, bytes([comp])))
        self.dev.send(F.screen(0x0016, bytes([gate])))
        self.commit()

    def clock_text(self, running):
        """the time to show; while it runs, a last field of 3+ digits is zeros"""
        text = self.timecode
        if running:
            m = re.search(r"(\d{3,})(\D*)$", text)
            if m:
                text = text[:m.start(1)] + "0" * len(m.group(1)) + m.group(2)
        return text

    def tell_transport(self, now):
        """the Mixer page's transport: Cubase's time and the transport keys it lights. They come
        from the UF1's script, which runs in Cubase whether or not a UF1 is connected."""
        lit = [TRANSPORT[b] for b in TRANSPORT if self.lamps.get(b) == 2]
        if lit != self.lit_told:
            self.lit_told = lit
            mirror.transport(lit=lit)
        running = now - self.clock_last < CLOCK_RUN_GAP and self.clock_gap < CLOCK_RUN_GAP
        told = (self.timecode, running)
        if not self.timecode or told == self.clock_told or (running and now - self.clock_told_at < CLOCK_RUN_INTERVAL):
            return
        self.clock_told, self.clock_told_at = told, now
        mirror.transport(clock=self.app_clock.payload(self.clock_text(running)))

    def paint_clock(self, now):
        """The time display. While the transport runs Cubase sends the time ~30 times a
        second and the fine digits (ticks, milliseconds) can't be read anyway, so they
        show 0 and the display redraws at most ~12 times a second; when it stops, the
        exact time is drawn."""
        running = now - self.clock_last < CLOCK_RUN_GAP and self.clock_gap < CLOCK_RUN_GAP
        if running and now - self.clock_drawn < CLOCK_RUN_INTERVAL:
            return
        if not (self.clock_dirty or (self.clock_coarse and not running)):
            return
        self.clock_dirty = False
        self.clock_coarse = bool(running)
        payload = self.clock_layout.payload(self.clock_text(running))
        if payload != self.clock_shown:              # only when the digits change
            self.clock_shown = payload
            self.clock_drawn = now
            self.dev.send(F.screen(F.TIMECODE, payload))

    def blank(self):
        if not self.dev.ready.is_set():
            return
        for addr in (F.TRACK_NAME, F.VALUE_LINE, F.OUTPUT_DB, F.CH_NUMBER, F.CH_SOFT):
            self.dev.send(F.screen(addr, b"\x00"))
        self.dev.send(F.screen(F.CH_ACTIVE, b"\x00"))
