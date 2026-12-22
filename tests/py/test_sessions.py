"""v0.20.0: session recording (bridge/ui/session.py) and how tools/demo_compose.py lines videos up."""
import gzip
import json
import os
import sys
import tempfile
import time

from harness import BRIDGE  # noqa: F401  (puts the bridge on the path)

ROOT = os.path.dirname(BRIDGE) if os.path.basename(BRIDGE) == "bridge" else BRIDGE
sys.path.insert(0, os.path.join(ROOT, "tools"))


def _session_mod(tmp):
    os.environ["SSL_BRIDGE_SESSIONS"] = tmp
    import importlib
    from ui import session
    importlib.reload(session)
    return session


def test_record_writes_changes_and_lists():
    from ui import mirror
    with tempfile.TemporaryDirectory() as tmp:
        S = _session_mod(tmp)
        S.start("test")
        for i in range(10):
            with mirror._lock:
                mirror.STATE["uf8"]["strips"][0]["fader"] = i / 10
                mirror._bump()
            time.sleep(0.04)
        st = S.stop()
        assert st["recording"] is False
        lst = S.sessions()
        assert len(lst) == 1
        name = lst[0]["name"]
        with gzip.open(S.session_file(name), "rt") as f:
            head = json.loads(f.readline())
            frames = [json.loads(l) for l in f]
        assert head["kind"] == "ssl-bridge-session"
        assert len(frames) >= 3
        assert frames[-1][1]["uf8"]["strips"][0]["fader"] == 0.9
        assert all(frames[i][0] <= frames[i + 1][0] for i in range(len(frames) - 1))


def test_session_names_are_checked():
    with tempfile.TemporaryDirectory() as tmp:
        S = _session_mod(tmp)
        assert S.session_file("../settings") is None
        assert S.session_file("nope") is None


def test_compose_reads_screen_recording_names():
    import demo_compose as D
    import datetime
    t = D.start_from_name("/x/Screen Recording 2026-12-21 at 12.30.02.mov")
    assert datetime.datetime.fromtimestamp(t).strftime("%Y-%m-%d %H:%M:%S") == "2026-12-21 12:30:02"
    t = D.start_from_name("Screen Recording 2026-12-21 at 1.30.02\u202fPM.mov")
    assert datetime.datetime.fromtimestamp(t).strftime("%H:%M:%S") == "13:30:02"
    assert D.start_from_name("demo.mov") is None


def test_compose_reads_tags():
    import demo_compose as D
    assert D.parse_iso("2026-12-21T17:30:02Z") == D.parse_iso("2026-12-21T12:30:02-0500")
    assert D.controllers_start({"comment": "ssl-bridge-session started=1798000000.250"}) == 1798000000.25
