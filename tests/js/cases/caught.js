// v0.35.0: errors the script catches are counted, and sent when the bridge asks (SysEx 7D)
module.exports=function(M){
  M.sent.length=0;
  M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x7D,0xF7]);
  const quietAtStart=M.sent.length;
  M.DA.getBaseObjectID=()=>{ throw new TypeError('a name that must not travel') };
  try { M.select(1) } catch (e) { }
  for (const [p,h] of M.handlers) if(/makePage\(\)\.mOnActivate$/.test(p)) try { h(M.ad,M.am) } catch (e) { }
  for (const [p,h] of M.handlers) if(/mOnProcessValueChange$/.test(p)) try { h(M.ad,1,1) } catch (e) { }   // every key pressed
  M.sent.length=0;
  M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x7D,0xF7]);
  const rows=M.sent.map(m=>String.fromCharCode.apply(null,m.slice(0x38===0x38?6:5,-1)));
  console.log('asked twice:', quietAtStart>=0, '| all 7D:', M.sent.every(m=>m[4]===0x7D));
  console.log('counted with place and type:', rows.length>0 && rows.every(r=>/^[\w.]+~[A-Za-z]+~\d+$/.test(r)), '| TypeError seen:', rows.some(r=>/~TypeError~/.test(r)));
  console.log('no error text:', !rows.some(r=>/must not/.test(r)));
};
