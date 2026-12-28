// SHIFT + SOLO and SHIFT + CUT, for all three scripts. Shared: edit here, then run tools/build_scripts.py.
// ==== BEGIN solo_mute (shared; edit cubase/shared/solo_mute.js, then run tools/build_scripts.py)
// The bridge holds these presses back (services/solo_mute.py) and asks for them step by step (16):
// 0 every solo off, 1 every mute off, 2 this channel soloed
var clearSoloVar = null, clearMuteVar = null
function bindSoloMute() {                       // once the page is made
    clearSoloVar = surface.makeCustomValueVariable('clearSolo')
    clearMuteVar = surface.makeCustomValueVariable('clearMute')
    try { page.makeCommandBinding(clearSoloVar, 'Edit', 'Deactivate All Solo') } catch (e) { oops('solo_mute.solo', e) }
    try { page.makeCommandBinding(clearMuteVar, 'Edit', 'Unmute All') } catch (e) { oops('solo_mute.mute', e) }
}
function soloMute(activeDevice, what, soloVar) {
    var v = what === 1 ? clearMuteVar : clearSoloVar
    if (what === 2) { if (soloVar) soloVar.setProcessValue(activeDevice, 1); return }
    v.setProcessValue(activeDevice, 1)
    v.setProcessValue(activeDevice, 0)
}
// ==== END solo_mute
