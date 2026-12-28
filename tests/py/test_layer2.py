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
