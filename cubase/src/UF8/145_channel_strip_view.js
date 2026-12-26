// ---- DAW Control, a soft-key bank of kind "channel strip" (the app's Soft keys; the
// starting SOFT 4): one control of every track's channel strip or bus compressor across the
// eight V-Pots, found as the UC1 finds it (SSL's own maps, the plug-in's parameter names,
// what you taught it). The keys above the strips pick the control, PAGE ◀ ▶ (sent by the
// bridge as SysEx 1B) step the pages, SHIFT + a key over a strip bypasses that strip's
// plug-in. A strip with no such plug-in keeps its own V-Pot (pan) and readout.
var CS_PAGES = [
    { name: 'Filters & HF', kind: 'cs', knobs: [1, 0, 2, 3] },
    { name: 'Mids', kind: 'cs', knobs: [4, 5, 6, 7, 8, 9] },
    { name: 'LF & levels', kind: 'cs', knobs: [11, 10, 12, 22] },
    { name: 'Dynamics', kind: 'cs', knobs: [28, 29, 27, 25, 26, 23, 24] },
    { name: 'Bus comp', kind: 'bc', knobs: [18, 14, 16, 17] },
    { name: 'Bus comp 2', kind: 'bc', knobs: [19, 20, 15] }
]
var csView = null                    // { page, pick } while the bank is on (DAW Control)
var csPage = 0, csPick = 0           // kept when you leave and come back
var csMap = []                       // strip -> { title, cs, bc }: each { obj, slotObj, name, knob: {k: tag}, invert }

function csEntry(d, am, ins) {
    var params = PluginRoles.params(d, am, ins.obj), c = exactMap(ins.name, params), e
    if (c) e = { kind: c.kind, knob: c.knob, invert: c.invert }
    else {
        var r = PluginRoles.classify(ins.name, params), knob = {}
        if (r.knob) for (var k in r.knob) knob[k] = r.knob[k].tag
        e = { kind: r.kind, knob: knob, invert: r.invert || {} }
    }
    var L = PluginRoles.learnedFor(ins.cid, 'uc1'), any = false
    for (var lk in L) {
        if (lk === 'kind' || lk.charAt(0) === 'b') continue
        e.knob[lk] = L[lk].tag; delete e.invert[lk]; any = true
        if (!L.kind && isBcKnob(parseInt(lk, 10))) e.kind = 'bc'
        else if (!L.kind && e.kind !== 'bc') e.kind = 'cs'
    }
    if (L.kind) e.kind = L.kind.title                  // set in the app: cs, bc or none
    e.obj = ins.obj; e.slotObj = ins.slotObj; e.name = ins.name
    return e
}
function csFind(i) {
    var out = { title: chTitle[i], cs: null, bc: null }, d = chTitle[i] ? stripAccess(i) : null, am = gMapping
    if (!d || !am) return out
    var list = []
    try { list = PluginRoles.inserts(d, am) } catch (e) { return out }
    for (var n = 0; n < list.length; n++) {
        var e = null
        try { e = csEntry(d, am, list[n]) } catch (e2) { continue }
        if ((e.kind === 'cs' || e.kind === 'bc') && !out[e.kind]) out[e.kind] = e
    }
    return out
}
function csRefresh(all) {
    for (var i = 0; i < 8; i++)
        if (all || !csMap[i] || csMap[i].title !== chTitle[i]) csMap[i] = csFind(i)
}
function csKnob() { var p = CS_PAGES[csPage]; return p.knobs[csPick] }
// strip i's plug-in and the tag of the control picked, or null
function csWhich(i) {
    var m = csMap[i], p = CS_PAGES[csPage]
    var e = m && m.title === chTitle[i] ? m[p.kind] : null, k = csKnob()
    return e && e.knob[k] !== undefined ? { e: e, tag: e.knob[k], invert: !!e.invert[k] } : null
}

function csOpen(activeDevice) {
    if (!gMapping) return
    if (fxView) closeFx(activeDevice)
    csView = { on: true }
    csRefresh(true)
    csPaint(activeDevice)
}
function csClose(activeDevice) {
    if (!csView) return
    csView = null
    for (var i = 0; i < 8; i++) {                          // the mixer's readouts back
        midiOutput.sendMidi(activeDevice, cache['low' + i] || sysex(0x03, i, []))
        if (cache['ring' + i]) midiOutput.sendMidi(activeDevice, cache['ring' + i])
        midiOutput.sendMidi(activeDevice, sysex(0x24, i, []))
        paintTopSoft(activeDevice, i)
    }
    panRoute(activeDevice, true)
}
function csPaintKey(activeDevice, i) {
    var p = CS_PAGES[csPage], k = p.knobs[i]
    midiOutput.sendMidi(activeDevice, sysex(0x24, i, ascii(k === undefined ? '' : KNOB_LABELS[k], 12)))
    midiOutput.sendMidi(activeDevice, sysex(0x07, 0x18 + i, k === undefined ? [0] : i === csPick ? [2].concat(WHITE) : [1].concat(WHITE)))
}
function csPaintStrip(activeDevice, i) {
    var x = csWhich(i)
    if (!x) {                                               // no such plug-in: the strip's own
        midiOutput.sendMidi(activeDevice, cache['low' + i] || sysex(0x03, i, []))
        if (cache['ring' + i]) midiOutput.sendMidi(activeDevice, cache['ring' + i])
        return
    }
    var d = stripDa[i], am = gMapping, v = 0
    var val = String(PluginRoles.shown(d, am, x.e.obj, x.tag) || '').substring(0, 8)
    midiOutput.sendMidi(activeDevice, sysex(0x03, i, ascii(lineOf(KNOB_LABELS[csKnob()], val), 19)))
    try { v = d.getParameterProcessValue(am, x.e.obj, x.tag) } catch (e) { oops('channel_strip_view.csPaintStrip', e) }
    midiOutput.sendMidi(activeDevice, sysex(0x06, i, [Math.round((x.invert ? 1 - v : v) * 127)]))
}
function csPaint(activeDevice) {
    if (!csView) return
    for (var i = 0; i < 8; i++) { csPaintKey(activeDevice, i); csPaintStrip(activeDevice, i) }
    panRoute(activeDevice, false)
}
function csTurn(activeDevice, i, d) {
    var x = csWhich(i)
    if (!x) return
    lastOwnWrite = new Date().getTime()
    if (x.invert) d = -d
    try { PluginRoles.nudge(stripDa[i], gMapping, x.e.obj, x.tag, 0.01 * d, true) } catch (e) { oops('channel_strip_view.csTurn', e) }
    csPaintStrip(activeDevice, i)
}
// a key above the strips: the control; SHIFT: strip i's plug-in on / off
function csKeyPress(activeDevice, i) {
    if (shiftHeld) {
        var e = csMap[i] && csMap[i][CS_PAGES[csPage].kind], d = stripDa[i]
        if (!e || !d) return
        try {
            var b = d.getParameterProcessValue(gMapping, e.slotObj, PluginRoles.TAG_SLOT_BYPASS)
            d.setParameterProcessValue(gMapping, e.slotObj, PluginRoles.TAG_SLOT_BYPASS, b > 0.5 ? 0 : 1)
        } catch (e2) { oops('channel_strip_view.csKeyPress', e2) }
        return
    }
    if (CS_PAGES[csPage].knobs[i] === undefined) return
    csPick = i
    csPaint(activeDevice)
}
function csStepPage(activeDevice, d) {
    csPage = (csPage + d + CS_PAGES.length) % CS_PAGES.length
    csPick = 0
    csPaint(activeDevice)
}
// the bridge's poll: tracks moved onto the strips, or the values moved with the mouse
function csPoll(activeDevice) {
    if (!csView) return
    var moved = false
    for (var i = 0; i < 8; i++) if (!csMap[i] || csMap[i].title !== chTitle[i]) moved = true
    if (moved || panPolls % 9 === 0) { csRefresh(moved ? false : true); panRoute(activeDevice, false) }
    for (var j = 0; j < 8; j++) csPaintStrip(activeDevice, j)
}
