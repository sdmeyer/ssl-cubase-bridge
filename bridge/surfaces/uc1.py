"""
SSL UC1: vendor-USB device + surface state, bridged to the "UC1 Bridge" port.

The SysEx with the Cubase script is listed, with every command, in protocol/commands.py
(docs/cubase-protocol.md); tests/run.py checks this file against it. Below, the plain MIDI
and notes.

The UC1 follows Cubase's selected track. The script decides what each knob
controls (an SSL plug-in found on the track, or Cubase's own channel strip)
and tells the bridge what to show.

MIDI protocol with Community_UC1_Bridge.js (channels 1-based):
  bridge -> Cubase
    SysEx F0 7D 55 43 10 <knob> <delta+64> F7   every knob turn (raw detents)
    SysEx F0 7D 55 43 11 <key> <0|1> F7         every key press / release
    CC <knob> ch 1                              same turn, relative signed-bit
    Note <id> ch 2                              any button
    Note 0/1 ch 3                               CHANNEL encoder one step ccw / cw
    Note 2/3 ch 3                               second (BC) encoder one step ccw / cw
    SysEx F0 7D 55 43 7F F7                     hello: "send me everything again"
    SysEx F0 7D 55 43 12 <slot> F7              the UF8 opened insert <slot> (relayed)
    SysEx F0 7D 55 43 13 <0|1> F7               SHIFT on the UF1 (relayed)
    SysEx F0 7D 55 43 45 <0|1> F7               learn mode on / off (relayed from the UF8)
    SysEx F0 7D 55 43 21 F7                     EXT FUNCS: send the list (-> 30)
    SysEx F0 7D 55 43 22 <idx> <d+64> <fine> F7 EXT FUNCS: move item idx (-> 31)
    SysEx F0 7D 55 43 23 <idx> F7               EXT FUNCS: value of item idx (-> 31)
    SysEx F0 7D 55 43 24 <d+64> F7              ROUTING: step d orders, 64 = report (-> 32)
    SysEx F0 7D 55 43 25 <0 cs|1 bc> F7         open / close that plug-in's window
    Note 4/5/6/7 ch 3                           TRANSPORT mode: play, stop, nudge < / >
    SysEx F0 7D 55 43 41/43/44 ...              learned plug-in maps, see maps.py
  Cubase -> bridge   SysEx F0 7D 55 43 <cmd> <data> F7
    01 <text>               channel-strip track name (small carousel)
    0A <text>               bus-comp track name (large carousel), empty = none
    02 r g b active         track colour
    03 knob hi lo dim       ring position, 14-bit (hi<<7|lo)/16383, dim 0/1
    0B knob                 ring off
    04 sec <label> 09 <val> readout, sec 0 = channel strip, 1 = bus comp
    05 <text>               central label (plug-in name)
    06 in out               I/O meters, 0-127 = -60..0 dB
    07 hi lo                bus-comp GR needle, tenths of a dB
  The channel-strip COMP / GATE meters come straight from SSL's own plug-ins
  (sslcore.py), matched to the track name in 01.
    08 btn state            key LED, 0 off / 1 on / 2 dim
    09 hi lo                7-segment number (0 = blank)
    0C <name> / 0D <name>   channel-strip / bus-comp plug-in name (for its presets)
    30 n {kind slen short llen long}   EXT FUNCS list; kind 1 = A/B, 2 = HQ (SSL 360 Core)
    31 idx hi lo <text>     EXT FUNCS value of item idx, 14-bit position
    32 kind hi lo <text>    ROUTING: kind 1 = order byte (hi<<7|lo), 2 = text only, 0 = none
    7F                      repaint request
  Note <id> ch 2 (vel)      key LED on/off for keys bound to Cubase values
"""

from services import scriptcheck, shift, solo_mute, surface_config
from ui import mirror
import threading

from services import lights
import time

from protocol import uc1_protocol as U
from services import ssl_presets
from core.common import UsbDevice, MidiPort, ascii_text, log, smart_abbrev, Detents
from protocol.init_data_uc1_uf1 import UC1_INIT

PORT_NAME = "UC1 Bridge"
DEV_BYTE = 0x43
BTN_SOLO, BTN_CUT = 0x1C, 0x1D
CH_KNOB, CH_BUTTON, CH_PULSE = 0, 1, 2
READOUT_HOLD = 3.0
CENTRAL_KEYS = {0x0D, 0x0E, 0x0F, 0x10, 0x11, 0x12, 0x13}   # push, BACK, CONFIRM, ROUTING, PRESETS, 360, magnifier
BANNER = {"main": U.CENTRAL_MAIN, "ext": U.CENTRAL_EXT, "routing": U.CENTRAL_ROUTING,
          "presets": U.CENTRAL_PRESETS, "transport": U.CENTRAL_TRANSPORT}


class UC1Device(UsbDevice):
    NAME = "UC1"
    PID = U.PID

    def __init__(self, on_event, trace=False):
        super().__init__(trace)
        self.on_event = on_event
        self.gr_db = 0.0
        self._gr = 0.0
        self._ka = 0.0
        self._kac = 0

    def initialize(self, write):
        t0 = time.time()
        for delay, hx in U.HANDSHAKE:
            if delay:
                time.sleep(delay / 1000.0)
            if not write(bytes.fromhex(hx)):
                raise RuntimeError("handshake refused")
        time.sleep(0.012)
        for hx in UC1_INIT:
            if self.stop.is_set():
                return
            write(bytes.fromhex(hx))
        time.sleep(0.05)
        write(U.indicator_zone_setup())
        write(U.gr_meter(0))
        log("UC1: ready (init %.1f s)" % (time.time() - t0))

    def periodic(self, now):
        out = []
        if now - self._gr >= 0.020:          # GR stream = the UC1's watchdog
            self._gr = now
            out.append(U.gr_meter(self.gr_db))
        if now - self._ka >= 0.150:
            self._ka = now
            out.append(U.keepalive(self._kac))
            self._kac = (self._kac + 1) & 3
        return out

    def feed(self, data):
        U.parse(data, self.on_event)


class UC1Surface:
    def __init__(self, trace=False):
        self.dev = UC1Device(self.on_event, trace)
        self.dev.on_ready = self.repaint
        self.lock = threading.RLock()
        self.cs_name = ""
        self.bc_name = ""
        self.label = ""
        self.colour = (0, 0, 0)
        self.active = False
        self.rings = {}                # knob -> (norm, dim) or None
        self.ring_cache = {}           # knob -> per-cell cache
        self.leds = {}                 # btn -> 0/1/2
        self.shifted = set()           # SOLO / CUT pressed with SHIFT: their release isn't Cubase's
        self.readout = {0: "", 1: ""}
        self.readout_t = {0: 0.0, 1: 0.0}
        self.readout_shown = {0: False, 1: False}
        self.number = 0
        self.meter = (0, 0)
        self.meter_t = 0.0                   # when Cubase last sent the I/O levels
        self.meter_cache = ([0xFE] * 16, [0xFE] * 16, [0xFE] * 16, [0xFE] * 16)
        self.meter_dirty = False
        self.enc = {0x0D: Detents(3), 0x15: Detents(3)}
        self.gr_cache = ([0xFE] * 5, [0] * 5, [0xFE] * 5, [0] * 5)   # comp bri/sel, gate bri/sel
        self.script_gr = 0.0                 # bus-comp GR from the script (plug-ins with a GR parameter)
        # BUS COMP encoder: the bus compressor section can stay on another track's SSL bus
        # compressor (SSL 360's behaviour). None = the selected track's.
        self.bc_target = None                # (track index, track name)
        self.bc_send_at = 0.0                # tell the script after the turning stops
        self.bc_browse_until = 0.0           # prev / current / next shown on the LCD until then
        self.bc_poll = 0.0
        self.ssl_in = None                   # [L, R] dB from the SSL strip, when there is one
        self.peers = {}
        # central panel: SSL 360's menus (BACK, ROUTING, PRESETS, encoder push)
        self.cmode = "main"
        self.cs_plugin = ""
        self.bc_plugin = ""
        self.ext_items = []            # [(kind, short, long)]
        self.ext_idx = 0
        self.ext_active = False
        self.ext_sw = None             # last switch state drawn (A/B, HQ)
        self.pre_sub = "select"
        self.pre_cs = True
        self.pre_group = ""
        self.pre_sel = 0
        self.pre_entries = []
        self.pre_plugin = None
        self.port = MidiPort(PORT_NAME, self.on_midi)

    def midi(self, msg):
        self.port.send(msg)

    def hello(self):
        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x7F, 0xF7])

    # ---------------------------------------------------------- UC1 -> Cubase

    def on_event(self, kind, ident, value):
        shift.use()
        # only a hand keeps the surfaces lit; a press or turn that wakes them from sleep
        # does nothing else (lights.py)
        if lights.hand("uc1", ident if kind == "b" else None, arrives=bool(value) if kind == "b" else True):
            return
        if kind == "b":
            mirror.press("UC1", ident, bool(value))
        elif kind == "k":
            mirror.turned("UC1", ident)
        if kind == "b" and ident in CENTRAL_KEYS:
            if value:
                with self.lock:
                    self.central_key(ident)
            return
        if kind == "k" and ident == 0x15 and self.cmode == "main":
            steps = self.enc[ident].step(value)
            if steps:
                with self.lock:
                    self.bc_browse(steps)
            return
        if kind == "k" and ident == 0x15 and self.cmode != "main":
            steps = self.enc[ident].step(value)
            if steps:
                with self.lock:
                    self.central_turn(steps)
            return
        if kind == "b" and ident in (BTN_SOLO, BTN_CUT):
            if not value and ident in self.shifted:
                self.shifted.discard(ident)
                return
            if value and surface_config.SHIFT[0]:         # SHIFT + SOLO / CUT: this one alone, every mute off
                self.shifted.add(ident)
                solo_mute.shifted("solo" if ident == BTN_SOLO else "cut", self.cs_name, bool(self.leds.get(BTN_SOLO)),
                                  lambda what: self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x16, what, 0xF7]))
                return
            if value and ident == BTN_SOLO:
                solo_mute.plain()
        if kind == "b":
            self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x11, ident & 0x7F, 1 if value else 0, 0xF7])
            self.midi([0x90 | CH_BUTTON, ident & 0x7F, 127 if value else 0])
            return
        d = value
        if d == 0:
            return
        if ident in self.enc:
            steps = self.enc[ident].step(d)
            base = 0 if ident == 0x0D else 2
            for _ in range(abs(steps)):
                note = base + (1 if steps > 0 else 0)
                self.midi([0x90 | CH_PULSE, note, 127])
                self.midi([0x90 | CH_PULSE, note, 0])
            return
        d = max(-63, min(63, d))
        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x10, ident, d + 64, 0xF7])
        self.midi([0xB0 | CH_KNOB, ident, d if d > 0 else 64 - d])

    # ---------------------------------------------------------- Cubase -> UC1

    def on_midi(self, msg):
        if not msg:
            return
        st = msg[0]
        with self.lock:
            if st == 0xF0:
                self.on_sysex(msg)
            elif (st & 0xF0) in (0x90, 0x80) and (st & 0x0F) == CH_BUTTON and len(msg) >= 3:
                on = (st & 0xF0) == 0x90 and msg[2] > 0
                self.set_led(msg[1], 1 if on else 0)

    def shift_held(self, on):
        """SHIFT pressed or let go (services/shift.py): the script goes by it"""
        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x13, 1 if on else 0, 0xF7])

    def ask_errors(self):
        """diagnostics: the script answers with the errors it caught (7D)"""
        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x7D, 0xF7])

    def on_sysex(self, msg):
        if len(msg) < 6 or msg[1] != 0x7D or msg[2] != 0x55 or msg[3] != DEV_BYTE:
            return
        cmd, data = msg[4], list(msg[5:-1])
        dev = self.dev
        scriptcheck.heard("UC1")
        if cmd == 0x7D:                      # an error the script caught (diagnostics)
            scriptcheck.caught("UC1", "".join(chr(c) for c in data))
            return
        if cmd == 0x7E:                      # which build of the script Cubase runs (scriptcheck.py)
            scriptcheck.report("UC1", "".join(chr(c) for c in data))
            return
        if cmd in (0x40, 0x42, 0x46):          # learned maps (see maps.py)
            from services import maps
            maps.handle(cmd, "".join(chr(c) for c in data), self.peers)
            return
        menu = self.cmode != "main"            # a menu owns the centre LCD: keep main-screen text for later
        if cmd == 0x7F:
            self.repaint()
        elif cmd == 0x01:
            changed = ascii_text(data) != self.cs_name
            self.cs_name = ascii_text(data)
            mirror.track(self.cs_name)
            if not menu:
                dev.send(U.track_triple_small("", smart_abbrev(self.cs_name, 12), ""))
            elif changed:
                self.menu_track_changed()
        elif cmd == 0x0A:
            self.bc_name = ascii_text(data)
            if not menu and not self.bc_browse_until:
                dev.send(U.track_triple_large("", smart_abbrev(self.bc_name, 12), ""))
        elif cmd in (0x0C, 0x0D):
            name = ascii_text(data)
            old = self.cs_plugin if cmd == 0x0C else self.bc_plugin
            if cmd == 0x0C:
                self.cs_plugin = name
            else:
                self.bc_plugin = name
            if menu and name != old:
                self.menu_track_changed()
        elif cmd == 0x30:
            self.ext_list(data)
        elif cmd == 0x31 and len(data) >= 3:
            self.ext_value(data[0], ((data[1] << 7) | data[2]) / 16383.0, ascii_text(data[3:]))
        elif cmd == 0x32 and len(data) >= 3:
            self.routing_shown(data[0], (data[1] << 7) | data[2], ascii_text(data[3:]))
        elif cmd == 0x02 and len(data) >= 4:
            from protocol.uf8_protocol import bar_index_for_rgb
            self.colour = tuple(min(255, c * 2 + (c >> 6)) for c in data[:3])
            self.active = bool(data[3])
            dev.send(U.focused_colour(bar_index_for_rgb(self.colour) if self.active else 0))
        elif cmd == 0x03 and len(data) >= 4:
            k = data[0]
            norm = ((data[1] << 7) | data[2]) / 16383.0
            self.rings[k] = (norm, bool(data[3]))
            dev.send_many(U.ring_frames(k, norm, bool(data[3]), self.ring_cache.setdefault(k, [])))
        elif cmd == 0x0B and data:
            k = data[0]
            self.rings[k] = None
            dev.send_many(U.ring_clear(k, self.ring_cache.setdefault(k, [])))
        elif cmd == 0x04 and data and menu:
            pass
        elif cmd == 0x04 and data:
            sec = 1 if data[0] else 0
            raw = ascii_text([c if c != 9 else 0x7E for c in data[1:]])
            label, _, value = raw.partition("~")
            self.show_readout(sec, U.format_readout(smart_abbrev(label, 15), value[:7]))
            uf8 = self.peers.get("uf8")
            if uf8 and label and not label.startswith("LEARN"):   # and on the track's UF8 strip
                uf8.show_param(self.cs_name, label, value)
        elif cmd == 0x05:
            self.label = ascii_text(data)
            if not menu:
                dev.send(U.central_label(smart_abbrev(self.label, 12)))
        elif cmd == 0x06 and len(data) >= 2:
            self.meter = (data[0], data[1])
            self.meter_t = time.monotonic()
            self.meter_dirty = True
        elif cmd == 0x07 and len(data) >= 2:
            self.script_gr = ((data[0] << 7) | data[1]) / 10.0
            dev.gr_db = self.script_gr
        elif cmd == 0x08 and len(data) >= 2:
            self.set_led(data[0], data[1])
        elif cmd == 0x09 and len(data) >= 2:
            self.number = (data[0] << 7) | data[1]
            self.paint_number()


    # ---------------------------------------------------------- central panel menus
    # SSL 360's UC1 menus, for SSL's own channel strips (Rea-Sixty decoded the
    # screens): BACK = EXTENDED FUNCTIONS, ROUTING = process order, PRESETS = the
    # plug-in's own library, encoder push = TRANSPORT. The BC encoder moves
    # through each menu; CONFIRM or a push selects; BACK goes up a level.

    def script(self, cmd, *data):
        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, cmd] + [d & 0x7F for d in data] + [0xF7])

    def pulse(self, note):
        self.midi([0x90 | CH_PULSE, note, 127])
        self.midi([0x90 | CH_PULSE, note, 0])

    def set_mode(self, m):
        if m == self.cmode:
            return
        self.cmode = m
        dev = self.dev
        if m == "main":
            self.repaint()                       # puts the main screen back
            return
        dev.send(U.central_mode(BANNER[m]))
        dev.send(U.bc_mode_dot(False))
        dev.send_many(U.menu_dot(U.CELL_ROUTING_DOT, m == "routing"))
        dev.send_many(U.menu_dot(U.CELL_PRESETS_DOT, m == "presets"))
        if m == "ext":
            self.ext_idx, self.ext_active, self.ext_items = 0, False, []
            dev.send(U.lcd_header("EXT FUNCS"))
            dev.send(U.track_triple_large("", "...", ""))
            self.script(0x21)
        elif m == "routing":
            self.script(0x24, 64)
        elif m == "presets":
            self.pre_sub = "select"
            self.pre_cs = bool(self.cs_plugin) or not self.bc_plugin
            self.render_presets()
        elif m == "transport":
            dev.send(U.lcd_header("TRANSPORT"))

    def menu_track_changed(self):
        """another track or plug-in while a menu is up: show the menu for it"""
        if self.cmode == "ext":
            self.ext_idx, self.ext_active, self.ext_items = 0, False, []
            self.dev.send(U.menu_commit(False))
            self.script(0x21)
        elif self.cmode == "routing":
            self.script(0x24, 64)
        elif self.cmode == "presets":
            self.pre_sub = "select"
            self.pre_cs = bool(self.cs_plugin) or not self.bc_plugin
            self.dev.send(U.central_mode(U.CENTRAL_PRESETS))
            self.render_presets()

    def central_key(self, b):
        m = self.cmode
        if b == 0x12:                                # 360: the channel strip's window
            self.script(0x25, 0)
        elif b == 0x13:                              # magnifier: the bus compressor's window
            self.script(0x25, 1)
        elif b == 0x10:                              # ROUTING
            self.set_mode("main" if m == "routing" else "routing")
        elif b == 0x11:                              # PRESETS
            self.set_mode("main" if m == "presets" else "presets")
        elif b == 0x0E:                              # BACK
            if m == "main":
                self.set_mode("ext")
            elif m == "presets" and self.pre_sub == "browse":
                if self.pre_group:
                    self.pre_group = self.pre_group.rpartition("/")[0]
                    self.pre_sel = 0
                else:
                    self.pre_sub = "select"
                    self.dev.send(U.central_mode(U.CENTRAL_PRESETS))
                self.render_presets()
            elif m == "transport":
                self.pulse(5)                        # stop
            else:
                self.set_mode("main")
        elif b == 0x0F:                              # CONFIRM
            if m == "presets":
                self.preset_confirm()
            elif m == "ext":
                self.ext_toggle()
            elif m == "transport":
                self.pulse(4)                        # play
        elif b == 0x0D:                              # encoder push
            if m == "main":
                self.set_mode("transport")
            elif m == "transport":
                self.set_mode("main")
            elif m == "ext":
                self.ext_toggle()
            elif m == "presets":
                self.preset_confirm()

    def central_turn(self, steps):
        m = self.cmode
        if m == "transport":
            for _ in range(abs(steps)):
                self.pulse(7 if steps > 0 else 6)
        elif m == "routing":
            self.script(0x24, max(-63, min(63, steps)) + 64)
        elif m == "ext":
            n = len(self.ext_items)
            if not n:
                return
            if not self.ext_active:
                self.ext_idx = (self.ext_idx + steps) % n
                self.render_ext()
                return
            kind = self.ext_items[self.ext_idx][0]
            if kind:
                self.ext_press_switch(kind)
            else:
                fine = 1 if self.leds.get(0x1F, 0) else 0
                self.script(0x22, self.ext_idx, max(-63, min(63, steps)) + 64, fine)
        elif m == "presets":
            if self.pre_sub == "select":
                if self.cs_plugin and self.bc_plugin:
                    self.pre_cs = not self.pre_cs
                    self.render_presets()
                return
            n = len(ssl_presets.rows(self.pre_entries, self.pre_group))
            if n:
                self.pre_sel = max(0, min(n - 1, self.pre_sel + steps))
                self.render_presets()

    # ---- EXTENDED FUNCTIONS

    def _core_plugin(self, kind):
        from services import sslcore
        core = sslcore.get()
        if not core:
            return None, None
        track = self.cs_name if kind == "cs" else (self.bc_name or self.cs_name)
        return core, core.plugin(track, kind)

    def ext_list(self, data):
        items, i = [], 1
        n = data[0] if data else 0
        try:
            for _ in range(n):
                kind = data[i]
                sl = data[i + 1]
                short = ascii_text(data[i + 2:i + 2 + sl])
                i += 2 + sl
                ll = data[i]
                lng = ascii_text(data[i + 1:i + 1 + ll])
                i += 1 + ll
                items.append((kind, short, lng))
        except IndexError:
            pass
        core, p = self._core_plugin("cs")
        names = {1: "AB", 2: "HQ"}
        # A/B and HQ only where the plug-in declared the switch over SSL 360 Core
        items = [it for it in items if not it[0] or (p and core.has_switch(p, names[it[0]]))]
        self.ext_items = items
        self.ext_idx = min(self.ext_idx, max(0, len(items) - 1))
        if self.cmode == "ext":
            self.render_ext()

    def render_ext(self):
        dev = self.dev
        dev.send(U.central_mode(U.CENTRAL_EXT))
        items = self.ext_items
        if not items:
            dev.send(U.lcd_header("EXT FUNCS"))
            dev.send(U.track_triple_large("", "(none)", ""))
            return
        n, i = len(items), self.ext_idx
        prev, cur, nxt = items[(i - 1) % n], items[i], items[(i + 1) % n]
        dev.send(U.lcd_header(cur[2]))
        dev.send(U.track_triple_large(smart_abbrev(prev[1], 14) if n > 1 else "",
                                      smart_abbrev(cur[1], 14),
                                      smart_abbrev(nxt[1], 14) if n > 2 else ""))
        if cur[0]:
            self.ext_draw_switch(cur[0])
        else:
            self.script(0x23, i)

    def ext_value(self, idx, norm, text):
        if self.cmode != "ext" or idx != self.ext_idx:
            return
        val, _, unit = text.strip().partition(" ")
        self.dev.send(U.lcd_value(val[:8]))
        self.dev.send(U.lcd_unit(unit.strip()[:6]))
        self.dev.send(U.lcd_round_indicator(norm))

    def ext_toggle(self):
        if not self.ext_items:
            return
        self.ext_active = not self.ext_active
        self.dev.send(U.menu_commit(self.ext_active))
        self.render_ext()

    def _switch_text(self, kind):
        core, p = self._core_plugin("cs")
        st = core.switch(p, {1: "AB", 2: "HQ"}[kind]) if p else None
        if not st:
            return ""
        v, label = st
        return label or ("" if v is None else str(v))

    def ext_draw_switch(self, kind):
        t = self._switch_text(kind)
        self.ext_sw = (self.ext_idx, t)
        self.dev.send(U.lcd_value(t[:8]))
        self.dev.send(U.lcd_unit(""))

    def ext_press_switch(self, kind):
        core, p = self._core_plugin("cs")
        if p and core.press_switch(p, {1: "AB", 2: "HQ"}[kind]):
            log("UC1: %s pressed on %s" % ({1: "A/B", 2: "HQ"}[kind], p.label()))

    # ---- ROUTING

    def routing_shown(self, kind, order, text):
        if self.cmode != "routing":
            return
        if kind == 1:
            self.dev.send(U.routing_order(order))
        else:
            self.dev.send(U.lcd_header(text if kind == 2 else "NO ROUTING"))

    # ---- PRESETS

    def render_presets(self):
        dev = self.dev
        if self.pre_sub == "select":
            dev.send(U.lcd_header("PRESETS"))
            a, b = ("CHANNEL STRIP", "BUS COMP") if self.pre_cs else ("BUS COMP", "CHANNEL STRIP")
            if not (self.cs_plugin and self.bc_plugin):
                b = ""
            dev.send(U.track_triple_large("", a, b))
            dev.send(U.menu_commit())
            return
        dev.send(U.central_mode(U.CENTRAL_PRESETS_SUB))
        head = self.pre_group.rpartition("/")[2] if self.pre_group else \
            ("CHANNEL STRIP" if self.pre_cs else "BUS COMP")
        dev.send(U.lcd_header(head + " "))
        rows = ssl_presets.rows(self.pre_entries, self.pre_group)
        if not self.pre_plugin:
            shown = ["", "", "<no SSL plug-in>", "", ""]
        elif not rows:
            shown = ["", "", "<no presets>", "", ""]
        else:
            self.pre_sel = max(0, min(len(rows) - 1, self.pre_sel))
            shown = [rows[self.pre_sel + o][0] if 0 <= self.pre_sel + o < len(rows) else ""
                     for o in (-2, -1, 0, 1, 2)]
        dev.send(U.preset_list(shown))
        dev.send(U.lcd_sub_header("PRESETS"))
        dev.send(U.menu_indicator())
        dev.send(U.menu_commit())

    def preset_open(self):
        kind = "cs" if self.pre_cs else "bc"
        core, p = self._core_plugin(kind)
        self.pre_plugin = p
        self.pre_entries, self.pre_group, self.pre_sel = [], "", 0
        if not p:
            log("UC1 presets: no SSL plug-in connected for %r (%s)" % (self.cs_name, kind))
            return
        xml, loaded = core.presets(p)
        name = self.cs_plugin if self.pre_cs else self.bc_plugin
        self.pre_entries, src = ssl_presets.listing(name, xml)
        log("UC1 presets: %d for %s (from %s)" % (len(self.pre_entries), p.label(), src))
        for e in self.pre_entries:                   # open where the loaded preset is
            if e.path == loaded:
                self.pre_group = e.group
                rows = ssl_presets.rows(self.pre_entries, e.group)
                self.pre_sel = next((i for i, r in enumerate(rows) if r[2] is e), 0)
                break

    def preset_confirm(self):
        if self.pre_sub == "select":
            self.pre_sub = "browse"
            self.preset_open()
            self.render_presets()
            return
        rows = ssl_presets.rows(self.pre_entries, self.pre_group)
        if not rows or not self.pre_plugin:
            return
        label, folder, entry = rows[max(0, min(len(rows) - 1, self.pre_sel))]
        if folder:
            self.pre_group = (self.pre_group + "/" if self.pre_group else "") + label.rstrip("/")
            self.pre_sel = 0
            self.render_presets()
            return
        from services import sslcore
        core = sslcore.get()
        if core:
            core.load_preset(self.pre_plugin, entry.path)
        self.set_mode("main")

    # ---------------------------------------------------------- painting

    def set_led(self, btn, state):
        self.leds[btn] = state
        self.dev.send_many(U.button_led(btn, state > 0, state == 2))

    def show_readout(self, sec, text):
        zone = U.ZONE_BC_READOUT if sec else U.ZONE_CS_READOUT
        other = 0 if sec else 1
        self.readout[sec] = text
        self.readout_t[sec] = time.monotonic()
        self.readout_shown[sec] = True
        # the LCD's layout mode: 0x00 channel strip, 0x02 bus compressor (Rea-Sixty, uc1_47);
        # in channel-strip mode the bus compressor's name is drawn grey
        self.dev.send(U.readout_precursor(0x02 if sec else 0x00))
        self.dev.send(U.display_text(zone, text, len(text)))
        if self.readout_shown[other]:
            self.readout_shown[other] = False
            self.dev.send(U.display_invalidate(U.ZONE_CS_READOUT if sec else U.ZONE_BC_READOUT))

    def paint_number(self):
        frames = U.seven_seg(self.number)
        if self.number == 0:     # blank: every segment off
            frames = [U.led_frame(0x01, f[4], 0x00, 0x00) for f in frames]
        self.dev.send_many(frames)

    def repaint(self):
        from protocol.uf8_protocol import bar_index_for_rgb
        with self.lock:
            dev = self.dev
            dev.send(U.readout_precursor(0x01))
            dev.send(U.central_label(smart_abbrev(self.label, 12)))
            dev.send(U.track_triple_large("", smart_abbrev(self.bc_name, 12), ""))
            dev.send(U.track_triple_small("", smart_abbrev(self.cs_name, 12), ""))
            dev.send(U.focused_colour(bar_index_for_rgb(self.colour) if self.active else 0))
            dev.send(U.display_invalidate(U.ZONE_CS_READOUT))
            dev.send(U.display_invalidate(U.ZONE_BC_READOUT))
            self.readout_shown = {0: False, 1: False}
            self.ring_cache = {}
            for k in U.RING_CELLS:
                r = self.rings.get(k)
                cache = self.ring_cache.setdefault(k, [])
                if r:
                    dev.send_many(U.ring_frames(k, r[0], r[1], cache))
                else:
                    dev.send_many(U.ring_clear(k, cache))
            for b in U.LED_CELL:
                dev.send_many(U.button_led(b, self.leds.get(b, 0) > 0, self.leds.get(b, 0) == 2))
            self.meter_cache = ([0xFE] * 16, [0xFE] * 16, [0xFE] * 16, [0xFE] * 16)
            self.meter_dirty = True
            self.gr_cache = ([0xFE] * 5, [0] * 5, [0xFE] * 5, [0] * 5)
            self.paint_number()
            if self.cmode != "main":                 # back from a menu, or the UC1 came back
                self.cmode = "main"
            dev.send(U.bc_mode_dot(True))
            dev.send_many(U.menu_dot(U.CELL_ROUTING_DOT, False))
            dev.send_many(U.menu_dot(U.CELL_PRESETS_DOT, False))

    # ---------------------------------------------------------- BUS COMP encoder

    def bc_entries(self):
        from services import sslcore
        core = sslcore.get()
        return [None] + (core.bus_comps() if core else [])

    def bc_browse(self, steps):
        """turn the BUS COMP encoder: the selected track's bus compressor, then every SSL
        bus compressor in the project. The LCD lists previous / this / next."""
        entries = self.bc_entries()
        names = [e[1] if e else None for e in entries]
        pos = names.index(self.bc_target[1]) if self.bc_target and self.bc_target[1] in names else 0
        pos = max(0, min(len(entries) - 1, pos + steps))
        self.bc_target = entries[pos]
        now = time.monotonic()
        self.bc_send_at = now + 0.3
        self.bc_browse_until = now + 2.0

        def label(i):
            if i < 0 or i >= len(entries):
                return ""
            return smart_abbrev(entries[i][1], 14) if entries[i] else "SELECTED"
        if self.cmode == "main":
            self.dev.send(U.track_triple_large(label(pos - 1), label(pos), label(pos + 1)))
        log("UC1: bus comp %s" % ("follows the selected track" if not self.bc_target
                                  else "stays on %r" % self.bc_target[1]))

    def bc_tick(self, now):
        if self.bc_send_at and now >= self.bc_send_at:
            self.bc_send_at = 0.0
            t = self.bc_target
            ix = (t[0] + 1) if t and t[0] >= 0 else 0
            name = [ord(c) & 0x7F for c in (t[1] if t else "")][:40]
            self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x26, 1 if t else 0, (ix >> 7) & 0x7F, ix & 0x7F] + name + [0xF7])
        if self.bc_browse_until and now >= self.bc_browse_until:
            self.bc_browse_until = 0.0
            if self.cmode == "main":
                self.dev.send(U.track_triple_large("", smart_abbrev(self.bc_name, 12), ""))
        if self.bc_target and now - self.bc_poll >= 0.25:   # the script steps its bank toward it
            self.bc_poll = now
            self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x27, 0xF7])

    def tick(self):
        if not self.dev.ready.is_set():
            return
        now = time.monotonic()
        with self.lock:
            self.bc_tick(now)
            for sec in (0, 1):
                if self.readout_shown[sec] and now - self.readout_t[sec] > READOUT_HOLD:
                    self.readout_shown[sec] = False
                    self.dev.send(U.display_invalidate(
                        U.ZONE_BC_READOUT if sec else U.ZONE_CS_READOUT))
                    if not any(self.readout_shown.values()) and self.cmode == "main":
                        self.dev.send(U.readout_precursor(0x01))   # back to the resting layout
            self.paint_strip_gr()
            if self.cmode == "ext" and self.ext_items and self.ext_items[self.ext_idx][0]:
                kind = self.ext_items[self.ext_idx][0]
                if self.ext_sw != (self.ext_idx, self._switch_text(kind)):
                    self.ext_draw_switch(kind)
            from services import sslcore
            core = sslcore.get()
            if any(self.meter) and now - self.meter_t > 0.3:     # Cubase stopped sending (transport
                self.meter = tuple(max(0, v - 2) for v in self.meter)   # stopped): fall, don't freeze
                self.meter_dirty = True
            ssl_in = core.strip_input(self.cs_name) if core else None
            if ssl_in or self.ssl_in:
                self.meter_dirty = True
            self.ssl_in = ssl_in
            if self.meter_dirty:
                self.meter_dirty = False
                inp, outp = (v / 127.0 * 60.0 - 60.0 for v in self.meter)
                inl, inr = (ssl_in[0], ssl_in[-1]) if ssl_in else (inp, inp)   # the SSL strip's own input
                li, ri, lo, ro = self.meter_cache
                self.dev.send_many(U.io_meter_frames(False, inl, inr, li, ri))
                self.dev.send_many(U.io_meter_frames(True, outp, outp, lo, ro))
            bc = core.bus_gr(self.bc_name) if core else None            # an SSL bus compressor's own GR
            self.dev.gr_db = bc if bc is not None else self.script_gr

    def paint_strip_gr(self):
        """COMP / GATE LEDs from the SSL channel strip on the selected track"""
        from services import sslcore
        core = sslcore.get()
        gr = core.strip_gr(self.cs_name) if core else None
        comp, gate = gr if gr else (0.0, 0.0)
        cb, cs, gb, gs = self.gr_cache
        self.dev.send_many(U.gr_led_frames(U.GR_COMP_CELL, U.gr_led_targets(comp), cb, cs))
        self.dev.send_many(U.gr_led_frames(U.GR_GATE_CELL, U.gr_led_targets(gate), gb, gs))

    def blank(self):
        if not self.dev.ready.is_set():
            return
        self.dev.send(U.central_label(""))
        self.dev.send(U.track_triple_small("", "", ""))
        self.dev.send(U.track_triple_large("", "", ""))
        self.dev.send(U.focused_colour(0))
