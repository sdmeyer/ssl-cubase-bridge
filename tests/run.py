#!/usr/bin/env python3
"""
Every test, no hardware or Cubase needed. Run before each release:

    python3 tests/run.py            all tests
    python3 tests/run.py fader      only tests whose name contains "fader"
    python3 tests/run.py --update   accept the current Cubase-script output as expected
    python3 tests/run.py --ui       the app's pages in a browser too (tests/ui/pages.py)

Three kinds:
  py/test_*.py      the bridge's surfaces with fake USB (harness.py): asserts.
  js/cases/*.js     the Cubase scripts on a mock of the MIDI Remote API (js/mock.js) and the
                    plug-in scans in fixtures/. Each case's output is compared with
                    js/expected/<case>.txt; a difference fails until it is checked and
                    accepted with --update.
  ui/pages.py       the app's pages in Chrome, with Playwright, in a temporary copy of the project.
"""
import difflib
import glob
import importlib
import os
import shutil
import subprocess
import sys
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SCRIPTS = os.path.join(ROOT, "cubase", "Community")
TRACKS = "SSL Native Channel Strip 2,SSL Native Bus Compressor 2;SSL 4K G"   # two tracks
CASE_TRACKS = {"buscomp": "SSL 4K G,SSL Native Bus Compressor 2,SSL 4K E,SSL Native Bus Compressor 2;SSL Native Bus Compressor 2",
               "uc1pair": "SSL 4K G,SSL Native Bus Compressor 2,SSL 4K E,SSL Native Bus Compressor 2;SSL Native Bus Compressor 2",
               "uc1dyn": "-;-", "focus": "SSL 4K G,-,SSL Native Bus Compressor 2,SSL 4K G;-",
               "sendbank": "SSL 4K G,-,-,-,-,-,-,-,-,SSL Native Bus Compressor 2;SSL 4K G", "sendbank8": "SSL 4K G,-,-,-,-,-,-,-,-,SSL Native Bus Compressor 2;SSL 4K G",
               "copyspill": "SSL 4K G,-;SSL 4K G,SSL 4K E",
               "eq": "SSL 4K E;-", "mixmore": "SSL 4K G,SSL Native Channel Strip 2;-"}


def script_for(case):
    if case.startswith("uc1"):
        unit = "UC1"
    elif case.startswith("uf1") or case in ("chsoft", "zones"):   # (uf1keycmds too)
        unit = "UF1"
    else:
        unit = "UF8"
    return os.path.join(SCRIPTS, "%s_Bridge" % unit, "Community_%s_Bridge.js" % unit)


# the tests' own key (core/key.py), never the real one
if "SSL_BRIDGE_KEY" not in os.environ:
    import tempfile
    os.environ["SSL_BRIDGE_KEY"] = os.path.join(tempfile.mkdtemp(), "key")


def check_built():
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "build_scripts.py"), "--check"],
                       capture_output=True, text=True)
    print(("  ok    built scripts match cubase/src and bridge/ui/web/src" if r.returncode == 0 else
           "  FAIL  " + (r.stderr or r.stdout).strip()))
    return (1, 0) if r.returncode == 0 else (0, 1)


def run_py(match):
    sys.path.insert(0, os.path.join(HERE, "py"))
    ok = fail = 0
    for path in sorted(glob.glob(os.path.join(HERE, "py", "test_*.py"))):
        mod = importlib.import_module(os.path.basename(path)[:-3])
        for name in sorted(n for n in dir(mod) if n.startswith("test_")):
            full = "%s.%s" % (mod.__name__, name)
            if match and match not in full:
                continue
            try:
                getattr(mod, name)()
                ok += 1
                print("  ok    %s" % full)
            except Exception:
                fail += 1
                print("  FAIL  %s\n%s" % (full, traceback.format_exc()))
    return ok, fail


def run_js(match, update):
    if not shutil.which("node"):
        print("  skip  Cubase-script tests: node is not installed")
        return 0, 0
    ok = fail = 0
    for path in sorted(glob.glob(os.path.join(HERE, "js", "cases", "*.js"))):
        case = os.path.basename(path)[:-3]
        if match and match not in case:
            continue
        r = subprocess.run(["node", os.path.join(HERE, "js", "mock.js"), script_for(case), case,
                            CASE_TRACKS.get(case, TRACKS)], capture_output=True, text=True, timeout=60)
        out = r.stdout + r.stderr
        exp_path = os.path.join(HERE, "js", "expected", case + ".txt")
        if update or not os.path.exists(exp_path):
            with open(exp_path, "w") as f:
                f.write(out)
            ok += 1
            print("  saved %s" % case)
            continue
        with open(exp_path) as f:
            exp = f.read()
        if out == exp:
            ok += 1
            print("  ok    js/%s" % case)
        else:
            fail += 1
            diff = "".join(list(difflib.unified_diff(exp.splitlines(True), out.splitlines(True),
                                                     "expected", "now"))[:40])
            print("  FAIL  js/%s\n%s" % (case, diff))
    return ok, fail


def run_ui():
    """in a copy, so your settings, maps and scans stay out of it"""
    import tempfile
    tmp = tempfile.mkdtemp(prefix="ssl-bridge-ui-")
    try:
        for d in ("bridge", "cubase", "library", "tests", "tools"):
            shutil.copytree(os.path.join(ROOT, d), os.path.join(tmp, d), ignore=shutil.ignore_patterns(
                "__pycache__", "Live", "*.bak"))
        r = subprocess.run([sys.executable, os.path.join(tmp, "tests", "ui", "pages.py")], capture_output=True,
                           text=True, timeout=600)
        lines = r.stdout.splitlines()
        last = [l for l in lines if l.startswith("UI ")]
        print("\n".join(l for l in lines if not l.startswith("UI ") and not l[:4].isdigit()))
        if not last:
            print("  FAIL  the app's pages: the run stopped\n" + r.stderr[-2000:])
            return 0, 1
        return tuple(int(x) for x in last[-1].split()[1:3])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    match = args[0] if args else ""
    update = "--update" in sys.argv
    print("Cubase scripts built:")
    e, f = check_built()
    if "--ui" in sys.argv:           # before the bridge's tests: they hold the mirror's port from then on
        print("The app's pages (browser):")
        x, y = run_ui()
        e, f = e + x, f + y
    print("Bridge (Python):")
    a, b = run_py(match)
    a, b = a + e, b + f
    print("Cubase scripts (JavaScript):")
    c, d = run_js(match, update)
    print("\n%d passed, %d failed" % (a + c, b + d))
    os._exit(1 if b + d else 0)      # the surfaces' threads would keep the process alive


if __name__ == "__main__":
    main()
