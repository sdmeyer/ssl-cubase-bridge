#!/usr/bin/env python3
"""
The app's pages in a real browser, against the real bridge with simulated controllers.

    python3 tests/run.py --ui             these too (needs Playwright and Chrome)

run.py copies the project to a temporary folder and runs this there, so your settings, maps and
scans are never touched. It uses the mirror's port, 8760: stop the bridge first. Without
Playwright, Chrome or the port the tests are skipped; in GitHub's checks (SSL_BRIDGE_UI=must)
that fails instead.
"""
import os
import re
import sys
import tempfile
import threading
import time
import traceback
from http.server import ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "tests", "py"))
from harness import build, sx  # noqa: E402
import app  # noqa: E402
from ui import appinfo, mirror  # noqa: E402

SETTINGS = os.path.join(ROOT, "settings.json")
NAMES = ["Kick", "Snare", "Bass", "Guitar", "Keys", "Vocal", "Pads", "Mix Bus"]
to_cubase = []
errors = []


def T(t):
    return [ord(c) for c in t]


def wait(what, fn, secs=6):
    end = time.time() + secs
    while time.time() < end:
        if fn():
            return
        PAGE.wait_for_timeout(50)
    raise AssertionError("never happened: " + what)


def box(value):
    """the text box that holds this value now (or None)"""
    for b in PAGE.locator("input").all():
        if b.is_visible() and b.get_attribute("type") in (None, "text", "number") and b.input_value() == value:
            return b
    return None


def world():
    """a little Cubase: eight tracks, an insert on, one off"""
    S = build()
    u = S["uf8"]
    u.midi = lambda m: to_cubase.append(list(m))
    for s, n in enumerate(NAMES):
        u.on_midi(sx(0x38, 0x01, s, *T(n)))
        u.on_midi(sx(0x38, 0x39, s, *T(n)))
        u.on_midi(sx(0x38, 0x02, s, 127, 20 + 10 * s, 10, 1))
        u.on_midi(sx(0x38, 0x50, s, 0, 96, 0, *T("-3.0")))
        rows = ["0~strip~1~1~Cubase Channel~", "1~strip~1~1~Strip One~AA", "2~eq~0~1~Second EQ~BB"]
        u.on_midi(sx(0x38, 0x51, s, *T("|".join(rows))))
        u.on_midi(sx(0x38, 0x52, s, 1, *T("28~450~-12.0 dB~Comp Threshold|29~160~4.0~Comp Ratio|b20~1")))
    u.on_midi(sx(0x38, 0x55, 0, 1))


def go(path):
    PAGE.goto(BASE + path)
    PAGE.wait_for_selector("#aboutBtn", timeout=8000)
    PAGE.wait_for_timeout(500)


def sent(cmd):
    return [m for m in to_cubase if m[0] == 0xF0 and m[4] == cmd]


# ------------------------------------------------------------------ the tests
def test_every_page_opens_without_errors():
    for path, text in (("index.html", "Controllers"), ("mixer.html", "Dynamics"), ("mapping.html#keys", "Key Mapping"),
                       ("mapping.html#keys/uf1", "Key Mapping"), ("mapping.html#plugins", "Plugins"),
                       ("mapping.html#instruments", "Instruments"), ("mapping.html#midicc", "MIDI CC layer")):
        PAGE.goto("about:blank")
        go(path)
        assert text in PAGE.inner_text("body"), path


def test_mixer_shows_the_strips():
    go("mixer.html")
    wait("track names", lambda: all(n in PAGE.inner_text("#strips") for n in NAMES))
    wait("the insert", lambda: "Strip One" in PAGE.inner_text("#strips"))
    wait("a value", lambda: "-12.0" in PAGE.inner_text("#strips"))


def test_mixer_keys_reach_cubase():
    go("mixer.html")
    wait("lamps", lambda: PAGE.locator("[data-sw]").count() == 24)
    for sw, field in (("cut", 10), ("solo", 11), ("sel", 12)):
        to_cubase.clear()
        PAGE.locator('[data-sw="%s"]' % sw).nth(2).click()
        wait(sw, lambda: any(m[5] == 2 and m[6] == field for m in sent(0x1F)))


def test_mixer_sections_fold_with_their_keys():
    go("mixer.html")
    for key, name in (("d", "dyn"), ("e", "eq"), ("f", "fader")):
        b = PAGE.locator('#bar [data-foldall="%s"]' % name)
        was = b.get_attribute("aria-pressed")
        PAGE.keyboard.press(key)
        wait(name, lambda: b.get_attribute("aria-pressed") != was)
        PAGE.keyboard.press(key)
        wait(name, lambda: b.get_attribute("aria-pressed") == was)


def test_mixer_knob_turns():
    go("mixer.html")
    wait("knobs", lambda: PAGE.locator(".knob").count() > 0)
    to_cubase.clear()
    k = PAGE.locator(".knob").first
    k.hover()
    PAGE.mouse.wheel(0, -120)
    wait("a turn", lambda: len(sent(0x1E)) > 0)


def test_a_disabled_insert_is_grey_not_struck_out():
    go("mixer.html")
    PAGE.locator('#bar [data-foldall="ins"]').click()
    wait("the list", lambda: PAGE.locator(".li.off .nm").count() > 0)
    st = PAGE.locator(".li.off .nm").first.evaluate("e => getComputedStyle(e).textDecorationLine")
    assert st == "none", st


def test_transport_is_as_tall_as_the_tabs():
    go("mixer.html")
    h = PAGE.evaluate("['sections','mixTransport'].map(i => document.getElementById(i).getBoundingClientRect().height)")
    assert abs(h[0] - h[1]) < 1, h


def test_transport_shows_cubase_time_without_a_uf1():
    go("mixer.html")
    wait("nothing yet", lambda: PAGE.inner_text("#tClock").strip() == "--:--:--")
    u1 = build()["uf1"]
    u1.dev.ready.clear()
    mirror.online("UF1", False)
    try:
        u1.on_midi(sx(0x46, 0x08, *T(" 17. 3. 2. 45")))
        u1.lamps[0x3D] = 2
        wait("the time", lambda: PAGE.inner_text("#tClock").strip() == "17.3.2.045")
        wait("PLAY lit", lambda: "on" in (PAGE.locator('#mixTransport [data-t="PLAY"]').get_attribute("class") or "").split())
        assert "No UF1" not in PAGE.inner_text("body")
    finally:
        u1.lamps[0x3D] = 1
        u1.dev.ready.set()
        mirror.online("UF1", True)


def test_soft_key_bank_goes_to_the_uf8():
    go("mapping.html#keys")
    PAGE.get_by_text("SOFT 2", exact=True).first.click()
    wait("bank 2", lambda: mirror.STATE["uf8"]["bank"] == 2)
    PAGE.get_by_text("SOFT 1", exact=True).first.click()
    wait("bank 1", lambda: mirror.STATE["uf8"]["bank"] == 1)


def test_midi_cc_is_saved_and_a_broken_file_is_not_touched():
    go("mapping.html#midicc")
    wait("the CC's name", lambda: box("Dynamics"))
    name = box("Dynamics")
    name.fill("Swell")
    name.press("Tab")
    wait("saved", lambda: "Swell" in open(SETTINGS).read())
    good = open(SETTINGS).read()
    bad = good.rstrip()[:-1] + ",}"
    with open(SETTINGS, "w") as f:
        f.write(bad)
    try:
        n2 = box("Swell")
        n2.fill("Lost")
        n2.press("Tab")
        wait("told so", lambda: "Not saved" in PAGE.inner_text("#bar"))
        assert open(SETTINGS).read() == bad
        wait("the note", lambda: "settings.json has a mistake" in PAGE.inner_text("body"), 12)
    finally:
        with open(SETTINGS, "w") as f:
            f.write(good)


def test_about_and_diagnostics():
    go("index.html")
    PAGE.click("#aboutBtn")
    wait("diagnostics", lambda: "bridge v" in PAGE.inner_text("#about .adiag"), 8)
    text = PAGE.inner_text("#about .adiag")
    assert "Errors caught" in text and "USB UF8" in text
    for n in NAMES:
        assert not re.search(r"\b%s\b" % n, text), n
    PAGE.keyboard.press("Escape")
    wait("closed", lambda: PAGE.locator("#about").count() == 0)


def test_update_note_shows_once_dismissed():
    appinfo._write_state({"checked": time.time(), "tried": time.time(),
                          "latest": {"tag": "v99.0.0", "url": "https://example.invalid/", "notes": ""}})
    go("index.html")
    note = PAGE.locator(".notice.update")
    wait("the note", lambda: note.count() == 1 and "v99.0.0" in note.inner_text())
    note.locator(".nx").click()
    wait("gone", lambda: note.count() == 0)
    go("index.html")
    PAGE.wait_for_timeout(1500)
    assert note.count() == 0


def skip(why):
    print("  skip  the app's pages: " + why)
    if os.environ.get("SSL_BRIDGE_UI") == "must":
        print("UI 0 1")
        return 1
    print("UI 0 0")
    return 0


def main():
    global PAGE, BASE
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return skip("Playwright isn't installed (pip install playwright)")
    import socket
    s = socket.socket()
    try:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        s.bind(("127.0.0.1", 8760))
    except OSError:
        return skip("port 8760 is busy (stop the bridge first)")
    finally:
        s.close()
    tmp = tempfile.mkdtemp()
    appinfo.STATE_FILE = os.path.join(tmp, "update.json")
    app.PREFS, app.LOG, app.BRIDGE_LOCK = (os.path.join(tmp, x) for x in ("app.json", "log", "lock"))
    app.install_scripts = lambda: []
    world()
    import ssl_bridge
    mirror.DIAG = lambda: ssl_bridge.diag(build())
    srv = ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    BASE = "http://127.0.0.1:%d/" % srv.server_port
    stop = threading.Event()
    threading.Thread(target=ssl_bridge.supervise, args=(build(), stop), daemon=True).start()
    ok = fail = 0
    with sync_playwright() as pw:
        br = None
        for how in ({"channel": "chrome"}, {}, {"executable_path": "/usr/bin/google-chrome"}):
            try:
                br = pw.chromium.launch(args=["--no-sandbox"], **how)
                break
            except Exception:
                continue
        if br is None:
            return skip("no Chrome or Chromium found")
        for name, fn in [(n, f) for n, f in globals().items() if n.startswith("test_")]:
            ctx = br.new_context(viewport={"width": 1600, "height": 950})
            PAGE = ctx.new_page()
            errors.clear()
            PAGE.on("pageerror", lambda e: errors.append(str(e)))
            try:
                fn()
                assert not errors, "errors on the page: " + "; ".join(errors)
                ok += 1
                print("  ok    ui.%s" % name)
            except Exception:
                fail += 1
                print("  FAIL  ui.%s\n%s" % (name, traceback.format_exc()))
            ctx.close()
        br.close()
    stop.set()
    print("UI %d %d" % (ok, fail))
    return 1 if fail else 0


if __name__ == "__main__":
    rc = main()
    sys.stdout.flush()
    os._exit(rc)
