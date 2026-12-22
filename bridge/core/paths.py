"""Where things are: the project folder (README, settings.json, maps.json, cubase/)."""
import os

BRIDGE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # .../bridge
ROOT = os.path.dirname(BRIDGE)                                          # the project folder
