// Plug-ins into insert slots from the app (195_plugin_manager.js): without a Plugin Manager the
// load says so; with one, Cubase's list comes over, a load calls trySetSlotPlugin with the slot
// object and the ID, and a remove empties the slot.
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  H(/states arriving at start-up/)[0](M.ad,M.am);
  const title=H(/mixTitle\[i\] = String\(title/); title[0](M.ad,M.am,'Vocal');
  let sm=M.sent.length; const sx=re=>{ const o=M.sent.slice(sm).map(M.dec).filter(x=>re.test(x)); sm=M.sent.length; return o.join('\n    ')||'-'; };
  const raw=(cmd,bytes)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,cmd].concat(bytes,[0xF7]));
  const T=t=>[...t].map(c=>c.charCodeAt(0));

  raw(0x25,[8,3].concat(T('ABCDEF0123456789ABCDEF0123456789')));
  console.log('load, no Plugin Manager ->', sx(/^sx 5a /));

  const calls=[];
  const entries=[{mPluginUID:'ABCDEF0123456789ABCDEF0123456789',mName:'Frequency',mVendor:'Steinberg Media Technologies',mSubCategories:'Fx|EQ'},
                 {mPluginUID:'56535448636C636861727269736F6E20',mName:'32Classic Channel Strip',mVendor:'Harrison',mSubCategories:'Fx|Channel Strip'}];
  M.DA.mPluginManager={
    getNumberOfPluginCollections:(am,s)=>{calls.push('count slot '+M.O[s].title); return 2},
    getIndexOfActivePluginCollection:()=>0, getIndexOfDefaultPluginCollection:()=>1,
    getPluginCollectionByIndex:(am,s,i)=>({mName:i?'Favourites':'All',mEntries:i?[entries[1]]:entries}),
    trySetSlotPlugin:(am,s,uid,flag)=>{calls.push('trySetSlotPlugin slot '+M.O[s].title+' '+JSON.stringify(uid)+' '+flag); return true}
  };
  raw(0x26,[8]);
  console.log('Cubase\'s list ->\n    '+sx(/^sx 5[bcd] /));
  raw(0x25,[8,3].concat(T('56535448636C636861727269736F6E20')));
  console.log('load into slot 3 ->', calls.slice(-1)[0], '|', sx(/^sx 5a /));
  raw(0x24,[8,4,1].concat(T('ABCDEF0123456789ABCDEF0123456789')));
  console.log('the old loading test (24) does nothing ->', calls.slice(-1)[0] === 'trySetSlotPlugin slot 3 "56535448636C636861727269736F6E20" true', sx(/./));
  raw(0x27,[8,1]);
  console.log('remove slot 1 ->', calls.slice(-1)[0], '|', M.log.slice(-1).map(x=>x.join(' ')).join(''), '|', sx(/^sx 5a /));
  raw(0x2E,[8,2]);
  const sc=M.sent.slice(sm).map(M.dec).filter(x=>/^sx 2[0-3] /.test(x)); sm=M.sent.length;
  console.log('scan slot 2 ->', sc.length, 'lines\n    '+sc[0]+'\n    '+sc[1].slice(0,160)+'\n    '+sc[sc.length-1]);
};
