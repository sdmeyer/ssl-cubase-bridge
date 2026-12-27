// Every page: the app's notices (SSL 360 running, a controller unplugged, Cubase scripts to
// reload, a new version) in lines along the bottom, and the About panel (versions, the
// update check, Copy diagnostics). Both come from the app (app.py, ui/appinfo.py); a page
// opened from the bridge's own port (8760) has no app behind it and shows neither.
(function () {
  'use strict';
  if (location.port === '8760' || location.protocol !== 'http:' || document.body.classList.contains('render')) return;
  var POLL = 5000, hidden = {}, box = null, last = '';

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function get(url) { return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function dismissed(id) { try { return localStorage.getItem('ssl.notice.' + id) === '1'; } catch (e) { return false; } }
  function dismiss(n) {
    hidden[n.id + '|' + n.text] = true;                    // warnings: until they change
    if (n.dismissable) { try { localStorage.setItem('ssl.notice.' + n.id, '1'); } catch (e) { } }
    draw(lastList);
  }

  var lastList = [];
  function draw(list) {
    lastList = list;
    if (!box) { box = el('div'); box.id = 'notices'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); if (window.SSLBar) SSLBar.room(box); }
    // Cubase closed isn't a problem to solve: it's said beside the controllers (bar.js)
    if (window.SSLBar) SSLBar.note(list.filter(function (n) { return n.id === 'nocubase'; })[0] || null);
    var shown = list.filter(function (n) { return n.id !== 'nocubase' && !hidden[n.id + '|' + n.text] && !(n.dismissable && dismissed(n.id)); });
    var sig = JSON.stringify(shown);
    if (sig === last) return;
    last = sig;
    box.innerHTML = '';
    shown.forEach(function (n) {
      var c = el('div', 'notice ' + (n.kind || 'info'));
      c.appendChild(el('i', 'nic'));
      var t = el('div', 'ntext');
      t.appendChild(el('span', '', n.text));
      if (n.help) t.appendChild(el('span', 'nhelp', n.help));
      if (n.link) {
        var a = el('a', 'nlink', n.link.label); a.href = n.link.url; a.target = '_blank'; a.rel = 'noopener';
        t.appendChild(a);
      }
      c.appendChild(t);
      var x = el('button', 'nx', '\u00d7'); x.type = 'button'; x.title = n.dismissable ? 'Don\u2019t show this again' : 'Hide';
      x.setAttribute('aria-label', x.title); x.onclick = function () { dismiss(n); };
      c.appendChild(x);
      box.appendChild(c);
    });
  }
  function poll() {
    get('/api/notices').then(function (d) { draw(d.notices || []); }).catch(function () { draw([]); });
  }

  // ---------------------------------------------------------------- About
  var panel = null;
  function row(label, value) { var r = el('div', 'arow'); r.appendChild(el('span', 'alab', label)); var v = el('span', 'aval'); if (value instanceof Node) v.appendChild(value); else v.textContent = value; r.appendChild(v); return r; }
  function link(label, url) { var a = el('a', '', label); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a; }
  function openAbout() {
    if (panel) { closeAbout(); return; }
    panel = el('div'); panel.id = 'about'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'About SSL Cubase Bridge');
    var card = el('div', 'acard');
    var head = el('div', 'ahead'); head.appendChild(el('h2', '', 'SSL Cubase Bridge'));
    var x = el('button', 'nx', '\u00d7'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = closeAbout; head.appendChild(x);
    card.appendChild(head);
    var body = el('div', 'abody'); card.appendChild(body);
    panel.appendChild(card);
    panel.onclick = function (e) { if (e.target === panel) closeAbout(); };
    document.body.appendChild(panel);
    fill(body);
  }
  function closeAbout() { if (panel) { panel.remove(); panel = null; } }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panel) closeAbout(); });

  function fill(body) {
    body.innerHTML = '';
    get('/api/about').then(function (a) {
      body.appendChild(row('Version', 'v' + a.version + (a.bridgeVersion && a.bridgeVersion !== a.version ? ' (the running bridge: v' + a.bridgeVersion + ': Stop and Start it)' : '')));
      var up = el('span');
      up.appendChild(document.createTextNode(a.newer ? a.latest + ' is available. ' : a.checkFailed ? 'Couldn\u2019t reach GitHub to check; it tries again within the hour. ' : a.latest ? 'Up to date. ' : a.checked ? 'No release found. ' : 'Not checked yet. '));
      if (a.newer) up.appendChild(link('What\u2019s new', a.latestUrl));
      body.appendChild(row('Updates', up));
      var tog = el('label', 'achk'), cb = el('input'); cb.type = 'checkbox'; cb.checked = a.updateCheck;
      cb.onchange = function () { post('/api/prefs', { update_check: cb.checked }).then(function () { fill(body); }); };
      tog.appendChild(cb); tog.appendChild(document.createTextNode(' Check for new versions once a day'));
      var now = el('button', 'abtn', 'Check now'); now.type = 'button'; now.disabled = !a.updateCheck;
      now.onclick = function () { now.disabled = true; now.textContent = 'Checking\u2026'; post('/api/update/check').then(function () { fill(body); }).catch(function () { fill(body); }); };
      var ur = el('div', 'arow sub'); ur.appendChild(tog); ur.appendChild(now); body.appendChild(ur);
      body.appendChild(el('p', 'anote', 'The check asks GitHub for the newest release; it sends nothing about you or your setup.'));
      var st = el('label', 'achk'), sb = el('input'); sb.type = 'checkbox'; sb.checked = a.autostart;
      sb.onchange = function () { post('/api/prefs', { autostart: sb.checked }); };
      st.appendChild(sb); st.appendChild(document.createTextNode(' Start the bridge when the app opens'));
      body.appendChild(row('Bridge', st));
      var links = el('span'); links.appendChild(link('GitHub', a.repo)); links.appendChild(document.createTextNode(' \u00b7 '));
      links.appendChild(link('Releases', a.releases)); links.appendChild(document.createTextNode(' \u00b7 ')); links.appendChild(link('Videos', a.playlist));
      body.appendChild(row('Links', links));
      // diagnostics
      body.appendChild(el('h3', '', 'Diagnostics'));
      body.appendChild(el('p', 'anote', 'For a bug report: versions, macOS, which controllers are connected, the Cubase scripts\u2019 state, counts of caught errors and the bridge\u2019s recent log. Only log lines known to hold no names, serial numbers or paths are included. This is exactly what gets copied:'));
      var pre = el('pre', 'adiag', 'Loading\u2026'); body.appendChild(pre);
      var copy = el('button', 'abtn primary', 'Copy diagnostics'); copy.type = 'button';
      var said = el('span', 'asaid');
      copy.onclick = function () {
        post('/api/diagnostics/copy').then(function (d) { pre.textContent = d.text; said.textContent = d.copied ? 'Copied. Paste it into your GitHub issue.' : 'Couldn\u2019t reach the clipboard: select the text above and copy it.'; })
          .catch(function () { said.textContent = 'Couldn\u2019t copy.'; });
      };
      var cr = el('div', 'arow sub'); cr.appendChild(copy); cr.appendChild(said); body.appendChild(cr);
      get('/api/diagnostics').then(function (d) { pre.textContent = d.text; }).catch(function () { pre.textContent = 'Not available.'; });
      // the routing test: 197_routing_test.js in the UF8 script
      body.appendChild(el('h3', '', 'Routing test'));
      body.appendChild(el('p', 'anote', 'Finds out whether this Cubase lets the app change inputs, outputs and send destinations, and what it shows of the Control Room. Make an empty audio track called TEST, one of the eight on the UF8, with a send on it if you like. Only that track is written to, and it may end up disconnected; everything else is only read. It takes about half a minute.'));
      var tr = el('div', 'arow sub'), tb = el('button', 'abtn', 'Run the test'), ts = el('span', 'asaid'), M = 'http://' + location.hostname + ':8760'; tb.type = 'button';
      tb.onclick = function () {
        var t0 = Date.now(), end = function (t) { ts.textContent = t; tb.disabled = false; };
        tb.disabled = true; ts.textContent = 'Running\u2026';
        fetch(M + '/mixer/test', { method: 'POST', body: '{}' }).then(function look() {
          setTimeout(function () {
            if (!panel) return;
            fetch(M + '/state', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (s) {
              var t = s.mixer && s.mixer.test;
              if (t) end(!t.file ? 'Couldn\u2019t save the answers.' : 'Done' + (t.track ? '' : ', but no track called TEST was on the strips, so routing was only read') + '. Saved as probes/' + t.file);
              else if (Date.now() - t0 > 90000) end('No answer. Is Cubase open, with the scripts reloaded?');
              else look();
            }).catch(function () { end('The bridge isn\u2019t running.'); });
          }, 1000);
        }).catch(function () { end('The bridge isn\u2019t running.'); });
      };
      tr.appendChild(tb); tr.appendChild(ts); body.appendChild(tr);
      body.appendChild(el('p', 'adisc', 'SSL Cubase Bridge is an independent community project. It is not affiliated with, endorsed by or supported by Solid State Logic or Steinberg. SSL, UF8, UF1, UC1 and SSL 360\u00b0 are trademarks of Solid State Logic; Cubase is a trademark of Steinberg Media Technologies GmbH. MIT licence; see LICENSE and LICENSE-THIRD-PARTY.'));
    }).catch(function () { body.appendChild(el('p', 'anote', 'About is shown in the SSL Bridge app.')); });
  }

  // About, at the end of the page's Options
  function addButton() {
    var bar = document.getElementById('bar');
    if (!bar || document.getElementById('aboutBtn')) return;
    var menu = document.querySelector('#optPanel .verline');           // beside the version
    if (!menu) return;
    var b = el('button', '', 'About'); b.id = 'aboutBtn'; b.type = 'button'; b.title = 'About SSL Bridge: updates and diagnostics';
    b.onclick = openAbout;
    menu.appendChild(b);
  }

  function start() {
    get('/api/about').then(function (a) { if (window.SSLBar) SSLBar.version(a.version); addButton(); poll(); setInterval(poll, POLL); }).catch(function () { });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.SSLNotices = { about: openAbout };
})();
