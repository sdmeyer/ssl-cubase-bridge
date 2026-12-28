// Cubase moves the banks when channels are hidden but says nothing until something else happens (183_visibility.js).
// Here: a console whose places hold other channels at once, while titles, colors and values come only after a parameter
// is written, as Cubase 16 does. Spill and back, with the Mixer page open.
module.exports=function(M){
  const RealDate=Date; let clock=RealDate.now(); global.Date=class extends RealDate { constructor(...a){ if(a.length) super(...a); else super(clock); } static now(){ return clock; } };      // 35 ms a call-back
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  const mk=(name,type,ins,mute)=>{ const id=1000+Object.keys(all).length; all[id]={ id, name, type, ins, v:{4013:0,4014:0,4000:0,1025:0.75,1027:mute||0,1028:0} }; return id; };
  const all={}, order=[['Main','GroupChannel',0],['Vox','AudioChannel',1,1],['Guitar','AudioChannel',1],['Bass','AudioChannel',1],['Piano','AudioChannel',1],['A','AudioChannel',1],['B','AudioChannel',1],['Band VCA','VCAChannel',0],['Track 1','AudioChannel',0],['Reeds','GroupChannel',1]].map(x=>mk(...x));
  const id=n=>order.find(o=>all[o].name===n); let vis=order.slice(), was=null, at=0, told=[], followsNudge=true;
  let lag=false, tells=true, wakes=()=>true;      // lag: the banks stay until Cubase is woken; tells: it says which channels it shows
  M.daFor=(n,path)=>{ const at0=()=>lag?told:vis, here=()=>n<0?id('Vox'):n<8?at0()[at+n]:at0()[n-8];
    if (/mMixConsole$/.test(path)) return { activate(){}, getBaseObjectID:()=>1, getNumberOfChildObjects:()=>order.length, getChildObjectID:(am,o,k)=>order[k], isMixerChannelVisible:(am,o)=>{ if (!tells) throw new Error('no such function'); return vis.indexOf(o)>=0; } };
    return Object.assign(Object.create(M.DA),{ getBaseObjectID:()=>here()||-1, getObjectTitle:(am,o)=>all[o]?all[o].name:M.O[o].title, getObjectTypeName:(am,o)=>all[o]?all[o].type:'', getMixerChannelIndex:(am,o)=>order.indexOf(o)+1, getObjectColor:(am,o)=>[(o-1000)/10,0,0,1],
      getNumberOfChildObjects:(am,o)=>all[o]?0:M.DA.getNumberOfChildObjects(am,o), getNumberOfParameters:(am,o)=>all[o]?0:M.DA.getNumberOfParameters(am,o),
      getParameterProcessValue:(am,o,t)=>all[o]?all[o].v[t]||0:M.DA.getParameterProcessValue(am,o,t), getParameterDisplayValue:(am,o,t)=>all[o]?'-3.0':'',
      setParameterProcessValue:(am,o,t,v)=>{ if(!all[o]) return; wrote.push(all[o].name+' '+t+'='+v); all[o].v[t]=v; if(t===4013&&followsNudge&&wakes('write')) say(); } }); };
  const get0=M.DA.getParameterProcessValue, set0=M.DA.setParameterProcessValue;      // the selected track's own access, made as the script loaded
  M.DA.getParameterProcessValue=(am,o,t)=>t===4013?0:get0(am,o,t); M.DA.setParameterProcessValue=(am,o,t,v)=>{ if(t!==4013) return set0(am,o,t,v); wrote.push('the selected track '+t+'='+v); if(followsNudge&&wakes('write')) say(); };
  const wrote=[], uf8=H(/chTitle\[i\] !== String/), title=H(/mixTitle\[i\] = String\(title/), col=H(/isActive \? mixTitle/);
  const say=()=>{ told=vis.slice(); for(let n=0;n<8;n++) uf8[n](M.ad,M.am,vis[at+n]?all[vis[at+n]].name:''); for(let n=0;n<48;n++){ const o=vis[n]; title[n](M.ad,M.am,o?all[o].name:''); col[n](M.ad,M.am,o?(o-1000)/10:0,0,0,1,!!o); } };
  const msg=(...b)=>{ if (b[0]===0x37&&b[2]===0x7C) clock+=35; return M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,...b,0xF7]); };
  const cubase=()=>{ for(const c of M.pressed.splice(0)){ if(/ShowConnected/.test(c)){ was=vis; vis=['Main','A','B','Band VCA','Reeds'].map(id); } if(/OrganizerUndo/.test(c)&&was){ vis=was; was=null; } } M.acted.splice(0); };
  // what the bridge knows: the last name, number and type, CUT of each place
  const names={}, types={}, cuts={}; let read=0;
  const page=()=>{ for(;read<M.sent.length;read++){ const m=M.sent[read]; if(m[0]!==0xF0||m[5]<8) continue; const s=m[5]-8, t=x=>x.map(c=>String.fromCharCode(c)).join(''); if(m[4]===0x5F) names[s]=m[9]?t(m.slice(10,-1)):''; if(m[4]===0x60) types[s]=t(m.slice(6,-1)); if(m[4]===0x50&&m[6]===10) cuts[s]=m[7]>63; }
    return Object.keys(names).filter(s=>names[s]).map(s=>names[s]+' ('+types[s]+(cuts[s]?', cut':'')+')').join(', '); };
  H(/states arriving at start-up/)[0](M.ad,M.am); say(); msg(0x1C,0,1,1,0,20); msg(0x14,0); console.log('all ->', page());
  const turn=(...b)=>{ let sm=M.sent.length; msg(0x2F,...b); cubase(); let n=0, asked=false; for(;n<40&&!M.sent.slice(sm).some(m=>m[4]===0x5E&&m[6]!==3);n++){ if (!asked&&M.sent.slice(sm).some(m=>m[4]===0x5E)) { asked=true; msg(0x2F,124); cubase(); } msg(0x37,0,0x7C); cubase(); } msg(0x14,0); console.log('  told after', n, 'looks:', M.sent.slice(sm).filter(m=>m[4]===0x5E).map(m=>m[6]+' '+m.slice(7,-1).map(c=>String.fromCharCode(c)).join('')).join('; ')); console.log('  the page:', page()); };
  console.log('spill the VCA'); turn(8+7); console.log('  Cubase caught up:', told.length===vis.length, '| written:', wrote.splice(0).join(', '));
  console.log('back'); turn(126);
  console.log('a view chosen in the MixConsole itself'); vis=['Main','Guitar','Reeds'].map(id); msg(0x14,0); msg(0x14,0); console.log('  the page:', page(), '| the UF8 knows:', M.sent.filter(m=>m[4]===0x39).slice(-8).map(m=>m.slice(6,-1).map(c=>String.fromCharCode(c)).join('')||'-').slice(0,3).join(', '));
  // the banks stay where they are until something wakes them, as after an undo in the MixConsole
  const asked2=[]; const spillIt=(what,...b)=>{ let sm=M.sent.length, n=0, fronted=false, refocused=0; asked2.length=0; msg(0x2F,...b);
    for(;n<200;n++){ for(const c of M.pressed.splice(0)){ asked2.push(c.split(' / ')[1]); if(/ShowConnected/.test(c)){ was=vis; vis=['Main','A','B','Band VCA','Reeds'].map(id); } if(/OrganizerUndo/.test(c)&&was){ vis=was; was=null; } if(/ShowAll$/.test(c)) vis=order.slice(); } if (M.acted.splice(0).length&&wakes('bank')) say();
      const m=M.sent.slice(sm).filter(m=>m[4]===0x5E).map(m=>m[6]); if(m.some(x=>x<3)) break; if(m.indexOf(3)>=0&&!fronted){ fronted=true; if(wakes('focus')) say(); msg(0x2F,124); } if(m.filter(x=>x===4).length>refocused){ refocused++; if(wakes('focus')) say(); } msg(0x37,0,0x7C); }
    console.log('  '+what+':', M.sent.slice(sm).filter(m=>m[4]===0x5E&&m[6]<3).map(m=>m[6]).join(), 'after', n, 'looks | Cubase was asked:', asked2.join(', '), refocused?'| a new focus':'', '| the page:', page().split(', ').filter(x=>x!=='cut)').length); };
  for (const [t,k,w] of [['they follow a value written again',true,x=>x==='write'],['the same, and Cubase cannot say what it shows',false,x=>x==='write'],['only a bank step',true,x=>x==='bank'],['only a new focus',true,x=>x==='focus'],['only a new focus, and Cubase cannot say',false,x=>x==='focus'],['nothing does',true,()=>false]]) {
    lag=false; vis=order.slice(); was=null; say(); msg(0x14,0); msg(0x14,0); msg(0x14,0); M.pressed.length=M.acted.length=0; lag=true; tells=k; wakes=w; console.log('banks that lag: '+t); spillIt('spill',8+7); spillIt('back',126); }
  lag=false; tells=true; wakes=()=>true; vis=['Main','Guitar','Reeds'].map(id); say(); msg(0x14,0);
  { const sm=M.sent.length; msg(0x7D); console.log('errors caught:', M.sent.slice(sm).filter(m=>m[4]===0x7D).map(m=>m.slice(6,-1).map(c=>String.fromCharCode(c)).join('')).join('; ')||'-'); }
  followsNudge=false; vis=order.slice(0,4); wrote.length=0; for(let n=0;n<8;n++) msg(0x14,0); console.log('one that never catches up ->', page(), '| nudged', wrote.length, 'times');
  msg(0x1F,9,0,64,0); msg(0x1F,9,10,0,0); console.log('  its fader and CUT go to the channel shown:', wrote.slice(-2).join(', '));
};
