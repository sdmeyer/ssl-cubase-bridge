// ------------------------------------------------------------ output + resync

var cache = {}, cacheKeys = []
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
    midiOutput.sendMidi(activeDevice, msg)
}
function sysex(cmd, data) {
    var m = [0xF0, 0x7D, 0x55, DEV, cmd]
    for (var i = 0; i < data.length; i++) m.push(data[i] & 0x7F)
    m.push(0xF7)
    return m
}
function ownSpill(activeDevice) { midiOutput.sendMidi(activeDevice, sysex(0x10, [])) }      // the Spill key: the UF8's script does it
function ascii(text, max) {
    var out = [], s = text ? String(text) : ''
    for (var i = 0; i < s.length && out.length < max; i++) {
        var c = s.charCodeAt(i)
        out.push(c >= 32 && c < 127 ? c : 63)
    }
    return out
}
midiInput.mOnSysex = function (activeDevice, message) {
    if (message.length >= 6 && message[1] === 0x7D && message[2] === 0x55 &&
        message[3] === DEV && message[4] === 0x7F) {
        midiOutput.sendMidi(activeDevice, sysex(0x7E, ascii(SCRIPT_ID, 16)))   // which build this is
        for (var i = 0; i < cacheKeys.length; i++) if (cache[cacheKeys[i]]) midiOutput.sendMidi(activeDevice, cache[cacheKeys[i]])
        midiOutput.sendMidi(activeDevice, sysex(0x0E, [synthOn ? 1 : 0]))
    } else if (message.length >= 6 && message[3] === DEV && (message[4] === 0x41 || message[4] === 0x43 || message[4] === 0x44)) {
        // plug-in maps from the bridge (maps.json): the EQ graph's custom maps
        if (PluginRoles.learnedMessage(message[4], message.slice(5, message.length - 1))) {
            eqCls = {}
            if (gMapping) eqCheck(activeDevice)
        }
    } else if (message.length >= 6 && message[3] === DEV && message[4] === 0x7D) {   // diagnostics
        for (var oi = 0, or = oopsRows(); oi < or.length; oi++) midiOutput.sendMidi(activeDevice, sysex(0x7D, ascii(or[oi], 90)))
    } else if (message.length >= 8 && message[3] === DEV && message[4] === 0x10) {
        synthTurn(activeDevice, message[5], message[6] - 64)     // V-Pot turned while a synth is on them
    } else if (message.length >= 7 && message[3] === DEV && message[4] === 0x15) {
        eqMode = message[5] === 1                    // MODE picked on the UF1 (the bridge owns the menu;
                                                     // 2-4 = USER 1-3: the bridge draws those keys and V-Pots itself)
        // the bridge drew other things on these keys meanwhile: send the EQ keys again, fresh
        for (var sk = 0; sk < 4; sk++) { forget('skl' + sk); forget('lampSoft ' + (sk + 1)) }
        forget('lamp5-8')
        if (eqMode && gMapping) eqCheck(activeDevice)
        else paintSoftKeys(activeDevice)
    } else if (message.length >= 7 && message[3] === DEV && message[4] === 0x16) {   // SHIFT + SOLO / CUT (services/solo_mute.py)
        soloMute(activeDevice, message[5], soloVar)
    } else if (message.length >= 7 && message[3] === DEV && message[4] === 0x19) {
        potWidth = message[5] === 1                  // the selected track's UF8 strip: width mode
        if (widthActive()) paintWidth(activeDevice)
    } else if (message.length >= 7 && message[3] === DEV && message[4] === 0x18) {
        widthTurn(activeDevice, message[5] - 64)     // the pot, while it sets the width
    } else if (message.length >= 8 && message[3] === DEV && message[4] === 0x14) {
        flipOn = message[5] === 1                    // the UF8's FLIP, relayed by the bridge
        flipIdx = message[6] <= SENDS ? message[6] : 0
        if (!masterMode) showStrip()
        widthRoute(activeDevice)
    } else if (message.length >= 6 && message[3] === DEV && message[4] === 0x12) {
        // the bridge's poll (~7 a second): re-read the EQ, send only if it moved.
        // Cubase didn't report knob moves on the EQ to this script.
        if (++panPolls % 7 === 0) { selPanCheck(); widthRoute(activeDevice); selTypeCheck(activeDevice) }   // panner type / mouse moves
        pointPoll(activeDevice)
        if (customTarget) customSeek(activeDevice)       // the assigned MASTER channel: find it, follow it
        if (eqKeysStale()) eqCheck(activeDevice)         // an EQ bypassed / deactivated with the mouse
        else if (eqSrc && gMapping) eqSend(activeDevice)
        else if (eqPending && gMapping) eqCheck(activeDevice)
    }
}

