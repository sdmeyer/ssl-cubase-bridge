#!/usr/bin/env python3
"""
Install the three Cubase MIDI Remote scripts, with your key commands (settings.json
"surfaces", the app's Key Mapping page) written in.

Cubase reads them from ~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/SSL Bridge/,
and macOS doesn't let an app opened from Finder (the SSL Bridge app) write in Documents. So
setup.sh, run in Terminal, gives each script a second name in this folder: a hard link,

    <this folder>/cubase/Live/UF8_Bridge/Community_UF8_Bridge.js   (and UF1, UC1)

which in Cubase's folder is SSL Bridge/UF8/SSL Bridge_UF8.js. Up to v0.82.0 it was in
Community/UF8_Bridge/: --link takes those away, so that Cubase doesn't have every unit twice.

the same file as Cubase's copy (Cubase sees an ordinary file: it doesn't follow symbolic
links). The app then rewrites the scripts through those names, in place, never touching
Documents, and Cubase's copies change with them. If a link is broken (another installer
replaced Cubase's copy), the app says so and ./setup.sh links them again.

    python3 tools/install_scripts.py --link [<SSL Bridge folder>]   copy into Cubase's folder and
                                                                   link (setup.sh)
    python3 tools/install_scripts.py                               install: through the links when
                                                                   they hold, else into Cubase's folder
    python3 tools/install_scripts.py <folder>                      plain copies into <folder>

Prints the scripts that changed; Cubase needs them reloaded (Studio > MIDI Remote Manager >
Reload Scripts, or a restart).
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "bridge"))
DEFAULT = os.path.expanduser("~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/SSL Bridge")
LIVE = os.path.join(ROOT, "cubase", "Live")
UNITS = ("UF8", "UC1", "UF1")
PLACE = "SSL Bridge"                 # the folder in Cubase's Local folder, and the scripts' vendor


class LinkBroken(Exception):
    """a script's link to Cubase's copy no longer holds: ./setup.sh links them again"""


def _name(unit):
    d = "%s_Bridge" % unit
    return d, "Community_%s.js" % d


def _installed(folder, unit):
    """where Cubase's copy is, in the folder Cubase reads ours from"""
    return os.path.join(folder, unit, "%s_%s.js" % (PLACE, unit))


def _marker():
    return os.path.join(LIVE, "place.txt")


def _placed():
    """setup.sh has linked to the folder the scripts are in now (not to Community/, before v0.82.1)"""
    return _same(PLACE + "\n", _marker())


def _remove_old(cubase):
    """the copies in Community/ (before v0.82.1), and their folders when nothing else is in them"""
    community = os.path.join(os.path.dirname(cubase), "Community")
    for unit in UNITS:
        d, f = _name(unit)
        for remove, path in ((os.remove, os.path.join(community, d, f)), (os.rmdir, os.path.join(community, d))):
            try:
                remove(path)
            except OSError:
                pass
    try:
        os.rmdir(community)
    except OSError:
        pass                                     # someone else's scripts are in it


def _rendered(unit):
    from services import surface_config as SC
    d, f = _name(unit)
    src = os.path.join(ROOT, "cubase", "Community", d, f)
    if not os.path.exists(src):
        return None
    from services import scriptcheck
    with open(src) as fh:
        return scriptcheck.stamp(SC.render(unit.lower(), fh.read()))   # its build ID written in (v0.34.0)


def _live(unit):
    d, f = _name(unit)
    return os.path.join(LIVE, d, f)


def _same(text, path):
    try:
        with open(path) as fh:
            return fh.read() == text
    except OSError:
        return False


def linked():
    """every script in cubase/Live/ is a second name for a file elsewhere (setup.sh --link)"""
    try:
        return all(os.stat(_live(u)).st_nlink >= 2 for u in UNITS)
    except OSError:
        return False


def _write_in_place(path, text):
    """rewrite the file itself (same inode), so every name for it sees the new text"""
    with open(path, "r+" if os.path.exists(path) else "w") as fh:
        fh.seek(0)
        fh.write(text)
        fh.truncate()


def install(dest=None):
    """write each script where it differs; returns the units changed (UF8, UC1, UF1).
    No dest: through the links when they hold (no Documents needed), else Cubase's folder."""
    # The app can stay open while another process edits the key bindings.
    from core import settings
    settings.reload_if_changed()
    if dest is None and any(os.path.exists(_live(u)) for u in UNITS):
        if not linked() or not _placed():
            raise LinkBroken(LIVE)
        changed = []
        for unit in UNITS:
            text, p = _rendered(unit), _live(unit)
            if text is None or _same(text, p):
                continue
            if os.stat(p).st_nlink < 2:
                raise LinkBroken(p)
            _write_in_place(p, text)
            changed.append(unit)
        return changed
    dest = dest or DEFAULT
    changed = []
    for unit in UNITS:
        text = _rendered(unit)
        if text is None:
            continue
        dst = _installed(dest, unit)
        folder = os.path.dirname(dst)
        if _same(text, dst):
            continue
        os.makedirs(folder, exist_ok=True)
        _write_in_place(dst, text)               # in place: keeps a hard link to cubase/Live/
        changed.append(unit)
    return changed


def link(cubase=DEFAULT):
    """copy the scripts into Cubase's folder, then give each a second name in cubase/Live/
    (run in Terminal: it writes in Documents). Returns the units linked now."""
    install(cubase)
    done = []
    for unit in UNITS:
        theirs, mine = _installed(cubase, unit), _live(unit)
        if not os.path.exists(theirs):
            continue
        if os.path.exists(mine):
            if os.path.samefile(theirs, mine):
                continue
            os.remove(mine)                      # an old copy (v0.28.3's cubase/Live/): replace it
        os.makedirs(os.path.dirname(mine), exist_ok=True)
        os.link(theirs, mine)
        done.append(unit)
    if all(os.path.exists(_installed(cubase, u)) for u in UNITS):
        os.makedirs(LIVE, exist_ok=True)
        _write_in_place(_marker(), PLACE + "\n")
        _remove_old(cubase)
    return done


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if "--link" in sys.argv:
        where = args[0] if args else DEFAULT
        try:
            new = link(where)
            print("Cubase scripts: copies in %s, linked from %s%s" % (where, LIVE, (" (linked now: %s)" % ", ".join(new)) if new else ""))
        except OSError as e:                     # another disk, a file system without hard links
            print("Cubase scripts: copied into %s, but not linked (%s): the app will ask for ./setup.sh after updates" % (where, e))
        up = []
    else:
        up = install(args[0] if args else None)
    print("Cubase scripts installed%s" % ((" (changed: %s)" % ", ".join(up)) if up else " (up to date)"))
