// Your key commands (Keys page) on the UF1: the commands bound, and what a press of the keys
// you can change does, plain and with SHIFT (tests/py/test_surface_keys.py runs it on a script
// with commands written in; as built, the defaults).
module.exports=function(M){
  console.log('commands bound:', M.cmds.filter(c=>/Marker|Zone|Zoom|Nudge|Undo|Redo|Cut|Copy|Paste/.test(c)).join(', '));
  const keyH=M.handlers.filter(h=>/onPress\[name\]\(activeDevice\)/.test(String(h[1]))).map(h=>h[1]);
  const K=['Pot Push','V-Pot 1 Push','V-Pot 2 Push','V-Pot 3 Push','V-Pot 4 Push','Channel Push','Channel Soft','Soft 1','Soft 2','Soft 3','Soft 4','Solo','Cut','Sel','Mode','Bank Left','5-8','Bank Right','Left','360','Right','Scrub','Nav Up','Nav Left','Nav Centre','Nav Right','Nav Down','T Left','T Right','Cycle','Click','T 1','T 2','Shift','Flip','Master','Rewind','Forward','Stop','Play','Record','Foot 1','Foot 2'];
  const h=name=>keyH[K.indexOf(name)];
  const press=name=>{ h(name)(M.ad,1); h(name)(M.ad,0); };
  ['Left','T Right','T 1','Nav Up'].forEach(k=>{
    M.pressed.length=0; press(k); const a=M.pressed.slice();
    h('Shift')(M.ad,1); M.pressed.length=0; press(k); const b=M.pressed.slice(); h('Shift')(M.ad,0);
    console.log(k+': press ->', a.join(' + ')||'-', '| shift ->', b.join(' + ')||'-');
  });
  const lamps=M.sent.map(M.dec).filter(s=>/^sx c 34 /.test(s));
  console.log('key 1 lamp, last:', lamps[lamps.length-1]);
};
