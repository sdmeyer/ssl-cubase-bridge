  // ---- session playback: the recorded state, frame by frame
  function fmt(t) {
    t = Math.max(0, t);
    var m = Math.floor(t / 60), s = t - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }
  function seek(t) {
    if (!PLAY) return false;
    var f = PLAY.frames;
    t = Math.max(0, Math.min(PLAY.duration, t));
    var lo = 0, hi = f.length - 1;                 // the last frame at or before t
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (f[mid][0] <= t) lo = mid; else hi = mid - 1; }
    if (lo !== PLAY.at) { PLAY.at = lo; try { state = JSON.parse(f[lo][1]); } catch (e) { } }
    PLAY.t = t; PLAY.clock = PLAY.started + t;
    render();
    if (PLAY.ui) PLAY.ui(t);
    return true;
  }
  function loadSession(name) {
    return fetch(SBASE + '/sessions/' + encodeURIComponent(name)).then(function (r) {
      if (!r.ok) throw new Error('no session called ' + name);
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
    }).then(function (text) {
      var lines = text.split('\n'), head = JSON.parse(lines[0]), frames = [];
      for (var i = 1; i < lines.length; i++) {
        var ln = lines[i];
        if (ln.length < 4 || ln.charAt(ln.length - 1) !== ']') continue;      // a cut-off last line
        var k = ln.indexOf(',');
        frames.push([parseFloat(ln.slice(1, k)), ln.slice(k + 1, -1)]);
      }
      if (!frames.length) throw new Error('the session is empty');
      PLAY = { name: name, head: head, frames: frames, started: head.started, at: -1, t: 0, clock: head.started,
               duration: frames[frames.length - 1][0] + 0.5, playing: false, speed: 1 };
      return PLAY;
    });
  }
  function transport() {
    var bar = document.createElement('div');
    bar.id = 'transport';
    bar.innerHTML = '<button type="button" id="tpPlay" title="Play / pause (space)">Play</button>' +
      '<span id="tpTime">0:00.0</span><input type="range" id="tpPos" min="0" step="0.01" value="0" aria-label="Position">' +
      '<span id="tpLen"></span><select id="tpSpeed" aria-label="Speed"><option value="0.5">0.5x</option>' +
      '<option value="1" selected>1x</option><option value="2">2x</option></select>' +
      '<span class="tpName"></span><button type="button" id="tpExport">Export video</button><span id="tpExportMsg"></span>' +
      '<a href="index.html" id="tpLive">Back to live</a>';
    document.body.appendChild(bar);
    document.body.classList.add('playback');
    var play = bar.querySelector('#tpPlay'), pos = bar.querySelector('#tpPos'), time = bar.querySelector('#tpTime');
    pos.max = PLAY.duration.toFixed(2);
    bar.querySelector('#tpLen').textContent = fmt(PLAY.duration);
    bar.querySelector('.tpName').textContent = PLAY.name;
    PLAY.ui = function (t) { time.textContent = fmt(t); if (!pos.matches(':active')) pos.value = t; };
    var last = 0;
    function tick(ts) {
      if (!PLAY.playing) return;
      var dt = last ? (ts - last) / 1000 : 0; last = ts;
      var t = PLAY.t + dt * PLAY.speed;
      if (t >= PLAY.duration) { seek(PLAY.duration); toggle(false); return; }
      seek(t);
      requestAnimationFrame(tick);
    }
    function toggle(on) {
      PLAY.playing = on === undefined ? !PLAY.playing : on;
      play.textContent = PLAY.playing ? 'Pause' : 'Play';
      if (PLAY.playing) { if (PLAY.t >= PLAY.duration - 0.05) seek(0); last = 0; requestAnimationFrame(tick); }
    }
    play.onclick = function () { toggle(); };
    pos.oninput = function () { seek(parseFloat(pos.value)); };
    bar.querySelector('#tpSpeed').onchange = function () { PLAY.speed = parseFloat(this.value); };
    document.addEventListener('keydown', function (e) { if (e.key === ' ' && e.target.tagName !== 'INPUT') { e.preventDefault(); toggle(); } });
    exportButton(bar.querySelector('#tpExport'), bar.querySelector('#tpExportMsg'), PLAY.name);
    fit();
  }
  // Export video: tools/session_video.py, run by whoever serves the page (the app, or the bridge)
  function exportButton(btn, msg, name) {
    function poll() {
      fetch(SBASE + '/export').then(function (r) { return r.json(); }).then(function (x) {
        if (x.name !== name) return;
        if (x.running) {
          btn.disabled = true;
          msg.textContent = (/^encoding/.test(x.message || '') ? 'Encoding ' : 'Exporting ') + Math.round((x.done || 0) * 100) + '% ';
          var c = document.createElement('a');
          c.href = '#'; c.textContent = 'Cancel';
          c.onclick = function (e) { e.preventDefault(); fetch(SBASE + '/export/cancel', { method: 'POST' }); };
          msg.appendChild(c);
          setTimeout(poll, 1000);
        } else {
          btn.disabled = false;
          msg.textContent = x.ok ? 'Saved ' + name + '.mp4' : (x.message || 'Export failed');
          msg.title = x.message || '';
          if (x.ok) {
            var a = document.createElement('a');
            a.href = '#'; a.textContent = ' Show in Finder';
            a.onclick = function (e) { e.preventDefault(); fetch(SBASE + '/export/reveal?name=' + encodeURIComponent(name), { method: 'POST' }); };
            msg.appendChild(a);
          }
        }
      }).catch(function () { });
    }
    btn.onclick = function () {
      btn.disabled = true; msg.textContent = 'Starting…';
      fetch(SBASE + '/export?name=' + encodeURIComponent(name), { method: 'POST' }).then(function (r) { return r.json(); })
        .then(function (x) { if (!x.ok) { btn.disabled = false; msg.textContent = x.message || 'Export failed'; } else setTimeout(poll, 800); })
        .catch(function () { btn.disabled = false; msg.textContent = 'Export failed'; });
    };
    poll();
  }

