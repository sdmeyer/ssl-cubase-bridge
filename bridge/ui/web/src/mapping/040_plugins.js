  // ------------------------------------------------------------ Plugins (UC1 + UF1 EQ graph)
  var CS_GROUPS = [['Filters', [[0, 'LPF'], [1, 'HPF']]], ['Input', [[12, 'In Gain']]],
                   ['HF', [[2, 'HF Gain'], [3, 'HF Freq']]], ['HMF', [[4, 'HMF Gain'], [5, 'HMF Freq'], [6, 'HMF Q']]],
                   ['LMF', [[7, 'LMF Gain'], [8, 'LMF Freq'], [9, 'LMF Q']]], ['LF', [[11, 'LF Gain'], [10, 'LF Freq']]],
                   ['Compressor', [[28, 'Thresh'], [29, 'Ratio'], [27, 'Release']]],
                   ['Gate / expander', [[25, 'Gate Thr'], [26, 'Range'], [24, 'Hold'], [23, 'Gate Rel']]], ['Output', [[22, 'Out Gain']]]];
  var BC_GROUPS = [['Bus compressor', [[18, 'Thresh'], [19, 'Makeup'], [16, 'Attack'], [17, 'Release'], [14, 'Ratio'], [15, 'SC HPF'], [20, 'Mix']]]];
  var KEY_GROUP = ['Keys', [[8, 'HF Bell'], [9, 'EQ Type'], [10, 'EQ In'], [11, 'LF Bell'], [22, 'Dyn In'], [20, 'Fast Atk'],
                            [21, 'Peak'], [23, 'Expander'], [24, 'Gate Fast'], [26, 'S/C Listen']]];
  // the UF8's pages of UC1 controls (as cubase/src/UF8/145_channel_strip_view.js CS_PAGES):
  // the selected plug-in on the V-Pots, and the channel strip across the strips
  var UF8_PAGES = [['Filters & HF', 'cs', [1, 0, 2, 3]], ['Mids', 'cs', [4, 5, 6, 7, 8, 9]],
                   ['LF & levels', 'cs', [11, 10, 12, 22]], ['Dynamics', 'cs', [28, 29, 27, 25, 26, 23, 24]],
                   ['Bus comp', 'bc', [18, 14, 16, 17]], ['Bus comp 2', 'bc', [19, 20, 15]]];
  var SHAPES = [['bell', 'Bell'], ['lshelf', 'Low shelf'], ['hshelf', 'High shelf'], ['hp', 'High-pass'], ['lp', 'Low-pass']];
  var SHAPE_KIND = { bell: 0, lshelf: 1, hshelf: 2, hp: 3, lp: 4 };
  var EQ_FIELDS = [['freq', 'Frequency'], ['gain', 'Gain'], ['q', 'Q / width'], ['type', 'Shape switch'], ['on', 'Band on']];
  var plug = {
    sel: null,
    user: function () {
      var u = cur.user || (cur.user = {});
      if (!u.uc1) u.uc1 = {};
      if (!u.eq) u.eq = {};
      return u;
    },
    autoKind: function () { return ((cur.auto || {}).uc1 || {}).kind || 'other'; },
    kind: function () { var k = plug.user().uc1.kind; return k ? k[1] : ''; },
    effKind: function () { return plug.kind() || plug.autoKind(); },
    eqUse: function () { var u = plug.user().eq.use; return u ? u[1] : ''; },
    usedWhere: function (tag) {
      var out = [], u = plug.user();
      for (var k in u.uc1) if (k !== 'kind' && u.uc1[k][0] === tag) out.push('UC1 ' + (k.charAt(0) === 'b' ? 'key ' + k.slice(1) : 'knob ' + k));
      for (var f in u.eq) if (f !== 'use' && !/shape$/.test(f) && u.eq[f][0] === tag) out.push('EQ ' + f);
      return out;
    },
    // what a UC1 control has: yours, else the automatic one
    uc1Entry: function (ctl) {
      var u = plug.user().uc1[ctl];
      if (u) return { tag: u[0], title: u[1], custom: true };
      var a = (cur.auto || {}).uc1 || {}, isKey = ctl.charAt(0) === 'b', id = isKey ? ctl.slice(1) : ctl;
      var e = (isKey ? a.keys : a.knobs || {})[id];
      if (!e || plug.kind() === 'none') return null;
      return { tag: e.tag, title: e.title, custom: false };
    },
    save: function () {
      var cid = cur.cid, u = plug.user();
      later(function () {
        api('/api/plugin', { cid: cid, uc1: u.uc1, eq: u.eq }).then(function (r) {
          if (cur && cur.cid === cid) cur.user = r.user;
          lib.items.forEach(function (it) {
            if (it.cid !== cid) return;
            it.edited = !!((r.user.uc1 && Object.keys(r.user.uc1).length) || (r.user.eq && Object.keys(r.user.eq).length));
            var k = (r.user.uc1 && r.user.uc1.kind) ? r.user.uc1.kind[1] : plug.autoKind();
            it.uc1 = k === 'cs' || k === 'bc' ? k : '';
          });
          saved(); drawList();
          var rb = $('resetBtn'); if (rb) rb.disabled = !plug.edited();
        }).catch(function (x) { state('Not saved: ' + x.message, true); });
      });
    },
    edited: function () { var u = plug.user(); return Object.keys(u.uc1).length > 0 || Object.keys(u.eq).length > 0; },
    setUc1: function (ctl, tag) {
      var u = plug.user().uc1;
      if (tag === null) delete u[ctl];
      else u[ctl] = [tag, cur.byTag[tag] ? cur.byTag[tag][1] : ''];
      plug.save(); plug.draw(); plug.picker();
    },
    setEq: function (key, tag) {
      var u = plug.user().eq;
      if (tag === null) delete u[key];
      else { u[key] = [tag, cur.byTag[tag] ? cur.byTag[tag][1] : '']; if (!u.use) u.use = [0, 'custom']; }
      plug.save(); plug.draw(); plug.picker();
    },
    picker: function () {
      var s = plug.sel;
      if (!s) { pick = null; drawPicker(); return; }
      if (s.uc1) {
        var e = plug.uc1Entry(s.uc1), isKey = s.uc1.charAt(0) === 'b';
        pick = { title: 'UC1 ' + s.label, sub: isKey ? 'key' : 'knob', entry: e ? { tag: e.tag, title: e.title } : null,
                 auto: e && !e.custom, labelMax: 0, switches: isKey, clearText: 'Back to automatic',
                 set: function (tag) { plug.setUc1(s.uc1, tag); } };
      } else {
        var v = plug.user().eq[s.eq];
        pick = { title: 'EQ band ' + s.eq.split('.')[0], sub: s.label, entry: v ? { tag: v[0], title: v[1] } : null, labelMax: 0,
                 switches: /\.(on|type)$/.test(s.eq), set: function (tag) { plug.setEq(s.eq, tag); } };
      }
      drawPicker();
    },
    select: function (sel) { if (!plug.sel || (plug.sel.uc1 ? 1 : 0) !== (sel.uc1 ? 1 : 0)) pFilter = ''; plug.sel = sel; plug.draw(); plug.picker(); },
    draw: function () {
      var m = $('main');
      m.innerHTML = '';
      var reset = el('button', '', 'Reset to automatic');
      reset.id = 'resetBtn'; reset.disabled = !plug.edited();
      reset.title = 'Forget your UC1 and EQ settings for this plug-in (keys taught on the UF8 V-Pots stay)';
      reset.onclick = function () {
        if (!confirm('Back to automatic for ' + (cur.friendly || cur.name) + '? Your UC1 and EQ settings for it are lost.')) return;
        cur.user = { uc1: {}, eq: {} }; plug.sel = null; plug.save(); plug.draw(); plug.picker();
      };
      headBlock(m, '', [moveBtn('instrument'), reset]);
      var pg = el('div', 'plugrid');
      pg.appendChild(plug.uc1Card());
      pg.appendChild(plug.eqCard());
      m.appendChild(pg);
      m.appendChild(plug.uf8Card());
    },
    // what the UF8's V-Pots show for it: its UC1 controls in pages (open its window, or SHIFT +
    // PLUGIN; the keys above the strips pick the page), and the channel-strip bank uses the same
    uf8Card: function () {
      var card = el('div', 'card'), eff = plug.effKind();
      card.appendChild(el('h3', '', 'UF8'));
      var names = {};
      CS_GROUPS.concat(BC_GROUPS).forEach(function (g) { g[1].forEach(function (c) { names[String(c[0])] = c[1]; }); });
      if (eff !== 'cs' && eff !== 'bc') {
        card.appendChild(el('div', 'sub', 'Not on the UC1, so not in pages on the UF8: its window puts its first eight controls on the V-Pots (reverbs and delays by role).'));
        return card;
      }
      card.appendChild(el('div', 'sub', 'Its UC1 controls on the V-Pots, page by page: open its window from the UF8 (or SHIFT + PLUGIN) and pick a page with the keys above the strips. ' +
        'With the channel-strip soft-key bank, the same pages put one control of every track\u2019s ' + (eff === 'bc' ? 'compressor' : 'channel strip') + ' across the strips. Click a control to change what it works.'));
      var any = false;
      UF8_PAGES.forEach(function (p) {
        if (p[1] !== eff) return;
        var row = el('div', 'uf8page'), has = false;
        row.appendChild(el('div', 'uf8pname', p[0]));
        for (var i = 0; i < 8; i++) (function (i) {
          var ctl = p[2][i] === undefined ? null : String(p[2][i]), e = ctl ? plug.uc1Entry(ctl) : null;
          var c = el('button', 'uf8pot' + (!ctl ? ' none' : !e ? ' empty' : e.custom ? ' custom' : '') + (plug.sel && plug.sel.uc1 === ctl ? ' sel' : ''));
          c.type = 'button';
          c.appendChild(el('span', 'k', ctl ? names[ctl] : ''));
          c.appendChild(el('span', 'v', e ? short(e.title, 14) : ctl ? '\u2014' : ''));
          if (e) has = true;
          if (ctl) c.onclick = function () { plug.select({ uc1: ctl, label: names[ctl] }); };
          else c.disabled = true;
          row.appendChild(c);
        })(i);
        if (!has) row.classList.add('skipped');
        if (has) any = true;
        card.appendChild(row);
      });
      if (!any) card.appendChild(el('div', 'legend', 'None of its controls is on these pages yet.'));
      card.appendChild(el('div', 'legend', 'Pages with nothing on them are skipped on the UF8.'));
      return card;
    },
    uc1Card: function () {
      var card = el('div', 'card'), ak = plug.autoKind(), k = plug.kind(), eff = plug.effKind();
      card.appendChild(el('h3', '', 'UC1'));
      var names = { cs: 'Channel strip section', bc: 'Bus compressor section', none: 'Not on the UC1', other: 'Not on the UC1' };
      card.appendChild(el('div', 'sub', 'Automatically: ' + (names[ak] || ak) + ((cur.auto || {}).uc1 && cur.auto.uc1.exact ? ' (exact SSL map)' : '') +
        '. Under each knob and key: what it controls (orange = yours, green = what the UC1 works out itself). Click one, then a parameter on the right, or drag a parameter onto it.'));
      var opts = el('div', 'opts'), seg = el('span', 'seg');
      opts.appendChild(el('span', '', 'Section'));
      [['', 'Automatic'], ['cs', 'Channel strip'], ['bc', 'Bus compressor'], ['none', 'Not on the UC1']].forEach(function (o) {
        var b = el('button', k === o[0] ? 'on' : '', o[1]);
        b.onclick = function () {
          var u = plug.user().uc1;
          if (o[0]) u.kind = [0, o[0]]; else delete u.kind;
          plug.save(); plug.draw(); plug.picker();
        };
        seg.appendChild(b);
      });
      opts.appendChild(seg);
      card.appendChild(opts);
      var ctlNames = {};
      CS_GROUPS.concat(BC_GROUPS).forEach(function (g) { g[1].forEach(function (c) { ctlNames[String(c[0])] = c[1].indexOf(g[0]) === 0 ? c[1] : g[0] + ' ' + c[1]; }); });
      KEY_GROUP[1].forEach(function (c) { ctlNames['b' + c[0]] = c[1] + ' key'; });
      var BC = { '14': 1, '15': 1, '16': 1, '17': 1, '18': 1, '19': 1, '20': 1 };
      var controls = {};
      Object.keys(ctlNames).forEach(function (ctl) {
        var e = plug.uc1Entry(ctl), inBc = !!BC[ctl];
        controls[ctl] = {
          label: e ? short(e.title, 10) : '', empty: !e, custom: !!(e && e.custom),
          sel: !!(plug.sel && plug.sel.uc1 === ctl), dim: eff === 'bc' ? !inBc : eff === 'cs' ? inBc : true,
          title: ctlNames[ctl] + ': ' + (e ? e.title + (e.custom ? '' : ' (automatic)') : 'nothing'),
          wire: function (c) {
            c.onclick = function () { plug.select({ uc1: ctl, label: ctlNames[ctl] }); };
            dropTarget(c, function (tag) { plug.sel = { uc1: ctl, label: ctlNames[ctl] }; plug.setUc1(ctl, tag); });
          }
        };
      });
      var wrap = el('div', 'facewrap uc1');
      card.appendChild(wrap);
      Faces.uc1(wrap, { controls: controls, active: eff === 'cs' || eff === 'bc' ? eff : '' });
      return card;
    },
    // the bands as the UF1 would draw them, from the values the scan saw
    num: function (s) { var m = /([-+]?\d*\.?\d+)\s*(k(?!n))?/i.exec(String(s || '').replace(',', '.')); return m ? parseFloat(m[1]) * (m[2] ? 1000 : 1) : NaN; },
    disp: function (tag) { var p = cur.byTag[tag]; return p ? (p[2] + (p[3] ? ' ' + p[3] : '')).trim() : ''; },
    customBands: function () {
      var u = plug.user().eq, out = [];
      for (var n = 1; n <= 8; n++) {
        var f = u[n + '.freq']; if (!f) continue;
        var on = u[n + '.on'];
        if (on && /^(off|out|inactive|disabled|bypass(ed)?|-)$/i.test(plug.disp(on[0]))) continue;
        var shape = u[n + '.shape'] ? u[n + '.shape'][1] : 'bell', kind = SHAPE_KIND[shape] || 0;
        var g = u[n + '.gain'] ? plug.num(plug.disp(u[n + '.gain'][0])) : 0, q = u[n + '.q'] ? plug.num(plug.disp(u[n + '.q'][0])) : 0;
        var fr = plug.num(plug.disp(f[0]));
        if (!(fr > 0)) continue;
        out.push({ kind: kind, freq: fr, gain: isNaN(g) ? 0 : g, q: q > 0 ? q : (kind === 0 ? 1 : 0.7), order: 2 });
      }
      return out;
    },
    eqCard: function () {
      var card = el('div', 'card'), use = plug.eqUse(), auto = (cur.auto || {}).eq;
      card.appendChild(el('h3', '', 'UF1 EQ graph'));
      card.appendChild(el('div', 'sub', auto ? 'Automatically drawn as an EQ (' + auto.bands.length + ' bands active in the scan).'
                                             : 'Automatically: not drawn (not recognised as an EQ the graph can show).'));
      var opts = el('div', 'opts'), seg = el('span', 'seg');
      opts.appendChild(el('span', '', 'Graph'));
      [['', 'Automatic'], ['custom', 'Your bands'], ['none', 'Don\u2019t draw']].forEach(function (o) {
        var b = el('button', use === o[0] ? 'on' : '', o[1]);
        b.onclick = function () { var u = plug.user().eq; if (o[0]) u.use = [0, o[0]]; else delete u.use; plug.save(); plug.draw(); };
        seg.appendChild(b);
      });
      opts.appendChild(seg);
      card.appendChild(opts);
      var bands = use === 'custom' ? plug.customBands() : use === 'none' ? [] : (auto ? auto.bands : []);
      var on = use !== 'none' && (use === 'custom' || !!auto);
      var wrap = el('div', 'facewrap uf1');
      card.appendChild(wrap);
      Faces.uf1Screen(wrap, { soft: ['EQ', '', '', ''], title: (cur.friendly || cur.name).slice(0, 18),
                              pots: bands.slice(0, 4).map(function (b, i) { return 'BAND ' + (i + 1); }),
                              graph: function (g, x, y, w, h) { plug.curve(g, bands, on, x, y, w, h); } });
      card.appendChild(el('div', 'legend', 'The UF1\u2019s screen with the values the scan saw (the UF1 follows the plug-in live). ' +
        (use === 'custom' ? 'Your bands: pick each band\u2019s frequency, gain and Q (and optionally a shape switch and an on switch).' : '')));
      if (use === 'custom') {
        var g = el('div', 'eqgrid');
        g.appendChild(el('div', 'h', 'Band')); g.appendChild(el('div', 'h', 'Shape'));
        EQ_FIELDS.forEach(function (f) { g.appendChild(el('div', 'h', f[1])); });
        for (var n = 1; n <= 8; n++) (function (n) {
          var u = plug.user().eq;
          g.appendChild(el('div', 'bn', String(n)));
          var s = el('select');
          SHAPES.forEach(function (o) { var op = el('option', '', o[1]); op.value = o[0]; s.appendChild(op); });
          s.value = u[n + '.shape'] ? u[n + '.shape'][1] : 'bell';
          s.onchange = function () { u[n + '.shape'] = [0, s.value]; plug.save(); plug.draw(); };
          g.appendChild(s);
          EQ_FIELDS.forEach(function (f) {
            var key = n + '.' + f[0], v = u[key], sel = plug.sel && plug.sel.eq === key;
            var c = el('div', 'cell' + (v ? ' custom' : ' empty') + (sel ? ' sel' : ''));
            c.appendChild(el('div', 'lab', v ? v[1] : '\u2014'));
            if (v) c.appendChild(el('div', 'par', plug.disp(v[0])));
            c.onclick = function () { plug.select({ eq: key, label: f[1] }); };
            dropTarget(c, function (tag) { plug.sel = { eq: key, label: f[1] }; plug.setEq(key, tag); });
            g.appendChild(c);
          });
        })(n);
        card.appendChild(g);
      }
      return card;
    },
    curve: function (g, bands, on, x, y, w, h) {
      var NS = 'http://www.w3.org/2000/svg';
      api('/api/eqcurve', { bands: bands }).then(function (r) {
        var hs = r.heights || [], pts = [];
        for (var i = 0; i < hs.length; i++) pts.push((x + w * i / (hs.length - 1)).toFixed(2) + ',' + (y + h * (1 - hs[i] / 200)).toFixed(2));
        g.innerHTML = '';
        if (on) {
          var area = document.createElementNS(NS, 'polygon');
          area.setAttribute('points', x + ',' + (y + h / 2) + ' ' + pts.join(' ') + ' ' + (x + w) + ',' + (y + h / 2));
          area.setAttribute('fill', '#c8f03c'); area.setAttribute('opacity', '0.35');
          g.appendChild(area);
          var pl = document.createElementNS(NS, 'polyline');
          pl.setAttribute('points', pts.join(' ')); pl.setAttribute('fill', 'none');
          pl.setAttribute('stroke', '#c8f03c'); pl.setAttribute('stroke-width', '1');
          g.appendChild(pl);
        } else {
          var t = document.createElementNS(NS, 'text');
          t.setAttribute('x', x + w / 2); t.setAttribute('y', y + h / 2 + 2.5); t.setAttribute('text-anchor', 'middle');
          t.setAttribute('font-size', '7'); t.setAttribute('fill', '#55585e'); t.textContent = 'not drawn';
          g.appendChild(t);
        }
      }).catch(function () { });
    }
  };

