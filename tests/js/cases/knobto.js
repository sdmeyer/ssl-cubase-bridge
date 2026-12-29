// A push of a V-Pot and the app's Cmd-click: a control's default; a value typed in the app (20, 21)
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]), keyH=H(/onKey\[id\]/);
  const push=H(/potDefault\(activeDevice, i\)/), G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  const wrote=f=>{ M.log.length=0; f(); const l=M.log.filter(x=>x[1]!=='Edit'); return l.length?l.length+' writes, last '+l[l.length-1].join(' '):'nothing'; };
  H(/which build this is/)[0](M.ad,M.am);
  const n0=M.spv.length; push[0](M.ad,1); console.log('PAN, push 1 -> centre:', M.spv.slice(n0).map(x=>x[1]).join());
  press('Send 1'); const obj=M.O[M.O[M.O[M.bases[0]].kids[0]].kids[0]].kids[0], ps=M.O[obj].params;
  for(const p of ps) p.def=0.31;
  for(let i=0;i<8;i++) console.log('V-Pot', i+1, wrote(()=>push[i](M.ad,1)));
  // typed values, on the app's strip 8 (the first of the page's own)
  H(/chTitle\[i\] !== String/)[0](M.ad,M.am,'Track A'); H(/mixTitle\[i\] = String\(title/)[0](M.ad,M.am,'Track A');
  const msg=(cmd,s,...a)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,cmd,s,...a,0,0xF7].filter((x,i,l)=>!(cmd===0x21&&i===l.length-2)));
  msg(0x1C,0,1,1); msg(0x1D,8,1,0);
  const type=(k,t)=>msg(0x21,8,k,...[...t].map(c=>c.charCodeAt(0)));
  const thr=ps.find(p=>/^Compressor Threshold$/i.test(p.title)), fr=ps.find(p=>/^(HF|HF EQ|HF Eq).*Freq/i.test(p.title));
  console.log('found', thr&&thr.title, '|', fr&&fr.title);
  thr.show=v=>(v*30-20).toFixed(1); thr.v=0.5; msg(0x20,8,28); console.log('default ->', thr.v);
  for(const t of ['-3.5','-19','7,25','99','abc','']) { thr.v=0.5; type(28,t); console.log('typed', JSON.stringify(t).padEnd(8), '->', thr.show(thr.v)); }
  fr.show=v=>(1.5+v*14.5).toFixed(2)+' kHz'; for(const t of ['3','3k','3200 Hz','8.25 kHz']) { fr.v=0.9; type(3,t); console.log('typed', t.padEnd(8), '->', fr.show(fr.v)); }
  thr.show=v=>['Slow','Medium','Fast'][Math.min(2,Math.floor(v*3))]; thr.v=0; type(28,'fast'); console.log('typed fast ->', thr.show(thr.v)); type(28,'other'); console.log('typed other ->', thr.show(thr.v));
  M.DA.setParameterDisplayValue=(am,id,tag,t)=>{ if(id===obj&&tag===fr.tag&&/^4k$/.test(t)) fr.v=(4-1.5)/14.5; };
  console.log('Cubase takes it itself:', wrote(()=>type(3,'4k')), '->', fr.show(fr.v));
};
