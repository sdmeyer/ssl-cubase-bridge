// ------------------------------------------------------------ mapping

var page = deviceDriver.mMapping.makePage('UF1')
bindUserBanks()
var host = page.mHostAccess
var sel = host.mTrackSelection.mMixerChannel
bindSoloMute()
var soloVar = surface.makeCustomValueVariable('uf1Solo')      // SHIFT + SOLO: the selected track soloed
page.makeValueBinding(soloVar, sel.mValue.mSolo)
var tv = host.mTransport.mValue

// channel strip = selected track, or the main output with MASTER
var stripArea = page.makeSubPageArea('Strip')
var subSel = stripArea.makeSubPage('Selected track')
var subMaster = stripArea.makeSubPage('Master')
var masterZone = host.mMixConsole.makeMixerBankZone('UF1 Master').includeOutputChannels()
var master = masterZone.makeMixerBankChannel()
var masterMode = false
// MASTER can be given another channel (a mix bus): select it, SHIFT + SEL. SHIFT + SEL while
// MASTER is lit goes back to the main output. That channel is reached by a one-channel bank
// over the whole MixConsole, shifted until it shows the chosen channel (see customSeek).
var subCustom = stripArea.makeSubPage('Assigned master')
var customZone = host.mMixConsole.makeMixerBankZone('UF1 Assigned Master')
var custom = customZone.makeMixerBankChannel()
var customLeftVar = surface.makeCustomValueVariable('uf1AssignedLeft')
var customRightVar = surface.makeCustomValueVariable('uf1AssignedRight')
page.makeActionBinding(customLeftVar, customZone.mAction.mShiftLeft)
page.makeActionBinding(customRightVar, customZone.mAction.mShiftRight)
var customTarget = null                  // { obj, index, title, here, tries }: null = the main output

page.makeValueBinding(fader.mSurfaceValue, sel.mValue.mVolume).setValueTakeOverModeJump().setSubPage(subSel)
page.makeValueBinding(enc[0].mSurfaceValue, sel.mValue.mPan).setSubPage(subSel)
page.makeValueBinding(keys['Solo'].mSurfaceValue, sel.mValue.mSolo).setTypeToggle().setSubPage(subSel)
page.makeValueBinding(keys['Cut'].mSurfaceValue, sel.mValue.mMute).setTypeToggle().setSubPage(subSel)
page.makeValueBinding(fader.mSurfaceValue, master.mValue.mVolume).setValueTakeOverModeJump().setSubPage(subMaster)
page.makeValueBinding(keys['Cut'].mSurfaceValue, master.mValue.mMute).setTypeToggle().setSubPage(subMaster)
page.makeValueBinding(fader.mSurfaceValue, custom.mValue.mVolume).setValueTakeOverModeJump().setSubPage(subCustom)
// while the bank is still on its way to the assigned channel the fader drives nothing
var subFinding = stripArea.makeSubPage('Finding master')
page.makeValueBinding(fader.mSurfaceValue, page.mCustom.makeHostValueVariable('uf1MasterFinding')).setSubPage(subFinding)
page.makeValueBinding(keys['Solo'].mSurfaceValue, custom.mValue.mSolo).setTypeToggle().setSubPage(subCustom)
page.makeValueBinding(keys['Cut'].mSurfaceValue, custom.mValue.mMute).setTypeToggle().setSubPage(subCustom)

// the channel meter above the fader (SSL's UF1 channel view): the level of the strip shown,
// the selected track or MASTER. Linear amplitude -> 0-127 = -60..0 dB, SysEx 17 to the bridge.
var selMeterVar = surface.makeCustomValueVariable('uf1SelMeter')
var masterMeterVar = surface.makeCustomValueVariable('uf1MasterMeter')
var customMeterVar = surface.makeCustomValueVariable('uf1AssignedMeter')
if (sel.mValue.mVUMeter) page.makeValueBinding(selMeterVar, sel.mValue.mVUMeter)
if (master.mValue.mVUMeter) page.makeValueBinding(masterMeterVar, master.mValue.mVUMeter)
if (custom.mValue.mVUMeter) page.makeValueBinding(customMeterVar, custom.mValue.mVUMeter)
function sendMeter(activeDevice, value, fromMaster, fromCustom) {
    if (fromMaster !== masterMode) return
    if (masterMode && !!fromCustom !== !!customTarget) return
    if (fromCustom && !customTarget.here) return
    var db = value > 0 ? 20 * Math.log(value) / Math.LN10 : -120
    var v = Math.max(0, Math.min(127, Math.round((db + 60) / 60 * 127)))
    if (activeDevice.getState('meter') === String(v)) return
    activeDevice.setState('meter', String(v))
    midiOutput.sendMidi(activeDevice, sysex(0x17, [v]))
}
selMeterVar.mOnProcessValueChange = function (activeDevice, v) { sendMeter(activeDevice, v, false) }
masterMeterVar.mOnProcessValueChange = function (activeDevice, v) { sendMeter(activeDevice, v, true) }
customMeterVar.mOnProcessValueChange = function (activeDevice, v) { sendMeter(activeDevice, v, true, true) }
// FLIP (the UF8's): the fader takes the V-Pot's job on the UF8 (pan, or the
// send level in a SEND mode), the pot above it the volume
var flipOn = false, flipIdx = 0          // 0 pan, 1-16 send
// how many sends a channel has: 16 from Cubase 16 on, 8 before. Asked of Cubase; anything but a number: 8
function sendSlots(folder) {
    var n = 0
    try { n = Number(midiremote_api.mDefaults.getNumberOfSendSlots()) || 0 } catch (e) { oops('mapping.sendSlots', e) }
    try { n = Math.max(n, Number(folder.getSize()) || 0) } catch (e) { oops('mapping.sendSlots.2', e) }
    return n >= 16 ? 16 : 8
}
var flipSubs = [], SENDS = sendSlots(sel.mSends)
for (var fs = 0; fs <= SENDS; fs++) {
    var fsub = stripArea.makeSubPage(fs ? 'Flip Send ' + fs : 'Flip Pan')
    var fval = fs ? sel.mSends.getByIndex(fs - 1).mLevel : sel.mValue.mPan
    page.makeValueBinding(fader.mSurfaceValue, fval).setValueTakeOverModeJump().setSubPage(fsub)
    page.makeValueBinding(enc[0].mSurfaceValue, sel.mValue.mVolume).setSubPage(fsub)
    page.makeValueBinding(keys['Solo'].mSurfaceValue, sel.mValue.mSolo).setTypeToggle().setSubPage(fsub)
    page.makeValueBinding(keys['Cut'].mSurfaceValue, sel.mValue.mMute).setTypeToggle().setSubPage(fsub)
    flipSubs.push(fsub)
}
function stripSub() { return pointOn ? pointSub() : masterMode ? (customTarget ? (customTarget.here ? subCustom : subFinding) : subMaster) : flipOn ? flipSubs[flipIdx] : subSel }
function showStrip(am) { try { stripSub().mAction.mActivate.trigger(am || gMapping) } catch (e) { oops('mapping.showStrip', e) } }
onPress['Master'] = function (activeDevice) { masterMode = !masterMode; showStrip() }

// track navigation
page.makeActionBinding(pulse[0].mSurfaceValue, host.mTrackSelection.mAction.mPrevTrack)
page.makeActionBinding(pulse[1].mSurfaceValue, host.mTrackSelection.mAction.mNextTrack)
page.makeActionBinding(keys['Bank Left'].mSurfaceValue, host.mTrackSelection.mAction.mPrevTrack)
page.makeActionBinding(keys['Bank Right'].mSurfaceValue, host.mTrackSelection.mAction.mNextTrack)

// transport
page.makeValueBinding(keys['Play'].mSurfaceValue, tv.mStart).setTypeToggle()
page.makeValueBinding(keys['Stop'].mSurfaceValue, tv.mStop)
page.makeValueBinding(keys['Record'].mSurfaceValue, tv.mRecord).setTypeToggle()
page.makeValueBinding(keys['Rewind'].mSurfaceValue, tv.mRewind)
page.makeValueBinding(keys['Forward'].mSurfaceValue, tv.mForward)
page.makeValueBinding(keys['Cycle'].mSurfaceValue, tv.mCycleActive).setTypeToggle()
page.makeValueBinding(keys['Click'].mSurfaceValue, tv.mMetronomeActive).setTypeToggle()

function command(sv, category, name) {
    try { page.makeCommandBinding(sv, category, name) } catch (e) { oops('mapping.command', e) }
}
function keyCommand(key, category, name) {             // yours (Keys page) in its place
    if (userKey(key)) bindUserKey(key)
    else command(keys[key].mSurfaceValue, category, name)
}
keyCommand('Left', 'Transport', 'Locate Previous Marker')
keyCommand('Right', 'Transport', 'Locate Next Marker')
keyCommand('T Left', 'Transport', 'Locate Previous Marker')
keyCommand('T Right', 'Transport', 'Locate Next Marker')
// NAV cross, as in SSL 360: centre lit = zoom; unlit = up / down select the
// previous / next track, left / right scroll the timeline under the mouse
var navArea = page.makeSubPageArea('NAV cross')
var navZoom = navArea.makeSubPage('Zoom')
var navMove = navArea.makeSubPage('Navigate')
var navZoomMode = true
function zcmd(name, category, command, sub) {
    if (userKey(name)) return                          // yours: bound below
    try { page.makeCommandBinding(keys[name].mSurfaceValue, category, command).setSubPage(sub) } catch (e) { oops('mapping.zcmd', e) }
}
zcmd('Nav Up', 'Zoom', 'Zoom In Vertically', navZoom)
zcmd('Nav Down', 'Zoom', 'Zoom Out Vertically', navZoom)
zcmd('Nav Left', 'Zoom', 'Zoom Out', navZoom)
zcmd('Nav Right', 'Zoom', 'Zoom In', navZoom)
page.makeActionBinding(keys['Nav Up'].mSurfaceValue, host.mTrackSelection.mAction.mPrevTrack).setSubPage(navMove)
page.makeActionBinding(keys['Nav Down'].mSurfaceValue, host.mTrackSelection.mAction.mNextTrack).setSubPage(navMove)
page.makeActionBinding(keys['Nav Centre'].mSurfaceValue, navMove.mAction.mActivate).setSubPage(navZoom)
page.makeActionBinding(keys['Nav Centre'].mSurfaceValue, navZoom.mAction.mActivate).setSubPage(navMove)
navZoom.mOnActivate = function (activeDevice) { navZoomMode = true; lamp(activeDevice, 'Nav Centre', 2) }
navMove.mOnActivate = function (activeDevice) { navZoomMode = false; lamp(activeDevice, 'Nav Centre', 1) }
onPress['Nav Left'] = function (activeDevice) { if (!navZoomMode) midiOutput.sendMidi(activeDevice, sysex(0x0D, [0])) }
onPress['Nav Right'] = function (activeDevice) { if (!navZoomMode) midiOutput.sendMidi(activeDevice, sysex(0x0D, [1])) }
;['Nav Up', 'Nav Down', 'Nav Left', 'Nav Right'].forEach(function (k) {   // yours: while the cross zooms
    if (userKey(k)) bindUserKey(k, null, function () { return navZoomMode })
})
// keys 1 and 2 above the transport: Cubase's two left zones
// (SHIFT + key: only the lamp, to put it right; see zoneOn)
var zoneArea = page.makeSubPageArea('Zone keys')
var zonePlain = zoneArea.makeSubPage('Plain'), zoneShift = zoneArea.makeSubPage('Shift')
function zoneCommand(key, name) {
    if (userKey(key)) return                           // yours: bound with the lamps (displays)
    try { page.makeCommandBinding(keys[key].mSurfaceValue, 'Window Zones', name).setSubPage(zonePlain) } catch (e) { oops('mapping.zoneCommand', e) }
    page.makeValueBinding(keys[key].mSurfaceValue, page.mCustom.makeHostValueVariable('zoneShift' + key)).setSubPage(zoneShift)
}
zoneCommand('T 1', 'Show/Hide Channel Left Zone')
zoneCommand('T 2', 'Show/Hide Left Zone')
// jog wheel modes, chosen with SCRUB (as Rea-Sixty's jog modes)
var jogArea = page.makeSubPageArea('Jog')
var JOG = [
    ['CURSOR', 'Transport', 'Nudge Cursor Left', 'Transport', 'Nudge Cursor Right'],
    ['MARKERS', 'Transport', 'Locate Previous Marker', 'Transport', 'Locate Next Marker'],
    ['EVENTS', 'Nudge', 'Left', 'Nudge', 'Right'],
    ['ZOOM', 'Zoom', 'Zoom Out', 'Zoom', 'Zoom In'],
    ['TRACKS']
]
for (var uj = 0; uj < JOG.length; uj++)                 // your jog modes (Keys page)
    if (USER_JOG[JOG[uj][0]]) JOG[uj] = [JOG[uj][0]].concat(USER_JOG[JOG[uj][0]])
var jogSubs = [], jogMode = 0, gMapping = null
for (var jm = 0; jm < JOG.length; jm++) {
    var js = jogArea.makeSubPage(JOG[jm][0])
    jogSubs.push(js)
    if (JOG[jm].length > 1) {
        try {
            page.makeCommandBinding(pulse[2].mSurfaceValue, JOG[jm][1], JOG[jm][2]).setSubPage(js)   // jog ccw
            page.makeCommandBinding(pulse[3].mSurfaceValue, JOG[jm][3], JOG[jm][4]).setSubPage(js)   // jog cw
        } catch (e) { oops('mapping.zoneCommand.2', e) }
    }
}
page.makeActionBinding(pulse[2].mSurfaceValue, host.mTrackSelection.mAction.mPrevTrack).setSubPage(jogSubs[4])
page.makeActionBinding(pulse[3].mSurfaceValue, host.mTrackSelection.mAction.mNextTrack).setSubPage(jogSubs[4])
function showJog(activeDevice) {
    send(activeDevice, 'cs', sysex(0x07, ascii(jogMode ? 'JOG ' + JOG[jogMode][0] : stripType(), 12)))
    lamp(activeDevice, 'Scrub', jogMode ? 2 : 1)
}
for (var jm2 = 0; jm2 < JOG.length; jm2++) {
    (function (i) {
        jogSubs[i].mOnActivate = function (activeDevice) { jogMode = i; showJog(activeDevice) }
    })(jm2)
}
onPress['Scrub'] = function (activeDevice) {
    if (gMapping) jogSubs[(jogMode + 1) % JOG.length].mAction.mActivate.trigger(gMapping)
}

// V-Pots 1-4 = Focus Quick Controls 1-4, except on a synth track (below)
var qc = host.mFocusedQuickControls
var qcLast = [[], [], [], []]         // the Quick Control lines, shown again after a synth
function qcShow(activeDevice, i, key, msg) {
    qcLast[i][key === 'qcl' ? 0 : 1] = msg
    if (!synthOn) send(activeDevice, key + i, msg)
}
function wireQc(i) {
    var v = qc.getByIndex(i)
    page.makeValueBinding(enc[i + 1].mSurfaceValue, v)
    var title = ''
    var empty = true
    v.mOnTitleChange = function (activeDevice, am, objectTitle, valueTitle) {
        title = valueTitle ? PluginRoles.label(valueTitle, { synth: true }) : ''
        empty = !title
        if (empty) {
            qcShow(activeDevice, i, 'qcl', sysex(0x09, [i]))
            qcShow(activeDevice, i, 'qcb', sysex(0x0A, [i, 0, 0, 1]))
        }
    }
    enc[i + 1].mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
        if (empty) return
        qcShow(activeDevice, i, 'qcl', sysex(0x09,
            [i].concat(ascii(title, 20), [9], ascii(String(value) + (units ? ' ' + units : ''), 10))))
    }
    enc[i + 1].mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        if (empty) return
        qcShow(activeDevice, i, 'qcb', sysex(0x0A, [i, Math.round(value * 127), 0, 0]))
    }
}
for (var q = 0; q < 4; q++) wireQc(q)

