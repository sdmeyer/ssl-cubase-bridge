module.exports=function(M){
  const t=M.handlers.filter(h=>/getByIndex\(\)\.mOnTitleChange/.test(h[0]))[0][1];
  const dv=M.handlers.filter(h=>/mOnDisplayValueChange/.test(h[0]));
  t(M.ad,M.am,'Diva','VCF1: Frequency'); const n=M.sent.length; dv[1][1](M.ad,'1.2k','Hz');
  console.log('UF1 QC 1 ->', M.sent.slice(n).map(M.dec).join(' '));
};
