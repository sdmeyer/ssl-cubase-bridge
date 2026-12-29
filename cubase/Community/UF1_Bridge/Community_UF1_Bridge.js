// Community_UF1_Bridge.js  v0.10.24
// Cubase MIDI Remote script for the SSL UF1, through ssl_bridge.py.
// Not affiliated with Solid State Logic or Steinberg.
//
// Channel strip = the selected track (fader, pan pot above it, Solo/Cut,
// name, colour, dB). The four large-display V-Pots = Cutoff, Reso, Env Amt,
// Drive on an instrument track, otherwise Focus Quick Controls.
// Transport keys, the clock and the jog drive Cubase's transport.
// Hold MODE: the mode menu on the soft keys above the screen (1 = EQ; 2-4 =
// USER 1-3, eight V-Pots (two pages of four) and four keys each, for the Mapping Assistant). EQ mode: a key for each EQ insert, named under it, lit while active;
// press = its window, SHIFT + press = bypass.
// The strip's soft key works as the selected track's top soft key on the
// UF8: its instrument; SHIFT + key: Channel Settings. Dim in the track's
// colour, lit while a window is open.
// Keys 1 and 2 above the transport show / hide Cubase's Channel left zone and
// Inspector left zone. SHIFT is passed to the UF8 (Shift + slot key = bypass).
// Both pairs of arrow keys: previous / next marker. NAV cross: zoom; press the
// centre key for track up / down and timeline scroll left / right. MASTER: the fader, name and CUT switch to the main output.
// 360: the fader on the control under the mouse, or last touched; SEL holds it.
// SCRUB: jog-wheel mode (Cursor, Markers, Events, Zoom, Tracks), shown on the
// screen's colour bar; lit when not Cursor.
// Keys that do something here are lit dim white (Play green, Record red,
// Cycle purple); on/off ones light up; keys without a job stay dark.
//
// Install: ~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/Community/UF1_Bridge/
// Built from cubase/src/UF1/ by tools/build_scripts.py: edit the parts there, not this file.
// Wire protocol: bridge/protocol/commands.py (SysEx), bridge/surfaces/uf1.py (plain MIDI)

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
// ==== BEGIN own_commands (shared; edit cubase/shared/own_commands.js, then run tools/build_scripts.py)
// A key's command, bound: something with setProcessValue(activeDevice, 1), whether it is Cubase's
// ([category, name] as in Key Commands) or one of the bridge's own, category 'SSL Bridge':
//   Back and play   the cursor 5 seconds back, and playing from there if it was stopped
//   Spill           the selected VCA, group or effect with only what is connected to it; again: all back (197_spill.js)
function bindCommand(id, category, name) {
    if (category !== 'SSL Bridge') {
        var v = surface.makeCustomValueVariable(id)
        page.makeCommandBinding(v, category, name)
        return v
    }
    if (name === 'Spill') return { setProcessValue: function (activeDevice, x) { if (x > 0.5) ownSpill(activeDevice) } }
    var back = surface.makeCustomValueVariable(id + 'Back'), play = surface.makeCustomValueVariable(id + 'Play')
    page.makeCommandBinding(back, 'Transport', 'Nudge Cursor -5 Seconds')
    page.makeValueBinding(play, page.mHostAccess.mTransport.mValue.mStart)
    return { setProcessValue: function (activeDevice, x) {
        if (x < 0.5) return
        back.setProcessValue(activeDevice, 1); back.setProcessValue(activeDevice, 0)
        play.setProcessValue(activeDevice, 1)
    } }
}
// ==== END own_commands
// ==== BEGIN solo_mute (shared; edit cubase/shared/solo_mute.js, then run tools/build_scripts.py)
// The bridge holds these presses back (services/solo_mute.py) and asks for them step by step (16):
// 0 every solo off, 1 every mute off, 2 this channel soloed
var clearSoloVar = null, clearMuteVar = null
function bindSoloMute() {                       // once the page is made
    clearSoloVar = surface.makeCustomValueVariable('clearSolo')
    clearMuteVar = surface.makeCustomValueVariable('clearMute')
    try { page.makeCommandBinding(clearSoloVar, 'Edit', 'Deactivate All Solo') } catch (e) { oops('solo_mute.solo', e) }
    try { page.makeCommandBinding(clearMuteVar, 'Edit', 'Unmute All') } catch (e) { oops('solo_mute.mute', e) }
}
function soloMute(activeDevice, what, soloVar) {
    var v = what === 1 ? clearMuteVar : clearSoloVar
    if (what === 2) { if (soloVar) soloVar.setProcessValue(activeDevice, 1); return }
    v.setProcessValue(activeDevice, 1)
    v.setProcessValue(activeDevice, 0)
}
// ==== END solo_mute
// ==== BEGIN plugin_roles (shared; edit cubase/shared/plugin_roles.js, then run tools/build_scripts.py)
// Finds what each plug-in parameter means from its name, so any compressor, EQ,
// channel strip, reverb or delay lands on the same knobs without setup.
// Role patterns were built from parameter scans of real plug-ins (UADx, Slate,
// SSL, Plugin Alliance, Pulsar, Valhalla, Relab, Soundtoys and others).

var PluginRoles = (function () {

    // a caught error, counted by the script around this (oops.js); the app's page has no counter
    function quiet(where, e) { if (typeof oops === 'function') oops(where, e) }

    // UC1 knob ids. EQ/strip ("cs") and bus compressor ("bc") sections.
    // Each entry: [knob, patterns...]; a pattern is a RegExp tested on the
    // lower-case parameter title. Earlier patterns and earlier params win.
    var CS = [
        [2, /^(550 |eq )?(hf|high|treble) gain$/, /^high shelf gain$/, /^hf boost$/, /^high boost amount$/, 'B:HF:gain'],
        [3, /^(550 |eq )?(hf|high) freq(uency)?$/, /^high shelf freq(uency)?$/, /^high boost freq(uency)?$/, 'B:HF:freq'],
        [4, /^(550 |eq )?(hmf|high ?mid) (gain|peak)$/, /^hm peak$/, /^mf2 gain$/, /^bell 2 gain$/, /^hf atten$/, /^high atten amount$/, 'B:HMF:gain'],
        [5, /^(550 |eq )?(hmf|high ?mid) freq(uency)?$/, /^hm freq$/, /^mf2 freq(uency)?$/, /^bell 2 freq(uency)?$/, /^hf atten freq$/, /^high atten freq(uency)?$/, 'B:HMF:freq'],
        [6, /^(eq )?(hmf|high ?mid) q$/, /^hf q$/, /^high boost bandwidth$/, 'B:HMF:q'],
        [11, /^(550 |eq )?(lf|low|bass) gain$/, /^low shelf gain$/, /^lf boost$/, /^low boost amount$/, /^lm peak$/, 'B:LF:gain'],
        [10, /^(550 |eq )?(lf|low|bass) freq(uency)?$/, /^low shelf freq(uency)?$/, /^lm freq$/, 'B:LF:freq'],
        [7, /^(550 |eq )?(lmf|low ?mid) (gain|peak)$/, /^mid (dip|peak|gain)$/, /^mf1 gain$/, /^bell 1 gain$/, /^lf atten$/, /^low atten amount$/, 'B:LMF:gain'],
        [8, /^(550 |eq )?(lmf|low ?mid) freq(uency)?$/, /^mid freq(uency)?$/, /^mf1 freq(uency)?$/, /^bell 1 freq(uency)?$/, 'B:LMF:freq'],
        [9, /^(eq )?(lmf|low ?mid) q$/, /^mid (high )?q$/, 'B:LMF:q'],
        [1, /^(high[- ]?pass( filter)?|hpf)( freq(uency)?)?( a)?$/, /^215 hp filter$/, /^low ?cut( freq(uency)?)?$/],
        [0, /^(low[- ]?pass( filter)?|lpf)( freq(uency)?)?( a)?$/, /^215 lp filter$/, /^high ?cut( freq(uency)?)?$/],
        [12, /^input trim$/, /^in(put)? gain$/, /^line gain$/, /^input( level)?$/, /^(in|input) trim$/, /^trim$/],
        [22, /^output( trim| gain| level)?$/, /^out gain$/, /^fader level$/, /^level$/, /^(out|output) trim$/],
        [28, /^(lc |comp(ressor)? |225 )thresh(old)?$/],
        [29, /^(lc |comp(ressor)? |225 )ratio$/],
        [27, /^(lc |comp(ressor)? |225 )release$/],
        [25, /^(ge |gate |235 )thresh(old)?$/],
        [26, /^(ge |gate )range$/, /^235 depth$/],
        [23, /^(ge |gate |235 )release$/]
    ]
    var BC = [
        [18, /^(comp(ressor)? )?thresh(old)?( a| l(eft)?)?$/, /^peak reduct(ion)?$/, /^input$/],
        [19, /^make-?up( gain)?( a| l(eft)?)?$/, /^output( a| l(eft)?)?$/, /^gain$/, /^output (gain|level|trim)$/, /^comp(ressor)? gain$/],
        [16, /^(comp(ressor)? )?attack( a| l(eft)?)?$/],
        [17, /^(comp(ressor)? )?release( a| l(eft)?)?$/],
        [14, /^(comp(ressor)? )?ratio$/, /^comp\/limit$/, { re: /^mode$/, disp: /comp|limit/ }],
        [15, /^(side ?chain|sc|s\/c) ?(hpf|hp|filter|low cut)$/, /^sidechain (hpf|hp|low cut)$/, /^hpf$/, /^detector hp$/],
        [20, /^(dry\/wet )?mix$/, /^dry\/wet( mix)?$/]
    ]
    // a gate or expander on its own (SSL X-Gate, VM Gate Drums): the UC1's gate section
    var GATE = [
        [25, /^(gate |ge |expander )?thresh(old)?$/, /^upper threshold$/],
        [26, /^(gate |ge )?range$/, /^max(imum)? gain reduction$/, /^depth$/],
        [23, /^(gate |ge )?release$/],
        [24, /^(gate |ge )?hold$/],
        [12, /^input trim$/, /^in(put)? gain$/, /^input( level)?$/, /^(in|input) trim$/],
        [22, /^output( trim| gain| level)?$/, /^out gain$/, /^(out|output) trim$/]
    ]
    // anything else: its input, output and polarity, so the UC1 still does something
    var IO = [
        [12, /^input trim$/, /^in(put)? gain$/, /^input( level)?$/, /^(in|input) trim$/, /^line gain$/, /^rec(ord)? level$/, /^drive$/],
        [22, /^output( trim| gain| level)?$/, /^out gain$/, /^(out|output) trim$/, /^repro(duction)? level$/, /^level$/]
    ]
    var POLARITY = /^(polarity|phase( reverse| invert)?|invert phase|phase( flip)?|ø)$/
    var EQ_KNOBS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
    var DYN_KNOBS = { 23: 1, 25: 1, 26: 1, 27: 1, 28: 1, 29: 1 }   // a channel strip's compressor / gate

    // UF8 V-Pot order for EQs and compressors (UC1 knob ids), low to high /
    // the order you'd set a compressor; gaps filled with the plug-in's next controls
    var EQ_POTS = [11, 10, 7, 8, 4, 5, 2, 3, 1, 0, 9, 6]
    var COMP_POTS = [18, 14, 16, 17, 19, 20, 15]

    // UF8 V-Pots for effects (UF8 only; the UC1 leaves effects alone)
    var REVERB = [
        ['Mix', /^(dry[:\/ ]?wet|mix|wet)$/, /^(?!input ).*mix$/, /dry[:\/]wet/, /^reverblevel$/],
        ['PreDelay', /pre-?delay/],
        ['Decay', /^(reverb ?)?(decay|time)$/, /^(reverb|rev) time$/, /^decay time$/, /^mid$/, /decay$/],
        ['Size', /^(reverb ?)?size$/, /size/],
        ['HPF', /^(low ?cut|hpf|hp)( freq(uency)?)?$/, /low ?cut/, /^hpf/],
        ['LPF', /^(high ?cut|lpf|lp)( freq(uency)?)?$/, /high ?cut/, /^lpf/, /^treble/],
        ['Mod', /mod(ulation)? ?depth/, /^depth$/, /diffusion/, /chorus/],
        ['Width', /width/, /^(output|out)( gain| level)?$/]
    ]
    var DELAY = [
        ['Mix', /^(dry[:\/ ]?wet|mix|wet)$/, /mix( left)?$/],
        ['Time', /^delay ?l(eft)?[ _]?(time|ms)$/, /delayl_ms/, /tap 1 time/, /^(delay )?time( l(eft)?)?$/, /repeat rate unsynced/, /time/],
        ['Feedback', /^feedback( l(eft)?)?$/, /feedback/],
        ['HPF', /^(low ?cut|hpf|hp)( freq(uency)?)?$/, /low ?cut/, /hp isolator/, /^hpf/],
        ['LPF', /^(high ?cut|lpf|lp)( freq(uency)?)?$/, /high ?cut/, /lp isolator/, /^lpf/],
        ['Mod', /^mod(ulation)?( depth)?$/, /moddepth/, /^wow/, /flutter/],
        ['Width', /width/, /spread/],
        ['Out Gain', /^output( gain| level| volume)?$/, /^drive/, /level$/]
    ]
    // LAYER 2: an instrument's main sound controls. Names vary a lot between
    // synths, so these are broad; anything unmatched is filled with the
    // instrument's first controls.
    var SYNTH = [
        ['Cutoff', /cut ?off/, /^(vcf|filter|flt|fil)\s*\d?\s*[:\-]?\s*freq(uency)?$/, /filter.*freq/],
        ['Reso', /reso(nance)?/, /emphasis/, /^(vcf|filter|flt|fil)\s*\d?\s*[:\-]?\s*q$/],
        ['Env Amt', /(filter|vcf|flt|fil).*(env|eg).*(amt|amount|depth|mod)/, /(env|eg) ?\d? ?(amt|amount|depth)/, /env.*cut ?off/],
        ['Attack', /(amp|vca|aeg|env ?1|env a|volume).*(attack|atk)/, /attack|atk/],
        ['Decay', /(amp|vca|aeg|env ?1|env a|volume).*(decay|dec)$/, /decay|^dec$/],
        ['Sustain', /(amp|vca|aeg|env ?1|env a|volume).*(sustain|sus)$/, /sustain|^sus$/],
        ['Release', /(amp|vca|aeg|env ?1|env a|volume).*(release|rel)$/, /release|^rel$/],
        ['Volume', /^(master |main |output |patch )?(volume|vol|level|gain)$/, /^(master|main|output)/]
    ]

    var NOISE = /^(midi cc|reserved|power$|meter|groupsense|legacy )|bypass|solo|\bmute\b|^enable$/

    function low(s) { return String(s || '').toLowerCase() }

    // ---- standard names for common controls, shown on the scribble strips,
    // the UC1 readout and the UF1. At most 8 characters (a UF8 scribble strip).
    // A name nothing here recognises is shown as the plug-in has it.
    var SLOT_LABELS = {
        0: 'LPF', 1: 'HPF', 2: 'HF Gain', 3: 'HF Freq', 4: 'HMF Gain', 5: 'HMF Freq', 6: 'HMF Q',
        7: 'LMF Gain', 8: 'LMF Freq', 9: 'LMF Q', 10: 'LF Freq', 11: 'LF Gain',
        12: 'In Gain', 22: 'Out Gain', 14: 'Ratio', 15: 'SC HPF', 16: 'Attack', 17: 'Release',
        18: 'Thresh', 19: 'Makeup', 20: 'Mix', 23: 'Gate Rel', 24: 'Hold', 25: 'Gate Thr',
        26: 'Range', 27: 'Release', 28: 'Thresh', 29: 'Ratio'
    }
    // EQ bands named in the parameter: "High Shelf Gain", "EQ Low Mid Frequency", "Low Freq"
    var BAND = [[/\b(hmf|hm|high[ -]?mid|mid[ -]?high|upper mid|presence)\b/, 'HMF'],
                [/\b(lmf|lm|low[ -]?mid|mid[ -]?low|lower mid)\b/, 'LMF'],
                [/\b(hf|high|hi|treble|top|air)\b/, 'HF'],
                [/\b(lf|low|lo|bass|bottom)\b/, 'LF'],
                [/\b(mf|mid|mids)\b/, 'MF']]
    var EQPART = [[/\b(gain|level|amount|amt)\b/, 'Gain'], [/\b(freq|frequency|fq|hz)\b/, 'Freq'],
                [/\b(q|bw|bandwidth)\b/, 'Q']]
    // [pattern, label]; first match wins
    var NAMES = [
        [/^(master |group ?)?bypass$/, 'Bypass'],
        [/(side ?chain|^sc\b|s\/c|detector|key).*(high ?cut|lpf|low ?pass)/, 'SC LPF'],
        [/(side ?chain|^sc\b|s\/c|detector|key).*(hp|hpf|high ?pass|filter|low ?cut)/, 'SC HPF'],
        [/(gate|^ge|expander|^235)\b.*thresh/, 'Gate Thr'], [/(gate|^ge)\b.*range|^235 depth/, 'Range'],
        [/(gate|^ge)\b.*release/, 'Gate Rel'], [/(gate|^ge)\b.*attack/, 'Gate Att'], [/\bhold\b/, 'Hold'],
        [/peak ?reduc/, 'Pk Reduc'], [/thresh/, 'Thresh'], [/make-?up/, 'Makeup'],
        [/comp ?\/ ?limit/, 'Comp/Lim'], [/\bratio\b/, 'Ratio'], [/\bknee\b/, 'Knee'], [/look-?ahead/, 'Lookahd'],
        [/\battack\b|\batk\b/, 'Attack'], [/\brelease\b|\brel\b/, 'Release'],
        [/^((dry ?[\/:]? ?wet|wet ?[\/:]? ?dry|mix|blend|parallel)( mix| [a-z])?|wet|dry\/wet mix|output mix)$/, 'Mix'],
        [/high[- ]?pass|^hpf|low ?cut|^215 hp|hp isolator/, 'HPF'], [/low[- ]?pass|^lpf|high ?cut|^215 lp|lp isolator/, 'LPF'],
        [/^(stereo )?width( nf| in)?$|stereo ?width|^(stereo )?spread$|stereo ?image|imager/, 'Width'],
        [/saturat|harmonic|warmth|\bheat\b/, 'Saturate'], [/^drive\b|\bdrive$/, 'Drive'],
        [/pre-?delay/, 'PreDelay'],
        [/^(reverb ?|chamber )?decay( time)?$|^reverb ?time$|^rt ?60$/, 'Decay'],
        [/^(reverb |room )?size$/, 'Size'], [/^diffusion$/, 'Diffuse'], [/^damp(ing)?$/, 'Damping'],
        [/^early ?[:\/]? ?late$|reverbearlylate/, 'Er/Late'],
        [/feedback/, 'Feedback'],
        [/(delay|tap 1|repeat).*(time|ms|rate)|^time( l(eft)?)?$|^delayl_ms$|^delay ?l(eft)?$/, 'Time'],
        [/\bsync\b/, 'Sync'], [/ping ?pong/, 'PingPong'],
        [/mod(ulation)? ?rate|^rate$|lfo ?\d? ?rate|\bspeed\b/, 'Rate'], [/mod(ulation)? ?depth|^depth$|\bintensity\b/, 'Depth'],
        [/^(input|in gain|line|mic)( gain| trim| level)?( [a-z])?$/, 'In Gain'],
        [/^(output|out gain|out level)( gain| trim| level| volume)?( [a-z])?$/, 'Out Gain'],
        [/^(master |main |patch )?(volume|vol)$/, 'Volume'], [/^pan$|panning/, 'Pan'],
        [/de-?ess/, 'DeEss'], [/\bceiling\b/, 'Ceiling']
    ]
    var SYNTH_NAMES = [
        [/cut ?off|vcf ?\d?:? ?freq|filter.*freq/, 'Cutoff'], [/reso|emphasis|filter.*\bq$|vcf ?\d?:? ?q$/, 'Reso'],
        [/(filter|vcf|flt|fil).*(env|eg).*(amt|amount|depth|mod)|(env|eg) ?\d? ?(amt|amount|depth)|freqmoddepth/, 'Env Amt'],
        [/(filter|vcf|flt|fil|env ?2|feg|env b).*(attack|atk)/, 'F Attack'], [/(filter|vcf|flt|fil|env ?2|feg|env b).*(decay|dec)$/, 'F Decay'],
        [/(filter|vcf|flt|fil|env ?2|feg|env b).*(sustain|sus)$/, 'F Sust'], [/(filter|vcf|flt|fil|env ?2|feg|env b).*(release|rel)$/, 'F Rel'],
        [/attack|atk/, 'Attack'], [/decay|dec$/, 'Decay'], [/sustain|sus$/, 'Sustain'], [/release|rel$/, 'Release'],
        [/glide|portamento|porta\b/, 'Glide'], [/lfo ?\d? ?(rate|speed|freq)/, 'LFO Rate'],
        [/lfo ?\d? ?(amt|amount|depth)/, 'LFO Amt'], [/detune/, 'Detune'], [/unison/, 'Unison'],
        [/(master|main|patch|output).*vol|^vol(ume)?$|^level$/, 'Volume']
    ]

    var KEEP = /bypass|on\/off|\bmode\b|\btype\b|power|\bactive\b|\benable|\bauto\b|free\/sync|x3|\/3|^band \d|decay filter|(gate|comp).*(high|low) ?pass|resonant|crossover|width freq|\bin$|\bopt$/

    // Pultec-style program EQs, named as on the front panel
    var PULTEC = [[/^(low|lf) boost( amount| gain)?$/, 'LF Boost'], [/^(low|lf) atten(uation)?( amount)?$/, 'LF Atten'],
                  [/^(high|hf) boost( amount| gain)?$/, 'HF Boost'], [/^(high|hf) atten(uation)?( amount)?$/, 'HF Atten'],
                  [/^(high|hf) atten(uation)? (freq|frequency|sel)/, 'Atten Sel'],
                  [/^(high|hf) boost (freq|frequency)$/, 'HF Freq'], [/^(high|hf) boost (bandwidth|bw|q)$/, 'HF Q']]

    // ctx: { knob: UC1 knob id the parameter is mapped to, synth: true }
    function label(title, ctx) {
        ctx = ctx || {}
        var t = low(title).replace(/^\s+|\s+$/g, '').replace(/^(550|225|235|215) /, '')
        var i
        for (i = 0; i < PULTEC.length; i++) if (PULTEC[i][0].test(t)) return PULTEC[i][1]
        // EQ band named in the parameter itself ("High Shelf Gain", "HF Q")
        if (!/boost|atten|dip|peak|\bcut\b|bypass|on\/off/.test(t)) {
            var band = null, part = null
            for (i = 0; i < BAND.length && !band; i++) if (BAND[i][0].test(t)) band = BAND[i][1]
            for (i = 0; i < EQPART.length && !part; i++) if (EQPART[i][0].test(t)) part = EQPART[i][1]
            if (band && part && !/pass|thresh|release|attack|ratio|decay|^band \d/.test(t)) return band + ' ' + part
            // ... or placed by the role engine without a band word (Bell 1 -> LMF, Band 4 -> HF)
            if (ctx.knob >= 2 && ctx.knob <= 11) return SLOT_LABELS[ctx.knob]
        }
        // switches, modes and per-band multiband controls keep their own names
        if (KEEP.test(t) && !/^(master |group ?)?bypass$|^(tempo |delay )?sync$/.test(t)) return String(title)
        if (ctx.synth) for (i = 0; i < SYNTH_NAMES.length; i++) if (SYNTH_NAMES[i][0].test(t)) return SYNTH_NAMES[i][1]
        for (i = 0; i < NAMES.length; i++) if (NAMES[i][0].test(t))
            return ctx.knob === 15 && NAMES[i][1] === 'HPF' ? 'SC HPF' : NAMES[i][1]   // a compressor's filter is its sidechain's
        if (/^gain( [a-z])?$/.test(t)) return ctx.knob === 19 ? 'Makeup' : 'Gain'
        return String(title)
    }

    var PART = { gain: 'gain', freq: 'freq(uency)?', q: '(q|width|bandwidth)' }

    // 'B:<band>:<part>' patterns: numbered-band EQs (Pulsar, X-DynEQ ...). The
    // first two bands go to LF / LMF and the top two to HMF / HF.
    function matches(p, param, ctx, tidied) {
        var t = tidied ? param.ln : param.lt
        if (!t || (tidied && t === param.lt)) return false
        if (typeof p === 'string') {
            var a = p.split(':'), b = ctx.bands[a[1]]
            if (!b) return false
            return new RegExp('^band ' + b + ' (a )?' + PART[a[2]] + '( a)?$').test(t)
        }
        if (p instanceof RegExp) return p.test(t)
        return !tidied && p.re.test(t) && p.disp.test(low(param.disp ? param.disp() : ''))
    }

    // A parameter's name the way the role patterns are written, for plug-ins that name
    // things differently (as Rea-Sixty's FX Learn does: synonyms, not just spellings).
    // "HiMidGain" -> "high mid gain", "Band1Q1" -> "band 1 q", "L Thresh" -> "thresh",
    // "Main Input Gain" -> "input gain", "EQ Band LF 1 Gain" -> "lf gain",
    // "Comp Recovery" -> "comp release", "GainP1L" -> "lmf gain". The right side of a
    // left/right pair is left alone, so the left one is taken. Tried after the name as is.
    function tidy(title) {
        var t = String(title || '')
        t = t.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
             .replace(/([A-Za-z])(\d)/g, '$1 $2').replace(/(\d)([A-Za-z])/g, '$1 $2')
        t = low(t).replace(/[_]+/g, ' ').replace(/\s+/g, ' ').replace(/^\s|\s$/g, '')
        t = t.replace(/^main /, '').replace(/^(left|l) (?=\w)/, '').replace(/ (left|l)$/, '')
        t = t.replace(/^eq band (lf|lmf|hmf|hf) \d+ /, '$1 ')                     // bx_digital
        t = t.replace(/^(freq|gain|q) (lf|hf|p ?1|p ?2) ?l?$/, function (m, part, b) {  // StudioEQ
            return ({ lf: 'lf', hf: 'hf' }[b] || (/1/.test(b) ? 'lmf' : 'hmf')) + ' ' + part
        })
        t = t.replace(/^eq (\d+) (gain|freq|frequency|q|type|on)$/, 'band $1 $2')    // "EQ1Gain"
        t = t.replace(/^band (\d+) q ?1$/, 'band $1 q')                            // Inf EQ "Band1Q1"
        t = t.replace(/\bhi\b/g, 'high').replace(/\blo\b/g, 'low')
        t = t.replace(/\brecovery\b|\btime ?cnst\b|\btime constant\b/g, 'release')
        t = t.replace(/\bthresh\b/g, 'threshold')
        return t
    }

    function bandLayout(params) {
        var has = {}, unused = {}, n = 0, total = 0, told = false
        for (var i = 0; i < params.length; i++) {
            var t = params[i].ln || params[i].lt
            var m = /^band (\d+) (a )?gain( a)?$/.exec(params[i].lt) || /^band (\d+) (a )?gain( a)?$/.exec(t)
            if (m && !has[+m[1]]) { has[+m[1]] = true; total++ }
            var u = /^band (\d+) (used|on|on\/off|state|active|enabled?|bypass)$/.exec(t)
            if (u) {
                told = true
                var sw = low(params[i].disp ? params[i].disp() : (u[2] === 'bypass' ? 'off' : 'on'))
                if (u[2] === 'bypass' ? /^(on|1|bypass)/.test(sw) : !/on|active|enabled|^1/.test(sw)) unused[+u[1]] = true
            }
        }
        // a big multiband EQ (Pro-Q, Inf EQ) with nothing telling which bands are in use:
        // bands 1-4, read as LF / LMF / HMF / HF (as Rea-Sixty's AutoLearn does)
        if (total > 8 && !told) return { LF: 1, LMF: 2, HMF: 3, HF: 4 }
        for (var b = 1; b <= 32; b++) if (has[b] && !unused[b]) n = b
        if (!n && total >= 2) n = Math.min(total, 4)      // none switched on yet: the first ones, in order
        if (n >= 4) return { LF: 1, LMF: 2, HMF: n - 1, HF: n }
        if (n === 3) return { LF: 1, LMF: 2, HF: 3 }
        if (n === 2) return { LF: 1, HF: 2 }
        return {}
    }

    // spec: [[id, patterns...]]; params: [{title, lt, disp()}] -> { id: param }
    function pick(spec, params, ctx) {
        ctx = ctx || { bands: {} }
        var used = {}, out = {}
        // the names as the plug-in has them first; then, for what's still free, the tidied names
        for (var pass = 0; pass < 2; pass++)
            for (var s = 0; s < spec.length; s++) {
                var id = spec[s][0]
                for (var p = 1; p < spec[s].length && !(id in out); p++)
                    for (var i = 0; i < params.length; i++)
                        if (!used[i] && matches(spec[s][p], params[i], ctx, pass === 1)) { out[id] = params[i]; used[i] = true; break }
            }
        return out
    }

    function count(obj, ids) {
        var n = 0
        for (var i = 0; i < ids.length; i++) if (ids[i] in obj) n++
        return n
    }

    // effect type by which kinds of control it has; a tie goes to reverb
    function fxScore(params) {
        var rv = {}, dl = {}
        for (var i = 0; i < params.length; i++) {
            var t = params[i].lt
            if (/^band /.test(t)) continue
            if (/pre-?delay/.test(t)) rv.pre = 1
            if (/decay|reverb ?time|^rt$/.test(t)) rv.decay = 1
            if (/^(reverb ?|room ?|early )?size$/.test(t)) rv.size = 1
            if (/diffusion|density/.test(t)) rv.diff = 1
            if (/feedback/.test(t)) dl.fb = 1
            if (/(delay|tap \d|head \d|repeat|echo).*(time|ms|rate|position)|^delay ?(l|r|left|right)?[ _]?(ms|time)?$|^echo_ms$/.test(t)) dl.time = 1
        }
        var r = 0, d = 0, k
        for (k in rv) r++
        for (k in dl) d++
        if (d >= 2 && d > r) return 'delay'
        if (r >= 2) return 'reverb'
        return null
    }

    function fxPots(spec, params, ctx) {
        var picked = pick(spec.map(function (r, i) { return [i].concat(r.slice(1)) }), params)
        var pots = [], used = {}
        for (var i = 0; i < 8; i++) {
            pots.push(picked[i] && spec[i] ? { param: picked[i], label: spec[i][0] } : null)
            if (picked[i]) used[picked[i].tag] = true
        }
        for (var j = 0, k = 0; j < 8; j++) {
            if (!spec.length && j === 0) k = 0      // fill gaps with the plug-in's next controls
            if (pots[j]) continue
            while (k < params.length && (used[params[k].tag] || NOISE.test(params[k].lt))) k++
            if (k < params.length) { pots[j] = { param: params[k], label: label(params[k].title, ctx) }; used[params[k].tag] = true }
        }
        return pots
    }

    // name: plug-in name; params: [{title, tag, disp: function}]
    // -> { kind: 'cs'|'bc'|'reverb'|'delay'|null, knob: {k: param}, invert: {k:1}, pots: [...] }
    function classify(name, params) {
        for (var i = 0; i < params.length; i++) {
            params[i].lt = low(params[i].title)
            params[i].ln = /^(r|right) /i.test(String(params[i].title || '')) ? params[i].lt : tidy(params[i].title)
        }
        var ln = low(name)
        var scEq = false
        for (var si = 0; si < params.length; si++) if (/^(sidechain|side-chain|sc) eq\b/.test(params[si].lt)) scEq = true
        if (scEq) for (var sj = 0; sj < params.length; sj++) if (/^eq ?\d/.test(params[sj].lt)) params[sj].ln = params[sj].lt
        var fx = fxScore(params)
        if (fx) return { kind: fx, pots: fxPots(fx === 'delay' ? DELAY : REVERB, params) }
        var pol = null
        for (var pi = 0; pi < params.length && !pol; pi++) if (POLARITY.test(params[pi].ln)) pol = params[pi]
        var cs = pick(CS, params, { bands: bandLayout(params) })
        if (count(cs, EQ_KNOBS) >= 2 || (0 in cs && 1 in cs)) {
            var strip = false
            for (var dk in cs) if (DYN_KNOBS[dk]) strip = true
            return { kind: 'cs', strip: strip, eq: true, knob: cs, invert: {}, polarity: pol, pots: rolePots(EQ_POTS, cs, params) }
        }
        var gt = pick(GATE, params)
        var gate = 25 in gt && (26 in gt || 23 in gt || 24 in gt) && (/gate|expander/.test(ln) || (26 in gt && 24 in gt))
        if (gate)
            return { kind: 'cs', strip: true, gate: true, knob: gt, invert: {}, polarity: pol, pots: rolePots([25, 26, 23, 24, 12, 22], gt, params) }
        var bc = pick(BC, params)
        var thr = bc[18] ? bc[18].lt : ''
        // a compressor: threshold with attack, ratio or make-up; a limiter: threshold and release
        if (thr && (16 in bc || 14 in bc || (!/^input$/.test(thr) && 19 in bc) || (17 in bc && /limit/.test(ln)))) {
            var inv = {}
            if (/1176|fg-116/.test(ln)) { inv[16] = 1; inv[17] = 1 }   // 1176 attack/release: higher = faster
            return { kind: 'bc', knob: bc, invert: inv, pots: rolePots(COMP_POTS, bc, params, inv) }
        }
        // nothing else fits: input / output (and any filter or EQ control found) on the UC1
        var io = pick(IO, params)
        for (var ck in cs) if (!(ck in io) && ck !== '12' && ck !== '22') io[ck] = cs[ck]
        if (12 in io || 22 in io || pol)
            return { kind: 'cs', io: true, knob: io, invert: {}, polarity: pol, pots: fxPots([], params) }
        return { kind: 'other', pots: fxPots([], params) }   // UF8 V-Pots: its first eight controls
    }

    // V-Pots from a UC1 mapping: the mapped controls in `order`, labelled with
    // the plug-in's own names, then the plug-in's next controls
    function rolePots(order, knob, params, invert) {
        var pots = [], used = {}
        for (var i = 0; i < order.length && pots.length < 8; i++) {
            var p = knob[order[i]]
            if (p && !used[p.tag]) {
                pots.push({ param: p, label: label(p.title, { knob: order[i] }), invert: !!(invert && invert[order[i]]) })
                used[p.tag] = true
            }
        }
        for (var k = 0; pots.length < 8 && k < params.length; k++)
            if (!used[params[k].tag] && !NOISE.test(params[k].lt)) {
                pots.push({ param: params[k], label: label(params[k].title) }); used[params[k].tag] = true
            }
        while (pots.length < 8) pots.push(null)
        return pots
    }

    function synthPots(params) {
        for (var i = 0; i < params.length; i++) params[i].lt = low(params[i].title)
        return fxPots(SYNTH, params, { synth: true })
    }

    // ---- LAYER 2 synth pages. The same control sits on the same V-Pot on every
    // synth; soft keys 1-5 pick the page. A synth without a control leaves its
    // V-Pot dark rather than putting something else there.
    var SYNTH_PAGES = [
        ['Filter', [['cutoff', 'Cutoff'], ['reso', 'Reso'], ['envamt', 'Env Amt'], ['drive', 'Drive'],
                    ['keytrk', 'Key Trk'], ['flttype', 'Flt Type'], ['hpf', 'HPF'], ['volume', 'Volume']]],
        ['Osc', [['o1wave', 'O1 Wave'], ['o1lvl', 'O1 Level'], ['o2wave', 'O2 Wave'], ['o2lvl', 'O2 Level'],
                 ['o2tune', 'O2 Tune'], ['detune', 'Detune'], ['sub', 'Sub Lvl'], ['noise', 'Noise']]],
        ['Env', [['attack', 'Attack'], ['decay', 'Decay'], ['sustain', 'Sustain'], ['release', 'Release'],
                 ['fattack', 'F Attack'], ['fdecay', 'F Decay'], ['fsustain', 'F Sust'], ['frelease', 'F Rel']]],
        ['Mod', [['lforate', 'LFO Rate'], ['lfoamt', 'LFO Amt'], ['lfowave', 'LFO Wave'], ['lfo2rate', 'LFO2 Rt'],
                 ['lfo2amt', 'LFO2 Amt'], ['vibrato', 'Vibrato'], ['modwheel', 'ModWheel'], ['velocity', 'Velocity']]],
        ['Voice', [['glide', 'Glide'], ['unison', 'Unison'], ['unidet', 'Uni Det'], ['width', 'Width'],
                   ['pan', 'Pan'], ['fxmix', 'FX Mix'], ['fx2mix', 'FX2 Mix'], ['volume', 'Volume']]]
    ]

    // Name rules for synths without a profile below; first pattern that finds
    // an unused control wins.
    var AMP = '(amp|vca|aeg|amplifier|env ?1|envelope ?1|env amp|volume)'
    var FLT = '(filter|vcf|flt|feg|fil|env ?2|envelope ?2|f)'
    function envRe(who, part) { return new RegExp('^' + who + '( env(elope)?)? ?' + part + '$') }
    var A_ = '(attack|atk|att)', D_ = '(decay|dcy|dec)', S_ = '(sustain|sus)', R_ = '(release|rls|rel)'
    var GENERIC = {
        cutoff: [/^(vcf|filter|flt|fil|f)? ?1? ?cut ?off( freq(uency)?)?$/, /^(vcf|filter|flt) ?1? ?freq(uency)?$/,
                 /^(?!.*(hp|high ?pass|mono|comb|lfo|eq|reverb|delay|chorus|vocal)).*cut ?off/],
        reso: [/^(vcf|filter|flt|fil|f)? ?1? ?(reso(nance)?|res|emphasis)$/,
               /^(?!.*(hp|comb|vocal|eq|reverb|delay)).*(resonance|\breso\b|emphasis)/, /^(vcf|filter|flt) ?1? ?q$/],
        envamt: [/(vcf|filter|flt|fil).*(env|eg|contour).*(amt|amount|depth|mod(ulation)?)$/, /^(vcf|filter|flt) ?1? ?env$/,
                 /^(contour )?amount$/],
        drive: [/^(vcf |filter |flt |f)?1? ?drive$/, /^mixer drive$/, /(filter|vcf).*drive/],
        keytrk: [/(vcf|filter|flt).*(key ?(board)? ?(track|follow|mod)|kbd|ktrk)/, /^key ?(follow|track)$/, /keyb.*follow ?1?$/],
        flttype: [/^(vcf |filter |flt |f)?1? ?(type|mode)$/],
        hpf: [/^(hpf|hp filter|high ?pass)( cut ?off)?( freq(uency)?)?$/],
        volume: [/^(master |main |general |output |patch )?(volume|vol|level)$/, /^(master|main|general|output) (volume|vol|level|gain)/],
        o1wave: [/^(osc|oscillator|dco|vco) ?1 ?(wave(form)?|shape|wt pos(ition)?|position)$/, /^wave(form)? osc ?1$/],
        o1lvl: [/^(osc|oscillator|vco|dco) ?1 ?(level|vol(ume)?|lvl|mix)$/, /^(level|mixer|vol(ume)?) osc ?1$/],
        o2wave: [/^(osc|oscillator|dco|vco) ?2 ?(wave(form)?|shape|wt pos(ition)?|position)$/, /^wave(form)? osc ?2$/],
        o2lvl: [/^(osc|oscillator|vco|dco) ?2 ?(level|vol(ume)?|lvl|mix)$/, /^(level|mixer|vol(ume)?) osc ?2$/],
        o2tune: [/^(osc|oscillator|vco|dco) ?2 ?(fine|detune|fine tune)$/, /^fine osc ?2$/, /^(osc|oscillator|vco) ?2 ?(tune|semi|coarse)$/],
        detune: [/^(unison|voice|osc|uni|voices\/osc) ?detune$/, /detune/],
        sub: [/sub ?(osc)? ?(level|volume|vol|lvl)$/, /^sub$/],
        noise: [/noise ?(level|volume|vol|lvl)$/, /^(level|mixer) noise$/, /^noise$/],
        attack: [envRe(AMP, A_), /^(attack|atk)$/], decay: [envRe(AMP, D_), /^(decay|dec)$/],
        sustain: [envRe(AMP, S_), /^(sustain|sus)$/], release: [envRe(AMP, R_), /^(release|rel)$/],
        fattack: [envRe(FLT, A_)], fdecay: [envRe(FLT, D_)], fsustain: [envRe(FLT, S_)], frelease: [envRe(FLT, R_)],
        lforate: [/^lfo ?1? ?(rate|speed|freq(uency)?)( \(?unsync(ed)?\)?)?$/],
        lfoamt: [/^(vcf|filter) lfo ?(mod|amt|amount|depth)?$/, /^lfo ?1? ?(amt|amount|depth)$/],
        lfowave: [/^lfo ?1? ?(wave(form)?|shape)$/, /^wave(form)? lfo ?1?$/],
        lfo2rate: [/^lfo ?2 ?(rate|speed|freq(uency)?)( \(?unsync(ed)?\)?)?$/],
        lfo2amt: [/^lfo ?2 ?(amt|amount|depth)$/],
        vibrato: [/^vib(rato)? ?(depth|amt|amount)?$/, /^(dco|vco|osc|pitch) lfo ?(mod|amt|amount|depth)?$/],
        modwheel: [/mod ?wheel.*(amt|amount|depth)/],
        velocity: [/^(vcf |filter )?velo(city)?( mod)?( sens(itivity)?| amount| amt)?$/],
        glide: [/^(glide|portamento|porta)( time| amount)?$/],
        unison: [/^(unison|unisono)( voices| amount)?$/],
        unidet: [/^(unison|unisono|uni) ?detune$/],
        width: [/^(unison|unisono|uni) ?(spread|width)$/, /^(stereo )?(width|spread)$/],
        pan: [/^(voice )?pan$/],
        fxmix: [/^(fx )?delay ?(dry ?[\/:]? ?wet|wet|mix|level|amount)$/, /^chorus ?(dry ?\/ ?wet|mix)$/],
        fx2mix: [/^(fx )?reverb ?(dry ?[\/:]? ?wet|wet|mix|level|amount)$/]
    }

    // Synths matched by exact control names (from your scans). A role missing
    // from a profile stays dark. 'Name#2' = the second control with that name.
    // A function gets a finder and returns { role: control }.
    function adsr(p, a, d, s, r) { var o = {}; o[p[0]] = a; o[p[1]] = d; o[p[2]] = s; o[p[3]] = r; return o }
    function tones(pre, post) { return ['A', 'B', 'C', 'D'].map(function (t) { return pre + t + post }) }
    var AMPR = ['attack', 'decay', 'sustain', 'release'], FLTR = ['fattack', 'fdecay', 'fsustain', 'frelease']
    function merge() {
        var o = {}
        for (var i = 0; i < arguments.length; i++) for (var k in arguments[i]) o[k] = arguments[i][k]
        return o
    }
    var PROFILES = [
        { name: 'Juno V', cid: /^41727475415649534A756E31/, map: merge({
            cutoff: 'VCF Cutoff', reso: 'VCF Resonance', envamt: 'VCF Envelope Modulation',
            keytrk: 'VCF Keyboard Modulation', hpf: 'HPF Cutoff', volume: 'Volume',
            o1wave: 'DCO Saw', o2wave: 'DCO Square', detune: 'Voice Detune', sub: 'DCO Sub Volume', noise: 'DCO Noise Volume',
            lforate: 'LFO 1 Rate (Unsync)', lfoamt: 'VCF LFO Modulation', lfo2rate: 'LFO 2 Rate (Unsync)',
            lfo2amt: 'LFO 2 Modulation Amount 1', vibrato: 'DCO LFO Modulation', modwheel: 'Mod Wheel Mod Amount',
            velocity: 'Velocity Mod Amount', glide: 'Portamento', unison: 'Unison', unidet: 'Unison Detune',
            fxmix: 'Delay Dry/Wet', fx2mix: 'Reverb Dry/Wet' },
            adsr(AMPR, 'Envelope 1 Attack', 'Envelope 1 Decay', 'Envelope 1 Sustain', 'Envelope 1 Release')) },
        { name: 'Mini V', cid: /^41727475415649534D494E33/, map: merge({
            cutoff: 'CutOff', reso: 'Emphasis', envamt: 'Amount', keytrk: 'Keyb. Follow1', volume: 'General Level',
            o1wave: 'Wave Osc1', o1lvl: 'Level Osc1', o2wave: 'Wave Osc2', o2lvl: 'Level Osc2', o2tune: 'Fine Osc2',
            detune: 'Voices/Osc detune', noise: 'Level Noise', lforate: 'Lfo Rate', lfowave: 'Wave Lfo',
            glide: 'Glide#1', unison: 'Unison', unidet: 'Voices/Osc detune', fxmix: 'Delay Wet' },
            adsr(AMPR, 'VCA Attack', 'VCA Decay', 'VCA Sustain', null),
            adsr(FLTR, 'VCF Attack', 'VCF Decay', 'VCF Sustain', null)) },
        { name: 'Juno-106', cid: /^056ED4B7D65D4CABB336A22DDD285025/, map: merge({
            cutoff: 'VCF CUTOFF FREQ', reso: 'VCF RESONANCE', envamt: 'VCF ENV MOD', keytrk: 'VCF KEY FOLLOW',
            hpf: 'HPF CUTOFF FREQ', volume: 'VCA LEVEL', o1lvl: 'DCO SAW LEVEL', o2lvl: 'DCO PWM LEVEL',
            sub: 'DCO SUB LEVEL', noise: 'DCO NOISE LEVEL', lforate: 'LFO RATE', lfoamt: 'VCF LFO MOD',
            vibrato: 'DCO LFO MOD', velocity: 'VCF VELOCITY SENS', glide: 'PORTAMENTO',
            fxmix: 'DELAY LEVEL', fx2mix: 'REVERB LEVEL' },
            adsr(AMPR, 'ENV2 ATTACK', 'ENV2 DECAY', 'ENV2 SUSTAIN', 'ENV2 RELEASE'),
            adsr(FLTR, 'ENV1 ATTACK', 'ENV1 DECAY', 'ENV1 SUSTAIN', 'ENV1 RELEASE')) },
        { name: 'TAL-U-NO', cid: /^565354756E6F3474616C20752D6E6F2D/, map: merge({
            cutoff: 'filter cutoff', reso: 'filter resonance', envamt: 'filter env', keytrk: 'filter keyboard',
            volume: 'master volume', o1wave: 'dco saw enabled', o2wave: 'dco pulse enabled',
            sub: 'dco sub osc volume', noise: 'dco noise volume', lforate: 'lfo rate', lfoamt: 'filter modulation',
            lfowave: 'lfo waveform', vibrato: 'dco lfo value', modwheel: 'Mod Wheel LFO',
            velocity: 'control velocity envelope', glide: 'portamento intensity', unison: 'Unisono Voices',
            unidet: 'Unisono Detune', width: 'Unisono Spread', fxmix: 'FX Delay Dry / Wet', fx2mix: 'FX Reverb Dry / Wet' },
            adsr(AMPR, 'attack', 'decay', 'sustain', 'release')) },
        { name: 'Legend HZ', cid: /^255BF0CB0F9A419992C1A715E3C58F48/, map: merge({
            cutoff: 'Filter Cutoff', reso: 'Filter Resonance', envamt: 'Filter Env Amount', drive: 'Mixer Drive',
            keytrk: 'Filter Keytrack 1', flttype: 'Filter Type', volume: 'Output Volume',
            o1wave: 'Osc 1 Waveform', o1lvl: 'Mixer Osc 1', o2wave: 'Osc 2 Waveform', o2lvl: 'Mixer Osc 2',
            o2tune: 'Osc 2 Fine', detune: 'Unison Detune', noise: 'Mixer Noise', modwheel: 'ModWheel',
            glide: 'Glide', unison: 'Polyphony', unidet: 'Unison Detune', width: 'Unison Spread',
            fxmix: 'Delay Dry/Wet', fx2mix: 'Reverb Dry/Wet' },
            adsr(AMPR, 'Amplifier Env Attack', 'Amplifier Env Decay', 'Amplifier Env Sustain', 'Amplifier Env Release'),
            adsr(FLTR, 'Filter Env Attack', 'Filter Env Decay', 'Filter Env Sustain', 'Filter Env Release')) },
        { name: 'Serum 2', cid: /^56534558667350736572756D20320000/, map: merge({
            cutoff: 'Filter 1 Freq', reso: 'Filter 1 Res', drive: 'Filter 1 Drive', flttype: 'Filter 1 Type',
            volume: 'Main Vol', o1wave: 'A WT Pos', o1lvl: 'A Level', o2wave: 'B WT Pos', o2lvl: 'B Level',
            o2tune: 'B Fine', detune: 'A Uni Detune', sub: 'Sub Level', noise: 'Noise Level',
            lforate: 'LFO 1 Rate', lfo2rate: 'LFO 2 Rate', glide: 'Porta Time', unison: 'A Unison',
            unidet: 'A Uni Detune', width: 'A Uni Width' },
            adsr(AMPR, 'Env 1 Attack', 'Env 1 Decay', 'Env 1 Sustain', 'Env 1 Release'),
            adsr(FLTR, 'Env 2 Attack', 'Env 2 Decay', 'Env 2 Sustain', 'Env 2 Release')) },
        { name: 'Pigments', cid: /^41727475415649534B617431/, map: merge({
            cutoff: 'F1 Cutoff', reso: 'F1 Resonance', drive: 'F1 Drive', volume: 'Master Volume',
            o1lvl: 'Engine 1 Volume', o2lvl: 'Engine 2 Volume', lforate: 'LFO 1 Frequency',
            lfowave: 'LFO 1 Waveform', lfo2rate: 'LFO 2 Frequency', glide: 'Glide', pan: 'Voice Pan' },
            adsr(AMPR, 'Env Amp Attack', 'Env Amp Decay', 'Env Amp Sustain', 'Env Amp Release'),
            adsr(FLTR, 'Env 2 Attack', 'Env 2 Decay', 'Env 2 Sustain', 'Env 2 Release')) },
        { name: 'Zebra 3', cid: /^D39D5B69D6AF42FA123456785A334D44/, map: zebra },

        // ---- v0.9.0: big-template scans
        { name: 'ARP 2600', cid: /^41727475415649534152503350726F63/, map: merge({
            cutoff: 'Coarse Tune Filter', reso: 'Resonance Filter', flttype: 'Type Filter', volume: 'General Volume',
            o2tune: 'Fine Tune Osc2', detune: 'Voice Detune', noise: 'Level Noise',
            lforate: 'Lfo Speed', vibrato: 'Vibrato Depth', glide: 'Portamento Time', unidet: 'Voice Detune',
            fxmix: 'Delay Dry/Wet' },
            adsr(AMPR, 'Attack Envelope1', 'Decay Envelope1', 'Sustain Envelope1', 'Release Envelope1')) },
        { name: 'SQ80', cid: /^41727475415649535351383050726F63/, map: merge({
            cutoff: 'Filter Cutoff Frequency', reso: 'Filter Resonance', envamt: 'VCF Cutoff Mod Amount 1',
            keytrk: 'Filter Keyboard Tracking', volume: 'Master Volume',
            o1wave: 'DCO1 Wave', o1lvl: 'DCA1 Level', o2wave: 'DCO2 Wave', o2lvl: 'DCA2 Level', o2tune: 'DCO2 Fine',
            lforate: 'LFO1 Rate Unsync', lfowave: 'LFO1 Waveform', lfo2rate: 'LFO2 Rate Unsync',
            glide: 'Glide Time', unison: 'Unison_On', unidet: 'Unison Detune' },
            adsr(AMPR, 'Envelope4 DADSR Attack', 'Envelope4 DADSR Decay', 'Envelope4 DADSR Sustain', 'Envelope4 DADSR Release'),
            adsr(FLTR, 'Envelope1 DADSR Attack', 'Envelope1 DADSR Decay', 'Envelope1 DADSR Sustain', 'Envelope1 DADSR Release')) },
        { name: 'MS-20', cid: /^41727475415649534B4D535650726F63/, map: merge({
            cutoff: 'LPF Cutoff Frequency', reso: 'LPF Peak', envamt: 'LPF Modulation Amount',
            hpf: 'HPF Cutoff Frequency', volume: 'Master Volume',
            o1wave: 'VCO 1 Waveform', o1lvl: 'VCO 1 Level', o2wave: 'VCO 2 Waveform', o2lvl: 'VCO 2 Level',
            o2tune: 'VCO 2 Pitch', detune: 'Unison Detune', lforate: 'MG Frequency', lfowave: 'MG Waveform',
            velocity: 'Velocity', glide: 'Portamento Time', unidet: 'Unison Detune' },
            adsr(AMPR, 'EG2 Attack Time', 'EG2 Decay Time', 'EG2 Sustain Level', 'EG2 Release Time'),
            { fattack: 'EG1 Attack Time', frelease: 'EG1 Release Time' }) },
        { name: 'OB-Xa', cid: /^41727475415649534F42586150726F63/, map: merge({
            cutoff: 'Filter Frequency', reso: 'Filter Resonance', envamt: 'Filter Modulation', keytrk: 'Filter Keytrack',
            flttype: 'Filter 4 P / 2 P', volume: 'Master Volume',
            o1wave: 'Osc 1 Saw', o1lvl: 'Osc 1 Level', o2wave: 'Osc 2 Saw', o2lvl: 'Osc 2 Level', o2tune: 'Osc 2 Detune',
            detune: 'Voices Detune', noise: 'Noise Level', lforate: 'LFO Rate Unsynced', lfowave: 'LFO Waveform',
            vibrato: 'Vibrato Depth', glide: 'Portamento Time', unison: 'Unison On/Off', unidet: 'Voices Detune',
            width: 'Spread Amount' },
            adsr(AMPR, 'Loudness Attack', 'Loudness Decay', 'Loudness Sustain', 'Loudness Release'),
            adsr(FLTR, 'Filter Attack', 'Filter Decay', 'Filter Sustain', 'Filter Release')) },
        { name: 'SEM', cid: /^41727475415649534F42533250726F63/, map: merge({
            cutoff: 'VCF Freq', reso: 'VCF Res', envamt: 'VCF Modulation Amount', flttype: 'VCF Mode',
            drive: 'Overdrive drive', volume: 'Master Volume', o1lvl: 'VCO1 Mix', o2lvl: 'VCO2 Mix',
            o2tune: 'VCO2 Freq (fine)', sub: 'SubOsc/Noise Mix', lforate: 'LFO1 Freq', lfo2rate: 'LFO2 Freq',
            modwheel: 'Mod Wheel', glide: 'Portamento Time', fxmix: 'Delay dry/wet', fx2mix: 'Chorus dry/wet' },
            adsr(AMPR, 'ENV1 Attack', 'ENV1 Decay', 'ENV1 Sustain', null),
            adsr(FLTR, 'ENV2 Attack', 'ENV2 Decay', 'ENV2 Sustain', null)) },
        { name: 'Oberhausen', cid: /^56535462784F5362785F6F6265726861/, map: merge({
            cutoff: 'Flt Cutoff Frequency', reso: 'Flt Resonance', envamt: 'Flt Mod Amount', volume: 'Level',
            o1lvl: 'VCO1 Level', o2lvl: 'VCO2 Level', o2tune: 'VCO2 Detune', detune: 'VCO 1 Spread',
            lforate: 'LFO 1 Frequency', lfo2rate: 'LFO 2 Frequency', glide: 'Glide Time', unison: 'Unison',
            unidet: 'VCO 1 Spread', fxmix: 'Digital Delay FX Mix', fx2mix: 'Reverb FX Mix' },
            adsr(AMPR, 'Env2 Attack', 'Env2 Decay', 'Env2 Sustain', null),
            adsr(FLTR, 'Env1 Attack', 'Env1 Decay', 'Env1 Sustain', null)) },
        { name: 'Knifonium', cid: /^5653544B6E69666B6E69662061756469/, map: merge({
            cutoff: 'VCF Frequency', reso: 'VCF Resonance', envamt: 'VCF Mod Amount', keytrk: 'VCF KB Tracking',
            volume: 'Master Volume', o1wave: 'VCO1 Type', o1lvl: 'VCO1 Level', o2wave: 'VCO2 Type', o2lvl: 'VCO2 Level',
            o2tune: 'VCO2 Fine Tune', noise: 'Noise Level', lforate: 'LFO Fine Speed', lfoamt: 'LFO Amplitude',
            lfowave: 'LFO Type', glide: 'Glide Amount', unison: 'Unison', unidet: 'VCO1 Spread',
            fxmix: 'Digital Delay FX Mix', fx2mix: 'Reverb FX Mix' },
            adsr(AMPR, 'Env2 Attack', 'Env2 Decay', 'Env2 Sustain', 'Env2 Release'),
            adsr(FLTR, 'Env1 Attack', 'Env1 Decay', 'Env1 Sustain', 'Env1 Release')) },
        { name: 'Prophet 5', cid: /^417274754156495350524F3550726F63/, map: merge({
            cutoff: 'Filter Frequency', reso: 'Filter Resonance', envamt: 'Filter Envelope Modulation',
            keytrk: 'Filter Key Follow', volume: 'Master Volume', o1lvl: 'VCO 1 Level', o2lvl: 'VCO 2 Level',
            o2tune: 'VCO 2 Fine Tune', detune: 'Detune', noise: 'Noise Level', lforate: 'LFO Rate Unsynced',
            lfo2rate: 'LFO 2 Rate Unsynced', modwheel: 'Mod Wheel', glide: 'Glide', unison: 'Unison', unidet: 'Detune' },
            adsr(AMPR, 'VCA Attack', 'VCA Decay', 'VCA Sustain', 'VCA Release'),
            adsr(FLTR, 'VCF Attack', 'VCF Decay', 'VCF Sustain', 'VCF Release')) },
        { name: 'CS-80', cid: /^41727475415649534353563450726F63/, map: merge({   // layer I
            cutoff: 'VCF1 LPF Cutoff', reso: 'VCF1 LPF Resonance', hpf: 'VCF1 HPF Cutoff', volume: 'Master Volume',
            o1lvl: 'VCA1 Level', o2lvl: 'VCA2 Level', detune: 'Detune', noise: 'VCO1 Noise Level',
            lforate: 'Sub Oscillator Rate Unsynced', lfowave: 'Sub Oscillator Waveform', lfoamt: 'Sub Oscillator VCF',
            vibrato: 'Sub Oscillator VCO', modwheel: 'Mod Wheel', glide: 'Portamento Time', unison: 'Unison' },
            adsr(AMPR, 'VCA Envelope1 Attack Classic', 'VCA Envelope1 Decay Classic', 'VCA Envelope1 Sustain Level', 'VCA Envelope1 Release Classic'),
            adsr(FLTR, 'VCF Envelope1 Attack Classic', 'VCF Envelope1 Decay Classic', null, 'VCF Envelope1 Release Classic')) },
        { name: 'Ana 2', cid: /^565354414E4132616E61203200000000/, map: merge({
            cutoff: 'Filter Master Freq', reso: 'Filter Master Res', envamt: 'Filter 1 Env', drive: 'Filter 1 Drive',
            keytrk: 'Filter 1 Key Track', flttype: 'Filter 1 Type', volume: 'Output Gain',
            o1wave: 'Osc 1 Morph', o1lvl: 'Osc 1 Volume', o2wave: 'Osc 2 Morph', o2lvl: 'Osc 2 Volume',
            o2tune: 'Osc 2 Fine', detune: 'Osc 1 Detune', sub: 'Osc 1 Sub',
            lforate: 'LFO 1 Rate', lfoamt: 'LFO 1 Depth', lfowave: 'LFO 1 Type', lfo2rate: 'LFO 2 Rate', lfo2amt: 'LFO 2 Depth',
            modwheel: 'Mod Wheel', velocity: 'Amp Env Velocity', glide: 'Portamento', unison: 'Osc 1 Num Voices',
            unidet: 'Osc 1 Detune', width: 'Osc 1 Width' },
            adsr(AMPR, 'Amp Env Attack', 'Amp Env Decay', 'Amp Env Sustain', 'Amp Env Release'),
            adsr(FLTR, 'Filter Env Attack', 'Filter Env Decay', 'Filter Env Sustain', 'Filter Env Release')) },
        { name: 'Jupiter-8', cid: /^41727475415649534A55503450726F63/, map: merge({
            cutoff: 'VCF Cutoff', reso: 'VCF Resonance', envamt: 'VCF Envelope Modulation', keytrk: 'VCF KYBD Follow Amount',
            flttype: 'VCF slope', hpf: 'HPF Cutoff', volume: 'Volume',
            o1wave: 'VCO 1 Waveform', o1lvl: 'Source Mix', o2wave: 'VCO 2 Waveform', o2tune: 'VCO 2 Fine tune',
            detune: 'Unison Detune', lforate: 'LFO Rate (Unsync)', lfoamt: 'VCF LFO 1 Modulation Amount',
            lfowave: 'LFO Wave Shape', lfo2rate: 'LFO 2 Rate (Unsync)', vibrato: 'LFO MOD VCO Amount',
            modwheel: 'Mod Wheel', glide: 'Portamento', unidet: 'Unison Detune', width: 'Pan Spread' },
            adsr(AMPR, 'Envelope 2 Attack', 'Envelope 2 Decay', 'Envelope 2 Sustain', 'Envelope 2 Release'),
            adsr(FLTR, 'Envelope 1 Attack', 'Envelope 1 Decay', 'Envelope 1 Sustain', 'Envelope 1 Release')) },
        { name: 'Memorymode', cid: /^ABCDEF019182FAEB436872794D654D6F/, map: merge({
            cutoff: 'Filter - Cutoff', reso: 'Filter - Emphasis', envamt: 'Filter - Contour Amount',
            keytrk: 'Filter - Keyboard Track', flttype: 'Filter - Slope', volume: 'Outputs - Master Volume',
            o1lvl: 'Mixer - Osc 1 Level', o2lvl: 'Mixer - Osc 2 Level', o2tune: 'Oscillator 2 - Frequency',
            detune: 'Unison Detune', noise: 'Mixer - Noise Level', lforate: 'LFO Modulation - Rate',
            lfoamt: 'LFO Modulation - Initial Amount', velocity: 'VCA - Velocity Amount', glide: 'Glide',
            unidet: 'Unison Detune' },
            adsr(AMPR, 'VCA - Attack Time', 'VCA - Decay Time', 'VCA - Sustain Level', 'VCA - Release Time'),
            adsr(FLTR, 'Filter - Attack Time', 'Filter - Decay Time', 'Filter - Sustain Level', 'Filter - Release Time')) },
        { name: 'NodalRed2x', cid: /^ABCDEF019182FAEB54757350546E3278/, map: merge({   // slot A
            cutoff: 'A Cutoff', reso: 'A Resonance', envamt: 'A FilterEnvAmount', keytrk: 'A FilterKeytrack',
            flttype: 'A FilterType', volume: 'A Gain', o1wave: 'A O1Waveform', o1lvl: 'A Mix', o2wave: 'A O2Waveform',
            o2tune: 'A O2PitchFine', lforate: 'A Lfo1Rate', lfoamt: 'A Lfo1Level', lfowave: 'A Lfo1Waveform',
            lfo2rate: 'A Lfo2Rate', velocity: 'A FilterVelocity', glide: 'A Portamento', unison: 'A Unison' },
            adsr(AMPR, 'A AmpEnvA', 'A AmpEnvD', 'A AmpEnvS', 'A AmpEnvR'),
            adsr(FLTR, 'A FilterEnvA', 'A FilterEnvD', 'A FilterEnvS', 'A FilterEnvR')) },
        { name: 'JE8086', cid: /^ABCDEF019182FAEB54757350546A7076/, map: merge({   // part A
            cutoff: 'A FLT CUTOFF FREQ', reso: 'A FLT RESONANCE', envamt: 'A FLT ENV DEPTH', keytrk: 'A FLT KEY FOLLOW',
            flttype: 'A CUTOFF SLOPE', volume: 'A AMP LEVEL', o1wave: 'A OSC WAVEFORM', o1lvl: 'A OSC BALANCE',
            o2wave: 'A OSC2 WAVEFORM', o2tune: 'A OSC2 FINE', lforate: 'A LFO1 RATE', lfoamt: 'A FLT LFO1 DEPTH',
            lfowave: 'A LFO1 Waveform', lfo2rate: 'A LFO2 RATE', lfo2amt: 'A FLT LFO2 DEPTH', vibrato: 'A OSC LFO1 DEPTH',
            glide: 'A PORTAMENTO TIME', fxmix: 'A DELAY LEVEL', fx2mix: 'A CHORUS LEVEL' },
            adsr(AMPR, 'A AMP ENV ATTACK', 'A AMP ENV DECAY', 'A AMP ENV SUSTAIN', 'A AMP ENV RELEASE'),
            adsr(FLTR, 'A FLT ENV ATTACK', 'A FLT ENV DECAY', 'A FLT ENV SUSTAIN', 'A FLT ENV RELEASE')) },
        { name: 'Jupiter-4', cid: /^95924319FDD54992B0C1B372074284F4/, map: merge({
            cutoff: 'VCF LPF CUTOFF', reso: 'VCF LPF RES', hpf: 'VCF HPF CUTOFF', envamt: 'VCF ENV MOD', keytrk: 'VCF KYBD',
            volume: 'VCA LEVEL', o1wave: 'VCO WAVE', sub: 'SUB LEVEL', noise: 'NOISE LEVEL',
            lforate: 'LFO RATE', lfowave: 'LFO WAVE', lfoamt: 'VCF LFO MOD', vibrato: 'VCO LFO MOD',
            velocity: 'VCF VELO SENS', glide: 'PORTAMENTO', fxmix: 'DELAY LEVEL', fx2mix: 'REVERB LEVEL' },
            adsr(AMPR, 'VCA ENVELOPE A', 'VCA ENVELOPE D', 'VCA ENVELOPE S', 'VCA ENVELOPE R'),
            adsr(FLTR, 'VCF ENVELOPE A', 'VCF ENVELOPE D', 'VCF ENVELOPE S', 'VCF ENVELOPE R')) },
        { name: 'JX-3P', cid: /^6EB0CD5791484C3F84AA3C2318A5589B/, map: merge({
            cutoff: 'VCF CUTOFF', reso: 'VCF RESONANCE', envamt: 'VCF ENV1 MOD', keytrk: 'VCF PITCH FOLLOW',
            hpf: 'HPF CUTOFF', volume: 'VCA LEVEL', o1wave: 'DCO1 WAVEFORM', o1lvl: 'DCO1 LEVEL',
            o2wave: 'DCO2 WAVEFORM', o2lvl: 'DCO2 LEVEL', o2tune: 'DCO2 FINE TUNE',
            lforate: 'LFO RATE', lfowave: 'LFO WAVEFORM', lfoamt: 'VCF LFO MOD', vibrato: 'DCO LFO MOD',
            velocity: 'VCF VELOCITY SENS', glide: 'PORTAMENTO', fxmix: 'DELAY LEVEL', fx2mix: 'REVERB LEVEL' },
            adsr(AMPR, 'ENV2 ATTACK', 'ENV2 DECAY', 'ENV2 SUSTAIN', 'ENV2 RELEASE'),
            adsr(FLTR, 'ENV1 ATTACK', 'ENV1 DECAY', 'ENV1 SUSTAIN', 'ENV1 RELEASE')) },
        { name: 'Promars', cid: /^D5C8752FB5F94451B88CE1EF3876E36D/, map: merge({
            cutoff: 'LPF CUTOFF FREQ', reso: 'VCF RESONANCE', hpf: 'HPF CUTOFF FREQ', envamt: 'VCF ENV MOD',
            keytrk: 'VCF KYBD FOLLOW', volume: 'PATCH LEVEL', o1wave: 'VCO WAVEFORM', o1lvl: 'MIXER VCO-1',
            o2lvl: 'MIXER VCO-2', o2tune: 'VCO-2 B-TUNE', sub: '(MIX SUB OSC)', noise: 'MIXER NOISE',
            lforate: 'LFO RATE', lfowave: 'LFO WAVEFORM', lfoamt: 'VCF MOD', vibrato: 'VCO MOD',
            glide: 'PORTAMENTO', fxmix: 'EFX DELAY LEVEL', fx2mix: 'EFX REVERB LEVEL' },
            adsr(AMPR, 'VCA ENV ATTACK', 'VCA ENV DECAY', 'VCA ENV SUSTAIN', 'VCA ENV RELEASE'),
            adsr(FLTR, 'VCF ENV ATTACK', 'VCF ENV DECAY', 'VCF ENV SUSTAIN', 'VCF ENV RELEASE')) },
        { name: 'SH-101', cid: /^A0E6F5EB6FC504317EC06C08BAD903DB/, map: merge({
            cutoff: 'VCF FREQ', reso: 'VCF RESONANCE', envamt: 'VCF ENV', keytrk: 'VCF KEY FOLLOW', volume: 'PATCH LEVEL',
            o1lvl: 'MIXER SAW', o2lvl: 'MIXER SQR', sub: 'MIXER SUB OSC', noise: 'MIXER NOISE',
            lforate: 'MODULATOR RATE', lfowave: 'MODULATOR WAVEFORM', lfoamt: 'MODULATOR VCF DEPTH',
            vibrato: 'MODULATOR VCO DEPTH', glide: 'PORTAMENTO TIME', fxmix: 'EFX DELAY LEVEL', fx2mix: 'EFX REVERB LEVEL' },
            adsr(AMPR, 'VCA ATTACK', 'VCA DECAY', 'VCA SUSTAIN', 'VCA RELEASE'),
            adsr(FLTR, 'VCF ATTACK', 'VCF DECAY', 'VCF SUSTAIN', 'VCF RELEASE')) },
        { name: 'SH-2', cid: /^C9E6E9950466482DA9A1B6DC6F1F9C73/, map: merge({
            cutoff: 'VCF CUTOFF FREQ', reso: 'VCF RESONANCE', envamt: 'VCF ENV', keytrk: 'VCF KYBD', volume: 'PATCH LEVEL',
            o1wave: 'VCO-1 WAVEFORM', o1lvl: 'AUDIO MIXER VCO-1', o2wave: 'VCO-2 WAVEFORM', o2lvl: 'AUDIO MIXER VCO-2',
            o2tune: 'VCO-2 FINE TUNE', sub: 'AUDIO MIXER VCO-1 SUB', lforate: 'MODULATOR RATE',
            lfowave: 'MODULATOR WAVEFORM', lfoamt: 'VCF MOD', vibrato: 'VCO MOD', glide: 'PORTAMENTO',
            fxmix: 'EFX DELAY LEVEL', fx2mix: 'EFX REVERB LEVEL' },
            adsr(AMPR, 'VCA ENV ATTACK', 'VCA ENV DECAY', 'VCA ENV SUSTAIN', 'VCA ENV RELEASE'),
            adsr(FLTR, 'VCF ENV ATTACK', 'VCF ENV DECAY', 'VCF ENV SUSTAIN', 'VCF ENV RELEASE')) },
        { name: 'System-100', cid: /^495780F41A484EE4B0A18774F8A79C33/, map: merge({
            cutoff: 'VCF CUTOFF FREQUENCY', reso: 'VCF RESONANCE', hpf: 'HPF CUTOFF FREQUENCY', envamt: 'VCF ADSR',
            keytrk: 'VCF KYBD CV', volume: 'PATCH LEVEL', o1wave: 'VCO-1 WAVEFORM', o1lvl: 'AUDIO MIXER VCO-1',
            o2wave: 'VCO-2 WAVEFORM', o2lvl: 'AUDIO MIXER VCO-2', o2tune: 'VCO-2 FINE TUNING', noise: 'AUDIO MIXER NOISE',
            lforate: 'LFO-1 FREQUENCY', lfowave: 'LFO-1 WAVEFORM', lfoamt: 'VCF LFO', vibrato: 'VCO LFO',
            lfo2rate: 'LFO-2 FREQUENCY', glide: 'PORTAMENTO', fxmix: 'EFX DELAY LEVEL', fx2mix: 'EFX REVERB LEVEL' },
            adsr(AMPR, 'VCA ADSR ATTACK', 'VCA ADSR DECAY', 'VCA ADSR SUSTAIN', 'VCA ADSR RELEASE'),
            adsr(FLTR, 'VCF ADSR ATTACK', 'VCF ADSR DECAY', 'VCF ADSR SUSTAIN', 'VCF ADSR RELEASE')) },
        { name: 'TB-303', cid: /^4F135685BEAB45E7AFB99D2A7A9B56A7/, map: {
            cutoff: 'VCF CUTOFF', reso: 'VCF RESONANCE', envamt: 'VCF ENV MOD', drive: 'DRIVE DEPTH', volume: 'VCA VOLUME',
            o1wave: 'VCO WAVEFORM', fdecay: 'VCF DECAY', velocity: 'VCF ACCENT', fxmix: 'DELAY LEVEL' } },
        { name: 'Surge XT', cid: /^ABCDEF019182FAEB566D624153675854/, map: merge({   // scene A
            cutoff: 'A Filter 1 Cutoff', reso: 'A Filter 1 Resonance', envamt: 'A Filter 1 FEG Mod Amount',
            drive: 'A Waveshaper Drive', keytrk: 'A Filter 1 Keytrack', flttype: 'A Filter 1 Type', hpf: 'A Highpass',
            volume: 'Global Volume', o1wave: 'A Osc 1 Shape', o1lvl: 'A Osc 1 Volume', o2wave: 'A Osc 2 Shape',
            o2lvl: 'A Osc 2 Volume', o2tune: 'A Osc 2 Pitch', detune: 'A Osc 1 Unison Detune', sub: 'A Osc 1 Sub Mix',
            noise: 'A Noise Volume', lforate: 'A LFO 1 Rate', lfoamt: 'A LFO 1 Amplitude', lfowave: 'A LFO 1 Type',
            lfo2rate: 'A LFO 2 Rate', lfo2amt: 'A LFO 2 Amplitude', velocity: 'A Velocity > VCA Gain',
            glide: 'A Portamento', unison: 'A Osc 1 Unison Voices', unidet: 'A Osc 1 Unison Detune',
            width: 'A Width', pan: 'A Pan' },
            adsr(AMPR, 'A Amp EG Attack', 'A Amp EG Decay', 'A Amp EG Sustain', 'A Amp EG Release'),
            adsr(FLTR, 'A Filter EG Attack', 'A Filter EG Decay', 'A Filter EG Sustain', 'A Filter EG Release')) },
        { name: 'Serum', cid: /^56535458667358736572756D00000000/, map: merge({
            cutoff: 'Fil Cutoff', reso: 'Fil Reso', flttype: 'Fil Type', volume: 'MasterVol',
            o1wave: 'A WTPos', o1lvl: 'A Vol', o2wave: 'B WTPos', o2lvl: 'B Vol', o2tune: 'B Fine',
            detune: 'A UniDet', sub: 'Sub Osc Level', noise: 'Noise Level', lforate: 'LFO1 Rate', lfo2rate: 'LFO2 Rate',
            unison: 'A Unison', unidet: 'A UniDet', width: 'A Uni LR' },
            adsr(AMPR, 'Env1 Atk', 'Env1 Dec', 'Env1 Sus', 'Env1 Rel'),
            adsr(FLTR, 'Env2 Atk', 'Env2 Dec', 'Env2 Sus', 'Env2 Rel')) },
        { name: 'Massive', cid: /^5653544E694D616D6173736976650000/, map: merge({
            cutoff: 'FILTER1-CUT/PRM.1', reso: 'FILTER1-RES/PRM.3', volume: 'MASTER-VOLUME',
            o1wave: 'OSC1-POSITION', o1lvl: 'OSC1-AMP', o2wave: 'OSC2-POSITION', o2lvl: 'OSC2-AMP', o2tune: 'OSC2-PITCH',
            noise: 'NOISE-AMP', lforate: 'MOD5-RATE', lfo2rate: 'MOD6-RATE', glide: 'GLIDE-TIME', unison: 'UNISONO',
            pan: 'PAN (Fltr-Path)', fxmix: 'MASTER FX1-DRY WET', fx2mix: 'MASTER FX2-DRY WET' },
            adsr(AMPR, 'ENVELOPE4-ATT.TME', 'ENVELOPE4-DEC.TME', 'ENVELOPE4-SUST.LEV', 'ENVELOPE4-REL. TME')) },
        { name: 'PS-3300', cid: /^ABCDEF019182FAEB4B4F524750533333/, map: merge({   // panel 1
            cutoff: 'Panel 1 Filter Cut Off', reso: 'Panel 1 Filter Peak', flttype: 'Panel 1 Filter Type',
            volume: 'Mixer Ch 1 Volume', o1wave: 'Panel 1 Sig Gen Wave Form', lforate: 'Panel 1 MG 1 Freq',
            lfoamt: 'Panel 1 Filter MG1 Intensity', lfowave: 'Panel 1 MG 1 Wave Form', lfo2rate: 'Panel 1 MG 2 Freq',
            velocity: 'Panel 1 Filter Velocity' },
            adsr(AMPR, 'Panel 1 Amp Env Attack Time', 'Panel 1 Amp Env Decay Time', 'Panel 1 Amp Env Sustain Level', 'Panel 1 Amp Env Release Time'),
            adsr(FLTR, 'Panel 1 Env Mod Attack Time', 'Panel 1 Env Mod Decay Time', 'Panel 1 Env Mod Sustain Level', 'Panel 1 Env Mod Release Time')) },

        { name: 'Supernova II', cid: /^ABCDEF019182FAEB5475735054733273/, map: merge({   // part A
            cutoff: 'A FilterCutoffFreq', reso: 'A FilterResonance', envamt: 'A FilterFreqEnv2', drive: 'A FilterOverdrive',
            keytrk: 'A FilterTracking', flttype: 'A FilterType', volume: 'A PartProgramVolume',
            o1wave: 'A Osc1Type', o1lvl: 'A Osc1MixLevel', o2wave: 'A Osc2Type', o2lvl: 'A Osc2MixLevel',
            o2tune: 'A Osc2FineTune', detune: 'A UnisonDetune', noise: 'A NoiseMixLevel',
            lforate: 'A LFO1Speed', lfoamt: 'A FilterFreqLFO1', lfowave: 'A LFO1Type', lfo2rate: 'A LFO2Speed',
            lfo2amt: 'A FilterFreqLFO2', vibrato: 'A Osc1PitchLFO1', velocity: 'A Env1Velocity',
            glide: 'A PortamentoTime', unison: 'A UnisonVoices', unidet: 'A UnisonDetune', pan: 'A Pan',
            fxmix: 'A DelaySendLevel', fx2mix: 'A ReverbSendLevel' },
            adsr(AMPR, 'A Env1Attack', 'A Env1Decay', 'A Env1Sustain', 'A Env1Release'),
            adsr(FLTR, 'A Env2Attack', 'A Env2Decay', 'A Env2Sustain', 'A Env2Release')) },
        // JD-800 / JD-990: a patch is four tones (A-D). Each V-Pot moves the same
        // control on all four by the same amount; the display shows tone A.
        { name: 'JD-800', cid: /^18BF670B296243D192C11BF79A1639FD/, map: merge({
            cutoff: tones('TVF CUTOFF ', ''), reso: tones('TVF RESONANCE ', ''), envamt: tones('TVF ENV DEPTH ', ''),
            volume: 'VOLUME', lforate: tones('LFO 1 RATE ', ''), lfoamt: tones('TVF LFO DEPTH ', ''),
            lfo2rate: tones('LFO 2 RATE ', ''), vibrato: tones('LFO 1 DEPTH ', ''), glide: 'PORTAMENTO TIME',
            unison: 'UNISON', fxmix: 'CHORUS LEVEL', fx2mix: 'REVERB LEVEL' },
            { attack: tones('TVA ENV T1 ', ''), release: tones('TVA ENV T4 ', ''),
              fattack: tones('TVF ENV T1 ', ''), frelease: tones('TVF ENV T4 ', '') }) },
        // v0.20.1: Omnisphere 3's Global controls, part 1 (each part has its own set, "2 Global
        // Filt Cut" ...). An instance whose automation slots read "Param 8" ... has none of them:
        // it falls back to Quick Controls (see synthPages).
        { name: 'Omnisphere', cid: /^84E8DE5F9255222296FAE4133C935A18/, map: merge({
            cutoff: '1 Global Filt Cut', reso: '1 Global Filt Res', envamt: '1 Global Filt Env', volume: 'Level (p1)',
            detune: '1 Global Uni Detune', lforate: '1 Global Vib Rate', vibrato: '1 Global Vib Depth',
            velocity: '1 Global Amp Env Vel', unison: '1 Global Uni Amount', unidet: '1 Global Uni Detune',
            fxmix: '1 Global Ambi Amount' },
            adsr(AMPR, '1 Global Amp Env Atk', '1 Global Amp Env Dcy', '1 Global Amp Env Sus', '1 Global Amp Env Rls'),
            adsr(FLTR, '1 Global Flt Env Atk', '1 Global Flt Env Dcy', '1 Global Flt Env Sus', '1 Global Flt Env Rls')) },
        { name: 'JD-990', cid: /^ABCDEF019182FAEB54757350546A6164/, map: merge({   // channel 1
            cutoff: tones('Ch 1 Tone', 'TvfCutoff'), reso: tones('Ch 1 Tone', 'TvfResonance'),
            envamt: tones('Ch 1 Tone', 'TvfEnvDepth'), volume: 'Ch 1 PatchLevel',
            lforate: tones('Ch 1 Tone', 'Lfo1Rate'), lfoamt: tones('Ch 1 Tone', 'Lfo1DepthTvf'),
            lfo2rate: tones('Ch 1 Tone', 'Lfo2Rate'), lfo2amt: tones('Ch 1 Tone', 'Lfo2DepthTvf'),
            vibrato: tones('Ch 1 Tone', 'Lfo1DepthPitch'), glide: 'Ch 1 PatchPortamentoTime', pan: 'Ch 1 PatchPan',
            fxmix: 'Ch 1 PatchChorusLevel', fx2mix: 'Ch 1 PatchReverbLevel' },
            adsr(AMPR, tones('Ch 1 Tone', 'TvaEnvTime1'), tones('Ch 1 Tone', 'TvaEnvTime2'), tones('Ch 1 Tone', 'TvaEnvSustain'), tones('Ch 1 Tone', 'TvaEnvTime4')),
            adsr(FLTR, tones('Ch 1 Tone', 'TvfEnvTime1'), tones('Ch 1 Tone', 'TvfEnvTime2'), tones('Ch 1 Tone', 'TvfEnvSustain'), tones('Ch 1 Tone', 'TvfEnvTime4'))) },

        // ---- Quick Controls instead of pages: ROMplers, samplers, keys, organs,
        // FM / wavetable workstations and anything without one obvious filter.
        { name: 'QC', qc: true, cid: new RegExp('^(' + [
            '8070628D8A894713A7FF69E89507DAEA',          // HALion Sonic
            '565354517A716F6F726967696E616C73',          // SF Cinematic Pads
            '41727475415649534D4C544E',                  // Mellotron
            '41727475415649535069613350726F63',          // Piano V
            '41727475415649535374673250726F63',          // Stage 73
            '4172747541564953536F6C3250726F63',          // Solina
            '41727475415649534233',                      // B-3 V
            '41727475415649534275456150726F63',          // Buchla Easel
            '56535443756265637562650000000000',          // Cube
            'ABCDEF019182FAEB4B4F52474E544D57',          // modwave
            'ABCDEF019182FAEB4B4F52474E545753',          // wavestate
            'ABCDEF019182FAEB4B4F52474B4C544E',          // TRINITY
            'ABCDEF019182FAEB4B4F52474B4C5445',          // TRITON Extreme
            'ABCDEF019182FAEB45736D6153443141',          // Ensoniq SD-1
            '4E1062F4AD32432D86C4E247C2DA4295',          // JV-1080
            '3547820646F044D8A693C4C098CBA5DD'           // XV-5080
        ].join('|') + ')'), map: {} }
    ]

    // Zebra 3 names its controls without the module ("Cutoff", "Attack"), so
    // they are found by block: the first low-pass filter, the oscillator
    // blocks around "Renderer", the envelope the filter's first mod slot uses.
    function zebra(f) {
        var o = {}, P = f.params, i, k
        function at(i, title) { return P[i] && P[i].lt === low(title) ? P[i] : null }
        var lp = -1, hp = -1, first = -1
        for (i = 0; i < P.length - 1; i++) {
            if (P[i].lt !== 'mode' || P[i + 1].lt !== 'cutoff') continue
            var d = low(P[i].disp ? P[i].disp() : '')
            if (first < 0) first = i
            if (lp < 0 && /\blp\b|low ?pass/.test(d)) lp = i
            if (hp < 0 && /\bhp\b|high ?pass/.test(d)) hp = i
        }
        if (lp < 0) lp = first                     // no low-pass in this patch: VCF 1
        if (lp >= 0) {
            o.flttype = P[lp]; o.cutoff = at(lp + 1, 'Cutoff'); o.reso = at(lp + 2, 'Resonance')
            o.drive = at(lp + 3, 'Drive'); o.keytrk = at(lp + 9, 'Key Follow')
            var src = at(lp + 5, 'Mod Source 1'), m = /envelope (\d)/.exec(low(src && src.disp ? src.disp() : ''))
            if (m) { o.envamt = at(lp + 4, 'Mod Depth 1'); k = f.nth('Attack', +m[1]) }
            if (m && k >= 0) { o.fattack = P[k]; o.fdecay = at(k + 1, 'Decay'); o.fsustain = at(k + 2, 'Sustain'); o.frelease = at(k + 3, 'Release') }
        }
        if (hp >= 0) o.hpf = at(hp + 1, 'Cutoff')
        k = f.nth('Attack', 1)
        if (k >= 0) { o.attack = P[k]; o.decay = at(k + 1, 'Decay'); o.sustain = at(k + 2, 'Sustain'); o.release = at(k + 3, 'Release'); o.velocity = at(k + 4, 'Velocity') }
        for (var n = 1; n <= 2; n++) {
            k = f.nth('Renderer', n)
            if (k < 0) continue
            o['o' + n + 'wave'] = at(k - 7, 'Curve Morph'); o['o' + n + 'lvl'] = at(k - 4, 'Volume')
            if (n === 2) o.o2tune = at(k - 10, 'Tune')
            if (n === 1) { o.unison = at(k + 2, 'Unison'); o.unidet = o.detune = at(k + 3, 'Detune'); o.width = at(k - 2, 'Width') }
        }
        k = f.nth('Waveform', 1)
        if (k >= 0) { o.lfowave = P[k]; o.lforate = at(k + 3, 'Rate') }
        k = f.nth('Waveform', 2)
        if (k >= 0) o.lfo2rate = at(k + 3, 'Rate')
        o.vibrato = f.get('Vibrato Depth#1'); o.glide = f.get('Glide Amount#1'); o.volume = f.get('Main Volume')
        return o
    }

    function profileFor(name, c) {
        for (var i = 0; i < PROFILES.length; i++) if (c && PROFILES[i].cid.test(c)) return PROFILES[i]
        return null
    }

    // name, class ID, params [{title, tag, disp}] -> { profile, pages: [ [8 x {param,label}|null] x 5 ] }
    function synthPages(name, c, params) {
        for (var i = 0; i < params.length; i++) params[i].lt = low(params[i].title)
        var prof = profileFor(name, c), roles = {}
        var finder = {
            params: params,
            nth: function (title, n) {
                var t = low(title), seen = 0
                for (var j = 0; j < params.length; j++) if (params[j].lt === t && ++seen === n) return j
                return -1
            },
            get: function (spec) {
                if (!spec) return null
                if (spec instanceof Array) {            // ganged: the first moves, the rest follow
                    var lead = finder.get(spec[0]), rest = []
                    for (var g = 1; g < spec.length; g++) { var o = finder.get(spec[g]); if (o) rest.push(o) }
                    if (lead && rest.length) lead.gang = rest
                    return lead
                }
                var m = /^(.*)#(\d+)$/.exec(spec), j = m ? finder.nth(m[1], +m[2]) : finder.nth(spec, 1)
                return j >= 0 ? params[j] : null
            }
        }
        if (prof && prof.qc) return { profile: prof.name, qc: true, pages: null }
        if (prof && typeof prof.map === 'function') roles = prof.map(finder)
        else if (prof) for (var r in prof.map) roles[r] = finder.get(prof.map[r])
        var pages = []
        for (var pg = 0; pg < SYNTH_PAGES.length; pg++) {
            var defs = SYNTH_PAGES[pg][1], pots = [], used = {}
            for (var s = 0; s < 8; s++) {
                var role = defs[s][0], p = null
                if (prof) p = roles[role] || null
                else {
                    var pats = GENERIC[role] || []
                    for (var q = 0; q < pats.length && !p; q++)
                        for (var j = 0; j < params.length; j++)
                            if (!used[params[j].tag] && pats[q].test(params[j].lt)) { p = params[j]; break }
                }
                if (p) used[p.tag] = true
                pots.push(p ? { param: p, label: defs[s][1] } : null)
            }
            pages.push(pots)
        }
        // An unknown synth with no recognisable cutoff isn't subtractive enough
        // for fixed pages: use its Quick Controls instead.
        if (!prof && !pages[0][0]) return { profile: null, qc: true, pages: null }
        // a profile whose controls this instance (nearly) lacks (Omnisphere with unnamed
        // automation slots): Quick Controls rather than five dark pages
        var found = 0
        for (var a = 0; a < pages.length; a++) for (var b = 0; b < 8; b++) if (pages[a][b]) found++
        if (prof && found < 3) return { profile: prof.name, qc: true, pages: null }
        return { profile: prof ? prof.name : null, qc: false, pages: pages }
    }

    // ---- reading a track's inserts through direct access
    var TAG_SLOT_EDIT = 4101, TAG_SLOT_BYPASS = 4102, TAG_SLOT_TYPE = 4125

    function childByTitle(da, am, id, title) {
        var n = da.getNumberOfChildObjects(am, id)
        for (var i = 0; i < n; i++) {
            var c = da.getChildObjectID(am, id, i)
            if (da.getObjectTitle(am, c) === title) return c
        }
        return -1
    }

    // -> [{ slot: 1..16, slotObj, obj, name }], occupied slots only
    function inserts(da, am) {
        var out = []
        var ins = childByTitle(da, am, da.getBaseObjectID(am), 'Inserts')
        if (ins < 0) return out
        var n = da.getNumberOfChildObjects(am, ins)
        for (var i = 0; i < n; i++) {
            var slotObj = da.getChildObjectID(am, ins, i)
            var slot = parseInt(da.getObjectTitle(am, slotObj), 10)
            if (!(slot > 0)) continue
            var type = ''
            try { type = String(da.getParameterDisplayValue(am, slotObj, TAG_SLOT_TYPE)) } catch (e) { quiet('plugin_roles.inserts', e) }
            if (!type || type === 'No Effect') continue
            if (da.getNumberOfChildObjects(am, slotObj) < 1) continue
            var obj = da.getChildObjectID(am, slotObj, 0)
            out.push({ slot: slot, slotObj: slotObj, obj: obj, name: da.getObjectTitle(am, obj) || type,
                       cid: cid(da, am, obj) })
        }
        return out
    }

    // The track's instrument: a plug-in object anywhere in the channel's tree
    // except under the inserts and the channel's own sections.
    var CONTAINERS = /^(inserts|sends|cue sends|strip|input filter|standard panner|quick controls|modulators|direct routing)$/i
    function instrument(da, am) {
        var found = null
        function walk(id, depth) {
            if (found || depth > 4) return
            var title = String(da.getObjectTitle(am, id) || '')
            if (depth > 0 && CONTAINERS.test(title)) return
            if (depth > 0) {
                var un = ''
                try { un = String(da.getObjectUniqueName(am, id) || '') } catch (e) { quiet('plugin_roles.instrument', e) }
                if (/^[0-9A-F]{32}-\d+$/i.test(un) && da.getNumberOfParameters(am, id) > 0) {
                    found = { obj: id, name: title, slotObj: -1, slot: 0, cid: un.replace(/-\d+$/, '') }
                    return
                }
            }
            var n = da.getNumberOfChildObjects(am, id)
            for (var i = 0; i < n; i++) walk(da.getChildObjectID(am, id, i), depth + 1)
        }
        try { walk(da.getBaseObjectID(am), 0) } catch (e) { quiet('plugin_roles.instrument.2', e) }
        return found
    }

    // The mixer channel's type for the strip's top row: AUDIO, INST, BUS (group), FX, INPUT,
    // OUTPUT ... from the type name Direct Access gives its base object ("AudioChannel").
    // An unknown name shows as itself, so a new kind still says what it is.
    var CHANNEL_TYPES = [[/input/i, 'INPUT'], [/output|master/i, 'OUTPUT'], [/instr|vsti|synth/i, 'INST'],
                         [/group|bus/i, 'BUS'], [/fx|effect/i, 'FX'], [/vca/i, 'VCA'], [/midi/i, 'MIDI'],
                         [/sampler/i, 'SAMPLER'], [/audio/i, 'AUDIO']]
    function channelType(da, am, obj) {
        var tn = ''
        try { tn = String(da.getObjectTypeName(am, obj === undefined ? da.getBaseObjectID(am) : obj) || '') } catch (e) { return '' }
        for (var i = 0; i < CHANNEL_TYPES.length; i++) {
            if (!CHANNEL_TYPES[i][0].test(tn)) continue
            var t = CHANNEL_TYPES[i][1]
            if (t === 'AUDIO' && obj === undefined) try { if (instrument(da, am)) t = 'INST' } catch (e) { quiet('plugin_roles.channelType', e) }
            return t
        }
        return tn.replace(/channel$/i, '').toUpperCase().slice(0, 7)
    }

    // The plug-in's VST3 class ID (its unique name without the instance number):
    // the key for learned maps, the same in every project.
    function cid(da, am, obj) {
        try { return String(da.getObjectUniqueName(am, obj) || '').replace(/-\d+$/, '') } catch (e) { return '' }
    }

    // Learned maps, as the bridge sends them (bridge/maps.py):
    // 43 begin, 41 "<cid> TAB <uc1|uf8> TAB <control> TAB <tag> TAB <title>", 44 end.
    var learned = {}, incoming = null
    function learnedMessage(cmd, bytes) {
        var t = ''
        for (var i = 0; i < bytes.length; i++) t += String.fromCharCode(bytes[i])
        if (cmd === 0x43) { incoming = {}; return false }
        if (cmd === 0x41 && incoming) {
            var f = t.split('\t')
            if (f.length >= 5) {
                var e = incoming[f[0]] || (incoming[f[0]] = { uc1: {}, uf8: {}, eq: {} })
                ;(e[f[1]] || (e[f[1]] = {}))[f[2]] = { tag: parseInt(f[3], 10), title: f[4] }
            }
            return false
        }
        if (cmd === 0x44 && incoming) { learned = incoming; incoming = null; return true }
        return false
    }
    function learnedFor(c, surface) { return (learned[c] && learned[c][surface]) || {} }

    // the text of a learn message for the bridge (TAB-separated, ASCII)
    function learnText(fields) {
        var out = [], t = fields.join('\t')
        for (var i = 0; i < t.length; i++) {
            var c = t.charCodeAt(i)
            out.push(c === 9 || (c >= 32 && c < 127) ? c : 63)
        }
        return out
    }

    // a plug-in's controls, without the MIDI placeholders some synths list
    // first (Arturia: ~2,000 "MIDI CC helper" entries before the real controls)
    var PLACEHOLDER = /^(MIDI CC|MPE_|VST3_|VST_ProgramChange|HardwareDisplayControl|Pitch Bend Chan|Aftertouch Chan|Param \d+$|CC ?\d+( Chan \d+)?$|M\d{3}$|MIDI PC \d+$)/
    function params(da, am, obj) {
        var n = da.getNumberOfParameters(am, obj), out = []
        for (var i = 0; i < n; i++) {
            var tag = da.getParameterTagByIndex(am, obj, i)
            var t = String(da.getParameterTitle(am, obj, tag, 64))
            if (PLACEHOLDER.test(t)) continue
            out.push({ title: t, tag: tag, disp: (function (tg) {
                return function () { try { return da.getParameterDisplayValue(am, obj, tg) } catch (e) { return '' } }
            })(tag) })
        }
        return out
    }

    // Move one parameter by one click. Stepped controls (ratio buttons, Pultec
    // frequencies) jump to their next position; continuous ones move by `step`.
    function nudge(da, am, obj, tag, step, search) {
        var v = da.getParameterProcessValue(am, obj, tag)
        var before = String(da.getParameterDisplayValue(am, obj, tag))
        var target = v
        for (var n = 1; n <= (search ? 25 : 1); n++) {
            target = Math.max(0, Math.min(1, v + step * n))
            da.setParameterProcessValue(am, obj, tag, target)
            if (target <= 0 || target >= 1) break
            if (String(da.getParameterDisplayValue(am, obj, tag)) !== before) break
        }
        return da.getParameterProcessValue(am, obj, tag)
    }

    // a V-Pot's control and any controls ganged to it (JD-800 tones B-D)
    function nudgeParam(da, am, obj, param, step, search) {
        var v = nudge(da, am, obj, param.tag, step, search)
        if (param.gang) for (var i = 0; i < param.gang.length; i++)
            try { nudge(da, am, obj, param.gang[i].tag, step, search) } catch (e) { quiet('plugin_roles.nudgeParam', e) }
        return v
    }

    function shown(da, am, obj, tag) {
        var v = '', u = ''
        try { v = String(da.getParameterDisplayValue(am, obj, tag)) } catch (e) { quiet('plugin_roles.shown', e) }
        try { u = String(da.getParameterDisplayUnits(am, obj, tag) || '') } catch (e) { quiet('plugin_roles.shown.2', e) }
        return u && v.indexOf(u) < 0 ? v + ' ' + u : v
    }

    // A push on a knob: a switch goes over, anything else to the value it has in a fresh plug-in
    // (nothing on a Cubase whose scripts cannot ask for it). True when something was written.
    function toDefault(da, am, obj, param) {
        var tags = [param.tag], done = false
        if (param.gang) for (var g = 0; g < param.gang.length; g++) tags.push(param.gang[g].tag)
        if (typeof da.getParameterDefaultProcessValue !== 'function') return false
        for (var i = 0; i < tags.length; i++) try {
            var d = Number(da.getParameterDefaultProcessValue(am, obj, tags[i])), now = da.getParameterProcessValue(am, obj, tags[i])
            if (!(d >= 0 && d <= 1)) continue
            if (/^(on|off|in|out)$/i.test(String(da.getParameterDisplayValue(am, obj, tags[i]))) && (now < 0.001 || now > 0.999)) d = now > 0.5 ? 0 : 1
            da.setParameterProcessValue(am, obj, tags[i], d)
            done = true
        } catch (e) { quiet('plugin_roles.toDefault', e) }
        return done
    }

    // A value typed in: "-3.5", "2.2k", "Fast". Cubase is asked first; when what the plug-in then shows isn't that, the
    // number is searched for, halving the way to it. What can't be reached leaves the control where it was.
    function typed(text, like) {                         // the number meant: "3.2" for a control that shows kHz is 3200
        var n = num(text)
        return !isNaN(n) && !/\dk|\d k/i.test(text) && /\d ?k(hz)?\b/i.test(like) && Math.abs(n) < 100 ? n * 1000 : n
    }
    function setText(da, am, obj, tag, text) {
        text = String(text || '').replace(/^\s+|\s+$/g, '').replace(',', '.')
        if (!text) return false
        function put(v) { da.setParameterProcessValue(am, obj, tag, v) }
        function says() { return shown(da, am, obj, tag) }
        var v0 = da.getParameterProcessValue(am, obj, tag), before = says(), want = typed(text, before), low0 = text.toLowerCase()
        function close(n) { return Math.abs(n - want) <= Math.max(0.051, Math.abs(want) * 0.006) }
        function there() { var s = says(); return /^[-+.\d]/.test(text) ? close(num(s)) : s.toLowerCase().indexOf(low0) === 0 }
        try { if (typeof da.setParameterDisplayValue === 'function') da.setParameterDisplayValue(am, obj, tag, text) } catch (e) { quiet('plugin_roles.setText', e) }
        if (there()) return true
        put(v0)
        if (!/^[-+.\d]/.test(text)) {                    // a word: the position that shows it
            for (var w = 0; w <= 40; w++) { put(w / 40); if (there()) return true }
            put(v0)
            return false
        }
        var n0 = num(before), up = 0
        if (isNaN(want) || isNaN(n0)) return false
        for (var s = 0.02; s <= 0.33 && !up; s *= 2) {   // which way do the numbers grow?
            var side = v0 + s <= 1 ? s : -s
            put(v0 + side)
            var n1 = num(says())
            if (!isNaN(n1) && n1 !== n0) up = (n1 > n0) === (side > 0) ? 1 : -1
        }
        var lo = v0, hi = (want > n0) === (up > 0) ? 1 : 0, best = v0, off = Math.abs(n0 - want)
        for (var k = 0; up && k < 20; k++) {
            var mid = (lo + hi) / 2, m
            put(mid); m = num(says())
            if (isNaN(m)) { hi = mid; continue }          // "OUT", "-inf": past the end of the numbers
            if (Math.abs(m - want) < off) { off = Math.abs(m - want); best = mid }
            if ((m < want) === (want > n0)) lo = mid; else hi = mid
        }
        put(best)
        return best !== v0
    }

    // Cubase's own channel strip: its modules in use (gate, compressor, saturation ...; not the EQ), each in a slot like an
    // insert's -> [{ slotObj, obj, name }]
    function stripModules(da, am) {
        var out = [], st = childByTitle(da, am, da.getBaseObjectID(am), 'Strip')
        if (st < 0) return out
        for (var i = 0, n = da.getNumberOfChildObjects(am, st); i < n; i++) try {
            var slotObj = da.getChildObjectID(am, st, i), type = String(da.getParameterDisplayValue(am, slotObj, TAG_SLOT_TYPE))
            if (type === 'EQ' || da.getNumberOfChildObjects(am, slotObj) < 1) continue
            var obj = da.getChildObjectID(am, slotObj, 0)
            out.push({ slotObj: slotObj, obj: obj, name: String(da.getObjectTitle(am, obj) || type) })
        } catch (e) { quiet('plugin_roles.stripModules', e) }
        return out
    }
    // UC1 knob -> { obj, slotObj, tag, invert } for that strip's gate and compressor. The gate has its knobs in the channel
    // strip; the compressor has Threshold, Ratio and Release there and the whole of it in the centre section
    var DYN_TOO = { 18: 28, 14: 29, 17: 27 }
    function stripDynamics(da, am) {
        var out = {}, mods = stripModules(da, am)
        for (var i = 0; i < mods.length; i++) {
            var m = mods[i], ps = params(da, am, m.obj), c = classify(m.name, ps), gate = /gate|expander/i.test(m.name)
            var k, put = function (id, p, from) { if (!out[id]) out[id] = { obj: m.obj, slotObj: m.slotObj, tag: p.tag, title: p.title, invert: !!(c.invert && c.invert[from || id]) } }
            if (gate) { var g = pick(GATE, ps); for (k in g) if (k >= 23 && k <= 26) put(k, g[k]) }
            else if (c.kind === 'bc') for (k in c.knob) if (k >= 14 && k <= 20) { put(k, c.knob[k]); if (DYN_TOO[k]) put(DYN_TOO[k], c.knob[k], k) }
        }
        return out
    }

    // ---- EQ graph on the UF1: a plug-in's EQ as a list of bands
    // { kind: BELL|LSH|HSH|HP|LP, freq Hz, gain dB, q, order }; the bridge draws them.
    var BELL = 0, LSH = 1, HSH = 2, HP = 3, LP = 4
    var PROGRAM_EQ = /pultec|eqp-?1|meq-?5|hlf-?3|sd-pe1|prometheus/i   // boost/atten curves we can't draw honestly
    var NOT_EQ = /360 link|drumstrip|module8|verb|delay|echo|sound city/i         // EQ-ish names, but nothing the graph can show
    function num(s) {                                    // "1.00 kHz" -> 1000; "OUT" -> NaN
        var m = /([-+]?\d*\.?\d+)\s*(k(?!n))?/i.exec(String(s || '').replace(',', '.'))
        if (!m) return NaN
        return parseFloat(m[1]) * (m[2] ? 1000 : 1)
    }
    function offText(s) { return /^(off|out|inactive|disabled|bypass(ed)?|-)$/i.test(String(s || '').replace(/^\s+|\s+$/g, '')) }
    function kindOf(text, fallback) {
        var t = low(text)
        if (/low ?shelf|lo ?shelf|ls\b/.test(t)) return LSH
        if (/high ?shelf|hi ?shelf|hs\b/.test(t)) return HSH
        if (/low ?cut|high ?pass|hp\b|hpf/.test(t)) return HP
        if (/high ?cut|low ?pass|lp\b|lpf/.test(t)) return LP
        if (/shelf/.test(t)) return fallback === HSH ? HSH : LSH
        if (/bell|peak|param|notch|band/.test(t)) return BELL
        return fallback
    }
    function band(kind, f, g, q, order) {
        if (!(f > 0)) return null
        if ((kind === BELL || kind === LSH || kind === HSH) && !(Math.abs(g) > 0.01)) return null
        return { kind: kind, freq: f, gain: g || 0, q: q > 0 ? q : (kind === BELL ? 1 : 0.7), order: order || 2 }
    }

    // params: [{title, tag}] with .lt; txt(param) -> shown text ("200.0 Hz").
    // -> { on: bool, bands: [...] } or null when this isn't an EQ we can draw
    function eqModel(name, params, txt) {
        if (PROGRAM_EQ.test(name || '') || NOT_EQ.test(name || '')) return null
        for (var i = 0; i < params.length; i++) params[i].lt = low(params[i].title)
        function find(re) { for (var j = 0; j < params.length; j++) if (re.test(params[j].lt)) return params[j]; return null }
        function val(p) { return p ? txt(p) : '' }
        var out = { on: true, bands: [] }, b, n

        // a compressor's sidechain EQ (Pulsar VM-Comp: "Sidechain EQ Enabled", then
        // "EQ 1 Type / Gain ...") is not the track's EQ
        if (find(/^(sidechain|side-chain|sc) eq\b/)) return null
        // Cubase's channel EQ: "EQ 1 On / Type / Gain / Freq / Q"
        if (find(/^eq 1 gain$/) && find(/^eq 1 type$/)) {
            for (n = 1; n <= 4; n++) {
                if (offText(val(find(new RegExp('^eq ' + n + ' on$'))))) continue
                var ty = val(find(new RegExp('^eq ' + n + ' type$')))
                var k = kindOf(ty, BELL), g = num(val(find(new RegExp('^eq ' + n + ' gain$'))))
                if (/notch/i.test(ty)) g = -30
                b = band(k, num(val(find(new RegExp('^eq ' + n + ' freq$')))), g, num(val(find(new RegExp('^eq ' + n + ' q$')))))
                if (b) out.bands.push(b)
            }
            return out
        }

        var sp = specialEq(name, params, find, val)
        if (sp) return sp
        var gen = namedBands(params, val)
        if (gen) return gen

        // numbered bands: "Band 3 Frequency", "Band 1 Gain A", "Band 2 A Width"
        var nb = {}
        for (i = 0; i < params.length; i++) {
            var m = /^band (\d+) (?:a )?(gain|freq|frequency|q|bandwidth|width|type|shape|active|used|bypass)(?: a)?$/.exec(params[i].lt)
            if (m) { var e = nb[m[1]] || (nb[m[1]] = {}); var key = m[2] === 'frequency' ? 'freq' : m[2]; if (!e[key]) e[key] = params[i] }
        }
        var nums = []
        for (var key2 in nb) if (nb[key2].freq) nums.push(+key2)
        nums.sort(function (a, c) { return a - c })
        if (nums.length >= 2) {
            for (i = 0; i < nums.length; i++) {
                var e2 = nb[nums[i]]
                if (e2.used && offText(val(e2.used))) continue
                if (e2.active && offText(val(e2.active))) continue
                if (e2.bypass && /^on$/i.test(val(e2.bypass))) continue
                var edge = i === 0 ? LSH : i === nums.length - 1 ? HSH : BELL
                var shape = val(e2.type || e2.shape || e2.width)
                var kd = kindOf(shape, /shelf/i.test(shape) ? edge : BELL)
                b = band(kd, num(val(e2.freq)), num(val(e2.gain)), e2.q ? num(val(e2.q)) : 0)
                if (b) out.bands.push(b)
            }
            return out
        }

        // named bands, as the UC1 knobs find them (4K, bx_console, API, VM ...)
        var c = classify(name, params)
        if (c.kind !== 'cs' || !c.eq) return null
        var K = c.knob
        function q(lbl) { for (var j = 0; j < params.length; j++) if (label(params[j].title) === lbl) return num(val(params[j])); return 0 }
        function shapeOf(re, edge) { var p = find(re); return p ? kindOf(val(p), /bell|peak/i.test(val(p)) ? BELL : edge) : edge }
        var eqIn = find(/^eq ?(in|on|active)$/)
        if (!(eqIn && offText(val(eqIn)))) {
            var lfK = shapeOf(/^(550 )?(lf|low|eq low).*(type|bell|shape|filter)$/, LSH), hfK = shapeOf(/^(550 )?(hf|high|eq high).*(type|bell|shape|filter)$/, HSH)
            var specs = [[lfK, 10, 11, q('LF Q')], [BELL, 8, 7, K[9] ? num(val(K[9])) : 0],
                         [BELL, 5, 4, K[6] ? num(val(K[6])) : 0], [hfK, 3, 2, q('HF Q')]]
            for (i = 0; i < specs.length; i++) {
                var s = specs[i]
                if (!K[s[1]] || !K[s[2]]) continue
                b = band(s[0], num(val(K[s[1]])), num(val(K[s[2]])), s[3])
                if (b) out.bands.push(b)
            }
        }
        var filtIn = find(/^filters? ?(in|on|active)$/), filtOff = filtIn && offText(val(filtIn))
        var hpSw = find(/^(hpf|hp|high ?pass)( filter)? ?(on\/off|in|on|active)$/), lpSw = find(/^(lpf|lp|low ?pass)( filter)? ?(on\/off|in|on|active)$/)
        if (K[1] && !filtOff && !(hpSw && offText(val(hpSw)))) { b = band(HP, num(val(K[1])), 0, 0, 3); if (b && b.freq > 9) out.bands.push(b) }
        if (K[0] && !filtOff && !(lpSw && offText(val(lpSw)))) { b = band(LP, num(val(K[0])), 0, 0, 2); if (b && b.freq < 19000) out.bands.push(b) }
        return out
    }

    // An EQ map set in the app (Plugins, maps.json "eq"): "use" custom | none, then per band
    // n "n.freq / n.gain / n.q / n.on / n.type" parameters and "n.shape". Without one, eqModel.
    var SHAPES = { bell: BELL, lshelf: LSH, hshelf: HSH, hp: HP, lp: LP }
    function eqModelFor(name, c, params, txt) {
        var L = learnedFor(c, 'eq'), use = L.use ? L.use.title : ''
        if (use === 'none') return null
        if (use !== 'custom') return eqModel(name, params, txt)
        var byTag = {}
        for (var i = 0; i < params.length; i++) byTag[params[i].tag] = params[i]
        function v(n, f) { var e = L[n + '.' + f]; return e && byTag[e.tag] ? txt(byTag[e.tag]) : null }
        var out = { on: true, bands: [] }
        for (var n = 1; n <= 8; n++) {
            var f = v(n, 'freq')
            if (f === null) continue
            var on = v(n, 'on')
            if (on !== null && offText(on)) continue
            var shape = L[n + '.shape'] ? SHAPES[L[n + '.shape'].title] : BELL
            if (shape === undefined) shape = BELL
            var ty = v(n, 'type'), kind = ty !== null ? kindOf(ty, shape) : shape
            var g = v(n, 'gain'), q = v(n, 'q')
            var b = band(kind, num(f), g !== null ? num(g) : 0, q !== null ? num(q) : 0, kind === HP || kind === LP ? 2 : 2)
            if (b) out.bands.push(b)
        }
        return out
    }

    // ---- EQs with their own layout (from the scans of 2026-12-18)
    function specialEq(name, params, find, val) {
        var out = { on: true, bands: [] }, b, i, n, m
        // Cubase Frequency: "EQ1On / EQ1Type / EQ1Gain / EQ1Freq / EQ1Q" (+ "...Ch2", ignored)
        if (find(/^eq1gain$/) && find(/^eq1freq$/)) {
            for (n = 1; n <= 8; n++) {
                if (offText(val(find(new RegExp('^eq' + n + 'on$'))))) continue
                var ty = val(find(new RegExp('^eq' + n + 'type$')))
                var g = num(val(find(new RegExp('^eq' + n + 'gain$'))))
                if (/notch/i.test(ty)) g = -30
                b = band(kindOf(ty, BELL), num(val(find(new RegExp('^eq' + n + 'freq$')))), g, num(val(find(new RegExp('^eq' + n + 'q$')))))
                if (b) out.bands.push(b)
            }
            return out
        }
        // Cubase StudioEQ: On1L-On4L, FreqLFL / GainP1L / QP2L / HFTypeL ...
        if (find(/^freqlfl$/) && find(/^gainp1l$/)) {
            var SB = ['lf', 'p1', 'p2', 'hf']
            for (n = 0; n < 4; n++) {
                if (offText(val(find(new RegExp('^on' + (n + 1) + 'l$'))))) continue
                var tp = n === 0 ? val(find(/^lftypel$/)) : n === 3 ? val(find(/^hftypel$/)) : 'peak'
                var ed = n === 0 ? LSH : n === 3 ? HSH : BELL
                b = band(kindOf(tp, /shelv|shelf/i.test(tp) ? ed : (/cut/i.test(tp) ? ed : BELL)),
                         num(val(find(new RegExp('^freq' + SB[n] + 'l$')))), num(val(find(new RegExp('^gain' + SB[n] + 'l$')))),
                         num(val(find(new RegExp('^q' + SB[n] + 'l$')))))
                if (b) out.bands.push(b)
            }
            return out
        }
        // graphic EQ (Harrison Mastering EQ): "20Hz Band" ... "20kHz Band", gain each
        var gfx = []
        for (i = 0; i < params.length; i++)
            if ((m = /^([\d.]+) ?(k?)hz band$/.exec(params[i].lt))) gfx.push([params[i], parseFloat(m[1]) * (m[2] || parseFloat(m[1]) < 10 ? 1000 : 1)])
        if (gfx.length >= 10) {
            for (i = 0; i < gfx.length; i++) { b = band(BELL, gfx[i][1], num(val(gfx[i][0])), 4.3); if (b) out.bands.push(b) }
            return out
        }
        // tilt EQ (elysia niveau): + gain tips the top up and the bottom down around the frequency
        if (/niveau/i.test(name || '') && find(/^eq gain$/) && find(/^eq freq$/)) {
            var tg = num(val(find(/^eq gain$/))), tf = num(val(find(/^eq freq$/)))
            if (/^on$/i.test(val(find(/^eq freq x10$/)))) tf *= 10
            if (offText(val(find(/^active$/)))) return out
            b = band(LSH, tf, -tg / 2, 0.5); if (b) out.bands.push(b)
            b = band(HSH, tf, tg / 2, 0.5); if (b) out.bands.push(b)
            return out
        }
        return null
    }

    // ---- any EQ whose bands are named: "LF Gain", "HMF Q", "Band1Frequency",
    // "Equalizer Band 3 In", "EQ Band LMF 1 Type", "LowShelfFreq", "High Pass Filter"...
    // A band needs a gain control, or this isn't taken for an EQ.
    var BAND_NAME = '(band ?\\d+|bell ?\\d|filter [ab]|mf\\d|lmf|hmf|lf|mf|hf|low ?shelf|lo ?shelf|high ?shelf|hi ?shelf|' +
        'notch filter|notch|earth|air|low ?cut|locut|hi ?cut|high ?cut|hi ?pass|high[- ]?pass(?: filter)?|' +
        'low[- ]?pass(?: filter)?|hpf|lpf|low[- ]?mid|hi(?:gh)?[- ]?mid|mid|low band|high band|low|hi|high)'
    var BAND_FIELD = '(on\\/off|on|in|active|state|used|bypass|slope|type|shape|shelf|bell mode|bell|mode|frequency|freq|cut-off|gain|q1|q|bandwidth|width)'
    var BAND_RX = new RegExp('^(?:eq band |eq |equalizer )?' + BAND_NAME + '(?: ([12]))? ?' + BAND_FIELD + '?$')
    var HP_NAME = /^(hpf|hi ?pass|high[- ]?pass|low ?cut|locut)/, LP_NAME = /^(lpf|low[- ]?pass|hi ?cut|high ?cut)/
    var LOW_EDGE = /^(lf|low|low ?shelf|lo ?shelf|earth)$/, HIGH_EDGE = /^(hf|hi|high|high ?shelf|hi ?shelf|air)$/
    function namedBands(params, val) {
        var bands = {}, order = [], eqOff = false, filtOff = false, i, m
        for (i = 0; i < params.length; i++) {
            var lt = params[i].lt
            if (/^(eq|eq in|eq on|eq active|all eq on|equalizer|equalizer in|equalisation on|eq bands in)$/.test(lt)) { if (offText(val(params[i]))) eqOff = true; continue }
            if (/^(filters?|filters? in|eq filters in)$/.test(lt)) { if (offText(val(params[i]))) filtOff = true; continue }
            if (!(m = BAND_RX.exec(lt))) continue
            if (m[2] === '2') continue                     // a second channel (bx_digital's L/R or M/S): channel 1 only
            var nm = m[1].replace(/^high ?pass filter$/, 'high pass').replace(/ band$/, '').replace(/^high[- ]?mid$/, 'hi mid').replace(/\s+/g, ' '), field = m[3] || ''
            var hpLp = HP_NAME.test(nm.replace(/ /g, '')) || LP_NAME.test(nm.replace(/ /g, ''))
            if (!field && /^(filter [ab]|band ?\d+)$/.test(nm)) field = 'on'   // "Equalizer Filter A": its on switch
            else if (!field && !hpLp) continue
            var e = bands[nm] || (bands[nm] = { name: nm }, order.push(nm), bands[nm])
            if (!field || field === 'frequency' || field === 'freq' || field === 'cut-off') field = 'freq'
            else if (/^(on\/off|on|in|active|state|used|slope)$/.test(field)) field = 'on'
            else if (/^(type|shape|shelf|bell)$/.test(field)) field = 'type'
            else if (/mode$/.test(field)) field = 'mode'
            else if (/^(q1|bandwidth|width)$/.test(field)) field = 'q'
            if (!e[field]) e[field] = params[i]
        }
        var gainBands = 0
        for (i = 0; i < order.length; i++) if (bands[order[i]].gain) gainBands++
        if (!gainBands) return null
        var out = { on: true, bands: [] }
        for (i = 0; i < order.length; i++) {
            var x = bands[order[i]], nm2 = x.name.replace(/ /g, ''), b
            if (x.on && offText(val(x.on))) continue
            if (x.bypass && /^on$/i.test(val(x.bypass))) continue
            var tt = x.type ? val(x.type) : '', isHP = HP_NAME.test(nm2), isLP = LP_NAME.test(nm2)
            var kd = isHP ? HP : isLP ? LP : LOW_EDGE.test(x.name) ? LSH : HIGH_EDGE.test(x.name) ? HSH : BELL
            if (tt) kd = kindOf(tt, /shelf|shelv/i.test(tt) ? (kd === HSH || /high|hi/i.test(tt) ? HSH : LSH) : (/bell|peak|param/i.test(tt) ? BELL : kd))
            if (x.mode && /^on$/i.test(val(x.mode))) kd = BELL     // "Hi Bell Mode", "LF Mode": bell instead of shelf
            var f = x.freq ? num(val(x.freq)) : (kd === LSH ? (x.name === 'earth' ? 80 : 100) : kd === HSH ? 12000 : NaN)
            if (kd === HP || kd === LP) {
                if (filtOff) continue
                var od = /(\d+) ?db/i.exec(tt)
                b = band(kd, f, 0, 0, od ? Math.max(1, Math.min(8, Math.round(parseInt(od[1], 10) / 6))) : (kd === HP ? 3 : 2))
                if (b && (kd === HP ? b.freq > 9 : b.freq < 19000)) out.bands.push(b)
                continue
            }
            if (eqOff) continue
            var g = x.gain ? num(val(x.gain)) : NaN
            if (/notch/i.test(tt) && isNaN(g)) g = -30
            b = band(kd, f, g, x.q ? num(val(x.q)) : 0)
            if (b) out.bands.push(b)
        }
        return out
    }

    // the channel's own EQ (Strip section), when it is switched on
    function stripEq(da, am) {
        var st = childByTitle(da, am, da.getBaseObjectID(am), 'Strip')
        if (st < 0) return null
        var n = da.getNumberOfChildObjects(am, st)
        for (var i = 0; i < n; i++) {
            var slotObj = da.getChildObjectID(am, st, i), type = '', on = ''
            try { type = String(da.getParameterDisplayValue(am, slotObj, TAG_SLOT_TYPE)) } catch (e) { quiet('plugin_roles.stripEq', e) }
            if (type !== 'EQ') continue
            try { on = String(da.getParameterDisplayValue(am, slotObj, 4098)) } catch (e) { quiet('plugin_roles.stripEq.2', e) }
            if (/off/i.test(on) || da.getNumberOfChildObjects(am, slotObj) < 1) return null
            var obj = da.getChildObjectID(am, slotObj, 0)
            return { slot: 0, slotObj: slotObj, obj: obj, name: 'Channel EQ', cid: cid(da, am, obj) }
        }
        return null
    }

    // 8 bytes a band for SysEx 11: kind, order, freq/gain/q as 14-bit
    function eqBytes(model) {
        var out = [model && model.on ? 1 : 0]
        if (!model) return out
        function w14(v) { v = Math.max(0, Math.min(16383, Math.round(v))); return [(v >> 7) & 0x7F, v & 0x7F] }
        for (var i = 0; i < model.bands.length && i < 16; i++) {
            var b = model.bands[i]
            out.push(b.kind, Math.max(1, Math.min(8, b.order)))
            out = out.concat(w14((Math.log(Math.max(10, Math.min(30000, b.freq))) / Math.LN10 - 1) / 3.5 * 16383),
                             w14((Math.max(-48, Math.min(48, b.gain)) + 48) / 96 * 16383),
                             w14((Math.log(Math.max(0.05, Math.min(50, b.q))) / Math.LN10 + 1.5) / 3.5 * 16383))
        }
        return out
    }

    return {
        eqModel: eqModel, stripEq: stripEq, eqBytes: eqBytes, PROGRAM_EQ: PROGRAM_EQ,
        classify: classify, inserts: inserts, stripDynamics: stripDynamics, toDefault: toDefault, setText: setText, params: params, nudge: nudge, nudgeParam: nudgeParam, shown: shown, label: label,
        synthPots: synthPots, synthPages: synthPages, SYNTH_PAGES: SYNTH_PAGES, instrument: instrument, channelType: channelType,
        eqModelFor: eqModelFor, cid: cid, learnedMessage: learnedMessage, learnedFor: learnedFor, learnText: learnText,
        TAG_SLOT_EDIT: TAG_SLOT_EDIT, TAG_SLOT_BYPASS: TAG_SLOT_BYPASS, TAG_SLOT_TYPE: TAG_SLOT_TYPE
    }
})()
// ==== END plugin_roles

var midiremote_api = require('midiremote_api_v1')

var deviceDriver = midiremote_api.makeDeviceDriver('Community', 'UF1 Bridge', 'PoC')
var midiInput = deviceDriver.mPorts.makeMidiInput('UF1 Bridge')
var midiOutput = deviceDriver.mPorts.makeMidiOutput('UF1 Bridge')
deviceDriver.makeDetectionUnit().detectPortPair(midiInput, midiOutput)
    .expectInputNameEquals('UF1 Bridge')
    .expectOutputNameEquals('UF1 Bridge')

var surface = deviceDriver.mSurface
var CH_STRIP = 0, CH_BUTTON = 1, CH_PULSE = 2
var DEV = 0x46

// Which build of this script Cubase is running: tools/install_scripts.py writes a fingerprint
// of the installed text here, and the script tells the bridge (7E) when it loads and when the
// bridge says hello, so the app can ask for Reload Scripts when Cubase still runs an older one.
var SCRIPT_ID = 'dev'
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

// ------------------------------------------------------------ surface

var onPress = {}                     // key name -> function (activeDevice)
var shiftHeld = false
function makeButton(x, y, id, name) {
    var b = surface.makeButton(x, y, 2, 1)
    b.mSurfaceValue.mMidiBinding.setInputPort(midiInput).setOutputPort(midiOutput)
        .bindToNote(CH_BUTTON, id)
    b.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        remember('n' + id, [0x90 | CH_BUTTON, id, value > 0.5 ? 127 : 0])
        if (name === 'Shift') {
            shiftHeld = value > 0.5
            try { (shiftHeld ? zoneShift : zonePlain).mAction.mActivate.trigger(gMapping) } catch (e) { oops('surface.b.mSurfaceValue.mOnProcessValueChange', e) }
        }
        if (value > 0.5 && onPress[name]) onPress[name](activeDevice)
    }
    return b
}

var fader = surface.makeFader(0, 4, 2, 8)
fader.mSurfaceValue.mMidiBinding.setInputPort(midiInput).setOutputPort(midiOutput).bindToPitchBend(0)
if (fader.mSurfaceValue.mTouchState) {
    var touch = surface.makeCustomValueVariable('faderTouch')
    touch.mMidiBinding.setInputPort(midiInput).bindToNote(CH_STRIP, 104)
    fader.mSurfaceValue.mTouchState.bindTo(touch)
}

var enc = []   // 0 above-fader pot, 1-4 V-Pots, 5 channel encoder, 6 jog
for (var e = 0; e < 7; e++) {
    var kn = surface.makeKnob(e < 5 ? e * 2 : 12 + (e - 5) * 3, e < 5 ? 0 : 4, 2, 2)
    kn.mSurfaceValue.mMidiBinding.setInputPort(midiInput)
        .bindToControlChange(CH_STRIP, 16 + e).setTypeRelativeSignedBit()
    enc.push(kn)
}
var pulse = []
for (var p = 0; p < 4; p++) {
    var pb = surface.makeButton(12 + p, 7, 1, 1)
    pb.mSurfaceValue.mMidiBinding.setInputPort(midiInput).bindToNote(CH_PULSE, p)
    pulse.push(pb)
}

var KEYS = [
    ['Pot Push', 0x08], ['V-Pot 1 Push', 0x09], ['V-Pot 2 Push', 0x0A], ['V-Pot 3 Push', 0x0B],
    ['V-Pot 4 Push', 0x0C], ['Channel Push', 0x0D], ['Channel Soft', 0x18],
    ['Soft 1', 0x19], ['Soft 2', 0x1A], ['Soft 3', 0x1B], ['Soft 4', 0x1C],
    ['Solo', 0x1D], ['Cut', 0x1E], ['Sel', 0x1F],
    ['Mode', 0x20], ['Bank Left', 0x21], ['5-8', 0x22], ['Bank Right', 0x23],
    ['Left', 0x24], ['360', 0x25], ['Right', 0x26], ['Scrub', 0x27],
    ['Nav Up', 0x28], ['Nav Left', 0x29], ['Nav Centre', 0x2A], ['Nav Right', 0x2B], ['Nav Down', 0x2C],
    ['T Left', 0x30], ['T Right', 0x31], ['Cycle', 0x32], ['Click', 0x33],
    ['T 1', 0x34], ['T 2', 0x35], ['Shift', 0x36],
    ['Flip', 0x38], ['Master', 0x39], ['Rewind', 0x3A], ['Forward', 0x3B],
    ['Stop', 0x3C], ['Play', 0x3D], ['Record', 0x3E],
    ['Foot 1', 0x00], ['Foot 2', 0x01]
]
var keys = {}
for (var k = 0; k < KEYS.length; k++)
    keys[KEYS[k][0]] = makeButton(20 + (k % 8) * 2, Math.floor(k / 8), KEYS[k][1], KEYS[k][0])

// USER 1-3 (hold MODE, key 2, 3 or 4): eight V-Pots in each (two pages of four: 5-8 flips the
// page) and the four screen keys. The bridge sends the keys on channel 5, note set * 20 + key,
// and the V-Pots on channel 5, CC 16 + set * 8 + n (relative). The script binds nothing to
// them, so each one is free for Cubase's MIDI Remote Mapping Assistant (keys: rows USER 1-3,
// columns 1-4; V-Pots: two rows of four for each USER mode, right of the keys). Whatever you
// map to a V-Pot is named on the large screen (SysEx 1C / 1D to the bridge).
var CH_USER = 4
var userKeys = []
for (var us = 0; us < 3; us++) for (var uk = 0; uk < 4; uk++) {
    var u = surface.makeButton(38 + uk * 2, us * 4, 2, 1)
    u.mSurfaceValue.mMidiBinding.setInputPort(midiInput).bindToNote(CH_USER, us * 20 + uk)
    userKeys.push(u)
}
var userPots = []
function makeUserPot(slot) {
    var kn = surface.makeKnob(47 + (slot % 4) * 2, Math.floor(slot / 8) * 4 + Math.floor((slot % 8) / 4) * 2, 2, 2)
    kn.mSurfaceValue.mMidiBinding.setInputPort(midiInput)
        .bindToControlChange(CH_USER, 16 + slot).setTypeRelativeSignedBit()
    var title = '', shown = ''
    function paint(activeDevice) {
        send(activeDevice, 'uvl' + slot, sysex(0x1C, title ? [slot].concat(ascii(title, 20), [9], ascii(shown, 10)) : [slot]))
    }
    kn.mSurfaceValue.mOnTitleChange = function (activeDevice, objectTitle, valueTitle) {
        title = String(valueTitle || objectTitle || '')
        paint(activeDevice)
        if (!title) send(activeDevice, 'uvb' + slot, sysex(0x1D, [slot, 0, 1]))
    }
    kn.mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
        shown = String(value) + (units ? ' ' + units : '')
        if (title) paint(activeDevice)
    }
    kn.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        if (title) send(activeDevice, 'uvb' + slot, sysex(0x1D, [slot, Math.round(value * 127), 0]))
    }
    return kn
}
for (var up = 0; up < 24; up++) userPots.push(makeUserPot(up))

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
            try { vars[st] = bindCommand('user' + (st === 'shift' ? 'Shift' : '') + name, c[1], c[2]) } catch (e) { oops('user_keys.bindUserKey', e) }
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
                try { vars[st] = bindCommand('userBank' + p.join('_') + st, USER_BANKS[bk][st][0], USER_BANKS[bk][st][1]) } catch (e) { oops('user_keys.bindUserBanks', e) }
            }
            btn.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
                if (value < 0.5) return
                var v = (shiftHeld && vars.shift) || vars.plain || vars.shift
                if (v) { v.setProcessValue(activeDevice, 1); v.setProcessValue(activeDevice, 0) }
            }
        })(bk)
    }
}
// ------------------------------------------------------------ mapping

var page = deviceDriver.mMapping.makePage('UF1')
bindUserBanks()
var host = page.mHostAccess
var sel = host.mTrackSelection.mMixerChannel
bindSoloMute()
var soloVar = surface.makeCustomValueVariable('uf1Solo')      // SHIFT + SOLO: the selected track soloed
page.makeValueBinding(soloVar, sel.mValue.mSolo)
var tv = host.mTransport.mValue

// channel strip = selected track, or the main output with MASTER
var stripArea = page.makeSubPageArea('Strip')
var subSel = stripArea.makeSubPage('Selected track')
var subMaster = stripArea.makeSubPage('Master')
var masterZone = host.mMixConsole.makeMixerBankZone('UF1 Master').includeOutputChannels()
var master = masterZone.makeMixerBankChannel()
var masterMode = false
// MASTER can be given another channel (a mix bus): select it, SHIFT + SEL. SHIFT + SEL while
// MASTER is lit goes back to the main output. That channel is reached by a one-channel bank
// over the whole MixConsole, shifted until it shows the chosen channel (see customSeek).
var subCustom = stripArea.makeSubPage('Assigned master')
var customZone = host.mMixConsole.makeMixerBankZone('UF1 Assigned Master')
var custom = customZone.makeMixerBankChannel()
var customLeftVar = surface.makeCustomValueVariable('uf1AssignedLeft')
var customRightVar = surface.makeCustomValueVariable('uf1AssignedRight')
page.makeActionBinding(customLeftVar, customZone.mAction.mShiftLeft)
page.makeActionBinding(customRightVar, customZone.mAction.mShiftRight)
var customTarget = null                  // { obj, index, title, here, tries }: null = the main output

page.makeValueBinding(fader.mSurfaceValue, sel.mValue.mVolume).setValueTakeOverModeJump().setSubPage(subSel)
page.makeValueBinding(enc[0].mSurfaceValue, sel.mValue.mPan).setSubPage(subSel)
page.makeValueBinding(keys['Solo'].mSurfaceValue, sel.mValue.mSolo).setTypeToggle().setSubPage(subSel)
page.makeValueBinding(keys['Cut'].mSurfaceValue, sel.mValue.mMute).setTypeToggle().setSubPage(subSel)
page.makeValueBinding(fader.mSurfaceValue, master.mValue.mVolume).setValueTakeOverModeJump().setSubPage(subMaster)
page.makeValueBinding(keys['Cut'].mSurfaceValue, master.mValue.mMute).setTypeToggle().setSubPage(subMaster)
page.makeValueBinding(fader.mSurfaceValue, custom.mValue.mVolume).setValueTakeOverModeJump().setSubPage(subCustom)
// while the bank is still on its way to the assigned channel the fader drives nothing
var subFinding = stripArea.makeSubPage('Finding master')
page.makeValueBinding(fader.mSurfaceValue, page.mCustom.makeHostValueVariable('uf1MasterFinding')).setSubPage(subFinding)
page.makeValueBinding(keys['Solo'].mSurfaceValue, custom.mValue.mSolo).setTypeToggle().setSubPage(subCustom)
page.makeValueBinding(keys['Cut'].mSurfaceValue, custom.mValue.mMute).setTypeToggle().setSubPage(subCustom)

// the channel meter above the fader (SSL's UF1 channel view): the level of the strip shown,
// the selected track or MASTER. Linear amplitude -> 0-127 = -60..0 dB, SysEx 17 to the bridge.
var selMeterVar = surface.makeCustomValueVariable('uf1SelMeter')
var masterMeterVar = surface.makeCustomValueVariable('uf1MasterMeter')
var customMeterVar = surface.makeCustomValueVariable('uf1AssignedMeter')
if (sel.mValue.mVUMeter) page.makeValueBinding(selMeterVar, sel.mValue.mVUMeter)
if (master.mValue.mVUMeter) page.makeValueBinding(masterMeterVar, master.mValue.mVUMeter)
if (custom.mValue.mVUMeter) page.makeValueBinding(customMeterVar, custom.mValue.mVUMeter)
function sendMeter(activeDevice, value, fromMaster, fromCustom) {
    if (fromMaster !== masterMode) return
    if (masterMode && !!fromCustom !== !!customTarget) return
    if (fromCustom && !customTarget.here) return
    var db = value > 0 ? 20 * Math.log(value) / Math.LN10 : -120
    var v = Math.max(0, Math.min(127, Math.round((db + 60) / 60 * 127)))
    if (activeDevice.getState('meter') === String(v)) return
    activeDevice.setState('meter', String(v))
    midiOutput.sendMidi(activeDevice, sysex(0x17, [v]))
}
selMeterVar.mOnProcessValueChange = function (activeDevice, v) { sendMeter(activeDevice, v, false) }
masterMeterVar.mOnProcessValueChange = function (activeDevice, v) { sendMeter(activeDevice, v, true) }
customMeterVar.mOnProcessValueChange = function (activeDevice, v) { sendMeter(activeDevice, v, true, true) }
// FLIP (the UF8's): the fader takes the V-Pot's job on the UF8 (pan, or the
// send level in a SEND mode), the pot above it the volume
var flipOn = false, flipIdx = 0          // 0 pan, 1-16 send
// how many sends a channel has: 16 from Cubase 16 on, 8 before. Asked of Cubase; anything but a number: 8
function sendSlots(folder) {
    var n = 0
    try { n = Number(midiremote_api.mDefaults.getNumberOfSendSlots()) || 0 } catch (e) { oops('mapping.sendSlots', e) }
    try { n = Math.max(n, Number(folder.getSize()) || 0) } catch (e) { oops('mapping.sendSlots.2', e) }
    return n >= 16 ? 16 : 8
}
var flipSubs = [], SENDS = sendSlots(sel.mSends)
for (var fs = 0; fs <= SENDS; fs++) {
    var fsub = stripArea.makeSubPage(fs ? 'Flip Send ' + fs : 'Flip Pan')
    var fval = fs ? sel.mSends.getByIndex(fs - 1).mLevel : sel.mValue.mPan
    page.makeValueBinding(fader.mSurfaceValue, fval).setValueTakeOverModeJump().setSubPage(fsub)
    page.makeValueBinding(enc[0].mSurfaceValue, sel.mValue.mVolume).setSubPage(fsub)
    page.makeValueBinding(keys['Solo'].mSurfaceValue, sel.mValue.mSolo).setTypeToggle().setSubPage(fsub)
    page.makeValueBinding(keys['Cut'].mSurfaceValue, sel.mValue.mMute).setTypeToggle().setSubPage(fsub)
    flipSubs.push(fsub)
}
function stripSub() { return pointOn ? pointSub() : masterMode ? (customTarget ? (customTarget.here ? subCustom : subFinding) : subMaster) : flipOn ? flipSubs[flipIdx] : subSel }
function showStrip(am) { try { stripSub().mAction.mActivate.trigger(am || gMapping) } catch (e) { oops('mapping.showStrip', e) } }
onPress['Master'] = function (activeDevice) { masterMode = !masterMode; showStrip() }

// track navigation
page.makeActionBinding(pulse[0].mSurfaceValue, host.mTrackSelection.mAction.mPrevTrack)
page.makeActionBinding(pulse[1].mSurfaceValue, host.mTrackSelection.mAction.mNextTrack)
page.makeActionBinding(keys['Bank Left'].mSurfaceValue, host.mTrackSelection.mAction.mPrevTrack)
page.makeActionBinding(keys['Bank Right'].mSurfaceValue, host.mTrackSelection.mAction.mNextTrack)

// transport
page.makeValueBinding(keys['Play'].mSurfaceValue, tv.mStart).setTypeToggle()
page.makeValueBinding(keys['Stop'].mSurfaceValue, tv.mStop)
page.makeValueBinding(keys['Record'].mSurfaceValue, tv.mRecord).setTypeToggle()
page.makeValueBinding(keys['Rewind'].mSurfaceValue, tv.mRewind)
page.makeValueBinding(keys['Forward'].mSurfaceValue, tv.mForward)
page.makeValueBinding(keys['Cycle'].mSurfaceValue, tv.mCycleActive).setTypeToggle()
page.makeValueBinding(keys['Click'].mSurfaceValue, tv.mMetronomeActive).setTypeToggle()

function command(sv, category, name) {
    try { page.makeCommandBinding(sv, category, name) } catch (e) { oops('mapping.command', e) }
}
function keyCommand(key, category, name) {             // yours (Keys page) in its place
    if (userKey(key)) bindUserKey(key)
    else command(keys[key].mSurfaceValue, category, name)
}
keyCommand('Left', 'Transport', 'Locate Previous Marker')
keyCommand('Right', 'Transport', 'Locate Next Marker')
keyCommand('T Left', 'Transport', 'Locate Previous Marker')
keyCommand('T Right', 'Transport', 'Locate Next Marker')
// NAV cross, as in SSL 360: centre lit = zoom; unlit = up / down select the
// previous / next track, left / right scroll the timeline under the mouse
var navArea = page.makeSubPageArea('NAV cross')
var navZoom = navArea.makeSubPage('Zoom')
var navMove = navArea.makeSubPage('Navigate')
var navZoomMode = true
function zcmd(name, category, command, sub) {
    if (userKey(name)) return                          // yours: bound below
    try { page.makeCommandBinding(keys[name].mSurfaceValue, category, command).setSubPage(sub) } catch (e) { oops('mapping.zcmd', e) }
}
zcmd('Nav Up', 'Zoom', 'Zoom In Vertically', navZoom)
zcmd('Nav Down', 'Zoom', 'Zoom Out Vertically', navZoom)
zcmd('Nav Left', 'Zoom', 'Zoom Out', navZoom)
zcmd('Nav Right', 'Zoom', 'Zoom In', navZoom)
page.makeActionBinding(keys['Nav Up'].mSurfaceValue, host.mTrackSelection.mAction.mPrevTrack).setSubPage(navMove)
page.makeActionBinding(keys['Nav Down'].mSurfaceValue, host.mTrackSelection.mAction.mNextTrack).setSubPage(navMove)
page.makeActionBinding(keys['Nav Centre'].mSurfaceValue, navMove.mAction.mActivate).setSubPage(navZoom)
page.makeActionBinding(keys['Nav Centre'].mSurfaceValue, navZoom.mAction.mActivate).setSubPage(navMove)
navZoom.mOnActivate = function (activeDevice) { navZoomMode = true; lamp(activeDevice, 'Nav Centre', 2) }
navMove.mOnActivate = function (activeDevice) { navZoomMode = false; lamp(activeDevice, 'Nav Centre', 1) }
onPress['Nav Left'] = function (activeDevice) { if (!navZoomMode) midiOutput.sendMidi(activeDevice, sysex(0x0D, [0])) }
onPress['Nav Right'] = function (activeDevice) { if (!navZoomMode) midiOutput.sendMidi(activeDevice, sysex(0x0D, [1])) }
;['Nav Up', 'Nav Down', 'Nav Left', 'Nav Right'].forEach(function (k) {   // yours: while the cross zooms
    if (userKey(k)) bindUserKey(k, null, function () { return navZoomMode })
})
// keys 1 and 2 above the transport: Cubase's two left zones
// (SHIFT + key: only the lamp, to put it right; see zoneOn)
var zoneArea = page.makeSubPageArea('Zone keys')
var zonePlain = zoneArea.makeSubPage('Plain'), zoneShift = zoneArea.makeSubPage('Shift')
function zoneCommand(key, name) {
    if (userKey(key)) return                           // yours: bound with the lamps (displays)
    try { page.makeCommandBinding(keys[key].mSurfaceValue, 'Window Zones', name).setSubPage(zonePlain) } catch (e) { oops('mapping.zoneCommand', e) }
    page.makeValueBinding(keys[key].mSurfaceValue, page.mCustom.makeHostValueVariable('zoneShift' + key)).setSubPage(zoneShift)
}
zoneCommand('T 1', 'Show/Hide Channel Left Zone')
zoneCommand('T 2', 'Show/Hide Left Zone')
// jog wheel modes, chosen with SCRUB (as Rea-Sixty's jog modes)
var jogArea = page.makeSubPageArea('Jog')
var JOG = [
    ['CURSOR', 'Transport', 'Nudge Cursor Left', 'Transport', 'Nudge Cursor Right'],
    ['MARKERS', 'Transport', 'Locate Previous Marker', 'Transport', 'Locate Next Marker'],
    ['EVENTS', 'Nudge', 'Left', 'Nudge', 'Right'],
    ['ZOOM', 'Zoom', 'Zoom Out', 'Zoom', 'Zoom In'],
    ['TRACKS']
]
for (var uj = 0; uj < JOG.length; uj++)                 // your jog modes (Keys page)
    if (USER_JOG[JOG[uj][0]]) JOG[uj] = [JOG[uj][0]].concat(USER_JOG[JOG[uj][0]])
var jogSubs = [], jogMode = 0, gMapping = null
for (var jm = 0; jm < JOG.length; jm++) {
    var js = jogArea.makeSubPage(JOG[jm][0])
    jogSubs.push(js)
    if (JOG[jm].length > 1) {
        try {
            page.makeCommandBinding(pulse[2].mSurfaceValue, JOG[jm][1], JOG[jm][2]).setSubPage(js)   // jog ccw
            page.makeCommandBinding(pulse[3].mSurfaceValue, JOG[jm][3], JOG[jm][4]).setSubPage(js)   // jog cw
        } catch (e) { oops('mapping.zoneCommand.2', e) }
    }
}
page.makeActionBinding(pulse[2].mSurfaceValue, host.mTrackSelection.mAction.mPrevTrack).setSubPage(jogSubs[4])
page.makeActionBinding(pulse[3].mSurfaceValue, host.mTrackSelection.mAction.mNextTrack).setSubPage(jogSubs[4])
function showJog(activeDevice) {
    send(activeDevice, 'cs', sysex(0x07, ascii(jogMode ? 'JOG ' + JOG[jogMode][0] : stripType(), 12)))
    lamp(activeDevice, 'Scrub', jogMode ? 2 : 1)
}
for (var jm2 = 0; jm2 < JOG.length; jm2++) {
    (function (i) {
        jogSubs[i].mOnActivate = function (activeDevice) { jogMode = i; showJog(activeDevice) }
    })(jm2)
}
onPress['Scrub'] = function (activeDevice) {
    if (gMapping) jogSubs[(jogMode + 1) % JOG.length].mAction.mActivate.trigger(gMapping)
}

// V-Pots 1-4 = Focus Quick Controls 1-4, except on a synth track (below)
var qc = host.mFocusedQuickControls
var qcLast = [[], [], [], []]         // the Quick Control lines, shown again after a synth
function qcShow(activeDevice, i, key, msg) {
    qcLast[i][key === 'qcl' ? 0 : 1] = msg
    if (!synthOn) send(activeDevice, key + i, msg)
}
function wireQc(i) {
    var v = qc.getByIndex(i)
    page.makeValueBinding(enc[i + 1].mSurfaceValue, v)
    var title = ''
    var empty = true
    v.mOnTitleChange = function (activeDevice, am, objectTitle, valueTitle) {
        title = valueTitle ? PluginRoles.label(valueTitle, { synth: true }) : ''
        empty = !title
        if (empty) {
            qcShow(activeDevice, i, 'qcl', sysex(0x09, [i]))
            qcShow(activeDevice, i, 'qcb', sysex(0x0A, [i, 0, 0, 1]))
        }
    }
    enc[i + 1].mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
        if (empty) return
        qcShow(activeDevice, i, 'qcl', sysex(0x09,
            [i].concat(ascii(title, 20), [9], ascii(String(value) + (units ? ' ' + units : ''), 10))))
    }
    enc[i + 1].mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        if (empty) return
        qcShow(activeDevice, i, 'qcb', sysex(0x0A, [i, Math.round(value * 127), 0, 0]))
    }
}
for (var q = 0; q < 4; q++) wireQc(q)

// ---- synth tracks: V-Pots 1-4 = Cutoff, Reso, Env Amt, Drive, the first four
// controls of the UF8's LAYER 2 FILTER page, whatever the UF8 is showing.
// The bridge sends their turns as SysEx 10 while this is on (command 0E).
// ---- EQ graph on the UF1 screen: the selected track's first active EQ or
// channel-strip insert, else Cubase's own channel EQ. The script sends the
// bands (SysEx 11); the bridge draws the curve.
var eqSrc = null                     // { obj, name, params } being drawn
var eqCls = {}                       // 'obj:cid' -> its params, or null if it isn't an EQ we draw
var eqPending = false
function eqText(obj) { return function (q) { return PluginRoles.shown(da, gMapping, obj, q.tag) } }
function eqParamsFor(p) {
    var key = p.obj + ':' + p.cid
    if (!(key in eqCls)) {
        var ps = null
        try { ps = PluginRoles.params(da, gMapping, p.obj); if (!PluginRoles.eqModelFor(p.name, p.cid, ps, eqText(p.obj))) ps = null }
        catch (e) { ps = null }
        eqCls[key] = ps
    }
    return eqCls[key]
}
function eqFind() {
    var list = [], i, ps, base = -1
    try { list = PluginRoles.inserts(da, gMapping) } catch (e) { oops('synth_eq.eqFind', e) }
    try { base = da.getBaseObjectID(gMapping) } catch (e) { oops('synth_eq.eqFind.2', e) }
    if (eqPick && eqPick.base !== base) eqPick = null
    if (base !== eqBase) {                     // a new track: slots 1-4, or 5-8 when only those hold EQs
        eqBase = base
        var lo = false, hi = false
        for (i = 0; i < list.length; i++) {
            if (!eqParamsFor(list[i]) && !PluginRoles.PROGRAM_EQ.test(list[i].name || '')) continue
            if (list[i].slot <= 4) lo = true
            else if (list[i].slot <= 8) hi = true
        }
        eqPage = !lo && hi ? 1 : 0
    }
    eqKeys = [null, null, null, null]
    var first = null, picked = null
    for (i = 0; i < list.length; i++) {
        var p = list[i], byp = '', on = ''
        try { byp = String(da.getParameterDisplayValue(gMapping, p.slotObj, PluginRoles.TAG_SLOT_BYPASS)) } catch (e) { oops('synth_eq.eqFind.3', e) }
        try { on = String(da.getParameterDisplayValue(gMapping, p.slotObj, 4098)) } catch (e) { oops('synth_eq.eqFind.4', e) }
        var active = !(/^on$/i.test(byp) || /^off$/i.test(on))          // not bypassed / deactivated
        ps = eqParamsFor(p)
        if (!ps && !PluginRoles.PROGRAM_EQ.test(p.name || '')) continue  // not an EQ
        var ki = p.slot - 1 - eqPage * 4                                  // keys 1-4 = insert slots 1-4 (or 5-8)
        if (ki >= 0 && ki < 4) eqKeys[ki] = { slotObj: p.slotObj, slot: p.slot, name: p.name, active: active }
        if (!ps) continue                                                 // a Pultec: a key, no graph
        var src = { obj: p.obj, name: p.name, cid: p.cid, params: ps, slotObj: p.slotObj, off: !active }
        if (eqPick && p.slotObj === eqPick.slotObj) picked = src
        if (active && !first) first = src
    }
    if (picked || first) return picked || first
    var st = null
    try { st = PluginRoles.stripEq(da, gMapping) } catch (e) { oops('synth_eq.eqFind.5', e) }
    if (st && (ps = eqParamsFor(st))) return { obj: st.obj, name: st.name, cid: st.cid, params: ps, slotObj: st.slotObj, channel: true }
    return null
}
function eqSend(activeDevice) {
    var model = null
    if (eqSrc) try { model = PluginRoles.eqModelFor(eqSrc.name, eqSrc.cid, eqSrc.params, eqText(eqSrc.obj)) } catch (e) { oops('synth_eq.eqSend', e) }
    if (model && eqSrc.off) model.on = false
    send(activeDevice, 'eq', sysex(0x11, PluginRoles.eqBytes(model)))
    paintSoftKeys(activeDevice)
}

// ---- soft keys 1-4 above the screen: the MODE picked on the bridge (hold MODE)
// EQ mode: one key for each EQ insert on the selected track (first four), its
// name below the key, lit while the insert is active. Press: its window;
// SHIFT + press: active / bypassed. The graph shows the EQ last pressed.
var eqMode = true                    // bridge SysEx 15: 1 = EQ mode
var eqKeys = [null, null, null, null]   // per key: { slotObj, slot, name, active } or null
var eqPage = 0                       // 0: keys = insert slots 1-4, 1: slots 5-8 (the 5-8 key)
var eqBase = -2                      // the track the page was chosen for
var EQ_DIM_WHITE = [127, 127, 127], EQ_GREEN = [0, 127, 0]
var eqPick = null                    // { base, slotObj }: the EQ last pressed, on the graph
var editorOpen = false, instOpen = false
var editorVar = surface.makeCustomValueVariable('selEditorOpen')
var instOpenVar = surface.makeCustomValueVariable('selInstOpen')
try { page.makeValueBinding(editorVar, sel.mValue.mEditorOpen) } catch (e) { oops('soft_keys_modes.load', e) }
try { page.makeValueBinding(instOpenVar, sel.mValue.mInstrumentOpen) } catch (e) { oops('soft_keys_modes.load.2', e) }
editorVar.mOnProcessValueChange = function (activeDevice, v) { editorOpen = v > 0.5; paintSoftKeys(activeDevice) }
instOpenVar.mOnProcessValueChange = function (activeDevice, v) { instOpen = v > 0.5; paintSoftKeys(activeDevice) }
// the EQ the graph, the UC1 and the windows are on: the one last pressed,
// else the one the graph picked by itself
// Cubase doesn't always report an insert's bypass / on switch to the script, so
// the bridge's poll re-reads the four keys' slots and redraws when one changed
function eqKeysStale() {
    if (!eqMode || masterMode || !da || !gMapping) return false
    for (var i = 0; i < 4; i++) {
        var k = eqKeys[i]
        if (!k) continue
        var byp = '', on = ''
        try { byp = String(da.getParameterDisplayValue(gMapping, k.slotObj, PluginRoles.TAG_SLOT_BYPASS)) } catch (e) { return true }
        try { on = String(da.getParameterDisplayValue(gMapping, k.slotObj, 4098)) } catch (e) { oops('soft_keys_modes.eqKeysStale', e) }
        if (!(/^on$/i.test(byp) || /^off$/i.test(on)) !== k.active) return true
    }
    return false
}
function eqSelected() {
    if (eqPick) return eqPick.slotObj
    return eqSrc && !eqSrc.channel ? eqSrc.slotObj : null
}
onPress['5-8'] = function (activeDevice) {
    if (!eqMode || masterMode) return
    eqPage = eqPage ? 0 : 1
    eqCheck(activeDevice)
}
function eqLabel(name) {
    var t = String(name || ''), was
    do {                                           // "UADx Pultec EQP-1A EQ" -> "Pultec EQP-1A"
        was = t
        t = t.replace(/^(UADx?|bx_console|bx|Pulsar|VM|SSL|Native|Waves|Slate|Brainworx|Plugin Alliance|Harrison|Eiosis|elysia|_)[\s_]*/i, '')
    } while (t !== was)
    t = t.replace(/\s*\((stereo|mono)\)$/i, '')
    var u = t.replace(/\s+(EQ|Channel Strip|Channel)$/i, '')
    if (u.length > 3) t = u                         // "Inf EQ" keeps its EQ
    t = t.replace(/Channel Strip/i, 'Ch Strip')
    while (t.length > 13 && t.indexOf(' ') > 0) t = t.substr(t.indexOf(' ') + 1)   // "Focusrite Red 2" -> "Red 2"
    return (t || String(name || '')).substr(0, 13)
}
for (var sk = 0; sk < 4; sk++) (function (i) {
    onPress['Soft ' + (i + 1)] = function (activeDevice) {
        if (!eqMode || masterMode || !ensureDirectAccess() || !gMapping) return
        var k = eqKeys[i]
        if (!k) return
        var base = -1
        try { base = da.getBaseObjectID(gMapping) } catch (e) { oops('soft_keys_modes.eqLabel', e) }
        eqPick = { base: base, slotObj: k.slotObj }
        midiOutput.sendMidi(activeDevice, sysex(0x16, [k.slot & 0x7F]))   // the UC1 follows this EQ too
        if (shiftHeld) {                           // SHIFT: active / bypassed
            try { da.setParameterProcessValue(gMapping, k.slotObj, PluginRoles.TAG_SLOT_BYPASS, k.active ? 1 : 0) } catch (e) { oops('soft_keys_modes.eqLabel.2', e) }
        } else {                                   // its window
            var open = ''
            try { open = String(da.getParameterDisplayValue(gMapping, k.slotObj, PluginRoles.TAG_SLOT_EDIT)) } catch (e) { oops('soft_keys_modes.eqLabel.3', e) }
            try { da.setParameterProcessValue(gMapping, k.slotObj, PluginRoles.TAG_SLOT_EDIT, /^on$/i.test(open) ? 0 : 1) } catch (e) { oops('soft_keys_modes.eqLabel.4', e) }
        }
        eqCheck(activeDevice)
    }
})(sk)
onPress['Channel Soft'] = function (activeDevice) {   // as the selected track's top soft key on the UF8
    if (masterMode) return
    if (shiftHeld) editorVar.setProcessValue(activeDevice, editorOpen ? 0 : 1)
    else instOpenVar.setProcessValue(activeDevice, instOpen ? 0 : 1)
}
function paintSoftKeys(activeDevice) {
    for (var i = 0; i < 4; i++) {
        var k = eqMode && !masterMode ? eqKeys[i] : null
        send(activeDevice, 'skl' + i, sysex(0x0F, [i].concat(ascii(k ? eqLabel(k.name) : '', 13))))
        // no EQ: dark; bypassed: dim white; active: dim green; active + selected: bright green
        if (!k) lamp(activeDevice, 'Soft ' + (i + 1), 0)
        else if (!k.active) lamp(activeDevice, 'Soft ' + (i + 1), 1, EQ_DIM_WHITE)
        else lamp(activeDevice, 'Soft ' + (i + 1), k.slotObj === eqSelected() ? 2 : 1, EQ_GREEN)
    }
    lamp(activeDevice, '5-8', eqMode && !masterMode ? (eqPage ? 2 : 1) : 0)
    var c = shown.sel.col || [127, 127, 127, 1], rgb = c.slice(0, 3)
    if (rgb[0] + rgb[1] + rgb[2] < 20) rgb = [127, 127, 127]     // a black track still shows
    // no label above the channel display (the UF1's init leaves SSL's "BYPASS" there):
    // the colour bar names the channel type
    send(activeDevice, 'chsoft', sysex(0x1B, []))
    lamp(activeDevice, 'Channel Soft', masterMode || c[3] === 0 ? 0 : (instOpen || editorOpen) ? 2 : 1, rgb)
}
function eqCheck(activeDevice) {
    if (!ensureDirectAccess() || !gMapping) return
    eqPending = false
    eqSrc = eqFind()
    eqSend(activeDevice)
}

var synthOn = false, synthObj = -1, synthName = '', synthFour = [], synthBase = -1, pendingSynth = false
var synthCache = {}
function synthCheck(activeDevice) {
    if (!ensureDirectAccess() || !gMapping) return
    var base = -1
    try { base = da.getBaseObjectID(gMapping) } catch (e) { oops('soft_keys_modes.synthCheck', e) }
    if (base === synthBase) { pendingSynth = true; return }     // Cubase hasn't switched yet
    pendingSynth = false
    synthBase = base
    eqCheck(activeDevice)
    var inst = null, four = null
    try { inst = PluginRoles.instrument(da, gMapping) } catch (e) { oops('soft_keys_modes.synthCheck.2', e) }
    if (inst) {
        var key = inst.obj + ':' + inst.cid
        if (!synthCache[key]) {
            try { var r = PluginRoles.synthPages(inst.name, inst.cid, PluginRoles.params(da, gMapping, inst.obj)); synthCache[key] = r.qc ? [] : r.pages[0] }
            catch (e) { synthCache[key] = [] }
        }
        four = synthCache[key].slice(0, 4)
        if (!four[0] && !four[1] && !four[2] && !four[3]) four = null
    }
    setSynth(activeDevice, inst, four)
}
function setSynth(activeDevice, inst, four) {
    var on = !!four
    if (on !== synthOn) midiOutput.sendMidi(activeDevice, sysex(0x0E, [on ? 1 : 0]))
    synthOn = on
    synthObj = on ? inst.obj : -1
    synthName = on ? inst.name : ''
    synthFour = four || []
    if (on) {
        send(activeDevice, 'hdr', sysex(0x0B, ascii('CUBASE|' + synthName + ' FILTER', 40)))
        for (var i = 0; i < 4; i++) paintSynthPot(activeDevice, i)
    } else {
        send(activeDevice, 'hdr', sysex(0x0B, ascii('CUBASE|QUICK CONTROLS', 40)))
        for (var j = 0; j < 4; j++) {
            if (qcLast[j][0]) send(activeDevice, 'qcl' + j, qcLast[j][0])
            if (qcLast[j][1]) send(activeDevice, 'qcb' + j, qcLast[j][1])
        }
    }
}
function paintSynthPot(activeDevice, i) {
    var p = synthFour[i]
    if (!p) {
        send(activeDevice, 'qcl' + i, sysex(0x09, [i]))
        send(activeDevice, 'qcb' + i, sysex(0x0A, [i, 0, 0, 1]))
        return
    }
    var v = 0
    try { v = da.getParameterProcessValue(gMapping, synthObj, p.param.tag) } catch (e) { oops('soft_keys_modes.paintSynthPot', e) }
    send(activeDevice, 'qcl' + i, sysex(0x09,
        [i].concat(ascii(p.label, 20), [9], ascii(PluginRoles.shown(da, gMapping, synthObj, p.param.tag), 10))))
    send(activeDevice, 'qcb' + i, sysex(0x0A, [i, Math.round(v * 127), 0, 0]))
}
function synthTurn(activeDevice, i, d) {
    if (!synthOn || i > 3 || !synthFour[i] || !gMapping) return
    try { PluginRoles.nudgeParam(da, gMapping, synthObj, synthFour[i].param, 0.01 * d, true) } catch (e) { oops('soft_keys_modes.synthTurn', e) }
    paintSynthPot(activeDevice, i)
}

// ------------------------------------------------------------ displays

var panLine = ''
var shown = { sel: { name: '', col: [0, 0, 0, 0], type: '' }, master: { name: 'Master', col: [127, 127, 127, 1] },
              custom: { name: '', col: [127, 127, 127, 1], type: '' } }
function shownMaster() {
    if (!customTarget) return { name: shown.master.name, col: shown.master.col, type: 'OUTPUT', line: 'Main output' }
    if (!customTarget.here) return { name: customTarget.title, col: [127, 127, 127, 1], type: '', line: 'Finding...' }
    return { name: shown.custom.name, col: shown.custom.col, type: shown.custom.type, line: 'Assigned master' }
}
function paintStrip(activeDevice, am) {
    if (pointOn) { lamp(activeDevice, 'Master', 1); pointPaint(activeDevice); return }
    var d = masterMode ? shownMaster() : shown.sel
    send(activeDevice, 'name', sysex(0x01, ascii(d.name, 24)))
    send(activeDevice, 'col', sysex(0x02, colourOf(d)))
    if (masterMode) send(activeDevice, 'num', sysex(0x06, []))
    else trackNumber(activeDevice, am)
    send(activeDevice, 'line', sysex(0x03, ascii(masterMode ? d.line : panLine, 19)))
    lamp(activeDevice, 'Master', masterMode ? 2 : 1)
    showJog(activeDevice)
}
// the channel type on the colour bar: AUDIO, INST, BUS, FX, INPUT, OUTPUT
// input channels have no colour in Cubase: grey (SSL's "White" cell), as on the UF8
function colourOf(d) {
    var c = d.col || [0, 0, 0, 0]
    return d.type === 'INPUT' && c[0] + c[1] + c[2] < 20 ? [64, 64, 64, 1] : c
}
function stripType() { return pointOn ? (pointHeld ? 'HOLD' : 'POINT') : masterMode ? shownMaster().type : shown.sel.type }
function selTypeCheck(activeDevice, am) {
    var t = ''
    if (ensureDirectAccess() && (am || gMapping)) t = PluginRoles.channelType(da, am || gMapping)
    if (t !== shown.sel.type) {
        shown.sel.type = t
        showJog(activeDevice)
        if (!masterMode && !pointOn) { send(activeDevice, 'col', sysex(0x02, colourOf(shown.sel))); trackNumber(activeDevice, am || gMapping) }
    }
}

// SHIFT + SEL: the selected channel becomes MASTER; in MASTER, back to the main output
function pressVar(activeDevice, v) { v.setProcessValue(activeDevice, 1); v.setProcessValue(activeDevice, 0) }
var cda = null
function customAccess() {
    if (cda === null) {
        try { cda = host.makeDirectAccess(custom) } catch (e) { cda = false }
        try { if (cda && cda.activate && gMapping) cda.activate(gMapping) } catch (e) { oops('displays.customAccess', e) }
    }
    return cda || null
}
function masterLog(t) { try { console.log('UF1 MASTER: ' + t) } catch (e) { } }
onPress['Sel'] = function (activeDevice) {
    if (!shiftHeld) return
    if (masterMode) {
        if (customTarget) masterLog('back to the main output')
        customTarget = null
    } else {
        if (!ensureDirectAccess() || !gMapping) return
        try {
            var obj = da.getBaseObjectID(gMapping)
            customTarget = { obj: obj, index: da.getMixerChannelIndex(gMapping, obj), title: shown.sel.name, here: false, tries: 0 }
            masterLog('assigned to ' + customTarget.title + ' (mixer channel ' + (customTarget.index + 1) + ')')
        } catch (e) { customTarget = null }
        customSeek(activeDevice)
    }
    showStrip()
    paintStrip(activeDevice, gMapping)
}
// shift the one-channel bank toward the chosen channel; each poll checks and steps again
// (inserting or moving channels moves it, and it follows)
function customSeek(activeDevice) {
    var t = customTarget, d = customAccess(), am = gMapping
    if (!t || !d || !am) return
    var here, at, want = t.index
    try { here = d.getBaseObjectID(am); at = d.getMixerChannelIndex(am, here) } catch (e) { return }
    try { want = d.getMixerChannelIndex(am, t.obj) } catch (e) { oops('displays.customSeek', e) }
    if (want < 0 || want === undefined) want = t.index
    var found = at === want && (here === t.obj || shown.custom.name === t.title)
    if (found !== t.here) {
        t.here = found
        t.tries = 0
        if (found) { t.index = at; masterLog('found ' + t.title) }
        if (masterMode) { showStrip(); paintStrip(activeDevice, am) }
    }
    if (found) return
    if (++t.tries > 60) {                    // ~8 seconds without finding it: the main output again
        masterLog('could not reach ' + t.title + ': back to the main output')
        customTarget = null
        if (masterMode) { showStrip(); paintStrip(activeDevice, am) }
        return
    }
    var n = Math.min(32, Math.abs(want - at))
    for (var k = 0; k < n; k++) pressVar(activeDevice, want > at ? customRightVar : customLeftVar)
}
custom.mOnTitleChange = function (activeDevice, am, title) {
    shown.custom.name = String(title || '')
    gMapping = am
    var d = customAccess()
    shown.custom.type = d ? PluginRoles.channelType(d, am) : ''
    customSeek(activeDevice)
    if (masterMode && customTarget && customTarget.here) paintStrip(activeDevice, am)
}
custom.mOnColorChange = function (activeDevice, am, r, g, b, a, isActive) {
    shown.custom.col = [Math.round(r * 127), Math.round(g * 127), Math.round(b * 127), 1]
    if (masterMode && customTarget && customTarget.here) send(activeDevice, 'col', sysex(0x02, colourOf(shown.custom)))
}
sel.mOnTitleChange = function (activeDevice, am, title) {
    shown.sel.name = title
    gMapping = am
    selTypeCheck(activeDevice, am)
    if (!masterMode) paintStrip(activeDevice, am)
    pointTrack(activeDevice)
    synthCheck(activeDevice)
    potWidth = false                                 // the UF8 says if this track's strip is in width mode
    selPanCheck()
    widthRoute(activeDevice)
}
sel.mOnColorChange = function (activeDevice, am, r, g, b, a, isActive) {
    shown.sel.col = [Math.round(r * 127), Math.round(g * 127), Math.round(b * 127), isActive ? 1 : 0]
    if (!masterMode && !pointOn) send(activeDevice, 'col', sysex(0x02, colourOf(shown.sel)))
    paintSoftKeys(activeDevice)
}
master.mOnTitleChange = function (activeDevice, am, title) {
    shown.master.name = title || 'Master'
    if (masterMode) paintStrip(activeDevice, am)
}
subSel.mOnActivate = function (activeDevice, am) { masterMode = false; paintStrip(activeDevice, am); paintSoftKeys(activeDevice); widthRoute(activeDevice) }
subFinding.mOnActivate = function (activeDevice, am) { masterMode = true; paintStrip(activeDevice, am); paintSoftKeys(activeDevice); widthRoute(activeDevice) }
subCustom.mOnActivate = function (activeDevice, am) { masterMode = true; paintStrip(activeDevice, am); paintSoftKeys(activeDevice); widthRoute(activeDevice) }
subMaster.mOnActivate = function (activeDevice, am) { masterMode = true; paintStrip(activeDevice, am); paintSoftKeys(activeDevice); widthRoute(activeDevice) }
for (var fa = 0; fa < flipSubs.length; fa++)
    flipSubs[fa].mOnActivate = function (activeDevice, am) { masterMode = false; paintStrip(activeDevice, am); paintSoftKeys(activeDevice) }

// keys 1 and 2: amber while the zone they show is open. Cubase doesn't tell a script whether a
// window zone is open, so this follows the presses: open / closed with the mouse it can be the
// other way round until the next press. SHIFT + key: the lamp only (no command), to put it right.
var zoneOn = { 'T 1': false, 'T 2': false }
function paintZoneLamps(activeDevice) {
    for (var z in zoneOn) lamp(activeDevice, z, zoneOn[z] ? 2 : 1)
}
;['T 1', 'T 2'].forEach(function (z) {
    var toggle = function (activeDevice) { zoneOn[z] = !zoneOn[z]; paintZoneLamps(activeDevice) }
    if (!userKey(z)) { onPress[z] = toggle; return }
    // yours (Keys page): SHIFT's own job puts the lamp right; a Window Zones command keeps it following
    bindUserKey(z, toggle, null, function (activeDevice, c) {
        if (c && c[0] === 'cmd' && c[1] === 'Window Zones') toggle(activeDevice)
    })
})

// key lamps (bridge command 0C): dim = the key does something here; keys
// bound to an on/off in Cubase are lit by Cubase through their binding.
var LAMPS = ['Mode', 'Scrub', 'Bank Left', 'Bank Right', 'Left', 'Right', 'T Left', 'T Right', 'Cycle', 'Click',
             'T 1', 'T 2', 'Shift', 'Master', 'Rewind', 'Forward', 'Stop', 'Play', 'Record',
             'Nav Up', 'Nav Left', 'Nav Centre', 'Nav Right', 'Nav Down', '360']
var FOLLOW = { 'Cycle': 1, 'Click': 1, 'Play': 1, 'Stop': 1, 'Record': 1, 'Rewind': 1, 'Forward': 1 }
var keyId = {}
for (var kk = 0; kk < KEYS.length; kk++) keyId[KEYS[kk][0]] = KEYS[kk][1]
var LAMP_COLOUR = { 'Play': [0, 127, 0], 'Record': [127, 0, 0], 'Cycle': [64, 0, 127], 'Click': [127, 80, 0],
                    'T 1': [127, 80, 0], 'T 2': [127, 80, 0] }
var LAMP_OFF_COLOUR = { 'Click': [127, 127, 127], 'Cycle': [127, 127, 127], 'T 1': [127, 127, 127], 'T 2': [127, 127, 127] }   // dim white when off
function lamp(activeDevice, name, state, rgb) {
    var c = rgb || LAMP_COLOUR[name] || []
    if (!rgb && LAMP_OFF_COLOUR[name]) c = (c.length ? c : [127, 127, 127]).concat(LAMP_OFF_COLOUR[name])
    send(activeDevice, 'lamp' + name, sysex(0x0C, [keyId[name], state].concat(c)))
}
fader.mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
    if (pointOn) return                                // pointPaint shows it
    send(activeDevice, 'db', sysex(0x04, ascii(String(value).replace(/\s*dB\s*$/i, ''), 6)))
}
fader.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
    if (pointOn && pointFrom === 'touched') { pointFader(activeDevice, value); return }
    var v = Math.round(value * 16383)
    remember('pb', [0xE0, v & 0x7F, (v >> 7) & 0x7F])
}
enc[0].mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
    if (masterMode || widthActive()) return
    var val = String(value), label = flipOn ? 'Vol' : 'Pan'
    var line = label + new Array(Math.max(1, 19 - label.length - val.length) + 1).join(' ') + val
    panLine = line
    if (pointOn) return
    send(activeDevice, 'line', sysex(0x03, ascii(line, 19)))
}
var panBar = null
enc[0].mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
    panBar = sysex(0x05, [Math.round(value * 127), flipOn && !masterMode ? 0 : 1])
    if (widthActive()) return
    send(activeDevice, 'bar', panBar)
}

// ---- the pot on a Stereo Combined Panner: the same as the selected track's UF8 V-Pot.
// Cubase's pan value only reaches the panner's left edge, so the script reads and writes
// both edges; the bridge sends the pot's turns here as SysEx 18 while this is on (we tell
// it with SysEx 18 <0|1>). Turn = move the image (keeping its width); push = width mode
// (turn = width), shared with the UF8 strip (SysEx 1A out, 19 in); SHIFT + push = centre
// and full width. Display: "-30 +50" (nothing at full width), or "Width 60%".
var TAG_PAN_L = 4201, TAG_PAN_R = 4204, TAG_STEREO_MODE = 4302
var selPanObj = -1, selCombined = false, potSx = -1, panPolls = 0, potWidth = false
function widthActive() { return selCombined && !pointOn && !masterMode && !flipOn }
function selPanCheck() {
    selPanObj = -1; selCombined = false
    if (!ensureDirectAccess() || !gMapping) return
    try {
        var am = gMapping, base = da.getBaseObjectID(am), n = da.getNumberOfChildObjects(am, base)
        for (var k = 0; k < n; k++) {
            var id = da.getChildObjectID(am, base, k)
            if (!/panner/i.test(String(da.getObjectTitle(am, id) || ''))) continue
            try { da.getParameterProcessValue(am, id, TAG_PAN_R) } catch (e) { continue }
            selPanObj = id
            selCombined = /combined/i.test(String(da.getParameterDisplayValue(am, id, TAG_STEREO_MODE)))
            return
        }
    } catch (e) { oops('combined_panner.selPanCheck', e) }
}
function widthRoute(activeDevice) {
    var on = widthActive() ? 1 : 0
    if (on !== potSx) {
        potSx = on
        midiOutput.sendMidi(activeDevice, sysex(0x18, [on]))
        if (!on) {                         // the pan line and bar back
            if (!pointOn) send(activeDevice, 'line', sysex(0x03, ascii(panLine, 19)))
            if (panBar) send(activeDevice, 'bar', panBar)
        }
    }
    if (on) paintWidth(activeDevice)
}
function edges() {
    return { l: da.getParameterProcessValue(gMapping, selPanObj, TAG_PAN_L), r: da.getParameterProcessValue(gMapping, selPanObj, TAG_PAN_R) }
}
function edgeText(v) { var n = Math.round((v - 0.5) * 200); return n < 0 ? String(n) : n > 0 ? '+' + n : 'C' }
function lineOf(label, val) { return label + new Array(Math.max(1, 19 - label.length - val.length) + 1).join(' ') + val }
function paintWidth(activeDevice) {
    var e
    try { e = edges() } catch (err) { return }
    var w = Math.abs(e.r - e.l), full = Math.min(e.l, e.r) < 0.005 && Math.max(e.l, e.r) > 0.995
    if (potWidth) {
        send(activeDevice, 'line', sysex(0x03, ascii(lineOf('Width', Math.round(w * 100) + '%'), 19)))
        send(activeDevice, 'bar', sysex(0x05, [Math.round(w * 127), 0]))
    } else {
        send(activeDevice, 'line', sysex(0x03, ascii(lineOf('Pan', full ? '' : edgeText(e.l) + ' ' + edgeText(e.r)), 19)))
        send(activeDevice, 'bar', sysex(0x05, [Math.round((e.l + e.r) / 2 * 127), 1]))
    }
}
function widthTurn(activeDevice, d) {
    if (!widthActive()) return
    var e
    try { e = edges() } catch (err) { return }
    var step = (shiftHeld ? 0.002 : 0.01) * d, l = e.l, r = e.r
    if (potWidth) {                        // width about the image's centre, kept inside the field
        var c = (l + r) / 2, flip = r < l, w = Math.max(0, Math.min(1, Math.abs(r - l) + 2 * step))
        w = Math.min(w, 2 * Math.min(c, 1 - c))
        l = c - (flip ? -w : w) / 2; r = c + (flip ? -w : w) / 2
    } else {                               // move the image, keeping its width
        step = Math.max(-Math.min(l, r), Math.min(1 - Math.max(l, r), step))
        l += step; r += step
    }
    try {
        da.setParameterProcessValue(gMapping, selPanObj, TAG_PAN_L, l)
        da.setParameterProcessValue(gMapping, selPanObj, TAG_PAN_R, r)
    } catch (err) { oops('combined_panner.widthTurn', err) }
    paintWidth(activeDevice)
}
onPress['Pot Push'] = function (activeDevice) {
    if (!widthActive()) return
    if (shiftHeld) {                       // SHIFT + push: centre, full width
        try {
            da.setParameterProcessValue(gMapping, selPanObj, TAG_PAN_L, 0)
            da.setParameterProcessValue(gMapping, selPanObj, TAG_PAN_R, 1)
        } catch (e) { oops('combined_panner.widthTurn.2', e) }
    } else {
        potWidth = !potWidth
        midiOutput.sendMidi(activeDevice, sysex(0x1A, [potWidth ? 1 : 0]))   // the UF8 strip follows
    }
    paintWidth(activeDevice)
}

// track number, via direct access. Created on page activation, never at load
// time: makeDirectAccess during script load makes Cubase log
// "DukValue is uninitialized".
var da = null
function ensureDirectAccess() {
    if (!da) {
        try { da = host.makeDirectAccess(sel) } catch (e) { da = null }
        if (da) {
            da.mOnParameterChange = function (activeDevice, am, objID, tag) {
                gMapping = am
                if (pendingSynth) synthCheck(activeDevice)
                pointHeard(activeDevice, objID, tag)
                if (eqSrc && objID === eqSrc.obj) eqSend(activeDevice)
                else if (eqPending || tag === 4098 || tag === PluginRoles.TAG_SLOT_BYPASS || tag === PluginRoles.TAG_SLOT_TYPE) eqCheck(activeDevice)
                if (synthOn && objID === synthObj)
                    for (var i = 0; i < 4; i++) if (synthFour[i] && synthFour[i].param.tag === tag) paintSynthPot(activeDevice, i)
            }
            da.mOnObjectChange = function (activeDevice, am, objID) {
                gMapping = am
                if (pendingSynth) synthCheck(activeDevice)
                eqCheck(activeDevice)           // an insert added, swapped or removed
            }
            da.mOnObjectWillBeRemoved = function (activeDevice, am, objID) {
                for (var k in synthCache) if (parseInt(k, 10) === objID) delete synthCache[k]
                if (touched && touched.obj === objID) touched = null
                if (objID === synthObj) { synthBase = -1; pendingSynth = true }
                for (var e in eqCls) if (parseInt(e, 10) === objID) delete eqCls[e]
                if (eqSrc && objID === eqSrc.obj) { eqSrc = null; eqPending = true }
            }
        }
    }
    return da
}
function trackNumber(activeDevice, am) {
    if (!da) return
    // Cubase's own track number (the index counts from 1); inputs and outputs carry none
    if (shown.sel.type === 'INPUT' || shown.sel.type === 'OUTPUT') { send(activeDevice, 'num', sysex(0x06, [])); return }
    try {
        var idx = da.getMixerChannelIndex(am, da.getBaseObjectID(am))
        send(activeDevice, 'num', sysex(0x06, idx >= 1 ? ascii(String(idx), 3) : []))
    } catch (e) { oops('combined_panner.trackNumber', e) }
}

// the clock (whatever format Cubase's primary time display is in)
var tt = host.mTransport.mTimeDisplay
if (tt && tt.mPrimary && tt.mPrimary.mTransportLocator) {
    tt.mPrimary.mTransportLocator.mOnChange = function (activeDevice, am, time, format) {
        var t = String(time).replace(/\s+/g, '')
        if (activeDevice.getState('tc') === t) return
        activeDevice.setState('tc', t)
        midiOutput.sendMidi(activeDevice, sysex(0x08, ascii(t, 16)))
    }
}

page.mOnActivate = function (activeDevice, am) {
    gMapping = am
    midiOutput.sendMidi(activeDevice, sysex(0x7E, ascii(SCRIPT_ID, 16)))      // which build this is
    // SOLO, CUT, fader and pan live in the "Selected track" sub-page; make sure
    // it is the active one (it wasn't always, and those keys went dead and dark)
    showStrip(am)
    try { zonePlain.mAction.mActivate.trigger(am) } catch (e) { oops('combined_panner.page.mOnActivate', e) }
    ensureDirectAccess()
    for (var i = 0; i < LAMPS.length; i++) lamp(activeDevice, LAMPS[i], FOLLOW[LAMPS[i]] ? 3 : 1)
    paintZoneLamps(activeDevice)
    lamp(activeDevice, 'Nav Centre', navZoomMode ? 2 : 1)
    paintSoftKeys(activeDevice)
    paintStrip(activeDevice, am)
    if (!synthOn) send(activeDevice, 'hdr', sysex(0x0B, ascii('CUBASE|QUICK CONTROLS', 40)))
    showJog(activeDevice)
    synthCheck(activeDevice)
    trackNumber(activeDevice, am)
}
// ------------------------------------------------------------ the 360 key: the fader on what you point at
// The fader takes the control under the mouse, in Cubase or in a plug-in that tells Cubase what is there. Many
// don't: for those it takes the plug-in control last touched on the selected track. A hand on the fader holds on to the
// control, so the mouse is free to go; SEL holds it for longer. 360 again, or MASTER: the selected track's volume.
var pointOn = false, pointHeld = false, pointHand = false, pointFree = 0
var mouseName = '', mouseOf = '', mouseText = ''      // what is under the mouse
var atName = '', atOf = ''               // ... when the fader took it: while it is held the mouse may be anywhere
var touched = null                       // { obj, tag, name, of, base }: the plug-in control last touched
var pointFrom = 'mouse'                  // 'mouse' or 'touched'
var pointNot = { obj: -1, tag: -1, t: 0 }          // looked at a moment ago: not one of these
var pointNew = null                      // { obj, tag, t }: moved just now, perhaps with others
var pointBurst = { obj: -1, tag: -1, t: 0 }, pointWrote = 0, pointAgain = 0
var subPoint = stripArea.makeSubPage('Point'), subTouched = stripArea.makeSubPage('Last touched')
var pointLock = surface.makeCustomValueVariable('uf1PointLock'), pointWatch = surface.makeCustomValueVariable('uf1PointWatch')
var pointReady = false
;[subPoint, subTouched].forEach(function (sp) {
    page.makeValueBinding(enc[0].mSurfaceValue, sel.mValue.mPan).setSubPage(sp)
    page.makeValueBinding(keys['Solo'].mSurfaceValue, sel.mValue.mSolo).setTypeToggle().setSubPage(sp)
    page.makeValueBinding(keys['Cut'].mSurfaceValue, sel.mValue.mMute).setTypeToggle().setSubPage(sp)
})
page.makeValueBinding(fader.mSurfaceValue, page.mCustom.makeHostValueVariable('uf1PointTouched')).setSubPage(subTouched)
try {
    var underMouse = host.mMouseCursor.mValueUnderMouse
    page.makeValueBinding(fader.mSurfaceValue, underMouse).setValueTakeOverModeJump().setSubPage(subPoint)
    ;[subPoint, subTouched].forEach(function (sp) {
        page.makeValueBinding(pointWatch, underMouse).setSubPage(sp)
        page.makeValueBinding(pointLock, host.mMouseCursor.mValueLocked).setSubPage(sp)
    })
    underMouse.mOnTitleChange = function (activeDevice, am, objectTitle, valueTitle) {
        mouseName = String(valueTitle || '')
        mouseOf = String(objectTitle || '')
        if (pointOn && !pointHeld && !pointHand) pointPick(activeDevice, mouseName ? 'mouse' : 'touched')
    }
    underMouse.mOnDisplayValueChange = function (activeDevice, am, value, units) {
        mouseText = String(value) + (units ? ' ' + units : '')
        if (pointOn && pointFrom === 'mouse') pointPaint(activeDevice)
    }
    pointReady = true
} catch (e) { oops('point.load', e) }

function pointSub() { return pointFrom === 'touched' && touched ? subTouched : subPoint }
function pointPick(activeDevice, from) {
    if (from === 'touched' && !touched) from = 'mouse'
    if (from === 'mouse') { atName = mouseName; atOf = mouseOf }
    var moved = from !== pointFrom
    pointFrom = from
    if (moved) showStrip()
    pointPaint(activeDevice)
    if (from === 'touched') pointAgain = 3
}
function pointSet(activeDevice, on) {
    if (on && !pointReady) return
    if (!on && pointOn) pointLock.setProcessValue(activeDevice, 0)
    pointOn = on
    pointHeld = false
    pointFree = 0
    masterMode = false
    pointFrom = !mouseName && touched ? 'touched' : 'mouse'
    atName = mouseName; atOf = mouseOf
    if (on && touched) pointAgain = 3
    showStrip()
    paintStrip(activeDevice, gMapping)
    if (!on) forget('db')
    pointLamp(activeDevice)
}
function pointLamp(activeDevice) {
    lamp(activeDevice, '360', pointOn ? 2 : 1, !pointOn ? [127, 127, 127] : pointHeld ? [127, 80, 0] : [0, 90, 127])
}
function pointHold(activeDevice, on) {           // SEL
    pointHeld = on
    pointFree = 0
    if (pointFrom === 'mouse') pointLock.setProcessValue(activeDevice, on ? 1 : 0)
    pointLamp(activeDevice)
    if (on || pointHand) pointPaint(activeDevice)
    else pointPick(activeDevice, mouseName ? 'mouse' : 'touched')
}
function pointShort(t) { return String(t || '').replace(/\s*(dB|Hz|%|ms|s)$/i, '').replace(/\s*kHz$/i, 'k').replace(/\s+/g, '') }
function pointPaint(activeDevice) {
    if (!pointOn) return
    var t = pointFrom === 'touched' ? touched : null, name = t ? t.name : atName, of = t ? t.of : atOf, text = mouseText
    if (t) try { text = PluginRoles.shown(da, gMapping, t.obj, t.tag) } catch (e) { text = '' }
    send(activeDevice, 'name', sysex(0x01, ascii(name || 'Point at', 24)))
    send(activeDevice, 'line', sysex(0x03, ascii(name ? of : 'a control', 19)))
    send(activeDevice, 'num', sysex(0x06, []))
    send(activeDevice, 'col', sysex(0x02, [100, 104, 112, 1]))
    send(activeDevice, 'db', sysex(0x04, ascii(name ? pointShort(text) : '', 6)))
    showJog(activeDevice)
}
function pointMotor(activeDevice, always) {      // to where the touched control is (the hand has it: the bridge waits)
    if (!pointOn || pointFrom !== 'touched' || !touched) return
    var v
    try { v = Math.round(da.getParameterProcessValue(gMapping, touched.obj, touched.tag) * 16383) } catch (e) { touched = null; pointPick(activeDevice, 'mouse'); return }
    var msg = [0xE0, v & 0x7F, (v >> 7) & 0x7F]
    if (always) forget('pb')
    send(activeDevice, 'pb', msg)
}
// a parameter of the selected track moved. By hand when it is a control of an insert whose window is open or of the
// instrument, and not one of many at once (a preset, automation)
function pointHeard(activeDevice, objID, tag) {
    var t = new Date().getTime(), burst = t - pointBurst.t < 60 && (pointBurst.obj !== objID || pointBurst.tag !== tag)
    if (touched && touched.obj === objID && touched.tag === tag) {
        pointBurst = { obj: objID, tag: tag, t: t }
        if (pointOn && pointFrom === 'touched') { if (!pointHand) pointMotor(activeDevice); pointPaint(activeDevice) }
        else if (pointOn && !pointHeld && !pointHand && !mouseName) pointPick(activeDevice, 'touched')
        return
    }
    if (tag === PluginRoles.TAG_SLOT_EDIT || tag === PluginRoles.TAG_SLOT_BYPASS || tag === PluginRoles.TAG_SLOT_TYPE) return
    pointBurst = { obj: objID, tag: tag, t: t }
    if (burst) pointNew = null
    if (burst || pointHeld || pointHand || t - pointWrote < 400) return
    if (pointNot.obj === objID && pointNot.tag === tag && t - pointNot.t < 1000) return
    if (!pointNew || pointNew.obj !== objID || pointNew.tag !== tag) pointNew = { obj: objID, tag: tag, t: t }
    else if (t - pointNew.t > 70) pointTake(activeDevice)
}
// the one that moved, once nothing else moved with it
function pointTake(activeDevice) {
    var objID = pointNew.obj, tag = pointNew.tag, t = new Date().getTime(), ins = null
    pointNew = null
    if (pointHeld || pointHand || !gMapping) return
    try {
        var list = PluginRoles.inserts(da, gMapping), i
        for (i = 0; i < list.length; i++) if (list[i].obj === objID && da.getParameterProcessValue(gMapping, list[i].slotObj, PluginRoles.TAG_SLOT_EDIT) > 0.5) ins = list[i]
        if (!ins) { var it = PluginRoles.instrument(da, gMapping); if (it && it.obj === objID) ins = it }
        if (!ins) { pointNot = { obj: objID, tag: tag, t: t }; return }
        if (typeof da.isParameterAutomatable === 'function' && da.isParameterAutomatable(gMapping, objID, tag) === false) { pointNot = { obj: objID, tag: tag, t: t }; return }      // a meter
        touched = { obj: objID, tag: tag, name: String(da.getParameterTitle(gMapping, objID, tag, 64)), of: String(ins.name || ''), base: da.getBaseObjectID(gMapping) }
    } catch (e) { oops('point.heard', e); return }
    if (pointOn && (!mouseName || pointFrom === 'touched')) pointPick(activeDevice, 'touched')
}
function pointPoll(activeDevice) {               // ~7 a second
    if (touched) pointTrack(activeDevice)
    if (pointNew && new Date().getTime() - pointNew.t > 70) pointTake(activeDevice)
    if (pointFree && new Date().getTime() > pointFree) {
        pointFree = 0
        if (pointOn && !pointHeld) {
            pointLock.setProcessValue(activeDevice, 0)
            pointPick(activeDevice, mouseName ? 'mouse' : 'touched')
        }
    }
    if (pointAgain) { pointAgain--; pointMotor(activeDevice, true) }       // Cubase puts the fader at the binding's own value first
}
function pointTrack(activeDevice) {              // another track: the control touched was on the one before
    var base = -1
    if (!touched) return
    try { base = da.getBaseObjectID(gMapping) } catch (e) { oops('point.track', e) }
    if (base === touched.base) return
    touched = null
    if (pointOn && pointFrom === 'touched') pointPick(activeDevice, 'mouse')
}
if (touch) touch.mOnProcessValueChange = function (activeDevice, v) {
    pointHand = v > 0.5
    if (!pointOn || pointHeld) return
    if (pointHand) { pointFree = 0; if (pointFrom === 'mouse' && mouseName) pointLock.setProcessValue(activeDevice, 1) }
    else pointFree = new Date().getTime() + 1200
}
function pointFader(activeDevice, value) {       // the fader moved by hand while it has the touched control
    if (!pointOn || pointFrom !== 'touched' || !touched || !pointHand) return
    pointWrote = new Date().getTime()
    try { da.setParameterProcessValue(gMapping, touched.obj, touched.tag, value) } catch (e) { oops('point.fader', e) }
    pointPaint(activeDevice)
}
;[subPoint, subTouched].forEach(function (sp) {
    sp.mOnActivate = function (activeDevice) { masterMode = false; pointPaint(activeDevice); paintSoftKeys(activeDevice); widthRoute(activeDevice) }
})

var pointKey = function (activeDevice) { pointSet(activeDevice, !pointOn) }
if (userKey('360')) bindUserKey('360', pointKey)
else onPress['360'] = pointKey
var selBefore = onPress['Sel'], masterBefore = onPress['Master']
onPress['Sel'] = function (activeDevice) {
    if (pointOn && !shiftHeld) pointHold(activeDevice, !pointHeld)
    else if (!pointOn) selBefore(activeDevice)
}
onPress['Master'] = function (activeDevice) {
    if (pointOn) pointSet(activeDevice, false)
    masterBefore(activeDevice)
}
// a plug-in V-Pot's push: its default (synth tracks; Focus Quick Controls have none to go to)
;[0, 1, 2, 3].forEach(function (i) {
    onPress['V-Pot ' + (i + 1) + ' Push'] = function (activeDevice) {
        if (!synthOn || !synthFour[i] || !gMapping) return
        if (PluginRoles.toDefault(da, gMapping, synthObj, synthFour[i].param)) paintSynthPot(activeDevice, i)
    }
})
