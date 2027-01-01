"""
What a UF8 key can do in the app: open or close its window on a page, and open, close or lay out parts of the Mixer.

The window is app.py's (a process of its own), asked at 127.0.0.1:8759/api/window; with no app running, it is started on that
page. The Mixer's parts are the page's: what was pressed goes to it in the state the pages already get (STATE["view_cmd"]), and
it says back what is open (POST /mixer/view), which is what lights the keys.
"""
import json
import os
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

from core import key, settings
from ui import mirror

APP = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "app.py")
APP_PORT = 8759
PAGES = settings.PAGES
PAGE_LIVES = 5.0                  # seconds a Mixer page counts as there after it was last heard
STARTING = 10.0                   # how long the app has to come up before it is started again

open_ = set()                     # what the Mixer pages say is open, and the page the window shows
changed = []                      # called when that changes (the UF8 lights its keys)
_heard = 0.0
_window = None                    # the page the window shows, or None: hidden or not running
_started = -STARTING
_n = 0
_lock = threading.Lock()


def is_open(what):
    if what.startswith("go:"):
        return _window == what[3:]
    if what == "app":
        return _window is not None
    return what in open_ and time.monotonic() - _heard < PAGE_LIVES


def _tell():
    for f in list(changed):
        f()


def _ask_app(go, toggle):
    """app.py's answer: the page its window now shows, or None"""
    req = urllib.request.Request("http://127.0.0.1:%d/api/window" % APP_PORT, data=json.dumps({"go": go, "toggle": toggle}).encode(),
                                 headers={"X-Key": key.current(), "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=3) as r:
        return json.loads(r.read().decode()).get("page")


def _start_app(go):
    """the app isn't running: start it, on that page"""
    global _started
    if time.monotonic() - _started < STARTING:
        return
    _started = time.monotonic()
    subprocess.Popen([sys.executable, APP] + (["--page", go] if go != "app" else []), cwd=os.path.dirname(APP),
                     stdin=subprocess.DEVNULL, start_new_session=True)


def window(go, toggle=True):
    """open the app's window on a page (go: one of PAGES, or "app": as it was), or close it when it is already there"""
    global _window
    try:
        _window = _ask_app(go, toggle)
    except urllib.error.HTTPError as e:                # an older app is running: nothing to do but say so
        print("the app didn't take the window key (%s): quit it and open it again" % e.code, flush=True)
        return
    except OSError:
        _start_app(go)
        _window = go if go in PAGES else "mixer"
    _tell()


def _background(f, *a):
    threading.Thread(target=f, args=a, daemon=True).start()     # never on the thread that reads the controller


def press(what):
    """a key that shows something was pressed"""
    global _n
    if what == "app" or what.startswith("go:"):
        _background(window, what[3:] if what.startswith("go:") else what)
        return
    on = not is_open(what)
    if time.monotonic() - _heard >= PAGE_LIVES:        # no Mixer on the screen: bring it, then do it there
        _background(window, "mixer", False)
        on = True
    with _lock:
        _n += 1
        cmd = {"n": _n, "what": what, "on": on, "at": time.time()}
    with mirror._lock:
        mirror.STATE["view_cmd"] = cmd
        mirror._bump()


def heard(parts):
    """a Mixer page says which parts are open"""
    global _heard, open_
    parts = {str(x) for x in parts[:64]} if isinstance(parts, list) else set()
    new = parts != open_ or time.monotonic() - _heard >= PAGE_LIVES
    open_, _heard = parts, time.monotonic()
    if new:
        _tell()


def closed():
    """the app says its window was hidden or quit"""
    global _window, _heard
    _window, _heard = None, 0.0
    _tell()
