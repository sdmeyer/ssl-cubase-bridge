"""
Brightness, dimming and sleep for all three surfaces, as in SSL 360 / Rea-Sixty.

Brightness: SSL 360's five steps (dark, dim, half, bright, full), with the
bytes Rea-Sixty settled on for each surface (Brightness.h, MIT). "Dark" is the
dimmest step, not off: only sleep sends 0.

Idle, in two stages (settings.json "lights"):
  dim_minutes    without a hand on any control, every surface drops to
                 "dim_brightness" (default: dark). Still legible: the first touch
                 brightens them again AND does its job.
  sleep_minutes  then every display and lamp goes off (brightness 0). The first
                 press or turn only wakes them and is dropped with its release, so
                 a hand reaching for a dark panel does nothing it cannot see
                 (Rea-Sixty's SurfaceSleep.h). A fader touch wakes and still works.
0 turns a stage off. A running transport counts as activity: a take never goes
dark under your hands (Rea-Sixty does the same).

Sleep is darkness, not silence: the bridge keeps writing every stream, so
waking needs no repaint (the firmware would fall back to its splash screen if
the heartbeat stopped).

Only a hand counts: a key press or release, an encoder turn, a fader touch or a
fader moved under it. Nothing the motors or the firmware send on their own.
"""

import threading
import time

from core import settings
from core.common import log

# dark, dim, half, bright, full: uf8_led, uf8_lcd, uc1_led, uc1_lcd, uc1_status, uf1_lcd
TABLE = [
    (0x05, 0x18, 0x0A, 0x18, 0x08, 0x30),
    (0x0A, 0x30, 0x13, 0x30, 0x0F, 0x50),
    (0x10, 0x50, 0x20, 0x50, 0x19, 0x60),
    (0x13, 0x60, 0x26, 0x60, 0x1E, 0xA0),
    (0x20, 0xA0, 0x40, 0xA0, 0x32, 0xE0),
]
NAMES = ["dark", "dim", "half", "bright", "full"]

AWAKE, DIMMED, ASLEEP = "awake", "dimmed", "asleep"

_lock = threading.Lock()
_last = time.monotonic()          # the last hand on a control
_state = AWAKE
_shown = AWAKE                    # what the surfaces were last told
_held = set()                     # (surface, key) pressed to wake: its release is dropped too
_busy = None                      # callable -> True while something counts as activity (transport)


def set_busy(fn):
    """fn() -> True while the surfaces should stay lit without a hand (the transport runs)"""
    global _busy
    _busy = fn


def hand(surface, key=None, arrives=True, swallow=True):
    """A hand on a control. `arrives`: a press, a turn, a touch down (a release or a fader
    moving under a held finger only keeps the surfaces awake). Returns True when the event
    must be dropped: it woke the surfaces from sleep (and `swallow`), or it is the release
    of a key whose press did that."""
    global _last, _state
    with _lock:
        _last = time.monotonic()
        if not arrives:
            if key is not None and (surface, key) in _held:
                _held.discard((surface, key))
                return True
            return False
        woke = _state == ASLEEP
        if _state != AWAKE:
            _state = AWAKE                         # tick() pushes the brightness
        if key is not None:
            _held.discard((surface, key))
        if woke and swallow:
            if key is not None:
                _held.add((surface, key))
            return True
        return False


def activity():
    """Kept for callers that only want to keep the surfaces awake."""
    hand(None, arrives=False)


def _named(v, default):
    if isinstance(v, str) and v.lower() in NAMES:
        return NAMES.index(v.lower())
    try:
        return max(0, min(4, int(v)))
    except (TypeError, ValueError):
        return default


def level():
    return _named(settings.SETTINGS["lights"].get("brightness", "full"), 4)


def dim_level():
    return min(level(), _named(settings.SETTINGS["lights"].get("dim_brightness", "dark"), 0))


def frames(name, state=None):
    """Brightness frames for one surface ('uf8', 'uc1', 'uf1') in a state."""
    state = state or _shown
    off = state == ASLEEP
    b = TABLE[dim_level() if state == DIMMED else level()]
    if name == "uf8":
        from protocol import uf8_protocol as P
        return [P.led_brightness(0 if off else b[0]), P.lcd_brightness(0 if off else b[1])]
    if name == "uc1":
        from protocol import uc1_protocol as U
        return [U.led_brightness(0 if off else b[2]), U.lcd_brightness(0 if off else b[3]),
                U.status_brightness(0 if off else b[4])]
    if name == "uf1":
        from protocol import uf1_protocol as F
        # The UF1's LED master shares the UF8's scale; 0x47 is a panel master
        # (it also takes the small channel display), full unless asleep.
        return [F.master_brightness(0 if off else 0xFF), F.led_brightness(0 if off else b[0]),
                F.lcd_brightness(0 if off else b[5])]
    return []


def apply(surfaces, name=None):
    for n, s in surfaces.items():
        if (name is None or n == name) and s.dev.ready.is_set():
            # ahead of the queue: a dark panel should light the moment it is touched
            for f in frames(n, _shown):
                (getattr(s.dev, "send_first", None) or s.dev.send)(f)


def tick(surfaces):
    """Supervisor tick (~30 Hz): dim, sleep, or wake."""
    global _last, _state, _shown
    cfg = settings.SETTINGS["lights"]
    dim_m = cfg.get("dim_minutes", 0) or 0
    sleep_m = cfg.get("sleep_minutes", 0) or 0
    now = time.monotonic()
    busy = False
    if _busy:
        try:
            busy = bool(_busy())
        except Exception:
            busy = False
    with _lock:
        if busy:
            _last = now
            _state = AWAKE
        idle = now - _last
        if _state != ASLEEP and sleep_m and idle >= sleep_m * 60:
            _state = ASLEEP
        elif _state == AWAKE and dim_m and idle >= dim_m * 60 and (not sleep_m or dim_m < sleep_m):
            _state = DIMMED
        changed = _state != _shown
        _shown = _state
    if changed:
        log({AWAKE: "surfaces awake", DIMMED: "surfaces dimmed after %g min without a hand" % dim_m,
             ASLEEP: "surfaces asleep after %g min without a hand" % sleep_m}[_shown])
        try:
            from ui import mirror
            mirror.lights(_shown)
        except Exception:
            pass
        apply(surfaces)


def state():
    return _shown


def asleep():
    return _shown == ASLEEP
