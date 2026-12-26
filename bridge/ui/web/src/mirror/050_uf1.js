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

