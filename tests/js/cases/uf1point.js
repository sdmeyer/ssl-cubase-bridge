// The UF1's 360 key: the fader on the control under the mouse, or, where a plug-in doesn't say what is there, on the
// control last touched in a plug-in whose window is open. A hand on the fader, or SEL, holds it.
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  const keyH=M.handlers.filter(h=>/onPress\[name\]/.test(String(h[1]))).map(h=>h[1]);
  const KEYS=['Pot Push','V-Pot 1 Push','V-Pot 2 Push','V-Pot 3 Push','V-Pot 4 Push','Channel Push','Channel Soft','Soft 1','Soft 2','Soft 3','Soft 4','Solo','Cut','Sel','Mode','Bank Left','5-8','Bank Right','Left','360','Right','Scrub','Nav Up','Nav Left','Nav Centre','Nav Right','Nav Down','T Left','T Right','Cycle','Click','T 1','T 2','Shift','Flip','Master'];
  const press=n=>{ const h=keyH[KEYS.indexOf(n)]; h(M.ad,1); h(M.ad,0); };
  const title=H(/mouseName = String/)[0], text=H(/mouseText = String/)[0], touch=H(/pointHand = v > 0.5/)[0], moved=H(/pointFader\(activeDevice, value\)/)[0];
  const sx=(...d)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x46,...d,0xF7]), wait=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
  let sm=0; const asc=m=>String.fromCharCode(...m.slice(5,-1));
  const seen=()=>{ const o={}; for(const m of M.sent.slice(sm)){ if(m[0]===0xE0) o.motor=((m[2]<<7|m[1])/16383).toFixed(2); else if({1:1,3:1,4:1,7:1}[m[4]]) o[{1:'name',3:'line',4:'value',7:'bar'}[m[4]]]=asc(m); else if(m[4]===0x0C&&m[5]===0x25) o.lamp=m.slice(6,-1).join(' '); } sm=M.sent.length; return JSON.stringify(o); };
  const step=(t,f)=>{ sm=M.sent.length; M.log.length=0; const n=M.spv.length; f(); console.log(t.padEnd(46),seen(), M.log.map(l=>l.join(' ')).join(', ')||'', 'lock '+(M.spv.slice(n).map(x=>x[1]).join(',')||'-')); };
  step('360: nothing under the mouse', ()=>press('360'));
  step('over a fader in the MixConsole', ()=>{ title(M.ad,M.am,'Vox','Volume'); text(M.ad,M.am,'-6.0','dB'); });
  step('a hand on the fader', ()=>touch(M.ad,1));
  step('the mouse goes elsewhere meanwhile', ()=>title(M.ad,M.am,'Bass','Pan'));
  step('the hand off, then a second later', ()=>{ touch(M.ad,0); sx(0x12); wait(1300); sx(0x12); });
  step('SEL: held', ()=>press('Sel'));
  step('...the mouse moves on', ()=>title(M.ad,M.am,'Drums','Volume'));
  step('SEL: let go', ()=>press('Sel'));
  step('over a plug-in that says nothing', ()=>title(M.ad,M.am,'',''));
  const ins=M.O[M.bases[0]].kids[0], slot=M.O[ins].kids[0], obj=M.O[slot].kids[0], ps=M.O[obj].params;
  M.DA.mOnParameterChange(M.ad,M.am,obj,ps[2].tag); step('a control moved, its window closed', ()=>{ wait(90); sx(0x12); });
  M.O[slot].params.find(p=>p.tag===4101).v=1; wait(1100);
  ps[2].v=0.25; ps[2].def=0.6; step('the window open: touched', ()=>{ M.DA.mOnParameterChange(M.ad,M.am,obj,ps[2].tag); wait(90); sx(0x12); });
  step('the bridge polls', ()=>{ sx(0x12); sx(0x12); sx(0x12); sx(0x12); });
  step('the fader moved without a hand: ignored', ()=>moved(M.ad,0));
  step('by hand', ()=>{ touch(M.ad,1); moved(M.ad,0.75); touch(M.ad,0); });
  wait(500); step('a preset: many at once', ()=>{ for(let k=3;k<7;k++) M.DA.mOnParameterChange(M.ad,M.am,obj,ps[k].tag); wait(90); sx(0x12); });
  wait(100); ps[8].meter=true; step('its meter', ()=>{ M.DA.mOnParameterChange(M.ad,M.am,obj,ps[8].tag); wait(90); sx(0x12); });
  step('over something that speaks again', ()=>title(M.ad,M.am,'Vox','Volume'));
  title(M.ad,M.am,'',''); step('another track', ()=>{ M.select(1); sx(0x12); });
  step('360: back to the track', ()=>press('360'));
  press('360'); step('MASTER from there', ()=>press('Master'));
  sm=M.sent.length; sx(0x7D); console.log('errors:', M.sent.slice(sm).filter(m=>m[4]===0x7D).map(asc).join(' ')||'-');
};
