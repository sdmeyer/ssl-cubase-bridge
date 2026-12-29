"""
The app's notices, About panel, update check and diagnostics (app.py serves them; notices.js
shows them on every page).

Update check: at most once a day the app asks GitHub for the project's newest release
(https://api.github.com/repos/<REPO>/releases/latest) and compares it with this version. It
sends nothing about you; turn it off in About (app.json "update_check": false). No network, no
release, or any error: nothing is shown.

Diagnostics: what helps with a bug report, with nothing personal: versions, macOS, which
controllers are connected, the Cubase scripts' state, and those of the bridge log's recent lines
that are known to hold no names, serial numbers or paths (SAFE_LINES). The About panel shows exactly what's
copied before you paste it anywhere.
"""
import json
import os
import platform
import re
import subprocess
import threading
import time
import urllib.error
import urllib.request
from core import oops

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


def _tls():
    """checked connections; Python from python.org has no certificates of its own until you run
    its installer script, so macOS's are used then"""
    import ssl
    ctx = ssl.create_default_context()
    if not ctx.get_ca_certs() and os.path.exists("/etc/ssl/cert.pem"):
        ctx.load_verify_locations("/etc/ssl/cert.pem")
    return ctx


def fetch_latest(timeout=6):
    """the newest GitHub release: {"tag", "url", "notes", "name"} or None"""
    req = urllib.request.Request(API, headers={"Accept": "application/vnd.github+json",
                                               "User-Agent": "ssl-cubase-bridge-update-check"})
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=_tls()) as r:
            d = json.loads(r.read(1 << 20).decode("utf-8"))
    except urllib.error.HTTPError as e:
        if e.code == 404:                            # GitHub answered: nothing released
            return None
        raise
    if d.get("draft") or d.get("prerelease") or not parse_version(d.get("tag_name")):
        return None
    url = str(d.get("html_url") or "")               # it becomes a link: this project's page or nothing else
    return {"tag": d["tag_name"], "url": url if url.startswith(RELEASES) else RELEASES,
            "name": d.get("name") or d["tag_name"], "notes": (d.get("body") or "")[:4000]}


def check_updates(enabled, force=False, fetch=fetch_latest, now=None):
    """once a day (or now, with force): remembers the newest release; returns the stored state"""
    now = now or time.time()
    with _lock:
        st = _read_state()
        if not enabled:
            return st
        wait = 3600 if st.get("failed") else DAY      # it failed last time: again in an hour
        if not force and now - st.get("tried", st.get("checked", 0)) < wait:
            return st
        try:
            latest = fetch()
            st = {"checked": now, "tried": now, "latest": latest}
        except Exception:
            st = dict(st, tried=now, failed=True)    # offline: keep what we knew
        _write_state(st)
        return st


def start_update_thread(enabled_fn):
    def loop():
        time.sleep(5)                                # let the window open first
        while True:
            try:
                check_updates(enabled_fn())
            except Exception:
                oops.note()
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


def notices(mirror_state, bridge_running, ssl360_running, cubase_running, current, update_enabled,
            settings_problem=None):
    """the messages every page shows: [{"id", "kind" (warn / info / update), "text", ...}]"""
    out = []
    if ssl360_running:
        out.append({"id": "ssl360", "kind": "warn",
                    "text": "SSL 360\u00b0 is running: it holds the controllers, so the bridge can't. "
                            "Quit SSL 360\u00b0 (and SSL360Core), then Start."})
    if settings_problem:
        out.append({"id": "settings", "kind": "warn", "text": settings_problem})
    bv = (mirror_state.get("bridge") or {}).get("version") if mirror_state else None
    outdated = bool(bv and parse_version(bv) and parse_version(current) and bv != current)
    if outdated:
        out.append({"id": "bridgeversion", "kind": "warn",
                    "text": "The bridge that's running is v%s, this folder is v%s: Stop the bridge and Start it "
                            "again to run the new one." % (bv, current)})
    if bridge_running and mirror_state:
        online = {k for k in UNIT_NAMES if (mirror_state.get(k) or {}).get("online")}
        _ever_online.update(online)
        stuck = [k for k in (mirror_state.get("bridge") or {}).get("refused") or [] if k in UNIT_NAMES]
        if stuck and not ssl360_running:
            out.append({"id": "refused", "kind": "warn",
                        "text": "%s is connected but doesn't answer. Unplug its power and USB for 10 seconds, then plug it "
                                "back in; the bridge picks it up by itself." % " and ".join(UNIT_NAMES[k] for k in stuck)})
        gone = sorted(_ever_online - online - set(stuck))
        if gone:
            out.append({"id": "unplugged", "kind": "warn",
                        "text": "%s disconnected. Check its USB cable and power; the bridge picks it up "
                                "again by itself." % " and ".join(UNIT_NAMES[g] for g in gone)})
        elif not online and not stuck and not ssl360_running and time.time() - ((mirror_state.get("bridge") or {}).get("started") or time.time()) > 8:
            out.append({"id": "nocontrollers", "kind": "warn",
                        "text": "No SSL controllers found. Check they're plugged in and switched on, and that "
                                "SSL 360\u00b0 isn't running."})
        scripts = ((mirror_state.get("cubase") or {}).get("scripts")) or {}
        old = sorted(u for u, s in scripts.items() if s == "old")
        behind = sorted(u for u, s in scripts.items() if s == "install")
        if outdated:
            pass                                     # Stop and Start first (above): that installs the scripts
        elif behind:
            out.append({"id": "install", "kind": "warn",
                        "text": "This folder has a newer %s script than the one installed for Cubase. Press Stop, then "
                                "Start, and reload the scripts in Cubase (Studio > MIDI Remote Manager > Reload "
                                "Scripts). If this note stays, run ./setup.sh once in Terminal." % ", ".join(behind)})
        elif old:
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
# Only lines known to be free of names get through, each as its pattern allows: a line this list
# doesn't know is left out and counted. (Taking names out of any line let some through: a scan's
# file name has the track in it, v0.34.1.) A new log line stays out until it is added here.
_UNIT = r"(?:UF8|UF1|UC1)"
_ERR = r"\[Errno \d+\] (?:Input/Output|[A-Za-z ]){1,40}"        # libusb's own words
SAFE_LINES = [re.compile(p + r"$") for p in (
    r"SSL Cubase bridge [\d.]+ starting \([a-z0-9, ]+\)(?: - SELF TEST)?",
    r"Shutting down",
    r"Another copy of the bridge is already running",
    _UNIT + r": virtual MIDI port \"" + _UNIT + r" Bridge\" is up",
    r"MIDI port \"" + _UNIT + r" Bridge\": could not fix its ID \(CoreMIDI error -?\d+\)",
    r"Mirror: http://127\.0\.0\.1:\d+ \(the SSL Bridge app shows it\)",
    _UNIT + r": not connected \(will keep looking\)",
    _UNIT + r": reconnecting",
    _UNIT + r": (?:it answers again|resetting its USB connection)",
    _UNIT + r": reset: " + _ERR,
    _UNIT + r": too far behind \(\d+ messages waiting\), reconnecting",
    _UNIT + r": opened \(serial \u2026, firmware rev [0-9a-f]+\)",
    _UNIT + r": (?:lost|not responding|open failed|init failed|write error after retry)(?: \(|: )" + _ERR + r"\)?",
    _UNIT + r": present but busy \(" + _ERR + r"\)\. Is SSL 360\u00b0 or SSL360Core running\? Will retry\.",
    _UNIT + r": it refused the start-up handshake\. [A-Za-z0-9 :./,()]+",
    r"UF1: EQ graph (?:\d+ band\(s\)|off \(no EQ on this track\)|redrawn \d+ time\(s\) in the last \d+ s)",
    r"UF1: clock updates from Cubase in the last 10 s: \d+ \(typical gap \d+ ms, longest \d+ ms\)",
    r"UC1: bus comp follows the selected track",
    r"SSL plug-in meters: \d+ connected, \d+ streaming",
    r"settings: (?:upgraded to layout \d+|kept the old file as settings\.json\.v\d+\.bak)",
    r"settings: (?:using the built-in settings|keeping the ones in use)\. [A-Za-z0-9 .,()']+",
    r"settings: re-read settings\.json",
    r"focus mode: mouse-wheel emulation unavailable",
    r"user keys: keyboard shortcuts unavailable",
    r"(?:tick|scriptcheck|maps|repaint|input handler) error \([A-Za-z]+\)",
)]
_STAMP = re.compile(r"^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) (.*)$")


def sanitize_line(line):
    """a log line if it is known to have nothing personal in it, else None"""
    m = _STAMP.match(line.rstrip())
    if not m:
        return None
    t = re.sub(r"serial [^,)]+", "serial \u2026", m.group(2))
    t = re.sub(r"(settings: re-read ).*settings\.json$", r"\1settings.json", t)
    t = re.sub(r"^(Another copy of the bridge is already running).*", r"\1", t)
    t = re.sub(r"^((?:focus mode|user keys): [a-z -]+ unavailable).*", r"\1", t)
    t = re.sub(r"^(?:" + _UNIT + r": )?(tick|input handler|repaint) error: .*", r"\1 error (text)", t)
    return "%s %s" % (m.group(1), t) if any(p.match(t) for p in SAFE_LINES) else None


def log_tail(path, n=60):
    try:
        with open(path, errors="replace") as fh:
            lines = fh.readlines()[-2000:]
    except OSError:
        return []
    out = [l for l in (sanitize_line(x) for x in lines) if l]
    left = sum(1 for x in lines if x.strip()) - len(out)
    return out[-n:] + (["(%d other lines left out: they may name tracks, plug-ins or files)" % left] if left else [])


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
    d = info.get("diag") or {}
    for u, q in sorted((d.get("usb") or {}).items()):
        lines.append("USB %s: %d waiting, %d at most, %d outdated ones skipped" % (
            UNIT_NAMES.get(u, "?"), q.get("waiting", 0), q.get("deepest", 0), q.get("replaced", 0)))
    lines.append("")
    lines.append("Errors caught and carried on from (some are normal, e.g. an older Cubase without a feature):")
    caught = [("bridge", d.get("errors") or {}), ("app", info.get("app_errors") or {})]
    caught += [(u + " script", e) for u, e in sorted((d.get("scripts") or {}).items())]
    n = len(lines)
    for who, e in caught:
        for k, times in sorted(e.items(), key=lambda x: -x[1])[:40]:
            lines.append("  %s: %s x%d" % (who, k, times))
    if len(lines) == n:
        lines.append("  none")
    lines.append("")
    lines.append("Recent log (only lines with no names, serial numbers or paths):")
    lines.extend(info.get("log") or ["(no log)"])
    return "\n".join(lines) + "\n"


def to_clipboard(text):
    try:
        subprocess.run(["pbcopy"], input=text, text=True, timeout=5, check=True)
        return True
    except Exception:
        return False
