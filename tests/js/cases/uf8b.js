module.exports=function(M){
  const keyH=M.handlers.filter(h=>/onKey\[id\]/.test(String(h[1]))).map(h=>h[1]);
  const G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1','Send 2','Send 3','Send 4','Send 5','Send 6','Send 7','Send 8','Plugin','Channel','Page Left','Page Right','Flip','Auto Off','Read','Write','Trim','Latch','Touch','V-Pot','Soft 1','Soft 2','Soft 3','Soft 4','Soft 5','Pan','Fine','Norm','Rec','Auto','Nav','Nudge','Focus','Encoder Push'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  console.log('commands:', M.cmds.join(' | '));
  const subAct=M.handlers.filter(h=>/makeSubPage\(\)\.mOnActivate$/.test(h[0])).length;
  console.log('subpage activate handlers:', subAct, '| QC title handlers:', M.handlers.filter(h=>/getByIndex\(\)\.mOnTitleChange/.test(h[0])).length);
  for (const k of ['Layer 2','Layer 1','Nav','Focus','Encoder Push','Layer 3']) { press(k); }
  // fire subpage activations (as Cubase would) and check lamps / bridge messages
  const subs=M.handlers.filter(h=>/makeSubPage\(\)\.mOnActivate$/.test(h[0])).map(h=>h[1]);
  let n=M.sent.length; subs.forEach(h=>h(M.ad,M.am));
  console.log('after activating every subpage:', M.sent.slice(n).map(M.dec).filter(s=>/^sx (32|7 (70|71|73|74|75)) /.test(s)).join(' ; '));
  const qcT=M.handlers.filter(h=>/getByIndex\(\)\.mOnTitleChange/.test(h[0]))[0][1];
  n=M.sent.length; qcT(M.ad,M.am,'Retrologue','Cutoff'); console.log('QC 1 title in synth view ->', M.sent.slice(n).map(M.dec).join(' ; '));
};
