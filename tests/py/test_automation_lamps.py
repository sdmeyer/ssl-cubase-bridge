from harness import build
from core import settings
from ui import mirror
from unittest.mock import patch


def test_automation_lamps():
    u = build()["uf8"]
    names = ("Trim", "Latch", "Touch")
    keys = {name: {"press": {"cubase": ["Automation", "Automation Mode - " + mode]}}
            for name, mode in zip(names, ("Trim", "Auto-Latch", "Touch"))}
    screen = mirror._uf8_new()
    frames = []

    def paint(frame):
        frames.append(frame)
        mirror._uf8_out(screen, frame)

    with patch.dict(settings.SETTINGS, surfaces={"uf8": {"keys": keys}}), \
            patch.object(u.dev, "send", paint), patch.object(u, "midi"), \
            patch.object(u, "automation_mode", None), patch.object(u, "automation_trim", False), \
            patch.dict(u.gleds), patch.dict(u.gcolour), patch.dict(u.gsrc):
        for bid in range(91, 94):
            u.on_midi([240, 125, 85, 56, 7, bid, 1, 0, 56, 127, 247])
        dim = screen["keys"]["TOUCH"]
        for bid, expected in [(93, [1, 1, 2]), (92, [1, 2, 1]), (91, [2, 2, 1]), (91, [1, 2, 1])]:
            frames.clear()
            for value in (1, 0):
                u.on_uf8_frame(bytes([255, 34, 3, bid, 0, value, 0]))
            assert [u.gleds[i] for i in range(91, 94)] == expected
            assert [f[6] & 15 for f in frames if f[1] == 56] == [15 if x == 2 else 1 for x in expected]
            assert (screen["keys"]["TOUCH"][2] > dim[2]) == (bid == 93)


def test_a_key_with_its_own_job_keeps_its_colour_on_screen():
    """TRIM as it comes (no automation mode on it): its dim lamp is drawn in its colour, not as something that's off"""
    u = build()["uf8"]
    screen = mirror._uf8_new()
    with patch.dict(settings.SETTINGS, surfaces={}), patch.object(u.dev, "send", lambda f: mirror._uf8_out(screen, f)), \
            patch.object(u, "midi"), patch.dict(u.gleds), patch.dict(u.gcolour), patch.dict(u.gsrc):
        u.on_midi([240, 125, 85, 56, 7, 91, 1, 0, 56, 127, 247])
        assert screen["keys"]["TRIM"][2] == 255, screen["keys"]["TRIM"]
