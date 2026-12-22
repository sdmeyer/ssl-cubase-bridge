// ------------------------------------------------------------ surface

var onKey = {}                       // key id -> function (activeDevice) on press

function makeButton(x, y, w, h, id) {
    var b = surface.makeButton(x, y, w, h)
    b.mSurfaceValue.mMidiBinding
        .setInputPort(midiInput).setOutputPort(midiOutput)
        .bindToNote(CH_BUTTON, id)
    b.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        // remember LED feedback Cubase sends through the binding
        remember('n' + id, [0x90 | CH_BUTTON, id, value > 0.5 ? 127 : 0])
        if (value > 0.5 && onKey[id]) onKey[id](activeDevice)
    }
    return b
}

function makePulse(x, y, note) {
    var b = surface.makeButton(x, y, 1, 1)
    b.mSurfaceValue.mMidiBinding.setInputPort(midiInput).bindToNote(CH_PULSE, note)
    return b
}

var strips = [], chTitle = []
for (var i = 0; i < 8; i++) {
    var x = i * 3, s = {}
    s.topSoft = makeButton(x, 0, 2, 1, 0x18 + i)
    s.vpot = surface.makeKnob(x, 1, 2, 2)
    s.vpot.mSurfaceValue.mMidiBinding.setInputPort(midiInput)
        .bindToControlChange(CH_STRIP, 16 + i).setTypeRelativeSignedBit()
    s.vpotPush = makeButton(x, 3, 2, 1, 0x08 + i)
    s.solo = makeButton(x, 4, 2, 1, 0x20 + 3 * i)
    s.cut = makeButton(x, 5, 2, 1, 0x21 + 3 * i)
    s.sel = makeButton(x, 6, 2, 1, 0x22 + 3 * i)
    s.fader = surface.makeFader(x, 7, 2, 8)
    s.fader.mSurfaceValue.mMidiBinding.setInputPort(midiInput).setOutputPort(midiOutput)
        .bindToPitchBend(i)
    if (s.fader.mSurfaceValue.mTouchState) {
        var touch = surface.makeCustomValueVariable('faderTouch' + i)
        touch.mMidiBinding.setInputPort(midiInput).bindToNote(CH_STRIP, 104 + i)
        s.fader.mSurfaceValue.mTouchState.bindTo(touch)
    }
    s.meter = surface.makeCustomValueVariable('meter' + i)
    strips.push(s)
}

var globalKeys = [
    ['Layer 1', 0x40], ['Layer 2', 0x41], ['Layer 3', 0x42],
    ['Quick 1', 0x43], ['Quick 2', 0x44], ['Quick 3', 0x45], ['360', 0x46],
    ['Send 1', 0x48], ['Send 2', 0x49], ['Send 3', 0x4A], ['Send 4', 0x4B],
    ['Send 5', 0x4C], ['Send 6', 0x4D], ['Send 7', 0x4E], ['Send 8', 0x4F],
    ['Plugin', 0x50], ['Channel', 0x51], ['Page Left', 0x52], ['Page Right', 0x53],
    ['Flip', 0x54], ['Auto Off', 0x58], ['Read', 0x59], ['Write', 0x5A],
    ['Trim', 0x5B], ['Latch', 0x5C], ['Touch', 0x5D],
    ['V-Pot', 0x68], ['Soft 1', 0x69], ['Soft 2', 0x6A], ['Soft 3', 0x6B],
    ['Soft 4', 0x6C], ['Soft 5', 0x6D], ['Pan', 0x6E], ['Fine', 0x6F],
    ['Norm', 0x70], ['Rec', 0x71], ['Auto', 0x72], ['Nav', 0x73],
    ['Nudge', 0x74], ['Focus', 0x75], ['Encoder Push', 0x76],
    ['Bank Left', 0x78], ['Bank Right', 0x79],
    ['Zoom Up', 0x7A], ['Zoom Left', 0x7B], ['Zoom Center', 0x7C],
    ['Zoom Right', 0x7D], ['Zoom Down', 0x7E],
    ['Foot 1', 0x00], ['Foot 2', 0x01]
]
var keys = {}, keyIds = {}
for (var k = 0; k < globalKeys.length; k++) {
    var col = k % 10, row = Math.floor(k / 10)
    keys[globalKeys[k][0]] = makeButton(25 + col * 2, row, 2, 1, globalKeys[k][1])
    keyIds[globalKeys[k][0]] = globalKeys[k][1]
}
var encoder = surface.makeKnob(25, 6, 2, 2)
encoder.mSurfaceValue.mMidiBinding.setInputPort(midiInput)
    .bindToControlChange(CH_STRIP, 60).setTypeRelativeSignedBit()
var encLeft = makePulse(27, 6, 0)
var encRight = makePulse(28, 6, 1)

