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
      knob(p, cx, 434, { r: 12, arc: true, turnedOf: function (st) { return sx(st).pot; },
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
    knob(p, 786, 551.5, { r: 20, arc: true, noMark: true });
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

