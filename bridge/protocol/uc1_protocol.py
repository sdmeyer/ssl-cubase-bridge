"""
SSL UC1 vendor-USB frames. Python port of Rea-Sixty's UC1Protocol.cpp and
Uc1Leds.h (MIT, (c) 2026 Frank Acklin), checked byte-for-byte against the C++.

Frame: FF <cmd> <len> <data...> <ck>,  ck = sum(cmd, len, data) & 0xFF
"""

PID = 0x0023

# ---------------------------------------------------------------- ids

KNOB = dict(
    LowPass=0x00, HighPass=0x01, HfGain=0x02, HfFreq=0x03, HmfGain=0x04, HmfFreq=0x05,
    HmfQ=0x06, LmfGain=0x07, LmfFreq=0x08, LmfQ=0x09, LfFreq=0x0A, LfGain=0x0B,
    InputTrim=0x0C, ChannelEncoder=0x0D, BcRatio=0x0E, BcScHpf=0x0F, BcAttack=0x10,
    BcRelease=0x11, BcThreshold=0x12, BcMakeup=0x13, BcMix=0x14, BcEncoder=0x15,
    FaderLevel=0x16, GateRelease=0x17, GateHold=0x18, GateThreshold=0x19, GateRange=0x1A,
    CompRelease=0x1B, CompThreshold=0x1C, CompRatio=0x1D,
)
BC_KNOBS = {0x0E, 0x0F, 0x10, 0x11, 0x12, 0x13, 0x14}
ENCODERS = {0x0D, 0x15}

BTN = dict(
    HfBell=0x08, EqType=0x09, EqIn=0x0A, LfBell=0x0B, BusCompIn=0x0C, SecEncPush=0x0D,
    Back=0x0E, Confirm=0x0F, Routing=0x10, Presets=0x11, B360=0x12, Magnifier=0x13,
    FastAttComp=0x14, Peak=0x15, DynIn=0x16, Expand=0x17, FastAttGate=0x18,
    Polarity=0x19, ScListen=0x1A, SoloClear=0x1B, Solo=0x1C, Cut=0x1D, ChannelIn=0x1E,
    Fine=0x1F,
)

LED_CELL = {  # button id -> (bank, cell)
    0x08: (0x02, 0x89), 0x09: (0x02, 0x51), 0x0A: (0x02, 0x50), 0x0B: (0x02, 0x23),
    0x0C: (0x02, 0x01), 0x14: (0x02, 0x38), 0x15: (0x02, 0x39), 0x16: (0x02, 0x5B),
    0x17: (0x02, 0x92), 0x18: (0x02, 0x93), 0x19: (0x02, 0x98), 0x1A: (0x02, 0x99),
    0x1C: (0x02, 0x97), 0x1B: (0x01, 0x9A), 0x1D: (0x02, 0x96), 0x1E: (0x02, 0x94),
    0x1F: (0x02, 0x95),
}

ZONE_CS_READOUT = 0x03
ZONE_BC_READOUT = 0x05


def _frame(cmd, data):
    data = bytes(data)
    body = bytes([cmd, len(data)]) + data
    return b"\xff" + body + bytes([sum(body) & 0xFF])


def verify(f):
    return len(f) >= 3 and f[0] == 0xFF and (sum(f[1:-1]) & 0xFF) == f[-1]


# ---------------------------------------------------------------- builders

HANDSHAKE = [(0, "ff010001"), (15, "ff020002"), (10, "ff050005"),
             (70, "ff4b004b"), (17, "ff4e004e")]


def keepalive(counter):
    return _frame(0x1B, [counter & 3])


def gr_meter(db):
    v = max(0, min(0xFFFF, int(round(max(0.0, db) * 10))))
    return _frame(0x5B, [(v >> 8) & 0xFF, v & 0xFF])


def led_write(bank, cell, state):
    return _frame(0x13, [bank, cell, 0x01, state])


# channel-strip COMP / GATE gain-reduction LEDs: 5 cells each, 0-20 dB on SSL's
# scale (3 / 6 / 10 / 14 / 20 dB per LED), each LED fading in over 6 steps
# (Rea-Sixty UC1Surface::pushGainReduction)
GR_COMP_CELL, GR_GATE_CELL = 0x5C, 0x61
_GR_LEVELS = (0x03, 0x19, 0x2D, 0x54, 0x99, 0xFF)


def gr_led_targets(db):
    if db <= 0:
        s = 0
    elif db <= 3:
        s = db * 2
    elif db <= 6:
        s = 6 + (db - 3) * 2
    elif db <= 10:
        s = 12 + (db - 6) * 1.5
    elif db <= 14:
        s = 18 + (db - 10) * 1.5
    elif db <= 20:
        s = 24 + (db - 14)
    else:
        s = 30
    s = max(0, min(30, int(round(s))))
    if s >= 30:
        return [0xFF] * 5
    out = [0] * 5
    for i in range(s // 6):
        out[i] = 0xFF
    out[s // 6] = _GR_LEVELS[s % 6] if s else 0
    return out


def gr_led_frames(base, target, bri, sel):
    """Frames to move one 5-LED strip to `target`; bri / sel are the strip's
    caches (lists of 5), updated in place. Nothing when unchanged."""
    if target == bri:
        return []
    out = []
    for i in range(5):
        on = 1 if target[i] else 0
        if on != sel[i]:
            if on:
                out.append(led_write(0x02, base + i, 0x00))
                out.append(led_write(0x01, base + i, 0x01))
            else:
                out.append(led_write(0x01, base + i, 0x00))
            sel[i] = on
    for i in range(5):
        if target[i] or bri[i] != target[i]:
            out.append(led_write(0x02, base + i, target[i]))
        bri[i] = target[i]
    return out


def led_frame(bank, cell, b5, state):
    return _frame(0x13, [bank, cell, b5, state])


def display_text(zone, text, width=22):
    t = "".join(c if 32 <= ord(c) < 127 else "?" for c in text)[:width]
    return _frame(0x66, [zone] + [ord(c) for c in t] + [0x20] * (width - len(t)))


def display_invalidate(zone):
    return _frame(0x66, [zone])


def readout_precursor(flag):
    return _frame(0x66, [0x00, 0x01, flag])


def focused_colour(palette_idx):
    return _frame(0x66, [0x11, palette_idx])


def central_label(text):
    t = [ord(c) for c in text if 32 <= ord(c) < 127][:12]
    return _frame(0x66, [0x01] + t + [0x00] * (12 - len(t)))


def indicator_zone_setup():
    return _frame(0x66, [0x0C, 0x02])


def _slots(prefix, width, names):
    data = [prefix]
    for n in names:
        b = [ord(c) for c in (n or "") if 32 <= ord(c) < 127][:width]
        data += b + [0] * (width - len(b))
    return data


def track_triple_small(prev, curr, nxt):
    return _frame(0x66, _slots(0x02, 12, (prev, curr, nxt)))


def track_triple_large(prev, curr, nxt):
    return _frame(0x66, _slots(0x04, 14, (prev, curr, nxt)))


def led_brightness(level):
    return _frame(0x14, [level, 0x00])


def lcd_brightness(level):
    return _frame(0x4F, [level, 0x00])


def status_brightness(level):
    """FF 5C 02 00 <b>: status / GR area; byte order inverted vs the other two."""
    return _frame(0x5C, [0x00, level])


_DIGITS = [0b0111111, 0b0000110, 0b1011011, 0b1001111, 0b1100110,
           0b1101101, 0b1111101, 0b0000111, 0b1111111, 0b1101111]


def seven_seg(value):
    value = max(0, min(999, int(value)))
    out = []
    for base, digit in ((0x10, value % 10), (0x08, (value // 10) % 10),
                        (0x00, (value // 100) % 10)):
        segs = _DIGITS[digit]
        for s in range(7):
            out.append(led_frame(0x01, base + s, 0x00, 0x01 if segs & (1 << s) else 0x00))
    return out


def format_readout(label, value):
    return label[:16].ljust(16) + value


# ---------------------------------------------------------------- central panel menus
# BACK / ROUTING / PRESETS / TRANSPORT screens (decoded by Rea-Sixty, uc1_37-41).

CENTRAL_MAIN, CENTRAL_PRESETS_SUB, CENTRAL_PRESETS, CENTRAL_ROUTING, CENTRAL_TRANSPORT, \
    CENTRAL_EXT = 0x01, 0x02, 0x03, 0x04, 0x05, 0x06
CELL_BC_DOT, CELL_ROUTING_DOT, CELL_PRESETS_DOT = 0x9E, 0x9F, 0x9D


def _latin(text):
    return [ord(c) if 32 <= ord(c) < 256 else 0x3F for c in (text or "")]


def central_mode(mode, sub=0):
    """FF 66 03 00 <mode> <sub>: which layout the centre LCD draws"""
    return _frame(0x66, [0x00, mode, sub])


def bc_mode_dot(on):
    return _frame(0x13, [0x02, CELL_BC_DOT, 0x01, 0xFF if on else 0x00])


def menu_dot(cell, on):
    """ROUTING / PRESETS dots: brightness, then selection"""
    return [_frame(0x13, [0x02, cell, 0x01, 0xFF if on else 0x00]),
            _frame(0x13, [0x01, cell, 0x01, 0x04 if on else 0x01])]


def lcd_header(text):
    return _frame(0x66, [0x01] + _latin(text)[:24])


def lcd_sub_header(text):
    return _frame(0x66, [0x07] + _latin(text)[:24])


def lcd_value(text):
    return _frame(0x66, [0x0E] + _latin(text)[:8])


def lcd_unit(text=""):
    return _frame(0x66, [0x0F] + _latin(text)[:6])


def lcd_round_indicator(norm):
    """the value arc round an EXT FUNCS value: 24 positions"""
    n = int(max(0.0, min(1.0, norm)) * 23.0 + 0.5)
    if n <= 8:
        b = ((1 << n) - 1, 0x00, 0xC0)
    elif n <= 16:
        b = (0xFF, (1 << (n - 8)) - 1, 0xC0)
    elif n <= 20:
        b = (0xFF, 0xFF, 0xC0 | ((1 << (n - 16)) - 1))
    else:
        b = (0xFF, 0xFF, 0xCF + (n - 20) * 0x10)
    return _frame(0x66, [0x0D, b[0], b[1], b[2]])


def preset_list(rows):
    """five 14-character rows; row 2 is the selected one"""
    data = [0x06]
    for r in (list(rows) + [""] * 5)[:5]:
        b = _latin(r)[:14]
        data += b + [0] * (15 - len(b))
    return _frame(0x66, data)


def menu_commit(active=False):
    """redraw; active = the EXT FUNCS item name goes green (adjusting)"""
    return _frame(0x66, [0x09, 0x01 if active else 0x00])


def menu_indicator():
    return _frame(0x66, [0x08, 0x00])


def routing_order(order_byte):
    """1-10 = process order, | 0x80 = its 'b' variant (external side-chain)"""
    return _frame(0x66, [0x0A, order_byte & 0xFF])


# ---------------------------------------------------------------- rings

def _r(a, b):
    return list(range(a, b + 1))


RING_CELLS = {
    0x00: (_r(0x95, 0x9F), "P"), 0x01: (_r(0x8A, 0x94), "P"), 0x02: (_r(0x7E, 0x88), "G"),
    0x03: (_r(0x73, 0x7D), "P"), 0x04: (_r(0x68, 0x72), "G"), 0x05: (_r(0x5D, 0x67), "P"),
    0x06: (_r(0x52, 0x5C), "P"), 0x07: (_r(0x45, 0x4F), "G"), 0x08: (_r(0x3A, 0x44), "P"),
    0x09: (_r(0x2F, 0x39), "P"), 0x0A: (_r(0x24, 0x2E), "P"), 0x0B: (_r(0x18, 0x22), "G"),
    0x0C: (_r(0xC0, 0xCA), "G"), 0x16: (_r(0x0D, 0x17), "G"),
    0x17: (_r(0x7C, 0x86), "P"), 0x18: (_r(0x87, 0x91), "P"), 0x19: (_r(0x71, 0x7B), "G"),
    0x1A: (_r(0x66, 0x70), "P"), 0x1B: (_r(0x50, 0x5A), "P"), 0x1C: (_r(0x45, 0x4F), "G"),
    0x1D: (_r(0x3A, 0x44), "G"),
    0x0E: (_r(0xD6, 0xDC), "P"), 0x0F: (_r(0xCB, 0xD5), "P"), 0x10: (_r(0xDD, 0xE3), "P"),
    0x11: ([0xFA, 0xFB, 0xFC, 0xFD, 0xFE, 0xFF, 0x00], "P"),
    0x12: (_r(0xE4, 0xEE), "G"), 0x13: (_r(0xEF, 0xF9), "G"), 0x14: (_r(0x02, 0x0C), "G"),
}
_BC_RELEASE_B5 = [0, 0, 0, 0, 0, 0, 1]


def ring_b5(knob):
    return 0x01 if knob in (0x14, 0x16) or 0x17 <= knob <= 0x1D else 0x00


def ring_frames(knob, norm, dim, last):
    """last: per-knob list cache (mutated). Returns changed-cell frames."""
    if knob not in RING_CELLS:
        return []
    cells, mode = RING_CELLS[knob]
    n = len(cells)
    norm = min(1.0, max(0.0, norm))
    if len(last) != n:
        last[:] = [0xFFFF] * n
    full = 0x33 if dim else 0xFF
    sel = [0] * n
    bri = [0] * n
    if mode == "G":
        sub_max = (n - 1) * 3
        k = max(0, min(sub_max, int(norm * sub_max + 0.5)))
        main, frac = k // 3, k % 3
        sel[main] = 1
        bri[main] = full
        if frac and main + 1 < n:
            bri[main + 1] = 0x19 if frac == 1 else 0x4C
    else:
        idx = max(0, min(n - 1, int(norm * (n - 1) + 0.5)))
        sel[idx] = 1
        bri[idx] = full
    out = []
    for i in range(n):
        want = sel[i] | (bri[i] << 8)
        if last[i] == want:
            continue
        last[i] = want
        b5 = _BC_RELEASE_B5[i] if knob == 0x11 else ring_b5(knob)
        out.append(led_frame(0x01, cells[i], b5, sel[i]))
        out.append(led_frame(0x02, cells[i], b5, bri[i]))
    return out


def ring_clear(knob, last):
    if knob not in RING_CELLS:
        return []
    cells, _ = RING_CELLS[knob]
    if len(last) != len(cells):
        last[:] = [0xFFFF] * len(cells)
    out = []
    for i, c in enumerate(cells):
        if last[i] == 0:
            continue
        last[i] = 0
        b5 = _BC_RELEASE_B5[i] if knob == 0x11 else ring_b5(knob)
        out.append(led_frame(0x01, c, b5, 0))
        out.append(led_frame(0x02, c, b5, 0))
    return out


# ---------------------------------------------------------------- key LEDs

_DYN = {0x14, 0x15, 0x16, 0x17, 0x18, 0x1A}
_EQ = {0x08, 0x09, 0x0A, 0x0B}
_MONO_BANK1 = {0x1C, 0x1D, 0x19, 0x1E, 0x0C}


def button_led(bid, on, dim=False):
    if bid not in LED_CELL:
        return []
    bank, cell = LED_CELL[bid]
    if bid in _DYN or bid in _EQ:
        b5 = 0x01 if bid in _DYN else 0x00
        bri = 0 if not on else (0x33 if dim else 0xFF)
        return [led_frame(0x01, cell, b5, 1 if on else 0), led_frame(0x02, cell, b5, bri)]
    state_on = 0xFF
    if bid == 0x1B:
        state_on = 0x01
    elif bid in _MONO_BANK1:
        bank, state_on = 0x01, 0x01
    if not on:
        st = 0x00
    elif dim and state_on == 0xFF:
        st = 0x33
    else:
        st = state_on
    return [led_write(bank, cell, st)]


# ---------------------------------------------------------------- meters

IO_DB = [-60, -50, -40, -30, -27, -24, -21, -18, -15, -12, -9, -6, -3, -2, -1, 0]


def io_meter_frames(output, db_l, db_r, last_l, last_r):
    base, b5 = (0x18, 0x01) if output else (0xA0, 0x00)
    out = []
    for i, th in enumerate(IO_DB):
        for db, last, off in ((db_l, last_l, 0), (db_r, last_r, 1)):
            on_th = th - 0.1
            tgt = (1 if db >= on_th - 0.6 else 0) if last[i] == 1 else (1 if db >= on_th else 0)
            if last[i] != tgt:
                last[i] = tgt
                out.append(led_frame(0x01, base + 2 * i + off, b5, tgt))
    return out


# ---------------------------------------------------------------- input

def parse(data, cb):
    """Walk every FF22 (button, 7 B) and FF24 (knob, 6 B) frame in one URB.
    cb(kind, id, value): kind 'b' (value = pressed) or 'k' (value = delta)."""
    i, n = 0, len(data)
    while i < n:
        if data[i] == 0x31 and i + 1 < n:
            i += 2
            continue
        if data[i] != 0xFF:
            i += 1
            continue
        f = data[i:i + 7]
        if len(f) >= 7 and f[1] == 0x22 and f[2] == 0x03 and f[4] == 0 and verify(f[:7]):
            cb("b", f[3], f[5] == 1)
            i += 7
            continue
        f = data[i:i + 6]
        if len(f) >= 6 and f[1] == 0x24 and f[2] == 0x02 and verify(f[:6]):
            raw = f[4] & 0x3F
            cb("k", f[3], raw - 64 if raw & 0x20 else raw)
            i += 6
            continue
        i += 1
