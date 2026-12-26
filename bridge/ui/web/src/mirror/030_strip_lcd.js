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

