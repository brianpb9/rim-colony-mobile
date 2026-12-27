import { friendBonus } from '../ai/company';
import { simulationRandom } from '../simulation';
import { SECONDS_PER_DAY } from '../constants';
import { isAtCamp } from '../character/journey';
import type { GameState, Pawn, RelationEdge } from '../types';

const couple = (edge?: RelationEdge) => edge?.status === 'spouse' || edge?.status === 'lover';
const adult = (p: Pawn) => p.faction === 'colony' && !p.isYouth && Number.isFinite(p.age) && p.age! >= 18;
const fit = (p: Pawn) => p.faction === 'colony' && isAtCamp(p) && !p.dead && !p.downed &&
  !p.drafted && p.job.type !== 'sleep' && !p.mentalBreakType;

export function canPair(a: Pawn, b: Pawn) {
  if (a.id === b.id || !adult(a) || !adult(b)) return false;
  const family = new Set(a.familyIds);
  return !family.has(b.id) && !b.familyIds?.some(id => id === a.id || family.has(id));
}

export function canConverse(a: Pawn, b: Pawn) {
  return a.id !== b.id && fit(a) && fit(b) && Math.hypot(a.x - b.x, a.y - b.y) <= 2.2;
}

// The tiebreaker rotates with the speaker and time, never the roster position.
// No extra random draws, and only evaluated when a colonist needs a companion.
function tieBreak(a: string, b: string, time: number) {
  let hash = Math.floor(time / 7);
  for (const c of a + ':' + b) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  return (hash >>> 0) / 4294967296;
}

export function findCompanion(s: GameState, pawn: Pawn, radius: number, grieving = false) {
  let best: Pawn | undefined;
  let score = -Infinity;
  for (const other of s.pawns) {
    if (other.id === pawn.id || !fit(other)) continue;
    const distance = Math.hypot(other.x - pawn.x, other.y - pawn.y);
    if (distance > radius) continue;
    const rel = s.relationships?.[pawn.id]?.[other.id];
    if (grieving && (rel?.opinion ?? 0) < -10) continue;
    const recent = rel && s.gameTime - rel.lastInteractAt < 8;
    const value = friendBonus(s,pawn,other) + (rel?.opinion ?? 0) * (grieving ? .24 : .013) - distance * .42 -
      (recent ? 9 : 0) + tieBreak(pawn.id, other.id, s.gameTime) * 4;
    if (value > score || (value === score && best && other.id < best.id)) {
      best = other;
      score = value;
    }
  }
  return best;
}

export function endRelationship(s: GameState, a: string, b: string) {
  for (const [id, other] of [[a,b],[b,a]]) {
    const edge = s.relationships?.[id]?.[other];
    if (edge) {
      edge.status = 'ex';
      edge.courtship = {firstAt:s.gameTime, lastAt:s.gameTime, meetings:0, nextAsk:s.gameTime + 3 * SECONDS_PER_DAY};
    }
    const pawn = s.pawns.find(c => c.id === id);
    const partner = s.pawns.find(c => c.id === other);
    if (pawn && partner) retireRomanticBonuses(pawn, partner);
  }
}

// Each side has its own decision. Six seconds or sixty chat callbacks can
// never substitute for separate days of contact and a later proposal.
export function courtshipStep(s: GameState, a: Pawn, b: Pawn) {
  const ab = s.relationships?.[a.id]?.[b.id];
  const ba = s.relationships?.[b.id]?.[a.id];
  const now = s.gameTime;
  if (!ab || !ba || !canPair(a,b) || !canConverse(a,b) || ab.status === 'spouse' || ba.status === 'spouse' ||
      (a.mourning?.until ?? 0) > now || (b.mourning?.until ?? 0) > now) return;
  const attached = (p: Pawn, other: Pawn) => s.pawns.some(c => !c.dead && c.id !== other.id &&
    couple(s.relationships?.[p.id]?.[c.id]));
  if (attached(a,b) || attached(b,a)) return;
  const lovers = ab.status === 'lover' && ba.status === 'lover';
  if (couple(ab) !== couple(ba) || Math.min(ab.opinion, ba.opinion) < 20) return;
  const meet = (edge: RelationEdge) => {
    const dates = edge.courtship ??= {
      firstAt: now, lastAt: now, meetings: 1, nextAsk: now,
      togetherSince: lovers ? now : undefined,
    };
    if (now - dates.lastAt >= SECONDS_PER_DAY * .75) {
      dates.lastAt = now;
      dates.meetings++;
    }
    return dates;
  };
  const left = meet(ab);
  const right = meet(ba);
  const since = lovers ? Math.max(left.togetherSince ?? now, right.togetherSince ?? now) :
    Math.max(left.firstAt, right.firstAt);
  if (Math.min(ab.opinion, ba.opinion) < (lovers ? 76 : 52) ||
      Math.min(left.meetings, right.meetings) < 3 || now < Math.max(left.nextAsk, right.nextAsk) ||
      now - since < (lovers ? 4 : 2) * SECONDS_PER_DAY) return;

  const wants = (p: Pawn) => p.mood >= 45 && p.food >= 24 && p.rest >= 20 &&
    simulationRandom() < (lovers ? .64 : p.trait === 'Loner' ? .28 : .43);
  left.interested = wants(a);
  right.interested = wants(b);
  left.nextAsk = right.nextAsk = now + SECONDS_PER_DAY * 2;
  if (!left.interested || !right.interested) {
    if (left.interested !== right.interested) return left.interested ? 'b-declines' : 'a-declines';
    return;
  }
  if (lovers) {
    ab.status = ba.status = 'spouse';
    return 'wedding';
  }
  ab.status = ba.status = 'lover';
  left.togetherSince = right.togetherSince = now;
  left.meetings = right.meetings = 0;
  return 'romance';
}

function retireRomanticBonuses(pawn: Pawn, other: Pawn) {
  pawn.thoughts = pawn.thoughts.filter(t => t.id !== 'lover_' + other.id &&
    t.id !== 'wedding_' + other.id &&
    !(t.id === 'wedding_party' && (t.label.includes(other.name) ||
      pawn.memories?.some(m => m.kind === 'wedding' && m.otherId === other.id &&
        !!m.otherName && t.label.includes(m.otherName)))));
}

// Preserve the shared history, but stop counting benefits that require a
// living partner. Only a blueprint the person was actually working on counts.
export function rememberPartner(s: GameState, survivor: Pawn, other: Pawn, until: number) {
  retireRomanticBonuses(survivor, other);
  if (until <= s.gameTime || survivor.mourning?.otherId === other.id) return;
  const {type, targetX:x, targetY:y} = other.interruptedBuild ?? other.job;
  const bp = type === 'build' && x != null && y != null ? s.tiles[y]?.[x]?.blueprint : undefined;
  survivor.mourning = {otherId:other.id, until, work: bp ?
    {x:x!, y:y!, structure:bp.structure, projectId:bp.projectId} : undefined};
}

export function normalizeBonds(s: GameState) {
  const byId = new Map(s.pawns.map(p => [p.id,p]));
  for (const p of s.pawns) {
    if (p.familyIds) p.familyIds = Array.isArray(p.familyIds)
      ? [...new Set(p.familyIds.filter(id => typeof id === 'string' && id && id !== p.id))] : [];
  }
  for (const p of s.pawns) {
    for (const [id, edge] of Object.entries(s.relationships?.[p.id] ?? {})) {
      if (!couple(edge)) continue;
      const other = byId.get(id);
      if (!other || !canPair(p, other) || s.relationships?.[id]?.[p.id]?.status !== edge.status) {
        edge.status = edge.opinion >= 30 ? 'friend' : 'acquaintance';
        delete edge.courtship;
        if (other) retireRomanticBonuses(p, other);
        continue;
      }
      if (other.dead && !p.dead) {
        const loss = p.thoughts.find(t => t.id === 'colonist_died' && t.moodDelta <= -22);
        rememberPartner(s, p, other, loss?.expiresAt ?? 0);
      }
    }
  }
}
