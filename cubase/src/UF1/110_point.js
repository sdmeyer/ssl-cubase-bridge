// ------------------------------------------------------------ the 360 key: the fader on what you point at
// The fader takes the control under the mouse, in Cubase or in a plug-in that tells Cubase what is there. Many
// don't: for those it takes the plug-in control last touched on the selected track. A hand on the fader holds on to the
// control, so the mouse is free to go; SEL holds it for longer. 360 again, or MASTER: the selected track's volume.
var pointOn = false, pointHeld = false, pointHand = false, pointFree = 0
var mouseName = '', mouseOf = '', mouseText = ''      // what is under the mouse
var atName = '', atOf = ''               // ... when the fader took it: while it is held the mouse may be anywhere
var touched = null                       // { obj, tag, name, of, base }: the plug-in control last touched
var pointFrom = 'mouse'                  // 'mouse' or 'touched'
var pointNot = { obj: -1, tag: -1, t: 0 }          // looked at a moment ago: not one of these
var pointNew = null                      // { obj, tag, t }: moved just now, perhaps with others
var pointBurst = { obj: -1, tag: -1, t: 0 }, pointWrote = 0, pointAgain = 0
var subPoint = stripArea.makeSubPage('Point'), subTouched = stripArea.makeSubPage('Last touched')
var pointLock = surface.makeCustomValueVariable('uf1PointLock'), pointWatch = surface.makeCustomValueVariable('uf1PointWatch')
var pointReady = false
;[subPoint, subTouched].forEach(function (sp) {
    page.makeValueBinding(enc[0].mSurfaceValue, sel.mValue.mPan).setSubPage(sp)
    page.makeValueBinding(keys['Solo'].mSurfaceValue, sel.mValue.mSolo).setTypeToggle().setSubPage(sp)
    page.makeValueBinding(keys['Cut'].mSurfaceValue, sel.mValue.mMute).setTypeToggle().setSubPage(sp)
})
page.makeValueBinding(fader.mSurfaceValue, page.mCustom.makeHostValueVariable('uf1PointTouched')).setSubPage(subTouched)
try {
    var underMouse = host.mMouseCursor.mValueUnderMouse
    page.makeValueBinding(fader.mSurfaceValue, underMouse).setValueTakeOverModeJump().setSubPage(subPoint)
    ;[subPoint, subTouched].forEach(function (sp) {
        page.makeValueBinding(pointWatch, underMouse).setSubPage(sp)
        page.makeValueBinding(pointLock, host.mMouseCursor.mValueLocked).setSubPage(sp)
    })
    underMouse.mOnTitleChange = function (activeDevice, am, objectTitle, valueTitle) {
        mouseName = String(valueTitle || '')
        mouseOf = String(objectTitle || '')
        if (pointOn && !pointHeld && !pointHand) pointPick(activeDevice, mouseName ? 'mouse' : 'touched')
    }
    underMouse.mOnDisplayValueChange = function (activeDevice, am, value, units) {
        mouseText = String(value) + (units ? ' ' + units : '')
        if (pointOn && pointFrom === 'mouse') pointPaint(activeDevice)
    }
    pointReady = true
} catch (e) { oops('point.load', e) }

function pointSub() { return pointFrom === 'touched' && touched ? subTouched : subPoint }
function pointPick(activeDevice, from) {
    if (from === 'touched' && !touched) from = 'mouse'
    if (from === 'mouse') { atName = mouseName; atOf = mouseOf }
    var moved = from !== pointFrom
    pointFrom = from
    if (moved) showStrip()
    pointPaint(activeDevice)
    if (from === 'touched') pointAgain = 3
}
function pointSet(activeDevice, on) {
    if (on && !pointReady) return
    if (!on && pointOn) pointLock.setProcessValue(activeDevice, 0)
    pointOn = on
    pointHeld = false
    pointFree = 0
    masterMode = false
    pointFrom = !mouseName && touched ? 'touched' : 'mouse'
    atName = mouseName; atOf = mouseOf
    if (on && touched) pointAgain = 3
    showStrip()
    paintStrip(activeDevice, gMapping)
    if (!on) forget('db')
    pointLamp(activeDevice)
}
function pointLamp(activeDevice) {
    lamp(activeDevice, '360', pointOn ? 2 : 1, !pointOn ? [127, 127, 127] : pointHeld ? [127, 80, 0] : [0, 90, 127])
}
function pointHold(activeDevice, on) {           // SEL
    pointHeld = on
    pointFree = 0
    if (pointFrom === 'mouse') pointLock.setProcessValue(activeDevice, on ? 1 : 0)
    pointLamp(activeDevice)
    if (on || pointHand) pointPaint(activeDevice)
    else pointPick(activeDevice, mouseName ? 'mouse' : 'touched')
}
function pointShort(t) { return String(t || '').replace(/\s*(dB|Hz|%|ms|s)$/i, '').replace(/\s*kHz$/i, 'k').replace(/\s+/g, '') }
function pointPaint(activeDevice) {
    if (!pointOn) return
    var t = pointFrom === 'touched' ? touched : null, name = t ? t.name : atName, of = t ? t.of : atOf, text = mouseText
    if (t) try { text = PluginRoles.shown(da, gMapping, t.obj, t.tag) } catch (e) { text = '' }
    send(activeDevice, 'name', sysex(0x01, ascii(name || 'Point at', 24)))
    send(activeDevice, 'line', sysex(0x03, ascii(name ? of : 'a control', 19)))
    send(activeDevice, 'num', sysex(0x06, []))
    send(activeDevice, 'col', sysex(0x02, [100, 104, 112, 1]))
    send(activeDevice, 'db', sysex(0x04, ascii(name ? pointShort(text) : '', 6)))
    showJog(activeDevice)
}
function pointMotor(activeDevice, always) {      // to where the touched control is (the hand has it: the bridge waits)
    if (!pointOn || pointFrom !== 'touched' || !touched) return
    var v
    try { v = Math.round(da.getParameterProcessValue(gMapping, touched.obj, touched.tag) * 16383) } catch (e) { touched = null; pointPick(activeDevice, 'mouse'); return }
    var msg = [0xE0, v & 0x7F, (v >> 7) & 0x7F]
    if (always) forget('pb')
    send(activeDevice, 'pb', msg)
}
// a parameter of the selected track moved. By hand when it is a control of an insert whose window is open or of the
// instrument, and not one of many at once (a preset, automation)
function pointHeard(activeDevice, objID, tag) {
    var t = new Date().getTime(), burst = t - pointBurst.t < 60 && (pointBurst.obj !== objID || pointBurst.tag !== tag)
    if (touched && touched.obj === objID && touched.tag === tag) {
        pointBurst = { obj: objID, tag: tag, t: t }
        if (pointOn && pointFrom === 'touched') { if (!pointHand) pointMotor(activeDevice); pointPaint(activeDevice) }
        else if (pointOn && !pointHeld && !pointHand && !mouseName) pointPick(activeDevice, 'touched')
        return
    }
    if (tag === PluginRoles.TAG_SLOT_EDIT || tag === PluginRoles.TAG_SLOT_BYPASS || tag === PluginRoles.TAG_SLOT_TYPE) return
    pointBurst = { obj: objID, tag: tag, t: t }
    if (burst) pointNew = null
    if (burst || pointHeld || pointHand || t - pointWrote < 400) return
    if (pointNot.obj === objID && pointNot.tag === tag && t - pointNot.t < 1000) return
    if (!pointNew || pointNew.obj !== objID || pointNew.tag !== tag) pointNew = { obj: objID, tag: tag, t: t }
    else if (t - pointNew.t > 70) pointTake(activeDevice)
}
// the one that moved, once nothing else moved with it
function pointTake(activeDevice) {
    var objID = pointNew.obj, tag = pointNew.tag, t = new Date().getTime(), ins = null
    pointNew = null
    if (pointHeld || pointHand || !gMapping) return
    try {
        var list = PluginRoles.inserts(da, gMapping), i
        for (i = 0; i < list.length; i++) if (list[i].obj === objID && da.getParameterProcessValue(gMapping, list[i].slotObj, PluginRoles.TAG_SLOT_EDIT) > 0.5) ins = list[i]
        if (!ins) { var it = PluginRoles.instrument(da, gMapping); if (it && it.obj === objID) ins = it }
        if (!ins) { pointNot = { obj: objID, tag: tag, t: t }; return }
        if (typeof da.isParameterAutomatable === 'function' && da.isParameterAutomatable(gMapping, objID, tag) === false) { pointNot = { obj: objID, tag: tag, t: t }; return }      // a meter
        touched = { obj: objID, tag: tag, name: String(da.getParameterTitle(gMapping, objID, tag, 64)), of: String(ins.name || ''), base: da.getBaseObjectID(gMapping) }
    } catch (e) { oops('point.heard', e); return }
    if (pointOn && (!mouseName || pointFrom === 'touched')) pointPick(activeDevice, 'touched')
}
function pointPoll(activeDevice) {               // ~7 a second
    if (touched) pointTrack(activeDevice)
    if (pointNew && new Date().getTime() - pointNew.t > 70) pointTake(activeDevice)
    if (pointFree && new Date().getTime() > pointFree) {
        pointFree = 0
        if (pointOn && !pointHeld) {
            pointLock.setProcessValue(activeDevice, 0)
            pointPick(activeDevice, mouseName ? 'mouse' : 'touched')
        }
    }
    if (pointAgain) { pointAgain--; pointMotor(activeDevice, true) }       // Cubase puts the fader at the binding's own value first
}
function pointTrack(activeDevice) {              // another track: the control touched was on the one before
    var base = -1
    if (!touched) return
    try { base = da.getBaseObjectID(gMapping) } catch (e) { oops('point.track', e) }
    if (base === touched.base) return
    touched = null
    if (pointOn && pointFrom === 'touched') pointPick(activeDevice, 'mouse')
}
if (touch) touch.mOnProcessValueChange = function (activeDevice, v) {
    pointHand = v > 0.5
    if (!pointOn || pointHeld) return
    if (pointHand) { pointFree = 0; if (pointFrom === 'mouse' && mouseName) pointLock.setProcessValue(activeDevice, 1) }
    else pointFree = new Date().getTime() + 1200
}
function pointFader(activeDevice, value) {       // the fader moved by hand while it has the touched control
    if (!pointOn || pointFrom !== 'touched' || !touched || !pointHand) return
    pointWrote = new Date().getTime()
    try { da.setParameterProcessValue(gMapping, touched.obj, touched.tag, value) } catch (e) { oops('point.fader', e) }
    pointPaint(activeDevice)
}
;[subPoint, subTouched].forEach(function (sp) {
    sp.mOnActivate = function (activeDevice) { masterMode = false; pointPaint(activeDevice); paintSoftKeys(activeDevice); widthRoute(activeDevice) }
})

var pointKey = function (activeDevice) { pointSet(activeDevice, !pointOn) }
if (userKey('360')) bindUserKey('360', pointKey)
else onPress['360'] = pointKey
var selBefore = onPress['Sel'], masterBefore = onPress['Master']
onPress['Sel'] = function (activeDevice) {
    if (pointOn && !shiftHeld) pointHold(activeDevice, !pointHeld)
    else if (!pointOn) selBefore(activeDevice)
}
onPress['Master'] = function (activeDevice) {
    if (pointOn) pointSet(activeDevice, false)
    masterBefore(activeDevice)
}
// a plug-in V-Pot's push: its default (synth tracks; Focus Quick Controls have none to go to)
;[0, 1, 2, 3].forEach(function (i) {
    onPress['V-Pot ' + (i + 1) + ' Push'] = function (activeDevice) {
        if (!synthOn || !synthFour[i] || !gMapping) return
        if (PluginRoles.toDefault(da, gMapping, synthObj, synthFour[i].param)) paintSynthPot(activeDevice, i)
    }
})
