// Community_UF8_Bridge.js  v0.10.24
// Cubase MIDI Remote script for the SSL UF8, through ssl_bridge.py.
// Not affiliated with Solid State Logic or Steinberg.
//
// PLUG-IN key: the eight SEND keys become the selected track's insert slots
// 1-8 (lit = active, dim = bypassed, off = empty). A press opens that slot's
// plug-in window and closes the one opened before; pressing it again closes
// it. Hold SHIFT (on the UF1) and press to bypass. Channel strips go on the
// UC1 only; EQs and compressors on the UC1 and the V-Pots; reverbs, delays and
// other effects on the V-Pots, with names and values on the scribble strips.
// PAN or PLUG-IN returns the V-Pots to the mixer. While a plug-in is open (and
// on LAYER 2 / 3) every screen takes the selected track's colour; the mixer
// view shows each track's own.
// CHANNEL (lit): the eight SEND keys are 9-16, inserts or sends. Clicking a plug-in's
// window puts that plug-in on the UC1 and the V-Pots; a V-Pot's push is its default.
// TOUCH opens / closes the MixConsole. OFF turns the selected track's
// automation Read and Write off.
//
// LAYER 1 mixer. LAYER 2 synth: the V-Pots drive the selected track's
// instrument on five fixed pages (soft keys 1-5: filter, osc, env, mod,
// voice), or its Quick Controls 1-8 when no instrument plug-in is found.
// Zoom pad: centre key lit = zoom; unlit = up / down select tracks, left /
// right scroll the timeline under the mouse. LAYER 3 orchestral: the bridge itself turns the faders into
// MIDI CC faders (settings.json); this script just waits for LAYER 1 or 2.
// NORM / REC: the SEL keys select tracks, or record-enable them.
// CHANNEL encoder: track select; NAV moves the cursor; NUDGE moves the
// selected events; FOCUS scrolls whatever is under the mouse. Press the
// encoder to go back to track select.
// FS1 / FS2 footswitches: Play / Record.
// FLIP: the faders take what the V-Pots had (pan or send level), the V-Pots
// take the volume.
// Top soft keys 1-8 (above the strips): open / close that track's instrument
// (nothing on tracks without one). SHIFT (UF1) + key: Channel Settings, any
// track. Dim in the track's colour, lit while a window is open.
// QUICK 2: Undo (SHIFT: Redo). QUICK 3: Save (SHIFT: Save New Version).
// QUICK 1: learn mode (lit red). Touch a control in the plug-in window, then
// turn the V-Pot (or UC1 knob) it should go on. SHIFT (UF1) + turn: that
// control back to automatic. SHIFT + QUICK 1: the whole plug-in back to
// automatic. Learned maps are kept by the bridge (maps.json).
//
// Install: ~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/Community/UF8_Bridge/
// Built from cubase/src/UF8/ by tools/build_scripts.py: edit the parts there, not this file.
// Wire protocol: bridge/protocol/commands.py (SysEx), bridge/surfaces/uf8.py (plain MIDI)

