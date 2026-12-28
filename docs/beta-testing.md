# Beta testing

The bridge is developed on one setup: a UF8, UF1 and UC1 with Cubase 16 Pro on an Apple silicon
Mac. Before 1.0 it needs trying on others. If you have any of SSL's UF8, UF1 or UC1 and Cubase
on a Mac, this page is how to help. It takes about an hour, and you can go back to SSL 360° at
any time.

## Who's most useful

Any of these, which haven't been tried yet:

- **One controller on its own**: a UF8 only, a UF1 only, a UC1 only, or any two of them.
- **Cubase 14 or 15** (or 13, 12), and **Artist** as well as Pro.
- **An Intel Mac**, or an older macOS.
- Different SSL 360° firmware versions (SSL 360° shows them).

## Before you start

- Note your SSL 360° version and the controllers' firmware (SSL 360° shows them), then quit
  SSL 360° and its `SSL360Core` process (Activity Monitor).
- Back up your Cubase MIDI Remote folder if you've made your own scripts:
  `~/Documents/Steinberg/Cubase/MIDI Remote/`.

## 1. Install as a new user would

The most useful test of all is installing with only the README to go on. Write down anything
that was unclear or went wrong, however small.

1. Follow the README's [Quick start](../README.md#quick-start) exactly as written.
2. Open **SSL Bridge** from Applications; it starts the bridge by itself.
3. Open Cubase. Within a few seconds the UF8's screens should show your track names.

Write down: how long it took, every message or error you saw, every step you had to guess.

**Cleanest of all (optional):** do it in a new macOS user account (System Settings > Users &
Groups), which has no Python setup or Homebrew of its own. It shows what a first-time user
meets.

## 2. Try each part

Tick what works; note what doesn't, with the steps that make it happen.

**UF8 (if you have one)**
- [ ] Faders, mutes (CUT), solos and SEL follow Cubase; names, colors and meters show
- [ ] BANK and CHANNEL step through the tracks
- [ ] PLUG-IN: the SEND keys show the selected track's inserts; a press opens the plug-in
- [ ] LAYER 2 with an instrument track selected: SOFT 1–5 pages drive the instrument
- [ ] LAYER 3: the faders send MIDI CC to a record-enabled instrument track
- [ ] No UF1? Hold FINE (it lights) and press a SEND key in PLUG-IN mode: the insert is bypassed;
  FINE + QUICK 2 redoes; the Mixer page shows Cubase's time

**UF1 (if you have one)**
- [ ] The selected track's fader, pan, SOLO and CUT
- [ ] Transport keys, the jog wheel, the timecode display
- [ ] The EQ graph shows the selected track's EQ

**UC1 (if you have one)**
- [ ] An SSL channel strip plug-in: every knob and key works, the meters move
- [ ] Another EQ or compressor: knobs bind to the matching controls
- [ ] The bus compressor section on an SSL bus compressor

**The app**
- [ ] Controllers page mirrors the controllers live
- [ ] Mixer page: inserts, plug-in controls, bypass, add / replace / remove a plug-in
- [ ] Mixer page: scroll to a channel past the UF8's eight; click its screen: the UF8 goes there
- [ ] Mixer page: narrow, normal and wide strips (**W**); **Options > Look**: textures, panels, colors; they stay after a restart
- [ ] Copy a plug-in's settings to the same plug-in on another track, then Undo
- [ ] Spill a VCA (experimental) with the MixConsole open and closed, and back: its limits are in the [User guide](user-guide.md#spill-experimental)
- [ ] DAW Control > Key Mapping: change a key's color; it changes on the controller
- [ ] Key Mapping: a key you press on the controller opens in the **Key** tab, a soft key in **Soft keys**
- [ ] Options > About > Copy diagnostics: paste it somewhere and check it has nothing personal

## 3. Break it on purpose

With the bridge running and Cubase open:

- [ ] Unplug a controller for ten seconds, plug it back in (the app should say it dropped, and
  it should come back by itself)
- [ ] Sleep the Mac for a few minutes, wake it
- [ ] Quit Cubase and open it again
- [ ] In Cubase: Studio > MIDI Remote Manager > Reload Scripts
- [ ] Stop and Start the bridge in the app while Cubase is open

## 4. Leave it running (soak test)

Run this in Terminal, in the bridge's folder, while you work normally for a few hours:

```
python3 tools/soak.py --hours 4
```

It samples the bridge's CPU and memory and notes every controller drop. At the end it prints a
summary and leaves a `soak-….csv` file. Attach both if anything looks wrong (memory that keeps
growing, a controller that dropped by itself, the bridge not answering).

## 5. Report

[Open an issue](https://github.com/sdmeyer/ssl-cubase-bridge/issues/new/choose) for each
problem, with **Options > About > Copy diagnostics** pasted in. For the overall report (what worked, the
install notes), one issue titled "Beta report: <your setup>" is perfect.

## Going back to SSL 360°

Stop the bridge in the app (and `./agent.sh uninstall` if you installed the background agent),
then open SSL 360°. The bridge changes nothing on the controllers. To remove it completely,
delete the bridge's folder, `~/Applications/SSL Bridge.app` and the three `*_Bridge` folders in
`~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/Community/`.
