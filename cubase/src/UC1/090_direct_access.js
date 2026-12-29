// ------------------------------------------------------------ plug-ins via direct access

// Created on page activation, never at load time: makeDirectAccess during script
// load makes Cubase log "DukValue is uninitialized".
var da = null
// found.cs / found.bc: { obj, slot, name, short, knob: {k: tag}, label: {k: text},
//   key: {b: tag}, keyName: {b: title}, byObj, byTag, invert: {k: 1}, exact }
var found = { cs: null, bc: null }
var dyn = {}                 // Cubase mode: knob -> Cubase's own gate and compressor (PluginRoles.stripDynamics)
var focusSlot = 0            // insert slot opened from the UF8 or the app just now, 0 = none
var focus = { cs: 0, bc: 0 } // ... and the one each section is on since: opening a compressor leaves the channel strip where it is
var classCache = {}          // obj id -> { name, kind, ... }
var lastInserts = []         // the selected track's inserts, last scan
var learnOn = false, shiftHeld = false
var pending = null           // { ins, tag, title, t }: the plug-in control touched last
var lastOwnWrite = 0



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
    dyn = {}
    if (!da) return
    try { dyn = PluginRoles.stripDynamics(da, am) } catch (e) { oops('direct_access.stripDynamics', e) }
    var list
    try { list = PluginRoles.inserts(da, am) } catch (e) { return }
    lastInserts = list
    var focused = { cs: null, bc: null }
    if (focusSlot) for (var f = 0; f < list.length; f++) if (list[f].slot === focusSlot) try {
        var fk = learnedKind(list[f], classifyInsert(am, list[f]).kind)
        if (fk === 'cs' || fk === 'bc') focus[fk] = focusSlot
    } catch (e0) { oops('direct_access.focus', e0) }
    focusSlot = 0
    for (var i = 0; i < list.length; i++) {
        var c
        try { c = classifyInsert(am, list[i]) } catch (e2) { continue }
        var kind = learnedKind(list[i], c.kind)
        if (kind !== 'cs' && kind !== 'bc') continue
        var e = entryFor(list[i], c)
        if (!found[kind]) found[kind] = e
        if (list[i].slot === focus[kind]) focused[kind] = e
    }
    if (focused.cs) found.cs = focused.cs
    if (focused.bc) found.bc = focused.bc
    if (bcLock) found.bc = bcLock.here ? bcFind(am) : null    // the BUS COMP encoder's choice
}

