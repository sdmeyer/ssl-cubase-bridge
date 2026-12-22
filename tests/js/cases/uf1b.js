module.exports=function(M){
  console.log('commands:', M.cmds.join(' | '));
  console.log('lamps:', M.sent.map(M.dec).filter(s=>/^sx c /.test(s)).map(s=>s.slice(5)).join(', '));
  const subs=M.handlers.filter(h=>/makeSubPage\(\)\.mOnActivate$/.test(h[0])).map(h=>h[1]);
  let n=M.sent.length; subs[1](M.ad,M.am); console.log('Master mode ->', M.sent.slice(n).map(M.dec).join(' ; '));
  n=M.sent.length; subs[0](M.ad,M.am); console.log('Selected mode ->', M.sent.slice(n).map(M.dec).join(' ; '));
};
