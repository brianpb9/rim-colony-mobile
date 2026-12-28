import {
  appearanceSeed,
  resolveAppearance,
  type AgingStage,
  type BrowStyle,
  type EyeShape,
  type FaceShape,
  type HairStyle,
  type StyleChoices,
} from '../character/appearance';
import { isAtCamp } from '../character/journey';
import { getColonyIndex, getRoomAt, isTileEnclosed } from '../colonyIndex';
import { DAYS_PER_SEASON, SECONDS_PER_DAY } from '../constants';
import { emitLiving } from '../ai/living';
import { announce } from '../world/campNews';
import {
  canPair,
  evaluateBondArchetype,
  getPersonalityVectors,
  PERSONALITY_AXES,
  type PersonalityAxis,
} from './bonds';
import { addPawnMemory, adjustRelation, getPawnPsychology, getRelation, setSpeechBubble } from './social';
import type { GameState, Pawn, RoleType, SkillKey, Skills } from '../types';

export type LifeStage = 'infant' | 'child' | 'youth' | 'adult' | 'seasoned' | 'elder';

export type SchoolTrack =
  | 'practical_apprenticeship'
  | 'camp_schoolhouse'
  | 'field_mentorship'
  | 'medical_ward'
  | 'scholarly_archive';

export interface CoupleReadinessReport {
  coupleKey: string;
  parentAId: string;
  parentBId: string;
  eligible: boolean;
  ready: boolean;
  score: number;
  desireScore: number;
  housingPrivacyOk: boolean;
  housingDetail: string;
  foodSafetyOk: boolean;
  foodReserveDays: number;
  medicalSafetyOk: boolean;
  medicalDetail: string;
  blockers: string[];
}

export interface PregnancyRecord {
  id: string;
  parentAId: string;
  parentBId: string;
  carrierId: string;
  conceivedDay: number;
  dueDay: number;
  trimester: 1 | 2 | 3;
  extraFoodConsumed: number;
  medicalChecksDone: number;
  restPenaltyPct: number;
  status: 'active' | 'delivered' | 'paused_crisis';
  deliveredChildId?: string;
}

export interface InheritedAppearanceProfile {
  skinHex: string;
  hairColor: string;
  eyeColor: string;
  faceShape: FaceShape;
  eyeShape: EyeShape;
  browStyle: BrowStyle;
  hairStyle: HairStyle;
  freckles: boolean;
  parentSimilarity: {
    parentAId: string;
    parentBId: string;
    sharedFeatures: string[];
  };
}

export interface AgeProgressionProfile {
  ageYears: number;
  stage: LifeStage;
  agingVisual: AgingStage;
  workSpeedMultiplier: number;
  teachingMultiplier: number;
  moveSpeedMultiplier: number;
  maxHpMultiplier: number;
  dailyCareHours: number;
  dailyFoodNeed: number;
  eligibleForRomance: boolean;
  eligibleForOffice: boolean;
  facialMarkers: string[];
}

export interface PortraitEpochSnapshot {
  day: number;
  ageYears: number;
  stage: LifeStage;
  agingVisual: AgingStage;
  hairColor: string;
  facialMarkers: string[];
  workSpeedMultiplier: number;
  note: string;
}

export interface ChildCareerChoice {
  skill: SkillKey;
  roleTitle: string;
  decidedDay: number;
  reason: string;
}

export interface ChildCareRecord {
  childId: string;
  name: string;
  generation: number;
  parentIds: [string, string];
  guardianId: string;
  bornDay: number;
  ageYears: number;
  stage: LifeStage;
  dailyCareHours: number;
  dailyFoodNeed: number;
  careDeficitDays: number;
  schoolTrack?: SchoolTrack;
  schoolTermsCompleted: number;
  mentorId?: string;
  chosenFocusSkill?: SkillKey;
  inheritedTraitSource: 'parentA' | 'parentB' | 'blended';
  inheritedLook: InheritedAppearanceProfile;
  portraitSnapshots: PortraitEpochSnapshot[];
  careerChoice?: ChildCareerChoice;
}

export interface FamilyTreeNode {
  id: string;
  name: string;
  generation: number;
  bornDay: number;
  diedDay?: number;
  alive: boolean;
  parentIds: string[];
  spouseIds: string[];
  childIds: string[];
  guardianId?: string;
  trait: string;
  inheritedFeatures: string[];
  careerTitle?: string;
  lifeMilestones: string[];
}

export interface FamilyHistoryEntry {
  day: number;
  kind:
    | 'readiness'
    | 'pregnancy'
    | 'birth'
    | 'care'
    | 'school'
    | 'coming_of_age'
    | 'guardianship'
    | 'inheritance';
  text: string;
  actorIds: string[];
}

export interface FamilyLedger {
  version: 1;
  serial: number;
  pregnancies: PregnancyRecord[];
  children: ChildCareRecord[];
  tree: Record<string, FamilyTreeNode>;
  history: FamilyHistoryEntry[];
}

export const DAYS_PER_GENERATION_YEAR = 4 * DAYS_PER_SEASON;
export const DEFAULT_GESTATION_DAYS = 6;
const MIN_FOOD_SAFETY_DAYS = 3;
const MIN_MEDICINE_FOR_BIRTH = 2;

const CHILD_NAMES = [
  'Nora',
  'Milo',
  'Tessa',
  'Arlo',
  'Clara',
  'Soren',
  'Juniper',
  'Owen',
  'Iris',
  'Caleb',
  'Wren',
  'Elias',
] as const;

const TRACK_SKILL_MAP: Record<SchoolTrack, SkillKey> = {
  practical_apprenticeship: 'construction',
  camp_schoolhouse: 'intellectual',
  field_mentorship: 'growing',
  medical_ward: 'medical',
  scholarly_archive: 'intellectual',
};

const SKILL_TO_ROLE_TITLE: Record<SkillKey, { role: RoleType; title: string }> = {
  shooting: { role: 'hauler', title: 'Frontier Scout' },
  melee: { role: 'hauler', title: 'Camp Guard' },
  construction: { role: 'builder', title: 'Settlement Builder' },
  mining: { role: 'miner', title: 'Quarry Miner' },
  growing: { role: 'grower', title: 'Field Agronomist' },
  cooking: { role: 'cook', title: 'Hearth Chef' },
  medical: { role: 'doctor', title: 'Colony Medic' },
  intellectual: { role: 'researcher', title: 'Camp Archivist' },
};

const ALL_SKILLS: readonly SkillKey[] = [
  'shooting',
  'melee',
  'construction',
  'mining',
  'growing',
  'cooking',
  'medical',
  'intellectual',
];

function emptyLedger(): FamilyLedger {
  return {
    version: 1,
    serial: 0,
    pregnancies: [],
    children: [],
    tree: {},
    history: [],
  };
}

function validLedger(candidate: unknown): candidate is FamilyLedger {
  if (!candidate || typeof candidate !== 'object') return false;
  const c = candidate as Partial<FamilyLedger>;
  return (
    c.version === 1 &&
    Number.isSafeInteger(c.serial) &&
    (c.serial ?? -1) >= 0 &&
    Array.isArray(c.pregnancies) &&
    Array.isArray(c.children) &&
    !!c.tree &&
    typeof c.tree === 'object' &&
    !Array.isArray(c.tree) &&
    Array.isArray(c.history)
  );
}

/**
 * Returns the persistent FamilyLedger for this colony, mirroring it inside
 * `state.campLife` so standard save/load/export/import preserves multi-generation
 * records without modifying core schema files.
 */
export function getFamilyLedger(state: GameState): FamilyLedger {
  const existing = state.campLife?.familyLedger;
  if (validLedger(existing)) return existing;
  const created = emptyLedger();
  if (!state.campLife || state.campLife.version !== 1) {
    state.campLife = {
      version: 1,
      meals: [],
      facts: [],
      serial: 0,
      familyLedger: created,
    };
  } else {
    state.campLife.familyLedger = created;
  }
  return created;
}

export function attachFamilyLedger(state: GameState, ledger: FamilyLedger): boolean {
  if (!validLedger(ledger)) return false;
  if (!state.campLife || state.campLife.version !== 1) {
    state.campLife = {
      version: 1,
      meals: [],
      facts: [],
      serial: 0,
      familyLedger: ledger,
    };
  } else {
    state.campLife.familyLedger = ledger;
  }
  return true;
}

export function serializeFamilyLedger(ledger: FamilyLedger): string {
  return JSON.stringify(ledger);
}

export function deserializeFamilyLedger(raw: string): FamilyLedger | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!validLedger(parsed)) return null;
    for (const child of parsed.children) {
      if (
        !child ||
        typeof child.childId !== 'string' ||
        !Array.isArray(child.parentIds) ||
        child.parentIds.length !== 2 ||
        !Number.isFinite(child.ageYears)
      ) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function recordFamilyHistory(
  ledger: FamilyLedger,
  day: number,
  kind: FamilyHistoryEntry['kind'],
  text: string,
  actorIds: string[]
): void {
  ledger.history.unshift({ day, kind, text, actorIds: [...new Set(actorIds)] });
  if (ledger.history.length > 48) ledger.history.length = 48;
}

function ensureTreeNode(ledger: FamilyLedger, pawn: Pawn, fallbackGen = 1): FamilyTreeNode {
  let node = ledger.tree[pawn.id];
  if (!node) {
    node = {
      id: pawn.id,
      name: pawn.name,
      generation: fallbackGen,
      bornDay: Math.max(1, (pawn.lifeStats?.joinedDay ?? 1) - Math.round((pawn.age ?? 24) * 4)),
      alive: !pawn.dead,
      parentIds: [],
      spouseIds: [],
      childIds: [],
      trait: pawn.trait,
      inheritedFeatures: [],
      lifeMilestones: [],
    };
    ledger.tree[pawn.id] = node;
  } else {
    node.name = pawn.name;
    node.alive = !pawn.dead;
    if (pawn.dead && node.diedDay == null) {
      node.diedDay = Math.max(1, pawn.lifeStats?.joinedDay ?? 1);
    }
  }
  return node;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 6 && /^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [222, 178, 138];
}

function toHexRgb(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return '#' + [c(r), c(g), c(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

function blendHex(a: string, b: string, weightA: number): string {
  const [ar, ag, ab] = parseHexRgb(a);
  const [br, bg, bb] = parseHexRgb(b);
  const wb = 1 - weightA;
  return toHexRgb(ar * weightA + br * wb, ag * weightA + bg * wb, ab * weightA + bb * wb);
}

function hashStep(seed: number, salt: number): number {
  let x = (seed ^ Math.imul(salt + 1, 2654435761)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 3266489917) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

function colonyHasActiveCrisis(state: GameState): boolean {
  const idx = getColonyIndex(state);
  if (idx.fireTiles.length > 0) return true;
  return state.pawns.some(
    (p) =>
      !p.dead &&
      ((p.faction === 'raider' || p.faction === 'animal') && !p.downed && !p.fleeing)
  );
}

/**
 * Computes age-driven life stage, portrait aging stage, work/teaching capacity,
 * childcare burden, and legal eligibility (RF-083 / RF-086).
 */
export function computeAgeProgression(ageYears: number, isYouth?: boolean): AgeProgressionProfile {
  const age = Math.max(0, Number.isFinite(ageYears) ? ageYears : 24);
  if (age < 3) {
    return {
      ageYears: age,
      stage: 'infant',
      agingVisual: 'youth',
      workSpeedMultiplier: 0,
      teachingMultiplier: 0,
      moveSpeedMultiplier: 0.45,
      maxHpMultiplier: 0.55,
      dailyCareHours: 4.5,
      dailyFoodNeed: 0.6,
      eligibleForRomance: false,
      eligibleForOffice: false,
      facialMarkers: ['infant_cheeks', 'bright_eyes'],
    };
  }
  if (age < 12) {
    return {
      ageYears: age,
      stage: 'child',
      agingVisual: 'youth',
      workSpeedMultiplier: 0.35,
      teachingMultiplier: 0,
      moveSpeedMultiplier: 0.85,
      maxHpMultiplier: 0.72,
      dailyCareHours: 2.5,
      dailyFoodNeed: 0.85,
      eligibleForRomance: false,
      eligibleForOffice: false,
      facialMarkers: ['youthful_roundness', 'wide_gaze'],
    };
  }
  if (age < 18 || isYouth) {
    return {
      ageYears: age,
      stage: 'youth',
      agingVisual: 'youth',
      workSpeedMultiplier: 0.78,
      teachingMultiplier: 0.4,
      moveSpeedMultiplier: 0.98,
      maxHpMultiplier: 0.88,
      dailyCareHours: 1.0,
      dailyFoodNeed: 1.0,
      eligibleForRomance: false,
      eligibleForOffice: false,
      facialMarkers: ['youthful_jaw', 'apprentice_posture'],
    };
  }
  if (age < 40) {
    return {
      ageYears: age,
      stage: 'adult',
      agingVisual: 'adult',
      workSpeedMultiplier: 1.0,
      teachingMultiplier: 1.0,
      moveSpeedMultiplier: 1.0,
      maxHpMultiplier: 1.0,
      dailyCareHours: 0,
      dailyFoodNeed: 1.0,
      eligibleForRomance: true,
      eligibleForOffice: true,
      facialMarkers: ['defined_jaw'],
    };
  }
  if (age < 58) {
    return {
      ageYears: age,
      stage: 'seasoned',
      agingVisual: 'seasoned',
      workSpeedMultiplier: 1.05,
      teachingMultiplier: 1.15,
      moveSpeedMultiplier: 0.96,
      maxHpMultiplier: 0.97,
      dailyCareHours: 0,
      dailyFoodNeed: 1.0,
      eligibleForRomance: true,
      eligibleForOffice: true,
      facialMarkers: ['weather_lines', 'steady_brow'],
    };
  }
  return {
    ageYears: age,
    stage: 'elder',
    agingVisual: 'elder',
    workSpeedMultiplier: 0.82,
    teachingMultiplier: 1.28,
    moveSpeedMultiplier: 0.84,
    maxHpMultiplier: 0.88,
    dailyCareHours: 0,
    dailyFoodNeed: 0.9,
    eligibleForRomance: true,
    eligibleForOffice: true,
    facialMarkers: ['deep_lines', 'silver_temples'],
  };
}

/**
 * Deterministically derives a child's inherited appearance, personality trait,
 * and starting aptitude strictly from both parents (RF-086).
 */
export function inheritAppearanceAndTraits(
  parentA: Pawn,
  parentB: Pawn,
  seed: number
): {
  trait: string;
  traitDesc: string;
  source: 'parentA' | 'parentB' | 'blended';
  look: InheritedAppearanceProfile;
  styleChoices: StyleChoices;
  startingSkillBias: SkillKey;
} {
  const appA = resolveAppearance(parentA);
  const appB = resolveAppearance(parentB);
  const weightA = 0.35 + ((hashStep(seed, 1) % 31) / 100); // 0.35..0.65
  const skinHex = blendHex(appA.skinHex, appB.skinHex, weightA);
  const hairFromA = hashStep(seed, 2) % 2 === 0;
  const eyeFromA = hashStep(seed, 3) % 2 === 0;
  const faceFromA = hashStep(seed, 4) % 2 === 0;
  const browFromA = hashStep(seed, 5) % 2 === 0;
  const hairStyleFromA = hashStep(seed, 6) % 2 === 0;

  const hairColor = hairFromA ? appA.hairColor : appB.hairColor;
  const eyeColor = eyeFromA ? appA.eyeColor : appB.eyeColor;
  const faceShape = faceFromA ? appA.faceShape : appB.faceShape;
  const eyeShape = eyeFromA ? appA.eyeShape : appB.eyeShape;
  const browStyle = browFromA ? appA.browStyle : appB.browStyle;
  const hairStyle = hairStyleFromA ? appA.hairStyle : appB.hairStyle;
  const freckles = appA.freckles && appB.freckles ? true : (appA.freckles || appB.freckles) && hashStep(seed, 7) % 2 === 0;

  const sharedFeatures: string[] = [
    `${hairFromA ? parentA.name : parentB.name}'s hair tone`,
    `${eyeFromA ? parentA.name : parentB.name}'s eyes`,
    `${faceFromA ? parentA.name : parentB.name}'s ${faceShape} face`,
    'blended family complexion',
  ];
  if (freckles) sharedFeatures.push('family freckles');

  const traitRoll = hashStep(seed, 8) % 3;
  let trait: string;
  let traitDesc: string;
  let source: 'parentA' | 'parentB' | 'blended';
  if (traitRoll === 0) {
    trait = parentA.trait;
    traitDesc = parentA.traitDesc;
    source = 'parentA';
  } else if (traitRoll === 1) {
    trait = parentB.trait;
    traitDesc = parentB.traitDesc;
    source = 'parentB';
  } else {
    // Blended positive heritage trait when parents complement each other
    trait = parentA.trait === 'Kind' || parentB.trait === 'Kind' ? 'Kind' : 'Steady';
    traitDesc =
      trait === 'Kind'
        ? 'Raised with steady care; eases camp friction and supports neighbors.'
        : 'Balances patience and practical discipline learned from both parents.';
    source = 'blended';
  }

  const bestSkill = (p: Pawn): SkillKey =>
    [...ALL_SKILLS].sort((a, b) => p.skills[b] - p.skills[a] || a.localeCompare(b))[0];
  const startingSkillBias = hashStep(seed, 9) % 2 === 0 ? bestSkill(parentA) : bestSkill(parentB);

  const look: InheritedAppearanceProfile = {
    skinHex,
    hairColor,
    eyeColor,
    faceShape,
    eyeShape,
    browStyle,
    hairStyle,
    freckles,
    parentSimilarity: {
      parentAId: parentA.id,
      parentBId: parentB.id,
      sharedFeatures,
    },
  };

  const styleChoices: StyleChoices = {
    face: faceShape,
    hair: hairStyle,
    hairColor,
    skin: skinHex,
  };

  return { trait, traitDesc, source, look, styleChoices, startingSkillBias };
}

/**
 * Evaluates whether a couple is genuinely ready to start a family based on
 * real relationship desire, enclosed housing privacy, multi-day food safety,
 * and medical readiness (RF-084).
 */
export function evaluateCoupleFamilyReadiness(
  state: GameState,
  parentA: Pawn,
  parentB: Pawn
): CoupleReadinessReport {
  const [first, second] = parentA.id < parentB.id ? [parentA, parentB] : [parentB, parentA];
  const coupleKey = `${first.id}:${second.id}`;
  const blockers: string[] = [];

  const relAB = getRelation(state, first.id, second.id);
  const relBA = getRelation(state, second.id, first.id);
  const committed =
    (relAB.status === 'spouse' && relBA.status === 'spouse') ||
    (relAB.status === 'lover' && relBA.status === 'lover');
  const bothPresent =
    !first.dead &&
    !second.dead &&
    !first.downed &&
    !second.downed &&
    isAtCamp(first) &&
    isAtCamp(second);

  const eligible = bothPresent && canPair(first, second) && committed;
  if (!bothPresent) blockers.push('Both partners must be alive, recovered, and present at camp.');
  if (!canPair(first, second)) blockers.push('Both partners must be unrelated adults aged 18 or older.');
  if (!committed) blockers.push('Partners must be in a mutual committed relationship (lovers or spouses).');

  // 1. Desire score from real relationship quality, traits, grief, and existing dependents
  const ledger = getFamilyLedger(state);
  const existingChildren = ledger.children.filter(
    (c) => c.parentIds.includes(first.id) && c.parentIds.includes(second.id)
  ).length;
  const activePregnancy = ledger.pregnancies.some(
    (p) =>
      p.status === 'active' &&
      (p.parentAId === first.id ||
        p.parentBId === first.id ||
        p.parentAId === second.id ||
        p.parentBId === second.id)
  );
  if (activePregnancy) blockers.push('A pregnancy is already underway for this household.');

  const mourning =
    (first.mourning?.until ?? 0) > state.gameTime || (second.mourning?.until ?? 0) > state.gameTime;
  if (mourning) blockers.push('Household is currently in mourning.');

  const minOpinion = Math.min(relAB.opinion, relBA.opinion);
  const avgMood = (first.mood + second.mood) / 2;
  const traitBonus =
    (first.trait === 'Kind' || second.trait === 'Kind' ? 10 : 0) +
    (first.trait === 'Socialite' || second.trait === 'Socialite' ? 6 : 0) -
    (first.trait === 'Loner' ? 10 : 0) -
    (second.trait === 'Loner' ? 10 : 0);
  const spouseBonus = relAB.status === 'spouse' ? 18 : 6;
  const desireScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        24 +
          minOpinion * 0.45 +
          (avgMood - 40) * 0.35 +
          spouseBonus +
          traitBonus -
          existingChildren * 12 -
          (mourning ? 35 : 0)
      )
    )
  );
  if (desireScore < 50) blockers.push('Mutual readiness and morale are still too low for a child.');

  // 2. Housing privacy & spare enclosed bed check via real spatial index
  const idx = getColonyIndex(state);
  const livingColonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const enclosedBeds = (idx.structureTiles.bed ?? []).filter(
    (t) => t.structure?.type === 'bed' && !t.fire && isTileEnclosed(state, t.x, t.y)
  );
  const bedsByRoom = new Map<number, number>();
  for (const b of enclosedBeds) {
    const room = getRoomAt(state, b.x, b.y);
    if (room) bedsByRoom.set(room.id, (bedsByRoom.get(room.id) ?? 0) + 1);
  }
  const hasPrivateRoom = Array.from(bedsByRoom.values()).some((count) => count >= 1 && count <= 2);
  const hasSpareBed = enclosedBeds.length >= livingColonists.length + 1;
  const housingPrivacyOk = hasPrivateRoom && hasSpareBed;
  const housingDetail = housingPrivacyOk
    ? `${enclosedBeds.length} enclosed beds for ${livingColonists.length} settlers (private room available).`
    : !hasSpareBed
      ? `Only ${enclosedBeds.length} enclosed beds for ${livingColonists.length} settlers (need at least 1 spare bed).`
      : 'All enclosed beds are in crowded shared barracks (need a private 1–2 bed room).';
  if (!housingPrivacyOk) blockers.push(housingDetail);

  // 3. Multi-day food safety reserve for living colonists + 1 new child
  const mealEquivalents =
    Math.max(0, state.resources.meal) + Math.max(0, state.resources.raw_food) * 0.5;
  const dailyDemand = Math.max(1, livingColonists.length + 1) * 1.5;
  const foodReserveDays = Math.round((mealEquivalents / dailyDemand) * 10) / 10;
  const foodSafetyOk = foodReserveDays >= MIN_FOOD_SAFETY_DAYS;
  if (!foodSafetyOk) {
    blockers.push(
      `Food reserve covers ${foodReserveDays.toFixed(1)} days (need at least ${MIN_FOOD_SAFETY_DAYS}.0 days for an extra dependent).`
    );
  }

  // 4. Medical safety check
  const healthyParents =
    first.bleeding <= 0 &&
    second.bleeding <= 0 &&
    !first.illness &&
    !second.illness &&
    first.hp >= first.maxHp * 0.8 &&
    second.hp >= second.maxHp * 0.8;
  const crisis = colonyHasActiveCrisis(state);
  const medStockOk = state.resources.medicine >= MIN_MEDICINE_FOR_BIRTH;
  const medicalSafetyOk = healthyParents && medStockOk && !crisis;
  const medicalDetail = !healthyParents
    ? 'A parent is injured or ill and needs recovery first.'
    : crisis
      ? 'Active raid or fire threatens the settlement.'
      : !medStockOk
        ? `Only ${Math.floor(state.resources.medicine)} medicine stocked (need ${MIN_MEDICINE_FOR_BIRTH}+ for safe birth).`
        : `${Math.floor(state.resources.medicine)} medicine stocked and both parents are healthy.`;
  if (!medicalSafetyOk) blockers.push(medicalDetail);

  const score = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        desireScore * 0.4 +
          (housingPrivacyOk ? 20 : 0) +
          (foodSafetyOk ? 20 : Math.min(14, foodReserveDays * 4)) +
          (medicalSafetyOk ? 20 : 0)
      )
    )
  );

  const ready =
    eligible &&
    !activePregnancy &&
    !mourning &&
    desireScore >= 50 &&
    housingPrivacyOk &&
    foodSafetyOk &&
    medicalSafetyOk;

  return {
    coupleKey,
    parentAId: first.id,
    parentBId: second.id,
    eligible,
    ready,
    score,
    desireScore,
    housingPrivacyOk,
    housingDetail,
    foodSafetyOk,
    foodReserveDays,
    medicalSafetyOk,
    medicalDetail,
    blockers,
  };
}

/**
 * Starts a tracked family pregnancy only when real readiness criteria pass (RF-084).
 */
export function beginFamilyPlan(
  state: GameState,
  parentAId: string,
  parentBId: string,
  gestationDays = DEFAULT_GESTATION_DAYS
): { ok: boolean; pregnancy?: PregnancyRecord; blockers?: string[] } {
  const parentA = state.pawns.find((p) => p.id === parentAId);
  const parentB = state.pawns.find((p) => p.id === parentBId);
  if (!parentA || !parentB) {
    return { ok: false, blockers: ['Both parents must exist in the colony.'] };
  }
  const report = evaluateCoupleFamilyReadiness(state, parentA, parentB);
  if (!report.ready) {
    return { ok: false, blockers: report.blockers };
  }
  const ledger = getFamilyLedger(state);
  ensureTreeNode(ledger, parentA, 1);
  ensureTreeNode(ledger, parentB, 1);
  if (!ledger.tree[parentA.id].spouseIds.includes(parentB.id)) {
    ledger.tree[parentA.id].spouseIds.push(parentB.id);
  }
  if (!ledger.tree[parentB.id].spouseIds.includes(parentA.id)) {
    ledger.tree[parentB.id].spouseIds.push(parentA.id);
  }

  const days = Math.max(3, Math.floor(gestationDays));
  const id = `preg-${++ledger.serial}`;
  const pregnancy: PregnancyRecord = {
    id,
    parentAId: report.parentAId,
    parentBId: report.parentBId,
    carrierId: parentA.id,
    conceivedDay: state.day,
    dueDay: state.day + days,
    trimester: 1,
    extraFoodConsumed: 0,
    medicalChecksDone: 0,
    restPenaltyPct: 5,
    status: 'active',
  };
  ledger.pregnancies.push(pregnancy);
  recordFamilyHistory(
    ledger,
    state.day,
    'pregnancy',
    `${parentA.name} and ${parentB.name} began preparing for a child (due Day ${pregnancy.dueDay}).`,
    [parentA.id, parentB.id]
  );
  announce(state, {
    actor: parentA,
    other: parentB,
    category: 'house',
    title: 'Growing household',
    text: `${parentA.name} and ${parentB.name} are expecting a child around Day ${pregnancy.dueDay}.`,
    plan: `family-${id}`,
  });
  emitLiving(state, {
    kind: 'fact',
    actor: parentA.id,
    other: parentB.id,
    plan: `kin-${id}`,
    text: `${parentA.name} and ${parentB.name} confirmed a safe room and pantry for a new child.`,
    x: parentA.x,
    y: parentA.y,
  });
  return { ok: true, pregnancy };
}

function consumeFoodUnits(state: GameState, mealEquivalentNeeded: number): number {
  let consumed = 0;
  if (state.resources.meal >= mealEquivalentNeeded) {
    state.resources.meal = Math.max(0, Math.round((state.resources.meal - mealEquivalentNeeded) * 100) / 100);
    consumed = mealEquivalentNeeded;
  } else {
    if (state.resources.meal > 0) {
      consumed += state.resources.meal;
      state.resources.meal = 0;
    }
    const remaining = mealEquivalentNeeded - consumed;
    const rawNeeded = remaining * 2;
    if (state.resources.raw_food > 0) {
      const takenRaw = Math.min(state.resources.raw_food, rawNeeded);
      state.resources.raw_food = Math.max(0, Math.round((state.resources.raw_food - takenRaw) * 100) / 100);
      consumed += takenRaw / 2;
    }
  }
  return Math.round(consumed * 100) / 100;
}

function pickChildName(state: GameState, seed: number): string {
  const used = new Set(state.pawns.map((p) => p.name.toLowerCase()));
  for (let i = 0; i < CHILD_NAMES.length; i++) {
    const candidate = CHILD_NAMES[(hashStep(seed, 40 + i)) % CHILD_NAMES.length];
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return `Child-${state.pawns.length + 1}`;
}

/**
 * Advances a pregnancy by one day: deducts real maternal nutrition and rest strain,
 * and on delivery consumes medical stock, spawns a real child Pawn with inherited
 * traits/appearance/kinship links, and updates the multi-generation Family Tree (RF-084, RF-086).
 */
export function advancePregnancyDay(
  state: GameState,
  pregnancyId: string
): {
  delivered: boolean;
  childPawn?: Pawn;
  record?: ChildCareRecord;
  foodConsumed: number;
  medicineConsumed: number;
  note: string;
} {
  const ledger = getFamilyLedger(state);
  const preg = ledger.pregnancies.find((p) => p.id === pregnancyId && p.status === 'active');
  if (!preg) {
    return { delivered: false, foodConsumed: 0, medicineConsumed: 0, note: 'No active pregnancy found.' };
  }
  const parentA = state.pawns.find((p) => p.id === preg.parentAId);
  const parentB = state.pawns.find((p) => p.id === preg.parentBId);
  const carrier = state.pawns.find((p) => p.id === preg.carrierId);
  if (!carrier || carrier.dead) {
    preg.status = 'paused_crisis';
    return { delivered: false, foodConsumed: 0, medicineConsumed: 0, note: 'Carrier is no longer alive.' };
  }

  const totalSpan = Math.max(1, preg.dueDay - preg.conceivedDay);
  const elapsed = Math.max(0, state.day - preg.conceivedDay);
  const frac = elapsed / totalSpan;
  preg.trimester = frac < 0.34 ? 1 : frac < 0.68 ? 2 : 3;
  preg.restPenaltyPct = preg.trimester === 1 ? 5 : preg.trimester === 2 ? 12 : 22;

  const extraNeed = preg.trimester === 1 ? 0.25 : preg.trimester === 2 ? 0.4 : 0.55;
  const foodConsumed = consumeFoodUnits(state, extraNeed);
  preg.extraFoodConsumed = Math.round((preg.extraFoodConsumed + foodConsumed) * 100) / 100;
  carrier.rest = Math.max(15, carrier.rest - Math.round(preg.restPenaltyPct * 0.25));

  if (state.day < preg.dueDay) {
    return {
      delivered: false,
      foodConsumed,
      medicineConsumed: 0,
      note: `${carrier.name} is in trimester ${preg.trimester} (due Day ${preg.dueDay}, ${preg.restPenaltyPct}% stamina load).`,
    };
  }

  // Delivery day!
  let medicineConsumed = 0;
  if (state.resources.medicine >= 1) {
    state.resources.medicine -= 1;
    medicineConsumed = 1;
    preg.medicalChecksDone += 1;
  } else {
    // Unassisted delivery costs more rest and health strain (honest consequence)
    carrier.hp = Math.max(Math.round(carrier.maxHp * 0.65), carrier.hp - 12);
  }
  carrier.rest = Math.max(10, carrier.rest - 18);

  const pA = parentA ?? carrier;
  const pB = parentB ?? carrier;
  const childSeed = appearanceSeed(`${preg.id}:${pA.id}:${pB.id}:${state.day}`);
  const inherited = inheritAppearanceAndTraits(pA, pB, childSeed);
  const childId = `child_${++ledger.serial}`;
  const childName = pickChildName(state, childSeed);

  const nodeA = ensureTreeNode(ledger, pA, 1);
  const nodeB = ensureTreeNode(ledger, pB, 1);
  const generation = Math.max(nodeA.generation, nodeB.generation) + 1;

  const baseSkills: Skills = {
    shooting: 0,
    melee: 0,
    construction: 0,
    mining: 0,
    growing: 0,
    cooking: 0,
    medical: 0,
    intellectual: 0,
  };
  baseSkills[inherited.startingSkillBias] = 1;

  const existingSiblings = ledger.children
    .filter((c) => c.parentIds.includes(pA.id) || c.parentIds.includes(pB.id))
    .map((c) => c.childId);
  const kinIds = [...new Set([pA.id, pB.id, ...existingSiblings])];

  const infantProfile = computeAgeProgression(0, true);
  const childPawn: Pawn = {
    id: childId,
    name: childName,
    faction: 'colony',
    x: carrier.x,
    y: carrier.y,
    hp: Math.round(100 * infantProfile.maxHpMultiplier),
    maxHp: Math.round(100 * infantProfile.maxHpMultiplier),
    bleeding: 0,
    downed: false,
    dead: false,
    age: 0,
    isYouth: true,
    growthProgress: 0,
    familyIds: kinIds,
    appearanceSeed: childSeed,
    look: inherited.styleChoices,
    skinColor: inherited.look.skinHex,
    shirtColor: '#7A8E6B',
    hairColor: inherited.look.hairColor,
    backstory: `Born at ${state.colonyName} to ${pA.name} and ${pB.name} (Generation ${generation}).`,
    food: 88,
    rest: 90,
    joy: 85,
    social: 85,
    comfort: 80,
    mood: 82,
    targetMood: 82,
    thoughts: [],
    memories: [],
    mentalBreakUntil: 0,
    trait: inherited.trait,
    traitDesc: inherited.traitDesc,
    skills: baseSkills,
    roles: {
      builder: false,
      miner: false,
      grower: false,
      cook: false,
      doctor: false,
      hauler: false,
      researcher: false,
    },
    weapon: 'fists',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'In infant care' },
    facing: 1,
    bobPhase: 0,
    lifeStats: {
      joinedDay: state.day,
      structuresBuilt: 0,
      mealsCooked: 0,
      raidersDowned: 0,
      alliesRescued: 0,
      patientsTended: 0,
      cropsHarvested: 0,
      tilesMined: 0,
      researchPoints: 0,
      expeditionsReturned: 0,
    },
  };

  state.pawns.push(childPawn);

  // Link familyIds symmetrically on both parents & existing siblings
  for (const relId of kinIds) {
    const relPawn = state.pawns.find((p) => p.id === relId);
    if (relPawn) {
      relPawn.familyIds = [...new Set([...(relPawn.familyIds ?? []), childId])];
    }
  }

  const primaryGuardian = !pB.dead && isAtCamp(pB) ? pB : carrier;
  const record: ChildCareRecord = {
    childId,
    name: childName,
    generation,
    parentIds: [pA.id, pB.id],
    guardianId: primaryGuardian.id,
    bornDay: state.day,
    ageYears: 0,
    stage: 'infant',
    dailyCareHours: infantProfile.dailyCareHours,
    dailyFoodNeed: infantProfile.dailyFoodNeed,
    careDeficitDays: 0,
    schoolTermsCompleted: 0,
    chosenFocusSkill: inherited.startingSkillBias,
    inheritedTraitSource: inherited.source,
    inheritedLook: inherited.look,
    portraitSnapshots: [
      {
        day: state.day,
        ageYears: 0,
        stage: 'infant',
        agingVisual: infantProfile.agingVisual,
        hairColor: inherited.look.hairColor,
        facialMarkers: [...infantProfile.facialMarkers],
        workSpeedMultiplier: infantProfile.workSpeedMultiplier,
        note: `Born to ${pA.name} and ${pB.name} with ${inherited.look.parentSimilarity.sharedFeatures[0]}.`,
      },
    ],
  };

  ledger.children.push(record);
  preg.status = 'delivered';
  preg.deliveredChildId = childId;

  // Update family tree records
  nodeA.childIds = [...new Set([...nodeA.childIds, childId])];
  nodeB.childIds = [...new Set([...nodeB.childIds, childId])];
  ledger.tree[childId] = {
    id: childId,
    name: childName,
    generation,
    bornDay: state.day,
    alive: true,
    parentIds: [pA.id, pB.id],
    spouseIds: [],
    childIds: [],
    guardianId: primaryGuardian.id,
    trait: inherited.trait,
    inheritedFeatures: [...inherited.look.parentSimilarity.sharedFeatures],
    lifeMilestones: [`Born on Day ${state.day} (Gen ${generation})`],
  };

  // Inherit compact generational 8-vector personality tendencies from parents
  const va = getPersonalityVectors(pA);
  const vb = getPersonalityVectors(pB);
  const childPsych = getPawnPsychology(childPawn);
  const inheritedShifts: Partial<Record<PersonalityAxis, number>> = {};
  for (const axis of PERSONALITY_AXES) {
    const avg = Math.round(((va[axis] + vb[axis]) / 2) * 0.25);
    if (Math.abs(avg) >= 4) inheritedShifts[axis] = avg;
  }
  if (Object.keys(inheritedShifts).length > 0) {
    childPsych.vectorShifts = inheritedShifts;
  }

  for (const parent of [pA, pB]) {
    if (parent.dead) continue;
    adjustRelation(state, parent.id, childId, 55, true);
    evaluateBondArchetype(state, parent, childPawn);
    evaluateBondArchetype(state, childPawn, parent);
    addPawnMemory(state, parent, {
      eventId: `birth-${childId}`,
      kind: 'reciprocity',
      otherId: childId,
      otherName: childName,
      moodDelta: 12,
      opinionDelta: 15,
      summary: `Welcomed ${childName} into ${state.colonyName} on Day ${state.day}.`,
      durationSec: 20 * SECONDS_PER_DAY,
    });
    setSpeechBubble(parent, '♥', state.gameTime, 5, `Welcome, ${childName}.`);
  }

  recordFamilyHistory(
    ledger,
    state.day,
    'birth',
    `${childName} (Gen ${generation}) was born to ${pA.name} and ${pB.name}. Medicine used: ${medicineConsumed}.`,
    [pA.id, pB.id, childId]
  );
  announce(state, {
    actor: pA,
    other: pB,
    category: 'house',
    title: `Birth of ${childName}`,
    text: `${pA.name} and ${pB.name} welcomed ${childName} (Generation ${generation}). ${primaryGuardian.name} took primary childcare duty (${infantProfile.dailyCareHours}h/day).`,
    plan: `family-${childId}`,
  });
  emitLiving(state, {
    kind: 'effect',
    action: 'birth',
    actor: pA.id,
    other: childId,
    plan: `kin-${childId}`,
    text: `${childName} was born. ${primaryGuardian.name} is providing infant care.`,
    x: carrier.x,
    y: carrier.y,
  });

  return {
    delivered: true,
    childPawn,
    record,
    foodConsumed,
    medicineConsumed,
    note: `${childName} born safely (${medicineConsumed} medicine spent).`,
  };
}

/**
 * Assigns or reassigns a living, present adult guardian for a dependent child,
 * transparently falling back to surviving parent, adult kin, or highest-trust neighbor (RF-085).
 */
export function assignChildGuardian(
  state: GameState,
  childId: string,
  preferredGuardianId?: string
): { ok: boolean; guardianId?: string; laborHoursPerDay: number; reason: string } {
  const ledger = getFamilyLedger(state);
  const record = ledger.children.find((c) => c.childId === childId);
  const child = state.pawns.find((p) => p.id === childId && !p.dead);
  if (!record || !child) {
    return { ok: false, laborHoursPerDay: 0, reason: 'Child record not found or child is deceased.' };
  }

  const eligibleAdult = (p: Pawn | undefined): p is Pawn =>
    !!p &&
    p.faction === 'colony' &&
    !p.dead &&
    !p.downed &&
    isAtCamp(p) &&
    !p.isYouth &&
    (p.age ?? 24) >= 18 &&
    p.id !== childId;

  const preferred = preferredGuardianId
    ? state.pawns.find((p) => p.id === preferredGuardianId)
    : undefined;
  let chosen: Pawn | undefined;
  let reason = '';

  if (eligibleAdult(preferred)) {
    chosen = preferred;
    reason = `Assigned requested guardian ${preferred.name}.`;
  } else {
    const livingParents = record.parentIds
      .map((id) => state.pawns.find((p) => p.id === id))
      .filter(eligibleAdult);
    if (livingParents.length > 0) {
      chosen = livingParents.sort((a, b) => b.rest - a.rest || a.id.localeCompare(b.id))[0];
      reason = `Surviving parent ${chosen.name} took primary childcare duty.`;
    } else {
      const adults = state.pawns.filter(eligibleAdult);
      chosen = adults.sort((a, b) => {
        const kinA = Number(child.familyIds?.includes(a.id) ?? false);
        const kinB = Number(child.familyIds?.includes(b.id) ?? false);
        if (kinA !== kinB) return kinB - kinA;
        const opA = Math.max(
          getRelation(state, a.id, child.id).opinion,
          ...record.parentIds.map((pid) => getRelation(state, a.id, pid).opinion)
        );
        const opB = Math.max(
          getRelation(state, b.id, child.id).opinion,
          ...record.parentIds.map((pid) => getRelation(state, b.id, pid).opinion)
        );
        return opB - opA || b.rest - a.rest || a.id.localeCompare(b.id);
      })[0];
      if (chosen) {
        reason = `${chosen.name} stepped in as guardian after both parents became unavailable.`;
      }
    }
  }

  if (!chosen) {
    return { ok: false, laborHoursPerDay: record.dailyCareHours, reason: 'No eligible adult guardian at camp.' };
  }

  const changed = record.guardianId !== chosen.id;
  record.guardianId = chosen.id;
  if (ledger.tree[childId]) ledger.tree[childId].guardianId = chosen.id;
  if (changed) {
    recordFamilyHistory(
      ledger,
      state.day,
      'guardianship',
      `${chosen.name} became guardian of ${record.name}. ${reason}`,
      [chosen.id, childId]
    );
    adjustRelation(state, chosen.id, childId, 12, true);
  }
  return { ok: true, guardianId: chosen.id, laborHoursPerDay: record.dailyCareHours, reason };
}

function schoolTrackPrerequisitesMet(state: GameState, track: SchoolTrack, mentor?: Pawn): { ok: boolean; note: string } {
  const idx = getColonyIndex(state);
  if (track === 'camp_schoolhouse' || track === 'scholarly_archive') {
    const hasDeskOrTable =
      (idx.structureCounts.research_bench ?? 0) > 0 || (idx.structureCounts.table ?? 0) > 0;
    if (!hasDeskOrTable) {
      return { ok: false, note: 'Schooling requires a table or research bench at camp.' };
    }
  }
  if (track === 'medical_ward') {
    const hasMedSupport =
      (idx.structureCounts.med_bed ?? 0) > 0 || (mentor && mentor.skills.medical >= 4);
    if (!hasMedSupport) {
      return { ok: false, note: 'Medical ward training requires a med bed or skilled medic mentor.' };
    }
  }
  return { ok: true, note: 'Schooling prerequisites met.' };
}

/**
 * Advances daily childcare, nutrition, guardian labor cost, schooling choice,
 * age progression, portrait epoch snapshots, and coming-of-age graduation (RF-085, RF-086).
 */
export function stepChildCareAndSchoolingDay(
  state: GameState,
  childId: string,
  options?: {
    ageIncrementYears?: number;
    schoolTrack?: SchoolTrack;
    mentorId?: string;
  }
): {
  ok: boolean;
  foodConsumed: number;
  guardianLaborHours: number;
  guardianId?: string;
  skillGain?: { skill: SkillKey; delta: number };
  stageChanged: boolean;
  graduated: boolean;
  note: string;
} {
  const ledger = getFamilyLedger(state);
  const record = ledger.children.find((c) => c.childId === childId);
  const child = state.pawns.find((p) => p.id === childId && !p.dead);
  if (!record || !child) {
    return {
      ok: false,
      foodConsumed: 0,
      guardianLaborHours: 0,
      stageChanged: false,
      graduated: false,
      note: 'Child record missing or child deceased.',
    };
  }

  // Ensure living present guardian
  const currentGuardian = state.pawns.find((p) => p.id === record.guardianId);
  let guardian = currentGuardian;
  if (!guardian || guardian.dead || guardian.downed || !isAtCamp(guardian)) {
    const reassignment = assignChildGuardian(state, childId);
    guardian = reassignment.guardianId
      ? state.pawns.find((p) => p.id === reassignment.guardianId)
      : undefined;
  }

  const prevStage = record.stage;
  const ageStep = options?.ageIncrementYears ?? 1 / DAYS_PER_GENERATION_YEAR;
  record.ageYears = Math.round((record.ageYears + Math.max(0, ageStep)) * 100) / 100;
  child.age = Math.floor(record.ageYears);

  const profile = computeAgeProgression(record.ageYears, record.ageYears < 18);
  record.stage = profile.stage;
  record.dailyCareHours = profile.dailyCareHours;
  record.dailyFoodNeed = profile.dailyFoodNeed;

  // Real food consumption
  const foodConsumed = consumeFoodUnits(state, profile.dailyFoodNeed);
  if (foodConsumed + 0.05 < profile.dailyFoodNeed) {
    record.careDeficitDays += 1;
    child.food = Math.max(15, child.food - 12);
    child.mood = Math.max(20, child.mood - 6);
  } else {
    child.food = Math.min(100, child.food + 8);
  }

  // Real guardian labor cost (rest spent proportional to dailyCareHours)
  let guardianLaborHours = 0;
  if (profile.dailyCareHours > 0) {
    if (guardian) {
      guardianLaborHours = profile.dailyCareHours;
      const restCost = Math.round(profile.dailyCareHours * 3.2);
      guardian.rest = Math.max(12, guardian.rest - restCost);
      adjustRelation(state, guardian.id, child.id, 1, true);
    } else {
      record.careDeficitDays += 1;
      child.mood = Math.max(20, child.mood - 8);
    }
  }

  // Schooling progression for children & youths (ages 6..17)
  let skillGain: { skill: SkillKey; delta: number } | undefined;
  if (options?.schoolTrack) record.schoolTrack = options.schoolTrack;
  if (options?.mentorId) record.mentorId = options.mentorId;

  if (record.ageYears >= 6 && record.ageYears < 18 && record.schoolTrack) {
    const mentor = record.mentorId
      ? state.pawns.find((p) => p.id === record.mentorId && !p.dead && isAtCamp(p))
      : guardian;
    const req = schoolTrackPrerequisitesMet(state, record.schoolTrack, mentor);
    if (req.ok) {
      const targetSkill = TRACK_SKILL_MAP[record.schoolTrack];
      const mentorBonus = mentor && mentor.skills[targetSkill] >= 6 ? 2 : 1;
      child.skills[targetSkill] = Math.min(20, child.skills[targetSkill] + mentorBonus);
      record.schoolTermsCompleted += 1;
      record.chosenFocusSkill = targetSkill;
      skillGain = { skill: targetSkill, delta: mentorBonus };
      if (mentor) {
        mentor.rest = Math.max(15, mentor.rest - 4);
        adjustRelation(state, child.id, mentor.id, 2, true);
      }
      recordFamilyHistory(
        ledger,
        state.day,
        'school',
        `${record.name} completed term ${record.schoolTermsCompleted} in ${record.schoolTrack.replace(/_/g, ' ')} (+${mentorBonus} ${targetSkill}).`,
        mentor ? [child.id, mentor.id] : [child.id]
      );
    }
  }

  // Update physical capacity & portrait snapshot whenever life stage changes
  const stageChanged = prevStage !== record.stage;
  const newMaxHp = Math.round(100 * profile.maxHpMultiplier);
  if (child.maxHp !== newMaxHp) {
    const ratio = child.maxHp > 0 ? child.hp / child.maxHp : 1;
    child.maxHp = newMaxHp;
    child.hp = Math.max(1, Math.min(newMaxHp, Math.round(newMaxHp * ratio)));
  }

  if (stageChanged) {
    const hairColor =
      profile.stage === 'elder' ? '#CFD5DC' : record.inheritedLook.hairColor;
    child.hairColor = hairColor;
    if (child.look) child.look = { ...child.look, hairColor };
    record.portraitSnapshots.push({
      day: state.day,
      ageYears: Math.floor(record.ageYears),
      stage: record.stage,
      agingVisual: profile.agingVisual,
      hairColor,
      facialMarkers: [...profile.facialMarkers],
      workSpeedMultiplier: profile.workSpeedMultiplier,
      note: `Entered ${record.stage} stage at age ${Math.floor(record.ageYears)}.`,
    });
    if (ledger.tree[childId]) {
      ledger.tree[childId].lifeMilestones.push(
        `Reached ${record.stage} stage on Day ${state.day}`
      );
    }
  }

  // Coming-of-age graduation at age 18 (RF-085)
  let graduated = false;
  if (record.ageYears >= 18 && child.isYouth) {
    child.isYouth = false;
    child.growthProgress = 100;
    graduated = true;
    const focusSkill =
      record.chosenFocusSkill ??
      [...ALL_SKILLS].sort((a, b) => child.skills[b] - child.skills[a])[0];
    const career = SKILL_TO_ROLE_TITLE[focusSkill];
    child.roles[career.role] = true;
    child.roles.hauler = true;
    child.job = { type: 'idle', label: 'Ready for adult shift' };
    record.careerChoice = {
      skill: focusSkill,
      roleTitle: career.title,
      decidedDay: state.day,
      reason:
        record.schoolTermsCompleted > 0
          ? `Trained through ${record.schoolTermsCompleted} terms of ${record.schoolTrack?.replace(/_/g, ' ')}.`
          : `Followed family aptitude in ${focusSkill}.`,
    };
    if (ledger.tree[childId]) {
      ledger.tree[childId].careerTitle = career.title;
      ledger.tree[childId].lifeMilestones.push(
        `Came of age on Day ${state.day} as ${career.title}`
      );
    }
    recordFamilyHistory(
      ledger,
      state.day,
      'coming_of_age',
      `${record.name} came of age at 18 as ${career.title} (${record.careerChoice.reason}).`,
      [child.id, ...(guardian ? [guardian.id] : [])]
    );
    announce(state, {
      actor: child,
      other: guardian,
      category: 'house',
      title: `${child.name} comes of age`,
      text: `${child.name} (Gen ${record.generation}) turned 18 and chose ${career.title}. ${record.careerChoice.reason}`,
      plan: `family-grad-${child.id}`,
    });
  }

  return {
    ok: true,
    foodConsumed,
    guardianLaborHours,
    guardianId: guardian?.id,
    skillGain,
    stageChanged,
    graduated,
    note: graduated
      ? `${record.name} graduated into adulthood as ${record.careerChoice?.roleTitle}.`
      : `${record.name} is age ${record.ageYears.toFixed(1)} (${record.stage}), care ${guardianLaborHours}h/day.`,
  };
}

/**
 * Produces an inspectable multi-generation family tree & lineage report safe
 * for UI rendering and save/reload verification (RF-086).
 */
export function buildFamilyTreeSnapshot(state: GameState): {
  generations: number;
  nodes: FamilyTreeNode[];
  lineages: Array<{ rootId: string; memberIds: string[]; maxGeneration: number }>;
} {
  const ledger = getFamilyLedger(state);
  // Sync live status & names from current state.pawns
  for (const pawn of state.pawns) {
    if (pawn.faction !== 'colony') continue;
    if (ledger.tree[pawn.id]) {
      ledger.tree[pawn.id].name = pawn.name;
      ledger.tree[pawn.id].alive = !pawn.dead;
      if (pawn.dead && ledger.tree[pawn.id].diedDay == null) {
        ledger.tree[pawn.id].diedDay = state.day;
      }
    }
  }

  const nodes = Object.values(ledger.tree).sort(
    (a, b) => a.generation - b.generation || a.bornDay - b.bornDay || a.id.localeCompare(b.id)
  );
  const generations = nodes.reduce((max, n) => Math.max(max, n.generation), 0);

  const roots = nodes.filter((n) => n.parentIds.length === 0);
  const lineages = roots.map((root) => {
    const visited = new Set<string>([root.id]);
    const queue = [root.id];
    let maxGen = root.generation;
    while (queue.length > 0) {
      const id = queue.shift()!;
      const cur = ledger.tree[id];
      if (!cur) continue;
      maxGen = Math.max(maxGen, cur.generation);
      for (const cid of cur.childIds) {
        if (!visited.has(cid)) {
          visited.add(cid);
          queue.push(cid);
        }
      }
    }
    return {
      rootId: root.id,
      memberIds: Array.from(visited),
      maxGeneration: maxGen,
    };
  });

  return { generations, nodes, lineages };
}
