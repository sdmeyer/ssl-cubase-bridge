  // ---- Record and Sessions (live view): recording runs in the bridge, so the app can be closed
  function recorder() {
    var bar = document.getElementById('bar'), ver = document.getElementById('version');
    var rec = document.createElement('button'); rec.type = 'button'; rec.id = 'recBtn'; rec.dataset.fold = '59'; rec.title = 'Record what the controllers show, to play back or export as video';
    var list = document.createElement('button'); list.type = 'button'; list.id = 'sessBtn'; list.dataset.fold = '60'; list.textContent = 'Sessions';
    var panel = document.createElement('div'); panel.id = 'sessPanel'; panel.hidden = true;
    bar.insertBefore(rec, ver); bar.insertBefore(list, ver); document.body.appendChild(panel);
    var on = false;
    function show(s) {
      on = !!(s && s.recording);
      rec.classList.toggle('on', on);
      rec.innerHTML = on ? '<i></i>Stop ' + fmt(s.elapsed || 0).replace(/\.\d$/, '') : '<i></i>Record';
    }
    function poll() { fetch(BRIDGE + '/record').then(function (r) { return r.json(); }).then(show).catch(function () { show(null); }); }
    rec.onclick = function () {
      rec.disabled = true;
      fetch(BRIDGE + '/record/' + (on ? 'stop' : 'start'), { method: 'POST' }).then(function (r) { return r.json(); })
        .then(function (s) { show(s); if (!on && !panel.hidden) fill(); })
        .catch(function () { }).then(function () { rec.disabled = false; });
    };
    setInterval(poll, 1000); poll();
    function fill() {
      panel.textContent = 'Loading…';
      fetch(SBASE + '/sessions').then(function (r) { return r.json(); }).then(function (x) {
        panel.textContent = '';
        var head = document.createElement('div'); head.className = 'sessHead';
        head.textContent = x.sessions.length ? 'Recorded sessions' : 'No sessions yet. Press Record, play your demo, press Stop.';
        panel.appendChild(head);
        x.sessions.forEach(function (s) {
          var row = document.createElement('div'); row.className = 'sessRow';
          var n = document.createElement('span'); n.className = 'sessName';
          n.textContent = s.name + (s.duration ? '  ·  ' + fmt(s.duration).replace(/\.\d$/, '') : s.recording ? '  ·  recording' : '');
          row.appendChild(n);
          if (!s.recording) {
            var p = document.createElement('a'); p.href = 'index.html?session=' + encodeURIComponent(s.name); p.textContent = 'Play';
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
    list.onclick = function () { panel.hidden = !panel.hidden; if (!panel.hidden) fill(); };
  }

  if (PLAY_NAME) {
    if (RENDER) { document.body.classList.add('render'); document.body.classList.add('barHidden'); }
    loadSession(PLAY_NAME).then(function () {
      offline.hidden = true;
      status(true, 'Playing back ' + PLAY.name);
      document.getElementById('version').textContent = PLAY.head.version ? 'recorded with v' + PLAY.head.version : '';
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

