// ------------------------------------------------------------ surface

var onPress = {}                     // key name -> function (activeDevice)
var shiftHeld = false
function makeButton(x, y, id, name) {
    var b = surface.makeButton(x, y, 2, 1)
    b.mSurfaceValue.mMidiBinding.setInputPort(midiInput).setOutputPort(midiOutput)
        .bindToNote(CH_BUTTON, id)
    b.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        remember('n' + id, [0x90 | CH_BUTTON, id, value > 0.5 ? 127 : 0])
        if (name === 'Shift') {
            shiftHeld = value > 0.5
            try { (shiftHeld ? zoneShift : zonePlain).mAction.mActivate.trigger(gMapping) } catch (e) { oops('surface.b.mSurfaceValue.mOnProcessValueChange', e) }
        }
        if (value > 0.5 && onPress[name]) onPress[name](activeDevice)
    }
    return b
}

var fader = surface.makeFader(0, 4, 2, 8)
fader.mSurfaceValue.mMidiBinding.setInputPort(midiInput).setOutputPort(midiOutput).bindToPitchBend(0)
if (fader.mSurfaceValue.mTouchState) {
    var touch = surface.makeCustomValueVariable('faderTouch')
    touch.mMidiBinding.setInputPort(midiInput).bindToNote(CH_STRIP, 104)
    fader.mSurfaceValue.mTouchState.bindTo(touch)
}

var enc = []   // 0 above-fader pot, 1-4 V-Pots, 5 channel encoder, 6 jog
for (var e = 0; e < 7; e++) {
    var kn = surface.makeKnob(e < 5 ? e * 2 : 12 + (e - 5) * 3, e < 5 ? 0 : 4, 2, 2)
    kn.mSurfaceValue.mMidiBinding.setInputPort(midiInput)
        .bindToControlChange(CH_STRIP, 16 + e).setTypeRelativeSignedBit()
    enc.push(kn)
}
var pulse = []
for (var p = 0; p < 4; p++) {
    var pb = surface.makeButton(12 + p, 7, 1, 1)
    pb.mSurfaceValue.mMidiBinding.setInputPort(midiInput).bindToNote(CH_PULSE, p)
    pulse.push(pb)
}

var KEYS = [
    ['Pot Push', 0x08], ['V-Pot 1 Push', 0x09], ['V-Pot 2 Push', 0x0A], ['V-Pot 3 Push', 0x0B],
    ['V-Pot 4 Push', 0x0C], ['Channel Push', 0x0D], ['Channel Soft', 0x18],
    ['Soft 1', 0x19], ['Soft 2', 0x1A], ['Soft 3', 0x1B], ['Soft 4', 0x1C],
    ['Solo', 0x1D], ['Cut', 0x1E], ['Sel', 0x1F],
    ['Mode', 0x20], ['Bank Left', 0x21], ['5-8', 0x22], ['Bank Right', 0x23],
    ['Left', 0x24], ['360', 0x25], ['Right', 0x26], ['Scrub', 0x27],
    ['Nav Up', 0x28], ['Nav Left', 0x29], ['Nav Centre', 0x2A], ['Nav Right', 0x2B], ['Nav Down', 0x2C],
    ['T Left', 0x30], ['T Right', 0x31], ['Cycle', 0x32], ['Click', 0x33],
    ['T 1', 0x34], ['T 2', 0x35], ['Shift', 0x36],
    ['Flip', 0x38], ['Master', 0x39], ['Rewind', 0x3A], ['Forward', 0x3B],
    ['Stop', 0x3C], ['Play', 0x3D], ['Record', 0x3E],
    ['Foot 1', 0x00], ['Foot 2', 0x01]
]
var keys = {}
for (var k = 0; k < KEYS.length; k++)
    keys[KEYS[k][0]] = makeButton(20 + (k % 8) * 2, Math.floor(k / 8), KEYS[k][1], KEYS[k][0])

// USER 1-3 (hold MODE, key 2, 3 or 4): eight V-Pots in each (two pages of four: 5-8 flips the
// page) and the four screen keys. The bridge sends the keys on channel 5, note set * 20 + key,
// and the V-Pots on channel 5, CC 16 + set * 8 + n (relative). The script binds nothing to
// them, so each one is free for Cubase's MIDI Remote Mapping Assistant (keys: rows USER 1-3,
// columns 1-4; V-Pots: two rows of four for each USER mode, right of the keys). Whatever you
// map to a V-Pot is named on the large screen (SysEx 1C / 1D to the bridge).
var CH_USER = 4
var userKeys = []
for (var us = 0; us < 3; us++) for (var uk = 0; uk < 4; uk++) {
    var u = surface.makeButton(38 + uk * 2, us * 4, 2, 1)
    u.mSurfaceValue.mMidiBinding.setInputPort(midiInput).bindToNote(CH_USER, us * 20 + uk)
    userKeys.push(u)
}
var userPots = []
function makeUserPot(slot) {
    var kn = surface.makeKnob(47 + (slot % 4) * 2, Math.floor(slot / 8) * 4 + Math.floor((slot % 8) / 4) * 2, 2, 2)
    kn.mSurfaceValue.mMidiBinding.setInputPort(midiInput)
        .bindToControlChange(CH_USER, 16 + slot).setTypeRelativeSignedBit()
    var title = '', shown = ''
    function paint(activeDevice) {
        send(activeDevice, 'uvl' + slot, sysex(0x1C, title ? [slot].concat(ascii(title, 20), [9], ascii(shown, 10)) : [slot]))
    }
    kn.mSurfaceValue.mOnTitleChange = function (activeDevice, objectTitle, valueTitle) {
        title = String(valueTitle || objectTitle || '')
        paint(activeDevice)
        if (!title) send(activeDevice, 'uvb' + slot, sysex(0x1D, [slot, 0, 1]))
    }
    kn.mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
        shown = String(value) + (units ? ' ' + units : '')
        if (title) paint(activeDevice)
    }
    kn.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        if (title) send(activeDevice, 'uvb' + slot, sysex(0x1D, [slot, Math.round(value * 127), 0]))
    }
    return kn
}
for (var up = 0; up < 24; up++) userPots.push(makeUserPot(up))
