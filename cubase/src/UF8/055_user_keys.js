
// ---- Your key commands (the app's Keys page; settings.json "surfaces"). The bridge writes them
// in when it installs this script; as built there are none. Per key you changed, a plain and a
// SHIFT press: ['cmd', category, name] (a Cubase command), ['keys'] (your shortcut: the bridge
// sends it and the press never gets here) or ['builtin'] (what the key does without you).
var USER_KEYS = {}   // @@USER_KEYS@@
function userKey(name) { return USER_KEYS[name] || null }
// a key you changed, bound where its own job is set up, in its place.
// builtin(activeDevice): its own job, for a 'builtin' press; when(): false = not now (the
// key's other job runs, e.g. the zoom pad when unlit); after(activeDevice, c): after a press
function bindUserKey(name, builtin, when, after) {
    var u = USER_KEYS[name], id = keyIds[name], vars = {}
    ;['plain', 'shift'].forEach(function (st) {
        var c = u[st]
        if (c && c[0] === 'cmd') {
            vars[st] = surface.makeCustomValueVariable('user' + (st === 'shift' ? 'Shift' : '') + id)
            try { page.makeCommandBinding(vars[st], c[1], c[2]) } catch (e) { oops('user_keys.bindUserKey', e) }
        }
    })
    var other = onKey[id]
    onKey[id] = function (activeDevice) {
        if (when && !when()) { if (other) other(activeDevice); return }
        var st = shiftHeld ? 'shift' : 'plain', c = u[st]
        if (vars[st]) { vars[st].setProcessValue(activeDevice, 1); vars[st].setProcessValue(activeDevice, 0) }
        else if (c && c[0] === 'builtin' && builtin) builtin(activeDevice)
        if (after) after(activeDevice, c)
    }
}
// a toggle in Cubase (play, record) pressed from a key you changed: its own job as 'builtin'
function userToggle(name, value) {
    var v = surface.makeCustomValueVariable('userToggle' + name)
    page.makeValueBinding(v, value).setTypeToggle()
    return function (activeDevice) { v.setProcessValue(activeDevice, 1); v.setProcessValue(activeDevice, 0) }
}

// ---- DAW Control: the top soft keys' banks (SOFT 1-5; the app's DAW Control > Soft keys).
// The bridge says which bank is on (19); the Cubase commands on them are written in here when
// the bridge installs this script: {"bank.key": {plain: [category, name], shift: [...]}}.
// Labels, colours and keyboard shortcuts stay in the bridge.
var USER_BANKS = {}   // @@USER_BANKS@@
var softBank = 0, softBankKind = 0      // 0 = the keys' own job; kind 1 = channel strip
var bankVars = {}
function bindBanks() {                  // once the page is made (060)
    for (var bk in USER_BANKS) {
        bankVars[bk] = {}
        for (var bst in USER_BANKS[bk]) {
            var bc = USER_BANKS[bk][bst]
            var bv = surface.makeCustomValueVariable('bank' + bk.replace('.', '_') + bst)
            try { page.makeCommandBinding(bv, bc[0], bc[1]) } catch (e) { oops('user_keys.bindBanks', e) }
            bankVars[bk][bst] = bv
        }
    }
}
function bankKeysOn() { return !layer2 && softBank > 0 && softBankKind === 0 && !(fxView && fxView.pages) }
function bankPress(activeDevice, i) {
    var e = bankVars[softBank + '.' + i]
    if (!e) return
    var v = (shiftHeld && e.shift) || e.plain || e.shift
    if (v) { v.setProcessValue(activeDevice, 1); v.setProcessValue(activeDevice, 0) }
}
