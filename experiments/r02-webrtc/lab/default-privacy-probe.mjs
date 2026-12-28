// Run from experiments/r02-webrtc: node lab/default-privacy-probe.mjs [engine...]. Contacts stun.cloudflare.com.
// Two separate contexts, DEFAULT privacy settings. Prints candidate TYPES only, never addresses.
import {createRequire} from 'module'; import http from 'http'; import fs from 'fs'
const require=createRequire(process.cwd()+'/package.json'); const pw=require('playwright')
const home=process.cwd()+'/.work/probe-firefox'; for(const d of ['Application Support','Caches'])fs.mkdirSync(`${home}/Library/${d}/Firefox`,{recursive:true})
const srv=http.createServer((_, r)=>{r.setHeader('content-type','text/html');r.end('<!doctype html><title>p</title>')}).listen(0,'127.0.0.1'); await new Promise(r=>srv.on('listening',r))
const url=`http://127.0.0.1:${srv.address().port}/`
const stun=[{urls:'stun:stun.cloudflare.com:3478'}]
const engines={chromiumHeadless:()=>pw.chromium.launch(),chromeAppHeadless:()=>pw.chromium.launch({channel:'chrome'}),chromeAppHeaded:()=>pw.chromium.launch({channel:'chrome',headless:false}),firefox:()=>pw.firefox.launch({env:{...process.env,HOME:home,CFFIXED_USER_HOME:home}}),webkit:()=>pw.webkit.launch()}
async function one(b,ice){const ps=[];for(let i=0;i<2;i++){const c=await b.newContext();const p=await c.newPage();await p.goto(url);ps.push(p)}
 const init=(p,o)=>p.evaluate(([ice,o])=>{const pc=window.pc=new RTCPeerConnection({iceServers:ice});window.types=[];window.cands=[];window.opened=new Promise(r=>{const f=d=>{d.onopen=()=>r(true);if(d.readyState==='open')r(true)};if(o)f(pc.createDataChannel('g'));else pc.ondatachannel=e=>f(e.channel)});pc.onicecandidate=e=>{if(e.candidate&&e.candidate.candidate){window.cands.push(e.candidate.toJSON());window.types.push(e.candidate.type+(e.candidate.candidate.includes('.local')?'-mdns':''))}}},[ice,o])
 await init(ps[0],true);await init(ps[1],false)
 const gather=p=>p.evaluate(()=>Promise.race([new Promise(r=>{const f=()=>pc.iceGatheringState==='complete'&&r();pc.addEventListener('icegatheringstatechange',f);f()}),new Promise(r=>setTimeout(r,4000))]))
 const o=await ps[0].evaluate(async()=>{await pc.setLocalDescription();return pc.localDescription.toJSON()})
 const a=await ps[1].evaluate(async o=>{await pc.setRemoteDescription(o);await pc.setLocalDescription();return pc.localDescription.toJSON()},o)
 await ps[0].evaluate(a=>pc.setRemoteDescription(a),a);await Promise.all(ps.map(gather))
 for(const[i,j]of[[0,1],[1,0]]){const c=await ps[i].evaluate(()=>window.cands);await ps[j].evaluate(async c=>{for(const x of c)await pc.addIceCandidate(x).catch(()=>{})},c)}
 const ok=await ps[0].evaluate(()=>Promise.race([window.opened,new Promise(r=>setTimeout(()=>r(false),6000))]))
 const r=await ps[0].evaluate(async()=>{const s=[...(await pc.getStats()).values()];const t=s.find(x=>x.type==='transport');const p=s.find(x=>x.id===t?.selectedCandidatePairId);return{types:window.types.reduce((m,t)=>(m[t]=(m[t]||0)+1,m),{}),pair:p&&s.find(x=>x.id===p.localCandidateId)?.candidateType+'/'+s.find(x=>x.id===p.remoteCandidateId)?.candidateType}})
 for(const p of ps)await p.context().close();return{open:ok,...r}}
await Promise.all(Object.entries(engines).filter(([n])=>process.argv.length<3||process.argv.includes(n)).map(async([n,l])=>{let b;try{b=await l();for(const[k,ice]of[['noStun',[]],['stun',stun]]){const rs=[];for(let i=0;i<3;i++)rs.push(await one(b,ice));console.log(n,b.version(),k,`open ${rs.filter(r=>r.open).length}/3`,JSON.stringify(rs[0]))}}catch(e){console.log(n,'ERROR',e.message.split('\n')[0])}finally{await b?.close()}}))
srv.close()
