// ---- loading plug-ins into insert slots from the app (Cubase 15.0.20+, MIDI Remote API 1.3)
// Cubase's Plugin Manager (DirectAccess mPluginManager) lists its plug-in collections and puts a
// plug-in into a slot (trySetSlotPlugin); the browser's loads (0x25) report back.
//   bridge -> script  0x25 <strip> <slot> <uid>  load <uid> into the slot (the browser)
//                     0x26 <strip>               send Cubase's plug-in list (0x5B-0x5D)
//                     0x27 <strip> <slot>        take the plug-in out of the slot
//                     0x2E <strip> <slot>        scan the slot's plug-in (scan lines 0x20-0x23, as the 360 key)
//   script -> bridge  0x5A <strip> <slot> <0 failed, 1 done> <text>
//                     0x5B list begins, 0x5C <uid TAB name TAB vendor TAB category TAB collection>
//                     (0x58 goes on), 0x5D <count> <note> list ends

function pmLine(activeDevice, cmd, text) {       // a list line, in 200-character pieces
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
    } catch (e) { oops('plugin_manager.pmSlot', e) }
    return -1
}
function pmSlotState(d, am, s) {
    var type = '', kids = 0, name = '', cid = ''
    try { type = String(d.getParameterDisplayValue(am, s, PluginRoles.TAG_SLOT_TYPE)) } catch (e) { type = '?' }
    try { kids = d.getNumberOfChildObjects(am, s) } catch (e) { oops('plugin_manager.pmSlotState', e) }
    if (kids > 0) try {
        var o = d.getChildObjectID(am, s, 0)
        name = String(d.getObjectTitle(am, o) || '')
        cid = PluginRoles.cid(d, am, o)
    } catch (e) { oops('plugin_manager.pmSlotState.2', e) }
    return { type: type, kids: kids, name: name, cid: cid }
}
function pmField(o, re) {                        // the first text field whose name matches
    try { for (var k in o) if (re.test(k) && typeof o[k] !== 'function' && typeof o[k] !== 'object') return String(o[k]) } catch (e) { oops('plugin_manager.pmField', e) }
    return ''
}
function pmUid(e) { var u = ''; try { u = e.mPluginUID } catch (x) { oops('plugin_manager.pmUid', x) } return u === undefined || u === null ? pmField(e, /uid|id$/i) : String(u) }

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
    forget('pml' + i)                                    // the next result goes out even if it reads the same
    mixPickSlot(i, slot)                                    // show it in the strip once it's there
    mixStrip(activeDevice, i)
}

// take a plug-in out of a slot: Cubase's Plugin Manager with no plug-in, else the slot's effect
// type set to none; says which worked (0x5A)
function pmRemove(activeDevice, i, slot) {
    var d = stripAccess(i), am = gMapping, s = d && am ? pmSlot(d, am, slot) : -1, pm = pmManager(d), how = ''
    if (s < 0) how = 'slot ' + slot + ' not found'
    else {
        if (pm && typeof pm.trySetSlotPlugin === 'function') try { pm.trySetSlotPlugin(am, s, '', true) } catch (e) { oops('plugin_manager.pmRemove', e) }
        if (pmSlotState(d, am, s).kids > 0) {
            try { d.setParameterProcessValue(am, s, PluginRoles.TAG_SLOT_TYPE, 0) } catch (e) { oops('plugin_manager.pmRemove.2', e) }
            how = pmSlotState(d, am, s).kids > 0 ? 'still there' : 'removed (effect type)'
        } else how = 'removed'
    }
    send(activeDevice, 'pml' + i, sysex(0x5A, i, [slot & 0x7F, /^removed/.test(how) ? 1 : 0].concat(ascii(how, 80))))
    forget('pml' + i)
    if (mixPick[i] === slot) mixPick[i] = -1
    if (mixBcPick[i] === slot) mixBcPick[i] = -1
    if (mixWant[i] === slot) mixWant[i] = -1
    mixStrip(activeDevice, i)
}
// scan one slot's plug-in, for a plug-in the library has no scan of
function pmScan(activeDevice, i, slot) {
    var d = stripAccess(i), am = gMapping, s = d && am ? pmSlot(d, am, slot) : -1
    if (s < 0 || pmSlotState(d, am, s).kids < 1) return
    var track = chTitle[i] || ('Strip ' + (i + 1)), count = { objects: 0, params: 0 }
    scanLine(activeDevice, 0x20, track)
    try { scanWalk(activeDevice, d, am, d.getChildObjectID(am, s, 0), 3, track + ' > Inserts > ' + slot, count) } catch (e) { oops('plugin_manager.pmScan', e) }
    scanLine(activeDevice, 0x22, count.objects + ' objects, ' + count.params + ' parameters (slot ' + slot + ', from the app\'s Mixer)')
}

function pmMessage(activeDevice, cmd, message) {
    var i = message[5]
    if (!(i < MIX_END)) return
    if (cmd === 0x25) pmLoad(activeDevice, i, message[6], pmText(message, 7))
    else if (cmd === 0x27) pmRemove(activeDevice, i, message[6])
    else if (cmd === 0x2E) pmScan(activeDevice, i, message[6])
    else if (cmd === 0x26) {
        var d = stripAccess(i), am = gMapping, s = d && am ? pmSlot(d, am, 1) : -1
        if (s < 0) { pmLine(activeDevice, 0x5B, ''); pmLine(activeDevice, 0x5D, '0\tno slot to ask on strip ' + (i + 1)); return }
        pmSendList(activeDevice, d, am, s)
    }
}
