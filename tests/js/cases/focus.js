// The plug-in window in front: its plug-in goes on the UC1 (31) and the V-Pots (30), no window opens or closes
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]), keyH=H(/onKey\[id\]/);
  const G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1','Send 2','Send 3','Send 4','Send 5','Send 6','Send 7','Send 8','Plugin','Channel'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  const title=H(/if \(title\) focusHeard/)[0], back=()=>{ for(const t of M.sent.filter(m=>m[4]===0x37&&!m.done)){ t.done=1; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x37,0,t[6],0xF7]); } };
  const slots=M.O[M.O[M.bases[0]].kids[0]].kids, open=(n,v)=>M.DA.setParameterProcessValue(M.am,slots[n-1],4101,v);
  const step=(t,f)=>{ const n=M.sent.length; f(); back(); const o=M.sent.slice(n).map(M.dec).filter(s=>/^sx (30|31) /.test(s)); const k=M.log.filter(l=>l[1]==='Edit').length; M.log.length=0;
    const l=M.sent.slice(n).filter(m=>m[4]===0x1A).map(m=>String.fromCharCode(...m.slice(6,-1)).replace(/\(NaN\)|\(-?\d+\)/,'()')); console.log(t.padEnd(40), o.join(' ; ')||'-', '| Edit writes', k, l.length?'| '+l.join(' / '):''); };
  H(/which build this is/)[0](M.ad,M.am); back(); M.log.length=0;
  step('opened with the mouse: slot 1', ()=>open(1,1));
  step('...and slot 3', ()=>open(3,1));
  const nm=n=>M.O[M.O[slots[n-1]].kids[0]].title;
  step('slot 1 clicked', ()=>title(M.ad,M.am,nm(1)));
  step('again', ()=>title(M.ad,M.am,nm(1)));
  step('a name that isn\'t here', ()=>title(M.ad,M.am,'Something Else'));
  step('slot 4 opened, the same plug-in as 1', ()=>open(4,1));
  step('its name: 1 or 4, not known', ()=>title(M.ad,M.am,nm(1)));
  step('slot 4 closed', ()=>open(4,0));
  step('PLUG-IN off', ()=>press('Plugin'));
  step('slot 3 clicked: only the UC1', ()=>title(M.ad,M.am,nm(3)));
  step('PLUG-IN on, slot key 1', ()=>{ press('Plugin'); open(1,0); press('Send 1'); });
  step('its own window in front', ()=>title(M.ad,M.am,nm(1)));
  step('another track', ()=>M.select(1));
};
