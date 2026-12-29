// Community_UF8_Bridge.js  v0.10.24
// Cubase MIDI Remote script for the SSL UF8, through ssl_bridge.py.
// Not affiliated with Solid State Logic or Steinberg.
//
// PLUG-IN key: the eight SEND keys become the selected track's insert slots
// 1-8 (lit = active, dim = bypassed, off = empty). A press opens that slot's
// plug-in window and closes the one opened before; pressing it again closes
// it. Hold SHIFT (on the UF1) and press to bypass. Channel strips go on the
// UC1 only; EQs and compressors on the UC1 and the V-Pots; reverbs, delays and
// other effects on the V-Pots, with names and values on the scribble strips.
// PAN or PLUG-IN returns the V-Pots to the mixer. While a plug-in is open (and
// on LAYER 2 / 3) every screen takes the selected track's colour; the mixer
// view shows each track's own.
// CHANNEL (lit): the eight SEND keys are 9-16, inserts or sends. Clicking a plug-in's
// window puts that plug-in on the UC1 and the V-Pots; a V-Pot's push is its default.
// TOUCH opens / closes the MixConsole. OFF turns the selected track's
// automation Read and Write off.
//
// LAYER 1 mixer. LAYER 2 synth: the V-Pots drive the selected track's
// instrument on five fixed pages (soft keys 1-5: filter, osc, env, mod,
// voice), or its Quick Controls 1-8 when no instrument plug-in is found.
// Zoom pad: centre key lit = zoom; unlit = up / down select tracks, left /
// right scroll the timeline under the mouse. LAYER 3 orchestral: the bridge itself turns the faders into
// MIDI CC faders (settings.json); this script just waits for LAYER 1 or 2.
// NORM / REC: the SEL keys select tracks, or record-enable them.
// CHANNEL encoder: track select; NAV moves the cursor; NUDGE moves the
// selected events; FOCUS scrolls whatever is under the mouse. Press the
// encoder to go back to track select.
// FS1 / FS2 footswitches: Play / Record.
// FLIP: the faders take what the V-Pots had (pan or send level), the V-Pots
// take the volume.
// Top soft keys 1-8 (above the strips): open / close that track's instrument
// (nothing on tracks without one). SHIFT (UF1) + key: Channel Settings, any
// track. Dim in the track's colour, lit while a window is open.
// QUICK 2: Undo (SHIFT: Redo). QUICK 3: Save (SHIFT: Save New Version).
// QUICK 1: learn mode (lit red). Touch a control in the plug-in window, then
// turn the V-Pot (or UC1 knob) it should go on. SHIFT (UF1) + turn: that
// control back to automatic. SHIFT + QUICK 1: the whole plug-in back to
// automatic. Learned maps are kept by the bridge (maps.json).
//
// Install: ~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/Community/UF8_Bridge/
// Built from cubase/src/UF8/ by tools/build_scripts.py: edit the parts there, not this file.
// Wire protocol: bridge/protocol/commands.py (SysEx), bridge/surfaces/uf8.py (plain MIDI)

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
// ==== BEGIN ssl_plugin_maps (shared; edit cubase/shared/ssl_plugin_maps.js, then run tools/build_scripts.py)
// SSL's own plug-ins mapped knob by knob to the UC1 (exact titles), the UC1's knob names, and
// exactMap(): the UC1 (and the UF8's channel strip across the strips) use these.
var SSL_PLUGINS = [
 {
  "match": "Bus Compressor 2",
  "short": "BC 2",
  "kind": "bc",
  "knobs": {
   "18": "Threshold",
   "19": "Makeup Gain",
   "16": "Attack",
   "17": "Release",
   "14": "Ratio",
   "15": "Sidechain HPF",
   "20": "Dry/Wet Mix"
  },
  "buttons": {},
  "bypass": "Comp Bypass",
  "inverted": []
 },
 {
  "match": "SSL 360 Link Bus Compressor",
  "short": "L-BC",
  "kind": "bc",
  "knobs": {
   "18": "THRESHOLD",
   "19": "MAKEUP",
   "16": "ATTACK",
   "17": "RELEASE",
   "14": "RATIO",
   "15": "S/C HPF",
   "20": "MIX"
  },
  "buttons": {},
  "bypass": "CompBypass",
  "inverted": []
 },
 {
  "match": "Channel Strip 2",
  "short": "CS 2",
  "kind": "cs",
  "knobs": {
   "0": "Low Pass Filter",
   "1": "High Pass Filter",
   "2": "HF Gain",
   "3": "HF Freq",
   "4": "HMF Gain",
   "5": "HMF Freq",
   "6": "HMF Q",
   "7": "LMF Gain",
   "8": "LMF Frequency",
   "9": "LMF Q",
   "10": "LF Frequency",
   "11": "LF Gain",
   "12": "Input Trim",
   "22": "Fader Level",
   "28": "Compressor Threshold",
   "29": "Compressor Ratio",
   "27": "Compressor Release",
   "25": "Gate Threshold",
   "26": "Gate Range",
   "23": "Gate Release",
   "24": "Gate Hold"
  },
  "buttons": {
   "8": "HF Type",
   "9": "EQ Type",
   "10": "EQ In",
   "11": "LF Type",
   "20": "Compressor Fast Attack",
   "21": "Compressor Peak",
   "22": "Dynamics In",
   "23": "Gate Expander",
   "24": "Gate Attack",
   "26": "S/C Listen"
  },
  "bypass": "Bypass",
  "inverted": [
   0,
   6,
   9,
   25,
   28
  ]
 },
 {
  "match": "SSL 360 Link",
  "short": "Link",
  "kind": "cs",
  "knobs": {
   "0": "Low Pass Filter",
   "1": "High Pass Filter",
   "2": "HF Gain",
   "3": "HF Freq",
   "4": "HMF Gain",
   "5": "HMF Freq",
   "6": "HMF Q",
   "7": "LMF Gain",
   "8": "LMF Freq",
   "9": "LMF Q",
   "10": "LF Freq",
   "11": "LF Gain",
   "12": "Input Trim",
   "22": "Fader Level",
   "28": "Comp Threshold",
   "29": "Comp Ratio",
   "27": "Comp Release",
   "25": "Gate Threshold",
   "26": "Gate Range",
   "23": "Gate Release",
   "24": "Gate Hold"
  },
  "buttons": {
   "8": "HF Type",
   "9": "EQ Type",
   "10": "EQ In",
   "11": "LF Type",
   "20": "Comp Fast Attack",
   "21": "Comp Peak",
   "22": "Dynamics In",
   "23": "Gate Expander",
   "24": "Gate Attack",
   "26": "Listen"
  },
  "bypass": "Bypass",
  "inverted": []
 },
 {
  "match": "4K E",
  "short": "4K E",
  "kind": "cs",
  "knobs": {
   "0": "Low Pass Filter",
   "1": "High Pass Filter",
   "2": "HF Gain",
   "3": "HF Frequency",
   "4": "HMF Gain",
   "5": "HMF Frequency",
   "6": "HMF Q",
   "7": "LMF Gain",
   "8": "LMF Frequency",
   "9": "LMF Q",
   "10": "LF Frequency",
   "11": "LF Gain",
   "12": "Input Trim",
   "22": "Fader Level",
   "28": "Compressor Threshold",
   "29": "Compressor Ratio",
   "27": "Compressor Release",
   "25": "Gate Threshold",
   "26": "Gate Range",
   "23": "Gate Release"
  },
  "buttons": {
   "8": "HF Type",
   "9": "EQ Colour",
   "10": "EQ In",
   "11": "LF Type",
   "20": "Compressor Fast Attack",
   "22": "Dynamics In",
   "23": "Gate Expander",
   "24": "Gate Fast Attack",
   "26": "S/C Listen"
  },
  "bypass": "Bypass",
  "inverted": []
 },
 {
  "match": "4K G",
  "short": "4K G",
  "kind": "cs",
  "knobs": {
   "0": "Low Pass Filter",
   "1": "High Pass Filter",
   "2": "HF Gain",
   "3": "HF Frequency",
   "4": "HMF Gain",
   "5": "HMF Frequency",
   "6": "HMF Q",
   "7": "LMF Gain",
   "8": "LMF Frequency",
   "9": "LMF Q",
   "10": "LF Frequency",
   "11": "LF Gain",
   "12": "Input Trim",
   "22": "Fader Level",
   "28": "Compressor Threshold",
   "29": "Compressor Ratio",
   "27": "Compressor Release",
   "25": "Gate Threshold",
   "26": "Gate Range",
   "23": "Gate Release"
  },
  "buttons": {
   "8": "HF Type",
   "9": "EQ Colour",
   "10": "EQ In",
   "11": "LF Type",
   "20": "Compressor Fast Attack",
   "22": "Dynamics In",
   "23": "Gate Expander",
   "24": "Gate Fast Attack",
   "26": "S/C Listen"
  },
  "bypass": "Bypass",
  "inverted": []
 },
 {
  "match": "4K B",
  "short": "4K B",
  "kind": "cs",
  "knobs": {
   "0": "Low Pass Filter",
   "1": "High Pass Filter",
   "2": "HF Gain",
   "3": "HF Frequency",
   "4": "HMF Gain",
   "5": "HMF Frequency",
   "6": "HMF Q",
   "7": "LMF Gain",
   "8": "LMF Frequency",
   "9": "LMF Q",
   "10": "LF Frequency",
   "11": "LF Gain",
   "12": "Input Trim",
   "22": "Fader Level",
   "28": "Compressor Threshold",
   "29": "Compressor Ratio",
   "27": "Compressor Release",
   "25": "Gate Threshold",
   "26": "Gate Range",
   "23": "Gate Release"
  },
  "buttons": {
   "8": "HF Type",
   "10": "EQ In",
   "11": "LF Type",
   "22": "Dynamics In",
   "23": "Gate Expander",
   "26": "S/C Listen"
  },
  "bypass": "Bypass",
  "inverted": []
 }
]

// standard control names (the same everywhere: see PluginRoles.label)
var KNOB_LABELS = {
    0: 'LPF', 1: 'HPF', 2: 'HF Gain', 3: 'HF Freq', 4: 'HMF Gain', 5: 'HMF Freq',
    6: 'HMF Q', 7: 'LMF Gain', 8: 'LMF Freq', 9: 'LMF Q', 10: 'LF Freq', 11: 'LF Gain',
    12: 'In Gain', 14: 'Ratio', 15: 'SC HPF', 16: 'Attack', 17: 'Release',
    18: 'Thresh', 19: 'Makeup', 20: 'Mix', 22: 'Out Gain', 23: 'Gate Rel',
    24: 'Hold', 25: 'Gate Thr', 26: 'Range', 27: 'Release',
    28: 'Thresh', 29: 'Ratio'
}
var KNOB_IDS = []
for (var kid in KNOB_LABELS) KNOB_IDS.push(parseInt(kid, 10))
function isBcKnob(k) { return k >= 0x0E && k <= 0x14 }

function lower(s) { return String(s || '').toLowerCase() }

function shortName(name) {
    return String(name).replace(/^(UADx|VM|VBC|SSL Native|SSL|bx_console|Pulsar|Valhalla)\s+/i, '')
        .replace(/\s+(Compressor|EQ|Channel Strip|Bus Compressor)$/i, '')
}

function exactMap(name, params) {
    var titles = {}
    for (var i = 0; i < params.length; i++) if (!(params[i].title in titles)) titles[params[i].title] = params[i].tag
    var best = null, bestScore = 0
    for (var p = 0; p < SSL_PLUGINS.length; p++) {
        var pl = SSL_PLUGINS[p], total = 0, hit = 0
        for (var k in pl.knobs) { total++; if (pl.knobs[k] in titles) hit++ }
        var score = total ? hit / total : 0
        if (lower(name).indexOf(lower(pl.match)) >= 0) score += 0.5
        if (score >= 0.7 && score > bestScore) { bestScore = score; best = pl }
    }
    if (!best) return null
    var r = { kind: best.kind, short: best.short, knob: {}, label: {}, key: {}, keyName: {}, invert: {}, exact: true, bypassTag: -1 }
    for (var kk in best.knobs) if (best.knobs[kk] in titles) { r.knob[kk] = titles[best.knobs[kk]]; r.label[kk] = KNOB_LABELS[kk] }
    for (var b in best.buttons) if (best.buttons[b] in titles) { r.key[b] = titles[best.buttons[b]]; r.keyName[b] = best.buttons[b] }
    for (var i2 = 0; i2 < best.inverted.length; i2++) r.invert[best.inverted[i2]] = 1
    if (best.bypass && best.bypass in titles) r.bypassTag = titles[best.bypass]
    if ('Polarity' in titles) r.polarity = titles['Polarity']
    return r
}
// ==== END ssl_plugin_maps

var midiremote_api = require('midiremote_api_v1')

var deviceDriver = midiremote_api.makeDeviceDriver('Community', 'UF8 Bridge', 'PoC')
var midiInput = deviceDriver.mPorts.makeMidiInput('UF8 Bridge')
var midiOutput = deviceDriver.mPorts.makeMidiOutput('UF8 Bridge')
deviceDriver.makeDetectionUnit().detectPortPair(midiInput, midiOutput)
    .expectInputNameEquals('UF8 Bridge')
    .expectOutputNameEquals('UF8 Bridge')

var surface = deviceDriver.mSurface
var CH_STRIP = 0, CH_BUTTON = 1, CH_PULSE = 2
var DEV = 0x38

// Which build of this script Cubase is running: tools/install_scripts.py writes a fingerprint
// of the installed text here, and the script tells the bridge (7E) when it loads and when the
// bridge says hello, so the app can ask for Reload Scripts when Cubase still runs an older one.
var SCRIPT_ID = 'dev'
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

// ------------------------------------------------------------ surface

var onKey = {}                       // key id -> function (activeDevice) on press

function makeButton(x, y, w, h, id) {
    var b = surface.makeButton(x, y, w, h)
    b.mSurfaceValue.mMidiBinding
        .setInputPort(midiInput).setOutputPort(midiOutput)
        .bindToNote(CH_BUTTON, id)
    b.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        // remember LED feedback Cubase sends through the binding
        remember('n' + id, [0x90 | CH_BUTTON, id, value > 0.5 ? 127 : 0])
        if (value > 0.5 && onKey[id]) onKey[id](activeDevice)
    }
    return b
}

function makePulse(x, y, note) {
    var b = surface.makeButton(x, y, 1, 1)
    b.mSurfaceValue.mMidiBinding.setInputPort(midiInput).bindToNote(CH_PULSE, note)
    return b
}

var strips = [], chTitle = []
for (var i = 0; i < 8; i++) {
    var x = i * 3, s = {}
    s.topSoft = makeButton(x, 0, 2, 1, 0x18 + i)
    s.vpot = surface.makeKnob(x, 1, 2, 2)
    s.vpot.mSurfaceValue.mMidiBinding.setInputPort(midiInput)
        .bindToControlChange(CH_STRIP, 16 + i).setTypeRelativeSignedBit()
    s.vpotPush = makeButton(x, 3, 2, 1, 0x08 + i)
    s.solo = makeButton(x, 4, 2, 1, 0x20 + 3 * i)
    s.cut = makeButton(x, 5, 2, 1, 0x21 + 3 * i)
    s.sel = makeButton(x, 6, 2, 1, 0x22 + 3 * i)
    s.fader = surface.makeFader(x, 7, 2, 8)
    s.fader.mSurfaceValue.mMidiBinding.setInputPort(midiInput).setOutputPort(midiOutput)
        .bindToPitchBend(i)
    if (s.fader.mSurfaceValue.mTouchState) {
        var touch = surface.makeCustomValueVariable('faderTouch' + i)
        touch.mMidiBinding.setInputPort(midiInput).bindToNote(CH_STRIP, 104 + i)
        s.fader.mSurfaceValue.mTouchState.bindTo(touch)
    }
    s.meter = surface.makeCustomValueVariable('meter' + i)
    strips.push(s)
}

var globalKeys = [
    ['Layer 1', 0x40], ['Layer 2', 0x41], ['Layer 3', 0x42],
    ['Quick 1', 0x43], ['Quick 2', 0x44], ['Quick 3', 0x45], ['360', 0x46],
    ['Send 1', 0x48], ['Send 2', 0x49], ['Send 3', 0x4A], ['Send 4', 0x4B],
    ['Send 5', 0x4C], ['Send 6', 0x4D], ['Send 7', 0x4E], ['Send 8', 0x4F],
    ['Plugin', 0x50], ['Channel', 0x51], ['Page Left', 0x52], ['Page Right', 0x53],
    ['Flip', 0x54], ['Auto Off', 0x58], ['Read', 0x59], ['Write', 0x5A],
    ['Trim', 0x5B], ['Latch', 0x5C], ['Touch', 0x5D],
    ['V-Pot', 0x68], ['Soft 1', 0x69], ['Soft 2', 0x6A], ['Soft 3', 0x6B],
    ['Soft 4', 0x6C], ['Soft 5', 0x6D], ['Pan', 0x6E], ['Fine', 0x6F],
    ['Norm', 0x70], ['Rec', 0x71], ['Auto', 0x72], ['Nav', 0x73],
    ['Nudge', 0x74], ['Focus', 0x75], ['Encoder Push', 0x76],
    ['Bank Left', 0x78], ['Bank Right', 0x79],
    ['Zoom Up', 0x7A], ['Zoom Left', 0x7B], ['Zoom Center', 0x7C],
    ['Zoom Right', 0x7D], ['Zoom Down', 0x7E],
    ['Foot 1', 0x00], ['Foot 2', 0x01]
]
var keys = {}, keyIds = {}
for (var k = 0; k < globalKeys.length; k++) {
    var col = k % 10, row = Math.floor(k / 10)
    keys[globalKeys[k][0]] = makeButton(25 + col * 2, row, 2, 1, globalKeys[k][1])
    keyIds[globalKeys[k][0]] = globalKeys[k][1]
}
var encoder = surface.makeKnob(25, 6, 2, 2)
encoder.mSurfaceValue.mMidiBinding.setInputPort(midiInput)
    .bindToControlChange(CH_STRIP, 60).setTypeRelativeSignedBit()
var encLeft = makePulse(27, 6, 0)
var encRight = makePulse(28, 6, 1)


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
    // Let Cubase handle the physical button directly when SHIFT has the same
    // automation command. Remove the original Latch/Trim callback as well.
    var p = u.plain, s = u.shift
    if ((name === 'Touch' || name === 'Latch' || name === 'Trim') &&
        p && p[0] === 'cmd' && p[1] === 'Automation' &&
        s && s[0] === 'cmd' && s[1] === p[1] && s[2] === p[2]) {
        delete onKey[id]
        command(name, p[1], p[2])
        return
    }
    ;['plain', 'shift'].forEach(function (st) {
        var c = u[st]
        if (c && c[0] === 'cmd') {
            try { vars[st] = bindCommand('user' + (st === 'shift' ? 'Shift' : '') + id, c[1], c[2]) } catch (e) { oops('user_keys.bindUserKey', e) }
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

// ---- DAW Control: the top soft keys' banks (SOFT 1-5, SHIFT + SOFT 1-5; the app's DAW Control > Soft keys).
// The bridge says which bank is on (19); the Cubase commands on them are written in here when
// the bridge installs this script: {"bank.key": {plain: [category, name], shift: [...]}}.
// Labels, colours and keyboard shortcuts stay in the bridge.
var USER_BANKS = {"1.0": {"plain": ["Edit", "Undo"], "shift": ["Edit", "Redo"]}, "1.1": {"plain": ["Edit", "Redo"]}, "1.2": {"plain": ["File", "Save"], "shift": ["File", "Save New Version"]}, "1.3": {"plain": ["Edit", "Split at Cursor"]}, "1.4": {"plain": ["Edit", "Glue"]}, "1.5": {"plain": ["Edit", "Duplicate"]}, "1.6": {"plain": ["Edit", "Delete"]}, "1.7": {"plain": ["Edit", "Mute"]}, "2.0": {"plain": ["Devices", "Mixer"]}, "2.1": {"plain": ["Edit", "Open Key Editor"]}, "2.2": {"plain": ["Window Zones", "Show/Hide Left Zone"]}, "2.3": {"plain": ["Window Zones", "Show/Hide Lower Zone"]}, "2.4": {"plain": ["Devices", "VST Instruments"]}, "2.5": {"plain": ["Media", "Open MediaBay"]}, "2.6": {"plain": ["Project", "Open Pool"]}, "2.7": {"plain": ["Windows", "Close All Plug-in Windows"]}, "3.0": {"plain": ["Transport", "Insert Marker"]}, "3.1": {"plain": ["Transport", "Locate Previous Marker"]}, "3.2": {"plain": ["Transport", "Locate Next Marker"]}, "3.3": {"plain": ["Transport", "Locators to Selection"]}, "3.4": {"plain": ["Transport", "Cycle"]}, "3.5": {"plain": ["Transport", "Return to Zero"]}, "3.6": {"plain": ["Transport", "Goto End"]}, "3.7": {"plain": ["Transport", "Auto Punch In"]}, "6.0": {"plain": ["Mixer", "Channel and Rack Configuration 1"], "shift": ["Mixer", "Channel and Rack Configuration 5"]}, "6.1": {"plain": ["Mixer", "Channel and Rack Configuration 2"], "shift": ["Mixer", "Channel and Rack Configuration 6"]}, "6.2": {"plain": ["Mixer", "Channel and Rack Configuration 3"], "shift": ["Mixer", "Channel and Rack Configuration 7"]}, "6.3": {"plain": ["Mixer", "Channel and Rack Configuration 4"], "shift": ["Mixer", "Channel and Rack Configuration 8"]}, "6.4": {"plain": ["Mixer", "ShowAll"]}, "6.5": {"plain": ["SSL Bridge", "Spill"], "shift": ["Mixer", "Add Track To Selected: VCA Fader"]}, "6.6": {"plain": ["Mixer", "ShowSelected"]}, "6.7": {"plain": ["Mixer", "channelOrganizerUndo"], "shift": ["Mixer", "channelOrganizerRedo"]}, "7.0": {"plain": ["Automation", "Automation Mode - Touch"]}, "7.1": {"plain": ["Automation", "Automation Mode - Auto-Latch"]}, "7.2": {"plain": ["Automation", "Automation Mode - Cross-Over"]}, "7.3": {"plain": ["Automation", "Automation Mode - Trim"]}, "7.4": {"plain": ["Automation", "Punch Out of Latch Automation"]}, "7.5": {"plain": ["Automation", "Fill To End"], "shift": ["Automation", "Fill To Start"]}, "7.6": {"plain": ["Automation", "Fill Loop"], "shift": ["Automation", "Fill Gaps"]}, "7.7": {"plain": ["SSL Bridge", "Back and play"]}, "8.0": {"plain": ["MixConsole Snapshots", "Recall Snapshot 1"], "shift": ["MixConsole Snapshots", "Recall Snapshot 7"]}, "8.1": {"plain": ["MixConsole Snapshots", "Recall Snapshot 2"], "shift": ["MixConsole Snapshots", "Recall Snapshot 8"]}, "8.2": {"plain": ["MixConsole Snapshots", "Recall Snapshot 3"], "shift": ["MixConsole Snapshots", "Recall Snapshot 9"]}, "8.3": {"plain": ["MixConsole Snapshots", "Recall Snapshot 4"], "shift": ["MixConsole Snapshots", "Recall Snapshot 10"]}, "8.4": {"plain": ["MixConsole Snapshots", "Recall Snapshot 5"]}, "8.5": {"plain": ["MixConsole Snapshots", "Recall Snapshot 6"]}, "8.6": {"plain": ["MixConsole History", "Undo MixConsole Step"], "shift": ["MixConsole History", "Redo MixConsole Step"]}, "8.7": {"plain": ["MixConsole Snapshots", "Save MixConsole Snapshot"]}, "9.0": {"plain": ["Control Room", "Switch: Dim Active"]}, "9.1": {"plain": ["Control Room", "Switch: Reference Level Active"]}, "9.2": {"plain": ["Control Room", "Switch: Talkback Active"]}, "9.3": {"plain": ["Control Room", "Switch: Speakers Select"]}, "9.4": {"plain": ["Control Room", "Switch: Source Select"]}, "9.5": {"plain": ["Control Room", "Switch: Folddown Select"]}, "9.6": {"plain": ["Control Room", "Switch: Click Active"]}, "9.7": {"plain": ["Control Room", "Switch: Listen Cancel"]}}   // @@USER_BANKS@@ (the starting banks)
var softBank = 0, softBankKind = 0      // 0 = the keys' own job; kind 1 = channel strip
var bankVars = {}
function bindBanks() {                  // once the page is made (060)
    for (var bk in USER_BANKS) {
        bankVars[bk] = {}
        for (var bst in USER_BANKS[bk]) {
            var bc = USER_BANKS[bk][bst]
            try { bankVars[bk][bst] = bindCommand('bank' + bk.replace('.', '_') + bst, bc[0], bc[1]) } catch (e) { oops('user_keys.bindBanks', e) }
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
// ------------------------------------------------------------ mapping

var page = deviceDriver.mMapping.makePage('Mixer')
bindBanks()
bindSoloMute()
var host = page.mHostAccess
// the track channels the MixConsole shows: not the input channels (Cubase hands them over
// among the tracks, not first) nor the outputs (handed over first; MASTER on the UF1 has them)
var bank = host.mMixConsole.makeMixerBankZone().excludeInputChannels().excludeOutputChannels()
// Bank over the channels the MixConsole shows, so hiding folders (Stream Deck,
// visibility agents) also takes them off the UF8. Older Cubase: no-op.
try { bank.setFollowVisibility(true) } catch (e) { oops('mapping.load', e) }

page.makeActionBinding(keys['Bank Left'].mSurfaceValue, bank.mAction.mPrevBank)
page.makeActionBinding(keys['Bank Right'].mSurfaceValue, bank.mAction.mNextBank)
page.makeActionBinding(keys['Page Left'].mSurfaceValue, bank.mAction.mShiftLeft)
page.makeActionBinding(keys['Page Right'].mSurfaceValue, bank.mAction.mShiftRight)

// channel encoder modes (subpages): track select, NAV, NUDGE, FOCUS
var encArea = page.makeSubPageArea('Encoder')
var ENC_MODES = [['Track', 0x76], ['Nav', 0x73], ['Nudge', 0x74], ['Focus', 0x75]]
var encSubs = []
for (var em = 0; em < ENC_MODES.length; em++) encSubs.push(encArea.makeSubPage(ENC_MODES[em][0]))
var encMode = 0
// Track mode: the encoder steps through the mixer channels the UF8 shows (not Cubase's
// project-window track list, which counts tracks the MixConsole hides): see stepChannel
// (the bridge sends Track-mode turns as SysEx 15 <steps+64>: see the SysEx handler)
// Cubase skips a subpage with no bindings (the encoder then fell through to NAV and moved
// the transport cursor), so Track mode gets two placeholder host values of its own
var encDummyL = page.mCustom.makeHostValueVariable('encTrackLeft')
var encDummyR = page.mCustom.makeHostValueVariable('encTrackRight')
page.makeValueBinding(encLeft.mSurfaceValue, encDummyL).setSubPage(encSubs[0])
page.makeValueBinding(encRight.mSurfaceValue, encDummyR).setSubPage(encSubs[0])
var shiftLeftVar = surface.makeCustomValueVariable('bankShiftLeft')
var shiftRightVar = surface.makeCustomValueVariable('bankShiftRight')
page.makeActionBinding(shiftLeftVar, bank.mAction.mShiftLeft)
page.makeActionBinding(shiftRightVar, bank.mAction.mShiftRight)
var prevTrackVar = surface.makeCustomValueVariable('prevTrack')
var nextTrackVar = surface.makeCustomValueVariable('nextTrack')
page.makeActionBinding(prevTrackVar, host.mTrackSelection.mAction.mPrevTrack)
page.makeActionBinding(nextTrackVar, host.mTrackSelection.mAction.mNextTrack)
try {
    page.makeCommandBinding(encLeft.mSurfaceValue, 'Transport', 'Nudge Cursor Left').setSubPage(encSubs[1])
    page.makeCommandBinding(encRight.mSurfaceValue, 'Transport', 'Nudge Cursor Right').setSubPage(encSubs[1])
    page.makeCommandBinding(encLeft.mSurfaceValue, 'Nudge', 'Left').setSubPage(encSubs[2])
    page.makeCommandBinding(encRight.mSurfaceValue, 'Nudge', 'Right').setSubPage(encSubs[2])
} catch (e) { oops('mapping.load.2', e) }
function lightEncKeys(activeDevice) {
    for (var i = 1; i < ENC_MODES.length; i++)
        send(activeDevice, 'g' + ENC_MODES[i][1], sysex(0x07, ENC_MODES[i][1], encMode === i ? [1].concat(PURPLE) : [1]))
}
for (var em2 = 0; em2 < ENC_MODES.length; em2++) {
    (function (i) {
        encSubs[i].mOnActivate = function (activeDevice) {
            encMode = i
            midiOutput.sendMidi(activeDevice, sysex(0x32, 0, [i]))      // FOCUS is done by the bridge
            lightEncKeys(activeDevice)
        }
        onKey[ENC_MODES[i][1]] = function (activeDevice) {
            var target = (i === encMode) ? 0 : i                    // press again: back to track select
            if (gMapping) encSubs[target].mAction.mActivate.trigger(gMapping)
        }
    })(em2)
}

// footswitches
if (userKey('Foot 1')) bindUserKey('Foot 1', userToggle('Foot1', host.mTransport.mValue.mStart))
else page.makeValueBinding(keys['Foot 1'].mSurfaceValue, host.mTransport.mValue.mStart).setTypeToggle()
if (userKey('Foot 2')) bindUserKey('Foot 2', userToggle('Foot2', host.mTransport.mValue.mRecord))
else page.makeValueBinding(keys['Foot 2'].mSurfaceValue, host.mTransport.mValue.mRecord).setTypeToggle()

// soft keys 1-5: LAYER 2 synth pages (see below); dark on the other layers.
// The transport is on the UF1.

// automation Read / Write of the selected track
var selValues = host.mTrackSelection.mMixerChannel.mValue
if (selValues.mAutomationRead)
    page.makeValueBinding(keys['Read'].mSurfaceValue, selValues.mAutomationRead).setTypeToggle()
if (selValues.mAutomationWrite)
    page.makeValueBinding(keys['Write'].mSurfaceValue, selValues.mAutomationWrite).setTypeToggle()

function command(key, category, name, sub) {
    try {
        var b = page.makeCommandBinding(keys[key].mSurfaceValue, category, name)
        if (sub) b.setSubPage(sub)
    } catch (e) { oops('mapping.command', e) }
}
if (userKey('Touch')) bindUserKey('Touch')
else command('Touch', 'Devices', 'Mixer')            // TOUCH: open / close the MixConsole

// zoom pad, as in SSL 360: centre key lit = zoom; unlit = up / down select the
// previous / next track and left / right scroll the timeline under the mouse
var padArea = page.makeSubPageArea('Cursor keys')
var padZoom = padArea.makeSubPage('Zoom')
var padNav = padArea.makeSubPage('Navigate')
var padZoomMode = true
function padCommand(key, category, name) { if (!userKey(key)) command(key, category, name, padZoom) }
padCommand('Zoom Up', 'Zoom', 'Zoom In Vertically')
padCommand('Zoom Down', 'Zoom', 'Zoom Out Vertically')
padCommand('Zoom Left', 'Zoom', 'Zoom Out')
padCommand('Zoom Right', 'Zoom', 'Zoom In')
page.makeActionBinding(keys['Zoom Up'].mSurfaceValue, host.mTrackSelection.mAction.mPrevTrack).setSubPage(padNav)
page.makeActionBinding(keys['Zoom Down'].mSurfaceValue, host.mTrackSelection.mAction.mNextTrack).setSubPage(padNav)
onKey[keyIds['Zoom Left']] = function (activeDevice) { if (!padZoomMode) bridgeMsg(activeDevice, 0x33, [0]) }
onKey[keyIds['Zoom Right']] = function (activeDevice) { if (!padZoomMode) bridgeMsg(activeDevice, 0x33, [1]) }
onKey[keyIds['Zoom Center']] = function (activeDevice) {
    if (gMapping) (padZoomMode ? padNav : padZoom).mAction.mActivate.trigger(gMapping)
}
;['Zoom Up', 'Zoom Down', 'Zoom Left', 'Zoom Right'].forEach(function (k) {   // yours: while the pad zooms
    if (userKey(k)) bindUserKey(k, null, function () { return padZoomMode })
})
padZoom.mOnActivate = function (activeDevice) { padZoomMode = true; lightPad(activeDevice) }
padNav.mOnActivate = function (activeDevice) { padZoomMode = false; lightPad(activeDevice) }
function lightPad(activeDevice) {
    var c = keyIds['Zoom Center']
    send(activeDevice, 'g' + c, sysex(0x07, c, [padZoomMode ? 2 : 1]))
}

// Key lamps: every key with a job here is dim white unless it says otherwise;
// keys without one stay dark. [key, state, colour]; state 3 = Cubase lights it.
var WHITE = [127, 127, 127], GREEN = [0, 127, 0], PURPLE = [64, 0, 127]
var MID_BLUE = [0, 56, 127], WRITE_RED = [127, 0, 0]
var STATIC_LAMPS = [
    ['360', 1], ['Page Left', 1], ['Page Right', 1], ['Auto Off', 1], ['Trim', 1, MID_BLUE], ['Latch', 1, PURPLE],
    ['Quick 2', 1], ['Quick 3', 1], ['Touch', 1, MID_BLUE], ['Read', 3, GREEN], ['Write', 3, WRITE_RED], ['Flip', 1],
    ['Bank Left', 1], ['Bank Right', 1],
    ['Zoom Up', 1], ['Zoom Down', 1], ['Zoom Left', 1], ['Zoom Right', 1]
]
function paintStaticLamps(activeDevice) {
    for (var i = 0; i < STATIC_LAMPS.length; i++) {
        var L = STATIC_LAMPS[i], id = keyIds[L[0]]
        send(activeDevice, 'g' + id, sysex(0x07, id, [L[1]].concat(L[2] || WHITE)))
    }
    for (var t = 0; t < 8; t++) paintTopSoft(activeDevice, t)
    lightPad(activeDevice)
    lightSoftKeys(activeDevice)
    lightLearn(activeDevice)
    lightFlip(activeDevice)
}

// ---- V-Pot modes: PAN, or SEND 1-16 (the Send/Plugin keys; CHANNEL on: 9-16)
// how many sends a channel has: 16 from Cubase 16 on, 8 before. Asked of Cubase; anything but a number: 8
function sendSlots(folder) {
    var n = 0
    try { n = Number(midiremote_api.mDefaults.getNumberOfSendSlots()) || 0 } catch (e) { oops('vpot_modes_sel.sendSlots', e) }
    try { n = Math.max(n, Number(folder.getSize()) || 0) } catch (e) { oops('vpot_modes_sel.sendSlots.2', e) }
    return n >= 16 ? 16 : 8
}
var SENDS = sendSlots(host.mTrackSelection.mMixerChannel.mSends)
var vpotArea = page.makeSubPageArea('V-Pot')
var modes = [{ name: 'Pan', key: 'Pan' }]
for (var n = 1; n <= SENDS; n++) modes.push({ name: 'Send ' + n, send: n - 1 })
var vpotMode = 'Pan'
var flipOn = false
// Cubase starts a subpage area on the first page made in it: Pan must be first
for (var m = 0; m < modes.length; m++) modes[m].sub = vpotArea.makeSubPage(modes[m].name)

// LAYER 2: Quick Controls of the selected track on the V-Pots
var qcSub = vpotArea.makeSubPage('Synth')
var qcFlipSub = vpotArea.makeSubPage('Synth Flip')     // LAYER 2 + FLIP with Quick Controls: QCs on the faders too
var qcNames = ['', '', '', '', '', '', '', '']
var selQc = host.mTrackSelection.mMixerChannel.mQuickControls
function paintQcNames(activeDevice) {
    for (var i = 0; i < 8; i++)
        midiOutput.sendMidi(activeDevice, sysex(0x01, i, ascii(qcNames[i] || ('QC ' + (i + 1)), 24)))
}
function setQcView(activeDevice, on) {
    if (on === qcView) return
    qcView = on
    updateColours(activeDevice)
    if (on) paintQcNames(activeDevice)
    else for (var i = 0; i < 8; i++)
        midiOutput.sendMidi(activeDevice, cache['name' + i] || sysex(0x01, i, []))
}
qcSub.mOnActivate = function (activeDevice) {
    vpotMode = 'Synth'
    flipOn = false
    tellFlip(activeDevice, null)
    lightFlip(activeDevice)
    setQcView(activeDevice, true)
    lightModeKeys(activeDevice, 'Synth')
}
qcSub.mOnDeactivate = function (activeDevice) { setQcView(activeDevice, false) }
qcFlipSub.mOnActivate = function (activeDevice) {
    vpotMode = 'Synth'
    setQcView(activeDevice, true)
    lightModeKeys(activeDevice, 'Synth')
    lightFlip(activeDevice)
}
qcFlipSub.mOnDeactivate = function (activeDevice) { setQcView(activeDevice, false) }

// LAYER 2: each page of an instrument puts parameters on the faders, the V-Pots and the soft
// keys above the screens (switches). Faders go by Direct Access: the bridge sends fader moves
// as SysEx 18 and moves the motors to SysEx 3A. Instruments that keep Quick Controls have the
// QCs on the faders ('Synth Faders'), or on faders and V-Pots when the page maps no V-Pot.
// FLIP does nothing on LAYER 2.
var qcFaderSub = vpotArea.makeSubPage('Synth Faders')
qcFaderSub.mOnActivate = function (activeDevice) {
    vpotMode = 'Synth'
    setQcView(activeDevice, true)
    lightModeKeys(activeDevice, 'Synth')
    lightFlip(activeDevice)
}
qcFaderSub.mOnDeactivate = function (activeDevice) { setQcView(activeDevice, false) }
function synthFlipApply(activeDevice) {
    var sx = layer2 && !!fxView && !!fxView.synth && !fxView.qcFaders
    send(activeDevice, 'l2', sysex(0x3C, 0, [layer2 ? 1 : 0, layer2 ? 1 : 0, sx ? 1 : 0]))
    if (sx) for (var i = 0; i < 8; i++) paintFxFader(activeDevice, i)
    lightFlip(activeDevice)
}
function paintFxFader(activeDevice, i) {
    if (!fxView || !fxView.synth || fxView.qcFaders) return
    var p = fxView.faders[i], v = 0, t = ''
    if (p) {
        v = getParam(fxView.obj, p.param.tag)
        t = PluginRoles.shown(da, gMapping, fxView.obj, p.param.tag)
    }
    var n = Math.max(0, Math.min(16383, Math.round(v * 16383)))
    send(activeDevice, 'ff' + i, sysex(0x3A, i, [n & 0x7F, n >> 7].concat(ascii(t, 6))))
}
function fxFader(activeDevice, i, v) {
    if (!fxView || !fxView.synth || !fxView.faders[i] || !gMapping) return
    lastOwnWrite = new Date().getTime()
    setParam(fxView.obj, fxView.faders[i].param.tag, v)
    paintFxFader(activeDevice, i)
}
var SYNTH_KEY_ON = [127, 64, 0]      // amber
function paintSynthKey(activeDevice, i) {
    var k = fxView && fxView.synth ? fxView.keys[i] : null
    send(activeDevice, 'tz' + i, sysex(0x24, i, ascii(k ? k.label : '', 12)))
    var on = k && getParam(fxView.obj, k.param.tag) >= 0.5
    send(activeDevice, 'g' + (0x18 + i), sysex(0x07, 0x18 + i, !k ? [0] : on ? [2].concat(SYNTH_KEY_ON) : [1].concat(WHITE)))
}
function synthKeyPress(activeDevice, i) {
    var k = fxView.keys[i]
    if (!k || !gMapping) return
    lastOwnWrite = new Date().getTime()
    setParam(fxView.obj, k.param.tag, getParam(fxView.obj, k.param.tag) >= 0.5 ? 0 : 1)
    paintSynthKey(activeDevice, i)
}
function clearSynthKeys(activeDevice) {          // LAYER 2: dark; LAYER 1: the instrument-window keys
    for (var i = 0; i < 8; i++) {
        send(activeDevice, 'tz' + i, sysex(0x24, i, []))
        if (layer2) send(activeDevice, 'g' + (0x18 + i), sysex(0x07, 0x18 + i, [0]))
        else paintTopSoft(activeDevice, i)
    }
}

// LAYER 2 looks for the track's instrument plug-in and shows it on five pages, picked with
// soft keys 1-5. What goes where comes from the bridge: your map from the app
// (instrument_maps.json) or the library's default (library/instrument_defaults.json). For an
// instrument the bridge doesn't know, the pages are worked out here (FILTER, OSC, ENV, MOD,
// VOICE on the faders: the same control on the same fader for every synth). With no
// instrument, or one kept on Quick Controls, the faders hold the track's QCs.
var layer2 = false, synthBase = -1, pendingSynth = false
var instShown = null                              // the instrument last told to the bridge (2E)
var synthPage = 0                    // 0-4, kept when you change tracks
var synthView = null                 // { inst, pages: [{name, faders, vpots, keys}], qc } on the strips
var synthCache = {}                  // instrument object -> pages (big synths are slow to read)
var imaps = {}                       // cid -> map from the bridge, or false: none
var imapIn = null                    // the map being received
var SOFT_KEYS = [0x69, 0x6A, 0x6B, 0x6C, 0x6D]
var MAGENTA = [127, 0, 127]

function lightSoftKeys(activeDevice) {
    for (var i = 0; i < SOFT_KEYS.length; i++) {
        var id = SOFT_KEYS[i], on = layer2 && synthView
        send(activeDevice, 'g' + id, sysex(0x07, id, !on ? [0] : i === synthPage ? [2].concat(MAGENTA) : [1].concat(WHITE)))
    }
}

function synthPagesFor(inst) {
    var key = inst.obj + ':' + inst.cid
    if (!synthCache[key]) {
        var r = { pages: [[], [], [], [], []] }
        try { r = PluginRoles.synthPages(inst.name, inst.cid, PluginRoles.params(da, gMapping, inst.obj)) } catch (e) { oops('vpot_modes_sel.synthPagesFor', e) }
        synthCache[key] = r
    }
    return synthCache[key]
}

// v0.20.1: does this instance have the controls the map names? Omnisphere names its automation
// slots ("1 Global Filt Cut") only when they're set up; an instance whose slots read "Param 10"
// gets Quick Controls instead of faders that move nothing.
var fitCache = {}
function mapFits(inst, m) {
    var key = inst.obj + ':' + inst.cid
    if (key in fitCache) return fitCache[key]
    var checked = 0, same = 0
    for (var p = 0; p < m.pages.length && checked < 6; p++)
        for (var i = 0; i < 8 && checked < 6; i++) {
            var e = m.pages[p].faders[i]
            if (!e || !e.param.title) continue
            var t = ''
            try { t = String(da.getParameterTitle(gMapping, inst.obj, e.param.tag, 64)) } catch (x) { t = e.param.title }
            checked++
            if (t === e.param.title) same++
        }
    return (fitCache[key] = checked === 0 || same * 2 >= checked)
}

function emptyRow() { return [null, null, null, null, null, null, null, null] }
// the map from the bridge, as pages; else the worked-out pages on the faders
function viewPages(inst) {
    var m = imaps[inst.cid]
    if (m) return mapFits(inst, m) ? { qc: m.qc, pages: m.pages } : { qc: true, pages: m.pages.map(function (pg) {
        return { name: pg.name, faders: emptyRow(), vpots: emptyRow(), keys: emptyRow() } }) }
    var sp = synthPagesFor(inst), pages = []
    for (var p = 0; p < 5; p++)
        pages.push({ name: PluginRoles.SYNTH_PAGES[p][0], faders: sp.pages ? (sp.pages[p] || emptyRow()) : emptyRow(),
                     vpots: emptyRow(), keys: emptyRow() })
    return { qc: !!sp.qc, pages: pages }
}

// bridge -> script: 28 begin <cid> (strip byte 1 = faders on QCs), 2D page name, 29 control
// <page> <kind 0 fader 1 V-Pot 2 key> <idx> "tag TAB label TAB title", 2A end, 2B none, 2C changed
function imapMessage(activeDevice, cmd, message) {
    var b = message.slice(6, message.length - 1), t = ''
    var from = cmd === 0x29 ? 2 : 0
    for (var i = from; i < b.length; i++) t += String.fromCharCode(b[i])
    if (cmd === 0x28) {
        var pages = []
        for (var p = 0; p < 5; p++) pages.push({ name: '', faders: emptyRow(), vpots: emptyRow(), keys: emptyRow() })
        imapIn = { cid: t, qc: message[5] === 1, pages: pages }
    } else if (cmd === 0x2D && imapIn && message[5] < 5) {
        imapIn.pages[message[5]].name = t
    } else if (cmd === 0x29 && imapIn && message[5] < 5 && b.length >= 2 && b[0] < 3 && b[1] < 8) {
        var f = t.split('\t'), tag = parseInt(f[0], 10)
        if (!isNaN(tag)) imapIn.pages[message[5]][['faders', 'vpots', 'keys'][b[0]]][b[1]] =
            { param: { tag: tag, title: f[2] || '' }, label: f[1] || '' }
    } else if (cmd === 0x2A && imapIn) {
        imaps[imapIn.cid] = { qc: imapIn.qc, pages: imapIn.pages }
        for (var fk in fitCache) if (fk.slice(fk.indexOf(':') + 1) === imapIn.cid) delete fitCache[fk]
        var c = imapIn.cid
        imapIn = null
        if (synthView && synthView.inst.cid === c) synthRefresh(activeDevice)
    } else if (cmd === 0x2B) {
        imaps[t] = false
        if (synthView && synthView.inst.cid === t) synthRefresh(activeDevice)
    } else if (cmd === 0x2C) {                            // changed in the app: ask again
        delete imaps[t]
        if (layer2 && synthView && synthView.inst.cid === t) synthRefresh(activeDevice)
    }
}

function showSynthPage(activeDevice) {
    if (!synthView) return
    var pg = synthView.pages[synthPage] || { faders: emptyRow(), vpots: emptyRow(), keys: emptyRow() }
    if (synthView.qc) {                                  // Quick Controls on faders and V-Pots (the page's own wait)
        if (fxView) closeFx(activeDevice)
        clearSynthKeys(activeDevice)
        qcFlipSub.mAction.mActivate.trigger(gMapping)
    } else {
        if (vpotMode === 'Synth') modes[0].sub.mAction.mActivate.trigger(gMapping)
        openFx(activeDevice, synthView.inst, pg.vpots, synthPage * 8,
               { synth: true, faders: pg.faders, keys: pg.keys, qcFaders: false })
        for (var k = 0; k < 8; k++) paintSynthKey(activeDevice, k)
    }
    lightSoftKeys(activeDevice)
    synthFlipApply(activeDevice)
}

function synthRefresh(activeDevice) {
    if (!layer2 || !ensureDirectAccess() || !gMapping) return
    var base = -1
    try { base = da.getBaseObjectID(gMapping) } catch (e) { oops('vpot_modes_sel.synthRefresh', e) }
    pendingSynth = false
    var inst = PluginRoles.instrument(da, gMapping)
    synthBase = base
    var shown = inst ? inst.cid + '|' + inst.name : ''
    if (shown !== instShown) {                        // the bridge picks LAYER 3 for CC-only instruments
        instShown = shown
        bridgeMsg(activeDevice, 0x2E, ascii(shown, 72))
    }
    if (inst) {
        if (imaps[inst.cid] === undefined) {
            imaps[inst.cid] = null                        // asked; the answer calls back here
            bridgeMsg(activeDevice, 0x28, ascii(inst.cid, 40))
        }
        var vp = viewPages(inst)
        synthView = { inst: inst, pages: vp.pages, qc: vp.qc }
        showSynthPage(activeDevice)
    } else {
        synthView = null
        closeFx(activeDevice)
        clearSynthKeys(activeDevice)
        lightSoftKeys(activeDevice)
        qcFlipSub.mAction.mActivate.trigger(gMapping)    // no instrument: the track's QCs
    }
    synthFlipApply(activeDevice)
}
onKey[0x41] = function (activeDevice) {          // LAYER 2
    csClose(activeDevice)
    layer2 = true
    updateColours(activeDevice)
    synthRefresh(activeDevice)
}
onKey[0x40] = function (activeDevice) {          // LAYER 1: back to the mixer V-Pots
    layer2 = false
    instShown = null
    synthView = null
    updateColours(activeDevice)
    closeFx(activeDevice)
    clearSynthKeys(activeDevice)
    lightSoftKeys(activeDevice)
    if (vpotMode === 'Synth' && gMapping) modes[0].sub.mAction.mActivate.trigger(gMapping)
    synthFlipApply(activeDevice)
    if (softBank && softBankKind === 1) csOpen(activeDevice)   // the channel-strip bank again
}
// SOFT 1-5: synth page. From another layer this also switches to LAYER 2.
for (var sk = 0; sk < SOFT_KEYS.length; sk++) {
    (function (n) {
        onKey[SOFT_KEYS[n]] = function (activeDevice) {
            synthPage = n
            if (!layer2) { onKey[0x41](activeDevice); return }
            if (synthView) showSynthPage(activeDevice)
        }
    })(sk)
}

var pluginMode = true               // SEND keys = insert slots (on at start)
var shiftHeld = false
// FLIP pages come after the normal ones (see above)
for (var fm = 0; fm < modes.length; fm++) modes[fm].flip = vpotArea.makeSubPage(modes[fm].name + ' Flip')

function lightModeKeys(activeDevice, active) {
    send(activeDevice, 'g' + keyIds['Pan'], sysex(0x07, keyIds['Pan'], [active === 'Pan' && !fxView ? 2 : 1]))
    if (pluginMode) return                                         // slot lamps instead
    for (var n = 1; n <= 8; n++) {
        var id = keyIds['Send ' + n], at = n + keyBank()
        send(activeDevice, 'g' + id, sysex(0x07, id, [at > SENDS ? 0 : active === 'Send ' + at && !fxView ? 2 : 1]))
    }
}
// SEND modes: V-Pot push = send on / off, SHIFT (UF1) + push = pre / post.
// The top line shows the send's destination, the lower line its level (OFF when off).
var sendOn = [], sendPre = [], sendLevel = [], sendDest = {}
function sendMode() {
    var m = currentMode()
    return m && m.send !== undefined && !fxView && !layer2 && !qcView ? m : null
}
function paintSendStrip(activeDevice, i) {
    var m = sendMode()
    if (!m) return
    var dest = (sendDest[m.send] || [])[i]
    midiOutput.sendMidi(activeDevice, dest ? sysex(0x01, i, ascii(dest, 24)) : (cache['name' + i] || sysex(0x01, i, [])))
    send(activeDevice, 'low' + i, sysex(0x03, i, ascii(sendOn[i] === false ? 'OFF' : (sendPre[i] && !flipOn ? 'P' : '') + (sendLevel[i] || ''), 7)))
}
function sendView(activeDevice) {
    for (var i = 0; i < 8; i++) {
        if (sendMode()) { readDests(activeDevice, i); paintSendStrip(activeDevice, i) }
        else if (!qcView && !fxView && cache['name' + i]) midiOutput.sendMidi(activeDevice, cache['name' + i])
    }
}
for (var m2 = 0; m2 < modes.length; m2++) {
    (function (mode) {
        mode.sub.mOnActivate = function (activeDevice) {
            vpotMode = mode.name
            flipOn = false
            tellFlip(activeDevice, mode)
            lightModeKeys(activeDevice, mode.name)
            lightFlip(activeDevice)
            sendView(activeDevice)
            panRoute(activeDevice, true)
        }
        mode.flip.mOnActivate = function (activeDevice) {
            vpotMode = mode.name
            flipOn = true
            tellFlip(activeDevice, mode)
            lightModeKeys(activeDevice, mode.name)
            lightFlip(activeDevice)
            sendView(activeDevice)
            panRoute(activeDevice, true)
        }
    })(modes[m2])
}
function modePressed(activeDevice, mode) {
    layer2 = false
    synthView = null
    closeFx(activeDevice)
    synthFlipApply(activeDevice)
    lightSoftKeys(activeDevice)
    if (gMapping) (flipOn ? mode.flip : mode.sub).mAction.mActivate.trigger(gMapping)
    lightModeKeys(activeDevice, mode.name)
}
onKey[keyIds['Pan']] = function (activeDevice) { modePressed(activeDevice, modes[0]) }
for (var sk = 1; sk <= 8; sk++) (function (n) {
    onKey[keyIds['Send ' + n]] = function (activeDevice) {
        var at = n + keyBank()
        if (pluginMode) slotPressed(activeDevice, at)
        else if (at <= SENDS) modePressed(activeDevice, modes[at])
    }
})(sk)

// CHANNEL: the SEND / PLUGIN keys are 9-16 while it is lit: inserts with PLUG-IN on, sends with it off.
// It changes what the keys pick, not what is picked: the V-Pots keep the send they had
var KEY_CHANNEL = 0x51, bank2 = false
function keyBank() { return bank2 ? 8 : 0 }
function lightBankKey(activeDevice) {
    send(activeDevice, 'g' + KEY_CHANNEL, sysex(0x07, KEY_CHANNEL, bank2 ? [1].concat(PURPLE) : [1]))   // on: LATCH's purple
}
onKey[KEY_CHANNEL] = function (activeDevice) {
    bank2 = !bank2
    lightBankKey(activeDevice)
    if (pluginMode) paintSlots(activeDevice)
    else lightModeKeys(activeDevice, vpotMode)
}

// FLIP: faders <-> V-Pots for PAN and the sends
var KEY_FLIP = 0x54
function currentMode() {
    for (var i = 0; i < modes.length; i++) if (modes[i].name === vpotMode) return modes[i]
    return null
}
// the UF1's fader flips with the UF8 (bridge 38 <flip> <0 pan | 1-16 send>)
function tellFlip(activeDevice, mode) {
    bridgeMsg(activeDevice, 0x38, [flipOn ? 1 : 0, mode && mode.send !== undefined ? mode.send + 1 : 0])
}
function lightFlip(activeDevice) {
    send(activeDevice, 'g' + KEY_FLIP, sysex(0x07, KEY_FLIP, [layer2 ? 0 : flipOn ? 2 : 1]))
}
onKey[KEY_FLIP] = function (activeDevice) {
    if (layer2) return                                // LAYER 2: faders, V-Pots and keys are mapped
    var mode = currentMode()
    if (!mode || fxView || !gMapping) return          // not with effects, synth or no mode
    ;(flipOn ? mode.sub : mode.flip).mAction.mActivate.trigger(gMapping)
}

// ---- SEL keys: NORM selects, REC record-enables
var selArea = page.makeSubPageArea('SEL')
var selSubs = [selArea.makeSubPage('Norm'), selArea.makeSubPage('Rec')]
var KEY_NORM = 0x70, KEY_REC = 0x71
function lightSelKeys(activeDevice, rec) {
    send(activeDevice, 'g' + KEY_NORM, sysex(0x07, KEY_NORM, [rec ? 1 : 2]))
    send(activeDevice, 'g' + KEY_REC, sysex(0x07, KEY_REC, [rec ? 2 : 1]))
}
selSubs[0].mOnActivate = function (activeDevice) { lightSelKeys(activeDevice, false); bridgeMsg(activeDevice, 0x34, [0]) }
selSubs[1].mOnActivate = function (activeDevice) { lightSelKeys(activeDevice, true); bridgeMsg(activeDevice, 0x34, [1]) }
page.makeActionBinding(keys['Norm'].mSurfaceValue, selSubs[0].mAction.mActivate)
page.makeActionBinding(keys['Rec'].mSurfaceValue, selSubs[1].mAction.mActivate)

// ---- strips
function wireStrip(i) {
    var s = strips[i]
    var ch = bank.makeMixerBankChannel()
    s.ch = ch

    // fader = volume, except under FLIP where it takes the V-Pot's job
    for (var fv = 0; fv < modes.length; fv++)
        page.makeValueBinding(s.fader.mSurfaceValue, ch.mValue.mVolume).setValueTakeOverModeJump().setSubPage(modes[fv].sub)
    page.makeValueBinding(s.fader.mSurfaceValue, ch.mValue.mVolume).setValueTakeOverModeJump().setSubPage(qcSub)
    page.makeValueBinding(s.fader.mSurfaceValue, ch.mValue.mPan).setValueTakeOverModeJump().setSubPage(modes[0].flip)
    page.makeValueBinding(s.vpot.mSurfaceValue, ch.mValue.mVolume).setSubPage(modes[0].flip)
    page.makeValueBinding(s.solo.mSurfaceValue, ch.mValue.mSolo).setTypeToggle()
    s.soloVar = surface.makeCustomValueVariable('soloOnly' + i)          // SHIFT + SOLO
    page.makeValueBinding(s.soloVar, ch.mValue.mSolo)
    page.makeValueBinding(s.cut.mSurfaceValue, ch.mValue.mMute).setTypeToggle()
    page.makeValueBinding(s.sel.mSurfaceValue, ch.mValue.mSelected).setTypeToggle().setSubPage(selSubs[0])
    s.selVar = surface.makeCustomValueVariable('stripSelected' + i)      // which strip is selected; selects it
    page.makeValueBinding(s.selVar, ch.mValue.mSelected)
    s.selVar.mOnProcessValueChange = function (activeDevice, v) { stripSel[i] = v > 0.5 }
    page.makeValueBinding(s.sel.mSurfaceValue, ch.mValue.mRecordEnable).setTypeToggle().setSubPage(selSubs[1])
    if (ch.mValue.mVUMeter) page.makeValueBinding(s.meter, ch.mValue.mVUMeter)

    page.makeValueBinding(s.vpot.mSurfaceValue, ch.mValue.mPan).setSubPage(modes[0].sub)
    for (var m = 1; m < modes.length; m++) {
        var slot = ch.mSends.getByIndex(modes[m].send)
        page.makeValueBinding(s.vpot.mSurfaceValue, slot.mLevel).setSubPage(modes[m].sub)
        page.makeValueBinding(s.fader.mSurfaceValue, slot.mLevel).setValueTakeOverModeJump().setSubPage(modes[m].flip)
        page.makeValueBinding(s.vpot.mSurfaceValue, ch.mValue.mVolume).setSubPage(modes[m].flip)
    }
    s.panVar = surface.makeCustomValueVariable('stripPan' + i)
    page.makeValueBinding(s.panVar, ch.mValue.mPan)
    s.sendOnVar = surface.makeCustomValueVariable('sendOn' + i)
    s.sendPreVar = surface.makeCustomValueVariable('sendPre' + i)
    for (var m3 = 1; m3 < modes.length; m3++) {
        var sl = ch.mSends.getByIndex(modes[m3].send), subs3 = [modes[m3].sub, modes[m3].flip]
        for (var k3 = 0; k3 < 2; k3++) {
            page.makeValueBinding(s.sendOnVar, sl.mOn).setSubPage(subs3[k3])
            if (sl.mPrePost) page.makeValueBinding(s.sendPreVar, sl.mPrePost).setSubPage(subs3[k3])
        }
        sl.mLevel.mOnTitleChange = (function (sn) {
            return function (activeDevice, am, objectTitle, valueTitle) {
                // Cubase names the destination here, or not: read from the slots themselves when they can be
                // (readDests). Ignored when it is just our own track or "Send n"
                if (destRead[i]) return
                var t = String(objectTitle || ''), v = String(valueTitle || '')
                var dest = t && !/^send ?\d*$/i.test(t) && t !== chTitle[i] ? t : (v && !/level|^send ?\d*$/i.test(v) ? v : '')
                ;(sendDest[sn] || (sendDest[sn] = []))[i] = dest
                var m = sendMode()
                if (m && m.send === sn) paintSendStrip(activeDevice, i)
            }
        })(modes[m3].send)
    }
    s.sendOnVar.mOnProcessValueChange = function (activeDevice, v) { sendOn[i] = v > 0.5; paintSendStrip(activeDevice, i) }
    s.sendPreVar.mOnProcessValueChange = function (activeDevice, v) { sendPre[i] = v > 0.5; paintSendStrip(activeDevice, i) }
    s.vpotPush.mSurfaceValue.mOnProcessValueChange = function (activeDevice, v) {
        if (v > 0.5 && combinedHere(i)) {                 // combined panner: position <-> width
            if (shiftHeld) panReset(activeDevice, i)      // SHIFT + push: centre, full width
            else setWidthMode(activeDevice, i, !widthMode[i], false)
            paintPan(activeDevice, i)
            return
        }
        if (v < 0.5) return
        if (fxView || csView) { potDefault(activeDevice, i); return }
        if (panActive()) { s.panVar.setProcessValue(activeDevice, 0.5); return }      // PAN: the centre
        if (!sendMode()) return
        if (shiftHeld) s.sendPreVar.setProcessValue(activeDevice, sendPre[i] ? 0 : 1)
        else s.sendOnVar.setProcessValue(activeDevice, sendOn[i] === false ? 1 : 0)
    }
    // top soft key above the strip: that track's instrument or Channel Settings
    s.instWinVar = surface.makeCustomValueVariable('instWin' + i)
    s.editWinVar = surface.makeCustomValueVariable('editWin' + i)
    try { page.makeValueBinding(s.instWinVar, ch.mValue.mInstrumentOpen) } catch (e) { oops('strips.s.vpotPush.mSurfaceValue.mOnProcessValueChange', e) }
    try { page.makeValueBinding(s.editWinVar, ch.mValue.mEditorOpen) } catch (e) { oops('strips.s.vpotPush.mSurfaceValue.mOnProcessValueChange.2', e) }
    s.instWinVar.mOnProcessValueChange = function (activeDevice, v) { instWin[i] = v > 0.5; paintTopSoft(activeDevice, i) }
    s.editWinVar.mOnProcessValueChange = function (activeDevice, v) { editWin[i] = v > 0.5; paintTopSoft(activeDevice, i) }
    onKey[0x18 + i] = function (activeDevice) { topSoftPress(activeDevice, i) }
    var q = selQc.getByIndex(i)
    page.makeValueBinding(s.vpot.mSurfaceValue, q).setSubPage(qcSub)
    page.makeValueBinding(s.vpot.mSurfaceValue, q).setSubPage(qcFlipSub)
    page.makeValueBinding(s.fader.mSurfaceValue, q).setValueTakeOverModeJump().setSubPage(qcFlipSub)
    page.makeValueBinding(s.fader.mSurfaceValue, q).setValueTakeOverModeJump().setSubPage(qcFaderSub)
    q.mOnTitleChange = function (activeDevice, am, objectTitle, valueTitle) {
        qcNames[i] = valueTitle ? PluginRoles.label(valueTitle, { synth: true }) : ''
        if (qcView) midiOutput.sendMidi(activeDevice, sysex(0x01, i, ascii(qcNames[i] || ('QC ' + (i + 1)), 24)))
        if (fxView && fxView.synth && fxView.qcFaders) paintSynthStrip(activeDevice, i)
    }

    ch.mOnTitleChange = function (activeDevice, activeMapping, title) {
        if (chTitle[i] !== String(title || '')) { panStale[i] = true; widthMode[i] = false }
        chTitle[i] = String(title || '')
        send(activeDevice, 'name' + i, sysex(0x01, i, ascii(title, 24)))
        send(activeDevice, 'tn' + i, sysex(0x39, i, ascii(title, 24)))   // the track, for the SSL plug-in meters
        paintSendStrip(activeDevice, i)
    }
    ch.mOnColorChange = function (activeDevice, activeMapping, r, g, b, a, isActive) {
        chRgb[i] = [Math.round(r * 127), Math.round(g * 127), Math.round(b * 127)]
        chActive[i] = !!isActive
        paintTopSoft(activeDevice, i)
        sendColour(activeDevice, i)
        if (!isActive && !isInput(i)) {
            send(activeDevice, 'name' + i, sysex(0x01, i, []))
            send(activeDevice, 'low' + i, sysex(0x03, i, []))
            send(activeDevice, 'db' + i, sysex(0x04, i, []))
        }
    }
    s.fader.mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
        send(activeDevice, 'db' + i, sysex(0x04, i, ascii(String(value).replace(/\s*dB\s*$/i, ''), 6)))
    }
    s.fader.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        var v = Math.round(value * 16383)
        remember('pb' + i, [0xE0 | i, v & 0x7F, (v >> 7) & 0x7F])
    }
    s.vpot.mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
        if (sendMode()) { sendLevel[i] = String(value); paintSendStrip(activeDevice, i); return }
        potText[i] = String(value)                        // kept: shown again when a combined panner goes
        if (combinedHere(i)) return                       // the combined panner draws itself
        send(activeDevice, 'low' + i, sysex(0x03, i, ascii(value, 7)))
    }
    s.vpot.mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        potValue[i] = value
        if (combinedHere(i)) return
        send(activeDevice, 'ring' + i, sysex(0x06, i, [Math.round(value * 127)]))
    }
    // Cubase's meter value is linear amplitude (1.0 = 0 dBFS), as on the UC1.
    // Sent as 0-127 = -60..0 dB; the bridge puts it on SSL's -55..0 dB scale.
    s.meter.mOnProcessValueChange = function (activeDevice, value) {
        var db = value > 0 ? 20 * Math.log(value) / Math.LN10 : -120
        var v = Math.max(0, Math.min(127, Math.round((db + 60) / 60 * 127)))
        if (activeDevice.getState('m' + i) === String(v)) return
        activeDevice.setState('m' + i, String(v))
        midiOutput.sendMidi(activeDevice, sysex(0x05, i, [v]))
    }
}
for (var j = 0; j < 8; j++) wireStrip(j)

// ------------------------------------------------------------ plug-in parameter scan
// Press the 360 key: every plug-in on the selected track is listed, with each
// parameter's name, value text, units and raw value, and the bridge saves it
// to a text file in the "scans" folder. Read-only: nothing is changed.

var da = null          // created on activation, never at load (load-time makeDirectAccess errors)
var gMapping = null
var selName = ''
var KEY_360 = 0x46

function ensureDirectAccess() {
    if (!da) {
        try { da = host.makeDirectAccess(host.mTrackSelection.mMixerChannel) } catch (e) { da = null }
        if (da) wireDirectAccess()
    }
    return da
}

host.mTrackSelection.mMixerChannel.mOnTitleChange = function (activeDevice, am, title) {
    gMapping = am
    var changed = title !== selName
    selName = title
    if (changed) {                                      // the UF1 mirrors this track's width mode
        var wsel = -1
        for (var wi = 0; wi < 8; wi++) if (chTitle[wi] && chTitle[wi] === title) { wsel = wi; break }
        bridgeMsg(activeDevice, 0x3D, [wsel >= 0 && widthMode[wsel] ? 1 : 0])
    }
    if (changed) trackChanged(activeDevice)
    if (changed && layer2) {
        var b = -1
        try { b = da.getBaseObjectID(am) } catch (e) { oops('plugin_scan.host.mTrackSelection.mMixerChannel.mOnTitleChange', e) }
        if (b === synthBase) pendingSynth = true        // Cubase hasn't switched yet
        else synthRefresh(activeDevice)
    }
    if (pluginMode) paintSlots(activeDevice)
}

function esc(text) {                 // keep non-ASCII readable as \uXXXX
    var s = String(text), out = ''
    for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i)
        if (c >= 32 && c < 127) out += s.charAt(i)
        else out += '\\u' + ('0000' + c.toString(16)).slice(-4)
    }
    return out
}

function scanLine(activeDevice, cmd, text) {
    var t = esc(text)
    // long lines go in pieces; the bridge joins 0x21 continuations
    for (var at = 0; at === 0 || at < t.length; at += 200) {
        var part = t.substring(at, at + 200), m = [0xF0, 0x7D, 0x55, DEV, at === 0 ? cmd : 0x23, 0]
        for (var i = 0; i < part.length; i++) m.push(part.charCodeAt(i) & 0x7F)
        m.push(0xF7)
        midiOutput.sendMidi(activeDevice, m)
        if (part.length < 200) break
    }
}

function tryCall(name, args) {       // optional API methods: use them only if present
    try {
        if (typeof da[name] !== 'function') return undefined
        return da[name].apply(da, args)
    } catch (e) { return undefined }
}

// one object and everything under it, as scan lines ("OBJECT ..." then "  P ..." per parameter)
function scanWalk(activeDevice, dd, am, id, depth, path, count) {
    if (depth > 5 || count.objects > 400) return
    count.objects++
    var title = '', n = 0
    function opt(name, args) { try { return typeof dd[name] === 'function' ? dd[name].apply(dd, args) : undefined } catch (e) { return undefined } }
    try { title = dd.getObjectTitle(am, id) } catch (e) { oops('plugin_scan.opt', e) }
    try { n = dd.getNumberOfParameters(am, id) } catch (e) { n = 0 }
    var extra = []
    var tn = opt('getObjectTypeName', [am, id]); if (tn !== undefined) extra.push('type=' + tn)
    var un = opt('getObjectUniqueName', [am, id]); if (un !== undefined) extra.push('unique=' + un)
    var uid = opt('getObjectUniqueID', [am, id]); if (uid !== undefined) extra.push('uid=' + uid)
    var p = path ? path + ' > ' + title : title
    scanLine(activeDevice, 0x21, 'OBJECT depth=' + depth + ' id=' + id + ' params=' + n +
        ' | ' + p + (extra.length ? ' | ' + extra.join(' ') : ''))
    for (var i = 0; i < n; i++) {
        var tag = -1, t = '', dv = '', u = '', pv = ''
        try { tag = dd.getParameterTagByIndex(am, id, i) } catch (e) { oops('plugin_scan.opt.2', e) }
        try { t = dd.getParameterTitle(am, id, tag, 128) } catch (e) { oops('plugin_scan.opt.3', e) }
        try { dv = dd.getParameterDisplayValue(am, id, tag) } catch (e) { oops('plugin_scan.opt.4', e) }
        try { u = dd.getParameterDisplayUnits(am, id, tag) } catch (e) { oops('plugin_scan.opt.5', e) }
        try { pv = Number(dd.getParameterProcessValue(am, id, tag)).toFixed(4) } catch (e) { oops('plugin_scan.opt.6', e) }
        var steps = opt('getParameterStepCount', [am, id, tag])
        var flags = opt('getParameterFlags', [am, id, tag])
        scanLine(activeDevice, 0x21, '  P ' + i + ' | tag=' + tag + ' | ' + t + ' | ' + dv +
            ' | ' + u + ' | ' + pv + (steps !== undefined ? ' | steps=' + steps : '') +
            (flags !== undefined ? ' | flags=' + flags : ''))
        count.params++
    }
    var c = 0
    try { c = dd.getNumberOfChildObjects(am, id) } catch (e) { c = 0 }
    for (var j = 0; j < c; j++) {
        var cid = -1
        try { cid = dd.getChildObjectID(am, id, j) } catch (e) { continue }
        scanWalk(activeDevice, dd, am, cid, depth + 1, p, count)
    }
}

function scan(activeDevice) {
    send(activeDevice, 'g' + KEY_360, sysex(0x07, KEY_360, [2]))
    if (!ensureDirectAccess() || !gMapping) {
        scanLine(activeDevice, 0x20, selName || 'unknown track')
        scanLine(activeDevice, 0x21, 'SCAN FAILED: direct access not ready. Select a track first, then press 360 again.')
        scanLine(activeDevice, 0x22, '')
        send(activeDevice, 'g' + KEY_360, sysex(0x07, KEY_360, [1]))
        return
    }
    var am = gMapping
    scanLine(activeDevice, 0x20, selName)
    var methods = []
    try { for (var k in da) methods.push(k) } catch (e) { oops('plugin_scan.scan', e) }
    scanLine(activeDevice, 0x21, 'API ' + methods.join(' '))
    var count = { objects: 0, params: 0 }
    var base = -1
    try { base = da.getBaseObjectID(am) } catch (e) { oops('plugin_scan.scan.2', e) }
    if (base < 0) scanLine(activeDevice, 0x21, 'SCAN FAILED: no base object for the selected track')
    else scanWalk(activeDevice, da, am, base, 0, '', count)
    scanLine(activeDevice, 0x22, count.objects + ' objects, ' + count.params + ' parameters')
    send(activeDevice, 'g' + KEY_360, sysex(0x07, KEY_360, [1]))
}

keys['360'].mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
    if (value > 0.5) scan(activeDevice)
}

page.mOnActivate = function (activeDevice, am) {
    gMapping = am
    midiOutput.sendMidi(activeDevice, sysex(0x7E, 0, ascii(SCRIPT_ID, 16)))      // which build this is
    sendsLogged = false
    ensureDirectAccess()
    lightModeKeys(activeDevice, vpotMode)
    send(activeDevice, 'g' + KEY_PLUGIN, sysex(0x07, KEY_PLUGIN, onOffLamp(pluginMode)))
    if (pluginMode) paintSlots(activeDevice)
    lightEncKeys(activeDevice)
    lightBankKey(activeDevice)
    paintStaticLamps(activeDevice)
    midiOutput.sendMidi(activeDevice, sysex(0x46, 0, []))          // learned maps, please
    uniformSent = -1
    updateColours(activeDevice)
    midiOutput.sendMidi(activeDevice, sysex(0x32, 0, [encMode]))
    try { encSubs[encMode].mAction.mActivate.trigger(am) } catch (e) { oops('plugin_scan.page.mOnActivate', e) }   // Track mode really on
}

// ------------------------------------------------------------ plug-in mode
// Insert slots through direct access on the selected track. Each slot has
// Edit (window open), Bypass and Effect Type parameters; see PluginRoles.

var KEY_PLUGIN = 0x50, KEY_AUTO_OFF = 0x58
var openSlot = null                  // { slotObj, obj, slot }: the window we opened

function bridgeMsg(activeDevice, cmd, data) { midiOutput.sendMidi(activeDevice, sysex(cmd, 0, data)) }

function slotList() {
    if (!ensureDirectAccess() || !gMapping) return []
    try { return PluginRoles.inserts(da, gMapping) } catch (e) { return [] }
}

// Slot key colours by plug-in type. The bridge puts yours in their place (surface_config.py); another
// kind's white is a hair off the other keys' white, so that it can be told from them.
var SLOT_COLOURS = {          // light shades
    strip: [31, 100, 107],    // channel strip: turquoise (it is EQ + compressor)
    eq: [121, 110, 29],       // EQ: yellow
    comp: [60, 127, 70],      // compressor: light green
    fx: [127, 62, 94],        // reverb, delay, modulation: pink
    other: [126, 126, 126]
}
// PLUGIN and CHANNEL when on: the dim green READ shows when it is off
function onOffLamp(on) { return on ? [1, 0, 127, 0] : [1] }
var MODULATION = /chorus|flang|phas|trem|vibrato|rotary|ensemble|dimension|leslie|doubler|spacemod|ubermod|wobble|modulat/i
var slotKinds = {}            // obj id -> { name, kind }

function slotKind(ins) {
    var c = slotKinds[ins.obj]
    if (c && c.name === ins.name) return c.kind
    var kind = 'other'
    try {
        var params = PluginRoles.params(da, gMapping, ins.obj)
        var r = PluginRoles.classify(ins.name, params)
        if (r.kind === 'cs') {
            kind = 'eq'
            for (var k in r.knob) if (/^(23|25|26|27|28|29)$/.test(k)) kind = 'strip'   // also has dynamics
        } else if (r.kind === 'bc') kind = 'comp'
        else if (r.kind === 'reverb' || r.kind === 'delay') kind = 'fx'
        else {
            var rate = false, depth = false
            for (var i = 0; i < params.length; i++) {
                if (/rate|speed/i.test(params[i].title)) rate = true
                if (/depth|intensity/i.test(params[i].title)) depth = true
            }
            if (MODULATION.test(ins.name) || (rate && depth)) kind = 'fx'
        }
    } catch (e) { oops('plugin_mode.slotKind', e) }
    slotKinds[ins.obj] = { name: ins.name, kind: kind }
    return kind
}

// lit = active, dim = bypassed, dark = empty; in the plug-in's type colour
function paintSlots(activeDevice) {
    var list = slotList(), state = [0, 0, 0, 0, 0, 0, 0, 0], colour = []
    for (var i = 0; i < list.length; i++) {
        var at = list[i].slot - 1 - keyBank()
        if (at < 0 || at > 7) continue
        var off = false
        try { off = da.getParameterProcessValue(gMapping, list[i].slotObj, PluginRoles.TAG_SLOT_BYPASS) > 0.5 } catch (e) { oops('plugin_mode.paintSlots', e) }
        try { off = off || da.getParameterProcessValue(gMapping, list[i].slotObj, 4098) < 0.5 } catch (e) { oops('plugin_mode.paintSlots.2', e) }   // deactivated
        state[at] = off ? 1 : 2
        colour[at] = SLOT_COLOURS[slotKind(list[i])]
    }
    for (var n = 0; n < 8; n++) {
        var id = keyIds['Send ' + (n + 1)]
        send(activeDevice, 'g' + id, sysex(0x07, id, [state[n]].concat(colour[n] || [127, 127, 127])))
    }
}

function setPluginMode(activeDevice, on) {
    pluginMode = on
    send(activeDevice, 'g' + KEY_PLUGIN, sysex(0x07, KEY_PLUGIN, onOffLamp(on)))
    if (on) paintSlots(activeDevice)
    else { closeFx(activeDevice); lightModeKeys(activeDevice, vpotMode) }
    if (typeof mixMode === 'function') mixMode(activeDevice)
}
onKey[KEY_PLUGIN] = function (activeDevice) {
    if (shiftHeld && !layer2) { pluginOnUf8(activeDevice); return }
    setPluginMode(activeDevice, !pluginMode)
}
// SHIFT + PLUGIN: the selected track's channel strip (else its compressor) on the V-Pots, in
// pages, without opening its window; again: off
function pluginOnUf8(activeDevice) {
    if (fxView && fxView.pages) { closeFx(activeDevice); return }
    var list = slotList(), best = null
    for (var i = 0; i < list.length; i++) {
        var pages = uc1Pages(list[i])
        if (!pages) continue
        var e = null
        try { e = csEntry(da, gMapping, list[i]) } catch (x) { oops('plugin_mode.pluginOnUf8', x) }
        if (!best || (e && e.kind === 'cs' && best.kind !== 'cs')) best = { ins: list[i], pages: pages, kind: e ? e.kind : '' }
        if (best.kind === 'cs') break
    }
    if (best) openPaged(activeDevice, best.ins, best.pages)
}

function setParam(obj, tag, v) {
    try { da.setParameterProcessValue(gMapping, obj, tag, v); return true } catch (e) { return false }
}
function getParam(obj, tag) {
    try { return da.getParameterProcessValue(gMapping, obj, tag) } catch (e) { return 0 }
}

function slotPressed(activeDevice, n) {
    var list = slotList(), ins = null
    for (var i = 0; i < list.length; i++) if (list[i].slot === n) ins = list[i]
    if (!ins) return                                       // empty slot
    var am = gMapping
    if (shiftHeld) {                                       // SHIFT + slot: bypass on / off
        setParam(ins.slotObj, PluginRoles.TAG_SLOT_BYPASS, getParam(ins.slotObj, PluginRoles.TAG_SLOT_BYPASS) > 0.5 ? 0 : 1)
        paintSlots(activeDevice)
        return
    }
    var isOpen = getParam(ins.slotObj, PluginRoles.TAG_SLOT_EDIT) > 0.5
    if (isOpen) {                                          // open already: close it
        if (openSlot && openSlot.slotObj === ins.slotObj) openSlot = null
        setParam(ins.slotObj, PluginRoles.TAG_SLOT_EDIT, 0)
        if (fxView && fxView.obj === ins.obj) closeFx(activeDevice)
        updateColours(activeDevice)
        return
    }
    focusInsert(activeDevice, ins)
}

// Make `ins` the one open plug-in window: close the one before, open this
// one, point the UC1 or the V-Pots at it.
function focusInsert(activeDevice, ins) {
    var prev = openSlot
    openSlot = { slotObj: ins.slotObj, obj: ins.obj, slot: ins.slot }
    mixFollow(activeDevice, ins)                           // the app's Mixer shows it on its strip too
    seenIns = null
    if (prev && prev.slotObj !== ins.slotObj)              // one plug-in window at a time
        setParam(prev.slotObj, PluginRoles.TAG_SLOT_EDIT, 0)
    setParam(ins.slotObj, PluginRoles.TAG_SLOT_EDIT, 1)
    showInsert(activeDevice, ins)
}

// `ins` on the UC1 or the V-Pots, whichever its kind belongs on. uc1Only: not on the V-Pots
function showInsert(activeDevice, ins, uc1Only) {
    var am = gMapping
    var r = { kind: null }, pages = null
    try { r = PluginRoles.classify(ins.name, PluginRoles.params(da, am, ins.obj)) } catch (e) { oops('plugin_mode.focusInsert.2', e) }
    if (r.kind === 'cs' || r.kind === 'bc')
        bridgeMsg(activeDevice, 0x31, [ins.slot])         // the UC1 follows EQs, compressors and strips
    if (uc1Only) return
    if (layer2) {
        // LAYER 2 keeps the instrument on the V-Pots
    } else if ((r.kind === 'cs' || r.kind === 'bc') && (pages = uc1Pages(ins))) {
        openPaged(activeDevice, ins, pages)                // its UC1 map on the V-Pots, in pages
    } else if (r.kind === 'cs' && r.strip) {
        closeFx(activeDevice)                              // channel strips: UC1 only
    } else if (r.pots) {
        openFx(activeDevice, ins, r.pots)                  // EQs and compressors also on the V-Pots
    } else closeFx(activeDevice)
    updateColours(activeDevice)
}

// ---- the instrument's window (TRIM, LATCH), and what a new selected track changes here
var editInstVar = surface.makeCustomValueVariable('editInstrument')
var instVar = surface.makeCustomValueVariable('instOpenSel')        // read only: is it open?
page.makeCommandBinding(editInstVar, 'Edit', 'Edit VST Instrument')
try { page.makeValueBinding(instVar, selValues.mInstrumentOpen) } catch (e) { oops('instrument_window.load', e) }
var instIsOpen = false
instVar.mOnProcessValueChange = function (activeDevice, v) { instIsOpen = v > 0.5 }
function nowMs() { return new Date().getTime() }
function pressCommand(activeDevice, v) { v.setProcessValue(activeDevice, 1); v.setProcessValue(activeDevice, 0) }
function trackChanged(activeDevice) {
    if (projSelBusy()) return                         // our own reselect for the Project window (push CHANNEL)
    if (!layer2) closeFx(activeDevice)                // V-Pots back to the mixer
    seenIns = null
}

// ---- the plug-in window you click is the plug-in on the UC1 and the V-Pots
// Nothing is opened or closed here. Cubase's insert viewer says which insert of the selected track has the
// plug-in window in front; a window opened with the mouse is seen by its slot's Edit as well. With PLUG-IN off
// (the SEND keys are sends) only the UC1 follows: the V-Pots stay in the mixer. The look waits for the
// bridge's call-back, so Cubase has finished changing tracks or windows by then.
var TOKEN_FOCUS = 0x7A
var focusSaid = '', focusId = -1, focusSlotObj = -1, focusAsked = false
var seenIns = null                       // { slotObj, obj, slot }: on the V-Pots because its window was clicked
var focusLogs = 0
var focusViewer = null
try {
    focusViewer = host.mTrackSelection.mMixerChannel.mInsertAndStripEffects.makeInsertEffectViewer('windowInFocus').followPluginWindowInFocus()
    var focusOpenVar = surface.makeCustomValueVariable('focusWindowOpen')
    page.makeValueBinding(focusOpenVar, focusViewer.mEdit)
    focusViewer.mOnChangePluginIdentity = function (activeDevice, am, name) { focusHeard(activeDevice, am, name) }
    focusViewer.mOnTitleChange = function (activeDevice, am, title) { if (title) focusHeard(activeDevice, am, title) }
} catch (e) { oops('follow_focus.load', e); focusViewer = null }

function focusHeard(activeDevice, am, name) {
    focusSaid = String(name || '')
    if (!focusSaid) return
    try { focusId = Number(focusViewer.getRuntimeID(am)) } catch (e) { focusId = -1 }
    focusSlotObj = -1
    askFocus(activeDevice)
}
function windowOpened(activeDevice, slotObj) {       // Edit of a slot went on (160_automation_lamps.js)
    if (openSlot && openSlot.slotObj === slotObj) return   // a slot key did it
    focusSlotObj = slotObj
    askFocus(activeDevice)
}
function windowClosed(activeDevice, slotObj) {
    if (!seenIns || seenIns.slotObj !== slotObj) return
    if (fxView && fxView.obj === seenIns.obj) closeFx(activeDevice)
    seenIns = null
    updateColours(activeDevice)
}
function askFocus(activeDevice) {
    if (focusAsked) return
    focusAsked = true
    bridgeMsg(activeDevice, 0x37, [TOKEN_FOCUS])
}
// which insert is meant: by its object, else by its name among those whose window is open
function focusInsertOf(list) {
    var i, same = []
    if (focusSlotObj >= 0) for (i = 0; i < list.length; i++) if (list[i].slotObj === focusSlotObj) return list[i]
    for (i = 0; i < list.length; i++) if (focusId >= 0 && (list[i].slotObj === focusId || list[i].obj === focusId)) return list[i]
    var want = focusSaid.toLowerCase()
    for (i = 0; i < list.length; i++) {
        var n = String(list[i].name || '').toLowerCase()
        if (n && want && (n === want || want.indexOf(n) >= 0) && getParam(list[i].slotObj, PluginRoles.TAG_SLOT_EDIT) > 0.5) same.push(list[i])
    }
    return same.length === 1 ? same[0] : null          // two of the same open: not known which
}
function focusCallback(activeDevice) {
    focusAsked = false
    if (!gMapping || (!focusSaid && focusSlotObj < 0)) return
    var ins = focusInsertOf(slotList()), byEdit = focusSlotObj >= 0
    if (focusLogs++ < 12) try {
        bridgeMsg(activeDevice, 0x1A, ascii('window in front: ' + (byEdit ? 'opened' : focusSaid) + ' (' + focusId + ') -> ' + (ins ? 'insert ' + ins.slot : 'none here'), 110))
    } catch (e) { oops('follow_focus.log', e) }
    focusSlotObj = -1
    if (!ins || (openSlot && openSlot.slotObj === ins.slotObj) || (seenIns && seenIns.slotObj === ins.slotObj && (!pluginMode || fxView))) return
    seenIns = { slotObj: ins.slotObj, obj: ins.obj, slot: ins.slot }
    if (!layer2) mixFollow(activeDevice, ins)
    showInsert(activeDevice, ins, !pluginMode)
}
// ---- top soft keys: the strip's instrument; SHIFT: its Channel Settings
var SOFT_TOKEN = 0x70                // call-back tokens 70-7F: kept free for the soft keys
var instWin = [], editWin = [], chRgb = [], chActive = []
function paintTopSoft(activeDevice, i) {
    if (layer2 && fxView && fxView.synth) return          // LAYER 2: the key shows its switch
    if (csView) { csPaintKey(activeDevice, i); return }    // DAW Control: the control it picks
    if (fxPaged()) { fxPageKey(activeDevice, i); return }  // a plug-in's pages
    var rgb = chRgb[i] || WHITE
    if (rgb[0] + rgb[1] + rgb[2] < 20) rgb = WHITE         // a black track still shows
    var st = chActive[i] === false ? 0 : (instWin[i] || editWin[i]) ? 2 : 1
    send(activeDevice, 'g' + (0x18 + i), sysex(0x07, 0x18 + i, st ? [st].concat(rgb) : [0]))
}
function topSoftPress(activeDevice, i) {
    if (bankKeysOn()) { bankPress(activeDevice, i); return }   // a bank of commands (DAW Control)
    if (csView) { csKeyPress(activeDevice, i); return }        // the channel strip across the strips
    if (fxPaged()) { fxGoPage(activeDevice, i); return }       // the selected plug-in's pages
    if (layer2) {                                          // LAYER 2: the page's switch, if any
        if (fxView && fxView.synth) synthKeyPress(activeDevice, i)
        return
    }
    if (chActive[i] === false) return
    var s = strips[i]
    if (shiftHeld) s.editWinVar.setProcessValue(activeDevice, editWin[i] ? 0 : 1)
    else s.instWinVar.setProcessValue(activeDevice, instWin[i] ? 0 : 1)
}

// ---- push the CHANNEL encoder (Track mode): select the selected mixer channel's track in
// the Project window. With Cubase's "Sync Selection in Project Window and MixConsole" off,
// the two keep separate selections; this turns the sync on for a moment, selects the
// channel again (the Project window follows, and scrolls to it if "Scroll to Selected
// Track" is on), then turns it back. Windows don't follow these selection changes.
// (v0.18.1 did this on the top soft keys; opening the instrument window at the same time
// stopped it from following the selection.)
// The preference's key command is a toggle, so it is pressed twice: whatever it was, it is
// again. Steps 150 ms apart (bridge call-backs), so Cubase has taken each before the next.
var TOKEN_PROJSEL_1 = SOFT_TOKEN, TOKEN_PROJSEL_2 = SOFT_TOKEN + 1, TOKEN_PROJSEL_3 = SOFT_TOKEN + 2
var syncSelToggle = surface.makeCustomValueVariable('syncSelToggle')
var syncSelBound = false
try { page.makeCommandBinding(syncSelToggle, 'Preferences', 'Project & MixConsole - Sync Selection in Project Window and MixConsole'); syncSelBound = true } catch (e) { oops('keys_soft_quick_channel.topSoftPress', e) }
var projSel = -1, projSelAt = 0
function projSelBusy() { return projSel >= 0 && nowMs() - projSelAt < 2500 }
// each step goes to the bridge's log (~/Library/Logs/SSL-Cubase-Bridge.log), to see where it stops
function projLog(activeDevice, t) {
    try { bridgeMsg(activeDevice, 0x1A, ascii('select in project: ' + t, 110)) } catch (e) { oops('keys_soft_quick_channel.projLog', e) }
}
// AUTO (under SELECTION MODE): select the selected mixer channel's track in the Project window.
// The key lights while it runs.
var KEY_SELECT_IN_PROJECT = 0x72
function projLamp(activeDevice, on) { send(activeDevice, 'g' + KEY_SELECT_IN_PROJECT, sysex(0x07, KEY_SELECT_IN_PROJECT, [on ? 2 : 1])) }
onKey[KEY_SELECT_IN_PROJECT] = function (activeDevice) { selectInProject(activeDevice, selectedStrip()) }
function selectInProject(activeDevice, i) {
    if (i < 0) { projLog(activeDevice, 'no selected channel on the strips'); return }
    if (projSel >= 0) {
        if (projSelBusy()) return                          // one at a time
        projLog(activeDevice, 'a call-back was lost: sync toggled back')
        pressCommand(activeDevice, syncSelToggle)
    }
    projSel = i
    projSelAt = nowMs()
    projLamp(activeDevice, true)
    projLog(activeDevice, 'AUTO: strip ' + (i + 1) + ' "' + (chTitle[i] || '') + '", track selection "' + selName +
                          '", command bound ' + syncSelBound + '; sync toggled on')
    pressCommand(activeDevice, syncSelToggle)              // sync on
    bridgeMsg(activeDevice, 0x37, [TOKEN_PROJSEL_1])
}
// steps 150 ms apart: deselect, select, sync back off (one per call-back, so Cubase sees
// each change on its own)
function projSelCallback(activeDevice, token) {
    if (projSel < 0) return
    var s = strips[projSel]
    if (token === TOKEN_PROJSEL_1) {
        // Cubase ignores deselecting the only selected channel, so the selection never changes and
        // the Project window has nothing to follow: select a neighbouring channel first, then back
        var nb = projSel + 1 < 8 && chTitle[projSel + 1] ? projSel + 1 : projSel > 0 && chTitle[projSel - 1] ? projSel - 1 : -1
        if (nb >= 0) {
            projLog(activeDevice, 'step to strip ' + (nb + 1) + ' "' + chTitle[nb] + '" (track selection "' + selName + '")')
            strips[nb].selVar.setProcessValue(activeDevice, 1)
        } else {
            projLog(activeDevice, 'no neighbour: deselect strip ' + (projSel + 1) + ' (track selection "' + selName + '")')
            s.selVar.setProcessValue(activeDevice, 0)
        }
        bridgeMsg(activeDevice, 0x37, [TOKEN_PROJSEL_2])
    } else if (token === TOKEN_PROJSEL_2) {
        projLog(activeDevice, 'select strip ' + (projSel + 1) + ' (selected now ' + !!stripSel[projSel] + ', track selection "' + selName + '")')
        s.selVar.setProcessValue(activeDevice, 1)
        bridgeMsg(activeDevice, 0x37, [TOKEN_PROJSEL_3])
    } else {
        projLog(activeDevice, 'sync toggled off (strip selected ' + !!stripSel[projSel] + ', track selection "' + selName + '")')
        pressCommand(activeDevice, syncSelToggle)
        projSel = -1
    }
}

// ---- QUICK 2 / 3: Undo / Redo, Save / Save New Version
var quickCmds = [[0x44, 'Edit', 'Undo', 'Edit', 'Redo'], [0x45, 'File', 'Save', 'File', 'Save New Version']]
for (var qk = 0; qk < quickCmds.length; qk++) (function (Q) {
    var name = Q[0] === 0x44 ? 'Quick 2' : 'Quick 3'
    if (userKey(name)) { bindUserKey(name); return }      // yours (Keys page)
    var plain = surface.makeCustomValueVariable('quick' + Q[0]), shifted = surface.makeCustomValueVariable('quickShift' + Q[0])
    try { page.makeCommandBinding(plain, Q[1], Q[2]) } catch (e) { oops('keys_soft_quick_channel.projSelCallback', e) }
    try { page.makeCommandBinding(shifted, Q[3], Q[4]) } catch (e) { oops('keys_soft_quick_channel.projSelCallback.2', e) }
    onKey[Q[0]] = function (activeDevice) { pressCommand(activeDevice, shiftHeld ? shifted : plain) }
})(quickCmds[qk])

// ---- CHANNEL encoder (Track mode): step through the channels on the UF8's strips.
// Next / previous strip; at the right or left edge the bank shifts by one channel and
// the new edge strip is selected once Cubase has moved the bank (a bridge call-back).
var TOKEN_STEP = 0x7E, TOKEN_LATCH = 0x7D, TOKEN_BANK = 0x7B
var stripSel = [], stepPending = null
function selectedStrip() {
    for (var i = 0; i < 8; i++) if (stripSel[i]) return i
    for (var j = 0; j < 8; j++) if (chTitle[j] && chTitle[j] === selName) return j   // by the selected track's name
    return -1
}
var encLogs = 0
function encLog(t) { if (encLogs++ < 30) try { console.log('UF8 encoder: ' + t) } catch (e) { } }
function selectStrip(activeDevice, i) { strips[i].selVar.setProcessValue(activeDevice, 1) }
function stepChannel(activeDevice, dir) {
    if (stepPending) return                                   // a bank shift is under way
    var cur = selectedStrip()
    encLog((dir > 0 ? 'next' : 'previous') + ' from strip ' + (cur + 1) + ' (' + selName + ')')
    if (cur < 0) {                                            // the selection isn't on the UF8: start at its edge
        var first = dir > 0 ? 0 : 7
        while (first >= 0 && first < 8 && !chTitle[first]) first -= dir
        if (first >= 0 && first < 8) selectStrip(activeDevice, first)
        return
    }
    var next = cur + dir
    if (next >= 0 && next < 8) {
        if (chTitle[next]) selectStrip(activeDevice, next)    // past the last channel: stay
        return
    }
    var edge = dir > 0 ? 7 : 0                                // shift the bank by one, then select the new edge
    stepPending = { edge: edge, title: chTitle[edge], tries: 0 }
    pressCommand(activeDevice, dir > 0 ? shiftRightVar : shiftLeftVar)
    bridgeMsg(activeDevice, 0x37, [TOKEN_STEP])
}
function stepCallback(activeDevice) {
    var p = stepPending
    if (!p) return
    if (chTitle[p.edge] !== p.title && chTitle[p.edge]) {     // the bank moved: select the new channel
        stepPending = null
        selectStrip(activeDevice, p.edge)
        return
    }
    if (++p.tries < 3) { bridgeMsg(activeDevice, 0x37, [TOKEN_STEP]); return }
    stepPending = null                                        // the end of the mixer: nothing to shift to
}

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
            pressCommand(activeDevice, editInstVar)
        }
        return
    }
    if (++L.waits < 12) return again()
    latch = null
}


// ---- PAN on stereo tracks with Cubase's Stereo Combined Panner
// Cubase's pan value only moves the combined panner's left edge, so on those strips the
// script takes the V-Pot over (the bridge sends its turns as SysEx 10, see SysEx 3B):
// turning moves the whole stereo image left / right, keeping its width; a push switches
// the V-Pot to the width (and back). The strip shows both edges ("L50 R50"); in width
// mode "W 60%". Each strip reads its panner through its own direct access.
var TAG_PAN_L = 4201, TAG_PAN_R = 4204, TAG_STEREO_MODE = 4302
var stripDa = [], panObj = [], combined = [], widthMode = [], panStale = [], panMask = -1, panPolls = 0
var potText = [], potValue = [], panBack = []     // Cubase's own pan readout, for when a combined panner goes
function panActive() { return vpotMode === 'Pan' && !flipOn && !qcView && !fxView && !layer2 && !csView }
function combinedHere(i) { return !!combined[i] && panActive() }
function stripAccess(i) {
    if (stripDa[i] === undefined) {
        try { stripDa[i] = host.makeDirectAccess(strips[i].ch) } catch (e) { stripDa[i] = null }
        try { if (stripDa[i] && stripDa[i].activate) stripDa[i].activate(gMapping) } catch (e) { oops('combined_panner.stripAccess', e) }
        try { if (stripDa[i]) stripDa[i].mOnParameterChange = mixParamChanged } catch (e) { oops('combined_panner.stripAccess.2', e) }   // the app's Mixer: values at once
    }
    return stripDa[i]
}
function findPanner(i) {
    var d = stripAccess(i), am = gMapping
    if (!d || !am) return -1
    try {
        var base = d.getBaseObjectID(am), n = d.getNumberOfChildObjects(am, base)
        for (var k = 0; k < n; k++) {
            var id = d.getChildObjectID(am, base, k)
            if (!/panner/i.test(String(d.getObjectTitle(am, id) || ''))) continue
            try { d.getParameterProcessValue(am, id, TAG_PAN_R); return id } catch (e) { oops('combined_panner.findPanner', e) }
        }
    } catch (e) { oops('combined_panner.findPanner.2', e) }
    return -1
}
// where the strip's sends go: each slot of the channel's Sends has its bus as a parameter (0, "No Bus": none)
// once, in the bridge's log: how many sends the script may use, and how many the channel shows
var sendsLogged = false
function logSends(activeDevice, seen) {
    if (sendsLogged) return
    sendsLogged = true
    try { bridgeMsg(activeDevice, 0x1A, ascii('sends: ' + SENDS + ' for the script, ' + seen + ' on the channel', 110)) } catch (e) { oops('combined_panner.logSends', e) }
}
var TAG_SEND_OUT = 4099, sendObjs = [], destRead = []
function readDests(activeDevice, i) {
    var d = chTitle[i] ? stripAccess(i) : null, am = gMapping
    if (!d || !am) return
    try {
        var base = d.getBaseObjectID(am), c = sendObjs[i], changed = false
        if (!c || c.base !== base) {
            c = { base: base, slots: null }
            for (var k = 0, n = d.getNumberOfChildObjects(am, base); k < n && !c.slots; k++) {
                var id = d.getChildObjectID(am, base, k)
                if (!/^sends$/i.test(String(d.getObjectTitle(am, id) || ''))) continue
                c.slots = []
                for (var s = 0, m = Math.min(16, d.getNumberOfChildObjects(am, id)); s < m; s++) c.slots.push(d.getChildObjectID(am, id, s))
            }
            sendObjs[i] = c
        }
        if (!c.slots) { destRead[i] = false; return }
        logSends(activeDevice, c.slots.length)
        for (var sn = 0; sn < (i < 8 ? SENDS : 8); sn++) {        // the app's Mixer shows eight
            var slot = c.slots[sn], dest = ''
            if (slot !== undefined && d.getParameterProcessValue(am, slot, TAG_SEND_OUT) > 0)
                dest = String(d.getParameterDisplayValue(am, slot, TAG_SEND_OUT) || '')
            if (/^no bus$/i.test(dest)) dest = ''
            var list = sendDest[sn] || (sendDest[sn] = [])
            if ((list[i] || '') !== dest) changed = true
            list[i] = dest
        }
        destRead[i] = true
        if (!changed) return
        if (i < 8) { if (sendMode()) paintSendStrip(activeDevice, i) }
        else if (mixOn) mixDests(activeDevice, i)
    } catch (e) { sendObjs[i] = null; destRead[i] = false; oops('combined_panner.readDests', e) }
}
function checkPanner(i) {
    panStale[i] = false
    panObj[i] = chTitle[i] ? findPanner(i) : -1
    var was = combined[i], mode = ''
    if (panObj[i] >= 0) try { mode = String(stripDa[i].getParameterDisplayValue(gMapping, panObj[i], TAG_STEREO_MODE)) } catch (e) { oops('combined_panner.checkPanner', e) }
    combined[i] = panObj[i] >= 0 && /combined/i.test(mode)
    if (!combined[i]) widthMode[i] = false
    if (was && !combined[i]) panBack[i] = true          // e.g. now a balance panner: show Cubase's readout again
    return combined[i] !== was
}
function panEdges(i) {
    var d = stripDa[i], am = gMapping
    return { l: d.getParameterProcessValue(am, panObj[i], TAG_PAN_L), r: d.getParameterProcessValue(am, panObj[i], TAG_PAN_R),
             lt: String(d.getParameterDisplayValue(am, panObj[i], TAG_PAN_L)), rt: String(d.getParameterDisplayValue(am, panObj[i], TAG_PAN_R)) }
}
// one edge: a signed amount, -100 (hard left) .. +100 (hard right), C at the centre
function edgeText(v) {
    var n = Math.round((v - 0.5) * 200)
    return n < 0 ? String(n) : n > 0 ? '+' + n : 'C'
}
function fullWidth(e) { return Math.min(e.l, e.r) < 0.005 && Math.max(e.l, e.r) > 0.995 }
// laid out like the UF1: "Pan          -30 +50" ("-30 C", "C +20"; just "Pan" at full
// width), width mode "Width            60%". 19 characters, drawn as is on the value line.
function lineOf(label, val) { return label + new Array(Math.max(1, 19 - label.length - val.length) + 1).join(' ') + val }
function panText(e, i) {
    if (widthMode[i]) return lineOf('Width', Math.round(Math.abs(e.r - e.l) * 100) + '%')
    return lineOf('Pan', fullWidth(e) ? '' : edgeText(e.l) + ' ' + edgeText(e.r))
}
function paintPan(activeDevice, i) {
    if (!combinedHere(i)) return
    var e
    try { e = panEdges(i) } catch (err) { panStale[i] = true; return }
    // one segment: the image's centre, or in width mode the width, 0% hard left .. 100% hard right
    var ring = widthMode[i] ? Math.abs(e.r - e.l) : (e.l + e.r) / 2
    send(activeDevice, 'ring' + i, sysex(0x06, i, [Math.round(ring * 127), 1]))
    send(activeDevice, 'low' + i, sysex(0x03, i, ascii(panText(e, i), 19)))
}
function panTurn(activeDevice, i, d) {
    var e
    try { e = panEdges(i) } catch (err) { return }
    var step = (shiftHeld ? 0.002 : 0.01) * d, l = e.l, r = e.r
    if (widthMode[i]) {                       // width about the centre, kept inside the field
        var c = (l + r) / 2, w = Math.max(0, Math.min(1, Math.abs(r - l) + 2 * step))
        w = Math.min(w, 2 * Math.min(c, 1 - c))
        var flip = r < l
        l = c - (flip ? -w : w) / 2; r = c + (flip ? -w : w) / 2
    } else {                                  // move the image, keeping its width
        step = Math.max(-Math.min(l, r), Math.min(1 - Math.max(l, r), step))
        l += step; r += step
    }
    try {
        stripDa[i].setParameterProcessValue(gMapping, panObj[i], TAG_PAN_L, l)
        stripDa[i].setParameterProcessValue(gMapping, panObj[i], TAG_PAN_R, r)
    } catch (err) { oops('combined_panner.panTurn', err) }
    paintPan(activeDevice, i)
}
// width mode of the selected track's strip is shared with the UF1's pot (they mirror)
function setWidthMode(activeDevice, i, on, fromUF1) {
    widthMode[i] = !!on
    if (!fromUF1 && i === selectedStrip()) bridgeMsg(activeDevice, 0x3D, [on ? 1 : 0])
    paintPan(activeDevice, i)
}
function panReset(activeDevice, i) {
    try {
        stripDa[i].setParameterProcessValue(gMapping, panObj[i], TAG_PAN_L, 0)
        stripDa[i].setParameterProcessValue(gMapping, panObj[i], TAG_PAN_R, 1)
    } catch (e) { oops('combined_panner.panReset', e) }
}
// tell the bridge which strips' V-Pot turns come here (SysEx 3B <mask lo> <mask hi>)
function panRoute(activeDevice, repaint) {
    var mask = 0
    for (var i = 0; i < 8; i++) if (csView ? !!csWhich(i) : combinedHere(i)) mask |= 1 << i   // V-Pots the script drives
    if (mask !== panMask) {
        panMask = mask
        bridgeMsg(activeDevice, 0x3B, [mask & 0x7F, mask >> 7])
        repaint = true
    }
    if (repaint) for (var j = 0; j < 8; j++) paintPan(activeDevice, j)
}
// the bridge's poll (~3 a second): new tracks on the strips, the panner type changed,
// or the panner moved with the mouse
// the mixer channel number of each strip, top left of its colour bar (as the UF1's), and the
// channel's type (AUDIO, INST, BUS, FX, INPUT, OUTPUT) for the colour bar's text
var typeOf = []                              // strip -> { obj, type }
function isInput(i) { return !!(typeOf[i] && typeOf[i].title === chTitle[i] && typeOf[i].type === 'INPUT') }
// the strip's colour; input channels have none in Cubase: grey (SSL's "White" cell)
function sendColour(activeDevice, i) {
    var c = chRgb[i] || [0, 0, 0], on = chActive[i] ? 1 : 0
    if (isInput(i) && c[0] + c[1] + c[2] < 20) { c = [64, 64, 64]; on = 1 }
    send(activeDevice, 'col' + i, sysex(0x02, i, c.concat([on])))
}
function numberAndType(i) {
    var n = '', t = '', d = chTitle[i] ? stripAccess(i) : null
    if (d && gMapping) {
        try {
            var obj = d.getBaseObjectID(gMapping)
            if (!typeOf[i] || typeOf[i].obj !== obj || typeOf[i].title !== chTitle[i])
                typeOf[i] = { obj: obj, title: chTitle[i], type: PluginRoles.channelType(d, gMapping) }
            t = typeOf[i].type
            // Cubase's own track number (its index already counts from 1: the first track = 1;
            // the Stereo Out reads -1); input and output channels carry none, as in the MixConsole
            var idx = d.getMixerChannelIndex(gMapping, obj)
            if ((i >= MIX0 || chActive[i] !== false) && t !== 'INPUT' && t !== 'OUTPUT' && idx >= 1) n = String(idx)
        } catch (e) { oops('combined_panner.stripNumbers', e) }
    }
    return [n, t]
}
function stripNumbers(activeDevice) {
    for (var i = 0; i < 8; i++) {
        var nt = numberAndType(i)
        send(activeDevice, 'num' + i, sysex(0x3E, i, ascii(nt[0], 3)))
        send(activeDevice, 'type' + i, sysex(0x3F, i, ascii(nt[1], 7)))
        sendColour(activeDevice, i)
    }
}
function panPoll(activeDevice) {
    panPolls++
    stripNumbers(activeDevice)
    var changed = false
    for (var i = 0; i < 8; i++) if (panStale[i] || panPolls % 3 === 0) {
        if (sendMode()) readDests(activeDevice, i)
        changed = checkPanner(i) || changed
    }
    panRoute(activeDevice, changed)
    if (!changed) for (var j = 0; j < 8; j++) paintPan(activeDevice, j)
    for (var b = 0; b < 8; b++) if (panBack[b]) {
        panBack[b] = false
        if (!panActive() || combinedHere(b)) continue
        if (potText[b] !== undefined) send(activeDevice, 'low' + b, sysex(0x03, b, ascii(potText[b], 7)))
        if (potValue[b] !== undefined) send(activeDevice, 'ring' + b, sysex(0x06, b, [Math.round(potValue[b] * 127)]))
    }
    csPoll(activeDevice)
}


// ---- DAW Control, a soft-key bank of kind "channel strip" (the app's Soft keys; the
// starting SOFT 4): one control of every track's channel strip or bus compressor across the
// eight V-Pots, found as the UC1 finds it (SSL's own maps, the plug-in's parameter names,
// what you taught it). The keys above the strips pick the control, PAGE ◀ ▶ (sent by the
// bridge as SysEx 1B) step the pages, SHIFT + a key over a strip bypasses that strip's
// plug-in. A strip with no such plug-in keeps its own V-Pot (pan) and readout.
var CS_PAGES = [
    { name: 'Filters & HF', kind: 'cs', knobs: [1, 0, 2, 3] },
    { name: 'Mids', kind: 'cs', knobs: [4, 5, 6, 7, 8, 9] },
    { name: 'LF & levels', kind: 'cs', knobs: [11, 10, 12, 22] },
    { name: 'Dynamics', kind: 'cs', knobs: [28, 29, 27, 25, 26, 23, 24] },
    { name: 'Bus comp', kind: 'bc', knobs: [18, 14, 16, 17] },
    { name: 'Bus comp 2', kind: 'bc', knobs: [19, 20, 15] }
]
var csView = null                    // { page, pick } while the bank is on (DAW Control)
var csPage = 0, csPick = 0           // kept when you leave and come back
var csMap = []                       // strip -> { title, cs, bc }: each { obj, slotObj, name, knob: {k: tag}, invert }

function csEntry(d, am, ins) {
    var params = PluginRoles.params(d, am, ins.obj), c = exactMap(ins.name, params), e
    if (c) e = { kind: c.kind, knob: c.knob, invert: c.invert }
    else {
        var r = PluginRoles.classify(ins.name, params), knob = {}
        if (r.knob) for (var k in r.knob) knob[k] = r.knob[k].tag
        e = { kind: r.kind, knob: knob, invert: r.invert || {} }
    }
    var L = PluginRoles.learnedFor(ins.cid, 'uc1'), any = false
    for (var lk in L) {
        if (lk === 'kind' || lk.charAt(0) === 'b') continue
        e.knob[lk] = L[lk].tag; delete e.invert[lk]; any = true
        if (!L.kind && isBcKnob(parseInt(lk, 10))) e.kind = 'bc'
        else if (!L.kind && e.kind !== 'bc') e.kind = 'cs'
    }
    if (L.kind) e.kind = L.kind.title                  // set in the app: cs, bc or none
    e.obj = ins.obj; e.slotObj = ins.slotObj; e.name = ins.name
    return e
}
function csFind(i) {
    var out = { title: chTitle[i], cs: null, bc: null }, d = chTitle[i] ? stripAccess(i) : null, am = gMapping
    if (!d || !am) return out
    var list = []
    try { list = PluginRoles.inserts(d, am) } catch (e) { return out }
    for (var n = 0; n < list.length; n++) {
        var e = null
        try { e = csEntry(d, am, list[n]) } catch (e2) { continue }
        if ((e.kind === 'cs' || e.kind === 'bc') && !out[e.kind]) out[e.kind] = e
    }
    return out
}
function csRefresh(all) {
    for (var i = 0; i < 8; i++)
        if (all || !csMap[i] || csMap[i].title !== chTitle[i]) csMap[i] = csFind(i)
}
function csKnob() { var p = CS_PAGES[csPage]; return p.knobs[csPick] }
// strip i's plug-in and the tag of the control picked, or null
function csWhich(i) {
    var m = csMap[i], p = CS_PAGES[csPage]
    var e = m && m.title === chTitle[i] ? m[p.kind] : null, k = csKnob()
    return e && e.knob[k] !== undefined ? { e: e, tag: e.knob[k], invert: !!e.invert[k] } : null
}

function csOpen(activeDevice) {
    if (!gMapping) return
    if (fxView) closeFx(activeDevice)
    csView = { on: true }
    csRefresh(true)
    csPaint(activeDevice)
}
function csClose(activeDevice) {
    if (!csView) return
    csView = null
    for (var i = 0; i < 8; i++) {                          // the mixer's readouts back
        midiOutput.sendMidi(activeDevice, cache['low' + i] || sysex(0x03, i, []))
        if (cache['ring' + i]) midiOutput.sendMidi(activeDevice, cache['ring' + i])
        midiOutput.sendMidi(activeDevice, sysex(0x24, i, []))
        paintTopSoft(activeDevice, i)
    }
    panRoute(activeDevice, true)
}
function csPaintKey(activeDevice, i) {
    var p = CS_PAGES[csPage], k = p.knobs[i]
    midiOutput.sendMidi(activeDevice, sysex(0x24, i, ascii(k === undefined ? '' : KNOB_LABELS[k], 12)))
    midiOutput.sendMidi(activeDevice, sysex(0x07, 0x18 + i, k === undefined ? [0] : i === csPick ? [2].concat(WHITE) : [1].concat(WHITE)))
}
function csPaintStrip(activeDevice, i) {
    var x = csWhich(i)
    if (!x) {                                               // no such plug-in: the strip's own
        midiOutput.sendMidi(activeDevice, cache['low' + i] || sysex(0x03, i, []))
        if (cache['ring' + i]) midiOutput.sendMidi(activeDevice, cache['ring' + i])
        return
    }
    var d = stripDa[i], am = gMapping, v = 0
    var val = String(PluginRoles.shown(d, am, x.e.obj, x.tag) || '').substring(0, 8)
    midiOutput.sendMidi(activeDevice, sysex(0x03, i, ascii(lineOf(KNOB_LABELS[csKnob()], val), 19)))
    try { v = d.getParameterProcessValue(am, x.e.obj, x.tag) } catch (e) { oops('channel_strip_view.csPaintStrip', e) }
    midiOutput.sendMidi(activeDevice, sysex(0x06, i, [Math.round((x.invert ? 1 - v : v) * 127)]))
}
function csPaint(activeDevice) {
    if (!csView) return
    for (var i = 0; i < 8; i++) { csPaintKey(activeDevice, i); csPaintStrip(activeDevice, i) }
    panRoute(activeDevice, false)
}
function csTurn(activeDevice, i, d) {
    var x = csWhich(i)
    if (!x) return
    lastOwnWrite = new Date().getTime()
    if (x.invert) d = -d
    try { PluginRoles.nudge(stripDa[i], gMapping, x.e.obj, x.tag, 0.01 * d, true) } catch (e) { oops('channel_strip_view.csTurn', e) }
    csPaintStrip(activeDevice, i)
}
// a key above the strips: the control; SHIFT: strip i's plug-in on / off
function csKeyPress(activeDevice, i) {
    if (shiftHeld) {
        var e = csMap[i] && csMap[i][CS_PAGES[csPage].kind], d = stripDa[i]
        if (!e || !d) return
        try {
            var b = d.getParameterProcessValue(gMapping, e.slotObj, PluginRoles.TAG_SLOT_BYPASS)
            d.setParameterProcessValue(gMapping, e.slotObj, PluginRoles.TAG_SLOT_BYPASS, b > 0.5 ? 0 : 1)
        } catch (e2) { oops('channel_strip_view.csKeyPress', e2) }
        return
    }
    if (CS_PAGES[csPage].knobs[i] === undefined) return
    csPick = i
    csPaint(activeDevice)
}
function csStepPage(activeDevice, d) {
    csPage = (csPage + d + CS_PAGES.length) % CS_PAGES.length
    csPick = 0
    csPaint(activeDevice)
}
// the bridge's poll: tracks moved onto the strips, or the values moved with the mouse
function csPoll(activeDevice) {
    if (!csView) return
    var moved = false
    for (var i = 0; i < 8; i++) if (!csMap[i] || csMap[i].title !== chTitle[i]) moved = true
    if (moved || panPolls % 9 === 0) { csRefresh(moved ? false : true); panRoute(activeDevice, false) }
    for (var j = 0; j < 8; j++) csPaintStrip(activeDevice, j)
}
// ---- effects on the V-Pots

// learned controls are numbered by V-Pot, plus 8 per synth page (page 2 = 8-15)
function mergeLearned(c, autoPots, off) {
    var out = autoPots.slice(), L = PluginRoles.learnedFor(c, 'uf8')
    off = off || 0
    for (var k in L) {
        var i = parseInt(k, 10) - off
        if (i >= 0 && i < 8) out[i] = { param: { tag: L[k].tag, title: L[k].title },
                                        label: PluginRoles.label(L[k].title, { synth: off > 0 || !!synthView }) }
    }
    return out
}

// ---- the selected plug-in's UC1 map on the V-Pots, in pages that follow the UC1's sections
// (the channel strip bank's pages: CS_PAGES). Opening an EQ, channel strip or compressor's
// window, or SHIFT + PLUGIN, shows it; the keys above the strips pick the page.
function uc1Pages(ins) {
    var e = null
    try { e = csEntry(da, gMapping, ins) } catch (x) { return null }
    if (e.kind !== 'cs' && e.kind !== 'bc') return null
    var pages = []
    for (var p = 0; p < CS_PAGES.length; p++) {
        if (CS_PAGES[p].kind !== e.kind) continue
        var pots = [], any = false
        for (var i = 0; i < 8; i++) {
            var k = CS_PAGES[p].knobs[i], tag = k === undefined ? undefined : e.knob[k]
            if (tag === undefined) { pots.push(null); continue }
            any = true
            pots.push({ param: { tag: tag, title: KNOB_LABELS[k] }, label: KNOB_LABELS[k], invert: !!e.invert[k] })
        }
        if (any) pages.push({ name: CS_PAGES[p].name, pots: pots })
    }
    return pages.length ? pages : null
}
function openPaged(activeDevice, ins, pages) {
    openFx(activeDevice, ins, pages[0].pots, 0, { pages: pages, page: 0 })
    for (var i = 0; i < 8; i++) paintTopSoft(activeDevice, i)
}
function fxPaged() { return !!(fxView && fxView.pages && !layer2) }
function fxGoPage(activeDevice, n) {
    if (!fxPaged() || n >= fxView.pages.length) return
    fxView.page = n
    fxView.off = n * 8
    fxView.autoPots = fxView.pages[n].pots
    fxView.pots = mergeLearned(fxView.cid, fxView.autoPots, fxView.off)
    paintFx(activeDevice)
    for (var i = 0; i < 8; i++) paintTopSoft(activeDevice, i)
}
function fxPageKey(activeDevice, i) {
    var p = fxView.pages[i]
    midiOutput.sendMidi(activeDevice, sysex(0x24, i, ascii(p ? p.name : '', 12)))
    midiOutput.sendMidi(activeDevice, sysex(0x07, 0x18 + i, !p ? [0] : i === fxView.page ? [2].concat(WHITE) : [1].concat(WHITE)))
}

var fxSentPages = 0                      // the pages told to the bridge (30)
function openFx(activeDevice, ins, pots, off, extra) {
    var was = !!fxView
    if (csView) csClose(activeDevice)                   // a plug-in's own controls win
    var c = ins.cid || PluginRoles.cid(da, gMapping, ins.obj)
    off = off || 0
    fxView = { obj: ins.obj, name: ins.name, cid: c, off: off, autoPots: pots, pots: mergeLearned(c, pots, off) }
    if (extra) for (var k in extra) fxView[k] = extra[k]     // LAYER 2: synth, faders, keys, qcFaders
    var np = fxView.pages && !layer2 ? fxView.pages.length : 0
    if (!was || np !== fxSentPages) bridgeMsg(activeDevice, 0x30, [1, np])   // bridge: V-Pot turns come as SysEx
    fxSentPages = np
    paintFx(activeDevice)
    panRoute(activeDevice, false)
    lightModeKeys(activeDevice, vpotMode)
    updateColours(activeDevice)
}

function closeFx(activeDevice) {
    if (!fxView) return
    var paged = fxPaged()
    fxView = null
    fxSentPages = 0
    if (paged) for (var k = 0; k < 8; k++) {               // the keys above the strips: their own again
        midiOutput.sendMidi(activeDevice, sysex(0x24, k, []))
        paintTopSoft(activeDevice, k)
    }
    bridgeMsg(activeDevice, 0x30, [0])
    for (var i = 0; i < 8; i++) {                          // mixer text and rings back
        midiOutput.sendMidi(activeDevice, cache['name' + i] || sysex(0x01, i, []))
        midiOutput.sendMidi(activeDevice, cache['low' + i] || sysex(0x03, i, []))
        if (cache['ring' + i]) midiOutput.sendMidi(activeDevice, cache['ring' + i])
    }
    lightModeKeys(activeDevice, vpotMode)
    updateColours(activeDevice)
    panRoute(activeDevice, true)
}

function paintFxPot(activeDevice, i) {
    var p = fxView.pots[i]
    if (fxView.synth) { paintSynthStrip(activeDevice, i); return }
    if (!p) {
        midiOutput.sendMidi(activeDevice, sysex(0x01, i, []))
        midiOutput.sendMidi(activeDevice, sysex(0x03, i, []))
        midiOutput.sendMidi(activeDevice, sysex(0x06, i, [0]))
        return
    }
    midiOutput.sendMidi(activeDevice, sysex(0x01, i, ascii(p.label, 24)))
    midiOutput.sendMidi(activeDevice, sysex(0x03, i, ascii(PluginRoles.shown(da, gMapping, fxView.obj, p.param.tag), 7)))
    var v = getParam(fxView.obj, p.param.tag)
    midiOutput.sendMidi(activeDevice, sysex(0x06, i, [Math.round((p.invert ? 1 - v : v) * 127)]))
}

// LAYER 2, like SSL's Plug-in Mixer: the fader's parameter as the strip's name and its value
// in the fader readout; the V-Pot's label and value on the value line, with its readout bar
function paintSynthStrip(activeDevice, i) {
    var p = fxView.pots[i], f = fxView.faders ? fxView.faders[i] : null
    var name = fxView.qcFaders ? (qcNames[i] || ('QC ' + (i + 1))) : (f ? f.label : '')
    midiOutput.sendMidi(activeDevice, sysex(0x01, i, ascii(name, 24)))
    if (p) {
        var val = String(PluginRoles.shown(da, gMapping, fxView.obj, p.param.tag) || '').substring(0, 8)
        var lab = String(p.label || '').substring(0, 18 - val.length)
        while (lab.length + val.length < 19) lab += ' '
        midiOutput.sendMidi(activeDevice, sysex(0x03, i, ascii(lab + val, 19)))
        var v = getParam(fxView.obj, p.param.tag)
        midiOutput.sendMidi(activeDevice, sysex(0x06, i, [Math.round((p.invert ? 1 - v : v) * 127)]))
    } else {
        midiOutput.sendMidi(activeDevice, sysex(0x03, i, []))
        midiOutput.sendMidi(activeDevice, sysex(0x06, i, [0]))
    }
    paintFxFader(activeDevice, i)
}

function paintFx(activeDevice) {
    if (!fxView || !gMapping) return
    for (var i = 0; i < 8; i++) paintFxPot(activeDevice, i)
}

// a push: the control's default, or a switch over. On the plug-in shown, or on each track's own (channel strip bank)
function potDefault(activeDevice, i) {
    lastOwnWrite = new Date().getTime()
    if (fxView) {
        if (i < 8 && gMapping && !learnOn && fxView.pots[i] && PluginRoles.toDefault(da, gMapping, fxView.obj, fxView.pots[i].param)) paintFxPot(activeDevice, i)
        return
    }
    var x = csWhich(i)
    if (x && gMapping && PluginRoles.toDefault(stripDa[i], gMapping, x.e.obj, { tag: x.tag })) csPaintStrip(activeDevice, i)
}

function fxTurn(activeDevice, i, d) {
    if (!fxView || i >= 8 || !gMapping) return
    if (learnOn && learnTurn(activeDevice, i)) return
    if (!fxView.pots[i]) return
    lastOwnWrite = new Date().getTime()
    if (fxView.pots[i].invert) d = -d                  // 1176-style attack / release
    PluginRoles.nudgeParam(da, gMapping, fxView.obj, fxView.pots[i].param, 0.01 * d, true)
    paintFxPot(activeDevice, i)
}

// ---- automation OFF: Read and Write off for the selected track

onKey[KEY_AUTO_OFF] = function (activeDevice) {
    if (!ensureDirectAccess() || !gMapping) return
    var base = da.getBaseObjectID(gMapping), n = da.getNumberOfParameters(gMapping, base)
    for (var i = 0; i < n; i++) {
        var tag = da.getParameterTagByIndex(gMapping, base, i)
        if (/^(read|write) automation$/i.test(String(da.getParameterTitle(gMapping, base, tag, 64))))
            setParam(base, tag, 0)
    }
}

// ---- keep lamps and the effects view in step with Cubase

function wireDirectAccess() {
    var lastRefresh = 0
    da.mOnParameterChange = function (activeDevice, am, objID, tag) {
        gMapping = am
        learnTouched(objID, tag)
        if (pendingSynth) synthRefresh(activeDevice)
        if (tag === PluginRoles.TAG_SLOT_EDIT) { if (getParam(objID, tag) > 0.5) windowOpened(activeDevice, objID); else windowClosed(activeDevice, objID) }
        if (fxView && objID === fxView.obj) {
            for (var i = 0; i < 8; i++) {
                if (fxView.pots[i] && fxView.pots[i].param.tag === tag) paintFxPot(activeDevice, i)
                if (fxView.synth && fxView.faders && fxView.faders[i] && fxView.faders[i].param.tag === tag) paintFxFader(activeDevice, i)
                if (fxView.synth && fxView.keys && fxView.keys[i] && fxView.keys[i].param.tag === tag) paintSynthKey(activeDevice, i)
            }
        } else if (pluginMode && (tag === PluginRoles.TAG_SLOT_BYPASS || tag === PluginRoles.TAG_SLOT_TYPE)) {
            paintSlots(activeDevice)
        }
        if (openSlot && objID === openSlot.slotObj && tag === PluginRoles.TAG_SLOT_EDIT &&
            getParam(objID, tag) < 0.5) {                  // window closed with the mouse
            if (fxView && fxView.obj === openSlot.obj) closeFx(activeDevice)
            openSlot = null
            updateColours(activeDevice)
        }
    }
    da.mOnObjectChange = function (activeDevice, am, objID) {
        gMapping = am
        if (pendingSynth) synthRefresh(activeDevice)
        var t = new Date().getTime()
        if (t - lastRefresh < 300) return
        lastRefresh = t
        if (pluginMode) paintSlots(activeDevice)
    }
    da.mOnObjectWillBeRemoved = function (activeDevice, am, objID) {
        if (fxView && fxView.obj === objID) closeFx(activeDevice)
        for (var ck in synthCache) if (parseInt(ck, 10) === objID) delete synthCache[ck]
        for (var fk in fitCache) if (parseInt(fk, 10) === objID) delete fitCache[fk]
        if (synthView && synthView.inst.obj === objID) synthView = null
        if (seenIns && (seenIns.obj === objID || seenIns.slotObj === objID)) seenIns = null
        if (openSlot && (openSlot.obj === objID || openSlot.slotObj === objID)) openSlot = null
    }
}

// ------------------------------------------------------------ learn mode (QUICK 1)
// Learned maps belong to the plug-in (its VST3 class ID) and are kept by the
// bridge in maps.json, so they apply in every project. The UC1 learns at the
// same time: the bridge passes learn mode on.

var KEY_LEARN = 0x43
var learnOn = false
var pending = null                   // { obj, tag, title, t }: the control touched last
var lastOwnWrite = 0
var RED = [127, 0, 0]

function lightLearn(activeDevice) {
    send(activeDevice, 'g' + KEY_LEARN, sysex(0x07, KEY_LEARN, [learnOn ? 2 : 1].concat(learnOn ? RED : WHITE)))
}
function bridgeText(activeDevice, cmd, fields) {
    midiOutput.sendMidi(activeDevice, sysex(cmd, 0, PluginRoles.learnText(fields)))
}
onKey[KEY_LEARN] = function (activeDevice) {
    if (shiftHeld) {                                     // SHIFT + QUICK 1: forget this plug-in's map
        var obj = fxView ? fxView.obj : (openSlot ? openSlot.obj : -1)
        var c = fxView ? fxView.cid : (obj >= 0 ? PluginRoles.cid(da, gMapping, obj) : '')
        if (c) bridgeText(activeDevice, 0x42, [c])
        return
    }
    learnOn = !learnOn
    pending = null
    lightLearn(activeDevice)
    midiOutput.sendMidi(activeDevice, sysex(0x45, 0, [learnOn ? 1 : 0]))
}

// a control on the effect / instrument shown on the V-Pots was touched
function learnTouched(objID, tag) {
    if (!learnOn || !fxView || objID !== fxView.obj) return
    if (new Date().getTime() - lastOwnWrite < 400) return      // our own V-Pot turn
    var title = ''
    try { title = String(da.getParameterTitle(gMapping, objID, tag, 64)) } catch (e) { oops('learn_mode.learnTouched', e) }
    pending = { obj: objID, tag: tag, title: title, t: new Date().getTime() }
}

// V-Pot i turned in learn mode: put the touched control on it, or (SHIFT)
// give it back to the automatic mapping
function learnTurn(activeDevice, i) {
    var now = new Date().getTime()
    if (pending && pending.obj === fxView.obj && now - pending.t < 30000) {
        bridgeText(activeDevice, 0x40, [fxView.cid, fxView.name, 'uf8', String(i + fxView.off), String(pending.tag), pending.title])
        fxView.pots[i] = { param: { tag: pending.tag, title: pending.title }, label: PluginRoles.label(pending.title, { synth: !!synthView }) }
        pending = null
        paintFxPot(activeDevice, i)
        return true
    }
    if (shiftHeld) {
        bridgeText(activeDevice, 0x40, [fxView.cid, fxView.name, 'uf8', String(i + fxView.off), '-1', ''])
        return true
    }
    return false
}

// ------------------------------------------------------------ screen colours
// Mixer view: each screen in its own track's colour. With a plug-in open, or a
// synth / Quick Control view on the V-Pots: every screen in the selected
// track's colour (the bridge does the same on LAYER 3).

var uniformSent = -1
function updateColours(activeDevice) {
    synthFlipApply(activeDevice)
    // every screen in the selected track's colour only while the V-Pots show one track's
    // plug-in / synth / Quick Controls; an open plug-in window alone (a channel strip the
    // UC1 has, followed from track to track) leaves each strip its own track colour
    var u = (fxView || qcView || layer2) ? 1 : 0
    if (u === uniformSent) return
    uniformSent = u
    midiOutput.sendMidi(activeDevice, sysex(0x35, 0, [u]))
}
host.mTrackSelection.mMixerChannel.mOnColorChange = function (activeDevice, am, r, g, b, a, isActive) {
    send(activeDevice, 'selcol', sysex(0x36, 0, [Math.round(r * 127), Math.round(g * 127), Math.round(b * 127)]))
}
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
// ---- channels shown or hidden in the MixConsole: Cubase moves the banks at once, but says nothing (no title, color or
// value) until something else happens, a track selected or a value changed. What is read by direct access is right
// already, so names and faders were one channel's and the inserts another's. So at every poll the channel that is really
// in each place is compared with the one Cubase last named there. Where they differ
//   - the Mixer page takes the real one: its name, color and values read, and written, by direct access (mixStale)
//   - Cubase is given that "something else": a value of the selected track written as it is (seen on the Steinberg forum)
var REAL = { write: 4013, read: 4014, select: 4000, volume: 1025, mute: 1027, solo: 1028 }       // the channel's own parameters
var mixStale = []                                // the page's channels Cubase hasn't caught up with
var nudgeFor = '', nudges = 0

function realTitle(i) {                          // the channel in that place: '' none, null: can't be told
    var d = stripAccess(i), id
    if (!d || !gMapping) return null
    try { id = d.getBaseObjectID(gMapping) } catch (e) { return null }
    if (typeof id !== 'number' || id <= 0) return ''
    try { return String(d.getObjectTitle(gMapping, id) || '') || null } catch (e) { return null }
}
function realValue(i, tag) { try { return stripDa[i].getParameterProcessValue(gMapping, stripDa[i].getBaseObjectID(gMapping), tag) } catch (e) { return 0 } }
function setReal(i, tag, v) { try { stripDa[i].setParameterProcessValue(gMapping, stripDa[i].getBaseObjectID(gMapping), tag, v) } catch (e) { oops('visibility.set', e) } }
function realTag(f) {                            // a field of the Mixer page -> the channel's parameter
    return f === 0 ? REAL.volume : f === MIX_SWITCH ? REAL.mute : f === MIX_SWITCH + 1 ? REAL.solo : f === MIX_SWITCH + 2 ? REAL.select :
           f === MIX_AUTO ? REAL.read : f === MIX_AUTO + 1 ? REAL.write : 0
}
function realColour(i) {
    try {
        var c = stripDa[i].getObjectColor(gMapping, stripDa[i].getBaseObjectID(gMapping)), top = Math.max(c[0], c[1], c[2]) > 1 ? 255 : 1
        if (typeof c[0] === 'number') chRgb[i] = [Math.round(c[0] / top * 127), Math.round(c[1] / top * 127), Math.round(c[2] / top * 127)]
    } catch (e) { return }                       // an older Cubase: with its next word
}
function mixReal(activeDevice, i) {
    var fields = [0, MIX_SWITCH, MIX_SWITCH + 1, MIX_SWITCH + 2, MIX_AUTO, MIX_AUTO + 1]
    for (var f = 0; f < fields.length; f++) {
        var tag = realTag(fields[f]), t = ''
        if (!f) try { t = String(stripDa[i].getParameterDisplayValue(gMapping, stripDa[i].getBaseObjectID(gMapping), tag)) } catch (e) { t = '' }
        var v = realValue(i, tag)
        if (tag === REAL.select) mixSel[i] = v > 0.5
        mixValue(activeDevice, i, fields[f], { v: v, t: t })
    }
}
function checkChannels(activeDevice, pageToo) {  // true: something has moved that Cubase hasn't said
    var late = false, now = []
    for (var i = 0; i < (pageToo ? MIX_END : 8); i++) {
        var real = realTitle(i), said = i < 8 ? chTitle[i] || '' : chActive[i] === false ? '' : mixTitle[i] || ''
        now.push(real)
        if (real === null || real === said) { if (i >= MIX0) mixStale[i] = false; continue }
        late = true
        if (i < MIX0) continue
        mixStale[i] = true
        if (chTitle[i] !== real) {
            if (real) realColour(i)
            mixNow(activeDevice, i, real)
        }
        if (real) mixReal(activeDevice, i)
    }
    if (late) nudge(activeDevice, now.join('\n'))
    return late
}
function nudge(activeDevice, what) {
    if (what !== nudgeFor) { nudgeFor = what; nudges = 0 }
    if (++nudges > 4) return                     // it won't: the page goes on by direct access
    if (nudges === 4) {                          // a last try: the UF8's bank one on and back
        pressCommand(activeDevice, shiftRightVar); pressCommand(activeDevice, shiftLeftVar)
        return
    }
    lastOwnWrite = new Date().getTime()
    try {
        var d = ensureDirectAccess(), id = d ? d.getBaseObjectID(gMapping) : 0
        if (!(id > 0)) { d = stripAccess(0); id = d.getBaseObjectID(gMapping) }
        d.setParameterProcessValue(gMapping, id, REAL.write, d.getParameterProcessValue(gMapping, id, REAL.write))
    } catch (e) { oops('visibility.nudge', e) }
}
// Sometimes the banks don't move either (after an undo or Show All in the MixConsole, seen on a screen recording): then
// nothing here differs and nothing is nudged. So a command that shows or hides channels asks Cubase itself which it shows
// (null: this Cubase can't say), and wakes the banks until they follow.
var consoleDa
function shownChannels() {
    if (!gMapping) return null
    if (consoleDa === undefined) {
        try { consoleDa = host.makeDirectAccess(host.mMixConsole) } catch (e) { consoleDa = null }
        try { if (consoleDa && consoleDa.activate) consoleDa.activate(gMapping) } catch (e) { oops('visibility.console', e) }
    }
    if (!consoleDa) return null
    var out = []
    try {
        var base = consoleDa.getBaseObjectID(gMapping), n = consoleDa.getNumberOfChildObjects(gMapping, base)
        for (var k = 0; k < n; k++) {
            var id = consoleDa.getChildObjectID(gMapping, base, k)
            if (consoleDa.isMixerChannelVisible(gMapping, id)) out.push(id)
        }
    } catch (e) { return null }
    return n > 0 ? out.join(' ') : null
}
function rewrite(d, tag) {
    var id = d ? d.getBaseObjectID(gMapping) : 0
    if (id > 0) d.setParameterProcessValue(gMapping, id, tag, d.getParameterProcessValue(gMapping, id, tag))
}
function wake(activeDevice, n) {                 // one way after the other, each leaving things as they are
    lastOwnWrite = new Date().getTime()
    try {
        if (n % 4 === 3) { pressCommand(activeDevice, shiftRightVar); pressCommand(activeDevice, shiftLeftVar) }
        else rewrite(n % 4 === 1 ? stripAccess(0) : ensureDirectAccess(), n % 4 === 2 ? REAL.select : REAL.write)
    } catch (e) { return }                       // a channel without that one: the next way
}
// ------------------------------------------------------------ Cubase's own channel strip, for the Mixer page
// The pre-filter (gain, polarity, low and high cut) and the four-band channel EQ of each strip's
// track, shown in the app's Mixer as slot 0, "Cubase Channel", ahead of the inserts. Its knobs use
// the page's numbers (as the UC1's Cubase-channel mode does): 12 gain, 1 low cut, 0 high cut,
// HF = band 4 (2 gain, 3 freq, 32 Q), HMF = band 3 (4, 5, 6), LMF = band 2 (7, 8, 9),
// LF = band 1 (11 gain, 10 freq, 33 Q). Switches: 40 polarity, 41-44 bands 1-4 on, 45 low cut on,
// 46 high cut on, 10 IN: the whole channel (cubeOn below).
var CUBE_KNOBS = [[12, 'pf', 'mGain'], [1, 'pf', 'mLowCutFreq'], [0, 'pf', 'mHighCutFreq'],
                  [2, 4, 'mGain'], [3, 4, 'mFreq'], [32, 4, 'mQ'],
                  [4, 3, 'mGain'], [5, 3, 'mFreq'], [6, 3, 'mQ'],
                  [7, 2, 'mGain'], [8, 2, 'mFreq'], [9, 2, 'mQ'],
                  [11, 1, 'mGain'], [10, 1, 'mFreq'], [33, 1, 'mQ']]
var CUBE_KEYS = [[40, 'pf', 'mPhaseSwitch'], [41, 1, 'mOn'], [42, 2, 'mOn'], [43, 3, 'mOn'], [44, 4, 'mOn'],
                 [45, 'pf', 'mLowCutOn'], [46, 'pf', 'mHighCutOn'], [10, 'eq', 'mBypass']]
var CUBE_TYPES = [[1, 'mFilterType'], [4, 'mFilterType']]        // band 1 / 4: cut, shelf or bell
var cube = []                                    // strip -> { knob: {id: {v, t, var}}, key: {...}, type: {...}, any }

function cubeHost(ch, where, field) {
    try {
        var o = where === 'pf' ? ch.mPreFilter : where === 'eq' ? ch.mChannelEQ : ch.mChannelEQ['mBand' + where]
        return o ? o[field] : null
    } catch (e) { return null }
}
function cubeWire(i) {
    var ch = strips[i].ch, c = { knob: {}, key: {}, type: {}, any: false }
    function wire(list, into, name) {
        for (var n = 0; n < list.length; n++) (function (spec) {
            var hv = cubeHost(ch, spec[1], spec[2])
            if (!hv) return
            var v = surface.makeCustomValueVariable('cube' + name + spec[0] + '_' + i), st = { v: 0, t: '', u: '', variable: v }
            try { page.makeValueBinding(v, hv) } catch (e) { return }
            v.mOnProcessValueChange = function (activeDevice, x) { st.v = x; cubeChanged(activeDevice, i) }
            v.mOnDisplayValueChange = function (activeDevice, x, units) { st.t = String(x); st.u = units ? String(units) : ''; cubeChanged(activeDevice, i) }
            into[spec[0]] = st
            c.any = true
        })(list[n])
    }
    wire(CUBE_KNOBS, c.knob, 'k')
    wire(CUBE_KEYS, c.key, 'b')
    wire(CUBE_TYPES, c.type, 't')
    cube[i] = c
}
for (var cj = MIX0; cj < MIX_END; cj++) cubeWire(cj)      // the Mixer page's channels

function cubeShown(i) { var x = mixShown[i]; return !!(x && x.cubase) }
function cubeChanged(activeDevice, i) {
    if (!mixOn || !cubeShown(i)) return
    var now = new Date().getTime()
    if (now - (mixLastCtl[i] || 0) < 33) return
    mixLastCtl[i] = now
    mixControls(activeDevice, i)
}
function cubeHas(i) { return !!(cube[i] && cube[i].any && chTitle[i]) }

// IN: Cubase keeps a bypass for the pre-filter, the strip and its EQ, each its own object under the channel. IN is lit
// while none of them is on and something in the channel works: an EQ band, a cut, the pre gain, polarity or a strip
// module. A track not touched yet has all of those off, so its IN is dark
var CUBE_TAG = { pre: 4207, strip: 4096, eq: 4204, slotOn: 4098 }
var cubeObjs = []                                // strip -> { base, pre, strip, slot, eq, mods }
function cubeObjects(i) {
    var d = chTitle[i] ? stripAccess(i) : null, am = gMapping
    if (!d || !am) return null
    try {
        var base = d.getBaseObjectID(am), c = cubeObjs[i]
        if (c && c.base === base) return c
        c = { base: base, pre: -1, strip: -1, slot: -1, eq: -1, mods: [] }
        for (var k = 0, n = d.getNumberOfChildObjects(am, base); k < n; k++) {
            var id = d.getChildObjectID(am, base, k), t = String(d.getObjectTitle(am, id) || '')
            if (/^input filter$/i.test(t)) c.pre = id
            if (!/^strip$/i.test(t)) continue
            c.strip = id
            for (var s = 0, m = d.getNumberOfChildObjects(am, id); s < m; s++) {
                var slot = d.getChildObjectID(am, id, s), kids = d.getNumberOfChildObjects(am, slot), kid = kids ? d.getChildObjectID(am, slot, 0) : -1
                if (kid >= 0 && /^eq$/i.test(String(d.getObjectTitle(am, kid) || ''))) { c.slot = slot; c.eq = kid } else c.mods.push(slot)
            }
        }
        cubeObjs[i] = c
        return c
    } catch (e) { oops('cubase_channel.cubeObjects', e); return null }
}
function cubeRead(i, obj, tag) { if (obj < 0) return false; try { return stripDa[i].getParameterProcessValue(gMapping, obj, tag) > 0.5 } catch (e) { return false } }
function cubeOff(i) {                            // is any of its bypasses on?
    var o = cubeObjects(i), b = cube[i] && cube[i].key[10]
    if (b && b.v > 0.5) return true
    return !!o && (cubeRead(i, o.pre, CUBE_TAG.pre) || cubeRead(i, o.strip, CUBE_TAG.strip) || cubeRead(i, o.eq, CUBE_TAG.eq) || cubeRead(i, o.slot, PluginRoles.TAG_SLOT_BYPASS))
}
function cubeWorks(i) {                          // does anything in it do something?
    var c = cube[i], o = cubeObjects(i)
    if (!c) return false
    for (var k = 40; k <= 46; k++) if (c.key[k] && c.key[k].v > 0.5) return true
    if (c.knob[12] && c.knob[12].t && Math.abs(c.knob[12].v - 0.5) > 0.002) return true
    if (o) for (var m = 0; m < o.mods.length; m++) if (cubeRead(i, o.mods[m], CUBE_TAG.slotOn)) return true
    return false
}
function cubeOn(i) { return cubeWorks(i) && !cubeOff(i) }
function cubeText(st) { return st.t + (st.u && st.t.indexOf(st.u) < 0 ? ' ' + st.u : '') }

// the controls message's items and the EQ curve, as mixControls sends for a plug-in
function cubeItems(i) {
    var c = cube[i], items = [], names = { 12: 'Pre Gain', 1: 'Low Cut', 0: 'High Cut' }
    for (var k in c.knob) {
        var st = c.knob[k], title = names[k] || ''
        items.push(k + '~' + Math.round(st.v * 1000) + '~' + mixClean(cubeText(st)).substring(0, 10) + '~' + title)
    }
    for (var b in c.key) {
        var on = c.key[b].v > 0.5
        if (+b !== 10) items.push('b' + b + '~' + (on ? 1 : 0))
    }
    items.push('b10~' + (cubeOn(i) ? 1 : 0))
    return items
}
function cubeModel(i) {
    var c = cube[i], B = PluginRoles, out = { on: cubeOn(i), bands: [] }
    function num(st) {
        if (!st) return NaN
        var m = /([-+]?\d*\.?\d+)\s*(k)?/i.exec(cubeText(st).replace(',', '.'))
        return m ? parseFloat(m[1]) * (m[2] || /khz/i.test(st.u) ? 1000 : 1) : NaN
    }
    function on(id) { var s = c.key[id]; return !s || s.v > 0.5 }
    function add(kind, f, g, q) {
        if (!(f > 0)) return
        if (kind < 3 && !(Math.abs(g) > 0.01)) return
        out.bands.push({ kind: kind, freq: f, gain: g || 0, q: q > 0 ? q : 1, order: 2 })
    }
    if (on(45) && c.key[45]) add(3, num(c.knob[1]), 0, 0.7)            // low cut
    if (on(46) && c.key[46]) add(4, num(c.knob[0]), 0, 0.7)            // high cut
    var bands = [[1, 11, 10, 33], [2, 7, 8, 9], [3, 4, 5, 6], [4, 2, 3, 32]]
    for (var n = 0; n < bands.length; n++) {
        var bn = bands[n][0]
        if (!on(40 + bn)) continue
        var kind = 0, t = c.type[bn] ? String(c.type[bn].t).toLowerCase() : ''
        if (/shelf/.test(t)) kind = bn === 1 ? 1 : 2
        else if (/cut/.test(t)) kind = bn === 1 ? 3 : 4
        add(kind, num(c.knob[bands[n][2]]), num(c.knob[bands[n][1]]), num(c.knob[bands[n][3]]))
    }
    return out
}

// the page turned a knob (steps) or clicked a switch
function cubeTurn(activeDevice, i, a, b) {
    var c = cube[i]
    if (!c) return
    if (a >= 64) {
        var s = c.key[a - 64]
        if (s) s.variable.setProcessValue(activeDevice, s.v > 0.5 ? 0 : 1)
    } else if (c.knob[a]) {
        var st = c.knob[a]
        st.variable.setProcessValue(activeDevice, Math.max(0, Math.min(1, st.v + (b - 64) * 0.005)))
    }
}
function cubeBypass(activeDevice, i) {           // IN pressed
    var c = cube[i], o = cubeObjects(i), off = cubeOn(i) ? 1 : 0
    if (!c) return
    function put(obj, tag) { if (obj >= 0) try { stripDa[i].setParameterProcessValue(gMapping, obj, tag, off) } catch (e) { oops('cubase_channel.cubeBypass', e) } }
    if (o) {
        put(o.pre, CUBE_TAG.pre); put(o.strip, CUBE_TAG.strip); put(o.slot, PluginRoles.TAG_SLOT_BYPASS)
        if (!off) put(o.eq, CUBE_TAG.eq)
    }
    if (c.key[10]) c.key[10].variable.setProcessValue(activeDevice, off)
    if (!off && !cubeWorks(i))                             // switched on with nothing in it at work: the EQ's bands
        for (var n = 41; n <= 44; n++) if (c.key[n]) { c.key[n].variable.setProcessValue(activeDevice, 1); c.key[n].v = 1 }
}
// ---- the app's Mixer view (bridge services/mixer.py)
// The page's channels are its own (182_mixer_channels.js: strips MIX0 on). While it is open (0x1C 1) their volume, pan
// and switches go to the bridge as they change (0x50). What has to be read goes round with the bridge's poll, the
// channels in the page's view first and for at most MIX_BUDGET ms a poll, so Cubase and the UF8 never wait for it: per
// strip its sends' and cues' levels and switches (0x50 too), its inserts
// (0x51: slot~kind~on~mapped~name~class ID; slot 0, Cubase Channel, says 2 for mapped when it comes before the inserts) and the controls of the insert the app shows there (0x52): the UC1's knob numbers,
// found as the channel-strip bank finds them (csEntry: SSL's own maps, the parameter names,
// what you taught), plus the switches SSL's maps name and the EQ for the graph (0x54), and
// whether PLUGIN mode is on. A strip has two plug-ins at work, as the UC1 has: a channel strip, EQ or anything else (0x52), and a
// bus compressor, or any other compressor (0x62), each picked for itself (0x55: off is the UF8's send mode, when the app can bring up the sends).
// From the app: 0x1D pick / bypass a slot, 0x1E turn a control, 0x1F set volume, pan, a send's level or its switches.
var MIX_SENDS = 8
var MIX_SWITCH = 2 + MIX_SENDS                   // fields 10-12: mute (CUT), solo, select, set from the app
var MIX_SEND_ON = MIX_SWITCH + 3                 // fields 13-20: sends 1-8 on; 21-28: pre-fader
var MIX_AUTO = MIX_SEND_ON + 2 * MIX_SENDS       // field 29: automation read, 30: write
var MIX_CUES = 4, MIX_CUE = MIX_AUTO + 2         // fields 31-34: cue sends 1-4, 35-38: on, 39-42: pre-fader
var MIX_BUDGET = 25                              // ms
var mixView = [0, 8], mixAt = 0, mixFar = 0      // the channels in the page's view: from, how many; where the rounds are
var mixTimes = null                              // how long a round takes, said once in the log
var mixPick = []                                 // slot the app shows per strip; -1 (or a slot with nothing in it): the first mapped
var mixBcPick = []                               // the same for its bus compressor's section; -1: the first compressor
var mixWant = []                                 // a slot just picked: whose section it belongs in shows once it is read
var mixComps = []                                // strip -> which slots hold a compressor, as last read
var mixBc = []                                   // strip -> the compressor there: { slot, name, obj, e }
var mixCube = {}, mixCubeAll = false             // track -> is its Cubase Channel shown in place of that; what a track not touched yet has
var mixPickFor = []                              // strip -> the track that pick is for: banks move tracks, the picks go with them
var mixPicks = {}                                // track -> its pick, while it's on no strip
var TAG_STRIP_PRE = 4120                         // the channel's "channelStripsPreInserts": Cubase's strip before the inserts
var mixShown = []                                // strip -> the insert shown: { slot, name, obj, e, keys }
var mixBehind = []                               // strip -> the insert shown but for Cubase Channel
var mixVars = []                                 // strip -> the variables, by field
var mixKinds = {}                                // 'strip:obj' -> { name, kind }

var MIX_BOUND = [[0, 'mVolume'], [1, 'mPan'], [MIX_SWITCH, 'mMute'], [MIX_SWITCH + 1, 'mSolo'], [MIX_SWITCH + 2, 'mSelected'],
                 [MIX_AUTO, 'mAutomationRead'], [MIX_AUTO + 1, 'mAutomationWrite']]
function mixWire(i) {
    var vars = []
    for (var b = 0; b < MIX_BOUND.length; b++) (function (f, hv) {
        if (!hv) return
        var v = surface.makeCustomValueVariable('mix' + f + '_' + i), st = { v: 0, t: '' }
        try { page.makeValueBinding(v, hv) } catch (e) { oops('mixer_feed.mixWire', e); return }      // one Cubase won't have: the rest still load
        v.mOnProcessValueChange = function (activeDevice, x) { st.v = x; if (f === MIX_SWITCH + 2) mixSel[i] = x > 0.5; mixValue(activeDevice, i, f, st) }
        if (f < 2) v.mOnDisplayValueChange = function (activeDevice, x) { st.t = String(x); mixValue(activeDevice, i, f, st) }
        vars[f] = v
    })(MIX_BOUND[b][0], strips[i].ch.mValue[MIX_BOUND[b][1]])
    mixVars[i] = vars
    strips[i].soloVar = vars[MIX_SWITCH + 1]
}
for (var mj = MIX0; mj < MIX_END; mj++) { mixPick[mj] = mixBcPick[mj] = mixWant[mj] = -1; mixWire(mj) }

function mixValue(activeDevice, i, f, st) {
    var n = Math.max(0, Math.min(16383, Math.round(st.v * 16383)))
    mixSend(activeDevice, 'mx' + f + '_' + i, sysex(0x50, i, [f, n >> 7, n & 0x7F].concat(ascii(st.t, 12))))
}
// sends and cue sends: read from the channel's own slots (readDests and mixRoutes found them)
var TAG_SEND_ON = 4096, TAG_SEND_LEVEL = 4097, TAG_SEND_PRE = 4098
function mixSendSlot(i, f) {                     // a field -> { slot, tag, at: [level, on, pre field] }
    var cue = f >= MIX_CUE, n = cue ? (f - MIX_CUE) % MIX_CUES : f < MIX_SWITCH ? f - 2 : (f - MIX_SEND_ON) % MIX_SENDS
    var kind = cue ? Math.floor((f - MIX_CUE) / MIX_CUES) : f < MIX_SWITCH ? 0 : 1 + Math.floor((f - MIX_SEND_ON) / MIX_SENDS)
    var o = cue ? mixRouteObj[i] : sendObjs[i], slot = o && o.slots ? o.slots[n] : undefined
    return slot === undefined ? null : { slot: slot, tag: [TAG_SEND_LEVEL, TAG_SEND_ON, TAG_SEND_PRE][kind] }
}
function mixSends(activeDevice, i) {
    var d = stripDa[i], am = gMapping
    if (!d || !am) return
    function one(slot, level, on, pre) {
        try {
            mixValue(activeDevice, i, level, { v: d.getParameterProcessValue(am, slot, TAG_SEND_LEVEL), t: d.getParameterDisplayValue(am, slot, TAG_SEND_LEVEL) })
            mixValue(activeDevice, i, on, { v: d.getParameterProcessValue(am, slot, TAG_SEND_ON), t: '' })
            mixValue(activeDevice, i, pre, { v: d.getParameterProcessValue(am, slot, TAG_SEND_PRE), t: '' })
        } catch (e) { oops('mixer_feed.mixSends', e) }
    }
    var s = sendObjs[i] && sendObjs[i].slots || [], c = mixRouteObj[i] && mixRouteObj[i].slots || []
    for (var n = 0; n < Math.min(s.length, MIX_SENDS); n++) if ((sendDest[n] || [])[i]) one(s[n], 2 + n, MIX_SEND_ON + n, MIX_SEND_ON + MIX_SENDS + n)
    for (var q = 0; q < Math.min(c.length, MIX_CUES); q++) one(c[q], MIX_CUE + q, MIX_CUE + MIX_CUES + q, MIX_CUE + 2 * MIX_CUES + q)
}
function mixClean(s) { return String(s || '').replace(/[|~]/g, '/') }

// the slot colours' kinds (as slotKind, for any strip)
function mixKind(i, d, am, ins, e) {
    var key = i + ':' + ins.obj, c = mixKinds[key]
    if (c && c.name === ins.name) return c.kind
    var kind = 'other'
    try {
        if (e && e.kind === 'cs') {
            kind = 'eq'
            for (var k in e.knob) if (/^(23|25|26|27|28|29)$/.test(k)) kind = 'strip'
        } else if (e && e.kind === 'bc') kind = 'comp'
        else {
            var params = PluginRoles.params(d, am, ins.obj), rate = false, depth = false
            for (var p = 0; p < params.length; p++) {
                if (/rate|speed/i.test(params[p].title)) rate = true
                if (/depth|intensity/i.test(params[p].title)) depth = true
            }
            if (/verb|delay|echo/i.test(ins.name) || MODULATION.test(ins.name) || (rate && depth)) kind = 'fx'
        }
    } catch (x) { oops('mixer_feed.mixKind', x) }
    mixKinds[key] = { name: ins.name, kind: kind }
    return kind
}

// the strip's track may be another since the last pick: that one's pick goes with it
function mixTrack(i) {
    var t = chTitle[i] || ''
    if (mixPickFor[i] === t) return
    if (mixPickFor[i]) mixPicks[mixPickFor[i]] = [mixPick[i], mixBcPick[i], mixWant[i]]
    var p = mixPicks.hasOwnProperty(t) ? mixPicks[t] : [-1, -1, -1]
    mixPick[i] = p[0]; mixBcPick[i] = p[1]; mixWant[i] = p[2]
    mixPickFor[i] = t
}
function cubePicked(i) { var t = chTitle[i] || ''; return mixCube.hasOwnProperty(t) ? mixCube[t] : mixCubeAll }
function mixPickSlot(i, slot) {                  // 0: Cubase Channel; 127: back to the insert picked before
    mixTrack(i)
    if (slot > 0 && slot < 127) mixWant[i] = slot
    if (!(mixComps[i] && mixComps[i][slot])) mixCube[chTitle[i] || ''] = slot === 0      // (a compressor has a section of its own)
}
// does this channel have its strip before the inserts? (Cubase's setting, a track's own)
function stripBefore(d, am) {
    if (!d || !am) return false
    try { return d.getParameterProcessValue(am, d.getBaseObjectID(am), TAG_STRIP_PRE) > 0.5 } catch (x) { return false }
}

// an insert picked on the UF8 (slot keys, its window opened in Cubase): the Mixer page shows
// that one on the track's strip, as if picked there
function mixFollow(activeDevice, ins) {
    var am = gMapping, at = -1
    for (var i = MIX0; i < MIX_END; i++) {
        if (!chTitle[i] || (chTitle[i] !== selName && !mixSel[i])) continue
        if (at < 0) at = i
        var d = stripAccess(i), list = []
        if (d && am) try { list = PluginRoles.inserts(d, am) } catch (x) { continue }
        for (var n = 0; n < list.length; n++) if (list[n].slotObj === ins.slotObj) { at = i; i = MIX_END; break }      // that very one, of tracks with the same name
    }
    if (at < 0) return
    mixTrack(at)
    if ((mixPick[at] === ins.slot && !cubePicked(at)) || mixBcPick[at] === ins.slot) return
    mixPickSlot(at, ins.slot)
    if (mixOn) mixStrip(activeDevice, at)
}

function mixStrip(activeDevice, i) {
    mixTrack(i)
    var nt = numberAndType(i)
    send(activeDevice, 'mt' + i, sysex(0x60, i, ascii(nt[0] + '|' + nt[1], 12)))
    readDests(activeDevice, i)
    mixRoutes(activeDevice, i)
    mixSends(activeDevice, i)
    var d = chTitle[i] ? stripAccess(i) : null, am = gMapping, list = [], rows = []
    if (d && am) try { list = PluginRoles.inserts(d, am) } catch (x) { list = [] }
    var shown = null, first = null, other = null, cubeIt = null, bc = null, firstBc = null, comps = {}
    if (cubeHas(i)) {                                     // slot 0: Cubase's own pre-filter and EQ
        cubeIt = { slot: 0, name: 'Cubase Channel', cubase: true, kind: 'cubase' }
        rows.push('0~cubase~' + (cubeOn(i) ? 1 : 0) + '~' + (stripBefore(d, am) ? 2 : 1) + '~Cubase Channel~')
    }
    for (var n = 0; n < list.length; n++) {
        var ins = list[n], e = null, on = true
        try { e = csEntry(d, am, ins) } catch (x) { e = null }
        try { on = d.getParameterProcessValue(am, ins.slotObj, PluginRoles.TAG_SLOT_BYPASS) < 0.5 } catch (x) { oops('mixer_feed.mixStrip', x) }
        var kind = mixKind(i, d, am, ins, e), any = false
        if (e) for (var k in e.knob) { any = true; break }
        rows.push(ins.slot + '~' + kind + '~' + (on ? 1 : 0) + '~' + (any ? 1 : 0) + '~' + mixClean(ins.name) + '~' + (ins.cid || ''))
        var it = { slot: ins.slot, name: ins.name, obj: ins.obj, slotObj: ins.slotObj, e: e, kind: kind }
        var comp = any && e.kind === 'bc'
        if (mixWant[i] === ins.slot) { if (comp) mixBcPick[i] = ins.slot; else mixPick[i] = ins.slot; mixWant[i] = -1 }
        if (comp) {
            comps[ins.slot] = true
            if (mixPick[i] === ins.slot) { mixPick[i] = -1; mixBcPick[i] = ins.slot }      // (picked before it was read)
            if (mixBcPick[i] === ins.slot) bc = it
            if (!firstBc) firstBc = it
            continue
        }
        if (mixPick[i] === ins.slot) shown = it
        if (!first && any) first = it
        if (!other) other = it
    }
    if (!shown) shown = first || other                    // Cubase's own channel only when asked for
    mixBc[i] = bc || firstBc; mixComps[i] = comps
    mixBehind[i] = shown
    if (cubeIt && cubePicked(i)) shown = cubeIt
    mixShown[i] = shown
    send(activeDevice, 'mi' + i, sysex(0x51, i, ascii(rows.join('|'), 400)))
    mixControls(activeDevice, i)
    mixBcControls(activeDevice, i)
}

// a plug-in parameter changed (any strip's direct access): its strip's controls at once, not at
// the next poll, so the app's knobs follow a hardware control smoothly (at most ~30 times a second)
var mixLastCtl = []
function mixParamChanged(activeDevice, activeMapping, objectID) {
    if (!mixOn) return
    var now = new Date().getTime()
    for (var i = MIX0; i < MIX_END; i++) {
        var x = mixShown[i]
        if (now - (mixLastCtl[i] || 0) < 33) continue
        if (sendObjs[i] && sendObjs[i].slots && sendObjs[i].slots.indexOf(objectID) >= 0) { mixLastCtl[i] = now; mixSends(activeDevice, i); continue }
        if (mixBc[i] && mixBc[i].obj === objectID) { mixLastCtl[i] = now; mixBcControls(activeDevice, i); continue }
        if (!x || x.obj !== objectID) continue
        mixLastCtl[i] = now
        mixControls(activeDevice, i)
    }
}

// ---- more of a channel strip than the UC1 has knobs for (0x56): its input and output stages, and the order its
// parts work in. Found by the parameters' names, so any strip that has them shows them. Knobs 48-51, switches 48-54
var MIX_MORE = {
    knob: [[48, /^mic( gain)?$|^saturator drive$|^saturation amount$/], [49, /^impedance$/],
           [50, /^output trim$/], [51, /^width$/]],
    key: [[48, /^pre( in)?$|^saturat(or|ion) in$/], [49, /^impedance in$/], [50, /^(polarity|phase( invert)?|invert phase)$/], [51, /^pad$/],
          [54, /^(eq )?filters in$/]]
}
var mixMoreOf = {}                               // object -> { name, knob, key, title, route }
function mixMore(d, am, x) {
    var c = mixMoreOf[x.obj]
    if (c && c.name === x.name) return c
    c = { name: x.name, knob: {}, key: {}, title: {}, route: null }
    var ps = PluginRoles.params(d, am, x.obj), by = {}
    for (var n = 0; n < ps.length; n++) {
        var t = lower(ps[n].title)
        if (!(t in by)) by[t] = ps[n]
    }
    function find(list, into) {
        for (var m = 0; m < list.length; m++) for (var t in by) if (list[m][1].test(t)) { into[list[m][0]] = by[t].tag; if (into === c.knob) c.title[list[m][0]] = by[t].title; break }
    }
    find(MIX_MORE.knob, c.knob); find(MIX_MORE.key, c.key)
    function tag(t) { return t in by ? by[t].tag : -1 }
    if (tag('filters to input') >= 0 && tag('dynamics pre-eq') >= 0)
        c.route = { kind: 'ssl', tags: [tag('filters to input'), tag('dynamics pre-eq'), tag('filters to s/c'), tag('eq to s/c')] }
    else if (tag('eq predyn') >= 0) c.route = { kind: 'api', tags: [tag('eq predyn'), tag('eq dyn sc'), tag('215 dyn sc')] }
    else if (tag('routing') >= 0) c.route = { kind: 'text', tags: [tag('routing')] }
    mixMoreOf[x.obj] = c
    return c
}
// the parts in the signal's order: F filters, E EQ, D dynamics; then the ones that only feed the dynamics' side-chain.
// SSL's rule: EQ, filters, dynamics; Filters to Input puts the filters first, Dynamics Pre-EQ the dynamics before the EQ
function mixOrder(d, am, x, c) {
    var r = c.route, o = '', sc = ''
    if (!r) return ''
    function on(n) { return r.tags[n] >= 0 && d.getParameterProcessValue(am, x.obj, r.tags[n]) > 0.5 }
    if (r.kind === 'ssl') {
        o = on(0) ? (on(1) ? 'FDE' : 'FED') : (on(1) ? 'DEF' : 'EFD')
        sc = (on(3) ? 'E' : '') + (on(2) ? 'F' : '')
    } else if (r.kind === 'api') {
        o = on(0) ? 'FED' : 'FDE'
        sc = (on(1) ? 'E' : '') + (on(2) ? 'F' : '')
    } else {                                              // Harrison: "G, C, EQ" or "DN, F, DE, C, EQ, T"
        var w = String(PluginRoles.shown(d, am, x.obj, r.tags[0])).toUpperCase().split(/[^A-Z]+/)
        for (var n = 0; n < w.length; n++) {
            var p = w[n] === 'EQ' ? 'E' : w[n] === 'F' ? 'F' : w[n] === 'C' ? 'D' : ''
            if (p && o.indexOf(p) < 0) o += p
        }
        if (o.indexOf('E') < 0 || o.indexOf('D') < 0) return ''
        if (o.indexOf('F') < 0) o = o.replace('E', 'FE')   // not named: the filters go with the EQ
    }
    for (var k = 0; k < sc.length; k++) o = o.replace(sc.charAt(k), '')
    return o.replace('D', sc + 'D') + '~' + sc
}
function mixMoreItems(i, x, d, am) {
    var bh = mixBehind[i], items = ['p~' + (bh ? bh.slot : 127)], own = !x || !x.cubase
    if (!own) x = bh                                       // Cubase Channel shown: the order of the parts behind it, which stay as bars
    if (!x || !d || !am || x.obj === undefined) return items
    try {
        var c = mixMore(d, am, x), o = mixOrder(d, am, x, c)
        if (o) items.push('o~' + o)
        if (!own) return items
        for (var k in c.knob)
            items.push(k + '~' + Math.round(d.getParameterProcessValue(am, x.obj, c.knob[k]) * 1000) + '~' + mixClean(PluginRoles.shown(d, am, x.obj, c.knob[k])).substring(0, 10) + '~' + mixClean(c.title[k]))
        for (var b in c.key) items.push('b' + b + '~' + (d.getParameterProcessValue(am, x.obj, c.key[b]) > 0.5 ? 1 : 0))
    } catch (er) { oops('mixer_feed.mixMoreItems', er) }
    return items
}

// where the sends go, empty for a slot with none: the page shows a knob for each that goes somewhere
function mixDests(activeDevice, i) {
    for (var sn = 0; sn < MIX_SENDS; sn++)
        send(activeDevice, 'md' + sn + '_' + i, sysex(0x53, i, [sn].concat(ascii((sendDest[sn] || [])[i] || '', 24))))
}

// where the strip comes from and goes, and its cue sends, as Cubase names them (0x57: 0 input, 1 output, 2-5 cues 1-4)
// Only shown: Cubase 16 ignores a script that writes them (tried by number and by name, on inputs, outputs, sends and cues)
var TAG_INPUT = 4101, TAG_OUTPUT = 4102, mixRouteObj = []
function mixKid(d, obj, re) {                             // the object below another, by its name
    for (var k = 0, n = d.getNumberOfChildObjects(gMapping, obj); k < n; k++) {
        var id = d.getChildObjectID(gMapping, obj, k)
        if (re.test(String(d.getObjectTitle(gMapping, id)))) return id
    }
    return -1
}
function mixRoutes(activeDevice, i) {
    var d = chTitle[i] ? stripAccess(i) : null, am = gMapping, names = ['', '', '', '', '', '']
    if (d && am) try {
        var base = d.getBaseObjectID(am), c = mixRouteObj[i]
        if (!c || c.base !== base) c = mixRouteObj[i] = { base: base, cues: mixKid(d, base, /^cue sends$/i), slots: [] }
        if (c.cues >= 0 && !c.slots.length) for (var s = 0, n = Math.min(MIX_CUES, d.getNumberOfChildObjects(am, c.cues)); s < n; s++) c.slots.push(d.getChildObjectID(am, c.cues, s))
        names[0] = mixBus(d, am, base, TAG_INPUT); names[1] = mixBus(d, am, base, TAG_OUTPUT)
        for (var q = 0; q < c.slots.length; q++) names[2 + q] = mixBus(d, am, c.slots[q], TAG_SEND_OUT)
    } catch (e) { mixRouteObj[i] = null; oops('mixer_feed.mixRoutes', e) }
    for (var k = 0; k < names.length; k++) send(activeDevice, 'mr' + k + '_' + i, sysex(0x57, i, [k].concat(ascii(mixClean(names[k]), 32))))
}
function mixBus(d, am, obj, tag) {                       // empty: none, or a channel without that
    try { return d.getParameterProcessValue(am, obj, tag) > 0 ? String(d.getParameterDisplayValue(am, obj, tag) || '') : '' } catch (e) { return '' }
}

// the shown insert's controls: knob~value(0-1000)~display~parameter name, and bK~on for switches
function mixControls(activeDevice, i) {
    var x = mixShown[i], d = stripDa[i], am = gMapping, items = []
    send(activeDevice, 'mp' + i, sysex(0x56, i, [x ? x.slot : 127].concat(ascii(mixMoreItems(i, x, d, am).join('|'), 400))))
    if (x && x.cubase) {
        send(activeDevice, 'mc' + i, sysex(0x52, i, [0].concat(ascii(cubeItems(i).join('|'), 600))))
        send(activeDevice, 'me' + i, sysex(0x54, i, PluginRoles.eqBytes(cubeModel(i))))
        mixDests(activeDevice, i)
        return
    }
    if (x && x.e && d && am) {
        for (var k in x.e.knob) {
            var tag = x.e.knob[k], v = 0, t = '', title = ''
            try { v = d.getParameterProcessValue(am, x.obj, tag) } catch (er) { oops('mixer_feed.mixControls', er) }
            if (x.e.invert[k]) v = 1 - v
            try { t = String(PluginRoles.shown(d, am, x.obj, tag)).substring(0, 10) } catch (er) { oops('mixer_feed.mixControls.2', er) }
            try { title = String(d.getParameterTitle(am, x.obj, tag, 16)) } catch (er) { oops('mixer_feed.mixControls.3', er) }
            items.push(k + '~' + Math.round(v * 1000) + '~' + mixClean(t) + '~' + mixClean(title))
        }
        if (x.keys === undefined) {
            x.keys = {}
            try { var c = exactMap(x.name, PluginRoles.params(d, am, x.obj)); if (c) x.keys = c.key } catch (er) { oops('mixer_feed.mixControls.4', er) }
        }
        for (var b in x.keys) {
            var on = 0
            try { on = d.getParameterProcessValue(am, x.obj, x.keys[b]) > 0.5 ? 1 : 0 } catch (er) { oops('mixer_feed.mixControls.5', er) }
            items.push('b' + b + '~' + on)
        }
    }
    send(activeDevice, 'mc' + i, sysex(0x52, i, [x ? x.slot : 127].concat(ascii(items.join('|'), 600))))
    var model = null
    if (x && d && am && (x.kind === 'eq' || x.kind === 'strip'))
        try { model = PluginRoles.eqModelFor(x.name, PluginRoles.cid(d, am, x.obj), PluginRoles.params(d, am, x.obj),
                                             function (q) { return PluginRoles.shown(d, am, x.obj, q.tag) }) } catch (er) { model = null }
    send(activeDevice, 'me' + i, sysex(0x54, i, PluginRoles.eqBytes(model)))
    mixDests(activeDevice, i)
}

// the bus compressor section's: the same, the UC1's centre knobs only
function mixBcControls(activeDevice, i) {
    var x = mixBc[i], d = stripDa[i], am = gMapping, items = []
    if (x && d && am) for (var k in x.e.knob) if (isBcKnob(+k)) try {
        var v = d.getParameterProcessValue(am, x.obj, x.e.knob[k])
        items.push(k + '~' + Math.round((x.e.invert[k] ? 1 - v : v) * 1000) + '~' + mixClean(String(PluginRoles.shown(d, am, x.obj, x.e.knob[k])).substring(0, 10)) + '~' +
                   mixClean(String(d.getParameterTitle(am, x.obj, x.e.knob[k], 16))))
    } catch (er) { oops('mixer_feed.mixBcControls', er) }
    send(activeDevice, 'mb' + i, sysex(0x62, i, [x ? x.slot : 127].concat(ascii(items.join('|'), 400))))
}

// the page (re)opened, or this script was reloaded under a running bridge: everything again,
// even what reads as before (the values as last sent; inserts, controls, EQ, sends re-read)
function mixFresh(activeDevice) {
    var ks = cacheKeys.slice()
    for (var k = 0; k < ks.length; k++) {
        if (/^(mx\d|mn_)/.test(ks[k]) && cache[ks[k]]) midiOutput.sendMidi(activeDevice, cache[ks[k]])
        else if (/^(mi|mc|mb|me|md|mp|mr|mt)\d|^mxmode$/.test(ks[k])) cache[ks[k]] = null
    }
    mixKinds = {}
    mixAt = 0; mixFar = 0; mixLevelsNew = true
    mixTimes = { t: new Date().getTime(), n: 0, ms: 0, most: 0 }
}
function mixMode(activeDevice) {
    if (mixOn) send(activeDevice, 'mxmode', sysex(0x55, 0, [pluginMode ? 1 : 0]))
}
function mixPoll(activeDevice) {
    if (!mixOn || !gMapping) return
    mixMode(activeDevice)
    var t0 = new Date().getTime(), n, i
    function read(k) {                                    // false: that's enough for this poll
        if (!chTitle[MIX0 + k] && !cache['mi' + (MIX0 + k)]) return true      // never had a channel
        var t = new Date().getTime()
        mixStrip(activeDevice, MIX0 + k)
        t = new Date().getTime() - t
        if (mixTimes && chTitle[MIX0 + k]) { mixTimes.n++; mixTimes.ms += t; mixTimes.most = Math.max(mixTimes.most, t) }
        return new Date().getTime() - t0 < MIX_BUDGET
    }
    mixLevelsNew = true
    mixMeters(activeDevice, t0)
    var from = Math.min(mixView[0], MIX_N - 1), many = Math.max(1, Math.min(mixView[1], MIX_N - from)), more = true
    for (n = 0; n < many && more; n++) { more = read(from + mixAt % many); mixAt = (mixAt + 1) % many }
    for (n = 0; n < MIX_N && (more || n === 0); n++) {     // the others with what time is left, one at least
        i = mixFar; mixFar = (mixFar + 1) % MIX_N
        if (i < from || i >= from + many) more = read(i) && more
        if (mixFar === 0 && mixTimes && mixTimes.n) {
            if (mixReports++ < 3) bridgeMsg(activeDevice, 0x1A, ascii('the Mixer page: ' + mixTimes.n + ' channels read in ' + (new Date().getTime() - mixTimes.t) + ' ms, ' +
                (mixTimes.ms / mixTimes.n).toFixed(1) + ' ms each, ' + mixTimes.most + ' at most', 120))
            mixTimes = null
        }
    }
}
var mixReports = 0

// the app: a knob to its default (bytes null) or to a value typed in
var CUBE_EQ_TAG = { 11: 4232, 7: 4233, 4: 4234, 2: 4235, 10: 4236, 8: 4237, 5: 4238, 3: 4239, 33: 4240, 9: 4241, 6: 4242, 32: 4243 }
function mixKnobTo(activeDevice, i, k, bytes) {
    var bc = isBcKnob(k), x = bc ? mixBc[i] : mixShown[i], d = stripDa[i], obj, tag, text = ''
    if (!x || !d || !gMapping) return
    if (x.cubase) {                                       // Cubase's own channel: its EQ; the pre gain's default is 0 dB
        var o = cubeObjects(i), c = cube[i]
        if (k === 12 && !bytes && c && c.knob[12]) { c.knob[12].variable.setProcessValue(activeDevice, 0.5); return }
        if (!o || o.eq < 0 || CUBE_EQ_TAG[k] === undefined) return
        obj = o.eq; tag = CUBE_EQ_TAG[k]
    } else {
        var more = mixMoreOf[x.obj]
        obj = x.obj
        tag = k >= 48 ? (more && more.name === x.name ? more.knob[k] : undefined) : x.e ? x.e.knob[k] : undefined
    }
    if (tag === undefined) return
    lastOwnWrite = new Date().getTime()
    try {
        if (bytes) { for (var n = 0; n < bytes.length; n++) text += String.fromCharCode(bytes[n]); PluginRoles.setText(d, gMapping, obj, tag, text) }
        else PluginRoles.toDefault(d, gMapping, obj, { tag: tag })
    } catch (e) { oops('mixer_feed.mixKnobTo', e) }
    ;(bc ? mixBcControls : mixControls)(activeDevice, i)
}
function mixMessage(activeDevice, cmd, message) {
    var i = message[5], a = message[6], b = message[7]
    if (cmd === 0x1C) {                                   // <on> [<fresh>]: the bridge resends it every few seconds
        var was = mixOn
        mixOn = a === 1
        if (message.length >= 11) mixView = [message[8], message[9]]
        if (mixOn && (!was || b === 1)) mixFresh(activeDevice)
        if (mixOn) mixPoll(activeDevice)
        return
    }
    if (cmd === 0x1D && b >= 2) {                         // Cubase Channel on every track: 2 shown, 3 not
        mixCubeAll = b === 2; mixCube = {}
        for (var all = 0; all < mixView[1]; all++) if (chTitle[MIX0 + mixView[0] + all]) mixStrip(activeDevice, MIX0 + mixView[0] + all)
        return
    }
    if (!(i >= MIX0 && i < MIX_END)) return
    mixTrack(i)
    if (cmd === 0x1D) {                                   // <slot> <0 show, 1 bypass on / off>
        if (b === 1 && a === 0) cubeBypass(activeDevice, i)
        else if (b === 1) {
            var d = stripAccess(i), list = []
            try { list = PluginRoles.inserts(d, gMapping) } catch (x) { oops('mixer_feed.mixMessage', x) }
            for (var n = 0; n < list.length; n++) if (list[n].slot === a) try {
                var v = d.getParameterProcessValue(gMapping, list[n].slotObj, PluginRoles.TAG_SLOT_BYPASS)
                d.setParameterProcessValue(gMapping, list[n].slotObj, PluginRoles.TAG_SLOT_BYPASS, v > 0.5 ? 0 : 1)
            } catch (x) { oops('mixer_feed.mixMessage.2', x) }
        } else mixPickSlot(i, a)
        mixStrip(activeDevice, i)
    } else if (cmd === 0x1E) {                            // <knob, or 64 + key> <turn, 64 = none>
        var x = mixShown[i], dd = stripDa[i]
        if (a < 64 && isBcKnob(a)) {                      // the bus compressor's section
            x = mixBc[i]
            if (!x || !dd || x.e.knob[a] === undefined) return
            lastOwnWrite = new Date().getTime()
            try { PluginRoles.nudge(dd, gMapping, x.obj, x.e.knob[a], (x.e.invert[a] ? 64 - b : b - 64) * 0.005, true) } catch (er) { oops('mixer_feed.mixMessage.6', er) }
            mixBcControls(activeDevice, i)
            return
        }
        if (x && x.cubase) { cubeTurn(activeDevice, i, a, b); return }
        if (!x || !dd) return
        var more = mixMoreOf[x.obj], mt = !more || more.name !== x.name ? undefined : a >= 64 ? more.key[a - 64] : more.knob[a]
        if (mt !== undefined && (a >= 64 ? a >= 64 + 48 : a >= 48)) {      // the input and output stages
            lastOwnWrite = new Date().getTime()
            try {
                if (a >= 64) dd.setParameterProcessValue(gMapping, x.obj, mt, dd.getParameterProcessValue(gMapping, x.obj, mt) > 0.5 ? 0 : 1)
                else PluginRoles.nudge(dd, gMapping, x.obj, mt, (b - 64) * 0.005, true)
            } catch (er) { oops('mixer_feed.mixMessage.4', er) }
            mixControls(activeDevice, i)
            return
        }
        if (!x.e) return
        lastOwnWrite = new Date().getTime()
        try {
            if (a >= 64) {
                var tg = x.keys && x.keys[a - 64]
                if (tg !== undefined) dd.setParameterProcessValue(gMapping, x.obj, tg, dd.getParameterProcessValue(gMapping, x.obj, tg) > 0.5 ? 0 : 1)
            } else if (x.e.knob[a] !== undefined) {
                var step = (b - 64) * 0.005
                PluginRoles.nudge(dd, gMapping, x.obj, x.e.knob[a], x.e.invert[a] ? -step : step, true)
            }
        } catch (er) { oops('mixer_feed.mixMessage.3', er) }
        mixControls(activeDevice, i)
    } else if (cmd === 0x1F && message.length >= 10) {    // <field> <hi> <lo>
        var to = ((message[7] << 7) | message[8]) / 16383, sl = null
        if (mixStale[i] && realTag(a)) { setReal(i, realTag(a), to); mixReal(activeDevice, i) }        // Cubase's own binding may still be the channel before
        else if (mixVars[i][a]) mixVars[i][a].setProcessValue(activeDevice, to)
        else if (a > 1 && (sl = mixSendSlot(i, a))) {
            try { stripDa[i].setParameterProcessValue(gMapping, sl.slot, sl.tag, to) } catch (er) { oops('mixer_feed.mixMessage.5', er) }
            mixSends(activeDevice, i)
        }
    }
}
// ---- loading plug-ins into insert slots from the app (Cubase 15.0.20+, MIDI Remote API 1.3)
// Cubase's Plugin Manager (DirectAccess mPluginManager) lists its plug-in collections and puts a
// plug-in into a slot (trySetSlotPlugin); the browser's loads (0x25) report back.
//   bridge -> script  0x25 <strip> <slot> <uid>  load <uid> into the slot (the browser)
//                     0x26 <strip>               send Cubase's plug-in list (0x5B-0x5D)
//                     0x27 <strip> <slot>        take the plug-in out of the slot
//                     0x2E <strip> <slot>        scan the slot's plug-in (scan lines 0x20-0x23, as the 360 key)
//   script -> bridge  0x5A <strip> <slot> <0 failed, 1 done> <text>
//                     0x5B list begins, 0x5C <uid TAB name TAB vendor TAB category TAB collection>
//                     (0x58 goes on), 0x5D <count> <note> list ends

function pmLine(activeDevice, cmd, text) {       // a list line, in 200-character pieces
    var t = esc(text)
    for (var at = 0; at === 0 || at < t.length; at += 200) {
        var part = t.substring(at, at + 200), m = [0xF0, 0x7D, 0x55, DEV, at === 0 ? cmd : 0x58, 0]
        for (var i = 0; i < part.length; i++) m.push(part.charCodeAt(i) & 0x7F)
        m.push(0xF7)
        midiOutput.sendMidi(activeDevice, m)
        if (part.length < 200) break
    }
}
function pmText(bytes, from) {
    var t = ''
    for (var i = from; i < bytes.length - 1; i++) t += String.fromCharCode(bytes[i])
    return t
}
function pmManager(d) { try { return d && d.mPluginManager ? d.mPluginManager : null } catch (e) { return null } }

// the slot object for insert slot n (1..16), filled or empty
function pmSlot(d, am, n) {
    try {
        var base = d.getBaseObjectID(am), ins = -1, c = d.getNumberOfChildObjects(am, base)
        for (var i = 0; i < c; i++) {
            var id = d.getChildObjectID(am, base, i)
            if (d.getObjectTitle(am, id) === 'Inserts') { ins = id; break }
        }
        if (ins < 0) return -1
        var k = d.getNumberOfChildObjects(am, ins)
        for (var j = 0; j < k; j++) {
            var s = d.getChildObjectID(am, ins, j)
            if (parseInt(d.getObjectTitle(am, s), 10) === n) return s
        }
    } catch (e) { oops('plugin_manager.pmSlot', e) }
    return -1
}
function pmSlotState(d, am, s) {
    var type = '', kids = 0, name = '', cid = ''
    try { type = String(d.getParameterDisplayValue(am, s, PluginRoles.TAG_SLOT_TYPE)) } catch (e) { type = '?' }
    try { kids = d.getNumberOfChildObjects(am, s) } catch (e) { oops('plugin_manager.pmSlotState', e) }
    if (kids > 0) try {
        var o = d.getChildObjectID(am, s, 0)
        name = String(d.getObjectTitle(am, o) || '')
        cid = PluginRoles.cid(d, am, o)
    } catch (e) { oops('plugin_manager.pmSlotState.2', e) }
    return { type: type, kids: kids, name: name, cid: cid }
}
function pmField(o, re) {                        // the first text field whose name matches
    try { for (var k in o) if (re.test(k) && typeof o[k] !== 'function' && typeof o[k] !== 'object') return String(o[k]) } catch (e) { oops('plugin_manager.pmField', e) }
    return ''
}
function pmUid(e) { var u = ''; try { u = e.mPluginUID } catch (x) { oops('plugin_manager.pmUid', x) } return u === undefined || u === null ? pmField(e, /uid|id$/i) : String(u) }

// Cubase's collections for a slot: [{ name, entries: [...] }], or a reason it couldn't
function pmCollections(d, am, s) {
    var pm = pmManager(d), out = { list: [], note: '' }
    if (!pm) { out.note = 'no mPluginManager (needs Cubase 15.0.20 or later)'; return out }
    var n
    try { n = pm.getNumberOfPluginCollections(am, s) } catch (e) { out.note = 'getNumberOfPluginCollections failed: ' + e; return out }
    if (typeof n !== 'number') { out.note = 'getNumberOfPluginCollections returned ' + n; return out }
    for (var c = 0; c < n && c < 64; c++) {
        var col = null
        try { col = pm.getPluginCollectionByIndex(am, s, c) } catch (e) { col = null }
        if (!col) continue
        out.list.push({ index: c, name: pmField(col, /name|title/i) || ('collection ' + (c + 1)), obj: col, entries: col.mEntries || [] })
    }
    if (!out.list.length) out.note = n + ' collections, none readable'
    return out
}
function pmSendList(activeDevice, d, am, s) {
    var cols = pmCollections(d, am, s), seen = {}, count = 0
    pmLine(activeDevice, 0x5B, '')
    for (var c = 0; c < cols.list.length; c++) {
        var col = cols.list[c]
        for (var j = 0; j < col.entries.length; j++) {
            var e = col.entries[j], uid = pmUid(e)
            if (!uid || seen[uid]) continue
            seen[uid] = 1; count++
            pmLine(activeDevice, 0x5C, [uid, pmField(e, /name|title/i), pmField(e, /vendor|company|maker/i),
                                       pmField(e, /categ|sub/i), col.name].join('\t').replace(/[\r\n]/g, ' '))
        }
    }
    pmLine(activeDevice, 0x5D, count + '\t' + (cols.note || (cols.list.length + ' collections')))
    return cols
}
// the browser: load a plug-in into a slot, and say how it went
function pmLoad(activeDevice, i, slot, uid) {
    var d = stripAccess(i), am = gMapping, ok = 0, text = ''
    var s = d && am ? pmSlot(d, am, slot) : -1, pm = pmManager(d)
    if (s < 0) text = 'slot ' + slot + ' not found'
    else if (!pm || typeof pm.trySetSlotPlugin !== 'function') text = 'this Cubase has no Plugin Manager (needs 15.0.20 or later)'
    else {
        var ret
        try { ret = pm.trySetSlotPlugin(am, s, uid, true) } catch (e) { ret = 'error: ' + e }
        ok = ret === false || /^error/.test(String(ret)) ? 0 : 1
        text = String(ret)
    }
    send(activeDevice, 'pml' + i, sysex(0x5A, i, [slot & 0x7F, ok].concat(ascii(text, 80))))
    forget('pml' + i)                                    // the next result goes out even if it reads the same
    mixPickSlot(i, slot)                                    // show it in the strip once it's there
    mixStrip(activeDevice, i)
}

// take a plug-in out of a slot: Cubase's Plugin Manager with no plug-in, else the slot's effect
// type set to none; says which worked (0x5A)
function pmRemove(activeDevice, i, slot) {
    var d = stripAccess(i), am = gMapping, s = d && am ? pmSlot(d, am, slot) : -1, pm = pmManager(d), how = ''
    if (s < 0) how = 'slot ' + slot + ' not found'
    else {
        if (pm && typeof pm.trySetSlotPlugin === 'function') try { pm.trySetSlotPlugin(am, s, '', true) } catch (e) { oops('plugin_manager.pmRemove', e) }
        if (pmSlotState(d, am, s).kids > 0) {
            try { d.setParameterProcessValue(am, s, PluginRoles.TAG_SLOT_TYPE, 0) } catch (e) { oops('plugin_manager.pmRemove.2', e) }
            how = pmSlotState(d, am, s).kids > 0 ? 'still there' : 'removed (effect type)'
        } else how = 'removed'
    }
    send(activeDevice, 'pml' + i, sysex(0x5A, i, [slot & 0x7F, /^removed/.test(how) ? 1 : 0].concat(ascii(how, 80))))
    forget('pml' + i)
    if (mixPick[i] === slot) mixPick[i] = -1
    if (mixBcPick[i] === slot) mixBcPick[i] = -1
    if (mixWant[i] === slot) mixWant[i] = -1
    mixStrip(activeDevice, i)
}
// scan one slot's plug-in, for a plug-in the library has no scan of
function pmScan(activeDevice, i, slot) {
    var d = stripAccess(i), am = gMapping, s = d && am ? pmSlot(d, am, slot) : -1
    if (s < 0 || pmSlotState(d, am, s).kids < 1) return
    var track = chTitle[i] || ('Strip ' + (i + 1)), count = { objects: 0, params: 0 }
    scanLine(activeDevice, 0x20, track)
    try { scanWalk(activeDevice, d, am, d.getChildObjectID(am, s, 0), 3, track + ' > Inserts > ' + slot, count) } catch (e) { oops('plugin_manager.pmScan', e) }
    scanLine(activeDevice, 0x22, count.objects + ' objects, ' + count.params + ' parameters (slot ' + slot + ', from the app\'s Mixer)')
}

function pmMessage(activeDevice, cmd, message) {
    var i = message[5]
    if (!(i < MIX_END)) return
    if (cmd === 0x25) pmLoad(activeDevice, i, message[6], pmText(message, 7))
    else if (cmd === 0x27) pmRemove(activeDevice, i, message[6])
    else if (cmd === 0x2E) pmScan(activeDevice, i, message[6])
    else if (cmd === 0x26) {
        var d = stripAccess(i), am = gMapping, s = d && am ? pmSlot(d, am, 1) : -1
        if (s < 0) { pmLine(activeDevice, 0x5B, ''); pmLine(activeDevice, 0x5D, '0\tno slot to ask on strip ' + (i + 1)); return }
        pmSendList(activeDevice, d, am, s)
    }
}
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
// ---- spill: a VCA (or group, or effect) and only what is connected to it, on the strips; and back
// Cubase does it: "Show Channels that are Connected to the First Selected Channel" in the MixConsole, whose visibility
// the strips follow. It works with the MixConsole open, whichever window is in front; a script can't see whether it is
// open, so when nothing changes, it is brought up and the command given again.
// Back: the visibility undo, or Show All when that does nothing. Those two the Project window has as well, and they go to
// the window that is active in Cubase. No command makes the MixConsole that one while another app is in front, so the
// bridge does it (services/cubase_window.py) and says whether it is. If it is: undo, Show All. If that can't be told
// (no permission, not a Mac): the undo, each followed by a redo in case it went to the Project window, never Show All,
// which can't be taken back there.
// What counts as a change is the Mixer page's channels, never the UF8's: those also move when it banks.
//   bridge -> script  0x2F <strip, 127: the selected track>   spill it; the spilled one again, or 126: back
//                    124: the MixConsole is the active window, 123: can't be told, 125: open it
//   script -> bridge  0x5E 0 <1 spilled, 0 all back, 2 it didn't work, 3 the MixConsole to the front, please,
//                               4 the focus once away from it and back: Cubase wakes up> <the track>
//   UF1 -> bridge -> here: its Spill key (own_commands.js)
var TOKEN_SPILL = 0x7C                           // the bridge's call-back, at once: ~30 ms
// how long nothing seen means nothing happened, in ms: Cubase says itself which channels it shows (183_visibility.js), so a
// moment does; where it can't say, the banks have to follow first
var SPILL_KNOWS = 350, SPILL_GUESS = 1200
var SPILL_PICK = 300                             // at most, for Cubase to take the selection
var SPILL_OPENS = 1800                           // for the MixConsole to open or close, in a big project
var SPILL_FRONT = 13000                          // for the bridge to answer that the MixConsole is in front
var spills = [], spillJob = null
function spillVar(id, category, name) {
    var v = surface.makeCustomValueVariable(id)
    try { page.makeCommandBinding(v, category, name) } catch (e) { oops('spill.' + id, e) }
    return v
}
var spillShowVar = spillVar('spillShow', 'Mixer', 'ShowConnected'), spillBackVar = spillVar('spillBack', 'Mixer', 'channelOrganizerUndo')
var spillRedoVar = spillVar('spillRedo', 'Mixer', 'channelOrganizerRedo')      // an undo that went to the Project window: taken back there
var spillAllVar = spillVar('spillAll', 'Mixer', 'ShowAll'), spillMixVar = spillVar('spillMix', 'Devices', 'Mixer')

function spillNow() { return chTitle.slice(MIX0, MIX_END).join('\n') }
function spillSay(activeDevice, what, track) { midiOutput.sendMidi(activeDevice, sysex(0x5E, 0, [what].concat(ascii(track, 24)))) }
function spillTell(activeDevice) {
    var s = spills[spills.length - 1]
    spillSay(activeDevice, s ? 1 : 0, s ? s.track : '')
}
function spillSelected() {
    var i = selectedStrip()
    for (var k = MIX0; i < 0 && k < MIX_END; k++) if (mixSel[k] && chTitle[k]) i = k
    return i
}
function spillClock() { return new Date().getTime() }
function spillPicked(track) {                      // the channel spilled is the one selected, and the only one
    for (var i = MIX0, n = 0; i < MIX_END; i++) if (mixSel[i]) { if (chTitle[i] !== track) return false; n++ }
    return n > 0
}
function spill(activeDevice, i) {
    if (i === 125) { pressCommand(activeDevice, spillMixVar); return }
    if (i === 124 || i === 123) { spillFronted(activeDevice, i === 124); return }
    if (spillJob) return
    checkChannels(activeDevice, true)
    var top = spills[spills.length - 1]
    if (i === 127) i = top ? 126 : spillSelected()
    if (i !== 126 && !(i >= 0 && i < MIX_END && chTitle[i])) return
    if (i === 126 || (top && top.track === chTitle[i])) {
        if (!top) return
        spillJob = { back: true, track: top.track, t: spillClock() }
    } else {
        spillJob = { back: false, track: chTitle[i], at: Math.max(0, uf8At()), t: spillClock() }
        for (var o = MIX0; o < MIX_END; o++) if (mixSel[o] !== (chTitle[o] === chTitle[i])) spillJob.pick = true
        if (spillJob.pick) {                                       // the command goes by the selection: that first
            if (i < 8) selectStrip(activeDevice, i)
            else if (mixStale[i]) setReal(i, REAL.select, 1)
            else if (mixVars[i][MIX_SWITCH + 2]) mixVars[i][MIX_SWITCH + 2].setProcessValue(activeDevice, 1)
        }
    }
    spillJob.was = spillNow()
    spillJob.shown = shownChannels()
    spillJob.wakes = 0
    spillJob.until = spillClock() + SPILL_PICK
    spillJob.steps = spillJob.back ? [] : [spillShowVar]
    spillJob.mix = 0
    if (spillJob.back) { if (!spillThere()) spillAsk(activeDevice) }
    else if (!spillJob.pick) spillPress(activeDevice)
    bridgeMsg(activeDevice, 0x37, [TOKEN_SPILL])
}
function spillThere() {                            // every channel is back already, seen here or not
    var top = spills[spills.length - 1]
    spillJob.there = !!top && spillBefore(top)
    return spillJob.there
}
function spillBefore(s) {                          // what is shown is what was before that spill: by Cubase's own word, if it gives one
    var shown = shownChannels()
    return shown !== null && s.shown !== null ? shown === s.shown : spillNow() === s.before
}
function spillAsk(activeDevice) {                  // the bridge: the MixConsole to the front
    spillJob.asked = true
    spillJob.until = spillClock() + SPILL_FRONT
    spillJob.did = (spillJob.did ? spillJob.did + ' ' : '') + 'front'
    spillSay(activeDevice, 3, '')
}
function spillFronted(activeDevice, sure) {        // its answer
    var j = spillJob
    if (!j || !j.asked || j.answered) return
    j.answered = true
    j.did += sure ? '(yes)' : '(no)'
    j.sure = sure
    if (j.back && spillThere()) return
    j.steps = !j.back ? (sure ? [spillShowVar, spillShowVar] : [spillMixVar, spillShowVar, spillMixVar, spillShowVar]) :
        sure ? [spillBackVar, spillAllVar] : [spillBackVar, spillRedoVar, spillMixVar, spillBackVar, spillRedoVar, spillMixVar, spillBackVar, spillRedoVar]
    if (j.back) spillPress(activeDevice)
    else j.until = spillClock() + (j.shown === null ? 300 : 0)      // (a new focus alone may show that it had worked)
}
function spillPress(activeDevice) {
    var v = spillJob.steps.shift()
    pressCommand(activeDevice, v)
    spillJob.last = v
    if (v === spillMixVar) spillJob.mix++
    if (v === spillAllVar || v === spillBackVar) spillJob.way = (spillJob.sure ? 'with the MixConsole in front, ' : '') + (v === spillAllVar ? 'Show All' : 'its undo')
    spillJob.until = spillClock() + (v === spillRedoVar ? 100 : v === spillMixVar ? SPILL_OPENS : spillJob.shown === null ? SPILL_GUESS : SPILL_KNOWS)
    spillJob.did = (spillJob.did ? spillJob.did + ' ' : '') + (v === spillMixVar ? 'mix' : v === spillBackVar ? 'undo' : v === spillRedoVar ? 'redo' : v === spillAllVar ? 'all' : 'show')
}
function spillDone(activeDevice, told) {           // told: the strips here follow already
    var j = spillJob, at = 0, old = j.was.split('\n'), how = j.back ? j.way || 'itself, before' : 'Show Connected'
    if (j.back) at = (spills.pop() || {}).at || 0                  // the UF8 to where it was; a spill: to the first that is new
    else {
        spills.push({ track: j.track, at: j.at, before: j.was, shown: j.shown, set: null })
        while (told && at < MIX_N - 1 && chTitle[MIX0 + at] && chTitle[MIX0 + at] === old[at]) at++      // past what stays at the left (its left zone)
        if (!chTitle[MIX0 + at]) at = 0
    }
    if (j.last === spillAllVar) spills = []
    spillJob = null
    how += ', ' + (spillClock() - j.t) + ' ms' + (told ? '' : ', but the banks have not moved')
    try { bridgeMsg(activeDevice, 0x1A, ascii((j.back ? 'spill: back by ' : 'spill: by ') + how, 100)) } catch (e) { oops('spill.log', e) }
    spillTell(activeDevice)
    bankGo(activeDevice, at)
}
function spillCallback(activeDevice) {
    var j = spillJob, t = spillClock()
    if (!j) return
    var sent = j.last && j.last !== spillMixVar && j.last !== spillRedoVar, top = spills[spills.length - 1]
    var shown = sent && j.shown !== null ? shownChannels() : null, did = j.there || (shown !== null && shown !== j.shown)
    if (did || j.shown === null || j.asked) checkChannels(activeDevice, true)      // (reads every name: only when there may be news)
    var now = spillNow()
    if ((sent && now !== j.was) || (j.there && (now !== j.was || (top && now === top.before)))) { spillDone(activeDevice, true); return }
    if (did) {                                                     // Cubase has done it; the banks are behind: no more commands
        if (!j.did0) { j.did0 = t; j.woke = 0 }
        if (t - j.did0 > 2500) { spillDone(activeDevice, false); return }
        if (t - j.woke >= 60) { wake(activeDevice, j.wakes++); j.woke = t }
        if (!j.focus && t - j.did0 > 400) { j.focus = true; spillSay(activeDevice, 4, '') }
    } else if (!j.last && !j.asked && spillPicked(j.track)) spillPress(activeDevice)      // selected: no need to wait longer
    else if (t >= j.until) {
        if (sent && j.shown === null && j.sure && j.awake !== j.did) {         // can't be told: a look with a new focus before anything else is sent
            j.awake = j.did
            j.until = t + 600
            spillSay(activeDevice, 4, '')
        } else if (!j.steps.length && !j.asked) spillAsk(activeDevice)
        else if (!j.steps.length && !j.answered) spillFronted(activeDevice, false)      // an older bridge, or none that can
        else if (!j.steps.length) {                                // it won't: say so, and keep what is known
            spillJob = null
            try { bridgeMsg(activeDevice, 0x1A, ascii('spill: nothing changed by ' + j.did + (j.shown === null ? ' (and Cubase does not say)' : ''), 120)) } catch (e) { oops('spill.log', e) }
            spillSay(activeDevice, 2, j.back ? '' : j.track)
            return
        } else spillPress(activeDevice)
    } else if (sent && j.shown === null && t - (j.woke || 0) >= 150) { wake(activeDevice, j.wakes++); j.woke = t }
    bridgeMsg(activeDevice, 0x37, [TOKEN_SPILL])
}
// from the poll: other channels shown again in Cubase itself: not spilled any more. Whether the track is among those
// left says nothing (Cubase may hide it), nor does a list that is still changing
var spillLast = ''
function spillPoll(activeDevice) {
    var now = spillNow(), still = now === spillLast, top = spills[spills.length - 1]
    spillLast = now
    if (spillJob || bankJob || !top || !still) return
    for (var n = spills.length - 1; n >= 0; n--) if (spills[n].before === now && spillBefore(spills[n])) { spills.length = n; spillTell(activeDevice); return }
    var names = now.split('\n')
    if (!top.set) { top.set = names; return }
    for (var k = 0; k < names.length; k++) if (names[k] && top.set.indexOf(names[k]) < 0) { spills = []; spillTell(activeDevice); return }
}
function ownSpill(activeDevice) { spill(activeDevice, 127) }       // the key's (own_commands.js)
