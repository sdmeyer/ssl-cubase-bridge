# SSL Cubase Bridge

**SSL's UF8, UF1 and UC1 integrated with Cubase (macOS), with no MCU and no SSL 360°.**

![The Mixer page: every channel with its inserts, plug-in controls and fader](docs/images/mixer.png)

**Videos:** [the SSL Bridge playlist on YouTube](https://www.youtube.com/playlist?list=PLc6wHvnLZdnQ):
demos of the bridge, the app and the Mixer. More of the app in [Screens](#screens) below.

The bridge talks to the controllers over USB and to Cubase through three MIDI Remote
scripts, so each controller does what it's best at:

```
Cubase ── 3 MIDI Remote scripts ──(virtual MIDI: "UF8 Bridge", "UC1 Bridge", "UF1 Bridge")── bridge ──(vendor USB)── UF8 · UC1 · UF1
```

- **Mixing & DAW control:** UF8 faders, V-Pots, mutes, solos and selection follow Cubase's
  MixConsole, with track names, colors and meters; the UF1 has the selected track's fader,
  the transport, jog wheel, timecode and an EQ graph.
- **Plug-in control on the UC1:** SSL channel strips and bus compressors map exactly; other
  plug-ins are mapped automatically by what their controls are called, and you can make
  your own maps in the app.
- **Instrument control:** synths on UF8 LAYER 2 (filters, oscillators, envelopes,
  modulation, voicing on soft-key pages); sampled instruments on LAYER 3, with the faders
  sending MIDI CCs (dynamics, expression, vibrato and more) and built-in profiles for
  Spitfire Audio and others.
- **The SSL Bridge app:** Start / Stop, a live mirror of the three controllers, a **Mixer** page
  (every channel of the MixConsole, in narrow, normal or wide strips and a look you choose, with its inserts, plug-in controls, routing, sends and fader; add, replace,
  bypass or remove plug-ins, copy their settings from track to track, and, experimental, spill a VCA), mapping pages for instruments, plug-ins
  and MIDI CC, your own UF8 and UF1 key colors and commands, and session recording with
  playback and video export.

Status: **beta** (v0.74.0). It is developed and used on one setup: a UF8, UF1 and UC1 with
Cubase 16 Pro on an Apple silicon Mac, and is now being tried on others ([Beta testing](docs/beta-testing.md)).
Please open an issue when something doesn't work.

*An independent community project, not affiliated with or endorsed by Solid State Logic or
Steinberg.*

## Screens

Click a picture for full size. Each page is described in the
[User guide](docs/user-guide.md#mapping-in-the-app-controllers-daw-control-instruments-midi-cc).

| | |
|---|---|
| **Controllers**: the UF8, UF1 and UC1 mirrored live<br>[![Controllers](docs/images/controllers.png)](docs/images/controllers.png) | **Mixer**: inserts, plug-in controls, faders<br>[![Mixer](docs/images/mixer.png)](docs/images/mixer.png) |
| **DAW Control > Key Mapping**: UF8 keys and soft-key banks<br>[![Key Mapping, UF8](docs/images/daw-control-key-mapping.png)](docs/images/daw-control-key-mapping.png) | **DAW Control > Key Mapping**: UF1 keys and USER modes<br>[![Key Mapping, UF1](docs/images/daw-control-key-mapping-uf1.png)](docs/images/daw-control-key-mapping-uf1.png) |
| **DAW Control > Plugins**: what each plug-in puts on the UC1 and the UF1's EQ graph<br>[![Plugins](docs/images/daw-control-plugins.png)](docs/images/daw-control-plugins.png) | **Instruments**: UF8 LAYER 2, synth pages<br>[![Instruments](docs/images/instruments.png)](docs/images/instruments.png) |
| **The Mixer's looks**: smooth or textured, panels in gray or color<br>[![Looks](docs/images/mixer-looks.png)](docs/images/mixer-looks.png) | **The Mixer's Options**: parts, look, layout, app<br>[![Options](docs/images/mixer-options.png)](docs/images/mixer-options.png) |
| **MIDI CC**: UF8 LAYER 3, CC profiles<br>[![MIDI CC](docs/images/midi-cc.png)](docs/images/midi-cc.png) | **Spill** (experimental): a VCA and its tracks<br>[![Spill](docs/images/mixer-spill.png)](docs/images/mixer-spill.png) |

## Requirements

- macOS, with Python 3.9 or later (`/usr/bin/python3` is fine) and, for the tests, Node.js.
- Cubase 12 or later (MIDI Remote); developed on Cubase 16 Pro.
- An SSL UF8, UF1 or UC1: any one of them, or any combination
  ([what works with which](docs/user-guide.md#which-controllers-do-what)).
- SSL 360° quit while the bridge runs (see below).

## Quick start

```
git clone https://github.com/sdmeyer/ssl-cubase-bridge.git
cd ssl-cubase-bridge
./setup.sh                 # Python environment and the Cubase scripts
./run.sh --test            # hardware self test, no Cubase (quit SSL 360° first)
./run.sh                   # then open Cubase
```

`./agent.sh install` runs the bridge in the background from then on. The
[User guide](docs/user-guide.md) explains each step, and the SSL Bridge app (`./setup.sh` puts
it in your Applications folder) does Start / Stop and much more.

**Before you start:** quit SSL 360°, including its `SSL360Core` background process, and turn
off its start at login. Only one program can own the controllers.

## Updating

The app tells you when a new version is out (a line at the bottom; About turns the
check off).

If you cloned with git, updating is a pull. Your settings, maps, scans and the Cubase script
links (`cubase/Live/`) aren't part of the repository, so an update never touches them.

1. Quit the SSL Bridge app (or stop the background bridge: `./agent.sh uninstall`).
2. In the bridge folder: `git pull`.
3. Open the app: it starts the bridge and updates the three Cubase scripts by itself. When Cubase
   needs to reload them, the app says so: **Studio > MIDI Remote Manager > Reload Scripts**.
   Run `./setup.sh` again only when the release notes say so.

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
[The SSL Bridge app](docs/user-guide.md#the-ssl-bridge-app-start--stop-and-an-on-screen-mirror)).

## Documentation

| | |
|---|---|
| [User guide](docs/user-guide.md) | Setup step by step, the app's pages, what each controller does, settings |
| [Troubleshooting](docs/troubleshooting.md) | The common problems and their fixes |
| [Known limitations](docs/known-limitations.md) | What it can't do yet, and why |
| [Security and privacy](docs/privacy.md) | What stays on your Mac, the update check, diagnostics |
| [Beta testing](docs/beta-testing.md) | Trying it on your setup: what to check and how to report |
| [Developing and releasing](docs/developing.md) | Files, tests, versions, releases, contributing |
| [Design system](docs/design-system.md) | What the app's pages are made of, and which part is for what |
| [Cubase protocol](docs/cubase-protocol.md) | The SysEx between the bridge and the Cubase scripts |
| [Changelog](CHANGELOG.md) | Every version's changes |

## Getting help

Look in [Troubleshooting](docs/troubleshooting.md) first. Then
[open an issue](https://github.com/sdmeyer/ssl-cubase-bridge/issues/new/choose) with
**Options > About > Copy diagnostics** from the app pasted in: it has the versions and the log, with
nothing personal.

## Contributing

Issues and pull requests are welcome; see [Developing and releasing](docs/developing.md).

## Credits and licences

- The USB protocol knowledge, the UF1 EQ graph (`bridge/services/eq_curve.py`) and the SSL 360
  Core stand-in (`bridge/services/sslcore.py`) come from
  [Rea-Sixty](https://github.com/acklin83/Rea-Sixty) by Frank Acklin, MIT licensed. Every frame
  builder and parser used here was checked byte for byte against Rea-Sixty's C++.
- The segment font on the UF1 screen is [DSEG](https://www.keshikan.net/fonts-e.html) by
  keshikan, SIL Open Font License 1.1.
- The app's lettering uses [TeX Gyre Heros](https://www.gust.org.pl/projects/e-foundry/tex-gyre) by the GUST
  e-foundry (GUST Font License) and [Cabin](https://github.com/impallari/Cabin) by Impallari Type (SIL Open Font License 1.1).
- Full texts are in `LICENSE-THIRD-PARTY`; this project's own licence is in `LICENSE`.

Not affiliated with, endorsed by or sponsored by Solid State Logic or Steinberg. "SSL",
"SSL 360°", "UF8", "UF1" and "UC1" are trademarks of Solid State Logic; "Cubase" is a
trademark of Steinberg Media Technologies. Talking to the hardware outside SSL's software
may affect your warranty.
