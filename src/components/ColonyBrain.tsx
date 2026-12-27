import { PhoneBrain,phoneLink,tickPhone,stopPhone } from './PhoneBrain';
import { useSyncExternalStore } from 'react';
import { isCompanion, linkView, paired, requestCouncil, subscribeLink } from './councilLink';
import { PairPanel } from './PairCouncils';
import { MobilePlan } from './MobilePlan';
import { tickMobilePlan, stopMobilePlan, mobilePlanActive } from '../game/ai/mobilePlan';
import { useEffect, useReducer, useRef, useState } from 'react';
import type { GameState } from '../game/types';
import { acceptAdvice, acceptLiveAdvice, adviceLabel, briefFor, clearAdvice, crewFor } from '../game/ai/adviser';
import { handsFreeActive } from '../game/ai/living';

const models={'gpt-6.2-sol':'GPT-6.2 Sol','gpt-6-luna':'GPT-6 Luna',default:'Account default'};
type Model=keyof typeof models;
type Roles={leader:Model;members:Model|'local'};
const preferences='rimfront.council.models.v1';
const isModel=(m:unknown):m is Model=>typeof m==='string'&&Object.hasOwn(models,m);
function loadRoles():Roles {
  try {
    const r=JSON.parse(localStorage.getItem(preferences)??'null');
    if(isModel(r?.leader)&&(r?.members==='local'||isModel(r?.members)))return {leader:r.leader,members:r.members};
  } catch { /* private storage */ }
  return {leader:'gpt-6.2-sol',members:'gpt-6-luna'};
}
type Session={
  roles:Roles; grant:number; next:number; count:number; note:string;
  report?:string; crewNote?:string;
  request?:AbortController;
};
const running=new WeakMap<GameState,Session>();
const redraw=new WeakMap<GameState,()=>void>();
const companion=()=>isCompanion()||paired();
export function stopCouncil(s:GameState){
  stopPhone(s);
  running.get(s)?.request?.abort();
  running.delete(s);
  stopMobilePlan(s);
  clearAdvice(s);
}
function activeSession(s:GameState){
  const link=running.get(s);
  if(link&&(!companion()||!handsFreeActive(s)||s.living?.sessions!==link.grant||s.gameOver||s.victory)){
    stopCouncil(s);
    return;
  }
  return link;
}

// Poll the local scheduler only while connected. Network latency never holds a frame.
export function councilTick(s:GameState){
  if(tickPhone(s))return;
  const link=activeSession(s);
  if(!link||(!link.request&&(link.count>=6||!Number.isFinite(link.next))))return tickMobilePlan(s);
  if(link.request||link.count>=6||document.hidden||performance.now()<link.next)return;
  link.next=performance.now()+2000;
  if(!companion())return stopCouncil(s);
  const brief=briefFor(s);
  if(brief.meals<brief.crew*2||brief.wood<(s.autonomy?.policy.reserve??0)){
    link.note='Local AI is restoring food and wood reserves first.';
    return;
  }
  if(brief.options.length<2){
    if(!adviceLabel(s))link.note='Waiting for two safe jobs to compare.';
    return;
  }
  const req=new AbortController();
  link.request=req;
  delete link.report;delete link.crewNote;
  link.note='Choosing a shift from '+brief.options.map(o=>o.job).join(', ')+'…';
  link.next=performance.now()+300000;
  const timer=setTimeout(()=>req.abort(),70000);
  const {leader,members}=link.roles;
  const options=members==='local'?{}:{members,crewOptions:crewFor(s,brief)};
  void requestCouncil(JSON.stringify({...brief,model:leader,...options}),req.signal)
    .then(async res=>{
      if(res.status===429){
        link.note='Council limit reached. Local AI continues. Try again later.';
        link.next=Infinity;
        return;
      }
      if(!res.ok)throw Error('Unavailable');
      const {choice,reason,worker,workerReason,memberFailed,used}=await res.json();
      if(activeSession(s)!==link||req.signal.aborted)return;
      link.count+=used===2?2:1;
      const valid=!document.hidden && acceptLiveAdvice(s,brief,choice,reason,worker);
      link.note=valid?'One shift suggested.':'Conditions changed. The crew kept its current plan.';
      if(valid){
        link.report=reason;
        link.crewNote=memberFailed?'Crew model unavailable. Local AI selected the worker.':
          workerReason??(members==='local'?'Local AI selected the worker.':'Only one eligible worker. No second request needed.');
      }
    }).catch(()=>{
      if(activeSession(s)===link){
        link.note='Adviser unavailable. Check the Mac connection, ChatGPT sign-in and usage limits. Local AI continues.';
        link.next=Infinity;
      }
    }).finally(()=>{clearTimeout(timer);delete link.request;redraw.get(s)?.()});
}

type Brief=ReturnType<typeof briefFor>;
function CopyAdvice({s}:{s:GameState}){
  const [brief,setBrief]=useState<Brief>();
  const text=useRef<HTMLTextAreaElement>(null);
  const selectAll=()=>{
    const el=text.current;
    if(!el)return;
    el.focus({preventScroll:true});
    // WebKit places the caret at the touch location after dispatching click.
    requestAnimationFrame(()=>{if(el.isConnected)el.setSelectionRange(0,el.value.length)});
  };
  const [answer,setAnswer]=useState('');
  const [msg,note]=useState('');
  const prompt=brief?'Pick the next routine job for this survival game. Priority 1 is highest. Raw is uncooked food. Reply with JSON only: {"choice":0,"reason":"short English reason"}. Use the zero-based option index. '+JSON.stringify(brief):'';
  const apply=()=>{
    if(!brief)return;
    try{
      const data=JSON.parse(answer);
      if(!Number.isInteger(data?.choice)||typeof data.reason!=='string'||!data.reason.trim()||!brief.options[data.choice])throw Error();
      note(acceptAdvice(s,brief,data.choice,data.reason)?'Suggestion received for one shift.':'The situation changed. Make a fresh brief.');
      setBrief(undefined);setAnswer('');redraw.get(s)?.();
    }catch{note('Paste only the requested JSON object.')}
  };
  return <details className="mt-2">
    <summary className="cursor-pointer min-h-11 py-3 font-bold text-[#f7c36e]">Ask your own AI app</summary>
    <p>Manual exchange. Pause first to keep the choices valid. Only work options and colony totals are included.</p>
    <button type="button" onClick={()=>{
      const b=briefFor(s);setAnswer('');setBrief(b.options.length>=2?b:undefined);
      note(b.options.length>=2?'':'Try again when two safe jobs are available.');
    }}>Prepare brief</button>
    {brief&&<>
      <textarea className="mt-2 w-full text-base bg-black/20 p-2 select-text" readOnly ref={text} aria-label="Shift brief" value={prompt} onClick={selectAll} onFocus={selectAll}/>
      <button type="button" onClick={async()=>{
        try{await navigator.clipboard.writeText(prompt);note('Copied. Ask your AI app, then paste its reply here.')}
        catch{selectAll();note('Select and copy the text above.')}
      }}>Copy brief</button>
      {msg.startsWith('Select and copy')&&<button type="button" onClick={selectAll}>Select all text</button>}
      <textarea aria-label="Suggestion JSON" className="mt-2 w-full text-base bg-black/20 p-2 select-text" maxLength={400} value={answer} onChange={e=>setAnswer(e.target.value)} placeholder="Paste the JSON reply"/>
      <button type="button" disabled={!answer} onClick={apply}>Use one suggestion</button>
    </>}
    <p role="status">{msg}</p>
  </details>
}
export function ColonyBrain({s,settings=false,startPilot}:{s:GameState;settings?:boolean;startPilot?:()=>void}){
  const [,draw]=useReducer(n=>n+1,0);
  useEffect(()=>{redraw.set(s,draw);return ()=>{redraw.delete(s)}},[s]);
  const connection=useSyncExternalStore(subscribeLink,linkView);
  const session=activeSession(s);
  const local=companion(), mac=isCompanion();
  const [mode,setMode]=useState<'apps'|'live'>(()=>!mobilePlanActive(s)&&(local||connection.stage!=='off')?'live':'apps');
  const allowPair=location.hostname!=='appassets.androidplatform.net';
  const showLive=settings?allowPair&&mode==='live':local;
  const [roles,set]=useState<Roles>(()=>session?.roles??loadRoles());
  const change=(next:Roles)=>{
    set(next);
    try{localStorage.setItem(preferences,JSON.stringify(next))}catch{ /* use in this page only */ }
  };
  const live=adviceLabel(s);
  const active=handsFreeActive(s);
  const phone=phoneLink(s);
  const on=!!session&&Number.isFinite(session.next)&&(session.count<6||!!session.request);
  const mayor=s.pawns.find(p=>!p.dead&&s.mayorId===p.id);
  const mayorName=mayor?'Mayor · '+mayor.name:'Colony leader';
  const choices=(Object.keys(models) as Model[]).map(m=><option key={m} value={m}>{models[m]}</option>);
  const style='block text-base w-full min-h-11 bg-[#25373e] px-2 rounded-lg border border-white/15 mt-1 disabled:opacity-90';
  return <section aria-label="Colony brain" className={settings?'text-sm bg-[#11191C]/80 rounded-xl p-3 space-y-2':'text-[13px] border-t border-white/20 mt-3'}>
    <div className="flex items-center justify-between gap-1 mt-1">
      <strong className="text-[15px] text-[#f7c36e]">Colony brain</strong>
      <span className="text-[#aae5c7] font-bold">{phone&&(Number.isFinite(phone.next)&&phone.used<6||phone.pending)?phone.kind+(phone.pending?' · Thinking':phone.used?' · Connected':' · Waiting'):on?'Codex on':mobilePlanActive(s)?'Plan active':'Local AI'}</span>
    </div>
    {settings&&!mac&&!on&&location.hostname!=='appassets.androidplatform.net'&&<PhoneBrain s={s} startPilot={startPilot} reset={()=>stopCouncil(s)} update={draw}/>}
    {settings&&!phone&&!local&&<p className="text-[#c1d1d5] text-xs pt-2">Other options · AI apps require copy and paste. Live requires a Mac.</p>}
    {settings&&allowPair&&!phone&&<div className="grid grid-cols-2 gap-1.5">
      {(['apps','live'] as const).map(id=><button key={id} type="button" aria-pressed={mode===id}
        onClick={()=>setMode(id)} className={'min-h-11 rounded-xl px-2 font-bold text-sm '+(id===mode?'rim-btn-brass':'rim-btn-steel')}>
        {id==='apps'?'AI apps':'Live · Mac'}</button>)}
    </div>}
    {!phone&&showLive&&local?<><div className="grid gap-2 mt-2 mb-2">
      <label className="block"><b>{mayorName}</b> · chooses the job
        <select aria-label="Leader model" className={style} disabled={on} value={roles.leader} onChange={e=>change({...roles,leader:e.target.value as Model})}>
          {choices}
        </select>
      </label>
      <label className="block"><b>Crew members</b> · choose who takes it
        <select aria-label="Crew model" className={style} disabled={on} value={roles.members} onChange={e=>change({...roles,members:e.target.value as Roles['members']})}>
          {choices}<option value="local">Local AI</option>
        </select>
      </label>
    </div>
    <p>Uses your own ChatGPT allowance. One council every five minutes, up to six model calls per launch. Shares stocks, job options and anonymous skill, rest and food scores. Local AI handles emergencies.</p>
    {!active&&<p className="text-[#f7c36e]">Turn on Autopilot first. Your model choices are saved on this device.</p>}
    {mobilePlanActive(s)&&<p className="text-[#f7c36e]">Enabling live advice ends your current shift plan.</p>}
    {active&&<button className="min-h-11 px-3 w-full rounded-lg rim-btn-steel font-bold" type="button" onClick={()=>{
        stopCouncil(s);
        if(!on){
          running.set(s,{roles,grant:s.living!.sessions,count:0,next:0,note:'Waiting for safe work.'});
          councilTick(s);
        }
        draw();
      }}>{on?'Use local AI':'Enable Codex adviser'}</button>}
    {session&&<div role="status">
      <p>{session.count} / 6 calls · {session.note}{!on&&session.count>=6?' Session complete. Local AI continues.':''}</p>
      {session.report&&<p><b>Leader</b> · {session.report}</p>}
      {session.crewNote&&<p><b>Crew</b> · {session.crewNote}</p>}
    </div>}
    </>:null}
    {live&&<p className="text-[#aae5c7]">{session?.report?live.split(' · '+session.report)[0]:live}</p>}
    {settings&&!showLive&&on&&<p>Use local AI under Live · Mac before applying an app plan.</p>}
    {!phone&&(!showLive||!settings)&&!on&&<MobilePlan s={s} settings={settings} onChange={draw}/>}
    {settings&&!phone&&showLive&&(mac?<a href="/#pair" target="_blank" rel="noopener noreferrer" className="rim-btn-steel rounded-xl flex items-center justify-center min-h-11 px-3 font-bold text-sm">Pair a phone</a>:<PairPanel/>)}
    {active&&!phone&&(!showLive||!settings)&&!on&&!mobilePlanActive(s)&&<CopyAdvice s={s}/>}
  </section>
}
