// ---- PAN on stereo tracks with Cubase's Stereo Combined Panner
// Cubase's pan value only moves the combined panner's left edge, so on those strips the
// script takes the V-Pot over (the bridge sends its turns as SysEx 10, see SysEx 3B):
// turning moves the whole stereo image left / right, keeping its width; a push switches
// the V-Pot to the width (and back). The strip shows both edges ("L50 R50"); in width
// mode "W 60%". Each strip reads its panner through its own direct access.
var TAG_PAN_L = 4201, TAG_PAN_R = 4204, TAG_STEREO_MODE = 4302
var stripDa = [], panObj = [], combined = [], widthMode = [], panStale = [], panMask = -1, panPolls = 0
var potText = [], potValue = [], panBack = []     // Cubase's own pan readout, for when a combined panner goes
function panActive() { return vpotMode === 'Pan' && !flipOn && !qcView && !fxView && !layer2 && !csView }
function combinedHere(i) { return !!combined[i] && panActive() }
function stripAccess(i) {
    if (stripDa[i] === undefined) {
        try { stripDa[i] = host.makeDirectAccess(strips[i].ch) } catch (e) { stripDa[i] = null }
        try { if (stripDa[i] && stripDa[i].activate) stripDa[i].activate(gMapping) } catch (e) { oops('combined_panner.stripAccess', e) }
        try { if (stripDa[i]) stripDa[i].mOnParameterChange = mixParamChanged } catch (e) { oops('combined_panner.stripAccess.2', e) }   // the app's Mixer: values at once
    }
    return stripDa[i]
}
function findPanner(i) {
    var d = stripAccess(i), am = gMapping
    if (!d || !am) return -1
    try {
        var base = d.getBaseObjectID(am), n = d.getNumberOfChildObjects(am, base)
        for (var k = 0; k < n; k++) {
            var id = d.getChildObjectID(am, base, k)
            if (!/panner/i.test(String(d.getObjectTitle(am, id) || ''))) continue
            try { d.getParameterProcessValue(am, id, TAG_PAN_R); return id } catch (e) { oops('combined_panner.findPanner', e) }
        }
    } catch (e) { oops('combined_panner.findPanner.2', e) }
    return -1
}
// where the strip's sends go: each slot of the channel's Sends has its bus as a parameter (0, "No Bus": none)
// once, in the bridge's log: how many sends the script may use, and how many the channel shows
var sendsLogged = false
function logSends(activeDevice, seen) {
    if (sendsLogged) return
    sendsLogged = true
    try { bridgeMsg(activeDevice, 0x1A, ascii('sends: ' + SENDS + ' for the script, ' + seen + ' on the channel', 110)) } catch (e) { oops('combined_panner.logSends', e) }
}
var TAG_SEND_OUT = 4099, sendObjs = [], destRead = []
function readDests(activeDevice, i) {
    var d = chTitle[i] ? stripAccess(i) : null, am = gMapping
    if (!d || !am) return
    try {
        var base = d.getBaseObjectID(am), c = sendObjs[i], changed = false
        if (!c || c.base !== base) {
            c = { base: base, slots: null }
            for (var k = 0, n = d.getNumberOfChildObjects(am, base); k < n && !c.slots; k++) {
                var id = d.getChildObjectID(am, base, k)
                if (!/^sends$/i.test(String(d.getObjectTitle(am, id) || ''))) continue
                c.slots = []
                for (var s = 0, m = Math.min(16, d.getNumberOfChildObjects(am, id)); s < m; s++) c.slots.push(d.getChildObjectID(am, id, s))
            }
            sendObjs[i] = c
        }
        if (!c.slots) { destRead[i] = false; return }
        logSends(activeDevice, c.slots.length)
        for (var sn = 0; sn < (i < 8 ? SENDS : 8); sn++) {        // the app's Mixer shows eight
            var slot = c.slots[sn], dest = ''
            if (slot !== undefined && d.getParameterProcessValue(am, slot, TAG_SEND_OUT) > 0)
                dest = String(d.getParameterDisplayValue(am, slot, TAG_SEND_OUT) || '')
            if (/^no bus$/i.test(dest)) dest = ''
            var list = sendDest[sn] || (sendDest[sn] = [])
            if ((list[i] || '') !== dest) changed = true
            list[i] = dest
        }
        destRead[i] = true
        if (!changed) return
        if (i < 8) { if (sendMode()) paintSendStrip(activeDevice, i) }
        else if (mixOn) mixDests(activeDevice, i)
    } catch (e) { sendObjs[i] = null; destRead[i] = false; oops('combined_panner.readDests', e) }
}
function checkPanner(i) {
    panStale[i] = false
    panObj[i] = chTitle[i] ? findPanner(i) : -1
    var was = combined[i], mode = ''
    if (panObj[i] >= 0) try { mode = String(stripDa[i].getParameterDisplayValue(gMapping, panObj[i], TAG_STEREO_MODE)) } catch (e) { oops('combined_panner.checkPanner', e) }
    combined[i] = panObj[i] >= 0 && /combined/i.test(mode)
    if (!combined[i]) widthMode[i] = false
    if (was && !combined[i]) panBack[i] = true          // e.g. now a balance panner: show Cubase's readout again
    return combined[i] !== was
}
function panEdges(i) {
    var d = stripDa[i], am = gMapping
    return { l: d.getParameterProcessValue(am, panObj[i], TAG_PAN_L), r: d.getParameterProcessValue(am, panObj[i], TAG_PAN_R),
             lt: String(d.getParameterDisplayValue(am, panObj[i], TAG_PAN_L)), rt: String(d.getParameterDisplayValue(am, panObj[i], TAG_PAN_R)) }
}
// one edge: a signed amount, -100 (hard left) .. +100 (hard right), C at the centre
function edgeText(v) {
    var n = Math.round((v - 0.5) * 200)
    return n < 0 ? String(n) : n > 0 ? '+' + n : 'C'
}
function fullWidth(e) { return Math.min(e.l, e.r) < 0.005 && Math.max(e.l, e.r) > 0.995 }
// laid out like the UF1: "Pan          -30 +50" ("-30 C", "C +20"; just "Pan" at full
// width), width mode "Width            60%". 19 characters, drawn as is on the value line.
function lineOf(label, val) { return label + new Array(Math.max(1, 19 - label.length - val.length) + 1).join(' ') + val }
function panText(e, i) {
    if (widthMode[i]) return lineOf('Width', Math.round(Math.abs(e.r - e.l) * 100) + '%')
    return lineOf('Pan', fullWidth(e) ? '' : edgeText(e.l) + ' ' + edgeText(e.r))
}
function paintPan(activeDevice, i) {
    if (!combinedHere(i)) return
    var e
    try { e = panEdges(i) } catch (err) { panStale[i] = true; return }
    // one segment: the image's centre, or in width mode the width, 0% hard left .. 100% hard right
    var ring = widthMode[i] ? Math.abs(e.r - e.l) : (e.l + e.r) / 2
    send(activeDevice, 'ring' + i, sysex(0x06, i, [Math.round(ring * 127), 1]))
    send(activeDevice, 'low' + i, sysex(0x03, i, ascii(panText(e, i), 19)))
}
function panTurn(activeDevice, i, d) {
    var e
    try { e = panEdges(i) } catch (err) { return }
    var step = (shiftHeld ? 0.002 : 0.01) * d, l = e.l, r = e.r
    if (widthMode[i]) {                       // width about the centre, kept inside the field
        var c = (l + r) / 2, w = Math.max(0, Math.min(1, Math.abs(r - l) + 2 * step))
        w = Math.min(w, 2 * Math.min(c, 1 - c))
        var flip = r < l
        l = c - (flip ? -w : w) / 2; r = c + (flip ? -w : w) / 2
    } else {                                  // move the image, keeping its width
        step = Math.max(-Math.min(l, r), Math.min(1 - Math.max(l, r), step))
        l += step; r += step
    }
    try {
        stripDa[i].setParameterProcessValue(gMapping, panObj[i], TAG_PAN_L, l)
        stripDa[i].setParameterProcessValue(gMapping, panObj[i], TAG_PAN_R, r)
    } catch (err) { oops('combined_panner.panTurn', err) }
    paintPan(activeDevice, i)
}
// width mode of the selected track's strip is shared with the UF1's pot (they mirror)
function setWidthMode(activeDevice, i, on, fromUF1) {
    widthMode[i] = !!on
    if (!fromUF1 && i === selectedStrip()) bridgeMsg(activeDevice, 0x3D, [on ? 1 : 0])
    paintPan(activeDevice, i)
}
function panReset(activeDevice, i) {
    try {
        stripDa[i].setParameterProcessValue(gMapping, panObj[i], TAG_PAN_L, 0)
        stripDa[i].setParameterProcessValue(gMapping, panObj[i], TAG_PAN_R, 1)
    } catch (e) { oops('combined_panner.panReset', e) }
}
// tell the bridge which strips' V-Pot turns come here (SysEx 3B <mask lo> <mask hi>)
function panRoute(activeDevice, repaint) {
    var mask = 0
    for (var i = 0; i < 8; i++) if (csView ? !!csWhich(i) : combinedHere(i)) mask |= 1 << i   // V-Pots the script drives
    if (mask !== panMask) {
        panMask = mask
        bridgeMsg(activeDevice, 0x3B, [mask & 0x7F, mask >> 7])
        repaint = true
    }
    if (repaint) for (var j = 0; j < 8; j++) paintPan(activeDevice, j)
}
// the bridge's poll (~3 a second): new tracks on the strips, the panner type changed,
// or the panner moved with the mouse
// the mixer channel number of each strip, top left of its colour bar (as the UF1's), and the
// channel's type (AUDIO, INST, BUS, FX, INPUT, OUTPUT) for the colour bar's text
var typeOf = []                              // strip -> { obj, type }
function isInput(i) { return !!(typeOf[i] && typeOf[i].title === chTitle[i] && typeOf[i].type === 'INPUT') }
// the strip's colour; input channels have none in Cubase: grey (SSL's "White" cell)
function sendColour(activeDevice, i) {
    var c = chRgb[i] || [0, 0, 0], on = chActive[i] ? 1 : 0
    if (isInput(i) && c[0] + c[1] + c[2] < 20) { c = [64, 64, 64]; on = 1 }
    send(activeDevice, 'col' + i, sysex(0x02, i, c.concat([on])))
}
function numberAndType(i) {
    var n = '', t = '', d = chTitle[i] ? stripAccess(i) : null
    if (d && gMapping) {
        try {
            var obj = d.getBaseObjectID(gMapping)
            if (!typeOf[i] || typeOf[i].obj !== obj || typeOf[i].title !== chTitle[i])
                typeOf[i] = { obj: obj, title: chTitle[i], type: PluginRoles.channelType(d, gMapping) }
            t = typeOf[i].type
            // Cubase's own track number (its index already counts from 1: the first track = 1;
            // the Stereo Out reads -1); input and output channels carry none, as in the MixConsole
            var idx = d.getMixerChannelIndex(gMapping, obj)
            if ((i >= MIX0 || chActive[i] !== false) && t !== 'INPUT' && t !== 'OUTPUT' && idx >= 1) n = String(idx)
        } catch (e) { oops('combined_panner.stripNumbers', e) }
    }
    return [n, t]
}
function stripNumbers(activeDevice) {
    for (var i = 0; i < 8; i++) {
        var nt = numberAndType(i)
        send(activeDevice, 'num' + i, sysex(0x3E, i, ascii(nt[0], 3)))
        send(activeDevice, 'type' + i, sysex(0x3F, i, ascii(nt[1], 7)))
        sendColour(activeDevice, i)
    }
}
function panPoll(activeDevice) {
    panPolls++
    stripNumbers(activeDevice)
    var changed = false
    for (var i = 0; i < 8; i++) if (panStale[i] || panPolls % 3 === 0) {
        if (sendMode()) readDests(activeDevice, i)
        changed = checkPanner(i) || changed
    }
    panRoute(activeDevice, changed)
    if (!changed) for (var j = 0; j < 8; j++) paintPan(activeDevice, j)
    for (var b = 0; b < 8; b++) if (panBack[b]) {
        panBack[b] = false
        if (!panActive() || combinedHere(b)) continue
        if (potText[b] !== undefined) send(activeDevice, 'low' + b, sysex(0x03, b, ascii(potText[b], 7)))
        if (potValue[b] !== undefined) send(activeDevice, 'ring' + b, sysex(0x06, b, [Math.round(potValue[b] * 127)]))
    }
    csPoll(activeDevice)
}


