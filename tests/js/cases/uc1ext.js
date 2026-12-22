module.exports=function(M){
  const sx=(...d)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x43,...d,0xF7]);
  const grab=(n)=>M.sent.slice(n).filter(m=>m[0]===0xF0);
  function list(n){ const m=grab(n).find(m=>m[4]===0x30); if(!m) return null; const d=m.slice(5,-1); const out=[]; let i=1;
    for(let k=0;k<d[0];k++){ const kind=d[i], sl=d[i+1]; const sh=String.fromCharCode(...d.slice(i+2,i+2+sl)); i+=2+sl; const ll=d[i]; const lg=String.fromCharCode(...d.slice(i+1,i+1+ll)); i+=1+ll; out.push((kind?'['+kind+']':'')+sh); } return out; }
  const val=n=>grab(n).filter(m=>m[4]===0x31).map(m=>m[5]+': '+String.fromCharCode(...m.slice(8,-1))+' @'+(((m[6]<<7)|m[7])/16383).toFixed(3));
  const rt=n=>grab(n).filter(m=>m[4]===0x32).map(m=>m[5]+' 0x'+((m[6]<<7)|m[7]).toString(16)+' '+String.fromCharCode(...m.slice(8,-1)));
  const plug=n=>grab(n).filter(m=>m[4]===0x0C).map(m=>String.fromCharCode(...m.slice(5,-1)));
  for (let t=0;t<M.bases.length;t++){
    if(t) M.select(t);
    console.log('== track', t, 'cs plug-in:', plug(0).pop());
    let n=M.sent.length; sx(0x21); const L=list(n); console.log('  EXT list ('+(L?L.length:0)+'):', L&&L.join(', '));
    n=M.sent.length; sx(0x23,0); console.log('  value 0:', val(n));
    M.log.length=0; n=M.sent.length; sx(0x22,0,64+3,0); console.log('  item 0 +3:', val(n), JSON.stringify(M.log.slice(-1)));
    n=M.sent.length; sx(0x24,64); console.log('  routing now:', rt(n));
    M.log.length=0; n=M.sent.length; sx(0x24,64+1); console.log('  routing +1:', rt(n), JSON.stringify(M.log));
    n=M.sent.length; sx(0x24,64-2); console.log('  routing -2:', rt(n));
    M.log.length=0; sx(0x25,0); console.log('  360 key ->', JSON.stringify(M.log));
    M.sent.length=0;
  }
  console.log('transport commands bound:', M.cmds.filter(c=>/Nudge Cursor/.test(c)));
};
