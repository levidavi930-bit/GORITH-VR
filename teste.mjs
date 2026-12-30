import WebSocket from 'ws';
const run=i=>new Promise(res=>{const w=new WebSocket('ws://localhost:8099');let coins,map,msg='';
 w.on('open',()=>w.send(JSON.stringify({t:'hello',key:'teste-jogador-000'+i+Date.now()})));
 w.on('message',d=>{const m=JSON.parse(d);if(m.t==='msg')msg=m.s;if(m.t==='state'){coins=m.coins;map=m.map;
  if(map!=='lobby')w.send(JSON.stringify({t:'pose',map,h:[0,1.4,0],l:[0,1.2,0],r:[.2,1.2,0]}))}});
 setTimeout(()=>{w.close();res({i,coins,msg})},6500)});
console.log(await Promise.all([run(1),run(2)]));process.exit()
