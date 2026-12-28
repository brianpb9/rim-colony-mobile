import { friendBonus } from '../ai/company';
import { simulationRandom } from '../simulation';
import { SECONDS_PER_DAY } from '../constants';
import { isAtCamp } from '../character/journey';
import type { GameState, Pawn, RelationEdge } from '../types';

// ============================================================================
// Wave 8 Track W8-C: CK3 8-Vector Personality, Stress/Focus Types &
// Wildermyth Compatibility + Fascination + Combat Bond Payoffs
// ============================================================================

export const PERSONALITY_AXES = [
  'compassion',
  'ambition',
  'honor',
  'greed',
  'courage',
  'zeal',
  'sociability',
  'curiosity',
] as const;

export type PersonalityAxis = (typeof PERSONALITY_AXES)[number];
export type PersonalityVectors = Record<PersonalityAxis, number>;

export type CopingMechanismId =
  | 'comfort_eating'
  | 'confiding'
  | 'journaling'
  | 'athletic_sparring'
  | 'solitude_retreat'
  | 'revelry'
  | 'flagellant_grit';

export type MemoryRingCategory =
  | 'combat_loss'
  | 'combat_triumph'
  | 'craft_triumph'
  | 'rescue'
  | 'betrayal'
  | 'romance'
  | 'wedding'
  | 'grief'
  | 'feast'
  | 'scandal'
  | 'mentorship'
  | 'hardship'
  | 'trait_mutation'
  | 'social';

export interface MemoryRingEntry {
  id: string;
  category: MemoryRingCategory;
  subjectKey: string;
  day: number;
  intensity: number; // 1..100
  valence: number; // -100..100
  count: number;
  summary: string;
  otherId?: string;
  otherName?: string;
  promotedToCore?: boolean;
}

export interface PawnPsychologyState {
  stress: number; // 0..400
  focus: number; // 0..100 (DF Focus vs Mood split)
  stressLevel: 0 | 1 | 2 | 3 | 4;
  copingTraits: CopingMechanismId[];
  mutatedTraits: string[];
  vectorShifts?: Partial<Record<PersonalityAxis, number>>;
  lastBreakDay?: number;
  shortTermMemories: MemoryRingEntry[]; // capped at 8
  coreMemories: MemoryRingEntry[]; // capped at 8
}

export type BondArchetype =
  | 'lovers'
  | 'sworn_rivals'
  | 'blood_siblings'
  | 'mentor_protege'
  | 'friends'
  | 'none';

export const BOND_ARCHETYPE_LABELS: Record<BondArchetype, string> = {
  lovers: 'Lovers',
  sworn_rivals: 'Sworn Rivals',
  blood_siblings: 'Blood Siblings',
  mentor_protege: 'Mentor/Protege',
  friends: 'Friends',
  none: 'Acquaintances',
};

export interface PairCompatibilityReport {
  compatibility: number; // -6..+6
  fascination: number; // 1 + |compat| / 3 (1.0..3.0)
  polarity: 'aligned' | 'neutral' | 'volatile';
  dominantSharedAxis: PersonalityAxis;
  dominantClashAxis: PersonalityAxis;
}

export interface BondArchetypeSummary {
  archetype: BondArchetype;
  label: string;
  level: number; // 0..5
  compatibility: number;
  fascination: number;
  opinion: number;
}

export interface CombatBondTrigger {
  otherId: string;
  otherName: string;
  archetype: Exclude<BondArchetype, 'none'>;
  label: string;
  level: number;
  effectName: string;
  detail: string;
}

export interface CombatBondModifiers {
  accuracyBonus: number;
  moraleBonus: number;
  defenseCoverBonus: number;
  damageMultiplier: number; // 1.0 baseline (Lover's Vengeance raises up to 1.35)
  critBurstBonus: number; // Rival "Watch This!" burst
  rescueSpeedBonus: number;
  stressResistanceBonus: number;
  cooperationPenalty: number; // <= 0 from Sworn Rival friction
  refusalRisk: number; // 0..0.65 Sworn Rival refusal risk
  heroicInterceptUrge: number; // 0..0.95 urge to intercept when bonded ally drops
  interceptTargetId?: string;
  hasRivalFriction: boolean;
  triggers: CombatBondTrigger[];
}

export interface WorkBondModifiers {
  workSpeedBonus: number;
  qualityShiftChance: number;
  moraleBonus: number;
  cooperationPenalty: number;
  refusalRisk: number;
  triggers: CombatBondTrigger[];
}

declare module '../types' {
  interface Pawn {
    psych?: PawnPsychologyState;
  }
  interface RelationEdge {
    archetype?: BondArchetype;
    bondLevel?: number;
    fascination?: number;
    bondXp?: number;
  }
}

const VALID_AXES = new Set<string>(PERSONALITY_AXES);
const VALID_COPING = new Set<string>([
  'comfort_eating',
  'confiding',
  'journaling',
  'athletic_sparring',
  'solitude_retreat',
  'revelry',
  'flagellant_grit',
]);
const VALID_ARCHETYPES = new Set<string>([
  'lovers',
  'sworn_rivals',
  'blood_siblings',
  'mentor_protege',
  'friends',
  'none',
]);

const AXIS_LABELS: Record<PersonalityAxis, { pos: string; neg: string }> = {
  compassion: { pos: 'Compassionate', neg: 'Callous' },
  ambition: { pos: 'Ambitious', neg: 'Content' },
  honor: { pos: 'Honorable', neg: 'Deceitful' },
  greed: { pos: 'Greedy', neg: 'Generous' },
  courage: { pos: 'Courageous', neg: 'Cautious' },
  zeal: { pos: 'Zealous', neg: 'Skeptical' },
  sociability: { pos: 'Sociable', neg: 'Reclusive' },
  curiosity: { pos: 'Curious', neg: 'Traditional' },
};

const TRAIT_VECTOR_WEIGHTS: Record<string, Partial<Record<PersonalityAxis, number>>> = {
  Kind: { compassion: 62, honor: 28, greed: -32, sociability: 26 },
  Abrasive: { compassion: -42, sociability: -36, ambition: 18, honor: -12 },
  Brave: { courage: 68, honor: 28, compassion: 16 },
  Wimp: { courage: -62, ambition: -14, sociability: -8 },
  Tough: { courage: 38, zeal: 14, compassion: -6 },
  Optimist: { sociability: 28, compassion: 20, courage: 16, zeal: 12 },
  Pessimist: { sociability: -22, curiosity: 12, courage: -18, zeal: -16 },
  Industrious: { ambition: 48, honor: 22, greed: 12 },
  Lazy: { ambition: -52, greed: 16, honor: -14 },
  'Fast Walker': { curiosity: 24, courage: 16, ambition: 14 },
  'Trigger-Happy': { courage: 34, ambition: 16, compassion: -18, curiosity: -10 },
  'Iron Stomach': { courage: 14, greed: -16, zeal: 10 },
  Gourmand: { greed: 42, sociability: 20, ambition: -12 },
  'Night Owl': { curiosity: 34, sociability: -18, zeal: 8 },
  Socialite: { sociability: 68, compassion: 18, ambition: 16 },
  Loner: { sociability: -64, curiosity: 22, honor: 10 },
  Bloodlust: { compassion: -64, courage: 44, honor: -24, zeal: 18 },
  Pyromaniac: { zeal: 48, curiosity: 32, honor: -26, compassion: -24 },
  Steadfast: { honor: 54, courage: 46, zeal: 20 },
  Volatile: { courage: 22, honor: -20, sociability: -22, ambition: 24 },
  // Stress-mutated personality traits
  Hardened: { compassion: -38, courage: 32, honor: 12, sociability: -16 },
  Cynical: { zeal: -44, honor: -18, curiosity: 18, sociability: -20 },
  Reckless: { courage: 56, honor: -16, ambition: 26, curiosity: 14 },
  Guarded: { sociability: -42, honor: 14, courage: -10, curiosity: -12 },
  Paranoid: { sociability: -54, honor: -22, greed: 18, curiosity: -14 },
  Merciful: { compassion: 58, honor: 32, greed: -24 },
  Ruthless: { compassion: -58, ambition: 44, greed: 30, honor: -32 },
  Stoic: { courage: 34, honor: 34, sociability: -18, zeal: 16 },
};

const SECRET_TRAIT_WEIGHTS: Record<string, Partial<Record<PersonalityAxis, number>>> = {
  ex_pirate: { courage: 20, greed: 24, honor: -26 },
  noble_heir: { ambition: 30, honor: 16, greed: 14, sociability: 14 },
  fire_obsessed: { zeal: 26, curiosity: 20, honor: -14 },
  field_hero: { courage: 32, honor: 28, compassion: 16 },
  smuggler_contact: { greed: 28, curiosity: 20, honor: -22, sociability: 16 },
};

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h = Math.imul(h ^ input.charCodeAt(i), 16777619);
  }
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

export function axisAdjective(axis: PersonalityAxis, value: number): string {
  return value >= 0 ? AXIS_LABELS[axis].pos : AXIS_LABELS[axis].neg;
}

/**
 * Deterministic CK3-style 8-vector personality profile (-100..+100 per axis).
 * Derived cleanly from trait, secretTrait, origin, passions, id/seed, plus any
 * compact lived vectorShifts from core memories or stress trait mutations.
 */
export function getPersonalityVectors(pawn: Pawn): PersonalityVectors {
  const seedBasis = `${pawn.id}`;
  const out = {} as PersonalityVectors;

  for (const axis of PERSONALITY_AXES) {
    // Small deterministic individual variance (-16..+16) so identical traits stay unique
    const h = stableHash(`${seedBasis}:${axis}`);
    out[axis] = (h % 33) - 16;
  }

  // Primary trait weights
  const primary = TRAIT_VECTOR_WEIGHTS[pawn.trait];
  if (primary) {
    for (const axis of PERSONALITY_AXES) {
      if (primary[axis] !== undefined) out[axis] += primary[axis]!;
    }
  }

  // Secret trait subtle imprint (always present in psyche, even before reveal)
  if (pawn.secretTrait?.id) {
    const sw = SECRET_TRAIT_WEIGHTS[pawn.secretTrait.id];
    if (sw) {
      for (const axis of PERSONALITY_AXES) {
        if (sw[axis] !== undefined) out[axis] += sw[axis]!;
      }
    }
  }

  // Skill/passion inclinations (kept modest so trait identity remains clear)
  if (pawn.skills) {
    if ((pawn.skills.medical ?? 0) >= 7) out.compassion += 12;
    if ((pawn.skills.intellectual ?? 0) >= 7) out.curiosity += 16;
    if ((pawn.skills.shooting ?? 0) >= 8 || (pawn.skills.melee ?? 0) >= 8) out.courage += 10;
    if ((pawn.skills.construction ?? 0) >= 8) out.ambition += 8;
  }
  if (pawn.origin?.socialSkill === 0) {
    out.sociability -= 12;
  }

  // Persisted compact trait-mutation / core-memory shifts
  const shifts = pawn.psych?.vectorShifts;
  if (shifts) {
    for (const axis of PERSONALITY_AXES) {
      const delta = shifts[axis];
      if (typeof delta === 'number' && Number.isFinite(delta)) {
        out[axis] += delta;
      }
    }
  }

  for (const axis of PERSONALITY_AXES) {
    out[axis] = Math.round(clamp(out[axis], -100, 100));
  }
  return out;
}

export function getDominantPersonalityAxis(pawn: Pawn): {
  axis: PersonalityAxis;
  value: number;
  label: string;
} {
  const vec = getPersonalityVectors(pawn);
  let bestAxis: PersonalityAxis = 'honor';
  let bestAbs = -1;
  for (const axis of PERSONALITY_AXES) {
    const mag = Math.abs(vec[axis]);
    if (mag > bestAbs) {
      bestAbs = mag;
      bestAxis = axis;
    }
  }
  return {
    axis: bestAxis,
    value: vec[bestAxis],
    label: axisAdjective(bestAxis, vec[bestAxis]),
  };
}

/**
 * Wildermyth-inspired symmetric compatibility (-6..+6) and fascination multiplier
 * `fascination = 1 + |compatibility| / 3` (1.0..3.0).
 * Strongly aligned pairs bond rapidly; strongly opposed pairs polarize rapidly into rivals.
 */
export function computePairCompatibility(a: Pawn, b: Pawn): PairCompatibilityReport {
  const va = getPersonalityVectors(a);
  const vb = getPersonalityVectors(b);

  // Symmetric axis similarity/clash contributions
  const axisWeights: Record<PersonalityAxis, number> = {
    compassion: 1.35,
    honor: 1.3,
    zeal: 1.0,
    courage: 0.9,
    sociability: 0.85,
    curiosity: 0.85,
    ambition: 0.7, // two hyper-ambitious pawns can either admire or clash slightly
    greed: 0.8,
  };

  let rawSum = 0;
  let dominantSharedAxis: PersonalityAxis = 'compassion';
  let bestSharedScore = -Infinity;
  let dominantClashAxis: PersonalityAxis = 'honor';
  let bestClashScore = -Infinity;

  for (const axis of PERSONALITY_AXES) {
    const na = va[axis] / 100;
    const nb = vb[axis] / 100;
    const w = axisWeights[axis];
    // Product > 0 when both share same pole, < 0 when on opposite poles
    let term = na * nb;
    // Two strongly greedy or hyper-ambitious pawns create mild competitive friction
    if (axis === 'greed' && na > 0.35 && nb > 0.35) {
      term = -Math.min(na, nb) * 0.65;
    } else if (axis === 'ambition' && na > 0.5 && nb > 0.5) {
      term *= 0.35;
    }
    const weighted = term * w;
    rawSum += weighted;

    if (weighted > bestSharedScore) {
      bestSharedScore = weighted;
      dominantSharedAxis = axis;
    }
    if (-weighted > bestClashScore) {
      bestClashScore = -weighted;
      dominantClashAxis = axis;
    }
  }

  // Cross-axis moral friction (e.g. high honor vs high greed, high compassion vs bloodlust)
  const crossClash =
    (Math.max(0, va.honor) * Math.max(0, vb.greed) + Math.max(0, vb.honor) * Math.max(0, va.greed)) /
    10000;
  const normalized = rawSum * 4.2 - crossClash * 2.4;
  const compatibility = round2(clamp(normalized, -6, 6));
  const fascination = round2(clamp(1 + Math.abs(compatibility) / 3, 1, 3));
  const polarity: PairCompatibilityReport['polarity'] =
    compatibility >= 1.25 ? 'aligned' : compatibility <= -1.25 ? 'volatile' : 'neutral';

  return {
    compatibility,
    fascination,
    polarity,
    dominantSharedAxis,
    dominantClashAxis,
  };
}

function hasSharedMemory(a: Pawn, b: Pawn, kinds: ReadonlyArray<string>): boolean {
  const inA = a.memories?.some((m) => m.otherId === b.id && kinds.includes(m.kind)) ?? false;
  if (inA) return true;
  return b.memories?.some((m) => m.otherId === a.id && kinds.includes(m.kind)) ?? false;
}

function isKinPair(a: Pawn, b: Pawn): boolean {
  if (a.familyIds?.includes(b.id) || b.familyIds?.includes(a.id)) return true;
  if (a.familyIds?.length && b.familyIds?.length) {
    return a.familyIds.some((id) => b.familyIds!.includes(id));
  }
  return false;
}

function isMentorPair(a: Pawn, b: Pawn): boolean {
  if (a.mentorId === b.id || b.mentorId === a.id) return true;
  if (a.origin?.mentorId === b.id || b.origin?.mentorId === a.id) return true;
  if (hasSharedMemory(a, b, ['mentored'])) return true;
  return false;
}

/**
 * Evaluates the live Wildermyth-style bond archetype & tier (0..5) between two colonists.
 */
export function evaluateBondArchetype(state: GameState, a: Pawn, b: Pawn): BondArchetypeSummary {
  const ab = state.relationships?.[a.id]?.[b.id];
  const ba = state.relationships?.[b.id]?.[a.id];
  const opinion = ab?.opinion ?? 0;
  const mutualOpinion = ba ? Math.round((opinion + ba.opinion) / 2) : opinion;
  const compat = computePairCompatibility(a, b);
  const sharedEvents = (ab?.sharedEvents ?? 0) + (ba?.sharedEvents ?? 0);
  const bondXp = Math.max(ab?.bondXp ?? 0, ba?.bondXp ?? 0);

  let archetype: BondArchetype = 'none';
  if (
    ab?.status === 'lover' ||
    ab?.status === 'spouse' ||
    ba?.status === 'lover' ||
    ba?.status === 'spouse'
  ) {
    archetype = 'lovers';
  } else if (
    ab?.archetype === 'sworn_rivals' ||
    ab?.status === 'rival' ||
    opinion <= -32 ||
    (compat.compatibility <= -1.75 && opinion <= -18) ||
    (hasSharedMemory(a, b, ['social_fight', 'betrayal', 'broken_promise']) && opinion <= -15)
  ) {
    archetype = 'sworn_rivals';
  } else if (
    ab?.archetype === 'blood_siblings' ||
    (isKinPair(a, b) && mutualOpinion >= 15) ||
    ((a.owedLifeTo === b.id || b.owedLifeTo === a.id || hasSharedMemory(a, b, ['saved_life', 'owed_life', 'fought_together'])) &&
      opinion >= 30)
  ) {
    archetype = 'blood_siblings';
  } else if (
    ab?.archetype === 'mentor_protege' ||
    (isMentorPair(a, b) && opinion >= 15)
  ) {
    archetype = 'mentor_protege';
  } else if (ab?.status === 'friend' || opinion >= 30) {
    archetype = 'friends';
  }

  const strengthBase =
    archetype === 'sworn_rivals'
      ? Math.abs(Math.min(opinion, mutualOpinion))
      : Math.max(opinion, mutualOpinion);
  const milestoneBonus =
    (ab?.status === 'spouse' ? 28 : ab?.status === 'lover' ? 16 : 0) +
    (hasSharedMemory(a, b, ['saved_life', 'wedding', 'fought_together', 'mentored']) ? 16 : 0) +
    Math.min(24, sharedEvents * 3) +
    Math.min(30, Math.floor(bondXp / 12));

  let level = 0;
  if (archetype !== 'none') {
    const score = strengthBase + milestoneBonus;
    if (score >= 115) level = 5;
    else if (score >= 90) level = 4;
    else if (score >= 65) level = 3;
    else if (score >= 42) level = 2;
    else level = 1;
    if (ab?.bondLevel && ab.bondLevel > level && ab.archetype === archetype) {
      level = clamp(ab.bondLevel, 1, 5);
    }
  }

  // Keep existing edge synced without allocating phantom stranger edges
  if (ab) {
    ab.archetype = archetype;
    ab.bondLevel = level;
    ab.fascination = compat.fascination;
  }

  return {
    archetype,
    label: BOND_ARCHETYPE_LABELS[archetype],
    level,
    compatibility: compat.compatibility,
    fascination: compat.fascination,
    opinion,
  };
}

/**
 * Explicitly promotes or locks a bond archetype between two colonists (e.g. after rescue,
 * mentorship, rivalry snap, or romance) without bypassing existing relationship edges.
 */
export function forgeBondArchetype(
  state: GameState,
  a: Pawn,
  b: Pawn,
  archetype: Exclude<BondArchetype, 'none'>,
  minLevel = 1
): BondArchetypeSummary {
  if (!state.relationships) state.relationships = {};
  if (!state.relationships[a.id]) state.relationships[a.id] = {};
  if (!state.relationships[b.id]) state.relationships[b.id] = {};
  const compat = computePairCompatibility(a, b);
  const clampedLevel = clamp(Math.round(minLevel), 1, 5);

  for (const [fromId, toId] of [
    [a.id, b.id],
    [b.id, a.id],
  ] as const) {
    const edge =
      state.relationships[fromId][toId] ??
      (state.relationships[fromId][toId] = {
        opinion: archetype === 'sworn_rivals' ? -35 : 35,
        status:
          archetype === 'lovers'
            ? 'lover'
            : archetype === 'sworn_rivals'
              ? 'rival'
              : 'friend',
        lastInteractAt: state.gameTime,
        sharedEvents: 1,
      });
    edge.archetype = archetype;
    edge.bondLevel = Math.max(edge.bondLevel ?? 0, clampedLevel);
    edge.fascination = compat.fascination;
    edge.bondXp = Math.max(edge.bondXp ?? 0, clampedLevel * 45);
    if (archetype === 'sworn_rivals' && edge.opinion > -32) {
      edge.opinion = -35;
      edge.status = 'rival';
    } else if (archetype === 'lovers' && edge.status !== 'spouse') {
      edge.status = 'lover';
      if (edge.opinion < 52) edge.opinion = 55;
    } else if (archetype !== 'sworn_rivals' && edge.opinion < 30) {
      edge.opinion = 35;
      if (edge.status === 'stranger' || edge.status === 'acquaintance') {
        edge.status = 'friend';
      }
    }
  }

  return evaluateBondArchetype(state, a, b);
}

/**
 * Wildermyth-style tangible combat bond payoffs & rival friction!
 * Evaluates living nearby bonded allies/rivals to produce real accuracy, morale,
 * cover, Lover's Vengeance damage, Rival "Watch This!" crit bursts, refusal friction,
 * and heroic intercept urges when a bonded ally drops.
 */
export function getCombatBondModifiers(
  state: GameState,
  pawn: Pawn,
  options?: { radius?: number; enemyTargetId?: string }
): CombatBondModifiers {
  const radius = options?.radius ?? 6.5;
  const result: CombatBondModifiers = {
    accuracyBonus: 0,
    moraleBonus: 0,
    defenseCoverBonus: 0,
    damageMultiplier: 1.0,
    critBurstBonus: 0,
    rescueSpeedBonus: 0,
    stressResistanceBonus: 0,
    cooperationPenalty: 0,
    refusalRisk: 0,
    heroicInterceptUrge: 0,
    hasRivalFriction: false,
    triggers: [],
  };

  if (pawn.faction !== 'colony' || pawn.dead || !isAtCamp(pawn)) return result;

  for (const other of state.pawns) {
    if (other.id === pawn.id || other.faction !== 'colony' || other.dead || !isAtCamp(other)) {
      continue;
    }
    const dist = Math.hypot(other.x - pawn.x, other.y - pawn.y);
    if (dist > radius) continue;

    const bond = evaluateBondArchetype(state, pawn, other);
    if (bond.archetype === 'none' || bond.level <= 0) continue;

    const lvl = bond.level;
    const allyInDanger = other.downed || other.hp < other.maxHp * 0.72 || other.bleeding > 0.15;

    if (bond.archetype === 'lovers') {
      const acc = round2(0.04 + lvl * 0.022);
      const mor = Math.round(4 + lvl * 2);
      const cov = round2(0.04 + lvl * 0.016);
      result.accuracyBonus += acc;
      result.moraleBonus += mor;
      result.defenseCoverBonus += cov;
      result.triggers.push({
        otherId: other.id,
        otherName: other.name,
        archetype: 'lovers',
        label: 'Lovers',
        level: lvl,
        effectName: 'Side by Side',
        detail: `+${Math.round(acc * 100)}% accuracy, +${mor} morale fighting beside ${other.name}`,
      });

      if (allyInDanger) {
        const vengeance = round2(0.12 + lvl * 0.046);
        const urge = round2(clamp(0.48 + lvl * 0.095, 0, 0.95));
        result.damageMultiplier = round2(Math.max(result.damageMultiplier, 1 + vengeance));
        result.rescueSpeedBonus += round2(0.15 + lvl * 0.06);
        if (urge > result.heroicInterceptUrge) {
          result.heroicInterceptUrge = urge;
          result.interceptTargetId = other.id;
        }
        result.triggers.push({
          otherId: other.id,
          otherName: other.name,
          archetype: 'lovers',
          label: 'Lovers',
          level: lvl,
          effectName: "Lover's Vengeance",
          detail: `+${Math.round(vengeance * 100)}% counter-damage & heroic intercept urge to save ${other.name}`,
        });
      }
    } else if (bond.archetype === 'blood_siblings') {
      const cov = round2(0.06 + lvl * 0.038);
      const acc = round2(0.03 + lvl * 0.016);
      const mor = Math.round(3 + lvl * 1.6);
      const rescue = round2(0.12 + lvl * 0.06);
      result.defenseCoverBonus += cov;
      result.accuracyBonus += acc;
      result.moraleBonus += mor;
      result.rescueSpeedBonus += rescue;
      result.triggers.push({
        otherId: other.id,
        otherName: other.name,
        archetype: 'blood_siblings',
        label: 'Blood Siblings',
        level: lvl,
        effectName: 'Got Your Back',
        detail: `+${Math.round(cov * 100)}% cover & +${Math.round(rescue * 100)}% rescue speed with shieldmate ${other.name}`,
      });
      if (allyInDanger) {
        const urge = round2(clamp(0.4 + lvl * 0.09, 0, 0.9));
        if (urge > result.heroicInterceptUrge) {
          result.heroicInterceptUrge = urge;
          result.interceptTargetId = other.id;
        }
      }
    } else if (bond.archetype === 'mentor_protege') {
      const acc = round2(0.04 + lvl * 0.016);
      const mor = Math.round(3 + lvl * 1.4);
      const steady = round2(0.08 + lvl * 0.04);
      result.accuracyBonus += acc;
      result.moraleBonus += mor;
      result.stressResistanceBonus += steady;
      result.triggers.push({
        otherId: other.id,
        otherName: other.name,
        archetype: 'mentor_protege',
        label: 'Mentor/Protege',
        level: lvl,
        effectName: 'Steady Instruction',
        detail: `+${Math.round(acc * 100)}% accuracy & -${Math.round(steady * 100)}% combat stress beside ${other.name}`,
      });
    } else if (bond.archetype === 'friends') {
      const cov = round2(0.04 + lvl * 0.03);
      const rescue = round2(0.08 + lvl * 0.045);
      const mor = Math.round(2 + lvl * 1.2);
      result.defenseCoverBonus += cov;
      result.rescueSpeedBonus += rescue;
      result.moraleBonus += mor;
      result.triggers.push({
        otherId: other.id,
        otherName: other.name,
        archetype: 'friends',
        label: 'Friends',
        level: lvl,
        effectName: 'Got Your Back',
        detail: `+${Math.round(cov * 100)}% cover fighting near friend ${other.name}`,
      });
      if (other.downed) {
        const urge = round2(clamp(0.28 + lvl * 0.07, 0, 0.7));
        if (urge > result.heroicInterceptUrge) {
          result.heroicInterceptUrge = urge;
          result.interceptTargetId = other.id;
        }
      }
    } else if (bond.archetype === 'sworn_rivals') {
      const crit = round2(0.14 + lvl * 0.068);
      const coopPen = -round2(0.06 + lvl * 0.034);
      const refusal = round2(clamp(0.16 + lvl * 0.09, 0.16, 0.65));
      const morPen = -Math.round(3 + lvl * 1.4);
      result.critBurstBonus += crit;
      result.cooperationPenalty += coopPen;
      result.refusalRisk = Math.max(result.refusalRisk, refusal);
      result.moraleBonus += morPen;
      result.hasRivalFriction = true;
      result.triggers.push({
        otherId: other.id,
        otherName: other.name,
        archetype: 'sworn_rivals',
        label: 'Sworn Rivals',
        level: lvl,
        effectName: 'Watch This! (Rival Friction)',
        detail: `+${Math.round(crit * 100)}% crit burst outdoing ${other.name}, but ${Math.round(refusal * 100)}% assist refusal & ${morPen} morale`,
      });
    }
  }

  // Cap aggregate modifiers so combat stays balanced & never exploits stacking
  result.accuracyBonus = round2(clamp(result.accuracyBonus, -0.15, 0.22));
  result.moraleBonus = Math.round(clamp(result.moraleBonus, -15, 22));
  result.defenseCoverBonus = round2(clamp(result.defenseCoverBonus, 0, 0.3));
  result.damageMultiplier = round2(clamp(result.damageMultiplier, 0.85, 1.4));
  result.critBurstBonus = round2(clamp(result.critBurstBonus, 0, 0.5));
  result.rescueSpeedBonus = round2(clamp(result.rescueSpeedBonus, 0, 0.5));
  result.stressResistanceBonus = round2(clamp(result.stressResistanceBonus, 0, 0.35));
  result.cooperationPenalty = round2(clamp(result.cooperationPenalty, -0.3, 0));
  result.refusalRisk = round2(clamp(result.refusalRisk, 0, 0.65));

  return result;
}

export const getBondCombatModifiers = getCombatBondModifiers;

/**
 * Work/craft synergy and rival friction modifiers for colonists working nearby.
 */
export function getWorkBondModifiers(
  state: GameState,
  pawn: Pawn,
  radius = 5.5
): WorkBondModifiers {
  const out: WorkBondModifiers = {
    workSpeedBonus: 0,
    qualityShiftChance: 0,
    moraleBonus: 0,
    cooperationPenalty: 0,
    refusalRisk: 0,
    triggers: [],
  };
  if (pawn.faction !== 'colony' || pawn.dead || !isAtCamp(pawn)) return out;

  for (const other of state.pawns) {
    if (other.id === pawn.id || other.faction !== 'colony' || other.dead || !isAtCamp(other)) {
      continue;
    }
    if (Math.hypot(other.x - pawn.x, other.y - pawn.y) > radius) continue;

    const bond = evaluateBondArchetype(state, pawn, other);
    if (bond.archetype === 'none' || bond.level <= 0) continue;

    const lvl = bond.level;
    if (bond.archetype === 'mentor_protege') {
      const spd = round2(0.08 + lvl * 0.028);
      const qual = round2(0.05 + lvl * 0.03);
      out.workSpeedBonus += spd;
      out.qualityShiftChance += qual;
      out.moraleBonus += Math.round(2 + lvl);
      out.triggers.push({
        otherId: other.id,
        otherName: other.name,
        archetype: 'mentor_protege',
        label: 'Mentor/Protege',
        level: lvl,
        effectName: 'Guided Craft',
        detail: `+${Math.round(spd * 100)}% work speed & +${Math.round(qual * 100)}% quality chance with ${other.name}`,
      });
    } else if (bond.archetype === 'lovers' || bond.archetype === 'blood_siblings' || bond.archetype === 'friends') {
      const spd = round2(0.04 + lvl * 0.018);
      out.workSpeedBonus += spd;
      out.moraleBonus += Math.round(2 + lvl * 1.2);
      out.triggers.push({
        otherId: other.id,
        otherName: other.name,
        archetype: bond.archetype,
        label: bond.label,
        level: lvl,
        effectName: 'Easy Rhythm',
        detail: `+${Math.round(spd * 100)}% work pace beside ${other.name}`,
      });
    } else if (bond.archetype === 'sworn_rivals') {
      const qual = round2(0.06 + lvl * 0.035);
      const pen = -round2(0.05 + lvl * 0.025);
      const ref = round2(clamp(0.14 + lvl * 0.08, 0.14, 0.55));
      out.qualityShiftChance += qual;
      out.cooperationPenalty += pen;
      out.refusalRisk = Math.max(out.refusalRisk, ref);
      out.moraleBonus -= Math.round(2 + lvl);
      out.triggers.push({
        otherId: other.id,
        otherName: other.name,
        archetype: 'sworn_rivals',
        label: 'Sworn Rivals',
        level: lvl,
        effectName: 'Competitive Pride',
        detail: `+${Math.round(qual * 100)}% masterwork push vs ${other.name}, -${Math.round(-pen * 100)}% team pace`,
      });
    }
  }

  out.workSpeedBonus = round2(clamp(out.workSpeedBonus, -0.2, 0.28));
  out.qualityShiftChance = round2(clamp(out.qualityShiftChance, 0, 0.35));
  out.moraleBonus = Math.round(clamp(out.moraleBonus, -10, 14));
  out.cooperationPenalty = round2(clamp(out.cooperationPenalty, -0.25, 0));
  return out;
}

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
      edge.archetype = edge.opinion <= -25 ? 'sworn_rivals' : 'none';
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
    ab.archetype = ba.archetype = 'lovers';
    ab.bondLevel = Math.max(ab.bondLevel ?? 0, 3);
    ba.bondLevel = Math.max(ba.bondLevel ?? 0, 3);
    return 'wedding';
  }
  ab.status = ba.status = 'lover';
  ab.archetype = ba.archetype = 'lovers';
  ab.bondLevel = Math.max(ab.bondLevel ?? 0, 2);
  ba.bondLevel = Math.max(ba.bondLevel ?? 0, 2);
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

function sanitizeRingEntries(raw: unknown, maxLen: number): MemoryRingEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: MemoryRingEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const e = item as Partial<MemoryRingEntry>;
    if (typeof e.id !== 'string' || typeof e.category !== 'string' || typeof e.summary !== 'string') {
      continue;
    }
    out.push({
      id: e.id,
      category: e.category as MemoryRingCategory,
      subjectKey: typeof e.subjectKey === 'string' && e.subjectKey ? e.subjectKey : e.category,
      day: typeof e.day === 'number' && Number.isFinite(e.day) ? Math.max(1, Math.round(e.day)) : 1,
      intensity: Math.round(clamp(typeof e.intensity === 'number' ? e.intensity : 35, 1, 100)),
      valence: Math.round(clamp(typeof e.valence === 'number' ? e.valence : 0, -100, 100)),
      count: Math.max(1, Math.round(typeof e.count === 'number' && Number.isFinite(e.count) ? e.count : 1)),
      summary: e.summary.slice(0, 180),
      ...(typeof e.otherId === 'string' && e.otherId ? { otherId: e.otherId } : {}),
      ...(typeof e.otherName === 'string' && e.otherName ? { otherName: e.otherName } : {}),
      ...(e.promotedToCore ? { promotedToCore: true } : {}),
    });
    if (out.length >= maxLen) break;
  }
  return out;
}

function sanitizePawnPsych(raw: unknown): PawnPsychologyState | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const p = raw as Partial<PawnPsychologyState>;
  const stress = Math.round(clamp(typeof p.stress === 'number' ? p.stress : 0, 0, 400));
  const focus = Math.round(clamp(typeof p.focus === 'number' ? p.focus : 75, 0, 100));
  const stressLevel: 0 | 1 | 2 | 3 | 4 =
    stress >= 400 ? 4 : stress >= 300 ? 3 : stress >= 200 ? 2 : stress >= 100 ? 1 : 0;

  const copingTraits = Array.isArray(p.copingTraits)
    ? Array.from(new Set(p.copingTraits.filter((c): c is CopingMechanismId => typeof c === 'string' && VALID_COPING.has(c)))).slice(0, 3)
    : [];
  const mutatedTraits = Array.isArray(p.mutatedTraits)
    ? Array.from(new Set(p.mutatedTraits.filter((t): t is string => typeof t === 'string' && t.length > 0))).slice(0, 4)
    : [];

  let vectorShifts: Partial<Record<PersonalityAxis, number>> | undefined;
  if (p.vectorShifts && typeof p.vectorShifts === 'object' && !Array.isArray(p.vectorShifts)) {
    const clean: Partial<Record<PersonalityAxis, number>> = {};
    let count = 0;
    for (const [k, v] of Object.entries(p.vectorShifts)) {
      if (VALID_AXES.has(k) && typeof v === 'number' && Number.isFinite(v) && v !== 0) {
        clean[k as PersonalityAxis] = Math.round(clamp(v, -60, 60));
        count++;
      }
    }
    if (count > 0) vectorShifts = clean;
  }

  return {
    stress,
    focus,
    stressLevel,
    copingTraits,
    mutatedTraits,
    ...(vectorShifts ? { vectorShifts } : {}),
    ...(typeof p.lastBreakDay === 'number' && Number.isFinite(p.lastBreakDay) ? { lastBreakDay: Math.max(1, Math.round(p.lastBreakDay)) } : {}),
    shortTermMemories: sanitizeRingEntries(p.shortTermMemories, 8),
    coreMemories: sanitizeRingEntries(p.coreMemories, 8),
  };
}

export function normalizeBonds(s: GameState) {
  const byId = new Map(s.pawns.map(p => [p.id,p]));
  for (const p of s.pawns) {
    if (p.familyIds) p.familyIds = Array.isArray(p.familyIds)
      ? [...new Set(p.familyIds.filter(id => typeof id === 'string' && id && id !== p.id))] : [];
    if (p.psych !== undefined) {
      const cleaned = sanitizePawnPsych(p.psych);
      if (cleaned) p.psych = cleaned;
      else delete p.psych;
    }
  }
  for (const p of s.pawns) {
    for (const [id, edge] of Object.entries(s.relationships?.[p.id] ?? {})) {
      if (edge.archetype !== undefined && !VALID_ARCHETYPES.has(edge.archetype)) {
        delete edge.archetype;
      }
      if (edge.bondLevel !== undefined) {
        edge.bondLevel = Math.round(clamp(edge.bondLevel, 0, 5));
      }
      if (edge.fascination !== undefined) {
        edge.fascination = round2(clamp(edge.fascination, 1, 3));
      }
      if (edge.bondXp !== undefined) {
        edge.bondXp = Math.round(clamp(edge.bondXp, 0, 500));
      }
      if (!couple(edge)) continue;
      const other = byId.get(id);
      if (!other || !canPair(p, other) || s.relationships?.[id]?.[p.id]?.status !== edge.status) {
        edge.status = edge.opinion >= 30 ? 'friend' : 'acquaintance';
        if (edge.archetype === 'lovers') {
          edge.archetype = edge.opinion >= 30 ? 'friends' : 'none';
        }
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

