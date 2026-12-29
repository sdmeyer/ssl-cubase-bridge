// ---- the instrument's window (TRIM, LATCH), and what a new selected track changes here
var editInstVar = surface.makeCustomValueVariable('editInstrument')
var instVar = surface.makeCustomValueVariable('instOpenSel')        // read only: is it open?
page.makeCommandBinding(editInstVar, 'Edit', 'Edit VST Instrument')
try { page.makeValueBinding(instVar, selValues.mInstrumentOpen) } catch (e) { oops('instrument_window.load', e) }
var instIsOpen = false
instVar.mOnProcessValueChange = function (activeDevice, v) { instIsOpen = v > 0.5 }
function nowMs() { return new Date().getTime() }
function pressCommand(activeDevice, v) { v.setProcessValue(activeDevice, 1); v.setProcessValue(activeDevice, 0) }
function trackChanged(activeDevice) {
    if (projSelBusy()) return                         // our own reselect for the Project window (push CHANNEL)
    if (!layer2) closeFx(activeDevice)                // V-Pots back to the mixer
    seenIns = null
}

