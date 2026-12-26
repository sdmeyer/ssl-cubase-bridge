  // ------------------------------------------------------------ UC1 (user guide p15)

  function buildUC1() {
    var p = panel('UC1', 90, 365, 742.5, 657.5, '#55575c');
    var C = function (st) { return st.uc1; };
    // the dark strips: meters, bus compressor, centre panel
    p.rect(282.5, 365, 92.5, 451, { fill: '#17181a' });
    p.rect(378.5, 365, 164, 451, { fill: '#626469' });
    p.rect(545, 365, 92.5, 451, { fill: '#17181a' });
    p.rect(282.5, 816, 355, 165, { fill: '#17181a' });           // CHANNEL knob and screen: as dark as the meters
    // rings and lamps in the app's "on" yellow (look.js); SOLO, CUT and the meters keep their own
    function uknob(name, x, y, colour, label, n) {
      ring(p, x, y, 21, n || 11, function (st) { return C(st).rings[name]; }, Look.ON);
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
    ukey('HfBell', 247, 519.5, 15, 'BELL', 14, Look.ON, -1);
    uknob('HfGain', 166, 541.5, RED, 'GAIN'); uknob('HfFreq', 232.5, 580, RED, 'FREQ');
    p.label(136, 680, 5.4, 'HMF');
    uknob('HmfGain', 166, 635, GREEN, 'GAIN'); uknob('HmfFreq', 232.5, 673.5, GREEN, 'FREQ'); uknob('HmfQ', 166, 712.5, GREEN, 'Q');
    p.label(128, 769, 5.6, 'EQ', { 'font-weight': 700 });
    ukey('EqType', 247, 743.5, 15, 'E', 14, Look.ON, -1); ukey('EqIn', 247, 774.5, 15, 'IN', 14, Look.ON, -1);
    uknob('LmfGain', 166, 806.5, BLUE, 'GAIN'); uknob('LmfFreq', 232.5, 845, BLUE, 'FREQ'); uknob('LmfQ', 166, 883.5, BLUE, 'Q');
    p.label(136, 850, 5.4, 'LMF'); p.label(132, 950, 5.4, 'LF');
    uknob('LfFreq', 232.5, 937.5, BLACK, 'FREQ'); uknob('LfGain', 166, 976.5, BLACK, 'GAIN');
    ukey('LfBell', 247, 989, 15, 'BELL', 14, Look.ON, -1);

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
    ukey('BusCompIn', 498.5, 697.5, 28, 'IN', 20, Look.ON);
    uknob('BcScHpf', 420.5, 776.5, BLUE, 'S/C HPF'); uknob('BcMix', 498.5, 776.5, BLUE, 'MIX');

    // dynamics + channel
    p.label(773, 395, 5.8, 'COMPRESSOR', { 'font-weight': 700 });
    ukey('FastAttComp', 764, 413.5, 15, 'FAST ATTACK', 15, Look.ON, -1); ukey('Peak', 764, 445, 15, 'PEAK', 15, Look.ON, -1);
    uknob('CompRatio', 686, 464, GREY, 'RATIO'); uknob('CompThreshold', 753, 501, GREY, 'THRESHOLD');
    uknob('CompRelease', 686, 541.5, GREY, 'RELEASE');
    ukey('DynIn', 672.5, 593, 15, 'IN', -15, Look.ON, 11);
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
    ukey('Expand', 672.5, 791, 15, 'EXPAND', -13, Look.ON, 11);
    ukey('FastAttGate', 672.5, 822, 15, 'FAST ATTACK', -13, Look.ON, 11);
    p.label(782, 820, 5.6, 'GATE/', { 'font-weight': 700 }); p.label(782, 828, 5.6, 'EXPANDER', { 'font-weight': 700 });
    p.line(660, 844, 806, 844, { stroke: '#cfcfcf' });
    p.label(785, 860, 5.8, 'CHANNEL', { 'font-weight': 700 });
    ukey('Polarity', 672.5, 862.5, 15, '\u00d8', -13, Look.ON, 11);
    ukey('ScListen', 672.5, 894, 15, 'S/C LISTEN', -13, Look.ON, 11);
    ukey('SoloClear', 672.5, 935, 15, 'SOLO CLEAR', -13, Look.ON, 11);
    ukey('ChannelIn', 776.5, 894, 27, 'IN', 20, Look.ON);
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
    var arc = el('path', { d: '', fill: 'none', stroke: Look.ON, 'stroke-width': 3, 'stroke-linecap': 'round' }, p.svg);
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
      p.ups.push(function (st) { dot.setAttribute('fill', (C(st).keys[d[0]] || 0) > 0.02 ? Look.ON : '#2a2a2a'); });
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

