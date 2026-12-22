module.exports=function(M){
  const ub=M.handlers.length;
  console.log('mode 4 from bridge ->', (()=>{const n=M.sent.length; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x46,0x15,4,0xF7]); return M.sent.slice(n).map(M.dec).filter(s=>/^sx f |^sx c 19|^sx c 22/.test(s));})());
  console.log('commands bound total:', M.cmds.length);
};
