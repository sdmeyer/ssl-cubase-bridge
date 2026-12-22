module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  const keyH=H(/onKey\[id\]/), pageAct=H(/states arriving at start-up/)[0];
  const col=H(/chRgb\[i\] =/), inst=H(/instWin\[i\] = v/);
  const name=t=>{ const f=String(t.mOnProcessValueChange||''); return /instWin\[i\]/.test(f)?'instWin':/editWin\[i\]/.test(f)?'editWin':'cmdvar'; };
  let mark=0; const w=()=>{ const o=M.spv.slice(mark).map(([t,v])=>name(t)+'='+v); mark=M.spv.length; return o.join(' ')||'-'; };
  pageAct(M.ad,M.am); col[0](M.ad,M.am,1,0.5,0,1,true); mark=M.spv.length;
  const before=M.sent.length; keyH[0](M.ad,1); console.log('soft 1 (audio or instrument) ->', w(), '| call-back asked:', M.sent.slice(before).some(m=>m[4]===0x37));
  inst[0](M.ad,1); keyH[0](M.ad,1); console.log('instrument open, press ->', w());
  M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x13,0,1,0xF7]); keyH[0](M.ad,1); console.log('SHIFT + soft 1 ->', w());
};
