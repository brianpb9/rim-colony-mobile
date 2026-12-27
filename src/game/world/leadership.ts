import { availableForAssignment } from '../character/journey';
import type { GameState, Pawn } from '../types';

export interface MayorTerm {
  pawnId: string;
  name: string;
  electedDay?: number; // Older saves know the officeholder but not the date.
  diedDay?: number;
  ended?: 'death' | 'left';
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

export function electMayor(s: GameState, voters: Pawn[]) {
  reconcileLeadership(s);
  if (s.mayorId || voters.length < 4) return;
  let best: Pawn | undefined;
  let bestScore = -Infinity;
  for (const candidate of voters) {
    if (!eligible(s,candidate)) continue;
    let score = candidate.skills.intellectual * 2 +
      (candidate.trait === 'Kind' || candidate.trait === 'Socialite' ? 12 : 0);
    for (const other of voters) {
      if (other.id !== candidate.id) score += s.relationships?.[other.id]?.[candidate.id]?.opinion ?? 0;
    }
    if (score > bestScore || (score === bestScore && best && candidate.id < best.id)) {
      best = candidate;
      bestScore = score;
    }
  }
  if (!best) return;
  s.mayorId = best.id;
  best.isMayor = true;
  s.mayorHistory!.push({pawnId:best.id,name:best.name,electedDay:s.day});
  return best;
}
