// ---- the app's Mixer view (bridge services/mixer.py)
// Every strip's volume, pan and sends 1-8 go to the bridge whatever the UF8 shows (0x50).
// While the Mixer page is open (0x1C 1) the bridge's poll also brings, per strip, its inserts
// (0x51: slot~kind~on~mapped~name~class ID) and the controls of the insert the app shows there (0x52): the UC1's knob numbers,
// found as the channel-strip bank finds them (csEntry: SSL's own maps, the parameter names,
// what you taught), plus the switches SSL's maps name and the EQ for the graph (0x54), and
// whether PLUGIN mode is on (0x55: the app shows plug-in controls then, else the sends).
// From the app: 0x1D pick / bypass a slot, 0x1E turn a control, 0x1F set volume, pan or a send.
var MIX_SENDS = 8
var MIX_SWITCH = 2 + MIX_SENDS                   // fields 10-12: mute (CUT), solo, select, set from the app
var mixOn = false
var mixPick = [-1, -1, -1, -1, -1, -1, -1, -1]  // slot the app shows per strip; -1: the first mapped; 0: Cubase Channel
var mixShown = []                                // strip -> the insert shown: { slot, name, obj, e, keys }
var mixVars = []                                 // strip -> [volume, pan, sends 1-8] variables
var mixKinds = {}                                // 'strip:obj' -> { name, kind }

function mixWire(i) {
    var ch = strips[i].ch, vars = []
    var hv = [ch.mValue.mVolume, ch.mValue.mPan]
    for (var sn = 0; sn < MIX_SENDS; sn++) hv.push(ch.mSends.getByIndex(sn).mLevel)
    hv.push(ch.mValue.mMute, ch.mValue.mSolo, ch.mValue.mSelected)
    for (var f = 0; f < hv.length; f++) (function (f) {
        var v = surface.makeCustomValueVariable('mix' + f + '_' + i), st = { v: 0, t: '' }
        page.makeValueBinding(v, hv[f])
        v.mOnProcessValueChange = function (activeDevice, x) { st.v = x; mixValue(activeDevice, i, f, st) }
        v.mOnDisplayValueChange = function (activeDevice, x) { st.t = String(x); mixValue(activeDevice, i, f, st) }
        vars.push(v)
    })(f)
    mixVars[i] = vars
}
for (var mj = 0; mj < 8; mj++) mixWire(mj)

function mixValue(activeDevice, i, f, st) {
    if (f >= MIX_SWITCH) return                    // the lamps come from the UF8's keys
    var n = Math.max(0, Math.min(16383, Math.round(st.v * 16383)))
    send(activeDevice, 'mx' + f + '_' + i, sysex(0x50, i, [f, n >> 7, n & 0x7F].concat(ascii(st.t, 12))))
}
function mixClean(s) { return String(s || '').replace(/[|~]/g, '/') }

// the slot colours' kinds (as slotKind, for any strip)
function mixKind(i, d, am, ins, e) {
    var key = i + ':' + ins.obj, c = mixKinds[key]
    if (c && c.name === ins.name) return c.kind
    var kind = 'other'
    try {
        if (e && e.kind === 'cs') {
            kind = 'eq'
            for (var k in e.knob) if (/^(23|25|26|27|28|29)$/.test(k)) kind = 'strip'
        } else if (e && e.kind === 'bc') kind = 'comp'
        else {
            var params = PluginRoles.params(d, am, ins.obj), rate = false, depth = false
            for (var p = 0; p < params.length; p++) {
                if (/rate|speed/i.test(params[p].title)) rate = true
                if (/depth|intensity/i.test(params[p].title)) depth = true
            }
            if (/verb|delay|echo/i.test(ins.name) || MODULATION.test(ins.name) || (rate && depth)) kind = 'fx'
        }
    } catch (x) { }
    mixKinds[key] = { name: ins.name, kind: kind }
    return kind
}

// an insert picked on the UF8 (slot keys, its window opened in Cubase): the Mixer page shows
// that one on the track's strip, as if picked there
function mixFollow(activeDevice, ins) {
    var am = gMapping, byName = -1
    for (var i = 0; i < 8; i++) {
        if (byName < 0 && selName && chTitle[i] === selName) byName = i
        var d = chTitle[i] ? stripAccess(i) : null, list = []
        if (!d || !am) continue
        try { list = PluginRoles.inserts(d, am) } catch (x) { continue }
        for (var n = 0; n < list.length; n++) if (list[n].slotObj === ins.slotObj) {
            if (mixPick[i] !== ins.slot) {
                mixPick[i] = ins.slot
                if (mixOn) mixStrip(activeDevice, i)
            }
            return
        }
    }
    if (byName >= 0 && mixPick[byName] !== ins.slot) {   // not found by object: the selected track's strip
        mixPick[byName] = ins.slot
        if (mixOn) mixStrip(activeDevice, byName)
    }
}

function mixStrip(activeDevice, i) {
    var d = chTitle[i] ? stripAccess(i) : null, am = gMapping, list = [], rows = []
    if (d && am) try { list = PluginRoles.inserts(d, am) } catch (x) { list = [] }
    var shown = null, first = null, cubeIt = null
    if (cubeHas(i)) {                                     // slot 0: Cubase's own pre-filter and EQ
        cubeIt = { slot: 0, name: 'Cubase Channel', cubase: true, kind: 'cubase' }
        rows.push('0~cubase~' + (cubeOn(i) ? 1 : 0) + '~1~Cubase Channel~~' + (editWin[i] ? 1 : 0))
        if (mixPick[i] === 0) shown = cubeIt
    }
    for (var n = 0; n < list.length; n++) {
        var ins = list[n], e = null, on = true
        try { e = csEntry(d, am, ins) } catch (x) { e = null }
        try { on = d.getParameterProcessValue(am, ins.slotObj, PluginRoles.TAG_SLOT_BYPASS) < 0.5 } catch (x) { }
        var kind = mixKind(i, d, am, ins, e), any = false
        if (e) for (var k in e.knob) { any = true; break }
        var win = false
        try { win = d.getParameterProcessValue(am, ins.slotObj, PluginRoles.TAG_SLOT_EDIT) > 0.5 } catch (x) { }
        rows.push(ins.slot + '~' + kind + '~' + (on ? 1 : 0) + '~' + (any ? 1 : 0) + '~' + mixClean(ins.name) + '~' + (ins.cid || '') + '~' + (win ? 1 : 0))
        var it = { slot: ins.slot, name: ins.name, obj: ins.obj, slotObj: ins.slotObj, e: e, kind: kind }
        if (mixPick[i] === ins.slot) shown = it
        if (!first && any) first = it
    }
    if (!shown) shown = first || (list.length ? { slot: list[0].slot, name: list[0].name, obj: list[0].obj, e: null, kind: 'other' } : cubeIt)
    mixShown[i] = shown
    send(activeDevice, 'mi' + i, sysex(0x51, i, ascii(rows.join('|'), 400)))
    mixControls(activeDevice, i)
}

// the page's window button / double-click: that insert's plug-in window (slot 0: the track's
// Channel Settings), opened or closed as its "e" in Cubase would; opening one closes the one this
// page opened before, so windows don't pile up
var mixWin = null
function mixWindow(activeDevice, i, slot) {
    var am = gMapping
    if (slot === 0) {
        var open = !!editWin[i]
        if (!open) mixWinClose(activeDevice)
        try { strips[i].editWinVar.setProcessValue(activeDevice, open ? 0 : 1) } catch (x) { }
        mixWin = open ? null : { i: i, slot: 0 }
        return
    }
    var d = stripAccess(i), list = []
    if (!d || !am) return
    try { list = PluginRoles.inserts(d, am) } catch (x) { return }
    for (var n = 0; n < list.length; n++) if (list[n].slot === slot) try {
        var on = d.getParameterProcessValue(am, list[n].slotObj, PluginRoles.TAG_SLOT_EDIT) > 0.5
        if (!on) mixWinClose(activeDevice)
        d.setParameterProcessValue(am, list[n].slotObj, PluginRoles.TAG_SLOT_EDIT, on ? 0 : 1)
        mixWin = on ? null : { i: i, slot: slot, d: d, obj: list[n].slotObj }
    } catch (x) { }
}
function mixWinClose(activeDevice) {
    var w = mixWin
    mixWin = null
    if (!w) return
    try {
        if (w.slot === 0) { if (editWin[w.i]) strips[w.i].editWinVar.setProcessValue(activeDevice, 0) }
        else w.d.setParameterProcessValue(gMapping, w.obj, PluginRoles.TAG_SLOT_EDIT, 0)
    } catch (x) { }
}

// a plug-in parameter changed (any strip's direct access): its strip's controls at once, not at
// the next poll, so the app's knobs follow a hardware control smoothly (at most ~30 times a second)
var mixLastCtl = []
function mixParamChanged(activeDevice, activeMapping, objectID) {
    if (!mixOn) return
    var now = new Date().getTime()
    for (var i = 0; i < 8; i++) {
        var x = mixShown[i]
        if (!x || x.obj !== objectID || now - (mixLastCtl[i] || 0) < 33) continue
        mixLastCtl[i] = now
        mixControls(activeDevice, i)
    }
}

// the shown insert's controls: knob~value(0-1000)~display~parameter name, and bK~on for switches
function mixControls(activeDevice, i) {
    var x = mixShown[i], d = stripDa[i], am = gMapping, items = []
    if (x && x.cubase) {
        send(activeDevice, 'mc' + i, sysex(0x52, i, [0].concat(ascii(cubeItems(i).join('|'), 600))))
        send(activeDevice, 'me' + i, sysex(0x54, i, PluginRoles.eqBytes(cubeModel(i))))
        for (var cs = 0; cs < MIX_SENDS; cs++)
            send(activeDevice, 'md' + cs + '_' + i, sysex(0x53, i, [cs].concat(ascii((sendDest[cs] || [])[i] || '', 24))))
        return
    }
    if (x && x.e && d && am) {
        for (var k in x.e.knob) {
            var tag = x.e.knob[k], v = 0, t = '', title = ''
            try { v = d.getParameterProcessValue(am, x.obj, tag) } catch (er) { }
            if (x.e.invert[k]) v = 1 - v
            try { t = String(PluginRoles.shown(d, am, x.obj, tag)).substring(0, 10) } catch (er) { }
            try { title = String(d.getParameterTitle(am, x.obj, tag, 16)) } catch (er) { }
            items.push(k + '~' + Math.round(v * 1000) + '~' + mixClean(t) + '~' + mixClean(title))
        }
        if (x.keys === undefined) {
            x.keys = {}
            try { var c = exactMap(x.name, PluginRoles.params(d, am, x.obj)); if (c) x.keys = c.key } catch (er) { }
        }
        for (var b in x.keys) {
            var on = 0
            try { on = d.getParameterProcessValue(am, x.obj, x.keys[b]) > 0.5 ? 1 : 0 } catch (er) { }
            items.push('b' + b + '~' + on)
        }
    }
    send(activeDevice, 'mc' + i, sysex(0x52, i, [x ? x.slot : 0].concat(ascii(items.join('|'), 600))))
    var model = null
    if (x && d && am && (x.kind === 'eq' || x.kind === 'strip'))
        try { model = PluginRoles.eqModelFor(x.name, PluginRoles.cid(d, am, x.obj), PluginRoles.params(d, am, x.obj),
                                             function (q) { return PluginRoles.shown(d, am, x.obj, q.tag) }) } catch (er) { model = null }
    send(activeDevice, 'me' + i, sysex(0x54, i, PluginRoles.eqBytes(model)))
    for (var sn = 0; sn < MIX_SENDS; sn++)
        send(activeDevice, 'md' + sn + '_' + i, sysex(0x53, i, [sn].concat(ascii((sendDest[sn] || [])[i] || '', 24))))
}

// the page (re)opened, or this script was reloaded under a running bridge: everything again,
// even what reads as before (the values as last sent; inserts, controls, EQ, sends re-read)
function mixFresh(activeDevice) {
    var ks = cacheKeys.slice()
    for (var k = 0; k < ks.length; k++) {
        if (/^mx\d/.test(ks[k]) && cache[ks[k]]) midiOutput.sendMidi(activeDevice, cache[ks[k]])
        else if (/^(mi|mc|me|md)\d|^mxmode$/.test(ks[k])) forget(ks[k])
    }
    mixKinds = {}
}
function mixMode(activeDevice) {
    if (mixOn) send(activeDevice, 'mxmode', sysex(0x55, 0, [pluginMode ? 1 : 0]))
}
function mixPoll(activeDevice) {
    if (!mixOn || !gMapping) return
    mixMode(activeDevice)
    for (var i = 0; i < 8; i++) mixStrip(activeDevice, i)
}

function mixMessage(activeDevice, cmd, message) {
    var i = message[5], a = message[6], b = message[7]
    if (cmd === 0x1C) {                                   // <on> [<fresh>]: the bridge resends it every few seconds
        var was = mixOn
        mixOn = a === 1
        if (mixOn && (!was || b === 1)) mixFresh(activeDevice)
        if (mixOn) mixPoll(activeDevice)
        return
    }
    if (!(i < 8)) return
    if (cmd === 0x1D) {                                   // <slot> <0 show, 1 bypass on / off, 2 window open / close>
        if (b === 2) { mixWindow(activeDevice, i, a); mixStrip(activeDevice, i); return }
        if (b === 1 && a === 0) cubeBypass(activeDevice, i)
        else if (b === 1) {
            var d = stripAccess(i), list = []
            try { list = PluginRoles.inserts(d, gMapping) } catch (x) { }
            for (var n = 0; n < list.length; n++) if (list[n].slot === a) try {
                var v = d.getParameterProcessValue(gMapping, list[n].slotObj, PluginRoles.TAG_SLOT_BYPASS)
                d.setParameterProcessValue(gMapping, list[n].slotObj, PluginRoles.TAG_SLOT_BYPASS, v > 0.5 ? 0 : 1)
            } catch (x) { }
        } else mixPick[i] = a
        mixStrip(activeDevice, i)
    } else if (cmd === 0x1E) {                            // <knob, or 64 + key> <turn, 64 = none>
        var x = mixShown[i], dd = stripDa[i]
        if (x && x.cubase) { cubeTurn(activeDevice, i, a, b); return }
        if (!x || !x.e || !dd) return
        lastOwnWrite = new Date().getTime()
        try {
            if (a >= 64) {
                var tg = x.keys && x.keys[a - 64]
                if (tg !== undefined) dd.setParameterProcessValue(gMapping, x.obj, tg, dd.getParameterProcessValue(gMapping, x.obj, tg) > 0.5 ? 0 : 1)
            } else if (x.e.knob[a] !== undefined) {
                var step = (b - 64) * 0.005
                PluginRoles.nudge(dd, gMapping, x.obj, x.e.knob[a], x.e.invert[a] ? -step : step, true)
            }
        } catch (er) { }
        mixControls(activeDevice, i)
    } else if (cmd === 0x1F && message.length >= 10 && a < MIX_SWITCH + 3) {   // <field> <hi> <lo>
        mixVars[i][a].setProcessValue(activeDevice, ((message[7] << 7) | message[8]) / 16383)
    }
}
