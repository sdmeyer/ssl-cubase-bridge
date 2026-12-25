"""The UF1's MODE menu: EQ, USER 1, USER 2, USER 3 (keys 1-4); each USER mode has its own five
banks of four keys, sent to Cubase as notes set * 20 + bank * 4 + key; the mode is told to the
script again when the menu closes (so its EQ keys come back)."""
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
        _key(u, 0x22, True); _key(u, 0x22, False)             # 5-8: next bank
        assert u.banks == [0, 1, 0]
        midi.clear()
        _key(u, 0x1A, True)                                   # key 2 in USER 2, bank 2
        assert midi[0] == [0x94, 1 * 20 + 1 * 4 + 1, 127]
        assert u.user_label(0) == "U2 BANK 2"                 # the bank flashes up first
        u.bank_flash = 0.0
        assert u.user_label(1) == (u.ukeys[1][1][1]["label"] or "U2 2.2")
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
    try:
        users = [[[{} for _ in range(4)] for _ in range(5)] for _ in range(3)]
        users[2][4][3] = {"label": "Render", "press": {"cubase": ["File", "Export Audio Mixdown"]}}
        users[0][0][0] = {"label": "Save", "press": {"cubase": ["File", "Save"]}}
        d = SC.save_softkeys(users=users)
        assert d["users"][2][4][3]["label"] == "Render" and d["users"][0][0][0]["label"] == "Save"
        assert settings.user_keys(2)[4][3]["cubase"] == ["File", "Export Audio Mixdown"]
        b = SC.script_banks("uf1")
        assert b["1.0"]["plain"] == ["File", "Save"] and b["3.5.3"]["plain"] == ["File", "Export Audio Mixdown"]
    finally:
        if was is None:
            settings.SETTINGS.pop("user_keys", None)
        else:
            settings.SETTINGS["user_keys"] = was
        if file_was is not None:                         # the file as it was, too
            with open(path, "w") as f:
                f.write(file_was)
