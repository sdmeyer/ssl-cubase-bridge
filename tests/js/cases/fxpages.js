// The selected plug-in's UC1 map on the V-Pots, in pages: opening a channel strip's window
// (slot 1, SSL Native Channel Strip 2), the keys above the strips pick the page; SHIFT +
// PLUGIN shows it without the window.
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  const keyH=H(/onKey\[id\]/), pageAct=H(/states arriving at start-up/)[0];
  const G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1','Send 2','Send 3','Send 4','Send 5','Send 6','Send 7','Send 8','Plugin'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  pageAct(M.ad,M.am);
  let sm=M.sent.length; const sx=re=>{ const o=M.sent.slice(sm).map(M.dec).filter(x=>re.test(x)); sm=M.sent.length; return o.join(' ; ')||'-'; };
  press('Send 1');
  console.log('open slot 1 ->', sx(/^sx 30 |^sx 24 [0-3] |^sx 1 [01] /));
  keyH[5](M.ad,1); console.log('key 2: page 2 ->', sx(/^sx 1 [0-2] |^sx 7 1[89] /));
  M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x10,0,64+3,0xF7]); console.log('turn V-Pot 1 ->', sx(/^sx [36] 0 /));
  keyH[20](M.ad,1); console.log('key 5 (no page) ->', sx(/./));
  press('Send 1'); console.log('close slot 1 ->', sx(/^sx 30 |^sx 24 0 /));
  const shift=on=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x13,0,on?1:0,0xF7]);
  shift(true); press('Plugin'); shift(false); console.log('SHIFT + PLUGIN ->', sx(/^sx 30 |^sx 24 0 /), '| plugin mode still', sx(/^sx 7 50 /));
  shift(true); press('Plugin'); shift(false); console.log('again ->', sx(/^sx 30 /));
};
