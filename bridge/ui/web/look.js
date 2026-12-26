// How every page draws the same things: loaded by the Controllers page, the Mixer and the mapping
// pages, so a key, a lamp or a colour can't look one way here and another way there (the colours
// themselves are in mirror.css: --on, --pick, --mine). tests/ui/pages.py compares the pages.
//
//   a key lamp       lit: its colour. At rest: its own colour dimmed (white: a mid grey)
//   on               yellow (--on), the UF1's EQ graph: switches, knob rings, UC1 lamps
//   picked           purple (--pick): the track, insert, key or list row you chose
//   yours            orange (--mine): changed by you; nothing else is orange
(function () {
  'use strict';
  var REST = [74, 74, 74];                        // a dim white lamp, as ui/mirror.py decodes it
  function coloured(c) { return !!c && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) > 8; }
  function any(c) { return !!c && c[0] + c[1] + c[2] > 24; }
  // a colour at rest (the same sum as ui/mirror.py _lamp_shown)
  function rest(c) {
    if (!any(c)) return null;
    return c.map(function (x) { return Math.round(coloured(c) ? x * 0.32 + 28 * 0.68 : x * REST[0] / 255); });
  }
  window.Look = {
    ON: '#c8f03c', DARK: '#1c1d20', REST: REST, SOLO: [255, 224, 0], CUT: [255, 32, 32],
    rgb: function (c) { return 'rgb(' + c[0] + ', ' + c[1] + ', ' + c[2] + ')'; },
    // the icon or number on a lit key
    ink: function (c) { return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2] > 140 ? '#111' : '#f2f2f2'; },
    any: any, coloured: coloured, rest: rest,
    // what to draw for a key: the controller's lamp now, as the Controllers page has it; where the
    // lamp is off or plain dim white, the key's own colour at rest. null: a dark key.
    // awake: the other lamps are in, so a white key with its lamp off is dark on purpose
    lamp: function (live, own, awake) {
      if (any(live) && (coloured(live) || live[0] >= 128)) return live;
      if (awake && !any(live) && !coloured(own)) return null;
      return rest(own) || (any(live) ? live : null);
    }
  };
})();
