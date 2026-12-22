"""
SSL UF8 vendor-USB frame builders and parsers.

A Python port of the parts of Rea-Sixty's extension/src/Protocol.cpp,
Uf8Frames.h and Uf8Fader.h that this proof of concept needs.
Rea-Sixty is MIT licensed, (c) 2026 Frank Acklin. See ../LICENSE-THIRD-PARTY.

Every frame, both directions:  FF <payload> <checksum>
checksum = sum(payload) & 0xFF   (payload = everything after FF)
"""

import math

STRIPS = 8
SCRIBBLE_CHARS = 8          # upper scribble row, measured on hardware by Rea-Sixty


def _frame(*payload):
    p = bytes(payload)
    return b"\xff" + p + bytes([sum(p) & 0xFF])


def _ascii(text, n=None, pad=b" "):
    b = "".join(c if 32 <= ord(c) < 127 else "?" for c in (text or "")).encode("ascii")
    if n is None:
        return b
    return (b[:n] + pad * n)[:n]


# ---------------------------------------------------------------- displays

def strip_text_upper(strip, text):
    """Track-name row. FF 66 <N+2> 0B <strip> <N chars>"""
    t = _ascii(text)[:SCRIBBLE_CHARS]
    return _frame(0x66, len(t) + 2, 0x0B, strip, *t)


def strip_text_lower(strip, text):
    """Second scribble row, 7 chars space padded. FF 66 09 0E <strip> <7>"""
    return _frame(0x66, 0x09, 0x0E, strip, *_ascii(text, 7))


def fader_db_readout(strip, value, unit="dB"):
    """Big fader readout. FF 66 0A 0C <strip> <6 NUL padded> <2 unit>"""
    v = _ascii(value)[:6]
    v = v + b"\x00" * (6 - len(v))
    u = _ascii(unit, 2)
    return _frame(0x66, 0x0A, 0x0C, strip, *v, *u)


def value_line(strip, text):
    """19-char value line. FF 66 15 0E <strip> <19>"""
    return _frame(0x66, 0x15, 0x0E, strip, *_ascii(text, 19))


def channel_number(strip, digits):
    d = _ascii(digits)
    return _frame(0x66, len(d) + 2, 0x14, strip, *d)


def channel_strip_type(strip, text):
    """Cell in the colour bar ("CS 2"). 12 cells, NUL padded."""
    t = _ascii(text)[:12]
    t = t + b"\x00" * (12 - len(t))
    return _frame(0x66, 14, 0x17, strip, *t)


def plugin_slot_active():
    """Marks all 8 plug-in slots populated; the colour bar renders only then."""
    return _frame(0x66, 0x0A, 0x00, 0x03, *([0] * 8))


def plugin_slot_name(strip, text):
    t = _ascii(text)[:12]
    return _frame(0x66, len(t) + 2, 0x04, strip, *t)


def color_command(indices):
    """Colour bar for all 8 strips. FF 66 09 18 <8 palette indices>"""
    assert len(indices) == STRIPS
    return _frame(0x66, 0x09, 0x18, *indices)


def vpot_readout_bar(positions):
    """V-Pot ring positions, 2 bytes LE per strip. FF 66 11 0F <16>"""
    body = []
    for p in positions:
        body += [p & 0xFF, (p >> 8) & 0xFF]
    return _frame(0x66, 0x11, 0x0F, *body)


def vpot_mode(modes):
    """Ring mode per strip: 1 unipolar, 2 bipolar, 3 none. FF 66 09 0D <8>"""
    return _frame(0x66, 0x09, 0x0D, *modes)


def vpot_pos_unipolar(v):
    v = min(1.0, max(0.0, v))
    return int(round(v * 100)) & 0xFF


def vpot_pos_pan(pan):
    """pan in -1..+1, drawn as a single line (Rea-Sixty's choice)."""
    return vpot_pos_unipolar((min(1.0, max(-1.0, pan)) + 1.0) / 2.0)


def vu_meter(levels16):
    """8 strips x (in, out), each 0..0x1F. Two frames, sub-commands 09 and 0A."""
    assert len(levels16) == 16
    return [_frame(0x66, 0x21, sub, *levels16, *([0] * 16)) for sub in (0x09, 0x0A)]


def vu_byte(db):
    """dBFS -> a strip meter step 0..0x1F: SSL's scale, -55 dB = off, 0 dB = top
    (Rea-Sixty, Uf1Text.cpp dbToVuByte_)"""
    if db >= 0.0:
        return 0x1F
    if db <= -55.0:
        return 0
    return max(0, min(0x1F, int((db + 55.0) / 55.0 * 31.0 + 0.5)))


def gr_byte(db):
    """A strip's COMP / GATE gain-reduction row: 0 dark, 0x02-0x18 lit, on
    SSL's 3 / 6 / 10 / 14 / 20 dB scale (Rea-Sixty, main.cpp)"""
    db = min(20.0, max(0.0, db))
    if db <= 3:
        s = db * 2
    elif db <= 6:
        s = 6 + (db - 3) * 2
    elif db <= 10:
        s = 12 + (db - 6) * 1.5
    elif db <= 14:
        s = 18 + (db - 10) * 1.5
    else:
        s = 24 + (db - 14)
    s = max(0, min(30, int(round(s))))
    return 0 if s == 0 else int(round(0x02 + s * 22 / 30.0))


def selected_strip_mask(mask):
    return _frame(0x66, 0x03, 0x06, mask & 0xFF, (mask >> 8) & 0xFF)


def led_brightness(level):
    return _frame(0x2D, 0x08, 0x00, 0x00, level, 0x00, level, 0x00, level, 0x00)


def lcd_brightness(level):
    return _frame(0x4F, 0x02, level, 0x00)


# ---------------------------------------------------------------- faders

FADER_PB_MAX = 15583            # highest position the UF8 reports (reading it: uf8_fader.py)


def fader_position(strip, lsb, msb):
    """FF 1E 03 <strip> <lsb> <msb>"""
    return _frame(0x1E, 0x03, strip, lsb & 0xFF, msb & 0x7F)


def motor_enable(strip, enable):
    """FF 1D 02 <strip> <0|1>"""
    return _frame(0x1D, 0x02, strip, 1 if enable else 0)


def fader_drive(strip, pb, engaged):
    """Frames to move a motor to pb (0..FADER_PB_MAX). Returns (frames, engaged).
    A limp motor takes a bit-7 echo first, then enable, as Rea-Sixty does."""
    pb = max(0, min(FADER_PB_MAX, pb))
    lsb, msb = pb & 0x7F, (pb >> 7) & 0x7F
    out = []
    if not engaged:
        out.append(fader_position(strip, lsb | 0x80, msb))
        out.append(motor_enable(strip, True))
    out.append(fader_position(strip, lsb, msb))
    return out, True


def fader_echo(strip, pb):
    """Position under the hand, bit 7 set: the firmware stores it as the motor
    target so the fader does not jump when the motor re-engages."""
    return fader_position(strip, (pb & 0x7F) | 0x80, (pb >> 7) & 0x7F)


# ---------------------------------------------------------------- LEDs

SOLO, CUT, SEL = 0, 1, 2

# (aBright, bBright, aDim, bDim)
LED_YELLOW = (0xEF, 0xF0, 0x11, 0xF0)
LED_RED = (0x0F, 0xF0, 0x01, 0xF0)
LED_WHITE = (0xFF, 0xFF, 0x11, 0xF1)

# SEL colours the hardware renders (Rea-Sixty cap33): rgb -> led bytes
SEL_PALETTE = [
    ((255, 0, 0), (0x0F, 0xF0, 0x01, 0xF0)),
    ((255, 128, 0), (0x3F, 0xF0, 0x12, 0xF0)),
    ((255, 255, 0), (0xEF, 0xF0, 0x11, 0xF0)),
    ((0, 255, 0), (0xF0, 0xF0, 0x10, 0xF0)),
    ((0, 255, 255), (0xF0, 0xFF, 0x10, 0xF1)),
    ((0, 0, 255), (0x00, 0xFF, 0x00, 0xF1)),
    ((128, 0, 255), (0x03, 0xFF, 0x01, 0xF3)),
    ((255, 0, 255), (0x0F, 0xFF, 0x01, 0xF1)),
    ((255, 0, 128), (0x2F, 0xF4, 0x12, 0xF1)),
    ((255, 255, 255), (0xFF, 0xFF, 0x11, 0xF1)),
]


def strip_led(strip, cls, on, colour):
    """Per-strip SOLO/CUT/SEL LED: two separate frames (FF 38, FF 39).
    They must go out as separate USB transfers."""
    a_b, b_b, a_d, b_d = colour
    cell = (0x17 - 3 * strip - cls) & 0xFF
    a38, b38 = (a_b, b_b) if on else (a_d, b_d)
    a39, b39 = (0x00, 0xF0) if on else (a_d, b_d)
    return [_frame(0x38, 0x04, cell, 0x00, a38, b38),
            _frame(0x39, 0x04, cell, 0x00, a39, b39)]


# ---------------------------------------------------------------- colour

# UF8 colour-bar palette (Rea-Sixty Palette.cpp). Index -> rgb.
BAR_PALETTE = {
    0x01: (0xA0, 0xA0, 0xFF), 0x02: (0xFF, 0x00, 0x00), 0x03: (0x00, 0xFF, 0x00),
    0x04: (0x00, 0x00, 0xFF), 0x05: (0x00, 0xFF, 0xFF), 0x06: (0xC0, 0x00, 0xFF),
    0x07: (0x80, 0xFF, 0x00), 0x08: (0x80, 0x40, 0x00), 0x09: (0x40, 0x00, 0xFF),
    0x0A: (0xA0, 0xFF, 0xA0), 0x0B: (0xC0, 0x80, 0xFF), 0x0C: (0x9C, 0x9E, 0xFF),
}


def _chroma(rgb):
    r, g, b = rgb
    mx, mn = max(rgb), min(rgb)
    if mx == 0 or mx == mn:
        return None
    c = float(mx - mn)
    if mx == r:
        h = 60.0 * ((g - b) / c) % 360.0
    elif mx == g:
        h = 60.0 * (((b - r) / c) + 2.0)
    else:
        h = 60.0 * (((r - g) / c) + 4.0)
    s = c / mx
    return (s * math.cos(math.radians(h)), s * math.sin(math.radians(h)))


def _nearest(rgb, table):
    """table: list of (key, rgb). Nearest by hue/saturation, not raw RGB."""
    p = _chroma(rgb)
    if p is None:
        return None
    best, bd = None, 1e9
    for key, trgb in table:
        q = _chroma(trgb)
        if q is None:
            continue
        d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2
        if d < bd:
            best, bd = key, d
    return best


def _hue(rgb):
    r, g, b = rgb
    mx, mn = max(rgb), min(rgb)
    c = float(mx - mn)
    if mx == r:
        return 60.0 * ((g - b) / c) % 360.0
    if mx == g:
        return 60.0 * (((b - r) / c) + 2.0)
    return 60.0 * (((r - g) / c) + 4.0)


def bar_index_for_rgb(rgb):
    """Port of Rea-Sixty's Palette.cpp quantize(): greys -> 0 (cell off),
    otherwise nearest hue/saturation, with pulls for the blue and pink families."""
    if max(rgb) - min(rgb) < 8:          # greys: light ones on SSL's "White" (0x01, the
        return 0x01 if max(rgb) >= 0x80 else 0x00   # palette's only neutral), dark ones off
    p, h = _chroma(rgb), _hue(rgb)
    blue_in = 195.0 <= h <= 260.0
    pink_in = 320.0 <= h <= 340.0
    best, bd = 0x01, 1e9
    for idx, prgb in sorted(BAR_PALETTE.items()):
        q = _chroma(prgb)
        if q is None:
            continue
        ph = _hue(prgb)
        d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2
        if blue_in and 195.0 <= ph <= 260.0:
            d *= 0.6
        if pink_in and 265.0 <= ph <= 275.0:
            d *= 0.2
        if d < bd:
            best, bd = idx, d
    return best


def sel_colour_for_rgb(rgb):
    leds = _nearest(rgb, [(bytes_, prgb) for prgb, bytes_ in SEL_PALETTE])
    return LED_WHITE if leds is None else leds


# ---------------------------------------------------------------- input

# Known IN commands and their full frame size (Uf8Frames.h)
_IN_SIZES = {0x04: 6, 0x20: 6, 0x21: 7, 0x22: 7, 0x23: 6, 0x24: 6, 0x33: 6}


class FrameAssembler:
    """Splits bulk-IN packets into whole frames, stitching frames split across
    packets and skipping the 31 xx session prefix (port of uf8frames::feed)."""

    def __init__(self):
        self.residual = b""

    def feed(self, data):
        data = bytes(data)
        if self.residual:
            if len(data) >= 2 and data[0] == 0x31:
                data = data[2:]
            if not data:
                return []
            data = self.residual + data
            self.residual = b""
        out, i, n = [], 0, len(data)
        while i < n:
            if data[i] == 0x31 and i + 1 < n:
                i += 2
                continue
            if data[i] != 0xFF:
                i += 1
                continue
            if i + 1 >= n:
                break
            if i + 2 >= n:
                if data[i + 1] in _IN_SIZES and n - i <= 64:
                    self.residual = data[i:]
                break
            size = _IN_SIZES.get(data[i + 1], 0)
            if not size:
                i += 1
                continue
            if i + size > n:
                if n - i <= 64:
                    self.residual = data[i:]
                break
            f = data[i:i + size]
            if f[1] == 0x21 and f[2] == 0x03 and (sum(f[1:6]) & 0xFF) != f[6]:
                i += 1
                continue
            out.append(f)
            i += size
        return out


def vpot_delta(raw):
    """6-bit two's complement detent delta."""
    v = raw & 0x3F
    return v - 64 if v & 0x20 else v


# Button ids (subset, from Rea-Sixty docs/protocol-notes.md)
BTN_VPOT_PUSH = range(0x08, 0x10)
BTN_TOP_SOFT = range(0x18, 0x20)
BTN_STRIP_FIRST, BTN_STRIP_LAST = 0x20, 0x37     # SOLO/CUT/SEL, 3 per strip


def strip_button(btn_id):
    """0x20 + 3N + k  ->  (strip N, k: 0 solo, 1 cut, 2 sel) or None"""
    if BTN_STRIP_FIRST <= btn_id <= BTN_STRIP_LAST:
        return divmod(btn_id - BTN_STRIP_FIRST, 3)
    return None
