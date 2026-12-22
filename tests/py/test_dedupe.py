"""v0.16.2: installed plug-ins tied to their scans (versions, maker's words, links), and the
baseline of your settings built in from the installed bridge."""
import json
import os
import shutil
import subprocess
import sys
import tempfile

from harness import BRIDGE
from services import vst3_inventory as V, plugin_library as L, plugin_kinds, plugin_names, baseline, maps

ROOT = os.path.dirname(BRIDGE)


def _cid(name):
    hits = [c for c, p in L.plugins().items() if p["name"] == name]
    assert hits, name
    return hits[0]


def _inv(*names):
    return {"plugins": [{"name": n, "cid": "", "vendor": "", "bundle": "/x/%s.vst3" % n, "kind": "unknown"} for n in names]}


def test_names_match_their_scans():
    lib = L.plugins()
    pairs = {"KORG MS-20 V": "Korg MS-20", "Piano V3": "Piano V", "Modular V3": "Moog Modular", "JD-800": "Roland JD-800",
             "VCV Rack 2": "VCV", "Reason Rack Plugin": "Reason", "Prophet-5 V": "Prophet 5", "_prometheus": "_prometheus (stereo)"}
    known, missing = V.match(_inv(*pairs), lib)
    got = {p["name"]: lib[c]["name"] for c, p in known.items()}
    assert got == pairs, (got, [p["name"] for p in missing])


def test_no_false_matches():
    lib = {c: p for c, p in L.plugins().items() if not p["name"].lower().startswith("bx_limiter")}
    known, missing = V.match(_inv("M1", "bx_limiter", "Eiosis AirEQ", "Totally New Thing"), lib)   # "Limiter" alone isn't it
    assert known == {}, {p["name"]: L.plugins()[c]["name"] for c, p in known.items()}
    assert len(missing) == 4


def test_one_entry_per_plugin_across_folders():
    inv = _inv("Totally New Thing", "Totally New Thing")
    assert len(V.match(inv, L.plugins())[1]) == 1


def test_link_and_baseline():
    tmp = tempfile.mkdtemp()
    old = plugin_kinds.PATH, plugin_kinds.LINKS, plugin_names.PATH, baseline.DIR
    plugin_kinds.PATH = os.path.join(tmp, "plugin_kinds.json")
    plugin_kinds.LINKS = os.path.join(tmp, "plugin_links.json")
    plugin_names.PATH = os.path.join(tmp, "plugin_names.json")
    baseline.DIR = os.path.join(tmp, "baseline")
    os.makedirs(baseline.DIR)
    try:
        ms20 = _cid("Korg MS-20")
        plugin_kinds.set_link("My Odd Synth", ms20)
        known, _ = V.match(_inv("My Odd Synth"), L.plugins(), plugin_kinds.links())
        assert list(known) == [ms20]
        plugin_kinds.set_link("My Odd Synth", None)
        assert V.match(_inv("My Odd Synth"), L.plugins(), plugin_kinds.links())[0] == {}
        # built in: names, kinds, links; yours on top, and you can undo a built-in one
        with open(os.path.join(baseline.DIR, "plugin_names.json"), "w") as f:
            json.dump({ms20: "MS"}, f)
        with open(os.path.join(baseline.DIR, "plugin_kinds.json"), "w") as f:
            json.dump({ms20: "insert"}, f)
        assert plugin_names.load()[ms20] == "MS"
        plugin_names.set_name(ms20, "Mine")
        assert plugin_names.load()[ms20] == "Mine"
        plugin_names.set_name(ms20, "")
        assert ms20 not in plugin_names.load()
        assert plugin_kinds.load()[ms20] == "insert"
        plugin_kinds.set_kind(ms20, "", None)
        assert ms20 not in plugin_kinds.load()
    finally:
        plugin_kinds.PATH, plugin_kinds.LINKS, plugin_names.PATH, baseline.DIR = old


def test_import_installed():
    tmp = tempfile.mkdtemp()
    proj = os.path.join(tmp, "proj")
    os.makedirs(os.path.join(proj, "library", "scans"))
    os.makedirs(os.path.join(proj, "tools"))
    shutil.copy(os.path.join(ROOT, "tools", "import_installed.py"), os.path.join(proj, "tools"))
    with open(os.path.join(proj, "library", "scans", "a.txt"), "w") as f:
        f.write("same")
    inst = os.path.join(tmp, "inst")
    os.makedirs(os.path.join(inst, "scans"))
    with open(os.path.join(inst, "scans", "a copy.txt"), "w") as f:
        f.write("same")
    with open(os.path.join(inst, "scans", "b.txt"), "w") as f:
        f.write("new")
    with open(os.path.join(inst, "plugin_kinds.json"), "w") as f:
        f.write('{"A": "insert", "C": "auto"}')
    os.makedirs(os.path.join(proj, "library", "baseline"))
    with open(os.path.join(proj, "library", "baseline", "plugin_kinds.json"), "w") as f:
        f.write('{"B": "instrument", "C": "insert"}')
    r = subprocess.run([sys.executable, os.path.join(proj, "tools", "import_installed.py"), inst], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    assert sorted(os.listdir(os.path.join(proj, "library", "scans"))) == ["a.txt", "b.txt"]
    with open(os.path.join(proj, "library", "baseline", "plugin_kinds.json")) as f:
        assert json.load(f) == {"A": "insert", "B": "instrument"}   # merged, "auto" undoes a built-in one
