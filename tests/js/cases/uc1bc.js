module.exports=function(M){
  const sx=(...d)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x43,...d,0xF7]);
  const show=n=>M.sent.slice(n).map(M.dec).filter(s=>/^sx (a|d) /.test(s));
  const titles=M.handlers.filter(h=>/makeMixerBankChannel\(\)\.mOnTitleChange$/.test(h[0])).map(h=>h[1]);
  console.log('bank title handlers:', titles.length);
  // track A: a channel strip only (Pulsar comp = cs-ish); the bus comp lives on track B
  M.select(0);
  let n=M.sent.length; M.spv.length=0;
  const nm=[...'Track B'].map(c=>c.charCodeAt(0));
  sx(0x26,1,0,3,...nm);
  console.log('lock to Track B ->', show(n), 'presses', M.spv.filter(x=>x[1]===1).length);
  M.select(1);                                   // the mock's DA now sees Track B (bus comp)
  n=M.sent.length; titles[titles.length-1](M.ad,M.am,'Track B');
  console.log('bank reached Track B ->', show(n));
  n=M.sent.length; sx(0x26,0,0,0); console.log('follow selection ->', show(n));
};
