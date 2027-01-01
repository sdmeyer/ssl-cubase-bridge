// The top bar and the notes line, the same on every page.
//   - Nothing is ever cut off: when the window is too narrow, the parts marked data-fold move
//     into a More menu, the highest number first, and come back when there's room.
//   - At the top or the foot of the window (Options), the same on every page.
//   - At its right end, always: Options (the panel at the right), Start or Stop, and the light:
//     Bridge Running or Bridge Stopped.
//   - "Cubase isn't open" is beside the controllers on the Controllers page; other notes take a line at
//     the bottom, and the page above makes room for them (--noteh), so they never cover a control.
(function () {
  'use strict';
  var bar = document.getElementById('bar');
  if (!bar) return;
  var pill = bar.querySelector('.pill'), more = null, menu = null, folded = [], sig = '', timer = 0;
  // when even that isn't enough, one after the other: no words in the pill, tabs closer together
  var TIGHT = ['tight2', 'tight3'];

  function make() {
    more = document.createElement('details'); more.id = 'moreMenu'; more.className = 'barmenu'; more.hidden = true;
    more.innerHTML = '<summary title="What doesn\u2019t fit in the bar">More</summary><div class="menu"></div>';
    menu = more.lastChild;
    bar.insertBefore(more, pill);
    var gap = document.createElement('span'); gap.className = 'bargap';      // what follows sits at the right
    bar.insertBefore(gap, document.getElementById('ctlStatus') || document.getElementById('saveState') || more);
    more.addEventListener('toggle', function () { if (!more.open) soon(); });
    // a click anywhere else, or Esc, closes the bar's menus
    var shut = function (e) { document.querySelectorAll('.barmenu[open]').forEach(function (d) { if (!e || !d.contains(e.target)) d.open = false; }); };
    document.addEventListener('click', shut);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') shut(); });
  }
  function over() {                       // past its end, or into the margin there
    if (bar.scrollWidth > bar.clientWidth + 1) return true;
    var edge = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight);
    return Array.prototype.some.call(bar.children, function (e) { return e.getClientRects().length && e.getBoundingClientRect().right > edge + 1; });
  }
  function unfold() {
    while (folded.length) {
      var f = folded.pop();
      f.mark.parentNode.replaceChild(f.el, f.mark);
    }
    bar.querySelectorAll('.sep.away').forEach(function (s) { s.classList.remove('away'); });
    more.hidden = true;
    document.body.classList.remove('nolegend', 'nolays', 'slimlays', 'shortnav');
    TIGHT.forEach(function (c) { document.body.classList.remove(c); });
  }
  function fit() {
    if (more.open) return;
    unfold();
    if (over()) document.body.classList.add('shortnav');    // "Meter Bridge" is "Meter", first
    if (over()) document.body.classList.add('nolegend');     // then what the plug-in colors mean goes
    if (over()) document.body.classList.add('slimlays');    // then the layouts' numbers get narrow
    // then the Mixer's icons are worth more than words: the bar's other parts get closer together before they'd go
    if (document.getElementById('foldBar')) TIGHT.forEach(function (c) { if (over()) document.body.classList.add(c); });
    if (over()) TIGHT.forEach(function (c) { document.body.classList.remove(c); });
    if (over() && document.getElementById('lays')) {      // the layouts' numbers are in Options > Show too: they go before anything moves to More
      document.body.classList.add('nolays');
      TIGHT.forEach(function (c) { if (over()) document.body.classList.add(c); });
      if (over()) TIGHT.forEach(function (c) { document.body.classList.remove(c); });
    }
    if (over()) {
      var items = Array.prototype.filter.call(bar.querySelectorAll('[data-fold]'), function (e) { return !e.hidden && e.getClientRects().length; });
      items.sort(function (a, b) { return b.dataset.fold - a.dataset.fold; });
      more.hidden = false;
      for (var i = 0; i < items.length && over(); i++) {
        var el = items[i], mark = document.createComment('');
        el.parentNode.replaceChild(mark, el);
        folded.push({ el: el, mark: mark });
        menu.insertBefore(el, menu.firstChild);
        var s = mark.nextElementSibling;           // its line goes too: the one after it on the Mixer, before it elsewhere
        if (!s || !s.hasAttribute('data-after')) s = mark.previousElementSibling;
        if (s && s.classList.contains('sep')) s.classList.add('away');
        if (over()) {                              // closer together may be enough, before the next one goes too
          TIGHT.forEach(function (c) { if (over()) document.body.classList.add(c); });
          if (over()) TIGHT.forEach(function (c) { document.body.classList.remove(c); });
        }
      }
      if (!folded.length) more.hidden = true;
      TIGHT.forEach(function (c) { if (over()) document.body.classList.add(c); });
    }
    sig = now();
  }
  // what the bar's width depends on (not the clock, which changes many times a second)
  function now() {
    var t = [window.innerWidth, bar.className, pill ? pill.textContent : ''];
    document.querySelectorAll('[data-fold], #barRun, #recNow, #subnav').forEach(function (e) {
      t.push(e.id + (e.hidden ? 'h' : '') + (e.id === 'recNow' || e.id === 'ctlStatus' || e.id === 'layers' ? e.textContent.replace(/\d/g, '0') : ''));
    });
    return t.sort().join('|');
  }
  function soon() { clearTimeout(timer); timer = setTimeout(function () { if (now() !== sig) fit(); }, 30); }

  // ---------------------------------------------------------------- the Mixer's bar: its parts in the order you like, each with its line after it
  var PARTS = [['sections', 'Pages', 'The pages: Controllers, Mixer and the others'], ['mixTransport', 'Transport', 'Cubase\u2019s transport and time'], ['foldBar', 'Buttons', 'What\u2019s open on the strips'], ['lays', 'Layouts', 'The five saved mixer layouts'], ['legend', 'Colors', 'The plug-in colors, when they\u2019re on']], ordRow = null;
  function order() {
    var own = null; try { own = JSON.parse(localStorage.getItem('barOrder') || 'null'); } catch (e) { }
    var all = PARTS.map(function (p) { return p[0]; });
    return Array.isArray(own) && own.slice().sort().join() === all.slice().sort().join() ? own : all;
  }
  function putOrder() {
    if (!document.getElementById('foldBar')) return;
    if (more) unfold();
    var now = order(), at = bar.querySelector('.bargap');
    now.forEach(function (id) { bar.insertBefore(document.getElementById(id), at); bar.insertBefore(bar.querySelector('.sep[data-after="' + id + '"]'), at); });
    if (ordRow) {
      var held = document.activeElement && document.activeElement.getAttribute('data-part');
      now.forEach(function (id) { ordRow.appendChild(ordRow.querySelector('[data-part="' + id + '"]')); });
      if (held) ordRow.querySelector('[data-part="' + held + '"]').focus();      // (moving it took the focus off)
      document.getElementById('barOrdBack').disabled = now.join() === PARTS.map(function (p) { return p[0]; }).join();
    }
    fit();
  }
  function keepOrder(o) { try { if (o) localStorage.setItem('barOrder', JSON.stringify(o)); else localStorage.removeItem('barOrder'); } catch (e) { } putOrder(); }
  function moveTo(id, to) { var o = order().slice(); o.splice(o.indexOf(id), 1); o.splice(Math.max(0, Math.min(o.length, to)), 0, id); keepOrder(o); }
  // Options > App: drag one onto another to take its place, or the arrow keys
  function orderRow() {
    var box = document.createElement('div'), held = null;
    box.id = 'barOrd';
    box.innerHTML = '<div class="line colrow"><span>Order</span><span><button type="button" id="barOrdBack">Default</button></span></div><div class="ordchips" role="group" aria-label="Order of the menu bar\u2019s parts, left to right">' +
      PARTS.map(function (p) { return '<button type="button" class="chip" draggable="true" data-part="' + p[0] + '" title="' + p[2] + '. Drag it, or press \u2190 \u2192">' + p[1] + '</button>'; }).join('') + '</div>';
    ordRow = box.lastChild;
    var part = function (e) { var b = e.target.closest && e.target.closest('[data-part]'); return b && b.getAttribute('data-part'); };
    ordRow.addEventListener('dragstart', function (e) { held = part(e); if (held) { e.dataTransfer.setData('text/plain', held); e.dataTransfer.effectAllowed = 'move'; } });
    ordRow.addEventListener('dragover', function (e) { if (held) { e.preventDefault(); var p = part(e); ordRow.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('over', c.getAttribute('data-part') === p && p !== held); }); } });
    ordRow.addEventListener('drop', function (e) { var p = part(e); if (held) e.preventDefault(); if (held && p && p !== held) moveTo(held, order().indexOf(p)); });
    ordRow.addEventListener('dragend', function () { held = null; ordRow.querySelectorAll('.over').forEach(function (c) { c.classList.remove('over'); }); });
    ordRow.addEventListener('keydown', function (e) {
      var p = part(e), d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (p && d) { e.preventDefault(); e.stopPropagation(); moveTo(p, order().indexOf(p) + d); }
    });
    box.querySelector('#barOrdBack').onclick = function () { keepOrder(null); };
    return box;
  }
  window.addEventListener('storage', function (e) { if (e.key === 'barOrder') putOrder(); });

  // ---------------------------------------------------------------- at the top or the foot of the window, on every page
  function place() {
    try {
      var p = localStorage.getItem('barPlace');
      if (!p) p = (JSON.parse(localStorage.getItem('mixer.view') || '{}') || {}).bar;      // chosen when only the Mixer had it
      return p === 'bottom' ? 'bottom' : 'top';
    } catch (e) { return 'top'; }
  }
  function putBar(p) {
    document.body.classList.toggle('barlow', p === 'bottom');
    document.querySelectorAll('[data-bar]').forEach(function (b) {
      var on = b.getAttribute('data-bar') === p;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    window.dispatchEvent(new Event('resize'));
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-bar]');
    if (!b) return;
    try { localStorage.setItem('barPlace', b.getAttribute('data-bar')); } catch (x) { }
    putBar(b.getAttribute('data-bar'));
  });
  window.addEventListener('storage', function (e) { if (e.key === 'barPlace') putBar(place()); });

  // ---------------------------------------------------------------- the accent (the colors: mirror.css)
  var GRAY = '#929292', acc = null;
  var NAMED = { blue: '#2563d6', teal: '#0b7680', green: '#2e8443', yellow: '#dcc800', orange: '#ff8a1a', magenta: '#c02a7c' };      // as v0.52 to v0.54 kept it
  function accent() {
    var a = ''; try { a = localStorage.getItem('accent') || ''; } catch (e) { }
    a = NAMED[a] || a;
    return /^#[0-9a-f]{6}$/i.test(a) ? a.toLowerCase() : GRAY;
  }
  function putAccent(a) {
    var root = document.documentElement.style, own = a !== GRAY, d = Look.shadesOf(a), t = window.SSLTheme && SSLTheme.light() ? Look.shadesOf(a, true) : d;
    for (var k in t) if (own) { root.setProperty('--' + k, t[k]); root.setProperty('--d-' + k, d[k]); } else { root.removeProperty('--' + k); root.removeProperty('--d-' + k); }      // d-: on a drawn controller, dark in both
    document.documentElement.toggleAttribute('data-own', own);
    if (acc) { acc.set(a); acc.back.disabled = !own; }
  }
  function keepAccent(a) { try { localStorage.setItem('accent', a); } catch (x) { } putAccent(a); }
  window.addEventListener('storage', function (e) { if (e.key === 'accent') putAccent(accent()); });

  // ---------------------------------------------------------------- the theme (theme.js, light.css)
  var THEMES = [['dark', 'Dark', 'Dark gray, light text'], ['light', 'Light', 'Light gray, dark text; screens and controllers stay dark'], ['auto', 'Auto', 'As this Mac is set: System Settings > Appearance']], themeRow = null;
  function putTheme() {
    if (themeRow) themeRow.querySelectorAll('[data-theme-pick]').forEach(function (b) { var on = b.getAttribute('data-theme-pick') === SSLTheme.choice(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    putAccent(accent());
  }
  window.addEventListener('theme', putTheme);
  window.addEventListener('storage', function (e) { if (e.key === 'theme') putTheme(); });

  // ---------------------------------------------------------------- the lettering (lettering.css): 'console' to start with, 'british' or 'system'
  var FACES = [['console', 'British', 'Helvetica, narrow for the small labels, as on a studio desk'], ['british', 'More British', 'Gill Sans on the panel; the screens stay as they are'], ['system', 'System', 'The Mac\u2019s own font']], faceRow = null;
  function letters() {
    var f = ''; try { f = localStorage.getItem('letters') || ''; } catch (e) { }
    return FACES.some(function (x) { return x[0] === f; }) ? f : 'console';
  }
  function putLetters(f) {
    document.documentElement.setAttribute('data-letters', f);
    if (faceRow) faceRow.querySelectorAll('[data-face]').forEach(function (b) { var on = b.getAttribute('data-face') === f; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    var again = function () { window.dispatchEvent(new Event('resize')); };      // the text's size has changed: what is fitted to it is fitted again
    again(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(again);
  }
  function keepLetters(f) { try { localStorage.setItem('letters', f); } catch (x) { } putLetters(f); }
  window.addEventListener('storage', function (e) { if (e.key === 'letters') putLetters(letters()); });

  // ---------------------------------------------------------------- Options, Start / Stop, the pill: the same at the right end of every page's bar
  var IN_APP = location.port !== '8760' && location.protocol === 'http:', runs = null;
  var opt = document.createElement('button'), run = document.createElement('button'), panel = document.getElementById('optPanel');
  // Options: the panel at the right. It stays open while the page changes beside it; its x, Esc or the button closes it
  function options(on) {
    if (!panel || panel.hidden === !on) return;
    panel.hidden = !on; document.body.classList.toggle('optsopen', on);
    opt.classList.toggle('on', on); opt.setAttribute('aria-expanded', String(on));
    window.dispatchEvent(new CustomEvent('options', { detail: on }));
    window.dispatchEvent(new Event('resize'));
  }
  function ends() {
    opt.type = run.type = 'button'; opt.id = 'optBtn'; run.id = 'barRun'; run.hidden = true;
    opt.textContent = 'Options'; opt.setAttribute('aria-controls', 'optPanel'); opt.setAttribute('aria-expanded', 'false');
    bar.insertBefore(opt, pill); bar.insertBefore(run, pill);
    if (!panel) { opt.hidden = true; return; }
    var head = document.createElement('div'), info = document.createElement('div');
    head.className = 'ohead'; head.innerHTML = '<h2>Options</h2><button type="button" id="optClose" class="nx" aria-label="Close Options">\u00d7</button>';
    panel.insertBefore(head, panel.firstChild);
    // for the whole app: the same on every page
    var all = document.createElement('div');
    all.innerHTML = '<b>App</b><div class="line" id="barPos" role="group" aria-label="Menu bar position"><span>Menu bar position</span><span class="pick2">' +
      '<button type="button" data-bar="top">Top</button><button type="button" data-bar="bottom">Bottom</button></span></div>' +
      '<div class="line" id="themeRow" role="group" aria-label="Theme"><span>Theme</span><span class="pick2">' + THEMES.map(function (x) { return '<button type="button" data-theme-pick="' + x[0] + '" title="' + x[2] + '">' + x[1] + '</button>'; }).join('') + '</span></div>' +
      '<div class="line colrow" id="accentRow"><span>Accent color</span><span><button type="button" title="Back to gray">Default</button></span></div>' +
      '<div class="line" id="letterRow" role="group" aria-label="Lettering"><span>Lettering</span><span class="pick2">' + FACES.map(function (x) { return '<button type="button" data-face="' + x[0] + '" title="' + x[2] + '">' + x[1] + '</button>'; }).join('') + '</span></div>';
    faceRow = all.querySelector('#letterRow'); themeRow = all.querySelector('#themeRow');
    themeRow.onclick = function (e) { var b = e.target.closest('[data-theme-pick]'); if (b) { SSLTheme.set(b.getAttribute('data-theme-pick')); putTheme(); } };
    faceRow.onclick = function (e) { var b = e.target.closest('[data-face]'); if (b) keepLetters(b.getAttribute('data-face')); };
    acc = Look.swatch(accent(), 'Accent color', function (c, h) { keepAccent(h); }, putAccent);
    acc.back = all.querySelector('#accentRow button'); acc.back.onclick = function () { keepAccent(GRAY); };
    acc.back.parentNode.appendChild(acc);
    var tab = panel.querySelector('#barAt');                       // the Mixer's Options are in tabs: each of these in its place there
    if (tab) { tab.appendChild(all.querySelector('#barPos')); tab.appendChild(orderRow()); panel.querySelector('#themeAt').appendChild(themeRow); panel.querySelector('#accentAt').appendChild(all.querySelector('#accentRow')); panel.querySelector('#accentAt').appendChild(faceRow); } else panel.querySelector('.obody').appendChild(all);
    info.className = 'line verline'; info.innerHTML = '<span>Version <span id="version"></span></span>';
    (tab ? tab.parentNode : panel.querySelector('.obody')).appendChild(info);
    opt.onclick = function () { options(panel.hidden); };
    var ob = panel.querySelector('.obody'), below = function () { ob.classList.toggle('more', ob.scrollHeight - ob.scrollTop - ob.clientHeight > 4); };
    ob.addEventListener('scroll', below); ob.addEventListener('click', function () { setTimeout(below, 50); });
    window.addEventListener('resize', below); window.addEventListener('options', function () { setTimeout(below, 50); });
    head.lastChild.onclick = function () { options(false); opt.focus({ preventScroll: true }); };
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || document.querySelector('.modal:not([hidden]), #about')) return;
      setTimeout(function () { if (!e.defaultPrevented) options(false); }, 0);      // (Esc while the Mixer waits for a new key is for that)
    });
  }
  function light(on) {                            // true, false; the bridge itself, whatever page asks
    if (!pill) return;
    pill.classList.toggle('on', on); pill.classList.toggle('off', !on);
    var d = pill.querySelector('#dot'), t = pill.querySelector('#statusText'), say = on ? 'Bridge Running' : 'Bridge Stopped';
    d.className = on ? 'on' : 'off';
    if (t.textContent !== say) t.textContent = say;
  }
  function poll() {
    return fetch('/api/status', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (s) {
      var was = runs; runs = !!s.running;
      run.hidden = run.disabled = false; run.textContent = runs ? 'Stop' : 'Start'; run.title = runs ? 'Stop the bridge' : 'Start the bridge';
      light(runs);
      window.dispatchEvent(new CustomEvent('bridge', { detail: { running: runs, changed: was !== runs, message: s.message || '' } }));
    }).catch(function () { run.hidden = true; light(false); });
  }
  run.onclick = function () { run.disabled = true; fetch(runs ? '/api/stop' : '/api/start', { method: 'POST' }).then(poll, poll); };

  // ---------------------------------------------------------------- for the pages
  window.SSLBar = {
    running: function (on) { if (!IN_APP) light(on); },      // a page opened from the bridge's own port: its stream says so
    version: function (v) { var e = document.getElementById('version'); if (e && v && e.textContent !== 'v' + v) e.textContent = 'v' + v; },
    note: function (n) {                          // the "Cubase isn't open" notice, or null: beside the controllers, and in the pill's tip
      var c = document.getElementById('ctlStatus');
      if (pill) pill.title = n ? n.text : '';
      if (c) { c.dataset.note = n ? 'Cubase isn\u2019t open' : ''; window.dispatchEvent(new Event('ctlnote')); }
    },
    room: function (box) {
      var set = function () {
        document.documentElement.style.setProperty('--noteh', box.offsetHeight + 'px');
        window.dispatchEvent(new Event('resize'));
      };
      if (window.ResizeObserver) new ResizeObserver(set).observe(box); else set();
    }
  };
  make();
  ends();
  if (IN_APP) { poll(); setInterval(poll, 1500); }
  putBar(place());
  putTheme();
  putLetters(letters());
  putOrder();
  fit();
  window.addEventListener('resize', soon);
  new MutationObserver(soon).observe(bar, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
})();
