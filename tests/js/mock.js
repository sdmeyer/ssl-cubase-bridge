// Mock midiremote_api_v1 + direct access, plug-ins taken from the real scans.
// usage: node mock.js <script.js> <case> <tracks: plug-in names, comma-separated; tracks separated by ;>
const Module=require('module'), fs=require('fs');
const sent=[], handlers=[]; let onSysex=null, LOADING=true;
const channels=[];                              // the mixer bank channels, as the script makes them
const cmds=[], cmdOf=new Map(), pressed=[], actOf=new Map(), acted=[];
function proxy(path){
  const fn=function(){};
  return new Proxy(fn,{
    get(t,k,recv){ if(typeof k==='string' && /^mOn[A-Z]/.test(k) && k!=='mOnSysex' && !(k in t)) throw new Error('DukValue is uninitialized (read back '+k+')');
      if(k==='sendMidi') return (ad,msg)=>sent.push(msg.slice());
      if(k==='setProcessValue') return (ad,v)=>{spv.push([t,v]); if(v>0.5&&cmdOf.has(recv)) pressed.push(cmdOf.get(recv)); if(v>0.5&&actOf.has(recv)) acted.push(actOf.get(recv));};
      if(k==='makeCommandBinding') return (sv,c,n)=>{cmds.push(c+' / '+n); cmdOf.set(sv,c+' / '+n); return proxy('cmd')};
      if(k==='makeActionBinding') return (sv,a)=>{actOf.set(sv,String(a).split('.').pop()); return proxy('act')};
      if(k===Symbol.toPrimitive) return ()=>path; if(k in t) return t[k];
      if(k==='makeDirectAccess') return ch=>{ if(LOADING) throw new Error('makeDirectAccess at load'); return module.exports.daFor&&module.exports.daFor(channels.indexOf(ch),String(ch))||DA };
      if(k==='getNumberOfSendSlots') return ()=>/8$/.test(process.argv[3])&&/^sendbank/.test(process.argv[3])?8:16;     // Cubase 15 in sendbank8
      if(k==='makeMixerBankChannel') return ()=>{ const c=proxy(path+'.makeMixerBankChannel()'); channels.push(c); return c };
      return t[k]=proxy(path+'.'+String(k)); },
    set(t,k,v){ if(k==='mOnSysex') onSysex=v; else if(typeof v==='function' && /^mOn/.test(k)) handlers.push([path+'.'+k,v]); t[k]=v; return true; },
    apply(){ return proxy(path+'()'); }
  });
}
const SC=JSON.parse(fs.readFileSync(require('path').join(__dirname,'..','fixtures','plugins.json'),'utf8'));
const O={}; let nid=1;
function obj(title,params,kids){ const id=nid++; O[id]={title,params,kids:kids||[]}; return id; }
function mkp(title,tag,v,disp,stepped){ return {title,tag:+tag,v:+v||0,disp0:disp,stepped}; }
const tracks=process.argv[4].split(';').map(t=>t.split(',').filter(x=>x));
function mkTrack(title,names){
  const slots=names.map((n,i)=>{ if(n==='-') return obj(String(i+1),[mkp('On',4098,1),mkp('Edit',4101,0),mkp('Bypass',4102,0),mkp('Effect Type',4125,0,'No Effect')]);
    const sc=SC[n]; const ps=sc.params.map(p=>mkp(p.title,p.tag,parseFloat(p.pv),p.disp,false));
    return obj(String(i+1),[mkp('On',4098,1),mkp('Edit',4101,0),mkp('Bypass',4102,0),mkp('Effect Type',4125,0,n)],[obj(n,ps)]); });
  for(let i=names.length;i<16;i++) slots.push(obj(String(i+1),[mkp('On',4098,1),mkp('Edit',4101,0),mkp('Bypass',4102,0),mkp('Effect Type',4125,0,'No Effect')]));
  return obj(title,[mkp('Volume',1025,0.7)],[obj('Inserts',[],slots)]);
}
const bases=tracks.map((t,i)=>mkTrack('Track '+String.fromCharCode(65+i),t)); let cur=0; const base=bases[0];
const log=[]; var spv=[];
function P(id,tag){ const p=O[id].params.find(p=>p.tag===tag); if(!p) throw new Error('no tag '+tag+' on '+O[id].title); return p; }
function disp(p){ if(p.show) return p.show(p.v); if(p.disp0!==undefined && [4125,4099,4101,4102].includes(p.tag)) return p.disp0;
  if(p.stepped) return 'step'+Math.round(p.v*4); if([4098,4101,4102].includes(p.tag)) return p.v>0.5?'On':'Off';
  return (p.v*100).toFixed(1); }
const DA={activate(){}, getBaseObjectID:()=>bases[cur], getNumberOfChildObjects:(am,id)=>O[id].kids.length,
 getChildObjectID:(am,id,i)=>O[id].kids[i], getObjectTitle:(am,id)=>bases.includes(id)?'':O[id].title,      // (which channel is in a place: a case says, with daFor)
 
 getNumberOfParameters:(am,id)=>O[id].params.length, getParameterTagByIndex:(am,id,i)=>O[id].params[i].tag,
 getParameterTitle:(am,id,tag)=>P(id,tag).title, getParameterProcessValue:(am,id,tag)=>P(id,tag).v,
 setParameterProcessValue:(am,id,tag,v)=>{const p=P(id,tag); p.v=p.stepped?Math.round(v*4)/4:v; log.push([O[id].title,p.title,+p.v.toFixed(3)]);
   if(DA.mOnParameterChange) DA.mOnParameterChange(ad,am,id,tag)},
 getParameterDisplayValue:(am,id,tag)=>disp(P(id,tag)), getParameterDisplayUnits:()=>'',
 getParameterDefaultProcessValue:(am,id,tag)=>{const p=P(id,tag); return p.def===undefined?0.5:p.def}, isParameterAutomatable:(am,id,tag)=>!P(id,tag).meter,
 getMixerChannelIndex:()=>4, getObjectUniqueName:(am,id)=>O[id].uid||('CID'+O[id].title.replace(/\W/g,'')+'-0')};
Module._load=(orig=>function(req,...r){ return req==='midiremote_api_v1'?proxy('api'):orig.call(this,req,...r); })(Module._load);
const state={}; const ad={getState:k=>state[k]===undefined?'':state[k], setState:(k,v)=>state[k]=v}; const am={};
require(process.argv[2]); LOADING=false;
for (const [p,h] of handlers) if(/mOnActivate$/.test(p) && /makePage\(\)\.mOnActivate$/.test(p)) h(ad,am);
for (const [p,h] of handlers) if(/TrackSelection.*TitleChange/.test(p)) h(ad,am,'Track A');
const dec=m=>m[0]===0xF0?('sx '+m.slice(4,-1).map((x,i)=>i>1&&x>=32&&x<127?String.fromCharCode(x):x.toString(16)).join(' ')):m.map(x=>x.toString(16)).join(' ');
// Cubase's "channel strip before the inserts" (a channel's own); absent until a case sets it, as on a Cubase without it
const stripPre=v=>{const ps=O[bases[cur]].params, p=ps.find(p=>p.tag===4120); if(p) p.v=v; else ps.push(mkp('channelStripsPreInserts',4120,v));};
// the channel's own pre-filter and strip (its EQ in slot 3), as Cubase lists them; added by the cases that need them
const cubeStrip=()=>{ const slot=(n,on,kids)=>obj(String(n),[mkp('On',4098,on),mkp('Bypass',4102,0),mkp('Effect Type',4125,0,n===3?'EQ':'Not Loaded')],kids);
  const pre=obj('Input Filter',[mkp('Bypass',4207,0)]), eq=obj('EQ',[mkp('Bypass',4204,0)]), s3=slot(3,1,[eq]);
  const strip=obj('Strip',[mkp('Bypass',4096,0)],[slot(1,0),slot(2,0),s3,slot(4,0)]);
  O[bases[cur]].kids.push(pre,strip); return {pre,strip,eq,slot:s3,comp:O[strip].kids[1]}; };
// the channel's sends as Cubase 16 lists them: sixteen slots, each with its bus under Out; none: "No Bus", 0
const sends=names=>{ const slots=[...Array(16).keys()].map(n=>obj(names[n]?(n+1)+'- '+names[n]:String(n+1),[mkp('On',4096,0),mkp('Level',4097,0.7482),mkp('Pre',4098,0),mkp('Out',4099,names[n]?60+n:0,names[n]||'No Bus')]));
  O[bases[cur]].kids.push(obj('Sends',[mkp('Bypass',4096,0),mkp('Reset Section',4099,0)],slots)); return slots; };
// a module loaded in slot n (1 gate, 2 compressor) of that strip
const cubeModule=(c,n,name,titles)=>{ const s=O[c.strip].kids[n-1], ob=obj(name,titles.map((t,i)=>mkp(t,100+i,0.5))); O[s].params.find(p=>p.tag===4125).disp0=name; O[s].params.find(p=>p.tag===4098).v=1; O[s].kids=[ob]; return {slot:s,obj:ob}; };
module.exports={cubeModule,mkp,setCur:i=>{cur=i;},sends,stripPre,cubeStrip,pressed,acted,spv,select:i=>{cur=i;for(const [p,h] of handlers) if(/TrackSelection.*TitleChange/.test(p)) h(ad,am,'Track '+String.fromCharCode(65+i));},sent,handlers,onSysex:()=>onSysex,ad,am,log,dec,cmds,O,DA,bases,am};
const run=process.argv[3]; const T=require(require('path').join(__dirname,'cases',run+'.js')); T(module.exports);
