"""
User settings: settings.json next to the README, created with the defaults
below the first time the bridge runs. Edit it, then restart the bridge
(user_keys are re-read within a couple of seconds of saving, no restart).
"""

import copy
import json
import os

from core import paths
from core.common import log

PATH = os.path.join(paths.ROOT, "settings.json")

DEFAULTS = {
    "orchestral": {
        "_help": "UF8 LAYER 3: the faders send these MIDI CCs on the 'SSL CC' MIDI port. "
                 "In Cubase, record-enable the instrument track; CC goes into the MIDI part. "
                 "Each fader is [CC number, name]. controls.<profile> gives the V-Pots and the "
                 "soft keys above the screens their own CCs ({\"vpots\": [[cc, name] x 8], "
                 "\"keys\": [...]}); a V-Pot without one fine-tunes the fader below it. "
                 "Easiest to edit in the app: Instruments > MIDI CC layer.",
        "port": "SSL CC",
        "channel": 1,
        "profile": "Spitfire",
        "profiles": {
            "Spitfire": [[1, "Dynamics"], [11, "Expression"], [21, "Vibrato"], [17, "Release"],
                         [18, "Tightness"], [19, "Reverb"], [16, "Speed"], [7, "Volume"]],
            "General": [[1, "Mod"], [11, "Expression"], [2, "Breath"], [21, "Vibrato"],
                        [3, "CC3"], [4, "CC4"], [5, "CC5"], [7, "Volume"]]
        },
        # V-Pots: the mic / mix levels at the CCs Spitfire's own player gives them (BBC SO, Abbey Road
        # One and Two, Originals ...: Close 24, Tree 25, Outriggers 26, Ambient 27; BBC SO Pro also
        # Mix 1 22, Mix 2 23; Variation 20; global pan 10). Used while a profile's V-Pots have never
        # been set (see orchestral_controls)
        "controls": {
            "Spitfire": {"vpots": [[24, "Close"], [25, "Tree"], [26, "Outrig"], [27, "Ambient"],
                                   [22, "Mix 1"], [23, "Mix 2"], [20, "Variation"], [10, "Pan"]],
                         "keys": [[None, ""]] * 8}
        }
    },
    "lights": {
        "_help": "brightness: dark, dim, half, bright or full (SSL 360's five steps). "
                 "dim_minutes: after this long without a hand on any control the surfaces drop "
                 "to dim_brightness; the next touch brightens them and does its job. "
                 "sleep_minutes: then they go dark; the press or turn that wakes them does "
                 "nothing else (a fader touch still works). 0 = never. A running transport "
                 "keeps them lit.",
        "brightness": "full",
        "dim_minutes": 5,
        "dim_brightness": "dark",
        "sleep_minutes": 30
    },
    "fader_touch_selects": {
        "_help": "Touching a UF8 fader selects its track (SSL 360's 'Fader touch-sense "
                 "selects channel'). Not in REC mode.",
        "enabled": False
    },
    "timeline_scroll": {
        "_help": "Zoom pad / UF1 NAV cross with the centre key unlit: left / right scroll "
                 "the window under the mouse (the project timeline). Lines per press.",
        "lines": 4
    },
    "encoder_focus": {
        "_help": "UF8 FOCUS key: the CHANNEL encoder scrolls whatever is under the mouse, "
                 "like a mouse wheel (macOS asks once for Accessibility permission). "
                 "'lines' = scroll lines per encoder click.",
        "lines": 1
    },
    "user_keys": {
        "_help": "UF1 USER mode (hold MODE, press key 4): the four keys above the screen are "
                 "user keys, five banks of four; the 5-8 key steps through the banks (SHIFT + 5-8 "
                 "back). Each key is {\"label\": ..., \"colour\": ..., \"keys\": ...}. keys = a "
                 "shortcut or a sequence for the app in front, e.g. \"cmd+s\" or \"cmd+k, wait "
                 "200, enter\" (modifiers cmd shift alt ctrl; f1-f20, num0-num9, enter, ...). "
                 "Every key also appears in Cubase's MIDI Remote Mapping Assistant (UF1 Bridge, "
                 "the 5 x 4 block of User keys), where you can give it any Cubase command, macro "
                 "or Logical Editor preset; it can do both. colour: white red orange yellow "
                 "green cyan blue purple magenta pink, or [r, g, b] 0-255. Saved changes apply "
                 "within a couple of seconds.",
        "bank1": [{}, {}, {}, {}],
        "bank2": [{}, {}, {}, {}],
        "bank3": [{}, {}, {}, {}],
        "bank4": [{}, {}, {}, {}],
        "bank5": [{}, {}, {}, {}]
    }
}

COLOURS = {"white": (255, 255, 255), "red": (255, 0, 0), "orange": (255, 110, 0),
           "yellow": (255, 210, 0), "green": (0, 255, 0), "cyan": (0, 220, 255),
           "blue": (0, 80, 255), "purple": (150, 0, 255), "magenta": (255, 0, 200),
           "pink": (255, 120, 170)}


def _merge(base, user):
    for k, v in user.items():
        if isinstance(v, dict) and isinstance(base.get(k), dict):
            _merge(base[k], v)
        else:
            base[k] = v
    return base


def load():
    cfg = copy.deepcopy(DEFAULTS)
    if not os.path.exists(PATH):
        try:
            with open(PATH, "w") as f:
                json.dump(DEFAULTS, f, indent=2)
            log("settings: wrote defaults to %s" % PATH)
        except OSError as e:
            log("settings: could not write %s: %s" % (PATH, e))
        return cfg
    try:
        with open(PATH) as f:
            user = json.load(f)
    except (OSError, ValueError) as e:
        log("settings: %s is not valid JSON (%s); using defaults" % (PATH, e))
        return cfg
    missing = [k for k in DEFAULTS if k not in user]
    cfg = _merge(cfg, user)
    if missing:                                  # a new version's sections: add them, keep the rest
        try:
            with open(PATH, "w") as f:
                json.dump(cfg, f, indent=2)
            log("settings: added %s to %s" % (", ".join(missing), PATH))
        except OSError:
            pass
    return cfg


SETTINGS = load()
_mtime = [os.path.getmtime(PATH) if os.path.exists(PATH) else 0.0]


def reload_if_changed():
    """re-read settings.json if it was saved since; True when it was"""
    global SETTINGS
    try:
        m = os.path.getmtime(PATH)
    except OSError:
        return False
    if m == _mtime[0]:
        return False
    _mtime[0] = m
    SETTINGS = load()
    log("settings: re-read %s" % PATH)
    return True


def colour(v, default=(255, 255, 255)):
    if isinstance(v, (list, tuple)) and len(v) == 3:
        try:
            return tuple(max(0, min(255, int(c))) for c in v)
        except (TypeError, ValueError):
            return default
    return COLOURS.get(str(v or "").strip().lower(), default)


def user_keys():
    """[bank 0-4][key 0-3] -> {"label", "rgb", "keys"} (label "" = not set)"""
    uk = SETTINGS.get("user_keys") or {}
    out = []
    for b in range(5):
        row = uk.get("bank%d" % (b + 1)) or []
        keys = []
        for k in range(4):
            e = row[k] if k < len(row) and isinstance(row[k], dict) else {}
            keys.append({"label": str(e.get("label") or "")[:13],
                         "rgb": colour(e.get("colour")),
                         "keys": e.get("keys") or ""})
        out.append(keys)
    return out


def _empty(row):
    return not any(isinstance(e, (list, tuple)) and e and isinstance(e[0], int) for e in (row or []))


def controls_for(o, profile):
    """a profile's V-Pots and keys; one never set (no "set" mark, all empty) takes the built-in ones
    of the profile of that name, so a new default reaches settings saved before it"""
    c = dict((o.get("controls") or {}).get(profile) or {})
    d = (DEFAULTS["orchestral"]["controls"] or {}).get(profile) or {}
    if not c.get("set"):
        for kind in ("vpots", "keys"):
            if _empty(c.get(kind)) and not _empty(d.get(kind)):
                c[kind] = [list(e) for e in d[kind]]
    return c


def orchestral_controls():
    """LAYER 3 V-Pots and soft keys of the profile in use: ([(cc|None, name)] x 8, same for keys).
    orchestral.controls.<profile> = {"vpots": [[cc, name], ...], "keys": [[cc, name], ...]};
    a V-Pot without one fine-tunes the fader below it, a key without one does nothing."""
    o = SETTINGS["orchestral"]
    c = controls_for(o, o.get("profile"))
    out = []
    for kind in ("vpots", "keys"):
        row = c.get(kind) or []
        lst = []
        for i in range(8):
            e = row[i] if i < len(row) and isinstance(row[i], (list, tuple)) and len(row[i]) >= 2 else [None, ""]
            cc = e[0] if isinstance(e[0], int) and 0 <= e[0] < 128 else None
            lst.append((cc, str(e[1])))
        out.append(lst)
    return out[0], out[1]


def orchestral_faders():
    o = SETTINGS["orchestral"]
    prof = o["profiles"].get(o["profile"]) or DEFAULTS["orchestral"]["profiles"]["Spitfire"]
    out = []
    for i in range(8):
        cc, name = (prof[i] if i < len(prof) else [None, ""])
        out.append((cc if isinstance(cc, int) and 0 <= cc < 128 else None, str(name)))
    return out
