"""The app's Mixer view: what the UF8 script sends about the strips, and the page's actions
sent back (services/mixer.py)."""
import json

from harness import build, sx
from services import mixer, plugin_names
from ui import mirror


def T(t):
    return [ord(c) for c in t]


def _strip(s):
    return json.loads(mirror.snapshot()[0])["mixer"]["strips"][s]


def test_feed_into_state():
    S = build()
    u8 = S["uf8"]
    u8.on_midi(sx(0x38, 0x50, 2, 0, 0x60, 0x00, *T("-6.0")))
    u8.on_midi(sx(0x38, 0x50, 2, 2, 0x40, 0x00, *T("-12.0")))
    u8.on_midi(sx(0x38, 0x53, 2, 0, *T("FX Verb")))
    u8.on_midi(sx(0x38, 0x51, 2, *T("1~strip~1~1~SSL Native Channel Strip 2|3~fx~0~0~REVerence")))
    u8.on_midi(sx(0x38, 0x52, 2, 1, *T("28~380~-21~Comp Threshold|2~500~0.0~HF Gain|b20~1")))
    m = _strip(2)
    assert m["vol"][1] == "-6.0" and abs(m["vol"][0] - 0.75) < 0.01
    assert m["sends"][0] == [m["sends"][0][0], "-12.0", "FX Verb"]
    assert [i["slot"] for i in m["inserts"]] == [1, 3]
    assert m["inserts"][1] == {"slot": 3, "kind": "fx", "on": False, "mapped": False, "name": "REVerence", "short": "REVerence"}
    assert m["shown"] == 1 and m["controls"]["28"] == [0.38, "-21", "Comp Threshold"]
    assert m["keys"] == {"20": True}


def test_your_names_mode_and_later_sends():
    """an insert goes by the name you gave the plug-in; PLUGIN mode; sends 3-8"""
    S = build()
    u8 = S["uf8"]
    was = plugin_names.short_for
    plugin_names.short_for = lambda n: {"SSL Native Channel Strip 2": "SSL CS2"}.get(n)
    try:
        u8.on_midi(sx(0x38, 0x51, 4, *T("1~strip~1~1~SSL Native Channel Strip 2|2~fx~1~0~REVerence")))
    finally:
        plugin_names.short_for = was
    m = _strip(4)
    assert [(i["name"], i["short"]) for i in m["inserts"]] == [("SSL Native Channel Strip 2", "SSL CS2"), ("REVerence", "REVerence")]
    u8.on_midi(sx(0x38, 0x55, 0, 0))
    assert json.loads(mirror.snapshot()[0])["mixer"]["plugin_mode"] is False
    u8.on_midi(sx(0x38, 0x55, 0, 1))
    assert json.loads(mirror.snapshot()[0])["mixer"]["plugin_mode"] is True
    u8.on_midi(sx(0x38, 0x50, 4, 9, 0x40, 0, *T("-3.0")))          # send 8
    u8.on_midi(sx(0x38, 0x53, 4, 7, *T("Print Bus")))
    assert _strip(4)["sends"][7][1:] == ["-3.0", "Print Bus"]


def test_eq_curve():
    S = build()
    band = [1, 2, 0x40, 0, 0x50, 0, 0x30, 0]                # a bell, +12 dB
    S["uf8"].on_midi(sx(0x38, 0x54, 1, 1, *band))
    pts = _strip(1)["eq"]
    assert len(pts) == 48 and max(pts) > 6
    S["uf8"].on_midi(sx(0x38, 0x54, 1, 0))
    assert _strip(1)["eq"] is None


def test_actions_to_script():
    S = build()
    u8 = S["uf8"]
    sent, was = [], u8.midi
    u8.midi = lambda m: sent.append(list(m))
    try:
        mixer.handle("/mixer/open", b"")
        mixer.handle("/mixer/pick", b'{"strip": 3, "slot": 2}')
        mixer.handle("/mixer/bypass", b'{"strip": 3, "slot": 2}')
        mixer.handle("/mixer/turn", b'{"strip": 0, "knob": 28, "steps": -5}')
        mixer.handle("/mixer/key", b'{"strip": 0, "key": 20}')
        mixer.handle("/mixer/set", b'{"strip": 7, "field": 1, "value": 0.5}')
        assert mixer.handle("/mixer/set", b'{"strip": 9}')[0] == 400
    finally:
        u8.midi = was
    body = [m[4:-1] for m in sent]
    assert [0x1C, 0, 1] in body                               # the feed on
    assert [0x1D, 3, 2, 0] in body and [0x1D, 3, 2, 1] in body
    assert [0x1E, 0, 28, 59] in body and [0x1E, 0, 84, 64] in body
    assert [0x1F, 7, 1, 64, 0] in body
