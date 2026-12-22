#!/usr/bin/env python3
"""Write docs/cubase-protocol.md from bridge/protocol/commands.py (run after changing it)."""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "bridge"))
from protocol import commands as C   # noqa: E402

out = ["# Bridge ↔ Cubase scripts: the SysEx",
       "",
       "Written by `tools/gen_protocol_doc.py` from `bridge/protocol/commands.py`; edit that file, "
       "not this one. `tests/run.py` checks both sides' code against it.",
       "",
       "Every message is `F0 7D 55 <unit> <cmd> <data…> F7`. Units: " +
       ", ".join("%s `%02X`" % (u, b) for u, b in C.UNITS.items()) +
       ". UF8 messages carry a strip byte (0–7, or 0) after `<cmd>`. Faders, keys, lamps and "
       "encoders also use plain MIDI (pitch bend, notes, CCs); each surface module's docstring "
       "lists those.", ""]
for unit in C.UNITS:
    for d, title in ((C.TO_BRIDGE, "Cubase script → bridge"), (C.TO_SCRIPT, "bridge → Cubase script")):
        rows = [r for r in C.COMMANDS if r[0] == unit and r[1] == d]
        out += ["## %s: %s" % (unit, title), "", "| Cmd | Name | Data | What it does |",
                "| --- | --- | --- | --- |"]
        for _, _, c, n, a, t in sorted(rows, key=lambda r: r[2]):
            out.append("| `%02X` | %s | %s | %s |" % (c, n, ("`%s`" % a) if a else "", t))
        out.append("")
with open(os.path.join(ROOT, "docs", "cubase-protocol.md"), "w") as f:
    f.write("\n".join(out))
print("docs/cubase-protocol.md: %d commands" % len(C.COMMANDS))
