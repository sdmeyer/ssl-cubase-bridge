// ---- loading plug-ins into insert slots from the app (Cubase 15.0.20+, MIDI Remote API 1.3)
// Cubase's Plugin Manager (DirectAccess mPluginManager) lists its plug-in collections and puts a
// plug-in into a slot (trySetSlotPlugin). Little is documented about it, so the app's Mixer has
// a test that reports what this Cubase does (0x24), and the browser's loads (0x25) report back.
//   bridge -> script  0x24 <strip> <slot> <action> [<uid>]  test: 0 read the slot and Cubase's
//                     list, 1 load <uid> into the slot, 2 clear it (empty ID), 3 clear it (effect
//                     type 0)
//                     0x25 <strip> <slot> <uid>  load <uid> into the slot (the browser)
//                     0x26 <strip>               send Cubase's plug-in list (0x5B-0x5D)
//                     0x27 <strip> <slot>        take the plug-in out of the slot (as the test's clears)
//                     0x2E <strip> <slot>        scan the slot's plug-in (scan lines 0x20-0x23, as the 360 key)
//   script -> bridge  0x56 <title> test log begins, 0x57 <line>, 0x58 the last line goes on,
//                     0x59 <summary> it ends; 0x5A <strip> <slot> <0 failed, 1 done> <text>
//                     0x5B list begins, 0x5C <uid TAB name TAB vendor TAB category TAB collection>
//                     (0x58 goes on), 0x5D <count> <note> list ends
var pmCheck = null                               // a test waiting to see what the slot holds after a change

function pmLine(activeDevice, cmd, text) {       // a log or list line, in 200-character pieces
    var t = esc(text)
    for (var at = 0; at === 0 || at < t.length; at += 200) {
        var part = t.substring(at, at + 200), m = [0xF0, 0x7D, 0x55, DEV, at === 0 ? cmd : 0x58, 0]
        for (var i = 0; i < part.length; i++) m.push(part.charCodeAt(i) & 0x7F)
        m.push(0xF7)
        midiOutput.sendMidi(activeDevice, m)
        if (part.length < 200) break
    }
}
function pmText(bytes, from) {
    var t = ''
    for (var i = from; i < bytes.length - 1; i++) t += String.fromCharCode(bytes[i])
    return t
}
function pmManager(d) { try { return d && d.mPluginManager ? d.mPluginManager : null } catch (e) { return null } }

// the slot object for insert slot n (1..16), filled or empty
function pmSlot(d, am, n) {
    try {
        var base = d.getBaseObjectID(am), ins = -1, c = d.getNumberOfChildObjects(am, base)
        for (var i = 0; i < c; i++) {
            var id = d.getChildObjectID(am, base, i)
            if (d.getObjectTitle(am, id) === 'Inserts') { ins = id; break }
        }
        if (ins < 0) return -1
        var k = d.getNumberOfChildObjects(am, ins)
        for (var j = 0; j < k; j++) {
            var s = d.getChildObjectID(am, ins, j)
            if (parseInt(d.getObjectTitle(am, s), 10) === n) return s
        }
    } catch (e) { }
    return -1
}
function pmSlotState(d, am, s) {
    var type = '', kids = 0, name = '', cid = ''
    try { type = String(d.getParameterDisplayValue(am, s, PluginRoles.TAG_SLOT_TYPE)) } catch (e) { type = '?' }
    try { kids = d.getNumberOfChildObjects(am, s) } catch (e) { }
    if (kids > 0) try {
        var o = d.getChildObjectID(am, s, 0)
        name = String(d.getObjectTitle(am, o) || '')
        cid = PluginRoles.cid(d, am, o)
    } catch (e) { }
    return { type: type, kids: kids, name: name, cid: cid }
}
function pmDescribe(o) {                         // an object's own fields, for the log
    var out = [], fns = []
    try {
        for (var k in o) {
            var v = o[k]
            if (typeof v === 'function') fns.push(k)
            else if (v && typeof v === 'object' && typeof v.length === 'number') out.push(k + '[' + v.length + ']')
            else if (v && typeof v === 'object') { var ks = []; for (var kk in v) ks.push(kk); out.push(k + '{' + ks.join(',') + '}') }
            else out.push(k + '=' + String(v).substring(0, 80))
        }
    } catch (e) { out.push('(unreadable: ' + e + ')') }
    return out.join(' ') + (fns.length ? ' | methods: ' + fns.join(',') : '')
}
function pmField(o, re) {                        // the first text field whose name matches
    try { for (var k in o) if (re.test(k) && typeof o[k] !== 'function' && typeof o[k] !== 'object') return String(o[k]) } catch (e) { }
    return ''
}
function pmUid(e) { var u = ''; try { u = e.mPluginUID } catch (x) { } return u === undefined || u === null ? pmField(e, /uid|id$/i) : String(u) }

// Cubase's collections for a slot: [{ name, entries: [...] }], or a reason it couldn't
function pmCollections(d, am, s) {
    var pm = pmManager(d), out = { list: [], note: '' }
    if (!pm) { out.note = 'no mPluginManager (needs Cubase 15.0.20 or later)'; return out }
    var n
    try { n = pm.getNumberOfPluginCollections(am, s) } catch (e) { out.note = 'getNumberOfPluginCollections failed: ' + e; return out }
    if (typeof n !== 'number') { out.note = 'getNumberOfPluginCollections returned ' + n; return out }
    for (var c = 0; c < n && c < 64; c++) {
        var col = null
        try { col = pm.getPluginCollectionByIndex(am, s, c) } catch (e) { col = null }
        if (!col) continue
        out.list.push({ index: c, name: pmField(col, /name|title/i) || ('collection ' + (c + 1)), obj: col, entries: col.mEntries || [] })
    }
    if (!out.list.length) out.note = n + ' collections, none readable'
    return out
}
function pmSendList(activeDevice, d, am, s) {
    var cols = pmCollections(d, am, s), seen = {}, count = 0
    pmLine(activeDevice, 0x5B, '')
    for (var c = 0; c < cols.list.length; c++) {
        var col = cols.list[c]
        for (var j = 0; j < col.entries.length; j++) {
            var e = col.entries[j], uid = pmUid(e)
            if (!uid || seen[uid]) continue
            seen[uid] = 1; count++
            pmLine(activeDevice, 0x5C, [uid, pmField(e, /name|title/i), pmField(e, /vendor|company|maker/i),
                                       pmField(e, /categ|sub/i), col.name].join('\t').replace(/[\r\n]/g, ' '))
        }
    }
    pmLine(activeDevice, 0x5D, count + '\t' + (cols.note || (cols.list.length + ' collections')))
    return cols
}
function pmLog(activeDevice, text) { pmLine(activeDevice, 0x57, text) }

function pmTest(activeDevice, i, slot, action, uid) {
    var d = stripAccess(i), am = gMapping
    pmLine(activeDevice, 0x56, 'strip ' + (i + 1) + ' (' + (chTitle[i] || '?') + ') slot ' + slot + ' action ' + ['read', 'load', 'clear (empty ID)', 'clear (effect type)'][action])
    if (!d || !am) { pmLine(activeDevice, 0x59, 'no direct access to this strip'); return }
    var pm = pmManager(d)
    pmLog(activeDevice, 'mPluginManager: ' + (pm ? pmDescribe(pm) : typeof (d && d.mPluginManager)))
    pmLog(activeDevice, 'API 1.3 on DirectAccess: getObjectTypeName=' + typeof d.getObjectTypeName + ' getParameterProcessValueType=' + typeof d.getParameterProcessValueType)
    var s = pmSlot(d, am, slot)
    if (s < 0) { pmLine(activeDevice, 0x59, 'slot ' + slot + ' not found under Inserts'); return }
    var st = pmSlotState(d, am, s), tn = ''
    try { tn = String(d.getObjectTypeName(am, s)) } catch (e) { tn = '?' }
    pmLog(activeDevice, 'slot object ' + s + ' typeName=' + tn + ' effect type="' + st.type + '" children=' + st.kids + ' plug-in="' + st.name + '" cid=' + st.cid)
    var tv = '', tp = ''
    try { tv = d.getParameterProcessValue(am, s, PluginRoles.TAG_SLOT_TYPE) } catch (e) { tv = 'error ' + e }
    try { if (d.getParameterProcessValueType) tp = d.getParameterProcessValueType(am, s, PluginRoles.TAG_SLOT_TYPE) } catch (e) { tp = 'error ' + e }
    pmLog(activeDevice, 'effect type parameter: process=' + tv + ' valueType=' + tp)
    if (action === 0) {
        var cols = pmCollections(d, am, s)
        if (pm) try {
            pmLog(activeDevice, 'active collection=' + pm.getIndexOfActivePluginCollection(am, s) + ' default=' + (pm.getIndexOfDefaultPluginCollection ? pm.getIndexOfDefaultPluginCollection(am, s) : 'n/a'))
        } catch (e) { pmLog(activeDevice, 'active/default collection: error ' + e) }
        pmLog(activeDevice, 'collections: ' + cols.list.length + (cols.note ? ' (' + cols.note + ')' : ''))
        var found = ''
        for (var c = 0; c < cols.list.length; c++) {
            var col = cols.list[c]
            pmLog(activeDevice, 'collection ' + col.index + ' "' + col.name + '": ' + pmDescribe(col.obj))
            for (var j = 0; j < col.entries.length; j++) {
                if (j < 8) pmLog(activeDevice, '  entry ' + j + ': ' + pmDescribe(col.entries[j]))
                if (st.cid && !found) {
                    var e = col.entries[j]
                    try { for (var k in e) if (String(e[k]).toUpperCase().replace(/[^0-9A-F]/g, '') === st.cid.toUpperCase()) found = 'collection "' + col.name + '" field ' + k + ' (' + String(e[k]) + ')' } catch (x) { }
                }
            }
        }
        if (st.cid) pmLog(activeDevice, 'this slot\'s plug-in ID in Cubase\'s list: ' + (found || 'not found'))
        pmSendList(activeDevice, d, am, s)
        pmLine(activeDevice, 0x59, 'read: ' + cols.list.length + ' collections')
        return
    }
    var ret
    try {
        if (action === 1) ret = pm ? pm.trySetSlotPlugin(am, s, uid, true) : 'no mPluginManager'
        else if (action === 2) ret = pm ? pm.trySetSlotPlugin(am, s, '', true) : 'no mPluginManager'
        else { d.setParameterProcessValue(am, s, PluginRoles.TAG_SLOT_TYPE, 0); ret = 'set' }
    } catch (e) { ret = 'error: ' + e }
    pmLog(activeDevice, (action === 1 ? 'trySetSlotPlugin(uid=' + uid + ')' : action === 2 ? 'trySetSlotPlugin(uid="")' : 'effect type := 0') + ' -> ' + typeof ret + ' ' + String(ret))
    st = pmSlotState(d, am, s)
    pmLog(activeDevice, 'right after: effect type="' + st.type + '" children=' + st.kids + ' plug-in="' + st.name + '" cid=' + st.cid)
    pmCheck = { i: i, slot: slot, polls: 0 }           // and again on the next polls: Cubase may load it later
}

function pmPoll(activeDevice) {
    if (!pmCheck) return
    var x = pmCheck, d = stripAccess(x.i), am = gMapping, s = d && am ? pmSlot(d, am, x.slot) : -1
    x.polls++
    var st = s >= 0 ? pmSlotState(d, am, s) : { type: '?', kids: 0, name: '', cid: '' }
    pmLog(activeDevice, 'poll ' + x.polls + ': effect type="' + st.type + '" children=' + st.kids + ' plug-in="' + st.name + '" cid=' + st.cid)
    if (x.polls >= 3) {
        pmCheck = null
        pmLine(activeDevice, 0x59, 'slot now: ' + (st.name || st.type || 'empty'))
        mixStrip(activeDevice, x.i)
    }
}

// the browser: load a plug-in into a slot, and say how it went
function pmLoad(activeDevice, i, slot, uid) {
    var d = stripAccess(i), am = gMapping, ok = 0, text = ''
    var s = d && am ? pmSlot(d, am, slot) : -1, pm = pmManager(d)
    if (s < 0) text = 'slot ' + slot + ' not found'
    else if (!pm || typeof pm.trySetSlotPlugin !== 'function') text = 'this Cubase has no Plugin Manager (needs 15.0.20 or later)'
    else {
        var ret
        try { ret = pm.trySetSlotPlugin(am, s, uid, true) } catch (e) { ret = 'error: ' + e }
        ok = ret === false || /^error/.test(String(ret)) ? 0 : 1
        text = String(ret)
    }
    send(activeDevice, 'pml' + i, sysex(0x5A, i, [slot & 0x7F, ok].concat(ascii(text, 80))))
    delete cache['pml' + i]                              // the next result goes out even if it reads the same
    mixPick[i] = slot                                    // show it in the strip once it's there
    mixStrip(activeDevice, i)
}

// take a plug-in out of a slot: Cubase's Plugin Manager with no plug-in, else the slot's effect
// type set to none; says which worked (0x5A)
function pmRemove(activeDevice, i, slot) {
    var d = stripAccess(i), am = gMapping, s = d && am ? pmSlot(d, am, slot) : -1, pm = pmManager(d), how = ''
    if (s < 0) how = 'slot ' + slot + ' not found'
    else {
        if (pm && typeof pm.trySetSlotPlugin === 'function') try { pm.trySetSlotPlugin(am, s, '', true) } catch (e) { }
        if (pmSlotState(d, am, s).kids > 0) {
            try { d.setParameterProcessValue(am, s, PluginRoles.TAG_SLOT_TYPE, 0) } catch (e) { }
            how = pmSlotState(d, am, s).kids > 0 ? 'still there' : 'removed (effect type)'
        } else how = 'removed'
    }
    send(activeDevice, 'pml' + i, sysex(0x5A, i, [slot & 0x7F, /^removed/.test(how) ? 1 : 0].concat(ascii(how, 80))))
    delete cache['pml' + i]
    if (mixPick[i] === slot) mixPick[i] = 0
    mixStrip(activeDevice, i)
}
// scan one slot's plug-in, for a plug-in the library has no scan of
function pmScan(activeDevice, i, slot) {
    var d = stripAccess(i), am = gMapping, s = d && am ? pmSlot(d, am, slot) : -1
    if (s < 0 || pmSlotState(d, am, s).kids < 1) return
    var track = chTitle[i] || ('Strip ' + (i + 1)), count = { objects: 0, params: 0 }
    scanLine(activeDevice, 0x20, track)
    try { scanWalk(activeDevice, d, am, d.getChildObjectID(am, s, 0), 3, track + ' > Inserts > ' + slot, count) } catch (e) { }
    scanLine(activeDevice, 0x22, count.objects + ' objects, ' + count.params + ' parameters (slot ' + slot + ', from the app\'s Mixer)')
}

function pmMessage(activeDevice, cmd, message) {
    var i = message[5]
    if (!(i < 8)) return
    if (cmd === 0x24) pmTest(activeDevice, i, message[6], message[7], pmText(message, 8))
    else if (cmd === 0x25) pmLoad(activeDevice, i, message[6], pmText(message, 7))
    else if (cmd === 0x27) pmRemove(activeDevice, i, message[6])
    else if (cmd === 0x2E) pmScan(activeDevice, i, message[6])
    else if (cmd === 0x26) {
        var d = stripAccess(i), am = gMapping, s = d && am ? pmSlot(d, am, 1) : -1
        if (s < 0) { pmLine(activeDevice, 0x5B, ''); pmLine(activeDevice, 0x5D, '0\tno slot to ask on strip ' + (i + 1)); return }
        pmSendList(activeDevice, d, am, s)
    }
}
