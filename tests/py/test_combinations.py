"""v0.36.0: every combination of controllers, and SHIFT without a UF1."""
import json
import os
import subprocess
import sys
import time

from harness import build, sx
from services import shift, surface_config as SC
from ui import mirror

HERE = os.path.dirname(os.path.abspath(__file__))
SETS = ["uf8", "uf1", "uc1", "uf8,uf1", "uf8,uc1", "uf1,uc1", "uf8,uf1,uc1"]
FINE = 0x6F


def test_all_seven_combinations_work():
    runs = []
    for have in SETS:
        for mode in ("plugged", "only"):
            runs.append((have, mode, subprocess.Popen([sys.executable, os.path.join(HERE, "combo_world.py"), have, mode],
                                                      stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)))
    bad = []
    for have, mode, p in runs:
        o, e = p.communicate(timeout=120)
        try:
            r = json.loads(o.strip().splitlines()[-1])
        except (ValueError, IndexError):
            bad.append("%s (%s): stopped\n%s" % (have, mode, e[-1500:]))
            continue
        names = have.split(",")
        if r["errors"] or r["oops"]:
            bad.append("%s (%s): %s %s" % (have, mode, r["errors"][:8], r["oops"]))
        if sorted(r["online"]) != sorted(names) or r["notes"]:       # no nagging about what isn't there
            bad.append("%s (%s): online %s, notes %s" % (have, mode, r["online"], r["notes"]))
        if any(r["to_cubase"][n] < 10 for n in names) or r["sent"] < 100 or r["shift"]:
            bad.append("%s (%s): keys didn't reach Cubase: %s, SHIFT held by %s" % (have, mode, r["to_cubase"], r["shift"]))
        if mode == "plugged" and not r["clock"]:
            bad.append("%s (%s): no transport clock" % (have, mode))
    assert not bad, "\n".join(bad)


def _key(u, bid, on):
    u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, bid, 0, 1 if on else 0, 0]))


def test_fine_is_shift_without_a_uf1():
    S = build()
    u, u1, c1 = S["uf8"], S["uf1"], S["uc1"]
    old = u.midi, u1.midi, c1.midi
    to8, to1 = [], []
    u.midi, c1.midi, u1.midi = (lambda m: to8.append(list(m))), (lambda m: to1.append(list(m))), (lambda m: None)

    def shifts(to):
        return [m[-2] for m in to if m[0] == 0xF0 and m[4] == 0x13]

    def notes():
        return [m for m in to8 if m[0] == 0x91 and m[1] == FINE] or [m for m in to8 if m[0] & 0xF0 == 0x90 and m[1] == FINE]
    try:
        u.host = True
        u1.dev.ready.clear()                             # no UF1
        u.fine_lamp()
        assert u.gleds[FINE] == 1
        _key(u, FINE, 1)                                 # held, with SEND 1: SHIFT, not FINE
        assert SC.SHIFT[0] and u.gleds[FINE] == 2 and shifts(to8) == [1] and shifts(to1) == [1]
        _key(u, 0x48, 1)
        _key(u, 0x48, 0)
        _key(u, FINE, 0)
        assert not SC.SHIFT[0] and shifts(to8) == [1, 0] and shifts(to1) == [1, 0] and not notes()
        to8.clear()
        _key(u, FINE, 1)                                 # a tap: FINE, for what you mapped to it
        _key(u, FINE, 0)
        assert [m[2] for m in notes()] == [127, 0] and shifts(to8) == [1, 0]
        to8.clear()
        _key(u, FINE, 1)                                 # held a while on its own: nothing
        shift._since -= 1
        _key(u, FINE, 0)
        assert not notes()
        to8.clear()
        _key(u, FINE, 1)                                 # a UC1 knob turned meanwhile: SHIFT was used
        c1.on_event("k", 2, 1)
        _key(u, FINE, 0)
        assert not notes()
        u1.dev.ready.set()                               # with a UF1: as it always was
        u.fine_lamp()
        to8.clear()
        _key(u, FINE, 1)
        _key(u, FINE, 0)
        assert u.gleds[FINE] == 0 and [m[2] for m in notes()] == [127, 0] and not shifts(to8) and not SC.SHIFT[0]
    finally:
        u1.dev.ready.set()
        shift.hold(False, shift.holder(), S)
        u.midi, u1.midi, c1.midi = old


def test_shift_is_let_go_when_its_controller_goes():
    S = build()
    u, u1 = S["uf8"], S["uf1"]
    try:
        u1.on_frame(0x22, bytes([0x36, 0, 1]))
        assert SC.SHIFT[0] and shift.holder() == "uf1"
        shift.hold(False, "uf8", S)                      # only the one holding it lets go
        assert SC.SHIFT[0]
        u1.dev.ready.clear()                             # unplugged: the release never comes
        shift.check(S)
        assert not SC.SHIFT[0] and not u1.shift and shift.holder() is None
        _key(u, FINE, 1)
        u1.dev.ready.set()                               # a UF1 plugged in while FINE is held
        _key(u, FINE, 0)
        assert not SC.SHIFT[0]
        _key(u, FINE, 0)
    finally:
        u1.dev.ready.set()


def test_transport_shows_without_a_uf1():
    S = build()
    u1 = S["uf1"]
    try:
        u1.dev.ready.clear()
        u1.on_midi(sx(0x46, 0x08, *[ord(c) for c in " 17. 3. 2. 45"]))
        u1.lamps[0x3D] = 2
        u1.clock_last -= 5                               # stopped: the exact time
        u1.tick()
        t = mirror.STATE["transport"]
        assert t["clock"].strip() == "17.3.2.045" and t["lit"] == ["PLAY"], t
        u1.lamps[0x3D] = 1
        u1.tick()
        assert t["lit"] == []
    finally:
        u1.dev.ready.set()


def test_a_saved_setting_reaches_every_controller():
    """each asks for itself: before, whichever asked first was the only one told"""
    from core import settings
    a, b = settings.GEN[0], settings.GEN[0]
    settings.GEN[0] += 1                                 # settings.json was read in again
    (ca, a), (cb, b) = settings.changed_since(a), settings.changed_since(b)
    assert ca and cb
    assert not settings.changed_since(a)[0] and not settings.changed_since(b)[0]
    S = build()
    got = []
    olds = {n: S[n].recolour for n in ("uf8", "uf1")}
    try:
        for n in olds:
            S[n].recolour = lambda _n=n: got.append(_n)
            S[n].settings_seen = -1
        S["uf8"].imap_check = S["uf1"].settings_check = time.monotonic() - 10
        S["uf8"].tick()
        S["uf1"].tick()
        assert sorted(got) == ["uf1", "uf8"], got
    finally:
        for n, f in olds.items():
            S[n].recolour = f
