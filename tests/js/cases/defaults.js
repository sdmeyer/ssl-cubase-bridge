module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  H(/states arriving at start-up/)[0](M.ad,M.am);
  const d=M.sent.map(M.dec);
  console.log('at start: PLUG-IN', d.filter(x=>/^sx 7 50 /.test(x)).pop(), '| CHANNEL', d.filter(x=>/^sx 7 51 /.test(x)).pop(),
              '| slot keys', d.filter(x=>/^sx 7 4[89] /.test(x)).length ? 'painted as slots' : 'none');
};
