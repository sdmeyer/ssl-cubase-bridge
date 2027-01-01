"""A UF8 key that shows something in the app (services/views.py): the window on a page, and the Mixer's parts"""
from harness import build
from core import settings
from services import surface_config as SC
from services import views
from ui import mirror


def _press(u, bid, on=1):
    u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, bid, 0, on, 0]))


def _with(fn):
    """run fn(uf8, asked, sent) with the app's window faked and everything done at once"""
    u = build()["uf8"]
    asked, sent = [], []
    keep = views._ask_app, views._background, u.midi, settings.SETTINGS
    views._ask_app = lambda go, toggle: asked.append((go, toggle)) or ("mixer" if go == "app" else go)
    views._background = lambda f, *a: f(*a)
    u.midi = sent.append
    SC._cache.clear()                  # (kept by the settings' id, which a new dict can have again)
    settings.SETTINGS = {**keep[3], "surfaces": {}, "layers": {}}
    SC.SHIFT[0] = False
    u.set_layer(1)
    try:
        fn(u, asked, sent)
    finally:
        views._ask_app, views._background, u.midi, settings.SETTINGS = keep
        SC.SHIFT[0] = False
        views.closed()
        views.open_.clear()


def test_trim_opens_the_app_on_the_mixer_and_shift_trim_is_cubases():
    def run(u, asked, sent):
        _press(u, 0x5B)
        _press(u, 0x5B, 0)
        assert asked == [("mixer", True)] and not sent, (asked, sent)
        assert views.is_open("go:mixer") and u.gleds[0x5B] == 2
        SC.SHIFT[0] = True
        _press(u, 0x5B)
        _press(u, 0x5B, 0)
        assert asked == [("mixer", True)] and [m[1] for m in sent] == [0x5B, 0x5B], (asked, sent)
        views.closed()
        assert u.gleds[0x5B] == 1
    _with(run)


def test_shift_layer_opens_a_page():
    def run(u, asked, sent):
        SC.SHIFT[0] = True
        for bid in (0x40, 0x41, 0x42):
            _press(u, bid)
            SC.SHIFT[0] = False                # (let go of before the key: still nothing for the script)
            _press(u, bid, 0)
            SC.SHIFT[0] = True
        assert [a[0] for a in asked] == ["mixer", "bridge", "controllers"] and u.layer == 1 and not sent, (asked, sent)
        settings.SETTINGS["layers"] = {"pages": ["daw", "nonsense", "midicc"]}
        assert settings.layer_pages() == ("daw", "bridge", "midicc")
    _with(run)


def test_a_soft_key_opens_a_part_of_the_mixer():
    def run(u, asked, sent):
        keys = [{"label": "EQ", "press": {"view": "eq"}, "shift": {"view": "lay2"}}] + [{}] * 7
        settings.SETTINGS["surfaces"] = {"uf8": {"banks": [{"name": "View", "keys": keys}] + SC.DEFAULT_BANKS[1:]}}
        assert SC.bank_key(1, 0)["press"] == ("view", "eq") and "1.0" not in SC.script_banks("uf8")
        u.set_bank(1)
        del sent[:]
        _press(u, 0x18)
        _press(u, 0x18, 0)
        cmd = mirror.STATE["view_cmd"]
        assert (cmd["what"], cmd["on"]) == ("eq", True) and asked == [("mixer", False)] and not sent, (cmd, asked, sent)
        views.heard(["eq"])                    # the page says it is open: the next press closes it
        _press(u, 0x18)
        _press(u, 0x18, 0)
        assert (mirror.STATE["view_cmd"]["on"], len(asked)) == (False, 1)
        u.set_bank(0)
    _with(run)


def test_views_are_the_uf8s():
    def run(u, asked, sent):
        SC.settings.put_section, keep = (lambda sec, key, value: settings.SETTINGS.setdefault(sec, {}).__setitem__(key, value)), SC.settings.put_section
        try:
            SC.save("uf8", keys={"Quick 2": {"press": {"view": "go:daw"}}, "Quick 3": {"press": {"view": "no such thing"}}})
            SC.save("uf1", keys={"360": {"press": {"view": "eq"}}})
        finally:
            SC.settings.put_section = keep
        assert SC.view_key(0x44, False) == "go:daw" and SC.view_key(0x45, False) is None
        assert not settings.SETTINGS["surfaces"].get("uf1") and SC.script_keys("uf8")["Quick 2"]["plain"] == ["keys"]
    _with(run)


def test_quick_keys_have_colors_of_their_own():
    def run(u, asked, sent):
        ids = [r["id"] for r in SC.ROLES["uf8"]]
        assert all(n in ids and n not in next(r for r in SC.ROLES["uf8"] if r["id"] == "White")["keys"] for n in SC.OWN_WHITE)
    _with(run)


def test_a_quick_key_follows_white_until_it_has_its_own():
    def run(u, asked, sent):
        white = tuple(next(r for r in SC.ROLES["uf8"] if r["id"] == "Quick 1")["rgb"])
        settings.SETTINGS = {**settings.SETTINGS, "surfaces": {"uf8": {"colours": {"White": [255, 0, 0]}}}}
        SC._cache.clear()
        quick = next(i for n, i, _, _ in SC.UF8_KEYS if n == "Quick 1")
        assert SC.lamp_colour("uf8", quick, white) == (127, 0, 0)
        settings.SETTINGS = {**settings.SETTINGS, "surfaces": {"uf8": {"colours": {"White": [255, 0, 0], "Quick 1": [0, 0, 255]}}}}
        SC._cache.clear()
        assert SC.lamp_colour("uf8", quick, white) == (0, 0, 127)
    _with(run)
