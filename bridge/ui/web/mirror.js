// On-screen mirror of the UF8, UF1 and UC1, drawn from the bridge's live state
// (http://127.0.0.1:8760/events). Display only: nothing here sends to the controllers.
//
// Layouts follow the panel drawings in SSL's user guides (UF8 Rev11 p14, UF1 Rev4 p16,
// UC1 Rev12 p15; LCD layouts UF8 p174, UF1 p159-160), measured off the page and scaled so
// every unit is 266 mm deep: UF8 431 mm, UF1 205 mm, UC1 300 mm wide, as the real ones.
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var BRIDGE = location.port === '8760' ? '' : 'http://127.0.0.1:8760';
  var IN_APP = location.port !== '8760' && location.protocol === 'http:';
  // session playback (?session=<name>) and frame-by-frame video export (?render=1, tools/session_video.py)
  var QS = new URLSearchParams(location.search);
  var PLAY_NAME = QS.get('session'), RENDER = QS.get('render') === '1';
  if (RENDER) IN_APP = false;
  var SBASE = (location.port === '8760' || RENDER || IN_APP) ? '' : BRIDGE;   // where session files are served
  var PLAY = null;                               // the session being played back
  function nowSec() { return PLAY ? PLAY.clock : Date.now() / 1000; }
  var H = 720;                                   // every panel is drawn 720 units tall (266 mm)
  var MIN_FONT = 6;                              // no text smaller than this (panel units)
  var LABEL_FONT = 8.5;                          // every printed panel label (UF8's 7.5 + 1)
  var LCD_GREEN = '#c8f03c';                     // the UF1's timecode and EQ graph colour

  // UF8 / UF1 colour-bar palette (index -> colour as the panel shows it)
  var PALETTE = { 1: '#b8bcff', 2: '#ff2020', 3: '#20e040', 4: '#2040ff', 5: '#10e0f0', 6: '#c020ff',
                  7: '#ffe000', 8: '#ff8a00', 9: '#5020ff', 10: '#a0ffa0', 11: '#c080ff', 12: '#9c9eff' };

  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function setText(node, s) { if (node.textContent !== s) node.textContent = s; }
  function rgb(c) { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }
  function lit(c) { return c && (c[0] + c[1] + c[2]) > 24; }
  function bright(c) { return c && (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) > 140; }
  function darkBar(hex) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return 0.3 * r + 0.59 * g + 0.11 * b < 110;
  }

  // ------------------------------------------------------------ panel and parts
  // Every builder works in the coordinates of SSL's drawing (pixels of the page at 110 dpi);
  // the panel converts: X(x), Y(y), S(length).

  function panel(name, x0, y0, w, h, face) {
    var k = H / h, W = Math.round(w * k);
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, 'data-name': name });
    var defs = el('defs', {}, svg);
    var g = el('linearGradient', { id: 'face' + name, x1: 0, y1: 0, x2: 0.2, y2: 1 }, defs);
    el('stop', { offset: 0, 'stop-color': face || '#3a3c40' }, g);
    el('stop', { offset: 1, 'stop-color': '#232427' }, g);
    var c = el('radialGradient', { id: 'cap' + name, cx: '38%', cy: '32%', r: '75%' }, defs);
    el('stop', { offset: 0, 'stop-color': '#4a4c51' }, c);
    el('stop', { offset: 1, 'stop-color': '#08090a' }, c);
    el('rect', { x: 2, y: 2, width: W - 4, height: H - 4, rx: 10, fill: 'url(#face' + name + ')',
                 stroke: '#55575c', 'stroke-width': 2 }, svg);
    var p = { svg: svg, w: W, name: name, ups: [], k: k,
              X: function (x) { return (x - x0) * k; }, Y: function (y) { return (y - y0) * k; },
              S: function (s) { return s * k; } };
    p.text = function (x, y, size, s, attrs) {
      var a = { x: p.X(x), y: p.Y(y), 'font-size': Math.max(MIN_FONT, p.S(size)).toFixed(2), fill: '#d8dade', class: 'lbl', 'text-anchor': 'middle' };
      for (var kk in (attrs || {})) a[kk] = attrs[kk];
      var t = el('text', a, svg);
      if (s !== undefined) t.textContent = s;
      return t;
    };
    // a label printed on the panel: always LABEL_FONT, whichever unit
    p.label = function (x, y, size, s, attrs) {
      var t = p.text(x, y, size, s, attrs);
      t.setAttribute('font-size', String(LABEL_FONT));
      return t;
    };
    // the baseline of a label under a key whose bottom edge is at y (the same gap everywhere)
    p.below = function (y) { return y + (LABEL_FONT + 2.5) / k; };
    p.rect = function (x, y, w, h, attrs) {
      var a = { x: p.X(x), y: p.Y(y), width: p.S(w), height: p.S(h) };
      for (var kk in (attrs || {})) a[kk] = attrs[kk];
      return el('rect', a, svg);
    };
    p.circle = function (x, y, r, attrs) {
      var a = { cx: p.X(x), cy: p.Y(y), r: p.S(r) };
      for (var kk in (attrs || {})) a[kk] = attrs[kk];
      return el('circle', a, svg);
    };
    p.line = function (x1, y1, x2, y2, attrs) {
      var a = { x1: p.X(x1), y1: p.Y(y1), x2: p.X(x2), y2: p.Y(y2), stroke: '#8a8d93', 'stroke-width': p.S(0.8) };
      for (var kk in (attrs || {})) a[kk] = attrs[kk];
      return el('line', a, svg);
    };
    return p;
  }

  // a key centred on (x, y): lit in its lamp's colour; outlined while held.
  // o: { w, h, label (printed below), icon (on the cap), labelSize, light (a white cap) }
  // key icons that no character draws well (24 x 24 paths; the same in faces.js)
  var ICON_PATHS = {
    cycle: 'M17 3.5l3.5 3.5-3.5 3.5M20.5 7H8a4 4 0 0 0-4 4v1M7 20.5L3.5 17 7 13.5M3.5 17H16a4 4 0 0 0 4-4v-1',
    click: 'M8.5 3.5h7L19 20.5H5zM6.2 15h11.6M12 15L16.5 5.5'
  };
  function key(p, x, y, o, lampOf, pressName) {
    var w = o.w || 15, h = o.h || w;
    var r = p.rect(x - w / 2, y - h / 2, w, h, { rx: p.S(o.round ? h / 2 : 1.6),
      fill: o.light ? '#d9dadc' : '#1c1d20', stroke: o.light ? '#9a9ca0' : '#4a4c51', 'stroke-width': 1 });
    var icon = null;
    if (ICON_PATHS[o.icon]) {                     // a drawn icon (cycle, metronome), stroked
      var sc = p.S(w * 0.72 / 24);
      icon = el('path', { d: ICON_PATHS[o.icon], fill: 'none', stroke: '#9a9da3', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
                          transform: 'translate(' + (p.X(x) - 12 * sc) + ' ' + (p.Y(y) - 12 * sc) + ') scale(' + sc + ')' }, p.svg);
      icon.isPath = true;
    } else if (o.icon) icon = p.text(x, y + (o.iconSize || 7) * 0.36, o.iconSize || 7, o.icon, { fill: o.light ? '#222' : '#9a9da3' });
    if (o.label) p.label(x, p.below(y + h / 2), 0, o.label, { fill: '#c8cacd' });
    p.ups.push(function (st) {
      var c = lampOf ? lampOf(st) : null, on = lit(c);
      if (!o.light) r.setAttribute('fill', on ? rgb(c) : '#1c1d20');
      if (icon && !o.light) icon.setAttribute(icon.isPath ? 'stroke' : 'fill', on ? (bright(c) ? '#111' : '#f2f2f2') : '#9a9da3');
      var held = st.pressed && pressName && st.pressed.indexOf(pressName) >= 0;
      r.setAttribute('stroke', held ? '#ffffff' : (o.light ? '#9a9ca0' : '#4a4c51'));
      r.setAttribute('stroke-width', held ? 3 : 1);
    });
    return r;
  }

  // a knob cap; o: { r, colour (cap colour), arc (an outer ring line), turnedOf }
  function knob(p, x, y, o) {
    var r = o.r || 12;
    if (o.arc) {
      var rr = p.S(o.arc), cx = p.X(x), cy = p.Y(y);
      var a0 = 225 * Math.PI / 180, a1 = -45 * Math.PI / 180;
      el('path', { d: 'M' + (cx + rr * Math.sin(-2.36)) + ' ' + (cy - rr * Math.cos(-2.36)) +
                      ' A' + rr + ' ' + rr + ' 0 1 1 ' + (cx + rr * Math.sin(2.36)) + ' ' + (cy - rr * Math.cos(2.36)),
                   fill: 'none', stroke: '#9a9da3', 'stroke-width': p.S(0.8) }, p.svg);
    }
    p.circle(x, y + r * 0.08, r * 1.08, { fill: '#050506' });
    var cap = p.circle(x, y, r, { fill: o.colour || 'url(#cap' + p.name + ')', stroke: '#6a6c72', 'stroke-width': 1 });
    if (o.colour) p.circle(x - r * 0.25, y - r * 0.3, r * 0.45, { fill: '#ffffff', opacity: 0.18 });
    // the pointer shows the control's value (posOf 0..1, -135..+135 degrees); encoders with no
    // value (CHANNEL, jog, the UC1's scroll knobs) have none
    if (!o.noMark && o.posOf) {
      var mark = p.line(x, y - r * 0.92, x, y - r * 0.5, { stroke: '#e8e8e8', 'stroke-width': p.S(Math.max(1, r * 0.12)), 'stroke-linecap': 'round' });
      p.ups.push(function (st) {
        var v = o.posOf(st);
        if (v === null || v === undefined || isNaN(v)) { mark.setAttribute('opacity', 0); return; }
        mark.setAttribute('opacity', 1);
        mark.setAttribute('transform', 'rotate(' + (-135 + 270 * Math.max(0, Math.min(1, v))).toFixed(1) + ' ' + p.X(x) + ' ' + p.Y(y) + ')');
      });
    }
    if (o.turnedOf) p.ups.push(function (st) {
      var t = o.turnedOf(st), fresh = t && (nowSec() - t) < 0.35;
      cap.setAttribute('stroke', fresh ? '#ffffff' : '#6a6c72');
      cap.setAttribute('stroke-width', fresh ? 3 : 1);
    });
  }

  // a UC1 LED ring: n dots on a 270 degree arc round (x, y)
  function ring(p, x, y, rad, n, levelsOf, colour) {
    var dots = [];
    for (var i = 0; i < n; i++) {
      var a = (-135 + 270 * i / (n - 1)) * Math.PI / 180;
      dots.push(p.circle(x + rad * Math.sin(a), y - rad * Math.cos(a), 1.35, { fill: '#3a2a18' }));
    }
    p.ups.push(function (st) {
      var lv = levelsOf(st) || [];
      for (var i = 0; i < n; i++) {
        var v = lv[i] || 0;
        dots[i].setAttribute('fill', v > 0.02 ? colour : '#3a2a18');
        dots[i].setAttribute('opacity', v > 0.02 ? (0.35 + 0.65 * v).toFixed(2) : 0.8);
      }
    });
  }

  // fader: slot, scale and cap. capW / capH in drawing units; travel = cap centre top..bottom
  function fader(p, x, slotTop, slotBottom, top, bottom, capW, capH, posOf, touchedOf) {
    p.rect(x - 1.6, slotTop, 3.2, slotBottom - slotTop, { rx: p.S(1.6), fill: '#060607', stroke: '#45474c' });
    var cap = el('g', {}, p.svg);
    var w = p.S(capW), h = p.S(capH), cx = p.X(x);
    var body = el('rect', { x: cx - w / 2, y: -h / 2, width: w, height: h, rx: p.S(1.5), fill: '#2b2c30', stroke: '#76787e' }, cap);
    for (var i = 1; i < 8; i++) {
      var yy = -h / 2 + h * i / 8;
      el('line', { x1: cx - w / 2 + 2, y1: yy, x2: cx + w / 2 - 2, y2: yy, stroke: i === 4 ? '#f2f2f2' : '#45474c',
                   'stroke-width': i === 4 ? 2 : 1 }, cap);
    }
    var place = function (v) { cap.setAttribute('transform', 'translate(0,' + p.Y(bottom - (bottom - top) * v).toFixed(1) + ')'); };
    place(0);                                   // at the bottom until the bridge says otherwise (not stopped at the top)
    p.ups.push(function (st) {
      var v = Math.max(0, Math.min(1, posOf(st) || 0));
      place(v);
      var t = touchedOf && touchedOf(st);
      body.setAttribute('stroke', t ? '#ffffff' : '#76787e');
      body.setAttribute('stroke-width', t ? 2.5 : 1);
    });
  }
  function faderScale(p, x, marks) {           // marks: [[label, y], ...]
    marks.forEach(function (m) {
      p.circle(x, m[1], 0.7, { fill: '#c8cacd' });
      var t = p.label(x + 2.2, m[1] + 2.6 / p.k, 0, m[0], { 'text-anchor': 'start', fill: '#c8cacd' });
      if (m[0] === '\u221e') { t.setAttribute('font-size', String(LABEL_FONT * 1.45)); t.setAttribute('y', p.Y(m[1]) + 3.4); }
    });
  }

  // an LCD segment meter: n cells bottom..top; levelOf 0..max; vertical
  function segMeter(p, x, top, bottom, w, n, max, levelOf, peakOf, colours) {
    var cells = [], gap = (bottom - top) / n;
    for (var i = 0; i < n; i++)
      cells.push(p.rect(x, bottom - gap * (i + 1) + gap * 0.18, w, gap * 0.64, { fill: '#161718' }));
    p.ups.push(function (st) {
      var v = Math.round(Math.max(0, Math.min(max, levelOf(st) || 0)) / max * n);
      var pk = peakOf ? Math.round(Math.max(0, Math.min(max, peakOf(st) || 0)) / max * n) : 0;
      for (var i = 0; i < n; i++) {
        var on = i < v || (pk && i === pk - 1);
        cells[i].setAttribute('fill', on ? (colours ? colours(i, n) : '#f08a1c') : '#161718');
      }
    });
  }

  // horizontal V-Pot readout bar on an LCD. modeOf: 1 pointer, 2 fill from left,
  // 8 fill from right, 9 fill centre to right, 3 none (the UF8's codes); posOf 0..100
  function readoutBar(p, x, y, w, h, posOf, modeOf) {
    p.rect(x, y, w, h, { fill: '#0d0e0f', stroke: '#3a3c40', 'stroke-width': 0.6 });
    var f = p.rect(x, y, 0, h, { fill: '#e8e8e8' });
    p.ups.push(function (st) {
      var m = modeOf(st), pos = Math.max(0, Math.min(100, posOf(st) || 0)) / 100, a = 0, b = 0;
      if (m === 3) { a = b = 0; }
      else if (m === 2) { a = 0; b = pos; }
      else if (m === 8) { a = pos; b = 1; }
      else if (m === 9) { a = Math.min(0.5, pos); b = Math.max(0.5, pos); }
      else { a = Math.max(0, pos - 0.02); b = Math.min(1, pos + 0.02); }
      f.setAttribute('x', p.X(x + w * a).toFixed(1));
      f.setAttribute('width', p.S(w * (b - a)).toFixed(1));
    });
  }

  // the same for the UF1: pos -100..100; style 8 bipolar, 1 pointer, 3 none
  function uf1Bar(p, x, y, w, h, posOf, styleOf) {
    var m = { 8: 9, 1: 1, 3: 3 };
    readoutBar(p, x, y, w, h, function (st) {
      var s = styleOf(st), v = posOf(st) || 0;
      return s === 8 ? (v + 100) / 2 : v;
    }, function (st) { return m[styleOf(st)] || 1; });
  }

  // dynamics metering dots (UF8 LCD): 5 per column; gr byte 0x02..0x18
  function grDots(p, x, top, bottom, r, levelOf, colour) {
    var dots = [], n = 5;
    for (var i = 0; i < n; i++) dots.push(p.circle(x, bottom - (bottom - top) * (i + 0.5) / n, r, { fill: 'none', stroke: '#8a8d93', 'stroke-width': 0.6 }));
    p.ups.push(function (st) {
      var v = levelOf(st) || 0, m = v ? Math.ceil(Math.max(0, Math.min(1, (v - 2) / 22)) * n) : 0;
      for (var i = 0; i < n; i++) dots[i].setAttribute('fill', i < m ? colour : 'none');
    });
  }

  // ------------------------------------------------------------ seven-segment digits
  // cells digit cells from x0 to x0 + w (drawing units), top y, height h; textOf(st) gives the
  // text: '.' (or ':' ',') lights the point of the digit before; right-aligned.
  var SEG = { '0': 0x3f, '1': 0x06, '2': 0x5b, '3': 0x4f, '4': 0x66, '5': 0x6d, '6': 0x7d, '7': 0x07, '8': 0x7f,
              '9': 0x6f, '-': 0x40, '_': 0x08, 'A': 0x77, 'b': 0x7c, 'C': 0x39, 'c': 0x58, 'd': 0x5e, 'E': 0x79,
              'F': 0x71, 'H': 0x76, 'h': 0x74, 'L': 0x38, 'n': 0x54, 'o': 0x5c, 'P': 0x73, 'r': 0x50, 't': 0x78,
              'U': 0x3e, 'u': 0x1c, 'y': 0x6e, 'S': 0x6d, 'O': 0x3f, 'I': 0x06, 'G': 0x3d, 'J': 0x1e };
  function sevenSeg(p, x0, y, w, h, cells, on, off, textOf) {
    var cw = w / cells, dw = cw * 0.72, t = Math.max(1.2, dw * 0.16), sk = dw * 0.12, digits = [];
    function poly(pts) {
      return el('polygon', { points: pts.map(function (q) { return p.X(q[0]).toFixed(1) + ',' + p.Y(q[1]).toFixed(1); }).join(' '), fill: off }, p.svg);
    }
    for (var c = 0; c < cells; c++) {
      var L = x0 + c * cw + (cw - dw) / 2, R = L + dw, T = y, B = y + h, M = y + h / 2;
      var X = function (xx, yy) { return [xx + sk * (1 - (yy - T) / h), yy]; };     // a slight forward slant
      function hseg(yy) { return poly([X(L + t, yy), X(L + t * 1.6, yy - t / 2), X(R - t * 1.6, yy - t / 2), X(R - t, yy), X(R - t * 1.6, yy + t / 2), X(L + t * 1.6, yy + t / 2)]); }
      function vseg(xx, y1, y2) { return poly([X(xx, y1 + t * 0.6), X(xx + t / 2, y1 + t * 1.2), X(xx + t / 2, y2 - t * 1.2), X(xx, y2 - t * 0.6), X(xx - t / 2, y2 - t * 1.2), X(xx - t / 2, y1 + t * 1.2)]); }
      var segs = [hseg(T + t / 2), vseg(R - t / 2, T, M), vseg(R - t / 2, M, B), hseg(B - t / 2),
                  vseg(L + t / 2, M, B), vseg(L + t / 2, T, M), hseg(M)];
      var dp = p.circle(R + (cw - dw) * 0.28, B - t * 0.5, t * 0.6, { fill: off });
      digits.push({ segs: segs, dp: dp });
    }
    p.ups.push(function (st) {
      var txt = textOf(st) || '', list = [];
      for (var i = 0; i < txt.length; i++) {
        var ch = txt[i];
        if ((ch === '.' || ch === ':' || ch === ',') && list.length) list[list.length - 1].dp = true;
        else list.push({ ch: ch, dp: false });
      }
      list = list.slice(-cells);
      while (list.length < cells) list.unshift({ ch: ' ', dp: false });
      for (var c = 0; c < cells; c++) {
        var bits = SEG[list[c].ch] || SEG[String(list[c].ch).toUpperCase()] || 0;
        for (var k = 0; k < 7; k++) digits[c].segs[k].setAttribute('fill', bits & (1 << k) ? on : off);
        digits[c].dp.setAttribute('fill', list[c].dp ? on : off);
      }
    });
  }

  // ------------------------------------------------------------ the strip LCD (UF8 and UF1 alike)
  // SSL's UF8 layout (guide p174): top zone; number + type on the track colour; I/O meters and
  // dynamics dots on the left; track name and fader readout on the right; the parameter row;
  // the V-Pot readout bar. Sizes are fractions of the screen height so both units match.
  // get(st) -> { param, colour, number, hl, type, m1, m2, p1, p2, comp, gate, name, readout, unit,
  //              low, barPos (0..100), barMode (1 / 2 / 8 / 9 / 3) }
  function stripLcd(p, L, T, W, Hh, get) {
    function lx(f) { return L + W * f; } function ly(f) { return T + Hh * f; }
    var f = function (x) { return Hh * x; };
    p.rect(L, T, W, Hh, { fill: '#000', stroke: '#2e3034' });
    var zone = p.text(lx(0.5), ly(0.085), f(0.07), '', { 'font-weight': 700, fill: '#fff' });
    var band = p.rect(L, ly(0.105), W, Hh * 0.1, { fill: '#1a1b1d' });
    var numBg = p.rect(L + W * 0.012, ly(0.112), W * 0.2, Hh * 0.086, { fill: 'none' });
    var num = p.text(lx(0.11), ly(0.185), f(0.058), '', { 'font-weight': 700 });
    var typ = p.text(lx(0.97), ly(0.185), f(0.055), '', { 'text-anchor': 'end', 'font-weight': 700 });
    segMeter(p, lx(0.03), ly(0.28), ly(0.8), W * 0.045, 16, 31, function (st) { return get(st).m1; }, function (st) { return get(st).p1; });
    segMeter(p, lx(0.085), ly(0.28), ly(0.8), W * 0.045, 16, 31, function (st) { return get(st).m2; }, function (st) { return get(st).p2; });
    grDots(p, lx(0.205), ly(0.48), ly(0.8), f(0.017), function (st) { return get(st).comp; }, '#e0e0e0');
    grDots(p, lx(0.27), ly(0.48), ly(0.8), f(0.017), function (st) { return get(st).gate; }, '#e0e0e0');
    var name = p.text(lx(0.97), ly(0.42), f(0.105), '', { 'text-anchor': 'end', 'font-weight': 700, fill: '#fff' });
    var ro = p.text(lx(0.84), ly(0.66), f(0.092), '', { 'text-anchor': 'end', 'font-weight': 700, fill: '#fff' });
    var unit = p.text(lx(0.97), ly(0.66), f(0.052), '', { 'text-anchor': 'end', fill: '#fff' });
    p.line(L, ly(0.815), L + W, ly(0.815), { stroke: '#55575c', 'stroke-width': p.S(0.4) });
    var low = p.text(lx(0.04), ly(0.895), f(0.06), '', { 'text-anchor': 'start', fill: '#fff', 'xml:space': 'preserve', class: '' });
    readoutBar(p, L + W * 0.02, ly(0.925), W * 0.96, Hh * 0.055, function (st) { return get(st).barPos; }, function (st) { return get(st).barMode; });
    p.ups.push(function (st) {
      var s = get(st), col = s.colour;
      band.setAttribute('fill', col || '#1a1b1d');
      var ink = col && !darkBar(col) ? '#111' : '#f2f2f2';
      numBg.setAttribute('fill', s.hl ? '#f4f4f4' : 'none');
      num.setAttribute('fill', s.hl ? '#111' : (col ? ink : '#e8e8e8'));
      typ.setAttribute('fill', col ? ink : '#cfcfcf');
      setText(num, s.number || ''); setText(typ, s.type || '');
      setText(zone, s.param || ''); setText(name, s.name || '');
      setText(ro, s.readout || ''); setText(unit, s.unit || '');
      setText(low, s.low || '');
    });
  }
  function dbUnit(t) { t = (t || '').trim().toLowerCase(); return t && (/^[\d+\-.]/.test(t) || /^(inf|-oo)/.test(t)) ? 'dB' : ''; }

  // ------------------------------------------------------------ UF8 (user guide p14, p174)

  function buildUF8() {
    var p = panel('UF8', 52, 275, 785, 482);
    var lamp = function (name) { return function (st) { return st.uf8.keys[name]; }; };
    function k(name, x, y, label, o) {
      o = o || {};
      o.label = label === undefined ? name : label;
      key(p, x, y, o, lamp(name), name);
    }
    p.rect(154, 289, 587, 421, { rx: p.S(4), fill: '#17181a' });   // the dark area behind the eight strips, as on the UF8
    // LCD bezel across the strips
    p.rect(158, 322, 579, 79, { rx: p.S(2), fill: '#0b0c0d', stroke: '#45474c' });
    for (var i = 0; i < 8; i++) (function (i) {
      var dx = i * 69.8, sx = function (st) { return st.uf8.strips[i]; };
      var cx = 201.5 + dx;
      key(p, cx, 300.5, { w: 22, h: 11 }, function (st) { return sx(st).soft; }, 'SOFT ' + (i + 1) + ' STRIP');
      p.line(cx, 306, cx, 322, { stroke: '#6a6d73' });
      // LCD (p174): top zone, No + CS TYPE on the track colour, meters, dynamics, name, O/P dB,
      // parameter label + value, V-Pot readout bar
      stripLcd(p, 175 + dx, 328.5, 53.5, 65.5, function (st) {
        var s = sx(st);
        return { param: s.param, colour: PALETTE[s.colour], number: s.number, hl: s.number && (st.uf8.selMask >> i) & 1,
                 type: s.type, m1: s.meterIn, m2: s.meterOut, comp: s.comp, gate: s.gate, name: s.name,
                 readout: s.readout, unit: s.unit, low: (s.valueRaw || s.value || '').replace(/\s+$/, '') || s.lower || '',
                 barPos: s.ring, barMode: s.ringMode };
      });
      // V-Pot: no LEDs on the UF8 (its readout bar is on the LCD)
      p.line(cx, 401, cx, 418, { stroke: '#6a6d73' });
      knob(p, cx, 434, { r: 12, arc: 16, turnedOf: function (st) { return sx(st).pot; },
                         posOf: function (st) { var s = sx(st); return s.ringMode === 3 || s.ring > 100 ? null : s.ring / 100; } });
      p.label(cx, 456, 4.6, String(i + 1), { fill: '#c8cacd' });
      key(p, 178 + dx, 485, { label: 'SOLO' }, function (st) { return sx(st).solo; }, 'SOLO ' + (i + 1));
      key(p, 178 + dx, 515.5, { label: 'CUT' }, function (st) { return sx(st).cut; }, 'CUT ' + (i + 1));
      key(p, 178 + dx, 544.5, { label: 'SEL' }, function (st) { return sx(st).sel; }, 'SEL ' + (i + 1));
      p.circle(208 + dx, 482, 3, { fill: 'none', stroke: '#8a8d93' });
      p.circle(208 + dx, 699, 3, { fill: 'none', stroke: '#8a8d93' });
      faderScale(p, 222.5 + dx, [['12', 500.5], ['6', 519], ['0', 536.5], ['5', 555], ['10', 572.5], ['20', 598.5],
                                 ['30', 619], ['40', 638.5], ['60', 657], ['\u221e', 671.5]]);
      fader(p, 208 + dx, 487.5, 685, 500.5, 671.5, 19.5, 46, function (st) { return sx(st).fader; },
            function (st) { return sx(st).touched; });
      if (i < 7) p.line(236.5 + dx, 425, 236.5 + dx, 682, { stroke: '#5a5c61' });
    })(i);

    // left section
    p.label(90.5, 301, 5, 'LAYER'); p.label(123, 301, 5, 'QUICK');
    for (var j = 0; j < 3; j++) {
      k('LAYER ' + (j + 1), 90.5, 315.5 + j * 24.5, '', { icon: String(j + 1) });
      k('QUICK ' + (j + 1), 123, 315.5 + j * 24.5, '', { icon: String(j + 1) });
    }
    k('360', 106.5, 391, '360\u00b0');
    p.line(62, 428.5, 150, 428.5);
    p.label(106.5, 441, 5, 'SEND / PLUGIN');
    for (var s = 0; s < 8; s++) k('SEND ' + (s + 1), s % 2 ? 123 : 90.5, 460 + Math.floor(s / 2) * 24.5, '', { icon: String(s + 1) });
    k('PLUG-IN', 90.5, 559, 'PLUGIN'); k('CHANNEL', 123, 559);
    k('PAGE <', 90.5, 592.5, '', { icon: '\u25c0' }); k('PAGE >', 123, 592.5, '', { icon: '\u25b6' });
    p.label(106.5, p.below(600), 0, 'PAGE');
    k('FLIP', 106.5, 625);
    p.line(62, 654, 150, 654);
    p.label(106.5, 670, 5, 'AUTOMATION');
    ['OFF', 'READ', 'WRITE'].forEach(function (n, j) { k(n, 80.5 + j * 26.2, 691.5); });
    ['TRIM', 'LATCH', 'TOUCH'].forEach(function (n, j) { k(n, 80.5 + j * 26.2, 723.5); });

    // right section
    p.label(786, 299, 5, 'SOFT KEYS');
    k('V-POT', 759.5, 321.5); k('SOFT 1', 785.5, 321.5, '1'); k('SOFT 2', 811.5, 321.5, '2');
    k('SOFT 3', 759.5, 360, '3'); k('SOFT 4', 785.5, 360, '4'); k('SOFT 5', 811.5, 360, '5');
    k('PAN', 766.5, 426); k('FINE', 804, 426, 'FINE / \u21e7');
    p.line(786, 410, 786, 445);
    p.label(786, 469, 5, 'SELECTION MODE');
    k('NORM', 759.5, 481.5); k('REC', 785.5, 481.5); k('AUTO', 811.5, 481.5);
    p.line(752, 520, 830, 520);
    knob(p, 786, 551.5, { r: 20, arc: 25, noMark: true });
    p.label(786, 583, 4.6, 'CHANNEL');
    k('NAV', 759.5, 600); k('NUDGE', 785.5, 600); k('FOCUS', 811.5, 600);
    k('BANK <', 773, 631, '', { icon: '\u25c0' }); k('BANK >', 799, 631, '', { icon: '\u25b6' });
    p.label(786, p.below(638.5), 0, 'BANK');
    p.line(752, 661.5, 830, 661.5);
    p.circle(785.5, 706, 24, { fill: 'none', stroke: '#6a6d73', 'stroke-dasharray': p.S(30) + ' ' + p.S(7.7), 'stroke-dashoffset': p.S(3.9) });
    k('ZOOM UP', 785.5, 679, '', { icon: '\u25b2' }); k('ZOOM LEFT', 759.5, 706, '', { icon: '\u25c0' });
    k('ZOOM', 785.5, 706, '', { icon: '\u25cf' }); k('ZOOM RIGHT', 811.5, 706, '', { icon: '\u25b6' });
    k('ZOOM DOWN', 785.5, 732, '', { icon: '\u25bc' });
    p.text(824, 750, 8, 'UF8', { fill: '#d6d8dc', 'font-weight': 700, 'text-anchor': 'end' });
    return p;
  }

  // a UF1 readout bar (pos -100..100, style 8 bipolar / 1 pointer / 3 none) as 0..1
  function barNorm(v, style) {
    if (style === 3) return null;
    v = v || 0;
    return style === 8 ? (v + 100) / 200 : v / 100;
  }

  // ------------------------------------------------------------ UF1 (user guide p16, p159-160)

  function buildUF1() {
    var p = panel('UF1', 155, 325, 587.5, 757.5);
    var lamp = function (name) { return function (st) { return st.uf1.keys[name]; }; };
    function k(name, x, y, label, o) {
      o = o || {};
      o.label = label === undefined ? name : label;
      o.w = o.w || 24; o.labelSize = o.labelSize || 5.2; o.iconSize = o.iconSize || 9;
      key(p, x, y, o, lamp(name), name);
    }
    var U = function (st) { return st.uf1; };
    // channel strip
    p.rect(209, 334, 133, 696, { rx: p.S(2), fill: '#17181a', stroke: '#6a6d73' });   // the channel strip's dark panel
    k('CH SOFT', 275, 364, '', { w: 32, h: 17 });
    p.line(275, 372.5, 275, 410, { stroke: '#6a6d73' });
    // small LCD: laid out as the UF8's (the same screen, larger)
    stripLcd(p, 233.5, 410, 84, 106, function (st) {
      var u = U(st), v = u.bar || 0, sty = u.barStyle;
      return { param: u.chSoft, colour: u.active ? PALETTE[u.colour] : null, number: u.number, hl: !!u.number,
               type: u.type, m1: u.meter[0], m2: u.meter[1], p1: u.peak[0], p2: u.peak[1], comp: u.comp, gate: u.gate,
               name: u.name, readout: u.db, unit: dbUnit(u.db), low: u.value,
               barPos: sty === 8 ? (v + 100) / 2 : v, barMode: sty === 8 ? 9 : sty === 3 ? 3 : 1 };
    });
    p.line(275, 516, 275, 551, { stroke: '#6a6d73' });
    knob(p, 275, 572.5, { r: 15, arc: 24, turnedOf: function (st) { return (U(st).turned || {})['0']; },
                          posOf: function (st) { return barNorm(U(st).bar, U(st).barStyle); } });
    k('SOLO', 236.5, 651, 'SOLO', { w: 25 }); k('CUT', 236.5, 698.5, 'CUT', { w: 25 }); k('SEL', 236.5, 744.5, 'SEL', { w: 25 });
    k('FLIP', 236.5, 901.5, 'FLIP', { w: 25 }); k('MASTER', 236.5, 949, 'MASTER', { w: 25 });
    p.circle(284, 638, 4, { fill: 'none', stroke: '#8a8d93' });
    p.circle(284, 979, 4, { fill: 'none', stroke: '#8a8d93' });
    faderScale(p, 307.5, [['12', 670], ['6', 698.5], ['0', 726], ['5', 755], ['10', 783.5], ['20', 823.5],
                          ['30', 854.5], ['40', 886], ['60', 914.5], ['\u221e', 937.5]]);
    fader(p, 284, 650, 965, 670, 937.5, 32, 71, function (st) { return U(st).fader; }, function (st) { return U(st).touched; });

    // big screen, as SSL's "Large LCD Layout - Channel Strip Mode" (UF1 guide p187): soft-key
    // labels; timecode; CHANNEL / SOFT KEYS / FINE CTRL fields round the EQ graph; four
    // V-Pot parameters (name + value) with their readout bars
    [410.5, 490.5, 570, 650.5].forEach(function (x, i) { k('SOFT ' + (i + 1), x, 364, '', { w: 32, h: 17 }); });
    var BL = 391, BT = 403.5, BW = 279, BH = 160;
    function bx(f) { return BL + BW * f; } function by(f) { return BT + BH * f; }
    p.rect(BL, BT, BW, BH, { fill: '#000', stroke: '#45474c' });
    var soft = [], softHL = [];
    for (var s = 0; s < 4; s++) {
      softHL.push(p.rect(bx(0.015 + s * 0.2425), by(0.015), BW * 0.235, BH * 0.105, { fill: 'none' }));
      soft.push(p.text(bx(0.13 + s * 0.2425), by(0.095), 7, '', { 'font-weight': 700, fill: '#fff' }));
    }
    p.line(BL, by(0.135), BL + BW, by(0.135), { stroke: '#6a6d73' });
    sevenSeg(p, bx(0.04), by(0.17), BW * 0.93, BH * 0.22, 10, LCD_GREEN, '#161a0c', function (st) { return U(st).clock; });
    // the fields round the graph (the firmware draws the small titles)
    p.text(bx(0.135), by(0.5), 4.6, 'CHANNEL', { fill: '#9a9da3' });
    p.text(bx(0.865), by(0.5), 4.6, 'SOFT KEYS', { fill: '#9a9da3' });
    p.text(bx(0.865), by(0.67), 4.6, 'FINE CTRL', { fill: '#9a9da3' });
    var fHost = p.text(bx(0.135), by(0.56), 6, '', { 'font-weight': 700, fill: '#fff' });
    var fSoft = p.text(bx(0.865), by(0.56), 6, '', { 'font-weight': 700, fill: '#fff' });
    var fFine = p.text(bx(0.865), by(0.73), 6, '', { 'font-weight': 700, fill: '#fff' });
    // EQ graph box with a grid
    var GX = bx(0.265), GY = by(0.455), GW = BW * 0.455, GH = BH * 0.32;
    p.rect(GX, GY, GW, GH, { fill: '#050506', stroke: '#6a6d73', 'stroke-width': 0.6 });
    for (var gx = 1; gx < 10; gx++) p.line(GX + GW * gx / 10, GY, GX + GW * gx / 10, GY + GH, { stroke: '#26282c', 'stroke-width': p.S(0.4) });
    for (var gy = 1; gy < 4; gy++) p.line(GX, GY + GH * gy / 4, GX + GW, GY + GH * gy / 4, { stroke: gy === 2 ? '#3a3c40' : '#26282c', 'stroke-width': p.S(0.4) });
    var eqFill = el('path', { d: '', fill: LCD_GREEN, opacity: 0.55 }, p.svg);
    var eqLine = el('path', { d: '', fill: 'none', stroke: LCD_GREEN, 'stroke-width': 1.4 }, p.svg);
    // four V-Pot parameters
    p.line(BL, by(0.8), BL + BW, by(0.8), { stroke: '#6a6d73' });
    var plabel = [], pvalue = [];
    for (var c = 0; c < 4; c++) {
      plabel.push(p.text(bx(0.012 + c * 0.247), by(0.885), 5.2, '', { 'text-anchor': 'start', 'font-weight': 700, fill: '#fff' }));
      pvalue.push(p.text(bx(0.237 + c * 0.247), by(0.885), 5.2, '', { 'text-anchor': 'end', 'font-weight': 700, fill: '#fff' }));
      (function (c) {
        uf1Bar(p, bx(0.012 + c * 0.247), by(0.915), BW * 0.225, BH * 0.06,
               function (st) { return U(st).bars[c][0]; }, function (st) { return U(st).bars[c][1]; });
      })(c);
    }
    p.ups.push(function (st) {
      var u = U(st);
      for (var s = 0; s < 4; s++) {
        setText(soft[s], u.soft[s] || '');
        softHL[s].setAttribute('fill', (u.softHL >> s) & 1 ? '#3d5a8a' : 'none');
        var raw = (u.lines[s] || '').trim(), parts = raw.split(/\s{2,}/);
        setText(plabel[s], parts[0] || '');
        setText(pvalue[s], parts.length > 1 ? parts[parts.length - 1] : '');
      }
      var h = u.header || [];
      setText(fHost, h[0] || ''); setText(fSoft, h[3] || ''); setText(fFine, h[4] || '');
      var eq = u.eq || [], line = '', fill = '';
      if (eq.length > 1) {
        var mid = p.Y(GY + GH / 2), half = p.S(GH / 2) - 1;
        for (var i = 0; i < eq.length; i++) {
          var x = p.X(GX + GW * i / (eq.length - 1));
          var y = mid - Math.max(-1, Math.min(1, (eq[i] - 100) / 90)) * half;
          line += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
        }
        fill = line + 'L' + p.X(GX + GW).toFixed(1) + ' ' + mid.toFixed(1) + 'L' + p.X(GX).toFixed(1) + ' ' + mid.toFixed(1) + 'Z';
      }
      eqLine.setAttribute('d', line);
      eqFill.setAttribute('d', fill);
    });
    [410.5, 490.5, 570, 650.5].forEach(function (x, i) {
      knob(p, x, 605, { r: 16, turnedOf: function (st) { return (U(st).turned || {})[String(i + 1)]; },
                        posOf: function (st) { var b = U(st).bars[i] || [0, 3]; return barNorm(b[0], b[1]); } });
    });

    // navigation
    knob(p, 431.5, 699, { r: 31, arc: 47.5, noMark: true, turnedOf: function (st) { return (U(st).turned || {})['5']; } });
    p.label(431.5, 744, 5.4, 'CHANNEL');
    k('MODE', 525.5, 665.5, '', { icon: 'MODE', iconSize: 5 }); k('5-8', 572.5, 665.5, '', { icon: '5-8', iconSize: 6 });
    k('<', 620, 665.5, '', { icon: '\u25c0' }); k('>', 667, 665.5, '', { icon: '\u25b6' });
    p.line(518, 689, 678, 689);
    k('BANK <', 525.5, 712.5, '', { icon: '\u25c0' }); k('BANK >', 572.5, 712.5, '', { icon: '\u25b6' });
    p.label(549, p.below(724.5), 0, 'BANK');
    k('360', 620, 712.5, 'LAYER', { icon: '360\u00b0', iconSize: 5.5 }); k('SCRUB', 667, 712.5, 'SCRUB');
    p.circle(431.5, 840.5, 42, { fill: 'none', stroke: '#6a6d73', 'stroke-dasharray': p.S(48) + ' ' + p.S(18), 'stroke-dashoffset': p.S(9) });
    k('NAV UP', 431.5, 798.5, '', { icon: '\u25b2' }); k('NAV LEFT', 390.5, 840.5, '', { icon: '\u25c0' });
    k('NAV', 431.5, 840.5, '', { icon: '\u25cf' }); k('NAV RIGHT', 473, 840.5, '', { icon: '\u25b6' });
    k('NAV DOWN', 431.5, 881, '', { icon: '\u25bc' });
    p.circle(614, 840.5, 78, { fill: '#08090a' });
    knob(p, 614, 840.5, { r: 76, noMark: true, turnedOf: function (st) { return (U(st).turned || {})['6']; } });
    p.circle(644, 807.5, 15, { fill: '#121315', stroke: '#45474c' });
    [['T <', '\u25c0', 'OFF'], ['T >', '\u25b6', 'READ'], ['CYCLE', 'cycle', 'WRT'], ['CLICK', 'click', 'TRIM'],
     ['1', '1', 'LTCH'], ['2', '2', 'TCH'], ['SHIFT', '\u21e7', '']].forEach(function (b, j) {
      k(b[0], 384.5 + j * 47, 948.5, b[2], { icon: b[1] });
    });
    [['REW', '\u25c0\u25c0'], ['FWD', '\u25b6\u25b6'], ['STOP', '\u25a0'], ['PLAY', '\u25b6'], ['REC', '\u25cf']].forEach(function (b, j) {
      k(b[0], 392 + j * 66.5, 1009, '', { w: 39, icon: b[1], iconSize: 11 });
    });
    p.text(727, 1070, 12.5, 'UF1', { fill: '#d6d8dc', 'font-weight': 700, 'text-anchor': 'end' });
    return p;
  }

  // ------------------------------------------------------------ UC1 (user guide p15)

  function buildUC1() {
    var p = panel('UC1', 90, 365, 742.5, 657.5, '#55575c');
    var C = function (st) { return st.uc1; };
    // the dark strips: meters, bus compressor, centre panel
    p.rect(282.5, 365, 92.5, 451, { fill: '#17181a' });
    p.rect(378.5, 365, 164, 451, { fill: '#626469' });
    p.rect(545, 365, 92.5, 451, { fill: '#17181a' });
    p.rect(282.5, 816, 355, 165, { fill: '#17181a' });           // CHANNEL knob and screen: as dark as the meters
    function uknob(name, x, y, colour, label, n) {
      ring(p, x, y, 21, n || 11, function (st) { return C(st).rings[name]; }, '#ffa21f');
      knob(p, x, y, { r: 13.5, colour: colour, turnedOf: function (st) { return C(st).turned[name]; },
                      posOf: function (st) {                     // where the ring's light is
                        var lv = C(st).rings[name] || [], sum = 0, w = 0;
                        for (var i = 0; i < lv.length; i++) { sum += lv[i]; w += lv[i] * i; }
                        return sum > 0.02 && lv.length > 1 ? w / sum / (lv.length - 1) : null;
                      } });
      if (label) p.label(x, y + 22, 4.6, label, { fill: '#e8e8e8' });
    }
    // white key + its LED dot (the LED shows the state; key caps don't light)
    function ukey(name, x, y, size, label, ledDx, ledColour, labelDx) {
      key(p, x, y, { w: size, light: true }, null, name);
      // labelDx: < 0 printed left of the key, > 0 right of it, 0 / none under it
      if (label) p.label(labelDx ? x + (labelDx < 0 ? -1 : 1) * (size / 2 + 3) : x,
                         labelDx ? y + LABEL_FONT * 0.35 / p.k : p.below(y + size / 2), 0, label,
                         { fill: '#f0f0f0', 'text-anchor': labelDx ? (labelDx < 0 ? 'end' : 'start') : 'middle' });
      if (ledDx === null) return;
      var glow = p.circle(x + ledDx, y, 5, { fill: ledColour, opacity: 0 });
      var dot = p.circle(x + ledDx, y, 2.7, { fill: '#2a2a2a', stroke: '#111', 'stroke-width': 0.6 });
      p.ups.push(function (st) {
        var v = C(st).keys[name] || 0;
        dot.setAttribute('fill', v > 0.02 ? ledColour : '#2a2a2a');
        glow.setAttribute('opacity', v > 0.02 ? (0.35 * v).toFixed(2) : 0);
      });
    }
    var GREY = '#c9cacc', RED = '#c8282a', GREEN = '#2f7a3a', BLUE = '#4a86c0', BLACK = '#141414', DARK = '#26272a';
    // filters + EQ
    uknob('LowPass', 166, 411, GREY, 'LPF');                 // LPF on top, HPF below, as on the panel
    uknob('HighPass', 232.5, 449, GREY, 'HPF');
    p.label(118, 489, 5.6, 'FILTERS', { 'text-anchor': 'start', 'font-weight': 700 });
    p.line(110, 504, 266, 504, { stroke: '#cfcfcf' });
    p.label(132, 521, 5.4, 'HF');
    ukey('HfBell', 247, 519.5, 15, 'BELL', 14, '#ffa21f', -1);
    uknob('HfGain', 166, 541.5, RED, 'GAIN'); uknob('HfFreq', 232.5, 580, RED, 'FREQ');
    p.label(136, 680, 5.4, 'HMF');
    uknob('HmfGain', 166, 635, GREEN, 'GAIN'); uknob('HmfFreq', 232.5, 673.5, GREEN, 'FREQ'); uknob('HmfQ', 166, 712.5, GREEN, 'Q');
    p.label(128, 769, 5.6, 'EQ', { 'font-weight': 700 });
    ukey('EqType', 247, 743.5, 15, 'E', 14, '#ffa21f', -1); ukey('EqIn', 247, 774.5, 15, 'IN', 14, '#46e05a', -1);
    uknob('LmfGain', 166, 806.5, BLUE, 'GAIN'); uknob('LmfFreq', 232.5, 845, BLUE, 'FREQ'); uknob('LmfQ', 166, 883.5, BLUE, 'Q');
    p.label(136, 850, 5.4, 'LMF'); p.label(132, 950, 5.4, 'LF');
    uknob('LfFreq', 232.5, 937.5, BLACK, 'FREQ'); uknob('LfGain', 166, 976.5, BLACK, 'GAIN');
    ukey('LfBell', 247, 989, 15, 'BELL', 14, '#ffa21f', -1);

    // input / output meters: 16 rows, two columns, -60 at the bottom
    var ROWS = [408, 429, 450, 471, 492, 513, 534, 555, 575.5, 596.5, 617.5, 638.5, 659.5, 680.5, 701.5, 722.5];
    var LABELS = ['0', '1', '2', '3', '6', '9', '12', '15', '18', '21', '24', '27', '30', '40', '50', '60'];
    function ioMeter(x1, x2, xl, which, title) {
      p.label(xl, 390, 5.6, title, { 'font-weight': 700 });
      var leds = [];
      ROWS.forEach(function (y, r) {
        p.label(xl, y + 1.8, 4.6, LABELS[r], { fill: '#e8e8e8' });
        leds.push([p.circle(x1, y, 2.2, { fill: '#202020' }), p.circle(x2, y, 2.2, { fill: '#202020' })]);
      });
      p.ups.push(function (st) {
        var lv = C(st)[which] || [0, 0];
        for (var r = 0; r < 16; r++) {
          var stepFromBottom = 16 - r, col = r < 6 ? '#ff3a2a' : r < 7 ? '#ffd21f' : '#3ce05a';
          for (var side = 0; side < 2; side++)
            leds[r][side].setAttribute('fill', lv[side] >= stepFromBottom ? col : '#202020');
        }
      });
    }
    ioMeter(313, 343, 328, 'meterIn', 'INPUT');
    ioMeter(576, 606, 591, 'meterOut', 'OUTPUT');
    uknob('InputTrim', 328, 776, GREY, 'GAIN');
    uknob('FaderLevel', 591, 776, GREY, 'GAIN');

    // bus compressor: the GR meter is a small moving-coil meter at the top of the strip
    p.label(460.5, 390, 5.6, 'BUS COMPRESSOR', { 'font-weight': 700 });
    p.rect(405, 403, 110, 94, { rx: p.S(2), fill: '#1b1c1e', stroke: '#0a0a0a', 'stroke-width': 2 });
    p.rect(409, 407, 102, 70, { rx: p.S(1.5), fill: '#2c2e31' });
    var pv = { x: 458, y: 470 }, R = 48;
    [0, 4, 8, 12, 16, 20].forEach(function (t) {
      var a = (-50 + 100 * t / 20) * Math.PI / 180;
      p.line(pv.x + (R - 4) * Math.sin(a), pv.y - (R - 4) * Math.cos(a), pv.x + R * Math.sin(a), pv.y - R * Math.cos(a), { stroke: '#e8e8e8' });
      p.text(pv.x + (R + 5) * Math.sin(a), pv.y - (R + 5) * Math.cos(a) + 1.5, 4.2, String(t), { fill: '#e8e8e8' });
    });
    p.text(458, 455, 4.4, 'dB', { fill: '#e8e8e8' }); p.text(458, 461, 3.6, 'COMPRESSION', { fill: '#e8e8e8' });
    var needle = el('line', { x1: p.X(pv.x), y1: p.Y(pv.y), x2: p.X(pv.x), y2: p.Y(pv.y - R + 2), stroke: '#f2f2f2', 'stroke-width': 1.4 }, p.svg);
    p.circle(458, 487, 4, { fill: '#0d0e10' });
    var shown = 0;
    p.ups.push(function (st) {
      var target = Math.max(0, Math.min(20, C(st).gr || 0));
      shown += (target - shown) * 0.35;
      needle.setAttribute('transform', 'rotate(' + (-50 + 100 * shown / 20).toFixed(2) + ' ' + p.X(pv.x) + ' ' + p.Y(pv.y) + ')');
    });
    uknob('BcThreshold', 420.5, 542.5, BLUE, 'THRESHOLD'); uknob('BcMakeup', 498.5, 542.5, BLUE, 'MAKE UP');
    uknob('BcAttack', 420.5, 620.5, BLUE, 'ATTACK', 7); uknob('BcRelease', 498.5, 620.5, BLUE, 'RELEASE', 7);
    uknob('BcRatio', 420.5, 698.5, BLUE, 'RATIO', 7);
    ukey('BusCompIn', 498.5, 697.5, 28, 'IN', 20, '#46e05a');
    uknob('BcScHpf', 420.5, 776.5, BLUE, 'S/C HPF'); uknob('BcMix', 498.5, 776.5, BLUE, 'MIX');

    // dynamics + channel
    p.label(773, 395, 5.8, 'COMPRESSOR', { 'font-weight': 700 });
    ukey('FastAttComp', 764, 413.5, 15, 'FAST ATTACK', 15, '#ffa21f', -1); ukey('Peak', 764, 445, 15, 'PEAK', 15, '#ffa21f', -1);
    uknob('CompRatio', 686, 464, GREY, 'RATIO'); uknob('CompThreshold', 753, 501, GREY, 'THRESHOLD');
    uknob('CompRelease', 686, 541.5, GREY, 'RELEASE');
    ukey('DynIn', 672.5, 593, 15, 'IN', -15, '#46e05a', 11);
    p.rect(758, 560, 38, 66, { fill: 'none', stroke: '#cfcfcf' });
    var GRL = ['20', '14', '10', '6', '3'], grComp = [], grGate = [];
    GRL.forEach(function (l, r) {
      var y = 573 + r * 10;
      grComp.push(p.circle(768.5, y, 2.1, { fill: '#2a1a14' }));
      p.label(779.5, y + 1.6, 4.4, l, { fill: '#f0f0f0' });
      grGate.push(p.circle(790.5, y, 2.1, { fill: '#142a18' }));
    });
    p.ups.push(function (st) {
      var c = C(st).grComp || [], g = C(st).grGate || [];
      for (var r = 0; r < 5; r++) {
        var i = 4 - r;                                     // index 0 = the 3 dB LED, at the bottom
        grComp[r].setAttribute('fill', c[i] > 0.02 ? (r < 2 ? '#ff3a2a' : '#ffa21f') : '#2a1a14');
        grGate[r].setAttribute('fill', g[i] > 0.02 ? '#3ce05a' : '#142a18');
      }
    });
    uknob('GateRange', 686, 647.5, DARK, 'RANGE'); uknob('GateThreshold', 753, 685, DARK, 'THRESHOLD');
    uknob('GateRelease', 686, 725, DARK, 'RELEASE'); uknob('GateHold', 753, 764, DARK, 'HOLD');
    ukey('Expand', 672.5, 791, 15, 'EXPAND', -13, '#ffa21f', 11);
    ukey('FastAttGate', 672.5, 822, 15, 'FAST ATTACK', -13, '#ffa21f', 11);
    p.label(782, 820, 5.6, 'GATE/', { 'font-weight': 700 }); p.label(782, 828, 5.6, 'EXPANDER', { 'font-weight': 700 });
    p.line(660, 844, 806, 844, { stroke: '#cfcfcf' });
    p.label(785, 860, 5.8, 'CHANNEL', { 'font-weight': 700 });
    ukey('Polarity', 672.5, 862.5, 15, '\u00d8', -13, '#ffa21f', 11);
    ukey('ScListen', 672.5, 894, 15, 'S/C LISTEN', -13, '#ffa21f', 11);
    ukey('SoloClear', 672.5, 935, 15, 'SOLO CLEAR', -13, '#ffa21f', 11);
    ukey('ChannelIn', 776.5, 894, 27, 'IN', 20, '#ffa21f');
    ukey('Solo', 672.5, 970, 27, 'SOLO', 23, '#ffd21f');
    ukey('Cut', 719.5, 970, 27, 'CUT', 23, '#ff3a2a');
    ukey('Fine', 776.5, 970, 27, 'FINE', null);

    // centre panel: number, LCD, encoders, menu keys
    p.rect(302.5, 851.5, 55, 21, { fill: '#120404' });
    sevenSeg(p, 305, 854, 50, 15.5, 3, '#ff2a1a', '#2a0806', function (st) { return C(st).number; });
    var L = 378.5, T = 834, W = 84, Hh = 68.5;
    p.rect(L, T, W, Hh, { fill: '#000' });
    p.rect(L + 3, T + 1, W - 6, 8, { fill: '#f4f4f4' });
    var head = p.text(L + W / 2, T + 7, 5.2, '', { fill: '#111', 'font-weight': 700 });
    var chip = p.rect(L + 3, T + 12, 4, 4, { fill: 'none' });
    var csName = p.text(L + 9, T + 17, 6.6, '', { 'text-anchor': 'start', 'font-weight': 700, fill: '#fff' });
    var csRead = p.text(L + 9, T + 25, 5, '', { 'text-anchor': 'start', fill: '#ffd21f', 'xml:space': 'preserve', class: '' });
    var bcName = p.text(L + W - 3, T + 39, 6, '', { 'text-anchor': 'end', 'font-weight': 700, fill: '#e8e8e8' });
    var bcRead = p.text(L + W - 3, T + 47, 5, '', { 'text-anchor': 'end', fill: '#38c8ff', 'xml:space': 'preserve', class: '' });
    var sub = p.text(L + W / 2, T + 19, 5, '', { fill: '#9a9da3' });
    var big = p.text(L + W / 2, T + 41, 13, '', { 'font-weight': 700, fill: '#fff' });
    var unit = p.text(L + W / 2, T + 51, 5, '', { fill: '#9a9da3' });
    var arc = el('path', { d: '', fill: 'none', stroke: '#46e05a', 'stroke-width': 3, 'stroke-linecap': 'round' }, p.svg);
    var presets = [];
    for (var r = 0; r < 5; r++) presets.push({
      bg: p.rect(L + 3, T + 12 + r * 11, W - 6, 10, { fill: 'none' }),
      t: p.text(L + 6, T + 19.5 + r * 11, 5.4, '', { 'text-anchor': 'start', fill: '#fff' }) });
    var mainParts = [csName, csRead, bcName, bcRead, chip];
    p.ups.push(function (st) {
      var u = C(st), main = (u.mode || 1) === 1;
      chip.setAttribute('fill', PALETTE[u.colour] || 'none');
      setText(head, main ? (u.label || 'MAIN') : (u.header || ''));
      mainParts.forEach(function (n) { n.setAttribute('opacity', main ? 1 : 0); });
      setText(csName, u.csName || ''); setText(csRead, (u.csReadout || '').replace(/\s{2,}/g, ' '));
      setText(bcName, u.bcName || ''); setText(bcRead, (u.bcReadout || '').replace(/\s{2,}/g, ' '));
      var isPresets = u.mode === 3 && (u.presets || []).some(function (s) { return s; });
      setText(sub, main || isPresets ? '' : (u.sub || ''));
      setText(big, main || isPresets ? '' : (u.lcdValue || ''));
      setText(unit, main || isPresets ? '' : (u.unit || ''));
      for (var r = 0; r < 5; r++) {
        setText(presets[r].t, isPresets ? (u.presets[r] || '') : '');
        presets[r].bg.setAttribute('fill', isPresets && r === 2 ? '#2d5a85' : 'none');
      }
      if (!main && !isPresets && u.mode === 6 && u.arc > 0.01) {
        var cx = p.X(L + W / 2), cy = p.Y(T + 38), rr = p.S(22), a0 = -135, a1 = a0 + 270 * Math.min(1, u.arc);
        var pt = function (a) { a = a * Math.PI / 180; return (cx + rr * Math.sin(a)).toFixed(1) + ' ' + (cy - rr * Math.cos(a)).toFixed(1); };
        arc.setAttribute('d', 'M' + pt(a0) + ' A' + rr + ' ' + rr + ' 0 ' + (a1 - a0 > 180 ? 1 : 0) + ' 1 ' + pt(a1));
      } else arc.setAttribute('d', '');
    });
    knob(p, 328, 925, { r: 19, arc: 31, noMark: true, turnedOf: function (st) { return C(st).turned.ChannelEncoder; } });
    p.label(328, 965, 4.6, 'CHANNEL', { fill: '#e8e8e8' });
    knob(p, 517.5, 857.5, { r: 15, arc: 25, noMark: true, turnedOf: function (st) { return C(st).turned.BcEncoder; } });
    p.label(517.5, 926, 4.6, 'BUS', { fill: '#e8e8e8' }); p.label(517.5, 926 + (LABEL_FONT + 1) / p.k, 4.6, 'COMP', { fill: '#e8e8e8' });
    [['ROUTING DOT', 493.5], ['BC DOT', 517.5], ['PRESETS DOT', 542]].forEach(function (d) {
      var dot = p.circle(d[1], 912, 1.8, { fill: '#2a2a2a' });
      p.ups.push(function (st) { dot.setAttribute('fill', (C(st).keys[d[0]] || 0) > 0.02 ? '#ffa21f' : '#2a2a2a'); });
    });
    function round(name, x, y, label) {
      key(p, x, y, { w: 15, round: true }, null, name);
      if (label) p.label(x, p.below(y + 7.5), 0, label, { fill: '#e8e8e8' });
    }
    round('Back', 396.5, 940, '\u2190'); round('Confirm', 445, 940, 'CONFIRM');
    round('Routing', 493.5, 940, 'ROUTING'); round('Presets', 542, 940, 'PRESETS');
    round('B360', 591, 866); p.label(603, 868, 5.6, '360\u00b0', { 'text-anchor': 'start', 'font-weight': 700 });
    round('Magnifier', 591, 915); p.text(603, 917, 6, '\u2315', { 'text-anchor': 'start' });
    p.text(824, 1013, 11, 'UC1', { fill: '#d6d8dc', 'font-weight': 700, 'text-anchor': 'end' });
    return p;
  }

  // ------------------------------------------------------------ layout, order, connection

  var builders = { UF8: buildUF8, UF1: buildUF1, UC1: buildUC1 };
  var panels = {}, order = ['UF8', 'UF1', 'UC1'], state = null;
  var rig = document.getElementById('rig');
  try { var saved = JSON.parse(localStorage.getItem('mirrorOrder') || 'null'); if (valid(saved)) order = saved; } catch (e) { }
  function valid(o) { return o && o.length === 3 && ['UF8', 'UF1', 'UC1'].every(function (n) { return o.indexOf(n) >= 0; }); }

  function layout() {
    rig.textContent = '';
    order.forEach(function (n) { rig.appendChild(panels[n].svg); });
    fit();
    paintChips();
  }
  function fit() {
    var gap = 18, total = order.reduce(function (s, n) { return s + panels[n].w; }, 0) + gap * 2;
    var aw = rig.clientWidth - 24, ah = rig.clientHeight - 24;
    var k = Math.max(0.1, Math.min(aw / total, ah / H));
    order.forEach(function (n, i) {
      var s = panels[n].svg;
      s.style.width = (panels[n].w * k) + 'px';
      s.style.height = (H * k) + 'px';
      s.style.marginLeft = i ? (gap * k) + 'px' : '0';
    });
  }
  window.addEventListener('resize', fit);

  function saveOrder() {
    try { localStorage.setItem('mirrorOrder', JSON.stringify(order)); } catch (e) { }
    if (IN_APP) fetch('/api/prefs', { method: 'POST', body: JSON.stringify({ order: order }) }).catch(function () { });
  }
  var dragName = null;
  function paintChips() {
    var box = document.getElementById('order');
    box.textContent = '';
    order.forEach(function (n) {
      var c = document.createElement('span');
      c.className = 'chip'; c.textContent = n; c.draggable = true; c.title = 'Drag to reorder';
      c.addEventListener('dragstart', function () { dragName = n; c.classList.add('dragging'); });
      c.addEventListener('dragend', function () { c.classList.remove('dragging'); });
      c.addEventListener('dragover', function (e) { e.preventDefault(); c.classList.add('over'); });
      c.addEventListener('dragleave', function () { c.classList.remove('over'); });
      c.addEventListener('drop', function (e) {
        e.preventDefault();
        if (!dragName || dragName === n) return;
        order.splice(order.indexOf(dragName), 1);
        order.splice(order.indexOf(n), 0, dragName);
        saveOrder(); layout();
      });
      box.appendChild(c);
    });
  }

  // hide the toolbar for clean recordings (H toggles; hovering the top edge shows it)
  var hide = document.getElementById('hideBar');
  function applyHide(on) {
    document.body.classList.toggle('barHidden', on);
    hide.checked = on;
    try { localStorage.setItem('mirrorHideBar', on ? '1' : ''); } catch (e) { }
    setTimeout(fit, 200);
  }
  hide.addEventListener('change', function () { applyHide(hide.checked); });
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'h' || e.key === 'H') && !e.metaKey && !e.ctrlKey) applyHide(!document.body.classList.contains('barHidden'));
  });
  try { if (localStorage.getItem('mirrorHideBar')) applyHide(true); } catch (e) { }

  Object.keys(builders).forEach(function (n) { panels[n] = builders[n](); });

  function render() {
    if (!state) return;
    Object.keys(panels).forEach(function (n) {
      var p = panels[n], key = n.toLowerCase();
      var st = { uf8: state.uf8, uf1: state.uf1, uc1: state.uc1, pressed: state[key].pressed };
      p.svg.style.opacity = state[key].online ? 1 : 0.35;
      p.ups.forEach(function (f) { try { f(st); } catch (e) { } });
    });
  }
  // knob highlights fade on their own
  setInterval(function () { if (state) render(); }, 120);

  var dot = document.getElementById('dot'), statusText = document.getElementById('statusText');
  var offline = document.getElementById('offline'), offlineText = document.getElementById('offlineText');
  function status(on, msg) {
    dot.className = on ? 'on' : 'off';
    statusText.textContent = msg;
    offline.hidden = on;
  }

  var es = null, lastMsg = 0;
  function connect() {
    if (es) es.close();
    es = new EventSource(BRIDGE + '/events');
    es.onmessage = function (e) {
      lastMsg = Date.now();
      try { state = JSON.parse(e.data); } catch (err) { return; }
      var n = ['uf8', 'uf1', 'uc1'].filter(function (k) { return state[k].online; }).length;
      var lt = state.bridge && state.bridge.lights;
      status(true, 'Bridge running · ' + n + ' of 3 controllers' +
             (lt === 'dimmed' ? ' · dimmed' : lt === 'asleep' ? ' · asleep (touch a control to wake)' : ''));
      document.getElementById('version').textContent = state.bridge && state.bridge.version ? 'v' + state.bridge.version : '';
      render();
    };
    es.onerror = function () { status(false, 'Bridge stopped'); offlineText.textContent = IN_APP ? 'The bridge isn\u2019t running. Press Start bridge.' : 'The bridge isn\u2019t running.'; };
  }
  // ---- session playback: the recorded state, frame by frame
  function fmt(t) {
    t = Math.max(0, t);
    var m = Math.floor(t / 60), s = t - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }
  function seek(t) {
    if (!PLAY) return false;
    var f = PLAY.frames;
    t = Math.max(0, Math.min(PLAY.duration, t));
    var lo = 0, hi = f.length - 1;                 // the last frame at or before t
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (f[mid][0] <= t) lo = mid; else hi = mid - 1; }
    if (lo !== PLAY.at) { PLAY.at = lo; try { state = JSON.parse(f[lo][1]); } catch (e) { } }
    PLAY.t = t; PLAY.clock = PLAY.started + t;
    render();
    if (PLAY.ui) PLAY.ui(t);
    return true;
  }
  function loadSession(name) {
    return fetch(SBASE + '/sessions/' + encodeURIComponent(name)).then(function (r) {
      if (!r.ok) throw new Error('no session called ' + name);
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
    }).then(function (text) {
      var lines = text.split('\n'), head = JSON.parse(lines[0]), frames = [];
      for (var i = 1; i < lines.length; i++) {
        var ln = lines[i];
        if (ln.length < 4 || ln.charAt(ln.length - 1) !== ']') continue;      // a cut-off last line
        var k = ln.indexOf(',');
        frames.push([parseFloat(ln.slice(1, k)), ln.slice(k + 1, -1)]);
      }
      if (!frames.length) throw new Error('the session is empty');
      PLAY = { name: name, head: head, frames: frames, started: head.started, at: -1, t: 0, clock: head.started,
               duration: frames[frames.length - 1][0] + 0.5, playing: false, speed: 1 };
      return PLAY;
    });
  }
  function transport() {
    var bar = document.createElement('div');
    bar.id = 'transport';
    bar.innerHTML = '<button type="button" id="tpPlay" title="Play / pause (space)">Play</button>' +
      '<span id="tpTime">0:00.0</span><input type="range" id="tpPos" min="0" step="0.01" value="0" aria-label="Position">' +
      '<span id="tpLen"></span><select id="tpSpeed" aria-label="Speed"><option value="0.5">0.5x</option>' +
      '<option value="1" selected>1x</option><option value="2">2x</option></select>' +
      '<span class="tpName"></span><button type="button" id="tpExport">Export video</button><span id="tpExportMsg"></span>' +
      '<a href="index.html" id="tpLive">Back to live</a>';
    document.body.appendChild(bar);
    document.body.classList.add('playback');
    var play = bar.querySelector('#tpPlay'), pos = bar.querySelector('#tpPos'), time = bar.querySelector('#tpTime');
    pos.max = PLAY.duration.toFixed(2);
    bar.querySelector('#tpLen').textContent = fmt(PLAY.duration);
    bar.querySelector('.tpName').textContent = PLAY.name;
    PLAY.ui = function (t) { time.textContent = fmt(t); if (!pos.matches(':active')) pos.value = t; };
    var last = 0;
    function tick(ts) {
      if (!PLAY.playing) return;
      var dt = last ? (ts - last) / 1000 : 0; last = ts;
      var t = PLAY.t + dt * PLAY.speed;
      if (t >= PLAY.duration) { seek(PLAY.duration); toggle(false); return; }
      seek(t);
      requestAnimationFrame(tick);
    }
    function toggle(on) {
      PLAY.playing = on === undefined ? !PLAY.playing : on;
      play.textContent = PLAY.playing ? 'Pause' : 'Play';
      if (PLAY.playing) { if (PLAY.t >= PLAY.duration - 0.05) seek(0); last = 0; requestAnimationFrame(tick); }
    }
    play.onclick = function () { toggle(); };
    pos.oninput = function () { seek(parseFloat(pos.value)); };
    bar.querySelector('#tpSpeed').onchange = function () { PLAY.speed = parseFloat(this.value); };
    document.addEventListener('keydown', function (e) { if (e.key === ' ' && e.target.tagName !== 'INPUT') { e.preventDefault(); toggle(); } });
    exportButton(bar.querySelector('#tpExport'), bar.querySelector('#tpExportMsg'), PLAY.name);
    fit();
  }
  // Export video: tools/session_video.py, run by whoever serves the page (the app, or the bridge)
  function exportButton(btn, msg, name) {
    function poll() {
      fetch(SBASE + '/export').then(function (r) { return r.json(); }).then(function (x) {
        if (x.name !== name) return;
        if (x.running) {
          btn.disabled = true;
          msg.textContent = (/^encoding/.test(x.message || '') ? 'Encoding ' : 'Exporting ') + Math.round((x.done || 0) * 100) + '% ';
          var c = document.createElement('a');
          c.href = '#'; c.textContent = 'Cancel';
          c.onclick = function (e) { e.preventDefault(); fetch(SBASE + '/export/cancel', { method: 'POST' }); };
          msg.appendChild(c);
          setTimeout(poll, 1000);
        } else {
          btn.disabled = false;
          msg.textContent = x.ok ? 'Saved ' + name + '.mp4' : (x.message || 'Export failed');
          msg.title = x.message || '';
          if (x.ok) {
            var a = document.createElement('a');
            a.href = '#'; a.textContent = ' Show in Finder';
            a.onclick = function (e) { e.preventDefault(); fetch(SBASE + '/export/reveal?name=' + encodeURIComponent(name), { method: 'POST' }); };
            msg.appendChild(a);
          }
        }
      }).catch(function () { });
    }
    btn.onclick = function () {
      btn.disabled = true; msg.textContent = 'Starting…';
      fetch(SBASE + '/export?name=' + encodeURIComponent(name), { method: 'POST' }).then(function (r) { return r.json(); })
        .then(function (x) { if (!x.ok) { btn.disabled = false; msg.textContent = x.message || 'Export failed'; } else setTimeout(poll, 800); })
        .catch(function () { btn.disabled = false; msg.textContent = 'Export failed'; });
    };
    poll();
  }

  // ---- Record and Sessions (live view): recording runs in the bridge, so the app can be closed
  function recorder() {
    var bar = document.getElementById('bar'), ver = document.getElementById('version');
    var rec = document.createElement('button'); rec.type = 'button'; rec.id = 'recBtn'; rec.title = 'Record what the controllers show, to play back or export as video';
    var list = document.createElement('button'); list.type = 'button'; list.id = 'sessBtn'; list.textContent = 'Sessions';
    var panel = document.createElement('div'); panel.id = 'sessPanel'; panel.hidden = true;
    bar.insertBefore(rec, ver); bar.insertBefore(list, ver); document.body.appendChild(panel);
    var on = false;
    function show(s) {
      on = !!(s && s.recording);
      rec.classList.toggle('on', on);
      rec.innerHTML = on ? '<i></i>Stop ' + fmt(s.elapsed || 0).replace(/\.\d$/, '') : '<i></i>Record';
    }
    function poll() { fetch(BRIDGE + '/record').then(function (r) { return r.json(); }).then(show).catch(function () { show(null); }); }
    rec.onclick = function () {
      rec.disabled = true;
      fetch(BRIDGE + '/record/' + (on ? 'stop' : 'start'), { method: 'POST' }).then(function (r) { return r.json(); })
        .then(function (s) { show(s); if (!on && !panel.hidden) fill(); })
        .catch(function () { }).then(function () { rec.disabled = false; });
    };
    setInterval(poll, 1000); poll();
    function fill() {
      panel.textContent = 'Loading…';
      fetch(SBASE + '/sessions').then(function (r) { return r.json(); }).then(function (x) {
        panel.textContent = '';
        var head = document.createElement('div'); head.className = 'sessHead';
        head.textContent = x.sessions.length ? 'Recorded sessions' : 'No sessions yet. Press Record, play your demo, press Stop.';
        panel.appendChild(head);
        x.sessions.forEach(function (s) {
          var row = document.createElement('div'); row.className = 'sessRow';
          var n = document.createElement('span'); n.className = 'sessName';
          n.textContent = s.name + (s.duration ? '  ·  ' + fmt(s.duration).replace(/\.\d$/, '') : s.recording ? '  ·  recording' : '');
          row.appendChild(n);
          if (!s.recording) {
            var p = document.createElement('a'); p.href = 'index.html?session=' + encodeURIComponent(s.name); p.textContent = 'Play';
            var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Export video';
            var m = document.createElement('span'); m.className = 'sessMsg';
            row.appendChild(p); row.appendChild(b); row.appendChild(m);
            exportButton(b, m, s.name);
          }
          panel.appendChild(row);
        });
        var foot = document.createElement('div'); foot.className = 'sessFoot'; foot.textContent = 'Saved in ' + x.dir;
        panel.appendChild(foot);
      }).catch(function () { panel.textContent = 'The session list isn\u2019t available (is the bridge running?)'; });
    }
    list.onclick = function () { panel.hidden = !panel.hidden; if (!panel.hidden) fill(); };
  }

  if (PLAY_NAME) {
    if (RENDER) { document.body.classList.add('render'); document.body.classList.add('barHidden'); }
    loadSession(PLAY_NAME).then(function () {
      offline.hidden = true;
      status(true, 'Playing back ' + PLAY.name);
      document.getElementById('version').textContent = PLAY.head.version ? 'recorded with v' + PLAY.head.version : '';
      if (!RENDER) transport();
      seek(0);
      window.__session = { started: PLAY.started, duration: PLAY.duration, frames: PLAY.frames.length,
                           seek: function (t) { seek(t); return [PLAY.at, PLAY.frames[PLAY.at][0]]; } };
    }).catch(function (e) { status(false, String(e.message || e)); offlineText.textContent = String(e.message || e); window.__session = { error: String(e.message || e) }; });
  } else {
    connect();
    setInterval(function () { if (es && es.readyState === 2) connect(); }, 2000);
    recorder();
  }

  // ---- the app's Start / Stop (only inside the SSL Bridge app)
  if (IN_APP && PLAY_NAME) document.getElementById('sections').hidden = false;
  if (IN_APP && !PLAY_NAME) {
    document.getElementById('appControls').hidden = false;
    document.getElementById('sections').hidden = false;
    var startBtn = document.getElementById('startBtn'), stopBtn = document.getElementById('stopBtn');
    function api(path, method) { return fetch(path, { method: method || 'GET' }).then(function (r) { return r.json(); }); }
    function poll() {
      api('/api/status').then(function (s) {
        startBtn.disabled = s.running; stopBtn.disabled = !s.running;
        startBtn.hidden = !!s.running; stopBtn.hidden = !s.running;   // one button: the one that applies
        if (!s.running && s.message) { status(false, 'Bridge stopped'); offlineText.textContent = s.message; }
      }).catch(function () { });
    }
    startBtn.onclick = function () { startBtn.disabled = true; api('/api/start', 'POST').then(function (s) { if (s.message) offlineText.textContent = s.message; poll(); setTimeout(connect, 1500); }); };
    stopBtn.onclick = function () { stopBtn.disabled = true; api('/api/stop', 'POST').then(poll); };
    setInterval(poll, 1500); poll();
    api('/api/prefs').then(function (pf) { if (valid(pf.order)) { order = pf.order; layout(); } }).catch(function () { });
    // UF8 LAYER 1-3: which function each holds (one key each; a choice swaps with the key that had it)
    var LF = [['daw', 'DAW'], ['instruments', 'Instruments'], ['midicc', 'MIDI CC']];
    var lbox = document.getElementById('layers');
    function drawLayers(d) {
      lbox.innerHTML = '';
      lbox.appendChild(document.createTextNode('Layers'));
      lbox.title = 'What the UF8\u2019s LAYER 1\u20133 keys hold: DAW Control, Instruments, MIDI CC (each on one key)';
      d.keys.forEach(function (f, i) {
        var lab = document.createElement('label'), sel = document.createElement('select');
        lab.className = 'lyr';
        lab.appendChild(document.createTextNode(String(i + 1)));
        LF.forEach(function (o) {
          var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1];
          if (o[0] === f) op.selected = true; sel.appendChild(op);
        });
        sel.onchange = function () {
          fetch('/api/layers', { method: 'POST', body: JSON.stringify({ key: i, function: sel.value }) })
            .then(function (r) { return r.json(); }).then(drawLayers);
        };
        lab.appendChild(sel);
        lbox.appendChild(lab);
      });
      lbox.hidden = false; document.getElementById('layersSep').hidden = false;
    }
    api('/api/layers').then(drawLayers).catch(function () { });
  }
  layout();
})();

// the View menu closes on a click anywhere else
document.addEventListener('click', function (e) {
  var d = document.getElementById('viewMenu');
  if (d && d.open && !d.contains(e.target)) d.open = false;
});
