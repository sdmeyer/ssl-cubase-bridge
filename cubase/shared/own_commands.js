// The bridge's own commands beside Cubase's, for any key that can hold a Cubase command (UF8 and UF1).
// Shared: edit here, then run tools/build_scripts.py.
// ==== BEGIN own_commands (shared; edit cubase/shared/own_commands.js, then run tools/build_scripts.py)
// A key's command, bound: something with setProcessValue(activeDevice, 1), whether it is Cubase's
// ([category, name] as in Key Commands) or one of the bridge's own, category 'SSL Bridge':
//   Back and play   the cursor 5 seconds back, and playing from there if it was stopped
//   Spill           the selected VCA, group or effect with only what is connected to it; again: all back (197_spill.js)
function bindCommand(id, category, name) {
    if (category !== 'SSL Bridge') {
        var v = surface.makeCustomValueVariable(id)
        page.makeCommandBinding(v, category, name)
        return v
    }
    if (name === 'Spill') return { setProcessValue: function (activeDevice, x) { if (x > 0.5) ownSpill(activeDevice) } }
    var back = surface.makeCustomValueVariable(id + 'Back'), play = surface.makeCustomValueVariable(id + 'Play')
    page.makeCommandBinding(back, 'Transport', 'Nudge Cursor -5 Seconds')
    page.makeValueBinding(play, page.mHostAccess.mTransport.mValue.mStart)
    return { setProcessValue: function (activeDevice, x) {
        if (x < 0.5) return
        back.setProcessValue(activeDevice, 1); back.setProcessValue(activeDevice, 0)
        play.setProcessValue(activeDevice, 1)
    } }
}
// ==== END own_commands
