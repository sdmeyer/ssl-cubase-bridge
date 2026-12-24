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
