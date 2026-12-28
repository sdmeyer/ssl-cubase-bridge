#!/usr/bin/env python3
"""
Draw the SSL Bridge app's icon, the project's profile picture on a Mac icon's tile: four strips,
each a coloured outline for its screen over a fader with its level meter.

    python3 tools/make_icon.py        -> assets/SSLBridge.icns, assets/SSLBridge.png (1024 px)
    python3 tools/make_icon.py FILE.png   -> the profile picture for a channel, which may be cropped to a circle

Needs cairocffi and Pillow (pip install cairocffi pillow). setup.sh copies the .icns into the app.
"""
import io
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


COLOURS = ["#e5484d", "#f08a24", "#3fbf5a", "#2f8fe8"]
TOPS = [94, 44, 73, 130]                               # each fader cap's height, from the track's top


def draw(size=S, profile=False):
    """the icon, drawn for `size` pixels: its light edge is never thinner than one and a half of them. profile: the
    picture of a channel, on a dark ground, the tile small enough that a round crop leaves its corners"""
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S)
    c = cairo.Context(surf)
    if profile:
        c.set_source_rgba(*hexc("#101014"))
        c.paint()
    # the tile: Apple's icon grid (824 px body, 100 px margin)
    X, Y, W, R = 100, 100, 824, 185
    for k in range(0 if profile else 12):              # a soft shadow below
        rrect(c, X - k / 2, Y + 8 + k, W + k, W, R + k / 2)
        c.set_source_rgba(0, 0, 0, .025)
        c.fill()
    rrect(c, X, Y, W, W, R)
    g = cairo.LinearGradient(0, Y, 0, Y + W)
    g.add_color_stop_rgba(0, *hexc("#565a66"))
    g.add_color_stop_rgba(1, *hexc("#33353d"))
    c.set_source(g)
    c.fill()
    edge = 24.0 if profile else max(18.0, 1.5 * S / size)                   # the light edge, inside the tile's outline so it stays crisp
    rrect(c, X + edge / 2, Y + edge / 2, W - edge, W - edge, R - edge / 2)
    g = cairo.LinearGradient(0, Y, 0, Y + W)
    g.add_color_stop_rgba(0, *hexc("#ffffff"))
    g.add_color_stop_rgba(1, *hexc("#c3c8d2"))
    c.set_source(g)
    c.set_line_width(edge)
    c.stroke()
    # the panel: 520 units square, as in the profile picture, a little larger on the tile so the
    # faders still read at Dock size
    k = 660 / 520.0
    c.translate(S / 2 - 260 * k, S / 2 - 260 * k)
    c.scale(k, k)
    rrect(c, 0, 0, 520, 520, 72)
    c.set_source_rgba(*hexc("#17181c"))
    c.fill()
    rrect(c, 6, 6, 508, 508, 66)
    c.set_source_rgba(0, 0, 0, 1)
    c.fill()
    H, CAP, GAP = 282, 26, 12                          # the track, the cap, the space above the meter
    for n in range(4):
        x = 6 + 70 + 71 * n + 28 * n + 35.5            # the strip's middle
        rrect(c, x - 33 + 2.5, 68 + 2.5, 61, 61, 8)
        c.set_source_rgba(*hexc(COLOURS[n]))
        c.set_line_width(6)
        c.stroke()
        y0 = 6 + 62 + 66 + 40
        rrect(c, x - 7, y0, 14, H, 4)
        c.set_source_rgba(*hexc("#24252c"))
        c.fill()
        lv = H - TOPS[n] - CAP - GAP
        rrect(c, x - 7, y0 + H - lv, 14, lv, 4)
        c.set_source_rgba(*hexc("#3ccf6e"))
        c.fill()
        y = y0 + TOPS[n]
        rrect(c, x - 28, y + 2, 56, CAP, 4)
        c.set_source_rgba(0, 0, 0, .6)
        c.fill()
        rrect(c, x - 28, y, 56, CAP, 4)
        c.set_source_rgba(*hexc("#d4d6db"))
        c.fill()
        c.rectangle(x - 21, y + 11, 42, 3.5)
        c.set_source_rgba(*hexc("#2a2c31"))
        c.fill()
    return surf


def picture(size=S, profile=False):
    f = io.BytesIO()
    draw(size, profile).write_to_png(f)
    im = Image.open(io.BytesIO(f.getvalue())).convert("RGBA")
    return im if size == S else im.resize((size, size), Image.LANCZOS)


def main():
    if len(sys.argv) > 1:
        picture(profile=True).convert("RGB").save(sys.argv[1])
        return
    os.makedirs(OUT, exist_ok=True)
    png = os.path.join(OUT, "SSLBridge.png")
    picture().save(png)
    sizes = [16, 32, 64, 128, 256, 512]
    picture().save(os.path.join(OUT, "SSLBridge.icns"), sizes=[(s, s) for s in sizes + [S]], append_images=[picture(s) for s in sizes])
    print("icon: %s, %s" % (png, os.path.join(OUT, "SSLBridge.icns")))


if __name__ == "__main__":
    sys.exit(main())
