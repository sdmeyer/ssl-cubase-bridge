// ---- spill: a VCA (or group, or effect) and only what is connected to it, on the strips; and back
// Cubase does it: "Show Channels that are Connected to the First Selected Channel" in the MixConsole, whose visibility
// the strips follow; back is its visibility undo. Both only work with the MixConsole open, and a script can't see whether
// it is: so when nothing changes, the MixConsole is brought up and the command given once more.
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
var spillMixVar = spillVar('spillMix', 'Devices', 'Mixer')

function spillNow() { return chTitle.slice(0, MIX_END).join('\n') }      // the UF8's channels and the Mixer page's
function spillAll() { return chTitle.slice(MIX0, MIX_END).join('\n') }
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
            else if (mixVars[i][MIX_SWITCH + 2]) mixVars[i][MIX_SWITCH + 2].setProcessValue(activeDevice, 1)
        }
    }
    spillJob.before = spillNow(); spillJob.all = spillAll(); spillJob.step = spillJob.pick ? 'press' : 'go'; spillJob.waits = 0; spillJob.opened = false
    if (spillJob.step === 'go') spillPress(activeDevice)
    bridgeMsg(activeDevice, 0x37, [TOKEN_SPILL])
}
function spillPress(activeDevice) {
    pressCommand(activeDevice, spillJob.back ? spillBackVar : spillShowVar)
    spillJob.step = 'look'; spillJob.waits = 0
}
function spillCallback(activeDevice) {
    var j = spillJob
    if (!j) return
    if (j.step === 'press') spillPress(activeDevice)
    else if (j.step === 'look') {
        if (spillNow() !== j.before) {
            var at = 0
            if (j.back) at = (spills.pop() || {}).at || 0          // the UF8 to where it was; a spill: to its first
            else spills.push({ track: j.track, at: j.at, before: j.all })
            spillJob = null
            spillTell(activeDevice)
            bankGo(activeDevice, at)
            return
        }
        if (++j.waits >= SPILL_WAIT) {                             // the MixConsole isn't open, or not in front
            if (j.opened) {
                spillJob = null
                if (j.back) { spills = []; spillTell(activeDevice) }        // shown again by other means
                else spillSay(activeDevice, 2, j.track)
                return
            }
            j.opened = true; j.step = 'open'; j.waits = 0
            pressCommand(activeDevice, spillMixVar)
        }
    } else if (++j.waits >= 4) spillPress(activeDevice)            // open
    bridgeMsg(activeDevice, 0x37, [TOKEN_SPILL])
}
function spillPoll(activeDevice) {                                 // all shown again in Cubase itself: not spilled any more
    if (spillJob || bankJob || !spills.length) return
    var now = spillAll()
    for (var n = spills.length - 1; n >= 0; n--) if (spills[n].before === now) { spills.length = n; spillTell(activeDevice); return }
    if (chTitle.indexOf(spills[spills.length - 1].track) < 0) { spills = []; spillTell(activeDevice) }
}
function ownSpill(activeDevice) { spill(activeDevice, 127) }       // the key's (own_commands.js)
