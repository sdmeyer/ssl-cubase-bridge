// Soft keys, in DAW Control > Key Mapping's right-hand panel (keys.js): the UF8's eight top soft keys in
// ten banks, or the UF1's USER 1-3 (eight V-Pots and four keys each) -> settings.json
// surfaces.uf8.banks, user_vpots and user_keys. On the DAW Control layer SOFT 1-5 (SHIFT: five more) pick a bank for the keys above the strips (the
// same SOFT key again, or V-POT: the keys' own job, the track's instrument). Each key has a
// label (the top of its strip's screen), a colour and what a press and SHIFT + press do: a
// Cubase command (written into the installed scripts: Cubase then reloads them) or a keyboard
// shortcut (sent by the bridge). A bank can instead be the channel strip across the strips.
(function () {
  'use strict';
  var data = null, host = null, opts = null, hooks = null, surface = 'uf8';
  var sel = { where: 'uf8', set: 0, bank: 0, key: null };     // where: 'uf8' | 'uf1'; set: USER 1-3 (0-2)

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function hex(c) { return '#' + c.map(function (x) { return ('0' + Math.max(0, Math.min(255, x | 0)).toString(16)).slice(-2); }).join(''); }
  var NAMED = { white: [255, 255, 255], red: [255, 0, 0], orange: [255, 128, 0], yellow: [255, 220, 0], green: [0, 200, 0],
    cyan: [0, 220, 255], blue: [0, 80, 255], purple: [128, 0, 255], magenta: [255, 0, 255], pink: [255, 100, 180] };
  function rgb(c) { return Array.isArray(c) ? c : NAMED[String(c || '').toLowerCase()] || null; }
  function softName(b) { return (b > 4 ? 'SHIFT + ' : '') + 'SOFT ' + (b % 5 + 1); }     // the key that picks bank b (0-9)
  function viewText(v) { var o = (data && data.views || []).filter(function (x) { return x[0] === v; })[0]; return o ? o[1] : v; }
  function cmdText(c) { return !c ? '' : c.cubase ? c.cubase[1] : c.view ? viewText(c.view) : c.keys ? c.keys : ''; }

  // ---------------------------------------------------------------- saving
  var timer = null;
  function save(what) {
    opts.state('Saving\u2026');
    clearTimeout(timer);
    timer = setTimeout(function () {
      var body = what === 'reset' ? { reset: true } : what === 'uf1' ? { users: data.users, vpots: data.vpots } : { banks: data.banks };
      opts.api('/api/softkeys', body).then(function (d) {
        data = d;
        opts.state(d.message || 'Saved \u00b7 the controllers show it within a couple of seconds');
        changed();
      }).catch(function (e) { opts.state('Not saved: ' + e.message, true); });
    }, 300);
  }

  // ---------------------------------------------------------------- the panel section
  // In Key Mapping's right-hand panel, under the editor: one bank at a time, a key a row.
  function keyRow(k, on, n, onClick) {
    var b = el('button', 'skrowkey' + (on ? ' sel' : '') + (k.press ? '' : ' none'));
    b.type = 'button';
    var c = rgb(k.colour) || [230, 230, 230];
    var lamp = el('span', 'sklamp'); lamp.style.background = k.press || k.label ? hex(c) : '#2a2b2f';
    b.appendChild(el('span', 'skn', n));
    b.appendChild(lamp);
    var t = el('span', 'skt');
    t.appendChild(el('b', '', k.label || '\u2014'));
    t.appendChild(el('span', '', (cmdText(k.press) || 'nothing') + (k.shift ? '  \u00b7  \u21e7 ' + cmdText(k.shift) : '')));
    b.appendChild(t);
    b.title = (k.label || 'Key ' + n) + (k.press ? ': ' + cmdText(k.press) : '');
    b.onclick = function () { onClick(); if (hooks && hooks.onSelect) hooks.onSelect(); };
    return b;
  }
  function pills(items, on, pick, cls) {
    var row = el('div', 'skpills' + (cls ? ' ' + cls : ''));
    items.forEach(function (t, i) {
      var b = el('button', i === on ? 'on' : '', t[0]);
      b.type = 'button'; b.title = t[1] || t[0];
      b.setAttribute('aria-pressed', String(i === on));
      b.onclick = function () { pick(i); };
      row.appendChild(b);
    });
    return row;
  }
  function uf8Section(c) {
    c.appendChild(el('h3', '', 'Soft-key banks'));
    c.appendChild(el('div', 'sub', 'The eight keys above the strips. On the DAW Control layer SOFT 1\u20135 pick a bank, with SHIFT five more; again, or V-POT, gives the keys back their own job.'));
    [0, 5].forEach(function (from) {
      c.appendChild(pills(data.banks.slice(from, from + 5).map(function (b, i) { return [(from ? '\u21e7 ' : 'SOFT ') + (i + 1), softName(from + i) + ': ' + b.name]; }), sel.bank - from,
        function (i) { sel = { where: 'uf8', set: 0, bank: from + i, key: null }; toUF8(from + i); changed(); }));
    });
    var b = data.banks[sel.bank];
    var nm = el('input', 'skname'); nm.value = b.name; nm.maxLength = 16; nm.title = 'The bank\u2019s name';
    nm.onchange = function () { b.name = nm.value.trim() || 'Bank ' + (sel.bank + 1); save('uf8'); };
    var kind = el('select', 'skkind');
    [['keys', 'Commands on the eight keys'], ['strip', 'Channel strip across the strips']].forEach(function (o) {
      var op = el('option', '', o[1]); op.value = o[0]; if (o[0] === b.kind) op.selected = true; kind.appendChild(op);
    });
    kind.onchange = function () { b.kind = kind.value; sel.key = null; save('uf8'); };
    c.appendChild(nm); c.appendChild(kind);
    if (b.kind === 'strip') {
      c.appendChild(el('div', 'khint', 'All eight V-Pots work one control of each track\u2019s channel strip or compressor (as the UC1 maps it); ' +
        'the keys above the strips pick the control, PAGE \u25c0 \u25b6 step the pages, SHIFT + a key turns that strip\u2019s plug-in on or off.'));
    } else {
      var list = el('div', 'sklist');
      for (var i = 0; i < 8; i++) (function (i) {
        if (!b.keys[i]) b.keys[i] = { label: '', colour: null, press: null, shift: null };
        list.appendChild(keyRow(b.keys[i], sel.where === 'uf8' && sel.key === i, String(i + 1),
          function () { sel = { where: 'uf8', set: 0, bank: sel.bank, key: i }; }));
      })(i);
      c.appendChild(list);
    }
    var acts = el('div', 'skacts'), empty = el('button', 'mini', 'Clear this bank');
    empty.type = 'button'; empty.disabled = b.kind === 'strip' || !b.keys.some(function (k) { return k.label || k.press || k.shift; });
    empty.onclick = function () { b.keys = [0, 1, 2, 3, 4, 5, 6, 7].map(function () { return { label: '', colour: null, press: null, shift: null }; }); sel.key = null; save('uf8'); };
    acts.appendChild(empty);
    var reset = el('button', 'mini' + (data.mine ? ' custom' : ''), 'Starting banks');
    reset.title = 'All ten banks as they were to start with'; reset.type = 'button'; reset.disabled = !data.mine;
    reset.onclick = function () { if (confirm('Put all ten banks back to the starting ones?')) { sel.key = null; save('reset'); } };
    acts.appendChild(reset); c.appendChild(acts);
  }
  var uset = 0, ubank = 0;                        // the USER mode shown (one set of keys each: bank 0)
  var BRIDGE = location.port === '8760' ? '' : 'http://127.0.0.1:8760', mapped = null;
  function loadMapped() {                         // what each USER V-Pot is mapped to in Cubase (the bridge)
    fetch(BRIDGE + '/state', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (st) {
      var u = st && st.uf1 && st.uf1.user;
      if (u && String(u) !== String(mapped)) { mapped = u; changed(); }
    }).catch(function () { });
  }
  var vsel = null;                                // the USER V-Pot picked from the controller
  function vpotRow(v, slot, n) {
    var row = el('div', 'skvpot' + (vsel === slot ? ' sel' : ''));
    row.appendChild(el('span', 'skn', String(n)));
    var inp = el('input'); inp.maxLength = 13; inp.value = v.label || '';
    var cub = mapped && mapped[slot];
    inp.placeholder = cub ? cub : 'not mapped in Cubase';
    inp.title = 'V-Pot ' + n + (cub ? ': ' + cub + ' in Cubase' : ': nothing mapped in Cubase yet') + '. Type a name to show instead (13 letters).';
    inp.onchange = function () { v.label = inp.value.trim(); save('uf1'); };
    inp.onfocus = function () { vsel = slot; row.classList.add('sel'); };
    if (vsel === slot) setTimeout(function () { if (document.activeElement !== inp) { inp.focus(); row.scrollIntoView({ block: 'nearest' }); } }, 0);
    row.appendChild(inp);
    row.appendChild(el('span', 'skst' + (cub ? ' on' : ''), cub ? 'mapped' : 'free'));
    return row;
  }
  function uf1Section(c) {
    if (mapped === null) { mapped = []; loadMapped(); }
    c.appendChild(el('h3', '', 'USER modes'));
    c.appendChild(el('div', 'sub', 'Hold MODE and press key 2, 3 or 4 for USER 1, 2 or 3. Each has eight V-Pots (5\u20138 flips to the second four) and four keys.'));
    c.appendChild(pills([['USER 1', 'MODE + key 2'], ['USER 2', 'MODE + key 3'], ['USER 3', 'MODE + key 4']], uset,
      function (u) { uset = u; if (sel.where === 'uf1') sel.key = null; loadMapped(); changed(); }));
    var vp = (data.vpots || [])[uset] || [];
    [0, 1].forEach(function (pg) {
      c.appendChild(el('h4', 'skh', pg ? 'V-Pots 5\u20138 \u00b7 press 5\u20138' : 'V-Pots 1\u20134'));
      var list = el('div', 'sklist');
      for (var i = pg * 4; i < pg * 4 + 4; i++) if (vp[i]) list.appendChild(vpotRow(vp[i], uset * 8 + i, i + 1));
      c.appendChild(list);
    });
    c.appendChild(el('div', 'khint', 'To map one: open Cubase\u2019s MIDI Remote Mapping Assistant, pick the UF1, put it in USER ' + (uset + 1) +
      ' and turn the V-Pot, then click a parameter. Its name and value show on the UF1\u2019s screen; a name you type here shows instead.'));
    c.appendChild(el('h4', 'skh', 'Keys'));
    var list = el('div', 'sklist');
    data.users[uset][0].forEach(function (k, i) {
      list.appendChild(keyRow(k, sel.where === 'uf1' && sel.set === uset && sel.key === i, String(i + 1),
        function () { sel = { where: 'uf1', set: uset, bank: 0, key: i }; }));
    });
    c.appendChild(list);
    c.appendChild(el('div', 'khint', 'Keys with nothing on them stay free for Cubase\u2019s Mapping Assistant.'));
  }
  function changed() { if (hooks && hooks.onChange) hooks.onChange(); }
  function section() {
    var c = el('div', 'psec');
    if (!data) { c.appendChild(el('div', 'khint', 'Loading\u2026')); return c; }
    (surface === 'uf8' ? uf8Section : uf1Section)(c);
    return c;
  }

  // ---------------------------------------------------------------- the key's editor
  function keyTitle(st) {
    var where = sel.where === 'uf8' ? softName(sel.bank) + ', strip ' + (sel.key + 1) : 'USER ' + (sel.set + 1) + ', key ' + (sel.key + 1);
    return where + (st === 'shift' ? ' \u00b7 SHIFT + press' : ' \u00b7 press');
  }
  // a key with no label yet takes the command's name, cut to fit
  function autoLabel(k, v) {
    if (k.label) return;
    var max = sel.where === 'uf8' ? data.label_max : 13;
    k.label = v[1].replace(/^(Show\/Hide|Open\/Close|Open|Toggle|Locate) /, '').slice(0, max).trim();
  }
  function commandEditor(k, st, where) {
    var cur = k[st], box = el('div', 'kcmd');
    var kind = !cur ? 'none' : cur.cubase ? 'cubase' : cur.view ? 'view' : 'keys';
    var s = el('select');
    [['none', st === 'shift' ? 'Same as the press' : 'Nothing'], ['cubase', 'A Cubase command']].concat(sel.where === 'uf8' && data.views ? [['view', 'Something in ' + CmdPicker.IN_APP]] : [], [['keys', 'A keyboard shortcut']]).forEach(function (o) {
      var op = el('option', '', o[1]); op.value = o[0]; if (o[0] === kind) op.selected = true; s.appendChild(op);
    });
    s.onchange = function () {
      if (s.value === 'none') { k[st] = null; save(where); return; }
      k[st] = s.value === 'cubase' ? { cubase: ['', ''] } : s.value === 'view' ? { view: data.views[0][0] } : { keys: '' };
      if (s.value === 'view') { autoLabel(k, ['', data.views[0][2]]); save(where); return; }
      changed();
      if (s.value === 'cubase') CmdPicker.open({ title: keyTitle(st), current: null, api: opts.api,
                                                  onPick: function (v) { k[st] = { cubase: v }; autoLabel(k, v); save(where); } });
    };
    box.appendChild(s);
    if (kind === 'cubase') {
      box.appendChild(CmdPicker.button(cur.cubase[0] ? cur.cubase : null, {
        title: keyTitle(st), api: opts.api,
        onPick: function (v) { k[st] = { cubase: v }; autoLabel(k, v); save(where); }
      }));
    } else if (kind === 'view') {
      box.appendChild(CmdPicker.views(data.views, cur.view, function (v, o) {
        var was = data.views.filter(function (x) { return x[0] === cur.view; })[0];
        if (was && k.label === was[2].slice(0, k.label.length)) k.label = '';       // (a label we gave it)
        k[st] = { view: v }; autoLabel(k, ['', o[2]]); save(where);
      }));
    } else if (kind === 'keys') {
      var t = el('input'); t.placeholder = 'e.g. cmd+shift+s, or cmd+k, wait 200, enter'; t.value = cur.keys || '';
      t.onchange = function () { if (t.value.trim()) { k[st] = { keys: t.value.trim() }; save(where); } };
      box.appendChild(t);
      box.appendChild(el('div', 'khint', 'Sent to the app in front by the bridge. Modifiers cmd shift alt ctrl; keys a\u2013z, 0\u20139, f1\u2013f20, enter, tab, space, esc, arrows.'));
    }
    return box;
  }
  function drawPicker(box) {
    var uf8 = sel.where === 'uf8';
    var k = sel.key === null ? null : uf8 ? data.banks[sel.bank].keys[sel.key] : data.users[sel.set][sel.bank][sel.key];
    if (!k) return;
    var ph = el('div', 'ph');
    ph.appendChild(el('h3', '', uf8 ? softName(sel.bank) + ' \u00b7 strip ' + (sel.key + 1) : 'USER ' + (sel.set + 1) + ' \u00b7 key ' + (sel.key + 1)));
    ph.appendChild(el('div', 'sub', uf8 ? data.banks[sel.bank].name : 'UF1'));
    box.appendChild(ph);
    var c = el('div', 'kpick'), where = sel.where;
    c.appendChild(el('h4', '', 'Label'));
    var lb = el('input', 'sklbl'); lb.value = k.label || ''; lb.maxLength = uf8 ? data.label_max : 13;
    lb.placeholder = uf8 ? 'up to ' + data.label_max + ' letters' : 'up to 13 letters';
    lb.onchange = function () { k.label = lb.value.trim(); save(where); };
    c.appendChild(lb);
    setTimeout(function () { lb.focus(); }, 0);
    c.appendChild(el('h4', '', 'Color'));
    var crow = el('div', 'krole');
    var sw = Look.swatch(hex(rgb(k.colour) || [255, 255, 255]), 'Choose a color', function (c) { k.colour = c; save(where); });
    if (k.colour) sw.classList.add('mine');
    crow.appendChild(sw);
    crow.appendChild(el('span', 'kt', k.colour ? 'yours' : 'white'));
    if (k.colour) { var back = el('button', '', 'White'); back.onclick = function () { k.colour = null; save(where); }; crow.appendChild(back); }
    c.appendChild(crow);
    c.appendChild(el('h4', '', 'Press'));
    c.appendChild(commandEditor(k, 'press', where));
    c.appendChild(el('h4', '', 'SHIFT + press'));
    c.appendChild(commandEditor(k, 'shift', where));
    c.appendChild(el('div', 'khint', 'SHIFT is the UF1\u2019s SHIFT key; without a UF1, hold FINE on the UF8.'));
    var clear = el('button', '', 'Clear this key');
    clear.onclick = function () { k.label = ''; k.colour = null; k.press = null; k.shift = null; save(where); };
    c.appendChild(clear);
    box.appendChild(c);
  }

  // for Key Mapping (keys.js): o { api, state }, h { onSelect, onChange }
  // a bank picked here goes onto the UF8 too, as SOFT 1-5 would (while it's on DAW Control)
  var uf8Bank = null;                             // the bank the UF8 has on (0: none), null: not known yet
  function toUF8(i) {
    uf8Bank = i + 1;
    fetch(BRIDGE + '/mixer/bank', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ bank: i + 1 }) }).catch(function () { });
  }
  window.SoftKeysPage = {
    softName: softName,
    reload: function () { data = null; },          // after Undo: read it again
    // the panel section for the UF8 or UF1 (Cubase's data loads the first time)
    section: function (surf, o, h) {
      surface = surf; opts = o; hooks = h;
      if (sel.where !== surf) sel = { where: surf, set: uset, bank: surf === 'uf8' ? sel.bank : ubank, key: null };
      if (!data) o.api('/api/softkeys').then(function (d) { data = d; changed(); }).catch(function () { });
      return section();
    },
    editor: function (box) { if (data) drawPicker(box); },
    selected: function () { return sel.key !== null && !!data; },
    // touch to select (keys.js): a soft key / USER key, or a USER V-Pot (focus its name)
    pickKey: function (where, set, key) {
      if (where === 'uf1') uset = set;
      sel = { where: where, set: where === 'uf1' ? set : 0, bank: where === 'uf1' ? 0 : sel.bank, key: key }; vsel = null;
    },
    pickVpot: function (set, i) { uset = set; sel.key = null; vsel = set * 8 + i; loadMapped(); },
    pickBank: function (b, fromApp) { sel = { where: 'uf8', set: 0, bank: b, key: null }; vsel = null; if (fromApp) toUF8(b); else uf8Bank = b + 1; },
    // the UF8's own bank, from the bridge (0: none on): the drawing lights only that one
    uf8Bank: function (n) {
      if (n === undefined) return uf8Bank;
      uf8Bank = n;
      if (n > 0 && sel.where === 'uf8') sel = { where: 'uf8', set: 0, bank: n - 1, key: sel.bank === n - 1 ? sel.key : null };
    },
    // for the drawings (keys.js): the UF8 bank shown, its eight keys; the UF1 USER mode shown
    bankView: function () {
      if (!data || !data.banks[sel.bank]) return null;
      var b = data.banks[sel.bank];
      return { bank: sel.bank, name: b.name, kind: b.kind, keys: b.keys.map(function (k, i) {
        return { label: k.label || '', colour: rgb(k.colour), press: k.press, title: k.label + (k.press ? ': ' + cmdText(k.press) : ''),
                 sel: sel.where === 'uf8' && sel.key === i };
      }) };
    },
    userView: function () {
      if (!data) return null;
      var vp = (data.vpots || [])[uset] || [], page = vsel !== null && Math.floor(vsel / 8) === uset ? Math.floor((vsel % 8) / 4) : 0;
      var pots = [0, 1, 2, 3].map(function (i) { var n = page * 4 + i, v = vp[n] || {}; return v.label || (mapped && mapped[uset * 8 + n]) || ''; });
      return { set: uset, page: page, keys: data.users[uset][0].map(function (k, i) { return k.label || 'USER ' + (uset + 1) + '.' + (i + 1); }), pots: pots };
    },
    clear: function () { sel.key = null; }
  };
})();
