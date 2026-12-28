"""The app's command browser: every Cubase command, read from Cubase's Key Commands file."""
import os

from harness import BRIDGE
from services import cubase_commands as C

SAMPLE = os.path.join(os.path.dirname(BRIDGE), "tests", "fixtures", "key_commands_sample.xml")


def _with(path, fn):
    was = os.environ.get("CUBASE_KEY_COMMANDS")
    os.environ["CUBASE_KEY_COMMANDS"] = path
    try:
        return fn()
    finally:
        if was is None:
            del os.environ["CUBASE_KEY_COMMANDS"]
        else:
            os.environ["CUBASE_KEY_COMMANDS"] = was


def test_reads_cubase_file():
    d = _with(SAMPLE, lambda: C.catalogue([("Transport", "Start")]))
    assert d["source"] and d["count"] == 5, d                                   # its four, and the bridge's own
    edit = [c for c in d["categories"] if c["name"] == "Edit"][0]["commands"]
    assert edit[0] == ["Undo", ["Command+Z"]] and edit[1] == ["Open Key Editor", ["Command+E", "Control+Shift+0"]], edit
    assert "Empty" not in [c["name"] for c in d["categories"]]                  # a category with no commands
    assert d["macros"] == {"Tidy Up": ["Edit / Select All", "Edit / Glue"]}
    assert d["common"] == [["Transport", "Start"]]


def test_without_cubase_file():
    d = _with("/nonexistent/Key Commands.xml", lambda: C.catalogue([("Transport", "Start"), ("Edit", "Undo")]))
    assert d["source"] is None and d["count"] == 3
    assert {c["name"] for c in d["categories"]} == {"Transport", "Edit", "SSL Bridge"}


def test_shipped_names_are_cubase_names():
    """the starting banks and the short list use names a Cubase 16 Key Commands file has (as checked
    against one); these were wrong before"""
    from services import surface_config as SC
    names = {tuple(c) for c in SC.COMMON}
    for b in SC.DEFAULT_BANKS:
        for k in b["keys"]:
            for f in ("press", "shift"):
                if k.get(f):
                    names.add(tuple(k[f]["cubase"]))
    for wrong in [("Transport", "Punch In"), ("Transport", "To Project Start"), ("Transport", "To Project End"),
                  ("Media", "Open Pool"), ("Project", "Add Track"), ("Quantize Category", "Quantize")]:
        assert wrong not in names, wrong
    assert ("Transport", "Auto Punch In") in names and ("Transport", "Return to Zero") in names
