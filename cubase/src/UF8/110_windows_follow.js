// ---- the plug-in window follows the selected track (CHANNEL key, lit = on)
// Like Logic's linked plug-in window: with insert 2 open, selecting another
// track closes it and opens that track's insert 2. A track with nothing in
// that slot shows no window; the next track that has one opens it again.

var KEY_CHANNEL = 0x51
var followSel = false                // CHANNEL: windows follow the selection (off at start)
var followSlot = 0                   // slot number being followed, 0 = none
var followBase = -1                  // the track it was opened on
var pendingFollow = false

function lightFollowKey(activeDevice) {
    send(activeDevice, 'g' + KEY_CHANNEL, sysex(0x07, KEY_CHANNEL, followSel ? [1].concat(PURPLE) : [1]))   // on: LATCH's purple
}
onKey[KEY_CHANNEL] = function (activeDevice) {
    followSel = !followSel
    lightFollowKey(activeDevice)
}

function followSelection(activeDevice) {
    if (!followSel || !followSlot || !ensureDirectAccess() || !gMapping) { pendingFollow = false; return }
    var base = -1
    try { base = da.getBaseObjectID(gMapping) } catch (e) { oops('windows_follow.followSelection', e) }
    if (base === followBase) { pendingFollow = true; return }   // Cubase hasn't switched yet
    pendingFollow = false
    var list = slotList(), ins = null
    for (var i = 0; i < list.length; i++) if (list[i].slot === followSlot) ins = list[i]
    var keep = followSlot
    if (ins) focusInsert(activeDevice, ins, getParam(ins.slotObj, PluginRoles.TAG_SLOT_EDIT) > 0.5)
    else {                                                 // nothing in that slot here
        var prev = openSlot
        openSlot = null
        if (prev) setParam(prev.slotObj, PluginRoles.TAG_SLOT_EDIT, 0)
        closeFx(activeDevice)
        followBase = base
    }
    followSlot = keep
}

// ---- windows follow the selection (CHANNEL lit): the followed insert and the
// instrument window, independently. Open the selected track's instrument
// window (its "e" button, Edit Instrument) and it follows; close it by hand and
// it stops. (v0.10.7 limited this to LAYER 2 while chasing a selection bug that
// turned out to be a Cubase link group.)
//
// A track change runs in two steps, called back by the bridge (SysEx 37):
//   step 1 (~150 ms): close: Close All Plug-in Windows when an instrument
//                     follows, else just the followed insert
//   step 2 (~300 ms): open the new track's insert and / or instrument (the
//                     instrument with Cubase's "Edit VST Instrument" command)
var closeAllVar = surface.makeCustomValueVariable('closeAllPlugins')
var editInstVar = surface.makeCustomValueVariable('editInstrument')
var instVar = surface.makeCustomValueVariable('instOpenSel')        // read only: is it open?
page.makeCommandBinding(closeAllVar, 'Windows', 'Close All Plug-in Windows')
page.makeCommandBinding(editInstVar, 'Edit', 'Edit VST Instrument')
try { page.makeValueBinding(instVar, selValues.mInstrumentOpen) } catch (e) { oops('windows_follow.followSelection.2', e) }
var instToken = 0, followStep = 0, instFollowing = false, instIsOpen = false, instQuietUntil = 0
function nowMs() { return new Date().getTime() }
function instFollows() { return followSel && instFollowing }
function pressCommand(activeDevice, v) { v.setProcessValue(activeDevice, 1); v.setProcessValue(activeDevice, 0) }
instVar.mOnProcessValueChange = function (activeDevice, v) {
    var open = v > 0.5, was = instIsOpen
    instIsOpen = open
    if (nowMs() < instQuietUntil) return            // the new track's state, or our own open / close
    if (open && !was && followSel) { instLog('opened by hand: following'); instFollowing = true }
    else if (!open && was && instFollowing) { instLog('closed by hand: stopped'); instFollowing = false }
}
function followChanged(activeDevice) {
    if (projSelBusy()) return                         // our own reselect for the Project window (push CHANNEL)
    instQuietUntil = nowMs() + 1200
    if (!(followSel && followSlot) && !layer2) closeFx(activeDevice)   // V-Pots back to the mixer
    if (!followSel || (!followSlot && !instFollows())) return
    instLog('track changed to ' + selName)
    followStep = 1
    instToken = (instToken + 1) % SOFT_TOKEN               // fast SEL presses: only the last one counts
    bridgeMsg(activeDevice, 0x37, [instToken])
}
function instCallback(activeDevice, token) {
    if (token !== instToken || !followSel) return
    if (followStep === 1) {                          // step 1: close
        instQuietUntil = nowMs() + 1200
        if (instFollows()) {
            instLog('step 1: Close All Plug-in Windows')
            pressCommand(activeDevice, closeAllVar)
            openSlot = null                          // the insert window went with it
        } else if (openSlot) {
            instLog('step 1: close insert ' + openSlot.slot)
            var was = openSlot
            openSlot = null                          // first, so our close isn't taken for yours
            setParam(was.slotObj, PluginRoles.TAG_SLOT_EDIT, 0)
        }
        followStep = 2
        instToken = (instToken + 1) % SOFT_TOKEN
        bridgeMsg(activeDevice, 0x37, [instToken])
        return
    }
    if (followStep !== 2) return
    followStep = 0                                   // step 2: open
    instQuietUntil = nowMs() + 900
    if (followSlot) { instLog('step 2: insert ' + followSlot + ' on ' + selName); followSelection(activeDevice) }
    if (instFollows()) {                             // closed in step 1, so the toggle opens it
        instLog('step 2: Edit VST Instrument (' + selName + ')')
        pressCommand(activeDevice, editInstVar)
    }
}

