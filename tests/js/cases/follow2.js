module.exports=function(M){
  const keyH=M.handlers.filter(h=>/onKey\[id\]/.test(String(h[1]))).map(h=>h[1]);
  // slot 1 of track A opened with the mouse
  const ins=M.O[M.bases[0]].kids[0], slot1=M.O[ins].kids[0];
  M.log.length=0; M.DA.setParameterProcessValue(M.am,slot1,4101,1);
  console.log('mouse opens A slot 1 ->', JSON.stringify(M.log));
  M.log.length=0; M.select(1); console.log('select B ->', JSON.stringify(M.log.filter(l=>l[1]==='Edit')));
};
