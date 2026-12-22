module.exports=function(M){
  const keyH=M.handlers.filter(h=>/onKey\[id\]/.test(String(h[1]))).map(h=>h[1]);
  const G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1','Send 2','Send 3','Send 4','Send 5','Send 6','Send 7','Send 8','Plugin'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  const out=(n,re)=>M.sent.slice(n).map(M.dec).filter(s=>re.test(s)).join(' ; ');
  console.log('start:', out(0,/^sx 35 /));
  press('Plugin');
  for (const [k,name] of [['Send 1','SSL 4K E (strip)'],['Send 2','1176 (comp)'],['Send 3','Pultec (EQ)'],['Send 4','VintageVerb']]) {
    const n=M.sent.length; M.log.length=0; press(k);
    console.log(name.padEnd(18),'->', out(n,/^sx (30|31|35) /), '| V-Pot 1-3:', out(n,/^sx 1 [0-2] /).replace(/sx 1 \d /g,''));
  }
  let n=M.sent.length; M.log.length=0; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x10,2,64+1,0xF7]); console.log('VintageVerb V-Pot 3 +1 ->', JSON.stringify(M.log));
  press('Send 2'); n=M.sent.length; M.log.length=0; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x10,2,64+1,0xF7]); console.log('1176 V-Pot 3 (Attack) clockwise ->', JSON.stringify(M.log), '(lower = slower)');
  n=M.sent.length; press('Send 2'); console.log('close 1176 ->', out(n,/^sx (30|35) /));
  n=M.sent.length; press('Layer 2'); console.log('LAYER 2 ->', out(n,/^sx 35 /));
  n=M.sent.length; press('Layer 1'); console.log('LAYER 1 ->', out(n,/^sx 35 /));
  const col=M.handlers.find(h=>/TrackSelection.*mOnColorChange/.test(h[0]));
  n=M.sent.length; col[1](M.ad,M.am,0.8,0.2,0.2,1,true); console.log('selected colour ->', out(n,/^sx 36 /));
};
