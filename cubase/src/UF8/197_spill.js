// ---- spill: a VCA (or group, or effect) and only what is connected to it, on the strips; and back
// Cubase does it: "Show Channels that are Connected to the First Selected Channel" in the MixConsole, whose visibility
// the strips follow. It works with the MixConsole open, whichever window is in front; a script can't see whether it is
// open, so when nothing changes, it is brought up and the command given again.
// Back: the visibility undo, or Show All when that does nothing. Those two the Project window has as well, and they go to
// the window that is active in Cubase. No command makes the MixConsole that one while another app is in front, so the
// bridge does it (services/cubase_window.py) and says whether it is. If it is: undo, Show All. If that can't be told
// (no permission, not a Mac): the undo, each followed by a redo in case it went to the Project window, never Show All,
// which can't be taken back there.
// What counts as a change is the Mixer page's channels, never the UF8's: those also move when it banks.
//   bridge -> script  0x2F <strip, 127: the selected track>   spill it; the spilled one again, or 126: back
//                    124: the MixConsole is the active window, 123: can't be told, 125: open it
//   script -> bridge  0x5E 0 <1 spilled, 0 all back, 2 it didn't work, 3 the MixConsole to the front, please,
//                               4 the focus once away from it and back: Cubase wakes up> <the track>
//   UF1 -> bridge -> here: its Spill key (own_commands.js)
var TOKEN_SPILL = 0x7C                           // the bridge's call-back, at once: ~30 ms
// how long nothing seen means nothing happened, in ms: Cubase says itself which channels it shows (183_visibility.js), so a
// moment does; where it can't say, the banks have to follow first
var SPILL_KNOWS = 350, SPILL_GUESS = 1200
var SPILL_PICK = 300                             // at most, for Cubase to take the selection
var SPILL_OPENS = 1800                           // for the MixConsole to open or close, in a big project
var SPILL_FRONT = 13000                          // for the bridge to answer that the MixConsole is in front
var spills = [], spillJob = null
function spillVar(id, category, name) {
    var v = surface.makeCustomValueVariable(id)
    try { page.makeCommandBinding(v, category, name) } catch (e) { oops('spill.' + id, e) }
    return v
}
var spillShowVar = spillVar('spillShow', 'Mixer', 'ShowConnected'), spillBackVar = spillVar('spillBack', 'Mixer', 'channelOrganizerUndo')
var spillRedoVar = spillVar('spillRedo', 'Mixer', 'channelOrganizerRedo')      // an undo that went to the Project window: taken back there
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
function spillClock() { return new Date().getTime() }
function spillPicked(track) {                      // the channel spilled is the one selected, and the only one
    for (var i = MIX0, n = 0; i < MIX_END; i++) if (mixSel[i]) { if (chTitle[i] !== track) return false; n++ }
    return n > 0
}
function spill(activeDevice, i) {
    if (i === 125) { pressCommand(activeDevice, spillMixVar); return }
    if (i === 124 || i === 123) { spillFronted(activeDevice, i === 124); return }
    if (spillJob) return
    checkChannels(activeDevice, true)
    var top = spills[spills.length - 1]
    if (i === 127) i = top ? 126 : spillSelected()
    if (i !== 126 && !(i >= 0 && i < MIX_END && chTitle[i])) return
    if (i === 126 || (top && top.track === chTitle[i])) {
        if (!top) return
        spillJob = { back: true, track: top.track, t: spillClock() }
    } else {
        spillJob = { back: false, track: chTitle[i], at: Math.max(0, uf8At()), t: spillClock() }
        for (var o = MIX0; o < MIX_END; o++) if (mixSel[o] !== (chTitle[o] === chTitle[i])) spillJob.pick = true
        if (spillJob.pick) {                                       // the command goes by the selection: that first
            if (i < 8) selectStrip(activeDevice, i)
            else if (mixStale[i]) setReal(i, REAL.select, 1)
            else if (mixVars[i][MIX_SWITCH + 2]) mixVars[i][MIX_SWITCH + 2].setProcessValue(activeDevice, 1)
        }
    }
    spillJob.was = spillNow()
    spillJob.shown = shownChannels()
    spillJob.wakes = 0
    spillJob.until = spillClock() + SPILL_PICK
    spillJob.steps = spillJob.back ? [] : [spillShowVar]
    spillJob.mix = 0
    if (spillJob.back) { if (!spillThere()) spillAsk(activeDevice) }
    else if (!spillJob.pick) spillPress(activeDevice)
    bridgeMsg(activeDevice, 0x37, [TOKEN_SPILL])
}
function spillThere() {                            // every channel is back already, seen here or not
    var top = spills[spills.length - 1]
    spillJob.there = !!top && spillBefore(top)
    return spillJob.there
}
function spillBefore(s) {                          // what is shown is what was before that spill: by Cubase's own word, if it gives one
    var shown = shownChannels()
    return shown !== null && s.shown !== null ? shown === s.shown : spillNow() === s.before
}
function spillAsk(activeDevice) {                  // the bridge: the MixConsole to the front
    spillJob.asked = true
    spillJob.until = spillClock() + SPILL_FRONT
    spillJob.did = (spillJob.did ? spillJob.did + ' ' : '') + 'front'
    spillSay(activeDevice, 3, '')
}
function spillFronted(activeDevice, sure) {        // its answer
    var j = spillJob
    if (!j || !j.asked || j.answered) return
    j.answered = true
    j.did += sure ? '(yes)' : '(no)'
    j.sure = sure
    if (j.back && spillThere()) return
    j.steps = !j.back ? (sure ? [spillShowVar, spillShowVar] : [spillMixVar, spillShowVar, spillMixVar, spillShowVar]) :
        sure ? [spillBackVar, spillAllVar] : [spillBackVar, spillRedoVar, spillMixVar, spillBackVar, spillRedoVar, spillMixVar, spillBackVar, spillRedoVar]
    if (j.back) spillPress(activeDevice)
    else j.until = spillClock() + (j.shown === null ? 300 : 0)      // (a new focus alone may show that it had worked)
}
function spillPress(activeDevice) {
    var v = spillJob.steps.shift()
    pressCommand(activeDevice, v)
    spillJob.last = v
    if (v === spillMixVar) spillJob.mix++
    if (v === spillAllVar || v === spillBackVar) spillJob.way = (spillJob.sure ? 'with the MixConsole in front, ' : '') + (v === spillAllVar ? 'Show All' : 'its undo')
    spillJob.until = spillClock() + (v === spillRedoVar ? 100 : v === spillMixVar ? SPILL_OPENS : spillJob.shown === null ? SPILL_GUESS : SPILL_KNOWS)
    spillJob.did = (spillJob.did ? spillJob.did + ' ' : '') + (v === spillMixVar ? 'mix' : v === spillBackVar ? 'undo' : v === spillRedoVar ? 'redo' : v === spillAllVar ? 'all' : 'show')
}
function spillDone(activeDevice, told) {           // told: the strips here follow already
    var j = spillJob, at = 0, old = j.was.split('\n'), how = j.back ? j.way || 'itself, before' : 'Show Connected'
    if (j.back) at = (spills.pop() || {}).at || 0                  // the UF8 to where it was; a spill: to the first that is new
    else {
        spills.push({ track: j.track, at: j.at, before: j.was, shown: j.shown, set: null })
        while (told && at < MIX_N - 1 && chTitle[MIX0 + at] && chTitle[MIX0 + at] === old[at]) at++      // past what stays at the left (its left zone)
        if (!chTitle[MIX0 + at]) at = 0
    }
    if (j.last === spillAllVar) spills = []
    spillJob = null
    how += ', ' + (spillClock() - j.t) + ' ms' + (told ? '' : ', but the banks have not moved')
    try { bridgeMsg(activeDevice, 0x1A, ascii((j.back ? 'spill: back by ' : 'spill: by ') + how, 100)) } catch (e) { oops('spill.log', e) }
    spillTell(activeDevice)
    bankGo(activeDevice, at)
}
function spillCallback(activeDevice) {
    var j = spillJob, t = spillClock()
    if (!j) return
    var sent = j.last && j.last !== spillMixVar && j.last !== spillRedoVar, top = spills[spills.length - 1]
    var shown = sent && j.shown !== null ? shownChannels() : null, did = j.there || (shown !== null && shown !== j.shown)
    if (did || j.shown === null || j.asked) checkChannels(activeDevice, true)      // (reads every name: only when there may be news)
    var now = spillNow()
    if ((sent && now !== j.was) || (j.there && (now !== j.was || (top && now === top.before)))) { spillDone(activeDevice, true); return }
    if (did) {                                                     // Cubase has done it; the banks are behind: no more commands
        if (!j.did0) { j.did0 = t; j.woke = 0 }
        if (t - j.did0 > 2500) { spillDone(activeDevice, false); return }
        if (t - j.woke >= 60) { wake(activeDevice, j.wakes++); j.woke = t }
        if (!j.focus && t - j.did0 > 400) { j.focus = true; spillSay(activeDevice, 4, '') }
    } else if (!j.last && !j.asked && spillPicked(j.track)) spillPress(activeDevice)      // selected: no need to wait longer
    else if (t >= j.until) {
        if (sent && j.shown === null && j.sure && j.awake !== j.did) {         // can't be told: a look with a new focus before anything else is sent
            j.awake = j.did
            j.until = t + 600
            spillSay(activeDevice, 4, '')
        } else if (!j.steps.length && !j.asked) spillAsk(activeDevice)
        else if (!j.steps.length && !j.answered) spillFronted(activeDevice, false)      // an older bridge, or none that can
        else if (!j.steps.length) {                                // it won't: say so, and keep what is known
            spillJob = null
            try { bridgeMsg(activeDevice, 0x1A, ascii('spill: nothing changed by ' + j.did + (j.shown === null ? ' (and Cubase does not say)' : ''), 120)) } catch (e) { oops('spill.log', e) }
            spillSay(activeDevice, 2, j.back ? '' : j.track)
            return
        } else spillPress(activeDevice)
    } else if (sent && j.shown === null && t - (j.woke || 0) >= 150) { wake(activeDevice, j.wakes++); j.woke = t }
    bridgeMsg(activeDevice, 0x37, [TOKEN_SPILL])
}
// from the poll: other channels shown again in Cubase itself: not spilled any more. Whether the track is among those
// left says nothing (Cubase may hide it), nor does a list that is still changing
var spillLast = ''
function spillPoll(activeDevice) {
    var now = spillNow(), still = now === spillLast, top = spills[spills.length - 1]
    spillLast = now
    if (spillJob || bankJob || !top || !still) return
    for (var n = spills.length - 1; n >= 0; n--) if (spills[n].before === now && spillBefore(spills[n])) { spills.length = n; spillTell(activeDevice); return }
    var names = now.split('\n')
    if (!top.set) { top.set = names; return }
    for (var k = 0; k < names.length; k++) if (names[k] && top.set.indexOf(names[k]) < 0) { spills = []; spillTell(activeDevice); return }
}
function ownSpill(activeDevice) { spill(activeDevice, 127) }       // the key's (own_commands.js)
