"""
The app's notices, About panel, update check and diagnostics (app.py serves them; notices.js
shows them on every page).

Update check: at most once a day the app asks GitHub for the project's newest release
(https://api.github.com/repos/<REPO>/releases/latest) and compares it with this version. It
sends nothing about you; turn it off in About (app.json "update_check": false). No network, no
release, or any error: nothing is shown.

Diagnostics: what helps with a bug report, with nothing personal: versions, macOS, which
controllers are connected, the Cubase scripts' state, and the bridge log's recent lines with
names, serial numbers, paths and raw data taken out. The About panel shows exactly what's
copied before you paste it anywhere.
"""
import json
import os
import platform
import re
import subprocess
import threading
import time
import urllib.request

REPO = "sdmeyer/ssl-cubase-bridge"
RELEASES = "https://github.com/%s/releases" % REPO
API = "https://api.github.com/repos/%s/releases/latest" % REPO
DAY = 24 * 3600
STATE_FILE = os.path.expanduser("~/Library/Application Support/SSL-Cubase-Bridge/update.json")

_lock = threading.Lock()


# ------------------------------------------------------------------ versions
def parse_version(v):
    """'v0.34.0' / '0.34.0' -> (0, 34, 0); anything else -> None"""
    m = re.match(r"^\s*v?(\d+)\.(\d+)\.(\d+)\s*$", str(v or ""))
    return tuple(int(x) for x in m.groups()) if m else None


def newer(latest, current):
    a, b = parse_version(latest), parse_version(current)
    return bool(a and b and a > b)


# ------------------------------------------------------------------ update check
def _read_state():
    try:
        with open(STATE_FILE) as fh:
            return json.load(fh)
    except Exception:
        return {}


def _write_state(st):
    try:
        os.makedirs(os.path.dirname(STATE_FILE), exist_ok=True)
        with open(STATE_FILE, "w") as fh:
            json.dump(st, fh)
    except OSError:
        pass


def fetch_latest(timeout=6):
    """the newest GitHub release: {"tag", "url", "notes", "name"} or None"""
    req = urllib.request.Request(API, headers={"Accept": "application/vnd.github+json",
                                               "User-Agent": "ssl-cubase-bridge-update-check"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        d = json.loads(r.read().decode("utf-8"))
    if d.get("draft") or d.get("prerelease") or not parse_version(d.get("tag_name")):
        return None
    return {"tag": d["tag_name"], "url": d.get("html_url") or RELEASES,
            "name": d.get("name") or d["tag_name"], "notes": (d.get("body") or "")[:4000]}


def check_updates(enabled, force=False, fetch=fetch_latest, now=None):
    """once a day (or now, with force): remembers the newest release; returns the stored state"""
    now = now or time.time()
    with _lock:
        st = _read_state()
        if not enabled:
            return st
        if not force and now - st.get("checked", 0) < DAY:
            return st
        try:
            latest = fetch()
            st = {"checked": now, "latest": latest}
        except Exception:
            st = dict(st, checked=now)               # offline: try again tomorrow, keep what we knew
        _write_state(st)
        return st


def start_update_thread(enabled_fn):
    def loop():
        time.sleep(5)                                # let the window open first
        while True:
            try:
                check_updates(enabled_fn())
            except Exception:
                pass
            time.sleep(3600)                         # check_updates itself keeps it to once a day
    threading.Thread(target=loop, name="update-check", daemon=True).start()


def update_notice(current, enabled):
    if not enabled:
        return None
    latest = (_read_state() or {}).get("latest")
    if not latest or not newer(latest.get("tag"), current):
        return None
    return {"id": "update-" + latest["tag"], "kind": "update", "dismissable": True,
            "text": "SSL Cubase Bridge %s is available (you have v%s)." % (latest["tag"], current),
            "link": {"label": "What's new", "url": latest.get("url") or RELEASES},
            "notes": latest.get("notes", ""),
            "help": "To update: in Terminal, cd to the bridge's folder and run git pull, then reopen the app."}


# ------------------------------------------------------------------ notices
UNIT_NAMES = {"uf8": "UF8", "uf1": "UF1", "uc1": "UC1"}
_ever_online = set()


def notices(mirror_state, bridge_running, ssl360_running, cubase_running, current, update_enabled):
    """the messages every page shows: [{"id", "kind" (warn / info / update), "text", ...}]"""
    out = []
    if ssl360_running:
        out.append({"id": "ssl360", "kind": "warn",
                    "text": "SSL 360\u00b0 is running: it holds the controllers, so the bridge can't. "
                            "Quit SSL 360\u00b0 (and SSL360Core), then Start."})
    bv = (mirror_state.get("bridge") or {}).get("version") if mirror_state else None
    if bv and parse_version(bv) and parse_version(current) and bv != current:
        out.append({"id": "bridgeversion", "kind": "warn",
                    "text": "The bridge that's running is v%s, this folder is v%s: Stop the bridge and Start it "
                            "again to run the new one." % (bv, current)})
    if bridge_running and mirror_state:
        online = {k for k in UNIT_NAMES if (mirror_state.get(k) or {}).get("online")}
        _ever_online.update(online)
        gone = sorted(_ever_online - online)
        if gone:
            out.append({"id": "unplugged", "kind": "warn",
                        "text": "%s disconnected. Check its USB cable and power; the bridge picks it up "
                                "again by itself." % " and ".join(UNIT_NAMES[g] for g in gone)})
        elif not online and not ssl360_running and time.time() - ((mirror_state.get("bridge") or {}).get("started") or time.time()) > 8:
            out.append({"id": "nocontrollers", "kind": "warn",
                        "text": "No SSL controllers found. Check they're plugged in and switched on, and that "
                                "SSL 360\u00b0 isn't running."})
        scripts = ((mirror_state.get("cubase") or {}).get("scripts")) or {}
        old = sorted(u for u, s in scripts.items() if s == "old")
        if old:
            out.append({"id": "reload", "kind": "warn",
                        "text": "Cubase is running an older copy of the %s script%s. In Cubase: Studio > "
                                "MIDI Remote Manager > Reload Scripts (or restart Cubase)."
                                % (", ".join(old), "s" if len(old) > 1 else "")})
        elif cubase_running is False:
            out.append({"id": "nocubase", "kind": "info", "text": "Cubase isn't open. The controllers come alive when it is."})
        elif cubase_running and scripts and all(s == "none" for s in scripts.values()) \
                and time.time() - ((mirror_state.get("bridge") or {}).get("started") or time.time()) > 20:
            out.append({"id": "noscripts", "kind": "warn",
                        "text": "Cubase is open but its bridge scripts haven't said hello. In Cubase: Studio > "
                                "MIDI Remote Manager: check UF8 Bridge, UF1 Bridge and UC1 Bridge are there "
                                "and enabled, then Reload Scripts."})
    u = update_notice(current, update_enabled)
    if u:
        out.append(u)
    return out


def cubase_running():
    """True / False, or None when it can't be told"""
    try:
        r = subprocess.run(["pgrep", "-il", "cubase"], capture_output=True, text=True, timeout=3)
    except Exception:
        return None
    names = [l.split(None, 1)[1] for l in r.stdout.splitlines() if " " in l]
    return any(n.lower().startswith("cubase") and "bridge" not in n.lower() for n in names)


# ------------------------------------------------------------------ diagnostics
_DROP = re.compile(r"(\bIN\s+[0-9a-f]{2} |MIDI  |scanning plug-ins|maps: |SSL plug-in: |presets: )")
_QUOTED = re.compile(r"(['\"])(?:(?!\1).)*\1")
_SERIAL = re.compile(r"serial [^,)\s]+")


def sanitize_line(line, home=None, user=None):
    """a log line with nothing personal in it; None to leave it out"""
    if _DROP.search(line):
        return None
    home = home or os.path.expanduser("~")
    user = user or os.path.basename(home)
    line = line.replace(home, "~")
    if user and len(user) > 2:
        line = re.sub(re.escape(user), "<user>", line, flags=re.I)
    line = _QUOTED.sub("'\u2026'", line)
    line = _SERIAL.sub("serial \u2026", line)
    return line.rstrip()


def log_tail(path, n=60):
    try:
        with open(path, errors="replace") as fh:
            lines = fh.readlines()[-2000:]
    except OSError:
        return []
    out = [l for l in (sanitize_line(x) for x in lines) if l]
    return out[-n:]


def diagnostics(info):
    """the text Copy diagnostics puts on the clipboard. info: versions and states from app.py"""
    mac = platform.mac_ver()[0] or platform.platform()
    lines = ["SSL Cubase Bridge diagnostics",
             "bridge v%s, app v%s" % (info.get("bridge_version") or "?", info.get("version")),
             "macOS %s (%s), Python %s" % (mac, platform.machine(), platform.python_version()),
             "bridge running: %s; background agent: %s" % (info.get("running"), info.get("agent")),
             "SSL 360 running: %s; Cubase open: %s" % (bool(info.get("ssl360")), info.get("cubase"))]
    st = info.get("mirror") or {}
    lines.append("controllers online: " + (", ".join(UNIT_NAMES[k] for k in UNIT_NAMES if (st.get(k) or {}).get("online")) or "none"))
    scripts = (st.get("cubase") or {}).get("scripts") or {}
    lines.append("Cubase scripts: " + (", ".join("%s %s" % (u, s) for u, s in sorted(scripts.items())) or "unknown"))
    lines.append("settings layout: %s" % info.get("settings_version"))
    lines.append("layers: %s" % ", ".join(info.get("layers") or []))
    lines.append("")
    lines.append("Recent log (names, serial numbers and paths removed):")
    lines.extend(info.get("log") or ["(no log)"])
    return "\n".join(lines) + "\n"


def to_clipboard(text):
    try:
        subprocess.run(["pbcopy"], input=text, text=True, timeout=5, check=True)
        return True
    except Exception:
        return False
