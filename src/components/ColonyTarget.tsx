import {nextMilestone} from '../game/ai/milestones';
import {getColonyIndex} from '../game/colonyIndex';
import type {GameState} from '../game/types';
import {neighborhoodStatus} from '../game/ai/neighborhood';
import {supplyReport} from '../game/ai/supplyJobs';
import {focusLabel} from '../game/ai/adviser';

export function ColonyTarget({s}:{s:GameState}){
  const goal=nextMilestone(s),idx=getColonyIndex(s),n=idx.structureCounts;
  const workers=s.pawns.filter(p=>p.faction==='colony'&&!p.dead);
  const phases:[string,boolean][]=[
    ['Sheltered beds · '+idx.shelteredBeds+'/'+workers.length,idx.shelteredBeds>=workers.length],
    ['Research desk',!!n.research_bench],
    ['Electricity',!!s.research.unlocked.electricity],
    ['Solar panel & battery',!!n.solar_panel&&!!n.battery],
    ['Ship reactor',!!n.ship_reactor],
    ['Board and defend',!!s.victory]
  ];
  const focus=focusLabel(s);
  return <div className="space-y-2 rounded-xl border border-[#476364] bg-[#16272c] px-3 py-2 text-sm leading-snug" data-testid="colony-target">
    <div className="flex gap-1 items-center justify-between flex-wrap">
      <span className="text-[#8bd2bf] text-xs font-bold tracking-wide uppercase">Colony goal</span>
      {goal.progress&&<span className="text-xs text-[#f5cb8d]">{goal.progress}</span>}
    </div>
    <p className="font-bold text-[#ffd18d]">{goal.title}</p>
    <p>{goal.detail}</p>
    {focus&&<p className="text-[#b3e8df]">{focus}</p>}
    <details><summary className="cursor-pointer py-3 min-h-11 font-semibold">Route to launch</summary>
      <ul className="space-y-2">{phases.map(([label,done])=>
        <li key={label} className={done?'text-[#b4e7da]':'text-[#c4d1d3]'}>{done?'✓':'○'} {label}</li>)}</ul>
      <p className="mt-2">You decide when to launch. Keep the reactor powered, board the crew and defend against three waves.</p>
    </details>
    <details><summary className="cursor-pointer py-3 min-h-11 font-semibold">Supply &amp; construction</summary>
      <p>{neighborhoodStatus(s)}</p>
      {supplyReport(s).map((x,i)=><p key={i} className="mt-2">{x}</p>)}
    </details>
  </div>
}
