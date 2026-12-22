"""v0.17.2: instruments played from the MIDI CC layer only (plugin_kinds "cc"): rules for a
plug-in or a whole maker, kept out of the Instruments list, and LAYER 2 hands them to LAYER 3."""
import json
import os
import tempfile

from harness import build
from services import plugin_kinds as K, vst3_inventory as V, baseline


def _setup(rules, plugins):
    tmp = tempfile.mkdtemp()
    old = K.PATH, V.PATH, baseline.DIR
    K.PATH = os.path.join(tmp, "plugin_kinds.json")
    V.PATH = os.path.join(tmp, "vst3_inventory.json")
    baseline.DIR = os.path.join(tmp, "baseline")
    os.makedirs(baseline.DIR)
    with open(os.path.join(baseline.DIR, "plugin_kinds.json"), "w") as f:
        json.dump(rules, f)
    with open(V.PATH, "w") as f:
        json.dump({"scanned": "now", "plugins": plugins}, f)
    K._maker_cache.clear()
    return old


def _restore(old):
    K.PATH, V.PATH, baseline.DIR = old
    K._maker_cache.clear()


INV = [{"name": "BBC Symphony Orchestra", "vendor": "Spitfire Audio", "cid": "AAAA", "bundle": "/x/BBC.vst3", "kind": "instrument"},
       {"name": "Abbey Road One", "vendor": "spitfireaudio", "cid": None, "bundle": "/x/ARO.vst3", "kind": "unknown"},
       {"name": "SINE Player", "vendor": "orchestraltools", "cid": None, "bundle": "/x/SINE.vst3", "kind": "unknown"},
       {"name": "Diva", "vendor": "u-he", "cid": "BBBB", "bundle": "/x/Diva.vst3", "kind": "instrument"}]


def test_rules_by_maker_and_name():
    old = _setup({"vendor:spitfireaudio": "cc", "name:sineplayer": "cc"}, INV)
    try:
        assert K.cc_only("AAAA", "BBC Symphony Orchestra")
        assert K.cc_only("", "Abbey Road One")           # same maker, written differently
        assert K.cc_only("", "SINE Player")
        assert not K.cc_only("BBBB", "Diva")
        K.set_kind("AAAA", "BBC Symphony Orchestra", "instrument")   # one of them back: its own rule wins
        K._maker_cache.clear()
        assert not K.cc_only("AAAA", "BBC Symphony Orchestra") and K.cc_only("", "Abbey Road One")
        K.set_kind(None, "", None, vendor="Spitfire Audio")          # the maker rule undone ("auto")
        K._maker_cache.clear()
        assert not K.cc_only("", "Abbey Road One")
    finally:
        _restore(old)


def test_layer2_hands_cc_only_instruments_to_layer3():
    old = _setup({"vendor:spitfireaudio": "cc"}, INV)
    try:
        S = build()
        u = S["uf8"]
        u.midi = lambda m: None

        def shown(text):
            u.on_midi([0xF0, 0x7D, 0x55, 0x38, 0x2E, 0] + list(text.encode()) + [0xF7])
        u.set_layer(2)
        shown("AAAA|BBC Symphony Orchestra")
        assert u.layer == 3 and u.cc_auto
        shown("BBBB|Diva")                               # a normal instrument: back to LAYER 2
        assert u.layer == 2 and not u.cc_auto
        shown("AAAA|BBC Symphony Orchestra")
        u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, 0x40, 0x00, 0x01, 0]))   # you press LAYER 1 ...
        u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, 0x42, 0x00, 0x01, 0]))   # ... then LAYER 3 yourself
        shown("BBBB|Diva")
        assert u.layer == 3, "your own LAYER 3 stays"
        u.set_layer(1)
        shown("AAAA|BBC Symphony Orchestra")
        assert u.layer == 1, "only LAYER 2 hands over"
    finally:
        _restore(old)
