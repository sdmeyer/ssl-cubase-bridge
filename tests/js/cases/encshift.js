module.exports=function(M){
  const sx=(...d)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,...d,0xF7]);
  let n=M.spv.length; sx(0x13,0,1); sx(0x15,0,65); console.log('SHIFT + turn right -> presses', M.spv.slice(n).map(x=>x[1]).join(' '));
  n=M.spv.length; sx(0x13,0,0); sx(0x15,0,65); console.log('turn right (no SHIFT) -> strip select presses', M.spv.slice(n).filter(x=>x[1]===1).length);
};
