#!/usr/bin/env python3
"""
A version's release notes from CHANGELOG.md, for its GitHub Release (.github/workflows/release.yml).

    python3 tools/release_notes.py v0.34.0     prints that version's entry, then how to update
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def entry(version, text):
    v = version.lstrip("v")
    m = re.search(r"^- v%s:(.*?)(?=^- v\d+\.\d+\.\d+:|\Z)" % re.escape(v), text, re.M | re.S)
    if not m:
        return None
    lines = [l[2:] if l.startswith("  ") else l for l in m.group(1).strip().splitlines()]
    return " ".join(l.strip() for l in lines)


def notes(version, text):
    e = entry(version, text) or "See CHANGELOG.md."
    reload = re.search(r"reload|Reload Scripts", e) is not None
    out = [e, "",
           "**Updating:** in Terminal, `cd` to the bridge's folder, run `git pull`, then reopen the SSL Bridge app.",
           "**Cubase:** " + ("the Cubase scripts changed: in Cubase, Studio > MIDI Remote Manager > Reload Scripts "
                             "(the app reminds you)." if reload else
                             "if the app says so, Studio > MIDI Remote Manager > Reload Scripts.")]
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    with open(os.path.join(ROOT, "CHANGELOG.md"), encoding="utf-8") as fh:
        sys.stdout.write(notes(sys.argv[1], fh.read()))
