"""The Cubase scripts are copied into Cubase's folder (tools/install_scripts.py, setup.sh); a link
left there by v0.28.3 (Cubase can't load scripts through one) becomes a real folder again."""
import importlib.util
import os
import shutil
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def test_copies_and_links_replaced():
    spec = importlib.util.spec_from_file_location("install_scripts_t", os.path.join(ROOT, "tools", "install_scripts.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    tmp = tempfile.mkdtemp()
    try:
        cubase, live = os.path.join(tmp, "Community"), os.path.join(tmp, "Live", "UF8_Bridge")
        os.makedirs(cubase)
        os.makedirs(live)
        os.symlink(live, os.path.join(cubase, "UF8_Bridge"))
        assert sorted(m.install(cubase)) == ["UC1", "UF1", "UF8"]
        for u in ("UF8", "UF1", "UC1"):
            place = os.path.join(cubase, "%s_Bridge" % u)
            assert os.path.isdir(place) and not os.path.islink(place)
            assert os.path.getsize(os.path.join(place, "Community_%s_Bridge.js" % u)) > 1000
        assert os.listdir(live) == []                     # nothing written through the old link
        assert m.install(cubase) == []                    # again: unchanged
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
