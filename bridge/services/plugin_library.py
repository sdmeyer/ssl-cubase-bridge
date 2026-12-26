"""
The plug-ins the bridge knows: every plug-in found in a parameter scan (the UF8's scan,
SHIFT + QUICK 1 in plug-in mode, writes one to scans/), with its controls.

  library/plugins/<cid>.json  the plug-ins that ship with the bridge
  library/scans/*.txt         scans to add to them (tools/build_library.py)
  scans/*.txt                 your own scans, read when the app asks (newer ones win)

A plug-in is known by its VST3 class ID (cid), the same in every project. Each control is
[tag, title, display, unit, switch]: `switch` when it showed On / Off (or similar) in the
scan, a candidate for a soft key.
"""

import json
import os
import re

from core import paths

LIB = os.path.join(paths.ROOT, "library")
LIB_PLUGINS = os.path.join(LIB, "plugins")
USER_SCANS = os.path.join(paths.ROOT, "scans")

# the same as PluginRoles.params(): MIDI helpers some synths list before their real controls
PLACEHOLDER = re.compile(r"^(MIDI CC|MPE_|VST3_|VST_ProgramChange|HardwareDisplayControl|Pitch Bend Chan|"
                         r"Aftertouch Chan|Param \d+$|CC ?\d+( Chan \d+)?$|M\d{3}$|MIDI PC \d+$)")
SWITCH_WORDS = {"on", "off", "enabled", "disabled", "enable", "disable", "yes", "no", "true", "false",
                "active", "inactive", "bypass", "bypassed"}

_OBJ = re.compile(r"^OBJECT depth=(\d+) id=\d+ params=(\d+) \| (.*) \| type=(.*?) unique=([0-9A-Fa-f]{32})-\d+\s*$")
_PAR = re.compile(r"^\s+P \d+ \| tag=(-?\d+) \| (.*)$")
_STEPS = re.compile(r"^steps=(\d+)$")
_DATE = re.compile(r"(\d{4}-\d{2}-\d{2})[ _](\d{2})(\d{2})(\d{2})")


def is_switch(disp, value=None):
    """On / Off in the display, or a number that is the top of a two-position control
    (Roland Cloud shows raw numbers: '1' at process value 1.0)"""
    d = str(disp).strip().lower()
    if d in SWITCH_WORDS:
        return True
    if value is not None and d == "1":
        try:
            return abs(float(value) - 1.0) < 1e-4
        except ValueError:
            return False
    return False


def parse_scan(path):
    """-> [{cid, name, kind ('instrument' | 'insert'), params, scan, taken}]"""
    out, cur = [], None
    taken = ""
    m = _DATE.search(os.path.basename(path))
    if m:
        taken = "%s %s:%s:%s" % m.groups()
    with open(path, encoding="utf-8", errors="replace") as f:
        for ln in f:
            if ln.startswith("OBJECT "):
                cur = None
                o = _OBJ.match(ln.rstrip("\n"))
                if o and int(o.group(2)) > 0:
                    where = o.group(3)
                    parts = where.split(" > ")
                    cur = {"cid": o.group(5).upper(), "name": parts[-1].strip(),
                           "kind": ("instrument" if len(parts) >= 2 and parts[-2].strip() == "Slot"
                                    else "insert" if "Inserts" in parts[:-1] else "other"),
                           "track": parts[0].strip(),
                           "params": [], "scan": os.path.basename(path), "taken": taken}
                    out.append(cur)
                continue
            if cur is None:
                continue
            p = _PAR.match(ln.rstrip("\n"))
            if not p:
                continue
            rest = p.group(2).split(" | ")
            steps = None
            if rest and _STEPS.match(rest[-1].strip()):      # newer scans end with "steps=N" (positions)
                steps = int(_STEPS.match(rest.pop().strip()).group(1))
            if len(rest) < 4:
                continue
            title = " | ".join(rest[:-3]).strip()
            disp, unit, value = rest[-3].strip(), rest[-2].strip(), rest[-1].strip()
            if not title or PLACEHOLDER.match(title):
                continue
            cur["params"].append([int(p.group(1)), title, disp, unit, is_switch(disp, value) or steps == 1])
    return out


def _better(p, b):
    """is scan p a better source than b: the newer one (more controls breaks a tie), unless it
    has lost most of the named controls (Omnisphere's automation slots read "Param 8" ... in some
    instances), when the richer one stays"""
    np_, nb = len(p["params"]), len(b["params"])
    if np_ >= 2 * nb + 20:
        return True
    if nb >= 2 * np_ + 20:
        return False
    return (p["taken"], np_) > (b["taken"], nb)


def _newest(found):
    """one entry per cid: the latest scan (more controls breaks a tie), with every name the
    plug-in went by in any scan ("aliases": Arturia's Mini was "Mini V3" in an older version)"""
    best, names = {}, {}
    for p in found:
        names.setdefault(p["cid"], set()).add(p["name"])
        b = best.get(p["cid"])
        if b is None or _better(p, b):
            best[p["cid"]] = p
    for cid, p in best.items():
        p["aliases"] = sorted(names[cid] - {p["name"]})
    return best


def build(scan_dir, out_dir):
    """add the scans in scan_dir to the library in out_dir (<cid>.json per plug-in) and return
    the whole library. Plug-ins already in out_dir stay; a scan replaces one when it is the better
    source (_better: newer, unless it lost most of the named controls)."""
    lib = {}
    os.makedirs(out_dir, exist_ok=True)
    for n in sorted(os.listdir(out_dir)):
        if n.endswith(".json"):
            try:
                with open(os.path.join(out_dir, n)) as f:
                    p = json.load(f)
                lib[p["cid"]] = p
            except (OSError, ValueError, KeyError):
                pass
    found = []
    if os.path.isdir(scan_dir):
        for n in sorted(os.listdir(scan_dir)):
            if n.endswith(".txt"):
                found += parse_scan(os.path.join(scan_dir, n))
    for cid, p in _newest(found).items():
        if not re.fullmatch(r"[0-9A-F]{32}", cid):
            continue
        p = shareable(p)
        if cid not in lib or _better(p, lib[cid]):
            lib[cid] = p
            with open(os.path.join(out_dir, cid + ".json"), "w") as f:
                json.dump(p, f, separators=(",", ":"))
    return lib


def shareable(p):
    """a library entry without your project in it: no track name, and the scan file (named
    after the track) only as a short fingerprint, enough to tell when it changes"""
    import hashlib
    q = {k: v for k, v in p.items() if k != "track"}
    scan = q.get("scan") or ""
    if scan and not re.fullmatch(r"[0-9a-f]{12}", scan):
        q["scan"] = hashlib.sha1(scan.encode("utf-8")).hexdigest()[:12]
    return q


_cache = {"key": None, "plugins": {}}


def cache_key():
    """changes when the library or your scans do"""
    plugins()
    return _cache["key"]


def plugins():
    """{cid: plug-in} from the library and your own scans (yours win when newer)"""
    key = []
    for d in (LIB_PLUGINS, USER_SCANS):
        try:
            key.append((d, os.path.getmtime(d), len(os.listdir(d))))
        except OSError:
            key.append((d, 0, 0))
    if key == _cache["key"]:
        return _cache["plugins"]
    out = {}
    if os.path.isdir(LIB_PLUGINS):
        for n in os.listdir(LIB_PLUGINS):
            if n.endswith(".json"):
                try:
                    with open(os.path.join(LIB_PLUGINS, n)) as f:
                        p = json.load(f)
                    out[p["cid"]] = p
                except (OSError, ValueError, KeyError):
                    pass
    if os.path.isdir(USER_SCANS):
        found = []
        for n in sorted(os.listdir(USER_SCANS)):
            if n.endswith(".txt"):
                try:
                    found += parse_scan(os.path.join(USER_SCANS, n))
                except OSError:
                    pass
        for cid, p in _newest(found).items():
            if cid not in out or _better(p, out[cid]) or (p["taken"], len(p["params"])) == (out[cid]["taken"], len(out[cid]["params"])):
                out[cid] = p
    _cache["key"], _cache["plugins"] = key, out
    return out


def kind_of(p, kinds=None):
    """instrument / insert / other: what the scan says, unless you moved it (plugin_kinds.json)"""
    from services import plugin_kinds
    k = plugin_kinds.lookup(kinds if kinds is not None else plugin_kinds.load(), p["cid"], p["name"], p.get("vendor"))
    return k if k and p["kind"] in ("instrument", "insert") else p["kind"]


def instruments():
    """{cid: plug-in} of the instruments; "display" is the plug-in's own name (your own name
    for it, if any, is the app's: plugin_names.py)"""
    from services import plugin_kinds
    kinds = plugin_kinds.load()
    ins = {c: p for c, p in plugins().items() if kind_of(p, kinds) == "instrument"}
    for p in ins.values():
        p["display"] = p["name"]
    return ins


def cc_only():
    """{cid: plug-in} of the instruments played from the MIDI CC layer only (plugin_kinds "cc")"""
    from services import plugin_kinds
    kinds = plugin_kinds.load()
    out = {c: p for c, p in plugins().items() if kind_of(p, kinds) == "cc"}
    for p in out.values():
        p["display"] = p["name"]
    return out


def inserts():
    """{cid: plug-in} of the insert effects"""
    from services import plugin_kinds
    kinds = plugin_kinds.load()
    fx = {c: p for c, p in plugins().items() if kind_of(p, kinds) == "insert"}
    for p in fx.values():
        p["display"] = p["name"]
    return fx
