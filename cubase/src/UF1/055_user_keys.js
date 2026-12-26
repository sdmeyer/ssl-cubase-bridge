
// ---- Your key commands (the app's Keys page; settings.json "surfaces"). The bridge writes them
// in when it installs this script; as built there are none. Per key you changed, a plain and a
// SHIFT press: ['cmd', category, name] (a Cubase command), ['keys'] (your shortcut: the bridge
// sends it and the press never gets here) or ['builtin'] (what the key does without you).
// USER_JOG: your jog wheel modes, { MODE: [ccw category, name, cw category, name] }.
var USER_KEYS = {}   // @@USER_KEYS@@
var USER_JOG = {}   // @@USER_JOG@@
function userKey(name) { return USER_KEYS[name] || null }
// a key you changed, bound where its own job is set up, in its place.
// builtin(activeDevice): its own job, for a 'builtin' press; when(): false = not now (the
// key's other job runs, e.g. the NAV cross when unlit); after(activeDevice, c): after a press
function bindUserKey(name, builtin, when, after) {
    var u = USER_KEYS[name], vars = {}
    ;['plain', 'shift'].forEach(function (st) {
        var c = u[st]
        if (c && c[0] === 'cmd') {
            vars[st] = surface.makeCustomValueVariable('user' + (st === 'shift' ? 'Shift' : '') + name)
            try { page.makeCommandBinding(vars[st], c[1], c[2]) } catch (e) { oops('user_keys.bindUserKey', e) }
        }
    })
    var other = onPress[name]
    onPress[name] = function (activeDevice) {
        if (when && !when()) { if (other) other(activeDevice); return }
        var st = shiftHeld ? 'shift' : 'plain', c = u[st]
        if (vars[st]) { vars[st].setProcessValue(activeDevice, 1); vars[st].setProcessValue(activeDevice, 0) }
        else if (c && c[0] === 'builtin' && builtin) builtin(activeDevice)
        if (after) after(activeDevice, c)
    }
}

// ---- USER 1-3's four keys each (the app's DAW Control > Key Mapping): the Cubase commands on
// them, written in when the bridge installs this script ({"1.key" (USER 1) or "set.1.key":
// {plain: [category, name], shift: [...]}}). Keys with none stay free for the Mapping Assistant.
var USER_BANKS = {}   // @@USER_BANKS@@
function bindUserBanks() {               // once the user keys and the page are made (060)
    for (var bk in USER_BANKS) {
        (function (bk) {
            var p = bk.split('.')                    // "1.key" (USER 1) or "set.1.key" (USER 1-3)
            if (p.length === 2) p.unshift('1')
            if (+p[1] !== 1) return                   // banks 2-5 (before v0.27): gone
            var btn = userKeys[(+p[0] - 1) * 4 + (+p[2])], vars = {}
            if (!btn) return
            for (var st in USER_BANKS[bk]) {
                vars[st] = surface.makeCustomValueVariable('userBank' + p.join('_') + st)
                try { page.makeCommandBinding(vars[st], USER_BANKS[bk][st][0], USER_BANKS[bk][st][1]) } catch (e) { oops('user_keys.bindUserBanks', e) }
            }
            btn.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
                if (value < 0.5) return
                var v = (shiftHeld && vars.shift) || vars.plain || vars.shift
                if (v) { v.setProcessValue(activeDevice, 1); v.setProcessValue(activeDevice, 0) }
            }
        })(bk)
    }
}
