"""
The starting maps of plug-ins you haven't mapped: what the controllers do with them by themselves.

Most of it is the Cubase scripts' own JavaScript (cubase/shared/plugin_roles.js and the UC1's
SSL maps), so the app shows exactly what the UF8, UC1 and UF1 do:
  - instruments: the LAYER 2 fader pages (PluginRoles.synthPages), plus V-Pots and soft keys
    suggested here (suggest(): names that fit the page, On / Off controls for keys);
  - inserts: the UC1 section and knobs (exact SSL maps, else PluginRoles.classify) and the UF1
    EQ graph (PluginRoles.eqModel).

engine_source() is that JavaScript as one piece. tools/build_library.py runs it with Node for the
scans that ship (library/*_defaults.json). For a scan made after the build, the app's page runs
it in the browser (bridge/ui/web/autofill.js) and hands the result to save(), which finishes it
here and keeps it in plugin_auto.json. Built defaults win; this only fills the gaps.
"""

import json
import os
import re
import threading

from core import paths
from services.instrument_maps import label_for, PAGE_NAMES

AUTO_PATH = os.path.join(paths.ROOT, "plugin_auto.json")
# bumped when what goes in changes, so maps worked out before are redone once
# (2: scans ending in "steps=N" were mis-read before v0.17.3)
VERSION = 2
_lock = threading.Lock()

# Per page: name patterns for the V-Pots (first match not used yet wins, in this order)
VPOTS = {
    "Filter": [r"(filter|vcf|flt|fil|f) ?2.*(cut ?off|freq)", r"(filter|vcf|flt|fil|f) ?2.*(reso|res\b|emphasis|\bq\b)",
               r"(filter|vcf|flt).*(slope|poles|type|mode)", r"(filter|vcf|flt).*(mix|balance|routing|blend|morph|spread|serial|parallel)",
               r"(filter|vcf|flt|cutoff).*(vel|velo)", r"(hpf|high ?pass).*(reso|res\b)",
               r"(filter|vcf|flt|cutoff).*(lfo|mod).*(amt|amount|depth|int)", r"(filter|vcf|flt).*(env|eg).*(amt|amount|depth|int)",
               r"(filter|vcf|flt).*(drive|sat|fat|gain)", r"(filter|vcf|flt).*(key|kbd)", r"(filter|vcf|flt)"],
    "Osc": [r"(osc|vco|dco|oscillator) ?1.*(semi|coarse|octave|range|pitch|tune)", r"(osc|vco|dco|oscillator) ?1.*(fine|detune)",
            r"(osc|vco|dco|oscillator) ?2.*(semi|coarse|octave|range|pitch)", r"(pulse ?width|\bpw\b|\bpwm\b)",
            r"(osc|vco|dco|oscillator) ?3.*(wave|shape|level|vol|lvl)", r"ring ?mod", r"(\bfm\b|cross ?mod|x-?mod)",
            r"(osc|vco|dco).*(mix|balance)", r"(osc|vco|dco).*(pw|width|shape)", r"(osc|vco|dco|oscillator)"],
    "Env": [r"(\benv|\beg\b|envelope) ?3.*(attack|atk)", r"(\benv|\beg\b|envelope) ?3.*(decay|dec)", r"(\benv|\beg\b|envelope) ?3.*(sustain|sus)",
            r"(\benv|\beg\b|envelope) ?3.*(release|rel)", r"(amp|vca|env ?1|envelope ?1).*(vel|velo)", r"(\benv|\beg\b|envelope).*(curve|slope|shape)",
            r"(\benv|\beg\b|envelope).*(hold|delay)", r"(\benv|\beg\b|envelope).*(amt|amount|depth|int)", r"(\benv|\beg\b|envelope)"],
    "Mod": [r"lfo ?1?.*(delay|fade)", r"lfo ?3.*(rate|speed|freq)", r"lfo ?3.*(amt|amount|depth)", r"lfo ?2.*(wave|shape)",
            r"(after ?touch|\bat\b).*(amt|amount|depth|int|vcf|vco|filter)", r"(mod ?wheel|\bmw\b)",
            r"(pitch ?bend|bend).*(range|up|down)", r"(lfo|mod).*(amt|amount|depth|int)", r"lfo"],
    "Voice": [r"(chorus|ensemble).*(rate|speed)", r"(chorus|ensemble).*(depth|amount|mix)", r"delay.*(time|rate|sync)",
              r"delay.*(feedback|fdbk|\bfb\b)", r"reverb.*(size|decay|time|room)", r"(voices|polyphony|voice count)",
              r"(master|main|global)? ?(tune|tuning)$", r"(transpose|octave)$", r"(chorus|delay|reverb|fx)"],
}
# Per page: name patterns for the soft keys (On / Off controls only)
KEYS = {
    "Filter": [r"(filter|vcf|flt).*(on|enable|power|active)$", r"(filter|vcf|flt) ?2", r"(key ?(track|follow)|kbd)",
               r"(hpf|high ?pass)", r"(filter|vcf|flt).*(type|mode|slope|poles|24|12)", r"(filter|vcf|flt|cutoff)"],
    "Osc": [r"(osc|vco|dco|oscillator|engine) ?1?.*(on|enable|power|active)$", r"(osc|vco|dco|oscillator|engine) ?2.*(on|enable|power|active)$",
            r"sync", r"ring", r"\bsub\b", r"noise", r"(osc|vco|dco|wave|saw|square|pulse|tri)"],
    "Env": [r"(\benv|\beg\b|envelope).*(loop|retrig|reset|legato|trig)", r"(\benv|\beg\b|envelope).*(vel|velo)", r"(env|eg|envelope|adsr)"],
    "Mod": [r"lfo.*(sync|bpm|tempo)", r"lfo.*(retrig|reset|key ?trig|trig)", r"lfo.*(on|enable|mono)", r"(vib|vibrato)", r"(lfo|mod)"],
    "Voice": [r"(mono|poly|voice ?mode)", r"legato", r"(unison|uni\b|unisono)", r"(glide|porta)", r"(chorus|ensemble)",
              r"delay", r"reverb", r"(arp|seq)"],
}
# Instruments whose V-Pots and soft keys are set here instead of suggested, by the fader
# profile's name: {page: {"vpots": [titles], "keys": [titles]}}. Omnisphere names the Global
# controls of all eight parts alike, so suggestions would pull in parts 2-8.
OWN = {
    "Omnisphere": {
        "Filter": {"vpots": ["1 Global Flt Env Vel", "1 Global Tone Lo", "1 Global Tone Mid", "1 Global Tone Hi"]},
        "Env": {"vpots": ["1 Global Amp Env Vel", "1 Global Flt Env Vel"]},
        "Voice": {"vpots": ["1 Global Ambi Length", "1 Global Tone Lo", "1 Global Tone Mid", "1 Global Tone Hi"],
                  "keys": ["1 Global Limiter"]},
    },
}


def own(params, page, kind, titles):
    by = {q[1]: q for q in params}
    out = []
    for t in titles:
        q = by.get(t)
        out.append({"tag": q[0], "title": t, "label": label_for(_short(t), 10 if kind == "vpots" else 8)} if q else None)
    return out


def _short(t):
    return re.sub(r"^\d Global ", "", t)


# never suggested: the plug-in's housekeeping
SKIP = re.compile(r"^(bypass|program|patch|preset|bank|midi|panic|reset|init|save|load|edit|gui|zoom|show|hide|select|"
                  r"navigate|add|remove|clear|copy|paste|pitch ?bend$|mod ?wheel$|aftertouch$|sustain pedal|hold pedal)|(learn|randomi[sz]e|undo|redo|"
                  r"non-?reg|\breg (lsb|msb)|\blsb\b|\bmsb\b|\brpn\b|nrpn|preset|category|browser)|( h$)", re.I)
# effects belong on VOICE only
FX = re.compile(r"^(fx ?\d|fx\b|effects?\b|dist(ortion)?\b|chorus|delay|reverb|phaser|flanger|eq\b)", re.I)


def suggest(params, used, page, kind):
    pats = (VPOTS if kind == "vpots" else KEYS)[page]
    out = []
    for pat in pats:
        rx = re.compile(pat, re.I)
        for tag, title, disp, unit, sw in params:
            if len(out) >= 8:
                return out
            if tag in used or SKIP.search(title) or not rx.search(title):
                continue
            if page != "Voice" and FX.search(title):
                continue
            if kind == "keys" and not sw:
                continue
            if kind == "vpots" and sw:
                continue
            used.add(tag)
            out.append({"tag": tag, "title": title, "label": label_for(title, 10 if kind == "vpots" else 8)})
    return out


def defaults(ins, roles):
    out = {}
    for cid, p in sorted(ins.items(), key=lambda kv: kv[1]["display"].lower()):
        r = roles.get(cid) or {"qc": True, "pages": []}
        on_faders = {e["tag"] for pg in r["pages"] for e in pg if e}
        used = set(on_faders)
        pages = []
        for i, name in enumerate(PAGE_NAMES):
            faders = [None] * 8
            if not r["qc"] and i < len(r["pages"]):
                faders = [dict(e) if e else None for e in r["pages"][i]]
            mine = OWN.get(r.get("profile"))
            if mine is not None:
                vp = own(p["params"], name, "vpots", mine.get(name, {}).get("vpots", []))
                ks = own(p["params"], name, "keys", mine.get(name, {}).get("keys", []))
            else:
                vp = suggest(p["params"], used, name, "vpots")
                ks = suggest(p["params"], used, name, "keys")
            pages.append({"name": name, "faders": faders,
                          "vpots": vp + [None] * (8 - len(vp)), "keys": ks + [None] * (8 - len(ks))})
        out[cid] = {"name": p["display"], "faders_qc": bool(r["qc"]), "profile": r.get("profile"), "pages": pages}
    return out



def roles_defaults(p, r):
    """an instrument's starting map from its fader pages (r, the engine's synth result)"""
    return defaults({p["cid"]: p}, {p["cid"]: r})[p["cid"]]


def insert_default(p, a):
    """an insert's UC1 and EQ graph result (a, the engine's insert result) with parameter titles"""
    titles = {q[0]: q[1] for q in p["params"]}
    u = (a or {}).get("uc1") or {"kind": "other", "exact": False, "knobs": {}, "keys": {}}
    return {"name": p["name"],
            "uc1": {"kind": u["kind"], "exact": u["exact"],
                    "knobs": {k: {"tag": t, "title": titles.get(t, "")} for k, t in u["knobs"].items()},
                    "keys": {k: {"tag": t, "title": titles.get(t, "")} for k, t in u["keys"].items()}},
            "eq": (a or {}).get("eq")}


# ---------------------------------------------------------------- the JavaScript engine
def _read(rel):
    with open(os.path.join(paths.ROOT, rel)) as f:
        return f.read()


def _fn(src, name):
    i = src.index("\nfunction " + name + "(")
    return src[i:src.index("\n}\n", i) + 3]


def engine_source():
    """plugin_roles.js, the UC1's SSL maps and AutoDefaults: `new Function(src)()` gives
    {synth(ins), insert(ins)} for ins = {cid, name, params: [[tag, title, display, unit, switch]]}"""
    dev, da = _read("cubase/src/UC1/040_device.js"), _read("cubase/src/UC1/090_direct_access.js")
    kl = dev[dev.index("var KNOB_LABELS"):dev.index("var KNOB_IDS")]
    return "\n".join([_read("cubase/shared/plugin_roles.js"), _read("cubase/src/UC1/020_ssl_plugin_maps.js"), kl,
                      _fn(da, "lower"), _fn(da, "shortName"), _fn(da, "exactMap"), _read("tools/auto_defaults.js"),
                      "return AutoDefaults"])


# ---------------------------------------------------------------- what the app worked out
def load():
    try:
        with open(AUTO_PATH) as f:
            d = json.load(f)
        return {"instruments": d.get("instruments") or {}, "inserts": d.get("inserts") or {}}
    except (OSError, ValueError):
        return {"instruments": {}, "inserts": {}}


def _built(name):
    try:
        with open(os.path.join(paths.ROOT, "library", name)) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def pending(instruments, inserts):
    """plug-ins with no starting map yet (no built default, nothing worked out for this scan)"""
    have = load()
    out = []
    for kind, lib, built, key in (("instrument", instruments, _built("instrument_defaults.json"), "instruments"),
                                  ("insert", inserts, _built("plugin_defaults.json"), "inserts")):
        for cid, p in lib.items():
            if cid in built:
                continue
            e = have[key].get(cid)
            if e and e.get("scan") == p.get("scan") and e.get("v") == VERSION:
                continue
            out.append({"cid": cid, "name": p["name"], "kind": kind, "params": p["params"]})
    return out


def save(results, instruments, inserts):
    """the engine's results from the page: {cid: {"kind", "synth" | "insert"}}; returns the
    instruments whose map changed (the UF8 asks again)"""
    changed = []
    with _lock:
        d = load()
        for cid, r in (results or {}).items():
            cid = str(cid).upper()
            if r.get("kind") == "instrument" and cid in instruments and isinstance(r.get("synth"), dict):
                p = dict(instruments[cid], cid=cid)
                m = roles_defaults(p, r["synth"])
                m["scan"], m["v"] = p.get("scan"), VERSION
                if d["instruments"].get(cid) != m:
                    d["instruments"][cid] = m
                    changed.append(cid)
            elif r.get("kind") == "insert" and cid in inserts and isinstance(r.get("insert"), dict):
                e = insert_default(inserts[cid], r["insert"])
                e["scan"], e["v"] = inserts[cid].get("scan"), VERSION
                d["inserts"][cid] = e
        tmp = AUTO_PATH + ".tmp"
        with open(tmp, "w") as f:
            json.dump(d, f, indent=1)
        os.replace(tmp, AUTO_PATH)
    return changed
