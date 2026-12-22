module.exports=function(M){
  const keyH=M.handlers.filter(h=>/onKey\[id\]/.test(String(h[1]))).map(h=>h[1]);
  const G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1','Send 2','Send 3','Send 4','Send 5','Send 6','Send 7','Send 8','Plugin','Channel','Page Left','Page Right','Flip','Auto Off','Read','Write','Trim','Latch','Touch','V-Pot','Soft 1','Soft 2','Soft 3','Soft 4','Soft 5','Pan','Fine','Norm','Rec','Auto','Nav','Nudge','Focus','Encoder Push','Bank Left','Bank Right','Zoom Up','Zoom Left','Zoom Center','Zoom Right','Zoom Down'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  // give track B an instrument (Retrologue-like) as a child of its channel
  let id=Math.max(...Object.keys(M.O).map(Number))+1;
  M.O[id]={title:'Retrologue',uid:'ABCDEF0123456789ABCDEF0123456789-0',kids:[],params:['Volume','Cutoff','Resonance','Filter Env Amount','Amp Attack','Amp Decay','Amp Sustain','Amp Release','Osc 1 Shape'].map((t,i)=>({title:t,tag:5000+i,v:0.5}))};
  M.O[M.bases[1]].kids.push(id);
  const lamps=M.sent.map(M.dec).filter(s=>/^sx 7 /.test(s));
  console.log('static lamps sent:', lamps.length, '| Touch:', lamps.filter(s=>/^sx 7 5d /.test(s)).pop(), '| Soft 4:', lamps.filter(s=>/^sx 7 6c /.test(s)).pop());
  let n=M.sent.length; press('Layer 2'); console.log('LAYER 2 on audio track A ->', M.sent.slice(n).map(M.dec).filter(s=>/^sx (30|1 [0-2]) /.test(s)).join(' ; ')||'(Quick Controls subpage)');
  n=M.sent.length; M.select(1); console.log('select B (instrument) ->', M.sent.slice(n).map(M.dec).filter(s=>/^sx (30|1 [0-7]) /.test(s)).join(' ; '));
  console.log('asks the bridge for its map ->', M.sent.slice(n).map(M.dec).filter(s=>/^sx 28 /.test(s)).join(' ; '));
  n=M.sent.length; M.log.length=0; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x10,0,64+3,0xF7]); console.log('V-Pot 1 +3, no map (V-Pots free) ->', JSON.stringify(M.log));
  M.log.length=0; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x18,0,0x00,0x30,0xF7]); console.log('fader 1 moved (worked-out page: Cutoff on the fader) ->', JSON.stringify(M.log));
  // the bridge's map: fader 1 Volume, V-Pot 1 Resonance, soft key 1 Osc 1 Shape
  const a=t=>[...t].map(c=>c.charCodeAt(0)), cid='ABCDEF0123456789ABCDEF0123456789';
  const sx=(c,b5,d)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,c,b5,...d,0xF7]);
  n=M.sent.length;
  sx(0x28,0,a(cid)); sx(0x2D,0,a('Tone'));
  sx(0x29,0,[0,0,...a('5000\tVol\tVolume')]); sx(0x29,0,[1,0,...a('5002\tReso\tResonance')]); sx(0x29,0,[2,0,...a('5008\tShape\tOsc 1 Shape')]);
  sx(0x2A,0,a(cid));
  console.log('map arrives ->', M.sent.slice(n).map(M.dec).filter(s=>/^sx (1 0|3 0|24 0|7 18|3c) /.test(s)).join(' ; '));
  M.log.length=0; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x10,0,64+3,0xF7]); console.log('V-Pot 1 +3 ->', JSON.stringify(M.log));
  M.log.length=0; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x18,0,0x00,0x30,0xF7]); console.log('fader 1 moved ->', JSON.stringify(M.log));
  for (let i=0;i<40;i++){ M.log.length=0; keyH[i](M.ad,1); keyH[i](M.ad,0); if (M.log.length) { console.log('soft key 1 ->', JSON.stringify(M.log)); break; } }
  n=M.sent.length; press('Flip'); console.log('FLIP on LAYER 2 ->', M.sent.slice(n).map(M.dec).join(' ; ')||'(nothing)');
  n=M.sent.length; press('Layer 1'); console.log('LAYER 1 ->', M.sent.slice(n).map(M.dec).filter(s=>/^sx 30 /.test(s)).join(' ; '));
  n=M.sent.length; press('Zoom Center'); press('Zoom Left'); console.log('centre then left (mock cannot switch subpage) ->', M.sent.slice(n).map(M.dec).join(' ; ')||'(zoom mode still active, nothing sent: OK)');
  const sub=M.handlers.filter(h=>/makeSubPage\(\)\.mOnActivate$/.test(h[0]) && /padZoomMode = false/.test(String(h[1])))[0][1];
  sub(M.ad,M.am); n=M.sent.length; press('Zoom Left'); press('Zoom Right'); console.log('navigate mode, left/right ->', M.sent.slice(n).map(M.dec).join(' ; '));
};
