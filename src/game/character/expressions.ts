import { isResting } from './rest';
import type { Pawn } from '../types';
import { isAtCamp } from './journey';

export type CharacterExpression =
  | 'sleeping'
  | 'in_pain'
  | 'afraid'
  | 'angry'
  | 'injured'
  | 'depressed'
  | 'exhausted'
  | 'hungry'
  | 'sad'
  | 'excited'
  | 'confident'
  | 'happy'
  | 'neutral';

export const EXPRESSION_LABELS: Record<CharacterExpression, string> = {
  sleeping: 'Sleeping',
  in_pain: 'In Pain',
  afraid: 'Afraid',
  angry: 'Angry',
  injured: 'Injured',
  depressed: 'Depressed',
  exhausted: 'Exhausted',
  hungry: 'Hungry',
  sad: 'Sad',
  excited: 'Excited',
  confident: 'Confident',
  happy: 'Happy',
  neutral: 'Calm',
};

/**
 * Resolves the live facial expression for a Pawn based on health, sleep,
 * combat pressure, mental state, needs, and colony rally morale.
 * Safe for legacy v2 saves where optional fields may be undefined.
 */
export function resolveExpression(
  pawn: Pawn,
  hasHostiles = false,
  isRally = false
): CharacterExpression {
  if (pawn.dead) {
    return 'neutral';
  }

  const maxHp = Math.max(1, typeof pawn.maxHp === 'number' ? pawn.maxHp : 100);
  const hp = typeof pawn.hp === 'number' ? pawn.hp : maxHp;
  const hpRatio = hp / maxHp;
  const bleeding = typeof pawn.bleeding === 'number' ? pawn.bleeding : 0;
  const mood = typeof pawn.mood === 'number' ? pawn.mood : 60;
  const rest = typeof pawn.rest === 'number' ? pawn.rest : 80;
  const food = typeof pawn.food === 'number' ? pawn.food : 80;
  // A previous local job or a threat back home shouldn't change a scout's face.
  const local = isAtCamp(pawn);
  const jobType = local ? pawn.job?.type ?? 'idle' : 'idle';
  const localThreat = local && hasHostiles;
  const mentalBreakType = pawn.mentalBreakType ?? null;
  const illnessSeverity = pawn.illness?.severity ?? 0;

  // Severe trauma or incapacitated
  if (pawn.downed || bleeding >= 0.4 || hpRatio < 0.35 || illnessSeverity >= 0.65) {
    return 'in_pain';
  }

  // Sleeping takes precedence over mild discomfort
  if (isResting(pawn)) {
    return 'sleeping';
  }

  // Hostile aggression & mental breaks
  if (
    mentalBreakType === 'berserk' ||
    mentalBreakType === 'insulting_spree' ||
    jobType === 'social_fight'
  ) {
    return 'angry';
  }

  // Fear when fleeing, sheltering, hiding, or under active threat
  if (
    (local && pawn.fleeing) ||
    mentalBreakType === 'hide_in_room' ||
    (localThreat &&
      pawn.faction !== 'raider' &&
      !pawn.drafted &&
      (pawn.trait === 'Wimp' || jobType === 'shelter' || hpRatio < 0.6))
  ) {
    return 'afraid';
  }

  // Raiders default to fierce hostility when not fleeing or downed
  if (pawn.faction === 'raider') {
    return 'angry';
  }

  // Moderate injury or active illness
  if (bleeding > 0.05 || hpRatio < 0.75 || illnessSeverity >= 0.25) {
    return 'injured';
  }

  // Deep distress / mental break daze
  if (mood < 22 || mentalBreakType === 'daze') {
    return 'depressed';
  }

  // Severe fatigue
  if (rest < 22) {
    return 'exhausted';
  }

  // Starvation or binge hunger
  if (food < 22 || mentalBreakType === 'food_binge') {
    return 'hungry';
  }

  // Low spirits
  // Mood is overall welfare. A bereaved partner can still be well cared
  // for without looking excited. Expired thoughts are pruned by the engine.
  if (mood < 42 || pawn.thoughts?.some(t => t.id === 'colonist_died' && t.moodDelta <= -16)) {
    return 'sad';
  }

  // Rally cry, drafted combat readiness, or active engagement
  if (local && (isRally || pawn.drafted || jobType === 'attack' || (hasHostiles && pawn.trait === 'Tough'))) {
    return 'confident';
  }

  // High spirits / joy moments
  if (mood >= 84 || jobType === 'play_pet' || jobType === 'hearth') {
    return 'excited';
  }

  if (mood >= 64) {
    return 'happy';
  }

  return 'neutral';
}
