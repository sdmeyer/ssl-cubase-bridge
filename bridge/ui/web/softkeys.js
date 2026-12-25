// Soft keys, a card on DAW Control > Key Mapping (keys.js): the UF8's eight top soft keys in
// five banks, or the UF1's USER 1-3 keys (five banks of four each) -> settings.json
// surfaces.uf8.banks and user_keys. On the DAW Control layer SOFT 1-5 pick a bank for the keys above the strips (the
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
  function unhex(h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
  var NAMED = { white: [255, 255, 255], red: [255, 0, 0], orange: [255, 128, 0], yellow: [255, 220, 0], green: [0, 200, 0],
    cyan: [0, 220, 255], blue: [0, 80, 255], purple: [128, 0, 255], magenta: [255, 0, 255], pink: [255, 100, 180] };
  function rgb(c) { return Array.isArray(c) ? c : NAMED[String(c || '').toLowerCase()] || null; }
  function cmdText(c) { return !c ? '' : c.cubase ? c.cubase[1] : c.keys ? c.keys : ''; }

  // ---------------------------------------------------------------- saving
  var timer = null;
  function save(what) {
    opts.state('Saving\u2026');
    clearTimeout(timer);
    timer = setTimeout(function () {
      var body = what === 'reset' ? { reset: true } : what === 'uf1' ? { users: data.users } : { banks: data.banks };
      opts.api('/api/softkeys', body).then(function (d) {
        data = d;
        opts.state(d.message || 'Saved \u00b7 the controllers show it within a couple of seconds');
        draw();
      }).catch(function (e) { opts.state('Not saved: ' + e.message, true); });
    }, 300);
  }

  // ---------------------------------------------------------------- the page
  function keyTile(k, on, n, onClick) {
    var b = el('button', 'sktile' + (on ? ' sel' : '') + (k.press ? '' : ' none'));
    b.type = 'button';
    var c = rgb(k.colour) || [230, 230, 230];
    var lamp = el('span', 'sklamp'); lamp.style.background = k.press || k.label ? hex(c) : '#2a2b2f';
    b.appendChild(lamp);
    b.appendChild(el('span', 'sklabel', k.label || '\u2014'));
    b.appendChild(el('span', 'skcmd', cmdText(k.press) || 'nothing'));
    if (k.shift) b.appendChild(el('span', 'skshift', '\u21e7 ' + cmdText(k.shift)));
    b.title = n;
    b.onclick = function () { onClick(); if (hooks && hooks.onSelect) hooks.onSelect(); else draw(); };
    return b;
  }

  function uf8Card() {
    var c = el('div', 'card');
    c.appendChild(el('h3', '', 'UF8: the keys above the strips'));
    c.appendChild(el('div', 'sub', 'On the DAW Control layer, SOFT 1\u20135 pick a bank; the same key again, or V-POT, gives the keys back their own job (open the track\u2019s instrument; SHIFT: Channel Settings).'));
    var tabs = el('div', 'seg skbanks');
    data.banks.forEach(function (b, i) {
      var t = el('button', sel.where === 'uf8' && sel.bank === i ? 'on' : '', 'SOFT ' + (i + 1) + ' \u00b7 ' + b.name);
      t.type = 'button';
      t.onclick = function () { sel = { where: 'uf8', set: 0, bank: i, key: null }; draw(); };
      tabs.appendChild(t);
    });
    c.appendChild(tabs);
    var b = data.banks[sel.bank], row = el('div', 'skrow');
    var nm = el('input', 'skname'); nm.value = b.name; nm.maxLength = 16; nm.title = 'The bank\u2019s name';
    nm.onchange = function () { b.name = nm.value.trim() || 'Bank ' + (sel.bank + 1); save('uf8'); };
    var kind = el('select');
    [['keys', 'Commands on the eight keys'], ['strip', 'Channel strip across the strips']].forEach(function (o) {
      var op = el('option', '', o[1]); op.value = o[0]; if (o[0] === b.kind) op.selected = true; kind.appendChild(op);
    });
    kind.onchange = function () { b.kind = kind.value; sel.key = null; save('uf8'); draw(); };
    row.appendChild(nm); row.appendChild(kind);
    c.appendChild(row);
    if (b.kind === 'strip') {
      c.appendChild(el('div', 'khint', 'All eight V-Pots work one control of each track\u2019s channel strip or compressor (as the UC1 maps it); ' +
        'the keys above the strips pick the control, PAGE \u25c0 \u25b6 step the pages (filters and HF, mids, LF and levels, dynamics, two of bus compressor), ' +
        'SHIFT + a key turns that strip\u2019s plug-in on or off. A track with no such plug-in keeps its own V-Pot.'));
      return c;
    }
    var keys = el('div', 'skkeys');
    for (var i = 0; i < 8; i++) {
      (function (i) {
        if (!b.keys[i]) b.keys[i] = { label: '', colour: null, press: null, shift: null };
        keys.appendChild(keyTile(b.keys[i], sel.where === 'uf8' && sel.key === i, 'Strip ' + (i + 1),
          function () { sel = { where: 'uf8', set: 0, bank: sel.bank, key: i }; }));
      })(i);
    }
    c.appendChild(keys);
    var foot = el('div', 'kfoot');
    var reset = el('button', data.mine ? 'custom' : '', 'Back to the starting banks');
    reset.type = 'button'; reset.disabled = !data.mine;
    reset.onclick = function () { if (confirm('Put all five banks back to the starting ones?')) { sel.key = null; save('reset'); } };
    foot.appendChild(reset);
    foot.appendChild(el('span', '', data.mine ? 'Your banks' : 'The starting banks: Edit, Windows, Markers, Channel strip, and one to fill'));
    c.appendChild(foot);
    return c;
  }

  var uset = 0;                                   // the USER mode shown
  function uf1Card() {
    var c = el('div', 'card');
    c.appendChild(el('h3', '', 'UF1: USER 1\u20133 keys'));
    c.appendChild(el('div', 'sub', 'Hold MODE and press key 2, 3 or 4 for USER 1, 2 or 3: the four keys above the screen, five banks of them in each mode (5\u20138 steps through the banks). Keys with nothing on them stay free for Cubase\u2019s Mapping Assistant.'));
    var tabs = el('div', 'seg skbanks');
    [0, 1, 2].forEach(function (u) {
      var t = el('button', uset === u ? 'on' : '', 'USER ' + (u + 1) + ' \u00b7 MODE + key ' + (u + 2));
      t.type = 'button';
      t.onclick = function () { uset = u; if (sel.where === 'uf1') sel.key = null; draw(); };
      tabs.appendChild(t);
    });
    c.appendChild(tabs);
    data.users[uset].forEach(function (row, b) {
      var r = el('div', 'skurow');
      r.appendChild(el('span', 'skbank', 'Bank ' + (b + 1)));
      row.forEach(function (k, i) {
        r.appendChild(keyTile(k, sel.where === 'uf1' && sel.set === uset && sel.bank === b && sel.key === i, 'Key ' + (i + 1),
          function () { sel = { where: 'uf1', set: uset, bank: b, key: i }; }));
      });
      c.appendChild(r);
    });
    return c;
  }

  function draw() {
    if (!host) return;
    host.innerHTML = '';
    if (!data) { host.appendChild(el('div', 'card', 'Loading\u2026')); return; }
    host.appendChild(surface === 'uf8' ? uf8Card() : uf1Card());
    if (sel.key !== null) drawPicker();
  }

  // ---------------------------------------------------------------- the key's editor
  function keyTitle(st) {
    var where = sel.where === 'uf8' ? 'SOFT ' + (sel.bank + 1) + ', strip ' + (sel.key + 1) : 'USER ' + (sel.set + 1) + ' bank ' + (sel.bank + 1) + ', key ' + (sel.key + 1);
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
    var kind = !cur ? 'none' : cur.cubase ? 'cubase' : 'keys';
    var s = el('select');
    [['none', st === 'shift' ? 'Same as the press' : 'Nothing'], ['cubase', 'A Cubase command'], ['keys', 'A keyboard shortcut']].forEach(function (o) {
      var op = el('option', '', o[1]); op.value = o[0]; if (o[0] === kind) op.selected = true; s.appendChild(op);
    });
    s.onchange = function () {
      if (s.value === 'none') { k[st] = null; save(where); draw(); return; }
      k[st] = s.value === 'cubase' ? { cubase: ['', ''] } : { keys: '' };
      drawPicker();
      if (s.value === 'cubase') CmdPicker.open({ title: keyTitle(st), current: null, api: opts.api,
                                                  onPick: function (v) { k[st] = { cubase: v }; autoLabel(k, v); save(where); } });
    };
    box.appendChild(s);
    if (kind === 'cubase') {
      box.appendChild(CmdPicker.button(cur.cubase[0] ? cur.cubase : null, {
        title: keyTitle(st), api: opts.api,
        onPick: function (v) { k[st] = { cubase: v }; autoLabel(k, v); save(where); }
      }));
    } else if (kind === 'keys') {
      var t = el('input'); t.placeholder = 'e.g. cmd+shift+s, or cmd+k, wait 200, enter'; t.value = cur.keys || '';
      t.onchange = function () { if (t.value.trim()) { k[st] = { keys: t.value.trim() }; save(where); } };
      box.appendChild(t);
      box.appendChild(el('div', 'khint', 'Sent to the app in front by the bridge. Modifiers cmd shift alt ctrl; keys a\u2013z, 0\u20139, f1\u2013f20, enter, tab, space, esc, arrows.'));
    }
    return box;
  }
  function drawPicker() {
    var box = opts.picker;
    box.innerHTML = '';
    var uf8 = sel.where === 'uf8';
    var k = sel.key === null ? null : uf8 ? data.banks[sel.bank].keys[sel.key] : data.users[sel.set][sel.bank][sel.key];
    if (!k) { box.appendChild(el('div', 'empty', 'Click a key to set its label, colour and commands.')); return; }
    var ph = el('div', 'ph');
    ph.appendChild(el('h3', '', uf8 ? 'SOFT ' + (sel.bank + 1) + ' \u00b7 strip ' + (sel.key + 1) : 'USER ' + (sel.set + 1) + ' \u00b7 bank ' + (sel.bank + 1) + ' \u00b7 key ' + (sel.key + 1)));
    ph.appendChild(el('div', 'sub', uf8 ? data.banks[sel.bank].name : 'UF1'));
    box.appendChild(ph);
    var c = el('div', 'kpick'), where = sel.where;
    c.appendChild(el('h4', '', 'Label'));
    var lb = el('input', 'sklbl'); lb.value = k.label || ''; lb.maxLength = uf8 ? data.label_max : 13;
    lb.placeholder = uf8 ? 'up to ' + data.label_max + ' letters' : 'up to 13 letters';
    lb.onchange = function () { k.label = lb.value.trim(); save(where); };
    c.appendChild(lb);
    c.appendChild(el('h4', '', 'Colour'));
    var crow = el('div', 'krole');
    var sw = el('span', 'kswatch' + (k.colour ? ' mine' : '')); sw.style.background = hex(rgb(k.colour) || [255, 255, 255]);
    var inp = el('input'); inp.type = 'color'; inp.value = hex(rgb(k.colour) || [255, 255, 255]);
    inp.onchange = function () { k.colour = unhex(inp.value); save(where); };
    sw.appendChild(inp); crow.appendChild(sw);
    crow.appendChild(el('span', 'kt', k.colour ? 'yours' : 'white'));
    if (k.colour) { var back = el('button', '', 'White'); back.onclick = function () { k.colour = null; save(where); }; crow.appendChild(back); }
    c.appendChild(crow);
    c.appendChild(el('h4', '', 'Press'));
    c.appendChild(commandEditor(k, 'press', where));
    c.appendChild(el('h4', '', 'SHIFT + press'));
    c.appendChild(commandEditor(k, 'shift', where));
    c.appendChild(el('div', 'khint', 'SHIFT is the UF1\u2019s SHIFT key.'));
    var clear = el('button', '', 'Clear this key');
    clear.onclick = function () { k.label = ''; k.colour = null; k.press = null; k.shift = null; save(where); };
    c.appendChild(clear);
    box.appendChild(c);
  }

  // the card for the UF8 or UF1 on Key Mapping (keys.js): o { api, state, picker }, h { onSelect }
  window.SoftKeysPage = {
    card: function (surf, o, h) {
      surface = surf; opts = o; hooks = h;
      if (sel.where !== surf) sel = { where: surf, set: uset, bank: surf === 'uf8' ? sel.bank : 0, key: null };
      host = el('div', 'skcard');
      if (data) draw();
      else {
        draw();
        o.api('/api/softkeys').then(function (d) { data = d; draw(); })
          .catch(function () { if (host) host.innerHTML = '<div class="empty">Open this page from the SSL Bridge app.</div>'; });
      }
      return host;
    },
    selected: function () { return sel.key !== null; },
    clear: function () { sel.key = null; },
    picker: function () { drawPicker(); }
  };
})();
