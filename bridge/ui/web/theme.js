// Dark, light, or as the Mac is set (Options > Look, for the whole app). In the head of every page, before anything is drawn, so a
// light page never starts dark. light.css has the colors; the 'theme' event says it changed
(function () {
  'use strict';
  var mac = window.matchMedia ? matchMedia('(prefers-color-scheme: light)') : { matches: false };
  function choice() { var t = ''; try { t = localStorage.getItem('theme') || ''; } catch (e) { } return t === 'light' || t === 'auto' ? t : 'dark'; }
  function now() { var c = choice(); return c === 'auto' ? (mac.matches ? 'light' : 'dark') : c; }
  function put() {
    var t = now(), was = document.documentElement.getAttribute('data-theme');
    document.documentElement.setAttribute('data-theme', t);
    if (was && was !== t) window.dispatchEvent(new CustomEvent('theme', { detail: t }));
  }
  put();
  if (mac.addEventListener) mac.addEventListener('change', put); else if (mac.addListener) mac.addListener(put);
  window.addEventListener('storage', function (e) { if (e.key === 'theme') put(); });
  window.SSLTheme = { choice: choice, light: function () { return now() === 'light'; }, set: function (c) { try { localStorage.setItem('theme', c); } catch (e) { } put(); } };
})();
