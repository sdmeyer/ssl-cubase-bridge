"""v0.18.0: more effects on the UC1 (ideas from Rea-Sixty's FX Learn): names tidied before
matching, EQ bands by position, gates, limiters, and input / output for everything else."""
import json
import os
import subprocess
import tempfile

from harness import BRIDGE
from services import plugin_auto

ROOT = os.path.dirname(BRIDGE)


def _uc1(name, params):
    """params: [(title, shown value)] -> the UC1 layout {knob: title}, kind"""
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False) as f:
        f.write(plugin_auto.engine_source())
    ins = [{"cid": "X", "name": name, "params": [[i + 1, t, v, "", False] for i, (t, v) in enumerate(params)]}]
    r = subprocess.run(["node", os.path.join(ROOT, "tools", "run_engine.js"), f.name, "insert"],
                       input=json.dumps(ins), capture_output=True, text=True)
    os.unlink(f.name)
    assert r.returncode == 0, r.stderr
    u = json.loads(r.stdout)["X"]["uc1"]
    titles = {i + 1: t for i, (t, _) in enumerate(params)}
    return u["kind"], {int(k): titles[v] for k, v in u["knobs"].items()}


def test_joined_up_names_and_hi_lo():
    kind, k = _uc1("Red EQ", [(n, "0") for n in ("HiPassFreq", "LowShelfFreq", "LowShelfGain", "LowMidFreq", "LowMidGain",
                                                  "HiMidFreq", "HiMidGain", "HiMidQ", "HiShelfFreq", "HiShelfGain")])
    assert kind == "cs" and k[1] == "HiPassFreq" and k[4] == "HiMidGain" and k[11] == "LowShelfGain", k


def test_left_of_a_pair_and_time_constant():
    kind, k = _uc1("Fairchild", [("L Input", "0"), ("L Thresh", "0"), ("L TimeCnst", "1"), ("L Output", "0"),
                                 ("R Input", "0"), ("R Thresh", "0"), ("R TimeCnst", "1"), ("R Output", "0")])
    assert kind == "bc" and k == {18: "L Thresh", 17: "L TimeCnst", 19: "L Output"}, k


def test_exact_names_beat_tidied_ones():
    kind, k = _uc1("Neve pre", [("Main Input Gain", "0"), ("Line Gain", "0"), ("HF Gain", "0"), ("LF Gain", "0")])
    assert k[12] == "Line Gain", k


def test_bands_by_position_and_switches():
    p = []
    for b in range(1, 25):
        p += [("Band %d Freq" % b, "1000"), ("Band %d Gain" % b, "0"), ("Band %d On/Off" % b, "On" if b <= 4 else "Off")]
    kind, k = _uc1("Big EQ", p)
    assert kind == "cs" and k[11] == "Band 1 Gain" and k[2] == "Band 4 Gain" and k[4] == "Band 3 Gain", k
    p = [(t, "Off" if "On/Off" in t else v) for t, v in p]                 # none on yet: bands 1-4
    assert _uc1("Big EQ", p)[1][2] == "Band 4 Gain"


def test_sidechain_eq_is_not_the_eq():
    kind, k = _uc1("Comp", [("Threshold", "0"), ("Attack", "1"), ("Release", "1"), ("Sidechain EQ Enabled", "Off"),
                            ("EQ 1 Gain", "0"), ("EQ 1 Freq", "100"), ("EQ 2 Gain", "0"), ("EQ 2 Freq", "1000")])
    assert kind == "bc" and k[18] == "Threshold", (kind, k)


def test_gate_limiter_and_io():
    kind, k = _uc1("X-Gate", [("Input Gain", "0"), ("Upper Threshold", "-40"), ("Max Gain Reduction", "40"),
                              ("Attack", "1"), ("Hold", "10"), ("Release", "100")])
    assert kind == "cs" and k == {12: "Input Gain", 25: "Upper Threshold", 26: "Max Gain Reduction", 24: "Hold", 23: "Release"}, k
    kind, k = _uc1("bx_limiter", [("Gain Boost", "0"), ("Threshold", "0"), ("Release", "1"), ("Mix", "100")])
    assert kind == "bc" and k[18] == "Threshold" and k[17] == "Release", k
    kind, k = _uc1("Tape", [("L Rec Level", "0"), ("R Rec Level", "0"), ("L Repro Level", "0"), ("Bias", "0")])
    assert kind == "cs" and k == {12: "L Rec Level", 22: "L Repro Level"}, k
    assert _uc1("Meter", [("Peak Hold", "On"), ("Scale", "1")])[0] == "other"
