// Community_UC1_Bridge.js  v0.10.24
// Cubase MIDI Remote script for the SSL UC1, through ssl_bridge.py.
// Not affiliated with Solid State Logic or Steinberg.
//
// The UC1 follows the selected track's inserts:
//   - Channel strip section: the first EQ or channel strip (SSL, bx_console,
//     API Vision, Pultecs, Slate, Pulsar, X-DynEQ, ...).
//   - Bus compressor section: the first compressor (1176s, LA-2As, Distressor,
//     API 2500, Bus Compressor 2, Slate, ...).
// Opening a plug-in from the UF8 slot keys points its section at that plug-in.
// SSL plug-ins use exact knob maps; others are mapped by what their controls
// are called (see PluginRoles). Reverbs, delays and other effects stay on the
// UF8. With no EQ or compressor on the track, the knobs drive Cubase's own
// channel strip (Pre filters + gain, EQ, volume, phase).
//
// Learn mode (UF8 QUICK 1): touch a control in the plug-in window, then turn
// the UC1 knob it should go on. SHIFT (UF1) + turn: that knob back to
// automatic. Learned maps are kept by the bridge (maps.json) for every project.
//
// Install: ~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/Community/UC1_Bridge/
// Built from cubase/src/UC1/ by tools/build_scripts.py: edit the parts there, not this file.
// Wire protocol: bridge/protocol/commands.py (SysEx), bridge/surfaces/uc1.py (plain MIDI)
//
// SSL knob-to-parameter tables are generated from Rea-Sixty's UC1PluginMap.cpp
// and its plug-in parameter dumps (MIT, (c) 2026 Frank Acklin).

