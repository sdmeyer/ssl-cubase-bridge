  // ---- Record and Sessions (live view): recording runs in the bridge, so the app can be closed
  function recorder() {
    // in Options; while it records, a red button in the bar too
    var rec = document.getElementById('recBtn'), now = document.getElementById('recNow'), panel = document.getElementById('sessPanel');
    document.getElementById('recBox').hidden = false;
    var on = false;
    function show(s) {
      on = !!(s && s.recording);
      rec.classList.toggle('on', on);
      var t = on ? fmt(s.elapsed || 0).replace(/\.\d$/, '') : '';
      rec.innerHTML = on ? '<i></i>Stop ' + t : '<i></i>Record';
      now.hidden = !on; now.lastChild.textContent = t;
    }
    function poll() { fetch(BRIDGE + '/record').then(function (r) { return r.json(); }).then(show).catch(function () { show(null); }); }
    rec.onclick = now.onclick = function () {
      rec.disabled = now.disabled = true;
      fetch(BRIDGE + '/record/' + (on ? 'stop' : 'start'), { method: 'POST' }).then(function (r) { return r.json(); })
        .then(function (s) { show(s); if (!on) fill(); })
        .catch(function () { }).then(function () { rec.disabled = now.disabled = false; });
    };
    setInterval(poll, 1000); poll();
    function fill() {
      panel.textContent = 'Loading…';
      fetch(SBASE + '/sessions').then(function (r) { return r.json(); }).then(function (x) {
        panel.textContent = '';
        var head = document.createElement('div'); head.className = 'sessHead';
        head.textContent = x.sessions.length ? '' : 'None yet. Press Record, play your demo, press Stop.';
        if (head.textContent) panel.appendChild(head);
        x.sessions.forEach(function (s) {
          var row = document.createElement('div'); row.className = 'sessRow';
          var n = document.createElement('span'); n.className = 'sessName';
          n.textContent = s.name + (s.duration ? '  ·  ' + fmt(s.duration).replace(/\.\d$/, '') : s.recording ? '  ·  recording' : '');
          row.appendChild(n);
          if (!s.recording) {
            var p = document.createElement('button'); p.type = 'button'; p.textContent = 'Play'; p.onclick = function () { location.href = 'index.html?session=' + encodeURIComponent(s.name); };
            var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Export video';
            var m = document.createElement('span'); m.className = 'sessMsg';
            row.appendChild(p); row.appendChild(b); row.appendChild(m);
            exportButton(b, m, s.name);
          }
          panel.appendChild(row);
        });
        var foot = document.createElement('div'); foot.className = 'sessFoot'; foot.textContent = 'Saved in ' + x.dir;
        panel.appendChild(foot);
      }).catch(function () { panel.textContent = 'The session list isn\u2019t available (is the bridge running?)'; });
    }
    window.addEventListener('options', function (e) { if (e.detail) fill(); });
  }

  if (PLAY_NAME) {
    if (RENDER) { document.body.classList.add('render'); document.body.classList.add('barHidden'); }
    loadSession(PLAY_NAME).then(function () {
      offline.hidden = true;
      status(true, 'Playing back ' + PLAY.name + (PLAY.head.version ? ' (recorded with v' + PLAY.head.version + ')' : ''));
      if (!RENDER) transport();
      seek(0);
      window.__session = { started: PLAY.started, duration: PLAY.duration, frames: PLAY.frames.length,
                           seek: function (t) { seek(t); return [PLAY.at, PLAY.frames[PLAY.at][0]]; } };
    }).catch(function (e) { status(false, String(e.message || e)); offlineText.textContent = String(e.message || e); window.__session = { error: String(e.message || e) }; });
  } else {
    connect();
    setInterval(function () { if (es && es.readyState === 2) connect(); }, 2000);
    recorder();
  }

