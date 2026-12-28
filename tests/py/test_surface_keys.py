"""Your UF8 / UF1 colours and key commands (settings.json "surfaces", the app's Keys page):
colours swapped on the way to the lamps, shortcuts sent by the bridge, Cubase commands
written into the installed scripts and fired by the keys."""
import copy
import os
import re
import shutil
import subprocess
import tempfile

from harness import BRIDGE
from core import settings
from services import surface_config as SC

ROOT = os.path.dirname(BRIDGE)
MINE = {
    "uf8": {"colours": {"Touch": "red", "Slot: EQ": [200, 100, 0], "Instruments layer": "green", "White": "orange"},
            "keys": {"Touch": {"press": {"cubase": ["Edit", "Cut"]}, "shift": {"keys": "cmd+shift+m"}},
                     "Quick 2": {"shift": {"cubase": ["Edit", "Paste"]}},
                     "Zoom Up": {"press": {"cubase": ["Edit", "Copy"]}},
                     "Foot 1": {"shift": {"cubase": ["Transport", "Stop"]}},
                     "Read": {"press": {"cubase": ["Edit", "Delete"]}}},       # not a command key: ignored
            "banks": [{"name": "Mine", "keys": [{"label": "Bounce", "press": {"cubase": ["Audio", "Bounce"]},
                                                 "shift": {"keys": "cmd+b"}, "colour": "red"},
                                                {"label": "Find", "press": {"keys": "cmd+f"}}]},
                      {"name": "Two", "keys": []}, {"name": "Strip", "kind": "strip", "keys": []},
                      {"keys": []}, {"keys": []}]},
    "uf1": {"colours": {"Play": "blue", "Off": [10, 20, 30], "Mode menu": "cyan"},
            "keys": {"Left": {"press": {"cubase": ["Edit", "Undo"]}},
                     "T 1": {"press": {"cubase": ["Edit", "Copy"]}},
                     "Nav Up": {"press": {"keys": "f5"}, "shift": {"cubase": ["Edit", "Paste"]}}},
            "jog": {"Cursor": {"cw": ["Edit", "Redo"]}}},
}


class Mine:
    """settings with MINE in them, for the length of a test"""
    def __enter__(self):
        self.was = settings.SETTINGS
        s = copy.deepcopy(self.was)
        s["surfaces"] = copy.deepcopy(MINE)
        settings.SETTINGS = s
        return s

    def __exit__(self, *a):
        settings.SETTINGS = self.was


def test_colours_swapped():
    with Mine():
        assert SC.lamp_colour("uf8", 0x5D, (0, 56, 127)) == (127, 0, 0)           # TOUCH's blue: red
        assert SC.lamp_colour("uf8", 0x5B, (0, 56, 127)) == (0, 56, 127)          # TRIM's blue stays
        assert SC.lamp_colour("uf8", 0x4A, (121, 110, 29)) == (100, 50, 0)         # SEND 3 as an EQ slot
        assert SC.lamp_colour("uf8", 0x4A, (60, 127, 70)) == (60, 127, 70)        # ... a compressor stays
        assert SC.lamp_colour("uf8", 0x54, (127, 127, 127)) == (127, 55, 0)       # FLIP's white: orange
        assert SC.own_colour("uf8", "Instruments layer", (55, 90, 127)) == (0, 127, 0)
        assert SC.own_colour("uf8", "DAW Control layer", (85, 115, 127)) == (85, 115, 127)
        assert SC.lamp_colour("uf1", 0x3D, (0, 127, 0), "on") == (0, 40, 127)     # PLAY
        assert SC.lamp_colour("uf1", 0x32, (127, 127, 127), "off") == (5, 10, 15)  # CYCLE when off
        assert SC.lamp_colour("uf1", 0x32, (64, 0, 127), "on") == (64, 0, 127)
        assert SC.own_colour("uf1", "Mode menu", (160, 255, 0)) == (0, 221, 255)   # bridge colours at 0-255
    assert SC.lamp_colour("uf8", 0x5D, (0, 56, 127)) == (0, 56, 127)              # none set: as sent


def test_shortcuts_and_script_block():
    with Mine():
        assert SC.shortcut("uf8", 0x5D, True) == "cmd+shift+m" and SC.shortcut("uf8", 0x5D, False) is None
        assert SC.shortcut("uf1", 0x28, False) == "f5" and SC.shortcut("uf1", 0x28, True) is None
        assert SC.shortcut("uf8", 0x59, False) is None
        k = SC.script_keys("uf8")
        assert k["Touch"] == {"plain": ["cmd", "Edit", "Cut"], "shift": ["keys"]}
        assert k["Quick 2"] == {"plain": ["cmd", "Edit", "Undo"], "shift": ["cmd", "Edit", "Paste"]}
        assert k["Foot 1"] == {"plain": ["builtin"], "shift": ["cmd", "Transport", "Stop"]}
        assert k["Zoom Up"]["shift"] == ["cmd", "Edit", "Copy"]                    # SHIFT not set: as plain
        assert "Read" not in k and "Latch" not in k
        u = SC.script_keys("uf1")
        assert u["T 1"] == {"plain": ["cmd", "Edit", "Copy"], "shift": ["builtin"]}
        assert SC.script_jog() == {"CURSOR": ["Transport", "Nudge Cursor Left", "Edit", "Redo"]}
        built = open(os.path.join(ROOT, "cubase", "Community", "UF1_Bridge", "Community_UF1_Bridge.js")).read()
        r = SC.render("uf1", built)
        assert '"T 1": {"plain": ["cmd", "Edit", "Copy"]' in r and '{"CURSOR": [' in r and r != built
    built = open(os.path.join(ROOT, "cubase", "Community", "UF8_Bridge", "Community_UF8_Bridge.js")).read()
    assert SC.render("uf8", built) == built                                       # nothing set: as built


def _run(unit, case):
    with Mine():
        built = os.path.join(ROOT, "cubase", "Community", "%s_Bridge" % unit, "Community_%s_Bridge.js" % unit)
        d = tempfile.mkdtemp()
        path = os.path.join(d, os.path.basename(built))
        with open(path, "w") as f:
            f.write(SC.render(unit.lower(), open(built).read()))
    r = subprocess.run(["node", os.path.join(ROOT, "tests", "js", "mock.js"), path, case, "-;-"],
                       capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr[-2000:]
    return r.stdout


def test_keys_fire_your_commands():
    if not shutil.which("node"):
        return
    out = _run("UF8", "keycmds")
    assert "Touch: press -> Edit / Cut | shift -> -" in out, out            # SHIFT is your shortcut: the bridge's
    assert "Quick 2: press -> Edit / Undo | shift -> Edit / Paste" in out, out
    assert "Zoom Up: press -> Edit / Copy | shift -> Edit / Copy" in out, out
    assert "Foot 1: press -> - | shift -> Transport / Stop" in out, out     # plain: still play / stop
    assert out.splitlines()[0].count("Devices / Mixer") <= 1, out            # TOUCH's own command not bound (the one is spill's)
    out = _run("UF1", "uf1keycmds")
    assert "Left: press -> Edit / Undo | shift -> Edit / Undo" in out, out
    assert "T Right: press -> - | shift -> -" in out, out                    # not changed: Cubase's binding
    assert "T 1: press -> Edit / Copy | shift -> -" in out, out
    assert "Nav Up: press -> - | shift -> Edit / Paste" in out, out
    assert "Edit / Redo" in out.splitlines()[0], out                          # the jog wheel's Cursor mode


def test_bridge_recolours_and_keeps_shortcuts_from_cubase():
    from harness import build
    from services import keys
    S = build()
    u8, u1 = S["uf8"], S["uf1"]
    sent, fired = [], []
    u8.midi = lambda m: sent.append(("uf8", list(m)))
    u1.midi = lambda m: sent.append(("uf1", list(m)))
    real = keys.send
    keys.send = lambda spec, label="": fired.append(spec)
    try:
        with Mine():
            u8.on_midi([0xF0, 0x7D, 0x55, 0x38, 0x07, 0x5D, 1, 0, 56, 127, 0xF7])   # the script: TOUCH dim blue
            assert u8.gcolour[0x5D] == (127, 0, 0), u8.gcolour[0x5D]
            u1.on_midi([0xF0, 0x7D, 0x55, 0x46, 0x0C, 0x3D, 1, 0, 127, 0, 0xF7])    # PLAY green
            assert u1.lamp_rgb[0x3D] == (0, 80, 255), u1.lamp_rgb[0x3D]
            # TOUCH plain: your Cubase command, so the press goes to the script
            u8.on_uf8_frame(bytes([0x66, 0x22, 0x03, 0x5D, 0, 1]))
            assert ("uf8", [0x91, 0x5D, 127]) in sent and not fired
            u8.on_uf8_frame(bytes([0x66, 0x22, 0x03, 0x5D, 0, 0]))
            # SHIFT (on the UF1) + TOUCH: your shortcut, sent by the bridge; neither press nor release reach Cubase
            u1.on_frame(0x22, [0x36, 0, 1])
            del sent[:]
            u8.on_uf8_frame(bytes([0x66, 0x22, 0x03, 0x5D, 0, 1]))
            u1.on_frame(0x22, [0x36, 0, 0])
            u8.on_uf8_frame(bytes([0x66, 0x22, 0x03, 0x5D, 0, 0]))
            assert fired == ["cmd+shift+m"] and not [m for m in sent if m[0] == "uf8" and m[1][:2] == [0x91, 0x5D]], sent
            # the UF1's NAV ▲: your shortcut f5
            del sent[:]
            u1.on_frame(0x22, [0x28, 0, 1]); u1.on_frame(0x22, [0x28, 0, 0])
            assert fired[-1] == "f5" and not [m for m in sent if m[0] == "uf1" and m[1][:2] == [0x91, 0x28]], sent
    finally:
        keys.send = real
    with Mine():
        pass
    u8.recolour()                                             # your colours gone: as the script sent
    assert u8.gcolour[0x5D] == (0, 56, 127)


def test_soft_key_banks():
    b = SC.banks()                                                     # nothing of yours: the starting banks
    assert [x["name"] for x in b] == ["Edit", "Windows", "Markers", "Channel strip", "Bank 5",
                                      "Views", "Automation", "Snapshots", "Control Room", "Bank 10"], b
    assert all(len(k.get("label", "")) <= SC.BANK_LABEL for x in b for k in x["keys"]) and all(len(x["keys"]) == 8 for x in b)
    assert b[3]["kind"] == "strip" and SC.bank_key(1, 0)["shift"] == ("cmd", "Edit", "Redo")
    assert SC.render("uf8", "var USER_BANKS = {}   // @@USER_BANKS@@") == "var USER_BANKS = {}   // @@USER_BANKS@@"
    built = open(os.path.join(ROOT, "cubase", "Community", "UF8_Bridge", "Community_UF8_Bridge.js")).read()
    assert '"1.0": {"plain": ["Edit", "Undo"], "shift": ["Edit", "Redo"]}' in built       # starting banks built in
    with Mine():
        k = SC.bank_key(1, 0)
        assert k["label"] == "Bounce" and k["rgb"] == (127, 0, 0) and k["shift"] == ("keys", "cmd+b"), k
        assert SC.bank_key(1, 1)["shift"] == ("keys", "cmd+f")                 # SHIFT unset: as the press
        sb = SC.script_banks("uf8")                                             # five of yours (before v0.59), then the starting ones
        assert {k: v for k, v in sb.items() if int(k.split(".")[0]) < 6} == {"1.0": {"plain": ["Audio", "Bounce"]}}
        assert sb["7.7"] == {"plain": ["SSL Bridge", "Back and play"]} and SC.banks()[5]["name"] == "Views"
        assert SC.banks()[2]["kind"] == "strip" and SC.banks()[3]["name"] == "Bank 4"
        line = [l for l in SC.render("uf8", built).splitlines() if "@@USER_BANKS@@" in l][0]
        assert line.startswith('var USER_BANKS = {"1.0": {"plain": ["Audio", "Bounce"]}, "6.0": '), line
    if not shutil.which("node"):
        return
    out = _run("UF8", "softbank")
    assert "bank 1 key 1 -> Audio / Bounce" in out, out
    assert "bank 1 key 1 SHIFT -> Audio / Bounce" in out, out                 # SHIFT is the bridge's shortcut
    assert "bank 7 key 8 -> Transport / Nudge Cursor -5 Seconds | then play: 1" in out, out      # Back and play
    assert "bank 0 key 1 -> instWin" in out, out                              # V-POT: the track's instrument
    assert "strip bank key 1 -> -" in out, out                                # picks a control instead


def test_bridge_soft_key_banks():
    from harness import build
    from services import keys
    u8 = build()["uf8"]
    sent, fired, hw = [], [], []
    u8.midi = lambda m: sent.append(list(m))
    send, send_many = u8.dev.send, u8.dev.send_many
    u8.dev.send = lambda fr: hw.append(bytes(fr))
    u8.dev.send_many = lambda frs: [hw.append(bytes(fr)) for fr in frs]
    real = keys.send
    keys.send = lambda spec, label="": fired.append(spec)

    def press(bid):
        u8.on_uf8_frame(bytes([0x66, 0x22, 0x03, bid, 0, 1]))
        u8.on_uf8_frame(bytes([0x66, 0x22, 0x03, bid, 0, 0]))

    def notes():
        return [m[1] for m in sent if m[:1] == [0x91] and m[2] == 127]
    try:
        with Mine():
            u8.set_layer(1)
            press(0x69)                                                      # SOFT 1 on DAW Control: bank 1
            assert u8.bank == 1 and [0xF0, 0x7D, 0x55, 0x38, 0x19, 0, 1, 0, 0xF7] in sent, sent
            assert any(b"Bounce" in fr for fr in hw), "label not drawn"
            assert 0x69 not in notes()                                       # not to Cubase (no jump to LAYER 2)
            press(0x18)                                                      # its key 1: Cubase's command, in the script
            assert notes()[-1] == 0x18 and not fired
            u8.on_midi([0xF0, 0x7D, 0x55, 0x38, 0x30, 0, 1, 4, 0xF7])       # a plug-in's 4 pages: they win
            assert not u8.bank_keys()
            u8.on_midi([0xF0, 0x7D, 0x55, 0x38, 0x30, 0, 0, 0xF7])          # its window closed: the bank again
            assert u8.bank_keys()
            del sent[:]
            press(0x19)                                                      # key 2: your shortcut, not Cubase's
            assert fired == ["cmd+f"] and 0x19 not in notes(), sent
            press(0x6B)                                                      # SOFT 3: the channel-strip bank (the script's)
            assert u8.bank == 3 and [0xF0, 0x7D, 0x55, 0x38, 0x19, 0, 3, 1, 0xF7] in sent and not u8.bank_keys()
            del sent[:]
            press(0x53)                                                      # PAGE ▶: the channel strip's next page
            assert sent == [[0xF0, 0x7D, 0x55, 0x38, 0x1B, 0, 65, 0xF7]], sent
            SC.SHIFT[0] = True
            press(0x6A)                                                      # SHIFT + SOFT 2: bank 7
            assert u8.bank == 7 and [0xF0, 0x7D, 0x55, 0x38, 0x19, 0, 7, 0, 0xF7] in sent
            press(0x6A)                                                      # again: off
            assert u8.bank == 0
            press(0x69)
            SC.SHIFT[0] = False
            press(0x6A)                                                      # and without SHIFT, bank 2 from bank 6
            assert u8.bank == 2 and not u8.app_bank(11) and u8.app_bank(10)
            press(0x68)                                                      # V-POT: the keys' own job again
            assert u8.bank == 0 and [0xF0, 0x7D, 0x55, 0x38, 0x19, 0, 0, 0, 0xF7] in sent
            del sent[:]
            press(0x18)
            assert notes() == [0x18]
            u8.set_layer(2)                                                  # Instruments: SOFT 1-5 are synth pages
            del sent[:]
            press(0x69)
            assert u8.bank == 0 and notes() == [0x69], sent
    finally:
        SC.SHIFT[0] = False
        keys.send = real
        u8.dev.send, u8.dev.send_many = send, send_many


def test_uf1_user_banks():
    with Mine() as s:
        s["user_keys"] = {"bank1": [{"label": "Bounce", "cubase": ["Audio", "Bounce"], "shift": {"keys": "cmd+b"}},
                                    {"label": "Find", "keys": "cmd+f", "shift": {"cubase": ["Edit", "Find"]}}]}
        assert SC.user_key(0, 0) == (("cmd", "Audio", "Bounce"), ("keys", "cmd+b"))
        assert SC.user_key(0, 1) == (("keys", "cmd+f"), ("cmd", "Edit", "Find"))
        assert SC.user_key(0, 2) == (None, None)
        assert SC.script_banks("uf1") == {"1.0": {"plain": ["Audio", "Bounce"]}, "1.1": {"shift": ["Edit", "Find"]}}
        built = open(os.path.join(ROOT, "cubase", "Community", "UF1_Bridge", "Community_UF1_Bridge.js")).read()
        assert 'var USER_BANKS = {"1.0": {"plain": ["Audio", "Bounce"]}' in SC.render("uf1", built)


def test_uf8_pages_match_the_app():
    """the Plugins page draws the UF8's pages as the UF8 script builds them"""
    import json as _j
    js = open(os.path.join(ROOT, "cubase", "src", "UF8", "145_channel_strip_view.js")).read()
    app = open(os.path.join(ROOT, "bridge", "ui", "web", "mapping.js")).read()
    script = [(m[0], m[1], [int(x) for x in m[2].split(",")])
              for m in re.findall(r"\{ name: '([^']+)', kind: '(\w+)', knobs: \[([\d, ]+)\] \}", js)]
    block = app[app.index("var UF8_PAGES = "):app.index("];", app.index("var UF8_PAGES = ")) + 1]
    page = _j.loads(block[len("var UF8_PAGES = "):].replace("'", '"'))
    assert script and [tuple(p[:2]) + (p[2],) for p in page] == [tuple(s[:2]) + (s[2],) for s in script], (script, page)
