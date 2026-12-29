// A track with no plug-in the UC1 knows: Cubase's own gate and compressor are on its dynamics knobs, the whole
// compressor in the centre section as well
module.exports=function(M){
  const sx=(...d)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x43,...d,0xF7]);
  let n=0; const rings=()=>{ const o={}; for(const m of M.sent.slice(n)) if(m[4]===3) o[m[5]]=((m[6]<<7|m[7])/16383).toFixed(2)+(m[8]?' dim':''); else if(m[4]===0x0B) o[m[5]]='-'; n=M.sent.length; const k=Object.keys(o).filter(k=>k>=14&&k!=22); return k.length?k.map(x=>x+':'+o[x]).join(' '):'none'; };
  const wrote=f=>{ const k=M.log.length; f(); return M.log.slice(k).map(l=>l.join(' ')).join(', ')||'nothing'; };
  const again=()=>{ const t=Date.now(); while(Date.now()-t<320); M.DA.mOnObjectChange(M.ad,M.am,1); };
  const c=M.cubeStrip(); again(); console.log('no module ->', rings());
  const g=M.cubeModule(c,1,'Gate',['Threshold','Release','Range','Hold','Attack','Analysis']), k=M.cubeModule(c,2,'Standard Compressor',['Threshold','Ratio','Attack','Release','Make-Up','Auto Release','Dry Mix']);
  again(); console.log('gate and compressor ->', rings());
  for(const id of [25,26,23,24,28,29,27,18,14,16,17,19]) console.log('knob', id, wrote(()=>sx(0x10,id,64+2)));
  console.log('BUS COMP IN:', wrote(()=>sx(0x11,0x0C,1)), '->', rings());
  M.O[k.obj].params[0].v=0.9; M.DA.mOnParameterChange(M.ad,M.am,k.obj,100); console.log('moved with the mouse ->', rings());
  M.O[k.slot].kids=[]; again(); console.log('compressor taken out ->', rings());
  sx(0x7D); console.log('errors:', M.sent.slice(n).filter(m=>m[4]===0x7D).map(m=>String.fromCharCode(...m.slice(5,-1))).join(' ')||'-');
};
