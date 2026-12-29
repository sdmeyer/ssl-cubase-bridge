// The UC1's two sections, each on the plug-in picked for it: opening a compressor leaves the channel strip where it is
module.exports=function(M){
  const sx=(...d)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x43,...d,0xF7]);
  // which slot's plug-in a knob moves
  let track=0; const slots=()=>M.O[M.O[M.bases[track]].kids[0]].kids.map(k=>M.O[k].kids[0]?JSON.stringify(M.O[M.O[k].kids[0]].params.map(p=>p.v)):'');
  const wrote=()=>{ return [[28,'channel strip'],[18,'BUS COMP']].map(k=>{ const hit={}; for(const d of [2,-2]){ const was=slots(); sx(0x10,k[0],64+d); slots().forEach((v,n)=>{ if(v!==was[n]) hit[n+1]=1; }); } return k[1]+' slot '+(Object.keys(hit).join()||'-'); }).join(', '); };
  M.select(0); console.log('selected', wrote());
  for(const s of [4,3,2,9]) { sx(0x12,s,0); console.log('slot',s,wrote()); }
  track=1; M.select(1); console.log('track B', wrote()); track=0; M.select(0); console.log('track A again', wrote());
};
