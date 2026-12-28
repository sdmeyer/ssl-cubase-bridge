"""
Every Cubase command, for the app's command browser: read from Cubase's own Key Commands file
(~/Library/Preferences/Cubase <n>/Key Commands.xml, the newest Cubase), which lists each
category and command by the names the MIDI Remote API binds, the keys you gave them, and your
macros (category "Macro"). Without that file: the bridge's short list of common commands.

The file stays where it is: it is read when the app asks, and nothing of it is kept.
"""
import glob
import os
import re
import xml.etree.ElementTree as ET

from services import surface_config

_cache = {}


def find_file():
    """the newest Cubase's Key Commands.xml, or None (CUBASE_KEY_COMMANDS points at another)"""
    own = os.environ.get("CUBASE_KEY_COMMANDS")
    if own:
        return own if os.path.isfile(own) else None
    best, best_v = None, -1
    for p in glob.glob(os.path.expanduser("~/Library/Preferences/Cubase */Key Commands.xml")):
        m = re.search(r"Cubase (\d+)", p)
        v = int(m.group(1)) if m else 0
        if v > best_v:
            best, best_v = p, v
    return best


def _keys(item):
    k = item.find("*[@name='Key']")
    if k is None:
        return []
    if k.tag == "list":
        return [i.get("value") for i in k.findall("item") if i.get("value")]
    return [k.get("value")] if k.get("value") else []


def parse(path):
    """{"categories": [{"name", "commands": [[name, [keys...]], ...]}], "macros": {name: [steps]}}"""
    root = ET.parse(path).getroot()
    cats = []
    cl = root.find("list[@name='Categories']")
    for it in (cl.findall("item") if cl is not None else []):
        n = it.find("string[@name='Name']")
        if n is None:
            continue
        cmds = []
        for c in it.findall("list[@name='Commands']/item"):
            cn = c.find("string[@name='Name']")
            if cn is not None and cn.get("value"):
                cmds.append([cn.get("value"), _keys(c)])
        if cmds:
            cats.append({"name": n.get("value"), "commands": cmds})
    macros = {}
    ml = root.find("list[@name='Macros']")
    for it in (ml.findall("item") if ml is not None else []):
        n = it.find("string[@name='Name']")
        if n is None:
            continue
        steps = []
        for s in it.findall("list[@name='Commands']/item"):
            sc, sn = s.find("string[@name='Category']"), s.find("string[@name='Name']")
            if sc is not None and sn is not None:
                steps.append("%s / %s" % (sc.get("value"), sn.get("value")))
        macros[n.get("value")] = steps
    return {"categories": cats, "macros": macros}


def catalogue(common):
    """what the command browser shows: Cubase's full list when its file is there, with where it
    came from; `common` ([category, name] pairs) always, as the short list"""
    path = find_file()
    out = {"source": None, "categories": [], "macros": {}, "count": 0, "common": [list(c) for c in common]}
    if path:
        try:
            mt = os.path.getmtime(path)
            if _cache.get("key") != (path, mt):
                _cache["key"], _cache["data"] = (path, mt), parse(path)
            out.update(_cache["data"])
            m = re.search(r"(Cubase \d+)", path)
            out["source"] = m.group(1) if m else "Cubase"
        except (OSError, ET.ParseError):
            pass
    if not out["categories"]:                    # no Cubase file: the common ones, by category
        by = {}
        for c, n in common:
            by.setdefault(c, []).append([n, []])
        out["categories"] = [{"name": c, "commands": v} for c, v in by.items()]
    if not any(c["name"] == surface_config.OWN for c in out["categories"]):     # the bridge's own, beside Cubase's
        out["categories"] = out["categories"] + [{"name": surface_config.OWN, "commands": [[n, []] for n in surface_config.OWN_COMMANDS]}]
    out["count"] = sum(len(c["commands"]) for c in out["categories"])
    return out
