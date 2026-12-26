// ------------------------------------------------------------ learn mode (QUICK 1)
// Learned maps belong to the plug-in (its VST3 class ID) and are kept by the
// bridge in maps.json, so they apply in every project. The UC1 learns at the
// same time: the bridge passes learn mode on.

var KEY_LEARN = 0x43
var learnOn = false
var pending = null                   // { obj, tag, title, t }: the control touched last
var lastOwnWrite = 0
var RED = [127, 0, 0]

function lightLearn(activeDevice) {
    send(activeDevice, 'g' + KEY_LEARN, sysex(0x07, KEY_LEARN, [learnOn ? 2 : 1].concat(learnOn ? RED : WHITE)))
}
function bridgeText(activeDevice, cmd, fields) {
    midiOutput.sendMidi(activeDevice, sysex(cmd, 0, PluginRoles.learnText(fields)))
}
onKey[KEY_LEARN] = function (activeDevice) {
    if (shiftHeld) {                                     // SHIFT + QUICK 1: forget this plug-in's map
        var obj = fxView ? fxView.obj : (openSlot ? openSlot.obj : -1)
        var c = fxView ? fxView.cid : (obj >= 0 ? PluginRoles.cid(da, gMapping, obj) : '')
        if (c) bridgeText(activeDevice, 0x42, [c])
        return
    }
    learnOn = !learnOn
    pending = null
    lightLearn(activeDevice)
    midiOutput.sendMidi(activeDevice, sysex(0x45, 0, [learnOn ? 1 : 0]))
}

// a control on the effect / instrument shown on the V-Pots was touched
function learnTouched(objID, tag) {
    if (!learnOn || !fxView || objID !== fxView.obj) return
    if (new Date().getTime() - lastOwnWrite < 400) return      // our own V-Pot turn
    var title = ''
    try { title = String(da.getParameterTitle(gMapping, objID, tag, 64)) } catch (e) { oops('learn_mode.learnTouched', e) }
    pending = { obj: objID, tag: tag, title: title, t: new Date().getTime() }
}

// V-Pot i turned in learn mode: put the touched control on it, or (SHIFT)
// give it back to the automatic mapping
function learnTurn(activeDevice, i) {
    var now = new Date().getTime()
    if (pending && pending.obj === fxView.obj && now - pending.t < 30000) {
        bridgeText(activeDevice, 0x40, [fxView.cid, fxView.name, 'uf8', String(i + fxView.off), String(pending.tag), pending.title])
        fxView.pots[i] = { param: { tag: pending.tag, title: pending.title }, label: PluginRoles.label(pending.title, { synth: !!synthView }) }
        pending = null
        paintFxPot(activeDevice, i)
        return true
    }
    if (shiftHeld) {
        bridgeText(activeDevice, 0x40, [fxView.cid, fxView.name, 'uf8', String(i + fxView.off), '-1', ''])
        return true
    }
    return false
}

