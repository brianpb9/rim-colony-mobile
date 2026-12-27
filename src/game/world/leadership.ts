import { availableForAssignment } from '../character/journey';
import { adjustRelation } from '../social/social';
import type { GameState, Pawn, PawnLifeStats } from '../types';

export interface MayorTerm {
  pawnId: string;
  name: string;
  electedDay?: number; // Older saves know the officeholder but not the date.
  diedDay?: number;
  ended?: 'death' | 'left';
  mandate?: {
    runnerUp?: string;
    reason: string;
    pledge: string;
    task: keyof PawnLifeStats;
    start: number;
    due: number;
    backers: string[];
    outcome?: 'kept' | 'missed';
  };
}

// Recruitment and death mutate the array in place, including in paused menus.
export function residents(state: GameState) {
  return state.pawns.filter(p => p.faction === 'colony' && !p.dead);
}

function eligible(s: GameState, p: Pawn) {
  return availableForAssignment(s,p) && !p.isYouth && (p.age == null || p.age >= 18) &&
    !p.mentalBreakType && !p.drafted;
}

export function leadership(s: GameState) {
  const roster = residents(s);
  const mayor = roster.find(p => p.id === s.mayorId);
  const history = s.mayorHistory ?? [];
  const last = history[history.length - 1];
  // Delegated daily responsibility is not a second elected office. Recompute
  // it on demand as a leader leaves, returns or needs a substitute.
  const steward = mayor && eligible(s,mayor) ? undefined : roster.filter(p => eligible(s,p))
    .sort((a,b) => b.skills.intellectual - a.skills.intellectual || a.id.localeCompare(b.id))[0];
  return {mayor, steward, history, last};
}

// The saved office ID is the evidence. Never manufacture terms from a portrait,
// the most respected survivor, a remembered name, or an Echo world lapel pin.
export function reconcileLeadership(s: GameState) {
  if (!Array.isArray(s.mayorHistory)) s.mayorHistory = [];
  const id = s.mayorId;
  const incumbent = id ? s.pawns.find(p => p.id === id && p.faction === 'colony') : undefined;
  const memorial = id ? s.memorials?.find(m => m.id === id) : undefined;
  const last = s.mayorHistory[s.mayorHistory.length - 1];
  if (id && (incumbent || memorial)) {
    const name = (incumbent || memorial)!.name;
    const term: MayorTerm = last?.pawnId === id ? last : {pawnId:id, name};
    if (term !== last) s.mayorHistory.push(term);
    term.name = name;
    if (!incumbent || incumbent.dead) {
      term.ended = 'death';
      term.diedDay ??= memorial ? memorial.diedDay : undefined;
      s.mayorId = null;
    }
  } else if (id) {
    // A missing record is not evidence of a death.
    if (last?.pawnId === id && !last.ended) last.ended = 'left';
    s.mayorId = null;
  }
  for (const p of s.pawns) {
    if (p.isMayor || p.id === s.mayorId) p.isMayor = p.id === s.mayorId;
  }
  if (s.pendingSuggestion && !s.pawns.some(p => p.id === s.pendingSuggestion?.pawnId && !p.dead)) {
    s.pendingSuggestion = null;
  }
}

// Use public work records for nominations. A personal memory influences only
// its owner's ballot, never a whole settlement's opinion of a candidate.
const jobs = [
  ['structuresBuilt', 'structures finished', 'finish a structure'],
  ['mealsCooked', 'meals prepared', 'cook a meal'],
  ['cropsHarvested', 'harvests', 'bring in a harvest'],
  ['researchPoints', 'research points', 'advance research'],
  ['tilesMined', 'mining shifts', 'mine a deposit'],
] as const;

export function reviewMandate(s: GameState) {
  const {mayor, last} = leadership(s);
  const m = last?.mandate;
  if (!mayor || last?.pawnId !== mayor.id || !m || m.outcome || last.ended) return;
  const kept = (mayor.lifeStats?.[m.task] ?? 0) > m.start;
  if (!kept && s.day < m.due) return;
  m.outcome = kept ? 'kept' : 'missed';
  for (const voter of residents(s)) {
    if (m.backers.includes(voter.id) && availableForAssignment(s,voter)) {
      adjustRelation(s, voter.id, mayor.id, kept ? 4 : -3);
    }
  }
  return mayor.name + (kept ? ' kept the pledge to ' : ' missed the deadline to ') + m.pledge + '.';
}

export function electMayor(s: GameState, voters: Pawn[]) {
  reconcileLeadership(s);
  if (s.mayorId || voters.length < 4) return;
  const candidates = voters.filter(p=>eligible(s,p)).map(p=>{
    const work = jobs.map(([task,label,pledge])=>{
      const count = p.lifeStats?.[task] ?? 0;
      const weight = task === 'researchPoints' ? .06 : task === 'structuresBuilt' ? .65 : 1;
      return {task, label, pledge, count, impact:count * weight};
    }).sort((a,b)=>b.impact-a.impact)[0];
    const care = (p.lifeStats?.alliesRescued ?? 0) + (p.lifeStats?.patientsTended ?? 0);
    const terms = s.mayorHistory!.filter(t=>t.pawnId===p.id).length;
    const reason = care > work.impact ? care + ' acts of care' : work.count ?
      Math.floor(work.count) + ' ' + work.label : 'planning skill ' + p.skills.intellectual;
    const score = Math.min(18,work.impact*2) + Math.min(12,care*3) + p.skills.intellectual*.45 +
      (p.trait === 'Kind' || p.trait === 'Socialite' ? 2 : 0) + Math.min(3,terms);
    return {p, score, work, reason:reason+(terms ? ' · prior terms '+terms : ''), backers:[] as string[]};
  });
  if (!candidates.length) return;
  for (const voter of voters.filter(v=>eligible(s,v)).sort((a,b)=>a.id.localeCompare(b.id))) {
    const rank = (c:typeof candidates[number])=>c.score + (s.relationships?.[voter.id]?.[c.p.id]?.opinion ?? 0);
    const choice = candidates.filter(c=>c.p!==voter).sort((a,b)=>rank(b)-rank(a) || a.p.id.localeCompare(b.p.id))[0];
    choice?.backers.push(voter.id);
  }
  const [winner, second] = candidates.sort((a,b)=>b.backers.length-a.backers.length || b.score-a.score ||
    a.p.id.localeCompare(b.p.id));
  const best=winner.p;
  s.mayorId=best.id;
  best.isMayor=true;
  const {task,pledge,count}=winner.work;
  s.mayorHistory!.push({pawnId:best.id,name:best.name,electedDay:s.day, mandate:{
    runnerUp:second?.p.name, reason:winner.reason, pledge, task, start:count, due:s.day+2, backers:winner.backers,
  }});
  return best;
}
