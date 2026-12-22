"""Idle: dim, then sleep; the press that wakes from sleep does nothing else (v0.13.0)."""
import time
from harness import build
from core import settings
from services import lights


def _run(t, S):
    end = time.time() + t
    while time.time() < end:
        lights.tick(S)
        time.sleep(0.02)


def test_dim_sleep_wake():
    S = build()
    u = S["uf8"]
    sent = []
    u.midi = sent.append
    old = dict(settings.SETTINGS["lights"])
    try:
        settings.SETTINGS["lights"].update(dim_minutes=0.005, sleep_minutes=0.015)
        lights.hand(None, arrives=False)
        _run(0.5, S)
        assert lights.state() == "dimmed"
        _run(0.6, S)
        assert lights.state() == "asleep"
        u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, 0x20, 0x00, 0x01, 0]))   # SOLO press + release
        u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, 0x20, 0x00, 0x00, 0]))
        _run(0.05, S)
        assert not sent and lights.state() == "awake", "the waking press went through"
        _run(0.4, S)
        assert lights.state() == "dimmed"
        u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, 0x20, 0x00, 0x01, 0]))
        assert sent, "a press on a dimmed panel was dropped"
        u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, 0x20, 0x00, 0x00, 0]))
    finally:
        settings.SETTINGS["lights"].clear()
        settings.SETTINGS["lights"].update(old)
        lights.hand(None)
        _run(0.05, S)
