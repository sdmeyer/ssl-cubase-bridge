"""Both sides' SysEx against the one table in bridge/protocol/commands.py: a command used in
the code but missing from the table (or the other way round) fails."""
import os
import re
from harness import BRIDGE
from protocol import commands as C

ROOT = os.path.dirname(BRIDGE)
UNIT_OF_BYTE = {v: k for k, v in C.UNITS.items()}


def _read(*p):
    with open(os.path.join(*p)) as f:
        return f.read()


def _block(src, start_re, end_re):
    m = re.search(start_re, src)
    assert m, start_re
    e = re.search(end_re, src[m.end():])
    return src[m.end(): m.end() + (e.start() if e else len(src))]


def used_in_code():
    used = set()
    for unit in C.UNITS:
        py = _read(BRIDGE, "surfaces", unit.lower() + ".py")
        body = _block(py, r"\n    def on_sysex\(self[^)]*\):", r"\n    def ")
        for c in re.findall(r"cmd == (0x[0-9A-Fa-f]{2})", body):
            used.add((unit, C.TO_BRIDGE, int(c, 16)))
        if "def on_scan" in py:                     # the UF8's plug-in scan text
            scan = _block(py, r"\n    def on_scan\(self[^)]*\):", r"\n    def ")
            for c in re.findall(r"cmd == (0x[0-9A-Fa-f]{2})", scan):
                used.add((unit, C.TO_BRIDGE, int(c, 16)))
        for c in re.findall(r"0x7D, 0x55, DEV_BYTE, (0x[0-9A-Fa-f]{2})", py):
            used.add((unit, C.TO_SCRIPT, int(c, 16)))
        for b, c in re.findall(r"0x7D, 0x55, (0x[0-9A-Fa-f]{2}), (0x[0-9A-Fa-f]{2})", py):
            used.add((UNIT_OF_BYTE[int(b, 16)], C.TO_SCRIPT, int(c, 16)))
        js = _read(ROOT, "cubase", "Community", "%s_Bridge" % unit, "Community_%s_Bridge.js" % unit)
        for c in re.findall(r"(?:sysex|bridgeMsg|scanLine|pmLine)\((?:activeDevice, )?(0x[0-9A-Fa-f]{2})", js):
            used.add((unit, C.TO_BRIDGE, int(c, 16)))
        handler = _block(js, r"mOnSysex = function", r"\n}\n")
        for c in re.findall(r"cmd === (0x4[134])", js):   # the shared learned-maps receiver
            used.add((unit, C.TO_SCRIPT, int(c, 16)))
        for c in re.findall(r"at === 0 \? cmd : (0x[0-9A-Fa-f]{2})", js):   # a long line's continuation
            used.add((unit, C.TO_BRIDGE, int(c, 16)))
        if "function pmMessage" in js:                    # plug-ins into slots
            for c in re.findall(r"cmd === (0x[0-9A-Fa-f]{2})", _block(js, r"function pmMessage", r"\n}\n")):
                used.add((unit, C.TO_SCRIPT, int(c, 16)))
        if "function imapMessage" in js:                  # LAYER 2 instrument maps
            for c in re.findall(r"cmd === (0x[0-9A-Fa-f]{2})", _block(js, r"function imapMessage", r"\n}\n")):
                used.add((unit, C.TO_SCRIPT, int(c, 16)))
    for c in re.findall(r"_sx\((0x[0-9A-Fa-f]{2})", _read(BRIDGE, "services", "instrument_maps.py")):
        used.add(("UF8", C.TO_SCRIPT, int(c, 16)))
        for c in re.findall(r"(?:cmd|message\[4\]) === (0x[0-9A-Fa-f]{2})", handler):
            used.add((unit, C.TO_SCRIPT, int(c, 16)))
    for c in re.findall(r"_send\((0x[0-9A-Fa-f]{2})", _read(BRIDGE, "services", "mixer.py")):
        used.add(("UF8", C.TO_SCRIPT, int(c, 16)))
    return used


def test_code_matches_table():
    table = set(C.table())
    used = used_in_code()
    missing = sorted(used - table)
    assert not missing, "used in code but not in protocol/commands.py: %s" % [
        (u, d, hex(c)) for u, d, c in missing]
    unused = sorted(table - used)
    # learned maps: maps.py handles 40-46 as a range and the UF8 script learns through shared code
    assert all(c in (0x40, 0x42) for _, _, c in unused), \
        "in protocol/commands.py but not found in the code: %s" % [(u, d, hex(c)) for u, d, c in unused]
