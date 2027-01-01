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

The surface is in five files: this one (state, the UF8's keys and faders in, Cubase's MIDI in,
the tick), uf8_paint.py (everything drawn on the UF8), uf8_layer3.py (LAYER 3, MIDI CC),
uf8_banks.py (DAW Control's soft-key banks), uf8_device.py (USB) and uf8_common.py (constants).
"""

from services import scriptcheck, shift, solo_mute
from ui import mirror
import threading
import time
from protocol import uf8_protocol as P
from protocol import uf8_fader
from core.common import MidiPort, ascii_text, log, smart_abbrev
from protocol.uf8_global_leds import GLOBAL_LEDS, top_soft_frames
from services import scroll
from services import views
from services import lights
from services import maps
from services import instrument_maps
from services import mixer
from core import settings
from services import surface_config as SC
from surfaces.uf8_common import (PORT_NAME, FOOT, SEL_TWICE, SPILLS, LAYER_COLOURS, LAYER_KEYS, BANK_KEYS, PAGE_LEFT, PAGE_RIGHT, VPOT_KEY, DEV_BYTE, MIDI_PB_MAX, TOUCH_NOTE0, TOUCH_RELEASE_QUIET, FINE_KEY, FLIP_KEY, VPOT_CC0, ENCODER_CC, CH_STRIP, CH_BUTTON, CH_PULSE, RING_MODES)
from surfaces.uf8_device import UF8Device
from surfaces.uf8_layer3 import Layer3Mixin
from surfaces.uf8_banks import BanksMixin
from surfaces.uf8_paint import PaintMixin


class UF8Surface(PaintMixin, BanksMixin, Layer3Mixin):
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
        self.automation_mode = None
        self.automation_trim = False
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
        self.settings_seen = settings.GEN[0]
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
        self.sel_tap = (-1, 0.0)             # the SEL pressed last, and when: twice spills a VCA, group or effect
        self.top_zone = [""] * 8             # the label over each soft key (SysEx 24 from the script)
        self.bank = 0                        # DAW Control: the top soft keys' bank (0 = their own job)
        self.fx_pages = 0                    # a plug-in's pages on the top soft keys (they win over a bank)
        self.bank_down = set()               # bank keys held (lit while held)
        self.imap_watch = instrument_maps.Watcher()
        self.imap_check = 0.0
        self.callbacks = []                  # (when, token): SysEx 37 call-backs for the script
        self.track_names = [""] * 8          # each strip's track (SysEx 39), for the SSL plug-in meters
        views.changed[:] = [self.view_lamps]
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
        if cmd in (0x23, 0x24):                     # a V-Pot pushed or turned: FINE held now is SHIFT
            shift.use()
        if cmd == 0x22 and f[2] == 0x03:            # only a hand keeps the surfaces lit (lights.py)
            if lights.hand("uf8", f[3], arrives=f[5] == 1, swallow=f[3] not in FOOT):
                return                               # it woke them from sleep: nothing else (a foot switch works even so)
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
            if bid == FINE_KEY:
                if self.fine_key(pressed):
                    return
            elif pressed:
                shift.use()
            if bid in (0x40, 0x41, 0x42) and (SC.SHIFT[0] if pressed else bid in self.held_shortcut):      # with SHIFT: a page of the app
                if pressed:
                    self.held_shortcut.add(bid)
                    views.press("go:" + settings.layer_pages()[bid - 0x40])
                else:
                    self.held_shortcut.discard(bid)
                return
            if bid in (0x40, 0x41, 0x42):         # a LAYER key: the function it holds; the script
                f = settings.layers()[bid - 0x40]   # sees that function's key (1 DAW, 2 instr., 3 CC)
                if pressed:
                    self.cc_auto = False         # your choice from here on
                    self.set_layer(f)
                bid = 0x3F + f
            if self.layer == 1 and not self.orch:
                if bid in BANK_KEYS:             # SOFT 1-5: a bank on the top soft keys (again: off)
                    if pressed:
                        n = BANK_KEYS.index(bid) + 1 + (5 if SC.SHIFT[0] else 0)     # SHIFT + SOFT: banks 6-10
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
            if 0x20 <= bid < 0x38 and (bid - 0x20) % 3 < 2 and pressed:
                s, kind = (bid - 0x20) // 3, ("solo", "cut")[(bid - 0x20) % 3]
                if SC.SHIFT[0]:                  # this one alone / every mute off: not Cubase's toggle
                    self.held_shortcut.add(bid)
                    self.solo_mute(s, kind)
                    return
                if kind == "solo":
                    solo_mute.plain()
            if 0x20 <= bid < 0x38 and (bid - 0x20) % 3 == P.SEL and pressed and not self.sel_rec:
                s, now = (bid - 0x20) // 3, time.monotonic()
                was, self.sel_tap = self.sel_tap, (s, now)
                if was[0] == s and now - was[1] < SEL_TWICE and self.track_types[s] in SPILLS:
                    self.sel_tap = (-1, 0.0)
                    self.held_shortcut.add(bid)
                    mixer.spill(s)
                    return
            if bid in self.held_shortcut and not pressed:
                self.held_shortcut.discard(bid)   # the release of a key that fired your shortcut
                return
            vk = SC.view_key(bid, SC.SHIFT[0]) if pressed else None
            if vk:                               # something of the app's: opened, closed, laid out (services/views.py)
                self.held_shortcut.add(bid)
                views.press(vk)
                return
            sc = SC.shortcut("uf8", bid, SC.SHIFT[0]) if pressed else None
            if sc:                               # your keyboard shortcut on this key: not Cubase's
                from services import keys
                self.held_shortcut.add(bid)
                keys.send(sc, "UF8 key")
                return
            if pressed and bid in (0x5B, 0x5C, 0x5D):
                name = ("Trim", "Latch", "Touch")[bid - 0x5B]
                binding = SC.script_keys("uf8").get(name, {})
                self.automation_press(binding.get("shift" if SC.SHIFT[0] else "plain"))
            if bid < 128:
                self.midi([0x90 | CH_BUTTON, bid, 127 if pressed else 0])

    def automation_press(self, command):
        if not command or tuple(command[:2]) != ("cmd", "Automation"):
            return
        mode = command[2]
        if not mode.startswith("Automation Mode - "):
            return
        if mode == "Automation Mode - Trim":
            self.automation_trim = not self.automation_trim
        else:
            self.automation_mode = mode
        for bid, lit in self.automation_lamps().items():
            self.gfollow.discard(bid)
            self.gleds[bid] = 2 if lit else 1
            self.paint_gled(bid)

    def automation_lamps(self):
        # A command has no persistent MIDI value. Keep the UF8 selection on resync.
        bindings = SC.script_keys("uf8")
        lamps = {}
        for bid, name in enumerate(("Trim", "Latch", "Touch"), 0x5B):
            cmd = bindings.get(name, {}).get("plain")
            if cmd and cmd[:2] == ["cmd", "Automation"] and cmd[2].startswith("Automation Mode - "):
                lamps[bid] = self.automation_trim if cmd[2] == "Automation Mode - Trim" else self.automation_mode == cmd[2]
        for bid in (0x5B, 0x5C, 0x5D):
            v = SC.view_key(bid, False)
            if v:
                lamps[bid] = views.is_open(v)
        return lamps

    def view_lamps(self):
        """the app's window or its Mixer's parts changed: TRIM, LATCH, TOUCH and the soft keys that show them"""
        with self.lock:
            lamps = self.automation_lamps()
            for bid in (0x5B, 0x5C, 0x5D):
                if SC.view_key(bid, False):
                    self.gfollow.discard(bid)
                    self.gleds[bid] = 2 if lamps[bid] else 1
                    self.paint_gled(bid)
            if self.bank_keys():
                self.paint_top_keys()

    def solo_mute(self, s, kind):
        """SHIFT + SOLO or CUT on strip s (also Shift-click in the app's Mixer)"""
        solo_mute.shifted(kind, self.names[s], bool(self.leds.get((s, P.SOLO))),
                          lambda what: self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x16, s, what, 0xF7]))

    def fine_key(self, pressed):
        """FINE is SHIFT while held when no UF1 is connected; True: dealt with here. A tap of it
        alone still reaches Cubase (the script has no job for it: it's yours to map)."""
        if pressed:
            if shift.connected(self.peers, "uf1"):
                return False
            shift.hold(True, "uf8", self.peers)
        else:
            if shift.holder() != "uf8":
                return False
            tap = shift.was_tap()
            shift.hold(False, "uf8", self.peers)
            if tap:
                self.midi([0x90 | CH_BUTTON, FINE_KEY, 127])
                self.midi([0x90 | CH_BUTTON, FINE_KEY, 0])
        self.fine_lamp()
        return True

    def fine_lamp(self):
        """FINE's lamp: dim while it can be SHIFT, lit while held, dark with a UF1 connected"""
        st = 2 if shift.holder() == "uf8" else 0 if not self.host or shift.connected(self.peers, "uf1") else 1
        if st != self.gleds[FINE_KEY]:
            with self.lock:
                self.gleds[FINE_KEY] = st
                self.gsrc[FINE_KEY] = (127, 127, 127)
                self.gcolour[FINE_KEY] = SC.lamp_colour("uf8", FINE_KEY, self.gsrc[FINE_KEY])
                self.paint_gled(FINE_KEY)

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

    def shift_held(self, on):
        """SHIFT pressed or let go (services/shift.py): the script goes by it"""
        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x13, 0, 1 if on else 0, 0xF7])

    def ask_errors(self):
        """diagnostics: the script answers with the errors it caught (7D)"""
        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x7D, 0xF7])

    def on_sysex(self, msg):
        if len(msg) < 6 or msg[1] != 0x7D or msg[2] != 0x55 or msg[3] != DEV_BYTE:
            return
        cmd = msg[4]
        scriptcheck.heard("UF8")
        if cmd == 0x7D:                      # an error the script caught (diagnostics)
            scriptcheck.caught("UF8", "".join(chr(c) for c in msg[6:-1]))
            return
        if cmd == 0x7E:                      # which build of the script Cubase runs (scriptcheck.py)
            scriptcheck.report("UF8", "".join(chr(c) for c in msg[6:-1]))
            return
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
        if 0x50 <= cmd <= 0x62:              # the app's Mixer view (services/mixer.py)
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
            token = data[0] & 0x7F
            self.callbacks.append((time.monotonic() + (0.0 if token == 0x7C else 0.15), token))      # 7C: a spill, which you wait for
            return
        if cmd == 0x38 and len(data) >= 2:   # FLIP: the UF1's fader flips too
            uf1 = self.peers.get("uf1")
            if uf1:
                uf1.midi([0xF0, 0x7D, 0x55, 0x46, 0x14, data[0] & 1, data[1] & 0x1F, 0xF7])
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
                if s in (0x5B, 0x5C, 0x5D) and (st or SC.view_key(s, False)):      # (a key that shows something is ours to light)
                    lit = self.automation_lamps().get(s)
                    if lit is not None:
                        st = 2 if lit else 1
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
            mixer.track_type(s, text[:7])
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
        self.fine_lamp()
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
            changed, self.settings_seen = settings.changed_since(self.settings_seen)
            if changed:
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
