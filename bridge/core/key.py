"""
The key that the two local web servers want (the app on 8759, the bridge's mirror on 8760). They listen on this Mac only, but any
program here can reach them, another user's included. So there is a key in a file only you can read, and nothing but the pages' own
files is answered without it: the app opens its window with the key after the #, and the pages send it with what they ask for
(ui/web/key.js). It is made the first time it's needed and kept, so the app and the bridge, started apart, have the same one.
Delete the file (with both quit) for a new one.

    python3 bridge/core/key.py      prints the address of the mirror page, for a browser tab
"""
import hmac
import os
import secrets
import sys
from urllib.parse import parse_qs

_key = [None]


def path():
    at = os.environ.get("SSL_BRIDGE_KEY")
    if at:
        return at
    if sys.platform == "darwin":
        return os.path.expanduser("~/Library/Application Support/SSL Cubase Bridge/key")
    return os.path.join(os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config"), "ssl-cubase-bridge", "key")


def _read(at):
    try:
        with open(at, encoding="ascii") as f:
            k = f.read(200).strip()
    except (OSError, UnicodeDecodeError):
        return None
    return k if len(k) == 64 and all(c in "0123456789abcdef" for c in k) else None


def current():
    """the key: read from its file, or made and written there"""
    if _key[0] is None:
        at = path()
        k = _read(at)
        if not k:
            os.makedirs(os.path.dirname(at), mode=0o700, exist_ok=True)
            tmp = "%s.%d.tmp" % (at, os.getpid())
            try:
                os.unlink(tmp)
            except OSError:
                pass
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)      # (never there for anyone else to read)
            with os.fdopen(fd, "w") as f:
                f.write(secrets.token_hex(32) + "\n")
            try:
                os.link(tmp, at)                  # not over one the other process has just made
            except FileExistsError:
                if not _read(at):                 # a damaged one: replaced
                    os.replace(tmp, at)
            except OSError:
                os.replace(tmp, at)
            try:
                os.unlink(tmp)
            except OSError:
                pass
            k = _read(at)
        try:
            os.chmod(at, 0o600)
        except OSError:
            pass
        _key[0] = k
    return _key[0]


def ok(headers, target):
    """whether a request has the key: the X-Key header, or ?key= (an EventSource can't send headers)"""
    given = headers.get("X-Key") or (parse_qs(target.partition("?")[2]).get("key") or [""])[0]
    mine = current()
    return bool(mine) and hmac.compare_digest(given.encode("utf-8", "replace"), mine.encode())


def address(port=8760, page=""):
    return "http://127.0.0.1:%d/%s#key=%s" % (port, page, current())


if __name__ == "__main__":
    print(address())
