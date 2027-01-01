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
from core import paths as _paths

PATH = os.path.join(paths.ROOT, "settings.json")

# settings.json's layout version. When a release changes the layout, raise this and add a step
# to MIGRATIONS (old version -> the function that brings a file up to the next one); load()
# keeps a copy of the file as it was (settings.json.v<old>.bak) before writing the new one.
SCHEMA = 1


def _v0_to_v1(user):
    return user                                  # v0.34.0: the version number itself, nothing moves


MIGRATIONS = {0: _v0_to_v1}

DEFAULTS = {
    "version": SCHEMA,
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
        "_help": "UF1 USER 1-3 (hold MODE, press key 2, 3 or 4): the four keys above the screen are "
                 "user keys, five banks of four in each (USER 1: bank1-bank5, USER 2: user2_bank1-5, "
                 "USER 3: user3_bank1-5); the 5-8 key steps through the banks (SHIFT + 5-8 "
                 "back). Each key is {\"label\": ..., \"colour\": ..., \"keys\": ...}, or \"cubase\": "
                 "[category, command] for a Cubase command, and \"shift\": {\"keys\" or \"cubase\"} for "
                 "SHIFT + the key (the app's DAW Control > Soft keys edits them). keys = a "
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
    },
    "layers": {
        "_help": "What the UF8's LAYER 1, 2 and 3 keys hold, in that order: each of daw "
                 "(DAW Control: the mixer, plug-ins, your soft-key banks), instruments (the "
                 "selected instrument's pages) and midicc (MIDI CC faders) once. Easiest on "
                 "the app's Controllers page.",
        "keys": ["daw", "instruments", "midicc"]
    },
    "surfaces": {
        "_help": "Your UF8 and UF1 key colours and commands; easiest in the app (Keys). "
                 "colours: {\"<colour>\": colour} where <colour> is one the Keys page lists "
                 "(\"Touch\", \"Slot: EQ\", \"Play\", \"White\"...); a colour is a name (white red "
                 "orange yellow green cyan blue purple magenta pink) or [r, g, b] 0-255; applied "
                 "within a couple of seconds. keys: {\"<key>\": {\"press\": command, \"shift\": "
                 "command}} for the keys that fire a command (UF8: Touch, Latch, Trim, Quick 2, "
                 "Quick 3, Foot 1, Foot 2, Zoom Up/Down/Left/Right; UF1: Left, Right, T Left, "
                 "T Right, T 1, T 2, Nav Up/Down/Left/Right); a command is {\"cubase\": "
                 "[\"Category\", \"Command\"]} (as in Cubase's Key Commands), {\"keys\": "
                 "\"cmd+shift+s\"} (a shortcut, works at once) or {\"builtin\": true}. A Cubase "
                 "command needs the scripts reinstalled (Start in the app, or ./setup.sh) and "
                 "reloaded in Cubase (Studio > MIDI Remote Manager > Reload Scripts). uf1 jog: "
                 "{\"Cursor\": {\"ccw\": [cat, name], \"cw\": [cat, name]}} for the jog wheel "
                 "modes Cursor, Markers, Events, Zoom.",
        "uf8": {},
        "uf1": {}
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


class Broken(ValueError):
    """settings.json can't be read as it is: nothing is saved over it"""


def read_raw(path=None):
    """settings.json as it is on disk; {} when there is none; Broken when it isn't valid"""
    try:
        with open(path or PATH, encoding="utf-8") as f:
            raw = json.load(f)
    except FileNotFoundError:
        return {}
    except ValueError as e:
        where = " (line %d)" % e.lineno if getattr(e, "lineno", None) else ""
        raise Broken("settings.json has a mistake in it%s, so nothing was saved over it. Correct it, or "
                     "move the file away to start fresh, then try again." % where)
    except OSError as e:
        raise Broken("settings.json can't be read (%s), so nothing was saved." % type(e).__name__)
    if not isinstance(raw, dict):
        raise Broken("settings.json isn't a settings file any more, so nothing was saved over it.")
    return raw


def problem(path=None):
    """what's wrong with settings.json, or None"""
    try:
        read_raw(path)
        return None
    except Broken as e:
        return str(e)


def load():
    cfg = copy.deepcopy(DEFAULTS)
    if not os.path.exists(PATH):
        try:
            _paths.write_json(PATH, DEFAULTS, indent=2)
            log("settings: wrote defaults to %s" % PATH)
        except OSError as e:
            log("settings: could not write %s: %s" % (PATH, e))
        return cfg
    try:
        user = read_raw()
    except Broken as e:
        log("settings: using the built-in settings. %s" % e)
        return cfg
    user, migrated = migrate(user)
    missing = [k for k in DEFAULTS if k not in user]
    cfg = _merge(cfg, user)
    if missing or migrated:                      # a new version's sections: add them, keep the rest
        try:
            _paths.write_json(PATH, cfg, indent=2)
            log("settings: added %s to %s" % (", ".join(missing), PATH))
        except OSError:
            pass
    return cfg


def migrate(user):
    """bring a settings dict up to SCHEMA; (dict, True if it changed). A file from a newer
    version (a higher number) is left alone."""
    v = user.get("version", 0) if isinstance(user.get("version", 0), int) else 0
    if v >= SCHEMA:
        return user, False
    try:
        import shutil
        bak = "%s.v%d.bak" % (PATH, v)
        if os.path.exists(PATH) and not os.path.exists(bak):
            shutil.copyfile(PATH, bak)
            log("settings: kept the old file as %s" % os.path.basename(bak))
    except OSError:
        pass
    while v < SCHEMA:
        user = MIGRATIONS[v](user)
        v += 1
    user["version"] = SCHEMA
    log("settings: upgraded to layout %d" % SCHEMA)
    return user, True


SETTINGS = load()
_mtime = [os.path.getmtime(PATH) if os.path.exists(PATH) else 0.0]


GEN = [0]                       # goes up with every change read in


def changed_since(seen):
    """for a controller that keeps `seen` = the GEN it last showed: (True, new GEN) when settings
    changed since. Each keeps its own, so a save reaches all of them (one shared "did it change?"
    told only whoever asked first, v0.36.0)."""
    reload_if_changed()
    return GEN[0] != seen, GEN[0]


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
    bad = problem()
    if bad:                                      # half-edited: keep what's in use
        log("settings: keeping the ones in use. %s" % bad)
        return False
    SETTINGS = load()
    GEN[0] += 1
    log("settings: re-read %s" % PATH)
    return True


def reread():
    """settings.json was just written by us: read it now, even within the same mtime tick"""
    _mtime[0] = -1.0
    return reload_if_changed()


def colour(v, default=(255, 255, 255)):
    if isinstance(v, (list, tuple)) and len(v) == 3:
        try:
            return tuple(max(0, min(255, int(c))) for c in v)
        except (TypeError, ValueError):
            return default
    return COLOURS.get(str(v or "").strip().lower(), default)


def user_bank_key(u, b):
    """the settings key of USER u+1's bank b+1: USER 1 keeps "bank1"-"bank5" (as before USER 2-3
    came), USER 2 and 3 are "user2_bank1" ..."""
    return "bank%d" % (b + 1) if u == 0 else "user%d_bank%d" % (u + 1, b + 1)


def user_keys(u=0):
    """USER u+1 (u 0-2): [bank 0-4][key 0-3] -> {"label", "rgb", "keys" (your shortcut), "cubase"
    ([category, name] or None), "shift" ({"keys"} / {"cubase"} / {}: SHIFT + the key; unset = as
    the press)}"""
    uk = SETTINGS.get("user_keys") or {}
    out = []
    for b in range(5):
        row = uk.get(user_bank_key(u, b)) or []
        keys = []
        for k in range(4):
            e = row[k] if k < len(row) and isinstance(row[k], dict) else {}
            cub = e.get("cubase")
            cub = list(cub) if isinstance(cub, (list, tuple)) and len(cub) == 2 and all(
                isinstance(x, str) and x.strip() for x in cub) else None
            sh = e.get("shift") if isinstance(e.get("shift"), dict) else {}
            keys.append({"label": str(e.get("label") or "")[:13],
                         "rgb": colour(e.get("colour")),
                         "keys": "" if cub else (e.get("keys") or ""),   # a Cubase command wins
                         "cubase": cub, "shift": sh})
        out.append(keys)
    return out


def user_vpots(u=0):
    """USER u+1 (u 0-2): its eight V-Pots (two pages of four) -> [{"label"}]: your name for
    each, shown in place of the name of what you mapped to it in Cubase ("" = Cubase's)"""
    row = ((SETTINGS.get("user_vpots") or {}).get("user%d" % (u + 1))) or []
    return [{"label": str((row[i] or {}).get("label") or "")[:13] if i < len(row) and isinstance(row[i], dict) else ""}
            for i in range(8)]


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


def put_section(section, key, value):
    """settings.json[section][key] = value, written at once (the rest of the file as it is);
    returns the new SETTINGS"""
    raw = read_raw() or copy.deepcopy(DEFAULTS)  # (Broken: refused, the file stays as it is)
    sec = raw.get(section)
    if not isinstance(sec, dict):
        sec = raw[section] = copy.deepcopy(DEFAULTS.get(section) or {})
    sec[key] = value
    _paths.write_json(PATH, raw, indent=2)
    reread()
    return SETTINGS


LAYER_FUNCS = ("daw", "instruments", "midicc")
PAGES = ("mixer", "daw", "bridge", "instruments", "midicc", "controllers")      # the app's pages (services/views.py)


def layer_pages():
    """the page that SHIFT + LAYER 1, 2 and 3 open"""
    was = ("mixer", "bridge", "controllers")
    k = (SETTINGS.get("layers") or {}).get("pages")
    return tuple(x if x in PAGES else was[n] for n, x in enumerate(k)) if isinstance(k, list) and len(k) == 3 else was


def layers():
    """(function of LAYER 1, of LAYER 2, of LAYER 3) as 1 DAW Control, 2 Instruments, 3 MIDI CC;
    each function once (anything else: the built-in order)"""
    k = (SETTINGS.get("layers") or {}).get("keys")
    if isinstance(k, list) and sorted(str(x) for x in k) == sorted(LAYER_FUNCS):
        return tuple(LAYER_FUNCS.index(x) + 1 for x in k)
    return (1, 2, 3)
