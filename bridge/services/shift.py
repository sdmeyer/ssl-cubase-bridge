"""
SHIFT, wherever it is held.

The UF1 has a SHIFT key; it shifts the UF8's and the UC1's keys too. Without a UF1 connected, the
UF8's FINE key is SHIFT while it is held (a short tap of it on its own stays FINE, for whatever
you mapped to it in Cubase). Whoever holds it, the UF8 and UC1 scripts are told (SysEx 13) and
surface_config.SHIFT is set, which the shortcuts and soft-key banks go by.

If the controller that holds it goes away (unplugged, switched off), SHIFT is let go: its key's
release will never come.
"""
import time

from services import surface_config as SC

TAP = 0.4                       # seconds: FINE let go sooner, with nothing else touched, is a tap
_by = None                      # the surface that holds it: "uf1", "uf8" or None
_since = 0.0
_used = False                   # another control was used while it was held


def connected(peers, name):
    s = peers.get(name)
    return bool(s and s.dev.ready.is_set())


def holder():
    return _by


def hold(on, who, peers):
    global _by, _since, _used
    if not on and _by != who:
        return                  # not theirs to let go
    _by, _since, _used = (who if on else None), time.monotonic(), False
    SC.SHIFT[0] = bool(on)
    for name in ("uf8", "uc1"):
        s = peers.get(name)
        if s:
            s.shift_held(bool(on))


def use():
    """another control was pressed or turned: a FINE held now isn't a tap"""
    global _used
    _used = True


def was_tap():
    return not _used and time.monotonic() - _since < TAP


def check(peers):
    """let go when the controller holding it has gone"""
    if _by and not connected(peers, _by):
        who = _by
        s = peers.get(who)
        if who == "uf1" and s:
            s.shift = False
        hold(False, who, peers)
