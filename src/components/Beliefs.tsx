import { useState } from 'react';
import { Flame, HandHeart, MessagesSquare, Pickaxe } from 'lucide-react';
import type { GameState } from '../game/types';
import { SECONDS_PER_DAY } from '../game/constants';
import { beliefRoster, beliefState, causes, creeds, practicePrice, practices, signAccord, sponsorPractice, willingToAttend, type Practice } from '../game/world/beliefs';

const icons={lantern:Flame,commons:HandHeart,free:Pickaxe};
const panel='rounded-xl border border-white/10 bg-black/20 p-3 space-y-2';
const button='min-h-11 rounded-xl px-2 font-bold flex items-center justify-center gap-1.5';
const colors={lantern:'text-[#FCC675]',commons:'text-[#9BDFC2]',free:'text-[#9BCFE8]'};

export function Beliefs({s,save}:{s:GameState;save:()=>void}){
  const [choice,setChoice]=useState<Practice>('vigil');
  const [error,showError]=useState('');
  const b=beliefState(s),m=b?.movement,rows=beliefRoster(s);
  const active=b?.practice&&b.practice.until>s.gameTime?b.practice:undefined;
  const invitees=rows.filter(row=>willingToAttend(s,row.p,choice));
  const name=(id:string)=>s.pawns.find(p=>p.id===id)?.name??'Former resident';
  const hours=(until:number)=>Math.max(0,Math.ceil((until-s.gameTime)*24/SECONDS_PER_DAY));
  const pledge=m?.accord&&!m.accord.broken;
  const breaking=m?.stage==='rebellion'&&!pledge;
  const changed=(ok:boolean)=>{
    showError(ok?'':'The situation changed. Check the current terms.');
    if(ok)save();
  };
  return <section aria-label="Beliefs and dissent" className="space-y-3 min-w-0">
    {m&&<div className={panel+' border-[#E6AF64]/40'}>
      <div className={'uppercase tracking-widest text-xs font-bold '+(breaking?'text-[#FFAC90]':'text-[#F6C878]')}>
        {pledge?'Truce':breaking?'Workers’ rebellion':'Petition'} · {m.members.length} supporters
      </div>
      <h3 className="font-bold text-lg leading-tight text-white">{causes[m.cause].name}</h3>
      <p>Speaker · {name(m.speaker)}<br/>Joined by {m.members.filter(id=>id!==m.speaker).map(name).join(', ')}</p>
      <p className="text-[#B3E8CD]">{causes[m.cause].fix}</p>
      <div className="text-xs leading-relaxed">
        <p>{m.clear} of {pledge?6:10} consecutive hours of relief{pledge?' · '+hours(m.accord!.until)+'h left':''}</p>
        {m.accord?.broken&&<p className="text-[#FFAC90]">The accord failed. Supporters lost trust.</p>}
        {breaking?<p>Supporters challenge the mayor. They slow Autopilot mining, tailoring and non-medical studies by 20%.</p>
          :pledge?<p>The crew has suspended escalation and slowdowns. Missing the deadline costs mood and trust.</p>
          :<p>After 12 hours, two supporters at 50 pressure can start a rebellion.</p>}
      </div>
      {!m.accord&&<>
        <p>Offer a truce for one day. Resolve the problem for six hours or lose mood and trust.</p>
        <button type="button" className={button+' w-full rim-btn-brass'} onClick={()=>changed(signAccord(s,m.started))}>Sign the accord</button>
      </>}
    </div>}
    <div className={panel}>
      <div className="flex items-center gap-2 justify-between flex-wrap">
        <h3 className="font-bold text-base text-[#F6C878]">Convictions</h3>
        {!m&&<span className="text-xs text-[#A8DCC7]">No active petition</span>}
      </div>
      <div className="divide-y divide-white/10">
        {rows.map(({p,creed,pressure,issue,reason})=>{
          const Icon=icons[creed];
          return <div key={p.id} className="py-2">
            <div className="flex gap-x-2 justify-between items-center flex-wrap">
              <strong>{p.name}</strong>
              <span className={'flex gap-1 items-center '+colors[creed]}><Icon size={15}/>{creeds[creed].name}</span>
            </div>
            {issue&&<div className="text-xs text-[#E7CBA5]">
              {reason??'Recovering'} · {pressure}/100 pressure
              <div className="h-1 rounded bg-white/10 mt-1">
                <div className="rounded h-full bg-[#E4AD61]" style={{width:pressure+'%'}}/>
              </div>
            </div>}
          </div>;
        })}
        {!rows.length&&<p>{s.crashPods?.some(pod=>!pod.landed)?'Waiting for the landing.':'No residents at camp.'}</p>}
      </div>
      <details className="text-xs leading-relaxed">
        <summary className="min-h-11 flex items-center font-semibold text-[#B0C9CF] cursor-pointer">What brings people together?</summary>
        {Object.entries(creeds).map(([key,c])=><p key={key} className="mb-2"><b>{c.name}</b> · {c.tenet}</p>)}
        <p>Trusted neighbors can change each other’s views. Distrust and low mood intensify hardship.
          Two adult workers at 24 pressure over the same issue can petition. Relief eases pressure every hour.</p>
      </details>
    </div>
    <div className={panel}>
      <div className="flex flex-wrap justify-between gap-x-2">
        <h3 className="text-base font-bold text-[#F6C878]">{active?practices[active.kind].name:'Community life'}</h3>
        <span className="text-[#B0C9CF]">{active?hours(active.until)+'h left':Math.floor(s.resources.silver)+' silver'}</span>
      </div>
      {!active&&<div className="grid grid-cols-2 gap-2">
        {(['vigil','forum'] as const).map(k=>{
          const Icon=k==='vigil'?Flame:MessagesSquare;
          return <button key={k} type="button" aria-pressed={choice===k} className={button+' '+(choice===k?'rim-btn-brass':'rim-btn-steel')}
            onClick={()=>{setChoice(k);showError('')}}><Icon size={16} className="shrink-0"/>{k==='vigil'?'Vigil':'Forum'}</button>;
        })}
      </div>}
      <p>{practices[active?.kind??choice].description}</p>
      {!active&&<p className="text-[#AFE0C8]">{invitees.length?'Interested · '+invitees.map(row=>row.p.name).join(', '):'No one is interested right now.'}</p>}
      <p className="text-xs text-[#B4C8CC]">Residents may join once during a break. Each participant gains 3 or 6 mood for a day.</p>
      {active?<p className="text-[#AFE0C8]">{active.attendance.length?'Joined · '+active.attendance.map(name).join(', '):'Waiting for the first volunteer.'}</p>:
        <button type="button" disabled={s.resources.silver<practicePrice||!invitees.length}
          className={button+' w-full rim-btn-steel disabled:opacity-50'}
          onClick={()=>changed(sponsorPractice(s,choice))}>Sponsor one day · {practicePrice} silver</button>}
    </div>
    {error&&<p role="status" className="text-[#FFAC90]">{error}</p>}
    {!!b?.history.length&&<div className={panel}>
      <h3 className="font-bold text-[#F6C878]">Camp voices</h3>
      {b.history.map((entry,i)=><p key={i} className="text-sm">{entry}</p>)}
    </div>}
  </section>;
}
