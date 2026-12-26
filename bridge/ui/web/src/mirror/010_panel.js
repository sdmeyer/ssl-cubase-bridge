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
  var ICON_PATHS = window.SSLIcons ? SSLIcons.PATHS : {};   // icons.js
  function key(p, x, y, o, lampOf, pressName) {
    var w = o.w || 15, h = o.h || w;
    var r = p.rect(x - w / 2, y - h / 2, w, h, { rx: p.S(o.round ? h / 2 : 1.6),
      fill: o.light ? '#d9dadc' : Look.DARK, stroke: o.light ? '#9a9ca0' : '#4a4c51', 'stroke-width': 1 });
    if (pressName) r.setAttribute('data-key', pressName);
    var icon = null;
    if (ICON_PATHS[o.icon]) {                     // a drawn icon (cycle, metronome), stroked
      var sc = p.S(w * 0.72 / 24);
      icon = el('path', { d: ICON_PATHS[o.icon], fill: 'none', stroke: '#9a9da3', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
                          transform: 'translate(' + (p.X(x) - 12 * sc) + ' ' + (p.Y(y) - 12 * sc) + ') scale(' + sc + ')' }, p.svg);
      icon.isPath = true;
    } else if (o.icon) icon = p.text(x, y + (o.iconSize || 7) * 0.36, o.iconSize || 7, o.icon, { fill: o.light ? '#222' : '#9a9da3' });
    if (o.label) p.label(x, p.below(y + h / 2), 0, o.label, { fill: '#c8cacd' });
    p.ups.push(function (st) {
      var c = lampOf ? lampOf(st) : null, on = Look.any(c);
      if (!o.light) r.setAttribute('fill', on ? rgb(c) : Look.DARK);
      if (icon && !o.light) icon.setAttribute(icon.isPath ? 'stroke' : 'fill', on ? Look.ink(c) : '#9a9da3');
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
      dots.push(p.circle(x + rad * Math.sin(a), y - rad * Math.cos(a), 1.35, { fill: '#2b3216' }));
    }
    p.ups.push(function (st) {
      var lv = levelsOf(st) || [];
      for (var i = 0; i < n; i++) {
        var v = lv[i] || 0;
        dots[i].setAttribute('fill', v > 0.02 ? colour : '#2b3216');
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

