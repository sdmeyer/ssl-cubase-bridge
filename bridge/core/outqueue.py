"""
What waits to go out to a controller over USB.

A controller that is slow for a moment (a busy hub, a timeout) must not fall behind for good: a
fader's position from three seconds ago is worth nothing. So a frame that only carries a current
value (a position, a meter, a readout) takes the place of an older one still waiting for the same
spot, and keeps its turn in the queue. Everything else goes out in order, untouched.

Each surface says which is which (Device.latest_key):
    ("latest", group, key)   replaces a waiting frame with the same group and key
    ("only", group, key)     the same, but only when it is the last one queued in its group (two
                             lines that share a place on the screen: the last one must win)
    ("barrier", group)       order matters: nothing queued before it in that group is replaced
    None                     an ordinary frame, in no group
"""
import queue
import threading
import time


class OutQueue:
    def __init__(self, key_of=None):
        self._key_of = key_of or (lambda frame: None)
        self._items = []                 # [frame] boxes, oldest at _head
        self._head = 0
        self._last = {}                  # group -> {key: box} still replaceable
        self._cond = threading.Condition()
        self.replaced = 0
        self.deepest = 0

    def put(self, frame):
        k = self._key_of(frame)
        with self._cond:
            if k and k[0] in ("latest", "only"):
                boxes = self._last.setdefault(k[1], {})
                box = boxes.get(k[2])
                if box is not None and box[0] is not None:
                    box[0] = frame
                    self.replaced += 1
                    return
                if k[0] == "only":
                    boxes.clear()
                box = boxes[k[2]] = [frame]
            else:
                if k:
                    self._last.pop(k[1], None)
                box = [frame]
            self._items.append(box)
            self.deepest = max(self.deepest, len(self._items) - self._head)
            self._cond.notify()

    def get(self, timeout=None):
        """the next frame; queue.Empty when none came within the timeout (0 or None: at once)"""
        with self._cond:
            end = time.monotonic() + (timeout or 0)
            while self._head >= len(self._items):
                left = end - time.monotonic()
                if left <= 0:
                    raise queue.Empty
                self._cond.wait(left)
            box = self._items[self._head]
            self._items[self._head] = None
            self._head += 1
            if self._head > 512 and self._head * 2 > len(self._items):
                del self._items[:self._head]
                self._head = 0
            frame, box[0] = box[0], None         # (None: gone out, a newer one queues afresh)
            return frame

    def qsize(self):
        with self._cond:
            return len(self._items) - self._head

    def empty(self):
        return self.qsize() == 0

    def clear(self):
        with self._cond:
            self._items, self._head = [], 0
            self._last.clear()
