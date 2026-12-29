// ---- strips
function wireStrip(i) {
    var s = strips[i]
    var ch = bank.makeMixerBankChannel()
    s.ch = ch

    // fader = volume, except under FLIP where it takes the V-Pot's job
    for (var fv = 0; fv < modes.length; fv++)
        page.makeValueBinding(s.fader.mSurfaceValue, ch.mValue.mVolume).setValueTakeOverModeJump().setSubPage(modes[fv].sub)
    page.makeValueBinding(s.fader.mSurfaceValue, ch.mValue.mVolume).setValueTakeOverModeJump().setSubPage(qcSub)
    page.makeValueBinding(s.fader.mSurfaceValue, ch.mValue.mPan).setValueTakeOverModeJump().setSubPage(modes[0].flip)
    page.makeValueBinding(s.vpot.mSurfaceValue, ch.mValue.mVolume).setSubPage(modes[0].flip)
    page.makeValueBinding(s.solo.mSurfaceValue, ch.mValue.mSolo).setTypeToggle()
    s.soloVar = surface.makeCustomValueVariable('soloOnly' + i)          // SHIFT + SOLO
    page.makeValueBinding(s.soloVar, ch.mValue.mSolo)
    page.makeValueBinding(s.cut.mSurfaceValue, ch.mValue.mMute).setTypeToggle()
    page.makeValueBinding(s.sel.mSurfaceValue, ch.mValue.mSelected).setTypeToggle().setSubPage(selSubs[0])
    s.selVar = surface.makeCustomValueVariable('stripSelected' + i)      // which strip is selected; selects it
    page.makeValueBinding(s.selVar, ch.mValue.mSelected)
    s.selVar.mOnProcessValueChange = function (activeDevice, v) { stripSel[i] = v > 0.5 }
    page.makeValueBinding(s.sel.mSurfaceValue, ch.mValue.mRecordEnable).setTypeToggle().setSubPage(selSubs[1])
    if (ch.mValue.mVUMeter) page.makeValueBinding(s.meter, ch.mValue.mVUMeter)

    page.makeValueBinding(s.vpot.mSurfaceValue, ch.mValue.mPan).setSubPage(modes[0].sub)
    for (var m = 1; m < modes.length; m++) {
        var slot = ch.mSends.getByIndex(modes[m].send)
        page.makeValueBinding(s.vpot.mSurfaceValue, slot.mLevel).setSubPage(modes[m].sub)
        page.makeValueBinding(s.fader.mSurfaceValue, slot.mLevel).setValueTakeOverModeJump().setSubPage(modes[m].flip)
        page.makeValueBinding(s.vpot.mSurfaceValue, ch.mValue.mVolume).setSubPage(modes[m].flip)
    }
    s.panVar = surface.makeCustomValueVariable('stripPan' + i)
    page.makeValueBinding(s.panVar, ch.mValue.mPan)
    s.sendOnVar = surface.makeCustomValueVariable('sendOn' + i)
    s.sendPreVar = surface.makeCustomValueVariable('sendPre' + i)
    for (var m3 = 1; m3 < modes.length; m3++) {
        var sl = ch.mSends.getByIndex(modes[m3].send), subs3 = [modes[m3].sub, modes[m3].flip]
        for (var k3 = 0; k3 < 2; k3++) {
            page.makeValueBinding(s.sendOnVar, sl.mOn).setSubPage(subs3[k3])
            if (sl.mPrePost) page.makeValueBinding(s.sendPreVar, sl.mPrePost).setSubPage(subs3[k3])
        }
        sl.mLevel.mOnTitleChange = (function (sn) {
            return function (activeDevice, am, objectTitle, valueTitle) {
                // Cubase names the destination here, or not: read from the slots themselves when they can be
                // (readDests). Ignored when it is just our own track or "Send n"
                if (destRead[i]) return
                var t = String(objectTitle || ''), v = String(valueTitle || '')
                var dest = t && !/^send ?\d*$/i.test(t) && t !== chTitle[i] ? t : (v && !/level|^send ?\d*$/i.test(v) ? v : '')
                ;(sendDest[sn] || (sendDest[sn] = []))[i] = dest
                var m = sendMode()
                if (m && m.send === sn) paintSendStrip(activeDevice, i)
            }
        })(modes[m3].send)
    }
    s.sendOnVar.mOnProcessValueChange = function (activeDevice, v) { sendOn[i] = v > 0.5; paintSendStrip(activeDevice, i) }
    s.sendPreVar.mOnProcessValueChange = function (activeDevice, v) { sendPre[i] = v > 0.5; paintSendStrip(activeDevice, i) }
    s.vpotPush.mSurfaceValue.mOnProcessValueChange = function (activeDevice, v) {
        if (v > 0.5 && combinedHere(i)) {                 // combined panner: position <-> width
            if (shiftHeld) panReset(activeDevice, i)      // SHIFT + push: centre, full width
            else setWidthMode(activeDevice, i, !widthMode[i], false)
            paintPan(activeDevice, i)
            return
        }
        if (v < 0.5) return
        if (fxView || csView) { potDefault(activeDevice, i); return }
        if (panActive()) { s.panVar.setProcessValue(activeDevice, 0.5); return }      // PAN: the centre
        if (!sendMode()) return
        if (shiftHeld) s.sendPreVar.setProcessValue(activeDevice, sendPre[i] ? 0 : 1)
        else s.sendOnVar.setProcessValue(activeDevice, sendOn[i] === false ? 1 : 0)
    }
    // top soft key above the strip: that track's instrument or Channel Settings
    s.instWinVar = surface.makeCustomValueVariable('instWin' + i)
    s.editWinVar = surface.makeCustomValueVariable('editWin' + i)
    try { page.makeValueBinding(s.instWinVar, ch.mValue.mInstrumentOpen) } catch (e) { oops('strips.s.vpotPush.mSurfaceValue.mOnProcessValueChange', e) }
    try { page.makeValueBinding(s.editWinVar, ch.mValue.mEditorOpen) } catch (e) { oops('strips.s.vpotPush.mSurfaceValue.mOnProcessValueChange.2', e) }
    s.instWinVar.mOnProcessValueChange = function (activeDevice, v) { instWin[i] = v > 0.5; paintTopSoft(activeDevice, i) }
    s.editWinVar.mOnProcessValueChange = function (activeDevice, v) { editWin[i] = v > 0.5; paintTopSoft(activeDevice, i) }
    onKey[0x18 + i] = function (activeDevice) { topSoftPress(activeDevice, i) }
    var q = selQc.getByIndex(i)
    page.makeValueBinding(s.vpot.mSurfaceValue, q).setSubPage(qcSub)
    page.makeValueBinding(s.vpot.mSurfaceValue, q).setSubPage(qcFlipSub)
    page.makeValueBinding(s.fader.mSurfaceValue, q).setValueTakeOverModeJump().setSubPage(qcFlipSub)
    page.makeValueBinding(s.fader.mSurfaceValue, q).setValueTakeOverModeJump().setSubPage(qcFaderSub)
    q.mOnTitleChange = function (activeDevice, am, objectTitle, valueTitle) {
        qcNames[i] = valueTitle ? PluginRoles.label(valueTitle, { synth: true }) : ''
        if (qcView) midiOutput.sendMidi(activeDevice, sysex(0x01, i, ascii(qcNames[i] || ('QC ' + (i + 1)), 24)))
        if (fxView && fxView.synth && fxView.qcFaders) paintSynthStrip(activeDevice, i)
    }

    ch.mOnTitleChange = function (activeDevice, activeMapping, title) {
        if (chTitle[i] !== String(title || '')) { panStale[i] = true; widthMode[i] = false }
        chTitle[i] = String(title || '')
        send(activeDevice, 'name' + i, sysex(0x01, i, ascii(title, 24)))
        send(activeDevice, 'tn' + i, sysex(0x39, i, ascii(title, 24)))   // the track, for the SSL plug-in meters
        paintSendStrip(activeDevice, i)
    }
    ch.mOnColorChange = function (activeDevice, activeMapping, r, g, b, a, isActive) {
        chRgb[i] = [Math.round(r * 127), Math.round(g * 127), Math.round(b * 127)]
        chActive[i] = !!isActive
        paintTopSoft(activeDevice, i)
        sendColour(activeDevice, i)
        if (!isActive && !isInput(i)) {
            send(activeDevice, 'name' + i, sysex(0x01, i, []))
            send(activeDevice, 'low' + i, sysex(0x03, i, []))
            send(activeDevice, 'db' + i, sysex(0x04, i, []))
        }
    }
    s.fader.mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
        send(activeDevice, 'db' + i, sysex(0x04, i, ascii(String(value).replace(/\s*dB\s*$/i, ''), 6)))
    }
    s.fader.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        var v = Math.round(value * 16383)
        remember('pb' + i, [0xE0 | i, v & 0x7F, (v >> 7) & 0x7F])
    }
    s.vpot.mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
        if (sendMode()) { sendLevel[i] = String(value); paintSendStrip(activeDevice, i); return }
        potText[i] = String(value)                        // kept: shown again when a combined panner goes
        if (combinedHere(i)) return                       // the combined panner draws itself
        send(activeDevice, 'low' + i, sysex(0x03, i, ascii(value, 7)))
    }
    s.vpot.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        potValue[i] = value
        if (combinedHere(i)) return
        send(activeDevice, 'ring' + i, sysex(0x06, i, [Math.round(value * 127)]))
    }
    // Cubase's meter value is linear amplitude (1.0 = 0 dBFS), as on the UC1.
    // Sent as 0-127 = -60..0 dB; the bridge puts it on SSL's -55..0 dB scale.
    s.meter.mOnProcessValueChange = function (activeDevice, value) {
        var db = value > 0 ? 20 * Math.log(value) / Math.LN10 : -120
        var v = Math.max(0, Math.min(127, Math.round((db + 60) / 60 * 127)))
        if (activeDevice.getState('m' + i) === String(v)) return
        activeDevice.setState('m' + i, String(v))
        midiOutput.sendMidi(activeDevice, sysex(0x05, i, [v]))
    }
}
for (var j = 0; j < 8; j++) wireStrip(j)

