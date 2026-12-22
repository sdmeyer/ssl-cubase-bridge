module.exports=function(M){
  const subs=M.handlers.filter(h=>/makeSubPage\(\)\.mOnActivate$/.test(h[0]));
  console.log('first V-Pot page handler sets:', /flipOn = false/.test(String(subs.find(h=>/vpotMode = mode.name/.test(String(h[1])))[1])) ? 'Pan (flip off)' : '?');
  console.log('Soft key bindings left:', M.cmds.filter(c=>/Cycle|Metronome/.test(c)).length);
  console.log('Soft lamps sent:', M.sent.map(M.dec).filter(s=>/^sx 7 6[9a-d] /.test(s)).length);
};
