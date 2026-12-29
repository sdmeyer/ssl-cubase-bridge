// ------------------------------------------------------------ plug-in mode
// Insert slots through direct access on the selected track. Each slot has
// Edit (window open), Bypass and Effect Type parameters; see PluginRoles.

var KEY_PLUGIN = 0x50, KEY_AUTO_OFF = 0x58
var openSlot = null                  // { slotObj, obj, slot }: the window we opened

function bridgeMsg(activeDevice, cmd, data) { midiOutput.sendMidi(activeDevice, sysex(cmd, 0, data)) }

function slotList() {
    if (!ensureDirectAccess() || !gMapping) return []
    try { return PluginRoles.inserts(da, gMapping) } catch (e) { return [] }
}

// Slot key colours by plug-in type. The bridge puts yours in their place (surface_config.py); another
// kind's white is a hair off the other keys' white, so that it can be told from them.
var SLOT_COLOURS = {          // light shades
    strip: [31, 100, 107],    // channel strip: turquoise (it is EQ + compressor)
    eq: [121, 110, 29],       // EQ: yellow
    comp: [60, 127, 70],      // compressor: light green
    fx: [127, 62, 94],        // reverb, delay, modulation: pink
    other: [126, 126, 126]
}
// PLUGIN and CHANNEL when on: the dim green READ shows when it is off
function onOffLamp(on) { return on ? [1, 0, 127, 0] : [1] }
var MODULATION = /chorus|flang|phas|trem|vibrato|rotary|ensemble|dimension|leslie|doubler|spacemod|ubermod|wobble|modulat/i
var slotKinds = {}            // obj id -> { name, kind }

function slotKind(ins) {
    var c = slotKinds[ins.obj]
    if (c && c.name === ins.name) return c.kind
    var kind = 'other'
    try {
        var params = PluginRoles.params(da, gMapping, ins.obj)
        var r = PluginRoles.classify(ins.name, params)
        if (r.kind === 'cs') {
            kind = 'eq'
            for (var k in r.knob) if (/^(23|25|26|27|28|29)$/.test(k)) kind = 'strip'   // also has dynamics
        } else if (r.kind === 'bc') kind = 'comp'
        else if (r.kind === 'reverb' || r.kind === 'delay') kind = 'fx'
        else {
            var rate = false, depth = false
            for (var i = 0; i < params.length; i++) {
                if (/rate|speed/i.test(params[i].title)) rate = true
                if (/depth|intensity/i.test(params[i].title)) depth = true
            }
            if (MODULATION.test(ins.name) || (rate && depth)) kind = 'fx'
        }
    } catch (e) { oops('plugin_mode.slotKind', e) }
    slotKinds[ins.obj] = { name: ins.name, kind: kind }
    return kind
}

// lit = active, dim = bypassed, dark = empty; in the plug-in's type colour
function paintSlots(activeDevice) {
    var list = slotList(), state = [0, 0, 0, 0, 0, 0, 0, 0], colour = []
    for (var i = 0; i < list.length; i++) {
        var at = list[i].slot - 1 - keyBank()
        if (at < 0 || at > 7) continue
        var off = false
        try { off = da.getParameterProcessValue(gMapping, list[i].slotObj, PluginRoles.TAG_SLOT_BYPASS) > 0.5 } catch (e) { oops('plugin_mode.paintSlots', e) }
        try { off = off || da.getParameterProcessValue(gMapping, list[i].slotObj, 4098) < 0.5 } catch (e) { oops('plugin_mode.paintSlots.2', e) }   // deactivated
        state[at] = off ? 1 : 2
        colour[at] = SLOT_COLOURS[slotKind(list[i])]
    }
    for (var n = 0; n < 8; n++) {
        var id = keyIds['Send ' + (n + 1)]
        send(activeDevice, 'g' + id, sysex(0x07, id, [state[n]].concat(colour[n] || [127, 127, 127])))
    }
}

function setPluginMode(activeDevice, on) {
    pluginMode = on
    send(activeDevice, 'g' + KEY_PLUGIN, sysex(0x07, KEY_PLUGIN, onOffLamp(on)))
    if (on) paintSlots(activeDevice)
    else { closeFx(activeDevice); lightModeKeys(activeDevice, vpotMode) }
    if (typeof mixMode === 'function') mixMode(activeDevice)
}
onKey[KEY_PLUGIN] = function (activeDevice) {
    if (shiftHeld && !layer2) { pluginOnUf8(activeDevice); return }
    setPluginMode(activeDevice, !pluginMode)
}
// SHIFT + PLUGIN: the selected track's channel strip (else its compressor) on the V-Pots, in
// pages, without opening its window; again: off
function pluginOnUf8(activeDevice) {
    if (fxView && fxView.pages) { closeFx(activeDevice); return }
    var list = slotList(), best = null
    for (var i = 0; i < list.length; i++) {
        var pages = uc1Pages(list[i])
        if (!pages) continue
        var e = null
        try { e = csEntry(da, gMapping, list[i]) } catch (x) { oops('plugin_mode.pluginOnUf8', x) }
        if (!best || (e && e.kind === 'cs' && best.kind !== 'cs')) best = { ins: list[i], pages: pages, kind: e ? e.kind : '' }
        if (best.kind === 'cs') break
    }
    if (best) openPaged(activeDevice, best.ins, best.pages)
}

function setParam(obj, tag, v) {
    try { da.setParameterProcessValue(gMapping, obj, tag, v); return true } catch (e) { return false }
}
function getParam(obj, tag) {
    try { return da.getParameterProcessValue(gMapping, obj, tag) } catch (e) { return 0 }
}

function slotPressed(activeDevice, n) {
    var list = slotList(), ins = null
    for (var i = 0; i < list.length; i++) if (list[i].slot === n) ins = list[i]
    if (!ins) return                                       // empty slot
    var am = gMapping
    if (shiftHeld) {                                       // SHIFT + slot: bypass on / off
        setParam(ins.slotObj, PluginRoles.TAG_SLOT_BYPASS, getParam(ins.slotObj, PluginRoles.TAG_SLOT_BYPASS) > 0.5 ? 0 : 1)
        paintSlots(activeDevice)
        return
    }
    var isOpen = getParam(ins.slotObj, PluginRoles.TAG_SLOT_EDIT) > 0.5
    if (isOpen) {                                          // open already: close it
        if (openSlot && openSlot.slotObj === ins.slotObj) openSlot = null
        setParam(ins.slotObj, PluginRoles.TAG_SLOT_EDIT, 0)
        if (fxView && fxView.obj === ins.obj) closeFx(activeDevice)
        updateColours(activeDevice)
        return
    }
    focusInsert(activeDevice, ins)
}

// Make `ins` the one open plug-in window: close the one before, open this
// one, point the UC1 or the V-Pots at it.
function focusInsert(activeDevice, ins) {
    var prev = openSlot
    openSlot = { slotObj: ins.slotObj, obj: ins.obj, slot: ins.slot }
    mixFollow(activeDevice, ins)                           // the app's Mixer shows it on its strip too
    seenIns = null
    if (prev && prev.slotObj !== ins.slotObj)              // one plug-in window at a time
        setParam(prev.slotObj, PluginRoles.TAG_SLOT_EDIT, 0)
    setParam(ins.slotObj, PluginRoles.TAG_SLOT_EDIT, 1)
    showInsert(activeDevice, ins)
}

// `ins` on the UC1 or the V-Pots, whichever its kind belongs on. uc1Only: not on the V-Pots
function showInsert(activeDevice, ins, uc1Only) {
    var am = gMapping
    var r = { kind: null }, pages = null
    try { r = PluginRoles.classify(ins.name, PluginRoles.params(da, am, ins.obj)) } catch (e) { oops('plugin_mode.focusInsert.2', e) }
    if (r.kind === 'cs' || r.kind === 'bc')
        bridgeMsg(activeDevice, 0x31, [ins.slot])         // the UC1 follows EQs, compressors and strips
    if (uc1Only) return
    if (layer2) {
        // LAYER 2 keeps the instrument on the V-Pots
    } else if ((r.kind === 'cs' || r.kind === 'bc') && (pages = uc1Pages(ins))) {
        openPaged(activeDevice, ins, pages)                // its UC1 map on the V-Pots, in pages
    } else if (r.kind === 'cs' && r.strip) {
        closeFx(activeDevice)                              // channel strips: UC1 only
    } else if (r.pots) {
        openFx(activeDevice, ins, r.pots)                  // EQs and compressors also on the V-Pots
    } else closeFx(activeDevice)
    updateColours(activeDevice)
}

