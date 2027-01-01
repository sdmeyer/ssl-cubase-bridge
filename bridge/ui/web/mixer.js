// Mixer view: the eight tracks on the UF8, read from the bridge (127.0.0.1:8760/events,
// STATE.mixer from services/mixer.py). Every channel of the MixConsole has a strip; only those in the window are
// drawn and kept up to date (inView), the others keep their place. The UF8's eight have a line over them.
// Each strip: its UF8 screen; its eight insert slots as small boxes in the plug-ins' category
// colours (the shown one outlined) and a row for the shown insert (your name for the plug-in,
// on / bypass); then the shown insert's controls on the
// channel strip's knobs (the UC1's knob numbers, three to a row; DYNAMICS and EQ fold away,
// keys D and E by default, settable in the bar, and a section the plug-in switches off folds by
// itself). In the UF8's send mode (PLUGIN off) the sends come up over the pan and fader. Key I swaps the slot boxes for the full insert list. That middle part scrolls; the
// bottom, on the hardware's dark panel, always shows: pan, SOLO / CUT / SEL, the fader with its
// level and, for SSL's plug-ins, a gain-reduction meter.
// Controls send POST /mixer/<action> to the bridge (see services/mixer.py).
(function () {
  'use strict';
  var BRIDGE = location.port === '8760' ? '' : 'http://127.0.0.1:8760';
  var stripsEl = document.getElementById('strips');
  var state = null, built = [], sig = [], busy = [];

  // ---------------------------------------------------------------- layouts
  // rows of the channel strip's knobs: [label, colour key, [[knob, label] | 'key:N:LABEL'], (unused)]
  // at most three knobs or switches a row, plus the row's gain-reduction meter; a row without a
  // label carries on the one above it (DYN IN and EQ IN sit in their section's heading)
  var CS_DYN = [['COMPRESSOR', 'comp', [[29, 'Ratio'], [28, 'Thresh'], [27, 'Rel']], 'comp'],
                ['', 'comp', ['key:20:FAST', 'key:21:PEAK', 'key:26:S/C'], null],
                ['GATE / EXP', 'gate', [[26, 'Range'], [25, 'Thresh'], [23, 'Rel']], 'gate'],
                ['', 'gate', [[24, 'Hold'], 'key:23:EXP', 'key:24:FAST'], null]];
  var FLT = [['', 'flt', [[1, 'HPF'], [0, 'LPF']], null]];
  var EQ = [['HF', 'hf', [[2, 'Gain'], [3, 'Freq'], 'key:8:BELL'], null],
            ['HMF', 'hmf', [[4, 'Gain'], [5, 'Freq'], [6, 'Q']], null],
            ['LMF', 'lmf', [[7, 'Gain'], [8, 'Freq'], [9, 'Q']], null],
            ['LF', 'lf', [[11, 'Gain'], [10, 'Freq'], 'key:11:BELL'], null],
            ['OUTPUT', 'add', [[22, 'Level'], [50, 'Trim'], [51, 'Width']], null]];
  // the input stage, before everything else; the script finds what the UC1 has no knob for (knobs and switches from 48)
  var PRE = [['', 'add', [[12, 'Trim'], [48, 'Mic'], [49, 'Imped']], null],
             ['', 'add', ['key:50:\u00d8', 'key:48:PRE', 'key:49:\u03a9'], null]];
  // Cubase's own channel (slot 0): its pre-filter and four-band EQ, laid out like the EQ above
  var CUBE = [['PRE', 'flt', [[12, 'Gain'], [1, 'Lo Cut'], [0, 'Hi Cut']], null],
              ['', 'flt', ['key:40:\u00d8', 'key:45:LO', 'key:46:HI'], null],
              ['HF', 'hf', [[2, 'Gain'], [3, 'Freq'], [32, 'Q']], null],
              ['HMF', 'hmf', [[4, 'Gain'], [5, 'Freq'], [6, 'Q']], null],
              ['LMF', 'lmf', [[7, 'Gain'], [8, 'Freq'], [9, 'Q']], null],
              ['LF', 'lf', [[11, 'Gain'], [10, 'Freq'], [33, 'Q']], null],
              ['BANDS ON', 'add', ['key:44:HF', 'key:43:HMF', 'key:42:LMF'], null],
              ['', 'add', ['key:41:LF'], null]];
  // a narrow strip's small knobs, two to a row: what is turned most, a band or a part to each cap color
  var THIN = { flt: [[1, 'HPF', 'flt'], [0, 'LPF', 'flt']],
               cs: [[28, 'Thresh', 'comp'], [29, 'Ratio', 'comp'], [27, 'Rel', 'comp'], 'key:20:FAST',
                    [25, 'Thresh', 'gate'], [26, 'Range', 'gate'], [23, 'Rel', 'gate'], [24, 'Hold', 'gate']],
               bus: [[18, 'Thresh', 'bus'], [19, 'Makeup', 'bus'], [16, 'Attack', 'bus'], [17, 'Rel', 'bus'], [14, 'Ratio', 'bus'], [20, 'Mix', 'bus']],
               eq: [[2, 'Gain', 'hf'], [3, 'Freq', 'hf'], [4, 'Gain', 'hmf'], [5, 'Freq', 'hmf'], [7, 'Gain', 'lmf'], [8, 'Freq', 'lmf'],
                    [11, 'Gain', 'lf'], [10, 'Freq', 'lf'], [6, 'Q', 'hmf'], [9, 'Q', 'lmf']] };
  var CAP = { flt: '#c9cbd0', comp: '#9da0a6', gate: '#26272a', hf: '#cf4844', hmf: '#3b9a57', lmf: '#3a6fc4', lf: '#2b2c30', add: '#6b6e75', bus: '#3a6fc4' };      // bus: the UC1's center section
  var DOT = { flt: '#c9cbd0', comp: '#d6d8dc', gate: '#17181a', hf: '#cf4844', hmf: '#3b9a57', lmf: '#3a6fc4', lf: '#17181a', add: '#8a8d93' };
  var TYP = { cubase: 'CH', strip: 'CS', eq: 'EQ', comp: 'DYN', fx: 'FX', other: '' };
  var MARKS = [['12', 0], ['6', 10.8], ['0', 21.1], ['5', 31.9], ['10', 42.1], ['20', 57.3], ['30', 69.3], ['40', 80.7], ['60', 91.5], ['\u221e', 100]];

  // where the fader cap sits: from the dB Cubase prints, on the UF8's printed scale, so it
  // always agrees with the scale whatever curve Cubase's volume follows
  var MARK_DB = [12, 6, 0, -5, -10, -20, -30, -40, -60];
  function capTop(vol) {
    var t = String(vol[1] || '').replace(/\s/g, '');
    if (/inf|\u221e|oo/i.test(t)) return 100;
    var db = parseFloat(t);
    if (isNaN(db)) return (1 - vol[0]) * 100;
    if (db >= 12) return 0;
    if (db <= -60) return 91.5 + Math.min(8.5, (-60 - db) / 20 * 8.5);
    for (var j = 1; j < MARK_DB.length; j++) {
      if (db >= MARK_DB[j]) {
        var a = MARK_DB[j - 1], b = MARK_DB[j], pa = MARKS[j - 1][1], pb = MARKS[j][1];
        return pa + (a - db) / (a - b) * (pb - pa);
      }
    }
    return 100;
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function rgb(c) { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }
  function luma(c) { return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]; }
  function post(action, body) {
    return fetch(BRIDGE + '/mixer/' + action, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body || {}) }).catch(function () { });
  }
  function shownInsert(m) {
    for (var i = 0; i < m.inserts.length; i++) if (m.inserts[i].slot === m.shown) return m.inserts[i];
    return null;
  }
  // the compressor in its BUS COMP section, beside the shown one; and the one of the two that Cmd-C copies (on the insert row, where
  // BUS COMP is off the strips and there is only one): the last clicked
  function bcInsert(m) {
    var n = m.bc && m.bc.slot > 0 ? m.bc.slot : 0;
    return n && m.inserts.filter(function (x) { return x.slot === n; })[0] || null;
  }
  function atWork(m, slot) { return slot === m.shown || !!(m.bc && m.bc.slot === slot); }
  // which of the UC1's sections an insert is on: CS, the channel strip, BC, the bus compressor, or neither
  function workOf(m, it) { return m.bc && m.bc.slot === it.slot ? 'bc' : it.slot === m.shown && it.mapped ? 'cs' : ''; }
  function chip(m, it) {                           // in the plug-in's kind's color
    var w = workOf(m, it);
    return w ? '<span class="uc" style="--k:' + KIND_COL[it.kind] + '" title="On the UC1\u2019s ' + (w === 'bc' ? 'bus compressor' : 'channel strip') + '">' + w.toUpperCase() + '</span>' : '<span class="dot k-' + esc(it.kind) + '"></span>';
  }
  var clicked = {};                                // track -> the insert last clicked
  function rowInsert(m) {
    var a = shownInsert(m), b = bcInsert(m);
    return b && (!a || clicked[m.name] === b.slot) ? b : a;
  }
  function plain(t) { return dec2(String(t || '').replace(/\s*dB\s*$/i, '')); }
  function dec1(t) { return String(t == null ? '' : t).replace(/(-?\d+)\.(\d{2,})/g, function (a) { return (+a).toFixed(1); }); }
  // a knob's value as [number, unit], both in its box: at most one decimal, none from 100 up. 1000 Hz
  // and more reads in kHz (5.5, kHz). A number that comes without a unit has the one last seen for that knob
  var unitSeen = {};
  function valUnit(t, key) {
    var s = String(t == null ? '' : t).trim(), mm = /^([-+]?\d+(?:\.\d+)?)\s*([a-zA-Z\u00b5%]*)$/.exec(s);
    if (!mm) return [/\d/.test(s) ? dec1(s) : s.replace(/\s*k?hz$|\s+k$/i, ''), ''];      // Out, Off: the word alone
    var n = +mm[1], u = mm[2] || (key && unitSeen[key]) || '', dec = mm[1].indexOf('.') >= 0;
    if (key && mm[2]) unitSeen[key] = u;
    if (/^k(hz)?$/i.test(u)) u = 'kHz';
    else if (/^hz$/i.test(u)) { u = 'Hz'; if (Math.abs(n) >= 1000) { n /= 1000; u = 'kHz'; dec = true; } }
    return [dec ? n.toFixed(Math.abs(n) >= 99.95 ? 0 : 1) : mm[1], u];
  }
  // no value shows more than two decimals: 0.123 -> 0.12, 12.3456 k -> 12.35 k
  function dec2(t) { return String(t == null ? '' : t).replace(/(-?\d+)\.(\d{3,})/g, function (a) { return (+a).toFixed(2); }); }
  // ---------------------------------------------------------------- DYNAMICS / EQ folding
  // one setting for every strip, kept in this browser; a key folds / unfolds (D and E to start)
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (x) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (x) { } }
  var fold = load('mixer.fold', { dyn: false, eq: false });
  if (fold.cue === undefined) fold.cue = false;
  if (fold.bc === undefined) fold.bc = false;
  if (fold.pre === undefined) fold.pre = true;      // PRE is closed to start with
  var keysFor = load('mixer.foldKeys', { dyn: 'd', eq: 'e', ins: 'i' });
  if (keysFor.ins === undefined) keysFor.ins = 'i';
  if (keysFor.fader === undefined) keysFor.fader = 'f';
  if (keysFor.wide === undefined) keysFor.wide = 'w';
  [['scr', 'l'], ['rt', 'r'], ['pre', 'p'], ['flt', 't'], ['cs', 'c'], ['snd', 's'], ['cue', 'u'], ['bc', 'b'], ['eqg', 'g'], ['pan', 'a'], ['name', 'n']].forEach(function (d) {      // (a key you already gave another stays there)
    if (keysFor[d[0]] === undefined) keysFor[d[0]] = Object.keys(keysFor).some(function (k) { return keysFor[k] === d[1]; }) ? '' : d[1];
  });
  var view = load('mixer.view', { list: false });   // the insert list instead of the slot boxes; noFoot: fader area hidden; wide: strips share the window's width
  // Options, kept in view. What a strip shows (view.show), each on or off, and what it starts as: scr the screen, ins,
  // rt the routing screen (input, output, the order things are in), pre, flt, dyn, eq, eqg the EQ graph, bc the bus compressor, cs, snd (sends), cue (cue sends), sndAuto (the sends only
  // while the UF8 is in send mode, PLUGIN off), pan, fader, name (the track's colour and name);
  // and in the bar, legend (the plug-in colors) and kbd (the keys on the buttons)
  var SHOW = { scr: true, ins: true, rt: true, pre: false, flt: true, dyn: true, eq: true, eqg: true, cs: false, snd: true, sndAuto: true, cue: false, bc: true, pan: true, fader: true, name: true, legend: false, kbd: true };
  if (!view.show) {                               // set before v0.50, one by one
    view.show = {};
    ['pre', 'flt', 'cs', 'eqg', 'legend'].forEach(function (w) { if (view[w]) view.show[w] = view[w] !== 'hide'; delete view[w]; });
    if (view.names) view.show.name = view.names !== 'off';
    if (view.names === 'off') delete view.names;
  }
  if (!view.one) { view.one = true; delete view.show.io; delete view.show.rt; }      // before v0.60 two, both off to start with: now one, on
  function shows(w) { return view.show[w] === undefined ? SHOW[w] : view.show[w]; }
  function setShow(w, on) {
    if (w === 'cs' && !on && state && state.mixer) state.mixer.strips.forEach(function (m, i) { if (csOpen(m)) closeCs(i, m); });      // none left open out of sight
    view.show[w] = on; keepView();
  }
  // and choices: the meters' type and colour; fgraph, the filters' graph: 'wide' over both knobs, 'small' beside each, or 'off'; screens at the 'top' of the strip or 'low', over the pan and fader;
  // names 'above' or 'below' the fader. A low screen shows the name where 'above' would, so 'above' is then the top of the strip
  // width: 'narrow' strips (selFull: but the selected track's), 'normal', the UF8's square screens, or 'wide', 220 px and up;
  // nameCol: the names under the faders in the tracks' colors, or on a plain plate; texture: 'smooth' or 'textured'; panels: 'off', or one for each function in 'gray', 'muted' colors, 'color' or 'solid'; lines: their edges (finish.css);
  // values: a knob's under its label, 'always', or in the label's place while it's turned or pointed at ('touch'), which makes the rows lower; a fader's always shows;
  // knobs: DYNAMICS' and EQ's in 'rows', or two columns half a knob apart, as on a 'console';
  // single: 'on', opening a section closes the others (oneOpen, below);
  // and three colors, '#rrggbb' or unset for the built-in one: ringCol, the knobs' rings; meterCol, the meters; drawCol, the EQ and filter graphs and the transport's clock, here only
  var CHOICE = { meter: 'seg', screens: 'low', names: 'below', fgraph: 'small', width: 'normal', selFull: 'off', plate: 'gray', texture: 'smooth', panels: 'muted', lines: 'off', nameCol: 'on', single: 'off', knobs: 'rows', values: 'always' };
  if (view.wide !== undefined) { if (view.wide && !view.width) view.width = 'wide'; delete view.wide; }      // before v0.58
  if (view.finish) {                                                                                         // v0.66: one choice of four
    view.texture = view.finish === 'smooth' ? 'smooth' : 'textured'; view.lines = 'on';
    view.panels = { panels: 'muted', color: 'color' }[view.finish] || 'off';
    delete view.finish;
  }
  [['meterCol', { amber: '#f09a34', green: '#3fbf5f' }], ['drawCol', { amber: '#f3bb80', green: '#3fbf5f', yellow: Look.GRAPH }]].forEach(function (c) {      // before v0.67, by name
    if (view[c[0]] && view[c[0]][0] !== '#') { view[c[0]] = c[1][view[c[0]]]; if (!view[c[0]]) delete view[c[0]]; }
  });
  function option(o) { return view[o] || CHOICE[o]; }
  function screensOn() { return shows('scr') && !fold.scr; }
  function low() { return option('screens') === 'low' && screensOn(); }
  function plateInFoot() { return shows('name') && !(option('names') === 'above' && low()); }
  function setOption(o, v) { view[o] = v; if (o === 'single' && v === 'on') oneOpen(); keepView(); }
  function keepView() { save('mixer.view', view); applyOptions(); applyWide(); applyFoot(); setFoot(footWant()); paintFoldBar(); redraw(); window.dispatchEvent(new Event('resize')); }
  // where gain reduction shows, 'bcvu' and 'leds' to start with: 'bcvu' (BUS COMP's VU; without it, only the plug-in's name), 'screen' (dots on the strip's screen),
  // 'leds' (on the COMPRESSOR and GATE / EXP lines), 'fader' (the bar beside the level meter)
  var GR_OFF = { screen: true, bcvu: false, leds: false, fader: true };
  function grOn(w) { return !(view.grOff && view.grOff[w] !== undefined ? view.grOff[w] : GR_OFF[w]); }
  function setGr(w, on) { view.grOff = view.grOff || {}; view.grOff[w] = !on; save('mixer.view', view); applyOptions(); paintFoldBar(); redraw(); }
  // the rings' color, the meters' and the graphs' and clock's: three to choose from, or any other
  var COLORS = { ringCol: 'Knob ring color', meterCol: 'Meter color', drawCol: 'Graphs and clock color' }, colorSw = {}, meterOn = '#00f900';
  var READY = [['#00f900', 'Green'], [Look.ON, 'Amber, as a lit button'], [Look.GRAPH, 'Yellow, as the UF1\u2019s screen']];
  function readyFor(o) { return o === 'ringCol' ? [READY[1], READY[0], READY[2]] : READY; }      // the first: to start with
  function putColor(o, h) {
    var first = readyFor(o)[0][0], now = Look.seen(h || first), c = Look.rgbOf(now);
    if (o === 'ringCol') { if (h) stripsEl.style.setProperty('--ringcol', h); else stripsEl.style.removeProperty('--ringcol'); }      // (its own amber on a light page: light.css)
    else if (o === 'drawCol') document.body.style.setProperty('--draw', now);
    else {
      meterOn = now;
      var gas = { '--gas': c, '--gas2': Look.mix(c, [255, 255, 255], 0.62), '--gas0': Look.mix(c, [6, 6, 7], 0.88) };
      Object.keys(gas).forEach(function (k) { stripsEl.style.setProperty(k, Look.hexOf(gas[k])); });
    }
    var sw = colorSw[o], is = (h || first).toLowerCase(), own = true;
    if (!sw) return;
    sw.ready.forEach(function (b, n) { var on = readyFor(o)[n][0].toLowerCase() === is; if (on) own = false; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    sw.classList.toggle('on', own); sw.classList.toggle('any', !own);      // your own: its color; until then every color
    sw.set(is);
  }
  Object.keys(COLORS).forEach(function (o) {
    var row = document.querySelector('[data-color="' + o + '"] .cols'), sw = Look.swatch(readyFor(o)[0][0], COLORS[o] + ': any color', function (c, h) { view[o] = h; keepView(); }, function (h) { putColor(o, h); });
    row.setAttribute('aria-label', COLORS[o]);
    sw.ready = readyFor(o).map(function (c, n) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'colb'; b.title = c[1]; b.style.background = c[0]; b.setAttribute('aria-label', COLORS[o] + ': ' + c[1]); b.setAttribute('data-col', c[0]);
      b.onclick = function () { if (n) view[o] = c[0]; else delete view[o]; keepView(); };
      row.appendChild(b); return b;
    });
    row.appendChild(sw); colorSw[o] = sw;
  });
  function applyOptions() {
    stripsEl.classList.toggle('nogrbar', !grOn('fader'));
    stripsEl.classList.toggle('plasma', option('meter') === 'plasma');
    ['dark', 'gray', 'light'].forEach(function (c) { stripsEl.classList.toggle('plate-' + c, option('plate') === c); });      // the fader area's ground
    var tiles = panel.querySelector('.ptiles'), pan = option('panels');                                      // finish.css
    [stripsEl, tiles].forEach(function (e) { e.classList.toggle('textured', option('texture') === 'textured'); e.classList.toggle('lined', option('lines') === 'on'); });
    stripsEl.classList.toggle('ontouch', option('values') === 'touch');
    stripsEl.classList.toggle('panels', pan !== 'off'); ['gray', 'muted', 'color', 'solid'].forEach(function (c) { stripsEl.classList.toggle('pan-' + c, pan === c); });
    putColor('ringCol', view.ringCol); putColor('meterCol', view.meterCol); putColor('drawCol', view.drawCol);
    stripsEl.classList.toggle('low', low());
    stripsEl.classList.toggle('named', plateInFoot());           // the fader area is taller by the plate
    stripsEl.classList.toggle('nameup', option('names') === 'above' && !low());
    stripsEl.classList.toggle('plain', option('nameCol') === 'off');      // the names
    stripsEl.classList.toggle('nopan', !shows('pan'));
    stripsEl.classList.toggle('nofader', !shows('fader'));
    foldBar.classList.toggle('nokbd', !shows('kbd'));
  }
  // F: the pan and fader area at the foot of every strip hidden or shown; no heading for it
  function setFootHidden(hide) { view.noFoot = hide; save('mixer.view', view); applyFoot(); paintFoldBar(); }
  // W, round and round: narrow, normal, wide
  var WIDTHS = ['narrow', 'normal', 'wide'], WIDTH_IS = { narrow: 'Narrow', normal: 'Normal', wide: 'Wide' };
  function nextWidth() { return WIDTHS[(WIDTHS.indexOf(option('width')) + 1) % 3]; }
  function applyWide() { moved(); WIDTHS.forEach(function (w) { stripsEl.classList.toggle(w, option('width') === w); }); if (built.length) fitZones(); }
  // a narrow strip: what says how it's set and what mixes it; the knobs are on the selected track's, which stays in full
  function slim(m) { return option('width') === 'narrow' && !(option('selFull') === 'on' && m.sel); }
  var thin = false;                               // while one is drawn
  var SHORT = { INSERTS: 'INS', FILTERS: 'FILT', DYNAMICS: 'DYN', 'BUS COMP': 'BUS', SENDS: 'SEND', CUES: 'CUE', 'CUBASE CS': 'CS', 'UC1 MAP': 'MAP' };
  function word(t) { return thin ? SHORT[t] || t : t; }
  function applyFoot() { var st = document.getElementById('strips'); if (st) st.classList.toggle('nofoot', shows('fader') ? !!view.noFoot : !shows('pan') && !plateInFoot()); if (built.length) fitZones(); }
  // a section the plug-in has switched off (DYN IN / EQ IN out) folds on its own and opens again
  // when it's switched on; clicking its heading opens it anyway until its switch changes
  var IN_KEY = { dyn: '22', eq: '10', flt: '54' }, openAnyway = {}, lastIn = {};
  function autoOff(w, m) { return m.keys && m.keys[IN_KEY[w]] === false; }
  function isFolded(i, w, m) { return openAnyway[i + w] ? false : !!(fold[w] || autoOff(w, m)); }
  function foldHead(which, title, keys, folded) {
    return '<div class="bhead"><button type="button" class="fold" data-fold="' + which + '" aria-expanded="' + !folded + '"' + (thin ? ' aria-label="' + esc(title) + '"' : '') + ' title="' + (folded ? 'Show' : 'Hide') +
      ' (' + keyName(keysFor[which]) + ')"><svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg><b>' +
      esc(word(title)) + '</b></button><span class="keys">' + (keys || '') + '</span></div>';
  }
  function keyName(k) { return !k ? 'no key' : k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k; }
  function redraw() { sig = []; render(); }
  // Options > One section open: opening one of these closes the others. INSERTS, the routing and the screens stay as
  // they are. Cubase CS opens track by track (csOpen), so on a strip where it's open the others only show closed
  var ONE_OF = ['pre', 'flt', 'dyn', 'eq', 'snd', 'cue'], lastOpen = null;
  function single(w) { return option('single') === 'on' && (!w || ONE_OF.indexOf(w) >= 0); }
  function closeOthers(w) {
    ONE_OF.forEach(function (o) {
      if (o === w) return;
      fold[o] = true;
      for (var k = 0; k < built.length; k++) delete openAnyway[k + o];
    });
  }
  function oneOpen() {                             // just switched on: the last one you opened stays, or else the first
    var open = ONE_OF.filter(function (w) { return offered(w) && !fold[w]; });
    closeOthers(open.indexOf(lastOpen) >= 0 ? lastOpen : open[0]); save('mixer.fold', fold);
  }
  function anyCs() { return hasCs().some(csOpen); }
  function shutCs() { if (anyCs()) post('cs', { open: false }); }
  function setFold(which, on) {                    // all of them, also those closed because their IN is off
    fold[which] = on;
    if (!on) { lastOpen = which; if (single(which)) { closeOthers(which); shutCs(); } }
    save('mixer.fold', fold);
    for (var k = 0; k < built.length; k++) if (on) delete openAnyway[k + which]; else openAnyway[k + which] = true;
    if (which === 'scr') keepView(); else { paintFoldBar(); redraw(); }      // (without its screens a strip is laid out anew)
  }
  // INSERTS, one press after another: the slot boxes alone ('squares'), the boxes with the UC1's inserts under them ('boxes', as it
  // starts), every slot in a list, its bar alone. Narrow strips have no room for the lines, so there the first two are one
  if (!view.ins) view.ins = view.list ? 'list' : 'boxes';
  function insNext() {
    var n = { squares: 'boxes', boxes: 'list', list: 'off', off: 'squares' }[view.ins] || 'boxes';
    return option('width') === 'narrow' && option('selFull') !== 'on' && view.ins === 'squares' ? 'list' : n;
  }
  function nextIns() { view.ins = insNext(); save('mixer.view', view); paintFoldBar(); redraw(); }
  var INS_IS = { squares: 'The slot boxes', boxes: 'The slot boxes with the UC1\u2019s inserts', list: 'Every slot in a list', off: 'Only the heading' };
  var foldBar = document.getElementById('bar'), panel = document.getElementById('optPanel');
  function inBoth(q) { return Array.prototype.concat.apply([], [foldBar, panel].map(function (r) { return Array.prototype.slice.call(r.querySelectorAll(q)); })); }      // in the bar and in Options
  // a section taken off the strips takes its button in the bar with it
  function offered(w) { return w === 'snd' ? sendsUp() : SHOW[w] === undefined || shows(w); }
  // the sends: always, or while the UF8 is in send mode, which opens them
  function sendMode() { return !!(state && state.mixer && state.mixer.plugin_mode === false); }
  function sendsUp() { return shows('snd') && (!shows('sndAuto') || sendMode()); }
  function hasCs() { return state && state.mixer ? state.mixer.strips.filter(cubeOf) : []; }
  function allCs() { var L = hasCs(); return L.length > 0 && L.every(csOpen); }
  function putOn(w, on) {                         // a section on the strips or off them, as in Options
    if (w === 'snd' && on) view.show.sndAuto = false;      // (asked for: now, not only in the UF8's send mode)
    if (on && fold[w]) { fold[w] = false; if (single(w)) closeOthers(w); save('mixer.fold', fold); }
    if (on && w === 'ins' && view.ins === 'off') view.ins = 'boxes';
    if (on && w === 'fader') view.noFoot = false;
    setShow(w, on);
  }
  // an icon's name, what it's for, its key and what a click does: at once, under the pointer
  var tipEl = document.getElementById('tip'), tipFor = null;
  function showTip(b) {
    if (!b || !b.isConnected) { tipEl.hidden = true; tipFor = null; return; }
    var w = b.getAttribute('data-foldall'), off = !offered(w), on = b.classList.contains('on'), opt = SHOW[w] !== undefined, more = b.getAttribute('data-tip');
    tipFor = b;
    tipEl.children[0].textContent = b.getAttribute('aria-label') + (keysFor[w] ? '  ' + keyName(keysFor[w]) : '');
    tipEl.children[1].textContent = w === 'wide' ? 'Now ' + WIDTH_IS[option('width')] + '. Click for ' + WIDTH_IS[nextWidth()] : more;
    tipEl.children[2].textContent = PLAIN.indexOf(w) >= 0 ? (off ? 'Click to show it on the strips' : 'Click to take it off the strips') : off ? '\u2318-click to show it on the strips' : !opt ? '' : (w === 'ins' ? 'Click for the next view' : on ? 'Click to close' : 'Click to open') + ' \u00b7 \u2318-click to take it off the strips';
    tipEl.hidden = false;
    var r = b.getBoundingClientRect(), t = tipEl.getBoundingClientRect(), up = r.top > window.innerHeight / 2;
    tipEl.style.left = Math.max(6, Math.min(window.innerWidth - t.width - 6, r.left + r.width / 2 - t.width / 2)) + 'px';
    tipEl.style.top = (up ? r.top - t.height - 7 : r.bottom + 7) + 'px';
  }
  (function () {
    var bar = document.getElementById('foldBar'), at = function (e) { return e.target.closest ? e.target.closest('[data-foldall]') : null; };
    bar.addEventListener('pointerover', function (e) { var b = at(e); if (b && b !== tipFor) showTip(b); });
    bar.addEventListener('pointerleave', function () { showTip(null); });
    bar.addEventListener('focusin', function (e) { if (at(e) && at(e).matches(':focus-visible')) showTip(at(e)); });
    bar.addEventListener('focusout', function () { showTip(null); });
  })();
  var PLAIN = ['eqg', 'pan', 'name'];              // parts with nothing to fold: their buttons show and hide them
  function press(w) {                             // a button in the bar, or its key: every strip's section, wherever it sits
    if (PLAIN.indexOf(w) >= 0) { setShow(w, !shows(w)); return; }
    if (!offered(w)) return;
    if (w === 'bc') { foldBc(bcOpen()); return; }
    if (w === 'ins') nextIns(); else if (w === 'fader') setFootHidden(!view.noFoot); else if (w === 'wide') setOption('width', nextWidth());
    else if (w === 'cs') post('cs', { open: !allCs() });
    else setFold(w, isOpen(w));
  }
  // Five layouts of the mixer: which sections there are and which are open, the strips' width, the faders' height ... not the colors and
  // materials. In the bar as 1-5, and on the UF8's soft keys
  var LAID = ['width', 'selFull', 'knobs', 'values', 'single', 'fgraph', 'screens', 'names'], lays = load('mixer.layouts', null) || layStart(), layAt = 0;
  var laysEl = document.getElementById('lays'), toldOpen = null, layRows = [laysEl, document.getElementById('optLays')];      // in the bar and in Options
  // to start with: the faders, narrow; the strips as they start; everything, wide. Click an empty one to keep yours
  function layStart() {
    function lay(o, show, shut) {
      o.show = { scr: true, ins: true, rt: true, pre: false, flt: true, dyn: true, eq: true, eqg: true, cs: false, snd: true, sndAuto: true, cue: false, bc: true, pan: true, fader: true, name: true };
      o.gr = { screen: false, bcvu: true, leds: true, fader: false }; o.fold = { scr: false, rt: false, ins: false, pre: false, flt: false, dyn: false, eq: false, snd: false, cue: false, bc: false };
      for (var k in show) o.show[k] = show[k];
      for (k in shut) o.fold[k] = shut[k];
      return Object.assign({ ins: 'boxes', noFoot: false, foot: 0, width: 'normal', selFull: 'off', knobs: 'console', values: 'touch', single: 'on', fgraph: 'small', screens: 'low', names: 'below' }, o);
    }
    return { 1: lay({ width: 'narrow', ins: 'squares' }, { rt: false, flt: false, dyn: false, eq: false, eqg: false, snd: false, bc: false }, {}),
             2: lay({}, {}, { pre: true, flt: true, dyn: true, eq: false, snd: true, cue: true }),
             3: lay({ width: 'wide', single: 'off' }, { pre: true }, {}) };
  }
  function layNow() {
    var o = { show: {}, gr: {}, fold: {}, ins: view.ins, noFoot: !!view.noFoot, foot: footMine || 0 };
    Object.keys(SHOW).forEach(function (w) { if (w !== 'legend' && w !== 'kbd') o.show[w] = shows(w); });
    Object.keys(GR_OFF).forEach(function (w) { o.gr[w] = grOn(w); });
    ['scr', 'rt', 'ins', 'pre', 'flt', 'dyn', 'eq', 'snd', 'cue', 'bc'].forEach(function (w) { o.fold[w] = !!fold[w]; });
    LAID.forEach(function (k) { o[k] = option(k); });
    return o;
  }
  function laySame(a, b) { return ['show', 'gr', 'fold'].every(function (g) { return Object.keys(b[g] || {}).every(function (k) { return !!a[g][k] === !!b[g][k]; }); }) && LAID.concat(['ins', 'noFoot']).every(function (k) { return b[k] === undefined || a[k] === b[k]; }); }
  function laySave(n) { lays[n] = layNow(); layAt = n; save('mixer.layouts', lays); toast('Layout ' + n + ' saved'); paintFoldBar(); }
  function layGo(n) {
    var o = lays[n];
    if (!o) { toast('Layout ' + n + ' is empty: click its number to keep the mixer as it is now'); return; }
    Object.keys(o.show).forEach(function (w) { view.show[w] = o.show[w]; });
    view.grOff = {}; Object.keys(o.gr).forEach(function (w) { view.grOff[w] = !o.gr[w]; });
    Object.keys(o.fold).forEach(function (w) { fold[w] = o.fold[w]; });
    LAID.forEach(function (k) { if (o[k] !== undefined) view[k] = o[k]; });
    view.ins = o.ins; view.noFoot = o.noFoot; footMine = o.foot || null; openAnyway = {};
    save('mixer.fold', fold); save('mixer.footH', footMine);
    layAt = n; keepView();
  }
  function paintLays() {
    var now = layNow();
    layRows.forEach(function (row) { Array.prototype.forEach.call(row.children, function (b, k) {
      var n = k + 1, there = !!lays[n], on = there && laySame(now, lays[n]);
      if (on) layAt = n;
      b.classList.toggle('on', on); b.classList.toggle('off', !there); b.setAttribute('aria-pressed', String(on));
      b.title = 'Layout ' + n + (there ? on ? ' \u00b7 \u2318-click to save the mixer as it is now' : layAt === n ? ', changed since. Click to go back to it \u00b7 \u2318-click to save it as it is now' : ' \u00b7 \u2318-click to save the mixer here instead' : ': empty. Click to keep the mixer as it is now');
    }); });
  }
  layRows.forEach(function (row) {
    row.innerHTML = [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" aria-label="Layout ' + n + '">' + n + '</button>'; }).join('');
    row.addEventListener('click', function (e) { var b = e.target.closest('button'), n = b ? Array.prototype.indexOf.call(row.children, b) + 1 : 0; if (n) if (!lays[n] || e.metaKey) laySave(n); else layGo(n); });
  });
  // what the UF8's keys are lit for: the parts that are open, and the layout the mixer is as
  function tellOpen(again) {
    var open = ['scr', 'rt', 'ins', 'pre', 'flt', 'dyn', 'eq', 'eqg', 'cs', 'bc', 'snd', 'cue', 'pan', 'fader', 'name'].filter(function (w) {
      if (w === 'ins') return shows(w) && view.ins !== 'off';
      if (w === 'fader') return shows(w) && !view.noFoot;
      if (w === 'cs') return shows(w) && allCs();
      if (w === 'bc') return shows(w) && bcOpen();
      return offered(w) && (PLAIN.indexOf(w) >= 0 ? shows(w) : !fold[w]);
    });
    if (shows('bc') && bcOpen() && grOn('bcvu')) open.push('bcvu');
    if (laysEl.querySelector('.on')) open.push('lay' + layAt);
    var s = open.join();
    if (s !== toldOpen || again) { toldOpen = s; post('view', { open: open }); }
  }
  // a UF8 soft key (services/views.py): a part opened or closed, a layout, the strips' width
  var lastCmd = null;
  function takeView() {
    var c = state && state.view_cmd;
    if (!c) { lastCmd = 0; return; }
    if (c.n === lastCmd) return;
    var first = lastCmd === null;
    lastCmd = c.n;
    if (!first || Date.now() / 1000 - c.at < 8) viewSet(c.what, !!c.on);      // (a page just opened: only what was just pressed)
  }
  function viewSet(w, on) {
    if (/^lay[1-5]$/.test(w)) { layGo(+w[3]); return; }
    if (w === 'wide') { setOption('width', nextWidth()); return; }
    if (w === 'bcvu') { if (on && !bcOpen()) viewSet('bc', true); setGr(w, on); return; }
    if (PLAIN.indexOf(w) >= 0) { setShow(w, on); return; }
    if (w === 'snd' || w === 'cue' || w === 'rt') { if (on) putOn(w, true); else setShow(w, false); return; }      // gone from the strips, not only closed
    if (!offered(w)) { if (on) putOn(w, true); if (w !== 'cs') return; }
    if (w === 'cs') post('cs', { open: on });
    else if (w === 'ins') { view.ins = on ? 'boxes' : 'off'; save('mixer.view', view); paintFoldBar(); redraw(); }
    else if (w === 'fader') setFootHidden(!on);
    else if (w === 'bc') foldBc(!on);
    else setFold(w, !on);
  }
  // BUS COMP: closed by itself while no track has a compressor, until you open it
  var bcAnyway = false, bcWas = null, bcScrolls = false;      // bcScrolls: a low window, where it goes after EQ and scrolls with it
  function bcOpen() { return !fold.bc && (bcAnyway || !state || !state.mixer || anyBc()); }
  function anyBc() { return !!(state && state.mixer && state.mixer.strips.some(function (m) { return !!bcInsert(m); })); }
  function foldBc(shut) { bcAnyway = !shut; setFold('bc', shut); }
  // with one section open at a time, Cubase CS on every strip counts as the one
  function isOpen(w) { return w === 'bc' ? bcOpen() : !fold[w] && !(single(w) && allCs()); }
  function paintFoldBar() {
    inBoth('[data-foldall]').forEach(function (b) {
      var w = b.getAttribute('data-foldall'), on = w === 'ins' ? view.ins !== 'off' : w === 'cs' ? allCs() : w === 'fader' ? !view.noFoot : w === 'wide' ? option('width') !== 'normal' : PLAIN.indexOf(w) >= 0 ? shows(w) : isOpen(w);
      var off = !offered(w);                       // not on the strips: its icon stays, faint; Cmd-click brings it
      b.classList.toggle('off', off);
      b.classList.toggle('on', on && !off);
      b.setAttribute('aria-pressed', String(on && !off));
      b.querySelector('kbd').textContent = off || !keysFor[w] ? '' : keyName(keysFor[w]);
    });
    inBoth('[data-setkey]').forEach(function (b) {
      var w = b.getAttribute('data-setkey');
      b.textContent = capturing === w ? 'press a key\u2026' : keyName(keysFor[w]);
      b.setAttribute('aria-label', b.parentNode.firstElementChild.textContent + ': ' + keyName(keysFor[w]) + '. Change key');
    });
    inBoth('[data-opt]').forEach(function (b) {
      var on = option(b.getAttribute('data-opt')) === b.getAttribute('data-val');
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    document.getElementById('legend').hidden = !shows('legend');
    document.getElementById('selFull').hidden = option('width') !== 'narrow';
    inBoth('[data-show]').forEach(function (b) {
      var on = shows(b.getAttribute('data-show'));
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    inBoth('[data-grshow]').forEach(function (b) {
      var on = grOn(b.getAttribute('data-grshow'));
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    paintLays(); tellOpen();
  }
  // Options > Show: the icons as in the bar
  (function () {
    panel.querySelectorAll('.sico button').forEach(function (b) {
      var w = b.getAttribute('data-show'), i = foldBar.querySelector('[data-foldall="' + w + '"] svg');
      b.insertAdjacentHTML('afterbegin', i.outerHTML);
    });
  })();
  // its tabs: one at a time, remembered
  var tabs = Array.prototype.slice.call(panel.querySelectorAll('[data-totab]'));
  function openTab(t) {
    if (!tabs.some(function (b) { return b.getAttribute('data-totab') === t; })) t = 'show';
    tabs.forEach(function (b) { var on = b.getAttribute('data-totab') === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; document.getElementById('tab-' + b.getAttribute('data-totab')).hidden = !on; });
    if (capturing) { capturing = null; paintFoldBar(); }
    var body = panel.querySelector('.obody'); body.scrollTop = 0; body.dispatchEvent(new Event('scroll'));
    save('mixer.optTab', t);
  }
  tabs.forEach(function (b) { b.onclick = function () { openTab(b.getAttribute('data-totab')); }; });
  Look.tabKeys(panel.querySelector('.tabbar'));
  // a tab's settings as they came: asked twice, since there is no way back
  var RESETS = {
    show: function () { if (shows('cs')) setShow('cs', false); var was = view.show; view.show = {}; ['legend', 'kbd'].forEach(function (w) { if (was[w] !== undefined) view.show[w] = was[w]; }); delete view.grOff; delete view.single; },
    look: function () {
      ['texture', 'panels', 'lines', 'plate', 'ringCol', 'meter', 'meterCol', 'fgraph', 'drawCol', 'nameCol'].forEach(function (o) { delete view[o]; });
      if (Object.keys(kindSw).some(function (k) { return !kindSw[k].back.disabled; })) { var none = {}; Object.keys(KIND_BUILT).forEach(function (k) { none[k] = null; }); setKinds(none); }
      var dark = document.querySelector('#themeRow [data-theme-pick="dark"]'); if (dark) dark.click();
      var acc = document.querySelector('#accentRow button'); if (acc) acc.click();
      var face = document.querySelector('#letterRow [data-face="console"]'); if (face) face.click();
    },
    layout: function () { ['width', 'selFull', 'knobs', 'values', 'screens', 'names'].forEach(function (o) { delete view[o]; }); }
  };
  panel.querySelectorAll('.oreset').forEach(function (b) {
    var sure = null, say = b.textContent, t = b.closest('.otab').getAttribute('data-tab');
    function rest() { clearTimeout(sure); sure = null; b.textContent = say; }
    b.onblur = rest;
    b.onclick = function () {
      if (!sure) { b.textContent = 'Click again to reset ' + { show: 'Show', look: 'Look', layout: 'Layout' }[t]; sure = setTimeout(rest, 4000); return; }
      rest(); RESETS[t](); keepView();
    };
  });
  var KEYED = ['scr', 'rt', 'ins', 'pre', 'flt', 'dyn', 'eq', 'cs', 'snd', 'cue', 'bc', 'eqg', 'pan', 'name', 'fader', 'wide'];
  var capturing = null;                           // which fold is waiting for a new key
  [foldBar, panel].forEach(function (el) {
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-foldall]'), k = e.target.closest('[data-setkey]'), o = e.target.closest('[data-opt]'), g = e.target.closest('[data-grshow]');
      var sh = e.target.closest('[data-show]');
      if (sh) { var so = sh.getAttribute('data-show'); setShow(so, !shows(so)); return; }
      if (g) { var gw = g.getAttribute('data-grshow'); setGr(gw, !grOn(gw)); return; }
      if (o) { setOption(o.getAttribute('data-opt'), o.classList.contains('toggle') && o.classList.contains('on') ? 'off' : o.getAttribute('data-val')); return; }      // a choice, or a switch
      if (k) {
        e.stopPropagation();
        capturing = k.getAttribute('data-setkey');
        paintFoldBar();
        return;
      }
      if (b) {
        var w = b.getAttribute('data-foldall');
        if ((e.metaKey || e.ctrlKey) && SHOW[w] !== undefined) { putOn(w, !offered(w)); showTip(b); } else if (!offered(w) && PLAIN.indexOf(w) < 0) toast('\u2318-click to show ' + b.getAttribute('aria-label') + ' on the strips'); else { press(w); showTip(b); }
      }
    });
  });
  paintFoldBar(); openTab(load('mixer.optTab', 'show'));
  window.addEventListener('options', function (e) { if (!e.detail && capturing) { capturing = null; paintFoldBar(); } });
  document.addEventListener('keydown', function (e) {
    if (capturing) {
      e.preventDefault();
      if (e.key !== 'Escape') {
        var k = e.key === 'Backspace' || e.key === 'Delete' ? '' : e.key.length === 1 ? e.key.toLowerCase() : e.key;
        KEYED.forEach(function (o) { if (o !== capturing && k && keysFor[o] === k) keysFor[o] = ''; });   // one key, one job
        keysFor[capturing] = k; save('mixer.foldKeys', keysFor);
      }
      capturing = null; paintFoldBar();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && /^[cvz]$/i.test(e.key)) { clipKey(e); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('.modal:not([hidden])')) return;
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    var key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    KEYED.forEach(function (w) { if (keysFor[w] && key === keysFor[w]) { e.preventDefault(); press(w); } });
  });

  var SW_FIELD = { cut: 10, solo: 11, sel: 12, read: 29, write: 30 };       // the script's mute, solo, select, automation
  var SW_TIP = { solo: 'Solo (Shift: this one alone)', cut: 'Cut (Shift: every mute off)', sel: 'Select the track; twice, on a VCA, group or effect: only what is connected to it, and back', read: 'Read automation', write: 'Write automation' };
  function nameOf(it) { return it && it.slot === 0 ? 'Cubase CS' : it ? it.short || it.name : ''; }      // your name for the plug-in, if any
  function headKey(id, label, keys) {
    if (keys[id] === undefined) return '';
    return '<button type="button" class="hk' + (keys[id] ? ' on' : '') + '" data-key="' + id + '" aria-pressed="' + !!keys[id] + '"><i></i><span>' + esc(label) + '</span></button>';
  }

  // ---------------------------------------------------------------- pieces
// side: what sits to the right of the knob (a cell half the strip wide, its name and value below both), or undefined
  function knobHtml(s, k, label, c, colour, useTitle, side) {
    var duo = side !== undefined, cls = 'cell' + (duo ? ' duo' : '') + (c ? ' lb kn' : '') + (c && turned[curStrip + 'k' + k] ? ' said' : '');
    if (!c) return '<div class="' + cls + ' no" title="' + esc(label) + ': not mapped">' + beside('<div class="hole" aria-hidden="true"></div>', side) + '</div>';
    var v = Math.max(0, Math.min(1, c[0])), a = (v * 270).toFixed(1), lab = useTitle && c[2] ? c[2] : label;
    var vu = valUnit(c[1], curStrip + ':' + k), hot = hotK && hotK.i === curStrip && hotK.k === String(k);
    var light = colour === 'flt' || colour === 'comp';
    // the cap's colour under fixed light from above (it stays put as the pointer turns): see .capk in mixer.css
    return '<div class="' + cls + '">' + beside('<div class="knob" tabindex="0" role="slider" aria-label="' + esc(lab) + '" aria-valuetext="' + esc(c[1]) +
      '" data-knob="' + k + '" style="--a:' + a + 'deg"><div><div class="capk' + (light ? ' lt' : '') + '" style="--cap:' + CAP[colour] +
      '"><b><i></i></b></div></div></div>', side) + '<div class="l" title="' + esc(c[2] || lab) + '">' + esc(lab) +
      '</div><div class="vw"><div class="v' + (hot ? ' hot' : '') + (vu[0].length > 5 && !/\d/.test(vu[0]) ? ' word' : '') + '">' + esc(vu[0]) + '</div>' + (vu[1] ? '<small class="u' + (vu[1] === 'dB' ? ' db' : '') + '">' + esc(vu[1]) + '</small>' : '') + '</div></div>';
  }
  function beside(knob, side) { return side === undefined ? knob : '<div class="duok">' + knob + side + '</div>'; }

  // ---- the filters: two to a row, as the sends, with a graph of what each lets through
  // a filter's corner in Hz from the value the plug-in shows; null: out, or no number there
  function cornerOf(c, hp) {
    var vu = c ? valUnit(c[1]) : ['', ''], n = parseFloat(vu[0]);
    if (isNaN(n) || !/^[-+]?\d/.test(vu[0]) || n <= 0) return null;
    return vu[1] === 'kHz' || !vu[1] && !hp && n < 100 ? n * 1000 : n;
  }
  // what passes, in dB: 18 dB an octave below the high pass, 12 above the low pass, as SSL's (others' slopes aren't known here)
  function passes(f, hp, lp) { return (hp ? -10 * Math.log10(1 + Math.pow(hp / f, 6)) : 0) + (lp ? -10 * Math.log10(1 + Math.pow(f / lp, 4)) : 0); }
  function fltSvg(hp, lp, lo, hi, w, h, off, label) {
    var d = '', N = 40;
    for (var n = 0; n <= N; n++) {
      var db = passes(lo * Math.pow(hi / lo, n / N), hp, lp);
      d += (n ? 'L' : 'M') + (w * n / N).toFixed(1) + ' ' + Math.min(h + 2, h * 0.24 - db / 24 * h * 0.76).toFixed(1);
    }
    return '<svg class="fgr' + (off ? ' off' : '') + '" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" role="img" aria-label="' + label + '"><path class="fl" d="' + d + 'V' + (h + 2) + 'H0Z"/><path class="ln" d="' + d + '" vector-effect="non-scaling-stroke"/></svg>';
  }
  function fltRows(m, named) {
    var how = thin ? 'wide' : option('fgraph'), hc = m.controls['1'], lc = m.controls['0'], hp = cornerOf(hc, true), lp = cornerOf(lc, false), off = autoOff('flt', m);
    var no = '<div class="fgr blank" aria-hidden="true"></div>', small = how === 'small';
    var say = function (f) { return f ? ' at ' + Math.round(f) + ' Hz' : ', out'; };
    return (how !== 'wide' ? '' : !hc && !lc ? '<div class="fgr wide blank" aria-hidden="true"></div>' : fltSvg(hp, lp, 20, 20000, 172, 44, off, 'High pass' + say(hp) + ', low pass' + say(lp)).replace('class="fgr', 'class="fgr wide')) + (thin ? '' :
      '<div class="ritems two">' + knobHtml(m, 1, 'HPF', hc, 'flt', named, small ? hc ? fltSvg(hp, null, 10, 1500, 27, 32, off, 'High pass' + say(hp)) : no : '') +
      knobHtml(m, 0, 'LPF', lc, 'flt', named, small ? lc ? fltSvg(null, lp, 1000, 40000, 27, 32, off, 'Low pass' + say(lp)) : no : '') + '</div>');
  }
  function keyHtml(spec, keys) {                   // 'key:<id>:<LABEL>': one switch, a knob's width
    var p = spec.split(':'), id = p[1];
    if (id === '49' && keys['49'] === undefined && keys['51'] !== undefined) { id = '51'; p[2] = 'PAD'; }     // no impedance switch, but a pad
    if (keys[id] === undefined) return '<div class="cell no sq" title="' + esc(p[2]) + ': not mapped"><div class="hole" aria-hidden="true"></div></div>';
    return '<div class="cell"><button type="button" class="sw' + (keys[id] ? ' on' : '') + '" data-key="' + id + '" aria-pressed="' + !!keys[id] +
           '" aria-label="' + esc(p[2]) + '"><i></i></button><div class="l">' + esc(p[2]) + '</div></div>';
  }
  // every row and every place in it, on every strip: a dashed outline where the plug-in has nothing
  // mapped, so a control is always where it is on the next strip
  function rowsHtml(rows, m, useTitle, leds) {
    var out = [];
    rows.forEach(function (r) {
      var knobs = 0, html = '';
      r[2].forEach(function (it) {
        if (typeof it === 'string') { html += keyHtml(it, m.keys); return; }
        knobs++;
        html += knobHtml(m, it[0], it[1], m.controls[it[0]], r[1], useTitle);
      });
      var side = !r[0] && !knobs && out.length > 0 && out[out.length - 1].knobs;    // switches only, under knobs: beside them on a wide strip
      html = '<div class="ritems' + (side ? ' sws' : '') + '">' + html + '</div>';
      if (!r[0] && out.length) { out[out.length - 1].items += html; if (side) out[out.length - 1].side = true; }   // carries on the row above
      else out.push({ label: r[0], colour: r[1], items: html, knobs: knobs });
    });
    return out.map(function (r) {
      return '<div class="row fn-' + (r.colour || 'none') + (/^(comp|gate)$/.test(r.colour) || !r.label || r.side ? '' : ' inl') + '">' +
        (r.label ? '<div class="rlab' + (leds && /^(comp|gate)$/.test(r.colour) ? ' leds' : '') + '"><i' + (DOT[r.colour] === '#17181a' ? ' class="dk"' : '') + ' style="background:' + DOT[r.colour] + '"></i>' + esc(r.label) + (leds && /^(comp|gate)$/.test(r.colour) ? ledLine(r.colour, leds === 'blank') : '') + '</div>' : '') +
        '<div class="rgrp' + (r.side ? ' side' : '') + '">' + r.items + '</div></div>';
    }).join('');
  }
  function anyMapped(rows, m) {                  // does the plug-in have anything in these rows?
    return rows.some(function (r) { return r[2].some(function (it) { return typeof it === 'string' ? m.keys[it.split(':')[1]] !== undefined : !!m.controls[it[0]]; }); });
  }
  var BLANK = '<div class="scope blank" aria-hidden="true"></div>';      // where a meter or graph would be
  function ledsBlank() {
    return '<div class="grled">' + GR_DB.map(function (db) { return '<i class="led"></i><span>' + db + '</span><i class="led"></i>'; }).join('') + '</div>';
  }
  // BUS COMP's VU, a flat dial across the strip: a long needle, its pivot below the glass. kind: 'live', 'off' (the plug-in
  // gives none: Cubase has it for no script) or 'blank' (no compressor: outlines)
  var FLAT = { x: 67, y: 95, r: 90 };
  function vuFlat(kind) {
    var live = kind === 'live', ink = live ? '#c8cacd' : kind === 'off' ? '#6a6d73' : '#43464c', ticks = '', nums = '';
    function at(r, a) { return (FLAT.x + r * Math.sin(a)).toFixed(1) + ' ' + (FLAT.y - r * Math.cos(a)).toFixed(1); }
    [0, 2, 4, 6, 10, 14, 20].forEach(function (db) {
      var a = (40 - db * 4) * Math.PI / 180, p = at(77, a).split(' ');
      ticks += 'M' + at(FLAT.r - 6, a) + 'L' + at(FLAT.r, a);
      if (live) nums += '<text x="' + p[0] + '" y="' + (+p[1] + 3).toFixed(1) + '" font-size="9" text-anchor="middle" fill="#c8cacd">' + db + '</text>';
    });
    var e = 40 * Math.PI / 180;
    return '<svg class="scope ' + (kind === 'blank' ? 'blank' : 'vu' + (live ? '' : ' off')) + '" viewBox="0 0 134 42" ' +
      (kind === 'blank' ? 'aria-hidden="true"' : 'role="img" aria-label="Gain reduction' + (live ? '' : ': not available for this plug-in') + '"') + '>' +
      '<path d="M' + at(FLAT.r, -e) + 'A' + FLAT.r + ' ' + FLAT.r + ' 0 0 1 ' + at(FLAT.r, e) + '" fill="none" stroke="' + (live ? '#6a6d73' : '#45474c') + '"/><path d="' + ticks + '" fill="none" stroke="' + ink + '" stroke-width="1.1"/>' + nums +
      (kind === 'blank' ? '' : live ? '<line class="needle" data-pivot="' + FLAT.x + ' ' + FLAT.y + '" x1="67" y1="50" x2="67" y2="7" stroke="#e8e8e8" stroke-width="1.6" stroke-linecap="round"/>' :
        '<path d="M' + at(50, e) + 'L' + at(86, e) + '" stroke="#45474c" stroke-width="1.4"/>') + '</svg>';
  }
  // the LEDs alone, on their section's title line: 3 to 20 dB from left to right
  function ledLine(which, blank) {
    var out = '';
    for (var n = GR_DB.length - 1; n >= 0; n--) out += '<i class="led' + (blank ? '' : which === 'gate' ? ' g' : n < 2 ? ' r' : ' o') + '"' + (blank ? '' : ' data-gr="' + which + '" data-db="' + n + '"') + '></i>';
    return '<span class="ledline' + (blank ? ' blank" aria-hidden="true"' : '" role="img" aria-label="' + (which === 'gate' ? 'Gate' : 'Compressor') + ' gain reduction" title="Gain reduction: 3, 6, 10, 14, 20 dB"') + '>' + out + '</span>';
  }
  function eqGraph(m) { return !shows('eqg') ? '' : m.eq ? curveSvg(m.eq) : BLANK; }     // (an outline where a strip has no curve)
  function curveSvg(pts) {
    var d = '', f = 'M0 35';
    pts.forEach(function (db, i) {
      var x = (i / (pts.length - 1) * 172).toFixed(1), y = (35 - db * 35 / 18).toFixed(1);
      d += (i ? ' L' : 'M') + x + ' ' + y; f += ' L' + x + ' ' + y;
    });
    return '<svg class="scope" viewBox="0 0 172 70" preserveAspectRatio="none" role="img" aria-label="EQ curve"><path d="M0 35H172M43 0V70M86 0V70M129 0V70" stroke="#26301a"/>' +
      '<path d="' + f + ' L172 35 Z" class="eqfill"/><path d="' + d + '" class="eqline" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>';
  }
  // the UC1's gain-reduction LEDs, on a narrow strip: 3 to 20 dB, compressor left, gate right (meters() lights them)
  var GR_DB = [20, 14, 10, 6, 3];
  function grLeds() {
    return '<div class="grled" role="img" aria-label="Gain reduction in dB: compressor, gate">' + GR_DB.map(function (db, i) {
      return '<i class="led ' + (i < 2 ? 'r' : 'o') + '" data-gr="comp" data-db="' + i + '"></i><span>' + db + '</span><i class="led g" data-gr="gate" data-db="' + i + '"></i>';
    }).join('') + '</div>';
  }
  var potN = 0;
  function potHtml(field, label, v, text, side) {
    var gid = 'vc' + (potN++);
    var r = (-135 + 270 * Math.max(0, Math.min(1, v))).toFixed(1);
    text = dec1(text);
    var bare = side === 'bare';
    return '<div class="pot' + (bare ? ' bare' : side ? ' side' : '') + '" title="' + esc(label + ': ' + text) + '"><svg width="40" height="40" viewBox="0 0 40 40" data-field="' + field + '" tabindex="0" role="slider" aria-label="' + esc(label) + '" aria-valuetext="' + esc(text) + '">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3b3d41"/><stop offset=".28" stop-color="#8a8d93"/><stop offset=".62" stop-color="#6a6d73"/><stop offset="1" stop-color="#2c2d30"/></linearGradient>' +
      '<linearGradient id="' + gid + 'h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".4" stop-color="#fff" stop-opacity=".06"/><stop offset=".6" stop-opacity=".04"/><stop offset="1" stop-opacity=".34"/></linearGradient></defs>' +
      '<path d="M8.7 31.3A16 16 0 1 1 31.3 31.3" fill="none" stroke="#9a9da3" stroke-width="0.9"/><g transform="translate(0 -1.6)"><circle cx="20" cy="24" r="13" fill="#000" opacity=".4"/>' +
      '<circle cx="20" cy="22" r="12.5" fill="url(#' + gid + ')" stroke="#0c0d0e" stroke-width=".7"/><circle cx="20" cy="20" r="11.3" fill="#232427"/>' +
      '<circle cx="20" cy="20" r="11" fill="url(#' + gid + 'h)" stroke="#fff" stroke-opacity=".28" stroke-width=".7"/>' +
      '<line x1="20" y1="9.2" x2="20" y2="19" stroke="#f2f2f2" stroke-width="2.2" style="transform:rotate(' + r + 'deg)"/></g></svg>' +
      (bare ? '' : (side ? '<div class="lv">' : '') + '<div class="l" title="' + esc(label) + '">' + esc(label) + '</div><div class="v">' + esc(text) + '</div>' + (side ? '</div>' : '')) + '</div>';
  }

  // ---------------------------------------------------------------- Cubase CS
  // Cubase's own channel (slot 0 of the script's list): its pre-filter and EQ under a bar of its own, after
  // EQ on every track (where Cubase has it is on the routing screen). Open, its
  // knobs take the plug-in's place, whose sections stay as bars, and the UC1 is on it (services/mixer.py)
  function cubeOf(m) { for (var i = 0; i < m.inserts.length; i++) if (m.inserts[i].slot === 0) return m.inserts[i]; return null; }
  function csOpen(m) { return m.shown === 0 && !!cubeOf(m); }
  // the plug-in the strip goes back to: the one shown before, else the first the UC1 knows, else the first
  function plugBehind(m) {
    var L = m.inserts.filter(function (x) { return x.slot > 0 && !(m.bc && m.bc.slot === x.slot); }), last = m.behind < 127 ? m.behind : lastPlug[m.name];
    return L.filter(function (x) { return x.slot === last; })[0] || L.filter(function (x) { return x.mapped; })[0] || L[0] || null;
  }
  function openCs(i, m) {
    if (!m.sel) post('set', { strip: i, field: SW_FIELD.sel, value: 1 });      // the UC1 follows the selected track
    post('pick', { strip: i, slot: 0 });
  }
  function closeCs(i) { post('pick', { strip: i, slot: 127 }); }
  var CHEV = '<svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
  function csBar(m, open) {
    var c = cubeOf(m);
    return '<div class="sec csb' + (open ? '' : ' folded') + (c ? '' : ' none') + '"><div class="bhead"><button type="button" class="fold" data-cs="1"' + (c ? '' : ' disabled') + ' aria-expanded="' + open +
      '" title="' + (!c ? 'This track has none' : open ? 'Back to the plug-in' : 'Cubase\u2019s own pre-filter and EQ, on the UC1 too') + '">' + CHEV + '<b>' + word('CUBASE CS') + '</b></button><span class="keys">' + (c ? '<button type="button" class="hk' + (c.on ? ' on' : '') + '" data-bypass="0" aria-pressed="' + !!c.on + '" title="Cubase\u2019s channel in or out"><i></i><span>IN</span></button>' : '') + '</span></div></div>';
  }
  function csZone(m, more) { return '<div class="sec izone cszone"><div class="block"><div class="brows">' + eqGraph(m) + (thin ? thinKnobs(THIN.eq, m) : rowsHtml(CUBE, m, false)) + '</div></div>' + more + '</div>'; }
  var PARTS = [['pre', 'PRE'], ['flt', 'FILTERS'], ['dyn', 'DYNAMICS'], ['eq', 'EQ']];
  function shutBars() {
    return '<div class="sec shut">' + PARTS.filter(function (p) { return shows(p[0]); }).map(function (p) {
      return '<div class="bhead folded"><button type="button" class="fold" data-cs="1"' + (single() ? ' data-then="' + p[0] + '"' : '') + ' aria-expanded="false" title="Back to the plug-in">' + CHEV + '<b>' + word(p[1]) + '</b></button></div>';
    }).join('') + '</div>';
  }

  // ---------------------------------------------------------------- the routing screen
  // Two lines. The track: its inserts and Cubase's channel strip, in the order Cubase has them. The shown plug-in:
  // its filters, EQ and dynamics in the order it's routed (what ROUTING shows on the UC1), a part that feeds the
  // dynamics' side-chain on a line of its own below, up into DYN. Grey: switched off, or nothing in it in use
  function routeBox(x, y, w, t, on, part) {
    return '<g class="' + (!on ? 'no' : part ? 'p-' + part : '') + '"><rect x="' + (x - w / 2) + '" y="' + (y - 7) + '" width="' + w + '" height="14" rx="2"/><text x="' + x + '" y="' + (y + 3) + '">' + t + '</text></g>';
  }
  // Over them, where the track comes from and goes. At the top of every strip; a narrow one's in the same places, shorter
  var sides = false;                                // a side-chain on any of the eight: room for its line on all, so they stay level
  function routeHtml(m, ins) {
    var c = cubeOf(m), y = 12, d = '', out = '', say = '', o = ins && !ins.pending ? m.order : '', sc = m.sc || '', W = thin ? 80 : 136, R = W - 4, mid = W / 2;
    var ends = [['IN', 'Input', m.input], ['OUT', 'Output', m.output]].map(function (x) {
      return '<div><span>' + x[0] + '</span><b title="' + x[1] + ': ' + esc(x[2] || 'none') + '">' + esc(x[2] || '\u2013') + '</b></div>';
    }).join('');
    var some = m.inserts.some(function (x) { return x.slot > 0; }), A = thin ? ['INS', 28, some] : ['INSERTS', 50, some], B = thin ? ['CS', 28, c && c.on] : ['CUBASE CS', 56, c && c.on];
    if (!c) { d += 'M4 12H' + R; out += routeBox(mid, y, A[1], A[0], some); say = 'Inserts'; }
    else {
      var L = c.before ? [B, A] : [A, B], x0 = 9 + L[0][1] / 2, x1 = W - 9 - L[1][1] / 2;
      d += 'M2 12H' + (W - 2); out += routeBox(x0, y, L[0][1], L[0][0], L[0][2]) + routeBox(x1, y, L[1][1], L[1][0], L[1][2]);
      say = c.before ? 'Cubase CS, then the inserts' : 'Inserts, then Cubase CS';
    }
    if (!o) out += '<text class="none" x="' + mid + '" y="38">NO ROUTING</text>';
    else {
      var X = thin ? [14, 40, 66] : [25, 68, 111], bw = thin ? 22 : 30, N = { F: ['FILT', 'flt', 'filters'], E: ['EQ', 'eq', 'EQ'], D: ['DYN', 'dyn', 'dynamics'] }, at = o.indexOf('D'), said = [];
      d += 'M2 34H' + (W - 2);
      if (sc) d += 'M' + (X[at - sc.length] - (thin ? 13 : 20)) + ' 34V54H' + X[at] + 'V41';
      o.split('').forEach(function (p, n) {
        var side = sc.indexOf(p) >= 0;
        out += routeBox(X[n], side ? 54 : 34, bw, N[p][0], !autoOff(N[p][1], m), p);
        said.push(N[p][2] + (side ? ' (side-chain)' : ''));
      });
      if (sc) out += '<path class="tip" d="M' + (X[at] - 3) + ' 46L' + X[at] + ' 41.5L' + (X[at] + 3) + ' 46Z"/>' + (thin ? '' : '<text class="sc" x="' + (X[at] + 4) + '" y="57">S/C</text>');
      say += '. ' + said.join(', ');
    }
    return '<div class="sec route"><div class="lcd"><div class="ends">' + ends + '</div><svg viewBox="0 0 ' + W + (sides ? ' 66" class="sides"' : ' 45"') + ' role="img" aria-label="Routing: ' + say + '"><title>' + say + '</title><path class="ln" d="' + d + '"/><path class="cut" d="M2 23H' + (W - 2) + '"/>' + out + '</svg></div></div>';
  }

  // ---------------------------------------------------------------- one strip
  function zoneHtml(m, i) {
    var ins = shownInsert(m), head = '';
    if (thin) return thinZone(m, i, ins);
    if (!ins && !isVca(m) && !bcInsert(m)) return '<div class="znote">' + (shows('ins') && view.ins !== 'off' ? 'Click a slot above to add a plug-in.' : 'No insert on this track.') + '</div>';   // (the row above already says "No inserts")
    var none = !ins;                              // a VCA, or a compressor alone, below: every place, with nothing in it
    if (none) ins = { kind: 'strip' };
    else if (ins.pending) return '<div class="znote">Loading ' + esc(nameOf(ins)) + '\u2026</div>';
    var mapped = Object.keys(m.controls).length > 0;
    if (!mapped && !none) return head + '<div class="nomap"><b>No UC1 map for this plug-in yet</b><p>Map it to the UC1 once, and its controls take those places here and on the UF8.</p><a class="btnlink" href="mapping.html#plugins' + (ins.cid ? '/' + esc(ins.cid) : '') + '">Map on the Plugins page</a></div>';
    var named = ins.kind === 'fx' || ins.kind === 'other', out = head;
    var tk = anyMapped(EQ, m) ? headKey('9', m.keys['9'] ? 'G' : 'E', m.keys) + headKey('10', 'IN', m.keys) : '';
    return out + (shows('pre') ? block(m, i, 'pre', 'PRE', PRE, '', '', named) : '') +
      (shows('flt') ? block(m, i, 'flt', 'FILTERS', FLT, '', headKey('54', 'IN', m.keys), named) : '') +
      (shows('dyn') ? dynBlock(m, i, ins, named) : '') +
      (shows('eq') || named ? block(m, i, 'eq', named ? 'UC1 MAP' : 'EQ', EQ, eqGraph(m), tk, named) : '');      // (an effect's own controls sit here)
  }
  // a narrow strip's: each section's graph or lights, its IN switch and small knobs
  function thinKnobs(list, m) {
    return '<div class="ritems tk">' + list.map(function (it) { return typeof it === 'string' ? keyHtml(it, m.keys) : knobHtml(m, it[0], it[1], m.controls[it[0]], it[2], false); }).join('') + '</div>';
  }
  function thinZone(m, i, ins) {
    if (ins && ins.pending) return '<div class="znote">Loading\u2026</div>';
    var part = function (w, title, rows, inside, keys) {
      var fd = isFolded(i, w, m), has = anyMapped(rows, m);
      return '<div class="block ' + w + 'b' + (fd ? ' folded' : '') + (autoOff(w, m) ? ' out' : '') + (has ? '' : ' none') + '">' + foldHead(w, title, has ? keys : '', fd) + '<div class="brows">' + inside(has) + '</div></div>';
    };
    return (shows('flt') ? part('flt', 'FILTERS', FLT, function () { return fltRows(m, false) + thinKnobs(THIN.flt, m); }, headKey('54', 'IN', m.keys)) : '') +
      (shows('dyn') ? part('dyn', 'DYNAMICS', CS_DYN, function (has) { return '<div class="grrow' + (has ? '' : ' blank" aria-hidden="true') + '">' + (has ? grLeds() : ledsBlank()) + '</div>' + thinKnobs(THIN.cs, m); }, headKey('22', 'IN', m.keys)) : '') +
      (shows('eq') ? part('eq', 'EQ', EQ, function () { return eqGraph(m) + thinKnobs(THIN.eq, m); }, headKey('10', 'IN', m.keys)) : '');
  }
  // Options > Layout > Knobs: Console. DYNAMICS and EQ in two columns half a knob apart, what sets the amount at the left, as on an
  // SSL channel strip and the UC1. Between the parts a stepped line, or with panels on, panels in its shape. Places in pixels from the
  // top of the part; a knob with its name and value is 67 tall, and nothing is nearer than 4 to a line
  function placed(cls, y, html) { return html.replace('<div class="cell', '<div style="top:' + y + 'px" class="' + cls + ' cell'); }
  function partName(y, t) { return '<b class="kname" style="top:' + y + 'px">' + t + '</b>'; }
  function kcols(h, line, shapes, html) {
    var svg = '<svg class="ksteps" viewBox="0 0 150 ' + h + '" preserveAspectRatio="none" aria-hidden="true">';
    return '<div class="kcols" style="height:' + h + 'px">' + svg + (option('panels') === 'off' ? '<path class="kline" d="' + line + '"/>' :
      shapes.map(function (s) { return '<path style="fill:var(--f-' + s[0] + ')" d="' + s[1] + 'Z"/>'; }).join('')) + '</svg>' + html + '</div>';
  }
  // where everything is, with the values under the knobs, and without: the lines (a step: left, right), the bands' names, the
  // knobs on the left, those on the right, the switches
  var EQ_AT = { always: { h: 443, line: [[74, 100], [220, 220], [366, 338]], name: [4, 82, 228, 374], l: [2, 79, 148, 225, 294, 371], r: [27, 122, 260, 344], key: [4, 419] },
                touch: { h: 336, line: [[57, 83], [167, 167], [277, 249]], name: [4, 65, 175, 285], l: [2, 62, 112, 172, 222, 282], r: [27, 88, 195, 255], key: [4, 311] } },
      DYN_AT = { always: { h: 347, line: [148, 137], name: [4, 156], l: [5, 75, 154, 224], r: [63, 206, 275], key: [4, 23, 42, 300, 319] },
                 touch: { h: 292, line: [125, 118], name: [4, 133], l: [5, 65, 131, 184], r: [63, 187, 239], key: [4, 23, 42, 248, 267] } };
  function eqCols(m) {
    var A = EQ_AT[option('values')] || EQ_AT.always, a = A.line[0], b = A.line[1], c = A.line[2];
    var k = function (side, y, id, label, col) { return placed(side, y, knobHtml(m, id, label, m.controls[id], col, false)); };
    return kcols(A.h, 'M4 ' + a[0] + 'H71L87 ' + a[1] + 'H146M4 ' + b[0] + 'H146M4 ' + c[0] + 'H75L91 ' + c[1] + 'H146',
      [['eq1', 'M3 0H147V' + (a[1] - 1.5) + 'H87.8L71.8 ' + (a[0] - 1.5) + 'H3'], ['eq2', 'M3 ' + (a[0] + 1.5) + 'H70.2L86.2 ' + (a[1] + 1.5) + 'H147V' + (b[0] - 1.5) + 'H3'],
       ['eq1', 'M3 ' + (b[0] + 1.5) + 'H147V' + (c[1] - 1.5) + 'H90.1L74.1 ' + (c[0] - 1.5) + 'H3'], ['eq2', 'M3 ' + (c[0] + 1.5) + 'H75.9L91.9 ' + (c[1] + 1.5) + 'H147V' + (A.h - 1) + 'H3']],
      ['HF', 'HMF', 'LMF', 'LF'].map(function (t, n) { return partName(A.name[n], t); }).join('') +
      [[2, 'Gain', 'hf'], [4, 'Gain', 'hmf'], [6, 'Q', 'hmf'], [7, 'Gain', 'lmf'], [9, 'Q', 'lmf'], [11, 'Gain', 'lf']].map(function (x, n) { return k('kl', A.l[n], x[0], x[1], x[2]); }).join('') +
      placed('kr ks', A.key[0], keyHtml('key:8:BELL', m.keys)) + [[3, 'hf'], [5, 'hmf'], [8, 'lmf'], [10, 'lf']].map(function (x, n) { return k('kr', A.r[n], x[0], 'Freq', x[1]); }).join('') + placed('kr ks', A.key[1], keyHtml('key:11:BELL', m.keys))) +
      rowsHtml([EQ[4]], m, false);
  }
  function dynCols(m, has) {
    var A = DYN_AT[option('values')] || DYN_AT.always, a = A.line;
    var k = function (side, y, id, label, c) { return placed(side, y, knobHtml(m, id, label, m.controls[id], c, false)); }, sw = function (side, n, spec) { return placed(side + ' ks', A.key[n], keyHtml(spec, m.keys)); };
    return kcols(A.h, 'M4 ' + a[0] + 'H82V' + a[1] + 'H146', [['comp', 'M3 0H147V' + (a[1] - 1.5) + 'H80.5V' + (a[0] - 1.5) + 'H3'], ['gate', 'M3 ' + (a[0] + 1.5) + 'H83.5V' + (a[1] + 1.5) + 'H147V' + (A.h - 1) + 'H3']],
      partName(A.name[0], 'COMP') + partName(A.name[1], 'GATE') +
      k('kl', A.l[0], 29, 'Ratio', 'comp') + k('kl', A.l[1], 27, 'Rel', 'comp') + k('kl', A.l[2], 26, 'Range', 'gate') + k('kl', A.l[3], 23, 'Rel', 'gate') +
      sw('kr', 0, 'key:20:FAST') + sw('kr', 1, 'key:21:PEAK') + sw('kr', 2, 'key:26:S/C') + k('kr', A.r[0], 28, 'Thresh', 'comp') +
      (!grOn('leds') ? '' : (has ? grLeds() : ledsBlank())) + k('kr', A.r[1], 25, 'Thresh', 'gate') + k('kr', A.r[2], 24, 'Hold', 'gate') +
      sw('kl', 3, 'key:23:EXP') + sw('kl', 4, 'key:24:FAST'));
  }
  function block(m, i, w, title, rows, top, keys, named) {
    var fd = isFolded(i, w, m), has = anyMapped(rows, m);
    return '<div class="block ' + w + 'b' + (fd ? ' folded' : '') + (autoOff(w, m) ? ' out' : '') + (has ? '' : ' none') + '">' + foldHead(w, title, has ? keys : '', fd) +
           '<div class="brows">' + top + (w === 'flt' ? fltRows(m, named) : w === 'eq' && !named && option('knobs') === 'console' ? eqCols(m) : rowsHtml(rows, m, named)) + '</div></div>';
  }
  // DYNAMICS, on every strip: all its places, so it and EQ sit on the same lines everywhere
  function dynBlock(m, i, ins, named) {
    var fd = isFolded(i, 'dyn', m), has = anyMapped(CS_DYN, m), lit = has && (ins.kind === 'strip' || ins.kind === 'comp');
    return '<div class="block dynb' + (fd ? ' folded' : '') + (autoOff('dyn', m) ? ' out' : '') + (has ? '' : ' none') + '">' + foldHead('dyn', 'DYNAMICS', has ? headKey('22', 'IN', m.keys) : '', fd) +
           '<div class="brows">' + (!named && option('knobs') === 'console' ? dynCols(m, lit) : rowsHtml(CS_DYN, m, named, !grOn('leds') ? '' : lit ? 'on' : 'blank')) + '</div></div>';
  }
  // BUS COMP, on every strip: the track's compressor on the UC1's centre section, beside whatever the sections above show.
  // It follows EQ, and stays in view while those sections scroll (a low window has no room for that: bcScrolls). Its needle moves for SSL's plug-ins, whose own meters give it
  function bcHtml(m) {
    var ins = bcInsert(m), it = ins && ins.pending ? null : ins, open = bcOpen(), c = it ? m.bc.controls : {};
    function k(id, label) { return knobHtml(m, id, label, c[id], 'bus', false); }
    var IN = !it ? '' : '<button type="button" class="hk' + (it.on ? ' on' : '') + '" data-bypass="' + it.slot + '" aria-pressed="' + !!it.on + '" title="' + (it.on ? 'On: click to bypass' : 'Bypassed: click to turn on') + '"><i></i><span>IN</span></button>';
    return '<div class="sec bcs' + (open ? '' : ' closed') + '"><div class="block bcb' + (open ? '' : ' folded') + (it ? '' : ' none') + (it && !it.on ? ' bcout' : '') + '">' + foldHead('bc', 'BUS COMP', IN, !open) +
      (!open ? '' : '<div class="brows"><div class="bcv' + (grOn('bcvu') ? '' : ' only') + '" title="' + esc(ins ? ins.name : '') + '"><em>' + esc(!ins ? '' : it ? nameOf(it) : 'Loading\u2026') + '</em>' + (!grOn('bcvu') ? '' : vuFlat(!it ? 'blank' : m.gr && m.gr.bus != null && /\bSSL\b/i.test(it.name) ? 'live' : 'off')) + '</div>' +
      (thin ? '<div class="ritems tk">' + THIN.bus.map(function (x) { return k(x[0], x[1]); }).join('') + '</div>' :
        '<div class="row fn-comp"><div class="rgrp"><div class="ritems">' + k(18, 'Thresh') + k(19, 'Makeup') + k(20, 'Mix') + '</div><div class="ritems four">' + k(16, 'Attack') + k(17, 'Rel') + k(14, 'Ratio') + k(15, 'S/C') + '</div></div></div>') + '</div>') + '</div></div>';
  }
  // SENDS, over the pan and fader: the ones the track has in Cubase, two to a row, each with on or off and before or
  // after the fader beside its knob, and where it goes and its level below. CUES, the same for the Control Room's cue
  // mixes. f: the script's fields for the first one's level, on and pre-fader
  var SENDS = { snd: { list: 'sends', title: 'SENDS', one: 'Send', none: 'No sends', f: [2, 13, 21] }, cue: { list: 'cues', title: 'CUES', one: 'Cue', none: 'No cue mixes', f: [31, 35, 39] } };
  function sendAt(m, f) { var w = f >= 31 ? SENDS.cue : SENDS.snd; return m[w.list][f - w.f[0]]; }      // by its level's field
  var NO_SEND = '<div class="cell no" aria-hidden="true"><div class="hole"></div></div>';
  function sendsHtml(m, w) {
    var S = SENDS[w], fd = !!fold[w] || (single() && csOpen(m)), out = '', n = 0;
    (m[S.list] || []).forEach(function (sd, k) {
      if (!sd[2]) return;
      n++;
      if (thin) { out += thinSend(sd, S, k); return; }
      var v = Math.max(0, Math.min(1, sd[0])), vu = valUnit(sd[1] || '-\u221e', S.f[0] + 's' + k), on = !!sd[3], pre = !!sd[4], to = esc(sd[2]), one = S.one + ' ' + (k + 1);
      out += '<div class="cell duo lb send' + (on ? '' : ' off') + (turned[curStrip + 'f' + (S.f[0] + k)] ? ' said' : '') + '">' + beside('<div class="knob" tabindex="0" role="slider" aria-label="' + one + ', ' + to + '" aria-valuetext="' + esc(sd[1]) + '" data-field="' + (S.f[0] + k) + '" style="--a:' + (v * 270).toFixed(1) +
        'deg"><div><div class="capk" style="--cap:' + CAP.add + '"><b><i></i></b></div></div></div>',
        '<div class="sbt"><button type="button" class="byp' + (on ? '' : ' off') + '" data-flip="' + (S.f[1] + k) + '" aria-pressed="' + on + '" aria-label="' + one + ' on" title="' + (on ? 'On: click to switch off' : 'Off: click to switch on') + '">' + POWER + '</button>' +
        '<button type="button" class="prepost' + (pre ? ' on' : '') + '" data-flip="' + (S.f[2] + k) + '" aria-pressed="' + pre + '" aria-label="' + one + ' before the fader" title="' + (pre ? 'Before the fader: click for after' : 'After the fader: click for before') + '">' + (pre ? 'PRE' : 'POST') + '</button></div>') +
        '<div class="l" title="' + one + ': ' + to + '">' + to + '</div><div class="vw"><div class="v">' + esc(vu[0]) + '</div>' + (vu[1] && /\d/.test(vu[0]) ? '<small class="u' + (vu[1] === 'dB' ? ' db' : '') + '">' + esc(vu[1]) + '</small>' : '') + '</div></div>';
    });
    return '<div class="sec sends' + (w === 'cue' ? ' cues' : '') + (fd ? ' folded' : '') + (n ? '' : ' none') + '">' + foldHead(w, S.title, '', fd) + '<div class="brows"><div class="ritems two">' + (out || (isVca(m) ? NO_SEND + NO_SEND : '<div class="znote">' + (thin ? 'None' : S.none) + '</div>')) + '</div></div></div>';
  }
  // on a narrow strip: a small knob and its level; where it goes is in its tip, dimmed is off
  function thinSend(sd, S, k) {
    var v = Math.max(0, Math.min(1, sd[0])), vu = valUnit(sd[1] || '-\u221e', S.f[0] + 's' + k), what = S.one + ' ' + (k + 1) + ', ' + esc(sd[2]);
    return '<div class="cell send' + (sd[3] ? '' : ' off') + '" title="' + esc(sd[2]) + (sd[3] ? '' : ' (off)') + (sd[4] ? ', before the fader' : '') + '"><div class="knob" tabindex="0" role="slider" aria-label="' + what + '" aria-valuetext="' + esc(sd[1]) + '" data-field="' + (S.f[0] + k) +
      '" style="--a:' + (v * 270).toFixed(1) + 'deg"><div><div class="capk" style="--cap:' + CAP.add + '"><b><i></i></b></div></div></div><div class="vw"><div class="v">' + esc(vu[0]) + '</div></div></div>';
  }
  // the kinds' colours: yours (Options; the UF8's slot keys show the same), else the built-in ones
  var KIND_COL = {}, KIND_BUILT = { strip: '#3fc9d6', eq: '#f2dc3a', comp: '#6bdc86', fx: '#ff7dbd', other: '#f2f2f2' }, kindSw = {}, kindMine = null, kindSig = '';
  function kinds() {
    var mine = kindMine || (state && state.mixer && state.mixer.kinds) || {}, sg = JSON.stringify(mine);
    if (sg === kindSig) return;
    kindSig = sg; KIND_COL.cubase = '#b8bcc4';
    Object.keys(KIND_BUILT).forEach(function (k) {
      KIND_COL[k] = mine[k] ? Look.hexOf(mine[k]) : KIND_BUILT[k];
      document.documentElement.style.setProperty('--k-' + k, KIND_COL[k]);
    });
    for (var w in kindSw) { kindSw[w].set(KIND_COL[w]); kindSw[w].back.disabled = !mine[w]; }
    redraw();
  }
  function setKinds(o) {                          // shown at once; the bridge has it in a second or two
    var now = kindMine || (state && state.mixer && state.mixer.kinds) || {}, all = {};
    Object.keys(KIND_BUILT).forEach(function (k) { all[k] = o[k] !== undefined ? o[k] : now[k] || null; });
    kindMine = all; kinds();
    fetch('/api/kinds', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kinds: o }) }).then(function (r) { if (!r.ok) throw new Error(r.status); })
      .catch(function () { kindMine = null; kinds(); toast('Couldn\u2019t save the colors.', true); });
    setTimeout(function () { kindMine = null; }, 4000);
  }
  (function () {
    var box = document.getElementById('kinds');
    if (!box || location.port === '8760') { if (box) box.hidden = true; return; }      // (needs the app)
    var W = { strip: ['Channel strip', 'Strip'], eq: ['EQ', 'EQ'], comp: ['Compressor', 'Comp'], fx: ['Effects', 'Effects'], other: ['Other', 'Other'] };
    Object.keys(W).forEach(function (k) {
      var cell = document.createElement('div'), name = document.createElement('span'), back = document.createElement('button');
      function put(c) { var o = {}; o[k] = c; setKinds(o); }
      cell.setAttribute('data-kind', k); name.textContent = W[k][1];
      back.type = 'button'; back.textContent = '\u00d7'; back.disabled = true; back.title = 'Back to the default color'; back.setAttribute('aria-label', W[k][0] + ': default color'); back.onclick = function () { put(null); };
      kindSw[k] = Look.swatch(KIND_BUILT[k], W[k][0] + ': color', put); kindSw[k].back = back;
      cell.appendChild(kindSw[k]); cell.appendChild(back); cell.appendChild(name);
      box.querySelector('.krows').appendChild(cell);
    });
  })();
  function listHtml(m, rows) {                    // the full list: every slot up to the fullest strip's last
    var by = {}, out = '<div class="list">';
    m.inserts.forEach(function (it) { by[it.slot] = it; });
    for (var n = 1; n <= rows; n++) {
      var it = by[n];
      if (!it) { out += '<button type="button" class="li none" data-add="' + n + '" title="Add a plug-in to slot ' + n + '"><span class="n">' + n + '</span><span class="nm">Empty</span><span class="plus" aria-hidden="true">+</span></button>'; continue; }
      out += '<div class="li' + (atWork(m, it.slot) ? ' on' : '') + (workOf(m, it) === 'bc' ? ' bc' : '') + (it.on ? '' : ' off') + '"><button type="button" class="pick" data-slot="' + it.slot + '" title="' + esc(it.name) + '">' +
        '<span class="n">' + n + '</span>' + chip(m, it) + '<span class="nm">' + esc(nameOf(it)) + '</span></button>' + copyBtns(it) + replaceBtn(it) + bypassBtn(it) + removeBtn(it) + '</div>';
    }
    return out + '</div>';
  }
  function replaceBtn(it) {
    return '<button type="button" class="rep" data-replace="' + it.slot + '" aria-label="Replace ' + esc(nameOf(it)) + '" title="Replace with another plug-in">' +
      '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h13l-3-3"/><path d="M20 16H7l3 3"/></svg></button>';
  }
  // the settings of a plug-in, copied to the same one elsewhere: Paste shows where it can go
  function copyBtns(it) {
    var c = state && state.mixer.clip, n = esc(nameOf(it));
    var can = c && it.slot && (c.cid && it.cid ? c.cid === it.cid : c.name === it.name);
    return (it.slot && !it.pending ? '<button type="button" class="cpy" data-copy="' + it.slot + '" aria-label="Copy the settings of ' + n + '" title="Copy its settings">' +
      '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M9 9h11v11H9z"/><path d="M15 5V4H4v11h1"/></svg></button>' : '') +
      (can ? '<button type="button" class="cpy pst" data-paste="' + it.slot + '" aria-label="Paste settings into ' + n + '" title="Paste the settings copied from ' + esc(c.track) + '">' +
      '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg></button>' : '');
  }
  function removeBtn(it) {
    return '<button type="button" class="rem" data-remove="' + it.slot + '" aria-label="Remove ' + esc(nameOf(it)) + ' from slot ' + it.slot + '" title="Remove from the slot">' +
      '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
  }
  var POWER = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 3v8"/><path d="M6.3 7.3a8 8 0 1 0 11.4 0"/></svg>';
  function bypassBtn(it) {
    return '<button type="button" class="byp' + (it.on ? '' : ' off') + '" data-bypass="' + it.slot + '" aria-label="' + (it.on ? 'Bypass' : 'Turn on') + ' ' + esc(nameOf(it)) + '" title="' + (it.on ? 'On: click to bypass' : 'Bypassed: click to turn on') + '">' +
      POWER + '</button>';
  }
  // a VCA has a fader, CUT, SOLO, SEL and automation, no more: its other places are drawn faint and dashed (.vca in
  // mixer.css), and in place of its inserts is the button that shows only what is on it
  function isVca(m) { return m.type === 'VCA'; }
  function spillBtn(m) {
    var on = state.mixer.spill === m.name;
    return '<button type="button" class="spl' + (view.ins === 'list' ? ' row' : view.ins === 'squares' && !thin ? ' sq' : '') + (on ? ' on' : '') + '" data-spill aria-pressed="' + on + '" title="' + (on ? 'Every channel again' : 'Only this VCA and its tracks, on the UF8 too') + '">' + (on ? 'Show all' : 'Spill') + '</button>';
  }
  function slotsHtml(m, rows) {
    if (view.ins === 'off') return '';
    if (isVca(m)) return (thin || view.ins !== 'boxes' ? '' : '<div class="boxes na" aria-hidden="true">' + new Array(9).join('<span class="box empty"></span>') + '</div>') + spillBtn(m);
    if (view.ins === 'list') return listHtml(m, rows);
    var by = {}, ins = rowInsert(m);
    m.inserts.forEach(function (it) { by[it.slot] = it; });
    var out = '<div class="boxes">';
    for (var n = 1; n <= 8; n++) {
      var it = by[n];
      if (!it) { out += '<button type="button" class="box empty" data-add="' + n + '" title="' + n + ': empty \u2013 click to add a plug-in" aria-label="Slot ' + n + ': empty, add a plug-in"></button>'; continue; }
      out += '<button type="button" class="box' + (atWork(m, it.slot) ? ' on' : '') + (workOf(m, it) === 'bc' ? ' bc' : '') + (it.on ? '' : ' off') + (it.pending ? ' pending' : '') + '" data-slot="' + it.slot + '" style="--k:' + KIND_COL[it.kind] +
        '" title="' + n + ': ' + esc(nameOf(it)) + (it.on ? '' : ' (bypassed)') + ({ cs: ', on the UC1\u2019s channel strip', bc: ', on the UC1\u2019s bus compressor' }[workOf(m, it)] || '') + '" aria-label="Slot ' + n + ': ' + esc(nameOf(it)) + '" aria-pressed="' + atWork(m, it.slot) + '"></button>';
    }
    out += '</div>';
    if (thin || view.ins === 'squares') return out;
    var none = !m.inserts.some(function (it) { return it.slot > 0; }) ? 'No inserts' : '';
    // the UC1's two, one line each, on every strip once a track has a compressor
    return out + (pair() ? '<div class="uc2">' + slotRow(m, shownInsert(m), none) + slotRow(m, bcInsert(m), '') + '</div>' : slotRow(m, ins, none));
  }
  function pair() { return shows('bc') && anyBc(); }
  function slotRow(m, ins, none) {
    if (!ins) return '<div class="slot none"' + (none ? '' : ' aria-hidden="true"') + '><span class="nm">' + none + '</span></div>';
    return '<div class="slot on' + (workOf(m, ins) === 'bc' ? ' bc' : '') + (ins.on ? '' : ' off') + (ins.pending ? ' pending' : '') + '" title="' + ins.slot + ': ' + esc(ins.name) + '">' + chip(m, ins) + '<span class="nm">' + esc(nameOf(ins)) + '</span>' +
      copyBtns(ins) + replaceBtn(ins) + removeBtn(ins) + bypassBtn(ins) + '</div>';
  }
  function stripHtml(i, m, u, rows, plug) {
    thin = slim(m);
    potN = i * 100;                                // the V-Pots' gradient IDs: the same every redraw
    var ins = shownInsert(m) || bcInsert(m), col = m.colour || [0, 0, 0], ink = luma(col) > 110 ? '#111' : '#f2f2f2';
    var sel = m.sel, pan = m.pan[1] || 'C';
    var ticks = thin ? '' : MARKS.map(function (t) { return '<div class="tick" style="top:' + t[1] + '%"><i></i>' + t[0] + '</div>'; }).join('');
    // SOLO / CUT / SEL as the UF8's own lamps (as the Controllers page draws them); without a UF8, the same colours
    var ON = { solo: Look.SOLO, cut: Look.CUT, sel: m.name ? col : [242, 242, 242], read: [0, 200, 60], write: [255, 32, 32] };
    function lampOf(k) { return Look.any(u && u[k]) ? u[k] : m[k] ? ON[k] : Look.rest(k === 'sel' ? ON.sel : [255, 255, 255]); }
    function capOf(k) { return Look.shown(lampOf(k)); }
    function lamp(k) {
      return '<button type="button" class="lamp" data-sw="' + k + '" aria-pressed="' + !!m[k] + '" title="' + SW_TIP[k] + '"><i' + (Look.lit(capOf(k)) ? ' class="lit"' : capOf(k) ? ' class="dim"' : '') + ' style="background-color:' + rgb(capOf(k) || [28, 29, 32]) + ';--g:' + rgb(capOf(k) || [0, 0, 0]) + '"></i><span>' + (k === 'read' || k === 'write' ? k.charAt(0).toUpperCase() + '<em>' + k.slice(1).toUpperCase() + '</em>' : k.toUpperCase()) + '</span></button>';
    }
    var lamps = ['solo', 'cut', 'sel'].map(lamp).join(''), autos = ['read', 'write'].map(lamp).join('');
    var db = plain(m.vol[1]) || '-\u221e';
    var grip = '<div class="grip" role="separator" aria-orientation="horizontal" tabindex="0" aria-label="Fader area height" title="Drag to resize the fader area (double-click: default)"></div>';
    var plate = '<div class="tname" title="' + esc(m.name) + '"' + (option('nameCol') === 'off' ? '' : ' style="background:' + (m.name ? rgb(col) + ';color:' + ink : '#1a1b1d') + '"') + '>' + esc(m.name) + '</div>';
    var screen = !screensOn() ? '' : '<div class="lcdwrap">' + (low() ? grip : '') + '<div class="lcd">' +
      (thin ? '' : '<div class="zone">' + esc((plug || csOpen(m)) && ins ? nameOf(ins) : '') + '</div>') +
      '<div class="band" style="background:' + (m.name ? rgb(col) : '#1a1b1d') + '"><b style="background:' + (sel ? '#f4f4f4' : 'transparent') + ';color:' + (sel ? '#111' : ink) + '">' + esc(m.number || (i + 1)) + '</b><i style="color:' + ink + '">' + esc(ins ? TYP[ins.kind] || '' : '') + '</i></div>' +
      '<div class="mid"><div class="meters"><div class="lvl"><i></i></div><div class="lvl"><i></i></div></div>' +
      (grOn('screen') && !thin ? '<div class="grdots"><div data-dots="comp">' + new Array(6).join('<i></i>') + '</div><div data-dots="gate">' + new Array(6).join('<i></i>') + '</div></div>' : '') +
      '<div class="right"><div class="name">' + esc(m.name || '—') + '</div><div class="ro"><b>' + esc(plain(m.vol[1])) + '</b><span>dB</span></div></div></div>' +
      '<div class="low"><div><span>Pan</span><span>' + (isVca(m) ? '' : esc(pan)) + '</span></div><div class="bar"><i style="left:' + Math.max(0, m.pan[0] * 100 - 2).toFixed(1) + '%"></i></div></div></div></div>';
    var open = csOpen(m), cs = open || shows('cs'), back = m;
    if (open) { var pb = plugBehind(m); back = Object.create(m); back.shown = pb ? pb.slot : 127; }
    var insBox = !shows('ins') ? '' : '<div class="sec ins i-' + view.ins + (open ? ' away' : '') + '"><div class="bhead"><button type="button" class="fold" data-foldall="ins" aria-expanded="' + (view.ins !== 'off') + '" title="' + INS_IS[insNext()] + ' (' + keyName(keysFor.ins) + ')">' +
      (view.ins === 'list' ? CHEV.replace('M2 3.5 5 6.5 8 3.5', 'M2 1.5 5 4.5 8 1.5M2 5.5 5 8.5 8 5.5') : CHEV) + '<b>' + word('INSERTS') + '</b></button></div>' + slotsHtml(back, rows) + '</div>';
    var bc = shows('bc') ? bcHtml(m) : '', last = bcScrolls ? bc : '', own = cs ? csBar(m, open) + (open ? csZone(m, last) : '') : '';
    return (low() ? option('names') === 'above' && shows('name') ? plate : '' : screen) + (shows('rt') && !fold.rt ? routeHtml(m, shownInsert(back)) : '') + insBox +
      (open ? shutBars() + own : '<div class="sec izone">' + zoneHtml(m, i) + own + last + '</div>') + (bcScrolls ? '' : bc) + '<div class="fill"></div>' + (sendsUp() ? sendsHtml(m, 'snd') : '') + (shows('cue') ? sendsHtml(m, 'cue') : '') +
      (low() ? screen : '') + '<div class="foot">' + (low() ? '' : grip) + '<div class="panrow">' + (isVca(m) ? '<div class="pot bare"><div class="hole" title="A VCA has no pan"></div></div>' : potHtml(1, 'Pan', m.pan[0], pan, 'bare')) + '</div>' +
      '<div class="fz"><div class="fleft"><div class="lamps">' + lamps + '</div><div class="fbot"><div class="lamps autos">' + autos + '</div><div class="dbro" title="' + esc(db) + ' dB">' + esc(db) + '<small> dB</small></div></div></div>' +
      '<div class="track" data-fader="1" tabindex="0" role="slider" aria-label="Volume" aria-valuetext="' + esc(m.vol[1]) + '"><div class="slotline"></div>' + ticks +
      '<div class="fcap" style="top:' + capTop(m.vol).toFixed(1) + '%"><i></i><i></i><i></i><i class="c"></i><i></i><i></i><i></i></div></div>' +
      '<div class="mtr"><div class="col" data-lv="0">' + lvBars() + '</div><div class="col" data-lv="1">' + lvBars() + '</div></div>' +
      (m.gr && grOn('fader') && !thin ? '<div class="grm" title="Gain reduction"><i data-grm="1"></i></div>' : '') + '</div>' + (plateInFoot() ? plate : '') + '</div>';
  }

  // ---------------------------------------------------------------- meters, every update
  // segmented: 24 blocks, warmer towards the top; plasma: one glowing bar, a single colour (mixer.css)
  function lvBars() { return option('meter') === 'plasma' ? '<b></b>' : ''; }
  // The faders' LEDs are drawn on one canvas over the strips, for all of them: as elements, 48 to a strip, they cost far more to draw
  var barsEl = document.getElementById('bars'), pen = barsEl.getContext('2d'), barsAt = null, ladders = {};
  function placeBars() {                           // where they are: measured when a strip came, went or changed its shape
    var over = mixEl.getBoundingClientRect(), sx = mixEl.scrollLeft, d = window.devicePixelRatio || 1, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
    built.forEach(function (el) { el._cols = null; });
    live.forEach(function (i) {
      var el = built[i];
      if (option('meter') === 'plasma' || isVca(state.mixer.strips[i])) return;
      el._cols = Array.prototype.map.call(el.querySelectorAll('.mtr .col'), function (e) { var r = e.getBoundingClientRect(); return { x: r.left - over.left + sx, y: r.top - over.top, w: r.width, h: r.height }; })
        .filter(function (r) { return r.w > 0 && r.h > 0; });
      el._cols.forEach(function (r) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); });
    });
    barsEl.hidden = x1 === 0;
    if (x1 === 0) { barsAt = null; return; }
    var b = { x: Math.floor(x0) - 2, y: Math.floor(y0) - 2 }, W = Math.ceil(x1 - b.x + 2), H = Math.ceil(y1 - b.y + 2);
    if (barsEl.width !== Math.round(W * d) || barsEl.height !== Math.round(H * d)) { barsEl.width = Math.round(W * d); barsEl.height = Math.round(H * d); barsEl.style.width = W + 'px'; barsEl.style.height = H + 'px'; }
    else { pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, barsEl.width, barsEl.height); }
    barsEl.style.transform = 'translate(' + b.x + 'px,' + b.y + 'px)';
    barsAt = { x: b.x, y: b.y, d: d };
    live.forEach(function (i) { paintBars(built[i], true); });
  }
  function ladder(c) {                             // a column's 24 LEDs, lit and dark: drawn once, then copied from
    var d = barsAt.d, key = c.w.toFixed(2) + '/' + c.h.toFixed(2) + '/' + d;
    if (ladders.of !== meterOn) ladders = { of: meterOn };
    if (ladders[key]) return ladders[key];
    var L = ladders[key] = { d: d }, one = c.h / 24;
    ['lit', 'dark'].forEach(function (w) {
      var s = L[w] = document.createElement('canvas'), g = s.getContext('2d');
      s.width = Math.max(1, Math.round(c.w * d)); s.height = Math.max(1, Math.round(c.h * d)); g.scale(s.width / c.w, d);
      for (var k = 0; k < 24; k++) { g.fillStyle = w === 'lit' ? lvColour(k, 24) : '#161718'; g.fillRect(0, c.h - (k + 1) * one + 0.5, c.w, one - 1); }
    });
    return L;
  }
  function paintBars(el, anew) {
    if (!barsAt || !el._cols || !el._cols.length || !el._at) return;
    var lv = el._at.lv, dim = el.classList.contains('empty') ? 0.45 : 1, key = lv.toFixed(3) + meterOn + dim;      // (the canvas isn't in the strip: dimmed here)
    if (!anew && el._bar === key) return;
    el._bar = key;
    pen.setTransform(barsAt.d, 0, 0, barsAt.d, 0, 0);
    el._cols.forEach(function (c, j) {
      var x = c.x - barsAt.x, y = c.y - barsAt.y, n = Math.max(0, Math.min(24, lv * 24 - j)), full = Math.floor(n), part = n - full, L = ladder(c), one = c.h / 24;
      function rungs(of, a, b, alpha) {            // from a up to b of the 24
        if (b <= a) return;
        var top = c.h - b * one, high = (b - a) * one;
        pen.globalAlpha = alpha * dim; pen.drawImage(of, 0, top * L.d, of.width, high * L.d, x, y + top, c.w, high);
      }
      pen.clearRect(x, y - 1, c.w, c.h + 2);
      rungs(L.dark, full, 24, 1); rungs(L.lit, 0, full, 1); if (part > 0.05) rungs(L.lit, full, full + 1, part);
      pen.globalAlpha = 1;
    });
  }
  function lvColour(i, n) {
    if (i > n * 0.86) return '#e0524f';
    if (i <= n * 0.68) return meterOn;
    var c = Look.rgbOf(meterOn);           // the step before red: yellow, or orange over a yellow or an amber of yours
    return c[0] > 150 && c[1] > c[0] * 0.45 && c[2] < c[1] * 0.75 ? '#f2702c' : '#e0b030';
  }
  // The bridge sends levels about 15 times a second. A meter glides from one to the next on every frame of the screen:
  // up fast, down slower. An LED is dimmer while the level is only partway through it, so the ladder doesn't jump
  var UP = 40, DOWN = 130, STILL = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, gliding = 0, frameAt = 0;
  function meters(el, m) {
    var g = m.gr || {}, comp = g.comp || 0, bus = g.bus || 0;      // most: the harder working of the two, where there's one light for both
    el._to = { lv: Math.max(0, Math.min(1, (m.level + 60) / 60)), comp: comp, gate: g.gate || 0, bus: Math.max(0, Math.min(20, bus)), most: Math.max(0, comp, bus) };
    if (!el._at || el._who !== m.name || STILL) { el._who = m.name; el._at = Object.assign({}, el._to); }
    el._mt = null;                                 // (parts of it may be new)
    paintMeters(el);
    if (!gliding && moving(el)) { frameAt = performance.now(); gliding = requestAnimationFrame(glide); }
  }
  function moving(el) { return el._to && Object.keys(el._to).some(function (k) { return el._at[k] !== el._to[k]; }); }
  function glide(now) {
    var dt = Math.min(100, Math.max(0, now - frameAt)), up = 1 - Math.exp(-dt / UP), down = 1 - Math.exp(-dt / DOWN), more = false;
    frameAt = now;
    built.forEach(function (el) {
      if (!el || !moving(el)) return;
      Object.keys(el._to).forEach(function (k) {
        var to = el._to[k], d = to - el._at[k];
        el._at[k] = Math.abs(d) < (k === 'lv' ? 0.002 : 0.05) ? to : el._at[k] + d * (d > 0 ? up : down);
      });
      paintMeters(el); more = more || moving(el);
    });
    gliding = more ? requestAnimationFrame(glide) : 0;
  }
  function paintMeters(el) {
    var at = el._at, q = el._mt = el._mt || {
      seg: el.querySelectorAll('.lvl i'), gas: el.querySelectorAll('.mtr .col b'), comp: el.querySelector('[data-dots="comp"]'), gate: el.querySelector('[data-dots="gate"]'),
      grm: el.querySelector('[data-grm]'), led: el.querySelectorAll('[data-gr]'), needle: el.querySelector('.needle') };
    function once(e, v, set) { v += '|' + (el._drawn || 0); if (e._v !== v) { e._v = v; set(e, v.slice(0, v.lastIndexOf('|'))); } }      // only what changed is touched
    var up = 'inset(' + (100 - Math.round(at.lv * 16) * 6.25) + '% 0 0)';
    q.seg.forEach(function (e) { if (e._v !== up) { e._v = up; e.style.clipPath = up; } });
    q.gas.forEach(function (e) { once(e, 'scaleY(' + at.lv.toFixed(4) + ')', function (e, v) { e.style.transform = v; }); });
    paintBars(el);
    ['comp', 'gate'].forEach(function (w) {
      var d = q[w], db = at[w === 'comp' ? 'most' : w], n = db < 0.1 ? 0 : db < 1 ? 1 : db < 3 ? 2 : db < 6 ? 3 : db < 10 ? 4 : 5;
      if (d) for (var k = 0; k < 5; k++) once(d.children[k], k < n ? 'on' : '', function (e, v) { e.className = v; });
    });
    if (q.grm) once(q.grm, 'scaleY(' + (Math.min(20, at.most) / 20).toFixed(4) + ')', function (e, v) { e.style.transform = v; });
    q.led.forEach(function (d) {                   // each LED comes up over the step below it
      var n = +d.getAttribute('data-db'), lo = GR_DB[n + 1] || 0;
      once(d, (Math.round(Math.max(0, Math.min(1, (at[d.getAttribute('data-gr')] - lo) / (GR_DB[n] - lo))) * 6) / 6).toFixed(2), function (e, v) { e.style.setProperty('--b', v); });
    });
    if (q.needle) once(q.needle, 'rotate(' + (40 - at.bus * 4).toFixed(1) + ' ' + q.needle.getAttribute('data-pivot') + ')', function (e, v) { e.setAttribute('transform', v); });
  }

  // ---------------------------------------------------------------- pending loads and removals
  // shown at once; dropped when the bridge's state shows the change (or after 12 s, or when the
  // script says it didn't work)
  var pend = {};
  function settle(i, m) {
    var p = pend[i];
    if (!p) return;
    var at = null;
    m.inserts.forEach(function (it) { if (it.slot === p.slot) at = it; });
    if (Date.now() - p.t > 12000 || (p.kind === 'remove' && !at) || (p.kind === 'load' && at && at.name !== p.was)) delete pend[i];
  }
  function viewOf(i, m) {
    var p = pend[i];
    if (!p) return m;
    var v = {}, k;
    for (k in m) v[k] = m[k];
    v.inserts = m.inserts.filter(function (it) { return it.slot !== p.slot; });
    if (p.kind === 'load') {
      v.inserts.push({ slot: p.slot, kind: p.pkind, on: true, mapped: false, name: p.name, short: p.short, cid: '', pending: true });
      v.inserts.sort(function (a, b) { return a.slot - b.slot; });
      if (p.pkind === 'comp') v.bc = { slot: p.slot, controls: {} }; else v.shown = p.slot;
    } else if (m.bc && m.bc.slot === p.slot) v.bc = null;
    else if (m.shown === p.slot) {
      var left = v.inserts.filter(function (it) { return it.slot > 0 && !(m.bc && m.bc.slot === it.slot); });
      v.shown = left.length ? left[0].slot : 127;
    }
    return v;
  }

  // ---------------------------------------------------------------- render
  var wasPlug = true;
  // over the strips while a track is spilled, but only where its own strip has no Show all button to go back with: a group or
  // FX channel, a VCA Cubase doesn't show itself, or the inserts switched off or closed
  var spillEl = document.getElementById('spillBar'), spilled = null;
  spillEl.querySelector('button').onclick = function () { post('spill', {}); };
  function spillLine() {
    var t = state.mixer.spill || null;
    if (t && shows('ins') && view.ins !== 'off' && state.mixer.strips.some(function (m) { return m.name === t && isVca(m); })) t = null;
    if (t === spilled) return;
    spilled = t; spillEl.hidden = !t;
    spillEl.querySelector('span').innerHTML = t ? 'Only <b>' + esc(t) + '</b> and what is connected to it' : '';
    headHeight();
    if (built.length) fitZones();
  }
  function headHeight() { stripsEl.style.setProperty('--headH', document.getElementById('mixHead').offsetHeight + 'px'); }

  // ---------------------------------------------------------------- the channels in the window
  var mixEl = document.getElementById('mixer'), mapEl = document.getElementById('chanMap');
  var live = [], range = [0, 8], wasSel = -1, wasAt = -1, later = 0;      // live: the strips in view, now and drawn; range: from, how many
  // Asked for with every level that comes, and to answer it the browser lays out all that has changed until then: so only after something that moves them
  var span = null, mapAt = '';
  function moved() { span = null; mapAt = ''; }
  function inView() {                              // one more at each side, so a scroll finds it drawn
    if (span) return span;
    var l = mixEl.scrollLeft, r = l + mixEl.clientWidth, from = -1, to = -1;
    built.forEach(function (b, i) { var x = b.offsetLeft; if (x + b.offsetWidth > l && x < r) { if (from < 0) from = i; to = i; } });
    if (from < 0) from = to = 0;
    return span = [Math.max(0, from - 1), Math.min(built.length - 1, to + 1)];
  }
  function bring(a, b, at) {                       // strips a to b into the window, by as little as it takes; at: a to the left edge
    if (!built[a] || !built[b]) return;
    var x0 = built[a].offsetLeft - 3, x1 = built[b].offsetLeft + built[b].offsetWidth + 3, l = mixEl.scrollLeft, w = mixEl.clientWidth;
    var to = at || x0 < l || x1 - x0 > w ? x0 : x1 > l + w ? x1 - w : l;
    if (Math.abs(to - l) > 1) mixEl.scrollTo({ left: to, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function uf8From() { return state.mixer.wide && state.uf8 && state.uf8.online ? state.mixer.at : -1; }      // the channel the UF8 starts at; -1: none of these, or no UF8
  function follow(mx) {                            // the selected track, and the UF8 as it banks, stay in sight
    var sel = -1, at = uf8From();
    mx.forEach(function (m, i) { if (sel < 0 && m.sel && m.name) sel = i; });
    if (sel !== wasSel) { if (sel >= 0 && wasSel !== -1) bring(sel, sel); wasSel = sel < 0 ? -2 : sel; }
    if (at !== wasAt) { if (at >= 0 && wasAt !== -1) bring(at, Math.min(at + 7, mx.length - 1)); wasAt = at < 0 ? -2 : at; }
  }
  // over the strips in a project with more channels than the page takes at once: on to the next ones, and back
  function paintMap(mx) {
    var more = mx.length >= 48, over = more || channelsOn > 0, lane = uf8From() >= 0;
    if (mapEl.hidden === over) { mapEl.hidden = !over; headHeight(); fitZones(); }
    if (stripsEl.classList.contains('lane') !== lane) { stripsEl.classList.toggle('lane', lane); fitZones(); }      // room for the UF8's bar
    mapEl.querySelector('[data-chan="next"]').hidden = !more; mapEl.querySelector('[data-chan="first"]').hidden = !channelsOn;
    var at = uf8From(), key = [at, mx.length, lane].join();
    if (key === mapAt) return;
    mapAt = key;
    var a = built[at], z = built[Math.min(at + 7, mx.length - 1)], bar = document.getElementById('u8bar');
    bar.hidden = !(lane && a && z);
    if (!bar.hidden) { bar.style.left = a.offsetLeft + 'px'; bar.style.width = z.offsetLeft + z.offsetWidth - a.offsetLeft + 'px'; bar.style.top = a.offsetTop - 12 + 'px'; }
  }
  var channelsOn = 0;                              // steps of 48 on from the first channel
  mapEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-chan]');
    if (!b) return;
    channelsOn = b.getAttribute('data-chan') === 'next' ? channelsOn + 1 : 0;
    mixEl.scrollLeft = 0;
    post('channels', { next: channelsOn > 0 });
  });
  mixEl.addEventListener('scroll', function () { span = null; if (!later) later = requestAnimationFrame(function () { later = 0; render(); }); });
  function tellView() {                            // the script reads the channels in view first
    var many = live.length || 8, from = live[0] || 0;
    if (from === range[0] && many === range[1]) return;
    range = [from, many];
    clearTimeout(tellView.t); tellView.t = setTimeout(opened, 120);
  }
  var beforeSends = null;                          // the section that was open when send mode opened the sends
  function opened() { post('open', { from: range[0], many: range[1] }); }
  function render() {
    if (!state || !state.mixer) return;
    var mx = state.mixer.strips, uf8 = !state.mixer.wide && state.uf8 && state.uf8.online ? state.uf8.strips : [], at = uf8From();
    var rows = 1, changed = false, plug = state.mixer.plugin_mode !== false;
    if (!plug && wasPlug) {                       // into send mode: the sends open
      if (single() && fold.snd) { beforeSends = ONE_OF.filter(function (w) { return !fold[w]; })[0]; closeOthers('snd'); }
      fold.snd = false; save('mixer.fold', fold); paintFoldBar();
    }
    if (plug && wasPlug === false && beforeSends) {      // and out of it: what they took the place of comes back
      if (single() && !fold.snd) { fold[beforeSends] = false; closeOthers(beforeSends); save('mixer.fold', fold); }
      beforeSends = null; paintFoldBar();
    }
    if (plug !== wasPlug) { wasPlug = plug; changed = true; }
    kinds();
    spillLine();
    mx.forEach(function (m) {
      if (m.more && m.shown > 0) ['controls', 'keys'].forEach(function (w) { for (var k in m.more[w]) m[w][k] = m.more[w][k]; });     // the input and output stages
      m.inserts.forEach(function (it) { if (it.slot > rows) rows = it.slot; });
    });
    sides = mx.some(function (m) { return m.sc; });
    var bcNow = bcOpen();
    var bcLow = stripsEl.clientHeight < 1000;
    if (bcNow !== bcWas || bcLow !== bcScrolls) { bcWas = bcNow; bcScrolls = bcLow; sig = []; paintFoldBar(); setFoot(footWant()); }
    var i;
    while (built.length > mx.length) { stripsEl.removeChild(built.pop()); sig.length = built.length; changed = true; }
    for (i = 0; i < mx.length; i++) {              // every strip has its place and its width; what's in it comes with the view
      if (!built[i]) {
        built[i] = document.createElement('section');
        built[i].className = 'strip';
        built[i].setAttribute('aria-label', 'Strip ' + (i + 1));
        wire(built[i], i);
        stripsEl.appendChild(built[i]);
        changed = true;
      }
      var cl = built[i].classList, is = { sel: !!mx[i].sel, slim: slim(mx[i]), empty: !mx[i].name, vca: isVca(mx[i]) && !!mx[i].name, u8: at >= 0 && i >= at && i < at + 8 };
      for (var c in is) if (cl.contains(c) !== is[c]) { cl.toggle(c, is[c]); changed = true; }
    }
    follow(mx);
    if (changed) moved();
    var v = inView(), had = live.join();
    live = [];
    for (i = v[0]; i <= v[1]; i++) live.push(i);
    if (live.join() !== had) changed = true;
    tellView();
    for (var q = 0; q < live.length; q++) {
      i = live[q];
      var m = mx[i], u = uf8[i];
      if (!csOpen(m)) ['dyn', 'eq', 'flt'].forEach(function (w) {       // (Cubase CS open: its own IN, not the plug-in's; DYNAMICS and EQ come back as they were)
        var now = autoOff(w, m);
        if (lastIn[i + w] !== undefined && lastIn[i + w] !== now) { delete openAnyway[i + w]; }
        lastIn[i + w] = now;
      });
      settle(i, m);
      noteHot(i, m);
      if (m.shown > 0 && m.shown < 127) lastPlug[m.name] = m.shown;
      var mv = viewOf(i, m), sl = slim(m);
      var s = JSON.stringify([sides, at, m.type, isVca(m) && state.mixer.spill === m.name, state.mixer.clip, m.name, m.colour, m.number, m.vol, m.pan, m.sends, m.cues, m.input, m.output, m.read, m.write, m.inserts, m.shown, m.controls, m.keys, m.bc, bcNow, pair(), clicked[m.name], !!(m.gr && m.gr.bus != null), m.order, m.sc, m.behind, m.eq, !!m.gr,
                              m.solo, m.cut, m.sel, sl, u && [u.solo, u.cut, u.sel], plug, sendsUp(), view.ins, rows, openAnyway[i + 'dyn'], openAnyway[i + 'eq'], openAnyway[i + 'flt'], pend[i] || null, hotK && hotK.i === i ? hotK.k : null]);
      if (s !== sig[i] && !busy[i]) {
        sig[i] = s; changed = true;
        // update the strip in place: only what changed (a value, a lamp, a name), never emptied and
        // rebuilt, so nothing flickers and the knob area keeps its scroll, focus and hover
        curStrip = i;
        tmpl.innerHTML = stripHtml(i, mv, u, rows, plug);
        morphKids(built[i], tmpl);
        built[i]._drawn = (built[i]._drawn || 0) + 1;      // its meters are bare again: painted whole (paintMeters)
      }
      else if (busy[i]) sayLevels(built[i], m);
      meters(built[i], m);
    }
    paintMap(mx);
    if (changed) { fitZones(); paintFoldBar(); }
  }
  // the parameter last turned, from the hardware or here: its value in peach
  var hotK = null, curStrip = 0, lastCtl = [], lastPlug = {};
  // what is being turned, here or on the hardware, for a moment longer: its cell says its value (Options > Layout > Knob values)
  var turned = {}, SAID = 1500;
  function said(i, key, on) {
    var e = built[i] && built[i].querySelector(key[0] === 'k' ? '.knob[data-knob="' + key.slice(1) + '"]' : '.knob[data-field="' + key.slice(1) + '"]'), c = e && e.closest('.cell');
    if (c) c.classList.toggle('said', on);
  }
  function turning(i, key) {
    clearTimeout(turned[i + key]);
    turned[i + key] = setTimeout(function () { delete turned[i + key]; said(i, key, false); }, SAID);
    said(i, key, true);
  }
  function noteHot(i, m) {
    var was = lastCtl[i], now = {}, moved = [];
    [[m.controls, m.shown, '_shown'], [m.bc ? m.bc.controls : {}, m.bc && m.bc.slot, '_bc']].forEach(function (w) {      // each section's own
      for (var k in w[0]) {
        now[k] = w[0][k] ? w[0][k][0] : null;
        if (was && was[k] !== undefined && was[k] !== now[k] && w[1] === was[w[2]] && m.name === was._name) { hotK = { i: i, k: k }; moved.push('k' + k); }
      }
      now[w[2]] = w[1];
    });
    [['sends', 2], ['cues', 31]].forEach(function (w) {
      (m[w[0]] || []).forEach(function (sd, n) {
        var k = '_' + (w[1] + n), t = '_to' + (w[1] + n);
        now[k] = sd[0]; now[t] = sd[2];
        if (was && was[k] !== undefined && was[k] !== now[k] && was[t] === now[t] && m.name === was._name) moved.push('f' + (w[1] + n));
      });
    });
    if (moved.length <= 4) moved.forEach(function (k) { turning(i, k); });      // more at once is a preset or an undo, not a hand
    now._name = m.name;
    lastCtl[i] = now;
  }
  // a strip under your hand isn't drawn anew, but its sends' levels are still told
  function sayLevels(el, m) {
    Array.prototype.forEach.call(el.querySelectorAll('.send .knob[data-field]'), function (k) {
      var f = +k.getAttribute('data-field'), sd = sendAt(m, f), v = k.closest('.cell').querySelector('.v');
      if (sd && v) v.textContent = valUnit(sd[1] || '-\u221e', 'live' + f)[0];
    });
  }
  // no scroll bar: a soft fade at the foot of a knob area says there's more below
  function moreHint(z) { z.classList.toggle('more', z._more = z.scrollHeight - z.scrollTop - z.clientHeight > 2); }
  function moreHints() { live.forEach(function (i) { if (built[i]) Array.prototype.forEach.call(built[i].querySelectorAll('.izone, .sends'), moreHint); }); }
  stripsEl.addEventListener('scroll', function (e) {
    if (e.target.classList && e.target.classList.contains('sends')) { moreHint(e.target); return; }
    if (!e.target.classList || !e.target.classList.contains('izone')) return;
    var z = e.target;
    if (z.classList.contains('cszone')) { moreHint(z); return; }
    // a scroll this page set to keep them together isn't a hand's: following it would stop the
    // strip being scrolled in the middle of its (smooth) scroll
    if (z._mine !== undefined && Math.abs(z.scrollTop - z._mine) < 1.5) { delete z._mine; moreHints(); return; }
    delete z._mine;
    if (!syncing) { scrollTopNow = z.scrollTop; syncScroll(z, scrollTopNow); }
    moreHints();
  }, true);

  // ---- in-place update: the live strip made to match freshly drawn HTML, node by node
  var tmpl = document.createElement('section');
  function morph(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.parentNode.replaceChild(b, a); return; }
    if (a.nodeType === 3 || a.nodeType === 8) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    if (a.nodeType !== 1) return;
    var k, at;
    if (a._more) b.className += ' more';           // (moreHint's)
    for (k = 0; k < b.attributes.length; k++) {
      at = b.attributes[k];
      if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
    }
    for (k = a.attributes.length - 1; k >= 0; k--) {
      at = a.attributes[k];
      if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
    }
    morphKids(a, b);
  }
  function morphKids(a, b) {
    var want = Array.prototype.slice.call(b.childNodes), k;
    for (k = 0; k < want.length; k++) {
      if (k < a.childNodes.length) morph(a.childNodes[k], want[k]);
      else a.appendChild(want[k]);
    }
    while (a.childNodes.length > want.length) a.removeChild(a.lastChild);
  }

  // the knob areas line up across the strips: every part (PRE, FILTERS, DYNAMICS, EQ) as tall as its tallest, and
  // every area as tall to scroll, so they scroll together
  // narrow strips are lined up with each other, the full one beside them on its own
  // Asked for by many at once (an option, a layout), done once: when the script that asks is through, before the next picture.
  // What is drawn over the strips goes along
  var fitting = false;
  function fitZones() { mapAt = ''; if (!fitting) { fitting = true; Promise.resolve().then(fitNow); } }
  function fitNow() {
    fitting = false;
    if (!state || !state.mixer) return;
    stripsEl.classList.toggle('short', stripsEl.clientHeight < 640);                    // the routing screen: only the input and output
    var drawn = live.map(function (i) { return built[i]; }).filter(Boolean);
    var full = drawn.filter(function (b) { return !b.classList.contains('slim'); }), slims = drawn.filter(function (b) { return b.classList.contains('slim'); });
    var top = scrollTopNow, got = [full, slims].map(function (g) { return g.length ? fitGroup(g, top) : -1; });       // where they're scrolled to (taking the heights off to measure would clamp it)
    if (Math.max.apply(null, got) >= 0) scrollTopNow = got[0] >= 0 ? got[0] : got[1];                               // as far as it can go now
    moreHints();
    placeBars();
  }
  function fitGroup(strips, top) {
    var all = function (q) { return Array.prototype.concat.apply([], strips.map(function (b) { return Array.prototype.slice.call(b.querySelectorAll(q)); })); };
    var zones = all('.izone:not(.cszone)'), h = 0, sh = 0;
    // the sends and cues get what the fixed parts leave, less some for the plug-in's knobs: past that they scroll
    var room = Math.min.apply(null, strips.map(function (b) {
      return b.clientHeight - Array.prototype.reduce.call(b.children, function (n, e) { return n + (e.matches('.izone, .sends, .csb, .shut, .fill') ? 0 : e.offsetHeight); }, 0);
    }));
    strips.forEach(function (b) { b.style.setProperty('--sendMax', Math.max(34, Math.floor((room - (zones.length ? 60 : 0)) / Math.max(1, (sendsUp() ? 1 : 0) + (shows('cue') ? 1 : 0)))) + 'px'); });
    ['.sec.ins', '.izone .preb', '.izone .fltb', '.izone .dynb', '.izone .eqb', '.sends:not(.cues)', '.cues', '.bcs'].forEach(function (w) {      // the same part, the same height on every strip
      var L = all(w);
      L.forEach(function (d) { d.style.minHeight = d.style.paddingBottom = ''; });
      h = Math.ceil(Math.max.apply(null, L.map(function (d) { return d.getBoundingClientRect().height; }).concat(0)));      // (whole pixels: half ones put neighbours a pixel apart)
      L.forEach(function (d) { d.style.minHeight = h + 'px'; });
    });
    // each area's content measured itself: scrollHeight is never less than the area's own height, so
    // a strip with little on it came out too tall, got too little room, and stopped the others short
    // of their end. The room goes inside the last section, where every browser counts it
    var lasts = zones.map(function (z) { return z.lastElementChild; });
    lasts.forEach(function (l) { if (l) l.style.paddingBottom = ''; });
    var ends = zones.map(function (z, n) { return lasts[n] ? lasts[n].getBoundingClientRect().bottom - z.getBoundingClientRect().top + z.scrollTop : 0; });
    // as tall as the tallest, so BUS COMP follows on one line; a strip that only says how to map its plug-in doesn't count
    sh = Math.max.apply(null, ends.filter(function (e, n) { return ends.length < 2 || !zones[n].querySelector('.nomap'); }).concat(0)) || Math.max.apply(null, ends.concat(0));
    var open = lasts.some(function (l) { return l && l.matches('.block:not(.folded)'); });      // some room under its last knobs
    strips.forEach(function (b) { b.style.setProperty('--zoneH', Math.ceil(sh) + (open ? 8 : 0) + 'px'); });
    lasts.forEach(function (l, n) { if (l && sh - ends[n] > 0.5) l.style.paddingBottom = 'calc(' + (sh - ends[n]).toFixed(1) + 'px + ' + getComputedStyle(l).paddingBottom + ')'; });
    zones.forEach(function (z) { if (Math.abs(z.scrollTop - top) > 0.5) put(z, top); });
    return zones.length ? Math.max.apply(null, zones.map(function (z) { return z.scrollTop; })) : -1;
  }
  stripsEl.addEventListener('transitionend', function (e) { if (e.propertyName === 'flex-basis') { moved(); render(); fitZones(); } });      // the selected strip has slid open
  // scroll one area from here: where it really got to is remembered, so its scroll event isn't taken for a hand's
  function put(z, top) { z.scrollTop = top; z._mine = z.scrollTop; }
  // one scroll for all: turning the wheel over any strip's knobs moves every strip's
  var syncing = false, scrollTopNow = 0;
  function syncScroll(from, top) {
    if (syncing) return;
    syncing = true;
    Array.prototype.forEach.call(stripsEl.querySelectorAll('.izone:not(.cszone)'), function (z) { if (z !== from && Math.abs(z.scrollTop - top) > 0.5) put(z, top); });
    syncing = false;
  }

  // ---------------------------------------------------------------- the fader area's height
  // one height for every strip, kept in this browser; the knobs above get what's left
  // (until you drag it: a third or so of the window, 400 px at most)
  var FOOT_MIN = 230, footMine = load('mixer.footH', null), footH = 0;
  // (with BUS COMP open and pinned, some of it goes to the knobs)
  function footWant() { var h = Math.min(400, stripsEl.clientHeight * 0.36); return footMine || (shows('bc') && bcOpen() && !bcScrolls ? Math.min(h, Math.max(314, h - 86)) : h); }
  function footMax() { return Math.max(FOOT_MIN, stripsEl.clientHeight - 300 - (plateInFoot() ? 24 : 0)); }   // leave the screen, inserts and some knobs
  function setFoot(h, keep) {
    footH = Math.round(Math.max(FOOT_MIN, Math.min(footMax(), h)));
    stripsEl.style.setProperty('--footH', footH + 'px');
    stripsEl.classList.toggle('shortfoot', footH < 312); stripsEl.classList.toggle('tinyfoot', footH < 268);      // READ and WRITE: one over the other, side by side, or no room
    if (built.length) fitZones();
    if (keep) { footMine = footH; save('mixer.footH', footH); }
  }
  setFoot(footWant());
  window.addEventListener('resize', function () { setFoot(footWant()); });
  stripsEl.addEventListener('pointerdown', function (e) {
    var g = e.target.closest('.grip');
    if (!g) return;
    e.preventDefault(); e.stopPropagation();
    var y0 = e.clientY, h0 = footH;
    document.body.classList.add('resizing');
    try { g.setPointerCapture(e.pointerId); } catch (x) { }
    function move(ev) { setFoot(h0 + (y0 - ev.clientY)); }
    function up() {
      g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
      document.body.classList.remove('resizing'); setFoot(footH, true);
    }
    g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
  }, true);
  stripsEl.addEventListener('dblclick', function (e) { if (e.target.closest('.grip')) { footMine = null; save('mixer.footH', null); setFoot(footWant()); } });
  kinds();
  applyOptions();
  applyFoot();
  applyWide();
  window.addEventListener('resize', function () { if (built.length) { moved(); fitZones(); render(); } });
  stripsEl.addEventListener('keydown', function (e) {
    if (!e.target.closest || !e.target.closest('.grip') || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault(); e.stopPropagation();
    setFoot(footH + (e.key === 'ArrowUp' ? 20 : -20), true);
  });

  // ---------------------------------------------------------------- input
  var pending = {};
  function flush() {
    for (var key in pending) {
      var p = pending[key];
      if (p.steps) post('turn', { strip: p.strip, knob: p.knob, steps: p.steps });
      else if (p.value !== undefined) post('set', { strip: p.strip, field: p.field, value: p.value });
    }
    pending = {};
  }
  setInterval(flush, 50);
  function hold(i) { busy[i] = (busy[i] || 0) + 1; }
  function release(i) { setTimeout(function () { busy[i] = Math.max(0, (busy[i] || 1) - 1); if (!busy[i]) { sig[i] = null; render(); } }, 350); }

  // a click on a knob's value: type one in. Enter sends it, Esc leaves it
  function typeValue(i, box, knob) {
    if (box.querySelector('input')) return;
    var inp = document.createElement('input'), done = false, was = knob.getAttribute('aria-valuetext') || '';
    inp.className = 'vtype'; inp.type = 'text'; inp.value = plain(was); inp.maxLength = 16; inp.spellcheck = false;
    inp.setAttribute('aria-label', (knob.getAttribute('aria-label') || '') + ': value');
    hold(i);
    box.appendChild(inp); inp.focus(); inp.select();
    function end(send) {
      if (done) return;
      done = true;
      var t = inp.value.trim();
      if (send && t && t !== plain(was)) post('text', { strip: i, knob: +knob.getAttribute('data-knob'), text: t });
      inp.remove(); release(i);
    }
    inp.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false);
    });
    inp.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    inp.addEventListener('blur', function () { end(true); });
  }

  function wire(el, i) {
    var m = function () { return state.mixer.strips[i]; };
    el.addEventListener('click', function (e) {
      var sw = e.target.closest('[data-sw]');
      if (sw) {                                   // CUT / SOLO toggle, SEL selects the track
        var k = sw.getAttribute('data-sw'), on = !!m()[k];
        if (e.shiftKey && (k === 'solo' || k === 'cut')) { post('only', { strip: i, what: k }); return; }     // as SHIFT + SOLO / CUT
        post('set', { strip: i, field: SW_FIELD[k], value: k === 'sel' ? 1 : on ? 0 : 1 });
        return;
      }
      if (el.classList.contains('vca') && e.target.closest('.bhead')) return;      // its headings: nothing under them
      var ia = e.target.closest('[data-foldall="ins"]');
      if (ia) { nextIns(); return; }
      var fb = e.target.closest('[data-fold]');
      if (fb) {
        var w = fb.getAttribute('data-fold'), mm = m();
        if (w === 'bc') foldBc(bcOpen());
        else if (autoOff(w, mm) && !fold[w]) { if (openAnyway[i + w]) delete openAnyway[i + w]; else openAnyway[i + w] = true; sig[i] = null; render(); }
        else setFold(w, !fold[w] && !(single(w) && csOpen(mm)));
        return;
      }
      var rm = e.target.closest('[data-remove]');
      if (rm) {                                   // the first click asks, the second takes it out
        var rs = +rm.getAttribute('data-remove');
        if (!rm.classList.contains('sure')) {
          rm.classList.add('sure'); rm.title = 'Click again to remove'; hold(i);
          var nm = '';
          m().inserts.forEach(function (it) { if (it.slot === rs) nm = nameOf(it); });
          toast('Click \u00d7 again to remove ' + (nm || 'the plug-in') + ' from slot ' + rs);
          rm._t = setTimeout(function () { rm.classList.remove('sure'); release(i); }, 3000);
          return;
        }
        clearTimeout(rm._t);
        waitLoad = { strip: i, slot: rs, name: 'the plug-in', t: Date.now(), remove: true };
        pend[i] = { kind: 'remove', slot: rs, t: Date.now() };
        post('remove', { strip: i, slot: rs });
        busy[i] = 0; sig[i] = null; render();       // shown at once, not after the 3 s it waits for a second click
        return;
      }
      if (e.target.closest('.lcd') && !e.target.closest('.route') && state.mixer.wide && state.uf8.online && !el.classList.contains('u8') && m().name) { post('uf8', { strip: i }); return; }
      if (e.target.closest('[data-spill]')) { post('spill', { strip: i }); return; }
      var cp = e.target.closest('[data-copy],[data-paste]');
      if (cp) { post(cp.hasAttribute('data-copy') ? 'copy' : 'paste', { strip: i, slot: +(cp.getAttribute('data-copy') || cp.getAttribute('data-paste')) }); return; }
      var ad = e.target.closest('[data-add],[data-replace]');
      if (ad) {
        var sl = +(ad.getAttribute('data-add') || ad.getAttribute('data-replace'));
        Browser.open({ strip: i, slot: sl, onPick: function (p) { loadPlugin(i, sl, p); } });
        return;
      }
      var fl = e.target.closest('[data-flip]');
      if (fl) { post('set', { strip: i, field: +fl.getAttribute('data-flip'), value: fl.getAttribute('aria-pressed') === 'true' ? 0 : 1 }); return; }
      if (e.target.closest('[data-cs]')) { var then = e.target.closest('[data-cs]').getAttribute('data-then'); if (then) { setFold(then, false); return; } if (csOpen(m())) closeCs(i, m()); else openCs(i, m()); return; }
      var t = e.target.closest('[data-slot],[data-bypass],[data-key]');
      if (!t) return;
      if (t.hasAttribute('data-slot')) {
        var sl = +t.getAttribute('data-slot');
        if (!e.altKey) { clicked[m().name] = sl; render(); }
        post(e.altKey ? 'bypass' : 'pick', { strip: i, slot: sl });
      }
      else if (t.hasAttribute('data-bypass')) post('bypass', { strip: i, slot: +t.getAttribute('data-bypass') });
      else post('key', { strip: i, key: +t.getAttribute('data-key') });
    });
    el.addEventListener('dblclick', function (e) {      // SEL twice: a VCA, group or effect with what is connected to it, and back
      if (e.target.closest('[data-sw="sel"]') && /^(VCA|BUS|FX)$/.test(m().type)) post('spill', { strip: i });
    });
    el.addEventListener('pointerdown', function (e) {
      var p = e.target.closest('[data-field]'), k = p ? null : e.target.closest('.knob'), f = e.target.closest('[data-fader]');
      if (!k && !p && !f) return;
      e.preventDefault();
      if ((e.metaKey || e.ctrlKey) && f) { unity(i, f); return; }            // Cmd-click: the fader to 0 dB
      if ((e.metaKey || e.ctrlKey) && k && k.hasAttribute('data-knob')) {       // Cmd-click a plug-in's knob: its default
        post('default', { strip: i, knob: +k.getAttribute('data-knob') }); return;
      }
      if ((e.metaKey || e.ctrlKey) && p && p.getAttribute('data-field') === '1') {   // Cmd-click the pan: centre
        post('set', { strip: i, field: 1, value: 0.5 }); return;
      }
      var tgt = k || p || f, y0 = e.clientY, acc = 0, start = 0, rect = f ? f.getBoundingClientRect() : null;
      if (p) start = p.getAttribute('data-field') === '1' ? m().pan[0] : sendAt(m(), +p.getAttribute('data-field'))[0];
      var top0 = 0;
      if (f) { start = m().vol[0]; top0 = capTop(m().vol); }
      var key0 = k ? 'k' + k.getAttribute('data-knob') : p ? 'f' + p.getAttribute('data-field') : '';
      if (key0) turning(i, key0);
      if (!k) hold(i);                            // (a plug-in's knob goes where Cubase says, as you turn it; the others follow the pointer)
      try { tgt.setPointerCapture(e.pointerId); } catch (x) { }
      function move(ev) {
        if (key0) turning(i, key0);
        if (k) {
          var steps = Math.trunc((y0 - ev.clientY) / 3);
          if (steps) {
            y0 -= steps * 3;
            var key = i + 'k' + k.getAttribute('data-knob');
            pending[key] = { strip: i, knob: +k.getAttribute('data-knob'), steps: ((pending[key] || {}).steps || 0) + steps * (ev.shiftKey ? 1 : 2) };
          }
        } else if (p) {
          var v = Math.max(0, Math.min(1, start + (y0 - ev.clientY) / 200));
          pending[i + 'f' + p.getAttribute('data-field')] = { strip: i, field: +p.getAttribute('data-field'), value: v };
          var line = p.querySelector('line');
          if (line) line.style.transform = 'rotate(' + (-135 + 270 * v).toFixed(1) + 'deg)';
          else p.style.setProperty('--a', (270 * v).toFixed(1) + 'deg');
        } else {
          // relative, like a real fader grabbed where it is: the cap follows the pointer
          var dy = (y0 - ev.clientY) / rect.height, fv = Math.max(0, Math.min(1, start + dy));
          pending[i + 'f0'] = { strip: i, field: 0, value: fv };
          f.querySelector('.fcap').style.top = Math.max(0, Math.min(100, top0 - dy * 100)).toFixed(1) + '%';
        }
      }
      function up() {
        tgt.removeEventListener('pointermove', move); tgt.removeEventListener('pointerup', up); tgt.removeEventListener('pointercancel', up);
        if (!k) release(i);
      }
      tgt.addEventListener('pointermove', move); tgt.addEventListener('pointerup', up); tgt.addEventListener('pointercancel', up);
    });
    function nudgeSend(k, d) {                    // from where it is, or where this turn has got to
      var f = +k.getAttribute('data-field'), key = i + 'f' + f, at = pending[key] ? pending[key].value : sendAt(m(), f)[0];
      pending[key] = { strip: i, field: f, value: Math.max(0, Math.min(1, at + d)) };
    }
    el.addEventListener('click', function (e) {
      var box = e.target.closest('.vw'), cell = box && box.closest('.cell'), kn = cell && cell.querySelector('.knob[data-knob]');
      if (kn) typeValue(i, box, kn);
    });
    el.addEventListener('wheel', function (e) {
      var k = e.target.closest('.knob');
      if (!k) return;
      e.preventDefault();
      if (k.hasAttribute('data-field')) { nudgeSend(k, e.deltaY < 0 ? 0.01 : -0.01); return; }
      var key = i + 'k' + k.getAttribute('data-knob'), st = e.deltaY < 0 ? 2 : -2;
      pending[key] = { strip: i, knob: +k.getAttribute('data-knob'), steps: ((pending[key] || {}).steps || 0) + st };
    }, { passive: false });
    el.addEventListener('keydown', function (e) {
      var k = e.target.closest('.knob');
      if (!k || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      if (k.hasAttribute('data-field')) { nudgeSend(k, e.key === 'ArrowUp' ? 0.01 : -0.01); return; }
      post('turn', { strip: i, knob: +k.getAttribute('data-knob'), steps: e.key === 'ArrowUp' ? 2 : -2 });
    });
  }

  // ---------------------------------------------------------------- the plug-in browser
  // Every insert plug-in the bridge knows (GET /mixer/plugins: Cubase's own list once it has sent
  // one, else your scans and the VST3 folders), by your names, searched by words in any order
  // (name, your name, maker, kind), or by kind; Recently used first. Arrows move, Enter picks,
  // Esc closes.
  var KINDS = [['all', 'All'], ['recent', 'Recently used'], ['strip', 'Channel strip'], ['eq', 'EQ'], ['comp', 'Dynamics'], ['fx', 'Reverb, delay, mod'], ['other', 'Other']];
  var KIND_WORD = { strip: 'channel strip console', eq: 'eq equalizer', comp: 'dynamics compressor limiter gate', fx: 'reverb delay modulation', other: '' };
  var Browser = (function () {
    var box = document.getElementById('pp'), q = document.getElementById('ppQ'), list = document.getElementById('ppList');
    var chips = document.getElementById('ppKinds'), title = document.getElementById('ppTitle'), note = document.getElementById('ppNote');
    var data = null, opts = null, kind = 'all', hits = [], at = 0, lastFocus = null;
    function recent() { return load('pluginRecent', []); }
    function remember(p) { var r = recent().filter(function (u) { return u !== p.uid; }); r.unshift(p.uid); save('pluginRecent', r.slice(0, 16)); }
    function fetchData(force) {
      if (data && !force) return Promise.resolve(data);
      return fetch(BRIDGE + '/mixer/plugins', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
        d.plugins.forEach(function (p) {
          p.hay = [p.short, p.name, p.vendor, p.category, KIND_WORD[p.kind] || ''].join(' ').toLowerCase();
        });
        data = d; return d;
      });
    }
    function paintNote() {
      if (!data) { note.textContent = 'Loading\u2026'; return; }
      note.textContent = data.source === 'cubase'
        ? data.plugins.length + ' plug-ins from Cubase\u2019s list (' + data.taken + ')'
        : data.plugins.length + ' plug-ins from your scans and VST3 folders. Read Cubase\u2019s list for all of them, Cubase\u2019s own included.';
    }
    function filter() {
      var words = q.value.toLowerCase().split(/\s+/).filter(Boolean), r = recent(), pool = data ? data.plugins : [];
      if (kind === 'recent') pool = r.map(function (u) { return pool.filter(function (p) { return p.uid === u; })[0]; }).filter(Boolean);
      else if (kind !== 'all') pool = pool.filter(function (p) { return p.kind === kind; });
      hits = pool.filter(function (p) { return words.every(function (w) { return p.hay.indexOf(w) >= 0; }); });
      if (kind === 'all' && !words.length) {                     // recently used first
        var rec = r.map(function (u) { return hits.filter(function (p) { return p.uid === u; })[0]; }).filter(Boolean);
        hits = rec.concat(hits.filter(function (p) { return rec.indexOf(p) < 0; }));
      }
      at = Math.min(at, Math.max(0, hits.length - 1));
      paint();
    }
    function paint() {
      chips.querySelectorAll('button').forEach(function (b) { var on = b.getAttribute('data-k') === kind; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      if (!data) { list.innerHTML = '<div class="ppempty">Loading the plug-ins\u2026</div>'; return; }
      if (!hits.length) { list.innerHTML = '<div class="ppempty">No plug-in matches.</div>'; return; }
      var html = '', r = recent();
      hits.slice(0, 300).forEach(function (p, n) {
        html += '<div class="pprow' + (n === at ? ' at' : '') + '" role="option" id="ppo' + n + '" aria-selected="' + (n === at) + '" data-n="' + n + '">' +
          '<span class="dot" style="background:' + KIND_COL[p.kind] + '"></span><span class="nm">' + esc(p.short || p.name) + '</span>' +
          '<span class="sub">' + esc([p.short ? p.name : '', p.vendor].filter(Boolean).join(' \u00b7 ')) + '</span>' +
          (r.indexOf(p.uid) >= 0 && kind !== 'recent' ? '<span class="tag">recent</span>' : '') + '</div>';
      });
      if (hits.length > 300) html += '<div class="ppempty">' + (hits.length - 300) + ' more: type to narrow</div>';
      list.innerHTML = html;
      q.setAttribute('aria-activedescendant', 'ppo' + at);
      var a = list.querySelector('.at');
      if (a) a.scrollIntoView({ block: 'nearest' });
    }
    function pick(n) {
      var p = hits[n];
      if (!p || !opts) return;
      remember(p);
      var o = opts;
      close();
      o.onPick(p);
    }
    function close() { box.hidden = true; opts = null; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
    chips.innerHTML = KINDS.map(function (k) { return '<button type="button" data-k="' + k[0] + '" aria-pressed="false">' + k[1] + '</button>'; }).join('');
    chips.addEventListener('click', function (e) { var b = e.target.closest('[data-k]'); if (b) { kind = b.getAttribute('data-k'); at = 0; filter(); q.focus(); } });
    q.addEventListener('input', function () { at = 0; filter(); });
    q.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); at = Math.min(hits.length - 1, at + 1); paint(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, at - 1); paint(); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(at); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    list.addEventListener('click', function (e) { var r = e.target.closest('[data-n]'); if (r) pick(+r.getAttribute('data-n')); });
    box.addEventListener('mousedown', function (e) { if (e.target === box) close(); });
    document.getElementById('ppClose').addEventListener('click', close);
    document.getElementById('ppRead').addEventListener('click', function () {
      note.textContent = 'Asking Cubase\u2026';
      post('catalogue', { strip: opts ? opts.strip : 0 });
      var tries = 0, was = state && state.mixer && state.mixer.catalogue ? state.mixer.catalogue.taken : null;
      (function wait() {                                         // until the bridge has it, ~10 s at most
        var c = state && state.mixer && state.mixer.catalogue;
        if (c && c.taken !== was) {
          if (!c.count) { note.textContent = 'Cubase sent no plug-ins: ' + (c.note || 'no reason given') + '. Kept your scans\u2019 list.'; return; }
          fetchData(true).then(function () { paintNote(); filter(); });
          return;
        }
        if (++tries > 40) { note.textContent = 'No answer from Cubase. Is it running with the UF8 script?'; return; }
        setTimeout(wait, 250);
      })();
    });
    return {
      open: function (o) {
        opts = o; lastFocus = document.activeElement;
        var m = state && state.mixer ? state.mixer.strips[o.strip] : null, cur = null;
        if (m) m.inserts.forEach(function (it) { if (it.slot === o.slot) cur = it; });
        title.textContent = 'Strip ' + (o.strip + 1) + (m && m.name ? ' \u00b7 ' + m.name : '') + ' \u00b7 slot ' + o.slot +
          (cur ? ' \u00b7 replaces ' + nameOf(cur) : '');
        q.value = ''; at = 0; box.hidden = false; q.focus();
        paintNote(); filter();
        fetchData().then(function () { paintNote(); filter(); }).catch(function () { note.textContent = 'Couldn\u2019t read the plug-ins from the bridge.'; });
      }
    };
  })();

  var toastEl = document.getElementById('toast'), toastT = 0, waitLoad = null;
  // Cmd-C, Cmd-V: the settings of the plug-in shown on the selected track; Cmd-Z: the last paste undone
  function clipKey(e) {
    var t = e.target, k = e.key.toLowerCase();
    if (!state || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) || document.querySelector('.modal:not([hidden])') || String(window.getSelection())) return;
    if (k === 'z') { if (canUndo) { e.preventDefault(); post('unpaste', {}); } return; }
    for (var i = 0; i < state.mixer.strips.length; i++) if (state.mixer.strips[i].sel) {
      var it = rowInsert(state.mixer.strips[i]);
      if (it && it.slot) { e.preventDefault(); post(k === 'c' ? 'copy' : 'paste', { strip: i, slot: it.slot }); }
      return;
    }
  }
  var canUndo = false, pasteT = Date.now() / 1000;
  function watchPaste() {                                        // the script's answer (STATE.mixer.paste)
    var p = state && state.mixer && state.mixer.paste;
    if (!p || p.t <= pasteT) return;
    pasteT = p.t;
    if (!p.ok) { toast(p.op === 'spill' ? p.why ? p.why + '.' : (p.track ? 'Couldn\u2019t show only ' + p.track + '. Is the MixConsole open in Cubase?' : 'Couldn\u2019t show all channels. Click the MixConsole in Cubase, then Show all again.') : 'Couldn\u2019t ' + p.op + ': ' + p.why + '.', true); return; }
    if (p.op !== 'copy') canUndo = p.op === 'paste';
    toast(p.op === 'copy' ? 'Copied ' + p.name + ' from ' + p.track : p.op === 'paste' ? 'Pasted ' + p.name + ' to ' + p.track : p.name + ' on ' + p.track + ' is as it was', false,
          p.op === 'paste' ? ['Undo', function () { post('unpaste', {}); }] : null);
  }
  function toast(text, bad, act) {
    toastEl.textContent = text;
    if (act) { var b = document.createElement('button'); b.type = 'button'; b.textContent = act[0]; b.onclick = function () { toastEl.hidden = true; act[1](); }; toastEl.appendChild(b); } toastEl.className = 'toast' + (bad ? ' bad' : ''); toastEl.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { toastEl.hidden = true; }, bad ? 7000 : act ? 9000 : 3500);
  }
  function loadPlugin(i, slot, p) {
    var m = state.mixer.strips[i], was = '';
    m.inserts.forEach(function (it) { if (it.slot === slot) was = it.name; });
    pend[i] = { kind: 'load', slot: slot, name: p.name, short: p.short || p.name, pkind: p.kind || 'other', was: was, t: Date.now() };
    sig[i] = null; render();
    waitLoad = { strip: i, slot: slot, name: p.short || p.name, t: Date.now() };
    toast('Loading ' + waitLoad.name + ' into slot ' + slot + '\u2026');
    post('load', { strip: i, slot: slot, uid: p.uid });
  }
  function watchLoad() {                                         // the script's answer (STATE.mixer.load)
    var l = state && state.mixer && state.mixer.load;
    if (!waitLoad || !l || l.ok === null || l.ok === undefined || l.strip !== waitLoad.strip || l.slot !== waitLoad.slot || l.t * 1000 < waitLoad.t - 2000) return;
    if (!l.ok) { delete pend[waitLoad.strip]; sig[waitLoad.strip] = null; render(); }
    if (waitLoad.remove) {
      if (l.ok) toast('Slot ' + waitLoad.slot + ' is empty');
      else toast('Couldn\u2019t remove it (' + (l.text || 'Cubase said no') + ').', true);
    }
    else if (l.ok) toast(waitLoad.name + ' is in slot ' + waitLoad.slot);
    else toast('Couldn\u2019t load ' + waitLoad.name + ': ' + (l.text || 'Cubase said no') + '.', true);
    waitLoad = null;
  }

  // ---------------------------------------------------------------- Cmd-click a fader: unity gain
  // Cubase's volume curve isn't known here, so set a value, read the dB Cubase prints back and
  // close in (secant steps): 0.00 dB within a few tries, whatever the curve.
  var unityBusy = {};
  function dbOf(t) { t = String(t || '').replace(/\s/g, ''); return /inf|\u221e|oo/i.test(t) ? -200 : parseFloat(t); }
  function unity(i, f) {
    if (unityBusy[i]) return;
    unityBusy[i] = true;
    var cap = f && f.querySelector('.fcap');
    if (cap) cap.style.top = capTop([0, '0.0']).toFixed(1) + '%';
    var cur = state.mixer.strips[i].vol, pts = [], tries = 0;
    if (dbOf(cur[1]) > -100) pts.push([cur[0], dbOf(cur[1])]);
    function next() {
      var x;
      if (pts.length >= 2) {
        var a = pts[pts.length - 2], b = pts[pts.length - 1];
        x = b[1] === a[1] ? b[0] + (b[1] > 0 ? -0.02 : 0.02) : b[0] - b[1] * (b[0] - a[0]) / (b[1] - a[1]);
      } else x = pts.length ? pts[0][0] + (pts[0][1] > 0 ? -0.08 : 0.08) : 0.78;
      x = Math.max(0, Math.min(1, x));
      post('set', { strip: i, field: 0, value: x });
      var was = state.mixer.strips[i].vol[1], t0 = Date.now();
      (function wait() {
        var v = state.mixer.strips[i].vol;
        if ((v[1] === was && Date.now() - t0 < 600) || Math.abs(v[0] - x) > 0.002 && Date.now() - t0 < 600) return setTimeout(wait, 40);
        var d = dbOf(v[1]);
        pts.push([x, d]);
        if (Math.abs(d) < 0.005 || ++tries >= 8 || isNaN(d)) { delete unityBusy[i]; sig[i] = null; render(); return; }
        next();
      })();
    }
    next();
  }

  // ---------------------------------------------------------------- transport (Cubase's time and lit keys)
  var tEl = document.getElementById('mixTransport'), tClock = document.getElementById('tClock'), tSig = '';
  function fitTransport() {                       // as tall as the section tabs beside it
    var nav = document.getElementById('sections'), h = nav && nav.getBoundingClientRect().height;
    if (h) tEl.style.height = h + 'px';
  }
  fitTransport();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitTransport);
  window.addEventListener('resize', fitTransport);
  function paintTransport() {
    var t = (state && state.transport) || {}, on = t.lit || [], clock = (t.clock || '').trim();
    tEl.classList.toggle('none', !clock);          // Cubase hasn't sent its time yet
    var lit = {}, sig = clock + '|';
    ['REW', 'FWD', 'STOP', 'PLAY', 'REC', 'CYCLE', 'CLICK'].forEach(function (k) {
      lit[k] = on.indexOf(k) >= 0;
      sig += lit[k] ? '1' : '0';
    });
    // CYCLE and CLICK in the color of their keys on the UF1 (yours, if you gave them one), light enough to see here
    var keys = state && state.uf1 && state.uf1.online && state.uf1.keys || {}, KEY = { CYCLE: [129, 0, 255], CLICK: [255, 161, 0] };
    for (var c in KEY) { if (lit[c] && Look.any(keys[c]) && Look.coloured(keys[c])) KEY[c] = keys[c]; sig += '|' + KEY[c]; }
    if (sig === tSig) return;
    tSig = sig;
    for (c in KEY) tEl.querySelector('[data-t="' + c + '"]').style.setProperty('--lit', Look.seen(Look.hexOf(KEY[c]), 5));
    tClock.textContent = clock || '--:--:--';
    Array.prototype.forEach.call(tEl.querySelectorAll('[data-t]'), function (n) { n.classList.toggle('on', lit[n.getAttribute('data-t')]); });
  }

  // ---------------------------------------------------------------- connection
  var off = document.getElementById('offline');
  function online(on) {
    SSLBar.running(on);
    off.hidden = on;
    if (!on) clear();
  }
  // the bridge is stopped: nothing on the strips is Cubase's any more, so they go back to how they start, as
  // before Cubase is heard from (services/mixer.py: _strip)
  function clear() {
    if (state && state.stopped) return;
    var kinds = state && state.mixer ? state.mixer.kinds : {}, strips = [];
    for (var i = 0; i < 8; i++) {
      var sends = [], cues = [];
      for (var n = 0; n < 8; n++) (n < 4 ? [sends, cues] : [sends]).forEach(function (l) { l.push([0, '', '', false, false]); });
      strips.push({ name: '', colour: [0, 0, 0], number: '', vol: [0, ''], pan: [0.5, ''], sends: sends, cues: cues, input: '', output: '', read: false, write: false, inserts: [], shown: 127, controls: {}, keys: {}, eq: null,
        more: { controls: {}, keys: {} }, order: '', sc: '', behind: 127, level: -60, gr: null, solo: false, cut: false, sel: false });
    }
    state = { stopped: true, mixer: { open: false, plugin_mode: true, strips: strips, at: 0, wide: false, load: null, catalogue: null, kinds: kinds }, uf8: { online: false, strips: [] }, transport: { lit: [], clock: '' } };
    hotK = null; lastIn = {}; openAnyway = {}; lastPlug = {}; pend = {};
    render();
    paintTransport();
  }
  var es = null;
  function connect() {
    try { es = new EventSource(BRIDGE + '/events'); } catch (e) { online(false); return; }
    es.onmessage = function (ev) {
      try { state = JSON.parse(ev.data); } catch (e) { return; }
      online(true);
      if (state.bridge) SSLBar.version(state.bridge.version);
      render();
      takeView();
      paintTransport();
      watchLoad(); watchPaste();
    };
    es.onerror = function () { online(false); if (es.readyState === 2) setTimeout(connect, 2000); };      // 2: given up
  }
  setInterval(opened, 2000);
  setInterval(function () { tellOpen(true); }, 2000);      // still here, and this is open
  // plug-ins scanned from here get their starting maps (autofill.js: needs the page from the app)
  if (window.Autofill && location.port !== '8760') setInterval(function () { try { Autofill.run().catch(function () { }); } catch (e) { } }, 15000);
  opened();
  connect();
})();
