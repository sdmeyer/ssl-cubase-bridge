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
        assert st["latest"]["tag"] == "v9.0.0" and st["failed"]   # keeps what it knew, and says so
        n = len(calls)
        A.check_updates(True, fetch=fetch, now=t0 + A.DAY * 3 + 600)      # not at once again
        assert len(calls) == n
        st = A.check_updates(True, fetch=fetch, now=t0 + A.DAY * 3 + 3700)   # within the hour
        assert len(calls) == n + 1 and not st.get("failed")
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


def test_diagnostics_only_copy_lines_known_to_be_safe():
    T = "2026-12-26 10:00:00 "
    keep = ["SSL Cubase bridge 0.34.1 starting (uc1, uf1, uf8)",
            "UF8: opened (serial ABC123XYZ, firmware rev 0102)",
            "UF1: lost ([Errno 19] No such device (it may have been disconnected))".replace(" (it may have been disconnected)", ""),
            "UF8: not connected (will keep looking)",
            "settings: re-read /Users/janedoe/ssl-cubase-bridge/settings.json",
            "tick error: 'Bass DI' not found"]
    drop = ["UF8: scan saved (3 plug-ins): /Users/janedoe/ssl-cubase-bridge/scans/2026-12-26 100000 Bass DI.txt",
            "UF8: scanning plug-ins on track 'Bass DI' ...",
            "UF8: Bass DI is played by MIDI CC: LAYER 3",
            "UF8: soft-key bank Bass DI",
            "UF8 script: Bass DI",
            "UC1: bus comp stays on 'Bass DI'",
            "SSL plug-in meters: Channel Strip on 'Bass DI' connected",
            "maps: Bass DI uc1 3 = Drive",
            "user keys: Bass DI: bad shortcut",
            "UF8 IN  22 03 20 00 01",
            "session: recording /Users/janedoe/Bass DI.ssls",
            "a line nobody has thought of yet: Bass DI"]
    got = [A.sanitize_line(T + x) for x in keep]
    assert all(got), got
    assert [A.sanitize_line(T + x) for x in drop] == [None] * len(drop)
    text = "\n".join(got)
    for bad in ("ABC123XYZ", "janedoe", "Bass DI", "/Users"):
        assert bad not in text, bad
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "log")
        with open(p, "w") as f:
            f.write("\n".join(T + x for x in keep + drop) + "\nTraceback Bass DI\n")
        tail = A.log_tail(p)
    assert len(tail) == len(keep) + 1 and "13 other lines" in tail[-1]


def test_reload_note_waits_until_the_scripts_are_installed():
    """git pull with the bridge still running: reloading can't help until they're installed"""
    import sys
    sys.path.insert(0, os.path.join(os.path.dirname(BRIDGE), "tools"))
    import install_scripts as I
    old_live = I.LIVE
    with tempfile.TemporaryDirectory() as d:
        cub, I.LIVE = os.path.join(d, "Cubase"), os.path.join(d, "Live")
        rendered = I._rendered
        try:
            I.link(cub)
            scriptcheck.reset()
            before = scriptcheck.expected()["UF8"]
            scriptcheck.report("UF8", before)
            assert scriptcheck.status(["UF8"]) == {"UF8": "ok"}
            I._rendered = lambda u: scriptcheck.stamp(rendered(u).replace(scriptcheck.script_id(rendered(u)), "dev", 1) + "// new\n")
            scriptcheck._expected["at"] = -99
            scriptcheck.expected()
            scriptcheck._behind["UF8"] -= scriptcheck.SETTLE + 1
            assert scriptcheck.status(["UF8"]) == {"UF8": "install"}
            assert I.install() == ["UF8", "UC1", "UF1"]             # Start, or reopening the app
            scriptcheck._expected["at"] = -99
            assert scriptcheck.status(["UF8"]) == {"UF8": "old"}      # now reloading helps
            scriptcheck.report("UF8", scriptcheck.expected()["UF8"])
            assert scriptcheck.status(["UF8"]) == {"UF8": "ok"}
        finally:
            I.LIVE, I._rendered = old_live, rendered
            scriptcheck.reset()
    st = {"bridge": {"version": "0.34.1", "started": time.time() - 60}, "uf8": {"online": True},
          "cubase": {"scripts": {"UF8": "install"}}}
    A._ever_online.clear()
    assert [n["id"] for n in A.notices(st, True, False, True, "0.34.1", False)] == ["install"]
    assert [n["id"] for n in A.notices(st, True, False, True, "0.34.2", False)] == ["bridgeversion"]


def test_a_mistake_in_settings_is_never_saved_over():
    import app
    from core import paths, settings as ST
    old_path, old_fn, old_set, old_m = ST.PATH, app._settings_path, ST.SETTINGS, ST._mtime[0]
    with tempfile.TemporaryDirectory() as d:
        ST.PATH = os.path.join(d, "settings.json")
        app._settings_path = lambda: ST.PATH
        bad = '{\n "user_keys": {"bank1": [{"label": "MINE"}]},\n}'
        try:
            with open(ST.PATH, "w") as f:
                f.write(bad)
            for save in (lambda: app.save_cc_layer({"profile": "Spitfire"}),
                         lambda: ST.put_section("layers", "keys", ["daw", "midicc", "instruments"])):
                try:
                    save()
                    raise AssertionError("saved over it")
                except ST.Broken as e:
                    assert "(line " in str(e)
            ST._mtime[0] = -1.0
            keep = ST.SETTINGS
            assert ST.reload_if_changed() is False and ST.SETTINGS is keep   # in use: unchanged
            with open(ST.PATH) as f:
                assert f.read() == bad
            n = A.notices({}, False, False, None, "0.34.1", False, ST.problem())
            assert n[0]["id"] == "settings"
            # the other stores: a copy is kept before a new one is written
            p = os.path.join(d, "maps.json")
            with open(p, "w") as f:
                f.write("{oops")
            paths.write_json(p, {"a": 1})
            baks = [x for x in os.listdir(d) if x.startswith("maps.json.broken-")]
            assert len(baks) == 1
        finally:
            ST.PATH, app._settings_path, ST.SETTINGS, ST._mtime[0] = old_path, old_fn, old_set, old_m


def test_stop_only_finds_the_bridge():
    import subprocess
    import sys
    import app
    old = app.BRIDGE_LOCK
    with tempfile.TemporaryDirectory() as d:
        app.BRIDGE_LOCK = os.path.join(d, "lock")
        fake = os.path.join(d, "ssl_bridge.py")
        with open(fake, "w") as f:
            f.write("import time; time.sleep(30)\n")
        editor = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)", "bridge/ssl_bridge.py"])
        bridge = subprocess.Popen([sys.executable, fake])
        plain = subprocess.Popen(["sleep", "30"])
        try:
            assert app.other_bridge() is None            # no lock file: the "editor" isn't the bridge
            for pid, want in ((bridge.pid, bridge.pid), (plain.pid, None)):   # a stale pid, reused
                with open(app.BRIDGE_LOCK, "w") as f:
                    f.write(str(pid))
                assert app.other_bridge() == want
        finally:
            app.BRIDGE_LOCK = old
            for p in (editor, bridge, plain):
                p.kill()
                p.wait()


def test_release_notes_come_from_the_changelog():
    import sys
    sys.path.insert(0, os.path.join(os.path.dirname(BRIDGE), "tools"))
    import release_notes as R
    text = "# Changelog\n\n- v1.2.0: New thing that needs Reload Scripts in\n  Cubase.\n- v1.1.0: Old.\n"
    assert R.entry("v1.2.0", text) == "New thing that needs Reload Scripts in Cubase."
    assert R.entry("1.1.0", text) == "Old."
    assert "Reload Scripts (the app reminds you)" in R.notes("v1.2.0", text)


def test_release_versions_must_agree():
    import sys
    sys.path.insert(0, os.path.join(os.path.dirname(BRIDGE), "tools"))
    import check_release as C
    assert C.problems() == []
    v = C.versions()["bridge/ssl_bridge.py"]
    assert C.problems("v" + v) == [] and len(C.problems("v99.0.0")) == 3


def test_the_window_opens_filling_the_screen_above_the_dock():
    import sys
    import types
    import app
    got = []
    screen = types.SimpleNamespace(visibleFrame=lambda: "between menu bar and Dock")
    native = types.SimpleNamespace(screen=lambda: screen, setFrame_display_=lambda f, d: got.append(f))
    helper = types.SimpleNamespace(callAfter=lambda f: f())
    old = sys.modules.get("PyObjCTools")
    sys.modules["PyObjCTools"] = types.SimpleNamespace(AppHelper=helper)
    try:
        app._maximize(types.SimpleNamespace(native=native))
    finally:
        sys.modules.pop("PyObjCTools")
        if old:
            sys.modules["PyObjCTools"] = old
    assert got == ["between menu bar and Dock"]


def test_the_bridge_starts_with_the_app_unless_it_runs_or_you_said_no():
    import app
    did = []
    keep = app.start, app.running, app.refresh_scripts, app.load_prefs
    app.start = lambda: did.append("start") or ""
    app.refresh_scripts = lambda: did.append("scripts") or []
    try:
        for prefs, runs, want in (({}, False, "start"), ({}, True, "start"),          # start() leaves a running one alone
                                  ({"autostart": False}, False, "scripts"), ({"autostart": True}, False, "start")):
            del did[:]
            app.load_prefs, app.running = (lambda p=prefs: p), (lambda r=runs: r)
            app.at_launch()
            assert did == [want], (prefs, runs, did)

        def broken():
            raise OSError("no")
        app.start = broken
        app.at_launch()                          # says so; the app still opens
    finally:
        app.start, app.running, app.refresh_scripts, app.load_prefs = keep


def test_start_leaves_a_running_bridge_alone():
    import app
    keep = app.running, app.refresh_scripts, app.subprocess.Popen
    app.running, app.refresh_scripts = (lambda: True), (lambda: [])
    calls = []
    app.subprocess.Popen = lambda *a, **k: calls.append(a)
    try:
        assert "already running" in app.start() and not calls
    finally:
        app.running, app.refresh_scripts, app.subprocess.Popen = keep
