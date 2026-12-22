"""
Learned plug-in maps: maps.json next to the README. Each plug-in is keyed by
its VST3 class ID, so a map follows the plug-in into every project and survives
renames and slot moves (as in Rea-Sixty's FX Learn).

  { "<class id>": { "name": "...", "uc1": { "<knob>": [tag, "title"] },
                                   "uf8": { "<pot>":  [tag, "title"] },
                                   "eq":  { "<band>.<field>": [tag, "title"] } } }

uc1: knobs by number ("0" LPF ... "29"), keys as "b<id>" ("b10" EQ In), and "kind": [0, "cs" |
"bc" | "none"] to say which UC1 section the plug-in belongs to (default: worked out).
eq (the UF1's EQ graph): "use": [0, "custom" | "none"], then per band n = 1..8 "n.freq",
"n.gain", "n.q", "n.on", "n.type" (parameters) and "n.shape": [0, "bell" | "lshelf" |
"hshelf" | "hp" | "lp"]. Learned on the controllers (QUICK 1) or set in the app (Plugins).

MIDI (text fields separated by TAB; UF8 messages carry a 0 strip byte after cmd):
  script -> bridge  40 <cid> <name> <uc1|uf8> <control> <tag> <title>   learn (tag -1 = forget)
                    42 <cid>                                            forget the whole plug-in
                    46                                                  send me the maps
  bridge -> script  43 (begin)  41 <cid> <surface> <control> <tag> <title> ...  44 (end)
"""

import json
import os
import threading

from core import paths
from core.common import log

PATH = os.path.join(paths.ROOT, "maps.json")
_lock = threading.RLock()
_maps = {}


def _load():
    global _maps
    try:
        with open(PATH) as f:
            _maps = json.load(f)
    except FileNotFoundError:
        _maps = {}
    except (OSError, ValueError) as e:
        log("maps: %s unreadable (%s); starting empty" % (PATH, e))
        _maps = {}
    from services import baseline                   # plug-in maps built into this version
    for cid, e in baseline.load("maps.json").items():
        _maps.setdefault(cid, e)


def _save():
    tmp = PATH + ".tmp"
    with open(tmp, "w") as f:
        json.dump(_maps, f, indent=1, sort_keys=True)
    os.replace(tmp, PATH)
    try:
        _mtime[0] = os.path.getmtime(PATH)      # our own save: nothing to re-send
    except (OSError, NameError):
        pass


_load()
_mtime = [os.path.getmtime(PATH) if os.path.exists(PATH) else 0.0]


def reload_if_changed(surfaces):
    """maps.json saved by the app (Plugins): read it again and send it to the scripts"""
    try:
        m = os.path.getmtime(PATH)
    except OSError:
        m = 0.0
    if m == _mtime[0]:
        return False
    _mtime[0] = m
    with _lock:
        _load()
    log("maps: %s changed, sending it to Cubase" % PATH)
    broadcast(surfaces)
    return True


# ---- for the app (Plugins page): one plug-in's entry, read and written whole

def get(cid):
    with _lock:
        _load()
        return json.loads(json.dumps(_maps.get(cid) or {}))


def put(cid, entry):
    """replace a plug-in's uc1 and eq maps (its uf8 ones stay); empty -> removed"""
    with _lock:
        _load()
        e = _maps.get(cid) or {}
        e["name"] = entry.get("name") or e.get("name", "")
        for surface in ("uc1", "eq"):
            d = {}
            for control, v in (entry.get(surface) or {}).items():
                if isinstance(v, (list, tuple)) and len(v) >= 2 and isinstance(v[0], int):
                    d[str(control)] = [v[0], str(v[1])[:64]]
            if d:
                e[surface] = d
            else:
                e.pop(surface, None)
        if any(e.get(s) for s in ("uc1", "uf8", "eq")):
            _maps[cid] = e
        else:
            _maps.pop(cid, None)
        _save()
        return json.loads(json.dumps(_maps.get(cid) or {}))


def handle(cmd, text, surfaces):
    """A learn message from a script. Returns True if the maps changed."""
    f = text.split("\t")
    with _lock:
        if cmd == 0x40 and len(f) >= 6:
            cid, name, surface, control, tag, title = f[:6]
            if surface not in ("uc1", "uf8", "eq"):
                return False
            e = _maps.setdefault(cid, {"name": name})
            e["name"] = name or e.get("name", "")
            if int(tag) < 0:
                e.get(surface, {}).pop(control, None)
                log("maps: %s %s %s back to automatic" % (e["name"], surface, control))
            else:
                e.setdefault(surface, {})[control] = [int(tag), title]
                log("maps: %s %s %s = %s" % (e["name"], surface, control, title))
            if not e.get("uc1") and not e.get("uf8") and not e.get("eq"):
                _maps.pop(cid, None)
        elif cmd == 0x42 and f and f[0]:
            if _maps.pop(f[0], None) is None:
                return False
            log("maps: %s back to automatic" % f[0])
        elif cmd == 0x46:
            broadcast(surfaces)
            return False
        else:
            return False
        try:
            _save()
        except OSError as e:
            log("maps: could not save %s: %s" % (PATH, e))
    broadcast(surfaces)
    return True


def _sx(dev_byte, cmd, text, strip):
    body = [c if 32 <= c < 127 or c == 9 else 63 for c in text.encode("utf-8", "replace")]
    return [0xF0, 0x7D, 0x55, dev_byte, cmd] + ([0] if strip else []) + body + [0xF7]


def broadcast(surfaces):
    with _lock:
        lines = []
        for cid, e in sorted(_maps.items()):
            for surface in ("uc1", "uf8", "eq"):
                for control, (tag, title) in sorted(e.get(surface, {}).items()):
                    lines.append("%s\t%s\t%s\t%d\t%s" % (cid, surface, control, tag, title[:60]))
    for name, dev_byte, strip in (("uf8", 0x38, True), ("uc1", 0x43, False), ("uf1", 0x46, False)):
        s = surfaces.get(name)
        if not s:
            continue
        s.midi(_sx(dev_byte, 0x43, "", strip))
        for ln in lines:
            s.midi(_sx(dev_byte, 0x41, ln, strip))
        s.midi(_sx(dev_byte, 0x44, "", strip))
