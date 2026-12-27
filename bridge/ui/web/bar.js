// The top bar and the notes line, the same on every page.
//   - Nothing is ever cut off: when the window is too narrow, the parts marked data-fold move
//     into a More menu, the highest number first, and come back when there's room.
//   - At the top or the foot of the window (Options), the same on every page.
//   - Start / Stop on every page (the Controllers page has its own: mirror.js).
//   - "Cubase isn't open" sits in the status pill; other notes take a line at the bottom, and the
//     page above makes room for them (--noteh), so they never cover a control.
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
    bar.insertBefore(gap, document.getElementById('version') || document.getElementById('saveState') || more);
    more.addEventListener('toggle', function () { if (!more.open) soon(); });
    // a click anywhere else, or Esc, closes the bar's menus
    var shut = function (e) { document.querySelectorAll('.barmenu[open]').forEach(function (d) { if (!e || !d.contains(e.target)) d.open = false; }); };
    document.addEventListener('click', shut);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') shut(); });
  }
  function over() { return bar.scrollWidth > bar.clientWidth + 1; }
  function unfold() {
    while (folded.length) {
      var f = folded.pop();
      f.mark.parentNode.replaceChild(f.el, f.mark);
    }
    bar.querySelectorAll('.sep.away').forEach(function (s) { s.classList.remove('away'); });
    more.hidden = true;
    document.body.classList.remove('nokeys');
    TIGHT.forEach(function (c) { document.body.classList.remove(c); });
  }
  function fit() {
    if (more.open) return;
    unfold();
    if (over()) document.body.classList.add('nokeys');      // first the keys on the Mixer's buttons (they're in the tips too)
    if (over()) {
      var items = Array.prototype.filter.call(bar.querySelectorAll('[data-fold]'), function (e) { return !e.hidden && e.getClientRects().length; });
      items.sort(function (a, b) { return b.dataset.fold - a.dataset.fold; });
      more.hidden = false;
      for (var i = 0; i < items.length && over(); i++) {
        var el = items[i], mark = document.createComment('');
        el.parentNode.replaceChild(mark, el);
        folded.push({ el: el, mark: mark });
        menu.insertBefore(el, menu.firstChild);
        var s = mark.previousElementSibling;       // the line before it goes too
        if (s && s.classList.contains('sep')) s.classList.add('away');
      }
      if (!folded.length) more.hidden = true;
      document.body.classList.remove('nokeys');                   // back, if what moved left them room
      if (over()) document.body.classList.add('nokeys');
      TIGHT.forEach(function (c) { if (over()) document.body.classList.add(c); });
    }
    sig = now();
  }
  // what the bar's width depends on (not the clock, which changes many times a second)
  function now() {
    var t = [window.innerWidth, bar.className, pill ? pill.textContent : ''];
    document.querySelectorAll('[data-fold], #appControls button, #barRun, #subnav').forEach(function (e) {
      t.push(e.id + (e.hidden ? 'h' : '') + (e.id === 'recBtn' || e.id === 'layers' ? e.textContent.replace(/\d/g, '0') : ''));
    });
    return t.sort().join('|');
  }
  function soon() { clearTimeout(timer); timer = setTimeout(function () { if (now() !== sig) fit(); }, 30); }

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

  // ---------------------------------------------------------------- Start / Stop
  function runButton() {
    if (location.port === '8760' || location.protocol !== 'http:' || document.getElementById('appControls')) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'barRun'; b.hidden = true;
    bar.insertBefore(b, more);
    var on = null;
    function poll() {
      return fetch('/api/status', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (s) {
        b.hidden = false; b.disabled = false; on = !!s.running;
        b.textContent = on ? 'Stop bridge' : 'Start bridge';
      }).catch(function () { b.hidden = true; });
    }
    b.onclick = function () { b.disabled = true; fetch(on ? '/api/stop' : '/api/start', { method: 'POST' }).then(poll, poll); };
    poll(); setInterval(poll, 2000);
  }

  // ---------------------------------------------------------------- the pill's note, the notes line's height
  window.SSLBar = {
    note: function (n) {                          // the "Cubase isn't open" notice, or null
      if (!pill) return;
      var s = pill.querySelector('.pnote');
      pill.classList.toggle('noted', !!n);
      if (!n) { if (s) s.remove(); pill.title = ''; return; }
      if (!s) { s = document.createElement('span'); s.className = 'pnote'; pill.appendChild(s); }
      if (s.textContent !== 'Cubase isn\u2019t open') s.textContent = 'Cubase isn\u2019t open';
      pill.title = n.text;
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
  putBar(place());
  runButton();
  fit();
  window.addEventListener('resize', soon);
  new MutationObserver(soon).observe(bar, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
})();
