import { useEffect, useRef, useState } from 'react';
import { acceptLiveAdviceResult,planningBrief,adoptFocusResult,focusLabel,adviceHold,briefFor,crewFor,clearAdvice,type AdviceOutcome } from '../game/ai/adviser';
import { handsFreeActive } from '../game/ai/living';
import { requestPhoneOpenAI, requestPhoneAdvice, testPhoneOpenAI, validPhoneModel } from '../game/ai/phoneOpenAI';
import type { GameState } from '../game/types';

type Kind='API'|'ChatGPT';
export type PhoneDecisionTrace={
  mode:'direct'|'priority';
  job:string;
  leaderModel:string;
  crewModel:string;
  accepted:boolean;
  actor?:string;
  actorId?:string;
  plan?:string;
  blocker?:string;
};
type Link={kind:Kind;interval:number;result?:string;trace?:PhoneDecisionTrace;models:Model[];key:string;owner?:string;label?:string;leader:string;crew:string;grant:number;used:number;next:number;message:string;pending?:AbortController};
const links=new WeakMap<GameState,Link>();
const device=()=>typeof location!=='undefined'&&typeof document!=='undefined'&&location.hostname==='127.0.0.1'&&!!document.querySelector('meta[name="rimfront-device"][content="local"]');
const hidden=()=>typeof document!=='undefined'&&document.hidden;
export const PHONE_SESSION_LIMIT=6;
const limit=PHONE_SESSION_LIMIT;
// Fresh per authorization, private to this document. Never use sessionStorage:
// browsers can copy it into a duplicated tab.
let tab='';
const freshTab=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
async function local(op:'status'|'login'|'respond'|'logout',body?:unknown,signal?:AbortSignal,owner=tab){
  if(!device())throw Error('Local edition required.');
  if(!owner)owner=tab=freshTab();
  const r=await fetch('/device/'+op,{method:op==='status'?'GET':'POST',signal,mode:'same-origin',cache:'no-store',redirect:'error',
    credentials:'omit',referrerPolicy:'same-origin',headers:{'Content-Type':'application/json','X-RimFront':'1','X-RimFront-Session':owner},
    body:op==='status'?undefined:JSON.stringify(body??{})});
  if(op==='logout'){
    if((r.ok||r.status===502)&&(await r.json()).closed===true)return {revoked:r.ok};
    throw Error('Logout not confirmed.');
  }
  if(!r.ok)throw Object.assign(new Error('ChatGPT plan unavailable.'),{status:r.status});
  return r.json();
}
export function stopPhone(s:GameState){
  const x=links.get(s);
  if(x){links.delete(s);x.pending?.abort();x.key='';clearAdvice(s)}
}
export const phoneLink=(s:GameState)=>links.get(s);
export function startPhoneAPI(s:GameState,config:{key:string;models:Model[];leader:string;crew:string;interval?:number;reset?:()=>void}):boolean{
  const models=config.models.filter(m=>validPhoneModel(m.slug)&&typeof m.display_name==='string');
  const trimmed=config.key.trim();
  const interval=config.interval===60000?60000:300000;
  if(!handsFreeActive(s)||!s.living||!trimmed||!models.some(m=>m.slug===config.leader)||
      config.crew!=='local'&&!models.some(m=>m.slug===config.crew))return false;
  config.reset?.();
  stopPhone(s);
  links.set(s,{kind:'API',interval,models,key:trimmed,leader:config.leader,crew:config.crew,
    grant:s.living.sessions,used:0,next:0,message:'Waiting for safe work.'});
  tickPhone(s);
  return true;
}
export function setPhoneModel(s:GameState,role:'leader'|'crew',slug:string):boolean{
  const link=links.get(s);
  if(!link||!Number.isFinite(link.next)||link.used>=limit)return false;
  if(!(role==='crew'&&slug==='local')&&!link.models.some(m=>m.slug===slug))return false;
  // The request in flight already has a snapshot. Retain budget, grant and cooldown.
  link[role]=slug;
  return true;
}
export function tickPhone(s:GameState){
  const x=links.get(s);
  if(!x)return false;
  if(!handsFreeActive(s)||x.grant!==s.living?.sessions||s.gameOver||s.victory){
    stopPhone(s);return false;
  }
  if(x.pending||x.used>=limit||performance.now()<x.next||hidden())return true;
  x.next=performance.now()+2400;
  const wait=adviceHold(s);
  if(wait){x.message=wait;return true}
  const direct=briefFor(s);
  const strategy=direct.options.length<2||direct.meals<direct.crew*2||
      direct.wood<(s.autonomy?.policy.reserve??0)?planningBrief(s):undefined;
  const brief=strategy?.brief??direct;
  if(brief.options.length<2){
    x.message='No choice between work roles. Check who is on duty and which roles are enabled.';return true
  }
  const req=x.pending=new AbortController();
  const body={...brief,model:x.leader,...(strategy?{planning:true}:{}),
    ...(x.crew==='local'?{}:{members:x.crew,crewOptions:strategy?.profiles??crewFor(s,brief)})};
  const active=()=>links.get(s)===x&&handsFreeActive(s)&&x.grant===s.living?.sessions&&!req.signal.aborted&&
    !s.gameOver&&!s.victory&&!hidden();
  const reserve=()=>{if(!active()||x.used>=limit)return false;x.used++;return true};
  x.message=(strategy?'Planning the next shifts · ':'Comparing ')+brief.options.map(o=>o.job).join(', ')+'…';
  x.next=performance.now()+x.interval;
  const timer=setTimeout(()=>req.abort(),60000);
  const request=x.kind==='API'?requestPhoneOpenAI(x.key,body,req.signal,reserve):
    requestPhoneAdvice(body,async({model,instructions,prompt},signal)=>(await local('respond',{model,instructions,prompt},signal,x.owner)).text,req.signal,reserve);
  void request.then(a=>{
    if(links.get(s)!==x)return;
    const mode:'direct'|'priority'=strategy?'priority':'direct';
    const job=brief.options[a.choice].job;
    const crewModel=a.worker!==undefined?body.members!:'Local AI';
    const outcome:AdviceOutcome=!active()
      ? {ok:false,blocker:hidden()?'Tab moved to the background. Local AI kept control.':
          req.signal.aborted?'Request was cancelled. Local AI kept control.':
          s.gameOver||s.victory?'Colony session ended.':'Autopilot session changed. Local AI kept control.'}
      : strategy
        ? adoptFocusResult(s,brief,a.choice,a.reason,a.worker)
        : acceptLiveAdviceResult(s,brief,a.choice,a.reason,a.worker);
    if(outcome.ok){
      x.result='Leader · '+body.model+' chose '+job+'. Crew · '+crewModel+' · '+outcome.actor+'.';
      x.trace={mode,job:outcome.job,leaderModel:body.model,crewModel,accepted:true,
        actor:outcome.actor,actorId:outcome.actorId,plan:outcome.plan};
      x.message=a.reason+(a.workerReason?' '+a.workerReason:
        a.memberFailed?' Local AI chose the worker.':body.members?' Only one worker qualified.':'');
    }else{
      x.result=undefined;
      x.trace={mode,job,leaderModel:body.model,crewModel,accepted:false,blocker:outcome.blocker};
      x.message=outcome.blocker;
    }
  }).catch((e:unknown)=>{
    if(links.get(s)!==x)return;
    x.key='';x.next=Infinity;
    x.message=req.signal.aborted?'Request timed out. Local AI continues.':
      x.kind==='API'&&e instanceof Error?e.message:'Check your ChatGPT plan and sign in again. Local AI continues.';
    x.trace={mode:strategy?'priority':'direct',job:brief.options.map(o=>o.job).join('/'),
      leaderModel:body.model,crewModel:body.members??'Local AI',accepted:false,blocker:x.message};
  }).finally(()=>{
    clearTimeout(timer);delete x.pending;
    if(x.used>=limit)x.key='';
  });
  return true;
}
const box='rounded-xl bg-[#17272d] border border-[#42555c] p-3 space-y-2 min-w-0';
const btn='w-full rounded-xl min-h-11 px-2 py-2 font-bold disabled:opacity-50 ';
const field='block w-full min-w-0 max-w-full rounded-lg bg-[#24383f] p-2 min-h-11 border border-white/20 text-base';
type Model={slug:string;display_name:string};
function ModelControls({kind,models,leader,crew,chooseLeader,chooseCrew}:{
  kind:Kind;models:Model[];leader:string;crew:string;
  chooseLeader:(id:string)=>void;chooseCrew:(id:string)=>void;
}){
  const names=models.map(m=><option key={m.slug} value={m.slug}>{m.display_name}</option>);
  return <>
    <label className="block">Leader · selects a job
      <select className={field} aria-label={kind+' leader model'} value={leader} onChange={e=>chooseLeader(e.target.value)}>
        {!leader&&<option value="" disabled>Choose leader model</option>}{names}
      </select>
    </label>
    <label className="block">Crew · selects a worker
      <select className={field} aria-label={kind+' crew model'} value={crew} onChange={e=>chooseCrew(e.target.value)}>
        {!crew&&<option value="" disabled>Choose crew model</option>}
        <option value="local">Local AI</option>{names}
      </select>
    </label>
    {models.length===1&&<p className="text-xs text-[#f4cd9a]">This account listed one compatible model.</p>}
  </>;
}
export function PhoneBrain({s,reset,update,startPilot}:{s:GameState;reset:()=>void;update:()=>void;startPilot?:()=>void}){
  const [accounts,setAccounts]=useState<string[]>([]),[selected,choose]=useState('');
  const [show,setShow]=useState(false),[plan,setPlan]=useState(false);
  const [key,setKey]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
  const [list,options]=useState<Model[]>([]),[kind,method]=useState<Kind>('API');
  const [leader,pick]=useState(''),[crew,pickCrew]=useState('');
  const [interval,period]=useState(300000);
  const [account,identify]=useState<{owner:string;label:string;used:number}>();
  const [closing,setClosing]=useState(false),[warning,warn]=useState('');
  const attempt=useRef<AbortController|undefined>(undefined);
  const signing=useRef('');
  const link=phoneLink(s),enabled=handsFreeActive(s);
  const init=(k:Kind,models:Model[])=>{
    method(k);options(models);pick('');pickCrew('');
    setMsg(models.length?'Choose both roles. Select Local AI for crew to save requests.':'No compatible models. Check your access.');
  };
  const restore=(info:{active:string;used:number;models:Model[]},owner:string)=>{
    if(owner!==tab||typeof info.active!=='string'||!/^Account [0-9]+$/.test(info.active)||
      !Number.isInteger(info.used)||info.used<0||info.used>limit||!Array.isArray(info.models))return false;
    const models=info.models.filter(m=>validPhoneModel(m.slug)&&typeof m.display_name==='string');
    if(!models.length)return false;
    identify({owner,label:info.active,used:info.used});
    init('ChatGPT',models);
    return true;
  };
  useEffect(()=>{
    const t=setInterval(update,550);
    return ()=>{
      clearInterval(t);attempt.current?.abort();
      if(signing.current)void local('logout',{},undefined,signing.current).catch(()=>{});
    };
  },[update]);
  useEffect(()=>{
    if(!device()||busy||closing||link||list.length||show)return;
    const req=new AbortController();
    void local('status',undefined,req.signal).then(r=>{
      if(req.signal.aborted)return;
      if(Array.isArray(r.accounts)){
        const labels=r.accounts.filter((a:unknown)=>typeof a==='string'&&/^Account [0-9]+$/.test(a));
        setAccounts(labels);choose(labels.includes(r.active)?r.active:labels[0]??'');
      }
      if(r.connected)restore(r,tab);
    }).catch(()=>{});
    return ()=>req.abort();
  },[busy,closing,link,list.length,show]);
  function cancel(){
    attempt.current?.abort();setBusy(false);setKey('');options([]);identify(undefined);setMsg('');setShow(false);
  }
  async function check(){
    const request=attempt.current=new AbortController();
    setBusy(true);setMsg('Checking model access…');
    try{
      const names=await testPhoneOpenAI(key.trim(),request.signal);
      if(!request.signal.aborted)init('API',names.map(slug=>({slug,display_name:slug})));
    }catch(e){if(!request.signal.aborted)setMsg(e instanceof Error?e.message:'Unable to check this key.')}
    finally{if(!request.signal.aborted)setBusy(false)}
  }
  async function signIn(){
    cancel();
    warn('');
    const request=attempt.current=new AbortController();
    const popup=window.open('about:blank','_blank');
    if(!popup){setMsg('Allow pop-ups for this local game, then try again.');return}
    popup.opener=null;
    const owner=signing.current=tab=freshTab();
    setBusy(true);setMsg('Complete ChatGPT sign-in and allow plan usage, then return here.');
    try{
      const r=await local('login',selected?{account:selected}:{},request.signal,owner);
      const u=new URL(r.url);
      if(u.origin!=='https://auth.openai.com'||u.pathname!=='/api/accounts/authorize'||u.username||u.password)throw Error();
      popup.location.replace(u.href);
      for(let i=0;i<180&&!request.signal.aborted;i++){
        await new Promise(r=>setTimeout(r,1200));
        const info=await local('status',undefined,request.signal,owner);
        if(request.signal.aborted)return;
        if(info.failed)break;
        if(info.connected){
          if(!restore(info,owner))throw Error();
          return;
        }
      }
      throw Error();
    }catch{if(!request.signal.aborted){
      setMsg('Sign-in not completed. Check plan access or try again.');
      await endSession(owner);
    }}
    finally{if(signing.current===owner)signing.current='';if(!request.signal.aborted)setBusy(false)}
  }
  async function endSession(owner:string){
    signing.current='';
    setClosing(true);
    try{
      const result=await local('logout',{},undefined,owner);
      if(tab===owner)tab='';
      warn(result.revoked?'':'Signed out locally. Remote revocation unconfirmed. Check ChatGPT settings.');
    }catch{
      warn('Sign-out unconfirmed. Stop the local Python service and check ChatGPT settings.');
    }finally{setClosing(false)}
  }
  function stop(){
    const owner=link?.owner||account?.owner||signing.current;
    cancel();stopPhone(s);update();
    if(owner)void endSession(owner);
  }
  function start(){
    if(kind==='API'){
      if(!startPhoneAPI(s,{key,models:list,leader,crew,interval,reset}))return;
      cancel();update();
      return;
    }
    if(!enabled||!list.find(m=>m.slug===leader)||crew!=='local'&&!list.find(m=>m.slug===crew))return;
    if(!account||account.owner!==tab||account.used>=limit)return;
    reset();
    links.set(s,{kind,interval,models:list,key:'',...account,leader,crew,grant:s.living!.sessions,used:account.used,next:0,message:'Waiting for safe work.'});
    cancel();tickPhone(s);update();
  }
  function changeModel(role:'leader'|'crew',slug:string){
    if(!link||links.get(s)!==link||!setPhoneModel(s,role,slug))return;
    update();
  }
  const seconds=link&&Number.isFinite(link.next)?Math.max(0,Math.ceil((link.next-performance.now())/1000)):0;
  const status=link?link.message+(!link.pending&&link.used>=limit?' Limit reached. Local AI continues.':''):msg;
  return <div data-testid="phone-ai" className="space-y-2 text-sm min-w-0">
    {!enabled&&startPilot&&!closing&&!busy&&<div className={box}>
      <b className="text-[#f6c987]">Autopilot is off</b>
      <p>Let residents build, assign work and handle threats. Automatic advice needs Autopilot. No AI request is sent until you enable an adviser.</p>
      <button className={btn+'rim-btn-steel'} onClick={startPilot}>Start Autopilot here</button>
    </div>}
    {warning&&<p role="alert" className="text-amber-200">{warning}</p>}
    {closing?<p role="status">Signing out of ChatGPT…</p>:link?<div className={box}>
      <b className="text-[#f6c987]">{link.label?'ChatGPT · '+link.label:'OpenAI API'} · Models</b>
      {Number.isFinite(link.next)&&link.used<limit?<><ModelControls kind={link.kind} models={link.models}
          leader={link.leader} crew={link.crew} chooseLeader={id=>changeModel('leader',id)} chooseCrew={id=>changeModel('crew',id)}/>
        <p className="text-xs text-[#bfcdcd]">Changes apply to the next decision. A crew model can use one extra request.</p>
      </>:<p>Disconnect to set up a new session.</p>}
      <div className="border-t border-white/15 pt-2 space-y-1">
        <strong className="text-[#b6e9d6]">{link.used===0?'No AI calls sent yet':link.used+' of '+limit+' AI calls used'}</strong>
        <p className="text-xs text-[#cfddde]">{limit-link.used} calls left this session · Game limit only</p>
        {link.result&&<p className="break-words" data-testid="shift-result"><strong>Last decision</strong><br/>{link.result}</p>}
        {focusLabel(s)&&<p className="text-[#b6e9d6]">{focusLabel(s)}</p>}
        {link.pending?<p>Asking your models…</p>:link.used>0&&link.used<limit&&seconds>3&&<p>Next check in {Math.floor(seconds/60)}m {seconds%60}s</p>}
      </div>
      <button className={btn+'rim-btn-steel'} onClick={stop}>Disconnect {link.kind}</button>
    </div>:list.length?<div className={box}>
      {account&&<p>ChatGPT · {account.label} · {limit-account.used} requests left</p>}
      <ModelControls kind={kind} models={list} leader={leader} crew={crew} chooseLeader={pick} chooseCrew={pickCrew}/>
      <label className="block">Decision interval
        <select className={field} value={interval} onChange={e=>period(Number(e.target.value))}>
          <option value={300000}>5 minutes</option><option value={60000}>1 minute</option>
        </select>
      </label>
      <p className="text-[#bfcdcd]">The leader compares safe jobs or sets a work priority for up to three game days. Crew chooses a qualified resident when there is a choice. Local AI handles emergencies and carries out the work.</p>
      <p className="text-xs">Up to 6 calls per session. One for the leader and one if crew has a choice. Sends stock totals, job options and anonymous worker scores.</p>
      <p>{kind==='API'?'Uses your paid OpenAI API balance.':'Uses your ChatGPT plan allowance.'} Replaces any current shift plan.</p>
      {!enabled&&<p className="text-amber-200">Turn on Autopilot before enabling advice.</p>}
      <button disabled={!enabled||!leader||!crew||account?.used===limit} className={btn+'rim-btn-brass'} onClick={start}>Enable {kind} adviser</button>
      <button className={btn+'rim-btn-steel'} onClick={stop}>Cancel connection</button>
    </div>:<>
      <section className={box}>
        <strong className="text-[#f7c36e]">ChatGPT subscription</strong>
        {device()?<>
          <p>Sign in on this device and authorize plan usage. Signing in replaces any other tab’s ChatGPT session.</p>
          {!!accounts.length&&<label className="block">ChatGPT registration
            <select className={field} value={selected} disabled={busy} onChange={e=>choose(e.target.value)}>
              {accounts.map(a=><option key={a}>{a}</option>)}<option value="new">Add another account</option>
            </select>
          </label>}
          <button disabled={busy} className={btn+'bg-white text-black'} onClick={signIn}>Sign in with ChatGPT</button>
        </>:<>
          <p>ChatGPT plan access is not available on this website yet. Sign in from the personal edition with its local service.</p>
          <button aria-expanded={plan} className={btn+'rim-btn-steel'} onClick={()=>setPlan(!plan)}>Use a ChatGPT plan</button>
          {plan&&<p>Start the personal edition on the same device and open http://127.0.0.1:18767/ in its browser. Open Colony AI there, choose Sign in with ChatGPT, and allow plan usage. Use Export save to move a colony. Never paste login codes here.</p>}
        </>}
      </section>
      <section className={box}>
        <strong className="text-[#f7c36e]">OpenAI API</strong>
        <p>Connect on this phone or tablet. No Mac required. API billing is separate from ChatGPT.</p>
        {show?<>
          <p className="text-xs text-[#f4cd9a]">Use a restricted personal key on a trusted device. Page scripts and extensions could read it. Sent only to OpenAI and kept only in this tab until disconnected or reloaded. Grant Models read and Responses write access only.</p>
          <p className="text-xs">Check key only lists models. Once you enable advice, a paid call can set the next work priority even if the crew is busy.</p>
          <label className="block">OpenAI API key
            <input className={field} type="password" aria-label="OpenAI API key" value={key} autoCapitalize="none" spellCheck={false} autoComplete="off" autoCorrect="off" inputMode="text" maxLength={500} disabled={busy} onChange={e=>setKey(e.target.value)}/>
          </label>
          <button className={btn+'rim-btn-brass'} disabled={busy||!key.trim()} onClick={check}>Check key</button>
        </>:<button className={btn+'rim-btn-brass'} disabled={busy} onClick={()=>setShow(true)}>Connect API</button>}
      </section>
      {(busy||show)&&<button className={btn+'rim-btn-steel'} onClick={busy&&!show?stop:cancel}>Cancel connection</button>}
    </>}
    <p data-testid="phone-status" className="text-[#abdfca] break-words" role="status">{status}</p>
  </div>
}
