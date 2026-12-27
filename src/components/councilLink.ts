// A private, short-lived link between two of the same player's screens.
// No signaling service, account data, TURN relay or internet-facing Mac port.
export const isCompanion=()=>location.hostname==='127.0.0.1' &&
  !!document.querySelector('meta[name="rimfront-local-brain"][content="codex"]');

type Screen={stage:'off'|'creating'|'scan'|'connecting'|'verify'|'active'; message:string; code?:string; compare?:string};
const idle:Screen={stage:'off',message:''};
let view=idle;
const listeners=new Set<()=>void>();
export function subscribeLink(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn)}}
export const linkView=()=>view;
const publish=(screen:Screen)=>{view=screen;listeners.forEach(f=>f())};
let pc:RTCPeerConnection|undefined;
let channel:RTCDataChannel|undefined;
let waitTimer=0;
let wallTimer=0;
let expire=0;
let inflight:AbortController|undefined;
let serial=0;
let pending:{id:number;settle:(response:Response)=>void}|undefined;
const fail=()=>new Response(null,{status:503});
export const paired=()=>!isCompanion()&&view.stage==='active'&&channel?.readyState==='open'&&Date.now()<expire;

export function disconnect(message=''){
  const old=pc, data=channel;
  pc=undefined;channel=undefined;
  inflight?.abort();inflight=undefined;
  pending?.settle(fail());pending=undefined;
  clearTimeout(waitTimer);clearTimeout(wallTimer);
  data?.close();old?.close();publish({...idle,message});
}
export async function requestCouncil(body:string,signal:AbortSignal):Promise<Response>{
  if(isCompanion())return fetch('/brain',{method:'POST',mode:'same-origin',credentials:'omit',redirect:'error',
    signal,headers:{'Content-Type':'application/json','X-RimFront':'council-v1'},body});
  if(!paired()||pending||signal.aborted)return fail();
  return new Promise(resolve=>{
    const id=++serial;
    const settle=(response:Response)=>{
      signal.removeEventListener('abort',abort);
      if(pending?.id===id)pending=undefined;
      resolve(response);
    };
    const abort=()=>settle(fail());
    pending={id,settle};
    signal.addEventListener('abort',abort,{once:true});
    try{channel!.send(JSON.stringify({id,body}))}catch{settle(fail())}
  });
}

// Signal over a QR or a private copy only. Retain only local host candidates.
const localHost=(name:string)=> /^(?:(?:10|127)\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$/.test(name)
  || /^[a-z0-9-]{1,74}\.local\.?$/i.test(name) || /^(?:fd[\da-f]{2}|fc[\da-f]{2}|fe80):[\da-f:]+$/i.test(name);
function readSDP(sdp:string) {
  if(sdp.length>6000||!/^v=0\r\n/.test(sdp)||sdp.match(/^m=/gm)?.length!==1||
      !/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel\r?$/m.test(sdp)||
      !/^a=fingerprint:sha-256 (?:[a-f0-9]{2}:){31}[a-f0-9]{2}\r?$/mi.test(sdp))throw Error('Invalid data channel.');
  const lines=sdp.split('\r\n').filter(line=>{
    if(line.startsWith('a=candidate:')){
      const fields=line.split(' ');
      return fields[2].toLowerCase()==='udp'&&fields[6]==='typ'&&fields[7]==='host'&&localHost(fields[4]);
    }
    return !line.startsWith('a=remote-candidates:');
  });
  // With no local candidates and no relay, avoid leaving the player waiting.
  if(!lines.some(l=>l.startsWith('a=candidate:')))throw Error('No local address');
  return lines.map(l=>l.startsWith('c=')?'c=IN IP4 0.0.0.0':l).join('\r\n');
}
function connectWire(r:RTCPeerConnection,d:RTCDataChannel) {
  if(pc!==r||channel||d.label!=='rimfront-v1'){d.close();return}
  channel=d;
  const end=()=>{if(pc===r)disconnect('Link closed. Local AI continues.')};
  d.onclose=end;d.onerror=end;
  d.onopen=()=>{
    if(pc!==r)return;
    clearTimeout(waitTimer);
    waitTimer=window.setTimeout(()=>disconnect('Pairing expired.'),Math.max(0,expire-Date.now()));
    const pin=(doc:RTCSessionDescription|null)=>doc?.sdp.match(/^a=fingerprint:sha-256 ([A-F0-9:]+)/mi)?.[1].replaceAll(':','').slice(-8);
    const keys=isCompanion()?[pin(r.localDescription),pin(r.remoteDescription)]:[pin(r.remoteDescription),pin(r.localDescription)];
    if(!keys.every(Boolean))return end();
    publish({stage:'verify',message:'Check both codes on the two screens.',compare:keys.join(' · ')});
  };
  d.onmessage=async event=>{
    if(pc!==r)return;
    try {
      if(typeof event.data!=='string'||event.data.length>5200||Date.now()>=expire)return end();
      if(!isCompanion()&&event.data==='ready'&&view.stage==='verify')return activate();
      if(view.stage!=='active')return end();
      const data=JSON.parse(event.data),id=data.id;
      if(!Number.isSafeInteger(id)||id<1)return end();
      if(!isCompanion()){
        if(!pending||pending.id!==id)return;
        if(![200,400,429,503].includes(data.status))return end();
        pending.settle(new Response(data.status===200?JSON.stringify(data.vote):null,{status:data.status}));
        return;
      }
      if(inflight||typeof data.body!=='string'||data.body.length>4096)return end();
      const req=inflight=new AbortController();
      const deadline=window.setTimeout(()=>req.abort(),70000);
      try{
        // The loopback server checks every field and caps allowance across all tabs.
        const res=await requestCouncil(data.body,req.signal);
        const vote=res.ok?await res.json():undefined;
        if(pc===r)d.send(JSON.stringify({id,status:res.ok?200:res.status===429?429:503,vote}));
      } finally {
        clearTimeout(deadline);
        if(inflight===req)inflight=undefined;
      }
    }catch{end()}
  };
}
function activate(){
  clearTimeout(waitTimer);
  expire=Date.now()+3600000;
  wallTimer=window.setTimeout(()=>disconnect('The one-hour link expired.'),3600000);
  publish({stage:'active',message:'Paired for up to one hour. Keep the Mac window open.'});
}
export function confirmDevice(){
  if(!isCompanion()||view.stage!=='verify'||channel?.readyState!=='open'||Date.now()>=expire)return;
  channel.send('ready');
  activate();
}
async function prepare(r:RTCPeerConnection,offer:boolean) {
  await r.setLocalDescription(offer?await r.createOffer():await r.createAnswer());
  if(r.iceGatheringState!=='complete')await new Promise<void>(resolve=>{
    const timer=setTimeout(resolve,3200);
    r.onicegatheringstatechange=()=>{if(r.iceGatheringState==='complete'){clearTimeout(timer);resolve()}};
  });
  if(pc!==r||view.stage==='verify'||view.stage==='active')return;
  if(!offer&&r.iceGatheringState!=='complete'&&!r.localDescription?.sdp.includes('a=candidate:')){
    return disconnect('No local address. Allow local network access or choose AI apps to play without a Mac.');
  }
  const code='RF1'+(offer?'M':'P')+' '+readSDP(r.localDescription!.sdp);
  publish({stage:'scan',code,message:offer?'Scan this on your phone or tablet. Then scan its reply here.':'Show this reply to your Mac. Keep both screens open.'});
}

export async function startLink(){
  if(pc)return;
  publish({stage:'creating',message:'Preparing a private connection…'});
  try {
    const r=pc=new RTCPeerConnection({iceServers:[]});
    expire=Date.now()+180000;
    waitTimer=window.setTimeout(()=>disconnect('Pairing expired. Try again.'),180000);
    r.onconnectionstatechange=()=>{
      if(pc===r&&['closed','failed','disconnected'].includes(r.connectionState))disconnect('Link lost. Local AI continues.');
    };
    if(isCompanion()){
      connectWire(r,r.createDataChannel('rimfront-v1'));
      await prepare(r,true);
    } else {
      r.ondatachannel=e=>connectWire(r,e.channel);
      publish({stage:'scan',message:'Scan the code on your Mac or paste its pairing text.'});
    }
  }catch{disconnect('Pairing unavailable. Check local network permission or use an app plan.')}
}
export async function readLink(text:string){
  const r=pc, host=isCompanion();
  if(!r||view.stage!=='scan'||(!host&&view.code))return;
  const raw=text.trim();
  if(!raw.startsWith(host?'RF1P ':'RF1M '))return publish({...view,message:'Wrong code. Use the other screen’s RimFront code.'});
  publish({stage:'connecting',message:'Connecting on your network…'});
  try{
    const sdp=readSDP(raw.slice(5).replace(/\r?\n/g,'\r\n')+'\r\n');
    await r.setRemoteDescription({type:host?'answer':'offer',sdp});
    if(!host&&pc===r)await prepare(r,false);
    if(host&&pc===r&&linkView().stage==='connecting'){
      clearTimeout(waitTimer);
      waitTimer=window.setTimeout(()=>disconnect('No local connection. Check Wi-Fi or use AI apps.'),Math.min(18000,Math.max(0,expire-Date.now())));
    }
   }catch(err){if(pc===r)disconnect(err instanceof Error&&err.message==='No local address'?
      'No local address. Allow local network access or choose AI apps to play without a Mac.':
      'Could not read this code. Pair again with a fresh code.')}
}
window.addEventListener('pagehide',()=>{if(pc)disconnect()});
