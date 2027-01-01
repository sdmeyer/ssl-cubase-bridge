// The key the app's and the bridge's servers want (core/key.py). The app opens its window with it after the #; it is taken out of
// the address, kept for this tab, and sent with everything the pages ask of the two servers. Loaded before every other script.
(function () {
  'use strict';
  var m = /[#&]key=([0-9a-f]{64})/.exec(location.hash), key = m ? m[1] : '';
  try {
    if (m) {
      sessionStorage.setItem('ssl.key', key);
      history.replaceState(null, '', location.pathname + location.search + location.hash.replace(/[#&]key=[0-9a-f]{64}/, '').replace(/^&/, '#'));
    } else key = sessionStorage.getItem('ssl.key') || '';
  } catch (e) { }
  function ours(url) {                   // one of the two servers: 'here' the page's own, 'there' the other
    var u = new URL(url, location.href);
    if (u.origin === location.origin) return 'here';
    return /^http:\/\/(127\.0\.0\.1|localhost):(8759|8760)$/.test(u.origin) ? 'there' : '';
  }
  function keyed(url) {
    var u = new URL(url, location.href);
    u.searchParams.set('key', key);
    return u.href;
  }
  var plain = window.fetch.bind(window);
  window.fetch = function (url, o) {
    var which = key && ours(String(url));
    if (!which) return plain(url, o);
    // to the other port in the address, so the browser doesn't ask first whether a header may be sent
    if (which === 'there') return plain(keyed(String(url)), o);
    var h = new Headers((o || {}).headers || {});
    h.set('X-Key', key);
    return plain(url, Object.assign({}, o, { headers: h }));
  };
  var ES = window.EventSource;
  if (ES) {
    window.EventSource = function (url, o) { return new ES(key && ours(String(url)) ? keyed(String(url)) : url, o); };
    window.EventSource.prototype = ES.prototype;
  }
})();
