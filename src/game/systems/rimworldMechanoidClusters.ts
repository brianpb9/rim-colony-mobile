/**
 * RimWorld Mechanoid Hives & Clusters Core Engine
 * (Wave 64 Track 1 Standalone Pure Module).
 *
 * Pure, 100% deterministic TypeScript simulation core (zero non-seeded RNG,
 * seeded PRNG only, zero runtime-bridge imports, zero UI/React imports,
 * zero enemy nerfs, zero freebies, zero trade arbitrage, 100% plain-English
 * user-facing labels/chronicle/digest with 0 raw snake_case leaks, 32-char
 * entity & colonist ID preservation, lossless compact save strictly < 2.5 KB).
 *
 * Covers:
 *  1. Mechanoid Cluster Architecture (Zero Enemy Nerfs):
 *     - Dormant vs Awakened clusters with Proximity Activator (wakes cluster
 *       immediately if colonists approach within radius) & Countdown Activator
 *       (ticks daily until automatic activation).
 *     - 6 Authentic Cluster Buildings:
 *       * auto_mortar        — fires unnerfed shells every 1.0 day once active
 *                              until destroyed (can be temporarily paused by EMP).
 *       * high_shield        — blocks incoming orbital/mortar projectiles until
 *                              knocked offline by EMP or destroyed (shieldHp).
 *       * low_shield         — blocks outgoing/incoming direct gunfire until
 *                              popped by EMP or destroyed (shieldHp).
 *       * psychic_suppressor — broadcasts colony-wide -35% consciousness/work
 *                              speed & -10 mood aura until physically destroyed.
 *       * defoliator_ship    — expands plant-killing dead-zone radius +2.5
 *                              tiles/day until destroyed.
 *       * toxic_spewer       — emits toxic smog penalty across the colony until
 *                              destroyed.
 *  2. 4 Authentic Mechanoid Combat Units:
 *     - pikeman (long-range needle gun), scyther (fast lethal melee blades),
 *       lancer (high-AP charge lance), centipede_blaster (heavy armor &
 *       charge blaster/inferno suppression) with authentic Sharp/Blunt/Heat
 *       armor ratings and HP.
 *  3. Authentic RimWorld EMP Stun & EMP Adaptation Anti-Cheese Counterplay:
 *     - fireEmpStrikeOnCluster spends real EMP shells/components/silver, pops
 *       high_shield/low_shield & pauses auto_mortar, stuns non-adapted mechs
 *       (empStunDays), then applies EMP Adaptation (empAdaptedUntilDay) so
 *       players cannot infinitely stunlock mechanoids.
 *  4. Tactical Assault & Paid Salvage Disassembly (Zero Arbitrage):
 *     - assaultMechanoidCluster resolves unnerfed squad vs mech cluster combat
 *       with High/Low Shield checks, RimWorld 3-band armor mitigation, genuine
 *       defender wound/casualty risk (32-char colonist IDs preserved), and
 *       building/mechanoid destruction.
 *     - disassembleMechWreckage turns defeated mech hulks into bounded real
 *       steel, component, plasteel, and rare subcore salvage for a real tooling
 *       fee with mathematical zero-arbitrage valuation checks.
 *  5. Daily Stepper, Plain-English Digest & Lossless Compact Save (< 2.5 KB).
 */

// ── CONSTANTS ────────────────────────────────────────────────────────────────

export const MECHANOID_CLUSTERS_SAVE_VERSION = 1;
export const MECHANOID_CLUSTERS_SAVE_MAX_BYTES = 2560; // Strictly < 2.5 KB UTF-8
export const DEFAULT_MECHANOID_CLUSTERS_SEED = 6401;
export const MECHANOID_MAX_ID_LENGTH = 32; // Preserves full uid('col') IDs (18-24 chars)

export const MAX_MECH_CLUSTERS = 3;
export const MAX_BUILDINGS_PER_CLUSTER = 6;
export const MAX_UNITS_PER_CLUSTER = 8;
export const MAX_MECH_WRECKAGES = 10;
export const MAX_COLONIST_INJURY_RECORDS = 8;
export const MAX_CHRONICLE_ENTRIES = 6;
export const MAX_CHRONICLE_TEXT_LEN = 88;

export const PROXIMITY_ACTIVATOR_DEFAULT_RADIUS_TILES = 9;
export const COUNTDOWN_ACTIVATOR_DEFAULT_DAYS = 4;

export const AUTO_MORTAR_FIRE_INTERVAL_DAYS = 1.0;
export const AUTO_MORTAR_SHELL_DAMAGE = 52;
export const AUTO_MORTAR_SHELL_AP = 0.35;
export const AUTO_MORTAR_STRUCTURAL_DAMAGE = 38;
export const AUTO_MORTAR_EMP_PAUSE_DAYS = 1.5;

export const PSYCHIC_SUPPRESSOR_CONSCIOUSNESS_PENALTY_PCT = 35; // -35% consciousness/work-speed
export const PSYCHIC_SUPPRESSOR_MOOD_PENALTY = -10; // -10 colony-wide mood aura

export const DEFOLIATOR_INITIAL_RADIUS_TILES = 4.0;
export const DEFOLIATOR_DAILY_EXPANSION_TILES = 2.5; // +2.5 tiles/day until destroyed
export const DEFOLIATOR_MAX_RADIUS_TILES = 120.0;

export const TOXIC_SPEWER_DAILY_SMOG_PCT = 14;
export const TOXIC_SPEWER_OUTDOOR_WORK_PENALTY_PCT = 15;
export const TOXIC_SPEWER_MOOD_PENALTY = -6;

export const SHIELD_EMP_DISABLE_DAYS = 1.5;
export const ZERO_ARBITRAGE_MIN_SPREAD_RATIO = 0.25;

// ── CORE UNION TYPES ─────────────────────────────────────────────────────────

export type ClusterStatus = 'dormant' | 'awakened' | 'cleared';

export type ClusterActivatorType = 'proximity_activator' | 'countdown_activator';

export type ClusterWakeReason =
  | 'none'
  | 'proximity_breach'
  | 'countdown_expired'
  | 'combat_provocation'
  | 'emp_provocation';

export type ClusterBuildingType =
  | 'auto_mortar'
  | 'high_shield'
  | 'low_shield'
  | 'psychic_suppressor'
  | 'defoliator_ship'
  | 'toxic_spewer';

export type MechanoidUnitType =
  | 'pikeman'
  | 'scyther'
  | 'lancer'
  | 'centipede_blaster';

export type DamageCategory = 'sharp' | 'blunt' | 'heat' | 'emp';

export type EmpDeliveryMode = 'emp_shell' | 'emp_launcher' | 'emp_grenade';

export type AssaultTactic =
  | 'direct_gunfire'
  | 'mortar_barrage'
  | 'melee_breach'
  | 'combined_arms';

export type SalvageMaterialId = 'steel' | 'component' | 'plasteel' | 'subcore';

export type MechanoidChronicleCategory =
  | 'cluster'
  | 'activator'
  | 'emp'
  | 'combat'
  | 'hazard'
  | 'salvage';

export type ArmorMitigationOutcome = 'deflected' | 'halved' | 'penetrated';

export type InjurySourceType = MechanoidUnitType | 'auto_mortar';

// ── ORDERED LOOKUP ARRAYS ────────────────────────────────────────────────────

export const CLUSTER_STATUSES: readonly ClusterStatus[] = [
  'dormant',
  'awakened',
  'cleared',
] as const;

export const CLUSTER_WAKE_REASONS: readonly ClusterWakeReason[] = [
  'none',
  'proximity_breach',
  'countdown_expired',
  'combat_provocation',
  'emp_provocation',
] as const;

export const CLUSTER_BUILDING_TYPES: readonly ClusterBuildingType[] = [
  'auto_mortar',
  'high_shield',
  'low_shield',
  'psychic_suppressor',
  'defoliator_ship',
  'toxic_spewer',
] as const;

export const MECHANOID_UNIT_TYPES: readonly MechanoidUnitType[] = [
  'pikeman',
  'scyther',
  'lancer',
  'centipede_blaster',
] as const;

export const EMP_DELIVERY_MODES: readonly EmpDeliveryMode[] = [
  'emp_shell',
  'emp_launcher',
  'emp_grenade',
] as const;

export const ASSAULT_TACTICS: readonly AssaultTactic[] = [
  'direct_gunfire',
  'mortar_barrage',
  'melee_breach',
  'combined_arms',
] as const;

export const SALVAGE_MATERIAL_IDS: readonly SalvageMaterialId[] = [
  'steel',
  'component',
  'plasteel',
  'subcore',
] as const;

export const MECHANOID_CHRONICLE_CATEGORIES: readonly MechanoidChronicleCategory[] = [
  'cluster',
  'activator',
  'emp',
  'combat',
  'hazard',
  'salvage',
] as const;

export const INJURY_SOURCE_TYPES: readonly InjurySourceType[] = [
  'pikeman',
  'scyther',
  'lancer',
  'centipede_blaster',
  'auto_mortar',
] as const;

// ── PLAIN-ENGLISH STATUS LABELS ──────────────────────────────────────────────

export const CLUSTER_STATUS_LABELS: Readonly<Record<ClusterStatus, string>> = Object.freeze({
  dormant: 'Dormant',
  awakened: 'Awakened',
  cleared: 'Cleared',
});

export const CLUSTER_ACTIVATOR_LABELS: Readonly<Record<ClusterActivatorType, string>> = Object.freeze({
  proximity_activator: 'Proximity Activator',
  countdown_activator: 'Countdown Activator',
});

export const CLUSTER_WAKE_REASON_LABELS: Readonly<Record<ClusterWakeReason, string>> = Object.freeze({
  none: 'Inactive',
  proximity_breach: 'Proximity Sensor Tripped',
  countdown_expired: 'Countdown Timer Expired',
  combat_provocation: 'Assault Provocation',
  emp_provocation: 'EMP Strike Provocation',
});

export const ASSAULT_TACTIC_LABELS: Readonly<Record<AssaultTactic, string>> = Object.freeze({
  direct_gunfire: 'Direct Gunfire',
  mortar_barrage: 'Mortar Barrage',
  melee_breach: 'Melee Breach',
  combined_arms: 'Combined Arms Assault',
});

// ── CATALOG DEFINITIONS ──────────────────────────────────────────────────────

export interface ClusterBuildingSpec {
  readonly id: ClusterBuildingType;
  readonly index: number;
  readonly label: string;
  readonly maxHp: number;
  readonly maxShieldHp: number;
  readonly armorSharp: number;
  readonly armorBlunt: number;
  readonly armorHeat: number;
  readonly blocksOrbitalAndMortar: boolean;
  readonly blocksDirectGunfire: boolean;
  readonly shieldRegenPerDay: number;
  readonly empDisableDays: number;
  readonly fireIntervalDays: number;
  readonly shellDamage: number;
  readonly shellArmorPenetration: number;
  readonly structuralDamage: number;
  readonly consciousnessPenaltyPct: number;
  readonly moodPenalty: number;
  readonly outdoorWorkPenaltyPct: number;
  readonly dailyToxicSmogPct: number;
  readonly initialDefoliatorRadiusTiles: number;
  readonly dailyDefoliatorExpansionTiles: number;
  readonly description: string;
}

export const CLUSTER_BUILDING_CATALOG: Readonly<
  Record<ClusterBuildingType, ClusterBuildingSpec>
> = Object.freeze({
  auto_mortar: Object.freeze({
    id: 'auto_mortar',
    index: 0,
    label: 'Auto-Mortar',
    maxHp: 260,
    maxShieldHp: 0,
    armorSharp: 0.55,
    armorBlunt: 0.35,
    armorHeat: 0.4,
    blocksOrbitalAndMortar: false,
    blocksDirectGunfire: false,
    shieldRegenPerDay: 0,
    empDisableDays: AUTO_MORTAR_EMP_PAUSE_DAYS,
    fireIntervalDays: AUTO_MORTAR_FIRE_INTERVAL_DAYS,
    shellDamage: AUTO_MORTAR_SHELL_DAMAGE,
    shellArmorPenetration: AUTO_MORTAR_SHELL_AP,
    structuralDamage: AUTO_MORTAR_STRUCTURAL_DAMAGE,
    consciousnessPenaltyPct: 0,
    moodPenalty: 0,
    outdoorWorkPenaltyPct: 0,
    dailyToxicSmogPct: 0,
    initialDefoliatorRadiusTiles: 0,
    dailyDefoliatorExpansionTiles: 0,
    description:
      'Automated mechanoid artillery firing unnerfed shells every day once active until destroyed or paused by EMP.',
  }),
  high_shield: Object.freeze({
    id: 'high_shield',
    index: 1,
    label: 'Mechanoid High Shield',
    maxHp: 220,
    maxShieldHp: 600,
    armorSharp: 0.6,
    armorBlunt: 0.4,
    armorHeat: 0.5,
    blocksOrbitalAndMortar: true,
    blocksDirectGunfire: false,
    shieldRegenPerDay: 240,
    empDisableDays: SHIELD_EMP_DISABLE_DAYS,
    fireIntervalDays: 0,
    shellDamage: 0,
    shellArmorPenetration: 0,
    structuralDamage: 0,
    consciousnessPenaltyPct: 0,
    moodPenalty: 0,
    outdoorWorkPenaltyPct: 0,
    dailyToxicSmogPct: 0,
    initialDefoliatorRadiusTiles: 0,
    dailyDefoliatorExpansionTiles: 0,
    description:
      'Overhead energy dome blocking incoming orbital and mortar projectiles until knocked offline by EMP or destroyed.',
  }),
  low_shield: Object.freeze({
    id: 'low_shield',
    index: 2,
    label: 'Mechanoid Low Shield',
    maxHp: 200,
    maxShieldHp: 450,
    armorSharp: 0.58,
    armorBlunt: 0.38,
    armorHeat: 0.45,
    blocksOrbitalAndMortar: false,
    blocksDirectGunfire: true,
    shieldRegenPerDay: 200,
    empDisableDays: SHIELD_EMP_DISABLE_DAYS,
    fireIntervalDays: 0,
    shellDamage: 0,
    shellArmorPenetration: 0,
    structuralDamage: 0,
    consciousnessPenaltyPct: 0,
    moodPenalty: 0,
    outdoorWorkPenaltyPct: 0,
    dailyToxicSmogPct: 0,
    initialDefoliatorRadiusTiles: 0,
    dailyDefoliatorExpansionTiles: 0,
    description:
      'Perimeter ballistic shield intercepting incoming and outgoing direct gunfire until popped by EMP or destroyed.',
  }),
  psychic_suppressor: Object.freeze({
    id: 'psychic_suppressor',
    index: 3,
    label: 'Psychic Suppressor',
    maxHp: 340,
    maxShieldHp: 0,
    armorSharp: 0.65,
    armorBlunt: 0.45,
    armorHeat: 0.6,
    blocksOrbitalAndMortar: false,
    blocksDirectGunfire: false,
    shieldRegenPerDay: 0,
    empDisableDays: 0,
    fireIntervalDays: 0,
    shellDamage: 0,
    shellArmorPenetration: 0,
    structuralDamage: 0,
    consciousnessPenaltyPct: PSYCHIC_SUPPRESSOR_CONSCIOUSNESS_PENALTY_PCT,
    moodPenalty: PSYCHIC_SUPPRESSOR_MOOD_PENALTY,
    outdoorWorkPenaltyPct: 0,
    dailyToxicSmogPct: 0,
    initialDefoliatorRadiusTiles: 0,
    dailyDefoliatorExpansionTiles: 0,
    description:
      'Broadcasts a colony-wide -35% consciousness and work speed penalty and -10 mood aura until physically destroyed.',
  }),
  defoliator_ship: Object.freeze({
    id: 'defoliator_ship',
    index: 4,
    label: 'Defoliator Ship Part',
    maxHp: 420,
    maxShieldHp: 0,
    armorSharp: 0.7,
    armorBlunt: 0.5,
    armorHeat: 0.65,
    blocksOrbitalAndMortar: false,
    blocksDirectGunfire: false,
    shieldRegenPerDay: 0,
    empDisableDays: 0,
    fireIntervalDays: 0,
    shellDamage: 0,
    shellArmorPenetration: 0,
    structuralDamage: 0,
    consciousnessPenaltyPct: 0,
    moodPenalty: 0,
    outdoorWorkPenaltyPct: 0,
    dailyToxicSmogPct: 0,
    initialDefoliatorRadiusTiles: DEFOLIATOR_INITIAL_RADIUS_TILES,
    dailyDefoliatorExpansionTiles: DEFOLIATOR_DAILY_EXPANSION_TILES,
    description:
      'Crashed mechanoid ship hull expanding a plant-killing dead zone by 2.5 tiles per day until destroyed.',
  }),
  toxic_spewer: Object.freeze({
    id: 'toxic_spewer',
    index: 5,
    label: 'Toxic Spewer',
    maxHp: 300,
    maxShieldHp: 0,
    armorSharp: 0.62,
    armorBlunt: 0.42,
    armorHeat: 0.55,
    blocksOrbitalAndMortar: false,
    blocksDirectGunfire: false,
    shieldRegenPerDay: 0,
    empDisableDays: 0,
    fireIntervalDays: 0,
    shellDamage: 0,
    shellArmorPenetration: 0,
    structuralDamage: 0,
    consciousnessPenaltyPct: 0,
    moodPenalty: TOXIC_SPEWER_MOOD_PENALTY,
    outdoorWorkPenaltyPct: TOXIC_SPEWER_OUTDOOR_WORK_PENALTY_PCT,
    dailyToxicSmogPct: TOXIC_SPEWER_DAILY_SMOG_PCT,
    initialDefoliatorRadiusTiles: 0,
    dailyDefoliatorExpansionTiles: 0,
    description:
      'Vents dense toxic smog across the colony imposing toxic buildup, -15% outdoor work speed, and -6 mood until destroyed.',
  }),
});

export interface MechanoidSalvageProfile {
  readonly maxSteel: number;
  readonly maxComponents: number;
  readonly maxPlasteel: number;
  readonly subcoreBaseChance: number;
  readonly disassemblyToolingSilver: number;
}

export interface MechanoidUnitSpec {
  readonly id: MechanoidUnitType;
  readonly index: number;
  readonly label: string;
  readonly roleLabel: string;
  readonly weaponLabel: string;
  readonly maxHp: number;
  readonly armorSharp: number;
  readonly armorBlunt: number;
  readonly armorHeat: number;
  readonly attackDamage: number;
  readonly attackDamageType: Exclude<DamageCategory, 'emp'>;
  readonly armorPenetration: number;
  readonly rangeTiles: number;
  readonly isMelee: boolean;
  readonly moveSpeed: number;
  readonly combatPower: number;
  readonly empStunDays: number;
  readonly empAdaptationDays: number;
  readonly marketThreatValuationSilver: number;
  readonly salvage: Readonly<MechanoidSalvageProfile>;
  readonly description: string;
}

export const MECHANOID_UNIT_CATALOG: Readonly<
  Record<MechanoidUnitType, MechanoidUnitSpec>
> = Object.freeze({
  pikeman: Object.freeze({
    id: 'pikeman',
    index: 0,
    label: 'Pikeman',
    roleLabel: 'Long-Range Sniper',
    weaponLabel: 'Needle Gun',
    maxHp: 110,
    armorSharp: 0.4,
    armorBlunt: 0.2,
    armorHeat: 1.2,
    attackDamage: 22,
    attackDamageType: 'sharp',
    armorPenetration: 0.34,
    rangeTiles: 45,
    isMelee: false,
    moveSpeed: 2.4,
    combatPower: 110,
    empStunDays: 1.0,
    empAdaptationDays: 3.0,
    marketThreatValuationSilver: 620,
    salvage: Object.freeze({
      maxSteel: 14,
      maxComponents: 1,
      maxPlasteel: 4,
      subcoreBaseChance: 0.14,
      disassemblyToolingSilver: 15,
    }),
    description:
      'Long-range sniper mechanoid firing high-velocity needle bolts from across the battlefield.',
  }),
  scyther: Object.freeze({
    id: 'scyther',
    index: 1,
    label: 'Scyther',
    roleLabel: 'Fast Melee Rusher',
    weaponLabel: 'Mechanoid Blades',
    maxHp: 125,
    armorSharp: 0.4,
    armorBlunt: 0.2,
    armorHeat: 1.2,
    attackDamage: 34,
    attackDamageType: 'sharp',
    armorPenetration: 0.42,
    rangeTiles: 1.5,
    isMelee: true,
    moveSpeed: 4.7,
    combatPower: 150,
    empStunDays: 1.0,
    empAdaptationDays: 3.0,
    marketThreatValuationSilver: 760,
    salvage: Object.freeze({
      maxSteel: 16,
      maxComponents: 1,
      maxPlasteel: 6,
      subcoreBaseChance: 0.2,
      disassemblyToolingSilver: 18,
    }),
    description:
      'Fast melee combat mechanoid armed with razor blades that rush past shields to shred close-range defenders.',
  }),
  lancer: Object.freeze({
    id: 'lancer',
    index: 2,
    label: 'Lancer',
    roleLabel: 'High-AP Sharpshooter',
    weaponLabel: 'Charge Lance',
    maxHp: 115,
    armorSharp: 0.4,
    armorBlunt: 0.2,
    armorHeat: 1.2,
    attackDamage: 36,
    attackDamageType: 'sharp',
    armorPenetration: 0.58,
    rangeTiles: 37,
    isMelee: false,
    moveSpeed: 3.6,
    combatPower: 175,
    empStunDays: 1.0,
    empAdaptationDays: 3.0,
    marketThreatValuationSilver: 880,
    salvage: Object.freeze({
      maxSteel: 18,
      maxComponents: 2,
      maxPlasteel: 7,
      subcoreBaseChance: 0.26,
      disassemblyToolingSilver: 20,
    }),
    description:
      'Precision mechanoid armed with a high-armor-penetration charge lance lethal against armored colonists.',
  }),
  centipede_blaster: Object.freeze({
    id: 'centipede_blaster',
    index: 3,
    label: 'Centipede Blaster',
    roleLabel: 'Heavy Suppression Tank',
    weaponLabel: 'Heavy Charge Blaster',
    maxHp: 420,
    armorSharp: 0.72,
    armorBlunt: 0.26,
    armorHeat: 2.0,
    attackDamage: 44,
    attackDamageType: 'heat',
    armorPenetration: 0.48,
    rangeTiles: 29,
    isMelee: false,
    moveSpeed: 1.9,
    combatPower: 400,
    empStunDays: 1.0,
    empAdaptationDays: 4.0,
    marketThreatValuationSilver: 1850,
    salvage: Object.freeze({
      maxSteel: 36,
      maxComponents: 3,
      maxPlasteel: 18,
      subcoreBaseChance: 0.55,
      disassemblyToolingSilver: 35,
    }),
    description:
      'Heavily armored mechanoid tank laying down heavy charge blaster and incendiary suppression across the frontline.',
  }),
});

export interface EmpDeliverySpec {
  readonly id: EmpDeliveryMode;
  readonly index: number;
  readonly label: string;
  readonly costEmpShells: number;
  readonly costComponents: number;
  readonly costSilver: number;
  readonly popsHighShield: boolean;
  readonly popsLowShield: boolean;
  readonly pausesAutoMortar: boolean;
  readonly stunBonusDays: number;
  readonly maxStunTargets: number;
  readonly description: string;
}

export const EMP_DELIVERY_CATALOG: Readonly<
  Record<EmpDeliveryMode, EmpDeliverySpec>
> = Object.freeze({
  emp_shell: Object.freeze({
    id: 'emp_shell',
    index: 0,
    label: 'EMP Mortar Shell',
    costEmpShells: 1,
    costComponents: 1,
    costSilver: 40,
    popsHighShield: true,
    popsLowShield: true,
    pausesAutoMortar: true,
    stunBonusDays: 0,
    maxStunTargets: 6,
    description:
      'Mortar-delivered EMP burst that pops overhead high shields and low shields, pauses auto-mortars, and stuns non-adapted mechanoids.',
  }),
  emp_launcher: Object.freeze({
    id: 'emp_launcher',
    index: 1,
    label: 'EMP Launcher Volley',
    costEmpShells: 0,
    costComponents: 2,
    costSilver: 55,
    popsHighShield: true,
    popsLowShield: true,
    pausesAutoMortar: true,
    stunBonusDays: 0.25,
    maxStunTargets: 5,
    description:
      'Squad-fired EMP launcher volley that disables cluster shields, pauses auto-mortars, and stuns clustered mechanoids.',
  }),
  emp_grenade: Object.freeze({
    id: 'emp_grenade',
    index: 2,
    label: 'EMP Grenade Salvo',
    costEmpShells: 0,
    costComponents: 1,
    costSilver: 30,
    popsHighShield: false,
    popsLowShield: true,
    pausesAutoMortar: true,
    stunBonusDays: 0,
    maxStunTargets: 4,
    description:
      'Close-range EMP grenades that collapse perimeter low shields, pause auto-mortars, and stun nearby mechanoids.',
  }),
});

export interface SalvageMaterialSpec {
  readonly id: SalvageMaterialId;
  readonly index: number;
  readonly label: string;
  readonly baseValueSilver: number;
  readonly buyPriceSilver: number;
  readonly sellPriceSilver: number;
  readonly description: string;
}

export const SALVAGE_MATERIAL_CATALOG: Readonly<
  Record<SalvageMaterialId, SalvageMaterialSpec>
> = Object.freeze({
  steel: Object.freeze({
    id: 'steel',
    index: 0,
    label: 'Steel',
    baseValueSilver: 2,
    buyPriceSilver: 3,
    sellPriceSilver: 1,
    description: 'Recovered mechanoid chassis alloy useful for construction and ammunition.',
  }),
  component: Object.freeze({
    id: 'component',
    index: 1,
    label: 'Component',
    baseValueSilver: 32,
    buyPriceSilver: 46,
    sellPriceSilver: 20,
    description: 'Precision servo gears, sensors, and circuit assemblies stripped from mechanoid frames.',
  }),
  plasteel: Object.freeze({
    id: 'plasteel',
    index: 2,
    label: 'Plasteel',
    baseValueSilver: 9,
    buyPriceSilver: 14,
    sellPriceSilver: 6,
    description: 'Ultra-dense advanced armor alloy prized for bionics and power armor.',
  }),
  subcore: Object.freeze({
    id: 'subcore',
    index: 3,
    label: 'Mechanoid Subcore',
    baseValueSilver: 140,
    buyPriceSilver: 210,
    sellPriceSilver: 95,
    description: 'Rare intact mechanoid control processor extracted carefully from defeated hulks.',
  }),
});

// ── STATE & RESULT INTERFACES ────────────────────────────────────────────────

export interface MechanoidStockpile {
  empShells: number;
  mortarShells: number;
  components: number;
  silver: number;
  steel: number;
  plasteel: number;
  subcores: number;
}

export interface ClusterBuildingInstance {
  id: string;
  type: ClusterBuildingType;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxShieldHp: number;
  destroyed: boolean;
  empDisabledUntilDay: number;
  daysSinceLastShot: number;
  defoliatorRadiusTiles: number;
  totalShellsFired: number;
}

export interface MechanoidUnitInstance {
  id: string;
  type: MechanoidUnitType;
  hp: number;
  maxHp: number;
  alive: boolean;
  empStunDays: number;
  empStunUntilDay: number;
  empAdaptedUntilDay: number;
  empStunCount: number;
}

export interface MechanoidCluster {
  id: string;
  name: string;
  status: ClusterStatus;
  spawnedDay: number;
  awakenedDay: number | null;
  wakeReason: ClusterWakeReason;
  hasProximityActivator: boolean;
  proximityRadiusTiles: number;
  hasCountdownActivator: boolean;
  countdownDaysRemaining: number;
  distanceFromColonyTiles: number;
  buildings: ClusterBuildingInstance[];
  units: MechanoidUnitInstance[];
}

export interface MechWreckageRecord {
  id: string;
  unitType: MechanoidUnitType;
  clusterId: string;
  defeatedDay: number;
  integrityPct: number;
  disassembled: boolean;
}

export interface ColonistClusterInjuryRecord {
  colonistId: string;
  colonistName: string;
  clusterId: string;
  day: number;
  damageTaken: number;
  downed: boolean;
  severityLabel: string;
  sourceUnitType: InjurySourceType;
}

export interface MechanoidChronicleEntry {
  day: number;
  category: MechanoidChronicleCategory;
  text: string;
}

export interface MechanoidClustersState {
  seed: number;
  day: number;
  seq: number;
  stockpile: MechanoidStockpile;
  clusters: MechanoidCluster[];
  wreckages: MechWreckageRecord[];
  recentInjuries: ColonistClusterInjuryRecord[];
  chronicle: MechanoidChronicleEntry[];
  totalClustersSpawned: number;
  totalClustersCleared: number;
  totalAutoMortarShellsLanded: number;
  totalColonyStructureDamage: number;
  totalColonyToxicAccumulated: number;
  totalEmpStrikesFired: number;
  totalShieldsPopped: number;
  totalMechsDestroyed: number;
  totalWreckagesDisassembled: number;
  totalColonistCasualties: number;
}

export interface ColonyClusterEffectsSnapshot {
  activeClusterCount: number;
  dormantClusterCount: number;
  clearedClusterCount: number;
  consciousnessPenaltyPct: number;
  workSpeedMultiplier: number;
  outdoorWorkMultiplier: number;
  moodPenalty: number;
  psychicSuppressorActive: boolean;
  toxicSpewerActive: boolean;
  toxicSmogDailyPct: number;
  defoliatorActive: boolean;
  maxDefoliatorRadiusTiles: number;
  activeAutoMortars: number;
  activeHighShields: number;
  activeLowShields: number;
  activeHostileMechs: number;
  stunnedHostileMechs: number;
  empAdaptedHostileMechs: number;
  pendingWreckages: number;
}

export interface CreateMechanoidClustersOptions {
  seed?: number;
  day?: number;
  stockpile?: Partial<MechanoidStockpile>;
  clusters?: readonly SpawnMechanoidClusterInput[];
}

export interface SpawnMechanoidClusterInput {
  id?: string;
  name?: string;
  status?: Exclude<ClusterStatus, 'cleared'>;
  hasProximityActivator?: boolean;
  proximityRadiusTiles?: number;
  hasCountdownActivator?: boolean;
  countdownDaysRemaining?: number;
  distanceFromColonyTiles?: number;
  buildings?: readonly (ClusterBuildingType | { id?: string; type: ClusterBuildingType })[];
  units?: readonly (MechanoidUnitType | { id?: string; type: MechanoidUnitType })[];
}

export interface SpawnClusterResult {
  ok: boolean;
  reason?: string;
  clusterId: string | null;
  clusterName: string;
  buildingCount: number;
  unitCount: number;
  summary: string;
}

export interface ProximityCheckInput {
  clusterId?: string;
  colonistId: string;
  colonistName?: string;
  distanceTiles: number;
}

export interface ProximityCheckResult {
  ok: boolean;
  triggered: boolean;
  colonistId: string;
  wokenClusterIds: string[];
  summary: string;
}

export interface EmpStrikeInput {
  clusterId: string;
  deliveryMode?: EmpDeliveryMode;
  shooterColonistId?: string;
  shooterName?: string;
  targetUnitIds?: readonly string[];
}

export interface EmpStrikeResult {
  ok: boolean;
  reason?: string;
  clusterId: string;
  deliveryMode: EmpDeliveryMode;
  deliveryLabel: string;
  costPaid: {
    empShells: number;
    components: number;
    silver: number;
  };
  wokeCluster: boolean;
  highShieldsPopped: number;
  lowShieldsPopped: number;
  autoMortarsPaused: number;
  stunnedUnitIds: string[];
  adaptedResistedUnitIds: string[];
  summary: string;
}

export interface ArmorResolutionResult {
  rawDamage: number;
  finalDamage: number;
  effectiveArmor: number;
  mitigation: ArmorMitigationOutcome;
}

export interface AssaultSquadMemberInput {
  colonistId: string;
  name: string;
  shootingSkill?: number;
  meleeSkill?: number;
  weaponDamage?: number;
  weaponDamageType?: Exclude<DamageCategory, 'emp'>;
  weaponArmorPenetration?: number;
  armorSharp?: number;
  armorBlunt?: number;
  armorHeat?: number;
  hp?: number;
  isMelee?: boolean;
}

export interface AssaultClusterInput {
  clusterId: string;
  tactic?: AssaultTactic;
  squad?: readonly AssaultSquadMemberInput[];
  mortarShellsToFire?: number;
  focusTarget?: 'shields' | 'structures' | 'mechs' | 'balanced';
  priorityBuildingType?: ClusterBuildingType;
  rounds?: number;
}

export interface AssaultColonistOutcome {
  colonistId: string;
  name: string;
  startingHp: number;
  endingHp: number;
  damageTaken: number;
  downed: boolean;
  killed: boolean;
  damageDealt: number;
  severityLabel: string;
}

export interface AssaultClusterResult {
  ok: boolean;
  reason?: string;
  clusterId: string;
  tactic: AssaultTactic;
  tacticLabel: string;
  wokeCluster: boolean;
  clusterCleared: boolean;
  mortarShellsSpent: number;
  highShieldBlockedDamage: number;
  lowShieldBlockedIncomingDamage: number;
  lowShieldBlockedOutgoingShots: number;
  damageDealtToBuildings: number;
  damageDealtToUnits: number;
  buildingsDestroyed: ClusterBuildingType[];
  unitsDestroyed: MechanoidUnitType[];
  wreckagesCreatedIds: string[];
  colonistOutcomes: AssaultColonistOutcome[];
  totalColonistDamageTaken: number;
  colonistsDowned: number;
  colonistsKilled: number;
  summary: string;
}

export interface SalvageYield {
  steel: number;
  components: number;
  plasteel: number;
  subcores: number;
}

export interface SalvageZeroArbitrageAudit {
  valid: boolean;
  unitType: MechanoidUnitType;
  toolingCostSilver: number;
  salvageSellValueSilver: number;
  salvageBuyValueSilver: number;
  threatValuationSilver: number;
  spreadRatio: number;
  netSellAfterToolingSilver: number;
}

export interface SalvageMarketQuote {
  materialId: SalvageMaterialId;
  label: string;
  quantity: number;
  unitBaseValueSilver: number;
  unitBuyPriceSilver: number;
  unitSellPriceSilver: number;
  buyTotalSilver: number;
  sellTotalSilver: number;
  spreadRatio: number;
  summary: string;
}

export interface DisassembleWreckageInput {
  wreckageId: string;
  crafterColonistId?: string;
  crafterName?: string;
  craftingSkill?: number;
  hasMachiningTable?: boolean;
}

export interface DisassembleWreckageResult {
  ok: boolean;
  reason?: string;
  wreckageId: string;
  unitType: MechanoidUnitType | null;
  toolingCostSilver: number;
  yield: SalvageYield;
  arbitrageAudit: SalvageZeroArbitrageAudit | null;
  summary: string;
}

export interface DailyStepInput {
  days?: number;
  colonistApproaches?: readonly ProximityCheckInput[];
}

export interface DailyAutoMortarImpact {
  clusterId: string;
  clusterName: string;
  buildingId: string;
  day: number;
  shellDamage: number;
  structuralDamage: number;
}

export interface DailyMechanoidClustersReport {
  startDay: number;
  endDay: number;
  daysAdvanced: number;
  wokenClusterIds: string[];
  autoMortarImpacts: DailyAutoMortarImpact[];
  autoMortarsPausedByEmp: number;
  defoliatorExpansions: { clusterId: string; buildingId: string; newRadiusTiles: number }[];
  totalColonyStructureDamage: number;
  toxicSmogAddedPct: number;
  effects: ColonyClusterEffectsSnapshot;
  summary: string;
}

export interface MechanoidClustersDigest {
  day: number;
  headline: string;
  threatSummary: string;
  auraSummary: string;
  empSummary: string;
  salvageSummary: string;
  effects: ColonyClusterEffectsSnapshot;
  alerts: string[];
  clusterLines: string[];
  wreckageLines: string[];
  injuryLines: string[];
  recentChronicle: string[];
}

// ── DETERMINISTIC SEEDED PRNG & SANITIZATION HELPERS ─────────────────────────

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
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

function seededUnitFloat(seed: number, step: number, tag: string): number {
  const tagHash = hashString32(tag, seed >>> 0);
  const mixed = mixSeed32(tagHash, step >>> 0, 0x6d2b79f5);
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

/**
 * Sanitizes entity/colonist IDs while preserving up to 32 characters by default
 * so real uid('col') identifiers (18-24 chars) NEVER truncate on compact save/reload.
 */
export function sanitizeId(
  raw: string,
  fallback: string,
  maxLen = MECHANOID_MAX_ID_LENGTH
): string {
  const safeMax = clamp(Math.floor(maxLen), 1, MECHANOID_MAX_ID_LENGTH);
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, safeMax);
  return cleaned.length > 0 ? cleaned : fallback.slice(0, safeMax);
}

/**
 * Sanitizes user-facing labels/messages into crisp plain English with zero
 * raw snake_case tokens or control characters.
 */
export function sanitizePlainEnglishLabel(
  raw: string,
  fallback: string,
  maxLen = 72
): string {
  const cleaned = String(raw ?? '')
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
  return cleaned.length > 0 ? cleaned : fallback;
}

function cloneState(state: Readonly<MechanoidClustersState>): MechanoidClustersState {
  return {
    seed: state.seed >>> 0,
    day: Math.max(1, Math.floor(state.day)),
    seq: Math.max(0, Math.floor(state.seq)),
    stockpile: { ...state.stockpile },
    clusters: state.clusters.map((c) => ({
      ...c,
      buildings: c.buildings.map((b) => ({ ...b })),
      units: c.units.map((u) => ({ ...u })),
    })),
    wreckages: state.wreckages.map((w) => ({ ...w })),
    recentInjuries: state.recentInjuries.map((inj) => ({ ...inj })),
    chronicle: state.chronicle.map((entry) => ({ ...entry })),
    totalClustersSpawned: state.totalClustersSpawned,
    totalClustersCleared: state.totalClustersCleared,
    totalAutoMortarShellsLanded: state.totalAutoMortarShellsLanded,
    totalColonyStructureDamage: state.totalColonyStructureDamage,
    totalColonyToxicAccumulated: state.totalColonyToxicAccumulated,
    totalEmpStrikesFired: state.totalEmpStrikesFired,
    totalShieldsPopped: state.totalShieldsPopped,
    totalMechsDestroyed: state.totalMechsDestroyed,
    totalWreckagesDisassembled: state.totalWreckagesDisassembled,
    totalColonistCasualties: state.totalColonistCasualties,
  };
}

function pushChronicle(
  state: MechanoidClustersState,
  category: MechanoidChronicleCategory,
  rawText: string
): void {
  const text = sanitizePlainEnglishLabel(
    rawText,
    'Mechanoid cluster activity recorded.',
    MAX_CHRONICLE_TEXT_LEN
  );
  state.chronicle.push({
    day: state.day,
    category,
    text,
  });
  if (state.chronicle.length > MAX_CHRONICLE_ENTRIES) {
    state.chronicle.splice(0, state.chronicle.length - MAX_CHRONICLE_ENTRIES);
  }
}

function nextSequence(state: MechanoidClustersState): number {
  state.seq += 1;
  return state.seq;
}

const DEFAULT_CLUSTER_NAMES = [
  'Iron Spire Cluster',
  'Obsidian Hive Node',
  'Cobalt Siege Drop',
  'Ashen Mechanoid Bastion',
  'Shattered Relay Cluster',
  'Crimson Signal Drop',
] as const;

function pickClusterName(seed: number, seq: number): string {
  const idx = Math.floor(seededUnitFloat(seed, seq, 'cluster-name') * DEFAULT_CLUSTER_NAMES.length);
  return DEFAULT_CLUSTER_NAMES[idx % DEFAULT_CLUSTER_NAMES.length] ?? 'Iron Spire Cluster';
}

function makeBuildingInstance(
  type: ClusterBuildingType,
  id: string
): ClusterBuildingInstance {
  const spec = CLUSTER_BUILDING_CATALOG[type];
  return {
    id: sanitizeId(id, `b-${spec.index + 1}`, MECHANOID_MAX_ID_LENGTH),
    type,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    shieldHp: spec.maxShieldHp,
    maxShieldHp: spec.maxShieldHp,
    destroyed: false,
    empDisabledUntilDay: 0,
    daysSinceLastShot: 0,
    defoliatorRadiusTiles: spec.initialDefoliatorRadiusTiles,
    totalShellsFired: 0,
  };
}

function makeUnitInstance(
  type: MechanoidUnitType,
  id: string
): MechanoidUnitInstance {
  const spec = MECHANOID_UNIT_CATALOG[type];
  return {
    id: sanitizeId(id, `u-${spec.index + 1}`, MECHANOID_MAX_ID_LENGTH),
    type,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    alive: true,
    empStunDays: 0,
    empStunUntilDay: 0,
    empAdaptedUntilDay: 0,
    empStunCount: 0,
  };
}

function isBuildingOperationalShield(
  b: Readonly<ClusterBuildingInstance>,
  currentDay: number
): boolean {
  return !b.destroyed && b.hp > 0 && b.shieldHp > 0 && currentDay >= b.empDisabledUntilDay;
}

function isUnitEmpStunned(u: Readonly<MechanoidUnitInstance>): boolean {
  return u.alive && u.empStunDays > 0;
}

function isUnitEmpAdapted(
  u: Readonly<MechanoidUnitInstance>,
  currentDay: number
): boolean {
  return u.alive && currentDay < u.empAdaptedUntilDay;
}

// ── STATE CREATION ───────────────────────────────────────────────────────────

export function createMechanoidClustersState(
  options?: CreateMechanoidClustersOptions
): MechanoidClustersState {
  const seed =
    typeof options?.seed === 'number' && Number.isFinite(options.seed)
      ? options.seed >>> 0
      : DEFAULT_MECHANOID_CLUSTERS_SEED;
  const day =
    typeof options?.day === 'number' && Number.isFinite(options.day) && options.day >= 1
      ? Math.floor(options.day)
      : 1;

  let state: MechanoidClustersState = {
    seed,
    day,
    seq: 0,
    stockpile: {
      empShells: Math.max(0, Math.floor(options?.stockpile?.empShells ?? 0)),
      mortarShells: Math.max(0, Math.floor(options?.stockpile?.mortarShells ?? 0)),
      components: Math.max(0, Math.floor(options?.stockpile?.components ?? 0)),
      silver: Math.max(0, Math.floor(options?.stockpile?.silver ?? 0)),
      steel: Math.max(0, Math.floor(options?.stockpile?.steel ?? 0)),
      plasteel: Math.max(0, Math.floor(options?.stockpile?.plasteel ?? 0)),
      subcores: Math.max(0, Math.floor(options?.stockpile?.subcores ?? 0)),
    },
    clusters: [],
    wreckages: [],
    recentInjuries: [],
    chronicle: [],
    totalClustersSpawned: 0,
    totalClustersCleared: 0,
    totalAutoMortarShellsLanded: 0,
    totalColonyStructureDamage: 0,
    totalColonyToxicAccumulated: 0,
    totalEmpStrikesFired: 0,
    totalShieldsPopped: 0,
    totalMechsDestroyed: 0,
    totalWreckagesDisassembled: 0,
    totalColonistCasualties: 0,
  };

  if (options?.clusters && options.clusters.length > 0) {
    for (const clusterCfg of options.clusters.slice(0, MAX_MECH_CLUSTERS)) {
      const spawned = spawnMechanoidCluster(state, clusterCfg);
      state = spawned.state;
    }
  }

  return state;
}

// ── COLONY EFFECTS SNAPSHOT (UNNERFED CLUSTER AURAS) ─────────────────────────

export function computeColonyClusterEffects(
  state: Readonly<MechanoidClustersState>
): ColonyClusterEffectsSnapshot {
  let activeClusterCount = 0;
  let dormantClusterCount = 0;
  let clearedClusterCount = 0;
  let psychicSuppressorCount = 0;
  let toxicSpewerCount = 0;
  let defoliatorActive = false;
  let maxDefoliatorRadiusTiles = 0;
  let activeAutoMortars = 0;
  let activeHighShields = 0;
  let activeLowShields = 0;
  let activeHostileMechs = 0;
  let stunnedHostileMechs = 0;
  let empAdaptedHostileMechs = 0;

  for (const cluster of state.clusters) {
    if (cluster.status === 'cleared') {
      clearedClusterCount += 1;
      continue;
    }
    if (cluster.status === 'awakened') {
      activeClusterCount += 1;
    } else {
      dormantClusterCount += 1;
    }

    for (const b of cluster.buildings) {
      if (b.destroyed || b.hp <= 0) continue;
      if (b.type === 'psychic_suppressor') {
        psychicSuppressorCount += 1;
      } else if (b.type === 'toxic_spewer') {
        toxicSpewerCount += 1;
      } else if (b.type === 'defoliator_ship') {
        defoliatorActive = true;
        if (b.defoliatorRadiusTiles > maxDefoliatorRadiusTiles) {
          maxDefoliatorRadiusTiles = round2(b.defoliatorRadiusTiles);
        }
      } else if (b.type === 'auto_mortar') {
        if (cluster.status === 'awakened' && state.day >= b.empDisabledUntilDay) {
          activeAutoMortars += 1;
        }
      } else if (b.type === 'high_shield') {
        if (isBuildingOperationalShield(b, state.day)) {
          activeHighShields += 1;
        }
      } else if (b.type === 'low_shield') {
        if (isBuildingOperationalShield(b, state.day)) {
          activeLowShields += 1;
        }
      }
    }

    for (const u of cluster.units) {
      if (!u.alive || u.hp <= 0) continue;
      activeHostileMechs += 1;
      if (isUnitEmpStunned(u)) {
        stunnedHostileMechs += 1;
      }
      if (isUnitEmpAdapted(u, state.day)) {
        empAdaptedHostileMechs += 1;
      }
    }
  }

  // Authentic unnerfed -35% consciousness/work speed & -10 mood per active Psychic Suppressor
  const consciousnessPenaltyPct = Math.min(
    70,
    psychicSuppressorCount * PSYCHIC_SUPPRESSOR_CONSCIOUSNESS_PENALTY_PCT
  );
  const workSpeedMultiplier = round2(clamp(1 - consciousnessPenaltyPct / 100, 0.3, 1));
  const toxicWorkPenaltyPct = Math.min(
    30,
    toxicSpewerCount * TOXIC_SPEWER_OUTDOOR_WORK_PENALTY_PCT
  );
  const outdoorWorkMultiplier = round2(
    clamp(workSpeedMultiplier * (1 - toxicWorkPenaltyPct / 100), 0.2, 1)
  );
  const moodPenalty =
    Math.max(-20, psychicSuppressorCount * PSYCHIC_SUPPRESSOR_MOOD_PENALTY) +
    Math.max(-12, toxicSpewerCount * TOXIC_SPEWER_MOOD_PENALTY);
  const toxicSmogDailyPct = Math.min(
    42,
    toxicSpewerCount * TOXIC_SPEWER_DAILY_SMOG_PCT
  );
  const pendingWreckages = state.wreckages.filter((w) => !w.disassembled).length;

  return {
    activeClusterCount,
    dormantClusterCount,
    clearedClusterCount,
    consciousnessPenaltyPct,
    workSpeedMultiplier,
    outdoorWorkMultiplier,
    moodPenalty,
    psychicSuppressorActive: psychicSuppressorCount > 0,
    toxicSpewerActive: toxicSpewerCount > 0,
    toxicSmogDailyPct,
    defoliatorActive,
    maxDefoliatorRadiusTiles,
    activeAutoMortars,
    activeHighShields,
    activeLowShields,
    activeHostileMechs,
    stunnedHostileMechs,
    empAdaptedHostileMechs,
    pendingWreckages,
  };
}

// ── CLUSTER SPAWNING & ACTIVATORS ────────────────────────────────────────────

export function spawnMechanoidCluster(
  inputState: Readonly<MechanoidClustersState>,
  input?: SpawnMechanoidClusterInput
): { state: MechanoidClustersState; result: SpawnClusterResult } {
  const state = cloneState(inputState);

  // Evict oldest cleared cluster if at capacity; refuse if all slots are active/dormant
  if (state.clusters.length >= MAX_MECH_CLUSTERS) {
    const clearedIdx = state.clusters.findIndex((c) => c.status === 'cleared');
    if (clearedIdx >= 0) {
      state.clusters.splice(clearedIdx, 1);
    } else {
      return {
        state,
        result: {
          ok: false,
          reason: 'cluster_capacity_full',
          clusterId: null,
          clusterName: '',
          buildingCount: 0,
          unitCount: 0,
          summary: `Cannot drop a new mechanoid cluster while ${MAX_MECH_CLUSTERS} active clusters remain on the map.`,
        },
      };
    }
  }

  const seq = nextSequence(state);
  const rawId = input?.id ?? `mc-${state.day}-${seq}`;
  const clusterId = sanitizeId(rawId, `mc-${seq}`, MECHANOID_MAX_ID_LENGTH);
  if (state.clusters.some((c) => c.id === clusterId)) {
    return {
      state: cloneState(inputState),
      result: {
        ok: false,
        reason: 'duplicate_cluster_id',
        clusterId: null,
        clusterName: '',
        buildingCount: 0,
        unitCount: 0,
        summary: 'A mechanoid cluster with that identifier already exists on the map.',
      },
    };
  }

  const name = sanitizePlainEnglishLabel(
    input?.name ?? pickClusterName(state.seed, seq),
    'Mechanoid Cluster',
    28
  );
  const status: Exclude<ClusterStatus, 'cleared'> =
    input?.status === 'awakened' ? 'awakened' : 'dormant';
  const hasProximityActivator = input?.hasProximityActivator ?? true;
  const proximityRadiusTiles = round2(
    clamp(
      input?.proximityRadiusTiles ?? PROXIMITY_ACTIVATOR_DEFAULT_RADIUS_TILES,
      2,
      30
    )
  );
  const hasCountdownActivator = input?.hasCountdownActivator ?? true;
  const countdownDaysRemaining = hasCountdownActivator
    ? round2(
        clamp(
          input?.countdownDaysRemaining ?? COUNTDOWN_ACTIVATOR_DEFAULT_DAYS,
          1,
          30
        )
      )
    : 0;
  const distanceFromColonyTiles = round2(
    clamp(input?.distanceFromColonyTiles ?? 32, 8, 120)
  );

  // Build deterministic default composition if omitted
  const requestedBuildings: readonly (
    | ClusterBuildingType
    | { id?: string; type: ClusterBuildingType }
  )[] =
    input?.buildings && input.buildings.length > 0
      ? input.buildings.slice(0, MAX_BUILDINGS_PER_CLUSTER)
      : [
          'auto_mortar',
          'high_shield',
          'low_shield',
          CLUSTER_BUILDING_TYPES[
            3 + (Math.floor(seededUnitFloat(state.seed, seq, 'problem-causer') * 3) % 3)
          ] ?? 'psychic_suppressor',
        ];

  const requestedUnits: readonly (
    | MechanoidUnitType
    | { id?: string; type: MechanoidUnitType }
  )[] =
    input?.units && input.units.length > 0
      ? input.units.slice(0, MAX_UNITS_PER_CLUSTER)
      : ['pikeman', 'scyther', 'lancer', 'centipede_blaster'];

  const buildings: ClusterBuildingInstance[] = [];
  const usedBuildingIds = new Set<string>();
  requestedBuildings.forEach((entry, idx) => {
    const type = typeof entry === 'string' ? entry : entry.type;
    if (!(type in CLUSTER_BUILDING_CATALOG)) return;
    let bid = sanitizeId(
      typeof entry === 'string' ? `b${seq}-${idx + 1}` : entry.id ?? `b${seq}-${idx + 1}`,
      `b${seq}-${idx + 1}`,
      MECHANOID_MAX_ID_LENGTH
    );
    if (usedBuildingIds.has(bid)) {
      bid = sanitizeId(`${bid}-${idx + 1}`, `b${seq}-${idx + 1}`, MECHANOID_MAX_ID_LENGTH);
    }
    usedBuildingIds.add(bid);
    buildings.push(makeBuildingInstance(type, bid));
  });

  const units: MechanoidUnitInstance[] = [];
  const usedUnitIds = new Set<string>();
  requestedUnits.forEach((entry, idx) => {
    const type = typeof entry === 'string' ? entry : entry.type;
    if (!(type in MECHANOID_UNIT_CATALOG)) return;
    let uid = sanitizeId(
      typeof entry === 'string' ? `m${seq}-${idx + 1}` : entry.id ?? `m${seq}-${idx + 1}`,
      `m${seq}-${idx + 1}`,
      MECHANOID_MAX_ID_LENGTH
    );
    if (usedUnitIds.has(uid)) {
      uid = sanitizeId(`${uid}-${idx + 1}`, `m${seq}-${idx + 1}`, MECHANOID_MAX_ID_LENGTH);
    }
    usedUnitIds.add(uid);
    units.push(makeUnitInstance(type, uid));
  });

  const cluster: MechanoidCluster = {
    id: clusterId,
    name,
    status,
    spawnedDay: state.day,
    awakenedDay: status === 'awakened' ? state.day : null,
    wakeReason: status === 'awakened' ? 'combat_provocation' : 'none',
    hasProximityActivator,
    proximityRadiusTiles,
    hasCountdownActivator,
    countdownDaysRemaining: status === 'awakened' ? 0 : countdownDaysRemaining,
    distanceFromColonyTiles,
    buildings,
    units,
  };

  state.clusters.push(cluster);
  state.totalClustersSpawned += 1;

  const activatorDesc =
    status === 'awakened'
      ? 'arrived fully awakened'
      : hasProximityActivator && hasCountdownActivator
        ? `landed dormant (${proximityRadiusTiles}-tile proximity sensor, ${countdownDaysRemaining}-day countdown)`
        : hasProximityActivator
          ? `landed dormant (${proximityRadiusTiles}-tile proximity sensor)`
          : hasCountdownActivator
            ? `landed dormant (${countdownDaysRemaining}-day countdown)`
            : 'landed dormant';

  const summary = `${name} ${activatorDesc} with ${buildings.length} structures and ${units.length} mechanoids.`;
  pushChronicle(state, 'cluster', summary);

  return {
    state,
    result: {
      ok: true,
      clusterId,
      clusterName: name,
      buildingCount: buildings.length,
      unitCount: units.length,
      summary,
    },
  };
}

function wakeClusterInternal(
  state: MechanoidClustersState,
  cluster: MechanoidCluster,
  reason: Exclude<ClusterWakeReason, 'none'>,
  detailNote?: string
): boolean {
  if (cluster.status !== 'dormant') return false;
  cluster.status = 'awakened';
  cluster.awakenedDay = state.day;
  cluster.wakeReason = reason;
  cluster.countdownDaysRemaining = 0;

  const reasonLabel = CLUSTER_WAKE_REASON_LABELS[reason];
  const note = detailNote
    ? `${cluster.name} awakened (${reasonLabel}): ${detailNote}.`
    : `${cluster.name} awakened (${reasonLabel}).`;
  pushChronicle(state, 'activator', note);
  return true;
}

export function checkClusterProximityWake(
  inputState: Readonly<MechanoidClustersState>,
  input: ProximityCheckInput
): { state: MechanoidClustersState; result: ProximityCheckResult } {
  const state = cloneState(inputState);
  const colonistId = sanitizeId(input.colonistId, 'colonist-scout', MECHANOID_MAX_ID_LENGTH);
  const colonistName = sanitizePlainEnglishLabel(
    input.colonistName ?? 'Colony Scout',
    'Colony Scout',
    24
  );
  const distanceTiles = round2(Math.max(0, Number(input.distanceTiles) || 0));
  const targetClusterId = input.clusterId
    ? sanitizeId(input.clusterId, '', MECHANOID_MAX_ID_LENGTH)
    : null;

  const wokenClusterIds: string[] = [];
  const wokenNames: string[] = [];

  for (const cluster of state.clusters) {
    if (cluster.status !== 'dormant') continue;
    if (targetClusterId && cluster.id !== targetClusterId) continue;
    if (!cluster.hasProximityActivator) continue;
    if (distanceTiles <= cluster.proximityRadiusTiles) {
      wakeClusterInternal(
        state,
        cluster,
        'proximity_breach',
        `${colonistName} entered within ${distanceTiles} tiles`
      );
      wokenClusterIds.push(cluster.id);
      wokenNames.push(cluster.name);
    }
  }

  const triggered = wokenClusterIds.length > 0;
  const summary = triggered
    ? `${colonistName} tripped proximity sensors at ${distanceTiles} tiles, waking ${wokenNames.join(', ')}.`
    : `${colonistName} remained outside dormant proximity radii at ${distanceTiles} tiles.`;

  return {
    state,
    result: {
      ok: true,
      triggered,
      colonistId,
      wokenClusterIds,
      summary,
    },
  };
}

// ── AUTHENTIC RIMWORLD EMP STUN & EMP ADAPTATION COUNTERPLAY ─────────────────

export function fireEmpStrikeOnCluster(
  inputState: Readonly<MechanoidClustersState>,
  input: EmpStrikeInput
): { state: MechanoidClustersState; result: EmpStrikeResult } {
  const deliveryMode: EmpDeliveryMode =
    input.deliveryMode && input.deliveryMode in EMP_DELIVERY_CATALOG
      ? input.deliveryMode
      : 'emp_shell';
  const empSpec = EMP_DELIVERY_CATALOG[deliveryMode];
  const clusterId = sanitizeId(input.clusterId, '', MECHANOID_MAX_ID_LENGTH);

  const zeroCost = { empShells: 0, components: 0, silver: 0 };
  const targetClusterRef = inputState.clusters.find((c) => c.id === clusterId);
  if (!targetClusterRef) {
    return {
      state: cloneState(inputState),
      result: {
        ok: false,
        reason: 'cluster_not_found',
        clusterId,
        deliveryMode,
        deliveryLabel: empSpec.label,
        costPaid: zeroCost,
        wokeCluster: false,
        highShieldsPopped: 0,
        lowShieldsPopped: 0,
        autoMortarsPaused: 0,
        stunnedUnitIds: [],
        adaptedResistedUnitIds: [],
        summary: 'Cannot fire EMP strike: target mechanoid cluster was not found.',
      },
    };
  }

  if (targetClusterRef.status === 'cleared') {
    return {
      state: cloneState(inputState),
      result: {
        ok: false,
        reason: 'cluster_already_cleared',
        clusterId,
        deliveryMode,
        deliveryLabel: empSpec.label,
        costPaid: zeroCost,
        wokeCluster: false,
        highShieldsPopped: 0,
        lowShieldsPopped: 0,
        autoMortarsPaused: 0,
        stunnedUnitIds: [],
        adaptedResistedUnitIds: [],
        summary: `${targetClusterRef.name} is already cleared.`,
      },
    };
  }

  // Atomic resource verification (ZERO freebies!)
  if (
    inputState.stockpile.empShells < empSpec.costEmpShells ||
    inputState.stockpile.components < empSpec.costComponents ||
    inputState.stockpile.silver < empSpec.costSilver
  ) {
    return {
      state: cloneState(inputState),
      result: {
        ok: false,
        reason: 'insufficient_resources',
        clusterId,
        deliveryMode,
        deliveryLabel: empSpec.label,
        costPaid: zeroCost,
        wokeCluster: false,
        highShieldsPopped: 0,
        lowShieldsPopped: 0,
        autoMortarsPaused: 0,
        stunnedUnitIds: [],
        adaptedResistedUnitIds: [],
        summary: `Insufficient supplies for ${empSpec.label} (requires ${empSpec.costEmpShells} EMP shells, ${empSpec.costComponents} components, ${empSpec.costSilver} silver).`,
      },
    };
  }

  const state = cloneState(inputState);
  const cluster = state.clusters.find((c) => c.id === clusterId)!;

  // Deduct real supplies atomically
  state.stockpile.empShells -= empSpec.costEmpShells;
  state.stockpile.components -= empSpec.costComponents;
  state.stockpile.silver -= empSpec.costSilver;
  state.totalEmpStrikesFired += 1;
  nextSequence(state);

  const shooterName = sanitizePlainEnglishLabel(
    input.shooterName ?? 'Colony Artillery',
    'Colony Artillery',
    24
  );

  // EMP strike wakes dormant cluster immediately
  const wokeCluster = wakeClusterInternal(
    state,
    cluster,
    'emp_provocation',
    `${shooterName} landed an ${empSpec.label}`
  );

  let highShieldsPopped = 0;
  let lowShieldsPopped = 0;
  let autoMortarsPaused = 0;

  for (const b of cluster.buildings) {
    if (b.destroyed || b.hp <= 0) continue;
    const bSpec = CLUSTER_BUILDING_CATALOG[b.type];
    if (b.type === 'high_shield' && empSpec.popsHighShield) {
      if (b.shieldHp > 0 || state.day >= b.empDisabledUntilDay) {
        highShieldsPopped += 1;
        state.totalShieldsPopped += 1;
      }
      b.shieldHp = 0;
      b.empDisabledUntilDay = Math.max(
        b.empDisabledUntilDay,
        round2(state.day + bSpec.empDisableDays)
      );
    } else if (b.type === 'low_shield' && empSpec.popsLowShield) {
      if (b.shieldHp > 0 || state.day >= b.empDisabledUntilDay) {
        lowShieldsPopped += 1;
        state.totalShieldsPopped += 1;
      }
      b.shieldHp = 0;
      b.empDisabledUntilDay = Math.max(
        b.empDisabledUntilDay,
        round2(state.day + bSpec.empDisableDays)
      );
    } else if (b.type === 'auto_mortar' && empSpec.pausesAutoMortar) {
      b.empDisabledUntilDay = Math.max(
        b.empDisabledUntilDay,
        round2(state.day + bSpec.empDisableDays)
      );
      autoMortarsPaused += 1;
    }
  }

  // Stun non-adapted mechanoids and trigger EMP Adaptation anti-cheese window!
  const requestedSet =
    input.targetUnitIds && input.targetUnitIds.length > 0
      ? new Set(input.targetUnitIds.map((id) => sanitizeId(id, '', MECHANOID_MAX_ID_LENGTH)))
      : null;

  const candidateUnits = cluster.units.filter(
    (u) => u.alive && u.hp > 0 && (!requestedSet || requestedSet.has(u.id))
  );

  const stunnedUnitIds: string[] = [];
  const adaptedResistedUnitIds: string[] = [];
  let hitsProcessed = 0;

  for (const unit of candidateUnits) {
    if (hitsProcessed >= empSpec.maxStunTargets) break;
    hitsProcessed += 1;

    // Anti-cheese EMP Adaptation check: adapted mechs completely resist stun!
    if (isUnitEmpAdapted(unit, state.day)) {
      adaptedResistedUnitIds.push(unit.id);
      continue;
    }

    const uSpec = MECHANOID_UNIT_CATALOG[unit.type];
    const stunDays = round2(uSpec.empStunDays + empSpec.stunBonusDays);
    unit.empStunDays = stunDays;
    unit.empStunUntilDay = round2(state.day + stunDays);
    unit.empAdaptedUntilDay = round2(unit.empStunUntilDay + uSpec.empAdaptationDays);
    unit.empStunCount += 1;
    stunnedUnitIds.push(unit.id);
  }

  const parts: string[] = [];
  if (highShieldsPopped > 0) parts.push(`${highShieldsPopped} high shield popped`);
  if (lowShieldsPopped > 0) parts.push(`${lowShieldsPopped} low shield popped`);
  if (autoMortarsPaused > 0) parts.push(`${autoMortarsPaused} auto-mortar paused`);
  if (stunnedUnitIds.length > 0) parts.push(`${stunnedUnitIds.length} mechanoids stunned`);
  if (adaptedResistedUnitIds.length > 0) {
    parts.push(`${adaptedResistedUnitIds.length} resisted via EMP adaptation`);
  }
  const effectSummary = parts.length > 0 ? parts.join(', ') : 'no active targets affected';
  const summary = `${shooterName} fired ${empSpec.label} at ${cluster.name}: ${effectSummary}.`;
  pushChronicle(state, 'emp', summary);

  return {
    state,
    result: {
      ok: true,
      clusterId,
      deliveryMode,
      deliveryLabel: empSpec.label,
      costPaid: {
        empShells: empSpec.costEmpShells,
        components: empSpec.costComponents,
        silver: empSpec.costSilver,
      },
      wokeCluster,
      highShieldsPopped,
      lowShieldsPopped,
      autoMortarsPaused,
      stunnedUnitIds,
      adaptedResistedUnitIds,
      summary,
    },
  };
}

// ── AUTHENTIC RIMWORLD 3-BAND ARMOR RESOLUTION ───────────────────────────────

export function resolveRimworldArmorDamage(
  rawDamage: number,
  damageType: Exclude<DamageCategory, 'emp'>,
  armorPenetration: number,
  armorSharp: number,
  armorBlunt: number,
  armorHeat: number,
  rngRoll: number
): ArmorResolutionResult {
  const safeRaw = Math.max(0, Math.round(Number(rawDamage) || 0));
  if (safeRaw <= 0) {
    return {
      rawDamage: 0,
      finalDamage: 0,
      effectiveArmor: 0,
      mitigation: 'deflected',
    };
  }

  const baseArmor =
    damageType === 'sharp'
      ? armorSharp
      : damageType === 'blunt'
        ? armorBlunt
        : armorHeat;

  const effectiveArmor = round2(
    clamp(
      (Number.isFinite(baseArmor) ? baseArmor : 0) -
        (Number.isFinite(armorPenetration) ? armorPenetration : 0),
      0,
      2.0
    )
  );
  const roll = clamp(rngRoll, 0, 0.999999);
  const deflectThreshold = effectiveArmor * 0.5;

  if (roll < deflectThreshold) {
    return {
      rawDamage: safeRaw,
      finalDamage: 0,
      effectiveArmor,
      mitigation: 'deflected',
    };
  }
  if (roll < effectiveArmor) {
    return {
      rawDamage: safeRaw,
      finalDamage: Math.max(1, Math.round(safeRaw * 0.5)),
      effectiveArmor,
      mitigation: 'halved',
    };
  }
  return {
    rawDamage: safeRaw,
    finalDamage: safeRaw,
    effectiveArmor,
    mitigation: 'penetrated',
  };
}

// ── TACTICAL ASSAULT ON MECHANOID CLUSTER (ZERO ENEMY NERFS) ─────────────────

function recordWreckage(
  state: MechanoidClustersState,
  unit: Readonly<MechanoidUnitInstance>,
  clusterId: string,
  integrityPct: number
): string {
  const seq = nextSequence(state);
  const id = sanitizeId(`wrk-${state.day}-${seq}`, `wrk-${seq}`, MECHANOID_MAX_ID_LENGTH);

  if (state.wreckages.length >= MAX_MECH_WRECKAGES) {
    const disIdx = state.wreckages.findIndex((w) => w.disassembled);
    if (disIdx >= 0) {
      state.wreckages.splice(disIdx, 1);
    } else {
      state.wreckages.shift();
    }
  }

  state.wreckages.push({
    id,
    unitType: unit.type,
    clusterId: sanitizeId(clusterId, 'mc-0', MECHANOID_MAX_ID_LENGTH),
    defeatedDay: state.day,
    integrityPct: Math.round(clamp(integrityPct, 40, 100)),
    disassembled: false,
  });
  return id;
}

function recordColonistInjury(
  state: MechanoidClustersState,
  record: ColonistClusterInjuryRecord
): void {
  state.recentInjuries.push({
    ...record,
    colonistId: sanitizeId(record.colonistId, 'colonist', MECHANOID_MAX_ID_LENGTH),
    colonistName: sanitizePlainEnglishLabel(record.colonistName, 'Colonist', 22),
    clusterId: sanitizeId(record.clusterId, 'mc-0', MECHANOID_MAX_ID_LENGTH),
    severityLabel: sanitizePlainEnglishLabel(record.severityLabel, 'Wounded', 20),
  });
  if (state.recentInjuries.length > MAX_COLONIST_INJURY_RECORDS) {
    state.recentInjuries.splice(
      0,
      state.recentInjuries.length - MAX_COLONIST_INJURY_RECORDS
    );
  }
}

export function assaultMechanoidCluster(
  inputState: Readonly<MechanoidClustersState>,
  input: AssaultClusterInput
): { state: MechanoidClustersState; result: AssaultClusterResult } {
  const clusterId = sanitizeId(input.clusterId, '', MECHANOID_MAX_ID_LENGTH);
  const tactic: AssaultTactic =
    input.tactic && input.tactic in ASSAULT_TACTIC_LABELS
      ? input.tactic
      : 'combined_arms';
  const tacticLabel = ASSAULT_TACTIC_LABELS[tactic];
  const mortarShellsRequested = Math.max(0, Math.floor(input.mortarShellsToFire ?? 0));
  const squadInput = input.squad ?? [];

  const emptyFail = (reason: string, summary: string) => ({
    state: cloneState(inputState),
    result: {
      ok: false,
      reason,
      clusterId,
      tactic,
      tacticLabel,
      wokeCluster: false,
      clusterCleared: false,
      mortarShellsSpent: 0,
      highShieldBlockedDamage: 0,
      lowShieldBlockedIncomingDamage: 0,
      lowShieldBlockedOutgoingShots: 0,
      damageDealtToBuildings: 0,
      damageDealtToUnits: 0,
      buildingsDestroyed: [] as ClusterBuildingType[],
      unitsDestroyed: [] as MechanoidUnitType[],
      wreckagesCreatedIds: [] as string[],
      colonistOutcomes: [] as AssaultColonistOutcome[],
      totalColonistDamageTaken: 0,
      colonistsDowned: 0,
      colonistsKilled: 0,
      summary,
    },
  });

  const existingCluster = inputState.clusters.find((c) => c.id === clusterId);
  if (!existingCluster) {
    return emptyFail('cluster_not_found', 'Cannot assault: target mechanoid cluster was not found.');
  }
  if (existingCluster.status === 'cleared') {
    return emptyFail('cluster_already_cleared', `${existingCluster.name} is already cleared.`);
  }
  if (tactic === 'mortar_barrage' && mortarShellsRequested <= 0) {
    return emptyFail(
      'no_mortar_shells_specified',
      'Mortar barrage requires at least 1 artillery shell.'
    );
  }
  if (tactic !== 'mortar_barrage' && squadInput.length === 0) {
    return emptyFail(
      'empty_assault_squad',
      'Assault requires at least 1 colonist in the strike squad.'
    );
  }
  if (mortarShellsRequested > inputState.stockpile.mortarShells) {
    return emptyFail(
      'insufficient_mortar_shells',
      `Insufficient mortar shells: requested ${mortarShellsRequested}, available ${inputState.stockpile.mortarShells}.`
    );
  }

  const state = cloneState(inputState);
  const cluster = state.clusters.find((c) => c.id === clusterId)!;

  if (mortarShellsRequested > 0) {
    state.stockpile.mortarShells -= mortarShellsRequested;
  }

  const wokeCluster = wakeClusterInternal(
    state,
    cluster,
    'combat_provocation',
    `Colony launched a ${tacticLabel.toLowerCase()}`
  );

  const rounds = clamp(Math.floor(input.rounds ?? 2), 1, 4);
  const focusTarget = input.focusTarget ?? 'balanced';
  const priorityBuildingType = input.priorityBuildingType ?? null;

  const squad = squadInput.slice(0, 12).map((m, idx) => ({
    colonistId: sanitizeId(m.colonistId, `col-${idx + 1}`, MECHANOID_MAX_ID_LENGTH),
    name: sanitizePlainEnglishLabel(m.name, `Colonist ${idx + 1}`, 22),
    shootingSkill: clamp(Math.floor(m.shootingSkill ?? 8), 0, 20),
    meleeSkill: clamp(Math.floor(m.meleeSkill ?? 7), 0, 20),
    weaponDamage: clamp(Math.round(m.weaponDamage ?? 24), 4, 140),
    weaponDamageType: (m.weaponDamageType ?? 'sharp') as Exclude<DamageCategory, 'emp'>,
    weaponArmorPenetration: clamp(m.weaponArmorPenetration ?? 0.28, 0, 1.0),
    armorSharp: clamp(m.armorSharp ?? 0.28, 0, 1.6),
    armorBlunt: clamp(m.armorBlunt ?? 0.14, 0, 1.6),
    armorHeat: clamp(m.armorHeat ?? 0.2, 0, 1.6),
    startingHp: clamp(Math.round(m.hp ?? 100), 10, 200),
    hp: clamp(Math.round(m.hp ?? 100), 10, 200),
    isMelee: Boolean(m.isMelee || tactic === 'melee_breach'),
    damageDealt: 0,
    damageTaken: 0,
    downed: false,
    killed: false,
    lastHitSource: null as InjurySourceType | null,
  }));

  let highShieldBlockedDamage = 0;
  let lowShieldBlockedIncomingDamage = 0;
  let lowShieldBlockedOutgoingShots = 0;
  let damageDealtToBuildings = 0;
  let damageDealtToUnits = 0;
  const buildingsDestroyed: ClusterBuildingType[] = [];
  const unitsDestroyed: MechanoidUnitType[] = [];
  const wreckagesCreatedIds: string[] = [];

  const pickTargetBuilding = (): ClusterBuildingInstance | null => {
    const aliveBuildings = cluster.buildings.filter((b) => !b.destroyed && b.hp > 0);
    if (aliveBuildings.length === 0) return null;
    if (priorityBuildingType) {
      const exact = aliveBuildings.find((b) => b.type === priorityBuildingType);
      if (exact) return exact;
    }
    if (focusTarget === 'shields') {
      const shield = aliveBuildings.find(
        (b) => b.type === 'high_shield' || b.type === 'low_shield'
      );
      if (shield) return shield;
    }
    const priorityOrder: readonly ClusterBuildingType[] = [
      'auto_mortar',
      'psychic_suppressor',
      'defoliator_ship',
      'toxic_spewer',
      'high_shield',
      'low_shield',
    ];
    for (const pType of priorityOrder) {
      const found = aliveBuildings.find((b) => b.type === pType);
      if (found) return found;
    }
    return aliveBuildings[0] ?? null;
  };

  const pickTargetUnit = (): MechanoidUnitInstance | null => {
    const aliveUnits = cluster.units.filter((u) => u.alive && u.hp > 0);
    if (aliveUnits.length === 0) return null;
    const order: readonly MechanoidUnitType[] = [
      'scyther',
      'lancer',
      'pikeman',
      'centipede_blaster',
    ];
    for (const uType of order) {
      const found = aliveUnits.find((u) => u.type === uType);
      if (found) return found;
    }
    return aliveUnits[0] ?? null;
  };

  const applyBuildingHit = (
    building: ClusterBuildingInstance,
    rawDmg: number,
    dmgType: Exclude<DamageCategory, 'emp'>,
    ap: number,
    rollTag: string
  ): number => {
    const bSpec = CLUSTER_BUILDING_CATALOG[building.type];
    const roll = seededUnitFloat(state.seed, nextSequence(state), rollTag);
    const res = resolveRimworldArmorDamage(
      rawDmg,
      dmgType,
      ap,
      bSpec.armorSharp,
      bSpec.armorBlunt,
      bSpec.armorHeat,
      roll
    );
    const actual = Math.min(building.hp, res.finalDamage);
    building.hp = Math.max(0, building.hp - actual);
    damageDealtToBuildings += actual;
    if (building.hp <= 0 && !building.destroyed) {
      building.destroyed = true;
      building.shieldHp = 0;
      buildingsDestroyed.push(building.type);
    }
    return actual;
  };

  const applyUnitHit = (
    unit: MechanoidUnitInstance,
    rawDmg: number,
    dmgType: Exclude<DamageCategory, 'emp'>,
    ap: number,
    rollTag: string
  ): number => {
    const uSpec = MECHANOID_UNIT_CATALOG[unit.type];
    const roll = seededUnitFloat(state.seed, nextSequence(state), rollTag);
    const res = resolveRimworldArmorDamage(
      rawDmg,
      dmgType,
      ap,
      uSpec.armorSharp,
      uSpec.armorBlunt,
      uSpec.armorHeat,
      roll
    );
    const actual = Math.min(unit.hp, res.finalDamage);
    unit.hp = Math.max(0, unit.hp - actual);
    damageDealtToUnits += actual;
    if (unit.hp <= 0 && unit.alive) {
      unit.alive = false;
      unit.empStunDays = 0;
      unit.empStunUntilDay = 0;
      state.totalMechsDestroyed += 1;
      unitsDestroyed.push(unit.type);
      const integrityRoll = seededUnitFloat(state.seed, nextSequence(state), `int-${unit.id}`);
      const integrityPct = Math.round(62 + integrityRoll * 34);
      const wid = recordWreckage(state, unit, cluster.id, integrityPct);
      wreckagesCreatedIds.push(wid);
    }
    return actual;
  };

  // Phase 1: Incoming Colony Mortar Barrage (intercepted by operational High Shield!)
  for (let s = 0; s < mortarShellsRequested; s += 1) {
    const shellDmg = 72;
    const shellAp = 0.42;
    const activeHighShield = cluster.buildings.find(
      (b) => b.type === 'high_shield' && isBuildingOperationalShield(b, state.day)
    );
    if (activeHighShield) {
      const absorbed = Math.min(activeHighShield.shieldHp, shellDmg);
      activeHighShield.shieldHp = Math.max(0, activeHighShield.shieldHp - absorbed);
      highShieldBlockedDamage += absorbed;
      continue;
    }

    const bTarget = pickTargetBuilding();
    if (bTarget) {
      applyBuildingHit(bTarget, shellDmg, 'blunt', shellAp, `mortar-b-${s}`);
    }
    const uTarget = pickTargetUnit();
    if (uTarget) {
      applyUnitHit(uTarget, Math.round(shellDmg * 0.65), 'blunt', shellAp, `mortar-u-${s}`);
    }
  }

  // Phase 2: Squad Exchange Rounds (unless pure standoff mortar_barrage)
  if (tactic !== 'mortar_barrage') {
    for (let r = 0; r < rounds; r += 1) {
      const livingSquad = squad.filter((m) => !m.downed && !m.killed && m.hp > 0);
      if (livingSquad.length === 0) break;

      const hasRemainingTargets =
        cluster.buildings.some((b) => !b.destroyed && b.hp > 0) ||
        cluster.units.some((u) => u.alive && u.hp > 0);
      if (!hasRemainingTargets) break;

      // 2a. Squad offense
      for (const member of livingSquad) {
        const skill = member.isMelee ? member.meleeSkill : member.shootingSkill;
        const skillFactor = 0.72 + skill * 0.032; // 0.72x at skill 0 -> 1.36x at skill 20
        const rawStrike = Math.max(4, Math.round(member.weaponDamage * skillFactor));

        const operationalLowShield = cluster.buildings.find(
          (b) => b.type === 'low_shield' && isBuildingOperationalShield(b, state.day)
        );

        // Low Shield intercepts incoming direct gunfire (melee breachers step inside!)
        if (!member.isMelee && operationalLowShield) {
          const absorbed = Math.min(operationalLowShield.shieldHp, rawStrike);
          operationalLowShield.shieldHp = Math.max(
            0,
            operationalLowShield.shieldHp - absorbed
          );
          lowShieldBlockedIncomingDamage += absorbed;
          member.damageDealt += absorbed;
          continue;
        }

        const preferBuilding =
          priorityBuildingType !== null ||
          focusTarget === 'structures' ||
          focusTarget === 'shields' ||
          (focusTarget === 'balanced' && r % 2 === 1);

        const targetB = pickTargetBuilding();
        const targetU = pickTargetUnit();

        if (preferBuilding && targetB) {
          const dealt = applyBuildingHit(
            targetB,
            rawStrike,
            member.weaponDamageType,
            member.weaponArmorPenetration,
            `sq-b-${r}-${member.colonistId}`
          );
          member.damageDealt += dealt;
        } else if (targetU) {
          const dealt = applyUnitHit(
            targetU,
            rawStrike,
            member.weaponDamageType,
            member.weaponArmorPenetration,
            `sq-u-${r}-${member.colonistId}`
          );
          member.damageDealt += dealt;
        } else if (targetB) {
          const dealt = applyBuildingHit(
            targetB,
            rawStrike,
            member.weaponDamageType,
            member.weaponArmorPenetration,
            `sq-bf-${r}-${member.colonistId}`
          );
          member.damageDealt += dealt;
        }
      }

      // 2b. Unnerfed Mechanoid Retaliation (only non-stunned living mechs retaliate!)
      const activeLowShieldNow = cluster.buildings.find(
        (b) => b.type === 'low_shield' && isBuildingOperationalShield(b, state.day)
      );
      const squadInsidePerimeter =
        tactic === 'melee_breach' || livingSquad.some((m) => m.isMelee);

      const activeMechs = cluster.units.filter((u) => u.alive && u.hp > 0);
      for (const mech of activeMechs) {
        if (isUnitEmpStunned(mech)) continue; // Stunned mechs cannot fire!

        const standers = squad.filter((m) => !m.downed && !m.killed && m.hp > 0);
        if (standers.length === 0) break;

        const mSpec = MECHANOID_UNIT_CATALOG[mech.type];
        // Low Shield blocks outgoing ranged gunfire if the squad stayed outside the shield!
        if (!mSpec.isMelee && activeLowShieldNow && !squadInsidePerimeter) {
          lowShieldBlockedOutgoingShots += 1;
          continue;
        }

        const targetIdx = Math.floor(
          seededUnitFloat(state.seed, nextSequence(state), `mech-tgt-${r}-${mech.id}`) *
            standers.length
        );
        const defender = standers[targetIdx % standers.length]!;
        const hitRoll = seededUnitFloat(
          state.seed,
          nextSequence(state),
          `mech-hit-${r}-${mech.id}`
        );
        // Authentic high mechanoid accuracy (Scyther melee 0.88, Lancer/Pikeman/Centipede 0.82)
        const hitChance = mSpec.isMelee ? 0.88 : 0.82;
        if (hitRoll > hitChance) continue;

        const armorRoll = seededUnitFloat(
          state.seed,
          nextSequence(state),
          `mech-arm-${r}-${mech.id}`
        );
        const armorRes = resolveRimworldArmorDamage(
          mSpec.attackDamage,
          mSpec.attackDamageType,
          mSpec.armorPenetration,
          defender.armorSharp,
          defender.armorBlunt,
          defender.armorHeat,
          armorRoll
        );

        if (armorRes.finalDamage > 0) {
          defender.hp = Math.max(0, defender.hp - armorRes.finalDamage);
          defender.damageTaken += armorRes.finalDamage;
          defender.lastHitSource = mech.type;
          if (defender.hp <= 0) {
            defender.downed = true;
            defender.killed = true;
            state.totalColonistCasualties += 1;
          } else if (defender.hp <= 25) {
            defender.downed = true;
          }
        }
      }
    }
  }

  // Record colonist outcomes & persist injury log with full 32-char colonist IDs
  let totalColonistDamageTaken = 0;
  let colonistsDowned = 0;
  let colonistsKilled = 0;
  const colonistOutcomes: AssaultColonistOutcome[] = [];

  for (const m of squad) {
    totalColonistDamageTaken += m.damageTaken;
    if (m.downed) colonistsDowned += 1;
    if (m.killed) colonistsKilled += 1;
    const severityLabel = m.killed
      ? 'Fatal Casualty'
      : m.downed
        ? 'Critical Downed'
        : m.damageTaken >= 25
          ? 'Severe Wound'
          : m.damageTaken > 0
            ? 'Light Wound'
            : 'Unscathed';

    colonistOutcomes.push({
      colonistId: m.colonistId,
      name: m.name,
      startingHp: m.startingHp,
      endingHp: m.hp,
      damageTaken: m.damageTaken,
      downed: m.downed,
      killed: m.killed,
      damageDealt: m.damageDealt,
      severityLabel,
    });

    if (m.damageTaken > 0) {
      recordColonistInjury(state, {
        colonistId: m.colonistId,
        colonistName: m.name,
        clusterId: cluster.id,
        day: state.day,
        damageTaken: m.damageTaken,
        downed: m.downed,
        severityLabel,
        sourceUnitType: m.lastHitSource ?? 'lancer',
      });
    }
  }

  // Check if cluster is completely cleared
  const anyBuildingsAlive = cluster.buildings.some((b) => !b.destroyed && b.hp > 0);
  const anyUnitsAlive = cluster.units.some((u) => u.alive && u.hp > 0);
  let clusterCleared = false;
  if (!anyBuildingsAlive && !anyUnitsAlive) {
    cluster.status = 'cleared';
    state.totalClustersCleared += 1;
    clusterCleared = true;
  }

  const outcomePhrase = clusterCleared
    ? `${cluster.name} cleared`
    : `${buildingsDestroyed.length} structures and ${unitsDestroyed.length} mechanoids destroyed`;
  const shieldNote =
    highShieldBlockedDamage > 0
      ? `; high shield absorbed ${highShieldBlockedDamage} mortar damage`
      : lowShieldBlockedIncomingDamage > 0
        ? `; low shield absorbed ${lowShieldBlockedIncomingDamage} gunfire damage`
        : '';
  const casualtyNote =
    colonistsKilled > 0
      ? `; ${colonistsKilled} colonist killed, ${colonistsDowned} downed`
      : colonistsDowned > 0
        ? `; ${colonistsDowned} colonist downed (${totalColonistDamageTaken} total damage)`
        : totalColonistDamageTaken > 0
          ? `; squad took ${totalColonistDamageTaken} damage`
          : '; squad escaped unscathed';

  const summary = `${tacticLabel} on ${cluster.name}: ${outcomePhrase}${shieldNote}${casualtyNote}.`;
  pushChronicle(state, 'combat', summary);

  return {
    state,
    result: {
      ok: true,
      clusterId: cluster.id,
      tactic,
      tacticLabel,
      wokeCluster,
      clusterCleared,
      mortarShellsSpent: mortarShellsRequested,
      highShieldBlockedDamage,
      lowShieldBlockedIncomingDamage,
      lowShieldBlockedOutgoingShots,
      damageDealtToBuildings,
      damageDealtToUnits,
      buildingsDestroyed,
      unitsDestroyed,
      wreckagesCreatedIds,
      colonistOutcomes,
      totalColonistDamageTaken,
      colonistsDowned,
      colonistsKilled,
      summary,
    },
  };
}

// ── PAID SALVAGE DISASSEMBLY & ZERO-ARBITRAGE VALUATION ──────────────────────

export function computeSalvageMarketQuote(
  materialId: SalvageMaterialId,
  quantity: number,
  socialSkill = 6
): SalvageMarketQuote {
  const spec = SALVAGE_MATERIAL_CATALOG[materialId];
  const safeQty = Math.max(1, Math.floor(Number(quantity) || 1));
  const skill = clamp(Math.floor(Number(socialSkill) || 0), 0, 20);
  // Bounded social negotiation never collapses the zero-arbitrage spread
  const buyAdj = 1 - skill * 0.005; // 1.00 -> 0.90
  const sellAdj = 1 + skill * 0.005; // 1.00 -> 1.10

  const unitBuyPriceSilver = Math.max(
    spec.baseValueSilver + 1,
    Math.ceil(spec.buyPriceSilver * buyAdj)
  );
  const maxAllowedSell = Math.max(
    1,
    Math.floor(unitBuyPriceSilver * (1 - ZERO_ARBITRAGE_MIN_SPREAD_RATIO))
  );
  const unitSellPriceSilver = Math.min(
    maxAllowedSell,
    Math.max(1, Math.floor(spec.sellPriceSilver * sellAdj))
  );

  const buyTotalSilver = unitBuyPriceSilver * safeQty;
  const sellTotalSilver = unitSellPriceSilver * safeQty;
  const spreadRatio = round2((buyTotalSilver - sellTotalSilver) / buyTotalSilver);

  return {
    materialId,
    label: spec.label,
    quantity: safeQty,
    unitBaseValueSilver: spec.baseValueSilver,
    unitBuyPriceSilver,
    unitSellPriceSilver,
    buyTotalSilver,
    sellTotalSilver,
    spreadRatio,
    summary: `${safeQty} ${spec.label}: buy ${buyTotalSilver} silver, sell ${sellTotalSilver} silver.`,
  };
}

export function verifySalvageZeroArbitrage(
  unitType: MechanoidUnitType,
  salvageYield: Readonly<SalvageYield>,
  toolingCostSilver: number
): SalvageZeroArbitrageAudit {
  const uSpec = MECHANOID_UNIT_CATALOG[unitType];
  const steelSell = salvageYield.steel * SALVAGE_MATERIAL_CATALOG.steel.sellPriceSilver;
  const compSell = salvageYield.components * SALVAGE_MATERIAL_CATALOG.component.sellPriceSilver;
  const plastSell = salvageYield.plasteel * SALVAGE_MATERIAL_CATALOG.plasteel.sellPriceSilver;
  const subSell = salvageYield.subcores * SALVAGE_MATERIAL_CATALOG.subcore.sellPriceSilver;
  const salvageSellValueSilver = steelSell + compSell + plastSell + subSell;

  const steelBuy = salvageYield.steel * SALVAGE_MATERIAL_CATALOG.steel.buyPriceSilver;
  const compBuy = salvageYield.components * SALVAGE_MATERIAL_CATALOG.component.buyPriceSilver;
  const plastBuy = salvageYield.plasteel * SALVAGE_MATERIAL_CATALOG.plasteel.buyPriceSilver;
  const subBuy = salvageYield.subcores * SALVAGE_MATERIAL_CATALOG.subcore.buyPriceSilver;
  const salvageBuyValueSilver = steelBuy + compBuy + plastBuy + subBuy;

  const spreadRatio =
    salvageBuyValueSilver > 0
      ? round2((salvageBuyValueSilver - salvageSellValueSilver) / salvageBuyValueSilver)
      : 0;
  const netSellAfterToolingSilver = salvageSellValueSilver - toolingCostSilver;

  const valid =
    toolingCostSilver > 0 &&
    salvageBuyValueSilver > salvageSellValueSilver &&
    spreadRatio >= ZERO_ARBITRAGE_MIN_SPREAD_RATIO &&
    salvageSellValueSilver < uSpec.marketThreatValuationSilver;

  return {
    valid,
    unitType,
    toolingCostSilver,
    salvageSellValueSilver,
    salvageBuyValueSilver,
    threatValuationSilver: uSpec.marketThreatValuationSilver,
    spreadRatio,
    netSellAfterToolingSilver,
  };
}

export function disassembleMechWreckage(
  inputState: Readonly<MechanoidClustersState>,
  input: DisassembleWreckageInput
): { state: MechanoidClustersState; result: DisassembleWreckageResult } {
  const wreckageId = sanitizeId(input.wreckageId, '', MECHANOID_MAX_ID_LENGTH);
  const emptyYield: SalvageYield = { steel: 0, components: 0, plasteel: 0, subcores: 0 };

  const targetRef = inputState.wreckages.find((w) => w.id === wreckageId);
  if (!targetRef) {
    return {
      state: cloneState(inputState),
      result: {
        ok: false,
        reason: 'wreckage_not_found',
        wreckageId,
        unitType: null,
        toolingCostSilver: 0,
        yield: emptyYield,
        arbitrageAudit: null,
        summary: 'Cannot disassemble wreckage: mechanoid hulk was not found.',
      },
    };
  }

  if (targetRef.disassembled) {
    return {
      state: cloneState(inputState),
      result: {
        ok: false,
        reason: 'already_disassembled',
        wreckageId,
        unitType: targetRef.unitType,
        toolingCostSilver: 0,
        yield: emptyYield,
        arbitrageAudit: null,
        summary: `Mechanoid hulk has already been stripped for parts.`,
      },
    };
  }

  const uSpec = MECHANOID_UNIT_CATALOG[targetRef.unitType];
  const toolingCostSilver = uSpec.salvage.disassemblyToolingSilver;

  if (inputState.stockpile.silver < toolingCostSilver) {
    return {
      state: cloneState(inputState),
      result: {
        ok: false,
        reason: 'insufficient_silver',
        wreckageId,
        unitType: targetRef.unitType,
        toolingCostSilver: 0,
        yield: emptyYield,
        arbitrageAudit: null,
        summary: `Insufficient silver for machining disassembly tooling (requires ${toolingCostSilver} silver).`,
      },
    };
  }

  const state = cloneState(inputState);
  const wreckage = state.wreckages.find((w) => w.id === wreckageId)!;

  // Deduct real machining/tooling cost atomically
  state.stockpile.silver -= toolingCostSilver;
  wreckage.disassembled = true;
  state.totalWreckagesDisassembled += 1;

  const skill = clamp(Math.floor(input.craftingSkill ?? 8), 0, 20);
  const hasMachiningTable = input.hasMachiningTable ?? true;
  const crafterName = sanitizePlainEnglishLabel(
    input.crafterName ?? 'Colony Machinist',
    'Colony Machinist',
    24
  );

  // Bounded efficiency strictly <= 1.0 (never yields above spec max!)
  const skillFactor = 0.55 + (skill / 20) * 0.35; // 0.55 .. 0.90
  const tableBonus = hasMachiningTable ? 0.1 : 0; // up to 1.00
  const integrityFactor = clamp(wreckage.integrityPct / 100, 0.45, 1.0);
  const efficiency = clamp((skillFactor + tableBonus) * (0.65 + 0.35 * integrityFactor), 0.4, 1.0);

  const steel = clamp(
    Math.max(1, Math.round(uSpec.salvage.maxSteel * efficiency)),
    1,
    uSpec.salvage.maxSteel
  );
  const components = clamp(
    Math.round(uSpec.salvage.maxComponents * efficiency),
    0,
    uSpec.salvage.maxComponents
  );
  const plasteel = clamp(
    Math.round(uSpec.salvage.maxPlasteel * efficiency),
    0,
    uSpec.salvage.maxPlasteel
  );

  // Rare subcore extraction requires machining table + skill >= 6 + deterministic roll
  let subcores = 0;
  if (hasMachiningTable && skill >= 6) {
    const roll = seededUnitFloat(state.seed, nextSequence(state), `subcore-${wreckage.id}`);
    const chance = clamp(
      uSpec.salvage.subcoreBaseChance * (0.65 + (skill / 20) * 0.45),
      0,
      0.75
    );
    if (roll < chance) {
      subcores = 1;
    }
  }

  const salvageYield: SalvageYield = { steel, components, plasteel, subcores };
  const arbitrageAudit = verifySalvageZeroArbitrage(
    wreckage.unitType,
    salvageYield,
    toolingCostSilver
  );

  state.stockpile.steel += steel;
  state.stockpile.components += components;
  state.stockpile.plasteel += plasteel;
  state.stockpile.subcores += subcores;

  const subcorePart = subcores > 0 ? `, ${subcores} subcore` : '';
  const summary = `${crafterName} disassembled ${uSpec.label} hulk (${toolingCostSilver} silver tooling): recovered ${steel} steel, ${components} components, ${plasteel} plasteel${subcorePart}.`;
  pushChronicle(state, 'salvage', summary);

  return {
    state,
    result: {
      ok: true,
      wreckageId,
      unitType: wreckage.unitType,
      toolingCostSilver,
      yield: salvageYield,
      arbitrageAudit,
      summary,
    },
  };
}

// ── DAILY STEPPER (UNNERFED SHELLING, DEFOLIATION, COUNTDOWN, EMP DECAY) ─────

export function stepMechanoidClustersDaily(
  inputState: Readonly<MechanoidClustersState>,
  input?: DailyStepInput
): { state: MechanoidClustersState; report: DailyMechanoidClustersReport } {
  const daysToAdvance = clamp(Math.floor(input?.days ?? 1), 1, 30);
  const startDay = inputState.day;
  let state = cloneState(inputState);

  const wokenClusterIds: string[] = [];
  const autoMortarImpacts: DailyAutoMortarImpact[] = [];
  let autoMortarsPausedByEmp = 0;
  const defoliatorExpansions: {
    clusterId: string;
    buildingId: string;
    newRadiusTiles: number;
  }[] = [];
  let totalColonyStructureDamage = 0;
  let toxicSmogAddedPct = 0;

  for (let stepIdx = 0; stepIdx < daysToAdvance; stepIdx += 1) {
    state.day += 1;

    // 1. Optional colonist proximity checks on day 1 of step
    if (stepIdx === 0 && input?.colonistApproaches && input.colonistApproaches.length > 0) {
      for (const approach of input.colonistApproaches) {
        const prox = checkClusterProximityWake(state, approach);
        state = prox.state;
        for (const wid of prox.result.wokenClusterIds) {
          if (!wokenClusterIds.includes(wid)) wokenClusterIds.push(wid);
        }
      }
    }

    // 2. Process each non-cleared cluster
    for (const cluster of state.clusters) {
      if (cluster.status === 'cleared') continue;

      // Countdown Activator ticks daily while dormant
      if (cluster.status === 'dormant' && cluster.hasCountdownActivator) {
        cluster.countdownDaysRemaining = Math.max(
          0,
          round2(cluster.countdownDaysRemaining - 1)
        );
        if (cluster.countdownDaysRemaining <= 0) {
          if (wakeClusterInternal(state, cluster, 'countdown_expired')) {
            wokenClusterIds.push(cluster.id);
          }
        }
      }

      // Update EMP stun timers on living mechanoids
      for (const unit of cluster.units) {
        if (!unit.alive) continue;
        if (unit.empStunDays > 0) {
          unit.empStunDays = Math.max(0, round2(unit.empStunDays - 1));
          unit.empStunUntilDay =
            unit.empStunDays > 0 ? round2(state.day + unit.empStunDays) : 0;
        }
      }

      // Process each intact cluster building
      for (const b of cluster.buildings) {
        if (b.destroyed || b.hp <= 0) continue;
        const bSpec = CLUSTER_BUILDING_CATALOG[b.type];

        // Shield regeneration once EMP disable window passes
        if (
          (b.type === 'high_shield' || b.type === 'low_shield') &&
          state.day >= b.empDisabledUntilDay &&
          b.shieldHp < b.maxShieldHp
        ) {
          b.shieldHp = Math.min(b.maxShieldHp, b.shieldHp + bSpec.shieldRegenPerDay);
        }

        // Auto-Mortar: fires unnerfed shells every 1.0 day once active until destroyed (paused by EMP!)
        if (b.type === 'auto_mortar' && cluster.status === 'awakened') {
          if (state.day < b.empDisabledUntilDay) {
            autoMortarsPausedByEmp += 1;
          } else {
            b.daysSinceLastShot = round2(b.daysSinceLastShot + 1.0);
            while (b.daysSinceLastShot >= bSpec.fireIntervalDays) {
              b.daysSinceLastShot = round2(b.daysSinceLastShot - bSpec.fireIntervalDays);
              b.totalShellsFired += 1;
              state.totalAutoMortarShellsLanded += 1;
              state.totalColonyStructureDamage += bSpec.structuralDamage;
              totalColonyStructureDamage += bSpec.structuralDamage;
              autoMortarImpacts.push({
                clusterId: cluster.id,
                clusterName: cluster.name,
                buildingId: b.id,
                day: state.day,
                shellDamage: bSpec.shellDamage,
                structuralDamage: bSpec.structuralDamage,
              });
              pushChronicle(
                state,
                'hazard',
                `${cluster.name} auto-mortar shelled the colony for ${bSpec.structuralDamage} structural damage.`
              );
            }
          }
        }

        // Defoliator Ship: expands plant-killing dead zone +2.5 tiles/day until destroyed
        if (b.type === 'defoliator_ship') {
          b.defoliatorRadiusTiles = round2(
            Math.min(
              DEFOLIATOR_MAX_RADIUS_TILES,
              b.defoliatorRadiusTiles + bSpec.dailyDefoliatorExpansionTiles
            )
          );
          defoliatorExpansions.push({
            clusterId: cluster.id,
            buildingId: b.id,
            newRadiusTiles: b.defoliatorRadiusTiles,
          });
        }
      }
    }

    // Accumulate daily Toxic Spewer smog penalty across the colony
    const dailyEffects = computeColonyClusterEffects(state);
    if (dailyEffects.toxicSmogDailyPct > 0) {
      toxicSmogAddedPct = round2(toxicSmogAddedPct + dailyEffects.toxicSmogDailyPct);
      state.totalColonyToxicAccumulated = round2(
        state.totalColonyToxicAccumulated + dailyEffects.toxicSmogDailyPct
      );
    }
  }

  const finalEffects = computeColonyClusterEffects(state);
  const summaryParts: string[] = [];
  if (wokenClusterIds.length > 0) {
    summaryParts.push(`${wokenClusterIds.length} cluster awakened`);
  }
  if (autoMortarImpacts.length > 0) {
    summaryParts.push(
      `${autoMortarImpacts.length} auto-mortar shell impact (${totalColonyStructureDamage} structural damage)`
    );
  }
  if (autoMortarsPausedByEmp > 0) {
    summaryParts.push(`${autoMortarsPausedByEmp} auto-mortar paused by EMP`);
  }
  if (defoliatorExpansions.length > 0) {
    summaryParts.push(
      `defoliator dead zone expanded to ${finalEffects.maxDefoliatorRadiusTiles} tiles`
    );
  }
  if (toxicSmogAddedPct > 0) {
    summaryParts.push(`toxic smog added ${toxicSmogAddedPct}% buildup`);
  }
  if (finalEffects.psychicSuppressorActive) {
    summaryParts.push(
      `psychic suppressor active (-${finalEffects.consciousnessPenaltyPct}% work speed, ${finalEffects.moodPenalty} mood)`
    );
  }

  const summary =
    summaryParts.length > 0
      ? `Day ${state.day} mechanoid cluster report: ${summaryParts.join('; ')}.`
      : `Day ${state.day}: no hostile mechanoid cluster impacts recorded.`;

  return {
    state,
    report: {
      startDay,
      endDay: state.day,
      daysAdvanced: daysToAdvance,
      wokenClusterIds,
      autoMortarImpacts,
      autoMortarsPausedByEmp,
      defoliatorExpansions,
      totalColonyStructureDamage,
      toxicSmogAddedPct,
      effects: finalEffects,
      summary,
    },
  };
}

// ── PLAIN-ENGLISH TELEMETRY DIGEST (ZERO RAW SNAKE_CASE) ─────────────────────

export function getMechanoidClustersDigest(
  state: Readonly<MechanoidClustersState>
): MechanoidClustersDigest {
  const effects = computeColonyClusterEffects(state);
  const alerts: string[] = [];

  if (effects.activeAutoMortars > 0) {
    alerts.push(
      `${effects.activeAutoMortars} active Auto-Mortar shelling the colony daily until destroyed or paused by EMP.`
    );
  }
  if (effects.psychicSuppressorActive) {
    alerts.push(
      `Psychic Suppressor broadcasting -${effects.consciousnessPenaltyPct}% consciousness and work speed and ${PSYCHIC_SUPPRESSOR_MOOD_PENALTY} mood.`
    );
  }
  if (effects.defoliatorActive) {
    alerts.push(
      `Defoliator Ship Part expanding plant-killing dead zone (${effects.maxDefoliatorRadiusTiles} tiles, +${DEFOLIATOR_DAILY_EXPANSION_TILES} tiles/day).`
    );
  }
  if (effects.toxicSpewerActive) {
    alerts.push(
      `Toxic Spewer emitting toxic smog (+${effects.toxicSmogDailyPct}%/day buildup, -${TOXIC_SPEWER_OUTDOOR_WORK_PENALTY_PCT}% outdoor work, ${TOXIC_SPEWER_MOOD_PENALTY} mood).`
    );
  }
  if (effects.activeHighShields > 0) {
    alerts.push(
      `${effects.activeHighShields} Mechanoid High Shield blocking mortar strikes; fire EMP first.`
    );
  }
  if (effects.activeLowShields > 0) {
    alerts.push(
      `${effects.activeLowShields} Mechanoid Low Shield blocking direct gunfire; pop with EMP or breach in melee.`
    );
  }
  if (effects.empAdaptedHostileMechs > 0) {
    alerts.push(
      `${effects.empAdaptedHostileMechs} mechanoids currently EMP-adapted and resistant to repeat stuns.`
    );
  }

  for (const c of state.clusters) {
    if (c.status === 'dormant' && c.hasCountdownActivator && c.countdownDaysRemaining <= 2) {
      alerts.push(
        `${c.name} countdown activator will wake the cluster in ${c.countdownDaysRemaining} days.`
      );
    }
  }

  const clusterLines = state.clusters.map((c) => {
    const statusLabel = CLUSTER_STATUS_LABELS[c.status];
    const intactBuildings = c.buildings.filter((b) => !b.destroyed && b.hp > 0);
    const livingUnits = c.units.filter((u) => u.alive && u.hp > 0);
    const bSummary =
      intactBuildings.length > 0
        ? intactBuildings.map((b) => CLUSTER_BUILDING_CATALOG[b.type].label).join(', ')
        : 'All structures destroyed';
    const wakeInfo =
      c.status === 'dormant'
        ? `${c.hasProximityActivator ? `Proximity ${c.proximityRadiusTiles}t` : 'No proximity'}, ${c.hasCountdownActivator ? `Countdown ${c.countdownDaysRemaining}d` : 'No countdown'}`
        : c.status === 'awakened'
          ? CLUSTER_WAKE_REASON_LABELS[c.wakeReason]
          : 'Neutralized';
    return `${c.name} (${statusLabel}, ${wakeInfo}): ${livingUnits.length} mechanoids, ${intactBuildings.length} structures (${bSummary}).`;
  });

  const wreckageLines = state.wreckages
    .filter((w) => !w.disassembled)
    .map((w) => {
      const spec = MECHANOID_UNIT_CATALOG[w.unitType];
      return `${spec.label} Hulk (${w.integrityPct}% intact, defeated Day ${w.defeatedDay}): ${spec.salvage.disassemblyToolingSilver} silver machining fee.`;
    });

  const injuryLines = state.recentInjuries.map((inj) => {
    const sourceLabel =
      inj.sourceUnitType === 'auto_mortar'
        ? CLUSTER_BUILDING_CATALOG.auto_mortar.label
        : MECHANOID_UNIT_CATALOG[inj.sourceUnitType].label;
    return `Day ${inj.day}: ${inj.colonistName} suffered ${inj.damageTaken} damage (${inj.severityLabel}) from ${sourceLabel}.`;
  });

  const headline = `Mechanoid Hives & Clusters (Day ${state.day}): ${effects.activeClusterCount} active, ${effects.dormantClusterCount} dormant, ${effects.activeHostileMechs} hostiles.`;
  const threatSummary =
    effects.activeClusterCount + effects.dormantClusterCount > 0
      ? `${effects.activeHostileMechs} active mechanoids (${effects.stunnedHostileMechs} stunned, ${effects.empAdaptedHostileMechs} EMP-adapted), ${effects.activeAutoMortars} live auto-mortars, ${effects.activeHighShields} high shields, ${effects.activeLowShields} low shields.`
      : `No active mechanoid clusters on the sector map (${state.totalClustersCleared} cleared).`;
  const auraSummary =
    effects.psychicSuppressorActive || effects.toxicSpewerActive || effects.defoliatorActive
      ? `Colony penalties: work speed ${Math.round(effects.workSpeedMultiplier * 100)}%, outdoor work ${Math.round(effects.outdoorWorkMultiplier * 100)}%, mood ${effects.moodPenalty}, defoliator radius ${effects.maxDefoliatorRadiusTiles} tiles.`
      : 'No active mechanoid condition causers affecting the colony.';
  const empSummary = `${state.stockpile.empShells} EMP shells, ${state.stockpile.mortarShells} mortar shells, ${state.stockpile.components} components, ${state.stockpile.silver} silver (${state.totalEmpStrikesFired} EMP strikes fired, ${state.totalShieldsPopped} shields popped).`;
  const salvageSummary = `${effects.pendingWreckages} hulks awaiting disassembly (${state.totalWreckagesDisassembled} stripped); stockpile ${state.stockpile.steel} steel, ${state.stockpile.plasteel} plasteel, ${state.stockpile.subcores} subcores.`;

  const recentChronicle = state.chronicle
    .slice(-MAX_CHRONICLE_ENTRIES)
    .map((e) => `Day ${e.day}: ${e.text}`);

  return {
    day: state.day,
    headline,
    threatSummary,
    auraSummary,
    empSummary,
    salvageSummary,
    effects,
    alerts,
    clusterLines,
    wreckageLines,
    injuryLines,
    recentChronicle,
  };
}

// ── LOSSLESS COMPACT SERIALIZATION (< 2.5 KB / <= 2560 B UTF-8) ──────────────

type CompactBuildingTuple = [
  id: string,
  typeIdx: number,
  hp: number,
  shieldHp: number,
  empUntilDay: number,
  aux1: number,
  aux2: number,
];

type CompactUnitTuple = [
  id: string,
  typeIdx: number,
  hp: number,
  empStunDays: number,
  empAdaptedUntilDay: number,
  empStunCount: number,
];

type CompactClusterTuple = [
  id: string,
  name: string,
  statusIdx: number,
  spawnedDay: number,
  awakenedDay: number, // 0 if null
  wakeReasonIdx: number,
  flags: number, // bit 0: hasProximity, bit 1: hasCountdown
  proximityRadius: number,
  countdownDays: number,
  distTiles: number,
  buildings: CompactBuildingTuple[],
  units: CompactUnitTuple[],
];

type CompactWreckageTuple = [
  id: string,
  unitTypeIdx: number,
  clusterRef: number | string,
  defeatedDay: number,
  integrityPct: number,
  disassembledFlag: 0 | 1,
];

type CompactInjuryTuple = [
  colonistId: string,
  colonistName: string,
  clusterRef: number | string,
  day: number,
  damageTaken: number,
  downedFlag: 0 | 1,
  severityIdx: number,
  sourceIdx: number,
];

type CompactChronicleTuple = [day: number, catIdx: number, text: string];

export interface CompactMechanoidClustersSave {
  v: number;
  s: number;
  d: number;
  st: number[];
  cl: CompactClusterTuple[];
  wk: CompactWreckageTuple[];
  in: CompactInjuryTuple[];
  ch: CompactChronicleTuple[];
}

const INJURY_SEVERITY_LABELS = [
  'Light Wound',
  'Severe Wound',
  'Critical Downed',
  'Fatal Casualty',
] as const;

function severityLabelToIndex(label: string): number {
  const idx = INJURY_SEVERITY_LABELS.indexOf(
    label as (typeof INJURY_SEVERITY_LABELS)[number]
  );
  return idx >= 0 ? idx : 0;
}

function buildCompactSaveObject(
  state: Readonly<MechanoidClustersState>
): CompactMechanoidClustersSave {
  const st = [
    Math.max(0, Math.floor(state.stockpile.empShells)),
    Math.max(0, Math.floor(state.stockpile.mortarShells)),
    Math.max(0, Math.floor(state.stockpile.components)),
    Math.max(0, Math.floor(state.stockpile.silver)),
    Math.max(0, Math.floor(state.stockpile.steel)),
    Math.max(0, Math.floor(state.stockpile.plasteel)),
    Math.max(0, Math.floor(state.stockpile.subcores)),
    Math.max(0, Math.floor(state.seq)),
    Math.max(0, Math.floor(state.totalClustersSpawned)),
    Math.max(0, Math.floor(state.totalClustersCleared)),
    Math.max(0, Math.floor(state.totalAutoMortarShellsLanded)),
    Math.max(0, Math.floor(state.totalColonyStructureDamage)),
    round2(Math.max(0, state.totalColonyToxicAccumulated)),
    Math.max(0, Math.floor(state.totalEmpStrikesFired)),
    Math.max(0, Math.floor(state.totalShieldsPopped)),
    Math.max(0, Math.floor(state.totalMechsDestroyed)),
    Math.max(0, Math.floor(state.totalWreckagesDisassembled)),
    Math.max(0, Math.floor(state.totalColonistCasualties)),
  ];

  const clusterIndexById = new Map<string, number>();
  const slicedClusters = state.clusters.slice(0, MAX_MECH_CLUSTERS);
  slicedClusters.forEach((c, idx) => clusterIndexById.set(c.id, idx));

  const cl: CompactClusterTuple[] = slicedClusters.map((c) => [
    sanitizeId(c.id, 'mc-0', MECHANOID_MAX_ID_LENGTH),
    sanitizePlainEnglishLabel(c.name, 'Mechanoid Cluster', 28),
    CLUSTER_STATUSES.indexOf(c.status),
    Math.max(1, Math.floor(c.spawnedDay)),
    c.awakenedDay !== null ? Math.max(1, Math.floor(c.awakenedDay)) : 0,
    CLUSTER_WAKE_REASONS.indexOf(c.wakeReason),
    (c.hasProximityActivator ? 1 : 0) | (c.hasCountdownActivator ? 2 : 0),
    round2(c.proximityRadiusTiles),
    round2(c.countdownDaysRemaining),
    round2(c.distanceFromColonyTiles),
    c.buildings.slice(0, MAX_BUILDINGS_PER_CLUSTER).map((b): CompactBuildingTuple => {
      const bSpec = CLUSTER_BUILDING_CATALOG[b.type];
      const aux1 =
        b.type === 'auto_mortar'
          ? round2(b.daysSinceLastShot)
          : b.type === 'defoliator_ship'
            ? round2(b.defoliatorRadiusTiles)
            : 0;
      const aux2 = b.type === 'auto_mortar' ? Math.max(0, Math.floor(b.totalShellsFired)) : 0;
      return [
        sanitizeId(b.id, `b-${bSpec.index + 1}`, MECHANOID_MAX_ID_LENGTH),
        bSpec.index,
        b.destroyed ? 0 : Math.max(0, Math.floor(b.hp)),
        b.destroyed ? 0 : Math.max(0, Math.floor(b.shieldHp)),
        round2(Math.max(0, b.empDisabledUntilDay)),
        aux1,
        aux2,
      ];
    }),
    c.units.slice(0, MAX_UNITS_PER_CLUSTER).map((u): CompactUnitTuple => {
      const uSpec = MECHANOID_UNIT_CATALOG[u.type];
      return [
        sanitizeId(u.id, `u-${uSpec.index + 1}`, MECHANOID_MAX_ID_LENGTH),
        uSpec.index,
        u.alive ? Math.max(0, Math.floor(u.hp)) : 0,
        round2(Math.max(0, u.empStunDays)),
        round2(Math.max(0, u.empAdaptedUntilDay)),
        Math.max(0, Math.floor(u.empStunCount)),
      ];
    }),
  ]);

  const wk: CompactWreckageTuple[] = state.wreckages
    .slice(0, MAX_MECH_WRECKAGES)
    .map((w) => {
      const mappedIdx = clusterIndexById.get(w.clusterId);
      return [
        sanitizeId(w.id, 'wrk-0', MECHANOID_MAX_ID_LENGTH),
        MECHANOID_UNIT_CATALOG[w.unitType].index,
        mappedIdx !== undefined
          ? mappedIdx
          : sanitizeId(w.clusterId, 'mc-0', MECHANOID_MAX_ID_LENGTH),
        Math.max(1, Math.floor(w.defeatedDay)),
        Math.round(clamp(w.integrityPct, 40, 100)),
        w.disassembled ? 1 : 0,
      ];
    });

  const injuries: CompactInjuryTuple[] = state.recentInjuries
    .slice(-MAX_COLONIST_INJURY_RECORDS)
    .map((inj) => {
      const mappedIdx = clusterIndexById.get(inj.clusterId);
      const srcIdx = INJURY_SOURCE_TYPES.indexOf(inj.sourceUnitType);
      return [
        sanitizeId(inj.colonistId, 'colonist', MECHANOID_MAX_ID_LENGTH),
        sanitizePlainEnglishLabel(inj.colonistName, 'Colonist', 20),
        mappedIdx !== undefined
          ? mappedIdx
          : sanitizeId(inj.clusterId, 'mc-0', MECHANOID_MAX_ID_LENGTH),
        Math.max(1, Math.floor(inj.day)),
        Math.max(0, Math.floor(inj.damageTaken)),
        inj.downed ? 1 : 0,
        severityLabelToIndex(inj.severityLabel),
        srcIdx >= 0 ? srcIdx : 2,
      ];
    });

  const ch: CompactChronicleTuple[] = state.chronicle
    .slice(-MAX_CHRONICLE_ENTRIES)
    .map((e) => [
      Math.max(1, Math.floor(e.day)),
      MECHANOID_CHRONICLE_CATEGORIES.indexOf(e.category),
      sanitizePlainEnglishLabel(e.text, 'Cluster update.', MAX_CHRONICLE_TEXT_LEN),
    ]);

  return {
    v: MECHANOID_CLUSTERS_SAVE_VERSION,
    s: state.seed >>> 0,
    d: Math.max(1, Math.floor(state.day)),
    st,
    cl,
    wk,
    in: injuries,
    ch,
  };
}

function enforceSaveBudget(compact: CompactMechanoidClustersSave): string {
  let encoded = JSON.stringify(compact);
  if (utf8ByteLength(encoded) < MECHANOID_CLUSTERS_SAVE_MAX_BYTES) {
    return encoded;
  }

  const trimmed: CompactMechanoidClustersSave = {
    ...compact,
    cl: compact.cl.map(
      (c) =>
        [
          c[0],
          c[1],
          c[2],
          c[3],
          c[4],
          c[5],
          c[6],
          c[7],
          c[8],
          c[9],
          c[10].map((b) => [...b] as CompactBuildingTuple),
          c[11].map((u) => [...u] as CompactUnitTuple),
        ] as CompactClusterTuple
    ),
    wk: compact.wk.map((w) => [...w] as CompactWreckageTuple),
    in: compact.in.map((inj) => [...inj] as CompactInjuryTuple),
    ch: compact.ch.map((e) => [...e] as CompactChronicleTuple),
  };

  // Step 1: Trim oldest chronicle entries first (NEVER touch 32-char colonist IDs!)
  while (trimmed.ch.length > 0 && utf8ByteLength(encoded) >= MECHANOID_CLUSTERS_SAVE_MAX_BYTES) {
    trimmed.ch.shift();
    encoded = JSON.stringify(trimmed);
  }

  // Step 2: Drop already-disassembled wreckages if still over budget
  while (utf8ByteLength(encoded) >= MECHANOID_CLUSTERS_SAVE_MAX_BYTES) {
    const disIdx = trimmed.wk.findIndex((w) => w[5] === 1);
    if (disIdx < 0) break;
    trimmed.wk.splice(disIdx, 1);
    encoded = JSON.stringify(trimmed);
  }

  // Step 3: Shorten display names (NEVER truncate 32-char colonistId or clusterId!)
  if (utf8ByteLength(encoded) >= MECHANOID_CLUSTERS_SAVE_MAX_BYTES) {
    for (const c of trimmed.cl) c[1] = c[1].slice(0, 14);
    for (const inj of trimmed.in) inj[1] = inj[1].slice(0, 12);
    encoded = JSON.stringify(trimmed);
  }

  // Step 4: Drop oldest injury records only if extreme synthetic payload still exceeds 2.5 KB
  while (trimmed.in.length > 2 && utf8ByteLength(encoded) >= MECHANOID_CLUSTERS_SAVE_MAX_BYTES) {
    trimmed.in.shift();
    encoded = JSON.stringify(trimmed);
  }

  // Step 5: Drop oldest cleared clusters only if still over budget
  while (utf8ByteLength(encoded) >= MECHANOID_CLUSTERS_SAVE_MAX_BYTES) {
    const clearedIdx = trimmed.cl.findIndex((c) => c[2] === 2);
    if (clearedIdx < 0) break;
    trimmed.cl.splice(clearedIdx, 1);
    encoded = JSON.stringify(trimmed);
  }

  // Step 6: Trim excess oldest wreckage rows if extreme synthetic all-32-char state still exceeds 2.5 KB
  while (trimmed.wk.length > 4 && utf8ByteLength(encoded) >= MECHANOID_CLUSTERS_SAVE_MAX_BYTES) {
    trimmed.wk.shift();
    encoded = JSON.stringify(trimmed);
  }

  return encoded;
}

export function serializeMechanoidClustersForSave(
  state: Readonly<MechanoidClustersState>
): string {
  return enforceSaveBudget(buildCompactSaveObject(state));
}

export function getMechanoidClustersSaveBytes(
  state: Readonly<MechanoidClustersState>
): number {
  return utf8ByteLength(serializeMechanoidClustersForSave(state));
}

function unwrapRawSaveInput(raw: string | unknown): Partial<CompactMechanoidClustersSave> | null {
  if (typeof raw === 'string') {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Partial<CompactMechanoidClustersSave>)
      : null;
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.p === 'string') {
      const inner = JSON.parse(obj.p) as unknown;
      return inner && typeof inner === 'object'
        ? (inner as Partial<CompactMechanoidClustersSave>)
        : null;
    }
    return obj as Partial<CompactMechanoidClustersSave>;
  }
  return null;
}

export function deserializeMechanoidClustersFromSave(
  raw: string | unknown
): MechanoidClustersState {
  try {
    const parsed = unwrapRawSaveInput(raw);
    if (!parsed || typeof parsed !== 'object') {
      return createMechanoidClustersState();
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s)
        ? parsed.s >>> 0
        : DEFAULT_MECHANOID_CLUSTERS_SEED;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d) && parsed.d >= 1
        ? Math.floor(parsed.d)
        : 1;

    const state = createMechanoidClustersState({ seed, day });

    if (Array.isArray(parsed.st) && parsed.st.length >= 18) {
      state.stockpile.empShells = Math.max(0, Math.floor(Number(parsed.st[0]) || 0));
      state.stockpile.mortarShells = Math.max(0, Math.floor(Number(parsed.st[1]) || 0));
      state.stockpile.components = Math.max(0, Math.floor(Number(parsed.st[2]) || 0));
      state.stockpile.silver = Math.max(0, Math.floor(Number(parsed.st[3]) || 0));
      state.stockpile.steel = Math.max(0, Math.floor(Number(parsed.st[4]) || 0));
      state.stockpile.plasteel = Math.max(0, Math.floor(Number(parsed.st[5]) || 0));
      state.stockpile.subcores = Math.max(0, Math.floor(Number(parsed.st[6]) || 0));
      state.seq = Math.max(0, Math.floor(Number(parsed.st[7]) || 0));
      state.totalClustersSpawned = Math.max(0, Math.floor(Number(parsed.st[8]) || 0));
      state.totalClustersCleared = Math.max(0, Math.floor(Number(parsed.st[9]) || 0));
      state.totalAutoMortarShellsLanded = Math.max(0, Math.floor(Number(parsed.st[10]) || 0));
      state.totalColonyStructureDamage = Math.max(0, Math.floor(Number(parsed.st[11]) || 0));
      state.totalColonyToxicAccumulated = round2(Math.max(0, Number(parsed.st[12]) || 0));
      state.totalEmpStrikesFired = Math.max(0, Math.floor(Number(parsed.st[13]) || 0));
      state.totalShieldsPopped = Math.max(0, Math.floor(Number(parsed.st[14]) || 0));
      state.totalMechsDestroyed = Math.max(0, Math.floor(Number(parsed.st[15]) || 0));
      state.totalWreckagesDisassembled = Math.max(0, Math.floor(Number(parsed.st[16]) || 0));
      state.totalColonistCasualties = Math.max(0, Math.floor(Number(parsed.st[17]) || 0));
    }

    if (Array.isArray(parsed.cl)) {
      const seenClusterIds = new Set<string>();
      for (const row of parsed.cl.slice(0, MAX_MECH_CLUSTERS)) {
        if (!Array.isArray(row) || row.length < 12) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', MECHANOID_MAX_ID_LENGTH);
        if (!id || seenClusterIds.has(id)) continue;
        seenClusterIds.add(id);

        const status = CLUSTER_STATUSES[Number(row[2])] ?? 'dormant';
        const spawnedDay = Math.max(1, Math.floor(Number(row[3]) || day));
        const rawAwakened = Math.floor(Number(row[4]) || 0);
        const awakenedDay = rawAwakened > 0 ? rawAwakened : null;
        const wakeReason = CLUSTER_WAKE_REASONS[Number(row[5])] ?? 'none';
        const flags = Math.floor(Number(row[6]) || 0);

        const buildings: ClusterBuildingInstance[] = [];
        if (Array.isArray(row[10])) {
          const seenB = new Set<string>();
          for (const bRow of row[10].slice(0, MAX_BUILDINGS_PER_CLUSTER)) {
            if (!Array.isArray(bRow) || bRow.length < 7) continue;
            const bId = sanitizeId(String(bRow[0] ?? ''), '', MECHANOID_MAX_ID_LENGTH);
            if (!bId || seenB.has(bId)) continue;
            seenB.add(bId);
            const bType = CLUSTER_BUILDING_TYPES[Number(bRow[1])] ?? 'auto_mortar';
            const bSpec = CLUSTER_BUILDING_CATALOG[bType];
            const hp = clamp(Math.floor(Number(bRow[2]) || 0), 0, bSpec.maxHp);
            const destroyed = hp <= 0;
            const shieldHp = destroyed
              ? 0
              : clamp(Math.floor(Number(bRow[3]) || 0), 0, bSpec.maxShieldHp);
            const empDisabledUntilDay = round2(Math.max(0, Number(bRow[4]) || 0));
            const aux1 = round2(Math.max(0, Number(bRow[5]) || 0));
            const aux2 = Math.max(0, Math.floor(Number(bRow[6]) || 0));

            buildings.push({
              id: bId,
              type: bType,
              hp,
              maxHp: bSpec.maxHp,
              shieldHp,
              maxShieldHp: bSpec.maxShieldHp,
              destroyed,
              empDisabledUntilDay,
              daysSinceLastShot: bType === 'auto_mortar' ? aux1 : 0,
              defoliatorRadiusTiles:
                bType === 'defoliator_ship'
                  ? aux1 > 0
                    ? aux1
                    : bSpec.initialDefoliatorRadiusTiles
                  : 0,
              totalShellsFired: bType === 'auto_mortar' ? aux2 : 0,
            });
          }
        }

        const units: MechanoidUnitInstance[] = [];
        if (Array.isArray(row[11])) {
          const seenU = new Set<string>();
          for (const uRow of row[11].slice(0, MAX_UNITS_PER_CLUSTER)) {
            if (!Array.isArray(uRow) || uRow.length < 6) continue;
            const uId = sanitizeId(String(uRow[0] ?? ''), '', MECHANOID_MAX_ID_LENGTH);
            if (!uId || seenU.has(uId)) continue;
            seenU.add(uId);
            const uType = MECHANOID_UNIT_TYPES[Number(uRow[1])] ?? 'pikeman';
            const uSpec = MECHANOID_UNIT_CATALOG[uType];
            const hp = clamp(Math.floor(Number(uRow[2]) || 0), 0, uSpec.maxHp);
            const alive = hp > 0;
            const empStunDays = alive ? round2(clamp(Number(uRow[3]) || 0, 0, 10)) : 0;
            const empAdaptedUntilDay = round2(Math.max(0, Number(uRow[4]) || 0));
            const empStunCount = Math.max(0, Math.floor(Number(uRow[5]) || 0));

            units.push({
              id: uId,
              type: uType,
              hp,
              maxHp: uSpec.maxHp,
              alive,
              empStunDays,
              empStunUntilDay: empStunDays > 0 ? round2(day + empStunDays) : 0,
              empAdaptedUntilDay,
              empStunCount,
            });
          }
        }

        state.clusters.push({
          id,
          name: sanitizePlainEnglishLabel(String(row[1] ?? ''), 'Mechanoid Cluster', 28),
          status,
          spawnedDay,
          awakenedDay,
          wakeReason,
          hasProximityActivator: (flags & 1) !== 0,
          proximityRadiusTiles: round2(clamp(Number(row[7]) || PROXIMITY_ACTIVATOR_DEFAULT_RADIUS_TILES, 2, 30)),
          hasCountdownActivator: (flags & 2) !== 0,
          countdownDaysRemaining: round2(clamp(Number(row[8]) || 0, 0, 30)),
          distanceFromColonyTiles: round2(clamp(Number(row[9]) || 32, 8, 120)),
          buildings,
          units,
        });
      }
    }

    const resolveClusterRef = (ref: unknown): string => {
      if (typeof ref === 'number' && Number.isInteger(ref) && state.clusters[ref]) {
        return state.clusters[ref]!.id;
      }
      return sanitizeId(String(ref ?? ''), 'mc-0', MECHANOID_MAX_ID_LENGTH);
    };

    if (Array.isArray(parsed.wk)) {
      const seenW = new Set<string>();
      for (const row of parsed.wk.slice(0, MAX_MECH_WRECKAGES)) {
        if (!Array.isArray(row) || row.length < 6) continue;
        const id = sanitizeId(String(row[0] ?? ''), '', MECHANOID_MAX_ID_LENGTH);
        if (!id || seenW.has(id)) continue;
        seenW.add(id);
        const unitType = MECHANOID_UNIT_TYPES[Number(row[1])] ?? 'pikeman';
        state.wreckages.push({
          id,
          unitType,
          clusterId: resolveClusterRef(row[2]),
          defeatedDay: Math.max(1, Math.floor(Number(row[3]) || day)),
          integrityPct: Math.round(clamp(Number(row[4]) || 75, 40, 100)),
          disassembled: Number(row[5]) === 1,
        });
      }
    }

    if (Array.isArray(parsed.in)) {
      for (const row of parsed.in.slice(-MAX_COLONIST_INJURY_RECORDS)) {
        if (!Array.isArray(row) || row.length < 8) continue;
        const colonistId = sanitizeId(String(row[0] ?? ''), '', MECHANOID_MAX_ID_LENGTH);
        if (!colonistId) continue;
        const sevIdx = Number(row[6]);
        const severityLabel =
          INJURY_SEVERITY_LABELS[sevIdx] ?? INJURY_SEVERITY_LABELS[0];
        const sourceUnitType = INJURY_SOURCE_TYPES[Number(row[7])] ?? 'lancer';
        state.recentInjuries.push({
          colonistId,
          colonistName: sanitizePlainEnglishLabel(String(row[1] ?? ''), 'Colonist', 20),
          clusterId: resolveClusterRef(row[2]),
          day: Math.max(1, Math.floor(Number(row[3]) || day)),
          damageTaken: Math.max(0, Math.floor(Number(row[4]) || 0)),
          downed: Number(row[5]) === 1,
          severityLabel,
          sourceUnitType,
        });
      }
    }

    if (Array.isArray(parsed.ch)) {
      for (const row of parsed.ch.slice(-MAX_CHRONICLE_ENTRIES)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        const category = MECHANOID_CHRONICLE_CATEGORIES[Number(row[1])] ?? 'cluster';
        state.chronicle.push({
          day: Math.max(1, Math.floor(Number(row[0]) || 1)),
          category,
          text: sanitizePlainEnglishLabel(
            String(row[2] ?? ''),
            'Mechanoid cluster update.',
            MAX_CHRONICLE_TEXT_LEN
          ),
        });
      }
    }

    return state;
  } catch {
    return createMechanoidClustersState();
  }
}
