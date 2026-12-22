#!/usr/bin/env python3
"""
Build the plug-in library from the scans in library/scans/:

  library/plugins/<cid>.json         every plug-in found, with its controls
  library/instrument_defaults.json   the starting LAYER 2 map of every instrument
  library/plugin_defaults.json       what the UC1 and the UF1's EQ graph do with each insert
                                     plug-in when you haven't mapped it (tools/plugin_defaults.js)

The faders get what LAYER 2 had on the V-Pots up to v0.14 (cubase/shared/plugin_roles.js,
run through tools/synth_pages.js with Node). The V-Pots and soft keys are suggested here:
for each page, controls whose names fit the page (a second filter on FILTER, pulse width
on OSC ...) that aren't on a fader already; soft keys only get On / Off controls.
Instruments the role engine leaves on Quick Controls keep the QCs on the faders.

Run after adding scans to library/scans/:  python3 tools/build_library.py
"""
import json
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "bridge"))
from services import plugin_library as L       # noqa: E402
from services.plugin_auto import defaults, insert_default, engine_source  # noqa: E402

def run_engine(mode, plugins):
    """the Cubase scripts' engine (services/plugin_auto.engine_source) under Node"""
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False) as f:
        f.write(engine_source())
    try:
        r = subprocess.run(["node", os.path.join(ROOT, "tools", "run_engine.js"), f.name, mode],
                           input=json.dumps([{"cid": c, "name": p["name"], "params": p["params"]} for c, p in plugins.items()]),
                           capture_output=True, text=True)
    finally:
        os.unlink(f.name)
    if r.returncode:
        sys.exit("tools/run_engine.js failed:\n" + r.stderr)
    return json.loads(r.stdout)


def main():
    lib = os.path.join(ROOT, "library")
    found = L.build(os.path.join(lib, "scans"), os.path.join(lib, "plugins"))
    ins = {c: p for c, p in found.items() if p["kind"] == "instrument"}
    L._cache["key"] = None
    ins = {c: p for c, p in L.instruments().items() if c in ins}
    d = defaults(ins, run_engine("synth", ins))
    with open(os.path.join(lib, "instrument_defaults.json"), "w") as f:
        json.dump(d, f, indent=1)
    fx = {c: p for c, p in found.items() if p["kind"] == "insert"}
    auto = run_engine("insert", fx)
    pd = {cid: insert_default(p, auto.get(cid)) for cid, p in sorted(fx.items(), key=lambda kv: kv[1]["name"].lower())}
    with open(os.path.join(lib, "plugin_defaults.json"), "w") as f:
        json.dump(pd, f, indent=1)
    print("library: %d plug-ins (%d instruments, %d inserts) from %s; instrument_defaults.json, "
          "plugin_defaults.json written" % (len(found), len(ins), len(fx), os.path.join("library", "scans")))


if __name__ == "__main__":
    main()
