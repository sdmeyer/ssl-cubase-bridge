"""Where things are: the project folder (README, settings.json, maps.json, cubase/)."""
import os

BRIDGE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # .../bridge
ROOT = os.path.dirname(BRIDGE)                                          # the project folder


def write_json(path, obj, **dump_args):
    """write JSON so a reader never sees half a file: a temporary file beside it (its own name,
    so two saves at once can't clobber each other's), then renamed over the old one"""
    import json
    import tempfile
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
