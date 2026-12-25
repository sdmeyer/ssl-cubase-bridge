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


_by_name = {"key": None, "map": {}}


def short_for(name):
    """the name you (or this version) gave the plug-in Cubase calls `name`, or None: Cubase's
    scripts only know a plug-in's own name, so it is looked up by name in the library"""
    from services import plugin_kinds, plugin_library as L
    try:
        key = (L.cache_key(), os.path.getmtime(PATH) if os.path.exists(PATH) else 0)
    except Exception:
        return None
    if key != _by_name["key"]:
        names, m = load(), {}
        for cid, p in L.plugins().items():
            if cid in names:
                m[plugin_kinds.name_key(p["name"])] = names[cid]
        _by_name["key"], _by_name["map"] = key, m
    return _by_name["map"].get(plugin_kinds.name_key(name))
