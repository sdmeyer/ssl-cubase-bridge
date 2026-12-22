// ------------------------------------------------------------ surface

var knobs = {}
for (var i = 0; i < KNOB_IDS.length; i++) {
    var k = KNOB_IDS[i]
    var kn = surface.makeKnob((i % 10) * 2, Math.floor(i / 10) * 2, 2, 2)
    kn.mSurfaceValue.mMidiBinding.setInputPort(midiInput)
        .bindToControlChange(CH_KNOB, k).setTypeRelativeSignedBit()
    knobs[k] = kn
}
var buttons = {}
for (var b = 0x08; b <= 0x1F; b++) {
    if (b === 0x0D) continue
    var bt = surface.makeButton(20 + ((b - 8) % 6) * 2, Math.floor((b - 8) / 6), 2, 1)
    bt.mSurfaceValue.mMidiBinding.setInputPort(midiInput).setOutputPort(midiOutput)
        .bindToNote(CH_BUTTON, b)
    buttons[b] = bt
}
var pulses = []
for (var p = 0; p < 8; p++) {      // 0-3 the two encoders; 4-7 TRANSPORT mode: play, stop, nudge < >
    var pb = surface.makeButton(20 + p, 6, 1, 1)
    pb.mSurfaceValue.mMidiBinding.setInputPort(midiInput).bindToNote(CH_PULSE, p)
    pulses.push(pb)
}
var meterVar = surface.makeCustomValueVariable('uc1Meter')

