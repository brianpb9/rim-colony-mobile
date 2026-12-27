import { useReducer } from 'react';
import type { GameState, Pawn, SkillKey } from '../game/types';
import { professions, professionOf, skillNames } from '../game/crew';
import { setAim, direction } from '../game/ai/direction';

export function PersonalGoal({state,pawn:p}:{state:GameState;pawn:Pawn}) {
  const [,refresh]=useReducer(n=>n+1,0);
  if(p.faction!=='colony'||p.dead)return null;
  const x=direction(state,p);
  const act=(skill?:SkillKey,wait=false)=>{setAim(state,p,skill,wait);refresh()};
  return <section className="rounded-xl border border-[#416467] p-3 text-xs text-[#d2ded9] space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-1"><strong className="text-[#eabb70]">{professionOf(p).name} · Personal goal</strong>
      <span>{skillNames[x.goal.skill]} {p.skills[x.goal.skill]} / {x.level}</span></div>
    <p className="text-sm font-bold text-[#fff3dc]">{x.goal.ambition}</p>
    <p>Now · {p.job.label}</p><p>{x.blocked?'On hold · '+x.blocked:'Next · '+x.next}</p>
    {p.vacancy?.done && <p className="text-[#eabb70]">After the funeral · {p.vacancy.done}</p>}
    {x.memory && <p className="text-[#b2cecc]">{x.memory}</p>}
    <label className="block">Support a career
      <select aria-label="Support a career" className="mt-1 block w-full min-h-11 rounded-lg bg-[#182529] px-2 text-white"
        value={p.aim?.guided?p.aim.skill:''} onChange={e=>act((e.target.value||undefined) as SkillKey|undefined)}>
        <option value="">Let {p.name} choose</option>
        {professions.map(j=><option key={j.id} value={j.skill}>{j.name} · {j.ambition}</option>)}
      </select>
    </label>
    <div className="flex gap-2">
      <button className="rim-btn-steel flex-1 min-h-11 rounded-lg" onClick={()=>act(x.goal.skill)}>Support</button>
      <button className="rim-btn-steel flex-1 min-h-11 rounded-lg" onClick={()=>act(p.aim?.guided?x.goal.skill:undefined,!x.wait)}>{x.wait?'Resume goal':'Defer a day'}</button>
    </div>
  </section>;
}
