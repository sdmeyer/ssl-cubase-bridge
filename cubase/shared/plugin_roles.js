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
