"""
Which build of each Cubase script Cubase is running, against the one this folder installs.

tools/install_scripts.py writes a fingerprint of each installed script into it (SCRIPT_ID); the
script reports it (SysEx 7E) when Cubase loads it and when the bridge says hello. When Cubase
runs another build (it wasn't reloaded after an update, or it runs a copy from before v0.34.0,
which reports nothing), the app asks for Studio > MIDI Remote Manager > Reload Scripts.
"""
import hashlib
import os
import re
import sys
import threading
import time

from core import oops, paths

UNITS = ("UF8", "UF1", "UC1")
PLACEHOLDER = "var SCRIPT_ID = 'dev'"
_ID_RE = re.compile(r"var SCRIPT_ID = '([0-9a-z]+)'")
GRACE = 6.0                     # seconds after a script is first heard before "no ID" counts as old

_lock = threading.Lock()
_heard = {}                     # unit -> when a message from its script first came
_ids = {}                       # unit -> the ID it reported
_expected = {"at": 0.0, "ids": {}, "installed": {}}
_behind = {}                    # unit -> since when the installed script hasn't been this folder's
SETTLE = 8.0


def fingerprint(text):
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:10]


def stamp(text):
    """the script text with its fingerprint written in (install_scripts.py)"""
    if PLACEHOLDER not in text:
        return text
    return text.replace(PLACEHOLDER, "var SCRIPT_ID = '%s'" % fingerprint(text), 1)


def script_id(text):
    m = _ID_RE.search(text or "")
    return m.group(1) if m else None


def expected():
    """unit -> the ID of the script this folder installs now (your key commands included)"""
    now = time.monotonic()
    if now - _expected["at"] < 5.0:
        return _expected["ids"]
    tools = os.path.join(paths.ROOT, "tools")
    if tools not in sys.path:
        sys.path.insert(0, tools)
    ids, inst = {}, {}
    try:
        import install_scripts as I
        for u in UNITS:
            ids[u] = script_id(I._rendered(u))
            try:                                 # only through setup.sh's links: Documents is off limits
                with open(I._live(u), encoding="utf-8") as fh:
                    inst[u] = script_id(fh.read()) or ""
            except OSError:
                inst[u] = None
            if inst[u] is not None and ids[u] and inst[u] != ids[u]:
                _behind.setdefault(u, now)
            else:
                _behind.pop(u, None)
    except Exception:
        oops.note()
    _expected.update(at=now, ids=ids, installed=inst)
    return ids


def _not_installed(u, now):
    """Cubase's copy isn't this folder's yet (a git pull while the bridge runs): reloading can't
    help until it's installed. A few seconds' grace: a saved key command rewrites it anyway."""
    return u in _behind and now - _behind[u] >= SETTLE


def heard(unit):
    """any message from that script"""
    if unit not in _heard:
        with _lock:
            _heard.setdefault(unit, time.monotonic())


def report(unit, text):
    with _lock:
        _heard.setdefault(unit, time.monotonic())
        _ids[unit] = text.strip()


_caught = {}                    # unit -> {"where type": times}


def caught(unit, text):
    f = text.split("~")
    if len(f) == 3 and re.match(r"^[\w.]{1,80}$", f[0]) and re.match(r"^[A-Za-z]{1,20}$", f[1]) and f[2].isdigit():
        with _lock:
            _caught.setdefault(unit, {})["%s %s" % (f[0], f[1])] = int(f[2])


def caught_errors(surfaces, wait=0.6):
    """what the scripts caught so far: asked for now, whatever came back within `wait` seconds"""
    with _lock:
        _caught.clear()
    for s in surfaces:
        try:
            s.ask_errors()
        except Exception:
            oops.note()
    time.sleep(wait)
    with _lock:
        return {u: dict(d) for u, d in _caught.items()}


def status(units=UNITS):
    """unit -> "ok", "old" (Cubase runs another build than the one installed: reload), "install"
    (this folder's script isn't installed yet: Stop and Start first) or "none" (not heard from)"""
    exp = expected()
    now = time.monotonic()
    out = {}
    with _lock:
        for u in units:
            if u not in _heard:
                out[u] = "none"
            elif _not_installed(u, now):
                out[u] = "install"
            elif u in _ids:
                want = _expected["installed"].get(u) or exp.get(u)
                out[u] = "ok" if not want or _ids[u] == want else "old"
            else:
                out[u] = "old" if now - _heard[u] > GRACE else "none"
    return out


def reset():
    """tests"""
    with _lock:
        _heard.clear()
        _ids.clear()
        _behind.clear()
    _expected["at"] = 0.0
