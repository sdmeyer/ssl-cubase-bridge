module.exports=function(M){
  const sx=(...d)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x43,...d,0xF7]);
  const show=(from)=>M.sent.slice(from).map(M.dec).filter(s=>/^sx (5|4|b|3) /.test(s)).slice(0,14).forEach(s=>console.log('   ',s));
  console.log('label after activation:', M.sent.map(M.dec).filter(s=>/^sx 5 /.test(s)).pop());
  let n=M.sent.length; sx(0x10,18,64+3); console.log('turn Threshold +3:'); show(n);
  n=M.sent.length; sx(0x10,16,64+2); console.log('turn Attack +2 (1176: inverted):'); show(n);
  n=M.sent.length; sx(0x10,14,64+1); console.log('turn Ratio +1 (stepped):'); show(n);
  n=M.sent.length; sx(0x11,0x0C,1); console.log('BC IN press (slot bypass):');
  n=M.sent.length; sx(0x12,5); console.log('UF8 opened slot 5 ->', M.sent.slice(n).map(M.dec).filter(s=>/^sx 5 /.test(s)).pop());
  n=M.sent.length; sx(0x10,18,64+1); console.log('turn Threshold +1 now:'); show(n);
  console.log('DA writes:'); M.log.forEach(l=>console.log('   ',JSON.stringify(l)));
};
