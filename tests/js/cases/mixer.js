// The app's Mixer view: the strips' inserts, the shown insert's controls, picking a slot,
// turning a control, and the always-on values. Track A: Channel Strip 2 + Bus Compressor 2;
// track B: 4K G.
module.exports=function(M){
  const H=re=>M.handlers.filter(h=>re.test(String(h[1]))).map(h=>h[1]);
  const pageAct=H(/which build this is/)[0], title=H(/mixTitle\[i\] = String\(title/);
  pageAct(M.ad,M.am);
  title[0](M.ad,M.am,'Vocal'); title[1](M.ad,M.am,'Bass'); const slots=M.sends(['Hall','Plate']);
  let sm=M.sent.length; const sx=re=>{ const o=M.sent.slice(sm).map(M.dec).filter(x=>re.test(x)); sm=M.sent.length; return o.join('\n    ')||'-'; };
  const msg=(cmd,s,a,b,c)=>M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,cmd,s+8,a||0,b===undefined?0:b,c===undefined?0:c,0xF7]);
  const vol=H(/mixValue\(activeDevice, i, f, st\)/);
  console.log('value handlers wired:', vol.length);
  // the handlers of a channel: volume, its text, pan, its text, CUT, SOLO, SEL, read, write
  vol[0](M.ad,0.5); vol[1](M.ad,'-6.0'); console.log('volume of channel 1, page closed ->', sx(/^sx 50 /));
  msg(0x14,0); console.log('poll, mixer closed ->', sx(/^sx 5[1-4] /));
  msg(0x1C,0,1); { const o=M.sent.slice(sm).map(M.dec); console.log('mixer on, PLUGIN mode ->', o.filter(x=>/^sx 55 /.test(x)).join(' ')); }
  { const k=sm; console.log('its volume and name now ->', sx(/^sx (50 8 0|5f 8|60 8) /).replace(/\n */g,', ')); sm=0; }
  console.log('mixer on ->\n    '+sx(/^sx 5[1-4] [89] /));
  msg(0x1D,0,2,0); console.log('slot 2, a compressor: strip 1\'s BUS COMP, the rest as it was ->\n    '+sx(/^sx (5[1-4]|62) 8 /));
  { const keyH=H(/onKey\[id\]/); const send2=keyH[40+8]; vol[6](M.ad,1); msg(0x1D,0,1,0); sx(/./);
    send2(M.ad,1); send2(M.ad,0); console.log('UF8 opens slot 2 -> strip 1 shows', sx(/^sx 52 8 /).slice(0,40) || '-');
    send2(M.ad,1); send2(M.ad,0); msg(0x1D,0,2,0); sx(/./); }
  msg(0x1E,0,18,64+4); console.log('turn Thresh +4 ->', M.log.slice(-1).map(x=>x.join(' ')).join(''), '|', sx(/^sx 62 8 /).slice(0,80));
  msg(0x1D,0,2,1); console.log('bypass slot 2 ->', M.log.slice(-1).map(x=>x.join(' ')).join(''));
  msg(0x1D,0,0,0); console.log('strip 1 shows Cubase Channel ->', sx(/^sx 52 8 /).slice(0,60));
  { const n=M.spv.length; msg(0x1E,0,12,64+4); msg(0x1E,0,64+40,64);
    console.log('Cubase Channel: Pre Gain +4, polarity ->', M.spv.slice(n).map(x=>+x[1].toFixed(3)).join(' ')); }
  msg(0x1D,0,127,0); console.log('no slot asked for: the first plug-in ->', sx(/^sx 52 8 /).slice(0,12));
  // the pick goes with the track: strip 1 gets another track, then the first one back
  msg(0x1D,0,2,0); sx(/./); title[0](M.ad,M.am,'Keys'); msg(0x1C,0,1); console.log('another track on strip 1 ->', sx(/^sx 52 8 /).slice(0,12));
  title[0](M.ad,M.am,'Vocal'); msg(0x1C,0,1); console.log('Vocal back on strip 1 ->', sx(/^sx 52 8 /).slice(0,12));
  M.stripPre(1); msg(0x1C,0,1); console.log('strip before the inserts ->', sx(/^sx 51 8 /).slice(0,60)); M.stripPre(0);
  msg(0x1D,0,2,0); sx(/./);
  { const n=M.spv.length; msg(0x1F,0,11,127,127); msg(0x1F,0,10,0,0); msg(0x1F,0,60,127,127);
    console.log('solo on, cut off, field 60 ignored ->', M.spv.slice(n).map(x=>+x[1].toFixed(2)).join(' ')); }
  {  const n=M.log.length; msg(0x1F,0,2,64,0); msg(0x1F,0,13,127,127); msg(0x1F,0,22,127,127);
    console.log('send 1 level and on, send 2 before the fader ->', M.log.slice(n).map(x=>x.join(' ')).join(', '), '| told ->', sx(/^sx 50 /).replace(/\n */g,', '));
    M.O[slots[0]].params[1].v=0.25; msg(0x1C,0,1); console.log('send 1 turned in Cubase ->', sx(/^sx 50 /).replace(/\n */g,', ')); }
  { const n=M.spv.length; msg(0x1F,0,29,127,127); msg(0x1F,0,30,0,0); sx(/./); vol[7](M.ad,1); vol[4](M.ad,1); vol[6](M.ad,1);
    console.log('read on, write off ->', M.spv.slice(n).map(x=>+x[1].toFixed(2)).join(' '), '| Cubase says read, CUT, SEL ->', sx(/^sx 50 /).replace(/\n */g,', ')); }
  // more channels than the UF8 has: name and color, its levels in one message, and those in view first
  title[20](M.ad,M.am,'Channel 21'); console.log('channel 21 ->', sx(/^sx 5f /));
  { const col=H(/isActive \? mixTitle/)[20]; col(M.ad,M.am,1,0,0,1,false); console.log('hidden ->', sx(/^sx 5f /)); col(M.ad,M.am,1,0,0,1,true); console.log('there again, no new title said ->', sx(/^sx 5f /)); }
  { const met=H(/mixLevels\[n\] = v; mixLevelsNew/); const wait=n=>{ const t=Date.now(); while(Date.now()-t<n); }; wait(60); met[20](M.ad,0.5); wait(60); msg(0x14,0); const l=sx(/^sx 61 /).split('\n')[0].split(' '); console.log('levels ->', l.length-3, 'channels, the last', l[l.length-1]); }
  M.onSysex()(M.ad,[0xF0,0x7D,0x55,0x38,0x1C,0,1,1,20,1,0xF7]); console.log('first read with channel 21 in view ->', (sx(/^sx 51 /).split('\n')[0]||'').slice(0,8));
  msg(0x1C,0,1,0); console.log('feed told again, nothing changed ->', sx(/^sx 5[0-4] /));
  msg(0x1C,0,1,1); console.log('fresh (bridge restarted) ->', sx(/^sx 5[0-4] /).split('\n').length, 'messages');
  msg(0x1C,0,0); msg(0x14,0); console.log('mixer off, poll ->', sx(/^sx 5[1-4] /));
};
