"""Motor faders: the motor lets go at once on touch, the value doesn't jump on the grab, and
on release the fader stays where the hand left it (v0.12.10)."""
import time
from harness import build, WRITTEN


def test_uf8_touch_move_release():
    S = build()
    u = S["uf8"]
    sent = []
    u.midi = sent.append
    u.on_midi([0xE0, 0, 100])                       # Cubase parks fader 1
    time.sleep(0.15)
    park = u.target_pb[0]
    for _ in range(60):                             # clutter the queue
        u.dev.send(bytes([0xFF, 0x21, 0x09] + [0] * 8))
    del WRITTEN[:]
    u.on_uf8_frame(bytes([0xFF, 0x20, 0x02, 0x00, 0x01, 0]))
    time.sleep(0.05)
    limp = [i for i, f in enumerate(WRITTEN) if f[1] == 0x1D]
    assert limp and limp[0] <= 2, "motor release waited behind the queue: %s" % limp

    def pos(raw, hi=True):
        lsb = (raw & 0x7F) | (0x80 if hi else 0)
        u.on_uf8_frame(bytes([0xFF, 0x21, 0x03, 0, lsb, raw >> 7, 0]))
    pos(park + 90)                                  # readback ~90 high: no jump
    assert u.hand_pb[0] == park, (u.hand_pb[0], park)
    pos(park + 490)
    pos(park + 560, hi=False)                       # the other stream, ~70 high
    assert u.target_pb[0] == park + 400
    u.on_midi([0xE0, 0, 100])                       # Cubase's late echo of the old value
    assert u.target_pb[0] == park + 400, "a late echo moved a held fader's target"
    u.on_uf8_frame(bytes([0xFF, 0x20, 0x02, 0x00, 0x00, 0]))
    u.on_uf8_frame(bytes([0xFF, 0x20, 0x02, 0x00, 0x01, 0]))   # sensor bounce
    u.on_uf8_frame(bytes([0xFF, 0x20, 0x02, 0x00, 0x00, 0]))
    assert u.touched[0], "a bouncing release re-engaged the motor at once"
    time.sleep(0.2)
    del WRITTEN[:]
    u.tick()
    time.sleep(0.05)
    assert not u.touched[0]
    drive = [f for f in WRITTEN if f[1] == 0x1E and f[3] == 0 and not f[4] & 0x80]
    assert drive and (drive[-1][4] | drive[-1][5] << 7) == park + 400, [f.hex() for f in WRITTEN]


def test_uf1_release_stays():
    S = build()
    f = S["uf1"]
    f.midi = lambda m: None
    f.on_midi([0xE0, 0, 64])
    f.on_frame(0x20, [0, 1])
    f.on_frame(0x21, [0, 0x00, 0x60])
    f.on_midi([0xE0, 0, 64])                        # late echo while held
    f.on_frame(0x20, [0, 0])
    time.sleep(0.2)
    f.tick()
    assert f.target == 0x6000 and not f.touched


def test_grab_reading():
    from protocol.uf8_fader import Grab, LO_STREAM_OFFSET
    from protocol.uf8_protocol import FADER_PB_MAX
    g = Grab()
    g.begin(8000)
    assert g.read((8100 & 0x7F), 8100 >> 7) is None          # no bit-7 frame yet: dropped
    assert g.read((8090 & 0x7F) | 0x80, 8090 >> 7) == (8000, 8000)
    assert g.read((8092 & 0x7F) | 0x80, 8092 >> 7)[1] is None  # jitter
    lo = 8590 + LO_STREAM_OFFSET
    assert g.read(lo & 0x7F, lo >> 7) == (8500, 8500)          # the other stream, shifted
    assert g.read(0x80 | 0x05, 0) == (0, 0)                    # bottom stop
    assert g.read(0x80 | (15400 & 0x7F), 15400 >> 7)[0] == FADER_PB_MAX
    g.begin(3000)
    assert g.read((3900 & 0x7F) | 0x80, 3900 >> 7)[0] == 3900 - 90   # a big gap is movement
