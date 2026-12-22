"""
Your own names for plug-ins (the app's Instruments and Plugins pages): plugin_names.json
next to the README, {class ID: name}. Without one, a plug-in goes by its own name.
"""

import json
import os

from core import paths

PATH = os.path.join(paths.ROOT, "plugin_names.json")


def _user():
    try:
        with open(PATH) as f:
            d = json.load(f)
        return {str(k).upper(): str(v) for k, v in d.items()}
    except (OSError, ValueError):
        return {}


def load():
    """the names built into this version (library/baseline), then yours on top ("" = none)"""
    from services import baseline
    d = {str(k).upper(): str(v) for k, v in baseline.load("plugin_names.json").items()}
    d.update(_user())
    return {k: v for k, v in d.items() if v.strip()}


def set_name(cid, name):
    d = _user()
    name = str(name or "").strip()[:64]
    d[str(cid).upper()] = name                     # "" hides a built-in name too
    tmp = PATH + ".tmp"
    with open(tmp, "w") as f:
        json.dump(d, f, indent=1, sort_keys=True)
    os.replace(tmp, PATH)
    return d
