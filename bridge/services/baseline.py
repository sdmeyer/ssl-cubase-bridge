"""
Your settings from the installed bridge, built into this version (library/baseline/): the
plug-in names, kinds, links, instrument maps and plug-in maps you had when it was built
(tools/import_installed.py). A fresh install starts from them; your own files on top win.
"""

import json
import os

from core import paths

DIR = os.path.join(paths.ROOT, "library", "baseline")


def load(name):
    try:
        with open(os.path.join(DIR, name)) as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}
