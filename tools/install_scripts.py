#!/usr/bin/env python3
"""
Install the three Cubase MIDI Remote scripts, with your key commands (settings.json
"surfaces", the app's Key Mapping page) written in.

Cubase reads its scripts from ~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/
Community/. macOS doesn't let an app opened from Finder (the SSL Bridge app) write in
Documents, so setup.sh links Cubase's three script folders to cubase/Live/ in this folder,
once, from Terminal:

    Community/UF8_Bridge -> <this folder>/cubase/Live/UF8_Bridge   (and UF1, UC1)

From then on the scripts are written into cubase/Live/ (the app's Start and Save, setup.sh)
and Cubase reads them through the links: nothing needs Documents again.

    python3 tools/install_scripts.py --link [<Community folder>]   link (setup.sh), then install
    python3 tools/install_scripts.py                               install (into cubase/Live/ once
                                                                   linked, else into Cubase's folder)
    python3 tools/install_scripts.py --unlink [<Community folder>] back to plain copies in Cubase's folder

Prints the scripts that changed; Cubase needs them reloaded (Studio > MIDI Remote Manager >
Reload Scripts, or a restart).
"""
import os
import shutil
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "bridge"))
DEFAULT = os.path.expanduser("~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/Community")
LIVE = os.path.join(ROOT, "cubase", "Live")
LINKED = os.path.join(LIVE, ".linked")          # written by --link: install into LIVE from then on
UNITS = ("UF8", "UC1", "UF1")


def _folder(unit):
    return "%s_Bridge" % unit


def linked():
    """Cubase's script folders point at cubase/Live/ (setup.sh --link was run here)"""
    return os.path.exists(LINKED)


def install(dest=None):
    """write each script where it differs (cubase/Live/ once linked, else dest or Cubase's
    folder); returns the units changed (UF8, UC1, UF1)"""
    from services import surface_config as SC
    if dest is None:
        dest = LIVE if linked() else DEFAULT
    changed = []
    for unit in UNITS:
        d = _folder(unit)
        src = os.path.join(ROOT, "cubase", "Community", d, "Community_%s.js" % d)
        if not os.path.exists(src):
            continue
        with open(src) as f:
            text = SC.render(unit.lower(), f.read())
        dst = os.path.join(dest, d, "Community_%s.js" % d)
        try:
            with open(dst) as f:
                if f.read() == text:
                    continue
        except OSError:
            pass
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        tmp = dst + ".tmp"
        with open(tmp, "w") as f:
            f.write(text)
        os.replace(tmp, dst)
        changed.append(unit)
    return changed


def link(cubase=DEFAULT):
    """point Cubase's three script folders at cubase/Live/ (run from Terminal: it writes in
    Documents). A real folder already there (an older install's copy) is moved into
    cubase/Live/.replaced/ first, so Cubase doesn't load two of each."""
    install(LIVE)
    os.makedirs(cubase, exist_ok=True)
    done = []
    for unit in UNITS:
        d = _folder(unit)
        place, target = os.path.join(cubase, d), os.path.join(LIVE, d)
        if os.path.islink(place):
            if os.path.realpath(place) == os.path.realpath(target):
                continue
            os.unlink(place)
        elif os.path.exists(place):
            keep = os.path.join(LIVE, ".replaced", "%s %s" % (d, time.strftime("%Y-%m-%d %H%M%S")))
            os.makedirs(os.path.dirname(keep), exist_ok=True)
            shutil.move(place, keep)
        os.symlink(target, place)
        done.append(unit)
    with open(LINKED, "w") as f:
        f.write("Cubase's script folders in %s link here (tools/install_scripts.py --link)\n" % cubase)
    return done


def unlink(cubase=DEFAULT):
    """plain copies in Cubase's folder again, no links"""
    for unit in UNITS:
        place = os.path.join(cubase, _folder(unit))
        if os.path.islink(place):
            os.unlink(place)
    if os.path.exists(LINKED):
        os.remove(LINKED)
    return install(cubase)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    where = args[0] if args else DEFAULT
    if "--link" in sys.argv:
        new = link(where)
        print("Cubase scripts: %s links to %s%s" % (where, LIVE, (" (linked now: %s)" % ", ".join(new)) if new else " (already linked)"))
        up = install()
    elif "--unlink" in sys.argv:
        up = unlink(where)
        print("Cubase scripts: links removed, copies in %s" % where)
    else:
        up = install(args[0] if args else None)
    print("Cubase scripts installed%s" % ((" (changed: %s)" % ", ".join(up)) if up else " (unchanged)"))
