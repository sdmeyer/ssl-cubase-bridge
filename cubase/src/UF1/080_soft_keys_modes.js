// ---- soft keys 1-4 above the screen: the MODE picked on the bridge (hold MODE)
// EQ mode: one key for each EQ insert on the selected track (first four), its
// name below the key, lit while the insert is active. Press: its window;
// SHIFT + press: active / bypassed. The graph shows the EQ last pressed.
var eqMode = true                    // bridge SysEx 15: 1 = EQ mode
var eqKeys = [null, null, null, null]   // per key: { slotObj, slot, name, active } or null
var eqPage = 0                       // 0: keys = insert slots 1-4, 1: slots 5-8 (the 5-8 key)
var eqBase = -2                      // the track the page was chosen for
var EQ_DIM_WHITE = [127, 127, 127], EQ_GREEN = [0, 127, 0]
var eqPick = null                    // { base, slotObj }: the EQ last pressed, on the graph
var editorOpen = false, instOpen = false
var editorVar = surface.makeCustomValueVariable('selEditorOpen')
var instOpenVar = surface.makeCustomValueVariable('selInstOpen')
try { page.makeValueBinding(editorVar, sel.mValue.mEditorOpen) } catch (e) { oops('soft_keys_modes.load', e) }
try { page.makeValueBinding(instOpenVar, sel.mValue.mInstrumentOpen) } catch (e) { oops('soft_keys_modes.load.2', e) }
editorVar.mOnProcessValueChange = function (activeDevice, v) { editorOpen = v > 0.5; paintSoftKeys(activeDevice) }
instOpenVar.mOnProcessValueChange = function (activeDevice, v) { instOpen = v > 0.5; paintSoftKeys(activeDevice) }
// the EQ the graph, the UC1 and the windows are on: the one last pressed,
// else the one the graph picked by itself
// Cubase doesn't always report an insert's bypass / on switch to the script, so
// the bridge's poll re-reads the four keys' slots and redraws when one changed
function eqKeysStale() {
    if (!eqMode || masterMode || !da || !gMapping) return false
    for (var i = 0; i < 4; i++) {
        var k = eqKeys[i]
        if (!k) continue
        var byp = '', on = ''
        try { byp = String(da.getParameterDisplayValue(gMapping, k.slotObj, PluginRoles.TAG_SLOT_BYPASS)) } catch (e) { return true }
        try { on = String(da.getParameterDisplayValue(gMapping, k.slotObj, 4098)) } catch (e) { oops('soft_keys_modes.eqKeysStale', e) }
        if (!(/^on$/i.test(byp) || /^off$/i.test(on)) !== k.active) return true
    }
    return false
}
function eqSelected() {
    if (eqPick) return eqPick.slotObj
    return eqSrc && !eqSrc.channel ? eqSrc.slotObj : null
}
onPress['5-8'] = function (activeDevice) {
    if (!eqMode || masterMode) return
    eqPage = eqPage ? 0 : 1
    eqCheck(activeDevice)
}
function eqLabel(name) {
    var t = String(name || ''), was
    do {                                           // "UADx Pultec EQP-1A EQ" -> "Pultec EQP-1A"
        was = t
        t = t.replace(/^(UADx?|bx_console|bx|Pulsar|VM|SSL|Native|Waves|Slate|Brainworx|Plugin Alliance|Harrison|Eiosis|elysia|_)[\s_]*/i, '')
    } while (t !== was)
    t = t.replace(/\s*\((stereo|mono)\)$/i, '')
    var u = t.replace(/\s+(EQ|Channel Strip|Channel)$/i, '')
    if (u.length > 3) t = u                         // "Inf EQ" keeps its EQ
    t = t.replace(/Channel Strip/i, 'Ch Strip')
    while (t.length > 13 && t.indexOf(' ') > 0) t = t.substr(t.indexOf(' ') + 1)   // "Focusrite Red 2" -> "Red 2"
    return (t || String(name || '')).substr(0, 13)
}
for (var sk = 0; sk < 4; sk++) (function (i) {
    onPress['Soft ' + (i + 1)] = function (activeDevice) {
        if (!eqMode || masterMode || !ensureDirectAccess() || !gMapping) return
        var k = eqKeys[i]
        if (!k) return
        var base = -1
        try { base = da.getBaseObjectID(gMapping) } catch (e) { oops('soft_keys_modes.eqLabel', e) }
        eqPick = { base: base, slotObj: k.slotObj }
        midiOutput.sendMidi(activeDevice, sysex(0x16, [k.slot & 0x7F]))   // the UC1 follows this EQ too
        if (shiftHeld) {                           // SHIFT: active / bypassed
            try { da.setParameterProcessValue(gMapping, k.slotObj, PluginRoles.TAG_SLOT_BYPASS, k.active ? 1 : 0) } catch (e) { oops('soft_keys_modes.eqLabel.2', e) }
        } else {                                   // its window
            var open = ''
            try { open = String(da.getParameterDisplayValue(gMapping, k.slotObj, PluginRoles.TAG_SLOT_EDIT)) } catch (e) { oops('soft_keys_modes.eqLabel.3', e) }
            try { da.setParameterProcessValue(gMapping, k.slotObj, PluginRoles.TAG_SLOT_EDIT, /^on$/i.test(open) ? 0 : 1) } catch (e) { oops('soft_keys_modes.eqLabel.4', e) }
        }
        eqCheck(activeDevice)
    }
})(sk)
onPress['Channel Soft'] = function (activeDevice) {   // as the selected track's top soft key on the UF8
    if (masterMode) return
    if (shiftHeld) editorVar.setProcessValue(activeDevice, editorOpen ? 0 : 1)
    else instOpenVar.setProcessValue(activeDevice, instOpen ? 0 : 1)
}
function paintSoftKeys(activeDevice) {
    for (var i = 0; i < 4; i++) {
        var k = eqMode && !masterMode ? eqKeys[i] : null
        send(activeDevice, 'skl' + i, sysex(0x0F, [i].concat(ascii(k ? eqLabel(k.name) : '', 13))))
        // no EQ: dark; bypassed: dim white; active: dim green; active + selected: bright green
        if (!k) lamp(activeDevice, 'Soft ' + (i + 1), 0)
        else if (!k.active) lamp(activeDevice, 'Soft ' + (i + 1), 1, EQ_DIM_WHITE)
        else lamp(activeDevice, 'Soft ' + (i + 1), k.slotObj === eqSelected() ? 2 : 1, EQ_GREEN)
    }
    lamp(activeDevice, '5-8', eqMode && !masterMode ? (eqPage ? 2 : 1) : 0)
    var c = shown.sel.col || [127, 127, 127, 1], rgb = c.slice(0, 3)
    if (rgb[0] + rgb[1] + rgb[2] < 20) rgb = [127, 127, 127]     // a black track still shows
    // no label above the channel display (the UF1's init leaves SSL's "BYPASS" there):
    // the colour bar names the channel type
    send(activeDevice, 'chsoft', sysex(0x1B, []))
    lamp(activeDevice, 'Channel Soft', masterMode || c[3] === 0 ? 0 : (instOpen || editorOpen) ? 2 : 1, rgb)
}
function eqCheck(activeDevice) {
    if (!ensureDirectAccess() || !gMapping) return
    eqPending = false
    eqSrc = eqFind()
    eqSend(activeDevice)
}

var synthOn = false, synthObj = -1, synthName = '', synthFour = [], synthBase = -1, pendingSynth = false
var synthCache = {}
function synthCheck(activeDevice) {
    if (!ensureDirectAccess() || !gMapping) return
    var base = -1
    try { base = da.getBaseObjectID(gMapping) } catch (e) { oops('soft_keys_modes.synthCheck', e) }
    if (base === synthBase) { pendingSynth = true; return }     // Cubase hasn't switched yet
    pendingSynth = false
    synthBase = base
    eqCheck(activeDevice)
    var inst = null, four = null
    try { inst = PluginRoles.instrument(da, gMapping) } catch (e) { oops('soft_keys_modes.synthCheck.2', e) }
    if (inst) {
        var key = inst.obj + ':' + inst.cid
        if (!synthCache[key]) {
            try { var r = PluginRoles.synthPages(inst.name, inst.cid, PluginRoles.params(da, gMapping, inst.obj)); synthCache[key] = r.qc ? [] : r.pages[0] }
            catch (e) { synthCache[key] = [] }
        }
        four = synthCache[key].slice(0, 4)
        if (!four[0] && !four[1] && !four[2] && !four[3]) four = null
    }
    setSynth(activeDevice, inst, four)
}
function setSynth(activeDevice, inst, four) {
    var on = !!four
    if (on !== synthOn) midiOutput.sendMidi(activeDevice, sysex(0x0E, [on ? 1 : 0]))
    synthOn = on
    synthObj = on ? inst.obj : -1
    synthName = on ? inst.name : ''
    synthFour = four || []
    if (on) {
        send(activeDevice, 'hdr', sysex(0x0B, ascii('CUBASE|' + synthName + ' FILTER', 40)))
        for (var i = 0; i < 4; i++) paintSynthPot(activeDevice, i)
    } else {
        send(activeDevice, 'hdr', sysex(0x0B, ascii('CUBASE|QUICK CONTROLS', 40)))
        for (var j = 0; j < 4; j++) {
            if (qcLast[j][0]) send(activeDevice, 'qcl' + j, qcLast[j][0])
            if (qcLast[j][1]) send(activeDevice, 'qcb' + j, qcLast[j][1])
        }
    }
}
function paintSynthPot(activeDevice, i) {
    var p = synthFour[i]
    if (!p) {
        send(activeDevice, 'qcl' + i, sysex(0x09, [i]))
        send(activeDevice, 'qcb' + i, sysex(0x0A, [i, 0, 0, 1]))
        return
    }
    var v = 0
    try { v = da.getParameterProcessValue(gMapping, synthObj, p.param.tag) } catch (e) { oops('soft_keys_modes.paintSynthPot', e) }
    send(activeDevice, 'qcl' + i, sysex(0x09,
        [i].concat(ascii(p.label, 20), [9], ascii(PluginRoles.shown(da, gMapping, synthObj, p.param.tag), 10))))
    send(activeDevice, 'qcb' + i, sysex(0x0A, [i, Math.round(v * 127), 0, 0]))
}
function synthTurn(activeDevice, i, d) {
    if (!synthOn || i > 3 || !synthFour[i] || !gMapping) return
    try { PluginRoles.nudgeParam(da, gMapping, synthObj, synthFour[i].param, 0.01 * d, true) } catch (e) { oops('soft_keys_modes.synthTurn', e) }
    paintSynthPot(activeDevice, i)
}

