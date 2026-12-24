// DAW Control: the top soft keys' banks (SOFT 1-5). The bridge says which bank is on (19); a
// top key then fires the bank's Cubase command (tests/py/test_surface_keys.py writes yours in).
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  const keyH=H(/onKey\[id\]/), pageAct=H(/states arriving at start-up/)[0];
  const inst=H(/instWin\[i\] = v/);
  pageAct(M.ad,M.am);
  const col=H(/chRgb\[i\] =/); col[0](M.ad,M.am,1,0.5,0,1,true);
  const bank=(n,kind)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x19,0,n,kind,0xF7]);
  const shift=on=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x13,0,on?1:0,0xF7]);
  const name=t=>/instWin\[i\]/.test(String(t.mOnProcessValueChange||''))?'instWin':null;
  const run=()=>{ M.pressed.length=0; const m=M.spv.length; keyH[0](M.ad,1);
    const w=M.spv.slice(m).map(([t])=>name(t)).filter(Boolean); return M.pressed.concat(w).join(' + ')||'-'; };
  bank(1,0); console.log('bank 1 key 1 ->', run());
  shift(true); console.log('bank 1 key 1 SHIFT ->', run()); shift(false);
  bank(3,1); console.log('strip bank key 1 ->', run());
  bank(0,0); console.log('bank 0 key 1 ->', run());
};
