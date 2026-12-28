"""LAYER 2 leaves the mixer off the UF8's strips; LAYER 1 brings it back (v0.12.9)."""
import time
from harness import build
from ui import mirror


def test_layer2_parks_and_restores():
    S = build()
    u = S["uf8"]
    for s in range(8):
        u.on_midi([0xE0 | s, 0, 100])
        u.on_midi([0x91, 0x20 + 3 * s, 127])
    time.sleep(0.3)
    st = mirror.STATE["uf8"]["strips"]
    assert st[0]["fader"] > 0.7 and any(st[0]["solo"])
    u.set_layer(2)
    time.sleep(0.3)
    assert st[0]["fader"] == 0 and not any(st[0]["solo"])
    sent = []
    u.midi = sent.append
    try:
        _solo_on_layer2(u, sent)
    finally:
        u.set_layer(1)
    time.sleep(0.3)
    st = mirror.STATE["uf8"]["strips"]
    assert st[0]["fader"] > 0.7 and any(st[0]["solo"])


def _solo_on_layer2(u, sent):
    u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, 0x20, 0x00, 0x01, 0]))
    u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, 0x20, 0x00, 0x00, 0]))
    assert not sent, "SOLO went to Cubase on LAYER 2"


def test_midi_cc_faders_follow_what_cubase_plays():
    """a track's MIDI send to our port: its CCs move the faders and V-Pots, but not one in the hand"""
    S = build()
    u = S["uf8"]
    u.set_layer(3)
    try:
        s = next(n for n in range(8) if u.cc_def[n][0] is not None)
        cc = u.cc_def[s][0]
        u.cc_hand.clear()
        u.cc_heard([0xB5, cc, 101])                     # any MIDI channel
        assert u.cc[s] == 101
        u.touched[s] = True
        u.cc_heard([0xB0, cc, 20])
        assert u.cc[s] == 101
        u.touched[s] = False
        out = []
        send, u.cc_port.send = u.cc_port.send, out.append
        try:
            u.set_cc(s, 64, True)
        finally:
            u.cc_port.send = send
        u.cc_heard([0xB0, cc, 101])                     # its own movement coming back late
        assert u.cc[s] == 64 and len(out) == 1
        u.cc_hand["fader", s] -= 1
        u.cc_heard([0xB0, cc, 30])
        assert u.cc[s] == 30 and len(out) == 1          # and nothing is sent on for what was heard
        for bad in ([0x90, cc, 5], [0xB0], []):
            u.cc_heard(bad)
        assert u.cc[s] == 30
    finally:
        u.set_layer(1)
