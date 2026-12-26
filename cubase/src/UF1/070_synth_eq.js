// ---- synth tracks: V-Pots 1-4 = Cutoff, Reso, Env Amt, Drive, the first four
// controls of the UF8's LAYER 2 FILTER page, whatever the UF8 is showing.
// The bridge sends their turns as SysEx 10 while this is on (command 0E).
// ---- EQ graph on the UF1 screen: the selected track's first active EQ or
// channel-strip insert, else Cubase's own channel EQ. The script sends the
// bands (SysEx 11); the bridge draws the curve.
var eqSrc = null                     // { obj, name, params } being drawn
var eqCls = {}                       // 'obj:cid' -> its params, or null if it isn't an EQ we draw
var eqPending = false
function eqText(obj) { return function (q) { return PluginRoles.shown(da, gMapping, obj, q.tag) } }
function eqParamsFor(p) {
    var key = p.obj + ':' + p.cid
    if (!(key in eqCls)) {
        var ps = null
        try { ps = PluginRoles.params(da, gMapping, p.obj); if (!PluginRoles.eqModelFor(p.name, p.cid, ps, eqText(p.obj))) ps = null }
        catch (e) { ps = null }
        eqCls[key] = ps
    }
    return eqCls[key]
}
function eqFind() {
    var list = [], i, ps, base = -1
    try { list = PluginRoles.inserts(da, gMapping) } catch (e) { oops('synth_eq.eqFind', e) }
    try { base = da.getBaseObjectID(gMapping) } catch (e) { oops('synth_eq.eqFind.2', e) }
    if (eqPick && eqPick.base !== base) eqPick = null
    if (base !== eqBase) {                     // a new track: slots 1-4, or 5-8 when only those hold EQs
        eqBase = base
        var lo = false, hi = false
        for (i = 0; i < list.length; i++) {
            if (!eqParamsFor(list[i]) && !PluginRoles.PROGRAM_EQ.test(list[i].name || '')) continue
            if (list[i].slot <= 4) lo = true
            else if (list[i].slot <= 8) hi = true
        }
        eqPage = !lo && hi ? 1 : 0
    }
    eqKeys = [null, null, null, null]
    var first = null, picked = null
    for (i = 0; i < list.length; i++) {
        var p = list[i], byp = '', on = ''
        try { byp = String(da.getParameterDisplayValue(gMapping, p.slotObj, PluginRoles.TAG_SLOT_BYPASS)) } catch (e) { oops('synth_eq.eqFind.3', e) }
        try { on = String(da.getParameterDisplayValue(gMapping, p.slotObj, 4098)) } catch (e) { oops('synth_eq.eqFind.4', e) }
        var active = !(/^on$/i.test(byp) || /^off$/i.test(on))          // not bypassed / deactivated
        ps = eqParamsFor(p)
        if (!ps && !PluginRoles.PROGRAM_EQ.test(p.name || '')) continue  // not an EQ
        var ki = p.slot - 1 - eqPage * 4                                  // keys 1-4 = insert slots 1-4 (or 5-8)
        if (ki >= 0 && ki < 4) eqKeys[ki] = { slotObj: p.slotObj, slot: p.slot, name: p.name, active: active }
        if (!ps) continue                                                 // a Pultec: a key, no graph
        var src = { obj: p.obj, name: p.name, cid: p.cid, params: ps, slotObj: p.slotObj, off: !active }
        if (eqPick && p.slotObj === eqPick.slotObj) picked = src
        if (active && !first) first = src
    }
    if (picked || first) return picked || first
    var st = null
    try { st = PluginRoles.stripEq(da, gMapping) } catch (e) { oops('synth_eq.eqFind.5', e) }
    if (st && (ps = eqParamsFor(st))) return { obj: st.obj, name: st.name, cid: st.cid, params: ps, slotObj: st.slotObj, channel: true }
    return null
}
function eqSend(activeDevice) {
    var model = null
    if (eqSrc) try { model = PluginRoles.eqModelFor(eqSrc.name, eqSrc.cid, eqSrc.params, eqText(eqSrc.obj)) } catch (e) { oops('synth_eq.eqSend', e) }
    if (model && eqSrc.off) model.on = false
    send(activeDevice, 'eq', sysex(0x11, PluginRoles.eqBytes(model)))
    paintSoftKeys(activeDevice)
}

