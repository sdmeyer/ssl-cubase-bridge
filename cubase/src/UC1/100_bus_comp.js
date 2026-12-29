// ---- the bus compressor section on another track (BUS COMP encoder, chosen on the bridge)
// A one-channel bank over the whole MixConsole is stepped to that track (the bridge polls,
// SysEx 27, while it looks); its own Direct Access then reaches the bus compressor there.
var bcZone = host.mMixConsole.makeMixerBankZone('UC1 Bus Comp')
var bcCh = bcZone.makeMixerBankChannel()
var bcLeftVar = surface.makeCustomValueVariable('uc1BcLeft')
var bcRightVar = surface.makeCustomValueVariable('uc1BcRight')
page.makeActionBinding(bcLeftVar, bcZone.mAction.mShiftLeft)
page.makeActionBinding(bcRightVar, bcZone.mAction.mShiftRight)
var bcLock = null           // { name, hint, here, tries, dir, lastIdx }
var bcTitle = '', bcda = null
function bcLog(t) { try { console.log('UC1 bus comp: ' + t) } catch (e) { } }
function pressVar(activeDevice, v) { v.setProcessValue(activeDevice, 1); v.setProcessValue(activeDevice, 0) }
function normName(s) { return String(s || '').replace(/[^\x20-\x7e]/g, '').trim().toLowerCase() }
function sameName(a, b) {
    a = normName(a); b = normName(b)
    return !!a && (a === b || (b.length >= 24 && a.indexOf(b) === 0) || (a.length >= 24 && b.indexOf(a) === 0))
}
function bcAccess(am) {
    if (bcda === null) {
        try { bcda = host.makeDirectAccess(bcCh) } catch (e) { bcda = false }
        try { if (bcda && bcda.activate) bcda.activate(am) } catch (e) { oops('bus_comp.bcAccess', e) }
        if (bcda) bcda.mOnParameterChange = function (activeDevice, am2, objID, tag) {
            var e = found.bc
            if (!bcLock || !e || e.da !== bcda || (mode !== 'SSL' && !cubeHeld)) return
            if (e.obj === objID || e.byObj === objID) { if (mode === 'SSL') paintSSL(activeDevice, am2); else paintCubase(activeDevice) }
        }
    }
    return bcda || null
}
function bcFind(am) {
    var d = bcAccess(am), list
    if (!d) return null
    try { list = PluginRoles.inserts(d, am) } catch (e) { return null }
    for (var i = 0; i < list.length; i++) {
        var c
        try { c = classifyInsert(am, list[i], d) } catch (e2) { continue }
        if (learnedKind(list[i], c.kind) === 'bc') return entryFor(list[i], c, d)
    }
    return null
}
function bcSeek(activeDevice) {
    var L = bcLock, am = gMapping
    if (!L || !am || !bcAccess(am)) return
    if (sameName(bcTitle, L.name)) {
        if (!L.here) { L.here = true; L.tries = 0; bcLog('on ' + L.name); refresh(activeDevice, am) }
        return
    }
    if (L.here) { L.here = false; refresh(activeDevice, am) }          // channels moved: look again
    if (++L.tries > 300) { bcLog('could not reach ' + L.name); bcLock = null; refresh(activeDevice, am); return }
    var idx = -1
    try { idx = bcda.getMixerChannelIndex(am, bcda.getBaseObjectID(am)) } catch (e) { oops('bus_comp.bcSeek', e) }
    if (L.hint >= 0 && L.tries <= 3 && idx >= 0 && idx !== L.hint) {   // jump near SSL's track index
        for (var n = Math.min(64, Math.abs(L.hint - idx)); n > 0; n--) pressVar(activeDevice, L.hint > idx ? bcRightVar : bcLeftVar)
        return
    }
    if (idx === L.lastIdx) L.dir = -L.dir                               // an end: turn round
    L.lastIdx = idx
    pressVar(activeDevice, L.dir > 0 ? bcRightVar : bcLeftVar)
}
bcCh.mOnTitleChange = function (activeDevice, am, title) {
    bcTitle = String(title || '')
    gMapping = am
    if (bcLock) bcSeek(activeDevice)
}

function bypassed(entry, am) {
    if (!da || !entry) return false
    try { return (entry.da || da).getParameterProcessValue(am, entry.byObj, entry.byTag) > 0.5 } catch (e) { return false }
}

function entryForKnob(k) { return isBcKnob(k) ? found.bc : found.cs }

function paintSSL(activeDevice, am) {
    var csOff = bypassed(found.cs, am), bcOff = bypassed(found.bc, am)
    var label = found.cs ? found.cs.short : (found.bc ? found.bc.short : '')
    if (found.cs && found.bc) label = found.cs.short + '+' + found.bc.short
    if (learnOn) label = 'LEARN ' + label
    send(activeDevice, 'label', sysex(0x05, ascii(label, 24)))
    for (var i = 0; i < KNOB_IDS.length; i++) {
        var k = KNOB_IDS[i], e = entryForKnob(k)
        if (e && k in e.knob) {
            var v = (e.da || da).getParameterProcessValue(am, e.obj, e.knob[k])
            ring(activeDevice, k, e.invert[k] ? 1 - v : v, isBcKnob(k) ? bcOff : csOff)
        } else ringOff(activeDevice, k)
    }
    for (var j = 0; j < PLUGIN_KEYS.length; j++) {
        var b = PLUGIN_KEYS[j]
        if (found.cs && b in found.cs.key) {
            var on = da.getParameterProcessValue(am, found.cs.obj, found.cs.key[b]) > 0.5
            led(activeDevice, b, on ? (csOff ? 2 : 1) : 0)
        } else led(activeDevice, b, 0)
    }
    led(activeDevice, BTN_CHANNEL_IN, found.cs ? (csOff ? 0 : 1) : 0)
    led(activeDevice, BTN_BC_IN, found.bc ? (bcOff ? 0 : 1) : 0)
}

function paintCubase(activeDevice) {
    send(activeDevice, 'label', sysex(0x05, ascii('Cubase', 12)))
    var bc = cubeHeld && gMapping ? found.bc : null, bcOff = bc ? bypassed(bc, gMapping) : false      // the bus compressor keeps its own section
    for (var i = 0; i < KNOB_IDS.length; i++) {
        var k = KNOB_IDS[i]
        if (cubaseKnobs[k] || dynKnob(k)) continue
        if (bc && isBcKnob(k) && k in bc.knob) {
            var v = (bc.da || da).getParameterProcessValue(gMapping, bc.obj, bc.knob[k])
            ring(activeDevice, k, bc.invert[k] ? 1 - v : v, bcOff)
        } else ringOff(activeDevice, k)
    }
    for (var j = 0; j < PLUGIN_KEYS.length; j++) led(activeDevice, PLUGIN_KEYS[j], 0)
    led(activeDevice, BTN_CHANNEL_IN, 0)
    paintDyn(activeDevice)
    led(activeDevice, BTN_BC_IN, bc ? (bcOff ? 0 : 1) : dynKnob(18) && !dynOff(dyn[18]) ? 1 : 0)
}

var trackName = ''
function refresh(activeDevice, am) {
    gMapping = am
    findPlugins(am)
    send(activeDevice, 'bcname', sysex(0x0A, found.bc ? ascii(bcLock ? bcTitle : trackName, 24) : []))
    send(activeDevice, 'csplug', sysex(0x0C, found.cs && !cubeHeld ? ascii(found.cs.name, 48) : []))
    send(activeDevice, 'bcplug', sysex(0x0D, found.bc ? ascii(found.bc.name, 48) : []))
    if (da) try {
        var idx = da.getMixerChannelIndex(am, da.getBaseObjectID(am)) + 1
        send(activeDevice, 'num', sysex(0x09, [(idx >> 7) & 0x7F, idx & 0x7F]))
    } catch (e) { oops('bus_comp.refresh', e) }
    if (!cubeHeld && (found.cs || found.bc)) {
        if (mode !== 'SSL') subSSL.mAction.mActivate.trigger(am)
        mode = 'SSL'
        paintSSL(activeDevice, am)
    } else {
        if (mode !== 'Cubase') subCubase.mAction.mActivate.trigger(am)
        mode = 'Cubase'
        paintCubase(activeDevice)
    }
}

subSSL.mOnActivate = function (activeDevice, am) { mode = 'SSL' }
subCubase.mOnActivate = function (activeDevice, am) { mode = 'Cubase'; paintCubase(activeDevice) }

page.mOnActivate = function (activeDevice, am) {
    gMapping = am
    midiOutput.sendMidi(activeDevice, sysex(0x7E, ascii(SCRIPT_ID, 16)))      // which build this is
    midiOutput.sendMidi(activeDevice, sysex(0x46, []))     // learned maps, please
    ensureDirectAccess(am)
    refresh(activeDevice, am)
    led(activeDevice, BTN_FINE, fine ? 1 : 0)
}

sel.mOnTitleChange = function (activeDevice, am, title) {
    if (title !== trackName) { focusSlot = 0; focus = { cs: 0, bc: 0 } }      // a new track: forget the UF8's slot
    trackName = title
    send(activeDevice, 'csname', sysex(0x01, ascii(title, 24)))
    refresh(activeDevice, am)
}
sel.mOnColorChange = function (activeDevice, am, r, g, bb, a, isActive) {
    send(activeDevice, 'col', sysex(0x02,
        [Math.round(r * 127), Math.round(g * 127), Math.round(bb * 127), isActive ? 1 : 0]))
}
// Cubase's channel meter value is treated as linear amplitude (1.0 = 0 dBFS,
// 0.5 = -6 dB). v0.10.3 and earlier drew it as if it were already dB, which
// read low by more and more as the level dropped (-3 dB showed as -17.5).
// The bridge's meter scale is 0-127 = -60..0 dB.
var meterLogUntil = 0, meterLogMax = 0, meterLogAt = 0
meterVar.mOnProcessValueChange = function (activeDevice, value) {
    var db = value > 0 ? 20 * Math.log(value) / Math.LN10 : -120
    var v = Math.max(0, Math.min(127, Math.round((db + 60) / 60 * 127)))
    var t = new Date().getTime()                     // first 30 s: raw peaks to the console
    if (!meterLogUntil) meterLogUntil = t + 30000
    if (t < meterLogUntil) {
        meterLogMax = Math.max(meterLogMax, value)
        if (t - meterLogAt > 2000) {
            meterLogAt = t
            try { console.log('UC1 meter: raw peak ' + meterLogMax.toFixed(4) + ' = ' + (meterLogMax > 0 ? (20 * Math.log(meterLogMax) / Math.LN10).toFixed(1) : '-inf') + ' dB if amplitude') } catch (e) { oops('bus_comp.meterVar.mOnProcessValueChange', e) }
            meterLogMax = 0
        }
    }
    if (activeDevice.getState('m') === String(v)) return
    activeDevice.setState('m', String(v))
    midiOutput.sendMidi(activeDevice, sysex(0x06, [0, v]))
}

function wireDirectAccess() {
    da.mOnParameterChange = function (activeDevice, am, objID, tag) {
        gMapping = am
        if (learnOn && now() - lastOwnWrite > 400) {         // learn: remember the control touched
            for (var li = 0; li < lastInserts.length; li++) if (lastInserts[li].obj === objID) {
                var t = ''
                try { t = String(da.getParameterTitle(am, objID, tag, 64)) } catch (e) { oops('bus_comp.da.mOnParameterChange', e) }
                pending = { ins: lastInserts[li], tag: tag, title: t, t: now() }
                readout(activeDevice, 0x12, 'LEARN: turn a knob', t)
            }
        }
        if (mode !== 'SSL') {
            for (var y in dyn) if (dyn[y].obj === objID || dyn[y].slotObj === objID) { paintCubase(activeDevice); return }
            if (cubeHeld && found.bc && found.bc.da === da && (found.bc.obj === objID || found.bc.byObj === objID)) paintCubase(activeDevice)
            return
        }
        var kinds = ['cs', 'bc']
        for (var i = 0; i < 2; i++) {
            var e = found[kinds[i]]
            if (!e || e.da !== da) continue
            if (e.byObj === objID && e.byTag === tag) { paintSSL(activeDevice, am); return }
            if (e.obj !== objID) continue
            for (var k in e.knob) if (e.knob[k] === tag) {
                var v = da.getParameterProcessValue(am, objID, tag)
                ring(activeDevice, parseInt(k, 10), e.invert[k] ? 1 - v : v, bypassed(e, am))
                return
            }
            for (var b in e.key) if (e.key[b] === tag) { paintSSL(activeDevice, am); return }
        }
    }
    var lastRefresh = 0
    da.mOnObjectChange = function (activeDevice, am, objID) {
        if (now() - lastRefresh < 300) return     // inserts changed: rescan, at most ~3x a second
        lastRefresh = now()
        refresh(activeDevice, am)
    }
    da.mOnObjectWillBeRemoved = function (activeDevice, am, objID) {
        delete classCache[objID]
        for (var y in dyn) if (dyn[y].obj === objID || dyn[y].slotObj === objID) delete dyn[y]
        if ((found.cs && found.cs.obj === objID) || (found.bc && found.bc.obj === objID)) {
            found = { cs: null, bc: null }
            mode = 'Cubase'
            subCubase.mAction.mActivate.trigger(am)
        }
    }
}

function ensureDirectAccess(am) {
    if (da) return da
    try { da = host.makeDirectAccess(sel) } catch (e) { da = null; return null }
    wireDirectAccess()
    try { if (da.activate) da.activate(am) } catch (e) { oops('bus_comp.ensureDirectAccess', e) }
    return da
}

