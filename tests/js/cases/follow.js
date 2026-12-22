module.exports=function(M){
  const keyH=M.handlers.filter(h=>/onKey\[id\]/.test(String(h[1]))).map(h=>h[1]);
  const G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1','Send 2','Send 3','Send 4','Send 5','Send 6','Send 7','Send 8','Plugin','Channel'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  const step=(label,fn)=>{ M.log.length=0; const n=M.sent.length; fn();
    console.log(label.padEnd(34), JSON.stringify(M.log.filter(l=>l[1]==='Edit')), M.sent.slice(n).map(M.dec).filter(s=>/^sx (30|31) /.test(s)).join(' ; ')); };
  // windows follow in two bridge call-backs (SysEx 37): close, then open
  const settle=()=>{ for(let k=0;k<4;k++){ const t=M.sent.filter(m=>m[4]===0x37).pop(); if(process.env.DBG) console.log('cb', t&&t[6], t&&t.done); if(!t||t.done) return; t.done=1; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x37,0,t[6],0xF7]); } };
  const sel=i=>{ const n=M.log.length; M.select(i); const inCb=M.log.slice(n).filter(l=>l[1]==='Edit').length; settle(); return inCb; };
  press('Channel');   // v0.10.23 defaults: PLUG-IN on, CHANNEL off -> switch CHANNEL on
  step('A: press slot 2 (Pultec)', ()=>press('Send 2'));
  step('select B (slot 2 = comp)', ()=>console.log('   writes inside the selection callback:', sel(1)));
  step('select C (slot 2 empty)', ()=>sel(2));
  step('select D (slot 2 = VintageVerb)', ()=>sel(3));
  step('CHANNEL off, select A', ()=>{ press('Channel'); sel(0); });
  step('CHANNEL on, select B', ()=>{ press('Channel'); sel(1); });
};
