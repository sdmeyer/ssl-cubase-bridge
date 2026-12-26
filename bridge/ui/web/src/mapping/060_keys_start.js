  // ------------------------------------------------------------ keys
  document.addEventListener('keydown', function (ev) {
    var t = ev.target.tagName;
    if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA' || !cur || sec !== 'instruments') return;
    var s = inst.sel;
    if (ev.key >= '1' && ev.key <= '5') { inst.page = +ev.key - 1; inst.draw(); inst.picker(); ev.preventDefault(); }
    else if ((ev.key === 'Delete' || ev.key === 'Backspace') && s && inst.pg()[s.kind][s.idx]) { inst.assign(s.kind, s.idx, null); ev.preventDefault(); }
    else if (s && (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft')) {
      s.idx = (s.idx + (ev.key === 'ArrowRight' ? 1 : 7)) % 8; inst.draw(); inst.picker(); ev.preventDefault();
    } else if (s && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) {
      s.kind = KINDS[(KINDS.indexOf(s.kind) + (ev.key === 'ArrowDown' ? 1 : 2)) % 3]; inst.draw(); inst.picker(); ev.preventDefault();
    }
  });

  route();
})();
