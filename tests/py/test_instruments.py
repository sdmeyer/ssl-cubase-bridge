"""LAYER 2 instrument maps: the library, the defaults, your maps, and the SysEx (v0.15)."""
import json
import os
import tempfile
import time

from harness import build, BRIDGE
from services import plugin_library as L
from services import instrument_maps as M

ROOT = os.path.dirname(BRIDGE)


def test_library_and_defaults_agree():
    ins = L.instruments()
    assert len(ins) >= 50, len(ins)
    serum = ins["56534558667350736572756D20320000"]
    assert serum["name"] == "Serum 2" and any(p[1] == "Filter 1 Freq" for p in serum["params"])
    assert any(p[4] for p in serum["params"]), "no On / Off switches found"
    d = M.defaults()
    for cid, m in d.items():
        assert cid in ins, "default for an instrument not in the library: %s" % cid
        tags = {p[0] for p in ins[cid]["params"]}
        switches = {p[0] for p in ins[cid]["params"] if p[4]}
        for pg in m["pages"]:
            for k in M.KINDS:
                assert len(pg[k]) == 8
                for e in pg[k]:
                    if e:
                        assert e["tag"] in tags, (m["name"], e)
                        assert len(e["label"]) <= M.LABEL_MAX[k], (m["name"], e)
                        if k == "keys":
                            assert e["tag"] in switches, (m["name"], e)


def test_defaults_keep_the_v014_mapping_on_the_faders():
    m = M.defaults()["56534558667350736572756D20320000"]
    f = m["pages"][0]["faders"]
    assert (f[0]["title"], f[0]["label"]) == ("Filter 1 Freq", "Cutoff")
    assert (f[1]["title"], f[1]["label"]) == ("Filter 1 Res", "Reso")
    assert not m["faders_qc"]
    assert M.defaults()["8070628D8A894713A7FF69E89507DAEA"]["faders_qc"], "HALion should keep Quick Controls"


def test_labels():
    assert M.label_for("Filter 2 Resonance", 10) == "Flt2 Reso"
    assert M.label_for("Aftertouch Dest 1 Amount", 10) == "AftDst1Amt"
    assert len(M.label_for("A very long parameter name indeed", 8)) <= 8


def test_save_reset_watch_and_sysex():
    old = M.USER_PATH
    M.USER_PATH = os.path.join(tempfile.mkdtemp(), "instrument_maps.json")
    try:
        cid = "56534558667350736572756D20320000"
        w = M.Watcher()
        m = json.loads(json.dumps(M.get(cid)))
        m["pages"][0]["vpots"][0] = {"tag": 4004201, "title": "LFO 1 Rate", "label": "a label far too long"}
        time.sleep(0.01)
        saved = M.save(cid, m)
        assert M.is_edited(cid) and saved["pages"][0]["vpots"][0]["label"] == "a label fa"
        assert w.changed() == [cid] and w.changed() == []
        msgs = M.messages(cid)
        assert msgs[0][:6] == [0xF0, 0x7D, 0x55, 0x38, 0x28, 0] and msgs[-1][4] == 0x2A
        ctl = [x for x in msgs if x[4] == 0x29 and x[5] == 0 and x[6] == 1 and x[7] == 0][0]
        assert bytes(ctl[8:-1]).decode() == "4004201\ta label fa\tLFO 1 Rate"
        assert all(b < 0x80 for x in msgs for b in x[1:-1])
        M.reset(cid)
        assert not M.is_edited(cid) and w.changed() == [cid]
        assert M.messages("00000000000000000000000000000000")[0][4] == 0x2B
    finally:
        M.USER_PATH = old


def test_uf8_answers_map_requests_and_flip_is_off_on_layer2_and_3():
    S = build()
    u = S["uf8"]
    sent = []
    u.midi = sent.append
    cid = b"56534558667350736572756D20320000"
    u.on_midi([0xF0, 0x7D, 0x55, 0x38, 0x28, 0] + list(cid) + [0xF7])
    cmds = [m[4] for m in sent]
    assert cmds[0] == 0x28 and cmds[-1] == 0x2A and 0x29 in cmds and 0x2D in cmds, cmds
    for layer in (2, 3):
        u.set_layer(layer)
        del sent[:]
        u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, 0x54, 0x00, 0x01, 0]))      # FLIP
        assert not sent, "FLIP went to Cubase on LAYER %d" % layer
    u.set_layer(1)
    del sent[:]
    u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, 0x54, 0x00, 0x01, 0]))
    u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, 0x54, 0x00, 0x00, 0]))
    assert sent, "FLIP should work on LAYER 1"


def test_layer3_vpot_and_key_ccs():
    S = build()
    u = S["uf8"]
    out = []
    u.cc_port.send = out.append
    u.set_layer(3)
    u.cc_vdef = [(74, "Bright")] + [(None, "")] * 7     # as if the profile gave them
    u.cc_kdef = [(64, "Sustain")] + [(None, "")] * 7
    try:
        u.on_uf8_frame(bytes([0xFF, 0x24, 0x02, 0x00, 0x03, 0]))       # V-Pot 1 +3
        u.on_uf8_frame(bytes([0xFF, 0x24, 0x02, 0x02, 0x02, 0]))       # V-Pot 3 +2: fine-tunes fader 3
        u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, 0x18, 0x00, 0x01, 0]))  # soft key 1
        u.on_uf8_frame(bytes([0xFF, 0x22, 0x03, 0x18, 0x00, 0x00, 0]))
        assert out[0][1:] == [74, 67], out
        assert out[1][1] == u.cc_def[2][0], out
        assert out[2][1:] == [64, 127], out
    finally:
        u.set_layer(1)
        u.cc_vdef, u.cc_kdef = [(None, "")] * 8, [(None, "")] * 8


def test_omnisphere_global_controls():
    """v0.20.1: Omnisphere 3 on its part-1 Global controls, not Quick Controls"""
    import json, os
    from harness import BRIDGE as _B
    d = json.load(open(os.path.join(os.path.dirname(_B), "library", "instrument_defaults.json")))
    m = d["84E8DE5F9255222296FAE4133C935A18"]
    assert m["faders_qc"] is False and m["profile"] == "Omnisphere"
    flt = [e["title"] if e else None for e in m["pages"][0]["faders"]]
    assert flt[:3] == ["1 Global Filt Cut", "1 Global Filt Res", "1 Global Filt Env"]
    env = [e["title"] for e in m["pages"][2]["faders"]]
    assert env[0] == "1 Global Amp Env Atk" and env[7] == "1 Global Flt Env Rls"
    every = [e["title"] for pg in m["pages"] for k in ("faders", "vpots", "keys") for e in pg[k] if e]
    assert all(not t[0] in "2345678" for t in every)            # part 1 only
    assert m["pages"][4]["keys"][0]["title"] == "1 Global Limiter"


def test_library_keeps_the_named_scan():
    from services.plugin_library import _better
    named = {"taken": "2026-12-16 13:04:57", "params": [[i, "x"] for i in range(194)]}
    bare = {"taken": "2026-12-16 17:37:07", "params": [[i, "x"] for i in range(10)]}
    assert _better(named, bare) and not _better(bare, named)
    a = {"taken": "2026-12-17", "params": [[1, "x"]] * 30}
    b = {"taken": "2026-12-16", "params": [[1, "x"]] * 32}
    assert _better(a, b)                                          # otherwise newest wins
