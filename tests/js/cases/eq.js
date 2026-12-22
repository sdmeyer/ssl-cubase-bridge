// UF1 EQ graph: track A has SSL 4K E in slot 1, track B nothing EQ-like
const fs=require('fs');
module.exports=function(M){
  const SC=JSON.parse(fs.readFileSync(require('path').join(__dirname,'..','..','fixtures','plugins.json'),'utf8'));
  const units={}; for(const k in SC) for(const p of SC[k].params) units[k+'|'+p.tag]=p.units||'';
  const P=(id,tag)=>M.O[id].params.find(p=>p.tag===tag);
  M.DA.getParameterDisplayValue=(am,id,tag)=>{const p=P(id,tag); if([4098,4101,4102].includes(tag)) return p.v>0.5?'On':'Off'; return p.disp0!==undefined?p.disp0:(p.v*100).toFixed(1)};
  M.DA.getParameterDisplayUnits=(am,id,tag)=>units[M.O[id].title+'|'+tag]||'';
  const eq=from=>M.sent.slice(from).filter(m=>m[0]===0xF0&&m[4]===0x11).map(m=>m.slice(5,-1).join(' '));
  const find=(base,re)=>{ const ins=M.O[base].kids[0], slot=M.O[ins].kids[0]; const pl=M.O[slot].kids[0]; return {slot, pl, p:M.O[pl].params.find(p=>re.test(p.title))}; };
  let n=M.sent.length; M.select(1); M.select(0);
  console.log('select A (4K E flat) ->', eq(n));
  const {slot,pl,p}=find(M.bases[0],/^LF Gain$/); n=M.sent.length; p.disp0='6.0'; M.DA.mOnParameterChange(M.ad,M.am,pl,p.tag);
  console.log('LF Gain +6 ->', eq(n));
  const q=M.O[pl].params.find(x=>x.title==='LMF Gain'); n=M.sent.length; q.disp0='-4.0'; M.DA.mOnParameterChange(M.ad,M.am,pl,q.tag);
  console.log('LMF Gain -4 ->', eq(n));
  const byp=M.O[slot].params.find(x=>x.tag===4102); n=M.sent.length; byp.v=1; M.DA.mOnParameterChange(M.ad,M.am,slot,4102);
  console.log('slot bypassed ->', eq(n));
  byp.v=0; n=M.sent.length; M.DA.mOnParameterChange(M.ad,M.am,slot,4102); console.log('un-bypassed ->', eq(n));
  { const h=find(M.bases[0],/^HF Gain$/); n=M.sent.length; h.p.disp0='3.0';
    console.log('HF Gain +3, no event from Cubase ->', eq(n).length?eq(n):'(nothing yet)');
    M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x46,0x12,0xF7]); console.log('  after the bridge poll ->', eq(n));
    n=M.sent.length; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x46,0x12,0xF7]); console.log('  poll again, nothing changed ->', eq(n).length?eq(n):'(nothing sent)'); }
  n=M.sent.length; M.select(1); console.log('select B (comp only) ->', eq(n));
};
