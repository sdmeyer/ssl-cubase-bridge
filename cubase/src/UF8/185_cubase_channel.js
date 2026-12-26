// ------------------------------------------------------------ Cubase's own channel strip, for the Mixer page
// The pre-filter (gain, polarity, low and high cut) and the four-band channel EQ of each strip's
// track, shown in the app's Mixer as slot 0, "Cubase Channel", ahead of the inserts. Its knobs use
// the page's numbers (as the UC1's Cubase-channel mode does): 12 gain, 1 low cut, 0 high cut,
// HF = band 4 (2 gain, 3 freq, 32 Q), HMF = band 3 (4, 5, 6), LMF = band 2 (7, 8, 9),
// LF = band 1 (11 gain, 10 freq, 33 Q). Switches: 40 polarity, 41-44 bands 1-4 on, 45 low cut on,
// 46 high cut on, 10 EQ in (when Cubase offers an EQ bypass).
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
for (var cj = 0; cj < 8; cj++) cubeWire(cj)

function cubeShown(i) { var x = mixShown[i]; return !!(x && x.cubase) }
function cubeChanged(activeDevice, i) {
    if (!mixOn || !cubeShown(i)) return
    var now = new Date().getTime()
    if (now - (mixLastCtl[i] || 0) < 33) return
    mixLastCtl[i] = now
    mixControls(activeDevice, i)
}
function cubeHas(i) { return !!(cube[i] && cube[i].any && chTitle[i]) }
function cubeOn(i) { var b = cube[i] && cube[i].key[10]; return !(b && b.v > 0.5) }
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
        items.push('b' + b + '~' + ((+b === 10 ? !on : on) ? 1 : 0))   // EQ in = not bypassed
    }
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
function cubeBypass(activeDevice, i) {
    var s = cube[i] && cube[i].key[10]
    if (s) s.variable.setProcessValue(activeDevice, s.v > 0.5 ? 0 : 1)
}
