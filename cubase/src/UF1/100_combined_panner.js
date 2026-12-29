// ---- the pot on a Stereo Combined Panner: the same as the selected track's UF8 V-Pot.
// Cubase's pan value only reaches the panner's left edge, so the script reads and writes
// both edges; the bridge sends the pot's turns here as SysEx 18 while this is on (we tell
// it with SysEx 18 <0|1>). Turn = move the image (keeping its width); push = width mode
// (turn = width), shared with the UF8 strip (SysEx 1A out, 19 in); SHIFT + push = centre
// and full width. Display: "-30 +50" (nothing at full width), or "Width 60%".
var TAG_PAN_L = 4201, TAG_PAN_R = 4204, TAG_STEREO_MODE = 4302
var selPanObj = -1, selCombined = false, potSx = -1, panPolls = 0, potWidth = false
function widthActive() { return selCombined && !pointOn && !masterMode && !flipOn }
function selPanCheck() {
    selPanObj = -1; selCombined = false
    if (!ensureDirectAccess() || !gMapping) return
    try {
        var am = gMapping, base = da.getBaseObjectID(am), n = da.getNumberOfChildObjects(am, base)
        for (var k = 0; k < n; k++) {
            var id = da.getChildObjectID(am, base, k)
            if (!/panner/i.test(String(da.getObjectTitle(am, id) || ''))) continue
            try { da.getParameterProcessValue(am, id, TAG_PAN_R) } catch (e) { continue }
            selPanObj = id
            selCombined = /combined/i.test(String(da.getParameterDisplayValue(am, id, TAG_STEREO_MODE)))
            return
        }
    } catch (e) { oops('combined_panner.selPanCheck', e) }
}
function widthRoute(activeDevice) {
    var on = widthActive() ? 1 : 0
    if (on !== potSx) {
        potSx = on
        midiOutput.sendMidi(activeDevice, sysex(0x18, [on]))
        if (!on) {                         // the pan line and bar back
            if (!pointOn) send(activeDevice, 'line', sysex(0x03, ascii(panLine, 19)))
            if (panBar) send(activeDevice, 'bar', panBar)
        }
    }
    if (on) paintWidth(activeDevice)
}
function edges() {
    return { l: da.getParameterProcessValue(gMapping, selPanObj, TAG_PAN_L), r: da.getParameterProcessValue(gMapping, selPanObj, TAG_PAN_R) }
}
function edgeText(v) { var n = Math.round((v - 0.5) * 200); return n < 0 ? String(n) : n > 0 ? '+' + n : 'C' }
function lineOf(label, val) { return label + new Array(Math.max(1, 19 - label.length - val.length) + 1).join(' ') + val }
function paintWidth(activeDevice) {
    var e
    try { e = edges() } catch (err) { return }
    var w = Math.abs(e.r - e.l), full = Math.min(e.l, e.r) < 0.005 && Math.max(e.l, e.r) > 0.995
    if (potWidth) {
        send(activeDevice, 'line', sysex(0x03, ascii(lineOf('Width', Math.round(w * 100) + '%'), 19)))
        send(activeDevice, 'bar', sysex(0x05, [Math.round(w * 127), 0]))
    } else {
        send(activeDevice, 'line', sysex(0x03, ascii(lineOf('Pan', full ? '' : edgeText(e.l) + ' ' + edgeText(e.r)), 19)))
        send(activeDevice, 'bar', sysex(0x05, [Math.round((e.l + e.r) / 2 * 127), 1]))
    }
}
function widthTurn(activeDevice, d) {
    if (!widthActive()) return
    var e
    try { e = edges() } catch (err) { return }
    var step = (shiftHeld ? 0.002 : 0.01) * d, l = e.l, r = e.r
    if (potWidth) {                        // width about the image's centre, kept inside the field
        var c = (l + r) / 2, flip = r < l, w = Math.max(0, Math.min(1, Math.abs(r - l) + 2 * step))
        w = Math.min(w, 2 * Math.min(c, 1 - c))
        l = c - (flip ? -w : w) / 2; r = c + (flip ? -w : w) / 2
    } else {                               // move the image, keeping its width
        step = Math.max(-Math.min(l, r), Math.min(1 - Math.max(l, r), step))
        l += step; r += step
    }
    try {
        da.setParameterProcessValue(gMapping, selPanObj, TAG_PAN_L, l)
        da.setParameterProcessValue(gMapping, selPanObj, TAG_PAN_R, r)
    } catch (err) { oops('combined_panner.widthTurn', err) }
    paintWidth(activeDevice)
}
onPress['Pot Push'] = function (activeDevice) {
    if (!widthActive()) return
    if (shiftHeld) {                       // SHIFT + push: centre, full width
        try {
            da.setParameterProcessValue(gMapping, selPanObj, TAG_PAN_L, 0)
            da.setParameterProcessValue(gMapping, selPanObj, TAG_PAN_R, 1)
        } catch (e) { oops('combined_panner.widthTurn.2', e) }
    } else {
        potWidth = !potWidth
        midiOutput.sendMidi(activeDevice, sysex(0x1A, [potWidth ? 1 : 0]))   // the UF8 strip follows
    }
    paintWidth(activeDevice)
}

// track number, via direct access. Created on page activation, never at load
// time: makeDirectAccess during script load makes Cubase log
// "DukValue is uninitialized".
var da = null
function ensureDirectAccess() {
    if (!da) {
        try { da = host.makeDirectAccess(sel) } catch (e) { da = null }
        if (da) {
            da.mOnParameterChange = function (activeDevice, am, objID, tag) {
                gMapping = am
                if (pendingSynth) synthCheck(activeDevice)
                pointHeard(activeDevice, objID, tag)
                if (eqSrc && objID === eqSrc.obj) eqSend(activeDevice)
                else if (eqPending || tag === 4098 || tag === PluginRoles.TAG_SLOT_BYPASS || tag === PluginRoles.TAG_SLOT_TYPE) eqCheck(activeDevice)
                if (synthOn && objID === synthObj)
                    for (var i = 0; i < 4; i++) if (synthFour[i] && synthFour[i].param.tag === tag) paintSynthPot(activeDevice, i)
            }
            da.mOnObjectChange = function (activeDevice, am, objID) {
                gMapping = am
                if (pendingSynth) synthCheck(activeDevice)
                eqCheck(activeDevice)           // an insert added, swapped or removed
            }
            da.mOnObjectWillBeRemoved = function (activeDevice, am, objID) {
                for (var k in synthCache) if (parseInt(k, 10) === objID) delete synthCache[k]
                if (touched && touched.obj === objID) touched = null
                if (objID === synthObj) { synthBase = -1; pendingSynth = true }
                for (var e in eqCls) if (parseInt(e, 10) === objID) delete eqCls[e]
                if (eqSrc && objID === eqSrc.obj) { eqSrc = null; eqPending = true }
            }
        }
    }
    return da
}
function trackNumber(activeDevice, am) {
    if (!da) return
    // Cubase's own track number (the index counts from 1); inputs and outputs carry none
    if (shown.sel.type === 'INPUT' || shown.sel.type === 'OUTPUT') { send(activeDevice, 'num', sysex(0x06, [])); return }
    try {
        var idx = da.getMixerChannelIndex(am, da.getBaseObjectID(am))
        send(activeDevice, 'num', sysex(0x06, idx >= 1 ? ascii(String(idx), 3) : []))
    } catch (e) { oops('combined_panner.trackNumber', e) }
}

// the clock (whatever format Cubase's primary time display is in)
var tt = host.mTransport.mTimeDisplay
if (tt && tt.mPrimary && tt.mPrimary.mTransportLocator) {
    tt.mPrimary.mTransportLocator.mOnChange = function (activeDevice, am, time, format) {
        var t = String(time).replace(/\s+/g, '')
        if (activeDevice.getState('tc') === t) return
        activeDevice.setState('tc', t)
        midiOutput.sendMidi(activeDevice, sysex(0x08, ascii(t, 16)))
    }
}

page.mOnActivate = function (activeDevice, am) {
    gMapping = am
    midiOutput.sendMidi(activeDevice, sysex(0x7E, ascii(SCRIPT_ID, 16)))      // which build this is
    // SOLO, CUT, fader and pan live in the "Selected track" sub-page; make sure
    // it is the active one (it wasn't always, and those keys went dead and dark)
    showStrip(am)
    try { zonePlain.mAction.mActivate.trigger(am) } catch (e) { oops('combined_panner.page.mOnActivate', e) }
    ensureDirectAccess()
    for (var i = 0; i < LAMPS.length; i++) lamp(activeDevice, LAMPS[i], FOLLOW[LAMPS[i]] ? 3 : 1)
    paintZoneLamps(activeDevice)
    lamp(activeDevice, 'Nav Centre', navZoomMode ? 2 : 1)
    paintSoftKeys(activeDevice)
    paintStrip(activeDevice, am)
    if (!synthOn) send(activeDevice, 'hdr', sysex(0x0B, ascii('CUBASE|QUICK CONTROLS', 40)))
    showJog(activeDevice)
    synthCheck(activeDevice)
    trackNumber(activeDevice, am)
}
