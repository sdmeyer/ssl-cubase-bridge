module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  const titleH=H(/chTitle\[i\] = String/), selH=H(/stripSel\[i\] = v/), selTitle=H(/var changed = title !== selName/)[0];
  ['A','B','C','D','E','F','G','H'].forEach((t,i)=>titleH[i](M.ad,M.am,t)); selH.forEach(h=>h(M.ad,0));
  selTitle(M.ad,M.am,'E'); let mark=M.spv.length;
  M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x15,0,65,0xF7]);
  const k=M.spv.slice(mark).filter(([t,v])=>v===1).map(([t])=>selH.indexOf(t.mOnProcessValueChange)+1);
  console.log('no strip flagged, selected track E (strip 5), turn right -> selects strip', k);
  M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x32,0,1,0xF7]);
};
