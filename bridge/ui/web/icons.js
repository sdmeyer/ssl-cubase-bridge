// Key icons that no character draws well, shared by the Controllers page (mirror.js) and the
// mapping pages' drawings (faces.js): 24 x 24 paths, stroked in the key's text colour.
(function () {
  var PATHS = {
    cycle: 'M17 3.5l3.5 3.5-3.5 3.5M20.5 7H8a4 4 0 0 0-4 4v1M7 20.5L3.5 17 7 13.5M3.5 17H16a4 4 0 0 0 4-4v-1',
    click: 'M8.5 3.5h7L19 20.5H5zM6.2 15h11.6M12 15L16.5 5.5'
  };
  var HTML = {};
  Object.keys(PATHS).forEach(function (k) {
    HTML[k] = '<svg viewBox="0 0 24 24" style="width:72%;height:72%" fill="none" stroke="currentColor" stroke-width="2" ' +
              'stroke-linecap="round" stroke-linejoin="round"><path d="' + PATHS[k] + '"/></svg>';
  });
  window.SSLIcons = { PATHS: PATHS, HTML: HTML };
})();
