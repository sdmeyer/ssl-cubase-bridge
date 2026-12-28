# Troubleshooting

The app shows most problems itself, in a line along the bottom of every page. This page
explains each of them, and the ones it can't see. When nothing here helps,
[open an issue](https://github.com/sdmeyer/ssl-cubase-bridge/issues/new/choose) with
**Options > About > Copy diagnostics** pasted in (on the Mixer, About is in Options' **App** tab).

## The app's notes

**"SSL 360° is running"**
Only one program can own the controllers. Quit SSL 360°, and also its background process: in
Activity Monitor, search for `SSL360Core` and quit it. Turn off SSL 360°'s start at login
(System Settings > General > Login Items), or it takes the controllers again after a restart.
Then press **Start** in the app.

**"No SSL controllers found"**
Check the USB cables and that each controller is switched on. A USB hub without its own power
can be too weak for the UF8. Then check SSL 360° isn't running (above). The bridge keeps
looking, so there's no need to restart it.

**"UF8 disconnected" (or UF1, UC1)**
The bridge lost a controller it had: a cable, a hub or the controller's power. Plug it back in;
the bridge reconnects within a few seconds and repaints it. If it doesn't, Stop and Start.

**"Cubase is running an older copy of the … script"**
The app updated the Cubase scripts (after an update or a new Cubase command), but Cubase still
runs the ones it loaded before. In Cubase: **Studio > MIDI Remote Manager > Reload Scripts**,
or restart Cubase. If the note stays after reloading, the app couldn't write the new scripts
where Cubase reads them: run `./setup.sh` once in Terminal (in the bridge's folder), press Start,
and reload again.

**"This folder has a newer … script than the one installed for Cubase"**
You updated the folder while the bridge kept running. Press **Stop**, then **Start** (or reopen
the app): that installs the scripts. Then reload them in Cubase. If the note stays, run
`./setup.sh` once in Terminal.

**"settings.json has a mistake in it"**
The file was edited by hand and isn't valid any more (often a comma too many). The bridge keeps
the settings it has, and the app won't save over the file. Correct the line it names, or move
the file away to start with the built-in settings.

**"Cubase is open but its bridge scripts haven't said hello"**
- In Cubase, open **Studio > MIDI Remote Manager**. Community UF8 Bridge, UF1 Bridge and UC1
  Bridge should be listed. If one isn't, add it on the MIDI Remote tab with **+ (Add MIDI
  Controller Surface)**: Vendor *Community*, the matching model, and the matching "… Bridge"
  ports. If the scripts aren't offered at all, run `./setup.sh` again, then **Reload Scripts**.
- If one is listed but switched off, switch it on.
- The bridge must be running before Cubase opens its ports. If you started the bridge after
  Cubase, use **Reload Scripts**.

**"Cubase isn't open"**
Just information: the controllers come alive when Cubase opens. Close the note with ×.

**"The bridge that's running is vX, this folder is vY"**
You updated the folder while the old bridge kept running. **Stop** and **Start** in the app (or
`./agent.sh restart` if you use the background agent).

**"SSL Cubase Bridge vX is available"**
A new version is out. Click **What's new** for the notes, then update: quit the app, run
`git pull` in the bridge's folder, then open the app. About turns the check off.

## Installing

**`./setup.sh` says python3 isn't found**
Run `xcode-select --install` (Apple's command line tools include Python), or install Python
from python.org. Then run `./setup.sh` again.

**macOS won't open SSL Bridge ("can't be opened" or "unidentified developer")**
The app isn't signed by Apple. Open **System Settings > Privacy & Security**, scroll to the
message about SSL Bridge, and choose **Open Anyway**. This is needed once.

**The app can't read its folder**
Keep the bridge's folder outside Downloads, Documents and Desktop (for example
`~/ssl-cubase-bridge`): macOS doesn't let an app opened from Finder read those. Move it, then
run `./setup.sh` again in its new place.

**"The Cubase scripts' link to this folder was broken"**
Something replaced Cubase's copies of the scripts (another installer, a restore from backup).
Run `./setup.sh` once in Terminal; it links them again.

**libusb didn't install**
`./setup.sh` falls back to Homebrew's: install Homebrew (brew.sh), then `brew install libusb`,
then `./setup.sh` again.

## Using it

**A key does nothing**
A few Cubase command names are best guesses ([Known limitations](known-limitations.md)). Give the
key its command on the app's DAW Control > Key Mapping page, or in Cubase's MIDI Remote Mapping
Assistant.

**FOCUS, timeline scrolling or a keyboard shortcut does nothing**
They send mouse-wheel and key events, which macOS allows only with Accessibility permission.
Open **System Settings > Privacy & Security > Accessibility** (macOS 27: **Device Control and Data
Access**) and turn on the program that runs the bridge: **SSL Bridge**, or Terminal / Python if you
run `./run.sh` or the background agent. Not in the list: **+**, then `~/Applications/SSL Bridge.app`.
On but not working (after `./setup.sh` built the app again): remove it with **-** and add it again, then
quit and reopen the app. Before v0.64 the app was listed as **bash**: switch that off, since it allows
every bash script, and run `./setup.sh` once. macOS asks the first time;
if you said no, turn it on there.

**"Show all" after a spill doesn't bring the channels back**
It needs the same permission: Cubase's visibility undo goes to whichever of its windows is active, so the bridge makes the
MixConsole that one for a moment. Without it, click the MixConsole in Cubase and choose **Show All Channels** in its
visibility menu. The log (`~/Library/Logs/SSL-Cubase-Bridge.log`) says what was tried, in lines with "spill" and "MixConsole".

**A UC1 knob's ring stays dark on a plug-in**
The plug-in names that control in a way the automatic mapping doesn't recognise. Map it on the
app's DAW Control > Plugins page, or learn it on the controllers (QUICK 1).

**The controllers freeze after the Mac sleeps**
The bridge reconnects by itself within a few seconds of waking. If Cubase stopped talking to
it, **Reload Scripts** in Cubase.

**Going back to SSL 360°**
Stop the bridge (in the app, or `./agent.sh uninstall`), then open SSL 360°. The bridge changes
nothing on the controllers.

## Logs

The bridge's log is `~/Library/Logs/SSL-Cubase-Bridge.log` (`./agent.sh log` follows it).
**Options > About > Copy diagnostics** in the app copies those of its recent lines that hold no names,
serial numbers or paths, which is the best thing to paste into an issue.
