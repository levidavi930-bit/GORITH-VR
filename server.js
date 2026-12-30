import http from 'http'; import fs from 'fs'; import crypto from 'crypto'; import {WebSocketServer} from 'ws';
const MATCH=+process.env.MATCH||180, WAIT=+process.env.WAIT||20, OWNER=process.env.OWNER_KEY;
const DB='data.json', db=fs.existsSync(DB)?JSON.parse(fs.readFileSync(DB)):{};
const save=()=>fs.writeFileSync(DB,JSON.stringify(db));
const FILES={'/manifest.json':['manifest.json','application/manifest+json'],'/icon-192.png':['icon-192.png','image/png'],'/icon-512.png':['icon-512.png','image/png'],'/.well-known/assetlinks.json':['assetlinks.json','application/json']};
const web=http.createServer((q,r)=>{const [f,type]=FILES[q.url.split('?')[0]]||['index.html','text/html; charset=utf-8'];
 if(!fs.existsSync('public/'+f)){r.statusCode=404;return r.end()}r.setHeader('content-type',type);r.end(fs.readFileSync('public/'+f))});
const rooms=new Map();
const send=(p,m)=>p.ws.readyState===1&&p.ws.send(JSON.stringify(m));
const all=(R,m)=>R.players.forEach(p=>send(p,m));
function room(code){if(!rooms.has(code))rooms.set(code,{code,players:new Set(),phase:'lobby',map:'lobby',t:0});return rooms.get(code)}
function leave(p){const R=p.room;if(!R)return;R.players.delete(p);p.room=null;if(!R.players.size)rooms.delete(R.code)}
function join(p,code){const R=room(code);if(p.room===R)return;if(R.players.size>=10)return send(p,{t:'msg',s:'Sala cheia'});leave(p);p.room=R;R.players.add(p);p.magma=false;p.playing=false;p.vote=null;p.pose=null}
function start(R){const v={floresta:0,caverna:0};R.players.forEach(p=>p.vote&&v[p.vote]++);
 R.map=v.floresta>v.caverna?'floresta':v.caverna>v.floresta?'caverna':['floresta','caverna'][Math.random()*2|0];
 R.phase='play';R.t=MATCH;R.players.forEach(p=>{p.playing=true;p.magma=false;p.pose=null;p.vote=null});infect(R)}
function infect(R){const l=[...R.players].filter(p=>p.playing);const p=l[Math.random()*l.length|0];p.magma=true;p.safe=Date.now()+3000;all(R,{t:'tag',id:p.id})}
function end(R,magmaWon){R.players.forEach(p=>{if(!p.playing)return;const u=db[p.key],won=p.magma===magmaWon;let c=0;
 if(won){c=100+25*Math.min(u.streak,4);u.streak++;u.coins+=c;u.log.push([Date.now(),c,'vitoria']);u.log=u.log.slice(-50)}else u.streak=0;
 send(p,{t:'msg',s:won?'Vitória! +'+c+' Magma Coins':'Derrota'});p.magma=p.playing=false;p.pose=null});
 save();R.phase='lobby';R.map='lobby';R.t=0}
function check(R){const l=[...R.players].filter(p=>p.playing);
 if(l.length<2){R.players.forEach(p=>{p.magma=p.playing=false;p.pose=null});R.phase='lobby';R.map='lobby';R.t=0;return all(R,{t:'msg',s:'Partida cancelada'})}
 if(!l.some(p=>p.magma))infect(R);
 const now=Date.now();
 for(const a of l)if(a.magma&&a.pose&&now>a.safe)for(const b of l)if(!b.magma&&b.pose&&[a.pose.l,a.pose.r].some(h=>Math.hypot(h[0]-b.pose.h[0],h[1]-b.pose.h[1]+.25,h[2]-b.pose.h[2])<.5)){b.magma=true;b.safe=now+1000;all(R,{t:'tag',id:b.id})}
 if(l.every(p=>p.magma))end(R,true)}
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
new WebSocketServer({server:web,maxPayload:2048}).on('connection',ws=>{const p={ws,id:crypto.randomUUID().slice(0,8)};
 ws.on('message',raw=>{let m;try{m=JSON.parse(raw)}catch{return}if(!m)return;
  if(m.t==='hello'&&!p.key){if(typeof m.key!=='string'||m.key.length<16)return;
   p.key=crypto.createHash('sha256').update(m.key).digest('hex');db[p.key]??={coins:0,streak:0,color:'#3aa0ff',log:[]};
   p.owner=!!OWNER&&m.owner===OWNER;p.name=p.owner?'OWNER':'Jogador '+p.id.slice(0,3);join(p,'PUBLICA');send(p,{t:'welcome',id:p.id,owner:p.owner});return}
  const R=p.room;if(!R)return;
  if(m.t==='pose'&&m.map===R.map&&[m.h,m.l,m.r].every(vec)){const now=Date.now();
   if(dist(m.h,m.l)>1.8||dist(m.h,m.r)>1.8)return;
   if(p.pose&&!p.owner&&dist(m.h,p.pose.h)>12*(now-p.at)/1000+.6)return;
   p.pose={h:m.h,l:m.l,r:m.r,y:Number.isFinite(m.y)?m.y:0};p.at=now}
  if(m.t==='name'){const n=String(m.n).replace(/[^\p{L}\p{N} _-]/gu,'').replace(/owner/gi,'').trim().slice(0,14);if(n)p.name=(p.owner?'[OWNER] ':'')+n}
  if(m.t==='color'&&/^#[0-9a-f]{6}$/i.test(m.c)){db[p.key].color=m.c;save()}
  if(m.t==='vote'&&R.phase==='lobby'&&['floresta','caverna'].includes(m.map))p.vote=m.map;
  if(m.t==='join'&&R.phase&&/^(PUBLICA|\d{4})$/.test(m.code))join(p,m.code);
  if(m.t==='give'&&p.owner){R.players.forEach(q=>{db[q.key].coins+=100;db[q.key].log.push([Date.now(),100,'owner'])});save()}
 });ws.on('close',()=>leave(p))});
setInterval(()=>rooms.forEach(R=>{
 if(R.phase==='lobby'){if(R.players.size<2)R.t=0;else{R.t=R.t?R.t-.1:WAIT;if(R.t<=.05)start(R)}}
 else{R.t-=.1;check(R);if(R.phase==='play'&&R.t<=0)end(R,false)}
 const players=[...R.players].map(p=>({id:p.id,name:p.name,magma:p.magma,pose:p.pose,color:db[p.key].color}));
 const votes=['floresta','caverna'].map(k=>[...R.players].filter(p=>p.vote===k).length);
 R.players.forEach(p=>send(p,{t:'state',code:R.code,map:R.map,time:Math.ceil(R.t),coins:db[p.key].coins,votes,players}))}),100);
web.listen(process.env.PORT||8080,()=>console.log('http://localhost:'+(process.env.PORT||8080)));
