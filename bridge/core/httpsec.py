"""
Guards for the two local web servers (the app on 127.0.0.1:8759, the bridge's mirror on
127.0.0.1:8760).

Both listen on 127.0.0.1 only, but a web page open in any browser on the Mac can still send
requests to 127.0.0.1. These checks keep the servers to the SSL Bridge pages themselves:

- Host must be 127.0.0.1, localhost or [::1] (any port). A page that reaches us through a
  DNS name pointed at 127.0.0.1 (DNS rebinding) is refused.
- A request that changes anything (POST) is refused when the browser says it comes from
  another site: an Origin that isn't a local address, Origin "null", or Sec-Fetch-Site
  cross-site. Requests with no Origin (curl, the tests) are let through: a program on the
  Mac can do as much as this server anyway.
- CORS: the answer names the asking page's origin only when that is a local page, never "*",
  so other sites can't read the state (track names, plug-ins) either.
- Request bodies are capped (MAX_BODY).
"""

from urllib.parse import urlsplit

LOCAL_HOSTS = ("127.0.0.1", "localhost", "[::1]", "::1")
MAX_BODY = 4 * 1024 * 1024


def _hostname(netloc):
    netloc = (netloc or "").strip().lower()
    if netloc.startswith("["):
        return netloc.split("]")[0] + "]"
    return netloc.rsplit(":", 1)[0] if netloc.count(":") == 1 else netloc


def host_ok(headers):
    """the Host header names this Mac (not a DNS name pointed at it)"""
    h = headers.get("Host")
    return h is None or _hostname(h) in LOCAL_HOSTS


def local_origin(headers):
    """the Origin header when it is a local page, else None"""
    o = headers.get("Origin")
    if not o or o == "null":
        return None
    try:
        u = urlsplit(o)
    except ValueError:
        return None
    if u.scheme in ("http", "https") and _hostname(u.netloc) in LOCAL_HOSTS:
        return o
    return None


def may_change(headers):
    """a POST from a local page, or from no page at all (not from another web site)"""
    if not host_ok(headers):
        return False
    if (headers.get("Sec-Fetch-Site") or "").lower() == "cross-site":
        return False
    o = headers.get("Origin")
    if o is None:
        return True
    return local_origin(headers) is not None


def body_length(headers):
    """Content-Length as a number, 0 when missing or bad; None when over MAX_BODY"""
    try:
        n = int(headers.get("Content-Length") or 0)
    except ValueError:
        return 0
    if n < 0:
        return 0
    return None if n > MAX_BODY else n


def cors(handler):
    """send Access-Control-Allow-Origin for a local page that asked (call before end_headers)"""
    o = local_origin(handler.headers)
    if o:
        handler.send_header("Access-Control-Allow-Origin", o)
        handler.send_header("Vary", "Origin")


def inside(root, name):
    """root/name, normalised, when it stays inside root; else None (no ../ ways out)"""
    import os
    full = os.path.normpath(os.path.join(root, name))
    try:
        if os.path.commonpath([os.path.abspath(root), os.path.abspath(full)]) != os.path.abspath(root):
            return None
    except ValueError:
        return None
    return full
