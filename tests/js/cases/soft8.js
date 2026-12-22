module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  const keyH=H(/onKey\[id\]/), pageAct=H(/states arriving at start-up/)[0];
  const col=H(/chRgb\[i\] =/), inst=H(/instWin\[i\] = v/), edit=H(/editWin\[i\] = v/);
  const name=t=>{ const f=String(t.mOnProcessValueChange||''); return /instWin\[i\]/.test(f)?'instWin':/editWin\[i\]/.test(f)?'editWin':'cmdvar'; };
  let mark=0; const w=()=>{ const o=M.spv.slice(mark).map(([t,v])=>name(t)+'='+v); mark=M.spv.length; return o.join(' ')||'-'; };
  let sm=0; const sx=re=>{ const o=M.sent.slice(sm).map(M.dec).filter(x=>re.test(x)); sm=M.sent.length; return o.join(' ; ')||'-'; };
  pageAct(M.ad,M.am); sx(/x/);
  col[0](M.ad,M.am,1,0.5,0,1,true); col[1](M.ad,M.am,0,0,0,1,false);
  console.log('strip 1 red-orange, strip 2 empty ->', sx(/^sx 7 1[89] /));
  mark=M.spv.length; keyH[0](M.ad,1); console.log('press soft 1 ->', w(), '|', sx(/^sx 37/));
  M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x37,0,0x70,0xF7]); console.log('call-back, no instrument ->', w());
  edit[0](M.ad,1); console.log('Channel Settings open ->', sx(/^sx 7 18/)); keyH[0](M.ad,1); console.log('press again ->', w()); edit[0](M.ad,0);
  keyH[0](M.ad,1); w(); sx(/x/); inst[0](M.ad,1); M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x37,0,0x70,0xF7]);
  console.log('instrument opened, call-back ->', w(), '| lamp', sx(/^sx 7 18/)); keyH[0](M.ad,1); console.log('press again ->', w());
  M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x13,0,1,0xF7]); keyH[0](M.ad,1); console.log('SHIFT + soft 1 ->', w());
  keyH[5](M.ad,1); console.log('soft 2 on empty strip ->', w(), sx(/^sx 37/));
  const q2=keyH.length; // global keys follow the strips
  console.log('commands:', M.cmds.filter(c=>/Undo|Redo|Save|Visibility/.test(c)).join(' | '));
  console.log('static lamps Quick 2/3 ->', M.sent.map(M.dec).filter(x=>/^sx 7 4[45] /.test(x)).join(' ; ')); const qk=keyH.length; mark=M.spv.length; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x13,0,0,0xF7]);
};
