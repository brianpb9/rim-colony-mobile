import { SECONDS_PER_DAY } from '../constants';
import type { GameState, Pawn } from '../types';

// Both kinds of expedition leave the pawn's last coordinates in the save.
// Never use those coordinates for local rendering, targeting or navigation.
export function isAtCamp(pawn: Pawn): boolean {
  return !pawn.awayOnExpeditionId;
}

export function getPawnJourney(state: GameState, pawn: Pawn) {
  if (isAtCamp(pawn)) return null;
  const isScout = pawn.awayOnExpeditionId === 'first_light_scout';
  const expedition = state.activeExpeditions?.find((e) => e.id === pawn.awayOnExpeditionId);
  const destination = isScout
    ? state.firstLight?.strangerName
      ? `Scouting with ${state.firstLight.strangerName}`
      : 'Scouting the trail'
    : expedition?.nodeName ?? 'World expedition';

  // A decision can wait indefinitely. Only predict the current leg in game hours.
  const returning = isScout || expedition?.status === 'returning';
  const deadline = isScout
    ? state.firstLight?.scoutReturnsAt
    : returning ? expedition?.returnsAt : expedition?.arrivesAt;
  let label = 'Away';
  if (expedition?.status === 'dilemma') {
    label = 'Needs orders';
  } else if (deadline != null && Number.isFinite(deadline)) {
    const hours = (deadline - state.gameTime) * 24 / SECONDS_PER_DAY;
    const eta = hours < 0.1 ? '<0.1h' : `~${hours.toFixed(1)}h`;
    label = `${returning ? 'Home in' : 'Arrives in'} ${eta}`;
  }
  return { isScout, label, summary: `${destination} · ${label}` };
}

// A river lookout stays on the map but cannot also leave with an expedition.
export function availableForAssignment(state: GameState, pawn: Pawn) {
  const river = state.storyPrototypes?.offBeatSignal;
  return pawn.faction === 'colony' && !pawn.dead && !pawn.downed && isAtCamp(pawn) &&
    !(river?.stage === 'scouting' && river.scoutId === pawn.id) &&
    !state.activeExpeditions?.some(e => e.pawnIds.includes(pawn.id));
}

// A river recruit is already in the roster during the walk to the host.
// A candidate or visitor can be inspected before joining as well.
export function hasArrived(s: GameState, p: Pawn) {
  if (p.faction !== 'colony' || !s.pawns.some(c => c.id === p.id)) return false;
  const watch = s.firstLight?.riverWatch;
  if (watch?.friendId === p.id && watch.welcome === 'pending') return false;
  if (s.day === 1 && s.gameTime < 5 && s.crashPods?.some(pod=>!pod.landed &&
      Math.hypot(pod.x-p.x,pod.y-p.y) < .75)) return false;
  return true;
}
