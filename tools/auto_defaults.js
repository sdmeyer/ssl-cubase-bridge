// What the controllers do with a plug-in you haven't mapped, from the Cubase scripts' own
// engine. Joined after plugin_roles.js and the UC1's SSL maps by
// bridge/services/plugin_auto.engine_source(); run by Node at build time (tools/run_engine.js)
// and by the app's page for scans made since (bridge/ui/web/autofill.js).
// ins = {cid, name, params: [[tag, title, display, unit, switch], ...]}
var AutoDefaults = {
    // LAYER 2 fader pages: {qc, profile, names, pages: [[{tag, title, label} | null x 8] x 5]}
    synth: function (ins) {
        var params = ins.params.map(function (p) {
            return { tag: p[0], title: p[1], disp: (function (d) { return function () { return d } })(p[2]) }
        })
        var r = PluginRoles.synthPages(ins.name, ins.cid, params)
        return {
            qc: !!r.qc, profile: r.profile || null,
            names: PluginRoles.SYNTH_PAGES.map(function (pg) { return pg[0] }),
            pages: (r.pages || []).map(function (pots) {
                return pots.map(function (p) { return p ? { tag: p.param.tag, title: p.param.title, label: p.label } : null })
            })
        }
    },
    // the UC1 (exact SSL map, else PluginRoles.classify) and the UF1 EQ graph:
    // {uc1: {kind, exact, knobs: {k: tag}, keys: {b: tag}}, eq: {on, bands} | null}
    insert: function (ins) {
        var disp = {}
        // with each control's shown value, as the UC1 has it live (which bands are switched on ...)
        var params = ins.params.map(function (p) {
            disp[p[0]] = (p[2] + (p[3] ? ' ' + p[3] : '')).trim()
            return { tag: p[0], title: p[1], disp: (function (d) { return function () { return d } })(p[2]) }
        })
        var uc1 = null, eq = null
        try {
            var c = exactMap(ins.name, params)
            if (c) uc1 = { kind: c.kind, exact: true, knobs: c.knob, keys: c.key }
            else {
                var r = PluginRoles.classify(ins.name, params), knobs = {}
                if (r.knob) for (var k in r.knob) knobs[k] = r.knob[k].tag
                uc1 = { kind: r.kind, exact: false, knobs: knobs, keys: {} }
            }
        } catch (e) { uc1 = { kind: 'other', exact: false, knobs: {}, keys: {}, error: String(e) } }
        try {
            var m = PluginRoles.eqModel(ins.name, params, function (p) { return disp[p.tag] || '' })
            if (m) eq = { on: m.on, bands: m.bands }
        } catch (e) { eq = null }
        return { uc1: uc1, eq: eq }
    }
}
