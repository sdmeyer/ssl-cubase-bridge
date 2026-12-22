"""
SSL UF1 vendor-USB frames. Python port of Rea-Sixty's UF1Protocol.cpp,
Uf1Spread.cpp and Uf1Text.cpp (MIT, (c) 2026 Frank Acklin), checked
byte-for-byte against the C++.

Frame: FF <op> <len> <len bytes> <ck>,  ck = (sum(FF .. last data byte) + 1) & 0xFF
IN stream: 32 <xx> header, then concatenated frames.
"""

PID = 0x0025
FADER_MAX = 0x7FFF
FADER_END_SNAP = 64

# element addresses (FF 67)
CH_ACTIVE, COLOUR_BAR, TRACK_NAME, OUTPUT_DB = 0x0006, 0x0018, 0x000B, 0x000C
BAR_STYLE, VALUE_LINE, VPOT_READOUT_BAR, CH_NUMBER, CS_TYPE = 0x000D, 0x000E, 0x000F, 0x0014, 0x0017
CH_SOFT = 0x0004   # label of the SOFT key above the channel display (init leaves 'BYPASS')
TIMECODE, SOFTKEY_LABEL, FOCUSED_PARAM, VPOT_STYLE, VPOT_BARS = 0x0119, 0x0104, 0x010E, 0x010D, 0x010F
HEADER_ROW, SOLO_ACTIVE = 0x011C, 0x0120
SOFTKEY_HL = 0x0102                 # highlight under the soft-key labels, bit 0 = key 1 (Rea-Sixty)
HEADER_HL = 0x011D                  # header highlight; also the screen cycle's commit

LED_SOLO, LED_CUT, LED_SEL = 0x05, 0x06, 0x07
PRIM_SOLO_LIT, PRIM_CUT_LIT, FF39_LIT = 0xFF, 0x0F, 0x00
DIM_SOLO, DIM_CUT = 0x11, 0x01

ENC_ABOVE, ENC_V1, ENC_V2, ENC_V3, ENC_V4, ENC_CHANNEL, ENC_JOG = range(7)


def checksum(b):
    return (sum(b) + 1) & 0xFF


def _seal(lst):
    b = bytes(lst)
    return b + bytes([checksum(b)])


def screen(addr, payload):
    payload = bytes(payload)
    return _seal([0xFF, 0x67, len(payload) + 2, (addr >> 8) & 0xFF, addr & 0xFF] + list(payload))


def plain_text(s):
    return bytes([0x00]) + bytes(ord(c) if 32 <= ord(c) < 127 else 63 for c in s)


def indexed_text(i, s):
    return bytes([i]) + bytes(ord(c) if 32 <= ord(c) < 127 else 63 for c in s)


def keepalive(counter):
    return _seal([0xFF, 0x1B, 0x01, counter & 3])


def motor_enable(on):
    return _seal([0xFF, 0x1D, 0x02, 0x00, 1 if on else 0])


def motor_position(pos):
    pos &= 0x7FFF
    return _seal([0xFF, 0x1E, 0x03, 0x00, pos & 0xFF, (pos >> 8) & 0xFF])


def led_level(led, level):
    return _seal([0xFF, 0x39, 0x04, led, 0x00, level, 0xF0])


def led_primary(led, level):
    return _seal([0xFF, 0x38, 0x04, led, 0x00, level, 0xF0])


def led_brightness(level):
    """FF 2D 08 00 00 <b> 00 <b> 00 <b> 00: all non-LCD LEDs (0x10 = SSL's init)."""
    return _seal([0xFF, 0x2D, 0x08, 0x00, 0x00, level, 0x00, level, 0x00, level, 0x00])


def lcd_brightness(level):
    """FF 4F 02 <b> 00: colour screen backlight (0x32 = SSL's init)."""
    return _seal([0xFF, 0x4F, 0x02, level, 0x00])


def master_brightness(level):
    """FF 47 01 <b>: panel master over everything, small display included."""
    return _seal([0xFF, 0x47, 0x01, level])


def led_onoff(led, on):
    """FF 3B 03 <led> 00 <01|00>: the mono switch in front of a key's lamp."""
    return _seal([0xFF, 0x3B, 0x03, led, 0x00, 1 if on else 0])


def key_lamp(btn, state, rgb=(255, 255, 255)):
    """A key's lamp, Rea-Sixty's rule (RmeFace.cpp emitLamps): 0 dark / 1 dim /
    2 lit, white unless rgb (0-255) says otherwise; dim is the colour at a
    quarter. The LED id is the button id - 0x18."""
    led = btn - 0x18
    k = (0, 0x3F / 255.0, 1.0)[state]
    r, g, b = (int(c * k + 0.5) for c in rgb)
    out = [led_onoff(led, True), colour_rgb(led, r, g, b)]
    if btn != 0x19:      # display soft key 1 takes FF38 only: FF39 sticks its rectangle (Rea-Sixty cap106)
        out.append(led_level(led, 0x00 if state == 2 else 0x11))
    return out


# every UF1 key with a lamp, apart from SOLO / CUT / SEL
LAMP_KEYS = list(range(0x19, 0x1D)) + list(range(0x20, 0x2D)) + list(range(0x30, 0x37)) + \
    list(range(0x38, 0x3F))


# The EQ graph's colour rides LED id 0x03, the same id as display soft key 3
# (button 0x1B). That key gets no lamp of its own so the graph stays visible.
EQ_GRAPH_KEY = 0x1B
EQ_GRAPH_LED = 0x03
EQ_GRAPH_RGB = (255, 255, 255)


def eq_graph_colour(rgb=EQ_GRAPH_RGB):
    return [led_onoff(EQ_GRAPH_LED, True), colour_rgb(EQ_GRAPH_LED, *rgb), led_level(EQ_GRAPH_LED, 0x00)]


def quantise(v8):
    return max(0, min(15, int((v8 / 255.0) ** 2.2 * 15.0 + 0.5)))


def colour_rgb(led, r, g, b):
    g4, r4, b4 = quantise(g), quantise(r), quantise(b)
    return _seal([0xFF, 0x38, 0x04, led, 0x00, (g4 << 4) | r4, 0xF0 | b4])


WHITE_DIM = (0x11, 0xF1)            # the UF8's dim white (uf8_protocol.LED_WHITE)


def strip_led(led, on):
    """Solo / Cut as on the UF8: dim white when off, yellow (SOLO) or red
    (CUT) when on. Colour (FF 38) + level (FF 39) pair, as cap64."""
    def pair(op, a, b):
        return _seal([0xFF, op, 0x04, led, 0x00, a, b])
    # FF3B "LED on" first, as Rea-Sixty sends it: without it colour and level
    # are set on an LED that is switched off, and SOLO / CUT stayed dark.
    if on:
        lit = PRIM_SOLO_LIT if led == LED_SOLO else PRIM_CUT_LIT
        return [led_onoff(led, True), pair(0x38, lit, 0xF0), led_level(led, FF39_LIT)]
    return [led_onoff(led, True), pair(0x38, *WHITE_DIM), pair(0x39, *WHITE_DIM)]


_SEG = {'0': 0x3f, '1': 0x06, '2': 0x5b, '3': 0x4f, '4': 0x66, '5': 0x6d, '6': 0x7d,
        '7': 0x07, '8': 0x7f, '9': 0x67, 'A': 0x77, 'a': 0x77, 'B': 0x7c, 'b': 0x7c,
        'C': 0x39, 'c': 0x58, 'D': 0x5e, 'd': 0x5e, 'E': 0x79, 'e': 0x79, 'F': 0x71,
        'f': 0x71, 'G': 0x3d, 'g': 0x3d, 'H': 0x76, 'h': 0x74, 'I': 0x30, 'i': 0x10,
        'J': 0x1e, 'j': 0x1e, 'L': 0x38, 'l': 0x38, 'N': 0x54, 'n': 0x54, 'O': 0x3f,
        'o': 0x5c, 'P': 0x73, 'p': 0x73, 'Q': 0x67, 'q': 0x67, 'R': 0x50, 'r': 0x50,
        'S': 0x6d, 's': 0x6d, 'T': 0x78, 't': 0x78, 'U': 0x3e, 'u': 0x1c, 'v': 0x1c,
        'Y': 0x6e, 'y': 0x6e, 'Z': 0x5b, 'z': 0x5b, 'K': 0x76, 'k': 0x76, 'M': 0x37,
        'm': 0x37, 'V': 0x3e, 'W': 0x3e, 'w': 0x3e, 'X': 0x76, 'x': 0x76, '-': 0x40,
        '_': 0x08, '=': 0x48, "'": 0x20, '"': 0x22, '?': 0x53, '[': 0x39, '(': 0x39,
        ']': 0x0f, ')': 0x0f, '^': 0x01, '*': 0x63, ' ': 0x00}


def seg7_payload(s):
    out = [0] * 11
    n = 0
    for c in s:
        if n >= 10:
            break
        if c in ".:," and n > 0:
            out[1 + n - 1] |= 0x01
            continue
        out[1 + n] = (_SEG.get(c, 0) << 1) & 0xFF
        n += 1
    return bytes(out)


def clock_payload(s):
    """Port of Rea-Sixty's uf1EncodeTimecode_ (main.cpp): the clock encoder.
    Digits only, each ':' '.' ',' lights the dot of the digit before it, a
    leading '-' is kept, right-aligned into the ten visible cells."""
    seg = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x67]
    digits, neg = [], False
    for c in s:
        if "0" <= c <= "9":
            digits.append((seg[ord(c) - 48] << 1) & 0xFF)
        elif c in ":.," and digits:
            digits[-1] |= 0x01
        elif c == "-" and not digits:
            neg = True
    cells = 10 - (1 if neg else 0)
    digits = digits[-cells:] if len(digits) > cells else digits
    out = [0] * 11
    at = 1 + 10 - len(digits)
    if neg:
        out[at - 1] = (0x40 << 1) & 0xFF
    for k, d in enumerate(digits):
        out[at + k] = d
    return bytes(out)


class ClockLayout:
    """Stable digit positions for the time field.

    Cubase pads its time string with spaces (e.g. ticks "  3" vs " 48"), and the
    script strips them, so a plain right-align (clock_payload) shifts every digit
    sideways whenever a part changes width. Here each part keeps a fixed slot:
    its width only grows (per format), the first part is blank-padded, the inner
    parts zero-padded, so "13.4.4.3" and "13.4.3.48" line up as 13.4.4.003 /
    13.4.3.048. Resets when the format (number of parts / separators) changes."""

    SEG = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x67]

    def __init__(self):
        self.shape = None
        self.widths = []

    def payload(self, text):
        neg = False
        fields, seps, cur = [], [], ""
        for c in text:
            if "0" <= c <= "9":
                cur += c
            elif c in ":.,":
                if cur:
                    fields.append(cur)
                    seps.append(True)
                    cur = ""
            elif c == "-" and not fields and not cur:
                neg = True
        if cur:
            fields.append(cur)
            seps.append(False)
        if not fields:
            return bytes(11)
        shape = (len(fields), tuple(seps))
        if shape != self.shape:
            self.shape = shape
            self.widths = [0] * len(fields)
            # Bars.Beats.Sixteenths.Ticks: ticks run 0-119, so give them three
            # cells from the first frame instead of growing into them.
            if len(fields) == 4 and len(fields[2]) == 1:       # sixteenths: 1 digit
                self.widths[3] = 3
        cells = []                                  # (digit or None, dp)
        for i, f in enumerate(fields):
            self.widths[i] = max(self.widths[i], len(f))
            pad = self.widths[i] - len(f)
            padded = ([None] * pad if i == 0 else ["0"] * pad) + list(f)
            for j, d in enumerate(padded):
                cells.append((d, seps[i] and j == len(padded) - 1))
        room = 10 - (1 if neg else 0)
        cells = cells[-room:]
        out = [0] * 11
        at = 1 + 10 - len(cells)
        if neg:
            out[at - 1] = (0x40 << 1) & 0xFF
        for k, (d, dp) in enumerate(cells):
            v = (self.SEG[ord(d) - 48] << 1) if d is not None else 0
            out[at + k] = (v | (1 if dp else 0)) & 0xFF
        return bytes(out)


def compose_value_line(label, value, width=19):
    value = value[:width - 1]
    label = label[:width - len(value) - 1]
    return label + " " * (width - len(label) - len(value)) + value


def uf1_value_line(label, value):
    from core.common import smart_abbrev
    if len(label) > 11:
        label = smart_abbrev(label, 11)
    if len(value) > 8:
        value = value[:8].rstrip(" ")
    return compose_value_line(label, value)


def vpot_bar_bytes(norm, bipolar, empty):
    """-> (pos byte, style byte) for one of the four large-display pots."""
    if bipolar:
        pos = max(-100, min(100, int(round((norm - 0.5) * 200.0))))
    else:
        pos = max(0, min(100, int(round(norm * 100.0))))
    return pos & 0xFF, 0x03 if empty else (0x08 if bipolar else 0x01)


# layout frames sent after the init replay (Rea-Sixty runInit_)
PLUGIN_LAYOUT = [(0x0000, b"\x03\x00"), (0x000D, b"\x03"), (0x0011, b"\x01"),
                 (0x0100, b"\x03\x00"), (0x0101, b"\x05"), (0x010D, b"\x02\x02\x08\x02"),
                 (0x0110, b"\x0f"), (0x011A, b"\x02"), (0x011D, b"\x00"),
                 (0x011E, b"\x19")]   # 0x19 as SSL 360 2.1.12 (cap132); 0x18 hid the EQ graph?

# FTDI-style EP0 sequence SSL 360 sends before the first bulk byte (cap84)
VENDOR_EP0 = ([("out", 0, 0x0000, 0), ("in", 5, 0, 0), ("sleep", 150, 0, 0),
               ("out", 0, 0x0000, 0), ("in", 5, 0, 0),
               ("out", 4, 0x0008, 0), ("out", 2, 0x0000, 0)]
              + [("out", 3, 0xC068, 0x0200)] * 3
              + [("out", 9, 0x0002, 0)] + [("out", 0, 0x0001, 0)] * 6
              + [("out", 0, 0x0002, 0)])


def parse(data, cb):
    """Walk every checksummed frame. cb(op, payload). Returns bytes consumed."""
    i, n = 0, len(data)
    while i < n:
        if data[i] != 0xFF:
            i += 1
            continue
        if i + 3 > n:
            break
        ln = data[i + 2]
        total = ln + 4
        if i + total > n:
            break
        if checksum(data[i:i + total - 1]) != data[i + total - 1]:
            i += 1
            continue
        cb(data[i + 1], data[i + 3:i + 3 + ln])
        i += total
    return i


def fader_norm(pos):
    if pos >= FADER_MAX - FADER_END_SNAP:
        return 1.0
    if pos <= FADER_END_SNAP:
        return 0.0
    return pos / FADER_MAX
