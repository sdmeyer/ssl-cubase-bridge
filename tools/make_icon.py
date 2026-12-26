#!/usr/bin/env python3
"""
Draw the SSL Bridge app's icon: a simplified UF8 strip screen (track colour band with its
number, level meters, the fader readout, the pan bar) on a dark anodised tile.

    python3 tools/make_icon.py        -> assets/SSLBridge.icns, assets/SSLBridge.png (1024 px)

Needs cairocffi and Pillow (pip install cairocffi pillow). setup.sh copies the .icns into the app.
"""
import math
import os
import sys

import cairocffi as cairo
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets")
S = 1024


def rrect(c, x, y, w, h, r):
    c.new_sub_path()
    c.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    c.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    c.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    c.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    c.close_path()


def hexc(h, a=1.0):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)) + (a,)


def text(c, s, x, y, size, colour, weight=cairo.FONT_WEIGHT_BOLD, align="left", family="Inter"):
    c.select_font_face(family, cairo.FONT_SLANT_NORMAL, weight)
    c.set_font_size(size)
    xb, yb, w, h, xa, ya = c.text_extents(s)
    if align == "right":
        x -= xa
    elif align == "center":
        x -= xa / 2
    c.set_source_rgba(*colour)
    c.move_to(x, y)
    c.show_text(s)


def draw():
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S)
    c = cairo.Context(surf)
    # the tile: Apple's icon grid (824 px body, 100 px margin), dark anodised with a soft top light
    X, Y, W, R = 100, 100, 824, 185
    for k in range(12):                                # a soft shadow below
        rrect(c, X - k / 2, Y + 8 + k, W + k, W, R + k / 2)
        c.set_source_rgba(0, 0, 0, .025)
        c.fill()
    rrect(c, X, Y, W, W, R)
    g = cairo.LinearGradient(0, Y, 0, Y + W)
    g.add_color_stop_rgba(0, *hexc("#45474c"))
    g.add_color_stop_rgba(.5, *hexc("#2a2b2f"))
    g.add_color_stop_rgba(1, *hexc("#17181a"))
    c.set_source(g)
    c.fill_preserve()
    c.set_source_rgba(1, 1, 1, .10)
    c.set_line_width(3)
    c.stroke()
    # the screen in its bezel
    bx, by, bw, bh = 196, 176, 632, 672
    rrect(c, bx, by, bw, bh, 46)
    c.set_source_rgba(*hexc("#08090a"))
    c.fill()
    sx, sy, sw, sh = bx + 26, by + 26, bw - 52, bh - 52
    rrect(c, sx, sy, sw, sh, 24)
    c.set_source_rgba(0, 0, 0, 1)
    c.fill()
    # track name zone
    text(c, "SSL", sx + sw / 2, sy + 92, 92, hexc("#ffffff"), align="center")
    # colour band with the track number and type
    band_y, band_h = sy + 128, 66
    rrect(c, sx + 22, band_y, sw - 44, band_h, 8)
    gb = cairo.LinearGradient(0, band_y, 0, band_y + band_h)
    gb.add_color_stop_rgba(0, *hexc("#9b6bff"))
    gb.add_color_stop_rgba(1, *hexc("#7442e0"))
    c.set_source(gb)
    c.fill()
    text(c, "1", sx + 44, band_y + 50, 46, hexc("#ffffff"))
    text(c, "CS", sx + sw - 44, band_y + 50, 40, hexc("#ffffff"), align="right")
    # meters: two columns of segments, green to amber
    my0, my1 = band_y + band_h + 36, sy + sh - 96
    seg, gap = 22, 9
    n = int((my1 - my0) / (seg + gap))
    lit = [int(n * .78), int(n * .68)]
    for col, xm in enumerate((sx + 46, sx + 96)):
        for k in range(n):
            y = my1 - (k + 1) * (seg + gap) + gap
            on = k < lit[col]
            colour = "#ffb02e" if k >= n - 3 else "#3bd16f"
            rrect(c, xm, y, 36, seg, 4)
            c.set_source_rgba(*hexc(colour, 1 if on else .16))
            c.fill()
    # the fader readout
    text(c, "0.0", sx + sw - 44, my0 + 170, 150, hexc("#ffffff"), align="right")
    text(c, "dB", sx + sw - 44, my0 + 240, 54, hexc("#c8cacd"), weight=cairo.FONT_WEIGHT_NORMAL, align="right")
    # pan bar, centred
    py = sy + sh - 66
    rrect(c, sx + 44, py, sw - 88, 26, 5)
    c.set_source_rgba(1, 1, 1, .9)
    c.set_line_width(3)
    c.stroke()
    c.rectangle(sx + sw / 2 - 9, py + 4, 18, 18)
    c.fill()
    # a faint glass sheen over the screen
    rrect(c, sx, sy, sw, sh, 24)
    gl = cairo.LinearGradient(0, sy, 0, sy + sh * .45)
    gl.add_color_stop_rgba(0, 1, 1, 1, .07)
    gl.add_color_stop_rgba(1, 1, 1, 1, 0)
    c.set_source(gl)
    c.fill()
    return surf


def main():
    os.makedirs(OUT, exist_ok=True)
    png = os.path.join(OUT, "SSLBridge.png")
    draw().write_to_png(png)
    im = Image.open(png).convert("RGBA")
    im.save(os.path.join(OUT, "SSLBridge.icns"), sizes=[(16, 16), (32, 32), (64, 64), (128, 128), (256, 256), (512, 512), (1024, 1024)])
    print("icon: %s, %s" % (png, os.path.join(OUT, "SSLBridge.icns")))


if __name__ == "__main__":
    sys.exit(main())
