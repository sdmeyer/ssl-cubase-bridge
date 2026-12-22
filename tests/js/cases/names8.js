module.exports=function(M){
  const keyH=M.handlers.filter(h=>/onKey\[id\]/.test(String(h[1]))).map(h=>h[1]);
  const G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1','Send 2','Send 3','Send 4','Send 5','Send 6','Send 7','Send 8','Plugin'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  press('Plugin');
  for (const k of ['Send 1','Send 2','Send 3']) { const n=M.sent.length; press(k); console.log(k,'->',M.sent.slice(n).map(M.dec).filter(s=>/^sx 1 [0-7] /.test(s)).map(s=>s.slice(7).replace(/ (?=\S)/g,'').replace(/  /g,' ')).join(' | ')); }
  const qcT=M.handlers.filter(h=>/getByIndex\(\)\.mOnTitleChange/.test(h[0]));
  press('Layer 2'); const n=M.sent.length;
  ['Fil Cutoff','Env1 Atk','LFO1 Rate','Master Vol'].forEach((t,i)=>qcT[i][1](M.ad,M.am,'Serum',t));
  console.log('Quick Control names ->', M.sent.slice(n).map(M.dec).filter(s=>/^sx 1 [0-3] /.test(s)).map(s=>s.slice(7).replace(/ (?=\S)/g,'')).join(' | '));
};
