module.exports=function(M){
  const keyH=M.handlers.filter(h=>/onKey\[id\]/.test(String(h[1]))).map(h=>h[1]);
  const G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1','Send 2','Send 3','Send 4','Send 5','Send 6','Send 7','Send 8','Plugin','Channel','Page Left','Page Right','Flip','Auto Off','Read','Write','Trim','Latch','Touch','V-Pot','Soft 1','Soft 2','Soft 3','Soft 4','Soft 5','Pan'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  const sx=(...d)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,...d,0xF7]);
  const out=(from,re)=>M.sent.slice(from).map(M.dec).filter(s=>!re||re.test(s));
  console.log('command bindings:', M.cmds.join(' | '));
  let n=M.sent.length; press('Plugin'); console.log('PLUG-IN -> lamps:', out(n,/^sx 7 (4[89a-f]|50) /).join(' ; '));
  n=M.sent.length; M.log.length=0; press('Send 1'); console.log('slot 1 (1176): writes', JSON.stringify(M.log), '| to bridge:', out(n,/^sx 3[01] /).join(' ; '));
  n=M.sent.length; M.log.length=0; press('Send 3'); console.log('slot 3 (VintageVerb): writes', JSON.stringify(M.log), '| to bridge:', out(n,/^sx 3[01] /).join(' ; '));
  console.log('   strips:', out(n,/^sx (1|3) [0-7] /).join(' ; '));
  n=M.sent.length; M.log.length=0; sx(0x10,2,64+2); console.log('V-Pot 3 +2 ->', JSON.stringify(M.log), out(n).join(' ; '));
  n=M.sent.length; sx(0x13,0,1); M.log.length=0; press('Send 2'); sx(0x13,0,0); console.log('SHIFT+slot 2 ->', JSON.stringify(M.log), '| lamps', out(n,/^sx 7 4[89] /).join(' ; '));
  n=M.sent.length; M.log.length=0; press('Send 3'); console.log('slot 3 again (close) ->', JSON.stringify(M.log), out(n,/^sx (30|1 0) /).join(' ; '));
  n=M.sent.length; M.log.length=0; press('Auto Off'); console.log('OFF ->', JSON.stringify(M.log));
  n=M.sent.length; press('Plugin'); console.log('PLUG-IN off -> lamps', out(n,/^sx 7 (4[89]|50) /).join(' ; '));
};
