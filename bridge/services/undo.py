"""
Undo and Redo for the app's mapping pages (Key Mapping, Plugins, Instruments, MIDI CC).

Each change a page saves is one step: what it changed in the files below, value by value, before
and after. Undo puts back only those values, so what you taught with learn mode or changed on
another page meanwhile stays. A value that has been changed elsewhere since is left as it is (the
step is then dropped, and the page says so). Every page has its own steps, up to STEPS of them,
for as long as the app is open.
"""
import json
import os
import threading
from contextlib import contextmanager

from core import paths

FILES = {                       # file -> how it is written
    "settings.json": {"indent": 2},
    "maps.json": {"indent": 1, "sort_keys": True},
    "instrument_maps.json": {"indent": 1},
    "plugin_names.json": {"indent": 1, "sort_keys": True},
    "plugin_kinds.json": {"indent": 1, "sort_keys": True},
    "plugin_links.json": {"indent": 1, "sort_keys": True},
}
SECTIONS = ("keys", "plugins", "instruments", "midicc")
STEPS = 30
GONE = object()                 # no such value
_lock = threading.RLock()
_done = {s: [] for s in SECTIONS}
_undone = {s: [] for s in SECTIONS}


class Changed(ValueError):
    """the value isn't what this step left there"""


def _read(name):
    try:
        with open(os.path.join(paths.ROOT, name), encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def _diff(a, b, at=()):
    """[(path, before, after)] of the values that differ"""
    out = []
    for k in list(a) + [k for k in b if k not in a]:
        x, y = a.get(k, GONE), b.get(k, GONE)
        if x is y or x == y:
            continue
        if isinstance(x, dict) and isinstance(y, dict):
            out += _diff(x, y, at + (k,))
        else:
            out.append((at + (k,), x, y))
    return out


def _at(d, path):
    for k in path:
        if not isinstance(d, dict) or k not in d:
            return GONE
        d = d[k]
    return d


def _put(d, path, v):
    for k in path[:-1]:
        if not isinstance(d.get(k), dict):
            d[k] = {}
        d = d[k]
    if v is GONE:
        d.pop(path[-1], None)
    else:
        d[path[-1]] = json.loads(json.dumps(v))


@contextmanager
def step(section):
    """what is saved inside this is one step of that page (any other section: nothing is kept)"""
    if section not in SECTIONS:
        yield
        return
    with _lock:
        before = {n: _read(n) for n in FILES}
        yield
        made = [(n, p, x, y) for n in FILES for p, x, y in _diff(before[n], _read(n))]
        if made:
            _done[section].append(made)
            del _done[section][:-STEPS]
            _undone[section].clear()


def state(section):
    with _lock:                 # (a save still being noted down: after it)
        return {"undo": len(_done.get(section, ())), "redo": len(_undone.get(section, ()))}


def move(section, redo=False):
    """take back the page's last step, or put it back again: the plug-ins it was about ([class IDs])"""
    if section not in SECTIONS:
        raise ValueError("unknown page")
    with _lock:
        src, dst = (_undone, _done) if redo else (_done, _undone)
        if not src[section]:
            return []
        made = src[section].pop()
        files = {n: _read(n) for n in {m[0] for m in made}}
        for n, p, x, y in made:
            now, left = _at(files[n], p), (x if redo else y)
            if (now is GONE) != (left is GONE) or now is not GONE and now != left:
                raise Changed("That was changed somewhere else since, so it stays as it is.")
        for n, p, x, y in made:
            _put(files[n], p, y if redo else x)
        for n, d in files.items():
            paths.write_json(os.path.join(paths.ROOT, n), d, **FILES[n])
        dst[section].append(made)
        return sorted({p[0] for n, p, x, y in made if n != "settings.json" and len(p[0]) == 32})
