// The Cubase command browser (Keys and Soft keys tabs): every command Cubase has, read by the
// bridge from Cubase's Key Commands file (/api/commands), with the keys you gave them and your
// macros. Search by words in any order (name, category or key: "marker next", "mixer",
// "cmd+z"), or browse by category; Suggested and Recently used come first. Arrow keys move,
// Enter picks, Esc closes.
//   CmdPicker.open({ title, current: [category, name] | null, api, onPick([category, name]) })
//   CmdPicker.button(current, { placeholder, title, api, onPick }) -> the field that opens it
(function () {
  'use strict';
  var data = null, loading = null;
  var NOISY = { 'Preferences': 1, 'Process Logical Preset': 1, 'Process Project Logical Editor': 1 };
  var MAX = 300;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function load(api) {
    if (data) return Promise.resolve(data);
    if (!loading) loading = api('/api/commands').then(function (d) {
      d.all = [];
      d.categories.forEach(function (c) {
        c.commands.forEach(function (x) {
          var ks = x[1] || [];
          d.all.push({ cat: c.name, name: x[0], keys: ks, nm: x[0].toLowerCase(),
                       hay: (x[0] + ' ' + c.name + ' ' + ks.join(' ') + ' ' + ks.map(shortKey).join(' ') + ' ' + ks.map(keyText).join(' ')).toLowerCase() });
        });
      });
      data = d;
      return d;
    }).catch(function (e) { loading = null; throw e; });
    return loading;
  }
  function recent() { try { return JSON.parse(localStorage.getItem('cmdRecent') || '[]'); } catch (e) { return []; } }
  function remember(c) {
    try {
      var r = recent().filter(function (x) { return !(x[0] === c[0] && x[1] === c[1]); });
      r.unshift(c); localStorage.setItem('cmdRecent', JSON.stringify(r.slice(0, 12)));
    } catch (e) { }
  }
  // "Command+Option+Z" as typed in a search: cmd+alt+z
  function shortKey(k) { return String(k).replace(/Command/g, 'cmd').replace(/Option/g, 'alt').replace(/Control/g, 'ctrl'); }
  // Cubase's key names, as a Mac shows them
  function keyText(k) {
    return String(k).replace(/Command\+/g, '\u2318').replace(/Control\+/g, '\u2303').replace(/Option\+/g, '\u2325')
      .replace(/Alt\+/g, '\u2325').replace(/Shift\+/g, '\u21e7').replace(/Ctrl\+/g, '\u2303');
  }
  function find(c) {
    for (var i = 0; i < data.all.length; i++) if (data.all[i].cat === c[0] && data.all[i].name === c[1]) return data.all[i];
    return { cat: c[0], name: c[1], keys: [], missing: !!data.source };
  }
  function score(e, toks, q) {
    var s = 0;
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i], at = e.hay.indexOf(t);
      if (at < 0) return null;
      var inName = e.nm.indexOf(t);
      if (inName === 0) s += 40; else if (inName > 0 && /[\s\/\-(]/.test(e.nm.charAt(inName - 1))) s += 25; else if (inName > 0) s += 10;
    }
    if (e.nm === q) s += 200; else if (e.nm.indexOf(q) === 0) s += 80;
    if (NOISY[e.cat]) s -= 30;
    return s - e.nm.length / 100;
  }
  function mark(text, toks) {
    var frag = document.createDocumentFragment(), lower = text.toLowerCase(), hits = [];
    toks.forEach(function (t) { var i = lower.indexOf(t); if (i >= 0) hits.push([i, i + t.length]); });
    hits.sort(function (a, b) { return a[0] - b[0]; });
    var pos = 0;
    hits.forEach(function (h) {
      if (h[0] < pos) return;
      frag.appendChild(document.createTextNode(text.slice(pos, h[0])));
      frag.appendChild(el('mark', '', text.slice(h[0], h[1])));
      pos = h[1];
    });
    frag.appendChild(document.createTextNode(text.slice(pos)));
    return frag;
  }

  function open(o) {
    var prevFocus = document.activeElement;
    var ov = el('div', 'cmdov'), dlg = el('div', 'cmddlg');
    dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-label', o.title || 'Choose a Cubase command');
    ov.appendChild(dlg);
    var head = el('div', 'cmdhead');
    head.appendChild(el('h2', '', o.title || 'Choose a Cubase command'));
    var x = el('button', 'cmdx', '\u2715'); x.type = 'button'; x.title = 'Close (Esc)'; x.setAttribute('aria-label', 'Close');
    head.appendChild(x);
    dlg.appendChild(head);
    var sbox = el('label', 'cmdsearch');
    sbox.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>';
    var q = el('input'); q.type = 'search'; q.autocomplete = 'off'; q.spellcheck = false; q.placeholder = 'Loading Cubase\u2019s commands\u2026';
    sbox.appendChild(q);
    dlg.appendChild(sbox);
    var body = el('div', 'cmdbody'), cats = el('nav', 'cmdcats'), right = el('div', 'cmdright');
    var list = el('div', 'cmdlist'); list.setAttribute('role', 'listbox');
    right.appendChild(list);
    body.appendChild(cats); body.appendChild(right);
    dlg.appendChild(body);
    var foot = el('div', 'cmdfoot');
    var detail = el('div', 'cmddetail');
    var manual = el('button', 'cmdlink', 'Enter by name\u2026'); manual.type = 'button';
    var cancel = el('button', '', 'Cancel'); cancel.type = 'button';
    var use = el('button', 'primary', 'Use this command'); use.type = 'button'; use.disabled = true;
    foot.appendChild(detail); foot.appendChild(manual); foot.appendChild(cancel); foot.appendChild(use);
    dlg.appendChild(foot);
    document.body.appendChild(ov);
    q.focus();

    var state = { cat: 'suggested', rows: [], active: 0, chosen: o.current && o.current[0] ? o.current : null, toks: [] };

    function close(c) {
      document.removeEventListener('keydown', onKey, true);
      ov.remove();
      if (prevFocus && prevFocus.focus) try { prevFocus.focus(); } catch (e) { }
      if (c) { remember(c); o.onPick(c); }
    }
    function pick(e) { if (e) close([e.cat, e.name]); }

    function drawCats() {
      cats.innerHTML = '';
      var groups = [['suggested', 'Suggested', data.common.length], ['recent', 'Recently used', recent().length]];
      if (o.current && o.current[0]) groups.unshift(['current', 'Current', 1]);
      groups.push(['all', 'All commands', data.all.length]);
      groups.forEach(function (g) { cats.appendChild(catBtn(g[0], g[1], g[2])); });
      cats.appendChild(el('div', 'cmdcath', 'Categories'));
      data.categories.slice().sort(function (a, b) { return a.name < b.name ? -1 : 1; }).forEach(function (c) {
        cats.appendChild(catBtn('c:' + c.name, c.name, c.commands.length));
      });
    }
    function catBtn(id, label, n) {
      var b = el('button', 'cmdcat' + (state.cat === id ? ' on' : ''));
      b.type = 'button';
      b.appendChild(el('span', 't', label));
      b.appendChild(el('span', 'n', String(n)));
      b.onclick = function () { state.cat = id; state.active = 0; drawCats(); drawList(); q.focus(); };
      return b;
    }
    function pool() {
      var c = state.cat;
      if (c === 'current') return [find(o.current)];
      if (c === 'suggested') return data.common.map(find);
      if (c === 'recent') return recent().map(find);
      if (c.indexOf('c:') === 0) { var n = c.slice(2); return data.all.filter(function (e) { return e.cat === n; }); }
      return data.all;
    }
    function drawList() {
      var text = q.value.trim().toLowerCase(), toks = text.split(/\s+/).filter(Boolean);
      state.toks = toks;
      var src = pool(), rows;
      if (toks.length) {
        rows = [];
        src.forEach(function (e) {
          if (!e.hay) { e.hay = (e.name + ' ' + e.cat).toLowerCase(); e.nm = e.name.toLowerCase(); }
          var s = score(e, toks, text);
          if (s !== null) rows.push([s, e]);
        });
        rows = rows.sort(function (a, b) { return b[0] - a[0] || (a[1].nm < b[1].nm ? -1 : 1); }).map(function (r) { return r[1]; });
      } else rows = src;
      state.rows = rows;
      if (state.active >= rows.length) state.active = 0;
      list.innerHTML = '';
      if (!rows.length) {
        var none = el('div', 'cmdnone', toks.length ? 'No command matches \u201c' + q.value.trim() + '\u201d' + (state.cat === 'all' ? '.' : ' here.') : 'Nothing here yet.');
        if (toks.length && state.cat !== 'all') {
          var all = el('button', '', 'Search all commands'); all.type = 'button';
          all.onclick = function () { state.cat = 'all'; drawCats(); drawList(); q.focus(); };
          none.appendChild(el('br')); none.appendChild(all);
        }
        list.appendChild(none);
      }
      rows.slice(0, MAX).forEach(function (e, i) {
        var r = el('div', 'cmdrow' + (i === state.active ? ' active' : '') + (isChosen(e) ? ' chosen' : '') + (e.missing ? ' missing' : ''));
        r.setAttribute('role', 'option');
        var t = el('div', 'cmdt');
        var nm = el('span', 'cmdname'); nm.appendChild(mark(e.name, toks)); t.appendChild(nm);
        var ct = el('span', 'cmdcat2'); ct.appendChild(mark(e.cat, toks)); t.appendChild(ct);
        r.appendChild(t);
        var k = el('span', 'cmdkeys');
        (e.keys || []).slice(0, 2).forEach(function (kk) { k.appendChild(el('kbd', '', keyText(kk))); });
        r.appendChild(k);
        if (isChosen(e)) r.appendChild(el('span', 'cmdtick', '\u2713'));
        r.onmouseenter = function () { if (state.active !== i) { state.active = i; markActive(); } };
        r.onclick = function () { state.active = i; markActive(); };
        r.ondblclick = function () { pick(e); };
        list.appendChild(r);
      });
      if (rows.length > MAX) list.appendChild(el('div', 'cmdmore', 'Showing ' + MAX + ' of ' + rows.length + ' \u00b7 type more words to narrow it down'));
      markActive();
    }
    function isChosen(e) { return state.chosen && e.cat === state.chosen[0] && e.name === state.chosen[1]; }
    function markActive() {
      var rows = list.querySelectorAll('.cmdrow');
      for (var i = 0; i < rows.length; i++) rows[i].classList.toggle('active', i === state.active);
      var cur = rows[state.active];
      if (cur) cur.scrollIntoView({ block: 'nearest' });
      var e = state.rows[state.active];
      detail.innerHTML = '';
      use.disabled = !e;
      if (!e) return;
      detail.appendChild(el('b', '', e.cat + ' \u203a ' + e.name));
      if (e.keys && e.keys.length) detail.appendChild(el('span', '', ' \u00b7 ' + e.keys.map(keyText).join(', ')));
      var steps = e.cat === 'Macro' && data.macros[e.name];
      if (steps && steps.length) detail.appendChild(el('div', 'cmdsteps', 'Macro: ' + steps.join(' \u2192 ')));
      if (e.missing) detail.appendChild(el('div', 'cmdwarn', 'Not in this Cubase\u2019s list: it would do nothing.'));
    }
    function onKey(ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(null); return; }
      if (!data) return;
      var n = Math.min(state.rows.length, MAX);
      if (ev.key === 'ArrowDown') { ev.preventDefault(); state.active = Math.min(n - 1, state.active + 1); markActive(); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); state.active = Math.max(0, state.active - 1); markActive(); }
      else if (ev.key === 'PageDown') { ev.preventDefault(); state.active = Math.min(n - 1, state.active + 10); markActive(); }
      else if (ev.key === 'PageUp') { ev.preventDefault(); state.active = Math.max(0, state.active - 10); markActive(); }
      else if (ev.key === 'Enter' && document.activeElement === q) { ev.preventDefault(); pick(state.rows[state.active]); }
    }
    document.addEventListener('keydown', onKey, true);
    x.onclick = function () { close(null); };
    cancel.onclick = function () { close(null); };
    ov.onmousedown = function (ev) { if (ev.target === ov) close(null); };
    use.onclick = function () { pick(state.rows[state.active]); };
    q.oninput = function () {
      if (q.value.trim() && (state.cat === 'suggested' || state.cat === 'recent' || state.cat === 'current')) { state.cat = 'all'; drawCats(); }
      state.active = 0; drawList();
    };
    manual.onclick = function () {
      detail.innerHTML = '';
      var w = el('span', 'cmdmanual');
      var c = el('input'); c.placeholder = 'Category'; var n = el('input'); n.placeholder = 'Command';
      if (state.chosen) { c.value = state.chosen[0]; n.value = state.chosen[1]; }
      var ok = el('button', 'primary', 'Use'); ok.type = 'button';
      ok.onclick = function () { if (c.value.trim() && n.value.trim()) close([c.value.trim(), n.value.trim()]); };
      w.appendChild(c); w.appendChild(n); w.appendChild(ok);
      detail.appendChild(w); c.focus();
    };

    load(o.api).then(function () {
      q.placeholder = 'Search ' + data.count.toLocaleString() + ' commands: words in any order, or a key (\u2318Z, cmd+z)';
      if (o.current && o.current[0]) state.cat = 'current';
      dlg.appendChild(el('div', 'cmdsrc', data.source ? 'From ' + data.source + '\u2019s Key Commands, with your keys and macros' :
        'Cubase\u2019s Key Commands file wasn\u2019t found, so this is the bridge\u2019s short list. Any command can still be entered by name.'));
      drawCats(); drawList();
    }).catch(function () {
      q.placeholder = 'Couldn\u2019t load the commands';
      list.appendChild(el('div', 'cmdnone', 'The command list didn\u2019t load. Use \u201cEnter by name\u2026\u201d, or open this page from the SSL Bridge app.'));
    });
  }

  // a field showing the command, which opens the browser
  function button(current, o) {
    var w = el('div', 'cmdfield');
    var b = el('button', 'cmdbtn' + (current && current[0] ? '' : ' empty'));
    b.type = 'button';
    b.title = 'Choose from every Cubase command';
    var ico = el('span', 'ico'); ico.innerHTML = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>';
    b.appendChild(ico);
    var t = el('span', 'txt');
    if (current && current[0]) { t.appendChild(el('span', 'c', current[0] + ' \u203a ')); t.appendChild(el('span', 'n', current[1])); }
    else t.textContent = o.placeholder || 'Choose a command\u2026';
    b.appendChild(t);
    b.onclick = function () { open({ title: o.title, current: current, api: o.api, onPick: o.onPick }); };
    w.appendChild(b);
    if (current && current[0] && o.onClear) {
      var c = el('button', 'cmdclear', '\u2715'); c.type = 'button'; c.title = 'Clear'; c.setAttribute('aria-label', 'Clear');
      c.onclick = o.onClear;
      w.appendChild(c);
    }
    return w;
  }

  // something the app shows: list as services/surface_config.py view_list ([what, name, on a key's screen, group])
  function views(list, now, pick) {
    var s = el('select'), group = null;
    list.forEach(function (o) {
      if (!group || group.label !== o[3]) { group = el('optgroup'); group.label = o[3]; s.appendChild(group); }
      var op = el('option', '', o[1]); op.value = o[0]; if (o[0] === now) op.selected = true; group.appendChild(op);
    });
    s.onchange = function () { pick(s.value, list.filter(function (o) { return o[0] === s.value; })[0]); };
    return s;
  }
  window.CmdPicker = { views: views, IN_APP: 'SSL Bridge\u2019s app', open: open, button: button };
})();
