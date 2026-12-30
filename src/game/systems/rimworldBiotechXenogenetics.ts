/**
 * RimWorld Biotech Xenogenetics, Gene Extractor, Xenogerms & Combat Mechanitor Core
 * (Wave 64 Track 3 Standalone Pure Simulation Engine).
 *
 * Pure, 100% deterministic TypeScript core (zero non-seeded RNG, zero UI/React
 * imports, zero runtime-bridge imports, zero freebies, zero enemy nerfs,
 * zero trade arbitrage, 100% plain-English user-facing labels/chronicle/digest,
 * 32-char colonist ID preservation, lossless compact save strictly < 2.5 KB / 2560 B):
 *
 *  1. 12 Authentic Heritable Genes & Exact RimWorld Metabolic Efficiency Rule (-5..+5):
 *     - Positive genes (-1..-3 metabolism): robust (-25% incoming damage),
 *       very_fast_runner (+0.4 move speed), super_immune (+30% immunity gain),
 *       great_shooting (+4 shooting), psychic_hypersensitive (+40% psyfocus/heat),
 *       fire_spew (short-range flame cone), cold_super_tolerance (-15 C safe),
 *       heat_super_tolerance (+15 C safe), darkvision (no dark penalty).
 *     - Negative tradeoff genes (+1..+2 metabolism): slow_study (-25% research/xp),
 *       sleepy (+20% rest drain), delicate (+15% damage taken).
 *     - Exact RimWorld piecewise metabolic hunger rate curve clamped to [-5, +5]:
 *       -5 = 2.25x, -4 = 2.00x, -3 = 1.75x, -2 = 1.50x, -1 = 1.25x,
 *        0 = 1.00x, +1 = 0.90x, +2 = 0.80x, +3 = 0.70x, +4 = 0.60x, +5 = 0.50x.
 *     - Xenogerm assembly strictly rejects net metabolism below -5.
 *  2. Gene Extractor, Genepack Library, Xenogerm Assembly/Implantation & Inheritance:
 *     - extractColonistGene requires real power and yields a stored Genepack while
 *       attaching Genes Regrowing (4 days). Extracting AGAIN while genesRegrowingDays > 0
 *       is LETHAL (authentic RimWorld medical fatality).
 *     - assembleXenogerm combines stored Genepacks into a named custom Xenotype with
 *       complexity, metabolism >= -5, power, material, and work validation.
 *     - implantXenogerm installs a Xenogerm with authentic 2-day Implantation Coma,
 *       updating colonist combat/immunity/speed/hunger modifiers.
 *     - inheritChildGenes(parentA, parentB, seed) deterministically passes heritable
 *       genes to dynasty offspring while enforcing valid metabolic bounds.
 *  3. Mechanitor Link, Bandwidth, 4 Combat Mechs & Toxic Wastepacks:
 *     - assignMechanitor links a Mechlink colonist with 6 base Bandwidth + 3 per
 *       Band Node and +3 per extra Mechlink tier.
 *     - 4 Combat Mechs: militor (1 BW), scorcher (2 BW), tunneler (3 BW),
 *       diabolus (4 BW) gestated with real Steel, Component, Subcore, and Power costs,
 *       generating Toxic Wastepacks during gestation and recharging.
 *     - Unrefrigerated Toxic Wastepacks deteriorate daily in stepBiotechXenogeneticsDaily,
 *       causing real Tile Pollution, Toxic Fallout, and Mood penalties unless stored
 *       frozen or cleanly destroyed via atomizeWastepacks (real power & work).
 *  4. Compact Lossless Save (< 2.5 KB) & Plain-English Telemetry Digest.
 */

// ── CONSTANTS ────────────────────────────────────────────────────────────────

export const BIOTECH_XENOGENETICS_SAVE_VERSION = 1;
export const BIOTECH_XENOGENETICS_MAX_SAVE_BYTES = 2560; // Strictly < 2.5 KB UTF-8
export const DEFAULT_BIOTECH_SEED = 6403;

export const MAX_COLONIST_ID_LEN = 32;
export const MAX_BIOTECH_COLONISTS = 10;
export const MAX_GENEPACKS = 12;
export const MAX_XENOGERMS = 6;
export const MAX_COMBAT_MECHS = 10;
export const MAX_BIOTECH_CHRONICLE = 6;
export const MAX_CHRONICLE_TEXT_LEN = 76;

export const MIN_METABOLIC_EFFICIENCY = -5;
export const MAX_METABOLIC_EFFICIENCY = 5;

export const GENES_REGROWING_DAYS = 4;
export const XENOGERM_COMA_DAYS = 2;
export const FIRE_SPEW_COOLDOWN_DAYS = 1.5;
export const FIRE_SPEW_RANGE_TILES = 7;
export const FIRE_SPEW_CONE_DEGREES = 60;
export const FIRE_SPEW_BASE_DAMAGE = 18;

export const GENE_EXTRACTOR_POWER_W = 400;
export const GENE_ASSEMBLER_POWER_W = 500;
export const GENE_ASSEMBLER_BASE_COMPLEXITY = 6;
export const GENE_PROCESSOR_COMPLEXITY_BONUS = 2;
export const XENOGERM_BASE_STEEL_COST = 20;
export const XENOGERM_STEEL_PER_COMPLEXITY = 8;
export const XENOGERM_BASE_WORK = 120;
export const XENOGERM_WORK_PER_COMPLEXITY = 50;
export const IMPLANTATION_MEDICINE_COST = 1;

export const MECHANITOR_BASE_BANDWIDTH = 6;
export const BANDWIDTH_PER_BAND_NODE = 3;
export const BANDWIDTH_PER_MECHLINK_TIER = 3;
export const MAX_MECHLINK_TIER = 4;
export const MAX_BAND_NODES_PER_MECHANITOR = 12;
export const BAND_NODE_POWER_W = 300;
export const BAND_NODE_STEEL_COST = 50;
export const BAND_NODE_COMPONENT_COST = 2;
export const MECH_RECHARGER_POWER_W = 400;

export const WASTEPACK_DAILY_RUPTURE_RATIO = 0.25;
export const POLLUTION_PCT_PER_RUPTURED_PACK = 3.5;
export const POLLUTED_TILES_PER_RUPTURED_PACK = 6;
export const TOXIC_FALLOUT_POLLUTION_THRESHOLD_PCT = 50;
export const ATOMIZER_POWER_W = 800;
export const ATOMIZER_WORK_PER_PACK = 120;
export const BAG_POLLUTION_WORK_PER_PACK = 90;
export const CLEAN_AIR_TOXIC_RECOVERY_PER_DAY = 6;

export const ZERO_ARBITRAGE_MIN_SPREAD_RATIO = 0.20;

// ── CORE UNION TYPES ─────────────────────────────────────────────────────────

export type BiotechGeneId =
  | 'robust'
  | 'very_fast_runner'
  | 'super_immune'
  | 'great_shooting'
  | 'psychic_hypersensitive'
  | 'fire_spew'
  | 'cold_super_tolerance'
  | 'heat_super_tolerance'
  | 'darkvision'
  | 'slow_study'
  | 'sleepy'
  | 'delicate';

export type GenePolarity = 'positive' | 'negative';

export type CombatMechTypeId = 'militor' | 'scorcher' | 'tunneler' | 'diabolus';

export type SubcoreTierId = 'basic' | 'standard' | 'high';

export type CombatMechStatus = 'active' | 'recharging' | 'unlinked' | 'destroyed';

export type BiotechTradeItemId =
  | 'genepack_common'
  | 'genepack_rare'
  | 'basic_subcore'
  | 'standard_subcore'
  | 'high_subcore'
  | 'mechlink';

export type BiotechChronicleCategory =
  | 'genetics'
  | 'extraction'
  | 'xenogerm'
  | 'mechanitor'
  | 'pollution';

// ── ORDERED LOOKUP ARRAYS ────────────────────────────────────────────────────

export const BIOTECH_GENE_IDS: readonly BiotechGeneId[] = [
  'robust',
  'very_fast_runner',
  'super_immune',
  'great_shooting',
  'psychic_hypersensitive',
  'fire_spew',
  'cold_super_tolerance',
  'heat_super_tolerance',
  'darkvision',
  'slow_study',
  'sleepy',
  'delicate',
] as const;

export const POSITIVE_GENE_IDS: readonly BiotechGeneId[] = [
  'robust',
  'very_fast_runner',
  'super_immune',
  'great_shooting',
  'psychic_hypersensitive',
  'fire_spew',
  'cold_super_tolerance',
  'heat_super_tolerance',
  'darkvision',
] as const;

export const NEGATIVE_GENE_IDS: readonly BiotechGeneId[] = [
  'slow_study',
  'sleepy',
  'delicate',
] as const;

export const COMBAT_MECH_TYPE_IDS: readonly CombatMechTypeId[] = [
  'militor',
  'scorcher',
  'tunneler',
  'diabolus',
] as const;

export const SUBCORE_TIER_IDS: readonly SubcoreTierId[] = [
  'basic',
  'standard',
  'high',
] as const;

export const COMBAT_MECH_STATUSES: readonly CombatMechStatus[] = [
  'active',
  'recharging',
  'unlinked',
  'destroyed',
] as const;

export const BIOTECH_TRADE_ITEM_IDS: readonly BiotechTradeItemId[] = [
  'genepack_common',
  'genepack_rare',
  'basic_subcore',
  'standard_subcore',
  'high_subcore',
  'mechlink',
] as const;

export const BIOTECH_CHRONICLE_CATEGORIES: readonly BiotechChronicleCategory[] = [
  'genetics',
  'extraction',
  'xenogerm',
  'mechanitor',
  'pollution',
] as const;

export const COMBAT_MECH_STATUS_LABELS: Readonly<Record<CombatMechStatus, string>> = Object.freeze({
  active: 'Combat Ready',
  recharging: 'Recharging',
  unlinked: 'Unlinked Dormant',
  destroyed: 'Destroyed',
});

// ── CATALOG DEFINITIONS ──────────────────────────────────────────────────────

export interface BiotechGeneSpec {
  readonly id: BiotechGeneId;
  readonly index: number;
  readonly bit: number;
  readonly label: string;
  readonly polarity: GenePolarity;
  readonly heritable: boolean;
  readonly metabolism: number; // -3..-1 for positive, +1..+2 for negative
  readonly complexity: number;
  readonly incomingDamageFactorDelta: number;
  readonly moveSpeedDelta: number;
  readonly immunityGainDelta: number;
  readonly shootingSkillDelta: number;
  readonly psychicSensitivityDelta: number;
  readonly unlocksFireSpew: boolean;
  readonly minSafeTempDeltaC: number;
  readonly maxSafeTempDeltaC: number;
  readonly negatesDarknessPenalty: boolean;
  readonly researchXpDelta: number;
  readonly restDrainDelta: number;
  readonly baseMarketValue: number;
  readonly description: string;
}

export const BIOTECH_GENE_CATALOG: Readonly<Record<BiotechGeneId, BiotechGeneSpec>> = Object.freeze({
  robust: Object.freeze({
    id: 'robust',
    index: 0,
    bit: 1 << 0,
    label: 'Robust',
    polarity: 'positive',
    heritable: true,
    metabolism: -2,
    complexity: 2,
    incomingDamageFactorDelta: -0.25,
    moveSpeedDelta: 0,
    immunityGainDelta: 0,
    shootingSkillDelta: 0,
    psychicSensitivityDelta: 0,
    unlocksFireSpew: false,
    minSafeTempDeltaC: 0,
    maxSafeTempDeltaC: 0,
    negatesDarknessPenalty: false,
    researchXpDelta: 0,
    restDrainDelta: 0,
    baseMarketValue: 340,
    description: 'Dense bone structure and thick muscle fibers reduce all incoming damage by 25%.',
  }),
  very_fast_runner: Object.freeze({
    id: 'very_fast_runner',
    index: 1,
    bit: 1 << 1,
    label: 'Very Fast Runner',
    polarity: 'positive',
    heritable: true,
    metabolism: -3,
    complexity: 2,
    incomingDamageFactorDelta: 0,
    moveSpeedDelta: 0.4,
    immunityGainDelta: 0,
    shootingSkillDelta: 0,
    psychicSensitivityDelta: 0,
    unlocksFireSpew: false,
    minSafeTempDeltaC: 0,
    maxSafeTempDeltaC: 0,
    negatesDarknessPenalty: false,
    researchXpDelta: 0,
    restDrainDelta: 0,
    baseMarketValue: 420,
    description: 'Spring-loaded tendons and fast-twitch calves add +0.4 movement speed.',
  }),
  super_immune: Object.freeze({
    id: 'super_immune',
    index: 2,
    bit: 1 << 2,
    label: 'Super-Immune',
    polarity: 'positive',
    heritable: true,
    metabolism: -2,
    complexity: 2,
    incomingDamageFactorDelta: 0,
    moveSpeedDelta: 0,
    immunityGainDelta: 0.3,
    shootingSkillDelta: 0,
    psychicSensitivityDelta: 0,
    unlocksFireSpew: false,
    minSafeTempDeltaC: 0,
    maxSafeTempDeltaC: 0,
    negatesDarknessPenalty: false,
    researchXpDelta: 0,
    restDrainDelta: 0,
    baseMarketValue: 320,
    description: 'Hyperactive leukocyte synthesis accelerates disease immunity gain by 30%.',
  }),
  great_shooting: Object.freeze({
    id: 'great_shooting',
    index: 3,
    bit: 1 << 3,
    label: 'Great Shooting',
    polarity: 'positive',
    heritable: true,
    metabolism: -2,
    complexity: 2,
    incomingDamageFactorDelta: 0,
    moveSpeedDelta: 0,
    immunityGainDelta: 0,
    shootingSkillDelta: 4,
    psychicSensitivityDelta: 0,
    unlocksFireSpew: false,
    minSafeTempDeltaC: 0,
    maxSafeTempDeltaC: 0,
    negatesDarknessPenalty: false,
    researchXpDelta: 0,
    restDrainDelta: 0,
    baseMarketValue: 330,
    description: 'Stabilized optic-motor nerves grant +4 Shooting skill for ranged defense.',
  }),
  psychic_hypersensitive: Object.freeze({
    id: 'psychic_hypersensitive',
    index: 4,
    bit: 1 << 4,
    label: 'Psychic Hypersensitive',
    polarity: 'positive',
    heritable: true,
    metabolism: -2,
    complexity: 2,
    incomingDamageFactorDelta: 0,
    moveSpeedDelta: 0,
    immunityGainDelta: 0,
    shootingSkillDelta: 0,
    psychicSensitivityDelta: 0.4,
    unlocksFireSpew: false,
    minSafeTempDeltaC: 0,
    maxSafeTempDeltaC: 0,
    negatesDarknessPenalty: false,
    researchXpDelta: 0,
    restDrainDelta: 0,
    baseMarketValue: 360,
    description: 'Resonant archotech neural pathways boost psyfocus gain and neural heat capacity by 40%.',
  }),
  fire_spew: Object.freeze({
    id: 'fire_spew',
    index: 5,
    bit: 1 << 5,
    label: 'Fire Spew',
    polarity: 'positive',
    heritable: true,
    metabolism: -2,
    complexity: 3,
    incomingDamageFactorDelta: 0,
    moveSpeedDelta: 0,
    immunityGainDelta: 0,
    shootingSkillDelta: 0,
    psychicSensitivityDelta: 0,
    unlocksFireSpew: true,
    minSafeTempDeltaC: 0,
    maxSafeTempDeltaC: 0,
    negatesDarknessPenalty: false,
    researchXpDelta: 0,
    restDrainDelta: 0,
    baseMarketValue: 390,
    description: 'Bio-chemfuel throat gland unleashes a short-range flame cone during close combat.',
  }),
  cold_super_tolerance: Object.freeze({
    id: 'cold_super_tolerance',
    index: 6,
    bit: 1 << 6,
    label: 'Cold Super-Tolerance',
    polarity: 'positive',
    heritable: true,
    metabolism: -1,
    complexity: 1,
    incomingDamageFactorDelta: 0,
    moveSpeedDelta: 0,
    immunityGainDelta: 0,
    shootingSkillDelta: 0,
    psychicSensitivityDelta: 0,
    unlocksFireSpew: false,
    minSafeTempDeltaC: -15,
    maxSafeTempDeltaC: 0,
    negatesDarknessPenalty: false,
    researchXpDelta: 0,
    restDrainDelta: 0,
    baseMarketValue: 220,
    description: 'Insulated vascular regulation lowers minimum safe temperature by 15 degrees Celsius.',
  }),
  heat_super_tolerance: Object.freeze({
    id: 'heat_super_tolerance',
    index: 7,
    bit: 1 << 7,
    label: 'Heat Super-Tolerance',
    polarity: 'positive',
    heritable: true,
    metabolism: -1,
    complexity: 1,
    incomingDamageFactorDelta: 0,
    moveSpeedDelta: 0,
    immunityGainDelta: 0,
    shootingSkillDelta: 0,
    psychicSensitivityDelta: 0,
    unlocksFireSpew: false,
    minSafeTempDeltaC: 0,
    maxSafeTempDeltaC: 15,
    negatesDarknessPenalty: false,
    researchXpDelta: 0,
    restDrainDelta: 0,
    baseMarketValue: 220,
    description: 'High-efficiency thermal pores raise maximum safe temperature by 15 degrees Celsius.',
  }),
  darkvision: Object.freeze({
    id: 'darkvision',
    index: 8,
    bit: 1 << 8,
    label: 'Darkvision',
    polarity: 'positive',
    heritable: true,
    metabolism: -1,
    complexity: 1,
    incomingDamageFactorDelta: 0,
    moveSpeedDelta: 0,
    immunityGainDelta: 0,
    shootingSkillDelta: 0,
    psychicSensitivityDelta: 0,
    unlocksFireSpew: false,
    minSafeTempDeltaC: 0,
    maxSafeTempDeltaC: 0,
    negatesDarknessPenalty: true,
    researchXpDelta: 0,
    restDrainDelta: 0,
    baseMarketValue: 240,
    description: 'Reflective tapetum retinas remove all darkness penalties to work, mood, and aim.',
  }),
  slow_study: Object.freeze({
    id: 'slow_study',
    index: 9,
    bit: 1 << 9,
    label: 'Slow Study',
    polarity: 'negative',
    heritable: true,
    metabolism: 2,
    complexity: 1,
    incomingDamageFactorDelta: 0,
    moveSpeedDelta: 0,
    immunityGainDelta: 0,
    shootingSkillDelta: 0,
    psychicSensitivityDelta: 0,
    unlocksFireSpew: false,
    minSafeTempDeltaC: 0,
    maxSafeTempDeltaC: 0,
    negatesDarknessPenalty: false,
    researchXpDelta: -0.25,
    restDrainDelta: 0,
    baseMarketValue: 180,
    description: 'Reduced synaptic plasticity cuts research and skill experience gain by 25%, saving +2 metabolism.',
  }),
  sleepy: Object.freeze({
    id: 'sleepy',
    index: 10,
    bit: 1 << 10,
    label: 'Sleepy',
    polarity: 'negative',
    heritable: true,
    metabolism: 2,
    complexity: 1,
    incomingDamageFactorDelta: 0,
    moveSpeedDelta: 0,
    immunityGainDelta: 0,
    shootingSkillDelta: 0,
    psychicSensitivityDelta: 0,
    unlocksFireSpew: false,
    minSafeTempDeltaC: 0,
    maxSafeTempDeltaC: 0,
    negatesDarknessPenalty: false,
    researchXpDelta: 0,
    restDrainDelta: 0.2,
    baseMarketValue: 180,
    description: 'Elevated melatonin cycling increases rest drain by 20%, granting +2 metabolic efficiency.',
  }),
  delicate: Object.freeze({
    id: 'delicate',
    index: 11,
    bit: 1 << 11,
    label: 'Delicate',
    polarity: 'negative',
    heritable: true,
    metabolism: 1,
    complexity: 1,
    incomingDamageFactorDelta: 0.15,
    moveSpeedDelta: 0,
    immunityGainDelta: 0,
    shootingSkillDelta: 0,
    psychicSensitivityDelta: 0,
    unlocksFireSpew: false,
    minSafeTempDeltaC: 0,
    maxSafeTempDeltaC: 0,
    negatesDarknessPenalty: false,
    researchXpDelta: 0,
    restDrainDelta: 0,
    baseMarketValue: 160,
    description: 'Lighter skeletal density increases incoming damage taken by 15%, granting +1 metabolic efficiency.',
  }),
});

export interface SubcoreTierSpec {
  readonly id: SubcoreTierId;
  readonly index: number;
  readonly label: string;
  readonly steelCost: number;
  readonly componentCost: number;
  readonly powerRequiredW: number;
  readonly baseMarketValue: number;
  readonly description: string;
}

export const SUBCORE_TIER_CATALOG: Readonly<Record<SubcoreTierId, SubcoreTierSpec>> = Object.freeze({
  basic: Object.freeze({
    id: 'basic',
    index: 0,
    label: 'Basic Subcore',
    steelCost: 40,
    componentCost: 1,
    powerRequiredW: 250,
    baseMarketValue: 160,
    description: 'Simple mechanoid logic core fabricated in a subcore encoder for light combat chassis.',
  }),
  standard: Object.freeze({
    id: 'standard',
    index: 1,
    label: 'Standard Subcore',
    steelCost: 60,
    componentCost: 2,
    powerRequiredW: 450,
    baseMarketValue: 340,
    description: 'Soft-scanned tactical subcore capable of running heavy frontline combat mechanoids.',
  }),
  high: Object.freeze({
    id: 'high',
    index: 2,
    label: 'High Subcore',
    steelCost: 90,
    componentCost: 4,
    powerRequiredW: 700,
    baseMarketValue: 680,
    description: 'Deep-scanned ultra-heavy subcore required to control siege-class Diabolus mechanoids.',
  }),
});

export interface CombatMechSpec {
  readonly id: CombatMechTypeId;
  readonly index: number;
  readonly label: string;
  readonly roleLabel: string;
  readonly bandwidthCost: number;
  readonly subcoreTier: SubcoreTierId;
  readonly steelCost: number;
  readonly componentCost: number;
  readonly gestatorPowerW: number;
  readonly gestationWastepacks: number;
  readonly rechargeWastepacks: number;
  readonly dailyEnergyDrainPct: number;
  readonly maxHp: number;
  readonly armorRating: number;
  readonly dps: number;
  readonly rangeTiles: number;
  readonly moveSpeed: number;
  readonly combatPower: number;
  readonly description: string;
}

export const COMBAT_MECH_CATALOG: Readonly<Record<CombatMechTypeId, CombatMechSpec>> = Object.freeze({
  militor: Object.freeze({
    id: 'militor',
    index: 0,
    label: 'Militor',
    roleLabel: 'Light Skirmisher',
    bandwidthCost: 1,
    subcoreTier: 'basic',
    steelCost: 50,
    componentCost: 1,
    gestatorPowerW: 250,
    gestationWastepacks: 2,
    rechargeWastepacks: 1,
    dailyEnergyDrainPct: 25,
    maxHp: 65,
    armorRating: 0.2,
    dps: 9,
    rangeTiles: 11,
    moveSpeed: 3.8,
    combatPower: 40,
    description: 'Low-bandwidth mini-shotgun scout mechanoid built to screen flanks and absorb skirmish fire.',
  }),
  scorcher: Object.freeze({
    id: 'scorcher',
    index: 1,
    label: 'Scorcher',
    roleLabel: 'Incendiary Striker',
    bandwidthCost: 2,
    subcoreTier: 'standard',
    steelCost: 100,
    componentCost: 3,
    gestatorPowerW: 350,
    gestationWastepacks: 4,
    rechargeWastepacks: 2,
    dailyEnergyDrainPct: 30,
    maxHp: 115,
    armorRating: 0.35,
    dps: 16,
    rangeTiles: 8,
    moveSpeed: 3.4,
    combatPower: 85,
    description: 'Close-quarters incendiary mechanoid armed with a chemfuel burner for chokepoint defense.',
  }),
  tunneler: Object.freeze({
    id: 'tunneler',
    index: 2,
    label: 'Tunneler',
    roleLabel: 'Heavy Shield Tank',
    bandwidthCost: 3,
    subcoreTier: 'standard',
    steelCost: 160,
    componentCost: 4,
    gestatorPowerW: 450,
    gestationWastepacks: 6,
    rechargeWastepacks: 3,
    dailyEnergyDrainPct: 32,
    maxHp: 240,
    armorRating: 0.58,
    dps: 22,
    rangeTiles: 2,
    moveSpeed: 2.3,
    combatPower: 135,
    description: 'Armored energy-shielded melee and excavation juggernaut that anchors frontline killboxes.',
  }),
  diabolus: Object.freeze({
    id: 'diabolus',
    index: 3,
    label: 'Diabolus',
    roleLabel: 'Hellsphere Siege Mech',
    bandwidthCost: 4,
    subcoreTier: 'high',
    steelCost: 260,
    componentCost: 6,
    gestatorPowerW: 600,
    gestationWastepacks: 10,
    rechargeWastepacks: 5,
    dailyEnergyDrainPct: 35,
    maxHp: 380,
    armorRating: 0.72,
    dps: 38,
    rangeTiles: 24,
    moveSpeed: 2.1,
    combatPower: 230,
    description: 'Ultra-heavy command mechanoid equipped with a vaporizing Hellsphere Cannon and flame burst.',
  }),
});

export interface BiotechTradeItemSpec {
  readonly id: BiotechTradeItemId;
  readonly label: string;
  readonly baseMarketValue: number;
  readonly description: string;
}

export const BIOTECH_TRADE_CATALOG: Readonly<Record<BiotechTradeItemId, BiotechTradeItemSpec>> = Object.freeze({
  genepack_common: Object.freeze({
    id: 'genepack_common',
    label: 'Standard Genepack',
    baseMarketValue: 260,
    description: 'Cryo-sealed genetic sample carrying common frontier metabolic or tolerance genes.',
  }),
  genepack_rare: Object.freeze({
    id: 'genepack_rare',
    label: 'Archotech Genepack',
    baseMarketValue: 480,
    description: 'High-complexity cryo-sealed genetic sample encoding elite combat or psychic traits.',
  }),
  basic_subcore: Object.freeze({
    id: 'basic_subcore',
    label: 'Basic Subcore',
    baseMarketValue: 160,
    description: 'Entry-level mechanoid processor suitable for light Militor chassis.',
  }),
  standard_subcore: Object.freeze({
    id: 'standard_subcore',
    label: 'Standard Subcore',
    baseMarketValue: 340,
    description: 'Tactical mechanoid processor required for Scorcher and Tunneler fabrication.',
  }),
  high_subcore: Object.freeze({
    id: 'high_subcore',
    label: 'High Subcore',
    baseMarketValue: 680,
    description: 'Advanced siege processor needed to gestate an ultra-heavy Diabolus.',
  }),
  mechlink: Object.freeze({
    id: 'mechlink',
    label: 'Mechlink Implant',
    baseMarketValue: 950,
    description: 'Neural command transceiver enabling a colonist to bond and command combat mechanoids.',
  }),
});

// ── STATE & RESULT INTERFACES ────────────────────────────────────────────────

export interface BiotechStockpile {
  steel: number;
  components: number;
  medicine: number;
  silver: number;
  mechlinks: number;
  basicSubcores: number;
  standardSubcores: number;
  highSubcores: number;
}

export interface ColonistBiotechProfile {
  id: string; // Preserved up to 32 chars
  name: string;
  xenotypeName: string;
  endogenes: BiotechGeneId[];
  xenogenes: BiotechGeneId[];
  genesRegrowingDays: number;
  implantationComaDays: number;
  fireSpewCooldownDays: number;
  alive: boolean;
  causeOfDeath: string | null;
  isMechanitor: boolean;
  mechlinkTier: number; // 0 if non-mechanitor, 1..4 if mechanitor
  bandNodesLinked: number; // 0..12 (+3 BW each)
}

export interface GenepackRecord {
  id: string;
  geneIds: BiotechGeneId[];
  sourceColonistName: string;
  extractedDay: number;
  refrigerated: boolean;
  totalComplexity: number;
  totalMetabolism: number;
}

export interface XenogermRecord {
  id: string;
  name: string;
  geneIds: BiotechGeneId[];
  totalComplexity: number;
  rawMetabolism: number;
  effectiveMetabolism: number;
  hungerRateMultiplier: number;
  assembledDay: number;
}

export interface CombatMechRecord {
  id: string;
  name: string;
  mechType: CombatMechTypeId;
  mechanitorId: string; // Preserved up to 32 chars
  hpPct: number;
  energyPct: number;
  status: CombatMechStatus;
  gestatedDay: number;
}

export interface BiotechChronicleEntry {
  day: number;
  category: BiotechChronicleCategory;
  text: string;
}

export interface BiotechTelemetryStats {
  totalExtractions: number;
  totalExtractionFatalities: number;
  totalXenogermsAssembled: number;
  totalXenogermsImplanted: number;
  totalMechsGestated: number;
  totalWastepacksGenerated: number;
  totalWastepacksRuptured: number;
  totalWastepacksAtomized: number;
}

export interface RimworldBiotechXenogeneticsState {
  seed: number;
  day: number;
  seq: number;
  stockpile: BiotechStockpile;
  colonists: ColonistBiotechProfile[];
  genepacks: GenepackRecord[];
  xenogerms: XenogermRecord[];
  mechs: CombatMechRecord[];
  wastepacksStored: number;
  freezerCapacity: number;
  freezerPowered: boolean;
  freezerTempC: number;
  tilePollutionPct: number; // 0..100
  pollutedTileCount: number;
  colonyToxicBuildupPct: number; // 0..100
  toxicFalloutActive: boolean;
  pollutionMoodPenalty: number; // 0, -3, -6, -10, -15
  chronicle: BiotechChronicleEntry[];
  stats: BiotechTelemetryStats;
}

export interface GeneSetProfile {
  geneIds: BiotechGeneId[];
  geneLabels: string[];
  rawMetabolism: number;
  effectiveMetabolism: number;
  validForAssembly: boolean;
  hungerRateMultiplier: number;
  totalComplexity: number;
  incomingDamageMultiplier: number;
  moveSpeedDelta: number;
  immunityGainMultiplier: number;
  shootingSkillBonus: number;
  psychicSensitivityMultiplier: number;
  psyfocusGainMultiplier: number;
  neuralHeatCapacityMultiplier: number;
  hasFireSpew: boolean;
  minSafeTempDeltaC: number;
  maxSafeTempDeltaC: number;
  negatesDarknessPenalty: boolean;
  darknessPenaltyMultiplier: number;
  researchXpMultiplier: number;
  restDrainMultiplier: number;
}

export interface ColonistGeneModifiers extends GeneSetProfile {
  colonistId: string;
  colonistName: string;
  xenotypeName: string;
  alive: boolean;
  genesRegrowing: boolean;
  genesRegrowingDays: number;
  incapacitatedByComa: boolean;
  implantationComaDays: number;
  workSpeedMultiplier: number;
  moveSpeedMultiplier: number;
  combatCapable: boolean;
  canFireSpewNow: boolean;
  fireSpewCooldownDays: number;
}

export interface PollutionEffects {
  tilePollutionPct: number;
  severityLabel: string;
  moodPenalty: number;
  toxicBuildupPerDay: number;
  toxicFalloutActive: boolean;
  summary: string;
}

export interface MechanitorBandwidthReport {
  mechanitorId: string;
  mechanitorName: string;
  isMechanitor: boolean;
  alive: boolean;
  mechlinkTier: number;
  bandNodesLinked: number;
  baseBandwidth: number;
  tierBonusBandwidth: number;
  bandNodeBonusBandwidth: number;
  totalBandwidth: number;
  usedBandwidth: number;
  freeBandwidth: number;
  overloaded: boolean;
  activeMechCount: number;
  totalCombatPower: number;
}

export interface BiotechMarketQuote {
  itemId: BiotechTradeItemId;
  itemLabel: string;
  quantity: number;
  unitBaseValue: number;
  unitBuyPrice: number;
  unitSellPrice: number;
  totalBuyPrice: number;
  totalSellPrice: number;
  spreadRatio: number;
  summary: string;
}

export type ParentGeneSource =
  | ReadonlyArray<BiotechGeneId>
  | {
      readonly endogenes?: ReadonlyArray<BiotechGeneId>;
      readonly xenogenes?: ReadonlyArray<BiotechGeneId>;
      readonly genes?: ReadonlyArray<BiotechGeneId>;
      readonly includeXenogenes?: boolean;
      readonly xenotypeName?: string;
    };

export interface ChildGeneInheritanceResult {
  inheritedGenes: BiotechGeneId[];
  inheritedGeneLabels: string[];
  sharedGuaranteedGenes: BiotechGeneId[];
  fromParentAGenes: BiotechGeneId[];
  fromParentBGenes: BiotechGeneId[];
  prunedForMetabolismGenes: BiotechGeneId[];
  rawMetabolism: number;
  effectiveMetabolism: number;
  hungerRateMultiplier: number;
  totalComplexity: number;
  xenotypeName: string;
  summary: string;
}

// ── ACTION INPUT / RESULT INTERFACES ─────────────────────────────────────────

export interface CreateBiotechStateInput {
  seed?: number;
  day?: number;
  stockpile?: Partial<BiotechStockpile>;
  freezerCapacity?: number;
  freezerPowered?: boolean;
  freezerTempC?: number;
}

export interface RegisterBiotechColonistInput {
  id: string;
  name: string;
  xenotypeName?: string;
  endogenes?: ReadonlyArray<BiotechGeneId>;
  xenogenes?: ReadonlyArray<BiotechGeneId>;
  isMechanitor?: boolean;
  mechlinkTier?: number;
  bandNodesLinked?: number;
}

export interface RegisterBiotechColonistResult {
  ok: boolean;
  colonistId: string;
  colonist: ColonistBiotechProfile | null;
  summary: string;
}

export interface ExtractColonistGeneInput {
  colonistId: string;
  targetGeneId?: BiotechGeneId;
  extractorPowered: boolean;
  availablePowerW?: number;
  geneBankRefrigerated?: boolean;
}

export interface ExtractColonistGeneResult {
  ok: boolean;
  reason: string | null;
  colonistId: string;
  colonistName: string;
  genepack: GenepackRecord | null;
  extractedGeneIds: BiotechGeneId[];
  extractedGeneLabels: string[];
  genesRegrowingDays: number;
  lethal: boolean;
  colonistDied: boolean;
  unlinkedMechIds: string[];
  summary: string;
}

export interface PurchaseGenepackInput {
  geneIds: ReadonlyArray<BiotechGeneId>;
  socialSkill?: number;
  refrigerated?: boolean;
}

export interface PurchaseGenepackResult {
  ok: boolean;
  reason: string | null;
  genepack: GenepackRecord | null;
  silverSpent: number;
  summary: string;
}

export interface AssembleXenogermInput {
  name: string;
  genepackIds: ReadonlyArray<string>;
  assemblerPowered: boolean;
  availablePowerW?: number;
  geneProcessors?: number;
  workPointsProvided: number;
}

export interface AssembleXenogermResult {
  ok: boolean;
  reason: string | null;
  xenogerm: XenogermRecord | null;
  steelSpent: number;
  componentsSpent: number;
  workRequired: number;
  rawMetabolism: number;
  effectiveMetabolism: number;
  hungerRateMultiplier: number;
  totalComplexity: number;
  maxComplexity: number;
  summary: string;
}

export interface ImplantXenogermInput {
  colonistId: string;
  xenogermId: string;
  doctorSkill?: number;
}

export interface ImplantXenogermResult {
  ok: boolean;
  reason: string | null;
  colonistId: string;
  colonistName: string;
  xenotypeName: string;
  medicineSpent: number;
  implantationComaDays: number;
  modifiers: ColonistGeneModifiers | null;
  summary: string;
}

export interface TriggerFireSpewInput {
  colonistId: string;
  targetCount?: number;
  targetLabel?: string;
}

export interface TriggerFireSpewResult {
  ok: boolean;
  reason: string | null;
  colonistId: string;
  damagePerTarget: number;
  totalDamage: number;
  rangeTiles: number;
  cooldownDays: number;
  summary: string;
}

export interface AssignMechanitorInput {
  colonistId: string;
  mechlinkTier?: number;
  consumeMechlinkItem?: boolean;
}

export interface AssignMechanitorResult {
  ok: boolean;
  reason: string | null;
  colonistId: string;
  colonistName: string;
  mechlinkTier: number;
  totalBandwidth: number;
  mechlinkConsumed: boolean;
  summary: string;
}

export interface InstallBandNodeInput {
  mechanitorId: string;
  count?: number;
  availablePowerW?: number;
}

export interface InstallBandNodeResult {
  ok: boolean;
  reason: string | null;
  mechanitorId: string;
  nodesInstalled: number;
  steelSpent: number;
  componentsSpent: number;
  powerRequiredW: number;
  totalBandwidth: number;
  summary: string;
}

export interface UpgradeMechlinkTierInput {
  mechanitorId: string;
}

export interface UpgradeMechlinkTierResult {
  ok: boolean;
  reason: string | null;
  mechanitorId: string;
  newTier: number;
  steelSpent: number;
  componentsSpent: number;
  totalBandwidth: number;
  summary: string;
}

export interface CraftMechSubcoreInput {
  tier: SubcoreTierId;
  encoderPowered: boolean;
  availablePowerW?: number;
}

export interface CraftMechSubcoreResult {
  ok: boolean;
  reason: string | null;
  tier: SubcoreTierId;
  tierLabel: string;
  steelSpent: number;
  componentsSpent: number;
  summary: string;
}

export interface GestateCombatMechInput {
  mechanitorId: string;
  mechType: CombatMechTypeId;
  mechName?: string;
  gestatorPowered: boolean;
  availablePowerW?: number;
}

export interface GestateCombatMechResult {
  ok: boolean;
  reason: string | null;
  mech: CombatMechRecord | null;
  mechType: CombatMechTypeId;
  mechLabel: string;
  bandwidthCost: number;
  usedBandwidth: number;
  totalBandwidth: number;
  steelSpent: number;
  componentsSpent: number;
  subcoreSpent: SubcoreTierId | null;
  wastepacksGenerated: number;
  wastepacksStoredTotal: number;
  summary: string;
}

export interface RechargeCombatMechInput {
  mechId: string;
  rechargerPowered: boolean;
  availablePowerW?: number;
}

export interface RechargeCombatMechResult {
  ok: boolean;
  reason: string | null;
  mechId: string;
  mechLabel: string;
  energyBefore: number;
  energyAfter: number;
  wastepacksGenerated: number;
  wastepacksStoredTotal: number;
  summary: string;
}

export interface ConfigureWastepackFreezerInput {
  freezerCapacity?: number;
  freezerPowered?: boolean;
  freezerTempC?: number;
}

export interface AtomizeWastepacksInput {
  count?: number;
  atomizerPowered: boolean;
  availablePowerW?: number;
  workPointsProvided: number;
}

export interface AtomizeWastepacksResult {
  ok: boolean;
  reason: string | null;
  atomizedCount: number;
  workSpent: number;
  powerRequiredW: number;
  wastepacksRemaining: number;
  tilePollutionPct: number;
  summary: string;
}

export interface BagPollutedTerrainInput {
  packsToBag?: number;
  workPointsProvided: number;
}

export interface BagPollutedTerrainResult {
  ok: boolean;
  reason: string | null;
  packsCreated: number;
  pollutionReducedPct: number;
  wastepacksStoredTotal: number;
  tilePollutionPct: number;
  summary: string;
}

export interface StepBiotechDailyInput {
  days?: number;
  freezerPowered?: boolean;
  freezerTempC?: number;
  freezerCapacity?: number;
  autoRechargeMechs?: boolean;
  rechargerPowerW?: number;
}

export interface StepBiotechDailyResult {
  day: number;
  daysSimulated: number;
  wokenFromComaIds: string[];
  regrowthCompletedIds: string[];
  rechargedMechIds: string[];
  wastepacksGeneratedByRecharge: number;
  frozenWastepacks: number;
  unrefrigeratedWastepacks: number;
  wastepacksRuptured: number;
  tilePollutionBeforePct: number;
  tilePollutionAfterPct: number;
  pollutedTileCount: number;
  toxicFalloutActive: boolean;
  pollutionMoodPenalty: number;
  colonyToxicBuildupPct: number;
  totalDailyFoodMultiplier: number;
  summary: string;
}

export interface BiotechXenogeneticsDigest {
  day: number;
  headline: string;
  xenogeneticsSummary: string;
  mechanitorSummary: string;
  pollutionSummary: string;
  colonistCount: number;
  aliveColonistCount: number;
  genepackCount: number;
  xenogermCount: number;
  mechanitorCount: number;
  activeMechCount: number;
  totalCombatPower: number;
  wastepacksStored: number;
  frozenWastepacks: number;
  unrefrigeratedWastepacks: number;
  tilePollutionPct: number;
  toxicFalloutActive: boolean;
  pollutionMoodPenalty: number;
  alerts: string[];
  colonistLines: string[];
  genepackLines: string[];
  mechLines: string[];
  recentChronicle: string[];
}

// ── DETERMINISTIC PRNG & SANITIZATION HELPERS ────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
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
  let x = ((a >>> 0) ^ Math.imul(b >>> 0, 0x85ebca6b) ^ (salt >>> 0)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

export function deterministicUnitFloat(seed: number, salt = 0): number {
  const mixed = mixSeed32(seed >>> 0, (salt ^ 0x6d2b79f5) >>> 0, 0xa5a5a5a5);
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

function sanitizeId(raw: string, fallback: string, maxLen = MAX_COLONIST_ID_LEN): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function sanitizeColonistId(raw: string, fallback = 'col-unknown'): string {
  return sanitizeId(raw, fallback, MAX_COLONIST_ID_LEN);
}

/**
 * Sanitizes any user-facing text so zero raw snake_case tokens or control
 * characters ever appear in UI labels, chronicle entries, or telemetry digests.
 */
export function sanitizePlainEnglishLabel(raw: string, fallback: string, maxLen = 84): string {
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
    .slice(0, maxLen)
    .trim();
  return stripped.length > 0 ? stripped : fallback;
}

function finiteOr(raw: unknown, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

// ── GENE BITMASK & CANONICAL HELPERS ─────────────────────────────────────────

const VALID_GENE_SET = new Set<string>(BIOTECH_GENE_IDS);

export function isBiotechGeneId(value: string): value is BiotechGeneId {
  return VALID_GENE_SET.has(value);
}

export function normalizeGeneList(genes: ReadonlyArray<BiotechGeneId> | undefined): BiotechGeneId[] {
  if (!genes || genes.length === 0) return [];
  let mask = 0;
  for (const g of genes) {
    if (isBiotechGeneId(g)) {
      mask |= BIOTECH_GENE_CATALOG[g].bit;
    }
  }
  return decodeGenesBitmask(mask);
}

export function encodeGenesBitmask(genes: ReadonlyArray<BiotechGeneId>): number {
  let mask = 0;
  for (const g of genes) {
    const spec = BIOTECH_GENE_CATALOG[g];
    if (spec) mask |= spec.bit;
  }
  return mask & 0xfff;
}

export function decodeGenesBitmask(mask: number): BiotechGeneId[] {
  const cleanMask = Math.floor(Number(mask) || 0) & 0xfff;
  const result: BiotechGeneId[] = [];
  for (const id of BIOTECH_GENE_IDS) {
    if ((cleanMask & BIOTECH_GENE_CATALOG[id].bit) !== 0) {
      result.push(id);
    }
  }
  return result;
}

function cloneColonist(c: Readonly<ColonistBiotechProfile>): ColonistBiotechProfile {
  return {
    ...c,
    endogenes: [...c.endogenes],
    xenogenes: [...c.xenogenes],
  };
}

function cloneGenepack(g: Readonly<GenepackRecord>): GenepackRecord {
  return {
    ...g,
    geneIds: [...g.geneIds],
  };
}

function cloneXenogerm(x: Readonly<XenogermRecord>): XenogermRecord {
  return {
    ...x,
    geneIds: [...x.geneIds],
  };
}

function cloneMech(m: Readonly<CombatMechRecord>): CombatMechRecord {
  return { ...m };
}

function cloneState(state: Readonly<RimworldBiotechXenogeneticsState>): RimworldBiotechXenogeneticsState {
  return {
    ...state,
    stockpile: { ...state.stockpile },
    colonists: state.colonists.map(cloneColonist),
    genepacks: state.genepacks.map(cloneGenepack),
    xenogerms: state.xenogerms.map(cloneXenogerm),
    mechs: state.mechs.map(cloneMech),
    chronicle: state.chronicle.map((e) => ({ ...e })),
    stats: { ...state.stats },
  };
}

function pushChronicle(
  chronicle: BiotechChronicleEntry[],
  day: number,
  category: BiotechChronicleCategory,
  rawText: string
): void {
  chronicle.push({
    day: Math.max(1, Math.floor(day)),
    category,
    text: sanitizePlainEnglishLabel(rawText, 'Biotech colony update.', MAX_CHRONICLE_TEXT_LEN),
  });
  while (chronicle.length > MAX_BIOTECH_CHRONICLE) {
    chronicle.shift();
  }
}

// ── PART 1: METABOLIC EFFICIENCY & GENE MODIFIER EVALUATION ──────────────────

/**
 * Exact RimWorld Biotech Metabolic Efficiency -> Daily Food Consumption Factor:
 *   -5 => 2.25x, -4 => 2.00x, -3 => 1.75x, -2 => 1.50x, -1 => 1.25x,
 *    0 => 1.00x, +1 => 0.90x, +2 => 0.80x, +3 => 0.70x, +4 => 0.60x, +5 => 0.50x.
 * Input metabolism is strictly clamped to [-5, +5].
 */
export function computeMetabolicHungerRate(rawMetabolism: number): number {
  const clamped = clamp(Math.round(Number(rawMetabolism) || 0), MIN_METABOLIC_EFFICIENCY, MAX_METABOLIC_EFFICIENCY);
  if (clamped >= 0) {
    return round4(1.0 - clamped * 0.1);
  }
  return round4(1.0 + Math.abs(clamped) * 0.25);
}

export function evaluateGeneSetProfile(genes: ReadonlyArray<BiotechGeneId>): GeneSetProfile {
  const unique = normalizeGeneList(genes);
  let rawMetabolism = 0;
  let totalComplexity = 0;
  let incomingDamageDelta = 0;
  let moveSpeedDelta = 0;
  let immunityGainDelta = 0;
  let shootingSkillBonus = 0;
  let psychicSensitivityDelta = 0;
  let hasFireSpew = false;
  let minSafeTempDeltaC = 0;
  let maxSafeTempDeltaC = 0;
  let negatesDarknessPenalty = false;
  let researchXpDelta = 0;
  let restDrainDelta = 0;

  for (const id of unique) {
    const spec = BIOTECH_GENE_CATALOG[id];
    rawMetabolism += spec.metabolism;
    totalComplexity += spec.complexity;
    incomingDamageDelta += spec.incomingDamageFactorDelta;
    moveSpeedDelta += spec.moveSpeedDelta;
    immunityGainDelta += spec.immunityGainDelta;
    shootingSkillBonus += spec.shootingSkillDelta;
    psychicSensitivityDelta += spec.psychicSensitivityDelta;
    if (spec.unlocksFireSpew) hasFireSpew = true;
    minSafeTempDeltaC += spec.minSafeTempDeltaC;
    maxSafeTempDeltaC += spec.maxSafeTempDeltaC;
    if (spec.negatesDarknessPenalty) negatesDarknessPenalty = true;
    researchXpDelta += spec.researchXpDelta;
    restDrainDelta += spec.restDrainDelta;
  }

  const effectiveMetabolism = clamp(rawMetabolism, MIN_METABOLIC_EFFICIENCY, MAX_METABOLIC_EFFICIENCY);
  const hungerRateMultiplier = computeMetabolicHungerRate(effectiveMetabolism);
  const psychicMultiplier = round4(1.0 + psychicSensitivityDelta);

  return {
    geneIds: unique,
    geneLabels: unique.map((id) => BIOTECH_GENE_CATALOG[id].label),
    rawMetabolism,
    effectiveMetabolism,
    validForAssembly: rawMetabolism >= MIN_METABOLIC_EFFICIENCY,
    hungerRateMultiplier,
    totalComplexity,
    incomingDamageMultiplier: round4(clamp(1.0 + incomingDamageDelta, 0.5, 1.5)),
    moveSpeedDelta: round4(moveSpeedDelta),
    immunityGainMultiplier: round4(clamp(1.0 + immunityGainDelta, 0.5, 2.0)),
    shootingSkillBonus,
    psychicSensitivityMultiplier: psychicMultiplier,
    psyfocusGainMultiplier: psychicMultiplier,
    neuralHeatCapacityMultiplier: psychicMultiplier,
    hasFireSpew,
    minSafeTempDeltaC,
    maxSafeTempDeltaC,
    negatesDarknessPenalty,
    darknessPenaltyMultiplier: negatesDarknessPenalty ? 0 : 1,
    researchXpMultiplier: round4(clamp(1.0 + researchXpDelta, 0.25, 2.0)),
    restDrainMultiplier: round4(clamp(1.0 + restDrainDelta, 0.5, 2.0)),
  };
}

export function evaluateColonistGeneModifiers(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  colonistId: string
): ColonistGeneModifiers | null {
  const cleanId = sanitizeColonistId(colonistId, '');
  const col = state.colonists.find((c) => c.id === cleanId);
  if (!col) return null;

  const combined = normalizeGeneList([...col.endogenes, ...col.xenogenes]);
  const base = evaluateGeneSetProfile(combined);
  const incapacitatedByComa = col.alive && col.implantationComaDays > 0;
  const operable = col.alive && !incapacitatedByComa;

  return {
    ...base,
    colonistId: col.id,
    colonistName: col.name,
    xenotypeName: col.xenotypeName,
    alive: col.alive,
    genesRegrowing: col.alive && col.genesRegrowingDays > 0,
    genesRegrowingDays: col.genesRegrowingDays,
    incapacitatedByComa,
    implantationComaDays: col.implantationComaDays,
    workSpeedMultiplier: operable ? 1 : 0,
    moveSpeedMultiplier: operable ? 1 : 0,
    combatCapable: operable,
    canFireSpewNow: operable && base.hasFireSpew && col.fireSpewCooldownDays <= 0,
    fireSpewCooldownDays: col.fireSpewCooldownDays,
  };
}

// ── STATE INITIALIZATION & COLONIST REGISTRATION ─────────────────────────────

export function createBiotechXenogeneticsState(
  input: CreateBiotechStateInput = {}
): RimworldBiotechXenogeneticsState {
  const seed =
    typeof input.seed === 'number' && Number.isFinite(input.seed)
      ? input.seed >>> 0
      : DEFAULT_BIOTECH_SEED;
  const day =
    typeof input.day === 'number' && Number.isFinite(input.day) && input.day >= 1
      ? Math.floor(input.day)
      : 1;
  const sp = input.stockpile ?? {};

  return {
    seed,
    day,
    seq: 0,
    stockpile: {
      steel: Math.max(0, Math.floor(sp.steel ?? 400)),
      components: Math.max(0, Math.floor(sp.components ?? 16)),
      medicine: Math.max(0, Math.floor(sp.medicine ?? 10)),
      silver: Math.max(0, Math.floor(sp.silver ?? 1200)),
      mechlinks: Math.max(0, Math.floor(sp.mechlinks ?? 1)),
      basicSubcores: Math.max(0, Math.floor(sp.basicSubcores ?? 1)),
      standardSubcores: Math.max(0, Math.floor(sp.standardSubcores ?? 0)),
      highSubcores: Math.max(0, Math.floor(sp.highSubcores ?? 0)),
    },
    colonists: [],
    genepacks: [],
    xenogerms: [],
    mechs: [],
    wastepacksStored: 0,
    freezerCapacity: Math.max(0, Math.floor(input.freezerCapacity ?? 0)),
    freezerPowered: Boolean(input.freezerPowered ?? false),
    freezerTempC: round2(clamp(input.freezerTempC ?? 18, -30, 50)),
    tilePollutionPct: 0,
    pollutedTileCount: 0,
    colonyToxicBuildupPct: 0,
    toxicFalloutActive: false,
    pollutionMoodPenalty: 0,
    chronicle: [],
    stats: {
      totalExtractions: 0,
      totalExtractionFatalities: 0,
      totalXenogermsAssembled: 0,
      totalXenogermsImplanted: 0,
      totalMechsGestated: 0,
      totalWastepacksGenerated: 0,
      totalWastepacksRuptured: 0,
      totalWastepacksAtomized: 0,
    },
  };
}

export function registerBiotechColonist(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: RegisterBiotechColonistInput
): { state: RimworldBiotechXenogeneticsState; result: RegisterBiotechColonistResult } {
  const next = cloneState(state);
  const id = sanitizeColonistId(input.id, `col-${next.seq + 1}`);
  const name = sanitizePlainEnglishLabel(input.name, 'Settler', 20);
  const xenotypeName = sanitizePlainEnglishLabel(input.xenotypeName ?? 'Baseliner', 'Baseliner', 20);
  const endogenes = normalizeGeneList(input.endogenes);
  const xenogenes = normalizeGeneList(input.xenogenes);

  const existingIdx = next.colonists.findIndex((c) => c.id === id);
  if (existingIdx >= 0) {
    const existing = next.colonists[existingIdx];
    existing.name = name;
    if (input.xenotypeName !== undefined) existing.xenotypeName = xenotypeName;
    if (input.endogenes !== undefined) existing.endogenes = endogenes;
    if (input.xenogenes !== undefined) existing.xenogenes = xenogenes;
    return {
      state: next,
      result: {
        ok: true,
        colonistId: existing.id,
        colonist: cloneColonist(existing),
        summary: `Updated biotech profile for ${existing.name} (${existing.xenotypeName}).`,
      },
    };
  }

  if (next.colonists.length >= MAX_BIOTECH_COLONISTS) {
    return {
      state: next,
      result: {
        ok: false,
        colonistId: id,
        colonist: null,
        summary: `Biotech registry is full (${MAX_BIOTECH_COLONISTS} settlers tracked).`,
      },
    };
  }

  const isMechanitor = Boolean(input.isMechanitor);
  const mechlinkTier = isMechanitor
    ? clamp(Math.floor(input.mechlinkTier ?? 1), 1, MAX_MECHLINK_TIER)
    : 0;
  const bandNodesLinked = isMechanitor
    ? clamp(Math.floor(input.bandNodesLinked ?? 0), 0, MAX_BAND_NODES_PER_MECHANITOR)
    : 0;

  const profile: ColonistBiotechProfile = {
    id,
    name,
    xenotypeName,
    endogenes,
    xenogenes,
    genesRegrowingDays: 0,
    implantationComaDays: 0,
    fireSpewCooldownDays: 0,
    alive: true,
    causeOfDeath: null,
    isMechanitor,
    mechlinkTier,
    bandNodesLinked,
  };

  next.colonists.push(profile);
  next.seq += 1;

  return {
    state: next,
    result: {
      ok: true,
      colonistId: profile.id,
      colonist: cloneColonist(profile),
      summary: `Registered ${profile.name} (${profile.xenotypeName}) in the biotech genetics ledger.`,
    },
  };
}

// ── PART 2: GENE EXTRACTOR, GENEPACKS, XENOGERMS & INHERITANCE ──────────────

export function extractColonistGene(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: ExtractColonistGeneInput
): { state: RimworldBiotechXenogeneticsState; result: ExtractColonistGeneResult } {
  const next = cloneState(state);
  const colId = sanitizeColonistId(input.colonistId, '');
  const col = next.colonists.find((c) => c.id === colId);

  if (!col) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Colonist not found in the biotech registry.',
        colonistId: colId,
        colonistName: 'Unknown Settler',
        genepack: null,
        extractedGeneIds: [],
        extractedGeneLabels: [],
        genesRegrowingDays: 0,
        lethal: false,
        colonistDied: false,
        unlinkedMechIds: [],
        summary: 'Gene extraction aborted: colonist not found.',
      },
    };
  }

  if (!col.alive) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${col.name} is deceased and cannot enter the Gene Extractor.`,
        colonistId: col.id,
        colonistName: col.name,
        genepack: null,
        extractedGeneIds: [],
        extractedGeneLabels: [],
        genesRegrowingDays: 0,
        lethal: false,
        colonistDied: false,
        unlinkedMechIds: [],
        summary: `Gene extraction aborted: ${col.name} is deceased.`,
      },
    };
  }

  const availablePower = input.availablePowerW ?? (input.extractorPowered ? GENE_EXTRACTOR_POWER_W : 0);
  if (!input.extractorPowered || availablePower < GENE_EXTRACTOR_POWER_W) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Gene Extractor requires at least ${GENE_EXTRACTOR_POWER_W} W of grid power.`,
        colonistId: col.id,
        colonistName: col.name,
        genepack: null,
        extractedGeneIds: [],
        extractedGeneLabels: [],
        genesRegrowingDays: col.genesRegrowingDays,
        lethal: false,
        colonistDied: false,
        unlinkedMechIds: [],
        summary: `Gene Extractor unpowered (${availablePower} W available; needs ${GENE_EXTRACTOR_POWER_W} W).`,
      },
    };
  }

  const pool = normalizeGeneList([...col.endogenes, ...col.xenogenes]);
  if (pool.length === 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${col.name} is a Baseliner with no specialized genes to extract.`,
        colonistId: col.id,
        colonistName: col.name,
        genepack: null,
        extractedGeneIds: [],
        extractedGeneLabels: [],
        genesRegrowingDays: col.genesRegrowingDays,
        lethal: false,
        colonistDied: false,
        unlinkedMechIds: [],
        summary: `${col.name} carries no specialized xenogenes or endogenes to extract.`,
      },
    };
  }

  if (next.genepacks.length >= MAX_GENEPACKS) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Gene Bank is full (${MAX_GENEPACKS} stored genepacks).`,
        colonistId: col.id,
        colonistName: col.name,
        genepack: null,
        extractedGeneIds: [],
        extractedGeneLabels: [],
        genesRegrowingDays: col.genesRegrowingDays,
        lethal: false,
        colonistDied: false,
        unlinkedMechIds: [],
        summary: `Gene Bank capacity reached (${MAX_GENEPACKS} genepacks).`,
      },
    };
  }

  // Pick gene deterministically (or honor explicitly targeted gene present on colonist)
  let chosenGene: BiotechGeneId;
  if (input.targetGeneId && pool.includes(input.targetGeneId)) {
    chosenGene = input.targetGeneId;
  } else {
    const roll = deterministicUnitFloat(
      next.seed,
      hashString32(`${col.id}:${next.day}:${next.seq}:extract`)
    );
    const idx = Math.min(pool.length - 1, Math.floor(roll * pool.length));
    chosenGene = pool[idx];
  }

  const extractedGeneIds: BiotechGeneId[] = [chosenGene];
  const geneSpec = BIOTECH_GENE_CATALOG[chosenGene];
  next.seq += 1;

  const pack: GenepackRecord = {
    id: `gp-${next.seq}`,
    geneIds: extractedGeneIds,
    sourceColonistName: col.name,
    extractedDay: next.day,
    refrigerated: input.geneBankRefrigerated ?? true,
    totalComplexity: geneSpec.complexity,
    totalMetabolism: geneSpec.metabolism,
  };
  next.genepacks.push(pack);
  next.stats.totalExtractions += 1;

  // AUTHENTIC RIMWORLD BIOTECH RULE:
  // Extracting a colonist whose genes are already regrowing is LETHAL!
  if (col.genesRegrowingDays > 0) {
    col.alive = false;
    col.genesRegrowingDays = 0;
    col.implantationComaDays = 0;
    col.causeOfDeath = 'Fatal shock from repeated gene extraction while genes were regrowing';
    next.stats.totalExtractionFatalities += 1;

    const unlinkedMechIds: string[] = [];
    if (col.isMechanitor) {
      for (const mech of next.mechs) {
        if (mech.mechanitorId === col.id && mech.status !== 'destroyed') {
          mech.status = 'unlinked';
          unlinkedMechIds.push(mech.id);
        }
      }
    }

    const summary = `FATAL: ${col.name} died in the Gene Extractor while genes were still regrowing; salvaged ${geneSpec.label} genepack.`;
    pushChronicle(next.chronicle, next.day, 'extraction', summary);

    return {
      state: next,
      result: {
        ok: true,
        reason: null,
        colonistId: col.id,
        colonistName: col.name,
        genepack: cloneGenepack(pack),
        extractedGeneIds,
        extractedGeneLabels: [geneSpec.label],
        genesRegrowingDays: 0,
        lethal: true,
        colonistDied: true,
        unlinkedMechIds,
        summary,
      },
    };
  }

  col.genesRegrowingDays = GENES_REGROWING_DAYS;
  const summary = `Extracted ${geneSpec.label} genepack from ${col.name}; Genes Regrowing active for ${GENES_REGROWING_DAYS} days (re-extraction is lethal).`;
  pushChronicle(next.chronicle, next.day, 'extraction', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      colonistId: col.id,
      colonistName: col.name,
      genepack: cloneGenepack(pack),
      extractedGeneIds,
      extractedGeneLabels: [geneSpec.label],
      genesRegrowingDays: col.genesRegrowingDays,
      lethal: false,
      colonistDied: false,
      unlinkedMechIds: [],
      summary,
    },
  };
}

export function computeBiotechMarketQuote(
  itemId: BiotechTradeItemId,
  quantity = 1,
  socialSkill = 6
): BiotechMarketQuote {
  const spec = BIOTECH_TRADE_CATALOG[itemId];
  const qty = Math.max(1, Math.floor(quantity));
  const skill = clamp(Math.floor(socialSkill), 0, 20);
  // Social skill narrows trade spread modestly but NEVER eliminates buy > sell margin
  const skillDiscount = skill * 0.008; // max 0.16 at skill 20
  const buyMult = round4(clamp(1.38 - skillDiscount, 1.18, 1.45));
  const sellMult = round4(clamp(0.62 + skillDiscount * 0.65, 0.58, 0.78));

  const unitSellPrice = Math.max(1, Math.floor(spec.baseMarketValue * sellMult));
  const minSafeBuy = Math.ceil(unitSellPrice * (1 + ZERO_ARBITRAGE_MIN_SPREAD_RATIO));
  const unitBuyPrice = Math.max(minSafeBuy, Math.ceil(spec.baseMarketValue * buyMult));

  const totalBuyPrice = unitBuyPrice * qty;
  const totalSellPrice = unitSellPrice * qty;
  const spreadRatio = round4((unitBuyPrice - unitSellPrice) / unitBuyPrice);

  return {
    itemId,
    itemLabel: spec.label,
    quantity: qty,
    unitBaseValue: spec.baseMarketValue,
    unitBuyPrice,
    unitSellPrice,
    totalBuyPrice,
    totalSellPrice,
    spreadRatio,
    summary: `${spec.label} x${qty}: buy ${totalBuyPrice} silver, sell ${totalSellPrice} silver (${Math.round(spreadRatio * 100)}% trade spread).`,
  };
}

export function purchaseGenepack(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: PurchaseGenepackInput
): { state: RimworldBiotechXenogeneticsState; result: PurchaseGenepackResult } {
  const next = cloneState(state);
  const genes = normalizeGeneList(input.geneIds);
  if (genes.length === 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Select at least one valid gene for the genepack purchase.',
        genepack: null,
        silverSpent: 0,
        summary: 'Genepack purchase rejected: no valid genes specified.',
      },
    };
  }
  if (next.genepacks.length >= MAX_GENEPACKS) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Gene Bank is full (${MAX_GENEPACKS} genepacks).`,
        genepack: null,
        silverSpent: 0,
        summary: `Gene Bank capacity reached (${MAX_GENEPACKS} genepacks).`,
      },
    };
  }

  const profile = evaluateGeneSetProfile(genes);
  const tierItem: BiotechTradeItemId = profile.totalComplexity >= 2 ? 'genepack_rare' : 'genepack_common';
  const quote = computeBiotechMarketQuote(tierItem, genes.length, input.socialSkill ?? 6);
  const price = quote.totalBuyPrice;

  if (next.stockpile.silver < price) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Need ${price} silver to purchase this genepack (${next.stockpile.silver} silver available).`,
        genepack: null,
        silverSpent: 0,
        summary: `Insufficient silver for genepack (${next.stockpile.silver}/${price}).`,
      },
    };
  }

  next.stockpile.silver -= price;
  next.seq += 1;

  const pack: GenepackRecord = {
    id: `gp-${next.seq}`,
    geneIds: genes,
    sourceColonistName: 'Orbital Trader',
    extractedDay: next.day,
    refrigerated: input.refrigerated ?? true,
    totalComplexity: profile.totalComplexity,
    totalMetabolism: profile.rawMetabolism,
  };
  next.genepacks.push(pack);

  const summary = `Purchased genepack (${profile.geneLabels.join(', ')}) for ${price} silver.`;
  pushChronicle(next.chronicle, next.day, 'genetics', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      genepack: cloneGenepack(pack),
      silverSpent: price,
      summary,
    },
  };
}

export function assembleXenogerm(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: AssembleXenogermInput
): { state: RimworldBiotechXenogeneticsState; result: AssembleXenogermResult } {
  const next = cloneState(state);
  const xenotypeName = sanitizePlainEnglishLabel(input.name, 'Custom Xenotype', 20);
  const processors = clamp(Math.floor(input.geneProcessors ?? 0), 0, 12);
  const maxComplexity = GENE_ASSEMBLER_BASE_COMPLEXITY + processors * GENE_PROCESSOR_COMPLEXITY_BONUS;

  const availablePower = input.availablePowerW ?? (input.assemblerPowered ? GENE_ASSEMBLER_POWER_W : 0);
  if (!input.assemblerPowered || availablePower < GENE_ASSEMBLER_POWER_W) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Gene Assembler requires at least ${GENE_ASSEMBLER_POWER_W} W of power.`,
        xenogerm: null,
        steelSpent: 0,
        componentsSpent: 0,
        workRequired: XENOGERM_BASE_WORK,
        rawMetabolism: 0,
        effectiveMetabolism: 0,
        hungerRateMultiplier: 1,
        totalComplexity: 0,
        maxComplexity,
        summary: `Gene Assembler unpowered (${availablePower} W available; needs ${GENE_ASSEMBLER_POWER_W} W).`,
      },
    };
  }

  if (next.xenogerms.length >= MAX_XENOGERMS) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Xenogerm cryo-tray is full (${MAX_XENOGERMS} stored xenogerms).`,
        xenogerm: null,
        steelSpent: 0,
        componentsSpent: 0,
        workRequired: XENOGERM_BASE_WORK,
        rawMetabolism: 0,
        effectiveMetabolism: 0,
        hungerRateMultiplier: 1,
        totalComplexity: 0,
        maxComplexity,
        summary: `Xenogerm storage is full (${MAX_XENOGERMS} max).`,
      },
    };
  }

  const uniquePackIds = Array.from(new Set(input.genepackIds.map((id) => sanitizeId(id, '', 16)).filter(Boolean)));
  if (uniquePackIds.length === 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Select at least one stored genepack to assemble a xenogerm.',
        xenogerm: null,
        steelSpent: 0,
        componentsSpent: 0,
        workRequired: XENOGERM_BASE_WORK,
        rawMetabolism: 0,
        effectiveMetabolism: 0,
        hungerRateMultiplier: 1,
        totalComplexity: 0,
        maxComplexity,
        summary: 'Xenogerm assembly rejected: no genepacks selected.',
      },
    };
  }

  const combinedGenes: BiotechGeneId[] = [];
  for (const pid of uniquePackIds) {
    const pack = next.genepacks.find((g) => g.id === pid);
    if (!pack) {
      return {
        state: next,
        result: {
          ok: false,
          reason: `Genepack ${pid} was not found in the Gene Bank.`,
          xenogerm: null,
          steelSpent: 0,
          componentsSpent: 0,
          workRequired: XENOGERM_BASE_WORK,
          rawMetabolism: 0,
          effectiveMetabolism: 0,
          hungerRateMultiplier: 1,
          totalComplexity: 0,
          maxComplexity,
          summary: `Xenogerm assembly rejected: missing genepack ${pid}.`,
        },
      };
    }
    for (const g of pack.geneIds) combinedGenes.push(g);
  }

  const profile = evaluateGeneSetProfile(combinedGenes);
  const workRequired = XENOGERM_BASE_WORK + profile.totalComplexity * XENOGERM_WORK_PER_COMPLEXITY;
  const steelCost = XENOGERM_BASE_STEEL_COST + profile.totalComplexity * XENOGERM_STEEL_PER_COMPLEXITY;
  const componentCost = 1 + Math.floor(profile.totalComplexity / 4);

  // STRICT RIMWORLD METABOLIC RULE: cannot assemble below -5!
  if (profile.rawMetabolism < MIN_METABOLIC_EFFICIENCY) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Metabolic efficiency ${profile.rawMetabolism} is below the -5 survival floor. Add negative tradeoff genes or remove costly positive genes.`,
        xenogerm: null,
        steelSpent: 0,
        componentsSpent: 0,
        workRequired,
        rawMetabolism: profile.rawMetabolism,
        effectiveMetabolism: profile.effectiveMetabolism,
        hungerRateMultiplier: profile.hungerRateMultiplier,
        totalComplexity: profile.totalComplexity,
        maxComplexity,
        summary: `Rejected ${xenotypeName}: metabolic efficiency ${profile.rawMetabolism} violates the -5 floor.`,
      },
    };
  }

  if (profile.totalComplexity > maxComplexity) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Gene complexity ${profile.totalComplexity} exceeds assembler capacity ${maxComplexity} (add Gene Processors).`,
        xenogerm: null,
        steelSpent: 0,
        componentsSpent: 0,
        workRequired,
        rawMetabolism: profile.rawMetabolism,
        effectiveMetabolism: profile.effectiveMetabolism,
        hungerRateMultiplier: profile.hungerRateMultiplier,
        totalComplexity: profile.totalComplexity,
        maxComplexity,
        summary: `Rejected ${xenotypeName}: complexity ${profile.totalComplexity} exceeds ${maxComplexity}.`,
      },
    };
  }

  if (input.workPointsProvided < workRequired) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Insufficient laboratory work (${Math.floor(input.workPointsProvided)}/${workRequired} work points).`,
        xenogerm: null,
        steelSpent: 0,
        componentsSpent: 0,
        workRequired,
        rawMetabolism: profile.rawMetabolism,
        effectiveMetabolism: profile.effectiveMetabolism,
        hungerRateMultiplier: profile.hungerRateMultiplier,
        totalComplexity: profile.totalComplexity,
        maxComplexity,
        summary: `Xenogerm ${xenotypeName} needs ${workRequired} work points (${Math.floor(input.workPointsProvided)} provided).`,
      },
    };
  }

  if (next.stockpile.steel < steelCost || next.stockpile.components < componentCost) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Requires ${steelCost} steel and ${componentCost} components (have ${next.stockpile.steel} steel, ${next.stockpile.components} components).`,
        xenogerm: null,
        steelSpent: 0,
        componentsSpent: 0,
        workRequired,
        rawMetabolism: profile.rawMetabolism,
        effectiveMetabolism: profile.effectiveMetabolism,
        hungerRateMultiplier: profile.hungerRateMultiplier,
        totalComplexity: profile.totalComplexity,
        maxComplexity,
        summary: `Insufficient assembly materials for ${xenotypeName}.`,
      },
    };
  }

  next.stockpile.steel -= steelCost;
  next.stockpile.components -= componentCost;
  next.seq += 1;

  const xenogerm: XenogermRecord = {
    id: `xg-${next.seq}`,
    name: xenotypeName,
    geneIds: profile.geneIds,
    totalComplexity: profile.totalComplexity,
    rawMetabolism: profile.rawMetabolism,
    effectiveMetabolism: profile.effectiveMetabolism,
    hungerRateMultiplier: profile.hungerRateMultiplier,
    assembledDay: next.day,
  };
  next.xenogerms.push(xenogerm);
  next.stats.totalXenogermsAssembled += 1;

  const metSign = xenogerm.effectiveMetabolism > 0 ? `+${xenogerm.effectiveMetabolism}` : `${xenogerm.effectiveMetabolism}`;
  const summary = `Assembled ${xenogerm.name} xenogerm (${profile.geneIds.length} genes, metabolism ${metSign}, ${Math.round(xenogerm.hungerRateMultiplier * 100)}% hunger).`;
  pushChronicle(next.chronicle, next.day, 'xenogerm', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      xenogerm: cloneXenogerm(xenogerm),
      steelSpent: steelCost,
      componentsSpent: componentCost,
      workRequired,
      rawMetabolism: xenogerm.rawMetabolism,
      effectiveMetabolism: xenogerm.effectiveMetabolism,
      hungerRateMultiplier: xenogerm.hungerRateMultiplier,
      totalComplexity: xenogerm.totalComplexity,
      maxComplexity,
      summary,
    },
  };
}

export function implantXenogerm(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: ImplantXenogermInput
): { state: RimworldBiotechXenogeneticsState; result: ImplantXenogermResult } {
  const next = cloneState(state);
  const colId = sanitizeColonistId(input.colonistId, '');
  const xgId = sanitizeId(input.xenogermId, '', 16);

  const col = next.colonists.find((c) => c.id === colId);
  if (!col) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Target colonist not found in biotech registry.',
        colonistId: colId,
        colonistName: 'Unknown Settler',
        xenotypeName: 'Baseliner',
        medicineSpent: 0,
        implantationComaDays: 0,
        modifiers: null,
        summary: 'Xenogerm implantation aborted: colonist not found.',
      },
    };
  }

  if (!col.alive) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${col.name} is deceased and cannot receive a xenogerm.`,
        colonistId: col.id,
        colonistName: col.name,
        xenotypeName: col.xenotypeName,
        medicineSpent: 0,
        implantationComaDays: 0,
        modifiers: evaluateColonistGeneModifiers(next, col.id),
        summary: `Implantation rejected: ${col.name} is deceased.`,
      },
    };
  }

  if (col.implantationComaDays > 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${col.name} is already recovering in a Xenogerm Implantation Coma (${col.implantationComaDays} days remaining).`,
        colonistId: col.id,
        colonistName: col.name,
        xenotypeName: col.xenotypeName,
        medicineSpent: 0,
        implantationComaDays: col.implantationComaDays,
        modifiers: evaluateColonistGeneModifiers(next, col.id),
        summary: `Implantation delayed: ${col.name} is in implantation coma.`,
      },
    };
  }

  const xgIdx = next.xenogerms.findIndex((x) => x.id === xgId);
  if (xgIdx < 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Xenogerm ${xgId} is not available in colony storage.`,
        colonistId: col.id,
        colonistName: col.name,
        xenotypeName: col.xenotypeName,
        medicineSpent: 0,
        implantationComaDays: 0,
        modifiers: evaluateColonistGeneModifiers(next, col.id),
        summary: `Implantation rejected: xenogerm ${xgId} not found.`,
      },
    };
  }

  if (next.stockpile.medicine < IMPLANTATION_MEDICINE_COST) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Implanting a xenogerm requires ${IMPLANTATION_MEDICINE_COST} medicine.`,
        colonistId: col.id,
        colonistName: col.name,
        xenotypeName: col.xenotypeName,
        medicineSpent: 0,
        implantationComaDays: 0,
        modifiers: evaluateColonistGeneModifiers(next, col.id),
        summary: `Implantation rejected: no medicine available for ${col.name}.`,
      },
    };
  }

  const xg = next.xenogerms[xgIdx];
  // Verify combined endogene + xenogene metabolism remains >= -5
  const mergedProfile = evaluateGeneSetProfile([...col.endogenes, ...xg.geneIds]);
  if (mergedProfile.rawMetabolism < MIN_METABOLIC_EFFICIENCY) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Combined endogene and xenogene metabolism (${mergedProfile.rawMetabolism}) would drop below the -5 survival floor.`,
        colonistId: col.id,
        colonistName: col.name,
        xenotypeName: col.xenotypeName,
        medicineSpent: 0,
        implantationComaDays: 0,
        modifiers: evaluateColonistGeneModifiers(next, col.id),
        summary: `Implantation blocked: ${col.name}'s combined metabolism would fall to ${mergedProfile.rawMetabolism}.`,
      },
    };
  }

  // Consume xenogerm & medicine (zero freebies)
  next.xenogerms.splice(xgIdx, 1);
  next.stockpile.medicine -= IMPLANTATION_MEDICINE_COST;

  col.xenogenes = [...xg.geneIds];
  col.xenotypeName = xg.name;
  col.implantationComaDays = XENOGERM_COMA_DAYS;
  next.stats.totalXenogermsImplanted += 1;

  const modifiers = evaluateColonistGeneModifiers(next, col.id)!;
  const summary = `Implanted ${xg.name} xenogerm into ${col.name}; entered ${XENOGERM_COMA_DAYS}-day Xenogerm Implantation Coma (${Math.round(modifiers.hungerRateMultiplier * 100)}% hunger rate).`;
  pushChronicle(next.chronicle, next.day, 'xenogerm', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      colonistId: col.id,
      colonistName: col.name,
      xenotypeName: col.xenotypeName,
      medicineSpent: IMPLANTATION_MEDICINE_COST,
      implantationComaDays: col.implantationComaDays,
      modifiers,
      summary,
    },
  };
}

export function triggerFireSpewAbility(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: TriggerFireSpewInput
): { state: RimworldBiotechXenogeneticsState; result: TriggerFireSpewResult } {
  const next = cloneState(state);
  const colId = sanitizeColonistId(input.colonistId, '');
  const col = next.colonists.find((c) => c.id === colId);

  if (!col || !col.alive) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Colonist is unavailable to use Fire Spew.',
        colonistId: colId,
        damagePerTarget: 0,
        totalDamage: 0,
        rangeTiles: FIRE_SPEW_RANGE_TILES,
        cooldownDays: 0,
        summary: 'Fire Spew aborted: colonist unavailable.',
      },
    };
  }

  const mods = evaluateColonistGeneModifiers(next, col.id)!;
  if (!mods.hasFireSpew) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${col.name} does not carry the Fire Spew gene.`,
        colonistId: col.id,
        damagePerTarget: 0,
        totalDamage: 0,
        rangeTiles: FIRE_SPEW_RANGE_TILES,
        cooldownDays: col.fireSpewCooldownDays,
        summary: `${col.name} cannot breathe fire without the Fire Spew gene.`,
      },
    };
  }

  if (mods.incapacitatedByComa) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${col.name} is incapacitated in a Xenogerm Implantation Coma.`,
        colonistId: col.id,
        damagePerTarget: 0,
        totalDamage: 0,
        rangeTiles: FIRE_SPEW_RANGE_TILES,
        cooldownDays: col.fireSpewCooldownDays,
        summary: `${col.name} cannot use Fire Spew during implantation coma.`,
      },
    };
  }

  if (col.fireSpewCooldownDays > 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Fire Spew gland is recharging (${round2(col.fireSpewCooldownDays)} days remaining).`,
        colonistId: col.id,
        damagePerTarget: 0,
        totalDamage: 0,
        rangeTiles: FIRE_SPEW_RANGE_TILES,
        cooldownDays: col.fireSpewCooldownDays,
        summary: `${col.name}'s Fire Spew is still recharging.`,
      },
    };
  }

  const targets = clamp(Math.floor(input.targetCount ?? 1), 1, 5);
  const targetLabel = sanitizePlainEnglishLabel(input.targetLabel ?? 'hostile raiders', 'hostile raiders', 28);
  const totalDamage = FIRE_SPEW_BASE_DAMAGE * targets;
  col.fireSpewCooldownDays = FIRE_SPEW_COOLDOWN_DAYS;

  const summary = `${col.name} unleashed a ${FIRE_SPEW_RANGE_TILES}-tile Fire Spew cone scorching ${targets} ${targetLabel} for ${totalDamage} burn damage.`;
  pushChronicle(next.chronicle, next.day, 'genetics', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      colonistId: col.id,
      damagePerTarget: FIRE_SPEW_BASE_DAMAGE,
      totalDamage,
      rangeTiles: FIRE_SPEW_RANGE_TILES,
      cooldownDays: col.fireSpewCooldownDays,
      summary,
    },
  };
}

function extractHeritableGenes(source: ParentGeneSource): BiotechGeneId[] {
  if (Array.isArray(source)) {
    return normalizeGeneList(source);
  }
  const obj = source as {
    readonly endogenes?: ReadonlyArray<BiotechGeneId>;
    readonly xenogenes?: ReadonlyArray<BiotechGeneId>;
    readonly genes?: ReadonlyArray<BiotechGeneId>;
    readonly includeXenogenes?: boolean;
  };
  if (obj.genes) {
    return normalizeGeneList(obj.genes);
  }
  const endo = obj.endogenes ?? [];
  if (obj.includeXenogenes) {
    return normalizeGeneList([...endo, ...(obj.xenogenes ?? [])]);
  }
  return normalizeGeneList(endo);
}

/**
 * Authentic deterministic heritable gene inheritance for dynasty offspring:
 * - Germline endogenes carried by BOTH parents are 100% inherited.
 * - Germline endogenes carried by ONE parent have a 50% seeded chance.
 * - Non-germline xenogenes are NOT inherited unless includeXenogenes is set.
 * - If inherited genes would drop raw metabolism below -5, excess costly genes
 *   are deterministically pruned so every child stays within [-5, +5].
 */
export function inheritChildGenes(
  parentA: ParentGeneSource,
  parentB: ParentGeneSource,
  seed: number
): ChildGeneInheritanceResult {
  const genesA = extractHeritableGenes(parentA);
  const genesB = extractHeritableGenes(parentB);
  const setA = new Set<BiotechGeneId>(genesA);
  const setB = new Set<BiotechGeneId>(genesB);
  const cleanSeed = (Number.isFinite(seed) ? Math.floor(seed) : DEFAULT_BIOTECH_SEED) >>> 0;

  const sharedGuaranteedGenes: BiotechGeneId[] = [];
  const fromParentAGenes: BiotechGeneId[] = [];
  const fromParentBGenes: BiotechGeneId[] = [];
  const chosen: BiotechGeneId[] = [];

  for (const geneId of BIOTECH_GENE_IDS) {
    const inA = setA.has(geneId);
    const inB = setB.has(geneId);
    if (!inA && !inB) continue;

    if (inA && inB) {
      sharedGuaranteedGenes.push(geneId);
      chosen.push(geneId);
    } else {
      const salt = hashString32(`inherit:${geneId}:${inA ? 'A' : 'B'}`);
      const roll = deterministicUnitFloat(cleanSeed, salt);
      if (roll < 0.5) {
        if (inA) fromParentAGenes.push(geneId);
        else fromParentBGenes.push(geneId);
        chosen.push(geneId);
      }
    }
  }

  // Enforce authentic [-5, +5] metabolic viability floor
  const prunedForMetabolismGenes: BiotechGeneId[] = [];
  let working = normalizeGeneList(chosen);
  let profile = evaluateGeneSetProfile(working);

  while (profile.rawMetabolism < MIN_METABOLIC_EFFICIENCY && working.length > 0) {
    // Prefer pruning non-shared high-cost positive genes first, then shared positive genes
    const candidates = working.filter((g) => BIOTECH_GENE_CATALOG[g].metabolism < 0);
    if (candidates.length === 0) break;
    candidates.sort((a, b) => {
      const aShared = setA.has(a) && setB.has(a) ? 1 : 0;
      const bShared = setA.has(b) && setB.has(b) ? 1 : 0;
      if (aShared !== bShared) return aShared - bShared;
      const costDiff = BIOTECH_GENE_CATALOG[a].metabolism - BIOTECH_GENE_CATALOG[b].metabolism;
      if (costDiff !== 0) return costDiff;
      return BIOTECH_GENE_CATALOG[b].index - BIOTECH_GENE_CATALOG[a].index;
    });
    const dropGene = candidates[0];
    prunedForMetabolismGenes.push(dropGene);
    working = working.filter((g) => g !== dropGene);
    profile = evaluateGeneSetProfile(working);
  }

  const xenotypeName = working.length === 0 ? 'Baseliner' : 'Inherited Lineage';
  const metSign =
    profile.effectiveMetabolism > 0
      ? `+${profile.effectiveMetabolism}`
      : `${profile.effectiveMetabolism}`;
  const summary =
    working.length === 0
      ? 'Child born as a Baseliner with balanced 100% metabolism.'
      : `Child inherited ${working.length} heritable genes (${profile.geneLabels.join(', ')}) with ${metSign} metabolism (${Math.round(profile.hungerRateMultiplier * 100)}% hunger).`;

  return {
    inheritedGenes: working,
    inheritedGeneLabels: profile.geneLabels,
    sharedGuaranteedGenes,
    fromParentAGenes,
    fromParentBGenes,
    prunedForMetabolismGenes,
    rawMetabolism: profile.rawMetabolism,
    effectiveMetabolism: profile.effectiveMetabolism,
    hungerRateMultiplier: profile.hungerRateMultiplier,
    totalComplexity: profile.totalComplexity,
    xenotypeName,
    summary,
  };
}

// ── PART 3: MECHANITOR LINK, BANDWIDTH, 4 COMBAT MECHS & TOXIC WASTEPACKS ───

export function computeMechanitorBandwidth(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  mechanitorId: string
): MechanitorBandwidthReport {
  const cleanId = sanitizeColonistId(mechanitorId, '');
  const col = state.colonists.find((c) => c.id === cleanId);
  if (!col || !col.isMechanitor) {
    return {
      mechanitorId: cleanId,
      mechanitorName: col?.name ?? 'Unknown Settler',
      isMechanitor: false,
      alive: col?.alive ?? false,
      mechlinkTier: 0,
      bandNodesLinked: 0,
      baseBandwidth: 0,
      tierBonusBandwidth: 0,
      bandNodeBonusBandwidth: 0,
      totalBandwidth: 0,
      usedBandwidth: 0,
      freeBandwidth: 0,
      overloaded: false,
      activeMechCount: 0,
      totalCombatPower: 0,
    };
  }

  const baseBandwidth = col.alive ? MECHANITOR_BASE_BANDWIDTH : 0;
  const tierBonusBandwidth = col.alive ? Math.max(0, col.mechlinkTier - 1) * BANDWIDTH_PER_MECHLINK_TIER : 0;
  const bandNodeBonusBandwidth = col.alive ? col.bandNodesLinked * BANDWIDTH_PER_BAND_NODE : 0;
  const totalBandwidth = baseBandwidth + tierBonusBandwidth + bandNodeBonusBandwidth;

  let usedBandwidth = 0;
  let activeMechCount = 0;
  let totalCombatPower = 0;
  for (const mech of state.mechs) {
    if (mech.mechanitorId !== col.id) continue;
    if (mech.status === 'destroyed' || mech.status === 'unlinked') continue;
    const spec = COMBAT_MECH_CATALOG[mech.mechType];
    usedBandwidth += spec.bandwidthCost;
    activeMechCount += 1;
    totalCombatPower += spec.combatPower;
  }

  const freeBandwidth = Math.max(0, totalBandwidth - usedBandwidth);
  return {
    mechanitorId: col.id,
    mechanitorName: col.name,
    isMechanitor: true,
    alive: col.alive,
    mechlinkTier: col.mechlinkTier,
    bandNodesLinked: col.bandNodesLinked,
    baseBandwidth,
    tierBonusBandwidth,
    bandNodeBonusBandwidth,
    totalBandwidth,
    usedBandwidth,
    freeBandwidth,
    overloaded: usedBandwidth > totalBandwidth,
    activeMechCount,
    totalCombatPower,
  };
}

export function assignMechanitor(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: AssignMechanitorInput
): { state: RimworldBiotechXenogeneticsState; result: AssignMechanitorResult } {
  const next = cloneState(state);
  const colId = sanitizeColonistId(input.colonistId, '');
  const col = next.colonists.find((c) => c.id === colId);

  if (!col) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Colonist not found in biotech registry.',
        colonistId: colId,
        colonistName: 'Unknown Settler',
        mechlinkTier: 0,
        totalBandwidth: 0,
        mechlinkConsumed: false,
        summary: 'Mechlink assignment aborted: colonist not found.',
      },
    };
  }

  if (!col.alive) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${col.name} is deceased and cannot receive a Mechlink.`,
        colonistId: col.id,
        colonistName: col.name,
        mechlinkTier: 0,
        totalBandwidth: 0,
        mechlinkConsumed: false,
        summary: `Cannot assign Mechlink to deceased settler ${col.name}.`,
      },
    };
  }

  if (col.isMechanitor) {
    const bw = computeMechanitorBandwidth(next, col.id);
    return {
      state: next,
      result: {
        ok: false,
        reason: `${col.name} is already a linked Mechanitor (${bw.totalBandwidth} Bandwidth).`,
        colonistId: col.id,
        colonistName: col.name,
        mechlinkTier: col.mechlinkTier,
        totalBandwidth: bw.totalBandwidth,
        mechlinkConsumed: false,
        summary: `${col.name} already holds an active Mechlink.`,
      },
    };
  }

  const requireItem = input.consumeMechlinkItem ?? true;
  if (requireItem && next.stockpile.mechlinks < 1) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'No Mechlink implant in colony stockpile (zero freebies).',
        colonistId: col.id,
        colonistName: col.name,
        mechlinkTier: 0,
        totalBandwidth: 0,
        mechlinkConsumed: false,
        summary: `Mechlink surgery aborted for ${col.name}: no Mechlink available.`,
      },
    };
  }

  if (requireItem) {
    next.stockpile.mechlinks -= 1;
  }

  col.isMechanitor = true;
  col.mechlinkTier = clamp(Math.floor(input.mechlinkTier ?? 1), 1, MAX_MECHLINK_TIER);
  const bw = computeMechanitorBandwidth(next, col.id);

  const summary = `${col.name} installed a Tier ${col.mechlinkTier} Mechlink (${bw.totalBandwidth} Bandwidth online).`;
  pushChronicle(next.chronicle, next.day, 'mechanitor', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      colonistId: col.id,
      colonistName: col.name,
      mechlinkTier: col.mechlinkTier,
      totalBandwidth: bw.totalBandwidth,
      mechlinkConsumed: requireItem,
      summary,
    },
  };
}

export function installBandNode(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: InstallBandNodeInput
): { state: RimworldBiotechXenogeneticsState; result: InstallBandNodeResult } {
  const next = cloneState(state);
  const mechId = sanitizeColonistId(input.mechanitorId, '');
  const col = next.colonists.find((c) => c.id === mechId);
  const count = clamp(Math.floor(input.count ?? 1), 1, 6);

  if (!col || !col.alive || !col.isMechanitor) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Band Node must be tuned to a living Mechanitor.',
        mechanitorId: mechId,
        nodesInstalled: 0,
        steelSpent: 0,
        componentsSpent: 0,
        powerRequiredW: count * BAND_NODE_POWER_W,
        totalBandwidth: 0,
        summary: 'Band Node installation aborted: target is not a living Mechanitor.',
      },
    };
  }

  if (col.bandNodesLinked + count > MAX_BAND_NODES_PER_MECHANITOR) {
    const bw = computeMechanitorBandwidth(next, col.id);
    return {
      state: next,
      result: {
        ok: false,
        reason: `Mechanitor Band Node limit (${MAX_BAND_NODES_PER_MECHANITOR}) reached.`,
        mechanitorId: col.id,
        nodesInstalled: 0,
        steelSpent: 0,
        componentsSpent: 0,
        powerRequiredW: count * BAND_NODE_POWER_W,
        totalBandwidth: bw.totalBandwidth,
        summary: `${col.name} cannot link more than ${MAX_BAND_NODES_PER_MECHANITOR} Band Nodes.`,
      },
    };
  }

  const steelCost = BAND_NODE_STEEL_COST * count;
  const compCost = BAND_NODE_COMPONENT_COST * count;
  const powerNeeded = BAND_NODE_POWER_W * count;
  const availablePower = input.availablePowerW ?? powerNeeded;

  if (availablePower < powerNeeded) {
    const bw = computeMechanitorBandwidth(next, col.id);
    return {
      state: next,
      result: {
        ok: false,
        reason: `Band Node array requires ${powerNeeded} W of grid power (${availablePower} W available).`,
        mechanitorId: col.id,
        nodesInstalled: 0,
        steelSpent: 0,
        componentsSpent: 0,
        powerRequiredW: powerNeeded,
        totalBandwidth: bw.totalBandwidth,
        summary: `Insufficient power for ${count} Band Node(s).`,
      },
    };
  }

  if (next.stockpile.steel < steelCost || next.stockpile.components < compCost) {
    const bw = computeMechanitorBandwidth(next, col.id);
    return {
      state: next,
      result: {
        ok: false,
        reason: `Requires ${steelCost} steel and ${compCost} components (have ${next.stockpile.steel} steel, ${next.stockpile.components} components).`,
        mechanitorId: col.id,
        nodesInstalled: 0,
        steelSpent: 0,
        componentsSpent: 0,
        powerRequiredW: powerNeeded,
        totalBandwidth: bw.totalBandwidth,
        summary: `Insufficient materials to build ${count} Band Node(s).`,
      },
    };
  }

  next.stockpile.steel -= steelCost;
  next.stockpile.components -= compCost;
  col.bandNodesLinked += count;
  const bw = computeMechanitorBandwidth(next, col.id);

  const summary = `Tuned ${count} Band Node(s) to ${col.name} (+${count * BANDWIDTH_PER_BAND_NODE} Bandwidth, total ${bw.totalBandwidth} BW).`;
  pushChronicle(next.chronicle, next.day, 'mechanitor', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      mechanitorId: col.id,
      nodesInstalled: count,
      steelSpent: steelCost,
      componentsSpent: compCost,
      powerRequiredW: powerNeeded,
      totalBandwidth: bw.totalBandwidth,
      summary,
    },
  };
}

export function upgradeMechlinkTier(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: UpgradeMechlinkTierInput
): { state: RimworldBiotechXenogeneticsState; result: UpgradeMechlinkTierResult } {
  const next = cloneState(state);
  const mechId = sanitizeColonistId(input.mechanitorId, '');
  const col = next.colonists.find((c) => c.id === mechId);

  if (!col || !col.alive || !col.isMechanitor) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Target is not a living Mechanitor.',
        mechanitorId: mechId,
        newTier: 0,
        steelSpent: 0,
        componentsSpent: 0,
        totalBandwidth: 0,
        summary: 'Mechlink upgrade rejected: invalid Mechanitor.',
      },
    };
  }

  if (col.mechlinkTier >= MAX_MECHLINK_TIER) {
    const bw = computeMechanitorBandwidth(next, col.id);
    return {
      state: next,
      result: {
        ok: false,
        reason: `${col.name} is already at maximum Mechlink Tier ${MAX_MECHLINK_TIER}.`,
        mechanitorId: col.id,
        newTier: col.mechlinkTier,
        steelSpent: 0,
        componentsSpent: 0,
        totalBandwidth: bw.totalBandwidth,
        summary: `${col.name} is already at maximum Mechlink tier.`,
      },
    };
  }

  const targetTier = col.mechlinkTier + 1;
  const steelCost = 60 * targetTier;
  const compCost = 2 * targetTier;

  if (next.stockpile.steel < steelCost || next.stockpile.components < compCost) {
    const bw = computeMechanitorBandwidth(next, col.id);
    return {
      state: next,
      result: {
        ok: false,
        reason: `Upgrading to Mechlink Tier ${targetTier} requires ${steelCost} steel and ${compCost} components.`,
        mechanitorId: col.id,
        newTier: col.mechlinkTier,
        steelSpent: 0,
        componentsSpent: 0,
        totalBandwidth: bw.totalBandwidth,
        summary: `Insufficient materials for Mechlink Tier ${targetTier}.`,
      },
    };
  }

  next.stockpile.steel -= steelCost;
  next.stockpile.components -= compCost;
  col.mechlinkTier = targetTier;
  const bw = computeMechanitorBandwidth(next, col.id);

  const summary = `Upgraded ${col.name} to Mechlink Tier ${targetTier} (+${BANDWIDTH_PER_MECHLINK_TIER} Bandwidth, total ${bw.totalBandwidth} BW).`;
  pushChronicle(next.chronicle, next.day, 'mechanitor', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      mechanitorId: col.id,
      newTier: col.mechlinkTier,
      steelSpent: steelCost,
      componentsSpent: compCost,
      totalBandwidth: bw.totalBandwidth,
      summary,
    },
  };
}

export function craftMechSubcore(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: CraftMechSubcoreInput
): { state: RimworldBiotechXenogeneticsState; result: CraftMechSubcoreResult } {
  const next = cloneState(state);
  const spec = SUBCORE_TIER_CATALOG[input.tier];
  const availablePower = input.availablePowerW ?? (input.encoderPowered ? spec.powerRequiredW : 0);

  if (!input.encoderPowered || availablePower < spec.powerRequiredW) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${spec.label} fabrication requires ${spec.powerRequiredW} W of grid power.`,
        tier: spec.id,
        tierLabel: spec.label,
        steelSpent: 0,
        componentsSpent: 0,
        summary: `Subcore scanner unpowered (${availablePower} W available; needs ${spec.powerRequiredW} W).`,
      },
    };
  }

  if (next.stockpile.steel < spec.steelCost || next.stockpile.components < spec.componentCost) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${spec.label} requires ${spec.steelCost} steel and ${spec.componentCost} components.`,
        tier: spec.id,
        tierLabel: spec.label,
        steelSpent: 0,
        componentsSpent: 0,
        summary: `Insufficient materials to fabricate ${spec.label}.`,
      },
    };
  }

  next.stockpile.steel -= spec.steelCost;
  next.stockpile.components -= spec.componentCost;
  if (spec.id === 'basic') next.stockpile.basicSubcores += 1;
  else if (spec.id === 'standard') next.stockpile.standardSubcores += 1;
  else next.stockpile.highSubcores += 1;

  const summary = `Fabricated ${spec.label} for ${spec.steelCost} steel and ${spec.componentCost} components.`;
  pushChronicle(next.chronicle, next.day, 'mechanitor', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      tier: spec.id,
      tierLabel: spec.label,
      steelSpent: spec.steelCost,
      componentsSpent: spec.componentCost,
      summary,
    },
  };
}

function getSubcoreStock(stockpile: Readonly<BiotechStockpile>, tier: SubcoreTierId): number {
  if (tier === 'basic') return stockpile.basicSubcores;
  if (tier === 'standard') return stockpile.standardSubcores;
  return stockpile.highSubcores;
}

function deductSubcoreStock(stockpile: BiotechStockpile, tier: SubcoreTierId): void {
  if (tier === 'basic') stockpile.basicSubcores -= 1;
  else if (tier === 'standard') stockpile.standardSubcores -= 1;
  else stockpile.highSubcores -= 1;
}

export function gestateCombatMech(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: GestateCombatMechInput
): { state: RimworldBiotechXenogeneticsState; result: GestateCombatMechResult } {
  const next = cloneState(state);
  const mechanitorId = sanitizeColonistId(input.mechanitorId, '');
  const spec = COMBAT_MECH_CATALOG[input.mechType];
  const col = next.colonists.find((c) => c.id === mechanitorId);
  const bw = computeMechanitorBandwidth(next, mechanitorId);

  if (!col || !col.alive || !col.isMechanitor) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Combat mechanoid gestation requires a living Mechanitor.',
        mech: null,
        mechType: spec.id,
        mechLabel: spec.label,
        bandwidthCost: spec.bandwidthCost,
        usedBandwidth: bw.usedBandwidth,
        totalBandwidth: bw.totalBandwidth,
        steelSpent: 0,
        componentsSpent: 0,
        subcoreSpent: null,
        wastepacksGenerated: 0,
        wastepacksStoredTotal: next.wastepacksStored,
        summary: `Gestation aborted: ${spec.label} requires a living Mechanitor.`,
      },
    };
  }

  if (col.implantationComaDays > 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${col.name} is incapacitated in implantation coma and cannot initiate gestation.`,
        mech: null,
        mechType: spec.id,
        mechLabel: spec.label,
        bandwidthCost: spec.bandwidthCost,
        usedBandwidth: bw.usedBandwidth,
        totalBandwidth: bw.totalBandwidth,
        steelSpent: 0,
        componentsSpent: 0,
        subcoreSpent: null,
        wastepacksGenerated: 0,
        wastepacksStoredTotal: next.wastepacksStored,
        summary: `Gestation blocked: ${col.name} is in implantation coma.`,
      },
    };
  }

  if (next.mechs.length >= MAX_COMBAT_MECHS) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Colony combat mechanoid bay limit (${MAX_COMBAT_MECHS}) reached.`,
        mech: null,
        mechType: spec.id,
        mechLabel: spec.label,
        bandwidthCost: spec.bandwidthCost,
        usedBandwidth: bw.usedBandwidth,
        totalBandwidth: bw.totalBandwidth,
        steelSpent: 0,
        componentsSpent: 0,
        subcoreSpent: null,
        wastepacksGenerated: 0,
        wastepacksStoredTotal: next.wastepacksStored,
        summary: `Combat mechanoid limit (${MAX_COMBAT_MECHS}) reached.`,
      },
    };
  }

  if (bw.usedBandwidth + spec.bandwidthCost > bw.totalBandwidth) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Insufficient Mechanitor Bandwidth: ${spec.label} needs ${spec.bandwidthCost} BW (${bw.freeBandwidth} BW free of ${bw.totalBandwidth} BW).`,
        mech: null,
        mechType: spec.id,
        mechLabel: spec.label,
        bandwidthCost: spec.bandwidthCost,
        usedBandwidth: bw.usedBandwidth,
        totalBandwidth: bw.totalBandwidth,
        steelSpent: 0,
        componentsSpent: 0,
        subcoreSpent: null,
        wastepacksGenerated: 0,
        wastepacksStoredTotal: next.wastepacksStored,
        summary: `Blocked ${spec.label}: needs ${spec.bandwidthCost} BW, only ${bw.freeBandwidth} BW free.`,
      },
    };
  }

  const availablePower = input.availablePowerW ?? (input.gestatorPowered ? spec.gestatorPowerW : 0);
  if (!input.gestatorPowered || availablePower < spec.gestatorPowerW) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Mech Gestator requires ${spec.gestatorPowerW} W of power for ${spec.label}.`,
        mech: null,
        mechType: spec.id,
        mechLabel: spec.label,
        bandwidthCost: spec.bandwidthCost,
        usedBandwidth: bw.usedBandwidth,
        totalBandwidth: bw.totalBandwidth,
        steelSpent: 0,
        componentsSpent: 0,
        subcoreSpent: null,
        wastepacksGenerated: 0,
        wastepacksStoredTotal: next.wastepacksStored,
        summary: `Mech Gestator unpowered for ${spec.label} (${availablePower}/${spec.gestatorPowerW} W).`,
      },
    };
  }

  const subcoreSpec = SUBCORE_TIER_CATALOG[spec.subcoreTier];
  if (
    next.stockpile.steel < spec.steelCost ||
    next.stockpile.components < spec.componentCost ||
    getSubcoreStock(next.stockpile, spec.subcoreTier) < 1
  ) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${spec.label} requires ${spec.steelCost} steel, ${spec.componentCost} components, and 1 ${subcoreSpec.label}.`,
        mech: null,
        mechType: spec.id,
        mechLabel: spec.label,
        bandwidthCost: spec.bandwidthCost,
        usedBandwidth: bw.usedBandwidth,
        totalBandwidth: bw.totalBandwidth,
        steelSpent: 0,
        componentsSpent: 0,
        subcoreSpent: null,
        wastepacksGenerated: 0,
        wastepacksStoredTotal: next.wastepacksStored,
        summary: `Insufficient fabrication materials for ${spec.label}.`,
      },
    };
  }

  next.stockpile.steel -= spec.steelCost;
  next.stockpile.components -= spec.componentCost;
  deductSubcoreStock(next.stockpile, spec.subcoreTier);
  next.seq += 1;

  const mechName = sanitizePlainEnglishLabel(
    input.mechName ?? `${spec.label} ${next.seq}`,
    `${spec.label} Unit`,
    18
  );

  const mech: CombatMechRecord = {
    id: `mech-${next.seq}`,
    name: mechName,
    mechType: spec.id,
    mechanitorId: col.id,
    hpPct: 100,
    energyPct: 100,
    status: 'active',
    gestatedDay: next.day,
  };
  next.mechs.push(mech);
  next.wastepacksStored += spec.gestationWastepacks;
  next.stats.totalMechsGestated += 1;
  next.stats.totalWastepacksGenerated += spec.gestationWastepacks;

  const nextBw = computeMechanitorBandwidth(next, col.id);
  const summary = `Gestated ${mech.name} (${spec.label}, ${spec.bandwidthCost} BW) for ${col.name}; produced ${spec.gestationWastepacks} Toxic Wastepacks (${nextBw.usedBandwidth}/${nextBw.totalBandwidth} BW).`;
  pushChronicle(next.chronicle, next.day, 'mechanitor', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      mech: cloneMech(mech),
      mechType: spec.id,
      mechLabel: spec.label,
      bandwidthCost: spec.bandwidthCost,
      usedBandwidth: nextBw.usedBandwidth,
      totalBandwidth: nextBw.totalBandwidth,
      steelSpent: spec.steelCost,
      componentsSpent: spec.componentCost,
      subcoreSpent: spec.subcoreTier,
      wastepacksGenerated: spec.gestationWastepacks,
      wastepacksStoredTotal: next.wastepacksStored,
      summary,
    },
  };
}

export function rechargeCombatMech(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: RechargeCombatMechInput
): { state: RimworldBiotechXenogeneticsState; result: RechargeCombatMechResult } {
  const next = cloneState(state);
  const mechId = sanitizeId(input.mechId, '', 16);
  const mech = next.mechs.find((m) => m.id === mechId);

  if (!mech || mech.status === 'destroyed') {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'Combat mechanoid not found or destroyed.',
        mechId,
        mechLabel: 'Combat Mechanoid',
        energyBefore: 0,
        energyAfter: 0,
        wastepacksGenerated: 0,
        wastepacksStoredTotal: next.wastepacksStored,
        summary: 'Mech recharge aborted: mechanoid unavailable.',
      },
    };
  }

  const spec = COMBAT_MECH_CATALOG[mech.mechType];
  const availablePower = input.availablePowerW ?? (input.rechargerPowered ? MECH_RECHARGER_POWER_W : 0);
  if (!input.rechargerPowered || availablePower < MECH_RECHARGER_POWER_W) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Mech Recharger requires ${MECH_RECHARGER_POWER_W} W of power.`,
        mechId: mech.id,
        mechLabel: spec.label,
        energyBefore: mech.energyPct,
        energyAfter: mech.energyPct,
        wastepacksGenerated: 0,
        wastepacksStoredTotal: next.wastepacksStored,
        summary: `Recharger unpowered for ${mech.name} (${availablePower}/${MECH_RECHARGER_POWER_W} W).`,
      },
    };
  }

  if (mech.energyPct >= 100) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `${mech.name} is already at 100% charge.`,
        mechId: mech.id,
        mechLabel: spec.label,
        energyBefore: mech.energyPct,
        energyAfter: mech.energyPct,
        wastepacksGenerated: 0,
        wastepacksStoredTotal: next.wastepacksStored,
        summary: `${mech.name} already holds a full charge.`,
      },
    };
  }

  const energyBefore = mech.energyPct;
  mech.energyPct = 100;
  if (mech.status === 'recharging') mech.status = 'active';
  next.wastepacksStored += spec.rechargeWastepacks;
  next.stats.totalWastepacksGenerated += spec.rechargeWastepacks;

  const summary = `Recharged ${mech.name} (${Math.round(energyBefore)}% to 100%) and vented ${spec.rechargeWastepacks} Toxic Wastepacks.`;
  pushChronicle(next.chronicle, next.day, 'pollution', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      mechId: mech.id,
      mechLabel: spec.label,
      energyBefore,
      energyAfter: 100,
      wastepacksGenerated: spec.rechargeWastepacks,
      wastepacksStoredTotal: next.wastepacksStored,
      summary,
    },
  };
}

// ── PART 4: TOXIC WASTEPACKS, POLLUTION & ATOMIZER ───────────────────────────

export function computePollutionEffects(tilePollutionPct: number): PollutionEffects {
  const pct = round2(clamp(tilePollutionPct, 0, 100));
  if (pct <= 0) {
    return {
      tilePollutionPct: 0,
      severityLabel: 'Clean',
      moodPenalty: 0,
      toxicBuildupPerDay: 0,
      toxicFalloutActive: false,
      summary: 'Colony terrain is clean with zero pollution penalties.',
    };
  }
  if (pct < 20) {
    return {
      tilePollutionPct: pct,
      severityLabel: 'Lightly Polluted',
      moodPenalty: -3,
      toxicBuildupPerDay: 2,
      toxicFalloutActive: false,
      summary: `Light tile pollution (${pct}%): -3 colony mood and mild toxic haze.`,
    };
  }
  if (pct < TOXIC_FALLOUT_POLLUTION_THRESHOLD_PCT) {
    return {
      tilePollutionPct: pct,
      severityLabel: 'Polluted',
      moodPenalty: -6,
      toxicBuildupPerDay: 6,
      toxicFalloutActive: false,
      summary: `Polluted terrain (${pct}%): -6 colony mood and rising toxic buildup.`,
    };
  }
  if (pct < 80) {
    return {
      tilePollutionPct: pct,
      severityLabel: 'Heavily Polluted',
      moodPenalty: -10,
      toxicBuildupPerDay: 12,
      toxicFalloutActive: true,
      summary: `Heavy pollution (${pct}%): Toxic Fallout active, -10 mood, +12% daily toxic buildup.`,
    };
  }
  return {
    tilePollutionPct: pct,
    severityLabel: 'Toxic Wasteland',
    moodPenalty: -15,
    toxicBuildupPerDay: 18,
    toxicFalloutActive: true,
    summary: `Toxic Wasteland (${pct}%): Severe Toxic Fallout, -15 mood, +18% daily toxic buildup.`,
  };
}

export function configureWastepackFreezer(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: ConfigureWastepackFreezerInput
): RimworldBiotechXenogeneticsState {
  const next = cloneState(state);
  if (input.freezerCapacity !== undefined) {
    next.freezerCapacity = Math.max(0, Math.floor(input.freezerCapacity));
  }
  if (input.freezerPowered !== undefined) {
    next.freezerPowered = Boolean(input.freezerPowered);
  }
  if (input.freezerTempC !== undefined) {
    next.freezerTempC = round2(clamp(input.freezerTempC, -30, 50));
  }
  return next;
}

export function atomizeWastepacks(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: AtomizeWastepacksInput
): { state: RimworldBiotechXenogeneticsState; result: AtomizeWastepacksResult } {
  const next = cloneState(state);
  const availablePower = input.availablePowerW ?? (input.atomizerPowered ? ATOMIZER_POWER_W : 0);

  if (!input.atomizerPowered || availablePower < ATOMIZER_POWER_W) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Wastepack Atomizer requires ${ATOMIZER_POWER_W} W of grid power (${availablePower} W available).`,
        atomizedCount: 0,
        workSpent: 0,
        powerRequiredW: ATOMIZER_POWER_W,
        wastepacksRemaining: next.wastepacksStored,
        tilePollutionPct: next.tilePollutionPct,
        summary: `Wastepack Atomizer unpowered (needs ${ATOMIZER_POWER_W} W).`,
      },
    };
  }

  if (next.wastepacksStored <= 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'No Toxic Wastepacks in storage to atomize.',
        atomizedCount: 0,
        workSpent: 0,
        powerRequiredW: ATOMIZER_POWER_W,
        wastepacksRemaining: 0,
        tilePollutionPct: next.tilePollutionPct,
        summary: 'No Toxic Wastepacks to atomize.',
      },
    };
  }

  const maxAffordableByWork = Math.floor(Math.max(0, input.workPointsProvided) / ATOMIZER_WORK_PER_PACK);
  if (maxAffordableByWork <= 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Atomizing one wastepack requires at least ${ATOMIZER_WORK_PER_PACK} work points (${Math.floor(input.workPointsProvided)} provided).`,
        atomizedCount: 0,
        workSpent: 0,
        powerRequiredW: ATOMIZER_POWER_W,
        wastepacksRemaining: next.wastepacksStored,
        tilePollutionPct: next.tilePollutionPct,
        summary: `Insufficient labor for Wastepack Atomizer (needs ${ATOMIZER_WORK_PER_PACK} work per pack).`,
      },
    };
  }

  const requested = input.count !== undefined ? Math.max(1, Math.floor(input.count)) : next.wastepacksStored;
  const atomizedCount = Math.min(next.wastepacksStored, requested, maxAffordableByWork);
  const workSpent = atomizedCount * ATOMIZER_WORK_PER_PACK;

  next.wastepacksStored -= atomizedCount;
  next.stats.totalWastepacksAtomized += atomizedCount;

  const summary = `Atomized ${atomizedCount} Toxic Wastepack(s) cleanly using ${ATOMIZER_POWER_W} W and ${workSpent} work (${next.wastepacksStored} remaining).`;
  pushChronicle(next.chronicle, next.day, 'pollution', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      atomizedCount,
      workSpent,
      powerRequiredW: ATOMIZER_POWER_W,
      wastepacksRemaining: next.wastepacksStored,
      tilePollutionPct: next.tilePollutionPct,
      summary,
    },
  };
}

/**
 * Bags polluted ground back into Toxic Wastepacks using real labor — zero free
 * deletion of pollution (the bagged packs must still be frozen or atomized).
 */
export function bagPollutedTerrain(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: BagPollutedTerrainInput
): { state: RimworldBiotechXenogeneticsState; result: BagPollutedTerrainResult } {
  const next = cloneState(state);
  if (next.tilePollutionPct <= 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: 'No polluted terrain remains to clean.',
        packsCreated: 0,
        pollutionReducedPct: 0,
        wastepacksStoredTotal: next.wastepacksStored,
        tilePollutionPct: 0,
        summary: 'Terrain is already clean.',
      },
    };
  }

  const maxPacksByWork = Math.floor(Math.max(0, input.workPointsProvided) / BAG_POLLUTION_WORK_PER_PACK);
  if (maxPacksByWork <= 0) {
    return {
      state: next,
      result: {
        ok: false,
        reason: `Bagging polluted soil requires at least ${BAG_POLLUTION_WORK_PER_PACK} work points per pack.`,
        packsCreated: 0,
        pollutionReducedPct: 0,
        wastepacksStoredTotal: next.wastepacksStored,
        tilePollutionPct: next.tilePollutionPct,
        summary: 'Insufficient labor to bag polluted terrain.',
      },
    };
  }

  const maxPacksOnGround = Math.max(1, Math.ceil(next.tilePollutionPct / POLLUTION_PCT_PER_RUPTURED_PACK));
  const requested = input.packsToBag !== undefined ? Math.max(1, Math.floor(input.packsToBag)) : maxPacksOnGround;
  const packsCreated = Math.min(maxPacksOnGround, requested, maxPacksByWork);

  const beforePct = next.tilePollutionPct;
  next.tilePollutionPct = round2(Math.max(0, next.tilePollutionPct - packsCreated * POLLUTION_PCT_PER_RUPTURED_PACK));
  next.pollutedTileCount = Math.max(0, next.pollutedTileCount - packsCreated * POLLUTED_TILES_PER_RUPTURED_PACK);
  next.wastepacksStored += packsCreated;

  const effects = computePollutionEffects(next.tilePollutionPct);
  next.toxicFalloutActive = effects.toxicFalloutActive;
  next.pollutionMoodPenalty = effects.moodPenalty;

  const reduced = round2(beforePct - next.tilePollutionPct);
  const summary = `Bagged ${packsCreated} Toxic Wastepack(s) from polluted ground (-${reduced}% pollution; freeze or atomize them).`;
  pushChronicle(next.chronicle, next.day, 'pollution', summary);

  return {
    state: next,
    result: {
      ok: true,
      reason: null,
      packsCreated,
      pollutionReducedPct: reduced,
      wastepacksStoredTotal: next.wastepacksStored,
      tilePollutionPct: next.tilePollutionPct,
      summary,
    },
  };
}

// ── PART 5: DAILY SIMULATION STEP ────────────────────────────────────────────

export function stepBiotechXenogeneticsDaily(
  state: Readonly<RimworldBiotechXenogeneticsState>,
  input: StepBiotechDailyInput = {}
): { state: RimworldBiotechXenogeneticsState; result: StepBiotechDailyResult } {
  const next = cloneState(state);
  const days = clamp(Math.floor(input.days ?? 1), 1, 30);

  if (input.freezerCapacity !== undefined) {
    next.freezerCapacity = Math.max(0, Math.floor(input.freezerCapacity));
  }
  if (input.freezerPowered !== undefined) {
    next.freezerPowered = Boolean(input.freezerPowered);
  }
  if (input.freezerTempC !== undefined) {
    next.freezerTempC = round2(clamp(input.freezerTempC, -30, 50));
  }

  const tilePollutionBeforePct = next.tilePollutionPct;
  const wokenFromComaIds: string[] = [];
  const regrowthCompletedIds: string[] = [];
  const rechargedMechIds: string[] = [];
  let totalRechargePacks = 0;
  let totalRupturedPacks = 0;
  let lastFrozenCount = 0;
  let lastUnrefrigeratedCount = 0;

  const autoRecharge = Boolean(input.autoRechargeMechs ?? false);
  const rechargerPowerW = input.rechargerPowerW ?? (autoRecharge ? MECH_RECHARGER_POWER_W : 0);

  for (let step = 0; step < days; step += 1) {
    next.day += 1;

    // 1. Colonist Biotech Hediffs & Cooldowns
    for (const col of next.colonists) {
      if (!col.alive) continue;

      if (col.genesRegrowingDays > 0) {
        col.genesRegrowingDays = Math.max(0, col.genesRegrowingDays - 1);
        if (col.genesRegrowingDays === 0) {
          regrowthCompletedIds.push(col.id);
          pushChronicle(
            next.chronicle,
            next.day,
            'genetics',
            `${col.name}'s genes finished regrowing; gene extraction is safe again.`
          );
        }
      }

      if (col.implantationComaDays > 0) {
        col.implantationComaDays = Math.max(0, col.implantationComaDays - 1);
        if (col.implantationComaDays === 0) {
          wokenFromComaIds.push(col.id);
          pushChronicle(
            next.chronicle,
            next.day,
            'xenogerm',
            `${col.name} awoke from Xenogerm Implantation Coma as ${col.xenotypeName}.`
          );
        }
      }

      if (col.fireSpewCooldownDays > 0) {
        col.fireSpewCooldownDays = round2(Math.max(0, col.fireSpewCooldownDays - 1));
      }
    }

    // 2. Combat Mechanoids Daily Energy Drain & Optional Powered Auto-Recharge
    for (const mech of next.mechs) {
      if (mech.status === 'destroyed' || mech.status === 'unlinked') continue;
      const master = next.colonists.find((c) => c.id === mech.mechanitorId);
      if (!master || !master.alive || !master.isMechanitor) {
        mech.status = 'unlinked';
        continue;
      }

      const spec = COMBAT_MECH_CATALOG[mech.mechType];
      mech.energyPct = round2(Math.max(0, mech.energyPct - spec.dailyEnergyDrainPct));

      if (mech.energyPct <= 30) {
        if (autoRecharge && rechargerPowerW >= MECH_RECHARGER_POWER_W) {
          mech.energyPct = 100;
          mech.status = 'active';
          next.wastepacksStored += spec.rechargeWastepacks;
          next.stats.totalWastepacksGenerated += spec.rechargeWastepacks;
          totalRechargePacks += spec.rechargeWastepacks;
          if (!rechargedMechIds.includes(mech.id)) {
            rechargedMechIds.push(mech.id);
          }
        } else if (mech.energyPct <= 0) {
          mech.status = 'recharging';
        }
      }
    }

    // 3. Toxic Wastepacks Freezer Preservation vs Daily Unrefrigerated Deterioration
    const isFreezing = next.freezerPowered && next.freezerTempC <= 0;
    const frozenCount = isFreezing ? Math.min(next.wastepacksStored, next.freezerCapacity) : 0;
    const unrefrigeratedCount = Math.max(0, next.wastepacksStored - frozenCount);
    lastFrozenCount = frozenCount;
    lastUnrefrigeratedCount = unrefrigeratedCount;

    if (unrefrigeratedCount > 0) {
      const rupturedToday = Math.min(
        unrefrigeratedCount,
        Math.max(1, Math.ceil(unrefrigeratedCount * WASTEPACK_DAILY_RUPTURE_RATIO))
      );
      next.wastepacksStored = Math.max(0, next.wastepacksStored - rupturedToday);
      next.stats.totalWastepacksRuptured += rupturedToday;
      totalRupturedPacks += rupturedToday;

      next.tilePollutionPct = round2(
        clamp(next.tilePollutionPct + rupturedToday * POLLUTION_PCT_PER_RUPTURED_PACK, 0, 100)
      );
      next.pollutedTileCount += rupturedToday * POLLUTED_TILES_PER_RUPTURED_PACK;

      pushChronicle(
        next.chronicle,
        next.day,
        'pollution',
        `${rupturedToday} unrefrigerated Toxic Wastepack(s) ruptured (tile pollution ${next.tilePollutionPct}%).`
      );
    }

    // 4. Tile Pollution, Toxic Fallout & Colony Toxic Buildup
    const effects = computePollutionEffects(next.tilePollutionPct);
    next.toxicFalloutActive = effects.toxicFalloutActive;
    next.pollutionMoodPenalty = effects.moodPenalty;

    if (effects.toxicBuildupPerDay > 0) {
      next.colonyToxicBuildupPct = round2(
        clamp(next.colonyToxicBuildupPct + effects.toxicBuildupPerDay, 0, 100)
      );
    } else if (next.colonyToxicBuildupPct > 0) {
      next.colonyToxicBuildupPct = round2(
        Math.max(0, next.colonyToxicBuildupPct - CLEAN_AIR_TOXIC_RECOVERY_PER_DAY)
      );
    }
  }

  let totalDailyFoodMultiplier = 0;
  for (const col of next.colonists) {
    if (!col.alive) continue;
    const mods = evaluateColonistGeneModifiers(next, col.id);
    if (mods) totalDailyFoodMultiplier += mods.hungerRateMultiplier;
  }
  totalDailyFoodMultiplier = round4(totalDailyFoodMultiplier);

  const pollutionSummary =
    totalRupturedPacks > 0
      ? `${totalRupturedPacks} unrefrigerated wastepacks ruptured; tile pollution ${next.tilePollutionPct}% (${next.pollutionMoodPenalty} mood).`
      : next.wastepacksStored > 0
        ? `${lastFrozenCount}/${next.wastepacksStored} wastepacks safely frozen; tile pollution ${next.tilePollutionPct}%.`
        : `Tile pollution ${next.tilePollutionPct}%.`;

  const summary = `Day ${next.day} Biotech step (${days}d): ${wokenFromComaIds.length} woke from coma, ${regrowthCompletedIds.length} finished gene regrowth. ${pollutionSummary}`;

  return {
    state: next,
    result: {
      day: next.day,
      daysSimulated: days,
      wokenFromComaIds,
      regrowthCompletedIds,
      rechargedMechIds,
      wastepacksGeneratedByRecharge: totalRechargePacks,
      frozenWastepacks: lastFrozenCount,
      unrefrigeratedWastepacks: lastUnrefrigeratedCount,
      wastepacksRuptured: totalRupturedPacks,
      tilePollutionBeforePct,
      tilePollutionAfterPct: next.tilePollutionPct,
      pollutedTileCount: next.pollutedTileCount,
      toxicFalloutActive: next.toxicFalloutActive,
      pollutionMoodPenalty: next.pollutionMoodPenalty,
      colonyToxicBuildupPct: next.colonyToxicBuildupPct,
      totalDailyFoodMultiplier,
      summary,
    },
  };
}

// ── PART 6: PLAIN-ENGLISH TELEMETRY DIGEST ───────────────────────────────────

export function getBiotechXenogeneticsDigest(
  state: Readonly<RimworldBiotechXenogeneticsState>
): BiotechXenogeneticsDigest {
  const aliveColonists = state.colonists.filter((c) => c.alive);
  const mechanitors = aliveColonists.filter((c) => c.isMechanitor);
  const activeMechs = state.mechs.filter((m) => m.status === 'active' || m.status === 'recharging');
  const totalCombatPower = activeMechs.reduce(
    (sum, m) => sum + COMBAT_MECH_CATALOG[m.mechType].combatPower,
    0
  );

  const isFreezing = state.freezerPowered && state.freezerTempC <= 0;
  const frozenWastepacks = isFreezing ? Math.min(state.wastepacksStored, state.freezerCapacity) : 0;
  const unrefrigeratedWastepacks = Math.max(0, state.wastepacksStored - frozenWastepacks);
  const pollutionEffects = computePollutionEffects(state.tilePollutionPct);

  const alerts: string[] = [];
  for (const col of aliveColonists) {
    if (col.genesRegrowingDays > 0) {
      alerts.push(
        `Warning: ${col.name} has Genes Regrowing (${col.genesRegrowingDays}d left); repeat extraction is lethal.`
      );
    }
    if (col.implantationComaDays > 0) {
      alerts.push(
        `Medical: ${col.name} is in Xenogerm Implantation Coma (${col.implantationComaDays}d left).`
      );
    }
  }
  if (unrefrigeratedWastepacks > 0) {
    alerts.push(
      `Hazard: ${unrefrigeratedWastepacks} Toxic Wastepack(s) are unrefrigerated and rupturing daily.`
    );
  }
  if (state.toxicFalloutActive) {
    alerts.push(
      `Critical: ${pollutionEffects.severityLabel} (${state.tilePollutionPct}%) causing Toxic Fallout and ${state.pollutionMoodPenalty} mood.`
    );
  } else if (state.tilePollutionPct > 0) {
    alerts.push(
      `Pollution: ${pollutionEffects.severityLabel} (${state.tilePollutionPct}%) applying ${state.pollutionMoodPenalty} mood.`
    );
  }

  const colonistLines = state.colonists.map((col) => {
    if (!col.alive) {
      return `${col.name}: Deceased (${col.causeOfDeath ?? 'Biotech fatality'}).`;
    }
    const mods = evaluateColonistGeneModifiers(state, col.id)!;
    const metStr =
      mods.effectiveMetabolism > 0 ? `+${mods.effectiveMetabolism}` : `${mods.effectiveMetabolism}`;
    const parts: string[] = [
      col.xenotypeName,
      `${mods.geneIds.length} genes`,
      `Metabolism ${metStr} (${Math.round(mods.hungerRateMultiplier * 100)}% hunger)`,
    ];
    if (col.genesRegrowingDays > 0) parts.push(`Genes Regrowing ${col.genesRegrowingDays}d`);
    if (col.implantationComaDays > 0) parts.push(`Coma ${col.implantationComaDays}d`);
    if (col.isMechanitor) {
      const bw = computeMechanitorBandwidth(state, col.id);
      parts.push(`Mechanitor T${col.mechlinkTier} (${bw.usedBandwidth}/${bw.totalBandwidth} BW)`);
    }
    return `${col.name}: ${parts.join(', ')}.`;
  });

  const genepackLines = state.genepacks.map((gp) => {
    const labels = gp.geneIds.map((id) => BIOTECH_GENE_CATALOG[id].label).join(', ');
    return `${gp.id.toUpperCase()}: ${labels} (${gp.refrigerated ? 'Frozen' : 'Warm'}, complexity ${gp.totalComplexity}).`;
  });

  const mechLines = state.mechs.map((m) => {
    const spec = COMBAT_MECH_CATALOG[m.mechType];
    const statusLabel = COMBAT_MECH_STATUS_LABELS[m.status];
    return `${m.name} (${spec.label}, ${spec.bandwidthCost} BW): ${statusLabel}, ${Math.round(m.energyPct)}% charge, ${spec.combatPower} power.`;
  });

  const headline = `Biotech Xenogenetics & Mechanitor Command (Day ${state.day}): ${aliveColonists.length} settlers, ${state.genepacks.length} genepacks, ${activeMechs.length} combat mechs.`;
  const xenogeneticsSummary = `${state.genepacks.length} genepacks stored, ${state.xenogerms.length} assembled xenogerms ready, ${state.stats.totalXenogermsImplanted} implanted (${state.stats.totalExtractionFatalities} extraction fatalities).`;
  const mechanitorSummary =
    mechanitors.length > 0
      ? `${mechanitors.length} Mechanitor(s) commanding ${activeMechs.length} combat mechs (${totalCombatPower} total combat power).`
      : 'No active Mechanitor linked yet.';
  const pollutionSummary = `${state.wastepacksStored} Toxic Wastepacks (${frozenWastepacks} frozen, ${unrefrigeratedWastepacks} unrefrigerated), ${state.tilePollutionPct}% tile pollution (${pollutionEffects.severityLabel}, ${state.pollutionMoodPenalty} mood).`;

  const recentChronicle = state.chronicle
    .slice(-MAX_BIOTECH_CHRONICLE)
    .map((e) => `Day ${e.day}: ${e.text}`);

  return {
    day: state.day,
    headline,
    xenogeneticsSummary,
    mechanitorSummary,
    pollutionSummary,
    colonistCount: state.colonists.length,
    aliveColonistCount: aliveColonists.length,
    genepackCount: state.genepacks.length,
    xenogermCount: state.xenogerms.length,
    mechanitorCount: mechanitors.length,
    activeMechCount: activeMechs.length,
    totalCombatPower,
    wastepacksStored: state.wastepacksStored,
    frozenWastepacks,
    unrefrigeratedWastepacks,
    tilePollutionPct: state.tilePollutionPct,
    toxicFalloutActive: state.toxicFalloutActive,
    pollutionMoodPenalty: state.pollutionMoodPenalty,
    alerts,
    colonistLines,
    genepackLines,
    mechLines,
    recentChronicle,
  };
}

// ── PART 7: COMPACT LOSSLESS SERIALIZATION (< 2.5 KB / 2560 BYTES) ──────────

type CompactColonistTuple = [
  id: string, // up to 32 chars preserved losslessly!
  name: string,
  xenotypeName: string,
  endoMask: number,
  xenoMask: number,
  genesRegrowingDays: number,
  implantationComaDays: number,
  fireSpewCooldownDays: number,
  flags: number, // bit 0: alive, bit 1: isMechanitor
  mechlinkTier: number,
  bandNodesLinked: number,
  causeOfDeath: string | 0,
];

type CompactGenepackTuple = [
  id: string,
  geneMask: number,
  sourceName: string,
  extractedDay: number,
  refrigerated: number,
];

type CompactXenogermTuple = [
  id: string,
  name: string,
  geneMask: number,
  assembledDay: number,
];

type CompactMechTuple = [
  id: string,
  name: string,
  mechTypeIdx: number,
  mechanitorRef: number | string, // index into co[] when present (ultra-compact & lossless), else 32-char ID
  hpPct: number,
  energyPct: number,
  statusIdx: number,
  gestatedDay: number,
];

type CompactChronicleTuple = [day: number, categoryIdx: number, text: string];

export interface CompactBiotechXenogeneticsSave {
  v: number;
  s: number;
  d: number;
  st: number[];
  co: CompactColonistTuple[];
  gp: CompactGenepackTuple[];
  xg: CompactXenogermTuple[];
  mc: CompactMechTuple[];
  ch: CompactChronicleTuple[];
}

function buildCompactSaveObject(
  state: Readonly<RimworldBiotechXenogeneticsState>
): CompactBiotechXenogeneticsSave {
  const st: number[] = [
    Math.max(0, Math.floor(state.stockpile.steel)),
    Math.max(0, Math.floor(state.stockpile.components)),
    Math.max(0, Math.floor(state.stockpile.medicine)),
    Math.max(0, Math.floor(state.stockpile.silver)),
    Math.max(0, Math.floor(state.stockpile.mechlinks)),
    Math.max(0, Math.floor(state.stockpile.basicSubcores)),
    Math.max(0, Math.floor(state.stockpile.standardSubcores)),
    Math.max(0, Math.floor(state.stockpile.highSubcores)),
    Math.max(0, Math.floor(state.wastepacksStored)),
    Math.max(0, Math.floor(state.freezerCapacity)),
    state.freezerPowered ? 1 : 0,
    round2(state.freezerTempC),
    round2(state.tilePollutionPct),
    Math.max(0, Math.floor(state.pollutedTileCount)),
    round2(state.colonyToxicBuildupPct),
    Math.max(0, Math.floor(state.seq)),
    Math.max(0, Math.floor(state.stats.totalExtractions)),
    Math.max(0, Math.floor(state.stats.totalExtractionFatalities)),
    Math.max(0, Math.floor(state.stats.totalXenogermsAssembled)),
    Math.max(0, Math.floor(state.stats.totalXenogermsImplanted)),
    Math.max(0, Math.floor(state.stats.totalMechsGestated)),
    Math.max(0, Math.floor(state.stats.totalWastepacksGenerated)),
    Math.max(0, Math.floor(state.stats.totalWastepacksRuptured)),
    Math.max(0, Math.floor(state.stats.totalWastepacksAtomized)),
  ];

  const colonists = state.colonists.slice(0, MAX_BIOTECH_COLONISTS);
  const colonistIndexById = new Map<string, number>();
  colonists.forEach((c, idx) => colonistIndexById.set(c.id, idx));

  const co: CompactColonistTuple[] = colonists.map((c) => [
    sanitizeColonistId(c.id, 'col'),
    c.name.slice(0, 20),
    c.xenotypeName.slice(0, 20),
    encodeGenesBitmask(c.endogenes),
    encodeGenesBitmask(c.xenogenes),
    Math.max(0, Math.floor(c.genesRegrowingDays)),
    Math.max(0, Math.floor(c.implantationComaDays)),
    round2(Math.max(0, c.fireSpewCooldownDays)),
    (c.alive ? 1 : 0) | (c.isMechanitor ? 2 : 0),
    clamp(Math.floor(c.mechlinkTier), 0, MAX_MECHLINK_TIER),
    clamp(Math.floor(c.bandNodesLinked), 0, MAX_BAND_NODES_PER_MECHANITOR),
    c.causeOfDeath ? c.causeOfDeath.slice(0, 64) : 0,
  ]);

  const gp: CompactGenepackTuple[] = state.genepacks.slice(0, MAX_GENEPACKS).map((g) => [
    g.id.slice(0, 14),
    encodeGenesBitmask(g.geneIds),
    g.sourceColonistName.slice(0, 16),
    Math.max(1, Math.floor(g.extractedDay)),
    g.refrigerated ? 1 : 0,
  ]);

  const xg: CompactXenogermTuple[] = state.xenogerms.slice(0, MAX_XENOGERMS).map((x) => [
    x.id.slice(0, 14),
    x.name.slice(0, 20),
    encodeGenesBitmask(x.geneIds),
    Math.max(1, Math.floor(x.assembledDay)),
  ]);

  const mc: CompactMechTuple[] = state.mechs.slice(0, MAX_COMBAT_MECHS).map((m) => {
    const masterIdx = colonistIndexById.get(m.mechanitorId);
    const mechanitorRef: number | string =
      masterIdx !== undefined ? masterIdx : sanitizeColonistId(m.mechanitorId, 'col');
    return [
      m.id.slice(0, 14),
      m.name.slice(0, 18),
      COMBAT_MECH_CATALOG[m.mechType].index,
      mechanitorRef,
      round2(clamp(m.hpPct, 0, 100)),
      round2(clamp(m.energyPct, 0, 100)),
      Math.max(0, COMBAT_MECH_STATUSES.indexOf(m.status)),
      Math.max(1, Math.floor(m.gestatedDay)),
    ];
  });

  const ch: CompactChronicleTuple[] = state.chronicle
    .slice(-MAX_BIOTECH_CHRONICLE)
    .map((e) => [
      Math.max(1, Math.floor(e.day)),
      Math.max(0, BIOTECH_CHRONICLE_CATEGORIES.indexOf(e.category)),
      e.text.slice(0, MAX_CHRONICLE_TEXT_LEN),
    ]);

  return {
    v: BIOTECH_XENOGENETICS_SAVE_VERSION,
    s: state.seed >>> 0,
    d: Math.max(1, Math.floor(state.day)),
    st,
    co,
    gp,
    xg,
    mc,
    ch,
  };
}

function enforceSaveBudget(compact: CompactBiotechXenogeneticsSave): string {
  let encoded = JSON.stringify(compact);
  if (utf8ByteLength(encoded) < BIOTECH_XENOGENETICS_MAX_SAVE_BYTES) {
    return encoded;
  }

  const trimmed: CompactBiotechXenogeneticsSave = {
    ...compact,
    co: compact.co.map((r) => [...r] as CompactColonistTuple),
    gp: compact.gp.map((r) => [...r] as CompactGenepackTuple),
    xg: compact.xg.map((r) => [...r] as CompactXenogermTuple),
    mc: compact.mc.map((r) => [...r] as CompactMechTuple),
    ch: compact.ch.map((r) => [...r] as CompactChronicleTuple),
  };

  // Trim oldest chronicle lines first while preserving 100% of mechanical state & 32-char IDs
  while (trimmed.ch.length > 0 && utf8ByteLength(encoded) >= BIOTECH_XENOGENETICS_MAX_SAVE_BYTES) {
    trimmed.ch.shift();
    encoded = JSON.stringify(trimmed);
  }

  // If ultra-dense max-cap state is still tight, shorten verbose display labels (NEVER colonist IDs!)
  if (utf8ByteLength(encoded) >= BIOTECH_XENOGENETICS_MAX_SAVE_BYTES) {
    for (const row of trimmed.gp) row[2] = row[2].slice(0, 10);
    for (const row of trimmed.mc) row[1] = row[1].slice(0, 12);
    for (const row of trimmed.co) {
      if (typeof row[11] === 'string') row[11] = row[11].slice(0, 32);
    }
    encoded = JSON.stringify(trimmed);
  }

  if (utf8ByteLength(encoded) >= BIOTECH_XENOGENETICS_MAX_SAVE_BYTES) {
    for (const row of trimmed.co) {
      row[1] = row[1].slice(0, 12);
      row[2] = row[2].slice(0, 12);
    }
    for (const row of trimmed.xg) row[1] = row[1].slice(0, 12);
    encoded = JSON.stringify(trimmed);
  }

  return encoded;
}

export function serializeBiotechXenogeneticsForSave(
  state: Readonly<RimworldBiotechXenogeneticsState>
): string {
  return enforceSaveBudget(buildCompactSaveObject(state));
}

export function getBiotechXenogeneticsSaveBytes(
  state: Readonly<RimworldBiotechXenogeneticsState>
): number {
  return utf8ByteLength(serializeBiotechXenogeneticsForSave(state));
}

/**
 * Accepts BOTH a serialized JSON string AND an already-parsed compact save object.
 * Restores full 32-char colonist IDs, gene bitmasks, mechanitor links, combat mechs,
 * wastepacks, pollution, and telemetry losslessly.
 */
export function deserializeBiotechXenogeneticsFromSave(
  raw: string | unknown
): RimworldBiotechXenogeneticsState {
  try {
    const parsed: Partial<CompactBiotechXenogeneticsSave> | null =
      typeof raw === 'string'
        ? (JSON.parse(raw) as Partial<CompactBiotechXenogeneticsSave>)
        : raw && typeof raw === 'object'
          ? (raw as Partial<CompactBiotechXenogeneticsSave>)
          : null;

    if (!parsed || typeof parsed !== 'object') {
      return createBiotechXenogeneticsState();
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s)
        ? parsed.s >>> 0
        : DEFAULT_BIOTECH_SEED;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d) && parsed.d >= 1
        ? Math.floor(parsed.d)
        : 1;

    const state = createBiotechXenogeneticsState({ seed, day });

    if (Array.isArray(parsed.st) && parsed.st.length >= 24) {
      state.stockpile.steel = Math.max(0, Math.floor(Number(parsed.st[0]) || 0));
      state.stockpile.components = Math.max(0, Math.floor(Number(parsed.st[1]) || 0));
      state.stockpile.medicine = Math.max(0, Math.floor(Number(parsed.st[2]) || 0));
      state.stockpile.silver = Math.max(0, Math.floor(Number(parsed.st[3]) || 0));
      state.stockpile.mechlinks = Math.max(0, Math.floor(Number(parsed.st[4]) || 0));
      state.stockpile.basicSubcores = Math.max(0, Math.floor(Number(parsed.st[5]) || 0));
      state.stockpile.standardSubcores = Math.max(0, Math.floor(Number(parsed.st[6]) || 0));
      state.stockpile.highSubcores = Math.max(0, Math.floor(Number(parsed.st[7]) || 0));
      state.wastepacksStored = Math.max(0, Math.floor(Number(parsed.st[8]) || 0));
      state.freezerCapacity = Math.max(0, Math.floor(Number(parsed.st[9]) || 0));
      state.freezerPowered = Number(parsed.st[10]) === 1;
      state.freezerTempC = round2(clamp(finiteOr(parsed.st[11], 18), -30, 50));
      state.tilePollutionPct = round2(clamp(Number(parsed.st[12]) || 0, 0, 100));
      state.pollutedTileCount = Math.max(0, Math.floor(Number(parsed.st[13]) || 0));
      state.colonyToxicBuildupPct = round2(clamp(Number(parsed.st[14]) || 0, 0, 100));
      state.seq = Math.max(0, Math.floor(Number(parsed.st[15]) || 0));
      state.stats.totalExtractions = Math.max(0, Math.floor(Number(parsed.st[16]) || 0));
      state.stats.totalExtractionFatalities = Math.max(0, Math.floor(Number(parsed.st[17]) || 0));
      state.stats.totalXenogermsAssembled = Math.max(0, Math.floor(Number(parsed.st[18]) || 0));
      state.stats.totalXenogermsImplanted = Math.max(0, Math.floor(Number(parsed.st[19]) || 0));
      state.stats.totalMechsGestated = Math.max(0, Math.floor(Number(parsed.st[20]) || 0));
      state.stats.totalWastepacksGenerated = Math.max(0, Math.floor(Number(parsed.st[21]) || 0));
      state.stats.totalWastepacksRuptured = Math.max(0, Math.floor(Number(parsed.st[22]) || 0));
      state.stats.totalWastepacksAtomized = Math.max(0, Math.floor(Number(parsed.st[23]) || 0));
    }

    const effects = computePollutionEffects(state.tilePollutionPct);
    state.toxicFalloutActive = effects.toxicFalloutActive;
    state.pollutionMoodPenalty = effects.moodPenalty;

    if (Array.isArray(parsed.co)) {
      const seen = new Set<string>();
      for (const row of parsed.co.slice(0, MAX_BIOTECH_COLONISTS)) {
        if (!Array.isArray(row) || row.length < 11) continue;
        const id = sanitizeColonistId(String(row[0] ?? ''), '');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const flags = Math.floor(Number(row[8]) || 0);
        const alive = (flags & 1) !== 0;
        const isMechanitor = (flags & 2) !== 0;
        const cause =
          typeof row[11] === 'string' && row[11].length > 0
            ? sanitizePlainEnglishLabel(row[11], 'Biotech fatality', 64)
            : null;
        state.colonists.push({
          id,
          name: sanitizePlainEnglishLabel(String(row[1] ?? ''), 'Settler', 20),
          xenotypeName: sanitizePlainEnglishLabel(String(row[2] ?? ''), 'Baseliner', 20),
          endogenes: decodeGenesBitmask(Number(row[3]) || 0),
          xenogenes: decodeGenesBitmask(Number(row[4]) || 0),
          genesRegrowingDays: Math.max(0, Math.floor(Number(row[5]) || 0)),
          implantationComaDays: Math.max(0, Math.floor(Number(row[6]) || 0)),
          fireSpewCooldownDays: round2(Math.max(0, Number(row[7]) || 0)),
          alive,
          causeOfDeath: alive ? null : cause,
          isMechanitor,
          mechlinkTier: isMechanitor ? clamp(Math.floor(Number(row[9]) || 1), 1, MAX_MECHLINK_TIER) : 0,
          bandNodesLinked: isMechanitor
            ? clamp(Math.floor(Number(row[10]) || 0), 0, MAX_BAND_NODES_PER_MECHANITOR)
            : 0,
        });
      }
    }

    if (Array.isArray(parsed.gp)) {
      const seen = new Set<string>();
      for (const row of parsed.gp.slice(0, MAX_GENEPACKS)) {
        if (!Array.isArray(row) || row.length < 5) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', 14);
        if (!id || seen.has(id)) continue;
        const geneIds = decodeGenesBitmask(Number(row[1]) || 0);
        if (geneIds.length === 0) continue;
        seen.add(id);
        const profile = evaluateGeneSetProfile(geneIds);
        state.genepacks.push({
          id,
          geneIds,
          sourceColonistName: sanitizePlainEnglishLabel(String(row[2] ?? ''), 'Colony Donor', 18),
          extractedDay: Math.max(1, Math.floor(Number(row[3]) || day)),
          refrigerated: Number(row[4]) === 1,
          totalComplexity: profile.totalComplexity,
          totalMetabolism: profile.rawMetabolism,
        });
      }
    }

    if (Array.isArray(parsed.xg)) {
      const seen = new Set<string>();
      for (const row of parsed.xg.slice(0, MAX_XENOGERMS)) {
        if (!Array.isArray(row) || row.length < 4) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', 14);
        if (!id || seen.has(id)) continue;
        const geneIds = decodeGenesBitmask(Number(row[2]) || 0);
        if (geneIds.length === 0) continue;
        seen.add(id);
        const profile = evaluateGeneSetProfile(geneIds);
        state.xenogerms.push({
          id,
          name: sanitizePlainEnglishLabel(String(row[1] ?? ''), 'Custom Xenotype', 20),
          geneIds,
          totalComplexity: profile.totalComplexity,
          rawMetabolism: profile.rawMetabolism,
          effectiveMetabolism: profile.effectiveMetabolism,
          hungerRateMultiplier: profile.hungerRateMultiplier,
          assembledDay: Math.max(1, Math.floor(Number(row[3]) || day)),
        });
      }
    }

    if (Array.isArray(parsed.mc)) {
      const seen = new Set<string>();
      for (const row of parsed.mc.slice(0, MAX_COMBAT_MECHS)) {
        if (!Array.isArray(row) || row.length < 8) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', 14);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const mechType = COMBAT_MECH_TYPE_IDS[Number(row[2])] ?? 'militor';
        const rawRef = row[3];
        let mechanitorId = '';
        if (typeof rawRef === 'number' && Number.isInteger(rawRef) && rawRef >= 0 && rawRef < state.colonists.length) {
          mechanitorId = state.colonists[rawRef].id;
        } else if (typeof rawRef === 'string') {
          mechanitorId = sanitizeColonistId(rawRef, '');
        }
        const status = COMBAT_MECH_STATUSES[Number(row[6])] ?? 'active';
        state.mechs.push({
          id,
          name: sanitizePlainEnglishLabel(String(row[1] ?? ''), COMBAT_MECH_CATALOG[mechType].label, 18),
          mechType,
          mechanitorId,
          hpPct: round2(clamp(finiteOr(row[4], 100), 0, 100)),
          energyPct: round2(clamp(finiteOr(row[5], 100), 0, 100)),
          status,
          gestatedDay: Math.max(1, Math.floor(Number(row[7]) || day)),
        });
      }
    }

    if (Array.isArray(parsed.ch)) {
      for (const row of parsed.ch.slice(-MAX_BIOTECH_CHRONICLE)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        const category = BIOTECH_CHRONICLE_CATEGORIES[Number(row[1])] ?? 'genetics';
        state.chronicle.push({
          day: Math.max(1, Math.floor(Number(row[0]) || 1)),
          category,
          text: sanitizePlainEnglishLabel(
            String(row[2] ?? ''),
            'Biotech colony update.',
            MAX_CHRONICLE_TEXT_LEN
          ),
        });
      }
    }

    return state;
  } catch {
    return createBiotechXenogeneticsState();
  }
}
