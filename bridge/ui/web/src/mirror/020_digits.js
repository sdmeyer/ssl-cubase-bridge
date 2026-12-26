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

