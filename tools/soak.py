#!/usr/bin/env python3
"""
Soak test: watch a running bridge for hours and report whether it stays healthy.

Run it in Terminal while you work (or leave Cubase playing a loop), and try the things that
break software: sleep and wake the Mac, unplug and replug each controller, quit and reopen
Cubase, Reload Scripts.

    python3 tools/soak.py                 one sample a minute until Ctrl-C
    python3 tools/soak.py --hours 4       stop by itself after 4 hours
    python3 tools/soak.py --every 10      a sample every 10 seconds

Each sample goes into soak-<date>.csv in this folder: the bridge's CPU and memory, which
controllers are online, the Cubase scripts' state. At the end (or Ctrl-C) it prints a summary:
memory at the start and the end, the highest CPU, every time a controller dropped or came back,
and the times the bridge didn't answer. Nothing personal is written (no names, no paths).
"""
import argparse
import csv
import json
import os
import subprocess
import sys
import time
import urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "bridge"))
from core import key  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UNITS = ("uf8", "uf1", "uc1")


def bridge_pid():
    r = subprocess.run(["pgrep", "-f", "bridge/ssl_bridge.py"], capture_output=True, text=True)
    pids = [int(p) for p in r.stdout.split() if p.isdigit()]
    return pids[0] if pids else None


def usage(pid):
    """(cpu %, memory MB) of the process, or (None, None)"""
    if not pid:
        return None, None
    r = subprocess.run(["ps", "-o", "%cpu=,rss=", "-p", str(pid)], capture_output=True, text=True)
    try:
        cpu, rss = r.stdout.split()
        return float(cpu), round(int(rss) / 1024.0, 1)
    except ValueError:
        return None, None


def state():
    try:
        with urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8760/state", headers={"X-Key": key.current()}), timeout=2) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception:
        return None


def main():
    ap = argparse.ArgumentParser(description=__doc__.strip().splitlines()[0])
    ap.add_argument("--hours", type=float, default=0, help="stop after this long (0: until Ctrl-C)")
    ap.add_argument("--every", type=float, default=60, help="seconds between samples")
    a = ap.parse_args()
    out = os.path.join(ROOT, "soak-%s.csv" % time.strftime("%Y-%m-%d-%H%M"))
    end = time.time() + a.hours * 3600 if a.hours else None
    rows, events, last_online, silent = [], [], None, 0
    print("Soak test: a sample every %gs%s. Ctrl-C to stop. Writing %s" %
          (a.every, " for %g h" % a.hours if a.hours else "", os.path.basename(out)))
    with open(out, "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["time", "bridge_pid", "cpu_pct", "mem_mb", "answering"] + ["%s_online" % u for u in UNITS] + ["scripts"])
        try:
            while end is None or time.time() < end:
                pid = bridge_pid()
                cpu, mem = usage(pid)
                st = state()
                online = tuple(bool(st and (st.get(u) or {}).get("online")) for u in UNITS)
                scripts = ",".join("%s:%s" % kv for kv in sorted(((st or {}).get("cubase") or {}).get("scripts", {}).items()))
                now = time.strftime("%H:%M:%S")
                if st is None:
                    silent += 1
                    events.append("%s  the bridge didn't answer" % now)
                if last_online is not None and online != last_online:
                    for u, was, isn in zip(UNITS, last_online, online):
                        if was != isn:
                            events.append("%s  %s %s" % (now, u.upper(), "came back" if isn else "dropped"))
                last_online = online
                row = [now, pid or "", cpu if cpu is not None else "", mem if mem is not None else "", st is not None] + list(online) + [scripts]
                w.writerow(row)
                fh.flush()
                rows.append((cpu, mem))
                print("%s  cpu %s%%  mem %s MB  online %s  %s" % (now, cpu, mem,
                      "/".join(u.upper() for u, o in zip(UNITS, online) if o) or "none", scripts))
                time.sleep(a.every)
        except KeyboardInterrupt:
            pass
    mems = [m for _, m in rows if m is not None]
    cpus = [c for c, _ in rows if c is not None]
    print("\nSummary: %d samples" % len(rows))
    if mems:
        print("  memory: %.1f MB at the start, %.1f MB at the end, %.1f MB at most" % (mems[0], mems[-1], max(mems)))
        if len(mems) > 10 and mems[-1] > mems[0] * 1.5 + 20:
            print("  memory grew by more than half: worth reporting (attach the CSV)")
    if cpus:
        print("  CPU: %.1f%% on average, %.1f%% at most" % (sum(cpus) / len(cpus), max(cpus)))
    print("  the bridge didn't answer %d time(s)" % silent)
    for e in events:
        print("  " + e)
    print("Samples: %s" % out)


if __name__ == "__main__":
    sys.exit(main())
