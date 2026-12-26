# SSL Cubase Bridge

**SSL's UF8, UF1 and UC1 integrated with Cubase (macOS), with no MCU and no SSL 360°.**

![The Mixer page: eight strips with their inserts, plug-in controls and faders](docs/images/mixer.png)

**Videos:** [the SSL Bridge playlist on YouTube](https://www.youtube.com/playlist?list=PLc6wHvnLZdnQ):
demos of the bridge, the app and the Mixer. More of the app in [Screens](#screens) below.

The bridge talks to the controllers over USB and to Cubase through three MIDI Remote
scripts, so each controller does what it's best at:

```
Cubase ── 3 MIDI Remote scripts ──(virtual MIDI: "UF8 Bridge", "UC1 Bridge", "UF1 Bridge")── bridge ──(vendor USB)── UF8 · UC1 · UF1
```

- **Mixing & DAW control:** UF8 faders, V-Pots, mutes, solos and selection follow Cubase's
  MixConsole, with track names, colours and meters; the UF1 has the selected track's fader,
  the transport, jog wheel, timecode and an EQ graph.
- **Plug-in control on the UC1:** SSL channel strips and bus compressors map exactly; other
  plug-ins are mapped automatically by what their controls are called, and you can make
  your own maps in the app.
- **Instrument control:** synths on UF8 LAYER 2 (filters, oscillators, envelopes,
  modulation, voicing on soft-key pages); sampled instruments on LAYER 3, with the faders
  sending MIDI CCs (dynamics, expression, vibrato and more) and built-in profiles for
  Spitfire Audio and others.
- **The SSL Bridge app:** Start / Stop, a live mirror of the three controllers, a **Mixer** page
  (the UF8's eight strips with each track's inserts and plug-in controls, which you can bypass,
  add, replace and remove, and Cubase's own channel EQ), mapping pages for instruments, plug-ins
  and MIDI CC, your own UF8 and UF1 key colours and commands, and session recording with
  playback and video export.

Status: **experimental** (v0.33.5). It is developed and used on one setup: a UF8, UF1 and UC1
with Cubase 16 Pro on an Apple silicon Mac. Expect rough edges on other setups, and please
open an issue when something doesn't work.

## Screens

Click a picture for full size. Each page is described under
[Mapping in the app](#mapping-in-the-app-controllers-daw-control-instruments-midi-cc).

| | |
|---|---|
| **Controllers**: the UF8, UF1 and UC1 mirrored live<br>[![Controllers](docs/images/controllers.png)](docs/images/controllers.png) | **Mixer**: inserts, plug-in controls, faders<br>[![Mixer](docs/images/mixer.png)](docs/images/mixer.png) |
| **DAW Control > Key Mapping**: UF8 keys and soft-key banks<br>[![Key Mapping, UF8](docs/images/daw-control-key-mapping.png)](docs/images/daw-control-key-mapping.png) | **DAW Control > Key Mapping**: UF1 keys and USER modes<br>[![Key Mapping, UF1](docs/images/daw-control-key-mapping-uf1.png)](docs/images/daw-control-key-mapping-uf1.png) |
| **DAW Control > Plugins**: what each plug-in puts on the UC1 and the UF1's EQ graph<br>[![Plugins](docs/images/daw-control-plugins.png)](docs/images/daw-control-plugins.png) | **Instruments**: UF8 LAYER 2, synth pages<br>[![Instruments](docs/images/instruments.png)](docs/images/instruments.png) |
| **MIDI CC**: UF8 LAYER 3, CC profiles<br>[![MIDI CC](docs/images/midi-cc.png)](docs/images/midi-cc.png) | |

## Requirements

- macOS, with Python 3.9 or later (`/usr/bin/python3` is fine) and, for the tests, Node.js.
- Cubase 12 or later (MIDI Remote); developed on Cubase 16 Pro.
- An SSL UF8, and optionally a UF1 and a UC1.
- SSL 360° quit while the bridge runs (see below).

## Quick start

```
git clone https://github.com/sdmeyer/ssl-cubase-bridge.git
cd ssl-cubase-bridge
./setup.sh                 # Python environment and the Cubase scripts
./run.sh --test            # hardware self test, no Cubase (quit SSL 360° first)
./run.sh                   # then open Cubase
```

`./agent.sh install` runs the bridge in the background from then on. The steps below
explain each part.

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

## Updating from an earlier version

If you cloned with git, updating is a pull. Your settings, maps, scans and the Cubase script
links (`cubase/Live/`) aren't part of the repository, so an update never touches them.

1. Quit the SSL Bridge app (or stop the background bridge: `./agent.sh uninstall`).
2. In the bridge folder: `git pull`.
3. Open the app and press **Start**: it updates the three Cubase scripts by itself. When the
   release notes (CHANGELOG.md) say a version changed the scripts, reload them in Cubase
   (**Studio > MIDI Remote Manager > Reload Scripts**). Run `./setup.sh` again only when they
   say so.

If you installed from a zip, you can turn the folder into a git checkout once, keeping your
files, and pull from then on:

```
cd ~/ssl-cubase-bridge
git init -b main
git remote add origin https://github.com/sdmeyer/ssl-cubase-bridge.git
git fetch origin
git reset origin/main
git checkout -- .
git branch -u origin/main
```

Don't delete `cubase/Live/`: it's how the app updates the scripts in Cubase's folder (see
[The SSL Bridge app](#the-ssl-bridge-app-start--stop-and-an-on-screen-mirror)).

## Step 1: hardware self test (no Cubase)

```bash
./run.sh --test
```

The bridge opens whichever controllers are connected and paints demo content
on each, using the same code paths Cubase will use:

- **UF8:** names, colours, faders stepped left to right, and moving meters.
- **UC1:** "Lead Vocal" / "Drum Bus", "SELF TEST", a purple bar, all rings at
  12 o'clock, a 7 on the number display, moving I/O meters, and a moving
  compressor needle.
- **UF1:** name, colour, pan bar, four "Quick n" readouts, a running clock,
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
**Start** or save a Cubase command, without touching Documents: after an update, open the app,
press Start and reload the scripts in Cubase. If something else replaces Cubase's copies, the
app says the link is broken: run `./setup.sh` once to link them again.
![Controllers page](docs/images/controllers.png)

`./setup.sh` installs **SSL Bridge** in `~/Applications` (open it from Finder or
Spotlight). Its window has **Start bridge** / **Stop bridge** and draws the UF8,
UF1 and UC1 side by side, mirroring them live: screens, key lamps, V-Pot and knob
rings, meters, the bus-comp needle, and the faders (motor moves and your hand).
A key you hold is outlined and a knob you turn flashes, so screen recordings show
what you press even when nothing lights. It's for demos: record the window with
macOS screen recording (Cmd-Shift-5) instead of filming the controllers.

- **Start** first copies the three MIDI Remote scripts into Cubase's folder when
  they differ from this folder's (then use **Studio > MIDI Remote Manager > Reload
  Scripts** in Cubase, or restart it), then starts the bridge: through the
  background agent if it's installed (`./agent.sh install`), otherwise as part of
  the app (it stops when you quit the app).
- **Stop** stops the bridge, whichever way it was started.
- **View > Order**: drag UF8 / UF1 / UC1 to rearrange them (remembered).
- **View > Hide this bar** (or press H) for a clean recording; move the pointer to the
  top edge to bring it back.
- Display only for now: clicking the on-screen controls does nothing.

The bridge serves the mirror on this Mac only, at `http://127.0.0.1:8760`, so a
browser tab works too (no Start / Stop there). Without the `pywebview` package
the app opens that page in your browser.

## Recording demos: sessions, playback, video, and Cubase side by side

The Controllers page can record what the controllers do while you work, so a demo
needs only one screen recording of Cubase: the controllers are added afterwards,
lined up to the moment.

1. **Record a session.** Start the bridge, click **Record** in the bar (it turns into
   a blinking **Stop m:ss**), then start a macOS screen recording of Cubase
   (Cmd-Shift-5). Play your demo, stop the screen recording, click **Stop**. Start
   the session first and stop it last, so it covers the whole screen recording.
   The window can be closed while it records: recording runs in the bridge. From
   a script: `curl -X POST http://127.0.0.1:8760/record/start` and `/record/stop`.
2. **Play it back.** **Sessions** lists the recordings (saved in `sessions/`, a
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

The app has a medium-dark look with larger controls. The top bar has four sections, one for each thing the UF8's layers do:
**Controllers** (the mirror), **DAW Control** (its tabs: **Key Mapping** and
**Plugins**), **Instruments** and **MIDI CC**, then **Mixer** (below).

**Layers** on the Controllers bar sets what the UF8's LAYER 1, 2 and 3 keys hold: DAW
Control (the mixer), Instruments (LAYER 2 below) or MIDI CC (LAYER 3 below). Each one sits on
exactly one key: picking a function for a key swaps it with the key that had it. Saved in
`settings.json` (`layers`); the keys light in their function's colour.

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

### Mixer (the UF8's eight strips on screen)

![Mixer page](docs/images/mixer.png)

**Mixer** shows the eight channels on the UF8's strips, each laid out like an SSL channel strip:

- **The UF8's screen** at the top: name, track colour, fader readout, level and, for SSL's
  plug-ins, gain-reduction dots.
- **Inserts**: eight small boxes, one per insert slot, lit in the plug-in's category colour (dim
  when bypassed); the one shown in the strip has a purple outline. Click a box to show that
  plug-in (Alt-click bypasses it). Under them, the shown insert's row: the name you gave the
  plug-in on the Plugins page (its own name otherwise) and its power button, which bypasses it.
  Point at the row for ⇄, which replaces the plug-in, and ×, which takes it out of the slot (click
  × twice); they appear to the left of the power button, which stays where it is.
- **CS** (a switch on the INSERTS heading line, as IN is on DYNAMICS) shows the track's own Cubase channel:
  its pre-filter (gain, polarity, low and high cut, each cut with its on switch) and its
  four-band EQ (gain, frequency and Q, each band with its on switch), with the EQ curve. It shows
  by itself on a track with no plug-ins; CS again goes back to the plug-in. (Cubase gives scripts its channel EQ and pre-filter, not the channel strip's gate, compressor
  or other modules.) Plug-in names never wrap: they're cut off where they would. The **INSERTS** heading
  (like DYNAMICS and EQ, with a chevron), **Insert list** in the bar or key **I** shows the full
  list instead: every slot up to the fullest track's last, each with its power button.
- Then, as the UF8's **PLUGIN** key says:
  - **PLUGIN on: the shown plug-in's controls**, placed the way SSL 360° lays out a channel
    strip, at most three knobs or switches to a row:
    dynamics (compressor and gate, each with its switches in the row below; DYN IN in the
    heading) above the EQ (filters, HF, HMF, LMF, LF with BELL keys, then IN / OUT; E / G and
    EQ IN in the heading). Any other plug-in uses its UC1 map, so its controls land on the same
    knobs: a compressor on the compressor's knobs (and its other controls in rows below), an EQ
    on the EQ's, an effect as rows named after its own parameters. A plug-in with no UC1 map
    asks you to map it. Drag or scroll a knob to turn it; click a switch. Above the knobs, an
    **EQ curve** when the plug-in has an EQ, or a **gain-reduction VU** (the same size, on the
    same dark screen) for a bus compressor.
    Each section has its own screen: the EQ curve over the EQ, and over the dynamics of a
    compressor or channel strip a gain-reduction VU, live for SSL's plug-ins and dimmed with no
    printing for others (Cubase gives scripts no gain reduction). The gate's knobs are black,
    as on the UC1.
  - **PLUGIN off: the sends**, two to a row with where each goes, as many as the track with the
    most sends uses (up to eight). Drag one to set its level.
  - The strips fill the window's height: this middle part scrolls when it doesn't fit, the part
    below always shows. **Dynamics** and **EQ** in the top bar (or a click on a section's
    heading) show or hide that section on every strip; keys **D** and **E** do the same, and
    **Shortcuts** in the bar sets other keys. The app remembers both. A section the plug-in has
    switched off (DYN IN or EQ IN out) folds by itself and opens again when it's switched on;
    click its heading to open it anyway. The DYNAMICS and EQ headings are always there, even with
    nothing under them, and every DYNAMICS section is as tall as the tallest, so the EQ headings
    share a line across the strips. The knob areas scroll together: the wheel over any strip moves
    them all. Values show one decimal at most (kilohertz as 5.4k), with the unit small beside the
    readout (a word such as OUT shows alone); the labels are all one size. A line above EQ
    separates it from DYNAMICS, as the line above DYNAMICS does from the inserts. The value of the
    parameter last turned, on the hardware or here, is in the EQ curve's yellow. Knobs follow a
    hardware control smoothly: the script sends a plug-in's values as they change.
- On the hardware's dark strip panel: **pan** (its value is on the screen above), then as on the UF8
  **SOLO / CUT / SEL** down the left of the **fader** (lit as the UF8 lights them; click to solo,
  cut or select the track) with the dB
  readout under them at the fader's foot; the fader on the UF8's scale with the channel's level
  meter and, for SSL's channel strips and bus compressors, an **inverted gain-reduction meter**
  beside it (falling from the top, as in Pro Tools or Mixbus). Drag pan or the fader to move it;
  **Cmd-click** (or Ctrl-click) the fader to put it at unity (0.0 dB) and the pan knob to centre it.
  **Faders** in the top bar (key **F**) hides or shows the faders and pan on every strip.
  Drag the grip on the fader area's top edge to make every strip's fader area taller or shorter
  (the knobs above get what's left; double-click it for the default); the app remembers it.

**Adding and replacing plug-ins** (Cubase 15.0.20 or later, whose scripts can put a plug-in in a
slot through Cubase's Plugin Manager): click an empty slot box (or an Empty row in the insert
list) to add one, or the ⇄ button on the shown insert to replace it. The browser lists the
insert plug-ins by the names you gave them, searched by words in any order (name, your name,
maker, kind) or by kind (channel strip, EQ, dynamics, reverb / delay / mod, other), with
Recently used; arrows move, Enter picks, Esc closes. At first it lists your scans and VST3
folders; **Read Cubase's list** swaps in the plug-ins Cubase itself lists (its own included),
kept in `cubase_plugins.json`. The plug-in shows in its slot at once (pulsing until Cubase has
loaded it), and a message says whether the load worked. A plug-in the library
has no scan of is scanned when it shows up in a slot (saved in `scans/`, as the 360 key's
scans), and gets its starting map within seconds while the app is open. **No UC1 map** on a
strip links to the Plugins page with that plug-in picked.

**Transport** in the bar, after the page tabs: Cubase's time as the UF1 shows it (bars and
beats or timecode, whichever Cubase sends), with rewind, forward, stop, play and record lit as
the UF1's transport keys are, and cycle and click. It needs the UF1 connected ("No UF1"
otherwise).

When you pick an insert on the UF8 (the SEND / PLUGIN slot keys, or by opening its window in
Cubase), its track's strip on the Mixer page shows that insert too.

The page works while the bridge and Cubase run; Cubase is only asked for this while the page is
open. Gain reduction comes from SSL's own meter stream (`sslcore`), so it shows only for SSL's
channel strips and bus compressors: Cubase gives scripts no gain reduction for other plug-ins.

### Instruments (UF8 LAYER 2)

![Instruments page](docs/images/instruments.png)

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
- Soft keys list the plug-in's On / Off switches (untick the box for all).
  Parameters already used elsewhere show where (F2·1 = fader 2 on page 1).
- **Faders hold: Parameters / Quick Controls** switches the faders between
  the parameters and the track's QCs.
- Changes save at once to `instrument_maps.json` and reach the UF8 within a
  second (no restart). **Reset to default** brings the library's map back.

### DAW Control > Plugins (UC1, the UF1's EQ graph, the UF8's pages)

![DAW Control > Plugins page](docs/images/daw-control-plugins.png)

**CS** / **BC** badges show where a plug-in lands on the UC1, **EQ** that the UF1
draws it. The **UF8** card under them shows its UC1 controls as the UF8's V-Pots show them,
page by page (see Plug-in mode); click one to change what it works, as on the UC1.

- **UC1:** drawn as the UC1, to scale; the section the plug-in isn't on is
  dimmed. Under each knob and key: what it controls, worked out by the UC1
  (white) or set by you (orange). Click one, then a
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

![MIDI CC page](docs/images/midi-cc.png)

The faders', V-Pots' and soft keys' CC numbers and names for each profile, see
*LAYER 3* below. Each profile has a button; the suggested ones, made from your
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

### DAW Control > Key Mapping (keys, soft-key banks, USER modes)

![DAW Control > Key Mapping, UF8](docs/images/daw-control-key-mapping.png)

One page for each controller's keys, with **UF8 / UF1** beside the title: the controller
drawn as on the Instruments page (the UF8's strips show your tracks' colours), and right
beside it one panel, top to bottom: for the UF8 its **soft-key banks** first, then the editor
of the key you picked; for the UF1 the editor, then its **USER 1–3** (eight V-Pots and four keys
each); then **all colours**. Click a key on the drawing, a soft key or a USER key. On the UF8
drawing, **SOFT 1–5** light as the UF8 lights them (the bank it has on, in the "chosen"
colour); clicking one, or a bank's SOFT button in the panel, shows that bank and puts it on the
UF8 too (while the UF8 is on DAW Control). (Older links to the Keys or
Soft keys tab land here.)

On every mapping page (DAW Control, Instruments, MIDI CC) the controller sits on the left at
the size the window's height allows, with the panel that edits it right beside it, however
wide the window.

**Follow the controller** (a tick box beside each page's title, on unless you untick it):
touch a UF8 fader, turn a V-Pot or press a soft key and the page picks that control, so you
don't have to find it on the drawing. On Instruments, SOFT 1–5 also pick the page. On Key
Mapping, any key you press on the UF8 or UF1 is picked (switching to that controller), SOFT
1–5 show that soft-key bank, and in a USER mode the UF1's V-Pots and soft keys pick their rows
in the panel. Key Mapping draws the bank shown on the UF8's strip screens and soft keys (click
one to edit it), and the USER mode shown on the UF1's screen.

**UF8 soft-key banks.** On the DAW Control layer, **SOFT 1–5** pick one of five banks for the eight keys above the
strips; the same SOFT key again, or **V-POT**, gives them back their own job (open the
track's instrument). The bank shown is lit amber. In a bank of commands each key has a
label (the top of its strip's screen), a colour, and what a press and SHIFT (UF1) + press
do: a Cubase command or a keyboard shortcut. The starting banks:

| SOFT | Bank | Keys |
|---|---|---|
| 1 | Edit | Undo (SHIFT: Redo), Redo, Save (SHIFT: Save New Version), Split, Glue, Duplicate, Delete, Mute |
| 2 | Windows | MixConsole, Key Editor, Inspector, Lower Zone, VST Instruments, MediaBay, Pool, Close plug-in windows |
| 3 | Markers | Insert marker, previous / next marker, locators to selection, Cycle, to start, to end, Punch In |
| 4 | Channel strip | one control of every track's channel strip across the strips (below) |
| 5 | (empty) | yours to fill |

A command name Cubase doesn't know does nothing; check it against Cubase's Key Commands
(Studio > Key Commands). On the Instruments layer SOFT 1–5 stay the synth pages.

**Channel strip across the strips** (a bank of that kind, SOFT 4 to start with): each
V-Pot works one control of its own track's channel strip, or bus compressor, found as the
UC1 finds it (SSL's exact maps, the plug-in's parameter names, what you taught it or set
on the Plugins page). The keys above the strips pick the control, **PAGE ◀ ▶** step the
pages (filters and HF, mids, LF and levels, dynamics, bus compressor, bus compressor 2),
**SHIFT + a key** turns that strip's plug-in on or off. A track with no such plug-in keeps
its own V-Pot (pan) and readout.

**UF1 USER 1–3.** Hold MODE and press key 2, 3 or 4 for USER 1, 2 or 3. Each has **eight
V-Pots**, the four under the screen twice over (**5-8** flips to V-Pots 5–8 and lights while
it does), and **four keys** above the screen. You give a V-Pot its job in Cubase: open the
MIDI Remote Mapping Assistant, pick UF1 Bridge, put the UF1 in that USER mode and turn the
V-Pot, then click any parameter (a plug-in's, a send, a Quick Control …). The UF1's screen
then shows its name and value; the panel lists all eight per mode, says which are mapped, and
takes a shorter name to show instead. Each key has a label, a colour, and a Cubase command or
a shortcut, with SHIFT; keys with nothing on them stay free for the Mapping Assistant.
(Before v0.27 each USER mode had five banks of keys and no V-Pots; bank 1 carries over, banks
2–5 are gone.)

Saved in `settings.json`: the UF8's banks under `surfaces.uf8.banks` (**Back to the
starting banks** forgets yours), the UF1's under `user_keys`. Labels, colours and shortcuts
apply within seconds; Cubase commands are written into the installed scripts, which Cubase
then reloads (Studio > MIDI Remote Manager > Reload Scripts).

**Key colours and commands** (the controller drawing above)

The UF8 or the UF1 (switch at the top right), drawn with every key in the colour its lamp
shows. Click a key:

- **Colours:** every colour that key shows, each with a swatch to change it and
  **Default** to go back. A colour can belong to one key (TOUCH's blue) or to a group
  (the four insert-slot colours on SEND 1–8, the UF1's EQ-slot green on the keys above
  the screen, the white of every key with a job). **All colours**, under the panel, lists
  them all, including the LAYER keys, the UF1's MODE menu and its USER bank colours.
  Track colours (SEL, the UF8's top soft keys) stay the track's. Colours reach the
  controllers within a couple of seconds, with no restart.
- **Press** and **SHIFT + press** (blue dot on the key): for the keys that fire a fixed
  command (UF8: TOUCH, LATCH, TRIM, QUICK 2 and 3, the zoom pad, the footswitches; UF1:
  the two ◀ ▶ pairs, keys 1 and 2, the NAV cross), choose **As built**, **A Cubase
  command** (its category and name as in Cubase's Key Commands; the list offers common
  ones, or type any) or **A keyboard shortcut** (sent by the bridge to the app in front;
  same syntax as the USER keys). SHIFT is the UF1's SHIFT key. On a key with no SHIFT job
  of its own, SHIFT left alone does what the press does. The zoom pad and NAV cross keys
  change only while their centre key is lit (zoom); unlit they still select tracks and
  scroll. An orange dot marks a key you changed; **Back to as built** undoes it.
- **Jog wheel modes** (UF1): the commands for turning left and right in each mode SCRUB
  steps through.

Shortcuts work at once. A **Cubase command** is bound when Cubase loads the script, so the
app writes your commands into the installed scripts straight away, and Cubase needs them
reloaded: **Studio > MIDI Remote Manager > Reload Scripts** (or restart Cubase). Saved in
`settings.json` under `surfaces`; edited by hand, run `python3 tools/install_scripts.py`
(or press Start in the app) to put your commands into the scripts. Other keys keep their
own jobs (layers, modes, selection); any key can still be given a command in Cubase's
MIDI Remote Mapping Assistant.

## What each controller does

### UF8: eight-channel mixer

| UF8 | Cubase |
|---|---|
| Faders, touch, scribble strips, colours, SEL colour, meters | As in v0.1. Names now use Rea-Sixty's smart abbreviation ("Background Vocals" → "BckgrVcl"). |
| V-Pots | **PAN** key: pan. On stereo tracks with Cubase's **Stereo Combined Panner** the strip shows both edges as numbers, -100 (left) to +100 (right) (*-30 +50*; nothing at full width); turning moves the whole image left / right keeping its width, a **push** switches the V-Pot to the width (*W 60%*, the ring fills from the left as far as the width) and back. **Send/Plugin 1–8** (PLUG-IN off): send 1–8 on all eight strips. The active mode key is lit. In a SEND mode the top line shows the send's destination and the lower line its level (**OFF** when the send is off, **P** in front when it's pre-fader); **push a V-Pot** to switch that send on / off, **SHIFT (UF1) + push** for pre / post. |
| BANK ◄ ► / PAGE ◄ ► | Bank by 8 / shift by 1 |
| Channel encoder | **SHIFT** (UF1) + turn: previous / next track in the project window's list (disabled / hidden tracks too). Without SHIFT: select previous / next **mixer channel on the UF8's strips** (the channels the MixConsole shows, not the project window's track list); at either end of the eight the bank shifts by one and the new channel is selected. **NAV**: move the project cursor. **NUDGE**: move the selected events. **FOCUS**: scroll whatever is under the mouse, like a mouse wheel (plug-in knobs, lists). The mode key is lit; press it again, or press the encoder, to go back to track select. Push: back to track select. |
| AUTO (SELECTION MODE) | **Select the selected mixer channel's track in the Project window**, for when Cubase's *Sync Selection in Project Window and MixConsole* is off: it turns that preference on for a moment, steps the selection to the neighbouring channel and back, and turns it off again (with *Scroll to Selected Track* on, the Project window scrolls to it). The key lights while it runs; windows don't follow on the way. Works for a channel on the UF8's strips. |
| NORM / REC | SEL keys select tracks (NORM) or record-enable them (REC) |
| LAYER 1 / 2 / 3 | DAW Control (mixer) / Instruments (synth) / MIDI CC (orchestral) as built, see below; which key holds which is set in the app (Controllers bar, **Layers**) |
| Footswitches FS1 / FS2 | Play / Record |
| Soft keys 1–5 | **DAW Control: soft-key banks** for the eight keys above the strips (the app's DAW Control > Key Mapping); again, or V-POT, to leave. **Instruments: synth pages**: FILTER · OSC · ENV · MOD · VOICE (see LAYER 2 below), the page shown lit magenta. |
| Read / Write | Automation read / write on the **selected** track: Read green, Write red, dim until on |
| Off | Turns the selected track's automation Read and Write off |
| **PLUG-IN** | Plug-in mode (key lit, **on at start**): the SEND keys become insert slots 1–8, see below |
| Touch | Opens / closes the MixConsole (medium blue) |
| **LATCH** | Disables / enables the selected track(s) (Cubase's Audio › Disable/Enable Track) and keeps it selected (Cubase moves the selection off a track it disables). Enabling a track with an instrument opens its instrument window once the plug-in has loaded. Purple, like the UF1's CYCLE. |
| **TRIM** | Opens / closes the selected track's instrument window (medium blue, like TOUCH). |
| **CHANNEL** | Linked plug-in **and instrument** window on / off (lit = on; **off at start**), see below |
| **FLIP** | The faders take what the V-Pots had (pan, or the send level in SEND mode) and the V-Pots take the volume. Lit while on. Not with effects on the V-Pots, and off (dark) on LAYER 2 and 3. |
| Top soft keys 1–8 (above the strips) | Open / close **that track's instrument** (nothing on tracks without one). SHIFT (UF1) + key: **Channel Settings**, any track. Dim in the track's colour, lit while its window is open, dark over empty strips. With a soft-key bank on (SOFT 1–5): the bank's commands; with a plug-in's pages on the V-Pots: the pages. |
| **QUICK 1** | Learn mode (lit red), see *Learning plug-in maps* |
| **QUICK 2** | Undo; SHIFT (UF1) + QUICK 2: Redo |
| **QUICK 3** | Save; SHIFT (UF1) + QUICK 3: Save New Version |
| Zoom pad | As in SSL 360: centre key **lit** = zoom in/out horizontally and vertically. Press the centre key (unlit) for **navigate**: up/down select the previous/next track, left/right scroll the timeline under the mouse pointer |
| Key lamps | Keys with a job are dim white; keys without one are dark. Keys bound to a Cubase on/off light up. Colours: LAYER 1 / 2 / 3 three close blues, very light to deeper (dark until Cubase connects), TOUCH medium blue, READ green, WRITE red, PLUGIN and CHANNEL dim green when on. Insert slot keys: channel strip light teal, EQ light blue, compressor light green, reverb / delay / modulation light purple, anything else white. |
| Strip keys | SEL in the track's colour (lit when selected). SOLO and CUT dim white, yellow / red when on. |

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

#### Screen colours

In the mixer view each screen shows its own track's colour. While a plug-in
is open, and on LAYER 2 and LAYER 3, every screen shows the selected track's
colour, so it's clear the V-Pots and faders belong to that one track.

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

**Changing the CCs:** edit `settings.json` (created next to this README the
first time the bridge runs). Each fader is `[CC number, "Name"]`. Add your own
profiles beside `Spitfire` and `General`, set `"profile"` to the one you
want, and restart the bridge.

#### Plug-in mode

Press **PLUG-IN**. The eight SEND keys now show the selected track's insert
slots 1–8: **lit** = plug-in active, **dim** = bypassed, **off** = empty. The
colour says what kind of plug-in it is: **amber** channel strip, **blue** EQ,
**red** compressor, **purple** reverb, delay or modulation, **white** anything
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
- Learned maps are stored by the bridge in **`maps.json`** next to this
  README, keyed by the plug-in's VST3 class ID. They apply in every project and
  to every instance, and survive renaming or moving the plug-in.
- A plug-in the UC1 normally ignores (a saturator, a multiband) takes the
  section of the first knob you teach it: centre knobs → bus compressor
  section, others → channel strip section.
- Learning also works for LAYER 2 instruments (on the V-Pots), including Kontakt. A control
  learned on a synth page belongs to that page.

#### Linked plug-in window (CHANNEL key)

Like Logic's linked plug-in window. With **CHANNEL** lit, the open plug-in
window follows the selected track: with insert 2 open, selecting another
track (on the UF8, the UF1, the UC1 or with the mouse) closes it and opens
that track's insert 2. The UC1 or the V-Pots follow along.

- A track with nothing in that slot shows no window; the next track that has
  one opens it again.
- A window you open with the mouse becomes the one that follows.
- Closing the window (its slot key, or the window's close button) stops
  following until you open another.
- Press **CHANNEL** to turn it off: windows then stay put when you change
  tracks.
- Cubase puts each window where that plug-in's window was last; the script
  can't move windows.
- **Instruments too, independently.** Open the selected track's instrument
  window (its "e" button, or Edit Instrument) and it follows the selection on
  any layer; close it by hand and it stops. The followed insert works on its
  own, so both windows can be open and both move to the new track. An audio
  track shows no instrument; the next instrument track opens one again.
- A track change works in two steps, about 150 ms apart: first the windows
  close (Cubase's **Close All Plug-in Windows** while an instrument follows,
  which also closes any other plug-in window you opened by hand; otherwise
  just the followed insert), then the new track's windows open (the
  instrument with Cubase's **Edit VST Instrument** command).
- If SEL ever selects more than one track, check the MixConsole for a link
  group with "Selection" linked: that was the cause of the multi-selection
  chased through v0.10.1-0.10.8.
- Each step is written to the MIDI Remote script console as "UF8 instrument
  follow: ...".

### UC1: channel strip + bus comp for the selected track

The UC1 follows Cubase's selected track and checks its inserts. The channel
strip section takes the first **EQ or channel strip**, and the centre bus
compressor section takes the first **compressor**. Opening a plug-in from
the UF8 slot keys switches its section to that plug-in.

- **SSL plug-ins** (Channel Strip 2, 4K B/E/G, 360 Link, Bus Compressor 2)
  use exact maps, including the channel-strip keys.
- **Other plug-ins are mapped by what their controls are called**, with no
  setup. Tested against these:
  - Compressors (centre knobs): 1176 family, LA-2/LA-2A/LA-3A, Distressor,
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

**BUS COMP encoder** (the small knob beside the screen): turn it to put the bus
compressor section on another track's SSL bus compressor, as SSL 360 does. The screen
lists the previous / chosen / next one while you turn; SELECTED (the first entry)
goes back to following the selected track. While one is chosen, the bus comp knobs,
BUS COMP IN and the GR meter stay on it, and the channel strip still follows the
selected track. The UC1 finds that track in the MixConsole by stepping a hidden
one-channel bank, which can take a moment on big projects.

- **SSL plug-in meters** (no setup; SSL 360 must be quit): the COMP / GATE
  LEDs show an SSL channel strip's own gain reduction, the input meter its
  input level, and the needle an SSL Bus Compressor's gain reduction.

**Centre panel: SSL 360's menus.** The second (BC) encoder moves through a
menu, a push or CONFIRM selects, BACK goes up a level.

| Key | What it does |
| --- | --- |
| **BACK** | **EXTENDED FUNCTIONS** of the channel-strip plug-in: SSL's own list for each SSL strip (Comp Mix, Pre, Mic, Impedance, Filters, Pan, Width, Out Trim, A/B, HQ, Analogue VCA, Width Mode / Freq, Auto Make-up and offset; the Harrison 32C's solos, emphasis and side-chain sources). Turn to choose, push to adjust (the name goes green; FINE for small steps), push again to choose another. Any other strip lists its controls that aren't on a knob. BACK again: main screen. |
| **ROUTING** | The SSL strip's process order: turn through SSL's ten orders and each one's 'b' version (external side-chain), shown on the routing graph. On the Harrison 32C, its Routing switch. ROUTING again: main screen. |
| **PRESETS** | SSL's own preset library for the channel strip or the bus compressor (turn to choose when the track has both; CONFIRM). Opens in the folder of the loaded preset; turn to choose, CONFIRM opens a folder or loads the preset (the plug-in loads it itself, so it shows the preset's name), BACK goes up a folder. SSL plug-ins only: Cubase doesn't let scripts load other plug-ins' presets. |
| Encoder **push** | **TRANSPORT**: the encoder moves the cursor, CONFIRM plays, BACK stops; push again for the main screen |
| **360** / magnifier | Open / close the channel strip's / the bus compressor's window |

Not done: the BC encoder doesn't jump between bus-comp tracks in the main
screen, and the gate/comp knobs do nothing in Cubase-strip mode.

### UF1: selected channel + transport

| UF1 | Cubase |
|---|---|
| Fader (motorised, touch), name, colour, dB, track number | Selected track |
| Pot above the fader | Pan (bar + value line) |
| SOLO / CUT | Selected track, lit |
| V-Pots 1–4 + big display | On a track with an instrument: **Cutoff · Reso · Env Amt · Drive** (the UF8's LAYER 2 FILTER page, whatever the UF8 shows). Otherwise **Focus Quick Controls** 1–4: name, value and bar for whatever has focus |
| Channel encoder, BANK ◄ ► | Previous / next track |
| RWD · FFW · STOP · PLAY · REC · CYCLE · CLICK | Transport |
| Clock display | Cubase's primary time display |
| Keys 1 and 2 above the transport | Show / hide the Channel left zone / the Inspector left zone |
| ◄ / ► (both pairs: the arrows by the nav block and the ones above the transport) | Previous / next marker |
| NAV cross | Same as the UF8 zoom pad: centre lit = zoom; unlit = up/down select tracks, left/right scroll the timeline |
| MASTER | Fader, name and CUT switch to the main output; press again for the selected track. Lit while on. |
| SCRUB | **Jog wheel mode**: Cursor → Markers → Events (nudge selected events) → Zoom → Tracks → Cursor. The colour bar shows JOG + the mode; SCRUB is lit when not Cursor. |
| SHIFT | Held with a UF8 slot key: bypass. Lit while held. |
| Key lamps | Keys that do something are dim white, keys without a job are dark. Cycle, Click and the transport light up from Cubase: PLAY green, RECORD red, CYCLE purple |
| **MODE** (hold) | The mode menu on the four keys above the screen: **1 = EQ**, **2–4 = USER 1, USER 2, USER 3** (lit while chosen). Press a key while holding MODE to choose (press it again for no mode); let go of MODE to close the menu. EQ mode is on at start. |
| V-Pots 1–4 and 5-8, **USER 1–3** | **User V-Pots**: eight in each USER mode, two pages of four; **5-8** flips the page (*V-POTS 5-8* shows for a moment, and the header says which page). Each one is free for **Cubase's MIDI Remote Mapping Assistant** (UF1 Bridge: two rows of four per USER mode, at the right); the screen shows the name and value of what you mapped, or your own name for it. |
| Soft keys 1–4, **USER 1–3** | **User keys**: four in each USER mode. Each key shows its label and colour from `settings.json` (*USER 1.3* when it has none) and lights while held. A key can **fire a keyboard shortcut** (or a sequence) or a Cubase command, set on Key Mapping, and every key also appears in **Cubase's MIDI Remote Mapping Assistant** for UF1 Bridge (a row of four per USER mode), where you can give it any Cubase command, macro or Logical Editor preset. |
| Soft keys 1–4 (above the screen), **EQ mode** | Keys 1–4 are **insert slots 1–4**; the **5-8** key switches them to slots 5–8 (5-8 lit). A new track starts on slots 1–4, or on 5–8 when only those hold EQs. A slot holding an EQ shows its name under the key (*Pultec EQP-1A*, *4K E*): **dark** = no EQ in that slot, **dim white** = bypassed, **dim green** = active, **bright green** = active and the one selected (on the graph, the UC1 and the windows). **Press**: open / close its window and select it. **SHIFT + press**: bypass / activate. Pultec-style EQs get a key but can't be drawn. |
| Strip soft key | As the selected track's top soft key on the UF8: its instrument; SHIFT + key: Channel Settings. Dim in the track's colour, lit while a window is open. |
| SOLO / CUT | Dim white; yellow (SOLO) or red (CUT) when on, as on the UF8. |
| FLIP | The UF8's FLIP (same lamp). The UF1's fader flips with it: it takes the selected track's pan (or send level in a SEND mode) and the pot above it the volume (the screen line reads Vol). MASTER is never flipped. |
| **EQ graph** (big display) | The EQ curve of the selected track: its first EQ or channel-strip insert that is switched on, otherwise Cubase's own channel EQ (when that is on). Moves as you turn the EQ, from any surface or the mouse. Flat when the track has none. |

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

`settings.json` is created next to this README the first time the bridge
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
| `surfaces` | empty | Your UF8 and UF1 key colours and commands: easiest in the app (**Key Mapping**), see there. `uf8.banks`: the five soft-key banks (Key Mapping, UF8), each `{"name", "kind": "strip" for the channel strip, "keys": [{"label", "colour", "press", "shift"}, ...]}`. `uf8` / `uf1`: `colours` (`{"Touch": "red", "Slot: EQ": [80, 160, 255]}`, the names Key Mapping shows), `keys` (`{"Quick 2": {"press": {"cubase": ["Edit", "Undo"]}, "shift": {"keys": "cmd+shift+z"}}}`), and for the UF1 `jog` (`{"Cursor": {"ccw": ["Transport", "Nudge Cursor Left"], "cw": [...]}}`). Colours apply within a couple of seconds; a Cubase command needs `python3 tools/install_scripts.py` (or Start in the app) and a reload of the scripts in Cubase. |
| `layers` | DAW Control, Instruments, MIDI CC | What the UF8's LAYER 1, 2, 3 keys hold: `{"keys": ["daw", "instruments", "midicc"]}` in any order, each once (the app's **Layers**). |
| `user_vpots` | empty | Your names for the UF1's USER V-Pots: `user1` … `user3`, eight each, `{"label": "Verb Mix"}` (empty = the name Cubase reports). |
| `user_keys` | empty | The UF1's USER 1–3 keys (the app's DAW Control > Key Mapping): USER 1 `bank1`, USER 2 `user2_bank1`, USER 3 `user3_bank1`, four keys each (other banks from before v0.27 are ignored), `{"label": "Mixer", "colour": "blue", "keys": "f3"}`, or `"cubase": ["Devices", "Mixer"]` for a Cubase command, and `"shift": {"keys": ...}` / `{"cubase": [...]}` for SHIFT + the key. `keys` is a shortcut for the app in front, or a sequence: `"cmd+k, wait 200, enter"` (modifiers `cmd shift alt ctrl`; keys a–z, 0–9, f1–f20, enter, tab, space, esc, arrows, num0–num9 …). Colours: white red orange yellow green cyan blue purple magenta pink, or `[r, g, b]`. Re-read a couple of seconds after you save; no restart. Shortcuts need the same Accessibility permission as FOCUS mode. |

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
3. The bridge saves a text file in the **`scans`** folder next to this README,
   named after the time and the track. The Terminal / log shows the path.
4. Repeat for each track. To add the plug-ins to the library, see
   `library/scans/README.md`.

The scan only reads. It changes nothing in Cubase or in the plug-ins.

## Customizing

Most of the mapping can be changed in the SSL Bridge app (Instruments, Plugins, MIDI CC and
Keys pages); your changes are saved next to this README and are never overwritten by an update.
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

## Known limits

- Developed and tested on one setup (UF8, UF1 and UC1, Cubase 16 Pro, macOS on Apple
  silicon). Other Cubase versions, controller combinations or firmware may behave differently.
- Only one program can own the controllers: SSL 360° (including `SSL360Core`) must be quit
  while the bridge runs.
- The UC1 binds plug-in controls through Cubase's direct-access API. When a plug-in names its
  parameters unexpectedly, a knob may not bind and its ring stays dark; map it in the app.
- A few Cubase command names (marker locate, nudge, zoom, deactivate all solo) are best
  guesses. If a key does nothing, assign it in Cubase's Mapping Assistant.
- The mixer, left-zone and window keys can't show whether the window is open (Cubase doesn't
  tell scripts), so they stay dim.
- Cubase doesn't let scripts set Quick Control assignments, so the synth pages drive the
  instrument's parameters directly.
- Loading and removing plug-ins in slots needs Cubase 15.0.20 or later. Cubase's scripts
  can't reorder plug-ins (as far as is known), create tracks or set routing.
- The Mixer page shows gain reduction only for SSL's plug-ins (Cubase doesn't give scripts
  any other plug-in's gain reduction).
- FOCUS and timeline scrolling send mouse-wheel events, which needs macOS Accessibility
  permission for the program running the bridge.

See `CHANGELOG.md` for the history of changes.

## Files

```
bridge/
  ssl_bridge.py      entry point: supervisor, hot-plug, self test (--test)
  app.py             the SSL Bridge app (Start / Stop, mirror window)
  core/              common.py (USB device, MIDI ports, logging), settings.py, paths.py
  protocol/          what goes over USB and to the scripts:
                       uf8_protocol.py, uf1_protocol.py, uc1_protocol.py  frame builders / parsers
                       uf8_fader.py      reading a fader under the hand (Rea-Sixty's Uf8Fader.h)
                       commands.py       every SysEx between the bridge and the Cubase scripts
                       *_init_data.py, uf8_global_leds.py  generated from Rea-Sixty's captures
  surfaces/          uf8.py, uf1.py, uc1.py: one controller each (state, input, painting);
                     each documents its plain-MIDI side at the top. The UF8 is split:
                     uf8_paint.py (drawing), uf8_layer3.py (MIDI CC layer), uf8_banks.py
                     (soft-key banks), uf8_device.py (USB), uf8_common.py (constants)
  services/          lights (brightness, dim, sleep), keys (keystrokes), scroll (mouse wheel),
                     maps (plug-in maps: learned and from the app), cubase_commands (Cubase's command list, for the app), surface_config (your UF8 /
                     UF1 key colours and commands), plugin_library,
                     instrument_maps (LAYER 2), plugin_names, plugin_kinds, vst3_inventory,
                     sslcore (SSL plug-ins' own meters), ssl_presets, eq_curve,
                     mixer (the Mixer page's state, its actions to the UF8 script, the
                     plug-in browser's list)
  ui/                mirror.py (state decoded from the frames, served on 127.0.0.1:8760),
                     session.py (recording sessions; exports)
                     and web/ (the mirror page; mapping.html: DAW Control (Key Mapping: keys.js
                     with softkeys.js, Plugins), Instruments, MIDI CC; drawn by faces.js; the command browser: cmdpicker.js;
                     mixer.html / mixer.js / mixer.css: the Mixer page; icons.js: shared key
                     icons; src/mirror/ and src/mapping/: the parts mirror.js and mapping.js
                     are built from)
cubase/src/UF8|UF1|UC1/   the three MIDI Remote scripts in parts (NNN_<part>.js, joined in name
                     order); edit these
cubase/shared/       plugin_roles.js, the plug-in role engine all three scripts include;
                     ssl_plugin_maps.js, SSL's plug-ins knob by knob (the UC1 and UF8 include it)
cubase/Community/*/  the built scripts Cubase loads (tools/build_scripts.py; don't edit)
docs/                cubase-protocol.md, written from protocol/commands.py; images/, the
                     screenshots in this README
library/             plugins/ (each plug-in's controls, by class ID), instrument_defaults.json
                     (LAYER 2 starting maps), plugin_defaults.json (what the UC1 and the EQ
                     graph do by themselves), cc_presets.json (MIDI CC profiles), baseline/
                     (default plug-in names, kinds and links), scans/ (scans to add: see its README)
tests/               run.py runs everything (see Tests)
assets/              SSLBridge.icns, the app's icon (a UF8 screen: tools/make_icon.py)
tools/               build_scripts.py (joins the script and page parts), gen_protocol_doc.py, make_icon.py,
                     build_library.py + auto_defaults.js + run_engine.js (the library),
                     import_installed.py (another copy's scans and settings into the library),
                     install_scripts.py (the scripts into Cubase, with your key commands),
                     session_video.py (a recorded session to video), demo_compose.py
                     (that video over a Cubase screen recording)
settings.json, maps.json, instrument_maps.json, plugin_names.json,
plugin_kinds.json, plugin_links.json, vst3_inventory.json  yours (created when first needed)
plugin_auto.json                      starting maps worked out for scans made since the build
sessions/                             your recorded sessions and their videos
```

- `setup.sh`, `run.sh`, `agent.sh`

## Tests

`python3 tests/run.py` runs every test without the controllers or Cubase:

- the built Cubase scripts and page scripts match their parts in `cubase/src/` and
  `bridge/ui/web/src/` (run `tools/build_scripts.py`
  after editing a part).

- `tests/py/`: the bridge with fake USB (faders, idle dimming, LAYER 2, and a check that both
  sides' SysEx matches `bridge/protocol/commands.py`).
- `tests/js/`: the Cubase scripts on a mock of the MIDI Remote API, with plug-in scans in
  `tests/fixtures/`. Each case's output is compared with `tests/js/expected/`; after a
  deliberate change, check the difference and accept it with `--update`.

`python3 tests/run.py fader` runs only tests whose name contains "fader". The JavaScript
tests need Node.js.

## Security and privacy

- **Nothing leaves the Mac.** The app (127.0.0.1:8759) and the bridge's mirror
  (127.0.0.1:8760) listen on this Mac only.
- **Only SSL Bridge's own pages can change anything.** A web page open in your browser can
  still reach 127.0.0.1, so both servers refuse a change (loading or removing plug-ins,
  recording, Start / Stop, saving keys, maps or settings) that comes from another web site,
  and refuse any request addressed to a DNS name rather than 127.0.0.1 or localhost (DNS
  rebinding). Other sites can't read the state (track names, plug-ins) either: the servers
  only allow local pages to read their answers. A program running on the Mac can still use
  them, as it could the rest of your account. See `bridge/core/httpsec.py`.
- **Keyboard shortcuts** fire only when you press a key on the controllers, at most 64
  steps a key, waits of at most 5 seconds each.
- **Your projects stay yours.** Raw plug-in scans list your tracks, so they are never part of
  the shared library (`library/scans/*.txt` is ignored by git). The library keeps each
  plug-in's controls, with no track names. Your `settings.json`, maps, scans, sessions and
  Cubase's key commands stay in your folder and out of git.

## Contributing

Issues and pull requests are welcome: bug reports (with the Terminal output or the log at
`~/Library/Logs/SSL-Cubase-Bridge.log`), scans of plug-ins that map badly, new synth
profiles and MIDI CC profiles. Please run `python3 tests/run.py` before opening a pull request.

## Credits and licences

- The USB protocol knowledge, the UF1 EQ graph (`bridge/services/eq_curve.py`) and the SSL 360
  Core stand-in (`bridge/services/sslcore.py`) come from
  [Rea-Sixty](https://github.com/acklin83/Rea-Sixty) by Frank Acklin, MIT licensed. Every frame
  builder and parser used here was checked byte for byte against Rea-Sixty's C++.
- The segment font on the UF1 screen is [DSEG](https://www.keshikan.net/fonts-e.html) by
  keshikan, SIL Open Font License 1.1.
- Full texts are in `LICENSE-THIRD-PARTY`; this project's own licence is in `LICENSE`.

Not affiliated with, endorsed by or sponsored by Solid State Logic or Steinberg. "SSL",
"SSL 360°", "UF8", "UF1" and "UC1" are trademarks of Solid State Logic; "Cubase" is a
trademark of Steinberg Media Technologies. Talking to the hardware outside SSL's software
may affect your warranty.
