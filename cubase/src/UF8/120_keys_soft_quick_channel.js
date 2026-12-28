// ---- top soft keys: the strip's instrument; SHIFT: its Channel Settings
var SOFT_TOKEN = 0x70                // call-back tokens 70-7F: kept free for the soft keys
var instWin = [], editWin = [], chRgb = [], chActive = []
function paintTopSoft(activeDevice, i) {
    if (layer2 && fxView && fxView.synth) return          // LAYER 2: the key shows its switch
    if (csView) { csPaintKey(activeDevice, i); return }    // DAW Control: the control it picks
    if (fxPaged()) { fxPageKey(activeDevice, i); return }  // a plug-in's pages
    var rgb = chRgb[i] || WHITE
    if (rgb[0] + rgb[1] + rgb[2] < 20) rgb = WHITE         // a black track still shows
    var st = chActive[i] === false ? 0 : (instWin[i] || editWin[i]) ? 2 : 1
    send(activeDevice, 'g' + (0x18 + i), sysex(0x07, 0x18 + i, st ? [st].concat(rgb) : [0]))
}
function topSoftPress(activeDevice, i) {
    if (bankKeysOn()) { bankPress(activeDevice, i); return }   // a bank of commands (DAW Control)
    if (csView) { csKeyPress(activeDevice, i); return }        // the channel strip across the strips
    if (fxPaged()) { fxGoPage(activeDevice, i); return }       // the selected plug-in's pages
    if (layer2) {                                          // LAYER 2: the page's switch, if any
        if (fxView && fxView.synth) synthKeyPress(activeDevice, i)
        return
    }
    if (chActive[i] === false) return
    var s = strips[i]
    if (shiftHeld) s.editWinVar.setProcessValue(activeDevice, editWin[i] ? 0 : 1)
    else s.instWinVar.setProcessValue(activeDevice, instWin[i] ? 0 : 1)
}

// ---- push the CHANNEL encoder (Track mode): select the selected mixer channel's track in
// the Project window. With Cubase's "Sync Selection in Project Window and MixConsole" off,
// the two keep separate selections; this turns the sync on for a moment, selects the
// channel again (the Project window follows, and scrolls to it if "Scroll to Selected
// Track" is on), then turns it back. Windows don't follow these selection changes.
// (v0.18.1 did this on the top soft keys; opening the instrument window at the same time
// stopped it from following the selection.)
// The preference's key command is a toggle, so it is pressed twice: whatever it was, it is
// again. Steps 150 ms apart (bridge call-backs), so Cubase has taken each before the next.
var TOKEN_PROJSEL_1 = SOFT_TOKEN, TOKEN_PROJSEL_2 = SOFT_TOKEN + 1, TOKEN_PROJSEL_3 = SOFT_TOKEN + 2
var syncSelToggle = surface.makeCustomValueVariable('syncSelToggle')
var syncSelBound = false
try { page.makeCommandBinding(syncSelToggle, 'Preferences', 'Project & MixConsole - Sync Selection in Project Window and MixConsole'); syncSelBound = true } catch (e) { oops('keys_soft_quick_channel.topSoftPress', e) }
var projSel = -1, projSelAt = 0
function projSelBusy() { return projSel >= 0 && nowMs() - projSelAt < 2500 }
// each step goes to the bridge's log (~/Library/Logs/SSL-Cubase-Bridge.log), to see where it stops
function projLog(activeDevice, t) {
    try { bridgeMsg(activeDevice, 0x1A, ascii('select in project: ' + t, 110)) } catch (e) { oops('keys_soft_quick_channel.projLog', e) }
}
// AUTO (under SELECTION MODE): select the selected mixer channel's track in the Project window.
// The key lights while it runs.
var KEY_SELECT_IN_PROJECT = 0x72
function projLamp(activeDevice, on) { send(activeDevice, 'g' + KEY_SELECT_IN_PROJECT, sysex(0x07, KEY_SELECT_IN_PROJECT, [on ? 2 : 1])) }
onKey[KEY_SELECT_IN_PROJECT] = function (activeDevice) { selectInProject(activeDevice, selectedStrip()) }
function selectInProject(activeDevice, i) {
    if (i < 0) { projLog(activeDevice, 'no selected channel on the strips'); return }
    if (projSel >= 0) {
        if (projSelBusy()) return                          // one at a time
        projLog(activeDevice, 'a call-back was lost: sync toggled back')
        pressCommand(activeDevice, syncSelToggle)
    }
    projSel = i
    projSelAt = nowMs()
    projLamp(activeDevice, true)
    projLog(activeDevice, 'AUTO: strip ' + (i + 1) + ' "' + (chTitle[i] || '') + '", track selection "' + selName +
                          '", command bound ' + syncSelBound + '; sync toggled on')
    pressCommand(activeDevice, syncSelToggle)              // sync on
    bridgeMsg(activeDevice, 0x37, [TOKEN_PROJSEL_1])
}
// steps 150 ms apart: deselect, select, sync back off (one per call-back, so Cubase sees
// each change on its own)
function projSelCallback(activeDevice, token) {
    if (projSel < 0) return
    var s = strips[projSel]
    if (token === TOKEN_PROJSEL_1) {
        // Cubase ignores deselecting the only selected channel, so the selection never changes and
        // the Project window has nothing to follow: select a neighbouring channel first, then back
        var nb = projSel + 1 < 8 && chTitle[projSel + 1] ? projSel + 1 : projSel > 0 && chTitle[projSel - 1] ? projSel - 1 : -1
        if (nb >= 0) {
            projLog(activeDevice, 'step to strip ' + (nb + 1) + ' "' + chTitle[nb] + '" (track selection "' + selName + '")')
            strips[nb].selVar.setProcessValue(activeDevice, 1)
        } else {
            projLog(activeDevice, 'no neighbour: deselect strip ' + (projSel + 1) + ' (track selection "' + selName + '")')
            s.selVar.setProcessValue(activeDevice, 0)
        }
        bridgeMsg(activeDevice, 0x37, [TOKEN_PROJSEL_2])
    } else if (token === TOKEN_PROJSEL_2) {
        projLog(activeDevice, 'select strip ' + (projSel + 1) + ' (selected now ' + !!stripSel[projSel] + ', track selection "' + selName + '")')
        s.selVar.setProcessValue(activeDevice, 1)
        bridgeMsg(activeDevice, 0x37, [TOKEN_PROJSEL_3])
    } else {
        projLog(activeDevice, 'sync toggled off (strip selected ' + !!stripSel[projSel] + ', track selection "' + selName + '")')
        pressCommand(activeDevice, syncSelToggle)
        projSel = -1
    }
}

// ---- QUICK 2 / 3: Undo / Redo, Save / Save New Version
var quickCmds = [[0x44, 'Edit', 'Undo', 'Edit', 'Redo'], [0x45, 'File', 'Save', 'File', 'Save New Version']]
for (var qk = 0; qk < quickCmds.length; qk++) (function (Q) {
    var name = Q[0] === 0x44 ? 'Quick 2' : 'Quick 3'
    if (userKey(name)) { bindUserKey(name); return }      // yours (Keys page)
    var plain = surface.makeCustomValueVariable('quick' + Q[0]), shifted = surface.makeCustomValueVariable('quickShift' + Q[0])
    try { page.makeCommandBinding(plain, Q[1], Q[2]) } catch (e) { oops('keys_soft_quick_channel.projSelCallback', e) }
    try { page.makeCommandBinding(shifted, Q[3], Q[4]) } catch (e) { oops('keys_soft_quick_channel.projSelCallback.2', e) }
    onKey[Q[0]] = function (activeDevice) { pressCommand(activeDevice, shiftHeld ? shifted : plain) }
})(quickCmds[qk])

// ---- CHANNEL encoder (Track mode): step through the channels on the UF8's strips.
// Next / previous strip; at the right or left edge the bank shifts by one channel and
// the new edge strip is selected once Cubase has moved the bank (a bridge call-back).
var TOKEN_STEP = 0x7E, TOKEN_LATCH = 0x7D, TOKEN_BANK = 0x7B
var stripSel = [], stepPending = null
function selectedStrip() {
    for (var i = 0; i < 8; i++) if (stripSel[i]) return i
    for (var j = 0; j < 8; j++) if (chTitle[j] && chTitle[j] === selName) return j   // by the selected track's name
    return -1
}
var encLogs = 0
function encLog(t) { if (encLogs++ < 30) try { console.log('UF8 encoder: ' + t) } catch (e) { } }
function selectStrip(activeDevice, i) { strips[i].selVar.setProcessValue(activeDevice, 1) }
function stepChannel(activeDevice, dir) {
    if (stepPending) return                                   // a bank shift is under way
    var cur = selectedStrip()
    encLog((dir > 0 ? 'next' : 'previous') + ' from strip ' + (cur + 1) + ' (' + selName + ')')
    if (cur < 0) {                                            // the selection isn't on the UF8: start at its edge
        var first = dir > 0 ? 0 : 7
        while (first >= 0 && first < 8 && !chTitle[first]) first -= dir
        if (first >= 0 && first < 8) selectStrip(activeDevice, first)
        return
    }
    var next = cur + dir
    if (next >= 0 && next < 8) {
        if (chTitle[next]) selectStrip(activeDevice, next)    // past the last channel: stay
        return
    }
    var edge = dir > 0 ? 7 : 0                                // shift the bank by one, then select the new edge
    stepPending = { edge: edge, title: chTitle[edge], tries: 0 }
    pressCommand(activeDevice, dir > 0 ? shiftRightVar : shiftLeftVar)
    bridgeMsg(activeDevice, 0x37, [TOKEN_STEP])
}
function stepCallback(activeDevice) {
    var p = stepPending
    if (!p) return
    if (chTitle[p.edge] !== p.title && chTitle[p.edge]) {     // the bank moved: select the new channel
        stepPending = null
        selectStrip(activeDevice, p.edge)
        return
    }
    if (++p.tries < 3) { bridgeMsg(activeDevice, 0x37, [TOKEN_STEP]); return }
    stepPending = null                                        // the end of the mixer: nothing to shift to
}

