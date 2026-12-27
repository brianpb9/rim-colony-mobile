import { useEffect, useRef, useState } from 'react';
import { acceptLiveAdvice,briefFor,crewFor,clearAdvice } from '../game/ai/adviser';
import { handsFreeActive } from '../game/ai/living';
import { requestPhoneOpenAI, requestPhoneAdvice, testPhoneOpenAI, validPhoneModel } from '../game/ai/phoneOpenAI';
import type { GameState } from '../game/types';

type Kind='API'|'ChatGPT';
type Link={kind:Kind;key:string;leader:string;crew:string;grant:number;used:number;next:number;message:string;pending?:AbortController};
const links=new WeakMap<GameState,Link>();
const device=()=>location.hostname==='127.0.0.1'&&!!document.querySelector('meta[name="rimfront-device"][content="local"]');
const limit=6;
async function local(op:'status'|'login'|'respond'|'logout',body?:unknown,signal?:AbortSignal){
  if(!device())throw Error('Local edition required.');
  const r=await fetch('/device/'+op,{method:op==='status'?'GET':'POST',signal,mode:'same-origin',cache:'no-store',redirect:'error',
    credentials:'omit',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json','X-RimFront':'1'},
    body:op==='status'?undefined:JSON.stringify(body??{})});
  if(!r.ok)throw Object.assign(new Error('ChatGPT plan unavailable.'),{status:r.status});
  return r.json();
}
export function stopPhone(s:GameState){
  const x=links.get(s);
  if(x){links.delete(s);x.pending?.abort();x.key='';clearAdvice(s)}
}
export const phoneLink=(s:GameState)=>links.get(s);
export function tickPhone(s:GameState){
  const x=links.get(s);
  if(!x)return false;
  if(!handsFreeActive(s)||x.grant!==s.living?.sessions||s.gameOver||s.victory){
    stopPhone(s);return false;
  }
  if(x.pending||x.used>=limit||performance.now()<x.next||document.hidden)return true;
  x.next=performance.now()+2400;
  const brief=briefFor(s);
  if(brief.meals<brief.crew*2||brief.wood<(s.autonomy?.policy.reserve??0)){
    x.message='Local AI is protecting food and wood reserves.';return true;
  }
  if(brief.options.length<2){x.message='Waiting for two safe jobs. Keep the game running.';return true}
  const req=x.pending=new AbortController();
  const body={...brief,model:x.leader,...(x.crew==='local'?{}:{members:x.crew,crewOptions:crewFor(s,brief)})};
  const active=()=>links.get(s)===x&&handsFreeActive(s)&&x.grant===s.living?.sessions&&!req.signal.aborted&&
    !s.gameOver&&!s.victory&&!document.hidden;
  const reserve=()=>{if(!active()||x.used>=limit)return false;x.used++;return true};
  x.message='Comparing '+brief.options.map(o=>o.job).join(', ')+'…';
  x.next=performance.now()+300000;
  const timer=setTimeout(()=>req.abort(),60000);
  const request=x.kind==='API'?requestPhoneOpenAI(x.key,body,req.signal,reserve):
    requestPhoneAdvice(body,async({model,instructions,prompt},signal)=>(await local('respond',{model,instructions,prompt},signal)).text,req.signal,reserve);
  void request.then(a=>{
    if(links.get(s)!==x)return;
    const accepted=active()&&acceptLiveAdvice(s,brief,a.choice,a.reason,a.worker);
    x.message=accepted?'Leader · '+a.reason+(a.workerReason?' Crew · '+a.workerReason:
      a.memberFailed?' Local AI chose the worker.':''):'Conditions changed. Local AI kept control.';
  }).catch((e:unknown)=>{
    if(links.get(s)!==x)return;
    x.key='';x.next=Infinity;
    x.message=req.signal.aborted?'Request timed out. Local AI continues.':
      x.kind==='API'&&e instanceof Error?e.message:'Check your ChatGPT plan and sign in again. Local AI continues.';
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
export function PhoneBrain({s,reset,update}:{s:GameState;reset:()=>void;update:()=>void}){
  const [show,setShow]=useState(false),[plan,setPlan]=useState(false);
  const [key,setKey]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
  const [list,options]=useState<Model[]>([]),[kind,method]=useState<Kind>('API');
  const [leader,pick]=useState(''),[crew,pickCrew]=useState('local');
  const attempt=useRef<AbortController|undefined>(undefined);
  const link=phoneLink(s),enabled=handsFreeActive(s);
  const init=(k:Kind,models:Model[])=>{
    method(k);options(models);pick(models[0]?.slug??'');pickCrew('local');
    setMsg(models.length?'Access checked. Confirm the models below.':'No compatible models. Check your access.');
  };
  useEffect(()=>{
    const t=setInterval(update,550);
    return ()=>{clearInterval(t);attempt.current?.abort()};
  },[update]);
  function cancel(){
    attempt.current?.abort();setBusy(false);setKey('');options([]);setMsg('');setShow(false);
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
    const request=attempt.current=new AbortController();
    const popup=window.open('about:blank','_blank');
    if(!popup){setMsg('Allow pop-ups for this local game, then try again.');return}
    popup.opener=null;
    setBusy(true);setMsg('Complete ChatGPT sign-in and allow plan usage, then return here.');
    try{
      const r=await local('login',{},request.signal);
      const u=new URL(r.url);
      if(u.origin!=='https://auth.openai.com'||u.pathname!=='/api/accounts/authorize'||u.username||u.password)throw Error();
      popup.location.replace(u.href);
      for(let i=0;i<180&&!request.signal.aborted;i++){
        await new Promise(r=>setTimeout(r,1200));
        const info=await local('status',undefined,request.signal);
        if(info.failed)break;
        if(info.connected){
          init('ChatGPT',info.models.filter((m:Model)=>validPhoneModel(m.slug)&&typeof m.display_name==='string'));
          return;
        }
      }
      throw Error();
    }catch{if(!request.signal.aborted)setMsg('Sign-in not completed. Check plan access or try again.')}
    finally{if(!request.signal.aborted)setBusy(false)}
  }
  function stop(){
    const logout=(link?.kind??kind)==='ChatGPT';
    cancel();stopPhone(s);update();
    if(logout)void local('logout').catch(()=>setMsg('Stop the local service to clear its session.'));
  }
  function start(){
    if(!enabled||!list.find(m=>m.slug===leader)||crew!=='local'&&!list.find(m=>m.slug===crew))return;
    reset();
    links.set(s,{kind,key:kind==='API'?key.trim():'',leader,crew,grant:s.living!.sessions,used:0,next:0,message:'Waiting for safe work.'});
    cancel();tickPhone(s);update();
  }
  const status=link?link.used+' / '+limit+' requests · '+link.message+(!link.pending&&link.used>=limit?' Limit reached. Local AI continues.':''):msg;
  return <div data-testid="phone-ai" className="space-y-2 text-sm min-w-0">
    {link?<div className={box}>
      <b className="text-[#f6c987]">{link.kind} · {link.leader}</b>
      <p>Crew · {link.crew==='local'?'Local AI':link.crew}</p>
      <button className={btn+'rim-btn-steel'} onClick={stop}>Disconnect {link.kind}</button>
    </div>:list.length?<div className={box}>
      <label className="block">Leader · selects a job
        <select className={field} aria-label={kind+' leader model'} value={leader} onChange={e=>pick(e.target.value)}>
          {list.map(m=><option key={m.slug} value={m.slug}>{m.display_name}</option>)}
        </select>
      </label>
      <label className="block">Crew · selects a worker
        <select className={field} aria-label={kind+' crew model'} value={crew} onChange={e=>pickCrew(e.target.value)}>
          <option value="local">Local AI</option>
          {list.map(m=><option key={m.slug} value={m.slug}>{m.display_name}</option>)}
        </select>
      </label>
      <p className="text-[#bfcdcd]">Shares stock totals, job options and anonymous worker scores. One decision every 5 minutes at most, up to 6 model requests this session. Emergencies stay local.</p>
      <p>{kind==='API'?'Uses your paid OpenAI API balance.':'Uses your ChatGPT plan allowance.'} Replaces any current shift plan.</p>
      {!enabled&&<p className="text-amber-200">Turn on Autopilot before enabling advice.</p>}
      <button disabled={!enabled} className={btn+'rim-btn-brass'} onClick={start}>Enable {kind} adviser</button>
      <button className={btn+'rim-btn-steel'} onClick={stop}>Cancel connection</button>
    </div>:<>
      <section className={box}>
        <strong className="text-[#f7c36e]">ChatGPT subscription</strong>
        {device()?<>
          <p>Sign in on this device and authorize plan usage. No API key or Mac required.</p>
          <button disabled={busy} className={btn+'bg-white text-black'} onClick={signIn}>Sign in with ChatGPT</button>
        </>:<>
          <p>Plan access is available in the local edition. This website has no ChatGPT plan authorization.</p>
          <button aria-expanded={plan} className={btn+'rim-btn-steel'} onClick={()=>setPlan(!plan)}>Use a ChatGPT plan</button>
          {plan&&<p>Launch the personal edition on your own device. Open Colony AI there, choose Sign in with ChatGPT, and allow plan usage. Use Export save to move a colony. Never paste login codes here.</p>}
        </>}
      </section>
      <section className={box}>
        <strong className="text-[#f7c36e]">OpenAI API</strong>
        <p>Automatic advice on this device. API billing is separate from ChatGPT.</p>
        {show?<>
          <p className="text-xs text-[#f4cd9a]">Use a restricted personal key on a trusted device. Page scripts and extensions could read it. Sent only to OpenAI and held in memory until disconnected or reloaded.</p>
          <label className="block">OpenAI API key
            <input className={field} type="password" aria-label="OpenAI API key" value={key} autoCapitalize="none" spellCheck={false} autoComplete="off" disabled={busy} onChange={e=>setKey(e.target.value)}/>
          </label>
          <button className={btn+'rim-btn-brass'} disabled={busy||!key.trim()} onClick={check}>Check key</button>
        </>:<button className={btn+'rim-btn-brass'} disabled={busy} onClick={()=>setShow(true)}>Connect API</button>}
      </section>
      {(busy||show)&&<button className={btn+'rim-btn-steel'} onClick={()=>{if(busy&&!show)void local('logout').catch(()=>{});cancel()}}>Cancel connection</button>}
    </>}
    <p data-testid="phone-status" className="text-[#abdfca] break-words" role="status">{status}</p>
  </div>
}
