// Community_UC1_Bridge.js  v0.10.24
// Cubase MIDI Remote script for the SSL UC1, through ssl_bridge.py.
// Not affiliated with Solid State Logic or Steinberg.
//
// The UC1 follows the selected track's inserts:
//   - Channel strip section: the first EQ or channel strip (SSL, bx_console,
//     API Vision, Pultecs, Slate, Pulsar, X-DynEQ, ...).
//   - Bus compressor section: the first compressor (1176s, LA-2As, Distressor,
//     API 2500, Bus Compressor 2, Slate, ...).
// Opening a plug-in from the UF8 slot keys points its section at that plug-in.
// SSL plug-ins use exact knob maps; others are mapped by what their controls
// are called (see PluginRoles). Reverbs, delays and other effects stay on the
// UF8. With no EQ or compressor on the track, the knobs drive Cubase's own
// channel strip (Pre filters + gain, EQ, volume, phase).
//
// Learn mode (UF8 QUICK 1): touch a control in the plug-in window, then turn
// the UC1 knob it should go on. SHIFT (UF1) + turn: that knob back to
// automatic. Learned maps are kept by the bridge (maps.json) for every project.
//
// Install: ~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/Community/UC1_Bridge/
// Built from cubase/src/UC1/ by tools/build_scripts.py: edit the parts there, not this file.
// Wire protocol: bridge/protocol/commands.py (SysEx), bridge/surfaces/uc1.py (plain MIDI)
//
// SSL knob-to-parameter tables are generated from Rea-Sixty's UC1PluginMap.cpp
// and its plug-in parameter dumps (MIT, (c) 2026 Frank Acklin).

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

var deviceDriver = midiremote_api.makeDeviceDriver('Community', 'UC1 Bridge', 'PoC')
var midiInput = deviceDriver.mPorts.makeMidiInput('UC1 Bridge')
var midiOutput = deviceDriver.mPorts.makeMidiOutput('UC1 Bridge')
deviceDriver.makeDetectionUnit().detectPortPair(midiInput, midiOutput)
    .expectInputNameEquals('UC1 Bridge')
    .expectOutputNameEquals('UC1 Bridge')

var surface = deviceDriver.mSurface
var CH_KNOB = 0, CH_BUTTON = 1, CH_PULSE = 2
var DEV = 0x43

var BTN_CHANNEL_IN = 0x1E, BTN_BC_IN = 0x0C, BTN_FINE = 0x1F
var BTN_SOLO = 0x1C, BTN_CUT = 0x1D, BTN_SOLO_CLEAR = 0x1B, BTN_POLARITY = 0x19
var PLUGIN_KEYS = [0x08, 0x09, 0x0A, 0x0B, 0x14, 0x15, 0x16, 0x17, 0x18, 0x1A]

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
function ascii(text, max) {
    var out = [], s = text ? String(text) : ''
    for (var i = 0; i < s.length && out.length < max; i++) {
        var c = s.charCodeAt(i)
        out.push(c >= 32 && c < 127 ? c : 63)
    }
    return out
}
function now() { return new Date().getTime() }

// ------------------------------------------------------------ painting helpers

function ring(activeDevice, k, value, dim) {
    var v = Math.max(0, Math.min(16383, Math.round(value * 16383)))
    send(activeDevice, 'r' + k, sysex(0x03, [k, v >> 7, v & 0x7F, dim ? 1 : 0]))
}
function ringOff(activeDevice, k) {
    send(activeDevice, 'r' + k, sysex(0x0B, [k]))
}
function readout(activeDevice, k, label, value) {
    var sec = isBcKnob(k) ? 1 : 0
    midiOutput.sendMidi(activeDevice, sysex(0x04, [sec].concat(ascii(label, 20), [9], ascii(value, 10))))
}
function led(activeDevice, b, state) {   // 0 off, 1 on, 2 dim
    send(activeDevice, 'l' + b, sysex(0x08, [b, state]))
}

// ------------------------------------------------------------ surface

var knobs = {}
for (var i = 0; i < KNOB_IDS.length; i++) {
    var k = KNOB_IDS[i]
    var kn = surface.makeKnob((i % 10) * 2, Math.floor(i / 10) * 2, 2, 2)
    kn.mSurfaceValue.mMidiBinding.setInputPort(midiInput)
        .bindToControlChange(CH_KNOB, k).setTypeRelativeSignedBit()
    knobs[k] = kn
}
var buttons = {}
for (var b = 0x08; b <= 0x1F; b++) {
    if (b === 0x0D) continue
    var bt = surface.makeButton(20 + ((b - 8) % 6) * 2, Math.floor((b - 8) / 6), 2, 1)
    bt.mSurfaceValue.mMidiBinding.setInputPort(midiInput).setOutputPort(midiOutput)
        .bindToNote(CH_BUTTON, b)
    buttons[b] = bt
}
var pulses = []
for (var p = 0; p < 8; p++) {      // 0-3 the two encoders; 4-7 TRANSPORT mode: play, stop, nudge < >
    var pb = surface.makeButton(20 + p, 6, 1, 1)
    pb.mSurfaceValue.mMidiBinding.setInputPort(midiInput).bindToNote(CH_PULSE, p)
    pulses.push(pb)
}
var meterVar = surface.makeCustomValueVariable('uc1Meter')

// ------------------------------------------------------------ mapping

var page = deviceDriver.mMapping.makePage('UC1')
var host = page.mHostAccess
var sel = host.mTrackSelection.mMixerChannel
var area = page.makeSubPageArea('Mode')
var subSSL = area.makeSubPage('SSL plug-in')
var subCubase = area.makeSubPage('Cubase channel')
var mode = 'SSL'
var cubeHeld = false        // the app's Mixer has the selected track's Cubase CS open: the knobs stay on Cubase's channel
var gMapping = null
var fine = false
var lastTurn = { k: -1, t: 0 }

// track-level keys, any mode
page.makeValueBinding(buttons[BTN_SOLO].mSurfaceValue, sel.mValue.mSolo).setTypeToggle()
bindSoloMute()
var soloVar = surface.makeCustomValueVariable('uc1Solo')      // SHIFT + SOLO: this track soloed
page.makeValueBinding(soloVar, sel.mValue.mSolo)
page.makeValueBinding(buttons[BTN_CUT].mSurfaceValue, sel.mValue.mMute).setTypeToggle()
try { page.makeCommandBinding(buttons[BTN_SOLO_CLEAR].mSurfaceValue, 'Edit', 'Deactivate All Solo') } catch (e) { oops('mapping.load', e) }
page.makeActionBinding(pulses[0].mSurfaceValue, host.mTrackSelection.mAction.mPrevTrack)
page.makeActionBinding(pulses[1].mSurfaceValue, host.mTrackSelection.mAction.mNextTrack)
page.makeValueBinding(pulses[4].mSurfaceValue, host.mTransport.mValue.mStart).setTypeToggle()
page.makeValueBinding(pulses[5].mSurfaceValue, host.mTransport.mValue.mStop)
try { page.makeCommandBinding(pulses[6].mSurfaceValue, 'Transport', 'Nudge Cursor Left') } catch (e) { oops('mapping.load.2', e) }
try { page.makeCommandBinding(pulses[7].mSurfaceValue, 'Transport', 'Nudge Cursor Right') } catch (e) { oops('mapping.load.3', e) }
if (sel.mValue.mVUMeter) page.makeValueBinding(meterVar, sel.mValue.mVUMeter)

// Cubase-channel fallback
var pf = sel.mPreFilter, eq = sel.mChannelEQ
var cubaseKnobs = {}
function fb(k, hostValue, label) {
    if (!hostValue) return
    page.makeValueBinding(knobs[k].mSurfaceValue, hostValue).setSubPage(subCubase)
    cubaseKnobs[k] = label
}
if (pf) {
    fb(0, pf.mHighCutFreq, 'High Cut')
    fb(1, pf.mLowCutFreq, 'Low Cut')
    fb(12, pf.mGain, 'Pre Gain')
    if (pf.mPhaseSwitch)
        page.makeValueBinding(buttons[BTN_POLARITY].mSurfaceValue, pf.mPhaseSwitch)
            .setTypeToggle().setSubPage(subCubase)
}
if (eq) {
    fb(2, eq.mBand4.mGain, 'EQ4 Gain'); fb(3, eq.mBand4.mFreq, 'EQ4 Freq')
    fb(4, eq.mBand3.mGain, 'EQ3 Gain'); fb(5, eq.mBand3.mFreq, 'EQ3 Freq'); fb(6, eq.mBand3.mQ, 'EQ3 Q')
    fb(7, eq.mBand2.mGain, 'EQ2 Gain'); fb(8, eq.mBand2.mFreq, 'EQ2 Freq'); fb(9, eq.mBand2.mQ, 'EQ2 Q')
    fb(10, eq.mBand1.mFreq, 'EQ1 Freq'); fb(11, eq.mBand1.mGain, 'EQ1 Gain')
}
fb(22, sel.mValue.mVolume, 'Volume')

function wireFallbackDisplay(k) {
    knobs[k].mSurfaceValue.mOnProcessValueChange = function (activeDevice, value) {
        if (mode === 'Cubase' && cubaseKnobs[k]) ring(activeDevice, k, value, false)
    }
    knobs[k].mSurfaceValue.mOnDisplayValueChange = function (activeDevice, value, units) {
        if (mode !== 'Cubase' || !cubaseKnobs[k]) return
        if (lastTurn.k === k && now() - lastTurn.t < 1500)
            readout(activeDevice, k, cubaseKnobs[k], String(value) + (units ? ' ' + units : ''))
    }
}
for (var w = 0; w < KNOB_IDS.length; w++) wireFallbackDisplay(KNOB_IDS[w])

// ------------------------------------------------------------ plug-ins via direct access

// Created on page activation, never at load time: makeDirectAccess during script
// load makes Cubase log "DukValue is uninitialized".
var da = null
// found.cs / found.bc: { obj, slot, name, short, knob: {k: tag}, label: {k: text},
//   key: {b: tag}, keyName: {b: title}, byObj, byTag, invert: {k: 1}, exact }
var found = { cs: null, bc: null }
var dyn = {}                 // Cubase mode: knob -> Cubase's own gate and compressor (PluginRoles.stripDynamics)
var focusSlot = 0            // insert slot opened from the UF8 or the app just now, 0 = none
var focus = { cs: 0, bc: 0 } // ... and the one each section is on since: opening a compressor leaves the channel strip where it is
var classCache = {}          // obj id -> { name, kind, ... }
var lastInserts = []         // the selected track's inserts, last scan
var learnOn = false, shiftHeld = false
var pending = null           // { ins, tag, title, t }: the plug-in control touched last
var lastOwnWrite = 0



function classifyInsert(am, ins, d) {
    d = d || da
    var ck = (d === da ? '' : 'bc:') + ins.obj
    var c = classCache[ck]
    if (c && c.name === ins.name) return c
    var params = PluginRoles.params(d, am, ins.obj)
    c = exactMap(ins.name, params)
    if (!c) {
        var r = PluginRoles.classify(ins.name, params)
        c = { kind: r.kind, short: shortName(ins.name), knob: {}, label: {}, key: {}, keyName: {}, invert: r.invert || {}, exact: false, bypassTag: -1 }
        if (r.knob) for (var k in r.knob) {
            c.knob[k] = r.knob[k].tag
            c.label[k] = PluginRoles.label(r.knob[k].title, { knob: parseInt(k, 10) })
        }
    }
    c.name = ins.name
    classCache[ck] = c
    return c
}

function copy(o) { var r = {}; for (var k in o) r[k] = o[k]; return r }

// the knobs this plug-in has been taught (UF8 QUICK 1)
function learnedKind(ins, kind) {
    if (kind === 'cs' || kind === 'bc') return kind
    var L = PluginRoles.learnedFor(ins.cid, 'uc1'), any = false
    if (L.kind) return L.kind.title                    // set in the app: cs, bc or none
    for (var k in L) { if (k.charAt(0) === 'b') continue; any = true; if (isBcKnob(parseInt(k, 10))) return 'bc' }
    return any ? 'cs' : kind
}

function entryFor(ins, c, d) {
    var e = { da: d || da, obj: ins.obj, slotObj: ins.slotObj, slot: ins.slot, name: ins.name, short: c.short, knob: copy(c.knob), label: copy(c.label),
              key: copy(c.key), keyName: copy(c.keyName), invert: copy(c.invert), exact: c.exact, polarity: c.polarity, cid: ins.cid }
    var L = PluginRoles.learnedFor(ins.cid, 'uc1')
    for (var k in L) {
        if (k === 'kind') continue
        if (k.charAt(0) === 'b') { e.key[k.slice(1)] = L[k].tag; e.keyName[k.slice(1)] = L[k].title; continue }   // a key (set in the app)
        e.knob[k] = L[k].tag; e.label[k] = PluginRoles.label(L[k].title); delete e.invert[k]
    }
    // SSL plug-ins: their own bypass parameter. Others: the Cubase insert slot's bypass.
    if (c.bypassTag >= 0) { e.byObj = ins.obj; e.byTag = c.bypassTag }
    else { e.byObj = ins.slotObj; e.byTag = PluginRoles.TAG_SLOT_BYPASS }
    return e
}

function findPlugins(am) {
    found = { cs: null, bc: null }
    dyn = {}
    if (!da) return
    try { dyn = PluginRoles.stripDynamics(da, am) } catch (e) { oops('direct_access.stripDynamics', e) }
    var list
    try { list = PluginRoles.inserts(da, am) } catch (e) { return }
    lastInserts = list
    var focused = { cs: null, bc: null }
    if (focusSlot) for (var f = 0; f < list.length; f++) if (list[f].slot === focusSlot) try {
        var fk = learnedKind(list[f], classifyInsert(am, list[f]).kind)
        if (fk === 'cs' || fk === 'bc') focus[fk] = focusSlot
    } catch (e0) { oops('direct_access.focus', e0) }
    focusSlot = 0
    for (var i = 0; i < list.length; i++) {
        var c
        try { c = classifyInsert(am, list[i]) } catch (e2) { continue }
        var kind = learnedKind(list[i], c.kind)
        if (kind !== 'cs' && kind !== 'bc') continue
        var e = entryFor(list[i], c)
        if (!found[kind]) found[kind] = e
        if (list[i].slot === focus[kind]) focused[kind] = e
    }
    if (focused.cs) found.cs = focused.cs
    if (focused.bc) found.bc = focused.bc
    if (bcLock) found.bc = bcLock.here ? bcFind(am) : null    // the BUS COMP encoder's choice
}

// ---- the bus compressor section on another track (BUS COMP encoder, chosen on the bridge)
// A one-channel bank over the whole MixConsole is stepped to that track (the bridge polls,
// SysEx 27, while it looks); its own Direct Access then reaches the bus compressor there.
var bcZone = host.mMixConsole.makeMixerBankZone('UC1 Bus Comp')
var bcCh = bcZone.makeMixerBankChannel()
var bcLeftVar = surface.makeCustomValueVariable('uc1BcLeft')
var bcRightVar = surface.makeCustomValueVariable('uc1BcRight')
page.makeActionBinding(bcLeftVar, bcZone.mAction.mShiftLeft)
page.makeActionBinding(bcRightVar, bcZone.mAction.mShiftRight)
var bcLock = null           // { name, hint, here, tries, dir, lastIdx }
var bcTitle = '', bcda = null
function bcLog(t) { try { console.log('UC1 bus comp: ' + t) } catch (e) { } }
function pressVar(activeDevice, v) { v.setProcessValue(activeDevice, 1); v.setProcessValue(activeDevice, 0) }
function normName(s) { return String(s || '').replace(/[^\x20-\x7e]/g, '').trim().toLowerCase() }
function sameName(a, b) {
    a = normName(a); b = normName(b)
    return !!a && (a === b || (b.length >= 24 && a.indexOf(b) === 0) || (a.length >= 24 && b.indexOf(a) === 0))
}
function bcAccess(am) {
    if (bcda === null) {
        try { bcda = host.makeDirectAccess(bcCh) } catch (e) { bcda = false }
        try { if (bcda && bcda.activate) bcda.activate(am) } catch (e) { oops('bus_comp.bcAccess', e) }
        if (bcda) bcda.mOnParameterChange = function (activeDevice, am2, objID, tag) {
            var e = found.bc
            if (!bcLock || !e || e.da !== bcda || (mode !== 'SSL' && !cubeHeld)) return
            if (e.obj === objID || e.byObj === objID) { if (mode === 'SSL') paintSSL(activeDevice, am2); else paintCubase(activeDevice) }
        }
    }
    return bcda || null
}
function bcFind(am) {
    var d = bcAccess(am), list
    if (!d) return null
    try { list = PluginRoles.inserts(d, am) } catch (e) { return null }
    for (var i = 0; i < list.length; i++) {
        var c
        try { c = classifyInsert(am, list[i], d) } catch (e2) { continue }
        if (learnedKind(list[i], c.kind) === 'bc') return entryFor(list[i], c, d)
    }
    return null
}
function bcSeek(activeDevice) {
    var L = bcLock, am = gMapping
    if (!L || !am || !bcAccess(am)) return
    if (sameName(bcTitle, L.name)) {
        if (!L.here) { L.here = true; L.tries = 0; bcLog('on ' + L.name); refresh(activeDevice, am) }
        return
    }
    if (L.here) { L.here = false; refresh(activeDevice, am) }          // channels moved: look again
    if (++L.tries > 300) { bcLog('could not reach ' + L.name); bcLock = null; refresh(activeDevice, am); return }
    var idx = -1
    try { idx = bcda.getMixerChannelIndex(am, bcda.getBaseObjectID(am)) } catch (e) { oops('bus_comp.bcSeek', e) }
    if (L.hint >= 0 && L.tries <= 3 && idx >= 0 && idx !== L.hint) {   // jump near SSL's track index
        for (var n = Math.min(64, Math.abs(L.hint - idx)); n > 0; n--) pressVar(activeDevice, L.hint > idx ? bcRightVar : bcLeftVar)
        return
    }
    if (idx === L.lastIdx) L.dir = -L.dir                               // an end: turn round
    L.lastIdx = idx
    pressVar(activeDevice, L.dir > 0 ? bcRightVar : bcLeftVar)
}
bcCh.mOnTitleChange = function (activeDevice, am, title) {
    bcTitle = String(title || '')
    gMapping = am
    if (bcLock) bcSeek(activeDevice)
}

function bypassed(entry, am) {
    if (!da || !entry) return false
    try { return (entry.da || da).getParameterProcessValue(am, entry.byObj, entry.byTag) > 0.5 } catch (e) { return false }
}

function entryForKnob(k) { return isBcKnob(k) ? found.bc : found.cs }

function paintSSL(activeDevice, am) {
    var csOff = bypassed(found.cs, am), bcOff = bypassed(found.bc, am)
    var label = found.cs ? found.cs.short : (found.bc ? found.bc.short : '')
    if (found.cs && found.bc) label = found.cs.short + '+' + found.bc.short
    if (learnOn) label = 'LEARN ' + label
    send(activeDevice, 'label', sysex(0x05, ascii(label, 24)))
    for (var i = 0; i < KNOB_IDS.length; i++) {
        var k = KNOB_IDS[i], e = entryForKnob(k)
        if (e && k in e.knob) {
            var v = (e.da || da).getParameterProcessValue(am, e.obj, e.knob[k])
            ring(activeDevice, k, e.invert[k] ? 1 - v : v, isBcKnob(k) ? bcOff : csOff)
        } else ringOff(activeDevice, k)
    }
    for (var j = 0; j < PLUGIN_KEYS.length; j++) {
        var b = PLUGIN_KEYS[j]
        if (found.cs && b in found.cs.key) {
            var on = da.getParameterProcessValue(am, found.cs.obj, found.cs.key[b]) > 0.5
            led(activeDevice, b, on ? (csOff ? 2 : 1) : 0)
        } else led(activeDevice, b, 0)
    }
    led(activeDevice, BTN_CHANNEL_IN, found.cs ? (csOff ? 0 : 1) : 0)
    led(activeDevice, BTN_BC_IN, found.bc ? (bcOff ? 0 : 1) : 0)
}

function paintCubase(activeDevice) {
    send(activeDevice, 'label', sysex(0x05, ascii('Cubase', 12)))
    var bc = cubeHeld && gMapping ? found.bc : null, bcOff = bc ? bypassed(bc, gMapping) : false      // the bus compressor keeps its own section
    for (var i = 0; i < KNOB_IDS.length; i++) {
        var k = KNOB_IDS[i]
        if (cubaseKnobs[k] || dynKnob(k)) continue
        if (bc && isBcKnob(k) && k in bc.knob) {
            var v = (bc.da || da).getParameterProcessValue(gMapping, bc.obj, bc.knob[k])
            ring(activeDevice, k, bc.invert[k] ? 1 - v : v, bcOff)
        } else ringOff(activeDevice, k)
    }
    for (var j = 0; j < PLUGIN_KEYS.length; j++) led(activeDevice, PLUGIN_KEYS[j], 0)
    led(activeDevice, BTN_CHANNEL_IN, 0)
    paintDyn(activeDevice)
    led(activeDevice, BTN_BC_IN, bc ? (bcOff ? 0 : 1) : dynKnob(18) && !dynOff(dyn[18]) ? 1 : 0)
}

var trackName = ''
function refresh(activeDevice, am) {
    gMapping = am
    findPlugins(am)
    send(activeDevice, 'bcname', sysex(0x0A, found.bc ? ascii(bcLock ? bcTitle : trackName, 24) : []))
    send(activeDevice, 'csplug', sysex(0x0C, found.cs && !cubeHeld ? ascii(found.cs.name, 48) : []))
    send(activeDevice, 'bcplug', sysex(0x0D, found.bc ? ascii(found.bc.name, 48) : []))
    if (da) try {
        var idx = da.getMixerChannelIndex(am, da.getBaseObjectID(am)) + 1
        send(activeDevice, 'num', sysex(0x09, [(idx >> 7) & 0x7F, idx & 0x7F]))
    } catch (e) { oops('bus_comp.refresh', e) }
    if (!cubeHeld && (found.cs || found.bc)) {
        if (mode !== 'SSL') subSSL.mAction.mActivate.trigger(am)
        mode = 'SSL'
        paintSSL(activeDevice, am)
    } else {
        if (mode !== 'Cubase') subCubase.mAction.mActivate.trigger(am)
        mode = 'Cubase'
        paintCubase(activeDevice)
    }
}

subSSL.mOnActivate = function (activeDevice, am) { mode = 'SSL' }
subCubase.mOnActivate = function (activeDevice, am) { mode = 'Cubase'; paintCubase(activeDevice) }

page.mOnActivate = function (activeDevice, am) {
    gMapping = am
    midiOutput.sendMidi(activeDevice, sysex(0x7E, ascii(SCRIPT_ID, 16)))      // which build this is
    midiOutput.sendMidi(activeDevice, sysex(0x46, []))     // learned maps, please
    ensureDirectAccess(am)
    refresh(activeDevice, am)
    led(activeDevice, BTN_FINE, fine ? 1 : 0)
}

sel.mOnTitleChange = function (activeDevice, am, title) {
    if (title !== trackName) { focusSlot = 0; focus = { cs: 0, bc: 0 } }      // a new track: forget the UF8's slot
    trackName = title
    send(activeDevice, 'csname', sysex(0x01, ascii(title, 24)))
    refresh(activeDevice, am)
}
sel.mOnColorChange = function (activeDevice, am, r, g, bb, a, isActive) {
    send(activeDevice, 'col', sysex(0x02,
        [Math.round(r * 127), Math.round(g * 127), Math.round(bb * 127), isActive ? 1 : 0]))
}
// Cubase's channel meter value is treated as linear amplitude (1.0 = 0 dBFS,
// 0.5 = -6 dB). v0.10.3 and earlier drew it as if it were already dB, which
// read low by more and more as the level dropped (-3 dB showed as -17.5).
// The bridge's meter scale is 0-127 = -60..0 dB.
var meterLogUntil = 0, meterLogMax = 0, meterLogAt = 0
meterVar.mOnProcessValueChange = function (activeDevice, value) {
    var db = value > 0 ? 20 * Math.log(value) / Math.LN10 : -120
    var v = Math.max(0, Math.min(127, Math.round((db + 60) / 60 * 127)))
    var t = new Date().getTime()                     // first 30 s: raw peaks to the console
    if (!meterLogUntil) meterLogUntil = t + 30000
    if (t < meterLogUntil) {
        meterLogMax = Math.max(meterLogMax, value)
        if (t - meterLogAt > 2000) {
            meterLogAt = t
            try { console.log('UC1 meter: raw peak ' + meterLogMax.toFixed(4) + ' = ' + (meterLogMax > 0 ? (20 * Math.log(meterLogMax) / Math.LN10).toFixed(1) : '-inf') + ' dB if amplitude') } catch (e) { oops('bus_comp.meterVar.mOnProcessValueChange', e) }
            meterLogMax = 0
        }
    }
    if (activeDevice.getState('m') === String(v)) return
    activeDevice.setState('m', String(v))
    midiOutput.sendMidi(activeDevice, sysex(0x06, [0, v]))
}

function wireDirectAccess() {
    da.mOnParameterChange = function (activeDevice, am, objID, tag) {
        gMapping = am
        if (learnOn && now() - lastOwnWrite > 400) {         // learn: remember the control touched
            for (var li = 0; li < lastInserts.length; li++) if (lastInserts[li].obj === objID) {
                var t = ''
                try { t = String(da.getParameterTitle(am, objID, tag, 64)) } catch (e) { oops('bus_comp.da.mOnParameterChange', e) }
                pending = { ins: lastInserts[li], tag: tag, title: t, t: now() }
                readout(activeDevice, 0x12, 'LEARN: turn a knob', t)
            }
        }
        if (mode !== 'SSL') {
            for (var y in dyn) if (dyn[y].obj === objID || dyn[y].slotObj === objID) { paintCubase(activeDevice); return }
            if (cubeHeld && found.bc && found.bc.da === da && (found.bc.obj === objID || found.bc.byObj === objID)) paintCubase(activeDevice)
            return
        }
        var kinds = ['cs', 'bc']
        for (var i = 0; i < 2; i++) {
            var e = found[kinds[i]]
            if (!e || e.da !== da) continue
            if (e.byObj === objID && e.byTag === tag) { paintSSL(activeDevice, am); return }
            if (e.obj !== objID) continue
            for (var k in e.knob) if (e.knob[k] === tag) {
                var v = da.getParameterProcessValue(am, objID, tag)
                ring(activeDevice, parseInt(k, 10), e.invert[k] ? 1 - v : v, bypassed(e, am))
                return
            }
            for (var b in e.key) if (e.key[b] === tag) { paintSSL(activeDevice, am); return }
        }
    }
    var lastRefresh = 0
    da.mOnObjectChange = function (activeDevice, am, objID) {
        if (now() - lastRefresh < 300) return     // inserts changed: rescan, at most ~3x a second
        lastRefresh = now()
        refresh(activeDevice, am)
    }
    da.mOnObjectWillBeRemoved = function (activeDevice, am, objID) {
        delete classCache[objID]
        for (var y in dyn) if (dyn[y].obj === objID || dyn[y].slotObj === objID) delete dyn[y]
        if ((found.cs && found.cs.obj === objID) || (found.bc && found.bc.obj === objID)) {
            found = { cs: null, bc: null }
            mode = 'Cubase'
            subCubase.mAction.mActivate.trigger(am)
        }
    }
}

function ensureDirectAccess(am) {
    if (da) return da
    try { da = host.makeDirectAccess(sel) } catch (e) { da = null; return null }
    wireDirectAccess()
    try { if (da.activate) da.activate(am) } catch (e) { oops('bus_comp.ensureDirectAccess', e) }
    return da
}

// ------------------------------------------------------------ knob turns and key presses

function learnSend(activeDevice, fields) {
    midiOutput.sendMidi(activeDevice, sysex(0x40, PluginRoles.learnText(fields)))
}

function turn(activeDevice, k, d) {
    lastTurn = { k: k, t: now() }
    if (learnOn && gMapping) {
        if (pending && now() - pending.t < 30000) {       // put the touched control on this knob
            var ins = pending.ins
            learnSend(activeDevice, [ins.cid, ins.name, 'uc1', String(k), String(pending.tag), pending.title])
            focusSlot = ins.slot
            readout(activeDevice, k, 'Learned', PluginRoles.label(pending.title))
            pending = null
            return
        }
        if (shiftHeld) {                                    // SHIFT + turn: back to automatic
            var le = entryForKnob(k)
            if (le) learnSend(activeDevice, [le.cid, le.name, 'uc1', String(k), '-1', ''])
            return
        }
    }
    if (gMapping && dynKnob(k)) {                             // Cubase's own gate or compressor
        var y = dyn[k], dv
        lastOwnWrite = now()
        try { dv = PluginRoles.nudge(da, gMapping, y.obj, y.tag, (fine ? 0.002 : 0.01) * (y.invert ? -d : d), !fine) } catch (e2) { oops('turns_keys.dyn', e2); return }
        readout(activeDevice, k, KNOB_LABELS[k], PluginRoles.shown(da, gMapping, y.obj, y.tag))
        paintDyn(activeDevice)
        return
    }
    if ((mode !== 'SSL' && !(cubeHeld && isBcKnob(k))) || !gMapping) return
    var e = entryForKnob(k)
    if (!e || !(k in e.knob)) return
    var am = gMapping, tag = e.knob[k]
    if (e.invert[k]) d = -d
    lastOwnWrite = now()
    var ed = e.da || da
    var nv = PluginRoles.nudge(ed, am, e.obj, tag, (fine ? 0.002 : 0.01) * d, !fine)
    readout(activeDevice, k, e.label[k] || KNOB_LABELS[k], PluginRoles.shown(ed, am, e.obj, tag))
    ring(activeDevice, k, e.invert[k] ? 1 - nv : nv, bypassed(e, am))
}

// is knob k on Cubase's own dynamics now? (a bus compressor held in its section keeps it)
function dynKnob(k) { return mode === 'Cubase' && !!dyn[k] && !(cubeHeld && found.bc && isBcKnob(k)) }
function dynOff(y) {
    try { return da.getParameterProcessValue(gMapping, y.slotObj, PluginRoles.TAG_SLOT_BYPASS) > 0.5 || da.getParameterProcessValue(gMapping, y.slotObj, 4098) < 0.5 } catch (e) { return false }
}
function paintDyn(activeDevice) {
    if (!da || !gMapping) return
    for (var k in dyn) if (dynKnob(k)) try {
        var v = da.getParameterProcessValue(gMapping, dyn[k].obj, dyn[k].tag)
        ring(activeDevice, parseInt(k, 10), dyn[k].invert ? 1 - v : v, dynOff(dyn[k]))
    } catch (e) { oops('turns_keys.paintDyn', e) }
}

function toggleParam(am, obj, tag, name, d) {
    d = d || da
    var v = d.getParameterProcessValue(am, obj, tag)
    var nv = /colou?r/i.test(name || '') ? (v > 0.75 ? 0 : v + 0.5) : (v > 0.5 ? 0 : 1)
    d.setParameterProcessValue(am, obj, tag, nv)
    return d.getParameterProcessValue(am, obj, tag)
}

function press(activeDevice, b) {
    if (b === BTN_FINE) {
        fine = !fine
        led(activeDevice, BTN_FINE, fine ? 1 : 0)
        return
    }
    if (cubeHeld && mode !== 'SSL' && b === BTN_BC_IN && gMapping && found.bc) {
        lastOwnWrite = now()
        toggleParam(gMapping, found.bc.byObj, found.bc.byTag, '', found.bc.da)
        paintCubase(activeDevice)
        return
    }
    if (mode === 'Cubase' && b === BTN_BC_IN && gMapping && dynKnob(18)) {      // the compressor on / off
        lastOwnWrite = now()
        toggleParam(gMapping, dyn[18].slotObj, PluginRoles.TAG_SLOT_BYPASS, '')
        paintCubase(activeDevice)
        return
    }
    if (mode !== 'SSL' || !gMapping) return
    var am = gMapping
    lastOwnWrite = now()
    if (b === BTN_CHANNEL_IN && found.cs) {
        toggleParam(am, found.cs.byObj, found.cs.byTag, '')
        paintSSL(activeDevice, am)
    } else if (b === BTN_BC_IN && found.bc) {
        toggleParam(am, found.bc.byObj, found.bc.byTag, '', found.bc.da)
        paintSSL(activeDevice, am)
    } else if (b === BTN_POLARITY && found.cs && found.cs.polarity !== undefined) {
        led(activeDevice, BTN_POLARITY, toggleParam(am, found.cs.obj, found.cs.polarity, '') > 0.5 ? 1 : 0)
    } else if (found.cs && b in found.cs.key) {
        toggleParam(am, found.cs.obj, found.cs.key[b], found.cs.keyName[b])
        paintSSL(activeDevice, am)
    }
}


// ------------------------------------------------------------ central panel: EXTENDED FUNCTIONS and ROUTING
// The bridge draws these screens; the script reads and writes the parameters.
// SSL 360's own EXT FUNCS list for its strips, in SSL's order (Rea-Sixty read it
// off the wire for 4K B / E / G, Channel Strip 2 and the Harrison 32C). One merged
// list: each strip shows the entries it has. kind 1 / 2 = A/B and HQ, which are
// not host parameters: the bridge switches those through SSL 360 Core.
var EXT_SSL = [
    ['COMP MIX', 'Mix', /^compressor mix$/],
    ['PRE', 'Pre', /^pre( in)?$|^saturator in$/],
    ['MIC', 'Mic', /^mic$|^saturator drive$/],
    ['IMPED IN', 'Impedance Circuit', /^impedance in$/],
    ['IMPEDANCE', 'Impedance', /^impedance$/],
    ['FILT IN', 'Filters', /^filters in$|^eq filters in$/],
    ['EQ SOLO', 'Equalizer Solo', /^equalizer solo$/],
    ['EQ ONLY', 'Equalizer In', /^equalizer in$/],
    ['COMP SOLO', 'Compressor Solo', /^compressor solo$/],
    ['CMP ONLY', 'Compressor In', /^compressor in$/],
    ['COMP GAIN', 'Compressor Makeup', /^compressor makeup$/],
    ['CMP EM IN', 'Comp Emphasis In', /^comp emphasis in$/],
    ['COMP EMPH', 'Comp Emphasis Freq', /^comp emphasis freq$/],
    ['CM SC SRC', 'Comp SC Source', /^comp sc source$/],
    ['GATE SOLO', 'Gate Solo', /^gate solo$/],
    ['GATE ONLY', 'Gate In', /^gate in$/],
    ['GTSCFLIN', 'Gate SC Filter In', /^gate sc filter in$/],
    ['GTSC FREQ', 'Gate SC Filter Freq', /^gate sc filter freq$/],
    ['HYST/KNEE', 'Gate Hysteresis', /^gate hysteresis$/],
    ['GT SC LST', 'Gate SC Listen', /^gate sc listen$/],
    ['GT SC SRC', 'Gate SC Source', /^gate sc source$/],
    ['PAN', 'Pan', /^pan$/],
    ['WIDTH', 'Width', /^width$/],
    ['OUT TRIM', 'Out Trim', /^output trim$/],
    ['A/B', 'A/B', null, 1],
    ['HQ', 'HQ Mode', /^hq$/, 2],
    ['ANLG VCA', 'Analogue', /^analogue vca$/],
    ['WIDTH MD', 'Width Mode', /^width mode$/],
    ['WIDTH FQ', 'Width Freq', /^width frequency$/],
    ['AUTO MKP', 'Auto Makeup', /^compressor auto make-?up$/],
    ['MKP OFST', 'Auto Makeup Offset', /^compressor auto make-?up offset$/]
]
var SSL_FAMILY = /^ssl |32classic/i
var EXT_SKIP = /meter|reduction|groupsense|^unused$|^lock |^bypass$|^midi |^vst|^param \d|fader level/i
var extItems = []

// [{ tag (-1 = none), short, long, kind 0 param / 1 A/B / 2 HQ }]
function buildExt(am) {
    var e = found.cs, out = []
    if (!da || !e) return out
    var ps = PluginRoles.params(da, am, e.obj), byTitle = {}
    for (var i = 0; i < ps.length; i++) byTitle[lower(ps[i].title)] = ps[i]
    function find(re) { for (var t in byTitle) if (re.test(t)) return byTitle[t]; return null }
    if (SSL_FAMILY.test(e.name)) {
        for (var j = 0; j < EXT_SSL.length; j++) {
            var x = EXT_SSL[j], hit = x[2] ? find(x[2]) : null
            if (hit) out.push({ tag: hit.tag, short: x[0], long: x[1], kind: 0 })
            else if (x[3]) out.push({ tag: -1, short: x[0], long: x[1], kind: x[3] })
        }
        return out
    }
    // any other strip: its controls that are not on a knob or key
    var used = {}
    for (var k in e.knob) used[e.knob[k]] = 1
    for (var b in e.key) used[e.key[b]] = 1
    if (e.byObj === e.obj) used[e.byTag] = 1
    for (var n = 0; n < ps.length && out.length < 48; n++) {
        if (used[ps[n].tag] || EXT_SKIP.test(ps[n].title)) continue
        out.push({ tag: ps[n].tag, short: PluginRoles.label(ps[n].title), long: ps[n].title, kind: 0 })
    }
    return out
}

function sendExtList(activeDevice) {
    var d = [extItems.length]
    for (var i = 0; i < extItems.length; i++) {
        var it = extItems[i], sh = ascii(it.short, 14), lg = ascii(it.long, 24)
        d = d.concat([it.kind, sh.length], sh, [lg.length], lg)
    }
    midiOutput.sendMidi(activeDevice, sysex(0x30, d))
}

function sendExtValue(activeDevice, am, idx) {
    var it = extItems[idx]
    if (!it || it.tag < 0 || !found.cs) return
    var v = 0, txt = ''
    try { v = da.getParameterProcessValue(am, found.cs.obj, it.tag) } catch (e) { oops('central_panel.sendExtValue', e) }
    txt = PluginRoles.shown(da, am, found.cs.obj, it.tag)
    var w = Math.max(0, Math.min(16383, Math.round(v * 16383)))
    midiOutput.sendMidi(activeDevice, sysex(0x31, [idx, w >> 7, w & 0x7F].concat(ascii(txt, 12))))
}

// SSL's ten process orders: Filters to Input, Filters to S/C, EQ to S/C, Dynamics Pre-EQ.
// Each has a 'b' variant with the external side-chain in (20 positions).
var ROUTE = [[1, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 1], [1, 0, 0, 1], [1, 1, 0, 1],
             [1, 0, 1, 0], [1, 1, 0, 0], [1, 1, 1, 0], [0, 0, 1, 0], [0, 1, 1, 1]]
var ROUTE_TITLES = ['filters to input', 'filters to s/c', 'eq to s/c', 'dynamics pre-eq', 'external s/c']

function routeTags(am) {
    var ps = PluginRoles.params(da, am, found.cs.obj), t = {}, out = []
    for (var i = 0; i < ps.length; i++) t[lower(ps[i].title)] = ps[i].tag
    for (var j = 0; j < ROUTE_TITLES.length; j++) out.push(ROUTE_TITLES[j] in t ? t[ROUTE_TITLES[j]] : -1)
    out.routing = 'routing' in t ? t['routing'] : -1             // Harrison 32C: one Routing switch
    return out
}

// d = 0: just report. Reply 0x32 kind hi lo <text>: kind 1 = order byte, 2 = text only, 0 = nothing to route
function routing(activeDevice, am, d) {
    if (!da || !found.cs) { midiOutput.sendMidi(activeDevice, sysex(0x32, [0, 0, 0])); return }
    var tags = routeTags(am), obj = found.cs.obj
    if (tags.routing >= 0 && tags[0] < 0) {
        if (d) { lastOwnWrite = now(); PluginRoles.nudge(da, am, obj, tags.routing, d > 0 ? 0.01 : -0.01, true) }
        midiOutput.sendMidi(activeDevice, sysex(0x32, [2, 0, 0].concat(ascii(PluginRoles.shown(da, am, obj, tags.routing), 20))))
        return
    }
    if (tags[0] < 0 || tags[3] < 0) { midiOutput.sendMidi(activeDevice, sysex(0x32, [0, 0, 0])); return }
    function on(i) { try { return tags[i] >= 0 && da.getParameterProcessValue(am, obj, tags[i]) >= 0.5 ? 1 : 0 } catch (e) { return 0 } }
    var cur = [on(0), on(1), on(2), on(3)], ext = on(4), at = 0
    for (var r = 0; r < ROUTE.length; r++)
        if (ROUTE[r].join() === cur.join()) { at = r; break }
    var pos = at * 2 + ext
    if (d) {
        pos = ((pos + d) % 20 + 20) % 20
        at = Math.floor(pos / 2); ext = pos % 2
        lastOwnWrite = now()
        var want = ROUTE[at].concat([ext])
        for (var k = 0; k < 5; k++) if (tags[k] >= 0) try { da.setParameterProcessValue(am, obj, tags[k], want[k]) } catch (e2) { oops('central_panel.on', e2) }
    }
    var ob = (at + 1) | (ext ? 0x80 : 0)
    var txt = 'Order ' + (at + 1) + (ext ? 'b' : '')
    midiOutput.sendMidi(activeDevice, sysex(0x32, [1, ob >> 7, ob & 0x7F].concat(ascii(txt, 20))))
}

// 360 key: the channel strip's window; magnifier: the bus compressor's
function toggleEditor(am, e) {
    if (!e || e.slotObj === undefined) return
    try {
        var t = PluginRoles.TAG_SLOT_EDIT
        var d = e.da || da
        d.setParameterProcessValue(am, e.slotObj, t, d.getParameterProcessValue(am, e.slotObj, t) > 0.5 ? 0 : 1)
    } catch (err) { oops('central_panel.toggleEditor', err) }
}

midiInput.mOnSysex = function (activeDevice, message) {
    if (message.length < 6 || message[1] !== 0x7D || message[2] !== 0x55 || message[3] !== DEV) return
    var cmd = message[4]
    if (cmd === 0x7F) {
        midiOutput.sendMidi(activeDevice, sysex(0x7E, ascii(SCRIPT_ID, 16)))   // which build this is
        for (var i = 0; i < cacheKeys.length; i++) midiOutput.sendMidi(activeDevice, cache[cacheKeys[i]])
        midiOutput.sendMidi(activeDevice, sysex(0x46, []))
    } else if (cmd === 0x7D) {                           // diagnostics: the errors caught so far
        for (var oi = 0, or = oopsRows(); oi < or.length; oi++) midiOutput.sendMidi(activeDevice, sysex(0x7D, ascii(or[oi], 90)))
    } else if (cmd === 0x26 && message.length >= 8) {   // BUS COMP encoder: stay on this track's bus comp
        if (!message[5]) { bcLock = null; bcLog('follows the selected track') }
        else {
            var nm = ''
            for (var ci = 8; ci < message.length - 1; ci++) nm += String.fromCharCode(message[ci])
            bcLock = { name: nm, hint: ((message[6] << 7) | message[7]) - 1, here: false, tries: 0, dir: 1, lastIdx: -2 }
            bcLog('looking for ' + nm)
            if (gMapping) bcSeek(activeDevice)
        }
        if (gMapping) refresh(activeDevice, gMapping)
    } else if (cmd === 0x27) {                           // the bridge's poll while one is chosen
        if (bcLock && gMapping) bcSeek(activeDevice)
    } else if (cmd === 0x10 && message.length >= 8) {
        turn(activeDevice, message[5], message[6] - 64)
    } else if (cmd === 0x11 && message.length >= 8 && message[6] === 1) {
        press(activeDevice, message[5])
    } else if (cmd === 0x16 && message.length >= 7) {    // SHIFT + SOLO / CUT (services/solo_mute.py)
        soloMute(activeDevice, message[5], soloVar)
    } else if (cmd === 0x13 && message.length >= 7) {
        shiftHeld = message[5] === 1                     // SHIFT on the UF1 (relayed)
    } else if (cmd === 0x45 && message.length >= 7) {
        learnOn = message[5] === 1                       // learn mode, from the UF8
        pending = null
        if (gMapping) refresh(activeDevice, gMapping)
        if (learnOn) readout(activeDevice, 0x12, 'LEARN', 'touch a control')
    } else if (cmd === 0x41 || cmd === 0x43 || cmd === 0x44) {
        if (PluginRoles.learnedMessage(cmd, message.slice(5, message.length - 1)) && gMapping)
            refresh(activeDevice, gMapping)              // learned maps changed
    } else if (cmd === 0x21) {                           // EXT FUNCS: the list, please
        if (gMapping) extItems = buildExt(gMapping)
        sendExtList(activeDevice)
    } else if (cmd === 0x22 && message.length >= 9 && gMapping) {   // EXT FUNCS: move item idx
        var it = extItems[message[5]]
        if (it && it.tag >= 0 && found.cs) {
            lastOwnWrite = now()
            PluginRoles.nudge(da, gMapping, found.cs.obj, it.tag, (message[7] ? 0.002 : 0.01) * (message[6] - 64), !message[7])
        }
        sendExtValue(activeDevice, gMapping, message[5])
    } else if (cmd === 0x23 && message.length >= 7 && gMapping) {   // EXT FUNCS: value of item idx
        sendExtValue(activeDevice, gMapping, message[5])
    } else if (cmd === 0x24 && message.length >= 7 && gMapping) {   // ROUTING: step (64 = just report)
        routing(activeDevice, gMapping, message[5] - 64)
    } else if (cmd === 0x25 && message.length >= 7 && gMapping) {   // 360 / magnifier: plug-in windows
        toggleEditor(gMapping, message[5] ? found.bc : found.cs)
    } else if (cmd === 0x12 && message.length >= 7) {
        // the UF8 opened insert slot N (relayed by the bridge): follow it
        focusSlot = message[5]
        if (gMapping) refresh(activeDevice, gMapping)
    } else if (cmd === 0x28 && message.length >= 7) {
        // the app's Mixer opened (1) or closed (0) the selected track's Cubase CS
        var held = message[5] === 1
        if (held === cubeHeld) return
        cubeHeld = held
        if (gMapping) refresh(activeDevice, gMapping)
    }
}
