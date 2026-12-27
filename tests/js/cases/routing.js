// Where a strip comes from and goes (0x57), and the routing test (0x2F): it writes to the TEST track only, says which
// way of writing a bus worked and puts it back, or says that none does; the Control Room is only read
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  H(/states arriving at start-up/)[0](M.ad,M.am); const title=H(/chTitle\[i\] !== String/);
  let sm=M.sent.length; const lines=re=>{ const o=M.sent.slice(sm).map(M.dec).filter(x=>re.test(x)); sm=M.sent.length; return o; };
  const msg=(cmd,s,a,b)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,cmd,s,a||0,b||0,0xF7]);
  const text=x=>x.split(' ').slice(4).join(' ').replace(/(.) /g,'$1').replace(/\s+$/,'');
  const base=M.O[M.bases[0]], P=(title,tag,v,disp0)=>({title,tag,v,disp0});
  base.params.push(P('Input',4101,29,'Mono In'),P('Output',4102,54,'MIX'));
  M.sends(['Hall']);
  // two more channels in the MixConsole (the mock has one tree: they hang under the same object)
  for (const [n,id,bus] of [['Drums',901,'DRUMS'],['Bass',902,'BASS']]) { M.O[id]={title:n,params:[P('Input',4101,30,'Stereo In'),P('Output',4102,id-800,bus)],kids:[]}; base.kids.push(id); }
  title[0](M.ad,M.am,'Vocal');
  msg(0x1C,0,1,1); console.log('input, output, cues ->', lines(/^sx 57 0 /).map(text).join(' | '));
  const run=()=>{ sm=M.sent.length; msg(0x2F,0); for (let n=0;n<130;n++) msg(0x14,0); return lines(/^sx 59 0 1/).map(x=>'    '+text(x).slice(0,150)); };
  const mark=M.log.length;
  let o=run(); console.log('no TEST track: only read ->\n'+o.filter(x=>!/CONTROL ROOM|^ {6}/.test(x)).join('\n')+'\n    written: '+(M.log.length-mark));
  title[0](M.ad,M.am,'Test');
  o=run(); console.log('numbers and names both ignored ->\n'+o.filter(x=>/^ {4}output/.test(x)).join('\n'));
  const find=(id,tag)=>M.O[id].params.find(p=>p.tag===tag), real=M.DA.setParameterDisplayValue;
  M.DA.setParameterDisplayValue=(am,id,tag,t)=>{ const p=find(id,tag), v={DRUMS:101,BASS:102,MIX:54,Hall:60,'Stereo In':30,'Mono In':29}[t]; if (v) { p.v=v; p.disp0=t; } };
  find(M.bases[0],4102).v=54;
  o=run(); console.log('a Cubase that takes the name ->\n'+o.filter(x=>/^ {4}(output|send)/.test(x)).join('\n')); M.DA.setParameterDisplayValue=real;
};
