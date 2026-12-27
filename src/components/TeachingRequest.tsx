import { useState } from 'react';
import { skillNames } from '../game/crew';
import type { GameState } from '../game/types';
import { handsFreeActive } from '../game/ai/living';
import { pendingRequest,requestTeaching,teachingOptions,teachingStatus } from '../game/ai/knowledge';

export function TeachingRequest({s,save}:{s:GameState;save:()=>void}){
  const [chosen,choose]=useState('');
  const opts=teachingOptions(s),active=pendingRequest(s);
  const pick=opts.find(o=>o.skill===chosen)??opts[0];
  const note=teachingStatus(s);
  return <section aria-label="Teach a backup" className="space-y-2 text-sm bg-black/20 rounded-xl p-3 min-w-0">
    <h4 className="font-bold text-[#F6C878]">Teach a backup</h4>
    {note&&<p className="text-[#ACE1CC]">{note}</p>}
    {active?<button type="button" className="min-h-11 w-full rim-btn-steel rounded-xl" onClick={()=>{
      if(s.workshop)delete s.workshop.request;
      save();
    }}>Withdraw request</button>:pick?<>
      <p>Only one resident knows this skill at level 6 or above. {pick.sponsor.name} can ask them to train a backup.</p>
      <select aria-label="Skill to pass on" className="w-full min-h-11 bg-[#25373e] text-base rounded-lg px-2"
        value={pick.skill} onChange={e=>choose(e.target.value)}>
        {opts.map(o=><option key={o.skill} value={o.skill}>{skillNames[o.skill]}</option>)}
      </select>
      <p className="font-semibold">{pick.teacher.name} · {pick.teacher.skills[pick.skill]} → {pick.student.name} · {pick.student.skills[pick.skill]}</p>
      <button type="button" className="w-full min-h-11 rim-btn-brass rounded-xl font-bold"
        onClick={()=>{if(requestTeaching(s,pick.skill))save()}}>Request one lesson</button>
    </>:<p>No willing pair with a single specialist and a two-level gap at camp.</p>}
    {(active||pick)&&<p className="text-xs leading-relaxed text-[#AEC0C1]">
      {handsFreeActive(s)?'Autopilot':'Start Autopilot to let the pair meet'} · Six seconds together costs the teacher 2 rest. Rivals can refuse. Progress is not guaranteed.
    </p>}
  </section>
}
