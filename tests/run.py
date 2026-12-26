#!/usr/bin/env python3
"""
Every test, no hardware or Cubase needed. Run before each release:

    python3 tests/run.py            all tests
    python3 tests/run.py fader      only tests whose name contains "fader"
    python3 tests/run.py --update   accept the current Cubase-script output as expected

Two kinds:
  py/test_*.py      the bridge's surfaces with fake USB (harness.py): asserts.
  js/cases/*.js     the Cubase scripts on a mock of the MIDI Remote API (js/mock.js) and the
                    plug-in scans in fixtures/. Each case's output is compared with
                    js/expected/<case>.txt; a difference fails until it is checked and
                    accepted with --update.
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
CASE_TRACKS = {"eq": "SSL 4K E;-"}


def script_for(case):
    if case.startswith("uc1"):
        unit = "UC1"
    elif case.startswith("uf1") or case in ("chsoft", "zones"):   # (uf1keycmds too)
        unit = "UF1"
    else:
        unit = "UF8"
    return os.path.join(SCRIPTS, "%s_Bridge" % unit, "Community_%s_Bridge.js" % unit)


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


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    match = args[0] if args else ""
    update = "--update" in sys.argv
    print("Cubase scripts built:")
    e, f = check_built()
    print("Bridge (Python):")
    a, b = run_py(match)
    a, b = a + e, b + f
    print("Cubase scripts (JavaScript):")
    c, d = run_js(match, update)
    print("\n%d passed, %d failed" % (a + c, b + d))
    os._exit(1 if b + d else 0)      # the surfaces' threads would keep the process alive


if __name__ == "__main__":
    main()
