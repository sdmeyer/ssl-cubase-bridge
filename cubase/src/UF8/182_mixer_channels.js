// ---- the app's Mixer: its own channels, not only the eight on the UF8
// A second bank over the channels the MixConsole shows, from the first one on, that stays put while the UF8's own
// moves. Its channels follow the UF8's eight in every strip array here (chTitle, stripDa, cube ...): MIX0 is the page's
// first. Volume, pan, the switches and the meter are bound; inserts, sends and the rest are read (190_mixer_feed.js).
//   script -> bridge  0x5F <channel> <r> <g> <b> <used> <name>     0x60 <channel> <number|type>     0x61 0 <level of each, 0-127>
//   bridge -> script  0x31 <channel>  bring the UF8's eight there;  126 / 127: the page's own bank back to the start / on to the next
var MIX0 = 8, MIX_N = 48, MIX_END = MIX0 + MIX_N
var mixOn = false                                // the page is open
var mixTitle = []                                // as Cubase said it last; chTitle is empty while there is no channel here
var mixSel = [], mixLevels = [], mixLevelsAt = 0, mixLevelsNew = false
var mixZone = host.mMixConsole.makeMixerBankZone('Mixer page').excludeInputChannels().excludeOutputChannels()
try { mixZone.setFollowVisibility(true) } catch (e) { oops('mixer_channels.load', e) }
var mixHomeVar = surface.makeCustomValueVariable('mixHome'), mixNextVar = surface.makeCustomValueVariable('mixNext')
page.makeActionBinding(mixHomeVar, mixZone.mAction.mResetBank)
page.makeActionBinding(mixNextVar, mixZone.mAction.mNextBank)

// kept while the page is closed, sent when it opens (mixFresh)
function mixSend(activeDevice, key, msg) { if (mixOn) send(activeDevice, key, msg); else remember(key, msg) }
function mixName(activeDevice, i) {
    var c = chRgb[i] || [0, 0, 0], on = chTitle[i] ? 1 : 0
    mixSend(activeDevice, 'mn_' + i, sysex(0x5F, i, c.concat([on], ascii(on ? chTitle[i] : '', 40))))
}
// another channel in this place: the bridge drops what it knew of the one before, so all that is read is sent again,
// also what reads the same (a second VCA is as much a VCA as the first)
function mixNow(activeDevice, i, title) {
    if (chTitle[i] !== title) {
        var ks = ['mi' + i, 'mc' + i, 'me' + i, 'mp' + i, 'mt' + i], k
        for (k = 0; k < 6; k++) ks.push('mr' + k + '_' + i)
        for (k = 0; k < MIX_SENDS; k++) ks.push('md' + k + '_' + i)
        for (k = 2; k < MIX_CUE + 3 * MIX_CUES; k++) if (!mixVars[i] || !mixVars[i][k]) ks.push('mx' + k + '_' + i)      // (the bound ones come by themselves)
        for (k = 0; k < ks.length; k++) if (cache[ks[k]]) cache[ks[k]] = null
    }
    chTitle[i] = title
    mixName(activeDevice, i)
}
function mixMeters(activeDevice, now) {          // all of them in one message, at most ~20 a second
    if (!mixOn || !mixLevelsNew || now - mixLevelsAt < 48) return
    mixLevelsAt = now; mixLevelsNew = false
    var used = MIX_N
    while (used > 0 && !chTitle[MIX0 + used - 1]) used--
    midiOutput.sendMidi(activeDevice, sysex(0x61, 0, mixLevels.slice(0, used)))
}
for (var mc = 0; mc < MIX_N; mc++) (function (n) {
    var i = MIX0 + n, ch = mixZone.makeMixerBankChannel()
    strips[i] = { ch: ch }
    chTitle[i] = ''; mixSel[i] = false; mixLevels[n] = 0
    ch.mOnTitleChange = function (activeDevice, am, title) {
        mixTitle[i] = String(title || '')
        mixStale[i] = false
        mixNow(activeDevice, i, chActive[i] === false ? '' : mixTitle[i])
    }
    ch.mOnColorChange = function (activeDevice, am, r, g, b, a, isActive) {
        chRgb[i] = [Math.round(r * 127), Math.round(g * 127), Math.round(b * 127)]
        chActive[i] = !!isActive
        mixNow(activeDevice, i, isActive ? mixTitle[i] || '' : '')
    }
    var m = surface.makeCustomValueVariable('mixMeter' + n)
    try { if (ch.mValue.mVUMeter) page.makeValueBinding(m, ch.mValue.mVUMeter) } catch (e) { oops('mixer_channels.meter', e) }
    m.mOnProcessValueChange = function (activeDevice, value) {
        var v = Math.max(0, Math.min(127, Math.round(((value > 0 ? 20 * Math.log(value) / Math.LN10 : -120) + 60) / 60 * 127)))
        if (mixLevels[n] === v) return
        mixLevels[n] = v; mixLevelsNew = true
        mixMeters(activeDevice, new Date().getTime())
    }
})(mc)

// which of the page's channels the UF8 starts at (-1: it is somewhere else)
function uf8At() {
    for (var k = 0; k < MIX_N; k++) {
        var same = !!chTitle[0]
        for (var j = 0; j < 8 && same; j++) if (chTitle[j] && chTitle[MIX0 + k + j] !== chTitle[j]) same = false
        if (same) return k
    }
    return -1
}
// the UF8's eight to a channel of the page: Cubase moves a bank by one or by all of it only, and shows it a moment later
var bankJob = null                               // { at, waits, last, still }
function bankGo(activeDevice, at) {
    bankJob = { at: Math.max(0, at), waits: 0, last: null, still: 0 }
    bridgeMsg(activeDevice, 0x37, [TOKEN_BANK])
}
function bankStep(activeDevice) {
    var j = bankJob
    if (!j) return
    checkChannels(activeDevice, true)
    var here = uf8At(), off = j.at - here
    j.still = here === j.last ? j.still + 1 : 0
    j.last = here
    if ((here >= 0 && off === 0) || ++j.waits > 30 || (here >= 0 && j.still >= 3)) { bankJob = null; return }      // there, or it goes no further
    if (here >= 0) for (var n = 0; n < Math.min(8, Math.abs(off)); n++) pressCommand(activeDevice, off > 0 ? shiftRightVar : shiftLeftVar)
    bridgeMsg(activeDevice, 0x37, [TOKEN_BANK])
}
