// ------------------------------------------------------------ mapping

var page = deviceDriver.mMapping.makePage('UC1')
var host = page.mHostAccess
var sel = host.mTrackSelection.mMixerChannel
var area = page.makeSubPageArea('Mode')
var subSSL = area.makeSubPage('SSL plug-in')
var subCubase = area.makeSubPage('Cubase channel')
var mode = 'SSL'
var cubeHeld = false        // the app's Mixer has the selected track's Cubase CS open: the knobs stay on Cubase's channel
var gMapping = null
var fine = false
var lastTurn = { k: -1, t: 0 }

// track-level keys, any mode
page.makeValueBinding(buttons[BTN_SOLO].mSurfaceValue, sel.mValue.mSolo).setTypeToggle()
bindSoloMute()
var soloVar = surface.makeCustomValueVariable('uc1Solo')      // SHIFT + SOLO: this track soloed
page.makeValueBinding(soloVar, sel.mValue.mSolo)
page.makeValueBinding(buttons[BTN_CUT].mSurfaceValue, sel.mValue.mMute).setTypeToggle()
try { page.makeCommandBinding(buttons[BTN_SOLO_CLEAR].mSurfaceValue, 'Edit', 'Deactivate All Solo') } catch (e) { oops('mapping.load', e) }
page.makeActionBinding(pulses[0].mSurfaceValue, host.mTrackSelection.mAction.mPrevTrack)
page.makeActionBinding(pulses[1].mSurfaceValue, host.mTrackSelection.mAction.mNextTrack)
page.makeValueBinding(pulses[4].mSurfaceValue, host.mTransport.mValue.mStart).setTypeToggle()
page.makeValueBinding(pulses[5].mSurfaceValue, host.mTransport.mValue.mStop)
try { page.makeCommandBinding(pulses[6].mSurfaceValue, 'Transport', 'Nudge Cursor Left') } catch (e) { oops('mapping.load.2', e) }
try { page.makeCommandBinding(pulses[7].mSurfaceValue, 'Transport', 'Nudge Cursor Right') } catch (e) { oops('mapping.load.3', e) }
if (sel.mValue.mVUMeter) page.makeValueBinding(meterVar, sel.mValue.mVUMeter)

// Cubase-channel fallback
var pf = sel.mPreFilter, eq = sel.mChannelEQ
var cubaseKnobs = {}
function fb(k, hostValue, label) {
    if (!hostValue) return
    page.makeValueBinding(knobs[k].mSurfaceValue, hostValue).setSubPage(subCubase)
    cubaseKnobs[k] = label
}
if (pf) {
    fb(0, pf.mHighCutFreq, 'High Cut')
    fb(1, pf.mLowCutFreq, 'Low Cut')
    fb(12, pf.mGain, 'Pre Gain')
    if (pf.mPhaseSwitch)
        page.makeValueBinding(buttons[BTN_POLARITY].mSurfaceValue, pf.mPhaseSwitch)
            .setTypeToggle().setSubPage(subCubase)
}
if (eq) {
    fb(2, eq.mBand4.mGain, 'EQ4 Gain'); fb(3, eq.mBand4.mFreq, 'EQ4 Freq')
    fb(4, eq.mBand3.mGain, 'EQ3 Gain'); fb(5, eq.mBand3.mFreq, 'EQ3 Freq'); fb(6, eq.mBand3.mQ, 'EQ3 Q')
    fb(7, eq.mBand2.mGain, 'EQ2 Gain'); fb(8, eq.mBand2.mFreq, 'EQ2 Freq'); fb(9, eq.mBand2.mQ, 'EQ2 Q')
    fb(10, eq.mBand1.mFreq, 'EQ1 Freq'); fb(11, eq.mBand1.mGain, 'EQ1 Gain')
}
fb(22, sel.mValue.mVolume, 'Volume')

function wireFallbackDisplay(k) {
    knobs[k].mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        if (mode === 'Cubase' && cubaseKnobs[k]) ring(activeDevice, k, value, false)
    }
    knobs[k].mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
        if (mode !== 'Cubase' || !cubaseKnobs[k]) return
        if (lastTurn.k === k && now() - lastTurn.t < 1500)
            readout(activeDevice, k, cubaseKnobs[k], String(value) + (units ? ' ' + units : ''))
    }
}
for (var w = 0; w < KNOB_IDS.length; w++) wireFallbackDisplay(KNOB_IDS[w])

