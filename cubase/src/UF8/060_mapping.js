// ------------------------------------------------------------ mapping

var page = deviceDriver.mMapping.makePage('Mixer')
bindBanks()
bindSoloMute()
var host = page.mHostAccess
// the track channels the MixConsole shows: not the input channels (Cubase hands them over
// among the tracks, not first) nor the outputs (handed over first; MASTER on the UF1 has them)
var bank = host.mMixConsole.makeMixerBankZone().excludeInputChannels().excludeOutputChannels()
// Bank over the channels the MixConsole shows, so hiding folders (Stream Deck,
// visibility agents) also takes them off the UF8. Older Cubase: no-op.
try { bank.setFollowVisibility(true) } catch (e) { oops('mapping.load', e) }

page.makeActionBinding(keys['Bank Left'].mSurfaceValue, bank.mAction.mPrevBank)
page.makeActionBinding(keys['Bank Right'].mSurfaceValue, bank.mAction.mNextBank)
page.makeActionBinding(keys['Page Left'].mSurfaceValue, bank.mAction.mShiftLeft)
page.makeActionBinding(keys['Page Right'].mSurfaceValue, bank.mAction.mShiftRight)

// channel encoder modes (subpages): track select, NAV, NUDGE, FOCUS
var encArea = page.makeSubPageArea('Encoder')
var ENC_MODES = [['Track', 0x76], ['Nav', 0x73], ['Nudge', 0x74], ['Focus', 0x75]]
var encSubs = []
for (var em = 0; em < ENC_MODES.length; em++) encSubs.push(encArea.makeSubPage(ENC_MODES[em][0]))
var encMode = 0
// Track mode: the encoder steps through the mixer channels the UF8 shows (not Cubase's
// project-window track list, which counts tracks the MixConsole hides): see stepChannel
// (the bridge sends Track-mode turns as SysEx 15 <steps+64>: see the SysEx handler)
// Cubase skips a subpage with no bindings (the encoder then fell through to NAV and moved
// the transport cursor), so Track mode gets two placeholder host values of its own
var encDummyL = page.mCustom.makeHostValueVariable('encTrackLeft')
var encDummyR = page.mCustom.makeHostValueVariable('encTrackRight')
page.makeValueBinding(encLeft.mSurfaceValue, encDummyL).setSubPage(encSubs[0])
page.makeValueBinding(encRight.mSurfaceValue, encDummyR).setSubPage(encSubs[0])
var shiftLeftVar = surface.makeCustomValueVariable('bankShiftLeft')
var shiftRightVar = surface.makeCustomValueVariable('bankShiftRight')
page.makeActionBinding(shiftLeftVar, bank.mAction.mShiftLeft)
page.makeActionBinding(shiftRightVar, bank.mAction.mShiftRight)
var prevTrackVar = surface.makeCustomValueVariable('prevTrack')
var nextTrackVar = surface.makeCustomValueVariable('nextTrack')
page.makeActionBinding(prevTrackVar, host.mTrackSelection.mAction.mPrevTrack)
page.makeActionBinding(nextTrackVar, host.mTrackSelection.mAction.mNextTrack)
try {
    page.makeCommandBinding(encLeft.mSurfaceValue, 'Transport', 'Nudge Cursor Left').setSubPage(encSubs[1])
    page.makeCommandBinding(encRight.mSurfaceValue, 'Transport', 'Nudge Cursor Right').setSubPage(encSubs[1])
    page.makeCommandBinding(encLeft.mSurfaceValue, 'Nudge', 'Left').setSubPage(encSubs[2])
    page.makeCommandBinding(encRight.mSurfaceValue, 'Nudge', 'Right').setSubPage(encSubs[2])
} catch (e) { oops('mapping.load.2', e) }
function lightEncKeys(activeDevice) {
    for (var i = 1; i < ENC_MODES.length; i++)
        send(activeDevice, 'g' + ENC_MODES[i][1], sysex(0x07, ENC_MODES[i][1], encMode === i ? [1].concat(PURPLE) : [1]))
}
for (var em2 = 0; em2 < ENC_MODES.length; em2++) {
    (function (i) {
        encSubs[i].mOnActivate = function (activeDevice) {
            encMode = i
            midiOutput.sendMidi(activeDevice, sysex(0x32, 0, [i]))      // FOCUS is done by the bridge
            lightEncKeys(activeDevice)
        }
        onKey[ENC_MODES[i][1]] = function (activeDevice) {
            var target = (i === encMode) ? 0 : i                    // press again: back to track select
            if (gMapping) encSubs[target].mAction.mActivate.trigger(gMapping)
        }
    })(em2)
}

// footswitches
if (userKey('Foot 1')) bindUserKey('Foot 1', userToggle('Foot1', host.mTransport.mValue.mStart))
else page.makeValueBinding(keys['Foot 1'].mSurfaceValue, host.mTransport.mValue.mStart).setTypeToggle()
if (userKey('Foot 2')) bindUserKey('Foot 2', userToggle('Foot2', host.mTransport.mValue.mRecord))
else page.makeValueBinding(keys['Foot 2'].mSurfaceValue, host.mTransport.mValue.mRecord).setTypeToggle()

// soft keys 1-5: LAYER 2 synth pages (see below); dark on the other layers.
// The transport is on the UF1.

// automation Read / Write of the selected track
var selValues = host.mTrackSelection.mMixerChannel.mValue
if (selValues.mAutomationRead)
    page.makeValueBinding(keys['Read'].mSurfaceValue, selValues.mAutomationRead).setTypeToggle()
if (selValues.mAutomationWrite)
    page.makeValueBinding(keys['Write'].mSurfaceValue, selValues.mAutomationWrite).setTypeToggle()

function command(key, category, name, sub) {
    try {
        var b = page.makeCommandBinding(keys[key].mSurfaceValue, category, name)
        if (sub) b.setSubPage(sub)
    } catch (e) { oops('mapping.command', e) }
}
if (userKey('Touch')) bindUserKey('Touch')
else command('Touch', 'Devices', 'Mixer')            // TOUCH: open / close the MixConsole

// zoom pad, as in SSL 360: centre key lit = zoom; unlit = up / down select the
// previous / next track and left / right scroll the timeline under the mouse
var padArea = page.makeSubPageArea('Cursor keys')
var padZoom = padArea.makeSubPage('Zoom')
var padNav = padArea.makeSubPage('Navigate')
var padZoomMode = true
function padCommand(key, category, name) { if (!userKey(key)) command(key, category, name, padZoom) }
padCommand('Zoom Up', 'Zoom', 'Zoom In Vertically')
padCommand('Zoom Down', 'Zoom', 'Zoom Out Vertically')
padCommand('Zoom Left', 'Zoom', 'Zoom Out')
padCommand('Zoom Right', 'Zoom', 'Zoom In')
page.makeActionBinding(keys['Zoom Up'].mSurfaceValue, host.mTrackSelection.mAction.mPrevTrack).setSubPage(padNav)
page.makeActionBinding(keys['Zoom Down'].mSurfaceValue, host.mTrackSelection.mAction.mNextTrack).setSubPage(padNav)
onKey[keyIds['Zoom Left']] = function (activeDevice) { if (!padZoomMode) bridgeMsg(activeDevice, 0x33, [0]) }
onKey[keyIds['Zoom Right']] = function (activeDevice) { if (!padZoomMode) bridgeMsg(activeDevice, 0x33, [1]) }
onKey[keyIds['Zoom Center']] = function (activeDevice) {
    if (gMapping) (padZoomMode ? padNav : padZoom).mAction.mActivate.trigger(gMapping)
}
;['Zoom Up', 'Zoom Down', 'Zoom Left', 'Zoom Right'].forEach(function (k) {   // yours: while the pad zooms
    if (userKey(k)) bindUserKey(k, null, function () { return padZoomMode })
})
padZoom.mOnActivate = function (activeDevice) { padZoomMode = true; lightPad(activeDevice) }
padNav.mOnActivate = function (activeDevice) { padZoomMode = false; lightPad(activeDevice) }
function lightPad(activeDevice) {
    var c = keyIds['Zoom Center']
    send(activeDevice, 'g' + c, sysex(0x07, c, [padZoomMode ? 2 : 1]))
}

// Key lamps: every key with a job here is dim white unless it says otherwise;
// keys without one stay dark. [key, state, colour]; state 3 = Cubase lights it.
var WHITE = [127, 127, 127], GREEN = [0, 127, 0], PURPLE = [64, 0, 127]
var MID_BLUE = [0, 56, 127], WRITE_RED = [127, 0, 0]
var STATIC_LAMPS = [
    ['360', 1], ['Page Left', 1], ['Page Right', 1], ['Auto Off', 1], ['Trim', 1, MID_BLUE], ['Latch', 1, PURPLE],
    ['Quick 2', 1], ['Quick 3', 1], ['Touch', 1, MID_BLUE], ['Read', 3, GREEN], ['Write', 3, WRITE_RED], ['Flip', 1],
    ['Bank Left', 1], ['Bank Right', 1],
    ['Zoom Up', 1], ['Zoom Down', 1], ['Zoom Left', 1], ['Zoom Right', 1]
]
function paintStaticLamps(activeDevice) {
    for (var i = 0; i < STATIC_LAMPS.length; i++) {
        var L = STATIC_LAMPS[i], id = keyIds[L[0]]
        send(activeDevice, 'g' + id, sysex(0x07, id, [L[1]].concat(L[2] || WHITE)))
    }
    for (var t = 0; t < 8; t++) paintTopSoft(activeDevice, t)
    lightPad(activeDevice)
    lightSoftKeys(activeDevice)
    lightLearn(activeDevice)
    lightFlip(activeDevice)
}

