#!/usr/bin/env python3
"""
Build the three Cubase MIDI Remote scripts, and the app's two largest pages' scripts, from
their parts.

Cubase loads each script as one file, so the source is kept in pieces and joined here:

    cubase/src/<UNIT>/NNN_<part>.js        joined in name order
    cubase/src/<UNIT>/NNN_<x>.include      names a file in cubase/shared/; its BEGIN..END
                                           block goes in at that place
    -> cubase/Community/<UNIT>_Bridge/Community_<UNIT>_Bridge.js

    bridge/ui/web/src/<page>/NNN_<part>.js   joined in name order
    -> bridge/ui/web/<page>.js                (mapping.js, mirror.js: one closure each)

Edit the parts (and cubase/shared/plugin_roles.js), never the built files, then run this.
setup.sh and the SSL Bridge app install the built files. tests/run.py checks that the built
files are up to date.

    python3 tools/build_scripts.py           build
    python3 tools/build_scripts.py --check   exit 1 if a built file differs from its parts
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "cubase" / "src"
SHARED = ROOT / "cubase" / "shared"
UNITS = ("UF8", "UF1", "UC1")
WEB = ROOT / "bridge" / "ui" / "web"
PAGES = ("mapping", "mirror")
PAGE_HEAD = "// Built from bridge/ui/web/src/%s/ by tools/build_scripts.py: edit the parts there, then run it.\n"


def shared_block(name):
    text = (SHARED / name).read_text()
    stem = name.rsplit(".", 1)[0]
    begin, end = "// ==== BEGIN %s" % stem, "// ==== END %s" % stem
    return text[text.index(begin):text.index(end)] + end + "\n"


def build(unit):
    text = _join(unit)
    if unit == "UF8":                    # the starting soft-key banks' Cubase commands
        sys.path.insert(0, str(ROOT / "bridge"))
        from services import surface_config
        text = surface_config.built_banks(text)
    return text


def _join(unit):
    out = []
    for part in sorted((SRC / unit).iterdir()):
        if part.suffix == ".js":
            out.append(part.read_text())
        elif part.suffix == ".include":
            out.append(shared_block(part.read_text().strip()))
    return "".join(out)


def target(unit):
    return ROOT / "cubase" / "Community" / ("%s_Bridge" % unit) / ("Community_%s_Bridge.js" % unit)


def build_page(page):
    parts = sorted(p for p in (WEB / "src" / page).iterdir() if p.suffix == ".js")
    return PAGE_HEAD % page + "".join(p.read_text() for p in parts)


def main():
    check = "--check" in sys.argv
    stale = []
    jobs = [(build(u), target(u)) for u in UNITS] + [(build_page(p), WEB / (p + ".js")) for p in PAGES]
    for text, t in jobs:
        if check:
            if not t.exists() or t.read_text() != text:
                stale.append(str(t.relative_to(ROOT)))
        else:
            t.parent.mkdir(parents=True, exist_ok=True)
            t.write_text(text)
            print("built %s (%d lines)" % (t.relative_to(ROOT), text.count("\n")))
    if stale:
        sys.exit("not built from its parts (run tools/build_scripts.py): " + ", ".join(stale))


if __name__ == "__main__":
    main()
