module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  const pageAct=H(/states arriving at start-up/)[0], keyH=H(/onKey\[id\]/);
  pageAct(M.ad,M.am);
  M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x7F,0,0xF7]);
  const plugin=keyH[40+15]; // global keys after 8 strips x 5
  const slot=n=>{ const ins=M.O[M.bases[0]].kids[0]; return M.O[ins].kids[n-1]; };
  const setRaw=(id,tag,v)=>{ M.O[id].params.find(p=>p.tag===tag).v=v; };
  const poll=()=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x14,0,0xF7]);
  let sm=M.sent.length; const lamps=()=>{ const o=M.sent.slice(sm).map(M.dec).filter(x=>/^sx 7 4[89] /.test(x)); sm=M.sent.length; return o.join(' ; ')||'(nothing sent)'; };
  M.handlers.filter(h=>/setPluginMode\(activeDevice, !pluginMode\)/.test(String(h[1])));
  const pm=M.handlers.map(h=>h[1]).filter(f=>/onKey\[id\]/.test(String(f)));
  lamps();   // PLUG-IN is on by default
  setRaw(slot(1),4102,1); console.log('PLUG-IN on; slot 1 bypassed by mouse, before a poll:', lamps());
  poll(); console.log('after one poll:', lamps());
  setRaw(slot(1),4102,0); setRaw(slot(2),4098,0); poll(); console.log('slot 1 back, slot 2 deactivated:', lamps());
};
