"""
SSL's own preset library, for the UC1's PRESETS screen.

SSL plug-ins show the host no presets: they keep their own, as XML files, one
folder per plug-in. Each plug-in also announces the whole list over the SSL 360
Core connection (PresetList) and loads one when told its path (sslcore.py).

The list comes from the plug-in's announcement when it carries file paths
(that includes user presets wherever they are saved), otherwise from SSL's
folder on disk. Folder table after Rea-Sixty's SslPresetLibrary.cpp (MIT,
(c) 2026 Frank Acklin), read on a Mac Studio.
"""

import os
import re

ROOT = "/Library/Application Support"
# part of the plug-in name -> (vendor folder, preset folder). Longest match first.
DIRS = [
    ("32Classic", "Harrison", "Harrison32Classic"),
    ("Meter Pro", "Solid State Logic", "MeterPro"),
    ("Meter", "Solid State Logic", "Meter"),
    ("Channel Strip 2", "Solid State Logic", "ChannelStrip2"),
    ("360 Link Bus Compressor", "Solid State Logic", "SSL360LinkBusCompressor"),
    ("360 Link", "Solid State Logic", "SSL360Link"),
    ("Bus Compressor 2", "Solid State Logic", "BusCompressor2"),
    ("4K B", "Solid State Logic", "SSL4KB"),
    ("4K E", "Solid State Logic", "SSL4KE"),
    ("4K G", "Solid State Logic", "SSL4KG"),
]
EXT = (".xml", ".sslpreset", ".preset")


def folder_for(plugin_name):
    for part, vendor, leaf in DIRS:
        if part.lower() in (plugin_name or "").lower():
            return os.path.join(ROOT, vendor, "PlugIns", "Presets", leaf)
    return ""


def _natural(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]


class Entry:
    __slots__ = ("name", "group", "path")

    def __init__(self, name, group, path):
        self.name, self.group, self.path = name, group, path

    def __repr__(self):
        return "Entry(%r, %r)" % (self.group, self.name)


def _entries(paths, root):
    out = []
    for path in paths:
        rel = os.path.relpath(path, root) if root else os.path.basename(path)
        parts = rel.replace(os.sep, "/").split("/")
        name = parts[-1]
        for e in EXT:
            if name.lower().endswith(e):
                name = name[:-len(e)]
        out.append(Entry(name, "/".join(parts[:-1]), path))
    out.sort(key=lambda e: _natural((e.group + "/" if e.group else "") + e.name))
    return out


def from_announcement(xml):
    """file paths in the plug-in's PresetList, whatever its exact layout"""
    paths = []
    for m in re.finditer(r"(/[^\"<>\n\r]+?(?:%s))" % "|".join(re.escape(e) for e in EXT), xml or "", re.I):
        p = m.group(1).replace("&amp;", "&").replace("&apos;", "'").replace("&quot;", '"')
        if p not in paths:
            paths.append(p)
    if not paths:
        return []
    root = os.path.dirname(os.path.commonprefix(paths)) if len(paths) > 1 else os.path.dirname(paths[0])
    return _entries(paths, root)


def from_disk(plugin_name):
    root = folder_for(plugin_name)
    if not root or not os.path.isdir(root):
        return []
    paths = []
    for d, dirs, files in os.walk(root):
        dirs[:] = [x for x in dirs if not x.startswith(".")]
        paths += [os.path.join(d, f) for f in files if f.lower().endswith(EXT) and not f.startswith(".")]
    return _entries(paths, root)


def listing(plugin_name, xml=""):
    """(entries, where from): the announced list when it has paths, else disk"""
    e = from_announcement(xml)
    if e:
        return e, "plug-in"
    return from_disk(plugin_name), "disk"


def rows(entries, group):
    """the browser rows inside `group`: its sub-folders, then its presets.
    Each row is (label, is_folder, entry_or_None)."""
    out, seen = [], set()
    for e in entries:
        g = e.group
        if g == group or not (group == "" or g.startswith(group + "/")):
            continue
        rest = g[len(group) + 1:] if group else g
        child = rest.split("/")[0]
        if child and child not in seen:
            seen.add(child)
            out.append((child + "/", True, None))
    out += [(e.name, False, e) for e in entries if e.group == group]
    return out
