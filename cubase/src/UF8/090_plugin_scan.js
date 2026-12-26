// ------------------------------------------------------------ plug-in parameter scan
// Press the 360 key: every plug-in on the selected track is listed, with each
// parameter's name, value text, units and raw value, and the bridge saves it
// to a text file in the "scans" folder. Read-only: nothing is changed.

var da = null          // created on activation, never at load (load-time makeDirectAccess errors)
var gMapping = null
var selName = ''
var KEY_360 = 0x46

function ensureDirectAccess() {
    if (!da) {
        try { da = host.makeDirectAccess(host.mTrackSelection.mMixerChannel) } catch (e) { da = null }
        if (da) wireDirectAccess()
    }
    return da
}

host.mTrackSelection.mMixerChannel.mOnTitleChange = function (activeDevice, am, title) {
    gMapping = am
    var changed = title !== selName
    selName = title
    if (changed) {                                      // the UF1 mirrors this track's width mode
        var wsel = -1
        for (var wi = 0; wi < 8; wi++) if (chTitle[wi] && chTitle[wi] === title) { wsel = wi; break }
        bridgeMsg(activeDevice, 0x3D, [wsel >= 0 && widthMode[wsel] ? 1 : 0])
    }
    if (changed) followChanged(activeDevice)        // window follow: later, never in here
    if (changed && layer2) {
        var b = -1
        try { b = da.getBaseObjectID(am) } catch (e) { oops('plugin_scan.host.mTrackSelection.mMixerChannel.mOnTitleChange', e) }
        if (b === synthBase) pendingSynth = true        // Cubase hasn't switched yet
        else synthRefresh(activeDevice)
    }
    if (pluginMode) paintSlots(activeDevice)
}

function esc(text) {                 // keep non-ASCII readable as \uXXXX
    var s = String(text), out = ''
    for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i)
        if (c >= 32 && c < 127) out += s.charAt(i)
        else out += '\\u' + ('0000' + c.toString(16)).slice(-4)
    }
    return out
}

function scanLine(activeDevice, cmd, text) {
    var t = esc(text)
    // long lines go in pieces; the bridge joins 0x21 continuations
    for (var at = 0; at === 0 || at < t.length; at += 200) {
        var part = t.substring(at, at + 200), m = [0xF0, 0x7D, 0x55, DEV, at === 0 ? cmd : 0x23, 0]
        for (var i = 0; i < part.length; i++) m.push(part.charCodeAt(i) & 0x7F)
        m.push(0xF7)
        midiOutput.sendMidi(activeDevice, m)
        if (part.length < 200) break
    }
}

function tryCall(name, args) {       // optional API methods: use them only if present
    try {
        if (typeof da[name] !== 'function') return undefined
        return da[name].apply(da, args)
    } catch (e) { return undefined }
}

// one object and everything under it, as scan lines ("OBJECT ..." then "  P ..." per parameter)
function scanWalk(activeDevice, dd, am, id, depth, path, count) {
    if (depth > 5 || count.objects > 400) return
    count.objects++
    var title = '', n = 0
    function opt(name, args) { try { return typeof dd[name] === 'function' ? dd[name].apply(dd, args) : undefined } catch (e) { return undefined } }
    try { title = dd.getObjectTitle(am, id) } catch (e) { oops('plugin_scan.opt', e) }
    try { n = dd.getNumberOfParameters(am, id) } catch (e) { n = 0 }
    var extra = []
    var tn = opt('getObjectTypeName', [am, id]); if (tn !== undefined) extra.push('type=' + tn)
    var un = opt('getObjectUniqueName', [am, id]); if (un !== undefined) extra.push('unique=' + un)
    var uid = opt('getObjectUniqueID', [am, id]); if (uid !== undefined) extra.push('uid=' + uid)
    var p = path ? path + ' > ' + title : title
    scanLine(activeDevice, 0x21, 'OBJECT depth=' + depth + ' id=' + id + ' params=' + n +
        ' | ' + p + (extra.length ? ' | ' + extra.join(' ') : ''))
    for (var i = 0; i < n; i++) {
        var tag = -1, t = '', dv = '', u = '', pv = ''
        try { tag = dd.getParameterTagByIndex(am, id, i) } catch (e) { oops('plugin_scan.opt.2', e) }
        try { t = dd.getParameterTitle(am, id, tag, 128) } catch (e) { oops('plugin_scan.opt.3', e) }
        try { dv = dd.getParameterDisplayValue(am, id, tag) } catch (e) { oops('plugin_scan.opt.4', e) }
        try { u = dd.getParameterDisplayUnits(am, id, tag) } catch (e) { oops('plugin_scan.opt.5', e) }
        try { pv = Number(dd.getParameterProcessValue(am, id, tag)).toFixed(4) } catch (e) { oops('plugin_scan.opt.6', e) }
        var steps = opt('getParameterStepCount', [am, id, tag])
        var flags = opt('getParameterFlags', [am, id, tag])
        scanLine(activeDevice, 0x21, '  P ' + i + ' | tag=' + tag + ' | ' + t + ' | ' + dv +
            ' | ' + u + ' | ' + pv + (steps !== undefined ? ' | steps=' + steps : '') +
            (flags !== undefined ? ' | flags=' + flags : ''))
        count.params++
    }
    var c = 0
    try { c = dd.getNumberOfChildObjects(am, id) } catch (e) { c = 0 }
    for (var j = 0; j < c; j++) {
        var cid = -1
        try { cid = dd.getChildObjectID(am, id, j) } catch (e) { continue }
        scanWalk(activeDevice, dd, am, cid, depth + 1, p, count)
    }
}

function scan(activeDevice) {
    send(activeDevice, 'g' + KEY_360, sysex(0x07, KEY_360, [2]))
    if (!ensureDirectAccess() || !gMapping) {
        scanLine(activeDevice, 0x20, selName || 'unknown track')
        scanLine(activeDevice, 0x21, 'SCAN FAILED: direct access not ready. Select a track first, then press 360 again.')
        scanLine(activeDevice, 0x22, '')
        send(activeDevice, 'g' + KEY_360, sysex(0x07, KEY_360, [1]))
        return
    }
    var am = gMapping
    scanLine(activeDevice, 0x20, selName)
    var methods = []
    try { for (var k in da) methods.push(k) } catch (e) { oops('plugin_scan.scan', e) }
    scanLine(activeDevice, 0x21, 'API ' + methods.join(' '))
    var count = { objects: 0, params: 0 }
    var base = -1
    try { base = da.getBaseObjectID(am) } catch (e) { oops('plugin_scan.scan.2', e) }
    if (base < 0) scanLine(activeDevice, 0x21, 'SCAN FAILED: no base object for the selected track')
    else scanWalk(activeDevice, da, am, base, 0, '', count)
    scanLine(activeDevice, 0x22, count.objects + ' objects, ' + count.params + ' parameters')
    send(activeDevice, 'g' + KEY_360, sysex(0x07, KEY_360, [1]))
}

keys['360'].mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
    if (value > 0.5) scan(activeDevice)
}

page.mOnActivate = function (activeDevice, am) {
    gMapping = am
    midiOutput.sendMidi(activeDevice, sysex(0x7E, 0, ascii(SCRIPT_ID, 16)))      // which build this is
    instQuietUntil = new Date().getTime() + 1500     // states arriving at start-up
    ensureDirectAccess()
    lightModeKeys(activeDevice, vpotMode)
    send(activeDevice, 'g' + KEY_PLUGIN, sysex(0x07, KEY_PLUGIN, onOffLamp(pluginMode)))
    if (pluginMode) paintSlots(activeDevice)
    lightEncKeys(activeDevice)
    lightFollowKey(activeDevice)
    paintStaticLamps(activeDevice)
    midiOutput.sendMidi(activeDevice, sysex(0x46, 0, []))          // learned maps, please
    uniformSent = -1
    updateColours(activeDevice)
    midiOutput.sendMidi(activeDevice, sysex(0x32, 0, [encMode]))
    try { encSubs[encMode].mAction.mActivate.trigger(am) } catch (e) { oops('plugin_scan.page.mOnActivate', e) }   // Track mode really on
}

