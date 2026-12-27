import { useEffect, useReducer, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { GameState } from '../game/types';
import { SECONDS_PER_DAY } from '../game/constants';
import { apps, applyMobilePlan, crewCode, crewRules, jobCode, jobNames, mobilePlanStatus,
  planAllowed, stopMobilePlan, strategyBrief, type Provider } from '../game/ai/mobilePlan';

const field='block w-full min-h-11 min-w-0 text-base bg-[#25373e] px-2 rounded-lg border border-white/15 mt-1';
const button='w-full min-h-11 px-2 rounded-lg rim-btn-steel font-bold flex items-center justify-center gap-1';
const preferenceKey='rimfront.plan.apps.v1';
type Apps={jobs:Provider;crew:Provider|'local'};
function validApps(value:unknown):value is Apps {
  const prefs=value as Partial<Apps>|null;
  return !!prefs&&typeof prefs.jobs==='string'&&Object.hasOwn(apps,prefs.jobs)&&
    typeof prefs.crew==='string'&&(prefs.crew==='local'||Object.hasOwn(apps,prefs.crew));
}
function preferences():Apps {
  try{
    const prefs=JSON.parse(localStorage.getItem(preferenceKey)??'null');
    if(validApps(prefs))return {jobs:prefs.jobs,crew:prefs.crew};
  }catch{ /* Storage may be disabled. */ }
  return {jobs:'ChatGPT',crew:'local'};
}
const choices=(Object.keys(apps) as Provider[]).map(app=><option key={app}>{app}</option>);

function Exchange({s,app,role,answer,set}:{s:GameState;app:Provider;role:'jobs'|'crew';answer:string;set:(value:string)=>void}){
  const [status,message]=useState('');
  const [fallback,show]=useState('');
  const text=useRef<HTMLTextAreaElement>(null);
  const jobs=role==='jobs';
  function select(){
    const el=text.current;
    if(!el)return;
    el.focus({preventScroll:true});
    requestAnimationFrame(()=>{if(el.isConnected)el.setSelectionRange(0,el.value.length)});
  }
  async function copy(){
    const prompt=strategyBrief(s,role);
    try{
      await navigator.clipboard.writeText(prompt);
      show('');
      message('Copied. Paste into '+app+', then bring the code back here.');
    }catch{
      show(prompt);
      message('Select and copy this brief manually.');
      requestAnimationFrame(select);
    }
  }
  return <div className="space-y-2 min-w-0">
    <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2">
      <button type="button" onClick={copy} className={button}>{jobs?'Copy strategy brief':'Copy crew brief'}</button>
      <a href={apps[app]} className={button} target={location.hostname==='appassets.androidplatform.net'?'_self':'_blank'} rel="noopener noreferrer" referrerPolicy="no-referrer">
        Open {app}<ExternalLink size={14} aria-hidden/>
      </a>
    </div>
    {typeof navigator.share==='function'&&<button type="button" className={button} onClick={async()=>{
      try{
        await navigator.share({text:strategyBrief(s,role)});
        message('Paste the short reply below when ready.');
      }catch(error){
        if(!(error instanceof Error&&error.name==='AbortError'))message('Sharing unavailable. Copy the brief instead.');
      }
    }}>Share {jobs?'strategy':'crew'} brief…</button>}
    {status&&<p role="status" className="text-[#A9DBCC]">{status}</p>}
    {fallback&&<>
      <textarea readOnly ref={text} aria-label={jobs?'Strategy brief':'Crew brief'} className={field+' select-text min-h-20'}
        value={fallback} onFocus={select} onClick={select}/>
      <button type="button" className={button} onClick={select}>Select all text</button>
    </>}
    <label className="block">{jobs?'Job order code':'Worker code'}
      <input type="text" aria-label={jobs?'Job order code':'Worker code'} className={field+' select-text'} autoComplete="off" spellCheck={false} autoCapitalize="off"
        placeholder={jobs?'RF1 cook harvest build':'CREW1 rested'} value={answer} onChange={e=>set(e.target.value)}/>
    </label>
    {jobs?<p className="text-xs text-[#B5C7CA]">Type RF1 followed by any of these jobs in order, once each. Build, cook, harvest, mine, research, chop.</p>:
      <p className="text-xs text-[#B5C7CA]">Type CREW1 followed by skilled, rested or balanced.</p>}
  </div>;
}

export function MobilePlan({s,settings=false,onChange}:{s:GameState;settings?:boolean;onChange?:()=>void}){
  const [,draw]=useReducer(n=>n+1,0);
  const [{jobs:provider,crew:worker},setApps]=useState(preferences);
  const changeApps=(next:Apps)=>{
    if(!validApps(next))return;
    setApps(next);
    try{localStorage.setItem(preferenceKey,JSON.stringify({jobs:next.jobs,crew:next.crew}))}
    catch{ /* Keep choices for this view in private mode. */ }
  };
  const [order,edit]=useState('');
  const [crew,editCrew]=useState('');
  const [days,duration]=useState(3);
  const [status,message]=useState('');
  const plan=mobilePlanStatus(s);
  const [open,expand]=useState(settings||!!plan);
  const jobs=jobCode(order),rule=worker==='local'?'local':crewCode(crew);
  const allowed=planAllowed(s);
  useEffect(()=>{
    if(!plan)return;
    const timer=window.setInterval(()=>{
      if(!mobilePlanStatus(s)){message('Plan ended. Local AI has the next shift.');onChange?.()}
      draw();
    },1000);
    return ()=>window.clearInterval(timer);
  },[s,plan]);
  function apply(){
    const ok=applyMobilePlan(s,order,worker==='local'?undefined:crew,days);
    if(ok){
      edit('');editCrew('');message('');
      draw();onChange?.();
    }else message('Check the codes and turn on Autopilot first.');
  }
  function revoke(){
    stopMobilePlan(s);
    message('Plan revoked. Existing jobs can finish.');
    onChange?.();
  }
  return <details className="mt-2 border-t border-white/15 min-w-0 [overflow-wrap:anywhere]" open={open}
    onToggle={e=>expand(e.currentTarget.open)}>
    <summary className="cursor-pointer min-h-11 py-3 font-bold text-[#F7C36E]">
      Plan several shifts{plan?' · Active':''}
    </summary>
    <div className="space-y-3 min-w-0 pb-2">
      {plan?<div className="space-y-2" role="status">
        <p className="font-semibold text-[#AAE5C7]">{plan.order.map(j=>jobNames[j]).join(' → ')}</p>
        <p>{crewRules[plan.crew]} · {Math.max(0,Math.ceil((plan.until-s.gameTime)*24/SECONDS_PER_DAY))}h left</p>
        <p>{plan.state} {plan.suggestions} suggested · {plan.completed} completed</p>
        {plan.result&&<p className="text-[#AAE5C7]">{plan.result}</p>}
        <button type="button" className={button} onClick={revoke}>Revoke plan</button>
      </div>:<>
        <p>Manual copy and paste. Opening an app does not connect your account. Copy a brief, ask your app and paste its reply here.</p>
        <details className="text-xs text-[#B5C7CA]">
          <summary className="cursor-pointer min-h-11 flex items-center font-bold text-[#9bd6e7]">What leaves this device?</summary>
          <p>Only stock totals, work options and anonymous crew scores go in the briefs. Opening an app sends no colony data. Only you send the brief. App choices are saved locally. No API key or sign-in details are stored here.</p>
        </details>
        <label className="block font-semibold">Leader · job order
          <select aria-label="Job order" className={field} value={provider} onChange={e=>changeApps({jobs:e.target.value as Provider,crew:worker})}>{choices}</select>
        </label>
        <Exchange key={'jobs-'+provider} s={s} app={provider} role="jobs" answer={order} set={edit}/>
        {!!order&&!jobs&&<p role="status" className="text-[#FFC995]">Use only the RF1 code with no duplicate jobs.</p>}
        <label className="block font-semibold">Crew · choose eligible workers
          <select aria-label="Choose between eligible workers" className={field} value={worker} onChange={e=>{changeApps({jobs:provider,crew:e.target.value as Provider|'local'});editCrew('')}}>
            <option value="local">Local AI</option>{choices}
          </select>
        </label>
        {worker!=='local'&&<Exchange key={'crew-'+worker} s={s} app={worker} role="crew" answer={crew} set={editCrew}/>}
        {worker!=='local'&&crew&&!rule&&<p role="status" className="text-[#FFC995]">Use only one CREW1 code.</p>}
        <label className="block font-semibold">Plan duration
          <select aria-label="Plan duration" className={field} value={days} onChange={e=>duration(Number(e.target.value))}>
            {[1,2,3].map(n=><option key={n} value={n}>{n} in-game day{n>1?'s':''}</option>)}
          </select>
        </label>
        {jobs&&rule&&<p className="text-[#AAE5C7]">{jobs.map(j=>jobNames[j]).join(' → ')} · {crewRules[rule]}</p>}
        {!allowed&&<p className="text-[#F7C36E]">Turn on Autopilot to apply a plan.</p>}
        <button type="button" className="min-h-11 w-full rounded-lg rim-btn-brass font-bold disabled:opacity-50"
          disabled={!allowed||!jobs||!rule} onClick={apply}>Apply shift plan</button>
        {status&&<p role="status">{status}</p>}
      </>}
      <p className="text-xs text-[#B5C7CA]">Only close decisions between safe routine jobs can change. Urgent needs and your work priorities come first. Taking over or reloading ends the plan.</p>
    </div>
  </details>;
}
