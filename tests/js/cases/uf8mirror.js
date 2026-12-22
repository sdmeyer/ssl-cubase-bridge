module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  const titleH=H(/chTitle\[i\] = String/), pushH=H(/setWidthMode\(activeDevice, i, !widthMode\[i\], false\)/), selH=H(/stripSel\[i\] = v/), selTitle=H(/var changed = title !== selName/)[0];
  const base=M.bases[0];
  M.O[9998]={title:'Standard Panner',params:[{title:'Pan Left-Right',tag:4201,v:0},{title:'Pan Left-Right2',tag:4204,v:1},{title:'StereoMode',tag:4302,v:0.5}],kids:[]};
  M.O[base].kids.push(9998);
  const od=M.DA.getParameterDisplayValue; M.DA.getParameterDisplayValue=(am,id,tag)=>id===9998&&tag===4302?'Stereo Combined Panner':od(am,id,tag);
  const sx=(...d)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,...d,0xF7]);
  const show=n=>M.sent.slice(n).map(M.dec).filter(s=>/^sx (3d|3 0|6 0|3e 0) /.test(s)).map(s=>s.replace(/ (?=\S( |$))/g,''));
  titleH.forEach((h,i)=>h(M.ad,M.am,i<2?'Keys '+i:'')); selH.forEach((h,k)=>h(M.ad,k===0?1:0)); selTitle(M.ad,M.am,'Keys 0');
  let n=M.sent.length; sx(0x14,0); console.log('full width ->', show(n));
  M.O[9998].params[0].v=0.2; M.O[9998].params[1].v=0.6; n=M.sent.length; sx(0x14,0); console.log('narrower, off centre ->', show(n));
  n=M.sent.length; pushH[0](M.ad,1); console.log('push on the selected strip ->', show(n), M.sent.slice(n).filter(m=>m[4]===6).map(m=>m.slice(4,8)));
  n=M.sent.length; sx(0x17,0,0); console.log('UF1 pot push (width off) ->', show(n));
  n=M.sent.length; selTitle(M.ad,M.am,'Keys 1'); console.log('select the other strip ->', show(n));
};
