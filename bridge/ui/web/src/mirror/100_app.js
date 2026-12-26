  // ---- the app's Start / Stop (only inside the SSL Bridge app)
  if (IN_APP && PLAY_NAME) document.getElementById('sections').hidden = false;
  if (IN_APP && !PLAY_NAME) {
    document.getElementById('appControls').hidden = false;
    document.getElementById('sections').hidden = false;
    var startBtn = document.getElementById('startBtn'), stopBtn = document.getElementById('stopBtn');
    function api(path, method) { return fetch(path, { method: method || 'GET' }).then(function (r) { return r.json(); }); }
    function poll() {
      api('/api/status').then(function (s) {
        appRuns = !!s.running;
        startBtn.disabled = s.running; stopBtn.disabled = !s.running;
        startBtn.hidden = !!s.running; stopBtn.hidden = !s.running;   // one button: the one that applies
        if (!s.running && s.message) { status(false, 'Bridge stopped'); offlineText.textContent = s.message; }
      }).catch(function () { });
    }
    startBtn.onclick = function () { startBtn.disabled = true; api('/api/start', 'POST').then(function (s) { if (s.message) offlineText.textContent = s.message; poll(); setTimeout(connect, 1500); }); };
    stopBtn.onclick = function () { stopBtn.disabled = true; api('/api/stop', 'POST').then(poll); };
    setInterval(poll, 1500); poll();
    api('/api/prefs').then(function (pf) { if (valid(pf.order)) { order = pf.order; layout(); } }).catch(function () { });
    // UF8 LAYER 1-3: which function each holds (one key each; a choice swaps with the key that had it)
    var LF = [['daw', 'DAW'], ['instruments', 'Instruments'], ['midicc', 'MIDI CC']];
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
        lbox.appendChild(lab);
      });
      lbox.hidden = false; document.getElementById('layersSep').hidden = false;
    }
    api('/api/layers').then(drawLayers).catch(function () { });
  }
  layout();
})();

// the View menu closes on a click anywhere else
document.addEventListener('click', function (e) {
  var d = document.getElementById('viewMenu');
  if (d && d.open && !d.contains(e.target)) d.open = false;
});
