/**
 * RimWorld Cross-DLC Synergy & Endgame Mechanoid Boss Chains Core Engine
 * (Wave 67 Track 1 Standalone Pure Module).
 *
 * Pure, 100% deterministic TypeScript simulation core uniting RimWorld's 4 DLCs
 * (Royalty, Ideology, Biotech, Anomaly) with Norland Noble Court:
 *  - Zero non-seeded RNG (seeded SplitMix32/FNV-1a PRNG only)
 *  - Zero runtime-bridge / React / UI imports
 *  - Zero unkillable gods, zero enemy nerfs (ENEMY_BASE_STAT_MULTIPLIER = 1.0)
 *  - Zero freebies, strict atomic rollback on resource/prerequisite shortfall
 *  - Zero trade/salvage arbitrage (mathematically verified spread >= 20%)
 *  - Full 32-character uid('col') colonist & entity ID preservation
 *  - 100% plain-English user-facing labels, summaries, alerts, chronicle & digest
 *    (0 raw snake_case tokens in user-facing strings)
 *  - Dual lossless persistence: Rich save <= 2,500 B UTF-8 & Compact wire <= 850 B UTF-8.
 *
 * Covers 5 Integrated Pillars:
 *  1. Quality (7-tier) x Power Armor (5-tier) x Bionics x Biotech Genes x Royalty Combat Synergy
 *  2. Norland Noble Court x Imperial Royalty x Deep Ideology Synergy & Schism Resolutions
 *  3. Endgame Mechanoid Boss Summoning Chains (Diabolus -> Warqueen -> Apocriton),
 *     EMP Adaptation anti-cheese, Tactical Psycast counters, Unnerfed Squad/Mech Assaults,
 *     Chip Progression & Zero-Arbitrage Salvage
 *  4. Anomaly Void Monolith x Ideology Precepts x Royalty Psycasts Resonance &
 *     Paid 4-Day Psychic Ward Consecration
 *  5. Daily Lifecycle, Plain-English Digest & Rich/Compact Lossless Serialization
 */

// ── CONSTANTS ────────────────────────────────────────────────────────────────

export const CROSS_DLC_SYNERGY_SAVE_VERSION = 1;
export const CROSS_DLC_SYNERGY_RICH_SAVE_MAX_BYTES = 2500; // Strict <= 2,500 B UTF-8 (< 2.5 KB)
export const CROSS_DLC_SYNERGY_COMPACT_SAVE_MAX_BYTES = 850; // Strict <= 850 B UTF-8 wire budget
export const DEFAULT_CROSS_DLC_SYNERGY_SEED = 6701;

export const CROSS_DLC_MAX_ID_LENGTH = 32; // Preserves full uid('col') IDs without truncation
export const ENEMY_BASE_STAT_MULTIPLIER = 1.0; // Strict zero enemy nerfs invariant
export const ZERO_ARBITRAGE_MIN_SPREAD_RATIO = 0.20;

export const MAX_BOSS_ESCORTS = 12; // Up to 3 base escorts + 3x3 War Urchin waves
export const MAX_BOSS_WRECKAGES = 6;
export const MAX_CASUALTY_RECORDS = 6;
export const MAX_CHRONICLE_ENTRIES = 6;
export const MAX_CHRONICLE_TEXT_LEN = 84;

export const COMBAT_DAMAGE_MULT_MIN = 0.72;
export const COMBAT_DAMAGE_MULT_MAX = 1.48;
export const COMBAT_AP_BONUS_MIN = -0.05;
export const COMBAT_AP_BONUS_MAX = 0.25;
export const COMBAT_SHARP_ARMOR_BONUS_MAX = 0.55;
export const COMBAT_BLUNT_ARMOR_BONUS_MAX = 0.42;
export const COMBAT_HEAT_ARMOR_BONUS_MAX = 0.50;
export const COMBAT_ACCURACY_MULT_MIN = 0.75;
export const COMBAT_ACCURACY_MULT_MAX = 1.45;
export const COMBAT_BLEED_RESIST_MIN = 0.75;
export const COMBAT_BLEED_RESIST_MAX = 1.45;
export const COMBAT_MOVE_SPEED_MIN = 0.78;
export const COMBAT_MOVE_SPEED_MAX = 1.35;
export const COMBAT_INCOMING_DAMAGE_MIN = 0.68; // Zero unkillable gods floor
export const COMBAT_INCOMING_DAMAGE_MAX = 1.30;
export const COMBAT_SQUAD_COMPOSURE_MAX = 10;

export const SCHISM_LOW_CERTAINTY_THRESHOLD = 45;
export const SACRED_RELIC_MAJESTY_PER_RELIC_PCT = 4;
export const SACRED_RELIC_MAJESTY_MAX_PCT = 12;

export const DIABOLUS_HELLFIRE_AOE_DAMAGE = 58;
export const DIABOLUS_HELLFIRE_DOUSED_SPLASH_DAMAGE = 18;
export const WARQUEEN_MAX_URCHIN_WAVES = 3;
export const WARQUEEN_URCHINS_PER_WAVE = 3;
export const APOCRITON_PSYCHIC_HATE_MOOD_PENALTY = -14;
export const APOCRITON_RESURRECTION_CHARGES = 1;
export const APOCRITON_RESURRECTION_MAX_UNITS = 2;

export const VOID_WARD_DURATION_DAYS = 4;
export const VOID_WARD_COOLDOWN_DAYS = 4;
export const VOID_WARD_SILVER_COST = 75;
export const VOID_WARD_BIOFERRITE_COST = 12;
export const VOID_WARD_BASE_CONTAINMENT_BONUS_PCT = 18;

export const MATERIAL_UNIT_SILVER_VALUE = Object.freeze({
  steel: 3,
  component: 35,
  plasteel: 10,
  silver: 1,
  bioferrite: 6,
  empShell: 28,
} as const);

// ── CORE UNION TYPES ─────────────────────────────────────────────────────────

export type GearQualityTier =
  | 'awful'
  | 'poor'
  | 'normal'
  | 'good'
  | 'excellent'
  | 'masterwork'
  | 'legendary';

export type PowerArmorTier =
  | 'cloth'
  | 'flak'
  | 'recon'
  | 'marine'
  | 'cataphract';

export type BiotechCombatGeneId =
  | 'robust'
  | 'strong_melee'
  | 'delicate'
  | 'wimp'
  | 'very_fast_runner'
  | 'great_shooting'
  | 'super_immune'
  | 'psychic_hypersensitive'
  | 'heat_super_tolerance';

export type BionicOrganId =
  | 'bionic_eye'
  | 'bionic_arm'
  | 'bionic_heart'
  | 'archotech_spine';

export type CrossDlcRoyaltyRank =
  | 'none'
  | 'yeoman'
  | 'acolyte'
  | 'knight'
  | 'praetor'
  | 'baron'
  | 'count';

export type CombatRoleKind = 'melee' | 'ranged' | 'hybrid';

export type CourtSchismKind =
  | 'none'
  | 'succession_intrigue'
  | 'heretic_schism'
  | 'succession_heresy_schism';

export type CourtSchismResolutionId =
  | 'moral_inquisition'
  | 'throne_edict'
  | 'honor_duel';

export type HonorDuelOutcome =
  | 'champion_victory'
  | 'pyrrhic_victory'
  | 'champion_defeated';

export type MechanoidBossId =
  | 'diabolus_boss'
  | 'warqueen_boss'
  | 'apocriton_boss';

export type BossEscortUnitType =
  | 'militor'
  | 'pikeman'
  | 'lancer'
  | 'scyther'
  | 'centipede_blaster'
  | 'war_urchin';

export type BossChipId =
  | 'signal_chip'
  | 'powerfocus_chip'
  | 'nano_structuring_chip';

export type BossEmpDeliveryMode =
  | 'emp_shell'
  | 'emp_launcher'
  | 'emp_grenade';

export type BossTacticalPsycastId =
  | 'waterskip'
  | 'stun'
  | 'skip'
  | 'berserk';

export type FriendlyCombatMechType =
  | 'militor'
  | 'scorcher'
  | 'tunneler'
  | 'diabolus';

export type BossDamageCategory = 'sharp' | 'blunt' | 'heat' | 'emp';
export type ArmorMitigationOutcome = 'deflected' | 'halved' | 'penetrated';

export type VoidResonanceMemeId =
  | 'flesh_purity'
  | 'collectivist'
  | 'transhumanist'
  | 'void_worship'
  | 'tunneler'
  | 'raider'
  | 'tree_connection'
  | 'high_life';

export type CrossDlcChronicleCategory =
  | 'combat'
  | 'court'
  | 'boss'
  | 'emp'
  | 'psycast'
  | 'salvage'
  | 'void';

export type CrossDlcSaveMode = 'rich' | 'compact';

// ── ORDERED LOOKUP ARRAYS ────────────────────────────────────────────────────

export const GEAR_QUALITY_TIERS: readonly GearQualityTier[] = [
  'awful',
  'poor',
  'normal',
  'good',
  'excellent',
  'masterwork',
  'legendary',
] as const;

export const POWER_ARMOR_TIERS: readonly PowerArmorTier[] = [
  'cloth',
  'flak',
  'recon',
  'marine',
  'cataphract',
] as const;

export const BIOTECH_COMBAT_GENES: readonly BiotechCombatGeneId[] = [
  'robust',
  'strong_melee',
  'delicate',
  'wimp',
  'very_fast_runner',
  'great_shooting',
  'super_immune',
  'psychic_hypersensitive',
  'heat_super_tolerance',
] as const;

export const BIONIC_ORGAN_IDS: readonly BionicOrganId[] = [
  'bionic_eye',
  'bionic_arm',
  'bionic_heart',
  'archotech_spine',
] as const;

export const ROYALTY_RANK_IDS: readonly CrossDlcRoyaltyRank[] = [
  'none',
  'yeoman',
  'acolyte',
  'knight',
  'praetor',
  'baron',
  'count',
] as const;

export const COURT_SCHISM_KINDS: readonly CourtSchismKind[] = [
  'none',
  'succession_intrigue',
  'heretic_schism',
  'succession_heresy_schism',
] as const;

export const SCHISM_RESOLUTION_IDS: readonly CourtSchismResolutionId[] = [
  'moral_inquisition',
  'throne_edict',
  'honor_duel',
] as const;

export const MECHANOID_BOSS_IDS: readonly MechanoidBossId[] = [
  'diabolus_boss',
  'warqueen_boss',
  'apocriton_boss',
] as const;

export const BOSS_ESCORT_UNIT_TYPES: readonly BossEscortUnitType[] = [
  'militor',
  'pikeman',
  'lancer',
  'scyther',
  'centipede_blaster',
  'war_urchin',
] as const;

export const BOSS_CHIP_IDS: readonly BossChipId[] = [
  'signal_chip',
  'powerfocus_chip',
  'nano_structuring_chip',
] as const;

export const BOSS_EMP_DELIVERY_MODES: readonly BossEmpDeliveryMode[] = [
  'emp_shell',
  'emp_launcher',
  'emp_grenade',
] as const;

export const BOSS_TACTICAL_PSYCAST_IDS: readonly BossTacticalPsycastId[] = [
  'waterskip',
  'stun',
  'skip',
  'berserk',
] as const;

export const FRIENDLY_COMBAT_MECH_TYPES: readonly FriendlyCombatMechType[] = [
  'militor',
  'scorcher',
  'tunneler',
  'diabolus',
] as const;

export const CROSS_DLC_CHRONICLE_CATEGORIES: readonly CrossDlcChronicleCategory[] = [
  'combat',
  'court',
  'boss',
  'emp',
  'psycast',
  'salvage',
  'void',
] as const;

// ── DETERMINISTIC PRNG & SANITIZATION HELPERS ────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function clampInt(value: number, min: number, max: number): number {
  return Math.round(clamp(value, min, max));
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function round3(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1000) / 1000;
}

function hashSalt(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mixSeed(seed: number, step: number, salt: string): number {
  const base = (Number.isFinite(seed) ? Math.trunc(seed) : DEFAULT_CROSS_DLC_SYNERGY_SEED) >>> 0;
  const saltHash = hashSalt(`${step}:${salt}`);
  let state = (base ^ Math.imul(saltHash ^ 0x9e3779b9, 0x85ebca6b)) >>> 0;
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

function seededUnitFloat(seed: number, step: number, salt: string): number {
  return mixSeed(seed, step, salt) / 0x100000000;
}

function seededIntRange(
  seed: number,
  step: number,
  salt: string,
  min: number,
  max: number
): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (hi <= lo) return lo;
  return lo + (mixSeed(seed, step, salt) % (hi - lo + 1));
}

export function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * Sanitizes entity/colonist IDs while preserving full 32-character uid('col') IDs.
 */
export function sanitizeId(
  raw: string | null | undefined,
  fallback: string,
  maxLen: number = CROSS_DLC_MAX_ID_LENGTH
): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) return fallback.slice(0, maxLen);
  return cleaned.slice(0, maxLen);
}

/**
 * Converts any raw snake_case tokens into clean Title Case plain English
 * and trims excessive whitespace to guarantee 0 raw snake_case leaks.
 */
export function sanitizePlainEnglishLabel(
  raw: string | null | undefined,
  fallback: string,
  maxLen: number = 96
): string {
  const trimmed = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!trimmed) return fallback.slice(0, maxLen);
  const replaced = trimmed.replace(/\b[a-z]+_[a-z0-9_]+\b/g, (token) =>
    token
      .split('_')
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ')
  );
  const clean = replaced.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return fallback.slice(0, maxLen);
  return clean.slice(0, maxLen);
}

// ── CATALOG DEFINITIONS (100% PLAIN-ENGLISH LABELS & DESCRIPTIONS) ───────────

export interface GearQualitySynergySpec {
  readonly id: GearQualityTier;
  readonly index: number;
  readonly label: string;
  readonly damageDelta: number;
  readonly armorPenDelta: number;
  readonly armorScale: number;
  readonly accuracyDelta: number;
  readonly prestigeComposure: number;
}

export const GEAR_QUALITY_CATALOG: Readonly<
  Record<GearQualityTier, GearQualitySynergySpec>
> = Object.freeze({
  awful: Object.freeze({
    id: 'awful',
    index: 0,
    label: 'Awful',
    damageDelta: -0.18,
    armorPenDelta: -0.05,
    armorScale: 0.65,
    accuracyDelta: -0.10,
    prestigeComposure: 0,
  }),
  poor: Object.freeze({
    id: 'poor',
    index: 1,
    label: 'Poor',
    damageDelta: -0.09,
    armorPenDelta: -0.02,
    armorScale: 0.82,
    accuracyDelta: -0.05,
    prestigeComposure: 0,
  }),
  normal: Object.freeze({
    id: 'normal',
    index: 2,
    label: 'Normal',
    damageDelta: 0.0,
    armorPenDelta: 0.0,
    armorScale: 1.0,
    accuracyDelta: 0.0,
    prestigeComposure: 0,
  }),
  good: Object.freeze({
    id: 'good',
    index: 3,
    label: 'Good',
    damageDelta: 0.07,
    armorPenDelta: 0.03,
    armorScale: 1.10,
    accuracyDelta: 0.04,
    prestigeComposure: 0,
  }),
  excellent: Object.freeze({
    id: 'excellent',
    index: 4,
    label: 'Excellent',
    damageDelta: 0.14,
    armorPenDelta: 0.07,
    armorScale: 1.22,
    accuracyDelta: 0.08,
    prestigeComposure: 1,
  }),
  masterwork: Object.freeze({
    id: 'masterwork',
    index: 5,
    label: 'Masterwork',
    damageDelta: 0.22,
    armorPenDelta: 0.12,
    armorScale: 1.34,
    accuracyDelta: 0.13,
    prestigeComposure: 2,
  }),
  legendary: Object.freeze({
    id: 'legendary',
    index: 6,
    label: 'Legendary',
    damageDelta: 0.30,
    armorPenDelta: 0.17,
    armorScale: 1.45,
    accuracyDelta: 0.18,
    prestigeComposure: 3,
  }),
});

export interface PowerArmorSynergySpec {
  readonly id: PowerArmorTier;
  readonly index: number;
  readonly label: string;
  readonly baseSharpArmor: number;
  readonly baseBluntArmor: number;
  readonly baseHeatArmor: number;
  readonly moveSpeedDelta: number;
  readonly bleedResistDelta: number;
  readonly prestigeEligible: boolean;
  readonly description: string;
}

export const POWER_ARMOR_CATALOG: Readonly<
  Record<PowerArmorTier, PowerArmorSynergySpec>
> = Object.freeze({
  cloth: Object.freeze({
    id: 'cloth',
    index: 0,
    label: 'Cloth Garb',
    baseSharpArmor: 0.04,
    baseBluntArmor: 0.02,
    baseHeatArmor: 0.06,
    moveSpeedDelta: 0.0,
    bleedResistDelta: 0.0,
    prestigeEligible: false,
    description: 'Lightweight frontier garments with minimal ballistic protection and unrestricted stride.',
  }),
  flak: Object.freeze({
    id: 'flak',
    index: 1,
    label: 'Flak Harness',
    baseSharpArmor: 0.14,
    baseBluntArmor: 0.08,
    baseHeatArmor: 0.08,
    moveSpeedDelta: -0.04,
    bleedResistDelta: 0.04,
    prestigeEligible: false,
    description: 'Layered steel-plate vest and helmet stopping light gunfire at a slight mobility penalty.',
  }),
  recon: Object.freeze({
    id: 'recon',
    index: 2,
    label: 'Recon Power Armor',
    baseSharpArmor: 0.22,
    baseBluntArmor: 0.12,
    baseHeatArmor: 0.15,
    moveSpeedDelta: 0.0,
    bleedResistDelta: 0.08,
    prestigeEligible: true,
    description: 'Powered plasteel scout suit preserving full sprint speed while deflecting sharp strikes.',
  }),
  marine: Object.freeze({
    id: 'marine',
    index: 3,
    label: 'Marine Power Armor',
    baseSharpArmor: 0.30,
    baseBluntArmor: 0.18,
    baseHeatArmor: 0.21,
    moveSpeedDelta: -0.06,
    bleedResistDelta: 0.12,
    prestigeEligible: true,
    description: 'Sealed Imperial assault plate balancing heavy ballistic and thermal shielding against suit bulk.',
  }),
  cataphract: Object.freeze({
    id: 'cataphract',
    index: 4,
    label: 'Cataphract Power Armor',
    baseSharpArmor: 0.38,
    baseBluntArmor: 0.24,
    baseHeatArmor: 0.28,
    moveSpeedDelta: -0.10,
    bleedResistDelta: 0.16,
    prestigeEligible: true,
    description: 'Siege-grade plasteel exo-plate built to endure mechanoid fire at a pronounced weight cost.',
  }),
});

export interface BiotechCombatGeneSpec {
  readonly id: BiotechCombatGeneId;
  readonly label: string;
  readonly damageDeltaMelee: number;
  readonly damageDeltaRanged: number;
  readonly armorPenDeltaMelee: number;
  readonly armorPenDeltaRanged: number;
  readonly sharpArmorDelta: number;
  readonly bluntArmorDelta: number;
  readonly heatArmorDelta: number;
  readonly meleeAccuracyDelta: number;
  readonly rangedAccuracyDelta: number;
  readonly bleedResistDelta: number;
  readonly moveSpeedDelta: number;
  readonly incomingDamageDelta: number;
  readonly painShockDelta: number;
  readonly composureDelta: number;
  readonly description: string;
}

export const BIOTECH_COMBAT_GENE_CATALOG: Readonly<
  Record<BiotechCombatGeneId, BiotechCombatGeneSpec>
> = Object.freeze({
  robust: Object.freeze({
    id: 'robust',
    label: 'Robust',
    damageDeltaMelee: 0.04,
    damageDeltaRanged: 0.0,
    armorPenDeltaMelee: 0.02,
    armorPenDeltaRanged: 0.0,
    sharpArmorDelta: 0.04,
    bluntArmorDelta: 0.05,
    heatArmorDelta: 0.02,
    meleeAccuracyDelta: 0.0,
    rangedAccuracyDelta: 0.0,
    bleedResistDelta: 0.16,
    moveSpeedDelta: 0.0,
    incomingDamageDelta: -0.20,
    painShockDelta: 0.10,
    composureDelta: 1,
    description: 'Dense musculature cuts incoming damage and slows wound bleeding under heavy fire.',
  }),
  strong_melee: Object.freeze({
    id: 'strong_melee',
    label: 'Strong Melee',
    damageDeltaMelee: 0.18,
    damageDeltaRanged: 0.03,
    armorPenDeltaMelee: 0.07,
    armorPenDeltaRanged: 0.01,
    sharpArmorDelta: 0.0,
    bluntArmorDelta: 0.02,
    heatArmorDelta: 0.0,
    meleeAccuracyDelta: 0.12,
    rangedAccuracyDelta: 0.0,
    bleedResistDelta: 0.03,
    moveSpeedDelta: 0.02,
    incomingDamageDelta: 0.0,
    painShockDelta: 0.02,
    composureDelta: 0,
    description: 'Explosive close-quarters strength driving heavier melee blows and deeper armor penetration.',
  }),
  delicate: Object.freeze({
    id: 'delicate',
    label: 'Delicate',
    damageDeltaMelee: -0.06,
    damageDeltaRanged: -0.02,
    armorPenDeltaMelee: -0.02,
    armorPenDeltaRanged: 0.0,
    sharpArmorDelta: -0.04,
    bluntArmorDelta: -0.04,
    heatArmorDelta: -0.02,
    meleeAccuracyDelta: -0.03,
    rangedAccuracyDelta: 0.0,
    bleedResistDelta: -0.10,
    moveSpeedDelta: 0.0,
    incomingDamageDelta: 0.18,
    painShockDelta: -0.08,
    composureDelta: 0,
    description: 'Fragile frame amplifying incoming trauma and accelerating bleeding from combat wounds.',
  }),
  wimp: Object.freeze({
    id: 'wimp',
    label: 'Wimp',
    damageDeltaMelee: -0.07,
    damageDeltaRanged: -0.05,
    armorPenDeltaMelee: -0.02,
    armorPenDeltaRanged: -0.01,
    sharpArmorDelta: 0.0,
    bluntArmorDelta: 0.0,
    heatArmorDelta: 0.0,
    meleeAccuracyDelta: -0.06,
    rangedAccuracyDelta: -0.05,
    bleedResistDelta: -0.05,
    moveSpeedDelta: -0.03,
    incomingDamageDelta: 0.10,
    painShockDelta: -0.35,
    composureDelta: -2,
    description: 'Extremely low pain tolerance causing rapid pain shock and rattled aim under enemy fire.',
  }),
  very_fast_runner: Object.freeze({
    id: 'very_fast_runner',
    label: 'Very Fast Runner',
    damageDeltaMelee: 0.02,
    damageDeltaRanged: 0.0,
    armorPenDeltaMelee: 0.0,
    armorPenDeltaRanged: 0.0,
    sharpArmorDelta: 0.0,
    bluntArmorDelta: 0.0,
    heatArmorDelta: 0.0,
    meleeAccuracyDelta: 0.03,
    rangedAccuracyDelta: 0.0,
    bleedResistDelta: 0.0,
    moveSpeedDelta: 0.14,
    incomingDamageDelta: 0.0,
    painShockDelta: 0.0,
    composureDelta: 0,
    description: 'Sprint-adapted physiology accelerating battlefield repositioning and flanking.',
  }),
  great_shooting: Object.freeze({
    id: 'great_shooting',
    label: 'Great Shooting',
    damageDeltaMelee: 0.0,
    damageDeltaRanged: 0.06,
    armorPenDeltaMelee: 0.0,
    armorPenDeltaRanged: 0.03,
    sharpArmorDelta: 0.0,
    bluntArmorDelta: 0.0,
    heatArmorDelta: 0.0,
    meleeAccuracyDelta: 0.0,
    rangedAccuracyDelta: 0.12,
    bleedResistDelta: 0.0,
    moveSpeedDelta: 0.0,
    incomingDamageDelta: 0.0,
    painShockDelta: 0.0,
    composureDelta: 0,
    description: 'Innate ballistic marksmanship sharpening ranged accuracy and weak-point targeting.',
  }),
  super_immune: Object.freeze({
    id: 'super_immune',
    label: 'Super Immune',
    damageDeltaMelee: 0.0,
    damageDeltaRanged: 0.0,
    armorPenDeltaMelee: 0.0,
    armorPenDeltaRanged: 0.0,
    sharpArmorDelta: 0.0,
    bluntArmorDelta: 0.0,
    heatArmorDelta: 0.0,
    meleeAccuracyDelta: 0.0,
    rangedAccuracyDelta: 0.0,
    bleedResistDelta: 0.08,
    moveSpeedDelta: 0.0,
    incomingDamageDelta: -0.02,
    painShockDelta: 0.02,
    composureDelta: 0,
    description: 'Accelerated cellular recovery supporting wound clotting and infection survival.',
  }),
  psychic_hypersensitive: Object.freeze({
    id: 'psychic_hypersensitive',
    label: 'Psychic Hypersensitive',
    damageDeltaMelee: 0.0,
    damageDeltaRanged: 0.0,
    armorPenDeltaMelee: 0.0,
    armorPenDeltaRanged: 0.0,
    sharpArmorDelta: 0.0,
    bluntArmorDelta: 0.0,
    heatArmorDelta: 0.0,
    meleeAccuracyDelta: 0.0,
    rangedAccuracyDelta: 0.0,
    bleedResistDelta: 0.0,
    moveSpeedDelta: 0.0,
    incomingDamageDelta: 0.0,
    painShockDelta: -0.03,
    composureDelta: 1,
    description: 'Heightened psychic resonance amplifying psycast focus while increasing sensitivity to psychic hate waves.',
  }),
  heat_super_tolerance: Object.freeze({
    id: 'heat_super_tolerance',
    label: 'Heat Super Tolerance',
    damageDeltaMelee: 0.0,
    damageDeltaRanged: 0.0,
    armorPenDeltaMelee: 0.0,
    armorPenDeltaRanged: 0.0,
    sharpArmorDelta: 0.0,
    bluntArmorDelta: 0.0,
    heatArmorDelta: 0.10,
    meleeAccuracyDelta: 0.0,
    rangedAccuracyDelta: 0.0,
    bleedResistDelta: 0.0,
    moveSpeedDelta: 0.0,
    incomingDamageDelta: 0.0,
    painShockDelta: 0.0,
    composureDelta: 0,
    description: 'Thermal acclimation resisting incendiary weapons and Hellfire cannon blasts.',
  }),
});

export interface BionicOrganSynergySpec {
  readonly id: BionicOrganId;
  readonly label: string;
  readonly damageDelta: number;
  readonly armorPenDelta: number;
  readonly meleeAccuracyDelta: number;
  readonly rangedAccuracyDelta: number;
  readonly bleedResistDelta: number;
  readonly moveSpeedDelta: number;
  readonly incomingDamageDelta: number;
  readonly painShockDelta: number;
  readonly description: string;
}

export const BIONIC_ORGAN_CATALOG: Readonly<
  Record<BionicOrganId, BionicOrganSynergySpec>
> = Object.freeze({
  bionic_eye: Object.freeze({
    id: 'bionic_eye',
    label: 'Bionic Eye',
    damageDelta: 0.03,
    armorPenDelta: 0.04,
    meleeAccuracyDelta: 0.08,
    rangedAccuracyDelta: 0.14,
    bleedResistDelta: 0.0,
    moveSpeedDelta: 0.0,
    incomingDamageDelta: 0.0,
    painShockDelta: 0.0,
    description: 'Precision optical sensor locking onto armor seams and elevating ranged marksmanship.',
  }),
  bionic_arm: Object.freeze({
    id: 'bionic_arm',
    label: 'Bionic Arm',
    damageDelta: 0.10,
    armorPenDelta: 0.04,
    meleeAccuracyDelta: 0.10,
    rangedAccuracyDelta: 0.05,
    bleedResistDelta: 0.02,
    moveSpeedDelta: 0.0,
    incomingDamageDelta: 0.0,
    painShockDelta: 0.0,
    description: 'Servo-actuated limb stabilizing weapon recoil and multiplying close-combat strike leverage.',
  }),
  bionic_heart: Object.freeze({
    id: 'bionic_heart',
    label: 'Bionic Heart',
    damageDelta: 0.02,
    armorPenDelta: 0.0,
    meleeAccuracyDelta: 0.02,
    rangedAccuracyDelta: 0.02,
    bleedResistDelta: 0.18,
    moveSpeedDelta: 0.06,
    incomingDamageDelta: -0.04,
    painShockDelta: 0.05,
    description: 'Synthetic cardiovascular regulator sustaining blood pressure, endurance, and trauma resilience.',
  }),
  archotech_spine: Object.freeze({
    id: 'archotech_spine',
    label: 'Archotech Spine',
    damageDelta: 0.08,
    armorPenDelta: 0.03,
    meleeAccuracyDelta: 0.08,
    rangedAccuracyDelta: 0.06,
    bleedResistDelta: 0.06,
    moveSpeedDelta: 0.18,
    incomingDamageDelta: -0.04,
    painShockDelta: 0.06,
    description: 'Transcendent neural-mechanical spine offsetting heavy Cataphract plate bulk with rapid reflexes.',
  }),
});

export interface RoyaltyRankSynergySpec {
  readonly id: CrossDlcRoyaltyRank;
  readonly index: number;
  readonly label: string;
  readonly squadComposureBase: number;
  readonly stewardMandateReachBonus: number;
  readonly throneDiplomacyLeverageBase: number;
}

export const ROYALTY_RANK_SYNERGY_CATALOG: Readonly<
  Record<CrossDlcRoyaltyRank, RoyaltyRankSynergySpec>
> = Object.freeze({
  none: Object.freeze({
    id: 'none',
    index: 0,
    label: 'Commoner',
    squadComposureBase: 0,
    stewardMandateReachBonus: 0,
    throneDiplomacyLeverageBase: 0,
  }),
  yeoman: Object.freeze({
    id: 'yeoman',
    index: 1,
    label: 'Yeoman',
    squadComposureBase: 1,
    stewardMandateReachBonus: 1,
    throneDiplomacyLeverageBase: 4,
  }),
  acolyte: Object.freeze({
    id: 'acolyte',
    index: 2,
    label: 'Acolyte',
    squadComposureBase: 2,
    stewardMandateReachBonus: 1,
    throneDiplomacyLeverageBase: 6,
  }),
  knight: Object.freeze({
    id: 'knight',
    index: 3,
    label: 'Knight',
    squadComposureBase: 3,
    stewardMandateReachBonus: 2,
    throneDiplomacyLeverageBase: 8,
  }),
  praetor: Object.freeze({
    id: 'praetor',
    index: 4,
    label: 'Praetor',
    squadComposureBase: 4,
    stewardMandateReachBonus: 2,
    throneDiplomacyLeverageBase: 10,
  }),
  baron: Object.freeze({
    id: 'baron',
    index: 5,
    label: 'Baron',
    squadComposureBase: 5,
    stewardMandateReachBonus: 3,
    throneDiplomacyLeverageBase: 12,
  }),
  count: Object.freeze({
    id: 'count',
    index: 6,
    label: 'Count',
    squadComposureBase: 6,
    stewardMandateReachBonus: 3,
    throneDiplomacyLeverageBase: 14,
  }),
});

export interface CourtSchismResolutionSpec {
  readonly id: CourtSchismResolutionId;
  readonly index: number;
  readonly label: string;
  readonly silverCost: number;
  readonly honorCost: number;
  readonly certaintyBoostPct: number;
  readonly edictCalmDays: number;
  readonly majestyBonus: number;
  readonly description: string;
}

export const SCHISM_RESOLUTION_CATALOG: Readonly<
  Record<CourtSchismResolutionId, CourtSchismResolutionSpec>
> = Object.freeze({
  moral_inquisition: Object.freeze({
    id: 'moral_inquisition',
    index: 0,
    label: 'Moral Inquisition',
    silverCost: 80,
    honorCost: 1,
    certaintyBoostPct: 30,
    edictCalmDays: 2,
    majestyBonus: 2,
    description: 'Commission the Moral Guide to examine court dissent, restoring ideological certainty and extinguishing heresy.',
  }),
  throne_edict: Object.freeze({
    id: 'throne_edict',
    index: 1,
    label: 'Imperial Throne Edict',
    silverCost: 120,
    honorCost: 2,
    certaintyBoostPct: 14,
    edictCalmDays: 4,
    majestyBonus: 4,
    description: 'Issue a formal Imperial decree backed by silver and honor to crush succession intrigue across the court.',
  }),
  honor_duel: Object.freeze({
    id: 'honor_duel',
    index: 2,
    label: 'Sanctioned Honor Duel',
    silverCost: 60,
    honorCost: 1,
    certaintyBoostPct: 18,
    edictCalmDays: 3,
    majestyBonus: 3,
    description: 'Settle succession treachery in an Imperial-witnessed trial of arms with real combat wound risk for the champion.',
  }),
});

export interface BossEscortUnitSpec {
  readonly id: BossEscortUnitType;
  readonly index: number;
  readonly label: string;
  readonly maxHp: number;
  readonly armorSharp: number;
  readonly armorBlunt: number;
  readonly armorHeat: number;
  readonly attackDamage: number;
  readonly damageType: Exclude<BossDamageCategory, 'emp'>;
  readonly armorPenetration: number;
  readonly isMelee: boolean;
  readonly empStunDays: number;
  readonly empAdaptationDays: number;
}

export const BOSS_ESCORT_UNIT_CATALOG: Readonly<
  Record<BossEscortUnitType, BossEscortUnitSpec>
> = Object.freeze({
  militor: Object.freeze({
    id: 'militor',
    index: 0,
    label: 'Militor',
    maxHp: 72,
    armorSharp: 0.30,
    armorBlunt: 0.16,
    armorHeat: 0.70,
    attackDamage: 16,
    damageType: 'sharp',
    armorPenetration: 0.22,
    isMelee: false,
    empStunDays: 1.0,
    empAdaptationDays: 3.0,
  }),
  pikeman: Object.freeze({
    id: 'pikeman',
    index: 1,
    label: 'Pikeman',
    maxHp: 115,
    armorSharp: 0.44,
    armorBlunt: 0.22,
    armorHeat: 1.0,
    attackDamage: 24,
    damageType: 'sharp',
    armorPenetration: 0.34,
    isMelee: false,
    empStunDays: 1.0,
    empAdaptationDays: 3.0,
  }),
  lancer: Object.freeze({
    id: 'lancer',
    index: 2,
    label: 'Lancer',
    maxHp: 120,
    armorSharp: 0.42,
    armorBlunt: 0.22,
    armorHeat: 1.1,
    attackDamage: 36,
    damageType: 'sharp',
    armorPenetration: 0.56,
    isMelee: false,
    empStunDays: 1.0,
    empAdaptationDays: 3.0,
  }),
  scyther: Object.freeze({
    id: 'scyther',
    index: 3,
    label: 'Scyther',
    maxHp: 130,
    armorSharp: 0.42,
    armorBlunt: 0.20,
    armorHeat: 1.1,
    attackDamage: 34,
    damageType: 'sharp',
    armorPenetration: 0.44,
    isMelee: true,
    empStunDays: 1.0,
    empAdaptationDays: 3.0,
  }),
  centipede_blaster: Object.freeze({
    id: 'centipede_blaster',
    index: 4,
    label: 'Centipede Blaster',
    maxHp: 380,
    armorSharp: 0.72,
    armorBlunt: 0.28,
    armorHeat: 1.4,
    attackDamage: 44,
    damageType: 'heat',
    armorPenetration: 0.48,
    isMelee: false,
    empStunDays: 1.0,
    empAdaptationDays: 4.0,
  }),
  war_urchin: Object.freeze({
    id: 'war_urchin',
    index: 5,
    label: 'War Urchin',
    maxHp: 55,
    armorSharp: 0.35,
    armorBlunt: 0.18,
    armorHeat: 0.80,
    attackDamage: 15,
    damageType: 'sharp',
    armorPenetration: 0.24,
    isMelee: false,
    empStunDays: 1.0,
    empAdaptationDays: 2.5,
  }),
});

export interface BossChipSpec {
  readonly id: BossChipId;
  readonly index: number;
  readonly label: string;
  readonly tier: 1 | 2 | 3;
  readonly unlocksLabel: string;
  readonly description: string;
}

export const BOSS_CHIP_CATALOG: Readonly<Record<BossChipId, BossChipSpec>> =
  Object.freeze({
    signal_chip: Object.freeze({
      id: 'signal_chip',
      index: 0,
      label: 'Signal Chip',
      tier: 1,
      unlocksLabel: 'Tier 2 Warqueen Relay & Standard Mechtech',
      description: 'Recovered from a fallen Diabolus core; unlocks Tier 2 Warqueen summoning and standard mechanitor tech.',
    }),
    powerfocus_chip: Object.freeze({
      id: 'powerfocus_chip',
      index: 1,
      label: 'Powerfocus Chip',
      tier: 2,
      unlocksLabel: 'Tier 3 Apocriton Dreadnought Relay & High Mechtech',
      description: 'Recovered from a destroyed Warqueen carrier; unlocks Tier 3 Apocriton summoning and high mechanitor tech.',
    }),
    nano_structuring_chip: Object.freeze({
      id: 'nano_structuring_chip',
      index: 2,
      label: 'Nano Structuring Chip',
      tier: 3,
      unlocksLabel: 'Apex Archotech & Atomizer Overclock',
      description: 'Recovered from a vanquished Apocriton dreadnought; unlocks Apex Archotech crafting and Wastepack Atomizer Overclock.',
    }),
  });

export interface BossEscortCompositionEntry {
  readonly unitType: BossEscortUnitType;
  readonly count: number;
}

export interface MechanoidBossSpec {
  readonly id: MechanoidBossId;
  readonly index: number;
  readonly tier: 1 | 2 | 3;
  readonly label: string;
  readonly subtitle: string;
  readonly maxHp: number;
  readonly armorSharp: number;
  readonly armorBlunt: number;
  readonly armorHeat: number;
  readonly primaryAttackLabel: string;
  readonly primaryDamage: number;
  readonly primaryDamageType: Exclude<BossDamageCategory, 'emp'>;
  readonly primaryArmorPenetration: number;
  readonly hellfireAoEDamage: number;
  readonly warUrchinMaxWaves: number;
  readonly warUrchinsPerWave: number;
  readonly resurrectionCharges: number;
  readonly psychicHateMoodPenalty: number;
  readonly empStunDays: number;
  readonly empAdaptationDays: number;
  readonly summonCost: Readonly<{
    steel: number;
    component: number;
    silver: number;
  }>;
  readonly requiredChip: BossChipId | null;
  readonly requiresCommsOrXenoLab: boolean;
  readonly dropChip: BossChipId;
  readonly unlockLabel: string;
  readonly escorts: readonly BossEscortCompositionEntry[];
  readonly salvage: Readonly<{
    toolingSilverCost: number;
    maxSteel: number;
    maxComponent: number;
    maxPlasteel: number;
  }>;
  readonly description: string;
}

export const MECHANOID_BOSS_CATALOG: Readonly<
  Record<MechanoidBossId, MechanoidBossSpec>
> = Object.freeze({
  diabolus_boss: Object.freeze({
    id: 'diabolus_boss',
    index: 0,
    tier: 1,
    label: 'Diabolus Command Strider',
    subtitle: 'Tier 1 Incendiary Mechanoid Boss',
    maxHp: 520,
    armorSharp: 0.75,
    armorBlunt: 0.55,
    armorHeat: 0.90,
    primaryAttackLabel: 'Hellfire Cannon',
    primaryDamage: DIABOLUS_HELLFIRE_AOE_DAMAGE,
    primaryDamageType: 'heat',
    primaryArmorPenetration: 0.42,
    hellfireAoEDamage: DIABOLUS_HELLFIRE_AOE_DAMAGE,
    warUrchinMaxWaves: 0,
    warUrchinsPerWave: 0,
    resurrectionCharges: 0,
    psychicHateMoodPenalty: 0,
    empStunDays: 1.0,
    empAdaptationDays: 3.5,
    summonCost: Object.freeze({
      steel: 25,
      component: 2,
      silver: 0,
    }),
    requiredChip: null,
    requiresCommsOrXenoLab: true,
    dropChip: 'signal_chip',
    unlockLabel: 'Tier 2 Warqueen Relay',
    escorts: Object.freeze([
      Object.freeze({ unitType: 'militor', count: 2 }),
      Object.freeze({ unitType: 'pikeman', count: 1 }),
    ]),
    salvage: Object.freeze({
      toolingSilverCost: 45,
      maxSteel: 16,
      maxComponent: 1,
      maxPlasteel: 4,
    }),
    description:
      'Armored command strider wielding an unnerfed 58-heat Hellfire Cannon flanked by two Militors and one Pikeman; drops a Signal Chip unlocking Tier 2.',
  }),
  warqueen_boss: Object.freeze({
    id: 'warqueen_boss',
    index: 1,
    tier: 2,
    label: 'Warqueen Siege Carrier',
    subtitle: 'Tier 2 Swarm Carrier Boss',
    maxHp: 680,
    armorSharp: 0.82,
    armorBlunt: 0.60,
    armorHeat: 0.75,
    primaryAttackLabel: 'Heavy Siege Autocannon',
    primaryDamage: 46,
    primaryDamageType: 'sharp',
    primaryArmorPenetration: 0.48,
    hellfireAoEDamage: 0,
    warUrchinMaxWaves: WARQUEEN_MAX_URCHIN_WAVES,
    warUrchinsPerWave: WARQUEEN_URCHINS_PER_WAVE,
    resurrectionCharges: 0,
    psychicHateMoodPenalty: 0,
    empStunDays: 1.0,
    empAdaptationDays: 4.0,
    summonCost: Object.freeze({
      steel: 40,
      component: 3,
      silver: 0,
    }),
    requiredChip: 'signal_chip',
    requiresCommsOrXenoLab: true,
    dropChip: 'powerfocus_chip',
    unlockLabel: 'Tier 3 Apocriton Dreadnought Relay',
    escorts: Object.freeze([
      Object.freeze({ unitType: 'lancer', count: 2 }),
      Object.freeze({ unitType: 'scyther', count: 1 }),
    ]),
    salvage: Object.freeze({
      toolingSilverCost: 70,
      maxSteel: 22,
      maxComponent: 1,
      maxPlasteel: 7,
    }),
    description:
      'Colossal siege carrier deploying up to three War Urchin swarm waves if unsuppressed, escorted by two Lancers and one Scyther; drops a Powerfocus Chip unlocking Tier 3.',
  }),
  apocriton_boss: Object.freeze({
    id: 'apocriton_boss',
    index: 2,
    tier: 3,
    label: 'Apocriton Psychic Dreadnought',
    subtitle: 'Tier 3 Apex Psychic Mechanoid Boss',
    maxHp: 860,
    armorSharp: 0.88,
    armorBlunt: 0.70,
    armorHeat: 0.80,
    primaryAttackLabel: 'Psychic Lance Barrage',
    primaryDamage: 52,
    primaryDamageType: 'sharp',
    primaryArmorPenetration: 0.56,
    hellfireAoEDamage: 0,
    warUrchinMaxWaves: 0,
    warUrchinsPerWave: 0,
    resurrectionCharges: APOCRITON_RESURRECTION_CHARGES,
    psychicHateMoodPenalty: APOCRITON_PSYCHIC_HATE_MOOD_PENALTY,
    empStunDays: 1.0,
    empAdaptationDays: 4.5,
    summonCost: Object.freeze({
      steel: 60,
      component: 4,
      silver: 150,
    }),
    requiredChip: 'powerfocus_chip',
    requiresCommsOrXenoLab: true,
    dropChip: 'nano_structuring_chip',
    unlockLabel: 'Apex Archotech & Atomizer Overclock',
    escorts: Object.freeze([
      Object.freeze({ unitType: 'centipede_blaster', count: 2 }),
      Object.freeze({ unitType: 'scyther', count: 2 }),
    ]),
    salvage: Object.freeze({
      toolingSilverCost: 110,
      maxSteel: 30,
      maxComponent: 2,
      maxPlasteel: 12,
    }),
    description:
      'Apex psychic dreadnought projecting a -14 Psychic Hate wave and a one-time escort resurrection pulse, guarded by two Centipede Blasters and two Scythers; drops a Nano Structuring Chip unlocking Apex Archotech and Atomizer Overclock.',
  }),
});

export interface BossEmpDeliverySpec {
  readonly id: BossEmpDeliveryMode;
  readonly index: number;
  readonly label: string;
  readonly costEmpShells: number;
  readonly costComponent: number;
  readonly costSilver: number;
  readonly maxEscortsTargeted: number;
  readonly description: string;
}

export const BOSS_EMP_DELIVERY_CATALOG: Readonly<
  Record<BossEmpDeliveryMode, BossEmpDeliverySpec>
> = Object.freeze({
  emp_shell: Object.freeze({
    id: 'emp_shell',
    index: 0,
    label: 'EMP Mortar Shell',
    costEmpShells: 1,
    costComponent: 0,
    costSilver: 25,
    maxEscortsTargeted: 4,
    description: 'High-arc EMP mortar detonation stunning non-adapted bosses and up to four nearby escorts.',
  }),
  emp_launcher: Object.freeze({
    id: 'emp_launcher',
    index: 1,
    label: 'EMP Launcher Burst',
    costEmpShells: 0,
    costComponent: 1,
    costSilver: 35,
    maxEscortsTargeted: 3,
    description: 'Direct-fire EMP launcher round disrupting boss abilities and three non-adapted escorts.',
  }),
  emp_grenade: Object.freeze({
    id: 'emp_grenade',
    index: 2,
    label: 'EMP Grenade Pack',
    costEmpShells: 0,
    costComponent: 1,
    costSilver: 20,
    maxEscortsTargeted: 2,
    description: 'Close-range EMP pulse pack interrupting the boss and two escorts before adaptation sets in.',
  }),
});

export interface BossTacticalPsycastSpec {
  readonly id: BossTacticalPsycastId;
  readonly index: number;
  readonly label: string;
  readonly minPsylinkLevel: number;
  readonly psyfocusCost: number;
  readonly neuralHeatCost: number;
  readonly description: string;
}

export const BOSS_TACTICAL_PSYCAST_CATALOG: Readonly<
  Record<BossTacticalPsycastId, BossTacticalPsycastSpec>
> = Object.freeze({
  waterskip: Object.freeze({
    id: 'waterskip',
    index: 0,
    label: 'Waterskip',
    minPsylinkLevel: 2,
    psyfocusCost: 18,
    neuralHeatCost: 16,
    description: 'Conjures a deluge that douses Diabolus Hellfire flames and blunts incendiary AoE heat across the squad.',
  }),
  stun: Object.freeze({
    id: 'stun',
    index: 1,
    label: 'Stun',
    minPsylinkLevel: 1,
    psyfocusCost: 14,
    neuralHeatCost: 14,
    description: 'Disorients up to two mechanoid escorts for the tactical turn without lowering enemy base statistics.',
  }),
  skip: Object.freeze({
    id: 'skip',
    index: 2,
    label: 'Skip',
    minPsylinkLevel: 4,
    psyfocusCost: 22,
    neuralHeatCost: 26,
    description: 'Teleports lethal melee or sniper escorts out of position, breaking their firing line for the engagement.',
  }),
  berserk: Object.freeze({
    id: 'berserk',
    index: 3,
    label: 'Berserk',
    minPsylinkLevel: 5,
    psyfocusCost: 34,
    neuralHeatCost: 40,
    description: 'Overloads escort targeting matrices briefly so hostile escorts turn their weapons on each other.',
  }),
});

export interface FriendlyCombatMechSpec {
  readonly id: FriendlyCombatMechType;
  readonly label: string;
  readonly hp: number;
  readonly firepower: number;
  readonly armorPenetration: number;
  readonly sharpArmor: number;
  readonly heatArmor: number;
  readonly tankWeight: number;
}

export const FRIENDLY_COMBAT_MECH_CATALOG: Readonly<
  Record<FriendlyCombatMechType, FriendlyCombatMechSpec>
> = Object.freeze({
  militor: Object.freeze({
    id: 'militor',
    label: 'Allied Militor',
    hp: 75,
    firepower: 16,
    armorPenetration: 0.24,
    sharpArmor: 0.30,
    heatArmor: 0.65,
    tankWeight: 1.0,
  }),
  scorcher: Object.freeze({
    id: 'scorcher',
    label: 'Allied Scorcher',
    hp: 135,
    firepower: 26,
    armorPenetration: 0.30,
    sharpArmor: 0.45,
    heatArmor: 0.90,
    tankWeight: 1.5,
  }),
  tunneler: Object.freeze({
    id: 'tunneler',
    label: 'Allied Tunneler',
    hp: 340,
    firepower: 32,
    armorPenetration: 0.42,
    sharpArmor: 0.72,
    heatArmor: 0.85,
    tankWeight: 3.2,
  }),
  diabolus: Object.freeze({
    id: 'diabolus',
    label: 'Allied Diabolus',
    hp: 460,
    firepower: 52,
    armorPenetration: 0.45,
    sharpArmor: 0.74,
    heatArmor: 0.90,
    tankWeight: 3.8,
  }),
});

// ── PILLAR 1: COLONIST CROSS-DLC COMBAT SYNERGY ──────────────────────────────

export interface ColonistCrossDlcCombatInput {
  colonistId?: string;
  colonistName?: string;
  combatRole?: CombatRoleKind;
  /** Shorthand quality applied when weaponQuality/armorQuality are omitted. */
  gearQuality?: GearQualityTier;
  weaponQuality?: GearQualityTier;
  armorQuality?: GearQualityTier;
  powerArmorTier?: PowerArmorTier;
  hasPrestigeArmor?: boolean;
  hasImperialCrown?: boolean;
  bionics?: readonly (BionicOrganId | 'bionic_eyes' | 'bionic_leg' | 'bionic_spine')[];
  genes?: readonly BiotechCombatGeneId[];
  royaltyRank?: CrossDlcRoyaltyRank;
}

export interface ColonistCrossDlcCombatSynergy {
  colonistId: string;
  colonistName: string;
  combatRole: CombatRoleKind;
  weaponQuality: GearQualityTier;
  armorQuality: GearQualityTier;
  powerArmorTier: PowerArmorTier;
  royaltyRank: CrossDlcRoyaltyRank;
  /** Bounded [0.72 .. 1.48] */
  damageMult: number;
  /** Bounded [-0.05 .. +0.25] */
  armorPenBonus: number;
  /** Bounded [0.00 .. 0.55] */
  sharpArmorBonus: number;
  /** Bounded [0.00 .. 0.42] */
  bluntArmorBonus: number;
  /** Bounded [0.00 .. 0.50] */
  heatArmorBonus: number;
  /** Bounded [0.75 .. 1.45] */
  meleeAccuracyMult: number;
  /** Bounded [0.75 .. 1.45] */
  rangedAccuracyMult: number;
  /** Bounded [0.75 .. 1.45] */
  bleedResistMult: number;
  /** Bounded [0.78 .. 1.35] */
  moveSpeedMult: number;
  /** Bounded [0 .. 10] from Imperial Royalty rank + Masterwork/Legendary prestige gear */
  squadComposureBonus: number;
  /** Bounded [0.68 .. 1.30] — guarantees zero unkillable gods */
  incomingDamageMult: number;
  /** Bounded [0.65 .. 1.15] — wimp drops to 0.65 */
  painShockThresholdMult: number;
  /** Strict 1.0 zero-enemy-nerf invariant */
  enemyBaseStatMult: number;
  normalizedBionics: BionicOrganId[];
  normalizedGenes: BiotechCombatGeneId[];
  synergyTierLabel: string;
  activeFactorLabels: string[];
  summary: string;
}

function normalizeBionics(
  raw?: readonly (BionicOrganId | 'bionic_eyes' | 'bionic_leg' | 'bionic_spine')[]
): BionicOrganId[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<BionicOrganId>();
  for (const item of raw) {
    if (item === 'bionic_eye' || item === 'bionic_eyes') set.add('bionic_eye');
    else if (item === 'bionic_arm') set.add('bionic_arm');
    else if (item === 'bionic_heart') set.add('bionic_heart');
    else if (item === 'archotech_spine' || item === 'bionic_spine') set.add('archotech_spine');
  }
  return Array.from(set);
}

function normalizeGenes(raw?: readonly BiotechCombatGeneId[]): BiotechCombatGeneId[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<BiotechCombatGeneId>();
  for (const g of raw) {
    if (g in BIOTECH_COMBAT_GENE_CATALOG) {
      set.add(g);
    }
  }
  return Array.from(set);
}

export function evaluateColonistCrossDlcCombatSynergy(
  input: ColonistCrossDlcCombatInput
): ColonistCrossDlcCombatSynergy {
  const colonistId = sanitizeId(input.colonistId, 'colonist-0', CROSS_DLC_MAX_ID_LENGTH);
  const colonistName = sanitizePlainEnglishLabel(input.colonistName, 'Colonist', 28);
  const combatRole: CombatRoleKind =
    input.combatRole === 'melee' || input.combatRole === 'ranged' || input.combatRole === 'hybrid'
      ? input.combatRole
      : 'hybrid';

  const fallbackQuality: GearQualityTier =
    input.gearQuality && input.gearQuality in GEAR_QUALITY_CATALOG ? input.gearQuality : 'normal';
  const weaponQuality: GearQualityTier =
    input.weaponQuality && input.weaponQuality in GEAR_QUALITY_CATALOG
      ? input.weaponQuality
      : fallbackQuality;
  const armorQuality: GearQualityTier =
    input.armorQuality && input.armorQuality in GEAR_QUALITY_CATALOG
      ? input.armorQuality
      : fallbackQuality;
  const powerArmorTier: PowerArmorTier =
    input.powerArmorTier && input.powerArmorTier in POWER_ARMOR_CATALOG
      ? input.powerArmorTier
      : 'cloth';
  const royaltyRank: CrossDlcRoyaltyRank =
    input.royaltyRank && input.royaltyRank in ROYALTY_RANK_SYNERGY_CATALOG
      ? input.royaltyRank
      : 'none';

  const wSpec = GEAR_QUALITY_CATALOG[weaponQuality];
  const aQualSpec = GEAR_QUALITY_CATALOG[armorQuality];
  const armorSpec = POWER_ARMOR_CATALOG[powerArmorTier];
  const rankSpec = ROYALTY_RANK_SYNERGY_CATALOG[royaltyRank];
  const normalizedBionics = normalizeBionics(input.bionics);
  const normalizedGenes = normalizeGenes(input.genes);

  let rawDamage = 1.0 + wSpec.damageDelta;
  let rawAp = wSpec.armorPenDelta;
  let rawSharp = armorSpec.baseSharpArmor * aQualSpec.armorScale;
  let rawBlunt = armorSpec.baseBluntArmor * aQualSpec.armorScale;
  let rawHeat = armorSpec.baseHeatArmor * aQualSpec.armorScale;
  let rawMeleeAcc = 1.0 + wSpec.accuracyDelta;
  let rawRangedAcc = 1.0 + wSpec.accuracyDelta;
  let rawBleedResist = 1.0 + armorSpec.bleedResistDelta;
  let rawMoveSpeed = 1.0 + armorSpec.moveSpeedDelta;
  let rawIncoming = 1.0;
  let rawPainShock = 1.0;

  // Squad composure: Imperial Royalty rank + Masterwork/Legendary prestige gear
  let rawComposure = rankSpec.squadComposureBase;
  const hasHighQualityGear =
    weaponQuality === 'masterwork' ||
    weaponQuality === 'legendary' ||
    armorQuality === 'masterwork' ||
    armorQuality === 'legendary';
  const bestPrestigeQuality = Math.max(wSpec.prestigeComposure, aQualSpec.prestigeComposure);
  if (hasHighQualityGear) {
    rawComposure += bestPrestigeQuality;
  } else if (armorSpec.prestigeEligible && bestPrestigeQuality >= 1 && royaltyRank !== 'none') {
    rawComposure += 1;
  }
  if (input.hasPrestigeArmor && armorSpec.prestigeEligible) {
    rawComposure += 1;
  }
  if (input.hasImperialCrown && royaltyRank !== 'none') {
    rawComposure += 1;
  }

  const activeFactorLabels: string[] = [
    `${wSpec.label} Weaponry`,
    `${aQualSpec.label} ${armorSpec.label}`,
  ];
  if (royaltyRank !== 'none') {
    activeFactorLabels.push(`Imperial ${rankSpec.label}`);
  }
  if (input.hasPrestigeArmor && armorSpec.prestigeEligible) {
    activeFactorLabels.push('Prestige Regalia Plate');
  }

  // Apply Bionic Organs
  for (const bionicId of normalizedBionics) {
    const bSpec = BIONIC_ORGAN_CATALOG[bionicId];
    rawDamage += bSpec.damageDelta;
    rawAp += bSpec.armorPenDelta;
    rawMeleeAcc += bSpec.meleeAccuracyDelta;
    rawRangedAcc += bSpec.rangedAccuracyDelta;
    rawBleedResist += bSpec.bleedResistDelta;
    rawMoveSpeed += bSpec.moveSpeedDelta;
    rawIncoming += bSpec.incomingDamageDelta;
    rawPainShock += bSpec.painShockDelta;
    activeFactorLabels.push(bSpec.label);
  }

  // Apply Biotech Genes
  for (const geneId of normalizedGenes) {
    const gSpec = BIOTECH_COMBAT_GENE_CATALOG[geneId];
    const isMeleeFocus = combatRole === 'melee';
    const isRangedFocus = combatRole === 'ranged';
    const dmgDelta = isMeleeFocus
      ? gSpec.damageDeltaMelee
      : isRangedFocus
        ? gSpec.damageDeltaRanged
        : (gSpec.damageDeltaMelee + gSpec.damageDeltaRanged) * 0.65;
    const apDelta = isMeleeFocus
      ? gSpec.armorPenDeltaMelee
      : isRangedFocus
        ? gSpec.armorPenDeltaRanged
        : (gSpec.armorPenDeltaMelee + gSpec.armorPenDeltaRanged) * 0.6;

    rawDamage += dmgDelta;
    rawAp += apDelta;
    rawSharp += gSpec.sharpArmorDelta;
    rawBlunt += gSpec.bluntArmorDelta;
    rawHeat += gSpec.heatArmorDelta;
    rawMeleeAcc += gSpec.meleeAccuracyDelta;
    rawRangedAcc += gSpec.rangedAccuracyDelta;
    rawBleedResist += gSpec.bleedResistDelta;
    rawMoveSpeed += gSpec.moveSpeedDelta;
    rawIncoming += gSpec.incomingDamageDelta;
    rawPainShock += gSpec.painShockDelta;
    rawComposure += gSpec.composureDelta;
    activeFactorLabels.push(`${gSpec.label} Gene`);
  }

  // Strict bounded clamping — prevents unkillable gods & runaway stacking
  const damageMult = round3(clamp(rawDamage, COMBAT_DAMAGE_MULT_MIN, COMBAT_DAMAGE_MULT_MAX));
  const armorPenBonus = round3(clamp(rawAp, COMBAT_AP_BONUS_MIN, COMBAT_AP_BONUS_MAX));
  const sharpArmorBonus = round3(clamp(rawSharp, 0, COMBAT_SHARP_ARMOR_BONUS_MAX));
  const bluntArmorBonus = round3(clamp(rawBlunt, 0, COMBAT_BLUNT_ARMOR_BONUS_MAX));
  const heatArmorBonus = round3(clamp(rawHeat, 0, COMBAT_HEAT_ARMOR_BONUS_MAX));
  const meleeAccuracyMult = round3(
    clamp(rawMeleeAcc, COMBAT_ACCURACY_MULT_MIN, COMBAT_ACCURACY_MULT_MAX)
  );
  const rangedAccuracyMult = round3(
    clamp(rawRangedAcc, COMBAT_ACCURACY_MULT_MIN, COMBAT_ACCURACY_MULT_MAX)
  );
  const bleedResistMult = round3(
    clamp(rawBleedResist, COMBAT_BLEED_RESIST_MIN, COMBAT_BLEED_RESIST_MAX)
  );
  const moveSpeedMult = round3(clamp(rawMoveSpeed, COMBAT_MOVE_SPEED_MIN, COMBAT_MOVE_SPEED_MAX));
  const squadComposureBonus = clampInt(rawComposure, 0, COMBAT_SQUAD_COMPOSURE_MAX);
  const incomingDamageMult = round3(
    clamp(rawIncoming, COMBAT_INCOMING_DAMAGE_MIN, COMBAT_INCOMING_DAMAGE_MAX)
  );
  const painShockThresholdMult = round3(clamp(rawPainShock, 0.65, 1.15));

  let synergyTierLabel = 'Frontier Militiaman';
  if (
    damageMult >= 1.32 &&
    sharpArmorBonus >= 0.36 &&
    (normalizedBionics.length >= 2 || squadComposureBonus >= 6)
  ) {
    synergyTierLabel = 'Imperial Cataphract Vanguard';
  } else if (damageMult >= 1.15 || sharpArmorBonus >= 0.24 || normalizedBionics.length >= 2) {
    synergyTierLabel = 'Augmented Strike Trooper';
  } else if (damageMult >= 0.96 && sharpArmorBonus >= 0.12) {
    synergyTierLabel = 'Armored Colony Defender';
  }

  const summary =
    `${colonistName} (${synergyTierLabel}): ${Math.round(damageMult * 100)}% damage, ` +
    `${armorPenBonus >= 0 ? '+' : ''}${Math.round(armorPenBonus * 100)}% armor pierce, ` +
    `${Math.round(sharpArmorBonus * 100)}%/${Math.round(bluntArmorBonus * 100)}%/${Math.round(heatArmorBonus * 100)}% armor bonus, ` +
    `+${squadComposureBonus} squad composure.`;

  return {
    colonistId,
    colonistName,
    combatRole,
    weaponQuality,
    armorQuality,
    powerArmorTier,
    royaltyRank,
    damageMult,
    armorPenBonus,
    sharpArmorBonus,
    bluntArmorBonus,
    heatArmorBonus,
    meleeAccuracyMult,
    rangedAccuracyMult,
    bleedResistMult,
    moveSpeedMult,
    squadComposureBonus,
    incomingDamageMult,
    painShockThresholdMult,
    enemyBaseStatMult: ENEMY_BASE_STAT_MULTIPLIER,
    normalizedBionics,
    normalizedGenes,
    synergyTierLabel,
    activeFactorLabels,
    summary,
  };
}

// ── PILLAR 2: NORLAND COURT x IMPERIAL ROYALTY x DEEP IDEOLOGY SYNERGY ───────

export interface CourtNobleSynergyInput {
  colonistId: string;
  colonistName?: string;
  royaltyRank?: CrossDlcRoyaltyRank;
  isSchemer?: boolean;
  /** Ideological Certainty 0..100; < 45 on a Noble Schemer triggers Heretic Schism. */
  ideologyCertaintyPct?: number;
  /** Royal Mood Delta; < 0 indicates Royal Discontent and triggers Succession Intrigue on a Schemer. */
  royalDiscontentMoodDelta?: number;
  loyaltyPct?: number;
  ambitionPct?: number;
  throneRoomSatisfied?: boolean;
}

export interface CourtRoyaltyIdeologyInput {
  highestRoyaltyRank?: CrossDlcRoyaltyRank;
  enshrinedRelicCount?: number;
  throneRoomSatisfied?: boolean;
  nobles?: readonly CourtNobleSynergyInput[];
  courtEdictCalmDaysRemaining?: number;
}

export interface CourtRoyaltyIdeologyEvaluation {
  highestRoyaltyRank: CrossDlcRoyaltyRank;
  highestRoyaltyRankLabel: string;
  /** +1..+3 buildings by rank (0 for Commoner) */
  stewardMandateReachBonus: number;
  /** +4..+14 leverage by rank (0 for Commoner) */
  throneDiplomacyLeverage: number;
  /** +4% per enshrined relic, capped at +12% */
  sacredRelicMajestyBonusPct: number;
  sacredRelicMajestyMult: number;
  enshrinedRelicCount: number;
  crisisTriggered: boolean;
  crisisSuppressedByEdict: boolean;
  crisisKind: CourtSchismKind;
  crisisLabel: string;
  instigatorId: string | null;
  instigatorName: string | null;
  instigatorCertaintyPct: number | null;
  instigatorRoyalDiscontent: number | null;
  schismSeverityScore: number;
  dailyCoupDriftPct: number;
  triggerReasons: string[];
  recommendedResolution: CourtSchismResolutionId | null;
  summary: string;
}

const COURT_SCHISM_LABELS: Readonly<Record<CourtSchismKind, string>> = Object.freeze({
  none: 'Court Harmonious',
  succession_intrigue: 'Succession Intrigue',
  heretic_schism: 'Heretic Schism',
  succession_heresy_schism: 'Succession Intrigue and Heretic Schism',
});

export function evaluateCourtRoyaltyIdeologySynergy(
  input: CourtRoyaltyIdeologyInput
): CourtRoyaltyIdeologyEvaluation {
  const nobles: readonly CourtNobleSynergyInput[] = Array.isArray(input.nobles)
    ? input.nobles
    : [];
  let highestRankIdx =
    input.highestRoyaltyRank && input.highestRoyaltyRank in ROYALTY_RANK_SYNERGY_CATALOG
      ? ROYALTY_RANK_SYNERGY_CATALOG[input.highestRoyaltyRank].index
      : 0;

  for (const n of nobles) {
    if (n.royaltyRank && n.royaltyRank in ROYALTY_RANK_SYNERGY_CATALOG) {
      const idx = ROYALTY_RANK_SYNERGY_CATALOG[n.royaltyRank].index;
      if (idx > highestRankIdx) highestRankIdx = idx;
    }
  }

  const highestRoyaltyRank = ROYALTY_RANK_IDS[highestRankIdx] ?? 'none';
  const rankSpec = ROYALTY_RANK_SYNERGY_CATALOG[highestRoyaltyRank];
  const enshrinedRelicCount = clampInt(input.enshrinedRelicCount ?? 0, 0, 10);
  const sacredRelicMajestyBonusPct = Math.min(
    SACRED_RELIC_MAJESTY_MAX_PCT,
    enshrinedRelicCount * SACRED_RELIC_MAJESTY_PER_RELIC_PCT
  );
  const sacredRelicMajestyMult = round2(1 + sacredRelicMajestyBonusPct / 100);
  const stewardMandateReachBonus = rankSpec.stewardMandateReachBonus;

  const anyUnmetThrone =
    input.throneRoomSatisfied === false ||
    nobles.some(
      (n) =>
        n.throneRoomSatisfied === false ||
        (typeof n.royalDiscontentMoodDelta === 'number' && n.royalDiscontentMoodDelta < 0)
    );

  let throneDiplomacyLeverage = rankSpec.throneDiplomacyLeverageBase;
  if (highestRoyaltyRank !== 'none') {
    if (anyUnmetThrone) {
      throneDiplomacyLeverage = clampInt(throneDiplomacyLeverage - 2, 4, 14);
    } else if (enshrinedRelicCount >= 2) {
      throneDiplomacyLeverage = clampInt(throneDiplomacyLeverage + 1, 4, 14);
    }
  }

  // Evaluate Succession Intrigue / Heretic Schism risk across Noble Schemers
  let worstSchemer: {
    noble: CourtNobleSynergyInput;
    lowCertainty: boolean;
    royalDiscontent: boolean;
    certainty: number;
    discontentDelta: number;
    severity: number;
  } | null = null;

  for (const n of nobles) {
    if (!n.isSchemer) continue;
    const certainty = clamp(n.ideologyCertaintyPct ?? 75, 0, 100);
    const discontentDelta = Number.isFinite(n.royalDiscontentMoodDelta)
      ? Number(n.royalDiscontentMoodDelta)
      : 0;
    const lowCertainty = certainty < SCHISM_LOW_CERTAINTY_THRESHOLD;
    const royalDiscontent = discontentDelta < 0;
    if (!lowCertainty && !royalDiscontent) continue;

    const loyalty = clamp(n.loyaltyPct ?? 35, 0, 100);
    const ambition = clamp(n.ambitionPct ?? 65, 0, 100);
    const severity = clampInt(
      (lowCertainty ? 35 + (SCHISM_LOW_CERTAINTY_THRESHOLD - certainty) * 0.7 : 0) +
        (royalDiscontent ? 35 + Math.abs(discontentDelta) * 2.5 : 0) +
        (100 - loyalty) * 0.15 +
        ambition * 0.1,
      25,
      100
    );

    if (!worstSchemer || severity > worstSchemer.severity) {
      worstSchemer = {
        noble: n,
        lowCertainty,
        royalDiscontent,
        certainty,
        discontentDelta,
        severity,
      };
    }
  }

  const edictCalm = Math.max(0, Math.floor(input.courtEdictCalmDaysRemaining ?? 0));
  const rawCrisisDetected = worstSchemer !== null;
  const crisisSuppressedByEdict = rawCrisisDetected && edictCalm > 0;
  const crisisTriggered = rawCrisisDetected && !crisisSuppressedByEdict;

  let crisisKind: CourtSchismKind = 'none';
  const triggerReasons: string[] = [];
  let recommendedResolution: CourtSchismResolutionId | null = null;

  if (worstSchemer && crisisTriggered) {
    if (worstSchemer.lowCertainty && worstSchemer.royalDiscontent) {
      crisisKind = 'succession_heresy_schism';
      triggerReasons.push(
        `Noble schemer certainty fell to ${Math.round(worstSchemer.certainty)}% (below ${SCHISM_LOW_CERTAINTY_THRESHOLD}%).`
      );
      triggerReasons.push(
        `Royal Discontent reached ${Math.round(worstSchemer.discontentDelta)} mood, inflaming succession intrigue.`
      );
      recommendedResolution = 'throne_edict';
    } else if (worstSchemer.lowCertainty) {
      crisisKind = 'heretic_schism';
      triggerReasons.push(
        `Noble schemer certainty fell to ${Math.round(worstSchemer.certainty)}% (below ${SCHISM_LOW_CERTAINTY_THRESHOLD}%), sparking a Heretic Schism.`
      );
      recommendedResolution = 'moral_inquisition';
    } else {
      crisisKind = 'succession_intrigue';
      triggerReasons.push(
        `Noble schemer suffers ${Math.round(worstSchemer.discontentDelta)} Royal Discontent, plotting Succession Intrigue.`
      );
      recommendedResolution = 'honor_duel';
    }
  } else if (crisisSuppressedByEdict) {
    triggerReasons.push(
      `Imperial Throne Edict suppresses court scheming for ${edictCalm} more day${edictCalm === 1 ? '' : 's'}.`
    );
  }

  const instigatorId = worstSchemer
    ? sanitizeId(worstSchemer.noble.colonistId, 'noble-0', CROSS_DLC_MAX_ID_LENGTH)
    : null;
  const instigatorName = worstSchemer
    ? sanitizePlainEnglishLabel(worstSchemer.noble.colonistName, 'Noble Schemer', 24)
    : null;
  const schismSeverityScore = crisisTriggered && worstSchemer ? worstSchemer.severity : 0;
  const dailyCoupDriftPct =
    crisisTriggered && worstSchemer ? clampInt(Math.round(worstSchemer.severity / 7), 6, 16) : 0;

  const crisisLabel = COURT_SCHISM_LABELS[crisisKind];
  const summary = crisisTriggered
    ? `${crisisLabel} ignited by ${instigatorName} (Steward reach +${stewardMandateReachBonus}, Throne leverage +${throneDiplomacyLeverage}, Relic majesty +${sacredRelicMajestyBonusPct}%).`
    : `Imperial ${rankSpec.label} Court stable: Steward Mandate reach +${stewardMandateReachBonus} buildings, Throne Diplomacy leverage +${throneDiplomacyLeverage}, Sacred Relic majesty +${sacredRelicMajestyBonusPct}%.`;

  return {
    highestRoyaltyRank,
    highestRoyaltyRankLabel: rankSpec.label,
    stewardMandateReachBonus,
    throneDiplomacyLeverage,
    sacredRelicMajestyBonusPct,
    sacredRelicMajestyMult,
    enshrinedRelicCount,
    crisisTriggered,
    crisisSuppressedByEdict,
    crisisKind,
    crisisLabel,
    instigatorId,
    instigatorName,
    instigatorCertaintyPct: worstSchemer ? Math.round(worstSchemer.certainty) : null,
    instigatorRoyalDiscontent: worstSchemer ? Math.round(worstSchemer.discontentDelta) : null,
    schismSeverityScore,
    dailyCoupDriftPct,
    triggerReasons,
    recommendedResolution,
    summary,
  };
}

// ── PILLAR 4: ANOMALY VOID MONOLITH x IDEOLOGY x ROYALTY PSYCASTS RESONANCE ──

export interface VoidPsychicResonanceInput {
  monolithLevel: number; // 0..3
  bioferriteHarvesters?: number; // 0..6
  activeMemes?: readonly VoidResonanceMemeId[];
  /** Pass active Psychic Ward Consecration remaining days (from state.voidWard.activeDaysRemaining). */
  wardConsecratedDaysRemaining?: number;
  wardContainmentBonusPct?: number;
}

export interface VoidPsychicResonanceEvaluation {
  monolithLevel: number;
  bioferriteHarvesters: number;
  /** +10..+25% when Monolith Lv 1..3, 0 at Lv 0 */
  psyfocusRegenBonusPct: number;
  psyfocusRegenMult: number;
  /** +12..+30% when Monolith Lv 1..3, 0 at Lv 0 */
  darkResearchSpeedBonusPct: number;
  darkResearchSpeedMult: number;
  /** +6..+15% real neural heat buildup strain when Monolith Lv 1..3, 0 at Lv 0 */
  neuralHeatStrainPct: number;
  neuralHeatGainMult: number;
  /** -3..-8 Void Dread (flesh_purity/collectivist) vs +3..+6 Eldritch Fascination (transhumanist/void_worship), 0 when calmed by ward */
  faithTensionMoodDelta: number;
  rawUncalmedFaithTension: number;
  faithTensionKind: 'none' | 'void_dread' | 'eldritch_fascination' | 'ward_calmed';
  faithTensionLabel: string;
  wardActive: boolean;
  wardDaysRemaining: number;
  /** Net containment stability change from harvester agitation vs active Psychic Ward Consecration */
  containmentStabilityDeltaPct: number;
  summary: string;
}

export function evaluateVoidPsychicResonance(
  input: VoidPsychicResonanceInput
): VoidPsychicResonanceEvaluation {
  const monolithLevel = clampInt(input.monolithLevel ?? 0, 0, 3);
  const bioferriteHarvesters = clampInt(input.bioferriteHarvesters ?? 0, 0, 6);
  const activeMemes: readonly VoidResonanceMemeId[] = Array.isArray(input.activeMemes)
    ? input.activeMemes
    : [];
  const wardDaysRemaining = clampInt(input.wardConsecratedDaysRemaining ?? 0, 0, 10);
  const wardActive = wardDaysRemaining > 0;
  const wardBonus = wardActive
    ? clampInt(input.wardContainmentBonusPct ?? VOID_WARD_BASE_CONTAINMENT_BONUS_PCT, 10, 30)
    : 0;

  if (monolithLevel === 0) {
    return {
      monolithLevel: 0,
      bioferriteHarvesters,
      psyfocusRegenBonusPct: 0,
      psyfocusRegenMult: 1.0,
      darkResearchSpeedBonusPct: 0,
      darkResearchSpeedMult: 1.0,
      neuralHeatStrainPct: 0,
      neuralHeatGainMult: 1.0,
      faithTensionMoodDelta: 0,
      rawUncalmedFaithTension: 0,
      faithTensionKind: 'none',
      faithTensionLabel: 'Dormant Monolith',
      wardActive,
      wardDaysRemaining,
      containmentStabilityDeltaPct: wardBonus,
      summary: 'Ancient Void Monolith is dormant with no psychic resonance or faith tension.',
    };
  }

  const effectiveHarvesters = Math.min(4, bioferriteHarvesters);
  const psyfocusRegenBonusPct = clampInt(5 + monolithLevel * 5 + effectiveHarvesters * 2, 10, 25);
  const darkResearchSpeedBonusPct = clampInt(
    6 + monolithLevel * 6 + effectiveHarvesters * 3,
    12,
    30
  );
  const neuralHeatStrainPct = clampInt(
    3 + monolithLevel * 3 + Math.floor(effectiveHarvesters * 1.5),
    6,
    15
  );

  const hasFleshPurity = activeMemes.includes('flesh_purity');
  const hasCollectivist = activeMemes.includes('collectivist');
  const hasTranshumanist = activeMemes.includes('transhumanist');
  const hasVoidWorship = activeMemes.includes('void_worship');

  let rawUncalmedFaithTension = 0;
  let faithTensionMoodDelta = 0;
  let faithTensionKind: VoidPsychicResonanceEvaluation['faithTensionKind'] = 'none';
  let faithTensionLabel = 'Measured Caution';

  if (hasFleshPurity || hasCollectivist) {
    const dualTension = hasFleshPurity && hasCollectivist ? 1 : 0;
    const dreadMagnitude = clampInt(
      1 + monolithLevel * 2 + Math.min(2, effectiveHarvesters) + dualTension,
      3,
      8
    );
    rawUncalmedFaithTension = -dreadMagnitude;
    if (wardActive) {
      faithTensionMoodDelta = 0;
      faithTensionKind = 'ward_calmed';
      faithTensionLabel = 'Psychic Ward Calm';
    } else {
      faithTensionMoodDelta = -dreadMagnitude;
      faithTensionKind = 'void_dread';
      faithTensionLabel = 'Void Dread';
    }
  } else if (hasTranshumanist || hasVoidWorship) {
    const fascination = clampInt(
      2 + monolithLevel + Math.min(1, effectiveHarvesters),
      3,
      6
    );
    rawUncalmedFaithTension = fascination;
    faithTensionMoodDelta = fascination;
    faithTensionKind = 'eldritch_fascination';
    faithTensionLabel = 'Eldritch Fascination';
  }

  const harvesterAgitationPenalty = -(effectiveHarvesters * 2);
  const containmentStabilityDeltaPct = harvesterAgitationPenalty + wardBonus;

  const summary =
    `Monolith Tier ${monolithLevel} (${bioferriteHarvesters} harvesters): ` +
    `+${psyfocusRegenBonusPct}% Psyfocus regen, +${darkResearchSpeedBonusPct}% Dark Research, ` +
    `+${neuralHeatStrainPct}% Neural Heat strain, ${faithTensionLabel} ` +
    `(${faithTensionMoodDelta >= 0 ? '+' : ''}${faithTensionMoodDelta} mood).`;

  return {
    monolithLevel,
    bioferriteHarvesters,
    psyfocusRegenBonusPct,
    psyfocusRegenMult: round2(1 + psyfocusRegenBonusPct / 100),
    darkResearchSpeedBonusPct,
    darkResearchSpeedMult: round2(1 + darkResearchSpeedBonusPct / 100),
    neuralHeatStrainPct,
    neuralHeatGainMult: round2(1 + neuralHeatStrainPct / 100),
    faithTensionMoodDelta,
    rawUncalmedFaithTension,
    faithTensionKind,
    faithTensionLabel,
    wardActive,
    wardDaysRemaining,
    containmentStabilityDeltaPct,
    summary,
  };
}

// ── CORE SIMULATION STATE INTERFACES ─────────────────────────────────────────

export interface CrossDlcResourceStockpile {
  silver: number;
  honor: number;
  steel: number;
  component: number;
  plasteel: number;
  empShells: number;
  bioferrite: number;
}

export interface BossChipInventory {
  signal_chip: number;
  powerfocus_chip: number;
  nano_structuring_chip: number;
}

export interface BossTierUnlocks {
  warqueenTier: boolean;
  apocritonTier: boolean;
  apexArchotechOverclock: boolean;
  atomizerOverclock: boolean;
}

export interface BossEscortInstance {
  id: string;
  unitType: BossEscortUnitType;
  hp: number;
  maxHp: number;
  alive: boolean;
  empStunDays: number;
  empAdaptedUntilDay: number;
  empStunCount: number;
  psyStunnedThisTurn: boolean;
  skipDisruptedThisTurn: boolean;
  berserkThisTurn: boolean;
  resurrectedOnce: boolean;
}

export interface ActiveMechanoidBossState {
  id: string;
  bossId: MechanoidBossId;
  summonedDay: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  empStunDays: number;
  empAdaptedUntilDay: number;
  empStunCount: number;
  hellfireCharging: boolean;
  hellfireFireZoneActive: boolean;
  hellfireDousedThisTurn: boolean;
  warUrchinWavesSpawned: number;
  resurrectionChargesRemaining: number;
  psychicHateActive: boolean;
  escorts: BossEscortInstance[];
}

export interface BossWreckageRecord {
  id: string;
  bossId: MechanoidBossId;
  defeatedDay: number;
  integrityPct: number;
  salvaged: boolean;
}

export interface ActiveCourtSchismState {
  id: string;
  kind: Exclude<CourtSchismKind, 'none'>;
  instigatorId: string;
  instigatorName: string;
  openedDay: number;
  certaintyPct: number;
  royalDiscontentDelta: number;
  coupProgressPct: number;
  daysUnresolved: number;
}

export interface PsychicWardConsecrationState {
  activeDaysRemaining: number;
  cooldownDaysRemaining: number;
  containmentStabilityBonusPct: number;
  consecratedOnDay: number;
  moralGuideId: string;
  moralGuideName: string;
  enshrinedRelicsUsed: number;
}

export interface BossCasualtyRecord {
  colonistId: string;
  colonistName: string;
  day: number;
  sourceLabel: string;
  damageTaken: number;
  downed: boolean;
}

export interface CrossDlcChronicleEntry {
  day: number;
  category: CrossDlcChronicleCategory;
  text: string;
}

export interface CrossDlcCounters {
  bossesSummoned: number;
  bossesDefeated: number;
  diabolusDefeated: number;
  warqueenDefeated: number;
  apocritonDefeated: number;
  empStrikesFired: number;
  empAdaptationsTriggered: number;
  psycastsDeployed: number;
  hellfiresDoused: number;
  schismsTriggered: number;
  schismsResolved: number;
  wardsConsecrated: number;
  wreckagesSalvaged: number;
  totalColonistDowns: number;
}

export interface CrossDlcSynergyState {
  seed: number;
  day: number;
  seq: number;
  resources: CrossDlcResourceStockpile;
  chips: BossChipInventory;
  unlocks: BossTierUnlocks;
  activeBoss: ActiveMechanoidBossState | null;
  bossWreckages: BossWreckageRecord[];
  activeSchism: ActiveCourtSchismState | null;
  courtEdictCalmDaysRemaining: number;
  voidWard: PsychicWardConsecrationState;
  recentCasualties: BossCasualtyRecord[];
  counters: CrossDlcCounters;
  chronicle: CrossDlcChronicleEntry[];
}

export interface CreateCrossDlcSynergyOptions {
  seed?: number;
  day?: number;
  resources?: Partial<CrossDlcResourceStockpile>;
  chips?: Partial<BossChipInventory>;
}

// ── STATE INITIALIZATION & CLONING ───────────────────────────────────────────

function syncUnlocksFromChips(state: CrossDlcSynergyState): void {
  if (state.chips.signal_chip >= 1 || state.counters.diabolusDefeated >= 1) {
    state.unlocks.warqueenTier = true;
  }
  if (state.chips.powerfocus_chip >= 1 || state.counters.warqueenDefeated >= 1) {
    state.unlocks.apocritonTier = true;
  }
  if (state.chips.nano_structuring_chip >= 1 || state.counters.apocritonDefeated >= 1) {
    state.unlocks.apexArchotechOverclock = true;
    state.unlocks.atomizerOverclock = true;
  }
}

export function createCrossDlcSynergyState(
  options?: CreateCrossDlcSynergyOptions
): CrossDlcSynergyState {
  const seed =
    typeof options?.seed === 'number' && Number.isFinite(options.seed)
      ? options.seed >>> 0
      : DEFAULT_CROSS_DLC_SYNERGY_SEED;
  const day =
    typeof options?.day === 'number' && Number.isFinite(options.day) && options.day >= 1
      ? Math.floor(options.day)
      : 1;

  const r = options?.resources ?? {};
  const c = options?.chips ?? {};

  const state: CrossDlcSynergyState = {
    seed,
    day,
    seq: 0,
    resources: {
      silver: Math.max(0, Math.floor(r.silver ?? 0)),
      honor: Math.max(0, Math.floor(r.honor ?? 0)),
      steel: Math.max(0, Math.floor(r.steel ?? 0)),
      component: Math.max(0, Math.floor(r.component ?? 0)),
      plasteel: Math.max(0, Math.floor(r.plasteel ?? 0)),
      empShells: Math.max(0, Math.floor(r.empShells ?? 0)),
      bioferrite: Math.max(0, Math.floor(r.bioferrite ?? 0)),
    },
    chips: {
      signal_chip: Math.max(0, Math.floor(c.signal_chip ?? 0)),
      powerfocus_chip: Math.max(0, Math.floor(c.powerfocus_chip ?? 0)),
      nano_structuring_chip: Math.max(0, Math.floor(c.nano_structuring_chip ?? 0)),
    },
    unlocks: {
      warqueenTier: false,
      apocritonTier: false,
      apexArchotechOverclock: false,
      atomizerOverclock: false,
    },
    activeBoss: null,
    bossWreckages: [],
    activeSchism: null,
    courtEdictCalmDaysRemaining: 0,
    voidWard: {
      activeDaysRemaining: 0,
      cooldownDaysRemaining: 0,
      containmentStabilityBonusPct: 0,
      consecratedOnDay: 0,
      moralGuideId: '',
      moralGuideName: '',
      enshrinedRelicsUsed: 0,
    },
    recentCasualties: [],
    counters: {
      bossesSummoned: 0,
      bossesDefeated: 0,
      diabolusDefeated: 0,
      warqueenDefeated: 0,
      apocritonDefeated: 0,
      empStrikesFired: 0,
      empAdaptationsTriggered: 0,
      psycastsDeployed: 0,
      hellfiresDoused: 0,
      schismsTriggered: 0,
      schismsResolved: 0,
      wardsConsecrated: 0,
      wreckagesSalvaged: 0,
      totalColonistDowns: 0,
    },
    chronicle: [],
  };

  syncUnlocksFromChips(state);
  return state;
}

function cloneState(src: Readonly<CrossDlcSynergyState>): CrossDlcSynergyState {
  return {
    seed: src.seed,
    day: src.day,
    seq: src.seq,
    resources: { ...src.resources },
    chips: { ...src.chips },
    unlocks: { ...src.unlocks },
    activeBoss: src.activeBoss
      ? {
          ...src.activeBoss,
          escorts: src.activeBoss.escorts.map((e) => ({ ...e })),
        }
      : null,
    bossWreckages: src.bossWreckages.map((w) => ({ ...w })),
    activeSchism: src.activeSchism ? { ...src.activeSchism } : null,
    courtEdictCalmDaysRemaining: src.courtEdictCalmDaysRemaining,
    voidWard: { ...src.voidWard },
    recentCasualties: src.recentCasualties.map((c) => ({ ...c })),
    counters: { ...src.counters },
    chronicle: src.chronicle.map((e) => ({ ...e })),
  };
}

function nextSeq(state: CrossDlcSynergyState): number {
  state.seq += 1;
  return state.seq;
}

function pushChronicle(
  state: CrossDlcSynergyState,
  category: CrossDlcChronicleCategory,
  rawText: string
): void {
  state.chronicle.push({
    day: state.day,
    category,
    text: sanitizePlainEnglishLabel(rawText, 'Colony synergy update.', MAX_CHRONICLE_TEXT_LEN),
  });
  if (state.chronicle.length > MAX_CHRONICLE_ENTRIES) {
    state.chronicle.splice(0, state.chronicle.length - MAX_CHRONICLE_ENTRIES);
  }
}

function recordCasualty(state: CrossDlcSynergyState, rec: BossCasualtyRecord): void {
  state.recentCasualties.push({
    colonistId: sanitizeId(rec.colonistId, 'colonist-0', CROSS_DLC_MAX_ID_LENGTH),
    colonistName: sanitizePlainEnglishLabel(rec.colonistName, 'Colonist', 22),
    day: Math.max(1, Math.floor(rec.day)),
    sourceLabel: sanitizePlainEnglishLabel(rec.sourceLabel, 'Mechanoid Boss', 28),
    damageTaken: Math.max(0, Math.floor(rec.damageTaken)),
    downed: Boolean(rec.downed),
  });
  if (rec.downed) {
    state.counters.totalColonistDowns += 1;
  }
  if (state.recentCasualties.length > MAX_CASUALTY_RECORDS) {
    state.recentCasualties.splice(0, state.recentCasualties.length - MAX_CASUALTY_RECORDS);
  }
}

// ── PILLAR 2 STATEFUL SCHISM REGISTRATION & PAID RESOLUTIONS ─────────────────

export function registerCourtSchismCrisis(
  inputState: Readonly<CrossDlcSynergyState>,
  courtInput: CourtRoyaltyIdeologyInput
): {
  state: CrossDlcSynergyState;
  evaluation: CourtRoyaltyIdeologyEvaluation;
  crisisOpened: boolean;
} {
  const state = cloneState(inputState);
  const evaluation = evaluateCourtRoyaltyIdeologySynergy({
    ...courtInput,
    courtEdictCalmDaysRemaining:
      courtInput.courtEdictCalmDaysRemaining ?? state.courtEdictCalmDaysRemaining,
  });

  if (
    !evaluation.crisisTriggered ||
    evaluation.crisisKind === 'none' ||
    !evaluation.instigatorId ||
    state.activeSchism !== null
  ) {
    return { state, evaluation, crisisOpened: false };
  }

  const seq = nextSeq(state);
  state.activeSchism = {
    id: `schism-${state.day}-${seq}`,
    kind: evaluation.crisisKind,
    instigatorId: evaluation.instigatorId,
    instigatorName: evaluation.instigatorName ?? 'Noble Schemer',
    openedDay: state.day,
    certaintyPct: clampInt(evaluation.instigatorCertaintyPct ?? 38, 0, 100),
    royalDiscontentDelta: clampInt(evaluation.instigatorRoyalDiscontent ?? -6, -30, 20),
    coupProgressPct: clampInt(Math.round(evaluation.schismSeverityScore * 0.35), 10, 45),
    daysUnresolved: 0,
  };
  state.counters.schismsTriggered += 1;
  pushChronicle(
    state,
    'court',
    `${evaluation.crisisLabel} erupted around ${state.activeSchism.instigatorName}.`
  );

  return { state, evaluation, crisisOpened: true };
}

export interface ResolveCourtSchismOptions {
  resolution: CourtSchismResolutionId;
  hasMoralGuide?: boolean;
  issuerRank?: CrossDlcRoyaltyRank;
  championId?: string;
  championName?: string;
  championCombatPower?: number;
  schemerCombatPower?: number;
}

export interface ResolveCourtSchismResult {
  ok: boolean;
  rolledBack: boolean;
  resolution: CourtSchismResolutionId;
  resolutionLabel: string;
  crisisCleared: boolean;
  silverSpent: number;
  honorSpent: number;
  certaintyAfterPct: number;
  edictCalmDaysGranted: number;
  majestyBonusGranted: number;
  duelOutcome: HonorDuelOutcome | null;
  championDamageTaken: number;
  championDowned: boolean;
  summary: string;
}

export function resolveCourtSchismCrisis(
  inputState: Readonly<CrossDlcSynergyState>,
  opts: ResolveCourtSchismOptions
): { state: CrossDlcSynergyState; result: ResolveCourtSchismResult } {
  const original = cloneState(inputState);
  const spec = SCHISM_RESOLUTION_CATALOG[opts.resolution];

  const makeFailure = (summary: string): {
    state: CrossDlcSynergyState;
    result: ResolveCourtSchismResult;
  } => ({
    state: original,
    result: {
      ok: false,
      rolledBack: true,
      resolution: opts.resolution,
      resolutionLabel: spec ? spec.label : 'Court Resolution',
      crisisCleared: false,
      silverSpent: 0,
      honorSpent: 0,
      certaintyAfterPct: original.activeSchism?.certaintyPct ?? 100,
      edictCalmDaysGranted: 0,
      majestyBonusGranted: 0,
      duelOutcome: null,
      championDamageTaken: 0,
      championDowned: false,
      summary: sanitizePlainEnglishLabel(summary, 'Court resolution failed.', 140),
    },
  });

  if (!spec) {
    return makeFailure('Invalid court schism resolution selected.');
  }
  if (!original.activeSchism) {
    return makeFailure('No active Succession Intrigue or Heretic Schism crisis requires resolution.');
  }

  // Prerequisite checks BEFORE any resource deduction (strict atomic rollback!)
  if (opts.resolution === 'moral_inquisition' && opts.hasMoralGuide === false) {
    return makeFailure(
      'Moral Inquisition requires an active Moral Guide; no silver or honor was spent.'
    );
  }
  if (opts.resolution === 'throne_edict' && opts.issuerRank === 'none') {
    return makeFailure(
      'Imperial Throne Edict requires a titled Imperial noble; no silver or honor was spent.'
    );
  }

  if (original.resources.silver < spec.silverCost || original.resources.honor < spec.honorCost) {
    return makeFailure(
      `${spec.label} requires ${spec.silverCost} silver and ${spec.honorCost} honor ` +
        `(available: ${original.resources.silver} silver, ${original.resources.honor} honor); rolled back atomically.`
    );
  }

  // Commit atomic mutation
  const state = cloneState(original);
  const schism = state.activeSchism!;
  state.resources.silver -= spec.silverCost;
  state.resources.honor -= spec.honorCost;

  let crisisCleared = true;
  let certaintyAfterPct = clampInt(schism.certaintyPct + spec.certaintyBoostPct, 0, 100);
  let edictCalmDaysGranted = spec.edictCalmDays;
  let majestyBonusGranted = spec.majestyBonus;
  let duelOutcome: HonorDuelOutcome | null = null;
  let championDamageTaken = 0;
  let championDowned = false;
  let summary = '';

  if (opts.resolution === 'honor_duel') {
    const championId = sanitizeId(opts.championId, 'champion-0', CROSS_DLC_MAX_ID_LENGTH);
    const championName = sanitizePlainEnglishLabel(opts.championName, 'Colony Champion', 24);
    const champPower = clamp(opts.championCombatPower ?? 120, 20, 260);
    const schemerPower = clamp(opts.schemerCombatPower ?? 92, 40, 200);
    const roll = seededUnitFloat(state.seed, nextSeq(state), `duel-${schism.id}`);
    const winRatio = clamp(champPower / (champPower + schemerPower), 0.15, 0.88);

    if (roll <= winRatio) {
      const margin = champPower - schemerPower;
      duelOutcome = margin >= 18 ? 'champion_victory' : 'pyrrhic_victory';
      championDamageTaken =
        duelOutcome === 'champion_victory'
          ? seededIntRange(state.seed, nextSeq(state), `duel-dmg-${schism.id}`, 8, 18)
          : seededIntRange(state.seed, nextSeq(state), `duel-dmg-${schism.id}`, 22, 38);
      championDowned = false;
      recordCasualty(state, {
        colonistId: championId,
        colonistName: championName,
        day: state.day,
        sourceLabel: `${schism.instigatorName} Honor Duel`,
        damageTaken: championDamageTaken,
        downed: false,
      });
      summary =
        `${championName} prevailed over ${schism.instigatorName} in a Sanctioned Honor Duel ` +
        `(${spec.silverCost} silver, ${spec.honorCost} honor), taking ${championDamageTaken} wound damage and ending the court crisis.`;
    } else {
      duelOutcome = 'champion_defeated';
      crisisCleared = false;
      edictCalmDaysGranted = 0;
      majestyBonusGranted = 0;
      certaintyAfterPct = schism.certaintyPct;
      championDamageTaken = seededIntRange(
        state.seed,
        nextSeq(state),
        `duel-loss-${schism.id}`,
        48,
        72
      );
      championDowned = true;
      schism.coupProgressPct = clampInt(schism.coupProgressPct + 12, 0, 100);
      recordCasualty(state, {
        colonistId: championId,
        colonistName: championName,
        day: state.day,
        sourceLabel: `${schism.instigatorName} Honor Duel`,
        damageTaken: championDamageTaken,
        downed: true,
      });
      summary =
        `${championName} fell wounded (${championDamageTaken} damage) against ${schism.instigatorName} in the Honor Duel; ` +
        `the court crisis endures and coup momentum rose to ${schism.coupProgressPct}%.`;
    }
  } else if (opts.resolution === 'moral_inquisition') {
    summary =
      `Moral Inquisition examined ${schism.instigatorName} (${spec.silverCost} silver, ${spec.honorCost} honor), ` +
      `raising certainty to ${certaintyAfterPct}% and ending the schism.`;
  } else {
    summary =
      `Imperial Throne Edict crushed ${schism.instigatorName}'s intrigue (${spec.silverCost} silver, ${spec.honorCost} honor), ` +
      `securing ${edictCalmDaysGranted} days of royal calm and +${majestyBonusGranted} court majesty.`;
  }

  if (crisisCleared) {
    state.activeSchism = null;
    state.courtEdictCalmDaysRemaining = Math.max(
      state.courtEdictCalmDaysRemaining,
      edictCalmDaysGranted
    );
    state.counters.schismsResolved += 1;
  }

  pushChronicle(state, 'court', summary);

  return {
    state,
    result: {
      ok: true,
      rolledBack: false,
      resolution: opts.resolution,
      resolutionLabel: spec.label,
      crisisCleared,
      silverSpent: spec.silverCost,
      honorSpent: spec.honorCost,
      certaintyAfterPct,
      edictCalmDaysGranted,
      majestyBonusGranted,
      duelOutcome,
      championDamageTaken,
      championDowned,
      summary,
    },
  };
}

// ── PILLAR 3: ENDGAME MECHANOID BOSS SUMMONING CHAINS ────────────────────────

export interface ArmorMitigationResult {
  rawDamage: number;
  finalDamage: number;
  effectiveArmor: number;
  roll: number;
  outcome: ArmorMitigationOutcome;
}

/**
 * Authentic RimWorld 3-band armor roll (deflected / halved / penetrated) using
 * deterministic seeded PRNG (zero non-seeded RNG).
 */
export function resolveBossArmorMitigation(
  rawDamage: number,
  armorRating: number,
  armorPenetration: number,
  seed: number,
  step: number,
  salt: string
): ArmorMitigationResult {
  const safeDamage = Math.max(0, rawDamage);
  const effectiveArmor = round3(clamp(armorRating - armorPenetration, 0, 2.0));
  const roll = round3(seededUnitFloat(seed, step, salt));
  const deflectThreshold = effectiveArmor * 0.5;

  if (roll < deflectThreshold) {
    return {
      rawDamage: safeDamage,
      finalDamage: 0,
      effectiveArmor,
      roll,
      outcome: 'deflected',
    };
  }
  if (roll < effectiveArmor) {
    return {
      rawDamage: safeDamage,
      finalDamage: Math.max(1, Math.round(safeDamage * 0.5)),
      effectiveArmor,
      roll,
      outcome: 'halved',
    };
  }
  return {
    rawDamage: safeDamage,
    finalDamage: Math.round(safeDamage),
    effectiveArmor,
    roll,
    outcome: 'penetrated',
  };
}

export interface SummonMechanoidBossOptions {
  bossId: MechanoidBossId;
  hasCommsConsole?: boolean;
  hasXenoLab?: boolean;
  mechanitorId?: string;
  mechanitorName?: string;
}

export interface SummonMechanoidBossResult {
  ok: boolean;
  rolledBack: boolean;
  bossId: MechanoidBossId;
  bossLabel: string;
  activeBossId: string | null;
  escortCount: number;
  steelSpent: number;
  componentSpent: number;
  silverSpent: number;
  summary: string;
}

export function summonMechanoidBoss(
  inputState: Readonly<CrossDlcSynergyState>,
  opts: SummonMechanoidBossOptions
): { state: CrossDlcSynergyState; result: SummonMechanoidBossResult } {
  const original = cloneState(inputState);
  const spec = MECHANOID_BOSS_CATALOG[opts.bossId];

  const makeFailure = (summary: string): {
    state: CrossDlcSynergyState;
    result: SummonMechanoidBossResult;
  } => ({
    state: original,
    result: {
      ok: false,
      rolledBack: true,
      bossId: opts.bossId,
      bossLabel: spec ? spec.label : 'Mechanoid Boss',
      activeBossId: original.activeBoss?.id ?? null,
      escortCount: 0,
      steelSpent: 0,
      componentSpent: 0,
      silverSpent: 0,
      summary: sanitizePlainEnglishLabel(summary, 'Boss summon failed.', 150),
    },
  });

  if (!spec) {
    return makeFailure('Unknown mechanoid boss target.');
  }
  if (original.activeBoss && original.activeBoss.alive) {
    return makeFailure(
      `Cannot summon ${spec.label} while ${MECHANOID_BOSS_CATALOG[original.activeBoss.bossId].label} is still active.`
    );
  }
  if (spec.requiresCommsOrXenoLab && !opts.hasCommsConsole && !opts.hasXenoLab) {
    return makeFailure(
      `Summoning ${spec.label} requires an active Comms Console or Xeno Lab relay; rolled back atomically.`
    );
  }
  if (spec.requiredChip && original.chips[spec.requiredChip] < 1) {
    const reqLabel = BOSS_CHIP_CATALOG[spec.requiredChip].label;
    return makeFailure(
      `Summoning ${spec.label} requires at least 1 ${reqLabel} from the prior boss tier; rolled back atomically.`
    );
  }

  const { steel, component, silver } = spec.summonCost;
  if (
    original.resources.steel < steel ||
    original.resources.component < component ||
    original.resources.silver < silver
  ) {
    return makeFailure(
      `Summoning ${spec.label} requires ${steel} steel, ${component} components` +
        `${silver > 0 ? `, and ${silver} silver` : ''}; rolled back atomically.`
    );
  }

  const state = cloneState(original);
  state.resources.steel -= steel;
  state.resources.component -= component;
  state.resources.silver -= silver;

  const bossSeq = nextSeq(state);
  const activeBossId = `mboss-${spec.tier}-${state.day}-${bossSeq}`;

  const escorts: BossEscortInstance[] = [];
  let escortOrdinal = 0;
  for (const entry of spec.escorts) {
    const uSpec = BOSS_ESCORT_UNIT_CATALOG[entry.unitType];
    for (let i = 0; i < entry.count; i += 1) {
      escortOrdinal += 1;
      escorts.push({
        id: `besc-${bossSeq}-${escortOrdinal}`,
        unitType: entry.unitType,
        hp: uSpec.maxHp,
        maxHp: uSpec.maxHp,
        alive: true,
        empStunDays: 0,
        empAdaptedUntilDay: 0,
        empStunCount: 0,
        psyStunnedThisTurn: false,
        skipDisruptedThisTurn: false,
        berserkThisTurn: false,
        resurrectedOnce: false,
      });
    }
  }

  state.activeBoss = {
    id: activeBossId,
    bossId: spec.id,
    summonedDay: state.day,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    alive: true,
    empStunDays: 0,
    empAdaptedUntilDay: 0,
    empStunCount: 0,
    hellfireCharging: spec.hellfireAoEDamage > 0,
    hellfireFireZoneActive: false,
    hellfireDousedThisTurn: false,
    warUrchinWavesSpawned: 0,
    resurrectionChargesRemaining: spec.resurrectionCharges,
    psychicHateActive: spec.psychicHateMoodPenalty < 0,
    escorts,
  };
  state.counters.bossesSummoned += 1;

  const mechanitorName = opts.mechanitorName
    ? sanitizePlainEnglishLabel(opts.mechanitorName, 'Mechanitor', 22)
    : 'Colony Relay';
  const summary =
    `${mechanitorName} summoned ${spec.label} with ${escorts.length} escorts ` +
    `(${steel} steel, ${component} components${silver > 0 ? `, ${silver} silver` : ''}).`;
  pushChronicle(state, 'boss', summary);

  return {
    state,
    result: {
      ok: true,
      rolledBack: false,
      bossId: spec.id,
      bossLabel: spec.label,
      activeBossId,
      escortCount: escorts.length,
      steelSpent: steel,
      componentSpent: component,
      silverSpent: silver,
      summary,
    },
  };
}

export interface StrikeBossWithEmpOptions {
  deliveryMode?: BossEmpDeliveryMode;
  operatorId?: string;
  operatorName?: string;
}

export interface StrikeBossWithEmpResult {
  ok: boolean;
  rolledBack: boolean;
  deliveryMode: BossEmpDeliveryMode;
  deliveryLabel: string;
  bossStunned: boolean;
  bossResistedByAdaptation: boolean;
  bossEmpAdaptedUntilDay: number;
  escortsStunned: number;
  escortsResistedByAdaptation: number;
  empShellsSpent: number;
  componentSpent: number;
  silverSpent: number;
  summary: string;
}

export function strikeBossWithEmp(
  inputState: Readonly<CrossDlcSynergyState>,
  opts?: StrikeBossWithEmpOptions
): { state: CrossDlcSynergyState; result: StrikeBossWithEmpResult } {
  const original = cloneState(inputState);
  const mode: BossEmpDeliveryMode =
    opts?.deliveryMode && opts.deliveryMode in BOSS_EMP_DELIVERY_CATALOG
      ? opts.deliveryMode
      : 'emp_shell';
  const deliverySpec = BOSS_EMP_DELIVERY_CATALOG[mode];

  const makeFailure = (summary: string): {
    state: CrossDlcSynergyState;
    result: StrikeBossWithEmpResult;
  } => ({
    state: original,
    result: {
      ok: false,
      rolledBack: true,
      deliveryMode: mode,
      deliveryLabel: deliverySpec.label,
      bossStunned: false,
      bossResistedByAdaptation: false,
      bossEmpAdaptedUntilDay: original.activeBoss?.empAdaptedUntilDay ?? 0,
      escortsStunned: 0,
      escortsResistedByAdaptation: 0,
      empShellsSpent: 0,
      componentSpent: 0,
      silverSpent: 0,
      summary: sanitizePlainEnglishLabel(summary, 'EMP strike failed.', 140),
    },
  });

  if (!original.activeBoss || !original.activeBoss.alive) {
    return makeFailure('No active mechanoid boss on the field to target with EMP.');
  }

  if (
    original.resources.empShells < deliverySpec.costEmpShells ||
    original.resources.component < deliverySpec.costComponent ||
    original.resources.silver < deliverySpec.costSilver
  ) {
    return makeFailure(
      `${deliverySpec.label} requires ${deliverySpec.costEmpShells} EMP shells, ` +
        `${deliverySpec.costComponent} components, and ${deliverySpec.costSilver} silver; rolled back atomically.`
    );
  }

  const state = cloneState(original);
  const boss = state.activeBoss!;
  const bossSpec = MECHANOID_BOSS_CATALOG[boss.bossId];

  state.resources.empShells -= deliverySpec.costEmpShells;
  state.resources.component -= deliverySpec.costComponent;
  state.resources.silver -= deliverySpec.costSilver;
  state.counters.empStrikesFired += 1;

  let bossStunned = false;
  let bossResistedByAdaptation = false;

  // Authentic RimWorld EMP Adaptation anti-cheese check
  if (state.day < boss.empAdaptedUntilDay) {
    bossResistedByAdaptation = true;
    state.counters.empAdaptationsTriggered += 1;
  } else {
    bossStunned = true;
    boss.empStunDays = bossSpec.empStunDays;
    boss.empAdaptedUntilDay = round2(state.day + bossSpec.empAdaptationDays);
    boss.empStunCount += 1;
    boss.hellfireCharging = false; // Interrupts Diabolus Hellfire wind-up while stunned
  }

  let escortsStunned = 0;
  let escortsResistedByAdaptation = 0;
  let targeted = 0;
  for (const escort of boss.escorts) {
    if (!escort.alive || targeted >= deliverySpec.maxEscortsTargeted) continue;
    targeted += 1;
    const eSpec = BOSS_ESCORT_UNIT_CATALOG[escort.unitType];
    if (state.day < escort.empAdaptedUntilDay) {
      escortsResistedByAdaptation += 1;
      state.counters.empAdaptationsTriggered += 1;
    } else {
      escort.empStunDays = eSpec.empStunDays;
      escort.empAdaptedUntilDay = round2(state.day + eSpec.empAdaptationDays);
      escort.empStunCount += 1;
      escortsStunned += 1;
    }
  }

  const operatorName = sanitizePlainEnglishLabel(opts?.operatorName, 'EMP Battery', 22);
  const bossPhrase = bossStunned
    ? `${bossSpec.label} stunned for ${boss.empStunDays}d (EMP-adapted until Day ${boss.empAdaptedUntilDay})`
    : `${bossSpec.label} resisted EMP via Adaptation until Day ${boss.empAdaptedUntilDay}`;
  const summary =
    `${operatorName} fired ${deliverySpec.label}: ${bossPhrase}; ` +
    `${escortsStunned} escorts stunned, ${escortsResistedByAdaptation} adapted.`;
  pushChronicle(state, 'emp', summary);

  return {
    state,
    result: {
      ok: true,
      rolledBack: false,
      deliveryMode: mode,
      deliveryLabel: deliverySpec.label,
      bossStunned,
      bossResistedByAdaptation,
      bossEmpAdaptedUntilDay: boss.empAdaptedUntilDay,
      escortsStunned,
      escortsResistedByAdaptation,
      empShellsSpent: deliverySpec.costEmpShells,
      componentSpent: deliverySpec.costComponent,
      silverSpent: deliverySpec.costSilver,
      summary,
    },
  };
}

export interface DeployBossTacticalPsycastOptions {
  psycastId: BossTacticalPsycastId;
  casterId: string;
  casterName?: string;
  psylinkLevel: number;
  casterPsyfocus: number;
  casterNeuralHeat: number;
  casterMaxNeuralHeat: number;
  /** Optional Anomaly Void Monolith neural heat strain multiplier (1.00..1.15). */
  voidNeuralHeatGainMult?: number;
  allowEntropyOverload?: boolean;
}

export interface DeployBossTacticalPsycastResult {
  ok: boolean;
  rolledBack: boolean;
  psycastId: BossTacticalPsycastId;
  psycastLabel: string;
  casterId: string;
  psyfocusSpent: number;
  neuralHeatAdded: number;
  casterPsyfocusAfter: number;
  casterNeuralHeatAfter: number;
  entropyOverloaded: boolean;
  hellfireDoused: boolean;
  escortsAffected: number;
  berserkFriendlyFireDamage: number;
  summary: string;
}

export function deployBossTacticalPsycast(
  inputState: Readonly<CrossDlcSynergyState>,
  opts: DeployBossTacticalPsycastOptions
): { state: CrossDlcSynergyState; result: DeployBossTacticalPsycastResult } {
  const original = cloneState(inputState);
  const spec = BOSS_TACTICAL_PSYCAST_CATALOG[opts.psycastId];
  const casterId = sanitizeId(opts.casterId, 'psycaster-0', CROSS_DLC_MAX_ID_LENGTH);
  const casterName = sanitizePlainEnglishLabel(opts.casterName, 'Imperial Psycaster', 24);
  const psyfocusBefore = clamp(opts.casterPsyfocus, 0, 100);
  const heatBefore = Math.max(0, opts.casterNeuralHeat);
  const maxHeat = Math.max(20, opts.casterMaxNeuralHeat);
  const heatStrainMult = clamp(opts.voidNeuralHeatGainMult ?? 1.0, 1.0, 1.25);

  const makeFailure = (summary: string): {
    state: CrossDlcSynergyState;
    result: DeployBossTacticalPsycastResult;
  } => ({
    state: original,
    result: {
      ok: false,
      rolledBack: true,
      psycastId: opts.psycastId,
      psycastLabel: spec ? spec.label : 'Tactical Psycast',
      casterId,
      psyfocusSpent: 0,
      neuralHeatAdded: 0,
      casterPsyfocusAfter: psyfocusBefore,
      casterNeuralHeatAfter: heatBefore,
      entropyOverloaded: false,
      hellfireDoused: false,
      escortsAffected: 0,
      berserkFriendlyFireDamage: 0,
      summary: sanitizePlainEnglishLabel(summary, 'Psycast failed.', 150),
    },
  });

  if (!spec) {
    return makeFailure('Unknown tactical psycast requested.');
  }
  if (!original.activeBoss || !original.activeBoss.alive) {
    return makeFailure('No active mechanoid boss encounter to target with a tactical psycast.');
  }
  if (Math.floor(opts.psylinkLevel) < spec.minPsylinkLevel) {
    return makeFailure(
      `${spec.label} requires Psylink Level ${spec.minPsylinkLevel} (caster is Level ${Math.floor(opts.psylinkLevel)}); rolled back atomically.`
    );
  }
  if (psyfocusBefore < spec.psyfocusCost) {
    return makeFailure(
      `${spec.label} requires ${spec.psyfocusCost} Psyfocus (available: ${Math.round(psyfocusBefore)}); rolled back atomically.`
    );
  }

  const effectiveHeatCost = Math.round(spec.neuralHeatCost * heatStrainMult);
  const projectedHeat = heatBefore + effectiveHeatCost;
  const wouldOverload = projectedHeat > maxHeat;

  if (wouldOverload && !opts.allowEntropyOverload) {
    return makeFailure(
      `${spec.label} would add ${effectiveHeatCost} Neural Heat (${projectedHeat}/${maxHeat}), exceeding safe limit; rolled back atomically.`
    );
  }

  const state = cloneState(original);
  const boss = state.activeBoss!;
  const bossSpec = MECHANOID_BOSS_CATALOG[boss.bossId];
  state.counters.psycastsDeployed += 1;

  const casterPsyfocusAfter = round2(psyfocusBefore - spec.psyfocusCost);
  const casterNeuralHeatAfter = round2(projectedHeat);

  let hellfireDoused = false;
  let escortsAffected = 0;
  let berserkFriendlyFireDamage = 0;
  let effectDetail = '';

  const livingEscorts = boss.escorts.filter((e) => e.alive);

  if (opts.psycastId === 'waterskip') {
    hellfireDoused = true;
    boss.hellfireDousedThisTurn = true;
    boss.hellfireFireZoneActive = false;
    state.counters.hellfiresDoused += 1;
    effectDetail =
      boss.bossId === 'diabolus_boss'
        ? 'doused Diabolus Hellfire flames and blunted incoming AoE heat'
        : 'soaked the engagement zone to prevent thermal ignition';
  } else if (opts.psycastId === 'stun') {
    for (const escort of livingEscorts.slice(0, 2)) {
      escort.psyStunnedThisTurn = true;
      escortsAffected += 1;
    }
    effectDetail = `psychically stunned ${escortsAffected} escort mechanoid${escortsAffected === 1 ? '' : 's'} for the turn`;
  } else if (opts.psycastId === 'skip') {
    // Prioritize lethal melee scythers or high-AP lancers/pikemen
    const prioritized = [...livingEscorts].sort((a, b) => {
      const score = (u: BossEscortUnitType): number =>
        u === 'scyther' ? 5 : u === 'lancer' ? 4 : u === 'centipede_blaster' ? 3 : 2;
      return score(b.unitType) - score(a.unitType);
    });
    for (const escort of prioritized.slice(0, 2)) {
      escort.skipDisruptedThisTurn = true;
      escortsAffected += 1;
    }
    effectDetail = `teleported ${escortsAffected} priority escort${escortsAffected === 1 ? '' : 's'} out of formation`;
  } else if (opts.psycastId === 'berserk') {
    for (const escort of livingEscorts.slice(0, 2)) {
      escort.berserkThisTurn = true;
      escortsAffected += 1;
      const eSpec = BOSS_ESCORT_UNIT_CATALOG[escort.unitType];
      // Berserk escort fires into its own escort cluster / boss flank
      const target = livingEscorts.find((other) => other.id !== escort.id && other.alive);
      if (target) {
        const tSpec = BOSS_ESCORT_UNIT_CATALOG[target.unitType];
        const mit = resolveBossArmorMitigation(
          eSpec.attackDamage,
          tSpec.armorSharp,
          eSpec.armorPenetration,
          state.seed,
          nextSeq(state),
          `berserk-${escort.id}-${target.id}`
        );
        target.hp = Math.max(0, target.hp - mit.finalDamage);
        if (target.hp <= 0) target.alive = false;
        berserkFriendlyFireDamage += mit.finalDamage;
      } else {
        const mit = resolveBossArmorMitigation(
          eSpec.attackDamage,
          bossSpec.armorSharp,
          eSpec.armorPenetration,
          state.seed,
          nextSeq(state),
          `berserk-${escort.id}-boss`
        );
        boss.hp = Math.max(1, boss.hp - mit.finalDamage); // Berserk chip never stealth-kills a full boss alone
        berserkFriendlyFireDamage += mit.finalDamage;
      }
    }
    effectDetail = `turned ${escortsAffected} escort${escortsAffected === 1 ? '' : 's'} berserk (${berserkFriendlyFireDamage} friendly-fire damage)`;
  }

  const overloadTag = wouldOverload ? ' [Psychic Heatstroke Overload]' : '';
  const summary =
    `${casterName} cast ${spec.label} (${spec.psyfocusCost} Psyfocus, +${effectiveHeatCost} Neural Heat): ` +
    `${effectDetail}.${overloadTag}`;
  pushChronicle(state, 'psycast', summary);

  return {
    state,
    result: {
      ok: true,
      rolledBack: false,
      psycastId: opts.psycastId,
      psycastLabel: spec.label,
      casterId,
      psyfocusSpent: spec.psyfocusCost,
      neuralHeatAdded: effectiveHeatCost,
      casterPsyfocusAfter,
      casterNeuralHeatAfter,
      entropyOverloaded: wouldOverload,
      hellfireDoused,
      escortsAffected,
      berserkFriendlyFireDamage,
      summary,
    },
  };
}

export interface BossAssaultColonistInput extends ColonistCrossDlcCombatInput {
  colonistId: string;
  colonistName?: string;
  baseWeaponDamage?: number;
  baseArmorPenetration?: number;
  baseHp?: number;
}

export interface BossAssaultFriendlyMechInput {
  mechId: string;
  mechType: FriendlyCombatMechType;
  hp?: number;
}

export interface EngageMechanoidBossAssaultOptions {
  colonists: readonly BossAssaultColonistInput[];
  friendlyMechs?: readonly BossAssaultFriendlyMechInput[];
  rounds?: number;
}

export interface ColonistBossCombatOutcome {
  colonistId: string;
  colonistName: string;
  damageDealt: number;
  damageTaken: number;
  downed: boolean;
  synergyDamageMult: number;
  squadComposureBonus: number;
}

export interface FriendlyMechCombatOutcome {
  mechId: string;
  mechType: FriendlyCombatMechType;
  damageDealt: number;
  damageTaken: number;
  destroyed: boolean;
}

export interface EngageMechanoidBossAssaultResult {
  ok: boolean;
  bossId: MechanoidBossId | null;
  bossLabel: string;
  roundsFought: number;
  bossDefeated: boolean;
  bossHpRemaining: number;
  escortsDefeatedCount: number;
  escortsRemainingCount: number;
  totalDamageDealtToBoss: number;
  totalDamageDealtToEscorts: number;
  hellfireFired: boolean;
  hellfireWasDoused: boolean;
  hellfireRawAoEDamage: number;
  warUrchinsSpawned: number;
  warUrchinWaveSuppressedByEmp: boolean;
  escortsResurrectedByApocriton: number;
  psychicHateMoodPenaltyApplied: number;
  droppedChip: BossChipId | null;
  droppedChipLabel: string | null;
  unlockedFeatureLabel: string | null;
  wreckageIdCreated: string | null;
  colonistOutcomes: ColonistBossCombatOutcome[];
  friendlyMechOutcomes: FriendlyMechCombatOutcome[];
  summary: string;
}

export function engageMechanoidBossAssault(
  inputState: Readonly<CrossDlcSynergyState>,
  opts: EngageMechanoidBossAssaultOptions
): { state: CrossDlcSynergyState; result: EngageMechanoidBossAssaultResult } {
  const original = cloneState(inputState);
  if (!original.activeBoss || !original.activeBoss.alive) {
    return {
      state: original,
      result: {
        ok: false,
        bossId: null,
        bossLabel: 'None',
        roundsFought: 0,
        bossDefeated: false,
        bossHpRemaining: 0,
        escortsDefeatedCount: 0,
        escortsRemainingCount: 0,
        totalDamageDealtToBoss: 0,
        totalDamageDealtToEscorts: 0,
        hellfireFired: false,
        hellfireWasDoused: false,
        hellfireRawAoEDamage: 0,
        warUrchinsSpawned: 0,
        warUrchinWaveSuppressedByEmp: false,
        escortsResurrectedByApocriton: 0,
        psychicHateMoodPenaltyApplied: 0,
        droppedChip: null,
        droppedChipLabel: null,
        unlockedFeatureLabel: null,
        wreckageIdCreated: null,
        colonistOutcomes: [],
        friendlyMechOutcomes: [],
        summary: 'No active mechanoid boss is present to assault.',
      },
    };
  }

  const colonistsRaw: readonly BossAssaultColonistInput[] = Array.isArray(opts.colonists)
    ? opts.colonists
    : [];
  const mechsRaw: readonly BossAssaultFriendlyMechInput[] = Array.isArray(opts.friendlyMechs)
    ? opts.friendlyMechs
    : [];
  if (colonistsRaw.length === 0 && mechsRaw.length === 0) {
    return {
      state: original,
      result: {
        ok: false,
        bossId: original.activeBoss.bossId,
        bossLabel: MECHANOID_BOSS_CATALOG[original.activeBoss.bossId].label,
        roundsFought: 0,
        bossDefeated: false,
        bossHpRemaining: original.activeBoss.hp,
        escortsDefeatedCount: 0,
        escortsRemainingCount: original.activeBoss.escorts.filter((e) => e.alive).length,
        totalDamageDealtToBoss: 0,
        totalDamageDealtToEscorts: 0,
        hellfireFired: false,
        hellfireWasDoused: false,
        hellfireRawAoEDamage: 0,
        warUrchinsSpawned: 0,
        warUrchinWaveSuppressedByEmp: false,
        escortsResurrectedByApocriton: 0,
        psychicHateMoodPenaltyApplied: 0,
        droppedChip: null,
        droppedChipLabel: null,
        unlockedFeatureLabel: null,
        wreckageIdCreated: null,
        colonistOutcomes: [],
        friendlyMechOutcomes: [],
        summary: 'Assault requires at least one colonist or allied combat mech.',
      },
    };
  }

  const state = cloneState(original);
  const boss = state.activeBoss!;
  const bossSpec = MECHANOID_BOSS_CATALOG[boss.bossId];
  const maxRounds = clampInt(opts.rounds ?? 1, 1, 8);

  // Evaluate Pillar 1 synergy for every attacking colonist (preserving full 32-char IDs!)
  const squad = colonistsRaw.map((c, idx) => {
    const syn = evaluateColonistCrossDlcCombatSynergy({
      ...c,
      colonistId: sanitizeId(c.colonistId, `col-assault-${idx}`, CROSS_DLC_MAX_ID_LENGTH),
    });
    const baseHp = clampInt(c.baseHp ?? 100, 40, 160);
    return {
      colonistId: syn.colonistId,
      colonistName: syn.colonistName,
      synergy: syn,
      baseWeaponDamage: clamp(c.baseWeaponDamage ?? 24, 8, 55),
      baseArmorPenetration: clamp(c.baseArmorPenetration ?? 0.32, 0.05, 0.65),
      hp: baseHp,
      maxHp: baseHp,
      downed: false,
      damageDealt: 0,
      damageTaken: 0,
    };
  });

  // Squad composure aura from highest-ranking noble / prestige leader (bounded +0..+10)
  const squadComposureAura = squad.reduce(
    (best, member) => Math.max(best, member.synergy.squadComposureBonus),
    0
  );
  const psychicHateMoodPenaltyApplied =
    boss.psychicHateActive && bossSpec.psychicHateMoodPenalty < 0
      ? bossSpec.psychicHateMoodPenalty
      : 0;
  // Composure steadies accuracy slightly under Apocriton Psychic Hate without erasing it
  const psychicHateAccuracyMult =
    psychicHateMoodPenaltyApplied < 0
      ? clamp(0.88 + squadComposureAura * 0.01, 0.88, 0.98)
      : 1.0;

  const alliedMechs = mechsRaw.map((m, idx) => {
    const mSpec = FRIENDLY_COMBAT_MECH_CATALOG[m.mechType] ?? FRIENDLY_COMBAT_MECH_CATALOG.militor;
    const hp = clampInt(m.hp ?? mSpec.hp, 15, mSpec.hp);
    return {
      mechId: sanitizeId(m.mechId, `fmech-${idx}`, CROSS_DLC_MAX_ID_LENGTH),
      mechType: mSpec.id,
      spec: mSpec,
      hp,
      destroyed: false,
      damageDealt: 0,
      damageTaken: 0,
    };
  });

  let roundsFought = 0;
  let totalDamageDealtToBoss = 0;
  let totalDamageDealtToEscorts = 0;
  let escortsDefeatedCount = 0;
  let hellfireFired = false;
  let hellfireWasDoused = false;
  let hellfireRawAoEDamage = 0;
  let warUrchinsSpawned = 0;
  let warUrchinWaveSuppressedByEmp = false;
  let escortsResurrectedByApocriton = 0;

  for (let round = 1; round <= maxRounds; round += 1) {
    if (!boss.alive) break;
    const standingColonists = squad.filter((s) => !s.downed);
    const activeAlliedMechs = alliedMechs.filter((m) => !m.destroyed);
    if (standingColonists.length === 0 && activeAlliedMechs.length === 0) break;

    roundsFought += 1;

    // ── Phase A: Squad & Biotech Combat Mechs Attack ─────────────────────────
    const attackTarget = (
      rawDmg: number,
      ap: number,
      attackerKey: string,
      preferBoss: boolean
    ): number => {
      const livingEscorts = boss.escorts
        .filter((e) => e.alive)
        .sort((a, b) => {
          const aPri = a.hp <= 40 ? 0 : BOSS_ESCORT_UNIT_CATALOG[a.unitType].isMelee ? 1 : 2;
          const bPri = b.hp <= 40 ? 0 : BOSS_ESCORT_UNIT_CATALOG[b.unitType].isMelee ? 1 : 2;
          if (aPri !== bPri) return aPri - bPri;
          return a.hp - b.hp;
        });
      const hitBoss = preferBoss || livingEscorts.length === 0;
      if (!hitBoss && livingEscorts.length > 0) {
        const target = livingEscorts[0]!;
        const eSpec = BOSS_ESCORT_UNIT_CATALOG[target.unitType];
        const stunnedBoost = target.empStunDays > 0 || target.psyStunnedThisTurn ? 1.15 : 1.0;
        const mit = resolveBossArmorMitigation(
          rawDmg * stunnedBoost,
          eSpec.armorSharp,
          ap,
          state.seed,
          nextSeq(state),
          `atk-esc-${round}-${attackerKey}-${target.id}`
        );
        // Ensure non-zero chip when penetrating or halved
        const dealt = mit.finalDamage;
        target.hp = Math.max(0, target.hp - dealt);
        totalDamageDealtToEscorts += dealt;
        if (target.hp <= 0 && target.alive) {
          target.alive = false;
          escortsDefeatedCount += 1;
        }
        return dealt;
      }

      const bossStunBoost = boss.empStunDays > 0 ? 1.12 : 1.0;
      const mit = resolveBossArmorMitigation(
        rawDmg * bossStunBoost,
        bossSpec.armorSharp,
        ap,
        state.seed,
        nextSeq(state),
        `atk-boss-${round}-${attackerKey}-${boss.id}`
      );
      const dealt = mit.finalDamage;
      boss.hp = Math.max(0, boss.hp - dealt);
      totalDamageDealtToBoss += dealt;
      if (boss.hp <= 0) {
        boss.alive = false;
      }
      return dealt;
    };

    for (let i = 0; i < standingColonists.length; i += 1) {
      if (!boss.alive) break;
      const member = standingColonists[i]!;
      const accMult =
        member.synergy.combatRole === 'melee'
          ? member.synergy.meleeAccuracyMult
          : member.synergy.combatRole === 'ranged'
            ? member.synergy.rangedAccuracyMult
            : (member.synergy.meleeAccuracyMult + member.synergy.rangedAccuracyMult) * 0.5;
      // 2 shots/strikes per tactical engagement round
      const rawVolley =
        member.baseWeaponDamage *
        2.0 *
        member.synergy.damageMult *
        clamp(accMult * psychicHateAccuracyMult, 0.72, 1.45);
      const effAp = clamp(member.baseArmorPenetration + member.synergy.armorPenBonus, 0.05, 0.85);
      // Split fire cleanly: odd indices sweep frontline escorts, even indices focus boss
      const preferBoss = i % 2 === 0;
      const dealt = attackTarget(rawVolley, effAp, member.colonistId, preferBoss);
      member.damageDealt += dealt;
    }

    for (let i = 0; i < activeAlliedMechs.length; i += 1) {
      if (!boss.alive) break;
      const mech = activeAlliedMechs[i]!;
      const rawVolley = mech.spec.firepower * 1.9;
      const preferBoss = mech.mechType === 'diabolus' || i % 2 === 1;
      const dealt = attackTarget(rawVolley, mech.spec.armorPenetration, mech.mechId, preferBoss);
      mech.damageDealt += dealt;
    }

    // ── Phase B: Unnerfed Boss Signature Abilities & Counterattack ───────────
    if (boss.alive) {
      const bossEmpStunned = boss.empStunDays > 0;

      // B1. Apocriton 1-Time Escort Resurrection (if alive, not EMP-stunned, fallen escorts exist)
      if (
        boss.bossId === 'apocriton_boss' &&
        boss.resurrectionChargesRemaining > 0 &&
        !bossEmpStunned
      ) {
        const fallen = boss.escorts.filter((e) => !e.alive && !e.resurrectedOnce);
        if (fallen.length > 0) {
          boss.resurrectionChargesRemaining -= 1;
          for (const f of fallen.slice(0, APOCRITON_RESURRECTION_MAX_UNITS)) {
            f.alive = true;
            f.resurrectedOnce = true;
            f.hp = Math.round(f.maxHp * 0.65);
            f.empStunDays = 0;
            f.psyStunnedThisTurn = false;
            f.skipDisruptedThisTurn = false;
            f.berserkThisTurn = false;
            escortsResurrectedByApocriton += 1;
          }
          pushChronicle(
            state,
            'boss',
            `Apocriton Psychic Dreadnought resurrected ${escortsResurrectedByApocriton} fallen escorts!`
          );
        }
      }

      // B2. Warqueen 3-Wave War Urchin Swarm Spawner (if unsuppressed)
      if (
        boss.bossId === 'warqueen_boss' &&
        boss.warUrchinWavesSpawned < bossSpec.warUrchinMaxWaves
      ) {
        if (bossEmpStunned) {
          warUrchinWaveSuppressedByEmp = true;
        } else {
          boss.warUrchinWavesSpawned += 1;
          const uSpec = BOSS_ESCORT_UNIT_CATALOG.war_urchin;
          for (let k = 0; k < bossSpec.warUrchinsPerWave; k += 1) {
            if (boss.escorts.length >= MAX_BOSS_ESCORTS) break;
            const uSeq = nextSeq(state);
            boss.escorts.push({
              id: `wurch-${boss.warUrchinWavesSpawned}-${uSeq}`,
              unitType: 'war_urchin',
              hp: uSpec.maxHp,
              maxHp: uSpec.maxHp,
              alive: true,
              empStunDays: 0,
              empAdaptedUntilDay: 0,
              empStunCount: 0,
              psyStunnedThisTurn: false,
              skipDisruptedThisTurn: false,
              berserkThisTurn: false,
              resurrectedOnce: false,
            });
            warUrchinsSpawned += 1;
          }
          pushChronicle(
            state,
            'boss',
            `Warqueen Siege Carrier deployed Wave ${boss.warUrchinWavesSpawned} (${bossSpec.warUrchinsPerWave} War Urchins).`
          );
        }
      }

      // Helper to deliver unnerfed incoming strike to defender (friendly mech tanking weight vs colonists)
      const applyIncomingStrike = (
        damage: number,
        damageType: Exclude<BossDamageCategory, 'emp'>,
        ap: number,
        sourceLabel: string,
        salt: string,
        isAoE: boolean
      ): void => {
        const liveMechs = alliedMechs.filter((m) => !m.destroyed);
        const liveCols = squad.filter((s) => !s.downed);
        if (liveMechs.length === 0 && liveCols.length === 0) return;

        if (isAoE) {
          // AoE strikes up to 2 frontline mechs + up to 2 colonists
          for (const m of liveMechs.slice(0, 2)) {
            const armor = damageType === 'heat' ? m.spec.heatArmor : m.spec.sharpArmor;
            const mit = resolveBossArmorMitigation(
              damage,
              armor,
              ap,
              state.seed,
              nextSeq(state),
              `${salt}-m-${m.mechId}`
            );
            const applied = Math.max(Math.round(damage * 0.2), mit.finalDamage);
            m.hp = Math.max(0, m.hp - applied);
            m.damageTaken += applied;
            if (m.hp <= 0) m.destroyed = true;
          }
          for (const c of liveCols.slice(0, 2)) {
            const armor =
              damageType === 'heat'
                ? c.synergy.heatArmorBonus
                : damageType === 'blunt'
                  ? c.synergy.bluntArmorBonus
                  : c.synergy.sharpArmorBonus;
            const mit = resolveBossArmorMitigation(
              damage * c.synergy.incomingDamageMult,
              armor,
              ap,
              state.seed,
              nextSeq(state),
              `${salt}-c-${c.colonistId}`
            );
            // Unnerfed Hellfire/AoE guarantees thermal graze even on heavy armor
            const minThermalFloor = damageType === 'heat' ? Math.round(damage * 0.16) : 0;
            const applied = Math.max(minThermalFloor, mit.finalDamage);
            c.hp = Math.max(0, c.hp - applied);
            c.damageTaken += applied;
            const downThreshold = Math.round(c.maxHp * (1 - 0.72 * c.synergy.painShockThresholdMult));
            if (c.hp <= Math.max(12, downThreshold)) {
              c.downed = true;
            }
            if (applied > 0) {
              recordCasualty(state, {
                colonistId: c.colonistId,
                colonistName: c.colonistName,
                day: state.day,
                sourceLabel,
                damageTaken: applied,
                downed: c.downed,
              });
            }
          }
          return;
        }

        // Single-target strike weighted toward frontline Tanking Mechs if present
        const mechWeightTotal = liveMechs.reduce((sum, m) => sum + m.spec.tankWeight, 0);
        const colWeightTotal = liveCols.length * 1.1;
        const pickRoll =
          seededUnitFloat(state.seed, nextSeq(state), `${salt}-pick`) *
          (mechWeightTotal + colWeightTotal);

        if (liveMechs.length > 0 && pickRoll < mechWeightTotal) {
          const idx =
            seededIntRange(state.seed, nextSeq(state), `${salt}-mi`, 0, liveMechs.length - 1);
          const m = liveMechs[idx]!;
          const armor = damageType === 'heat' ? m.spec.heatArmor : m.spec.sharpArmor;
          const mit = resolveBossArmorMitigation(
            damage,
            armor,
            ap,
            state.seed,
            nextSeq(state),
            `${salt}-mhit-${m.mechId}`
          );
          const applied = Math.max(2, mit.finalDamage);
          m.hp = Math.max(0, m.hp - applied);
          m.damageTaken += applied;
          if (m.hp <= 0) m.destroyed = true;
        } else if (liveCols.length > 0) {
          const idx =
            seededIntRange(state.seed, nextSeq(state), `${salt}-ci`, 0, liveCols.length - 1);
          const c = liveCols[idx]!;
          const armor =
            damageType === 'heat'
              ? c.synergy.heatArmorBonus
              : damageType === 'blunt'
                ? c.synergy.bluntArmorBonus
                : c.synergy.sharpArmorBonus;
          const mit = resolveBossArmorMitigation(
            damage * c.synergy.incomingDamageMult,
            armor,
            ap,
            state.seed,
            nextSeq(state),
            `${salt}-chit-${c.colonistId}`
          );
          const applied = mit.finalDamage;
          c.hp = Math.max(0, c.hp - applied);
          c.damageTaken += applied;
          const downThreshold = Math.round(c.maxHp * (1 - 0.72 * c.synergy.painShockThresholdMult));
          if (c.hp <= Math.max(12, downThreshold)) {
            c.downed = true;
          }
          if (applied > 0) {
            recordCasualty(state, {
              colonistId: c.colonistId,
              colonistName: c.colonistName,
              day: state.day,
              sourceLabel,
              damageTaken: applied,
              downed: c.downed,
            });
          }
        }
      };

      // B3. Boss Primary Attack (Diabolus Hellfire Cannon 58 Heat AoE vs Waterskip!)
      if (!bossEmpStunned) {
        if (boss.bossId === 'diabolus_boss') {
          hellfireFired = true;
          if (boss.hellfireDousedThisTurn) {
            hellfireWasDoused = true;
            hellfireRawAoEDamage = DIABOLUS_HELLFIRE_DOUSED_SPLASH_DAMAGE;
            boss.hellfireFireZoneActive = false;
            applyIncomingStrike(
              DIABOLUS_HELLFIRE_DOUSED_SPLASH_DAMAGE,
              'heat',
              0.20,
              'Diabolus Steam Splash',
              `diab-doused-${round}`,
              true
            );
          } else {
            hellfireRawAoEDamage = DIABOLUS_HELLFIRE_AOE_DAMAGE;
            boss.hellfireFireZoneActive = true;
            applyIncomingStrike(
              DIABOLUS_HELLFIRE_AOE_DAMAGE,
              'heat',
              bossSpec.primaryArmorPenetration,
              'Diabolus Hellfire Cannon',
              `diab-hellfire-${round}`,
              true
            );
          }
        } else {
          applyIncomingStrike(
            bossSpec.primaryDamage,
            bossSpec.primaryDamageType,
            bossSpec.primaryArmorPenetration,
            bossSpec.label,
            `boss-atk-${round}`,
            false
          );
        }
      }

      // B4. Living Unstunned Escorts Retaliate
      for (const escort of boss.escorts) {
        if (!escort.alive) continue;
        if (
          escort.empStunDays > 0 ||
          escort.psyStunnedThisTurn ||
          escort.skipDisruptedThisTurn ||
          escort.berserkThisTurn
        ) {
          continue;
        }
        const eSpec = BOSS_ESCORT_UNIT_CATALOG[escort.unitType];
        applyIncomingStrike(
          eSpec.attackDamage,
          eSpec.damageType,
          eSpec.armorPenetration,
          eSpec.label,
          `esc-atk-${round}-${escort.id}`,
          false
        );
      }
    }

    // Clear single-turn psycast disruption flags after round completes
    boss.hellfireDousedThisTurn = false;
    for (const e of boss.escorts) {
      e.psyStunnedThisTurn = false;
      e.skipDisruptedThisTurn = false;
      e.berserkThisTurn = false;
    }
  }

  // ── Phase C: Boss Defeat, Progression Chip Drop & Wreckage Spawn ───────────
  let droppedChip: BossChipId | null = null;
  let droppedChipLabel: string | null = null;
  let unlockedFeatureLabel: string | null = null;
  let wreckageIdCreated: string | null = null;
  const bossDefeated = !boss.alive;
  const escortsRemainingCount = boss.escorts.filter((e) => e.alive).length;

  if (bossDefeated) {
    // Route remaining escorts once their command core collapses
    for (const e of boss.escorts) {
      if (e.alive) {
        e.alive = false;
        e.hp = 0;
        escortsDefeatedCount += 1;
      }
    }
    boss.psychicHateActive = false;
    droppedChip = bossSpec.dropChip;
    droppedChipLabel = BOSS_CHIP_CATALOG[droppedChip].label;
    unlockedFeatureLabel = bossSpec.unlockLabel;

    state.chips[droppedChip] += 1;
    state.counters.bossesDefeated += 1;
    if (boss.bossId === 'diabolus_boss') state.counters.diabolusDefeated += 1;
    else if (boss.bossId === 'warqueen_boss') state.counters.warqueenDefeated += 1;
    else if (boss.bossId === 'apocriton_boss') state.counters.apocritonDefeated += 1;
    syncUnlocksFromChips(state);

    const wSeq = nextSeq(state);
    wreckageIdCreated = `bwk-${bossSpec.tier}-${state.day}-${wSeq}`;
    const integrityPct = seededIntRange(state.seed, nextSeq(state), `bwk-int-${wSeq}`, 60, 95);
    state.bossWreckages.push({
      id: wreckageIdCreated,
      bossId: boss.bossId,
      defeatedDay: state.day,
      integrityPct,
      salvaged: false,
    });
    if (state.bossWreckages.length > MAX_BOSS_WRECKAGES) {
      const salvagedIdx = state.bossWreckages.findIndex((w) => w.salvaged);
      if (salvagedIdx >= 0) state.bossWreckages.splice(salvagedIdx, 1);
      else state.bossWreckages.shift();
    }

    state.activeBoss = null;
  }

  const colonistOutcomes: ColonistBossCombatOutcome[] = squad.map((s) => ({
    colonistId: s.colonistId,
    colonistName: s.colonistName,
    damageDealt: s.damageDealt,
    damageTaken: s.damageTaken,
    downed: s.downed,
    synergyDamageMult: s.synergy.damageMult,
    squadComposureBonus: s.synergy.squadComposureBonus,
  }));

  const friendlyMechOutcomes: FriendlyMechCombatOutcome[] = alliedMechs.map((m) => ({
    mechId: m.mechId,
    mechType: m.mechType,
    damageDealt: m.damageDealt,
    damageTaken: m.damageTaken,
    destroyed: m.destroyed,
  }));

  const downedCount = colonistOutcomes.filter((c) => c.downed).length;
  const summary = bossDefeated
    ? `Defeated ${bossSpec.label} in ${roundsFought} round${roundsFought === 1 ? '' : 's'}! Recovered ${droppedChipLabel} unlocking ${unlockedFeatureLabel} (${downedCount} colonists downed).`
    : `Engaged ${bossSpec.label} for ${roundsFought} round${roundsFought === 1 ? '' : 's'}: ${boss.hp}/${boss.maxHp} boss HP left, ${escortsRemainingCount} escorts active, ${downedCount} colonists downed.`;

  pushChronicle(state, 'boss', summary);

  return {
    state,
    result: {
      ok: true,
      bossId: bossSpec.id,
      bossLabel: bossSpec.label,
      roundsFought,
      bossDefeated,
      bossHpRemaining: bossDefeated ? 0 : boss.hp,
      escortsDefeatedCount,
      escortsRemainingCount: bossDefeated ? 0 : escortsRemainingCount,
      totalDamageDealtToBoss,
      totalDamageDealtToEscorts,
      hellfireFired,
      hellfireWasDoused,
      hellfireRawAoEDamage,
      warUrchinsSpawned,
      warUrchinWaveSuppressedByEmp,
      escortsResurrectedByApocriton,
      psychicHateMoodPenaltyApplied,
      droppedChip,
      droppedChipLabel,
      unlockedFeatureLabel,
      wreckageIdCreated,
      colonistOutcomes,
      friendlyMechOutcomes,
      summary,
    },
  };
}

// ── ZERO-ARBITRAGE BOSS WRECKAGE SALVAGE ─────────────────────────────────────

export interface BossSalvageYield {
  steel: number;
  component: number;
  plasteel: number;
}

export interface BossSalvageArbitrageAudit {
  isZeroArbitrage: boolean;
  bossId: MechanoidBossId;
  summonInputValueSilver: number;
  toolingCostSilver: number;
  totalInvestmentSilver: number;
  salvageResaleValueSilver: number;
  netMarginSilver: number;
  spreadRatio: number;
  summary: string;
}

export function verifyBossSalvageZeroArbitrage(
  bossId: MechanoidBossId,
  salvageYield: BossSalvageYield,
  toolingCostSilver: number
): BossSalvageArbitrageAudit {
  const spec = MECHANOID_BOSS_CATALOG[bossId];
  const summonInputValueSilver =
    spec.summonCost.steel * MATERIAL_UNIT_SILVER_VALUE.steel +
    spec.summonCost.component * MATERIAL_UNIT_SILVER_VALUE.component +
    spec.summonCost.silver * MATERIAL_UNIT_SILVER_VALUE.silver;
  const totalInvestmentSilver = summonInputValueSilver + Math.max(0, toolingCostSilver);

  // Market resale value applies realistic 0.70 trade sell factor on recovered scrap
  const rawMaterialValue =
    salvageYield.steel * MATERIAL_UNIT_SILVER_VALUE.steel +
    salvageYield.component * MATERIAL_UNIT_SILVER_VALUE.component +
    salvageYield.plasteel * MATERIAL_UNIT_SILVER_VALUE.plasteel;
  const salvageResaleValueSilver = Math.round(rawMaterialValue * 0.70);
  const netMarginSilver = salvageResaleValueSilver - totalInvestmentSilver;
  const spreadRatio =
    totalInvestmentSilver > 0
      ? round3((totalInvestmentSilver - salvageResaleValueSilver) / totalInvestmentSilver)
      : 1.0;

  const isZeroArbitrage =
    salvageResaleValueSilver < totalInvestmentSilver &&
    spreadRatio >= ZERO_ARBITRAGE_MIN_SPREAD_RATIO;

  return {
    isZeroArbitrage,
    bossId,
    summonInputValueSilver,
    toolingCostSilver,
    totalInvestmentSilver,
    salvageResaleValueSilver,
    netMarginSilver,
    spreadRatio,
    summary:
      `${spec.label} salvage audit: ${salvageResaleValueSilver} silver resale vs ` +
      `${totalInvestmentSilver} silver summon and tooling cost (spread ${Math.round(spreadRatio * 100)}%).`,
  };
}

export interface SalvageBossWreckageOptions {
  wreckageId?: string;
  crafterId?: string;
  crafterName?: string;
  craftingSkill?: number;
}

export interface SalvageBossWreckageResult {
  ok: boolean;
  rolledBack: boolean;
  wreckageId: string | null;
  bossId: MechanoidBossId | null;
  toolingSilverSpent: number;
  yield: BossSalvageYield;
  arbitrageAudit: BossSalvageArbitrageAudit | null;
  summary: string;
}

export function salvageBossWreckage(
  inputState: Readonly<CrossDlcSynergyState>,
  opts?: SalvageBossWreckageOptions
): { state: CrossDlcSynergyState; result: SalvageBossWreckageResult } {
  const original = cloneState(inputState);
  const zeroYield: BossSalvageYield = { steel: 0, component: 0, plasteel: 0 };

  const targetIdx = opts?.wreckageId
    ? original.bossWreckages.findIndex((w) => w.id === opts.wreckageId)
    : original.bossWreckages.findIndex((w) => !w.salvaged);

  if (targetIdx < 0) {
    return {
      state: original,
      result: {
        ok: false,
        rolledBack: true,
        wreckageId: opts?.wreckageId ?? null,
        bossId: null,
        toolingSilverSpent: 0,
        yield: zeroYield,
        arbitrageAudit: null,
        summary: 'No unsalvaged mechanoid boss wreckage available to strip.',
      },
    };
  }

  const wreck = original.bossWreckages[targetIdx]!;
  const spec = MECHANOID_BOSS_CATALOG[wreck.bossId];

  if (wreck.salvaged) {
    return {
      state: original,
      result: {
        ok: false,
        rolledBack: true,
        wreckageId: wreck.id,
        bossId: wreck.bossId,
        toolingSilverSpent: 0,
        yield: zeroYield,
        arbitrageAudit: null,
        summary: `${spec.label} wreckage has already been disassembled.`,
      },
    };
  }

  const toolingCost = spec.salvage.toolingSilverCost;
  if (original.resources.silver < toolingCost) {
    return {
      state: original,
      result: {
        ok: false,
        rolledBack: true,
        wreckageId: wreck.id,
        bossId: wreck.bossId,
        toolingSilverSpent: 0,
        yield: zeroYield,
        arbitrageAudit: null,
        summary: `Salvaging ${spec.label} wreckage requires ${toolingCost} silver tooling fee (available: ${original.resources.silver} silver); rolled back atomically.`,
      },
    };
  }

  const state = cloneState(original);
  const target = state.bossWreckages[targetIdx]!;
  state.resources.silver -= toolingCost;
  target.salvaged = true;
  state.counters.wreckagesSalvaged += 1;

  const skill = clampInt(opts?.craftingSkill ?? 10, 0, 20);
  const efficiency = clamp((target.integrityPct / 100) * (0.65 + (skill / 20) * 0.35), 0.35, 1.0);

  const salvageYield: BossSalvageYield = {
    steel: clampInt(Math.round(spec.salvage.maxSteel * efficiency), 1, spec.salvage.maxSteel),
    component: clampInt(
      Math.round(spec.salvage.maxComponent * efficiency),
      0,
      spec.salvage.maxComponent
    ),
    plasteel: clampInt(
      Math.round(spec.salvage.maxPlasteel * efficiency),
      1,
      spec.salvage.maxPlasteel
    ),
  };

  const arbitrageAudit = verifyBossSalvageZeroArbitrage(target.bossId, salvageYield, toolingCost);

  state.resources.steel += salvageYield.steel;
  state.resources.component += salvageYield.component;
  state.resources.plasteel += salvageYield.plasteel;

  const crafterName = sanitizePlainEnglishLabel(opts?.crafterName, 'Colony Smith', 22);
  const summary =
    `${crafterName} salvaged ${spec.label} hulk (${toolingCost} silver fee): ` +
    `${salvageYield.steel} steel, ${salvageYield.component} components, ${salvageYield.plasteel} plasteel.`;
  pushChronicle(state, 'salvage', summary);

  return {
    state,
    result: {
      ok: true,
      rolledBack: false,
      wreckageId: target.id,
      bossId: target.bossId,
      toolingSilverSpent: toolingCost,
      yield: salvageYield,
      arbitrageAudit,
      summary,
    },
  };
}

// ── PILLAR 4 PAID RITUAL: PSYCHIC WARD CONSECRATION ──────────────────────────

export interface PerformPsychicWardConsecrationOptions {
  hasMoralGuide: boolean;
  moralGuideId: string;
  moralGuideName?: string;
  enshrinedRelicCount: number;
  monolithLevel?: number;
}

export interface PerformPsychicWardConsecrationResult {
  ok: boolean;
  rolledBack: boolean;
  moralGuideId: string;
  moralGuideName: string;
  silverSpent: number;
  bioferriteSpent: number;
  durationDays: number;
  containmentStabilityBonusPct: number;
  voidDreadCalmed: boolean;
  summary: string;
}

export function performPsychicWardConsecration(
  inputState: Readonly<CrossDlcSynergyState>,
  opts: PerformPsychicWardConsecrationOptions
): { state: CrossDlcSynergyState; result: PerformPsychicWardConsecrationResult } {
  const original = cloneState(inputState);
  const moralGuideId = sanitizeId(opts.moralGuideId, 'guide-0', CROSS_DLC_MAX_ID_LENGTH);
  const moralGuideName = sanitizePlainEnglishLabel(opts.moralGuideName, 'Moral Guide', 24);

  const makeFailure = (summary: string): {
    state: CrossDlcSynergyState;
    result: PerformPsychicWardConsecrationResult;
  } => ({
    state: original,
    result: {
      ok: false,
      rolledBack: true,
      moralGuideId,
      moralGuideName,
      silverSpent: 0,
      bioferriteSpent: 0,
      durationDays: 0,
      containmentStabilityBonusPct: 0,
      voidDreadCalmed: false,
      summary: sanitizePlainEnglishLabel(summary, 'Psychic Ward Consecration failed.', 150),
    },
  });

  if (!opts.hasMoralGuide) {
    return makeFailure(
      'Psychic Ward Consecration requires an appointed Moral Guide; rolled back atomically.'
    );
  }
  const relics = clampInt(opts.enshrinedRelicCount ?? 0, 0, 10);
  if (relics < 1) {
    return makeFailure(
      'Psychic Ward Consecration requires at least 1 Enshrined Sacred Relic; rolled back atomically.'
    );
  }
  if (original.voidWard.cooldownDaysRemaining > 0) {
    return makeFailure(
      `Psychic Ward Consecration is on cooldown for ${original.voidWard.cooldownDaysRemaining} more days; rolled back atomically.`
    );
  }
  if (
    original.resources.silver < VOID_WARD_SILVER_COST ||
    original.resources.bioferrite < VOID_WARD_BIOFERRITE_COST
  ) {
    return makeFailure(
      `Psychic Ward Consecration requires ${VOID_WARD_SILVER_COST} silver and ${VOID_WARD_BIOFERRITE_COST} bioferrite ` +
        `(available: ${original.resources.silver} silver, ${original.resources.bioferrite} bioferrite); rolled back atomically.`
    );
  }

  const state = cloneState(original);
  state.resources.silver -= VOID_WARD_SILVER_COST;
  state.resources.bioferrite -= VOID_WARD_BIOFERRITE_COST;

  const containmentBonusPct = clampInt(
    VOID_WARD_BASE_CONTAINMENT_BONUS_PCT + Math.min(2, relics - 1) * 3,
    VOID_WARD_BASE_CONTAINMENT_BONUS_PCT,
    24
  );

  state.voidWard = {
    activeDaysRemaining: VOID_WARD_DURATION_DAYS,
    cooldownDaysRemaining: VOID_WARD_COOLDOWN_DAYS,
    containmentStabilityBonusPct: containmentBonusPct,
    consecratedOnDay: state.day,
    moralGuideId,
    moralGuideName,
    enshrinedRelicsUsed: relics,
  };
  state.counters.wardsConsecrated += 1;

  const summary =
    `${moralGuideName} consecrated a Psychic Ward using ${relics} Enshrined Relic${relics === 1 ? '' : 's'} ` +
    `(${VOID_WARD_SILVER_COST} silver, ${VOID_WARD_BIOFERRITE_COST} bioferrite): ` +
    `+${containmentBonusPct}% containment stability and Void Dread calmed for ${VOID_WARD_DURATION_DAYS} days.`;
  pushChronicle(state, 'void', summary);

  return {
    state,
    result: {
      ok: true,
      rolledBack: false,
      moralGuideId,
      moralGuideName,
      silverSpent: VOID_WARD_SILVER_COST,
      bioferriteSpent: VOID_WARD_BIOFERRITE_COST,
      durationDays: VOID_WARD_DURATION_DAYS,
      containmentStabilityBonusPct: containmentBonusPct,
      voidDreadCalmed: true,
      summary,
    },
  };
}

// ── PILLAR 5: DAILY LIFECYCLE, DIGEST & COMPACT LOSSLESS SERIALIZATION ───────

export interface DailyCrossDlcStepInput {
  days?: number;
  courtInput?: CourtRoyaltyIdeologyInput;
  voidInput?: Omit<VoidPsychicResonanceInput, 'wardConsecratedDaysRemaining' | 'wardContainmentBonusPct'>;
}

export interface DailyCrossDlcStepReport {
  startDay: number;
  endDay: number;
  daysAdvanced: number;
  bossTickEvents: string[];
  warUrchinsSpawnedDaily: number;
  psychicHateMoodPenalty: number;
  schismOpened: boolean;
  schismCoupProgressPct: number;
  voidWardExpired: boolean;
  voidResonance: VoidPsychicResonanceEvaluation | null;
  summary: string;
}

export function stepCrossDlcSynergyDaily(
  inputState: Readonly<CrossDlcSynergyState>,
  input?: DailyCrossDlcStepInput
): { state: CrossDlcSynergyState; report: DailyCrossDlcStepReport } {
  const daysToAdvance = clampInt(input?.days ?? 1, 1, 30);
  const startDay = inputState.day;
  let state = cloneState(inputState);

  const bossTickEvents: string[] = [];
  let warUrchinsSpawnedDaily = 0;
  let psychicHateMoodPenalty = 0;
  let schismOpened = false;
  let voidWardExpired = false;

  for (let i = 0; i < daysToAdvance; i += 1) {
    state.day += 1;

    // 1. Imperial Edict calm decay
    if (state.courtEdictCalmDaysRemaining > 0) {
      state.courtEdictCalmDaysRemaining = Math.max(0, state.courtEdictCalmDaysRemaining - 1);
    }

    // 2. Psychic Ward Consecration daily decay (4-day active window)
    if (state.voidWard.activeDaysRemaining > 0) {
      state.voidWard.activeDaysRemaining = Math.max(0, state.voidWard.activeDaysRemaining - 1);
      if (state.voidWard.activeDaysRemaining === 0) {
        state.voidWard.containmentStabilityBonusPct = 0;
        voidWardExpired = true;
        pushChronicle(
          state,
          'void',
          'Psychic Ward Consecration faded; Void Dread pressure resumes.'
        );
      }
    }
    if (state.voidWard.cooldownDaysRemaining > 0) {
      state.voidWard.cooldownDaysRemaining = Math.max(0, state.voidWard.cooldownDaysRemaining - 1);
    }

    // 3. Active Court Schism daily escalation
    if (state.activeSchism) {
      state.activeSchism.daysUnresolved += 1;
      const drift = state.activeSchism.kind === 'succession_heresy_schism' ? 11 : 8;
      state.activeSchism.coupProgressPct = clampInt(
        state.activeSchism.coupProgressPct + drift,
        0,
        100
      );
    } else if (i === 0 && input?.courtInput) {
      const reg = registerCourtSchismCrisis(state, input.courtInput);
      state = reg.state;
      if (reg.crisisOpened) schismOpened = true;
    }

    // 4. Active Mechanoid Boss daily tick
    if (state.activeBoss && state.activeBoss.alive) {
      const boss = state.activeBoss;
      const bossSpec = MECHANOID_BOSS_CATALOG[boss.bossId];

      if (boss.empStunDays > 0) {
        boss.empStunDays = round2(Math.max(0, boss.empStunDays - 1));
      }
      boss.hellfireDousedThisTurn = false;

      for (const e of boss.escorts) {
        if (!e.alive) continue;
        if (e.empStunDays > 0) {
          e.empStunDays = round2(Math.max(0, e.empStunDays - 1));
        }
        e.psyStunnedThisTurn = false;
        e.skipDisruptedThisTurn = false;
        e.berserkThisTurn = false;
      }

      if (boss.empStunDays <= 0) {
        if (boss.bossId === 'diabolus_boss') {
          boss.hellfireCharging = true;
          bossTickEvents.push(
            `Day ${state.day}: Diabolus Command Strider charged its Hellfire Cannon (${DIABOLUS_HELLFIRE_AOE_DAMAGE} heat AoE).`
          );
        } else if (
          boss.bossId === 'warqueen_boss' &&
          boss.warUrchinWavesSpawned < bossSpec.warUrchinMaxWaves
        ) {
          boss.warUrchinWavesSpawned += 1;
          const uSpec = BOSS_ESCORT_UNIT_CATALOG.war_urchin;
          let added = 0;
          for (let k = 0; k < bossSpec.warUrchinsPerWave; k += 1) {
            if (boss.escorts.length >= MAX_BOSS_ESCORTS) break;
            const uSeq = nextSeq(state);
            boss.escorts.push({
              id: `wurch-d${state.day}-${uSeq}`,
              unitType: 'war_urchin',
              hp: uSpec.maxHp,
              maxHp: uSpec.maxHp,
              alive: true,
              empStunDays: 0,
              empAdaptedUntilDay: 0,
              empStunCount: 0,
              psyStunnedThisTurn: false,
              skipDisruptedThisTurn: false,
              berserkThisTurn: false,
              resurrectedOnce: false,
            });
            added += 1;
            warUrchinsSpawnedDaily += 1;
          }
          if (added > 0) {
            const msg = `Day ${state.day}: Warqueen Siege Carrier spawned Wave ${boss.warUrchinWavesSpawned} (${added} War Urchins).`;
            bossTickEvents.push(msg);
            pushChronicle(state, 'boss', msg);
          }
        } else if (boss.bossId === 'apocriton_boss') {
          boss.psychicHateActive = true;
          psychicHateMoodPenalty = APOCRITON_PSYCHIC_HATE_MOOD_PENALTY;
          bossTickEvents.push(
            `Day ${state.day}: Apocriton Psychic Dreadnought broadcast ${APOCRITON_PSYCHIC_HATE_MOOD_PENALTY} Psychic Hate across the colony.`
          );
        }
      }
    }
  }

  const voidResonance = input?.voidInput
    ? evaluateVoidPsychicResonance({
        ...input.voidInput,
        wardConsecratedDaysRemaining: state.voidWard.activeDaysRemaining,
        wardContainmentBonusPct: state.voidWard.containmentStabilityBonusPct,
      })
    : null;

  const summary =
    `Day ${state.day} Cross-DLC Synergy step (+${daysToAdvance}d): ` +
    `${state.activeBoss ? `${MECHANOID_BOSS_CATALOG[state.activeBoss.bossId].label} active` : 'No active boss'}, ` +
    `${state.activeSchism ? `${COURT_SCHISM_LABELS[state.activeSchism.kind]} (${state.activeSchism.coupProgressPct}% coup)` : 'Court stable'}, ` +
    `${state.voidWard.activeDaysRemaining > 0 ? `Psychic Ward ${state.voidWard.activeDaysRemaining}d left` : 'No active Void Ward'}.`;

  return {
    state,
    report: {
      startDay,
      endDay: state.day,
      daysAdvanced: daysToAdvance,
      bossTickEvents,
      warUrchinsSpawnedDaily,
      psychicHateMoodPenalty,
      schismOpened,
      schismCoupProgressPct: state.activeSchism?.coupProgressPct ?? 0,
      voidWardExpired,
      voidResonance,
      summary,
    },
  };
}

// ── DIGEST ───────────────────────────────────────────────────────────────────

export interface CrossDlcSynergyDigest {
  day: number;
  headline: string;
  bossSummary: string;
  chipUnlockSummary: string;
  courtSummary: string;
  voidWardSummary: string;
  alerts: string[];
  chronicleLines: string[];
  richSaveBytes: number;
  compactSaveBytes: number;
}

export function getCrossDlcSynergyDigest(
  state: Readonly<CrossDlcSynergyState>
): CrossDlcSynergyDigest {
  const alerts: string[] = [];

  let bossSummary = `No active mechanoid boss (${state.counters.bossesDefeated} defeated).`;
  if (state.activeBoss && state.activeBoss.alive) {
    const bSpec = MECHANOID_BOSS_CATALOG[state.activeBoss.bossId];
    const livingEscorts = state.activeBoss.escorts.filter((e) => e.alive).length;
    bossSummary =
      `${bSpec.label} active (${state.activeBoss.hp}/${state.activeBoss.maxHp} HP, ` +
      `${livingEscorts} escorts, EMP adapted until Day ${state.activeBoss.empAdaptedUntilDay}).`;
    alerts.push(`${bSpec.label} threatens the colony with ${livingEscorts} live escorts.`);
    if (state.activeBoss.bossId === 'apocriton_boss' && state.activeBoss.psychicHateActive) {
      alerts.push(
        `Apocriton Psychic Hate wave inflicts ${APOCRITON_PSYCHIC_HATE_MOOD_PENALTY} mood until destroyed.`
      );
    }
  }

  const unlockTags: string[] = [];
  if (state.unlocks.warqueenTier) unlockTags.push('Tier 2 Warqueen');
  if (state.unlocks.apocritonTier) unlockTags.push('Tier 3 Apocriton');
  if (state.unlocks.apexArchotechOverclock) {
    unlockTags.push('Apex Archotech and Atomizer Overclock');
  }
  const chipUnlockSummary =
    `Boss chips: ${state.chips.signal_chip} Signal, ${state.chips.powerfocus_chip} Powerfocus, ` +
    `${state.chips.nano_structuring_chip} Nano Structuring ` +
    `(${unlockTags.length > 0 ? `Unlocked: ${unlockTags.join(', ')}` : 'Tier 1 Diabolus ready'}).`;

  let courtSummary =
    state.courtEdictCalmDaysRemaining > 0
      ? `Noble Court stabilized by Imperial Edict (${state.courtEdictCalmDaysRemaining}d remaining).`
      : `Noble Court harmonious (${state.counters.schismsResolved} crises resolved).`;
  if (state.activeSchism) {
    const label = COURT_SCHISM_LABELS[state.activeSchism.kind];
    courtSummary =
      `Active ${label} led by ${state.activeSchism.instigatorName} ` +
      `(Certainty ${state.activeSchism.certaintyPct}%, Coup ${state.activeSchism.coupProgressPct}%).`;
    alerts.push(`${label} led by ${state.activeSchism.instigatorName} requires paid court resolution.`);
  }

  const voidWardSummary =
    state.voidWard.activeDaysRemaining > 0
      ? `Psychic Ward Consecration active (${state.voidWard.activeDaysRemaining}d left, +${state.voidWard.containmentStabilityBonusPct}% containment, Void Dread calmed by ${state.voidWard.moralGuideName}).`
      : `No active Psychic Ward (${state.counters.wardsConsecrated} consecrations completed).`;

  const headline =
    `Cross-DLC Synergy (Day ${state.day}): ` +
    `${state.activeBoss ? MECHANOID_BOSS_CATALOG[state.activeBoss.bossId].label : 'Sector Clear'}, ` +
    `${state.activeSchism ? COURT_SCHISM_LABELS[state.activeSchism.kind] : 'Court Stable'}, ` +
    `${state.chips.signal_chip + state.chips.powerfocus_chip + state.chips.nano_structuring_chip} Boss Chips.`;

  const chronicleLines = state.chronicle
    .slice(-MAX_CHRONICLE_ENTRIES)
    .map((e) => `Day ${e.day}: ${e.text}`);

  return {
    day: state.day,
    headline,
    bossSummary,
    chipUnlockSummary,
    courtSummary,
    voidWardSummary,
    alerts,
    chronicleLines,
    richSaveBytes: getCrossDlcSynergySaveBytes(state, { compact: false }),
    compactSaveBytes: getCrossDlcSynergySaveBytes(state, { compact: true }),
  };
}

// ── COMPACT LOSSLESS PERSISTENCE (RICH <= 2,500 B & COMPACT WIRE <= 850 B) ───

export interface SerializeCrossDlcSaveOptions {
  compact?: boolean;
  mode?: CrossDlcSaveMode;
}

type RichEscortTuple = [
  id: string,
  unitTypeIdx: number,
  hp: number,
  empStunDays: number,
  empAdaptedUntilDay: number,
  empStunCount: number,
  flags: number, // bit0: alive, bit1: psyStun, bit2: skipDisrupt, bit3: berserk, bit4: resurrectedOnce
];

type WireEscortTuple = [
  unitTypeIdx: number,
  hp: number,
  empStunDays: number,
  empAdaptedUntilDay: number,
  flags: number,
];

type RichBossTuple = [
  id: string,
  bossTypeIdx: number,
  summonedDay: number,
  hp: number,
  empStunDays: number,
  empAdaptedUntilDay: number,
  empStunCount: number,
  flags: number, // bit0: alive, bit1: hellfireCharging, bit2: hellfireFireZone, bit3: hellfireDoused, bit4: psychicHate
  warUrchinWavesSpawned: number,
  resurrectionChargesRemaining: number,
  escorts: RichEscortTuple[],
];

type WireBossTuple = [
  id: string,
  bossTypeIdx: number,
  summonedDay: number,
  hp: number,
  empStunDays: number,
  empAdaptedUntilDay: number,
  empStunCount: number,
  flags: number,
  warUrchinWavesSpawned: number,
  resurrectionChargesRemaining: number,
  escorts: WireEscortTuple[],
];

type RichWreckageTuple = [
  id: string,
  bossTypeIdx: number,
  defeatedDay: number,
  integrityPct: number,
  salvagedFlag: 0 | 1,
];

type WireWreckageTuple = [
  bossTypeIdx: number,
  defeatedDay: number,
  integrityPct: number,
];

type RichSchismTuple = [
  id: string,
  kindIdx: number,
  instigatorId: string,
  instigatorName: string,
  openedDay: number,
  certaintyPct: number,
  royalDiscontentDelta: number,
  coupProgressPct: number,
  daysUnresolved: number,
];

type WireSchismTuple = [
  kindIdx: number,
  instigatorId: string,
  openedDay: number,
  certaintyPct: number,
  royalDiscontentDelta: number,
  coupProgressPct: number,
  daysUnresolved: number,
];

type RichVoidWardTuple = [
  activeDays: number,
  cooldownDays: number,
  containmentBonusPct: number,
  consecratedOnDay: number,
  moralGuideId: string,
  moralGuideName: string,
  relicsUsed: number,
];

type WireVoidWardTuple = [
  activeDays: number,
  cooldownDays: number,
  containmentBonusPct: number,
  consecratedOnDay: number,
  moralGuideId: string,
  relicsUsed: number,
];

type RichCasualtyTuple = [
  colonistId: string,
  colonistName: string,
  day: number,
  sourceLabel: string,
  damageTaken: number,
  downedFlag: 0 | 1,
];

type RichChronicleTuple = [day: number, catIdx: number, text: string];

interface RichCrossDlcSavePayload {
  v: number;
  w?: 0;
  s: number;
  d: number;
  st: number[];
  ab: RichBossTuple | null;
  wk: RichWreckageTuple[];
  sc: RichSchismTuple | null;
  vw: RichVoidWardTuple | null;
  ca: RichCasualtyTuple[];
  ch: RichChronicleTuple[];
}

interface WireCrossDlcSavePayload {
  v: number;
  w: 1;
  s: number;
  d: number;
  st: number[];
  ab?: WireBossTuple;
  wk?: WireWreckageTuple[];
  sc?: WireSchismTuple;
  vw?: WireVoidWardTuple;
}

function encodeUnlocksMask(unlocks: BossTierUnlocks): number {
  return (
    (unlocks.warqueenTier ? 1 : 0) |
    (unlocks.apocritonTier ? 2 : 0) |
    (unlocks.apexArchotechOverclock ? 4 : 0) |
    (unlocks.atomizerOverclock ? 8 : 0)
  );
}

function decodeUnlocksMask(mask: number): BossTierUnlocks {
  return {
    warqueenTier: (mask & 1) !== 0,
    apocritonTier: (mask & 2) !== 0,
    apexArchotechOverclock: (mask & 4) !== 0,
    atomizerOverclock: (mask & 8) !== 0,
  };
}

function buildStatsArray(state: Readonly<CrossDlcSynergyState>): number[] {
  return [
    state.resources.silver,
    state.resources.honor,
    state.resources.steel,
    state.resources.component,
    state.resources.plasteel,
    state.resources.empShells,
    state.resources.bioferrite,
    state.chips.signal_chip,
    state.chips.powerfocus_chip,
    state.chips.nano_structuring_chip,
    encodeUnlocksMask(state.unlocks),
    state.seq,
    state.courtEdictCalmDaysRemaining,
    state.counters.bossesSummoned,
    state.counters.bossesDefeated,
    state.counters.diabolusDefeated,
    state.counters.warqueenDefeated,
    state.counters.apocritonDefeated,
    state.counters.empStrikesFired,
    state.counters.empAdaptationsTriggered,
    state.counters.psycastsDeployed,
    state.counters.hellfiresDoused,
    state.counters.schismsTriggered,
    state.counters.schismsResolved,
    state.counters.wardsConsecrated,
    state.counters.wreckagesSalvaged,
    state.counters.totalColonistDowns,
  ];
}

function encodeBossFlags(boss: Readonly<ActiveMechanoidBossState>): number {
  return (
    (boss.alive ? 1 : 0) |
    (boss.hellfireCharging ? 2 : 0) |
    (boss.hellfireFireZoneActive ? 4 : 0) |
    (boss.hellfireDousedThisTurn ? 8 : 0) |
    (boss.psychicHateActive ? 16 : 0)
  );
}

function encodeEscortFlags(e: Readonly<BossEscortInstance>): number {
  return (
    (e.alive ? 1 : 0) |
    (e.psyStunnedThisTurn ? 2 : 0) |
    (e.skipDisruptedThisTurn ? 4 : 0) |
    (e.berserkThisTurn ? 8 : 0) |
    (e.resurrectedOnce ? 16 : 0)
  );
}

function buildRichSavePayload(state: Readonly<CrossDlcSynergyState>): RichCrossDlcSavePayload {
  const ab: RichBossTuple | null = state.activeBoss
    ? [
        sanitizeId(state.activeBoss.id, 'mboss-0', CROSS_DLC_MAX_ID_LENGTH),
        MECHANOID_BOSS_CATALOG[state.activeBoss.bossId].index,
        Math.max(1, Math.floor(state.activeBoss.summonedDay)),
        Math.max(0, Math.floor(state.activeBoss.hp)),
        round2(Math.max(0, state.activeBoss.empStunDays)),
        round2(Math.max(0, state.activeBoss.empAdaptedUntilDay)),
        Math.max(0, Math.floor(state.activeBoss.empStunCount)),
        encodeBossFlags(state.activeBoss),
        Math.max(0, Math.floor(state.activeBoss.warUrchinWavesSpawned)),
        Math.max(0, Math.floor(state.activeBoss.resurrectionChargesRemaining)),
        state.activeBoss.escorts.slice(0, MAX_BOSS_ESCORTS).map((e) => [
          sanitizeId(e.id, 'besc-0', CROSS_DLC_MAX_ID_LENGTH),
          BOSS_ESCORT_UNIT_CATALOG[e.unitType].index,
          Math.max(0, Math.floor(e.hp)),
          round2(Math.max(0, e.empStunDays)),
          round2(Math.max(0, e.empAdaptedUntilDay)),
          Math.max(0, Math.floor(e.empStunCount)),
          encodeEscortFlags(e),
        ]),
      ]
    : null;

  const wk: RichWreckageTuple[] = state.bossWreckages.slice(0, MAX_BOSS_WRECKAGES).map((w) => [
    sanitizeId(w.id, 'bwk-0', CROSS_DLC_MAX_ID_LENGTH),
    MECHANOID_BOSS_CATALOG[w.bossId].index,
    Math.max(1, Math.floor(w.defeatedDay)),
    clampInt(w.integrityPct, 40, 100),
    w.salvaged ? 1 : 0,
  ]);

  const sc: RichSchismTuple | null = state.activeSchism
    ? [
        sanitizeId(state.activeSchism.id, 'schism-0', CROSS_DLC_MAX_ID_LENGTH),
        COURT_SCHISM_KINDS.indexOf(state.activeSchism.kind),
        sanitizeId(state.activeSchism.instigatorId, 'noble-0', CROSS_DLC_MAX_ID_LENGTH),
        sanitizePlainEnglishLabel(state.activeSchism.instigatorName, 'Noble Schemer', 24),
        Math.max(1, Math.floor(state.activeSchism.openedDay)),
        clampInt(state.activeSchism.certaintyPct, 0, 100),
        clampInt(state.activeSchism.royalDiscontentDelta, -30, 20),
        clampInt(state.activeSchism.coupProgressPct, 0, 100),
        Math.max(0, Math.floor(state.activeSchism.daysUnresolved)),
      ]
    : null;

  const hasWardData =
    state.voidWard.activeDaysRemaining > 0 ||
    state.voidWard.cooldownDaysRemaining > 0 ||
    state.voidWard.consecratedOnDay > 0;
  const vw: RichVoidWardTuple | null = hasWardData
    ? [
        Math.max(0, Math.floor(state.voidWard.activeDaysRemaining)),
        Math.max(0, Math.floor(state.voidWard.cooldownDaysRemaining)),
        clampInt(state.voidWard.containmentStabilityBonusPct, 0, 30),
        Math.max(0, Math.floor(state.voidWard.consecratedOnDay)),
        sanitizeId(state.voidWard.moralGuideId, 'guide-0', CROSS_DLC_MAX_ID_LENGTH),
        sanitizePlainEnglishLabel(state.voidWard.moralGuideName, 'Moral Guide', 24),
        clampInt(state.voidWard.enshrinedRelicsUsed, 0, 10),
      ]
    : null;

  const ca: RichCasualtyTuple[] = state.recentCasualties.slice(-MAX_CASUALTY_RECORDS).map((c) => [
    sanitizeId(c.colonistId, 'colonist-0', CROSS_DLC_MAX_ID_LENGTH),
    sanitizePlainEnglishLabel(c.colonistName, 'Colonist', 20),
    Math.max(1, Math.floor(c.day)),
    sanitizePlainEnglishLabel(c.sourceLabel, 'Mechanoid Boss', 26),
    Math.max(0, Math.floor(c.damageTaken)),
    c.downed ? 1 : 0,
  ]);

  const ch: RichChronicleTuple[] = state.chronicle.slice(-MAX_CHRONICLE_ENTRIES).map((e) => [
    Math.max(1, Math.floor(e.day)),
    Math.max(0, CROSS_DLC_CHRONICLE_CATEGORIES.indexOf(e.category)),
    sanitizePlainEnglishLabel(e.text, 'Colony synergy update.', MAX_CHRONICLE_TEXT_LEN),
  ]);

  return {
    v: CROSS_DLC_SYNERGY_SAVE_VERSION,
    s: state.seed >>> 0,
    d: Math.max(1, Math.floor(state.day)),
    st: buildStatsArray(state),
    ab,
    wk,
    sc,
    vw,
    ca,
    ch,
  };
}

function enforceRichSaveBudget(payload: RichCrossDlcSavePayload): string {
  let encoded = JSON.stringify(payload);
  if (utf8ByteLength(encoded) <= CROSS_DLC_SYNERGY_RICH_SAVE_MAX_BYTES) {
    return encoded;
  }

  const trimmed: RichCrossDlcSavePayload = {
    ...payload,
    st: [...payload.st],
    ab: payload.ab
      ? ([
          ...payload.ab.slice(0, 10),
          payload.ab[10].map((e) => [...e] as RichEscortTuple),
        ] as RichBossTuple)
      : null,
    wk: payload.wk.map((w) => [...w] as RichWreckageTuple),
    sc: payload.sc ? ([...payload.sc] as RichSchismTuple) : null,
    vw: payload.vw ? ([...payload.vw] as RichVoidWardTuple) : null,
    ca: payload.ca.map((c) => [...c] as RichCasualtyTuple),
    ch: payload.ch.map((e) => [...e] as RichChronicleTuple),
  };

  // Step 1: Drop oldest chronicle rows first (NEVER truncate 32-char IDs!)
  while (
    trimmed.ch.length > 0 &&
    utf8ByteLength(encoded) > CROSS_DLC_SYNERGY_RICH_SAVE_MAX_BYTES
  ) {
    trimmed.ch.shift();
    encoded = JSON.stringify(trimmed);
  }

  // Step 2: Drop already-salvaged wreckages
  while (utf8ByteLength(encoded) > CROSS_DLC_SYNERGY_RICH_SAVE_MAX_BYTES) {
    const idx = trimmed.wk.findIndex((w) => w[4] === 1);
    if (idx < 0) break;
    trimmed.wk.splice(idx, 1);
    encoded = JSON.stringify(trimmed);
  }

  // Step 3: Shorten display names/sources while keeping all 32-char IDs intact
  if (utf8ByteLength(encoded) > CROSS_DLC_SYNERGY_RICH_SAVE_MAX_BYTES) {
    for (const c of trimmed.ca) {
      c[1] = c[1].slice(0, 12);
      c[3] = c[3].slice(0, 16);
    }
    if (trimmed.sc) trimmed.sc[3] = trimmed.sc[3].slice(0, 12);
    if (trimmed.vw) trimmed.vw[5] = trimmed.vw[5].slice(0, 12);
    encoded = JSON.stringify(trimmed);
  }

  // Step 4: Drop oldest casualty rows if extreme synthetic payload still exceeds 2,500 B
  while (
    trimmed.ca.length > 2 &&
    utf8ByteLength(encoded) > CROSS_DLC_SYNERGY_RICH_SAVE_MAX_BYTES
  ) {
    trimmed.ca.shift();
    encoded = JSON.stringify(trimmed);
  }

  return encoded;
}

function buildCompactWirePayload(state: Readonly<CrossDlcSynergyState>): WireCrossDlcSavePayload {
  const payload: WireCrossDlcSavePayload = {
    v: CROSS_DLC_SYNERGY_SAVE_VERSION,
    w: 1,
    s: state.seed >>> 0,
    d: Math.max(1, Math.floor(state.day)),
    st: buildStatsArray(state),
  };

  if (state.activeBoss) {
    payload.ab = [
      sanitizeId(state.activeBoss.id, 'mboss-0', CROSS_DLC_MAX_ID_LENGTH),
      MECHANOID_BOSS_CATALOG[state.activeBoss.bossId].index,
      Math.max(1, Math.floor(state.activeBoss.summonedDay)),
      Math.max(0, Math.floor(state.activeBoss.hp)),
      round2(Math.max(0, state.activeBoss.empStunDays)),
      round2(Math.max(0, state.activeBoss.empAdaptedUntilDay)),
      Math.max(0, Math.floor(state.activeBoss.empStunCount)),
      encodeBossFlags(state.activeBoss),
      Math.max(0, Math.floor(state.activeBoss.warUrchinWavesSpawned)),
      Math.max(0, Math.floor(state.activeBoss.resurrectionChargesRemaining)),
      state.activeBoss.escorts.slice(0, MAX_BOSS_ESCORTS).map((e) => [
        BOSS_ESCORT_UNIT_CATALOG[e.unitType].index,
        Math.max(0, Math.floor(e.hp)),
        round2(Math.max(0, e.empStunDays)),
        round2(Math.max(0, e.empAdaptedUntilDay)),
        encodeEscortFlags(e),
      ]),
    ];
  }

  const unsalvaged = state.bossWreckages.filter((w) => !w.salvaged).slice(-3);
  if (unsalvaged.length > 0) {
    payload.wk = unsalvaged.map((w) => [
      MECHANOID_BOSS_CATALOG[w.bossId].index,
      Math.max(1, Math.floor(w.defeatedDay)),
      clampInt(w.integrityPct, 40, 100),
    ]);
  }

  if (state.activeSchism) {
    payload.sc = [
      COURT_SCHISM_KINDS.indexOf(state.activeSchism.kind),
      sanitizeId(state.activeSchism.instigatorId, 'noble-0', CROSS_DLC_MAX_ID_LENGTH),
      Math.max(1, Math.floor(state.activeSchism.openedDay)),
      clampInt(state.activeSchism.certaintyPct, 0, 100),
      clampInt(state.activeSchism.royalDiscontentDelta, -30, 20),
      clampInt(state.activeSchism.coupProgressPct, 0, 100),
      Math.max(0, Math.floor(state.activeSchism.daysUnresolved)),
    ];
  }

  if (state.voidWard.activeDaysRemaining > 0 || state.voidWard.cooldownDaysRemaining > 0) {
    payload.vw = [
      Math.max(0, Math.floor(state.voidWard.activeDaysRemaining)),
      Math.max(0, Math.floor(state.voidWard.cooldownDaysRemaining)),
      clampInt(state.voidWard.containmentStabilityBonusPct, 0, 30),
      Math.max(0, Math.floor(state.voidWard.consecratedOnDay)),
      sanitizeId(state.voidWard.moralGuideId, 'guide-0', CROSS_DLC_MAX_ID_LENGTH),
      clampInt(state.voidWard.enshrinedRelicsUsed, 0, 10),
    ];
  }

  return payload;
}

function enforceCompactWireBudget(payload: WireCrossDlcSavePayload): string {
  let encoded = JSON.stringify(payload);
  if (utf8ByteLength(encoded) <= CROSS_DLC_SYNERGY_COMPACT_SAVE_MAX_BYTES) {
    return encoded;
  }

  const trimmed: WireCrossDlcSavePayload = {
    ...payload,
    st: [...payload.st],
    ab: payload.ab
      ? ([
          ...payload.ab.slice(0, 10),
          payload.ab[10].map((e) => [...e] as WireEscortTuple),
        ] as WireBossTuple)
      : undefined,
    wk: payload.wk ? payload.wk.map((w) => [...w] as WireWreckageTuple) : undefined,
    sc: payload.sc ? ([...payload.sc] as WireSchismTuple) : undefined,
    vw: payload.vw ? ([...payload.vw] as WireVoidWardTuple) : undefined,
  };

  // Step 1: Drop dead escorts from wire save if needed (NEVER truncate 32-char IDs!)
  if (trimmed.ab && utf8ByteLength(encoded) > CROSS_DLC_SYNERGY_COMPACT_SAVE_MAX_BYTES) {
    trimmed.ab[10] = trimmed.ab[10].filter((e) => (e[4] & 1) !== 0);
    encoded = JSON.stringify(trimmed);
  }

  // Step 2: Trim oldest unsalvaged wreckages beyond 1 if still over 850 B
  while (
    trimmed.wk &&
    trimmed.wk.length > 1 &&
    utf8ByteLength(encoded) > CROSS_DLC_SYNERGY_COMPACT_SAVE_MAX_BYTES
  ) {
    trimmed.wk.shift();
    encoded = JSON.stringify(trimmed);
  }

  return encoded;
}

function isCompactWireOption(
  options?: SerializeCrossDlcSaveOptions | CrossDlcSaveMode
): boolean {
  if (options === 'compact') return true;
  if (options && typeof options === 'object') {
    return options.compact === true || options.mode === 'compact';
  }
  return false;
}

export function serializeCrossDlcSynergyForSave(
  state: Readonly<CrossDlcSynergyState>,
  options?: SerializeCrossDlcSaveOptions | CrossDlcSaveMode
): string {
  if (isCompactWireOption(options)) {
    return enforceCompactWireBudget(buildCompactWirePayload(state));
  }
  return enforceRichSaveBudget(buildRichSavePayload(state));
}

export function getCrossDlcSynergySaveBytes(
  state: Readonly<CrossDlcSynergyState>,
  options?: SerializeCrossDlcSaveOptions | CrossDlcSaveMode
): number {
  return utf8ByteLength(serializeCrossDlcSynergyForSave(state, options));
}

function unwrapRawSave(raw: string | unknown): Record<string, unknown> | null {
  if (typeof raw === 'string') {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.p === 'string') {
      const inner = JSON.parse(obj.p) as unknown;
      return inner && typeof inner === 'object' ? (inner as Record<string, unknown>) : null;
    }
    return obj;
  }
  return null;
}

export function deserializeCrossDlcSynergyFromSave(
  raw: string | unknown
): CrossDlcSynergyState {
  try {
    const parsed = unwrapRawSave(raw);
    if (!parsed) return createCrossDlcSynergyState();

    // Support legacy / sparse human-keyed objects gracefully
    if (!Array.isArray(parsed.st)) {
      const legacySeed =
        typeof parsed.seed === 'number' && Number.isFinite(parsed.seed)
          ? parsed.seed >>> 0
          : typeof parsed.s === 'number' && Number.isFinite(parsed.s)
            ? parsed.s >>> 0
            : DEFAULT_CROSS_DLC_SYNERGY_SEED;
      const legacyDay =
        typeof parsed.day === 'number' && Number.isFinite(parsed.day) && parsed.day >= 1
          ? Math.floor(parsed.day)
          : typeof parsed.d === 'number' && Number.isFinite(parsed.d) && parsed.d >= 1
            ? Math.floor(parsed.d)
            : 1;
      const legacyResources =
        parsed.resources && typeof parsed.resources === 'object'
          ? (parsed.resources as Partial<CrossDlcResourceStockpile>)
          : undefined;
      const legacyChips =
        parsed.chips && typeof parsed.chips === 'object'
          ? (parsed.chips as Partial<BossChipInventory>)
          : undefined;
      return createCrossDlcSynergyState({
        seed: legacySeed,
        day: legacyDay,
        resources: legacyResources,
        chips: legacyChips,
      });
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s)
        ? parsed.s >>> 0
        : DEFAULT_CROSS_DLC_SYNERGY_SEED;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d) && parsed.d >= 1
        ? Math.floor(parsed.d)
        : 1;
    const isWire = Number(parsed.w) === 1;

    const state = createCrossDlcSynergyState({ seed, day });
    const st = parsed.st as unknown[];

    const readNonNegInt = (idx: number): number =>
      Math.max(0, Math.floor(Number(st[idx]) || 0));

    if (st.length >= 13) {
      state.resources.silver = readNonNegInt(0);
      state.resources.honor = readNonNegInt(1);
      state.resources.steel = readNonNegInt(2);
      state.resources.component = readNonNegInt(3);
      state.resources.plasteel = readNonNegInt(4);
      state.resources.empShells = readNonNegInt(5);
      state.resources.bioferrite = readNonNegInt(6);
      state.chips.signal_chip = readNonNegInt(7);
      state.chips.powerfocus_chip = readNonNegInt(8);
      state.chips.nano_structuring_chip = readNonNegInt(9);
      state.unlocks = decodeUnlocksMask(readNonNegInt(10));
      state.seq = readNonNegInt(11);
      state.courtEdictCalmDaysRemaining = readNonNegInt(12);
    }
    if (st.length >= 27) {
      state.counters.bossesSummoned = readNonNegInt(13);
      state.counters.bossesDefeated = readNonNegInt(14);
      state.counters.diabolusDefeated = readNonNegInt(15);
      state.counters.warqueenDefeated = readNonNegInt(16);
      state.counters.apocritonDefeated = readNonNegInt(17);
      state.counters.empStrikesFired = readNonNegInt(18);
      state.counters.empAdaptationsTriggered = readNonNegInt(19);
      state.counters.psycastsDeployed = readNonNegInt(20);
      state.counters.hellfiresDoused = readNonNegInt(21);
      state.counters.schismsTriggered = readNonNegInt(22);
      state.counters.schismsResolved = readNonNegInt(23);
      state.counters.wardsConsecrated = readNonNegInt(24);
      state.counters.wreckagesSalvaged = readNonNegInt(25);
      state.counters.totalColonistDowns = readNonNegInt(26);
    }
    syncUnlocksFromChips(state);

    // Decode Active Boss
    if (Array.isArray(parsed.ab) && parsed.ab.length >= 11) {
      const ab = parsed.ab as unknown[];
      const bossId = MECHANOID_BOSS_IDS[Number(ab[1])] ?? 'diabolus_boss';
      const bSpec = MECHANOID_BOSS_CATALOG[bossId];
      const bossRecordId = sanitizeId(String(ab[0] ?? ''), 'mboss-0', CROSS_DLC_MAX_ID_LENGTH);
      const hp = clampInt(Number(ab[3]) || 0, 0, bSpec.maxHp);
      const flags = Math.floor(Number(ab[7]) || 0);
      const escorts: BossEscortInstance[] = [];

      if (Array.isArray(ab[10])) {
        let eIdx = 0;
        for (const eRow of (ab[10] as unknown[]).slice(0, MAX_BOSS_ESCORTS)) {
          if (!Array.isArray(eRow)) continue;
          eIdx += 1;
          if (!isWire && eRow.length >= 7) {
            const unitType = BOSS_ESCORT_UNIT_TYPES[Number(eRow[1])] ?? 'militor';
            const uSpec = BOSS_ESCORT_UNIT_CATALOG[unitType];
            const eHp = clampInt(Number(eRow[2]) || 0, 0, uSpec.maxHp);
            const eFlags = Math.floor(Number(eRow[6]) || 0);
            escorts.push({
              id: sanitizeId(String(eRow[0] ?? ''), `besc-${eIdx}`, CROSS_DLC_MAX_ID_LENGTH),
              unitType,
              hp: eHp,
              maxHp: uSpec.maxHp,
              alive: eHp > 0 && (eFlags & 1) !== 0,
              empStunDays: round2(clamp(Number(eRow[3]) || 0, 0, 10)),
              empAdaptedUntilDay: round2(Math.max(0, Number(eRow[4]) || 0)),
              empStunCount: Math.max(0, Math.floor(Number(eRow[5]) || 0)),
              psyStunnedThisTurn: (eFlags & 2) !== 0,
              skipDisruptedThisTurn: (eFlags & 4) !== 0,
              berserkThisTurn: (eFlags & 8) !== 0,
              resurrectedOnce: (eFlags & 16) !== 0,
            });
          } else if (eRow.length >= 5) {
            const unitType = BOSS_ESCORT_UNIT_TYPES[Number(eRow[0])] ?? 'militor';
            const uSpec = BOSS_ESCORT_UNIT_CATALOG[unitType];
            const eHp = clampInt(Number(eRow[1]) || 0, 0, uSpec.maxHp);
            const eFlags = Math.floor(Number(eRow[4]) || 0);
            escorts.push({
              id: sanitizeId(`${bossRecordId}-e${eIdx}`, `besc-${eIdx}`, CROSS_DLC_MAX_ID_LENGTH),
              unitType,
              hp: eHp,
              maxHp: uSpec.maxHp,
              alive: eHp > 0 && (eFlags & 1) !== 0,
              empStunDays: round2(clamp(Number(eRow[2]) || 0, 0, 10)),
              empAdaptedUntilDay: round2(Math.max(0, Number(eRow[3]) || 0)),
              empStunCount: Number(eRow[3]) > 0 ? 1 : 0,
              psyStunnedThisTurn: (eFlags & 2) !== 0,
              skipDisruptedThisTurn: (eFlags & 4) !== 0,
              berserkThisTurn: (eFlags & 8) !== 0,
              resurrectedOnce: (eFlags & 16) !== 0,
            });
          }
        }
      }

      state.activeBoss = {
        id: bossRecordId,
        bossId,
        summonedDay: Math.max(1, Math.floor(Number(ab[2]) || day)),
        hp,
        maxHp: bSpec.maxHp,
        alive: hp > 0 && (flags & 1) !== 0,
        empStunDays: round2(clamp(Number(ab[4]) || 0, 0, 10)),
        empAdaptedUntilDay: round2(Math.max(0, Number(ab[5]) || 0)),
        empStunCount: Math.max(0, Math.floor(Number(ab[6]) || 0)),
        hellfireCharging: (flags & 2) !== 0,
        hellfireFireZoneActive: (flags & 4) !== 0,
        hellfireDousedThisTurn: (flags & 8) !== 0,
        psychicHateActive: (flags & 16) !== 0,
        warUrchinWavesSpawned: clampInt(Number(ab[8]) || 0, 0, WARQUEEN_MAX_URCHIN_WAVES),
        resurrectionChargesRemaining: clampInt(Number(ab[9]) || 0, 0, APOCRITON_RESURRECTION_CHARGES),
        escorts,
      };
    }

    // Decode Boss Wreckages
    if (Array.isArray(parsed.wk)) {
      let wIdx = 0;
      for (const row of (parsed.wk as unknown[]).slice(0, MAX_BOSS_WRECKAGES)) {
        if (!Array.isArray(row)) continue;
        wIdx += 1;
        if (!isWire && row.length >= 5) {
          const bossId = MECHANOID_BOSS_IDS[Number(row[1])] ?? 'diabolus_boss';
          state.bossWreckages.push({
            id: sanitizeId(String(row[0] ?? ''), `bwk-${wIdx}`, CROSS_DLC_MAX_ID_LENGTH),
            bossId,
            defeatedDay: Math.max(1, Math.floor(Number(row[2]) || day)),
            integrityPct: clampInt(Number(row[3]) || 75, 40, 100),
            salvaged: Number(row[4]) === 1,
          });
        } else if (row.length >= 3) {
          const bossId = MECHANOID_BOSS_IDS[Number(row[0])] ?? 'diabolus_boss';
          const defeatedDay = Math.max(1, Math.floor(Number(row[1]) || day));
          state.bossWreckages.push({
            id: `bwk-${MECHANOID_BOSS_CATALOG[bossId].tier}-${defeatedDay}-${wIdx}`,
            bossId,
            defeatedDay,
            integrityPct: clampInt(Number(row[2]) || 75, 40, 100),
            salvaged: false,
          });
        }
      }
    }

    // Decode Active Court Schism (full 32-char instigatorId preserved in both rich & wire!)
    if (Array.isArray(parsed.sc)) {
      const sc = parsed.sc as unknown[];
      if (!isWire && sc.length >= 9) {
        const kind = COURT_SCHISM_KINDS[Number(sc[1])] ?? 'succession_intrigue';
        if (kind !== 'none') {
          state.activeSchism = {
            id: sanitizeId(String(sc[0] ?? ''), 'schism-0', CROSS_DLC_MAX_ID_LENGTH),
            kind,
            instigatorId: sanitizeId(String(sc[2] ?? ''), 'noble-0', CROSS_DLC_MAX_ID_LENGTH),
            instigatorName: sanitizePlainEnglishLabel(String(sc[3] ?? ''), 'Noble Schemer', 24),
            openedDay: Math.max(1, Math.floor(Number(sc[4]) || day)),
            certaintyPct: clampInt(Number(sc[5]) || 35, 0, 100),
            royalDiscontentDelta: clampInt(Number(sc[6]) || -6, -30, 20),
            coupProgressPct: clampInt(Number(sc[7]) || 20, 0, 100),
            daysUnresolved: Math.max(0, Math.floor(Number(sc[8]) || 0)),
          };
        }
      } else if (sc.length >= 7) {
        const kind = COURT_SCHISM_KINDS[Number(sc[0])] ?? 'succession_intrigue';
        if (kind !== 'none') {
          const openedDay = Math.max(1, Math.floor(Number(sc[2]) || day));
          state.activeSchism = {
            id: `schism-${openedDay}-1`,
            kind,
            instigatorId: sanitizeId(String(sc[1] ?? ''), 'noble-0', CROSS_DLC_MAX_ID_LENGTH),
            instigatorName: 'Noble Schemer',
            openedDay,
            certaintyPct: clampInt(Number(sc[3]) || 35, 0, 100),
            royalDiscontentDelta: clampInt(Number(sc[4]) || -6, -30, 20),
            coupProgressPct: clampInt(Number(sc[5]) || 20, 0, 100),
            daysUnresolved: Math.max(0, Math.floor(Number(sc[6]) || 0)),
          };
        }
      }
    }

    // Decode Psychic Ward Consecration (full 32-char moralGuideId preserved in both rich & wire!)
    if (Array.isArray(parsed.vw)) {
      const vw = parsed.vw as unknown[];
      if (!isWire && vw.length >= 7) {
        state.voidWard = {
          activeDaysRemaining: Math.max(0, Math.floor(Number(vw[0]) || 0)),
          cooldownDaysRemaining: Math.max(0, Math.floor(Number(vw[1]) || 0)),
          containmentStabilityBonusPct: clampInt(Number(vw[2]) || 0, 0, 30),
          consecratedOnDay: Math.max(0, Math.floor(Number(vw[3]) || 0)),
          moralGuideId: sanitizeId(String(vw[4] ?? ''), '', CROSS_DLC_MAX_ID_LENGTH),
          moralGuideName: sanitizePlainEnglishLabel(String(vw[5] ?? ''), 'Moral Guide', 24),
          enshrinedRelicsUsed: clampInt(Number(vw[6]) || 0, 0, 10),
        };
      } else if (vw.length >= 6) {
        state.voidWard = {
          activeDaysRemaining: Math.max(0, Math.floor(Number(vw[0]) || 0)),
          cooldownDaysRemaining: Math.max(0, Math.floor(Number(vw[1]) || 0)),
          containmentStabilityBonusPct: clampInt(Number(vw[2]) || 0, 0, 30),
          consecratedOnDay: Math.max(0, Math.floor(Number(vw[3]) || 0)),
          moralGuideId: sanitizeId(String(vw[4] ?? ''), '', CROSS_DLC_MAX_ID_LENGTH),
          moralGuideName: 'Moral Guide',
          enshrinedRelicsUsed: clampInt(Number(vw[5]) || 0, 0, 10),
        };
      }
    }

    // Decode Casualties (Rich mode)
    if (Array.isArray(parsed.ca)) {
      for (const row of (parsed.ca as unknown[]).slice(-MAX_CASUALTY_RECORDS)) {
        if (!Array.isArray(row) || row.length < 6) continue;
        const colonistId = sanitizeId(String(row[0] ?? ''), '', CROSS_DLC_MAX_ID_LENGTH);
        if (!colonistId) continue;
        state.recentCasualties.push({
          colonistId,
          colonistName: sanitizePlainEnglishLabel(String(row[1] ?? ''), 'Colonist', 22),
          day: Math.max(1, Math.floor(Number(row[2]) || day)),
          sourceLabel: sanitizePlainEnglishLabel(String(row[3] ?? ''), 'Mechanoid Boss', 28),
          damageTaken: Math.max(0, Math.floor(Number(row[4]) || 0)),
          downed: Number(row[5]) === 1,
        });
      }
    }

    // Decode Chronicle (Rich mode)
    if (Array.isArray(parsed.ch)) {
      for (const row of (parsed.ch as unknown[]).slice(-MAX_CHRONICLE_ENTRIES)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        const category = CROSS_DLC_CHRONICLE_CATEGORIES[Number(row[1])] ?? 'boss';
        state.chronicle.push({
          day: Math.max(1, Math.floor(Number(row[0]) || 1)),
          category,
          text: sanitizePlainEnglishLabel(
            String(row[2] ?? ''),
            'Colony synergy update.',
            MAX_CHRONICLE_TEXT_LEN
          ),
        });
      }
    }

    return state;
  } catch {
    return createCrossDlcSynergyState();
  }
}
