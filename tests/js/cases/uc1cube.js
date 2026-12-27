// The app's Mixer opens the selected track's Cubase CS (28 1): the UC1's channel-strip knobs go to
// Cubase's own channel though the track has a strip plug-in, the bus compressor keeps its section;
// closed (28 0), or with nothing held, the plug-ins again.
module.exports=function(M){
  const sx=(...d)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x43,...d,0xF7]);
  let n=0; const since=re=>{ const o=M.sent.slice(n).map(M.dec).filter(s=>re.test(s)); n=M.sent.length; return o.join(' | ')||'-'; };
  const wrote=f=>{ const k=M.log.length; f(); return M.log.slice(k).map(l=>l.join(' ')).join(', ')||'nothing'; };
  console.log('start ->', since(/^sx (5|c) /));
  sx(0x28,1); console.log('Cubase CS open ->', since(/^sx (5|c) /));
  console.log('comp Thresh turned:', wrote(()=>sx(0x10,28,64+2)));
  console.log('bus comp Thresh turned:', wrote(()=>sx(0x10,18,64+2)));
  console.log('bus comp IN:', wrote(()=>sx(0x11,0x0C,1)), '| DYN IN:', wrote(()=>sx(0x11,0x16,1)));
  n=M.sent.length; sx(0x28,1); console.log('told again ->', since(/./));
  M.select(1); console.log('another track, still held ->', since(/^sx 5 /)); M.select(0); since(/./);
  sx(0x28,0); console.log('closed ->', since(/^sx (5|c) /));
  console.log('comp Thresh turned:', wrote(()=>sx(0x10,28,64+2)));
  sx(0x12,2); sx(0x28,1); sx(0x28,0); console.log('errors caught:', (()=>{ since(/./); sx(0x7D); return since(/^sx 7d /); })());
};
