# Developing and releasing

How the project is laid out, how to test it, and how a version is released.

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
                     cubase_window (the MixConsole made Cubase's active window, for spill), mixer (the Mixer page's state, its actions to the UF8 script, the
                     plug-in browser's list)
  ui/                mirror.py (state decoded from the frames, served on 127.0.0.1:8760),
                     session.py (recording sessions; exports)
                     and web/ (the mirror page; mapping.html: DAW Control (Key Mapping: keys.js
                     with softkeys.js, Plugins), Instruments, MIDI CC; drawn by faces.js; the command browser: cmdpicker.js;
                     mixer.html / mixer.js / mixer.css (finish.css: texture and panels, Options > Look; system.css: the parts every page shares, see [Design system](design-system.md)): the Mixer page; bar.js: the top bar on every page (More, Start / Stop,
                     room for the notes); theme.js and light.css: dark or light; look.js: how a lamp,
                     "on", "picked" and "yours" look on every page; icons.js: shared key
                     icons; src/mirror/ and src/mapping/: the parts mirror.js and mapping.js
                     are built from)
cubase/src/UF8|UF1|UC1/   the three MIDI Remote scripts in parts (NNN_<part>.js, joined in name
                     order); edit these
cubase/shared/       plugin_roles.js, the plug-in role engine all three scripts include;
                     ssl_plugin_maps.js, SSL's plug-ins knob by knob (the UC1 and UF8 include it)
cubase/Community/*/  the built scripts Cubase loads (tools/build_scripts.py; don't edit)
docs/                cubase-protocol.md, written from protocol/commands.py; images/, the
                     screenshots in the README and the guide (of a made-up session)
library/             plugins/ (each plug-in's controls, by class ID), instrument_defaults.json
                     (LAYER 2 starting maps), plugin_defaults.json (what the UC1 and the EQ
                     graph do by themselves), cc_presets.json (MIDI CC profiles), baseline/
                     (default plug-in names, kinds and links), scans/ (scans to add: see its README)
tests/               run.py runs everything (see Tests)
assets/              SSLBridge.icns, the app's icon (four strips: tools/make_icon.py); launcher.c, the app's program
                     (setup.sh builds it, so macOS lists the app by its name)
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

`python3 tests/run.py --ui` also opens the app's pages in Chrome (`tests/ui/pages.py`; needs
`pip install playwright`, and the bridge stopped). It runs in a temporary copy, so your settings
and maps are safe.

`python3 tests/run.py fader` runs only tests whose name contains "fader". The JavaScript
tests need Node.js.

On GitHub every push runs the same checks (`.github/workflows/tests.yml`).

## Versions

Versions are `MAJOR.MINOR.PATCH`:

- **PATCH** (0.34.1): fixes and small changes in the bridge or the app. Never needs the Cubase
  scripts reloaded, never changes `settings.json`'s layout.
- **MINOR** (0.35.0): new features. May change the Cubase scripts (the app then asks for
  Reload Scripts by itself) or add to `settings.json` (old files are upgraded, with a backup).
- **MAJOR** (1.0.0, 2.0.0): a change you have to act on, such as running `./setup.sh` again or a
  new macOS or Cubase requirement. The release notes say what to do.

Each release's notes are its entry in `CHANGELOG.md`. Say there when a version changes the
scripts or needs `./setup.sh`.

## Releasing

1. Add the version's entry at the top of `CHANGELOG.md` and set `VERSION` in
   `bridge/ssl_bridge.py` (and the version in the README's Status line).
2. `python3 tools/build_scripts.py`, `python3 tests/run.py --ui` and `python3 tools/check_release.py`
   (the three versions agree).
3. Commit, tag (`git tag v0.35.0`) and push with the tag (`git push origin main --tags`).
4. `.github/workflows/release.yml` runs the tests again and publishes a GitHub Release with the
   changelog entry as its notes and a zip of the folder. The app's update check finds it within
   a day.

GitHub starts no workflow when more than three tags arrive in one push. Then open **Actions >
Release > Run workflow** on GitHub and give it the newest tag.

## Dependencies

`requirements.txt` has the exact versions `./setup.sh` installs, `requirements-extra.txt` those for
video exports and the browser tests. Change a version there, run the tests, and try the
controllers before releasing it.

## Caught errors

Code that has to carry on after an error calls `oops.note()` in Python (`bridge/core/oops.py`) or
`oops('part.function', e)` in the Cubase scripts (`cubase/shared/oops.js`), never an empty
`except` or `catch`. Copy diagnostics lists the counts. The error's text is never kept: it could
name a track.

## What goes to the controllers

`bridge/core/outqueue.py` holds what waits for USB. A frame that carries only a current value
replaces the older one still waiting; each surface's `latest_key` says which frames those are.
When in doubt, leave a frame out of it: it then goes out in order, as before.

## Settings layout

`settings.json` carries a `version`. When a release changes the layout, raise `SCHEMA` in
`bridge/core/settings.py` and add a step to `MIGRATIONS`; the bridge keeps the old file as
`settings.json.v<old>.bak` and writes the upgraded one.

## The Cubase scripts' build check

`tools/install_scripts.py` writes a fingerprint of each installed script into it (`SCRIPT_ID`);
the script reports it to the bridge (SysEx `7E`) when Cubase loads it. When it isn't the one
this folder installs, the app asks for Reload Scripts. See `bridge/services/scriptcheck.py`.

## Contributing

Issues and pull requests are welcome: bug reports (with **Options > About > Copy diagnostics** from the
app), scans of plug-ins that map badly, new synth profiles and MIDI CC profiles. Please run
`python3 tests/run.py` before opening a pull request, and keep anything personal (track names,
scans of your projects, paths) out of it.
