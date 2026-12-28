"""SHIFT + SOLO (this channel alone) and SHIFT + CUT (every mute off), on the UF8, UF1 and UC1 and from
the app's Mixer; a foot switch that wakes the UF8 still does its job."""
import json

from harness import build
from services import lights, mixer, solo_mute
from services import surface_config as SC


def test_shift_solo_and_cut():
    S = build()
    u8, u1, uc = S["uf8"], S["uf1"], S["uc1"]
    sent = []
    for n, s in (("uf8", u8), ("uf1", u1), ("uc1", uc)):
        s.midi = lambda m, n=n: sent.append((n, list(m)))
    real = solo_mute.threading.Timer

    class Now:                                                   # the second step, at once
        def __init__(self, gap, fn, args):
            self.go = lambda: fn(*args)

        def start(self):
            self.go()
    solo_mute.threading.Timer = Now
    steps = lambda who: [m[5:-1] for n, m in sent if n == who and m[0] == 0xF0 and m[4] == 0x16]
    notes = lambda who: [m[1:] for n, m in sent if n == who and m[0] == 0x91]

    def press(bid):
        u8.on_uf8_frame(bytes([0x66, 0x22, 0x03, bid, 0, 1]))
        u8.on_uf8_frame(bytes([0x66, 0x22, 0x03, bid, 0, 0]))
    try:
        u8.set_layer(1)
        u8.names[2] = "Bass"
        del sent[:]
        press(0x26)                                              # SOLO on strip 3: Cubase's own toggle
        assert notes("uf8") == [[0x26, 127], [0x26, 0]] and not steps("uf8")
        SC.SHIFT[0] = True
        del sent[:]
        press(0x26)
        assert steps("uf8") == [[2, 0], [2, 2]] and not notes("uf8"), sent      # all off, then this one
        u8.leds[(2, 0)] = True
        del sent[:]
        press(0x26)                                              # again: that one off too
        assert steps("uf8") == [[2, 0]], sent
        del sent[:]
        press(0x27)                                              # CUT: every mute off
        assert steps("uf8") == [[2, 1]] and not notes("uf8")
        del sent[:]
        for v in (1, 0):
            uc.on_event("b", 0x1C, v)
            uc.on_event("b", 0x1D, v)
        assert steps("uc1") == [[0], [2], [1]] and not notes("uc1"), sent
        SC.SHIFT[0] = False
        del sent[:]
        u1.shift = True
        for v in (1, 0):
            u1.on_frame(0x22, bytes([0x1D, 0, v]))
            u1.on_frame(0x22, bytes([0x1E, 0, v]))
        assert steps("uf1") == [[0], [2], [1]] and not notes("uf1"), sent
        del sent[:]
        mixer.handle("/mixer/only", json.dumps({"strip": 5, "what": "solo"}).encode())
        mixer.handle("/mixer/only", json.dumps({"strip": 5, "what": "cut"}).encode())
        assert steps("uf8") == [[5, 0], [5, 2], [5, 1]], sent
    finally:
        solo_mute.threading.Timer = real
        SC.SHIFT[0] = u1.shift = False


def test_foot_switch_works_from_sleep():
    u8 = build()["uf8"]
    sent = []
    u8.midi = lambda m: sent.append(list(m))
    was = lights._state
    try:
        lights._state = lights.ASLEEP
        u8.on_uf8_frame(bytes([0x66, 0x22, 0x03, 0x00, 0, 1]))
        u8.on_uf8_frame(bytes([0x66, 0x22, 0x03, 0x00, 0, 0]))
        assert [m[1:] for m in sent if m[0] == 0x91] == [[0, 127], [0, 0]], sent
        assert lights._state == lights.AWAKE
        lights._state = lights.ASLEEP
        del sent[:]
        u8.on_uf8_frame(bytes([0x66, 0x22, 0x03, 0x44, 0, 1]))                 # a key only wakes it
        u8.on_uf8_frame(bytes([0x66, 0x22, 0x03, 0x44, 0, 0]))
        assert not [m for m in sent if m[0] == 0x91], sent
    finally:
        lights._state = was
