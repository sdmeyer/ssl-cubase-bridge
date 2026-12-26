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
    if (s !== 'keys') document.body.classList.remove('uf1face');
    if (s !== sec) {
      sec = s; cur = null; pick = null; lib = null; filterText = ''; $('search').value = '';
      $('main').innerHTML = ''; drawPicker();
      $('crumb').textContent = {
        instruments: 'UF8 LAYER 2: five pages (SOFT 1\u20135), each with 8 faders, 8 V-Pots and the 8 soft keys above the screens',
        plugins: 'What each insert plug-in puts on the UC1, and how the UF1 draws it as an EQ',
        midicc: 'UF8 LAYER 3: the faders, V-Pots and soft keys as MIDI CC controllers',
        keys: 'The UF8\u2019s and UF1\u2019s keys: colours, commands, the UF8\u2019s soft-key banks and the UF1\u2019s USER 1\u20133 modes (V-Pots and keys)',
        softkeys: 'The UF8\u2019s top soft keys in five banks (SOFT 1\u20135), and the UF1\u2019s USER keys' }[s];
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
  // the bridge light in the bar, as on the Controllers page
  function runPoll() {
    fetch('/api/status').then(function (r) { return r.json(); }).then(function (st) {
      $('dot').className = st.running ? 'on' : 'off';
      $('runText').textContent = st.running ? 'Bridge running' : 'Bridge stopped';
    }).catch(function () { $('dot').className = ''; $('runText').textContent = 'App not reachable'; });
  }
  runPoll(); setInterval(runPoll, 3000);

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
  function headBlock(m, extraMeta, actions) {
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
    var meta = [cur.friendly ? cur.name : '', cur.vendor, cur.params.length + ' controls', 'scanned ' + (cur.taken || '?'), cur.cid]
      .filter(Boolean).join(' \u00b7 ');
    h.appendChild(el('div', 'meta', meta + (extraMeta || '')));
    head.appendChild(h);
    var acts = el('div', 'actions');
    (actions || []).forEach(function (b) { acts.appendChild(b); });
    head.appendChild(acts);
    m.appendChild(head);
  }

