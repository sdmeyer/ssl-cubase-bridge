"""Undo and Redo on the mapping pages: value by value, a page's own steps, nothing of anyone else's."""
import json
import os
import shutil
import tempfile

from core import paths
from services import undo as U

CID = "0" * 31 + "A"
OTHER = "0" * 31 + "B"


def _files(fn):
    was, tmp = paths.ROOT, tempfile.mkdtemp()
    paths.ROOT = tmp
    for d in (U._done, U._undone):
        for s in d:
            del d[s][:]
    try:
        fn(lambda n, d: json.dump(d, open(os.path.join(tmp, n), "w")), lambda n: json.load(open(os.path.join(tmp, n))))
    finally:
        paths.ROOT = was
        shutil.rmtree(tmp)


def test_undo_and_redo():
    def go(put, get):
        put("maps.json", {CID: {"uc1": {"3": [7, "Gain"]}}})
        with U.step("plugins"):
            put("maps.json", {CID: {"uc1": {"3": [8, "Freq"], "4": [9, "Q"]}}})
        put("maps.json", {CID: {"uc1": {"3": [8, "Freq"], "4": [9, "Q"]}, "uf8": {"0": [1, "x"]}}, OTHER: {"name": "learned"}})
        assert U.state("plugins") == {"undo": 1, "redo": 0} and U.state("keys")["undo"] == 0
        assert U.move("plugins") == [CID]
        assert get("maps.json") == {CID: {"uc1": {"3": [7, "Gain"]}, "uf8": {"0": [1, "x"]}}, OTHER: {"name": "learned"}}      # learn mode's stays
        assert U.state("plugins") == {"undo": 0, "redo": 1} and U.move("plugins") == []
        U.move("plugins", redo=True)
        assert get("maps.json")[CID]["uc1"] == {"3": [8, "Freq"], "4": [9, "Q"]}
        put("maps.json", {CID: {"uc1": {"3": [5, "taught since"], "4": [9, "Q"]}}})
        try:
            U.move("plugins")
            assert False, "undid someone else's change"
        except U.Changed:
            pass
        assert get("maps.json")[CID]["uc1"]["3"] == [5, "taught since"] and U.state("plugins")["undo"] == 0
    _files(go)


def test_a_new_change_ends_redo_and_steps_are_capped():
    def go(put, get):
        for n in range(U.STEPS + 5):
            with U.step("keys"):
                put("settings.json", {"surfaces": {"uf8": {"banks": n}}, "mine": 1})
        assert U.state("keys")["undo"] == U.STEPS
        U.move("keys")
        assert get("settings.json") == {"surfaces": {"uf8": {"banks": U.STEPS + 3}}, "mine": 1} and U.state("keys")["redo"] == 1
        with U.step("keys"):
            put("settings.json", {"surfaces": {"uf8": {"banks": "new"}}, "mine": 1})
        assert U.state("keys")["redo"] == 0
        with U.step(None):                                       # not a mapping page: nothing kept
            put("settings.json", {"mine": 2})
        with U.step("midicc"):                                   # nothing changed: no step
            pass
        assert U.state("midicc") == {"undo": 0, "redo": 0} and U.state("keys")["undo"] == U.STEPS
    _files(go)
