"""
The private SysEx between the bridge and the three Cubase scripts, in one place.

Every message is  F0 7D 55 <unit> <cmd> <data...> F7  (7D = non-commercial manufacturer id,
55 = this project). The unit byte says which script: UF8 0x38, UF1 0x46, UC1 0x43.
UF8 messages carry a strip byte (0-7, or 0) right after <cmd>.

Direction:
  to_bridge   the Cubase script sends it, the bridge acts on it
  to_script   the bridge sends it (the bridge also relays some between units)

Plain MIDI (pitch bend for faders, notes for keys and lamps, CCs for encoders) is described in
each surface module's docstring; this table is only the SysEx.

tests/py/test_commands.py checks both sides' code against this table: a new command must be
added here, and docs/cubase-protocol.md is written from it (tools/gen_protocol_doc.py).
"""

UNITS = {"UF8": 0x38, "UF1": 0x46, "UC1": 0x43}

TO_BRIDGE, TO_SCRIPT = "to_bridge", "to_script"

# (unit, direction, cmd, name, data, what it does)
COMMANDS = [
    # ------------------------------------------------------------------ UF8
    ("UF8", TO_BRIDGE, 0x01, "name", "<text>", "strip name (top line)"),
    ("UF8", TO_BRIDGE, 0x02, "colour", "r g b active", "strip colour"),
    ("UF8", TO_BRIDGE, 0x03, "lower", "<text>", "lower line or the parameter value line"),
    ("UF8", TO_BRIDGE, 0x04, "fader_text", "<text>", "fader readout (dB as Cubase prints it)"),
    ("UF8", TO_BRIDGE, 0x05, "meter", "level", "meter, 0-127 = -60..0 dB"),
    ("UF8", TO_BRIDGE, 0x06, "ring", "pos mode", "V-Pot ring / readout bar, 0-127"),
    ("UF8", TO_BRIDGE, 0x07, "key_lamp", "key state [r g b]",
     "a global key's lamp: 0 off, 1 dim, 2 on, 3 dim and lit by Cubase's note; keys 18-1F are the "
     "soft keys above strips 1-8"),
    ("UF8", TO_BRIDGE, 0x20, "scan_begin", "<track>", "plug-in parameter scan: begin"),
    ("UF8", TO_BRIDGE, 0x21, "scan_line", "<text>", "plug-in parameter scan: a line"),
    ("UF8", TO_BRIDGE, 0x22, "scan_end", "", "plug-in parameter scan: end (written to scans/)"),
    ("UF8", TO_BRIDGE, 0x23, "scan_more", "<text>", "plug-in parameter scan: continues the last line"),
    ("UF8", TO_BRIDGE, 0x24, "top_zone", "<text>", "the label over the strip's soft key (LAYER 2: its switch)"),
    ("UF8", TO_BRIDGE, 0x28, "imap_please", "<cid>", "LAYER 2: the instrument map for this plug-in"),
    ("UF8", TO_BRIDGE, 0x1A, "script_log", "<text>", "a line for the bridge's log (push CHANNEL: select in project)"),
    ("UF8", TO_BRIDGE, 0x2E, "instrument_shown", "<cid>|<name>",
     "LAYER 2 shows this instrument (empty: none); a MIDI-CC-only one switches the UF8 to LAYER 3"),
    ("UF8", TO_BRIDGE, 0x30, "fx_view", "0|1 [pages]",
     "effects on the V-Pots: turns go as SysEx 10; pages: a plug-in's pages on the top soft keys (they win over a bank)"),
    ("UF8", TO_BRIDGE, 0x31, "plugin_opened", "slot", "an insert's window opened: the UC1 follows it (relayed as UC1 12)"),
    ("UF8", TO_BRIDGE, 0x32, "encoder_mode", "mode", "CHANNEL encoder: 0 track, 1 nav, 2 nudge, 3 focus"),
    ("UF8", TO_BRIDGE, 0x33, "scroll", "0|1", "scroll the timeline under the mouse left / right"),
    ("UF8", TO_BRIDGE, 0x34, "sel_rec", "0|1", "SEL keys arm recording (fader-touch select off)"),
    ("UF8", TO_BRIDGE, 0x35, "screens_one_colour", "0|1", "all screens in the selected track's colour"),
    ("UF8", TO_BRIDGE, 0x36, "selected_colour", "r g b", "the selected track's colour"),
    ("UF8", TO_BRIDGE, 0x37, "call_back", "token", "call the script back in ~150 ms (it has no timer)"),
    ("UF8", TO_BRIDGE, 0x38, "flip", "on send", "FLIP state: the UF1's fader flips too (relayed as UF1 14)"),
    ("UF8", TO_BRIDGE, 0x39, "track_name", "<text>", "the strip's track name, whatever the screen shows"),
    ("UF8", TO_BRIDGE, 0x3A, "synth_fader", "lo hi <text>", "LAYER 2: the fader's parameter value (motor + readout)"),
    ("UF8", TO_BRIDGE, 0x3B, "script_pans", "mask", "strips whose PAN V-Pot the script drives (combined panner)"),
    ("UF8", TO_BRIDGE, 0x3C, "layer2", "on live sx", "LAYER 2 state: the mixer stays off the strips; live = faders "
     "hold instrument controls, sx = by Direct Access (SysEx 18 / 3A), else Quick Controls (pitch bend)"),
    ("UF8", TO_BRIDGE, 0x3D, "width_mode", "0|1", "selected strip's pan width mode (relayed as UF1 19)"),
    ("UF8", TO_BRIDGE, 0x3E, "track_number", "<text>", "the strip's track number"),
    ("UF8", TO_BRIDGE, 0x3F, "track_type", "<text>", "AUDIO, INST, BUS, FX ... on the colour bar"),
    ("UF8", TO_BRIDGE, 0x40, "map_learn", "cid name surface control tag title", "learned map: learn (tag -1 forgets)"),
    ("UF8", TO_BRIDGE, 0x42, "map_forget", "cid", "learned map: forget the plug-in"),
    ("UF8", TO_BRIDGE, 0x45, "learn_mode", "0|1", "learn mode on / off (relayed to the UC1)"),
    ("UF8", TO_BRIDGE, 0x46, "maps_please", "", "send me the learned maps"),
    ("UF8", TO_BRIDGE, 0x50, "mixer_value", "field hi lo <text>",
     "the app's Mixer: volume (0), pan (1), send 1-8 (2-9), send 1-8 on (13-20) or pre-fader (21-28), automation read (29) and write (30), cue send 1-4 (31-34), on (35-38), pre-fader (39-42) of the strip, value and text"),
    ("UF8", TO_BRIDGE, 0x57, "mixer_route", "what <text>", "the app's Mixer: the strip's input (0), output (1) and where cue send 1-4 goes (2-5)"),
    ("UF8", TO_BRIDGE, 0x59, "routing_test", "0|1|2|3 <text>", "the routing test: begins (0), a line (1), that line goes on (2), ends (3)"),
    ("UF8", TO_BRIDGE, 0x51, "mixer_inserts", "<slot~kind~on~mapped~name|...>", "the app's Mixer: the strip's inserts (slot~kind~on~mapped~name~class ID; slot 0: Cubase Channel, mapped 2 when it comes before the inserts)"),
    ("UF8", TO_BRIDGE, 0x56, "mixer_more", "slot <p~slot|o~FDE~sc|knob~value~text~name|bK~on|...>", "the app's Mixer: the insert behind Cubase Channel, the order of the strip's filters, EQ and dynamics (then those in the side-chain), its input and output stages (knobs 48-51, switches 48-54)"),
    ("UF8", TO_BRIDGE, 0x52, "mixer_controls", "slot <knob~value~text~name|bK~on|...>",
     "the app's Mixer: the shown insert's controls on the UC1's knob numbers (value 0-1000), its switches"),
    ("UF8", TO_BRIDGE, 0x53, "mixer_send_dest", "n <text>", "the app's Mixer: where send n goes"),
    ("UF8", TO_BRIDGE, 0x55, "mixer_mode", "plugin", "the app's Mixer: PLUGIN mode on (1, plug-in controls) or off (0, the UF8's send mode)"),
    ("UF8", TO_BRIDGE, 0x58, "pm_more", "<text>", "the last plug-in-list line goes on"),
    ("UF8", TO_BRIDGE, 0x5A, "pm_loaded", "slot ok <text>", "a plug-in load into the strip's slot: done (1) or not (0), and what Cubase said"),
    ("UF8", TO_BRIDGE, 0x5B, "pm_list_begin", "", "Cubase's plug-in list (its Plugin Manager collections) begins"),
    ("UF8", TO_BRIDGE, 0x5C, "pm_list_entry", "<uid TAB name TAB vendor TAB category TAB collection>", "a plug-in in Cubase's list"),
    ("UF8", TO_BRIDGE, 0x5D, "pm_list_end", "<count TAB note>", "Cubase's plug-in list ends"),
    ("UF8", TO_BRIDGE, 0x54, "mixer_eq", "<EQ bytes>", "the app's Mixer: the shown insert's EQ, as SysEx 11 to the UF1"),
    ("UF8", TO_BRIDGE, 0x7F, "hello", "", "repaint request"),
    ("UF8", TO_BRIDGE, 0x7D, "caught_errors", "<where~type~times>", "an error the script caught and carried on from, one message each (diagnostics)"),
    ("UF8", TO_BRIDGE, 0x7E, "script_id", "<text>", "the build of the script Cubase runs (on load and on hello): the app asks for Reload Scripts when it is not the installed one"),
    ("UF8", TO_SCRIPT, 0x10, "vpot_turn", "pot d+64", "a V-Pot turn while the effects view is on"),
    ("UF8", TO_SCRIPT, 0x13, "uf1_shift", "0|1", "SHIFT on the UF1"),
    ("UF8", TO_SCRIPT, 0x14, "slot_poll", "", "poll (~3 a second): re-read the slot keys' bypass"),
    ("UF8", TO_SCRIPT, 0x15, "channel_step", "d+64", "CHANNEL encoder in track mode: step the strips"),
    ("UF8", TO_SCRIPT, 0x17, "uf1_width", "0|1", "the UF1 pot's push: width mode of the selected track"),
    ("UF8", TO_SCRIPT, 0x19, "soft_bank", "bank kind",
     "DAW Control: the top soft keys' bank (0 = their own job, 1-5) and its kind (0 keys, 1 channel strip)"),
    ("UF8", TO_SCRIPT, 0x1C, "mixer_on", "on fresh",
     "the app's Mixer page is open (1) or closed (0), told again every 3 s while open; fresh 1: send everything again"),
    ("UF8", TO_SCRIPT, 0x1D, "mixer_slot", "slot action", "the app's Mixer: show that insert (0), bypass it on / off (1); slot 0: Cubase Channel, 127: back to the insert before it; action 2 / 3: Cubase Channel on every track / on none"),
    ("UF8", TO_SCRIPT, 0x1E, "mixer_turn", "knob d+64",
     "the app's Mixer: turn a control of the shown insert (knob 64 + N: press switch N)"),
    ("UF8", TO_SCRIPT, 0x1F, "mixer_set", "field hi lo", "the app's Mixer: set volume, pan, a send (field 0-9), mute, solo or select (10-12), a send on (13-20) or pre-fader (21-28), automation read (29) or write (30), a cue send (31-34), on (35-38) or pre-fader (39-42)"),
    ("UF8", TO_SCRIPT, 0x2F, "routing_test_run", "", "About: test whether routing can be changed (writes only to a track called TEST) and read the Control Room"),
    ("UF8", TO_SCRIPT, 0x25, "pm_load", "slot <uid>", "put that plug-in into the strip's insert slot (Cubase's Plugin Manager)"),
    ("UF8", TO_SCRIPT, 0x26, "pm_list", "", "send Cubase's plug-in list, asked on the strip's first slot"),
    ("UF8", TO_SCRIPT, 0x27, "pm_remove", "slot", "take the plug-in out of the strip's insert slot (answer: 5A)"),
    ("UF8", TO_SCRIPT, 0x2E, "scan_slot", "slot", "scan the plug-in in the strip's slot (scan lines 20-23), for one the library lacks"),
    ("UF8", TO_SCRIPT, 0x1B, "strip_page", "d+64",
     "PAGE ◀ ▶ while the channel-strip bank is on: the page of controls"),
    ("UF8", TO_SCRIPT, 0x18, "synth_fader_move", "strip lo hi", "LAYER 2: a fader moved"),
    ("UF8", TO_SCRIPT, 0x28, "imap_begin", "qc <cid>", "an instrument map follows (strip byte 1: faders on Quick Controls)"),
    ("UF8", TO_SCRIPT, 0x29, "imap_control", "page kind idx tag TAB label TAB title",
     "one control: kind 0 fader, 1 V-Pot, 2 soft key"),
    ("UF8", TO_SCRIPT, 0x2A, "imap_end", "<cid>", "the map is complete"),
    ("UF8", TO_SCRIPT, 0x2B, "imap_none", "<cid>", "no map: the script works the pages out itself"),
    ("UF8", TO_SCRIPT, 0x2C, "imap_changed", "<cid>", "the map was changed in the app: ask again"),
    ("UF8", TO_SCRIPT, 0x2D, "imap_page", "page <name>", "a page's name"),
    ("UF8", TO_SCRIPT, 0x37, "call_back", "token", "the call back asked for with 37"),
    ("UF8", TO_SCRIPT, 0x41, "map", "cid surface control tag title", "a learned map entry"),
    ("UF8", TO_SCRIPT, 0x43, "maps_begin", "", "learned maps follow"),
    ("UF8", TO_SCRIPT, 0x44, "maps_end", "", "learned maps done"),
    ("UF8", TO_SCRIPT, 0x7F, "hello", "", "the bridge is here: send everything again"),
    ("UF8", TO_SCRIPT, 0x7D, "errors_please", "", "diagnostics: send the errors caught so far"),
    # ------------------------------------------------------------------ UF1
    ("UF1", TO_BRIDGE, 0x01, "name", "<text>", "track name"),
    ("UF1", TO_BRIDGE, 0x02, "colour", "r g b active", "track colour"),
    ("UF1", TO_BRIDGE, 0x03, "value_line", "<text>", "value line"),
    ("UF1", TO_BRIDGE, 0x04, "fader_text", "<text>", "dB text"),
    ("UF1", TO_BRIDGE, 0x05, "bar", "pos", "readout bar, bipolar"),
    ("UF1", TO_BRIDGE, 0x06, "number", "<text>", "channel number"),
    ("UF1", TO_BRIDGE, 0x07, "type", "<text>", "colour-bar text (track type)"),
    ("UF1", TO_BRIDGE, 0x08, "time", "<text>", "time display"),
    ("UF1", TO_BRIDGE, 0x09, "vpot_text", "i <label> 09 <value>", "large display V-Pot i"),
    ("UF1", TO_BRIDGE, 0x0A, "vpot_bar", "i pos bipolar empty", "large display V-Pot i's bar"),
    ("UF1", TO_BRIDGE, 0x0B, "header", "<text>", "large display header"),
    ("UF1", TO_BRIDGE, 0x0C, "key_lamp", "key state [r g b [r g b]]", "a key's lamp: 0 dark, 1 dim, 2 lit, 3 dim and lit by Cubase's note"),
    ("UF1", TO_BRIDGE, 0x0D, "scroll", "0|1", "scroll the timeline under the mouse left / right"),
    ("UF1", TO_BRIDGE, 0x0E, "vpots_sysex", "0|1", "V-Pots 1-4 as SysEx 10 (synth) or as CCs (Quick Controls)"),
    ("UF1", TO_BRIDGE, 0x0F, "soft_label", "i <text>", "label under display soft key i"),
    ("UF1", TO_BRIDGE, 0x11, "eq", "on <8 bytes a band>", "EQ graph of the selected track (eq_curve.py)"),
    ("UF1", TO_BRIDGE, 0x16, "eq_key", "slot", "an EQ key was pressed: the UC1 follows insert <slot>"),
    ("UF1", TO_BRIDGE, 0x17, "level", "level", "the shown strip's meter, 0-127 = -60..0 dB"),
    ("UF1", TO_BRIDGE, 0x18, "pot_sysex", "0|1", "the pot's turns as SysEx 18 (combined panner)"),
    ("UF1", TO_BRIDGE, 0x1A, "pot_push", "0|1", "pot push: width mode (relayed as UF8 17)"),
    ("UF1", TO_BRIDGE, 0x1B, "ch_soft", "<text>", "label of the SOFT key above the channel display"),
    ("UF1", TO_BRIDGE, 0x1C, "user_vpot_text", "slot <label> 09 <value>", "what USER V-Pot slot (set * 8 + n) is mapped to in Cubase; no label = nothing"),
    ("UF1", TO_BRIDGE, 0x1D, "user_vpot_bar", "slot pos empty", "a USER V-Pot slot's value"),
    ("UF1", TO_BRIDGE, 0x7F, "hello", "", "repaint request"),
    ("UF1", TO_BRIDGE, 0x7D, "caught_errors", "<where~type~times>", "an error the script caught and carried on from, one message each (diagnostics)"),
    ("UF1", TO_BRIDGE, 0x7E, "script_id", "<text>", "the build of the script Cubase runs (on load and on hello): the app asks for Reload Scripts when it is not the installed one"),
    ("UF1", TO_SCRIPT, 0x10, "vpot_turn", "i d+64", "V-Pot i turned, while 0E is on"),
    ("UF1", TO_SCRIPT, 0x12, "poll", "", "poll (~7 a second): re-read the EQ, panner, master"),
    ("UF1", TO_SCRIPT, 0x14, "flip", "on send", "the UF8's FLIP, relayed"),
    ("UF1", TO_SCRIPT, 0x15, "mode", "mode", "MODE chosen: 0 none, 1 EQ, 2-4 USER 1-3"),
    ("UF1", TO_SCRIPT, 0x18, "pot_turn", "d+64", "the pot turned, while it sets the width"),
    ("UF1", TO_SCRIPT, 0x19, "width_mode", "0|1", "the selected UF8 strip's width mode, relayed"),
    ("UF1", TO_SCRIPT, 0x41, "map", "cid surface control tag title", "a learned map entry"),
    ("UF1", TO_SCRIPT, 0x43, "maps_begin", "", "learned maps follow"),
    ("UF1", TO_SCRIPT, 0x44, "maps_end", "", "learned maps done"),
    ("UF1", TO_SCRIPT, 0x41, "map", "cid surface control tag title", "a plug-in map entry (the EQ graph uses \"eq\")"),
    ("UF1", TO_SCRIPT, 0x43, "maps_begin", "", "plug-in maps follow"),
    ("UF1", TO_SCRIPT, 0x44, "maps_end", "", "plug-in maps done"),
    ("UF1", TO_SCRIPT, 0x7F, "hello", "", "the bridge is here: send everything again"),
    ("UF1", TO_SCRIPT, 0x7D, "errors_please", "", "diagnostics: send the errors caught so far"),
    # ------------------------------------------------------------------ UC1
    ("UC1", TO_BRIDGE, 0x01, "cs_track", "<text>", "channel-strip track name (small carousel)"),
    ("UC1", TO_BRIDGE, 0x02, "colour", "r g b active", "track colour"),
    ("UC1", TO_BRIDGE, 0x03, "ring", "knob hi lo dim", "a knob's ring, 14-bit"),
    ("UC1", TO_BRIDGE, 0x04, "readout", "sec <label> 09 <value>", "readout: sec 0 channel strip, 1 bus comp"),
    ("UC1", TO_BRIDGE, 0x05, "label", "<text>", "central label (plug-in name)"),
    ("UC1", TO_BRIDGE, 0x06, "io_meters", "in out", "I/O meters, 0-127 = -60..0 dB"),
    ("UC1", TO_BRIDGE, 0x07, "bc_gr", "hi lo", "bus-comp GR needle, tenths of a dB"),
    ("UC1", TO_BRIDGE, 0x08, "key_led", "key state", "a key's LED: 0 off, 1 on, 2 dim"),
    ("UC1", TO_BRIDGE, 0x09, "number", "hi lo", "seven-segment number (0 = blank)"),
    ("UC1", TO_BRIDGE, 0x0A, "bc_track", "<text>", "bus-comp track name (large carousel), empty = none"),
    ("UC1", TO_BRIDGE, 0x0B, "ring_off", "knob", "a knob's ring off"),
    ("UC1", TO_BRIDGE, 0x0C, "cs_plugin", "<name>", "channel-strip plug-in name (presets)"),
    ("UC1", TO_BRIDGE, 0x0D, "bc_plugin", "<name>", "bus-comp plug-in name (presets)"),
    ("UC1", TO_BRIDGE, 0x30, "ext_list", "n {kind slen short llen long}", "EXT FUNCS list"),
    ("UC1", TO_BRIDGE, 0x31, "ext_value", "idx hi lo <text>", "EXT FUNCS value of item idx"),
    ("UC1", TO_BRIDGE, 0x32, "routing", "kind hi lo <text>", "ROUTING order"),
    ("UC1", TO_BRIDGE, 0x40, "map_learn", "cid name surface control tag title", "learned map: learn"),
    ("UC1", TO_BRIDGE, 0x46, "maps_please", "", "send me the learned maps"),
    ("UC1", TO_BRIDGE, 0x7F, "hello", "", "repaint request"),
    ("UC1", TO_BRIDGE, 0x7D, "caught_errors", "<where~type~times>", "an error the script caught and carried on from, one message each (diagnostics)"),
    ("UC1", TO_BRIDGE, 0x7E, "script_id", "<text>", "the build of the script Cubase runs (on load and on hello): the app asks for Reload Scripts when it is not the installed one"),
    ("UC1", TO_SCRIPT, 0x10, "knob_turn", "knob d+64", "a knob turned (raw detents)"),
    ("UC1", TO_SCRIPT, 0x11, "key", "key 0|1", "a key pressed / released"),
    ("UC1", TO_SCRIPT, 0x12, "follow_slot", "slot", "the UF8 or UF1 opened insert <slot>: follow it"),
    ("UC1", TO_SCRIPT, 0x13, "uf1_shift", "0|1", "SHIFT on the UF1"),
    ("UC1", TO_SCRIPT, 0x21, "ext_please", "", "EXT FUNCS: send the list (-> 30)"),
    ("UC1", TO_SCRIPT, 0x22, "ext_move", "idx d+64 fine", "EXT FUNCS: move item idx (-> 31)"),
    ("UC1", TO_SCRIPT, 0x23, "ext_value_please", "idx", "EXT FUNCS: value of item idx (-> 31)"),
    ("UC1", TO_SCRIPT, 0x24, "routing_step", "d+64", "ROUTING: step d orders, 64 = report (-> 32)"),
    ("UC1", TO_SCRIPT, 0x25, "window", "0 cs|1 bc", "open / close that plug-in's window"),
    ("UC1", TO_SCRIPT, 0x26, "bc_lock", "on hi lo <name>", "BUS COMP encoder: stay on this bus compressor"),
    ("UC1", TO_SCRIPT, 0x27, "bc_poll", "", "poll while a bus compressor is chosen: step toward it"),
    ("UC1", TO_SCRIPT, 0x28, "hold_cubase", "0|1", "the app's Mixer has the selected track's Cubase CS open: knobs on Cubase's own channel, whatever plug-ins it has"),
    ("UC1", TO_SCRIPT, 0x41, "map", "cid surface control tag title", "a learned map entry"),
    ("UC1", TO_SCRIPT, 0x43, "maps_begin", "", "learned maps follow"),
    ("UC1", TO_SCRIPT, 0x44, "maps_end", "", "learned maps done"),
    ("UC1", TO_SCRIPT, 0x45, "learn_mode", "0|1", "learn mode on / off, relayed from the UF8"),
    ("UC1", TO_SCRIPT, 0x7F, "hello", "", "the bridge is here: send everything again"),
    ("UC1", TO_SCRIPT, 0x7D, "errors_please", "", "diagnostics: send the errors caught so far"),
]


def table():
    """{(unit, direction, cmd): (name, data, note)}"""
    return {(u, d, c): (n, a, t) for u, d, c, n, a, t in COMMANDS}


def cmd(unit, direction, name):
    """the number of a command by name: cmd('UF8', TO_SCRIPT, 'call_back') -> 0x37"""
    for u, d, c, n, _, _ in COMMANDS:
        if (u, d, n) == (unit, direction, name):
            return c
    raise KeyError((unit, direction, name))
