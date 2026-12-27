import { useEffect, useReducer, useState } from 'react';
import type { GameState } from '../game/types';
import { acceptAdvice, acceptLiveAdvice, adviceLabel, briefFor, clearAdvice } from '../game/ai/adviser';
import { handsFreeActive } from '../game/ai/living';

type Model='default'|'gpt-6.2-sol';
type Session={
  model:Model; grant:number; next:number; count:number; note:string;
  request?:AbortController;
};
const running=new WeakMap<GameState,Session>();
const redraw=new WeakMap<GameState,()=>void>();
const companion=()=>location.hostname==='127.0.0.1' &&
  !!document.querySelector('meta[name="rimfront-local-brain"][content="codex"]');

export function stopCouncil(s:GameState){
  running.get(s)?.request?.abort();
  running.delete(s);
  clearAdvice(s);
}
function activeSession(s:GameState){
  const link=running.get(s);
  if(link&&(!handsFreeActive(s)||s.living?.sessions!==link.grant||s.gameOver||s.victory)){
    stopCouncil(s);
    return;
  }
  return link;
}

// Poll the local scheduler only while connected. Network latency never holds a frame.
export function councilTick(s:GameState){
  const link=activeSession(s);
  if(!link||link.request||link.count>=6||document.hidden||performance.now()<link.next)return;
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
  link.count++;
  link.note='Asking Codex about '+brief.options.map(o=>o.job).join(', ')+'…';
  link.next=performance.now()+300000;
  const timer=setTimeout(()=>req.abort(),35000);
  void fetch('/brain',{method:'POST',mode:'same-origin',credentials:'omit',redirect:'error',
    signal:req.signal,headers:{'Content-Type':'application/json','X-RimFront':'council-v1'},
    body:JSON.stringify({...brief,model:link.model})})
    .then(async res=>{
      if(res.status===429){
        link.note='Council limit reached. Local AI continues. Try again later.';
        link.next=Infinity;
        return;
      }
      if(!res.ok)throw Error('Unavailable');
      const {choice,reason}=await res.json();
      if(activeSession(s)!==link||req.signal.aborted)return;
      const valid=!document.hidden && acceptLiveAdvice(s,brief,choice,reason);
      link.note=valid?'Codex proposed '+brief.options[choice].job+' for one shift.':
        'Conditions changed. The crew kept its current plan.';
    }).catch(()=>{
      if(activeSession(s)===link){
        link.note='Codex unavailable. Check ChatGPT sign-in and limits. Local AI continues.';
        link.next=Infinity;
      }
    }).finally(()=>{clearTimeout(timer);delete link.request;redraw.get(s)?.()});
}

type Brief=ReturnType<typeof briefFor>;
function CopyAdvice({s}:{s:GameState}){
  const [brief,setBrief]=useState<Brief>();
  const [answer,setAnswer]=useState('');
  const [msg,note]=useState('');
  const prompt=brief?'Pick the next routine job for this survival game. Priority 1 is highest. Raw is uncooked food. Reply with JSON only: {"choice":0,"reason":"short English reason"}. Use the zero-based option index. '+JSON.stringify(brief):'';
  const apply=()=>{
    if(!brief)return;
    try{
      const data=JSON.parse(answer);
      if(!Number.isInteger(data?.choice)||typeof data.reason!=='string'||!data.reason.trim()||!brief.options[data.choice])throw Error();
      note(acceptAdvice(s,brief,data.choice,data.reason)?'Suggestion received for one shift.':'The situation changed. Make a fresh brief.');
      setBrief(undefined);setAnswer('');
    }catch{note('Paste only the requested JSON object.')}
  };
  return <details className="mt-2">
    <summary className="cursor-pointer py-3 font-bold text-[#f7c36e]">Ask your own AI app</summary>
    <p>Manual exchange. Pause first to keep the choices valid. Only work options and colony totals are included.</p>
    <button type="button" onClick={()=>{
      const b=briefFor(s);setAnswer('');setBrief(b.options.length>=2?b:undefined);
      note(b.options.length>=2?'':'Try again when two safe jobs are available.');
    }}>Prepare brief</button>
    {brief&&<>
      <textarea className="mt-2 w-full bg-black/20 p-2 select-text" readOnly aria-label="Shift brief" value={prompt} onFocus={e=>e.currentTarget.select()}/>
      <button type="button" onClick={async()=>{
        try{await navigator.clipboard.writeText(prompt);note('Copied. Ask your AI app, then paste its reply here.')}
        catch{note('Select and copy the text above.')}
      }}>Copy brief</button>
      <textarea aria-label="Suggestion JSON" className="mt-2 w-full bg-black/20 p-2 select-text" maxLength={400} value={answer} onChange={e=>setAnswer(e.target.value)} placeholder="Paste the JSON reply"/>
      <button type="button" disabled={!answer} onClick={apply}>Use one suggestion</button>
    </>}
    <p role="status">{msg}</p>
  </details>
}
export function ColonyBrain({s}:{s:GameState}){
  const [,draw]=useReducer(n=>n+1,0);
  useEffect(()=>{redraw.set(s,draw);return ()=>{redraw.delete(s)}},[s]);
  const session=activeSession(s);
  const [model,set]=useState<Model>(session?.model??'default');
  const live=adviceLabel(s);
  const local=companion();
  const on=!!session&&Number.isFinite(session.next)&&(session.count<6||!!session.request);
  return <section aria-label="Colony brain" className="border-t border-white/20 mt-3">
    <h3>Colony brain · {on?'Codex':'Local AI'}</h3>
    {local?<><p>Codex uses your signed-in ChatGPT allowance. Shares job options and totals only. One suggestion every five minutes, up to six per launch. Local AI handles emergencies.</p>
      {!on&&<select aria-label="Council model" className="w-full min-h-11 bg-[#25373e] p-2 rounded-lg mb-1" value={model} onChange={e=>set(e.target.value as Model)}>
        <option value="default">Codex · Account default</option><option value="gpt-6.2-sol">Codex · GPT-6.2 Sol</option>
      </select>}
      <button type="button" onClick={()=>{
        stopCouncil(s);
        if(!on){
          running.set(s,{model,grant:s.living!.sessions,count:0,next:0,note:'Waiting for safe work.'});
          councilTick(s);
        }
        draw();
      }}>{on?'Use local AI':'Enable Codex adviser'}</button>
      {session&&<p role="status">{session.count} / 6 · {session.note}{!on&&session.count>=6?' Session complete. Local AI continues.':''}</p>}
    </>:<p>Automatic Codex advice is available in the private Mac edition.</p>}
    {live&&<p className="text-[#aae5c7]">{live}</p>}
    {!on&&<CopyAdvice s={s}/>}
  </section>
}
