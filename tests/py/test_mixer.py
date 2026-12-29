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
        mixer.handle("/mixer/default", b'{"strip": 1, "knob": 28}')
        mixer.handle("/mixer/text", b'{"strip": 1, "knob": 3, "text": " 2.2k "}')
        assert mixer.handle("/mixer/text", b'{"strip": 1, "knob": 3, "text": "  "}')[0] == 400
        mixer.handle("/mixer/set", b'{"strip": 7, "field": 1, "value": 0.5}')
        mixer.handle("/mixer/set", b'{"strip": 2, "field": 11, "value": 1}')
        assert mixer.handle("/mixer/set", b'{"strip": 9}')[0] == 400
    finally:
        u8.midi = was
    body = [m[4:-1] for m in sent]
    assert [0x1C, 0, 1, 1, 0, 8] in body                            # the feed on, fresh
    assert [0x1D, 3, 2, 0] in body and [0x1D, 3, 2, 1] in body
    assert [0x1E, 0, 28, 59] in body and [0x1E, 0, 84, 64] in body
    assert [0x20, 1, 28] in body and [0x21, 1, 3] + [ord(c) for c in "2.2k"] in body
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
        assert (p["op"], p["ok"], p["why"]) == ("undo", False, "nothing to undo") and now("clip") is None      # pasted: not offered any more
        mixer.hello()                                   # the script loaded again: its copy is gone
        assert now("clip") is None
    finally:
        u8.midi = midi
        mixer._update(lambda st: st.update(clip=None, paste=None))


def test_spill_from_the_uf8_and_the_uf1():
    """SEL twice on a VCA, group or effect; the UF1's Spill key; what the script says of it"""
    import time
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
        sent.clear()                                    # the MixConsole to the front, please: not here, so "can't be told"
        u8.on_midi(sx(0x38, 0x5E, 0, 3))
        end = time.time() + 3
        while not spills() and time.time() < end:
            time.sleep(0.02)
        assert spills() == [123]
    finally:
        u8.midi = midi
        for s in (1, 2, 3):
            u8.on_midi(sx(0x38, 0x3F, s, *T("")))
        mixer._update(lambda st: st.update(paste=None, spill=None))


def test_more_channels_than_the_uf8():
    """the page's own channels (strip 8 on in the script's numbers): names, values and levels in, actions out, where the UF8 is"""
    import time
    S = build()
    u8, sent = S["uf8"], []
    midi, u8.midi = u8.midi, lambda m: sent.append(list(m)[4:-1])
    st = lambda: json.loads(mirror.snapshot()[0])["mixer"]
    was, solos = list(u8.track_names), []
    later = mixer.solo_mute.threading.Timer
    try:
        for n in range(20):
            u8.on_midi(sx(0x38, 0x5F, 8 + n, 100, 0, 0, 1, *T("Ch %d" % (n + 1))))
        m = st()
        assert m["wide"] and [x["name"] for x in m["strips"]] == ["Ch %d" % (n + 1) for n in range(20)] and m["strips"][19]["colour"] == [201, 0, 0]
        u8.on_midi(sx(0x38, 0x60, 27, *T("20|VCA")))
        for f, hi in ((0, 64), (10, 127), (11, 0), (12, 127)):
            u8.on_midi(sx(0x38, 0x50, 27, f, hi, 0, *T("-9.0" if not f else "")))
        x = st()["strips"][19]
        assert (x["number"], x["type"], x["vol"][1], x["cut"], x["solo"], x["sel"]) == ("20", "VCA", "-9.0", True, False, True) and mixer._selected() == 19, (x, mixer._selected())
        u8.track_names[:] = ["Ch %d" % n for n in range(5, 13)]
        mixer._last_open = time.monotonic()
        mixer._next_meter = 0
        u8.on_midi(sx(0x38, 0x61, 0, *([0] * 19 + [127])))
        mixer.tick(force=True)
        assert st()["at"] == 4 and st()["strips"][19]["level"] == 0.0 and st()["strips"][0]["level"] == -60.0
        del sent[:]
        for act, b in (("pick", {"strip": 19, "slot": 2}), ("set", {"strip": 12, "field": 0, "value": 1}), ("copy", {"strip": 3, "slot": 1}), ("spill", {"strip": 19}), ("spill", {}),
                       ("uf8", {"strip": 9}), ("channels", {"next": 1}), ("channels", {}), ("open", {"from": 6, "many": 11})):
            assert mixer.handle("/mixer/" + act, json.dumps(b).encode())[0] == 200, act
        assert [m for m in sent if m[0] != 0x12] == [[0x1D, 27, 2, 0], [0x1F, 20, 0, 127, 127], [0x30, 11, 1, 0], [0x2F, 27], [0x2F, 126], [0x31, 17], [0x31, 127], [0x31, 126], [0x1C, 0, 1, 0, 6, 11]], sent
        assert mixer.handle("/mixer/pick", b'{"strip": 20, "slot": 1}')[0] == 400

        class Now:
            def __init__(self, t, f, a): self.f, self.a = f, a
            def start(self): self.f(*self.a)
        mixer.solo_mute.threading.Timer = Now
        del sent[:]
        mixer.handle("/mixer/only", b'{"strip": 15, "what": "solo"}')
        assert sent == [[0x16, 23, 0], [0x16, 23, 2]], sent
        # another track in its place: nothing of the one before; and the last ones gone (spilled, hidden)
        u8.on_midi(sx(0x38, 0x51, 9, *T("1~comp~1~1~X~AA")))
        assert st()["strips"][1]["inserts"]
        u8.on_midi(sx(0x38, 0x5F, 9, 0, 0, 100, 1, *T("Other")))
        assert not st()["strips"][1]["inserts"]
        for n in range(19, 2, -1):
            u8.on_midi(sx(0x38, 0x5F, 8 + n, 0, 0, 0, 0))
        assert len(st()["strips"]) == 8 and [x["name"] for x in st()["strips"]][:4] == ["Ch 1", "Other", "Ch 3", ""]
    finally:
        mixer.solo_mute.threading.Timer = later
        u8.track_names[:] = was
        mixer._view = [0, 8]
        mixer.hello()
        u8.midi = midi
        mixer._last_open = 0.0
        mixer.tick(force=True)
        assert not st()["wide"] and len(st()["strips"]) == 8


def test_bus_comp_beside_the_channel_strip():
    """a strip's compressor in a place of its own, the UC1 told of both plug-ins of the selected track, once each"""
    S = build()
    u8, told, was = S["uf8"], [], mixer._uc1
    mixer._uc1 = lambda cmd, v: told.append((cmd, v))
    keep = mixer._on, mixer._told, mixer._wide
    try:
        u8.on_midi(sx(0x38, 0x51, 1, *T("1~strip~1~1~SSL 4K E|2~comp~1~1~UADx 1176")))
        u8.on_midi(sx(0x38, 0x52, 1, 1, *T("28~380~-21~Comp Threshold")))
        u8.on_midi(sx(0x38, 0x62, 1, 2, *T("18~550~-24.0 dB~Input|14~330~4:1~Ratio")))
        m = _strip(1)
        assert m["shown"] == 1 and list(m["controls"]) == ["28"]
        assert m["bc"] == {"slot": 2, "controls": {"18": [0.55, "-24.0 dB", "Input"], "14": [0.33, "4:1", "Ratio"]}}
        mixer._on, mixer._told, mixer._wide, sel = True, None, False, mixer._selected
        mixer._selected = lambda: 1
        try:
            mixer._tell_uc1(10.0)
            assert told == []                                       # a moment later: a new track resets the UC1's script
            mixer._tell_uc1(10.5)
            mixer._tell_uc1(11.0)
            assert told == [(0x12, 1), (0x12, 2)]
            u8.on_midi(sx(0x38, 0x62, 1, 127))
            assert _strip(1)["bc"] == {"slot": 127, "controls": {}}
        finally:
            mixer._selected = sel
    finally:
        mixer._uc1 = was
        mixer._on, mixer._told, mixer._wide = keep
