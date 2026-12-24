module.exports=function(M){
  const keyH=M.handlers.filter(h=>/onKey\[id\]/.test(String(h[1]))).map(h=>h[1]);
  const G=['Layer 1','Layer 2','Layer 3','Quick 1','Quick 2','Quick 3','360','Send 1','Send 2','Send 3','Send 4','Send 5','Send 6','Send 7','Send 8','Plugin','Channel','Page Left','Page Right','Flip'];
  const press=name=>{ const h=keyH[40+G.indexOf(name)]; h(M.ad,1); h(M.ad,0); };
  const hs=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  const onEcho=hs(/sendOn\[i\] = v > 0.5/), preEcho=hs(/sendPre\[i\] = v > 0.5/), title=hs(/Cubase names the destination/), vdisp=hs(/sendLevel\[i\] = String/), sub=M.handlers.filter(h=>/makeSubPage\(\)\.mOnActivate$/.test(h[0])&&/sendView\(activeDevice\)/.test(String(h[1]))).map(h=>h[1]);
  console.log('handlers: on', onEcho.length, 'pre', preEcho.length, 'dest', title.length, 'vpot disp', vdisp.length, 'mode subs', sub.length);
  const low=from=>M.sent.slice(from).map(M.dec).filter(s=>/^sx (1|3) 0 /.test(s)).join(' ; ');
  // name track 0, then SEND 1 subpage activates (mock cannot switch subpages: call its handler)
  const nameH=M.handlers.filter(h=>/chTitle\[i\] = String/.test(String(h[1])))[0][1]; nameH(M.ad,M.am,'Kick');
  press('Plugin');                                            // SEND keys as sends (not insert slots)
  press('Send 1'); let n=M.sent.length; sub[2](M.ad);           // modes: Pan sub, Pan flip, Send1 sub ...
  console.log('SEND 1 mode (no dest yet) ->', low(n));
  n=M.sent.length; title[0](M.ad,M.am,'FX 1-Verb Long','Level'); console.log('dest title ->', low(n));
  n=M.sent.length; vdisp[0](M.ad,'-6.0',''); console.log('level -6 ->', low(n));
  n=M.sent.length; onEcho[0](M.ad,0); console.log('send off (host echo) ->', low(n));
  n=M.sent.length; onEcho[0](M.ad,1); preEcho[0](M.ad,1); console.log('on + pre ->', low(n));
  n=M.sent.length; sub[0](M.ad); console.log('back to PAN ->', low(n));
};
