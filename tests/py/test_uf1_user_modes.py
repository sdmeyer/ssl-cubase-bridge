"""The UF1's MODE menu: EQ, USER 1, USER 2, USER 3 (keys 1-4). Each USER mode has eight V-Pots
(two pages of four, 5-8 flips the page), sent to Cubase as CC 16 + set * 8 + n on channel 5 and
named on the screen from what the script reports (SysEx 1C / 1D), and four keys, notes set * 20 +
key; the mode is told to the script again when the menu closes (so its EQ keys come back)."""
from harness import build, sx
from core import settings
from services import surface_config as SC


def _key(u, b, down):
    u.on_frame(0x22, bytes([b, 0, 1 if down else 0]))


def _pick(u, i):
    _key(u, 0x20, True)
    u.mode_down -= 1
    u.tick()
    _key(u, 0x19 + i, True)
    _key(u, 0x19 + i, False)
    _key(u, 0x20, False)


def test_user_modes_and_notes():
    S = build()
    u = S["uf1"]
    midi, was = [], u.midi
    u.midi = lambda m: midi.append(list(m))
    try:
        _pick(u, 2)                                           # key 3: USER 2
        assert u.mode == 3 and u.user and u.uset == 1
        modes = [m[5] for m in midi if m[4:5] == [0x15]]
        assert modes[-2:] == [3, 3]                           # told when picked, and again when the menu closed
        midi.clear()
        _key(u, 0x1A, True)                                   # key 2 in USER 2
        assert midi[0] == [0x94, 1 * 20 + 1, 127]
        assert u.user_label(1) == (u.ukeys[1][1]["label"] or "USER 2.2")
        midi.clear()
        u.on_frame(0x24, bytes([2, 0x03]))                    # V-Pot 2 turned 3 steps right
        assert midi == [[0xB4, 16 + 8 + 1, 3]]
        _key(u, 0x22, True); _key(u, 0x22, False)             # 5-8: V-Pots 5-8
        assert u.pages == [0, 1, 0] and u.user_label(0) == "V-POTS 5-8"
        midi.clear()
        u.on_frame(0x24, bytes([1, 0x3F]))                    # V-Pot 1 one step left: slot 8 + 4
        assert midi == [[0xB4, 16 + 12, 65]]
        shown = []
        u.dev.send = lambda f: shown.append(bytes(f))
        u.on_midi([0xF0, 0x7D, 0x55, 0x46, 0x1C, 12] + list(b"Cutoff") + [9] + list(b"440 Hz") + [0xF7])
        assert u.vpot_shown(0)[:2] == ("Cutoff", "440 Hz") and shown
        assert u.vpot_shown(1)[:2] == ("V-Pot 6", "-")        # nothing mapped there
        u.on_midi([0xF0, 0x7D, 0x55, 0x46, 0x1D, 12, 64, 0, 0xF7])
        assert abs(u.vpot_shown(0)[2] - 64 / 127.0) < 1e-6 and not u.vpot_shown(0)[3]
        u.on_midi([0xF0, 0x7D, 0x55, 0x46, 0x09, 0] + list(b"Gain") + [0xF7])
        assert u.vpot_shown(0)[0] == "Cutoff"                 # the Quick Controls wait outside USER mode
        _pick(u, 0)                                           # back to EQ
        assert u.mode == 1 and not u.user
    finally:
        u.midi = was


def test_user_sets_saved_apart():
    import copy
    import os
    from core import paths
    path = os.path.join(paths.ROOT, "settings.json")
    file_was = open(path).read() if os.path.exists(path) else None
    was = copy.deepcopy(settings.SETTINGS.get("user_keys"))
    vwas = copy.deepcopy(settings.SETTINGS.get("user_vpots"))
    try:
        users = [[[{} for _ in range(4)] for _ in range(5)] for _ in range(3)]
        users[2][0][3] = {"label": "Render", "press": {"cubase": ["File", "Export Audio Mixdown"]}}
        users[0][0][0] = {"label": "Save", "press": {"cubase": ["File", "Save"]}}
        vp = [[{} for _ in range(8)] for _ in range(3)]
        vp[1][5] = {"label": "Verb Mix"}
        d = SC.save_softkeys(users=users, vpots=vp)
        assert d["users"][2][0][3]["label"] == "Render" and d["users"][0][0][0]["label"] == "Save"
        assert d["vpots"][1][5]["label"] == "Verb Mix" and settings.user_vpots(1)[5]["label"] == "Verb Mix"
        assert settings.user_keys(2)[0][3]["cubase"] == ["File", "Export Audio Mixdown"]
        b = SC.script_banks("uf1")
        assert b["1.0"]["plain"] == ["File", "Save"] and b["3.1.3"]["plain"] == ["File", "Export Audio Mixdown"]
    finally:
        if was is None:
            settings.SETTINGS.pop("user_keys", None)
        else:
            settings.SETTINGS["user_keys"] = was
        if vwas is None:
            settings.SETTINGS.pop("user_vpots", None)
        else:
            settings.SETTINGS["user_vpots"] = vwas
        if file_was is not None:                         # the file as it was, too
            with open(path, "w") as f:
                f.write(file_was)
