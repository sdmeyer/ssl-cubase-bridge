#!/usr/bin/env python3
"""
Turn a recorded session (sessions/*.ssls) into a video of the controllers, frame by frame.

    .venv/bin/python tools/session_video.py "sessions/2026-12-21 12.30.05.ssls"
        [--out video.mp4] [--width 1920] [--height 620] [--fps 30] [--from 0] [--to <end>]

The Controllers page is opened in a headless Chromium in playback mode (?session=…&render=1),
stepped to each frame's time and photographed; the frames are encoded with ffmpeg. Nothing
runs in real time, so the video is smooth whatever the Mac is doing. The video's
creation_time is the moment the session started (tools/demo_compose.py lines it up with a
Cubase screen recording by it).

Needs, once:  ./setup.sh demo   (Playwright + its Chromium, and an ffmpeg)
"""
import argparse
import datetime
import functools
import json
import os
import shutil
import subprocess
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
UI_DIR = os.path.join(ROOT, "bridge", "ui", "web")


def ffmpeg_exe():
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return shutil.which("ffmpeg")


def need(msg):
    print(msg, file=sys.stderr)
    sys.exit(2)


def serve(session_path):
    """the Controllers page + this one session, on a free local port"""
    name = os.path.basename(session_path)

    class H(SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            from urllib.parse import unquote
            path = unquote(self.path.split("?")[0])
            if path.startswith("/sessions/"):
                with open(session_path, "rb") as fh:
                    body = fh.read()
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            return super().do_GET()

    srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=UI_DIR))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, name[:-5] if name.endswith(".ssls") else name


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("session")
    ap.add_argument("--out")
    ap.add_argument("--width", type=int, default=1920)
    ap.add_argument("--height", type=int, default=620)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--from", dest="t0", type=float, default=0.0)
    ap.add_argument("--to", dest="t1", type=float)
    ap.add_argument("--progress", help="write {done, message} here as it goes (the app reads it)")
    a = ap.parse_args()

    if not os.path.isfile(a.session):
        need("no such session: %s" % a.session)
    out = a.out or os.path.splitext(a.session)[0] + ".mp4"
    W, H = a.width // 2 * 2, a.height // 2 * 2

    def progress(done, msg):
        if a.progress:
            try:
                with open(a.progress, "w") as fh:
                    json.dump({"done": round(done, 3), "message": msg}, fh)
            except Exception:
                pass

    def launch(p):
        """the Mac's own Google Chrome (or Edge) when it has one: nothing to download;
        else the Chromium that  ./setup.sh demo  downloads"""
        errs = []
        for kw in ({"channel": "chrome"}, {"channel": "msedge"}, {}):
            try:
                return p.chromium.launch(**kw)
            except Exception as e:
                errs.append(str(e).splitlines()[0])
        need("No browser to draw with: install Google Chrome, or run once:  ./setup.sh demo  (%s)" % errs[-1])

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        need("Playwright isn't installed. Run once:  ./setup.sh demo")
    ff = ffmpeg_exe()
    if not ff:
        need("ffmpeg isn't installed. Run once:  ./setup.sh demo")
    try:                                               # it runs at all (not blocked by macOS)
        subprocess.run([ff, "-version"], stdin=subprocess.DEVNULL, capture_output=True, timeout=30, check=True)
    except Exception as e:
        need("ffmpeg (%s) won't run: %s" % (ff, e))

    srv, name = serve(a.session)
    url = "http://127.0.0.1:%d/index.html?session=%s&render=1" % (srv.server_address[1], __import__("urllib.parse").parse.quote(name))
    with sync_playwright() as p:
        browser = launch(p)
        page = browser.new_page(viewport={"width": W, "height": H})
        page.goto(url)
        page.wait_for_function("window.__session && (window.__session.duration || window.__session.error)", timeout=120000)
        info = page.evaluate("window.__session.error ? {error: window.__session.error} : "
                             "{started: window.__session.started, duration: window.__session.duration, frames: window.__session.frames}")
        if info.get("error"):
            need("couldn't play the session: %s" % info["error"])
        t0 = max(0.0, a.t0)
        t1 = min(info["duration"], a.t1) if a.t1 else info["duration"]
        n = max(1, int(round((t1 - t0) * a.fps)))
        start = datetime.datetime.fromtimestamp(info["started"] + t0, datetime.timezone.utc)
        tmp = out[:-4] + ".part.mp4" if out.endswith(".mp4") else out + ".part.mp4"
        # v0.20.3: frames go to a folder first (only the ones that change; a list says how long
        # each shows), then ffmpeg encodes them in one go. Piping frames straight into ffmpeg
        # stalled on some Macs with no word of why; this way ffmpeg's own messages are kept.
        work = out[:-4] + ".frames" if out.endswith(".mp4") else out + ".frames"
        shutil.rmtree(work, ignore_errors=True)
        os.makedirs(work)
        print("%s: %d frames, %.1f s at %d fps, %dx%d" % (name, n, t1 - t0, a.fps, W, H), flush=True)
        page.wait_for_timeout(300)                    # fonts settle
        last_at, prev_t, shots, held = None, None, 0, []     # held: [file, frame count]
        for i in range(n):
            t = t0 + i / a.fps
            at, ft = page.evaluate("t => window.__session.seek(t)", t)
            # nothing changed on the controllers and no knob highlight is fading: the same picture again
            if held and at == last_at and t - ft > 0.4 and prev_t - ft > 0.4:
                held[-1][1] += 1
            else:
                f = os.path.join(work, "%06d.jpg" % shots)
                page.screenshot(type="jpeg", quality=92, path=f)
                held.append([f, 1])
                shots += 1
            last_at, prev_t = at, t
            if i % 15 == 0:
                progress(0.9 * i / n, "drawing frame %d of %d" % (i, n))
        browser.close()
    srv.shutdown()
    lst = os.path.join(work, "list.txt")
    with open(lst, "w") as fh:
        for f, k in held:
            fh.write("file '%s'\nduration %.6f\n" % (os.path.basename(f), k / a.fps))
        fh.write("file '%s'\n" % os.path.basename(held[-1][0]))      # the concat demuxer drops the last duration
    progress(0.9, "encoding")
    print("encoding %d pictures with %s" % (shots, ff), flush=True)
    cmd = [ff, "-y", "-nostdin", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst,
           "-vf", "fps=%d,format=yuv420p" % a.fps, "-frames:v", str(n),
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-movflags", "+faststart",
           "-metadata", "creation_time=" + start.strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
           "-metadata", "comment=ssl-bridge-session started=%.3f" % (info["started"] + t0),
           "-metadata", "title=SSL Bridge session " + name, tmp]
    try:
        r = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, text=True,
                           timeout=max(300, n / 5))
    except subprocess.TimeoutExpired:
        need("ffmpeg took too long and was stopped (%s)" % ff)
    if r.returncode != 0:
        need("ffmpeg failed (%s): %s" % (ff, (r.stderr or "").strip()[-600:]))
    shutil.rmtree(work, ignore_errors=True)
    os.replace(tmp, out)
    progress(1.0, "saved " + out)
    print("saved %s (%d of %d frames drawn)" % (out, shots, n))


if __name__ == "__main__":
    main()
