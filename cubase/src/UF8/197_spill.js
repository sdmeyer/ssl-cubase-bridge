// ---- spill: a VCA (or group, or effect) and only what is connected to it, on the strips; and back
// Cubase does it: "Show Channels that are Connected to the First Selected Channel" in the MixConsole, whose visibility
// the strips follow. Back is its visibility undo, and if that changes nothing, Show All. They only work with the
// MixConsole open, and a script can't see whether it is: so when nothing changes, it is brought up and they are given
// again. What counts as a change is the Mixer page's channels, never the UF8's: those also move when it banks.
//   bridge -> script  0x2F <strip, 127: the selected track>   spill it; the spilled one again, or 126: back
//   script -> bridge  0x5E 0 <1 spilled, 0 all back, 2 it didn't work> <the track>
//   UF1 -> bridge -> here: its Spill key (own_commands.js)
var TOKEN_SPILL = 0x7C                           // the bridge's call-back, ~150 ms
var SPILL_WAIT = 8                               // call-backs until nothing seen means nothing happened (~1.2 s)
var spills = [], spillJob = null
function spillVar(id, category, name) {
    var v = surface.makeCustomValueVariable(id)
    try { page.makeCommandBinding(v, category, name) } catch (e) { oops('spill.' + id, e) }
    return v
}
var spillShowVar = spillVar('spillShow', 'Mixer', 'ShowConnected'), spillBackVar = spillVar('spillBack', 'Mixer', 'channelOrganizerUndo')
var spillAllVar = spillVar('spillAll', 'Mixer', 'ShowAll'), spillMixVar = spillVar('spillMix', 'Devices', 'Mixer')

function spillNow() { return chTitle.slice(MIX0, MIX_END).join('\n') }
function spillSay(activeDevice, what, track) { midiOutput.sendMidi(activeDevice, sysex(0x5E, 0, [what].concat(ascii(track, 24)))) }
function spillTell(activeDevice) {
    var s = spills[spills.length - 1]
    spillSay(activeDevice, s ? 1 : 0, s ? s.track : '')
}
function spillSelected() {
    var i = selectedStrip()
    for (var k = MIX0; i < 0 && k < MIX_END; k++) if (mixSel[k] && chTitle[k]) i = k
    return i
}
function spill(activeDevice, i) {
    if (spillJob) return
    checkChannels(activeDevice, true)
    var top = spills[spills.length - 1]
    if (i === 127) i = top ? 126 : spillSelected()
    if (i !== 126 && !(i >= 0 && i < MIX_END && chTitle[i])) return
    if (i === 126 || (top && top.track === chTitle[i])) {
        if (!top) return
        spillJob = { back: true, track: top.track }
    } else {
        spillJob = { back: false, track: chTitle[i], at: Math.max(0, uf8At()) }
        for (var o = MIX0; o < MIX_END; o++) if (mixSel[o] !== (chTitle[o] === chTitle[i])) spillJob.pick = true
        if (spillJob.pick) {                                       // the command goes by the selection: that first
            if (i < 8) selectStrip(activeDevice, i)
            else if (mixStale[i]) setReal(i, REAL.select, 1)
            else if (mixVars[i][MIX_SWITCH + 2]) mixVars[i][MIX_SWITCH + 2].setProcessValue(activeDevice, 1)
        }
    }
    spillJob.was = spillNow()
    spillJob.steps = spillJob.back ? [spillBackVar, spillAllVar, spillMixVar, spillBackVar, spillAllVar] : [spillShowVar, spillMixVar, spillShowVar]
    if (spillJob.pick) spillJob.waits = SPILL_WAIT - 1             // a moment for the selection
    else spillPress(activeDevice)
    bridgeMsg(activeDevice, 0x37, [TOKEN_SPILL])
}
function spillPress(activeDevice) {
    var v = spillJob.steps.shift()
    pressCommand(activeDevice, v)
    spillJob.last = v
    spillJob.waits = v === spillMixVar ? SPILL_WAIT / 2 : 0        // (it opens faster than channels come and go)
}
function spillCallback(activeDevice) {
    var j = spillJob
    if (!j) return
    checkChannels(activeDevice, true)                              // Cubase doesn't say so by itself (183_visibility.js)
    if (j.last && j.last !== spillMixVar && spillNow() !== j.was) {
        var at = 0, old = j.was.split('\n'), how = j.last === spillAllVar ? 'Show All' : j.back ? 'its undo' : 'Show Connected'
        if (j.back) at = (spills.pop() || {}).at || 0              // the UF8 to where it was; a spill: to the first that is new
        else {
            spills.push({ track: j.track, at: j.at, before: j.was, set: null })
            while (at < MIX_N - 1 && chTitle[MIX0 + at] && chTitle[MIX0 + at] === old[at]) at++      // past what stays at the left (its left zone)
            if (!chTitle[MIX0 + at]) at = 0
        }
        if (j.last === spillAllVar) spills = []
        spillJob = null
        try { bridgeMsg(activeDevice, 0x1A, ascii((j.back ? 'spill: back by ' : 'spill: by ') + how, 60)) } catch (e) { oops('spill.log', e) }
        spillTell(activeDevice)
        bankGo(activeDevice, at)
        return
    }
    if (++j.waits >= SPILL_WAIT) {
        if (!j.steps.length) {                                     // it won't: say so, and keep what is known
            spillJob = null
            pressCommand(activeDevice, spillMixVar)                // the MixConsole as it was, open or not
            spillSay(activeDevice, 2, j.back ? '' : j.track)
            return
        }
        spillPress(activeDevice)
    }
    bridgeMsg(activeDevice, 0x37, [TOKEN_SPILL])
}
// from the poll: other channels shown again in Cubase itself: not spilled any more. Whether the track is among those
// left says nothing (Cubase may hide it), nor does a list that is still changing
var spillLast = ''
function spillPoll(activeDevice) {
    var now = spillNow(), still = now === spillLast, top = spills[spills.length - 1]
    spillLast = now
    if (spillJob || bankJob || !top || !still) return
    for (var n = spills.length - 1; n >= 0; n--) if (spills[n].before === now) { spills.length = n; spillTell(activeDevice); return }
    var names = now.split('\n')
    if (!top.set) { top.set = names; return }
    for (var k = 0; k < names.length; k++) if (names[k] && top.set.indexOf(names[k]) < 0) { spills = []; spillTell(activeDevice); return }
}
function ownSpill(activeDevice) { spill(activeDevice, 127) }       // the key's (own_commands.js)
