// ---- V-Pot modes: PAN, or SEND 1-16 (the Send/Plugin keys; CHANNEL on: 9-16)
// how many sends a channel has: 16 from Cubase 16 on, 8 before. Asked of Cubase; anything but a number: 8
function sendSlots(folder) {
    var n = 0
    try { n = Number(midiremote_api.mDefaults.getNumberOfSendSlots()) || 0 } catch (e) { oops('vpot_modes_sel.sendSlots', e) }
    try { n = Math.max(n, Number(folder.getSize()) || 0) } catch (e) { oops('vpot_modes_sel.sendSlots.2', e) }
    return n >= 16 ? 16 : 8
}
var SENDS = sendSlots(host.mTrackSelection.mMixerChannel.mSends)
var vpotArea = page.makeSubPageArea('V-Pot')
var modes = [{ name: 'Pan', key: 'Pan' }]
for (var n = 1; n <= SENDS; n++) modes.push({ name: 'Send ' + n, send: n - 1 })
var vpotMode = 'Pan'
var flipOn = false
// Cubase starts a subpage area on the first page made in it: Pan must be first
for (var m = 0; m < modes.length; m++) modes[m].sub = vpotArea.makeSubPage(modes[m].name)

// LAYER 2: Quick Controls of the selected track on the V-Pots
var qcSub = vpotArea.makeSubPage('Synth')
var qcFlipSub = vpotArea.makeSubPage('Synth Flip')     // LAYER 2 + FLIP with Quick Controls: QCs on the faders too
var qcNames = ['', '', '', '', '', '', '', '']
var selQc = host.mTrackSelection.mMixerChannel.mQuickControls
function paintQcNames(activeDevice) {
    for (var i = 0; i < 8; i++)
        midiOutput.sendMidi(activeDevice, sysex(0x01, i, ascii(qcNames[i] || ('QC ' + (i + 1)), 24)))
}
function setQcView(activeDevice, on) {
    if (on === qcView) return
    qcView = on
    updateColours(activeDevice)
    if (on) paintQcNames(activeDevice)
    else for (var i = 0; i < 8; i++)
        midiOutput.sendMidi(activeDevice, cache['name' + i] || sysex(0x01, i, []))
}
qcSub.mOnActivate = function (activeDevice) {
    vpotMode = 'Synth'
    flipOn = false
    tellFlip(activeDevice, null)
    lightFlip(activeDevice)
    setQcView(activeDevice, true)
    lightModeKeys(activeDevice, 'Synth')
}
qcSub.mOnDeactivate = function (activeDevice) { setQcView(activeDevice, false) }
qcFlipSub.mOnActivate = function (activeDevice) {
    vpotMode = 'Synth'
    setQcView(activeDevice, true)
    lightModeKeys(activeDevice, 'Synth')
    lightFlip(activeDevice)
}
qcFlipSub.mOnDeactivate = function (activeDevice) { setQcView(activeDevice, false) }

// LAYER 2: each page of an instrument puts parameters on the faders, the V-Pots and the soft
// keys above the screens (switches). Faders go by Direct Access: the bridge sends fader moves
// as SysEx 18 and moves the motors to SysEx 3A. Instruments that keep Quick Controls have the
// QCs on the faders ('Synth Faders'), or on faders and V-Pots when the page maps no V-Pot.
// FLIP does nothing on LAYER 2.
var qcFaderSub = vpotArea.makeSubPage('Synth Faders')
qcFaderSub.mOnActivate = function (activeDevice) {
    vpotMode = 'Synth'
    setQcView(activeDevice, true)
    lightModeKeys(activeDevice, 'Synth')
    lightFlip(activeDevice)
}
qcFaderSub.mOnDeactivate = function (activeDevice) { setQcView(activeDevice, false) }
function synthFlipApply(activeDevice) {
    var sx = layer2 && !!fxView && !!fxView.synth && !fxView.qcFaders
    send(activeDevice, 'l2', sysex(0x3C, 0, [layer2 ? 1 : 0, layer2 ? 1 : 0, sx ? 1 : 0]))
    if (sx) for (var i = 0; i < 8; i++) paintFxFader(activeDevice, i)
    lightFlip(activeDevice)
}
function paintFxFader(activeDevice, i) {
    if (!fxView || !fxView.synth || fxView.qcFaders) return
    var p = fxView.faders[i], v = 0, t = ''
    if (p) {
        v = getParam(fxView.obj, p.param.tag)
        t = PluginRoles.shown(da, gMapping, fxView.obj, p.param.tag)
    }
    var n = Math.max(0, Math.min(16383, Math.round(v * 16383)))
    send(activeDevice, 'ff' + i, sysex(0x3A, i, [n & 0x7F, n >> 7].concat(ascii(t, 6))))
}
function fxFader(activeDevice, i, v) {
    if (!fxView || !fxView.synth || !fxView.faders[i] || !gMapping) return
    lastOwnWrite = new Date().getTime()
    setParam(fxView.obj, fxView.faders[i].param.tag, v)
    paintFxFader(activeDevice, i)
}
var SYNTH_KEY_ON = [127, 64, 0]      // amber
function paintSynthKey(activeDevice, i) {
    var k = fxView && fxView.synth ? fxView.keys[i] : null
    send(activeDevice, 'tz' + i, sysex(0x24, i, ascii(k ? k.label : '', 12)))
    var on = k && getParam(fxView.obj, k.param.tag) >= 0.5
    send(activeDevice, 'g' + (0x18 + i), sysex(0x07, 0x18 + i, !k ? [0] : on ? [2].concat(SYNTH_KEY_ON) : [1].concat(WHITE)))
}
function synthKeyPress(activeDevice, i) {
    var k = fxView.keys[i]
    if (!k || !gMapping) return
    lastOwnWrite = new Date().getTime()
    setParam(fxView.obj, k.param.tag, getParam(fxView.obj, k.param.tag) >= 0.5 ? 0 : 1)
    paintSynthKey(activeDevice, i)
}
function clearSynthKeys(activeDevice) {          // LAYER 2: dark; LAYER 1: the instrument-window keys
    for (var i = 0; i < 8; i++) {
        send(activeDevice, 'tz' + i, sysex(0x24, i, []))
        if (layer2) send(activeDevice, 'g' + (0x18 + i), sysex(0x07, 0x18 + i, [0]))
        else paintTopSoft(activeDevice, i)
    }
}

// LAYER 2 looks for the track's instrument plug-in and shows it on five pages, picked with
// soft keys 1-5. What goes where comes from the bridge: your map from the app
// (instrument_maps.json) or the library's default (library/instrument_defaults.json). For an
// instrument the bridge doesn't know, the pages are worked out here (FILTER, OSC, ENV, MOD,
// VOICE on the faders: the same control on the same fader for every synth). With no
// instrument, or one kept on Quick Controls, the faders hold the track's QCs.
var layer2 = false, synthBase = -1, pendingSynth = false
var instShown = null                              // the instrument last told to the bridge (2E)
var synthPage = 0                    // 0-4, kept when you change tracks
var synthView = null                 // { inst, pages: [{name, faders, vpots, keys}], qc } on the strips
var synthCache = {}                  // instrument object -> pages (big synths are slow to read)
var imaps = {}                       // cid -> map from the bridge, or false: none
var imapIn = null                    // the map being received
var SOFT_KEYS = [0x69, 0x6A, 0x6B, 0x6C, 0x6D]
var MAGENTA = [127, 0, 127]

function lightSoftKeys(activeDevice) {
    for (var i = 0; i < SOFT_KEYS.length; i++) {
        var id = SOFT_KEYS[i], on = layer2 && synthView
        send(activeDevice, 'g' + id, sysex(0x07, id, !on ? [0] : i === synthPage ? [2].concat(MAGENTA) : [1].concat(WHITE)))
    }
}

function synthPagesFor(inst) {
    var key = inst.obj + ':' + inst.cid
    if (!synthCache[key]) {
        var r = { pages: [[], [], [], [], []] }
        try { r = PluginRoles.synthPages(inst.name, inst.cid, PluginRoles.params(da, gMapping, inst.obj)) } catch (e) { oops('vpot_modes_sel.synthPagesFor', e) }
        synthCache[key] = r
    }
    return synthCache[key]
}

// v0.20.1: does this instance have the controls the map names? Omnisphere names its automation
// slots ("1 Global Filt Cut") only when they're set up; an instance whose slots read "Param 10"
// gets Quick Controls instead of faders that move nothing.
var fitCache = {}
function mapFits(inst, m) {
    var key = inst.obj + ':' + inst.cid
    if (key in fitCache) return fitCache[key]
    var checked = 0, same = 0
    for (var p = 0; p < m.pages.length && checked < 6; p++)
        for (var i = 0; i < 8 && checked < 6; i++) {
            var e = m.pages[p].faders[i]
            if (!e || !e.param.title) continue
            var t = ''
            try { t = String(da.getParameterTitle(gMapping, inst.obj, e.param.tag, 64)) } catch (x) { t = e.param.title }
            checked++
            if (t === e.param.title) same++
        }
    return (fitCache[key] = checked === 0 || same * 2 >= checked)
}

function emptyRow() { return [null, null, null, null, null, null, null, null] }
// the map from the bridge, as pages; else the worked-out pages on the faders
function viewPages(inst) {
    var m = imaps[inst.cid]
    if (m) return mapFits(inst, m) ? { qc: m.qc, pages: m.pages } : { qc: true, pages: m.pages.map(function (pg) {
        return { name: pg.name, faders: emptyRow(), vpots: emptyRow(), keys: emptyRow() } }) }
    var sp = synthPagesFor(inst), pages = []
    for (var p = 0; p < 5; p++)
        pages.push({ name: PluginRoles.SYNTH_PAGES[p][0], faders: sp.pages ? (sp.pages[p] || emptyRow()) : emptyRow(),
                     vpots: emptyRow(), keys: emptyRow() })
    return { qc: !!sp.qc, pages: pages }
}

// bridge -> script: 28 begin <cid> (strip byte 1 = faders on QCs), 2D page name, 29 control
// <page> <kind 0 fader 1 V-Pot 2 key> <idx> "tag TAB label TAB title", 2A end, 2B none, 2C changed
function imapMessage(activeDevice, cmd, message) {
    var b = message.slice(6, message.length - 1), t = ''
    var from = cmd === 0x29 ? 2 : 0
    for (var i = from; i < b.length; i++) t += String.fromCharCode(b[i])
    if (cmd === 0x28) {
        var pages = []
        for (var p = 0; p < 5; p++) pages.push({ name: '', faders: emptyRow(), vpots: emptyRow(), keys: emptyRow() })
        imapIn = { cid: t, qc: message[5] === 1, pages: pages }
    } else if (cmd === 0x2D && imapIn && message[5] < 5) {
        imapIn.pages[message[5]].name = t
    } else if (cmd === 0x29 && imapIn && message[5] < 5 && b.length >= 2 && b[0] < 3 && b[1] < 8) {
        var f = t.split('\t'), tag = parseInt(f[0], 10)
        if (!isNaN(tag)) imapIn.pages[message[5]][['faders', 'vpots', 'keys'][b[0]]][b[1]] =
            { param: { tag: tag, title: f[2] || '' }, label: f[1] || '' }
    } else if (cmd === 0x2A && imapIn) {
        imaps[imapIn.cid] = { qc: imapIn.qc, pages: imapIn.pages }
        for (var fk in fitCache) if (fk.slice(fk.indexOf(':') + 1) === imapIn.cid) delete fitCache[fk]
        var c = imapIn.cid
        imapIn = null
        if (synthView && synthView.inst.cid === c) synthRefresh(activeDevice)
    } else if (cmd === 0x2B) {
        imaps[t] = false
        if (synthView && synthView.inst.cid === t) synthRefresh(activeDevice)
    } else if (cmd === 0x2C) {                            // changed in the app: ask again
        delete imaps[t]
        if (layer2 && synthView && synthView.inst.cid === t) synthRefresh(activeDevice)
    }
}

function showSynthPage(activeDevice) {
    if (!synthView) return
    var pg = synthView.pages[synthPage] || { faders: emptyRow(), vpots: emptyRow(), keys: emptyRow() }
    if (synthView.qc) {                                  // Quick Controls on faders and V-Pots (the page's own wait)
        if (fxView) closeFx(activeDevice)
        clearSynthKeys(activeDevice)
        qcFlipSub.mAction.mActivate.trigger(gMapping)
    } else {
        if (vpotMode === 'Synth') modes[0].sub.mAction.mActivate.trigger(gMapping)
        openFx(activeDevice, synthView.inst, pg.vpots, synthPage * 8,
               { synth: true, faders: pg.faders, keys: pg.keys, qcFaders: false })
        for (var k = 0; k < 8; k++) paintSynthKey(activeDevice, k)
    }
    lightSoftKeys(activeDevice)
    synthFlipApply(activeDevice)
}

function synthRefresh(activeDevice) {
    if (!layer2 || !ensureDirectAccess() || !gMapping) return
    var base = -1
    try { base = da.getBaseObjectID(gMapping) } catch (e) { oops('vpot_modes_sel.synthRefresh', e) }
    pendingSynth = false
    var inst = PluginRoles.instrument(da, gMapping)
    synthBase = base
    var shown = inst ? inst.cid + '|' + inst.name : ''
    if (shown !== instShown) {                        // the bridge picks LAYER 3 for CC-only instruments
        instShown = shown
        bridgeMsg(activeDevice, 0x2E, ascii(shown, 72))
    }
    if (inst) {
        if (imaps[inst.cid] === undefined) {
            imaps[inst.cid] = null                        // asked; the answer calls back here
            bridgeMsg(activeDevice, 0x28, ascii(inst.cid, 40))
        }
        var vp = viewPages(inst)
        synthView = { inst: inst, pages: vp.pages, qc: vp.qc }
        showSynthPage(activeDevice)
    } else {
        synthView = null
        closeFx(activeDevice)
        clearSynthKeys(activeDevice)
        lightSoftKeys(activeDevice)
        qcFlipSub.mAction.mActivate.trigger(gMapping)    // no instrument: the track's QCs
    }
    synthFlipApply(activeDevice)
}
onKey[0x41] = function (activeDevice) {          // LAYER 2
    csClose(activeDevice)
    layer2 = true
    updateColours(activeDevice)
    synthRefresh(activeDevice)
}
onKey[0x40] = function (activeDevice) {          // LAYER 1: back to the mixer V-Pots
    layer2 = false
    instShown = null
    synthView = null
    updateColours(activeDevice)
    closeFx(activeDevice)
    clearSynthKeys(activeDevice)
    lightSoftKeys(activeDevice)
    if (vpotMode === 'Synth' && gMapping) modes[0].sub.mAction.mActivate.trigger(gMapping)
    synthFlipApply(activeDevice)
    if (softBank && softBankKind === 1) csOpen(activeDevice)   // the channel-strip bank again
}
// SOFT 1-5: synth page. From another layer this also switches to LAYER 2.
for (var sk = 0; sk < SOFT_KEYS.length; sk++) {
    (function (n) {
        onKey[SOFT_KEYS[n]] = function (activeDevice) {
            synthPage = n
            if (!layer2) { onKey[0x41](activeDevice); return }
            if (synthView) showSynthPage(activeDevice)
        }
    })(sk)
}

var pluginMode = true               // SEND keys = insert slots (on at start)
var shiftHeld = false
// FLIP pages come after the normal ones (see above)
for (var fm = 0; fm < modes.length; fm++) modes[fm].flip = vpotArea.makeSubPage(modes[fm].name + ' Flip')

function lightModeKeys(activeDevice, active) {
    send(activeDevice, 'g' + keyIds['Pan'], sysex(0x07, keyIds['Pan'], [active === 'Pan' && !fxView ? 2 : 1]))
    if (pluginMode) return                                         // slot lamps instead
    for (var n = 1; n <= 8; n++) {
        var id = keyIds['Send ' + n], at = n + keyBank()
        send(activeDevice, 'g' + id, sysex(0x07, id, [at > SENDS ? 0 : active === 'Send ' + at && !fxView ? 2 : 1]))
    }
}
// SEND modes: V-Pot push = send on / off, SHIFT (UF1) + push = pre / post.
// The top line shows the send's destination, the lower line its level (OFF when off).
var sendOn = [], sendPre = [], sendLevel = [], sendDest = {}
function sendMode() {
    var m = currentMode()
    return m && m.send !== undefined && !fxView && !layer2 && !qcView ? m : null
}
function paintSendStrip(activeDevice, i) {
    var m = sendMode()
    if (!m) return
    var dest = (sendDest[m.send] || [])[i]
    midiOutput.sendMidi(activeDevice, dest ? sysex(0x01, i, ascii(dest, 24)) : (cache['name' + i] || sysex(0x01, i, [])))
    send(activeDevice, 'low' + i, sysex(0x03, i, ascii(sendOn[i] === false ? 'OFF' : (sendPre[i] && !flipOn ? 'P' : '') + (sendLevel[i] || ''), 7)))
}
function sendView(activeDevice) {
    for (var i = 0; i < 8; i++) {
        if (sendMode()) { readDests(activeDevice, i); paintSendStrip(activeDevice, i) }
        else if (!qcView && !fxView && cache['name' + i]) midiOutput.sendMidi(activeDevice, cache['name' + i])
    }
}
for (var m2 = 0; m2 < modes.length; m2++) {
    (function (mode) {
        mode.sub.mOnActivate = function (activeDevice) {
            vpotMode = mode.name
            flipOn = false
            tellFlip(activeDevice, mode)
            lightModeKeys(activeDevice, mode.name)
            lightFlip(activeDevice)
            sendView(activeDevice)
            panRoute(activeDevice, true)
        }
        mode.flip.mOnActivate = function (activeDevice) {
            vpotMode = mode.name
            flipOn = true
            tellFlip(activeDevice, mode)
            lightModeKeys(activeDevice, mode.name)
            lightFlip(activeDevice)
            sendView(activeDevice)
            panRoute(activeDevice, true)
        }
    })(modes[m2])
}
function modePressed(activeDevice, mode) {
    layer2 = false
    synthView = null
    closeFx(activeDevice)
    synthFlipApply(activeDevice)
    lightSoftKeys(activeDevice)
    if (gMapping) (flipOn ? mode.flip : mode.sub).mAction.mActivate.trigger(gMapping)
    lightModeKeys(activeDevice, mode.name)
}
onKey[keyIds['Pan']] = function (activeDevice) { modePressed(activeDevice, modes[0]) }
for (var sk = 1; sk <= 8; sk++) (function (n) {
    onKey[keyIds['Send ' + n]] = function (activeDevice) {
        var at = n + keyBank()
        if (pluginMode) slotPressed(activeDevice, at)
        else if (at <= SENDS) modePressed(activeDevice, modes[at])
    }
})(sk)

// CHANNEL: the SEND / PLUGIN keys are 9-16 while it is lit: inserts with PLUG-IN on, sends with it off.
// It changes what the keys pick, not what is picked: the V-Pots keep the send they had
var KEY_CHANNEL = 0x51, bank2 = false
function keyBank() { return bank2 ? 8 : 0 }
function lightBankKey(activeDevice) {
    send(activeDevice, 'g' + KEY_CHANNEL, sysex(0x07, KEY_CHANNEL, bank2 ? [1].concat(PURPLE) : [1]))   // on: LATCH's purple
}
onKey[KEY_CHANNEL] = function (activeDevice) {
    bank2 = !bank2
    lightBankKey(activeDevice)
    if (pluginMode) paintSlots(activeDevice)
    else lightModeKeys(activeDevice, vpotMode)
}

// FLIP: faders <-> V-Pots for PAN and the sends
var KEY_FLIP = 0x54
function currentMode() {
    for (var i = 0; i < modes.length; i++) if (modes[i].name === vpotMode) return modes[i]
    return null
}
// the UF1's fader flips with the UF8 (bridge 38 <flip> <0 pan | 1-16 send>)
function tellFlip(activeDevice, mode) {
    bridgeMsg(activeDevice, 0x38, [flipOn ? 1 : 0, mode && mode.send !== undefined ? mode.send + 1 : 0])
}
function lightFlip(activeDevice) {
    send(activeDevice, 'g' + KEY_FLIP, sysex(0x07, KEY_FLIP, [layer2 ? 0 : flipOn ? 2 : 1]))
}
onKey[KEY_FLIP] = function (activeDevice) {
    if (layer2) return                                // LAYER 2: faders, V-Pots and keys are mapped
    var mode = currentMode()
    if (!mode || fxView || !gMapping) return          // not with effects, synth or no mode
    ;(flipOn ? mode.sub : mode.flip).mAction.mActivate.trigger(gMapping)
}

// ---- SEL keys: NORM selects, REC record-enables
var selArea = page.makeSubPageArea('SEL')
var selSubs = [selArea.makeSubPage('Norm'), selArea.makeSubPage('Rec')]
var KEY_NORM = 0x70, KEY_REC = 0x71
function lightSelKeys(activeDevice, rec) {
    send(activeDevice, 'g' + KEY_NORM, sysex(0x07, KEY_NORM, [rec ? 1 : 2]))
    send(activeDevice, 'g' + KEY_REC, sysex(0x07, KEY_REC, [rec ? 2 : 1]))
}
selSubs[0].mOnActivate = function (activeDevice) { lightSelKeys(activeDevice, false); bridgeMsg(activeDevice, 0x34, [0]) }
selSubs[1].mOnActivate = function (activeDevice) { lightSelKeys(activeDevice, true); bridgeMsg(activeDevice, 0x34, [1]) }
page.makeActionBinding(keys['Norm'].mSurfaceValue, selSubs[0].mAction.mActivate)
page.makeActionBinding(keys['Rec'].mSurfaceValue, selSubs[1].mAction.mActivate)

