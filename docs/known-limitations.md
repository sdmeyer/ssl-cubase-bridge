# Known limitations

What the bridge can't do (yet), and why. [Troubleshooting](troubleshooting.md) has fixes for
things that should work but don't.

## Cubase and the controllers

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
- **Spill (VCAs, groups, FX channels) is experimental.** Cubase has no command for it that a script can use whichever window is
  active, so the bridge brings the MixConsole to the front for a moment, which macOS has to allow. Its limits are in the
  [User guide](user-guide.md#spill-experimental).
- FOCUS, timeline scrolling, keyboard shortcuts and spill need macOS's permission for the program running the bridge:
  Accessibility, or Device Control and Data Access on macOS 27.

## The app

- The Mixer page takes 48 channels at a time; **Next channels ›** goes on to the next ones.
- The app tells when Cubase is open, but the bridge can't tell when Cubase stops talking to it
  (a script disabled in the MIDI Remote Manager while Cubase stays open): the controllers just
  stop updating. Reload Scripts brings them back.
- The update check needs GitHub Releases: it finds versions published there, not every tag.
- A controller is reported as disconnected only after the bridge has seen it once since it
  started; one that was never plugged in is simply not shown.

## Testing so far

- Developed and used on one setup: a UF8, UF1 and UC1 with Cubase 16 Pro on an Apple silicon
  Mac, SSL 360° 2.x firmware. Every combination of the three is tested
  with simulated controllers on each change, but few have been tried on real ones yet: [Beta testing](beta-testing.md) lists
  what to check.
