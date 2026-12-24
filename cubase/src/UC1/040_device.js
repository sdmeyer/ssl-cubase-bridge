
var midiremote_api = require('midiremote_api_v1')

var deviceDriver = midiremote_api.makeDeviceDriver('Community', 'UC1 Bridge', 'PoC')
var midiInput = deviceDriver.mPorts.makeMidiInput('UC1 Bridge')
var midiOutput = deviceDriver.mPorts.makeMidiOutput('UC1 Bridge')
deviceDriver.makeDetectionUnit().detectPortPair(midiInput, midiOutput)
    .expectInputNameEquals('UC1 Bridge')
    .expectOutputNameEquals('UC1 Bridge')

var surface = deviceDriver.mSurface
var CH_KNOB = 0, CH_BUTTON = 1, CH_PULSE = 2
var DEV = 0x43

var BTN_CHANNEL_IN = 0x1E, BTN_BC_IN = 0x0C, BTN_FINE = 0x1F
var BTN_SOLO = 0x1C, BTN_CUT = 0x1D, BTN_SOLO_CLEAR = 0x1B, BTN_POLARITY = 0x19
var PLUGIN_KEYS = [0x08, 0x09, 0x0A, 0x0B, 0x14, 0x15, 0x16, 0x17, 0x18, 0x1A]

