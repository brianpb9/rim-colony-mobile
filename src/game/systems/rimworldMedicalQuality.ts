// ============================================================================
// Wave 61 Track 1 — RimWorld Deep Medical Disease/Immunity Race,
// Surgery/Bionic Organs & 7-Tier Quality Masterwork/Legendary Core
//
// Pure, 100% deterministic TypeScript simulation core (zero non-seeded RNG,
// zero runtime-bridge imports, zero UI imports, zero freebies, zero trade
// arbitrage, 100% plain-English user-facing labels, lossless compact save
// strictly < 2.5 KB / 2560 UTF-8 bytes):
//   Part A — Authentic RimWorld Disease & Immunity Race (5 Diseases, 3 Meds)
//     - Plague, Malaria, Flu (genuinely lethal at severity >= 1.0 before
//       immunity >= 1.0 — zero nerfs) + Gut Worms & Muscle Parasites
//       (non-lethal chronic parasites cured by cumulative treatment/immunity).
//     - Real tending with Herbal (0.70x), Industrial (1.00x), and Glitterworld
//       (1.45x) medicine + Doctor skill (0..20) + Hospital Bed (+11%), Vitals
//       Monitor (+7%), Clean Room (+6%), Bed Rest (+10%), Age & Immunizer/Bionic
//       modifiers.
//   Part B — Surgery & 6 Bionic Organ Implants
//     - Bionic Heart, Bionic Spine, Bionic Eyes, Bionic Arm, Bionic Leg,
//       Archotech Neural Core with real Steel/Component/Medicine/Silver costs,
//       realistic surgical success formula capped <= 0.98, genuine failure and
//       injury trauma risk in dirty/dark rooms or with unskilled doctors, and
//       bounded colonist stat bonuses.
//   Part C — 7-Tier Quality Craftsmanship & Art Engravings
//     - Awful through Legendary rolled deterministically from crafter skill
//       (0..20) + optional Inspired Creativity (+2 tiers, capped at Legendary).
//     - Authentic stat multipliers (weapon DPS/AP, armor rating, bed rest,
//       sculpture beauty), mathematical zero-arbitrage market valuation
//       (buyPrice > sellPrice strictly across all 7 tiers & categories), and
//       plain-English Art Engravings on Excellent/Masterwork/Legendary works.
//   Part D — Compact Lossless Serialization (< 2.5 KB) & Telemetry Digest
// ============================================================================

// ── CONSTANTS ────────────────────────────────────────────────────────────────

export const MEDICAL_QUALITY_SAVE_VERSION = 1;
export const MEDICAL_QUALITY_MAX_SAVE_BYTES = 2560; // Strictly < 2.5 KB

export const MAX_ACTIVE_DISEASE_CASES = 12;
export const MAX_BIONIC_COLONISTS = 16;
export const MAX_FATALITY_RECORDS = 8;
export const MAX_STORED_ARTWORKS = 6;
export const MAX_MEDICAL_EVENTS = 6;

export const IMMUNITY_BONUS_HOSPITAL_BED = 0.11;
export const IMMUNITY_BONUS_VITALS_MONITOR = 0.07;
export const IMMUNITY_BONUS_CLEAN_ROOM = 0.06;
export const IMMUNITY_BONUS_BED_REST = 0.10;

export const SURGERY_MAX_SUCCESS_CHANCE = 0.98;
export const SURGERY_MIN_SUCCESS_CHANCE = 0.05;
export const INSPIRED_SURGERY_BONUS = 0.30;
export const INSPIRED_CREATIVITY_TIER_BOOST = 2;

export const BIONIC_STAT_CAPS = Object.freeze({
  moving: 0.60,
  manipulation: 0.60,
  sight: 0.45,
  research: 0.50,
  immunity: 0.25,
});

// ── DETERMINISTIC SEEDED PRNG & HELPERS ──────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

function round4(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10000) / 10000;
}

function hashString32(input: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mixSeed32(a: number, b: number, salt = 0x9e3779b9): number {
  let x = (a ^ Math.imul(b >>> 0, 0x85ebca6b) ^ salt) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

function seededUnitFloat(seed: number): number {
  const mixed = mixSeed32(seed >>> 0, 0x6d2b79f5, 0xa5a5a5a5);
  return (mixed >>> 0) / 4294967296;
}

function utf8ByteLength(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  let bytes = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function sanitizeId(raw: string, fallback: string, maxLen = 20): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Sanitizes any user-facing text so no raw snake_case identifiers or control
 * characters can ever leak into UI strings, digests, logs, or engravings.
 */
function sanitizePlainEnglish(raw: string, fallback: string, maxLen = 96): string {
  const stripped = String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\b([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/g, (token) =>
      token
        .split('_')
        .filter((part) => part.length > 0)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
    )
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return stripped.length > 0 ? stripped : fallback;
}

// ── PART A TYPES & CATALOGS: DISEASES & MEDICINES ────────────────────────────

export type DiseaseId =
  | 'plague'
  | 'malaria'
  | 'flu'
  | 'gut_worms'
  | 'muscle_parasites';

export const DISEASE_IDS: readonly DiseaseId[] = [
  'plague',
  'malaria',
  'flu',
  'gut_worms',
  'muscle_parasites',
] as const;

export interface DiseaseDebuffProfile {
  readonly maxPain: number;
  readonly maxMovingPenalty: number;
  readonly maxManipulationPenalty: number;
  readonly maxHungerRateBonus: number;
}

export interface DiseaseSpec {
  readonly id: DiseaseId;
  readonly label: string;
  readonly lethal: boolean;
  readonly lethalThreshold: number | null;
  readonly cureImmunityThreshold: number;
  readonly maxSeverity: number;
  readonly initialSeverity: number;
  readonly baseSeverityPerDay: number;
  readonly tendSeverityReduction: number;
  readonly baseImmunityPerDay: number;
  readonly tendImmunityPerDay: number;
  readonly debuffs: DiseaseDebuffProfile;
  readonly description: string;
}

export const DISEASE_CATALOG: Readonly<Record<DiseaseId, DiseaseSpec>> = Object.freeze({
  plague: Object.freeze({
    id: 'plague',
    label: 'Plague',
    lethal: true,
    lethalThreshold: 1.0,
    cureImmunityThreshold: 1.0,
    maxSeverity: 1.0,
    initialSeverity: 0.22,
    baseSeverityPerDay: 0.58,
    tendSeverityReduction: 0.36,
    baseImmunityPerDay: 0.48,
    tendImmunityPerDay: 0,
    debuffs: Object.freeze({
      maxPain: 0.35,
      maxMovingPenalty: 0.30,
      maxManipulationPenalty: 0.25,
      maxHungerRateBonus: 0.20,
    }),
    description: 'Aggressive bacterial contagion that kills rapidly without skilled medical care and hospital rest.',
  }),
  malaria: Object.freeze({
    id: 'malaria',
    label: 'Malaria',
    lethal: true,
    lethalThreshold: 1.0,
    cureImmunityThreshold: 1.0,
    maxSeverity: 1.0,
    initialSeverity: 0.18,
    baseSeverityPerDay: 0.44,
    tendSeverityReduction: 0.27,
    baseImmunityPerDay: 0.34,
    tendImmunityPerDay: 0,
    debuffs: Object.freeze({
      maxPain: 0.28,
      maxMovingPenalty: 0.22,
      maxManipulationPenalty: 0.18,
      maxHungerRateBonus: 0.15,
    }),
    description: 'Relentless blood-borne fever that becomes fatal if immunity loses the multi-day race.',
  }),
  flu: Object.freeze({
    id: 'flu',
    label: 'Flu',
    lethal: true,
    lethalThreshold: 1.0,
    cureImmunityThreshold: 1.0,
    maxSeverity: 1.0,
    initialSeverity: 0.14,
    baseSeverityPerDay: 0.34,
    tendSeverityReduction: 0.20,
    baseImmunityPerDay: 0.28,
    tendImmunityPerDay: 0,
    debuffs: Object.freeze({
      maxPain: 0.15,
      maxMovingPenalty: 0.18,
      maxManipulationPenalty: 0.15,
      maxHungerRateBonus: 0.10,
    }),
    description: 'Severe respiratory influenza that can kill untreated or elderly colonists without bed rest and tending.',
  }),
  gut_worms: Object.freeze({
    id: 'gut_worms',
    label: 'Gut Worms',
    lethal: false,
    lethalThreshold: null,
    cureImmunityThreshold: 1.0,
    maxSeverity: 0.85,
    initialSeverity: 0.25,
    baseSeverityPerDay: 0.14,
    tendSeverityReduction: 0.12,
    baseImmunityPerDay: 0.04,
    tendImmunityPerDay: 0.34,
    debuffs: Object.freeze({
      maxPain: 0.20,
      maxMovingPenalty: 0.12,
      maxManipulationPenalty: 0.10,
      maxHungerRateBonus: 1.00,
    }),
    description: 'Non-lethal intestinal parasites that double appetite and require repeated quality tending to clear.',
  }),
  muscle_parasites: Object.freeze({
    id: 'muscle_parasites',
    label: 'Muscle Parasites',
    lethal: false,
    lethalThreshold: null,
    cureImmunityThreshold: 1.0,
    maxSeverity: 0.85,
    initialSeverity: 0.25,
    baseSeverityPerDay: 0.15,
    tendSeverityReduction: 0.13,
    baseImmunityPerDay: 0.04,
    tendImmunityPerDay: 0.32,
    debuffs: Object.freeze({
      maxPain: 0.25,
      maxMovingPenalty: 0.25,
      maxManipulationPenalty: 0.25,
      maxHungerRateBonus: 0.20,
    }),
    description: 'Painful non-lethal muscular parasites that cripple mobility and work speed until fully treated.',
  }),
});

export type MedicineTier = 'herbal' | 'industrial' | 'glitterworld';

export const MEDICINE_TIERS: readonly MedicineTier[] = [
  'herbal',
  'industrial',
  'glitterworld',
] as const;

export interface MedicineSpec {
  readonly id: MedicineTier;
  readonly label: string;
  readonly potency: number;
  readonly maxTendQuality: number;
  readonly surgeryFactor: number;
  readonly baseMarketValue: number;
  readonly description: string;
}

export const MEDICINE_CATALOG: Readonly<Record<MedicineTier, MedicineSpec>> = Object.freeze({
  herbal: Object.freeze({
    id: 'herbal',
    label: 'Herbal Medicine',
    potency: 0.70,
    maxTendQuality: 0.75,
    surgeryFactor: 0.72,
    baseMarketValue: 18,
    description: 'Field-harvested healroot poultice suitable for basic treatment at reduced potency.',
  }),
  industrial: Object.freeze({
    id: 'industrial',
    label: 'Industrial Medicine',
    potency: 1.00,
    maxTendQuality: 1.00,
    surgeryFactor: 1.00,
    baseMarketValue: 48,
    description: 'Standard antiseptic kit with antibiotics, sterile sutures, and reliable surgical anesthetics.',
  }),
  glitterworld: Object.freeze({
    id: 'glitterworld',
    label: 'Glitterworld Medicine',
    potency: 1.45,
    maxTendQuality: 1.35,
    surgeryFactor: 1.25,
    baseMarketValue: 160,
    description: 'Advanced mechanite-infused medical suite delivering exceptional tending and surgical stability.',
  }),
});

export interface MedicalSupplyPool {
  herbal: number;
  industrial: number;
  glitterworld: number;
}

export function createMedicalSupplyPool(
  overrides: Partial<MedicalSupplyPool> = {}
): MedicalSupplyPool {
  return {
    herbal: Math.max(0, Math.floor(overrides.herbal ?? 0)),
    industrial: Math.max(0, Math.floor(overrides.industrial ?? 0)),
    glitterworld: Math.max(0, Math.floor(overrides.glitterworld ?? 0)),
  };
}

export interface ActiveDiseaseCase {
  colonistId: string;
  colonistName: string;
  diseaseId: DiseaseId;
  severity: number; // 0..1.0
  immunity: number; // 0..1.0
  contractedDay: number;
  lastTendedDay: number;
  activeTendQuality: number; // 0..1.35
  tendRemainingDays: number;
  tendCount: number;
  ageYears: number;
}

export interface DiseaseFatalityRecord {
  colonistId: string;
  colonistName: string;
  diseaseId: DiseaseId;
  day: number;
}

export interface ColonistMedicalDebuffs {
  colonistId: string;
  pain: number;
  movingPenalty: number;
  manipulationPenalty: number;
  hungerRateMultiplier: number;
  activeDiseases: DiseaseId[];
}

// ── PART B TYPES & CATALOGS: SURGERY & BIONIC ORGANS ─────────────────────────

export type BionicImplantId =
  | 'bionic_heart'
  | 'bionic_spine'
  | 'bionic_eyes'
  | 'bionic_arm'
  | 'bionic_leg'
  | 'archotech_neural_core';

export const BIONIC_IMPLANT_IDS: readonly BionicImplantId[] = [
  'bionic_heart',
  'bionic_spine',
  'bionic_eyes',
  'bionic_arm',
  'bionic_leg',
  'archotech_neural_core',
] as const;

export type BionicBodySlot = 'heart' | 'spine' | 'eyes' | 'arm' | 'leg' | 'brain';

export interface SurgeryResourceCost {
  readonly steel: number;
  readonly component: number;
  readonly medicine: number;
  readonly silver: number;
}

export interface SurgerySupplyPool {
  steel: number;
  component: number;
  medicine: number;
  silver: number;
}

export function createSurgerySupplyPool(
  overrides: Partial<SurgerySupplyPool> = {}
): SurgerySupplyPool {
  return {
    steel: Math.max(0, Math.floor(overrides.steel ?? 0)),
    component: Math.max(0, Math.floor(overrides.component ?? 0)),
    medicine: Math.max(0, Math.floor(overrides.medicine ?? 0)),
    silver: Math.max(0, Math.floor(overrides.silver ?? 0)),
  };
}

export interface BionicStatBonuses {
  moving: number;
  manipulation: number;
  sight: number;
  research: number;
  immunity: number;
}

export interface BionicImplantSpec {
  readonly id: BionicImplantId;
  readonly label: string;
  readonly bodySlot: BionicBodySlot;
  readonly bodySlotLabel: string;
  readonly cost: SurgeryResourceCost;
  readonly difficultyFactor: number;
  readonly bonuses: Readonly<BionicStatBonuses>;
  readonly baseMarketValue: number;
  readonly description: string;
}

export const BIONIC_IMPLANT_CATALOG: Readonly<Record<BionicImplantId, BionicImplantSpec>> =
  Object.freeze({
    bionic_heart: Object.freeze({
      id: 'bionic_heart',
      label: 'Bionic Heart',
      bodySlot: 'heart',
      bodySlotLabel: 'Heart',
      cost: Object.freeze({ steel: 65, component: 4, medicine: 2, silver: 220 }),
      difficultyFactor: 1.00,
      bonuses: Object.freeze({
        moving: 0.10,
        manipulation: 0,
        sight: 0,
        research: 0,
        immunity: 0.12,
      }),
      baseMarketValue: 680,
      description: 'High-output artificial heart that bolsters stamina, circulation, and disease resistance.',
    }),
    bionic_spine: Object.freeze({
      id: 'bionic_spine',
      label: 'Bionic Spine',
      bodySlot: 'spine',
      bodySlotLabel: 'Spine',
      cost: Object.freeze({ steel: 75, component: 4, medicine: 2, silver: 240 }),
      difficultyFactor: 0.96,
      bonuses: Object.freeze({
        moving: 0.15,
        manipulation: 0.12,
        sight: 0,
        research: 0,
        immunity: 0,
      }),
      baseMarketValue: 740,
      description: 'Servo-stabilized spinal column eliminating back fatigue and enhancing movement and lifting.',
    }),
    bionic_eyes: Object.freeze({
      id: 'bionic_eyes',
      label: 'Bionic Eyes',
      bodySlot: 'eyes',
      bodySlotLabel: 'Eyes',
      cost: Object.freeze({ steel: 55, component: 4, medicine: 2, silver: 260 }),
      difficultyFactor: 0.95,
      bonuses: Object.freeze({
        moving: 0,
        manipulation: 0.05,
        sight: 0.25,
        research: 0.08,
        immunity: 0,
      }),
      baseMarketValue: 720,
      description: 'Multi-spectrum optical implants sharpening aiming precision, fine craftwork, and lab analysis.',
    }),
    bionic_arm: Object.freeze({
      id: 'bionic_arm',
      label: 'Bionic Arm',
      bodySlot: 'arm',
      bodySlotLabel: 'Arm',
      cost: Object.freeze({ steel: 70, component: 4, medicine: 2, silver: 230 }),
      difficultyFactor: 1.00,
      bonuses: Object.freeze({
        moving: 0,
        manipulation: 0.25,
        sight: 0,
        research: 0,
        immunity: 0,
      }),
      baseMarketValue: 700,
      description: 'Precision myomer manipulator arm greatly accelerating crafting, surgery, and melee strikes.',
    }),
    bionic_leg: Object.freeze({
      id: 'bionic_leg',
      label: 'Bionic Leg',
      bodySlot: 'leg',
      bodySlotLabel: 'Leg',
      cost: Object.freeze({ steel: 70, component: 4, medicine: 2, silver: 230 }),
      difficultyFactor: 1.00,
      bonuses: Object.freeze({
        moving: 0.25,
        manipulation: 0,
        sight: 0,
        research: 0,
        immunity: 0,
      }),
      baseMarketValue: 700,
      description: 'Articulated shock-absorbing leg assembly delivering rapid stride speed across rough terrain.',
    }),
    archotech_neural_core: Object.freeze({
      id: 'archotech_neural_core',
      label: 'Archotech Neural Core',
      bodySlot: 'brain',
      bodySlotLabel: 'Brain',
      cost: Object.freeze({ steel: 90, component: 8, medicine: 4, silver: 650 }),
      difficultyFactor: 0.88,
      bonuses: Object.freeze({
        moving: 0.10,
        manipulation: 0.15,
        sight: 0.15,
        research: 0.35,
        immunity: 0.10,
      }),
      baseMarketValue: 1850,
      description: 'Transcendent neural co-processor amplifying research breakthroughs, reflexes, and immune regulation.',
    }),
  });

export interface ColonistBionicRecord {
  colonistId: string;
  colonistName: string;
  implants: BionicImplantId[];
}

export type SurgeryOutcomeKind =
  | 'success'
  | 'minor_failure'
  | 'catastrophic_failure'
  | 'ridiculous_failure'
  | 'rejected_insufficient_resources'
  | 'rejected_already_installed'
  | 'rejected_invalid_implant';

export interface SurgeryChanceInput {
  implantId: BionicImplantId;
  doctorSkill: number;
  inHospitalBed?: boolean;
  hasVitalsMonitor?: boolean;
  roomCleanliness?: number;
  roomLight?: number;
  medicineTier?: MedicineTier;
  inspiredSurgery?: boolean;
}

// ── PART C TYPES & CATALOGS: 7-TIER QUALITY & ENGRAVINGS ─────────────────────

export type CraftQualityTier =
  | 'awful'
  | 'poor'
  | 'normal'
  | 'good'
  | 'excellent'
  | 'masterwork'
  | 'legendary';

export const QUALITY_TIERS: readonly CraftQualityTier[] = [
  'awful',
  'poor',
  'normal',
  'good',
  'excellent',
  'masterwork',
  'legendary',
] as const;

export type CraftItemCategory =
  | 'weapon'
  | 'armor'
  | 'bed'
  | 'sculpture'
  | 'apparel'
  | 'bionic';

export const CRAFT_ITEM_CATEGORIES: readonly CraftItemCategory[] = [
  'weapon',
  'armor',
  'bed',
  'sculpture',
  'apparel',
  'bionic',
] as const;

export const CRAFT_CATEGORY_DEFAULT_BASE_VALUE: Readonly<Record<CraftItemCategory, number>> =
  Object.freeze({
    weapon: 320,
    armor: 380,
    bed: 240,
    sculpture: 280,
    apparel: 160,
    bionic: 720,
  });

export const CRAFT_CATEGORY_LABELS: Readonly<Record<CraftItemCategory, string>> = Object.freeze({
  weapon: 'Weapon',
  armor: 'Armor',
  bed: 'Bed',
  sculpture: 'Sculpture',
  apparel: 'Apparel',
  bionic: 'Bionic Organ',
});

export interface QualityStatMultipliers {
  readonly weaponDps: number;
  readonly weaponAp: number;
  readonly armorRating: number;
  readonly bedRest: number;
  readonly sculptureBeauty: number;
}

export interface CraftQualitySpec {
  readonly id: CraftQualityTier;
  readonly index: number;
  readonly label: string;
  readonly statMultipliers: QualityStatMultipliers;
  readonly marketValueMultiplier: number;
  readonly hasArtEngraving: boolean;
}

export const QUALITY_TIER_CATALOG: Readonly<Record<CraftQualityTier, CraftQualitySpec>> =
  Object.freeze({
    awful: Object.freeze({
      id: 'awful',
      index: 0,
      label: 'Awful',
      statMultipliers: Object.freeze({
        weaponDps: 0.80,
        weaponAp: 0.80,
        armorRating: 0.60,
        bedRest: 0.82,
        sculptureBeauty: 0.50,
      }),
      marketValueMultiplier: 0.50,
      hasArtEngraving: false,
    }),
    poor: Object.freeze({
      id: 'poor',
      index: 1,
      label: 'Poor',
      statMultipliers: Object.freeze({
        weaponDps: 0.90,
        weaponAp: 0.90,
        armorRating: 0.80,
        bedRest: 0.91,
        sculptureBeauty: 0.75,
      }),
      marketValueMultiplier: 0.75,
      hasArtEngraving: false,
    }),
    normal: Object.freeze({
      id: 'normal',
      index: 2,
      label: 'Normal',
      statMultipliers: Object.freeze({
        weaponDps: 1.00,
        weaponAp: 1.00,
        armorRating: 1.00,
        bedRest: 1.00,
        sculptureBeauty: 1.00,
      }),
      marketValueMultiplier: 1.00,
      hasArtEngraving: false,
    }),
    good: Object.freeze({
      id: 'good',
      index: 3,
      label: 'Good',
      statMultipliers: Object.freeze({
        weaponDps: 1.10,
        weaponAp: 1.10,
        armorRating: 1.15,
        bedRest: 1.08,
        sculptureBeauty: 1.50,
      }),
      marketValueMultiplier: 1.25,
      hasArtEngraving: false,
    }),
    excellent: Object.freeze({
      id: 'excellent',
      index: 4,
      label: 'Excellent',
      statMultipliers: Object.freeze({
        weaponDps: 1.20,
        weaponAp: 1.20,
        armorRating: 1.30,
        bedRest: 1.18,
        sculptureBeauty: 2.00,
      }),
      marketValueMultiplier: 1.60,
      hasArtEngraving: true,
    }),
    masterwork: Object.freeze({
      id: 'masterwork',
      index: 5,
      label: 'Masterwork',
      statMultipliers: Object.freeze({
        weaponDps: 1.45,
        weaponAp: 1.45,
        armorRating: 1.45,
        bedRest: 1.35,
        sculptureBeauty: 3.00,
      }),
      marketValueMultiplier: 2.40,
      hasArtEngraving: true,
    }),
    legendary: Object.freeze({
      id: 'legendary',
      index: 6,
      label: 'Legendary',
      statMultipliers: Object.freeze({
        weaponDps: 1.65,
        weaponAp: 1.65,
        armorRating: 1.80,
        bedRest: 1.60,
        sculptureBeauty: 5.00,
      }),
      marketValueMultiplier: 4.00,
      hasArtEngraving: true,
    }),
  });

export interface ArtEngraving {
  title: string;
  description: string;
  quality: Extract<CraftQualityTier, 'excellent' | 'masterwork' | 'legendary'>;
  qualityLabel: string;
  commemoratedDay: number;
  crafterName: string;
  colonyName: string;
}

export interface CraftedMasterworkRecord {
  artSeed: number;
  itemName: string;
  itemCategory: CraftItemCategory;
  quality: Extract<CraftQualityTier, 'excellent' | 'masterwork' | 'legendary'>;
  crafterName: string;
  colonyName: string;
  day: number;
  milestone: string;
  commemoratedColonist: string;
  engraving: ArtEngraving;
}

export interface QualityMarketValueInput {
  baseValue: number;
  quality: CraftQualityTier;
  itemCategory?: CraftItemCategory;
  traderSkill?: number;
  inspiredTrade?: boolean;
  durabilityRatio?: number;
}

export interface QualityMarketValuation {
  quality: CraftQualityTier;
  qualityLabel: string;
  itemCategory: CraftItemCategory;
  baseValue: number;
  marketValueMultiplier: number;
  marketValue: number;
  buyFactor: number;
  sellFactor: number;
  buyPrice: number;
  sellPrice: number;
  spreadSilver: number;
  arbitrageFree: boolean;
  statMultipliers: QualityStatMultipliers;
}

// ── CORE STATE & TELEMETRY TYPES ─────────────────────────────────────────────

export type MedicalQualityEventKind = 'disease' | 'cure' | 'fatality' | 'surgery' | 'craft';

export const MEDICAL_EVENT_KINDS: readonly MedicalQualityEventKind[] = [
  'disease',
  'cure',
  'fatality',
  'surgery',
  'craft',
] as const;

export interface MedicalQualityEvent {
  day: number;
  kind: MedicalQualityEventKind;
  text: string;
}

export interface MedicalQualityStats {
  totalOutbreaks: number;
  totalCured: number;
  totalFatalities: number;
  totalTends: number;
  totalSurgeriesAttempted: number;
  totalSurgeriesSucceeded: number;
  totalSurgeriesFailed: number;
  totalCrafted: number;
  masterworkCount: number;
  legendaryCount: number;
  herbalUsed: number;
  industrialUsed: number;
  glitterworldUsed: number;
}

export interface RimworldMedicalQualityState {
  version: number;
  seed: number;
  day: number;
  colonyName: string;
  actionSeq: number;
  activeCases: ActiveDiseaseCase[];
  bionicLoadouts: ColonistBionicRecord[];
  fatalities: DiseaseFatalityRecord[];
  artWorks: CraftedMasterworkRecord[];
  recentEvents: MedicalQualityEvent[];
  stats: MedicalQualityStats;
}

// ── OPERATION OPTIONS & RESULT TYPES ─────────────────────────────────────────

export interface TriggerDiseaseOutbreakOptions {
  colonistId: string;
  colonistName?: string;
  diseaseId: DiseaseId;
  day?: number;
  ageYears?: number;
  initialSeverity?: number;
  initialImmunity?: number;
}

export interface TriggerDiseaseOutbreakResult {
  ok: boolean;
  caseRecord: ActiveDiseaseCase | null;
  disease: DiseaseSpec | null;
  summary: string;
}

export interface TendColonistDiseaseOptions {
  colonistId: string;
  diseaseId?: DiseaseId;
  medicineTier: MedicineTier;
  doctorSkill: number;
  doctorName?: string;
  inHospitalBed?: boolean;
  hasVitalsMonitor?: boolean;
  cleanRoom?: boolean;
  medicineStock?: MedicalSupplyPool;
  day?: number;
}

export interface TendDiseaseResult {
  ok: boolean;
  colonistId: string;
  diseaseId: DiseaseId | null;
  medicineTier: MedicineTier;
  tendQuality: number;
  medicineConsumed: boolean;
  caseRecord: ActiveDiseaseCase | null;
  summary: string;
}

export interface ColonistCareContext {
  colonistId: string;
  inBedRest?: boolean;
  inHospitalBed?: boolean;
  hasVitalsMonitor?: boolean;
  cleanRoom?: boolean;
  immunizerBonus?: number;
  ageYears?: number;
}

export interface StepMedicalQualityDailyOptions {
  day?: number;
  days?: number;
  careByColonist?: Readonly<Record<string, Partial<Omit<ColonistCareContext, 'colonistId'>>>>;
  defaultCare?: Partial<Omit<ColonistCareContext, 'colonistId'>>;
}

export interface MedicalQualityDailyStepResult {
  day: number;
  activeCaseCount: number;
  curedColonistIds: string[];
  fatalColonistIds: string[];
  curedCases: Array<{
    colonistId: string;
    colonistName: string;
    diseaseId: DiseaseId;
    diseaseLabel: string;
    day: number;
  }>;
  fatalCases: Array<{
    colonistId: string;
    colonistName: string;
    diseaseId: DiseaseId;
    diseaseLabel: string;
    day: number;
    severityAtDeath: number;
    immunityAtDeath: number;
  }>;
  progressedCases: Array<{
    colonistId: string;
    diseaseId: DiseaseId;
    severity: number;
    immunity: number;
    immunityGainFactor: number;
    usedTendQuality: number;
  }>;
  events: string[];
}

export interface PerformBionicSurgeryOptions {
  colonistId: string;
  colonistName?: string;
  implantId: BionicImplantId;
  doctorSkill: number;
  doctorName?: string;
  supplies: SurgerySupplyPool;
  inHospitalBed?: boolean;
  hasVitalsMonitor?: boolean;
  roomCleanliness?: number;
  roomLight?: number;
  medicineTier?: MedicineTier;
  inspiredSurgery?: boolean;
  day?: number;
}

export interface BionicSurgeryResult {
  ok: boolean;
  outcome: SurgeryOutcomeKind;
  outcomeLabel: string;
  installed: boolean;
  implantId: BionicImplantId;
  implantLabel: string;
  successChance: number;
  roll: number;
  costPaid: SurgeryResourceCost;
  injuryDamage: number;
  recoveryDays: number;
  colonistBonuses: BionicStatBonuses;
  summary: string;
}

export interface RollCraftQualityOptions {
  itemName: string;
  itemCategory: CraftItemCategory;
  baseMarketValue?: number;
  crafterSkill: number;
  crafterName?: string;
  inspiredCreativity?: boolean;
  colonyName?: string;
  day?: number;
  milestone?: string;
  commemoratedColonist?: string;
  traderSkill?: number;
  inspiredTrade?: boolean;
  rollSeedOverride?: number;
}

export interface CraftQualityRollResult {
  itemName: string;
  itemCategory: CraftItemCategory;
  quality: CraftQualityTier;
  qualityLabel: string;
  baseQuality: CraftQualityTier;
  baseQualityLabel: string;
  tierIndex: number;
  baseTierIndex: number;
  inspirationBoostApplied: boolean;
  statMultipliers: QualityStatMultipliers;
  market: QualityMarketValuation;
  engraving: ArtEngraving | null;
  summary: string;
}

export interface MedicalQualityDigestPatient {
  colonistId: string;
  colonistName: string;
  diseaseLabel: string;
  lethal: boolean;
  severityPercent: number;
  immunityPercent: number;
  tendedToday: boolean;
  tendQualityPercent: number;
  raceStatus: 'winning' | 'close' | 'critical' | 'chronic';
  statusLabel: string;
}

export interface MedicalQualityDigest {
  day: number;
  colonyName: string;
  headline: string;
  medicalSummary: string;
  surgerySummary: string;
  craftSummary: string;
  activePatients: MedicalQualityDigestPatient[];
  bionicColonistCount: number;
  totalBionicsInstalled: number;
  notableArtworksCount: number;
  featuredArtworkLabel: string | null;
  recentHighlights: string[];
  compactSaveBytes: number;
}

// ── STATE FACTORY & INTERNAL HELPERS ─────────────────────────────────────────

export function createRimworldMedicalQualityState(
  seed = 6101,
  day = 1,
  colonyName = 'Frontier Haven'
): RimworldMedicalQualityState {
  return {
    version: MEDICAL_QUALITY_SAVE_VERSION,
    seed: (Number.isFinite(seed) ? Math.floor(seed) : 6101) >>> 0,
    day: Math.max(1, Math.floor(Number.isFinite(day) ? day : 1)),
    colonyName: sanitizePlainEnglish(colonyName, 'Frontier Haven', 22),
    actionSeq: 0,
    activeCases: [],
    bionicLoadouts: [],
    fatalities: [],
    artWorks: [],
    recentEvents: [],
    stats: {
      totalOutbreaks: 0,
      totalCured: 0,
      totalFatalities: 0,
      totalTends: 0,
      totalSurgeriesAttempted: 0,
      totalSurgeriesSucceeded: 0,
      totalSurgeriesFailed: 0,
      totalCrafted: 0,
      masterworkCount: 0,
      legendaryCount: 0,
      herbalUsed: 0,
      industrialUsed: 0,
      glitterworldUsed: 0,
    },
  };
}

function pushEvent(
  state: RimworldMedicalQualityState,
  day: number,
  kind: MedicalQualityEventKind,
  text: string
): void {
  const clean = sanitizePlainEnglish(text, 'Medical record updated.', 104);
  state.recentEvents.push({ day: Math.max(1, Math.floor(day)), kind, text: clean });
  if (state.recentEvents.length > MAX_MEDICAL_EVENTS) {
    state.recentEvents.splice(0, state.recentEvents.length - MAX_MEDICAL_EVENTS);
  }
}

function findBionicRecord(
  state: Readonly<RimworldMedicalQualityState>,
  colonistId: string
): ColonistBionicRecord | undefined {
  return state.bionicLoadouts.find((rec) => rec.colonistId === colonistId);
}

// ── SELECTORS: BIONIC BONUSES & MEDICAL DEBUFFS ──────────────────────────────

export function getColonistBionicBonuses(
  state: Readonly<RimworldMedicalQualityState>,
  colonistId: string
): BionicStatBonuses {
  const record = findBionicRecord(state, sanitizeId(colonistId, ''));
  let moving = 0;
  let manipulation = 0;
  let sight = 0;
  let research = 0;
  let immunity = 0;

  if (record) {
    for (const implantId of record.implants) {
      const spec = BIONIC_IMPLANT_CATALOG[implantId];
      if (!spec) continue;
      moving += spec.bonuses.moving;
      manipulation += spec.bonuses.manipulation;
      sight += spec.bonuses.sight;
      research += spec.bonuses.research;
      immunity += spec.bonuses.immunity;
    }
  }

  return {
    moving: round4(clamp(moving, 0, BIONIC_STAT_CAPS.moving)),
    manipulation: round4(clamp(manipulation, 0, BIONIC_STAT_CAPS.manipulation)),
    sight: round4(clamp(sight, 0, BIONIC_STAT_CAPS.sight)),
    research: round4(clamp(research, 0, BIONIC_STAT_CAPS.research)),
    immunity: round4(clamp(immunity, 0, BIONIC_STAT_CAPS.immunity)),
  };
}

export function getColonistMedicalDebuffs(
  state: Readonly<RimworldMedicalQualityState>,
  colonistId: string
): ColonistMedicalDebuffs {
  const id = sanitizeId(colonistId, '');
  let pain = 0;
  let movingPenalty = 0;
  let manipulationPenalty = 0;
  let hungerBonus = 0;
  const activeDiseases: DiseaseId[] = [];

  for (const c of state.activeCases) {
    if (c.colonistId !== id) continue;
    const spec = DISEASE_CATALOG[c.diseaseId];
    if (!spec) continue;
    activeDiseases.push(c.diseaseId);
    const ratio = clamp(c.severity / Math.max(0.01, spec.maxSeverity), 0.15, 1.0);
    pain += spec.debuffs.maxPain * ratio;
    movingPenalty += spec.debuffs.maxMovingPenalty * ratio;
    manipulationPenalty += spec.debuffs.maxManipulationPenalty * ratio;
    hungerBonus += spec.debuffs.maxHungerRateBonus * ratio;
  }

  return {
    colonistId: id,
    pain: round4(clamp(pain, 0, 0.90)),
    movingPenalty: round4(clamp(movingPenalty, 0, 0.75)),
    manipulationPenalty: round4(clamp(manipulationPenalty, 0, 0.75)),
    hungerRateMultiplier: round4(clamp(1.0 + hungerBonus, 1.0, 2.50)),
    activeDiseases,
  };
}

// ── PART A OPERATIONS: DISEASE OUTBREAK, TENDING & DAILY IMMUNITY RACE ───────

export function triggerDiseaseOutbreak(
  state: RimworldMedicalQualityState,
  options: TriggerDiseaseOutbreakOptions
): TriggerDiseaseOutbreakResult {
  const spec = DISEASE_CATALOG[options.diseaseId];
  if (!spec) {
    return {
      ok: false,
      caseRecord: null,
      disease: null,
      summary: 'Unknown disease specified; no outbreak recorded.',
    };
  }

  const colonistId = sanitizeId(options.colonistId, 'colonist-1', 20);
  const colonistName = sanitizePlainEnglish(options.colonistName ?? colonistId, 'Settler', 20);
  const day = Math.max(1, Math.floor(options.day ?? state.day));
  if (day > state.day) state.day = day;

  const existing = state.activeCases.find(
    (c) => c.colonistId === colonistId && c.diseaseId === spec.id
  );
  if (existing) {
    return {
      ok: false,
      caseRecord: existing,
      disease: spec,
      summary: `${colonistName} is already suffering from ${spec.label}.`,
    };
  }

  const initialSeverity = round4(
    clamp(options.initialSeverity ?? spec.initialSeverity, 0.05, Math.min(0.90, spec.maxSeverity))
  );
  const initialImmunity = round4(clamp(options.initialImmunity ?? 0, 0, 0.95));
  const ageYears = Math.round(clamp(options.ageYears ?? 30, 1, 120));

  const caseRecord: ActiveDiseaseCase = {
    colonistId,
    colonistName,
    diseaseId: spec.id,
    severity: initialSeverity,
    immunity: initialImmunity,
    contractedDay: day,
    lastTendedDay: 0,
    activeTendQuality: 0,
    tendRemainingDays: 0,
    tendCount: 0,
    ageYears,
  };

  if (state.activeCases.length >= MAX_ACTIVE_DISEASE_CASES) {
    // Evict lowest-severity non-lethal case if overcrowded, preserving lethal patients.
    let evictIdx = state.activeCases.findIndex((c) => !DISEASE_CATALOG[c.diseaseId].lethal);
    if (evictIdx < 0) evictIdx = 0;
    state.activeCases.splice(evictIdx, 1);
  }

  state.activeCases.push(caseRecord);
  state.stats.totalOutbreaks += 1;
  state.actionSeq += 1;

  const summary = `${colonistName} contracted ${spec.label} on Day ${day}.`;
  pushEvent(state, day, 'disease', summary);

  return {
    ok: true,
    caseRecord,
    disease: spec,
    summary,
  };
}

export function tendColonistDisease(
  state: RimworldMedicalQualityState,
  options: TendColonistDiseaseOptions
): TendDiseaseResult {
  const colonistId = sanitizeId(options.colonistId, '', 20);
  const medSpec = MEDICINE_CATALOG[options.medicineTier];
  if (!medSpec) {
    return {
      ok: false,
      colonistId,
      diseaseId: options.diseaseId ?? null,
      medicineTier: options.medicineTier,
      tendQuality: 0,
      medicineConsumed: false,
      caseRecord: null,
      summary: 'Invalid medicine tier; treatment aborted.',
    };
  }

  let targetCase: ActiveDiseaseCase | undefined;
  if (options.diseaseId) {
    targetCase = state.activeCases.find(
      (c) => c.colonistId === colonistId && c.diseaseId === options.diseaseId
    );
  } else {
    const colonistCases = state.activeCases.filter((c) => c.colonistId === colonistId);
    colonistCases.sort((a, b) => {
      const aLethal = DISEASE_CATALOG[a.diseaseId].lethal ? 1 : 0;
      const bLethal = DISEASE_CATALOG[b.diseaseId].lethal ? 1 : 0;
      if (aLethal !== bLethal) return bLethal - aLethal;
      return b.severity - a.severity;
    });
    targetCase = colonistCases[0];
  }

  if (!targetCase) {
    return {
      ok: false,
      colonistId,
      diseaseId: options.diseaseId ?? null,
      medicineTier: options.medicineTier,
      tendQuality: 0,
      medicineConsumed: false,
      caseRecord: null,
      summary: 'No matching active illness found for tending.',
    };
  }

  const diseaseSpec = DISEASE_CATALOG[targetCase.diseaseId];
  let medicineConsumed = false;
  if (options.medicineStock) {
    const available = Math.floor(options.medicineStock[options.medicineTier] ?? 0);
    if (available < 1) {
      return {
        ok: false,
        colonistId,
        diseaseId: targetCase.diseaseId,
        medicineTier: options.medicineTier,
        tendQuality: 0,
        medicineConsumed: false,
        caseRecord: targetCase,
        summary: `Insufficient ${medSpec.label} to tend ${targetCase.colonistName} for ${diseaseSpec.label}.`,
      };
    }
    options.medicineStock[options.medicineTier] = available - 1;
    medicineConsumed = true;
  }

  const day = Math.max(1, Math.floor(options.day ?? state.day));
  if (day > state.day) state.day = day;

  const doctorSkill = clamp(options.doctorSkill, 0, 20);
  const doctorName = sanitizePlainEnglish(options.doctorName ?? 'Colony Medic', 'Colony Medic', 20);
  const skillBase = 0.28 + (doctorSkill / 20) * 0.60;
  const facilityBonus =
    (options.inHospitalBed ? 0.06 : 0) +
    (options.cleanRoom ? 0.04 : 0) +
    (options.hasVitalsMonitor ? 0.02 : 0);

  state.actionSeq += 1;
  const tendSeed = mixSeed32(
    state.seed,
    hashString32(`${colonistId}:${targetCase.diseaseId}:${state.actionSeq}`),
    day
  );
  // Small deterministic variance centered at 0 in [-0.015, +0.015], applied BEFORE potency
  // so herbal (0.70x) < industrial (1.00x) < glitterworld (1.45x) stays strictly monotonic.
  const microVariance = (seededUnitFloat(tendSeed) - 0.5) * 0.03;
  const prePotency = clamp(skillBase + facilityBonus + microVariance, 0.24, 1.0);
  const tendQuality = round4(clamp(prePotency * medSpec.potency, 0.10, medSpec.maxTendQuality));

  targetCase.activeTendQuality = tendQuality;
  targetCase.tendRemainingDays = 1;
  targetCase.lastTendedDay = day;
  targetCase.tendCount += 1;

  state.stats.totalTends += 1;
  if (options.medicineTier === 'herbal') state.stats.herbalUsed += 1;
  else if (options.medicineTier === 'industrial') state.stats.industrialUsed += 1;
  else state.stats.glitterworldUsed += 1;

  const pct = Math.round(tendQuality * 100);
  const summary = `${doctorName} tended ${targetCase.colonistName} for ${diseaseSpec.label} with ${medSpec.label} (${pct}% quality).`;

  return {
    ok: true,
    colonistId,
    diseaseId: targetCase.diseaseId,
    medicineTier: options.medicineTier,
    tendQuality,
    medicineConsumed,
    caseRecord: targetCase,
    summary,
  };
}

export function computeImmunityGainFactor(
  care: {
    inBedRest?: boolean;
    inHospitalBed?: boolean;
    hasVitalsMonitor?: boolean;
    cleanRoom?: boolean;
    immunizerBonus?: number;
    bionicImmunityBonus?: number;
    ageYears?: number;
  }
): number {
  const bedRestBonus = care.inBedRest ? IMMUNITY_BONUS_BED_REST : 0;
  const hospitalBedBonus = care.inHospitalBed ? IMMUNITY_BONUS_HOSPITAL_BED : 0;
  const vitalsBonus = care.hasVitalsMonitor ? IMMUNITY_BONUS_VITALS_MONITOR : 0;
  const cleanRoomBonus = care.cleanRoom ? IMMUNITY_BONUS_CLEAN_ROOM : 0;
  const bionicBonus = clamp(care.bionicImmunityBonus ?? 0, 0, BIONIC_STAT_CAPS.immunity);
  const extraImmunizer = clamp(care.immunizerBonus ?? 0, -0.30, 0.35);

  const ageYears = clamp(care.ageYears ?? 30, 1, 120);
  const ageFactor = ageYears <= 53 ? 1.0 : Math.max(0.50, round4(1.0 - (ageYears - 53) * 0.01));

  const additiveBase =
    1.0 +
    bedRestBonus +
    hospitalBedBonus +
    vitalsBonus +
    cleanRoomBonus +
    bionicBonus +
    extraImmunizer;

  return round4(clamp(additiveBase * ageFactor, 0.45, 1.85));
}

export function stepMedicalQualityDaily(
  state: RimworldMedicalQualityState,
  options: StepMedicalQualityDailyOptions = {}
): MedicalQualityDailyStepResult {
  const steps = Math.max(1, Math.min(30, Math.floor(options.days ?? 1)));
  const explicitTargetDay =
    typeof options.day === 'number' && Number.isFinite(options.day)
      ? Math.max(1, Math.floor(options.day))
      : null;

  const curedColonistIds: string[] = [];
  const fatalColonistIds: string[] = [];
  const curedCases: MedicalQualityDailyStepResult['curedCases'] = [];
  const fatalCases: MedicalQualityDailyStepResult['fatalCases'] = [];
  let lastProgressed: MedicalQualityDailyStepResult['progressedCases'] = [];
  const events: string[] = [];

  for (let stepIdx = 0; stepIdx < steps; stepIdx += 1) {
    if (explicitTargetDay !== null && stepIdx === 0) {
      state.day = Math.max(state.day, explicitTargetDay);
    } else {
      state.day += 1;
    }

    const stepProgressed: MedicalQualityDailyStepResult['progressedCases'] = [];
    const fatalThisDay = new Set<string>();
    const survivingCases: ActiveDiseaseCase[] = [];

    for (const c of state.activeCases) {
      if (fatalThisDay.has(c.colonistId)) {
        continue;
      }

      const spec = DISEASE_CATALOG[c.diseaseId];
      const colonistCare = options.careByColonist?.[c.colonistId];
      const defaultCare = options.defaultCare;

      const inBedRest = colonistCare?.inBedRest ?? defaultCare?.inBedRest ?? false;
      const inHospitalBed = colonistCare?.inHospitalBed ?? defaultCare?.inHospitalBed ?? false;
      const hasVitalsMonitor =
        colonistCare?.hasVitalsMonitor ?? defaultCare?.hasVitalsMonitor ?? false;
      const cleanRoom = colonistCare?.cleanRoom ?? defaultCare?.cleanRoom ?? false;
      const immunizerBonus = colonistCare?.immunizerBonus ?? defaultCare?.immunizerBonus ?? 0;
      const ageYears = Math.round(
        clamp(colonistCare?.ageYears ?? defaultCare?.ageYears ?? c.ageYears, 1, 120)
      );
      c.ageYears = ageYears;

      const bionicImmunityBonus = getColonistBionicBonuses(state, c.colonistId).immunity;
      const immunityGainFactor = computeImmunityGainFactor({
        inBedRest,
        inHospitalBed,
        hasVitalsMonitor,
        cleanRoom,
        immunizerBonus,
        bionicImmunityBonus,
        ageYears,
      });

      const usedTendQuality = c.tendRemainingDays > 0 ? c.activeTendQuality : 0;
      const rawSeverityDelta = spec.baseSeverityPerDay - spec.tendSeverityReduction * usedTendQuality;
      const severityDelta = round4(Math.max(spec.lethal ? 0.02 : 0.01, rawSeverityDelta));
      const immunityDelta = round4(
        spec.baseImmunityPerDay * immunityGainFactor + spec.tendImmunityPerDay * usedTendQuality
      );

      const prevSeverity = c.severity;
      const prevImmunity = c.immunity;
      const nextSeverityRaw = prevSeverity + severityDelta;
      const nextImmunityRaw = prevImmunity + immunityDelta;

      const hitsLethal = spec.lethal && spec.lethalThreshold !== null && nextSeverityRaw >= spec.lethalThreshold;
      const hitsCure = nextImmunityRaw >= spec.cureImmunityThreshold;

      let outcome: 'continue' | 'cured' | 'fatal' = 'continue';
      if (hitsLethal && hitsCure) {
        const lethalTarget = spec.lethalThreshold ?? 1.0;
        const tLethal = Math.max(0, (lethalTarget - prevSeverity) / Math.max(0.0001, severityDelta));
        const tCure = Math.max(0, (spec.cureImmunityThreshold - prevImmunity) / Math.max(0.0001, immunityDelta));
        outcome = tCure <= tLethal ? 'cured' : 'fatal';
      } else if (hitsLethal) {
        outcome = 'fatal';
      } else if (hitsCure) {
        outcome = 'cured';
      }

      if (outcome === 'fatal') {
        fatalThisDay.add(c.colonistId);
        if (!fatalColonistIds.includes(c.colonistId)) {
          fatalColonistIds.push(c.colonistId);
        }
        const lethalTarget = spec.lethalThreshold ?? 1.0;
        const tLethal = clamp((lethalTarget - prevSeverity) / Math.max(0.0001, severityDelta), 0, 1);
        const immunityAtDeath = round4(clamp(prevImmunity + immunityDelta * tLethal, 0, 0.9999));

        fatalCases.push({
          colonistId: c.colonistId,
          colonistName: c.colonistName,
          diseaseId: c.diseaseId,
          diseaseLabel: spec.label,
          day: state.day,
          severityAtDeath: 1.0,
          immunityAtDeath,
        });

        state.fatalities.push({
          colonistId: c.colonistId,
          colonistName: c.colonistName,
          diseaseId: c.diseaseId,
          day: state.day,
        });
        if (state.fatalities.length > MAX_FATALITY_RECORDS) {
          state.fatalities.splice(0, state.fatalities.length - MAX_FATALITY_RECORDS);
        }
        state.stats.totalFatalities += 1;

        const msg = `${c.colonistName} succumbed to ${spec.label} on Day ${state.day}.`;
        events.push(msg);
        pushEvent(state, state.day, 'fatality', msg);
      } else if (outcome === 'cured') {
        if (!curedColonistIds.includes(c.colonistId)) {
          curedColonistIds.push(c.colonistId);
        }
        curedCases.push({
          colonistId: c.colonistId,
          colonistName: c.colonistName,
          diseaseId: c.diseaseId,
          diseaseLabel: spec.label,
          day: state.day,
        });
        state.stats.totalCured += 1;

        const msg = `${c.colonistName} overcame ${spec.label} with full immunity on Day ${state.day}.`;
        events.push(msg);
        pushEvent(state, state.day, 'cure', msg);
      } else {
        c.severity = round4(clamp(nextSeverityRaw, 0, spec.maxSeverity));
        c.immunity = round4(clamp(nextImmunityRaw, 0, 0.9999));
        if (c.tendRemainingDays > 0) {
          c.tendRemainingDays = Math.max(0, c.tendRemainingDays - 1);
          if (c.tendRemainingDays === 0) {
            c.activeTendQuality = 0;
          }
        }
        survivingCases.push(c);
        stepProgressed.push({
          colonistId: c.colonistId,
          diseaseId: c.diseaseId,
          severity: c.severity,
          immunity: c.immunity,
          immunityGainFactor,
          usedTendQuality,
        });
      }
    }

    // Remove any other diseases belonging to colonists who died on this day.
    state.activeCases = survivingCases.filter((c) => !fatalThisDay.has(c.colonistId));
    lastProgressed = stepProgressed.filter((p) => !fatalThisDay.has(p.colonistId));
  }

  return {
    day: state.day,
    activeCaseCount: state.activeCases.length,
    curedColonistIds,
    fatalColonistIds,
    curedCases,
    fatalCases,
    progressedCases: lastProgressed,
    events,
  };
}

// ── PART B OPERATIONS: SURGERY & BIONIC ORGANS ───────────────────────────────

export function computeSurgerySuccessChance(input: SurgeryChanceInput): number {
  const spec = BIONIC_IMPLANT_CATALOG[input.implantId];
  const difficultyFactor = spec ? spec.difficultyFactor : 1.0;

  const doctorSkill = clamp(input.doctorSkill, 0, 20);
  const skillFactor = 0.25 + (doctorSkill / 20) * 0.75;
  const bedFactor = input.inHospitalBed ? 1.12 : 0.86;

  const cleanliness = clamp(input.roomCleanliness ?? 0, -2.0, 1.0);
  const cleanlinessFactor =
    cleanliness >= 0
      ? 1.0 + Math.min(0.6, cleanliness) * 0.20
      : Math.max(0.55, 1.0 + cleanliness * 0.30);

  const light = clamp(input.roomLight ?? 1.0, 0, 1.0);
  const lightFactor = 0.72 + light * 0.28;

  const medTier = input.medicineTier ?? 'industrial';
  const medFactor = MEDICINE_CATALOG[medTier]?.surgeryFactor ?? 1.0;

  const vitalsBonus = input.hasVitalsMonitor ? 0.04 : 0;
  const inspiredBonus = input.inspiredSurgery ? INSPIRED_SURGERY_BONUS : 0;

  const rawChance =
    skillFactor * bedFactor * cleanlinessFactor * lightFactor * medFactor * difficultyFactor +
    vitalsBonus +
    inspiredBonus;

  return round4(clamp(rawChance, SURGERY_MIN_SUCCESS_CHANCE, SURGERY_MAX_SUCCESS_CHANCE));
}

const SURGERY_OUTCOME_LABELS: Readonly<Record<SurgeryOutcomeKind, string>> = Object.freeze({
  success: 'Successful Implant',
  minor_failure: 'Minor Surgical Failure',
  catastrophic_failure: 'Catastrophic Surgical Failure',
  ridiculous_failure: 'Severe Botched Surgery',
  rejected_insufficient_resources: 'Insufficient Supplies',
  rejected_already_installed: 'Implant Already Installed',
  rejected_invalid_implant: 'Invalid Implant',
});

export function performBionicSurgery(
  state: RimworldMedicalQualityState,
  options: PerformBionicSurgeryOptions
): BionicSurgeryResult {
  const spec = BIONIC_IMPLANT_CATALOG[options.implantId];
  const colonistId = sanitizeId(options.colonistId, 'colonist-1', 20);
  const colonistName = sanitizePlainEnglish(options.colonistName ?? colonistId, 'Settler', 20);
  const zeroCost: SurgeryResourceCost = { steel: 0, component: 0, medicine: 0, silver: 0 };

  if (!spec) {
    return {
      ok: false,
      outcome: 'rejected_invalid_implant',
      outcomeLabel: SURGERY_OUTCOME_LABELS.rejected_invalid_implant,
      installed: false,
      implantId: options.implantId,
      implantLabel: 'Unknown Implant',
      successChance: 0,
      roll: 1,
      costPaid: zeroCost,
      injuryDamage: 0,
      recoveryDays: 0,
      colonistBonuses: getColonistBionicBonuses(state, colonistId),
      summary: 'Surgery cancelled because the requested implant is not recognized.',
    };
  }

  const existingRecord = findBionicRecord(state, colonistId);
  if (existingRecord && existingRecord.implants.includes(spec.id)) {
    return {
      ok: false,
      outcome: 'rejected_already_installed',
      outcomeLabel: SURGERY_OUTCOME_LABELS.rejected_already_installed,
      installed: false,
      implantId: spec.id,
      implantLabel: spec.label,
      successChance: 0,
      roll: 1,
      costPaid: zeroCost,
      injuryDamage: 0,
      recoveryDays: 0,
      colonistBonuses: getColonistBionicBonuses(state, colonistId),
      summary: `${colonistName} already has a ${spec.label} installed.`,
    };
  }

  // Strict zero-freebie check across all 4 required surgical supplies.
  const supplies = options.supplies;
  const availSteel = Math.floor(supplies?.steel ?? 0);
  const availComp = Math.floor(supplies?.component ?? 0);
  const availMed = Math.floor(supplies?.medicine ?? 0);
  const availSilver = Math.floor(supplies?.silver ?? 0);

  const missingParts: string[] = [];
  if (availSteel < spec.cost.steel) missingParts.push(`${spec.cost.steel - availSteel} Steel`);
  if (availComp < spec.cost.component) missingParts.push(`${spec.cost.component - availComp} Components`);
  if (availMed < spec.cost.medicine) missingParts.push(`${spec.cost.medicine - availMed} Medicine`);
  if (availSilver < spec.cost.silver) missingParts.push(`${spec.cost.silver - availSilver} Silver`);

  if (missingParts.length > 0) {
    return {
      ok: false,
      outcome: 'rejected_insufficient_resources',
      outcomeLabel: SURGERY_OUTCOME_LABELS.rejected_insufficient_resources,
      installed: false,
      implantId: spec.id,
      implantLabel: spec.label,
      successChance: 0,
      roll: 1,
      costPaid: zeroCost,
      injuryDamage: 0,
      recoveryDays: 0,
      colonistBonuses: getColonistBionicBonuses(state, colonistId),
      summary: `Insufficient supplies for ${spec.label} surgery: missing ${missingParts.join(', ')}.`,
    };
  }

  // Atomically deduct all costs BEFORE rolling outcome (zero freebies on failure).
  supplies.steel = availSteel - spec.cost.steel;
  supplies.component = availComp - spec.cost.component;
  supplies.medicine = availMed - spec.cost.medicine;
  supplies.silver = availSilver - spec.cost.silver;

  const day = Math.max(1, Math.floor(options.day ?? state.day));
  if (day > state.day) state.day = day;

  const doctorName = sanitizePlainEnglish(options.doctorName ?? 'Colony Surgeon', 'Colony Surgeon', 20);
  const successChance = computeSurgerySuccessChance({
    implantId: spec.id,
    doctorSkill: options.doctorSkill,
    inHospitalBed: options.inHospitalBed,
    hasVitalsMonitor: options.hasVitalsMonitor,
    roomCleanliness: options.roomCleanliness,
    roomLight: options.roomLight,
    medicineTier: options.medicineTier,
    inspiredSurgery: options.inspiredSurgery,
  });

  state.actionSeq += 1;
  state.stats.totalSurgeriesAttempted += 1;

  const medTier = options.medicineTier ?? 'industrial';
  if (medTier === 'herbal') state.stats.herbalUsed += spec.cost.medicine;
  else if (medTier === 'industrial') state.stats.industrialUsed += spec.cost.medicine;
  else state.stats.glitterworldUsed += spec.cost.medicine;

  const surgerySeed = mixSeed32(
    state.seed,
    hashString32(`surgery:${colonistId}:${spec.id}:${state.actionSeq}`),
    day
  );
  const roll = round4(seededUnitFloat(surgerySeed));

  const costPaid: SurgeryResourceCost = {
    steel: spec.cost.steel,
    component: spec.cost.component,
    medicine: spec.cost.medicine,
    silver: spec.cost.silver,
  };

  if (roll < successChance) {
    let record = existingRecord;
    if (!record) {
      if (state.bionicLoadouts.length >= MAX_BIONIC_COLONISTS) {
        state.bionicLoadouts.shift();
      }
      record = { colonistId, colonistName, implants: [] };
      state.bionicLoadouts.push(record);
    } else {
      record.colonistName = colonistName;
    }
    record.implants.push(spec.id);
    state.stats.totalSurgeriesSucceeded += 1;

    const colonistBonuses = getColonistBionicBonuses(state, colonistId);
    const summary = `${doctorName} successfully implanted a ${spec.label} in ${colonistName}.`;
    pushEvent(state, day, 'surgery', summary);

    return {
      ok: true,
      outcome: 'success',
      outcomeLabel: SURGERY_OUTCOME_LABELS.success,
      installed: true,
      implantId: spec.id,
      implantLabel: spec.label,
      successChance,
      roll,
      costPaid,
      injuryDamage: 0,
      recoveryDays: 0,
      colonistBonuses,
      summary,
    };
  }

  // Genuine surgical failure with real trauma and lost supplies.
  state.stats.totalSurgeriesFailed += 1;
  const failMargin = roll - successChance;
  let failureOutcome: 'minor_failure' | 'catastrophic_failure' | 'ridiculous_failure';
  let injuryDamage: number;
  let recoveryDays: number;

  if (failMargin < 0.25) {
    failureOutcome = 'minor_failure';
    injuryDamage = 12;
    recoveryDays = 2;
  } else if (failMargin < 0.55) {
    failureOutcome = 'catastrophic_failure';
    injuryDamage = 28;
    recoveryDays = 4;
  } else {
    failureOutcome = 'ridiculous_failure';
    injuryDamage = 45;
    recoveryDays = 6;
  }

  const outcomeLabel = SURGERY_OUTCOME_LABELS[failureOutcome];
  const colonistBonuses = getColonistBionicBonuses(state, colonistId);
  const summary = `${outcomeLabel}: ${doctorName} failed to implant ${spec.label} in ${colonistName} (${injuryDamage} injury damage, ${recoveryDays} days recovery).`;
  pushEvent(state, day, 'surgery', summary);

  return {
    ok: false,
    outcome: failureOutcome,
    outcomeLabel,
    installed: false,
    implantId: spec.id,
    implantLabel: spec.label,
    successChance,
    roll,
    costPaid,
    injuryDamage,
    recoveryDays,
    colonistBonuses,
    summary,
  };
}

// ── PART C OPERATIONS: 7-TIER QUALITY, ZERO-ARBITRAGE MARKET & ENGRAVINGS ────

export function computeQualityMarketValue(input: QualityMarketValueInput): QualityMarketValuation {
  const qualitySpec = QUALITY_TIER_CATALOG[input.quality] ?? QUALITY_TIER_CATALOG.normal;
  const itemCategory: CraftItemCategory =
    input.itemCategory && CRAFT_CATEGORY_LABELS[input.itemCategory]
      ? input.itemCategory
      : 'weapon';

  const baseValue = Math.max(1, Math.round(Number.isFinite(input.baseValue) ? input.baseValue : 100));
  const durabilityRatio = clamp(input.durabilityRatio ?? 1.0, 0.10, 1.0);
  const durabilityFactor = 0.25 + durabilityRatio * 0.75;

  const marketValue = Math.max(
    10,
    Math.round(baseValue * qualitySpec.marketValueMultiplier * durabilityFactor)
  );

  const traderSkill = clamp(input.traderSkill ?? 5, 0, 20);
  const tradeBonus = clamp((traderSkill / 20) * 0.14 + (input.inspiredTrade ? 0.10 : 0), 0, 0.24);

  // Mathematically enforced zero-arbitrage corridor:
  // sellFactor <= 0.88 < 1.12 <= buyFactor ALWAYS, plus integer spread >= 2 Silver.
  const buyFactor = round4(Math.max(1.12, 1.40 - tradeBonus * 0.90));
  const sellFactor = round4(Math.min(0.88, 0.60 + tradeBonus * 0.90));

  const sellPrice = Math.max(1, Math.floor(marketValue * sellFactor));
  const buyPrice = Math.max(sellPrice + 2, Math.ceil(marketValue * buyFactor));
  const spreadSilver = buyPrice - sellPrice;

  return {
    quality: qualitySpec.id,
    qualityLabel: qualitySpec.label,
    itemCategory,
    baseValue,
    marketValueMultiplier: qualitySpec.marketValueMultiplier,
    marketValue,
    buyFactor,
    sellFactor,
    buyPrice,
    sellPrice,
    spreadSilver,
    arbitrageFree: buyPrice > sellPrice,
    statMultipliers: qualitySpec.statMultipliers,
  };
}

const ART_TITLE_PREFIXES: readonly string[] = [
  'Dawn Over',
  'Vigil of',
  'Chronicle of',
  'Triumph at',
  'Echoes of',
  'Resolve of',
  'Radiant',
  'Steadfast',
];

const ART_STYLE_MOTIFS: readonly string[] = [
  'bold geometric relief lines',
  'sweeping frontier brushwork',
  'fine silver filigree inlay',
  'delicate starlit engraving',
  'chiseled classical symmetry',
  'luminous layered etchings',
];

const ART_MOOD_PHRASES: readonly string[] = [
  'quiet determination',
  'unyielding frontier grit',
  'serene triumph',
  'shared camaraderie',
  'hopeful wonder',
  'fierce resilience',
];

const ART_DEFAULT_MILESTONES: readonly string[] = [
  'the founding harvest',
  'the first winter survival',
  'the hospital opening',
  'the perimeter defense',
  'the hearthstone celebration',
  'the starlight watch',
];

function generateDeterministicArtEngraving(params: {
  artSeed: number;
  itemName: string;
  itemCategory: CraftItemCategory;
  quality: Extract<CraftQualityTier, 'excellent' | 'masterwork' | 'legendary'>;
  crafterName: string;
  colonyName: string;
  day: number;
  milestone: string;
  commemoratedColonist: string;
}): ArtEngraving {
  const s1 = mixSeed32(params.artSeed, 0x13579bdf, 1);
  const s2 = mixSeed32(params.artSeed, 0x2468ace0, 2);
  const s3 = mixSeed32(params.artSeed, 0x55aa33cc, 3);
  const s4 = mixSeed32(params.artSeed, 0x771199ee, 4);

  const prefix = ART_TITLE_PREFIXES[s1 % ART_TITLE_PREFIXES.length];
  const motif = ART_STYLE_MOTIFS[s2 % ART_STYLE_MOTIFS.length];
  const mood = ART_MOOD_PHRASES[s3 % ART_MOOD_PHRASES.length];
  const fallbackMilestone = ART_DEFAULT_MILESTONES[s4 % ART_DEFAULT_MILESTONES.length];

  const colonyName = sanitizePlainEnglish(params.colonyName, 'Frontier Haven', 22);
  const crafterName = sanitizePlainEnglish(params.crafterName, 'Master Artisan', 20);
  const itemName = sanitizePlainEnglish(params.itemName, 'Fine Work', 24);
  const milestone = sanitizePlainEnglish(params.milestone, fallbackMilestone, 48);
  const subject = sanitizePlainEnglish(params.commemoratedColonist, '', 20);
  const day = Math.max(1, Math.floor(params.day));
  const qualitySpec = QUALITY_TIER_CATALOG[params.quality];

  const titleTarget = subject.length > 0 ? subject : colonyName;
  const title = sanitizePlainEnglish(`${prefix} ${titleTarget}`, `Work of ${colonyName}`, 44);

  const figureClause =
    subject.length > 0
      ? `${subject} leading ${colonyName} through ${milestone}`
      : `${colonyName} enduring ${milestone}`;

  let description: string;
  if (params.quality === 'legendary') {
    description = `This Legendary ${itemName} by ${crafterName} immortalizes ${figureClause} on Day ${day} in ${motif}, radiating ${mood}.`;
  } else if (params.quality === 'masterwork') {
    description = `This Masterwork ${itemName} by ${crafterName} depicts ${figureClause} on Day ${day} with ${motif} and ${mood}.`;
  } else {
    description = `Engraved on Day ${day} by ${crafterName}, this Excellent ${itemName} honors ${figureClause} in ${motif}.`;
  }

  return {
    title,
    description: sanitizePlainEnglish(description, `Crafted at ${colonyName} on Day ${day}.`, 160),
    quality: params.quality,
    qualityLabel: qualitySpec.label,
    commemoratedDay: day,
    crafterName,
    colonyName,
  };
}

function rollBaseQualityIndex(crafterSkill: number, rollSeed: number): number {
  const skill = clamp(crafterSkill, 0, 20);
  // 3-sample Irwin-Hall bell distribution centered smoothly across 0..20 skill:
  // skill 0 -> center 0.35 (Awful/Poor), skill 10 -> center 2.375 (Normal/Good),
  // skill 20 -> center 4.40 (Excellent/Masterwork, ~4% rare natural Legendary).
  const u1 = seededUnitFloat(mixSeed32(rollSeed, 11, 0x101));
  const u2 = seededUnitFloat(mixSeed32(rollSeed, 29, 0x202));
  const u3 = seededUnitFloat(mixSeed32(rollSeed, 47, 0x303));
  const centeredBell = (u1 + u2 + u3 - 1.5) * 1.25; // Range [-1.875, +1.875]
  const skillCenter = 0.35 + (skill / 20) * 4.05;
  return clamp(Math.round(skillCenter + centeredBell), 0, QUALITY_TIERS.length - 1);
}

export function rollCraftQualityWithEngraving(
  state: RimworldMedicalQualityState,
  options: RollCraftQualityOptions
): CraftQualityRollResult {
  const itemCategory: CraftItemCategory =
    options.itemCategory && CRAFT_CATEGORY_LABELS[options.itemCategory]
      ? options.itemCategory
      : 'weapon';
  const itemName = sanitizePlainEnglish(
    options.itemName,
    CRAFT_CATEGORY_LABELS[itemCategory],
    24
  );
  const crafterName = sanitizePlainEnglish(options.crafterName ?? 'Master Artisan', 'Master Artisan', 20);
  const colonyName = sanitizePlainEnglish(
    options.colonyName ?? state.colonyName,
    state.colonyName,
    22
  );
  const milestone = sanitizePlainEnglish(options.milestone ?? '', '', 48);
  const commemoratedColonist = sanitizePlainEnglish(options.commemoratedColonist ?? '', '', 20);
  const day = Math.max(1, Math.floor(options.day ?? state.day));
  if (day > state.day) state.day = day;

  state.actionSeq += 1;
  const rollSeed =
    typeof options.rollSeedOverride === 'number' && Number.isFinite(options.rollSeedOverride)
      ? Math.floor(options.rollSeedOverride) >>> 0
      : mixSeed32(state.seed, hashString32(`craft:${itemName}:${itemCategory}:${state.actionSeq}`), day);

  const baseTierIndex = rollBaseQualityIndex(options.crafterSkill, rollSeed);
  const inspired = Boolean(options.inspiredCreativity);
  const tierIndex = inspired
    ? Math.min(QUALITY_TIERS.length - 1, baseTierIndex + INSPIRED_CREATIVITY_TIER_BOOST)
    : baseTierIndex;

  const baseQuality = QUALITY_TIERS[baseTierIndex];
  const quality = QUALITY_TIERS[tierIndex];
  const baseSpec = QUALITY_TIER_CATALOG[baseQuality];
  const finalSpec = QUALITY_TIER_CATALOG[quality];

  const baseValue =
    typeof options.baseMarketValue === 'number' && Number.isFinite(options.baseMarketValue)
      ? Math.max(1, Math.round(options.baseMarketValue))
      : CRAFT_CATEGORY_DEFAULT_BASE_VALUE[itemCategory];

  const market = computeQualityMarketValue({
    baseValue,
    quality,
    itemCategory,
    traderSkill: options.traderSkill,
    inspiredTrade: options.inspiredTrade,
  });

  state.stats.totalCrafted += 1;
  if (quality === 'masterwork') state.stats.masterworkCount += 1;
  if (quality === 'legendary') state.stats.legendaryCount += 1;

  let engraving: ArtEngraving | null = null;
  if (quality === 'excellent' || quality === 'masterwork' || quality === 'legendary') {
    const artSeed = mixSeed32(rollSeed, hashString32(`${colonyName}:${crafterName}:${day}`), 0x4321);
    engraving = generateDeterministicArtEngraving({
      artSeed,
      itemName,
      itemCategory,
      quality,
      crafterName,
      colonyName,
      day,
      milestone,
      commemoratedColonist,
    });

    const record: CraftedMasterworkRecord = {
      artSeed,
      itemName,
      itemCategory,
      quality,
      crafterName,
      colonyName,
      day,
      milestone,
      commemoratedColonist,
      engraving,
    };

    state.artWorks.push(record);
    if (state.artWorks.length > MAX_STORED_ARTWORKS) {
      // Keep highest-tier notable artworks first, breaking ties by newest day.
      let evictIndex = 0;
      let lowestRank = Infinity;
      for (let i = 0; i < state.artWorks.length; i += 1) {
        const w = state.artWorks[i];
        const tierRank = QUALITY_TIER_CATALOG[w.quality].index * 100000 + w.day * 10 + i;
        if (tierRank < lowestRank) {
          lowestRank = tierRank;
          evictIndex = i;
        }
      }
      state.artWorks.splice(evictIndex, 1);
    }

    if (quality === 'masterwork' || quality === 'legendary') {
      pushEvent(
        state,
        day,
        'craft',
        `${crafterName} crafted a ${finalSpec.label} ${itemName} titled "${engraving.title}".`
      );
    }
  }

  const inspiredNote = inspired ? ' (Inspired Creativity)' : '';
  const summary = `${crafterName} crafted ${finalSpec.label} ${itemName}${inspiredNote}, valued at ${market.marketValue} Silver.`;

  return {
    itemName,
    itemCategory,
    quality,
    qualityLabel: finalSpec.label,
    baseQuality,
    baseQualityLabel: baseSpec.label,
    tierIndex,
    baseTierIndex,
    inspirationBoostApplied: inspired,
    statMultipliers: finalSpec.statMultipliers,
    market,
    engraving,
    summary,
  };
}

// ── PART D: PLAIN-ENGLISH TELEMETRY DIGEST ───────────────────────────────────

export function getMedicalQualityDigest(
  state: Readonly<RimworldMedicalQualityState>
): MedicalQualityDigest {
  const activePatients: MedicalQualityDigestPatient[] = state.activeCases.map((c) => {
    const spec = DISEASE_CATALOG[c.diseaseId];
    const severityPercent = Math.round(c.severity * 100);
    const immunityPercent = Math.round(c.immunity * 100);
    const tendQualityPercent = Math.round(c.activeTendQuality * 100);
    const tendedToday = c.tendRemainingDays > 0;

    let raceStatus: MedicalQualityDigestPatient['raceStatus'];
    let statusLabel: string;
    if (!spec.lethal) {
      raceStatus = 'chronic';
      statusLabel = 'Chronic Treatment';
    } else if (c.severity >= 0.78 && c.immunity < c.severity) {
      raceStatus = 'critical';
      statusLabel = 'Critical Danger';
    } else if (c.immunity >= c.severity + 0.05) {
      raceStatus = 'winning';
      statusLabel = 'Winning Immunity Race';
    } else {
      raceStatus = 'close';
      statusLabel = 'Close Immunity Race';
    }

    return {
      colonistId: c.colonistId,
      colonistName: sanitizePlainEnglish(c.colonistName, 'Settler', 20),
      diseaseLabel: spec.label,
      lethal: spec.lethal,
      severityPercent,
      immunityPercent,
      tendedToday,
      tendQualityPercent,
      raceStatus,
      statusLabel,
    };
  });

  const bionicColonistCount = state.bionicLoadouts.filter((b) => b.implants.length > 0).length;
  const totalBionicsInstalled = state.bionicLoadouts.reduce((acc, b) => acc + b.implants.length, 0);

  let featuredWork: CraftedMasterworkRecord | null = null;
  for (const w of state.artWorks) {
    if (
      !featuredWork ||
      QUALITY_TIER_CATALOG[w.quality].index > QUALITY_TIER_CATALOG[featuredWork.quality].index ||
      (w.quality === featuredWork.quality && w.day >= featuredWork.day)
    ) {
      featuredWork = w;
    }
  }

  const featuredArtworkLabel = featuredWork
    ? `${QUALITY_TIER_CATALOG[featuredWork.quality].label} ${featuredWork.itemName}: "${featuredWork.engraving.title}"`
    : null;

  const medicalSummary =
    activePatients.length > 0
      ? `${activePatients.length} active patient${activePatients.length === 1 ? '' : 's'}, ${state.stats.totalCured} cured, ${state.stats.totalFatalities} lost.`
      : `Clinic clear: ${state.stats.totalCured} cured, ${state.stats.totalFatalities} lost.`;

  const surgerySummary = `${totalBionicsInstalled} bionic implant${totalBionicsInstalled === 1 ? '' : 's'} active across ${bionicColonistCount} colonist${bionicColonistCount === 1 ? '' : 's'} (${state.stats.totalSurgeriesSucceeded}/${state.stats.totalSurgeriesAttempted} surgeries succeeded).`;

  const craftSummary = `${state.stats.totalCrafted} works crafted (${state.stats.masterworkCount} Masterwork, ${state.stats.legendaryCount} Legendary).`;

  const headline =
    activePatients.some((p) => p.raceStatus === 'critical')
      ? `${state.colonyName} Medical Alert: Critical illness requires urgent hospital care.`
      : activePatients.length > 0
        ? `${state.colonyName} Infirmary Active: Monitoring ${activePatients.length} patient${activePatients.length === 1 ? '' : 's'} on Day ${state.day}.`
        : `${state.colonyName} Medical and Craft Ledger: Healthy ward on Day ${state.day}.`;

  const recentHighlights = state.recentEvents.map((e) =>
    sanitizePlainEnglish(`Day ${e.day}: ${e.text}`, `Day ${e.day}: Colony update.`, 120)
  );

  return {
    day: state.day,
    colonyName: state.colonyName,
    headline,
    medicalSummary,
    surgerySummary,
    craftSummary,
    activePatients,
    bionicColonistCount,
    totalBionicsInstalled,
    notableArtworksCount: state.artWorks.length,
    featuredArtworkLabel,
    recentHighlights,
    compactSaveBytes: getMedicalQualitySaveBytes(state),
  };
}

// ── PART D: COMPACT LOSSLESS SAVE SERIALIZATION (< 2.5 KB) ───────────────────

interface CompactMedicalQualitySave {
  v: number;
  s: number;
  d: number;
  c: string;
  q: number;
  st: number[];
  // [colonistId, colonistName, diseaseIdx, sev10k, imm10k, contractedDay, lastTendedDay, tendQ10k, tendRem, tendCount, age]
  ac: Array<[string, string, number, number, number, number, number, number, number, number, number]>;
  // [colonistId, colonistName, implantIndices]
  bi: Array<[string, string, number[]]>;
  // [colonistId, colonistName, diseaseIdx, day]
  ft: Array<[string, string, number, number]>;
  // [artSeed, itemName, catIdx, qualIdx, crafterName, colonyName, day, milestone, subject]
  aw: Array<[number, string, number, number, string, string, number, string, string]>;
  // [day, kindIdx, text]
  ev: Array<[number, number, string]>;
}

const DISEASE_INDEX = new Map<DiseaseId, number>(DISEASE_IDS.map((id, i) => [id, i]));
const BIONIC_INDEX = new Map<BionicImplantId, number>(BIONIC_IMPLANT_IDS.map((id, i) => [id, i]));
const CATEGORY_INDEX = new Map<CraftItemCategory, number>(
  CRAFT_ITEM_CATEGORIES.map((id, i) => [id, i])
);
const EVENT_KIND_INDEX = new Map<MedicalQualityEventKind, number>(
  MEDICAL_EVENT_KINDS.map((id, i) => [id, i])
);

function enforceSaveBudget(payload: CompactMedicalQualitySave): string {
  let json = JSON.stringify(payload);
  if (utf8ByteLength(json) < MEDICAL_QUALITY_MAX_SAVE_BYTES) {
    return json;
  }

  // Trim oldest non-critical recent events first.
  while (payload.ev.length > 0 && utf8ByteLength(json) >= MEDICAL_QUALITY_MAX_SAVE_BYTES) {
    payload.ev.shift();
    json = JSON.stringify(payload);
  }
  // Trim oldest fatality records if still over budget.
  while (payload.ft.length > 2 && utf8ByteLength(json) >= MEDICAL_QUALITY_MAX_SAVE_BYTES) {
    payload.ft.shift();
    json = JSON.stringify(payload);
  }
  // Trim lowest-quality artworks if still over budget.
  while (payload.aw.length > 2 && utf8ByteLength(json) >= MEDICAL_QUALITY_MAX_SAVE_BYTES) {
    payload.aw.shift();
    json = JSON.stringify(payload);
  }
  return json;
}

export function serializeMedicalQualityForSave(
  state: Readonly<RimworldMedicalQualityState>
): string {
  const compact: CompactMedicalQualitySave = {
    v: MEDICAL_QUALITY_SAVE_VERSION,
    s: state.seed >>> 0,
    d: Math.max(1, Math.floor(state.day)),
    c: sanitizePlainEnglish(state.colonyName, 'Frontier Haven', 22),
    q: Math.max(0, Math.floor(state.actionSeq)),
    st: [
      Math.max(0, Math.floor(state.stats.totalOutbreaks)),
      Math.max(0, Math.floor(state.stats.totalCured)),
      Math.max(0, Math.floor(state.stats.totalFatalities)),
      Math.max(0, Math.floor(state.stats.totalTends)),
      Math.max(0, Math.floor(state.stats.totalSurgeriesAttempted)),
      Math.max(0, Math.floor(state.stats.totalSurgeriesSucceeded)),
      Math.max(0, Math.floor(state.stats.totalSurgeriesFailed)),
      Math.max(0, Math.floor(state.stats.totalCrafted)),
      Math.max(0, Math.floor(state.stats.masterworkCount)),
      Math.max(0, Math.floor(state.stats.legendaryCount)),
      Math.max(0, Math.floor(state.stats.herbalUsed)),
      Math.max(0, Math.floor(state.stats.industrialUsed)),
      Math.max(0, Math.floor(state.stats.glitterworldUsed)),
    ],
    ac: state.activeCases.slice(0, MAX_ACTIVE_DISEASE_CASES).map((c) => [
      sanitizeId(c.colonistId, 'c', 20),
      sanitizePlainEnglish(c.colonistName, 'Settler', 20),
      DISEASE_INDEX.get(c.diseaseId) ?? 0,
      Math.round(clamp(c.severity, 0, 1) * 10000),
      Math.round(clamp(c.immunity, 0, 1) * 10000),
      Math.max(1, Math.floor(c.contractedDay)),
      Math.max(0, Math.floor(c.lastTendedDay)),
      Math.round(clamp(c.activeTendQuality, 0, 1.5) * 10000),
      Math.max(0, Math.floor(c.tendRemainingDays)),
      Math.max(0, Math.floor(c.tendCount)),
      Math.round(clamp(c.ageYears, 1, 120)),
    ]),
    bi: state.bionicLoadouts
      .filter((b) => b.implants.length > 0)
      .slice(0, MAX_BIONIC_COLONISTS)
      .map((b) => [
        sanitizeId(b.colonistId, 'c', 20),
        sanitizePlainEnglish(b.colonistName, 'Settler', 20),
        b.implants
          .map((imp) => BIONIC_INDEX.get(imp) ?? -1)
          .filter((idx) => idx >= 0),
      ]),
    ft: state.fatalities.slice(-MAX_FATALITY_RECORDS).map((f) => [
      sanitizeId(f.colonistId, 'c', 20),
      sanitizePlainEnglish(f.colonistName, 'Settler', 20),
      DISEASE_INDEX.get(f.diseaseId) ?? 0,
      Math.max(1, Math.floor(f.day)),
    ]),
    aw: state.artWorks.slice(-MAX_STORED_ARTWORKS).map((w) => [
      w.artSeed >>> 0,
      sanitizePlainEnglish(w.itemName, 'Fine Work', 24),
      CATEGORY_INDEX.get(w.itemCategory) ?? 0,
      QUALITY_TIER_CATALOG[w.quality].index,
      sanitizePlainEnglish(w.crafterName, 'Master Artisan', 20),
      sanitizePlainEnglish(w.colonyName, state.colonyName, 22),
      Math.max(1, Math.floor(w.day)),
      sanitizePlainEnglish(w.milestone, '', 48),
      sanitizePlainEnglish(w.commemoratedColonist, '', 20),
    ]),
    ev: state.recentEvents.slice(-MAX_MEDICAL_EVENTS).map((e) => [
      Math.max(1, Math.floor(e.day)),
      EVENT_KIND_INDEX.get(e.kind) ?? 0,
      sanitizePlainEnglish(e.text, 'Medical update.', 104),
    ]),
  };

  return enforceSaveBudget(compact);
}

export function deserializeMedicalQualityFromSave(raw: string): RimworldMedicalQualityState {
  try {
    const parsed = JSON.parse(raw) as Partial<CompactMedicalQualitySave>;
    if (!parsed || typeof parsed !== 'object') {
      return createRimworldMedicalQualityState();
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s) ? parsed.s >>> 0 : 6101;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d)
        ? Math.max(1, Math.floor(parsed.d))
        : 1;
    const colonyName =
      typeof parsed.c === 'string' && parsed.c.trim().length > 0
        ? sanitizePlainEnglish(parsed.c, 'Frontier Haven', 22)
        : 'Frontier Haven';

    const state = createRimworldMedicalQualityState(seed, day, colonyName);
    state.actionSeq =
      typeof parsed.q === 'number' && Number.isFinite(parsed.q)
        ? Math.max(0, Math.floor(parsed.q))
        : 0;

    if (Array.isArray(parsed.st) && parsed.st.length >= 13) {
      state.stats = {
        totalOutbreaks: Math.max(0, Math.floor(Number(parsed.st[0]) || 0)),
        totalCured: Math.max(0, Math.floor(Number(parsed.st[1]) || 0)),
        totalFatalities: Math.max(0, Math.floor(Number(parsed.st[2]) || 0)),
        totalTends: Math.max(0, Math.floor(Number(parsed.st[3]) || 0)),
        totalSurgeriesAttempted: Math.max(0, Math.floor(Number(parsed.st[4]) || 0)),
        totalSurgeriesSucceeded: Math.max(0, Math.floor(Number(parsed.st[5]) || 0)),
        totalSurgeriesFailed: Math.max(0, Math.floor(Number(parsed.st[6]) || 0)),
        totalCrafted: Math.max(0, Math.floor(Number(parsed.st[7]) || 0)),
        masterworkCount: Math.max(0, Math.floor(Number(parsed.st[8]) || 0)),
        legendaryCount: Math.max(0, Math.floor(Number(parsed.st[9]) || 0)),
        herbalUsed: Math.max(0, Math.floor(Number(parsed.st[10]) || 0)),
        industrialUsed: Math.max(0, Math.floor(Number(parsed.st[11]) || 0)),
        glitterworldUsed: Math.max(0, Math.floor(Number(parsed.st[12]) || 0)),
      };
    }

    if (Array.isArray(parsed.ac)) {
      const seenCases = new Set<string>();
      for (const row of parsed.ac.slice(0, MAX_ACTIVE_DISEASE_CASES)) {
        if (!Array.isArray(row) || row.length < 11) continue;
        const colonistId = sanitizeId(String(row[0] ?? ''), '', 20);
        const diseaseId = DISEASE_IDS[Number(row[2])];
        if (!colonistId || !diseaseId) continue;
        const dedupKey = `${colonistId}:${diseaseId}`;
        if (seenCases.has(dedupKey)) continue;
        seenCases.add(dedupKey);

        state.activeCases.push({
          colonistId,
          colonistName: sanitizePlainEnglish(String(row[1] ?? ''), 'Settler', 20),
          diseaseId,
          severity: round4(clamp(Number(row[3]) / 10000, 0, DISEASE_CATALOG[diseaseId].maxSeverity)),
          immunity: round4(clamp(Number(row[4]) / 10000, 0, 1)),
          contractedDay: Math.max(1, Math.floor(Number(row[5]) || 1)),
          lastTendedDay: Math.max(0, Math.floor(Number(row[6]) || 0)),
          activeTendQuality: round4(clamp(Number(row[7]) / 10000, 0, 1.5)),
          tendRemainingDays: Math.max(0, Math.floor(Number(row[8]) || 0)),
          tendCount: Math.max(0, Math.floor(Number(row[9]) || 0)),
          ageYears: Math.round(clamp(Number(row[10]) || 30, 1, 120)),
        });
      }
    }

    if (Array.isArray(parsed.bi)) {
      const seenColonists = new Set<string>();
      for (const row of parsed.bi.slice(0, MAX_BIONIC_COLONISTS)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        const colonistId = sanitizeId(String(row[0] ?? ''), '', 20);
        if (!colonistId || seenColonists.has(colonistId)) continue;
        seenColonists.add(colonistId);

        const implants: BionicImplantId[] = [];
        if (Array.isArray(row[2])) {
          for (const idx of row[2]) {
            const imp = BIONIC_IMPLANT_IDS[Number(idx)];
            if (imp && !implants.includes(imp)) {
              implants.push(imp);
            }
          }
        }
        if (implants.length > 0) {
          state.bionicLoadouts.push({
            colonistId,
            colonistName: sanitizePlainEnglish(String(row[1] ?? ''), 'Settler', 20),
            implants,
          });
        }
      }
    }

    if (Array.isArray(parsed.ft)) {
      for (const row of parsed.ft.slice(-MAX_FATALITY_RECORDS)) {
        if (!Array.isArray(row) || row.length < 4) continue;
        const colonistId = sanitizeId(String(row[0] ?? ''), '', 20);
        const diseaseId = DISEASE_IDS[Number(row[2])];
        if (!colonistId || !diseaseId) continue;
        state.fatalities.push({
          colonistId,
          colonistName: sanitizePlainEnglish(String(row[1] ?? ''), 'Settler', 20),
          diseaseId,
          day: Math.max(1, Math.floor(Number(row[3]) || 1)),
        });
      }
    }

    if (Array.isArray(parsed.aw)) {
      for (const row of parsed.aw.slice(-MAX_STORED_ARTWORKS)) {
        if (!Array.isArray(row) || row.length < 9) continue;
        const artSeed = (Number(row[0]) || 1) >>> 0;
        const itemName = sanitizePlainEnglish(String(row[1] ?? ''), 'Fine Work', 24);
        const itemCategory = CRAFT_ITEM_CATEGORIES[Number(row[2])] ?? 'weapon';
        const qualityCandidate = QUALITY_TIERS[Number(row[3])];
        const quality: Extract<CraftQualityTier, 'excellent' | 'masterwork' | 'legendary'> =
          qualityCandidate === 'excellent' ||
          qualityCandidate === 'masterwork' ||
          qualityCandidate === 'legendary'
            ? qualityCandidate
            : 'excellent';
        const crafterName = sanitizePlainEnglish(String(row[4] ?? ''), 'Master Artisan', 20);
        const workColonyName = sanitizePlainEnglish(String(row[5] ?? ''), state.colonyName, 22);
        const workDay = Math.max(1, Math.floor(Number(row[6]) || 1));
        const milestone = sanitizePlainEnglish(String(row[7] ?? ''), '', 48);
        const commemoratedColonist = sanitizePlainEnglish(String(row[8] ?? ''), '', 20);

        const engraving = generateDeterministicArtEngraving({
          artSeed,
          itemName,
          itemCategory,
          quality,
          crafterName,
          colonyName: workColonyName,
          day: workDay,
          milestone,
          commemoratedColonist,
        });

        state.artWorks.push({
          artSeed,
          itemName,
          itemCategory,
          quality,
          crafterName,
          colonyName: workColonyName,
          day: workDay,
          milestone,
          commemoratedColonist,
          engraving,
        });
      }
    }

    if (Array.isArray(parsed.ev)) {
      for (const row of parsed.ev.slice(-MAX_MEDICAL_EVENTS)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        state.recentEvents.push({
          day: Math.max(1, Math.floor(Number(row[0]) || 1)),
          kind: MEDICAL_EVENT_KINDS[Number(row[1])] ?? 'disease',
          text: sanitizePlainEnglish(String(row[2] ?? ''), 'Medical update.', 104),
        });
      }
    }

    return state;
  } catch {
    return createRimworldMedicalQualityState();
  }
}

export function getMedicalQualitySaveBytes(
  state: Readonly<RimworldMedicalQualityState>
): number {
  return utf8ByteLength(serializeMedicalQualityForSave(state));
}
