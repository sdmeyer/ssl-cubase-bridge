"""
SSL UF8: vendor-USB device + surface state, bridged to the "UF8 Bridge" port.

The SysEx with the Cubase script is listed, with every command, in protocol/commands.py
(docs/cubase-protocol.md); tests/run.py checks this file against it. Below, the plain MIDI
and notes.

MIDI protocol with Community_UF8_Bridge.js (channels 1-based):
  bridge -> Cubase
    Pitch bend ch 1-8        fader position (only while touched)
    Note 104-111 ch 1        fader touch
    CC 16-23 ch 1            V-Pot, relative signed-bit (1..63 cw, 65..127 ccw)
    CC 60 ch 1               channel encoder, same encoding
    Note 0/1 ch 3            channel encoder one click ccw / cw (press+release)
    Note <id> ch 2           any button, raw UF8 id
    SysEx F0 7D 55 38 7F F7  hello: "send me everything again"
    SysEx F0 7D 55 38 10 <pot> <delta+64> F7   V-Pot turn, instead of the CC,
                             while the effects view is on (see 30 below)
    SysEx F0 7D 55 38 13 00 <0|1> F7          SHIFT on the UF1 (from the UF1 side)
  Cubase -> bridge
    Pitch bend ch 1-8        motor target
    Note <id> ch 2           LED: strip SOLO/CUT/SEL ids 0x20-0x37, global keys
                             (vel 0 = resting/dim, >0 = lit)
    SysEx F0 7D 55 38 <cmd> <strip> <data> F7
      01 name  02 colour r g b active  03 lower text  04 fader readout
      05 meter 0-127 (= -60..0 dB)  06 V-Pot ring 0-127
      07 global key lamp <state 0 off/1 dim/2 on/3 dim, lit by Cubase's note on> [r g b]
         (ids 18-1F: the soft key above strip 1-8)
         Keys never given a lamp stay dark. LAYER 1-3 lamps belong to the bridge.
      20-23 plug-in scan text (begin / line / end / continuation)
      30 <0|1> effects view: V-Pot turns go as SysEx 10
      33 <0|1> scroll the window under the mouse left / right (timeline)
      34 <0|1> SEL keys in REC mode (fader-touch select stays off)
      35 <0|1> screens all in the selected track's colour (plug-in, synth views)
      36 r g b the selected track's colour (also used on LAYER 3)
      37 <token> call me back: the bridge answers F0 7D 55 38 37 00 <token> F7
         about 150 ms later (the script has no timer)
      40-46 learned plug-in maps, see maps.py; 45 <0|1> learn mode, passed to the UC1
      32 <mode> CHANNEL encoder mode: 0 track, 1 nav, 2 nudge, 3 focus (the
         bridge scrolls the mouse wheel itself in focus mode)
  LAYER 3 is handled here: the faders send the MIDI CCs from settings.json on
  the "SSL CC" port, and Cubase's strip writes are kept for when it ends.
      31 <slot> a plug-in window was opened: passed to the UC1 as SysEx 12
      7F hello (the script asks the bridge to repaint)
"""

from ui import mirror
import threading
import time

from protocol import uf8_protocol as P
from protocol import uf8_fader
from core.common import UsbDevice, MidiPort, ascii_text, log, smart_abbrev
from protocol.uf8_global_leds import GLOBAL_LEDS, lamp_frames, top_soft_frames
from protocol.uf8_init_data import INIT_SEQUENCE, LAYER_PLUGIN_MIXER
from services import scroll
from services import lights
from services import maps
from services import instrument_maps
from services import mixer
from core import settings
from services import surface_config as SC

PORT_NAME = "UF8 Bridge"
# LAYER 1-3: three close blues, very light to deeper. Deeper = more saturated
# rather than dimmer, which would look like the key's unlit state.
LAYER_COLOURS = [(85, 115, 127), (55, 90, 127), (30, 65, 127)]
LAYER_KEYS = (0x40, 0x41, 0x42)
BANK_KEYS = (0x69, 0x6A, 0x6B, 0x6C, 0x6D)   # SOFT 1-5: on DAW Control, the top soft keys' bank
PAGE_LEFT, PAGE_RIGHT = 0x52, 0x53          # PAGE: the channel strip's pages while that bank is on
VPOT_KEY = 0x68                             # V-POT: the top soft keys back to their own job
WHITE_127 = (127, 127, 127)


def db_units(text):
    """'dB' after a fader readout only when it's a level (not FLIP's pan: 'C', 'L50')."""
    t = text.strip().lower()
    return "dB" if t and (t[0].isdigit() or t[0] in "+-." or t.startswith(("inf", "-oo"))) else ""
DEV_BYTE = 0x38
MIDI_PB_MAX = 16383
TOUCH_NOTE0 = 104
TOUCH_RELEASE_QUIET = 0.15
FLIP_KEY = 0x54                            # FLIP: off on LAYER 2 and 3


def cc_line(name, v):
    """LAYER 3 value line: the V-Pot's name left, its CC value right (19 characters)"""
    return (name[:12] + " " * 19)[:19 - len(str(v))] + str(v)                 # a release counts after this long without touch
VPOT_CC0 = 16
ENCODER_CC = 60
CH_STRIP, CH_BUTTON, CH_PULSE = 0, 1, 2
PARAM_HOLD = 3.0                       # a UC1 parameter readout stays on its strip this long
METER_HOLD, METER_FALL = 0.3, 2         # a level not refreshed for 0.3 s falls 2/127 a tick
RING_MODES = (1, 2, 8, 9)              # dot, fill from left, fill from right, centre-out (found with a probe build, v0.11.10)
TRIM_KEY, TRIM_SHORTCUT = 0x5B, "\\"     # TRIM fires the \ key (set it as the instrument window shortcut in Cubase)


class UF8Device(UsbDevice):
    NAME = "UF8"
    PID = 0x0021

    def __init__(self, on_frame, trace=False):
        super().__init__(trace)
        self.on_frame = on_frame
        self.asm = P.FrameAssembler()
        self._hb = 0.0
        self._pm = 0.0
        self._pmc = 0

    def pre_threads(self):
        self.asm = P.FrameAssembler()

    def initialize(self, write):
        text_cmds = {0x04, 0x0B, 0x0C, 0x0E, 0x17}

        def is_text(f):
            return len(f) >= 5 and f[1] == 0x66 and f[3] in text_cmds

        t0 = time.time()
        time.sleep(0.05)
        self._blank(write)
        for delay, hx in INIT_SEQUENCE:
            if self.stop.is_set():
                return
            f = bytes.fromhex(hx)
            if f[1] in (0x1D, 0x1E) or is_text(f):
                continue
            if delay:
                time.sleep(delay / 1000.0)
            write(f, 1000)
            time.sleep(0.002)
        time.sleep(0.1)
        for hx in LAYER_PLUGIN_MIXER:
            if self.stop.is_set():
                return
            f = bytes.fromhex(hx)
            if not is_text(f):
                write(f)
                time.sleep(0.002)
        time.sleep(0.1)
        self._blank(write)
        for s in range(8):
            write(P.motor_enable(s, True))
        log("UF8: ready (init %.1f s)" % (time.time() - t0))

    def _blank(self, write):
        write(P.plugin_slot_active())
        for s in range(8):
            for f in (P.plugin_slot_name(s, " " * 8), P.strip_text_upper(s, " " * 8),
                      P.strip_text_lower(s, ""), P.channel_strip_type(s, ""),
                      P.fader_db_readout(s, ""), P.value_line(s, ""),
                      P.channel_number(s, "  ")):
                write(f)
                time.sleep(0.002)
        write(P.vpot_readout_bar([0] * 8))

    comp_gr = [0] * 8                         # set by UF8Surface.tick from the SSL plug-ins
    gate_gr = [0] * 8

    def periodic(self, now):
        out = []
        if now - self._hb >= 0.020:
            self._hb = now
            out += [bytes([0xFF, 0x66, 0x21, 0x09] + [0] * 59 + [0x90]),
                    bytes([0xFF, 0x66, 0x21, 0x0A] + [0] * 59 + [0x91]),
                    P._frame(0x66, 0x09, 0x15, *self.comp_gr),     # per-strip COMP / GATE rows
                    P._frame(0x66, 0x09, 0x16, *self.gate_gr),
                    bytes([0xFF, 0x5B, 0x02, 0x00, 0x00, 0x5D])]
        if now - self._pm >= 0.150:
            self._pm = now
            out.append(bytes([0xFF, 0x1B, 0x01, self._pmc, (0x1C + self._pmc) & 0xFF]))
            self._pmc = (self._pmc + 1) & 3
        return out

    def feed(self, data):
        for f in self.asm.feed(data):
            self.on_frame(f)


class UF8Surface:
    def __init__(self, trace=False):
        self.dev = UF8Device(self.on_uf8_frame, trace)
        self.dev.on_ready = self.repaint
        mixer.attach(self)
        self.lock = threading.RLock()
        self.touched = [False] * 8
        self.motor_on = [True] * 8
        self.hand_pb = [0] * 8
        self.grab = [uf8_fader.Grab() for _ in range(8)]   # reading a fader under the hand
        self.release_at = [0.0] * 8          # debounced touch release due then
        self.target_pb = [0] * 8
        self.names = [""] * 8
        self.lower = [""] * 8
        self.numbers = [""] * 8               # mixer channel numbers (colour bar, top left)
        self.track_types = [""] * 8           # AUDIO, INST, BUS ... (colour bar, before the SSL plug-in)
        self.l2 = False                       # the script's LAYER 2 (synths) is showing
        self.l2_flip = False                  # ... with FLIP: the faders hold the synth controls
        self.fader_sx = False                 # fader moves go to the script as SysEx 18 (synth FLIP)
        self.flip_pb = [0] * 8                # synth FLIP: each fader's position and its value text
        self.flip_text = [""] * 8
        self.readout = [""] * 8
        self.colours = [(0, 0, 0)] * 8
        self.active = [False] * 8
        self.leds = {}                       # (strip, cls) -> bool
        self.gleds = {k: 0 for k in GLOBAL_LEDS}   # id -> 0 off / 1 dim / 2 on: dark until used
        self.gcolour = {}                    # id -> (r, g, b) 0-127; white if absent
        self.topsoft = [0] * 8               # keys above the scribble strips: 0 off / 1 dim / 2 lit
        self.topsoft_rgb = [(127, 127, 127)] * 8
        self.gfollow = set()                 # keys Cubase lights through their binding
        self.ring = [0.5] * 8
        self.ring_mode = [1] * 8             # V-Pot ring style per strip: 1 dot, 2 fill from the left
        self.ring_mode_sent = None
        self.meters = [0] * 8
        self.meters_dirty = False
        self.meter_t = [0.0] * 8             # when Cubase last sent each strip's level
        self.meter_shown = None              # the 16 bytes last drawn
        self.strip_type = [None] * 8         # the SSL plug-in label drawn on each strip (4K E, CS 2)
        self.param_until = [0.0] * 8         # a UC1 parameter readout on this strip until then
        self.type_check = 0.0
        self.fx_vpots = False                # V-Pots drive an effect: send turns as SysEx
        self.vpot_sx = 0                     # bit s: strip s's V-Pot turns go as SysEx too (combined panner)
        self.sel_rec = False                 # SEL keys record-enable (REC mode)
        self.uniform = False                 # all screens in the selected track's colour
        self.sel_rgb = None                  # the selected track's colour (0-255)
        self.enc_mode = 0                    # CHANNEL encoder: 0 track, 1 nav, 2 nudge, 3 focus
        self.peers = {}
        self.host = False                    # has Cubase talked to us yet? (layer keys dark till then)
        self.port = MidiPort(PORT_NAME, self.on_midi)
        # LAYER 3 = orchestral CC faders, handled here in the bridge
        self.layer = 1
        self.orch = False
        self.cc_auto = False                 # on LAYER 3 because the instrument is played by CC only
        self.gsrc = {}                       # key id -> the colour the script asked for (before yours)
        self.topsoft_src = [None] * 8
        self.held_shortcut = set()           # keys whose press fired your shortcut (release too)
        for i, bid in enumerate((0x40, 0x41, 0x42)):   # the layer keys belong to the bridge
            f = settings.layers()[i]                   # what this key holds (Controllers page)
            self.gcolour[bid] = SC.own_colour("uf8", SC.LAYER_ROLES[f - 1], LAYER_COLOURS[f - 1])
            self.gleds[bid] = 2 if f == 1 else 1
        self.cc_def = settings.orchestral_faders()
        self.cc_vdef, self.cc_kdef = settings.orchestral_controls()
        self.cc_chan = max(1, min(16, int(settings.SETTINGS["orchestral"].get("channel", 1)))) - 1
        self.cc = [100 if c == 7 else 127 if c == 11 else 64 for c, _ in self.cc_def]
        self.cc_v = [64] * 8                 # LAYER 3: the V-Pots' own CCs (when the profile gives them)
        self.cc_k = [0] * 8                  # ... and the soft keys' (0 / 127)
        self.top_zone = [""] * 8             # the label over each soft key (SysEx 24 from the script)
        self.bank = 0                        # DAW Control: the top soft keys' bank (0 = their own job)
        self.fx_pages = 0                    # a plug-in's pages on the top soft keys (they win over a bank)
        self.bank_down = set()               # bank keys held (lit while held)
        self.imap_watch = instrument_maps.Watcher()
        self.imap_check = 0.0
        self.callbacks = []                  # (when, token): SysEx 37 call-backs for the script
        self.track_names = [""] * 8          # each strip's track (SysEx 39), for the SSL plug-in meters
        self.comp_hold = [0] * 8
        self.sel_mask = -1
        self.slot_poll = 0.0
        self.cc_port = MidiPort(settings.SETTINGS["orchestral"].get("port", "SSL CC"), lambda m: None)

    # ---------------------------------------------------------- UF8 -> Cubase

    def midi(self, msg):
        self.port.send(msg)

    def hello(self):
        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x7F, 0xF7])
        if self.bank:                            # a script loaded again: the bank it is on
            kind = 1 if SC.banks()[self.bank - 1]["kind"] == "strip" else 0
            self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x19, 0, self.bank, kind, 0xF7])

    def on_uf8_frame(self, f):
        cmd = f[1]
        if cmd == 0x22 and f[2] == 0x03:            # only a hand keeps the surfaces lit (lights.py)
            if lights.hand("uf8", f[3], arrives=f[5] == 1):
                return                               # it woke them from sleep: nothing else
        elif cmd == 0x24 and f[2] == 0x02:
            if lights.hand("uf8"):
                return
        elif cmd == 0x20 and f[2] == 0x02:
            lights.hand("uf8", arrives=f[4] == 1, swallow=False)   # a fader works even from sleep
        elif cmd == 0x21 and f[2] == 0x03 and f[3] < 8 and self.touched[f[3]]:
            lights.hand("uf8", arrives=False)
        if cmd == 0x21 and f[2] == 0x03:
            # A fader under the hand, read as Rea-Sixty does (Uf8Fader.h, main.cpp): both
            # streams (the one without bit 7 reads ~70 high), the end stops, and the readback
            # offset measured at the touch (the first bit-7 frame against where the motor
            # was), so the value doesn't jump when you grab it. Every position goes back to
            # the UF8 with bit 7 set: its motor target follows the hand, so nothing jumps on
            # release either.
            s = f[3]
            if s >= 8 or not self.touched[s]:
                return
            with self.lock:
                got = self.grab[s].read(f[4], f[5])
                if got is None:
                    return                           # no offset measured yet for this touch
                echo, pb = got
                self.dev.send(P.fader_echo(s, echo))
                if pb is None:
                    return                           # jitter
                self.hand_pb[s] = pb
            mirror.fader("UF8", s, pb / P.FADER_PB_MAX)
            if self.synth_layer() and not self.l2_flip and not self.orch:
                return                               # LAYER 2 without an instrument view: the faders rest
            if self.fader_sx and not self.orch:     # synth FLIP: the control on this fader
                self.flip_pb[s] = pb
                v = round(pb * MIDI_PB_MAX / P.FADER_PB_MAX)
                self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x18, s, v & 0x7F, (v >> 7) & 0x7F, 0xF7])
                return
            if self.orch:
                self.set_cc(s, round(pb * 127 / P.FADER_PB_MAX), from_fader=True)
                return
            self.target_pb[s] = pb                   # what Cubase now has (it may not echo it)
            v = round(pb * MIDI_PB_MAX / P.FADER_PB_MAX)
            self.midi([0xE0 | s, v & 0x7F, (v >> 7) & 0x7F])
        elif cmd == 0x20 and f[2] == 0x02:
            # Touch: the motor lets go at once (ahead of anything queued). The release is
            # debounced (the sensor bounces under a held finger): the motor takes the fader
            # back only after 150 ms without touch (commit_releases).
            s, on = f[3], f[4] == 1
            if s >= 8:
                return
            with self.lock:
                if not on:
                    if self.touched[s]:
                        self.release_at[s] = time.monotonic() + TOUCH_RELEASE_QUIET
                    return
                self.release_at[s] = 0.0
                if self.touched[s]:
                    return                           # a bounce: still the same touch
                self.touched[s] = True
                self.grab[s].begin(self.cc_pb(s) if self.orch else self.fader_pb(s))
                self.dev.send_first(P.motor_enable(s, False))
                self.motor_on[s] = False
            mirror.touch("UF8", s, True)
            if (not self.orch and not self.sel_rec and not self.leds.get((s, P.SEL)) and
                    not self.synth_layer() and settings.SETTINGS["fader_touch_selects"].get("enabled")):
                sel = 0x22 + 3 * s                   # touch selects the track: press its SEL
                self.midi([0x90 | CH_BUTTON, sel, 127])
                self.midi([0x90 | CH_BUTTON, sel, 0])
            if not self.orch and not self.fader_sx and (not self.synth_layer() or self.l2_flip):
                self.midi([0x90 | CH_STRIP, TOUCH_NOTE0 + s, 127])
        elif cmd == 0x24 and f[2] == 0x02:
            pot, d = f[3], P.vpot_delta(f[4])
            if d == 0:
                return
            mirror.turned("UF8", pot)
            if pot < 8 and self.orch:            # its own CC, or fine-tune the CC of the fader below
                with self.lock:
                    if self.cc_vdef[pot][0] is not None:
                        self.set_cc_vpot(pot, self.cc_v[pot] + max(-8, min(8, d)))
                    else:
                        self.set_cc(pot, self.cc[pot] + max(-8, min(8, d)), from_fader=False)
            elif pot < 8 and (self.fx_vpots or self.vpot_sx >> pot & 1):   # effect / combined panner
                d = max(-63, min(63, d))
                self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x10, pot, d + 64, 0xF7])
            elif pot < 8:
                mag = min(63, abs(d))
                self.midi([0xB0 | CH_STRIP, VPOT_CC0 + pot, mag if d > 0 else 64 + mag])
            elif self.enc_mode == 3:             # FOCUS: mouse wheel over whatever is under the pointer
                scroll.scroll(d * int(settings.SETTINGS["encoder_focus"].get("lines", 1)))
            else:
                mag = min(63, abs(d))
                self.midi([0xB0 | CH_STRIP, ENCODER_CC, mag if d > 0 else 64 + mag])
                if self.enc_mode == 0:           # Track mode: the script steps the mixer channels
                    self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x15, 0, 64 + max(-4, min(4, d)), 0xF7])
                note = 1 if d > 0 else 0
                for _ in range(min(abs(d), 4)):
                    self.midi([0x90 | CH_PULSE, note, 127])
                    self.midi([0x90 | CH_PULSE, note, 0])
        elif cmd == 0x22 and f[2] == 0x03:
            bid, pressed = f[3], f[5] == 1
            mirror.press("UF8", bid, pressed)
            if bid in (0x40, 0x41, 0x42):         # a LAYER key: the function it holds; the script
                f = settings.layers()[bid - 0x40]   # sees that function's key (1 DAW, 2 instr., 3 CC)
                if pressed:
                    self.cc_auto = False         # your choice from here on
                    self.set_layer(f)
                bid = 0x3F + f
            if False and pressed and bid == TRIM_KEY:   # TRIM: now done by the script (instrument window)
                from services import keys
                keys.send(TRIM_SHORTCUT, "TRIM")
            if self.layer == 1 and not self.orch:
                if bid in BANK_KEYS:             # SOFT 1-5: a bank on the top soft keys (again: off)
                    if pressed:
                        n = BANK_KEYS.index(bid) + 1
                        self.set_bank(0 if n == self.bank else n)
                    return
                if bid == VPOT_KEY and pressed and self.bank:
                    self.set_bank(0)             # V-POT: the top soft keys' own job again
                if 0x18 <= bid <= 0x1F and self.bank_keys():
                    self.bank_press(bid - 0x18, pressed)
                    return
                if bid in (PAGE_LEFT, PAGE_RIGHT) and self.strip_bank():
                    if pressed:                  # the channel strip's pages, not the bank's shift
                        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x1B, 0, 63 if bid == PAGE_LEFT else 65, 0xF7])
                    return
            if bid == FLIP_KEY and (self.orch or self.synth_layer()):
                return                           # no FLIP on LAYER 2 / 3: faders, V-Pots and keys are mapped
            if self.orch and 0x18 <= bid <= 0x1F:
                if pressed:
                    self.cc_key(bid - 0x18)
                return
            if self.orch and (0x08 <= bid <= 0x0F or 0x20 <= bid <= 0x37):
                return                           # strip keys do nothing on the CC layer
            if self.synth_layer() and 0x20 <= bid <= 0x37:
                return                           # SOLO / CUT / SEL are the mixer's: not on LAYER 2
            if bid in self.held_shortcut and not pressed:
                self.held_shortcut.discard(bid)   # the release of a key that fired your shortcut
                return
            sc = SC.shortcut("uf8", bid, SC.SHIFT[0]) if pressed else None
            if sc:                               # your keyboard shortcut on this key: not Cubase's
                from services import keys
                self.held_shortcut.add(bid)
                keys.send(sc, "UF8 key")
                return
            if bid < 128:
                self.midi([0x90 | CH_BUTTON, bid, 127 if pressed else 0])

    # ---------------------------------------------------------- Cubase -> UF8

    def on_midi(self, msg):
        if not msg:
            return
        if not self.host:                    # Cubase is here: the layer keys can light up
            self.host = True
            if self.dev.ready.is_set():
                with self.lock:
                    for bid in LAYER_KEYS:
                        self.paint_gled(bid)
        st = msg[0]
        typ, ch = st & 0xF0, st & 0x0F
        with self.lock:
            if st == 0xF0:
                self.on_sysex(msg)
            elif typ == 0xE0 and ch < 8 and len(msg) >= 3:
                pb = round((msg[1] | (msg[2] << 7)) * P.FADER_PB_MAX / MIDI_PB_MAX)
                if self.touched[ch]:
                    return                           # the hand has this fader: Cubase's late echoes would pull it back on release
                self.target_pb[ch] = pb
                if not self.touched[ch] and not self.orch and not self.fader_sx and (not self.synth_layer() or self.l2_flip):
                    frames, self.motor_on[ch] = P.fader_drive(ch, pb, self.motor_on[ch])
                    self.dev.send_many(frames)
            elif typ in (0x90, 0x80) and ch == CH_BUTTON and len(msg) >= 3:
                on = typ == 0x90 and msg[2] > 0
                sb = P.strip_button(msg[1])
                if sb:
                    self.leds[sb] = on
                    if not self.orch:
                        self.paint_led(*sb)
                elif msg[1] in self.gfollow:        # only keys bound to an on/off in Cubase
                    self.gleds[msg[1]] = 2 if on else 1
                    self.paint_gled(msg[1])

    def on_sysex(self, msg):
        if len(msg) < 6 or msg[1] != 0x7D or msg[2] != 0x55 or msg[3] != DEV_BYTE:
            return
        cmd = msg[4]
        if cmd == 0x7F:
            self.repaint()
            mixer.hello()                    # the app's Mixer feed, if its page is open
            return
        if 0x20 <= cmd <= 0x23:
            self.on_scan(cmd, "".join(chr(c) for c in msg[6:-1]))
            return
        if len(msg) < 7:
            return
        s, data = msg[5], list(msg[6:-1])
        if 0x50 <= cmd <= 0x5D:              # the app's Mixer view (services/mixer.py)
            mixer.on_script(cmd, s, data)
            return
        if 0x40 <= cmd <= 0x46 and cmd != 0x45:   # learned maps (see maps.py)
            maps.handle(cmd, "".join(chr(c) for c in data), self.peers)
            return
        if cmd == 0x45:                      # learn mode on / off: the UC1 learns too
            uc1 = self.peers.get("uc1")
            if uc1:
                uc1.midi([0xF0, 0x7D, 0x55, 0x43, 0x45, 1 if data and data[0] else 0, 0xF7])
            return
        if cmd == 0x35:                      # screens: 1 = all in the selected track's colour
            self.uniform = bool(data and data[0])
            self.paint_colours()
            return
        if cmd == 0x36 and len(data) >= 3:   # the selected track's colour
            self.sel_rgb = tuple(min(255, c * 2 + (c >> 6)) for c in data[:3])
            if self.orch or self.uniform:
                self.paint_colours()
            return
        if cmd == 0x37 and data:             # call the script back in ~150 ms (it has no timer)
            self.callbacks.append((time.monotonic() + 0.15, data[0] & 0x7F))
            return
        if cmd == 0x38 and len(data) >= 2:   # FLIP: the UF1's fader flips too
            uf1 = self.peers.get("uf1")
            if uf1:
                uf1.midi([0xF0, 0x7D, 0x55, 0x46, 0x14, data[0] & 1, data[1] & 0x0F, 0xF7])
            return
        if cmd == 0x39:                      # strip s's track name, whatever the screens show
            if s < 8:
                self.track_names[s] = ascii_text(data)
            return
        if cmd == 0x34:                      # SEL keys in REC mode (no fader-touch select)
            self.sel_rec = bool(data and data[0])
            return
        if cmd == 0x32 and data:             # CHANNEL encoder mode, chosen by the script
            self.enc_mode = data[0]
            return
        if cmd == 0x3D and data:             # the selected strip's pan width mode: the UF1's pot mirrors it
            uf1 = self.peers.get("uf1")
            if uf1:
                uf1.midi([0xF0, 0x7D, 0x55, 0x46, 0x19, 1 if data[0] else 0, 0xF7])
            return
        if cmd == 0x3C and len(data) >= 3:   # LAYER 2 <on> <FLIP> <faders as SysEx>
            l2, flip, sx = bool(data[0]), bool(data[1]), bool(data[2])
            if (l2, flip, sx) != (self.l2, self.l2_flip, self.fader_sx):
                self.l2, self.l2_flip, self.fader_sx = l2, flip, sx
                if not self.orch:
                    self.l2_refresh()
            return
        if cmd == 0x3A and len(data) >= 2 and s < 8:   # synth FLIP: <lo> <hi> <value text>
            if not self.touched[s]:              # the hand has it: no late echoes
                self.flip_pb[s] = round((data[0] | (data[1] << 7)) * P.FADER_PB_MAX / MIDI_PB_MAX)
            self.flip_text[s] = ascii_text(data[2:])[:6]
            if self.fader_sx and not self.orch:
                if not self.touched[s]:
                    frames, self.motor_on[s] = P.fader_drive(s, self.flip_pb[s], self.motor_on[s])
                    self.dev.send_many(frames)
                self.paint_readout(s)
            return
        if cmd == 0x3B and len(data) >= 2:   # strips whose PAN V-Pot the script drives (combined panner)
            self.vpot_sx = data[0] | (data[1] << 7)
            return
        if cmd == 0x30:                      # effects view on / off (and its pages on the top soft keys)
            was = self.bank_keys()
            self.fx_vpots = bool(data and data[0])
            self.fx_pages = data[1] if self.fx_vpots and len(data) > 1 else 0
            if was != self.bank_keys():
                self.paint_top_keys()
            return
        if cmd == 0x31 and data:             # a plug-in window opened: the UC1 follows it
            uc1 = self.peers.get("uc1")
            if uc1:
                uc1.midi([0xF0, 0x7D, 0x55, 0x43, 0x12, data[0] & 0x7F, 0xF7])
            return
        if cmd == 0x07 and 0x18 <= s <= 0x1F and data:   # soft key above strip s - 0x18
            i = s - 0x18
            self.topsoft[i] = min(2, data[0])
            self.topsoft_src[i] = tuple(data[1:4]) if len(data) >= 4 else (127, 127, 127)
            self.topsoft_rgb[i] = SC.topsoft_colour(self.topsoft_src[i])
            if not self.orch and not self.bank_keys():
                self.dev.send_many(top_soft_frames(i, self.topsoft[i], self.topsoft_rgb[i]))
            return
        if cmd == 0x07:
            if s in GLOBAL_LEDS and data and s not in (0x40, 0x41, 0x42):
                if s == FLIP_KEY and data[0] and self.synth_layer():
                    data = [0]                       # LAYER 2: no FLIP
                st = data[0]
                if st == 3:                          # 3 = dim until Cubase lights it
                    self.gfollow.add(s)
                    st = 2 if self.gleds[s] == 2 else 1
                else:
                    self.gfollow.discard(s)
                self.gsrc[s] = tuple(data[1:4]) if len(data) >= 4 else (127, 127, 127)
                self.gcolour[s] = SC.lamp_colour("uf8", s, self.gsrc[s])   # yours, when you set one
                self.gleds[s] = min(2, st)
                if s in BANK_KEYS and self.layer == 1:
                    self.paint_bank_keys()       # DAW Control: SOFT 1-5 show the banks
                else:
                    self.paint_gled(s)
                uf1 = self.peers.get("uf1")
                if s == 0x54 and uf1:                # the UF1's FLIP shows the UF8's state
                    uf1.mirror_lamp(0x38, self.gleds[s])
            return
        if cmd == 0x33 and data:             # scroll the timeline: data[0] 1 = right, 0 = left
            scroll.hscroll(1 if data[0] else -1)
            return
        if cmd == 0x1A:                      # a line for the log from the script
            log("UF8 script: " + ascii_text(data))
            return
        if cmd == 0x2E:                      # LAYER 2 shows this instrument: CC-only ones go to LAYER 3
            self.instrument_shown(ascii_text(data))
            return
        if cmd == 0x28:                      # instrument map please <cid> (LAYER 2)
            for m in instrument_maps.messages(ascii_text(data).strip()):
                self.midi(m)
            return
        if s >= 8:
            return
        if cmd == 0x24:                      # the label over strip s's soft key
            self.top_zone[s] = ascii_text(data)[:12]
            if not self.orch and not self.bank_keys():
                self.dev.send(P.plugin_slot_name(s, self.top_zone[s].ljust(8)))
            return
        if self.orch:                        # CC layer showing: remember, paint on return
            self.remember_strip(cmd, s, data)
            return
        text = ascii_text(data)
        if cmd == 0x01:
            text = smart_abbrev(text, P.SCRIBBLE_CHARS)
            self.names[s] = text
            self.dev.send(P.strip_text_upper(s, text.ljust(P.SCRIBBLE_CHARS)))
        elif cmd == 0x02 and len(data) >= 4:
            self.colours[s] = tuple(min(255, c * 2 + (c >> 6)) for c in data[:3])
            self.active[s] = bool(data[3])
            self.paint_colours()
            self.paint_led(s, P.SEL)
        elif cmd == 0x3E:
            self.numbers[s] = text[:3]
            self.paint_number(s)
            self.paint_sel_mask()
        elif cmd == 0x3F:
            self.track_types[s] = text[:7]
            self.paint_strip_types()
        elif cmd == 0x03:
            self.lower[s] = text
            if not self.param_until[s]:          # a parameter readout has the line for now
                self.draw_lower(s)
        elif cmd == 0x04:
            self.readout[s] = text
            self.paint_readout(s)
        elif cmd == 0x05 and data:
            self.meters[s] = data[0]
            self.meter_t[s] = time.monotonic()
            self.meters_dirty = True
        elif cmd == 0x06 and data:
            self.ring[s] = data[0] / 127.0
            self.ring_mode[s] = data[1] if len(data) >= 2 and data[1] in RING_MODES else 1
            self.paint_ring()

    # ---------------------------------------------------------- plug-in scan

    def on_scan(self, cmd, text):
        """0x20 begin <track>, 0x21 line, 0x23 continuation of the last line,
        0x22 end <summary>: written to ../scans/<time> <track>.txt"""
        if cmd == 0x20:
            self.scan_track = text or "track"
            self.scan_lines = ["Plug-in parameter scan, track: %s" % self.scan_track,
                               "Taken %s by ssl_bridge" % time.strftime("%Y-%m-%d %H:%M:%S"), ""]
            log("UF8: scanning plug-ins on track %r ..." % self.scan_track)
        elif not hasattr(self, "scan_lines"):
            return
        elif cmd == 0x21:
            self.scan_lines.append(text)
        elif cmd == 0x23 and self.scan_lines:
            self.scan_lines[-1] += text
        elif cmd == 0x22:
            import os
            import re
            from core import paths
            folder = os.path.join(paths.ROOT, "scans")
            os.makedirs(folder, exist_ok=True)
            safe = re.sub(r"[^A-Za-z0-9 _.-]", "_", self.scan_track).strip() or "track"
            path = os.path.join(folder, "%s %s.txt" % (time.strftime("%Y-%m-%d %H%M%S"), safe))
            self.scan_lines += ["", "Summary: " + text]
            with open(path, "w", encoding="utf-8") as f:
                f.write("\n".join(self.scan_lines) + "\n")
            log("UF8: scan saved (%s): %s" % (text, path))
            del self.scan_lines

    # ---------------------------------------------------------- LAYER 3: orchestral CC

    def instrument_shown(self, text):
        """the script's LAYER 2 instrument changed: one you play by MIDI CC only (plugin_kinds
        "cc") takes the UF8 to LAYER 3; back to LAYER 2 when the next one isn't"""
        cid, _, name = text.partition("|")
        try:
            from services import plugin_kinds
            cc = bool(cid or name) and plugin_kinds.cc_only(cid.strip(), name.strip())
        except Exception as e:
            log("UF8: can't tell if %s is CC only (%s)" % (name or cid, e))
            return
        if cc and self.layer == 2:
            self.cc_auto = True
            log("UF8: %s is played by MIDI CC: LAYER 3" % (name or cid))
            self.set_layer(3)
        elif not cc and self.cc_auto and self.layer == 3:
            self.cc_auto = False
            self.set_layer(2)

    def set_layer(self, n):
        with self.lock:
            self.layer = n                       # the function: 1 DAW Control, 2 Instruments, 3 MIDI CC
            self.paint_layer_keys()
            self.paint_bank_keys()
            if n == 3 and not self.orch:
                self.cc_def = settings.orchestral_faders()          # settings.json may have changed
                self.cc_vdef, self.cc_kdef = settings.orchestral_controls()
                self.orch = True
                self.paint_colours()
                log("UF8: layer 3, faders send MIDI CC (%s) on '%s'" % (
                    settings.SETTINGS["orchestral"].get("profile"), self.cc_port.name))
                self.paint_orch()
            elif n != 3 and self.orch:
                self.orch = False
                self.repaint()                   # colours back to the script's choice
            elif not self.orch:                  # LAYER 1 <-> 2
                self.l2_refresh()
            self.paint_top_keys()

    def cc_pb(self, s):
        return round(self.cc[s] * P.FADER_PB_MAX / 127)

    def set_cc(self, s, v, from_fader):
        cc, _ = self.cc_def[s]
        v = max(0, min(127, int(v)))
        if cc is None or v == self.cc[s]:
            return
        self.cc[s] = v
        self.cc_port.send([0xB0 | self.cc_chan, cc, v])
        self.dev.send(P.fader_db_readout(s, str(v), ""))
        self.paint_ring_values()
        if not from_fader and not self.touched[s]:
            frames, self.motor_on[s] = P.fader_drive(s, self.cc_pb(s), self.motor_on[s])
            self.dev.send_many(frames)

    def set_cc_vpot(self, s, v):
        """LAYER 3: a V-Pot with its own CC"""
        cc, name = self.cc_vdef[s]
        v = max(0, min(127, int(v)))
        if cc is None or v == self.cc_v[s]:
            return
        self.cc_v[s] = v
        self.cc_port.send([0xB0 | self.cc_chan, cc, v])
        self.dev.send(P.value_line(s, cc_line(name, v)))
        self.paint_ring_values()

    def cc_key(self, i):
        """LAYER 3: a soft key with a CC: on (127) / off (0)"""
        cc, _ = self.cc_kdef[i]
        if cc is None:
            return
        with self.lock:
            self.cc_k[i] = 0 if self.cc_k[i] else 127
            self.cc_port.send([0xB0 | self.cc_chan, cc, self.cc_k[i]])
            self.dev.send_many(top_soft_frames(i, 2 if self.cc_k[i] else 1, (127, 127, 127)))

    def paint_ring_values(self):
        self.dev.send(P.vpot_readout_bar([P.vpot_pos_unipolar((self.cc_v[s] if self.cc_vdef[s][0] is not None
                                                               else self.cc[s]) / 127.0) for s in range(8)]))
        if self.ring_mode_sent != [1] * 8:              # LAYER 3: dots, whatever the mixer had
            self.ring_mode_sent = [1] * 8
            self.dev.send(P.vpot_mode([1] * 8))

    def paint_orch(self):
        for s in range(8):
            cc, name = self.cc_def[s]
            self.dev.send(P.strip_text_upper(s, smart_abbrev(name, P.SCRIBBLE_CHARS).ljust(P.SCRIBBLE_CHARS)))
            vcc, vname = self.cc_vdef[s]
            if vcc is not None:                     # the V-Pot's own CC: its name and value
                self.dev.send(P.value_line(s, cc_line(vname, self.cc_v[s])))
            else:
                self.dev.send(P.value_line(s, ""))
                self.dev.send(P.strip_text_lower(s, ("CC%d" % cc) if cc is not None else ""))
            kcc, kname = self.cc_kdef[s]
            self.dev.send(P.plugin_slot_name(s, (kname if kcc is not None else "").ljust(8)[:12]))
            self.dev.send(P.channel_number(s, "  "))
            self.dev.send(P.fader_db_readout(s, str(self.cc[s]) if cc is not None else "", ""))
            for cls in (P.SOLO, P.CUT, P.SEL):
                self.dev.send_many(P.strip_led(s, cls, False, P.LED_WHITE))
            kcc = self.cc_kdef[s][0]
            self.dev.send_many(top_soft_frames(s, 0 if kcc is None else 2 if self.cc_k[s] else 1, (127, 127, 127)))
            if not self.touched[s]:                 # never yank a fader out of the hand
                frames, self.motor_on[s] = P.fader_drive(s, self.cc_pb(s) if cc is not None else 0, False)
                self.dev.send_many(frames)
        self.dev.send_many(P.vu_meter([0] * 16))
        self.paint_ring_values()

    def remember_strip(self, cmd, s, data):
        text = ascii_text(data)
        if cmd == 0x01:
            self.names[s] = smart_abbrev(text, P.SCRIBBLE_CHARS)
        elif cmd == 0x02 and len(data) >= 4:
            self.colours[s] = tuple(min(255, c * 2 + (c >> 6)) for c in data[:3])
            self.active[s] = bool(data[3])
            self.paint_colours()             # colours still follow the tracks
        elif cmd == 0x3E:
            self.numbers[s] = text[:3]
        elif cmd == 0x3F:
            self.track_types[s] = text[:7]
        elif cmd == 0x03:
            self.lower[s] = text
        elif cmd == 0x04:
            self.readout[s] = text
        elif cmd == 0x05 and data:
            self.meters[s] = data[0]
            self.meter_t[s] = time.monotonic()
        elif cmd == 0x06 and data:
            self.ring[s] = data[0] / 127.0
            self.ring_mode[s] = data[1] if len(data) >= 2 and data[1] in RING_MODES else 1

    # ---------------------------------------------------------- painting

    def paint_colours(self):
        if (self.orch or self.uniform) and self.sel_rgb:     # plug-in / synth / CC views:
            idx = [P.bar_index_for_rgb(self.sel_rgb)] * 8     # every screen in the selected track's colour
        else:
            idx = [P.bar_index_for_rgb(c) if a else 0 for c, a in zip(self.colours, self.active)]
        self.dev.send(P.color_command(idx))

    def fader_pb(self, s):
        """where strip s's fader belongs: the mixer's volume on LAYER 1; on LAYER 2 the
        instrument's parameter (Direct Access, SysEx 3A) or Quick Control (pitch bend)"""
        if self.fader_sx:
            return self.flip_pb[s]
        return 0 if self.synth_layer() and not self.l2_flip else self.target_pb[s]

    def l2_refresh(self):
        """LAYER 1 <-> 2: on the synth layer the mixer stays off the strips (faders at rest,
        SOLO / CUT / SEL dark, no numbers, types, readouts or meters)"""
        for s in range(8):
            if not self.touched[s]:
                frames, self.motor_on[s] = P.fader_drive(s, self.fader_pb(s), self.motor_on[s])
                self.dev.send_many(frames)
            for cls in (P.SOLO, P.CUT, P.SEL):
                self.paint_led(s, cls)
            self.paint_number(s)
            self.paint_readout(s)
        self.paint_strip_types()
        self.paint_sel_mask()
        self.meters_dirty = True

    def paint_led(self, s, cls):
        if self.synth_layer():                   # LAYER 2: the mixer's keys dark
            self.dev.send_many(P.strip_led(s, cls, False, (0x00, 0xF0, 0x00, 0xF0)))
            return
        on = self.leds.get((s, cls), False)
        # SOLO / CUT: dim white, yellow / red only when on. SEL: the track colour.
        if cls == P.SOLO:
            col = P.LED_YELLOW[:2] + P.LED_WHITE[2:]
        elif cls == P.CUT:
            col = P.LED_RED[:2] + P.LED_WHITE[2:]
        else:
            col = P.sel_colour_for_rgb(self.colours[s]) if self.active[s] else P.LED_WHITE
        self.dev.send_many(P.strip_led(s, cls, on, col))

    def paint_layer_keys(self):
        """the LAYER keys: each in its function's colour, the one on lit"""
        for i, bid in enumerate((0x40, 0x41, 0x42)):
            f = settings.layers()[i]
            self.gcolour[bid] = SC.own_colour("uf8", SC.LAYER_ROLES[f - 1], LAYER_COLOURS[f - 1])
            self.gleds[bid] = 2 if f == self.layer else 1
            self.paint_gled(bid)

    def recolour(self):
        """put your colours (settings.json "surfaces") on every key lamp again, and the LAYER
        keys' functions (Controllers page)"""
        self.paint_layer_keys()
        self.paint_bank_keys()
        self.paint_top_keys()
        for bid, rgb in self.gsrc.items():
            self.gcolour[bid] = SC.lamp_colour("uf8", bid, rgb)
        for bid in list(self.gcolour):
            if bid in GLOBAL_LEDS:
                self.paint_gled(bid)
        for i in range(8):
            if self.topsoft_src[i] is not None:
                self.topsoft_rgb[i] = SC.topsoft_colour(self.topsoft_src[i])
                if not self.orch and not self.bank_keys():
                    self.dev.send_many(top_soft_frames(i, self.topsoft[i], self.topsoft_rgb[i]))

    # ------------------------------------------------ DAW Control: soft-key banks
    def bank_keys(self):
        """True while the top soft keys hold a bank of commands (DAW Control, SOFT 1-5)"""
        return (bool(self.bank) and self.layer == 1 and not self.orch and not self.fx_pages
                and SC.banks()[self.bank - 1]["kind"] == "keys")

    def strip_bank(self):
        """True while the channel strip is across the strips (DAW Control, a bank of that kind)"""
        return bool(self.bank) and self.layer == 1 and not self.orch and SC.banks()[self.bank - 1]["kind"] == "strip"

    def set_bank(self, n):
        """0 = the top soft keys' own job (the track's instrument), 1-5 a bank; the script is told"""
        self.bank = n
        self.bank_down.clear()
        kind = 1 if n and SC.banks()[n - 1]["kind"] == "strip" else 0
        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x19, 0, n, kind, 0xF7])
        self.paint_bank_keys()
        self.paint_top_keys()
        log("UF8: soft-key bank %s" % (SC.banks()[n - 1]["name"] if n else "off (the tracks' own)"))

    def paint_bank_keys(self):
        """SOFT 1-5 on DAW Control: the bank shown lit, the others dim; elsewhere the script's"""
        if self.layer != 1 or self.orch:
            for bid in BANK_KEYS:
                self.paint_gled(bid)
            return
        on = SC.own_colour("uf8", "Soft-key bank: chosen", (127, 90, 0))
        off = SC.own_colour("uf8", "Soft-key bank: others", WHITE_127)
        for n, bid in enumerate(BANK_KEYS, 1):
            for fr in lamp_frames(bid, 2 if n == self.bank else 1, on if n == self.bank else off):
                self.dev.send(fr)

    def paint_top_key(self, i):
        if self.bank_keys():
            k = SC.bank_key(self.bank, i)
            st = 0 if not (k["label"] or k["press"]) else 2 if i in self.bank_down else 1
            self.dev.send_many(top_soft_frames(i, st, k["rgb"]))
            self.dev.send(P.plugin_slot_name(i, k["label"].ljust(8)))
        else:
            self.dev.send_many(top_soft_frames(i, self.topsoft[i], self.topsoft_rgb[i]))
            self.dev.send(P.plugin_slot_name(i, self.top_zone[i].ljust(8)))

    def paint_top_keys(self):
        if self.orch:
            return
        for i in range(8):
            self.paint_top_key(i)

    def bank_press(self, i, pressed):
        """a top soft key in a bank: your shortcut here, a Cubase command in the script"""
        if pressed:
            self.bank_down.add(i)
        else:
            self.bank_down.discard(i)
        self.paint_top_key(i)
        k = SC.bank_key(self.bank, i)
        c = k["shift"] if SC.SHIFT[0] else k["press"]
        if pressed and c and c[0] == "keys":
            from services import keys
            keys.send(c[1], "UF8 bank %d key %d" % (self.bank, i + 1))
        elif c and c[0] == "cmd":
            self.midi([0x90 | CH_BUTTON, 0x18 + i, 127 if pressed else 0])

    def paint_gled(self, bid):
        st = self.gleds[bid] if (self.host or bid not in LAYER_KEYS) else 0
        if bid == FLIP_KEY and self.orch:
            st = 0                               # no FLIP on LAYER 3
        for fr in lamp_frames(bid, st, self.gcolour.get(bid, (127, 127, 127))):
            self.dev.send(fr)

    def paint_ring(self):
        self.dev.send(P.vpot_readout_bar([P.vpot_pos_unipolar(v) for v in self.ring]))
        if self.ring_mode != self.ring_mode_sent:      # the ring style per strip (after the positions)
            self.ring_mode_sent = list(self.ring_mode)
            self.dev.send(P.vpot_mode(self.ring_mode))

    def repaint(self):
        self.sel_mask = -1
        self.strip_type = [None] * 8
        self.meter_shown = None
        with self.lock:
            self.dev.send(P.vpot_mode([1] * 8))
            self.ring_mode_sent = [1] * 8
            for s in range(8):
                self.dev.send(P.strip_text_upper(s, self.names[s].ljust(P.SCRIBBLE_CHARS)))
                self.paint_number(s)
                self.draw_lower(s)
                self.paint_readout(s)
                for cls in (P.SOLO, P.CUT, P.SEL):
                    self.paint_led(s, cls)
                self.paint_top_key(s)
                if not self.touched[s]:                 # never yank a fader out of the hand
                    frames, self.motor_on[s] = P.fader_drive(s, self.fader_pb(s), False)
                    self.dev.send_many(frames)
            for bid in GLOBAL_LEDS:
                self.paint_gled(bid)
            self.paint_bank_keys()
            self.paint_colours()
            self.paint_ring()

    def commit_releases(self, now):
        """touch releases that stayed released: the motor takes the fader back where the
        hand left it (or where the layer wants it)"""
        for s in range(8):
            if not self.release_at[s] or now < self.release_at[s]:
                continue
            with self.lock:
                self.release_at[s] = 0.0
                self.touched[s] = False
                pb = self.cc_pb(s) if self.orch else self.fader_pb(s)
                self.dev.send(P.fader_echo(s, pb))
                frames, self.motor_on[s] = P.fader_drive(s, pb, False)
                self.dev.send_many(frames[1:])
            mirror.touch("UF8", s, False)
            if not self.orch and not self.fader_sx and (not self.synth_layer() or self.l2_flip):
                self.midi([0x90 | CH_STRIP, TOUCH_NOTE0 + s, 0])

    def tick(self):
        """Called by the supervisor at ~30 Hz."""
        mixer.tick()
        self.commit_releases(time.monotonic())
        if self.callbacks:
            now = time.monotonic()
            due = [t for t in self.callbacks if t[0] <= now]
            if due:
                self.callbacks = [t for t in self.callbacks if t[0] > now]
                for _, token in due:
                    self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x37, 0x00, token, 0xF7])
        now_p = time.monotonic()
        if now_p - self.imap_check >= 1.0:       # a map saved in the app: the script asks again
            self.imap_check = now_p
            for cid in self.imap_watch.changed():
                self.midi(instrument_maps.changed_message(cid))
            if settings.reload_if_changed():
                with self.lock:                  # your colours, saved in the app: on the keys now
                    self.recolour()
            if self.orch and settings.orchestral_controls() != (self.cc_vdef, self.cc_kdef) or \
                    self.orch and settings.orchestral_faders() != self.cc_def:
                with self.lock:                  # the MIDI CC layer edited in the app: show it
                    self.cc_def = settings.orchestral_faders()
                    self.cc_vdef, self.cc_kdef = settings.orchestral_controls()
                    self.paint_orch()
        if now_p - self.slot_poll >= 0.33:       # the script re-reads the slot keys' bypass (PLUG-IN)
            self.slot_poll = now_p
            self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x14, 0x00, 0xF7])
        if self.dev.ready.is_set():
            self.paint_strip_gr()
            self.paint_sel_mask()
        if self.dev.ready.is_set() and self.orch and any(self.strip_type):
            for s in range(8):                       # LAYER 3: no plug-in labels on the CC strips
                self.strip_type[s] = ""
                self.dev.send(P.channel_strip_type(s, ""))
        if self.dev.ready.is_set():
            self.clear_params(time.monotonic())
        if self.dev.ready.is_set() and not self.orch:
            self.paint_meters()
            if time.monotonic() - self.type_check >= 0.5:
                self.type_check = time.monotonic()
                self.paint_strip_types()

    def synth_layer(self):
        return self.layer == 2 or self.l2

    def paint_number(self, s):
        """the track number in the colour bar; none on the synth layer (LAYER 2)"""
        self.dev.send(P.channel_number(s, (self.numbers[s] if not self.synth_layer() else "") or "  "))

    def paint_readout(self, s):
        """the fader readout: the volume; none on the synth layer; with FLIP there, the value
        of the synth control on the fader"""
        if self.fader_sx:
            t, u = self.flip_text[s], ""
        elif self.synth_layer() and not self.l2_flip:
            t, u = "", ""
        else:
            t = self.readout[s]
            u = "" if self.l2_flip else db_units(t)
        self.dev.send(P.fader_db_readout(s, t, u))

    def draw_lower(self, s):
        """the strip's second line: 7 characters, or the 19-character value line for
        longer text, centred; a full 19-character line as laid out ("Pan    -30 +50")"""
        t = self.lower[s]
        if len(t) >= 19:
            self.dev.send(P.value_line(s, t[:19]))
        elif len(t) > 7:
            self.dev.send(P.value_line(s, t.strip().center(19)))
        else:
            self.dev.send(P.value_line(s, ""))
            self.dev.send(P.strip_text_lower(s, t))

    def show_param(self, track, label, value):
        """SSL Plug-in Mixer style: the control being adjusted (a UC1 knob) on its
        track's strip: its name in the parameter zone, name + value on the value line"""
        if self.orch:
            return
        with self.lock:
            s = next((i for i in range(8) if track and self.track_names[i] == track), None)
            if s is None:
                s = next((i for i in range(8) if self.leds.get((i, P.SEL))), None)
            if s is None or not self.dev.ready.is_set():
                return
            from protocol.uf1_protocol import compose_value_line
            label = smart_abbrev(label, 11) if len(label) > 11 else label
            self.dev.send(P.plugin_slot_name(s, label.upper()))
            self.dev.send(P.value_line(s, compose_value_line(label, value[:8].strip())))
            self.param_until[s] = time.monotonic() + PARAM_HOLD

    def clear_params(self, now):
        for s in range(8):
            if self.param_until[s] and now >= self.param_until[s]:
                self.param_until[s] = 0.0
                self.dev.send(P.plugin_slot_name(s, " " * 8))   # spaces: empty brings back "BYPASS"
                self.dev.send(P.value_line(s, ""))
                self.draw_lower(s)

    def paint_meters(self):
        """Each strip's meter, as in SSL's Plug-in Mixer: input = the SSL channel
        strip's own input level when the track has one, output = Cubase's level.
        Cubase may stop sending levels (transport stopped, a track disabled) without
        a last 0, so a level that isn't refreshed falls away instead of freezing."""
        from services import sslcore
        core = sslcore.get()
        now = time.monotonic()
        for s in range(8):
            if self.meters[s] and now - self.meter_t[s] > METER_HOLD:
                self.meters[s] = max(0, self.meters[s] - METER_FALL)   # ~26 dB a second, SSL's fall
        lv = []
        for s in range(8):
            if self.synth_layer():                   # levels on LAYER 1 only
                lv += [0, 0]
                continue
            out = P.vu_byte(self.meters[s] / 127.0 * 60.0 - 60.0)     # 0-127 = -60..0 dB from the script
            ins = core.strip_input(self.track_names[s]) if core and self.track_names[s] else None
            lv += [P.vu_byte(max(ins)) if ins else out, out]
        if lv != self.meter_shown or self.meters_dirty:
            self.meters_dirty = False
            self.meter_shown = lv
            self.dev.send_many(P.vu_meter(lv))

    def paint_strip_types(self):
        """the strip-type zone (the colour bar's text): the channel's type, then the SSL
        plug-in on its track ("AUDIO 4K E", "BUS CS 2", "INPUT")"""
        from services import sslcore
        core = sslcore.get()
        for s in range(8):
            ssl = core.strip_label(self.track_names[s]) if core and self.track_names[s] else ""
            t = "" if self.synth_layer() else ("%s %s" % (self.track_types[s], ssl)).strip()[:12]
            if t != self.strip_type[s]:
                self.strip_type[s] = t
                self.dev.send(P.channel_strip_type(s, t))

    def paint_strip_gr(self):
        """COMP / GATE rows from each strip's SSL channel strip (via sslcore);
        the heartbeat carries them every 20 ms"""
        from services import sslcore
        core = sslcore.get()
        comp, gate = [0] * 8, [0] * 8
        for s in range(8):
            gr = core.strip_gr(self.track_names[s]) if core and not self.orch and not self.synth_layer() else None
            c = P.gr_byte(gr[0]) if gr else 0
            h = self.comp_hold[s]                       # fall one step a tick, as SSL's meter does
            self.comp_hold[s] = c if c > h else max(c, h - 1)
            comp[s] = self.comp_hold[s]
            gate[s] = P.gr_byte(gr[1]) if gr else 0
        self.dev.comp_gr, self.dev.gate_gr = comp, gate

    def paint_sel_mask(self):
        """the highlighted number cell (FF 66 03 06, SSL's selected-strip look) on every
        strip that has a track number; input channels and empty strips have none"""
        mask = 0 if self.orch or self.synth_layer() else sum(1 << s for s in range(8) if self.numbers[s])
        if mask != self.sel_mask:
            self.sel_mask = mask
            self.dev.send(P.selected_strip_mask(mask))

    def blank(self):
        """Clear displays before the bridge exits."""
        if not self.dev.ready.is_set():
            return
        for s in range(8):
            self.dev.send_many([P.strip_text_upper(s, " " * 8), P.strip_text_lower(s, ""),
                                P.fader_db_readout(s, "", "")])
        self.dev.send(P.color_command([0] * 8))
