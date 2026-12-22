module.exports=function(M){
  const qcT=M.handlers.filter(h=>/getByIndex\(\)\.mOnTitleChange/.test(h[0]) && /PluginRoles\.label\(valueTitle/.test(String(h[1])));
  const act=M.handlers.find(h=>/makeSubPage\(\)\.mOnActivate$/.test(h[0]) && /vpotMode = 'Synth'/.test(String(h[1])));
  if (act) act[1](M.ad,M.am);
  const n=M.sent.length;
  ['Fil Cutoff','Env1 Atk','LFO1 Rate','Master Vol'].forEach((t,i)=>qcT[i] && qcT[i][1](M.ad,M.am,'Serum',t));
  console.log(qcT.length,'QC title handlers ->', M.sent.slice(n).map(M.dec).filter(s=>/^sx (1 [0-3]|9 )/.test(s)).map(s=>s.replace(/ (?=\S)/g,'')).join(' | '));
  if (M.handlers.some(h=>/mOnDisplayValueChange/.test(h[0]) && /if \(empty\) return/.test(String(h[1])))) {
    const dv=M.handlers.filter(h=>/mOnDisplayValueChange/.test(h[0]) && /if \(empty\) return/.test(String(h[1])))[0][1];
    const m=M.sent.length; dv(M.ad,'1.2k','Hz'); console.log('UF1 QC 1 line ->', M.sent.slice(m).map(M.dec).join(' '));
  }
};
