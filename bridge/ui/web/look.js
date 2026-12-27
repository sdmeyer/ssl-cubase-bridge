// How every page draws the same things: loaded by the Controllers page, the Mixer and the mapping
// pages, so a key, a lamp or a colour can't look one way here and another way there (the colours
// themselves are in mirror.css: --on, --pick, --mine). tests/ui/pages.py compares the pages.
//
//   a key lamp       lit: its colour. At rest: its own colour dimmed (white: a mid grey)
//   on               peach (--on): lit buttons, power keys, a knob's level, the UC1's LEDs
//   screens          yellow (--graph): the EQ graph, the time and the UF1's lettering only
//   picked           your accent (--pick, purple to start with): the track, insert, key or list row you chose
//   keys and knobs   raised, lit from above; a lit key or LED glows a little in its colour
//   yours            orange (--mine): changed by you; nothing else is orange
(function () {
  'use strict';
  var REST = [74, 74, 74];                        // a dim white lamp, as ui/mirror.py decodes it
  function coloured(c) { return !!c && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) > 8; }
  function any(c) { return !!c && c[0] + c[1] + c[2] > 24; }
  // a colour at rest (the same sum as ui/mirror.py _lamp_shown)
  function rest(c) {
    if (!any(c)) return null;
    return c.map(function (x) { return Math.round(coloured(c) ? x * 0.32 + 28 * 0.68 : x * REST[0] / 255); });
  }
  // ---- parts with depth, for the SVG drawings (the HTML ones: --k3d, .lit and .led in mirror.css)
  var NS = 'http://www.w3.org/2000/svg', made = 0;
  function el(tag, attrs, parent, before) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.insertBefore(e, before || null);
    return e;
  }
  function gradient(defs, id, stops, across) {
    var g = el('linearGradient', { id: id, x1: 0, y1: 0, x2: across ? 1 : 0, y2: across ? 0 : 1 }, defs);
    stops.forEach(function (s) { el('stop', { offset: s[0], 'stop-color': s[1], 'stop-opacity': s[2] === undefined ? 1 : s[2] }, g); });
  }
  function shades(svg) {                          // one set of gradients per drawing
    if (svg.__shades) return svg.__shades;
    var id = 'lk' + (made++) + '-', defs = el('defs', {}, svg, svg.firstChild);
    gradient(defs, id + 'body', [[0, '#3b3d41'], [0.28, '#85888e'], [0.62, '#6a6d73'], [1, '#2c2d30']], true);
    gradient(defs, id + 'face', [[0, '#fff', 0.34], [0.4, '#fff', 0.06], [0.6, '#000', 0.04], [1, '#000', 0.34]]);
    gradient(defs, id + 'key', [[0, '#fff', 0.3], [0.14, '#fff', 0.12], [0.55, '#fff', 0], [0.84, '#000', 0.1], [0.86, '#000', 0.36], [1, '#000', 0.46]]);
    var f = el('filter', { id: id + 'blur', x: '-60%', y: '-60%', width: '220%', height: '220%' }, defs);
    el('feGaussianBlur', { stdDeviation: 1 }, f);
    return (svg.__shades = id);
  }
  function num(e, a) { return +e.getAttribute(a) || 0; }

  // a knob: its shadow, the grey body showing below the cap, and the cap lit from above. Returns
  // the cap; its pointer runs from the middle to the edge (Look.pointer)
  // (centred as a whole on x, y: the cap sits lift() above it, since the body shows below)
  function drop(rad) { return Math.min(rad * 0.16, 5); }
  function lift(rad) { return (drop(rad) + rad * 0.07) / 2; }
  function knob(svg, x, y, rad, colour) {
    var id = shades(svg), d = drop(rad), cy = y - lift(rad);
    el('circle', { cx: x, cy: cy + d * 1.7, r: rad * 0.97, fill: '#000', opacity: 0.28 }, svg);
    el('circle', { cx: x, cy: cy + d, r: rad * 0.92, fill: 'url(#' + id + 'body)', stroke: '#0c0d0e', 'stroke-width': rad * 0.06, 'data-knob': 'body' }, svg);
    var cap = el('circle', { cx: x, cy: cy, r: rad * 0.85, fill: colour || '#232427', 'data-knob': 'cap' }, svg);
    el('circle', { cx: x, cy: cy, r: rad * 0.83, fill: 'url(#' + id + 'face)', stroke: '#fff', 'stroke-opacity': 0.3, 'stroke-width': rad * 0.05, 'pointer-events': 'none' }, svg);
    return cap;
  }
  // the open line round an encoder (-135 to +135 degrees), the same gap from every knob.
  // unit: how many of the 720 a controller is deep make one unit of this drawing
  function arc(svg, x, y, rad, unit) {
    var rr = rad * 0.94 + 8 / unit, dx = rr * Math.sin(2.36), dy = -rr * Math.cos(2.36);
    el('path', { d: 'M' + (x - dx) + ' ' + (y + dy) + ' A' + rr + ' ' + rr + ' 0 1 1 ' + (x + dx) + ' ' + (y + dy),
                 fill: 'none', stroke: '#9a9da3', 'stroke-width': 1.2 / unit, 'data-arc': rr.toFixed(2), 'data-at': x + ',' + y }, svg);
  }
  // the open circle through a cross of four keys (the UF1's NAV, the UF8's zoom pad): four equal
  // arcs, each stopping the same distance short of the keys. rad: middle to key middles; half: half a key
  function cross(svg, x, y, rad, half, width) {
    var t = Math.asin(half * 1.33 / rad), d = '';
    for (var q = 0; q < 4; q++) {
      var a = q * Math.PI / 2 + t, b = (q + 1) * Math.PI / 2 - t;
      d += 'M' + (x + rad * Math.sin(a)).toFixed(2) + ' ' + (y - rad * Math.cos(a)).toFixed(2) + ' A' + rad + ' ' + rad + ' 0 0 1 ' +
           (x + rad * Math.sin(b)).toFixed(2) + ' ' + (y - rad * Math.cos(b)).toFixed(2) + ' ';
    }
    return el('path', { d: d, fill: 'none', stroke: LINE, 'stroke-width': width, 'data-cross': '' }, svg);
  }
  // the UC1's printed lines between its sections, measured off the front panel in SSL's user guide:
  // under FILTERS, HF / HMF, EQ with its bracket round E and IN, LMF / LF, the dynamics IN key to
  // its meter's bracket, GATE / CHANNEL. p.line works in the drawing's units on both pages
  var UC1_LINES = [[[122.5, 495], [265, 495]], [[135, 589], [183.5, 589], [217, 627.5], [264, 627.5]],
    [[141, 759], [223, 759]], [[264, 720.5], [223, 720.5], [223, 798], [264, 798]],
    [[135, 930.5], [183.5, 930.5], [217, 892], [264, 892]],
    [[699, 593.5], [758, 593.5]], [[797, 557.5], [758, 557.5], [758, 628], [797, 628]], [[656, 844], [797, 844]]];
  // names: the Plugins page prints a parameter under each knob, so the HF / HMF step moves left a little
  function uc1Lines(p, names) {
    UC1_LINES.forEach(function (pts, n) {
      if (names && n === 1) pts = pts.map(function (q, i) { return i === 1 || i === 2 ? [q[0] - 14, q[1]] : q; });
      for (var i = 1; i < pts.length; i++) p.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], { stroke: LINE, 'stroke-linecap': 'round', 'data-uc1line': '' });
    });
  }
  var LINE = '#8a8d93';                           // a line printed on a panel, on every controller

  // dark on a light cap, white on a dark or coloured one
  function pointer(colour) { return colour && colour !== '#141414' && ink(unhex(colour)) === '#111' ? '#2b2c2f' : '#f2f2f2'; }
  function unhex(h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }

  // a key cap out of its flat rect: a recess round it, bevels over it, and a glow while lit.
  // Returns glow([r, g, b] or null)
  function raise(rect) {
    var svg = rect.parentNode, x = num(rect, 'x'), y = num(rect, 'y'), w = num(rect, 'width'), h = num(rect, 'height'), rx = num(rect, 'rx');
    var u = Math.min(w, h), g = u * 0.12, id = shades(svg);           // g: how far up and left the glow sits, so it shows on those two sides
    var halo = el('rect', { x: x - g, y: y - g, width: w, height: h, rx: rx, opacity: 0, 'pointer-events': 'none' }, svg, rect);
    halo.style.filter = 'url(#' + id + 'blur)';
    var blur = svg.querySelector('#' + id + 'blur feGaussianBlur');
    if (!svg.__blur) { svg.__blur = u * 0.08; blur.setAttribute('stdDeviation', svg.__blur); }       // one softness for all the keys
    el('rect', { x: x - u * 0.05, y: y - u * 0.03, width: w + u * 0.1, height: h + u * 0.14, rx: rx * 1.2, fill: '#000', opacity: 0.55, 'pointer-events': 'none' }, svg, rect);
    el('rect', { x: x, y: y, width: w, height: h, rx: rx, fill: 'url(#' + id + 'key)', 'pointer-events': 'none' }, svg, rect.nextSibling);
    return function (c) {
      var on = lit(c);
      if (on) halo.setAttribute('fill', rgb(c));
      halo.setAttribute('opacity', on ? 0.75 : 0);
    };
  }
  // a round LED out of its flat circle: domed, with a halo while lit. Returns set(colour or null, 0-1)
  function led(dot, off) {
    var svg = dot.parentNode, x = num(dot, 'cx'), y = num(dot, 'cy'), rad = num(dot, 'r');
    var halo = [1.9, 1.4].map(function (g) { return el('circle', { cx: x, cy: y, r: rad * g, opacity: 0, 'pointer-events': 'none' }, svg, dot); });
    var core = el('ellipse', { cx: x, cy: y - rad * 0.3, rx: rad * 0.5, ry: rad * 0.35, fill: '#fff', opacity: 0.22, 'pointer-events': 'none' }, svg, dot.nextSibling);
    dot.setAttribute('stroke', '#0c0d0e'); dot.setAttribute('stroke-width', rad * 0.22); dot.setAttribute('fill', off);
    return function (c, v) {
      v = c ? v === undefined ? 1 : v : 0;
      dot.setAttribute('fill', c || off);
      halo.forEach(function (e, i) { if (c) e.setAttribute('fill', c); e.setAttribute('opacity', (v * [0.16, 0.3][i]).toFixed(2)); });
      core.setAttribute('opacity', c ? 0.6 : 0.22);
    };
  }
  function lit(c) { return !!c && Math.max(c[0], c[1], c[2]) >= 128; }      // lit, not at rest
  function rgb(c) { return 'rgb(' + c[0] + ', ' + c[1] + ', ' + c[2] + ')'; }
  function ink(c) { return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2] > 140 ? '#111' : '#f2f2f2'; }

  // ---- the app's palette: the accents (Options), the plug-in kinds' colours and what the key colours offer.
  // sel: the solid colour (--sel in mirror.css); box: its light shade, for boxes, dots and key lamps
  var PALETTE = [['purple', 'Purple', '#7340d8', '#b08cff'], ['blue', 'Blue', '#2563d6', '#79aaff'], ['teal', 'Teal', '#0b7680', '#3fc9d6'], ['green', 'Green', '#2e8443', '#6bdc86'],
    ['yellow', 'Yellow', '#dcc800', '#f2dc3a'], ['orange', 'Orange', '#ff8a1a', '#ffa14a'], ['magenta', 'Magenta', '#c02a7c', '#ff7dbd'], ['red', 'Red', '#d23b3b', '#ff6257'],
    ['white', 'White', '#f2f2f2', '#f2f2f2']].map(function (p) { return { id: p[0], name: p[1], sel: p[2], box: p[3] }; });
  function hexOf(c) { return '#' + c.map(function (x) { return ('0' + Math.max(0, Math.min(255, x | 0)).toString(16)).slice(-2); }).join(''); }
  function rgbOf(h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
  // a small window of the palette by the thing clicked, with any other colour at its end. done([r, g, b])
  var pop = null;
  function shut() { if (pop) { pop.remove(); pop = null; } }
  function choose(at, now, done) {
    var again = pop && pop.at === at;
    shut();
    if (again) return;
    pop = document.createElement('div'); pop.at = at; pop.className = 'palpop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Choose a color');
    PALETTE.forEach(function (p) {
      var b = document.createElement('button'); b.type = 'button'; b.style.setProperty('--c', p.box); b.title = p.name; b.setAttribute('aria-label', p.name);
      b.className = now && hexOf(now) === p.box ? 'on' : '';
      b.onclick = function () { shut(); done(rgbOf(p.box)); };
      pop.appendChild(b);
    });
    var any = document.createElement('label'), inp = document.createElement('input');
    any.className = 'palany'; any.title = 'Any other color'; any.textContent = 'Other\u2026'; inp.type = 'color'; inp.value = now ? hexOf(now) : '#ffffff';
    inp.onchange = function () { var v = rgbOf(inp.value); shut(); done(v); };
    any.appendChild(inp); pop.appendChild(any);
    document.body.appendChild(pop);
    var r = at.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + 'px';
    pop.style.top = (r.bottom + h + 12 > window.innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
    pop.firstChild.focus({ preventScroll: true });
  }
  document.addEventListener('pointerdown', function (e) { if (pop && !pop.contains(e.target) && !pop.at.contains(e.target)) shut(); }, true);
  document.addEventListener('keydown', function (e) { if (pop && e.key === 'Escape') { e.preventDefault(); shut(); } }, true);

  window.Look = {
    PALETTE: PALETTE, choose: choose, hexOf: hexOf, rgbOf: rgbOf,
    knob: knob, lift: lift, arc: arc, cross: cross, uc1Lines: uc1Lines, LINE: LINE, pointer: pointer, raise: raise, led: led, lit: lit,
    // the same for a key that is an HTML box (styled by .lit and --g in mirror.css)
    paint: function (b, c) {
      b.style.backgroundColor = c ? rgb(c) : '#1c1d20';
      b.classList.toggle('lit', lit(c));
      if (c) b.style.setProperty('--g', rgb(c));
    },
    GRAPH: '#c8f03c', ON: '#f3bb80', DARK: '#1c1d20', REST: REST, SOLO: [255, 224, 0], CUT: [255, 32, 32],
    rgb: rgb,
    // the icon or number on a lit key
    ink: ink,
    any: any, coloured: coloured, rest: rest,
    // what to draw for a key: the controller's lamp now, as the Controllers page has it; where the
    // lamp is off or plain dim white, the key's own colour at rest. null: a dark key.
    // awake: the other lamps are in, so a white key with its lamp off is dark on purpose
    lamp: function (live, own, awake) {
      if (any(live) && (coloured(live) || live[0] >= 128)) return live;
      if (awake && !any(live) && !coloured(own)) return null;
      return rest(own) || (any(live) ? live : null);
    }
  };
})();
