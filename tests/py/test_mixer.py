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
    assert m["sends"][0] == [m["sends"][0][0], "-12.0", "FX Verb", False, False]
    assert [i["slot"] for i in m["inserts"]] == [1, 3]
    assert m["inserts"][1] == {"slot": 3, "kind": "fx", "on": False, "mapped": False, "name": "REVerence", "short": "REVerence", "cid": ""}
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
    assert _strip(4)["sends"][7][1:] == ["-3.0", "Print Bus", False, False]
    u8.on_midi(sx(0x38, 0x50, 4, 20, 127, 127))                      # send 8 on, and before the fader
    u8.on_midi(sx(0x38, 0x50, 4, 28, 127, 127))
    assert _strip(4)["sends"][7][3:] == [True, True] and _strip(4)["sends"][6][3:] == [False, False]
    u8.on_midi(sx(0x38, 0x50, 4, 28, 0, 0))
    assert _strip(4)["sends"][7][3:] == [True, False]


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
        mixer.handle("/mixer/set", b'{"strip": 2, "field": 11, "value": 1}')
        assert mixer.handle("/mixer/set", b'{"strip": 9}')[0] == 400
    finally:
        u8.midi = was
    body = [m[4:-1] for m in sent]
    assert [0x1C, 0, 1, 1] in body                            # the feed on, fresh
    assert [0x1D, 3, 2, 0] in body and [0x1D, 3, 2, 1] in body
    assert [0x1E, 0, 28, 59] in body and [0x1E, 0, 84, 64] in body
    assert [0x1F, 7, 1, 64, 0] in body
    assert [0x1F, 2, 11, 127, 127] in body


def test_app_picks_the_uf8_soft_key_bank():
    S = build()
    u8 = S["uf8"]
    sent, was = [], u8.midi
    u8.midi = lambda m: sent.append(list(m))
    try:
        r = mixer.handle("/mixer/bank", b'{"bank": 3}')
        assert json.loads(r[2]) == {"ok": True} and u8.bank == 3
        assert json.loads(mirror.snapshot()[0])["uf8"]["bank"] == 3
        assert [0x19, 0, 3] == [m[4:-1] for m in sent if m[4] == 0x19][-1][:3]   # the script told
        u8.layer = 2                                             # Instruments: not DAW Control
        assert json.loads(mixer.handle("/mixer/bank", b'{"bank": 1}')[2]) == {"ok": False} and u8.bank == 3
    finally:
        u8.midi = was
        u8.layer = 1


def test_plugin_manager_list_and_load():
    """Cubase's plug-in list becomes the browser's; a load goes to the script and its answer to
    the page"""
    import os
    import tempfile
    S = build()
    u8 = S["uf8"]
    tmp = tempfile.mkdtemp()
    was = mixer.CUBASE_LIST
    mixer.CUBASE_LIST = os.path.join(tmp, "cubase_plugins.json")
    sent, was_midi = [], u8.midi
    u8.midi = lambda m: sent.append(list(m))
    try:
        lib = mixer.catalogue()
        assert lib["source"] == "library" and lib["plugins"]
        cid = lib["plugins"][0]["uid"]
        u8.on_midi(sx(0x38, 0x5B, 0))
        u8.on_midi(sx(0x38, 0x5C, 0, *T(cid + "\\u0009Some Strip\\u0009Maker\\u0009Fx|Channel Strip\\u0009All")))
        u8.on_midi(sx(0x38, 0x5C, 0, *T("ABCDEF0123456789ABCDEF0123456789\\u0009Frequency\\u0009Steinberg\\u0009Fx|EQ\\u0009All")))
        u8.on_midi(sx(0x38, 0x5C, 0, *T("00000000000000000000000000000001\\u0009Some Synth\\u0009X\\u0009Instrument|Synth\\u0009All")))
        u8.on_midi(sx(0x38, 0x5D, 0, *T("3\\u00091 collections")))
        cat = mixer.catalogue()
        assert cat["source"] == "cubase"
        assert [(p["name"], p["kind"]) for p in sorted(cat["plugins"], key=lambda p: p["name"])] == [("Frequency", "eq"), ("Some Strip", "strip")]
        assert json.loads(mirror.snapshot()[0])["mixer"]["catalogue"]["count"] == 3
        mixer.handle("/mixer/load", json.dumps({"strip": 2, "slot": 5, "uid": "ABCDEF0123456789ABCDEF0123456789"}).encode())
        assert sent[-1][4:7] == [0x25, 2, 5] and bytes(sent[-1][7:-1]).decode() == "ABCDEF0123456789ABCDEF0123456789"
        u8.on_midi(sx(0x38, 0x5A, 2, 5, 1, *T("true")))
        ld = json.loads(mirror.snapshot()[0])["mixer"]["load"]
        assert (ld["strip"], ld["slot"], ld["ok"], ld["text"]) == (2, 5, True, "true")
        u8.on_midi(sx(0x38, 0x5B, 0))                          # a long entry goes on in 58
        u8.on_midi(sx(0x38, 0x5C, 0, *T(cid + "\\u0009Some")))
        u8.on_midi(sx(0x38, 0x58, 0, *T(" Strip\\u0009\\u0009\\u0009All")))
        u8.on_midi(sx(0x38, 0x5D, 0, *T("1\\u00091 collections")))
        assert [p["name"] for p in mixer.catalogue()["plugins"]] == ["Some Strip"]
        assert mixer.handle("/mixer/probe", b'{"strip": 0}')[0] == 404       # the loading test is gone
    finally:
        u8.midi = was_midi
        mixer.CUBASE_LIST = was


def test_unknown_plugin_is_scanned_once_and_remove():
    S = build()
    u8 = S["uf8"]
    sent, was = [], u8.midi
    u8.midi = lambda m: sent.append(list(m))
    try:
        mixer._scan_asked.clear()
        row = "1~fx~1~0~Brand New Verb~0123456789ABCDEF0123456789ABCDEF|2~eq~1~1~Known~"
        u8.on_midi(sx(0x38, 0x51, 3, *T(row)))
        u8.on_midi(sx(0x38, 0x51, 3, *T(row)))            # again: asked once only
        assert [m[4:7] for m in sent if m[4] == 0x2E] == [[0x2E, 3, 1]]
        assert _strip(3)["inserts"][0]["cid"] == "0123456789ABCDEF0123456789ABCDEF"
        mixer.handle("/mixer/remove", b'{"strip": 3, "slot": 1}')
        assert sent[-1][4:7] == [0x27, 3, 1]
        assert mixer.handle("/mixer/remove", b'{"strip": 3, "slot": 0}')[0] == 400
    finally:
        u8.midi = was


def test_feed_told_again_and_after_a_script_reload():
    """a script Cubase reloads starts with the feed off: the bridge says "on" every few seconds
    while the page is open, and at once (fresh) when the script says hello (7F)"""
    import time as _t
    S = build()
    u8 = S["uf8"]
    sent, was = [], u8.midi
    u8.midi = lambda m: sent.append(list(m))
    try:
        mixer._on = False                                      # as when the page first opens
        mixer.handle("/mixer/open", b"")
        on = [m for m in sent if m[4] == 0x1C]
        assert on and on[-1][5:8] == [0, 1, 1]
        sent.clear()
        mixer._last_on = _t.monotonic() - mixer.KEEP_ON - 0.1
        mixer.tick()
        assert [m[5:8] for m in sent if m[4] == 0x1C] == [[0, 1, 0]]
        sent.clear()
        u8.on_midi(sx(0x38, 0x7F, 0))                          # the script's hello
        assert [m[5:8] for m in sent if m[4] == 0x1C] == [[0, 1, 1]]
    finally:
        u8.midi = was


def test_quick_rereads_after_a_load():
    """after a load or removal the bridge asks for the strips ~8 times a second for a few
    seconds (Cubase makes the change a moment later), then back to every 3 s"""
    import time as _t
    S = build()
    u8 = S["uf8"]
    sent, was = [], u8.midi
    u8.midi = lambda m: sent.append(list(m))
    try:
        mixer._on = True
        mixer._last_open = _t.monotonic()
        mixer.handle("/mixer/remove", b'{"strip": 0, "slot": 2}')
        sent.clear()
        mixer._last_burst = 0.0
        mixer.tick()
        assert [m[5:8] for m in sent if m[4] == 0x1C] == [[0, 1, 0]]
        sent.clear()
        mixer.tick()                                           # too soon for another
        assert not [m for m in sent if m[4] == 0x1C]
        mixer._burst_until = 0.0
    finally:
        u8.midi = was


def test_what_the_uc1_has_no_knob_for():
    """0x56: the order of the parts, what feeds the side-chain, PRE's values, the insert behind Cubase Channel"""
    u8, sent = build()["uf8"], []
    try:
        u8.on_midi(sx(0x38, 0x56, 6, 2, *T("p~3|o~EFD~F|48~200~10.0~Mic|50~x~0.0|b48~1|b50~0")))
        m = _strip(6)
        assert (m["order"], m["sc"], m["behind"]) == ("EFD", "F", 3) and m["more"]["controls"]["48"][:2] == [0.2, "10.0"] and m["more"]["keys"] == {"48": True, "50": False}, m["more"]
        u8.on_midi(sx(0x38, 0x56, 6, 2, *T("o~EEE~")))                 # not an order
        assert _strip(6)["order"] == "" and _strip(6)["behind"] == 127
        was, u8.midi = u8.midi, lambda b: sent.append(list(b[4:8]))
        mixer._act("cs", {"open": True}); mixer._act("cs", {"open": False})
        u8.midi = was
        assert sent == [[0x1D, 0, 0, 2], [0x1D, 0, 0, 3]], sent
    finally:
        u8.on_midi(sx(0x38, 0x56, 6, 2))


def test_the_kinds_colours_are_the_slot_keys():
    """a kind's colour set in the Mixer is the UF8 slot key's, and the other way round; None: the built-in one"""
    from core import settings
    from services import surface_config as SC
    had = settings.read_raw()
    try:
        SC.save("uf8", colours={"Touch": [1, 2, 3], "Slot: EQ": [10, 20, 30]})
        assert SC.kind_colours() == {"strip": None, "eq": [10, 20, 30], "comp": None, "fx": None, "other": None}
        got = SC.save_kinds({"comp": [255, 255, 0], "eq": None, "other": [255, 0, 0], "nonsense": [1, 1, 1], "fx": "red"})
        assert got == {"strip": None, "eq": None, "comp": [255, 255, 0], "fx": None, "other": [255, 0, 0]}, got
        assert (settings.SETTINGS["surfaces"]["uf8"]["colours"]["Touch"]) == [1, 2, 3]
        send1 = next(i for n, i, _, _ in SC.UF8_KEYS if n == "Send 1")
        assert SC.lamp_colour("uf8", send1, (60, 127, 70)) == (127, 127, 0) and SC.lamp_colour("uf8", send1, (126, 126, 126))[1:] == (0, 0)
        assert SC.lamp_colour("uf8", send1, (127, 127, 127)) == (127, 127, 127)      # the key's own white isn't a plug-in's
        mixer._kinds()
        assert mirror.STATE["mixer"]["kinds"]["comp"] == [255, 255, 0]
    finally:
        settings.put_section("surfaces", "uf8", ((had or {}).get("surfaces") or {}).get("uf8") or {})
        mixer._kinds()


def test_cubase_cs_holds_the_uc1():
    """the selected track's Cubase CS open, with the page open: the UC1 stays on Cubase's channel"""
    S = build()
    u8, to_uc1, to_uf8 = S["uf8"], [], []
    u8.midi = lambda m: to_uf8.append(list(m))
    u8.peers = {"uc1": type("U", (), {"midi": lambda s, m: to_uc1.append(list(m[4:6]))})()}
    keep = (mixer._on, mixer._last_open, mixer._held)
    try:
        for s in (1, 2):
            u8.on_midi(sx(0x38, 0x51, s, *T("0~cubase~1~%d~Cubase Channel~|2~strip~1~1~Strip~AA" % s)))
            u8.on_midi(sx(0x38, 0x52, s, 2, *T("")))
        assert [_strip(s)["inserts"][0]["before"] for s in (1, 2)] == [False, True] and "before" not in _strip(1)["inserts"][1]
        assert _strip(2)["inserts"][0]["mapped"] is True
        u8.leds = {(1, 2): True}
        mixer._on, mixer._held = True, False
        mixer._hold_uc1(100.0)
        assert to_uc1 == []
        u8.on_midi(sx(0x38, 0x52, 2, 0, *T("")))           # another track's: nothing
        mixer._hold_uc1(100.1)
        assert to_uc1 == []
        u8.on_midi(sx(0x38, 0x52, 1, 0, *T("")))
        mixer._hold_uc1(100.2); mixer._hold_uc1(100.3)
        assert to_uc1 == [[0x28, 1]]
        mixer._hold_uc1(104.0)                             # again, for a script just reloaded
        assert to_uc1 == [[0x28, 1]] * 2
        to_uf8.clear()
        mixer._act("pick", {"strip": 1, "slot": 2})        # closed: the plug-in, on the UC1 too
        assert to_uf8[-1][4:8] == [0x1D, 1, 2, 0] and to_uc1[-1] == [0x12, 2]
        mixer._act("pick", {"strip": 2, "slot": 2})        # not the selected track: the UC1 stays
        mixer._act("pick", {"strip": 1, "slot": 127})
        assert len(to_uc1) == 3
        u8.on_midi(sx(0x38, 0x52, 1, 2, *T("")))
        mixer._hold_uc1(104.1)
        assert to_uc1[-1] == [0x28, 0]
        u8.on_midi(sx(0x38, 0x52, 1, 0, *T("")))
        mixer._hold_uc1(104.2)
        mixer._on = False                                  # the page closed: let go
        mixer._hold_uc1(104.3)
        assert to_uc1[-2:] == [[0x28, 1], [0x28, 0]]
    finally:
        mixer._on, mixer._last_open, mixer._held = keep


def test_automation_cues_and_where_a_strip_goes():
    S = build()
    u8 = S["uf8"]
    for f, hi in ((29, 127), (30, 0), (36, 127), (40, 127)):
        u8.on_midi(sx(0x38, 0x50, 3, f, hi, 0))
    u8.on_midi(sx(0x38, 0x50, 3, 32, 64, 0, *T("-9.0")))
    for k, t in ((0, "Mono In"), (1, "DRUMS"), (3, "Cue 2"), (9, "?")):
        u8.on_midi(sx(0x38, 0x57, 3, k, *T(t)))
    m = _strip(3)
    assert m["read"] and not m["write"] and (m["input"], m["output"]) == ("Mono In", "DRUMS")
    assert m["cues"][1][1:] == ["-9.0", "Cue 2", True, True] and abs(m["cues"][1][0] - .5) < .01 and m["cues"][0][2:] == ["", False, False]


def test_settings_copied_and_pasted():
    """copy, paste, undo to the script, and what it answers"""
    S = build()
    u8, sent = S["uf8"], []
    midi, u8.midi = u8.midi, lambda m: sent.append(list(m)[4:-1])
    now = lambda k: json.loads(mirror.snapshot()[0])["mixer"][k]
    try:
        for act, b in (("copy", b'{"strip": 2, "slot": 3}'), ("paste", b'{"strip": 5, "slot": 1}'), ("unpaste", b"{}")):
            assert mixer.handle("/mixer/" + act, b)[0] == 200
        assert [m for m in sent if m[0] == 0x30] == [[0x30, 2, 3, 0], [0x30, 5, 1, 1], [0x30, 0, 0, 2]], sent
        u8.on_midi(sx(0x38, 0x59, 0, 0, 1, *T("SSL 4K G|Vox|ABC")))
        assert now("clip") == {"name": "SSL 4K G", "cid": "ABC", "track": "Vox"}
        u8.on_midi(sx(0x38, 0x59, 0, 1, 1, *T("SSL 4K G|Bass|ABC")))
        p = now("paste")
        assert (p["op"], p["ok"], p["name"], p["track"]) == ("paste", True, "SSL 4K G", "Bass")
        u8.on_midi(sx(0x38, 0x59, 0, 2, 0, *T("nothing to undo")))
        p = now("paste")
        assert (p["op"], p["ok"], p["why"]) == ("undo", False, "nothing to undo") and now("clip")
        mixer.hello()                                   # the script loaded again: its copy is gone
        assert now("clip") is None
    finally:
        u8.midi = midi
        mixer._update(lambda st: st.update(clip=None, paste=None))


def test_spill_from_the_uf8_and_the_uf1():
    """SEL twice on a VCA, group or effect; the UF1's Spill key; what the script says of it"""
    S = build()
    u8, u1, sent = S["uf8"], S["uf1"], []

    def key(u, bid):
        u.on_uf8_frame(bytes([0x66, 0x22, 0x03, bid, 0, 1]))
        u.on_uf8_frame(bytes([0x66, 0x22, 0x03, bid, 0, 0]))

    midi, u8.midi = u8.midi, lambda m: sent.append(list(m))
    spills = lambda: [m[5] for m in sent if m[:5] == [0xF0, 0x7D, 0x55, 0x38, 0x2F]]
    now = lambda k: json.loads(mirror.snapshot()[0])["mixer"][k]
    try:
        for s, t in ((1, "VCA"), (2, "AUDIO"), (3, "BUS")):
            u8.on_midi(sx(0x38, 0x3F, s, *T(t)))
        assert _strip(1)["type"] == "VCA"
        for s in (1, 2, 3):
            for _ in range(2):
                key(u8, 0x20 + s * 3 + 2)
        assert spills() == [1, 3]
        notes = [m for m in sent if m[0] & 0xF0 == 0x90 and m[1] == 0x25]
        assert len(notes) == 2, notes                   # the second press isn't Cubase's
        key(u8, 0x25)
        u8.sel_tap = (1, u8.sel_tap[1] - 1)             # a second later: only selects
        key(u8, 0x25)
        assert spills() == [1, 3]
        u1.on_midi(sx(0x46, 0x10, 0))
        assert spills() == [1, 3, 127]
        u8.on_midi(sx(0x38, 0x5E, 0, 1, *T("Drums")))
        assert now("spill") == "Drums"
        u8.on_midi(sx(0x38, 0x5E, 0, 0))
        assert now("spill") is None
        u8.on_midi(sx(0x38, 0x5E, 0, 2, *T("Drums")))
        assert now("paste")["op"] == "spill" and not now("paste")["ok"]
    finally:
        u8.midi = midi
        for s in (1, 2, 3):
            u8.on_midi(sx(0x38, 0x3F, s, *T("")))
        mixer._update(lambda st: st.update(paste=None, spill=None))
