module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  const titleH=H(/chTitle\[i\] = String/), selH=H(/stripSel\[i\] = v/), encR=(ad,v)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x15,0,65,0xF7]);
  const keyH=H(/onKey\[id\]/), selTitle=H(/var changed = title !== selName/)[0];
  const logs=[]; const ol=console.log; console.log=(...a)=>{ if(/^UF8 LATCH/.test(a[0])) logs.push(a[0]); else ol(...a); };
  // find the LATCH key (0x5C): each key handler caches its id; a hello replays the cache
  let seen=new Set(), latchKey=null;
  for(const h of keyH){ h(M.ad,0); const n0=M.sent.length; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x7F,0xF7]);
    const ids=new Set(M.sent.slice(n0).filter(m=>m[0]===0x91).map(m=>m[1])); for(const id of ids) if(!seen.has(id)){ seen.add(id); if(id===0x5C) latchKey=v=>h(M.ad,v); } }
  let mark=0;
  const name=t=>{ const k=selH.indexOf(t.mOnProcessValueChange); return k>=0?'sel'+(k+1):'cmd'; };
  function acts(){ const o=M.spv.slice(mark).filter(([t,v])=>v===1).map(([t])=>name(t)); mark=M.spv.length; return o.join(' ')||'-'; }
  function cbAsked(n){ return M.sent.slice(n).filter(m=>m[4]===0x37).map(m=>m[6].toString(16)); }
  const cb=tok=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x37,0,tok,0xF7]);
  let names=[]; const setTitles=a=>{names=a; a.forEach((t,i)=>titleH[i](M.ad,M.am,t));};
  const select=i=>selH.forEach((h,k)=>h(M.ad,k===i?1:0));
  setTitles(['T1','T2','T3','T4','T5','T6','T7','T8']); select(6); mark=M.spv.length;
  let n=M.sent.length; encR(M.ad,1); console.log('strip 7 selected, turn right ->', acts(), cbAsked(n));
  select(7); n=M.sent.length; encR(M.ad,1); console.log('strip 8 selected, turn right ->', acts(), '| call-back', cbAsked(n));
  setTitles(['T2','T3','T4','T5','T6','T7','T8','T9']); select(6); cb(0x7e); console.log('  bank moved, call-back ->', acts());
  select(7); setTitles(['T10','T11','T12','T13','T14','T15','T16','T17']); n=M.sent.length; encR(M.ad,1);
  for(let k=0;k<4;k++) cb(0x7e); console.log('last channel, turn right -> ', acts(), '| call-backs asked', cbAsked(n).length, '| then turn again ->', (encR(M.ad,1),acts()));
  for(let k=0;k<3;k++) cb(0x7e); acts(); select(-1); encR(M.ad,1); console.log('selection off the UF8, turn right ->', acts());
  // LATCH: disabling Drums (strip 3); Cubase moves the selection to Bass and the mixer hides Drums
  const base=M.bases[0]; M.O[base].params.push({title:'On',tag:4119,v:1});
  setTitles(['Kick','Snare','Drums','Bass','Keys','','','']); select(2); selTitle(M.ad,M.am,'Drums'); mark=M.spv.length;
  latchKey(1); console.log('LATCH on Drums ->', acts());
  setTitles(['Kick','Snare','Bass','Keys','','','','']); select(2); selTitle(M.ad,M.am,'Bass'); M.O[base].params.find(p=>p.tag===4119).v=0;
  cb(0x7d); console.log('  call-back 1 (Drums not on the UF8) ->', acts());
  selTitle(M.ad,M.am,'Drums'); cb(0x7d); console.log('  call-back 2 (selection back on Drums) ->', acts()); cb(0x7d); console.log('  call-back 3 ->', acts());
  // LATCH: enabling Synth (disabled) with an instrument
  M.O[9999]={title:'Serum',params:[{title:'Cutoff',tag:1,v:0}],kids:[],uid:'0123456789ABCDEF0123456789ABCDEF-0'}; M.O[base].kids.push(9999);
  M.O[base].params.find(p=>p.tag===4119).v=0; setTitles(['Synth','Bass','','','','','','']); select(0); selTitle(M.ad,M.am,'Synth');
  latchKey(1); M.O[base].params.find(p=>p.tag===4119).v=1; acts();
  for(let k=0;k<3;k++) cb(0x7d); console.log('LATCH enables Synth (instrument) ->', acts());
  ol('log:', logs);
};
