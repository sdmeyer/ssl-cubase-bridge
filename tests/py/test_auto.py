"""v0.17.1: a scan made after the build gets the same starting map in the app and on the UF8
as the build would have given it (services/plugin_auto.py, ui/web/autofill.js)."""
import json
import os
import subprocess
import tempfile

from harness import BRIDGE
from services import plugin_auto, instrument_maps as M, plugin_library as L

ROOT = os.path.dirname(BRIDGE)


def _engine(mode, plugins):
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False) as f:
        f.write(plugin_auto.engine_source())
    r = subprocess.run(["node", os.path.join(ROOT, "tools", "run_engine.js"), f.name, mode],
                       input=json.dumps([{"cid": c, "name": p["name"], "params": p["params"]} for c, p in plugins.items()]),
                       capture_output=True, text=True)
    os.unlink(f.name)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_new_scan_gets_the_built_map_and_reaches_the_uf8():
    ins, fx = L.instruments(), L.inserts()
    ms20 = [c for c, p in ins.items() if p["name"] == "Korg MS-20"][0]
    strip = [c for c, p in fx.items() if p["name"] == "SSL Native Channel Strip 2"][0]
    with open(os.path.join(ROOT, "library", "instrument_defaults.json")) as f:
        built_i = json.load(f)
    with open(os.path.join(ROOT, "library", "plugin_defaults.json")) as f:
        built_p = json.load(f)
    tmp = tempfile.mkdtemp()
    old = plugin_auto.AUTO_PATH, M.AUTO_PATH, M.DEFAULTS_PATH, M._state["defaults"]
    plugin_auto.AUTO_PATH = M.AUTO_PATH = os.path.join(tmp, "plugin_auto.json")
    empty = os.path.join(tmp, "none.json")
    with open(empty, "w") as f:
        f.write("{}")
    M.DEFAULTS_PATH, M._state["defaults"] = empty, None       # as if the build hadn't seen them
    old_built = plugin_auto._built
    plugin_auto._built = lambda name: {}
    try:
        w = M.Watcher()
        todo = {p["cid"]: p for p in plugin_auto.pending(ins, fx)}
        assert ms20 in todo and strip in todo
        synth = _engine("synth", {ms20: ins[ms20]})[ms20]
        insert = _engine("insert", {strip: fx[strip]})[strip]
        changed = plugin_auto.save({ms20: {"kind": "instrument", "synth": synth},
                                    strip: {"kind": "insert", "insert": insert}}, ins, fx)
        assert changed == [ms20]
        got = dict(M.get(ms20)); got.pop("scan"); got.pop("v")
        assert got == built_i[ms20]                          # what the build makes
        d = plugin_auto.load()["inserts"][strip]; d.pop("scan"); d.pop("v")
        assert d == built_p[strip]
        assert ms20 in w.changed()                           # the UF8 is told, then asks again
        msgs = M.messages(ms20)
        assert msgs[0][4] == 0x28 and len(msgs) > 3               # 28 begin ... not 2B "none"
        todo = {p["cid"] for p in plugin_auto.pending(ins, fx)}
        assert ms20 not in todo and strip not in todo        # done once per scan
    finally:
        plugin_auto.AUTO_PATH, M.AUTO_PATH, M.DEFAULTS_PATH, M._state["defaults"] = old
        plugin_auto._built = old_built
