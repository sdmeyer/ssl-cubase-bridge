"""The Controllers page draws UF8 key lamps in the colours DAW Control shows (v0.33.5)."""
import time
from harness import build
from ui import mirror


def _lamp(u, bid, data):
    u.on_sysex([0xF0, 0x7D, 0x55, 0x38, 0x07, bid] + data + [0xF7])
    time.sleep(0.05)


def test_plugin_on_is_full_green():
    S = build()
    u = S["uf8"]
    keys = mirror.STATE["uf8"]["keys"]
    _lamp(u, 0x50, [1, 0, 127, 0])                 # PLUGIN on: the script sends it dim green
    assert keys["PLUG-IN"] == [0, 255, 0]          # drawn as DAW Control shows it, not the LED's dim step
    _lamp(u, 0x50, [1])                            # off: dim white, as the LED shows it
    assert keys["PLUG-IN"][0] == keys["PLUG-IN"][1] == keys["PLUG-IN"][2] < 128


def test_bypassed_slot_stays_dim_and_lit_slot_is_its_colour():
    S = build()
    u = S["uf8"]
    keys = mirror.STATE["uf8"]["keys"]
    _lamp(u, 0x48, [2, 60, 95, 127])               # SEND 1: an active EQ
    assert keys["SEND 1"] == [120, 191, 255]
    _lamp(u, 0x48, [1, 60, 95, 127])               # bypassed: dim, in its hue
    assert max(keys["SEND 1"]) < 120 and keys["SEND 1"][2] > keys["SEND 1"][0]
