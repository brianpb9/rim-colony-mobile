/**
 * RimWorld-Style Mandatory Multi-Day Bed Rest, Combat Limb Loss &
 * 3-Tier Prosthetics / Bionics / Neural AI Chip System (Wave 30 Standalone Core Module).
 *
 * Pure, deterministic (zero non-deterministic RNG), zero-arbitrage, save-compact (< 4 KB).
 * Ready to wire directly into engine.ts, medical AI, and Hospital/Surgery UI.
 */

import {
  normalizeUnlockedTechs,
  type DeepTechId,
  type UnlockedTechInput,
} from './deepTechTree';

// ── TYPES ────────────────────────────────────────────────────────────────────

export type LimbSlot =
  | 'left_leg'
  | 'right_leg'
  | 'left_arm'
  | 'right_arm'
  | 'eye'
  | 'brain';

export type AmputableLimbSlot = Exclude<LimbSlot, 'brain'>;

export type CombatTargetPart = LimbSlot | 'leg' | 'arm' | 'head' | 'torso' | 'random';

export type ImplantTier =
  | 'natural'
  | 'missing'
  | 'peg_leg'
  | 'wooden_hand'
  | 'steel_prosthetic_leg'
  | 'steel_prosthetic_arm'
  | 'bionic_leg'
  | 'bionic_arm'
  | 'bionic_eye'
  | 'neural_ai_chip';

export type CraftableImplantId = Exclude<ImplantTier, 'natural' | 'missing'>;

export type SurgeryTier = 'none' | 'wooden' | 'steel' | 'bionic' | 'neural';

export type SurgeryTierInput = SurgeryTier | 0 | 1 | 2 | 3 | 4;

export type PawnImplants = Record<LimbSlot, ImplantTier>;

export interface MedicalRecoveryState {
  bedRestDaysRemaining: number;
  bedRestReason: string;
  lastTendedDay: number;
  surgeryRecoveryDays: number;
}

export interface BedRestStepOptions {
  inBed: boolean;
  inHospitalBed?: boolean;
  hasVitalsMonitor?: boolean;
  doctorSkill?: number;
  tended?: boolean;
  currentDay?: number;
  currentHp?: number;
  maxHp?: number;
}

export interface BedRestStepResult {
  recovery: MedicalRecoveryState;
  recoveryRate: number;
  daysReduced: number;
  hpHealed: number;
  newHp?: number;
  stillRestricted: boolean;
  recoveredNow: boolean;
}

export interface ImplantCraftCost {
  wood?: number;
  steel?: number;
  component?: number;
  silver?: number;
}

export interface ImplantCatalogEntry {
  readonly id: ImplantTier;
  readonly name: string;
  readonly shortLabel: string;
  readonly tierClass: 'baseline' | 'missing' | 'wooden' | 'steel' | 'bionic' | 'neural';
  readonly craftable: boolean;
  readonly compatibleSlots: readonly LimbSlot[];
  readonly craftCost: Readonly<ImplantCraftCost>;
  readonly requiredTech: DeepTechId | null;
  readonly surgeryTier: SurgeryTier;
  readonly efficiency: number;
  readonly researchBonus: number;
  readonly silverValue: number;
  readonly description: string;
}

export interface ImplantResourceBag {
  wood: number;
  steel: number;
  silver: number;
  component?: number;
  medicine?: number;
  [key: string]: number | undefined;
}

export type ImplantStock = Partial<Record<CraftableImplantId, number>>;

export interface ImplantSurgeryStock {
  implants?: ImplantStock;
  medicine?: number;
  peg_leg?: number;
  wooden_hand?: number;
  steel_prosthetic_leg?: number;
  steel_prosthetic_arm?: number;
  bionic_leg?: number;
  bionic_arm?: number;
  bionic_eye?: number;
  neural_ai_chip?: number;
  [key: string]: unknown;
}

export interface CombatLimbLossResult {
  crippled: boolean;
  lostSlot: AmputableLimbSlot | null;
  effectiveDamage: number;
  chance: number;
  roll: number;
  reason: string;
}

export interface LimbPerformanceModifiers {
  moveSpeedMult: number;
  workSpeedMult: number;
  accuracyMult: number;
  researchMult: number;
  hasProsthetic: boolean;
  hasBionic: boolean;
  hasMissingLimb: boolean;
  summary: string;
}

export interface CraftImplantResult {
  ok: boolean;
  implantId: CraftableImplantId | null;
  item: ImplantCatalogEntry | null;
  costPaid: ImplantCraftCost;
  stockCount: number;
  reason: string;
}

export interface ImplantSurgeryOptions {
  doctorSkill: number;
  hasMedicine: boolean;
  inHospitalBed: boolean;
  hasVitalsMonitor: boolean;
  seed: number | string;
  targetSlot?: LimbSlot;
  allowDowngrade?: boolean;
  currentDay?: number;
}

export interface ImplantSurgeryResult {
  ok: boolean;
  attempted: boolean;
  succeeded: boolean;
  implantId: CraftableImplantId | null;
  targetSlot: LimbSlot | null;
  previousTier: ImplantTier | null;
  successChance: number;
  roll: number;
  consumedImplant: boolean;
  consumedMedicine: boolean;
  postOpBedRestDays: number;
  complicationDamage: number;
  implants: PawnImplants;
  recovery: MedicalRecoveryState;
  reason: string;
}

export interface ColonistBionicsRecord {
  implants: PawnImplants;
  recovery: MedicalRecoveryState;
}

export interface CompactColonyBionicsSave {
  c?: Record<
    string,
    {
      i?: Partial<Record<LimbSlot, ImplantTier>>;
      r?: [number, string, number, number];
    }
  >;
  s?: Partial<Record<CraftableImplantId, number>>;
}

// ── CONSTANTS ────────────────────────────────────────────────────────────────

export const LIMB_SLOTS: readonly LimbSlot[] = [
  'left_leg',
  'right_leg',
  'left_arm',
  'right_arm',
  'eye',
  'brain',
] as const;

export const AMPUTABLE_SLOTS: readonly AmputableLimbSlot[] = [
  'left_leg',
  'right_leg',
  'left_arm',
  'right_arm',
  'eye',
] as const;

export const CRAFTABLE_IMPLANT_IDS: readonly CraftableImplantId[] = [
  'peg_leg',
  'wooden_hand',
  'steel_prosthetic_leg',
  'steel_prosthetic_arm',
  'bionic_leg',
  'bionic_arm',
  'bionic_eye',
  'neural_ai_chip',
] as const;

export const LIMB_SLOT_LABELS: Readonly<Record<LimbSlot, string>> = {
  left_leg: 'Left Leg',
  right_leg: 'Right Leg',
  left_arm: 'Left Arm',
  right_arm: 'Right Arm',
  eye: 'Eye',
  brain: 'Brain',
};

/** Reference unit prices matching RimFront BASE_UNIT_PRICES for zero-arbitrage checks. */
export const MATERIAL_REFERENCE_PRICES = Object.freeze({
  wood: 1.15,
  steel: 2.0,
  component: 32.0,
  silver: 1.0,
});

/** Reference floor liquidation rates (sell prices) ensuring zero craft-to-sell silver arbitrage. */
export const MATERIAL_SELL_FLOOR_PRICES = Object.freeze({
  wood: 0.8,
  steel: 1.4,
  component: 22.0,
  silver: 1.0,
});

export const BED_REST_RATE_NORMAL_BED = 1.0;
export const BED_REST_RATE_HOSPITAL_BED = 1.45;
export const BED_REST_RATE_OFF_BED = 0.35;
export const BED_REST_VITALS_MONITOR_BONUS = 0.2;
export const BED_REST_TENDED_BASE_BONUS = 0.25;
export const BED_REST_DOCTOR_SKILL_BONUS_PER_LEVEL = 0.01;
export const BASE_HP_HEAL_PER_DAY = 24;

export const IMPLANT_CATALOG: Readonly<Record<ImplantTier, ImplantCatalogEntry>> = Object.freeze({
  natural: {
    id: 'natural',
    name: 'Natural Limb',
    shortLabel: 'Natural',
    tierClass: 'baseline',
    craftable: false,
    compatibleSlots: ['left_leg', 'right_leg', 'left_arm', 'right_arm', 'eye', 'brain'],
    craftCost: {},
    requiredTech: null,
    surgeryTier: 'none',
    efficiency: 1.0,
    researchBonus: 0,
    silverValue: 0,
    description: 'Healthy biological organ or limb operating at full baseline capacity.',
  },
  missing: {
    id: 'missing',
    name: 'Missing / Crippled',
    shortLabel: 'Missing',
    tierClass: 'missing',
    craftable: false,
    compatibleSlots: ['left_leg', 'right_leg', 'left_arm', 'right_arm', 'eye'],
    craftCost: {},
    requiredTech: null,
    surgeryTier: 'none',
    efficiency: 0.45,
    researchBonus: 0,
    silverValue: 0,
    description: 'Permanently crippled or amputated in combat. Severely impairs mobility, manipulation, or aim until replaced.',
  },
  peg_leg: {
    id: 'peg_leg',
    name: 'Wooden Peg Leg',
    shortLabel: 'Peg Leg',
    tierClass: 'wooden',
    craftable: true,
    compatibleSlots: ['left_leg', 'right_leg'],
    craftCost: { wood: 8 },
    requiredTech: 'wood_prosthetics',
    surgeryTier: 'wooden',
    efficiency: 0.65,
    researchBonus: 0,
    silverValue: 5,
    description: 'Carved hardwood peg leg that restores stable walking (65% limb efficiency) after leg amputation.',
  },
  wooden_hand: {
    id: 'wooden_hand',
    name: 'Wooden Hook Hand',
    shortLabel: 'Wooden Hand',
    tierClass: 'wooden',
    craftable: true,
    compatibleSlots: ['left_arm', 'right_arm'],
    craftCost: { wood: 8 },
    requiredTech: 'wood_prosthetics',
    surgeryTier: 'wooden',
    efficiency: 0.65,
    researchBonus: 0,
    silverValue: 5,
    description: 'Strapped timber cuff and iron hook restoring basic tool grip (65% limb efficiency).',
  },
  steel_prosthetic_leg: {
    id: 'steel_prosthetic_leg',
    name: 'Steel Prosthetic Leg',
    shortLabel: 'Steel Leg',
    tierClass: 'steel',
    craftable: true,
    compatibleSlots: ['left_leg', 'right_leg'],
    craftCost: { steel: 25, component: 2 },
    requiredTech: 'steel_prosthetics',
    surgeryTier: 'steel',
    efficiency: 0.88,
    researchBonus: 0,
    silverValue: 58,
    description: 'Articulated steel-and-spring prosthetic leg restoring near-natural stride (88% limb efficiency).',
  },
  steel_prosthetic_arm: {
    id: 'steel_prosthetic_arm',
    name: 'Steel Prosthetic Arm',
    shortLabel: 'Steel Arm',
    tierClass: 'steel',
    craftable: true,
    compatibleSlots: ['left_arm', 'right_arm'],
    craftCost: { steel: 25, component: 2 },
    requiredTech: 'steel_prosthetics',
    surgeryTier: 'steel',
    efficiency: 0.88,
    researchBonus: 0,
    silverValue: 58,
    description: 'Precision-machined steel prosthetic arm with mechanical tendons (88% limb efficiency).',
  },
  bionic_leg: {
    id: 'bionic_leg',
    name: 'Bionic Leg',
    shortLabel: 'Bionic Leg',
    tierClass: 'bionic',
    craftable: true,
    compatibleSlots: ['left_leg', 'right_leg'],
    craftCost: { steel: 45, component: 4, silver: 40 },
    requiredTech: 'bionic_surgery',
    surgeryTier: 'bionic',
    efficiency: 1.25,
    researchBonus: 0,
    silverValue: 135,
    description: 'Cybernetic myomer leg delivering superhuman sprint speed and endurance (125% efficiency).',
  },
  bionic_arm: {
    id: 'bionic_arm',
    name: 'Bionic Arm',
    shortLabel: 'Bionic Arm',
    tierClass: 'bionic',
    craftable: true,
    compatibleSlots: ['left_arm', 'right_arm'],
    craftCost: { steel: 45, component: 4, silver: 40 },
    requiredTech: 'bionic_surgery',
    surgeryTier: 'bionic',
    efficiency: 1.25,
    researchBonus: 0,
    silverValue: 135,
    description: 'Cybernetic manipulator arm granting superhuman crafting, building, and melee dexterity (125% efficiency).',
  },
  bionic_eye: {
    id: 'bionic_eye',
    name: 'Bionic Eye',
    shortLabel: 'Bionic Eye',
    tierClass: 'bionic',
    craftable: true,
    compatibleSlots: ['eye'],
    craftCost: { steel: 45, component: 4, silver: 40 },
    requiredTech: 'bionic_surgery',
    surgeryTier: 'bionic',
    efficiency: 1.25,
    researchBonus: 0,
    silverValue: 135,
    description: 'Multi-spectrum optical implant providing rangefinder targeting and crystal clarity (125% accuracy).',
  },
  neural_ai_chip: {
    id: 'neural_ai_chip',
    name: 'Neural AI Chip',
    shortLabel: 'Neural AI Chip',
    tierClass: 'neural',
    craftable: true,
    compatibleSlots: ['brain'],
    craftCost: { steel: 30, component: 5, silver: 80 },
    requiredTech: 'neural_ai_chips',
    surgeryTier: 'neural',
    efficiency: 1.3,
    researchBonus: 0.3,
    silverValue: 160,
    description: 'Cranial AI co-processor accelerating scientific research and skill learning by +30%.',
  },
});

const SURGERY_BASE_SUCCESS: Readonly<Record<SurgeryTier, number>> = {
  none: 1.0,
  wooden: 0.78,
  steel: 0.7,
  bionic: 0.6,
  neural: 0.54,
};

const SURGERY_POST_OP_DAYS: Readonly<Record<SurgeryTier, number>> = {
  none: 0,
  wooden: 0.75,
  steel: 1.25,
  bionic: 1.65,
  neural: 2.0,
};

const VALID_IMPLANT_TIERS: ReadonlySet<string> = new Set(Object.keys(IMPLANT_CATALOG));
const VALID_CRAFTABLE_SET: ReadonlySet<string> = new Set(CRAFTABLE_IMPLANT_IDS);
const VALID_LIMB_SLOTS: ReadonlySet<string> = new Set(LIMB_SLOTS);

// ── DETERMINISTIC INTEGER HASHING (ZERO NON-DETERMINISTIC RNG) ───────────────

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function hashSeedToUint32(seed: number | string): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (Math.imul(Math.floor(seed) | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
  }
  const str = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mixUint32(state: number, value: number): number {
  let x = (state ^ ((value | 0) + 0x9e3779b9)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

/** Deterministic integer hash mapped cleanly into [0, 1). */
export function deterministicHashUnit(
  seed: number | string,
  saltA = 0,
  saltB = 0,
  saltC = 0
): number {
  let h = hashSeedToUint32(seed);
  h = mixUint32(h, saltA);
  h = mixUint32(h, saltB);
  h = mixUint32(h, saltC);
  return h / 4294967296;
}

// ── TYPE GUARDS & FACTORIES ──────────────────────────────────────────────────

export function isCraftableImplantId(id: string): id is CraftableImplantId {
  return VALID_CRAFTABLE_SET.has(id);
}

export function isImplantTier(id: string): id is ImplantTier {
  return VALID_IMPLANT_TIERS.has(id);
}

export function isLimbSlot(slot: string): slot is LimbSlot {
  return VALID_LIMB_SLOTS.has(slot);
}

export function createInitialMedicalRecoveryState(): MedicalRecoveryState {
  return {
    bedRestDaysRemaining: 0,
    bedRestReason: '',
    lastTendedDay: -1,
    surgeryRecoveryDays: 0,
  };
}

export function createNaturalImplants(): PawnImplants {
  return {
    left_leg: 'natural',
    right_leg: 'natural',
    left_arm: 'natural',
    right_arm: 'natural',
    eye: 'natural',
    brain: 'natural',
  };
}

export function normalizePawnImplants(implants: Partial<PawnImplants> | null | undefined): PawnImplants {
  const base = createNaturalImplants();
  if (!implants) return base;
  for (const slot of LIMB_SLOTS) {
    const val = implants[slot];
    if (typeof val === 'string' && isImplantTier(val)) {
      const entry = IMPLANT_CATALOG[val];
      if (entry.compatibleSlots.includes(slot)) {
        base[slot] = val;
      }
    }
  }
  return base;
}

export function computeImplantMaterialValue(
  implantId: CraftableImplantId,
  mode: 'base' | 'sell_floor' = 'base'
): number {
  const cost = IMPLANT_CATALOG[implantId].craftCost;
  const prices = mode === 'base' ? MATERIAL_REFERENCE_PRICES : MATERIAL_SELL_FLOOR_PRICES;
  return round4(
    (cost.wood ?? 0) * prices.wood +
      (cost.steel ?? 0) * prices.steel +
      (cost.component ?? 0) * prices.component +
      (cost.silver ?? 0) * prices.silver
  );
}

// ── PART 1: MANDATORY MULTI-DAY BED REST RECOVERY ────────────────────────────

function normalizeSurgeryTier(surgeryTier: SurgeryTierInput | undefined): SurgeryTier {
  if (surgeryTier === undefined || surgeryTier === 'none' || surgeryTier === 0) return 'none';
  if (surgeryTier === 'wooden' || surgeryTier === 1) return 'wooden';
  if (surgeryTier === 'steel' || surgeryTier === 2) return 'steel';
  if (surgeryTier === 'bionic' || surgeryTier === 3) return 'bionic';
  if (surgeryTier === 'neural' || surgeryTier === 4) return 'neural';
  return 'none';
}

/**
 * Computes mandatory multi-day bed rest duration in game days:
 * - Downed/critical (hpRatio < 0.35 or severeWoundCount >= 2): 1.5 - 3.5 days.
 * - Moderate injury (hpRatio < 0.65 or severeWoundCount === 1): 0.4 - 1.35 days.
 * - Post-surgery adds 0.75 (wooden), 1.25 (steel), 1.65 (bionic), or 2.0 (neural) days.
 */
export function computeRequiredBedRestDays(
  hpRatio: number,
  severeWoundCount: number,
  surgeryTier: SurgeryTierInput = 'none'
): number {
  const safeHpRatio = Number.isFinite(hpRatio) ? Math.max(0, Math.min(1, hpRatio)) : 1;
  const wounds = Number.isFinite(severeWoundCount)
    ? Math.max(0, Math.floor(severeWoundCount))
    : 0;
  const tier = normalizeSurgeryTier(surgeryTier);

  let injuryDays = 0;
  if (safeHpRatio < 0.35 || wounds >= 2) {
    const missingCriticalRatio = (0.35 - Math.min(0.35, safeHpRatio)) / 0.35;
    const rawCritical = 1.5 + missingCriticalRatio * 1.1 + Math.min(4, wounds) * 0.28;
    injuryDays = Math.max(1.5, Math.min(3.5, rawCritical));
  } else if (safeHpRatio < 0.65 || wounds === 1) {
    const missingModerateRatio = (0.65 - Math.min(0.65, safeHpRatio)) / 0.3;
    const rawModerate = missingModerateRatio * 0.75 + wounds * 0.45;
    injuryDays = Math.max(0.4, Math.min(1.35, rawModerate));
  }

  const surgeryDays = SURGERY_POST_OP_DAYS[tier];
  const total = Math.min(5.5, injuryDays + surgeryDays);
  return round3(total);
}

/** Returns true while the colonist has mandatory bed rest remaining and must stay off duty. */
export function isColonistRestrictedToBedRest(
  recovery: MedicalRecoveryState | null | undefined
): boolean {
  if (!recovery) return false;
  return Number.isFinite(recovery.bedRestDaysRemaining) && recovery.bedRestDaysRemaining > 0.0001;
}

/** Pure helper that assigns or extends mandatory bed rest for combat trauma or surgery. */
export function assignMandatoryBedRest(
  recovery: MedicalRecoveryState,
  requiredDays: number,
  reason: string,
  opts?: { isSurgery?: boolean; stackWithExisting?: boolean; currentDay?: number }
): MedicalRecoveryState {
  const days = Number.isFinite(requiredDays) ? Math.max(0, requiredDays) : 0;
  const currentRest = Math.max(0, recovery.bedRestDaysRemaining || 0);
  const currentSurgery = Math.max(0, recovery.surgeryRecoveryDays || 0);
  const nextRest = opts?.stackWithExisting
    ? round3(Math.min(5.5, currentRest + days))
    : round3(Math.min(5.5, Math.max(currentRest, days)));
  const nextSurgery = opts?.isSurgery
    ? round3(Math.min(4.0, opts.stackWithExisting ? currentSurgery + days : Math.max(currentSurgery, days)))
    : currentSurgery;

  return {
    bedRestDaysRemaining: nextRest,
    bedRestReason: nextRest > 0 ? reason || recovery.bedRestReason || 'Mandatory bed rest' : '',
    lastTendedDay:
      typeof opts?.currentDay === 'number' && Number.isFinite(opts.currentDay)
        ? opts.currentDay
        : recovery.lastTendedDay,
    surgeryRecoveryDays: nextSurgery,
  };
}

/**
 * Advances mandatory bed rest & gradual HP healing smoothly over dtDays.
 * Recovery speed multipliers:
 * - Normal Bed: 1.0x
 * - Hospital Bed: 1.45x
 * - Forced Off-Bed: 0.35x
 * - Vitals Monitor (when in bed): +20% (x1.20)
 * - Tended by Doctor: +25% base + 1% per Doctor skill level (x1.25 .. x1.45)
 */
export function stepBedRestRecovery(
  recovery: MedicalRecoveryState,
  dtDays: number,
  opts: BedRestStepOptions
): BedRestStepResult {
  const safeDt = Number.isFinite(dtDays) ? Math.max(0, dtDays) : 0;
  const inHospitalBed = Boolean(opts.inHospitalBed);
  const inAnyBed = Boolean(opts.inBed || inHospitalBed);
  const hasVitalsMonitor = Boolean(opts.hasVitalsMonitor && inAnyBed);
  const tended = Boolean(opts.tended);
  const doctorSkill = Number.isFinite(opts.doctorSkill ?? 0)
    ? Math.max(0, Math.min(20, opts.doctorSkill ?? 0))
    : 0;

  const bedMult = inHospitalBed
    ? BED_REST_RATE_HOSPITAL_BED
    : inAnyBed
      ? BED_REST_RATE_NORMAL_BED
      : BED_REST_RATE_OFF_BED;
  const monitorMult = hasVitalsMonitor ? 1 + BED_REST_VITALS_MONITOR_BONUS : 1.0;
  const tendMult = tended
    ? 1 + BED_REST_TENDED_BASE_BONUS + doctorSkill * BED_REST_DOCTOR_SKILL_BONUS_PER_LEVEL
    : 1.0;

  const recoveryRate = round4(bedMult * monitorMult * tendMult);
  const prevRest = Math.max(0, Number.isFinite(recovery.bedRestDaysRemaining) ? recovery.bedRestDaysRemaining : 0);
  const prevSurgery = Math.max(0, Number.isFinite(recovery.surgeryRecoveryDays) ? recovery.surgeryRecoveryDays : 0);

  if (safeDt <= 0) {
    const copy: MedicalRecoveryState = {
      bedRestDaysRemaining: round3(prevRest),
      bedRestReason: prevRest > 0.0001 ? recovery.bedRestReason : '',
      lastTendedDay: recovery.lastTendedDay,
      surgeryRecoveryDays: round3(prevSurgery),
    };
    return {
      recovery: copy,
      recoveryRate,
      daysReduced: 0,
      hpHealed: 0,
      ...(opts.currentHp !== undefined ? { newHp: opts.currentHp } : {}),
      stillRestricted: isColonistRestrictedToBedRest(copy),
      recoveredNow: false,
    };
  }

  const effectiveProgress = safeDt * recoveryRate;
  const rawNextRest = Math.max(0, prevRest - effectiveProgress);
  const nextRest = rawNextRest < 0.0001 ? 0 : round3(rawNextRest);
  const rawNextSurgery = Math.max(0, prevSurgery - effectiveProgress);
  const nextSurgery = rawNextSurgery < 0.0001 ? 0 : round3(rawNextSurgery);
  const daysReduced = round3(Math.max(0, prevRest - nextRest));
  const recoveredNow = prevRest > 0.0001 && nextRest === 0;

  const maxHp = Number.isFinite(opts.maxHp ?? 100) ? Math.max(1, opts.maxHp ?? 100) : 100;
  const rawHeal = (BASE_HP_HEAL_PER_DAY * (maxHp / 100)) * effectiveProgress;

  let hpHealed = round4(rawHeal);
  let newHp: number | undefined;
  if (typeof opts.currentHp === 'number' && Number.isFinite(opts.currentHp)) {
    const clampedCurrent = Math.max(0, Math.min(maxHp, opts.currentHp));
    newHp = round4(Math.min(maxHp, clampedCurrent + rawHeal));
    hpHealed = round4(Math.max(0, newHp - clampedCurrent));
  }

  const nextState: MedicalRecoveryState = {
    bedRestDaysRemaining: nextRest,
    bedRestReason: nextRest > 0 ? recovery.bedRestReason : '',
    lastTendedDay:
      tended && typeof opts.currentDay === 'number' && Number.isFinite(opts.currentDay)
        ? opts.currentDay
        : recovery.lastTendedDay,
    surgeryRecoveryDays: nextSurgery,
  };

  return {
    recovery: nextState,
    recoveryRate,
    daysReduced,
    hpHealed,
    ...(newHp !== undefined ? { newHp } : {}),
    stillRestricted: isColonistRestrictedToBedRest(nextState),
    recoveredNow,
  };
}

// ── PART 2: COMBAT LIMB LOSS, MODIFIERS, CRAFTING & SURGERY ──────────────────

function resolveCombatTargetSlot(
  targetPart: CombatTargetPart | undefined,
  seed: number | string,
  hitDamage: number
): { slot: AmputableLimbSlot; partModifier: number; partCode: number } {
  const part = targetPart ?? 'random';
  const sideBit = deterministicHashUnit(seed, Math.round(hitDamage * 10), 17, 31);

  switch (part) {
    case 'left_leg':
      return { slot: 'left_leg', partModifier: 1.0, partCode: 1 };
    case 'right_leg':
      return { slot: 'right_leg', partModifier: 1.0, partCode: 2 };
    case 'left_arm':
      return { slot: 'left_arm', partModifier: 0.95, partCode: 3 };
    case 'right_arm':
      return { slot: 'right_arm', partModifier: 0.95, partCode: 4 };
    case 'eye':
      return { slot: 'eye', partModifier: 0.72, partCode: 5 };
    case 'brain':
    case 'head':
      // Direct head trauma can blind/destroy an eye, never amputate the brain as a missing limb.
      return { slot: 'eye', partModifier: 0.65, partCode: 6 };
    case 'leg':
      return {
        slot: sideBit < 0.5 ? 'left_leg' : 'right_leg',
        partModifier: 1.0,
        partCode: 7,
      };
    case 'arm':
      return {
        slot: sideBit < 0.5 ? 'left_arm' : 'right_arm',
        partModifier: 0.95,
        partCode: 8,
      };
    case 'torso': {
      // Only massive blasts/shrapnel hitting torso shear an extremity.
      const splashSlot: AmputableLimbSlot =
        sideBit < 0.25
          ? 'left_arm'
          : sideBit < 0.5
            ? 'right_arm'
            : sideBit < 0.75
              ? 'left_leg'
              : 'right_leg';
      return { slot: splashSlot, partModifier: 0.35, partCode: 9 };
    }
    case 'random':
    default: {
      const slot: AmputableLimbSlot =
        sideBit < 0.26
          ? 'left_leg'
          : sideBit < 0.52
            ? 'right_leg'
            : sideBit < 0.73
              ? 'left_arm'
              : sideBit < 0.94
                ? 'right_arm'
                : 'eye';
      return { slot, partModifier: slot === 'eye' ? 0.72 : 1.0, partCode: 10 };
    }
  }
}

/**
 * Deterministic combat limb-loss roll driven purely by integer hashing.
 * Heavy gunshot/explosion/melee hits (>= 18 effective damage after armor) can permanently
 * cripple or sever a leg, arm, or eye.
 */
export function rollCombatLimbLoss(
  seed: number | string,
  hitDamage: number,
  targetPart: CombatTargetPart = 'random',
  armorMitigation = 0
): CombatLimbLossResult {
  const safeDamage = Number.isFinite(hitDamage) ? Math.max(0, hitDamage) : 0;
  const rawArmor = Number.isFinite(armorMitigation) ? Math.max(0, armorMitigation) : 0;
  const normalizedArmor = rawArmor > 1 ? Math.min(0.95, rawArmor / 100) : Math.min(0.95, rawArmor);
  const effectiveDamage = round4(safeDamage * (1 - normalizedArmor));

  const resolved = resolveCombatTargetSlot(targetPart, seed, safeDamage);
  const roll = round4(
    deterministicHashUnit(
      seed,
      Math.round(safeDamage * 100),
      resolved.partCode,
      Math.round(normalizedArmor * 1000)
    )
  );

  // Light hits or well-armored hits never permanently sever limbs.
  const threshold = targetPart === 'torso' ? 42 : 18;
  if (effectiveDamage < threshold) {
    return {
      crippled: false,
      lostSlot: null,
      effectiveDamage,
      chance: 0,
      roll,
      reason:
        normalizedArmor > 0
          ? 'Armor mitigated hit below limb-crippling threshold.'
          : 'Hit damage too light to cause permanent limb loss.',
    };
  }

  const baseChance = Math.min(0.68, 0.08 + (effectiveDamage - 18) * 0.015);
  const chance = round4(Math.min(0.75, baseChance * resolved.partModifier));
  const crippled = roll < chance;

  return {
    crippled,
    lostSlot: crippled ? resolved.slot : null,
    effectiveDamage,
    chance,
    roll,
    reason: crippled
      ? `Heavy trauma permanently crippled ${LIMB_SLOT_LABELS[resolved.slot]}.`
      : `Colonist endured heavy trauma without permanent ${LIMB_SLOT_LABELS[resolved.slot]} loss.`,
  };
}

/** Pure helper applying permanent limb crippling to a colonist's implant map. */
export function applyLimbLoss(implants: PawnImplants, slot: AmputableLimbSlot): PawnImplants {
  return {
    ...normalizePawnImplants(implants),
    [slot]: 'missing',
  };
}

/**
 * Computes live gameplay stat multipliers from a colonist's limbs and implants:
 * - Missing limb: 0.45 efficiency
 * - Wooden Peg Leg / Hook Hand: 0.65 efficiency
 * - Steel Prosthetic Leg / Arm: 0.88 efficiency
 * - Natural limb: 1.00 efficiency
 * - Bionic Leg / Arm / Eye: 1.25 efficiency (superhuman)
 * - Neural AI Chip: +30% research & learning speed (1.30x)
 */
export function computeLimbPerformanceModifiers(
  implants: Partial<PawnImplants> | null | undefined
): LimbPerformanceModifiers {
  const norm = normalizePawnImplants(implants);
  const leftLeg = IMPLANT_CATALOG[norm.left_leg];
  const rightLeg = IMPLANT_CATALOG[norm.right_leg];
  const leftArm = IMPLANT_CATALOG[norm.left_arm];
  const rightArm = IMPLANT_CATALOG[norm.right_arm];
  const eye = IMPLANT_CATALOG[norm.eye];
  const brain = IMPLANT_CATALOG[norm.brain];

  const moveSpeedMult = round4((leftLeg.efficiency + rightLeg.efficiency) / 2);
  const workSpeedMult = round4((leftArm.efficiency + rightArm.efficiency) / 2);
  // Healthy/bionic arms preserve exact eye efficiency; impaired arms slightly reduce aiming steadiness.
  const armSteadyFactor = workSpeedMult < 1 ? 0.85 + 0.15 * workSpeedMult : 1.0;
  const accuracyMult = round4(eye.efficiency * armSteadyFactor);
  const researchMult = round4(1 + brain.researchBonus);

  let hasMissingLimb = false;
  let hasProsthetic = false;
  let hasBionic = false;
  const highlights: string[] = [];

  for (const slot of LIMB_SLOTS) {
    const tier = norm[slot];
    const entry = IMPLANT_CATALOG[tier];
    if (tier === 'missing') {
      hasMissingLimb = true;
      highlights.push(`Missing ${LIMB_SLOT_LABELS[slot]}`);
    } else if (entry.tierClass === 'wooden' || entry.tierClass === 'steel') {
      hasProsthetic = true;
      highlights.push(entry.shortLabel);
    } else if (entry.tierClass === 'bionic' || entry.tierClass === 'neural') {
      hasBionic = true;
      highlights.push(entry.shortLabel);
    }
  }

  let summary: string;
  if (highlights.length === 0) {
    summary = 'All limbs natural (100%)';
  } else {
    const statsNote: string[] = [];
    if (moveSpeedMult !== 1) statsNote.push(`Move ${Math.round(moveSpeedMult * 100)}%`);
    if (workSpeedMult !== 1) statsNote.push(`Work ${Math.round(workSpeedMult * 100)}%`);
    if (accuracyMult !== 1) statsNote.push(`Aim ${Math.round(accuracyMult * 100)}%`);
    if (researchMult !== 1) statsNote.push(`Research ${Math.round(researchMult * 100)}%`);
    summary = `${highlights.join(', ')}${statsNote.length > 0 ? ` (${statsNote.join(', ')})` : ''}`;
  }

  return {
    moveSpeedMult,
    workSpeedMult,
    accuracyMult,
    researchMult,
    hasProsthetic,
    hasBionic,
    hasMissingLimb,
    summary,
  };
}

/**
 * Crafts a prosthetic, bionic, or neural implant item with strict tech gating and atomic cost deduction.
 * Zero freebies: if any single resource is missing or tech is locked, nothing is deducted.
 */
export function craftImplantItem(
  resources: ImplantResourceBag,
  unlockedTechs: UnlockedTechInput,
  implantId: string,
  stock?: ImplantStock
): CraftImplantResult {
  if (!isCraftableImplantId(implantId)) {
    return {
      ok: false,
      implantId: null,
      item: null,
      costPaid: {},
      stockCount: 0,
      reason: `Unknown or non-craftable implant: ${implantId}`,
    };
  }

  const entry = IMPLANT_CATALOG[implantId];
  const unlocked = normalizeUnlockedTechs(unlockedTechs);
  if (entry.requiredTech && !unlocked.has(entry.requiredTech)) {
    return {
      ok: false,
      implantId,
      item: entry,
      costPaid: {},
      stockCount: stock?.[implantId] ?? 0,
      reason: `Requires technology: ${entry.requiredTech}`,
    };
  }

  // Atomic pre-validation across all required ingredients
  const requiredKeys = Object.keys(entry.craftCost) as Array<keyof ImplantCraftCost>;
  for (const key of requiredKeys) {
    const needed = entry.craftCost[key] ?? 0;
    if (needed <= 0) continue;
    const available = resources[key] ?? 0;
    if (!Number.isFinite(available) || available < needed) {
      return {
        ok: false,
        implantId,
        item: entry,
        costPaid: {},
        stockCount: stock?.[implantId] ?? 0,
        reason: `Insufficient ${key} (need ${needed}, have ${Math.max(0, Math.floor(available))}).`,
      };
    }
  }

  // Atomic deduction
  const costPaid: ImplantCraftCost = {};
  for (const key of requiredKeys) {
    const needed = entry.craftCost[key] ?? 0;
    if (needed <= 0) continue;
    resources[key] = round4((resources[key] ?? 0) - needed);
    costPaid[key] = needed;
  }

  let stockCount = 1;
  if (stock) {
    stockCount = Math.max(0, Math.floor(stock[implantId] ?? 0)) + 1;
    stock[implantId] = stockCount;
  }

  return {
    ok: true,
    implantId,
    item: entry,
    costPaid,
    stockCount,
    reason: `Crafted ${entry.name}.`,
  };
}

/** Pure surgical success-chance preview scaled by surgery tier, doctor skill, hospital bed, and vitals monitor. */
export function computeImplantSurgerySuccessChance(
  implantId: CraftableImplantId,
  opts: Pick<ImplantSurgeryOptions, 'doctorSkill' | 'inHospitalBed' | 'hasVitalsMonitor'>
): number {
  const entry = IMPLANT_CATALOG[implantId];
  const base = SURGERY_BASE_SUCCESS[entry.surgeryTier];
  const skill = Number.isFinite(opts.doctorSkill)
    ? Math.max(0, Math.min(20, opts.doctorSkill))
    : 0;
  const skillBonus = skill * 0.018;
  const hospitalBonus = opts.inHospitalBed ? 0.12 : 0;
  const monitorBonus = opts.inHospitalBed && opts.hasVitalsMonitor ? 0.06 : 0;
  return round4(Math.max(0.3, Math.min(0.98, base + skillBonus + hospitalBonus + monitorBonus)));
}

function getStockImplantCount(stock: ImplantSurgeryStock, implantId: CraftableImplantId): number {
  if (stock.implants && typeof stock.implants === 'object') {
    const nested = stock.implants[implantId];
    return typeof nested === 'number' && Number.isFinite(nested) ? Math.floor(nested) : 0;
  }
  const flat = stock[implantId];
  return typeof flat === 'number' && Number.isFinite(flat) ? Math.floor(flat) : 0;
}

function decrementStockImplant(stock: ImplantSurgeryStock, implantId: CraftableImplantId): void {
  if (stock.implants && typeof stock.implants === 'object') {
    stock.implants[implantId] = Math.max(0, Math.floor(stock.implants[implantId] ?? 0) - 1);
    return;
  }
  const current = typeof stock[implantId] === 'number' ? Math.floor(stock[implantId] as number) : 0;
  stock[implantId] = Math.max(0, current - 1);
}

function selectTargetLimbSlot(
  pawnImplants: PawnImplants,
  entry: ImplantCatalogEntry,
  explicitSlot?: LimbSlot,
  allowDowngrade = false
): { slot: LimbSlot | null; reason?: string } {
  if (explicitSlot) {
    if (!entry.compatibleSlots.includes(explicitSlot)) {
      return {
        slot: null,
        reason: `${entry.name} cannot be installed in ${LIMB_SLOT_LABELS[explicitSlot]}.`,
      };
    }
    const existing = IMPLANT_CATALOG[pawnImplants[explicitSlot]];
    if (!allowDowngrade && existing.efficiency >= entry.efficiency && pawnImplants[explicitSlot] !== 'missing') {
      return {
        slot: null,
        reason: `${LIMB_SLOT_LABELS[explicitSlot]} already has an equal or superior limb (${existing.name}).`,
      };
    }
    return { slot: explicitSlot };
  }

  // 1. Prioritize replacing any compatible missing/crippled limb
  for (const candidate of entry.compatibleSlots) {
    if (pawnImplants[candidate] === 'missing') {
      return { slot: candidate };
    }
  }

  // 2. Otherwise upgrade the lowest-efficiency compatible limb strictly below the new implant
  let bestSlot: LimbSlot | null = null;
  let lowestEfficiency = Infinity;
  for (const candidate of entry.compatibleSlots) {
    const currentEff = IMPLANT_CATALOG[pawnImplants[candidate]].efficiency;
    if (currentEff < entry.efficiency && currentEff < lowestEfficiency) {
      lowestEfficiency = currentEff;
      bestSlot = candidate;
    }
  }

  if (bestSlot) {
    return { slot: bestSlot };
  }

  if (allowDowngrade && entry.compatibleSlots.length > 0) {
    return { slot: entry.compatibleSlots[0] };
  }

  return {
    slot: null,
    reason: `No compatible limb benefits from ${entry.name} (existing limbs are equal or superior).`,
  };
}

/**
 * Performs implant installation surgery:
 * - Requires 1 matching implant in stock AND 1 Medicine (opts.hasMedicine === true, plus stock.medicine >= 1 if tracked).
 * - Deterministic surgical roll scaled by Doctor skill + Hospital Bed + Vitals Monitor.
 * - On success: installs implant into the chosen slot and assigns mandatory post-op bedRestDaysRemaining.
 * - On failure: consumes materials, leaves limb uninstalled, applies surgical complication trauma & extended bed rest.
 */
export function performImplantSurgery(
  pawnImplants: PawnImplants,
  recovery: MedicalRecoveryState,
  implantId: string,
  stock: ImplantSurgeryStock,
  opts: ImplantSurgeryOptions
): ImplantSurgeryResult {
  const normalizedImplants = normalizePawnImplants(pawnImplants);

  const reject = (reason: string, validId: CraftableImplantId | null = null): ImplantSurgeryResult => ({
    ok: false,
    attempted: false,
    succeeded: false,
    implantId: validId,
    targetSlot: null,
    previousTier: null,
    successChance: 0,
    roll: 0,
    consumedImplant: false,
    consumedMedicine: false,
    postOpBedRestDays: 0,
    complicationDamage: 0,
    implants: { ...normalizedImplants },
    recovery: { ...recovery },
    reason,
  });

  if (!isCraftableImplantId(implantId)) {
    return reject(`Invalid or non-installable implant: ${implantId}`);
  }

  const entry = IMPLANT_CATALOG[implantId];

  // Validate medicine availability (zero freebies)
  const stockTracksMedicine = typeof stock.medicine === 'number';
  if (!opts.hasMedicine || (stockTracksMedicine && (stock.medicine ?? 0) < 1)) {
    return reject(`Surgery for ${entry.name} requires 1 Medicine.`, implantId);
  }

  // Validate implant item in stock (zero freebies)
  const availableImplants = getStockImplantCount(stock, implantId);
  if (availableImplants < 1) {
    return reject(`No ${entry.name} available in surgical stockpile.`, implantId);
  }

  // Validate compatible limb target
  const selection = selectTargetLimbSlot(
    normalizedImplants,
    entry,
    opts.targetSlot,
    Boolean(opts.allowDowngrade)
  );
  if (!selection.slot) {
    return reject(selection.reason ?? 'No valid target limb.', implantId);
  }

  const targetSlot = selection.slot;
  const previousTier = normalizedImplants[targetSlot];

  // Consume 1 implant + 1 medicine atomically now that surgery begins
  decrementStockImplant(stock, implantId);
  if (stockTracksMedicine) {
    stock.medicine = Math.max(0, round4((stock.medicine ?? 0) - 1));
  }

  const successChance = computeImplantSurgerySuccessChance(implantId, opts);
  const slotIndex = LIMB_SLOTS.indexOf(targetSlot) + 1;
  const implantIndex = CRAFTABLE_IMPLANT_IDS.indexOf(implantId) + 1;
  const roll = round4(
    deterministicHashUnit(
      opts.seed,
      implantIndex * 97 + slotIndex * 13,
      Math.round(opts.doctorSkill * 10),
      (opts.inHospitalBed ? 1 : 0) + (opts.hasVitalsMonitor ? 2 : 0)
    )
  );

  const basePostOpDays = computeRequiredBedRestDays(1.0, 0, entry.surgeryTier);
  const succeeded = roll < successChance;

  if (succeeded) {
    pawnImplants[targetSlot] = implantId;
    normalizedImplants[targetSlot] = implantId;
    const updatedRecovery = assignMandatoryBedRest(
      recovery,
      basePostOpDays,
      `Post-op recovery (${entry.name})`,
      {
        isSurgery: true,
        stackWithExisting: true,
        currentDay: opts.currentDay,
      }
    );
    recovery.bedRestDaysRemaining = updatedRecovery.bedRestDaysRemaining;
    recovery.bedRestReason = updatedRecovery.bedRestReason;
    recovery.lastTendedDay = updatedRecovery.lastTendedDay;
    recovery.surgeryRecoveryDays = updatedRecovery.surgeryRecoveryDays;

    return {
      ok: true,
      attempted: true,
      succeeded: true,
      implantId,
      targetSlot,
      previousTier,
      successChance,
      roll,
      consumedImplant: true,
      consumedMedicine: true,
      postOpBedRestDays: basePostOpDays,
      complicationDamage: 0,
      implants: { ...normalizedImplants },
      recovery: { ...updatedRecovery },
      reason: `Installed ${entry.name} in ${LIMB_SLOT_LABELS[targetSlot]}. Mandatory ${basePostOpDays}d bed rest ordered.`,
    };
  }

  // Surgical failure / complication: materials spent, implant lost, extended bed rest assigned
  const complicationDays = round3(basePostOpDays + 0.75);
  const updatedRecovery = assignMandatoryBedRest(
    recovery,
    complicationDays,
    `Surgical complication (${entry.name})`,
    {
      isSurgery: true,
      stackWithExisting: true,
      currentDay: opts.currentDay,
    }
  );
  recovery.bedRestDaysRemaining = updatedRecovery.bedRestDaysRemaining;
  recovery.bedRestReason = updatedRecovery.bedRestReason;
  recovery.lastTendedDay = updatedRecovery.lastTendedDay;
  recovery.surgeryRecoveryDays = updatedRecovery.surgeryRecoveryDays;

  return {
    ok: false,
    attempted: true,
    succeeded: false,
    implantId,
    targetSlot,
    previousTier,
    successChance,
    roll,
    consumedImplant: true,
    consumedMedicine: true,
    postOpBedRestDays: complicationDays,
    complicationDamage: 18,
    implants: { ...normalizedImplants },
    recovery: { ...updatedRecovery },
    reason: `Surgical complication during ${entry.name} installation; implant ruined and ${complicationDays}d recovery required.`,
  };
}

// ── COMPACT SERIALIZATION (< 4 KB FOR FULL COLONY) ───────────────────────────

/** Sparse JSON encoder omitting natural limbs and idle recovery states to stay well under 4 KB. */
export function serializeColonyBionicsState(
  colonists: Readonly<Record<string, ColonistBionicsRecord>>,
  implantStock: ImplantStock = {}
): CompactColonyBionicsSave {
  const compactColonists: NonNullable<CompactColonyBionicsSave['c']> = {};
  let hasAnyColonist = false;

  for (const id of Object.keys(colonists).sort()) {
    const rec = colonists[id];
    if (!rec) continue;
    const norm = normalizePawnImplants(rec.implants);
    const nonNatural: Partial<Record<LimbSlot, ImplantTier>> = {};
    let hasNonNatural = false;
    for (const slot of LIMB_SLOTS) {
      if (norm[slot] !== 'natural') {
        nonNatural[slot] = norm[slot];
        hasNonNatural = true;
      }
    }

    const rest = Math.max(0, round3(rec.recovery.bedRestDaysRemaining || 0));
    const surg = Math.max(0, round3(rec.recovery.surgeryRecoveryDays || 0));
    const hasRecovery = rest > 0 || surg > 0 || rec.recovery.lastTendedDay >= 0;

    if (hasNonNatural || hasRecovery) {
      compactColonists[id] = {
        ...(hasNonNatural ? { i: nonNatural } : {}),
        ...(hasRecovery
          ? {
              r: [
                rest,
                rec.recovery.bedRestReason.slice(0, 64),
                Math.floor(rec.recovery.lastTendedDay),
                surg,
              ],
            }
          : {}),
      };
      hasAnyColonist = true;
    }
  }

  const compactStock: Partial<Record<CraftableImplantId, number>> = {};
  let hasStock = false;
  for (const key of CRAFTABLE_IMPLANT_IDS) {
    const qty = Math.floor(implantStock[key] ?? 0);
    if (qty > 0) {
      compactStock[key] = qty;
      hasStock = true;
    }
  }

  return {
    ...(hasAnyColonist ? { c: compactColonists } : {}),
    ...(hasStock ? { s: compactStock } : {}),
  };
}

export function deserializeColonyBionicsState(raw: unknown): {
  colonists: Record<string, ColonistBionicsRecord>;
  implantStock: ImplantStock;
} {
  const colonists: Record<string, ColonistBionicsRecord> = {};
  const implantStock: ImplantStock = {};
  if (!raw || typeof raw !== 'object') {
    return { colonists, implantStock };
  }
  const obj = raw as Record<string, unknown>;

  if (obj.c && typeof obj.c === 'object') {
    const cMap = obj.c as Record<string, unknown>;
    for (const id of Object.keys(cMap)) {
      const entry = cMap[id];
      if (!entry || typeof entry !== 'object') continue;
      const eObj = entry as Record<string, unknown>;
      const implants = normalizePawnImplants(
        eObj.i && typeof eObj.i === 'object' ? (eObj.i as Partial<PawnImplants>) : undefined
      );
      let recovery = createInitialMedicalRecoveryState();
      if (Array.isArray(eObj.r) && eObj.r.length >= 4) {
        const rest = typeof eObj.r[0] === 'number' && Number.isFinite(eObj.r[0]) ? Math.max(0, round3(eObj.r[0])) : 0;
        const reason = typeof eObj.r[1] === 'string' ? eObj.r[1] : '';
        const lastTendedDay = typeof eObj.r[2] === 'number' && Number.isFinite(eObj.r[2]) ? Math.floor(eObj.r[2]) : -1;
        const surg = typeof eObj.r[3] === 'number' && Number.isFinite(eObj.r[3]) ? Math.max(0, round3(eObj.r[3])) : 0;
        recovery = {
          bedRestDaysRemaining: rest,
          bedRestReason: rest > 0 ? reason : '',
          lastTendedDay,
          surgeryRecoveryDays: surg,
        };
      }
      colonists[id] = { implants, recovery };
    }
  }

  if (obj.s && typeof obj.s === 'object') {
    const sMap = obj.s as Record<string, unknown>;
    for (const key of CRAFTABLE_IMPLANT_IDS) {
      const val = sMap[key];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        implantStock[key] = Math.floor(val);
      }
    }
  }

  return { colonists, implantStock };
}
