// Built from bridge/ui/web/src/mapping/ by tools/build_scripts.py: edit the parts there, then run it.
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
    var o = { headers: { 'X-Page': sec === 'softkeys' ? 'keys' : sec } };          // whose Undo it is
    if (body !== undefined) { o.method = 'POST'; o.body = JSON.stringify(body); }
    return fetch(path, o).then(function (r) {
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.statusText); if (body !== undefined) undoState(); return j; });
    });
  }
  // ---- Undo and Redo: each page's own changes, one save a step (services/undo.py)
  var ARROW = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6.5H10a3.5 3.5 0 0 1 0 7H6.5M6 3.2 2.8 6.5 6 9.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  $('undoBtn').innerHTML = $('redoBtn').innerHTML = ARROW;
  function undoState(d) {
    var show = function (x) { $('undoBtn').disabled = !x.undo; $('redoBtn').disabled = !x.redo; };
    if (d) show(d); else api('/api/undo').then(show).catch(function () { });
  }
  var saving = false;                                // a change on its way: Undo waits for it
  function undo(redo, tries) {
    if (saving && !(tries > 20)) { setTimeout(function () { undo(redo, (tries || 0) + 1); }, 100); return; }
    api(redo ? '/api/redo' : '/api/undo', {}).then(function (r) {
      undoState(r);
      return Promise.resolve(refresh(r.cids || [])).then(function () { state(r.message || (redo ? 'Put back' : 'Undone')); });
    }).catch(function (e) { state(e.message, true); undoState(); });
  }
  $('undoBtn').onclick = function () { undo(false); };
  $('redoBtn').onclick = function () { undo(true); };
  document.addEventListener('keydown', function (e) {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'z' || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    e.preventDefault(); undo(e.shiftKey);
  });
  function state(msg, err) { saving = /^Saving/.test(msg); var s = $('saveState'); s.textContent = msg; s.title = msg; s.className = err ? 'err' : ''; }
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

  // ------------------------------------------------------------ sections and the list
  function route() {
    if (/^#softkeys/.test(location.hash)) { history.replaceState(null, '', '#keys'); }   // merged into Key Mapping
    var h = (location.hash || '#instruments').slice(1).split('/');
    var s = ['instruments', 'plugins', 'midicc', 'keys', 'softkeys'].indexOf(h[0]) >= 0 ? h[0] : 'instruments';
    var daw = s === 'keys' || s === 'softkeys' || s === 'plugins';     // DAW Control's three tabs
    var cid = (h[1] || '').toUpperCase();
    var top = daw ? 'daw' : s;
    document.querySelectorAll('#sections a[data-sec]').forEach(function (a) { a.classList.toggle('on', a.dataset.sec === top); if (a.dataset.sec === top) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('subnav').hidden = !daw;
    document.querySelectorAll('#subnav a').forEach(function (a) { a.classList.toggle('on', a.dataset.sub === s); });
    document.body.classList.toggle('nolist', s === 'midicc' || s === 'keys' || s === 'softkeys');
    if (s !== sec) {
      sec = s; undoState(); cur = null; pick = null; lib = null; filterText = ''; $('search').value = '';
      $('main').innerHTML = ''; drawPicker();
      $('search').placeholder = s === 'plugins' ? 'Search plug-ins' : 'Search instruments';
      if (s === 'midicc') { openCC(); return; }
      if (s === 'keys') { $('list').innerHTML = ''; window.KeysPage.open($('main'), { api: api, state: state, picker: $('picker'), surface: /^uf1$/i.test(h[1] || '') ? 'uf1' : null }); return; }
      if (s === 'softkeys') { $('list').innerHTML = ''; window.SoftKeysPage.open($('main'), { api: api, state: state, picker: $('picker') }); return; }
      loadList().then(function () {
        var go = cid || lastPicked();
        if (go) {
          history.replaceState(null, '', '#' + sec + '/' + go);
          Promise.resolve(openItem(go)).then(function () {           // show it in the list too
            var it = document.querySelector('#list .item.sel'); if (it) it.scrollIntoView({ block: 'center' });
          });
        }
        else $('main').innerHTML = '<div class="empty">Nothing scanned yet.</div>';
      });
      return;
    }
    if (s !== 'midicc' && s !== 'keys' && s !== 'softkeys' && cid && (!cur || cur.cid !== cid)) openItem(cid);
  }
  window.addEventListener('hashchange', route);
  // after Undo: the page as it is now, on the plug-in the change was about
  function refresh(cids) {
    if (sec === 'midicc') { openCC(); return; }
    if (sec === 'keys') { window.SoftKeysPage.reload(); return window.KeysPage.refresh(); }
    var cid = cids[0] || (cur && cur.cid);
    return loadList().then(function () {
      if (!lib.items.some(function (it) { return it.cid === cid; })) cid = cur && cur.cid;
      if (cid) { history.replaceState(null, '', '#' + sec + '/' + cid); return openItem(cid); }
    });
  }
  // the instrument / plug-in last open on each page, else the first in the list as it's sorted
  function lastPicked() {
    var items = (lib && lib.items) || [], c = '';
    try { c = localStorage.getItem('lastPicked.' + sec) || ''; } catch (e) { }
    if (c && items.some(function (it) { return it.cid === c; })) return c;
    if (!items.length) return '';
    var v = view(), first = items.slice();
    if (v.filter !== 'all' && v.filter !== 'missing' && TESTS[v.filter]) first = first.filter(TESTS[v.filter]);
    first.sort(sorter(v.sort));
    return (first[0] || items[0]).cid;
  }
  function rememberPick(c) { try { localStorage.setItem('lastPicked.' + sec, c); } catch (e) { } }
  function loadList() {
    return api(sec === 'plugins' ? '/api/plugins' : '/api/instruments').then(function (l) { lib = l; drawList(); })
      .catch(function () {
        $('list').innerHTML = '';
        $('main').innerHTML = '<div class="empty">Open this page from the SSL Bridge app.</div>';
      });
  }
  function shownName(it) { return it.friendly || it.name; }
  // what the list shows and in which order: kept per page (Instruments / Plugins)
  var FILTERS = {
    instruments: [['all', 'All'], ['yours', 'Yours'], ['qc', 'Quick Controls'], ['missing', 'Not scanned']],
    plugins: [['all', 'All'], ['cs', 'CS'], ['bc', 'BC'], ['eq', 'EQ'], ['yours', 'Yours'], ['off', 'Not on UC1'], ['missing', 'Not scanned']]
  };
  var TESTS = {
    yours: function (it) { return !!it.edited; }, qc: function (it) { return !!it.qc; },
    cs: function (it) { return it.uc1 === 'cs'; }, bc: function (it) { return it.uc1 === 'bc'; },
    eq: function (it) { return !!it.eq; }, off: function (it) { return !it.uc1; }
  };
  function view() {
    var v = {};
    try { v = JSON.parse(localStorage.getItem('listView.' + sec) || '{}') || {}; } catch (e) { }
    return { filter: v.filter || 'all', sort: v.sort || 'name', group: !!v.group };
  }
  function setView(k, val) {
    var v = view(); v[k] = val;
    try { localStorage.setItem('listView.' + sec, JSON.stringify(v)); } catch (e) { }
    drawList();
  }
  $('sortBy').onchange = function () { setView('sort', this.value); };
  $('groupBy').onclick = function () { setView('group', !view().group); };
  function sorter(how) {
    var nm = function (it) { return shownName(it).toLowerCase(); };
    var mk = function (it) { return (it.vendor || '\uffff').toLowerCase(); };
    if (how === 'maker') return function (a, b) { return mk(a) < mk(b) ? -1 : mk(a) > mk(b) ? 1 : nm(a) < nm(b) ? -1 : 1; };
    if (how === 'recent') return function (a, b) { return (b.taken || '') < (a.taken || '') ? -1 : (b.taken || '') > (a.taken || '') ? 1 : nm(a) < nm(b) ? -1 : 1; };
    if (how === 'controls') return function (a, b) { return (b.params || 0) - (a.params || 0) || (nm(a) < nm(b) ? -1 : 1); };
    return function (a, b) { return nm(a) < nm(b) ? -1 : nm(a) > nm(b) ? 1 : 0; };
  }
  function drawChips(items, nMissing) {
    var box = $('chips'), v = view();
    box.innerHTML = '';
    (FILTERS[sec] || []).forEach(function (f) {
      var n = f[0] === 'all' ? items.length + nMissing : f[0] === 'missing' ? nMissing : items.filter(TESTS[f[0]]).length;
      var b = el('button', v.filter === f[0] ? 'on' : '');
      b.type = 'button';
      b.setAttribute('aria-pressed', v.filter === f[0] ? 'true' : 'false');
      b.appendChild(document.createTextNode(f[1]));
      b.appendChild(el('span', 'n', String(n)));
      b.disabled = !n && v.filter !== f[0];
      b.onclick = function () { setView('filter', v.filter === f[0] ? 'all' : f[0]); };
      box.appendChild(b);
    });
    $('sortBy').value = v.sort;
    $('groupBy').setAttribute('aria-pressed', v.group ? 'true' : 'false');
  }
  function drawList() {
    var box = $('list'), q = filterText.toLowerCase();
    box.innerHTML = '';
    if (!lib) return;
    var v = view();
    var match = function (it) { return !q || (shownName(it) + ' ' + it.name + ' ' + (it.vendor || '')).toLowerCase().indexOf(q) >= 0; };
    var all = lib.items.filter(match), miss = lib.missing.filter(match), unk = (lib.unknown || []).filter(match);
    drawChips(all, miss.length + unk.length);
    var items = v.filter === 'missing' ? [] : v.filter === 'all' ? all.slice() : all.filter(TESTS[v.filter]);
    var showMissingRows = v.filter === 'all' || v.filter === 'missing';
    items.sort(sorter(v.sort));
    var itemRow = function (it) {
      var d = el('div', 'item' + (cur && cur.cid === it.cid ? ' sel' : ''));
      var nm = el('span', 'nm2');
      nm.appendChild(el('span', 'nm', shownName(it)));
      var sub = [it.friendly ? it.name : '', v.group ? '' : it.vendor, it.hint, it.params ? it.params + ' controls' : ''].filter(Boolean).join(' \u00b7 ');
      if (sub) nm.appendChild(el('span', 'sub', sub));
      d.appendChild(nm);
      if (it.edited) d.appendChild(el('span', 'badge ed', 'EDITED'));
      if (it.qc) d.appendChild(el('span', 'badge qc', 'QC'));
      if (it.uc1) d.appendChild(el('span', 'badge qc', it.uc1 === 'cs' ? 'CS' : 'BC'));
      if (it.eq) d.appendChild(el('span', 'badge sw', 'EQ'));
      d.title = it.name + ' \u00b7 ' + it.params + ' controls' + (it.taken ? ' \u00b7 scanned ' + it.taken : '');
      d.onclick = function () { location.hash = sec + '/' + it.cid; };
      box.appendChild(d);
    };
    if (v.filter !== 'missing') {
      var label = { all: 'Scanned', yours: 'Yours', qc: 'Quick Controls', cs: 'Channel strip', bc: 'Bus compressor', eq: 'Drawn as an EQ', off: 'Not on the UC1' }[v.filter] || 'Scanned';
      if (v.group) {
        var groups = {}, order = [];
        items.forEach(function (it) { var k = it.vendor || 'Maker unknown'; if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(it); });
        order.sort(function (a, b) { return a === 'Maker unknown' ? 1 : b === 'Maker unknown' ? -1 : a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
        if (!order.length) box.appendChild(el('div', 'grp', label + ' \u00b7 0'));
        order.forEach(function (k) { box.appendChild(el('div', 'grp', k + ' \u00b7 ' + groups[k].length)); groups[k].forEach(itemRow); });
      } else {
        box.appendChild(el('div', 'grp', label + ' \u00b7 ' + items.length));
        items.forEach(itemRow);
      }
    }
    var row = function (it, quick) {
      var d = el('div', 'item missing');
      var nm = el('span', 'nm2');
      nm.appendChild(el('span', 'nm', it.name));
      if (it.vendor) nm.appendChild(el('span', 'sub', it.vendor));
      d.appendChild(nm);
      if (it.moved) d.appendChild(el('span', 'badge ed', 'MOVED'));
      if (quick) {                                   // the bundle doesn't say: one click to file it here
        var b = el('button', 'mini', sec === 'plugins' ? 'Effect' : 'Instrument');
        b.title = 'File it under ' + (sec === 'plugins' ? 'Plugins' : 'Instruments');
        b.onclick = function (ev) { ev.stopPropagation(); setKind(it, sec === 'plugins' ? 'insert' : 'instrument'); };
        d.appendChild(b);
      }
      d.onclick = function () { showMissing(it); };
      box.appendChild(d);
    };
    if (lib.inventory && showMissingRows) {
      miss.sort(sorter(v.sort === 'maker' ? 'maker' : 'name'));
      box.appendChild(el('div', 'grp', 'Installed, not scanned yet \u00b7 ' + miss.length));
      miss.forEach(function (it) { row(it, false); });
      if (unk.length) {
        var g = el('div', 'grp', 'Installed, kind unknown \u00b7 ' + unk.length);
        g.appendChild(el('small', '', 'Their VST3 bundle doesn\u2019t say whether they\u2019re instruments or effects (listed on both pages). ' +
          'Press ' + (sec === 'plugins' ? 'Effect' : 'Instrument') + ' to file one here.'));
        box.appendChild(g);
        unk.forEach(function (it) { row(it, true); });
      }
    }
    if (!box.querySelector('.item')) box.appendChild(el('div', 'more', q ? 'Nothing matches \u201c' + filterText + '\u201d.' : 'Nothing here.'));
    $('invInfo').textContent = lib.inventory
      ? 'VST3 folders read ' + lib.inventory.scanned + ': ' + lib.inventory.count + ' plug-ins.'
      : 'Rescan to see which installed plug-ins have no scan yet.';
  }
  $('search').oninput = function () { filterText = this.value; drawList(); };
  $('rescan').onclick = function () {
    var b = this; b.disabled = true; b.textContent = 'Reading VST3 folders\u2026';
    api('/api/vst3/rescan', {}).then(function (r) { state('Found ' + r.count + ' VST3 plug-ins'); return loadList(); })
      .catch(function (e) { state('Rescan failed: ' + e.message, true); })
      .then(function () { b.disabled = false; b.textContent = 'Rescan VST3 folders'; });
  };

  function showMissing(it) {
    cur = null; pick = null; drawList(); drawPicker();
    var m = $('main');
    m.innerHTML = '';
    var head = el('div', 'head'), h = el('div');
    h.appendChild(el('h1', '', it.name));
    h.appendChild(el('div', 'meta', [it.vendor, it.cid, it.bundle].filter(Boolean).join(' \u00b7 ')));
    head.appendChild(h); m.appendChild(head);
    var p = el('div', 'info');
    p.innerHTML = 'Installed, but the library has <b>no scan</b> of it yet, so its controls are unknown. To scan it: put it ' +
      (sec === 'plugins' ? 'in an insert slot' : 'on an instrument track') + ' in Cubase, <b>select the track</b>, press <b>360</b> on the UF8 ' +
      '(the key lights while it reads), then come back here: it moves up to the scanned list.';
    m.appendChild(p);
    var kb = el('div', 'kindbar');
    kb.appendChild(el('span', 'meta', it.kind === 'unknown' ? 'Its bundle doesn\u2019t say what it is.' : 'Listed as ' + (it.kind === 'instrument' ? 'an instrument' : 'an effect') + (it.moved ? ' (by you).' : ' (by its bundle).')));
    var kinds = [['instrument', 'It\u2019s an instrument'], ['insert', 'It\u2019s an effect']];
    if (sec === 'instruments') kinds.push(['cc', 'MIDI CC only']);
    kinds.forEach(function (o) {
      var b = el('button', '', o[1]); b.disabled = it.kind === o[0];
      if (o[0] === 'cc') b.title = 'Played from the MIDI CC layer only: off the Instruments list, and LAYER 2 hands it to LAYER 3';
      b.onclick = function () { setKind(it, o[0]); };
      kb.appendChild(b);
    });
    if (it.moved) { var u = el('button', '', 'As its bundle says'); u.onclick = function () { setKind(it, null); }; kb.appendChild(u); }
    m.appendChild(kb);
    // already scanned under another name (an older version, a maker's prefix): tie them together
    var lb = el('div', 'kindbar');
    lb.appendChild(el('span', 'meta', 'Already scanned under another name?'));
    var sel = el('select');
    sel.appendChild(new Option('It\u2019s the scanned\u2026', ''));
    (lib.all || []).forEach(function (o) {
      sel.appendChild(new Option(o.friendly ? o.friendly + ' (' + o.name + ')' : o.name, o.cid));
    });
    var go = el('button', '', 'Link'); go.disabled = true;
    sel.onchange = function () { go.disabled = !sel.value; };
    go.onclick = function () {
      api('/api/link', { name: it.name, cid: sel.value }).then(function () {
        state(it.name + ' is the scanned ' + sel.options[sel.selectedIndex].text);
        $('main').innerHTML = '<div class="empty">Pick one on the left.</div>';
        return loadList();
      }).catch(function (e) { state('Not saved: ' + e.message, true); });
    };
    lb.appendChild(sel); lb.appendChild(go);
    m.appendChild(lb);
  }

  // Move to Instruments / Plugins (plugin_kinds.json); null: back to what the scan / bundle says
  function setKind(it, kind) {
    api('/api/kind', { cid: it.cid || '', name: it.name, kind: kind }).then(function () {
      state(kind === 'cc' ? (it.name + ' is played from the MIDI CC layer (see MIDI CC)')
            : kind ? (it.name + ' filed under ' + (kind === 'instrument' ? 'Instruments' : 'Plugins')) : 'Back to automatic');
      var other = kind === 'instrument' ? 'instruments' : kind === 'insert' ? 'plugins' : sec;
      if (kind === 'cc' && sec === 'instruments') { $('main').innerHTML = '<div class="empty">Pick one on the left.</div>'; return loadList(); }
      if (it.scanned && other !== sec) { location.hash = other + '/' + it.cid; return; }
      $('main').innerHTML = '<div class="empty">Pick one on the left.</div>';
      return loadList();
    }).catch(function (e) { state('Not saved: ' + e.message, true); });
  }

  function openItem(cid) {
    rememberPick(cid);
    var path = sec === 'plugins' ? '/api/plugin' : '/api/instrument';
    // a scan made since the build gets its automatic map first (autofill.js)
    return (window.Autofill ? Autofill.run() : Promise.resolve(0)).then(function () {
      return api(path + '?cid=' + encodeURIComponent(cid));
    }).then(function (r) {
      cur = r; cur.byTag = {}; state('');
      r.params.forEach(function (p) { cur.byTag[p[0]] = p; });
      pick = null; pFilter = '';
      if (lastCid !== cid) inst.page = 0;
      lastCid = cid;
      drawList();
      if (sec === 'plugins') plug.draw(); else inst.draw();
      drawPicker();
    }).catch(function (e) { state('Couldn\u2019t load: ' + e.message, true); });
  }

  function ccOnlyBtn() {
    var b = el('button', '', 'MIDI CC only');
    b.title = 'You play it from the MIDI CC layer only: it leaves this list, and on LAYER 2 the UF8 switches to LAYER 3 when its track is selected';
    b.onclick = function () { setKind({ cid: cur.cid, name: cur.name, scanned: true }, 'cc'); };
    return b;
  }
  function moveBtn(to) {
    var b = el('button', '', to === 'instrument' ? 'Move to Instruments' : 'Move to Plugins');
    b.title = to === 'instrument' ? 'It\u2019s an instrument: list it under Instruments' : 'It\u2019s an effect: list it under Plugins';
    b.onclick = function () { setKind({ cid: cur.cid, name: cur.name, scanned: true }, to); };
    return b;
  }

  // name of a plug-in, with your own name over it
  function headBlock(m, actions) {
    var head = el('div', 'head'), h = el('div');
    var nb = el('div', 'namebox');
    var title = el('h1', '', cur.friendly || cur.name);
    var ren = el('button', '', cur.friendly ? 'Rename' : 'Set a name');
    ren.title = 'Your own name for this plug-in, shown here and in the list (the plug-in keeps its own)';
    ren.onclick = function () {
      var inp = el('input'); inp.type = 'text'; inp.maxLength = 64; inp.value = cur.friendly || cur.name;
      nb.replaceChild(inp, title); ren.hidden = true; inp.focus(); inp.select();
      var done = function () {
        var v = inp.value.trim(); if (v === cur.name) v = '';
        api('/api/name', { cid: cur.cid, name: v }).then(function (r) {
          cur.friendly = r.friendly;
          lib.items.forEach(function (it) { if (it.cid === cur.cid) it.friendly = r.friendly; });
          drawList(); (sec === 'plugins' ? plug : inst).draw(); state('Name saved');
        }).catch(function (e) { state('Not saved: ' + e.message, true); });
      };
      inp.onkeydown = function (e) { if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') { inp.value = cur.friendly || cur.name; inp.blur(); } };
      inp.onblur = done;
    };
    nb.appendChild(title); nb.appendChild(ren);
    h.appendChild(nb);
    head.appendChild(h);
    var acts = el('div', 'actions');
    (actions || []).forEach(function (b) { acts.appendChild(b); });
    head.appendChild(acts);
    m.appendChild(head);
  }

  // ------------------------------------------------------------ the parameter picker
  // pick = { title, sub, entry: {tag, title, label?} | null, labelMax (0: no label), switches: bool,
  //          set(tag | null), label(text), clearText }
  function usedWhere(tag) { return sec === 'plugins' ? plug.usedWhere(tag) : inst.usedWhere(tag); }
  function drawPicker() {
    var box = $('picker');
    box.innerHTML = '';
    if (!pick || !cur) { var none = el('div', 'empty'), qc = sec !== 'plugins' && cur && cur.map && cur.map.faders_qc; box.appendChild(none); none.appendChild(el('h3', '', qc ? 'Quick Controls' : 'Pick a control')); none.appendChild(el('div', '', sec === 'plugins' ? 'Click a UC1 control or an EQ band field to assign a parameter.'
                                                                               : cur && cur.map && cur.map.faders_qc
                                                                               ? 'The faders and V-Pots hold the track\u2019s Quick Controls (set them in Cubase\u2019s Quick Controls tab). Pick Parameters beside \u201cFaders hold\u201d to map this instrument\u2019s own; your map is kept.'
                                                                               : 'Click a soft key, V-Pot or fader to assign a parameter.')); return; }
    var e = pick.entry;
    var ph = el('div', 'ph');
    var h = el('h2', '', pick.title + ' ');
    if (pick.sub) h.appendChild(el('small', '', '\u00b7 ' + pick.sub));
    ph.appendChild(h);
    if (pick.labelMax) {
      var row = el('div', 'row');
      row.appendChild(el('label', '', 'Label'));
      var inp = el('input'); inp.type = 'text'; inp.maxLength = pick.labelMax; inp.value = e ? e.label : ''; inp.disabled = !e;
      inp.placeholder = e ? '' : 'pick a parameter first';
      var cnt = el('span', 'count', (e ? e.label.length : 0) + '/' + pick.labelMax);
      inp.oninput = function () { cnt.textContent = inp.value.length + '/' + pick.labelMax; };
      inp.onchange = function () { if (e) pick.label(inp.value.trim() || short(e.title, pick.labelMax)); };
      row.appendChild(inp); row.appendChild(cnt);
      ph.appendChild(row);
    }
    var cp = el('div', 'curp');
    if (e) {
      cp.appendChild(document.createTextNode((pick.auto ? 'Automatic: ' : 'Parameter: ')));
      cp.appendChild(el('b', '', e.title));
      if (!pick.auto) {
        var clr = el('button', '', pick.clearText || 'Clear'); clr.style.marginLeft = '8px';
        clr.onclick = function () { pick.set(null); };
        cp.appendChild(clr);
      }
      if (!cur.byTag[e.tag]) cp.appendChild(el('div', '', '(not in this scan: the plug-in may have changed)'));
    } else cp.textContent = 'Nothing assigned.';
    ph.appendChild(cp);
    var s = el('input'); s.type = 'search'; s.id = 'psearch'; s.placeholder = 'Search ' + cur.params.length + ' parameters';
    s.value = pFilter; s.autocomplete = 'off'; s.spellcheck = false;
    s.oninput = function () { pFilter = s.value; drawParams(); };
    ph.appendChild(s);
    if (pick.switches) {
      var f = el('div', 'pfilters'), lab = el('label'), cb = el('input');
      cb.type = 'checkbox'; cb.checked = onlySwitch;
      cb.onchange = function () { onlySwitch = cb.checked; drawParams(); };
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' On / Off switches only'));
      f.appendChild(lab); ph.appendChild(f);
    }
    box.appendChild(ph);
    var pl = el('div'); pl.id = 'plist'; box.appendChild(pl);
    drawParams();
  }
  function drawParams() {
    var pl = $('plist');
    if (!pl || !pick) return;
    pl.innerHTML = '';
    var q = pFilter.toLowerCase().split(/\s+/).filter(Boolean), e = pick.entry, n = 0, LIMIT = 400;
    var words = function (t) { t = t.toLowerCase(); for (var i = 0; i < q.length; i++) if (t.indexOf(q[i]) < 0) return false; return true; };
    for (var i = 0; i < cur.params.length; i++) {
      var p = cur.params[i];
      if (pick.switches && onlySwitch && !p[4]) continue;
      if (q.length && !words(p[1])) continue;
      if (++n > LIMIT) continue;
      pl.appendChild(paramRow(p, e));
    }
    if (n > LIMIT) pl.appendChild(el('div', 'more', (n - LIMIT) + ' more: type to narrow it down'));
    if (!n) pl.appendChild(el('div', 'more', pick.switches && onlySwitch ? 'No On / Off switches match. Untick the box to see every parameter.' : 'Nothing matches.'));
  }
  function paramRow(p, e) {
    var used = usedWhere(p[0]);
    var r = el('div', 'p' + (e && e.tag === p[0] ? ' cur' : '') + (used.length ? ' used' : ''));
    r.appendChild(el('span', 't', p[1]));
    if (p[4]) r.appendChild(el('span', 'badge sw', 'ON/OFF'));
    r.appendChild(el('span', 'v', (p[2] + (p[3] ? ' ' + p[3] : '')).trim()));
    if (used.length) r.appendChild(el('span', 'u', used.join(' ')));
    r.title = p[1] + ' (tag ' + p[0] + ')' + (used.length ? '\nUsed: ' + used.join(', ') : '');
    r.onclick = function () { if (pick) pick.set(p[0]); };
    r.draggable = true;
    r.ondragstart = function (ev) { ev.dataTransfer.setData('text/plain', JSON.stringify({ tag: p[0] })); };
    return r;
  }
  function dropTarget(c, onTag, onCell) {
    c.ondragover = function (ev) { ev.preventDefault(); c.classList.add('over'); };
    c.ondragleave = function () { c.classList.remove('over'); };
    c.ondrop = function (ev) {
      ev.preventDefault(); c.classList.remove('over');
      var d; try { d = JSON.parse(ev.dataTransfer.getData('text/plain')); } catch (x) { return; }
      if (d.tag !== undefined) onTag(d.tag);
      else if (d.cell && onCell) onCell(d.cell);
    };
  }

  // ------------------------------------------------------------ Instruments (UF8 LAYER 2)
  var inst = {
    page: 0, sel: null,
    pg: function () { return cur.map.pages[inst.page]; },
    usedWhere: function (tag) {
      var out = [];
      cur.map.pages.forEach(function (p, pi) {
        KINDS.forEach(function (k) { p[k].forEach(function (e, i) { if (e && e.tag === tag) out.push(KIND_SHORT[k] + (i + 1) + '\u00b7' + (pi + 1)); }); });
      });
      return out;
    },
    entryFor: function (kind, tag) {
      var p = cur.byTag[tag];
      return { tag: tag, title: p ? p[1] : '', label: short(p ? p[1] : '', cur.label_max[kind]) };
    },
    select: function (kind, i) {
      if (!inst.sel || inst.sel.kind !== kind) pFilter = '';
      inst.sel = { kind: kind, idx: i };
      inst.draw(); inst.picker();
    },
    picker: function () {
      var s = inst.sel;
      if (!s || cur.map.faders_qc) { pick = null; drawPicker(); return; }
      pick = { title: KIND_NAME[s.kind] + ' ' + (s.idx + 1), sub: 'page ' + (inst.page + 1) + ' ' + inst.pg().name,
               entry: inst.pg()[s.kind][s.idx], labelMax: cur.label_max[s.kind], switches: s.kind === 'keys',
               set: function (tag) { inst.assign(s.kind, s.idx, tag); },
               label: function (t) { var e = inst.pg()[s.kind][s.idx]; if (e) { e.label = t; inst.save(); inst.draw(); } } };
      drawPicker();
    },
    assign: function (kind, i, tag) {
      inst.pg()[kind][i] = tag === null ? null : inst.entryFor(kind, tag);
      inst.sel = { kind: kind, idx: i };
      inst.save(); inst.draw(); inst.picker();
    },
    swap: function (k1, i1, k2, i2) {
      if (k1 === k2 && i1 === i2) return;
      var p = inst.pg(), a = p[k1][i1], b = p[k2][i2];
      var fit = function (e, k) { return e ? { tag: e.tag, title: e.title, label: e.label.slice(0, cur.label_max[k]) } : null; };
      p[k1][i1] = fit(b, k1); p[k2][i2] = fit(a, k2);
      inst.sel = { kind: k2, idx: i2 };
      inst.save(); inst.draw(); inst.picker();
    },
    save: function () {
      var cid = cur.cid, map = cur.map;
      later(function () {
        api('/api/instrument', { cid: cid, map: map }).then(function (r) {
          if (cur && cur.cid === cid) { cur.edited = r.edited; cur.map = r.map; }
          lib.items.forEach(function (it) { if (it.cid === cid) { it.edited = r.edited; it.qc = !!r.map.faders_qc; } });
          saved(); drawList();
          var rb = $('resetBtn'); if (rb) rb.disabled = !r.edited;
        }).catch(function (x) { state('Not saved: ' + x.message, true); });
      });
    },
    draw: function () {
      var m = $('main');
      m.innerHTML = '';
      var reset = el('button', '', cur.default ? 'Reset to default' : 'Clear map');
      reset.id = 'resetBtn'; reset.disabled = !cur.edited;
      reset.onclick = function () {
        if (!confirm((cur.default ? 'Reset ' + (cur.friendly || cur.name) + ' to its default map?' : 'Clear your map for ' + (cur.friendly || cur.name) + '?') +
                     ' Your changes to it are lost.')) return;
        api('/api/instrument/reset', { cid: cur.cid }).then(function () { state('Reset'); lastCid = null; return openItem(cur.cid); })
          .then(function () { return loadList(); });
      };
      var used = KINDS.some(function (k) { return inst.pg()[k].some(function (e) { return e; }); });
      var clear = el('button', '', 'Clear page');
      clear.disabled = !used; clear.title = 'Take everything off this page (SOFT ' + (inst.page + 1) + '). Undo brings it back';
      clear.onclick = function () {
        KINDS.forEach(function (k) { inst.pg()[k] = inst.pg()[k].map(function () { return null; }); });
        inst.sel = null; inst.save(); inst.draw(); inst.picker();
      };
      headBlock(m, [ccOnlyBtn(), moveBtn('insert'), clear, reset]);
      var bar = el('div', 'pagebar'), tabs = el('div', 'tabs');
      cur.map.pages.forEach(function (p, i) {
        var t = el('div', 'tab' + (i === inst.page ? ' sel' : ''));
        t.appendChild(el('span', 'n', 'SOFT ' + (i + 1)));
        var nm = el('span', '', p.name);
        t.appendChild(nm);
        var n = 0;
        KINDS.forEach(function (k) { p[k].forEach(function (e) { if (e) n++; }); });
        t.appendChild(el('span', 'cnt', n ? String(n) : ''));
        t.onclick = function () { inst.goPage(i); };
        t.ondblclick = function () {
          var inp = el('input'); inp.type = 'text'; inp.maxLength = 12; inp.value = p.name;
          t.replaceChild(inp, nm); inp.focus(); inp.select();
          inp.onblur = function () { p.name = inp.value.trim() || cur.page_names[i]; inst.save(); inst.draw(); };
          inp.onkeydown = function (e) { if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') { inp.value = p.name; inp.blur(); } };
        };
        t.title = 'Double-click to rename';
        tabs.appendChild(t);
      });
      bar.appendChild(tabs);
      var opts = el('div', 'opts');
      opts.appendChild(el('span', '', 'Faders hold'));
      var seg = el('span', 'seg');
      [['Parameters', false], ['Quick Controls', true]].forEach(function (o) {
        var b = el('button', cur.map.faders_qc === o[1] ? 'on' : '', o[0]);
        b.title = o[1] ? 'The track\u2019s Quick Controls 1\u20138 on the faders and V-Pots, on every page. The parameters you set are kept for Parameters.'
                       : 'The parameters you put on them, by Direct Access (the motors follow).';
        b.onclick = function () { if (cur.map.faders_qc !== o[1]) { cur.map.faders_qc = o[1]; inst.save(); inst.draw(); inst.picker(); } };
        seg.appendChild(b);
      });
      opts.appendChild(seg);
      if (window.Faces && Faces.followToggle) opts.appendChild(Faces.followToggle());
      bar.appendChild(opts);
      m.appendChild(bar);
      var strips = [];
      for (var i = 0; i < 8; i++) strips.push({ key: inst.ctl('keys', i), vpot: inst.ctl('vpots', i), fader: inst.ctl('faders', i),
                                                 band: inst.pg().name });
      var wrap = el('div', 'facewrap');
      m.appendChild(wrap);
      Faces.uf8(wrap, { layer: 2, layerFunc: 'instruments', page: inst.page, pageNames: cur.map.pages.map(function (p) { return p.name; }),
                        onPage: function (n) { inst.goPage(n); }, strips: strips });
      var lg = el('div', 'legend');
      lg.innerHTML = 'Drawn as the UF8 shows it on LAYER 2: the <b>soft key</b>\u2019s label in the top zone of the screen, ' +
        'the <b>fader</b>\u2019s as the strip name with the value the scan saw under it, the <b>V-Pot</b>\u2019s on the bottom line. ' +
        '<b>Click</b> a key, V-Pot or fader (or its part of the screen), then a parameter on the right, or <b>drag</b> one onto it. ' +
        '<b>Drag</b> a control onto another to swap them. <b>SOFT 1\u20135</b> (right) or keys <b>1\u20135</b> pick the page, ' +
        '<b>Delete</b> clears the selected control.';
      m.appendChild(lg);
    },
    goPage: function (i) { if (inst.page !== i) { inst.page = i; inst.draw(); inst.picker(); } },
    // one control as the face draws it
    ctl: function (kind, i) {
      var allQc = !!cur.map.faders_qc, qc = allQc && kind !== 'keys', sel = inst.sel;
      var e = allQc ? null : inst.pg()[kind][i];      // Quick Controls: the page's parameters wait (kept for Parameters)
      var p = e && cur.byTag[e.tag];
      var val = p ? (p[2] + (p[3] ? ' ' + p[3] : '')).trim() : '';
      var num = p ? parseFloat(String(p[2]).replace(',', '.')) : NaN;
      return {
        label: qc ? 'QC ' + (i + 1) : e ? e.label : '', value: qc ? '' : val,
        pos: !isNaN(num) && num >= 0 && num <= 1 ? num : !isNaN(num) && num >= 0 && num <= 100 && /%/.test(p[3] || p[2]) ? num / 100 : undefined,
        title: qc ? 'Quick Control ' + (i + 1) + ' of the track' : KIND_NAME[kind] + ' ' + (i + 1) + ': ' + (e ? e.title + (val ? ' (' + val + ')' : '') : 'nothing \u2014 click to assign'),
        empty: !e && !qc, fixed: allQc, sel: !!(sel && sel.kind === kind && sel.idx === i),
        on: kind === 'keys' && !!p && /^(on|enabled?|yes|true|active)$/i.test(p[2]),
        wire: function (c) {
          c.onclick = function () { inst.select(kind, i); };
          if (e) {
            c.draggable = true;
            c.ondragstart = function (ev) { ev.dataTransfer.setData('text/plain', JSON.stringify({ cell: [kind, i] })); };
          }
          dropTarget(c, function (tag) { inst.assign(kind, i, tag); }, function (cell) { inst.swap(cell[0], cell[1], kind, i); });
        }
      };
    }
  };

  // ------------------------------------------------------------ Plugins (UC1 + UF1 EQ graph)
  var CS_GROUPS = [['Filters', [[0, 'LPF'], [1, 'HPF']]], ['Input', [[12, 'In Gain']]],
                   ['HF', [[2, 'HF Gain'], [3, 'HF Freq']]], ['HMF', [[4, 'HMF Gain'], [5, 'HMF Freq'], [6, 'HMF Q']]],
                   ['LMF', [[7, 'LMF Gain'], [8, 'LMF Freq'], [9, 'LMF Q']]], ['LF', [[11, 'LF Gain'], [10, 'LF Freq']]],
                   ['Compressor', [[28, 'Thresh'], [29, 'Ratio'], [27, 'Release']]],
                   ['Gate / expander', [[25, 'Gate Thr'], [26, 'Range'], [24, 'Hold'], [23, 'Gate Rel']]], ['Output', [[22, 'Out Gain']]]];
  var BC_GROUPS = [['Bus compressor', [[18, 'Thresh'], [19, 'Makeup'], [16, 'Attack'], [17, 'Release'], [14, 'Ratio'], [15, 'SC HPF'], [20, 'Mix']]]];
  var KEY_GROUP = ['Keys', [[8, 'HF Bell'], [9, 'EQ Type'], [10, 'EQ In'], [11, 'LF Bell'], [22, 'Dyn In'], [20, 'Fast Atk'],
                            [21, 'Peak'], [23, 'Expander'], [24, 'Gate Fast'], [26, 'S/C Listen']]];
  // the UF8's pages of UC1 controls (as cubase/src/UF8/145_channel_strip_view.js CS_PAGES):
  // the selected plug-in on the V-Pots, and the channel strip across the strips
  var UF8_PAGES = [['Filters & HF', 'cs', [1, 0, 2, 3]], ['Mids', 'cs', [4, 5, 6, 7, 8, 9]],
                   ['LF & levels', 'cs', [11, 10, 12, 22]], ['Dynamics', 'cs', [28, 29, 27, 25, 26, 23, 24]],
                   ['Bus comp', 'bc', [18, 14, 16, 17]], ['Bus comp 2', 'bc', [19, 20, 15]]];
  var SHAPES = [['bell', 'Bell'], ['lshelf', 'Low shelf'], ['hshelf', 'High shelf'], ['hp', 'High-pass'], ['lp', 'Low-pass']];
  var SHAPE_KIND = { bell: 0, lshelf: 1, hshelf: 2, hp: 3, lp: 4 };
  var EQ_FIELDS = [['freq', 'Frequency'], ['gain', 'Gain'], ['q', 'Q / width'], ['type', 'Shape switch'], ['on', 'Band on']];
  var plug = {
    sel: null,
    user: function () {
      var u = cur.user || (cur.user = {});
      if (!u.uc1) u.uc1 = {};
      if (!u.eq) u.eq = {};
      return u;
    },
    autoKind: function () { return ((cur.auto || {}).uc1 || {}).kind || 'other'; },
    kind: function () { var k = plug.user().uc1.kind; return k ? k[1] : ''; },
    effKind: function () { return plug.kind() || plug.autoKind(); },
    eqUse: function () { var u = plug.user().eq.use; return u ? u[1] : ''; },
    usedWhere: function (tag) {
      var out = [], u = plug.user();
      for (var k in u.uc1) if (k !== 'kind' && u.uc1[k][0] === tag) out.push('UC1 ' + (k.charAt(0) === 'b' ? 'key ' + k.slice(1) : 'knob ' + k));
      for (var f in u.eq) if (f !== 'use' && !/shape$/.test(f) && u.eq[f][0] === tag) out.push('EQ ' + f);
      return out;
    },
    // what a UC1 control has: yours, else the automatic one
    uc1Entry: function (ctl) {
      var u = plug.user().uc1[ctl];
      if (u) return { tag: u[0], title: u[1], custom: true };
      var a = (cur.auto || {}).uc1 || {}, isKey = ctl.charAt(0) === 'b', id = isKey ? ctl.slice(1) : ctl;
      var e = (isKey ? a.keys : a.knobs || {})[id];
      if (!e || plug.kind() === 'none') return null;
      return { tag: e.tag, title: e.title, custom: false };
    },
    save: function () {
      var cid = cur.cid, u = plug.user();
      later(function () {
        api('/api/plugin', { cid: cid, uc1: u.uc1, eq: u.eq }).then(function (r) {
          if (cur && cur.cid === cid) cur.user = r.user;
          lib.items.forEach(function (it) {
            if (it.cid !== cid) return;
            it.edited = !!((r.user.uc1 && Object.keys(r.user.uc1).length) || (r.user.eq && Object.keys(r.user.eq).length));
            var k = (r.user.uc1 && r.user.uc1.kind) ? r.user.uc1.kind[1] : plug.autoKind();
            it.uc1 = k === 'cs' || k === 'bc' ? k : '';
          });
          saved(); drawList();
          var rb = $('resetBtn'); if (rb) rb.disabled = !plug.edited();
        }).catch(function (x) { state('Not saved: ' + x.message, true); });
      });
    },
    edited: function () { var u = plug.user(); return Object.keys(u.uc1).length > 0 || Object.keys(u.eq).length > 0; },
    setUc1: function (ctl, tag) {
      var u = plug.user().uc1;
      if (tag === null) delete u[ctl];
      else u[ctl] = [tag, cur.byTag[tag] ? cur.byTag[tag][1] : ''];
      plug.save(); plug.draw(); plug.picker();
    },
    setEq: function (key, tag) {
      var u = plug.user().eq;
      if (tag === null) delete u[key];
      else { u[key] = [tag, cur.byTag[tag] ? cur.byTag[tag][1] : '']; if (!u.use) u.use = [0, 'custom']; }
      plug.save(); plug.draw(); plug.picker();
    },
    picker: function () {
      var s = plug.sel;
      if (!s) { pick = null; drawPicker(); return; }
      if (s.uc1) {
        var e = plug.uc1Entry(s.uc1), isKey = s.uc1.charAt(0) === 'b';
        pick = { title: 'UC1 ' + s.label, sub: isKey ? 'key' : 'knob', entry: e ? { tag: e.tag, title: e.title } : null,
                 auto: e && !e.custom, labelMax: 0, switches: isKey, clearText: 'Back to automatic',
                 set: function (tag) { plug.setUc1(s.uc1, tag); } };
      } else {
        var v = plug.user().eq[s.eq];
        pick = { title: 'EQ band ' + s.eq.split('.')[0], sub: s.label, entry: v ? { tag: v[0], title: v[1] } : null, labelMax: 0,
                 switches: /\.(on|type)$/.test(s.eq), set: function (tag) { plug.setEq(s.eq, tag); } };
      }
      drawPicker();
    },
    select: function (sel) { if (!plug.sel || (plug.sel.uc1 ? 1 : 0) !== (sel.uc1 ? 1 : 0)) pFilter = ''; plug.sel = sel; plug.draw(); plug.picker(); },
    draw: function () {
      var m = $('main');
      m.innerHTML = '';
      var reset = el('button', '', 'Reset to automatic');
      reset.id = 'resetBtn'; reset.disabled = !plug.edited();
      reset.title = 'Forget your UC1 and EQ settings for this plug-in (keys taught on the UF8 V-Pots stay)';
      reset.onclick = function () {
        if (!confirm('Back to automatic for ' + (cur.friendly || cur.name) + '? Your UC1 and EQ settings for it are lost.')) return;
        cur.user = { uc1: {}, eq: {} }; plug.sel = null; plug.save(); plug.draw(); plug.picker();
      };
      headBlock(m, [moveBtn('instrument'), reset]);
      var pg = el('div', 'plugrid');
      pg.appendChild(plug.uc1Card());
      pg.appendChild(plug.eqCard());
      m.appendChild(pg);
      m.appendChild(plug.uf8Card());
    },
    // what the UF8's V-Pots show for it: its UC1 controls in pages (open its window, or SHIFT +
    // PLUGIN; the keys above the strips pick the page), and the channel-strip bank uses the same
    uf8Card: function () {
      var card = el('div', 'card'), eff = plug.effKind();
      card.appendChild(el('h3', '', 'UF8'));
      var names = {};
      CS_GROUPS.concat(BC_GROUPS).forEach(function (g) { g[1].forEach(function (c) { names[String(c[0])] = c[1]; }); });
      if (eff !== 'cs' && eff !== 'bc') {
        card.appendChild(el('div', 'sub', 'Not on the UC1, so not in pages on the UF8: its window puts its first eight controls on the V-Pots (reverbs and delays by role).'));
        return card;
      }
      card.appendChild(el('div', 'sub', 'Its UC1 controls on the V-Pots, page by page: open its window from the UF8 (or SHIFT + PLUGIN) and pick a page with the keys above the strips. ' +
        'With the channel-strip soft-key bank, the same pages put one control of every track\u2019s ' + (eff === 'bc' ? 'compressor' : 'channel strip') + ' across the strips. Click a control to change what it works.'));
      var any = false;
      UF8_PAGES.forEach(function (p) {
        if (p[1] !== eff) return;
        var row = el('div', 'uf8page'), has = false;
        row.appendChild(el('div', 'uf8pname', p[0]));
        for (var i = 0; i < 8; i++) (function (i) {
          var ctl = p[2][i] === undefined ? null : String(p[2][i]), e = ctl ? plug.uc1Entry(ctl) : null;
          var c = el('button', 'uf8pot' + (!ctl ? ' none' : !e ? ' empty' : e.custom ? ' custom' : '') + (plug.sel && plug.sel.uc1 === ctl ? ' sel' : ''));
          c.type = 'button';
          c.appendChild(el('span', 'k', ctl ? names[ctl] : ''));
          c.appendChild(el('span', 'v', e ? short(e.title, 14) : ctl ? '\u2014' : ''));
          if (e) has = true;
          if (ctl) c.onclick = function () { plug.select({ uc1: ctl, label: names[ctl] }); };
          else c.disabled = true;
          row.appendChild(c);
        })(i);
        if (!has) row.classList.add('skipped');
        if (has) any = true;
        card.appendChild(row);
      });
      if (!any) card.appendChild(el('div', 'legend', 'None of its controls is on these pages yet.'));
      card.appendChild(el('div', 'legend', 'Pages with nothing on them are skipped on the UF8.'));
      return card;
    },
    uc1Card: function () {
      var card = el('div', 'card'), ak = plug.autoKind(), k = plug.kind(), eff = plug.effKind();
      card.appendChild(el('h3', '', 'UC1'));
      var names = { cs: 'Channel strip section', bc: 'Bus compressor section', none: 'Not on the UC1', other: 'Not on the UC1' };
      card.appendChild(el('div', 'sub', 'Automatically: ' + (names[ak] || ak) + ((cur.auto || {}).uc1 && cur.auto.uc1.exact ? ' (exact SSL map)' : '') +
        '. Under each knob and key: what it controls (orange = yours, yellow = worked out by the UC1). Click one, then a parameter on the right, or drag a parameter onto it.'));
      var opts = el('div', 'opts'), seg = el('span', 'seg');
      opts.appendChild(el('span', '', 'Section'));
      [['', 'Automatic'], ['cs', 'Channel strip'], ['bc', 'Bus compressor'], ['none', 'Not on the UC1']].forEach(function (o) {
        var b = el('button', k === o[0] ? 'on' : '', o[1]);
        b.onclick = function () {
          var u = plug.user().uc1;
          if (o[0]) u.kind = [0, o[0]]; else delete u.kind;
          plug.save(); plug.draw(); plug.picker();
        };
        seg.appendChild(b);
      });
      opts.appendChild(seg);
      card.appendChild(opts);
      var ctlNames = {};
      CS_GROUPS.concat(BC_GROUPS).forEach(function (g) { g[1].forEach(function (c) { ctlNames[String(c[0])] = c[1].indexOf(g[0]) === 0 ? c[1] : g[0] + ' ' + c[1]; }); });
      KEY_GROUP[1].forEach(function (c) { ctlNames['b' + c[0]] = c[1] + ' key'; });
      var BC = { '14': 1, '15': 1, '16': 1, '17': 1, '18': 1, '19': 1, '20': 1 };
      var controls = {};
      Object.keys(ctlNames).forEach(function (ctl) {
        var e = plug.uc1Entry(ctl), inBc = !!BC[ctl];
        controls[ctl] = {
          label: e ? short(e.title, 10) : '', empty: !e, custom: !!(e && e.custom),
          sel: !!(plug.sel && plug.sel.uc1 === ctl), dim: eff === 'bc' ? !inBc : eff === 'cs' ? inBc : true,
          title: ctlNames[ctl] + ': ' + (e ? e.title + (e.custom ? '' : ' (automatic)') : 'nothing'),
          wire: function (c) {
            c.onclick = function () { plug.select({ uc1: ctl, label: ctlNames[ctl] }); };
            dropTarget(c, function (tag) { plug.sel = { uc1: ctl, label: ctlNames[ctl] }; plug.setUc1(ctl, tag); });
          }
        };
      });
      var wrap = el('div', 'facewrap uc1');
      card.appendChild(wrap);
      Faces.uc1(wrap, { controls: controls, active: eff === 'cs' || eff === 'bc' ? eff : '' });
      return card;
    },
    // the bands as the UF1 would draw them, from the values the scan saw
    num: function (s) { var m = /([-+]?\d*\.?\d+)\s*(k(?!n))?/i.exec(String(s || '').replace(',', '.')); return m ? parseFloat(m[1]) * (m[2] ? 1000 : 1) : NaN; },
    disp: function (tag) { var p = cur.byTag[tag]; return p ? (p[2] + (p[3] ? ' ' + p[3] : '')).trim() : ''; },
    customBands: function () {
      var u = plug.user().eq, out = [];
      for (var n = 1; n <= 8; n++) {
        var f = u[n + '.freq']; if (!f) continue;
        var on = u[n + '.on'];
        if (on && /^(off|out|inactive|disabled|bypass(ed)?|-)$/i.test(plug.disp(on[0]))) continue;
        var shape = u[n + '.shape'] ? u[n + '.shape'][1] : 'bell', kind = SHAPE_KIND[shape] || 0;
        var g = u[n + '.gain'] ? plug.num(plug.disp(u[n + '.gain'][0])) : 0, q = u[n + '.q'] ? plug.num(plug.disp(u[n + '.q'][0])) : 0;
        var fr = plug.num(plug.disp(f[0]));
        if (!(fr > 0)) continue;
        out.push({ kind: kind, freq: fr, gain: isNaN(g) ? 0 : g, q: q > 0 ? q : (kind === 0 ? 1 : 0.7), order: 2 });
      }
      return out;
    },
    eqCard: function () {
      var card = el('div', 'card'), use = plug.eqUse(), auto = (cur.auto || {}).eq;
      card.appendChild(el('h3', '', 'UF1 EQ graph'));
      card.appendChild(el('div', 'sub', auto ? 'Automatically drawn as an EQ (' + auto.bands.length + ' bands active in the scan).'
                                             : 'Automatically: not drawn (not recognised as an EQ the graph can show).'));
      var opts = el('div', 'opts'), seg = el('span', 'seg');
      opts.appendChild(el('span', '', 'Graph'));
      [['', 'Automatic'], ['custom', 'Your bands'], ['none', 'Don\u2019t draw']].forEach(function (o) {
        var b = el('button', use === o[0] ? 'on' : '', o[1]);
        b.onclick = function () { var u = plug.user().eq; if (o[0]) u.use = [0, o[0]]; else delete u.use; plug.save(); plug.draw(); };
        seg.appendChild(b);
      });
      opts.appendChild(seg);
      card.appendChild(opts);
      var bands = use === 'custom' ? plug.customBands() : use === 'none' ? [] : (auto ? auto.bands : []);
      var on = use !== 'none' && (use === 'custom' || !!auto);
      var wrap = el('div', 'facewrap uf1');
      card.appendChild(wrap);
      Faces.uf1Screen(wrap, { soft: ['EQ', '', '', ''], title: (cur.friendly || cur.name).slice(0, 18),
                              pots: bands.slice(0, 4).map(function (b, i) { return 'BAND ' + (i + 1); }),
                              graph: function (g, x, y, w, h) { plug.curve(g, bands, on, x, y, w, h); } });
      card.appendChild(el('div', 'legend', 'The UF1\u2019s screen with the values the scan saw (the UF1 follows the plug-in live). ' +
        (use === 'custom' ? 'Your bands: pick each band\u2019s frequency, gain and Q (and optionally a shape switch and an on switch).' : '')));
      if (use === 'custom') {
        var g = el('div', 'eqgrid');
        g.appendChild(el('div', 'h', 'Band')); g.appendChild(el('div', 'h', 'Shape'));
        EQ_FIELDS.forEach(function (f) { g.appendChild(el('div', 'h', f[1])); });
        for (var n = 1; n <= 8; n++) (function (n) {
          var u = plug.user().eq;
          g.appendChild(el('div', 'bn', String(n)));
          var s = el('select');
          SHAPES.forEach(function (o) { var op = el('option', '', o[1]); op.value = o[0]; s.appendChild(op); });
          s.value = u[n + '.shape'] ? u[n + '.shape'][1] : 'bell';
          s.onchange = function () { u[n + '.shape'] = [0, s.value]; plug.save(); plug.draw(); };
          g.appendChild(s);
          EQ_FIELDS.forEach(function (f) {
            var key = n + '.' + f[0], v = u[key], sel = plug.sel && plug.sel.eq === key;
            var c = el('div', 'cell' + (v ? ' custom' : ' empty') + (sel ? ' sel' : ''));
            c.appendChild(el('div', 'lab', v ? v[1] : '\u2014'));
            if (v) c.appendChild(el('div', 'par', plug.disp(v[0])));
            c.onclick = function () { plug.select({ eq: key, label: f[1] }); };
            dropTarget(c, function (tag) { plug.sel = { eq: key, label: f[1] }; plug.setEq(key, tag); });
            g.appendChild(c);
          });
        })(n);
        card.appendChild(g);
      }
      return card;
    },
    curve: function (g, bands, on, x, y, w, h) {
      var NS = 'http://www.w3.org/2000/svg';
      api('/api/eqcurve', { bands: bands }).then(function (r) {
        var hs = r.heights || [], pts = [];
        for (var i = 0; i < hs.length; i++) pts.push((x + w * i / (hs.length - 1)).toFixed(2) + ',' + (y + h * (1 - hs[i] / 200)).toFixed(2));
        g.innerHTML = '';
        if (on) {
          var area = document.createElementNS(NS, 'polygon');
          area.setAttribute('points', x + ',' + (y + h / 2) + ' ' + pts.join(' ') + ' ' + (x + w) + ',' + (y + h / 2));
          area.setAttribute('fill', Look.GRAPH); area.setAttribute('opacity', '0.35');
          g.appendChild(area);
          var pl = document.createElementNS(NS, 'polyline');
          pl.setAttribute('points', pts.join(' ')); pl.setAttribute('fill', 'none');
          pl.setAttribute('stroke', Look.GRAPH); pl.setAttribute('stroke-width', '1');
          g.appendChild(pl);
        } else {
          var t = document.createElementNS(NS, 'text');
          t.setAttribute('x', x + w / 2); t.setAttribute('y', y + h / 2 + 2.5); t.setAttribute('text-anchor', 'middle');
          t.setAttribute('font-size', '7'); t.setAttribute('fill', '#55585e'); t.textContent = 'not drawn';
          g.appendChild(t);
        }
      }).catch(function () { });
    }
  };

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

  // ------------------------------------------------------------ keys
  document.addEventListener('keydown', function (ev) {
    var t = ev.target.tagName;
    if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA' || !cur || sec !== 'instruments') return;
    var s = inst.sel;
    if (ev.key >= '1' && ev.key <= '5') { inst.page = +ev.key - 1; inst.draw(); inst.picker(); ev.preventDefault(); }
    else if ((ev.key === 'Delete' || ev.key === 'Backspace') && s && inst.pg()[s.kind][s.idx]) { inst.assign(s.kind, s.idx, null); ev.preventDefault(); }
    else if (s && (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft')) {
      s.idx = (s.idx + (ev.key === 'ArrowRight' ? 1 : 7)) % 8; inst.draw(); inst.picker(); ev.preventDefault();
    } else if (s && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) {
      s.kind = KINDS[(KINDS.indexOf(s.kind) + (ev.key === 'ArrowDown' ? 1 : 2)) % 3]; inst.draw(); inst.picker(); ev.preventDefault();
    }
  });

  route();
})();
