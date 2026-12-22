// Starting maps for scans made since the build. The bridge lists plug-ins with none yet
// (/api/auto/pending); this page runs the Cubase scripts' own engine on them
// (/auto_engine.js: plugin_roles.js and the UC1's SSL maps) and hands the results back
// (/api/auto/save), which keeps them in plugin_auto.json and tells the UF8. So a new scan gets
// the same automatic map in the app as on the controllers, within seconds, while the app is open.
window.Autofill = (function () {
  'use strict';
  var engine = null, busy = null;
  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); });
  }
  function load() {
    if (engine) return Promise.resolve(engine);
    return fetch('/auto_engine.js').then(function (r) { return r.text(); })
      .then(function (src) { engine = new Function(src)(); return engine; });
  }
  // works out what's missing; resolves to how many plug-ins it did
  function run() {
    if (busy) return busy;
    busy = fetch('/api/auto/pending').then(function (r) { return r.json(); }).then(function (d) {
      var todo = (d && d.pending) || [];
      if (!todo.length) return 0;
      return load().then(function (E) {
        var results = {};
        todo.forEach(function (p) {
          // a plug-in the engine can't make sense of still gets an answer, so it isn't retried
          if (p.kind === 'instrument') {
            var s; try { s = E.synth(p); } catch (e) { s = { qc: true, profile: null, pages: [] }; }
            results[p.cid] = { kind: 'instrument', synth: s };
          } else {
            var i; try { i = E.insert(p); } catch (e) { i = { uc1: null, eq: null }; }
            results[p.cid] = { kind: 'insert', insert: i };
          }
        });
        return post('/api/auto/save', { results: results }).then(function () { return todo.length; });
      });
    }).catch(function () { return 0; }).then(function (n) { busy = null; return n; });
    return busy;
  }
  run();
  setInterval(run, 15000);
  return { run: run };
})();
