// A strip's two plug-ins, each picked for itself: a channel strip (0x52) and a compressor for BUS COMP (0x62).
// Track A: 4K G, a compressor, 4K E, another compressor; track B: a compressor alone
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]), title=H(/mixTitle\[i\] = String\(title/);
  H(/which build this is/)[0](M.ad,M.am); title[0](M.ad,M.am,'A');
  const msg=(cmd,a,b,c)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,cmd,8,a||0,b===undefined?0:b,c===undefined?0:c,0xF7]);
  const at={}; let n=0; const now=()=>{ for(const m of M.sent.slice(n)) if((m[4]===0x52||m[4]===0x62)&&m[5]===8) at[m[4]]=m[6]; n=M.sent.length; return 'strip '+at[0x52]+', BUS COMP '+at[0x62]; };
  const say=(t,f)=>{ f(); console.log(t.padEnd(34), now()); };
  const wrote=(t,f)=>{ const k=M.log.length; f(); console.log(t.padEnd(34), M.log.slice(k).map(l=>l.join(' ')).join(', ')||'nothing'); };
  say('page open', ()=>msg(0x1C,1));
  say('slot 4, the other compressor', ()=>msg(0x1D,4,0));
  say('slot 3, the other channel strip', ()=>msg(0x1D,3,0));
  say('slot 2, a compressor', ()=>msg(0x1D,2,0));
  say('Cubase CS open', ()=>msg(0x1D,0,0));
  say('...a compressor picked', ()=>msg(0x1D,4,0));
  say('...and closed again', ()=>msg(0x1D,127,0));
  wrote('knob 18: BUS COMP', ()=>msg(0x1E,18,60));
  wrote('knob 28: the channel strip', ()=>msg(0x1E,28,68));
  wrote('knob 19, to its default', ()=>msg(0x20,19));
  say('another track', ()=>title[0](M.ad,M.am,'C'));
  say('and back', ()=>title[0](M.ad,M.am,'A'));
  say('slot 4 taken out', ()=>{ const s=M.O[M.O[M.bases[0]].kids[0]].kids; M.O[s[3]].kids=[]; msg(0x1C,1); });
  say('slots 1 and 3 too', ()=>{ const s=M.O[M.O[M.bases[0]].kids[0]].kids; M.O[s[0]].kids=[]; M.O[s[2]].kids=[]; msg(0x1C,1); });
};
