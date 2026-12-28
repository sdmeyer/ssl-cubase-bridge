// A plug-in's settings copied to the same plug-in on another track, and undone (0x30 -> 0x59); spill and back (0x2F -> 0x5E),
// with the MixConsole open, and closed: then it is opened and the command given again
module.exports=function(M){
  const RealDate=Date; let clock=RealDate.now(); global.Date=class extends RealDate { constructor(...a){ if(a.length) super(...a); else super(clock); } static now(){ return clock; } };      // 35 ms a call-back
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  H(/states arriving at start-up/)[0](M.ad,M.am); const uf8=H(/chTitle\[i\] !== String/), title=H(/mixTitle\[i\] = String\(title/), sel=H(/stripSel\[i\] = v/);
  let sm=M.sent.length; const lines=re=>{ const o=M.sent.slice(sm).map(M.dec).filter(x=>re.test(x)); sm=M.sent.length; return o; };
  const msg=(...b)=>{ if (b[0]===0x37&&b[2]===0x7C) clock+=35; return M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,...b,0xF7]); }, poll=n=>{ for(let k=0;k<(n||1);k++) msg(0x14,0); };
  const say=re=>lines(re).map(x=>{ const f=x.split(' '); return f.slice(2,re.source.includes('59')?5:4).join(' ')+' '+f.slice(re.source.includes('59')?5:4).join('').trim(); }).join(' ; ')||'-';
  // ---- copy, paste, undo: the mock's strips all read the current track's tree, so the track is switched under them
  const on=(t,i,n)=>{ M.setCur(t); title[i](M.ad,M.am,n); };
  const plug=t=>{ const ins=M.O[M.bases[t]].kids.map(k=>M.O[k]).find(o=>o.title==='Inserts'); return M.O[M.O[ins.kids[0]].kids[0]]; };
  on(0,0,'Vox'); on(1,1,'Bass');
  const A=plug(0), B=plug(1); A.params.forEach((p,n)=>{ p.v=(n%10)/10; }); B.params.forEach(p=>{ p.v=0.5; });
  const same=()=>B.params.filter((p,n)=>Math.abs(p.v-A.params[n].v)<1e-6).length+' of '+B.params.length+' as on Vox';
  M.setCur(1); msg(0x30,9,1,1); console.log('paste with nothing copied ->', say(/^sx 59/));
  M.setCur(0); msg(0x30,8,1,0); console.log('copy ->', say(/^sx 59/));
  M.setCur(1); console.log('before:', same()); msg(0x30,9,1,1); poll(12); console.log('paste ->', say(/^sx 59/), '|', same());
  msg(0x30,0,0,2); poll(12); console.log('undo ->', say(/^sx 59/), '|', B.params.every(p=>p.v===0.5)?'as it was':'NOT as it was');
  msg(0x30,0,0,2); console.log('undo again ->', say(/^sx 59/));
  msg(0x30,9,2,1); console.log('another plug-in, or none ->', say(/^sx 59/));
  // ---- spill
  let at=0; const bank=()=>{ for(let n=0;n<8;n++) uf8[n](M.ad,M.am,vis[at+n]||''); };
  const all=['Vox','Kick','Snare','Hat','Drums','Keys','Pad','Git','Bass','FX'], show=l=>{ for(let n=0;n<40;n++) title[n](M.ad,M.am,l[n]||''); at=0; bank();  };
  let open=true, project=0, front=true, undoes=true, vis=all, was=null; show(all); let drums=['Kick','Snare','Hat','Drums'];
  const cubase=()=>{ for (const a of M.acted.splice(0)) if (/mShift/.test(a)) { at=Math.max(0,Math.min(vis.length-1,at+(/Right/.test(a)?1:-1))); bank(); }
   for (const c of M.pressed.splice(0)) { did.push(c.split(' / ')[1]); if (/Devices/.test(c)) { if (open&&front) open=front=false; else open=front=true; }      // in front: closed; else opened, or brought to the front
 if (!front&&/OrganizerUndo|OrganizerRedo|ShowAll/.test(c)) { project+=/Undo/.test(c)?-1:/Redo/.test(c)?1:100; continue; } if (!open) continue;      // the Project window has it as well: it went there
   
    if (/ShowConnected/.test(c)) { was=vis; show(vis=drums); } if (/OrganizerUndo/.test(c)&&was&&undoes) { show(vis=was); was=null; } if (/ShowAll$/.test(c)) { was=null; show(vis=all); } } };
  // the bridge, asked for the MixConsole in front (5E 0 3): 'yes' does it, 'no': it can't tell and does nothing, '': no answer
  let bridge='yes', heard=0; const front3=()=>{ const n=M.sent.length, a=M.sent.slice(heard).map(M.dec).some(x=>/^sx 5e 0 3/.test(x)); heard=n; if (!a) return; did.push('['+(bridge||'no answer')+']'); if (bridge==='yes') { if (!open) msg(0x2F,125), cubase(); open=front=true; msg(0x2F,124); } else if (bridge) msg(0x2F,123); };
  let did=[]; const go=(...b)=>{ did=[]; sm=heard=M.sent.length; msg(0x2F,...b); cubase(); for (let k=0;k<620;k++) { front3(); msg(0x37,0,0x7C); msg(0x37,0,0x7B); cubase(); } console.log('   Cubase was asked:', did.join(', ')||'-', '| told:', say(/^sx 5e/), '| the UF8 starts at', vis[at]); };
  const uf8To=n=>{ msg(0x31,8+n); for (let k=0;k<20;k++) { msg(0x37,0,0x7B); cubase(); } console.log('the UF8 to channel', n+1, '-> it starts at', vis[at]); };
  uf8To(3);
  sel[4](M.ad,1);
  console.log('spill Drums, from the Mixer (channel 5)'); go(8+4); poll();
  console.log('the same again, from the UF8: back'); go(3);
  console.log('Cubase hides the track itself, and the UF8 is banked meanwhile: still spilled'); const kept=drums; drums=['Kick','Snare','Hat']; go(8+4); sm=M.sent.length; poll(4); at=1; bank(); poll(4); console.log('   told:', say(/^sx 5e/));
  console.log('back, and its undo does nothing'); undoes=false; go(126); undoes=true; drums=kept;
  console.log('back, with the MixConsole in front'); go(8+4); front=true; go(126); console.log('   open now:', open);
  console.log('back, with the Project window in front'); go(8+4); front=false; go(126); console.log('   open now:', open); front=false; go(8+4); console.log('and the next time'); front=false; go(126);
  console.log('back, with the MixConsole closed meanwhile'); go(8+4); open=front=false; go(126); console.log('   open now:', open);
  for (bridge of ['no','']) { console.log(bridge?'back, and the bridge can\'t tell: the Project window in front, the MixConsole, neither open':'the same, and the bridge says nothing'); go(8+4); front=false; go(126); go(8+4); front=true; go(126); go(8+4); open=front=false; go(126); } bridge='yes';
  console.log('with the MixConsole closed'); open=false; go(8+4); console.log('   open now:', open);
  console.log('shown again in Cubase itself, by another view'); poll(4); sm=M.sent.length; show(vis=all.slice(1)); poll(3); console.log('   told:', say(/^sx 5e/)); show(vis=all);
  console.log('nothing is spilled: nothing to do'); go(126);
  console.log('what the Project window shows is', project?'CHANGED '+project:'as it was');
  { M.DA.getObjectTypeName=()=>'VCAChannel'; const T=()=>{ const o=M.sent.slice(sm).filter(m=>m[4]===0x60&&m[5]===8).map(m=>m.slice(6,-1).map(c=>String.fromCharCode(c)).join('')); sm=M.sent.length; return o.join(', ')||'-'; };
    M.DA.getMixerChannelIndex=()=>-1; title[0](M.ad,M.am,'A VCA'); sm=M.sent.length; msg(0x1C,0,1,1); console.log('a VCA ->', T()); title[0](M.ad,M.am,'B VCA'); msg(0x1C,0,1,0); console.log('another VCA in its place is told as one too ->', T()); msg(0x1C,0,0,0); }
  console.log('Cubase never does it'); show(vis=all); const real=show; open=true; M.pressed.length=0; did=[]; sm=M.sent.length; msg(0x2F,4); for (let k=0;k<300;k++) { front3(); msg(0x37,0,0x7C); did.push(...M.pressed.splice(0).map(c=>c.split(' / ')[1])); } console.log('   Cubase was asked:', did.join(', '), '| told:', say(/^sx 5e/));
};
