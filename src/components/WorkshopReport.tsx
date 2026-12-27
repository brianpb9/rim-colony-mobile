import {foremanReport} from '../game/ai/jobForeman';
import {useState} from 'react';
import type { GameState } from '../game/types';
import { industryPaused, industryStatus, setIndustryPaused } from '../game/autoIndustry';
import { deliveryStatus } from '../game/ai/stockDelivery';
import { isAtCamp } from '../game/character/journey';

export function WorkshopReport({s,save}:{s:GameState;save:()=>void}){
  const active=s.autopilot?.enabled;
  const paused=industryPaused(s);
  const crew=s.pawns.filter(p=>p.faction==='colony'&&!p.dead&&isAtCamp(p));
  const [open,toggle]=useState(false);
  const cargo=open?deliveryStatus(s):[];
  const orders=open?foremanReport(s):[];
  return <details onToggle={e=>toggle(e.currentTarget.open)} className="rounded-xl border border-[#556970] bg-[#17272c] px-3 text-sm" data-testid="workshop-report">
    <summary className="min-h-11 py-3 text-[#ffd18d] font-bold cursor-pointer">
      Team &amp; deliveries · {s.stockDelivery?.items?.length||0} pending
    </summary>
    <div className="pb-3 space-y-2">
      <p className="text-[#b0e3d4]">{industryStatus(s)}</p>
      {active&&<button type="button" className="rim-btn-steel min-h-11 px-3 rounded-xl w-full" onClick={()=>{
        setIndustryPaused(s,!paused);save();
      }}>{paused?'Resume workshop':'Pause workshop'} automation</button>}
      <p>Autopilot can build a sewing table and make work gear when supplies and conditions allow. Manual orders stay in your hands.</p>
      {orders.length>0&&<div className="space-y-2">
        <b className="text-[#ffd18d]">Assigned orders</b>
        {orders.map((o,i)=><div key={i} className="rounded-lg bg-black/25 p-2 leading-snug">
          <b>{o.worker||'Unassigned'} · {o.title}</b>
          {o.x!=null&&o.y!=null&&<span> ({o.x}, {o.y})</span>}
          <p className="text-[#b0e3d4]">{Math.floor(o.progress*100)}% · {o.reason}</p>
        </div>)}
      </div>}
      <ul className="divide-y divide-white/10">{crew.map(p=><li key={p.id} className="py-2 break-words">
        <b className="text-[#ffd18d]">{p.name}</b> · {p.downed?'Needs help':p.drafted?'In combat':p.job.label||p.job.type}
      </li>)}</ul>
      <p className="font-semibold">Stockpile Zone</p>
      {cargo.length?cargo.map((line,i)=><p key={i}>{line}</p>):<p>No workshop deliveries waiting.</p>}
    </div>
  </details>
}
