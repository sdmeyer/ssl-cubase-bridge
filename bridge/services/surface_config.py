"""
Your UF8 and UF1 colours and key commands (the app's Keys page; settings.json "surfaces").

Colours change live: every key lamp passes through the bridge on its way to the hardware, so
the bridge swaps the colour the Cubase script asked for for yours. A colour is a *role*: what
one key (or a group of keys, like the insert-slot types on the eight SEND keys) shows in one
situation, matched by the colour the script sends for it (scripts use 0-127 per channel).

Commands come two ways. A keyboard shortcut is the bridge's: it sends the shortcut and the
press never reaches Cubase, so it works at once. A Cubase command has to be bound when Cubase
loads the script, so the bridge writes your commands into the installed script (render) and
Cubase needs its scripts reloaded (Studio > MIDI Remote Manager > Reload Scripts).

settings.json:
  "surfaces": {
    "uf8": {"colours": {"Touch": "blue", "Slot: EQ": [80, 160, 255]},
            "keys": {"Quick 2": {"press": {"cubase": ["Edit", "Undo"]}, "shift": {"keys": "cmd+shift+z"}}},
            "jog": {}},
    "uf1": {"colours": {}, "keys": {}, "jog": {"Cursor": {"ccw": ["Transport", "Nudge Cursor Left"], ...}}}
  }
A command is {"cubase": [category, name]}, {"keys": "<shortcut>"}, {"view": "<what>"} (the app: VIEW_GROUPS; UF8 only) or
{"builtin": true}; a key
or a SHIFT press not set does what it does without you.
"""
import json
import re

from core import settings

WHITE = (127, 127, 127)

# ------------------------------------------------------------------------------ the keys
# name (as the scripts call it), USB id, panel label, group
UF8_KEYS = [
    ("Layer 1", 0x40, "LAYER 1", "Layers"), ("Layer 2", 0x41, "LAYER 2", "Layers"), ("Layer 3", 0x42, "LAYER 3", "Layers"),
    ("Quick 1", 0x43, "QUICK 1", "Quick"), ("Quick 2", 0x44, "QUICK 2", "Quick"), ("Quick 3", 0x45, "QUICK 3", "Quick"),
    ("360", 0x46, "360\u00b0", "Quick"),
] + [("Send %d" % n, 0x47 + n, "SEND %d" % n, "Send / plug-in") for n in range(1, 9)] + [
    ("Plugin", 0x50, "PLUGIN", "Send / plug-in"), ("Channel", 0x51, "CHANNEL", "Send / plug-in"),
    ("Page Left", 0x52, "PAGE \u25c0", "Send / plug-in"), ("Page Right", 0x53, "PAGE \u25b6", "Send / plug-in"),
    ("Flip", 0x54, "FLIP", "Send / plug-in"),
    ("Auto Off", 0x58, "OFF", "Automation"), ("Read", 0x59, "READ", "Automation"), ("Write", 0x5A, "WRITE", "Automation"),
    ("Trim", 0x5B, "TRIM", "Automation"), ("Latch", 0x5C, "LATCH", "Automation"), ("Touch", 0x5D, "TOUCH", "Automation"),
    ("Soft 1", 0x69, "SOFT 1", "Soft keys"), ("Soft 2", 0x6A, "SOFT 2", "Soft keys"), ("Soft 3", 0x6B, "SOFT 3", "Soft keys"),
    ("Soft 4", 0x6C, "SOFT 4", "Soft keys"), ("Soft 5", 0x6D, "SOFT 5", "Soft keys"),
    ("Pan", 0x6E, "PAN", "Soft keys"), ("Fine", 0x6F, "FINE", "Soft keys"),
    ("Norm", 0x70, "NORM", "Selection"), ("Rec", 0x71, "REC", "Selection"), ("Auto", 0x72, "AUTO", "Selection"),
    ("Nav", 0x73, "NAV", "Channel"), ("Nudge", 0x74, "NUDGE", "Channel"), ("Focus", 0x75, "FOCUS", "Channel"),
    ("Bank Left", 0x78, "BANK \u25c0", "Channel"), ("Bank Right", 0x79, "BANK \u25b6", "Channel"),
    ("Zoom Up", 0x7A, "\u25b2", "Zoom pad"), ("Zoom Left", 0x7B, "\u25c0", "Zoom pad"), ("Zoom Center", 0x7C, "\u25cf", "Zoom pad"),
    ("Zoom Right", 0x7D, "\u25b6", "Zoom pad"), ("Zoom Down", 0x7E, "\u25bc", "Zoom pad"),
    ("Foot 1", 0x00, "FOOTSWITCH 1", "Footswitches"), ("Foot 2", 0x01, "FOOTSWITCH 2", "Footswitches"),
]
UF1_KEYS = [
    ("Channel Soft", 0x18, "STRIP SOFT KEY", "Channel"),
    ("Soft 1", 0x19, "SOFT 1", "Screen keys"), ("Soft 2", 0x1A, "SOFT 2", "Screen keys"),
    ("Soft 3", 0x1B, "SOFT 3", "Screen keys"), ("Soft 4", 0x1C, "SOFT 4", "Screen keys"),
    ("Solo", 0x1D, "SOLO", "Channel"), ("Cut", 0x1E, "CUT", "Channel"), ("Sel", 0x1F, "SEL", "Channel"),
    ("Mode", 0x20, "MODE", "Keys"), ("5-8", 0x22, "5-8", "Keys"),
    ("Left", 0x24, "\u25c0", "Keys"), ("Right", 0x26, "\u25b6", "Keys"),
    ("Bank Left", 0x21, "BANK \u25c0", "Keys"), ("Bank Right", 0x23, "BANK \u25b6", "Keys"),
    ("360", 0x25, "360\u00b0", "Keys"), ("Scrub", 0x27, "SCRUB", "Keys"),
    ("Nav Up", 0x28, "\u25b2", "NAV cross"), ("Nav Left", 0x29, "\u25c0", "NAV cross"), ("Nav Centre", 0x2A, "\u25cf", "NAV cross"),
    ("Nav Right", 0x2B, "\u25b6", "NAV cross"), ("Nav Down", 0x2C, "\u25bc", "NAV cross"),
    ("T Left", 0x30, "\u25c0", "Transport"), ("T Right", 0x31, "\u25b6", "Transport"), ("Cycle", 0x32, "CYCLE", "Transport"),
    ("Click", 0x33, "CLICK", "Transport"), ("T 1", 0x34, "1", "Transport"), ("T 2", 0x35, "2", "Transport"),
    ("Shift", 0x36, "SHIFT", "Transport"),
    ("Flip", 0x38, "FLIP", "Channel"), ("Master", 0x39, "MASTER", "Channel"),
    ("Rewind", 0x3A, "REW", "Transport"), ("Forward", 0x3B, "FFW", "Transport"), ("Stop", 0x3C, "STOP", "Transport"),
    ("Play", 0x3D, "PLAY", "Transport"), ("Record", 0x3E, "REC", "Transport"),
]

# --------------------------------------------------------------------------- the colours
# id, what it is, key names, script colour (0-127), "on" (lit) / "off" (the UF1's dim colour) /
# "any", bridge (True: a colour the bridge draws itself, not matched in a script's lamp)
OWN_WHITE = ("Quick 1", "Quick 2", "Quick 3", "360")      # white ones with a color of their own; not set, they go with the UF8's White


def _roles_uf8():
    R = []

    def role(rid, desc, keys, rgb, bridge=False):
        R.append({"id": rid, "desc": desc, "keys": keys, "rgb": rgb, "bridge": bridge})
    L = ["Layer 1", "Layer 2", "Layer 3"]           # whichever LAYER key holds it (Controllers page)
    role("DAW Control layer", "the LAYER key of DAW Control, while on", L, (85, 115, 127), True)
    role("Instruments layer", "the LAYER key of Instruments, while on", L, (55, 90, 127), True)
    role("MIDI CC layer", "the LAYER key of MIDI CC, while on", L, (30, 65, 127), True)
    role("Trim", "TRIM (open / close the app)", ["Trim"], (0, 56, 127))
    role("Touch", "TOUCH (MixConsole)", ["Touch"], (0, 56, 127))
    role("Latch", "LATCH (disable / enable the track)", ["Latch"], (64, 0, 127))
    role("Read", "READ, lit while the track reads automation", ["Read"], (0, 127, 0))
    role("Write", "WRITE, lit while the track writes automation", ["Write"], (127, 0, 0))
    for n, what in (("Quick 1", "QUICK 1"), ("Quick 2", "QUICK 2"), ("Quick 3", "QUICK 3"), ("360", "360\u00b0")):
        role(n, what + ": dim, and lit when on", [n], WHITE)
    role("Quick 1: learning", "QUICK 1 while learn mode is on", ["Quick 1"], (127, 0, 0))
    role("Plugin: on", "PLUGIN while the SEND keys are insert slots", ["Plugin"], (0, 127, 0))
    role("Channel: on", "CHANNEL while the SEND keys are 9-16", ["Channel"], (64, 0, 127))
    role("Encoder mode: chosen", "NAV / NUDGE / FOCUS: the CHANNEL encoder's mode", ["Nav", "Nudge", "Focus"], (64, 0, 127))
    role("Slot: channel strip", "SEND keys as insert slots: a channel strip", ["Send %d" % n for n in range(1, 9)], (31, 100, 107))
    role("Slot: EQ", "SEND keys as insert slots: an EQ", ["Send %d" % n for n in range(1, 9)], (121, 110, 29))
    role("Slot: compressor", "SEND keys as insert slots: a compressor", ["Send %d" % n for n in range(1, 9)], (60, 127, 70))
    role("Slot: effect", "SEND keys as insert slots: reverb, delay, modulation", ["Send %d" % n for n in range(1, 9)], (127, 62, 94))
    role("Slot: other", "SEND keys as insert slots: any other plug-in", ["Send %d" % n for n in range(1, 9)], (126, 126, 126))
    role("Soft-key bank: chosen", "SOFT 1-5 on DAW Control: the bank on the top soft keys",
         ["Soft %d" % n for n in range(1, 6)], (127, 90, 0), True)
    role("Soft-key bank: others", "SOFT 1-5 on DAW Control: the other banks", ["Soft %d" % n for n in range(1, 6)],
         WHITE, True)
    role("Synth page", "SOFT 1-5 on LAYER 2: the page shown", ["Soft %d" % n for n in range(1, 6)], (127, 0, 127))
    role("Synth switch: on", "LAYER 2: a switch on the top soft keys that is on", [], (127, 64, 0))
    whites = [k[0] for k in UF8_KEYS if k[0] not in OWN_WHITE + ("Layer 1", "Layer 2", "Layer 3", "Trim", "Touch", "Latch",
                                                      "Read", "Write", "Foot 1", "Foot 2")]
    role("White", "every other key that has a job: dim, and lit when on", whites, WHITE)
    return R


def _roles_uf1():
    R = []

    def role(rid, desc, keys, rgb, state="any", bridge=False):
        R.append({"id": rid, "desc": desc, "keys": keys, "rgb": rgb, "state": state, "bridge": bridge})
    role("Play", "PLAY while playing", ["Play"], (0, 127, 0), "on")
    role("Record", "REC while recording", ["Record"], (127, 0, 0), "on")
    role("Cycle", "CYCLE while on", ["Cycle"], (64, 0, 127), "on")
    role("Click", "CLICK while on", ["Click"], (127, 80, 0), "on")
    role("Zone keys: open", "keys 1 and 2 while their left zone is open", ["T 1", "T 2"], (127, 80, 0), "on")
    role("Off", "CYCLE, CLICK, 1 and 2 while off", ["Cycle", "Click", "T 1", "T 2"], WHITE, "off")
    role("EQ slot: active", "EQ mode: a key whose slot holds an active EQ", ["Soft %d" % n for n in range(1, 5)], (0, 127, 0))
    role("Mode menu", "the four keys while the MODE menu shows", ["Soft %d" % n for n in range(1, 5)], (80, 127, 0), bridge=True)
    for b, rgb in enumerate([(127, 127, 127), (0, 100, 127), (127, 100, 0), (100, 0, 127), (127, 45, 0)]):
        role("USER bank %d" % (b + 1), "USER mode: the 5-8 key on bank %d" % (b + 1), ["5-8"], rgb, bridge=True)
    whites = [k[0] for k in UF1_KEYS if k[0] not in ("Play", "Record", "Sel", "Channel Soft",
                                                      "Cycle", "Click", "T 1", "T 2")]
    role("White", "every other key that has a job: dim, and lit when on", whites, WHITE)
    return R


BRIEF = {"Quick 1: learning"}      # only for a moment: not the key's own colour on the drawings
ROLES = {"uf8": _roles_uf8(), "uf1": _roles_uf1()}

# ---------------------------------------------------------------------- the key commands
# name -> (plain, shift, note); a command is ["cmd", category, name] or ["builtin", what it does].
# These are the keys that fire a fixed command today; the others have their own logic
# (layers, FLIP, SEL, modes), and keep it.
COMMANDS = {
    "uf8": {
        "Touch": (["cmd", "Devices", "Mixer"], None, ""),
        "Latch": (["builtin", "Disable / enable the selected track (it stays selected)"], None,
                  "Your command replaces LATCH's own job, which keeps the track selected."),
        "Trim": (["builtin", "Open SSL Bridge on the Mixer / close it"], ["builtin", "Open / close the selected track's instrument"], ""),
        "Quick 2": (["cmd", "Edit", "Undo"], ["cmd", "Edit", "Redo"], ""),
        "Quick 3": (["cmd", "File", "Save"], ["cmd", "File", "Save New Version"], ""),
        "Foot 1": (["builtin", "Play / stop"], None, ""),
        "Foot 2": (["builtin", "Record on / off"], None, ""),
        "Zoom Up": (["cmd", "Zoom", "Zoom In Vertically"], None, "While the centre key is lit (zoom); unlit it selects tracks."),
        "Zoom Down": (["cmd", "Zoom", "Zoom Out Vertically"], None, "While the centre key is lit (zoom); unlit it selects tracks."),
        "Zoom Left": (["cmd", "Zoom", "Zoom Out"], None, "While the centre key is lit (zoom); unlit it scrolls the timeline."),
        "Zoom Right": (["cmd", "Zoom", "Zoom In"], None, "While the centre key is lit (zoom); unlit it scrolls the timeline."),
    },
    "uf1": {
        "Left": (["cmd", "Transport", "Locate Previous Marker"], None, ""),
        "Right": (["cmd", "Transport", "Locate Next Marker"], None, ""),
        "360": (["builtin", "The fader on the control you point at"], None, "Your command replaces it; the fader then stays on the track."),
        "T Left": (["cmd", "Transport", "Locate Previous Marker"], None, ""),
        "T Right": (["cmd", "Transport", "Locate Next Marker"], None, ""),
        "T 1": (["cmd", "Window Zones", "Show/Hide Channel Left Zone"], ["builtin", "Put the lamp right (no command)"], ""),
        "T 2": (["cmd", "Window Zones", "Show/Hide Left Zone"], ["builtin", "Put the lamp right (no command)"], ""),
        "Nav Up": (["cmd", "Zoom", "Zoom In Vertically"], None, "While the centre key is lit (zoom); unlit it selects tracks."),
        "Nav Down": (["cmd", "Zoom", "Zoom Out Vertically"], None, "While the centre key is lit (zoom); unlit it selects tracks."),
        "Nav Left": (["cmd", "Zoom", "Zoom Out"], None, "While the centre key is lit (zoom); unlit it scrolls the timeline."),
        "Nav Right": (["cmd", "Zoom", "Zoom In"], None, "While the centre key is lit (zoom); unlit it scrolls the timeline."),
    },
}
# the UF1 jog wheel's modes (SCRUB steps them): name -> (ccw, cw)
JOG = [("Cursor", ["Transport", "Nudge Cursor Left"], ["Transport", "Nudge Cursor Right"]),
       ("Markers", ["Transport", "Locate Previous Marker"], ["Transport", "Locate Next Marker"]),
       ("Events", ["Nudge", "Left"], ["Nudge", "Right"]),
       ("Zoom", ["Zoom", "Zoom Out"], ["Zoom", "Zoom In"])]

# a few Cubase commands to start from in the app (Key Commands category, name)
COMMON = [
    ("Transport", "Start"), ("Transport", "Stop"), ("Transport", "Record"), ("Transport", "Cycle"),
    ("Transport", "Metronome On"), ("Transport", "Locate Previous Marker"), ("Transport", "Locate Next Marker"),
    ("Transport", "Insert Marker"), ("Transport", "Return to Zero"), ("Transport", "Goto End"),
    ("Transport", "Nudge Cursor Left"), ("Transport", "Nudge Cursor Right"), ("Transport", "Locators to Selection"),
    ("Edit", "Undo"), ("Edit", "Redo"), ("Edit", "Cut"), ("Edit", "Copy"), ("Edit", "Paste"), ("Edit", "Delete"),
    ("Edit", "Duplicate"), ("Edit", "Glue"), ("Edit", "Open Key Editor"), ("Media", "Open MediaBay"),
    ("Project", "Open Pool"), ("Transport", "Auto Punch In"), ("Edit", "Split at Cursor"), ("Edit", "Select All"), ("Edit", "Mute"),
    ("Edit", "Edit VST Instrument"), ("Edit", "Open/Close Editor"), ("Edit", "Group"), ("Edit", "Ungroup"),
    ("File", "Save"), ("File", "Save New Version"), ("File", "Save As"), ("File", "Export Audio Mixdown"),
    ("Devices", "Mixer"), ("Devices", "Mixer 2"), ("Devices", "VST Instruments"), ("Devices", "Video"),
    ("Window Zones", "Show/Hide Left Zone"), ("Window Zones", "Show/Hide Right Zone"),
    ("Window Zones", "Show/Hide Lower Zone"), ("Window Zones", "Show/Hide Channel Left Zone"),
    ("Windows", "Close All Plug-in Windows"), ("Zoom", "Zoom In"), ("Zoom", "Zoom Out"), ("Zoom", "Zoom Full"),
    ("Zoom", "Zoom to Selection"), ("Zoom", "Zoom In Vertically"), ("Zoom", "Zoom Out Vertically"),
    ("Audio", "Disable/Enable Track"), ("Audio", "Bounce"), ("AddTrack", "OpenDialog"),
    ("Navigate", "Up"), ("Navigate", "Down"), ("Navigate", "Left"),
    ("Navigate", "Right"), ("Nudge", "Left"), ("Nudge", "Right"), ("Tool", "Draw Tool"), ("Tool", "Select Tool"),
    ("Tool", "Split Tool"), ("MIDI", "Quantize"), ("Automation", "Show Used Automation (Selected Tracks)"),
    ("SSL Bridge", "Back and play"), ("SSL Bridge", "Spill"),          # the bridge's own (OWN_COMMANDS)
]

SHIFT = [False]                  # SHIFT, held (services/shift.py: the UF1's, or the UF8's FINE without one)

# ------------------------------------------------------- the UF8's top soft-key banks
# On the DAW Control layer, SOFT 1-5 (and SHIFT + SOFT 1-5) pick one of ten banks for the eight keys above the
# strips (V-POT: their own job, the track's instrument). A key: label (the strip screen's top
# zone), colour, a command for the press and one for SHIFT + press (unset: as the press). A
# bank of kind "strip" is the channel strip across the strips (the keys pick the control).
BANK_LABEL = 8
BANKS = 10
OWN = "SSL Bridge"               # the category of the bridge's own commands (cubase/shared/own_commands.js)
OWN_COMMANDS = ["Back and play", "Spill"]


def _k(label, cat=None, name=None, colour=None, shift=None):
    k = {"label": label}
    if cat:
        k["press"] = {"cubase": [cat, name]}
    if shift:
        k["shift"] = {"cubase": list(shift)}
    if colour:
        k["colour"] = colour
    return k


DEFAULT_BANKS = [
    {"name": "Edit", "keys": [_k("Undo", "Edit", "Undo", shift=("Edit", "Redo")), _k("Redo", "Edit", "Redo"),
                              _k("Save", "File", "Save", shift=("File", "Save New Version")),
                              _k("Split", "Edit", "Split at Cursor"), _k("Glue", "Edit", "Glue"),
                              _k("Dupl", "Edit", "Duplicate"), _k("Delete", "Edit", "Delete"), _k("Mute", "Edit", "Mute")]},
    {"name": "Windows", "keys": [_k("Mixer", "Devices", "Mixer"), _k("Key Ed", "Edit", "Open Key Editor"),
                                 _k("Inspect", "Window Zones", "Show/Hide Left Zone"),
                                 _k("Lower Z", "Window Zones", "Show/Hide Lower Zone"),
                                 _k("VSTi", "Devices", "VST Instruments"), _k("MediaBay", "Media", "Open MediaBay"),
                                 _k("Pool", "Project", "Open Pool"), _k("Close FX", "Windows", "Close All Plug-in Windows")]},
    {"name": "Markers", "keys": [_k("+Marker", "Transport", "Insert Marker"), _k("<Marker", "Transport", "Locate Previous Marker"),
                                 _k("Marker>", "Transport", "Locate Next Marker"), _k("Loc>Sel", "Transport", "Locators to Selection"),
                                 _k("Cycle", "Transport", "Cycle"), _k("To Start", "Transport", "Return to Zero"),
                                 _k("To End", "Transport", "Goto End"), _k("Punch In", "Transport", "Auto Punch In")]},
    {"name": "Channel strip", "kind": "strip", "keys": []},
    {"name": "Bank 5", "keys": []},
    # with SHIFT + SOFT. The MixConsole's Channel and Rack Configurations, then what it shows
    {"name": "Views", "keys": [_k("View %d" % n, "Mixer", "Channel and Rack Configuration %d" % n, "cyan",
                                  shift=("Mixer", "Channel and Rack Configuration %d" % (n + 4))) for n in range(1, 5)] +
                              [_k("Show All", "Mixer", "ShowAll"), _k("Spill", OWN, "Spill", "yellow", shift=("Mixer", "Add Track To Selected: VCA Fader")),
                               _k("Selected", "Mixer", "ShowSelected"),
                               _k("Undo", "Mixer", "channelOrganizerUndo", shift=("Mixer", "channelOrganizerRedo"))]},
    {"name": "Automation", "keys": [_k("Touch", "Automation", "Automation Mode - Touch", "green"),
                                    _k("Latch", "Automation", "Automation Mode - Auto-Latch", "green"),
                                    _k("X-Over", "Automation", "Automation Mode - Cross-Over", "green"),
                                    _k("Trim", "Automation", "Automation Mode - Trim", "green"),
                                    _k("PunchOut", "Automation", "Punch Out of Latch Automation", "red"),
                                    _k("Fill End", "Automation", "Fill To End", shift=("Automation", "Fill To Start")),
                                    _k("FillLoop", "Automation", "Fill Loop", shift=("Automation", "Fill Gaps")),
                                    _k("BackPlay", OWN, "Back and play", "yellow")]},
    {"name": "Snapshots", "keys": [_k("Snap %d" % n, "MixConsole Snapshots", "Recall Snapshot %d" % n, "purple",
                                      shift=("MixConsole Snapshots", "Recall Snapshot %d" % (n + 6)) if n < 5 else None) for n in range(1, 7)] +
                                  [_k("Undo", "MixConsole History", "Undo MixConsole Step", shift=("MixConsole History", "Redo MixConsole Step")),
                                   _k("Save", "MixConsole Snapshots", "Save MixConsole Snapshot", "orange")]},
    {"name": "Control Room", "keys": [_k("Dim", "Control Room", "Switch: Dim Active", "yellow"),
                                      _k("Ref Lvl", "Control Room", "Switch: Reference Level Active"),
                                      _k("Talkback", "Control Room", "Switch: Talkback Active", "red"),
                                      _k("Speakers", "Control Room", "Switch: Speakers Select"),
                                      _k("Source", "Control Room", "Switch: Source Select"),
                                      _k("Downmix", "Control Room", "Switch: Folddown Select"),
                                      _k("Click", "Control Room", "Switch: Click Active"),
                                      _k("NoListen", "Control Room", "Switch: Listen Cancel")]},
    {"name": "Bank 10", "keys": []},
]


def _bank_ok(b):
    return isinstance(b, dict) and isinstance(b.get("keys", []), list)


def my_banks():
    """your banks from settings.json (surfaces.uf8.banks), or None; the five saved before v0.59 get
    the starting ones after them"""
    mine = _section("uf8").get("banks")
    if not isinstance(mine, list) or not 5 <= len(mine) <= BANKS or not all(_bank_ok(b) for b in mine):
        return None
    return mine + DEFAULT_BANKS[len(mine):]


def banks(src=None):
    """the ten banks: yours (settings.json surfaces.uf8.banks), else the starting ones"""
    import copy as _copy
    src = src or my_banks() or DEFAULT_BANKS
    out = []
    for n, b in enumerate(src):
        b = _copy.deepcopy(b)
        keys = [k if isinstance(k, dict) else {} for k in (b.get("keys") or [])][:8]
        keys += [{} for _ in range(8 - len(keys))]
        out.append({"name": str(b.get("name") or "Bank %d" % (n + 1))[:16],
                    "kind": "strip" if b.get("kind") == "strip" else "keys", "keys": keys})
    return out


def bank_key(bank, i, src=None):
    """bank 1-10, key 0-7 -> {"label", "rgb" (0-127), "press", "shift"} with commands checked
    (("cmd", cat, name) / ("keys", s) / None); SHIFT unset = the press"""
    b = banks(src)[bank - 1]
    k = b["keys"][i]
    press, shift = _cmd(k.get("press")), _cmd(k.get("shift"))
    rgb = _rgb127(k.get("colour")) or WHITE
    return {"label": str(k.get("label") or "")[:BANK_LABEL], "rgb": rgb, "press": press, "shift": shift or press,
            "kind": b["kind"]}


def user_key(bank, i, u=0):
    """the UF1's USER u+1 (0-2), bank 0-4, key 0-3 -> (press, SHIFT + press), each ("cmd", cat,
    name) / ("keys", s) / None; SHIFT unset = the press"""
    k = settings.user_keys(u)[bank][i]
    press = ("cmd", k["cubase"][0], k["cubase"][1]) if k["cubase"] else ("keys", k["keys"]) if k["keys"] else None
    return press, _cmd(k["shift"]) or press


def script_banks(surface, src=None):
    """{"bank.key": {"plain": [cat, name] | null, "shift": ...}} of the Cubase commands on the
    UF8's soft-key banks, or the UF1's USER keys, for the installed script"""
    out = {}
    if surface == "uf8":
        for b in range(1, BANKS + 1):
            for i in range(8):
                k = bank_key(b, i, src)
                if k["kind"] != "keys":
                    continue
                e = {st: list(c[1:]) for st, c in (("plain", k["press"]), ("shift", k["shift"])) if c and c[0] == "cmd"}
                if e.get("shift") and e.get("shift") == e.get("plain"):
                    del e["shift"]               # SHIFT as the press: the script falls back to it
                if e:
                    out["%d.%d" % (b, i)] = e
    elif surface == "uf1":                     # "1.key" for USER 1 (as before), "set.1.key" for 2-3
        for u in range(3):
            for b in range(1):                 # one set of four keys a mode (v0.27: no more banks)
                for i in range(4):
                    press, shift = user_key(b, i, u)
                    e = {st: list(c[1:]) for st, c in (("plain", press), ("shift", shift)) if c and c[0] == "cmd"}
                    if e.get("shift") and e.get("shift") == e.get("plain"):
                        del e["shift"]
                    if e:
                        out[("%d.%d" % (b + 1, i)) if u == 0 else ("%d.%d.%d" % (u + 1, b + 1, i))] = e
    return out


# ------------------------------------------------------- what a UF8 key can do in the app (services/views.py)
VIEW_GROUPS = [
    ("Pages: open or close the app on one", [("go:mixer", "Mixer", "Mixer"), ("go:daw", "DAW Control", "DAW Ctrl"), ("go:bridge", "Meter Bridge", "Meters"),
                                             ("go:instruments", "Instruments", "Instrmts"), ("go:midicc", "MIDI CC", ""), ("go:controllers", "Controllers", "Contrlrs")]),
    ("Mixer layouts", [("lay%d" % n, "Layout %d" % n, "Layout %d" % n) for n in range(1, 6)] + [("wide", "Strip width", "Width")]),
    ("Mixer sections, open or closed", [("scr", "Screens", ""), ("rt", "Routing", ""), ("ins", "Inserts", ""), ("pre", "Pre", ""), ("flt", "Filters", ""),
                                        ("dyn", "Dynamics", ""), ("eq", "EQ", ""), ("eqg", "EQ graph", ""), ("cs", "Cubase CS", "CubaseCS"), ("bc", "Bus Comp", ""),
                                        ("bcvu", "Bus Comp's VU meter", "BC VU"), ("snd", "Sends", ""), ("cue", "Cue sends", "Cues"), ("pan", "Pan", ""),
                                        ("fader", "Faders", ""), ("name", "Names", "")]),
    ("The app", [("app", "Open or close it: where it was", "SSL App")]),
]
VIEWS = {v: label for _, L in VIEW_GROUPS for v, label, _ in L}


def view_list():
    """for the pages: [[what, its name, on a key's screen, group]]"""
    return [[v, name, short or name, group] for group, L in VIEW_GROUPS for v, name, short in L]


# ------------------------------------------------------------------------------- reading
def _section(surface):
    s = (settings.SETTINGS.get("surfaces") or {}).get(surface) or {}
    return s if isinstance(s, dict) else {}


def _rgb127(v):
    """a settings colour (name or [r, g, b] 0-255) at the scripts' scale (0-127); None if unset"""
    if v is None or v == "":
        return None
    c = settings.colour(v, None)
    return tuple(min(127, x >> 1) for x in c) if c else None


def _cmd(v):
    """a settings command, checked: ("cmd", cat, name) / ("keys", shortcut) / ("builtin",) / None"""
    if not isinstance(v, dict):
        return None
    if v.get("builtin"):
        return ("builtin",)
    if v.get("view") in VIEWS:
        return ("view", v["view"])
    c = v.get("cubase")
    if isinstance(c, (list, tuple)) and len(c) == 2 and all(isinstance(x, str) and x.strip() for x in c):
        return ("cmd", c[0].strip(), c[1].strip())
    k = v.get("keys")
    if isinstance(k, str) and k.strip():
        return ("keys", k.strip())
    return None


_cache = {}


def _tables(surface):
    """(colour swaps {key id: {script rgb: (rgb, state)}}, bridge colours {role: rgb}) for the
    current settings, worked out once per settings read"""
    key = (surface, id(settings.SETTINGS))
    if key in _cache:
        return _cache[key]
    ids = {n: i for n, i, _, _ in (UF8_KEYS if surface == "uf8" else UF1_KEYS)}
    cols = _section(surface).get("colours") or {}
    swaps, own = {}, {}
    for r in ROLES[surface]:
        rgb = _rgb127(cols.get(r["id"]))
        if rgb is None and surface == "uf8" and r["id"] in OWN_WHITE:
            rgb = _rgb127(cols.get("White"))      # (no color of its own: with the other white ones)
        if rgb is None:
            continue
        if r["bridge"]:
            own[r["id"]] = rgb
            continue
        keys = r["keys"] or (["__topsoft"] if r["id"].startswith("Synth switch") else [])
        for k in keys:
            kid = ids.get(k, k)
            swaps.setdefault(kid, {})[tuple(r["rgb"])] = (rgb, r.get("state", "any"))
    _cache.clear()
    _cache[key] = (swaps, own)
    return swaps, own


def lamp_colour(surface, key_id, rgb, state="any"):
    """the colour to show for a lamp the script asked to be `rgb` (0-127): yours when you set
    one for that key and colour, else rgb"""
    swaps, _ = _tables(surface)
    s = swaps.get(key_id)
    if not s:
        return rgb
    hit = s.get(tuple(rgb))
    if hit and hit[1] in ("any", state):
        return hit[0]
    return rgb


def topsoft_colour(rgb):
    """the UF8's top soft keys on LAYER 2: the on colour of a switch"""
    swaps, _ = _tables("uf8")
    hit = swaps.get("__topsoft", {}).get(tuple(rgb))
    return hit[0] if hit else rgb


def own_colour(surface, role, default):
    """a colour the bridge draws itself (LAYER keys, the UF1's MODE menu and USER banks), at
    the default's scale (0-127 or 0-255, as given)"""
    _, own = _tables(surface)
    c = own.get(role)
    if c is None:
        return default
    return c if max(default) <= 127 else tuple(min(255, x * 2 + (x >> 6)) for x in c)


def key_command(surface, name):
    """(plain, shift) as you set them: ("cmd", cat, name) / ("keys", s) / ("builtin",) / None"""
    k = (_section(surface).get("keys") or {}).get(name) or {}
    return _cmd(k.get("press")), _cmd(k.get("shift"))


def view_key(key_id, shift):
    """what this UF8 key shows in the app, or None: yours, else TRIM's own"""
    name = next((n for n, i, _, _ in UF8_KEYS if i == key_id), None)
    if name not in COMMANDS["uf8"]:
        return None
    c = key_command("uf8", name)[1 if shift else 0]
    if c and c[0] != "builtin":
        return c[1] if c[0] == "view" else None
    return "go:mixer" if name == "Trim" and not shift else None


def shortcut(surface, key_id, shift):
    """the keyboard shortcut you gave this key (in this SHIFT state), or None"""
    for n, i, _, _ in (UF8_KEYS if surface == "uf8" else UF1_KEYS):
        if i == key_id:
            if n not in COMMANDS[surface]:
                return None
            c = key_command(surface, n)[1 if shift else 0]
            return c[1] if c and c[0] == "keys" else None
    return None


# ------------------------------------------------------------- the installed scripts
def script_keys(surface):
    """{key: {"plain": [...], "shift": [...]}} for the keys you changed, each press resolved
    (yours, else what it does without you): ["cmd", cat, name], ["keys"] or ["builtin"]"""
    out = {}
    for name, (plain, shift, _) in COMMANDS[surface].items():
        mine = key_command(surface, name)
        if mine == (None, None):
            continue
        res = {}
        p = mine[0] or (tuple(plain[:1]) if plain[0] == "builtin" else tuple(plain))
        if mine[1]:
            sh = mine[1]
        elif shift:                              # the key has its own SHIFT job: that stays
            sh = tuple(shift[:1]) if shift[0] == "builtin" else tuple(shift)
        else:                                    # no SHIFT job of its own: as the press
            sh = p
        for st, c in (("plain", p), ("shift", sh)):
            res[st] = ["keys"] if c[0] in ("keys", "view") else list(c)      # the bridge's own: nothing for the script
        out[name] = res
    return out


def script_jog():
    """{mode: [cat, name, cat, name]} for the UF1 jog modes you changed"""
    jog = _section("uf1").get("jog") or {}
    out = {}
    for name, ccw, cw in JOG:
        j = jog.get(name) or {}
        a = j.get("ccw") if _ok_pair(j.get("ccw")) else None
        b = j.get("cw") if _ok_pair(j.get("cw")) else None
        if a or b:
            out[name.upper()] = list(a or ccw) + list(b or cw)
    return out


def _ok_pair(v):
    return isinstance(v, (list, tuple)) and len(v) == 2 and all(isinstance(x, str) and x.strip() for x in v)


MARK_KEYS = re.compile(r"^var USER_KEYS = \{\}.*@@USER_KEYS@@.*$", re.M)
MARK_JOG = re.compile(r"^var USER_JOG = \{\}.*@@USER_JOG@@.*$", re.M)
MARK_BANKS = re.compile(r"^var USER_BANKS = .*@@USER_BANKS@@.*$", re.M)


def banks_line(bnk, mine=True):
    return "var USER_BANKS = %s   // @@USER_BANKS@@%s" % (
        json.dumps(bnk, sort_keys=True), " (from settings.json)" if mine else " (the starting banks)")


def built_banks(text):
    """the UF8 script as built: the starting banks' Cubase commands written in (tools/build_scripts.py)"""
    return MARK_BANKS.sub(lambda m: banks_line(script_banks("uf8", DEFAULT_BANKS), False), text, count=1)


def render(surface, text):
    """the built script with your commands written in"""
    if surface not in COMMANDS:
        return text
    keys = script_keys(surface)
    jog = script_jog() if surface == "uf1" else {}
    if surface == "uf8" and my_banks() or surface == "uf1":
        bnk = script_banks(surface)
        if bnk or surface == "uf8":
            text = MARK_BANKS.sub(lambda m: banks_line(bnk), text, count=1)
    if not keys and not jog:
        return text                              # no keys or jog modes of yours: as built
    text = MARK_KEYS.sub(lambda m: "var USER_KEYS = %s   // @@USER_KEYS@@ (yours, from settings.json)" %
                         json.dumps(keys, sort_keys=True), text, count=1)
    if surface == "uf1":
        text = MARK_JOG.sub(lambda m: "var USER_JOG = %s   // @@USER_JOG@@ (yours, from settings.json)" %
                            json.dumps(jog, sort_keys=True), text, count=1)
    return text


# ------------------------------------------------------------------------------ the app
def catalogue():
    """everything the Keys page needs: keys, colours (built-in and yours) and commands"""
    out = {"common": [list(c) for c in COMMON], "views": view_list(), "surfaces": {}}
    for surface, keys in (("uf8", UF8_KEYS), ("uf1", UF1_KEYS)):
        sec = _section(surface)
        cols = sec.get("colours") or {}
        mine = sec.get("keys") or {}
        out["surfaces"][surface] = {
            "keys": [{"name": n, "id": i, "label": l, "group": g,
                      "roles": [r["id"] for r in ROLES[surface] if n in r["keys"]],
                      "command": _cmd_info(surface, n, mine.get(n))} for n, i, l, g in keys],
            "roles": [{"id": r["id"], "desc": r["desc"], "keys": r["keys"],
                       "default": [min(255, x * 2 + (x >> 6)) for x in r["rgb"]],
                       "brief": r["id"] in BRIEF,
                       "mine": list(settings.colour(cols[r["id"]], (255, 255, 255))) if cols.get(r["id"]) not in (None, "") else None}
                      for r in ROLES[surface]],
        }
    jog = _section("uf1").get("jog") or {}
    out["surfaces"]["uf1"]["jog"] = [{"name": n, "ccw": ccw, "cw": cw, "mine": jog.get(n) or {}} for n, ccw, cw in JOG]
    return out


def _cmd_info(surface, name, mine):
    if name not in COMMANDS[surface]:
        return None
    plain, shift, note = COMMANDS[surface][name]
    return {"default": plain, "defaultShift": shift or plain, "ownShift": bool(shift), "note": note, "mine": mine or {}}


def save(surface, colours=None, keys=None, jog=None):
    """the Keys page's changes into settings.json (only what differs from built-in is kept)"""
    sec = dict((settings.SETTINGS.get("surfaces") or {}).get(surface) or {})
    if colours is not None:
        ok = {r["id"] for r in ROLES[surface]}
        sec["colours"] = {k: v for k, v in colours.items() if k in ok and settings.colour(v, None)}
    if keys is not None:
        clean = {}
        for name, v in keys.items():
            if name not in COMMANDS[surface] or not isinstance(v, dict):
                continue
            e = {st: v[st] for st in ("press", "shift") if _cmd(v.get(st)) and (surface == "uf8" or _cmd(v[st])[0] != "view")}
            if e:
                clean[name] = e
        sec["keys"] = clean
    if jog is not None and surface == "uf1":
        names = {n for n, _, _ in JOG}
        sec["jog"] = {n: {d: v[d] for d in ("ccw", "cw") if _ok_pair(v.get(d))}
                      for n, v in jog.items() if n in names and isinstance(v, dict)}
        sec["jog"] = {n: v for n, v in sec["jog"].items() if v}
    sec = {k: v for k, v in sec.items() if v}
    return settings.put_section("surfaces", surface, sec)


# the plug-in kinds' colours: on the UF8's slot keys and in the app's Mixer (its page's kind -> the role)
KIND_ROLES = {"strip": "Slot: channel strip", "eq": "Slot: EQ", "comp": "Slot: compressor", "fx": "Slot: effect", "other": "Slot: other"}


def kind_colours():
    """{kind: your [r, g, b], or None for the built-in one}"""
    cols = _section("uf8").get("colours") or {}
    return {k: (list(settings.colour(cols[r], (255, 255, 255))) if cols.get(r) not in (None, "") else None) for k, r in KIND_ROLES.items()}


def save_kinds(kinds):
    """some kinds' colours ({kind: [r, g, b] or None}); the other colours stay as they are"""
    cols = dict(_section("uf8").get("colours") or {})
    for k, v in (kinds or {}).items():
        if k not in KIND_ROLES:
            continue
        if v is None:
            cols.pop(KIND_ROLES[k], None)
        elif isinstance(v, list) and len(v) == 3 and settings.colour(v, None):
            cols[KIND_ROLES[k]] = v
    save("uf8", colours=cols)
    return kind_colours()


LAYER_ROLES = ("DAW Control layer", "Instruments layer", "MIDI CC layer")


# ------------------------------------------------------- the Soft keys tab (DAW Control)
def _clean_cmd(v):
    c = _cmd(v)
    return None if not c or c[0] == "builtin" else {"cubase": list(c[1:])} if c[0] == "cmd" else {"view": c[1]} if c[0] == "view" else {"keys": c[1]}


def _clean_colour(v):
    return v if v not in (None, "") and settings.colour(v, None) else None


def softkeys():
    """the Soft keys tab: the UF8's ten banks (yours or the starting ones) and the UF1's USER
    banks, as stored, with the starting banks beside them"""
    def raw(b):
        return {"name": b["name"], "kind": b["kind"],
                "keys": [{"label": str(k.get("label") or "")[:BANK_LABEL], "colour": k.get("colour"),
                          "press": _clean_cmd(k.get("press")), "shift": _clean_cmd(k.get("shift"))}
                         for k in b["keys"]]}
    uk = settings.SETTINGS.get("user_keys") or {}
    users = []
    for u in range(3):                         # USER 1-3
        user = []
        for row in settings.user_keys(u):
            user.append([{"label": k["label"], "colour": None, "press": ({"cubase": k["cubase"]} if k["cubase"] else
                                                                           {"keys": k["keys"]} if k["keys"] else None),
                          "shift": _clean_cmd(k["shift"])} for k in row])
        for b in range(5):                     # colours as written (a name or [r, g, b])
            row = uk.get(settings.user_bank_key(u, b)) or []
            for i in range(4):
                if i < len(row) and isinstance(row[i], dict):
                    user[b][i]["colour"] = row[i].get("colour")
        users.append(user)
    return {"banks": [raw(b) for b in banks()], "starting": [raw(b) for b in banks(DEFAULT_BANKS)],
            "mine": bool(my_banks()), "user": users[0], "users": users, "views": view_list(),
            "vpots": [settings.user_vpots(u) for u in range(3)], "common": [list(c) for c in COMMON], "label_max": BANK_LABEL}


def save_softkeys(bank_list=None, user=None, reset=False, users=None, vpots=None):
    """the Soft keys tab's changes into settings.json: surfaces.uf8.banks (reset: the starting
    ones again) and the UF1's USER keys: user (USER 1 alone, as before) or users (USER 1-3)"""
    if isinstance(vpots, list):                 # USER 1-3's V-Pot names
        for u in range(3):
            if u < len(vpots) and isinstance(vpots[u], list):
                settings.put_section("user_vpots", "user%d" % (u + 1),
                                     [{"label": str((v or {}).get("label") or "")[:13]} if isinstance(v, dict) else {"label": ""}
                                      for v in (vpots[u] + [{}] * 8)[:8]])
    if users is not None:
        for u in range(3):
            if u < len(users) and isinstance(users[u], list):
                _save_user(users[u], u)
        user = None
    if reset or bank_list is not None:
        sec = dict(_section("uf8"))
        if reset:
            sec.pop("banks", None)
        else:
            out = []
            for n in range(BANKS):
                b = bank_list[n] if n < len(bank_list) and isinstance(bank_list[n], dict) else {}
                keys = []
                for k in (b.get("keys") or [])[:8]:
                    k = k if isinstance(k, dict) else {}
                    e = {"label": str(k.get("label") or "")[:BANK_LABEL]}
                    for f, v in (("colour", _clean_colour(k.get("colour"))), ("press", _clean_cmd(k.get("press"))),
                                 ("shift", _clean_cmd(k.get("shift")))):
                        if v:
                            e[f] = v
                    keys.append(e)
                e = {"name": str(b.get("name") or "Bank %d" % (n + 1))[:16], "keys": keys}
                if b.get("kind") == "strip":
                    e["kind"] = "strip"
                out.append(e)
            sec["banks"] = out
        settings.put_section("surfaces", "uf8", {k: v for k, v in sec.items() if v})
    if user is not None:
        _save_user(user, 0)
    return softkeys()


def _save_user(user, u):
    """USER u+1's five banks of four into settings.json (user_keys)"""
    for b in range(5):
        row = user[b] if b < len(user) and isinstance(user[b], list) else []
        keys = []
        for i in range(4):
            k = row[i] if i < len(row) and isinstance(row[i], dict) else {}
            e = {"label": str(k.get("label") or "")[:13]}
            if _clean_colour(k.get("colour")):
                e["colour"] = k["colour"]
            c = _clean_cmd(k.get("press"))
            if c and "view" not in c:
                e.update(c)                  # {"keys": ...} or {"cubase": [...]}
            sh = _clean_cmd(k.get("shift"))
            if sh and "view" not in sh:
                e["shift"] = sh
            keys.append(e)
        settings.put_section("user_keys", settings.user_bank_key(u, b), keys)
