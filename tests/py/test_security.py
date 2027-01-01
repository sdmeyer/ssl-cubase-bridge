"""The two local web servers only do what SSL Bridge's own pages ask (core/httpsec.py): other
web sites can't change anything or read the state, DNS names pointed at 127.0.0.1 are
refused, files outside the web folder can't be read, and the Mixer's numbers stay in range.
Also the shortcut parser's limits (services/keys.py)."""
import http.client
import json
import os
import threading
from http.server import ThreadingHTTPServer

from core import httpsec
from services import keys


def H(**kw):
    return {k.replace("_", "-"): v for k, v in kw.items()}


def test_host_and_origin_rules():
    assert httpsec.host_ok(H(Host="127.0.0.1:8760")) and httpsec.host_ok(H(Host="localhost:8759"))
    assert httpsec.host_ok(H(Host="[::1]:8760")) and httpsec.host_ok({})
    assert not httpsec.host_ok(H(Host="evil.example:8760"))          # DNS rebinding
    assert not httpsec.host_ok(H(Host="127.0.0.1.evil.example"))
    assert httpsec.local_origin(H(Origin="http://127.0.0.1:8759")) == "http://127.0.0.1:8759"
    assert httpsec.local_origin(H(Origin="http://127.0.0.1:9000", Host="127.0.0.1:9000")) == "http://127.0.0.1:9000"
    for o in ("http://127.0.0.1:3000", "http://localhost", "http://localhost:80", "https://127.0.0.1:8759", "http://127.0.0.1:99999"):
        assert httpsec.local_origin(H(Origin=o, Host="127.0.0.1:8760")) is None, o      # another program's page on this Mac
        assert not httpsec.may_change(H(Origin=o, Host="127.0.0.1:8760")), o
    assert httpsec.may_read(H(Host="127.0.0.1:8760")) and httpsec.may_read(H(Host="127.0.0.1:8760", Sec_Fetch_Site="same-site"))
    assert httpsec.may_read(H(Host="127.0.0.1:8759", Sec_Fetch_Site="cross-site", Sec_Fetch_Mode="navigate"))     # a link to the page
    assert not httpsec.may_read(H(Host="127.0.0.1:8760", Sec_Fetch_Site="cross-site", Sec_Fetch_Mode="no-cors"))   # <img src=".../events">
    for o in ("https://evil.example", "null", "http://127.0.0.1.evil.example", "file://", ""):
        assert httpsec.local_origin(H(Origin=o)) is None, o
    assert httpsec.may_change(H(Host="127.0.0.1:8760"))                  # curl, tests
    assert httpsec.may_change(H(Host="127.0.0.1:8760", Origin="http://127.0.0.1:8759"))
    assert not httpsec.may_change(H(Host="127.0.0.1:8760", Origin="https://evil.example"))
    assert not httpsec.may_change(H(Host="127.0.0.1:8760", Origin="null"))
    assert not httpsec.may_change(H(Host="127.0.0.1:8760", Sec_Fetch_Site="cross-site"))
    assert not httpsec.may_change(H(Host="evil.example", Origin="http://evil.example"))


def test_body_and_paths():
    assert httpsec.body_length(H(Content_Length="12")) == 12
    assert httpsec.body_length(H(Content_Length="abc")) == 0 and httpsec.body_length({}) == 0
    assert httpsec.body_length(H(Content_Length="-5")) == 0
    assert httpsec.body_length(H(Content_Length=str(httpsec.MAX_BODY + 1))) is None
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "bridge", "ui", "web"))
    assert httpsec.inside(root, "index.html") == os.path.join(root, "index.html")
    assert httpsec.inside(root, "../../app.py") is None
    assert httpsec.inside(root, "../web2/x") is None                     # a sibling folder with the same start
    assert httpsec.inside(root, "/etc/passwd") is None


def _serve(handler):
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def _req(srv, method, path, body=None, **headers):
    c = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=5)
    from core import key
    hdr = {"X-Key": key.current()}                 # as the pages send it; X_Key=None: without
    hdr.update({k.replace("_", "-"): v for k, v in headers.items()})
    hdr = {k: v for k, v in hdr.items() if v is not None}
    c.request(method, path, body=body, headers=hdr)
    r = c.getresponse()
    data = r.read()
    c.close()
    return r.status, dict(r.getheaders()), data


def test_mirror_server():
    from ui import mirror
    srv = _serve(mirror._Handler)
    try:
        st, hd, body = _req(srv, "GET", "/state", Origin="http://127.0.0.1:8759")
        assert st == 200 and hd.get("Access-Control-Allow-Origin") == "http://127.0.0.1:8759"
        assert hd["X-Content-Type-Options"] == "nosniff" and "Python" not in hd["Server"]
        st, _, _ = _req(srv, "GET", "/events", Sec_Fetch_Site="cross-site", Sec_Fetch_Mode="no-cors")
        assert st == 403
        st, hd, _ = _req(srv, "GET", "/state", Origin="https://evil.example")
        assert st == 200 and "Access-Control-Allow-Origin" not in hd    # other sites can't read it
        st, _, _ = _req(srv, "GET", "/state", Host="evil.example")
        assert st == 403
        st, _, _ = _req(srv, "GET", "/../../ssl_bridge.py")
        assert st == 404
        st, _, _ = _req(srv, "POST", "/mixer/remove", body=b'{"strip":0,"slot":1}', Origin="https://evil.example")
        assert st == 403                                               # no loading or removing plug-ins
        st, _, _ = _req(srv, "POST", "/record/start", Origin="https://evil.example")
        assert st == 403
        st, _, data = _req(srv, "POST", "/mixer/pick", body=b'{"strip":99}', Origin="http://127.0.0.1:8759")
        assert st == 400
        st, _, data = _req(srv, "POST", "/mixer/turn", body=b'{"strip":0,"knob":"x"}', Origin="http://127.0.0.1:8759")
        assert st == 400 and b"bad value" in data
        st, _, _ = _req(srv, "POST", "/mixer/pick", body=b'[1,2]')
        assert st == 200                                               # not an object: as {} (strip 0)
        st, _, _ = _req(srv, "POST", "/mixer/pick", body=b"x", Content_Length=str(httpsec.MAX_BODY + 1))
        assert st == 413
    finally:
        srv.shutdown()


def test_app_server():
    import app
    srv = _serve(app.Handler)
    try:
        st, hd, body = _req(srv, "GET", "/")
        assert st == 200 and b"<html" in body.lower()
        csp = hd["Content-Security-Policy"]
        assert hd["X-Frame-Options"] == "DENY" and "frame-ancestors 'none'" in csp and "script-src 'self' 'unsafe-eval';" in csp
        had = app.load_prefs()
        try:
            for bad in (b'{"x":1}', b'[1]', b'{"order":["UF8"]}', b'{"update_check":"no"}', b'{'):
                assert _req(srv, "POST", "/api/prefs", body=bad)[0] == 400 and app.load_prefs() == had, bad
            assert _req(srv, "POST", "/api/prefs", body=b'{"order":["UC1","UF8","UF1"]}')[0] == 200
            assert app.load_prefs()["order"] == ["UC1", "UF8", "UF1"]
        finally:
            app._paths.write_json(app.PREFS, had)
        st, _, body = _req(srv, "GET", "/api/softkeys")
        assert st == 200 and "vpots" in json.loads(body)
        st, _, _ = _req(srv, "GET", "/api/keys", Host="rebind.example:8759")
        assert st == 403
        for p in ("/../app.py", "/..%2Fapp.py", "/../../settings.json"):
            st, _, _ = _req(srv, "GET", p)
            assert st == 404, p
        for p in ("/api/keys", "/api/softkeys", "/api/stop", "/api/start", "/api/prefs", "/sessions", "/export"):
            st, _, _ = _req(srv, "POST", p, body=b"{}", Origin="https://evil.example")
            assert st == 403, p                                         # nothing changes from another site
        st, _, _ = _req(srv, "POST", "/api/layers", body=b"{}", Sec_Fetch_Site="cross-site")
        assert st == 403
        st, _, _ = _req(srv, "POST", "/api/instrument", body=b'{"cid":"NOPE"}', Origin="http://127.0.0.1:8759")
        assert st == 404
        st, _, _ = _req(srv, "POST", "/api/nothing", body=b"{}")
        assert st == 404
    finally:
        srv.shutdown()


def test_nothing_without_the_key():
    """a program on this Mac that isn't one of the pages: the key is in a file only you can read"""
    import stat

    import app
    from core import key
    from ui import mirror
    assert stat.S_IMODE(os.stat(key.path()).st_mode) == 0o600 and open(key.path()).read().strip() == key.current() and len(key.current()) == 64
    assert key.address(8760).endswith("/#key=" + key.current())
    for handler, reads, changes in (
            (app.Handler, ("/api/keys", "/api/softkeys", "/api/status", "/api/about", "/api/diagnostics", "/api/commands", "/sessions", "/export", "/record"),
             ("/api/keys", "/api/softkeys", "/api/stop", "/api/start", "/api/prefs", "/api/layers", "/record/start", "/export")),
            (mirror._Handler, ("/state", "/diag", "/events", "/mixer/plugins", "/record", "/sessions", "/export"),
             ("/mixer/remove", "/mixer/turn", "/mixer/bank", "/record/start", "/export"))):
        srv = _serve(handler)
        try:
            for wrong in (None, "", "0" * 64, key.current()[:-1], "\xe9"):
                assert [_req(srv, "GET", p, X_Key=wrong)[0] for p in reads] == [401] * len(reads), (wrong, reads)
                assert [_req(srv, "POST", p, body=b"{}", X_Key=wrong)[0] for p in changes] == [401] * len(changes), wrong
            assert _req(srv, "GET", "/", X_Key=None)[0] == 200 and _req(srv, "GET", "/key.js", X_Key=None)[0] == 200     # the pages are no secret
            assert _req(srv, "GET", reads[0] + "?key=" + key.current(), X_Key=None)[0] == 200       # in the address, as an EventSource must
            assert _req(srv, "GET", reads[0] + "?key=" + "0" * 64, X_Key=None)[0] == 401
            assert _req(srv, "POST", changes[0], body=b"{}", Origin="https://evil.example")[0] == 403   # and another site can't, even with it
        finally:
            srv.shutdown()


def test_shortcut_limits():
    assert keys.parse("cmd+s") == [("key", 1, keys.MODS["cmd"])]
    assert keys.parse("wait 99999, num+")[0] == ("wait", 5.0)          # waits capped at 5 s
    for bad in ("hyper+s", "cmd+nokey", "wait x", ",".join(["a"] * (keys.MAX_STEPS + 1))):
        try:
            keys.parse(bad)
        except ValueError:
            continue
        raise AssertionError(bad)


def test_library_has_no_project_names():
    """the shared library keeps no track names (they come from your projects)"""
    import glob
    from services.plugin_library import shareable
    q = shareable({"cid": "A" * 32, "track": "Lead Vox", "scan": "2026-12-25 193304 Lead Vox.txt", "params": []})
    assert "track" not in q and "Vox" not in q["scan"] and len(q["scan"]) == 12
    assert shareable(q) == q
    root = os.path.join(os.path.dirname(__file__), "..", "..", "library", "plugins")
    for f in glob.glob(os.path.join(root, "*.json")):
        with open(f) as fh:
            p = json.load(fh)
        assert "track" not in p and not str(p.get("scan", "")).endswith(".txt"), f


def test_update_link_is_this_projects():
    """the newest release's address becomes a link in the app: GitHub's page for this project, whatever the answer says"""
    import io
    from ui import appinfo as A
    was = A.urllib.request.urlopen
    try:
        for url, want in ((A.RELEASES + "/tag/v9.0.0", A.RELEASES + "/tag/v9.0.0"), ("https://evil.example/x", A.RELEASES), ("javascript:alert(1)", A.RELEASES), (None, A.RELEASES)):
            A.urllib.request.urlopen = lambda *a, **k: io.BytesIO(json.dumps({"tag_name": "v9.0.0", "html_url": url}).encode())
            assert A.fetch_latest()["url"] == want, url
    finally:
        A.urllib.request.urlopen = was
