module.exports=function(M){
  const titleH=M.handlers.filter(h=>/chTitle\[i\] = String/.test(String(h[1]))).map(h=>h[1]);
  const colH=M.handlers.filter(h=>/chRgb\[i\] = \[/.test(String(h[1]))).map(h=>h[1]);
  M.DA.getObjectTypeName=()=> 'InputChannel';
  titleH[0](M.ad,M.am,'Mic In'); colH[0](M.ad,M.am,0,0,0,1,false);
  const n=M.sent.length; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x14,0,0xF7]);
  console.log(M.sent.slice(n).map(M.dec).filter(s=>/^sx (2|3e|3f) 0/.test(s)));
};
