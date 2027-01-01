"""
Painting the UF8: colours, LEDs, layer keys, rings, readouts, meters, strip types and the
full repaint. Mixed into UF8Surface (surfaces/uf8.py).
"""

import time
from core import oops
from protocol import uf8_protocol as P
from core.common import smart_abbrev
from protocol.uf8_global_leds import GLOBAL_LEDS, lamp_frames, top_soft_frames
from core import settings
from services import surface_config as SC
from surfaces.uf8_common import (LAYER_COLOURS, LAYER_KEYS, db_units, FLIP_KEY, PARAM_HOLD, METER_HOLD, METER_FALL)


class PaintMixin:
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

    def paint_gled(self, bid):
        st = self.gleds[bid] if (self.host or bid not in LAYER_KEYS) else 0
        if bid == FLIP_KEY and self.orch:
            st = 0                               # no FLIP on LAYER 3
        rgb = self.gcolour.get(bid, (127, 127, 127))
        try:
            from ui import mirror
            mirror.uf8_lamp(bid, rgb, bid in (0x5B, 0x5C, 0x5D) and not SC.view_key(bid, False) and bid in self.automation_lamps())      # the Controllers page draws it in this colour
        except Exception:
            oops.note()
        for fr in lamp_frames(bid, st, rgb):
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
