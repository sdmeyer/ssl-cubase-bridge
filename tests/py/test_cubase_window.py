"""The MixConsole made Cubase's active window, on a Mac that isn't there (services/cubase_window.py)."""
from services import cubase_window as W

CUBASE, OURS = 40, 7


class FakeMac:
    def __init__(self, windows, trusted=True, stubborn=False, at=OURS):
        self.titles, self.ok, self.stubborn, self.now = list(windows), trusted, stubborn, at
        self.focus, self.did, self.held = windows[0] if windows else "", [], 0

    def trusted(self): return self.ok
    def ask(self): self.did.append("ask")
    def cubase(self): return CUBASE
    def front(self): return self.now

    def to_front(self, pid):
        self.now = pid
        self.did.append("front %d" % pid)

    def windows(self, pid):
        self.held += len(self.titles)
        return [(t, t) for t in self.titles]

    def let_go(self, ws): self.held -= len(ws)
    def focused(self, pid): return self.focus

    def raise_(self, w):
        self.did.append("raise " + w)
        if not self.stubborn:
            self.focus = w


def _try(m, opens=True):
    def open_it():
        m.did.append("open")
        if opens:
            m.titles.append("MixConsole - Song")
    return W.mixconsole_front(open_it, m)


def test_behind_closed_and_back():
    m = FakeMac(["Project - Song", "MixConsole - Song"])
    assert _try(m) == (True, "") and m.did == ["front 40", "raise MixConsole - Song"] and m.held == 0
    W.go_back(m)
    assert m.now == OURS
    m = FakeMac(["Project - Song"])                                # closed: opened by Cubase's command
    assert _try(m) == (True, "") and m.did == ["front 40", "open", "raise MixConsole - Song"] and m.held == 0
    m.now = 99                                                     # you went elsewhere meanwhile: left alone
    W.go_back(m)
    assert m.now == 99
    m = FakeMac(["MixConsole - Song", "Project - Song"], at=CUBASE)      # there already: nothing to do
    assert _try(m) == (True, "") and m.did == []
    W.refocus(m)
    assert m.did == ["raise Project - Song", "raise MixConsole - Song"] and m.held == 0
    W.go_back(m)
    assert m.now == CUBASE


def test_what_it_cant_tell_it_says():
    m = FakeMac(["Project - Song", "MixConsole - Song"], stubborn=True)
    assert _try(m) == (False, "") and m.did.count("raise MixConsole - Song") == 3 and m.held == 0
    W._asked = False
    m = FakeMac(["Project - Song"], trusted=False)                 # no permission: asked for once, and said
    assert _try(m) == (False, W.ALLOW) and _try(m) == (False, W.ALLOW) and m.did.count("ask") == 1
    W.go_back(m)
    assert m.now == CUBASE
