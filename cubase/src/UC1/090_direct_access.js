// ------------------------------------------------------------ plug-ins via direct access

// Created on page activation, never at load time: makeDirectAccess during script
// load makes Cubase log "DukValue is uninitialized".
var da = null
// found.cs / found.bc: { obj, slot, name, short, knob: {k: tag}, label: {k: text},
//   key: {b: tag}, keyName: {b: title}, byObj, byTag, invert: {k: 1}, exact }
var found = { cs: null, bc: null }
var focusSlot = 0            // insert slot opened from the UF8, 0 = none
var classCache = {}          // obj id -> { name, kind, ... }
var lastInserts = []         // the selected track's inserts, last scan
var learnOn = false, shiftHeld = false
var pending = null           // { ins, tag, title, t }: the plug-in control touched last
var lastOwnWrite = 0

function lower(s) { return String(s || '').toLowerCase() }

function shortName(name) {
    return String(name).replace(/^(UADx|VM|VBC|SSL Native|SSL|bx_console|Pulsar|Valhalla)\s+/i, '')
        .replace(/\s+(Compressor|EQ|Channel Strip|Bus Compressor)$/i, '')
}

function exactMap(name, params) {
    var titles = {}
    for (var i = 0; i < params.length; i++) if (!(params[i].title in titles)) titles[params[i].title] = params[i].tag
    var best = null, bestScore = 0
    for (var p = 0; p < SSL_PLUGINS.length; p++) {
        var pl = SSL_PLUGINS[p], total = 0, hit = 0
        for (var k in pl.knobs) { total++; if (pl.knobs[k] in titles) hit++ }
        var score = total ? hit / total : 0
        if (lower(name).indexOf(lower(pl.match)) >= 0) score += 0.5
        if (score >= 0.7 && score > bestScore) { bestScore = score; best = pl }
    }
    if (!best) return null
    var r = { kind: best.kind, short: best.short, knob: {}, label: {}, key: {}, keyName: {}, invert: {}, exact: true, bypassTag: -1 }
    for (var kk in best.knobs) if (best.knobs[kk] in titles) { r.knob[kk] = titles[best.knobs[kk]]; r.label[kk] = KNOB_LABELS[kk] }
    for (var b in best.buttons) if (best.buttons[b] in titles) { r.key[b] = titles[best.buttons[b]]; r.keyName[b] = best.buttons[b] }
    for (var i2 = 0; i2 < best.inverted.length; i2++) r.invert[best.inverted[i2]] = 1
    if (best.bypass && best.bypass in titles) r.bypassTag = titles[best.bypass]
    if ('Polarity' in titles) r.polarity = titles['Polarity']
    return r
}

function classifyInsert(am, ins, d) {
    d = d || da
    var ck = (d === da ? '' : 'bc:') + ins.obj
    var c = classCache[ck]
    if (c && c.name === ins.name) return c
    var params = PluginRoles.params(d, am, ins.obj)
    c = exactMap(ins.name, params)
    if (!c) {
        var r = PluginRoles.classify(ins.name, params)
        c = { kind: r.kind, short: shortName(ins.name), knob: {}, label: {}, key: {}, keyName: {}, invert: r.invert || {}, exact: false, bypassTag: -1 }
        if (r.knob) for (var k in r.knob) {
            c.knob[k] = r.knob[k].tag
            c.label[k] = PluginRoles.label(r.knob[k].title, { knob: parseInt(k, 10) })
        }
    }
    c.name = ins.name
    classCache[ck] = c
    return c
}

function copy(o) { var r = {}; for (var k in o) r[k] = o[k]; return r }

// the knobs this plug-in has been taught (UF8 QUICK 1)
function learnedKind(ins, kind) {
    if (kind === 'cs' || kind === 'bc') return kind
    var L = PluginRoles.learnedFor(ins.cid, 'uc1'), any = false
    if (L.kind) return L.kind.title                    // set in the app: cs, bc or none
    for (var k in L) { if (k.charAt(0) === 'b') continue; any = true; if (isBcKnob(parseInt(k, 10))) return 'bc' }
    return any ? 'cs' : kind
}

function entryFor(ins, c, d) {
    var e = { da: d || da, obj: ins.obj, slotObj: ins.slotObj, slot: ins.slot, name: ins.name, short: c.short, knob: copy(c.knob), label: copy(c.label),
              key: copy(c.key), keyName: copy(c.keyName), invert: copy(c.invert), exact: c.exact, polarity: c.polarity, cid: ins.cid }
    var L = PluginRoles.learnedFor(ins.cid, 'uc1')
    for (var k in L) {
        if (k === 'kind') continue
        if (k.charAt(0) === 'b') { e.key[k.slice(1)] = L[k].tag; e.keyName[k.slice(1)] = L[k].title; continue }   // a key (set in the app)
        e.knob[k] = L[k].tag; e.label[k] = PluginRoles.label(L[k].title); delete e.invert[k]
    }
    // SSL plug-ins: their own bypass parameter. Others: the Cubase insert slot's bypass.
    if (c.bypassTag >= 0) { e.byObj = ins.obj; e.byTag = c.bypassTag }
    else { e.byObj = ins.slotObj; e.byTag = PluginRoles.TAG_SLOT_BYPASS }
    return e
}

function findPlugins(am) {
    found = { cs: null, bc: null }
    if (!da) return
    var list
    try { list = PluginRoles.inserts(da, am) } catch (e) { return }
    lastInserts = list
    var focused = { cs: null, bc: null }
    for (var i = 0; i < list.length; i++) {
        var c
        try { c = classifyInsert(am, list[i]) } catch (e2) { continue }
        var kind = learnedKind(list[i], c.kind)
        if (kind !== 'cs' && kind !== 'bc') continue
        var e = entryFor(list[i], c)
        if (!found[kind]) found[kind] = e
        if (list[i].slot === focusSlot) focused[kind] = e
    }
    if (focused.cs) found.cs = focused.cs
    if (focused.bc) found.bc = focused.bc
    if (bcLock) found.bc = bcLock.here ? bcFind(am) : null    // the BUS COMP encoder's choice
}

