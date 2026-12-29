// ------------------------------------------------------------ displays

var panLine = ''
var shown = { sel: { name: '', col: [0, 0, 0, 0], type: '' }, master: { name: 'Master', col: [127, 127, 127, 1] },
              custom: { name: '', col: [127, 127, 127, 1], type: '' } }
function shownMaster() {
    if (!customTarget) return { name: shown.master.name, col: shown.master.col, type: 'OUTPUT', line: 'Main output' }
    if (!customTarget.here) return { name: customTarget.title, col: [127, 127, 127, 1], type: '', line: 'Finding...' }
    return { name: shown.custom.name, col: shown.custom.col, type: shown.custom.type, line: 'Assigned master' }
}
function paintStrip(activeDevice, am) {
    if (pointOn) { lamp(activeDevice, 'Master', 1); pointPaint(activeDevice); return }
    var d = masterMode ? shownMaster() : shown.sel
    send(activeDevice, 'name', sysex(0x01, ascii(d.name, 24)))
    send(activeDevice, 'col', sysex(0x02, colourOf(d)))
    if (masterMode) send(activeDevice, 'num', sysex(0x06, []))
    else trackNumber(activeDevice, am)
    send(activeDevice, 'line', sysex(0x03, ascii(masterMode ? d.line : panLine, 19)))
    lamp(activeDevice, 'Master', masterMode ? 2 : 1)
    showJog(activeDevice)
}
// the channel type on the colour bar: AUDIO, INST, BUS, FX, INPUT, OUTPUT
// input channels have no colour in Cubase: grey (SSL's "White" cell), as on the UF8
function colourOf(d) {
    var c = d.col || [0, 0, 0, 0]
    return d.type === 'INPUT' && c[0] + c[1] + c[2] < 20 ? [64, 64, 64, 1] : c
}
function stripType() { return pointOn ? (pointHeld ? 'HOLD' : 'POINT') : masterMode ? shownMaster().type : shown.sel.type }
function selTypeCheck(activeDevice, am) {
    var t = ''
    if (ensureDirectAccess() && (am || gMapping)) t = PluginRoles.channelType(da, am || gMapping)
    if (t !== shown.sel.type) {
        shown.sel.type = t
        showJog(activeDevice)
        if (!masterMode && !pointOn) { send(activeDevice, 'col', sysex(0x02, colourOf(shown.sel))); trackNumber(activeDevice, am || gMapping) }
    }
}

// SHIFT + SEL: the selected channel becomes MASTER; in MASTER, back to the main output
function pressVar(activeDevice, v) { v.setProcessValue(activeDevice, 1); v.setProcessValue(activeDevice, 0) }
var cda = null
function customAccess() {
    if (cda === null) {
        try { cda = host.makeDirectAccess(custom) } catch (e) { cda = false }
        try { if (cda && cda.activate && gMapping) cda.activate(gMapping) } catch (e) { oops('displays.customAccess', e) }
    }
    return cda || null
}
function masterLog(t) { try { console.log('UF1 MASTER: ' + t) } catch (e) { } }
onPress['Sel'] = function (activeDevice) {
    if (!shiftHeld) return
    if (masterMode) {
        if (customTarget) masterLog('back to the main output')
        customTarget = null
    } else {
        if (!ensureDirectAccess() || !gMapping) return
        try {
            var obj = da.getBaseObjectID(gMapping)
            customTarget = { obj: obj, index: da.getMixerChannelIndex(gMapping, obj), title: shown.sel.name, here: false, tries: 0 }
            masterLog('assigned to ' + customTarget.title + ' (mixer channel ' + (customTarget.index + 1) + ')')
        } catch (e) { customTarget = null }
        customSeek(activeDevice)
    }
    showStrip()
    paintStrip(activeDevice, gMapping)
}
// shift the one-channel bank toward the chosen channel; each poll checks and steps again
// (inserting or moving channels moves it, and it follows)
function customSeek(activeDevice) {
    var t = customTarget, d = customAccess(), am = gMapping
    if (!t || !d || !am) return
    var here, at, want = t.index
    try { here = d.getBaseObjectID(am); at = d.getMixerChannelIndex(am, here) } catch (e) { return }
    try { want = d.getMixerChannelIndex(am, t.obj) } catch (e) { oops('displays.customSeek', e) }
    if (want < 0 || want === undefined) want = t.index
    var found = at === want && (here === t.obj || shown.custom.name === t.title)
    if (found !== t.here) {
        t.here = found
        t.tries = 0
        if (found) { t.index = at; masterLog('found ' + t.title) }
        if (masterMode) { showStrip(); paintStrip(activeDevice, am) }
    }
    if (found) return
    if (++t.tries > 60) {                    // ~8 seconds without finding it: the main output again
        masterLog('could not reach ' + t.title + ': back to the main output')
        customTarget = null
        if (masterMode) { showStrip(); paintStrip(activeDevice, am) }
        return
    }
    var n = Math.min(32, Math.abs(want - at))
    for (var k = 0; k < n; k++) pressVar(activeDevice, want > at ? customRightVar : customLeftVar)
}
custom.mOnTitleChange = function (activeDevice, am, title) {
    shown.custom.name = String(title || '')
    gMapping = am
    var d = customAccess()
    shown.custom.type = d ? PluginRoles.channelType(d, am) : ''
    customSeek(activeDevice)
    if (masterMode && customTarget && customTarget.here) paintStrip(activeDevice, am)
}
custom.mOnColorChange = function (activeDevice, am, r, g, b, a, isActive) {
    shown.custom.col = [Math.round(r * 127), Math.round(g * 127), Math.round(b * 127), 1]
    if (masterMode && customTarget && customTarget.here) send(activeDevice, 'col', sysex(0x02, colourOf(shown.custom)))
}
sel.mOnTitleChange = function (activeDevice, am, title) {
    shown.sel.name = title
    gMapping = am
    selTypeCheck(activeDevice, am)
    if (!masterMode) paintStrip(activeDevice, am)
    pointTrack(activeDevice)
    synthCheck(activeDevice)
    potWidth = false                                 // the UF8 says if this track's strip is in width mode
    selPanCheck()
    widthRoute(activeDevice)
}
sel.mOnColorChange = function (activeDevice, am, r, g, b, a, isActive) {
    shown.sel.col = [Math.round(r * 127), Math.round(g * 127), Math.round(b * 127), isActive ? 1 : 0]
    if (!masterMode && !pointOn) send(activeDevice, 'col', sysex(0x02, colourOf(shown.sel)))
    paintSoftKeys(activeDevice)
}
master.mOnTitleChange = function (activeDevice, am, title) {
    shown.master.name = title || 'Master'
    if (masterMode) paintStrip(activeDevice, am)
}
subSel.mOnActivate = function (activeDevice, am) { masterMode = false; paintStrip(activeDevice, am); paintSoftKeys(activeDevice); widthRoute(activeDevice) }
subFinding.mOnActivate = function (activeDevice, am) { masterMode = true; paintStrip(activeDevice, am); paintSoftKeys(activeDevice); widthRoute(activeDevice) }
subCustom.mOnActivate = function (activeDevice, am) { masterMode = true; paintStrip(activeDevice, am); paintSoftKeys(activeDevice); widthRoute(activeDevice) }
subMaster.mOnActivate = function (activeDevice, am) { masterMode = true; paintStrip(activeDevice, am); paintSoftKeys(activeDevice); widthRoute(activeDevice) }
for (var fa = 0; fa < flipSubs.length; fa++)
    flipSubs[fa].mOnActivate = function (activeDevice, am) { masterMode = false; paintStrip(activeDevice, am); paintSoftKeys(activeDevice) }

// keys 1 and 2: amber while the zone they show is open. Cubase doesn't tell a script whether a
// window zone is open, so this follows the presses: open / closed with the mouse it can be the
// other way round until the next press. SHIFT + key: the lamp only (no command), to put it right.
var zoneOn = { 'T 1': false, 'T 2': false }
function paintZoneLamps(activeDevice) {
    for (var z in zoneOn) lamp(activeDevice, z, zoneOn[z] ? 2 : 1)
}
;['T 1', 'T 2'].forEach(function (z) {
    var toggle = function (activeDevice) { zoneOn[z] = !zoneOn[z]; paintZoneLamps(activeDevice) }
    if (!userKey(z)) { onPress[z] = toggle; return }
    // yours (Keys page): SHIFT's own job puts the lamp right; a Window Zones command keeps it following
    bindUserKey(z, toggle, null, function (activeDevice, c) {
        if (c && c[0] === 'cmd' && c[1] === 'Window Zones') toggle(activeDevice)
    })
})

// key lamps (bridge command 0C): dim = the key does something here; keys
// bound to an on/off in Cubase are lit by Cubase through their binding.
var LAMPS = ['Mode', 'Scrub', 'Bank Left', 'Bank Right', 'Left', 'Right', 'T Left', 'T Right', 'Cycle', 'Click',
             'T 1', 'T 2', 'Shift', 'Master', 'Rewind', 'Forward', 'Stop', 'Play', 'Record',
             'Nav Up', 'Nav Left', 'Nav Centre', 'Nav Right', 'Nav Down', '360']
var FOLLOW = { 'Cycle': 1, 'Click': 1, 'Play': 1, 'Stop': 1, 'Record': 1, 'Rewind': 1, 'Forward': 1 }
var keyId = {}
for (var kk = 0; kk < KEYS.length; kk++) keyId[KEYS[kk][0]] = KEYS[kk][1]
var LAMP_COLOUR = { 'Play': [0, 127, 0], 'Record': [127, 0, 0], 'Cycle': [64, 0, 127], 'Click': [127, 80, 0],
                    'T 1': [127, 80, 0], 'T 2': [127, 80, 0] }
var LAMP_OFF_COLOUR = { 'Click': [127, 127, 127], 'Cycle': [127, 127, 127], 'T 1': [127, 127, 127], 'T 2': [127, 127, 127] }   // dim white when off
function lamp(activeDevice, name, state, rgb) {
    var c = rgb || LAMP_COLOUR[name] || []
    if (!rgb && LAMP_OFF_COLOUR[name]) c = (c.length ? c : [127, 127, 127]).concat(LAMP_OFF_COLOUR[name])
    send(activeDevice, 'lamp' + name, sysex(0x0C, [keyId[name], state].concat(c)))
}
fader.mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
    if (pointOn) return                                // pointPaint shows it
    send(activeDevice, 'db', sysex(0x04, ascii(String(value).replace(/\s*dB\s*$/i, ''), 6)))
}
fader.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
    if (pointOn && pointFrom === 'touched') { pointFader(activeDevice, value); return }
    var v = Math.round(value * 16383)
    remember('pb', [0xE0, v & 0x7F, (v >> 7) & 0x7F])
}
enc[0].mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
    if (masterMode || widthActive()) return
    var val = String(value), label = flipOn ? 'Vol' : 'Pan'
    var line = label + new Array(Math.max(1, 19 - label.length - val.length) + 1).join(' ') + val
    panLine = line
    if (pointOn) return
    send(activeDevice, 'line', sysex(0x03, ascii(line, 19)))
}
var panBar = null
enc[0].mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
    panBar = sysex(0x05, [Math.round(value * 127), flipOn && !masterMode ? 0 : 1])
    if (widthActive()) return
    send(activeDevice, 'bar', panBar)
}

