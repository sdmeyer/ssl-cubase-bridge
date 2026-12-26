"""
The UF8 on USB: its start-up sequence, heartbeat and incoming frames (surfaces/uf8.py drives it).
"""

import time
from protocol import uf8_protocol as P
from core.common import UsbDevice, log
from protocol.uf8_init_data import INIT_SEQUENCE, LAYER_PLUGIN_MIXER


class UF8Device(UsbDevice):
    NAME = "UF8"
    PID = 0x0021

    # frames that carry only a current value: meters, V-Pot bars, names, readouts, value lines, faders
    _TEXT = (0x0B, 0x0C, 0x0E)

    def latest_key(self, f):
        if f[1] == 0x66:
            if f[2] == 0x21 and f[3] in (0x09, 0x0A):
                return ("latest", "meters", f[3])
            if f[3] == 0x0F:
                return ("latest", "rings", 0)
            if f[3] in self._TEXT:                       # (0x0E: the lower and the value line, by length)
                return ("only", ("text", f[3], f[4]), f[2])
            return ("barrier", "rings") if f[3] == 0x0D else None
        if f[1] == 0x1E:
            return ("latest", ("fader", f[3]), 0)
        if f[1] == 0x1D:                                 # motor on / off: positions stay on their side of it
            return ("barrier", ("fader", f[3]))
        return None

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
