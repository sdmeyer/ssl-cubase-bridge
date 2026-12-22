"""
What each instrument plug-in puts on the UF8 on LAYER 2: for each of the five pages (picked
with SOFT 1-5), the parameter on each fader, V-Pot and channel soft key.

  library/instrument_defaults.json   the starting maps (tools/build_library.py)
  plugin_auto.json                   starting maps worked out since, for scans made after the
                                     build (services/plugin_auto.py)
  instrument_maps.json               yours, made in the app (Instruments); an instrument
                                     here replaces its default whole

A map:
  {"name": "Serum 2", "faders_qc": false,
   "pages": [{"name": "Filter", "faders": [8], "vpots": [8], "keys": [8]} x 5]}
each control {"tag": <parameter tag>, "title": <its name in the plug-in>, "label": <on the UF8>}
or null. "faders_qc": the faders hold the track's Quick Controls instead (ROMplers).

The UF8 script asks for an instrument's map when LAYER 2 shows it (SysEx 28 <cid>); the
bridge answers with 28 begin, 29 per control, 2A end, or 2B when it has none (the script
then works the pages out itself, as before). When a map changes, 2C <cid> tells the script.
"""

import json
import os
import re
import threading

from core import paths
from core.common import log

PAGE_NAMES = ["Filter", "Osc", "Env", "Mod", "Voice"]
KINDS = ["faders", "vpots", "keys"]
LABEL_MAX = {"faders": 8, "vpots": 10, "keys": 8}
DEFAULTS_PATH = os.path.join(paths.ROOT, "library", "instrument_defaults.json")
USER_PATH = os.path.join(paths.ROOT, "instrument_maps.json")

_lock = threading.Lock()
_state = {"defaults": None, "auto_mtime": None, "user": None, "user_mtime": None}
AUTO_PATH = os.path.join(paths.ROOT, "plugin_auto.json")


def _mtime(path):
    try:
        return os.path.getmtime(path)
    except OSError:
        return None

_ABBR = [(r"\boscillator\b", "Osc"), (r"\bfilter\b", "Flt"), (r"\benvelope\b", "Env"), (r"\bresonance\b", "Reso"),
         (r"\bfrequency\b", "Freq"), (r"\bcut ?off\b", "Cutoff"), (r"\battack\b", "Atk"), (r"\bdecay\b", "Dec"),
         (r"\bsustain\b", "Sus"), (r"\brelease\b", "Rel"), (r"\bamount\b", "Amt"), (r"\bvelocity\b", "Vel"),
         (r"\bkeyboard\b", "Kbd"), (r"\bwaveform\b", "Wave"), (r"\bfeedback\b", "Fdbk"), (r"\blevel\b", "Lvl"),
         (r"\bvolume\b", "Vol"), (r"\bmodulation\b", "Mod"), (r"\bportamento\b", "Porta"), (r"\bunison(o)?\b", "Uni"), (r"\baftertouch\b", "Aft"), (r"\bdestination\b", "Dst"),
         (r"\bdest\b", "Dst"), (r"\bbalance\b", "Bal"), (r"\btrack(ing)?\b", "Trk"), (r"\bpitch\b", "Pit"),
         (r"\bcurve\b", "Crv"), (r"\bnoise\b", "Noise"), (r"\btoggle\b", ""), (r"\bmodwheel\b", "MW"),
         (r"\bdepth\b", "Dpth"), (r"\bdetune\b", "Detun"), (r"\bposition\b", "Pos"), (r"\bsemitones?\b", "Semi"),
         (r"\bintensity\b", "Int"), (r"\bmaster\b", "Mstr"), (r"\bsync(hroni[sz]ed)?\b", "Sync"),
         (r"\b(enabled?|on/off|switch|power)\b", "On"), (r"\bpulse ?width\b", "PW"), (r"\bdelay\b", "Dly"),
         (r"\breverb\b", "Rvb"), (r"\bchorus\b", "Chor"), (r"\bensemble\b", "Ens")]


def label_for(title, n=8):
    """a parameter's name, short enough for the UF8 ('Filter 2 Resonance' -> 'Flt2 Reso',
    'Aftertouch Dest 1 Amount' -> 'AftDst1Amt')"""
    t = re.sub(r"[_\-<>/()\[\]:.,]+", " ", str(title)).strip()
    t = re.sub(r"\s+", " ", t)
    if len(t) <= n:
        return t
    for pat, rep in _ABBR:
        t = re.sub(pat, rep, t, flags=re.I)
    t = re.sub(r"\s+", " ", t).strip()
    t = re.sub(r"([A-Za-z]) (\d)", r"\1\2", t)            # 'Flt 2' -> 'Flt2'
    if len(t) <= n:
        return t
    words = [w[:1].upper() + w[1:] if w[:1].isalpha() else w for w in t.split(" ")]
    t = "".join(words)                                   # CamelCase: 'AftDest1Amt'
    while len(t) > n:
        # shorten the longest letter run that is longer than 3, from its end
        runs = [(m.end() - m.start(), m.start(), m.end()) for m in re.finditer(r"[A-Za-z][a-z]+", t)]
        runs = [r for r in runs if r[0] > 3]
        if not runs:
            break
        ln, a, b = max(runs)
        t = t[:b - 1] + t[b:]
    return t[:n].strip()


def _read(path):
    try:
        with open(path) as f:
            return json.load(f)
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as e:
        log("instruments: can't read %s (%s)" % (path, e))
        return {}


def defaults():
    with _lock:
        am = _mtime(AUTO_PATH)
        if _state["defaults"] is None or am != _state["auto_mtime"]:
            d = {}
            if am:                                    # worked out since the build: only the gaps
                d.update({str(k).upper(): v for k, v in (_read(AUTO_PATH).get("instruments") or {}).items()})
            d.update(_read(DEFAULTS_PATH))
            _state["auto_mtime"] = am
            from services import baseline            # your maps built into this version
            d.update({str(k).upper(): v for k, v in baseline.load("instrument_maps.json").items()})
            _state["defaults"] = d
        return _state["defaults"]


def user():
    with _lock:
        try:
            m = os.path.getmtime(USER_PATH)
        except OSError:
            m = None
        if _state["user"] is None or m != _state["user_mtime"]:
            _state["user"] = _read(USER_PATH) if m else {}
            _state["user_mtime"] = m
        return _state["user"]


def get(cid):
    """the map in use for an instrument: yours, else the default, else None"""
    cid = str(cid).upper()
    return user().get(cid) or defaults().get(cid)


def is_edited(cid):
    return str(cid).upper() in user()


def clean(m):
    """a map as the app sent it, checked and trimmed"""
    out = {"name": str(m.get("name") or "")[:64], "faders_qc": bool(m.get("faders_qc")), "pages": []}
    pages = m.get("pages") or []
    for i in range(5):
        pg = pages[i] if i < len(pages) and isinstance(pages[i], dict) else {}
        o = {"name": str(pg.get("name") or PAGE_NAMES[i])[:12]}
        for k in KINDS:
            row = pg.get(k) or []
            cells = []
            for j in range(8):
                e = row[j] if j < len(row) else None
                if isinstance(e, dict) and isinstance(e.get("tag"), int):
                    title = str(e.get("title") or "")[:64]
                    lab = str(e.get("label") or "").strip() or label_for(title, LABEL_MAX[k])
                    cells.append({"tag": e["tag"], "title": title, "label": lab[:LABEL_MAX[k]]})
                else:
                    cells.append(None)
            o[k] = cells
        out["pages"].append(o)
    return out


def _write(u):
    tmp = USER_PATH + ".tmp"
    with open(tmp, "w") as f:
        json.dump(u, f, indent=1)
    os.replace(tmp, USER_PATH)


def save(cid, m):
    cid = str(cid).upper()
    u = dict(user())
    u[cid] = clean(m)
    _write(u)
    return u[cid]


def reset(cid):
    cid = str(cid).upper()
    u = dict(user())
    if u.pop(cid, None) is not None:
        _write(u)


# ------------------------------------------------------------------ the bridge side

DEV_UF8 = 0x38


def _sx(cmd, b5, data):
    return [0xF0, 0x7D, 0x55, DEV_UF8, cmd, b5 & 0x7F] + [c & 0x7F for c in data] + [0xF7]


def _ascii(t):
    return [ord(c) if 32 <= ord(c) < 127 or c == "\t" else 63 for c in str(t)]


def messages(cid):
    """the SysEx answering the UF8 script's 28 <cid>"""
    m = get(cid)
    if not m:
        return [_sx(0x2B, 0, _ascii(cid))]
    out = [_sx(0x28, 1 if m.get("faders_qc") else 0, _ascii(cid))]
    n = 0
    for p, pg in enumerate(m.get("pages") or []):
        out.append(_sx(0x2D, p, _ascii(pg.get("name") or PAGE_NAMES[p])))
        for k, kind in enumerate(KINDS):
            for i, e in enumerate(pg.get(kind) or []):
                if e:
                    out.append(_sx(0x29, p, [k, i] + _ascii("%d\t%s\t%s" % (e["tag"], e.get("label") or "", e.get("title") or ""))))
                    n += 1
    out.append(_sx(0x2A, 0, _ascii(cid)))
    return out


class Watcher:
    """notices maps changing (the app saved one, or worked out a new scan's): which instruments"""

    @staticmethod
    def _now():
        u = dict(defaults())
        u.update(user())
        return u

    def __init__(self):
        self.seen = json.dumps(self._now(), sort_keys=True)
        self.snapshot = self._now()

    def changed(self):
        u = self._now()
        now = json.dumps(u, sort_keys=True)
        if now == self.seen:
            return []
        old = self.snapshot
        cids = [c for c in set(old) | set(u) if old.get(c) != u.get(c)]
        self.seen, self.snapshot = now, dict(u)
        return cids


def changed_message(cid):
    return _sx(0x2C, 0, _ascii(cid))
