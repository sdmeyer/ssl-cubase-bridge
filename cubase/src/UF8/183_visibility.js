// ---- channels shown or hidden in the MixConsole: Cubase moves the banks at once, but says nothing (no title, color or
// value) until something else happens, a track selected or a value changed. What is read by direct access is right
// already, so names and faders were one channel's and the inserts another's. So at every poll the channel that is really
// in each place is compared with the one Cubase last named there. Where they differ
//   - the Mixer page takes the real one: its name, color and values read, and written, by direct access (mixStale)
//   - Cubase is given that "something else": a value of the selected track written as it is (seen on the Steinberg forum)
var REAL = { write: 4013, read: 4014, select: 4000, volume: 1025, mute: 1027, solo: 1028 }       // the channel's own parameters
var mixStale = []                                // the page's channels Cubase hasn't caught up with
var nudgeFor = '', nudges = 0

function realTitle(i) {                          // the channel in that place: '' none, null: can't be told
    var d = stripAccess(i), id
    if (!d || !gMapping) return null
    try { id = d.getBaseObjectID(gMapping) } catch (e) { return null }
    if (typeof id !== 'number' || id <= 0) return ''
    try { return String(d.getObjectTitle(gMapping, id) || '') || null } catch (e) { return null }
}
function realValue(i, tag) { try { return stripDa[i].getParameterProcessValue(gMapping, stripDa[i].getBaseObjectID(gMapping), tag) } catch (e) { return 0 } }
function setReal(i, tag, v) { try { stripDa[i].setParameterProcessValue(gMapping, stripDa[i].getBaseObjectID(gMapping), tag, v) } catch (e) { oops('visibility.set', e) } }
function realTag(f) {                            // a field of the Mixer page -> the channel's parameter
    return f === 0 ? REAL.volume : f === MIX_SWITCH ? REAL.mute : f === MIX_SWITCH + 1 ? REAL.solo : f === MIX_SWITCH + 2 ? REAL.select :
           f === MIX_AUTO ? REAL.read : f === MIX_AUTO + 1 ? REAL.write : 0
}
function realColour(i) {
    try {
        var c = stripDa[i].getObjectColor(gMapping, stripDa[i].getBaseObjectID(gMapping)), top = Math.max(c[0], c[1], c[2]) > 1 ? 255 : 1
        if (typeof c[0] === 'number') chRgb[i] = [Math.round(c[0] / top * 127), Math.round(c[1] / top * 127), Math.round(c[2] / top * 127)]
    } catch (e) { return }                       // an older Cubase: with its next word
}
function mixReal(activeDevice, i) {
    var fields = [0, MIX_SWITCH, MIX_SWITCH + 1, MIX_SWITCH + 2, MIX_AUTO, MIX_AUTO + 1]
    for (var f = 0; f < fields.length; f++) {
        var tag = realTag(fields[f]), t = ''
        if (!f) try { t = String(stripDa[i].getParameterDisplayValue(gMapping, stripDa[i].getBaseObjectID(gMapping), tag)) } catch (e) { t = '' }
        var v = realValue(i, tag)
        if (tag === REAL.select) mixSel[i] = v > 0.5
        mixValue(activeDevice, i, fields[f], { v: v, t: t })
    }
}
function checkChannels(activeDevice, pageToo) {  // true: something has moved that Cubase hasn't said
    var late = false, now = []
    for (var i = 0; i < (pageToo ? MIX_END : 8); i++) {
        var real = realTitle(i), said = i < 8 ? chTitle[i] || '' : chActive[i] === false ? '' : mixTitle[i] || ''
        now.push(real)
        if (real === null || real === said) { if (i >= MIX0) mixStale[i] = false; continue }
        late = true
        if (i < MIX0) continue
        mixStale[i] = true
        if (chTitle[i] !== real) {
            if (real) realColour(i)
            mixNow(activeDevice, i, real)
        }
        if (real) mixReal(activeDevice, i)
    }
    if (late) nudge(activeDevice, now.join('\n'))
    return late
}
function nudge(activeDevice, what) {
    if (what !== nudgeFor) { nudgeFor = what; nudges = 0 }
    if (++nudges > 4) return                     // it won't: the page goes on by direct access
    if (nudges === 4) {                          // a last try: the UF8's bank one on and back
        pressCommand(activeDevice, shiftRightVar); pressCommand(activeDevice, shiftLeftVar)
        return
    }
    lastOwnWrite = new Date().getTime()
    try {
        var d = ensureDirectAccess(), id = d ? d.getBaseObjectID(gMapping) : 0
        if (!(id > 0)) { d = stripAccess(0); id = d.getBaseObjectID(gMapping) }
        d.setParameterProcessValue(gMapping, id, REAL.write, d.getParameterProcessValue(gMapping, id, REAL.write))
    } catch (e) { oops('visibility.nudge', e) }
}
// Sometimes the banks don't move either (after an undo or Show All in the MixConsole, seen on a screen recording): then
// nothing here differs and nothing is nudged. So a command that shows or hides channels asks Cubase itself which it shows
// (null: this Cubase can't say), and wakes the banks until they follow.
var consoleDa
function shownChannels() {
    if (!gMapping) return null
    if (consoleDa === undefined) {
        try { consoleDa = host.makeDirectAccess(host.mMixConsole) } catch (e) { consoleDa = null }
        try { if (consoleDa && consoleDa.activate) consoleDa.activate(gMapping) } catch (e) { oops('visibility.console', e) }
    }
    if (!consoleDa) return null
    var out = []
    try {
        var base = consoleDa.getBaseObjectID(gMapping), n = consoleDa.getNumberOfChildObjects(gMapping, base)
        for (var k = 0; k < n; k++) {
            var id = consoleDa.getChildObjectID(gMapping, base, k)
            if (consoleDa.isMixerChannelVisible(gMapping, id)) out.push(id)
        }
    } catch (e) { return null }
    return n > 0 ? out.join(' ') : null
}
function rewrite(d, tag) {
    var id = d ? d.getBaseObjectID(gMapping) : 0
    if (id > 0) d.setParameterProcessValue(gMapping, id, tag, d.getParameterProcessValue(gMapping, id, tag))
}
function wake(activeDevice, n) {                 // one way after the other, each leaving things as they are
    lastOwnWrite = new Date().getTime()
    try {
        if (n % 4 === 3) { pressCommand(activeDevice, shiftRightVar); pressCommand(activeDevice, shiftLeftVar) }
        else rewrite(n % 4 === 1 ? stripAccess(0) : ensureDirectAccess(), n % 4 === 2 ? REAL.select : REAL.write)
    } catch (e) { return }                       // a channel without that one: the next way
}
