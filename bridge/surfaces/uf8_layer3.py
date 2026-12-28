"""
LAYER 3 (MIDI CC) on the UF8: the faders, V-Pots and soft keys send the CCs from settings.json,
and Cubase's strip writes are kept for when the layer ends. Mixed into UF8Surface (surfaces/uf8.py).
"""

import time
from protocol import uf8_protocol as P
from core.common import ascii_text, log, smart_abbrev
from protocol.uf8_global_leds import top_soft_frames
from core import settings
from services import mixer
from surfaces.uf8_common import (cc_line, RING_MODES)

CC_HAND = 0.3                    # seconds after the hand's last move before a CC from Cubase moves that control


class Layer3Mixin:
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

    def cc_heard(self, msg):
        """a CC from Cubase (a track's MIDI send to our port): the fader, V-Pot or key that has it
        follows, so what was recorded plays back under the fingers. A control in the hand, or just
        let go, isn't pulled: what is heard then is mostly the hand's own movement coming back."""
        if not msg or msg[0] & 0xF0 != 0xB0 or len(msg) < 3:
            return
        cc, v, now = msg[1], msg[2], time.monotonic()
        free = lambda kind, n: now - self.cc_hand.get((kind, n), -9.0) > CC_HAND
        with self.lock:
            if not self.orch:                        # not on the layer: what it was set to then may be old
                self.cc_def = settings.orchestral_faders()
                self.cc_vdef, self.cc_kdef = settings.orchestral_controls()
            show = self.orch and self.dev.ready.is_set()
            for s in range(8):
                if self.cc_def[s][0] == cc and v != self.cc[s] and not self.touched[s] and free("fader", s):
                    self.cc[s] = v
                    if show:
                        self.dev.send(P.fader_db_readout(s, str(v), ""))
                        frames, self.motor_on[s] = P.fader_drive(s, self.cc_pb(s), self.motor_on[s])
                        self.dev.send_many(frames)
                        self.paint_ring_values()
                if self.cc_vdef[s][0] == cc and v != self.cc_v[s] and free("vpot", s):
                    self.cc_v[s] = v
                    if show:
                        self.dev.send(P.value_line(s, cc_line(self.cc_vdef[s][1], v)))
                        self.paint_ring_values()
                if self.cc_kdef[s][0] == cc and v != self.cc_k[s] and free("key", s):
                    self.cc_k[s] = v
                    if show:
                        self.dev.send_many(top_soft_frames(s, 2 if v >= 64 else 1, (127, 127, 127)))

    def cc_pb(self, s):
        return round(self.cc[s] * P.FADER_PB_MAX / 127)

    def set_cc(self, s, v, from_fader):
        cc, _ = self.cc_def[s]
        v = max(0, min(127, int(v)))
        if cc is None or v == self.cc[s]:
            return
        self.cc[s] = v
        self.cc_hand["fader", s] = time.monotonic()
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
        self.cc_hand["vpot", s] = time.monotonic()
        self.cc_port.send([0xB0 | self.cc_chan, cc, v])
        self.dev.send(P.value_line(s, cc_line(name, v)))
        self.paint_ring_values()

    def cc_key(self, i):
        """LAYER 3: a soft key with a CC: on (127) / off (0)"""
        cc, _ = self.cc_kdef[i]
        if cc is None:
            return
        with self.lock:
            self.cc_k[i] = 0 if self.cc_k[i] >= 64 else 127
            self.cc_hand["key", i] = time.monotonic()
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
            self.dev.send_many(top_soft_frames(s, 0 if kcc is None else 2 if self.cc_k[s] >= 64 else 1, (127, 127, 127)))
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
            mixer.track_type(s, text[:7])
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
