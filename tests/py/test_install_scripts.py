"""The Cubase scripts: setup.sh copies them into Cubase's folder and gives each a second name in
cubase/Live/ (a hard link: Cubase doesn't follow symbolic links); the app then updates them
through those names, in place, without opening Documents. Copies in Community/ (before v0.82.1)
are taken away; a stale cubase/Live/ copy (v0.28.3) is replaced by a link; a broken link is said."""
import importlib.util
import os
import shutil
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def _mod(live):
    spec = importlib.util.spec_from_file_location("install_scripts_t", os.path.join(ROOT, "tools", "install_scripts.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    m.LIVE = live
    return m


def _poke(m, unit, text):
    """as if a new version changed one script: what install() would write"""
    real = m._rendered
    m._rendered = lambda u: (real(u) + text) if u == unit else real(u)
    return real


def test_hard_links():
    tmp = tempfile.mkdtemp()
    try:
        cubase, live = os.path.join(tmp, "Documents", "SSL Bridge"), os.path.join(tmp, "Live")
        os.makedirs(cubase)
        community = os.path.join(tmp, "Documents", "Community")   # where they were before v0.82.1
        for u in ("UF8", "UF1", "UC1"):
            os.makedirs(os.path.join(community, "%s_Bridge" % u))
            with open(os.path.join(community, "%s_Bridge" % u, "Community_%s_Bridge.js" % u), "w") as f:
                f.write("old")
        os.makedirs(os.path.join(community, "Someone_Else"))
        os.makedirs(os.path.join(live, "UF1_Bridge"))
        with open(os.path.join(live, "UF1_Bridge", "Community_UF1_Bridge.js"), "w") as f:
            f.write("stale v0.28.3 copy")
        m = _mod(live)
        assert not m.linked()
        assert sorted(m.link(cubase)) == ["UC1", "UF1", "UF8"] and m.linked()
        for u in ("UF8", "UF1", "UC1"):
            theirs = os.path.join(cubase, u, "SSL Bridge_%s.js" % u)
            assert os.path.samefile(theirs, m._live(u))
        assert os.listdir(community) == ["Someone_Else"]        # ours gone from there, nothing else
        os.remove(m._marker())                                  # links from before the move
        try:
            m.install()
            raise AssertionError("links to the old place should be said")
        except m.LinkBroken:
            pass
        assert m.link(cubase) == []
        assert m.link(cubase) == []                             # again: nothing to do
        theirs = os.path.join(cubase, "UF1", "SSL Bridge_UF1.js")
        real = _poke(m, "UF1", "\n// new version")
        m.DEFAULT = os.path.join(tmp, "nowhere")                # the app can't reach Documents
        assert m.install() == ["UF1"]                           # through the link, in place
        assert open(theirs).read().endswith("// new version") and os.path.samefile(theirs, m._live("UF1"))
        assert not os.path.exists(m.DEFAULT)
        assert m.install() == []
        m._rendered = real
        os.remove(theirs)                                       # something replaced Cubase's copy
        with open(theirs, "w") as f:
            f.write("other")
        try:
            m.install()
            raise AssertionError("a broken link should be said")
        except m.LinkBroken:
            pass
        assert m.link(cubase) == ["UF1"] and m.linked()         # ./setup.sh links it again
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def test_plain_copies():
    tmp = tempfile.mkdtemp()
    try:
        m = _mod(os.path.join(tmp, "Live"))
        assert sorted(m.install(tmp)) == ["UC1", "UF1", "UF8"] and m.install(tmp) == []
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
