
var midiremote_api = require('midiremote_api_v1')

var deviceDriver = midiremote_api.makeDeviceDriver('Community', 'UF1 Bridge', 'PoC')
var midiInput = deviceDriver.mPorts.makeMidiInput('UF1 Bridge')
var midiOutput = deviceDriver.mPorts.makeMidiOutput('UF1 Bridge')
deviceDriver.makeDetectionUnit().detectPortPair(midiInput, midiOutput)
    .expectInputNameEquals('UF1 Bridge')
    .expectOutputNameEquals('UF1 Bridge')

var surface = deviceDriver.mSurface
var CH_STRIP = 0, CH_BUTTON = 1, CH_PULSE = 2
var DEV = 0x46

