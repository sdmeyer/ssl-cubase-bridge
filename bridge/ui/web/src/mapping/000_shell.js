// Mapping pages (mapping.html), beside the controllers view; the sections follow the UF8's
// layers: DAW Control (#keys, #softkeys, #plugins), Instruments, MIDI CC.
//   #keys         Key Mapping: the UF8's and UF1's key colours and commands -> settings.json
//                 (surfaces); keys.js, with the UF8's soft-key banks and the UF1's USER 1-3 modes
//                 (surfaces.uf8.banks, user_keys) from softkeys.js (#softkeys comes here)
//   #plugins      what each insert plug-in puts on the UC1 and the UF8's V-Pots, and how the UF1
//                 draws it as an EQ                             -> maps.json (uc1, eq)
//   #instruments  what each instrument plug-in puts on the UF8 on LAYER 2 (five pages x 8 faders,
//                 8 V-Pots, 8 soft keys)                       -> instrument_maps.json
//   #midicc       the UF8's LAYER 3 MIDI CC controls          -> settings.json (orchestral)
// Plug-ins can have your own name (plugin_names.json). "Rescan VST3 folders" lists the
// installed plug-ins the library has no scan of yet. Talks to the SSL Bridge app (bridge/app.py).
// Every change is saved at once; the bridge passes it to Cubase within a second.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var KINDS = ['keys', 'vpots', 'faders'];
  var KIND_NAME = { keys: 'Soft key', vpots: 'V-Pot', faders: 'Fader' };
  var KIND_SHORT = { keys: 'K', vpots: 'V', faders: 'F' };
  var sec = '', lib = null, cur = null, filterText = '', saveTimer = null, lastCid = null;
  var pick = null;                     // the picker's job: {title, sub, entry, labelMax, switches, set, label}
  var pFilter = '', onlySwitch = true;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function api(path, body) {
    var o = body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) };
    return fetch(path, o).then(function (r) {
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.statusText); return j; });
    });
  }
  function state(msg, err) { var s = $('saveState'); s.textContent = msg; s.title = msg; s.className = err ? 'err' : ''; }
  function later(fn) { state('Saving\u2026'); clearTimeout(saveTimer); saveTimer = setTimeout(fn, 350); }
  function saved() { state('Saved \u00b7 the controllers show it within a second'); }

  // a short name for the controllers (the same idea as the bridge's label_for)
  function short(t, n) {
    t = String(t).replace(/[_\-<>\/()\[\]:.,]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.length <= n) return t;
    var A = [[/\boscillator\b/ig, 'Osc'], [/\bfilter\b/ig, 'Flt'], [/\benvelope\b/ig, 'Env'], [/\bresonance\b/ig, 'Reso'],
      [/\bfrequency\b/ig, 'Freq'], [/\battack\b/ig, 'Atk'], [/\bdecay\b/ig, 'Dec'], [/\bsustain\b/ig, 'Sus'],
      [/\brelease\b/ig, 'Rel'], [/\bamount\b/ig, 'Amt'], [/\bvelocity\b/ig, 'Vel'], [/\blevel\b/ig, 'Lvl'],
      [/\bvolume\b/ig, 'Vol'], [/\bmodulation\b/ig, 'Mod'], [/\bportamento\b/ig, 'Porta'], [/\bdepth\b/ig, 'Dpth'],
      [/\bwaveform\b/ig, 'Wave'], [/\bkeyboard\b/ig, 'Kbd'], [/\bfeedback\b/ig, 'Fdbk'], [/\b(enabled?|on\/off|switch|power)\b/ig, 'On']];
    A.forEach(function (a) { t = t.replace(a[0], a[1]); });
    t = t.replace(/\s+/g, ' ').trim().replace(/([A-Za-z]) (\d)/g, '$1$2');
    if (t.length <= n) return t;
    t = t.split(' ').map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join('');
    while (t.length > n) {
      var best = null, re = /[A-Za-z][a-z]+/g, m;
      while ((m = re.exec(t))) if (m[0].length > 3 && (!best || m[0].length > best[0].length)) best = m;
      if (!best) break;
      var end = best.index + best[0].length;
      t = t.slice(0, end - 1) + t.slice(end);
    }
    return t.slice(0, n);
  }

