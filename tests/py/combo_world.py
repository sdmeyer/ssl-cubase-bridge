"""
One combination of controllers, in a process of its own (test_combinations.py starts them):

    python3 combo_world.py uf8,uc1 plugged      the bridge as it always runs, with only these plugged in
    python3 combo_world.py uf8,uc1 only         ./run.sh --only uf8,uc1

Every message the three Cubase scripts can send (they are all installed whatever is plugged in),
then every key, V-Pot and knob of the controllers there. Prints one JSON line. Nothing is
written, no keyboard shortcut or mouse wheel leaves the process.
"""
import json
import os
import random
import sys
import threading
import time
import traceback

os.environ["SSL_BRIDGE_MIRROR_PORT"] = "0"
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), "bridge"))
sys.path.insert(0, HERE)
from core import paths  # noqa: E402
paths.write_json = lambda *a, **k: None               # your settings, maps and names stay as they are
import harness  # noqa: E402
import ssl_bridge  # noqa: E402
from core import common, oops  # noqa: E402
from protocol import commands as C  # noqa: E402
from services import keys, scroll  # noqa: E402
from ui import appinfo, mirror  # noqa: E402

have = sys.argv[1].split(",")
only = sys.argv[2] == "only"
errors = {}
out = {}
real, sys.stdout = sys.stdout, open(os.devnull, "w")
said = []
_log = common.log


def go(what, fn, *a):
    try:
        fn(*a)
    except Exception as e:
        t = traceback.extract_tb(e.__traceback__)[-1]
        errors["%s: %s at %s:%d" % (what, type(e).__name__, os.path.basename(t.filename), t.lineno)] = 1


keys.send = lambda *a, **k: None
scroll.scroll = scroll.hscroll = lambda *a, **k: None
common.UsbDevice.try_open = lambda self: False         # what isn't there stays away
mirror.start("test")
S = ssl_bridge.build(set(have) if only else {"uf8", "uf1", "uc1"}, False)
for n, s in S.items():
    out[n] = []
    s.midi = lambda m, _n=n: out[_n].append(list(m))
    if n in have:
        d = s.dev
        d.dev = harness.FakeUsb()
        d.stop.clear()
        d.ready.set()
        mirror.online(d.NAME, True)
        threading.Thread(target=d._writer, daemon=True).start()
        s.repaint()
    for t in ("tick",):                              # the supervisor only logs these: count them
        def wrap(fn=getattr(s, t), _n=n):
            go("%s tick" % _n, fn)
        setattr(s, t, wrap)
stop = threading.Event()
threading.Thread(target=ssl_bridge.supervise, args=(S, stop), daemon=True).start()
random.seed(7)
# not sent: scans, learned maps and Cubase's plug-in list (they are for files)
FILES = set(range(0x20, 0x24)) | set(range(0x40, 0x47)) | {0x58, 0x5B, 0x5C, 0x5D, 0x7D, 0x7E, 0x7F}
sent = 0
for _round in range(2):
    for u, d, cmd, _name, _data, _doc in C.COMMANDS:
        n = u.lower()
        if d != C.TO_BRIDGE or n not in S or cmd in FILES:
            continue
        for strip in (0, 3, 7):
            for size in (0, 1, 3, 4, 20):
                pay = [random.randint(32, 122) for _ in range(size)]
                go("Cubase %s %02X" % (u, cmd), S[n].on_midi, harness.sx(C.UNITS[u], cmd, *([strip] + pay if u == "UF8" else pay)))
                sent += 1
    for layer in (1, 2, 3):
        if "uf8" in have:
            go("layer", S["uf8"].set_layer, layer)
            for b in range(0x80):
                for on in (1, 0):
                    go("UF8 key %02X" % b, S["uf8"].on_uf8_frame, bytes([0xFF, 0x22, 0x03, b, 0, on, 0]))
            for p in range(9):
                go("UF8 pot %d" % p, S["uf8"].on_uf8_frame, bytes([0xFF, 0x24, 0x02, p, 1, 0]))
                for on in (1, 0):
                    go("UF8 push %d" % p, S["uf8"].on_uf8_frame, bytes([0xFF, 0x23, 0x02, p, on, 0]))
            for s in range(8):
                for on in (1, 0):
                    go("UF8 touch", S["uf8"].on_uf8_frame, bytes([0xFF, 0x20, 0x02, s, on, 0]))
        time.sleep(0.05)
    if "uf1" in have:
        for b in range(0x40):
            for on in (1, 0):
                go("UF1 key %02X" % b, S["uf1"].on_frame, 0x22, bytes([b, 0, on]))
        for p in range(7):
            go("UF1 pot %d" % p, S["uf1"].on_frame, 0x24, bytes([p, 1]))
            for on in (1, 0):
                go("UF1 push %d" % p, S["uf1"].on_frame, 0x23, bytes([p, on]))
        for on in (1, 0):
            go("UF1 touch", S["uf1"].on_frame, 0x20, bytes([0, on]))
    if "uc1" in have:
        for b in range(0x40):
            for v in (True, False):
                go("UC1 key %02X" % b, S["uc1"].on_event, "b", b, v)
        for k in range(0x20):
            for v in (3, -3):
                go("UC1 knob %02X" % k, S["uc1"].on_event, "k", k, v)
if "uf8" in S:
    go("layer", S["uf8"].set_layer, 1)
if "uf1" in S:                                     # the clock as Cubase sends it, after the random ones
    go("clock", S["uf1"].on_midi, harness.sx(C.UNITS["UF1"], 0x08, *[ord(c) for c in " 17. 3. 2. 45"]))
time.sleep(1.2)
st = json.loads(mirror.snapshot()[0])
st["bridge"]["started"] -= 60
st["cubase"] = {"scripts": {n.upper(): "ok" for n in S}}
appinfo._ever_online.clear()
from services import shift  # noqa: E402
res = {"errors": sorted(errors), "oops": oops.counts(), "sent": sent, "online": [n for n in ("uf8", "uf1", "uc1") if st[n]["online"]],
       "to_cubase": {n: len(v) for n, v in out.items()}, "clock": st["transport"]["clock"].strip(), "shift": shift.holder(),
       "notes": [n["id"] for n in appinfo.notices(st, True, False, True, "0.0.0", False)]}
print(json.dumps(res), file=real)
real.flush()
os._exit(0)
