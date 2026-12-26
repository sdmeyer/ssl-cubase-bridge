// Faceplates for the mapping pages: the UF8, the UC1 and the UF1's big screen, drawn in the
// same coordinates as the mirror (mirror.js: SSL's panel drawings, measured off the user
// guides), so each mapping page has the proportions of the controller it maps.
//
// A face is an SVG of the panel (decoration) with HTML controls laid over it in percent of the
// panel, so they scale with it. Text sizes are in container units with a floor, so labels stay
// readable on a small window. The page wires the controls: each control model has
//   { label, value, title, empty, sel, on, fixed, dim, wire(element) }
// and wire() adds the clicks, drags and drops.
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var MIN_LABEL = 5.8;                            // px: the smallest printed panel label

  function svgEl(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function div(cls, text, parent) {
    var e = document.createElement('div');
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  // a panel x0..x0+w, y0..y0+h in drawing units
  // full: the controller's whole depth in drawing units when the panel is only part of it (the UF1's screen)
  function Panel(host, name, x0, y0, w, h, face, full) {
    var box = div('face face-' + name.toLowerCase(), null, host);
    box.style.aspectRatio = w + ' / ' + h;
    if (host && host.style) host.style.setProperty('--ar', (w / h).toFixed(4));   // mapping.css sizes the wrap from it
    var svg = svgEl('svg', { viewBox: x0 + ' ' + y0 + ' ' + w + ' ' + h, preserveAspectRatio: 'none' }, box);
    var defs = svgEl('defs', {}, svg);
    var g = svgEl('linearGradient', { id: 'ff' + name, x1: 0, y1: 0, x2: 0.2, y2: 1 }, defs);
    svgEl('stop', { offset: 0, 'stop-color': face || '#3a3c40' }, g);
    svgEl('stop', { offset: 1, 'stop-color': '#232427' }, g);
    var c = svgEl('radialGradient', { id: 'fc' + name, cx: '38%', cy: '32%', r: '75%' }, defs);
    svgEl('stop', { offset: 0, 'stop-color': '#4a4c51' }, c);
    svgEl('stop', { offset: 1, 'stop-color': '#08090a' }, c);
    svgEl('rect', { x: x0 + 1, y: y0 + 1, width: w - 2, height: h - 2, rx: 6, fill: 'url(#ff' + name + ')', stroke: '#55575c', 'stroke-width': 1.2 }, svg);
    var p = { box: box, svg: svg, name: name, texts: [] };
    // as on the Controllers page: every printed label one size (8.5 of 720 units, the depth of
    // every controller), and a label under a key the same gap below its bottom edge
    p.k = 720 / (full || h);
    p.L = 8.5 / p.k;
    p.below = function (y) { return y + 11 / p.k; };
    // printed labels: their drawing size, but never under MIN_LABEL px on screen
    var fit = function () {
      var k = box.clientWidth / w;
      if (!k) return;
      p.texts.forEach(function (t) { t[0].setAttribute('font-size', Math.max(t[1], MIN_LABEL / k).toFixed(2)); });
    };
    if (window.ResizeObserver) new ResizeObserver(fit).observe(box);
    p.rect = function (x, y, ww, hh, a) { a = a || {}; a.x = x; a.y = y; a.width = ww; a.height = hh; return svgEl('rect', a, svg); };
    p.circle = function (x, y, r, a) { a = a || {}; a.cx = x; a.cy = y; a.r = r; return svgEl('circle', a, svg); };
    p.line = function (x1, y1, x2, y2, a) {
      a = a || {}; a.x1 = x1; a.y1 = y1; a.x2 = x2; a.y2 = y2;
      if (!a.stroke) a.stroke = '#6a6d73';
      if (!a['stroke-width']) a['stroke-width'] = 0.7;
      return svgEl('line', a, svg);
    };
    p.text = function (x, y, size, s, a) {
      size = Math.max(size, 6 / p.k);                  // no text under 6 of 720 units, as on the Controllers page
      a = a || {}; a.x = x; a.y = y; a['font-size'] = size;
      if (!a.fill) a.fill = '#c8cacd';
      if (!a['text-anchor']) a['text-anchor'] = 'middle';
      a['class'] = 'flbl';
      var t = svgEl('text', a, svg); t.textContent = s;
      p.texts.push([t, size]);
      return t;
    };
    p.label = function (x, y, s, a) { return p.text(x, y, p.L, s, a); };
    // an HTML box over the panel at x, y (top left), w x h, in drawing units
    p.at = function (cls, x, y, ww, hh, parent) {
      var d = div(cls, null, parent || box);
      var P = parent ? parent.__frame : { x: x0, y: y0, w: w, h: h };
      d.style.left = ((x - P.x) / P.w * 100) + '%';
      d.style.top = ((y - P.y) / P.h * 100) + '%';
      d.style.width = (ww / P.w * 100) + '%';
      d.style.height = (hh / P.h * 100) + '%';
      d.__frame = { x: x, y: y, w: ww, h: hh };
      return d;
    };
    p.centre = function (cls, x, y, ww, hh, parent) { return p.at(cls, x - ww / 2, y - hh / 2, ww, hh, parent); };
    // font size: `units` of the drawing, never smaller than `min` px
    p.fs = function (node, units, min) { node.style.fontSize = 'max(' + (min || 8) + 'px, ' + (units / w * 100).toFixed(3) + 'cqw)'; };
    return p;
  }

  // a key centred on (x, y), drawn (not a control)
  function deadKey(p, x, y, ww, hh, label, o) {
    o = o || {};
    var r = p.rect(x - ww / 2, y - hh / 2, ww, hh, { rx: 1.4, fill: o.fill || '#1c1d20', stroke: '#4a4c51', 'stroke-width': 0.6 });
    var t = o.icon ? p.text(x, y + 2.2, 6, o.icon, { fill: o.iconFill || '#8a8d93' }) : null;
    if (label) p.label(x, p.below(y + hh / 2), label);
    return { r: r, t: t };
  }

  // ------------------------------------------------------------ live: the controllers' own colours
  // The UF8's track colours (the bridge's mirror, /state) and which LAYER key holds each layer
  // (/api/layers), every few seconds; the drawings repaint themselves (painters drop out once
  // their drawing has left the page).
  var BRIDGE = location.port === '8760' ? '' : 'http://127.0.0.1:8760';
  var PALETTE = { 1: [184, 188, 255], 2: [255, 32, 32], 3: [32, 224, 64], 4: [32, 64, 255], 5: [16, 224, 240], 6: [192, 32, 255],
                  7: [255, 224, 0], 8: [255, 138, 0], 9: [80, 32, 255], 10: [160, 255, 160], 11: [192, 128, 255], 12: [156, 158, 255] };
  var live = { layers: null, layerRgb: null, colours: null }, painters = [];
  function livePaint() { painters = painters.filter(function (f) { try { return f() !== false; } catch (e) { return false; } }); }
  function liveLoad() {
    if (!painters.length && live.layers && live.colours) return;
    fetch('/api/layers', { cache: 'no-store' }).then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.keys && (String(d.keys) !== String(live.layers) || String(d.colours) !== String(live.layerRgb))) {
          live.layers = d.keys; live.layerRgb = d.colours || null; livePaint();
        }
      }).catch(function () { });
    fetch(BRIDGE + '/state', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (st) {
      var ss = st && st.uf8 && st.uf8.strips;
      if (!ss) return;
      var c = ss.map(function (x) { return x.name || x.colour ? x.colour || 0 : 0; });
      if (String(c) !== String(live.colours)) { live.colours = c; livePaint(); }
    }).catch(function () { });
  }
  liveLoad();
  setInterval(liveLoad, 3000);
  // ------------------------------------------------------------ touch to select
  // The bridge's mirror reports the last control a hand used (state.bridge.hand: dev uf8 / uf1 /
  // uc1, kind key / pot / fader, id); the mapping pages select it. Follow is on unless turned off
  // (localStorage mapping.follow = '0').
  var hands = [], handSeq = null, handES = null;
  function follow() { try { return localStorage.getItem('mapping.follow') !== '0'; } catch (e) { return true; } }
  function handStart() {
    if (handES || !window.EventSource) return;
    try { handES = new EventSource(BRIDGE + '/events'); } catch (e) { return; }
    handES.onmessage = function (e) {
      var st; try { st = JSON.parse(e.data); } catch (x) { return; }
      var h = st && st.bridge && st.bridge.hand;
      if (!h) { if (handSeq === null) handSeq = 0; return; }
      if (handSeq === null || h.seq < handSeq) { handSeq = h.seq; return; }   // what was there before we came
      if (h.seq === handSeq) return;
      handSeq = h.seq;
      if (!follow() || Date.now() / 1000 - h.t > 3) return;
      hands = hands.filter(function (f) { try { return f(h, st) !== false; } catch (x) { return true; } });
    };
  }
  // fn(hand, state): return false to stop listening
  function onHand(fn) { hands.push(fn); handStart(); }
  function followToggle() {                     // "Follow the controller" for a page's head
    var l = document.createElement('label'); l.className = 'follow';
    l.title = 'Touch a fader, turn a V-Pot or press a key on the controller to pick it here';
    var c = document.createElement('input'); c.type = 'checkbox'; c.checked = follow();
    c.onchange = function () { setFollow(c.checked); };
    l.appendChild(c); l.appendChild(document.createTextNode(' Follow the controller'));
    return l;
  }
  function setFollow(on) { try { localStorage.setItem('mapping.follow', on ? '1' : '0'); } catch (e) { } }

  function rgbOf(i) { var c = live.colours && PALETTE[live.colours[i]]; return c || null; }
  function css(c, a) { return a === undefined ? 'rgb(' + c.join(',') + ')' : 'rgba(' + c.join(',') + ',' + a + ')'; }
  function bright(c) { return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2] > 150; }
  function onPage(p) { return document.body.contains(p.box); }
  function deadKnob(p, x, y, r, colour) {
    p.circle(x, y + r * 0.08, r * 1.08, { fill: '#050506' });
    p.circle(x, y, r, { fill: colour || 'url(#fc' + p.name + ')', stroke: '#6a6c72', 'stroke-width': 0.6 });
  }
  function classes(base, c) {
    return base + (c.empty ? ' none' : '') + (c.sel ? ' sel' : '') + (c.on ? ' on' : '') + (c.fixed ? ' fixed' : '') +
      (c.dim ? ' dim' : '') + (c.custom ? ' custom' : '');
  }
  function wire(node, c) {
    node.title = c.title || '';
    if (c.wire && !c.fixed) c.wire(node);
  }

  // the eight strips (screens, V-Pots, SOLO / CUT / SEL, faders), with their controls when the
  // page maps them (strips: [{ key, vpot, fader, band }] x 8), else drawn only
  var STATIC = { key: { fixed: true }, vpot: { fixed: true }, fader: { fixed: true } };
  function uf8Strips(p, strips) {
    p.rect(154, 289, 587, 421, { rx: 4, fill: '#17181a' });   // the dark area behind the eight strips, as on the UF8
    p.rect(158, 322, 579, 79, { rx: 2, fill: '#0b0c0d', stroke: '#45474c' });
    var MARKS = [['12', 500.5], ['6', 519], ['0', 536.5], ['5', 555], ['10', 572.5], ['20', 598.5],
                 ['30', 619], ['40', 638.5], ['60', 657], ['\u221e', 671.5]];
    var bands = [], sels = [];
    for (var i = 0; i < 8; i++) (function (i) {
      var dx = i * 69.8, cx = 201.5 + dx, s = strips ? strips[i] : STATIC;
      // soft key above the screen
      p.line(cx, 306, cx, 322);
      var k = p.centre(classes('fk fkey', s.key), cx, 300.5, 22, 11);
      wire(k, s.key);
      // the strip LCD, as the UF8 lays it out (guide p174): top zone = the soft key's label;
      // number on the colour band; name = the fader's label, readout = its value; the bottom
      // line = the V-Pot's label and value, over its readout bar
      var L = 175 + dx, T = 328.5, W = 53.5, H = 65.5;
      var lcd = p.at('flcd', L, T, W, H);
      var row = function (cls, c, units, min) {
        var d = div(c ? classes('lz ' + cls, c) : 'lz ' + cls, null, lcd);
        p.fs(d, units, min);
        if (c) wire(d, c);
        return d;
      };
      row('zone', s.key, 6.5, 8).textContent = s.key.label || '';
      var band = row('band', null, 5, 7);
      div('n', String(i + 1), band); div('t', s.band || '', band);
      bands.push(band);
      div('tx', s.fader.label || '', row('name', s.fader, 9.5, 9));   // in a span: long names end in …
      div('tx', s.fader.value || '', row('ro', s.fader, 7, 8));
      var low = row('low', s.vpot, 6, 8);
      div('l', s.vpot.label || '', low);
      var vv = s.vpot.value || '';                    // the UF8 has one short line: the value only if it fits
      if (vv && (s.vpot.label || '').length + vv.length <= 11) div('v', vv, low);
      var bar = div('bar', null, low); div('f', null, bar).style.width = Math.round((s.vpot.pos === undefined ? 0 : s.vpot.pos) * 100) + '%';
      // V-Pot
      p.line(cx, 401, cx, 418);
      deadKnob(p, cx, 434, 12);
      p.circle(cx, 434, 16, { fill: 'none', stroke: '#8a8d93', 'stroke-width': 0.5, 'stroke-dasharray': '75 26', transform: 'rotate(135 ' + cx + ' 434)' });
      var pot = p.centre(classes('fk fpot', s.vpot), cx, 434, 26, 26);
      wire(pot, s.vpot);
      p.label(cx, 456, String(i + 1), { fill: '#c8cacd' });
      // SOLO / CUT / SEL (not mapped)
      deadKey(p, 178 + dx, 485, 15, 15, 'SOLO'); deadKey(p, 178 + dx, 515.5, 15, 15, 'CUT');
      sels.push(deadKey(p, 178 + dx, 544.5, 15, 15, 'SEL').r);
      // fader: slot, scale, cap
      MARKS.forEach(function (mk) {
        p.circle(222.5 + dx, mk[1], 0.6, { fill: '#c8cacd' });
        var t = p.label(224.5 + dx, mk[1] + 2.6 / p.k, mk[0], { 'text-anchor': 'start', fill: '#c8cacd' });
        if (mk[0] === '\u221e') { t.setAttribute('font-size', (p.L * 1.45).toFixed(2)); p.texts[p.texts.length - 1][1] = p.L * 1.45; }
      });
      p.rect(208 + dx - 1.6, 487.5, 3.2, 197.5, { rx: 1.6, fill: '#060607', stroke: '#45474c', 'stroke-width': 0.6 });
      var fz = p.at(classes('fk ffdr', s.fader), 208 + dx - 13, 482, 26, 208);
      var pos = s.fader.pos === undefined ? 0.79 : Math.max(0, Math.min(1, s.fader.pos));
      var capY = 671.5 - (671.5 - 500.5) * pos;
      var cap = p.centre('cap', 208 + dx, capY, 19.5, 46, fz);
      for (var r = 1; r < 8; r++) div(r === 4 ? 'ln mid' : 'ln', null, cap).style.top = (r * 12.5) + '%';
      wire(fz, s.fader);
      if (i < 7) p.line(236.5 + dx, 425, 236.5 + dx, 682, { stroke: '#5a5c61' });
    })(i);
    // the track colours: the colour band and the SEL key (dim), as the Controllers page shows them
    painters.push(function () {
      if (!onPage(p)) return false;
      for (var k = 0; k < 8; k++) {
        var c = rgbOf(k), b = bands[k];
        b.style.background = c ? css(c) : '';
        b.style.color = c ? (bright(c) ? '#111' : '#f4f4f4') : '';
        var t = b.querySelector('.t'); if (t) t.style.color = c ? (bright(c) ? '#222' : '#fff') : '';
        sels[k].setAttribute('fill', c ? css(c.map(function (x) { return Math.round(x * 0.45); })) : '#1c1d20');
      }
    });
    livePaint();
    return bands;
  }

  // ------------------------------------------------------------ UF8
  // m: { layer: 2 | 3, page: 0..4 | null, pageNames: [...], onPage(i),
  //      strips: [{ key: C, vpot: C, fader: C, band: 'text on the colour band' } x 8] }
  function uf8(host, m) {
    var p = Panel(host, 'UF8', 52, 275, 785, 482);
    uf8Strips(p, m.strips);

    // left section: LAYER lit for the layer this page maps; the rest drawn only
    p.label(90.5, 301, 'LAYER'); p.label(123, 301, 'QUICK');
    var lkeys = [];
    for (var j = 0; j < 3; j++) {
      lkeys.push(deadKey(p, 90.5, 315.5 + j * 24.5, 15, 15, '', { icon: String(j + 1) }));
      deadKey(p, 123, 315.5 + j * 24.5, 15, 15, '', { icon: String(j + 1) });
    }
    // lit: the LAYER key you gave this page's layer (Controllers bar, Layers), else m.layer
    painters.push(function () {
      if (!onPage(p)) return false;
      var on = m.layerFunc && live.layers ? live.layers.indexOf(m.layerFunc) + 1 : m.layer;
      // each LAYER key in the colour you gave its layer (Key Mapping), as the UF8 lights it:
      // bright for this page's layer, dim for the others
      lkeys.forEach(function (k, n) {
        var c = live.layerRgb && live.layerRgb[n], lit = on === n + 1;
        if (!c) { k.r.setAttribute('fill', lit ? '#b8bcc4' : '#1c1d20'); if (k.t) k.t.setAttribute('fill', lit ? '#111' : '#8a8d93'); return; }
        var f = lit ? 1 : 0.32, rgb = c.map(function (x) { return Math.round(x * f + 28 * (1 - f)); });
        k.r.setAttribute('fill', 'rgb(' + rgb.join(',') + ')');
        if (k.t) k.t.setAttribute('fill', lit && (rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114) > 150 ? '#111' : '#f2f2f2');
      });
    });
    livePaint();
    deadKey(p, 106.5, 391, 15, 15, '360\u00b0');
    p.line(62, 428.5, 150, 428.5);
    p.label(106.5, 441, 'SEND / PLUGIN');
    for (var s2 = 0; s2 < 8; s2++) deadKey(p, s2 % 2 ? 123 : 90.5, 460 + Math.floor(s2 / 2) * 24.5, 15, 15, '', { icon: String(s2 + 1) });
    deadKey(p, 90.5, 559, 15, 15, 'PLUGIN'); deadKey(p, 123, 559, 15, 15, 'CHANNEL');
    deadKey(p, 90.5, 592.5, 15, 15, '', { icon: '\u25c0' }); deadKey(p, 123, 592.5, 15, 15, '', { icon: '\u25b6' });
    p.label(106.5, p.below(600), 'PAGE');
    deadKey(p, 106.5, 625, 15, 15, 'FLIP', { fill: '#141416' });
    p.line(62, 654, 150, 654);
    p.label(106.5, 670, 'AUTOMATION');
    ['OFF', 'READ', 'WRITE'].forEach(function (n, j) { deadKey(p, 80.5 + j * 26.2, 691.5, 15, 15, n); });
    ['TRIM', 'LATCH', 'TOUCH'].forEach(function (n, j) { deadKey(p, 80.5 + j * 26.2, 723.5, 15, 15, n); });

    // right section: SOFT KEYS 1-5 pick the page (LAYER 2)
    p.label(786, 299, 'SOFT KEYS');
    deadKey(p, 759.5, 321.5, 15, 15, 'V-POT');
    [[785.5, 321.5], [811.5, 321.5], [759.5, 360], [785.5, 360], [811.5, 360]].forEach(function (xy, n) {
      if (m.page === null || m.page === undefined) { deadKey(p, xy[0], xy[1], 15, 15, String(n + 1)); return; }
      var b = p.centre('fk fsoft' + (m.page === n ? ' on' : ''), xy[0], xy[1], 15, 15);
      p.fs(b, 6.5, 8);
      b.textContent = String(n + 1);
      b.title = 'SOFT ' + (n + 1) + ': ' + ((m.pageNames || [])[n] || '');
      b.onclick = function () { m.onPage(n); };
      p.label(xy[0], p.below(xy[1] + 7.5), ((m.pageNames || [])[n] || '').slice(0, 7), { fill: m.page === n ? '#e8a0e8' : '#8a8d93' });
    });
    deadKey(p, 766.5, 426, 15, 15, 'PAN'); deadKey(p, 804, 426, 15, 15, 'FINE');
    p.label(786, 469, 'SELECTION MODE');
    deadKey(p, 759.5, 481.5, 15, 15, 'NORM'); deadKey(p, 785.5, 481.5, 15, 15, 'REC'); deadKey(p, 811.5, 481.5, 15, 15, 'AUTO');
    p.line(752, 520, 830, 520);
    deadKnob(p, 786, 551.5, 20);
    p.label(786, 583, 'CHANNEL');
    deadKey(p, 759.5, 600, 15, 15, 'NAV'); deadKey(p, 785.5, 600, 15, 15, 'NUDGE'); deadKey(p, 811.5, 600, 15, 15, 'FOCUS');
    deadKey(p, 773, 631, 15, 15, '', { icon: '\u25c0' }); deadKey(p, 799, 631, 15, 15, '', { icon: '\u25b6' });
    p.label(786, p.below(638.5), 'BANK');
    p.line(752, 661.5, 830, 661.5);
    p.circle(785.5, 706, 24, { fill: 'none', stroke: '#6a6d73', 'stroke-width': 0.7 });
    deadKey(p, 785.5, 679, 15, 15, '', { icon: '\u25b2' }); deadKey(p, 759.5, 706, 15, 15, '', { icon: '\u25c0' });
    deadKey(p, 785.5, 706, 15, 15, '', { icon: '\u25cf' }); deadKey(p, 811.5, 706, 15, 15, '', { icon: '\u25b6' });
    deadKey(p, 785.5, 732, 15, 15, '', { icon: '\u25bc' });
    p.text(824, 750, 8, 'UF8', { fill: '#d6d8dc', 'font-weight': 700, 'text-anchor': 'end' });
    return p;
  }

  // ------------------------------------------------------------ UC1
  // the knobs and keys, with the ids the UC1 maps use (maps.json "uc1": knob numbers, keys "b<id>")
  var GREY = '#c9cacc', RED = '#c8282a', GREEN = '#2f7a3a', BLUE = '#4a86c0', BLACK = '#141414', DARK = '#26272a';
  var UC1_KNOBS = [
    // id, x, y, cap, printed label, section ('cs' channel strip, 'bc' bus compressor)
    ['0', 166, 411, GREY, 'LPF', 'cs'], ['1', 232.5, 449, GREY, 'HPF', 'cs'],     // LPF on top, as on the panel
    ['2', 166, 541.5, RED, 'GAIN', 'cs'], ['3', 232.5, 580, RED, 'FREQ', 'cs'],
    ['4', 166, 635, GREEN, 'GAIN', 'cs'], ['5', 232.5, 673.5, GREEN, 'FREQ', 'cs'], ['6', 166, 712.5, GREEN, 'Q', 'cs'],
    ['7', 166, 806.5, BLUE, 'GAIN', 'cs'], ['8', 232.5, 845, BLUE, 'FREQ', 'cs'], ['9', 166, 883.5, BLUE, 'Q', 'cs'],
    ['10', 232.5, 937.5, BLACK, 'FREQ', 'cs'], ['11', 166, 976.5, BLACK, 'GAIN', 'cs'],
    ['12', 328, 776, GREY, 'GAIN', 'cs'], ['22', 591, 776, GREY, 'GAIN', 'cs'],
    ['18', 420.5, 542.5, BLUE, 'THRESHOLD', 'bc'], ['19', 498.5, 542.5, BLUE, 'MAKE UP', 'bc'],
    ['16', 420.5, 620.5, BLUE, 'ATTACK', 'bc'], ['17', 498.5, 620.5, BLUE, 'RELEASE', 'bc'],
    ['14', 420.5, 698.5, BLUE, 'RATIO', 'bc'], ['15', 420.5, 776.5, BLUE, 'S/C HPF', 'bc'], ['20', 498.5, 776.5, BLUE, 'MIX', 'bc'],
    ['29', 686, 464, GREY, 'RATIO', 'cs'], ['28', 753, 501, GREY, 'THRESHOLD', 'cs'], ['27', 686, 541.5, GREY, 'RELEASE', 'cs'],
    ['26', 686, 647.5, DARK, 'RANGE', 'cs'], ['25', 753, 685, DARK, 'THRESHOLD', 'cs'],
    ['23', 686, 725, DARK, 'RELEASE', 'cs'], ['24', 753, 764, DARK, 'HOLD', 'cs']];
  var UC1_KEYS = [
    // id, x, y, size, printed label, label side (-1 left, 1 right, 0 none), section, LED offset
    ['b8', 247, 519.5, 15, 'BELL', -1, 'cs', 14], ['b9', 247, 743.5, 15, 'E', -1, 'cs', 14], ['b10', 247, 774.5, 15, 'IN', -1, 'cs', 14],
    ['b11', 247, 989, 15, 'BELL', -1, 'cs', 14], ['b20', 764, 413.5, 15, 'FAST ATTACK', -1, 'cs', 15], ['b21', 764, 445, 15, 'PEAK', -1, 'cs', 15],
    ['b22', 672.5, 593, 15, 'IN', 1, 'cs', -15], ['b23', 672.5, 791, 15, 'EXPAND', 1, 'cs', -13],
    ['b24', 672.5, 822, 15, 'FAST ATTACK', 1, 'cs', -13], ['b26', 672.5, 894, 15, 'S/C LISTEN', 1, 'cs', -13]];

  // m: { controls: { id: C }, active: 'cs' | 'bc' | '' }; C.label is the short name shown under it
  function uc1(host, m) {
    var p = Panel(host, 'UC1', 90, 365, 742.5, 657.5, '#55575c');
    p.rect(282.5, 365, 92.5, 451, { fill: '#17181a' });
    p.rect(378.5, 365, 164, 451, { fill: '#626469' });
    p.rect(545, 365, 92.5, 451, { fill: '#17181a' });
    p.rect(282.5, 816, 355, 206.5, { fill: '#17181a' });         // CHANNEL knob and screen: as dark as the meters
    // section titles and the panel's printing
    var T = function (x, y, s, a) { return p.label(x, y, s, a || { fill: '#f0f0f0', 'font-weight': 700 }); };
    T(118, 489, 'FILTERS', { fill: '#f0f0f0', 'font-weight': 700, 'text-anchor': 'start' });
    p.line(110, 504, 266, 504, { stroke: '#cfcfcf' });
    T(132, 521, 'HF'); T(136, 680, 'HMF'); T(128, 769, 'EQ'); T(136, 850, 'LMF'); T(132, 950, 'LF');
    T(328, 390, 'INPUT'); T(591, 390, 'OUTPUT'); T(460.5, 390, 'BUS COMPRESSOR');
    T(773, 395, 'COMPRESSOR'); T(782, 820, 'GATE/'); T(782, 828, 'EXPANDER'); T(785, 860, 'CHANNEL');
    p.line(660, 844, 806, 844, { stroke: '#cfcfcf' });
    // meters, the GR meter and the centre panel, drawn only
    var ROWS = [408, 429, 450, 471, 492, 513, 534, 555, 575.5, 596.5, 617.5, 638.5, 659.5, 680.5, 701.5, 722.5];
    ROWS.forEach(function (y) {
      [313, 343, 576, 606].forEach(function (x) { p.circle(x, y, 2.2, { fill: '#202020' }); });
    });
    p.rect(405, 403, 110, 94, { rx: 2, fill: '#1b1c1e', stroke: '#0a0a0a', 'stroke-width': 1.5 });
    p.rect(409, 407, 102, 70, { rx: 1.5, fill: '#2c2e31' });
    p.text(458, 455, 4.4, 'dB', { fill: '#e8e8e8' });
    p.line(458, 470, 458, 424, { stroke: '#f2f2f2', 'stroke-width': 1, transform: 'rotate(-50 458 470)' });
    p.rect(758, 560, 38, 66, { fill: 'none', stroke: '#cfcfcf', 'stroke-width': 0.6 });
    p.rect(302.5, 851.5, 55, 21, { fill: '#120404' });
    p.rect(378.5, 834, 84, 68.5, { fill: '#000' });
    p.rect(381.5, 835, 78, 8, { fill: '#f4f4f4' });
    deadKnob(p, 328, 925, 19); p.label(328, 965, 'CHANNEL', { fill: '#e8e8e8' });
    deadKnob(p, 517.5, 857.5, 15); p.label(517.5, 926, 'BUS', { fill: '#e8e8e8' }); p.label(517.5, 926 + 9.5 / p.k, 'COMP', { fill: '#e8e8e8' });
    [['\u2190', 396.5], ['CONFIRM', 445], ['ROUTING', 493.5], ['PRESETS', 542]].forEach(function (r) {
      p.circle(r[1], 940, 7.5, { fill: '#d9dadc', stroke: '#9a9ca0', 'stroke-width': 0.6 });
      p.label(r[1], p.below(947.5), r[0], { fill: '#e8e8e8' });
    });
    deadKey(p, 498.5, 697.5, 28, 28, '', { fill: '#d9dadc' }); p.label(498.5, p.below(711.5), 'IN', { fill: '#e8e8e8' });
    [['\u00d8', 862.5], ['SOLO CLEAR', 935]].forEach(function (k) {
      p.rect(665, k[1] - 7.5, 15, 15, { rx: 1.4, fill: '#d9dadc', stroke: '#9a9ca0', 'stroke-width': 0.6 });
      p.label(683.5, k[1] + p.L * 0.35, k[0], { 'text-anchor': 'start', fill: '#f0f0f0' });
    });
    [[776.5, 894, 'IN'], [672.5, 970, 'SOLO'], [719.5, 970, 'CUT'], [776.5, 970, 'FINE']].forEach(function (k) {
      p.rect(k[0] - 13.5, k[1] - 13.5, 27, 27, { rx: 1.4, fill: '#d9dadc', stroke: '#9a9ca0', 'stroke-width': 0.6 });
      p.label(k[0], p.below(k[1] + 13.5), k[2], { fill: '#f0f0f0' });
    });
    p.text(824, 1013, 11, 'UC1', { fill: '#d6d8dc', 'font-weight': 700, 'text-anchor': 'end' });
    // dim the section the plug-in isn't on
    if (m.active === 'bc') { p.rect(90, 365, 192.5, 657.5, { fill: '#000', opacity: 0.45 }); p.rect(637.5, 365, 195, 657.5, { fill: '#000', opacity: 0.45 }); }
    if (m.active === 'cs') p.rect(378.5, 365, 164, 451, { fill: '#000', opacity: 0.45 });
    if (!m.active) p.rect(90, 365, 742.5, 657.5, { fill: '#000', opacity: 0.35 });

    UC1_KNOBS.forEach(function (k) {
      var c = m.controls[k[0]] || { empty: true };
      for (var i = 0; i < 11; i++) {
        var a = (-135 + 27 * i) * Math.PI / 180;
        p.circle(k[1] + 21 * Math.sin(a), k[2] - 21 * Math.cos(a), 1.35, { fill: c.empty ? '#3a2a18' : '#ffa21f', opacity: c.empty ? 0.8 : 0.55 });
      }
      deadKnob(p, k[1], k[2], 13.5, k[3]);
      p.circle(k[1] - 3.4, k[2] - 4, 6, { fill: '#fff', opacity: 0.18 });
      var hit = p.centre(classes('fk upot', c), k[1], k[2], 34, 34);
      wire(hit, c);
      p.label(k[1], k[2] + 22, k[4], { fill: '#e8e8e8' });
      var t = p.centre(classes('umap', c), k[1], k[2] + 33, 70, 11);
      p.fs(t, 6.6, 10);
      t.textContent = c.empty ? '\u2014' : c.label;
      wire(t, c);
    });
    UC1_KEYS.forEach(function (k) {
      var c = m.controls[k[0]] || { empty: true }, sz = k[3];
      var hit = p.centre(classes('fk ukey', c), k[1], k[2], sz, sz);
      wire(hit, c);
      p.circle(k[1] + k[7], k[2], 2.7, { fill: c.empty ? '#2a2a2a' : '#ffa21f', stroke: '#111', 'stroke-width': 0.5 });
      if (k[5]) p.label(k[1] + k[5] * (sz / 2 + 3), k[2] + p.L * 0.35, k[4],
                       { fill: '#f0f0f0', 'text-anchor': k[5] < 0 ? 'end' : 'start' });
      var t = p.centre(classes('umap key', c), k[1], k[2] + sz / 2 + 6, 62, 9);
      p.fs(t, 5.6, 9);
      t.textContent = c.empty ? '' : c.label;
      wire(t, c);
    });
    return p;
  }

  // ------------------------------------------------------------ UF1 big screen (EQ graph)
  // m: { soft: [4 labels], title: 'plug-in name', graph(svgHost) fills the graph box, note }
  function uf1Screen(host, m) {
    var BL = 391, BT = 403.5, BW = 279, BH = 160;
    var p = Panel(host, 'UF1S', BL - 14, BT - 52, BW + 28, BH + 66, null, 757.5);
    function bx(f) { return BL + BW * f; } function by(f) { return BT + BH * f; }
    [410.5, 490.5, 570, 650.5].forEach(function (x, i) {
      p.rect(x - 16, 364 - 8.5, 32, 17, { rx: 1.4, fill: '#1c1d20', stroke: '#4a4c51', 'stroke-width': 0.6 });
    });
    p.rect(BL, BT, BW, BH, { fill: '#000', stroke: '#45474c' });
    (m.soft || []).forEach(function (s, i) { p.text(bx(0.13 + i * 0.2425), by(0.095), 7, s, { fill: '#fff', 'font-weight': 700 }); });
    p.line(BL, by(0.135), BL + BW, by(0.135));
    // the plug-in's name where the UF1 shows its timecode: segment lettering, as on the Controllers page
    // (DSEG14: 0.816 em a character, 0.2 em a space); long names get smaller to fit the screen
    var tt = (m.title || '').toUpperCase(), em = 0;
    for (var ci = 0; ci < tt.length; ci++) em += tt[ci] === ' ' ? 0.2 : 0.816;
    var ttl = p.text(bx(0.5), by(0.3) + 1, Math.min(12, em ? BW * 0.9 / em : 12), tt, { fill: '#c8f03c' });
    ttl.setAttribute('class', 'seg');
    p.text(bx(0.135), by(0.5), 6, 'CHANNEL', { fill: '#9a9da3' });
    p.text(bx(0.865), by(0.5), 6, 'SOFT KEYS', { fill: '#9a9da3' });
    p.text(bx(0.865), by(0.67), 6, 'FINE CTRL', { fill: '#9a9da3' });
    var GX = bx(0.265), GY = by(0.455), GW = BW * 0.455, GH = BH * 0.32;
    p.rect(GX, GY, GW, GH, { fill: '#050506', stroke: '#6a6d73', 'stroke-width': 0.6 });
    for (var gx = 1; gx < 10; gx++) p.line(GX + GW * gx / 10, GY, GX + GW * gx / 10, GY + GH, { stroke: '#26282c', 'stroke-width': 0.4 });
    for (var gy = 1; gy < 4; gy++) p.line(GX, GY + GH * gy / 4, GX + GW, GY + GH * gy / 4, { stroke: gy === 2 ? '#3a3c40' : '#26282c', 'stroke-width': 0.4 });
    p.line(BL, by(0.8), BL + BW, by(0.8));
    (m.pots || []).forEach(function (s, i) { p.text(bx(0.125 + i * 0.25), by(0.9), 6, s, { fill: '#fff' }); });
    var g = svgEl('g', {}, p.svg);
    if (m.graph) m.graph(g, GX, GY, GW, GH);
    return p;
  }

  var ICONS = window.SSLIcons ? SSLIcons.HTML : {}, ICON_PATHS = window.SSLIcons ? SSLIcons.PATHS : {};   // icons.js
  window.Faces = { ICONS: ICONS, ICON_PATHS: ICON_PATHS, uf8: uf8, uc1: uc1, uf1Screen: uf1Screen, Panel: Panel, deadKey: deadKey, deadKnob: deadKnob, uf8Strips: uf8Strips,
                   onHand: onHand, follow: follow, setFollow: setFollow, followToggle: followToggle };
})();
