// Community_UF1_Bridge.js  v0.10.24
// Cubase MIDI Remote script for the SSL UF1, through ssl_bridge.py.
// Not affiliated with Solid State Logic or Steinberg.
//
// Channel strip = the selected track (fader, pan pot above it, Solo/Cut,
// name, colour, dB). The four large-display V-Pots = Cutoff, Reso, Env Amt,
// Drive on an instrument track, otherwise Focus Quick Controls.
// Transport keys, the clock and the jog drive Cubase's transport.
// Hold MODE: the mode menu on the soft keys above the screen (1 = EQ; 2-4 =
// USER 1-3, eight V-Pots (two pages of four) and four keys each, for the Mapping Assistant). EQ mode: a key for each EQ insert, named under it, lit while active;
// press = its window, SHIFT + press = bypass.
// The strip's soft key works as the selected track's top soft key on the
// UF8: its instrument; SHIFT + key: Channel Settings. Dim in the track's
// colour, lit while a window is open.
// Keys 1 and 2 above the transport show / hide Cubase's Channel left zone and
// Inspector left zone. SHIFT is passed to the UF8 (Shift + slot key = bypass).
// Both pairs of arrow keys: previous / next marker. NAV cross: zoom; press the
// centre key for track up / down and timeline scroll left / right. MASTER: the fader, name and CUT switch to the main output.
// 360: the fader on the control under the mouse, or last touched; SEL holds it.
// SCRUB: jog-wheel mode (Cursor, Markers, Events, Zoom, Tracks), shown on the
// screen's colour bar; lit when not Cursor.
// Keys that do something here are lit dim white (Play green, Record red,
// Cycle purple); on/off ones light up; keys without a job stay dark.
//
// Install: ~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/Community/UF1_Bridge/
// Built from cubase/src/UF1/ by tools/build_scripts.py: edit the parts there, not this file.
// Wire protocol: bridge/protocol/commands.py (SysEx), bridge/surfaces/uf1.py (plain MIDI)

