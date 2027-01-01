# Changelog

The SSL Cubase bridge, newest first. Versions before 0.20 were experimental builds
tested on one setup (UF8, UF1 and UC1 with Cubase 16 Pro on macOS).

- v0.82.1: **The Cubase scripts have their own folder**, `Driver Scripts/Local/SSL Bridge/`, and show in Cubase as vendor **SSL
  Bridge** (before: Community). **Run `./setup.sh` once**, then restart Cubase: it puts them there and takes the old copies out of
  `Local/Community/`. Changes you made to these surfaces in Cubase's Mapping Assistant stay with the old names.

- v0.82.0: **Meter Bridge**, a new page: every track's meter at once, as tall meters (**Rising**) or VU meters (**Needles**), with the
  mix or the selected track large. **Keys that show things in the app**: a UF8 key can open a page, open or close a part of the
  Mixer, recall a layout or change the strip width. **Five mixer layouts**, 1–5 in the bar. **SHIFT + LAYER 1–3** open pages.
  **TRIM** now opens the app on the Mixer and closes it (SHIFT + TRIM: the track's instrument). QUICK 1–3 and 360° have colors
  of their own. **BUS COMP stays on the selected track**: its encoder no longer goes to other tracks' bus compressors.
  **A key on the app's two local ports**: other programs need it, and a browser tab needs the link from
  `python3 bridge/core/key.py`. The Mixer's meters and faders draw faster. Reload the scripts in Cubase.

- v0.81.1: **The selected track's name for other programs on this Mac**: `http://127.0.0.1:8760/state` has it as `track`, whichever page the
  app shows and also while its window is behind Cubase. Bridge Rack follows Cubase's selection with it. The Cubase scripts are unchanged.

- v0.81.0: **The menu bar takes your accent color**: the page you're on is filled with it, and with a color of your own so are the buttons of
  what's open on the strips, and Options while it's open. **The bar's parts in your order** (Options > App > Order, on the Mixer): the pages, the
  transport, the buttons and the plug-in colors, dragged or moved with the arrow keys. Each has a line after it, the buttons too.
  The Cubase scripts are unchanged.

- v0.80.0: **Knob values on touch** (Options > Layout > Knob values): a value shows in its label's place while you turn the knob, here or on
  the hardware, or point at it, and the label comes back a moment later. Without the line of values under the knobs, far more of a channel strip fits
  in the window. A fader's level always shows. A plug-in's knob dragged with the mouse now shows its value as it moves.
  **The light theme is whiter**, its gray panels neutral, and the fader area's Dark and Gray both take white lettering. Your accent color now shows
  in it, as in the dark one. **Panel lines** and **Texture** reach the knobs laid out as on the console too. The Cubase scripts are unchanged.

- v0.79.0: **A light theme** (Options > Look > Theme: Dark, Light, or Auto, as your Mac is set), on every page. The surfaces are light gray and
  the text dark; the screens, graphs, meters and the drawn controllers stay as on the hardware.
  **The knobs as on the console** (Options > Layout > Knobs): DYNAMICS and EQ in two columns with the console's stepped lines, or the
  horizontal rows as before, which take less height. **Solid**, a fourth and stronger choice of panels. **Knob rings** in any color
  (Options > Look). **Every part of a strip has its button in the menu bar**: the EQ graph (**G**), pan (**A**) and the names (**N**) are new.
  Values sit in the middle of their boxes. The Cubase scripts are unchanged.

- v0.78.0: **BUS COMP sits right under what's above it** on the Mixer's strips: with everything closed its bar is at the foot of EQ's,
  and it stays in view when the sections above scroll. **A fourth view for the inserts**: the slot boxes alone. The heading, its icon
  or key **I** goes from there to the boxes with the UC1's two inserts, then every slot in a list, then the heading alone.
  The Cubase scripts are unchanged.

- v0.77.0: **Which insert is on which part of the UC1, at a glance.** Once a track has a compressor, each Mixer strip has two lines under
  its insert boxes: **CS**, the plug-in on the UC1's channel strip, and **BC**, the one on its bus compressor, each with its own on
  switch, replace and remove. The bus compressor's box and line are outlined in the blue of its knobs, the other's as before. The full
  insert list has the same tags. With Bus comp off the strips there is one line, as before, and the box keeps its blue outline.
  **BUS COMP's VU can be off** (Options > Show > Gain reduction > VU), for plug-ins that give no gain reduction: the name stays and the
  section is shorter. Fixed: a bypassed compressor squeezed its BUS COMP section into a corner of the strip; in Narrow the panels
  were as tall as each plug-in's own knobs, now all are level; words such as Compress no longer lose their ends.
  The Cubase scripts are unchanged.

- v0.76.0: **The bus compressor has a section of its own on every Mixer strip**, as it has on the UC1. **BUS COMP** sits over the
  screen, always in view: a gain-reduction VU with the plug-in's name, and the UC1's seven blue knobs. The first compressor on a
  track, SSL's or anyone's, goes there; the first channel strip or EQ goes in the sections above; both show at once and both
  insert boxes are outlined. Clicking an insert puts it in the section it belongs in and leaves the other alone, and **the UC1
  follows the same two**: opening a compressor no longer takes the channel strip off it. The section has its own icon, key
  (**B**) and switch (Options > Show > Bus comp), closes by itself while no track has a compressor, and One section open leaves it
  alone. The VU over the channel strip's dynamics is gone; their gain reduction is on the LEDs of the COMPRESSOR and GATE / EXP lines.
  UF8 and UC1 scripts changed: Reload Scripts in Cubase.

- v0.75.0: **The hardware goes where you look.** **360 on the UF1** puts its fader on the control under the mouse, in Cubase or in a
  plug-in, or on the plug-in control you last touched; a hand on the fader, or SEL, holds on to it. **Click a plug-in's window** and
  its plug-in is on the UC1 and the V-Pots, without opening or closing anything. **Push a V-Pot** for a control's default (in PAN, the
  center); in the app's Mixer Cmd-click a knob for its default and **click its value to type one**. **Cubase's own gate and compressor**
  are on the UC1's dynamics knobs. All three Cubase scripts changed: Reload Scripts.
- v0.74.1: **Quitting while the UF8 starts no longer leaves it stuck.** The UF8 takes 4.5 seconds to start; cut off in the middle it
  refused every connection until it was unplugged. The bridge now lets a controller finish its start before it quits, resets the USB
  connection of one that refuses, and the app says so when a controller is connected but doesn't answer. The Cubase scripts are unchanged.
- v0.74.0: **CHANNEL on the UF8 turns the SEND / PLUGIN keys into 9–16**: insert slots 9–16 with PLUG-IN on, sends 9–16 with it off
  (Cubase 16; earlier versions have eight sends). FLIP takes them to the faders, the UF1's too. This replaces CHANNEL's old job,
  plug-in and instrument windows that follow the selected track, which is gone. The UF8 and UF1 scripts changed: reload them in Cubase.
- v0.73.0: **Lettering** (Options > Look, on every page): **Console**, the new way to start with, is Helvetica with condensed small labels;
  **British** is Gill Sans on the panels, with the screens in the system's font; **System** is the Mac's own font, as before.
  **The app's icon has a crisp light edge** and a lighter frame, so it stands out on a dark Dock. Run `./setup.sh` once to put the new icon on
  the app in your Applications folder.
- v0.72.0: **Keys on screen are off, dim or lit, as on the hardware**: a key with a job is plainly backlit in its color, one that is on is bright
  and glows, and one without a job is dark. **One drawing for every key**, on the Controllers page and the mapping pages: signs are drawn
  instead of typed, larger, the same size on every key of a kind and centered on the face above the key's front edge (the UF1's transport keys
  most of all); shadows, edges and glow go with the key's size. The Mixer's SOLO, CUT, SEL, READ and WRITE follow, with the
  same soft glow. In Key Mapping the soft keys over the strips are dim, as they are on the UF8 until their command is on. Small things
  put straight: the cursor keys' spacing, SOLO / CUT / SEL, the UC1's LEDs beside their keys and its round keys on the Plugins page.
- v0.71.1: **The level meters on the Mixer's screens work again**: since v0.68.0 their bars were squeezed until nothing showed. The
  **gain-reduction dots** beside them (Options > Show > Gain reduction > Screen) are in the colors of the LEDs in DYNAMICS: the
  compressor's amber, then red, the gate's green. **Meters move smoothly**: level and gain reduction glide on every frame of the screen
  instead of jumping about 15 times a second, up fast and down slower, and the LED ladder's top segment fades in and out.
- v0.71.0: **One section open** (Mixer: Options > Show, off to start with) keeps one part of the strips open at a time: opening Pre, Filters,
  Dynamics, EQ, Cubase CS, Sends or Cues folds the others. The inserts, routing, screens and faders stay as they are. **Lit keys on the
  drawn controllers glow softly**: the light is wider, fades out without an edge and leans up and to the left.
- v0.70.1: **TRIM, LATCH and TOUCH show the automation mode** when you give them Cubase's automation modes in Key Mapping: the mode you
  picked is lit, the others dim, also when you pick it from a soft-key bank. They light by what is pressed on the UF8; Cubase doesn't say
  when the mode is changed on screen. The same command on press and SHIFT + press goes to Cubase directly. The bridge starts itself
  again as an Apple silicon program when Finder opened it under Rosetta, and commands changed while the app is open are in the scripts it
  installs. All by [studio-nagi](https://github.com/studio-nagi) (#1), thank you. The UF8's Cubase script changed: Reload Scripts.
- v0.70.0: **The screens have an icon and a key** (**L**; Options > App changes it) that take them off the Mixer's strips and bring them
  back, as Routing has. **Names in track colors** (Options > Look) switches the color off the names under the faders: they are then on
  a plain plate that goes with the dark, gray or light fader area. **Meters, and graphs and clock, have three colors ready**: green, the
  amber of a lit button and the yellow of the UF1's screen, beside the picker for any other. The transport's **click lights in the
  color of its key on the UF1**, as cycle does, both in your colors if you changed them.
- v0.69.0: **How the app starts has changed**: anything you have set yourself stays; what you never touched is the new way. In the Mixer
  the screens are at the bottom, over the pan and fader, with the names under them; the functions are on panels in muted colors, without
  lines; each filter has its own small graph; gain reduction is on the VU and the LEDs; the meters, graphs and clock are green; the key to
  the plug-in colors is off the menu bar; and in Narrow the selected track is narrow too. The accent is a plain gray. EQs are yellow and
  effects pink, in the app and on the UF8's slot keys, where channel strips are turquoise. The UF8's Cubase script changed: Reload Scripts.
- v0.68.1: **Wide strips are wide again.** Wide only shared out the room left over in the window, and since the Mixer shows every
  channel there was none, so it looked the same as Normal. It is 220 px now, up to 240, however many channels there are, with the
  compressor's switches beside its knobs and the EQ's band names beside their rows. The filters in the plug-in browser and the
  command browser are gray, as everywhere else. The guide and the README are brought up to date with new pictures: the Mixer's
  Options and looks, Key Mapping's panel, both browsers, and every page as it is now.
- v0.68.0: **One look for the whole app**, after the Mixer and its Options. Section headings are larger. A choice (LED or Plasma, UF8 or
  UF1) is raised where it stands in a sunken track; what's on or off is a **switch**, in place of Off / On pairs and tick boxes. The mapping
  pages, Controllers and About have the same headings, choices, switches, tabs, tiles and cards, on the Mixer's dark ground. The accent
  now only says where you are and what you picked: settings that are on, the list's filters and the sections' icons in the Mixer's menu bar
  are light gray. **Key Mapping's panel is in tabs**: Key, Soft keys (USER on the UF1) and Colors; a click on the drawing opens the right one.
  The UF1's jog-wheel commands no longer run out of their card. The parts are drawn once, in `system.css`, and described in
  [Design system](docs/design-system.md).
- v0.67.0: **The Mixer's Options are in four tabs**: **Show** (the strips' parts, now with the menu bar's icons, and gain reduction),
  **Look**, **Layout** and **App** (menu bar, shortcut keys, version). It opens at the tab you had last, and each of the first three has a
  **Reset to defaults**. **The finish is three settings now**: **Texture** (smooth or textured), **Panels** (none, gray, muted colors
  or color) and **Panel lines** (on or off), in any mix; what you had chosen carries over. **Any color for the meters, and for the
  graphs and clock**, from the color picker, in place of the two or three there were. The plug-in colors are in one row.
- v0.66.0: **Finishes for the Mixer** (Options > **Finish**). **Smooth** is as it was. **Paint** gives the strips a fine grain and the
  knobs and fader caps longer, softer shadows. **Panels** puts each function on a painted panel of its own with a thin light edge:
  filters, compressor, gate, each EQ band, sends. **Color** is the same in muted colors, with ribbed knobs. None of them moves or
  resizes anything. **Fader area** is there too now.
- v0.65.0: **The Mixer's parts stand apart.** Strips are panels in a darker gutter, with a lit edge; screens, meters, graphs and
  values are sunk into them; headings cast a shadow; and the fader area is a plate of its own, **dark, gray or light** (Options >
  Layout > **Fader area**). **Spill is quicker**: with the MixConsole closed it is opened first, instead of after a try that can't
  work, and nothing waits longer than Cubase needs. The **Spill** button is the size of an insert's
  row, and while a VCA is spilled its **Show all** is the way back: no line over the strips says so as well. Lines between the
  sections of the **Options** panel. The guide has a part on spill, which is **experimental**, with its limits, and is brought up
  to date throughout, with new pictures. The UF8's Cubase script changed: Reload Scripts.
- v0.64.0: **Spill and Show all take one click, and are quicker.** Cubase did it at the first click, but the banks its scripts see
  stayed where they were until its window got a new focus, so the bridge waited, tried again and said it had failed. The
  script now asks Cubase itself which channels it shows, sends nothing more once it has done it, and wakes the banks. The log
  says how long it took. **The app is listed as SSL Bridge** where macOS asks what it may do, no longer as "bash": run
  `./setup.sh` once, allow SSL Bridge under Privacy & Security and switch bash off. The bar over the Mixer's strips is gone; **the UF8's eight** have a
  taller marker over them, in your accent color, and no numbers. The UF8's Cubase script changed: Reload Scripts.
- v0.63.0: **Show all after a spill** works from the bridge's own window. Cubase gives its visibility undo to whichever of its
  windows is active, and opening the MixConsole by command doesn't make it that one while another app is in front, so the
  Project window got it. The bridge now makes the MixConsole the active window through macOS, checks that it is, and then
  brings back the app you were in. macOS asks once to allow it (Privacy & Security > Accessibility). The map of colors over
  the strips is a **plain bar**: gray for the strips in the window, white for the UF8's eight. The UF8's Cubase script
  changed: Reload Scripts.
- v0.62.0: **Icons in the menu bar** in place of Route, Ins, Pre and the others: they take half the width, so all of them stay in
  the bar down to a 1240 pixel window. A section that isn't on the strips keeps its icon, faint; **Cmd-click** puts it on the
  strips or takes it off. Name, key and what a click does show under the pointer. **The UF8's eight** are easier to see: a
  thick white bar over them, a lighter fader area, and the UF8 strip's number, 1 to 8, by the pan knob. **Show all** after a spill never reaches the
  Project window with Cubase's own Show All any more: it uses the MixConsole's Reveal All, or else brings the MixConsole to
  the front (and no longer closes it on the way) and undoes the spill there. The log says what was tried. The UF8's Cubase
  script changed: Reload Scripts.
- v0.61.3: **Bringing every channel back after a spill**. Cubase's undo and Show All go to whichever of its windows is active;
  when that isn't the MixConsole, it is closed and opened again, which makes it the active one, and then they work. The map
  over the strips goes when they all fit. The UF8's Cubase script changed: Reload Scripts.
- v0.61.2: The Mixer and the UF8 follow **channels shown and hidden in the MixConsole** at once, also after a **spill**. Cubase
  tells scripts of it only once something else happens, so names, faders and buttons stayed those of the channels before
  while the inserts were already the new ones', and spill said it had failed. After a spill the UF8 starts at the first
  channel spilled. The UF8's Cubase script changed: Reload Scripts.
- v0.61.1: **Spill** can be undone: the way back stays offered until Cubase shows every channel again, and when Cubase's
  own undo does nothing, Show All is used. A **VCA** that takes another one's place in the Mixer is drawn as a VCA, with its Spill button; its
  headings and insert boxes can't be clicked. The UF8's Cubase script changed: Reload Scripts.
- v0.61.0: **The Mixer shows every channel** of the MixConsole, not only the UF8's eight: as many strips as fit, the rest by
  scrolling sideways or on a map of all channels over the strips. The UF8's eight are marked, the selected track and the
  UF8's bank come into view, and a click on a strip's screen brings the UF8 there. **Spill** works from any strip and no
  longer says it failed when Cubase did it. On a **VCA's strip** what a VCA doesn't have is faint and dashed. After a **paste** the paste buttons go; an insert's buttons show in place of its
  name. MIDI CC faders no longer follow recorded CC (v0.60): tracks fought over them. The UF8's Cubase script changed:
  Reload Scripts.
- v0.60.0: **Spill**: press SEL twice on a VCA fader, group or FX channel, on the UF8 or in the Mixer, and only it and what is
  connected to it are on the strips; twice again brings the rest back. Also a Spill button on a VCA's strip, a command for
  any key, and on the Views bank in place of Connected (SHIFT: a new VCA fader for the selected tracks). It opens the
  MixConsole if it has to. **Copy and paste a plug-in's settings** to the same plug-in on another track, with Undo (⌘C,
  ⌘V, ⌘Z, or the buttons on the insert). **MIDI CC faders follow what's recorded** on a MIDI track that sends to SSL CC.
  In the Mixer, **Routing and In / Out are one screen** at the top of every strip, with a **Route** button in the menu bar
  (key R). **Narrow strips** have small knobs for filters, dynamics and EQ, and are 86 px instead of 78, so the whole
  fader cap shows. The routing test is gone from About: Cubase 16 doesn't let a script change inputs, outputs or send
  destinations. The UF8 and UF1 Cubase scripts changed: Reload Scripts.
- v0.59.0: **Five more soft-key banks** on the UF8, with SHIFT + SOFT 1-5: **Views** (the MixConsole's eight Channel and Rack
  Configurations, Show All, Connected, Selected), **Automation** (its modes, Punch Out, Fill), **Snapshots** and **Control
  Room**, and one to fill. **Back and play**, a command of the bridge's own for any key: 5 seconds back, and playing.
  **SHIFT + SOLO** solos that channel alone, **SHIFT + CUT** takes every mute off, on the UF8, UF1 and UC1 (Shift-click in
  the Mixer). **Undo and Redo** on the mapping pages, with **Clear this bank** and **Clear page**. A foot switch pressed
  while the controllers sleep does its job instead of only waking them. All three Cubase scripts changed: Reload Scripts.
- v0.58.0: **Narrow strips** in the Mixer: 78 px each, with the graphs, gain-reduction LEDs, switches, small send and cue
  knobs and the mixing. The selected track's strip stays at its normal width with all its knobs, and follows the selection
  (Options > Layout > Selected in full). **Size** in the bar (key W, before: Wide) goes through narrow, normal and wide.
  **Auto-show sends** is the new, shorter name of "Sends in send mode only". Options has a color for the **graphs and
  clock** in the Mixer: yellow, amber as a lit button, or green as the meters. In the app only; the UF1's screen stays as
  it is. The Cubase scripts are unchanged.
- v0.57.0: In the Mixer, **READ and WRITE** on every strip for its automation. **Cues** (the Control Room's cue sends) and
  **In / Out** (where the track comes from and goes) are new sections, off until you switch them on in Options > Strips.
  About has a **routing test**: whether this Cubase lets the app change inputs, outputs and send destinations, tried on a
  track called TEST only, and what it shows of the Control Room. The UF8's Cubase script changed: Reload Scripts.
- v0.56.1: **Quality build**. The Mixer clears when the bridge stops: empty strips and no clock, as before Cubase is heard
  from. **Security**: the app and the bridge answer only their own pages, no longer any other page on this Mac; other web
  sites can't show the app's pages inside theirs or make requests in the background; scripts run only from the app's own
  files, so a name from Cubase or a plug-in can never act as one; the update notice links only to this project's page.
  Unused code and styles are gone, the release workflow uses its tools by exact version, and the guide's pictures are new.
  The Cubase scripts are unchanged.
- v0.56.0: **Tidier panels**: Options has room between its sections, every choice in it is the same width, and its words are
  shorter (Filter graphs: Off, One, Two; Screens and Names: Top, Bottom). The section buttons in the Mixer's menu bar are
  all one size. On every page what's picked looks alike, buttons in a group line up, and **Default** shows only once
  there's something to go back from. The Cubase scripts are unchanged.
- v0.55.0: The Mixer said **No sends** for tracks that have some. Where a send goes is now read from the track's own send
  slots, so each one shows with its name, and the UF8's screens name it in send mode too. A send you add, change or
  remove in Cubase follows within a few seconds. The UF8's Cubase script changed: Reload Scripts.
  **Colors** have the color picker again instead of a set palette: the accent, the kinds of plug-in and the keys can be any
  color, with **Default** to go back. **Sends in send mode only** is an Off / On option.
- v0.54.0: In the Mixer **sends are two to a row**, their on switch and PRE or POST to the right of the knob, with twice
  the room for the name and level below. **HPF and LPF** are laid out the same way, under a **graph** of what they let
  through; Options has a small one by each knob, or none. The page you're on, in the menu bar, looks like the other
  buttons that are switched on, and a lit key glows from its top and left only. What's on in the
  Options panel is light grey, not the accent color. The Cubase scripts are unchanged.
- v0.53.0: **Reload the scripts in Cubase after this update** (Studio > MIDI Remote Manager > Reload Scripts).
  **Sends** have a section of their own in the Mixer, over the pan and fader: a knob for each send the track has, with
  its on switch and PRE or POST. They come up, open, when the UF8 goes into send mode, or always, as you choose in
  Options; the plug-in's controls stay in place above them. **Plug-in colors** in Options sets each kind's color, on the
  insert boxes and the UF8's slot keys, from the app's palette, with a color-blind friendly set; Key Mapping's colors
  offer the same palette. Accent colors gain **yellow and orange**, and green is a little lighter; the routing screen's
  FILT is orange. Shortcut keys are folded away in Options. Fixed: hovering over a chosen tab or button, and two
  marks in the command browser, stayed purple with another accent.
- v0.52.0: **Your accent color**: purple, blue, teal, green or magenta, for every page (Options, Accent color); white text
  and small print read well on each. On the **routing screen** FILT, DYN and EQ are filled, each in a color of its own,
  beside the outlined INSERTS and CUBASE CS. The transport's signs in the Mixer are larger, and its section buttons are
  as tall as the bar's others. The Cubase scripts are unchanged.
- v0.51.0: The **right end of the menu bar is the same on every page**: Options, one button that says Start or Stop,
  and Bridge Running in green or Bridge Stopped in red. **Options is the same panel everywhere**, with the version;
  on Controllers it also holds the controllers' order, hiding the bar, **Record and Sessions** (while it records, a
  red button with the time shows in the bar). Controllers says beside Options how many controllers are connected and
  when Cubase isn't open. The Cubase scripts are unchanged.
- v0.50.0: The Mixer's sections are back in **one order on every strip**: PRE, FILTERS, DYNAMICS, EQ, Cubase CS.
  The signal's order has a **routing screen** of its own instead, under the inserts: the inserts and Cubase CS as
  Cubase has them for the track, and the plug-in's filters, EQ and dynamics as the UC1's ROUTING has them, with
  what feeds the side-chain. **Options is a panel at the right**, which stays open beside the strips, and **every
  part can be switched on or off**: screens, inserts, routing, pre, filters, dynamics, EQ, EQ graph, Cubase CS,
  pan, faders and names. Routing, pre, Cubase CS and names start switched off; what you had set stays. The keys on
  the bar's buttons can be hidden, and the labels are shorter (Ins, Filt, Dyn, CS, Fader). The Cubase scripts are
  unchanged.
- v0.49.0: **Reload the scripts in Cubase after this update** (Studio > MIDI Remote Manager > Reload
  Scripts). The Mixer's strips **follow the signal**: FILTERS, now a section of its own, DYNAMICS and EQ
  sit in the order each plug-in processes them, read from its routing, with S/C on what feeds the
  side-chain. A new **PRE** section comes first (trim, preamp, impedance, polarity, pad: what the plug-in
  has), closed to start with. Output level, trim and width share a row under the EQ. **Cubase CS** sits
  right under the other sections, open or closed, and has an **IN**. The bar has **Pre** (P), **Filters**
  (T) and **Cubase CS** (C) buttons for every strip at once. Options shows or hides PRE, FILTERS and the
  plug-in colors, which are now beside it. The **menu bar's place** (top or bottom) holds on every page.
  The app's name is gone from the bar, and **About** is in Options, which every page now has. Fixed: a
  hidden bar on Controllers didn't come back when the pointer reached the edge.
- v0.48.0: **Reload the scripts in Cubase after this update** (Studio > MIDI Remote Manager > Reload
  Scripts). In the Mixer, Cubase's own channel has **a bar of its own, Cubase CS**, instead of a switch on
  INSERTS. It is closed to start with and sits before or after the inserts as each track has it in Cubase.
  Open, it puts the UC1 on Cubase's channel and folds DYNAMICS and EQ to their bars; closed, the last
  insert is back, with the sections as they were. **Inserts** (key I) goes round three views: boxes, list,
  heading alone. Options has **Top bar** (top or bottom of the Mixer), **Cubase CS** and **EQ graphs**
  (show or hide). The insert each strip shows now belongs to the track, so it stays with it when banking,
  and picking an insert on the selected track takes the UC1 to it.
- v0.47.0: The Mixer's **screens can sit above the fader**, over the pan knob, instead of at the top of
  the strips (Options, Screens). INSERTS then starts the strip, and the track's colour and name go to
  the top of the strip or below the fader. The fader keeps its length. The Cubase scripts are
  unchanged.
- v0.46.0: **Gain reduction where you want it**: Options in the Mixer switches each of its four places on
  or off, in any mix: the dots on the strip's screen, the VU, the LEDs and the bar beside the fader.
  DYNAMICS gets shorter to match: the VU alone is a flatter dial across the strip, the LEDs alone move
  to the COMPRESSOR and GATE / EXP lines, and more of the EQ shows. Without the bar by the fader the
  level meters are wider. The Cubase scripts are unchanged.
- v0.45.0: The Mixer's Shortcuts menu is now **Options**: segmented or **plasma meters**, in green or
  amber; each track's **colour and name** below the fader, above it or off; and the shortcut keys,
  each shown on its button. Folded, DYNAMICS and EQ sit bar on bar; open, there is less room between
  the last dynamics controls and EQ. A strip with no dynamics shows the VU and its LEDs in the same
  outline as its knobs. Fixed: the shortcut keys couldn't be changed while the menu was folded into
  More. The Cubase scripts are unchanged.
- v0.44.0: The Mixer's sections stand apart: **INSERTS, DYNAMICS and EQ each start with a raised light
  bar**, with the same room above and below the name. Every knob's value is in a **box of one width
  with its unit inside**, and kilohertz reads 5.5 kHz (it was 5.5k Hz); values from 100 up have no
  decimal. The GATE / EXP and LF dots are black, as their knobs. The Cubase scripts are unchanged.
- v0.43.1: A new **app icon**: four strips with their coloured screens and faders. The Dock shows it
  while the app runs; run `./setup.sh` once for Finder and Spotlight. The Cubase scripts are
  unchanged.
- v0.43.0: The drawings, closer to the hardware. The **UC1** has the lines between its sections (HF /
  HMF, EQ with its E and IN keys, LMF / LF, the dynamics IN key to its meter), on Controllers and
  Plugins, in the same grey as the UF8's. The circle through the UF1's **NAV** keys and the UF8's
  zoom pad is even all the way round. The **Mixer draws every knob's place on every strip**, dashed
  where the plug-in has nothing mapped, so a control is always where it is on the next strip. The Cubase scripts are unchanged.
- v0.42.0: Every lit button in the Mixer (FAST, S/C, PEAK, EXP, BELL, E, CS) has the **power keys'
  peach**, and so do the knobs' level rings. **Wide** strips stop at 240 px (340 before). On the
  drawings of the UF8, UF1 and UC1, on every page: encoders sit in the middle of the line round
  them, the same distance from it everywhere; the jog wheel's dark ring is gone; the UC1's knob
  labels have more room under the rings. The glow round lit keys and LEDs is tighter. The Cubase scripts are unchanged.
- v0.41.0: The app **starts the bridge when it opens**, if it isn't running already (About turns that
  off). Fixed: the Mixer's knobs couldn't be scrolled to the end of the EQ while a strip with little
  on it, such as a compressor with no EQ, was on the UF8. Pages find the bridge again by
  themselves when it starts after them. **Lit buttons are coral**, **power keys and IN are peach** with
  an orange sign, and buttons that are off are light grey; knob levels and the VU's needle are light
  grey. Yellow is left to the EQ graph, the transport and the UF1's lettering. The Cubase scripts are unchanged.
- v0.40.0: Controls with depth. **Knobs** have a body under a shaded cap and a wide pointer; **keys**
  are raised, and glow softly in their colour while lit; **LEDs** are domed and glow. The same on
  the Mixer, Controllers, Key Mapping, Instruments, MIDI CC and Plugins. In the Mixer, DYNAMICS has
  the UC1's **gain-reduction LEDs** (3 to 20 dB: compressor left, gate right) beside its VU, live
  for SSL's plug-ins as the VU is. The Cubase scripts are unchanged.
- v0.39.0: The Mixer's strips are 150 px again, their screens square as on the UF8. **Wide** in the
  Mixer's bar (key **W**, changeable under Shortcuts) lets them widen to fill the window, as in
  v0.38.0; the app remembers it. The app opens with its **window maximized**. The Cubase scripts
  are unchanged.
- v0.38.0: Pages that fit their window. **Nothing in the top bar is cut off** any more: what doesn't
  fit moves into a **More** menu. **Start / Stop bridge** is on every page. The **Mixer's strips
  widen** to fill the window, so names and units fit; on a wide window FAST, PEAK and S/C sit beside
  their knobs and the EQ's band names beside their rows, so more shows without scrolling. The fader
  area starts at about a third of the window (your own height is kept once you drag it; double-click
  the grip to go back). The **editing panel** is in the same place on every mapping page, with the
  UF1's jog wheel modes beside its drawing. **Notes** take a line along the bottom instead of
  covering controls, and "Cubase isn't open" is in the status pill. Cubase Channel's BANDS ON
  switches all show again (three were missing). The app's window starts larger, up to 1760 x 1040. The Cubase scripts are unchanged.
- v0.37.0: One look on every page. A **UF8 key** now looks the same on Controllers, Key Mapping,
  Instruments and MIDI CC: lit as on the UF8, or its own colour dimmed while its lamp is off
  (PLUGIN green, CHANNEL purple, each LAYER key its own blue); SOLO, CUT and SEL match in the
  Mixer too. **Yellow** means on (switches, knob rings, the UC1 drawings' lamps), **purple** means
  picked, and **orange** only ever means yours. The Mixer's FAST, PEAK, EXP and BELL are filled
  squares like IN and CS. Menus have their arrows everywhere, grey text is easier to read, and the
  Plugins page no longer shows the scan date and ID. The Cubase scripts are unchanged.
- v0.36.0: Every combination of controllers. **SHIFT without a UF1**: hold **FINE** on the UF8 (lit
  while held) for everything SHIFT does on the UF8 and UC1: bypassing an insert, Redo, Save New
  Version, Channel Settings, pre / post on sends, forgetting a learned control. A short tap is
  still FINE, for what you mapped to it; with a UF1 connected nothing changes. The **Mixer page's
  transport** shows Cubase's time without a UF1. Fixed: a saved colour or key change reached only
  one of the UF8 and UF1, whichever looked first; now all of them, and lights settings with a UC1
  alone too. SHIFT no longer stays on when its controller is unplugged while it's held. All seven
  combinations are tested on every change, and the user guide has a table of what works with
  which. The Cubase scripts are unchanged: no reload needed.
- v0.35.0: Sturdier for 1.0. **A slow controller catches up**: when USB is held up, a newer fader
  position, meter, name or readout takes the place of the older one still waiting, instead of
  queueing behind it, and a controller that falls hopelessly behind is reconnected. **Nothing
  fails silently**: errors the bridge and the three Cubase scripts catch and carry on from are
  counted by where they happen, and Copy diagnostics lists them, with each USB queue (no names,
  no error text). **Tests for the app's pages** in a real browser (`tests/run.py --ui`), and
  GitHub now also tests on macOS with Apple's own Python 3.9 and runs `./setup.sh` on a clean
  Mac. `setup.sh` installs the exact dependency versions tested (`requirements.txt`), and a
  release stops when its tag, the app's version and this file don't agree. **Reload the scripts
  in Cubase once after this update** (Studio > MIDI Remote Manager > Reload Scripts).
- v0.34.1: Fixes. **Copy diagnostics** now copies only the kinds of log line known to hold no
  names; before, a scan's track name, an instrument's name or a soft-key bank's name could be in
  it. After a `git pull` with the bridge still running, the app no longer asks for a script
  reload that can't help yet: opening the app or pressing Start installs the scripts first, and
  a note says so when they aren't installed. A mistake in a hand-edited `settings.json` is
  reported with its line, and nothing is saved over the file; other data files that can't be
  read are copied (`.bak`) before being replaced. **Stop** ends only the bridge itself, never
  another program that has its file open. About says when GitHub couldn't be reached, and tries
  again within the hour. The Cubase scripts are unchanged.
- v0.34.0: Getting ready for 1.0. **The app now tells you** (a note at the bottom right of every
  page) when SSL 360° holds the controllers, a controller is unplugged, Cubase runs older copies
  of the scripts and needs Reload Scripts, Cubase is open without the scripts, the running
  bridge is an older version than the folder, or a new version is out (checked on GitHub once a
  day; About turns it off). **About** in the top bar: version, the update check and **Copy
  diagnostics** for bug reports (versions, controllers, the scripts' state and the recent log
  with names, serial numbers and paths taken out). The Cubase scripts report which build they
  are (SysEx 7E), so the app knows when they need reloading: **reload the scripts in Cubase
  once after this update** (Studio > MIDI Remote Manager > Reload Scripts). `settings.json`
  gets a layout version; older files are upgraded, with a copy kept as `settings.json.v0.bak`.
  The README is now a short start, with the rest in `docs/`: User guide, Troubleshooting, Known
  limitations, Security and privacy, Beta testing, Developing and releasing. GitHub: tests on
  every push, a Release (notes from this changelog, a zip) for every version tag, and issue
  templates. `tools/soak.py` watches a running bridge for hours.
- v0.33.9: Instruments: the line under the instrument's name (controls, scan date, ID) and the
  description in the top bar are gone. MIDI CC: the same, the top bar's description and the line
  under "MIDI CC layer".
- v0.33.8: Mixer: a bypassed or deactivated insert is shown in grey text only, no strikethrough.
- v0.33.7: The app's page grey is a step darker (still lighter than the side columns), and no
  page draws scroll bars now, as the Mixer's strips already didn't: lists and panels still
  scroll with the wheel, trackpad and keys. README screenshots updated.
- v0.33.6: Mixer: the knobs' level rings, the IN / CS switches and the lamps beside FAST, PEAK
  and the other buttons are now the EQ curve's yellow (as the UF1's timecode), not amber. The
  transport clock is in that yellow, in seven-segment digits (DSEG7, OFL), and the transport's
  dark panel is as tall as the section tabs beside it.
- v0.33.5: Controllers page: the UF8's key lamps are drawn in the colours the DAW Control page
  shows. A key the scripts light dim but in its colour (PLUGIN and CHANNEL on, the chosen
  NAV / NUDGE / FOCUS, TRIM, TOUCH, LATCH) was drawn from the LED's lowest step, nearly black;
  now it's its full colour. Lit keys use their exact colour; a dim LAYER key, a bypassed slot
  and READ / WRITE waiting are dimmed as DAW Control dims them; dim white is unchanged.
- v0.33.4: README: the videos link goes to the SSL Bridge playlist on YouTube.
- v0.33.3: Documentation: screenshots of every page (`docs/images/`) in the README, with a
  Screens gallery at the top; the README's summary mentions the Mixer; updating is now a
  `git pull` (with the steps to turn a zip install into a git checkout). Mixer: the plug-in
  kind legend in the bar fits at 1920 pixels again (Cubase channel left out now that CS is a
  switch; "Effects" for reverb, delay and mod). `.gitignore` no longer calls `cubase/Live/`
  safe to delete: since v0.29.0 it holds the links the app updates Cubase's scripts through.
- v0.33.2: Mixer fixes found making the demo film: the strips no longer jump back up while a
  hardware control changes a value during a scroll, and a smooth (trackpad) scroll isn't cut
  short by keeping the strips together. On the shown insert's row the power button stays put
  when ⇄ and × appear (they now come in to its left), so a click meant for it can't land on ×.
- v0.33.1: Mixer: **CS** moves to the INSERTS heading line (as IN on DYNAMICS), leaving the
  row to the eight slot boxes (the insert list no longer has a Cubase Channel row either).
  **Faders** in the top bar after EQ (key F); the Shortcuts menu calls it Faders. A filter that's
  out shows OUT with no unit. A line above EQ, as above DYNAMICS; the dividers are lighter.
- v0.33.0: Mixer: the plug-in window button (v0.31) is gone. **CS**, a switch beside the slot
  boxes like DYN IN, shows the Cubase channel instead of a ninth box; CS again goes back to the
  plug-in. The DYNAMICS and EQ headings are always shown (even empty or out) and line up across
  the strips. **The knob areas scroll together.** Key **F** hides or shows the pan and fader area
  (set it under Shortcuts). Units are small text beside the value readouts again (dB, Hz, ms, s),
  so every knob label is one size.
- v0.32.0: DAW Control > Key Mapping: **SOFT 1–5 on the UF8 drawing light as the UF8 does**
  (the bank it has on, none when it has none), following SOFT presses on the UF8. Clicking SOFT
  1–5 on the drawing, or a bank in the panel, now puts that bank on the UF8 too (while it's on
  DAW Control), instead of opening the key's colours. The panel shows the UF8's soft-key banks
  first, the picked key's editor and all colours below. Instruments and MIDI CC: the LAYER keys
  on the drawing use the colours you gave each layer (bright for that page's layer, dim for the
  others) instead of amber.
- v0.31.0: Mixer: **Cubase's own channel** on every strip: the striped box before the slot
  boxes shows the track's pre-filter (gain, polarity, low and high cut) and four-band channel EQ,
  with the EQ curve, and it's what a track with no plug-ins shows. **Plug-in windows**: a window
  button on the insert row (and double-clicking a box) opens or closes that plug-in's window in
  Cubase; for the Cubase channel, its Channel Settings. Opening one closes the last one opened;
  an open window marks its box. Labels too long for their knob are set smaller instead of cut off
  (and Release is now Rel); values a size larger; even spacing between rows, sections and the
  parts of a control. Reload the UF8 script in Cubase (the app updates it).
- v0.30.0: Mixer: **SOLO, CUT and SEL** under each strip are clickable. Values show one decimal
  at most and their units move to the knob labels (Gain dB, Freq Hz; 5.4k for kilohertz). The
  parameter last turned shows its value in the EQ curve's yellow. **Smoother knobs** under a
  hardware control: the UF8 script sends a plug-in's values as soon as they change (at most 30
  times a second) instead of at the next poll, and the knobs ease between values. **INSERTS** is a
  heading like DYNAMICS and EQ, with a chevron; clicking it toggles the full insert list (like
  I). The shown insert's row shows its name and power button; replace and remove appear when you
  point at it. DYN IN, EQ IN and E / G are square, like the slot boxes. Strip labels a size
  larger (values unchanged). **Shortcuts** (was Keys) in the bar; a divider between the transport
  and Insert list. Reload the UF8 script in Cubase (the app updates it).
- v0.29.1: Mixer: **no more flicker** when a control moves (a UC1 knob, a fader). A strip was
  emptied and redrawn for every change; now only what changed is updated, so its knob area also
  keeps its scroll, focus and hover. The knob areas scroll without a scroll bar; a soft fade at
  the foot shows when there's more below.
- v0.29.0: **The app updates the Cubase scripts without the macOS warning**: `./setup.sh` gives
  each script a second name in `cubase/Live/` (a hard link: the same file, so Cubase still sees
  an ordinary file), and the app rewrites them there, in place. Run `./setup.sh` once. **Mixer**:
  Cmd-click (or Ctrl-click) a fader for unity (0.0 dB: the page reads back Cubase's dB and
  closes in, whatever its fader curve), the pan knob to centre it. The knobs are lit from above
  (recessed well, coloured cap with a soft highlight and a bevel; the light stays put while the
  pointer turns), the V-Pots likewise, the switches have a bevel and press in; labels are
  printed on the panel and values sit in small recessed readouts. The selected track and the
  shown insert are outlined in a lighter violet with a soft glow. **App icon**: a UF8 screen
  (`assets/SSLBridge.icns`, `tools/make_icon.py`).
- v0.28.4: v0.28.3's links undone: Cubase didn't load its scripts through them. The scripts are
  copied into Cubase's folder again, and a link v0.28.3 left there becomes a real folder (run
  `./setup.sh` once). The `cubase/Live/` folder v0.28.3 made can be deleted.
- v0.28.3: **No more "macOS didn't let the app update the Cubase scripts".** The app wrote the
  scripts into Documents, which macOS doesn't let apps opened from Finder do, so every update
  warned. `./setup.sh` now links Cubase's three script folders to `cubase/Live/` in the bridge
  folder (once, from Terminal); the app writes the scripts there from then on. Run
  `./setup.sh` once after this update.
- v0.28.2: Mixer: **picking an insert on the UF8** (the slot keys, or opening its window in
  Cubase) now shows it on its track's strip in the Mixer too. A **transport display** in the
  bar after the page tabs: Cubase's time as the UF1 shows it, with rewind, forward, stop, play,
  record, cycle and click lit as on the UF1. The "UF8 PLUGIN on / off" note is gone, and so is
  the plug-in loading test (its button, its log files and the script's test, SysEx 24 and
  56 / 57 / 59), now that loading and removing work.
- v0.28.1: **Refactor, no change in behaviour.** `uf8.py` (1,141 lines) is split into
  `uf8.py` (state, input, Cubase's MIDI, the tick: about 600 lines), `uf8_paint.py`, `uf8_layer3.py`,
  `uf8_banks.py`, `uf8_device.py` and `uf8_common.py`; every method is unchanged. `mirror.js`
  and `mapping.js` are now built from parts (`bridge/ui/web/src/`, one per section, the
  largest 320 lines) by `tools/build_scripts.py`, as the Cubase scripts are; the tests check
  the built files are up to date. Every page draws exactly as before.
- v0.28.0 (quality build): **Security**: the app and the bridge's mirror server now refuse
  changes from other web sites (any page open in a browser could reach them before: load or
  remove plug-ins in Cubase, start or stop recording or the bridge, rewrite keys and maps),
  refuse requests addressed to a DNS name (DNS rebinding), no longer let other sites read the
  state (CORS limited to local pages), cap request sizes, and keep the Mixer's numbers in
  range; a stricter check for paths outside the web folder; shortcut sequences capped at 64
  steps. **Privacy**: the shared library no longer records the track a plug-in was scanned
  on. **Robustness**: every JSON file is saved through one helper with its own temporary
  file, so two saves at once can't corrupt each other; dead code removed; the cycle and
  metronome icons shared between pages. **Tests**: 103 → 112, coverage of the web servers,
  the security checks, the UC1 surface and the shortcut parser (54% → 61% of the bridge).
  **Mixer**: an empty strip no longer says "No inserts" twice. Plug-in scans from the
  installed copy added (Melodyne).
- v0.27.2: Key Mapping draws the UF1 as the Controllers page does: dark square keys with each
  key's colour on its icon (or a bar under keys without one), larger icons, the pots' rings,
  the fader with its scale and cap, the NAV ring and the jog wheel's dimple. New cycle and
  metronome icons on both pages.
- v0.27.1: Key Mapping: SOFT 1–5 on the UF8 switch the soft-key bank shown; the bank's labels
  and colours are drawn on the UF8's screens and soft keys (click one to edit it); the UF1 shows
  the USER mode's key labels and V-Pot names on its screen. The UF1 drawing matches the
  Controllers page (flat lit keys, the four V-Pots under the screen, LAYER and the automation
  labels). Instruments: **Quick Controls** now means the faders and V-Pots both hold the
  track's Quick Controls, on the UF8 and on the page; the page's parameters are kept for when
  you switch back to Parameters.
- v0.27.0: **UF1 USER 1–3 reworked**: each mode now has **eight V-Pots** (two pages of four,
  5-8 flips the page) and **four keys**, in place of five banks of keys. Map the V-Pots to
  anything in Cubase's MIDI Remote Mapping Assistant; the UF1's screen shows what each one is
  mapped to and its value. Key Mapping lists the eight V-Pots per mode (mapped or free) and
  takes your own short names. Bank 1's keys carry over. **Follow the controller** on Key
  Mapping, Instruments and MIDI CC: touch a fader, turn a V-Pot or press a key and the page
  picks it (SOFT 1–5 pick the Instruments page); a tick box beside the title turns it off.
- v0.26.2: Mixer: a removed plug-in goes, and a picked one shows in its slot (pulsing, "Loading
  …"), at once, until Cubase confirms; the second click on × no longer waits out the 3 s it
  allows for it; after a load or removal the bridge re-reads the strips ~8 times a second for a
  few seconds. The plug-in browser's search box is taller (it was squeezed by the list, and
  macOS drew it as its small search field).
- v0.26.1: The mapping pages put the controller on the left with its editing panel right beside
  it (not at the far edge of a wide window). Key Mapping's soft-key banks / USER keys and
  colours moved into that panel, a key a row. Mixer: the plug-in info comes at once after
  Cubase reloads its scripts (the bridge kept thinking the feed was on, so a fresh script never
  heard the page was open: it's now told again every 3 s, and at once when the script starts).
  Fixed: a repaint after a bridge restart could stop part-way (a forgotten message left in the
  scripts' resend list).
- v0.26.0: **DAW Control > Key Mapping** replaces Keys and Soft keys: one page per controller
  (UF8 / UF1 beside the title) with the key colours and commands and, under the drawing, the
  UF8's soft-key banks or the UF1's USER keys; the UF8 is drawn as on Instruments. **UF1 USER 1,
  USER 2, USER 3** (MODE + key 2, 3, 4), five banks of four keys each. The Instruments and MIDI
  CC drawings light the **LAYER key you set** for them and show your **tracks' colours**; page
  buttons and switches sit beside the titles instead of far right. Mixer: **× removes** an
  insert (asks once), a plug-in with no scan is **scanned and auto-mapped**, the "Map on the
  Plugins page" link opens that plug-in, a **taller search box**, a VU over each compressor's
  dynamics (dimmed and unprinted without gain reduction) and the EQ curve over the EQ, pan
  without its label, SOLO / CUT / SEL and the fader cap as on the Controllers page, black gate
  knobs. Fixed: the UF8 showed the combined panner's text (e.g. "C +100") after switching to a
  balance panner until the V-Pot moved; the UF1's EQ keys didn't come back after USER mode
  until another track was selected.
- v0.25.0: **Add and replace insert plug-ins from the Mixer** (Cubase 15.0.20+: its Plugin
  Manager): click an empty slot box, an Empty row or ⇄ on the shown insert; a browser like the
  command browser finds the plug-in (your names, words in any order, kinds, Recently used),
  from your scans and VST3 folders or **Cubase's own list** (Read Cubase's list). A **Plug-in
  loading test** in the Mixer's bar reads a slot and Cubase's collections, loads and clears,
  and saves its log in `probes/` for checking what this Cubase allows. New SysEx 0x24–0x26 to
  the UF8 script, 0x56–0x5D from it. Not yet tried in Cubase.
- v0.24.4: Mixer: strips back to 150 px wide (they no longer stretch); the fader area is taller
  and **resizable** from the grip on its top edge, every strip together (double-click: default),
  remembered by the app.
- v0.24.3: Mixer: values show at most **two decimals**; **SOLO / CUT / SEL down the left of the
  fader** as on the UF8, with a smaller dB readout under them at the fader's foot; pan's label
  and value beside its V-Pot; a 3 px margin round the strips; **Insert list**
  (key I) brings back the full list as a view; a section the plug-in switches off (**DYN IN /
  EQ IN**) folds by itself and opens again when switched on; scrolling the knobs survives
  value changes.
- v0.24.2: Mixer: the inserts are **eight slot boxes** in the plug-ins' colours (the shown one
  outlined in purple) and one row for the shown insert with its power button; the per-row
  gain-reduction ladders are gone (the fader's meter and the LCD's dots stay), so the strips
  are narrower (150 px) and closer together; the strips fill the window and the **bottom
  section always shows**, the knobs scroll; **Dynamics / EQ** fold on every strip from the bar,
  a section's heading or keys D and E (set your own under Keys); plug-in names are cut off,
  never wrapped.
- v0.24.1: Mixer: inserts show the **name you gave the plug-in**; the UF8's **PLUGIN key** picks
  what the strips show (on: the plug-in's controls; off: the **sends, up to eight**); the sends
  above pan are gone; **at most three controls a row** plus the gain-reduction meter (switches
  in their own row, DYN IN and EQ IN in the headings); the **gain-reduction VU** is on a dark
  screen like the EQ curve; the strips use the panel's grey gradient with the hardware's **dark
  strip panel** under pan, the keys and the fader. Controller drawings on every page: the
  **UC1** has its name printed and its CHANNEL knob and screen area as dark as its meters; the
  **UF1's channel strip** and the **UF8's eight strips** sit on the same dark panel; the UF8, UF1
  and UC1 names are printed clearly. New SysEx 0x55 (PLUGIN mode) and sends 3–8 on 0x50 / 0x53.
- v0.24.0: A **Mixer** page in the app: the UF8's eight strips as SSL channel strips. Each has
  the UF8's screen, the insert list (only as many rows as the fullest track uses; click to
  show a plug-in, power button to bypass), the shown plug-in's controls in SSL 360°'s channel
  strip layout (dynamics, then EQ; other plug-ins through their UC1 map, so compressors and
  EQs land on the same knobs), an EQ curve or a gain-reduction VU above them, sends and pan
  V-Pots, SOLO / CUT / SEL, and the fader with its meter and an inverted gain-reduction meter.
  Knobs, switches, V-Pots and the fader can be moved from the page. Gain reduction shows for
  SSL's plug-ins only. New SysEx: 0x50–0x54 from the UF8 script, 0x1C–0x1F to it.
- v0.23.1: A **command browser** for every Cubase command: read from Cubase's own Key Commands
  file (all 2,400-odd commands, with your keys and macros), searched by words or key, browsed
  by category, with Suggested and Recently used; it replaces the two text boxes. A **medium-dark
  theme** with larger buttons, menus and text boxes and a little shadow. The DAW Control tab
  you're on has a purple frame. On the Controllers bar, **View** holds the controllers' order and
  Hide this bar, and only Start or Stop shows. Fixed command names that Cubase doesn't have:
  Punch In is Auto Punch In, To Start / To End are Return to Zero / Goto End, the Pool is under
  Project, Add Track is AddTrack > OpenDialog, Quantize is under MIDI.
- v0.23.0: The app is now organised as **Controllers**, **DAW Control** (tabs Keys, Soft keys,
  Plugins), **Instruments** and **MIDI CC**. **Layers** on the Controllers bar sets which UF8
  LAYER key holds DAW Control, Instruments and MIDI CC, each on one key (`layers`). On the
  DAW Control layer, SOFT 1–5 pick one of five **soft-key banks** for the keys above the
  strips (again, or V-POT, to leave): each key a label, colour and command, with SHIFT; the
  starting banks are Edit, Windows, Markers and Channel strip, and one to fill
  (`surfaces.uf8.banks`). A bank can be the **channel strip across the strips**: one control
  of every track's channel strip or bus compressor on the V-Pots, the keys above the strips
  pick it, PAGE ◀ ▶ the page, SHIFT + key bypasses that strip's plug-in. The UF1's USER keys
  can now carry Cubase commands and SHIFT commands too, edited in the same tab. Opening a
  channel strip, EQ or compressor from the UF8 (or SHIFT + PLUGIN) puts its **UC1 controls on
  the V-Pots in pages** picked with the keys above the strips; the Plugins page shows those
  pages for each plug-in. SSL's plug-in maps moved to `cubase/shared/ssl_plugin_maps.js`.
- v0.22.0: Your own UF8 and UF1 key colours and commands, on a new **Keys** page in the app
  (saved in settings.json, `surfaces`). Every lamp colour can be changed (per key, or per
  group such as the insert-slot colours on the SEND keys) and reaches the controllers within
  seconds: the bridge swaps the colour on the way to the lamp. The keys that fired a fixed
  command (UF8 TOUCH, LATCH, TRIM, QUICK 2 / 3, zoom pad, footswitches; UF1 marker arrows,
  keys 1 / 2, NAV cross) and the UF1 jog modes can each do their own job, any Cubase command
  or a keyboard shortcut, with a separate SHIFT command. Shortcuts are sent by the bridge at
  once; Cubase commands are written into the installed scripts (`tools/install_scripts.py`,
  used by setup.sh and the app's Start) and need a script reload in Cubase.
- v0.21.0: First public release. The README is written for anyone setting it up; the version
  history is here; MIT licence. The plug-in library ships as `library/plugins/` only (raw
  scans list a project's tracks and stay on your machine); `tools/build_library.py` now adds
  scans in `library/scans/` to the shipped library instead of rebuilding it from scratch.
- v0.20.3: Export video could stall at the end and never write the file: frames are now drawn
  to a folder and encoded in one go afterwards, the progress shows while it runs (drawing, then
  encoding), Cancel stops it, and if ffmpeg fails its message shows (the whole run is in
  sessions/.export.log).
- v0.20.2: Session video exports use your installed Google Chrome or Edge, so
  `./setup.sh demo` no longer downloads Chromium when one is there (the download failed with
  "connect EBADF" on some networks); without them it retries the download over IPv4.
- v0.20.1: Omnisphere 3 on LAYER 2 maps to part 1's Global controls (filter, envelopes,
  vibrato, unison, Ambience, Tone, limiter) instead of Quick Controls. An instance without
  those controls named, or any instrument whose map names controls the instance doesn't
  have, falls back to Quick Controls. The library keeps the scan with the named controls
  when a newer scan of the same plug-in has lost most of them.
- v0.20.0: Recording demos: Record / Sessions on the Controllers page record what the
  controllers do (in the bridge, so the window can be closed), play it back with a
  transport bar, and export it to video; tools/demo_compose.py lines that video up with a
  Cubase screen recording by their start times (overlay, stack or picture in picture).
  `./setup.sh demo` installs what export needs.
- v0.19.8: MIDI CC page: every suggested profile is there from the start, and each profile
  has its own button (the one in use in purple) instead of the two menus. A suggested
  profile is saved into settings.json the first time you pick or edit it.
- v0.19.7: MIDI CC layer: the Spitfire profile's V-Pots set the mic / mix levels, at the CCs
  Spitfire's own player gives them (BBC SO, Abbey Road One / Two, Originals ...): Close 24,
  Tree 25, Outriggers 26, Ambient 27, Mix 1 22 and Mix 2 23 (BBC SO Pro), Variation 20, Pan 10.
  Settings saved before this get them while that profile's V-Pots were never set; a choice
  you make on the page stays (even all empty). New suggested profile "Spitfire (Kontakt)"
  for the Kontakt libraries: Close 22, Tree 23, Ambient 24, Outrigger 25. Other players
  (SINE, Cinematic Studio ...) have no default mic CCs: give a V-Pot a CC here, then
  right-click the mic fader in the player > learn. A V-Pot starts at the middle (64) when the
  bridge starts; it can't read the mic's real level, so the first turn moves it from there.
- v0.19.6: The UC1 drawings (Controllers and Plugins pages) had the two filter knobs the
  wrong way round: LPF is on top, HPF below. Only the drawing was wrong: the knobs' numbers,
  the UC1 itself and every plug-in's map already had LPF and HPF right, so each plug-in's
  filters now show under the right knob. The Controllers page's UC1 gets its missing labels
  (LPF, HPF, and BELL on the HF and LF bell keys, also on Plugins).
- v0.19.5: Plugins: the UC1 labels are back to ordinary lettering (still green and larger);
  the plug-in's name on the UF1 screen is in 14-segment lettering instead (DSEG, SIL Open
  Font License), where the UF1 shows its timecode.
- v0.19.4: Instruments and Plugins always open one: the one you had open last on that page
  (kept between visits and restarts), else the first in the list as sorted, scrolled into
  view. On Plugins, what each UC1 knob and key controls is printed larger, straight on the
  panel in the UF1's timecode / EQ green (orange = yours) instead of white on black.
- v0.19.3: MIDI CC page: switching profiles worked once only (until you left the page and
  came back), and CC changes made after the first save were lost the same way. Each save
  swapped the page's data for a new copy the controls on screen didn't point to.
- v0.19.2: "Select in the Project window" moves from the CHANNEL push to the AUTO key under
  SELECTION MODE (it lights while it runs); the CHANNEL push is track select again. The
  UF8, UC1 and UF1 on the Instruments, Plugins and MIDI CC pages print their labels as the
  Controllers page does: every panel label one size (the same on all three controllers,
  scaled to their real depth), labels under keys the same gap below them, no text smaller
  than the Controllers page allows, and BUS / COMP on two lines.
- v0.19.1: Push CHANNEL (select in the Project window) worked only when the Project
  window had another track selected: Cubase ignores deselecting the only selected
  channel, so nothing changed for it to follow. It now steps the selection to the
  neighbouring channel (right, or left on the last one) and back, with Sync Selection on.
- v0.19.0: App layout. The bar is the same on every page, with the page you're on in
  white on purple and the bridge light on the right. The Instruments and Plugins lists
  get filter chips with counts (Instruments: Yours, Quick Controls, Not scanned;
  Plugins: CS, BC, EQ, Yours, Not on UC1, Not scanned), a sort (name, maker, recently
  scanned, most controls) and grouping by maker; each page remembers its choice. The
  controller drawings stay as they were but grow to fill the window (to its width or
  height, whichever runs out first), and on Plugins the UC1 and the UF1 sit side by side
  when there's room.
- v0.18.3: Push CHANNEL (select in the Project window) now deselects and selects in
  separate steps, and logs each step to the bridge log ("UF8 script: select in
  project: ..."), to find out where Cubase stops.
- v0.18.2: "Select in the Project window" moves from the top soft keys to pushing
  the CHANNEL encoder (track select): on the soft keys it stopped the instrument
  window from following the selection. Window following is paused while it runs.
- v0.18.1: A top soft key also selects its track in the Project window when the
  Project and MixConsole selections aren't synced (Cubase's *Sync Selection …*
  key command, pressed on and off around a reselect). Untested in Cubase.
- v0.18.0: Many more effects on the UC1 (ideas from Rea-Sixty's FX Learn). Names
  are tidied before matching when the plug-in's own name doesn't fit
  (`HiMidGain` → high mid gain, `L Thresh` → threshold, *Main Input Gain*, *EQ
  Band LF 1*, *Recovery* / *Time Constant* = release), and a name as the plug-in
  has it always wins. Numbered EQ bands go by position: the bands switched on
  (On/Off, State, Active, Bypass), bands 1–4 on a big EQ that doesn't say, never a
  compressor's side-chain EQ. Gates and expanders use the gate section, limiters the
  bus compressor; anything else gets input / output (record / repro level on tape)
  and its polarity on the Ø key. Of your 173 effects, 16 are left with nothing for
  the UC1 (meters, pitch, M/S, modulation), down from 73. Also fixed: SSL X-DynEQ
  and X-EQ 2 had HF / HMF on bands 23 / 24, which are off by default; the app's
  automatic maps now see control values, as the UC1 does.
- v0.17.3: The Controllers view draws the faders at the bottom before the bridge is
  started (they were stuck above their slots). Scans that end each line in
  `steps=N` (the scanner's newer format) are read correctly again: their titles had
  the value stuck on ("Bypass | Off"), so SSL 4K E / G lost their exact UC1 maps;
  starting maps worked out from such scans are redone once. 48 new scans and your
  links built in (264 plug-ins: 90 instruments, 173 effects).
- v0.17.2: **MIDI CC only** instruments: off the Instruments list, listed on the
  MIDI CC page, and LAYER 2 hands them to LAYER 3 on the UF8 (Spitfire Audio, Crow
  Hill, Opus and SINE Player built in; rules per plug-in or per maker). Five
  suggested CC profiles from your Kontakt libraries' manuals.
- v0.17.1: A scan made after the build gets its automatic starting map in the app
  (and the UF8 its suggested V-Pots and soft keys) within seconds, worked out by the
  Cubase scripts' own engine in the app's page (`autofill.js`,
  `services/plugin_auto.py`). The build uses the same engine
  (`tools/auto_defaults.js`). Importing the installed copy merges its settings with
  the built-in ones.
- v0.17.0: The mapping pages are drawn as the controllers, to scale (the mirror's
  measurements): Instruments and MIDI CC on a UF8 whose strip screens show the
  labels as the UF8 will, Plugins on a UC1 with the UF1's big screen for the EQ
  preview (`bridge/ui/web/faces.js`).
- v0.16.2: De-duping: installed plug-ins now find their scans by name without
  versions or maker's words (Arturia "… V", Roland Cloud without "Roland", Reason
  Rack Plugin, VCV Rack 2, UVIWorkstation, bx_oberhausen, _prometheus), never on a
  plain word alone; one entry per plug-in across both VST3 folders; **It's the
  scanned…** links the rest by hand. Builds now start from the installed copy's
  scans and settings (`tools/import_installed.py`, `library/baseline/`).
- v0.16.1: The MIDI CC page uses the full width again. Instruments and plug-ins can be filed
  under the right page by hand (Move to Instruments / Plugins, It's an instrument / effect);
  installed bundles that don't say what they are are listed on both pages until you do.
  Installed plug-ins are matched to scans by every name a scan saw and without version
  numbers, so Arturia's "Mini V3" is no longer "not scanned". 25 new scans in the library
  (66 instruments now, including Virus TI / B (OsTIrus, Osirus), CMI, CZ, DX7, Matrix-12,
  Prophet VS, Synclavier, microQ, Q, MW II/XT, SD-1 (SoniqVX), TRITON, UVI Workstation).
- v0.16.0: The app has four sections: Controllers, Instruments, **Plugins** and **MIDI CC**.
  Plugins sets, for each insert plug-in, what goes on the UC1 (every knob and key, and which
  section it belongs to) and how the UF1 draws it as an EQ (automatic, your own bands, or
  not at all), next to what the controllers work out by themselves; saved in `maps.json`,
  which the bridge now re-reads when it changes and also sends to the UF1. Lists show each
  plug-in's own name; you can give it your own. **Rescan VST3 folders** lists installed
  plug-ins that have no scan yet.
- v0.15.0: Instrument mapping. LAYER 2 puts each page's parameters on the faders by default
  (what the V-Pots had before), and the V-Pots and the soft keys above the screens get their
  own: V-Pots any control, soft keys On / Off switches. FLIP does nothing on LAYER 2 and 3.
  The app has a new page, **Instruments**, to set all of it for each instrument plug-in:
  five pages x 8 faders, 8 V-Pots and 8 soft keys, with labels, from the plug-in's own
  parameter list. The 81 scans you sent are now part of the bridge (`library/`): 52
  instruments start from the v0.14 fader layout plus suggested V-Pots and switches. Maps
  save to `instrument_maps.json` and reach the UF8 within a second. LAYER 3's V-Pots and soft
  keys can have their own CCs (Instruments › MIDI CC layer). Instruments kept on Quick
  Controls have them on the faders; with no V-Pots mapped on a page, on the V-Pots too.
- v0.14.1: The three Cubase scripts are kept in parts under `cubase/src/` (10–18 files each,
  one per area: device, mapping, strips, plug-in mode, combined panner, learn mode ...) and
  joined by `tools/build_scripts.py` into the files Cubase loads, which come out exactly as
  before. The shared plug-in role engine goes in through the same tool, which replaces
  `tools/inline_shared.py`. `tests/run.py` also checks that the built scripts match their parts.
- v0.14.0: Reorganised, no change in behaviour. The bridge's modules are in folders (core,
  protocol, surfaces, services, ui; see Files); `ssl_bridge.py` and `app.py` stay where they
  were, so the background agent and the app need no reinstall. Every SysEx between the bridge
  and the Cubase scripts is in one table (`bridge/protocol/commands.py`, written out to
  `docs/cubase-protocol.md`). Reading a UF8 fader under the hand is its own module
  (`protocol/uf8_fader.py`). The tests are in the project: `python3 tests/run.py` (see Tests).
  Run `./setup.sh` after unzipping: it removes the old copies of the moved files.
- v0.13.0: Idle dimming. After `dim_minutes` (5) without a hand on any control, all three
  surfaces drop to the dark brightness step; the next touch brightens them and does its job.
  After `sleep_minutes` (30) they go off; the press or turn that wakes them is dropped with
  its release, as in Rea-Sixty (a fader touch still works). Only a hand counts now (keys,
  encoders, fader touch and moves under the hand), not frames the firmware sends on its own;
  a running Cubase transport keeps everything lit. Brightness changes go out ahead of the
  queue. The app's bar shows "dimmed" / "asleep"; the mirror itself stays lit for recordings.
- v0.12.10: Fader feel, after Rea-Sixty's fader handling. A touch now lets the motor go
  ahead of everything else queued for the controller (it used to wait behind meter and
  display frames, so the motor fought the first move). The UF8 reads both position
  streams, measures the readback offset at the grab (no jump on touch) and echoes the hand's
  position to the firmware with bit 7 set, so its motor target follows the hand. On release
  the motor goes back to where the hand left the fader, not to the value from before the
  touch (Cubase doesn't echo a value back to the surface that sent it); late echoes from
  Cubase while a fader is held are ignored; the release is debounced 150 ms so a bouncing
  touch sensor doesn't re-engage the motor under the finger; repaints and layer changes
  never drive a held fader. Same on the UF1.
- v0.12.9: LAYER 2 leaves the mixer off the UF8's strips: faders rest at the bottom
  (FLIP puts the synth controls on them), SOLO / CUT / SEL are dark and do nothing;
  LAYER 1 brings the faders and lamps back.
- v0.12.8: TRIM opens / closes the selected track's instrument window through Cubase
  itself (no keystroke, so no Accessibility permission needed: it had stopped working
  when the bridge ran from the SSL Bridge app). UF8 level and gain-reduction meters
  on LAYER 1 only. Mirror: seven-segment UF1 timecode and UC1 channel number.
- v0.12.7: UF8 strips keep their own track colours when a plug-in window follows the
  selection (only plug-in / synth / Quick Control views on the V-Pots colour every
  screen). UC1: the bus compressor's name no longer stays grey after a readout. Mirror:
  knob pointers show the value (none on the encoders and jog wheel), larger UC1 lamps.
- v0.12.6: UC1 BUS COMP encoder (the small knob by the screen) steps through the
  project's SSL bus compressors: the bus compressor knobs, IN key and GR meter stay on
  the chosen one while the channel strip follows the selected track; turn back to
  SELECTED to follow the selection again. Mirror: one label size everywhere, the
  same key-to-label gap, LAYER / SCRUB in line with BANK, a full-size infinity mark.
- v0.12.5: mirror: UF1 timecode right-aligned, timecode and EQ graph in the
  hardware's yellow-green; larger smallest text; smaller track names; the UF1's
  channel screen laid out as the UF8's.
- v0.12.4: the mirror's UF1 large display follows SSL's Channel Strip Mode layout:
  timecode, CHANNEL / SOFT KEYS / FINE CTRL fields round a framed EQ graph, the four
  V-Pot parameters (name + value) with their bars.
- v0.12.3: the mirror follows the real panels: layouts measured from SSL's user
  guide drawings, each unit to scale (431 / 205 / 300 mm wide, 266 mm deep), the
  UF8 and UF1 screens laid out as SSL's LCD diagrams (the UF8 V-Pot readout is
  a bar on the screen, as on the hardware), the UC1's meters and needle in place.
- v0.12.2: setup and the app say so when the bridge folder is in Downloads,
  Documents or Desktop (macOS keeps apps opened from Finder out of those).
- v0.12.1: the SSL Bridge app says why when it can't start (a dialog, and
  ~/Library/Logs/SSL-Bridge-App.log).
- v0.12.0: the SSL Bridge app: Start / Stop, updates Cubase's scripts on Start
  when they changed, and an on-screen mirror of the UF8, UF1 and UC1 for
  screen-recorded demos (reorderable; held keys and turned knobs show).
- v0.11.21: LAYER 2 (synths) shows no fader dB readout. FLIP on LAYER 2 puts the
  synth controls (or Quick Controls) on the faders too: motors follow, the readout
  shows the value; FLIP again or LAYER 1 gives the faders back to volume.
- v0.11.20: input channels are off the UF8 too (Cubase hands them over among the
  tracks). LAYER 2 (synths) hides the channel type, SSL plug-in label and track
  number, as LAYER 3 does. UF1 keys 1 and 2 light amber while their zone is open
  (followed from the presses; SHIFT + key corrects the lamp without the command).
- v0.11.19: the Stereo Out (output channels) is off the UF8; the bank starts at
  track 1. MASTER on the UF1 has it.
- v0.11.18: track numbers match Cubase's (they were one too high); the Stereo
  Out and other output channels carry none.
- v0.11.17: input channels are grey (SSL's "White" cell; Cubase gives them no
  colour) and carry no number, on the UF8 and the UF1. Every other strip's
  number sits in the highlighted cell all the time. Light grey or white track
  colours show as SSL's White instead of an unlit bar. The UF1's channel SOFT
  key has no label.
- v0.11.16: the colour bar names each channel's type (AUDIO, INST, BUS, FX, INPUT,
  OUTPUT), on the UF8 before the SSL plug-in ("AUDIO 4K E"). The UF8 banks over
  input and output channels too. UF1 MASTER: no OUT label; SHIFT + SEL makes
  the selected channel MASTER (a mix bus), SHIFT + SEL in MASTER goes back to
  the main output.
- v0.11.15: the UF8's combined-panner line is laid out like the UF1's: "Pan" on
  the left and the edges on the right (just "Pan" at full width); in width mode
  "Width" and the percentage, with a single ring segment from 0% (left) to
  100% (right). Each UF8 strip shows its mixer channel number in the colour bar.
  The UF1's channel SOFT key is labelled INST (SSL's leftover "BYPASS" is gone).
- v0.11.14: the UF1's pot and the selected track's UF8 V-Pot work alike on a
  Stereo Combined Panner and mirror each other: turn moves the image, push
  toggles width (on both), SHIFT + push = centre and full width. The text is
  numbers only (-30 +50, -30 C, C +20), and nothing at full width.
- v0.11.13: combined-panner text on the UF8 reads each edge as side + signed
  amount (L-30 R+50, L-30 C, C R+20, R+10 R+40), centred on the strip's long
  line; SHIFT + V-Pot push resets to centre and full width. While the UF8 is
  in PAN mode, the UF1's pot sets the selected track's width (Width 60%, bar);
  SHIFT + pot push = full width.
- v0.11.12: combined-panner width mode fills the V-Pot ring from the left as
  far as the width (100% = full ring); position mode keeps the dot at the
  image's centre. (v0.11.10's ring probe found the UF8's ring styles: dot,
  fill from the left, fill from the right, fill from the centre; none can draw
  a band mid-way. The probe option is gone again.)
- v0.11.11: SHIFT (UF1) + CHANNEL encoder steps through the project window's
  track list (disabled and hidden tracks too), the old way; without SHIFT it
  steps the UF8's mixer channels.
- v0.11.10: the CHANNEL encoder (Track mode) reaches the script as SysEx from
  the bridge, and the script finds the selected strip by the track's name too
  (it did nothing in v0.11.7). Combined-panner text is centred. CHANNEL, NAV,
  NUDGE and FOCUS: LATCH's purple when on, dim white when off; the UF1's CYCLE
  dim white when off. `./run.sh --probe-rings`: an experiment that steps the
  V-Pot ring styles, to look for one that can draw a stereo width.
- v0.11.9: the UF1 meter above the fader has peak hold: a mark at the highest
  recent level, held 2 s, then falling. (v0.11.8's meter probe found it; it
  also showed the meter colours are fixed in the firmware. The probe option
  is gone again.)
- v0.11.7: the CHANNEL encoder moved the transport cursor (Track mode had
  no bindings left, so Cubase fell through to NAV): fixed. PAN on Stereo
  Combined Panner tracks moves the image / sets the width (push). CLICK is
  dim white when off, amber when on. The UF8 parameter readout no longer
  leaves "BYPASS" behind.
- v0.11.6: a second copy of the bridge (e.g. ./run.sh while the background
  agent runs) now refuses to start and says so, instead of both fighting over
  the controllers (the UF8 then fails with "Pipe error"). The log names SSL 360
  / SSL360Core when they are running, and explains a refused start-up.
- v0.11.5: turning a UC1 knob shows the control on its track's UF8 strip, as
  SSL's Plug-in Mixer does: the name in the parameter zone and name + value on
  the value line, for 3 s. The UF1 has SSL's channel meter above the fader:
  the shown strip's level, and the SSL channel strip's COMP and GATE gain
  reduction.
- v0.11.4: UF8 strips look more like SSL's Plug-in Mixer: the strip-type
  label shows the track's SSL plug-in (4K E, CS 2, BC 2), and the meter's input
  side shows the SSL strip's own input level (output = Cubase's level). Meters
  on the UF8 and UC1 no longer freeze when Cubase stops sending levels
  (transport stopped): a level not refreshed for 0.3 s falls away at ~28 dB/s.
  The UF1 clock is calmer while the transport runs: ticks (or milliseconds)
  show 0 and it redraws at most ~12 times a second; the exact time appears
  when it stops. CLICK on the UF1 is amber.
- v0.11.3: the CHANNEL encoder steps through the UF8's mixer channels, so it
  no longer skips a bank where the project window holds tracks the MixConsole
  hides. LATCH keeps the track selected after disabling / enabling it, and
  enabling an instrument track opens its instrument window. Untested in
  Cubase: selecting a strip from the script, and the track's "On" parameter
  (tag 4119) as its enabled state.
- v0.11.2: LATCH disables / enables the selected track, TRIM sends the `\`
  key (open / close instrument).
- v0.11.1: UF8 strip meters read low: Cubase's meter value is linear
  amplitude and was drawn as if it were a level scale (-18 dB lit 4 of 31
  steps). Now converted to dB and drawn on SSL's -55..0 dB scale, as SSL 360
  does.
- v0.11.0: **UC1 centre panel** with SSL 360's menus for SSL channel strips:
  EXTENDED FUNCTIONS (BACK), ROUTING, PRESETS (SSL's own library, loaded by
  the plug-in itself over the SSL 360 Core connection), TRANSPORT (encoder
  push), and 360 / magnifier open the plug-in windows. HQ and A/B are
  switched over the same connection. **UF1 USER mode** (MODE key 4): five
  banks of four user keys, assignable in Cubase's Mapping Assistant and/or as
  keyboard shortcuts in `settings.json`. A compressor's side-chain EQ (Pulsar
  VM-Comp) is no longer taken for the track's EQ. `settings.json` gains any
  new sections on start, keeping your values. Untested on hardware: the menu
  screens (decoded by Rea-Sixty against SSL 360), preset loading in Cubase,
  HQ / A/B, and shortcut timing.
- v0.10.24: the "SSL plug-in meters: N connected" summary is logged only when
  the set of plug-ins changes (it repeated every 30 s); SSL plug-ins of a type
  the bridge doesn't use are named as such in the log.
- v0.10.23: the UF8 starts with PLUG-IN on (SEND keys = insert slots) and
  CHANNEL off (windows don't follow the selection until you switch it on).
- v0.10.22: bypassing or deactivating a plug-in with the mouse now shows on
  the UF1 EQ keys and the UF8 PLUG-IN slot keys within a fraction of a second
  (Cubase doesn't always tell the scripts, so the bridge asks them to look).
  A deactivated plug-in's slot key is dim, like a bypassed one.
- v0.10.21: more from SSL's own plug-ins. Each UF8 strip's COMP and GATE
  rows show its track's SSL channel strip; the UC1's bus-comp needle shows an
  SSL bus compressor's own gain reduction; the UC1's input meter shows the
  SSL strip's input level (it had nothing before). The UF8 highlights the
  selected strip on its screens. After an SSL plug-in has streamed for 5 s
  the log lists its meter values once, to check the scale.
- v0.10.20: on a track change the UF1 EQ keys go to slots 1-4, or to 5-8
  when only those hold EQs.
- v0.10.19: UF1 EQ keys are insert slots 1-4, and 5-8 with the 5-8 key.
  Lamps: dark no EQ, dim white bypassed, dim green active, bright green the
  selected one.
- v0.10.18: pressing an EQ key on the UF1 (EQ mode) also moves the UC1 to
  that EQ, so the knobs, the graph and the open window are the same plug-in.
- v0.10.17: the UC1's channel-strip COMP and GATE meters work with SSL's
  own strips (4K B / E / G, Channel Strip 2). Cubase can't give scripts a
  plug-in's gain reduction, but SSL's plug-ins send it to SSL 360 Core over
  the network; the bridge now stands in for SSL 360 Core (port of Rea-Sixty's
  impersonator), so they send it to the bridge. The meters follow the
  selected track's strip, matched by track name. Other plug-ins' meters stay
  dark. SSL 360 must be quit (as before). The log says "SSL plug-in meters:
  4K E on 'Kick' is streaming" when it works.
- v0.10.16: the EQ graph and EQ mode know 25 more EQs, from the scans of
  your VST3 folder: SSL 4K G, Native X-EQ 2, Channel Strip 2, Vocalstrip 2,
  Guitarstrip, autoEQ, Fusion Violet; Slate VM FG-N / FG-S / FG-A / CS-EQ,
  Inf EQ, AirEQ Air / Earth; bx_console Focusrite SC, bx_digital V3 and V3
  mix; Harrison 32Classic, MPC, Legacy EQ, Mastering EQ; Lindell 80 Channel,
  Focusrite Red 2, Eiosis AirEQ, elysia niveau (as a tilt); Cubase's
  Frequency and StudioEQ. WesAudio _prometheus is Pultec-style: a key, no
  graph. Reverbs and room plug-ins with an EQ section are left out.
- v0.10.15: UF1 MODE menu (hold MODE) and EQ mode: the soft keys above
  the screen are the track's EQ inserts, named on screen. This replaces the
  EQ in / out and EQ window keys.
- v0.10.14: the UF1's fader and pot flip with the UF8's FLIP.
- v0.10.13: the UF8 soft keys above the strips only open instruments
  (SHIFT: Channel Settings). UF1 key 1 yellow-green; keys 3 and 4 have no
  job. The UF1 strip's soft key works like the selected track's UF8 soft
  key; UF1 SOLO / CUT dim white, yellow / red when on.
- v0.10.12: jobs for the soft keys. UF8 keys above the strips open that
  track's instrument (or Channel Settings); QUICK 2 Undo / Redo, QUICK 3
  Save / Save New Version. UF1 keys above the screen: EQ in / out, EQ
  window, Channel Settings, instrument. The Visibility Configuration keys
  are gone.
- v0.10.11: UF1 **FLIP** is the UF8's FLIP: pressing either flips the UF8,
  and the UF1's lamp shows the same state. The UF8's soft keys above the
  displays are dark (and switched off properly; one used to glow) until they
  get new jobs. The UC1 dynamics (gain reduction) meters stay dark: Cubase
  doesn't give scripts a plug-in's gain reduction, and of the scanned
  plug-ins only Steinberg's Limiter publishes it as a parameter.
- v0.10.10: before Cubase connects, the UF8 layer keys and the UF1 SOLO / CUT
  keys stay dark. The UF1's third display key is no longer lit; its LED id is
  also the EQ graph's colour, so if the graph ever goes blank, say so.
- v0.10.8: `./run.sh --trace-midi` logs every MIDI message between the bridge
  and Cubase in the Terminal (meters, time display and polls left out), e.g.
  `MIDI  UF8 Bridge  -> Cubase 91 22 7F` for a SEL press.
- v0.10.6: the EQ graph followed track changes but not knob moves: Cubase
  doesn't tell the UF1 script when an EQ knob moves. The bridge now asks the
  script to re-read the EQ about 7 times a second; it sends a new curve only
  when something changed.
- v0.10.6: UF1 SOLO / CUT / SEL lamps are switched on (frame FF 3B) before
  their colour is set, as Rea-Sixty does; they stayed dark without it.
- v0.10.5: the EQ graph showed once and then never changed. Each update is now
  followed by element 0x011d, the "commit" that ends SSL 360's screen cycle
  (SSL streams that cycle all the time; the bridge didn't). The Terminal prints
  "UF1: EQ graph redrawn N time(s) in the last 2 s" while it updates.
- v0.10.5: UF1 SOLO / CUT (and the fader and pan) live in the script's
  "Selected track" mode, which is now switched on explicitly at start-up.
  UF1 SEL and FLIP have no job yet: they stay dark.
- v0.10.4: the UC1 output meter reads Cubase's meter value as amplitude
  (1.0 = 0 dBFS) and converts it to dB; before, it was drawn as if already in
  dB and read low, more so at lower levels. For its first 30 s the script
  console shows "UC1 meter: raw peak ...". The UF8 meters are unchanged until
  this is confirmed. Note the UC1 meter shows the channel's meter (after the
  fader and every insert), not one plug-in's own output meter.
- v0.10.3: the bridge's MIDI ports keep the same identity between runs. macOS
  used to give them a new random ID at every start, so Cubase treated them as
  new ports and their settings ("Show in All MIDI Inputs") came back. After
  updating, untick it once more; from then on it should stick.
- v0.10.2, EQ graph still blank: the layout byte 0x011e is now 0x19 as SSL 360
  2.1.12 sends it (it was 0x18). To test the graph without Cubase, run `./run.sh --test --only uf1` (SSL 360 quit, as usual): the UF1
  should show an 80 Hz high-pass, a +6 dB low shelf and a 1 kHz bell sweeping
  up and down. If that moves, the display side works and the problem is in the
  script; if it stays blank, it's the display side.
- v0.10.2, instrument follow with SEL keys: after a SEL press, Cubase's
  "selected track" still points at the old track for a moment, so opening "its"
  instrument re-selected the old track (two SEL keys lit). The new track's
  instrument is now opened through its own UF8 strip when it's on the UF8;
  "selected track" is only used for tracks selected elsewhere (mouse, off the
  UF8). Each step is written to the MIDI Remote script console as "UF8
  instrument follow: ...".
- v0.10.1: the EQ graph was drawn in black. The graph's colour shares LED id
  0x03 with the UF1's display soft key 3, and the bridge painted that unused
  key dark. The key now carries the graph colour (white). When Cubase sends an
  EQ, the Terminal prints "UF1: EQ graph N band(s)" (or "off").
