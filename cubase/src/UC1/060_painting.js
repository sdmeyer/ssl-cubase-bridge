// ------------------------------------------------------------ painting helpers

function ring(activeDevice, k, value, dim) {
    var v = Math.max(0, Math.min(16383, Math.round(value * 16383)))
    send(activeDevice, 'r' + k, sysex(0x03, [k, v >> 7, v & 0x7F, dim ? 1 : 0]))
}
function ringOff(activeDevice, k) {
    send(activeDevice, 'r' + k, sysex(0x0B, [k]))
}
function readout(activeDevice, k, label, value) {
    var sec = isBcKnob(k) ? 1 : 0
    midiOutput.sendMidi(activeDevice, sysex(0x04, [sec].concat(ascii(label, 20), [9], ascii(value, 10))))
}
function led(activeDevice, b, state) {   // 0 off, 1 on, 2 dim
    send(activeDevice, 'l' + b, sysex(0x08, [b, state]))
}

