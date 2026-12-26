  // ------------------------------------------------------------ MIDI CC (LAYER 3)
  var ccData = null;
  function openCC() {
    $('list').innerHTML = '';
    api('/api/cclayer').then(function (d) { ccData = d; drawCC(); })
      .catch(function () { $('main').innerHTML = '<div class="empty">Open this page from the SSL Bridge app.</div>'; });
  }
  // touch to select: a UF8 fader touched, V-Pot turned or soft key pressed picks it on the page
  // shown (Instruments, MIDI CC); SOFT 1-5 on the Instruments page pick its page
  function handCtl(h) {
    if (h.dev !== 'uf8') return null;
    if (h.kind === 'fader' && h.id < 8) return ['faders', h.id];
    if (h.kind === 'pot' && h.id < 8) return ['vpots', h.id];
    if (h.kind === 'key' && h.id >= 0x18 && h.id <= 0x1F) return ['keys', h.id - 0x18];
    if (h.kind === 'key' && h.id >= 0x08 && h.id <= 0x0F) return ['vpots', h.id - 0x08];
    return null;
  }
  function onHand(h) {
    if (sec === 'instruments' && cur && cur.map) {
      if (h.dev === 'uf8' && h.kind === 'key' && h.id >= 0x69 && h.id <= 0x6D && cur.map.pages[h.id - 0x69]) { inst.goPage(h.id - 0x69); return; }
      var c = handCtl(h);
      if (c) inst.select(c[0], c[1]);
    } else if (sec === 'midicc' && ccData) {
      var c2 = handCtl(h);
      if (c2) { ccSel = { kind: c2[0], idx: c2[1] }; drawCC(); }
    }
  }
  if (window.Faces && Faces.onHand) Faces.onHand(onHand);
  function drawCC() {
    var m = $('main'), d = ccData, prof = d.profile;
    m.innerHTML = '';
    var head = el('div', 'head'), h = el('div');
    h.appendChild(el('h1', '', 'MIDI CC layer'));
    h.appendChild(el('div', 'meta', 'UF8 LAYER 3: the faders, V-Pots and soft keys send MIDI CCs on the \u201c' + d.port +
      '\u201d port, channel ' + d.channel + '. Record-enable the instrument track in Cubase.'));
    if (window.Faces && Faces.followToggle) { var fr = el('div', 'titlerow'); fr.appendChild(h.firstChild); fr.appendChild(Faces.followToggle()); h.insertBefore(fr, h.firstChild); }
    head.appendChild(h); m.appendChild(head);
    // every profile on a button: yours and the suggested ones (library/cc_presets.json)
    var presets = d.presets || {};
    var bar = el('div', 'ccbar');
    bar.appendChild(el('span', 'cclbl', 'Profile'));
    var seg = el('div', 'ccprof');
    seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Profile');
    Object.keys(d.profiles).forEach(function (n) {
      var b = el('button', n === prof ? 'on' : '', n);
      b.type = 'button';
      b.setAttribute('aria-pressed', n === prof ? 'true' : 'false');
      if (presets[n]) b.title = presets[n]['for'];
      b.onclick = function () { if (d.profile === n) return; d.profile = n; saveCC(); drawCC(); };
      seg.appendChild(b);
    });
    bar.appendChild(seg);
    var pr = presets[prof];
    var nb = el('button', '', 'New profile');
    nb.onclick = function () {
      var n = (prompt('Name of the new profile (a copy of ' + prof + ')') || '').trim();
      if (!n) return;
      d.profiles[n] = JSON.parse(JSON.stringify(d.profiles[prof]));
      d.controls[n] = JSON.parse(JSON.stringify(d.controls[prof] || {}));
      d.profile = n; saveCC(); drawCC();
    };
    bar.appendChild(nb);
    m.appendChild(bar);
    if (pr) {
      var fi = el('div', 'ccfor');
      fi.appendChild(el('b', '', 'For: ')); fi.appendChild(document.createTextNode(pr['for'] + '. '));
      fi.appendChild(el('span', 'meta', 'From the manuals: ' + pr.source + '.'));
      m.appendChild(fi);
    }
    var strips = [];
    for (var i = 0; i < 8; i++) strips.push({ key: ccCtl('keys', i), vpot: ccCtl('vpots', i), fader: ccCtl('faders', i), band: 'CC' });
    var wrap = el('div', 'facewrap cc');
    m.appendChild(wrap);
    Faces.uf8(wrap, { layer: 3, layerFunc: 'midicc', page: null, strips: strips });
    var lg = el('div', 'legend');
    lg.innerHTML = 'Drawn as the UF8 shows it on LAYER 3. <b>Click</b> a fader, V-Pot or soft key (or its part of the screen) ' +
      'to set its CC and name on the right. A <b>V-Pot</b> without a CC fine-tunes the fader below it. A <b>soft key</b> with a CC ' +
      'switches it between 0 and 127 (lit = 127). Leave the CC empty to keep a control free.';
    m.appendChild(lg);
    ccPlayed(m);
    drawCCEdit();
  }
  var ccSel = { kind: 'faders', idx: 0 };
  // the instruments you play from this layer (plugin_kinds "cc")
  function ccPlayed(m) {
    var card = el('div', 'card ccplayed');
    card.appendChild(el('h3', '', 'Played from this layer'));
    card.appendChild(el('div', 'sub', 'These instruments are off the Instruments list. When LAYER 2 is on and you select one\u2019s track, ' +
      'the UF8 switches to LAYER 3 by itself, and back to LAYER 2 for the next ordinary instrument. ' +
      'Add more from an instrument\u2019s page (MIDI CC only).'));
    var list = el('div', 'cclist');
    card.appendChild(list);
    m.appendChild(card);
    api('/api/instruments').then(function (l) {
      var cc = l.cc || [];
      if (!cc.length) { list.appendChild(el('div', 'meta', 'None yet.')); return; }
      // one group per maker, however the bundles spell it ("spitfireaudio", "Spitfire Audio")
      var KNOWN = { thecrowhillcompany: 'The Crow Hill Company', orchestraltools: 'Orchestral Tools', spitfireaudio: 'Spitfire Audio' };
      var byMaker = {}, shown = {};
      cc.forEach(function (it) {
        var v = it.vendor || '', k = v.toLowerCase().replace(/[^a-z0-9]/g, '') || '~';
        if (!shown[k] || (/\s/.test(v) && !/\s/.test(shown[k]))) shown[k] = KNOWN[k] || v || 'Maker unknown';
        (byMaker[k] = byMaker[k] || []).push(it);
      });
      Object.keys(byMaker).sort(function (a, b) { return shown[a].toLowerCase() < shown[b].toLowerCase() ? -1 : 1; }).forEach(function (k) {
        var v = shown[k];
        byMaker[k].sort(function (a, b) { return (a.friendly || a.name).toLowerCase() < (b.friendly || b.name).toLowerCase() ? -1 : 1; });
        var g = el('div', 'ccmaker');
        var gh = el('div', 'gh');
        gh.appendChild(el('b', '', v));
        gh.appendChild(el('span', 'meta', byMaker[k].length + (byMaker[k].length === 1 ? ' plug-in' : ' plug-ins')));
        g.appendChild(gh);
        byMaker[k].forEach(function (it) {
          var r = el('div', 'ccrowi');
          r.appendChild(el('span', 'nm', it.friendly || it.name));
          if (!it.scanned) r.appendChild(el('span', 'meta', 'not scanned'));
          var b = el('button', '', 'Back to Instruments');
          b.onclick = function () {
            api('/api/kind', { cid: it.scanned ? it.cid : '', name: it.name, kind: 'instrument' })
              .then(function () { state(it.name + ' is back under Instruments'); drawCC(); })
              .catch(function (e) { state('Not saved: ' + e.message, true); });
          };
          r.appendChild(b);
          g.appendChild(r);
        });
        list.appendChild(g);
      });
    }).catch(function () { list.appendChild(el('div', 'meta', 'Open this page from the SSL Bridge app.')); });
  }
  var CC_COMMON = [[1, 'Modulation'], [11, 'Expression'], [2, 'Breath'], [7, 'Volume'], [10, 'Pan'], [21, 'Vibrato'], [64, 'Sustain']];
  function ccRows() {
    var d = ccData, ctl = d.controls[d.profile] || (d.controls[d.profile] = {});
    var rows = { faders: d.profiles[d.profile], vpots: ctl.vpots || (ctl.vpots = []), keys: ctl.keys || (ctl.keys = []) };
    KINDS.forEach(function (k) { for (var i = 0; i < 8; i++) if (!rows[k][i]) rows[k][i] = [null, '']; });
    return rows;
  }
  function ccCtl(kind, i) {
    var e = ccRows()[kind][i], has = e[0] !== null && e[0] !== undefined && e[0] !== '';
    var label = e[1] || (has ? 'CC ' + e[0] : kind === 'vpots' ? 'fine' : '');
    return { label: label, value: has ? 'CC ' + e[0] : '', empty: !has && !(kind === 'vpots'),
             sel: ccSel.kind === kind && ccSel.idx === i, pos: kind === 'faders' && has ? 0.5 : undefined,
             title: KIND_NAME[kind] + ' ' + (i + 1) + ': ' + (has ? 'CC ' + e[0] + (e[1] ? ' ' + e[1] : '') : kind === 'vpots' ? 'fine-tunes the fader' : 'no CC'),
             wire: function (c) { c.onclick = function () { ccSel = { kind: kind, idx: i }; drawCC(); }; } };
  }
  function drawCCEdit() {
    var box = $('picker'), e = ccRows()[ccSel.kind][ccSel.idx], k = ccSel.kind;
    box.innerHTML = '';
    var ph = el('div', 'ph ccedit');
    var h = el('h2', '', KIND_NAME[k] + ' ' + (ccSel.idx + 1) + ' ');
    h.appendChild(el('small', '', '\u00b7 LAYER 3 \u00b7 ' + ccData.profile));
    ph.appendChild(h);
    var r1 = el('div', 'row'); r1.appendChild(el('label', '', 'CC'));
    var cc = el('input'); cc.type = 'number'; cc.min = 0; cc.max = 127; cc.placeholder = 'none';
    cc.value = e[0] === null || e[0] === undefined ? '' : e[0];
    cc.onchange = function () { var v = parseInt(cc.value, 10); e[0] = isNaN(v) ? null : Math.max(0, Math.min(127, v)); saveCC(); drawCC(); };
    r1.appendChild(cc);
    var clr = el('button', '', 'None'); clr.onclick = function () { e[0] = null; saveCC(); drawCC(); };
    r1.appendChild(clr);
    ph.appendChild(r1);
    var r2 = el('div', 'row'); r2.appendChild(el('label', '', 'Name'));
    var nm = el('input'); nm.type = 'text'; nm.maxLength = 16; nm.placeholder = k === 'vpots' ? 'fine-tune' : 'shown on the screen'; nm.value = e[1] || '';
    nm.onchange = function () { e[1] = nm.value.trim(); saveCC(); drawCC(); };
    r2.appendChild(nm);
    ph.appendChild(r2);
    ph.appendChild(el('div', 'hint', k === 'vpots' ? 'Without a CC this V-Pot fine-tunes the fader below it.'
                                    : k === 'keys' ? 'With a CC the key switches it between 0 and 127; it lights at 127.'
                                    : 'The fader sends this CC, 0 at the bottom to 127 at the top.'));
    ph.appendChild(el('div', 'curp', 'Common CCs'));
    var com = el('div', 'common');
    CC_COMMON.forEach(function (c) {
      var b = el('button', '', c[0] + ' ' + c[1]);
      b.onclick = function () { e[0] = c[0]; if (!e[1]) e[1] = c[1]; saveCC(); drawCC(); };
      com.appendChild(b);
    });
    ph.appendChild(com);
    box.appendChild(ph);
  }
  function saveCC() {
    var d = ccData, ctl = d.controls[d.profile] || {};
    later(function () {
      api('/api/cclayer', { profile: d.profile, faders: d.profiles[d.profile], vpots: ctl.vpots, keys: ctl.keys })
        // keep this page's own copy: the controls on screen point into it (replacing it made every
        // change after the first save go to a copy nobody looked at, so the profile switched back)
        .then(function (r) { ccData.port = r.port; ccData.channel = r.channel; ccData.presets = r.presets; saved(); })
        .catch(function (x) { state('Not saved: ' + x.message, true); });
    });
  }

