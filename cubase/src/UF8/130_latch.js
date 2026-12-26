// ---- LATCH: disable / enable the selected track(s), and keep it selected.
// Cubase moves the selection off a track it disables (and the MixConsole may hide it),
// so afterwards the script puts the selection back: on its strip if the UF8 shows it,
// else by stepping the project selection one track either way until the name matches.
// Enabling an instrument track also opens its instrument window once it has loaded.
// TRIM: the bridge sends the \ key (open / close instrument), so nothing is bound here.
var latchVar = surface.makeCustomValueVariable('latchDisableTrack')
try { page.makeCommandBinding(latchVar, 'Audio', 'Disable/Enable Track') } catch (e) { oops('latch.load', e) }
var TAG_CHANNEL_ON = 4119            // the channel's "On" parameter: enabled
var SEEK = [-1, 1, 1, -1]            // look one track up, then one down, then go back
var latch = null
function latchLog(t) { try { console.log('UF8 LATCH: ' + t) } catch (e) { } }
function channelOn(am) {
    try { return da.getParameterProcessValue(am, da.getBaseObjectID(am), TAG_CHANNEL_ON) > 0.5 } catch (e) { return null }
}
// TRIM: open / close the selected track's instrument window (Cubase's own value, so it needs
// no keystroke and no macOS Accessibility permission)
onKey[keyIds['Trim']] = function (activeDevice) { instVar.setProcessValue(activeDevice, instIsOpen ? 0 : 1) }
onKey[keyIds['Latch']] = function (activeDevice) {
    var am = gMapping
    latch = { title: selName, step: 0, seek: 0, waits: 0, wasOn: am && ensureDirectAccess() ? channelOn(am) : null,
              hadInst: false, done: false }
    if (am && da) try { latch.hadInst = !!PluginRoles.instrument(da, am) } catch (e) { oops('latch.onKeykeyIdsLatch', e) }
    latchLog((latch.wasOn === false ? 'enabling ' : latch.wasOn ? 'disabling ' : 'toggling ') + latch.title)
    pressCommand(activeDevice, latchVar)
    bridgeMsg(activeDevice, 0x37, [TOKEN_LATCH])
}
// keys you changed (Keys page): their own job stays as 'builtin'
if (userKey('Trim')) bindUserKey('Trim', onKey[keyIds['Trim']])
if (userKey('Latch')) bindUserKey('Latch', onKey[keyIds['Latch']])
function latchCallback(activeDevice) {
    var L = latch
    if (!L) return
    var again = function () { bridgeMsg(activeDevice, 0x37, [TOKEN_LATCH]) }
    if (!L.done) {                                            // 1: the selection back on the track
        if (selName === L.title) L.done = true
        else {
            for (var i = 0; i < 8; i++) if (chTitle[i] === L.title) {
                latchLog('reselecting strip ' + (i + 1)); selectStrip(activeDevice, i); L.done = true; break
            }
            if (!L.done && L.seek < SEEK.length) {
                pressCommand(activeDevice, SEEK[L.seek++] < 0 ? prevTrackVar : nextTrackVar)
                return again()
            }
            if (!L.done) { latchLog('could not find ' + L.title + ' again'); latch = null; return }
        }
        return again()
    }
    // 2: just enabled with an instrument: open its window once the plug-in is there (up to ~2 s)
    var am = gMapping
    if (!am || !da || L.wasOn !== false) { latch = null; return }
    var inst = null
    try { inst = PluginRoles.instrument(da, am) } catch (e) { oops('latch.again', e) }
    if (inst && channelOn(am) !== false) {
        latch = null
        if (!instIsOpen) {
            latchLog('opening ' + inst.name)
            instQuietUntil = nowMs() + 900
            pressCommand(activeDevice, editInstVar)
        }
        return
    }
    if (++L.waits < 12) return again()
    latch = null
}


