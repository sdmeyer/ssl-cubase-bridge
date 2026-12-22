#!/usr/bin/env python3
"""
Before a build: take what the installed bridge has collected into this one.

  python3 tools/import_installed.py <installed folder>

- its scans/*.txt go into library/scans/ (new or changed ones; the same file twice is skipped)
- its plugin_kinds.json, plugin_names.json, plugin_links.json, instrument_maps.json and
  maps.json are merged into library/baseline/ (what you changed since the last build, on top
  of the settings already built in; a fresh install starts from them, files on top win)
then run tools/build_library.py.
"""
import filecmp
import json
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES = ["plugin_kinds.json", "plugin_names.json", "plugin_links.json", "instrument_maps.json", "maps.json"]


def main(src):
    lib_scans = os.path.join(ROOT, "library", "scans")
    added = 0
    have = {}
    for n in os.listdir(lib_scans):
        have.setdefault(os.path.getsize(os.path.join(lib_scans, n)), []).append(n)
    for n in sorted(os.listdir(os.path.join(src, "scans"))) if os.path.isdir(os.path.join(src, "scans")) else []:
        if not n.endswith(".txt"):
            continue
        p = os.path.join(src, "scans", n)
        if any(filecmp.cmp(p, os.path.join(lib_scans, m), shallow=False) for m in have.get(os.path.getsize(p), [])):
            continue                                       # already in the library, maybe by another name
        shutil.copy2(p, os.path.join(lib_scans, n))
        have.setdefault(os.path.getsize(p), []).append(n)
        added += 1
    base = os.path.join(ROOT, "library", "baseline")
    os.makedirs(base, exist_ok=True)
    took = []
    for f in FILES:
        p = os.path.join(src, f)
        if not os.path.isfile(p):
            continue
        try:
            with open(p) as fh:
                mine = json.load(fh)
        except (OSError, ValueError):
            print("import: %s unreadable, skipped" % f)
            continue
        b = os.path.join(base, f)
        try:
            with open(b) as fh:
                d = json.load(fh)
        except (OSError, ValueError):
            d = {}
        # the installed file holds what was changed on top of the built-in settings: merge it
        for k, v in mine.items():
            if (f == "plugin_kinds.json" and v == "auto") or (f == "plugin_names.json" and v == ""):
                d.pop(k, None)                          # back to as found / no name
            else:
                d[k] = v
        if d:
            with open(b, "w") as fh:
                json.dump(d, fh, indent=1, sort_keys=True)
            took.append("%s (%d)" % (f, len(d)))
    print("import: %d new scans; baseline: %s" % (added, ", ".join(took) or "none"))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
