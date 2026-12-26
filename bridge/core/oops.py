"""
Errors the code catches and carries on from, counted instead of lost.

The bridge survives a lot on purpose: a failed mirror update must not stop a fader. But then "it
does nothing" leaves no trace. So those places call note(), which counts the kind of error by
where it happened; About > Copy diagnostics lists them. Only the function's name and the error's
type are kept, never its text (it could name a track or a file).
"""
import sys
import threading

_lock = threading.Lock()
_counts = {}                    # "mirror.out KeyError" -> times
MAX_KINDS = 200


def note():
    """call it in an except block"""
    try:
        kind = sys.exc_info()[0]
        f = sys._getframe(1)
        mod = f.f_code.co_filename.replace("\\", "/").rsplit("/", 1)[-1].rsplit(".", 1)[0]
        key = "%s.%s %s" % (mod, f.f_code.co_name.strip("<>"), kind.__name__ if kind else "?")
        with _lock:
            if key in _counts or len(_counts) < MAX_KINDS:
                _counts[key] = _counts.get(key, 0) + 1
    except Exception:           # the counter must never be what breaks
        pass


def counts():
    with _lock:
        return dict(_counts)


def clear():
    with _lock:
        _counts.clear()
