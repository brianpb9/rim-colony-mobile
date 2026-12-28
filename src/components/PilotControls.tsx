import {ColonyTarget} from './ColonyTarget';
import { permitRecovery, remoteRecovery, unburiedResident, outsideRecoveryArea } from '../game/ai/burial';
import { ColonyBrain } from './ColonyBrain';
import { ChevronDown, Compass, Play, X } from 'lucide-react';
import type { GameState } from '../game/types';
import { clockSpeed, pilotReport } from '../game/ai/autopilot';
import { handsFreeActive } from '../game/ai/living';
import { eventInbox } from '../game/ai/handsFree';
import { useEffect, useRef, useState } from 'react';

const diff=(n:number)=>(n>0?'+':'')+n;
export function PilotControls({s,begin,stop,speed,save}:{s:GameState;begin:()=>void;stop:()=>void;speed:(s:1|2|3|5)=>void;save:()=>void}) {
  const [open,set]=useState(false);
  const close=()=>set(false);
  const active=handsFreeActive(s);
  const report=pilotReport(s);
  const distant=active?s.pawns.filter(p=>unburiedResident(p)&&outsideRecoveryArea(s,p)):[];
  const node=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if (!open) return;
    const out=(e:PointerEvent)=>{if(!node.current?.contains(e.target as Node))close()};
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};
    addEventListener('pointerdown',out,true);
    addEventListener('keydown',esc);
    return ()=>{removeEventListener('pointerdown',out,true);removeEventListener('keydown',esc)};
  },[open]);
  return <>
    <button className={'rf-auto-button'+(active?' rf-auto-on':'')} type="button" data-testid="autopilot"
      aria-label={active?'Take over':'Autopilot'} onClick={active?stop:begin}>
      {active?<><span>Autopilot · {s.speed?s.speed+'×':'Ⅱ'}</span><strong>Take over</strong></>:
        <strong><Play fill="currentColor" size={13}/>Autopilot</strong>}
    </button>
    <div ref={node}>
      <button type="button" className="rf-auto-clock" aria-expanded={open} aria-label="Speed and Autopilot settings"
        onClick={()=>set(!open)}>{clockSpeed(s)}×<ChevronDown size={12}/></button>
      {open&&<div role="dialog" aria-label="Colony pace" className="rf-auto-sheet rim-panel-warm">
        <header><strong>Simulation speed</strong><button onClick={close} aria-label="Close"><X size={18}/></button></header>
        <div className="flex gap-1">{([1,2,3,5] as const).map(k=><button key={k} aria-pressed={s.speed===k} aria-label={'Set speed '+k+'x'}
          onClick={()=>{speed(k);close()}}>{k}×</button>)}</div>
        <h3>Autopilot {active?'on':'off'}</h3>
        <p>Gather supplies, build, defend camp and tend wounds. No tribute by default. Your work limits still apply.</p>
        <p>Check Watch for permissions and Plans for individual jobs. Autopilot resumes on this colony. Manual pauses stay paused.</p>
        {active && <>
          <ColonyTarget s={s}/>
          <ColonyBrain s={s}/>
          {distant.length>0&&<p className="text-[#f7c36e]">Outside the work area · {distant.map(p=>p.name).join(', ')}. Allow recovery trips or provide a grave.</p>}
          <label className="flex min-h-11 items-center gap-2">
            <input className="w-5 h-5 shrink-0" type="checkbox" checked={remoteRecovery(s)}
              onChange={e=>{permitRecovery(s,e.target.checked);save()}}/>
            <span>Allow safe recovery trips beyond the work area for fallen residents this session</span>
          </label>
        </>}
        {s.autopilot?.enabled&&<label className="flex min-h-[44px] items-center gap-2" data-testid="pilot-gates-toggle"><input className="w-5 h-5 shrink-0" type="checkbox"
          checked={!!s.autopilot.invite} onChange={e=>{s.autopilot!.invite=e.target.checked;save()}}/>
          <span>Open Gates: welcome safe lone wanderers when spare bed &amp; meals allow</span></label>}
        {active&&eventInbox(s).slice(0,2).map(i=><p key={i.id}><strong>{i.title}</strong> · {i.detail}</p>)}
        {report&&<>
          <h3>While you were away · Since day {report.day}</h3>
          <p>{report.projects} projects ready · {diff(report.wood)} wood · {diff(report.meals)} meals</p>
          <p>{report.arrivals.length?'Joined · '+report.arrivals.join(', '):'No new arrivals'} · {report.lost} lost</p>
          {report.recent.map(e=><p key={e.id}>{e.text}</p>)}
        </>}
        <button onClick={()=>{(active?stop:begin)();close()}}>{active?'Take over':'Start Autopilot'}</button>
      </div>}
    </div>
  </>;
}
