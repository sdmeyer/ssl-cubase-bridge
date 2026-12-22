#!/usr/bin/env python3
"""
Put the controllers over a Cubase screen recording, lined up in time: a demo clip.

    .venv/bin/python tools/demo_compose.py "Screen Recording 2026-12-21 at 12.30.02.mov" \\
        "sessions/2026-12-21 12.30.05.ssls"  [--out demo.mp4] [--layout overlay|stack|pip]
        [--width 1920] [--nudge 0.0] [--from 0] [--to <end>] [--opacity 1.0]

The second file is a session (it's exported to video first, next to it) or a video
tools/session_video.py made. The two are lined up by when each started:

  - the screen recording: its QuickTime creation date (macOS's screen recorder writes it,
    to the second), else the time in its file name ("Screen Recording … at 12.30.02"),
    else its creation_time tag, else the file's date less its length;
  - the controllers: the moment the session started (to the millisecond).

macOS stamps a screen recording to the second, so the two can be up to a second apart:
--nudge moves the controllers later (+) or earlier (-) by that many seconds. Start the
session first, then the screen recording, and both cover the whole demo.

Layouts: overlay (default) lays the controllers along the bottom of the Cubase picture;
stack puts them under it (a taller video); pip puts them small in the lower right corner.
The screen recording's sound is kept.
"""
import argparse
import datetime
import os
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def ffmpeg_exe():
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return shutil.which("ffmpeg")


FF = ffmpeg_exe()


def probe(path):
    """what ffmpeg says about a file (ffprobe isn't always there): its tags, length, size, audio"""
    r = subprocess.run([FF, "-hide_banner", "-i", path], capture_output=True, text=True)
    txt = r.stderr
    info = {"text": txt}
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", txt)
    if m:
        info["duration"] = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    m = re.search(r"Video:.*?(\d{2,5})x(\d{2,5})", txt)
    if m:
        info["size"] = (int(m.group(1)), int(m.group(2)))
    info["audio"] = "Audio:" in txt
    for key in ("com.apple.quicktime.creationdate", "creation_time", "comment"):
        m = re.search(r"^\s*" + re.escape(key) + r"\s*:\s*(.+)$", txt, re.M)
        if m:
            info[key] = m.group(1).strip()
    return info


def parse_iso(s):
    s = s.strip().replace("Z", "+00:00")
    s = re.sub(r"([+-]\d{2})(\d{2})$", r"\1:\2", s)                # -0500 -> -05:00
    d = datetime.datetime.fromisoformat(s)
    if d.tzinfo is None:
        d = d.astimezone()                                           # local time
    return d.timestamp()


NAME_TIME = re.compile(r"(\d{4}-\d{2}-\d{2}) at (\d{1,2})\.(\d{2})\.(\d{2})(?:\s*([AP]M))?", re.I)


def start_from_name(path):
    """'Screen Recording 2026-12-21 at 12.30.02.mov' (or '… 1.30.02 PM.mov'), local time"""
    m = NAME_TIME.search(os.path.basename(path).replace("\u202f", " "))
    if not m:
        return None
    h = int(m.group(2))
    if m.group(5):
        h = h % 12 + (12 if m.group(5).upper() == "PM" else 0)
    d = datetime.datetime.strptime("%s %02d:%s:%s" % (m.group(1), h, m.group(3), m.group(4)), "%Y-%m-%d %H:%M:%S")
    return d.astimezone().timestamp()


def recording_start(path, info):
    if "com.apple.quicktime.creationdate" in info:
        try:
            return parse_iso(info["com.apple.quicktime.creationdate"]), "its QuickTime creation date"
        except ValueError:
            pass
    t = start_from_name(path)
    if t is not None:
        return t, "the time in its file name"
    if "creation_time" in info:
        try:
            return parse_iso(info["creation_time"]), "its creation_time tag"
        except ValueError:
            pass
    return os.path.getmtime(path) - info.get("duration", 0), "the file's date less its length"


def controllers_start(info):
    m = re.search(r"ssl-bridge-session started=([\d.]+)", info.get("comment", ""))
    if m:
        return float(m.group(1))
    if "creation_time" in info:
        return parse_iso(info["creation_time"])
    return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("screen")
    ap.add_argument("controllers", help="a session (.ssls) or the video tools/session_video.py made of it")
    ap.add_argument("--out")
    ap.add_argument("--layout", choices=("overlay", "stack", "pip"), default="overlay")
    ap.add_argument("--width", type=int, default=1920, help="output width (the screen recording is scaled to it)")
    ap.add_argument("--nudge", type=float, default=0.0, help="move the controllers later (+) or earlier (-), seconds")
    ap.add_argument("--from", dest="t0", type=float, default=0.0, help="start the clip this far into the screen recording")
    ap.add_argument("--to", dest="t1", type=float, help="end the clip here (seconds into the screen recording)")
    ap.add_argument("--opacity", type=float, default=1.0, help="overlay / pip: the controllers' opacity")
    a = ap.parse_args()
    if not FF:
        sys.exit("ffmpeg isn't installed. Run once:  ./setup.sh demo")

    ctrl = a.controllers
    if ctrl.endswith(".ssls"):
        video = ctrl[:-5] + ".mp4"
        if not os.path.exists(video) or os.path.getmtime(video) < os.path.getmtime(ctrl):
            print("exporting the session to video first…", flush=True)
            r = subprocess.run([sys.executable, os.path.join(HERE, "session_video.py"), ctrl, "--out", video])
            if r.returncode:
                sys.exit(r.returncode)
        ctrl = video

    si, ci = probe(a.screen), probe(ctrl)
    if "size" not in si or "size" not in ci:
        sys.exit("couldn't read one of the videos")
    rs, how = recording_start(a.screen, si)
    cs = controllers_start(ci)
    if cs is None:
        sys.exit("the controllers video has no start time: make it with tools/session_video.py")
    offset = cs - rs + a.nudge - a.t0                 # seconds into the clip at which the controllers' first frame shows
    print("screen recording starts %s (from %s); session %s; the controllers come in %+.2f s into the clip" % (
        datetime.datetime.fromtimestamp(rs).strftime("%H:%M:%S"), how,
        datetime.datetime.fromtimestamp(cs).strftime("%H:%M:%S.%f")[:-3], offset), flush=True)

    W = a.width // 2 * 2
    sw, sh = si["size"]
    SH = int(round(sh * W / sw)) // 2 * 2
    cw, ch = ci["size"]
    if a.layout == "pip":
        PW = int(W * 0.46) // 2 * 2
    elif a.layout == "overlay":
        PW = int(W * 0.96) // 2 * 2
    else:
        PW = W
    PH = int(round(ch * PW / cw)) // 2 * 2

    out = a.out or os.path.splitext(a.screen)[0] + " + controllers.mp4"
    cmd = [FF, "-y", "-hide_banner", "-loglevel", "error"]
    if a.t0:
        cmd += ["-ss", "%.3f" % a.t0]
    if a.t1:
        cmd += ["-to", "%.3f" % a.t1]
    cmd += ["-i", a.screen]
    if offset >= 0:
        cmd += ["-itsoffset", "%.3f" % offset, "-i", ctrl]
    else:
        cmd += ["-ss", "%.3f" % -offset, "-i", ctrl]
    alpha = "" if a.opacity >= 1 else ",format=yuva420p,colorchannelmixer=aa=%.2f" % max(0.0, a.opacity)
    if a.layout == "stack":
        fg = ("[0:v]scale=%d:%d,pad=%d:%d:0:0:color=0x0f1012[bg];[1:v]scale=%d:%d[c];"
              "[bg][c]overlay=0:%d:eof_action=pass,format=yuv420p[v]" % (W, SH, W, SH + PH, PW, PH, SH))
    elif a.layout == "pip":
        m = int(W * 0.02)
        fg = ("[0:v]scale=%d:%d[bg];[1:v]scale=%d:%d%s[c];[bg][c]overlay=%d:%d:eof_action=pass,format=yuv420p[v]"
              % (W, SH, PW, PH, alpha, W - PW - m, SH - PH - m))
    else:
        m = int(W * 0.012)
        fg = ("[0:v]scale=%d:%d[bg];[1:v]scale=%d:%d%s[c];[bg][c]overlay=(W-w)/2:%d:eof_action=pass,format=yuv420p[v]"
              % (W, SH, PW, PH, alpha, SH - PH - m))
    cmd += ["-filter_complex", fg, "-map", "[v]"]
    if si["audio"]:
        cmd += ["-map", "0:a:0", "-c:a", "aac", "-b:a", "192k"]
    cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-r", "30", "-movflags", "+faststart", out + ".part.mp4"]
    r = subprocess.run(cmd)
    if r.returncode:
        sys.exit("ffmpeg failed")
    os.replace(out + ".part.mp4", out)
    print("saved " + out)


if __name__ == "__main__":
    main()
