module.exports=function(M){
  console.log('Audio command bound:', M.cmds.filter(c=>/Disable/.test(c)));
  const lam=M.sent.map(M.dec).filter(s=>/^sx 7 5b |^sx 7 5c /.test(s)); console.log('lamps:', lam);
  M.spv.length=0; const h=M.handlers; 
  // press LATCH: note 0x5C on ch2
  for(const [p,f] of h) if(/mOnProcessValueChange$/.test(p)) {}
};
