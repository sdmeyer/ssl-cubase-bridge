// How every page draws the same things: loaded by the Controllers page, the Mixer and the mapping
// pages, so a key, a lamp or a colour can't look one way here and another way there (the colours
// themselves are in mirror.css: --on, --pick, --mine). tests/ui/pages.py compares the pages.
//
//   a key lamp       lit: its colour, with a glow. Dim (it has a job): its colour, backlit faintly. Off: a dark cap (key, shown)
//   on               peach (--on): lit buttons, power keys, a knob's level, the UC1's LEDs
//   screens          yellow (--graph): the EQ graph, the time and the UF1's lettering only
//   picked           your accent (--pick, gray to start with): the track, insert, key or list row you chose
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
  // a lamp's level as it looks: a dim LED still lights its key, plainly not off and plainly not on, whatever its colour
  // (a little white in it, so a dim blue or red isn't lost)
  var DIM = 108;
  function shown(c) {
    if (!any(c)) return null;
    var top = Math.max(c[0], c[1], c[2]);
    return top >= 128 ? c : c.map(function (x) { return Math.round(x * DIM / top * 0.86 + DIM * 0.14); });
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
    var g = el('radialGradient', { id: id + 'back', cx: 0.5, cy: 0.43, r: 0.62 }, defs);       // the LED under the cap
    el('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0.34 }, g); el('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 }, g);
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
  // The light round a lit key: larger and larger copies of it, each very faint, so it's strongest at the key and gone, with
  // no edge of its own, half a key away. It leans up and to the left. (No blur filter: it looks the same in every browser)
  var RINGS = 16, REACH = 0.56, GLOW = 0.42, LEAN = 0.4;
  function light(x, y, w, h, rx, u, parent) {
    var g = el('g', { 'class': 'light', visibility: 'hidden' }, parent), was = 0;
    for (var i = RINGS; i > 0; i--) {
      var d = u * REACH * i / RINGS, want = GLOW * Math.pow(1 - (i - 1) / RINGS, 2.4);
      el('rect', { x: x - d * (1 + LEAN), y: y - d * (1 + LEAN), width: w + 2 * d, height: h + 2 * d, rx: rx + d, 'fill-opacity': ((want - was) / (1 - was)).toFixed(4) }, g);
      was = want;
    }
    return g;
  }
  function raise(rect) {                          // returns light(c): c as shown() gives it, null while off
    var svg = rect.parentNode, x = num(rect, 'x'), y = num(rect, 'y'), w = num(rect, 'width'), h = num(rect, 'height'), rx = num(rect, 'rx');
    var u = Math.min(w, h), id = shades(svg), halo = null;
    if (!svg.__light) svg.__light = el('g', { 'pointer-events': 'none' }, svg, rect);      // under every key, so the light of one isn't on the next
    el('rect', { x: x - u * 0.05, y: y - u * 0.03, width: w + u * 0.1, height: h + u * 0.14, rx: rx * 1.2, fill: '#000', opacity: 0.55, 'pointer-events': 'none' }, svg, rect);
    el('rect', { x: x, y: y, width: w, height: h, rx: rx, fill: 'url(#' + id + 'key)', 'pointer-events': 'none' }, svg, rect.nextSibling);
    var back = el('rect', { x: x, y: y, width: w, height: h, rx: rx, fill: 'url(#' + id + 'back)', visibility: 'hidden', 'pointer-events': 'none' }, svg, rect.nextSibling);
    return function (c) {
      var on = lit(c);
      back.setAttribute('visibility', any(c) ? 'visible' : 'hidden');
      if (on && !halo) halo = light(x, y, w, h, rx, u, svg.__light);
      if (on) halo.setAttribute('fill', rgb(c));
      if (halo) halo.setAttribute('visibility', on ? 'visible' : 'hidden');
    };
  }

  // THE key: every key of the UF8, UF1 and UC1, on the Controllers page and the mapping pages. All of it is in parts of the
  // key's own size, so it's the same key at any size. x, y: its middle. o: { icon, name, round, light (the UC1's white caps), fill }
  // The front edge takes the lowest LIP of the cap, so what's on the key is centred on the face above it
  var LIP = 0.14, OFF_INK = '#9a9da3';
  var SIGN = { '\u25c0': 'left', '\u25b6': 'right', '\u25b2': 'up', '\u25bc': 'down', '\u25cf': 'dot', '\u25a0': 'stop', '\u21e7': 'shift', '\u25c0\u25c0': 'rew', '\u25b6\u25b6': 'fwd' };
  function key(svg, x, y, w, h, o) {
    var u = Math.min(w, h), edge = o.light ? '#9a9ca0' : '#4a4c51', cap = o.fill || (o.light ? '#d9dadc' : '#1c1d20');
    var r = el('rect', { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: o.round ? u / 2 : u * 0.107, fill: cap, stroke: edge, 'stroke-width': u * 0.045 }, svg);
    if (o.name) r.setAttribute('data-key', o.name);
    var glow = raise(r), was = '', sign = null;
    if (o.icon) {
      var I = window.SSLIcons || { PATHS: {}, FILL: {} }, n = SIGN[o.icon] || o.icon, face = Math.min(w, h * (1 - LIP)), cy = y - h * LIP / 2;
      if (I.FILL[n] || I.PATHS[n]) {
        var k = face * 0.84 / 24;
        sign = el('path', { d: I.FILL[n] || I.PATHS[n], stroke: 'currentColor', fill: I.FILL[n] ? 'currentColor' : 'none', 'stroke-width': I.FILL[n] ? 1.2 : 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
                            transform: 'translate(' + (x - 12 * k) + ' ' + (cy - 12 * k) + ') scale(' + k + ')' }, svg);
      } else {                                    // a number, or a word: its capitals' middle on the face's
        var fs = o.icon.length === 1 ? face * 0.68 : w * (/[A-Z]{4}/.test(o.icon) ? 0.27 : 0.33);
        sign = el('text', { x: x, y: cy + fs * 0.358, 'font-size': fs.toFixed(2), 'text-anchor': 'middle', fill: 'currentColor', 'font-weight': 700, 'class': 'lbl flbl' }, svg);
        sign.textContent = o.icon;
      }
      sign.setAttribute('data-sign', n); sign.setAttribute('pointer-events', 'none'); sign.style.color = o.light ? '#222' : OFF_INK;
    }
    return {
      rect: r,
      paint: function (c) {                       // [r, g, b] as the lamp is, or null for a dark key
        if (o.light || String(c) === was) return;
        was = String(c); c = shown(c);
        r.setAttribute('fill', c ? rgb(c) : cap); glow(c);
        if (sign) sign.style.color = c ? ink(c) : OFF_INK;
      },
      held: function (on) { r.setAttribute('stroke', on ? '#ffffff' : edge); r.setAttribute('stroke-width', u * (on ? 0.13 : 0.045)); }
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

  // ---- colours you choose: a swatch with the system's colour picker behind it, and the accent's shades
  function hexOf(c) { return '#' + c.map(function (x) { return ('0' + Math.max(0, Math.min(255, x | 0)).toString(16)).slice(-2); }).join(''); }
  function rgbOf(h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
  // the swatch: now '#rrggbb'; live(hex) while you choose, done([r, g, b], hex) when you have
  function swatch(now, title, done, live) {
    var w = document.createElement('label'), inp = document.createElement('input');
    w.className = 'kswatch'; w.title = title; w.style.background = now;
    inp.type = 'color'; inp.value = now; inp.setAttribute('aria-label', title);
    inp.oninput = function () { w.style.background = inp.value; if (live) live(inp.value); };
    inp.onchange = function () { done(rgbOf(inp.value), inp.value); };
    w.appendChild(inp);
    w.set = function (h) { w.style.background = h; if (document.activeElement !== inp || inp.value !== h) inp.value = h; };
    return w;
  }
  function lum(c) { var l = c.map(function (x) { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; }
  function contrast(a, b) { a = lum(a); b = lum(b); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
  function mix(a, b, k) { return a.map(function (x, n) { return Math.round(x + (b[n] - x) * k); }); }
  // the accent's shades out of any one colour (what each is for: mirror.css), all readable: text at 4.5 to 1 or better
  // light: the same on a light page: what is picked and a link darker than the ground, not lighter
  function shadesOf(hex, light) {
    var W = [255, 255, 255], D = [23, 24, 26], c = rgbOf(hex), sel = c, k;
    for (k = 0; lum(sel) < 0.05 && k < 1; k += 0.04) sel = mix(c, W, k);        // nearly black: enough to see
    var on = contrast(W, sel) >= 4.5 ? W : contrast(D, sel) >= 4.5 ? D : [0, 0, 0], hov = mix(sel, on === W ? [0, 0, 0] : W, 0.12);
    function lighter(least, on) { for (var k = 0, r = sel; k < 1 && contrast(r, on) < least; k += 0.04) r = mix(sel, W, k); return k >= 1 ? W : r; }
    if (light) {
      var darker = function (least, on) { for (var k = 0, r = sel; k < 1 && contrast(r, on) < least; k += 0.04) r = mix(sel, D, k); return k >= 1 ? D : r; }, pale = sel;
      for (k = 0.6; k < 1 && contrast(pale, [51, 55, 62]) < 7.5; k += 0.02) pale = mix(sel, W, k);
      return { sel: hexOf(sel), onsel: hexOf(on), selhov: hexOf(hov), selbg: hexOf(pale), pick: hexOf(darker(4.6, [217, 220, 225])), link: hexOf(darker(6.5, [226, 228, 232])) };
    }
    var bg = sel;
    for (k = 0.7; k < 1 && contrast(bg, [188, 192, 200]) < 5.5; k += 0.02) bg = mix(sel, D, k);
    return { sel: hexOf(sel), onsel: hexOf(on), selhov: hexOf(hov), selbg: hexOf(bg), pick: hexOf(lighter(4.6, [51, 54, 59])), link: hexOf(lighter(6.5, [57, 60, 66])) };
  }

  // a line or a light of yours on black: nearly black ones made light enough to see
  function seen(hex, least) { var c = rgbOf(hex), r = c, k; for (k = 0.05; contrast(r, [11, 12, 13]) < (least || 3) && k < 1; k += 0.05) r = mix(c, [255, 255, 255], k); return hexOf(r); }

  // ---- tabs (.tabbar, system.css): the arrow keys step through them
  function tabKeys(bar) {
    bar.addEventListener('keydown', function (e) {
      var d = { ArrowRight: 1, ArrowLeft: -1 }[e.key], all = Array.prototype.slice.call(bar.children), n = all.indexOf(e.target);
      if (!d || n < 0) return;
      e.preventDefault(); e.stopPropagation();
      var to = all[(n + d + all.length) % all.length], id = to.id;
      to.click(); (document.getElementById(id) || to).focus();     // (the page may have drawn them anew)
    });
  }
  // a row of tabs: items [[id, name]], the one that's on, pick(id)
  function tabs(items, on, pick, label) {
    var bar = document.createElement('div');
    bar.className = 'tabbar'; bar.setAttribute('role', 'tablist'); bar.setAttribute('aria-label', label);
    items.forEach(function (t) {
      var b = document.createElement('button'), is = t[0] === on;
      b.type = 'button'; b.id = 'tabof-' + t[0]; b.textContent = t[1]; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(is)); b.tabIndex = is ? 0 : -1;
      if (is) b.className = 'on';
      b.onclick = function () { pick(t[0]); };
      bar.appendChild(b);
    });
    tabKeys(bar);
    return bar;
  }

  window.Look = {
    tabs: tabs, tabKeys: tabKeys,
    seen: seen, mix: mix, swatch: swatch, shadesOf: shadesOf, hexOf: hexOf, rgbOf: rgbOf,
    knob: knob, lift: lift, arc: arc, cross: cross, uc1Lines: uc1Lines, LINE: LINE, pointer: pointer, raise: raise, led: led, lit: lit,
    key: key, shown: shown,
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
