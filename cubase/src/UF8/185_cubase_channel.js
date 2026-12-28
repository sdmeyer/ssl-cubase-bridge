// ------------------------------------------------------------ Cubase's own channel strip, for the Mixer page
// The pre-filter (gain, polarity, low and high cut) and the four-band channel EQ of each strip's
// track, shown in the app's Mixer as slot 0, "Cubase Channel", ahead of the inserts. Its knobs use
// the page's numbers (as the UC1's Cubase-channel mode does): 12 gain, 1 low cut, 0 high cut,
// HF = band 4 (2 gain, 3 freq, 32 Q), HMF = band 3 (4, 5, 6), LMF = band 2 (7, 8, 9),
// LF = band 1 (11 gain, 10 freq, 33 Q). Switches: 40 polarity, 41-44 bands 1-4 on, 45 low cut on,
// 46 high cut on, 10 IN: the whole channel (cubeOn below).
var CUBE_KNOBS = [[12, 'pf', 'mGain'], [1, 'pf', 'mLowCutFreq'], [0, 'pf', 'mHighCutFreq'],
                  [2, 4, 'mGain'], [3, 4, 'mFreq'], [32, 4, 'mQ'],
                  [4, 3, 'mGain'], [5, 3, 'mFreq'], [6, 3, 'mQ'],
                  [7, 2, 'mGain'], [8, 2, 'mFreq'], [9, 2, 'mQ'],
                  [11, 1, 'mGain'], [10, 1, 'mFreq'], [33, 1, 'mQ']]
var CUBE_KEYS = [[40, 'pf', 'mPhaseSwitch'], [41, 1, 'mOn'], [42, 2, 'mOn'], [43, 3, 'mOn'], [44, 4, 'mOn'],
                 [45, 'pf', 'mLowCutOn'], [46, 'pf', 'mHighCutOn'], [10, 'eq', 'mBypass']]
var CUBE_TYPES = [[1, 'mFilterType'], [4, 'mFilterType']]        // band 1 / 4: cut, shelf or bell
var cube = []                                    // strip -> { knob: {id: {v, t, var}}, key: {...}, type: {...}, any }

function cubeHost(ch, where, field) {
    try {
        var o = where === 'pf' ? ch.mPreFilter : where === 'eq' ? ch.mChannelEQ : ch.mChannelEQ['mBand' + where]
        return o ? o[field] : null
    } catch (e) { return null }
}
function cubeWire(i) {
    var ch = strips[i].ch, c = { knob: {}, key: {}, type: {}, any: false }
    function wire(list, into, name) {
        for (var n = 0; n < list.length; n++) (function (spec) {
            var hv = cubeHost(ch, spec[1], spec[2])
            if (!hv) return
            var v = surface.makeCustomValueVariable('cube' + name + spec[0] + '_' + i), st = { v: 0, t: '', u: '', variable: v }
            try { page.makeValueBinding(v, hv) } catch (e) { return }
            v.mOnProcessValueChange = function (activeDevice, x) { st.v = x; cubeChanged(activeDevice, i) }
            v.mOnDisplayValueChange = function (activeDevice, x, units) { st.t = String(x); st.u = units ? String(units) : ''; cubeChanged(activeDevice, i) }
            into[spec[0]] = st
            c.any = true
        })(list[n])
    }
    wire(CUBE_KNOBS, c.knob, 'k')
    wire(CUBE_KEYS, c.key, 'b')
    wire(CUBE_TYPES, c.type, 't')
    cube[i] = c
}
for (var cj = MIX0; cj < MIX_END; cj++) cubeWire(cj)      // the Mixer page's channels

function cubeShown(i) { var x = mixShown[i]; return !!(x && x.cubase) }
function cubeChanged(activeDevice, i) {
    if (!mixOn || !cubeShown(i)) return
    var now = new Date().getTime()
    if (now - (mixLastCtl[i] || 0) < 33) return
    mixLastCtl[i] = now
    mixControls(activeDevice, i)
}
function cubeHas(i) { return !!(cube[i] && cube[i].any && chTitle[i]) }

// IN: Cubase keeps a bypass for the pre-filter, the strip and its EQ, each its own object under the channel. IN is lit
// while none of them is on and something in the channel works: an EQ band, a cut, the pre gain, polarity or a strip
// module. A track not touched yet has all of those off, so its IN is dark
var CUBE_TAG = { pre: 4207, strip: 4096, eq: 4204, slotOn: 4098 }
var cubeObjs = []                                // strip -> { base, pre, strip, slot, eq, mods }
function cubeObjects(i) {
    var d = chTitle[i] ? stripAccess(i) : null, am = gMapping
    if (!d || !am) return null
    try {
        var base = d.getBaseObjectID(am), c = cubeObjs[i]
        if (c && c.base === base) return c
        c = { base: base, pre: -1, strip: -1, slot: -1, eq: -1, mods: [] }
        for (var k = 0, n = d.getNumberOfChildObjects(am, base); k < n; k++) {
            var id = d.getChildObjectID(am, base, k), t = String(d.getObjectTitle(am, id) || '')
            if (/^input filter$/i.test(t)) c.pre = id
            if (!/^strip$/i.test(t)) continue
            c.strip = id
            for (var s = 0, m = d.getNumberOfChildObjects(am, id); s < m; s++) {
                var slot = d.getChildObjectID(am, id, s), kids = d.getNumberOfChildObjects(am, slot), kid = kids ? d.getChildObjectID(am, slot, 0) : -1
                if (kid >= 0 && /^eq$/i.test(String(d.getObjectTitle(am, kid) || ''))) { c.slot = slot; c.eq = kid } else c.mods.push(slot)
            }
        }
        cubeObjs[i] = c
        return c
    } catch (e) { oops('cubase_channel.cubeObjects', e); return null }
}
function cubeRead(i, obj, tag) { if (obj < 0) return false; try { return stripDa[i].getParameterProcessValue(gMapping, obj, tag) > 0.5 } catch (e) { return false } }
function cubeOff(i) {                            // is any of its bypasses on?
    var o = cubeObjects(i), b = cube[i] && cube[i].key[10]
    if (b && b.v > 0.5) return true
    return !!o && (cubeRead(i, o.pre, CUBE_TAG.pre) || cubeRead(i, o.strip, CUBE_TAG.strip) || cubeRead(i, o.eq, CUBE_TAG.eq) || cubeRead(i, o.slot, PluginRoles.TAG_SLOT_BYPASS))
}
function cubeWorks(i) {                          // does anything in it do something?
    var c = cube[i], o = cubeObjects(i)
    if (!c) return false
    for (var k = 40; k <= 46; k++) if (c.key[k] && c.key[k].v > 0.5) return true
    if (c.knob[12] && c.knob[12].t && Math.abs(c.knob[12].v - 0.5) > 0.002) return true
    if (o) for (var m = 0; m < o.mods.length; m++) if (cubeRead(i, o.mods[m], CUBE_TAG.slotOn)) return true
    return false
}
function cubeOn(i) { return cubeWorks(i) && !cubeOff(i) }
function cubeText(st) { return st.t + (st.u && st.t.indexOf(st.u) < 0 ? ' ' + st.u : '') }

// the controls message's items and the EQ curve, as mixControls sends for a plug-in
function cubeItems(i) {
    var c = cube[i], items = [], names = { 12: 'Pre Gain', 1: 'Low Cut', 0: 'High Cut' }
    for (var k in c.knob) {
        var st = c.knob[k], title = names[k] || ''
        items.push(k + '~' + Math.round(st.v * 1000) + '~' + mixClean(cubeText(st)).substring(0, 10) + '~' + title)
    }
    for (var b in c.key) {
        var on = c.key[b].v > 0.5
        if (+b !== 10) items.push('b' + b + '~' + (on ? 1 : 0))
    }
    items.push('b10~' + (cubeOn(i) ? 1 : 0))
    return items
}
function cubeModel(i) {
    var c = cube[i], B = PluginRoles, out = { on: cubeOn(i), bands: [] }
    function num(st) {
        if (!st) return NaN
        var m = /([-+]?\d*\.?\d+)\s*(k)?/i.exec(cubeText(st).replace(',', '.'))
        return m ? parseFloat(m[1]) * (m[2] || /khz/i.test(st.u) ? 1000 : 1) : NaN
    }
    function on(id) { var s = c.key[id]; return !s || s.v > 0.5 }
    function add(kind, f, g, q) {
        if (!(f > 0)) return
        if (kind < 3 && !(Math.abs(g) > 0.01)) return
        out.bands.push({ kind: kind, freq: f, gain: g || 0, q: q > 0 ? q : 1, order: 2 })
    }
    if (on(45) && c.key[45]) add(3, num(c.knob[1]), 0, 0.7)            // low cut
    if (on(46) && c.key[46]) add(4, num(c.knob[0]), 0, 0.7)            // high cut
    var bands = [[1, 11, 10, 33], [2, 7, 8, 9], [3, 4, 5, 6], [4, 2, 3, 32]]
    for (var n = 0; n < bands.length; n++) {
        var bn = bands[n][0]
        if (!on(40 + bn)) continue
        var kind = 0, t = c.type[bn] ? String(c.type[bn].t).toLowerCase() : ''
        if (/shelf/.test(t)) kind = bn === 1 ? 1 : 2
        else if (/cut/.test(t)) kind = bn === 1 ? 3 : 4
        add(kind, num(c.knob[bands[n][2]]), num(c.knob[bands[n][1]]), num(c.knob[bands[n][3]]))
    }
    return out
}

// the page turned a knob (steps) or clicked a switch
function cubeTurn(activeDevice, i, a, b) {
    var c = cube[i]
    if (!c) return
    if (a >= 64) {
        var s = c.key[a - 64]
        if (s) s.variable.setProcessValue(activeDevice, s.v > 0.5 ? 0 : 1)
    } else if (c.knob[a]) {
        var st = c.knob[a]
        st.variable.setProcessValue(activeDevice, Math.max(0, Math.min(1, st.v + (b - 64) * 0.005)))
    }
}
function cubeBypass(activeDevice, i) {           // IN pressed
    var c = cube[i], o = cubeObjects(i), off = cubeOn(i) ? 1 : 0
    if (!c) return
    function put(obj, tag) { if (obj >= 0) try { stripDa[i].setParameterProcessValue(gMapping, obj, tag, off) } catch (e) { oops('cubase_channel.cubeBypass', e) } }
    if (o) {
        put(o.pre, CUBE_TAG.pre); put(o.strip, CUBE_TAG.strip); put(o.slot, PluginRoles.TAG_SLOT_BYPASS)
        if (!off) put(o.eq, CUBE_TAG.eq)
    }
    if (c.key[10]) c.key[10].variable.setProcessValue(activeDevice, off)
    if (!off && !cubeWorks(i))                             // switched on with nothing in it at work: the EQ's bands
        for (var n = 41; n <= 44; n++) if (c.key[n]) { c.key[n].variable.setProcessValue(activeDevice, 1); c.key[n].v = 1 }
}
