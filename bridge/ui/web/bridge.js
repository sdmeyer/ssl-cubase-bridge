// The Meter Bridge: every track's meter at once (bridge.html). Two ways to have them, on tabs:
//   Rising    a tall column for each track
//   Needles   a VU meter for each
// and the mix, or the selected track, large beside them. The levels, names and colors are the Mixer's
// (services/mixer.py): STATE.mixer from /events, which the script fills while a page says it is open.
// Cubase gives a script one level for a track, not a left and a right, so each track has one meter.
// `base` has what stays, `live` what moves, and of that only what did is drawn anew.
(function () {
  'use strict';
  var BRIDGE = location.port === '8760' ? '' : 'http://127.0.0.1:8760';
  var box = document.getElementById('bridge'), base = document.getElementById('bridgeBase'), live = document.getElementById('bridgeLive'), row = document.getElementById('btabs');
  var B = base.getContext('2d'), L = live.getContext('2d'), still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var green = '#00f900', strips = [], tracks = [], big = null, by = {}, items = [], cells = [], W = 0, H = 0, D = 1, off = 0, most = 0, theme = {}, laid = false, eightAt = -1;

  // ---------------------------------------------------------------- what you set
  function read(k) { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } }
  var set = read('bridge.view'), TABS = [['rise', 'Rising', 'A tall meter for each track'], ['vu', 'Needles', 'A VU meter for each track']];
  var START = { tab: 'rise', face: 'warm', big: 'mix', ref: '12', kind: 'seg' };
  function has(k) { return set[k] === undefined ? START[k] : set[k]; }
  function put(k, v) { set[k] = v; try { localStorage.setItem('bridge.view', JSON.stringify(set)); } catch (e) { } controls(); again(); }
  function controls() {
    var t = has('tab');
    Array.prototype.forEach.call(row.querySelectorAll('[data-tab]'), function (b) { var is = b.getAttribute('data-tab') === t; b.classList.toggle('on', is); b.setAttribute('aria-selected', String(is)); });
    Array.prototype.forEach.call(document.querySelectorAll('#optPanel [data-to]'), function (b) { var is = String(has(b.getAttribute('data-set'))) === b.getAttribute('data-to'); b.classList.toggle('on', is); b.setAttribute('aria-pressed', String(is)); });
  }
  row.innerHTML = TABS.map(function (x) { return '<a href="#' + x[0] + '" role="tab" data-tab="' + x[0] + '" title="' + x[2] + '">' + x[1] + '</a>'; }).join('');
  row.addEventListener('click', function (e) { var t = e.target.closest('[data-tab]'); if (t) { e.preventDefault(); off = 0; put('tab', t.getAttribute('data-tab')); } });
  document.getElementById('optPanel').addEventListener('click', function (e) { var b = e.target.closest('[data-set]'); if (b) put(b.getAttribute('data-set'), b.getAttribute('data-to')); });

  // ---------------------------------------------------------------- the tracks
  // the one everything ends up in: the one with the most tracks going out to it, straight or through a group
  function theMix(all) {
    var named = {}, n = {}, best = null;
    all.forEach(function (m) { named[m.name] = m; });
    all.forEach(function (m) { for (var o = m.output, deep = 0; named[o] && deep < 8; o = named[o].output, deep++) n[o] = (n[o] || 0) + 1; });
    all.forEach(function (m) { if (n[m.name] > 1 && (!best || n[m.name] > n[best.name])) best = m; });
    return best;
  }
  function dark(c) { while (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2] > 112) c = c.map(function (v) { return v * 0.9; }); return 'rgb(' + c.map(Math.round) + ')'; }      // for white letters on it
  var was = '';
  function update(mixer) {
    strips = mixer.strips;
    eightAt = mixer.wide ? mixer.at : -1;
    var all = strips.map(function (m, i) { m.id = i; return m; }).filter(function (m) { return m.type !== 'VCA' && m.name; });
    var feeds = {}, mix = theMix(all), sel = all.filter(function (m) { return m.sel; })[0], one = has('big') === 'sel' && sel || mix || sel || all[0];
    all.forEach(function (m) { feeds[m.output] = true; });
    var made = all.map(function (m) { return { id: m.id, name: m.name, colour: m.colour, plate: dark(m.colour), bus: !!feeds[m.name], home: feeds[m.name] && m !== mix ? m.name : m.output, sel: !!m.sel, up: eightAt >= 0 && m.id >= eightAt && m.id < eightAt + 8 }; });
    all.forEach(function (m) { var s = by[m.id] = by[m.id] || { p: -90, h: -90, at: 0, x: 0, s: 0 }; s.level = m.level <= -60 ? -90 : m.level; });
    big = one ? made[all.indexOf(one)] : null;
    tracks = made.filter(function (t) { return t !== big || one !== mix; });
    var now = JSON.stringify([tracks, big && big.id]);
    if (now !== was) { was = now; follow(); laid = false; }
    document.getElementById('bridgeNone').hidden = all.length > 0;
    start();
  }

  // ---------------------------------------------------------------- levels: a meter jumps up and falls, a needle swings
  var SCALE = [[-60, 0], [-40, 0.12], [-30, 0.24], [-20, 0.42], [-10, 0.66], [-5, 0.8], [0, 1]], HOLD = 1800, FALL = 26;
  function place(d) {
    if (d <= -60) return 0;
    for (var k = 1; k < SCALE.length; k++) if (d <= SCALE[k][0]) { var a = SCALE[k - 1], b = SCALE[k]; return a[1] + (b[1] - a[1]) * (d - a[0]) / (b[0] - a[0]); }
    return 1;
  }
  function step(dt, now) {                         // true: something still moves
    var more = false, ref = +has('ref');
    for (var id in by) {
      var s = by[id], d = s.level, to = Math.max(d, s.p - FALL * dt);
      if (to !== s.p) more = true;
      s.p = to;
      if (d >= s.h || now - s.at > HOLD) { if (s.h !== Math.max(d, to)) more = true; s.h = Math.max(d, to); s.at = now; } else more = true;
      // 300 ms to its place and a little over it, as a VU meter's
      var want = d <= -60 ? 0 : Math.min(1.6, Math.pow(10, (d + ref) / 20));
      for (var k = 0; k < 4; k++) { var h = dt / 4, w = 14; s.s += (w * w * (want - s.x) - 2 * 0.81 * w * s.s) * h; s.x += s.s * h; }
      if (still) { s.x = want; s.s = 0; }
      if (Math.abs(want - s.x) > 0.001 || Math.abs(s.s) > 0.01) more = true;
    }
    return more;
  }

  // ---------------------------------------------------------------- what it is drawn with
  function font(size, bold, tight) { return (bold ? '600 ' : '400 ') + size + 'px ' + (tight ? theme.tight : theme.face); }
  function round(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
  function tone(f) {
    if (f > 0.9) return '#ff4b3a';
    if (f <= 0.76) return green;
    var c = Look.rgbOf(green);
    return c[0] > 150 && c[1] > c[0] * 0.45 && c[2] < c[1] * 0.75 ? '#ff8a2c' : '#ffc53d';      // (orange over a yellow or an amber of yours)
  }
  function lighter(hex, f) { return Look.hexOf(Look.mix(Look.rgbOf(hex), [255, 255, 255], f)); }
  function sheet(w, h, draw) { var s = document.createElement('canvas'); s.width = Math.max(1, Math.round(w * D)); s.height = Math.max(1, Math.round(h * D)); var g = s.getContext('2d'); g.scale(s.width / w, s.height / h); draw(g); return s; }
  var kept = {};                                   // pictures: ladders, bars and faces, by their size
  function picture(key, make) { return kept[key] || (kept[key] = make()); }
  // a meter for one side, lit and dark; upright from the bottom, or flat from the left
  function meterOf(w, h, flat, plasma) {
    var long = flat ? w : h, wide = flat ? h : w, one = Math.max(4, Math.min(8, Math.round(long / 48))), n = Math.floor(long / one);
    return picture(['m', w, h, flat, plasma, green, D].join('/'), function () {
      function draw(lit) {
        return sheet(w, h, function (g) {
          function bar(a, b, wa, wb) { if (flat) g.fillRect(a, wa, b - a, wb - wa); else g.fillRect(wa, h - b, wb - wa, b - a); }
          if (!plasma || !lit) { g.fillStyle = plasma ? '#131416' : '#000'; if (plasma) g.fillRect(0, 0, w, h); }
          if (plasma && lit) [[0, 0.76], [0.76, 0.9], [0.9, 1]].forEach(function (p) {
            var c = tone(p[0] + 0.01), G = flat ? g.createLinearGradient(0, 0, 0, h) : g.createLinearGradient(0, 0, w, 0);
            G.addColorStop(0, c); G.addColorStop(0.5, lighter(c, wide > 20 ? 0.4 : 0.68)); G.addColorStop(1, c); g.fillStyle = G; bar(p[0] * long, p[1] * long, 0, wide);
          });
          else if (!plasma) for (var k = 0; k < n; k++) { g.fillStyle = lit ? tone(k / (n - 1)) : '#1b1d1f'; bar(k * one, (k + 1) * one - 1.5, 0, wide); }
        });
      }
      return { lit: draw(true), dark: draw(false), one: plasma ? 0 : one, n: n };
    });
  }
  function paintMeter(it, s) {                     // it: { x, y, w, h, flat, side, pic }
    var P = it.pic, long = it.flat ? it.w : it.h, v = place(s.p) * long, h = place(s.h) * long;
    if (P.one) { v = Math.round(v / P.one) * P.one; h = Math.min(P.n, Math.max(0, Math.round(h / P.one))) * P.one; } else { v = Math.round(v * D) / D; h = Math.round(h * D) / D; }
    var key = v + '/' + h;
    if (it.key === key) return;
    it.key = key;
    function part(pic, a, b) {
      if (b <= a) return;
      if (it.flat) L.drawImage(pic, a * D, 0, (b - a) * D, pic.height, it.x + a, it.y, b - a, it.h);
      else L.drawImage(pic, 0, (long - b) * D, pic.width, (b - a) * D, it.x, it.y + long - b, it.w, b - a);
    }
    L.clearRect(it.x, it.y, it.w, it.h);
    part(P.dark, v, long); part(P.lit, 0, v);
    var mark = P.one || 2;
    if (h > mark && h > v) part(P.lit, h - mark, h);
  }
  // VU: from -20 to +3, by how far a needle goes with the voltage. 0 is at the level Options says
  var MARKS = [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3], FULL = Math.pow(10, 3 / 20);
  function lean(x) { return -0.82 + 1.64 * Math.max(-0.02, Math.min(1.04, x / FULL)); }
  function geo(w, h) { var q = Math.min(h, w * 0.6); return { q: q, cx: w / 2, cy: h / 2 + q * 0.66, r: q * 0.86 }; }
  function faceOf(w, h) {
    var kind = has('face');
    return picture(['f', w, h, kind, theme.face, D].join('/'), function () { return sheet(w, h, function (g) {
      var warm = kind === 'warm', ink = warm ? '#23180c' : '#e9ebee', red = warm ? '#b3261a' : '#ff5a45', o = geo(w, h), large = w > 260, f = Math.max(9, Math.min(17, o.q * 0.093)), G;
      function at(a, k) { return [o.cx + Math.sin(a) * k, o.cy - Math.cos(a) * k]; }
      if (warm) { G = g.createRadialGradient(o.cx, h * 1.05, h * 0.1, o.cx, h * 0.75, w * 0.72); G.addColorStop(0, '#fff3cf'); G.addColorStop(0.55, '#f6d894'); G.addColorStop(1, '#c98f3f'); }
      else { G = g.createLinearGradient(0, 0, 0, h); G.addColorStop(0, '#0d0e10'); G.addColorStop(1, '#1c1e22'); }
      g.fillStyle = G; g.fillRect(0, 0, w, h);
      g.lineWidth = large ? 2 : 1.3; g.strokeStyle = ink; g.beginPath(); g.arc(o.cx, o.cy, o.r, lean(0) - Math.PI / 2, lean(1) - Math.PI / 2); g.stroke();
      g.lineWidth = large ? 6 : 4; g.strokeStyle = red; g.beginPath(); g.arc(o.cx, o.cy, o.r + (large ? 2 : 1.3), lean(1) - Math.PI / 2, lean(FULL) - Math.PI / 2); g.stroke();
      g.font = font(f, true, true); g.textAlign = 'center';
      MARKS.forEach(function (v) {
        var a = lean(Math.pow(10, v / 20)), p = at(a, o.r), e = at(a, o.r + o.q * 0.055), l = at(a, o.r + o.q * 0.085);
        g.strokeStyle = g.fillStyle = v > 0 ? red : ink; g.lineWidth = large ? 2 : 1.2; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(e[0], e[1]); g.stroke();
        if (large || [-20, -10, -5, -3, 0, 3].indexOf(v) >= 0) g.fillText(String(Math.abs(v)), l[0], l[1]);
      });
      g.fillStyle = ink; g.font = font(f * 1.35, true); g.fillText('VU', o.cx, h / 2 + o.q * 0.18);
      G = g.createLinearGradient(0, 0, 0, h * 0.5); G.addColorStop(0, 'rgba(255,255,255,' + (warm ? 0.28 : 0.09) + ')'); G.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = G; g.fillRect(0, 0, w, h * 0.5);
    }); });
  }
  function paintVu(it, s) {
    var x = s.x, hot = s.h > -1, a = Math.round(lean(x) * 400) / 400, key = a + '/' + hot, warm = has('face') === 'warm', w = it.w, h = it.h, large = w > 260;
    if (it.key === key) return;
    it.key = key;
    var o = geo(w, h), r = o.q * 0.93, c = large ? 22 : 13;
    L.save(); L.translate(it.x, it.y); round(L, 0, 0, w, h, 6); L.clip();
    L.drawImage(it.pic, 0, 0, w, h);
    L.strokeStyle = 'rgba(0,0,0,.28)'; L.lineWidth = large ? 3 : 2; L.beginPath(); L.moveTo(o.cx + 4, o.cy + 5); L.lineTo(o.cx + 4 + Math.sin(a) * r, o.cy + 5 - Math.cos(a) * r); L.stroke();
    L.strokeStyle = warm ? '#16100a' : '#ff9f43'; L.lineWidth = large ? 2.4 : 1.6; L.beginPath(); L.moveTo(o.cx, o.cy); L.lineTo(o.cx + Math.sin(a) * r, o.cy - Math.cos(a) * r); L.stroke();
    L.beginPath(); L.arc(w - c, h - c + 1, large ? 6 : 4, 0, 7); L.fillStyle = hot ? '#ff3b2b' : warm ? '#8a5a33' : '#3a2522'; if (hot) { L.shadowColor = '#ff3b2b'; L.shadowBlur = 12 * D; } L.fill(); L.shadowBlur = 0;
    if (it.tag) { L.fillStyle = warm ? '#23180c' : '#c9ccd2'; L.font = font(large ? 17 : 11, true); L.textAlign = 'left'; L.fillText(it.tag, large ? 16 : 9, h - (large ? 13 : 8)); }
    L.restore();
  }
  function paintNumber(it, s) {
    var d = Math.round(s.h * 10) / 10, t = d < -58 ? '\u2212\u221e' : (d < 0 ? '\u2212' : '') + Math.abs(d).toFixed(1);
    if (it.key === t) return;
    it.key = t;
    L.clearRect(it.x, it.y, it.w, it.h);
    L.fillStyle = d > -1 ? theme.over : d > -10 ? theme.loud : theme.quiet; L.font = font(it.size, true, it.size < 14); L.textAlign = it.right ? 'right' : 'center'; L.textBaseline = 'middle';
    L.fillText(t, it.right ? it.x + it.w - 1 : it.x + it.w / 2, it.y + it.h / 2 + 1); L.textBaseline = 'alphabetic';
  }
  // ---------------------------------------------------------------- where everything goes
  function plate(t, x, y, w, h, size) {            // a name on its track's color; on two lines, or upright, where it doesn't fit
    B.fillStyle = t.plate; round(B, x, y, w, h, 4); B.fill();
    if (t.sel) { B.strokeStyle = theme.sel; B.lineWidth = 2; round(B, x + 1, y + 1, w - 2, h - 2, 3); B.stroke(); }
    B.fillStyle = '#fff'; B.font = font(size, true, w < 90); B.textAlign = 'center'; B.textBaseline = 'middle';
    var n = t.name, wide = function (s) { return B.measureText(s).width; }, lines = [n];
    if (w < 34) {
      B.save(); round(B, x, y, w, h, 4); B.clip(); B.translate(x + w / 2 + 1, y + h - 5); B.rotate(-Math.PI / 2); B.textAlign = 'left'; B.fillText(n, 0, 0); B.restore();
    } else {
      if (wide(n) > w - 8 && h > size * 2 + 6) {
        var S = n.split(' '), best = 1e9;
        for (var k = 1; k < S.length; k++) { var a = S.slice(0, k).join(' '), b = S.slice(k).join(' '), m = Math.max(wide(a), wide(b)); if (m < best) { best = m; lines = [a, b]; } }
      }
      while (size > 10 && Math.max.apply(null, lines.map(wide)) > (w - 5) * 1.15) B.font = font(size -= 0.5, true, w < 90);
      lines.forEach(function (s, k) { while (s.length > 2 && wide(s) > (w - 5) * 1.22) s = s.slice(0, s.charAt(s.length - 1) === '\u2026' ? -2 : -1) + '\u2026'; B.fillText(s, x + w / 2, y + h / 2 + (k - (lines.length - 1) / 2) * (size + 1) + 1, w - 6); });
    }
    B.textBaseline = 'alphabetic';
  }
  function well(x, y, w, h) { B.fillStyle = '#0b0c0d'; round(B, x, y, w, h, 4); B.fill(); }
  function card(x, y, w, h) { B.fillStyle = theme.card; round(B, x, y, w, h, 7); B.fill(); }
  function onEight(t, x, y, w) { if (t.up) { B.fillStyle = theme.accent; B.fillRect(x, y, w, 3); } }      // it is on the UF8
  function meterAt(t, x, y, w, h, flat) { items.push({ kind: 'meter', id: t.id, x: x, y: y, w: w, h: h, flat: !!flat, pic: meterOf(w, h, !!flat, has('kind') === 'plasma') }); }
  function vuAt(t, x, y, w, h, tag) { items.push({ kind: 'vu', id: t.id, x: x, y: y, w: w, h: h, tag: tag, pic: faceOf(w, h) }); }
  function numberAt(t, x, y, w, h, size) { items.push({ kind: 'number', id: t.id, x: x, y: y, w: w, h: h, size: size }); }
  function cell(t, x, y, w, h) { cells.push({ id: t.id, x: x, y: y, w: w, h: h }); }
  var R = Math.round;

  function rise() {
    var left = 34, pad = 8, side = big ? R(Math.min(240, W * 0.16)) : 0, room = W - side - left - (side ? 14 : pad), gaps = 0, n = tracks.length;
    for (var i = 1; i < n; i++) if (tracks[i].home !== tracks[i - 1].home) gaps++;
    var gap = Math.min(10, room / Math.max(1, n) / 4), cw = Math.min(110, Math.max(24, (room - gaps * gap) / Math.max(1, n))), foot = cw < 38 ? 92 : 44, py = H - foot - 8, my = 24, mh = Math.max(80, py - 30 - my), x = left;
    most = Math.max(0, n * cw + gaps * gap - room); off = Math.min(off, most);
    [0, -5, -10, -20, -30, -40].forEach(function (d) { var y = R(my + mh * (1 - place(d))); B.fillStyle = theme.line; B.fillRect(left, y, Math.min(room, n * cw + gaps * gap), 1); B.fillStyle = theme.mark; B.font = font(12, false, true); B.textAlign = 'right'; B.fillText(d ? '\u2212' + -d : '0', left - 7, y + 4); });
    tracks.forEach(function (t, i) {
      if (i && t.home !== tracks[i - 1].home) x += gap;
      var a = R(x - off) + 1, w = R(x - off + cw) - a - 1, mw = Math.max(9, Math.min(34, Math.floor(w * 0.45))), c = a + Math.floor(w / 2);
      x += cw;
      if (a < left - 1 || a + w > left + room + 1) return;
      well(a, my - 10, w, mh + 20);
      if (t.bus) { B.strokeStyle = Look.seen(Look.hexOf(t.colour), 3); B.lineWidth = 1.5; round(B, a + 0.75, my - 9.25, w - 1.5, mh + 18.5, 4); B.stroke(); }
      onEight(t, a, 4, w);
      meterAt(t, c - Math.floor(mw / 2), my, mw, mh);
      numberAt(t, a, py - 19, w, 16, Math.min(12.5, w * 0.36));
      plate(t, a, py, w, foot, cw < 38 ? 11.5 : 12.5);
      cell(t, a, 0, w, H);
    });
    if (!big) return;
    var px = W - side, pw = side - 8, mw = R(Math.min(80, pw * 0.38)), top = 14;
    card(px, top, pw, H - top - 8);
    well(px + (pw - mw) / 2 - 10, top + 40, mw + 20, H - top - 120);
    numberAt(big, px + 10, top + 6, pw - 20, 28, 20);
    meterAt(big, R(px + (pw - mw) / 2), top + 50, mw, H - top - 140);
    plate(big, px + 10, H - 56, pw - 20, 40, 17); cell(big, px, 0, pw, H);
  }

  function vu() {
    var side = big ? R(Math.min(480, W * 0.28)) : 0, x0 = 10, y0 = 10, gap = 10, aw = W - side - x0, ah = H - y0, n = tracks.length, best = null;
    for (var c = 1; c <= Math.max(1, n); c++) {    // as many to a row as makes them largest
      var r = Math.ceil(n / c), w = aw / c - gap, h = Math.min(ah / r - gap, w * 0.9), size = Math.min(w, h / 0.9);
      if (!best || size > best.size) best = { c: c, r: r, size: size, w: w, h: h };
    }
    if (best.w < 118) { best.c = Math.max(1, Math.floor(aw / 128)); best.r = Math.ceil(n / best.c); best.w = aw / best.c - gap; best.h = best.w * 0.9; }
    var cw = best.w, ch = Math.max(90, best.h), ph = ch < 120 ? 20 : 26;
    most = Math.max(0, best.r * (ch + gap) - ah); off = Math.min(off, most);
    tracks.forEach(function (t, i) {
      var x = R(x0 + (i % best.c) * (cw + gap)), y = R(y0 + Math.floor(i / best.c) * (ch + gap) - off), w = R(cw), h = R(ch), vh = h - ph - 15, num = Math.min(54, R(w * 0.3));
      if (y < 0 || y + h > H) return;
      card(x, y, w, h);
      if (t.bus) { B.strokeStyle = Look.seen(Look.hexOf(t.colour), 3); B.lineWidth = 2; round(B, x + 1, y + 1, w - 2, h - 2, 6); B.stroke(); }
      onEight(t, x + 6, y - 5, w - 12);
      vuAt(t, x + 5, y + 5, w - 10, vh);
      plate(t, x + 5, y + h - ph - 5, w - num - 12, ph, ph < 24 ? 12 : 14);
      numberAt(t, x + w - num - 6, y + h - ph - 5, num, ph, ph < 24 ? 12 : 14);
      cell(t, x, y, w, h);
    });
    if (!big) return;
    var px = W - side, pw = side - 10, bh = R(Math.min((pw - 20) * 0.62, H - 110));
    card(px, y0, pw, Math.min(H - y0 - 10, bh + 66));
    vuAt(big, px + 10, y0 + 10, pw - 20, bh);
    plate(big, px + 10, y0 + bh + 20, pw - 104, 36, 17); numberAt(big, px + pw - 88, y0 + bh + 20, 78, 36, 22); cell(big, px, 0, pw, bh + 80);
  }

  function lay() {
    laid = true;
    var r = box.getBoundingClientRect(), st = getComputedStyle(box), v = function (n) { return st.getPropertyValue(n).trim(); }, d = window.devicePixelRatio || 1;
    var own = read('mixer.view').meterCol; green = own && own[0] === '#' ? own : '#3fbf5f';      // the Mixer's meter color
    W = Math.floor(r.width); H = Math.floor(r.height);
    items = []; cells = [];
    if (W < 50 || H < 50) return;
    if (d !== D) { D = d; kept = {}; }
    theme = { face: st.fontFamily, tight: v('--font-tight') || st.fontFamily, card: v('--mb-card'), mark: v('--mb-mark'), line: v('--mb-line'), over: v('--mb-over'), loud: v('--mb-loud'), quiet: v('--mb-quiet'), sel: v('--mb-sel'), accent: v('--sel') };
    [base, live].forEach(function (c) { var w = Math.round(W * D), h = Math.round(H * D); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; c.style.width = W + 'px'; c.style.height = H + 'px'; } });
    [B, L].forEach(function (g) { g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); });
    if (Object.keys(kept).length > 60) kept = {};
    ({ rise: rise, vu: vu })[has('tab') === 'vu' ? 'vu' : 'rise']();
  }
  var seen = null;
  function follow() {                              // the selected track stays in sight, where they don't all fit
    var t = tracks.filter(function (t) { return t.sel; })[0];
    if (!most || !t || t.id === seen) { seen = t && t.id; return; }
    seen = t.id; lay();
    if (cells.some(function (c) { return c.id === t.id; })) return;
    off = R(most * tracks.indexOf(t) / Math.max(1, tracks.length - 1));
  }

  // ---------------------------------------------------------------- the pictures, thirty a second while something moves
  var going = 0, last = 0, beat = 0;
  function again() { laid = false; start(); }
  function start() { if (!going) going = requestAnimationFrame(frame); }
  function frame(t) {
    going = 0;
    var b = Math.floor(t / 33.3);
    if (b === beat) { start(); return; }
    beat = b;
    var more = step(Math.min(0.1, Math.max(0, (t - last) / 1000)), t);
    last = t;
    if (!laid) lay();
    items.forEach(function (it) {
      var s = by[it.id];
      if (it.kind === 'meter') paintMeter(it, s); else if (it.kind === 'vu') paintVu(it, s); else paintNumber(it, s);
    });
    if (more) start();
  }

  // ---------------------------------------------------------------- the pointer: a click selects the track in Cubase
  function post(action, body) {
    return fetch(BRIDGE + '/mixer/' + action, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body || {}) }).catch(function () { });
  }
  function at(e) { var r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return cells.filter(function (c) { return x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h; })[0]; }
  box.addEventListener('click', function (e) { var c = at(e); if (c) post('set', { strip: c.id, field: 12, value: 1 }); });
  box.addEventListener('mousemove', function (e) { var c = at(e), n = c && strips[c.id] ? strips[c.id].name : ''; box.style.cursor = c ? 'pointer' : ''; if (box.title !== n) box.title = n; });
  box.addEventListener('wheel', function (e) {
    if (!most) return;
    e.preventDefault();
    var to = Math.max(0, Math.min(most, off + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY)));
    if (to !== off) { off = to; again(); }
  }, { passive: false });
  if (window.ResizeObserver) new ResizeObserver(again).observe(box);
  new MutationObserver(function () { kept = {}; again(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-letters', 'style'] });
  window.addEventListener('storage', function () { set = read('bridge.view'); kept = {}; controls(); again(); });

  // ---------------------------------------------------------------- connection
  var offline = document.getElementById('offline'), es = null;
  function online(on) {
    SSLBar.running(on);
    offline.hidden = on;
    if (!on) { for (var id in by) by[id].level = -90; start(); }
  }
  function connect() {
    try { es = new EventSource(BRIDGE + '/events'); } catch (e) { online(false); return; }
    es.onmessage = function (ev) {
      var state; try { state = JSON.parse(ev.data); } catch (e) { return; }
      online(true);
      if (state.bridge) SSLBar.version(state.bridge.version);
      if (state.mixer) update(state.mixer);
    };
    es.onerror = function () { online(false); if (es.readyState === 2) setTimeout(connect, 2000); };      // 2: given up
  }
  function opened() { post('open', { from: 0, many: 48 }); }      // the script sends names and levels while a page says so
  setInterval(opened, 2000);
  controls();
  opened();
  connect();
})();
