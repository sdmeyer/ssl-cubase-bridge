"""The UF8's constants and small helpers, shared by surfaces/uf8*.py."""

PORT_NAME = "UF8 Bridge"
# LAYER 1-3: three close blues, very light to deeper. Deeper = more saturated
# rather than dimmer, which would look like the key's unlit state.
LAYER_COLOURS = [(85, 115, 127), (55, 90, 127), (30, 65, 127)]
LAYER_KEYS = (0x40, 0x41, 0x42)
BANK_KEYS = (0x69, 0x6A, 0x6B, 0x6C, 0x6D)   # SOFT 1-5: on DAW Control, the top soft keys' bank
PAGE_LEFT, PAGE_RIGHT = 0x52, 0x53          # PAGE: the channel strip's pages while that bank is on
VPOT_KEY = 0x68                             # V-POT: the top soft keys back to their own job
WHITE_127 = (127, 127, 127)


def db_units(text):
    """'dB' after a fader readout only when it's a level (not FLIP's pan: 'C', 'L50')."""
    t = text.strip().lower()
    return "dB" if t and (t[0].isdigit() or t[0] in "+-." or t.startswith(("inf", "-oo"))) else ""
DEV_BYTE = 0x38
MIDI_PB_MAX = 16383
TOUCH_NOTE0 = 104
TOUCH_RELEASE_QUIET = 0.15
FINE_KEY = 0x6F                      # SHIFT while held, without a UF1 (services/shift.py)
SEL_TWICE = 0.45                            # seconds between two presses of a SEL that spill its track
SPILLS = ("VCA", "BUS", "FX")               # the track types with something connected to show (SysEx 3F)
FOOT = (0x00, 0x01)                         # the foot switches' ids
FLIP_KEY = 0x54                            # FLIP: off on LAYER 2 and 3


def cc_line(name, v):
    """LAYER 3 value line: the V-Pot's name left, its CC value right (19 characters)"""
    return (name[:12] + " " * 19)[:19 - len(str(v))] + str(v)                 # a release counts after this long without touch
VPOT_CC0 = 16
ENCODER_CC = 60
CH_STRIP, CH_BUTTON, CH_PULSE = 0, 1, 2
PARAM_HOLD = 3.0                       # a UC1 parameter readout stays on its strip this long
METER_HOLD, METER_FALL = 0.3, 2         # a level not refreshed for 0.3 s falls 2/127 a tick
RING_MODES = (1, 2, 8, 9)              # dot, fill from left, fill from right, centre-out (found with a probe build, v0.11.10)
