"""
Reading a UF8 motor fader under the hand, after Rea-Sixty's Uf8Fader.h (MIT, Frank Acklin).
The frames that move the motor (fader_drive, fader_echo, motor_enable) are in uf8_protocol.

What the hardware does (measured by Rea-Sixty, 2026-10):
  * Position frames (FF 21 03) come in two streams: with bit 7 of the LSB set, and without it.
    The stream without bit 7 reads ~70 higher; shifted down it fills the gaps of the other.
  * The readback sits some way off where the motor was driven (up to ~100), different per
    fader. Measured at the touch, as the first bit-7 frame against the motor's last target,
    and taken off every frame of that touch: grabbing a fader doesn't move the value.
  * Neither end is ever reported: a frame inside the end zones stands for the end itself.
"""

from protocol.uf8_protocol import FADER_PB_MAX

STOP_BOTTOM_HI, STOP_BOTTOM_LO = 200, 320       # bit 7 set / clear
STOP_TOP_HI, STOP_TOP_LO = 15380, 15530
LO_STREAM_OFFSET = 70           # frames without bit 7 read ~70 higher
ANCHOR_OFFSET_MAX = 300         # a larger grab-vs-motor gap is movement, not readback offset
JITTER = 4                      # smaller steps are noise


def raw(lsb_raw, msb_raw):
    """(pb, bit 7 set, stop): stop -1 / +1 inside an end zone (either stream), else 0"""
    hi = bool(lsb_raw & 0x80)
    pb = (lsb_raw & 0x7F) | ((msb_raw & 0x7F) << 7)
    if pb <= (STOP_BOTTOM_HI if hi else STOP_BOTTOM_LO):
        return pb, hi, -1
    if pb >= (STOP_TOP_HI if hi else STOP_TOP_LO):
        return pb, hi, 1
    return pb, hi, 0


class Grab:
    """One fader's touch: begin() on touch-down with where the motor had it, then read() each
    position frame."""

    def __init__(self):
        self.anchor = 0
        self.ok = False             # the touch's first bit-7 frame has set the offset
        self.offset = 0             # readback minus drive (kept from the last parked touch)
        self.last = -100

    def begin(self, anchor):
        self.anchor = anchor
        self.ok = False
        self.last = -100

    def read(self, lsb_raw, msb_raw):
        """-> (pb for the echo, pb to send or None when it is noise), or None to drop the frame"""
        pb_raw, hi, stop = raw(lsb_raw, msb_raw)
        if hi and not self.ok:
            self.ok = True
            gap = pb_raw - self.anchor
            if abs(gap) <= ANCHOR_OFFSET_MAX:
                self.offset = gap
        if not hi and stop == 0 and not self.ok:
            return None                              # no offset measured yet for this touch
        if stop:
            pb = 0 if stop < 0 else FADER_PB_MAX
        else:
            pb_in = pb_raw if hi else max(0, pb_raw - LO_STREAM_OFFSET)
            pb = max(0, min(FADER_PB_MAX, pb_in - self.offset))
        if abs(pb - self.last) < JITTER and not stop:
            return pb, None
        self.last = pb
        return pb, pb
