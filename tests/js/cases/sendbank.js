// CHANNEL turns the SEND keys into 9-16: inserts with PLUG-IN on, sends with it off (Cubase 16; sendbank8 is a Cubase with eight sends)
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]), keyH=H(/onKey\[id\]/);
  const G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1','Send 2','Send 3','Send 4','Send 5','Send 6','Send 7','Send 8','Plugin','Channel','Page Left','Page Right','Flip'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  let sm=0; const sx=re=>{ const o=M.sent.slice(sm).map(M.dec).filter(x=>re.test(x)); sm=M.sent.length; return o.join(' ; ')||'-'; };
  const lamps=()=>{ const o={}; for(const m of M.sent) if(m[4]===7&&m[5]>=0x48&&m[5]<=0x51) o[m[5]]=m[6]; return [...Array(8).keys()].map(n=>o[0x48+n]).join('')+' PLUG-IN '+o[0x50]+' CHANNEL '+JSON.stringify(M.sent.filter(m=>m[4]===7&&m[5]===0x51).pop().slice(6,-1)); };
  const step=(t,f)=>{ M.log.length=0; sm=M.sent.length; f(); console.log(t.padEnd(44), lamps(), JSON.stringify(M.log.filter(l=>l[1]==='Edit'||l[1]==='Bypass'))); };
  const subs=M.handlers.filter(h=>/makeSubPage\(\)\.mOnActivate$/.test(h[0])&&/sendView\(activeDevice\)/.test(String(h[1]))).map(h=>h[1]);
  console.log('V-Pot modes:', subs.length/2);
  H(/which build this is/)[0](M.ad,M.am);
  step('at start', ()=>{}); step('CHANNEL on: inserts 9-16', ()=>press('Channel'));
  step('SEND 2: insert 10', ()=>press('Send 2')); console.log('   the UC1 or V-Pots:', M.sent.map(M.dec).filter(s=>/^sx 31 /.test(s)).pop());
  step('SEND 3: insert 11, empty', ()=>press('Send 3'));
  step('another track: no window opens or closes', ()=>M.select(1)); M.select(0);
  step('CHANNEL off: inserts 1-8', ()=>press('Channel')); step('SEND 1: insert 1, 10 closes', ()=>press('Send 1'));
  step('PLUG-IN off: sends 1-8', ()=>press('Plugin')); step('SEND 2', ()=>{ press('Send 2'); subs[4](M.ad,M.am); });
  step('CHANNEL on: 9-16, still on send 2', ()=>press('Channel'));
  M.sends(['A','B','','','','','','','','Tenth']); const nameH=H(/chTitle\[i\] = String/)[0]; nameH(M.ad,M.am,'Kick');
  step('SEND 2: send 10', ()=>{ press('Send 2'); if(subs[20]) subs[20](M.ad,M.am); });
  console.log('   strip 1:', M.sent.map(M.dec).filter(s=>/^sx 1 0 /.test(s)).pop());
  sm=M.sent.length; press('Flip'); if(subs[21]) subs[21](M.ad,M.am); console.log('   FLIP, for the UF1:', sx(/^sx 38 /));
  step('CHANNEL off: 1-8, still on send 10', ()=>press('Channel'));
  console.log('log:', M.sent.filter(m=>m[4]===0x1A).map(m=>String.fromCharCode(...m.slice(6,-1))).join(' | ')||'-');
};
