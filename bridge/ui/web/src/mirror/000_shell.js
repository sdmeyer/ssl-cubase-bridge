// On-screen mirror of the UF8, UF1 and UC1, drawn from the bridge's live state
// (http://127.0.0.1:8760/events). Display only: nothing here sends to the controllers.
//
// Layouts follow the panel drawings in SSL's user guides (UF8 Rev11 p14, UF1 Rev4 p16,
// UC1 Rev12 p15; LCD layouts UF8 p174, UF1 p159-160), measured off the page and scaled so
// every unit is 266 mm deep: UF8 431 mm, UF1 205 mm, UC1 300 mm wide, as the real ones.
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var BRIDGE = location.port === '8760' ? '' : 'http://127.0.0.1:8760';
  var IN_APP = location.port !== '8760' && location.protocol === 'http:';
  // session playback (?session=<name>) and frame-by-frame video export (?render=1, tools/session_video.py)
  var QS = new URLSearchParams(location.search);
  var PLAY_NAME = QS.get('session'), RENDER = QS.get('render') === '1';
  if (RENDER) IN_APP = false;
  var SBASE = (location.port === '8760' || RENDER || IN_APP) ? '' : BRIDGE;   // where session files are served
  var PLAY = null;                               // the session being played back
  function nowSec() { return PLAY ? PLAY.clock : Date.now() / 1000; }
  var H = 720;                                   // every panel is drawn 720 units tall (266 mm)
  var MIN_FONT = 6;                              // no text smaller than this (panel units)
  var LABEL_FONT = 8.5;                          // every printed panel label (UF8's 7.5 + 1)
  var LCD_GREEN = '#c8f03c';                     // the UF1's timecode and EQ graph colour

  // UF8 / UF1 colour-bar palette (index -> colour as the panel shows it)
  var PALETTE = { 1: '#b8bcff', 2: '#ff2020', 3: '#20e040', 4: '#2040ff', 5: '#10e0f0', 6: '#c020ff',
                  7: '#ffe000', 8: '#ff8a00', 9: '#5020ff', 10: '#a0ffa0', 11: '#c080ff', 12: '#9c9eff' };

  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function setText(node, s) { if (node.textContent !== s) node.textContent = s; }
  function rgb(c) { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }
  function lit(c) { return c && (c[0] + c[1] + c[2]) > 24; }
  function bright(c) { return c && (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) > 140; }
  function darkBar(hex) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return 0.3 * r + 0.59 * g + 0.11 * b < 110;
  }

