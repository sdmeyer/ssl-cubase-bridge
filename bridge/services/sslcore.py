"""
Stand in for SSL 360 Core so SSL's own plug-ins stream their meters to us.

SSL's channel strips (4K B / E / G, Channel Strip 2) and bus compressors send
their gain reduction to SSL 360 Core over the loopback, not to the DAW. Cubase
has no gain-reduction API for scripts, so this is the only way to light the
UC1's channel-strip COMP and GATE meters. Python port of Rea-Sixty's
SslCoreImpersonator.cpp / SslMeterProtocol.cpp (MIT, (c) 2026 Frank Acklin),
reverse-engineered against real SSL 360 traffic.

Flow:
  1. announce our TCP port on UDP 127.0.0.1:16008 / 16009 (SSL's discovery)
  2. a plug-in connects over TCP and says hello (frame type 4: its plug-in type)
  3. we send Core's opening handshake: serverConfig, type 6, type 7 (a connection
     id UNIQUE per plug-in: a shared id makes every plug-in think it is the
     focused one, and each selects its own track in the DAW), serverConfig with
     a UDP port of its own, then the meter subscriptions
  4. heartbeat every 0.25 s, re-subscribe every 5 s, or the plug-in drops us
  5. it announces HostTrackName / HostTrackIndex (frame type 18) and streams
     meter frames (type 3, protobuf) to its UDP port

Channel strips number their meters as: 0 input, 1 input RMS, 2 output,
3 output RMS, 4 compressor gain, 5 gate gain (dB, 0 = not reducing, negative =
reducing), 6 mic-pre saturation.

Besides meters, every SSL plug-in announces its own preset library over this
connection (PresetList, an XML document, and PresetSelection, the path of the
loaded preset) and loads a preset when PresetSelection is SET (type 18). The
channel strips also declare two switches that are not host parameters, HQ Mode
(HighQuality) and A/B (StateASelected): SET value 2 toggles one, 1 is a release.

SSL 360 must not be running: it owns these ports.
"""

import select
import socket
import struct
import threading
import time

from core.common import log

MAGIC = b"\xef\xbc\x51\x00"
SCOPE_ID, MSG_ID = 0x5F7A0579, 284
SCOPE = b"PluginControls.PerSslMeterProPlugin"
DISCOVERY = (16008, 16009)

# PluginType from the plug-in's hello
CHANNEL_STRIPS = {1, 3, 5, 6, 9}        # Native CS, 4K B, 4K E, generic CS, 4K G
BUS_COMPS = {2, 7}
METERS = {4, 8}
STRIP_LABELS = {1: "CS 2", 3: "4K B", 5: "4K E", 6: "CS", 9: "4K G", 2: "BC 2", 7: "BC"}
TYPE_NAMES = {1: "Channel Strip", 2: "Bus Compressor", 3: "4K B", 4: "Meter", 5: "4K E",
              6: "channel strip", 7: "bus compressor", 8: "Meter Pro", 9: "4K G"}
INPUT, OUTPUT, COMP_GAIN, GATE_GAIN = 0, 2, 4, 5
BUS_GR = 0                              # BusCompMeterType_GainReduction
SILENT = -200.0                         # SSL's silence sentinel (a NaN) in dB

HEARTBEAT = bytes.fromhex(
    "efbc51002e000000"
    "100000000100000054af4b0e1e0000000a00000079057a5f1c010000"
    "0a1073657276657220686561727462656174")          # Core's own, verbatim
SUBSCRIBE = [
    "efbc51002d000000100000000100000028e0c7451d00000012000000636a1bfcb188080c0801120d0a0b08ffffffffffffffffff01",
    "efbc51002e000000100000000100000028e0c7451e00000012000000b740ee1d4943a586088010120d0a0b08ffffffffffffffffff01",
    "efbc510030000000100000000100000028e0c74520000000120000002ba7d9fe60d5ec5408f6cbb302120d0a0b08ffffffffffffffffff01",
    "efbc51002f0000001000000001000000083fd2371f00000012000000fc74d76393cb200008c1d828120d0a0b08ffffffffffffffffff01",
]
SUBSCRIBE_FIRST = [
    "efbc51001c000000100000000100000028e0c7450c0000000200000038f0291a5ed5dbff",
    "efbc51001c000000100000000100000028e0c7450c000000020000000196ce3d09ab3dfe",
    "efbc51001e000000100000000100000028e0c7450e0000000200000038f0291a5ed5dbff0801",
]


def scope_hash(name):
    """Every 8-byte object id on this protocol is this hash of its name."""
    h = 0
    for c in name.encode():
        h = (101 * h + c) & 0xFFFFFFFFFFFFFFFF
    return struct.pack("<Q", h)


OBJ_TRACK_NAME = scope_hash("HostTrackName")
OBJ_TRACK_INDEX = scope_hash("HostTrackIndex")
OBJ_PRESET_LIST = scope_hash("PresetList")
OBJ_PRESET_SEL = scope_hash("PresetSelection")
SWITCHES = {"HQ": scope_hash("HighQuality"), "AB": scope_hash("StateASelected")}
SWITCH_IDS = {v: k for k, v in SWITCHES.items()}


def varint(x):
    out = bytearray()
    while x >= 0x80:
        out.append((x & 0x7F) | 0x80)
        x >>= 7
    out.append(x)
    return bytes(out)


def read_varint(b, i):
    r = shift = 0
    while i < len(b):
        x = b[i]
        i += 1
        r |= (x & 0x7F) << shift
        if not x & 0x80:
            return r, i
        shift += 7
        if shift >= 64:
            break
    return None, i


def ctrl_frame(ftype, pb, seq=0):
    body = struct.pack("<7I", 16, 1, seq, 12 + len(pb), ftype, SCOPE_ID, MSG_ID) + pb
    return MAGIC + struct.pack("<I", len(body)) + body


def server_config(port):
    pb = b""
    if port >= 0:
        pb += varint(1 << 3) + varint(port)
    pb += varint((2 << 3) | 2) + varint(len(SCOPE)) + SCOPE + varint(3 << 3) + varint(1)
    return ctrl_frame(19, pb)


def opening(data_port, conn_id):
    return (server_config(-1) + ctrl_frame(6, b"") +
            ctrl_frame(7, varint(1 << 3) + varint(conn_id), conn_id) + server_config(data_port))


def view_frame(view=0):
    return (bytes.fromhex("efbc510025000000100000000100000028e0c7451500000012000000c5ea04de4990b79209")
            + struct.pack("<d", float(view)))


def subscribe_initial():
    return b"".join(bytes.fromhex(h) for h in SUBSCRIBE_FIRST + SUBSCRIBE) + view_frame()


def subscribe_refresh():
    return b"".join(bytes.fromhex(h) for h in SUBSCRIBE) + view_frame()


def prop_frame(obj, val):
    """type-18 SET-PROPERTY on one object (same framing as view_frame)"""
    body = struct.pack("<5I", 16, 1, 0x45C7E028, 12 + len(val), 18) + obj + val
    return MAGIC + struct.pack("<I", len(body)) + body


def pb_fields(b):
    """{field: value} of a flat protobuf message: ints for varints, bytes for
    length-delimited; first occurrence wins"""
    out, i = {}, 0
    while i < len(b):
        tag, i = read_varint(b, i)
        if tag is None or tag == 0:
            break
        f, w = tag >> 3, tag & 7
        if w == 0:
            v, i = read_varint(b, i)
            if v is None:
                break
        elif w == 2:
            n, i = read_varint(b, i)
            if n is None or i + n > len(b):
                break
            v, i = b[i:i + n], i + n
        elif w == 1:
            v, i = b[i:i + 8], i + 8
        elif w == 5:
            v, i = b[i:i + 4], i + 4
        else:
            break
        out.setdefault(f, v)
    return out


def announcement(tcp_port, name=b"ssl-cubase-bridge"):
    ip = b"127.0.0.1"
    pb = (varint(1 << 3) + varint(2) + varint((3 << 3) | 2) + varint(len(ip)) + ip +
          varint(4 << 3) + varint(tcp_port) + varint((5 << 3) | 2) + varint(len(name)) + name)
    body = struct.pack("<7I", 16, 1, 0, len(pb) + 8, 12, 0, 0) + pb
    return MAGIC + struct.pack("<I", len(body)) + body


def parse_meter(body):
    """One PluginMeterDataMessage (the bytes after magic + length): (type, [floats])"""
    if len(body) <= 28:
        return None
    b, i = body[28:], 0
    dtype, cur, any_field = 0, [], False        # an absent data type IS 0 (protobuf default)
    while i < len(b):
        tag, i = read_varint(b, i)
        if tag is None or tag >> 3 == 0:
            break
        field, wire = tag >> 3, tag & 7
        if wire == 0:
            v, i = read_varint(b, i)
            if v is None:
                break
            if field == 2:
                dtype = v
            elif field in (5, 6):
                any_field = True
        elif wire == 5:
            if i + 4 > len(b):
                break
            if field == 3:
                cur.append(struct.unpack_from("<f", b, i)[0])
            elif field == 4:
                any_field = True
            i += 4
        elif wire == 1:
            i += 8
        elif wire == 2:
            n, i = read_varint(b, i)
            if n is None:
                break
            i += n
        else:
            break
    if not cur and not any_field:
        return None
    return dtype, cur


def parse_datagram(data):
    out, p = [], 0
    while p + 8 <= len(data) and data[p:p + 4] == MAGIC:
        flen = struct.unpack_from("<I", data, p + 4)[0]
        body = data[p + 8:p + 8 + flen]
        if len(body) < flen:
            break
        if flen > 28 and struct.unpack_from("<I", body, 16)[0] == 3:
            m = parse_meter(body)
            if m:
                out.append(m)
        p += 8 + flen
    return out


def _gr(p, dtype):
    v = p.meters.get(dtype, 0.0)
    return 0.0 if v != v or v <= SILENT or v in (float("inf"), float("-inf")) else min(40.0, abs(v))


def _norm(s):
    return "".join(c for c in (s or "") if 32 <= ord(c) < 127).strip().lower()


class Plugin:
    def __init__(self, sock, conn_id):
        self.sock = sock
        self.conn_id = conn_id
        self.udp = None
        self.acc = b""
        self.ptype = -1
        self.track = ""
        self.index = 0
        self.meters = {}             # data type -> first value (NaN = silence)
        self.levels = {}             # data type -> all values, NaN as SILENT dB
        self.last = 0.0              # last meter frame
        self.greeted = False
        self.logged = False
        self.preset_list = ""        # the plug-in's own PresetList XML
        self.preset_sel = ""         # path of the preset it has loaded
        self.switches = set()        # "HQ" / "AB": the switches it declared
        self.switch_state = {}       # "HQ" -> (value, label) as it last reported
        self.load_asked = None       # (path, time) of a preset we asked it to load

    def label(self):
        name = TYPE_NAMES.get(self.ptype, "SSL plug-in (type %d, no meters used)" % self.ptype)
        return "%s on %r" % (name, self.track or "?")


class SslCore(threading.Thread):
    def __init__(self):
        super().__init__(daemon=True, name="sslcore")
        self.lock = threading.Lock()
        self.plugins = []
        self.running = False
        self.error = ""
        self.next_id = 0x20000000
        self.last_new = 0.0
        self.frames = 0
        self.cmds = []               # (plugin, bytes) for the worker to send

    # ---------------------------------------------------------- public

    def _find(self, track, kinds):
        """the streaming plug-in of one of `kinds` on `track` (call with the lock)"""
        want = _norm(track)
        if not want:
            return None
        now = time.monotonic()
        best = None
        for p in self.plugins:
            name = _norm(p.track)
            same = name == want or (len(want) >= 24 and name.startswith(want))   # the scripts send 24 characters
            if p.ptype in kinds and same and now - p.last < 1.0:
                if best is None or p.conn_id < best.conn_id:
                    best = p
        return best

    def strip_gr(self, track):
        """(comp dB, gate dB) of the SSL channel strip on `track` (positive =
        reducing), or None when that track has no SSL strip streaming."""
        with self.lock:
            p = self._find(track, CHANNEL_STRIPS)
            if not p:
                return None
            return _gr(p, COMP_GAIN), _gr(p, GATE_GAIN)

    def strip_input(self, track):
        """[L, R] input level in dB of the SSL channel strip on `track`, or None"""
        with self.lock:
            p = self._find(track, CHANNEL_STRIPS)
            v = p.levels.get(INPUT) if p else None
            return list(v) if v else None

    def strip_label(self, track):
        """the strip-type label SSL 360 shows for `track`: its SSL channel strip,
        else its SSL bus compressor ("" for none)"""
        want = _norm(track)
        if not want:
            return ""
        with self.lock:
            best = None
            for p in self.plugins:
                name = _norm(p.track)
                if not p.greeted or not (name == want or (len(want) >= 24 and name.startswith(want))):
                    continue
                if p.ptype in STRIP_LABELS and (best is None or (p.ptype in BUS_COMPS, p.conn_id) <
                                                 (best.ptype in BUS_COMPS, best.conn_id)):
                    best = p
            return STRIP_LABELS[best.ptype] if best else ""

    def bus_gr(self, track):
        """gain reduction (positive dB) of the SSL bus compressor on `track`, or None"""
        with self.lock:
            p = self._find(track, BUS_COMPS)
            return _gr(p, BUS_GR) if p else None

    def bus_comps(self):
        """every SSL bus compressor in the project: [(track index, track name)], by index"""
        with self.lock:
            seen = {}
            for p in self.plugins:
                if p.greeted and p.ptype in BUS_COMPS and p.track and _norm(p.track) not in seen:
                    seen[_norm(p.track)] = (p.index, p.track)
            return sorted(seen.values())

    def plugin(self, track, kind):
        """the SSL plug-in on `track`: kind "cs" (channel strip, or any non-meter,
        non-bus-comp SSL plug-in) or "bc" (bus compressor). Connected is enough,
        it need not be streaming."""
        want = _norm(track)
        if not want:
            return None
        with self.lock:
            best = None
            for p in self.plugins:
                name = _norm(p.track)
                if not p.greeted or not (name == want or (len(want) >= 24 and name.startswith(want))):
                    continue
                ok = p.ptype in BUS_COMPS if kind == "bc" else p.ptype not in BUS_COMPS | METERS
                if ok and (best is None or p.conn_id < best.conn_id):
                    best = p
            return best

    def presets(self, p):
        """(the plug-in's PresetList XML, its PresetSelection)"""
        with self.lock:
            return p.preset_list, p.preset_sel

    def load_preset(self, p, path):
        """ask the plug-in to load the preset file at `path` itself"""
        data = path.encode("utf-8")
        with self.lock:
            p.load_asked = (path, time.monotonic())
            self.cmds.append((p, prop_frame(OBJ_PRESET_SEL, b"\x0a" + varint(len(data)) + data)))
        log("SSL presets: asking %s to load %s" % (p.label(), path))

    def has_switch(self, p, name):
        with self.lock:
            return name in p.switches

    def switch(self, p, name):
        """(value, label) the plug-in last reported for HQ / AB, or None"""
        with self.lock:
            return p.switch_state.get(name)

    def press_switch(self, p, name):
        obj = SWITCHES[name]
        with self.lock:
            if name not in p.switches:
                return False
            self.cmds.append((p, prop_frame(obj, b"\x08\x02")))      # press: toggles
            self.cmds.append((p, prop_frame(obj, b"\x08\x01")))      # release
        return True

    def summary(self):
        with self.lock:
            return [p.label() for p in self.plugins if p.greeted]

    # ---------------------------------------------------------- worker

    def run(self):
        try:
            self._run()
        except Exception as e:
            self.error = str(e)
            log("SSL plug-in meters: stopped (%s)" % e)
        self.running = False

    def _run(self):
        lst = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        lst.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            lst.bind(("127.0.0.1", 0))
            lst.listen(16)
        except OSError as e:
            log("SSL plug-in meters: off, can't listen (%s)" % e)
            return
        lst.setblocking(False)
        tcp_port = lst.getsockname()[1]
        ann_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        ann = announcement(tcp_port)
        self.running = True
        log("SSL plug-in meters: listening on 127.0.0.1:%d, announcing on 16008/16009 "
            "(SSL 360 must be quit)" % tcp_port)
        last_ann = last_hb = last_sub = last_report = 0.0
        last_summary = None
        while True:
            now = time.monotonic()
            busy = not self.plugins or now - self.last_new < 3.0
            if now - last_ann > (0.05 if busy else 1.0):
                last_ann = now
                for dp in DISCOVERY:
                    try:
                        ann_sock.sendto(ann, ("127.0.0.1", dp))
                    except OSError:
                        pass
            if self.plugins and now - last_hb > 0.25:
                last_hb = now
                for p in list(self.plugins):
                    if p.greeted:
                        self._send(p, HEARTBEAT)
            if self.plugins and now - last_sub > 5.0:
                last_sub = now
                sub = subscribe_refresh()
                for p in list(self.plugins):
                    if p.greeted:
                        self._send(p, sub)
            if now - last_report > 5.0 and self.plugins:      # a summary only when the set changed
                last_report = now
                live = [p.label() for p in self.plugins if now - p.last < 2.0]
                summary = (len(self.plugins), tuple(sorted(live)))
                if summary != last_summary:
                    last_summary = summary
                    log("SSL plug-in meters: %d connected, %d streaming%s" %
                        (len(self.plugins), len(live), (": " + ", ".join(live[:6]) +
                                                         (" ..." if len(live) > 6 else "")) if live else ""))

            with self.lock:
                cmds, self.cmds = self.cmds, []
            for p, data in cmds:
                if p in self.plugins:
                    self._send(p, data)
            socks = [lst] + [p.sock for p in self.plugins] + [p.udp for p in self.plugins if p.udp]
            try:
                r, _, _ = select.select(socks, [], [], 0.04)
            except (OSError, ValueError):
                self._prune()
                continue
            for s in r:
                if s is lst:
                    self._accept(lst)
                    continue
                p = next((q for q in self.plugins if q.sock is s), None)
                if p:
                    self._tcp(p)
                    continue
                p = next((q for q in self.plugins if q.udp is s), None)
                if p:
                    self._udp(p)

    def _send(self, p, data):
        try:
            p.sock.sendall(data)
        except OSError:
            self._drop(p)

    def _accept(self, lst):
        try:
            c, _ = lst.accept()
        except OSError:
            return
        c.setblocking(True)
        c.settimeout(0.5)
        c.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        if hasattr(socket, "SO_NOSIGPIPE"):
            c.setsockopt(socket.SOL_SOCKET, socket.SO_NOSIGPIPE, 1)
        with self.lock:
            self.plugins.append(Plugin(c, self.next_id))
            self.next_id += 1
        self.last_new = time.monotonic()

    def _drop(self, p):
        with self.lock:
            if p in self.plugins:
                self.plugins.remove(p)
        for s in (p.sock, p.udp):
            try:
                if s:
                    s.close()
            except OSError:
                pass
        if p.greeted:
            log("SSL plug-in meters: %s disconnected" % p.label())

    def _prune(self):
        for p in list(self.plugins):
            try:
                p.sock.fileno()
                if p.sock.fileno() < 0:
                    self._drop(p)
            except OSError:
                self._drop(p)

    def _tcp(self, p):
        try:
            data = p.sock.recv(65536)
        except socket.timeout:
            return
        except OSError:
            data = b""
        if not data:
            self._drop(p)
            return
        if not p.greeted:                   # the plug-in spoke first: greet it
            u = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            u.bind(("127.0.0.1", 0))
            u.setblocking(False)
            p.udp = u
            p.greeted = True
            self._send(p, opening(u.getsockname()[1], p.conn_id))
            self._send(p, subscribe_initial())
        p.acc += data
        off = 0
        acc = p.acc
        while len(acc) - off >= 8:
            if acc[off:off + 4] != MAGIC:
                off += 1
                continue
            flen = struct.unpack_from("<I", acc, off + 4)[0]
            if flen > 4 << 20:
                off += 1
                continue
            if len(acc) - off < 8 + flen:
                break
            body = acc[off + 8:off + 8 + flen]
            off += 8 + flen
            if flen < 20:
                continue
            ftype = struct.unpack_from("<I", body, 16)[0]
            pay = body[20:]
            if ftype == 4 and len(pay) > 8:          # hello: f1 = plug-in type
                v = pay[8:]
                if v[:1] == b"\x08":
                    t, _ = read_varint(v, 1)
                    if t:
                        p.ptype = t
            elif ftype == 16 and len(pay) >= 8:          # an object declaration
                name = SWITCH_IDS.get(pay[:8])
                if name:
                    with self.lock:
                        p.switches.add(name)
            elif ftype == 18 and len(pay) >= 9 and pay[:8] in SWITCH_IDS:
                f = pb_fields(pay[8:])
                v = f.get(1) if isinstance(f.get(1), int) else None
                lab = f.get(2).decode("utf-8", "replace") if isinstance(f.get(2), bytes) else ""
                name = SWITCH_IDS[pay[:8]]
                with self.lock:
                    p.switches.add(name)
                    p.switch_state[name] = (v, lab)
                log("SSL plug-in: %s reports %s = %s %r" % (p.label(), name, v, lab))
            elif ftype == 18 and len(pay) >= 10 and pay[:8] in (OBJ_PRESET_LIST, OBJ_PRESET_SEL) \
                    and pay[8] == 0x0A:
                n, k = read_varint(pay, 9)
                if n is not None and k + n <= len(pay):
                    v = pay[k:k + n].decode("utf-8", "replace")
                    with self.lock:
                        if pay[:8] == OBJ_PRESET_LIST:
                            first = not p.preset_list
                            p.preset_list = v
                        else:
                            first = False
                            asked = getattr(p, "load_asked", None)
                            p.preset_sel = v
                    if pay[:8] == OBJ_PRESET_SEL and asked and asked[0] == v:
                        log("SSL presets: %s loaded %s" % (p.label(), v))
                        p.load_asked = None
                    elif first:
                        _save_preset_list(p, v)
            elif ftype == 18 and len(pay) >= 10:
                obj = pay[:8]
                if obj == OBJ_TRACK_NAME and pay[8] == 0x0A:
                    n = pay[9]
                    name = pay[10:10 + n].decode("utf-8", "replace")
                    if name != p.track:
                        p.track = name
                        log("SSL plug-in meters: %s connected" % p.label())
                elif obj == OBJ_TRACK_INDEX and pay[8] == 0x08:
                    v, _ = read_varint(pay, 9)
                    if v is not None:
                        p.index = v - (1 << 64) if v >= 1 << 63 else v
        p.acc = acc[off:]

    def _udp(self, p):
        try:
            data = p.udp.recv(65536)
        except OSError:
            return
        ups = parse_datagram(data)
        if not ups:
            return
        with self.lock:
            for dtype, cur in ups:
                if cur:
                    p.meters[dtype] = cur[0]
                    p.levels[dtype] = [v if v == v else SILENT for v in cur]
            p.last = time.monotonic()
        self.frames += 1
        if not p.logged and (p.ptype in CHANNEL_STRIPS or p.ptype in BUS_COMPS):
            p.logged = True
            p.first = time.monotonic()
            log("SSL plug-in meters: %s is streaming (gain reduction)" % p.label())
        if p.logged and not getattr(p, "described", False) and time.monotonic() - p.first > 5.0:
            p.described = True                 # once, so the meter scale can be checked in the log
            with self.lock:
                parts = ["%d:%s" % (k, "/".join("%.1f" % x for x in v[:2])) for k, v in sorted(p.levels.items())]
            log("SSL plug-in meters: %s meter values after 5 s (type:values) %s" % (p.label(), " ".join(parts)))


_core = None


def _save_preset_list(p, xml):
    """keep one copy of each plug-in type's preset list, to read the format against"""
    import os
    try:
        d = os.path.expanduser("~/Library/Logs/SSL-Cubase-Bridge")
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "presetlist-type%d.xml" % p.ptype), "w") as f:
            f.write(xml)
    except OSError:
        pass


def start():
    global _core
    if _core is None:
        _core = SslCore()
        _core.start()
    return _core


def get():
    return _core
