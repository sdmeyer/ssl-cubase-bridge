module.exports=function(M){
  const iv=M.handlers.filter(h=>/instIsOpen = open/.test(String(h[1])))[0][1];
  const pageAct=M.handlers.filter(h=>/states arriving at start-up/.test(String(h[1])))[0][1];
  const wait=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
  let mark=M.spv.length; const writes=()=>{ const w=M.spv.slice(mark).filter(([t])=>t.mOnProcessValueChange!==iv).map(([t,v])=>'cmd='+v); mark=M.spv.length; return w.join(' ')||'-'; };
  const settle=()=>{ const out=[]; for(let k=0;k<4;k++){ const t=M.sent.filter(m=>m[4]===0x37).pop(); if(!t||t.done) break; t.done=1; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x37,0,t[6],0xF7]); out.push('step'+(k+1)+': '+writes()); } return out.join(' | ')||'(no follow)'; };
  const sel=i=>{ M.select(i); return 'during selection: ['+writes()+'] then '+settle(); };
  pageAct(M.ad,M.am); { const kh=M.handlers.filter(h=>/onKey\[id\]/.test(String(h[1]))).map(h=>h[1]); kh[40+16](M.ad,1); kh[40+16](M.ad,0); }   // CHANNEL on (off by default)
  M.select(0); settle(); wait(1600); iv(M.ad,0); writes();
  console.log('LAYER 1, nothing open, select B ->', sel(1));
  wait(1300); iv(M.ad,1); console.log('instrument opened by hand on B');
  console.log('select C ->', sel(2)); iv(M.ad,1); wait(1300);
  iv(M.ad,0); console.log('closed by hand; select A ->', sel(0));
};
