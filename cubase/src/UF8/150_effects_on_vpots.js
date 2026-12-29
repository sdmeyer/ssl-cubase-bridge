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

// ---- the selected plug-in's UC1 map on the V-Pots, in pages that follow the UC1's sections
// (the channel strip bank's pages: CS_PAGES). Opening an EQ, channel strip or compressor's
// window, or SHIFT + PLUGIN, shows it; the keys above the strips pick the page.
function uc1Pages(ins) {
    var e = null
    try { e = csEntry(da, gMapping, ins) } catch (x) { return null }
    if (e.kind !== 'cs' && e.kind !== 'bc') return null
    var pages = []
    for (var p = 0; p < CS_PAGES.length; p++) {
        if (CS_PAGES[p].kind !== e.kind) continue
        var pots = [], any = false
        for (var i = 0; i < 8; i++) {
            var k = CS_PAGES[p].knobs[i], tag = k === undefined ? undefined : e.knob[k]
            if (tag === undefined) { pots.push(null); continue }
            any = true
            pots.push({ param: { tag: tag, title: KNOB_LABELS[k] }, label: KNOB_LABELS[k], invert: !!e.invert[k] })
        }
        if (any) pages.push({ name: CS_PAGES[p].name, pots: pots })
    }
    return pages.length ? pages : null
}
function openPaged(activeDevice, ins, pages) {
    openFx(activeDevice, ins, pages[0].pots, 0, { pages: pages, page: 0 })
    for (var i = 0; i < 8; i++) paintTopSoft(activeDevice, i)
}
function fxPaged() { return !!(fxView && fxView.pages && !layer2) }
function fxGoPage(activeDevice, n) {
    if (!fxPaged() || n >= fxView.pages.length) return
    fxView.page = n
    fxView.off = n * 8
    fxView.autoPots = fxView.pages[n].pots
    fxView.pots = mergeLearned(fxView.cid, fxView.autoPots, fxView.off)
    paintFx(activeDevice)
    for (var i = 0; i < 8; i++) paintTopSoft(activeDevice, i)
}
function fxPageKey(activeDevice, i) {
    var p = fxView.pages[i]
    midiOutput.sendMidi(activeDevice, sysex(0x24, i, ascii(p ? p.name : '', 12)))
    midiOutput.sendMidi(activeDevice, sysex(0x07, 0x18 + i, !p ? [0] : i === fxView.page ? [2].concat(WHITE) : [1].concat(WHITE)))
}

var fxSentPages = 0                      // the pages told to the bridge (30)
function openFx(activeDevice, ins, pots, off, extra) {
    var was = !!fxView
    if (csView) csClose(activeDevice)                   // a plug-in's own controls win
    var c = ins.cid || PluginRoles.cid(da, gMapping, ins.obj)
    off = off || 0
    fxView = { obj: ins.obj, name: ins.name, cid: c, off: off, autoPots: pots, pots: mergeLearned(c, pots, off) }
    if (extra) for (var k in extra) fxView[k] = extra[k]     // LAYER 2: synth, faders, keys, qcFaders
    var np = fxView.pages && !layer2 ? fxView.pages.length : 0
    if (!was || np !== fxSentPages) bridgeMsg(activeDevice, 0x30, [1, np])   // bridge: V-Pot turns come as SysEx
    fxSentPages = np
    paintFx(activeDevice)
    panRoute(activeDevice, false)
    lightModeKeys(activeDevice, vpotMode)
    updateColours(activeDevice)
}

function closeFx(activeDevice) {
    if (!fxView) return
    var paged = fxPaged()
    fxView = null
    fxSentPages = 0
    if (paged) for (var k = 0; k < 8; k++) {               // the keys above the strips: their own again
        midiOutput.sendMidi(activeDevice, sysex(0x24, k, []))
        paintTopSoft(activeDevice, k)
    }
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

// a push: the control's default, or a switch over. On the plug-in shown, or on each track's own (channel strip bank)
function potDefault(activeDevice, i) {
    lastOwnWrite = new Date().getTime()
    if (fxView) {
        if (i < 8 && gMapping && !learnOn && fxView.pots[i] && PluginRoles.toDefault(da, gMapping, fxView.obj, fxView.pots[i].param)) paintFxPot(activeDevice, i)
        return
    }
    var x = csWhich(i)
    if (x && gMapping && PluginRoles.toDefault(stripDa[i], gMapping, x.e.obj, { tag: x.tag })) csPaintStrip(activeDevice, i)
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

