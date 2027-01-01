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

import json
import os
import signal
import subprocess
import sys
import threading
import time
import urllib.request
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))           # .../bridge
ROOT = os.path.dirname(HERE)
UI_DIR = os.path.join(HERE, "ui", "web")
if HERE not in sys.path:
    sys.path.insert(0, HERE)
from core import oops
from core import httpsec  # noqa: E402  (the Host / Origin checks for both servers)
from core import key  # noqa: E402  (and the key they want)
from ui import session  # noqa: E402
from core import paths as _paths  # noqa: E402

PORT = 8759
PY = os.path.join(ROOT, ".venv", "bin", "python")
LABEL = "com.community.ssl-cubase-bridge"
PLIST = os.path.expanduser("~/Library/LaunchAgents/%s.plist" % LABEL)
LOG = os.path.expanduser("~/Library/Logs/SSL-Cubase-Bridge.log")
PREFS = os.path.expanduser("~/Library/Application Support/SSL-Cubase-Bridge/app.json")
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


BRIDGE_LOCK = os.path.expanduser("~/Library/Logs/SSL-Cubase-Bridge.lock")   # ssl_bridge.LOCK_PATH


def other_bridge():
    """a bridge we didn't start (./run.sh in a Terminal): its pid, or None. The bridge writes its
    pid into its lock file; only that process, still running the bridge, counts (a search of every
    command line also found an editor with ssl_bridge.py open, and Stop ended it: v0.34.1)"""
    try:
        with open(BRIDGE_LOCK) as f:
            pid = int(f.read().strip())
    except (OSError, ValueError):
        return None
    if pid <= 1 or pid == os.getpid() or (_child and _child.poll() is None and pid == _child.pid):
        return None
    cmd = _run("ps", "-p", str(pid), "-o", "command=").stdout.strip()
    return pid if "ssl_bridge.py" in cmd else None


def ask_mirror(path, timeout):
    """the running bridge's answer on its mirror port, with the key (core/key.py)"""
    import urllib.request
    return urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8760" + path, headers={"X-Key": key.current()}), timeout=timeout)


def mirror_answers():
    """any bridge running answers on its mirror port"""
    try:
        with ask_mirror("/state", 0.4) as r:
            return r.status == 200
    except Exception:
        return False


def running():
    return (_child is not None and _child.poll() is None) or mirror_answers() or agent_running() \
        or other_bridge() is not None


def ssl360():
    r = _run("pgrep", "-il", "SSL360|SSL 360")
    return r.stdout.strip()


def install_scripts():
    """write the three MIDI Remote scripts into Cubase's folder where they differ, with your key
    commands (Keys page) in them; returns the names updated"""
    tools = os.path.join(ROOT, "tools")
    if tools not in sys.path:
        sys.path.insert(0, tools)
    if HERE not in sys.path:
        sys.path.insert(0, HERE)
    import install_scripts as I
    return I.install()               # through cubase/Live/'s links when setup.sh made them (no Documents)


def refresh_scripts():
    """this folder's Cubase scripts through the links setup.sh made, when they differ (after a
    git pull with the bridge still running); [] when there are no links, or they broke"""
    try:
        tools = os.path.join(ROOT, "tools")
        if tools not in sys.path:
            sys.path.insert(0, tools)
        import install_scripts as I
        return I.install() if I.linked() else []
    except Exception as e:
        print("Cubase scripts: not updated (%s)" % type(e).__name__, flush=True)
        return []


def start():
    global _child, _message
    with _lock:
        if running():
            up = refresh_scripts()
            return "The bridge is already running." + (
                " Cubase scripts updated (%s): in Cubase, Studio > MIDI Remote Manager > Reload Scripts."
                % ", ".join(up) if up else "")
        notes = []
        try:
            up = install_scripts()
            if up:
                notes.append("Cubase scripts updated (%s): in Cubase, Studio > MIDI Remote Manager > "
                             "Reload Scripts, or restart Cubase." % ", ".join(up))
        except PermissionError:
            notes.append("macOS didn't let the app update the Cubase scripts in Documents. Run ./setup.sh "
                         "once in Terminal: it links the scripts into this folder, so the app can update "
                         "them from then on.")
        except Exception as e:
            if type(e).__name__ == "LinkBroken":
                notes.append("The Cubase scripts aren't linked to this folder (after an update that moved them, or "
                             "because something replaced Cubase's copy). Run ./setup.sh once in Terminal.")
            else:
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
                _child.wait(10)                  # it lets a controller finish its start-up first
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


def version():
    """this folder's version (ssl_bridge.py's VERSION, read without importing it)"""
    import re
    try:
        with open(os.path.join(HERE, "ssl_bridge.py")) as fh:
            m = re.search(r'^VERSION = "([^"]+)"', fh.read(), re.M)
        return m.group(1) if m else "?"
    except OSError:
        return "?"


def mirror_state():
    """the running bridge's state (its mirror port), or {}"""
    try:
        with ask_mirror("/state", 0.6) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception:
        return {}


def bridge_diag():
    """the running bridge's error counts and USB queues (its /diag), or {}"""
    try:
        with ask_mirror("/diag", 3) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception:
        return {}


def update_check_on():
    return load_prefs().get("update_check", True) is not False


def autostart_on():
    return load_prefs().get("autostart", True) is not False


def at_launch():
    """when the app opens: the bridge started if it isn't running (About turns that off), or this
    folder's Cubase scripts refreshed beside one that is"""
    global _message
    try:
        if autostart_on() or running():
            said = start()                       # running already: the scripts only
            if said:
                print("at launch: " + said, flush=True)
        else:
            refresh_scripts()
    except Exception as e:                       # the Start button is still there
        print("couldn't start the bridge at launch: %s" % e, flush=True)
        _message = "The bridge couldn't start by itself (%s). Press Start, or run ./setup.sh." % type(e).__name__


def notices():
    from ui import appinfo as A
    st = mirror_state()
    return A.notices(st, bool(st) or running(), bool(ssl360()), A.cubase_running(), version(), update_check_on(),
                     settings_problem())


def settings_problem():
    if HERE not in sys.path:
        sys.path.insert(0, HERE)
    from core import settings as S
    return S.problem(_settings_path())


def about():
    from ui import appinfo as A
    st = mirror_state()
    up = A._read_state()
    latest = (up or {}).get("latest") or {}
    return {"version": version(), "bridgeVersion": (st.get("bridge") or {}).get("version"),
            "updateCheck": update_check_on(), "autostart": autostart_on(), "checked": (up or {}).get("checked"),
            "checkFailed": bool((up or {}).get("failed")),
            "latest": latest.get("tag"), "latestUrl": latest.get("url") or A.RELEASES,
            "newer": A.newer(latest.get("tag"), version()), "repo": "https://github.com/" + A.REPO,
            "releases": A.RELEASES,
            "playlist": "https://www.youtube.com/playlist?list=PLc6wHvnLZdnQ"}


def diagnostics_text():
    from ui import appinfo as A
    st = mirror_state()
    s = _read_settings()
    return A.diagnostics({"version": version(), "bridge_version": (st.get("bridge") or {}).get("version"),
                          "running": bool(st) or running(), "agent": agent_installed(), "ssl360": ssl360(),
                          "cubase": A.cubase_running(), "mirror": st, "settings_version": s.get("version", 0),
                          "layers": ((s.get("layers") or {}).get("keys") or []), "log": A.log_tail(LOG),
                          "diag": bridge_diag(), "app_errors": oops.counts()})


_prefs_lock = threading.Lock()


def load_prefs():
    try:
        with open(PREFS) as fh:
            return json.load(fh)
    except Exception:
        return {}


def set_prefs(new):
    """what the pages may keep: the controllers' order, and the two switches in About"""
    ok = {"order": lambda v: isinstance(v, list) and sorted(map(str, v)) == ["UC1", "UF1", "UF8"],
          "update_check": lambda v: isinstance(v, bool), "autostart": lambda v: isinstance(v, bool)}
    if not isinstance(new, dict) or not all(k in ok and ok[k](v) for k, v in new.items()):
        raise ValueError("unknown setting")
    with _prefs_lock:
        _paths.write_json(PREFS, dict(load_prefs(), **new))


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
            e["hint"] = "scanned %s" % (lib[e["cid"]].get("taken") or e["cid"][:8])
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
    from core import settings as S
    s = S.read_raw(_settings_path())             # a file with a mistake in it: refused, not replaced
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
    _paths.write_json(_settings_path(), s, indent=2)
    return cc_layer()


def _sc():
    if HERE not in sys.path:
        sys.path.insert(0, HERE)
    from core import settings as S
    from services import surface_config as SC
    S.reload_if_changed()                        # edited by hand since: show that
    return SC


def layers_get():
    """what the UF8's LAYER 1-3 hold: {"keys": ["daw", "instruments", "midicc"]}"""
    _sc()
    from core import settings as S
    from surfaces.uf8_common import LAYER_COLOURS
    sc = _sc()
    cols = []
    for f in S.layers():                 # each key in its function's colour, as the bridge lights it
        c = sc.own_colour("uf8", sc.LAYER_ROLES[f - 1], LAYER_COLOURS[f - 1])
        cols.append([min(255, int(x) * 2 + (int(x) >> 6)) for x in c])
    return {"keys": [S.LAYER_FUNCS[f - 1] for f in S.layers()], "colours": cols, "pages": list(S.layer_pages())}


def layers_set(body):
    """put a function on a LAYER key; the key that had it takes this key's old one (each
    function on one key). body: {"key": 0-2, "function": "daw" | "instruments" | "midicc"}"""
    _sc()
    from core import settings as S
    k, f = int(body.get("key", -1)), body.get("function")
    if "page" in body:                   # SHIFT + the key: the app's page it opens
        if not 0 <= k <= 2 or body["page"] not in S.PAGES:
            raise ValueError("unknown layer or page")
        pages = list(S.layer_pages())
        pages[k] = body["page"]
        S.put_section("layers", "pages", pages)
        return layers_get()
    if not 0 <= k <= 2 or f not in S.LAYER_FUNCS:
        raise ValueError("unknown layer or function")
    cur = [S.LAYER_FUNCS[x - 1] for x in S.layers()]
    j = cur.index(f)
    cur[j], cur[k] = cur[k], f
    S.put_section("layers", "keys", cur)
    return layers_get()


def keys_page():
    """the Keys page: every UF8 / UF1 key, colour and command, built-in and yours"""
    return _sc().catalogue()


def save_keys(body):
    """the Keys page's changes for one surface into settings.json; your Cubase commands go into
    the installed scripts at once (Cubase then needs them reloaded)"""
    SC = _sc()
    surface = body.get("surface")
    if surface not in ("uf8", "uf1"):
        raise ValueError("unknown surface")
    before = _baked(SC)
    SC.save(surface, body.get("colours"), body.get("keys"), body.get("jog"))
    return _reinstall(before, keys_page())


MARKERS = "var USER_KEYS = {}   // @@USER_KEYS@@\nvar USER_JOG = {}   // @@USER_JOG@@\nvar USER_BANKS = {}   // @@USER_BANKS@@"


def _baked(SC):
    """what your settings write into the two scripts (to see whether a save changed it)"""
    return SC.render("uf8", MARKERS) + SC.render("uf1", MARKERS)


def softkeys_page():
    return _sc().softkeys()


def save_softkeys(body):
    """the Soft keys tab: the UF8's soft-key banks and the UF1's USER banks"""
    SC = _sc()
    before = _baked(SC)
    SC.save_softkeys(body.get("banks"), body.get("user"), bool(body.get("reset")), body.get("users"), body.get("vpots"))
    return _reinstall(before, softkeys_page())


def _undo():
    if HERE not in sys.path:
        sys.path.insert(0, HERE)
    from services import undo
    return undo


def undo_page(page, redo=False):
    """take back a mapping page's last change (redo: put it back): the plug-ins it was about, and
    how many steps are left each way"""
    U, SC = _undo(), _sc()
    before = _baked(SC)
    cids = U.move(page, redo)
    from core import settings as S
    S.reread()
    return _reinstall(before, dict(U.state(page), cids=cids))


def _reinstall(before, out):
    if before != _baked(_sc()):                  # a Cubase command changed: into the scripts
        try:
            up = install_scripts()
            out["message"] = ("Saved. To use it, reload the scripts in Cubase: Studio > MIDI Remote "
                              "Manager > Reload Scripts." if up else "")
        except Exception as e:
            out["message"] = ("Saved, but the Cubase scripts couldn't be updated (%s). Press Start, or run "
                              "./setup.sh, then reload the scripts in Cubase." % e)
    return out


class Handler(httpsec.Handler):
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
        if not httpsec.may_read(self.headers):         # another web site, or a DNS name for us (core/httpsec.py)
            self.send_error(403)
            return
        if (path.startswith("/api/") or session.owns(path)) and not key.ok(self.headers, self.path):
            self._json({"error": "key"}, 401)      # not one of the app's own pages (core/key.py)
            return
        if self._session("GET"):
            return
        if path == "/api/status":
            self._json({"running": running(), "agent": agent_installed(), "message": _message})
        elif path == "/api/prefs":
            self._json(load_prefs())
        elif path == "/api/notices":                 # every page's messages (notices.js)
            self._json({"notices": notices()})
        elif path == "/api/about":
            self._json(about())
        elif path == "/api/diagnostics":
            self._json({"text": diagnostics_text()})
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
        elif path == "/api/keys":
            self._json(keys_page())
        elif path == "/api/layers":
            self._json(layers_get())
        elif path == "/api/undo":
            self._json(_undo().state(self.headers.get("X-Page")))
        elif path == "/api/softkeys":
            self._json(softkeys_page())
        elif path == "/api/commands":
            from services import cubase_commands
            self._json(cubase_commands.catalogue(_sc().COMMON))
        else:
            name = "index.html" if path in ("/", "") else path.lstrip("/")
            full = httpsec.inside(UI_DIR, name)
            if not full or not os.path.isfile(full):
                self.send_error(404)
                return
            ctype = {"html": "text/html; charset=utf-8", "js": "text/javascript",
                     "css": "text/css", "png": "image/png", "woff2": "font/woff2", "otf": "font/otf", "txt": "text/plain; charset=utf-8"}.get(full.rsplit(".", 1)[-1], "application/octet-stream")
            with open(full, "rb") as fh:
                body = fh.read()
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

    def do_POST(self):
        if not httpsec.may_change(self.headers):       # another web site: refused (core/httpsec.py)
            self._json({"error": "forbidden"}, 403)
            return
        if not key.ok(self.headers, self.path):        # nor a program on this Mac without the key (core/key.py)
            self._json({"error": "key"}, 401)
            return
        if self._session("POST"):
            return
        path = self.path.split("?")[0]
        n = httpsec.body_length(self.headers)
        if n is None:
            self._json({"error": "too large"}, 413)
            return
        data = self.rfile.read(n) if n else b""
        if path in ("/api/undo", "/api/redo"):         # the mapping pages' last change, taken back or put back
            try:
                self._json(undo_page(self.headers.get("X-Page"), path == "/api/redo"))
            except Exception as e:
                self._json({"error": str(e)}, 400)
            return
        with _undo().step(self.headers.get("X-Page")):  # (only the mapping pages say which they are)
            self._post(path, data)

    def _post(self, path, data):
        if path == "/api/start":
            self._json({"message": start(), "running": running()})
        elif path == "/api/window":                  # a UF8 key (the bridge asks)
            try:
                a = json.loads(data or b"{}")
                self._json({"page": show_window(str(a.get("go", "app")), bool(a.get("toggle", True)))})
            except Exception as e:
                self._json({"error": str(e)}, 400)
        elif path == "/api/layers":
            try:
                self._json(layers_set(json.loads(data or b"{}")))
            except Exception as e:
                self._json({"error": str(e)}, 400)
        elif path == "/api/softkeys":
            try:
                self._json(save_softkeys(json.loads(data or b"{}")))
            except Exception as e:
                self._json({"error": str(e)}, 400)
        elif path == "/api/kinds":                   # the plug-in kinds' colours (the Mixer's Options)
            try:
                self._json({"kinds": _sc().save_kinds(json.loads(data or b"{}").get("kinds"))})
            except Exception as e:
                self._json({"error": str(e)}, 400)
        elif path == "/api/keys":
            try:
                self._json(save_keys(json.loads(data or b"{}")))
            except Exception as e:
                self._json({"error": str(e)}, 400)
        elif path == "/api/stop":
            self._json({"message": stop(), "running": running()})
        elif path == "/api/diagnostics/copy":
            from ui import appinfo as A
            t = diagnostics_text()
            self._json({"copied": A.to_clipboard(t), "text": t})
        elif path == "/api/update/check":            # About: Check now
            from ui import appinfo as A
            A.check_updates(update_check_on(), force=True)
            self._json(about())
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
                set_prefs(json.loads(data or b"{}"))
                self._json({"ok": True})
            except Exception as e:
                self._json({"error": str(e)}, 400)
        else:
            self.send_error(404)


def _window_size(webview):
    """the window's size when it isn't maximized (the green button): 1760 x 1040, or what fits on
    this Mac's screen"""
    try:
        scr = webview.screens[0]
        return max(900, min(1760, int(scr.width * 0.94))), max(480, min(1040, int(scr.height * 0.86)))
    except Exception:                            # an older pywebview, or no screen to ask
        return 1440, 820


# ------------------------------------------------------------- the window, for a key on the UF8 (services/views.py)
PAGE_FILES = {"mixer": "mixer.html", "daw": "mapping.html#keys", "bridge": "bridge.html", "instruments": "mapping.html#instruments",
              "midicc": "mapping.html#midicc", "controllers": "index.html"}
_win = None


def page_of(url):
    """which of PAGE_FILES an address of the app's is"""
    u = urlsplit(url or "")
    name, frag = u.path.rsplit("/", 1)[-1] or "index.html", u.fragment.split("#")[0].split("/")[0]
    if name == "mapping.html":
        return {"keys": "daw", "softkeys": "daw", "plugins": "daw", "midicc": "midicc"}.get(frag, "instruments")
    return next((p for p, f in PAGE_FILES.items() if f == name), "controllers")


def _in_front():
    """the window is on the screen and the app is the one in front (without AppKit: taken to be)"""
    try:
        from AppKit import NSApplication
        a = NSApplication.sharedApplication()
        return bool(a.isActive()) and not a.isHidden()
    except Exception:
        return True


def _front(up):
    """bring the app to the front, or hide it: Cubase is in front again"""
    try:
        from AppKit import NSApplication
        from PyObjCTools import AppHelper

        def do():
            a = NSApplication.sharedApplication()
            if up:
                a.unhide_(None)
                a.activateIgnoringOtherApps_(True)
            else:
                a.hide_(None)
        AppHelper.callAfter(do)
    except Exception as e:
        print("couldn't %s the window: %s" % ("show" if up else "hide", e), flush=True)


_shown = True


def show_window(go, toggle):
    """the window on page `go` ("app": as it was). toggle, and it is there in front already: hidden. The page it then
    shows, or None: hidden (or there is no window: a browser was opened, which nothing here can close)"""
    global _shown
    if _win is None:
        import webbrowser
        webbrowser.open(key.address(PORT, PAGE_FILES.get(go, "")))
        return go if go in PAGE_FILES else "controllers"
    now = page_of(_win.get_current_url())
    if toggle and _shown and _in_front() and go in ("app", now):
        _shown = False
        _front(False)
        return None
    if go in PAGE_FILES and go != now:
        _win.evaluate_js("location.href = %s" % json.dumps(PAGE_FILES[go]))
        now = go
    if not _shown:
        _win.show()
    _shown = True
    _win.restore()
    _front(True)
    return now


def _maximize(win):
    """fill the screen the window is on, between the menu bar and the Dock (pywebview's own
    maximize takes the whole screen, so the bottom of the page would be behind the Dock)"""
    try:
        from PyObjCTools import AppHelper

        def fill():
            ns = win.native
            screen = ns.screen()
            if screen is not None:
                ns.setFrame_display_(screen.visibleFrame(), True)
        AppHelper.callAfter(fill)
    except Exception as e:                       # it opens at _window_size then
        print("couldn't maximize the window: %s" % e, flush=True)


def _dock_icon():
    """the app's own icon in the Dock while it runs, whichever Python opened the window"""
    try:
        from AppKit import NSApplication, NSImage
        from PyObjCTools import AppHelper

        def show():
            im = NSImage.alloc().initWithContentsOfFile_(os.path.join(ROOT, "assets", "SSLBridge.icns"))
            if im is not None:
                NSApplication.sharedApplication().setApplicationIconImage_(im)
        AppHelper.callAfter(show)
    except Exception as e:                       # the default icon then
        print("couldn't set the Dock icon: %s" % e, flush=True)


def tell_bridge_closed():
    try:
        urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8760/mixer/window", data=b"{}",
                                                      headers={"X-Key": key.current()}), timeout=1).close()
    except Exception:
        pass                                     # no bridge: nothing to tell


def main():
    page = sys.argv[sys.argv.index("--page") + 1] if "--page" in sys.argv[1:-1] else ""      # (a UF8 key started us)
    print("SSL Bridge app: Python %s, folder %s" % (sys.version.split()[0], ROOT), flush=True)
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError as e:
        print("Port %d is busy (%s): is SSL Bridge already open? Showing that one." % (PORT, e), flush=True)
        import webbrowser
        webbrowser.open(key.address(PORT, PAGE_FILES.get(page, "")))
        return
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    from ui import appinfo
    threading.Thread(target=at_launch, daemon=True).start()     # the bridge, and any new Cubase scripts
    appinfo.start_update_thread(update_check_on)       # once a day, if you leave it on (About)
    url = key.address(PORT, PAGE_FILES.get(page, ""))      # with the key the pages ask with (ui/web/key.js)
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
        w, h = _window_size(webview)
        win = webview.create_window("SSL Bridge", url, width=w, height=h, min_size=(900, 420),
                                    background_color="#101113")
        global _win
        _win = win
        win.events.shown += lambda: _maximize(win)
        win.events.shown += _dock_icon
        webview.start(private_mode=False)            # keeps the page's settings between runs
        _win = None
        tell_bridge_closed()
    if _child and _child.poll() is None:             # a bridge this app started stops with it
        stop()


if __name__ == "__main__":
    main()
