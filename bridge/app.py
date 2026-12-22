#!/usr/bin/env python3
"""
SSL Bridge app: a window that starts / stops the bridge and mirrors the three
controllers live (for screen-recorded demos).

Started by "SSL Bridge.app" (setup.sh puts it in ~/Applications). It serves the
mirror page and a small control API on 127.0.0.1:8759 and shows them in its own
window (pywebview). The mirror itself reads the running bridge on 127.0.0.1:8760.

Start: first copies the Cubase MIDI Remote scripts into Cubase's folder when
they differ from the ones in this folder (as setup.sh does), then starts the
bridge: through the background agent when it is installed (./agent.sh install),
otherwise as a child of this app (it stops when the app quits).
Stop: stops whichever of the two is running.
"""

import hashlib
import json
import os
import shutil
import signal
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))           # .../bridge
ROOT = os.path.dirname(HERE)
UI_DIR = os.path.join(HERE, "ui", "web")
PORT = 8759
PY = os.path.join(ROOT, ".venv", "bin", "python")
LABEL = "com.community.ssl-cubase-bridge"
PLIST = os.path.expanduser("~/Library/LaunchAgents/%s.plist" % LABEL)
LOG = os.path.expanduser("~/Library/Logs/SSL-Cubase-Bridge.log")
PREFS = os.path.expanduser("~/Library/Application Support/SSL-Cubase-Bridge/app.json")
SCRIPTS = os.path.expanduser("~/Documents/Steinberg/Cubase/MIDI Remote/Driver Scripts/Local/Community")
DOMAIN = "gui/%d" % os.getuid()

_child = None
_message = ""
_lock = threading.Lock()


def _run(*cmd):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=10)
    except Exception as e:
        return subprocess.CompletedProcess(cmd, 1, "", str(e))


def agent_installed():
    return os.path.exists(PLIST)


def agent_running():
    r = _run("launchctl", "print", "%s/%s" % (DOMAIN, LABEL))
    return r.returncode == 0 and "state = running" in r.stdout


def other_bridge():
    """a bridge we didn't start (./run.sh in a Terminal): its pid, or None"""
    r = _run("pgrep", "-f", "bridge/ssl_bridge.py")
    pids = [int(p) for p in r.stdout.split() if p.strip().isdigit()]
    mine = _child.pid if _child and _child.poll() is None else None
    pids = [p for p in pids if p != mine]
    return pids[0] if pids else None


def mirror_answers():
    """any bridge running answers on its mirror port"""
    import urllib.request
    try:
        with urllib.request.urlopen("http://127.0.0.1:8760/state", timeout=0.4) as r:
            return r.status == 200
    except Exception:
        return False


def running():
    return (_child is not None and _child.poll() is None) or mirror_answers() or agent_running() \
        or other_bridge() is not None


def ssl360():
    r = _run("pgrep", "-il", "SSL360|SSL 360")
    return r.stdout.strip()


def _digest(path):
    try:
        with open(path, "rb") as fh:
            return hashlib.sha1(fh.read()).hexdigest()
    except OSError:
        return None


def install_scripts():
    """copy the three MIDI Remote scripts into Cubase's folder where they differ;
    returns the names updated"""
    updated = []
    for d in ("UF8_Bridge", "UC1_Bridge", "UF1_Bridge"):
        src = os.path.join(ROOT, "cubase", "Community", d, "Community_%s.js" % d)
        dst_dir = os.path.join(SCRIPTS, d)
        dst = os.path.join(dst_dir, "Community_%s.js" % d)
        if not os.path.exists(src) or _digest(src) == _digest(dst):
            continue
        os.makedirs(dst_dir, exist_ok=True)
        shutil.copy2(src, dst)
        updated.append(d.split("_")[0])
    return updated


def start():
    global _child, _message
    with _lock:
        if running():
            return "The bridge is already running."
        notes = []
        try:
            up = install_scripts()
            if up:
                notes.append("Cubase scripts updated (%s): in Cubase, Studio > MIDI Remote Manager > "
                             "Reload Scripts, or restart Cubase." % ", ".join(up))
        except PermissionError:
            notes.append("macOS didn't let the app update the Cubase scripts in Documents: allow SSL "
                         "Bridge under System Settings > Privacy & Security > Files and Folders, or "
                         "run ./setup.sh after an update.")
        except Exception as e:
            notes.append("Couldn't update the Cubase scripts: %s" % e)
        busy = ssl360()
        if busy:
            _message = "SSL 360\u00b0 is running and holds the controllers. Quit it (and SSL360Core), then Start."
            return _message
        if agent_installed():
            _run("launchctl", "bootstrap", DOMAIN, PLIST)
            _run("launchctl", "kickstart", "%s/%s" % (DOMAIN, LABEL))
        else:
            os.makedirs(os.path.dirname(LOG), exist_ok=True)
            log = open(LOG, "a")
            env = dict(os.environ, PYTHONUNBUFFERED="1")
            _child = subprocess.Popen([PY, os.path.join(HERE, "ssl_bridge.py")], cwd=HERE,
                                      stdout=log, stderr=subprocess.STDOUT, env=env,
                                      start_new_session=True)
        _message = " ".join(notes)
        return _message


def stop():
    global _child, _message
    with _lock:
        if agent_running():
            _run("launchctl", "bootout", "%s/%s" % (DOMAIN, LABEL))
        if _child and _child.poll() is None:
            _child.terminate()
            try:
                _child.wait(4)
            except subprocess.TimeoutExpired:
                _child.kill()
        _child = None
        pid = other_bridge()
        if pid:
            try:
                os.kill(pid, signal.SIGTERM)
            except OSError:
                pass
        _message = ""
        return ""


def load_prefs():
    try:
        with open(PREFS) as fh:
            return json.load(fh)
    except Exception:
        return {}


def save_prefs(p):
    os.makedirs(os.path.dirname(PREFS), exist_ok=True)
    with open(PREFS, "w") as fh:
        json.dump(p, fh)


# ---------------------------------------------------------------- mapping pages (Instruments, Plugins)

def _lib():
    if HERE not in sys.path:
        sys.path.insert(0, HERE)
    from services import plugin_library, instrument_maps, maps, plugin_names, vst3_inventory, plugin_kinds
    _lib.kinds = plugin_kinds
    return plugin_library, instrument_maps, maps, plugin_names, vst3_inventory


KNOB_LABELS = {0: "LPF", 1: "HPF", 2: "HF Gain", 3: "HF Freq", 4: "HMF Gain", 5: "HMF Freq", 6: "HMF Q",
               7: "LMF Gain", 8: "LMF Freq", 9: "LMF Q", 10: "LF Freq", 11: "LF Gain", 12: "In Gain",
               14: "Ratio", 15: "SC HPF", 16: "Attack", 17: "Release", 18: "Thresh", 19: "Makeup", 20: "Mix",
               22: "Out Gain", 23: "Gate Rel", 24: "Hold", 25: "Gate Thr", 26: "Range", 27: "Release",
               28: "Thresh", 29: "Ratio"}
KEY_LABELS = {8: "HF Bell", 9: "EQ Type", 10: "EQ In", 11: "LF Bell", 20: "Fast Atk", 21: "Peak",
              22: "Dyn In", 23: "Expander", 24: "Gate Fast", 26: "S/C Listen"}


def _defaults(name):
    try:
        with open(os.path.join(ROOT, "library", name)) as f:
            d = json.load(f)
    except (OSError, ValueError):
        d = {}
    if name == "plugin_defaults.json":                 # worked out since the build fill the gaps
        from services import plugin_auto
        for cid, e in plugin_auto.load()["inserts"].items():
            d.setdefault(cid, e)
    return d


def library_list(kind):
    """the Instruments or Plugins list: scanned plug-ins, then installed ones not scanned yet"""
    L, M, MP, N, V = _lib()
    lib = L.instruments() if kind == "instrument" else L.inserts()
    cc_lib = L.cc_only() if kind == "instrument" else {}
    names = N.load()
    inv = V.load()
    known, missing = V.match(inv, L.plugins(), _lib.kinds.links())
    pdef = _defaults("plugin_defaults.json") if kind != "instrument" else {}
    items = []
    for cid, p in lib.items():
        e = {"cid": cid, "name": p["name"], "friendly": names.get(cid, ""), "vendor": (known.get(cid) or {}).get("vendor", ""),
             "params": len(p["params"]), "taken": p.get("taken", "")}
        if kind == "instrument":
            m = M.get(cid)
            e.update(edited=M.is_edited(cid), qc=bool(m and m.get("faders_qc")))
        else:
            u = MP.get(cid)
            d = pdef.get(cid) or {}
            auto_kind = (d.get("uc1") or {}).get("kind", "other")
            kd = ((u.get("uc1") or {}).get("kind") or [0, auto_kind])[1]
            e.update(edited=bool(u.get("uc1") or u.get("eq")), uc1=kd if kd in ("cs", "bc") else "",
                     eq=bool(d.get("eq")) or ((u.get("eq") or {}).get("use") or [0, ""])[1] == "custom")
        items.append(e)
    count = {}
    for e in items:
        count[e["name"].lower()] = count.get(e["name"].lower(), 0) + 1
    for e in items:                              # two plug-ins with one name: which is which
        if count[e["name"].lower()] > 1 and not e["vendor"]:
            e["hint"] = "scanned on track \u201c%s\u201d" % (lib[e["cid"]].get("track") or e["cid"][:8])
    items.sort(key=lambda e: (e["friendly"] or e["name"]).lower())
    want = "instrument" if kind == "instrument" else "insert"
    K = _lib.kinds
    kinds = K.load()
    miss, unknown = [], []
    cc = [{"cid": c, "name": p["name"], "friendly": names.get(c, ""), "vendor": (known.get(c) or {}).get("vendor", ""),
           "scanned": True} for c, p in cc_lib.items()]
    for p in missing:
        k = K.lookup(kinds, p["cid"], p["name"], p["vendor"]) or p["kind"]
        e = {"name": p["name"], "vendor": p["vendor"], "bundle": p["bundle"], "cid": p["cid"], "kind": k,
             "moved": bool(K.lookup(kinds, p["cid"], p["name"], p["vendor"]))}
        if k == want:
            miss.append(e)
        elif k == "cc":
            if kind == "instrument":
                e["scanned"] = False
                cc.append(e)                       # played from the MIDI CC layer: not in the list
        elif k == "unknown":
            unknown.append(e)                      # the bundle doesn't say: listed on both pages
    miss.sort(key=lambda e: e["name"].lower())
    unknown.sort(key=lambda e: e["name"].lower())
    for e in items:
        e["moved"] = bool(K.lookup(kinds, e["cid"], None))
    cc.sort(key=lambda e: (e.get("friendly") or e["name"]).lower())
    return {"items": items, "missing": miss, "unknown": unknown, "cc": cc,
            "all": sorted(({"cid": c, "name": p["name"], "friendly": names.get(c, "")} for c, p in L.plugins().items()),
                          key=lambda e: (e["friendly"] or e["name"]).lower()),
            "inventory": inv and {"scanned": inv.get("scanned"), "count": len(inv.get("plugins") or [])}}


def _plugin_base(cid, lib):
    L, M, MP, N, V = _lib()
    p = lib.get(cid)
    if not p:
        return None, None
    known, _ = V.match(V.load(), L.plugins(), _lib.kinds.links())
    return p, {"cid": cid, "name": p["name"], "friendly": N.load().get(cid, ""), "vendor": (known.get(cid) or {}).get("vendor", ""),
               "scan": p.get("scan"), "taken": p.get("taken"), "params": p["params"]}


def instrument(cid):
    L, M, MP, N, V = _lib()
    p, out = _plugin_base(cid, L.instruments())
    if not p:
        return None
    blank = {"name": p["name"], "faders_qc": False,
             "pages": [{"name": n, "faders": [None] * 8, "vpots": [None] * 8, "keys": [None] * 8} for n in M.PAGE_NAMES]}
    out.update(map=M.get(cid) or blank, default=M.defaults().get(cid), edited=M.is_edited(cid),
               label_max=M.LABEL_MAX, page_names=M.PAGE_NAMES)
    return out


def plugin(cid):
    L, M, MP, N, V = _lib()
    p, out = _plugin_base(cid, L.inserts())
    if not p:
        return None
    out.update(auto=_defaults("plugin_defaults.json").get(cid), user=MP.get(cid),
               knob_labels=KNOB_LABELS, key_labels=KEY_LABELS)
    return out


def eq_curve(bands):
    if HERE not in sys.path:
        sys.path.insert(0, HERE)
    from services import eq_curve as E
    bb = [(int(b.get("kind", 0)), int(b.get("order", 2)), float(b.get("freq", 1000)), float(b.get("gain", 0)),
           float(b.get("q", 1))) for b in bands][:16]
    payload, _ = E.render(True, bb)
    return list(payload[2:])                     # 249 column heights, 0 dB = 100


def _settings_path():
    return os.path.join(ROOT, "settings.json")


def _read_settings():
    try:
        with open(_settings_path()) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def cc_layer():
    s = _read_settings()
    o = s.get("orchestral") or {}
    if HERE not in sys.path:
        sys.path.insert(0, HERE)
    from core import settings as S
    d = S.DEFAULTS["orchestral"]
    profiles = dict(o.get("profiles") or d["profiles"])
    controls = {n: S.controls_for(o, n) for n in profiles}      # built-in V-Pots where never set
    presets = _defaults("cc_presets.json")
    for n, p in presets.items():                    # every suggested profile is there from the start
        if n not in profiles and p.get("faders"):  # (saved into settings.json once you pick or edit it)
            profiles[n] = [list(e) for e in p["faders"]]
            controls[n] = {"vpots": [list(e) for e in p.get("vpots") or []],
                           "keys": [list(e) for e in p.get("keys") or []]}
    return {"profile": o.get("profile") or d["profile"], "profiles": profiles,
            "controls": controls, "channel": o.get("channel", 1), "port": o.get("port", "SSL CC"),
            "presets": presets}      # suggested profiles for your libraries


def save_cc_layer(data):
    s = _read_settings()
    o = s.setdefault("orchestral", {})
    if not o.get("profiles"):
        o["profiles"] = cc_layer()["profiles"]
    name = str(data.get("profile") or "").strip()[:32]
    if not name:
        raise ValueError("no profile name")

    def row(lst):
        out = []
        for i in range(8):
            e = lst[i] if isinstance(lst, list) and i < len(lst) else None
            cc = e[0] if isinstance(e, list) and len(e) > 0 else None
            nm = str(e[1])[:16] if isinstance(e, list) and len(e) > 1 else ""
            out.append([cc if isinstance(cc, int) and 0 <= cc < 128 else None, nm])
        return out
    o["profiles"][name] = row(data.get("faders"))
    o.setdefault("controls", {})[name] = {"vpots": row(data.get("vpots")), "keys": row(data.get("keys")), "set": True}
    o["profile"] = name
    tmp = _settings_path() + ".tmp"
    with open(tmp, "w") as f:
        json.dump(s, f, indent=2)
    os.replace(tmp, _settings_path())
    return cc_layer()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _session(self, method):
        """session list, playback files and video export (bridge/ui/session.py); recording
        itself runs in the bridge (127.0.0.1:8760/record)"""
        path, _, query = self.path.partition("?")
        if not (path.startswith("/sessions") or path.startswith("/export")):
            return False
        try:
            sys.path.insert(0, HERE) if HERE not in sys.path else None
            from ui import session
            r = session.handle(method, path, query)
        except Exception as e:
            r = (500, "application/json", json.dumps({"message": str(e)}).encode())
        if r is None:
            return False
        code, ctype, body = r
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)
        return True

    def do_GET(self):
        path = self.path.split("?")[0]
        if self._session("GET"):
            return
        if path == "/api/status":
            self._json({"running": running(), "agent": agent_installed(), "message": _message})
        elif path == "/api/prefs":
            self._json(load_prefs())
        elif path in ("/api/instruments", "/api/plugins"):
            self._json(library_list("instrument" if path == "/api/instruments" else "insert"))
        elif path in ("/api/instrument", "/api/plugin"):
            from urllib.parse import parse_qs, urlparse
            cid = (parse_qs(urlparse(self.path).query).get("cid") or [""])[0].upper()
            r = instrument(cid) if path == "/api/instrument" else plugin(cid)
            self._json(r if r else {"error": "unknown plug-in"}, 200 if r else 404)
        elif path == "/api/auto/pending":            # scans with no starting map yet (autofill.js)
            from services import plugin_auto
            L, M, MP, N, V = _lib()
            self._json({"pending": plugin_auto.pending(L.instruments(), L.inserts())})
        elif path == "/auto_engine.js":                 # the Cubase scripts' engine, for autofill.js
            from services import plugin_auto
            body = plugin_auto.engine_source().encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
        elif path == "/api/cclayer":
            self._json(cc_layer())
        else:
            name = "index.html" if path in ("/", "") else path.lstrip("/")
            full = os.path.normpath(os.path.join(UI_DIR, name))
            if not full.startswith(UI_DIR) or not os.path.isfile(full):
                self.send_error(404)
                return
            ctype = {"html": "text/html; charset=utf-8", "js": "text/javascript",
                     "css": "text/css", "woff2": "font/woff2", "txt": "text/plain; charset=utf-8"}.get(full.rsplit(".", 1)[-1], "application/octet-stream")
            with open(full, "rb") as fh:
                body = fh.read()
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

    def do_POST(self):
        if self._session("POST"):
            return
        path = self.path.split("?")[0]
        n = int(self.headers.get("Content-Length") or 0)
        data = self.rfile.read(n) if n else b""
        if path == "/api/start":
            self._json({"message": start(), "running": running()})
        elif path == "/api/stop":
            self._json({"message": stop(), "running": running()})
        elif path in ("/api/instrument", "/api/instrument/reset", "/api/cclayer", "/api/plugin",
                      "/api/name", "/api/kind", "/api/link", "/api/vst3/rescan", "/api/eqcurve", "/api/auto/save"):
            try:
                body = json.loads(data or b"{}")
                L, M, MP, N, V = _lib()
                if path == "/api/cclayer":
                    self._json(save_cc_layer(body))
                    return
                if path == "/api/vst3/rescan":
                    inv = V.rescan()
                    self._json({"scanned": inv["scanned"], "count": len(inv["plugins"])})
                    return
                if path == "/api/eqcurve":
                    self._json({"heights": eq_curve(body.get("bands") or [])})
                    return
                cid = str(body.get("cid") or "").upper()
                if path == "/api/auto/save":           # what autofill.js worked out
                    from services import plugin_auto
                    changed = plugin_auto.save(body.get("results"), L.instruments(), L.inserts())
                    self._json({"ok": True, "changed": changed})
                    return
                if path == "/api/link":                # "It's the scanned ...": tie an installed name to a scan
                    if cid and cid not in L.plugins():
                        self._json({"error": "unknown plug-in"}, 404)
                        return
                    _lib.kinds.set_link(body.get("name") or "", cid or None)
                    self._json({"ok": True})
                    return
                if path == "/api/kind":                # Move to Instruments / Plugins (None: as found)
                    k = body.get("kind")
                    if body.get("vendor") and not cid and not body.get("name"):
                        _lib.kinds.set_kind(None, "", k if k in _lib.kinds.KINDS else None, vendor=body["vendor"])
                    else:
                        _lib.kinds.set_kind(cid or None, body.get("name") or "", k if k in _lib.kinds.KINDS else None)
                    self._json({"ok": True})
                    return
                if path == "/api/name":
                    if cid not in L.plugins():
                        self._json({"error": "unknown plug-in"}, 404)
                        return
                    N.set_name(cid, body.get("name"))
                    self._json({"cid": cid, "friendly": N.load().get(cid, "")})
                    return
                if path == "/api/plugin":
                    if cid not in L.inserts():
                        self._json({"error": "unknown plug-in"}, 404)
                        return
                    MP.put(cid, {"name": L.inserts()[cid]["name"], "uc1": body.get("uc1") or {}, "eq": body.get("eq") or {}})
                    self._json(plugin(cid))
                    return
                if cid not in L.instruments():
                    self._json({"error": "unknown instrument"}, 404)
                    return
                if path == "/api/instrument/reset":
                    M.reset(cid)
                else:
                    M.save(cid, body.get("map") or {})
                self._json(instrument(cid))
            except Exception as e:
                self._json({"error": str(e)}, 400)
        elif path == "/api/prefs":
            try:
                p = load_prefs()
                p.update(json.loads(data or b"{}"))
                save_prefs(p)
            except Exception:
                pass
            self._json({"ok": True})
        else:
            self.send_error(404)


def main():
    print("SSL Bridge app: Python %s, folder %s" % (sys.version.split()[0], ROOT), flush=True)
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError as e:
        print("Port %d is busy (%s): is SSL Bridge already open? Showing that one." % (PORT, e), flush=True)
        import webbrowser
        webbrowser.open("http://127.0.0.1:%d/" % PORT)
        return
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = "http://127.0.0.1:%d/" % PORT
    try:
        import webview
    except ImportError:
        import webbrowser
        print("pywebview isn't installed (run ./setup.sh); opening the mirror in your browser instead.")
        webbrowser.open(url)
        try:
            while True:
                time.sleep(3600)
        except KeyboardInterrupt:
            pass
    else:
        webview.create_window("SSL Bridge", url, width=1600, height=640, min_size=(800, 320),
                              background_color="#101113")
        webview.start(private_mode=False)            # keeps the page's settings between runs
    if _child and _child.poll() is None:             # a bridge this app started stops with it
        stop()


if __name__ == "__main__":
    main()
