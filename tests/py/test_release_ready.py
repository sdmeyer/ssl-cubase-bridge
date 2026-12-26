"""v0.34.0: the Cubase scripts' build check, settings layout versions, the update check and the
diagnostics' privacy."""
import json
import os
import tempfile
import time

from harness import build, BRIDGE  # noqa: F401
from services import scriptcheck
from ui import appinfo as A


def test_installed_scripts_carry_their_fingerprint():
    import sys
    sys.path.insert(0, os.path.join(os.path.dirname(BRIDGE), "tools"))
    import install_scripts as I
    for u in ("UF8", "UF1", "UC1"):
        text = I._rendered(u)
        sid = scriptcheck.script_id(text)
        assert sid and sid != "dev" and len(sid) == 10
        assert scriptcheck.fingerprint(text.replace(sid, "dev", 1)) == sid


def test_script_reports_are_compared():
    S = build()
    scriptcheck.reset()
    exp = scriptcheck.expected()
    assert scriptcheck.status()["UF8"] == "none"
    good = [ord(c) for c in exp["UF8"]]
    S["uf8"].on_sysex([0xF0, 0x7D, 0x55, 0x38, 0x7E, 0] + good + [0xF7])
    assert scriptcheck.status()["UF8"] == "ok"
    S["uf1"].on_sysex([0xF0, 0x7D, 0x55, 0x46, 0x7E] + [ord(c) for c in "0123456789"] + [0xF7])
    assert scriptcheck.status()["UF1"] == "old"
    # a script from before v0.34.0 says nothing about its build: old once the grace time is up
    S["uc1"].on_sysex([0xF0, 0x7D, 0x55, 0x43, 0x7F, 0xF7])
    assert scriptcheck.status()["UC1"] == "none"
    scriptcheck._heard["UC1"] -= scriptcheck.GRACE + 1
    assert scriptcheck.status()["UC1"] == "old"
    scriptcheck.reset()


def test_settings_migrate_with_a_backup():
    from core import settings as ST
    with tempfile.TemporaryDirectory() as d:
        old_path = ST.PATH
        ST.PATH = os.path.join(d, "settings.json")
        try:
            with open(ST.PATH, "w") as f:
                json.dump({"lights": {"brightness": "dim"}}, f)
            cfg = ST.load()
            assert cfg["version"] == ST.SCHEMA and cfg["lights"]["brightness"] == "dim"
            assert os.path.exists(ST.PATH + ".v0.bak")
            with open(ST.PATH) as f:
                assert json.load(f)["version"] == ST.SCHEMA
            with open(ST.PATH, "w") as f:            # a newer version's file: left alone
                json.dump({"version": ST.SCHEMA + 5}, f)
            _, changed = ST.migrate({"version": ST.SCHEMA + 5})
            assert not changed
        finally:
            ST.PATH = old_path


def test_versions_and_update_check():
    assert A.newer("v0.34.1", "0.34.0") and not A.newer("v0.34.0", "0.34.0") and not A.newer("v1.0", "0.34.0")
    assert A.newer("v1.0.0", "0.99.9")
    old_state = A.STATE_FILE
    t0 = 10 * A.DAY
    with tempfile.TemporaryDirectory() as d:
        A.STATE_FILE = os.path.join(d, "update.json")
        calls = []

        def fetch():
            calls.append(1)
            return {"tag": "v9.0.0", "url": "https://example.invalid/r", "name": "v9.0.0", "notes": ""}
        A.check_updates(True, fetch=fetch, now=t0)
        A.check_updates(True, fetch=fetch, now=t0 + 1000)          # within a day: no second request
        assert len(calls) == 1
        A.check_updates(False, fetch=fetch, now=t0 + A.DAY * 2)   # turned off: none
        assert len(calls) == 1
        n = A.update_notice("0.34.0", True)
        assert n and n["kind"] == "update" and "v9.0.0" in n["text"]
        assert A.update_notice("0.34.0", False) is None

        def offline():
            raise OSError("no network")
        st = A.check_updates(True, fetch=offline, now=t0 + A.DAY * 3)
        assert st["latest"]["tag"] == "v9.0.0"                # keeps what it knew
    A.STATE_FILE = old_state


def test_notices():
    st = {"bridge": {"version": "0.34.0", "started": time.time() - 60}, "uf8": {"online": True},
          "uf1": {"online": True}, "cubase": {"scripts": {"UF8": "old", "UF1": "ok"}}}
    A._ever_online.clear()
    ids = [n["id"] for n in A.notices(st, True, False, True, "0.34.0", False)]
    assert ids == ["reload"]
    st["uf1"]["online"] = False
    st["cubase"]["scripts"] = {"UF8": "ok", "UF1": "ok"}
    ns = A.notices(st, True, True, True, "0.35.0", False)
    ids = [n["id"] for n in ns]
    assert ids == ["ssl360", "bridgeversion", "unplugged"] and "UF1" in ns[2]["text"]


def test_diagnostics_leave_out_personal_things():
    home, user = "/Users/janedoe", "janedoe"
    lines = ["2026-12-26 10:00:00 UF8: opened (serial ABC123XYZ, firmware rev 0102)",
             "2026-12-26 10:00:01 UF8: scanning plug-ins on track 'Jane vocal take' ...",
             "2026-12-26 10:00:02 settings: re-read /Users/janedoe/ssl-cubase-bridge/settings.json",
             "2026-12-26 10:00:03 UF8 IN  22 03 20 00 01",
             "2026-12-26 10:00:04 MIDI  Cubase -> UF8 Bridge  F0 7D",
             "2026-12-26 10:00:05 UC1 presets: no SSL plug-in connected for 'Lead Vox' (comp)",
             "2026-12-26 10:00:06 tick error: 'Bass DI' not found"]
    out = [l for l in (A.sanitize_line(x, home, user) for x in lines) if l]
    text = "\n".join(out)
    for bad in ("ABC123XYZ", "Jane", "janedoe", "Lead Vox", "Bass DI", "22 03 20"):
        assert bad not in text, bad
    assert "~/ssl-cubase-bridge/settings.json" in text and "serial \u2026" in text


def test_release_notes_come_from_the_changelog():
    import sys
    sys.path.insert(0, os.path.join(os.path.dirname(BRIDGE), "tools"))
    import release_notes as R
    text = "# Changelog\n\n- v1.2.0: New thing that needs Reload Scripts in\n  Cubase.\n- v1.1.0: Old.\n"
    assert R.entry("v1.2.0", text) == "New thing that needs Reload Scripts in Cubase."
    assert R.entry("1.1.0", text) == "Old."
    assert "Reload Scripts (the app reminds you)" in R.notes("v1.2.0", text)
