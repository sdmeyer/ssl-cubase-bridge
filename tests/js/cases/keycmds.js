// Your key commands (Keys page): which Cubase commands the UF8 script binds, and what a press
// of the keys you can change does, plain and with SHIFT (tests/py/test_surface_keys.py runs it
// on a script with commands written in; as built, the defaults).
module.exports=function(M){
  console.log('commands bound:', M.cmds.filter(c=>/Mixer|Undo|Redo|Save|Zoom|Disable|Cut|Copy|Stop|Paste|Delete/.test(c)).join(', '));
  const keyH=M.handlers.filter(h=>/onKey\[id\]/.test(String(h[1]))).map(h=>h[1]);
  const G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1','Send 2','Send 3','Send 4','Send 5','Send 6','Send 7','Send 8','Plugin','Channel','Page Left','Page Right','Flip','Auto Off','Read','Write','Trim','Latch','Touch','V-Pot','Soft 1','Soft 2','Soft 3','Soft 4','Soft 5','Pan','Fine','Norm','Rec','Auto','Nav','Nudge','Focus','Encoder Push','Bank Left','Bank Right','Zoom Up','Zoom Left','Zoom Center','Zoom Right','Zoom Down','Foot 1','Foot 2'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  const shift=on=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x13,0,on?1:0,0xF7]);
  ['Touch','Quick 2','Quick 3','Zoom Up','Foot 1'].forEach(k=>{
    M.pressed.length=0; press(k); const a=M.pressed.slice();
    shift(true); M.pressed.length=0; press(k); const b=M.pressed.slice(); shift(false);
    console.log(k+': press ->', a.join(' + ')||'-', '| shift ->', b.join(' + ')||'-');
  });
};
