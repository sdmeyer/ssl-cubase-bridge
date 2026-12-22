// ---- effects on the V-Pots

// learned controls are numbered by V-Pot, plus 8 per synth page (page 2 = 8-15)
function mergeLearned(c, autoPots, off) {
    var out = autoPots.slice(), L = PluginRoles.learnedFor(c, 'uf8')
    off = off || 0
    for (var k in L) {
        var i = parseInt(k, 10) - off
        if (i >= 0 && i < 8) out[i] = { param: { tag: L[k].tag, title: L[k].title },
                                        label: PluginRoles.label(L[k].title, { synth: off > 0 || !!synthView }) }
    }
    return out
}

function openFx(activeDevice, ins, pots, off, extra) {
    var was = !!fxView
    var c = ins.cid || PluginRoles.cid(da, gMapping, ins.obj)
    off = off || 0
    fxView = { obj: ins.obj, name: ins.name, cid: c, off: off, autoPots: pots, pots: mergeLearned(c, pots, off) }
    if (extra) for (var k in extra) fxView[k] = extra[k]     // LAYER 2: synth, faders, keys, qcFaders
    if (!was) bridgeMsg(activeDevice, 0x30, [1])          // bridge: V-Pot turns come as SysEx
    paintFx(activeDevice)
    panRoute(activeDevice, false)
    lightModeKeys(activeDevice, vpotMode)
    updateColours(activeDevice)
}

function closeFx(activeDevice) {
    if (!fxView) return
    fxView = null
    bridgeMsg(activeDevice, 0x30, [0])
    for (var i = 0; i < 8; i++) {                          // mixer text and rings back
        midiOutput.sendMidi(activeDevice, cache['name' + i] || sysex(0x01, i, []))
        midiOutput.sendMidi(activeDevice, cache['low' + i] || sysex(0x03, i, []))
        if (cache['ring' + i]) midiOutput.sendMidi(activeDevice, cache['ring' + i])
    }
    lightModeKeys(activeDevice, vpotMode)
    updateColours(activeDevice)
    panRoute(activeDevice, true)
}

function paintFxPot(activeDevice, i) {
    var p = fxView.pots[i]
    if (fxView.synth) { paintSynthStrip(activeDevice, i); return }
    if (!p) {
        midiOutput.sendMidi(activeDevice, sysex(0x01, i, []))
        midiOutput.sendMidi(activeDevice, sysex(0x03, i, []))
        midiOutput.sendMidi(activeDevice, sysex(0x06, i, [0]))
        return
    }
    midiOutput.sendMidi(activeDevice, sysex(0x01, i, ascii(p.label, 24)))
    midiOutput.sendMidi(activeDevice, sysex(0x03, i, ascii(PluginRoles.shown(da, gMapping, fxView.obj, p.param.tag), 7)))
    var v = getParam(fxView.obj, p.param.tag)
    midiOutput.sendMidi(activeDevice, sysex(0x06, i, [Math.round((p.invert ? 1 - v : v) * 127)]))
}

// LAYER 2, like SSL's Plug-in Mixer: the fader's parameter as the strip's name and its value
// in the fader readout; the V-Pot's label and value on the value line, with its readout bar
function paintSynthStrip(activeDevice, i) {
    var p = fxView.pots[i], f = fxView.faders ? fxView.faders[i] : null
    var name = fxView.qcFaders ? (qcNames[i] || ('QC ' + (i + 1))) : (f ? f.label : '')
    midiOutput.sendMidi(activeDevice, sysex(0x01, i, ascii(name, 24)))
    if (p) {
        var val = String(PluginRoles.shown(da, gMapping, fxView.obj, p.param.tag) || '').substring(0, 8)
        var lab = String(p.label || '').substring(0, 18 - val.length)
        while (lab.length + val.length < 19) lab += ' '
        midiOutput.sendMidi(activeDevice, sysex(0x03, i, ascii(lab + val, 19)))
        var v = getParam(fxView.obj, p.param.tag)
        midiOutput.sendMidi(activeDevice, sysex(0x06, i, [Math.round((p.invert ? 1 - v : v) * 127)]))
    } else {
        midiOutput.sendMidi(activeDevice, sysex(0x03, i, []))
        midiOutput.sendMidi(activeDevice, sysex(0x06, i, [0]))
    }
    paintFxFader(activeDevice, i)
}

function paintFx(activeDevice) {
    if (!fxView || !gMapping) return
    for (var i = 0; i < 8; i++) paintFxPot(activeDevice, i)
}

function fxTurn(activeDevice, i, d) {
    if (!fxView || i >= 8 || !gMapping) return
    if (learnOn && learnTurn(activeDevice, i)) return
    if (!fxView.pots[i]) return
    lastOwnWrite = new Date().getTime()
    if (fxView.pots[i].invert) d = -d                  // 1176-style attack / release
    PluginRoles.nudgeParam(da, gMapping, fxView.obj, fxView.pots[i].param, 0.01 * d, true)
    paintFxPot(activeDevice, i)
}

