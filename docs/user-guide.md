# User guide

Everything about setting up and using the SSL Cubase Bridge: the controllers, the app's pages and
the settings. For a first install, the [README's Quick start](../README.md#quick-start) is
shorter; when something doesn't work, see [Troubleshooting](troubleshooting.md).

## Before you start

- **SSL 360° must be fully quit, including the `SSL360Core` background
  process.** Only one program can own the controllers. To go back, stop the
  bridge (`./agent.sh uninstall`, or Ctrl-C in a Terminal) and open SSL 360°.
  The bridge changes nothing on the controllers.
- If SSL 360° starts at login, turn that off, or remove it from
  **System Settings › General › Login Items**. Otherwise it grabs the
  controllers first. The bridge keeps retrying and logs that the device is
  busy.
- The USB protocol comes from Rea-Sixty's notes and has been used on one set
  of UF8, UF1 and UC1 with SSL 360° 2.x firmware. Other firmware may differ.
- Talking to the hardware outside SSL's software may affect your warranty.

## Step 1: hardware self test (no Cubase)

```bash
./run.sh --test
```

The bridge opens whichever controllers are connected and paints demo content
on each, using the same code paths Cubase will use:

- **UF8:** names, colors, faders stepped left to right, and moving meters.
- **UC1:** "Lead Vocal" / "Drum Bus", "SELF TEST", a purple bar, all rings at
  12 o'clock, a 7 on the number display, moving I/O meters, and a moving
  compressor needle.
- **UF1:** name, color, pan bar, four "Quick n" readouts, a running clock,
  and the fader at about 60%.

Touch, turn and press things. Each action is printed in the Terminal, and the
displays respond. Ctrl-C quits.

Add `--only uc1` (or `uf8`, `uf1`) to test one controller. Add `--trace` to
see raw frames.

**If a controller misbehaves, stop and open an issue with the Terminal output
from `./run.sh --test --only <that one> --trace`.**

## Step 2: with Cubase

1. Quit Cubase. Run `./run.sh` and leave it running.
2. Start Cubase. MIDI Remote should detect **Community – UF8 Bridge**,
   **UC1 Bridge** and **UF1 Bridge**. If one isn't detected, add it with
   **+ (Add MIDI Controller Surface)**, choosing Vendor *Community* and the
   matching model and ports.
3. Recommended: in **Studio › Studio Setup › MIDI Port Setup**, untick
   *In 'All MIDI Inputs'* for all three Bridge ports.

## Step 3: run it in the background

Once Step 2 works, make the bridge start at login and stay running:

```bash
./agent.sh install      # start now and at every login; restarted if it stops
./agent.sh status       # is it running? last log lines
./agent.sh log          # follow the log
./agent.sh restart      # e.g. after updating files
./agent.sh uninstall    # stop and remove (use this before ./run.sh, or to go back to SSL 360°)
```

The log is at `~/Library/Logs/SSL-Cubase-Bridge.log`.

**Hot-plug and sleep:** unplug a controller, plug it back in, or wake the Mac,
and the bridge reconnects within a few seconds. It then repaints from its own
copy of the state. Cubase doesn't need to do anything.

If the bridge itself restarts while Cubase is running, it asks each script to
send everything again. If Cubase doesn't reconnect to the recreated ports, use
**Studio › MIDI Remote Manager › Reload Scripts**.

## The SSL Bridge app (Start / Stop and an on-screen mirror)

Keep the bridge folder outside Downloads, Documents and Desktop (for example
`~/ssl-cubase-bridge`): macOS doesn't let apps opened from Finder read those.

**The Cubase scripts and macOS.** Cubase reads its scripts from
`~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/Community/`, inside Documents,
where macOS doesn't let the app write. So `./setup.sh` (in Terminal, which may) copies them
there and gives each a second name in the bridge folder, `cubase/Live/<unit>_Bridge/`: a hard
link, the same file, so Cubase still sees an ordinary file (it doesn't load scripts through a
symbolic link). From then on the app updates the scripts through those names when you press
**Start** or save a Cubase command, without touching Documents: after an update, open the app
(it starts the bridge) and reload the scripts in Cubase. If something else replaces Cubase's copies, the
app says the link is broken: run `./setup.sh` once to link them again.

![Controllers page](images/controllers.png)

`./setup.sh` installs **SSL Bridge** in `~/Applications` (open it from Finder or
Spotlight). The right end of its menu bar is the same on every page: **Options**, one
button that says **Start** or **Stop**, and **Bridge Running** in green or **Bridge Stopped** in red. **Controllers** draws the UF8,
UF1 and UC1 side by side, mirroring them live: screens, key lamps, V-Pot and knob
rings, meters, the bus-comp needle, and the faders (motor moves and your hand).
A key you hold is outlined and a knob you turn flashes, so screen recordings show
what you press even when nothing lights. It's for demos: record the window with
macOS screen recording (Cmd-Shift-5) instead of filming the controllers.

- The bridge **starts when the app opens**, if it isn't running already (**About** turns that off).
- **Start** first copies the three MIDI Remote scripts into Cubase's folder when
  they differ from this folder's (then use **Studio > MIDI Remote Manager > Reload
  Scripts** in Cubase, or restart it), then starts the bridge: through the
  background agent if it's installed (`./agent.sh install`), otherwise as part of
  the app (it stops when you quit the app).
- **Stop** stops the bridge, whichever way it was started. The Mixer then clears, until the bridge runs again.
- Beside **Options**, Controllers says how many of the three controllers are connected, and when Cubase isn't open.
- **Notes** in a line along the bottom of every page say when something needs you: SSL 360° running,
  a controller unplugged, Cubase running older copies of the scripts (reload them), Cubase open
  without the scripts, a new version. × hides a note. [Troubleshooting](troubleshooting.md)
  explains each one.
- **More** (top bar) holds whatever doesn't fit a narrow window.
- **Options** opens a panel at the right, on every page; the page draws beside it where the window has room. It closes
  with ×, Esc or the button. Every page's has the **menu bar's position** (top or bottom) and the **accent color** (click
  its swatch for any color; **Default** is a plain gray; the text on it and its shades are worked out so they stay readable), both for the whole app, the
  **version** and **About** (on the Mixer: in the panel's **App** tab): the once-a-day check for new versions (on by default; it asks GitHub and
  sends nothing about you), and **Copy diagnostics** for a bug report, which shows exactly what it copies.
- On Controllers it also has:
  - **Order**: drag UF8 / UF1 / UC1 to rearrange them (remembered).
  - **Hide the menu bar** (or press H) for a clean recording; move the pointer to its edge of the window to bring it
    back.
  - **Sessions**: Record, play back and export (below).
- Display only for now: clicking the on-screen controls does nothing.

The bridge serves the mirror on this Mac only, at `http://127.0.0.1:8760`, so a
browser tab works too (no Start / Stop there). Without the `pywebview` package
the app opens that page in your browser.

**The key.** The app and the bridge answer only requests that carry a key, made on first use and kept in
`~/Library/Application Support/SSL Cubase Bridge/key` (only your account can read it), so other programs and other
accounts on the Mac can't read your track names or change anything. The app's own window has it. For a browser tab,
open the link that `python3 bridge/core/key.py` prints (an old bookmark without the key shows nothing).

## Recording demos: sessions, playback, video, and Cubase side by side

The Controllers page can record what the controllers do while you work, so a demo
needs only one screen recording of Cubase: the controllers are added afterwards,
lined up to the moment.

1. **Record a session.** Start the bridge, click **Record** in **Options** on the Controllers page (it turns into
   a blinking **Stop m:ss**, and the bar shows a red button with the time, which stops it too), then start a macOS screen recording of Cubase
   (Cmd-Shift-5). Play your demo, stop the screen recording, click **Stop**. Start
   the session first and stop it last, so it covers the whole screen recording.
   The window can be closed while it records: recording runs in the bridge. From
   a script: `curl -X POST -H "X-Key: $(cat ~/Library/Application\ Support/SSL\ Cubase\ Bridge/key)" http://127.0.0.1:8760/record/start`
   and `/record/stop`.
2. **Play it back.** **Sessions**, in Options, lists the recordings (saved in `sessions/`, a
   few KB a minute). **Play** shows it in the mirror with a transport bar: play /
   pause (space), drag to any moment, 0.5x / 1x / 2x, **Back to live**.
3. **Make it a video.** **Export video** (in the list or the transport bar) draws
   it frame by frame into `sessions/<name>.mp4` (1920x620, 30 fps) and offers
   **Show in Finder**. Same from the Terminal:
   `.venv/bin/python tools/session_video.py "sessions/<name>.ssls"` (`--width`,
   `--height`, `--from`, `--to` seconds). The video carries the session's start
   time, to the millisecond.
4. **Combine it with the screen recording.**

       .venv/bin/python tools/demo_compose.py "Screen Recording 2026-12-21 at 12.30.02.mov" "sessions/2026-12-21 12.30.00.ssls"

   It exports the session first if needed, works out when each started (the screen
   recording's QuickTime creation date, else the time in its name; the session's
   own start), prints the offset, and writes "<screen recording> + controllers.mp4"
   with the screen recording's sound. `--layout overlay` (default: the controllers
   across the bottom of the Cubase picture), `stack` (under it, a taller video) or
   `pip` (small, lower right); `--opacity 0.9`; `--from` / `--to` to cut a clip
   (seconds into the screen recording); `--nudge 0.3` moves the controllers later
   (negative: earlier), since macOS stamps screen recordings to the second.

Exporting and combining need Playwright and ffmpeg: run `./setup.sh demo` once (into this
folder's `.venv`). Exports draw with your installed Google Chrome (or Microsoft Edge), so
nothing more is downloaded; without either, Playwright downloads its own Chromium (~150 MB).
If that download fails ("connect EBADF ::ffff:…": a VPN, proxy or firewall), install
Google Chrome and run `./setup.sh demo` again.

## Mapping in the app: Controllers, DAW Control, Instruments, MIDI CC

The menu bar has the app's five pages: **Controllers** (the mirror), **Mixer** (below), and one for each thing the UF8's layers
do: **DAW Control** (with **Key Mapping** and **Plugins** beside it), **Instruments** and **MIDI CC**. They work alike: your
accent color marks the page you're on and what you picked; a setting that's on is light gray; a knob, key or fader you pick on the
drawing is edited in the panel at the right.

**Layers** on the Controllers bar sets what the UF8's LAYER 1, 2 and 3 keys hold: DAW
Control (the mixer), Instruments (LAYER 2 below) or MIDI CC (LAYER 3 below). Each one sits on
exactly one key: picking a function for a key swaps it with the key that had it. Saved in
`settings.json` (`layers`); the keys light in their function's color.

Instruments and Plugins list every plug-in the library
has a scan of, by the plug-in's own name. **Set a name** (or **Rename**) above a
plug-in gives it your own name in the app; the plug-in's name stays underneath
(`plugin_names.json`).

**Rescan VST3 folders** (bottom left) reads `/Library/Audio/Plug-Ins/VST3` and
`~/Library/Audio/Plug-Ins/VST3`. Installed plug-ins the library has no scan of yet
appear under **Installed, not scanned yet**, with their maker; scan one (select its
track in Cubase, press **360** on the UF8) and it moves up into the list. Plug-ins
are matched by their VST3 class ID (from the bundle's `moduleinfo.json`), or by
name: any name a scan saw it under, without its version or maker's words ("Mini V3"
is the scanned "Mini", "KORG MS-20 V" the scanned "Korg MS-20", "JD-800" the
scanned "Roland JD-800"), when exactly one scanned plug-in fits and the name says
more than a plain word like "Limiter". A plug-in in both VST3 folders is listed
once. If one still shows as not scanned, open it and pick **It's the scanned…**
from the list, then **Link** (kept in `plugin_links.json`).

Bundles without a `moduleinfo.json` don't say whether they're instruments or
effects: they're listed on both pages under **Installed, kind unknown**. Press
**Instrument** (on Instruments) or **Effect** (on Plugins) beside one to file it.
A scanned plug-in in the wrong list has **Move to Instruments** / **Move to
Plugins** at the top; an installed one, **It's an instrument** / **It's an
effect** (and **As its bundle says** to undo). Kept in `plugin_kinds.json`. This
only sorts the app's lists: what Cubase loads it as decides how the controllers
treat it.

### Mixer (every channel on screen)

![Mixer page](images/mixer.png)

**Mixer** shows every channel the MixConsole shows (not the input and output channels), in its order, each laid out like an
SSL channel strip. As many as fit are in the window: at 2560 px, 28 narrow strips, 16 normal or 11 wide ones. Scroll sideways for
the rest (trackpad, or Shift and the wheel). Hide channels in Cubase and they go from here too.

- In a project with more than 48 channels, **Next channels ›** over the strips shows the next ones, **‹ First channels** the first again.
- **The icons in the menu bar**, from the left: Screens, Routing, Inserts, Pre, Filters, Dynamics, EQ, EQ graph, Cubase CS, Sends, Cues, Bus comp,
  Pan, Faders, Names, Strip width. Light gray, or filled with your accent color: open on the strips; dark: closed; faint and dashed: not on the strips (as in Options). A click
  opens and closes; **Cmd-click** puts a section on the strips or takes it off.
- **Layouts 1–5**, beside the icons: each keeps which sections there are and which are open, the strip width, the knobs' layout and
  the faders' height (not colors). Click a number to have the mixer that way, **Cmd-click** to keep it as it is now; an empty one
  (dashed) is saved by a click. 1–3 come filled: faders only and narrow, the strips as they start, and everything wide. In a window
  too narrow for them in the bar, they are in **Options > Show**. A UF8 soft key can recall one (below).
- **The UF8's eight** have a bar in your accent color over them. When you bank the UF8 or select a track,
  it comes into view. Click a strip's **screen** to bring the UF8 to it.
- The knobs of the strips in view are read first, the others in the background, so turning something in Cubase on a strip
  out of view can take a moment to show when you scroll to it.

- **The UF8's screen**, over the pan and fader (or at the top; Options > Layout), off and on with their icon in the menu bar or key **L**: name, track color, fader readout, level and, for SSL's
  plug-ins, gain-reduction dots.
- **Inserts**: eight small boxes, one per insert slot, lit in the plug-in's category color (dim
  when bypassed); the ones on the strip and the UC1 have an outline, light for the channel strip and blue for the bus compressor. Click a box to show that
  plug-in (Alt-click bypasses it). Under them, the shown insert's row: the name you gave the
  plug-in on the Plugins page (its own name otherwise) and its power button, which bypasses it.
  Point at the row for ⇄, which replaces the plug-in, and ×, which takes it out of the slot (click
  × twice); they appear in place of the name, to the left of the power button, which stays where it is.
  Plug-in names never wrap: they're cut off where they would. The **INSERTS** heading, its icon in the
  menu bar or key **I** goes round four views: the boxes alone, the boxes with the inserts on the UC1 under them (to start with),
  a list of every slot up to the fullest track's last (each with its power button), and the heading alone. Narrow strips show the
  boxes without the lines.
- **Cubase CS** (off until **Options** shows it) is the track's own Cubase channel, under a bar of its own, closed to start with: its
  pre-filter (gain, polarity, low and high cut, each cut with its on switch) and its four-band EQ (gain,
  frequency and Q, each band with its on switch), with the EQ curve. The bar sits after EQ on every
  strip; where Cubase has it, before or after the inserts, is on the routing screen. Opening it selects the track
  and puts the **UC1** on Cubase's channel (the bus compressor's section stays on the bus compressor);
  the other sections fold to their bars meanwhile. **IN** on the bar switches all of Cubase's channel on or off
  (its pre-filter, channel strip and EQ together); it is dark while nothing in it is in use, and pressing it
  then switches the EQ's four bands on. Its icon in the menu bar (key **C**) opens or closes it on every
  strip. Closing it, clicking one of those bars or picking an insert
  goes back to the plug-in shown before, on the UC1 too, with the sections as they were. (Cubase gives
  scripts its channel EQ and pre-filter, not the channel strip's gate, compressor or other modules.)
- **Routing**, at the top of every strip under its screen, or alone where the screens are at the bottom. Its icon in the
  menu bar (key **R**) hides or shows it. First where the track comes from and goes, **IN** and **OUT**, as Cubase names
  them (to look at only: Cubase doesn't let a script change them). Then the track: its **inserts** and **Cubase CS**, in the
  order Cubase has them. Then the shown plug-in: its filters, EQ and dynamics in the order they are routed, as ROUTING on
  the UC1 has it. A part that feeds the dynamics' side-chain is on a line below, up into DYN, marked S/C. The plug-in's
  parts are filled: FILT orange, DYN green, EQ blue. Gray is switched off, or not in use. A plug-in that doesn't say how
  it is routed shows NO ROUTING.
- **Copy a plug-in's settings**: point at the insert shown (or one in the list) and click its copy button. Every insert
  shown that is the same plug-in then has a yellow **paste** button. All its settings go over, the paste buttons go, and **Undo**
  in the message puts back what was there. **⌘C** and **⌘V** do the same for the plug-in shown on the selected track, **⌘Z**
  undoes the last paste. ⌘V keeps working after a paste, for the next track.
- **Spill** (experimental) shows only a VCA, group or FX channel and what is connected to it: see [Spill](#spill-experimental)
  below. What a VCA doesn't have (pan, meter, inserts, EQ, sends ...) is drawn faint and dashed on its strip, with a
  **Spill** button where the others have their insert.
- Then the shown insert:
  - **The plug-in's controls**, placed the way SSL 360° lays out a channel
    strip, at most three knobs or switches to a row, in sections with a bar each:
    **PRE** (input trim, and for the plug-ins that have them the preamp's gain and impedance with their
    switches, polarity and pad; closed to start with), **FILTERS** (high and low pass, under a graph of what they let through), **DYNAMICS**
    (compressor and gate, each with its switches in the row below) and **EQ** (HF, HMF, LMF, LF with
    BELL keys, then output level, trim and width; E / G in the heading). IN is in each heading.
    The sections keep this order on every strip, so they line up. PRE is off until **Options** shows it. Any other plug-in uses its UC1 map, so its controls land on the same
    knobs: an EQ on the EQ's, a compressor in **BUS COMP** (below), an effect as rows named after its own parameters. A plug-in with no UC1 map
    asks you to map it. Every strip draws every knob's and switch's place, with a dashed outline
    where the plug-in has nothing mapped. Drag or scroll a knob to turn it; click a switch. Above the knobs, an
    **EQ curve** when the plug-in has an EQ. The COMPRESSOR and GATE / EXP lines in DYNAMICS have the UC1's
    gain-reduction LEDs (3, 6, 10, 14 and 20 dB from left to right), live for SSL's channel strips. The gate's knobs
    are black, as on the UC1.
  - **BUS COMP** is a section of its own on every strip, right under EQ, and it stays in view when the sections above it scroll: the UC1's center section. It has a
    **gain-reduction VU** with the plug-in's name on it, and the UC1's seven blue knobs: Thresh, Makeup and Mix, then Attack,
    Release, Ratio and S/C, the compressor's side-chain filter. The first compressor on the track goes there, SSL's or anyone's,
    and the first channel strip or EQ goes in the sections above, so both are in view at once.
    The inserts say which is which: **CS** and **BC** are in front of their names, each on a line of its own once a track has a
    compressor, and in the full list; the bus compressor's box and line have a blue outline, the other's a light one. Click another insert and it goes to the section it belongs in; the other section stays as it is. The
    **UC1** follows the same two. **IN** bypasses the compressor. The needle moves for SSL's bus compressors; the VU is
    dimmed for others, as Cubase gives scripts no gain reduction. To have a plug-in in the other place, teach it to the UC1's
    center or channel strip knobs on the **Plugins** page. While no track has a compressor the section is closed. Its icon in the
    menu bar (key **B**) or its heading opens and closes it on every strip, and **One section open** leaves it alone. In a low
    window it comes after EQ and scrolls with it.
  - The strips fill the window's height: this middle part scrolls when it doesn't fit, the part
    below always shows. The **icons** in the menu bar (or a click on a
    section's heading) open or fold that section on every strip; keys **P**, **T**,
    **D**, **E** and **B** do the same, **G**, **A** and **N** show or hide the EQ graph, pan and the names, and **Options** in the bar sets other keys. The app remembers both. A section the plug-in has
    switched off (its IN out) folds by itself and opens again when it's switched on;
    click its heading to open it anyway. Every section is as tall as the tallest of its kind, so they line up across the strips. The knob areas scroll together: the wheel over any strip moves
    them all. Values show one decimal at most and none from 100 up, with the unit beside the
    number in the same box (5.5 kHz; a word such as OUT
    shows alone). A raised light bar heads each section. The value of the
    parameter last turned, on the hardware or here, is in peach. Knobs follow a
    hardware control smoothly: the script sends a plug-in's values as they change.
- **READ** and **WRITE**, over the level at the foot of the strip, switch the track's automation, as Cubase's own R and W.
- **Cues** (off to start with; Options > Show): the track's cue sends, for the Control Room's cue mixes, laid out as the sends.
- **Sends**, over the pan and fader: one knob for each send the track has in Cubase (empty send slots aren't shown),
  two to a row. Its power button and **PRE** or **POST** (before or after the fader; click to change) are to the right of
  the knob, where it goes and its level below.
  They come up when the UF8 goes into **send mode** (PLUGIN off), open, and go when PLUGIN is back on. In **Options**,
  switch **Auto-show sends** off to have them always, or **Sends** off for never. The icon in the menu bar
  (key **S**), or their heading, folds them.
- On a plate of its own (**Options > Look > Fader area**: dark, gray or light): **pan** (its value is on the screen above), then as on the UF8
  **SOLO / CUT / SEL** down the left of the **fader** (lit as the UF8 lights them; click to solo,
  cut or select the track) with the dB
  readout under them at the fader's foot; the fader on the UF8's scale with the channel's level
  meter and, for SSL's channel strips and bus compressors, an **inverted gain-reduction meter**
  beside it (falling from the top, as in Pro Tools). Drag pan or the fader to move it;
  **Cmd-click** (or Ctrl-click) the fader to put it at unity (0.0 dB), the pan knob to center it, and a plug-in's knob to put it at its default.
  **Click a knob's value to type one**: `-3.5`, `2.2k`, `Fast`. Enter sends it, Esc leaves it; a value the plug-in doesn't have
  becomes the nearest one it has.
  The faders' icon in the menu bar (key **F**) hides or shows the faders and pan on every strip.
  The last icon, **strip width** (key **W**), changes the strips' width, one press after another; the app remembers it:
  - **Normal**: 150 px with square screens, as on the UF8.
  - **Wide**: 220 px, and up to 240 where a few channels leave room: the compressor's switches are beside its knobs and the
    EQ's band names beside their rows, so more of a plug-in is in view.
  - **Narrow**: 86 px, for a small window or a corner of the screen. Each strip keeps its screen, routing, insert boxes,
    filter and EQ graphs, gain-reduction LEDs, each part's IN switch, small knobs with their values (filters, dynamics, EQ,
    bus compressor, sends and cues; point at a send for where it goes, dimmed is off), pan, fader, meter and all five buttons. Levels are
    in dB there without saying so. Everything else, **Pre** among it, is on
    the **selected track's** strip, which stays at its normal width and follows the selection, when **Options > Layout >
    Selected in full** is on; as it starts, all of them are narrow.

  **Options** in the bar opens a panel at the right, which stays open while the strips change beside it (×, Esc or
  **Options** again closes it; in a window too narrow for both it lies over the last strips). It has four tabs and
  opens at the one you had last; all of it is remembered. **Reset to defaults** at the foot of the first three puts back
  that tab only; click it twice.

  ![The four tabs of the Mixer's Options](images/mixer-options.png)

  **Show**
  - **On the strips**: each part on or off, with the icons of the menu bar. On to start with: **Screens**, **Routing**,
    **Inserts**, **Filters**, **Dynamics**, **EQ**, **EQ graph**, **Sends** (above), **Bus comp**, **Pan**, **Faders** (with SOLO, CUT and SEL)
    and **Names** (the track's color and name). Off to start with: **Pre**, **Cubase** (Cubase CS) and **Cues**. A section that is off keeps
    its icon in the bar, faint; Cmd-click it to bring the section back. **Auto-show sends**: see above.
  - **One section open** (off to start with): opening **Pre**, **Filters**, **Dynamics**, **EQ**, **Cubase CS**, **Sends** or **Cues**, by
    icon, key or heading, folds the others. Bus comp, Inserts, Routing, Screens and Faders stay as they are. Cubase CS opens track by
    track, so on a strip where it's open the others are folded, and they come back when it closes. When send mode opens the sends,
    the section they replaced comes back with PLUGIN.
  - **Gain reduction**, in any mix of four places (the VU and the LEDs to start with): the **VU** in BUS COMP (off, the plug-in's name
    stays on a slim line and the section is shorter, for plug-ins that give no gain reduction), the dots on the strip's
    **Screen** (compressor amber and red, gate green), the **LEDs** in DYNAMICS, and the bar beside the **Fader**.

  **Look**
  - **Theme** (for the whole app, in every page's Options): **Dark** (to start with), **Light** (nearly white with dark text; the
    screens, graphs, meters and the drawn controllers stay as on the hardware), or **Auto**, as your Mac is set.

    ![The Mixer in the light theme, the knobs as on the console with their values on touch](images/mixer-light.png)

  - **Texture**: **Smooth** (to start with), or **Textured** with a fine grain, softer shadows and ribbed knobs.
  - **Panels**: each function (filters, compressor, gate, every EQ band, sends) on a panel of its own, **gray**, in **muted**
    colors (to start with), in fuller **color**, or **solid**, the strongest; or **none**. **Panel lines**: a thin light edge around each, or none (to start with).
  - **Fader area**: dark, gray or light.
  - **Names in track colors**: off, the names under the faders are on a plain plate that goes with the fader area; the screens
    show the tracks' colors anyway.

    ![Names on a plain plate over the dark, gray and light fader area, with amber meters](images/mixer-names.png)


    ![The Mixer smooth without panels, with muted ones, with gray ones and lines, and textured with solid ones](images/mixer-looks.png)

  - **Knob rings**: the color of the ring that shows a knob's value: amber (to start with), green, yellow, or the last swatch for any other.
  - **Meters**: an **LED** ladder or **Plasma** (one glowing bar), in any color: **green** (to start with), the **amber**
    of a lit button, the **yellow** of the UF1's screen, or the last swatch for any other. The LED ladder's top stays yellow and red
    (orange and red over a yellow or an amber).
  - **Graphs**: **Filter graphs**, **two** (a small one by each knob, to start with), **one** over both filters, or none. **Graphs and clock**:
    the same four choices for the EQ and filter graphs and the transport's clock (in the app only; the UF1's screen stays as it is).
    The filters are drawn from the frequency the plug-in shows, with an SSL
    filter's slopes (18 dB an octave for the high pass, 12 for the low pass): another maker's may be steeper or gentler.
  - **Plug-in colors**: a color of your own for each kind of plug-in, on the insert boxes and on the UF8's slot keys (the
    same colors as **Slot: …** in Key Mapping), and the app's **accent color**. Click a swatch to choose; **Default** beside it, or the
    **×** on its corner, goes back.
  - **Lettering** (for the whole app, in every page's Options): Helvetica with condensed small labels (to start with); Gill Sans on the panel,
    with the screens in the system's font and clearer figures; or **System**, the Mac's own font.

  **Layout**: **strip width** and **selected in full** (above); the **knobs** of DYNAMICS and EQ in **horizontal** rows (to start with), which takes the least
  height, or as on the **console**, in two columns with its stepped lines between the bands (narrow strips keep their own layout); the
  **knob values**, **always** under the knobs (to start with) or **on touch**: a value takes its label's place while you turn the knob, here or on
  the hardware, and for a moment after, or while you point at it (click it to type one in). The rows are lower, so more fits. A fader's level
  always shows; the **screens** at the bottom of the strips, over the fader (to start with), or at
  the top; the **names** at the top (over the fader, or at the top of the strip when the screens are at the bottom) or at the
  bottom, under the fader.

  **App**
  - **Menu bar**: the **plug-in colors** (the key to the insert boxes' colors; off to start with, and the first to go in a narrow window), the
    **shortcut keys**, a small letter on each icon, its **position**, and its **order**: drag **Pages**, **Transport**, **Buttons**, **Layouts** and **Colors** (or press ← → on one)
    into the order you like, left to right (**Layouts** too); **Default** goes back. With an accent color of your own, the page you're on and the buttons of what's open are filled with it. Each icon's name, key and what a click does show under the pointer.
  - **Shortcut keys**: click a key, then press the new one.
  - The **version** and **About**.

  Drag the grip on the fader area's top edge to make every strip's fader area taller or shorter
  (the knobs above get what's left; double-click it for the default); the app remembers it.

#### Spill (experimental)

![A VCA spilled in the Mixer](images/mixer-spill.png)

**Spill** shows only a VCA fader, group or FX channel and the tracks connected to it, on the strips, on the UF8 and in Cubase's
MixConsole. Any of these does it, and does it again to bring the others back:

- the **Spill** button on a VCA's strip, or **SEL twice** on the strip of a VCA, group or FX channel, here or on the UF8;
- the **Spill** command on any UF8 or UF1 key, or on the **Views** soft-key bank, for the selected track.

While a VCA is spilled its button says **Show all**. A group or FX channel has no such button: for those, **Show all again**
shows over the strips.

It is experimental: Cubase has no command for a script to do this, so the bridge works Cubase's own windows. That has limits:

- **macOS has to allow it.** Cubase gives its visibility commands to whichever of its windows is active, so the bridge brings the
  MixConsole to the front for a moment and then the app you were in. Turn on **SSL Bridge** under **System Settings > Privacy &
  Security > Accessibility** (macOS 27: **Device Control and Data Access**). Without it spill mostly works, but the way back may
  not; choose **Show All Channels** in the MixConsole then.
- **You see Cubase come to the front** for part of a second. If the MixConsole was closed, it is opened and stays open.
- **What is connected is Cubase's choice**: it is its *Show Channels that are Connected to the First Selected Channel*. Channels
  in the MixConsole's left and right zones stay in view, so they are on the strips as well.
- **The way back is one step of Cubase's visibility undo**, or Show All when there is nothing to undo. Then channels you had
  hidden before show as well.
- **One at a time**: spill one, go back, then spill the next. If you change what the MixConsole shows meanwhile, the bridge
  takes that as the end of the spill.
- Tested with Cubase 16 Pro in English only, with one MixConsole window. Not on a VCA inside another, nor with *Sync Project and
  MixConsole* on.

When it fails, a message says so; [Troubleshooting](troubleshooting.md) has what to do.

**Adding and replacing plug-ins** (Cubase 15.0.20 or later, whose scripts can put a plug-in in a
slot through Cubase's Plugin Manager): click an empty slot box (or an Empty row in the insert
list) to add one, or the ⇄ button on the shown insert to replace it. The browser lists the
insert plug-ins by the names you gave them, searched by words in any order (name, your name,
maker, kind) or by kind (channel strip, EQ, dynamics, reverb / delay / mod, other), with
Recently used; arrows move, Enter picks, Esc closes.

![The plug-in browser over the Mixer](images/mixer-browser.png)

At first it lists your scans and VST3
folders; **Read Cubase's list** swaps in the plug-ins Cubase itself lists (its own included),
kept in `cubase_plugins.json`. The plug-in shows in its slot at once (pulsing until Cubase has
loaded it), and a message says whether the load worked. A plug-in the library
has no scan of is scanned when it shows up in a slot (saved in `scans/`, as the 360 key's
scans), and gets its starting map within seconds while the app is open. **No UC1 map** on a
strip links to the Plugins page with that plug-in picked.

**Transport** in the bar, after the page tabs: Cubase's time (bars and beats or timecode,
whichever Cubase sends), with rewind, forward, stop, play, record, cycle and click lit as Cubase
has them, cycle and click in the colors of their keys on the UF1 (yours, if you changed them in Key Mapping). It comes from Cubase's UF1 script, so it works without a UF1 too.

When you pick an insert on the UF8 (the SEND / PLUGIN slot keys, or by opening its window in
Cubase), its track's strip on the Mixer page shows that insert too.

The page works while the bridge and Cubase run; Cubase is only asked for this while the page is
open. Gain reduction comes from SSL's own meter stream (`sslcore`), so it shows only for SSL's
channel strips and bus compressors: Cubase gives scripts no gain reduction for other plug-ins.

### Meter Bridge (every track's meter at once)

**Meter Bridge** shows every channel's meter together, on two tabs: **Rising**, a tall meter for each track, and **Needles**, a
VU meter for each. The mix (the channel most others go out to) is large at the right, or the selected track (Options). Click a
track to select it in Cubase. Cubase gives scripts one level a track, not a left and a right, so each has one meter. Options:
LED or plasma meters, lit or black VU faces, and the level that reads 0 VU (−18, −12 or −6; −12 to start with).

### Instruments (UF8 LAYER 2)

![Instruments page](images/instruments.png)

The **QC** badge marks instruments whose faders hold Quick Controls, **EDITED**
your own maps.

- **SOFT 1–5** tabs are the five pages (double-click a tab to rename it; keys
  1–5 too).
- The page is drawn as the UF8, to scale, with LAYER 2 lit. Each strip's screen
  shows what the UF8 will: the **soft key**'s label in the top zone, the
  **fader**'s as the strip name with the value the scan saw under it, the
  **V-Pot**'s on the bottom line. **SOFT 1–5** on the right pick the page too.
  Click a key, V-Pot or fader (or its part of the screen), then click a
  parameter in the list on the right, or drag a parameter onto it. Drag a control onto another to swap them. Delete clears
  the selected one; the arrow keys move between them.
- The **label** is what the UF8 shows: up to 8 characters for faders and soft
  keys, 10 for V-Pots. It's filled in from the parameter's name; type your own.
- For a soft key the list has the plug-in's on / off parameters only; switch **On / Off switches only** off for all of them.
  Parameters already used elsewhere show where (F2·1 = fader 2 on page 1).
- **Faders hold: Parameters / Quick Controls** switches the faders between
  the parameters and the track's QCs.
- Changes save at once to `instrument_maps.json` and reach the UF8 within a
  second (no restart). **Reset to default** brings the library's map back.

### DAW Control > Plugins (UC1, the UF1's EQ graph, the UF8's pages)

![DAW Control > Plugins page](images/daw-control-plugins.png)

**CS** / **BC** badges show where a plug-in lands on the UC1, **EQ** that the UF1
draws it. The **UF8** card under them shows its UC1 controls as the UF8's V-Pots show them,
page by page (see Plug-in mode); click one to change what it works, as on the UC1.

- **UC1:** drawn as the UC1, to scale; the section the plug-in isn't on is
  dimmed. Under each knob and key: what it controls, worked out by the UC1
  (yellow) or set by you (orange). Click one, then a
  parameter (or drag one onto it); **Back to automatic** undoes it. **Section**
  says where the plug-in goes: automatic, the channel-strip section, the bus
  compressor section, or not on the UC1 at all.
- **UF1 EQ graph:** previewed on the UF1's big screen. **Automatic**, **Your bands** or **Don't draw**. With your
  bands, each of up to 8 bands takes a shape (bell, shelves, high- / low-pass)
  and the parameters for its frequency, gain and Q, and optionally a switch for
  its shape and one that turns it on. The preview draws it with the values the
  scan saw; the UF1 follows the plug-in live.
- Saved at once to `maps.json` (where learn mode keeps its maps too) and sent to
  Cubase within a second. **Reset to automatic** forgets your settings for the
  plug-in.

### MIDI CC (UF8 LAYER 3)

![MIDI CC page](images/midi-cc.png)

The faders', V-Pots' and soft keys' CC numbers and names for each profile, see
*LAYER 3* below. Each profile has a tab; the suggested ones, made from your
libraries' manuals (`library/cc_presets.json`: Cinematic Studio, LASS / MSS, Session
Guitarist, Guitars & Steel, Emotional Cello, Spitfire (Kontakt)), are there from the
start, and the page says which libraries each is for and which manual CCs it uses.

**MIDI CC only.** Instruments you play from LAYER 3 only (orchestral players and
sample libraries) can leave the Instruments list: **MIDI CC only** on an
instrument's page (or on a not-scanned one). They're listed on the MIDI CC page,
grouped by maker, with **Back to Instruments**. On LAYER 2, selecting a track with
one of them switches the UF8 to LAYER 3 by itself, and back to LAYER 2 for the next
ordinary instrument (pressing a LAYER key yourself ends that). A rule can cover a
whole maker (`"vendor:spitfireaudio": "cc"` in `plugin_kinds.json`); a plug-in's own
rule wins. Built in: everything by Spitfire Audio and The Crow Hill Company, Opus
and SINE Player. Drawn as the UF8 with LAYER 3 lit; click a control (or its part
of the screen) and set its CC and name on the right, or pick a common one
(Modulation, Expression, Breath, Volume, Pan, Vibrato, Sustain). Saved to
`settings.json`.

The library is the scans in `library/scans/` (shipped) and your own in
`scans/`.

**A new scan gets its automatic map straight away.** The starting maps (an
instrument's LAYER 2 pages; an effect's UC1 knobs and keys and its EQ graph) come
from the Cubase scripts' own engine. For the scans that ship, the build works them
out. For a scan you make afterwards, the app does it within 15 seconds while its
window is open (and before it opens that plug-in): its page runs the same engine and
the bridge keeps the result in `plugin_auto.json`. So the app shows what the
controllers do, editing starts from that map rather than a blank one, and the UF8
uses the same V-Pots and soft keys it suggests. A plug-in is worked out once per
scan; scan it again and it's redone. `python3 tools/build_library.py` rebuilds `library/plugins/` and the
default maps after adding scans to `library/scans/`.

Each release is built from the installed copy first:
`python3 tools/import_installed.py ~/ssl-cubase-bridge` takes its new scans into
`library/scans/` (a scan already there under another name is skipped) and its
`plugin_kinds.json`, `plugin_names.json`, `plugin_links.json`,
`instrument_maps.json` and `maps.json` into `library/baseline/`, merged with the
settings already built in. The bridge reads
those built-in settings first and yours on top, so a fresh install starts where
you were, and anything you change still wins (clearing a name or pressing **As its
bundle says** undoes a built-in one too).

### Choosing a Cubase command

Wherever a key can fire a Cubase command (Key Mapping, the jog wheel modes), click the
command field: a browser opens with every command your Cubase has, read from Cubase's own
Key Commands file (`~/Library/Preferences/Cubase <n>/Key Commands.xml`, the newest Cubase),
with the keys you gave them and your macros. Type words in any order ("marker next",
"mixer") or a key ("cmd+z", "⌘Z"); or browse **Suggested**, **Recently used** and the
categories. Arrow keys move, Enter picks, Esc closes. **Enter by name…** takes a category and
command typed in. Without that file the browser lists the bridge's common commands. The file
is only read, when the browser opens; nothing of it is copied.

![The command browser](images/command-browser.png)

### DAW Control > Key Mapping (keys, soft-key banks, USER modes)

![DAW Control > Key Mapping, UF8](images/daw-control-key-mapping.png)

One page for each controller's keys, with **UF8 / UF1** beside the title: the controller
drawn as on the Instruments page (the UF8's strips show your tracks' colors), and right
beside it a panel with three tabs: **Key**, the editor of the key you picked; **Soft keys**, the UF8's banks (for the UF1
**USER**, its USER 1–3 with eight V-Pots and four keys each), with the editor of the one you pick there under them; and **Colors**,
all of them. A click on the drawing, or a key you press on the controller, opens the right one. On the UF8
drawing, **SOFT 1–5** light as the UF8 lights them (the bank it has on, in the "chosen"
color); clicking one, or a bank's SOFT button in the panel, shows that bank and puts it on the
UF8 too (while the UF8 is on DAW Control). (Older links to the Keys or
Soft keys tab land here.)

On every mapping page (DAW Control, Instruments, MIDI CC) the controller sits on the left at
the size the window's height allows, with the panel that edits it right beside it, however
wide the window.

**Undo and Redo** (the two arrows in the bar, or ⌘Z and ⇧⌘Z outside a text box) take back a page's last changes, one at a
time, for as long as the app is open. Each page has its own. Only what you changed goes back: what you taught with learn
mode meanwhile stays. **Clear this bank** (Key Mapping) and **Clear page** (Instruments) empty one in one go.

**Follow the controller** (a switch beside each page's title, on unless you turn it off):
touch a UF8 fader, turn a V-Pot or press a soft key and the page picks that control, so you
don't have to find it on the drawing. On Instruments, SOFT 1–5 also pick the page. On Key
Mapping, any key you press on the UF8 or UF1 is picked (switching to that controller), SOFT
1–5 show that soft-key bank, and in a USER mode the UF1's V-Pots and soft keys pick their rows
in the panel. Key Mapping draws the bank shown on the UF8's strip screens and soft keys (click
one to edit it), and the USER mode shown on the UF1's screen.

![Key Mapping's panel: Key, Soft keys and Colors](images/key-mapping-panel.png)

**UF8 soft-key banks.** On the DAW Control layer, **SOFT 1–5** pick one of five banks for the eight keys above the
strips, and **SHIFT + SOFT 1–5** one of five more (the second row in the panel; Shift-click SOFT on the drawing); the same SOFT key again, or **V-POT**, gives them back their own job (open the
track's instrument). The bank shown is lit amber. In a bank of commands each key has a
label (the top of its strip's screen), a color, and what a press and SHIFT (UF1) + press
do: a Cubase command or a keyboard shortcut. The starting banks:

| SOFT | Bank | Keys |
|---|---|---|
| 1 | Edit | Undo (SHIFT: Redo), Redo, Save (SHIFT: Save New Version), Split, Glue, Duplicate, Delete, Mute |
| 2 | Windows | MixConsole, Key Editor, Inspector, Lower Zone, VST Instruments, MediaBay, Pool, Close plug-in windows |
| 3 | Markers | Insert marker, previous / next marker, locators to selection, Cycle, to start, to end, Punch In |
| 4 | Channel strip | one control of every track's channel strip across the strips (below) |
| 5 | (empty) | yours to fill |
| SHIFT + 1 | Views | the MixConsole's Channel and Rack Configurations 1–4 (SHIFT: 5–8), Show All, **Spill** (the selected VCA, group or FX channel with what is connected to it, and back; SHIFT: a new VCA fader for the selected tracks), Selected, Undo (SHIFT: Redo) |
| SHIFT + 2 | Automation | the modes Touch, Auto-Latch, Cross-Over and Trim, Punch Out, Fill To End (SHIFT: To Start), Fill Loop (SHIFT: Gaps), Back and play |
| SHIFT + 3 | Snapshots | recall MixConsole Snapshots 1–6 (SHIFT on 1–4: 7–10), Undo (SHIFT: Redo) for the MixConsole's history, Save |
| SHIFT + 4 | Control Room | Dim, Reference Level, Talkback, next speakers, next source, next downmix, Click, Listen off |
| SHIFT + 5 | (empty) | yours to fill |

The UF8's strips follow what the MixConsole shows, so a view changes them too. **Back and play** is a command of the
bridge's own (**SSL Bridge** in the command browser), for any key that can hold a Cubase command: the cursor goes 5 seconds
back and Cubase plays from there, for another try at a fader move.

A command name Cubase doesn't know does nothing; check it against Cubase's Key Commands
(Studio > Key Commands). On the Instruments layer SOFT 1–5 stay the synth pages.

**A key can show something in SSL Bridge's app** (UF8: any soft key, and the keys with Press / SHIFT + press below): choose
**Something in SSL Bridge's app** as its command. It can open a page (Mixer, DAW Control, Meter Bridge, Instruments, MIDI CC,
Controllers), open or close a part of the Mixer's strips, recall a mixer layout 1–5, change the strip width, or just bring the
app's window and put it away. The app starts if it isn't running, and the key is lit while what it shows is open.

**SHIFT + LAYER 1–3** open a page of the app: Mixer, Meter Bridge and Controllers to start with; choose others in the
Controllers page's **Options**, beside each LAYER key's function.

**Channel strip across the strips** (a bank of that kind, SOFT 4 to start with): each
V-Pot works one control of its own track's channel strip, or bus compressor, found as the
UC1 finds it (SSL's exact maps, the plug-in's parameter names, what you taught it or set
on the Plugins page). The keys above the strips pick the control, **PAGE ◀ ▶** step the
pages (filters and HF, mids, LF and levels, dynamics, bus compressor, bus compressor 2),
**SHIFT + a key** turns that strip's plug-in on or off. A track with no such plug-in keeps
its own V-Pot (pan) and readout.

![DAW Control > Key Mapping, UF1](images/daw-control-key-mapping-uf1.png)

**UF1 USER 1–3.** Hold MODE and press key 2, 3 or 4 for USER 1, 2 or 3. Each has **eight
V-Pots**, the four under the screen twice over (**5-8** flips to V-Pots 5–8 and lights while
it does), and **four keys** above the screen. You give a V-Pot its job in Cubase: open the
MIDI Remote Mapping Assistant, pick UF1 Bridge, put the UF1 in that USER mode and turn the
V-Pot, then click any parameter (a plug-in's, a send, a Quick Control …). The UF1's screen
then shows its name and value; the panel lists all eight per mode, says which are mapped, and
takes a shorter name to show instead. Each key has a label, a color, and a Cubase command or
a shortcut, with SHIFT; keys with nothing on them stay free for the Mapping Assistant.
(Before v0.27 each USER mode had five banks of keys and no V-Pots; bank 1 carries over, banks
2–5 are gone.)

Saved in `settings.json`: the UF8's banks under `surfaces.uf8.banks` (**Starting
banks** forgets yours), the UF1's under `user_keys`. Labels, colors and shortcuts
apply within seconds; Cubase commands are written into the installed scripts, which Cubase
then reloads (Studio > MIDI Remote Manager > Reload Scripts).

**Key colors and commands** (the controller drawing above)

The UF8 or the UF1 (**UF8 / UF1** beside the page's title), drawn with every key in the color its lamp
shows. Click a key:

- **Colors:** every color that key shows, each with a swatch to change it and
  **Default** to go back. A color can belong to one key (TOUCH's blue) or to a group
  (the four insert-slot colors on SEND 1–8, the UF1's EQ-slot green on the keys above
  the screen, the white of every key with a job). The **Colors** tab lists
  them all, including the LAYER keys, the UF1's MODE menu and its USER bank colors. QUICK 1, 2, 3 and 360° each have a color
  of their own; one you haven't set follows the white keys.
  Track colors (SEL, the UF8's top soft keys) stay the track's. Colors reach the
  controllers within a couple of seconds, with no restart.
- **Press** and **SHIFT + press** (blue dot on the key): for the keys that fire a fixed
  command (UF8: TOUCH, LATCH, TRIM, QUICK 2 and 3, the zoom pad, the footswitches; UF1:
  the two ◀ ▶ pairs, keys 1 and 2, the NAV cross), choose **As built**, **A Cubase
  command** (its category and name as in Cubase's Key Commands; the list offers common
  ones, or type any) or **A keyboard shortcut** (sent by the bridge to the app in front;
  same syntax as the USER keys). SHIFT is the UF1's SHIFT key, or FINE held on a UF8 without a UF1. On a key with no SHIFT job
  of its own, SHIFT left alone does what the press does. The zoom pad and NAV cross keys
  change only while their center key is lit (zoom); unlit they still select tracks and
  scroll. The drawing shows each key as the controller has it now; a key whose lamp is off
  shows its own color, dimmed. An orange dot marks a key you changed; **Back to as built** undoes it.
- **TRIM** opens SSL Bridge's app on the Mixer, and closes it (SHIFT + TRIM: the selected track's instrument, as TRIM did before).
  Give it another command and it does that instead.
- **Automation modes on TRIM, LATCH and TOUCH**: give one of them an *Automation Mode* command (category Automation) and its lamp
  shows it: lit while it's the mode you picked on the UF8, else dim. A mode picked in Cubase's window doesn't reach the UF8.
- **Jog wheel modes** (UF1): the commands for turning left and right in each mode SCRUB
  steps through.

Shortcuts work at once. A **Cubase command** is bound when Cubase loads the script, so the
app writes your commands into the installed scripts straight away, and Cubase needs them
reloaded: **Studio > MIDI Remote Manager > Reload Scripts** (or restart Cubase). Saved in
`settings.json` under `surfaces`; edited by hand, run `python3 tools/install_scripts.py`
(or press Start in the app) to put your commands into the scripts. Other keys keep their
own jobs (layers, modes, selection); any key can still be given a command in Cubase's
MIDI Remote Mapping Assistant.

## Which controllers do what

Any one of the three works on its own, and so does any pair. The bridge doesn't mind what isn't
plugged in, and the app doesn't remind you of it. The app's pages work with any of them:
the Mixer page shows every channel, with or without a UF8.

| You have | You get | What needs another controller |
|---|---|---|
| **UF8, UF1 and UC1** | Everything in this guide | |
| **UF8 and UF1** | The mixer, plug-ins on the V-Pots, instruments, MIDI CC, the transport, the EQ graph | Plug-in controls on knobs of their own (UC1) |
| **UF8 and UC1** | The mixer, plug-ins on the V-Pots and the UC1, instruments, MIDI CC. **Hold FINE for SHIFT** | Transport keys, jog wheel, USER keys and the EQ graph (UF1) |
| **UF1 and UC1** | The selected track, transport and plug-ins on the UC1 | Eight faders, LAYERs 2 and 3, and learning a plug-in's map on the controllers (UF8): map it in the app instead |
| **UF8 only** | The mixer, plug-ins on the V-Pots, instruments, MIDI CC. **Hold FINE for SHIFT** | Transport keys, jog wheel, USER keys and the EQ graph (UF1); plug-in controls on knobs of their own (UC1) |
| **UF1 only** | The selected track, transport, USER keys, the EQ graph | Eight faders and LAYERs 2 and 3 (UF8); plug-in controls on knobs of their own (UC1) |
| **UC1 only** | The selected track's channel strip, EQ, compressor and bus compressor | Faders and transport (UF8, UF1); learning a plug-in's map on the controllers (UF8): map it in the app instead |

**SHIFT.** With a UF1 it's the UF1's **SHIFT** key, and it shifts the UF8's and UC1's keys too.
**Without a UF1, hold FINE on the UF8**: everywhere this guide says SHIFT for a UF8 or UC1
control, FINE does it. FINE is dim while it can do that and lit while you hold it. The bridge gives
FINE no job of its own, so if you mapped it in Cubase's Mapping Assistant, a short tap still
does that. Plug a UF1 in and FINE is an ordinary key again.

## What each controller does

### UF8: eight-channel mixer

| UF8 | Cubase |
|---|---|
| Faders, touch, scribble strips, colors, SEL color, meters | As in v0.1. Names now use Rea-Sixty's smart abbreviation ("Background Vocals" → "BckgrVcl"). |
| V-Pots | **PAN** key: pan. On stereo tracks with Cubase's **Stereo Combined Panner** the strip shows both edges as numbers, -100 (left) to +100 (right) (*-30 +50*; nothing at full width); turning moves the whole image left / right keeping its width, a **push** switches the V-Pot to the width (*W 60%*, the ring fills from the left as far as the width) and back. **Send/Plugin 1–8** (PLUG-IN off): send 1–8 on all eight strips (9–16 with **CHANNEL** lit). The active mode key is lit. In a SEND mode the top line shows the send's destination and the lower line its level (**OFF** when the send is off, **P** in front when it's pre-fader); In PAN a **push** centers the pan. In a SEND mode **push a V-Pot** to switch that send on / off, **SHIFT (UF1) + push** for pre / post. |
| BANK ◄ ► / PAGE ◄ ► | Bank by 8 / shift by 1 |
| Channel encoder | **SHIFT** (UF1) + turn: previous / next track in the project window's list (disabled / hidden tracks too). Without SHIFT: select previous / next **mixer channel on the UF8's strips** (the channels the MixConsole shows, not the project window's track list); at either end of the eight the bank shifts by one and the new channel is selected. **NAV**: move the project cursor. **NUDGE**: move the selected events. **FOCUS**: scroll whatever is under the mouse, like a mouse wheel (plug-in knobs, lists). The mode key is lit; press it again, or press the encoder, to go back to track select. Push: back to track select. |
| AUTO (SELECTION MODE) | **Select the selected mixer channel's track in the Project window**, for when Cubase's *Sync Selection in Project Window and MixConsole* is off: it turns that preference on for a moment, steps the selection to the neighbouring channel and back, and turns it off again (with *Scroll to Selected Track* on, the Project window scrolls to it). The key lights while it runs; windows don't follow on the way. Works for a channel on the UF8's strips. |
| NORM / REC | SEL keys select tracks (NORM) or record-enable them (REC) |
| LAYER 1 / 2 / 3 | DAW Control (mixer) / Instruments (synth) / MIDI CC (orchestral) as built, see below; which key holds which is set in the app (Controllers bar, **Layers**) |
| Footswitches FS1 / FS2 | Play / Record (also while the controllers sleep: other keys only wake them) |
| Soft keys 1–5 | **DAW Control: soft-key banks** for the eight keys above the strips (the app's DAW Control > Key Mapping); again, or V-POT, to leave. **Instruments: synth pages**: FILTER · OSC · ENV · MOD · VOICE (see LAYER 2 below), the page shown lit magenta. |
| Read / Write | Automation read / write on the **selected** track: Read green, Write red, dim until on |
| Off | Turns the selected track's automation Read and Write off |
| **PLUG-IN** | Plug-in mode (key lit, **on at start**): the SEND keys become insert slots 1–8 (9–16 with **CHANNEL** lit), see below |
| Touch | Opens / closes the MixConsole (medium blue) |
| **LATCH** | Disables / enables the selected track(s) (Cubase's Audio › Disable/Enable Track) and keeps it selected (Cubase moves the selection off a track it disables). Enabling a track with an instrument opens its instrument window once the plug-in has loaded. Purple, like the UF1's CYCLE. |
| **TRIM** | Opens SSL Bridge's app on the Mixer, and closes it. With SHIFT: opens / closes the selected track's instrument window (medium blue, like TOUCH). |
| **CHANNEL** | The SEND / PLUGIN keys are **9–16** while it is lit (**off at start**): insert slots 9–16 with PLUG-IN on, sends 9–16 with it off, see below |
| **FLIP** | The faders take what the V-Pots had (pan, or the send level in SEND mode) and the V-Pots take the volume. Lit while on. Not with effects on the V-Pots, and off (dark) on LAYER 2 and 3. |
| Top soft keys 1–8 (above the strips) | Open / close **that track's instrument** (nothing on tracks without one). SHIFT (UF1) + key: **Channel Settings**, any track. Dim in the track's color, lit while its window is open, dark over empty strips. With a soft-key bank on (SOFT 1–5): the bank's commands; with a plug-in's pages on the V-Pots: the pages. |
| **QUICK 1** | Learn mode (lit red), see *Learning plug-in maps* |
| **QUICK 2** | Undo; SHIFT (UF1) + QUICK 2: Redo |
| **QUICK 3** | Save; SHIFT (UF1) + QUICK 3: Save New Version |
| Zoom pad | As in SSL 360: center key **lit** = zoom in/out horizontally and vertically. Press the center key (unlit) for **navigate**: up/down select the previous/next track, left/right scroll the timeline under the mouse pointer |
| Key lamps | Keys with a job are dim white; keys without one are dark. Keys bound to a Cubase on/off light up. Colors: LAYER 1 / 2 / 3 three close blues, very light to deeper (dark until Cubase connects), TOUCH medium blue, READ green, WRITE red, PLUGIN and CHANNEL dim green when on. Insert slot keys: channel strip light teal, EQ light blue, compressor light green, reverb / delay / modulation light purple, anything else white. |
| Strip keys | SEL in the track's color (lit when selected). SOLO and CUT dim white, yellow / red when on. **SHIFT + SOLO** solos that channel alone (again: off), **SHIFT + CUT** takes every mute in the project off; the same on the UF1 and UC1, and with Shift-click in the app's Mixer. |

The remaining keys (Quick 1–3, Layer, Flip, Nav/Nudge/Focus, Norm/Rec/Auto,
Trim/Latch, footswitches…) appear in the **Mapping Assistant** for you to
assign.

#### Control names

The scribble strips, UC1 readout and UF1 show common controls under the same
short names whatever the plug-in calls them (up to 8 characters):

| Kind | Names |
|---|---|
| EQ | LF Gain · LF Freq · LMF Gain · LMF Freq · LMF Q · HMF Gain · HMF Freq · HMF Q · HF Gain · HF Freq · HF Q · MF … · HPF · LPF |
| Pultec-style | LF Boost · LF Atten · HF Boost · HF Atten · Atten Sel · HF Q (as on the front panel) |
| Dynamics | Thresh · Ratio · Attack · Release · Makeup · Knee · Lookahd · SC HPF · SC LPF · Pk Reduc (LA-2A) · Comp/Lim · Gate Thr · Range · Hold · Gate Rel |
| Levels | In Gain · Out Gain · Mix · Width · Saturate · Drive · Volume · Pan · Bypass · Ceiling · DeEss |
| Reverb / delay / modulation | PreDelay · Decay · Size · Diffuse · Damping · Er/Late · Time · Feedback · Sync · PingPong · Rate · Depth · Mod |
| Synths (LAYER 2) | The fixed page layout below |

Names say what the control is, not which knob it landed on: a 1176's Input
shows **In Gain** even on the threshold knob. Switches and modes ("HPF
On/Off", "Width Mode") and per-band multiband controls keep the plug-in's own
names, shortened to fit.

#### Screen colors

In the mixer view each screen shows its own track's color. While a plug-in
is open, and on LAYER 2 and LAYER 3, every screen shows the selected track's
color, so it's clear the V-Pots and faders belong to that one track.

#### LAYER 2: synth

The selected track's **instrument** goes onto the strips, on five pages picked
with **soft keys 1–5**. Each page has its own parameters on the **faders**, the
**V-Pots** and the **soft keys above the screens** (On / Off switches), laid out
like SSL's Plug-in Mixer:

- the fader's parameter is the strip's name, its value the fader readout (the
  motors follow the plug-in);
- the V-Pot's label and value are on the bottom line, with its readout bar;
- the soft key's label is in the zone above the screen; its lamp is amber when
  the switch is on, dim when off, dark when the key has nothing.

**FLIP does nothing on LAYER 2** (or 3). What goes where is set in the app:
**Instruments** (see *Mapping in the app* above). Every instrument in the
library starts from the layout below on the faders, the same control under the
same finger for every synth (Cutoff is fader 1 on page 1 for a Juno, a Minimoog
or Serum), with V-Pots and soft keys suggested from the rest of its controls
(a second filter on FILTER, pulse width and oscillator switches on OSC ...).

| Soft key | Fader 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| 1 FILTER | Cutoff | Reso | Env Amt | Drive | Key Trk | Flt Type | HPF | Volume |
| 2 OSC | O1 Wave | O1 Level | O2 Wave | O2 Level | O2 Tune | Detune | Sub Lvl | Noise |
| 3 ENV | Attack | Decay | Sustain | Release | F Attack | F Decay | F Sust | F Rel |
| 4 MOD | LFO Rate | LFO Amt | LFO Wave | LFO2 Rt | LFO2 Amt | Vibrato | ModWheel | Velocity |
| 5 VOICE | Glide | Unison | Uni Det | Width | Pan | FX Mix | FX2 Mix | Volume |

- Attack–Release are the amp envelope, F Attack–F Rel the filter envelope.
  LFO Amt is the LFO's depth on the filter, Vibrato its depth on pitch. FX Mix
  is the synth's own delay (or chorus) mix, FX2 Mix its reverb mix.
- **Synths with pages** (mapped by exact control name from their scans):
  Arturia ARP 2600, CS-80 (layer I), Juno-60, Jupiter-8, Mini, MS-20, OB-Xa,
  Prophet-5, SEM, SQ80; Roland Cloud Juno-106, Jupiter-4, JX-3P, Promars,
  SH-101, SH-2, System-100, TB-303; Ana 2; Knifonium; Korg PS-3300 (panel 1);
  Legend HZ; Massive; Memorymode; NodalRed2x (slot A); JE8086 (part A);
  Oberhausen; Pigments; Serum; Serum 2; Surge XT (scene A); TAL-U-NO-LX;
  Zebra 3; Supernova II / BlueGiant (part A); JD-800 and JD-990 / Jade
  (channel 1); Omnisphere 3 (part 1's Global controls).
- **Omnisphere 3:** the faders move part 1's Global controls: Filter (cutoff,
  resonance, envelope amount, part level), both envelopes on ENV, vibrato rate and
  depth and amp velocity on MOD, unison amount / detune and Ambience on VOICE.
  The V-Pots add Tone Lo / Mid / Hi, the envelope velocities and Ambience length;
  VOICE soft key 1 is the limiter. Omnisphere names these only when its host
  automation has the Global controls on it (they show as "1 Global Filt Cut" ...
  in a scan); an instance whose controls read "Param 10" ... goes to Quick
  Controls instead, until you load a patch or default that has them.
- **JD-800 and JD-990:** a patch is four tones (A–D), so each fader moves the
  same control on all four tones by the same amount (the display shows tone
  A). Their pages are partly filled: the oscillator page is empty and the
  envelopes are the first and last times (attack, release).
- **Synths on Quick Controls instead** (no single obvious filter, or they
  are sample/ROM players): HALion Sonic, SF Cinematic Pads, Mellotron,
  Piano V, Stage 73, Solina, B-3 V, Buchla Easel, Cube, modwave, wavestate,
  TRINITY, TRITON Extreme, Ensoniq SD-1, JV-1080, XV-5080. On these
  the faders hold the track's **Quick Controls 1–8**; a page with V-Pots or
  soft keys mapped in the app adds them, a page without puts the QCs on the
  V-Pots too. In the app you can switch any instrument between the two.
- An instrument that isn't in the library gets the name rules on the faders
  (V-Pots and soft keys free); if they can't find a cutoff, it goes to Quick
  Controls too. Press 360 on it: the scan shows up in the app, where you can
  map it.
- The page stays the same when you select another track. If the track has no
  instrument plug-in, faders and V-Pots hold its **Quick Controls 1–8**.
- LAYER 1 returns the strips to the mixer.

#### LAYER 3: orchestral CC

The faders become MIDI CC faders for the instrument you're playing, sent on a
new MIDI port called **SSL CC**. The scribble strips show the controller name,
its CC number and value. A V-Pot can have its own CC (name and value on the
bottom line); one without fine-tunes the CC of the fader below it. A soft key
above a screen can have a CC too: it switches it between 0 and 127 (lamp lit at
127). Set them in the app: **MIDI CC**. Faders stay where
you leave them. FLIP and the other strip keys are off on this layer; the
transport, zoom and other global keys still work. LAYER 1 or 2 brings the
mixer back as it was.

The default profile is Spitfire's standard CC set:

| Fader | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| CC | 1 Dynamics | 11 Expression | 21 Vibrato | 17 Release | 18 Tightness | 19 Reverb | 16 Speed | 7 Volume |

**Setup in Cubase, once:** Studio › Studio Setup › MIDI Port Setup. Make sure
**SSL CC** is active and *In 'All MIDI Inputs'* is ticked, so a
record-enabled instrument track hears it. CC you record goes into the MIDI
part, like a mod wheel.

**Changing the CCs:** edit `settings.json` (created in the bridge's folder the
first time the bridge runs). Each fader is `[CC number, "Name"]`. Add your own
profiles beside `Spitfire` and `General`, set `"profile"` to the one you
want, and restart the bridge.

#### Plug-in mode

Press **PLUG-IN**. The eight SEND keys now show the selected track's insert
slots 1–8: **lit** = plug-in active, **dim** = bypassed, **off** = empty. The
color says what kind of plug-in it is: **turquoise** channel strip, **yellow** EQ,
**green** compressor, **pink** reverb, delay or modulation, **white** anything
else (saturation, tape, consoles, utilities).

- **Press a slot key:** opens that plug-in's window and closes the window you
  opened before, so only one is open at a time. Press it again to close it.
- **SHIFT (on the UF1) + slot key:** bypass on / off.
- **Channel strip, EQ or compressor:** the UC1 switches to it, and its UC1
  controls also go on the V-Pots, in pages that follow the UC1's sections:
  Filters & HF, Mids, LF & levels, Dynamics (channel strips and EQs), Bus comp
  and Bus comp 2 (compressors). Pages with nothing on them are skipped. The
  keys above the strips show the pages' names and pick one. 1176-style attack
  and release are reversed here too. The plug-in's switches stay on the UC1.
- **SHIFT (UF1) + PLUG-IN:** the selected track's channel strip (else its
  compressor) on the V-Pots in those pages without opening its window; again
  to leave.
- **Reverb, delay or any other effect:** its main controls go on the V-Pots,
  with the control's name on the top line of the scribble strip and its value
  below. Reverbs get Mix, Pre-delay, Decay, Size, Low cut, High cut,
  Modulation and Width. Delays get Mix, Time, Feedback, Low cut, High cut,
  Modulation, Width and Output. Other effects get their first eight controls.
  Stepped controls move one position per click.
- **PAN**, a SEND key with plug-in mode off, or **PLUG-IN** again returns the
  V-Pots to the mixer.

#### Learning plug-in maps (QUICK 1)

For plug-ins the automatic mapping gets wrong or doesn't cover, teach it:

1. Open the plug-in (slot key or mouse). An EQ or compressor should be on the
   UC1; an effect or instrument on the UF8 V-Pots.
2. Press **QUICK 1**: it lights red, and the UC1 shows LEARN.
3. Touch the control in the plug-in window (move it a little with the mouse).
4. Turn the UC1 knob or UF8 V-Pot it should go on. It's assigned; the
   readout or scribble strip shows its name.
5. Repeat for other controls, then press **QUICK 1** again.

- **SHIFT (UF1) + turn** in learn mode gives that knob or V-Pot back to the
  automatic mapping.
- **SHIFT + QUICK 1** gives the whole plug-in back to automatic.
- Learned maps are stored by the bridge in **`maps.json`** in the
  bridge's folder, keyed by the plug-in's VST3 class ID. They apply in every project and
  to every instance, and survive renaming or moving the plug-in.
- A plug-in the UC1 normally ignores (a saturator, a multiband) takes the
  section of the first knob you teach it: center knobs → bus compressor
  section, others → channel strip section.
- Learning also works for LAYER 2 instruments (on the V-Pots), including Kontakt. A control
  learned on a synth page belongs to that page.

#### The plug-in window you click

Click a plug-in's window, or open one with the mouse, and its plug-in goes on the UC1 (EQs, channel strips, compressors) and
on the V-Pots, as if you had pressed its slot key. No window opens or closes by itself.

- With **PLUG-IN** off only the UC1 follows, and the V-Pots stay on pan or the sends.
- Closing the window gives the V-Pots back to the mixer, and so does another track.
- It works for the selected track's inserts. With the same plug-in open twice on one track, open the one you mean again
  or press its slot key: Cubase gives only the name.

**Push a V-Pot** while a plug-in or a synth is on them: the control goes to its default, and a switch goes over.
The UF1's V-Pots do the same on a synth track.

#### Inserts and sends 9–16 (CHANNEL key)

The eight SEND / PLUGIN keys reach sixteen of each:

| | **CHANNEL** off | **CHANNEL** lit |
|---|---|---|
| **PLUG-IN** lit | insert slots 1–8 | insert slots 9–16 |
| **PLUG-IN** off | sends 1–8 | sends 9–16 (Cubase 16) |

- CHANNEL changes what the keys pick, not what is picked: the V-Pots stay on the send they have until you press
  another key. While that send is among the other eight, none of the keys is lit as the active one.
- Cubase has sixteen sends from Cubase 16 on. Before that the keys are dark with CHANNEL lit and PLUG-IN off.
- With **FLIP** the faders, and the UF1's fader, take sends 9–16 too.
- Plug-in windows stay as they are when you select another track. (Up to v0.73.0 CHANNEL made them follow the selection.)

### UC1: channel strip + bus comp for the selected track

The UC1 follows Cubase's selected track and checks its inserts. The channel
strip section takes the first **EQ or channel strip**, and the center bus
compressor section takes the first **compressor**. Opening a plug-in from
the UF8 slot keys switches its section to that plug-in.

- **SSL plug-ins** (Channel Strip 2, 4K B/E/G, 360 Link, Bus Compressor 2)
  use exact maps, including the channel-strip keys.
- **Other plug-ins are mapped by what their controls are called**, with no
  setup. Tested against these:
  - Compressors (center knobs): 1176 family, LA-2/LA-2A/LA-3A, Distressor,
    API 2500, Slate FG-116/FG-2A/FG-Stress/SD-3A/VBC/FG-X, Pulsar VM-Comp.
    Threshold takes Input or Peak Reduction where that's the plug-in's
    control; Makeup takes Output or Gain; Ratio takes Comp/Limit on the
    LA-2A family. On 1176-style units attack and release are reversed, so
    clockwise is always slower.
  - EQs and strips (channel-strip knobs): Pultec EQP-1A/MEQ-5/HLF-3C,
    Slate FG-A/FG-N/SD-PE1, bx_console 4000 E/9000 J/AMEK 9099, API Vision
    (including its compressor and gate), SSL X-DynEQ and Pulsar 8200/MP-EQ
    (first two and last two bands). The readout shows the plug-in's own
    control name.
  - Stepped controls (ratio buttons, Pultec frequencies) move one position
    per click.
- Rings show the values, and the display shows the plug-in, the track and a
  readout of the knob you're turning. **CHANNEL IN** / **BUS COMP IN** bypass
  the plug-in (the insert slot's bypass for non-SSL plug-ins). **FINE** gives
  five times the resolution.
- **No EQ or compressor on the track:** the knobs drive Cubase's own channel strip. HPF/LPF are
  the Pre low/high cut, the EQ knobs are EQ bands 1–4, Input Trim is Pre gain,
  Output is volume, and Polarity is phase.
- **Both cases:** SOLO / CUT for the track, SOLO CLEAR clears all solos, the
  CHANNEL encoder selects the previous / next track, and the 7-segment display
  shows the track number. The output meter shows the track level.

**BUS COMP encoder** (the small knob beside the screen): it turns the UC1's menus. The bus compressor
section is always the selected track's.

- **SSL plug-in meters** (no setup; SSL 360 must be quit): the COMP / GATE
  LEDs show an SSL channel strip's own gain reduction, the input meter its
  input level, and the needle an SSL Bus Compressor's gain reduction.

**Cubase's own gate and compressor.** On a track with no plug-in the UC1 knows (or with Cubase CS open in the app's Mixer),
the knobs work Cubase's channel: its EQ, filters and gain, and now the gate and compressor of its channel strip, once one is
loaded there. The GATE knobs are the gate's. The compressor has Threshold, Ratio and Release on the channel strip's knobs and
the whole of it, with Attack and Make-up, in the center section, whose **IN** switches it on and off. With Cubase CS open and
a bus compressor on the track, the center section stays on the bus compressor.

**Center panel: SSL 360's menus.** The second (BC) encoder moves through a
menu, a push or CONFIRM selects, BACK goes up a level.

| Key | What it does |
| --- | --- |
| **BACK** | **EXTENDED FUNCTIONS** of the channel-strip plug-in: SSL's own list for each SSL strip (Comp Mix, Pre, Mic, Impedance, Filters, Pan, Width, Out Trim, A/B, HQ, Analogue VCA, Width Mode / Freq, Auto Make-up and offset; the Harrison 32C's solos, emphasis and side-chain sources). Turn to choose, push to adjust (the name goes green; FINE for small steps), push again to choose another. Any other strip lists its controls that aren't on a knob. BACK again: main screen. |
| **ROUTING** | The SSL strip's process order: turn through SSL's ten orders and each one's 'b' version (external side-chain), shown on the routing graph. On the Harrison 32C, its Routing switch. ROUTING again: main screen. |
| **PRESETS** | SSL's own preset library for the channel strip or the bus compressor (turn to choose when the track has both; CONFIRM). Opens in the folder of the loaded preset; turn to choose, CONFIRM opens a folder or loads the preset (the plug-in loads it itself, so it shows the preset's name), BACK goes up a folder. SSL plug-ins only: Cubase doesn't let scripts load other plug-ins' presets. |
| Encoder **push** | **TRANSPORT**: the encoder moves the cursor, CONFIRM plays, BACK stops; push again for the main screen |
| **360** / magnifier | Open / close the channel strip's / the bus compressor's window |

Not done: the BC encoder doesn't jump between bus-comp tracks in the main
screen.

### UF1: selected channel + transport

| UF1 | Cubase |
|---|---|
| Fader (motorised, touch), name, color, dB, track number | Selected track |
| **360** | **The fader on what you point at**: see [below](#the-fader-on-what-you-point-at-360). Blue while on, amber while held |
| Pot above the fader | Pan (bar + value line) |
| SOLO / CUT | Selected track, lit |
| V-Pots 1–4 + big display | On a track with an instrument: **Cutoff · Reso · Env Amt · Drive** (the UF8's LAYER 2 FILTER page, whatever the UF8 shows). Otherwise **Focus Quick Controls** 1–4: name, value and bar for whatever has focus |
| Channel encoder, BANK ◄ ► | Previous / next track |
| RWD · FFW · STOP · PLAY · REC · CYCLE · CLICK | Transport |
| Clock display | Cubase's primary time display |
| Keys 1 and 2 above the transport | Show / hide the Channel left zone / the Inspector left zone |
| ◄ / ► (both pairs: the arrows by the nav block and the ones above the transport) | Previous / next marker |
| NAV cross | Same as the UF8 zoom pad: center lit = zoom; unlit = up/down select tracks, left/right scroll the timeline |
| MASTER | Fader, name and CUT switch to the main output; press again for the selected track. Lit while on. |
| SCRUB | **Jog wheel mode**: Cursor → Markers → Events (nudge selected events) → Zoom → Tracks → Cursor. The color bar shows JOG + the mode; SCRUB is lit when not Cursor. |
| SHIFT | Held with a UF8 slot key: bypass. Lit while held. |
| Key lamps | Keys that do something are dim white, keys without a job are dark. Cycle, Click and the transport light up from Cubase: PLAY green, RECORD red, CYCLE purple |
| **MODE** (hold) | The mode menu on the four keys above the screen: **1 = EQ**, **2–4 = USER 1, USER 2, USER 3** (lit while chosen). Press a key while holding MODE to choose (press it again for no mode); let go of MODE to close the menu. EQ mode is on at start. |
| V-Pots 1–4 and 5-8, **USER 1–3** | **User V-Pots**: eight in each USER mode, two pages of four; **5-8** flips the page (*V-POTS 5-8* shows for a moment, and the header says which page). Each one is free for **Cubase's MIDI Remote Mapping Assistant** (UF1 Bridge: two rows of four per USER mode, at the right); the screen shows the name and value of what you mapped, or your own name for it. |
| Soft keys 1–4, **USER 1–3** | **User keys**: four in each USER mode. Each key shows its label and color from `settings.json` (*USER 1.3* when it has none) and lights while held. A key can **fire a keyboard shortcut** (or a sequence) or a Cubase command, set on Key Mapping, and every key also appears in **Cubase's MIDI Remote Mapping Assistant** for UF1 Bridge (a row of four per USER mode), where you can give it any Cubase command, macro or Logical Editor preset. |
| Soft keys 1–4 (above the screen), **EQ mode** | Keys 1–4 are **insert slots 1–4**; the **5-8** key switches them to slots 5–8 (5-8 lit). A new track starts on slots 1–4, or on 5–8 when only those hold EQs. A slot holding an EQ shows its name under the key (*Pultec EQP-1A*, *4K E*): **dark** = no EQ in that slot, **dim white** = bypassed, **dim green** = active, **bright green** = active and the one selected (on the graph, the UC1 and the windows). **Press**: open / close its window and select it. **SHIFT + press**: bypass / activate. Pultec-style EQs get a key but can't be drawn. |
| Strip soft key | As the selected track's top soft key on the UF8: its instrument; SHIFT + key: Channel Settings. Dim in the track's color, lit while a window is open. |
| SOLO / CUT | Dim white; yellow (SOLO) or red (CUT) when on, as on the UF8. |
| FLIP | The UF8's FLIP (same lamp). The UF1's fader flips with it: it takes the selected track's pan (or send level in a SEND mode) and the pot above it the volume (the screen line reads Vol). MASTER is never flipped. |
| **EQ graph** (big display) | The EQ curve of the selected track: its first EQ or channel-strip insert that is switched on, otherwise Cubase's own channel EQ (when that is on). Moves as you turn the EQ, from any surface or the mouse. Flat when the track has none. |

#### The fader on what you point at (360)

Press **360** on the UF1 and its fader takes the control under the mouse: a fader or pan in the MixConsole, an EQ band, a
plug-in's knob. The screen shows its name, where it is and its value, and the motor goes to it.

- **A hand on the fader holds on to the control**, so the mouse can go elsewhere while you move it. A second after you let go
  the fader follows the mouse again.
- **SEL** holds it for as long as you like (360 goes amber); SEL again lets go.
- Not every plug-in tells Cubase what is under the mouse. For one that doesn't, **click or move the control once**: the fader
  takes the control last touched on the selected track, in an insert whose window is open or in its instrument.
- **360** again, or **MASTER**, gives the fader back. SOLO, CUT and the pan pot stay on the selected track throughout.

A command of your own on 360 (Key Mapping) replaces this.

The graph is worked out from the EQ's settings (band types, frequencies,
gains and Qs), with the curve maths from Rea-Sixty, which fitted it to the
UF1's own drawing. It is close to the plug-in's own curve, not identical:
the 4K's Brown/Black difference and Pro-Q-style fancy shapes are
approximated. Program EQs (Pultecs, SD-PE1) are skipped, because their
boost/cut curves can't be drawn from the knobs honestly. It shares the
screen with the time display and the V-Pot readouts; nothing is replaced.

Everything else (nav cross, Mode, Master, Flip…) is
available in the Mapping Assistant.

## Lights, sleep and other settings (settings.json)

`settings.json` is created in the bridge's folder the first time the bridge
runs. Edit it, then restart the bridge (`./agent.sh restart` for the
background agent).

| Setting | Default | What it does |
|---|---|---|
| `lights.brightness` | `full` | SSL 360's five steps for all three surfaces: `dark`, `dim`, `half`, `bright`, `full` |
| `lights.dim_minutes` | `5` | After this long without a hand on any control, all three surfaces drop to `dim_brightness`. The next touch brightens them and still does its job. `0` = never. |
| `lights.dim_brightness` | `dark` | The step they dim to (one of the brightness names; never brighter than `brightness`). |
| `lights.sleep_minutes` | `30` | Then displays and lamps go off. The press or turn that wakes them does nothing else (a fader touch still works). A running transport keeps everything lit. `0` = never. |
| `fader_touch_selects.enabled` | `false` | Touching a UF8 fader selects its track, like SSL 360's option. Not in REC mode. |
| `timeline_scroll.lines` | `4` | How far left/right scroll the timeline in navigate mode |
| `encoder_focus.lines` | `1` | FOCUS mode scroll per encoder click |
| `orchestral` | Spitfire | LAYER 3 CC faders, see above |
| `surfaces` | empty | Your UF8 and UF1 key colors and commands: easiest in the app (**Key Mapping**), see there. `uf8.banks`: the ten soft-key banks (Key Mapping, UF8), each `{"name", "kind": "strip" for the channel strip, "keys": [{"label", "colour", "press", "shift"}, ...]}`. `uf8` / `uf1`: `colours` (`{"Touch": "red", "Slot: EQ": [80, 160, 255]}`, the names Key Mapping shows), `keys` (`{"Quick 2": {"press": {"cubase": ["Edit", "Undo"]}, "shift": {"keys": "cmd+shift+z"}}}`), and for the UF1 `jog` (`{"Cursor": {"ccw": ["Transport", "Nudge Cursor Left"], "cw": [...]}}`). Colors apply within a couple of seconds; a Cubase command needs `python3 tools/install_scripts.py` (or Start in the app) and a reload of the scripts in Cubase. |
| `layers` | DAW Control, Instruments, MIDI CC | What the UF8's LAYER 1, 2, 3 keys hold: `{"keys": ["daw", "instruments", "midicc"]}` in any order, each once (the app's **Layers**). |
| `user_vpots` | empty | Your names for the UF1's USER V-Pots: `user1` … `user3`, eight each, `{"label": "Verb Mix"}` (empty = the name Cubase reports). |
| `user_keys` | empty | The UF1's USER 1–3 keys (the app's DAW Control > Key Mapping): USER 1 `bank1`, USER 2 `user2_bank1`, USER 3 `user3_bank1`, four keys each (other banks from before v0.27 are ignored), `{"label": "Mixer", "colour": "blue", "keys": "f3"}`, or `"cubase": ["Devices", "Mixer"]` for a Cubase command, and `"shift": {"keys": ...}` / `{"cubase": [...]}` for SHIFT + the key. `keys` is a shortcut for the app in front, or a sequence: `"cmd+k, wait 200, enter"` (modifiers `cmd shift alt ctrl`; keys a–z, 0–9, f1–f20, enter, tab, space, esc, arrows, num0–num9 …). Colors: white red orange yellow green cyan blue purple magenta pink, or `[r, g, b]`. Re-read a couple of seconds after you save; no restart. Shortcuts need the same Accessibility permission as FOCUS mode. |

## Cubase settings worth checking (carried over from SSL 360)

- **Keep the bridge ports out of recording.** SSL tells you to turn off
  *In 'All MIDI Inputs'* for its V-MIDI ports. Do the same for **UF8 Bridge**,
  **UC1 Bridge** and **UF1 Bridge** in Studio › Studio Setup › MIDI Port
  Setup, so controller messages never land in a MIDI part. Leave it **on** for
  **SSL CC**.
- **Remove the old Mackie Control devices** you set up for SSL 360 (Studio
  Setup), and quit SSL 360 / SSL360Core, as before.
- **Folder visibility:** the UF8 now banks over the channels the MixConsole
  shows. If you hide folders with *Visibility* agents or configurations (from
  macros, for example), the UF8 follows them.

## Plug-in parameter scan

This collects your plug-ins' real parameter names. A scan of a plug-in that maps
badly is the most useful thing to attach to an issue (see `library/scans/README.md`
first: a scan includes your project's track names).

1. Open a project with the plug-in on a track and **select the track**, by clicking its name.
2. Press **360** on the UF8. The key lights while the scan runs.
3. The bridge saves a text file in the **`scans`** folder in the bridge's folder,
   named after the time and the track. The Terminal / log shows the path.
4. Repeat for each track. To add the plug-ins to the library, see
   `library/scans/README.md`.

The scan only reads. It changes nothing in Cubase or in the plug-ins.

## Customizing

Most of the mapping can be changed in the SSL Bridge app (Instruments, Plugins, MIDI CC and
Keys pages); your changes are saved in the bridge's folder and are never overwritten by an update.
For changes to the defaults that everyone gets:

- **Synth pages (LAYER 2):** `cubase/shared/plugin_roles.js` holds the role engine and the
  per-synth profiles (which control is the cutoff, the envelopes and so on). Add a profile,
  then run `python3 tools/build_scripts.py` and `python3 tools/build_library.py`.
- **Plug-ins the bridge knows:** add a parameter scan to `library/scans/` and run
  `python3 tools/build_library.py` (see `library/scans/README.md`).
- **MIDI CC profiles (LAYER 3):** `library/cc_presets.json`.
- **The Cubase scripts:** edit the parts in `cubase/src/UF8|UF1|UC1/`, then run
  `python3 tools/build_scripts.py`; the built scripts in `cubase/Community/` are what Cubase
  loads (don't edit those).
- **The Controllers and mapping pages' scripts:** `mirror.js` and `mapping.js` are built the
  same way from `bridge/ui/web/src/mirror/` and `bridge/ui/web/src/mapping/` (one part per
  section: each controller's drawing, playback, recording; Instruments, Plugins, MIDI CC …).
  Edit the parts, then run `python3 tools/build_scripts.py`.
- **The bridge ↔ script messages:** `bridge/protocol/commands.py`; `docs/cubase-protocol.md`
  is written from it (`python3 tools/gen_protocol_doc.py`).

Run `python3 tests/run.py` before sending a change.
