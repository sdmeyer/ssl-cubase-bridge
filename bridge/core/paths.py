"""Where things are: the project folder (README, settings.json, maps.json, cubase/)."""
import os

BRIDGE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # .../bridge
ROOT = os.path.dirname(BRIDGE)                                          # the project folder


def keep_broken(path):
    """a file about to be replaced that isn't valid JSON (a slip while editing it by hand) is
    copied first, as <name>.broken-<time>.bak; returns the copy's path, or None"""
    import json
    import shutil
    import time
    try:
        with open(path, encoding="utf-8") as f:
            text = f.read()
    except (OSError, UnicodeDecodeError):
        text = None if not os.path.exists(path) else "?"
    if not text or not text.strip():
        return None
    try:
        json.loads(text)
        return None
    except ValueError:
        pass
    bak = "%s.broken-%s.bak" % (path, time.strftime("%Y%m%d-%H%M%S"))
    try:
        shutil.copyfile(path, bak)
        return bak
    except OSError:
        return None


def write_json(path, obj, **dump_args):
    """write JSON so a reader never sees half a file: a temporary file beside it (its own name,
    so two saves at once can't clobber each other's), then renamed over the old one"""
    import json
    import tempfile
    keep_broken(path)
    folder = os.path.dirname(path) or "."
    os.makedirs(folder, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix="." + os.path.basename(path) + ".", suffix=".tmp", dir=folder)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(obj, f, **dump_args)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
