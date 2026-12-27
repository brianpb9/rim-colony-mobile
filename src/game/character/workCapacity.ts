import type { BodyPartSlot, GameState, Pawn, RoleType } from '../types';
import { getPawnImpairment } from '../engine';
import { getRolePriority } from '../ai/utility';
import { mealHeld } from '../story/campLife';
import { getPawnJourney } from './journey';

export interface WorkCapacity {
  status: string;
  reason: string;
  link: 'health' | 'skills' | 'social' | 'mind' | 'quick';
  part?: BodyPartSlot;
}

// Describe one immediate constraint. An injury multiplier is a fraction of
// this person's uninjured rate, separate from traits, skills and equipment.
export function workCapacity(s: GameState, p: Pawn, impact = getPawnImpairment(p)): WorkCapacity {
  const journey = getPawnJourney(s, p);
  if (journey) return {status:'Away', reason:journey.summary+'. Camp work waits until they return.', link:'mind'};
  if (p.downed || p.bleeding > 0) {
    const reason = p.bleeding > 0
      ? 'Bleeding costs health. Stop it with medical care before taking on more work.'
      : 'Unable to work while downed. A caregiver can help them reach a bed.';
    return {status:p.downed?'Downed':'Bleeding', reason, link:'quick'};
  }
  if (p.mentalBreakUntil > s.gameTime) return {
    status:'In distress', link:'mind',
    reason:'Routine work is on hold for '+Math.ceil(p.mentalBreakUntil-s.gameTime)+' more game seconds. Check which thoughts are weighing on them.',
  };
  if (p.drafted) return {status:'On guard',link:'quick',
    reason:'Combat orders take priority. Choose Back to work to resume regular duties.'};
  if (p.food <= 14) {
    const available = s.resources.meal > mealHeld(s) || s.resources.raw_food > 0;
    return {status:'Hungry',link:'mind',reason:available
      ? 'Eating takes priority over routine work. A cooked meal also lifts mood.'
      : 'There is no food to spare. Gather food to prevent health loss.'};
  }

  const parts = p.bodyParts;
  const part = (['left_arm','right_arm','left_leg','right_leg','head','torso'] as const)
    .find(k => parts?.[k] && parts[k].hp < parts[k].maxHp);
  const rest = 'Bed rest speeds healing.';
  if (part) {
    const name = part.replace('_',' ');
    const effect = part.endsWith('arm') ? 'slows work and affects aim' :
      part.endsWith('leg') ? 'slows travel between jobs' :
      part==='head' ? 'affects aim' : 'needs time to heal';
    return {status:'Injured', link:'health', part, reason:'An injured '+name+' '+effect+'. '+rest};
  }
  if (p.illness) return {status:'Ill', link:'health',
    reason:p.illness.name+' is active. Rest in a medical bed helps build immunity.'};
  if (p.hp < p.maxHp*.65) return {status:'Wounded',link:'health',
    reason:(impact.workMult<1 ? 'Low health slows work. ' : 'Recovery gets priority when tired. ')+rest};

  const mourning = p.mourning;
  if (mourning && mourning.until > s.gameTime) {
    const name = s.pawns.find(q=>q.id===mourning.otherId)?.name ??
      p.memories?.find(m=>m.otherId===mourning.otherId)?.otherName ?? 'a loved one';
    return {status:'Grieving', link:'social',
      reason:'After losing '+name+', '+p.name+' needs rest sooner. Allow time for sleep and company.'};
  }
  if (p.rest < 20) return {status:'Exhausted',link:'skills',
    reason:'Low rest takes 8 points off the mood target. Set aside sleep time in the schedule.'};
  if (p.mood < 35) {
    const cause = p.thoughts.filter(t=>t.expiresAt>s.gameTime && t.moodDelta<0).sort((a,b)=>a.moodDelta-b.moodDelta)[0];
    const why = cause ? cause.label+' ('+cause.moodDelta+' mood). ' : '';
    return {status:'Low spirits',link:'mind',reason:why+'Below 22% mood, distress can interrupt work. A warm meal can help.'};
  }
  if (p.job.type==='socialize') {
    const peer = s.pawns.find(q=>q.id===p.job.targetId && !q.dead);
    if (peer) return {status:'Social break',link:'social',reason:'Taking time to talk with '+peer.name+'. Check how they feel about each other.'};
  }
  if (p.job.type==='sleep') return {status:'Resting',link:'skills',reason:'Sleep restores energy. Check the schedule before changing work priorities.'};
  if (!Object.keys(p.roles).some(k=>getRolePriority(p,k as RoleType)>0)) return {
    status:'No roles',link:'skills',reason:'All work roles are off. Enable a role to take routine jobs.'};
  if (p.job.type==='idle') return {status:'Between jobs',link:'mind',
    reason:'No job in progress. Check current needs and which tasks are available.'};
  return {status:'Fit for work',link:'skills',reason:'Work priorities guide the next job. Priority 1 comes first.'};
}
