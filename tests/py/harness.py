"""The bridge's three surfaces without hardware, CoreMIDI or Cubase: rtmidi is stubbed, USB
writes go nowhere (and are recorded), the mirror sees every frame. build() once per process."""
import os
import sys
import threading
import types

BRIDGE = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "bridge")
sys.path.insert(0, BRIDGE)
if "SSL_BRIDGE_KEY" not in os.environ:              # never the real one
    import tempfile
    os.environ["SSL_BRIDGE_KEY"] = os.path.join(tempfile.mkdtemp(), "key")

rt = types.ModuleType("rtmidi")


class _Port:
    def open_virtual_port(self, n): pass
    def send_message(self, m): pass
    def ignore_types(self, **k): pass
    def set_callback(self, cb): pass


rt.MidiOut = _Port
rt.MidiIn = _Port
sys.modules.setdefault("rtmidi", rt)

from core import common          # noqa: E402
common._stable_ids = lambda name: None
from ui import mirror            # noqa: E402
import ssl_bridge                # noqa: E402

SURFACES = None
WRITTEN = []                     # every frame "written" to a controller, oldest first


class FakeUsb:
    def write(self, ep, frame, timeout):
        return len(frame)


def build():
    global SURFACES
    if SURFACES:
        return SURFACES
    mirror.start("test")
    SURFACES = ssl_bridge.build({"uf8", "uf1", "uc1"}, False)
    for s in SURFACES.values():
        d = s.dev
        d.dev = FakeUsb()
        orig = d.write_now

        def tap(f, *a, _orig=orig, **k):
            WRITTEN.append(bytes(f))
            return _orig(f, *a, **k)
        d.write_now = tap
        d.stop.clear()
        d.ready.set()
        mirror.online(d.NAME, True)
        threading.Thread(target=d._writer, daemon=True).start()
        s.repaint()
    return SURFACES


def sx(dev, *data):
    """a SysEx from a Cubase script to the bridge"""
    return ssl_bridge.sx(dev, *data)
