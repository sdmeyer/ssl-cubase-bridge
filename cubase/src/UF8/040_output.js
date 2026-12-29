// ------------------------------------------------------------ output + resync
// Everything we send is remembered, so a restarted bridge can be repainted.

var cache = {}
var cacheKeys = []
var fxView = null                   // effect on the V-Pots, or null
var PROTECTED = /^(name|low|ring)\d$/   // strip text the effects view paints over
var qcView = false                  // LAYER 2: Quick Control names on the top line
function hidden(key) { return (fxView && PROTECTED.test(key)) || (qcView && /^name\d$/.test(key)) }

function remember(key, msg) {
    if (!(key in cache)) cacheKeys.push(key)
    cache[key] = msg
}
function forget(key) {                  // the next send of it goes out even if it reads the same
    if (!(key in cache)) return
    delete cache[key]
    var at = cacheKeys.indexOf(key)
    if (at >= 0) cacheKeys.splice(at, 1)
}

function send(activeDevice, key, msg) {
    var s = msg.join(',')
    if (cache[key] && cache[key].join(',') === s) return
    remember(key, msg)
    if (hidden(key)) return                         // shown again when that view closes
    midiOutput.sendMidi(activeDevice, msg)
}

function sysex(cmd, strip, data) {
    var m = [0xF0, 0x7D, 0x55, DEV, cmd, strip & 0x7F]
    for (var i = 0; i < data.length; i++) m.push(data[i] & 0x7F)
    m.push(0xF7)
    return m
}

function ascii(text, max) {
    var out = [], s = text ? String(text) : ''
    for (var i = 0; i < s.length && out.length < max; i++) {
        var c = s.charCodeAt(i)
        out.push(c >= 32 && c < 127 ? c : 63)
    }
    return out
}

midiInput.mOnSysex = function (activeDevice, message) {
    if (message.length < 6 || message[1] !== 0x7D || message[2] !== 0x55 || message[3] !== DEV) return
    var cmd = message[4]
    if (cmd === 0x7F) {                           // bridge (re)started: repaint everything
        midiOutput.sendMidi(activeDevice, sysex(0x7E, 0, ascii(SCRIPT_ID, 16)))   // which build this is
        for (var i = 0; i < cacheKeys.length; i++)
            if (!hidden(cacheKeys[i]) && cache[cacheKeys[i]] && !/^m[a-z]\w*_?\d/.test(cacheKeys[i]))      // (the Mixer page's: asked for when it is open)
                midiOutput.sendMidi(activeDevice, cache[cacheKeys[i]])
        midiOutput.sendMidi(activeDevice, sysex(0x30, 0, [fxView ? 1 : 0]))
        midiOutput.sendMidi(activeDevice, sysex(0x32, 0, [encMode]))
        midiOutput.sendMidi(activeDevice, sysex(0x45, 0, [learnOn ? 1 : 0]))
        midiOutput.sendMidi(activeDevice, sysex(0x46, 0, []))      // send me the learned maps
        uniformSent = -1
        imaps = {}                                    // the maps may have changed meanwhile
        updateColours(activeDevice)
        if (fxView) paintFx(activeDevice)
        if (qcView) paintQcNames(activeDevice)
    } else if (cmd === 0x7D) {                    // diagnostics: the errors caught so far
        for (var oi = 0, or = oopsRows(); oi < or.length; oi++) midiOutput.sendMidi(activeDevice, sysex(0x7D, 0, ascii(or[oi], 90)))
    } else if (cmd === 0x15 && message.length >= 8) {   // CHANNEL encoder, Track mode: step the strips
        if (encMode === 0) {
            var steps = message[6] - 64
            // SHIFT (UF1): the project window's track list instead, disabled / hidden tracks too
            if (shiftHeld) pressCommand(activeDevice, steps > 0 ? nextTrackVar : prevTrackVar)
            else stepChannel(activeDevice, steps > 0 ? 1 : -1)
        }
    } else if (cmd === 0x19 && message.length >= 9) {   // DAW Control: the top soft keys' bank
        softBank = message[6]
        softBankKind = message[7]
        if (softBank && softBankKind === 1 && !layer2) csOpen(activeDevice)
        else csClose(activeDevice)
    } else if (cmd === 0x1B && message.length >= 8) {   // PAGE ◀ ▶ while the channel strip is across the strips
        if (csView) csStepPage(activeDevice, message[6] - 64)
    } else if (cmd === 0x18 && message.length >= 9) {   // LAYER 2 + FLIP: a fader moved
        fxFader(activeDevice, message[5], (message[6] | (message[7] << 7)) / 16383)
    } else if (cmd === 0x10 && message.length >= 8) {   // V-Pot turn while effects are on the V-Pots
        if (fxView) fxTurn(activeDevice, message[5], message[6] - 64)
        else if (csView && message[5] < 8) csTurn(activeDevice, message[5], message[6] - 64)
        else if (message[5] < 8 && combinedHere(message[5])) panTurn(activeDevice, message[5], message[6] - 64)
    } else if (cmd === 0x37 && message.length >= 8) {   // the bridge's call-back: the next step
        if (message[6] >= TOKEN_PROJSEL_1 && message[6] <= TOKEN_PROJSEL_3) projSelCallback(activeDevice, message[6])
        else if (message[6] === TOKEN_STEP) stepCallback(activeDevice)
        else if (message[6] === TOKEN_LATCH) latchCallback(activeDevice)
        else if (message[6] === TOKEN_SPILL) spillCallback(activeDevice)
        else if (message[6] === TOKEN_BANK) bankStep(activeDevice)
        else if (message[6] === TOKEN_FOCUS) focusCallback(activeDevice)
    } else if (cmd === 0x14) {                          // the bridge's poll (~3 a second): bypass changed by mouse?
        if (pluginMode && da && gMapping) paintSlots(activeDevice)
        if (gMapping) panPoll(activeDevice)
        if (gMapping) checkChannels(activeDevice, mixOn || spills.length > 0)
        mixPoll(activeDevice)
        cpStep(activeDevice)
        spillPoll(activeDevice)
    } else if ((cmd === 0x20 || cmd === 0x21) && message.length >= 8) {   // the app's Mixer: a knob to its default, or to a value typed in
        mixKnobTo(activeDevice, message[5], message[6], cmd === 0x21 ? message.slice(7, message.length - 1) : null)
    } else if (cmd === 0x30 && message.length >= 9) {   // a plug-in's settings: copy, paste, undo (196_copy_paste.js)
        cpMessage(activeDevice, message[5], message[6], message[7])
    } else if (cmd === 0x31) {                          // the UF8 to a channel of the Mixer page, or that page's own bank (182_mixer_channels.js)
        if (message[5] >= 126) pressCommand(activeDevice, message[5] === 126 ? mixHomeVar : mixNextVar)
        else if (message[5] >= MIX0) bankGo(activeDevice, message[5] - MIX0)
    } else if (cmd === 0x2F) {                          // spill (197_spill.js)
        spill(activeDevice, message[5])
    } else if ((cmd >= 0x25 && cmd <= 0x27) || cmd === 0x2E) {           // plug-ins into slots (195_plugin_manager.js)
        pmMessage(activeDevice, cmd, message)
    } else if (cmd >= 0x1C && cmd <= 0x1F) {           // the app's Mixer view (190_mixer_feed.js)
        mixMessage(activeDevice, cmd, message)
    } else if (cmd === 0x17 && message.length >= 8) {   // the UF1's pot push: width mode of the selected track
        var ws = selectedStrip()
        if (ws >= 0) setWidthMode(activeDevice, ws, message[6] === 1, true)
    } else if (cmd === 0x16 && message.length >= 8) {   // SHIFT + SOLO / CUT (services/solo_mute.py)
        soloMute(activeDevice, message[6], (strips[message[5]] || {}).soloVar)
    } else if (cmd === 0x13 && message.length >= 8) {   // SHIFT on the UF1, relayed by the bridge
        shiftHeld = message[6] === 1
    } else if (cmd >= 0x28 && cmd <= 0x2D) {             // LAYER 2 instrument maps (see imapMessage)
        imapMessage(activeDevice, cmd, message)
    } else if (cmd === 0x41 || cmd === 0x43 || cmd === 0x44) {   // learned maps from the bridge
        if (PluginRoles.learnedMessage(cmd, message.slice(6, message.length - 1)) && fxView) {
            fxView.pots = mergeLearned(fxView.cid, fxView.autoPots, fxView.off)
            paintFx(activeDevice)
        }
    }
}

