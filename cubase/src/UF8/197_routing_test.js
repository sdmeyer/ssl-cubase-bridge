// ---- a test, run from About: can this Cubase's routing be changed from a script, and what of the Control Room shows?
// Writing a bus is not documented, and in some versions it disconnects the channel instead. So it writes to one
// track only, one of the eight on the strips and called TEST; everything else is only read. The answers go to the bridge
// line by line (0x59), which keeps them in probes/. One step a poll (0x14, ~3 a second): Cubase shows a change a moment later.
//   bridge -> script  0x2F                   run it
//   script -> bridge  0x59 <0 begins, 1 a line (goes on with 2), 3 ends> <text>
var RT_NAME = 1024, RT_IN = 4101, RT_OUT = 4102, RT_ROUTES = [['input', RT_IN], ['output', RT_OUT]]
var rtJobs = null, rtCon = null, rtRoom = {}

function rtSay(activeDevice, text) {
    var t = esc(text)
    for (var at = 0; at === 0 || at < t.length; at += 200) midiOutput.sendMidi(activeDevice, sysex(0x59, 0, [at === 0 ? 1 : 2].concat(ascii(t.substring(at, at + 200), 200))))
}
function rtTry(fn) { try { return fn() } catch (e) { return 'ERROR ' + e } }
function rtGet(d, obj, tag) {
    return { v: rtTry(function () { return d.getParameterProcessValue(gMapping, obj, tag) }), t: String(rtTry(function () { return d.getParameterDisplayValue(gMapping, obj, tag) })) }
}
function rtShow(g) { return '"' + g.t + '" (' + g.v + ')' }
function rtAccess(what) {                        // on demand, never as the script loads
    var d = null
    try { d = host.makeDirectAccess(what); if (d && d.activate) d.activate(gMapping) } catch (e) { return null }
    return d
}
function rtKid(d, obj, re) {
    var n = rtTry(function () { return d.getNumberOfChildObjects(gMapping, obj) })
    for (var k = 0; k < n; k++) {
        var id = d.getChildObjectID(gMapping, obj, k)
        if (re.test(String(rtTry(function () { return d.getObjectTitle(gMapping, id) })))) return id
    }
    return -1
}

// the ways to write a bus, the likeliest first
var RT_WAYS = [
    ['the number', function (d, o, t, to) { d.setParameterProcessValue(gMapping, o, t, to.v) }],
    ['the number as a plain value', function (d, o, t, to) { d.setParameterProcessValue(gMapping, o, t, d.convertParameterPlainToProcessValue(gMapping, o, t, to.v)) }],
    ['the name', function (d, o, t, to) { d.setParameterDisplayValue(gMapping, o, t, to.t) }],
    ['the number, locked for editing', function (d, o, t, to) { d.setParameterEditLockState(gMapping, o, t, true); try { d.setParameterProcessValue(gMapping, o, t, to.v) } finally { d.setParameterEditLockState(gMapping, o, t, false) } }],
    ['the name, locked for editing', function (d, o, t, to) { d.setParameterEditLockState(gMapping, o, t, true); try { d.setParameterDisplayValue(gMapping, o, t, to.t) } finally { d.setParameterEditLockState(gMapping, o, t, false) } }],
    ['the number, through the MixConsole', function (d, o, t, to) { rtCon.setParameterProcessValue(gMapping, o, t, to.v) }],
    ['the name, through the MixConsole', function (d, o, t, to) { rtCon.setParameterDisplayValue(gMapping, o, t, to.t) }]
]

function rtStart(activeDevice) {
    if (rtJobs || !gMapping) return
    rtJobs = []
    midiOutput.sendMidi(activeDevice, sysex(0x59, 0, [0]))
    var strip = -1
    for (var i = 0; i < 8; i++) if (/^test$/i.test(chTitle[i] || '')) { strip = i; break }
    rtCon = rtCon || rtAccess(host.mMixConsole)
    var buses = { input: {}, output: {} }, other = null
    rtJobs.push(function () {
        var n = 0, base = rtCon ? rtTry(function () { return rtCon.getBaseObjectID(gMapping) }) : -1
        n = rtCon ? rtTry(function () { return rtCon.getNumberOfChildObjects(gMapping, base) }) : 0
        rtSay(activeDevice, 'channels in the MixConsole: ' + n)
        for (var k = 0; k < Math.min(n, 400); k++) try {
            var id = rtCon.getChildObjectID(gMapping, base, k)
            for (var r = 0; r < RT_ROUTES.length; r++) {
                var g = rtGet(rtCon, id, RT_ROUTES[r][1])
                if (typeof g.v === 'number' && g.v > 0 && !/^no bus$/i.test(g.t)) buses[RT_ROUTES[r][0]][g.t] = g.v
            }
        } catch (e) { continue }
        for (var w in buses) for (var b in buses[w]) rtSay(activeDevice, w + ' bus in use: "' + b + '" = ' + buses[w][b])
    })
    if (strip < 0) rtJobs.push(function () { rtSay(activeDevice, 'NO TRACK CALLED TEST on the eight strips: routing was only read') })
    else {
        var d = stripAccess(strip), base = d ? d.getBaseObjectID(gMapping) : -1
        rtRoute(activeDevice, d, 'output', function () { return base }, RT_OUT, function () { return buses.output })
        rtRoute(activeDevice, d, 'input', function () { return base }, RT_IN, function () { return buses.input })
        rtRoute(activeDevice, d, 'send 1', function () { return rtSlot(d, base, /^sends$/i) }, TAG_SEND_OUT, function () { return buses.output })
        rtRoute(activeDevice, d, 'cue 1', function () { return rtSlot(d, base, /^cue sends$/i) }, TAG_SEND_OUT, function () { return buses.output })
    }
    var CR = host.mControlRoom
    function room(name, get) {
        rtJobs.push(function () {
            var o = rtTry(get)
            if (!o || typeof o === 'string') { rtSay(activeDevice, 'CONTROL ROOM ' + name + ': ' + (o || 'none')); return }
            var a = rtRoom[name] = rtRoom[name] || rtAccess(o)
            if (!a) { rtSay(activeDevice, 'CONTROL ROOM ' + name + ': no access'); return }
            rtSay(activeDevice, 'CONTROL ROOM ' + name)
            rtWalk(activeDevice, a, a.getBaseObjectID(gMapping), 0, { n: 0 })
        })
    }
    room('main', function () { return CR.mMainChannel })
    room('monitor 1', function () { return CR.getMonitorChannelByIndex(0) })
    room('monitor 2', function () { return CR.getMonitorChannelByIndex(1) })
    room('phones 1', function () { return CR.getPhonesChannelByIndex(0) })
    room('cue 1', function () { return CR.getCueChannelByIndex(0) })
}
function rtSlot(d, base, re) {
    var f = rtKid(d, base, re)
    return f < 0 ? -1 : rtTry(function () { return d.getChildObjectID(gMapping, f, 0) })
}

// one route of the TEST track: each way in turn until the bus is what was asked, then back to what it was
function rtRoute(activeDevice, d, name, object, tag, choices) {
    var was = null, to = null, obj = -1, done = false, way = 0
    rtJobs.push(function () {
        obj = object()
        if (typeof obj !== 'number' || obj < 0) { rtSay(activeDevice, name + ': not found on the track'); done = true; return }
        was = rtGet(d, obj, tag)
        rtSay(activeDevice, name + ' of TEST is ' + rtShow(was) + ', type ' + rtTry(function () { return d.getParameterProcessValueType(gMapping, obj, tag) }) +
            ', plain ' + rtTry(function () { return d.convertParameterProcessValueToPlain(gMapping, obj, tag, was.v) }))
        var c = choices()
        for (var t in c) if (c[t] !== was.v) { to = { t: t, v: c[t] }; break }
        if (!to) { rtSay(activeDevice, name + ': no other bus seen to try'); done = true }
    })
    function set(what, bus) {
        var e = rtTry(function () { RT_WAYS[way][1](d, obj, tag, bus); return '' })
        rtSay(activeDevice, name + ': ' + what + ' "' + bus.t + '" by ' + RT_WAYS[way][0] + (e ? ' -> ' + e : ''))
    }
    for (var w = 0; w < RT_WAYS.length; w++) {
        rtJobs.push(function () { if (!done) set('write', to) })
        rtJobs.push(function () { })                 // a moment for Cubase
        rtJobs.push(function () {
            if (done) return
            var now = rtGet(d, obj, tag)
            if (now.t === to.t) { rtSay(activeDevice, name + ' WORKS by ' + RT_WAYS[way][0] + ': now ' + rtShow(now)); done = true; set('back to', was) }
            else { rtSay(activeDevice, name + ': no, it reads ' + rtShow(now)); way++ }
        })
    }
    rtJobs.push(function () { })
    rtJobs.push(function () { if (to) rtSay(activeDevice, name + ' ends as ' + rtShow(rtGet(d, obj, tag)) + (done ? '' : '. NONE OF THE WAYS WORKS')) })
}

// what a Control Room channel holds, only read: its objects, their parameters, and for an insert slot whether plug-ins can be put in
function rtWalk(activeDevice, d, obj, depth, count) {
    if (depth > 3 || ++count.n > 60) return
    var am = gMapping, n = rtTry(function () { return d.getNumberOfParameters(am, obj) }), ps = []
    for (var p = 0; p < Math.min(n, 24); p++) try {
        var tag = d.getParameterTagByIndex(am, obj, p)
        ps.push(tag + ' ' + d.getParameterTitle(am, obj, tag, 40) + '=' + d.getParameterDisplayValue(am, obj, tag))
    } catch (e) { ps.push('ERROR ' + e) }
    var pm = pmManager(d), lists = pm ? rtTry(function () { return pm.getNumberOfPluginCollections(am, obj) }) : 'no plug-in manager'
    rtSay(activeDevice, new Array(depth + 2).join('  ') + rtTry(function () { return d.getObjectTypeName(am, obj) }) + ' "' + rtTry(function () { return d.getObjectTitle(am, obj) }) + '" lists ' + lists + ' | ' + ps.join(' | '))
    var kids = rtTry(function () { return d.getNumberOfChildObjects(am, obj) })
    for (var k = 0; k < Math.min(kids, 16); k++) {
        var id = rtTry(function () { return d.getChildObjectID(am, obj, k) })
        if (typeof id === 'number') rtWalk(activeDevice, d, id, depth + 1, count)
    }
}
function rtStep(activeDevice) {                      // from the poll
    if (!rtJobs) return
    var job = rtJobs.shift()
    if (job) try { job() } catch (e) { rtSay(activeDevice, 'ERROR ' + e) }
    if (!rtJobs.length) { rtJobs = null; midiOutput.sendMidi(activeDevice, sysex(0x59, 0, [3])) }
}
