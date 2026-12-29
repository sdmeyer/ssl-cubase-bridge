// ---- the plug-in window you click is the plug-in on the UC1 and the V-Pots
// Nothing is opened or closed here. Cubase's insert viewer says which insert of the selected track has the
// plug-in window in front; a window opened with the mouse is seen by its slot's Edit as well. With PLUG-IN off
// (the SEND keys are sends) only the UC1 follows: the V-Pots stay in the mixer. The look waits for the
// bridge's call-back, so Cubase has finished changing tracks or windows by then.
var TOKEN_FOCUS = 0x7A
var focusSaid = '', focusId = -1, focusSlotObj = -1, focusAsked = false
var seenIns = null                       // { slotObj, obj, slot }: on the V-Pots because its window was clicked
var focusLogs = 0
var focusViewer = null
try {
    focusViewer = host.mTrackSelection.mMixerChannel.mInsertAndStripEffects.makeInsertEffectViewer('windowInFocus').followPluginWindowInFocus()
    var focusOpenVar = surface.makeCustomValueVariable('focusWindowOpen')
    page.makeValueBinding(focusOpenVar, focusViewer.mEdit)
    focusViewer.mOnChangePluginIdentity = function (activeDevice, am, name) { focusHeard(activeDevice, am, name) }
    focusViewer.mOnTitleChange = function (activeDevice, am, title) { if (title) focusHeard(activeDevice, am, title) }
} catch (e) { oops('follow_focus.load', e); focusViewer = null }

function focusHeard(activeDevice, am, name) {
    focusSaid = String(name || '')
    if (!focusSaid) return
    try { focusId = Number(focusViewer.getRuntimeID(am)) } catch (e) { focusId = -1 }
    focusSlotObj = -1
    askFocus(activeDevice)
}
function windowOpened(activeDevice, slotObj) {       // Edit of a slot went on (160_automation_lamps.js)
    if (openSlot && openSlot.slotObj === slotObj) return   // a slot key did it
    focusSlotObj = slotObj
    askFocus(activeDevice)
}
function windowClosed(activeDevice, slotObj) {
    if (!seenIns || seenIns.slotObj !== slotObj) return
    if (fxView && fxView.obj === seenIns.obj) closeFx(activeDevice)
    seenIns = null
    updateColours(activeDevice)
}
function askFocus(activeDevice) {
    if (focusAsked) return
    focusAsked = true
    bridgeMsg(activeDevice, 0x37, [TOKEN_FOCUS])
}
// which insert is meant: by its object, else by its name among those whose window is open
function focusInsertOf(list) {
    var i, same = []
    if (focusSlotObj >= 0) for (i = 0; i < list.length; i++) if (list[i].slotObj === focusSlotObj) return list[i]
    for (i = 0; i < list.length; i++) if (focusId >= 0 && (list[i].slotObj === focusId || list[i].obj === focusId)) return list[i]
    var want = focusSaid.toLowerCase()
    for (i = 0; i < list.length; i++) {
        var n = String(list[i].name || '').toLowerCase()
        if (n && want && (n === want || want.indexOf(n) >= 0) && getParam(list[i].slotObj, PluginRoles.TAG_SLOT_EDIT) > 0.5) same.push(list[i])
    }
    return same.length === 1 ? same[0] : null          // two of the same open: not known which
}
function focusCallback(activeDevice) {
    focusAsked = false
    if (!gMapping || (!focusSaid && focusSlotObj < 0)) return
    var ins = focusInsertOf(slotList()), byEdit = focusSlotObj >= 0
    if (focusLogs++ < 12) try {
        bridgeMsg(activeDevice, 0x1A, ascii('window in front: ' + (byEdit ? 'opened' : focusSaid) + ' (' + focusId + ') -> ' + (ins ? 'insert ' + ins.slot : 'none here'), 110))
    } catch (e) { oops('follow_focus.log', e) }
    focusSlotObj = -1
    if (!ins || (openSlot && openSlot.slotObj === ins.slotObj) || (seenIns && seenIns.slotObj === ins.slotObj && (!pluginMode || fxView))) return
    seenIns = { slotObj: ins.slotObj, obj: ins.obj, slot: ins.slot }
    if (!layer2) mixFollow(activeDevice, ins)
    showInsert(activeDevice, ins, !pluginMode)
}
