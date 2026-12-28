// ---- a plug-in's settings, copied to the same plug-in on another track (the app's Mixer)
// Every parameter's value is read and written as Cubase holds it, so it lands exactly. Writing one can move another (a
// preset, a linked pair), so what still differs is written again, up to three times; a meter the plug-in calls a
// parameter never takes, and is let be. Undo writes back what was there before the last paste.
//   bridge -> script  0x30 <strip> <slot> <0 copy, 1 paste, 2 undo the last paste>
//   script -> bridge  0x59 0 <0 copied, 1 pasted, 2 undone> <0 failed, 1 done> <name|track|class ID, or why not>
var CP_CHUNK = 150, CP_PASSES = 3                // at most so many writes a poll: a plug-in can have thousands
var cpClip = null, cpJob = null, cpBefore = null

function cpSay(activeDevice, op, ok, text) { midiOutput.sendMidi(activeDevice, sysex(0x59, 0, [op, ok ? 1 : 0].concat(ascii(text, 120)))) }
function cpFind(i, slot) {                       // the plug-in in a strip's slot
    var d = chTitle[i] ? stripAccess(i) : null, list = []
    if (d && gMapping) try { list = PluginRoles.inserts(d, gMapping) } catch (e) { oops('copy_paste.cpFind', e) }
    for (var n = 0; n < list.length; n++) if (list[n].slot === slot) return { d: d, ins: list[n] }
    return null
}
function cpRead(at) {                            // [[tag, value]] of all its parameters
    var ps = PluginRoles.params(at.d, gMapping, at.ins.obj), out = []
    for (var n = 0; n < ps.length; n++) if (!/^midi cc/i.test(ps[n].title)) try { out.push([ps[n].tag, at.d.getParameterProcessValue(gMapping, at.ins.obj, ps[n].tag)]) } catch (e) { continue }
    return out
}
function cpSame(a, b) { return a && b && (a.cid && b.cid ? a.cid === b.cid : a.name === b.name) }
function cpName(c, track) { return mixClean(c.name) + '|' + mixClean(track) + '|' + mixClean(c.cid) }

function cpMessage(activeDevice, i, slot, op) {
    if (op === 2) {                              // the track it went to, wherever it is now
        if (!cpBefore) { cpSay(activeDevice, 2, false, 'nothing to undo'); return }
        i = -1; slot = cpBefore.slot
        for (var s = MIX0; s < MIX_END; s++) if (chTitle[s] === cpBefore.track) i = s
        if (i < 0) { cpSay(activeDevice, 2, false, mixClean(cpBefore.track) + ' is not in the Mixer now'); return }
    }
    if (cpJob) { cpSay(activeDevice, op, false, 'still pasting'); return }
    var at = i < MIX_END ? cpFind(i, slot) : null
    if (!at) { cpSay(activeDevice, op, false, 'no plug-in in that slot'); return }
    if (op === 0) {
        cpClip = { name: at.ins.name, cid: at.ins.cid, track: chTitle[i], vals: cpRead(at) }
        cpSay(activeDevice, 0, true, cpName(cpClip, cpClip.track))
        return
    }
    var from = op === 1 ? cpClip : cpBefore
    if (!cpSame(from, at.ins)) { cpSay(activeDevice, op, false, from ? 'not the same plug-in' : 'nothing copied yet'); return }
    if (op === 1) cpBefore = { name: at.ins.name, cid: at.ins.cid, track: chTitle[i], slot: slot, vals: cpRead(at) }
    cpJob = { i: i, track: chTitle[i], at: at, vals: from.vals, op: op, from: from, k: 0, pass: 0, wrote: 0, left: 0, first: 0 }
    cpStep(activeDevice)
}
function cpStep(activeDevice) {                  // from the poll, until all of it is there
    var j = cpJob
    if (!j) return
    if (chTitle[j.i] !== j.track) { cpJob = null; cpSay(activeDevice, j.op, false, 'the strips moved while pasting'); return }
    lastOwnWrite = new Date().getTime()
    for (var n = 0; j.k < j.vals.length && n < CP_CHUNK; j.k++) try {
        var t = j.vals[j.k][0], v = j.vals[j.k][1]
        if (Math.abs(j.at.d.getParameterProcessValue(gMapping, j.at.ins.obj, t) - v) < 0.0005) continue
        j.at.d.setParameterProcessValue(gMapping, j.at.ins.obj, t, v)
        j.wrote++; n++
    } catch (e) { continue }
    if (j.k < j.vals.length) return
    if (j.pass === 0) j.first = j.wrote
    if (j.wrote && ++j.pass < CP_PASSES) { j.k = 0; j.wrote = 0; return }          // look again at the next poll
    cpJob = null
    var ok = !j.first || j.wrote < j.first       // nothing took at all: this plug-in can't be written to
    if (j.op === 2 && ok) cpBefore = null
    cpSay(activeDevice, j.op, ok, ok ? cpName(j.from, j.track) : 'the plug-in did not take the settings')
    if (mixOn) mixStrip(activeDevice, j.i)
}
