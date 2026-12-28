// The app's Mixer: the order of a strip's filters, EQ and dynamics (SSL's four, and the side-chain), its input and
// output stages, and Cubase's own channel: IN, opened on every track and closed again.
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  H(/states arriving at start-up/)[0](M.ad,M.am); const title=H(/mixTitle\[i\] = String\(title/); title[0](M.ad,M.am,'Vocal'); title[1](M.ad,M.am,'Bass');
  const parts=M.cubeStrip();
  const msg=(cmd,s,a,b,c)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,cmd,s+8,a||0,b===undefined?0:b,c===undefined?0:c,0xF7]);
  const text=(cmd,s)=>{ const m=M.sent.filter(m=>m[0]===0xF0&&m[4]===cmd&&m[5]===(cmd===0x7D?0:s+8)).pop(); return m?m[6]+' '+m.slice(7,-1).map(x=>String.fromCharCode(x)).join(''):'-'; };
  const poll=()=>msg(0x1C,0,1), order=()=>{ poll(); return (text(0x56,0).match(/o~[^|]*/)||['none'])[0]; };
  const plug=n=>Object.keys(M.O).find(id=>M.O[id].title===n), P=(n,t)=>M.O[plug(n)].params.find(p=>p.title===t);
  poll(); console.log('4K G ->', text(0x56,0));
  const g='SSL 4K G'; const set=(fi,pre,fs,es)=>{ P(g,'Filters to Input').v=fi; P(g,'Dynamics Pre-EQ').v=pre; P(g,'Filters to S/C').v=fs; P(g,'EQ to S/C').v=es; return order(); };
  console.log('neither', set(0,0,0,0), '| filters to input', set(1,0,0,0), '| dynamics pre-EQ', set(0,1,0,0), '| both', set(1,1,0,0));
  console.log('filters in the side-chain', set(0,0,1,0), '| EQ too', set(0,0,1,1), '| EQ only, dynamics first', set(1,1,0,1)); set(0,0,0,0);
  const wrote=f=>{ const k=M.log.length; f(); return M.log.slice(k).map(l=>l.join(' ')).join(', ')||'nothing'; };
  console.log('Mic +10:', wrote(()=>msg(0x1E,0,48,64+10)), '| PRE:', wrote(()=>msg(0x1E,0,64+48,64)), '| filters IN:', wrote(()=>msg(0x1E,0,64+54,64)), '| Pad, not there:', wrote(()=>msg(0x1E,0,64+51,64)));
  msg(0x1D,0,2,0); console.log('Channel Strip 2 ->', text(0x56,0));
  const cube=s=>text(0x51,s).split('|')[0]+' shown '+text(0x52,s).split(' ')[0]+', behind '+(text(0x56,s).match(/p~(\d+)/)||[])[1];
  poll(); console.log('strip 1:', cube(0));
  msg(0x1D,0,0,2); console.log('open on every track:', cube(0), '/', cube(1)); title[2](M.ad,M.am,'New'); poll(); console.log('one that comes later:', cube(2));
  msg(0x1D,0,127,0); console.log('strip 1 closed:', cube(0), '/', cube(1)); msg(0x1D,0,0,3); console.log('closed on every track:', cube(0), '/', cube(1));
  const n=M.spv.length; console.log('IN pressed, nothing on:', wrote(()=>msg(0x1D,0,0,1)), '; bands on', M.spv.slice(n).filter(x=>x[1]===1).length); poll(); console.log('  ->', cube(0));
  console.log('IN again:', wrote(()=>msg(0x1D,0,0,1))); poll(); console.log('  ->', cube(0));
  M.O[parts.comp].params[0].v=1; const n2=M.spv.length; console.log('and on:', wrote(()=>msg(0x1D,0,0,1)), '; bands touched', M.spv.length-n2);
  M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x7D,0xF7]); console.log('errors caught:', text(0x7D,0));
};
