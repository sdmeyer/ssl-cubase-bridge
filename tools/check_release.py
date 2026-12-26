#!/usr/bin/env python3
"""
Is this folder ready to be released as <tag>? The version in bridge/ssl_bridge.py, the README's
Status line and the newest CHANGELOG.md entry must all be the tag's. The release workflow runs
this before it publishes; the app compares its own version with the release's tag, so a mismatch
would tell people about an update forever.

    python3 tools/check_release.py v0.35.0
    python3 tools/check_release.py             the three only have to agree with each other
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def versions(root=ROOT):
    def find(path, rx):
        with open(os.path.join(root, *path), encoding="utf-8") as fh:
            m = re.search(rx, fh.read(), re.M)
        return m.group(1) if m else None
    return {"bridge/ssl_bridge.py": find(("bridge", "ssl_bridge.py"), r'^VERSION = "([^"]+)"'),
            "README.md (Status)": find(("README.md",), r"^Status: .*\(v([\d.]+)\)"),
            "CHANGELOG.md (newest)": find(("CHANGELOG.md",), r"^- v([\d.]+):")}


def problems(tag=None, found=None):
    found = found or versions()
    want = tag[1:] if tag and tag.startswith("v") else tag or found["bridge/ssl_bridge.py"]
    return ["%s says %s, not %s" % (k, v, want) for k, v in found.items() if v != want]


if __name__ == "__main__":
    bad = problems(sys.argv[1] if len(sys.argv) > 1 else None)
    print("\n".join(bad) or "Versions agree.")
    sys.exit(1 if bad else 0)
