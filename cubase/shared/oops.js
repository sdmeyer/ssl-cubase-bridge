// ==== BEGIN oops (shared; edit cubase/shared/oops.js, then run tools/build_scripts.py)
// Errors this script catches and carries on from (an older Cubase without a feature, an object
// that just went away), counted by where they happened. The bridge asks for them (7D) when
// someone copies diagnostics. Only the place and the error's type are kept, never its text.
var oopsCounts = {}, oopsKinds = 0

function oops(where, e) {
    var type = 'Error'
    try { if (e && e.name) type = String(e.name).replace(/[^A-Za-z]/g, '').substring(0, 20) || type } catch (x) { type = 'Error' }
    var k = where + '~' + type
    if (oopsCounts[k] === undefined) {
        if (oopsKinds >= 100) return
        oopsKinds++
        oopsCounts[k] = 0
    }
    if (oopsCounts[k] < 999999) oopsCounts[k]++
}

// "where~type~times" for the most frequent, one message each
function oopsRows() {
    var ks = []
    for (var k in oopsCounts) ks.push(k)
    ks.sort(function (a, b) { return oopsCounts[b] - oopsCounts[a] })
    var out = []
    for (var i = 0; i < ks.length && i < 40; i++) out.push(ks[i] + '~' + oopsCounts[ks[i]])
    return out
}
// ==== END oops
