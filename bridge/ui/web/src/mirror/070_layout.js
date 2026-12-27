  // ------------------------------------------------------------ layout, order, connection

  var builders = { UF8: buildUF8, UF1: buildUF1, UC1: buildUC1 };
  var panels = {}, order = ['UF8', 'UF1', 'UC1'], state = null;
  var rig = document.getElementById('rig');
  try { var saved = JSON.parse(localStorage.getItem('mirrorOrder') || 'null'); if (valid(saved)) order = saved; } catch (e) { }
  function valid(o) { return o && o.length === 3 && ['UF8', 'UF1', 'UC1'].every(function (n) { return o.indexOf(n) >= 0; }); }

  function layout() {
    rig.textContent = '';
    order.forEach(function (n) { rig.appendChild(panels[n].svg); });
    fit();
    paintChips();
  }
  function fit() {
    var gap = 18, total = order.reduce(function (s, n) { return s + panels[n].w; }, 0) + gap * 2;
    var aw = rig.clientWidth - 24, ah = rig.clientHeight - 24;
    var k = Math.max(0.1, Math.min(aw / total, ah / H));
    order.forEach(function (n, i) {
      var s = panels[n].svg;
      s.style.width = (panels[n].w * k) + 'px';
      s.style.height = (H * k) + 'px';
      s.style.marginLeft = i ? (gap * k) + 'px' : '0';
    });
  }
  window.addEventListener('resize', fit);

  function saveOrder() {
    try { localStorage.setItem('mirrorOrder', JSON.stringify(order)); } catch (e) { }
    if (IN_APP) fetch('/api/prefs', { method: 'POST', body: JSON.stringify({ order: order }) }).catch(function () { });
  }
  var dragName = null;
  function paintChips() {
    var box = document.getElementById('order');
    box.textContent = '';
    order.forEach(function (n) {
      var c = document.createElement('span');
      c.className = 'chip'; c.textContent = n; c.draggable = true; c.title = 'Drag to reorder';
      c.addEventListener('dragstart', function () { dragName = n; c.classList.add('dragging'); });
      c.addEventListener('dragend', function () { c.classList.remove('dragging'); });
      c.addEventListener('dragover', function (e) { e.preventDefault(); c.classList.add('over'); });
      c.addEventListener('dragleave', function () { c.classList.remove('over'); });
      c.addEventListener('drop', function (e) {
        e.preventDefault();
        if (!dragName || dragName === n) return;
        order.splice(order.indexOf(dragName), 1);
        order.splice(order.indexOf(n), 0, dragName);
        saveOrder(); layout();
      });
      box.appendChild(c);
    });
  }

  // hide the toolbar for clean recordings (H toggles; hovering the top edge shows it)
  var hide = document.getElementById('hideBar');
  function applyHide(on) {
    document.body.classList.toggle('barHidden', on);
    hide.querySelectorAll('button').forEach(function (b) { var is = !!b.dataset.hide === on; b.classList.toggle('on', is); b.setAttribute('aria-pressed', String(is)); });
    try { localStorage.setItem('mirrorHideBar', on ? '1' : ''); } catch (e) { }
    setTimeout(fit, 200);
  }
  hide.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) applyHide(!!b.dataset.hide); });
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'h' || e.key === 'H') && !e.metaKey && !e.ctrlKey) applyHide(!document.body.classList.contains('barHidden'));
  });
  var hid = false; try { hid = !!localStorage.getItem('mirrorHideBar'); } catch (e) { }
  applyHide(hid);

  Object.keys(builders).forEach(function (n) { panels[n] = builders[n](); });

  function render() {
    if (!state) return;
    Object.keys(panels).forEach(function (n) {
      var p = panels[n], key = n.toLowerCase();
      var st = { uf8: state.uf8, uf1: state.uf1, uc1: state.uc1, pressed: state[key].pressed };
      p.svg.style.opacity = state[key].online ? 1 : 0.35;
      p.ups.forEach(function (f) { try { f(st); } catch (e) { } });
    });
  }
  // knob highlights fade on their own
  setInterval(function () { if (state) render(); }, 120);

  // beside the bridge's own light (bar.js): how many controllers it has, and whether Cubase is open
  var ctl = document.getElementById('ctlStatus'), said = '';
  var offline = document.getElementById('offline'), offlineText = document.getElementById('offlineText');
  function sayControllers(t) {
    if (t !== undefined) said = t;
    var all = [said, PLAY_NAME ? '' : ctl.dataset.note].filter(Boolean).join(' \u00b7 ');
    if (ctl.textContent !== all) ctl.textContent = all;
  }
  window.addEventListener('ctlnote', function () { sayControllers(); });
  function status(on, msg) {
    if (!PLAY_NAME) SSLBar.running(on);
    sayControllers(msg);
    offline.hidden = on;
  }

  var es = null, appRuns = false;                 // appRuns: the app says the bridge is up or on its way
  function connect() {
    if (es) es.close();
    es = new EventSource(BRIDGE + '/events');
    es.onmessage = function (e) {
      try { state = JSON.parse(e.data); } catch (err) { return; }
      var n = ['uf8', 'uf1', 'uc1'].filter(function (k) { return state[k].online; }).length;
      var lt = state.bridge && state.bridge.lights;
      status(true, n + ' of 3 controllers' +
             (lt === 'dimmed' ? ' · dimmed' : lt === 'asleep' ? ' · asleep (touch a control to wake)' : ''));
      if (state.bridge) SSLBar.version(state.bridge.version);
      render();
    };
    es.onerror = function () {
      if (es.readyState === 2) setTimeout(connect, 2000);          // given up: try again
      if (state) { ['uf8', 'uf1', 'uc1'].forEach(function (k) { state[k].online = false; }); render(); }      // dimmed, as unplugged
      if (appRuns) { status(false, ''); offlineText.textContent = 'Starting the bridge\u2026'; return; }
      status(false, '');
      offlineText.textContent = IN_APP ? 'The bridge isn\u2019t running. Press Start.' : 'The bridge isn\u2019t running.';
    };
  }
