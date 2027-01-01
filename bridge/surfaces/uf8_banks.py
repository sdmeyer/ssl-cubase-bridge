"""
DAW Control's soft-key banks on the UF8: SOFT 1-5, and SHIFT + SOFT 1-5 (banks 6-10), put a bank of commands on the eight keys
above the strips. Mixed into UF8Surface (surfaces/uf8.py).
"""

from core import oops
from protocol import uf8_protocol as P
from core.common import log
from protocol.uf8_global_leds import lamp_frames, top_soft_frames
from services import surface_config as SC
from services import views
from surfaces.uf8_common import (BANK_KEYS, WHITE_127, DEV_BYTE, CH_BUTTON)


class BanksMixin:
    # ------------------------------------------------ DAW Control: soft-key banks
    def bank_keys(self):
        """True while the top soft keys hold a bank of commands (DAW Control, SOFT 1-5)"""
        return (bool(self.bank) and self.layer == 1 and not self.orch and not self.fx_pages
                and SC.banks()[self.bank - 1]["kind"] == "keys")

    def strip_bank(self):
        """True while the channel strip is across the strips (DAW Control, a bank of that kind)"""
        return bool(self.bank) and self.layer == 1 and not self.orch and SC.banks()[self.bank - 1]["kind"] == "strip"

    def set_bank(self, n):
        """0 = the top soft keys' own job (the track's instrument), 1-10 a bank; the script is told"""
        self.bank = n
        self.bank_down.clear()
        kind = 1 if n and SC.banks()[n - 1]["kind"] == "strip" else 0
        self.midi([0xF0, 0x7D, 0x55, DEV_BYTE, 0x19, 0, n, kind, 0xF7])
        self.paint_bank_keys()
        self.paint_top_keys()
        try:
            from ui import mirror
            mirror.uf8_bank(n)
        except Exception:
            oops.note()
        log("UF8: soft-key bank %s" % (SC.banks()[n - 1]["name"] if n else "off (the tracks' own)"))

    def app_bank(self, n):
        """the app's DAW Control page picked bank n (1-10): on the UF8 too, while it's on DAW
        Control (LAYER for daw, no instrument CC layer); False when it isn't"""
        with self.lock:
            if self.layer != 1 or self.orch or not 1 <= n <= SC.BANKS:
                return False
            if n != self.bank:
                self.set_bank(n)
            return True

    def paint_bank_keys(self):
        """SOFT 1-5 on DAW Control: the bank shown lit (its SHIFT bank too), the others dim; elsewhere the script's"""
        if self.layer != 1 or self.orch:
            for bid in BANK_KEYS:
                self.paint_gled(bid)
            return
        on = SC.own_colour("uf8", "Soft-key bank: chosen", (127, 90, 0))
        off = SC.own_colour("uf8", "Soft-key bank: others", WHITE_127)
        from ui import mirror
        for n, bid in enumerate(BANK_KEYS, 1):
            here = self.bank in (n, n + 5)
            mirror.uf8_lamp(bid, on if here else off)
            for fr in lamp_frames(bid, 2 if here else 1, on if here else off):
                self.dev.send(fr)

    def paint_top_key(self, i):
        if self.bank_keys():
            k = SC.bank_key(self.bank, i)
            c = k["shift"] if SC.SHIFT[0] else k["press"]
            lit = i in self.bank_down or c is not None and c[0] == "view" and views.is_open(c[1])
            st = 0 if not (k["label"] or k["press"]) else 2 if lit else 1
            self.dev.send_many(top_soft_frames(i, st, k["rgb"]))
            self.dev.send(P.plugin_slot_name(i, k["label"].ljust(8)))
        else:
            self.dev.send_many(top_soft_frames(i, self.topsoft[i], self.topsoft_rgb[i]))
            self.dev.send(P.plugin_slot_name(i, self.top_zone[i].ljust(8)))

    def paint_top_keys(self):
        if self.orch:
            return
        for i in range(8):
            self.paint_top_key(i)

    def bank_press(self, i, pressed):
        """a top soft key in a bank: your shortcut here, a Cubase command in the script"""
        if pressed:
            self.bank_down.add(i)
        else:
            self.bank_down.discard(i)
        self.paint_top_key(i)
        k = SC.bank_key(self.bank, i)
        c = k["shift"] if SC.SHIFT[0] else k["press"]
        if pressed and c and c[0] == "keys":
            from services import keys
            keys.send(c[1], "UF8 bank %d key %d" % (self.bank, i + 1))
        elif c and c[0] == "view":
            if pressed:
                views.press(c[1])
        elif c and c[0] == "cmd":
            if pressed:
                self.automation_press(c)
            self.midi([0x90 | CH_BUTTON, 0x18 + i, 127 if pressed else 0])
