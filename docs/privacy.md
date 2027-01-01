# Security and privacy

- **Nothing about you leaves the Mac.** The app (127.0.0.1:8759) and the bridge's mirror
  (127.0.0.1:8760) listen on this Mac only.
- **Only SSL Bridge's own pages can change anything.** A web page open in your browser can
  still reach 127.0.0.1, so both servers refuse a change (loading or removing plug-ins,
  recording, Start / Stop, saving keys, maps or settings) that comes from another web site,
  and refuse any request addressed to a DNS name rather than 127.0.0.1 or localhost (DNS
  rebinding). Other sites can't read the state (track names, plug-ins) either: the servers
  only allow their own pages to read their answers (another program's page on this Mac counts as
  another site), and they refuse requests a site makes in the background or from a frame around
  the app's pages. Scripts run only from the app's own files. Both also ask for a key that is kept in a file
  only your account can read (`~/Library/Application Support/SSL Cubase Bridge/key`), so another account or a program that can't
  read your files gets nothing. A program that runs as you can read it, as it could the rest of your account. See
  `bridge/core/httpsec.py` and `bridge/core/key.py`.
- **Keyboard shortcuts** fire only when you press a key on the controllers, at most 64
  steps a key, waits of at most 5 seconds each.
- **Cubase's windows**: to end a spill the bridge reads the titles of Cubase's windows and brings the MixConsole to the
  front (macOS Accessibility). It looks at no other app's windows. See `bridge/services/cubase_window.py`.
- **Your projects stay yours.** Raw plug-in scans list your tracks, so they are never part of
  the shared library (`library/scans/*.txt` is ignored by git). The library keeps each
  plug-in's controls, with no track names. Your `settings.json`, maps, scans, sessions and
  Cubase's key commands stay in your folder and out of git.
- **The update check** (on by default, Options > About in the app turns it off) asks GitHub once a day
  for the newest release of this project. The request carries nothing about you, your setup or
  your projects; GitHub sees your IP address, as with any web request. Offline, nothing
  happens. See `bridge/ui/appinfo.py`.
- **Copy diagnostics** (Options > About in the app) copies versions, macOS, which controllers are
  connected, the Cubase scripts' state, counts of caught errors (where and what type, never
  their text) and recent log lines. Only kinds of log line known to
  hold no track, plug-in or file names, serial numbers or paths are copied; the rest are counted. The app shows the
  exact text before you paste it anywhere; nothing is sent by the app itself.
