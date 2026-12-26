"""v0.35.0: a slow controller catches up (core/outqueue.py), and caught errors are counted."""
import queue
import time

from harness import build, sx
from core import oops
from core.outqueue import OutQueue
from protocol import uf8_protocol as P
from services import scriptcheck
from surfaces.uf8_device import UF8Device


def _drain(q):
    out = []
    try:
        while True:
            out.append(q.get(0))
    except queue.Empty:
        return out


def test_newer_values_take_the_old_ones_place():
    q = OutQueue(UF8Device.latest_key.__get__(object.__new__(UF8Device)))
    a = [P.fader_position(0, n, 0) for n in range(3)]
    other = P.fader_position(1, 9, 0)
    led = P.led_brightness(5)
    for f in (a[0], led, other, a[1], led, a[2]):
        q.put(f)
    assert _drain(q) == [a[2], led, other, led] and q.replaced == 2
    q.put(a[0])                                      # gone out: a newer one queues afresh
    assert _drain(q) == [a[0]]


def test_order_is_kept_where_it_matters():
    q = OutQueue(UF8Device.latest_key.__get__(object.__new__(UF8Device)))
    on, off = P.motor_enable(0, True), P.motor_enable(0, False)
    seq = [on, P.fader_position(0, 1, 0), off, on, P.fader_position(0, 2, 0)]
    for f in seq:
        q.put(f)
    assert _drain(q) == seq                          # never a position from the other side of on / off
    seq = [P.strip_text_lower(0, "a"), P.value_line(0, "b"), P.strip_text_lower(0, "c")]
    for f in seq:
        q.put(f)
    assert _drain(q) == seq                          # two lines in one place: the last one wins
    seq = [P.vpot_readout_bar([1] * 8), P.vpot_mode([1] * 8), P.vpot_readout_bar([2] * 8)]
    for f in seq:
        q.put(f)
    assert _drain(q) == seq


def test_a_slow_uf8_does_not_fall_behind():
    u = build()["uf8"]
    time.sleep(0.5)
    good = u.dev.dev
    sent = []

    class Slow:
        def write(self, ep, frame, timeout):
            sent.append(bytes(frame))
            time.sleep(0.02)                         # 50 a second; about 700 a second come in
            return len(frame)
    u.dev.dev = Slow()
    try:
        for k in range(45):
            for s in range(8):
                u.on_midi([0xE0 | s, k, k + 40])
                u.on_midi(sx(0x38, 0x04, s, *[ord(c) for c in "-%d.0" % k]))
            time.sleep(1 / 30)
        assert u.dev.q.qsize() < 60, u.dev.q.qsize()
    finally:
        u.dev.dev = good
    end = time.time() + 3
    while u.dev.q.qsize() and time.time() < end:
        time.sleep(0.02)
    assert u.dev.q.qsize() == 0


def test_caught_errors_are_counted_without_their_text():
    oops.clear()
    for _ in range(3):
        try:
            raise KeyError("Bass DI")
        except Exception:
            oops.note()
    c = oops.counts()
    assert list(c.values()) == [3] and "KeyError" in list(c)[0] and "Bass" not in list(c)[0]
    oops.clear()
    S = build()
    old = S["uf8"].midi
    S["uf8"].midi = lambda m: S["uf8"].on_sysex(sx(0x38, 0x7D, 0, *[ord(x) for x in "mixer_feed.mixRead~TypeError~12"]))
    try:
        assert scriptcheck.caught_errors([S["uf8"]], wait=0) == {"UF8": {"mixer_feed.mixRead TypeError": 12}}
        S["uf8"].midi = lambda m: S["uf8"].on_sysex(sx(0x38, 0x7D, 0, *[ord(x) for x in "Bass DI~Oops~1"]))
        assert scriptcheck.caught_errors([S["uf8"]], wait=0) == {}
    finally:
        S["uf8"].midi = old
