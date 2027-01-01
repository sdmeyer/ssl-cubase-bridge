"""
Session recordings of the controllers, for demo videos.

While a recording runs, every change to the mirror's state (what the three controllers
show: screens, lamps, rings, meters, faders, keys under the hand) is written, at most 30
times a second, to

    sessions/<YYYY-MM-DD HH.MM.SS>.ssls      gzip, one JSON line per change

The first line is a header ({"kind": "ssl-bridge-session", "started": <epoch seconds>, ...});
each later line is [seconds since the start, <the state as JSON>]. A sidecar
<name>.json (written when the recording stops) holds the length and frame count.

It runs inside the bridge, so the SSL Bridge app can be closed while you record.
Start and stop it from the Controllers page, or from a terminal:

    curl -X POST -H "X-Key: $(cat ~/Library/Application\ Support/SSL\ Cubase\ Bridge/key)" http://127.0.0.1:8760/record/start
    curl -X POST -H "X-Key: $(cat ~/Library/Application\ Support/SSL\ Cubase\ Bridge/key)" http://127.0.0.1:8760/record/stop

tools/session_video.py turns a session into a video; tools/demo_compose.py puts it
over a Cubase screen recording.
"""

import gzip
import json
import os
import re
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
DIR = os.environ.get("SSL_BRIDGE_SESSIONS") or os.path.join(ROOT, "sessions")
EXT = ".ssls"
FPS = 30
MAX_SECONDS = 4 * 3600                      # a forgotten recording stops itself after 4 hours

_lock = threading.Lock()
_rec = None                                 # the recording in progress
_export = {"running": False}                # tools/session_video.py run from the app
_proc = [None]                              # its process, to cancel it


def _log(msg):
    try:
        from core.common import log
        log("session: " + msg)
    except Exception:
        pass


def _name_ok(name):
    return bool(name) and re.fullmatch(r"[0-9A-Za-z ._-]{1,80}", name) is not None and ".." not in name


class _Recording(threading.Thread):
    def __init__(self, mirror, version):
        super().__init__(name="session-record", daemon=True)
        self.mirror = mirror
        self.started = time.time()
        self.name = time.strftime("%Y-%m-%d %H.%M.%S", time.localtime(self.started))
        self.path = os.path.join(DIR, self.name + EXT)
        self.frames = 0
        self.stopping = False
        os.makedirs(DIR, exist_ok=True)
        self.fh = gzip.open(self.path, "wt", encoding="utf-8", compresslevel=5)
        tz = time.strftime("%z", time.localtime(self.started))
        self.fh.write(json.dumps({"kind": "ssl-bridge-session", "v": 1, "started": self.started, "tz": tz,
                                  "version": version, "fps": FPS}) + "\n")

    def run(self):
        seen = -1
        try:
            while not self.stopping:
                body, v = self.mirror.snapshot()
                now = time.time()
                if v != seen:
                    seen = v
                    self.fh.write("[%.3f,%s]\n" % (now - self.started, body))
                    self.frames += 1
                if now - self.started > MAX_SECONDS:
                    _log("stopped by itself after %d hours" % (MAX_SECONDS // 3600))
                    break
                with self.mirror._lock:
                    if self.mirror._version == seen:
                        self.mirror._changed.wait(0.5)
                time.sleep(1.0 / FPS)
        except Exception as e:
            _log("recording failed: %s" % e)
        finally:
            self._close()

    def _close(self):
        try:
            self.fh.close()
        except Exception:
            pass
        info = {"name": self.name, "started": self.started, "duration": round(time.time() - self.started, 3),
                "frames": self.frames}
        try:
            with open(os.path.join(DIR, self.name + ".json"), "w") as f:
                json.dump(info, f)
        except Exception:
            pass
        self.info = info


def start(version=""):
    """start recording (no-op if one is running); returns status()"""
    global _rec
    from ui import mirror
    with _lock:
        if _rec is None or not _rec.is_alive():
            _rec = _Recording(mirror, version)
            _rec.start()
            _log("recording %s" % _rec.path)
    return status()


def stop():
    global _rec
    with _lock:
        r, _rec = _rec, None
    if r is None:
        return status()
    r.stopping = True
    r.join(3)
    _log("stopped %s: %.1f s, %d frames" % (r.name, time.time() - r.started, r.frames))
    s = status()
    s["last"] = getattr(r, "info", {"name": r.name})
    return s


def status():
    r = _rec
    on = r is not None and r.is_alive()
    s = {"recording": on, "dir": DIR, "export": export_status()}
    if on:
        s.update(name=r.name, started=r.started, elapsed=round(time.time() - r.started, 1), frames=r.frames)
    return s


def export_status():
    """the export's state; while it runs, its progress file (the tool writes it every half second)"""
    if _export.get("running"):
        try:
            with open(os.path.join(DIR, ".export-progress.json")) as fh:
                _export.update(json.load(fh))
        except Exception:
            pass
    return dict(_export)


def cancel_export():
    pr = _proc[0]
    if pr is None:
        return {"ok": False, "message": "no export running"}
    _export["cancelled"] = True
    try:
        os.killpg(pr.pid, 15)                  # the tool, its browser and ffmpeg
    except Exception:
        pr.terminate()
    return {"ok": True}


def read_header(path):
    with gzip.open(path, "rt", encoding="utf-8") as fh:
        return json.loads(fh.readline())


def sessions():
    """the recordings, newest first: name, started, duration, frames, size"""
    out = []
    if not os.path.isdir(DIR):
        return out
    live = _rec.name if (_rec is not None and _rec.is_alive()) else None
    for f in os.listdir(DIR):
        if not f.endswith(EXT):
            continue
        name = f[:-len(EXT)]
        p = os.path.join(DIR, f)
        info = {"name": name, "size": os.path.getsize(p), "recording": name == live}
        side = os.path.join(DIR, name + ".json")
        try:
            with open(side) as fh:
                info.update(json.load(fh))
        except Exception:
            try:
                info["started"] = read_header(p).get("started")
            except Exception:
                pass
        video = os.path.join(DIR, name + ".mp4")
        if os.path.exists(video):
            info["video"] = video
        out.append(info)
    out.sort(key=lambda i: i.get("started") or 0, reverse=True)
    return out


def session_file(name):
    if not _name_ok(name):
        return None
    p = os.path.join(DIR, name + EXT)
    return p if os.path.isfile(p) else None


def export(name, width=1920, height=620):
    """run tools/session_video.py in the background; progress in status()['export']"""
    import subprocess
    import sys
    p = session_file(name)
    if not p:
        return {"ok": False, "message": "no session called %s" % name}
    if _export.get("running"):
        return {"ok": False, "message": "an export is already running"}
    py = os.path.join(ROOT, ".venv", "bin", "python")
    if not os.path.exists(py):
        py = sys.executable
    tool = os.path.join(ROOT, "tools", "session_video.py")
    out = os.path.join(DIR, name + ".mp4")
    prog = os.path.join(DIR, ".export-progress.json")
    _export.clear()
    _export.update(running=True, name=name, done=0.0, message="starting", out=out)

    log = os.path.join(DIR, ".export.log")

    def run():
        try:
            with open(log, "w") as lf:
                proc = subprocess.Popen([py, tool, p, "--out", out, "--width", str(width), "--height", str(height),
                                         "--progress", prog], stdin=subprocess.DEVNULL, stdout=lf,
                                        stderr=subprocess.STDOUT, start_new_session=True)
                _export["pid"] = proc.pid
                _proc[0] = proc
                ok = proc.wait() == 0
            tail = []
            try:
                with open(log) as fh:
                    tail = [l.rstrip() for l in fh if l.strip()][-4:]
            except OSError:
                pass
            if _export.get("cancelled") or not ok:         # leftovers of a stopped export
                import shutil
                shutil.rmtree(out[:-4] + ".frames", ignore_errors=True)
                try:
                    os.remove(out[:-4] + ".part.mp4")
                except OSError:
                    pass
            if _export.get("cancelled"):
                _export.update(running=False, ok=False, message="cancelled")
            else:
                _export.update(running=False, ok=ok, done=1.0 if ok else _export.get("done", 0),
                               message=("saved " + out) if ok else ("\n".join(tail) or "export failed"))
            _log("export %s: %s" % (name, _export["message"].splitlines()[-1] if _export["message"] else ""))
        except Exception as e:
            _export.update(running=False, ok=False, message=str(e))
        finally:
            _proc[0] = None
    threading.Thread(target=run, name="session-export", daemon=True).start()
    return {"ok": True}


def owns(path):
    """whether handle() answers this path: what the servers want the key for"""
    return path in ("/record", "/sessions", "/export") or path.startswith(("/record/", "/sessions/", "/export/"))


def handle(method, path, query=None):
    """the HTTP side, shared by the mirror server (8760) and the app (8759):
    returns (status, content type, body bytes) or None when the path isn't ours"""
    from urllib.parse import unquote, parse_qs
    q = parse_qs(query or "")
    js = lambda o, code=200: (code, "application/json", json.dumps(o).encode())
    if path == "/record" and method == "GET":
        return js(status())
    if path == "/record/start" and method == "POST":
        try:
            from ui import mirror
            ver = (mirror.STATE.get("bridge") or {}).get("version", "")
            if not (mirror.STATE.get("bridge") or {}).get("started"):
                return js({"recording": False, "message": "the bridge isn't running"}, 409)
        except Exception:
            ver = ""
        return js(start(ver))
    if path == "/record/stop" and method == "POST":
        return js(stop())
    if path == "/sessions" and method == "GET":
        return js({"dir": DIR, "sessions": sessions()})
    if path.startswith("/sessions/") and method == "GET":
        name = unquote(path[len("/sessions/"):])
        if name.endswith(EXT):
            name = name[:-len(EXT)]
        p = session_file(name)
        if not p:
            return js({"message": "not found"}, 404)
        with open(p, "rb") as fh:
            return 200, "application/octet-stream", fh.read()
    if path == "/export" and method == "GET":
        return js(export_status())
    if path == "/export" and method == "POST":
        name = (q.get("name") or [""])[0]
        try:
            w = max(320, min(3840, int((q.get("width") or ["1920"])[0])))
            h = max(180, min(2160, int((q.get("height") or ["620"])[0])))
        except ValueError:
            return js({"message": "width and height are numbers"}, 400)
        return js(export(name, w, h))
    if path == "/export/cancel" and method == "POST":
        return js(cancel_export())
    if path == "/export/reveal" and method == "POST":
        name = (q.get("name") or [""])[0]
        f = os.path.join(DIR, name + ".mp4") if _name_ok(name) else None
        if f and os.path.exists(f):
            import subprocess
            subprocess.Popen(["open", "-R", f])
            return js({"ok": True})
        return js({"ok": False}, 404)
    return None
