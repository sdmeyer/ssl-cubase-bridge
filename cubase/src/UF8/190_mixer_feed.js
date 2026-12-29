// ---- the app's Mixer view (bridge services/mixer.py)
// The page's channels are its own (182_mixer_channels.js: strips MIX0 on). While it is open (0x1C 1) their volume, pan
// and switches go to the bridge as they change (0x50). What has to be read goes round with the bridge's poll, the
// channels in the page's view first and for at most MIX_BUDGET ms a poll, so Cubase and the UF8 never wait for it: per
// strip its sends' and cues' levels and switches (0x50 too), its inserts
// (0x51: slot~kind~on~mapped~name~class ID; slot 0, Cubase Channel, says 2 for mapped when it comes before the inserts) and the controls of the insert the app shows there (0x52): the UC1's knob numbers,
// found as the channel-strip bank finds them (csEntry: SSL's own maps, the parameter names,
// what you taught), plus the switches SSL's maps name and the EQ for the graph (0x54), and
// whether PLUGIN mode is on. A strip has two plug-ins at work, as the UC1 has: a channel strip, EQ or anything else (0x52), and a
// bus compressor, or any other compressor (0x62), each picked for itself (0x55: off is the UF8's send mode, when the app can bring up the sends).
// From the app: 0x1D pick / bypass a slot, 0x1E turn a control, 0x1F set volume, pan, a send's level or its switches.
var MIX_SENDS = 8
var MIX_SWITCH = 2 + MIX_SENDS                   // fields 10-12: mute (CUT), solo, select, set from the app
var MIX_SEND_ON = MIX_SWITCH + 3                 // fields 13-20: sends 1-8 on; 21-28: pre-fader
var MIX_AUTO = MIX_SEND_ON + 2 * MIX_SENDS       // field 29: automation read, 30: write
var MIX_CUES = 4, MIX_CUE = MIX_AUTO + 2         // fields 31-34: cue sends 1-4, 35-38: on, 39-42: pre-fader
var MIX_BUDGET = 25                              // ms
var mixView = [0, 8], mixAt = 0, mixFar = 0      // the channels in the page's view: from, how many; where the rounds are
var mixTimes = null                              // how long a round takes, said once in the log
var mixPick = []                                 // slot the app shows per strip; -1 (or a slot with nothing in it): the first mapped
var mixBcPick = []                               // the same for its bus compressor's section; -1: the first compressor
var mixWant = []                                 // a slot just picked: whose section it belongs in shows once it is read
var mixComps = []                                // strip -> which slots hold a compressor, as last read
var mixBc = []                                   // strip -> the compressor there: { slot, name, obj, e }
var mixCube = {}, mixCubeAll = false             // track -> is its Cubase Channel shown in place of that; what a track not touched yet has
var mixPickFor = []                              // strip -> the track that pick is for: banks move tracks, the picks go with them
var mixPicks = {}                                // track -> its pick, while it's on no strip
var TAG_STRIP_PRE = 4120                         // the channel's "channelStripsPreInserts": Cubase's strip before the inserts
var mixShown = []                                // strip -> the insert shown: { slot, name, obj, e, keys }
var mixBehind = []                               // strip -> the insert shown but for Cubase Channel
var mixVars = []                                 // strip -> the variables, by field
var mixKinds = {}                                // 'strip:obj' -> { name, kind }

var MIX_BOUND = [[0, 'mVolume'], [1, 'mPan'], [MIX_SWITCH, 'mMute'], [MIX_SWITCH + 1, 'mSolo'], [MIX_SWITCH + 2, 'mSelected'],
                 [MIX_AUTO, 'mAutomationRead'], [MIX_AUTO + 1, 'mAutomationWrite']]
function mixWire(i) {
    var vars = []
    for (var b = 0; b < MIX_BOUND.length; b++) (function (f, hv) {
        if (!hv) return
        var v = surface.makeCustomValueVariable('mix' + f + '_' + i), st = { v: 0, t: '' }
        try { page.makeValueBinding(v, hv) } catch (e) { oops('mixer_feed.mixWire', e); return }      // one Cubase won't have: the rest still load
        v.mOnProcessValueChange = function (activeDevice, x) { st.v = x; if (f === MIX_SWITCH + 2) mixSel[i] = x > 0.5; mixValue(activeDevice, i, f, st) }
        if (f < 2) v.mOnDisplayValueChange = function (activeDevice, x) { st.t = String(x); mixValue(activeDevice, i, f, st) }
        vars[f] = v
    })(MIX_BOUND[b][0], strips[i].ch.mValue[MIX_BOUND[b][1]])
    mixVars[i] = vars
    strips[i].soloVar = vars[MIX_SWITCH + 1]
}
for (var mj = MIX0; mj < MIX_END; mj++) { mixPick[mj] = mixBcPick[mj] = mixWant[mj] = -1; mixWire(mj) }

function mixValue(activeDevice, i, f, st) {
    var n = Math.max(0, Math.min(16383, Math.round(st.v * 16383)))
    mixSend(activeDevice, 'mx' + f + '_' + i, sysex(0x50, i, [f, n >> 7, n & 0x7F].concat(ascii(st.t, 12))))
}
// sends and cue sends: read from the channel's own slots (readDests and mixRoutes found them)
var TAG_SEND_ON = 4096, TAG_SEND_LEVEL = 4097, TAG_SEND_PRE = 4098
function mixSendSlot(i, f) {                     // a field -> { slot, tag, at: [level, on, pre field] }
    var cue = f >= MIX_CUE, n = cue ? (f - MIX_CUE) % MIX_CUES : f < MIX_SWITCH ? f - 2 : (f - MIX_SEND_ON) % MIX_SENDS
    var kind = cue ? Math.floor((f - MIX_CUE) / MIX_CUES) : f < MIX_SWITCH ? 0 : 1 + Math.floor((f - MIX_SEND_ON) / MIX_SENDS)
    var o = cue ? mixRouteObj[i] : sendObjs[i], slot = o && o.slots ? o.slots[n] : undefined
    return slot === undefined ? null : { slot: slot, tag: [TAG_SEND_LEVEL, TAG_SEND_ON, TAG_SEND_PRE][kind] }
}
function mixSends(activeDevice, i) {
    var d = stripDa[i], am = gMapping
    if (!d || !am) return
    function one(slot, level, on, pre) {
        try {
            mixValue(activeDevice, i, level, { v: d.getParameterProcessValue(am, slot, TAG_SEND_LEVEL), t: d.getParameterDisplayValue(am, slot, TAG_SEND_LEVEL) })
            mixValue(activeDevice, i, on, { v: d.getParameterProcessValue(am, slot, TAG_SEND_ON), t: '' })
            mixValue(activeDevice, i, pre, { v: d.getParameterProcessValue(am, slot, TAG_SEND_PRE), t: '' })
        } catch (e) { oops('mixer_feed.mixSends', e) }
    }
    var s = sendObjs[i] && sendObjs[i].slots || [], c = mixRouteObj[i] && mixRouteObj[i].slots || []
    for (var n = 0; n < Math.min(s.length, MIX_SENDS); n++) if ((sendDest[n] || [])[i]) one(s[n], 2 + n, MIX_SEND_ON + n, MIX_SEND_ON + MIX_SENDS + n)
    for (var q = 0; q < Math.min(c.length, MIX_CUES); q++) one(c[q], MIX_CUE + q, MIX_CUE + MIX_CUES + q, MIX_CUE + 2 * MIX_CUES + q)
}
function mixClean(s) { return String(s || '').replace(/[|~]/g, '/') }

// the slot colours' kinds (as slotKind, for any strip)
function mixKind(i, d, am, ins, e) {
    var key = i + ':' + ins.obj, c = mixKinds[key]
    if (c && c.name === ins.name) return c.kind
    var kind = 'other'
    try {
        if (e && e.kind === 'cs') {
            kind = 'eq'
            for (var k in e.knob) if (/^(23|25|26|27|28|29)$/.test(k)) kind = 'strip'
        } else if (e && e.kind === 'bc') kind = 'comp'
        else {
            var params = PluginRoles.params(d, am, ins.obj), rate = false, depth = false
            for (var p = 0; p < params.length; p++) {
                if (/rate|speed/i.test(params[p].title)) rate = true
                if (/depth|intensity/i.test(params[p].title)) depth = true
            }
            if (/verb|delay|echo/i.test(ins.name) || MODULATION.test(ins.name) || (rate && depth)) kind = 'fx'
        }
    } catch (x) { oops('mixer_feed.mixKind', x) }
    mixKinds[key] = { name: ins.name, kind: kind }
    return kind
}

// the strip's track may be another since the last pick: that one's pick goes with it
function mixTrack(i) {
    var t = chTitle[i] || ''
    if (mixPickFor[i] === t) return
    if (mixPickFor[i]) mixPicks[mixPickFor[i]] = [mixPick[i], mixBcPick[i], mixWant[i]]
    var p = mixPicks.hasOwnProperty(t) ? mixPicks[t] : [-1, -1, -1]
    mixPick[i] = p[0]; mixBcPick[i] = p[1]; mixWant[i] = p[2]
    mixPickFor[i] = t
}
function cubePicked(i) { var t = chTitle[i] || ''; return mixCube.hasOwnProperty(t) ? mixCube[t] : mixCubeAll }
function mixPickSlot(i, slot) {                  // 0: Cubase Channel; 127: back to the insert picked before
    mixTrack(i)
    if (slot > 0 && slot < 127) mixWant[i] = slot
    if (!(mixComps[i] && mixComps[i][slot])) mixCube[chTitle[i] || ''] = slot === 0      // (a compressor has a section of its own)
}
// does this channel have its strip before the inserts? (Cubase's setting, a track's own)
function stripBefore(d, am) {
    if (!d || !am) return false
    try { return d.getParameterProcessValue(am, d.getBaseObjectID(am), TAG_STRIP_PRE) > 0.5 } catch (x) { return false }
}

// an insert picked on the UF8 (slot keys, its window opened in Cubase): the Mixer page shows
// that one on the track's strip, as if picked there
function mixFollow(activeDevice, ins) {
    var am = gMapping, at = -1
    for (var i = MIX0; i < MIX_END; i++) {
        if (!chTitle[i] || (chTitle[i] !== selName && !mixSel[i])) continue
        if (at < 0) at = i
        var d = stripAccess(i), list = []
        if (d && am) try { list = PluginRoles.inserts(d, am) } catch (x) { continue }
        for (var n = 0; n < list.length; n++) if (list[n].slotObj === ins.slotObj) { at = i; i = MIX_END; break }      // that very one, of tracks with the same name
    }
    if (at < 0) return
    mixTrack(at)
    if ((mixPick[at] === ins.slot && !cubePicked(at)) || mixBcPick[at] === ins.slot) return
    mixPickSlot(at, ins.slot)
    if (mixOn) mixStrip(activeDevice, at)
}

function mixStrip(activeDevice, i) {
    mixTrack(i)
    var nt = numberAndType(i)
    send(activeDevice, 'mt' + i, sysex(0x60, i, ascii(nt[0] + '|' + nt[1], 12)))
    readDests(activeDevice, i)
    mixRoutes(activeDevice, i)
    mixSends(activeDevice, i)
    var d = chTitle[i] ? stripAccess(i) : null, am = gMapping, list = [], rows = []
    if (d && am) try { list = PluginRoles.inserts(d, am) } catch (x) { list = [] }
    var shown = null, first = null, other = null, cubeIt = null, bc = null, firstBc = null, comps = {}
    if (cubeHas(i)) {                                     // slot 0: Cubase's own pre-filter and EQ
        cubeIt = { slot: 0, name: 'Cubase Channel', cubase: true, kind: 'cubase' }
        rows.push('0~cubase~' + (cubeOn(i) ? 1 : 0) + '~' + (stripBefore(d, am) ? 2 : 1) + '~Cubase Channel~')
    }
    for (var n = 0; n < list.length; n++) {
        var ins = list[n], e = null, on = true
        try { e = csEntry(d, am, ins) } catch (x) { e = null }
        try { on = d.getParameterProcessValue(am, ins.slotObj, PluginRoles.TAG_SLOT_BYPASS) < 0.5 } catch (x) { oops('mixer_feed.mixStrip', x) }
        var kind = mixKind(i, d, am, ins, e), any = false
        if (e) for (var k in e.knob) { any = true; break }
        rows.push(ins.slot + '~' + kind + '~' + (on ? 1 : 0) + '~' + (any ? 1 : 0) + '~' + mixClean(ins.name) + '~' + (ins.cid || ''))
        var it = { slot: ins.slot, name: ins.name, obj: ins.obj, slotObj: ins.slotObj, e: e, kind: kind }
        var comp = any && e.kind === 'bc'
        if (mixWant[i] === ins.slot) { if (comp) mixBcPick[i] = ins.slot; else mixPick[i] = ins.slot; mixWant[i] = -1 }
        if (comp) {
            comps[ins.slot] = true
            if (mixPick[i] === ins.slot) { mixPick[i] = -1; mixBcPick[i] = ins.slot }      // (picked before it was read)
            if (mixBcPick[i] === ins.slot) bc = it
            if (!firstBc) firstBc = it
            continue
        }
        if (mixPick[i] === ins.slot) shown = it
        if (!first && any) first = it
        if (!other) other = it
    }
    if (!shown) shown = first || other                    // Cubase's own channel only when asked for
    mixBc[i] = bc || firstBc; mixComps[i] = comps
    mixBehind[i] = shown
    if (cubeIt && cubePicked(i)) shown = cubeIt
    mixShown[i] = shown
    send(activeDevice, 'mi' + i, sysex(0x51, i, ascii(rows.join('|'), 400)))
    mixControls(activeDevice, i)
    mixBcControls(activeDevice, i)
}

// a plug-in parameter changed (any strip's direct access): its strip's controls at once, not at
// the next poll, so the app's knobs follow a hardware control smoothly (at most ~30 times a second)
var mixLastCtl = []
function mixParamChanged(activeDevice, activeMapping, objectID) {
    if (!mixOn) return
    var now = new Date().getTime()
    for (var i = MIX0; i < MIX_END; i++) {
        var x = mixShown[i]
        if (now - (mixLastCtl[i] || 0) < 33) continue
        if (sendObjs[i] && sendObjs[i].slots && sendObjs[i].slots.indexOf(objectID) >= 0) { mixLastCtl[i] = now; mixSends(activeDevice, i); continue }
        if (mixBc[i] && mixBc[i].obj === objectID) { mixLastCtl[i] = now; mixBcControls(activeDevice, i); continue }
        if (!x || x.obj !== objectID) continue
        mixLastCtl[i] = now
        mixControls(activeDevice, i)
    }
}

// ---- more of a channel strip than the UC1 has knobs for (0x56): its input and output stages, and the order its
// parts work in. Found by the parameters' names, so any strip that has them shows them. Knobs 48-51, switches 48-54
var MIX_MORE = {
    knob: [[48, /^mic( gain)?$|^saturator drive$|^saturation amount$/], [49, /^impedance$/],
           [50, /^output trim$/], [51, /^width$/]],
    key: [[48, /^pre( in)?$|^saturat(or|ion) in$/], [49, /^impedance in$/], [50, /^(polarity|phase( invert)?|invert phase)$/], [51, /^pad$/],
          [54, /^(eq )?filters in$/]]
}
var mixMoreOf = {}                               // object -> { name, knob, key, title, route }
function mixMore(d, am, x) {
    var c = mixMoreOf[x.obj]
    if (c && c.name === x.name) return c
    c = { name: x.name, knob: {}, key: {}, title: {}, route: null }
    var ps = PluginRoles.params(d, am, x.obj), by = {}
    for (var n = 0; n < ps.length; n++) {
        var t = lower(ps[n].title)
        if (!(t in by)) by[t] = ps[n]
    }
    function find(list, into) {
        for (var m = 0; m < list.length; m++) for (var t in by) if (list[m][1].test(t)) { into[list[m][0]] = by[t].tag; if (into === c.knob) c.title[list[m][0]] = by[t].title; break }
    }
    find(MIX_MORE.knob, c.knob); find(MIX_MORE.key, c.key)
    function tag(t) { return t in by ? by[t].tag : -1 }
    if (tag('filters to input') >= 0 && tag('dynamics pre-eq') >= 0)
        c.route = { kind: 'ssl', tags: [tag('filters to input'), tag('dynamics pre-eq'), tag('filters to s/c'), tag('eq to s/c')] }
    else if (tag('eq predyn') >= 0) c.route = { kind: 'api', tags: [tag('eq predyn'), tag('eq dyn sc'), tag('215 dyn sc')] }
    else if (tag('routing') >= 0) c.route = { kind: 'text', tags: [tag('routing')] }
    mixMoreOf[x.obj] = c
    return c
}
// the parts in the signal's order: F filters, E EQ, D dynamics; then the ones that only feed the dynamics' side-chain.
// SSL's rule: EQ, filters, dynamics; Filters to Input puts the filters first, Dynamics Pre-EQ the dynamics before the EQ
function mixOrder(d, am, x, c) {
    var r = c.route, o = '', sc = ''
    if (!r) return ''
    function on(n) { return r.tags[n] >= 0 && d.getParameterProcessValue(am, x.obj, r.tags[n]) > 0.5 }
    if (r.kind === 'ssl') {
        o = on(0) ? (on(1) ? 'FDE' : 'FED') : (on(1) ? 'DEF' : 'EFD')
        sc = (on(3) ? 'E' : '') + (on(2) ? 'F' : '')
    } else if (r.kind === 'api') {
        o = on(0) ? 'FED' : 'FDE'
        sc = (on(1) ? 'E' : '') + (on(2) ? 'F' : '')
    } else {                                              // Harrison: "G, C, EQ" or "DN, F, DE, C, EQ, T"
        var w = String(PluginRoles.shown(d, am, x.obj, r.tags[0])).toUpperCase().split(/[^A-Z]+/)
        for (var n = 0; n < w.length; n++) {
            var p = w[n] === 'EQ' ? 'E' : w[n] === 'F' ? 'F' : w[n] === 'C' ? 'D' : ''
            if (p && o.indexOf(p) < 0) o += p
        }
        if (o.indexOf('E') < 0 || o.indexOf('D') < 0) return ''
        if (o.indexOf('F') < 0) o = o.replace('E', 'FE')   // not named: the filters go with the EQ
    }
    for (var k = 0; k < sc.length; k++) o = o.replace(sc.charAt(k), '')
    return o.replace('D', sc + 'D') + '~' + sc
}
function mixMoreItems(i, x, d, am) {
    var bh = mixBehind[i], items = ['p~' + (bh ? bh.slot : 127)], own = !x || !x.cubase
    if (!own) x = bh                                       // Cubase Channel shown: the order of the parts behind it, which stay as bars
    if (!x || !d || !am || x.obj === undefined) return items
    try {
        var c = mixMore(d, am, x), o = mixOrder(d, am, x, c)
        if (o) items.push('o~' + o)
        if (!own) return items
        for (var k in c.knob)
            items.push(k + '~' + Math.round(d.getParameterProcessValue(am, x.obj, c.knob[k]) * 1000) + '~' + mixClean(PluginRoles.shown(d, am, x.obj, c.knob[k])).substring(0, 10) + '~' + mixClean(c.title[k]))
        for (var b in c.key) items.push('b' + b + '~' + (d.getParameterProcessValue(am, x.obj, c.key[b]) > 0.5 ? 1 : 0))
    } catch (er) { oops('mixer_feed.mixMoreItems', er) }
    return items
}

// where the sends go, empty for a slot with none: the page shows a knob for each that goes somewhere
function mixDests(activeDevice, i) {
    for (var sn = 0; sn < MIX_SENDS; sn++)
        send(activeDevice, 'md' + sn + '_' + i, sysex(0x53, i, [sn].concat(ascii((sendDest[sn] || [])[i] || '', 24))))
}

// where the strip comes from and goes, and its cue sends, as Cubase names them (0x57: 0 input, 1 output, 2-5 cues 1-4)
// Only shown: Cubase 16 ignores a script that writes them (tried by number and by name, on inputs, outputs, sends and cues)
var TAG_INPUT = 4101, TAG_OUTPUT = 4102, mixRouteObj = []
function mixKid(d, obj, re) {                             // the object below another, by its name
    for (var k = 0, n = d.getNumberOfChildObjects(gMapping, obj); k < n; k++) {
        var id = d.getChildObjectID(gMapping, obj, k)
        if (re.test(String(d.getObjectTitle(gMapping, id)))) return id
    }
    return -1
}
function mixRoutes(activeDevice, i) {
    var d = chTitle[i] ? stripAccess(i) : null, am = gMapping, names = ['', '', '', '', '', '']
    if (d && am) try {
        var base = d.getBaseObjectID(am), c = mixRouteObj[i]
        if (!c || c.base !== base) c = mixRouteObj[i] = { base: base, cues: mixKid(d, base, /^cue sends$/i), slots: [] }
        if (c.cues >= 0 && !c.slots.length) for (var s = 0, n = Math.min(MIX_CUES, d.getNumberOfChildObjects(am, c.cues)); s < n; s++) c.slots.push(d.getChildObjectID(am, c.cues, s))
        names[0] = mixBus(d, am, base, TAG_INPUT); names[1] = mixBus(d, am, base, TAG_OUTPUT)
        for (var q = 0; q < c.slots.length; q++) names[2 + q] = mixBus(d, am, c.slots[q], TAG_SEND_OUT)
    } catch (e) { mixRouteObj[i] = null; oops('mixer_feed.mixRoutes', e) }
    for (var k = 0; k < names.length; k++) send(activeDevice, 'mr' + k + '_' + i, sysex(0x57, i, [k].concat(ascii(mixClean(names[k]), 32))))
}
function mixBus(d, am, obj, tag) {                       // empty: none, or a channel without that
    try { return d.getParameterProcessValue(am, obj, tag) > 0 ? String(d.getParameterDisplayValue(am, obj, tag) || '') : '' } catch (e) { return '' }
}

// the shown insert's controls: knob~value(0-1000)~display~parameter name, and bK~on for switches
function mixControls(activeDevice, i) {
    var x = mixShown[i], d = stripDa[i], am = gMapping, items = []
    send(activeDevice, 'mp' + i, sysex(0x56, i, [x ? x.slot : 127].concat(ascii(mixMoreItems(i, x, d, am).join('|'), 400))))
    if (x && x.cubase) {
        send(activeDevice, 'mc' + i, sysex(0x52, i, [0].concat(ascii(cubeItems(i).join('|'), 600))))
        send(activeDevice, 'me' + i, sysex(0x54, i, PluginRoles.eqBytes(cubeModel(i))))
        mixDests(activeDevice, i)
        return
    }
    if (x && x.e && d && am) {
        for (var k in x.e.knob) {
            var tag = x.e.knob[k], v = 0, t = '', title = ''
            try { v = d.getParameterProcessValue(am, x.obj, tag) } catch (er) { oops('mixer_feed.mixControls', er) }
            if (x.e.invert[k]) v = 1 - v
            try { t = String(PluginRoles.shown(d, am, x.obj, tag)).substring(0, 10) } catch (er) { oops('mixer_feed.mixControls.2', er) }
            try { title = String(d.getParameterTitle(am, x.obj, tag, 16)) } catch (er) { oops('mixer_feed.mixControls.3', er) }
            items.push(k + '~' + Math.round(v * 1000) + '~' + mixClean(t) + '~' + mixClean(title))
        }
        if (x.keys === undefined) {
            x.keys = {}
            try { var c = exactMap(x.name, PluginRoles.params(d, am, x.obj)); if (c) x.keys = c.key } catch (er) { oops('mixer_feed.mixControls.4', er) }
        }
        for (var b in x.keys) {
            var on = 0
            try { on = d.getParameterProcessValue(am, x.obj, x.keys[b]) > 0.5 ? 1 : 0 } catch (er) { oops('mixer_feed.mixControls.5', er) }
            items.push('b' + b + '~' + on)
        }
    }
    send(activeDevice, 'mc' + i, sysex(0x52, i, [x ? x.slot : 127].concat(ascii(items.join('|'), 600))))
    var model = null
    if (x && d && am && (x.kind === 'eq' || x.kind === 'strip'))
        try { model = PluginRoles.eqModelFor(x.name, PluginRoles.cid(d, am, x.obj), PluginRoles.params(d, am, x.obj),
                                             function (q) { return PluginRoles.shown(d, am, x.obj, q.tag) }) } catch (er) { model = null }
    send(activeDevice, 'me' + i, sysex(0x54, i, PluginRoles.eqBytes(model)))
    mixDests(activeDevice, i)
}

// the bus compressor section's: the same, the UC1's centre knobs only
function mixBcControls(activeDevice, i) {
    var x = mixBc[i], d = stripDa[i], am = gMapping, items = []
    if (x && d && am) for (var k in x.e.knob) if (isBcKnob(+k)) try {
        var v = d.getParameterProcessValue(am, x.obj, x.e.knob[k])
        items.push(k + '~' + Math.round((x.e.invert[k] ? 1 - v : v) * 1000) + '~' + mixClean(String(PluginRoles.shown(d, am, x.obj, x.e.knob[k])).substring(0, 10)) + '~' +
                   mixClean(String(d.getParameterTitle(am, x.obj, x.e.knob[k], 16))))
    } catch (er) { oops('mixer_feed.mixBcControls', er) }
    send(activeDevice, 'mb' + i, sysex(0x62, i, [x ? x.slot : 127].concat(ascii(items.join('|'), 400))))
}

// the page (re)opened, or this script was reloaded under a running bridge: everything again,
// even what reads as before (the values as last sent; inserts, controls, EQ, sends re-read)
function mixFresh(activeDevice) {
    var ks = cacheKeys.slice()
    for (var k = 0; k < ks.length; k++) {
        if (/^(mx\d|mn_)/.test(ks[k]) && cache[ks[k]]) midiOutput.sendMidi(activeDevice, cache[ks[k]])
        else if (/^(mi|mc|mb|me|md|mp|mr|mt)\d|^mxmode$/.test(ks[k])) cache[ks[k]] = null
    }
    mixKinds = {}
    mixAt = 0; mixFar = 0; mixLevelsNew = true
    mixTimes = { t: new Date().getTime(), n: 0, ms: 0, most: 0 }
}
function mixMode(activeDevice) {
    if (mixOn) send(activeDevice, 'mxmode', sysex(0x55, 0, [pluginMode ? 1 : 0]))
}
function mixPoll(activeDevice) {
    if (!mixOn || !gMapping) return
    mixMode(activeDevice)
    var t0 = new Date().getTime(), n, i
    function read(k) {                                    // false: that's enough for this poll
        if (!chTitle[MIX0 + k] && !cache['mi' + (MIX0 + k)]) return true      // never had a channel
        var t = new Date().getTime()
        mixStrip(activeDevice, MIX0 + k)
        t = new Date().getTime() - t
        if (mixTimes && chTitle[MIX0 + k]) { mixTimes.n++; mixTimes.ms += t; mixTimes.most = Math.max(mixTimes.most, t) }
        return new Date().getTime() - t0 < MIX_BUDGET
    }
    mixLevelsNew = true
    mixMeters(activeDevice, t0)
    var from = Math.min(mixView[0], MIX_N - 1), many = Math.max(1, Math.min(mixView[1], MIX_N - from)), more = true
    for (n = 0; n < many && more; n++) { more = read(from + mixAt % many); mixAt = (mixAt + 1) % many }
    for (n = 0; n < MIX_N && (more || n === 0); n++) {     // the others with what time is left, one at least
        i = mixFar; mixFar = (mixFar + 1) % MIX_N
        if (i < from || i >= from + many) more = read(i) && more
        if (mixFar === 0 && mixTimes && mixTimes.n) {
            if (mixReports++ < 3) bridgeMsg(activeDevice, 0x1A, ascii('the Mixer page: ' + mixTimes.n + ' channels read in ' + (new Date().getTime() - mixTimes.t) + ' ms, ' +
                (mixTimes.ms / mixTimes.n).toFixed(1) + ' ms each, ' + mixTimes.most + ' at most', 120))
            mixTimes = null
        }
    }
}
var mixReports = 0

// the app: a knob to its default (bytes null) or to a value typed in
var CUBE_EQ_TAG = { 11: 4232, 7: 4233, 4: 4234, 2: 4235, 10: 4236, 8: 4237, 5: 4238, 3: 4239, 33: 4240, 9: 4241, 6: 4242, 32: 4243 }
function mixKnobTo(activeDevice, i, k, bytes) {
    var bc = isBcKnob(k), x = bc ? mixBc[i] : mixShown[i], d = stripDa[i], obj, tag, text = ''
    if (!x || !d || !gMapping) return
    if (x.cubase) {                                       // Cubase's own channel: its EQ; the pre gain's default is 0 dB
        var o = cubeObjects(i), c = cube[i]
        if (k === 12 && !bytes && c && c.knob[12]) { c.knob[12].variable.setProcessValue(activeDevice, 0.5); return }
        if (!o || o.eq < 0 || CUBE_EQ_TAG[k] === undefined) return
        obj = o.eq; tag = CUBE_EQ_TAG[k]
    } else {
        var more = mixMoreOf[x.obj]
        obj = x.obj
        tag = k >= 48 ? (more && more.name === x.name ? more.knob[k] : undefined) : x.e ? x.e.knob[k] : undefined
    }
    if (tag === undefined) return
    lastOwnWrite = new Date().getTime()
    try {
        if (bytes) { for (var n = 0; n < bytes.length; n++) text += String.fromCharCode(bytes[n]); PluginRoles.setText(d, gMapping, obj, tag, text) }
        else PluginRoles.toDefault(d, gMapping, obj, { tag: tag })
    } catch (e) { oops('mixer_feed.mixKnobTo', e) }
    ;(bc ? mixBcControls : mixControls)(activeDevice, i)
}
function mixMessage(activeDevice, cmd, message) {
    var i = message[5], a = message[6], b = message[7]
    if (cmd === 0x1C) {                                   // <on> [<fresh>]: the bridge resends it every few seconds
        var was = mixOn
        mixOn = a === 1
        if (message.length >= 11) mixView = [message[8], message[9]]
        if (mixOn && (!was || b === 1)) mixFresh(activeDevice)
        if (mixOn) mixPoll(activeDevice)
        return
    }
    if (cmd === 0x1D && b >= 2) {                         // Cubase Channel on every track: 2 shown, 3 not
        mixCubeAll = b === 2; mixCube = {}
        for (var all = 0; all < mixView[1]; all++) if (chTitle[MIX0 + mixView[0] + all]) mixStrip(activeDevice, MIX0 + mixView[0] + all)
        return
    }
    if (!(i >= MIX0 && i < MIX_END)) return
    mixTrack(i)
    if (cmd === 0x1D) {                                   // <slot> <0 show, 1 bypass on / off>
        if (b === 1 && a === 0) cubeBypass(activeDevice, i)
        else if (b === 1) {
            var d = stripAccess(i), list = []
            try { list = PluginRoles.inserts(d, gMapping) } catch (x) { oops('mixer_feed.mixMessage', x) }
            for (var n = 0; n < list.length; n++) if (list[n].slot === a) try {
                var v = d.getParameterProcessValue(gMapping, list[n].slotObj, PluginRoles.TAG_SLOT_BYPASS)
                d.setParameterProcessValue(gMapping, list[n].slotObj, PluginRoles.TAG_SLOT_BYPASS, v > 0.5 ? 0 : 1)
            } catch (x) { oops('mixer_feed.mixMessage.2', x) }
        } else mixPickSlot(i, a)
        mixStrip(activeDevice, i)
    } else if (cmd === 0x1E) {                            // <knob, or 64 + key> <turn, 64 = none>
        var x = mixShown[i], dd = stripDa[i]
        if (a < 64 && isBcKnob(a)) {                      // the bus compressor's section
            x = mixBc[i]
            if (!x || !dd || x.e.knob[a] === undefined) return
            lastOwnWrite = new Date().getTime()
            try { PluginRoles.nudge(dd, gMapping, x.obj, x.e.knob[a], (x.e.invert[a] ? 64 - b : b - 64) * 0.005, true) } catch (er) { oops('mixer_feed.mixMessage.6', er) }
            mixBcControls(activeDevice, i)
            return
        }
        if (x && x.cubase) { cubeTurn(activeDevice, i, a, b); return }
        if (!x || !dd) return
        var more = mixMoreOf[x.obj], mt = !more || more.name !== x.name ? undefined : a >= 64 ? more.key[a - 64] : more.knob[a]
        if (mt !== undefined && (a >= 64 ? a >= 64 + 48 : a >= 48)) {      // the input and output stages
            lastOwnWrite = new Date().getTime()
            try {
                if (a >= 64) dd.setParameterProcessValue(gMapping, x.obj, mt, dd.getParameterProcessValue(gMapping, x.obj, mt) > 0.5 ? 0 : 1)
                else PluginRoles.nudge(dd, gMapping, x.obj, mt, (b - 64) * 0.005, true)
            } catch (er) { oops('mixer_feed.mixMessage.4', er) }
            mixControls(activeDevice, i)
            return
        }
        if (!x.e) return
        lastOwnWrite = new Date().getTime()
        try {
            if (a >= 64) {
                var tg = x.keys && x.keys[a - 64]
                if (tg !== undefined) dd.setParameterProcessValue(gMapping, x.obj, tg, dd.getParameterProcessValue(gMapping, x.obj, tg) > 0.5 ? 0 : 1)
            } else if (x.e.knob[a] !== undefined) {
                var step = (b - 64) * 0.005
                PluginRoles.nudge(dd, gMapping, x.obj, x.e.knob[a], x.e.invert[a] ? -step : step, true)
            }
        } catch (er) { oops('mixer_feed.mixMessage.3', er) }
        mixControls(activeDevice, i)
    } else if (cmd === 0x1F && message.length >= 10) {    // <field> <hi> <lo>
        var to = ((message[7] << 7) | message[8]) / 16383, sl = null
        if (mixStale[i] && realTag(a)) { setReal(i, realTag(a), to); mixReal(activeDevice, i) }        // Cubase's own binding may still be the channel before
        else if (mixVars[i][a]) mixVars[i][a].setProcessValue(activeDevice, to)
        else if (a > 1 && (sl = mixSendSlot(i, a))) {
            try { stripDa[i].setParameterProcessValue(gMapping, sl.slot, sl.tag, to) } catch (er) { oops('mixer_feed.mixMessage.5', er) }
            mixSends(activeDevice, i)
        }
    }
}
