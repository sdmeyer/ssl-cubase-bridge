// ---- spill: a VCA (or group, or effect) and only what is connected to it, on the strips; and back
// Cubase does it: "Show Channels that are Connected to the First Selected Channel" in the MixConsole, whose visibility
// the strips follow. It works with the MixConsole open, whichever window is in front; a script can't see whether it is
// open, so when nothing changes, it is brought up and the command given again.
// Back: Cubase's "Show All" is never used. The Project window has it as well, it goes to the window that is active in
// Cubase, and what it does there can't be taken back. So first "Hide: Reveal All", which is the MixConsole's alone. When
// that changes nothing, the visibility undo: it too goes to the active window, so the MixConsole is made that one, and
// an undo that changed nothing here is followed by a redo, for the case that it went to the Project window. The
// MixConsole's own command opens it, brings it to the front when it is behind, and closes it when it is in front: after
// one it is in front, or closed and in front after the next.
// What counts as a change is the Mixer page's channels, never the UF8's: those also move when it banks.
//   bridge -> script  0x2F <strip, 127: the selected track>   spill it; the spilled one again, or 126: back
//   script -> bridge  0x5E 0 <1 spilled, 0 all back, 2 it didn't work> <the track>
//   UF1 -> bridge -> here: its Spill key (own_commands.js)
var TOKEN_SPILL = 0x7C                           // the bridge's call-back, ~150 ms
var SPILL_WAIT = 8                               // call-backs until nothing seen means nothing happened (~1.2 s)
var MIX_OPENS = -4                               // and for the MixConsole to open or close: longer, ~1.8 s (it takes its time in a big project)
var spills = [], spillJob = null, spillReveal = true               // Reveal All: until it turns out to do nothing here
function spillVar(id, category, name) {
    var v = surface.makeCustomValueVariable(id)
    try { page.makeCommandBinding(v, category, name) } catch (e) { oops('spill.' + id, e) }
    return v
}
var spillShowVar = spillVar('spillShow', 'Mixer', 'ShowConnected'), spillBackVar = spillVar('spillBack', 'Mixer', 'channelOrganizerUndo')
var spillRedoVar = spillVar('spillRedo', 'Mixer', 'channelOrganizerRedo')      // an undo that went to the Project window: taken back there
var spillAllVar = spillVar('spillAll', 'Mixer', 'Hide: Reveal All'), spillMixVar = spillVar('spillMix', 'Devices', 'Mixer')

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
    spillJob.steps = !spillJob.back ? [spillShowVar, spillShowVar, spillMixVar, spillShowVar, spillMixVar, spillShowVar] :      // (twice: the selection may not have been through)
        (spillReveal ? [spillAllVar] : []).concat(
            [spillMixVar, spillBackVar, spillRedoVar, spillMixVar, spillBackVar, spillRedoVar], spillReveal ? [spillAllVar] : [])
    spillJob.mix = 0
    if (spillJob.pick) spillJob.waits = SPILL_WAIT - 3             // a moment for the selection
    else spillPress(activeDevice)
    bridgeMsg(activeDevice, 0x37, [TOKEN_SPILL])
}
function spillPress(activeDevice) {
    var v = spillJob.steps.shift()
    pressCommand(activeDevice, v)
    spillJob.last = v
    if (v === spillMixVar) spillJob.mix++
    if (v === spillAllVar || v === spillBackVar) spillJob.way = (spillJob.mix ? 'with the MixConsole in front, ' : '') + (v === spillAllVar ? 'Reveal All' : 'its undo')
    spillJob.waits = v === spillRedoVar ? SPILL_WAIT - 1 : v === spillMixVar ? MIX_OPENS : 0
    spillJob.did = (spillJob.did ? spillJob.did + ' ' : '') + (v === spillMixVar ? 'mix' : v === spillBackVar ? 'undo' : v === spillRedoVar ? 'redo' : v === spillAllVar ? 'reveal' : 'show')
}
function spillCallback(activeDevice) {
    var j = spillJob
    if (!j) return
    checkChannels(activeDevice, true)                              // Cubase doesn't say so by itself (183_visibility.js)
    if (j.last && j.last !== spillMixVar && j.last !== spillRedoVar && spillNow() !== j.was) {
        var at = 0, old = j.was.split('\n'), how = j.back ? j.way : 'Show Connected'
        if (j.back) spillReveal = j.last === spillAllVar           // the next time straight to what worked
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
            try { bridgeMsg(activeDevice, 0x1A, ascii('spill: nothing changed by ' + j.did, 100)) } catch (e) { oops('spill.log', e) }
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
