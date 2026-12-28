"""
SHIFT + SOLO and SHIFT + CUT, on every controller and in the app's Mixer:

  SHIFT + SOLO   solo this channel alone (every other solo off); again: that one off too
  SHIFT + CUT    every mute in the project off

The press is held back from Cubase, whose own binding would only toggle the channel. The script is
asked for it in steps (SysEx 16): every solo off, then this channel's on a moment later, once
Cubase has cleared them.
"""
import threading

CLEAR_SOLO, CLEAR_MUTE, SOLO = 0, 1, 2
GAP = 0.12                      # seconds between "all off" and "this one on"
_only = None                    # the channel's name that SHIFT + SOLO put on alone


def shifted(kind, name, lit, send, later=None):
    """kind "solo" or "cut"; name: the channel's; lit: its SOLO is on; send(what): SysEx 16 to the script"""
    global _only
    if kind == "cut":
        send(CLEAR_MUTE)
        return
    send(CLEAR_SOLO)
    if lit and name and name == _only:           # it was alone already: all off
        _only = None
        return
    _only = name
    if later:                                    # (tests)
        later(GAP, lambda: send(SOLO))
        return
    t = threading.Timer(GAP, send, (SOLO,))
    t.daemon = True
    t.start()


def plain():
    """SOLO pressed without SHIFT: no channel is known to be alone any more"""
    global _only
    _only = None
