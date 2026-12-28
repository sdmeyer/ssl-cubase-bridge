// Keys (mapping.html#keys): your UF8 and UF1 key colours and commands -> settings.json "surfaces".
// The UF8 or the UF1 is drawn with every key lamp in its colour; click a key to set the colours
// it shows and, for the keys that fire a Cubase command, what a press and SHIFT + press do: its
// own job, a Cubase command (written into the installed scripts: Cubase then reloads them) or a
// keyboard shortcut (sent by the bridge, at once). Colours reach the controllers within seconds.
(function () {
  'use strict';
  var F = null, data = null, surface = 'uf8', selKey = null, host = null, opts = null;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function hex(c) { return '#' + c.map(function (x) { return ('0' + Math.max(0, Math.min(255, x | 0)).toString(16)).slice(-2); }).join(''); }
  function S() { return data.surfaces[surface]; }
  function role(id) { return S().roles.filter(function (r) { return r.id === id; })[0]; }
  function shown(r) { return r.mine || r.default; }
  function keyOf(name) { return S().keys.filter(function (k) { return k.name === name; })[0]; }

  // ---------------------------------------------------------------- saving
  function mineColours() {
    var o = {};
    S().roles.forEach(function (r) { if (r.mine) o[r.id] = r.mine; });
    return o;
  }
  function mineKeys() {
    var o = {};
    S().keys.forEach(function (k) { if (k.command && Object.keys(k.command.mine).length) o[k.name] = k.command.mine; });
    return o;
  }
  function mineJog() {
    var o = {};
    (S().jog || []).forEach(function (j) { if (Object.keys(j.mine).length) o[j.name] = j.mine; });
    return o;
  }
  var timer = null;
  function save() {
    opts.state('Saving\u2026');
    clearTimeout(timer);
    timer = setTimeout(function () {
      var body = { surface: surface, colours: mineColours(), keys: mineKeys() };
      if (surface === 'uf1') body.jog = mineJog();
      opts.api('/api/keys', body).then(function (d) {
        data = d; F.keysData(d);
        if (d.message) opts.state(d.message);
        else opts.state('Saved \u00b7 the controllers show it within a couple of seconds');
        draw();
      }).catch(function (e) { opts.state('Not saved: ' + e.message, true); });
    }, 300);
  }

  // ---------------------------------------------------------------- the panels
  // the UF8's keys are placed by faces.js (UF8_KEYS), for all the pages; the UF1's here:
  // [x, y, w, h, icon, icon size]: as the Controllers page draws the UF1 (mirror.js buildUF1): square keys
  var UF1_POS = {
    'Channel Soft': [275, 364, 32, 17], 'Solo': [236.5, 651, 25, 25], 'Cut': [236.5, 698.5, 25, 25], 'Sel': [236.5, 744.5, 25, 25],
    'Flip': [236.5, 901.5, 25, 25], 'Master': [236.5, 949, 25, 25],
    'Mode': [525.5, 665.5, 24, 24, 'MODE', 5], '5-8': [572.5, 665.5, 24, 24, '5-8', 6], 'Left': [620, 665.5, 24, 24, '\u25c0'],
    'Right': [667, 665.5, 24, 24, '\u25b6'], 'Bank Left': [525.5, 712.5, 24, 24, '\u25c0'], 'Bank Right': [572.5, 712.5, 24, 24, '\u25b6'],
    '360': [620, 712.5, 24, 24, '360\u00b0', 5.5], 'Scrub': [667, 712.5, 24, 24],
    'Nav Up': [431.5, 798.5, 24, 24, '\u25b2'], 'Nav Left': [390.5, 840.5, 24, 24, '\u25c0'], 'Nav Centre': [431.5, 840.5, 24, 24, '\u25cf'],
    'Nav Right': [473, 840.5, 24, 24, '\u25b6'], 'Nav Down': [431.5, 881, 24, 24, '\u25bc'],
    'Rewind': [392, 1009, 39, 39, '\u25c0\u25c0', 11], 'Forward': [458.5, 1009, 39, 39, '\u25b6\u25b6', 11], 'Stop': [525, 1009, 39, 39, '\u25a0', 11],
    'Play': [591.5, 1009, 39, 39, '\u25b6', 11], 'Record': [658, 1009, 39, 39, '\u25cf', 11]
  };
  [410.5, 490.5, 570, 650.5].forEach(function (x, i) { UF1_POS['Soft ' + (i + 1)] = [x, 364, 32, 17]; });
  [['T Left', '\u25c0'], ['T Right', '\u25b6'], ['Cycle', 'cycle'], ['Click', 'click'], ['T 1', '1'], ['T 2', '2'], ['Shift', '\u21e7']]
    .forEach(function (b, j) { UF1_POS[b[0]] = [384.5 + j * 47, 948.5, 24, 24, b[1]]; });
  var UF1_LABEL = { 'Solo': 'SOLO', 'Cut': 'CUT', 'Sel': 'SEL', 'Flip': 'FLIP', 'Master': 'MASTER', 'Scrub': 'SCRUB', '360': 'LAYER',
                   'T Left': 'OFF', 'T Right': 'READ', 'Cycle': 'WRT', 'Click': 'TRIM', 'T 1': 'LTCH', 'T 2': 'TCH' };

  // the UF1's lamps by the names the mirror gives them
  var UF1_LAMP = { 'Channel Soft': 'CH SOFT', 'Left': '<', 'Right': '>', 'Bank Left': 'BANK <', 'Bank Right': 'BANK >', 'Nav Centre': 'NAV',
                   'T Left': 'T <', 'T Right': 'T >', 'T 1': '1', 'T 2': '2', 'Rewind': 'REW', 'Forward': 'FWD', 'Record': 'REC' };
  function changed(k) {
    var c = k.roles.some(function (id) { var r = role(id); return r && r.mine && r.keys.length <= 1; });
    return c || (k.command && Object.keys(k.command.mine).length > 0);
  }
  // one key: its lamp as the Controllers page has it, its own colour dimmed while the lamp is off
  // key: { lamp, x, y, w, h, icon, size, label }
  function keyNode(p, k, key) {
    var bankN = surface === 'uf8' && /^Soft [1-5]$/.test(k.name) ? +k.name.slice(5) : 0, surf = surface;
    var b = p.centre('fk kkey' + (selKey === k.name ? ' sel' : '') + (changed(k) ? ' custom' : '') + (k.command ? ' cmd' : ''), key.x, key.y, key.w, key.h);
    b.dataset.key = key.lamp;
    F.onLive(function () {
      if (b.done && !F.onPage(p)) return false;
      b.done = true;
      var c = null;
      if (bankN) {                                // SOFT 1-5: the bank shown lit, the others at rest
        var bv = window.SoftKeysPage && SoftKeysPage.bankView && SoftKeysPage.bankView(), ub = SoftKeysPage.uf8Bank ? SoftKeysPage.uf8Bank() : null;
        var chosen = ub === null || ub === undefined ? bv && bv.bank % 5 === bankN - 1 : ub === bankN || ub === bankN + 5;
        c = F.roleColour('uf8', chosen ? 'Soft-key bank: chosen' : 'Soft-key bank: others');
        if (!chosen) c = Look.rest(c);
      } else c = F.keyLamp(surf, k.name, key.lamp);
      F.paintKey(b, c);
    });
    b.title = k.label + (k.command ? ' \u00b7 can fire a command' : '');
    if (F.ICONS && F.ICONS[key.icon]) b.insertAdjacentHTML('beforeend', F.ICONS[key.icon]);   // drawn: cycle, metronome
    else if (key.icon) { p.fs(b, key.size || (surface === 'uf1' ? 9 : 6), 8); b.appendChild(document.createTextNode(key.icon)); }
    b.onclick = bankN && window.SoftKeysPage
      ? function (e) { selKey = null; tab = 'soft'; SoftKeysPage.pickBank(bankN - 1 + (e.shiftKey ? 5 : 0), true); draw(); }     // as SOFT 1-5 on the UF8: that bank, here and there
      : function () { selKey = k.name; tab = 'key'; if (window.SoftKeysPage) SoftKeysPage.clear(); draw(); };
    if (bankN) b.title = 'SOFT ' + bankN + ': show this bank (and put it on the UF8); Shift-click: the one with SHIFT';
    if (key.label) p.label(key.x, p.below(key.y + key.h / 2), key.label);
    return b;
  }

  // the soft-key bank shown in the panel, on the keys above the strips and the top of each screen
  function bankStrips() {
    var v = window.SoftKeysPage && SoftKeysPage.bankView && SoftKeysPage.bankView();
    var fixed = { fixed: true };
    return [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) {
      var k = v && v.kind !== 'strip' ? v.keys[i] : null;
      if (!k) return { key: { fixed: true, label: v && v.kind === 'strip' && i === 0 ? 'STRIP' : '' }, vpot: fixed, fader: fixed };
      return { key: { label: k.label, title: SoftKeysPage.softName(v.bank) + ' ' + v.name + ', key ' + (i + 1) + (k.title ? ': ' + k.title : ''),
                      empty: !k.label && !k.press, sel: k.sel,
                      wire: function (node) {
                        if ((k.label || k.press) && node.classList.contains('fkey')) node.style.backgroundColor = hex(k.colour || [230, 230, 230]);
                        node.onclick = function () { selKey = null; tab = 'soft'; scrollToEd = true; SoftKeysPage.pickKey('uf8', 0, i); draw(); };
                      } },
               vpot: fixed, fader: fixed };
    });
  }
  function drawUF8(box) {                         // the same drawing as Instruments and MIDI CC, its keys to click
    F.uf8Panel(box, bankStrips(), function (p, key) {
      var k = key.name && keyOf(key.name);
      if (k) keyNode(p, k, key);
      return !!k;
    });
  }

  // the big screen: in a USER mode (the panel's USER 1-3), its key labels and V-Pot names
  function uf1Screen(p) {
    var u = window.SoftKeysPage && SoftKeysPage.userView && SoftKeysPage.userView();
    var BL = 391, BT = 403.5, BW = 279, BH = 160;
    if (!u) { p.text(530.5, 490, 9, 'screen', { fill: '#45474c' }); return; }
    p.line(BL, BT + BH * 0.135, BL + BW, BT + BH * 0.135, { stroke: '#6a6d73' });
    u.keys.forEach(function (t, i) { p.text(BL + BW * (0.13 + i * 0.2425), BT + BH * 0.095, 7, t, { 'font-weight': 700, fill: '#fff' }); });
    p.text(530.5, BT + BH * 0.42, 8, 'USER ' + (u.set + 1) + '  \u00b7  V-POTS ' + (u.page ? '5\u20138' : '1\u20134'), { fill: '#9a9da3', 'font-weight': 700 });
    p.line(BL, BT + BH * 0.8, BL + BW, BT + BH * 0.8, { stroke: '#6a6d73' });
    u.pots.forEach(function (t, i) {
      p.text(BL + BW * (0.012 + i * 0.247), BT + BH * 0.885, 5.2, t || 'V-Pot ' + (u.page * 4 + i + 1), { 'text-anchor': 'start', 'font-weight': 700, fill: t ? '#fff' : '#6a6d73' });
    });
  }

  function drawUF1(box) {
    var p = F.Panel(box, 'UF1', 155, 325, 587.5, 757.5);
    p.rect(209, 334, 133, 696, { rx: 2, fill: '#17181a', stroke: '#6a6d73' });
    p.rect(233.5, 410, 84, 106, { fill: '#0b0c0d', stroke: '#45474c' });
    p.line(275, 372.5, 275, 410, { stroke: '#6a6d73' }); p.line(275, 516, 275, 551, { stroke: '#6a6d73' });
    F.deadKnob(p, 275, 572.5, 15, null, true);
    // the fader as on the Controllers page: end marks, scale, slot, cap at the bottom
    p.circle(284, 638, 4, { fill: 'none', stroke: '#8a8d93' }); p.circle(284, 979, 4, { fill: 'none', stroke: '#8a8d93' });
    [['12', 670], ['6', 698.5], ['0', 726], ['5', 755], ['10', 783.5], ['20', 823.5], ['30', 854.5], ['40', 886], ['60', 914.5], ['\u221e', 937.5]]
      .forEach(function (m) {
        p.circle(307.5, m[1], 0.8, { fill: '#c8cacd' });
        p.label(310, m[1] + 3, m[0], { 'text-anchor': 'start', fill: '#c8cacd' });
      });
    p.rect(282.4, 650, 3.2, 315, { rx: 1.6, fill: '#060607', stroke: '#45474c', 'stroke-width': 0.6 });
    var cap = p.centre('cap dead', 284, 937.5, 32, 71);
    for (var r = 1; r < 8; r++) { var ln = el('div', r === 4 ? 'ln mid' : 'ln'); ln.style.top = (r * 12.5) + '%'; cap.appendChild(ln); }
    p.rect(391, 403.5, 279, 160, { fill: '#000', stroke: '#45474c' });
    uf1Screen(p);
    [410.5, 490.5, 570, 650.5].forEach(function (x) { F.deadKnob(p, x, 605, 16); });   // the four V-Pots under the screen
    F.deadKnob(p, 431.5, 699, 31, null, true); p.label(431.5, 744, 'CHANNEL');
    p.line(518, 689, 678, 689, { stroke: '#8a8d93' });
    Look.cross(p.svg, 431.75, 840, 41.25, 12, 0.8);
    F.deadKnob(p, 614, 840.5, 76);
    p.circle(644, 802.5, 15, { fill: '#121315', stroke: '#45474c' });   // the jog wheel's finger dimple
    p.label(549, p.below(724.5), 'BANK');
    S().keys.forEach(function (k) {
      var q = UF1_POS[k.name];
      if (q) keyNode(p, k, { lamp: UF1_LAMP[k.name] || k.name.toUpperCase(), x: q[0], y: q[1], w: q[2], h: q[3], icon: q[4] || '', size: q[5], label: UF1_LABEL[k.name] });
    });
    p.text(727, 1070, 12.5, 'UF1', { fill: '#d6d8dc', 'font-weight': 700, 'text-anchor': 'end' });
  }

  // ---------------------------------------------------------------- the page
  function draw() {
    var m = host;
    m.innerHTML = '';
    var head = el('div', 'head'), h = el('div');
    h.appendChild(el('h1', '', 'Key Mapping'));
    h.appendChild(el('div', 'meta', 'Your key colors and commands, and the ' + (surface === 'uf8' ? 'UF8\u2019s soft-key banks' : 'UF1\u2019s USER 1\u20133 V-Pots and keys') +
      '. Click a key. Colors, labels and shortcuts reach the controllers within seconds; ' +
      'a Cubase command needs Cubase to reload its scripts (Studio \u203a MIDI Remote Manager \u203a Reload Scripts).'));
    head.appendChild(h);
    var tabs = el('div', 'seg ktabs');
    [['uf8', 'UF8'], ['uf1', 'UF1']].forEach(function (t) {
      var b = el('button', surface === t[0] ? 'on' : '', t[1]);
      b.type = 'button';
      b.onclick = function () { if (surface !== t[0]) { surface = t[0]; selKey = null; if (window.SoftKeysPage) SoftKeysPage.clear(); draw(); } };
      tabs.appendChild(b);
    });
    var tr = el('div', 'titlerow');                   // the UF8 / UF1 switch beside the title, not far right
    tr.appendChild(h.firstChild); tr.appendChild(tabs);
    if (F.followToggle) tr.appendChild(F.followToggle());
    h.insertBefore(tr, h.firstChild);
    m.appendChild(head);
    var wrap = el('div', 'facewrap kwrap'), left = m;
    if (surface === 'uf1') {                      // the UF1 is tall: its jog wheel's modes go beside it
      var row = el('div', 'uf1row');
      left = el('div'); row.appendChild(left); row.appendChild(jogCard());
      m.appendChild(row);
    }
    left.appendChild(wrap);
    (surface === 'uf8' ? drawUF8 : drawUF1)(wrap);
    var legend = el('div', 'klegend');
    legend.innerHTML = '<span class="cmd"></span> can fire a command &nbsp; <span class="custom"></span> yours';
    left.appendChild(legend);
    if (surface === 'uf8') {
      var foot = el('div', 'kfoot');
      foot.appendChild(el('span', 'cclbl', 'Footswitches'));
      ['Foot 1', 'Foot 2'].forEach(function (n) {
        var k = keyOf(n), b = el('button', (selKey === n ? 'on' : '') + (changed(k) ? ' custom' : ''), k.label);
        b.type = 'button'; b.onclick = function () { selKey = n; tab = 'key'; if (window.SoftKeysPage) SoftKeysPage.clear(); draw(); };
        foot.appendChild(b);
      });
      m.appendChild(foot);
    }
    drawPicker();
  }

  function swatch(r, onPick) {
    var w = Look.swatch(hex(shown(r)), 'Choose a color', function (c) { r.mine = c; onPick(); save(); });
    if (r.mine) w.classList.add('mine');
    return w;
  }
  function colourRow(r, compact) {
    var row = el('div', 'krole');
    row.appendChild(swatch(r, draw));
    var t = el('div', 'kt');
    t.appendChild(el('b', '', r.id));
    t.appendChild(el('span', '', r.desc + (r.keys.length > 1 && !compact ? ' (' + r.keys.length + ' keys)' : '')));
    row.appendChild(t);
    var back = el('button', 'mini', 'Default');
    back.disabled = !r.mine;
    back.title = 'Back to ' + hex(r.default);
    back.onclick = function () { r.mine = null; save(); draw(); };
    row.appendChild(back);
    return row;
  }
  function coloursPanel() {
    var c = el('div', 'psec');
    c.appendChild(el('h3', '', 'All colors'));
    c.appendChild(el('div', 'sub', 'Every color the ' + surface.toUpperCase() + ' shows apart from track colors. A color shared by several keys changes on all of them.'));
    S().roles.forEach(function (r) { c.appendChild(colourRow(r)); });
    return c;
  }
  function jogCard() {
    var c = el('div', 'card');
    c.appendChild(el('h3', '', 'Jog wheel modes'));
    c.appendChild(el('div', 'sub', 'SCRUB steps the jog wheel through these modes (Tracks always selects tracks). Click a field to choose from every Cubase command; \u2715 goes back to the built-in one.'));
    (S().jog || []).forEach(function (j) {
      var row = el('div', 'kjog');
      row.appendChild(el('b', '', j.name));
      ['ccw', 'cw'].forEach(function (d) {
        var f = el('div', 'kjd');
        f.appendChild(el('span', 'kdir', d === 'ccw' ? '\u21ba turn left' : '\u21bb turn right'));
        f.appendChild(CmdPicker.button(j.mine[d] || null, {
          placeholder: 'As built: ' + (/ /.test(j[d][1]) ? '' : j[d][0] + ' ') + j[d][1], api: opts.api,
          title: 'Jog wheel, ' + j.name + ' mode: ' + (d === 'ccw' ? 'turning left' : 'turning right'),
          onPick: function (v) { j.mine[d] = v; save(); },
          onClear: function () { delete j.mine[d]; save(); }
        }));
        row.appendChild(f);
      });
      c.appendChild(row);
    });
    return c;
  }

  // ---------------------------------------------------------------- the picker
  function browserTitle(k, st) { return surface.toUpperCase() + ' ' + k.label + (st === 'shift' ? ' \u00b7 SHIFT + press' : ' \u00b7 press'); }
  function commandEditor(k, st) {
    var cmd = k.command, mine = cmd.mine[st], box = el('div', 'kcmd');
    var dflt = st === 'press' ? cmd.default : cmd.defaultShift;
    var own = dflt[0] === 'builtin' ? dflt[1] : dflt[1] + ' / ' + dflt[2];
    var kind = !mine || mine.builtin ? 'default' : mine.cubase ? 'cubase' : 'keys';
    var sel = el('select');
    var first = st === 'shift' && !cmd.ownShift ? 'Same as the press' : 'As built: ' + own;
    var opts2 = [['default', first], ['cubase', 'A Cubase command'], ['keys', 'A keyboard shortcut']];
    opts2.forEach(function (o) { var op = el('option', '', o[1]); op.value = o[0]; if (o[0] === kind) op.selected = true; sel.appendChild(op); });
    sel.onchange = function () {
      if (sel.value === 'default') delete cmd.mine[st];
      else if (sel.value === 'cubase') {                // straight into the command browser
        cmd.mine[st] = { cubase: ['', ''] }; drawPicker();
        CmdPicker.open({ title: browserTitle(k, st), current: dflt[0] === 'cmd' ? [dflt[1], dflt[2]] : null, api: opts.api,
                         onPick: function (v) { cmd.mine[st] = { cubase: v }; save(); drawPicker(); } });
        return;
      }
      else { cmd.mine[st] = { keys: '' }; drawPicker(); return; }
      save(); draw();
    };
    box.appendChild(sel);
    if (kind === 'cubase') {
      box.appendChild(CmdPicker.button(mine.cubase[0] ? mine.cubase : null, {
        title: browserTitle(k, st), api: opts.api,
        onPick: function (v) { cmd.mine[st] = { cubase: v }; save(); drawPicker(); }
      }));
    } else if (kind === 'keys') {
      var t = el('input'); t.placeholder = 'e.g. cmd+shift+s, or cmd+k, wait 200, enter'; t.value = mine.keys || '';
      t.onchange = function () { if (t.value.trim()) { cmd.mine[st] = { keys: t.value.trim() }; save(); } };
      box.appendChild(t);
      box.appendChild(el('div', 'khint', 'Sent to the app in front by the bridge; works at once. Modifiers cmd shift alt ctrl; keys a\u2013z, 0\u20139, f1\u2013f20, enter, tab, space, esc, arrows. Needs macOS Accessibility permission, as FOCUS mode.'));
    }
    return box;
  }
  // the right-hand panel, one scrolling column: the editor of the key you picked (a controller
  // key, a soft key or a USER key), then the soft-key banks or USER keys, then all colours
  var softHooks = { onSelect: function () { selKey = null; draw(); }, onChange: function () { drawPicker(); redrawFace(); } };
  function redrawFace() {                         // the drawing again (bank labels, USER screen), the panel left alone
    var w = host && host.querySelector('.facewrap');
    if (!w || !data) return;
    w.innerHTML = '';
    (surface === 'uf8' ? drawUF8 : drawUF1)(w);
  }
  var scrollToEd = false;
  // which bank the UF8 really has on (the bridge's mirror), so the drawing lights that one
  var BRIDGE = location.port === '8760' ? '' : 'http://127.0.0.1:8760';
  function syncBank() {
    if (!window.SoftKeysPage || !SoftKeysPage.uf8Bank) return;
    fetch(BRIDGE + '/state', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (st) {
      var n = st && st.uf8 && st.uf8.bank;
      if (typeof n !== 'number' || n === SoftKeysPage.uf8Bank()) return;
      SoftKeysPage.uf8Bank(n);
      if (host && host.isConnected && surface === 'uf8') draw();
    }).catch(function () { });
  }
  // the panel: the key you picked, the soft-key banks (the UF1's USER modes) with the editor of the one you picked there, every color
  var tab = 'soft';
  function drawPicker() {
    var panel = opts.picker, was = panel.querySelector('.pscroll'), top = was && was.dataset.tab === tab ? was.scrollTop : 0;
    panel.innerHTML = '';
    panel.appendChild(Look.tabs([['key', 'Key'], ['soft', surface === 'uf8' ? 'Soft keys' : 'USER'], ['colors', 'Colors']], tab, function (t) { tab = t; drawPicker(); }, 'Key Mapping'));
    var scroll = el('div', 'pscroll'), ed = el('div', 'pedit');
    scroll.dataset.tab = tab; panel.appendChild(scroll);
    if (tab === 'colors') scroll.appendChild(coloursPanel());
    else if (tab === 'key') { scroll.appendChild(ed); keyEditor(ed); }
    else if (window.SoftKeysPage) { scroll.appendChild(SoftKeysPage.section(surface, opts, softHooks)); if (SoftKeysPage.selected()) { scroll.appendChild(ed); SoftKeysPage.editor(ed); } }
    scroll.scrollTop = top;
    if (tab === 'soft' && scrollToEd && ed.firstChild) {          // a soft key picked: its editor into view
      var r = ed.getBoundingClientRect(), pr = scroll.getBoundingClientRect();
      if (r.top < pr.top || r.bottom > pr.bottom) scroll.scrollTop += Math.min(r.top - pr.top, r.bottom - pr.bottom);
    }
    scrollToEd = false;
  }
  function keyEditor(box) {
    var k = selKey && keyOf(selKey);
    if (!k) {
      if (window.SoftKeysPage && SoftKeysPage.selected()) { SoftKeysPage.editor(box); return; }
      var none = el('div', 'empty');
      none.appendChild(el('h3', '', 'Pick a key'));
      none.appendChild(el('div', '', 'Click a key on the drawing' + (window.Faces && Faces.followToggle ? ', or press it on the ' + surface.toUpperCase() + ' with Follow the controller on,' : '') + ' to set its colors and, for the ones with a blue dot, what it does.'));
      box.appendChild(none);
      return;
    }
    var ph = el('div', 'ph');
    ph.appendChild(el('h3', '', surface.toUpperCase() + ' ' + k.label));
    ph.appendChild(el('div', 'sub', k.group));
    box.appendChild(ph);
    var c = el('div', 'kpick');
    c.appendChild(el('h4', '', 'Colors'));
    if (!k.roles.length) c.appendChild(el('div', 'khint', 'Its lamp shows the track\u2019s color, or nothing: no color of its own to set.'));
    k.roles.forEach(function (id) {
      var r = role(id);
      if (!r) return;
      var row = colourRow(r, true);
      if (r.keys.length > 1) row.appendChild(el('div', 'kshared', 'also on ' + (r.keys.length - 1) + ' other key' + (r.keys.length > 2 ? 's' : '')));
      c.appendChild(row);
    });
    if (k.command) {
      c.appendChild(el('h4', '', 'Press'));
      c.appendChild(commandEditor(k, 'press'));
      c.appendChild(el('h4', '', 'SHIFT + press'));
      c.appendChild(commandEditor(k, 'shift'));
      if (k.command.note) c.appendChild(el('div', 'khint', k.command.note));
      var plain = el('button', '', 'Back to as built');
      plain.disabled = !Object.keys(k.command.mine).length;
      plain.onclick = function () { k.command.mine = {}; save(); draw(); };
      c.appendChild(plain);
    } else {
      if (k.name === 'Fine') c.appendChild(el('div', 'khint', 'Without a UF1 connected, hold FINE for SHIFT. With one, or on a short tap, it does what you gave it in Cubase\u2019s MIDI Remote Mapping Assistant.'));
      else c.appendChild(el('div', 'khint', 'This key has a job of its own in the bridge (layers, modes, selection\u2026), so only its colors change here. Any key can also be given a command in Cubase\u2019s MIDI Remote Mapping Assistant.'));
    }
    box.appendChild(c);
  }

  // o: { api, state, picker } from mapping.js
  // touch to select: a key pressed, or a USER V-Pot turned, on the controller picks it here
  var listening = false;
  function onHand(h, st) {
    if (!host || !host.isConnected || !data || !host.querySelector('.ktabs')) return;
    if (h.dev !== 'uf8' && h.dev !== 'uf1') return;
    var uf1User = h.dev === 'uf1' && h.user;
    if (h.kind === 'pot' && uf1User && h.id >= 1 && h.id <= 4) {
      if (surface !== 'uf1') { surface = 'uf1'; selKey = null; }
      tab = 'soft'; if (window.SoftKeysPage) SoftKeysPage.pickVpot(h.user[0], h.user[1] * 4 + h.id - 1);
      draw(); return;
    }
    if (h.kind !== 'key') return;
    if (uf1User && h.id >= 0x19 && h.id <= 0x1C && window.SoftKeysPage) {
      surface = 'uf1'; selKey = null; tab = 'soft'; scrollToEd = true; SoftKeysPage.pickKey('uf1', h.user[0], h.id - 0x19); draw(); return;
    }
    if (h.dev === 'uf8' && h.id >= 0x69 && h.id <= 0x6D && window.SoftKeysPage) {   // SOFT 1-5: that bank, on the strips
      surface = 'uf8'; selKey = null; tab = 'soft'; SoftKeysPage.pickBank(h.id - 0x69); draw();
      setTimeout(syncBank, 200);                  // pressed again, the UF8 gave the keys back: none lit
      return;
    }
    var k = data.surfaces[h.dev] && data.surfaces[h.dev].keys.filter(function (x) { return x.id === h.id; })[0];
    if (k) {
      surface = h.dev; selKey = k.name; tab = 'key'; if (window.SoftKeysPage) SoftKeysPage.clear(); draw();
    } else if (h.dev === 'uf8' && h.id >= 0x18 && h.id <= 0x1F && window.SoftKeysPage) {
      surface = 'uf8'; selKey = null; tab = 'soft'; scrollToEd = true; SoftKeysPage.pickKey('uf8', 0, h.id - 0x18); draw();   // a soft key: the bank shown
    }
  }
  window.KeysPage = {
    refresh: function () { return opts.api('/api/keys').then(function (d) { data = d; F.keysData(d); draw(); }); },     // after Undo
    open: function (main, o) {
      F = window.Faces; host = main; opts = o;
      if (!listening && F.onHand) { listening = true; F.onHand(onHand); }
      if (o.surface) surface = o.surface;
      o.api('/api/keys').then(function (d) { data = d; F.keysData(d); draw(); syncBank(); })
        .catch(function () { main.innerHTML = '<div class="empty">Open this page from the SSL Bridge app.</div>'; });
    }
  };
})();
