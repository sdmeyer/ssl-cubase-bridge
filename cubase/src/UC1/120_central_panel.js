// ------------------------------------------------------------ central panel: EXTENDED FUNCTIONS and ROUTING
// The bridge draws these screens; the script reads and writes the parameters.
// SSL 360's own EXT FUNCS list for its strips, in SSL's order (Rea-Sixty read it
// off the wire for 4K B / E / G, Channel Strip 2 and the Harrison 32C). One merged
// list: each strip shows the entries it has. kind 1 / 2 = A/B and HQ, which are
// not host parameters: the bridge switches those through SSL 360 Core.
var EXT_SSL = [
    ['COMP MIX', 'Mix', /^compressor mix$/],
    ['PRE', 'Pre', /^pre( in)?$|^saturator in$/],
    ['MIC', 'Mic', /^mic$|^saturator drive$/],
    ['IMPED IN', 'Impedance Circuit', /^impedance in$/],
    ['IMPEDANCE', 'Impedance', /^impedance$/],
    ['FILT IN', 'Filters', /^filters in$|^eq filters in$/],
    ['EQ SOLO', 'Equalizer Solo', /^equalizer solo$/],
    ['EQ ONLY', 'Equalizer In', /^equalizer in$/],
    ['COMP SOLO', 'Compressor Solo', /^compressor solo$/],
    ['CMP ONLY', 'Compressor In', /^compressor in$/],
    ['COMP GAIN', 'Compressor Makeup', /^compressor makeup$/],
    ['CMP EM IN', 'Comp Emphasis In', /^comp emphasis in$/],
    ['COMP EMPH', 'Comp Emphasis Freq', /^comp emphasis freq$/],
    ['CM SC SRC', 'Comp SC Source', /^comp sc source$/],
    ['GATE SOLO', 'Gate Solo', /^gate solo$/],
    ['GATE ONLY', 'Gate In', /^gate in$/],
    ['GTSCFLIN', 'Gate SC Filter In', /^gate sc filter in$/],
    ['GTSC FREQ', 'Gate SC Filter Freq', /^gate sc filter freq$/],
    ['HYST/KNEE', 'Gate Hysteresis', /^gate hysteresis$/],
    ['GT SC LST', 'Gate SC Listen', /^gate sc listen$/],
    ['GT SC SRC', 'Gate SC Source', /^gate sc source$/],
    ['PAN', 'Pan', /^pan$/],
    ['WIDTH', 'Width', /^width$/],
    ['OUT TRIM', 'Out Trim', /^output trim$/],
    ['A/B', 'A/B', null, 1],
    ['HQ', 'HQ Mode', /^hq$/, 2],
    ['ANLG VCA', 'Analogue', /^analogue vca$/],
    ['WIDTH MD', 'Width Mode', /^width mode$/],
    ['WIDTH FQ', 'Width Freq', /^width frequency$/],
    ['AUTO MKP', 'Auto Makeup', /^compressor auto make-?up$/],
    ['MKP OFST', 'Auto Makeup Offset', /^compressor auto make-?up offset$/]
]
var SSL_FAMILY = /^ssl |32classic/i
var EXT_SKIP = /meter|reduction|groupsense|^unused$|^lock |^bypass$|^midi |^vst|^param \d|fader level/i
var extItems = []

// [{ tag (-1 = none), short, long, kind 0 param / 1 A/B / 2 HQ }]
function buildExt(am) {
    var e = found.cs, out = []
    if (!da || !e) return out
    var ps = PluginRoles.params(da, am, e.obj), byTitle = {}
    for (var i = 0; i < ps.length; i++) byTitle[lower(ps[i].title)] = ps[i]
    function find(re) { for (var t in byTitle) if (re.test(t)) return byTitle[t]; return null }
    if (SSL_FAMILY.test(e.name)) {
        for (var j = 0; j < EXT_SSL.length; j++) {
            var x = EXT_SSL[j], hit = x[2] ? find(x[2]) : null
            if (hit) out.push({ tag: hit.tag, short: x[0], long: x[1], kind: 0 })
            else if (x[3]) out.push({ tag: -1, short: x[0], long: x[1], kind: x[3] })
        }
        return out
    }
    // any other strip: its controls that are not on a knob or key
    var used = {}
    for (var k in e.knob) used[e.knob[k]] = 1
    for (var b in e.key) used[e.key[b]] = 1
    if (e.byObj === e.obj) used[e.byTag] = 1
    for (var n = 0; n < ps.length && out.length < 48; n++) {
        if (used[ps[n].tag] || EXT_SKIP.test(ps[n].title)) continue
        out.push({ tag: ps[n].tag, short: PluginRoles.label(ps[n].title), long: ps[n].title, kind: 0 })
    }
    return out
}

function sendExtList(activeDevice) {
    var d = [extItems.length]
    for (var i = 0; i < extItems.length; i++) {
        var it = extItems[i], sh = ascii(it.short, 14), lg = ascii(it.long, 24)
        d = d.concat([it.kind, sh.length], sh, [lg.length], lg)
    }
    midiOutput.sendMidi(activeDevice, sysex(0x30, d))
}

function sendExtValue(activeDevice, am, idx) {
    var it = extItems[idx]
    if (!it || it.tag < 0 || !found.cs) return
    var v = 0, txt = ''
    try { v = da.getParameterProcessValue(am, found.cs.obj, it.tag) } catch (e) { oops('central_panel.sendExtValue', e) }
    txt = PluginRoles.shown(da, am, found.cs.obj, it.tag)
    var w = Math.max(0, Math.min(16383, Math.round(v * 16383)))
    midiOutput.sendMidi(activeDevice, sysex(0x31, [idx, w >> 7, w & 0x7F].concat(ascii(txt, 12))))
}

// SSL's ten process orders: Filters to Input, Filters to S/C, EQ to S/C, Dynamics Pre-EQ.
// Each has a 'b' variant with the external side-chain in (20 positions).
var ROUTE = [[1, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 1], [1, 0, 0, 1], [1, 1, 0, 1],
             [1, 0, 1, 0], [1, 1, 0, 0], [1, 1, 1, 0], [0, 0, 1, 0], [0, 1, 1, 1]]
var ROUTE_TITLES = ['filters to input', 'filters to s/c', 'eq to s/c', 'dynamics pre-eq', 'external s/c']

function routeTags(am) {
    var ps = PluginRoles.params(da, am, found.cs.obj), t = {}, out = []
    for (var i = 0; i < ps.length; i++) t[lower(ps[i].title)] = ps[i].tag
    for (var j = 0; j < ROUTE_TITLES.length; j++) out.push(ROUTE_TITLES[j] in t ? t[ROUTE_TITLES[j]] : -1)
    out.routing = 'routing' in t ? t['routing'] : -1             // Harrison 32C: one Routing switch
    return out
}

// d = 0: just report. Reply 0x32 kind hi lo <text>: kind 1 = order byte, 2 = text only, 0 = nothing to route
function routing(activeDevice, am, d) {
    if (!da || !found.cs) { midiOutput.sendMidi(activeDevice, sysex(0x32, [0, 0, 0])); return }
    var tags = routeTags(am), obj = found.cs.obj
    if (tags.routing >= 0 && tags[0] < 0) {
        if (d) { lastOwnWrite = now(); PluginRoles.nudge(da, am, obj, tags.routing, d > 0 ? 0.01 : -0.01, true) }
        midiOutput.sendMidi(activeDevice, sysex(0x32, [2, 0, 0].concat(ascii(PluginRoles.shown(da, am, obj, tags.routing), 20))))
        return
    }
    if (tags[0] < 0 || tags[3] < 0) { midiOutput.sendMidi(activeDevice, sysex(0x32, [0, 0, 0])); return }
    function on(i) { try { return tags[i] >= 0 && da.getParameterProcessValue(am, obj, tags[i]) >= 0.5 ? 1 : 0 } catch (e) { return 0 } }
    var cur = [on(0), on(1), on(2), on(3)], ext = on(4), at = 0
    for (var r = 0; r < ROUTE.length; r++)
        if (ROUTE[r].join() === cur.join()) { at = r; break }
    var pos = at * 2 + ext
    if (d) {
        pos = ((pos + d) % 20 + 20) % 20
        at = Math.floor(pos / 2); ext = pos % 2
        lastOwnWrite = now()
        var want = ROUTE[at].concat([ext])
        for (var k = 0; k < 5; k++) if (tags[k] >= 0) try { da.setParameterProcessValue(am, obj, tags[k], want[k]) } catch (e2) { oops('central_panel.on', e2) }
    }
    var ob = (at + 1) | (ext ? 0x80 : 0)
    var txt = 'Order ' + (at + 1) + (ext ? 'b' : '')
    midiOutput.sendMidi(activeDevice, sysex(0x32, [1, ob >> 7, ob & 0x7F].concat(ascii(txt, 20))))
}

// 360 key: the channel strip's window; magnifier: the bus compressor's
function toggleEditor(am, e) {
    if (!e || e.slotObj === undefined) return
    try {
        var t = PluginRoles.TAG_SLOT_EDIT
        var d = e.da || da
        d.setParameterProcessValue(am, e.slotObj, t, d.getParameterProcessValue(am, e.slotObj, t) > 0.5 ? 0 : 1)
    } catch (err) { oops('central_panel.toggleEditor', err) }
}

midiInput.mOnSysex = function (activeDevice, message) {
    if (message.length < 6 || message[1] !== 0x7D || message[2] !== 0x55 || message[3] !== DEV) return
    var cmd = message[4]
    if (cmd === 0x7F) {
        midiOutput.sendMidi(activeDevice, sysex(0x7E, ascii(SCRIPT_ID, 16)))   // which build this is
        for (var i = 0; i < cacheKeys.length; i++) midiOutput.sendMidi(activeDevice, cache[cacheKeys[i]])
        midiOutput.sendMidi(activeDevice, sysex(0x46, []))
    } else if (cmd === 0x7D) {                           // diagnostics: the errors caught so far
        for (var oi = 0, or = oopsRows(); oi < or.length; oi++) midiOutput.sendMidi(activeDevice, sysex(0x7D, ascii(or[oi], 90)))
    } else if (cmd === 0x26 && message.length >= 8) {   // BUS COMP encoder: stay on this track's bus comp
        if (!message[5]) { bcLock = null; bcLog('follows the selected track') }
        else {
            var nm = ''
            for (var ci = 8; ci < message.length - 1; ci++) nm += String.fromCharCode(message[ci])
            bcLock = { name: nm, hint: ((message[6] << 7) | message[7]) - 1, here: false, tries: 0, dir: 1, lastIdx: -2 }
            bcLog('looking for ' + nm)
            if (gMapping) bcSeek(activeDevice)
        }
        if (gMapping) refresh(activeDevice, gMapping)
    } else if (cmd === 0x27) {                           // the bridge's poll while one is chosen
        if (bcLock && gMapping) bcSeek(activeDevice)
    } else if (cmd === 0x10 && message.length >= 8) {
        turn(activeDevice, message[5], message[6] - 64)
    } else if (cmd === 0x11 && message.length >= 8 && message[6] === 1) {
        press(activeDevice, message[5])
    } else if (cmd === 0x16 && message.length >= 7) {    // SHIFT + SOLO / CUT (services/solo_mute.py)
        soloMute(activeDevice, message[5], soloVar)
    } else if (cmd === 0x13 && message.length >= 7) {
        shiftHeld = message[5] === 1                     // SHIFT on the UF1 (relayed)
    } else if (cmd === 0x45 && message.length >= 7) {
        learnOn = message[5] === 1                       // learn mode, from the UF8
        pending = null
        if (gMapping) refresh(activeDevice, gMapping)
        if (learnOn) readout(activeDevice, 0x12, 'LEARN', 'touch a control')
    } else if (cmd === 0x41 || cmd === 0x43 || cmd === 0x44) {
        if (PluginRoles.learnedMessage(cmd, message.slice(5, message.length - 1)) && gMapping)
            refresh(activeDevice, gMapping)              // learned maps changed
    } else if (cmd === 0x21) {                           // EXT FUNCS: the list, please
        if (gMapping) extItems = buildExt(gMapping)
        sendExtList(activeDevice)
    } else if (cmd === 0x22 && message.length >= 9 && gMapping) {   // EXT FUNCS: move item idx
        var it = extItems[message[5]]
        if (it && it.tag >= 0 && found.cs) {
            lastOwnWrite = now()
            PluginRoles.nudge(da, gMapping, found.cs.obj, it.tag, (message[7] ? 0.002 : 0.01) * (message[6] - 64), !message[7])
        }
        sendExtValue(activeDevice, gMapping, message[5])
    } else if (cmd === 0x23 && message.length >= 7 && gMapping) {   // EXT FUNCS: value of item idx
        sendExtValue(activeDevice, gMapping, message[5])
    } else if (cmd === 0x24 && message.length >= 7 && gMapping) {   // ROUTING: step (64 = just report)
        routing(activeDevice, gMapping, message[5] - 64)
    } else if (cmd === 0x25 && message.length >= 7 && gMapping) {   // 360 / magnifier: plug-in windows
        toggleEditor(gMapping, message[5] ? found.bc : found.cs)
    } else if (cmd === 0x12 && message.length >= 7) {
        // the UF8 opened insert slot N (relayed by the bridge): follow it
        focusSlot = message[5]
        if (gMapping) refresh(activeDevice, gMapping)
    } else if (cmd === 0x28 && message.length >= 7) {
        // the app's Mixer opened (1) or closed (0) the selected track's Cubase CS
        var held = message[5] === 1
        if (held === cubeHeld) return
        cubeHeld = held
        if (gMapping) refresh(activeDevice, gMapping)
    }
}
