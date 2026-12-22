"""v0.19.7: the Spitfire profile's V-Pots carry the mic / mix levels (Spitfire's own player CCs);
settings saved before that get them while their V-Pots were never set, and a choice made since stays."""
from harness import BRIDGE  # noqa: F401  (puts the bridge on the path)
from core import settings as S

MICS = [24, 25, 26, 27, 22, 23, 20, 10]


def test_default_spitfire_vpots():
    c = S.controls_for({"profile": "Spitfire", "controls": {}}, "Spitfire")
    assert [e[0] for e in c["vpots"]] == MICS
    assert c["vpots"][0][1] == "Close" and c["vpots"][3][1] == "Ambient"


def test_old_saved_empty_row_gets_defaults():
    o = {"controls": {"Spitfire": {"vpots": [[None, ""]] * 8, "keys": [[None, ""]] * 8}}}
    assert [e[0] for e in S.controls_for(o, "Spitfire")["vpots"]] == MICS


def test_users_choice_stays():
    mine = [[30, "Mine"]] + [[None, ""]] * 7
    o = {"controls": {"Spitfire": {"vpots": mine, "keys": [[None, ""]] * 8}}}
    assert S.controls_for(o, "Spitfire")["vpots"] == mine
    cleared = {"controls": {"Spitfire": {"vpots": [[None, ""]] * 8, "keys": [[None, ""]] * 8, "set": True}}}
    assert all(e[0] is None for e in S.controls_for(cleared, "Spitfire")["vpots"])


def test_other_profiles_untouched():
    assert not S.controls_for({"controls": {}}, "General").get("vpots")
