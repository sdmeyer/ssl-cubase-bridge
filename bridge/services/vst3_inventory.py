"""
Which VST3 plug-ins are installed, and which of them the library knows (has a scan of).

Looks through the Mac's VST3 folders (/Library/Audio/Plug-Ins/VST3 and the same under your
home folder) for .vst3 bundles. A bundle's Contents/Resources/moduleinfo.json (VST3 SDK
3.7.5 and later) lists its plug-ins with their class ID, name, vendor and category
("Instrument|Synth", "Fx|EQ" ...). Older bundles have none: they're listed by the bundle's
name and matched to the library by name.

The result is kept in vst3_inventory.json next to the README (the app's "Rescan VST3
folders" writes it).
"""

import json
import os
import plistlib
import re
import time

from core import paths

FOLDERS = ["/Library/Audio/Plug-Ins/VST3", os.path.expanduser("~/Library/Audio/Plug-Ins/VST3")]
PATH = os.path.join(paths.ROOT, "vst3_inventory.json")


def _json5(text):
    """moduleinfo.json is JSON5: comments and trailing commas allowed"""
    out, i, n, in_str = [], 0, len(text), False
    while i < n:
        c = text[i]
        if in_str:
            out.append(c)
            if c == "\\" and i + 1 < n:
                out.append(text[i + 1])
                i += 1
            elif c == '"':
                in_str = False
        elif c == '"':
            in_str = True
            out.append(c)
        elif text.startswith("//", i):
            while i < n and text[i] != "\n":
                i += 1
            continue
        elif text.startswith("/*", i):
            j = text.find("*/", i + 2)
            i = n if j < 0 else j + 2
            continue
        else:
            out.append(c)
        i += 1
    s = re.sub(r",(\s*[}\]])", r"\1", "".join(out))
    return json.loads(s)


def _kind(sub):
    s = str(sub or "").lower()
    if "instrument" in s or "synth" in s or "sampler" in s:
        return "instrument"
    if "fx" in s or s:
        return "insert"
    return "unknown"


def _bundle(path):
    """[{cid, name, vendor, kind, category, bundle}] for one .vst3 bundle"""
    out = []
    for mi in (os.path.join(path, "Contents", "Resources", "moduleinfo.json"),
               os.path.join(path, "Contents", "moduleinfo.json")):
        if not os.path.isfile(mi):
            continue
        try:
            with open(mi, encoding="utf-8", errors="replace") as f:
                info = _json5(f.read())
        except (OSError, ValueError):
            continue
        factory = info.get("Factory Info") or {}
        for c in info.get("Classes") or []:
            if str(c.get("Category", "")) != "Audio Module Class":
                continue
            sub = c.get("Sub Categories") or c.get("SubCategories") or []
            if isinstance(sub, list):
                sub = "|".join(str(x) for x in sub)
            out.append({"cid": str(c.get("CID", "")).upper() or None, "name": str(c.get("Name") or ""),
                        "vendor": str(c.get("Vendor") or factory.get("Vendor") or ""),
                        "kind": _kind(sub), "category": sub, "bundle": path})
        if out:
            return out
    name = os.path.splitext(os.path.basename(path))[0]
    vendor = ""
    try:
        with open(os.path.join(path, "Contents", "Info.plist"), "rb") as f:
            pl = plistlib.load(f)
        name = pl.get("CFBundleName") or name
        ident = str(pl.get("CFBundleIdentifier") or "")
        parts = ident.split(".")
        vendor = parts[1] if len(parts) > 2 else ""
    except Exception:
        pass
    return [{"cid": None, "name": name, "vendor": vendor, "kind": "unknown", "category": "", "bundle": path}]


def _bundles(folder, depth=0):
    try:
        names = sorted(os.listdir(folder))
    except OSError:
        return
    for n in names:
        p = os.path.join(folder, n)
        if n.lower().endswith(".vst3"):
            yield p
        elif depth < 3 and os.path.isdir(p) and not n.startswith("."):
            yield from _bundles(p, depth + 1)        # vendor sub-folders


def norm(s):
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def base(s):
    """a name without its version ("Mini V3" -> mini, "Pigments 5" -> pigments, "Jup-8 V4" -> jup8)"""
    t = re.sub(r"[\s_-]+(v\d*(\.\d+)*|\d+(\.\d+)+|mk ?\w+|x64|vst3?)$", "", str(s).strip(), flags=re.I)
    return "base:" + norm(t)


def rescan(folders=None):
    """look through the VST3 folders; write and return the inventory"""
    found = []
    for folder in folders or FOLDERS:
        for b in _bundles(folder):
            found += _bundle(b)
    seen, plugins = set(), []
    for p in found:                                   # the same plug-in in both folders: once
        key = p["cid"] or norm(p["name"])
        if key in seen:
            continue
        seen.add(key)
        plugins.append(p)
    inv = {"scanned": time.strftime("%Y-%m-%d %H:%M:%S"), "folders": folders or FOLDERS, "plugins": plugins}
    tmp = PATH + ".tmp"
    with open(tmp, "w") as f:
        json.dump(inv, f, indent=1)
    os.replace(tmp, PATH)
    return inv


def load():
    try:
        with open(PATH) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


NOISE = {"v", "v1", "v2", "v3", "v4", "v5", "v6", "mk2", "mkii", "rack", "plugin", "plug", "in", "workstation", "native",
         "the", "roland", "korg", "arturia", "moog", "sequential", "bx", "cloud", "propellerheads", "audio", "vst", "vst3",
         "stereo", "mono", "x64"}


GENERIC = {"limiter", "compressor", "comp", "eq", "equalizer", "reverb", "verb", "delay", "echo", "chorus", "flanger",
           "phaser", "gate", "deesser", "de", "esser", "channel", "strip", "bus", "tape", "saturator", "filter",
           "synth", "piano", "keys", "organ", "strings", "pads", "drums", "bass", "vocoder", "sampler", "fx"}


def tokens(name):
    """'KORG MS-20 V' -> {ms, 20}; 'UVIWorkstation' -> {uvi}"""
    t = re.sub(r"\b[vV]\d+(\.\d+)*\b|\b(rack|Rack)\s+\d+$|\b[Mm][Kk] ?[IVX0-9]+\b", " ", str(name))   # versions
    t = re.sub(r"([a-z])([A-Z])", r"\1 \2", t)
    t = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1 \2", t)
    t = re.sub(r"([A-Za-z])(\d)|(\d)([A-Za-z])", lambda m: (m.group(1) or m.group(3)) + " " + (m.group(2) or m.group(4)), t)
    return {w for w in re.split(r"[^a-z0-9]+", t.lower()) if w and w not in NOISE}


def match(inv, library, links=None):
    """split the inventory against the library ({cid: plug-in}):
    -> ({cid: installed entry} for scanned plug-ins, [installed entries not scanned yet]).
    By class ID; your own links ("it's the scanned ..."); then by name: any name a scan saw,
    without its version or maker's words ("KORG MS-20 V" is the scanned "Korg MS-20"), when
    only one scanned plug-in fits and the name says more than a generic word ("Limiter")."""
    if not inv:
        return {}, []
    links = links or {}
    by_name, toks = {}, []
    for cid, p in library.items():
        names = [p["name"]] + list(p.get("aliases") or [])
        for n in names:
            by_name.setdefault(norm(n), cid)
            by_name.setdefault(base(n), cid)
            t = tokens(n)
            if t:
                toks.append((t, cid))

    def by_tokens(name):
        t = tokens(name)
        if not t or t <= GENERIC:
            return None
        hits = set()
        for st, cid in toks:
            small, big = (t, st) if len(t) <= len(st) else (st, t)
            if small <= big and (big - small) <= NOISE:
                hits.add(cid)
            elif small == big:
                hits.add(cid)
        return hits.pop() if len(hits) == 1 else None

    known, missing = {}, []
    for p in inv.get("plugins") or []:
        stem = os.path.splitext(os.path.basename(p.get("bundle") or ""))[0]
        link = links.get("name:" + norm(p["name"])) or (links.get(p["cid"]) if p["cid"] else None)
        cid = (p["cid"] if p["cid"] in library else None) or (link if link in library else None) or \
            by_name.get(norm(p["name"])) or by_name.get(norm(stem)) or by_name.get(base(p["name"])) or \
            by_tokens(p["name"])
        if cid:
            known.setdefault(cid, p)
        else:
            missing.append(p)
    seen, out = set(), []                           # one entry per plug-in, even in both VST3 folders
    for p in missing:
        k = (p["cid"] or "") + "|" + norm(p["name"])
        if k not in seen and ("|" + norm(p["name"])) not in seen:
            seen.add(k)
            seen.add("|" + norm(p["name"]))
            out.append(p)
    return known, out
