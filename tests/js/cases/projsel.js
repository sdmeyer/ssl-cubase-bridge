// v0.18.2: push the CHANNEL encoder (Track mode) -> the selected mixer channel's track is
// selected in the Project window (Sync Selection toggled on and off around a reselect).
// v0.19.2: on the AUTO key (SELECTION MODE) instead of the CHANNEL push.
// v0.19.1: the reselect steps to the neighbouring channel and back (Cubase ignores a deselect).
module.exports=function(M){
  const keyH=M.handlers.filter(h=>/onKey\[id\]/.test(String(h[1]))).map(h=>h[1]);
  const G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1','Send 2','Send 3','Send 4','Send 5','Send 6','Send 7','Send 8','Plugin','Channel','Page Left','Page Right','Flip','Auto Off','Read','Write','Trim','Latch','Touch','V-Pot','Soft 1','Soft 2','Soft 3','Soft 4','Soft 5','Pan','Fine','Norm','Rec','Auto','Nav','Nudge','Focus','Encoder Push','Bank Left','Bank Right','Zoom Up','Zoom Left','Zoom Center','Zoom Right','Zoom Down'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  const cb=t=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x37,0,t,0xF7]);
  const asks=n=>M.sent.slice(n).map(M.dec).filter(s=>/^sx 37 /.test(s)).join(' ; ')||'-';
  const logs=n=>M.sent.slice(n).filter(m=>m[4]===0x1A).map(m=>String.fromCharCode(...m.slice(6,-1))).join(' | ')||'-';
  console.log('sync command bound:', M.cmds.some(c=>/Sync Selection in Project Window and MixConsole/.test(c)));
  press('Channel');                                   // windows follow the selection
  M.select(1);
  const selH=M.handlers.filter(h=>/stripSel\[i\] = v > 0.5/.test(String(h[1]))).map(h=>h[1]);
  selH[1](M.ad,1);                                    // Cubase: strip 2's channel is selected
  console.log('strips reporting selection:', selH.length);
  let n=M.sent.length; M.log.length=0; press('Auto');
  console.log('AUTO -> asks', asks(n), '| log:', logs(n));
  n=M.sent.length; cb(0x70); console.log('call-back 1 (deselect) -> asks', asks(n), '| log:', logs(n));
  n=M.sent.length; cb(0x71); console.log('call-back 2 (select) -> asks', asks(n), '| log:', logs(n));
  n=M.sent.length; cb(0x72); console.log('call-back 3 (sync back off) -> asks', asks(n), '| log:', logs(n));
  n=M.sent.length; M.log.length=0; press('Encoder Push'); cb(0x70);
  console.log('CHANNEL push (Track mode) now -> asks', asks(n), '| log:', logs(n));
  // with channel names: the neighbour to the right, or to the left on the last strip
  const titleH=M.handlers.filter(h=>/chTitle\[i\] = String\(title/.test(String(h[1]))).map(h=>h[1]);
  console.log('strips reporting names:', titleH.length);
  ['Piano','Legend HZ','Winds','','','','',''].forEach((t,i)=>titleH[i]&&titleH[i](M.ad,null,t));
  n=M.sent.length; press('Auto'); console.log('named, strip 2, AUTO -> log:', logs(n)); n=M.sent.length; cb(0x70); console.log('  call-back 1 -> log:', logs(n));
  cb(0x71); cb(0x72);
  selH[1](M.ad,0); selH[2](M.ad,1);
  n=M.sent.length; press('Auto'); cb(0x70); console.log('named, strip 3 (strip 4 empty) -> log:', logs(n));
  cb(0x71); cb(0x72);
  M.log.length=0; press('Nav'); press('Encoder Push');
  console.log('push in NAV mode (back to track select, nothing else) ->', JSON.stringify(M.log));
};
