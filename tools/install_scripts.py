#!/usr/bin/env python3
"""
Install the three Cubase MIDI Remote scripts into Cubase's folder, with your key commands
(settings.json "surfaces", the app's Keys page) written in. setup.sh and the SSL Bridge app's
Start do this; run it yourself after editing the commands in settings.json by hand.

    python3 tools/install_scripts.py [<Cubase Community scripts folder>]

Prints the scripts that changed; Cubase needs them reloaded (Studio > MIDI Remote Manager >
Reload Scripts, or a restart).
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "bridge"))
DEFAULT = os.path.expanduser("~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/Community")


def install(dest=DEFAULT):
    """write each script where it differs; returns the units changed (UF8, UC1, UF1)"""
    from services import surface_config as SC
    changed = []
    for unit in ("UF8", "UC1", "UF1"):
        d = "%s_Bridge" % unit
        src = os.path.join(ROOT, "cubase", "Community", d, "Community_%s.js" % d)
        if not os.path.exists(src):
            continue
        with open(src) as f:
            text = SC.render(unit.lower(), f.read())
        folder = os.path.join(dest, d)
        if os.path.islink(folder):               # v0.28.3 linked these to cubase/Live/: Cubase can't
            os.unlink(folder)                    # load scripts through links, so a real folder again
        dst = os.path.join(folder, "Community_%s.js" % d)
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


if __name__ == "__main__":
    dest = sys.argv[1] if len(sys.argv) > 1 else DEFAULT
    up = install(dest)
    print("Cubase scripts installed to: %s%s" % (dest, (" (changed: %s)" % ", ".join(up)) if up else " (unchanged)"))
