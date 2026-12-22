module.exports=function(M){
  const types=['InputChannel','AudioChannel','GroupChannel','FXChannel','OutputChannel','AudioChannel','',''];
  const titleH=M.handlers.filter(h=>/chTitle\[i\] = String/.test(String(h[1]))).map(h=>h[1]);
  const ids=[];let k=0; M.DA.getBaseObjectID=()=>ids[k]; 
  M.DA.getObjectTypeName=(am,id)=>types[id-9000]; M.DA.getMixerChannelIndex=(am,id)=>id-9000;
  titleH.forEach((h,i)=>h(M.ad,M.am,i<6?'T'+i:''));
  // stripAccess returns the same DA for every strip: step k as stripNumbers walks the strips
  const orig=M.DA.getBaseObjectID; let calls=0; M.DA.getBaseObjectID=()=>9000+Math.floor(calls++/1);
  const n=M.sent.length; M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x14,0,0xF7]);
  console.log(M.sent.slice(n).map(M.dec).filter(s=>/^sx 3f/.test(s)));
};
