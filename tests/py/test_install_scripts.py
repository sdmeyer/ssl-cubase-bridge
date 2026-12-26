"""Cubase's script folders link to cubase/Live/ (setup.sh, tools/install_scripts.py --link), so the
SSL Bridge app updates the scripts there without writing in Documents; an older install's copy
is moved aside, not left for Cubase to load twice; --unlink goes back to plain copies."""
import importlib.util
import os
import shutil
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))


def _mod(live):
    spec = importlib.util.spec_from_file_location("install_scripts_t", os.path.join(ROOT, "tools", "install_scripts.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    m.LIVE, m.LINKED = live, os.path.join(live, ".linked")
    return m


def test_link_install_unlink():
    tmp = tempfile.mkdtemp()
    try:
        cubase, live = os.path.join(tmp, "Documents", "Community"), os.path.join(tmp, "Live")
        os.makedirs(os.path.join(cubase, "UF8_Bridge"))
        with open(os.path.join(cubase, "UF8_Bridge", "Community_UF8_Bridge.js"), "w") as f:
            f.write("// an older copy")
        m = _mod(live)
        assert not m.linked()
        assert sorted(m.link(cubase)) == ["UC1", "UF1", "UF8"] and m.linked()
        for u in ("UF8", "UF1", "UC1"):
            place = os.path.join(cubase, "%s_Bridge" % u)
            assert os.path.islink(place) and os.path.realpath(place) == os.path.realpath(os.path.join(live, "%s_Bridge" % u))
            assert os.path.getsize(os.path.join(place, "Community_%s_Bridge.js" % u)) > 1000   # Cubase reads it through the link
        assert os.listdir(os.path.join(live, ".replaced"))                                      # the old copy, kept aside
        assert m.link(cubase) == []                                                            # again: nothing to do
        js = os.path.join(live, "UF1_Bridge", "Community_UF1_Bridge.js")
        with open(js, "w") as f:
            f.write("stale")
        os.chmod(cubase, 0o500)                                                                # Documents off-limits, as for the app
        try:
            assert m.install() == ["UF1"]                                                      # written in cubase/Live/ only
        finally:
            os.chmod(cubase, 0o700)
        assert open(os.path.join(cubase, "UF1_Bridge", "Community_UF1_Bridge.js")).read() != "stale"
        m.unlink(cubase)
        assert not m.linked() and not os.path.islink(os.path.join(cubase, "UF8_Bridge"))
        assert os.path.isfile(os.path.join(cubase, "UF8_Bridge", "Community_UF8_Bridge.js"))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
