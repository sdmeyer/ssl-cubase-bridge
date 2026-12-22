"""
Your say on whether a plug-in is an instrument or an effect (the app's "Move to Instruments /
Plugins"): plugin_kinds.json next to the README. Keys are VST3 class IDs, or "name:<name>"
for installed plug-ins whose bundle doesn't give one. Values: "instrument" or "insert".

A scan says it for scanned plug-ins (an instrument slot or an insert slot) and a VST3 bundle's
moduleinfo.json for most others; this is for the ones that come out wrong, and for bundles
that say nothing.
"""

import json
import os
import re

from core import paths

PATH = os.path.join(paths.ROOT, "plugin_kinds.json")
KINDS = ("instrument", "insert", "cc")      # cc: an instrument played from the MIDI CC layer only


def name_key(name):
    return "name:" + re.sub(r"[^a-z0-9]", "", str(name).lower())


def _user():
    try:
        with open(PATH) as f:
            d = json.load(f)
        return {str(k): v for k, v in d.items() if v in KINDS or v == "auto"}
    except (OSError, ValueError):
        return {}


def load():
    """the kinds built into this version (library/baseline), then yours on top"""
    from services import baseline
    d = {str(k): v for k, v in baseline.load("plugin_kinds.json").items() if v in KINDS}
    for k, v in _user().items():
        if v == "auto":
            d.pop(k, None)                                # "as its bundle says", over a built-in one
        else:
            d[k] = v
    return _by_maker(d)


def _by_maker(d):
    """a rule for a maker ("vendor:spitfireaudio") applies to each of its plug-ins in your VST3
    folders, by class ID and name, unless a plug-in has its own rule"""
    makers = {k: v for k, v in d.items() if k.startswith("vendor:")}
    if not makers:
        return d
    from services import vst3_inventory as V, plugin_library as L
    inv = V.load() or {}
    if not inv.get("plugins"):
        return d                                          # no VST3 folder list yet: nothing to resolve
    key = (json.dumps(d, sort_keys=True), inv.get("scanned"), len(inv.get("plugins") or []), L.cache_key())
    if _maker_cache.get("key") == key:
        return _maker_cache["out"]
    out = dict(d)
    scanned_as = {}                                       # installed entry -> the scan it is
    try:
        known, _ = V.match(inv, L.plugins(), links())
        for c, q in known.items():
            scanned_as[id(q)] = c
    except Exception:
        pass
    for q in inv.get("plugins") or []:
        k = makers.get(vendor_key(q.get("vendor") or ""))
        if not k:
            continue
        for x in (name_key(q["name"]), str(q.get("cid") or "").upper(), scanned_as.get(id(q))):
            if x and x not in d:                          # its own rule wins
                out.setdefault(x, k)
    _maker_cache.update(key=key, out=out)
    return out


_maker_cache = {}


def vendor_key(vendor):
    return "vendor:" + re.sub(r"[^a-z0-9]", "", str(vendor).lower())


def lookup(d, cid=None, name=None, vendor=None):
    """the kind you set for a plug-in, by class ID, then name, then its maker, or None"""
    if cid and str(cid).upper() in d:
        return d[str(cid).upper()]
    if name and name_key(name) in d:
        return d[name_key(name)]
    if vendor and vendor_key(vendor) in d:
        return d[vendor_key(vendor)]
    return None


def cc_only(cid=None, name=None):
    """is the plug-in Cubase shows on LAYER 2 one you play from the MIDI CC layer only?
    (its maker comes from the library or the VST3 folders, the UF8 only knows ID and name)"""
    d = load()
    if not any(v == "cc" for v in d.values()):
        return False
    from services import plugin_library as L
    p = L.plugins().get(str(cid or "").upper())
    return lookup(d, cid, name) == "cc" or bool(p and lookup(d, None, p["name"]) == "cc")


def set_kind(cid, name, kind, vendor=None):
    """kind None = back to what the scan / bundle says; with vendor (and no cid or name): a
    rule for everything that maker makes"""
    d = _user()
    key = str(cid).upper() if cid else name_key(name) if name else vendor_key(vendor)
    from services import baseline
    if kind in KINDS:
        d[key] = kind
    elif key in baseline.load("plugin_kinds.json"):
        d[key] = "auto"                                   # undo a built-in one too
    else:
        d.pop(key, None)
    tmp = PATH + ".tmp"
    with open(tmp, "w") as f:
        json.dump(d, f, indent=1, sort_keys=True)
    os.replace(tmp, PATH)
    return d


# ---- "It's the scanned ...": an installed plug-in the matching can't tie to its scan
LINKS = os.path.join(paths.ROOT, "plugin_links.json")


def links():
    from services import baseline
    d = {}
    try:                                            # pairs the bundles can't tell us (no class ID in them)
        with open(os.path.join(paths.ROOT, "library", "known_links.json")) as f:
            d.update(json.load(f))
    except (OSError, ValueError):
        pass
    d.update(baseline.load("plugin_links.json"))
    try:
        with open(LINKS) as f:
            d.update(json.load(f))
    except (OSError, ValueError):
        pass
    return {k: v for k, v in d.items() if v}


def set_link(name, cid):
    try:
        with open(LINKS) as f:
            d = json.load(f)
    except (OSError, ValueError):
        d = {}
    key = name_key(name)
    if cid:
        d[key] = str(cid).upper()
    else:
        d[key] = ""                                     # "" overrides a built-in link too
    tmp = LINKS + ".tmp"
    with open(tmp, "w") as f:
        json.dump(d, f, indent=1, sort_keys=True)
    os.replace(tmp, LINKS)
