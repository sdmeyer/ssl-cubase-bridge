// Where a strip comes from and goes, and its cue sends (0x57)
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  H(/states arriving at start-up/)[0](M.ad,M.am); const title=H(/mixTitle\[i\] = String\(title/);
  let sm=M.sent.length; const lines=re=>{ const o=M.sent.slice(sm).map(M.dec).filter(x=>re.test(x)); sm=M.sent.length; return o; };
  const msg=(cmd,s,a,b)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,cmd,s+8,a||0,b||0,0xF7]);
  const text=x=>x.split(' ').slice(4).join(' ').replace(/(.) /g,'$1').replace(/\s+$/,'');
  const base=M.O[M.bases[0]], P=(title,tag,v,disp0)=>({title,tag,v,disp0});
  base.params.push(P('Input',4101,29,'Mono In'),P('Output',4102,54,'MIX'));
  M.sends(['Hall']);
  title[0](M.ad,M.am,'Vocal');
  msg(0x1C,0,1,1); console.log('input, output, cues ->', lines(/^sx 57 8 /).map(text).join(' | '));
};
