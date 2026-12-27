import { professions, professionOf, skillNames } from '../crew';
import type { GameState,Pawn,SkillKey } from '../types';
import { availableForAssignment } from '../character/journey';
import { SECONDS_PER_DAY } from '../constants';

function favorite(p:Pawn) {
  const role=professionOf(p);
  const score=(key:SkillKey)=>(p.passions?.[key]??0)*5+(key===role.skill?3:0)+Math.min(10,p.skills[key])*.2;
  return professions.reduce((best,j)=>score(j.skill)>score(best.skill)?j:best,role);
}
export function setAim(s:GameState,p:Pawn,skill?:SkillKey,wait=false) {
  const key=skill??favorite(p).skill;
  p.aim={skill:key,guided:!!skill,level:Math.min(20,p.skills[key]+1),until:wait?s.gameTime+SECONDS_PER_DAY:0};
}
export function direction(s:GameState,p:Pawn) {
  const goal=professions.find(j=>j.skill===p.aim?.skill)??favorite(p);
  const key=goal.skill;
  const level=p.aim?.level??Math.min(20,p.skills[key]+1);
  const wait=(p.aim?.until??0)>s.gameTime;
  const teacher=s.pawns.find(q=>q!==p && availableForAssignment(s,q) && !q.drafted && !q.bleeding &&
    q.skills[key]>=Math.max(6,p.skills[key]+2));
  const busy=p.drafted||s.defense;
  const disabled=goal.job && (!p.roles[goal.job]||p.priorities?.[goal.job]===0);
  const blocked=wait?'Reconsider after a day':!availableForAssignment(s,p)?'Away or recovering':
    busy?'Protect the camp first':p.bleeding || p.rest<=10?'Recover first':
    !teacher && disabled?'Enable '+skillNames[key]+' work or find a mentor':undefined;
  const next=teacher && p.skills[key]<12 ? 'Ask '+teacher.name+' for a lesson in '+skillNames[key].toLowerCase() :
    p.skills[key]>=level?'Pass on '+skillNames[key].toLowerCase()+' or try a new role':
    'Practice '+skillNames[key].toLowerCase()+' when work is available';
  return {goal,level,wait,blocked,next,memory:p.memories?.find(m=>m.otherId)?.summary};
}
