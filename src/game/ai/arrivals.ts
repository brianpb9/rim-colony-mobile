import type {GameState,Pawn,SkillKey} from '../types';
import { getColonyIndex } from '../colonyIndex';
import { mealHeld } from '../story/campLife';
import { SECONDS_PER_DAY } from '../constants';

const ALLOWED_ARRIVAL_KINDS = new Set<string>(['wanderer', 'traveler_offer', 'chased_refugee', 'refugee']);

export function canWelcome(s:GameState) {
  const ev=s.pendingEvent;
  if(s.autopilot?.enabled!==true || s.autopilot.invite!==true || !ev || !ALLOWED_ARRIVAL_KINDS.has(ev.kind) ||
     (ev.pursuersCount ?? 0) > 0 || ev.candidate.dead || ev.candidate.downed ||
     ev.candidate.faction === 'trader' || s.pendingRaidNegotiation ||
     s.defense || s.pawns.some(p=>
       (p.id===ev.candidate.id && p.faction==='colony') ||
       (!p.dead && (p.faction==='colony' ? p.downed||p.bleeding>0 : (p.faction==='animal'||p.faction==='raider')&&!p.fleeing&&!p.downed))
     )) return false;
  const pop=s.pawns.filter(p=>p.faction==='colony'&&!p.dead).length;
  const idx=getColonyIndex(s);
  const hasBedCapacity = idx.shelteredBeds > pop || (idx.shelteredBeds === pop && (s.resources.wood ?? 0) >= 15);
  const effectiveFood = (s.resources.meal ?? 0) - mealHeld(s) + (s.resources.raw_food ?? 0) / 2;
  return pop<20 && !idx.fireTiles.length && hasBedCapacity && effectiveFood >= (pop+1)*2;
}
const talents:Record<SkillKey,string>={shooting:'shooter',melee:'fighter',construction:'builder',mining:'miner',
  growing:'grower',cooking:'cook',medical:'medic',intellectual:'scholar'};
export function introduce(s:GameState,p:Pawn) {
  if(p.welcome||p.dead||p.faction!=='colony')return;
  const skill=(Object.keys(talents) as SkillKey[]).sort((a,b)=>p.skills[b]-p.skills[a])[0];
  p.welcome={joinedAt:s.gameTime,skill};
  // Each resident carries their own introduction through save/load.
  const start=Math.max(s.gameTime,s.nextGreeting??0);
  s.nextGreeting=start+3.5;
  p.speechBubble=p.welcome.greeting={icon:'',text:p.name.slice(0,10)+' · '+talents[skill],from:start,until:start+4};
}
export function newcomer(s:GameState,p:Pawn) {
  return !!p.welcome && !p.welcome.seen && p.faction==='colony' && !p.dead &&
    s.gameTime-p.welcome.joinedAt<SECONDS_PER_DAY;
}
