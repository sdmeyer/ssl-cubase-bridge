"""The UC1 on its own: knobs and keys to Cubase (CC, notes, SysEx), the BUS COMP / central
encoder's pulses, the central menus (BACK = EXTENDED FUNCTIONS, ROUTING, PRESETS, encoder
push = TRANSPORT) and what the script sends back (names, rings, readouts, LEDs, meters)."""
from harness import build


def T(t):
    return [ord(c) for c in t]


def _uc1():
    S = build()
    u = S["uc1"]
    out, sent = [], []
    u.midi = lambda m: out.append(list(m))
    was = u.dev.send
    u.dev.send = lambda f: (sent.append(bytes(f)), was(f))[1]
    u.set_mode("main")
    return u, out, sent


def _scripts(out, cmd):
    return [m[5:-1] for m in out if m[0] == 0xF0 and m[4] == cmd]


def test_knobs_and_keys_to_cubase():
    u, out, _ = _uc1()
    u.on_event("k", 0x03, 5)                                   # a channel-strip knob, 5 steps right
    assert out[-1][0] & 0xF0 == 0xB0 and out[-1][1:] == [0x03, 5]
    assert out[-2][4:7] == [0x10, 0x03, 69]
    u.on_event("k", 0x03, -100)                                # big turns are capped at 63
    assert out[-1][1:] == [0x03, 64 + 63] and out[-2][6] == 1
    out.clear()
    u.on_event("k", 0x03, 0)
    assert out == []                                           # no movement, nothing sent
    u.on_event("b", 0x20, 1)                                   # a key: SysEx and a note
    assert out[0][4:7] == [0x11, 0x20, 1] and out[1][0] & 0xF0 == 0x90 and out[1][2] == 127
    u.on_event("b", 0x20, 0)
    assert out[-1][2] == 0


def test_central_menus():
    u, out, sent = _uc1()
    u.on_event("b", 0x0E, 1)                                   # BACK on the main screen: EXTENDED FUNCTIONS
    assert u.cmode == "ext" and _scripts(out, 0x21)
    items = [0, 4] + T("Gain") + [10] + T("Input Gain") + [0, 3] + T("Mix") + [3] + T("Mix")
    u.on_sysex([0xF0, 0x7D, 0x55, u_dev(u), 0x30, 2] + items + [0xF7])   # the script's list
    assert [i[1] for i in u.ext_items] == ["Gain", "Mix"]
    u.central_turn(1)
    assert u.ext_idx == 1 and _scripts(out, 0x23)[-1] == [1]
    u.on_event("b", 0x0F, 1)                                   # CONFIRM: that item now turns with the encoder
    assert u.ext_active
    u.central_turn(-2)
    assert _scripts(out, 0x22)[-1][:2] == [1, 62]
    u.on_event("b", 0x0E, 1)                                   # BACK: main
    assert u.cmode == "main"
    u.on_event("b", 0x10, 1)                                   # ROUTING
    assert u.cmode == "routing" and _scripts(out, 0x24)[-1] == [64]
    u.central_turn(3)
    assert _scripts(out, 0x24)[-1] == [67]
    u.on_event("b", 0x10, 1)
    assert u.cmode == "main"
    u.on_event("b", 0x0D, 1)                                   # encoder push: TRANSPORT
    assert u.cmode == "transport"
    out.clear()
    u.central_turn(2)                                          # two steps forward: two pulses
    assert [m[1] for m in out if m[2] == 127] == [7, 7]
    u.on_event("b", 0x0F, 1)                                   # CONFIRM = play, BACK = stop
    u.on_event("b", 0x0E, 1)
    assert [m[1] for m in out if m[2] == 127][-2:] == [4, 5]
    u.on_event("b", 0x0D, 1)
    assert u.cmode == "main"
    u.on_event("b", 0x11, 1)                                   # PRESETS and back
    assert u.cmode == "presets"
    u.on_event("b", 0x11, 1)
    assert u.cmode == "main"
    u.on_event("b", 0x12, 1); u.on_event("b", 0x13, 1)         # 360 / magnifier: the plug-ins' windows
    assert _scripts(out, 0x25)[-2:] == [[0], [1]]


def u_dev(u):
    from surfaces import uc1
    return uc1.DEV_BYTE


def test_from_cubase():
    u, out, sent = _uc1()
    d = u_dev(u)
    S = lambda cmd, *data: u.on_midi([0xF0, 0x7D, 0x55, d, cmd] + list(data) + [0xF7])
    S(0x01, *T("Lead Vox"))
    assert u.cs_name == "Lead Vox" and sent
    from ui import mirror
    import json
    assert json.loads(mirror.snapshot()[0])["track"] == "Lead Vox"      # for other programs (Bridge Rack), page or no page
    u.cmode, was = "browse", u.cmode
    S(0x01, *T("A longer name, cut at 24"))
    assert json.loads(mirror.snapshot()[0])["track"] == "A longer name, cut at 24"
    u.cmode = was
    S(0x01, *T("Lead Vox"))
    S(0x0A, *T("Mix Bus"))
    assert u.bc_name == "Mix Bus"
    S(0x0C, *T("SSL Native Channel Strip 2"))
    assert u.cs_plugin.startswith("SSL Native")
    S(0x03, 5, 0x40, 0x00, 0)                                  # a ring at half
    assert abs(u.rings[5][0] - 0.5) < 0.01
    S(0x0B, 5)
    assert u.rings[5] is None
    S(0x04, 0, *T("Threshold"), 9, *T("-12 dB"))               # a readout
    assert u.readout_shown[0] or u.readout[0]
    S(0x05, *T("CHANNEL"))
    assert u.label == "CHANNEL"
    S(0x06, 90, 80)
    assert u.meter == (90, 80) and u.meter_dirty
    S(0x07, 0, 35)
    assert abs(u.script_gr - 3.5) < 1e-6
    S(0x08, 0x20, 1)
    assert u.leds.get(0x20) == 1
    S(0x09, 0, 42)
    assert u.number == 42
    S(0x02, 64, 0, 0, 1)                                       # the track's colour
    assert u.active and u.colour[0] > 100
    u.on_midi([0xF0, 0x7D, 0x55, (d + 1) & 0x7F, 0x01, 65, 0xF7])   # another unit's: ignored
    assert u.cs_name == "Lead Vox"
    u.on_midi([])                                              # nothing: nothing
