# Bridge ↔ Cubase scripts: the SysEx

Written by `tools/gen_protocol_doc.py` from `bridge/protocol/commands.py`; edit that file, not this one. `tests/run.py` checks both sides' code against it.

Every message is `F0 7D 55 <unit> <cmd> <data…> F7`. Units: UF8 `38`, UF1 `46`, UC1 `43`. UF8 messages carry a strip byte (0–7, or 0) after `<cmd>`. Faders, keys, lamps and encoders also use plain MIDI (pitch bend, notes, CCs); each surface module's docstring lists those.

## UF8: Cubase script → bridge

| Cmd | Name | Data | What it does |
| --- | --- | --- | --- |
| `01` | name | `<text>` | strip name (top line) |
| `02` | colour | `r g b active` | strip colour |
| `03` | lower | `<text>` | lower line or the parameter value line |
| `04` | fader_text | `<text>` | fader readout (dB as Cubase prints it) |
| `05` | meter | `level` | meter, 0-127 = -60..0 dB |
| `06` | ring | `pos mode` | V-Pot ring / readout bar, 0-127 |
| `07` | key_lamp | `key state [r g b]` | a global key's lamp: 0 off, 1 dim, 2 on, 3 dim and lit by Cubase's note; keys 18-1F are the soft keys above strips 1-8 |
| `1A` | script_log | `<text>` | a line for the bridge's log (push CHANNEL: select in project) |
| `20` | scan_begin | `<track>` | plug-in parameter scan: begin |
| `21` | scan_line | `<text>` | plug-in parameter scan: a line |
| `22` | scan_end |  | plug-in parameter scan: end (written to scans/) |
| `23` | scan_more | `<text>` | plug-in parameter scan: continues the last line |
| `24` | top_zone | `<text>` | the label over the strip's soft key (LAYER 2: its switch) |
| `28` | imap_please | `<cid>` | LAYER 2: the instrument map for this plug-in |
| `2E` | instrument_shown | `<cid>|<name>` | LAYER 2 shows this instrument (empty: none); a MIDI-CC-only one switches the UF8 to LAYER 3 |
| `30` | fx_view | `0|1 [pages]` | effects on the V-Pots: turns go as SysEx 10; pages: a plug-in's pages on the top soft keys (they win over a bank) |
| `31` | plugin_opened | `slot` | an insert's window opened: the UC1 follows it (relayed as UC1 12) |
| `32` | encoder_mode | `mode` | CHANNEL encoder: 0 track, 1 nav, 2 nudge, 3 focus |
| `33` | scroll | `0|1` | scroll the timeline under the mouse left / right |
| `34` | sel_rec | `0|1` | SEL keys arm recording (fader-touch select off) |
| `35` | screens_one_colour | `0|1` | all screens in the selected track's colour |
| `36` | selected_colour | `r g b` | the selected track's colour |
| `37` | call_back | `token` | call the script back in ~150 ms (it has no timer) |
| `38` | flip | `on send` | FLIP state: the UF1's fader flips too (relayed as UF1 14) |
| `39` | track_name | `<text>` | the strip's track name, whatever the screen shows |
| `3A` | synth_fader | `lo hi <text>` | LAYER 2: the fader's parameter value (motor + readout) |
| `3B` | script_pans | `mask` | strips whose PAN V-Pot the script drives (combined panner) |
| `3C` | layer2 | `on live sx` | LAYER 2 state: the mixer stays off the strips; live = faders hold instrument controls, sx = by Direct Access (SysEx 18 / 3A), else Quick Controls (pitch bend) |
| `3D` | width_mode | `0|1` | selected strip's pan width mode (relayed as UF1 19) |
| `3E` | track_number | `<text>` | the strip's track number |
| `3F` | track_type | `<text>` | AUDIO, INST, BUS, FX ... on the colour bar |
| `40` | map_learn | `cid name surface control tag title` | learned map: learn (tag -1 forgets) |
| `42` | map_forget | `cid` | learned map: forget the plug-in |
| `45` | learn_mode | `0|1` | learn mode on / off (relayed to the UC1) |
| `46` | maps_please |  | send me the learned maps |
| `50` | mixer_value | `field hi lo <text>` | the app's Mixer: volume (0), pan (1), send 1-8 (2-9), send 1-8 on (13-20) or pre-fader (21-28), automation read (29) and write (30), cue send 1-4 (31-34), on (35-38), pre-fader (39-42) of the strip, value and text |
| `51` | mixer_inserts | `<slot~kind~on~mapped~name|...>` | the app's Mixer: the strip's inserts (slot~kind~on~mapped~name~class ID; slot 0: Cubase Channel, mapped 2 when it comes before the inserts) |
| `52` | mixer_controls | `slot <knob~value~text~name|bK~on|...>` | the app's Mixer: the shown insert's controls on the UC1's knob numbers (value 0-1000), its switches |
| `53` | mixer_send_dest | `n <text>` | the app's Mixer: where send n goes |
| `54` | mixer_eq | `<EQ bytes>` | the app's Mixer: the shown insert's EQ, as SysEx 11 to the UF1 |
| `55` | mixer_mode | `plugin` | the app's Mixer: PLUGIN mode on (1, plug-in controls) or off (0, the UF8's send mode) |
| `56` | mixer_more | `slot <p~slot|o~FDE~sc|knob~value~text~name|bK~on|...>` | the app's Mixer: the insert behind Cubase Channel, the order of the strip's filters, EQ and dynamics (then those in the side-chain), its input and output stages (knobs 48-51, switches 48-54) |
| `57` | mixer_route | `what <text>` | the app's Mixer: the strip's input (0), output (1) and where cue send 1-4 goes (2-5) |
| `58` | pm_more | `<text>` | the last plug-in-list line goes on |
| `59` | copy_paste | `0|1|2 ok <text>` | a plug-in's settings copied (0), pasted (1), the paste undone (2): name|track|class ID, or why not |
| `5A` | pm_loaded | `slot ok <text>` | a plug-in load into the strip's slot: done (1) or not (0), and what Cubase said |
| `5B` | pm_list_begin |  | Cubase's plug-in list (its Plugin Manager collections) begins |
| `5C` | pm_list_entry | `<uid TAB name TAB vendor TAB category TAB collection>` | a plug-in in Cubase's list |
| `5D` | pm_list_end | `<count TAB note>` | Cubase's plug-in list ends |
| `5E` | spill | `1|0|2 <track>` | spilled (1), every channel back (0), it didn't work (2) |
| `5F` | mixer_name | `r g b used <text>` | the app's Mixer: a channel's color and name (0x50-0x60: strip 8 is the page's first channel; 0-7 are the UF8's own) |
| `60` | mixer_number | `<number|type>` | the app's Mixer: a channel's track number and type (AUDIO, VCA ...) |
| `61` | mixer_levels | `level ...` | the app's Mixer: every channel's level, 0-127 = -60..0 dB |
| `62` | mixer_bus_comp | `slot <knob~value~text~name|...>` | the app's Mixer: the controls of the compressor in the strip's BUS COMP section (slot 127: none) |
| `7D` | caught_errors | `<where~type~times>` | an error the script caught and carried on from, one message each (diagnostics) |
| `7E` | script_id | `<text>` | the build of the script Cubase runs (on load and on hello): the app asks for Reload Scripts when it is not the installed one |
| `7F` | hello |  | repaint request |

## UF8: bridge → Cubase script

| Cmd | Name | Data | What it does |
| --- | --- | --- | --- |
| `10` | vpot_turn | `pot d+64` | a V-Pot turn while the effects view is on |
| `13` | uf1_shift | `0|1` | SHIFT on the UF1 |
| `14` | slot_poll |  | poll (~3 a second): re-read the slot keys' bypass |
| `15` | channel_step | `d+64` | CHANNEL encoder in track mode: step the strips |
| `16` | solo_mute | `0|1|2` | SHIFT + SOLO / CUT, step by step: every solo off (0), every mute off (1), this channel soloed (2) |
| `17` | uf1_width | `0|1` | the UF1 pot's push: width mode of the selected track |
| `18` | synth_fader_move | `strip lo hi` | LAYER 2: a fader moved |
| `19` | soft_bank | `bank kind` | DAW Control: the top soft keys' bank (0 = their own job, 1-10) and its kind (0 keys, 1 channel strip) |
| `1B` | strip_page | `d+64` | PAGE ◀ ▶ while the channel-strip bank is on: the page of controls |
| `1C` | mixer_on | `on fresh from many` | the app's Mixer page is open (1) or closed (0), told again every 3 s while open; fresh 1: send everything again; the channels in its view: from, how many |
| `1D` | mixer_slot | `slot action` | the app's Mixer: show that insert (0), bypass it on / off (1); slot 0: Cubase Channel, 127: back to the insert before it; action 2 / 3: Cubase Channel on every track / on none |
| `1E` | mixer_turn | `knob d+64` | the app's Mixer: turn a control of the shown insert (knob 64 + N: press switch N) |
| `1F` | mixer_set | `field hi lo` | the app's Mixer: set volume, pan, a send (field 0-9), mute, solo or select (10-12), a send on (13-20) or pre-fader (21-28), automation read (29) or write (30), a cue send (31-34), on (35-38) or pre-fader (39-42) |
| `20` | mixer_default | `knob` | the app's Mixer: a knob of the strip's plug-in to its default |
| `21` | mixer_text | `knob <text>` | the app's Mixer: a knob to the value typed in |
| `25` | pm_load | `slot <uid>` | put that plug-in into the strip's insert slot (Cubase's Plugin Manager) |
| `26` | pm_list |  | send Cubase's plug-in list, asked on the strip's first slot |
| `27` | pm_remove | `slot` | take the plug-in out of the strip's insert slot (answer: 5A) |
| `28` | imap_begin | `qc <cid>` | an instrument map follows (strip byte 1: faders on Quick Controls) |
| `29` | imap_control | `page kind idx tag TAB label TAB title` | one control: kind 0 fader, 1 V-Pot, 2 soft key |
| `2A` | imap_end | `<cid>` | the map is complete |
| `2B` | imap_none | `<cid>` | no map: the script works the pages out itself |
| `2C` | imap_changed | `<cid>` | the map was changed in the app: ask again |
| `2D` | imap_page | `page <name>` | a page's name |
| `2E` | scan_slot | `slot` | scan the plug-in in the strip's slot (scan lines 20-23), for one the library lacks |
| `2F` | spill | `strip` | only this strip's track and what is connected to it, or back; 127 the selected track, 126 back |
| `30` | copy_paste | `strip slot 0|1|2` | the app's Mixer: copy (0) or paste (1) a plug-in's settings, undo the last paste (2) |
| `31` | mixer_bank | `channel` | the app's Mixer: the UF8's eight to that channel (8 on); 126 / 127: the page's own channels from the start / the next 48 |
| `37` | call_back | `token` | the call back asked for with 37 |
| `41` | map | `cid surface control tag title` | a learned map entry |
| `43` | maps_begin |  | learned maps follow |
| `44` | maps_end |  | learned maps done |
| `7D` | errors_please |  | diagnostics: send the errors caught so far |
| `7F` | hello |  | the bridge is here: send everything again |

## UF1: Cubase script → bridge

| Cmd | Name | Data | What it does |
| --- | --- | --- | --- |
| `01` | name | `<text>` | track name |
| `02` | colour | `r g b active` | track colour |
| `03` | value_line | `<text>` | value line |
| `04` | fader_text | `<text>` | dB text |
| `05` | bar | `pos` | readout bar, bipolar |
| `06` | number | `<text>` | channel number |
| `07` | type | `<text>` | colour-bar text (track type) |
| `08` | time | `<text>` | time display |
| `09` | vpot_text | `i <label> 09 <value>` | large display V-Pot i |
| `0A` | vpot_bar | `i pos bipolar empty` | large display V-Pot i's bar |
| `0B` | header | `<text>` | large display header |
| `0C` | key_lamp | `key state [r g b [r g b]]` | a key's lamp: 0 dark, 1 dim, 2 lit, 3 dim and lit by Cubase's note |
| `0D` | scroll | `0|1` | scroll the timeline under the mouse left / right |
| `0E` | vpots_sysex | `0|1` | V-Pots 1-4 as SysEx 10 (synth) or as CCs (Quick Controls) |
| `0F` | soft_label | `i <text>` | label under display soft key i |
| `10` | spill |  | its Spill key: the UF8's script does it (UF8 2F) |
| `11` | eq | `on <8 bytes a band>` | EQ graph of the selected track (eq_curve.py) |
| `16` | eq_key | `slot` | an EQ key was pressed: the UC1 follows insert <slot> |
| `17` | level | `level` | the shown strip's meter, 0-127 = -60..0 dB |
| `18` | pot_sysex | `0|1` | the pot's turns as SysEx 18 (combined panner) |
| `1A` | pot_push | `0|1` | pot push: width mode (relayed as UF8 17) |
| `1B` | ch_soft | `<text>` | label of the SOFT key above the channel display |
| `1C` | user_vpot_text | `slot <label> 09 <value>` | what USER V-Pot slot (set * 8 + n) is mapped to in Cubase; no label = nothing |
| `1D` | user_vpot_bar | `slot pos empty` | a USER V-Pot slot's value |
| `7D` | caught_errors | `<where~type~times>` | an error the script caught and carried on from, one message each (diagnostics) |
| `7E` | script_id | `<text>` | the build of the script Cubase runs (on load and on hello): the app asks for Reload Scripts when it is not the installed one |
| `7F` | hello |  | repaint request |

## UF1: bridge → Cubase script

| Cmd | Name | Data | What it does |
| --- | --- | --- | --- |
| `10` | vpot_turn | `i d+64` | V-Pot i turned, while 0E is on |
| `12` | poll |  | poll (~7 a second): re-read the EQ, panner, master |
| `14` | flip | `on send` | the UF8's FLIP, relayed |
| `15` | mode | `mode` | MODE chosen: 0 none, 1 EQ, 2-4 USER 1-3 |
| `16` | solo_mute | `0|1|2` | SHIFT + SOLO / CUT, step by step: every solo off (0), every mute off (1), this channel soloed (2) |
| `18` | pot_turn | `d+64` | the pot turned, while it sets the width |
| `19` | width_mode | `0|1` | the selected UF8 strip's width mode, relayed |
| `41` | map | `cid surface control tag title` | a learned map entry |
| `41` | map | `cid surface control tag title` | a plug-in map entry (the EQ graph uses "eq") |
| `43` | maps_begin |  | learned maps follow |
| `43` | maps_begin |  | plug-in maps follow |
| `44` | maps_end |  | learned maps done |
| `44` | maps_end |  | plug-in maps done |
| `7D` | errors_please |  | diagnostics: send the errors caught so far |
| `7F` | hello |  | the bridge is here: send everything again |

## UC1: Cubase script → bridge

| Cmd | Name | Data | What it does |
| --- | --- | --- | --- |
| `01` | cs_track | `<text>` | channel-strip track name (small carousel) |
| `02` | colour | `r g b active` | track colour |
| `03` | ring | `knob hi lo dim` | a knob's ring, 14-bit |
| `04` | readout | `sec <label> 09 <value>` | readout: sec 0 channel strip, 1 bus comp |
| `05` | label | `<text>` | central label (plug-in name) |
| `06` | io_meters | `in out` | I/O meters, 0-127 = -60..0 dB |
| `07` | bc_gr | `hi lo` | bus-comp GR needle, tenths of a dB |
| `08` | key_led | `key state` | a key's LED: 0 off, 1 on, 2 dim |
| `09` | number | `hi lo` | seven-segment number (0 = blank) |
| `0A` | bc_track | `<text>` | bus-comp track name (large carousel), empty = none |
| `0B` | ring_off | `knob` | a knob's ring off |
| `0C` | cs_plugin | `<name>` | channel-strip plug-in name (presets) |
| `0D` | bc_plugin | `<name>` | bus-comp plug-in name (presets) |
| `30` | ext_list | `n {kind slen short llen long}` | EXT FUNCS list |
| `31` | ext_value | `idx hi lo <text>` | EXT FUNCS value of item idx |
| `32` | routing | `kind hi lo <text>` | ROUTING order |
| `40` | map_learn | `cid name surface control tag title` | learned map: learn |
| `46` | maps_please |  | send me the learned maps |
| `7D` | caught_errors | `<where~type~times>` | an error the script caught and carried on from, one message each (diagnostics) |
| `7E` | script_id | `<text>` | the build of the script Cubase runs (on load and on hello): the app asks for Reload Scripts when it is not the installed one |
| `7F` | hello |  | repaint request |

## UC1: bridge → Cubase script

| Cmd | Name | Data | What it does |
| --- | --- | --- | --- |
| `10` | knob_turn | `knob d+64` | a knob turned (raw detents) |
| `11` | key | `key 0|1` | a key pressed / released |
| `12` | follow_slot | `slot` | the UF8 or UF1 opened insert <slot>: follow it |
| `13` | uf1_shift | `0|1` | SHIFT on the UF1 |
| `16` | solo_mute | `0|1|2` | SHIFT + SOLO / CUT, step by step: every solo off (0), every mute off (1), this channel soloed (2) |
| `21` | ext_please |  | EXT FUNCS: send the list (-> 30) |
| `22` | ext_move | `idx d+64 fine` | EXT FUNCS: move item idx (-> 31) |
| `23` | ext_value_please | `idx` | EXT FUNCS: value of item idx (-> 31) |
| `24` | routing_step | `d+64` | ROUTING: step d orders, 64 = report (-> 32) |
| `25` | window | `0 cs|1 bc` | open / close that plug-in's window |
| `26` | bc_lock | `on hi lo <name>` | BUS COMP encoder: stay on this bus compressor |
| `27` | bc_poll |  | poll while a bus compressor is chosen: step toward it |
| `28` | hold_cubase | `0|1` | the app's Mixer has the selected track's Cubase CS open: knobs on Cubase's own channel, whatever plug-ins it has |
| `41` | map | `cid surface control tag title` | a learned map entry |
| `43` | maps_begin |  | learned maps follow |
| `44` | maps_end |  | learned maps done |
| `45` | learn_mode | `0|1` | learn mode on / off, relayed from the UF8 |
| `7D` | errors_please |  | diagnostics: send the errors caught so far |
| `7F` | hello |  | the bridge is here: send everything again |
