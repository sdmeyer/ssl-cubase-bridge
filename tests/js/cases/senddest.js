// Where the sends go is read from the channel's own send slots: Cubase 16's title callback for a send level doesn't
// name the bus, so with that alone the app's Mixer said "No sends" for a track that has some
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  H(/states arriving at start-up/)[0](M.ad,M.am); H(/chTitle\[i\] !== String/)[0](M.ad,M.am,'Vocal'); H(/mixTitle\[i\] = String\(title/)[0](M.ad,M.am,'Vocal');
  let sm=M.sent.length; const sx=re=>{ const o=M.sent.slice(sm).map(M.dec).filter(x=>re.test(x)); sm=M.sent.length; return o.join('\n    ')||'-'; };
  const msg=(cmd,s,a,b)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,cmd,s,a||0,b||0,0xF7]);
  const poll=()=>{ for(let n=0;n<3;n++) msg(0x14,0); }, title=H(/Cubase names the destination/);
  const slots=M.sends(['Long Hall','','Short Room']);
  msg(0x1C,0,1,1); console.log('mixer opened ->\n    '+sx(/^sx 53 8 /));
  title[0](M.ad,M.am,'Vocal','Level'); msg(0x1C,0,1,0); console.log('a title that names no bus ->', sx(/^sx 53 8 /));
  const out=n=>M.O[slots[n]].params.find(p=>p.tag===4099);
  Object.assign(out(1),{v:77,disp0:'Slap'}); Object.assign(out(2),{v:0,disp0:'No Bus'});
  poll(); console.log('send 2 added, send 3 removed in Cubase ->\n    '+sx(/^sx 53 8 /));
  msg(0x1C,0,0,0); Object.assign(out(0),{v:78,disp0:'Hall'}); poll(); console.log('mixer closed ->', sx(/^sx 53 /));
  const keyH=H(/onKey\[id\]/), G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1','Send 2','Send 3','Send 4','Send 5','Send 6','Send 7','Send 8','Plugin'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  const sub=M.handlers.filter(h=>/makeSubPage\(\)\.mOnActivate$/.test(h[0])&&/sendView\(activeDevice\)/.test(String(h[1]))).map(h=>h[1]);
  press('Plugin'); press('Send 1'); sx(/./); sub[2](M.ad); console.log('the UF8 in SEND 1 ->', sx(/^sx 1 0 /));
};
