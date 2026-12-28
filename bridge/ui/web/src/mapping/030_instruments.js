  // ------------------------------------------------------------ Instruments (UF8 LAYER 2)
  var inst = {
    page: 0, sel: null,
    pg: function () { return cur.map.pages[inst.page]; },
    usedWhere: function (tag) {
      var out = [];
      cur.map.pages.forEach(function (p, pi) {
        KINDS.forEach(function (k) { p[k].forEach(function (e, i) { if (e && e.tag === tag) out.push(KIND_SHORT[k] + (i + 1) + '\u00b7' + (pi + 1)); }); });
      });
      return out;
    },
    entryFor: function (kind, tag) {
      var p = cur.byTag[tag];
      return { tag: tag, title: p ? p[1] : '', label: short(p ? p[1] : '', cur.label_max[kind]) };
    },
    select: function (kind, i) {
      if (!inst.sel || inst.sel.kind !== kind) pFilter = '';
      inst.sel = { kind: kind, idx: i };
      inst.draw(); inst.picker();
    },
    picker: function () {
      var s = inst.sel;
      if (!s || cur.map.faders_qc) { pick = null; drawPicker(); return; }
      pick = { title: KIND_NAME[s.kind] + ' ' + (s.idx + 1), sub: 'page ' + (inst.page + 1) + ' ' + inst.pg().name,
               entry: inst.pg()[s.kind][s.idx], labelMax: cur.label_max[s.kind], switches: s.kind === 'keys',
               set: function (tag) { inst.assign(s.kind, s.idx, tag); },
               label: function (t) { var e = inst.pg()[s.kind][s.idx]; if (e) { e.label = t; inst.save(); inst.draw(); } } };
      drawPicker();
    },
    assign: function (kind, i, tag) {
      inst.pg()[kind][i] = tag === null ? null : inst.entryFor(kind, tag);
      inst.sel = { kind: kind, idx: i };
      inst.save(); inst.draw(); inst.picker();
    },
    swap: function (k1, i1, k2, i2) {
      if (k1 === k2 && i1 === i2) return;
      var p = inst.pg(), a = p[k1][i1], b = p[k2][i2];
      var fit = function (e, k) { return e ? { tag: e.tag, title: e.title, label: e.label.slice(0, cur.label_max[k]) } : null; };
      p[k1][i1] = fit(b, k1); p[k2][i2] = fit(a, k2);
      inst.sel = { kind: k2, idx: i2 };
      inst.save(); inst.draw(); inst.picker();
    },
    save: function () {
      var cid = cur.cid, map = cur.map;
      later(function () {
        api('/api/instrument', { cid: cid, map: map }).then(function (r) {
          if (cur && cur.cid === cid) { cur.edited = r.edited; cur.map = r.map; }
          lib.items.forEach(function (it) { if (it.cid === cid) { it.edited = r.edited; it.qc = !!r.map.faders_qc; } });
          saved(); drawList();
          var rb = $('resetBtn'); if (rb) rb.disabled = !r.edited;
        }).catch(function (x) { state('Not saved: ' + x.message, true); });
      });
    },
    draw: function () {
      var m = $('main');
      m.innerHTML = '';
      var reset = el('button', '', cur.default ? 'Reset to default' : 'Clear map');
      reset.id = 'resetBtn'; reset.disabled = !cur.edited;
      reset.onclick = function () {
        if (!confirm((cur.default ? 'Reset ' + (cur.friendly || cur.name) + ' to its default map?' : 'Clear your map for ' + (cur.friendly || cur.name) + '?') +
                     ' Your changes to it are lost.')) return;
        api('/api/instrument/reset', { cid: cur.cid }).then(function () { state('Reset'); lastCid = null; return openItem(cur.cid); })
          .then(function () { return loadList(); });
      };
      var used = KINDS.some(function (k) { return inst.pg()[k].some(function (e) { return e; }); });
      var clear = el('button', '', 'Clear page');
      clear.disabled = !used; clear.title = 'Take everything off this page (SOFT ' + (inst.page + 1) + '). Undo brings it back';
      clear.onclick = function () {
        KINDS.forEach(function (k) { inst.pg()[k] = inst.pg()[k].map(function () { return null; }); });
        inst.sel = null; inst.save(); inst.draw(); inst.picker();
      };
      headBlock(m, [ccOnlyBtn(), moveBtn('insert'), clear, reset]);
      var bar = el('div', 'pagebar'), tabs = el('div', 'tabs');
      cur.map.pages.forEach(function (p, i) {
        var t = el('div', 'tab' + (i === inst.page ? ' sel' : ''));
        t.appendChild(el('span', 'n', 'SOFT ' + (i + 1)));
        var nm = el('span', '', p.name);
        t.appendChild(nm);
        var n = 0;
        KINDS.forEach(function (k) { p[k].forEach(function (e) { if (e) n++; }); });
        t.appendChild(el('span', 'cnt', n ? String(n) : ''));
        t.onclick = function () { inst.goPage(i); };
        t.ondblclick = function () {
          var inp = el('input'); inp.type = 'text'; inp.maxLength = 12; inp.value = p.name;
          t.replaceChild(inp, nm); inp.focus(); inp.select();
          inp.onblur = function () { p.name = inp.value.trim() || cur.page_names[i]; inst.save(); inst.draw(); };
          inp.onkeydown = function (e) { if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') { inp.value = p.name; inp.blur(); } };
        };
        t.title = 'Double-click to rename';
        tabs.appendChild(t);
      });
      bar.appendChild(tabs);
      var opts = el('div', 'opts');
      opts.appendChild(el('span', '', 'Faders hold'));
      var seg = el('span', 'seg');
      [['Parameters', false], ['Quick Controls', true]].forEach(function (o) {
        var b = el('button', cur.map.faders_qc === o[1] ? 'on' : '', o[0]);
        b.title = o[1] ? 'The track\u2019s Quick Controls 1\u20138 on the faders and V-Pots, on every page. The parameters you set are kept for Parameters.'
                       : 'The parameters you put on them, by Direct Access (the motors follow).';
        b.onclick = function () { if (cur.map.faders_qc !== o[1]) { cur.map.faders_qc = o[1]; inst.save(); inst.draw(); inst.picker(); } };
        seg.appendChild(b);
      });
      opts.appendChild(seg);
      if (window.Faces && Faces.followToggle) opts.appendChild(Faces.followToggle());
      bar.appendChild(opts);
      m.appendChild(bar);
      var strips = [];
      for (var i = 0; i < 8; i++) strips.push({ key: inst.ctl('keys', i), vpot: inst.ctl('vpots', i), fader: inst.ctl('faders', i),
                                                 band: inst.pg().name });
      var wrap = el('div', 'facewrap');
      m.appendChild(wrap);
      Faces.uf8(wrap, { layer: 2, layerFunc: 'instruments', page: inst.page, pageNames: cur.map.pages.map(function (p) { return p.name; }),
                        onPage: function (n) { inst.goPage(n); }, strips: strips });
      var lg = el('div', 'legend');
      lg.innerHTML = 'Drawn as the UF8 shows it on LAYER 2: the <b>soft key</b>\u2019s label in the top zone of the screen, ' +
        'the <b>fader</b>\u2019s as the strip name with the value the scan saw under it, the <b>V-Pot</b>\u2019s on the bottom line. ' +
        '<b>Click</b> a key, V-Pot or fader (or its part of the screen), then a parameter on the right, or <b>drag</b> one onto it. ' +
        '<b>Drag</b> a control onto another to swap them. <b>SOFT 1\u20135</b> (right) or keys <b>1\u20135</b> pick the page, ' +
        '<b>Delete</b> clears the selected control.';
      m.appendChild(lg);
    },
    goPage: function (i) { if (inst.page !== i) { inst.page = i; inst.draw(); inst.picker(); } },
    // one control as the face draws it
    ctl: function (kind, i) {
      var allQc = !!cur.map.faders_qc, qc = allQc && kind !== 'keys', sel = inst.sel;
      var e = allQc ? null : inst.pg()[kind][i];      // Quick Controls: the page's parameters wait (kept for Parameters)
      var p = e && cur.byTag[e.tag];
      var val = p ? (p[2] + (p[3] ? ' ' + p[3] : '')).trim() : '';
      var num = p ? parseFloat(String(p[2]).replace(',', '.')) : NaN;
      return {
        label: qc ? 'QC ' + (i + 1) : e ? e.label : '', value: qc ? '' : val,
        pos: !isNaN(num) && num >= 0 && num <= 1 ? num : !isNaN(num) && num >= 0 && num <= 100 && /%/.test(p[3] || p[2]) ? num / 100 : undefined,
        title: qc ? 'Quick Control ' + (i + 1) + ' of the track' : KIND_NAME[kind] + ' ' + (i + 1) + ': ' + (e ? e.title + (val ? ' (' + val + ')' : '') : 'nothing \u2014 click to assign'),
        empty: !e && !qc, fixed: allQc, sel: !!(sel && sel.kind === kind && sel.idx === i),
        on: kind === 'keys' && !!p && /^(on|enabled?|yes|true|active)$/i.test(p[2]),
        wire: function (c) {
          c.onclick = function () { inst.select(kind, i); };
          if (e) {
            c.draggable = true;
            c.ondragstart = function (ev) { ev.dataTransfer.setData('text/plain', JSON.stringify({ cell: [kind, i] })); };
          }
          dropTarget(c, function (tag) { inst.assign(kind, i, tag); }, function (cell) { inst.swap(cell[0], cell[1], kind, i); });
        }
      };
    }
  };

