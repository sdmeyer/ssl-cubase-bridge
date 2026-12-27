// ------------------------------------------------------------ knob turns and key presses

function learnSend(activeDevice, fields) {
    midiOutput.sendMidi(activeDevice, sysex(0x40, PluginRoles.learnText(fields)))
}

function turn(activeDevice, k, d) {
    lastTurn = { k: k, t: now() }
    if (learnOn && gMapping) {
        if (pending && now() - pending.t < 30000) {       // put the touched control on this knob
            var ins = pending.ins
            learnSend(activeDevice, [ins.cid, ins.name, 'uc1', String(k), String(pending.tag), pending.title])
            focusSlot = ins.slot
            readout(activeDevice, k, 'Learned', PluginRoles.label(pending.title))
            pending = null
            return
        }
        if (shiftHeld) {                                    // SHIFT + turn: back to automatic
            var le = entryForKnob(k)
            if (le) learnSend(activeDevice, [le.cid, le.name, 'uc1', String(k), '-1', ''])
            return
        }
    }
    if ((mode !== 'SSL' && !(cubeHeld && isBcKnob(k))) || !gMapping) return
    var e = entryForKnob(k)
    if (!e || !(k in e.knob)) return
    var am = gMapping, tag = e.knob[k]
    if (e.invert[k]) d = -d
    lastOwnWrite = now()
    var ed = e.da || da
    var nv = PluginRoles.nudge(ed, am, e.obj, tag, (fine ? 0.002 : 0.01) * d, !fine)
    readout(activeDevice, k, e.label[k] || KNOB_LABELS[k], PluginRoles.shown(ed, am, e.obj, tag))
    ring(activeDevice, k, e.invert[k] ? 1 - nv : nv, bypassed(e, am))
}

function toggleParam(am, obj, tag, name, d) {
    d = d || da
    var v = d.getParameterProcessValue(am, obj, tag)
    var nv = /colou?r/i.test(name || '') ? (v > 0.75 ? 0 : v + 0.5) : (v > 0.5 ? 0 : 1)
    d.setParameterProcessValue(am, obj, tag, nv)
    return d.getParameterProcessValue(am, obj, tag)
}

function press(activeDevice, b) {
    if (b === BTN_FINE) {
        fine = !fine
        led(activeDevice, BTN_FINE, fine ? 1 : 0)
        return
    }
    if (cubeHeld && mode !== 'SSL' && b === BTN_BC_IN && gMapping && found.bc) {
        lastOwnWrite = now()
        toggleParam(gMapping, found.bc.byObj, found.bc.byTag, '', found.bc.da)
        paintCubase(activeDevice)
        return
    }
    if (mode !== 'SSL' || !gMapping) return
    var am = gMapping
    lastOwnWrite = now()
    if (b === BTN_CHANNEL_IN && found.cs) {
        toggleParam(am, found.cs.byObj, found.cs.byTag, '')
        paintSSL(activeDevice, am)
    } else if (b === BTN_BC_IN && found.bc) {
        toggleParam(am, found.bc.byObj, found.bc.byTag, '', found.bc.da)
        paintSSL(activeDevice, am)
    } else if (b === BTN_POLARITY && found.cs && found.cs.polarity !== undefined) {
        led(activeDevice, BTN_POLARITY, toggleParam(am, found.cs.obj, found.cs.polarity, '') > 0.5 ? 1 : 0)
    } else if (found.cs && b in found.cs.key) {
        toggleParam(am, found.cs.obj, found.cs.key[b], found.cs.keyName[b])
        paintSSL(activeDevice, am)
    }
}


