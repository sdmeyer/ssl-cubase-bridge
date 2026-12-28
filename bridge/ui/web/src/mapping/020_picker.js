  // ------------------------------------------------------------ the parameter picker
  // pick = { title, sub, entry: {tag, title, label?} | null, labelMax (0: no label), switches: bool,
  //          set(tag | null), label(text), clearText }
  function usedWhere(tag) { return sec === 'plugins' ? plug.usedWhere(tag) : inst.usedWhere(tag); }
  function drawPicker() {
    var box = $('picker');
    box.innerHTML = '';
    if (!pick || !cur) { var none = el('div', 'empty'), qc = sec !== 'plugins' && cur && cur.map && cur.map.faders_qc; box.appendChild(none); none.appendChild(el('h3', '', qc ? 'Quick Controls' : 'Pick a control')); none.appendChild(el('div', '', sec === 'plugins' ? 'Click a UC1 control or an EQ band field to assign a parameter.'
                                                                               : cur && cur.map && cur.map.faders_qc
                                                                               ? 'The faders and V-Pots hold the track\u2019s Quick Controls (set them in Cubase\u2019s Quick Controls tab). Pick Parameters beside \u201cFaders hold\u201d to map this instrument\u2019s own; your map is kept.'
                                                                               : 'Click a soft key, V-Pot or fader to assign a parameter.')); return; }
    var e = pick.entry;
    var ph = el('div', 'ph');
    var h = el('h2', '', pick.title + ' ');
    if (pick.sub) h.appendChild(el('small', '', '\u00b7 ' + pick.sub));
    ph.appendChild(h);
    if (pick.labelMax) {
      var row = el('div', 'row');
      row.appendChild(el('label', '', 'Label'));
      var inp = el('input'); inp.type = 'text'; inp.maxLength = pick.labelMax; inp.value = e ? e.label : ''; inp.disabled = !e;
      inp.placeholder = e ? '' : 'pick a parameter first';
      var cnt = el('span', 'count', (e ? e.label.length : 0) + '/' + pick.labelMax);
      inp.oninput = function () { cnt.textContent = inp.value.length + '/' + pick.labelMax; };
      inp.onchange = function () { if (e) pick.label(inp.value.trim() || short(e.title, pick.labelMax)); };
      row.appendChild(inp); row.appendChild(cnt);
      ph.appendChild(row);
    }
    var cp = el('div', 'curp');
    if (e) {
      cp.appendChild(document.createTextNode((pick.auto ? 'Automatic: ' : 'Parameter: ')));
      cp.appendChild(el('b', '', e.title));
      if (!pick.auto) {
        var clr = el('button', '', pick.clearText || 'Clear'); clr.style.marginLeft = '8px';
        clr.onclick = function () { pick.set(null); };
        cp.appendChild(clr);
      }
      if (!cur.byTag[e.tag]) cp.appendChild(el('div', '', '(not in this scan: the plug-in may have changed)'));
    } else cp.textContent = 'Nothing assigned.';
    ph.appendChild(cp);
    var s = el('input'); s.type = 'search'; s.id = 'psearch'; s.placeholder = 'Search ' + cur.params.length + ' parameters';
    s.value = pFilter; s.autocomplete = 'off'; s.spellcheck = false;
    s.oninput = function () { pFilter = s.value; drawParams(); };
    ph.appendChild(s);
    if (pick.switches) {
      var f = el('div', 'pfilters'), lab = el('label'), cb = el('input');
      cb.type = 'checkbox'; cb.checked = onlySwitch;
      cb.onchange = function () { onlySwitch = cb.checked; drawParams(); };
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' On / Off switches only'));
      f.appendChild(lab); ph.appendChild(f);
    }
    box.appendChild(ph);
    var pl = el('div'); pl.id = 'plist'; box.appendChild(pl);
    drawParams();
  }
  function drawParams() {
    var pl = $('plist');
    if (!pl || !pick) return;
    pl.innerHTML = '';
    var q = pFilter.toLowerCase().split(/\s+/).filter(Boolean), e = pick.entry, n = 0, LIMIT = 400;
    var words = function (t) { t = t.toLowerCase(); for (var i = 0; i < q.length; i++) if (t.indexOf(q[i]) < 0) return false; return true; };
    for (var i = 0; i < cur.params.length; i++) {
      var p = cur.params[i];
      if (pick.switches && onlySwitch && !p[4]) continue;
      if (q.length && !words(p[1])) continue;
      if (++n > LIMIT) continue;
      pl.appendChild(paramRow(p, e));
    }
    if (n > LIMIT) pl.appendChild(el('div', 'more', (n - LIMIT) + ' more: type to narrow it down'));
    if (!n) pl.appendChild(el('div', 'more', pick.switches && onlySwitch ? 'No On / Off switches match. Untick the box to see every parameter.' : 'Nothing matches.'));
  }
  function paramRow(p, e) {
    var used = usedWhere(p[0]);
    var r = el('div', 'p' + (e && e.tag === p[0] ? ' cur' : '') + (used.length ? ' used' : ''));
    r.appendChild(el('span', 't', p[1]));
    if (p[4]) r.appendChild(el('span', 'badge sw', 'ON/OFF'));
    r.appendChild(el('span', 'v', (p[2] + (p[3] ? ' ' + p[3] : '')).trim()));
    if (used.length) r.appendChild(el('span', 'u', used.join(' ')));
    r.title = p[1] + ' (tag ' + p[0] + ')' + (used.length ? '\nUsed: ' + used.join(', ') : '');
    r.onclick = function () { if (pick) pick.set(p[0]); };
    r.draggable = true;
    r.ondragstart = function (ev) { ev.dataTransfer.setData('text/plain', JSON.stringify({ tag: p[0] })); };
    return r;
  }
  function dropTarget(c, onTag, onCell) {
    c.ondragover = function (ev) { ev.preventDefault(); c.classList.add('over'); };
    c.ondragleave = function () { c.classList.remove('over'); };
    c.ondrop = function (ev) {
      ev.preventDefault(); c.classList.remove('over');
      var d; try { d = JSON.parse(ev.dataTransfer.getData('text/plain')); } catch (x) { return; }
      if (d.tag !== undefined) onTag(d.tag);
      else if (d.cell && onCell) onCell(d.cell);
    };
  }

