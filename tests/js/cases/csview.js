// DAW Control, the channel-strip bank: one control of each track's channel strip across the
// V-Pots. Every strip here reads track A (SSL Native Channel Strip 2, Bus Compressor 2).
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  const keyH=H(/onKey\[id\]/), pageAct=H(/states arriving at start-up/)[0], title=H(/chTitle\[i\] !== String/);
  pageAct(M.ad,M.am);
  title[0](M.ad,M.am,'Vocal'); title[1](M.ad,M.am,'Bass');
  let sm=M.sent.length; const sx=re=>{ const o=M.sent.slice(sm).map(M.dec).filter(x=>re.test(x)); sm=M.sent.length; return o.join(' ; ')||'-'; };
  const msg=(cmd,a,b)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,cmd,0,a,b===undefined?0:b,0xF7]);
  msg(0x19,4,1);
  console.log('open: V-Pots the script drives ->', sx(/^sx 3b /), '| key labels ->', M.sent.map(M.dec).filter(x=>/^sx 24 [0-7] /.test(x)).slice(-8).map(x=>x.replace(/^sx 24 /,'')).join(' | '));
  console.log('strip 1 ->', M.sent.map(M.dec).filter(x=>/^sx 3 0 /.test(x)).slice(-1)[0], '| strip 3 (no track) ->', M.sent.map(M.dec).filter(x=>/^sx 3 2 /.test(x)).slice(-1)[0]||'-');
  sm=M.sent.length; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x10,0,64+5,0xF7]); console.log('turn strip 1 +5 ->', sx(/^sx [36] 0 /));
  keyH[5](M.ad,1); console.log('key 2: LPF ->', sx(/^sx 3 0 /));
  msg(0x1B,65); console.log('PAGE \u25b6 ->', sx(/^sx 24 0 |^sx 3 0 /));
  msg(0x1B,63); msg(0x1B,63); msg(0x1B,63); console.log('PAGE \u25c0 x3 -> Bus comp:', sx(/^sx 24 [01] |^sx 3 0 /));
  msg(0x19,0,0); console.log('bank off ->', sx(/^sx 3b /));
};
