  // ---- the app's Start / Stop (only inside the SSL Bridge app)
  if (IN_APP && PLAY_NAME) document.getElementById('sections').hidden = false;
  if (IN_APP && !PLAY_NAME) {
    document.getElementById('sections').hidden = false;
    function api(path, method) { return fetch(path, { method: method || 'GET' }).then(function (r) { return r.json(); }); }
    // Start and Stop are the bar's (bar.js): connect as soon as it's up, say why when it isn't
    window.addEventListener('bridge', function (e) {
      appRuns = e.detail.running;
      if (appRuns && e.detail.changed && (!es || es.readyState !== 1)) setTimeout(connect, 1200);
      if (!appRuns) { offline.hidden = false; sayControllers(''); if (e.detail.message) offlineText.textContent = e.detail.message; }
    });
    api('/api/prefs').then(function (pf) { if (valid(pf.order)) { order = pf.order; layout(); } }).catch(function () { });
    // UF8 LAYER 1-3: which function each holds (one key each; a choice swaps with the key that had it)
    var LF = [['daw', 'DAW'], ['instruments', 'Instruments'], ['midicc', 'MIDI CC']];
    var PAGES = [['mixer', 'Mixer'], ['daw', 'DAW Control'], ['bridge', 'Meter Bridge'], ['instruments', 'Instruments'], ['midicc', 'MIDI CC'], ['controllers', 'Controllers']];
    var lbox = document.getElementById('layers');
    function drawLayers(d) {
      lbox.innerHTML = '';
      lbox.appendChild(document.createTextNode('Layers'));
      lbox.title = 'What the UF8\u2019s LAYER 1\u20133 keys hold: DAW Control, Instruments, MIDI CC (each on one key)';
      d.keys.forEach(function (f, i) {
        var lab = document.createElement('label'), sel = document.createElement('select');
        lab.className = 'lyr';
        lab.appendChild(document.createTextNode(String(i + 1)));
        LF.forEach(function (o) {
          var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1];
          if (o[0] === f) op.selected = true; sel.appendChild(op);
        });
        sel.onchange = function () {
          fetch('/api/layers', { method: 'POST', body: JSON.stringify({ key: i, function: sel.value }) })
            .then(function (r) { return r.json(); }).then(drawLayers);
        };
        lab.appendChild(sel);
        var page = document.createElement('select');
        page.className = 'lyrpage';
        page.title = 'SHIFT + LAYER ' + (i + 1) + ': the app\u2019s page it opens (again: closed)';
        page.setAttribute('aria-label', page.title);
        PAGES.forEach(function (o) {
          var op = document.createElement('option'); op.value = o[0]; op.textContent = '\u21e7 ' + o[1];
          if (o[0] === d.pages[i]) op.selected = true; page.appendChild(op);
        });
        page.onchange = function () {
          fetch('/api/layers', { method: 'POST', body: JSON.stringify({ key: i, page: page.value }) })
            .then(function (r) { return r.json(); }).then(drawLayers);
        };
        lab.appendChild(page);
        lbox.appendChild(lab);
      });
      lbox.hidden = false;
    }
    api('/api/layers').then(drawLayers).catch(function () { });
  }
  layout();
})();
