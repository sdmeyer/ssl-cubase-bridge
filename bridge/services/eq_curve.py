"""
The UF1's EQ graph: a list of bands -> the 249 column heights of screen
element 0x0122 (20 Hz - 20 kHz, logarithmic; 0 dB = height 100, +16 dB ~ 187).

The curve maths is ported from Rea-Sixty's Uf1EqCurve.cpp (MIT, Frank Acklin),
which fitted it to the UF1's own drawing from USB captures. It is a
reconstruction of the EQ's response, not the plug-in's own curve.

Bands come from Community_UF1_Bridge.js as SysEx 11:
  <on> then 8 bytes a band: kind order fHi fLo gHi gLo qHi qLo
  kind 0 bell, 1 low shelf, 2 high shelf, 3 high-pass, 4 low-pass
  freq = 10 ** (1 + v/16383 * 3.5)   gain = v/16383 * 96 - 48   q = 10 ** (v/16383 * 3.5 - 1.5)
"""

import math

BELL, LSH, HSH, HP, LP = range(5)
ADDR = 0x0122


def decode(data):
    """SysEx 11 payload -> (on, [(kind, order, freq, gain, q)])"""
    if not data:
        return False, []
    on, bands, i = bool(data[0]), [], 1
    while i + 8 <= len(data):
        kind, order = data[i], data[i + 1]
        f = (data[i + 2] << 7) | data[i + 3]
        g = (data[i + 4] << 7) | data[i + 5]
        q = (data[i + 6] << 7) | data[i + 7]
        bands.append((kind, max(1, min(8, order)),
                      10 ** (1 + f / 16383.0 * 3.5),
                      g / 16383.0 * 96 - 48,
                      10 ** (q / 16383.0 * 3.5 - 1.5)))
        i += 8
    return on, bands


def _peak(f, f0, g, q):
    if g == 0 or f0 <= 0 or q <= 0:
        return 0.0
    a = 10 ** (g / 40.0)
    d = f0 * f0 - f * f
    return 20 * math.log10(math.hypot(d, f * f0 * a / q) / math.hypot(d, f * f0 / (a * q)))


def _roll(r, order):
    return -10 * math.log10(1 + r ** (2 * order))


def band_db(b, f):
    kind, order, f0, g, q = b
    if kind == BELL:
        return _peak(f, f0, g, q)
    if kind == LSH:
        return 0.0 if g == 0 else g / (1 + (f / f0) ** 2)
    if kind == HSH:
        return 0.0 if g == 0 else g / (1 + (f0 / f) ** 2)
    if kind == HP:
        return 0.0 if f0 <= 9 else _roll(f0 / f, order)
    if kind == LP:
        return 0.0 if f0 >= 19000 else _roll(f / f0, order)
    return 0.0


def height(db):
    if not math.isfinite(db):
        db = 0.0
    return int(max(0.0, min(199.0, 100 + db * 5.44)) + 0.5)


def render(on, bands):
    """-> (payload for the full frame: 00 01 + 249 columns, tail point)"""
    cols, tail = [100] * 249, 100
    if on:
        for x in range(250):
            f = 20.0 * 1000 ** (x / 249.0)
            h = height(sum(band_db(b, f) for b in bands))
            if x < 249:
                cols[x] = h
            else:
                tail = h
    return bytes([0x00, 0x01] + cols), tail


def frames(on, bands, screen):
    """the two frames the UF1 wants, in Rea-Sixty's order: short refresh, then the columns"""
    payload, tail = render(on, bands)
    return [screen(ADDR, bytes([0x01, tail])), screen(ADDR, payload)]


def encode(on, bands):
    """the script's SysEx 11 payload for (kind, order, freq, gain, q) bands (self test)"""
    def w14(v):
        v = max(0, min(16383, int(round(v))))
        return [(v >> 7) & 0x7F, v & 0x7F]
    out = [1 if on else 0]
    for kind, order, f, g, q in bands:
        out += [kind, order]
        out += w14((math.log10(max(10.0, min(30000.0, f))) - 1) / 3.5 * 16383)
        out += w14((max(-48.0, min(48.0, g)) + 48) / 96 * 16383)
        out += w14((math.log10(max(0.05, min(50.0, q))) + 1.5) / 3.5 * 16383)
    return out
