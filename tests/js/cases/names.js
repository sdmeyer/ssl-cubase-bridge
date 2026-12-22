module.exports=function(M){
  const sx=(...d)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x43,...d,0xF7]);
  for (const k of [18,16,19,14,20]) { const n=M.sent.length; sx(0x10,k,65); const r=M.sent.slice(n).map(M.dec).filter(s=>/^sx 4 /.test(s)); console.log('UC1 knob',k,'->',r[0]); }
};
