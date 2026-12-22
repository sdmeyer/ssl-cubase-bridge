# Plug-in scans to add to the library

The plug-ins the bridge knows ship in `../plugins/` (one JSON file per plug-in, by VST3 class ID).
To add a plug-in, or update one, put its parameter scan here and rebuild:

1. In Cubase, put the plug-in on a track, select the track, and press **360** on the UF8
   (or SHIFT + QUICK 1 in plug-in mode). The bridge writes a scan to `scans/` in the bridge folder.
2. Copy the `.txt` file here and run `python3 tools/build_library.py`.

A scan lists every track and plug-in in the project with its parameters, including your track
names. Before sharing one, open it and make sure there's nothing in it you'd rather keep private.
Scans in this folder are not committed (see `.gitignore`); share the rebuilt `library/` files
(or the scan, in an issue) instead.
