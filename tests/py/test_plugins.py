"""Plugins page (v0.16): UC1 / EQ maps in maps.json, plug-in names, the VST3 inventory."""
import json
import os
import plistlib
import subprocess
import tempfile

from harness import build, BRIDGE
from services import maps, plugin_names, vst3_inventory as V, plugin_library as L

ROOT = os.path.dirname(BRIDGE)


def test_plugin_defaults_agree_with_the_library():
    with open(os.path.join(ROOT, "library", "plugin_defaults.json")) as f:
        d = json.load(f)
    fx = L.inserts()
    assert len(d) == len(fx) >= 90
    k4 = d["5653544B344773736C20346B20670000"] if "5653544B344773736C20346B20670000" in d else \
        [v for v in d.values() if v["name"] == "SSL 4K G"][0]
    assert k4["uc1"]["kind"] == "cs" and k4["uc1"]["exact"] and k4["eq"] is not None
    for cid, v in d.items():
        tags = {p[0] for p in fx[cid]["params"]}
        for group in ("knobs", "keys"):
            for e in v["uc1"][group].values():
                assert e["tag"] in tags, (v["name"], e)


def test_maps_put_and_broadcast_to_all_three():
    old, oldm = maps.PATH, dict(maps._maps)
    maps.PATH = os.path.join(tempfile.mkdtemp(), "maps.json")
    maps._maps.clear()
    try:
        e = maps.put("ABC", {"name": "X EQ", "uc1": {"2": [11, "High Gain"], "b10": [12, "EQ In"], "kind": [0, "cs"]},
                             "eq": {"use": [0, "custom"], "1.freq": [13, "Freq"], "1.shape": [0, "bell"]}})
        assert e["uc1"]["kind"] == [0, "cs"] and e["eq"]["1.freq"] == [13, "Freq"]
        sent = {"uf8": [], "uc1": [], "uf1": []}

        class S:
            def __init__(self, n): self.n = n
            def midi(self, m): sent[self.n].append(m)
        maps.broadcast({n: S(n) for n in sent})
        for n, msgs in sent.items():
            text = [bytes(m[6 if n == "uf8" else 5:-1]).decode() for m in msgs if m[4] == 0x41]
            assert "ABC\teq\t1.freq\t13\tFreq" in text and "ABC\tuc1\tb10\t12\tEQ In" in text, (n, text)
        assert maps.put("ABC", {"uc1": {}, "eq": {}}) == {} and "ABC" not in maps._maps
    finally:
        maps.PATH = old
        maps._maps.clear(); maps._maps.update(oldm)


def test_custom_eq_model_in_the_script_engine():
    js = r"""
    var fs = require('fs');
    var PR = new Function(fs.readFileSync(process.argv[1], 'utf8') + '\nreturn PluginRoles')();
    var t = s => [...s].map(c => c.charCodeAt(0));
    PR.learnedMessage(0x43, []);
    ['CID\teq\tuse\t0\tcustom', 'CID\teq\t1.freq\t1\tF', 'CID\teq\t1.gain\t2\tG', 'CID\teq\t1.q\t3\tQ',
     'CID\teq\t1.shape\t0\thshelf', 'CID\teq\t2.freq\t4\tF2', 'CID\teq\t2.on\t5\tOn2'].forEach(l => PR.learnedMessage(0x41, t(l)));
    PR.learnedMessage(0x44, []);
    var params = [1, 2, 3, 4, 5].map(i => ({ tag: i, title: 'p' + i }));
    var disp = { 1: '8.0 kHz', 2: '4.5 dB', 3: '0.7', 4: '200 Hz', 5: 'Off' };
    var m = PR.eqModelFor('Whatever', 'CID', params, p => disp[p.tag]);
    var none = PR.eqModelFor('Whatever', 'OTHER', params, p => disp[p.tag]);
    console.log(JSON.stringify([m, none]));
    """
    r = subprocess.run(["node", "-e", js, os.path.join(ROOT, "cubase", "shared", "plugin_roles.js")],
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    m, none = json.loads(r.stdout)
    assert m["bands"] == [{"kind": 2, "freq": 8000, "gain": 4.5, "q": 0.7, "order": 2}], m   # band 2 is off
    assert none is None


def test_names_and_vst3_inventory():
    from services import baseline
    old_n, old_v, old_b = plugin_names.PATH, V.PATH, baseline.DIR
    tmp = tempfile.mkdtemp()
    baseline.DIR = os.path.join(tmp, "baseline")              # your built-in settings stay out of it
    plugin_names.PATH = os.path.join(tmp, "plugin_names.json")
    V.PATH = os.path.join(tmp, "vst3_inventory.json")
    try:
        plugin_names.set_name("abc", "  My EQ ")
        assert plugin_names.load() == {"ABC": "My EQ"}
        plugin_names.set_name("ABC", "")
        assert plugin_names.load() == {}
        vst = os.path.join(tmp, "VST3")
        b = os.path.join(vst, "Vendor", "Two.vst3", "Contents", "Resources")
        os.makedirs(b)
        with open(os.path.join(b, "moduleinfo.json"), "w") as f:
            f.write('{ // JSON5\n "Classes": [ {"CID": "56534558667350736572756d20320000", "Category": "Audio Module Class",'
                    ' "Name": "Serum 2", "Vendor": "Xfer", "Sub Categories": ["Instrument", "Synth"]},'
                    ' {"CID": "0123", "Category": "Audio Module Class", "Name": "New EQ", "Sub Categories": ["Fx", "EQ"]},'
                    ' {"CID": "4567", "Category": "Component Controller Class", "Name": "ctl"}, ], }')
        os.makedirs(os.path.join(vst, "Old.vst3", "Contents"))
        with open(os.path.join(vst, "Old.vst3", "Contents", "Info.plist"), "wb") as f:
            plistlib.dump({"CFBundleName": "Pigments", "CFBundleIdentifier": "com.arturia.pigments"}, f)
        inv = V.rescan([vst])
        assert [p["name"] for p in inv["plugins"]] == ["Pigments", "Serum 2", "New EQ"]
        known, missing = V.match(V.load(), L.plugins())
        assert "56534558667350736572756D20320000" in known                     # by class ID
        assert "41727475415649534B61743150726F63" in known                     # by name (no moduleinfo)
        assert [(p["name"], p["kind"]) for p in missing] == [("New EQ", "insert")]
        # an older version's name, without a class ID: still the scanned plug-in
        from services import plugin_kinds
        assert V.base("Mini V3") == V.base("Mini") and V.base("Jup-8 V4") == "base:jup8"
        old_k = plugin_kinds.PATH
        plugin_kinds.PATH = os.path.join(tmp, "plugin_kinds.json")
        try:
            plugin_kinds.set_kind(None, "Mystery Box", "instrument")
            plugin_kinds.set_kind("41727475415649534B61743150726F63", "", "insert")   # Pigments -> Plugins
            k = plugin_kinds.load()
            assert plugin_kinds.lookup(k, None, "mystery-box") == "instrument"
            assert "41727475415649534B61743150726F63" in L.inserts() and "41727475415649534B61743150726F63" not in L.instruments()
            plugin_kinds.set_kind("41727475415649534B61743150726F63", "", None)
            assert "41727475415649534B61743150726F63" in L.instruments()
        finally:
            plugin_kinds.PATH = old_k
    finally:
        plugin_names.PATH, V.PATH, baseline.DIR = old_n, old_v, old_b
