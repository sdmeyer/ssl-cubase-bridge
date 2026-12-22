// ------------------------------------------------------------ screen colours
// Mixer view: each screen in its own track's colour. With a plug-in open, or a
// synth / Quick Control view on the V-Pots: every screen in the selected
// track's colour (the bridge does the same on LAYER 3).

var uniformSent = -1
function updateColours(activeDevice) {
    synthFlipApply(activeDevice)
    // every screen in the selected track's colour only while the V-Pots show one track's
    // plug-in / synth / Quick Controls; an open plug-in window alone (a channel strip the
    // UC1 has, followed from track to track) leaves each strip its own track colour
    var u = (fxView || qcView || layer2) ? 1 : 0
    if (u === uniformSent) return
    uniformSent = u
    midiOutput.sendMidi(activeDevice, sysex(0x35, 0, [u]))
}
host.mTrackSelection.mMixerChannel.mOnColorChange = function (activeDevice, am, r, g, b, a, isActive) {
    send(activeDevice, 'selcol', sysex(0x36, 0, [Math.round(r * 127), Math.round(g * 127), Math.round(b * 127)]))
}
