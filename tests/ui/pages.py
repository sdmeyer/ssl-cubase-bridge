#!/usr/bin/env python3
"""
The app's pages in a real browser, against the real bridge with simulated controllers.

    python3 tests/run.py --ui             these too (needs Playwright and Chrome)

run.py copies the project to a temporary folder and runs this there, so your settings, maps and
scans are never touched. It uses the mirror's port, 8760: stop the bridge first. Without
Playwright, Chrome or the port the tests are skipped; in GitHub's checks (SSL_BRIDGE_UI=must)
that fails instead.
"""
import json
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
from services import views  # noqa: E402
from ui import appinfo, mirror  # noqa: E402

SETTINGS = os.path.join(ROOT, "settings.json")
NAMES = ["Kick", "Snare", "Bass", "Guitar", "Keys", "Vocal", "Pads", "Mix Bus"]
to_cubase = []
errors = []


EQ_BYTES = [1, 1, 64, 0, 70, 0, 55, 0]          # one bell, for the graph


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
        rows = ["0~cubase~1~1~Cubase Channel~", "1~strip~1~1~Strip One~AA", "2~eq~0~1~Second EQ~BB"]
        u.on_midi(sx(0x38, 0x51, s, *T("|".join(rows))))
        u.on_midi(sx(0x38, 0x52, s, 1, *T("28~450~-12.0 dB~Comp Threshold|29~160~4.0~Comp Ratio|26~300~-12.0 dB~Gate Range|25~200~-22.0 dB~Gate Threshold|23~150~-88.8 ms~Gate Release|b20~1|b21~0")))
    u.on_midi(sx(0x38, 0x55, 0, 1))


# what most tests look at is not how the Mixer starts (test_the_mixer_as_it_starts), so its Options are set here: whatever a
# test leaves unsaid is every part of a strip on, the screens at the top, no panels
ARRANGED = """(() => { try {
  const V = { screens: 'top', names: 'below', fgraph: 'wide', width: 'normal', selFull: 'on', plate: 'gray', texture: 'smooth', panels: 'off', lines: 'on', meterCol: '#3fbf5f', drawCol: '#c8f03c', grOff: { screen: false, vu: false, leds: false, fader: false } };
  const S = { name: false, legend: true }, v = JSON.parse(localStorage.getItem('mixer.view') || '{}'), old = !v.show && !v.one && Object.keys(v).length > 0;
  const said = k => k in v || (v.finish && ['texture', 'panels', 'lines'].includes(k)) || (old && k === 'names') || (k === 'width' && v.wide !== undefined);
  Object.keys(V).forEach(k => { if (!said(k)) v[k] = V[k]; });
  if (!old) v.show = Object.assign({}, S, v.show);
  if (!old) v.one = true;
  localStorage.setItem('mixer.view', JSON.stringify(v));
} catch (e) { } })()"""


def mixer(**show):
    """the Mixer with these parts switched on or off (as Options > Show on the strips keeps them), the rest as they start"""
    go("mixer.html")
    PAGE.evaluate("s => localStorage.setItem('mixer.view', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('mixer.view') || '{}'), { show: s })))", show)
    go("mixer.html")
    wait("strips", lambda: PAGE.locator(".strip").count() == 8)


def open_options(every=True):
    """Options, at the right end of every page's bar: the panel at the right"""
    if not PAGE.locator("#optPanel").is_visible():                 # (it stays open from one tab of a page to the next)
        PAGE.click("#optBtn")
    assert PAGE.locator("#optPanel").is_visible()
    if every:                                                      # the Mixer's are in tabs: here all of them under each other
        PAGE.evaluate("() => { if (!document.getElementById('allTabs')) document.head.appendChild(Object.assign(document.createElement('style'), { id: 'allTabs', textContent: '.otab[hidden] { display: block !important; }' })); }")
    return "#optPanel"


def about():
    open_options()
    PAGE.locator("#aboutBtn").click()


def go(path):
    PAGE.goto(BASE + path)
    PAGE.wait_for_selector("#aboutBtn", state="attached", timeout=8000)
    PAGE.wait_for_timeout(500)


def sent(cmd):
    return [m for m in to_cubase if m[0] == 0xF0 and m[4] == cmd]


# ------------------------------------------------------------------ the tests
def test_every_page_opens_without_errors():
    for path, text in (("index.html", "Controllers"), ("mixer.html", "Mixer"), ("mapping.html#keys", "Key Mapping"),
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
    wait("lamps", lambda: PAGE.locator("[data-sw]").count() == 40)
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


def test_a_knob_to_its_default_or_to_a_value_typed_in():
    """Cmd-click a plug-in's knob; click its value and type: Enter sends, Esc and an unchanged value don't, and the box
    stays while Cubase keeps sending"""
    go("mixer.html")
    wait("knobs", lambda: PAGE.locator(".knob[data-knob]").count() > 0)
    cell = PAGE.locator(".cell:has(.knob[data-knob])").first
    knob = int(cell.locator(".knob").get_attribute("data-knob"))
    to_cubase.clear()
    cell.locator(".knob").click(modifiers=["ControlOrMeta"])
    wait("its default", lambda: [m[6] for m in sent(0x20)] == [knob])
    assert not sent(0x1E)

    def type_in(text, key):
        cell.locator(".vw").click()
        box = PAGE.locator(".vtype")
        assert box.count() == 1 and box.evaluate("e => e === document.activeElement")
        if text is not None:
            box.fill(text)
        PAGE.wait_for_timeout(300)
        assert box.count() == 1
        PAGE.keyboard.press(key)
        wait("the box gone", lambda: PAGE.locator(".vtype").count() == 0)
        PAGE.wait_for_timeout(100)
    type_in("-3.5", "Escape")
    type_in(None, "Enter")
    assert not sent(0x21)
    type_in("-3.5", "Enter")
    wait("the value", lambda: ["".join(map(chr, m[7:-1])) for m in sent(0x21)] == ["-3.5"])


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


def test_ten_banks_undo_and_clearing():
    """Key Mapping: the banks with SHIFT in a second row; Clear this bank, Undo and Redo; the other pages' Undo is their own"""
    saved = open(SETTINGS).read()
    banks = lambda: (json.loads(open(SETTINGS).read()).get("surfaces") or {}).get("uf8", {}).get("banks")
    rows = lambda: PAGE.locator(".sklist .skrowkey b").all_inner_texts()
    try:
        PAGE.set_viewport_size({"width": 1760, "height": 1000})
        go("mapping.html#keys")
        assert PAGE.locator(".skpills").count() == 2 and PAGE.locator(".skpills button").count() == 10
        assert PAGE.locator("#undoBtn").is_disabled() and PAGE.locator("#redoBtn").is_disabled()
        for n, first, name in ((5, "View 1", "Views"), (6, "Touch", "Automation"), (7, "Snap 1", "Snapshots"), (8, "Dim", "Control Room")):
            PAGE.locator(".skpills button").nth(n).click()
            wait(name, lambda: rows()[:1] == [first] and mirror.STATE["uf8"]["bank"] == n + 1)
            assert PAGE.locator(".skname").input_value() == name and len(rows()) == 8
        PAGE.get_by_role("button", name="Clear this bank").click()
        wait("cleared", lambda: banks() and not any(k.get("press") for k in banks()[8]["keys"]) and rows() == ["\u2014"] * 8)
        assert banks()[6]["keys"][7]["press"] == {"cubase": ["SSL Bridge", "Back and play"]}       # the others as they were
        wait("a step", lambda: PAGE.locator("#undoBtn").is_enabled())
        PAGE.click("#undoBtn")
        wait("back", lambda: rows()[:1] == ["Dim"] and banks() is None and PAGE.locator("#undoBtn").is_disabled())
        PAGE.keyboard.press("Meta+Shift+z")
        wait("redone", lambda: rows() == ["\u2014"] * 8 and PAGE.locator("#redoBtn").is_disabled())
        go("mapping.html#midicc")                                   # its own steps: none yet
        wait("the CC's name", lambda: box("Dynamics"))
        assert PAGE.locator("#undoBtn").is_disabled()
        name = box("Dynamics")
        name.fill("Swell")
        name.press("Tab")
        wait("saved", lambda: "Swell" in open(SETTINGS).read())
        wait("a step", lambda: PAGE.locator("#undoBtn").is_enabled())
        PAGE.locator("#undoBtn").click()
        wait("Dynamics again", lambda: box("Dynamics") and "Swell" not in open(SETTINGS).read())
        assert banks()                                              # Key Mapping's change is left alone
    finally:
        with open(SETTINGS, "w") as f:
            f.write(saved)
        from core import settings as S
        S.reread()


def test_clear_page_on_instruments():
    PAGE.set_viewport_size({"width": 1760, "height": 1000})
    go("mapping.html#instruments")
    used = lambda: PAGE.evaluate("() => +((document.querySelector('.tab.sel .cnt') || {}).textContent || 0)")
    wait("a page with controls", lambda: used() > 0)
    n = used()
    PAGE.get_by_role("button", name="Clear page").click()
    wait("empty", lambda: used() == 0)
    wait("a step", lambda: PAGE.locator("#undoBtn").is_enabled())
    PAGE.click("#undoBtn")
    wait("back", lambda: used() == n)


def test_shift_click_solo_in_the_mixer():
    world()
    go("mixer.html")
    wait("strips", lambda: PAGE.locator(".strip").count() == 8)
    steps = lambda: [m[5:-1] for m in to_cubase if m[0] == 0xF0 and m[4] == 0x16]
    to_cubase.clear()
    PAGE.locator('.strip [data-sw="solo"]').nth(2).click(modifiers=["Shift"])
    wait("that one alone", lambda: steps() == [[2, 0], [2, 2]])
    PAGE.locator('.strip [data-sw="cut"]').nth(1).click(modifiers=["Shift"])
    wait("every mute off", lambda: steps()[2:] == [[1, 1]])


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


KEYS_JS = """() => Object.fromEntries([...document.querySelectorAll('%s rect[data-key]')].map(e => [e.dataset.key, getComputedStyle(e).fill]))"""


def _keys(path, where):
    go(path)
    wait("keys", lambda: PAGE.locator(where + " rect[data-key]").count() > 40)
    PAGE.wait_for_timeout(1500)
    return PAGE.evaluate(KEYS_JS % where)


def test_a_uf8_key_looks_the_same_on_every_page():
    """Controllers, Key Mapping, Instruments and MIDI CC: the same lamp, the same colour"""
    u = build()["uf8"]
    keys = mirror.STATE["uf8"]["keys"]
    lamps = [(b, [1]) for b, n in mirror.UF8_KEYS.items() if n[:4] not in ("SOFT", "LAYE")]   # every key dim white...
    lamps += [(0x50, [1, 0, 127, 0]), (0x51, [1, 64, 0, 127]), (0x73, [1, 64, 0, 127]),     # ...PLUGIN, CHANNEL and NAV on
              (0x48, [2, 31, 100, 107]), (0x49, [1, 121, 110, 29]), (0x6E, [2]),              # an insert, a bypassed one, PAN lit
              (0x59, [1, 0, 127, 0]), (0x5B, [1, 0, 56, 127])]                                # READ waiting, TRIM
    for bid, data in lamps:
        u.on_sysex([0xF0, 0x7D, 0x55, 0x38, 0x07, bid] + data + [0xF7])
    wait("lamps", lambda: keys["PAN"][0] > 200 and keys["PLUG-IN"] == [0, 255, 0] and keys["TRIM"][2] > 200)
    real = _keys("index.html", '#rig svg[data-name="UF8"]')
    assert real["PLUG-IN"] == "rgb(0, 255, 0)", real["PLUG-IN"]
    page_keys = {"LAYER 1", "LAYER 2", "LAYER 3"} | {"SOFT %d" % n for n in range(1, 6)}      # these say which page you're on
    own = {"QUICK 1", "WRITE", "LATCH", "TOUCH"}          # plain white in this test: the pages show their own colour at rest
    for path, but in (("mapping.html#keys", set()), ("mapping.html#instruments", page_keys), ("mapping.html#midicc", page_keys)):
        got = _keys(path, ".face-uf8")
        assert set(got) >= set(k for k in real if not k.startswith("SOFT") or k in page_keys), path
        diff = {k: (real[k], got[k]) for k in got if k in real and k not in but | own and real[k] != got[k]}
        assert not diff, "%s: %s" % (path, diff)


def test_a_key_with_its_own_colour_shows_it_at_rest():
    go("mapping.html#keys")
    u = build()["uf8"]
    u.on_sysex([0xF0, 0x7D, 0x55, 0x38, 0x07, 0x50, 1, 0xF7])                 # PLUGIN off: dim white on the UF8
    wait("dim green", lambda: PAGE.evaluate(KEYS_JS % ".face-uf8").get("PLUG-IN") == "rgb(33, 108, 33)")


def test_strip_keys_match_in_the_mixer():
    real = _keys("index.html", '#rig svg[data-name="UF8"]')
    go("mixer.html")
    wait("lamps", lambda: PAGE.locator("[data-sw]").count() == 40)
    got = PAGE.evaluate("""() => [...document.querySelectorAll('.strip')].flatMap((s, i) => [...s.querySelectorAll('.lamps:not(.autos) [data-sw]')]
      .map(b => [b.dataset.sw.toUpperCase() + ' ' + (i + 1), getComputedStyle(b.querySelector('i')).backgroundColor]))""")
    assert len(got) == 24
    for k, c in got:
        assert c == real[k], (k, c, real[k])


def test_one_colour_for_on_power_and_picked():
    on, graph, pick = "rgb(243, 187, 128)", "rgb(200, 240, 60)", "rgb(163, 163, 163)"
    css = "(e, p) => getComputedStyle(e)[p]"
    build()["uf8"].on_midi(sx(0x38, 0x52, 0, 1, *T("28~450~-12.0 dB~Comp Threshold|29~160~4.0~Comp Ratio|b20~1|b22~1")))
    go("mixer.html")
    wait("switches on", lambda: PAGE.locator(".sw.on i").count() > 0 and PAGE.locator(".hk.on i").count() > 0)
    assert PAGE.locator(".sw.on i").first.evaluate(css, "backgroundColor") == on
    assert PAGE.locator(".hk.on i").first.evaluate(css, "backgroundColor") == on
    assert PAGE.locator(".byp:not(.off)").first.evaluate(css, "backgroundColor") == on
    assert PAGE.locator("#tClock").evaluate(css, "color") in (graph, "rgb(188, 192, 200)")        # grey until there's a time
    yellow = PAGE.evaluate("""y => [...document.querySelectorAll('#strips *')].filter(e => !e.closest('svg') &&
      ['color', 'backgroundColor', 'backgroundImage', 'borderTopColor'].some(p => getComputedStyle(e)[p].includes(y))).map(e => e.className)""", "200, 240, 60")
    assert not yellow, yellow                         # only the EQ graph and the transport are yellow
    go("mapping.html#midicc")
    wait("a fader picked", lambda: PAGE.locator(".ffdr.sel .cap").count() == 1)
    assert PAGE.locator(".ffdr.sel .cap").evaluate(css, "outlineColor") == pick
    go("mapping.html#keys")
    wait("keys", lambda: PAGE.locator('.kkey[data-key="FLIP"]').count() == 1)
    PAGE.locator('.kkey[data-key="FLIP"]').click()
    assert PAGE.locator(".kkey.sel").evaluate(css, "outlineColor") == pick


def test_lit_keys_glow_and_the_others_do_not():
    go("mixer.html")
    wait("switches", lambda: PAGE.locator(".sw.on i").count() > 0 and PAGE.locator(".sw:not(.on) i").count() > 0)
    shadow = "e => getComputedStyle(e).boxShadow.split('rgb').length"
    assert PAGE.locator(".sw.on i").first.evaluate(shadow) > PAGE.locator(".sw:not(.on) i").first.evaluate(shadow)
    u = build()["uf8"]
    u.on_sysex([0xF0, 0x7D, 0x55, 0x38, 0x07, 0x50, 1, 0, 127, 0, 0xF7])
    for path in ("mapping.html#keys", "mapping.html#midicc"):
        PAGE.goto("about:blank")
        go(path)
        glow = "() => { const k = document.querySelector('.face-uf8 rect[data-key=\"PLUG-IN\"]'); return [...k.parentNode.querySelectorAll('.light')].filter(h => h.getAttribute('visibility') === 'visible' && h.getAttribute('fill') === 'rgb(0, 255, 0)').length === 1; }"
        wait("PLUGIN's glow on " + path, lambda: PAGE.evaluate(glow))
    u.on_sysex([0xF0, 0x7D, 0x55, 0x38, 0x07, 0x50, 1, 0xF7])


def test_lit_keys_glow_softly():
    """soft everywhere, with no edge you could take for a border, and leaning up and to the left; an insert's ring only there"""
    go("mixer.html")
    wait("a lit switch", lambda: PAGE.locator(".sw.on i").count() > 0)
    glows = """e => getComputedStyle(e).boxShadow.split(/,(?![^(]*\\))/).filter(s => !/inset|rgba?\\(0, 0, 0/.test(s)).map(s => s.match(/-?[\\d.]+px/g).map(parseFloat))"""
    for q in (".sw.on i", ".byp:not(.off)", ".lamp i.lit", ".slot:not(.none)"):
        if PAGE.locator(q).count():
            g = PAGE.locator(q).first.evaluate(glows)
            assert len(g) == 1 and all(x == y < 0 and spread == 0 and (x + blur / 2 <= 0 if q.startswith(".slot") else blur >= 7) for x, y, blur, spread in g), (q, g)
    go("mapping.html#keys")
    # on the drawn controllers: soft, with no edge you could take for a border, and leaning up and to the left
    u = build()["uf8"]
    u.on_sysex([0xF0, 0x7D, 0x55, 0x38, 0x07, 0x50, 1, 0, 127, 0, 0xF7])
    go("index.html")
    wait("a lit key", lambda: PAGE.locator(".light[visibility=visible]").count() > 0)
    L = PAGE.evaluate("""() => { const b = r => ['x', 'y', 'width', 'height', 'fill-opacity'].map(a => +r.getAttribute(a)); return [...document.querySelector('.light[visibility=visible]').children].map(b); }""")
    first, last = L[0], L[-1]                                       # the largest, the one at the key
    assert len(L) >= 12 and L[0][4] < 0.01 and all(r[4] < 0.1 for r in L), L
    assert last[0] - first[0] > (first[0] + first[2]) - (last[0] + last[2]) > 0 and last[1] - first[1] > (first[1] + first[3]) - (last[1] + last[3]) > 0
    u.on_sysex([0xF0, 0x7D, 0x55, 0x38, 0x07, 0x50, 1, 0xF7])


def test_a_key_is_off_dim_or_lit():
    """three looks that can't be taken for one another, in any color, on every page: a dark cap; its color, backlit
    faintly, without a glow; its color in full, with one"""
    u = build()["uf8"]
    keys = {0x43: ("QUICK 1", [0]), 0x44: ("QUICK 2", [1]), 0x45: ("QUICK 3", [2]), 0x49: ("SEND 2", [1, 0, 0, 127]), 0x4A: ("SEND 3", [2, 0, 0, 127])}
    try:
        for bid, (_, data) in keys.items():
            u.on_sysex([0xF0, 0x7D, 0x55, 0x38, 0x07, bid] + data + [0xF7])
        for path, where in (("index.html", '#rig svg[data-name="UF8"]'), ("mapping.html#keys", ".face-uf8")):
            go(path)
            look = """q => { const f = {}; document.querySelectorAll(q + ' rect[data-key]').forEach(r => { const c = r.getAttribute('fill'), v = c[0] === '#' ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : c.match(/\\d+/g).map(Number);
              f[r.dataset.key] = [0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], Math.max(...v), r.nextSibling.getAttribute('visibility')]; }); return f; }"""
            wait("lamps", lambda: PAGE.evaluate(look, where).get("QUICK 3", [0, 0])[1] >= 200)
            s = PAGE.evaluate(look, where)
            if path == "index.html":                    # (Key Mapping shows a key's own color at rest)
                assert s["QUICK 1"][1] < 40 and s["QUICK 1"][2] == "hidden"
            for dim, lit in (("QUICK 2", "QUICK 3"), ("SEND 2", "SEND 3")):
                assert 90 <= s[dim][1] < 128 and s[lit][1] >= 200 and s[dim][2] == s[lit][2] == "visible", (path, s[dim], s[lit])
                assert s[dim][0] > 27 + 5, (path, dim, s[dim])                # lighter than a dark cap, a blue one too
    finally:
        for bid in keys:
            u.on_sysex([0xF0, 0x7D, 0x55, 0x38, 0x07, bid, 1, 0xF7])


def test_lettering():
    """Options > Look > Lettering, for the whole app: Console to start with, narrow on the small labels; British on the
    panel with a system font on the screens; System everywhere. It stays, on every page, and nothing is cut off"""
    fam = "q => { const e = document.querySelector(q); return e ? getComputedStyle(e).fontFamily.split(',')[0].replace(/\"/g, '') : null; }"
    parts = ("body", ".lamp span", ".cell .l", ".lcd .name", ".dbro", ".bhead b", "#optBtn")
    want = {"console": ["Console", "Console Narrow", "Console Narrow", "Console", "Console Narrow", "Console", "Console"],
            "british": ["British Figures", "British Figures", "British Figures", "-apple-system", "-apple-system", "British Figures", "British Figures"],
            "system": ["-apple-system"] * 7}
    cut = """() => [...document.querySelectorAll('.strip')].slice(0, 2).flatMap(s => [...s.querySelectorAll('.lamp span, .cell .l, .vw, .bhead b, .dbro, .tick')]).filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => [e.className, e.textContent])"""
    build()["uf8"].on_midi(sx(0x38, 0x52, 0, 1, *T("28~450~-12.0 dB~Comp Threshold|29~160~4.0~Comp Ratio|b20~1|b22~1")))
    try:
        PAGE.set_viewport_size({"width": 1500, "height": 1200})
        go("mixer.html")
        wait("strips", lambda: PAGE.locator(".strip").count() == 8)
        assert [PAGE.evaluate(fam, q) for q in parts] == want["console"], [PAGE.evaluate(fam, q) for q in parts]
        PAGE.evaluate("() => document.fonts.ready")
        assert PAGE.evaluate("() => [...document.fonts].some(f => /Console Narrow/.test(f.family) && f.status === 'loaded')")
        open_options(); PAGE.click('[data-totab="look"]')
        for f in ("british", "system", "console", "british"):
            PAGE.click('#letterRow [data-face="%s"]' % f)
            assert [PAGE.evaluate(fam, q) for q in parts] == want[f], (f, [PAGE.evaluate(fam, q) for q in parts])
            assert PAGE.locator("#letterRow .on").all_inner_texts() == [{"console": "British", "british": "More British", "system": "System"}[f]]
            PAGE.wait_for_timeout(300)
            assert not PAGE.evaluate(cut), (f, PAGE.evaluate(cut))
        for path, q, first in (("index.html", "#rig .lbl.print", "British Figures"), ("index.html", "#rig .lbl:not(.print)", "-apple-system"), ("mapping.html#plugins", "body", "British Figures")):
            go(path)
            wait(path, lambda: PAGE.evaluate(fam, q) == first)
        go("mixer.html"); open_options(); PAGE.click('[data-totab="look"]')
        PAGE.locator("#tab-look .oreset").click(); PAGE.locator("#tab-look .oreset").click()
        wait("as it starts", lambda: PAGE.evaluate(fam, "body") == "Console")
    finally:
        PAGE.evaluate("() => localStorage.clear()")
        PAGE.set_viewport_size({"width": 1440, "height": 900})


def test_signs_sit_on_the_face_of_their_key():
    """what's on a key is centered on the face above its front edge, not on the whole cap, and as large on every key of its
    kind; the same key has the same sign on every page"""
    look = """q => Object.fromEntries([...document.querySelectorAll(q + ' rect[data-key]')].map(r => { let s = r.nextSibling; while (s && !s.dataset.sign && s.tagName === 'rect') s = s.nextSibling;
      if (!s || !s.dataset || !s.dataset.sign) return null;
      const k = r.getBoundingClientRect(), b = s.getBoundingClientRect(), text = s.tagName === 'text';
      const mid = text ? b.top + b.height / 2 : (b.top + b.bottom) / 2, u = Math.min(k.width, k.height);
      return [r.dataset.key, [s.dataset.sign, (b.left + b.width / 2 - k.left - k.width / 2) / u, (mid - k.top - k.height * 0.43) / u, b.width / u, b.height / u, text]]; }).filter(Boolean))"""
    seen = {}
    for path, tab, where in (("index.html", None, '#rig svg[data-name="UF8"]'), ("index.html", None, '#rig svg[data-name="UF1"]'), ("mapping.html#keys", "UF8", ".face"), ("mapping.html#keys", "UF1", ".face"), ("mapping.html#instruments", None, ".face-uf8")):
        PAGE.set_viewport_size({"width": 1900, "height": 1100})
        go(path)
        if tab:
            PAGE.locator(".ktabs button", has_text=tab).click()
        wait("signs", lambda: len(PAGE.evaluate(look, where)) > 15)
        for k, (sign, x, y, w, h, text) in PAGE.evaluate(look, where).items():
            assert abs(x) < 0.1 and abs(y) < 0.1, (path, tab, k, x, y)
            assert w < 0.9 and h > (0.2 if sign == "dot" else 0.25), (path, tab, k, w, h)
            old = seen.setdefault((tab or ("UF1" if "UF1" in where else "UF8"), k), (sign, round(w, 2), round(h, 2)))
            assert old[0] == sign and abs(old[1] - w) < 0.06 and abs(old[2] - h) < 0.12, (path, tab, k, old, sign, w, h)
    PAGE.set_viewport_size({"width": 1440, "height": 900})


def test_gain_reduction_leds_light_from_the_left():
    from services import sslcore
    keep = sslcore.get
    sslcore.get = lambda: type("Core", (), {"strip_gr": lambda s, n: (10.0, 3.0) if n == "Kick" else None, "bus_gr": lambda s, n: None})()
    lit = "w => [...document.querySelectorAll('.strip')[0].querySelectorAll('[data-gr=' + w + ']')].map(e => +getComputedStyle(e).getPropertyValue('--b'))"
    try:
        go("mixer.html")
        wait("10 dB and 3 dB", lambda: PAGE.evaluate(lit, "comp") == [1, 1, 1, 0, 0] and PAGE.evaluate(lit, "gate") == [1, 0, 0, 0, 0])
    finally:
        sslcore.get = keep


# how many of the 24 LEDs are lit in a strip's first fader meter: they are on one canvas over the strips, so read from there
LEDS = """s => { const c = document.getElementById('bars'), r = c.getBoundingClientRect(), m = s.querySelector('.mtr .col').getBoundingClientRect(), d = c.width / r.width, g = c.getContext('2d'); let n = 0;
  for (let k = 0; k < 24; k++) { const p = g.getImageData(Math.round((m.left - r.left + m.width / 2) * d), Math.round((m.bottom - r.top - (k + 0.5) * m.height / 24) * d), 1, 1).data; if (p[3] && !(Math.abs(p[0] - 22) < 3 && Math.abs(p[1] - 23) < 3)) n++; } return n; }"""


def test_meters_glide():
    """level and gain reduction move on every frame between the bridge's updates, up fast and down slower, get there, and
    stay when the strip is drawn again"""
    u = build()["uf8"]
    look = """() => { const s = document.querySelector('.strip'), t = getComputedStyle(s.querySelector('.grm i')).transform; return [(""" + LEDS + """)(s), t === 'none' ? 1 : +t.split(',')[3]]; }"""
    watch = "async n => { const look = " + look + ", out = []; for (let i = 0; i < n; i++) { await new Promise(requestAnimationFrame); out.push(look()); } return out; }"
    # (the page's own stream is kept, its levels are set here)
    PAGE.add_init_script("""(() => { const E = window.EventSource; window.EventSource = function (u) { const e = new E(u), me = this; this.close = () => e.close();
      window.__put = (lv, gr) => { window.__lv = [lv, gr]; if (window.__last) me.onmessage({ data: window.__last }); };
      e.onmessage = ev => { const s = JSON.parse(ev.data); window.__last = ev.data; send(s); }; const send = s => { if (window.__lv && s.mixer) { s.mixer.strips[0].level = window.__lv[0]; s.mixer.strips[0].gr = { comp: window.__lv[1], gate: 0 }; } real({ data: JSON.stringify(s) }); };
      let real = () => {}; Object.defineProperty(this, 'onmessage', { set: f => { real = f; }, get: () => ev => send(JSON.parse(ev.data)) }); e.onerror = x => me.onerror && me.onerror(x); }; })()""") if not PAGE.evaluate("() => !!window.__put") else None
    try:
        mixer(sndAuto=True)
        PAGE.evaluate("() => { const v = JSON.parse(localStorage.getItem('mixer.view')); v.grOff = { fader: false }; localStorage.setItem('mixer.view', JSON.stringify(v)); }")
        go("mixer.html")
        wait("the stream", lambda: PAGE.evaluate("() => !!window.__last"))
        PAGE.evaluate("() => __put(-60, 0)")
        wait("still", lambda: PAGE.evaluate(look) == [0, 0])
        PAGE.evaluate("() => __put(-10, 10)")
        up = PAGE.evaluate(watch, 40)
        assert len({r[1] for r in up}) >= 5 and len({r[0] for r in up}) >= 4 and up == sorted(up), up
        wait("there", lambda: PAGE.evaluate(look) == [20, 0.5])
        u.on_midi(sx(0x38, 0x50, 0, 0, 80, 0, *T("-9.0")))          # the fader moves: the strip is drawn again
        PAGE.wait_for_timeout(300)
        assert PAGE.evaluate(look) == [20, 0.5]
        PAGE.evaluate("() => __put(-60, 0)")
        down = PAGE.evaluate(watch, 90)
        assert len({r[1] for r in down}) > len({r[1] for r in up}) and down == sorted(down, reverse=True), down
        wait("dark", lambda: PAGE.evaluate(look) == [0, 0])
    finally:
        PAGE.evaluate("() => { window.__lv = null; localStorage.clear(); }")
        build()


def test_gain_reduction_in_any_mix_of_places():
    """Options > Gain reduction: all eight mixes, live; the lights take DYNAMICS no height"""
    from services import sslcore
    keep = sslcore.get
    sslcore.get = lambda: type("Core", (), {"strip_gr": lambda s, n: (10.0, 3.0) if n == "Kick" else None, "bus_gr": lambda s, n: None})()
    look = """() => { const s = document.querySelectorAll('.strip'), z = s[0], room = z.querySelector('.izone').getBoundingClientRect();
      return { screen: z.querySelectorAll('.grdots i.on').length, fader: z.querySelectorAll('.grm').length,
               comp: [...z.querySelectorAll('[data-gr=comp]')].filter(e => +getComputedStyle(e).getPropertyValue('--b') === 1).length, line: z.querySelectorAll('.rlab .ledline').length,
               tall: z.querySelector('.dynb').offsetHeight, eq: [...s].map(e => e.querySelector('.eqb')).filter(Boolean).map(e => Math.round(e.getBoundingClientRect().top)),
               out: [...z.querySelectorAll('.ledline, .grled, .grrow, .rlab')].filter(e => e.getBoundingClientRect().right > room.right - 6 || e.scrollWidth > e.clientWidth + 1).length }; }"""
    places = ("screen", "leds", "fader")
    tall = {}
    try:
        PAGE.set_viewport_size({"width": 2400, "height": 1100})
        go("mixer.html")
        wait("live", lambda: PAGE.evaluate(look)["comp"] == 3)
        # the screen: a level meter of 16 LEDs (one element, ruled by its background and clipped to the level) and dots in the colors of the LEDs
        uf8 = PAGE.evaluate("""() => { const z = document.querySelector('.strip'), c = q => { const e = z.querySelector(q); return e && getComputedStyle(e).backgroundColor; };
          const l = z.querySelector('.meters i'), st = getComputedStyle(l);
          return { ruled: /linear-gradient/.test(st.backgroundImage) && st.backgroundImage.includes('rgb(240, 138, 28)'), clipped: st.clipPath.startsWith('inset('),
                   comp: c('[data-dots=comp] i.on'), gate: c('[data-dots=gate] i.on') }; }""")
        assert uf8 == {"ruled": True, "clipped": True, "comp": "rgb(255, 154, 46)", "gate": "rgb(61, 220, 95)"}, uf8
        open_options()
        now = set(places)
        for n in range(8):
            want = {p for i, p in enumerate(places) if not n >> i & 1}
            for p in now ^ want:
                PAGE.click('[data-grshow="%s"]' % p)
            now = want
            wait("the mix %s" % sorted(want), lambda: PAGE.evaluate(look)["comp"] == (3 if "leds" in want else 0))
            got = PAGE.evaluate(look)
            assert (got["screen"] > 0) == ("screen" in want) and got["fader"] == ("fader" in want), (want, got)
            assert got["line"] == (2 if "leds" in want else 0) and got["out"] == 0 and len(set(got["eq"])) == 1, (want, got)
            assert {p for p in places if PAGE.locator('[data-grshow="%s"][aria-pressed="true"]' % p).count()} == want
            tall.setdefault("leds" in want, set()).add(got["tall"])
        assert all(len(v) == 1 for v in tall.values()), tall
        assert tall[True] == tall[False], tall
        go("mixer.html")                                      # remembered
        wait("none", lambda: PAGE.locator(".strip").count() == 8 and PAGE.locator(".grdots, .grrow, .ledline, .grm").count() == 0)
        open_options()
        for p in places:
            PAGE.click('[data-grshow="%s"]' % p)
        wait("all back", lambda: PAGE.evaluate(look)["comp"] == 3 and PAGE.locator(".grm").count() == 1)
        PAGE.keyboard.press("Escape")
    finally:
        sslcore.get = keep


def test_the_screens_above_the_fader():
    """Options > Screens: over the pan and fader; the name plate is then at the strip's top or below the fader, never by the screen"""
    order = """() => { const s = document.querySelector('.strip'), top = e => e && e.getBoundingClientRect().height ? Math.round(e.getBoundingClientRect().top) : null, q = c => s.querySelector(c);
      const y = { plate: top(q('.tname')), screen: top(q('.lcdwrap')), inserts: top(q('.sec.ins')), knobs: top(q('.izone')), pan: top(q('.panrow')), fader: top(q('.track')) };
      return { is: Object.keys(y).filter(k => y[k] !== null).sort((a, b) => y[a] - y[b]).join(' '), fader: Math.round(q('.track').getBoundingClientRect().height),
               fits: Math.abs([...s.children].reduce((n, e) => n + e.offsetHeight, 0) - s.clientHeight) <= 1, plates: s.querySelectorAll('.tname').length }; }"""
    def pick(o, v):
        if o == "names":
            if (v == "off") == (PAGE.get_attribute('[data-show="name"]', "aria-pressed") == "true"):
                PAGE.click('[data-show="name"]')
            if v == "off":
                return PAGE.evaluate(order)
        PAGE.locator('[data-opt="%s"][data-val="%s"]' % (o, v)).click()
        return PAGE.evaluate(order)
    PAGE.set_viewport_size({"width": 2400, "height": 1100})
    mixer(name=True)
    first = PAGE.evaluate(order)
    assert first["is"] == "screen inserts knobs pan fader plate", first
    open_options()
    seen = {}
    for where in ("low", "top"):
        pick("screens", where)
        for n in ("off", "above", "below"):
            seen[where, n] = pick("names", n)
    assert {k: v["is"] for k, v in seen.items()} == {
        ("low", "off"): "inserts knobs screen pan fader", ("low", "above"): "plate inserts knobs screen pan fader", ("low", "below"): "inserts knobs screen pan fader plate",
        ("top", "off"): "screen inserts knobs pan fader", ("top", "above"): "screen inserts knobs plate pan fader", ("top", "below"): "screen inserts knobs pan fader plate"}, seen
    assert all(v["fits"] and v["fader"] == first["fader"] and v["plates"] <= 1 for v in seen.values()), seen
    pick("screens", "low")
    PAGE.keyboard.press("Escape")
    b = PAGE.locator(".strip .grip").first.bounding_box()         # the grip, now over the screen, still sizes the fader
    PAGE.mouse.move(b["x"] + 70, b["y"] + 4); PAGE.mouse.down(); PAGE.mouse.move(b["x"] + 70, b["y"] - 46, steps=4); PAGE.mouse.up()
    assert abs(PAGE.evaluate(order)["fader"] - first["fader"] - 50) <= 1, PAGE.evaluate(order)
    PAGE.locator(".strip .grip").first.dblclick()
    PAGE.keyboard.press("f")
    assert PAGE.evaluate(order)["is"] == "inserts knobs screen" and not PAGE.locator(".strip .grip").first.is_visible()
    PAGE.keyboard.press("f")
    go("mixer.html")                                               # remembered
    wait("low", lambda: PAGE.locator(".strip").count() == 8 and PAGE.evaluate(order)["is"] == seen["low", "below"]["is"])
    open_options()
    assert pick("screens", "top") == first
    PAGE.keyboard.press("Escape")


def test_eq_graphs_can_be_hidden():
    """Options > EQ graphs: on every strip or none, and the room goes to the EQ's knobs"""
    state = "() => [document.querySelectorAll('.eqb .scope').length, Math.round(document.querySelector('.eqb .row').getBoundingClientRect().top - document.querySelector('.eqb').getBoundingClientRect().top)]"
    PAGE.set_viewport_size({"width": 2400, "height": 1100})
    go("mixer.html")
    wait("graphs", lambda: PAGE.evaluate(state)[0] == 8)
    first = PAGE.evaluate(state)
    open_options()
    PAGE.click('[data-show="eqg"]')
    go("mixer.html")
    wait("none", lambda: PAGE.locator(".strip").count() == 8 and PAGE.evaluate(state)[0] == 0)
    assert PAGE.evaluate(state)[1] < first[1] - 40, (first, PAGE.evaluate(state))
    open_options()
    PAGE.click('[data-show="eqg"]')
    assert PAGE.evaluate(state) == first
    PAGE.keyboard.press("Escape")


def test_the_routing_screen_and_the_sections():
    """the sections in one order on every strip, folded together by their keys; the routing screen has the order in Cubase and in the plug-in"""
    u = build()["uf8"]
    ctl = "0~900~20.0 kHz~LPF|1~100~47 Hz~HPF|2~500~0.0 dB~HF Gain|12~500~0.0 dB~Input Trim|22~700~0.0 dB~Fader Level|28~450~-12.0 dB~Comp Threshold|b10~1|b22~1"
    parts = "() => [...new Set([...document.querySelectorAll('.strip')].map(s => [...s.querySelectorAll('.izone > .block, .izone > .csb')].map(b => b.querySelector('.bhead b').textContent).join(' > ')))]"
    said = "i => document.querySelectorAll('.strip')[i].querySelector('.route svg').getAttribute('aria-label').replace('Routing: ', '')"
    shut = "w => [...document.querySelectorAll('.izone > .' + w + 'b')].map(b => b.classList.contains('folded'))"
    orders = {0: ("FDE", "", "filters, dynamics, EQ"), 1: ("EFD", "", "EQ, filters, dynamics"), 2: ("DEF", "", "dynamics, EQ, filters"),
              3: ("FED", "", "filters, EQ, dynamics"), 4: ("EFD", "EF", "EQ (side-chain), filters (side-chain), dynamics")}
    try:
        for s in range(8):
            u.on_midi(sx(0x38, 0x52, s, 1, *T(ctl)))
            o = orders.get(s)
            u.on_midi(sx(0x38, 0x56, s, 1, *T(("p~1|o~%s~%s|48~200~10.0~Mic|51~500~100~Width|b48~1|b50~0|b51~0|b54~%d" % (o[0], o[1], s != 3)) if o else "p~1")))
        PAGE.set_viewport_size({"width": 2400, "height": 1300})
        go("mixer.html")
        wait("the sections", lambda: PAGE.evaluate(parts) == ["FILTERS > DYNAMICS > EQ"])
        assert PAGE.locator(".preb, .csb, .tname").count() == 0 and PAGE.locator(".route").count() == 8 and PAGE.locator('#bar [data-foldall]:not(.off)').count() == 11 and PAGE.locator("#bar [data-foldall]:visible").count() == 16      # as they start: what is off the strips is faint
        u.on_midi(sx(0x38, 0x51, 1, *T("0~cubase~1~2~Cubase Channel~|1~strip~1~1~Strip One~AA")))
        u.on_midi(sx(0x38, 0x51, 3, *T("0~cubase~0~1~Cubase Channel~|1~strip~1~1~Strip One~AA")))
        mixer(rt=True, pre=True, cs=True)
        wait("all of them", lambda: PAGE.evaluate(parts) == ["PRE > FILTERS > DYNAMICS > EQ > CUBASE CS"])
        for s, (_, _, want) in orders.items():
            wait("strip %d: %s" % (s, want), lambda: PAGE.evaluate(said, s) == ("Cubase CS, then the inserts" if s == 1 else "Inserts, then Cubase CS") + ". " + want)
        assert "NO ROUTING" in PAGE.locator(".strip").nth(6).locator(".route").text_content()          # a plug-in that says nothing
        assert PAGE.evaluate("() => [...document.querySelectorAll('.strip')[3].querySelectorAll('.route g.no text')].map(e => e.textContent)") == ["CUBASE CS", "FILT"]     # neither is in
        where = PAGE.evaluate("() => { const s = document.querySelector('.strip'), y = q => s.querySelector(q).getBoundingClientRect(); return [y('.lcdwrap').bottom, y('.route').top, y('.route').bottom, y('.sec.ins').top].map(Math.round); }")
        assert where[0] == where[1] and where[2] == where[3], where
        for w in ("flt", "dyn", "eq", "cs"):                        # every part on one line across the strips
            tops = PAGE.evaluate("w => [...document.querySelectorAll('.' + w)].map(e => Math.round(e.getBoundingClientRect().top))", w + "b")
            assert len(tops) == 8 and len(set(tops)) == 1, (w, tops)
        assert PAGE.evaluate(shut, "pre") == [True] * 8 and PAGE.evaluate(shut, "flt") == [False] * 3 + [True] + [False] * 4     # strip 4's filters are off
        for n in (0, 8):                                            # its button, and its key
            PAGE.keyboard.press("r") if n else PAGE.click('#bar [data-foldall="rt"]')
            wait("routing %d" % n, lambda: PAGE.locator(".route").count() == n)
        for key, w in (("p", "pre"), ("t", "flt"), ("d", "dyn"), ("e", "eq")):
            b = PAGE.locator('#bar [data-foldall="%s"]' % w)
            for _ in range(2):
                was = b.get_attribute("aria-pressed") == "true"
                PAGE.keyboard.press(key)
                wait("%s on every strip" % w, lambda: PAGE.evaluate(shut, w) == [was] * 8)
        z = PAGE.locator(".strip").first
        PAGE.keyboard.press("p")
        assert z.locator(".preb .knob").count() == 2 and z.locator('.preb [data-key="51"]').get_attribute("aria-label") == "PAD"
        to_cubase.clear()
        z.locator('.preb [data-key="48"]').click()
        z.locator('.fltb [data-key="54"]').click()
        wait("PRE and the filters' IN", lambda: [m[5:8] for m in sent(0x1E)] == [[0, 64 + 48, 64], [0, 64 + 54, 64]])
        PAGE.keyboard.press("p")
        to_cubase.clear()
        PAGE.keyboard.press("c")
        wait("Cubase CS on every track", lambda: [m[5:8] for m in sent(0x1D)] == [[0, 0, 2]])
        for s in range(8):
            u.on_midi(sx(0x38, 0x52, s, 0, *T("2~400~1.0~x|b10~1")))
        wait("lit", lambda: PAGE.locator('#bar [data-foldall="cs"]').get_attribute("aria-pressed") == "true")
        assert PAGE.evaluate("() => [...document.querySelectorAll('.strip')[1].querySelectorAll('.shut b')].map(e => e.textContent).join(' > ')") == "PRE > FILTERS > DYNAMICS > EQ"
        to_cubase.clear()
        PAGE.locator('#bar [data-foldall="cs"]').click()
        wait("and on none", lambda: [m[5:8] for m in sent(0x1D)] == [[0, 0, 3]])
        world()
        open_options()
        order = "() => ['foldBar', 'legend', 'optBtn', 'status'].map(i => document.getElementById(i).getBoundingClientRect().left)"
        L = PAGE.evaluate(order)
        assert L == sorted(L), L                                    # the plug-in colors right after the buttons
        PAGE.click('[data-show="legend"]')
        wait("no colors", lambda: not PAGE.locator("#legend").is_visible())
        PAGE.click('[data-show="legend"]')
        wait("colors", lambda: PAGE.locator("#legend").is_visible())
        for w in ("pre", "flt"):
            PAGE.click('[data-show="%s"]' % w)
        wait("hidden", lambda: PAGE.locator(".preb, .fltb").count() == 0 and PAGE.locator('#bar [data-foldall="pre"].off, #bar [data-foldall="flt"].off').count() == 2)
        for w in ("pre", "flt"):
            PAGE.click('[data-show="%s"]' % w)
        wait("back", lambda: PAGE.locator(".preb").count() == 8 and PAGE.locator('#bar [data-foldall="pre"].off, #bar [data-foldall="flt"].off').count() == 0)
        PAGE.keyboard.press("Escape")
    finally:
        for s in range(8):
            u.on_midi(sx(0x38, 0x56, s, 1))
        world()


def test_bus_comp_has_a_section_of_its_own():
    """the compressor on a track beside its channel strip: both boxes outlined, the UC1's seven center knobs in its blue, SSL's
    needle live and another's not; level on every strip; its own key, button and switch, whatever One section open closes"""
    from services import sslcore
    keep, u = sslcore.get, build()["uf8"]
    sslcore.get = lambda: type("Core", (), {"strip_gr": lambda s, n: (10.0, 3.0) if n == "Kick" else None, "bus_gr": lambda s, n: 5.0 if n == "Kick" else None})()
    rows = "0~cubase~1~2~Cubase Channel~|1~strip~1~1~Strip One~AA|2~comp~%d~1~%s~CC"
    knobs = "18~450~-15.0 dB~Threshold|19~400~2.0 dB~Makeup|20~1000~100 %~Mix|16~800~10 ms~Attack|17~1000~AUTO~Release|14~0~2:1~Ratio|15~0~OFF~HPF"
    look = """() => [...document.querySelectorAll('.strip')].slice(0, 3).map(s => { const b = s.querySelector('.bcs'); return { on: [...s.querySelectorAll('.boxes .on')].map(e => +e.dataset.slot), name: (b.querySelector('.bcv em') || {}).textContent,
      knobs: b.querySelectorAll('.knob').length, holes: b.querySelectorAll('.hole').length, needle: !!b.querySelector('.needle'), top: Math.round(b.getBoundingClientRect().top), tall: b.offsetHeight, low: b.parentNode.matches('.strip'), parts: ['.block', '.bhead', '.bcv', '.ritems.four'].map(q => { const r = (b.querySelector(q) || b).getBoundingClientRect(); return [r.width, r.height].map(Math.round); }) }; })"""
    shown = lambda: PAGE.locator('#foldBar [data-foldall="bc"]').get_attribute("aria-pressed")
    try:
        PAGE.set_viewport_size({"width": 1900, "height": 1250})
        mixer()
        assert shown() == "false" and PAGE.locator(".bcs").count() == 8 and PAGE.locator(".bcv").count() == 0      # no compressor in sight: closed by itself
        PAGE.locator(".strip .bcs .fold").first.click()
        wait("opened anyway", lambda: PAGE.locator(".bcs .bcv").count() == 8)
        go("mixer.html")
        for s, (on, n) in enumerate(((1, "SSL Bus"), (0, "Other Comp"))):
            u.on_midi(sx(0x38, 0x51, s, *T(rows % (on, n))))
            u.on_midi(sx(0x38, 0x62, s, 2, *T(knobs if s == 0 else knobs[:knobs.index("|20~")])))
        wait("both", lambda: shown() == "true" and [x["knobs"] for x in PAGE.evaluate(look)] == [7, 2, 0])
        a, b, c = PAGE.evaluate(look)
        assert a["on"] == b["on"] == [1, 2] and c["on"] == [1] and (a["name"], b["name"], c["name"]) == ("SSL Bus", "Other Comp", "")
        assert [x["needle"] for x in (a, b, c)] == [True, False, False] and [x["holes"] for x in (a, b, c)] == [0, 5, 7]
        assert a["top"] == b["top"] == c["top"] and a["tall"] == b["tall"] == c["tall"] and a["low"], (a, b, c)
        assert a["parts"] == b["parts"] == c["parts"], (a, b, c)             # (b is bypassed)
        wait("5 dB on its needle, 10 on the channel strip's lights", lambda: "rotate(20.0" in PAGE.locator(".strip .needle").first.get_attribute("transform") and
             PAGE.evaluate("() => [...document.querySelectorAll('.strip')[0].querySelectorAll('[data-gr=comp]')].map(e => +getComputedStyle(e).getPropertyValue('--b'))") == [1, 1, 1, 0, 0])
        assert set(PAGE.evaluate("() => [...document.querySelectorAll('.bcs .capk')].map(e => e.style.getPropertyValue('--cap'))")) == {"#3a6fc4"}
        assert PAGE.locator(".strip .bcs .hk").first.get_attribute("aria-pressed") == "true" and PAGE.locator(".strip .bcs .hk").nth(1).get_attribute("aria-pressed") == "false"
        # another maker's in the section, SSL's further down the inserts: its gain reduction isn't shown as the other's
        u.on_midi(sx(0x38, 0x51, 0, *T(rows % (1, "Other Comp"))))
        wait("no needle", lambda: PAGE.locator(".strip .needle").count() == 0)
        u.on_midi(sx(0x38, 0x51, 0, *T(rows % (1, "SSL Bus"))))
        wait("and back", lambda: PAGE.locator(".strip .needle").count() == 1)
        # a click on its box: on the row, picked; its IN is its bypass; its knobs are the script's 14-20
        to_cubase.clear()
        PAGE.locator(".strip").first.locator('.boxes [data-slot="2"]').click()
        # the UC1's two on a line each, on every strip; CS and BC, the compressor's box and line in blue; one line without BUS COMP
        pair = "() => [...document.querySelectorAll('.strip')].slice(0, 3).map(s => [...s.querySelectorAll('.slot')].map(e => e.innerText.split('\\n').map(t => t.trim()).filter(Boolean).join(' ')))"
        PAGE.mouse.move(5, 5)
        assert PAGE.evaluate(pair) == [["CS Strip One", "BC SSL Bus"], ["CS Strip One", "BC Other Comp"], ["CS Strip One", ""]], PAGE.evaluate(pair)
        blue = "q => [...document.querySelector('.strip').querySelectorAll(q)].map(e => { const c = getComputedStyle(e); return (e.matches('.box') ? c.outlineColor : c.borderTopColor) === 'rgb(91, 144, 234)'; })"
        assert PAGE.evaluate(blue, ".boxes .on") == PAGE.evaluate(blue, ".slot") == [False, True]
        assert len(set(PAGE.evaluate("() => [...document.querySelectorAll('.sec.ins')].map(e => e.offsetHeight)"))) == 1
        PAGE.keyboard.press("i")
        wait("the same in the list", lambda: PAGE.locator(".strip").first.locator(".li .uc").all_inner_texts() == ["CS", "BC"] and PAGE.evaluate(blue, ".li.on") == [False, True])
        for _ in range(3):
            PAGE.keyboard.press("i")
        PAGE.locator(".strip .bcs .hk").first.click()
        PAGE.locator(".strip .bcs .knob").first.focus(); PAGE.keyboard.press("ArrowUp")
        wait("told", lambda: [m[5:8] for m in to_cubase if m[4] == 0x1D] == [[0, 2, 0], [0, 2, 1]] and any(m[4] == 0x1E and m[5:7] == [0, 18] for m in to_cubase))
        # One section open closes the channel strip's, never this; and this closes none of them
        open_options(); PAGE.click('[data-opt="single"]'); PAGE.click("#optBtn")
        for k in "ted":
            PAGE.keyboard.press(k)
            assert shown() == "true", k
        PAGE.keyboard.press("b")
        wait("closed", lambda: shown() == "false" and PAGE.locator(".bcv").count() == 0)
        PAGE.keyboard.press("b")
        wait("and open, DYNAMICS too", lambda: shown() == "true" and PAGE.locator('#foldBar [data-foldall="dyn"]').get_attribute("aria-pressed") == "true")
        open_options(); PAGE.click('#optPanel [data-show="bc"]')
        wait("off the strips, and its line; the box still says so", lambda: PAGE.locator(".bcs, .uc2").count() == 0 and PAGE.locator(".boxes .on.bc").count() == 2 and "off" in PAGE.locator('#foldBar [data-foldall="bc"]').get_attribute("class").split())
        PAGE.click('#optPanel [data-show="bc"]'); PAGE.click('[data-opt="single"]'); PAGE.click("#optBtn")
        # right under what is above it, on one line across the strips: the sections closed, then EQ open, with nothing cut off
        under = "() => [...document.querySelectorAll('.strip')].map(s => { const z = s.querySelector('.izone'), b = s.querySelector('.bcs').getBoundingClientRect(); return [Math.round(b.top - z.getBoundingClientRect().bottom), Math.round(b.top - z.lastElementChild.getBoundingClientRect().bottom), z.matches('.more'), Math.round(b.top)]; })"
        up = lambda w: PAGE.locator('#foldBar [data-foldall="%s"]' % w).get_attribute("aria-pressed") == "true"
        PAGE.set_viewport_size({"width": 1900, "height": 1700})
        was = [k for k, w in (("t", "flt"), ("d", "dyn"), ("e", "eq")) if up(w)]
        for k in was:
            PAGE.keyboard.press(k)
        PAGE.wait_for_timeout(200)
        shut = PAGE.evaluate(under)
        assert len({tuple(x) for x in shut}) == 1 and shut[0][:3] == [0, 0, False], shut
        PAGE.keyboard.press("e"); PAGE.wait_for_timeout(200)
        eq = PAGE.evaluate(under)
        assert len({tuple(x) for x in eq}) == 1 and eq[0][:3] == [0, 8, False] and eq[0][3] > shut[0][3] + 100, eq
        for k in "tde":
            if up({"t": "flt", "d": "dyn", "e": "eq"}[k]) != (k in was):
                PAGE.keyboard.press(k)
        PAGE.set_viewport_size({"width": 1900, "height": 1250})
        # without its VU: the name, on every strip as low
        tall = PAGE.locator(".strip .bcs").first.evaluate("e => e.offsetHeight")
        PAGE.click("#optBtn"); PAGE.click('[data-grshow="bcvu"]')
        wait("the name alone", lambda: PAGE.locator(".bcs .scope").count() == 0 and PAGE.locator(".strip .bcv em").first.inner_text() == "SSL Bus")
        a, b, c = PAGE.evaluate(look)
        assert a["parts"] == b["parts"] == c["parts"] and a["tall"] == tall - 45, (a, b, c, tall)
        PAGE.click('[data-grshow="bcvu"]'); PAGE.click("#optBtn")
        # narrow: as tall with six knobs, two or none
        PAGE.keyboard.press("w"); PAGE.keyboard.press("w")
        wait("narrow", lambda: PAGE.locator(".strip.slim").count() >= 7)
        low = PAGE.evaluate("() => [...document.querySelectorAll('.strip.slim .bcs')].map(b => ['.block', '.bcv', '.tk'].map(q => { const r = b.querySelector(q).getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); }).join())")
        assert len(set(low)) == 1, low
        PAGE.keyboard.press("w")
        # a low window: after EQ, in what scrolls
        PAGE.set_viewport_size({"width": 1500, "height": 850})
        wait("scrolls", lambda: PAGE.locator(".strip .izone > .bcs").count() == 8 and PAGE.locator(".strip > .bcs").count() == 0)
        # a compressor alone: the channel strip's places are outlines
        PAGE.set_viewport_size({"width": 1900, "height": 1250})
        u.on_midi(sx(0x38, 0x51, 0, *T("2~comp~1~1~SSL Bus~CC"))); u.on_midi(sx(0x38, 0x52, 0, 127))
        wait("outlines", lambda: PAGE.locator(".strip").first.locator(".dynb .hole").count() > 5 and PAGE.locator(".strip").first.locator(".bcs .knob").count() == 7)
    finally:
        sslcore.get = keep
        for s in range(2):
            u.on_midi(sx(0x38, 0x62, s, 127))
        PAGE.evaluate("() => localStorage.clear()")
        world()


def test_every_part_can_be_switched_off():
    """Options > Show on the strips: each part goes from every strip, with its button in the bar; the rest stays, the strip stays full"""
    parts = {"scr": ".lcdwrap", "rt": ".route", "ins": ".sec.ins", "pre": ".preb", "flt": ".fltb", "dyn": ".dynb", "eq": ".eqb", "eqg": ".eqb .scope", "cs": ".csb", "cue": ".cues", "pan": ".panrow", "fader": ".track", "name": ".tname"}
    off = ("pre", "cs", "cue", "name")
    look = "P => Object.keys(P).filter(k => { const e = document.querySelector('.strip ' + P[k]); return e && e.getBoundingClientRect().height > 0; })"
    full = "() => { const s = document.querySelector('.strip'); return Math.abs([...s.children].reduce((n, e) => n + e.offsetHeight, 0) - s.clientHeight) <= 1; }"
    PAGE.set_viewport_size({"width": 1920, "height": 1200})
    go("mixer.html")
    wait("strips", lambda: PAGE.locator(".strip").count() == 8)
    assert PAGE.evaluate(look, parts) == [k for k in parts if k not in off], PAGE.evaluate(look, parts)
    height = PAGE.evaluate("() => document.querySelector('.track').offsetHeight")
    open_options(False)
    for t in ("show", "look", "layout", "app"):                    # beside the strips, each tab in sight without scrolling
        PAGE.click('[data-totab="%s"]' % t)
        r = PAGE.evaluate("""() => { const r = document.querySelector('#optPanel').getBoundingClientRect(), m = document.querySelector('#mixer').getBoundingClientRect(), b = document.querySelector('.obody');
          return [r.right === innerWidth, r.width, Math.round(m.right - r.left), m.top === r.top && m.bottom === r.bottom, b.scrollHeight <= b.clientHeight, b.classList.contains('more')]; }""")
        assert r == [True, 320, 0, True, True, False], (t, r)
    open_options()
    for k in off:
        PAGE.click('[data-show="%s"]' % k)
    wait("everything", lambda: PAGE.evaluate(look, parts) == list(parts) and PAGE.evaluate(full))
    for k in parts:
        PAGE.click('[data-show="%s"]' % k)
        gone = {k, "eqg"} if k == "eq" else {k}
        wait("no " + k, lambda: PAGE.evaluate(look, parts) == [x for x in parts if x not in gone])
        assert PAGE.evaluate(full), k
        if k not in ("fader", "name"):
            assert abs(PAGE.evaluate("() => document.querySelector('.track').offsetHeight") - height) <= 1, k      # the fader keeps its length
        b = PAGE.locator('#bar [data-foldall="%s"]' % k)
        assert not b.count() or "off" in b.first.get_attribute("class").split(), k
        PAGE.click('[data-show="%s"]' % k)
    for k in ("fader", "pan", "name", "scr", "ins"):
        PAGE.click('[data-show="%s"]' % k)
    wait("the sections alone", lambda: PAGE.evaluate(look, parts) == ["rt", "pre", "flt", "dyn", "eq", "eqg", "cs", "cue"] and PAGE.evaluate(full))
    # the keys on the buttons: on to start with, off by choice
    kbd = "() => [...document.querySelectorAll('#foldBar > button kbd')].some(k => k.offsetWidth)"
    PAGE.keyboard.press("Escape")
    PAGE.set_viewport_size({"width": 2100, "height": 1200})
    mixer()
    assert PAGE.evaluate(kbd) and PAGE.locator("#optBtn").is_visible()
    open_options()
    PAGE.click('[data-show="kbd"]')
    wait("no keys", lambda: not PAGE.evaluate(kbd))
    PAGE.keyboard.press("Escape")
    PAGE.keyboard.press("d")                                       # they still work
    wait("folded", lambda: PAGE.locator(".dynb.folded").count() == 8)
    PAGE.keyboard.press("d")
    # what v0.49 kept, carried over
    PAGE.evaluate("() => localStorage.setItem('mixer.view', JSON.stringify({ pre: 'show', flt: 'hide', names: 'above' }))")
    go("mixer.html")
    wait("carried over", lambda: PAGE.evaluate(look, parts) == ["scr", "rt", "ins", "pre", "dyn", "eq", "eqg", "pan", "fader", "name"])
    PAGE.set_viewport_size({"width": 1240, "height": 820})
    PAGE.wait_for_timeout(200)
    open_options()
    assert not PAGE.evaluate(CUT_OFF)


def test_the_bar_is_at_the_foot_on_every_page():
    """Options > Menu bar: one choice for the whole app; its menus open upwards and stay in the window"""
    PAGE.set_viewport_size({"width": 1920, "height": 1000})
    box = "q => { const r = document.querySelector(q).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }"
    note = "() => { const n = document.getElementById('notices'); return n ? n.offsetHeight : 0; }"
    pages = (("index.html", "#rig"), ("mapping.html#keys", "#app"), ("mapping.html#instruments", "#app"), ("mapping.html#midicc", "#app"), ("mixer.html", "#mixer"))
    def choose(p):
        menu = open_options()
        PAGE.locator('[data-bar="%s"]' % p).click()
        r = PAGE.evaluate("m => { const r = document.querySelector(m).getBoundingClientRect(); return [r.top, r.bottom]; }", menu)
        PAGE.keyboard.press("Escape")
        wait("closed", lambda: PAGE.locator("#optPanel:not([hidden])").count() == 0)
        return r
    go("index.html")
    choose("bottom")
    for path, what in pages:
        go(path)
        foot = 1000 - PAGE.evaluate(note)
        b, w = PAGE.evaluate(box, "#bar"), PAGE.evaluate(box, what)
        assert b[1] == foot and w[0] == 0 and abs(w[1] - b[0]) <= 1, (path, b, w)
        m = choose("bottom")
        assert m[0] >= 0 and m[1] <= b[0] + 8, (path, m, b)
    go("index.html")
    PAGE.keyboard.press("h")                                       # hidden, it comes back at the foot
    PAGE.mouse.move(500, 400)
    wait("hidden", lambda: PAGE.evaluate(box, "#bar")[0] >= 1000 - PAGE.evaluate(note))
    PAGE.mouse.move(500, 1000 - PAGE.evaluate(note) - 2)
    wait("back", lambda: PAGE.evaluate(box, "#bar")[1] == 1000 - PAGE.evaluate(note))
    PAGE.keyboard.press("h")
    go("mapping.html#keys")
    choose("top")
    for path, what in pages:
        go(path)
        assert PAGE.evaluate(box, "#bar")[0] == 0 and abs(PAGE.evaluate(box, what)[0] - PAGE.evaluate(box, "#bar")[1]) <= 1, path


def test_inserts_go_round_four_views():
    """I: the slot boxes with the shown insert, every slot in a list, the heading alone, the boxes alone, and round again; the button says Inserts"""
    PAGE.set_viewport_size({"width": 2400, "height": 1100})
    go("mixer.html")
    wait("strips", lambda: PAGE.locator(".strip").count() == 8)
    b = PAGE.locator('#bar [data-foldall="ins"]')
    assert b.get_attribute("aria-label") == "Inserts" and b.inner_text().split() == ["I"], b.inner_text()
    def now():
        n = PAGE.evaluate("() => { const s = document.querySelector('.sec.ins'); return [s.querySelectorAll('.boxes').length, s.querySelectorAll('.list').length, s.offsetHeight]; }")
        return ("boxes" if PAGE.locator(".sec.ins .slot").count() else "squares") if n[0] else "list" if n[1] else "bar" if n[2] == 28 else n
    seen = [now()]
    for press in (lambda: PAGE.keyboard.press("i"), b.click, lambda: PAGE.locator('.strip [data-foldall="ins"]').first.click(), lambda: PAGE.keyboard.press("i")):
        press()
        PAGE.wait_for_timeout(120)
        seen.append(now())
        assert b.get_attribute("aria-pressed") == str(seen[-1] != "bar").lower(), seen
    assert seen == ["boxes", "list", "bar", "squares", "boxes"], seen
    PAGE.keyboard.press("i")
    go("mixer.html")                                               # remembered
    wait("the list", lambda: PAGE.locator(".sec.ins .list").count() == 8)
    PAGE.keyboard.press("i"); PAGE.keyboard.press("i"); PAGE.keyboard.press("i")
    wait("boxes", lambda: now() == "boxes")


def test_one_section_open_at_a_time():
    """Options > One section open: opening one of PRE, FILTERS, DYNAMICS, EQ, Cubase CS, SENDS and CUES closes the
    others; INSERTS, the routing and the screens stay as they are"""
    u = build()["uf8"]
    cube = "|".join("%d~400~1.0~C%d" % (k, k) for k in (0, 1, 2, 3, 4, 5)) + "|b10~1"
    parts = ("pre", "flt", "dyn", "eq", "cs", "snd", "cue")
    def opened(): return [w for w in parts if PAGE.locator('#foldBar [data-foldall="%s"]' % w).get_attribute("aria-pressed") == "true"]
    def heads(): return PAGE.evaluate("() => [...document.querySelectorAll('.strip')[0].querySelectorAll('.bhead .fold[aria-expanded=true]')].map(b => b.innerText.trim())")
    try:
        u.on_midi(sx(0x38, 0x51, 1, *T("0~cubase~1~2~Cubase Channel~|1~strip~1~1~Strip One~AA")))
        mixer(cs=True, pre=True, flt=True, dyn=True, eq=True, snd=True, sndAuto=False, cue=True)
        def key(k): PAGE.keyboard.press(k); PAGE.wait_for_timeout(120)
        for k, w in (("t", "flt"), ("d", "dyn"), ("e", "eq"), ("s", "snd")):                      # off: as many as you like
            if w not in opened(): key(k)
        assert len(opened()) >= 4
        ins, rt = PAGE.locator(".strip .ins").first.get_attribute("class"), PAGE.locator(".strip .route").count()
        key("d"); key("d")                                          # DYNAMICS, the last one opened
        open_options()
        PAGE.click('[data-opt="single"]')
        wait("the last one stays", lambda: opened() == ["dyn"])
        PAGE.click("#optBtn")
        for k, w, name in (("p", "pre", "PRE"), ("t", "flt", "FILTERS"), ("e", "eq", "EQ"), ("s", "snd", "SENDS"), ("u", "cue", "CUES"), ("d", "dyn", "DYNAMICS")):
            key(k)
            assert opened() == [w], (w, opened())
            assert set(heads()) <= {name, "INSERTS"}, (w, heads())      # (closed by its own IN: only INSERTS)
        assert PAGE.locator(".strip .ins").first.get_attribute("class") == ins and PAGE.locator(".strip .route").count() == rt
        key("d")                                                    # the open one closes, and nothing opens for it
        assert opened() == []
        PAGE.locator('.strip').first.locator('[data-fold="snd"]').click()      # by its heading
        wait("SENDS", lambda: opened() == ["snd"])
        # Cubase CS on a track: the only one open on it, SENDS closed there too, and back as it was
        for s in (0, 1):
            u.on_midi(sx(0x38, 0x52, s, 0, *T(cube)))
        wait("CS alone", lambda: heads() == ["INSERTS", "CUBASE CS"])
        u.on_midi(sx(0x38, 0x52, 0, 1, *T("28~450~-12.0 dB~Comp Threshold|b22~1")))
        wait("SENDS again", lambda: "SENDS" in heads())
        u.on_midi(sx(0x38, 0x52, 0, 0, *T(cube)))
        wait("CS", lambda: "CUBASE CS" in heads())
        to_cubase.clear()                                           # another section's heading: that one, and Cubase CS closes
        PAGE.locator(".strip").first.locator('.shut [data-then="dyn"]').click()
        wait("told", lambda: opened() == ["dyn"] and [m[5:8] for m in sent(0x1D)] == [[0, 0, 3]])
        for s in range(8):                                          # on every track, it's the one that's open
            u.on_midi(sx(0x38, 0x52, s, 0, *T(cube)))
        wait("CS everywhere", lambda: opened() == ["cs"])
        to_cubase.clear()
        key("d")
        wait("DYNAMICS instead", lambda: [m[5:8] for m in sent(0x1D)] == [[0, 0, 3]])
        for s in range(8):
            u.on_midi(sx(0x38, 0x52, s, 1, *T("28~450~-12.0 dB~Comp Threshold|b22~1")))
        wait("DYNAMICS", lambda: opened() == ["dyn"] and "DYNAMICS" in heads())
        go("mixer.html")                                            # kept
        wait("kept", lambda: opened() == ["dyn"])
        # the UF8's send mode opens SENDS in its place, and out of it DYNAMICS is back
        PAGE.evaluate("() => { const v = JSON.parse(localStorage.getItem('mixer.view')); v.show.sndAuto = true; localStorage.setItem('mixer.view', JSON.stringify(v)); }")
        go("mixer.html")
        wait("the plug-in's", lambda: opened() == ["dyn"])
        u.on_midi(sx(0x38, 0x55, 0, 0))
        wait("SENDS", lambda: opened() == ["snd"])
        u.on_midi(sx(0x38, 0x55, 0, 1))
        wait("DYNAMICS back", lambda: opened() == ["dyn"])
    finally:
        PAGE.evaluate("() => localStorage.clear()")
        build()


def test_cubase_cs_has_its_own_bar():
    """closed to start with, after EQ on every track; open: its controls, the UC1 told by
    way of the selected track; closed: the plug-in shown before"""
    u = build()["uf8"]
    cube = "|".join("%d~400~1.0~C%d" % (k, k) for k in (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 32, 33)) + "|b10~1|b40~0|b45~1"
    order = """i => [...document.querySelectorAll('.strip')[i].children].map(e => e.matches('.lcdwrap') ? 'screen' : e.matches('.route') ? 'routing' : e.matches('.csb') ? 'cs' : e.matches('.cszone') ? 'cs controls' : e.matches('.ins') ? 'inserts' :
      e.matches('.bcs, .fill') ? 'bus comp' : e.matches('.shut') ? 'bars' : e.matches('.izone') ? 'plug-in' : 'fader').join(' ')"""
    def look(i): return PAGE.evaluate(order, i).replace("bus comp ", "")      # (its own test: test_bus_comp_has_a_section_of_its_own)
    def bar(i): return PAGE.locator(".strip").nth(i).locator(".csb [data-cs]")
    try:
        PAGE.set_viewport_size({"width": 2400, "height": 1100})
        u.on_midi(sx(0x38, 0x51, 1, *T("0~cubase~1~2~Cubase Channel~|1~strip~1~1~Strip One~AA")))
        go("mixer.html")
        wait("strips", lambda: PAGE.locator(".strip").count() == 8)
        assert PAGE.locator(".csb").count() == 0                    # off until Options shows it
        mixer(cs=True, pre=True)
        assert look(0) == look(1) == "screen routing inserts plug-in fader", (look(0), look(1))         # after EQ, wherever Cubase has it
        assert "CS" not in PAGE.locator(".strip").first.locator(".ins .bhead").inner_text() and bar(0).inner_text() == "CUBASE CS"
        # after the inserts: in the flow, right under the strip's last part
        gap = "() => { const L = [...document.querySelector('.strip .izone').children], n = L.findIndex(e => e.matches('.csb')); return [L[n].matches('.csb'), Math.round(L[n].getBoundingClientRect().top - L[n - 1].getBoundingClientRect().bottom)]; }"
        assert PAGE.evaluate(gap) == [True, 0]
        for k in "tde":
            PAGE.keyboard.press(k)
        bars = PAGE.evaluate("() => [...document.querySelectorAll('.strip')[0].querySelectorAll('.bhead')].slice(1).map(b => [b.innerText.split('\\n')[0].trim(), Math.round(b.getBoundingClientRect().top)])")
        assert bars.pop()[0] == "BUS COMP"
        assert [b[0] for b in bars] == ["PRE", "FILTERS", "DYNAMICS", "EQ", "CUBASE CS"] and [b[1] - a[1] for a, b in zip(bars, bars[1:])] == [28] * 4, bars
        for k in "tde":
            PAGE.keyboard.press(k)
        to_cubase.clear()                                          # IN, open or closed, asks Cubase for its bypass
        PAGE.locator(".strip").first.locator(".csb [data-bypass]").click()
        wait("IN", lambda: [m[5:8] for m in sent(0x1D)] == [[0, 0, 1]])
        to_cubase.clear()
        bar(0).click()
        wait("asked", lambda: [m[5:8] for m in sent(0x1D)] == [[0, 0, 0]])
        assert [m[5:7] for m in sent(0x1F)] == [[0, 12]], sent(0x1F)   # the track selected too
        for s in (0, 1):
            u.on_midi(sx(0x38, 0x52, s, 0, *T(cube)))
        wait("open", lambda: look(0) == "screen routing inserts bars cs cs controls fader" and look(1) == look(0))
        z = PAGE.locator(".strip").first
        assert z.locator(".cszone .knob").count() == 15 and "Strip One" in z.locator(".ins").inner_text() and z.locator(".lcd .zone").inner_text() == "Cubase CS"
        for close in (lambda: bar(0).click(), lambda: z.locator(".shut [data-cs]").first.click(), lambda: z.locator('.ins [data-slot="1"]').click()):
            to_cubase.clear()
            close()
            wait("back to it", lambda: [m[5:8] for m in sent(0x1D)] in ([[0, 127, 0]], [[0, 1, 0]]))
        # DYNAMICS and EQ come back as they were: DYNAMICS folded, and the EQ, whose IN is off, opened by hand
        plug = "28~450~-12.0 dB~Comp Threshold|2~500~0.0 dB~HF Gain|b22~1|b10~0"
        folds = "() => ['dynb', 'eqb'].map(c => document.querySelector('.strip .' + c).classList.contains('folded'))"
        u.on_midi(sx(0x38, 0x52, 0, 1, *T(plug)))
        wait("the EQ folds by itself", lambda: look(0).startswith("screen routing inserts plug-in") and PAGE.evaluate(folds) == [False, True])
        z.locator('[data-fold="eq"]').click()
        PAGE.keyboard.press("d")
        wait("as set", lambda: PAGE.evaluate(folds) == [True, False])
        u.on_midi(sx(0x38, 0x52, 0, 0, *T(cube)))
        wait("bars", lambda: z.locator(".shut .bhead").count() == 4 and z.locator(".dynb, .eqb").count() == 0)
        u.on_midi(sx(0x38, 0x52, 0, 1, *T(plug)))
        wait("as they were", lambda: z.locator(".dynb").count() == 1 and PAGE.evaluate(folds) == [True, False])
        PAGE.keyboard.press("d")
        u.on_midi(sx(0x38, 0x52, 0, 0, *T(cube)))
        wait("open again", lambda: z.locator(".cszone").count() == 1)
        open_options()
        to_cubase.clear()
        PAGE.click('[data-show="cs"]')             # hidden: none stays open
        wait("both closed", lambda: sorted(m[5:8] for m in sent(0x1D)) == [[0, 127, 0], [1, 127, 0]])
        world()
        wait("gone", lambda: PAGE.locator(".csb").count() == 0 and look(0) == "screen routing inserts plug-in fader")
        PAGE.click('[data-show="cs"]')
        wait("back", lambda: PAGE.locator(".csb").count() == 8)
        PAGE.keyboard.press("Escape")
    finally:
        world()


def test_the_bar_below_the_mixer():
    """Options > Top bar: at the foot of the window, its menus opening upwards and all in sight; the other pages keep theirs on top"""
    where = "() => ['bar', 'mixer'].map(i => { const r = document.getElementById(i).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; })"
    for w, h in ((2400, 1100), (1240, 820)):
        PAGE.set_viewport_size({"width": w, "height": h})
        go("mixer.html")
        wait("strips", lambda: PAGE.locator(".strip").count() == 8)
        top = PAGE.evaluate(where)
        assert top[0][0] == 0 and abs(top[1][0] - top[0][1]) <= 1 and top[1][1] == h - PAGE.evaluate("() => { const n = document.getElementById('notices'); return n ? n.offsetHeight : 0; }"), top
        open_options()
        PAGE.click('[data-bar="bottom"]')
        low = PAGE.evaluate(where)
        assert low[1][0] == 0 and abs(low[0][0] - low[1][1]) <= 1 and low[0][1] == top[1][1], (top, low)
        go("mixer.html")
        wait("strips", lambda: PAGE.locator(".strip").count() == 8)
        assert PAGE.evaluate(where) == low
        open_options()
        box = PAGE.evaluate("() => { const e = document.querySelector('#optPanel'), r = e.getBoundingClientRect(); return [r.top, r.bottom, document.getElementById('bar').getBoundingClientRect().top]; }")
        assert box[0] >= 0 and box[1] <= box[2] + 6, box
        PAGE.click('[data-bar="top"]')
        assert PAGE.evaluate(where) == top
    PAGE.set_viewport_size({"width": 1900, "height": 1100})


def test_the_knobs_scroll_to_the_end_beside_a_short_strip():
    """a compressor with no EQ on one strip, a whole channel strip on the next: all scroll to the end"""
    u = build()["uf8"]
    comp = "|".join("%d~400~1.0~C%d" % (k, k) for k in (14, 15, 16, 17, 18, 19, 20))
    full = "|".join("%d~400~1.0~K%d" % (k, k) for k in list(range(13)) + [22, 23, 24, 25, 26, 27, 28, 29]) + "|b10~1|b20~1|b22~1"
    u.on_midi(sx(0x38, 0x52, 0, 1, *T(comp)))
    u.on_midi(sx(0x38, 0x52, 1, 1, *T(full)))
    try:
        for wide in (False, True):
            PAGE.set_viewport_size({"width": 1900, "height": 1200})
            go("mixer.html")
            wait("the EQ's last row", lambda: "OUTPUT" in PAGE.inner_text("#strips"))
            if wide:
                PAGE.keyboard.press("w")
            PAGE.locator(".strip").nth(1).locator(".izone").hover(position={"x": 3, "y": 60})      # beside the knobs: over one, the wheel turns it
            for _ in range(12):
                PAGE.mouse.wheel(0, 150)
                PAGE.wait_for_timeout(40)
            PAGE.wait_for_timeout(400)
            r = PAGE.evaluate("""() => { const z = [...document.querySelectorAll('.izone')], b = z[1].querySelector('.eqb .row:last-child').getBoundingClientRect();
              return { hidden: b.bottom - z[1].getBoundingClientRect().bottom, tops: z.map(e => Math.round(e.scrollTop)) }; }""")
            assert r["hidden"] <= 0.5, (wide, r)
            assert len(set(r["tops"])) == 1 and r["tops"][0] > 50, (wide, r)
    finally:
        world()


def test_encoder_lines_are_centred_and_as_far_from_every_knob():
    """the open line round each encoder: the knob in its middle, the same gap on every drawing"""
    js = """() => [...document.querySelectorAll('[data-arc]')].map(a => { const [x, y] = a.dataset.at.split(',').map(Number), s = a.ownerSVGElement;
      const at = n => [...s.querySelectorAll('[data-knob=' + n + ']')].map(c => ({ x: +c.getAttribute('cx'), y: +c.getAttribute('cy'), r: +c.getAttribute('r') }))
        .filter(c => Math.abs(c.x - x) < 0.01).sort((p, q) => Math.abs(p.y - y) - Math.abs(q.y - y))[0];
      const cap = at('cap'), body = at('body'), k = s.viewBox.baseVal.height / 720;
      return [(cap.y - cap.r - (y - a.dataset.arc)) / k, (+a.dataset.arc + y - (body.y + body.r)) / k]; })"""
    for path, n in (("index.html", 13), ("mapping.html#midicc", 9), ("mapping.html#plugins", 2), ("mapping.html#keys/uf1", 2)):
        PAGE.goto("about:blank")
        go(path)
        wait("the lines", lambda: PAGE.locator("[data-arc]").count() >= n)
        for above, below in PAGE.evaluate(js):
            assert abs(above - below) < 0.3 and 6 < above < 9, (path, above, below)


def test_the_uc1s_lines_and_the_key_crosses_are_on_every_drawing():
    """the UC1's section lines on both its drawings; the circle through NAV and the zoom pad even"""
    lines = "s => document.querySelectorAll(s + ' [data-uc1line]').length"
    go("index.html")
    n = PAGE.evaluate(lines, "#rig")
    assert n >= 15, n
    go("mapping.html#plugins")
    wait("the UC1", lambda: PAGE.evaluate(lines, ".face-uc1") == n)
    even = """() => [...document.querySelectorAll('[data-cross]')].map(c => { const b = c.getBBox(), L = c.getTotalLength();
      const at = f => c.getPointAtLength(f * L), x = b.x + b.width / 2, y = b.y + b.height / 2;
      const gap = [0.125, 0.375, 0.625, 0.875].map(at).map(p => Math.hypot(p.x - x, p.y - y)); return [b.width - b.height, Math.max(...gap) - Math.min(...gap)]; })"""
    for path, k in (("index.html", 2), ("mapping.html#keys", 1), ("mapping.html#keys/uf1", 1)):
        PAGE.goto("about:blank")
        go(path)
        wait("the crosses", lambda: PAGE.locator("[data-cross]").count() == k)
        for wh, gap in PAGE.evaluate(even):
            assert abs(wh) < 0.1 and gap < 0.1, (path, wh, gap)


def test_every_strip_draws_every_knob():
    """a strip with little mapped has the same places as a full one, dashed, on the same lines"""
    u = build()["uf8"]
    full = "|".join("%d~400~1.0~K%d" % (k, k) for k in list(range(13)) + [22, 23, 24, 25, 26, 27, 28, 29]) + "|" + "|".join("b%d~1" % k for k in (8, 9, 10, 11, 20, 21, 22, 23, 24, 26))
    u.on_midi(sx(0x38, 0x52, 0, 1, *T(full)))
    u.on_midi(sx(0x38, 0x52, 1, 1, *T("12~500~0.0 dB~In|22~500~0.0 dB~Out")))
    js = """() => [...document.querySelectorAll('.strip')].slice(0, 2).map(s => { const y0 = s.getBoundingClientRect().top;
      return { holes: s.querySelectorAll('.knob, .sw, .cell .hole').length, dashed: s.querySelectorAll('.cell .hole').length,
               lines: [...s.querySelectorAll('.rlab, .bhead')].map(e => Math.round(e.getBoundingClientRect().top - y0)) }; })"""
    try:
        for wide in (False, True):
            PAGE.set_viewport_size({"width": 1900, "height": 1200})
            mixer(pre=True)
            wait("strips", lambda: PAGE.locator(".strip").nth(1).locator(".knob").count() == 2)
            if wide:
                PAGE.keyboard.press("w")
                PAGE.wait_for_timeout(300)
            a, b = PAGE.evaluate(js)
            assert a["dashed"] == 7 and b["dashed"] == a["holes"] - 2 and a["holes"] == b["holes"], (a, b)
            assert a["lines"] == b["lines"], (wide, a["lines"], b["lines"])
    finally:
        world()


def test_every_menu_has_its_arrow():
    for path in ("index.html", "mapping.html#keys", "mapping.html#instruments"):
        go(path)
        wait("menus", lambda: any(s.is_visible() for s in PAGE.locator("select").all()))
        for s in PAGE.locator("select").all():
            assert "svg" in s.evaluate("e => getComputedStyle(e).backgroundImage"), path


def test_help_text_is_readable():
    """grey text on the pages' own greys: at least 4.5 to 1"""
    go("index.html")
    r = PAGE.evaluate("""() => { const s = getComputedStyle(document.documentElement), L = h => { const v = [1, 3, 5].map(i => parseInt(h.trim().slice(i, i + 2), 16) / 255)
      .map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
      const m = L(s.getPropertyValue('--muted')); return ['--bg', '--panel', '--card', '--tile', '--ctl'].map(n => [n, (m + .05) / (L(s.getPropertyValue(n)) + .05)]); }""")
    assert all(x[1] >= 4.5 for x in r), r


CUT_OFF = """() => { const b = document.getElementById('bar');
  return [...b.querySelectorAll('a, button, select, summary, .pill')].filter(e => { const r = e.getBoundingClientRect();
    return r.width && !e.closest('.menu') && (r.right > innerWidth + 1 || r.left < 0); }).map(e => e.textContent.trim()); }"""


def test_the_bar_never_cuts_anything_off():
    for path in ("index.html", "mixer.html", "mapping.html#keys", "mapping.html#instruments"):
        PAGE.set_viewport_size({"width": 1920, "height": 900})
        go(path)
        for w in (1920, 1600, 1280, 1000, 900):
            PAGE.set_viewport_size({"width": w, "height": 900})
            PAGE.wait_for_timeout(200)
            assert not PAGE.evaluate(CUT_OFF), (path, w, PAGE.evaluate(CUT_OFF))
        assert PAGE.locator("#aboutBtn").count() == 1
        about()
        wait("About", lambda: PAGE.locator("#about").count() == 1)
        PAGE.keyboard.press("Escape")
        PAGE.set_viewport_size({"width": 1920, "height": 900})
        wait("back in the bar", lambda: PAGE.locator("#moreMenu nav, #moreMenu #foldBar").count() == 0)


def test_options_start_stop_and_the_light_are_the_same_everywhere():
    """at the right end of every page's bar: Options, one button that says Start or Stop, Bridge Running in green or Bridge Stopped in red"""
    end = """() => { const L = [...document.querySelectorAll('#bar > *')].filter(e => e.getClientRects().length).slice(-3);
      return [L.map(e => e.id + ': ' + e.innerText.trim()).join(' | '), getComputedStyle(document.querySelector('#statusText')).color, ...L.map(e => Math.round(e.getBoundingClientRect().left))]; }"""
    pages = ("index.html", "mixer.html", "mapping.html#keys", "mapping.html#instruments", "mapping.html#midicc")
    asked, seen = [], {}
    for up in (True, False):
        PAGE.unroute("**/api/st*")
        PAGE.route("**/api/status", lambda r: r.fulfill(json={"running": up, "agent": False, "message": ""}))
        for w in ("stop", "start"):
            PAGE.route("**/api/" + w, lambda r: (asked.append(r.request.url.rsplit("/", 1)[1]), r.fulfill(json={"running": up, "message": ""})))
        for path in pages:
            for w in (1920, 1000):
                PAGE.set_viewport_size({"width": w, "height": 900})
                go(path)
                want = "optBtn: Options | barRun: Stop | status: Bridge Running" if up else "optBtn: Options | barRun: Start | status: Bridge Stopped"
                wait("%s at %d: %s" % (path, w, want), lambda: PAGE.evaluate(end)[0] == want or (w == 1000 and PAGE.evaluate(end)[0].startswith(want.split(" | status")[0])))
                if w == 1920:
                    seen.setdefault(up, set()).add(tuple(PAGE.evaluate(end)[1:]))
        PAGE.click("#barRun")
    assert asked == ["stop", "start"] and len(seen[True]) == len(seen[False]) == 1, (asked, seen)      # in one place on every page
    (a,), (b,) = seen[True], seen[False]
    assert a[0] == "rgb(111, 220, 130)" and b[0] == "rgb(255, 125, 116)", (a, b)
    PAGE.unroute("**/api/st*")


RATIO = """([a, b]) => { const c = document.createElement('canvas').getContext('2d');
  const L = v => { c.fillStyle = v; c.fillRect(0, 0, 1, 1); const d = [...c.getImageData(0, 0, 1, 1).data].slice(0, 3).map(x => x / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
    return .2126 * d[0] + .7152 * d[1] + .0722 * d[2]; }, x = L(a), y = L(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }"""


PICK = "([q, h, live]) => { const i = document.querySelector(q); i.value = h; i.dispatchEvent(new Event('input', { bubbles: true })); if (!live) i.dispatchEvent(new Event('change', { bubbles: true })); }"


def test_the_accent_is_yours_and_reads_well():
    """any colour, one for every page; text on it and in it at least 4.5 to 1, and none of the start's gray left behind"""
    var = "n => getComputedStyle(document.documentElement).getPropertyValue(n).trim()"
    rgb = lambda h: "rgb(%d, %d, %d)" % tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
    nav = "() => getComputedStyle(document.querySelector('.sections a.on')).backgroundColor"
    go("mixer.html")
    open_options()
    q, back = "#accentRow input[type=color]", PAGE.locator("#accentRow button")
    assert PAGE.input_value(q) == "#929292" and not back.is_visible() and PAGE.evaluate(var, "--sel") == "#929292"
    start = {v: PAGE.evaluate(var, v) for v in ("--sel", "--onsel", "--selhov", "--selbg", "--pick", "--link")}      # as the style sheet has it
    PAGE.evaluate(PICK, [q, "#929293", False])                         # as good as the same, but worked out
    for v, h in start.items():
        assert all(abs(int(h[i:i + 2], 16) - int(PAGE.evaluate(var, v)[i:i + 2], 16)) <= 2 for i in (1, 3, 5)), (v, h, PAGE.evaluate(var, v))
    for n in ("#929292", "#7340d8", "#2563d6", "#0b7680", "#dcc800", "#ff8a1a", "#ff0000", "#808080", "#767676", "#ffffff", "#000000", "#00ff00", "#0000ff", "#3a1010"):
        PAGE.evaluate(PICK, [q, n, False])
        sel, ink, hov, bg, pick, link = (PAGE.evaluate(var, v) for v in ("--sel", "--onsel", "--selhov", "--selbg", "--pick", "--link"))
        assert sel == n or n in ("#000000", "#3a1010"), (n, sel)
        for a in (".sections a.on",):                                  # the page you're on
            wait("%s in %s" % (a, n), lambda: PAGE.evaluate("q => { const s = getComputedStyle(document.querySelector(q)); return [s.backgroundColor, s.borderTopColor]; }", a) == [rgb(sel), rgb(sel)])      # filled with it
        for a, b in ((ink, sel), (ink, hov), ("#eceef1", bg), ("#bcc0c8", bg), (pick, "#33363b"), (link, "#393c42")):
            assert PAGE.evaluate(RATIO, [a, b]) >= 4.5, (n, a, b, PAGE.evaluate(RATIO, [a, b]))
    PAGE.evaluate(PICK, [q, "#ff8a1a", True])                          # while you choose: shown, not kept
    assert PAGE.evaluate(var, "--sel") == "#ff8a1a" and PAGE.evaluate("() => localStorage.getItem('accent')") == "#3a1010"
    PAGE.evaluate("() => localStorage.setItem('accent', 'teal')")      # chosen from the seven there were
    for path in ("index.html", "mapping.html#keys", "mixer.html"):
        go(path)
        assert PAGE.evaluate(var, "--sel") == "#0b7680" and PAGE.evaluate(nav) == rgb("#0b7680"), path
    open_options()
    back.click()
    assert PAGE.evaluate(nav) == rgb("#929292") and not back.is_visible() and PAGE.input_value(q) == "#929292"


def test_no_purple_is_written_into_a_rule():
    """a purple in the pages' own rules is the accent's, by its name (but CYCLE, which is purple on the UF1)"""
    import colorsys
    web = os.path.join(ROOT, "bridge", "ui", "web")
    for f in ("mirror.css", "mapping.css", "mixer.css", "finish.css", "system.css", "light.css"):
        for line in open(os.path.join(web, f), encoding="utf-8"):
            if "CYCLE" in line:
                continue
            for h in re.findall(r"#([0-9a-fA-F]{6})\b", line):
                hue, sat, val = colorsys.rgb_to_hsv(*(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)))
                assert not (.68 < hue < .82 and sat > .2 and val > .2), (f, line.strip())


def test_the_sends():
    """SENDS over the pan and fader: up in the UF8's send mode, open; only the sends the track has; level, on, pre or post"""
    u = build()["uf8"]
    def sends(s, dests):
        for k in range(8):
            u.on_midi(sx(0x38, 0x53, s, k, *T(dests.get(k, ""))))
    full = "() => [...document.querySelectorAll('.strip')].every(s => Math.abs([...s.children].reduce((n, e) => n + e.offsetHeight, 0) - s.clientHeight) <= 1)"
    try:
        PAGE.set_viewport_size({"width": 2400, "height": 1100})
        sends(0, {0: "Verb", 2: "Slap"}); sends(1, {k: "FX %d" % (k + 1) for k in range(8)})
        u.on_midi(sx(0x38, 0x50, 0, 2, 96, 0, *T("-6.0"))); u.on_midi(sx(0x38, 0x50, 0, 13, 127, 127)); u.on_midi(sx(0x38, 0x50, 0, 23, 127, 127))
        go("mixer.html")
        wait("strips", lambda: PAGE.locator(".strip").count() == 8)
        key = PAGE.locator('#bar [data-foldall="snd"]')
        assert PAGE.locator(".sends").count() == 0 and "off" in key.get_attribute("class").split()
        PAGE.evaluate("() => localStorage.setItem('mixer.fold', JSON.stringify({ snd: true }))")          # last left closed
        go("mixer.html")
        u.on_midi(sx(0x38, 0x55, 0, 0))                                # PLUGIN off
        wait("up, and open", lambda: PAGE.locator(".sends").count() == 8 and PAGE.locator(".sends.folded").count() == 0 and key.is_visible())
        z = PAGE.locator(".strip").first
        assert z.locator(".send .l").all_inner_texts() == ["Verb", "Slap"] and PAGE.locator(".strip").nth(1).locator(".send").count() == 8
        assert PAGE.locator(".strip").nth(2).locator(".send").count() == 0 and "No sends" in PAGE.locator(".strip").nth(2).locator(".sends").inner_text()
        assert z.locator(".dynb").count() == 1 and PAGE.evaluate(full), PAGE.evaluate("() => [...document.querySelector('.strip').children].map(e => [e.className, e.offsetHeight]).concat(document.querySelector('.strip').clientHeight)")     # the plug-in's parts stay
        where = PAGE.evaluate("() => { const y = q => document.querySelector('.strip ' + q).getBoundingClientRect(); return [y('.izone').bottom, y('.sends').top, y('.sends').bottom, y('.foot').top].map(Math.round); }")
        assert where[0] == where[1] and where[2] == where[3], where
        assert z.locator(".sbt .prepost").all_inner_texts() == ["POST", "PRE"] and [c.get_attribute("aria-pressed") for c in z.locator(".sbt .byp").all()] == ["true", "false"]
        # two to a row; the buttons right of the knob, the name and level below both, as wide as half the strip
        at = PAGE.evaluate("""() => [...document.querySelectorAll('.strip')[1].querySelectorAll('.send')].map(c => ['.knob', '.byp', '.prepost', '.l', '.vw'].map(q => { const r = c.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }))""")
        assert len({a[0][1] for a in at}) == 4 and all([b[0][1] for b in at].count(a[0][1]) == 2 for a in at), at
        for knob, on, pre, name, level in at:
            assert on[0] >= knob[2] and pre[0] >= knob[2] and on[3] <= pre[1] and pre[3] <= knob[3] + 1 and name[1] >= knob[3] and level[1] >= name[3] and level[2] - level[0] >= 60 and name[2] - name[0] >= 60, at
        to_cubase.clear()
        z.locator('[data-flip="13"]').click(); z.locator('[data-flip="21"]').click(); z.locator('[data-flip="15"]').click()
        wait("off, before the fader, on", lambda: [m[5:9] for m in sent(0x1F)] == [[0, 13, 0, 0], [0, 21, 127, 127], [0, 15, 127, 127]])
        b = z.locator(".send .knob").first.bounding_box()
        to_cubase.clear()
        PAGE.mouse.move(b["x"] + 17, b["y"] + 17); PAGE.mouse.down(); PAGE.mouse.move(b["x"] + 17, b["y"] - 23, steps=5); PAGE.mouse.up()
        wait("turned up", lambda: sent(0x1F) and all(m[6] == 2 for m in sent(0x1F)) and ((sent(0x1F)[-1][7] << 7) | sent(0x1F)[-1][8]) / 16383 > 0.9)
        PAGE.keyboard.press("s")
        wait("folded", lambda: PAGE.locator(".sends.folded").count() == 8 and PAGE.evaluate(full))
        u.on_midi(sx(0x38, 0x55, 0, 1))
        wait("gone with PLUGIN on", lambda: PAGE.locator(".sends").count() == 0)
        u.on_midi(sx(0x38, 0x55, 0, 0))
        wait("open again", lambda: PAGE.locator(".sends").count() == 8 and PAGE.locator(".sends.folded").count() == 0)
        u.on_midi(sx(0x38, 0x55, 0, 1))
        open_options()
        assert PAGE.get_attribute('[data-show="sndAuto"]', "aria-pressed") == "true"
        PAGE.click('[data-show="sndAuto"]')
        wait("always", lambda: PAGE.locator(".sends").count() == 8)
        PAGE.click('[data-show="snd"]')
        wait("never", lambda: PAGE.locator(".sends").count() == 0)
    finally:
        for s in (0, 1):
            sends(s, {})
        world()


def test_options_show_on_and_off_without_the_accent():
    go("mixer.html")
    open_options()
    look = """q => [...document.querySelectorAll('#optPanel ' + q)].map(b => { const s = getComputedStyle(b); return [s.color, s.backgroundColor, s.borderTopColor]; })"""
    grey = lambda c: max(c) - min(c) <= 12
    rgb = lambda t: [int(x) for x in t[t.index("(") + 1:-1].split(",")[:3]]
    for q in (".many:not(.ptiles) button", ".pick2 button"):      # (the panels are pictures, the chosen one outlined)
        on, off = PAGE.evaluate(look, q + ".on"), PAGE.evaluate(look, q + '[aria-pressed="false"]')
        assert len(on) > 2 and len(off) > 2 and len({str(x) for x in on}) == 1 and len({str(x) for x in off}) == 1, (q, on, off)
        assert all(grey(rgb(c)) for c in on[0] + off[0]), (q, on[0], off[0])
        assert sum(rgb(on[0][1])) > sum(rgb(off[0][1])) + 120, (q, on[0], off[0])
        for c, b, _ in (on[0], off[0]):
            assert PAGE.evaluate(RATIO, ["#%02x%02x%02x" % tuple(rgb(c)), "#%02x%02x%02x" % tuple(rgb(b))]) >= 4.5, (q, c, b)


def test_the_filters_have_their_graph():
    """HPF and LPF as wide as half the strip each, with one graph over both, one by each knob, or none"""
    u = build()["uf8"]
    def flt(hp, lp, on=1):
        u.on_midi(sx(0x38, 0x52, 0, 1, *T("1~300~%s~HPF|0~700~%s~LPF|2~500~0.0 dB~HF Gain" % (hp, lp))))
        u.on_midi(sx(0x38, 0x56, 0, 1, *T("p~1|b54~%d" % on)))
    # the curve's height at its left end, middle and right end: 0 passes, 1 gone
    ends = """n => { const g = document.querySelectorAll('.strip .fltb .fgr')[n], h = g.viewBox.baseVal.height, y = [...g.querySelector('.ln').getAttribute('d').matchAll(/ (-?[\\d.]+)/g)].map(m => +m[1] / h);
      return [y[0], y[20], y[40]].map(v => Math.round(v * 100) / 100); }"""
    try:
        PAGE.set_viewport_size({"width": 2400, "height": 1100})
        flt("100 Hz", "5.0 kHz")
        go("mixer.html")
        z = PAGE.locator(".strip").first.locator(".fltb")
        one = lambda: z.locator("svg.fgr").count() == 1 and PAGE.evaluate(ends, 0)[0] >= 1 and PAGE.evaluate(ends, 0)[1] < .3 and PAGE.evaluate(ends, 0)[2] >= .9
        wait("one over both, to start with", one)
        open_options()
        PAGE.click('[data-opt="fgraph"][data-val="small"]')
        wait("two graphs", lambda: z.locator("svg.fgr").count() == 2)
        hp, lp = PAGE.evaluate(ends, 0), PAGE.evaluate(ends, 1)
        assert hp[0] >= 1 and hp[2] < .3 and lp[0] < .3 and lp[2] >= 1, (hp, lp)
        assert "at 100 Hz" in z.locator("svg.fgr").first.get_attribute("aria-label") and "at 5000 Hz" in z.locator("svg.fgr").nth(1).get_attribute("aria-label")
        flt("400 Hz", "OUT")
        wait("moved, and out", lambda: PAGE.evaluate(ends, 0)[1] > hp[1] and len(set(PAGE.evaluate(ends, 1))) == 1)
        flt("400", "12.5")                                          # numbers alone: hertz for the one, kilohertz for the other
        wait("no units", lambda: "at 400 Hz" in z.locator("svg.fgr").first.get_attribute("aria-label") and "at 12500 Hz" in z.locator("svg.fgr").nth(1).get_attribute("aria-label"))
        assert PAGE.locator(".strip").nth(1).locator(".fltb .fgr.blank").count() == 2                      # nothing mapped: outlines
        cols = PAGE.evaluate("() => [...document.querySelector('.strip .fltb').querySelectorAll('.duo')].map(e => Math.round(e.getBoundingClientRect().width))")
        assert len(cols) == 2 and cols[0] == cols[1] >= 60, cols
        PAGE.click('[data-opt="fgraph"][data-val="wide"]')
        flt("100 Hz", "5.0 kHz")
        wait("one over both", one)
        PAGE.click('[data-opt="fgraph"][data-val="off"]')
        wait("none", lambda: PAGE.locator(".fgr").count() == 0 and z.locator(".knob").count() == 2)
    finally:
        u.on_midi(sx(0x38, 0x56, 0, 1))
        world()


def test_the_kinds_of_plug_in_have_your_colours():
    """Options > Plug-in colors: a swatch for each kind; the boxes, the legend and the UF8's slot keys follow; Default goes back"""
    from core import settings
    had = settings.read_raw()
    box = "() => [...document.querySelectorAll('.strip')[0].querySelectorAll('button.box:not(.empty)')].map(b => getComputedStyle(b).backgroundColor)"
    try:
        go("mixer.html")
        wait("boxes", lambda: PAGE.evaluate(box) == ["rgb(63, 201, 214)", "rgb(242, 220, 58)"])
        open_options()
        assert PAGE.locator("#kinds .kswatch").count() == 5 and not PAGE.locator("#kinds button").first.is_visible()
        PAGE.evaluate(PICK, ['[data-kind="strip"] input', "#ffa14a", False])
        wait("orange", lambda: PAGE.evaluate(box)[0] == "rgb(255, 161, 74)" and PAGE.evaluate("() => getComputedStyle(document.querySelector('#legend .k-strip')).backgroundColor") == "rgb(255, 161, 74)")
        wait("kept", lambda: ((settings.read_raw().get("surfaces") or {}).get("uf8") or {}).get("colours") == {"Slot: channel strip": [255, 161, 74]})
        go("mapping.html#keys")                                    # Key Mapping has the same one, and the same picker
        PAGE.click("#tabof-colors")
        wait("the slot colour", lambda: PAGE.locator(".kswatch.mine input").count() >= 1)
        assert PAGE.locator(".kswatch.mine input").first.input_value() == "#ffa14a"
        PAGE.evaluate(PICK, [".kswatch.mine input", "#123456", False])
        wait("kept from there", lambda: settings.read_raw()["surfaces"]["uf8"]["colours"] == {"Slot: channel strip": [18, 52, 86]})
        go("mixer.html")
        open_options()
        wait("back to offer", lambda: PAGE.locator('[data-kind="strip"] button').is_visible() and PAGE.input_value('[data-kind="strip"] input') == "#123456")
        PAGE.click('[data-kind="strip"] button')
        wait("as built", lambda: PAGE.evaluate(box) == ["rgb(63, 201, 214)", "rgb(242, 220, 58)"] and not ((settings.read_raw().get("surfaces") or {}).get("uf8") or {}).get("colours"))
    finally:
        settings.put_section("surfaces", "uf8", ((had or {}).get("surfaces") or {}).get("uf8") or {})


def test_the_bars_buttons_are_one_height():
    PAGE.set_viewport_size({"width": 2400, "height": 900})
    mixer(pre=True, cs=True, rt=True)
    h = PAGE.evaluate("() => [...document.querySelectorAll('#foldBar > button, #optBtn, #barRun, #status')].filter(e => e.offsetWidth).map(e => e.offsetHeight)")
    assert len(h) == 19 and set(h) == {34}, h
    assert PAGE.evaluate("() => Math.min(...[...document.querySelectorAll('#mixTransport .tk svg')].map(e => e.getBoundingClientRect().width))") >= 20
    # the routing screen: the track's two in outline, the plug-in's three filled, white on each
    u = build()["uf8"]
    u.on_midi(sx(0x38, 0x56, 0, 1, *T("p~1|o~EFD~|b54~1")))
    try:
        wait("three parts", lambda: PAGE.locator(".strip").first.locator(".route g[class^=p-]").count() == 3)
        fills = PAGE.evaluate("() => [...document.querySelector('.route').querySelectorAll('g')].map(g => [g.textContent, getComputedStyle(g.querySelector('rect')).fill, getComputedStyle(g.querySelector('text')).fill])")
        assert [f[0] for f in fills] == ["INSERTS", "CUBASE CS", "EQ", "FILT", "DYN"] and fills[0][1] == fills[1][1] and len({f[1] for f in fills}) == 4, fills
        assert all(PAGE.evaluate(RATIO, f[1:]) >= 4.5 for f in fills), fills
    finally:
        u.on_midi(sx(0x38, 0x56, 0, 1))


def test_names_from_cubase_never_run():
    """a track, plug-in, control or send called like HTML shows as it is; a script that got in all the same doesn't run"""
    u = build()["uf8"]
    evil = '"><img src=x onerror=window.pwned=1><b>'
    try:
        PAGE.evaluate("() => { delete window.pwned; }")
        go("mixer.html")
        u.on_midi(sx(0x01, 0, *T(evil[:24]))); u.on_midi(sx(0x38, 0x39, 0, *T(evil)))
        u.on_midi(sx(0x38, 0x51, 0, *T("1~comp~1~1~" + evil + "~")))
        u.on_midi(sx(0x38, 0x53, 0, 0, *T(evil)))
        u.on_midi(sx(0x38, 0x52, 0, 1, *T("1~300~" + evil + "~" + evil)))
        u.on_midi(sx(0x38, 0x55, 0, 0))
        wait("shown as text", lambda: "<img" in PAGE.locator(".strip").first.inner_text())
        PAGE.wait_for_timeout(300)
        assert PAGE.locator("img").count() == 0 and PAGE.evaluate("() => window.pwned") is None
        said = PAGE.evaluate("""() => new Promise(r => { document.addEventListener('securitypolicyviolation', e => r(e.effectiveDirective));
          const d = document.createElement('div'); d.innerHTML = '<img src="x" onerror="window.pwned = 1">'; document.body.append(d); setTimeout(() => r('ran: ' + window.pwned), 1500); })""")
        assert said.startswith("script-src") and PAGE.evaluate("() => window.pwned") is None, said
    finally:
        world()


def test_automation_cues_and_in_out():
    """READ and WRITE at the foot of the fader area, as SOLO, CUT and SEL but apart from them; cues and in / out off until asked for"""
    u = build()["uf8"]
    try:
        for f, hi in ((29, 127), (30, 0), (31, 64), (35, 127), (39, 0)):
            u.on_midi(sx(0x38, 0x50, 0, f, hi, 0, *(T("-9.0") if f == 31 else [])))
        for k, t in ((0, "Mono In"), (1, "DRUMS"), (2, "Drummer")):
            u.on_midi(sx(0x38, 0x57, 0, k, *T(t)))
        PAGE.set_viewport_size({"width": 2400, "height": 1200})
        mixer()
        z = PAGE.locator(".strip").first
        assert PAGE.locator(".cues").count() == 0
        at = lambda q: PAGE.evaluate("q => { const r = document.querySelector('.strip ' + q).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }", q)
        sel, read, write, db = at('[data-sw="sel"] i'), at('[data-sw="read"] i'), at('[data-sw="write"] i'), at(".dbro")
        assert sel[2] - sel[0] == read[2] - read[0] == write[2] - write[0] and max(sel[0], read[0], write[0]) - min(sel[0], read[0], write[0]) <= 1, (sel, read, write)
        assert read[1] - sel[3] > 30 and write[1] > read[3] and 0 < db[1] - write[3] < 30, (sel, read, write, db)
        assert [z.locator('[data-sw="%s"]' % k).get_attribute("aria-pressed") for k in ("read", "write")] == ["true", "false"]
        to_cubase.clear()
        z.locator('[data-sw="write"]').click(); z.locator('[data-sw="read"]').click()
        wait("asked of Cubase", lambda: [m[4:9] for m in to_cubase if m[4] == 0x1F] == [[0x1F, 0, 30, 127, 127], [0x1F, 0, 29, 0, 0]])
        # a short fader area: side by side, R and W; nothing over anything else at any height
        for h in (560, 640, 700, 760, 820, 900, 1100):
            PAGE.set_viewport_size({"width": 1400, "height": h})
            PAGE.wait_for_timeout(120)
            over = PAGE.evaluate("""() => { const v = [...document.querySelector('.strip .fleft').querySelectorAll('.lamp, .dbro')].map(e => e.getBoundingClientRect()).filter(r => r.height), f = document.querySelector('.strip .foot').getBoundingClientRect();
              return v.some((a, i) => a.bottom > f.bottom + 1 || v.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); }""")
            assert not over, h
        PAGE.set_viewport_size({"width": 2400, "height": 1200})
        mixer(cue=True, io=True)
        assert z.locator(".ends b").all_inner_texts() == ["Mono In", "DRUMS"] and z.locator(".cues .send .l").all_inner_texts() == ["Drummer"]
        assert PAGE.locator(".strip").nth(1).locator(".cues").inner_text().endswith("No cue mixes")
        to_cubase.clear()
        z.locator('.cues [data-flip="39"]').click()
        wait("cue 1 before the fader", lambda: [m[4:9] for m in to_cubase if m[4] == 0x1F] == [[0x1F, 0, 39, 127, 127]])
        to_cubase.clear()
        z.locator('.cues .knob').hover()
        PAGE.mouse.wheel(0, -100)
        wait("its level", lambda: any(m[4] == 0x1F and m[6] == 31 and (m[7] << 7 | m[8]) / 16383 > .5 for m in to_cubase))
        PAGE.keyboard.press("u")
        wait("folded by its key", lambda: PAGE.locator(".cues.folded").count() == 8)
        PAGE.keyboard.press("u")
    finally:
        world()


def test_graphs_and_clock_share_a_colour():
    """Options > Graphs and clock: yellow, a lit key's amber or the meters' green, on the Mixer only; the drawn UF1 stays as it is"""
    u = build()["uf8"]
    look = """() => { const g = (q, p) => { const e = document.querySelector(q); return e && getComputedStyle(e)[p]; };
      return [g('.eqb .eqline', 'stroke'), g('.fltb .fgr .ln', 'stroke'), g('#mixTransport:not(.none) .tclock', 'color')]; }"""
    try:
        PAGE.set_viewport_size({"width": 2400, "height": 1200})
        u.on_midi(sx(0x38, 0x52, 0, 1, *T("1~300~47 Hz~HPF|0~900~12.0 kHz~LPF|b10~1|b54~1")))
        u.on_midi(sx(0x38, 0x54, 0, 1, *EQ_BYTES))
        mirror.transport(clock=[0x06, 0x5B, 0x4F])
        mixer()
        wait("drawn", lambda: all(PAGE.evaluate(look)))
        assert set(PAGE.evaluate(look)) == {"rgb(200, 240, 60)"}
        open_options()
        for val, want in (("#4aa3ff", "rgb(74, 163, 255)"), ("#3fbf5f", "rgb(63, 191, 95)")):
            PAGE.evaluate(PICK, ['[data-color="drawCol"] input', val, False])
            wait(val, lambda: set(PAGE.evaluate(look)) == {want})
        go("index.html")
        assert PAGE.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--graph').trim()") == "#c8f03c"
        go("mixer.html")
        wait("kept", lambda: set(PAGE.evaluate(look)) == {"rgb(63, 191, 95)"})
        PAGE.evaluate("() => { const v = JSON.parse(localStorage.getItem('mixer.view')); v.drawCol = 'amber'; localStorage.setItem('mixer.view', JSON.stringify(v)); }")
        go("mixer.html")                                           # chosen by its name, before v0.67
        wait("amber", lambda: set(PAGE.evaluate(look)) == {"rgb(243, 187, 128)"})
        open_options()
        for name, hx, want in (("amber", "#f3bb80", "rgb(243, 187, 128)"), ("the UF1's yellow", "#c8f03c", "rgb(200, 240, 60)"), ("green", "#00f900", "rgb(0, 249, 0)")):
            PAGE.click('[data-color="drawCol"] [data-col="%s"]' % hx)      # the ready ones
            wait(name, lambda: set(PAGE.evaluate(look)) == {want} and PAGE.locator('[data-color="drawCol"] .on').get_attribute("data-col") == hx)
    finally:
        world()


KNOBS = "0~900~12.0 kHz~LPF|1~300~47 Hz~HPF|2~600~-10.3 dB~HF Gain|3~600~5.5 kHz~HF Freq|4~300~-10.6 dB~HMF Gain|5~500~12.0 kHz~HMF Freq|6~400~1.3~HMF Q|7~400~-14.2 dB~LMF Gain|8~400~484 Hz~LMF Freq|9~300~1.3~LMF Q|10~200~68 Hz~LF Freq|11~500~-13.9 dB~LF Gain|23~150~-88.8 ms~Gate Release|24~150~200 ms~Hold|25~200~-22.0 dB~Gate Threshold|26~300~-12.0 dB~Range|27~300~490 ms~Release|28~450~-12.0 dB~Threshold|29~160~4.0~Ratio|b8~1|b11~0|b20~1|b21~0|b23~1|b24~0|b26~0"
# in the console's columns: what a line or a panel's edge comes too near to (a value's box 3 px, the rest 1.5), and what lies over something else
NEAR = """() => { const out = []; document.querySelectorAll('.kcols').forEach(c => { const pts = [], cr = c.getBoundingClientRect(); c.querySelectorAll('.ksteps path').forEach(p => { const M = p.getScreenCTM(), n = p.getTotalLength(); for (let a = 0; a <= n; a++) { const q = p.getPointAtLength(a), x = q.x * M.a + M.e, y = q.y * M.d + M.f; if (x > cr.left + 5 && x < cr.right - 5) pts.push([x, y]); } });
  const E = [...c.querySelectorAll('.vw, .knob, .l, .kname, .sw, .hole, .grled')].map(e => [e, e.getBoundingClientRect()]).filter(a => a[1].width);
  E.forEach(([e, r], i) => { const d = Math.min(...pts.map(([x, y]) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))));
    if (d < (e.className === 'vw' ? 3 : 1.5) && r.bottom < cr.bottom - 1 && r.top > cr.top + 1) out.push([e.className, e.textContent, d]);
    E.slice(i + 1).forEach(([f, q]) => { if (!e.contains(f) && !f.contains(e) && r.right > q.left + 1 && q.right > r.left + 1 && r.bottom > q.top + 1 && q.bottom > r.top + 1) out.push(['over', e.className + ' ' + e.textContent, f.className + ' ' + f.textContent, Math.round(r.top - cr.top), Math.round(q.top - cr.top), cr.width]); }); }); }); return out; }"""


def test_the_knobs_as_on_the_console():
    """Options > Layout > Knobs: Console. DYNAMICS and EQ in two columns with the stepped lines, or with the panels between
    them, clear of every value; the same height on a strip with nothing mapped; the knobs still work"""
    u = build()["uf8"]
    try:
        PAGE.set_viewport_size({"width": 1900, "height": 2100})
        mixer(); open_options()
        assert PAGE.locator(".kcols").count() == 0
        PAGE.click('[data-opt="knobs"][data-val="console"]')
        u.on_midi(sx(0x38, 0x52, 0, 1, *T(KNOBS)))
        wait("both sections, on every strip", lambda: PAGE.locator(".kcols").count() == 16 and "490" in PAGE.inner_text(".strip .dynb .kcols"))
        assert PAGE.locator(".strip:first-child .kcols .knob").count() == 17 and PAGE.locator(".strip:first-child .kcols .sw").count() == 7
        for wide, says in (("normal", "always"), ("wide", "always"), ("wide", "touch"), ("normal", "touch")):
            PAGE.click('[data-opt="width"][data-val="%s"]' % wide); PAGE.click('[data-opt="values"][data-val="%s"]' % says)
            PAGE.mouse.move(5, 5)
            near = NEAR if says == "always" else NEAR.replace("'.vw, .knob", "'.knob")      # (the values lie on their labels)
            for p in ("off", "gray", "muted", "color", "solid"):
                PAGE.click('[data-opt="panels"][data-val="%s"]' % p)
                wait(p, lambda: PAGE.locator(".ksteps .kline").count() == (16 if p == "off" else 0))
                assert PAGE.evaluate(near) == [], (wide, says, p, PAGE.evaluate(near)[:6])
        edge = "() => { const p = document.querySelector('.ksteps path'), g = document.querySelector('.kcols'); return [getComputedStyle(p).stroke !== 'none' && getComputedStyle(p).stroke !== 'rgba(0, 0, 0, 0)', getComputedStyle(g, '::before').backgroundImage.includes('grain.png')]; }"
        off = PAGE.evaluate(edge)
        PAGE.click('[data-opt="lines"]'); PAGE.click('[data-opt="texture"][data-val="textured"]')
        assert off != PAGE.evaluate(edge) and PAGE.evaluate(edge)[1] and not off[1]      # the panels' lines and grain here too
        assert all(len(set(PAGE.evaluate("q => [...document.querySelectorAll(q)].map(e => e.offsetHeight)", q))) == 1 for q in (".dynb", ".eqb"))
        to_cubase.clear()
        PAGE.locator('.strip:first-child .kcols .knob[data-knob="28"]').hover()
        PAGE.mouse.wheel(0, -120)
        wait("a turn", lambda: len(sent(0x1E)) > 0)
        PAGE.click('[data-opt="width"][data-val="narrow"]')
        wait("narrow strips have their own", lambda: PAGE.locator(".kcols").count() == 0)
    finally:
        world()


# text on what lies behind it, by contrast: what falls below 3.6 (off, faint and drawn things aside)
FAINT = """() => { const P = s => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.fillStyle = s; x.fillRect(0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const L = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); }, over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const back = e => { const st = []; for (; e; e = e.parentElement) { const s = getComputedStyle(e), m = s.backgroundImage.match(/rgba?\\([^)]*\\)/g); if (m) st.push(P(m[m.length >> 1])); const c = P(s.backgroundColor); st.push(c); if (c[3] > .98 || (m && st[st.length - 2][3] > .98)) break; } let r = [185, 185, 185, 1]; while (st.length) r = over(st.pop(), r); return r; };
  const out = [], w = document.createTreeWalker(document.body, 4); let n; while (n = w.nextNode()) { const e = n.parentElement, r = e.getBoundingClientRect(); if (!n.textContent.trim() || !r.width || e.closest('svg, .lcd, .scope, script, style, .face, #rig, .bcv, .route, .none, .off, :disabled, .tname, .ptiles')) continue;
    let o = 1; for (let q = e; q; q = q.parentElement) o *= +getComputedStyle(q).opacity; if (o < .7 || getComputedStyle(e).visibility === 'hidden') continue;
    const b = back(e), a = L(b), d = L(over(P(getComputedStyle(e).color), b)), k = (Math.max(a, d) + .05) / (Math.min(a, d) + .05); if (k < 3.6) out.push([n.textContent.trim().slice(0, 20), e.className, +k.toFixed(1)]); } return out; }"""


def test_the_light_theme():
    """Options > Look > Theme: dark to start with, light or the Mac's; on every page, kept; its text to be read everywhere; the
    screens and the drawn controllers as they are; the values in the middle of their boxes"""
    theme = lambda: PAGE.evaluate("() => document.documentElement.dataset.theme")
    lum = "q => { const c = getComputedStyle(document.querySelector(q)), m = (c.backgroundImage.match(/rgba?\\([^)]*\\)/g) || [c.backgroundColor]).pop().match(/[\\d.]+/g); return (+m[0] + +m[1] + +m[2]) / 3; }"
    PAGE.set_viewport_size({"width": 1900, "height": 1300})
    PAGE.emulate_media(color_scheme="dark")
    mixer(); open_options(False)
    assert theme() == "dark"
    screens = [PAGE.evaluate(lum, q) for q in (".lcd", ".mtr")]
    PAGE.click("#tabof-look") if PAGE.locator("#tabof-look").count() else PAGE.click('[data-totab="look"]')
    PAGE.click('[data-theme-pick="light"]')
    assert theme() == "light" and PAGE.evaluate(lum, ".strip") > 170 and PAGE.evaluate(lum, "#bar") > 190
    assert [PAGE.evaluate(lum, q) for q in (".lcd", ".mtr")] == screens
    for t in ("show", "look", "layout", "app"):
        PAGE.click('[data-totab="%s"]' % t)
        assert PAGE.evaluate(FAINT) == [], (t, PAGE.evaluate(FAINT)[:8])
    PAGE.click("#optClose")
    PAGE.locator(".strip .box.empty").first.click()
    wait("the browser", lambda: PAGE.locator(".ppkinds button.on").count() == 1)
    assert PAGE.evaluate(FAINT) == [], PAGE.evaluate(FAINT)[:8]
    for path in ("mapping.html#keys", "mapping.html#keys/uf1", "mapping.html#plugins", "mapping.html#instruments", "mapping.html#midicc", "index.html"):
        PAGE.goto("about:blank"); go(path)
        assert theme() == "light" and PAGE.evaluate(FAINT) == [], (path, PAGE.evaluate(FAINT)[:8])
    open_options(False)                                        # on the other pages: with the rest of the App's
    PAGE.click('[data-theme-pick="auto"]')
    wait("the Mac's, dark", lambda: theme() == "dark")
    PAGE.emulate_media(color_scheme="light")
    wait("and light, as it changes", lambda: theme() == "light")
    go("mixer.html"); open_options()
    PAGE.locator('.otab:has(#themeAt) .oreset').click(); PAGE.locator('.otab:has(#themeAt) .oreset').click()
    wait("dark again", lambda: theme() == "dark" and PAGE.locator('[data-theme-pick].on').get_attribute("data-theme-pick") == "dark")


def test_values_on_touch():
    """Options > Layout > Knob values: On touch. A value takes its label's place while its knob is turned, here or on the hardware,
    or pointed at, then the label is back; the rows are lower; a fader's value stays; a click still types one in"""
    u = build()["uf8"]
    say = """k => { const c = document.querySelector('.strip .knob[data-knob="' + k + '"]').closest('.cell'), v = c.querySelector('.vw'); return [getComputedStyle(v).opacity, getComputedStyle(c.querySelector('.l')).visibility, v.innerText.replace(/\\s/g, '')]; }"""
    tall = "() => ['.fltb', '.dynb', '.eqb'].map(q => document.querySelector(q).offsetHeight)"
    try:
        PAGE.set_viewport_size({"width": 1900, "height": 1900})
        mixer(); u.on_midi(sx(0x38, 0x52, 0, 1, *T(KNOBS)))
        wait("the knobs", lambda: PAGE.locator(".strip:first-child .dynb .knob").count() >= 7)
        always = PAGE.evaluate(tall)
        open_options(); PAGE.click('[data-opt="values"][data-val="touch"]'); PAGE.click("#optClose"); PAGE.mouse.move(5, 5)
        PAGE.wait_for_timeout(1700)
        assert all(a - b >= 17 for a, b in zip(always, PAGE.evaluate(tall))), (always, PAGE.evaluate(tall))
        assert PAGE.evaluate(say, 28)[:2] == ["0", "visible"] and PAGE.locator(".strip:first-child .dbro").is_visible()
        u.on_midi(sx(0x38, 0x52, 0, 1, *T(KNOBS.replace("28~450~-12.0 dB", "28~470~-11.0 dB"))))      # turned on the hardware
        wait("its value", lambda: PAGE.evaluate(say, 28) == ["1", "hidden", "-11.0dB"])
        assert PAGE.evaluate(say, 27)[:2] == ["0", "visible"]
        wait("and its label again", lambda: PAGE.evaluate(say, 28)[:2] == ["0", "visible"])
        k = PAGE.locator('.strip:first-child .knob[data-knob="27"]')
        k.hover()
        assert PAGE.evaluate(say, 27) == ["1", "hidden", "490ms"]
        b = k.bounding_box(); PAGE.mouse.down(); PAGE.mouse.move(b["x"] + 10, b["y"] - 120, steps=4)      # dragged off it, still held
        u.on_midi(sx(0x38, 0x52, 0, 1, *T(KNOBS.replace("27~300~490 ms", "27~500~700 ms"))))
        wait("live in the hand", lambda: PAGE.evaluate(say, 27) == ["1", "hidden", "700ms"])
        PAGE.mouse.up()
        PAGE.mouse.move(5, 5); PAGE.wait_for_timeout(1700)
        u.on_midi(sx(0x38, 0x52, 0, 1, *T(re.sub(r"~(\d+)~", lambda m: "~%d~" % (int(m[1]) // 2 + 7), KNOBS))))      # a preset: all of them at once
        PAGE.wait_for_timeout(500)
        assert PAGE.locator(".strip:first-child .cell.said").count() == 0
        k.hover(); PAGE.locator('.strip:first-child .cell:has([data-knob="27"]) .vw').click()
        assert PAGE.locator(".vtype").count() == 1 and PAGE.locator(".vtype").is_visible()
        PAGE.keyboard.press("Escape")
    finally:
        world()


def test_the_accent_on_a_light_page():
    """an accent of your own shows in light where it does in dark: the page's tab, the selected strip, its insert, the UF8's eight; the
    fader area's three grounds with their lettering readable"""
    PAGE.set_viewport_size({"width": 1900, "height": 1200})
    mixer()
    PAGE.evaluate("() => { localStorage.setItem('theme', 'light'); localStorage.setItem('accent', '#2f7fe0'); }")
    go("mixer.html")
    for n in range(8):
        build()["uf8"].leds[(n, 2)] = 1 if n == 0 else 0
    wait("selected", lambda: PAGE.locator(".strip.sel").count() == 1 and PAGE.locator(".boxes .on").count() > 0)
    got = lambda: PAGE.evaluate("""() => { const g = (q, p) => { const e = document.querySelector(q); return e && getComputedStyle(e)[p]; }; return [g('.sections .on', 'borderTopColor'), g('.strip.sel', 'borderTopColor'), g('.box.on:not(.bc)', 'outlineColor'), g('.slot.on:not(.bc)', 'borderTopColor')]; }""")
    wait("all in the accent", lambda: set(got()) == {"rgb(47, 127, 224)"})
    look = """() => { const lum = c => { const v = c.match(/[\\d.]+/g).slice(0, 3).map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
      const a = getComputedStyle(document.querySelector('.foot')).backgroundImage.match(/rgb\\([^)]*\\)/g).map(lum), t = lum(getComputedStyle(document.querySelector('.lamp span')).color); return [a[0], Math.min(...a.map(g => (Math.max(g, t) + .05) / (Math.min(g, t) + .05)))]; }"""
    bar = "() => { const g = q => { const s = getComputedStyle(document.querySelector(q)); return [s.backgroundColor, s.color]; }; return [g('.sections a.on'), g('#foldBar button.on'), g('#optBtn')]; }"
    open_options(); seen = []
    for t in ("light", "dark"):                                # the page, the open sections and Options while it's open: filled
        PAGE.evaluate("t => SSLTheme.set(t)", t)
        wait(t, lambda: {tuple(x) for x in PAGE.evaluate(bar)} == {("rgb(47, 127, 224)", PAGE.evaluate(bar)[0][1])})
    PAGE.evaluate("() => SSLTheme.set('light')")
    for p in ("dark", "gray", "light"):
        PAGE.click('[data-opt="plate"][data-val="%s"]' % p); seen.append(PAGE.evaluate(look))
    assert seen[0][0] < seen[1][0] < seen[2][0] and all(c >= 4.5 for _, c in seen), seen
    PAGE.click("#accentRow button:not(.colb)") if PAGE.locator("#accentRow button:not(.colb)").count() else None


def test_the_order_of_the_bar():
    """Options > App > Order: the pages, transport, buttons and plug-in colors in any order, each with a line after it, kept; by
    dragging or the arrow keys; Default goes back; the ends stay put, and what doesn't fit still goes to More"""
    PAGE.set_viewport_size({"width": 2400, "height": 1000})
    row = "() => [...document.querySelectorAll('#bar > *')].filter(e => e.offsetWidth).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map(e => e.id || (e.matches('.sep') ? '|' : '')).filter(Boolean).join(' ')"
    ends = " optBtn barRun status"
    mixer(legend=False)
    assert PAGE.evaluate(row) == "sections | mixTransport | foldBar | lays |" + ends, PAGE.evaluate(row)
    mixer(legend=True); open_options()
    chips = lambda: PAGE.evaluate("() => [...document.querySelectorAll('[data-part]')].map(b => b.textContent)")
    assert chips() == ["Pages", "Transport", "Buttons", "Layouts", "Colors"] and not PAGE.locator("#barOrdBack").is_visible()
    PAGE.drag_and_drop('[data-part="mixTransport"]', '[data-part="legend"]')
    wait("to the end", lambda: PAGE.evaluate(row) == "sections | foldBar | lays | legend | mixTransport |" + ends)
    PAGE.locator('[data-part="sections"]').focus(); PAGE.keyboard.press("ArrowRight"); PAGE.keyboard.press("ArrowRight"); PAGE.keyboard.press("ArrowRight")
    want = "foldBar | lays | legend | sections | mixTransport |" + ends
    wait("by the keys, still in hand", lambda: PAGE.evaluate(row) == want and PAGE.evaluate("() => document.activeElement.dataset.part") == "sections")
    go("mapping.html#keys"); go("mixer.html")
    assert PAGE.evaluate(row) == want
    PAGE.set_viewport_size({"width": 1100, "height": 1000})
    wait("into More", lambda: PAGE.locator("#moreMenu #foldBar").count() == 1 and PAGE.evaluate(row).startswith("sections | mixTransport |"))
    PAGE.set_viewport_size({"width": 2400, "height": 1000})
    wait("and back in its place", lambda: PAGE.evaluate(row) == want)
    open_options(); PAGE.click("#barOrdBack")
    wait("as it was", lambda: PAGE.evaluate(row) == "sections | mixTransport | foldBar | lays | legend |" + ends and not PAGE.locator("#barOrdBack").is_visible())


def test_the_knob_rings_color():
    """Options > Look > Knob rings: amber, one of the ready colors or any; on the strips' knobs, dark and light"""
    ring = "() => getComputedStyle(document.querySelector('#strips .knob')).backgroundImage"
    mixer(); open_options()
    assert "rgb(243, 187, 128)" in PAGE.evaluate(ring) and PAGE.locator('[data-color="ringCol"] .on').get_attribute("data-col") == "#f3bb80"
    PAGE.click('[data-color="ringCol"] [data-col="#00f900"]')
    wait("green", lambda: "rgb(0, 249, 0)" in PAGE.evaluate(ring))
    PAGE.evaluate(PICK, ['[data-color="ringCol"] input', "#4aa3ff", False])
    wait("any", lambda: "rgb(74, 163, 255)" in PAGE.evaluate(ring))
    go("mixer.html")
    wait("kept", lambda: "rgb(74, 163, 255)" in PAGE.evaluate(ring))


def test_every_part_has_its_button():
    """whatever Options can take off the strips has a button in the bar: the EQ graph, pan and names too, with their keys"""
    mixer(name=True)
    parts = PAGE.evaluate("() => [...document.querySelectorAll('.sico [data-show]')].map(b => b.dataset.show)")
    assert len(parts) == 15 and set(parts) <= set(PAGE.evaluate("() => [...document.querySelectorAll('#foldBar [data-foldall]')].map(b => b.dataset.foldall)")), parts
    for w, key, q in (("eqg", "g", ".eqb .scope"), ("pan", "a", ".panrow"), ("name", "n", ".tname")):
        b = PAGE.locator('#foldBar [data-foldall="%s"]' % w)
        seen = lambda: PAGE.locator(q + ":visible").count() > 0
        assert seen(), w
        b.click()
        wait(w + " off", lambda: not seen() and b.get_attribute("aria-pressed") == "false")
        PAGE.keyboard.press(key)
        wait(w + " on", lambda: seen() and b.get_attribute("aria-pressed") == "true")


def test_narrow_strips():
    """Strip width > Narrow: 86 px strips: graphs, lights, small knobs and mixing, the whole fader cap; the selected track's stays in full"""
    u = build()["uf8"]
    widths = "() => [...document.querySelectorAll('.strip')].map(e => Math.round(e.getBoundingClientRect().width))"
    # anything past its strip's sides, or one part's top not level with the other slim strips'
    past = """() => [...document.querySelectorAll('.strip.slim')].flatMap(s => { const r = s.getBoundingClientRect(); return [...s.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect();
      return b.width && b.height && !e.closest('.fold, .li') && (b.left < r.left - 1 || b.right > r.right + 1); }).map(e => e.className.baseVal || e.className || e.tagName); })"""
    level = """() => ['.ins', '.fltb', '.dynb', '.eqb', '.csb', '.sends:not(.cues)', '.cues', '.foot', '.track'].filter(q => new Set([...document.querySelectorAll('.strip.slim ' + q)].map(e => Math.round(e.getBoundingClientRect().top))).size > 1)"""
    def use(**view):
        go("mixer.html")
        PAGE.evaluate("v => localStorage.setItem('mixer.view', JSON.stringify(v))", view)
        go("mixer.html")
        wait("strips", lambda: PAGE.locator(".strip").count() == 8)
        PAGE.wait_for_timeout(300)
    def select(n):
        for s in range(8):
            u.leds[(s, 2)] = 1 if s == n else 0
    try:
        select(1)
        for f, hi, txt in ((2, 64, "-9.0"), (13, 127, ""), (3, 90, "-4.0"), (14, 0, ""), (31, 64, "-12.0"), (35, 127, "")):
            u.on_midi(sx(0x38, 0x50, 0, f, hi, 0, *T(txt)))
        for k, t in ((0, "Drum Verb"), (1, "Room")):
            u.on_midi(sx(0x38, 0x53, 0, k, *T(t)))
        u.on_midi(sx(0x38, 0x57, 0, 2, *T("Drummer")))
        PAGE.set_viewport_size({"width": 1400, "height": 1200})
        use(wide=True)                              # as v0.57 kept it
        assert PAGE.locator("#strips.wide").count() == 1
        use(width="narrow", show={"cue": True, "sndAuto": False})
        assert PAGE.evaluate(widths) == [86, 150] + [86] * 6, PAGE.evaluate(widths)
        small = PAGE.evaluate("() => [...document.querySelectorAll('.strip.slim .tk .knob')].map(e => e.getBoundingClientRect().width)")
        assert len(small) > 20 and max(small) < 32, small
        cap = PAGE.evaluate("""() => { const q = x => document.querySelector('.strip.slim ' + x).getBoundingClientRect(); return [q('.fleft').right, q('.fcap').left, q('.fcap').right, q('.mtr').left]; }""")
        assert cap[0] <= cap[1] and cap[2] <= cap[3], cap
        z = PAGE.locator(".strip").first
        assert z.locator(".bhead b").all_inner_texts() == ["INS", "FILT", "DYN", "EQ", "BUS", "SEND", "CUE"], z.locator(".bhead b").all_inner_texts()
        assert z.locator(".dynb .grled").count() == 1 and z.locator(".lamp:visible").count() == 5
        sends = z.locator(".sends:not(.cues) .send")
        assert sends.count() == 2 and [sends.nth(n).get_attribute("title") for n in (0, 1)] == ["Drum Verb", "Room (off)"] and "off" in sends.nth(1).get_attribute("class").split()
        assert sends.nth(0).locator(".knob").bounding_box()["width"] < 32 and sends.nth(0).locator(".v").inner_text() == "-9.0"
        for q, field in ((".sends:not(.cues)", 2), (".cues", 31)):
            to_cubase.clear()
            z.locator(q + " .knob").first.hover()
            PAGE.mouse.wheel(0, -100)
            wait("its level", lambda: any(m[4] == 0x1F and m[6] == field and (m[7] << 7 | m[8]) / 16383 > .5 for m in to_cubase))
        select(4)                                   # the full one follows the selection
        wait("moved", lambda: PAGE.evaluate(widths) == [86] * 4 + [150] + [86] * 3)
        open_options()
        PAGE.click('[data-opt="selFull"]')
        wait("all alike", lambda: PAGE.evaluate(widths) == [86] * 8)
        PAGE.click('[data-opt="width"][data-val="normal"]')
        wait("normal", lambda: PAGE.evaluate(widths) == [150] * 8)
        assert not PAGE.locator("#selFull").is_visible()
        every = dict({k: True for k in ("cue", "rt", "pre", "cs", "name")}, sndAuto=False)
        for view in ({}, {"ins": "list", "names": "above", "screens": "low"}, {"meter": "plasma", "gr": {"screen": True, "vu": True, "leds": False, "fader": True}, "fgraph": "off"}, {"noFoot": True}):
            for h in (1200, 700, 600):
                PAGE.set_viewport_size({"width": 900, "height": h})
                use(width="narrow", show=every, **view)
                assert not PAGE.evaluate(past) and not PAGE.evaluate(level), (view, h, PAGE.evaluate(past)[:8], PAGE.evaluate(level))
                assert PAGE.evaluate("() => document.querySelectorAll('.strip')[7].getBoundingClientRect().right") <= 900
                assert not PAGE.evaluate(CLASH), (view, h, PAGE.evaluate(CLASH))
    finally:
        go("mixer.html")
        PAGE.evaluate("() => localStorage.removeItem('mixer.view')")
        select(-1)
        world()


def test_copy_paste_and_spill():
    """a plug-in's settings to the same one elsewhere, with Undo; a VCA with its tracks, and back"""
    u = build()["uf8"]
    from services import mixer as M
    asked = lambda cmd: [m[5:-1] for m in to_cubase if m[4] == cmd]
    go("mixer.html")
    wait("strips", lambda: PAGE.locator(".strip").count() == 8)
    cp = PAGE.locator("[data-copy]")
    slot = int(cp.first.get_attribute("data-copy"))
    row = cp.first.locator("xpath=..")
    assert PAGE.locator("[data-paste]").count() == 0
    row.hover()
    assert not row.locator(".nm").is_visible()          # its buttons in place of its name
    to_cubase.clear()
    cp.first.click()
    wait("asked to copy", lambda: any(m[1] == slot and m[2] == 0 for m in asked(0x30)))
    s = asked(0x30)[0][0]
    it = next(i for i in json.loads(mirror.snapshot()[0])["mixer"]["strips"][s]["inserts"] if i["slot"] == slot)
    try:
        u.on_midi(sx(0x38, 0x59, 0, 0, 1, *T("%s|Lead|%s" % (it["name"], it.get("cid") or ""))))
        wait("said so", lambda: "Copied" in PAGE.inner_text(".toast"))
        wait("where it can go", lambda: PAGE.locator("[data-paste]").count() > 0)
        to_cubase.clear()
        PAGE.locator("[data-paste]").first.click()
        wait("asked to paste", lambda: any(m[2] == 1 for m in asked(0x30)))
        u.on_midi(sx(0x38, 0x59, 0, 1, 1, *T("%s|Bass|" % it["name"])))
        wait("pasted, with Undo", lambda: "to Bass" in PAGE.inner_text(".toast") and PAGE.locator(".toast button").count() == 1)
        wait("not offered any more", lambda: PAGE.locator("[data-paste]").count() == 0)
        to_cubase.clear()
        PAGE.click(".toast button")
        wait("undone", lambda: any(m[2] == 2 for m in asked(0x30)))
        u.on_midi(sx(0x38, 0x59, 0, 1, 0, *T("not the same plug-in")))
        wait("why not", lambda: "not the same plug-in" in PAGE.inner_text(".toast"))
        for n in range(8):                          # the keys: the selected track's shown plug-in
            u.leds[(n, 2)] = 1 if n == s else 0
        wait("selected", lambda: PAGE.locator(".strip.sel").count() == 1)
        to_cubase.clear()
        for k in ("c", "v"):
            PAGE.keyboard.press("Meta+" + k)
        wait("both", lambda: [m[2] for m in asked(0x30)] == [0, 1])
        u.on_midi(sx(0x38, 0x3F, 6, *T("VCA")))
        wait("its button", lambda: PAGE.locator("[data-spill]").count() == 1)
        to_cubase.clear()
        PAGE.click("[data-spill]")
        wait("spill", lambda: asked(0x2F) == [[6]])
        u.on_midi(sx(0x38, 0x5E, 0, 1, *T("Drum VCA")))
        name = PAGE.evaluate("() => document.querySelectorAll('.strip')[6].querySelector('.lcd .name').textContent")
        u.on_midi(sx(0x38, 0x5E, 0, 1, *T(name)))
        wait("the way back on its strip", lambda: PAGE.locator("[data-spill].on").inner_text() == "Show all")
        assert not PAGE.locator("#spillBar").is_visible()          # nothing said twice
        size = PAGE.evaluate("() => [document.querySelector('[data-spill]').offsetHeight, document.querySelector('.strip:not(.vca) .slot').offsetHeight]")
        assert size[0] == size[1], size
        to_cubase.clear()
        PAGE.click("[data-spill]")
        wait("back", lambda: asked(0x2F) == [[6]])
        u.on_midi(sx(0x38, 0x5E, 0, 1, *T("A group")))             # one with no button of its own: a line over the strips
        wait("the line", lambda: PAGE.locator("#spillBar button").is_visible() and "A group" in PAGE.inner_text("#spillBar span"))
        to_cubase.clear()
        PAGE.click("#spillBar button")
        wait("back", lambda: asked(0x2F) == [[126]])
        u.on_midi(sx(0x38, 0x5E, 0, 0))
        wait("gone", lambda: not PAGE.locator("#spillBar").is_visible())
        to_cubase.clear()
        PAGE.locator(".strip").nth(6).locator('[data-sw="sel"]').dblclick()
        wait("SEL twice", lambda: asked(0x2F) == [[6]])
        u.on_midi(sx(0x38, 0x5E, 0, 2, *T("Drum VCA")))
        wait("it didn't work", lambda: "MixConsole" in PAGE.inner_text(".toast"))
    finally:
        u.on_midi(sx(0x38, 0x3F, 6, *T("AUDIO")))
        M._update(lambda st: st.update(clip=None, paste=None, spill=None))
        for n in range(8):
            u.leds[(n, 2)] = 0
        world()


def test_a_vca_shows_only_what_it_has():
    """fader, CUT, SOLO, SEL, READ and WRITE work; every other place is drawn, faint and dashed, on the same lines as the tracks'"""
    u = build()["uf8"]
    from services import mixer as M
    look = """() => { const s = document.querySelectorAll('.strip')[1], n = q => s.querySelectorAll(q).length; return { live: n('.knob, [data-field], [data-key], .hk, [data-add], [data-slot], .znote'), holes: n('.hole') > 20, pan: n('.panrow .hole'),
      sends: n('.sends .hole'), lamps: n('.lamp'), fader: n('[data-fader]'), spill: n('[data-spill]'), lines: ['.fltb', '.dynb', '.eqb', '.sends', '.foot', '.fz'].filter(q => document.querySelector('.strip ' + q) && Math.abs(document.querySelector('.strip ' + q).getBoundingClientRect().top - s.querySelector(q).getBoundingClientRect().top) > 1) }; }"""
    try:
        PAGE.set_viewport_size({"width": 1500, "height": 1300})
        for n, t in ((0, "AUDIO"), (1, "VCA")):
            u.on_midi(sx(0x38, 0x5F, 8 + n, 20, 60, 90, 1, *T(t.title())))
            u.on_midi(sx(0x38, 0x60, 8 + n, *T("|" + t)))
        u.on_midi(sx(0x38, 0x51, 8, *T("1~strip~1~1~Strip One~AA")))
        u.on_midi(sx(0x38, 0x52, 8, 1, *T("0~900~20.0 kHz~LPF|1~100~47 Hz~HPF|2~500~0.0 dB~HF Gain|28~450~-12.0 dB~Comp Threshold|b10~1|b22~1")))
        for w in ("normal", "narrow"):
            go("mixer.html")
            PAGE.evaluate("w => localStorage.setItem('mixer.view', JSON.stringify({ width: w, selFull: 'off', one: true, show: { sndAuto: false } }))", w)
            go("mixer.html")
            wait("the VCA", lambda: PAGE.locator(".strip.vca").count() == 1)
            PAGE.wait_for_timeout(200)
            r = PAGE.evaluate(look)
            assert PAGE.evaluate("() => [...document.querySelectorAll('.strip.vca .bhead, .strip.vca .boxes .box')].every(e => getComputedStyle(e).pointerEvents === 'none')"), w      # nothing there to click
            assert r == {"live": 0, "holes": True, "pan": 1, "sends": 2, "lamps": 5, "fader": 1, "spill": 1, "lines": []}, (w, r)
    finally:
        go("index.html")
        PAGE.evaluate("() => localStorage.removeItem('mixer.view')")
        M.hello()
        world()


def test_the_fader_area_is_a_plate_of_its_own():
    """gray to start with; dark or light in Options, its text readable on each; lines between the sections of Options"""
    PAGE.set_viewport_size({"width": 1900, "height": 1000})
    mixer()
    look = """() => { const lum = c => { const v = c.match(/[\\d.]+/g).slice(0, 3).map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
      const grounds = getComputedStyle(document.querySelector('.foot')).backgroundImage.match(/rgb[^)]*\\)/g).map(lum), t = lum(getComputedStyle(document.querySelector('.lamp span')).color);
      return [grounds[0], Math.min(...grounds.map(g => (Math.max(g, t) + .05) / (Math.min(g, t) + .05)))]; }"""
    seen = {}
    open_options()
    assert PAGE.locator('[data-opt="plate"].on').get_attribute("data-val") == "gray"
    for p in ("dark", "gray", "light"):
        PAGE.click('[data-opt="plate"][data-val="%s"]' % p)
        seen[p] = PAGE.evaluate(look)
        assert seen[p][1] >= 4.5, (p, seen[p])
    assert seen["dark"][0] < seen["gray"][0] < seen["light"][0], seen
    lines = PAGE.evaluate("() => [...document.querySelectorAll('.otab')].map(t => [...t.querySelectorAll('b')].map(b => parseFloat(getComputedStyle(b).borderTopWidth)))")
    assert [len(x) for x in lines] == [3, 4, 1, 2] and all(x[0] == (i == 1) and all(x[1:]) for i, x in enumerate(lines)), lines      # (Look starts with the theme, over its first heading)
    PAGE.click('[data-opt="plate"][data-val="gray"]')


def test_texture_and_panels_change_no_size():
    """Options > Look: texture, panels and their lines each on its own; every part of a strip stays where it was. v0.66's one choice carries over"""
    PAGE.set_viewport_size({"width": 1900, "height": 1300})
    boxes = """() => [...document.querySelectorAll('.strip:nth-child(-n+3) :is(.bhead, .row, .cell, .knob, .vw, .foot, .fcap)')].map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); }).join(' ')"""
    look = """() => { const r = document.querySelector('.strip .fn-comp'), f = r && getComputedStyle(r, '::after'), e = r && getComputedStyle(r, '::before');
      return [getComputedStyle(document.querySelector('.strip')).backgroundImage.includes('grain.png'), !!f && f.content !== 'none' && f.backgroundColor, !!e && e.content !== 'none' && e.backgroundColor !== 'rgba(0, 0, 0, 0)']; }"""
    lined = lambda: "on" if PAGE.locator('[data-opt="lines"].on').count() else "off"       # (a switch, the others a choice)
    pick = lambda o, v: PAGE.click('[data-opt="%s"][data-val="%s"]' % (o, v)) if o != "lines" else lined() == v or PAGE.click('[data-opt="lines"]')
    on = lambda: [PAGE.locator('[data-opt="%s"].on' % o).get_attribute("data-val") for o in ("texture", "panels")] + [lined()]
    try:
        for width in ("normal", "narrow"):
            mixer(); open_options()
            pick("width", width)
            if width == "normal":
                assert on() == ["smooth", "off", "on"], on()
            PAGE.wait_for_timeout(500)                             # (the new width settles)
            was, faces = PAGE.evaluate(boxes), set()
            assert len(was) > 200
            for t in ("smooth", "textured"):
                for p in ("off", "gray", "muted", "color"):
                    for n in ("off", "on"):
                        pick("texture", t); pick("panels", p); pick("lines", n)
                        assert PAGE.evaluate(boxes) == was, (width, t, p, n)
                        if width == "normal":
                            r = PAGE.evaluate(look)
                            assert r[0] == (t == "textured") and bool(r[1]) == (p != "off") and r[2] == (p != "off" and n == "on"), (t, p, n, r)
                            faces.add(r[1])
            assert width == "narrow" or len(faces) == 4, faces     # none and three
            pick("texture", "smooth"); pick("panels", "off")
        assert PAGE.evaluate("() => fetch('grain.png').then(r => [r.status, r.headers.get('content-type')])") == [200, "image/png"]
        for old, new in (("paint", ["textured", "off", "on"]), ("panels", ["textured", "muted", "on"]), ("color", ["textured", "color", "on"]), ("smooth", ["smooth", "off", "on"])):
            PAGE.evaluate("f => { const v = JSON.parse(localStorage.getItem('mixer.view')); ['texture', 'panels', 'lines'].forEach(k => delete v[k]); v.finish = f; localStorage.setItem('mixer.view', JSON.stringify(v)); }", old)
            go("mixer.html"); open_options()
            assert on() == new, (old, on())
    finally:
        pick("texture", "smooth"); pick("panels", "off"); pick("lines", "on"); pick("width", "normal")


def test_the_design_system():
    """a heading, a choice, a switch, a tab and a tile look the same wherever they are; only where you are and what you picked is in the accent"""
    PAGE.set_viewport_size({"width": 1900, "height": 1100})
    css = "([q, ps]) => { const e = [...document.querySelectorAll(q)].find(e => e.offsetWidth); if (!e) return null; const s = getComputedStyle(e); return ps.map(p => s[p]); }"
    font, face = ["fontSize", "fontWeight", "color"], ["color", "backgroundColor", "borderTopColor", "boxShadow"]
    parts = {"heading": (font, [("mixer.html", ".otab b"), ("index.html", ".obody > b"), ("mapping.html#keys", ".psec > h3"), ("mapping.html#plugins", ".card > h3"), ("mapping.html#plugins", "#picker .empty > h3")]),
             "choice": (face, [("mixer.html", ".pick2 .on"), ("index.html", ".pick2 .on"), ("mapping.html#keys", ".seg .on"), ("mapping.html#plugins", ".seg .on"), ("mapping.html#instruments", ".seg .on")]),
             "switch": (["width", "height", "backgroundColor"], [("mapping.html#keys", "label.follow input:checked"), ("mapping.html#midicc", "label.follow input:checked"), ("mapping.html#instruments", "label.follow input:checked")]),
             "tab": (["color", "borderBottomColor", "backgroundColor"], [("mixer.html", ".tabbar .on"), ("mapping.html#keys", ".tabbar .on"), ("mapping.html#instruments", ".pagebar .tab.sel"), ("mapping.html#midicc", ".ccprof .on")]),
             "tile": (face, [("mixer.html", ".sico .on"), ("mixer.html", "#bar .foldbar .on"), ("mapping.html#keys", ".skpills .on"), ("mapping.html#plugins", ".chips .on")])}
    sel = None
    for part, (ps, where) in parts.items():
        seen = {}
        for path, q in where:
            PAGE.goto("about:blank"); go(path)
            if "mapping" not in path:
                open_options()
            wait("%s on %s" % (q, path), lambda: PAGE.evaluate(css, [q, ps]) is not None)
            PAGE.mouse.move(5, 5); PAGE.wait_for_timeout(200)
            seen[path + " " + q] = str(PAGE.evaluate(css, [q, ps]))
            sel = sel or PAGE.evaluate("() => { const e = document.body.appendChild(document.createElement('i')); e.style.background = 'var(--selbg)'; const c = getComputedStyle(e).backgroundColor; e.remove(); return c; }")
        assert len(set(seen.values())) == 1, (part, seen)
        assert sel not in str(seen), (part, "in the accent")
    css1 = lambda q: PAGE.evaluate(css, [q, ["backgroundColor"]])
    PAGE.goto("about:blank"); go("mixer.html")                     # the browsers' filters
    wait("a strip", lambda: PAGE.locator(".box.empty").count() > 0)
    PAGE.locator(".box.empty").first.click()
    wait("the plug-in browser", lambda: css1(".ppkinds .on") is not None)
    assert css1(".ppkinds .on") != [sel] and css1(".pprow.at") in (None, [sel]), css1(".ppkinds .on")
    PAGE.keyboard.press("Escape")
    go("mapping.html#plugins")
    wait("the picked one", lambda: PAGE.locator(".item.sel").count() == 1)
    assert PAGE.evaluate(css, [".item.sel", ["backgroundColor"]]) == [sel]
    PAGE.goto(PAGE.url.split("/mapping.html")[0] + "/system.html") # the reference page has them all
    assert PAGE.locator(".card h3").all_inner_texts() == ["Text", "Surfaces", "Tabs", "Choice", "Switch", "Tiles", "Buttons", "Filters and lists"], (PAGE.url, PAGE.locator(".card h3").all_inner_texts())


def test_key_mapping_in_tabs():
    """the key you picked, the soft-key banks, every color: one at a time; a click on the drawing opens the right one"""
    PAGE.set_viewport_size({"width": 1900, "height": 1100})
    PAGE.goto("about:blank"); go("mapping.html#keys")
    on = lambda: PAGE.locator("#picker .tabbar .on").inner_text()
    wait("the banks", lambda: on() == "Soft keys" and PAGE.locator(".skrowkey").count() == 8)
    PAGE.locator(".skrowkey").nth(1).click()
    wait("its editor below", lambda: PAGE.locator("#picker .sklbl").count() == 1 and on() == "Soft keys")
    PAGE.click("#tabof-key")
    wait("and on Key", lambda: PAGE.locator("#picker .sklbl").count() == 1 and PAGE.locator(".skrowkey").count() == 0)
    PAGE.click("#tabof-colors")
    wait("the colors", lambda: PAGE.locator("#picker .krole").count() > 10 and PAGE.locator(".skrowkey").count() == 0)
    PAGE.locator(".face .kkey.cmd").first.click()
    wait("the key", lambda: on() == "Key" and PAGE.locator("#picker .kpick select").count() >= 1)
    PAGE.keyboard.press("Escape")
    PAGE.locator("#tabof-key").focus(); PAGE.keyboard.press("ArrowRight")
    wait("by the arrow", lambda: on() == "Soft keys" and PAGE.evaluate("() => document.activeElement.id") == "tabof-soft")


def test_the_mixer_as_it_starts():
    """a new install, nothing chosen: the screens and names at the bottom, muted panels without lines, green meters and graphs, gray accent"""
    PAGE.set_viewport_size({"width": 1900, "height": 1100})
    go("mixer.html"); open_options()
    on = PAGE.evaluate("""() => { const o = {}; document.querySelectorAll('#optPanel [data-opt].on').forEach(b => { o[b.dataset.opt] = b.dataset.val; }); return o; }""")
    assert on == {"texture": "smooth", "panels": "muted", "plate": "gray", "meter": "seg", "fgraph": "small", "width": "normal", "knobs": "rows", "values": "always", "screens": "low", "names": "below", "nameCol": "on"}, on      # (switches that are off: no lines, not the selected in full)
    off = PAGE.evaluate("() => [...document.querySelectorAll('#optPanel [data-show]:not(.on)')].map(b => b.dataset.show)")
    assert off == ["pre", "cs", "cue", "legend"], off
    assert PAGE.evaluate("() => [...document.querySelectorAll('#optPanel [data-grshow].on')].map(b => b.dataset.grshow)") == ["bcvu", "leds"]
    assert [PAGE.input_value('[data-color="%s"] input' % c) for c in ("meterCol", "drawCol", "ringCol")] == ["#00f900", "#00f900", "#f3bb80"] and PAGE.evaluate("() => document.documentElement.dataset.theme") == "dark" and PAGE.input_value("#accentRow input") == "#929292"
    assert [PAGE.input_value('[data-kind="%s"] input' % k) for k in ("strip", "eq", "comp", "fx", "other")] == ["#3fc9d6", "#f2dc3a", "#6bdc86", "#ff7dbd", "#f2f2f2"]
    assert not PAGE.evaluate("() => [...document.querySelectorAll('.colrow button:not(.colb), .krows button')].some(b => getComputedStyle(b).visibility !== 'hidden' && !b.disabled)")      # nothing to go back from
    r = PAGE.evaluate("() => { const s = document.querySelector('.strip'), y = q => s.querySelector(q).getBoundingClientRect().top; return [y('.sec.ins') < y('.lcdwrap'), y('.lcdwrap') < y('.track'), y('.track') < y('.tname'), Math.abs([...s.children].reduce((n, e) => n + e.offsetHeight, 0) - s.clientHeight) <= 1]; }")
    assert all(r), r


def test_the_tabs_of_options():
    """one at a time, remembered, by the arrows too; Reset, asked twice, puts back only its own tab"""
    PAGE.set_viewport_size({"width": 1900, "height": 1000})
    mixer(); open_options(False)
    shown = lambda: PAGE.evaluate("() => [...document.querySelectorAll('.otab')].filter(t => t.offsetHeight).map(t => t.dataset.tab)")
    PAGE.click('[data-totab="show"]')
    assert shown() == ["show"] and PAGE.locator(".sico button").count() == PAGE.locator(".sico button svg").count() == 15
    PAGE.keyboard.press("ArrowRight")
    assert shown() == ["look"] and PAGE.evaluate("() => document.activeElement.dataset.totab") == "look"
    go("mixer.html"); open_options(False)
    assert shown() == ["look"]
    PAGE.click('[data-opt="panels"][data-val="color"]')
    PAGE.evaluate(PICK, ['[data-color="meterCol"] input', "#4aa3ff", False])
    PAGE.click('[data-totab="layout"]'); PAGE.click('[data-opt="names"][data-val="above"]')
    PAGE.click('[data-totab="look"]')
    reset = PAGE.locator("#tab-look .oreset")
    reset.click()
    assert "again" in reset.inner_text() and PAGE.locator('[data-opt="panels"][data-val="color"].on').count() == 1
    reset.click()
    assert reset.inner_text() == "Reset to defaults" and PAGE.locator('[data-opt="panels"][data-val="muted"].on').count() == 1
    assert PAGE.input_value('[data-color="meterCol"] input') == "#00f900"
    PAGE.click('[data-totab="layout"]')
    assert PAGE.locator('[data-opt="names"][data-val="above"].on').count() == 1
    PAGE.locator("#tab-layout .oreset").dblclick()
    assert PAGE.locator('[data-opt="names"][data-val="below"].on').count() == 1
    PAGE.click('[data-totab="show"]')


def test_the_screens_have_a_key():
    """L, or their icon: the screens off every strip and back, wherever they are, the strips still full"""
    PAGE.set_viewport_size({"width": 1900, "height": 1000})
    full = "() => [...document.querySelectorAll('.strip')].every(s => Math.abs([...s.children].reduce((n, e) => n + e.offsetHeight, 0) - s.clientHeight) <= 1)"
    mixer(); open_options()
    for where in ("low", "top"):
        PAGE.click('[data-opt="screens"][data-val="%s"]' % where)
        for off in (lambda: PAGE.keyboard.press("l"), lambda: PAGE.click('#bar [data-foldall="scr"]')):
            assert PAGE.locator(".strip .lcdwrap").count() == 8
            off()
            wait("gone", lambda: PAGE.locator(".strip .lcdwrap").count() == 0 and PAGE.evaluate(full) and PAGE.get_attribute('#bar [data-foldall="scr"]', "aria-pressed") == "false")
            PAGE.keyboard.press("l")
            wait("back", lambda: PAGE.locator(".strip .lcdwrap").count() == 8 and PAGE.evaluate(full))
    assert PAGE.inner_text('[data-setkey="scr"]') == "L"


def test_names_without_the_tracks_colors():
    """Options > Look > Names in track colors, off: one look on every strip, readable on each fader area"""
    PAGE.set_viewport_size({"width": 1900, "height": 1000})
    mixer(name=True); open_options()
    look = "() => [...document.querySelectorAll('.tname')].map(e => { const s = getComputedStyle(e); return [s.backgroundImage, s.backgroundColor, s.color].join('|'); })"
    assert len(set(PAGE.evaluate(look))) > 1
    PAGE.click('[data-opt="nameCol"]')
    seen = set()
    hexes = lambda t: ["#%02x%02x%02x" % tuple(int(x) for x in m) for m in re.findall(r"rgb\((\d+), (\d+), (\d+)\)", t)]
    for p in ("dark", "gray", "light"):
        PAGE.click('[data-opt="plate"][data-val="%s"]' % p)
        one = set(PAGE.evaluate(look))
        assert len(one) == 1, (p, one)
        c = hexes(one.copy().pop())
        assert len(c) == 3 and all(PAGE.evaluate(RATIO, [c[2], g]) >= 7 for g in c[:2]), (p, c)
        seen |= one
    assert len(seen) == 3
    PAGE.click('[data-opt="nameCol"]')
    assert len(set(PAGE.evaluate(look))) > 1


def test_cycle_and_click_in_their_keys_colors():
    """the transport's cycle and click as the UF1's keys are: purple and amber, or the color its lamp has"""
    css = "k => getComputedStyle(document.querySelector('#mixTransport [data-t=' + k + ']')).color"
    PAGE.set_viewport_size({"width": 1900, "height": 1000})
    was = dict(mirror.STATE["uf1"]["keys"]), mirror.STATE["uf1"].get("online")
    try:
        mirror.transport(clock=[0x06, 0x5B, 0x4F], lit=["CYCLE", "CLICK"])
        go("mixer.html")
        rgb = lambda k: [int(x) for x in re.findall(r"\d+", PAGE.evaluate(css, k))]
        wait("both lit", lambda: PAGE.locator("#mixTransport .tk.on").count() == 2)
        cy, cl = rgb("CYCLE"), rgb("CLICK")
        assert cy[2] > cy[0] > cy[1] and cl[0] > cl[1] > cl[2] + 80, (cy, cl)
        with mirror._lock:
            mirror.STATE["uf1"]["online"] = True
            mirror.STATE["uf1"]["keys"]["CLICK"] = [0, 200, 255]
            mirror._bump()
        wait("the key's own", lambda: rgb("CLICK") == [0, 200, 255])
    finally:
        with mirror._lock:
            mirror.STATE["uf1"]["keys"].clear(); mirror.STATE["uf1"]["keys"].update(was[0]); mirror.STATE["uf1"]["online"] = was[1]
        mirror.transport(clock=[], lit=[])


def test_section_icons():
    """a section off the strips keeps its icon, faint; Cmd-click brings it and takes it away; all stay in a narrow bar"""
    PAGE.set_viewport_size({"width": 1400, "height": 900})
    mixer()
    at = lambda w: PAGE.locator('#bar [data-foldall="%s"]' % w)
    assert PAGE.locator("#foldBar svg").count() == 16 and PAGE.locator("#bar #foldBar").count() == 1
    assert not PAGE.evaluate("() => { const b = document.getElementById('bar'); return b.scrollWidth > b.clientWidth + 1 || document.getElementById('status').getBoundingClientRect().right > innerWidth - 10; }")
    was = PAGE.locator(".preb").count() > 0
    for want in (not was, was):
        at("pre").click(modifiers=["ControlOrMeta"])
        wait("Pre %s" % want, lambda: (PAGE.locator(".preb").count() > 0) == want and ("off" in at("pre").get_attribute("class").split()) == (not want))
    if was:
        at("pre").click(modifiers=["ControlOrMeta"])
    wait("off", lambda: "off" in at("pre").get_attribute("class").split())
    at("pre").click()                                              # a plain click only says how
    wait("said so", lambda: "-click to show Pre" in PAGE.locator("#toast").inner_text())
    assert PAGE.locator(".preb").count() == 0
    at("eq").hover()
    wait("its name", lambda: PAGE.locator("#tip").is_visible() and PAGE.locator("#tip b").inner_text().split() == ["EQ", "E"])
    PAGE.mouse.move(600, 700)
    wait("gone", lambda: not PAGE.locator("#tip").is_visible())


def test_every_channel_of_the_mixconsole():
    """32 channels: only those in the window are drawn, the selected one comes into view, the UF8's eight are marked"""
    u = build()["uf8"]
    from services import mixer as M
    was = list(u.track_names)
    asked = lambda cmd: [m[5:-1] for m in to_cubase if m[4] == cmd]
    drawn = "() => [...document.querySelectorAll('.strip')].map((e, i) => e.children.length ? i : -1).filter(i => i >= 0)"
    left = "() => document.querySelector('#mixer').scrollLeft"
    def select(n):
        for k in range(32):
            u.on_midi(sx(0x38, 0x50, 8 + k, 12, 127 if k == n else 0, 0))
    try:
        PAGE.set_viewport_size({"width": 1500, "height": 1000})
        for n in range(32):
            u.on_midi(sx(0x38, 0x5F, 8 + n, 20 + 3 * n, 60, 90, 1, *T("Track %d" % (n + 1))))
        u.track_names[:] = ["Track %d" % n for n in range(3, 11)]
        select(0)
        to_cubase.clear()
        go("mixer.html")
        wait("all of them", lambda: PAGE.locator(".strip").count() == 32 and PAGE.locator(".strip.u8").count() == 8)
        assert PAGE.evaluate("() => [...document.querySelectorAll('.strip')].findIndex(e => e.classList.contains('u8'))") == 2
        d = PAGE.evaluate(drawn)
        assert d[0] == 0 and 9 <= len(d) <= 12, d
        wait("the script knows what's in view", lambda: any(m[1:] == [1, 0, 0, len(d)] or m[1:] == [1, 1, 0, len(d)] for m in asked(0x1C)))
        assert not PAGE.locator('[data-chan]:visible').count()
        bar = PAGE.evaluate("""() => { const r = e => e.getBoundingClientRect(), b = document.querySelector('#u8bar'), u = [...document.querySelectorAll('.strip.u8')].map(r), m = r(document.querySelector('#mixer')), q = r(b);
          return [q.height, getComputedStyle(b).backgroundColor === getComputedStyle(document.querySelector('.sections .on')).borderTopColor, Math.abs(q.left - u[0].left) < 1, Math.abs(q.right - u[7].right) < 1, q.top >= m.top && q.bottom <= u[0].top, r(document.querySelector('#strips')).bottom <= m.bottom + 1]; }""")
        assert bar[0] == 9 and all(bar[1:]), bar              # the accent color, over the eight and no more
        select(25)                                   # further on: it comes into the window
        wait("in view", lambda: PAGE.evaluate("() => { const r = document.querySelector('.strip.sel').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.querySelector('.strip.sel').children.length > 0; }"))
        u.track_names[:] = ["Track %d" % n for n in range(1, 9)]
        wait("the UF8 banked: its eight in view", lambda: PAGE.evaluate(left) < 5)
        PAGE.evaluate("() => { document.querySelector('#mixer').scrollLeft = 1e6; }")
        wait("scrolled to the end", lambda: 31 in PAGE.evaluate(drawn) and PAGE.evaluate(left) > 1000)
        to_cubase.clear()
        PAGE.locator(".strip").nth(29).locator(".lcdwrap .lcd").click()
        wait("the UF8 there", lambda: asked(0x31) == [[8 + 29]])
        PAGE.locator(".strip").nth(29).locator('[data-sw="cut"]').click()
        wait("its CUT", lambda: any(m[:2] == [8 + 29, 10] for m in asked(0x1F)))
        for w in ("narrow", "wide", "normal"):
            PAGE.evaluate("v => localStorage.setItem('mixer.view', JSON.stringify({ width: v, one: true }))", w)
            go("mixer.html")
            wait(w, lambda: PAGE.locator(".strip").count() == 32)
            assert not PAGE.evaluate(CUT_OFF), (w, PAGE.evaluate(CUT_OFF))
        for n in range(32, 48):
            u.on_midi(sx(0x38, 0x5F, 8 + n, 60, 60, 60, 1, *T("Track %d" % (n + 1))))
        wait("48, and a way on", lambda: PAGE.locator('[data-chan="next"]').is_visible())
        to_cubase.clear()
        PAGE.click('[data-chan="next"]')
        wait("the next ones", lambda: asked(0x31) == [[127]] and PAGE.locator('[data-chan="first"]').is_visible())
        PAGE.click('[data-chan="first"]')
        wait("back", lambda: asked(0x31) == [[127], [126]])
        PAGE.set_viewport_size({"width": 2560, "height": 1000})
        for n in range(47, 11, -1):                  # fewer: no way on
            u.on_midi(sx(0x38, 0x5F, 8 + n, 0, 0, 0, 0))
        wait("no way on", lambda: PAGE.locator(".strip").count() == 12 and not PAGE.locator("#chanMap").is_visible())
        for n in range(11, 3, -1):                   # spilled: four left
            u.on_midi(sx(0x38, 0x5F, 8 + n, 0, 0, 0, 0))
        wait("four, and four empty places", lambda: PAGE.locator(".strip").count() == 8 and PAGE.locator(".strip.empty").count() == 4)
    finally:
        u.track_names[:] = was
        go("index.html")
        PAGE.evaluate("() => localStorage.removeItem('mixer.view')")
        M.hello()
        world()


def test_the_mixer_clears_when_the_bridge_stops():
    """stopped: eight empty strips, as before Cubase is heard from, no clock; your plug-in colours stay. Running again: all back"""
    from ui import mirror
    look = """() => ({ names: [...document.querySelectorAll('.strip.empty')].length, on: document.querySelectorAll('.strip button.box:not(.empty), .strip .knob[data-knob], .strip.sel, .strip .lamp .lit').length,
      clock: document.querySelector('#mixTransport').classList.contains('none'), off: !document.querySelector('#offline').hidden, kind: getComputedStyle(document.documentElement).getPropertyValue('--k-strip') })"""
    go("mixer.html")
    wait("a session", lambda: PAGE.evaluate(look)["names"] < 8 and PAGE.evaluate(look)["on"] > 0)
    before = PAGE.evaluate(look)
    was = mirror.snapshot
    def gone():
        raise OSError("stopped")
    try:
        mirror.snapshot = gone
        wait("cleared", lambda: PAGE.evaluate(look) == {"names": 8, "on": 0, "clock": True, "off": True, "kind": before["kind"]})
        assert "Press Start" in PAGE.inner_text("#offline") and PAGE.locator(".strip").count() == 8
    finally:
        mirror.snapshot = was
    wait("back", lambda: PAGE.evaluate(look) == before)


def test_buttons_in_a_group_are_one_size():
    """the Mixer's section buttons, and each group in the panels at the right, on every page; one spelling of color"""
    groups = """() => ['#foldBar', '.obody .many', '.obody .line:not(#letterRow) .pick2', '#order', '.skpills', '.skacts', '.ccedit .common', '.sessRow'].flatMap(q => [...document.querySelectorAll(q)].map(g =>
      [q, [...new Set([...g.querySelectorAll('button')].filter(b => b.offsetWidth).map(b => Math.round(b.getBoundingClientRect().width) + 'x' + b.offsetHeight))], [...g.querySelectorAll('button')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent)]))"""
    for size in (1280, 1920, 2560):
        PAGE.set_viewport_size({"width": size, "height": 1200})
        for path in ("mixer.html", "index.html", "mapping.html#keys", "mapping.html#keys/uf1", "mapping.html#midicc", "mapping.html#instruments"):
            go(path)
            if path == "mixer.html":
                wait("strips", lambda: PAGE.locator(".strip").count() == 8)
            for opened in (False, True):
                if opened:
                    open_options()
                    PAGE.wait_for_timeout(150)
                for q, sizes, cut in PAGE.evaluate(groups):
                    w = [int(x.split("x")[0]) for x in sizes]
                    assert not w or max(w) - min(w) <= 1 and len({x.split("x")[1] for x in sizes}) == 1, (size, path, q, sizes)
                    assert not cut, (size, path, q, cut)
            text = PAGE.inner_text("body")
            assert "olour" not in text, (path, re.findall(r".{20}olour.{20}", text)[:3])
            assert PAGE.evaluate("() => [...document.querySelectorAll('.obody .line > span:first-child')].every(e => e.offsetHeight < 24)"), path
            assert not PAGE.evaluate("() => { const b = document.querySelector('.obody'), r = b.getBoundingClientRect().right - parseFloat(getComputedStyle(b).paddingRight); return [...b.querySelectorAll('.line > *, .many')].filter(e => e.getBoundingClientRect().right > r + 1).map(e => e.textContent); }"), path      # nothing past the panel's margin
            assert len(set(PAGE.evaluate("() => [...document.querySelectorAll('.obody .pick2')].map(e => e.offsetWidth).filter(w => w)"))) <= 1, path


def test_the_controllers_options():
    """the controllers beside the light; order, record, sessions and the version in Options"""
    PAGE.set_viewport_size({"width": 1920, "height": 1000})
    go("index.html")
    wait("controllers", lambda: re.match(r"\d of 3 controllers", PAGE.inner_text("#ctlStatus")))
    assert not PAGE.locator("#recNow").is_visible() and "Record" not in PAGE.inner_text("#bar")
    rig = "() => document.getElementById('rig').getBoundingClientRect().right"
    open_options()
    assert PAGE.evaluate(rig) == 1600
    text = PAGE.inner_text("#optPanel")
    assert re.search(r"Version\s+v\S+", text) and all(t in text for t in ("UF8", "UF1", "UC1", "Record", "Sessions", "About")), text
    wait("the list", lambda: "None yet" in PAGE.inner_text("#sessPanel") or PAGE.locator(".sessRow").count())
    PAGE.click("#optClose")
    assert PAGE.evaluate(rig) == 1920
    # recording: a red button with the time in the bar, which stops it
    on = [True]
    PAGE.route(re.compile(r"/record(\?.*)?$"), lambda r: r.fulfill(json={"recording": on[0], "elapsed": 12.3}))
    PAGE.route(re.compile(r"/record/stop(\?.*)?$"), lambda r: (on.__setitem__(0, False), r.fulfill(json={"recording": False})))
    wait("recording", lambda: PAGE.locator("#recNow").is_visible() and "0:12" in PAGE.inner_text("#recNow"))
    PAGE.click("#recNow")
    wait("stopped", lambda: not PAGE.locator("#recNow").is_visible())
    PAGE.unroute(re.compile(r"/record(\?.*)?$"))
    for path in ("mapping.html#keys", "mapping.html#instruments", "mixer.html"):
        go(path)
        open_options()
        if path != "mixer.html":                                   # the page's own editing panel stays in sight beside it
            edge = PAGE.evaluate("() => [document.querySelector('#picker').getBoundingClientRect().right, document.querySelector('#app').scrollWidth - document.querySelector('#app').clientWidth]")
            assert edge[0] <= 1600 and edge[1] <= 0, (path, edge)
        wait("version", lambda: re.search(r"Version\s+v\S+", PAGE.inner_text("#optPanel")))
        if path == "mixer.html":                                   # Esc while it waits for a key keeps Options open
            PAGE.click('[data-setkey="eq"]'); PAGE.keyboard.press("Escape"); PAGE.wait_for_timeout(50)
            assert PAGE.locator("#optPanel").is_visible() and PAGE.inner_text('[data-setkey="eq"]') == "E"
        PAGE.keyboard.press("Escape")
        wait("closed", lambda: not PAGE.locator("#optPanel").is_visible())


# values whose box meets the next one, or whose number and unit don't fit in their box
CLASH = """() => { const v = [...document.querySelectorAll('.vw')].filter(e => e.offsetWidth).map(e => { const b = e.getBoundingClientRect(), c = [...e.children].map(x => x.getBoundingClientRect());
          return [b.left, b.right, b.top, e.textContent, c[0].left < b.left + 1 || c[c.length - 1].right > b.right - 1]; });
          return v.filter((a, i) => a[4] || v.some((b, j) => i !== j && Math.abs(a[2] - b[2]) < 8 && a[0] < b[0] && a[1] > b[0] - 1)).map(a => a[3]); }"""


def test_values_show_their_unit_in_the_box():
    """kHz is one unit, not a k on the number; long values fit; the section bars and dots match"""
    u = build()["uf8"]
    shown = {3: ("5.52 kHz", "5.5|kHz"), 5: ("15500 Hz", "15.5|kHz"), 8: ("350 Hz", "350|Hz"), 10: ("47 Hz", "47|Hz"), 1: ("OUT", "OUT"),
             2: ("-12.04 dB", "-12.0|dB"), 27: ("1200 ms", "1200|ms"), 28: ("-100.0 dB", "-100|dB"), 26: ("-40.0 dB", "-40.0|dB")}
    rest = [k for k in list(range(13)) + [22, 23, 24, 25, 29] if k not in shown]
    u.on_midi(sx(0x38, 0x52, 0, 1, *T("|".join(["%d~400~%s~K%d" % (k, v[0], k) for k, v in shown.items()] + ["%d~400~1.0~K%d" % (k, k) for k in rest]))))
    try:
        PAGE.set_viewport_size({"width": 1900, "height": 1500})
        for wide in (False, True):
            go("mixer.html")
            wait("values", lambda: PAGE.locator(".strip").first.locator('[data-knob="3"]').count() == 1)
            if wide:
                PAGE.keyboard.press("w")
                PAGE.wait_for_timeout(300)
            for k, (_, want) in shown.items():
                got = PAGE.evaluate("k => [...document.querySelector('.strip [data-knob=\"' + k + '\"]').closest('.cell').querySelector('.vw').children].map(e => e.textContent).join('|')", k)
                assert got == want, (k, got, want)
            assert not PAGE.evaluate(CLASH), (wide, PAGE.evaluate(CLASH))
            bars = PAGE.evaluate("""() => [...document.querySelectorAll('.strip')[0].querySelectorAll('.ins .bhead, .izone > .block:not(.folded) > .bhead')].map(h => { const r = h.getBoundingClientRect(), b = h.querySelector('b').getBoundingClientRect();
              return [b.top - r.top, r.bottom - b.bottom, h.nextElementSibling.getBoundingClientRect().top - r.bottom, r.width]; })""")
            assert len(bars) == 4, bars
            for top, under, gap, w in bars:
                assert abs(top - under) <= 1 and abs(gap - bars[0][2]) <= 1 and w == bars[0][3], bars
        dots = PAGE.evaluate("() => [...document.querySelectorAll('.strip')[0].querySelectorAll('.rlab')].filter(e => /GATE|^LF/.test(e.textContent)).map(e => getComputedStyle(e.querySelector('i')).backgroundColor)")
        assert dots == ["rgb(23, 24, 26)"] * 2, dots
        PAGE.keyboard.press("w")
    finally:
        world()


def test_mixer_options():
    """Options: the meters' type and colour, the name plate and the keys, all remembered"""
    def state():
        return PAGE.evaluate("""() => { const s = document.querySelector('.strip'), c = document.getElementById('strips').classList, t = s.querySelector('.tname'), z = s.querySelector('.track').getBoundingClientRect();
          return { plasma: c.contains('plasma'), amber: getComputedStyle(document.getElementById('strips')).getPropertyValue('--gas').trim() === '#f09a34', bars: document.getElementById('bars').hidden ? 0 : 1, gas: s.querySelectorAll('.mtr .col > b').length,
                   name: t && t.getBoundingClientRect().height > 0 ? t.textContent : null, fader: Math.round(z.height), below: t ? t.getBoundingClientRect().top - z.bottom : 0 }; }""")
    def pick(o, v):
        PAGE.locator('[data-opt="%s"][data-val="%s"]' % (o, v)).click()
    PAGE.set_viewport_size({"width": 2400, "height": 1100})
    PAGE.route("**/api/notices", lambda r: r.fulfill(json={"notices": []}))        # a note at the foot would make the faders shorter
    mixer(name=True)
    a = state()
    assert not a["plasma"] and not a["amber"] and a["bars"] == 1 and a["name"] == PAGE.inner_text(".strip .lcd .name") and a["below"] > 0, a
    open_options()
    pick("meter", "plasma"); PAGE.evaluate(PICK, ['[data-color="meterCol"] input', "#f09a34", False]); PAGE.click('[data-show="name"]')
    PAGE.click('[data-setkey="wide"]'); PAGE.keyboard.press("g")
    assert PAGE.inner_text('[data-setkey="wide"]') == "G"
    PAGE.keyboard.press("Escape")
    wait("closed", lambda: not PAGE.locator("#optPanel").is_visible())
    go("mixer.html")
    wait("strips", lambda: PAGE.locator(".strip").count() == 8)
    b = state()
    assert b["plasma"] and b["amber"] and b["gas"] == 2 and b["bars"] == 0 and b["name"] is None and b["fader"] == a["fader"], (a, b)
    for cls in ("wide", "narrow", "normal"):       # its key goes round
        PAGE.keyboard.press("g")
        assert PAGE.locator("#strips." + cls).count() == 1, cls
    open_options()
    pick("meter", "seg"); PAGE.click('[data-color="meterCol"] [data-col="#c8f03c"]'); PAGE.click('[data-show="name"]'); pick("names", "above")
    up = state()
    assert up["below"] < 0 and up["name"] and up["fader"] == a["fader"], up
    pick("names", "below")
    PAGE.click('[data-setkey="wide"]'); PAGE.keyboard.press("w")
    PAGE.mouse.click(1700, 600)                                    # a click beside it leaves it open
    assert PAGE.locator("#optPanel").is_visible() and state() == a
    PAGE.click("#optClose")
    assert not PAGE.locator("#optPanel").is_visible()
    PAGE.set_viewport_size({"width": 1240, "height": 900})       # in a narrow window it lies over the strips
    open_options()
    pick("meter", "plasma")
    assert state()["plasma"] and PAGE.locator('#optPanel [data-val="plasma"].on').count() == 1
    PAGE.click('[data-setkey="eq"]'); PAGE.keyboard.press("q")
    assert PAGE.inner_text('[data-setkey="eq"]') == "Q"
    PAGE.click('[data-setkey="eq"]'); PAGE.keyboard.press("e")
    pick("meter", "seg")


def test_section_bars_sit_close():
    """DYNAMICS and EQ folded: bar on bar, on every strip; open: little room after the last controls"""
    js = """() => [...document.querySelectorAll('.strip')].filter(s => s.querySelector('.eqb')).map(s => { const r = q => s.querySelector(q).getBoundingClientRect();
      return [r('.eqb .bhead').top - r('.dynb .bhead').bottom, r('.eqb .bhead').top - Math.max(...[...s.querySelectorAll('.dynb .row:last-child .cell > *')].map(e => e.getBoundingClientRect().bottom))]; })"""
    full = "|".join("%d~400~1.0~K%d" % (k, k) for k in list(range(13)) + [22, 23, 25, 26, 27, 28, 29]) + "|b23~1|b24~1|b22~1"     # no Hold
    u = build()["uf8"]
    u.on_midi(sx(0x38, 0x52, 0, 1, *T(full)))
    u.on_midi(sx(0x38, 0x52, 1, 1, *T("12~500~0.0 dB~In|22~500~0.0 dB~Out")))
    try:
        go("mixer.html")
        wait("strips", lambda: PAGE.locator(".strip").nth(0).locator(".knob").count() > 5)
        assert PAGE.evaluate(js)[0][1] <= 12, PAGE.evaluate(js)
        assert PAGE.locator(".strip").nth(1).locator(".ledline.blank .led").count() == 10
        PAGE.keyboard.press("d")
        PAGE.wait_for_timeout(300)
        r = PAGE.evaluate(js)
        PAGE.keyboard.press("d")
        assert len(r) >= 2 and all(0 <= x[0] <= 1.5 for x in r), r
    finally:
        world()


def test_strips_are_square_until_wide_and_values_never_touch():
    go("mixer.html")
    wait("values", lambda: PAGE.locator(".vw").count() > 0)
    for h in (1000, 760):                          # as it opens: 150 px, the screen square
        PAGE.set_viewport_size({"width": 1900, "height": h})
        PAGE.wait_for_timeout(200)
        r = PAGE.evaluate("() => ['.strip', '.lcd'].map(q => document.querySelector(q).getBoundingClientRect()).map(b => [b.width, b.height])")
        assert abs(r[0][0] - 150) < 0.5 and abs(r[1][0] - r[1][1]) < 6, r
    assert not PAGE.evaluate(CLASH)
    PAGE.locator('#bar [data-foldall="wide"]').click()
    go("mixer.html")                                # remembered
    wait("values", lambda: PAGE.locator(".wide .vw").count() > 0)
    for w, h in ((1920, 1080), (1760, 1000), (1600, 900), (1300, 700)):
        PAGE.set_viewport_size({"width": w, "height": h})
        PAGE.wait_for_timeout(250)
        across = PAGE.evaluate("() => [...document.querySelectorAll('.strip')].map(s => s.getBoundingClientRect().width)")
        assert len({round(x) for x in across}) == 1 and 219.5 <= across[0] <= 240.5, (w, across)      # wider than Normal, whether they all fit or not
        clash = PAGE.evaluate(CLASH)
        assert not clash, (w, clash)


def test_the_editing_panel_stays_put():
    at = set()
    for path in ("keys", "keys/uf1", "plugins", "instruments", "midicc"):
        PAGE.goto("about:blank")
        go("mapping.html#" + path)
        at.add(round(PAGE.evaluate("() => document.getElementById('picker').getBoundingClientRect().left")))
    assert len(at) == 1, at


def test_a_note_covers_nothing():
    appinfo._write_state({"checked": time.time(), "tried": time.time(),
                          "latest": {"tag": "v98.0.0", "url": "https://example.invalid/", "notes": ""}})
    for path, what in (("mixer.html", "#mixer"), ("index.html", "#rig"), ("mapping.html#keys", "#app")):
        go(path)
        wait("the note", lambda: PAGE.locator(".notice").count() > 0)
        PAGE.wait_for_timeout(200)
        gap = PAGE.evaluate("w => document.getElementById('notices').getBoundingClientRect().top - document.querySelector(w).getBoundingClientRect().bottom", what)
        assert gap >= -0.5, (path, gap)


def test_about_and_diagnostics():
    go("index.html")
    assert PAGE.locator(".brand").count() == 0 and not PAGE.locator("#aboutBtn").is_visible()     # the window's title says SSL Bridge
    about()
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



def test_mixer_layouts_and_a_soft_keys_commands():
    """1-5 keep the mixer as it is; a UF8 key's command (state.view_cmd) opens, closes and recalls; the page says what is open"""
    PAGE.set_viewport_size({"width": 2400, "height": 1100})
    mixer()
    lay = PAGE.locator("#lays button")
    assert lay.count() == 5 and "off" in lay.nth(4).get_attribute("class")
    lay.nth(4).click()                                          # empty: keeps this
    assert "on" in lay.nth(4).get_attribute("class")
    open_now = lambda: views.open_
    wait("the page said", lambda: "eq" in open_now() and "lay5" in open_now())
    keep, views._background = views._background, lambda f, *a: None
    send = lambda what, on: views.press(what)                   # (on: what the press should do)
    send("eq", False)
    wait("eq closed", lambda: "eq" not in open_now())
    assert "on" not in (lay.nth(4).get_attribute("class") or "").split()
    send("lay5", True)
    wait("back", lambda: "eq" in open_now() and "lay5" in open_now())
    send("pan", False)
    wait("pan gone", lambda: "pan" not in open_now())
    send("pan", True)
    wait("pan back", lambda: "pan" in open_now())
    send("lay1", True)
    wait("layout 1", lambda: PAGE.locator("#strips.narrow").count() == 1)
    send("lay2", True)
    wait("layout 2", lambda: "eq" in open_now() and "dyn" not in open_now() and PAGE.locator("#strips.narrow").count() == 0)
    views._background = keep
    PAGE.evaluate("() => localStorage.removeItem('mixer.layouts')")


def test_the_meter_bridge():
    """every track's meter, on two tabs; a click selects the track"""
    PAGE.set_viewport_size({"width": 1500, "height": 850})
    mixer()
    errs = []
    PAGE.on("pageerror", lambda e: errs.append(str(e)))
    go("bridge.html")
    with mirror._lock:
        for i, m in enumerate(mirror.STATE["mixer"]["strips"]):
            m["level"], m["sel"] = -6 - 3 * i, i == 2
            if i < 7:
                m["output"] = "Mix Bus"
        mirror._bump()
    PAGE.wait_for_timeout(600)
    wait("tracks", lambda: not PAGE.locator("#bridgeNone").is_visible())
    PAGE.click('[data-tab="vu"]')
    with mirror._lock:
        for i, m in enumerate(mirror.STATE["mixer"]["strips"]):
            m["level"] = -8 - 2 * i
        mirror._bump()
    PAGE.wait_for_timeout(700)
    del to_cubase[:]
    PAGE.locator("#bridge").click(position={"x": 60, "y": 60})
    wait("selected in Cubase", lambda: sent(0x13) or [m for m in to_cubase if m[0] == 0xF0])
    PAGE.click('[data-tab="rise"]')
    assert not errs, errs
    PAGE.evaluate("() => localStorage.removeItem('bridge.view')")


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
    from core import httpsec
    httpsec.PORTS += (srv.server_port,)      # the app's own page, on a port of the tests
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
            ctx = br.new_context(viewport={"width": 1920, "height": 1000})
            from core import key                   # as if the app had opened the window (ui/web/key.js)
            ctx.add_init_script("try { sessionStorage.setItem('ssl.key', '%s'); } catch (e) { }" % key.current())
            if name != "test_the_mixer_as_it_starts":
                ctx.add_init_script(ARRANGED)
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
