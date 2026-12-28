// ---- spill: a VCA (or group, or effect) and only what is connected to it, on the strips; and back
// Cubase does it: "Show Channels that are Connected to the First Selected Channel" in the MixConsole, whose visibility the
// strips follow; back is its visibility undo. Both only work with the MixConsole open, and a script can't see whether
// it is: so when nothing changes, the MixConsole is brought up and the command given again.
//   bridge -> script  0x2F <strip, 127: the selected track>   spill it; the spilled one again, or 126: back
//   script -> bridge  0x5E 0 <1 spilled, 0 all back, 2 it didn't work> <the track>
//   UF1 -> bridge -> here: its Spill key (own_commands.js)
var SPILL_SEES = 40                              // how many of the MixConsole's visible channels are watched
var TOKEN_SPILL = 0x7C                           // the bridge's call-back, ~150 ms
var spillSeen = [], spills = [], spillJob = null
var spillZone = host.mMixConsole.makeMixerBankZone('UF8 Visible').excludeInputChannels().excludeOutputChannels()
try { spillZone.setFollowVisibility(true) } catch (e) { oops('spill.load', e) }
for (var sw = 0; sw < SPILL_SEES; sw++) (function (n) {
    spillSeen[n] = ''
    spillZone.makeMixerBankChannel().mOnTitleChange = function (activeDevice, am, title) { spillSeen[n] = String(title || '') }
})(sw)
function spillVar(id, category, name) {
    var v = surface.makeCustomValueVariable(id)
    try { page.makeCommandBinding(v, category, name) } catch (e) { oops('spill.' + id, e) }
    return v
}
var spillShowVar = spillVar('spillShow', 'Mixer', 'ShowConnected'), spillBackVar = spillVar('spillBack', 'Mixer', 'channelOrganizerUndo')
var spillMixVar = spillVar('spillMix', 'Devices', 'Mixer')
var spillHomeVar = surface.makeCustomValueVariable('spillHome')
try { page.makeActionBinding(spillHomeVar, bank.mAction.mResetBank) } catch (e) { oops('spill.home', e) }

function spillNow() { return spillSeen.join('\n') }
function spillSay(activeDevice, what, track) { midiOutput.sendMidi(activeDevice, sysex(0x5E, 0, [what].concat(ascii(track, 24)))) }
function spillTell(activeDevice) {
    var s = spills[spills.length - 1]
    spillSay(activeDevice, s ? 1 : 0, s ? s.track : '')
}
function spill(activeDevice, i) {
    if (spillJob) return
    var top = spills[spills.length - 1]
    if (i === 127) i = top ? 126 : selectedStrip()
    if (i !== 126 && !(i >= 0 && i < 8 && chTitle[i])) return
    if (i === 126 || (top && top.track === chTitle[i])) {
        if (!top) return
        spillJob = { back: true, track: top.track }
    } else {
        spillJob = { back: false, track: chTitle[i], strip: i, at: Math.max(0, spillSeen.indexOf(chTitle[0])) }
        for (var o = 0; o < 8; o++) if (o !== i && stripSel[o]) spillJob.pick = true
        if (!stripSel[i]) spillJob.pick = true
        if (spillJob.pick) selectStrip(activeDevice, i)          // the command goes by the selection: that first
    }
    spillJob.before = spillNow(); spillJob.step = spillJob.pick ? 'press' : 'go'; spillJob.waits = 0; spillJob.opened = 0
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
            if (j.back) { j.at = (spills.pop() || {}).at || 0 }
            else { spills.push({ track: j.track, at: j.at, before: j.before }); j.at = 0 }
            pressCommand(activeDevice, spillHomeVar)
            j.step = 'home'; j.waits = 0
            spillTell(activeDevice)
        } else if (++j.waits >= 4) {                               // nothing in ~0.6 s: the MixConsole isn't open, or not in front
            if (j.opened >= 2) {
                spillJob = null
                if (j.back) spills = []                            // shown again by other means
                spillSay(activeDevice, 2, j.track)
                spillTell(activeDevice)
                return
            }
            j.opened++; j.step = 'open'; j.waits = 0
            pressCommand(activeDevice, spillMixVar)
        }
    } else if (j.step === 'open') { if (++j.waits >= 4) spillPress(activeDevice) }
    else {                                                         // the strips to where they were (the start, for a spill)
        var here = spillSeen.indexOf(chTitle[0]), off = j.at - here
        if (++j.waits > 20 || (j.waits > 2 && here >= 0 && off === 0)) { spillJob = null; return }
        if (j.waits > 2 && here >= 0) for (var n = 0; n < Math.min(8, Math.abs(off)); n++) pressCommand(activeDevice, off > 0 ? shiftRightVar : shiftLeftVar)
    }
    bridgeMsg(activeDevice, 0x37, [TOKEN_SPILL])
}
function spillPoll(activeDevice) {                                 // all shown again in Cubase itself: not spilled any more
    if (spillJob || !spills.length) return
    var now = spillNow()
    for (var n = spills.length - 1; n >= 0; n--) if (spills[n].before === now) { spills.length = n; spillTell(activeDevice); return }
    if (spillSeen.indexOf(spills[spills.length - 1].track) < 0) { spills = []; spillTell(activeDevice) }
}
function ownSpill(activeDevice) { spill(activeDevice, 127) }       // the key's (own_commands.js)
