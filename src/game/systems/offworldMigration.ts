// ============================================================================
// Wave 49 Track 3 — Frontier Daughter Colonies & Off-World Planet Migration Core
//
// Pure, 100% deterministic (zero non-seeded RNG, zero runtime-bridge imports),
// compact-save (< 2.5 KB JSON) simulation core for:
//   Part A — Frontier Outposts & Specialized Daughter Colonies (Max 3 Active)
//     1. Deep-Vein Mining Outpost (Steel & Stone tribute every 4 days)
//     2. River-Valley Breadbasket (Raw Food & Cloth tribute every 4 days)
//     3. Xeno-Research Outpost (Research Points, Components & Alien Signal intel every 5 days)
//   Part B — Off-World Planet Migration (Exoplanet Ascension)
//     1. Verdant Gaia-IV (agrarian paradise, rich soil, wild frontier beasts)
//     2. Crystalline Forge-IX (volcanic mineral mesa, abundant steel/stone/geothermal)
//     3. Archon Prime (ancient alien ruins; requires Xeno-Drive Gravship or decoded Alien Tech)
//     4. Crimson Frontier (extreme high-risk veteran world; highest legacy prestige)
//   Part C — Plain-English Chronicle, AI Mind Digest & Lossless Compact Save (< 2.5 KB)
//
// Core Guarantees:
//   - Day >= 12 lock on Daughter Colony founding + >= 1 adult founder + strict atomic supply debit
//   - Zero freebies & zero arbitrage: founding/upgrade costs strictly exceed short-term tribute
//   - Real frontier raids on Daughter Colonies with honest scaling (zero enemy nerfs) and
//     paid defense reinforcement or proactive garrison readiness
//   - Strict Starship / Xeno-Drive Gravship + Chemfuel & Meals + Manifest launch validation
//   - Permanent Multi-Generation Interstellar Legacy Archive + NewWorldSeedManifest carryover
// ============================================================================

export const OFFWORLD_MIGRATION_SAVE_VERSION = 1;
export const OFFWORLD_MIGRATION_MAX_SAVE_BYTES = 2560;
export const MIN_DAUGHTER_COLONY_FOUND_DAY = 12;
export const MAX_ACTIVE_DAUGHTER_COLONIES = 3;
export const MAX_DAUGHTER_COLONY_TIER = 3;
export const MAX_LEGACY_WORLD_ARCHIVES = 6;
export const MAX_OFFWORLD_CHRONICLE_ENTRIES = 8;

export const MAX_CARRYOVER_FOUNDERS = 6;
export const MAX_CARRYOVER_ANDROIDS = 6;
export const MAX_CARRYOVER_BOOKS = 8;
export const MAX_CARRYOVER_BLUEPRINTS = 14;

export const DEFAULT_HOME_PLANET_NAME = 'RimFront Prime';
export const DEFAULT_MODULAR_SHIP_BEAMS = 2;
export const DEFAULT_MODULAR_SHIP_ENGINES = 2;
export const DEFAULT_MODULAR_SHIP_AI_CORES = 1;

export type OffworldResourceKey =
  | 'wood'
  | 'steel'
  | 'stone'
  | 'raw_food'
  | 'meal'
  | 'cloth'
  | 'silver'
  | 'component'
  | 'chemfuel';

export const OFFWORLD_RESOURCE_KEYS: readonly OffworldResourceKey[] = [
  'wood',
  'steel',
  'stone',
  'raw_food',
  'meal',
  'cloth',
  'silver',
  'component',
  'chemfuel',
] as const;

export const OFFWORLD_RESOURCE_LABELS: Readonly<Record<OffworldResourceKey, string>> = Object.freeze({
  wood: 'Wood',
  steel: 'Steel',
  stone: 'Stone',
  raw_food: 'Raw Food',
  meal: 'Meals',
  cloth: 'Cloth',
  silver: 'Silver',
  component: 'Components',
  chemfuel: 'Chemfuel',
});

export const OFFWORLD_RESOURCE_REFERENCE_VALUES: Readonly<Record<OffworldResourceKey, number>> =
  Object.freeze({
    wood: 2,
    stone: 2,
    steel: 5,
    raw_food: 3,
    meal: 8,
    cloth: 4,
    silver: 1,
    component: 35,
    chemfuel: 12,
  });

export const RESEARCH_POINT_REFERENCE_VALUE = 1;
export const ALIEN_SIGNAL_INTEL_REFERENCE_VALUE = 15;

export interface ColonySupplyPool {
  wood: number;
  steel: number;
  stone: number;
  raw_food: number;
  meal: number;
  silver: number;
  cloth?: number;
  component?: number;
  chemfuel?: number;
}

export type SupplyCostManifest = Partial<Record<OffworldResourceKey, number>>;

export function createColonySupplyPool(
  overrides: Partial<Record<OffworldResourceKey, number>> = {}
): Required<ColonySupplyPool> {
  return {
    wood: Math.max(0, Math.floor(overrides.wood ?? 0)),
    steel: Math.max(0, Math.floor(overrides.steel ?? 0)),
    stone: Math.max(0, Math.floor(overrides.stone ?? 0)),
    raw_food: Math.max(0, Math.floor(overrides.raw_food ?? 0)),
    meal: Math.max(0, Math.floor(overrides.meal ?? 0)),
    cloth: Math.max(0, Math.floor(overrides.cloth ?? 0)),
    silver: Math.max(0, Math.floor(overrides.silver ?? 0)),
    component: Math.max(0, Math.floor(overrides.component ?? 0)),
    chemfuel: Math.max(0, Math.floor(overrides.chemfuel ?? 0)),
  };
}

export type DaughterColonySpecialization =
  | 'mining_outpost'
  | 'agrarian_breadbasket'
  | 'xeno_research_citadel';

export const DAUGHTER_COLONY_SPECIALIZATIONS: readonly DaughterColonySpecialization[] = [
  'mining_outpost',
  'agrarian_breadbasket',
  'xeno_research_citadel',
] as const;

export type DaughterColonyTier = 1 | 2 | 3;

export type DaughterColonyStatus = 'active' | 'under_raid' | 'damaged';

export interface DaughterColonyTributeYield {
  readonly resources: Readonly<SupplyCostManifest>;
  readonly researchPoints: number;
  readonly alienSignalIntel: number;
}

export interface DaughterColonySpec {
  readonly id: DaughterColonySpecialization;
  readonly name: string;
  readonly shortLabel: string;
  readonly summary: string;
  readonly tributeIntervalDays: number;
  readonly foundingCost: Readonly<SupplyCostManifest>;
  readonly upgradeCosts: Readonly<Record<2 | 3, Readonly<SupplyCostManifest>>>;
  readonly tributeByTier: Readonly<Record<DaughterColonyTier, DaughterColonyTributeYield>>;
  readonly defaultColonyNames: readonly string[];
  readonly defaultRegionNames: readonly string[];
}

export const DAUGHTER_COLONY_CATALOG: Readonly<
  Record<DaughterColonySpecialization, DaughterColonySpec>
> = Object.freeze({
  mining_outpost: {
    id: 'mining_outpost',
    name: 'Deep-Vein Mining Outpost',
    shortLabel: 'Mining Outpost',
    summary:
      'Quarried mountain frontier post shipping refined Steel and Stone back to the mother colony every 4 days.',
    tributeIntervalDays: 4,
    foundingCost: Object.freeze({
      wood: 140,
      steel: 90,
      meal: 24,
      silver: 180,
    }),
    upgradeCosts: Object.freeze({
      2: Object.freeze({
        wood: 110,
        steel: 85,
        meal: 18,
        silver: 220,
      }),
      3: Object.freeze({
        wood: 140,
        steel: 120,
        meal: 24,
        silver: 320,
        component: 4,
      }),
    }),
    tributeByTier: Object.freeze({
      1: Object.freeze({
        resources: Object.freeze({ steel: 14, stone: 18 }),
        researchPoints: 0,
        alienSignalIntel: 0,
      }),
      2: Object.freeze({
        resources: Object.freeze({ steel: 22, stone: 28 }),
        researchPoints: 0,
        alienSignalIntel: 0,
      }),
      3: Object.freeze({
        resources: Object.freeze({ steel: 32, stone: 40 }),
        researchPoints: 0,
        alienSignalIntel: 0,
      }),
    }),
    defaultColonyNames: Object.freeze(['Ironcrag Hold', 'Basalt Shaft', 'Cinder Ridge']),
    defaultRegionNames: Object.freeze(['Granite Escarpment', 'Red Vein Basin', 'Anvil Gorge']),
  },
  agrarian_breadbasket: {
    id: 'agrarian_breadbasket',
    name: 'River-Valley Breadbasket',
    shortLabel: 'Agrarian Breadbasket',
    summary:
      'Fertile riverbend farmstead sending surplus Raw Food and woven Cloth shipments every 4 days.',
    tributeIntervalDays: 4,
    foundingCost: Object.freeze({
      wood: 160,
      steel: 65,
      meal: 28,
      silver: 160,
    }),
    upgradeCosts: Object.freeze({
      2: Object.freeze({
        wood: 130,
        steel: 60,
        meal: 20,
        silver: 200,
      }),
      3: Object.freeze({
        wood: 160,
        steel: 85,
        meal: 26,
        silver: 290,
        component: 3,
      }),
    }),
    tributeByTier: Object.freeze({
      1: Object.freeze({
        resources: Object.freeze({ raw_food: 22, cloth: 10 }),
        researchPoints: 0,
        alienSignalIntel: 0,
      }),
      2: Object.freeze({
        resources: Object.freeze({ raw_food: 34, cloth: 16 }),
        researchPoints: 0,
        alienSignalIntel: 0,
      }),
      3: Object.freeze({
        resources: Object.freeze({ raw_food: 48, cloth: 22 }),
        researchPoints: 0,
        alienSignalIntel: 0,
      }),
    }),
    defaultColonyNames: Object.freeze(['Greenbrook Vale', 'Sunmeadow Reach', 'Golden Furrow']),
    defaultRegionNames: Object.freeze(['Silt River Delta', 'Amber Floodplain', 'Clover Terrace']),
  },
  xeno_research_citadel: {
    id: 'xeno_research_citadel',
    name: 'Xeno-Research Outpost',
    shortLabel: 'Xeno-Research Outpost',
    summary:
      'Deep-frontier listening citadel transmitting Research Points, salvaged Components, and Alien Signal intel every 5 days.',
    tributeIntervalDays: 5,
    foundingCost: Object.freeze({
      wood: 130,
      steel: 110,
      meal: 26,
      silver: 240,
    }),
    upgradeCosts: Object.freeze({
      2: Object.freeze({
        wood: 110,
        steel: 100,
        meal: 20,
        silver: 280,
        component: 3,
      }),
      3: Object.freeze({
        wood: 140,
        steel: 140,
        meal: 28,
        silver: 380,
        component: 6,
      }),
    }),
    tributeByTier: Object.freeze({
      1: Object.freeze({
        resources: Object.freeze({ component: 2 }),
        researchPoints: 35,
        alienSignalIntel: 1,
      }),
      2: Object.freeze({
        resources: Object.freeze({ component: 3 }),
        researchPoints: 55,
        alienSignalIntel: 2,
      }),
      3: Object.freeze({
        resources: Object.freeze({ component: 5 }),
        researchPoints: 80,
        alienSignalIntel: 3,
      }),
    }),
    defaultColonyNames: Object.freeze(['Signal Spire', 'Aether Observatory', 'Monolith Watch']),
    defaultRegionNames: Object.freeze(['Glass Crater Rim', 'Whispering Plateau', 'Obsidian Caldera']),
  },
});

export type ExoplanetId =
  | 'verdant_gaia'
  | 'crystalline_forge'
  | 'archon_relic_world'
  | 'crimson_frontier';

export const EXOPLANET_IDS: readonly ExoplanetId[] = [
  'verdant_gaia',
  'crystalline_forge',
  'archon_relic_world',
  'crimson_frontier',
] as const;

export type RecommendedExoplanetBiome = 'temperate' | 'desert' | 'tundra';

export interface ExoplanetWorldModifiers {
  readonly richSoilMultiplier: number;
  readonly mineralMultiplier: number;
  readonly geothermalBonus: number;
  readonly wildlifeDensity: number;
  readonly threatScale: number;
  readonly alienRuinDensity: number;
}

export interface ExoplanetSpec {
  readonly id: ExoplanetId;
  readonly name: string;
  readonly tagline: string;
  readonly description: string;
  readonly recommendedBiome: RecommendedExoplanetBiome;
  readonly threatRating: 1 | 2 | 3 | 4 | 5;
  readonly requiresAlienTech: boolean;
  readonly launchCost: Readonly<{ chemfuel: number; meal: number }>;
  readonly legacyPrestige: number;
  readonly worldModifiers: Readonly<ExoplanetWorldModifiers>;
}

export const EXOPLANET_CATALOG: Readonly<Record<ExoplanetId, ExoplanetSpec>> = Object.freeze({
  verdant_gaia: {
    id: 'verdant_gaia',
    name: 'Verdant Gaia-IV',
    tagline: 'Lush agrarian paradise teeming with rich soil and wild frontier beasts',
    description:
      'A temperate garden world draped in deep river valleys and fertile loam, patrolled by territorial apex wildlife.',
    recommendedBiome: 'temperate',
    threatRating: 2,
    requiresAlienTech: false,
    launchCost: Object.freeze({ chemfuel: 160, meal: 45 }),
    legacyPrestige: 120,
    worldModifiers: Object.freeze({
      richSoilMultiplier: 1.35,
      mineralMultiplier: 1.0,
      geothermalBonus: 0,
      wildlifeDensity: 1.45,
      threatScale: 1.05,
      alienRuinDensity: 0.25,
    }),
  },
  crystalline_forge: {
    id: 'crystalline_forge',
    name: 'Crystalline Forge-IX',
    tagline: 'Mineral-rich volcanic mesa brimming with steel veins, stone, and geothermal vents',
    description:
      'Sun-baked basalt mesas laced with surface steel seams and pressurized geothermal fissures built for heavy industry.',
    recommendedBiome: 'desert',
    threatRating: 3,
    requiresAlienTech: false,
    launchCost: Object.freeze({ chemfuel: 210, meal: 55 }),
    legacyPrestige: 165,
    worldModifiers: Object.freeze({
      richSoilMultiplier: 0.85,
      mineralMultiplier: 1.45,
      geothermalBonus: 3,
      wildlifeDensity: 0.8,
      threatScale: 1.15,
      alienRuinDensity: 0.35,
    }),
  },
  archon_relic_world: {
    id: 'archon_relic_world',
    name: 'Archon Prime',
    tagline: 'Ancient alien relic world charted only through Xeno-Drive Gravships or decoded Alien Tech',
    description:
      'A mist-shrouded vault planet ringed by dormant phase monoliths and dense xeno-tech ruins.',
    recommendedBiome: 'temperate',
    threatRating: 4,
    requiresAlienTech: true,
    launchCost: Object.freeze({ chemfuel: 260, meal: 60 }),
    legacyPrestige: 240,
    worldModifiers: Object.freeze({
      richSoilMultiplier: 1.05,
      mineralMultiplier: 1.2,
      geothermalBonus: 2,
      wildlifeDensity: 0.9,
      threatScale: 1.35,
      alienRuinDensity: 1.8,
    }),
  },
  crimson_frontier: {
    id: 'crimson_frontier',
    name: 'Crimson Frontier',
    tagline: 'Extreme high-risk veteran world offering the highest interstellar legacy prestige',
    description:
      'A razor-cold border world scarred by orbital storms and ruthless warlord clans; only seasoned dynasties endure here.',
    recommendedBiome: 'tundra',
    threatRating: 5,
    requiresAlienTech: false,
    launchCost: Object.freeze({ chemfuel: 300, meal: 75 }),
    legacyPrestige: 320,
    worldModifiers: Object.freeze({
      richSoilMultiplier: 0.7,
      mineralMultiplier: 1.3,
      geothermalBonus: 1,
      wildlifeDensity: 1.1,
      threatScale: 1.65,
      alienRuinDensity: 0.6,
    }),
  },
});

export type CivilizationEraLabel = 'primitive' | 'industrial' | 'spacer' | 'alien';

export type LaunchVesselMode =
  | 'none'
  | 'modular_starship'
  | 'xeno_drive_gravship'
  | 'dual_fleet';

export type OffworldChronicleKind =
  | 'colony_founded'
  | 'colony_upgraded'
  | 'tribute_delivered'
  | 'frontier_raid'
  | 'defense_reinforced'
  | 'raid_breach'
  | 'planet_migration';

export interface OffworldChronicleEntry {
  day: number;
  kind: OffworldChronicleKind;
  text: string;
}

export interface DaughterFounderInput {
  id: string;
  name: string;
  isAdult: boolean;
  role?: string;
}

export interface DaughterColonyFounderRecord {
  id: string;
  name: string;
}

export interface DaughterColonyRaidIncident {
  id: string;
  startedDay: number;
  deadlineDay: number;
  raiderFaction: string;
  threatStrength: number;
  reinforceCost: SupplyCostManifest;
}

export interface DaughterColonyRecord {
  id: string;
  name: string;
  regionName: string;
  specialization: DaughterColonySpecialization;
  tier: DaughterColonyTier;
  status: DaughterColonyStatus;
  foundedDay: number;
  ageDays: number;
  growthProgress: number; // 0..100 toward next expansion milestone
  population: number;
  garrisonStrength: number; // 10..100
  integrity: number; // 0..100
  daysUntilNextTribute: number;
  totalTributeShipments: number;
  lastRaidDay: number;
  raidsRepelled: number;
  founders: DaughterColonyFounderRecord[];
  activeRaid: DaughterColonyRaidIncident | null;
}

export interface InterstellarLegacyRecord {
  worldNumber: number;
  colonyName: string;
  originPlanetName: string;
  destinationExoplanetId: ExoplanetId;
  destinationPlanetName: string;
  launchDay: number;
  eraReached: CivilizationEraLabel;
  vesselMode: Exclude<LaunchVesselMode, 'none'>;
  foundingDynastyName: string;
  departedFounderNames: string[];
  androidCount: number;
  knowledgeBookCount: number;
  alienBlueprintsCarried: string[];
  alliedDaughterColoniesLeftBehind: number;
  alliedPartnerNames: string[];
  legacyPrestigeAwarded: number;
}

export interface OffworldMigrationState {
  seed: number;
  day: number;
  worldNumber: number;
  currentPlanetName: string;
  currentExoplanetId: ExoplanetId | null;
  totalMigrationsCompleted: number;
  totalLegacyPrestige: number;
  alliedStarFederationPartners: number;
  accumulatedResearchPoints: number;
  accumulatedAlienSignalIntel: number;
  nextColonySeq: number;
  nextRaidSeq: number;
  lastLaunchDay: number;
  chartedExoplanets: ExoplanetId[];
  daughterColonies: DaughterColonyRecord[];
  legacyArchive: InterstellarLegacyRecord[];
  chronicle: OffworldChronicleEntry[];
}

export interface FoundDaughterColonyOptions {
  day: number;
  specialization: DaughterColonySpecialization;
  colonyName?: string;
  regionName?: string;
  founders: readonly DaughterFounderInput[];
  supplies: ColonySupplyPool;
}

export interface FoundDaughterColonyResult {
  ok: boolean;
  colony: DaughterColonyRecord | null;
  costPaid: SupplyCostManifest;
  missingSupplies: SupplyCostManifest;
  reason: string;
}

export interface UpgradeDaughterColonyOptions {
  day: number;
  supplies: ColonySupplyPool;
}

export interface UpgradeDaughterColonyResult {
  ok: boolean;
  colony: DaughterColonyRecord | null;
  previousTier: DaughterColonyTier | null;
  newTier: DaughterColonyTier | null;
  costPaid: SupplyCostManifest;
  missingSupplies: SupplyCostManifest;
  reason: string;
}

export interface ReinforceDaughterColonyOptions {
  day: number;
  supplies: ColonySupplyPool;
}

export interface ReinforceDaughterColonyResult {
  ok: boolean;
  colony: DaughterColonyRecord | null;
  repelledActiveRaid: boolean;
  costPaid: SupplyCostManifest;
  missingSupplies: SupplyCostManifest;
  newGarrisonStrength: number;
  newIntegrity: number;
  reason: string;
}

export interface TributeDeliveryRecord {
  day: number;
  colonyId: string;
  colonyName: string;
  specialization: DaughterColonySpecialization;
  tier: DaughterColonyTier;
  resources: SupplyCostManifest;
  researchPoints: number;
  alienSignalIntel: number;
  silverValue: number;
}

export interface DailyRaidEventRecord {
  day: number;
  colonyId: string;
  colonyName: string;
  raiderFaction: string;
  threatStrength: number;
  outcome: 'alert_raised' | 'garrison_held' | 'raid_breach';
  summary: string;
}

export interface StepOffworldMigrationDailyOptions {
  day: number;
  supplies?: ColonySupplyPool;
  forceRaidColonyId?: string;
}

export interface StepOffworldMigrationDailyResult {
  day: number;
  tributeDeliveries: TributeDeliveryRecord[];
  raidEvents: DailyRaidEventRecord[];
  totalResearchYield: number;
  totalAlienSignalIntel: number;
  activeColonyCount: number;
  activeRaidCount: number;
}

export interface ModularStarshipStatus {
  hasReactor: boolean;
  connectedBeams: number;
  requiredBeams?: number;
  connectedEngines: number;
  requiredEngines?: number;
  connectedAiCores: number;
  requiredAiCores?: number;
  connectedCaskets: number;
  requiredCaskets?: number;
  hullComplete?: boolean;
}

export interface AlienTechLaunchContext {
  xenoDriveGravshipBuilt: number;
  decodedAlienBlueprints: readonly string[];
  ascendedAndroidCount?: number;
}

export interface OffworldFounderManifestEntry {
  id: string;
  name: string;
  dynastyRole?: string;
  generation?: number;
  specialty?: string;
}

export interface OffworldAndroidManifestEntry {
  id: string;
  name: string;
  chassisTier?: string;
}

export interface OffworldKnowledgeBookEntry {
  id: string;
  title: string;
  doctrineId: string;
}

export interface OffworldLaunchManifest {
  founders: readonly OffworldFounderManifestEntry[];
  androids: readonly OffworldAndroidManifestEntry[];
  knowledgeBooks: readonly OffworldKnowledgeBookEntry[];
  decodedAlienBlueprints: readonly string[];
}

export interface EvaluateOffworldLaunchOptions {
  exoplanetId: ExoplanetId;
  starship: ModularStarshipStatus | null;
  alienTech: AlienTechLaunchContext | null;
  supplies: ColonySupplyPool;
  manifest: OffworldLaunchManifest;
}

export interface OffworldLaunchReadiness {
  ready: boolean;
  exoplanetId: ExoplanetId;
  exoplanetName: string;
  vesselMode: LaunchVesselMode;
  modularStarshipReady: boolean;
  xenoDriveGravshipReady: boolean;
  alienTechGateMet: boolean;
  fuelReady: boolean;
  manifestReady: boolean;
  requiredCost: { chemfuel: number; meal: number };
  missingSupplies: SupplyCostManifest;
  blockers: string[];
  summary: string;
}

export interface ExecuteOffworldMigrationOptions extends EvaluateOffworldLaunchOptions {
  day: number;
  colonyName: string;
  dynastyName?: string;
  eraReached: CivilizationEraLabel;
}

export interface NewWorldSeedManifest {
  worldNumber: number;
  seed: number;
  exoplanetId: ExoplanetId;
  exoplanetName: string;
  recommendedBiome: RecommendedExoplanetBiome;
  startingDay: 1;
  originColonyName: string;
  originWorldNumber: number;
  vesselMode: Exclude<LaunchVesselMode, 'none'>;
  dynastyName: string;
  heirloomFounders: OffworldFounderManifestEntry[];
  xenoAndroids: OffworldAndroidManifestEntry[];
  knowledgeBooks: OffworldKnowledgeBookEntry[];
  decodedAlienBlueprints: string[];
  alliedStarFederationPartners: number;
  worldModifiers: ExoplanetWorldModifiers;
  legacyPrestigeTotal: number;
  chronicleHeadline: string;
}

export interface ExecuteOffworldMigrationResult {
  ok: boolean;
  readiness: OffworldLaunchReadiness;
  costPaid: { chemfuel: number; meal: number };
  legacyRecord: InterstellarLegacyRecord | null;
  seedManifest: NewWorldSeedManifest | null;
  reason: string;
}

export interface OffworldMigrationSummary {
  worldNumber: number;
  currentPlanetName: string;
  activeDaughterColonies: number;
  maxDaughterColonies: number;
  activeFrontierRaids: number;
  totalTributeShipments: number;
  accumulatedResearchPoints: number;
  accumulatedAlienSignalIntel: number;
  totalMigrationsCompleted: number;
  alliedStarFederationPartners: number;
  totalLegacyPrestige: number;
  chartedExoplanetsCount: number;
}

// ── DETERMINISTIC HASHING & SANITIZATION HELPERS ─────────────────────────────

const RIVAL_FRONTIER_FACTIONS: readonly string[] = [
  'Ash-Corsair Raiders',
  'Iron-Fist Marauders',
  'Red Dune Outlaws',
  'Shatter-Vane Warband',
  'Black-Spike Syndicate',
] as const;

const KNOWN_ALIEN_BLUEPRINT_IDS: readonly string[] = [
  'phase_lance_rifle',
  'singularity_arc_cannon',
  'plasma_edge_glaive',
  'adaptive_phase_exo_armor',
  'xeno_android_chassis',
  'anti_grav_skimmer',
  'phase_gate_teleporter',
  'xeno_drive_gravship',
  'holographic_dream_dome',
  'zero_g_arena',
  'empathic_resonance_spire',
  'zero_point_generator',
  'bio_alloy_wall',
  'molecular_synth_kitchen',
] as const;

const KNOWN_ALIEN_BLUEPRINT_LABELS: Readonly<Record<string, string>> = Object.freeze({
  phase_lance_rifle: 'Phase-Lance Rifle',
  singularity_arc_cannon: 'Singularity Arc Cannon',
  plasma_edge_glaive: 'Plasma-Edge Glaive',
  adaptive_phase_exo_armor: 'Adaptive Phase Exo-Armor',
  xeno_android_chassis: 'Xeno-Android Chassis',
  anti_grav_skimmer: 'Anti-Grav Skimmer',
  phase_gate_teleporter: 'Phase-Gate Teleporter',
  xeno_drive_gravship: 'Xeno-Drive Gravship',
  holographic_dream_dome: 'Holographic Dream Dome',
  zero_g_arena: 'Zero-G Arena',
  empathic_resonance_spire: 'Empathic Resonance Spire',
  zero_point_generator: 'Zero-Point Generator',
  bio_alloy_wall: 'Bio-Alloy Wall',
  molecular_synth_kitchen: 'Molecular Synth-Kitchen',
});

const ERA_DISPLAY_LABELS: Readonly<Record<CivilizationEraLabel, string>> = Object.freeze({
  primitive: 'Primitive Era',
  industrial: 'Industrial Era',
  spacer: 'Spacer Era',
  alien: 'Alien Ascension Era',
});

const VESSEL_DISPLAY_LABELS: Readonly<Record<LaunchVesselMode, string>> = Object.freeze({
  none: 'No Interstellar Vessel',
  modular_starship: 'Modular Starship',
  xeno_drive_gravship: 'Xeno-Drive Gravship',
  dual_fleet: 'Modular Starship and Xeno-Drive Gravship Fleet',
});

function hash32(seed: number, ...parts: readonly (number | string)[]): number {
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (const part of parts) {
    if (typeof part === 'number') {
      const n = Math.floor(part) | 0;
      h ^= n & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      h ^= (n >>> 8) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      h ^= (n >>> 16) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      h ^= (n >>> 24) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    } else {
      for (let i = 0; i < part.length; i += 1) {
        h ^= part.charCodeAt(i) & 0xff;
        h = Math.imul(h, 0x01000193) >>> 0;
      }
      h ^= 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function hashUnit(seed: number, ...parts: readonly (number | string)[]): number {
  return hash32(seed, ...parts) / 0x100000000;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function sanitizePlainText(input: string, fallback: string, maxLen: number): string {
  const cleaned = input
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen).trim() || fallback;
}

function sanitizeIdentifier(input: string, fallback: string, maxLen = 24): string {
  const cleaned = input.trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function formatPlainAlienBlueprintName(blueprintId: string): string {
  if (KNOWN_ALIEN_BLUEPRINT_LABELS[blueprintId]) {
    return KNOWN_ALIEN_BLUEPRINT_LABELS[blueprintId];
  }
  return blueprintId
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((token) => token.charAt(0).toUpperCase() + token.slice(1).toLowerCase())
    .join(' ');
}

function pushChronicle(
  state: OffworldMigrationState,
  day: number,
  kind: OffworldChronicleKind,
  text: string
): void {
  const plain = sanitizePlainText(text, 'Frontier event recorded.', 110);
  state.chronicle.push({
    day: Math.max(1, Math.floor(day)),
    kind,
    text: plain,
  });
  if (state.chronicle.length > MAX_OFFWORLD_CHRONICLE_ENTRIES) {
    state.chronicle.splice(0, state.chronicle.length - MAX_OFFWORLD_CHRONICLE_ENTRIES);
  }
}

function getPoolAmount(pool: Readonly<ColonySupplyPool>, key: OffworldResourceKey): number {
  const raw = pool[key];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.floor(raw));
}

function checkSupplyShortfall(
  pool: Readonly<ColonySupplyPool>,
  cost: Readonly<SupplyCostManifest>
): SupplyCostManifest {
  const missing: SupplyCostManifest = {};
  for (const key of OFFWORLD_RESOURCE_KEYS) {
    const req = Math.max(0, Math.floor(cost[key] ?? 0));
    if (req <= 0) continue;
    const avail = getPoolAmount(pool, key);
    if (avail < req) {
      missing[key] = req - avail;
    }
  }
  return missing;
}

function hasAnyMissingSupply(missing: Readonly<SupplyCostManifest>): boolean {
  for (const key of OFFWORLD_RESOURCE_KEYS) {
    if ((missing[key] ?? 0) > 0) return true;
  }
  return false;
}

function debitSuppliesAtomic(
  pool: ColonySupplyPool,
  cost: Readonly<SupplyCostManifest>
): SupplyCostManifest {
  const paid: SupplyCostManifest = {};
  for (const key of OFFWORLD_RESOURCE_KEYS) {
    const req = Math.max(0, Math.floor(cost[key] ?? 0));
    if (req <= 0) continue;
    const current = getPoolAmount(pool, key);
    pool[key] = current - req;
    paid[key] = req;
  }
  return paid;
}

function creditSupplies(
  pool: ColonySupplyPool,
  grant: Readonly<SupplyCostManifest>
): void {
  for (const key of OFFWORLD_RESOURCE_KEYS) {
    const qty = Math.max(0, Math.floor(grant[key] ?? 0));
    if (qty <= 0) continue;
    pool[key] = getPoolAmount(pool, key) + qty;
  }
}

function formatSupplyManifestPlain(manifest: Readonly<SupplyCostManifest>): string {
  const parts: string[] = [];
  for (const key of OFFWORLD_RESOURCE_KEYS) {
    const qty = Math.max(0, Math.floor(manifest[key] ?? 0));
    if (qty > 0) {
      parts.push(`${qty} ${OFFWORLD_RESOURCE_LABELS[key]}`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'no supplies';
}

export function computeSupplySilverValue(manifest: Readonly<SupplyCostManifest>): number {
  let total = 0;
  for (const key of OFFWORLD_RESOURCE_KEYS) {
    const qty = Math.max(0, Math.floor(manifest[key] ?? 0));
    if (qty > 0) {
      total += qty * OFFWORLD_RESOURCE_REFERENCE_VALUES[key];
    }
  }
  return total;
}

export function computeDaughterColonyTributeValue(
  specialization: DaughterColonySpecialization,
  tier: DaughterColonyTier
): number {
  const yieldDef = DAUGHTER_COLONY_CATALOG[specialization].tributeByTier[tier];
  return (
    computeSupplySilverValue(yieldDef.resources) +
    yieldDef.researchPoints * RESEARCH_POINT_REFERENCE_VALUE +
    yieldDef.alienSignalIntel * ALIEN_SIGNAL_INTEL_REFERENCE_VALUE
  );
}

export function computeProactiveReinforceCost(tier: DaughterColonyTier): SupplyCostManifest {
  return {
    steel: 25 + tier * 10,
    meal: 6 + tier * 2,
    silver: 55 + tier * 20,
  };
}

function computeRaidReinforceCost(
  tier: DaughterColonyTier,
  threatStrength: number
): SupplyCostManifest {
  const threatFactor = Math.max(0, Math.floor((threatStrength - 40) / 15));
  return {
    steel: 30 + tier * 16 + threatFactor * 6,
    meal: 8 + tier * 3 + threatFactor * 2,
    silver: 65 + tier * 30 + threatFactor * 12,
  };
}

// ── STATE INITIALIZATION ─────────────────────────────────────────────────────

export function createOffworldMigrationState(
  seed = 4903,
  day = 1
): OffworldMigrationState {
  const cleanSeed = Number.isFinite(seed) ? seed >>> 0 : 4903;
  const cleanDay = Number.isFinite(day) ? Math.max(1, Math.floor(day)) : 1;
  return {
    seed: cleanSeed,
    day: cleanDay,
    worldNumber: 1,
    currentPlanetName: DEFAULT_HOME_PLANET_NAME,
    currentExoplanetId: null,
    totalMigrationsCompleted: 0,
    totalLegacyPrestige: 0,
    alliedStarFederationPartners: 0,
    accumulatedResearchPoints: 0,
    accumulatedAlienSignalIntel: 0,
    nextColonySeq: 1,
    nextRaidSeq: 1,
    lastLaunchDay: 0,
    chartedExoplanets: [],
    daughterColonies: [],
    legacyArchive: [],
    chronicle: [],
  };
}

// ── PART A: DAUGHTER COLONIES (FOUNDING, DAILY STEPPING, UPGRADES, RAIDS) ───

export function foundDaughterColony(
  state: OffworldMigrationState,
  options: FoundDaughterColonyOptions
): FoundDaughterColonyResult {
  const day = Math.max(1, Math.floor(options.day));
  const spec = DAUGHTER_COLONY_CATALOG[options.specialization];

  if (!spec) {
    return {
      ok: false,
      colony: null,
      costPaid: {},
      missingSupplies: {},
      reason: 'Selected daughter colony specialization is not recognized.',
    };
  }

  if (day < MIN_DAUGHTER_COLONY_FOUND_DAY) {
    return {
      ok: false,
      colony: null,
      costPaid: {},
      missingSupplies: {},
      reason: `Frontier Daughter Colonies unlock on Day ${MIN_DAUGHTER_COLONY_FOUND_DAY} (currently Day ${day}).`,
    };
  }

  if (state.daughterColonies.length >= MAX_ACTIVE_DAUGHTER_COLONIES) {
    return {
      ok: false,
      colony: null,
      costPaid: {},
      missingSupplies: {},
      reason: `Maximum of ${MAX_ACTIVE_DAUGHTER_COLONIES} active Daughter Colonies already established on ${state.currentPlanetName}.`,
    };
  }

  const activeFounderIds = new Set<string>();
  for (const existing of state.daughterColonies) {
    for (const f of existing.founders) {
      activeFounderIds.add(f.id);
    }
  }

  const seenInputIds = new Set<string>();
  const validAdults: DaughterColonyFounderRecord[] = [];
  for (const candidate of options.founders) {
    if (!candidate || !candidate.isAdult) continue;
    const cleanId = candidate.id.trim();
    const cleanName = sanitizePlainText(candidate.name, '', 20);
    if (!cleanId || !cleanName) continue;
    if (seenInputIds.has(cleanId)) continue;
    if (activeFounderIds.has(cleanId)) {
      return {
        ok: false,
        colony: null,
        costPaid: {},
        missingSupplies: {},
        reason: `${cleanName} is already stationed at an active Daughter Colony and cannot be dispatched twice.`,
      };
    }
    seenInputIds.add(cleanId);
    validAdults.push({ id: sanitizeIdentifier(cleanId, 'founder', 16), name: cleanName });
    if (validAdults.length >= 3) break;
  }

  if (validAdults.length === 0) {
    return {
      ok: false,
      colony: null,
      costPaid: {},
      missingSupplies: {},
      reason: 'Dispatch at least 1 adult colonist founder to charter a Daughter Colony.',
    };
  }

  const missingSupplies = checkSupplyShortfall(options.supplies, spec.foundingCost);
  if (hasAnyMissingSupply(missingSupplies)) {
    return {
      ok: false,
      colony: null,
      costPaid: {},
      missingSupplies,
      reason: `Insufficient founding supplies for ${spec.name}: missing ${formatSupplyManifestPlain(missingSupplies)}.`,
    };
  }

  // Atomic debit after all validations succeed
  const costPaid = debitSuppliesAtomic(options.supplies, spec.foundingCost);
  state.day = Math.max(state.day, day);

  const seq = state.nextColonySeq;
  state.nextColonySeq += 1;

  const defaultNameIdx = (seq - 1) % spec.defaultColonyNames.length;
  const colonyName = sanitizePlainText(
    options.colonyName ?? '',
    spec.defaultColonyNames[defaultNameIdx],
    20
  );
  const regionName = sanitizePlainText(
    options.regionName ?? '',
    spec.defaultRegionNames[defaultNameIdx],
    22
  );

  const initialGarrison = clamp(24 + validAdults.length * 10, 24, 60);
  const colony: DaughterColonyRecord = {
    id: `dc-${seq}`,
    name: colonyName,
    regionName,
    specialization: spec.id,
    tier: 1,
    status: 'active',
    foundedDay: day,
    ageDays: 0,
    growthProgress: 0,
    population: validAdults.length,
    garrisonStrength: initialGarrison,
    integrity: 100,
    daysUntilNextTribute: spec.tributeIntervalDays,
    totalTributeShipments: 0,
    lastRaidDay: day,
    raidsRepelled: 0,
    founders: validAdults,
    activeRaid: null,
  };

  state.daughterColonies.push(colony);

  const leadFounder = validAdults[0].name;
  pushChronicle(
    state,
    day,
    'colony_founded',
    `Day ${day}: ${leadFounder} founded ${colony.name} (${spec.name}) in ${colony.regionName} using ${formatSupplyManifestPlain(costPaid)}.`
  );

  return {
    ok: true,
    colony,
    costPaid,
    missingSupplies: {},
    reason: `Chartered ${colony.name} (${spec.name}) in ${colony.regionName}.`,
  };
}

export function upgradeDaughterColony(
  state: OffworldMigrationState,
  colonyId: string,
  options: UpgradeDaughterColonyOptions
): UpgradeDaughterColonyResult {
  const day = Math.max(1, Math.floor(options.day));
  const colony = state.daughterColonies.find((c) => c.id === colonyId) ?? null;

  if (!colony) {
    return {
      ok: false,
      colony: null,
      previousTier: null,
      newTier: null,
      costPaid: {},
      missingSupplies: {},
      reason: 'Target Daughter Colony was not found.',
    };
  }

  if (colony.tier >= MAX_DAUGHTER_COLONY_TIER) {
    return {
      ok: false,
      colony,
      previousTier: colony.tier,
      newTier: colony.tier,
      costPaid: {},
      missingSupplies: {},
      reason: `${colony.name} is already at maximum Tier ${MAX_DAUGHTER_COLONY_TIER}.`,
    };
  }

  if (colony.activeRaid || colony.status === 'under_raid') {
    return {
      ok: false,
      colony,
      previousTier: colony.tier,
      newTier: colony.tier,
      costPaid: {},
      missingSupplies: {},
      reason: `${colony.name} is under a frontier raid and must be reinforced before upgrading.`,
    };
  }

  if (colony.status === 'damaged' || colony.integrity < 35) {
    return {
      ok: false,
      colony,
      previousTier: colony.tier,
      newTier: colony.tier,
      costPaid: {},
      missingSupplies: {},
      reason: `${colony.name} requires structural repair and garrison reinforcement before expanding.`,
    };
  }

  const nextTier = (colony.tier + 1) as 2 | 3;
  const spec = DAUGHTER_COLONY_CATALOG[colony.specialization];
  const upgradeCost = spec.upgradeCosts[nextTier];

  const missingSupplies = checkSupplyShortfall(options.supplies, upgradeCost);
  if (hasAnyMissingSupply(missingSupplies)) {
    return {
      ok: false,
      colony,
      previousTier: colony.tier,
      newTier: colony.tier,
      costPaid: {},
      missingSupplies,
      reason: `Insufficient upgrade supplies for ${colony.name} Tier ${nextTier}: missing ${formatSupplyManifestPlain(missingSupplies)}.`,
    };
  }

  const costPaid = debitSuppliesAtomic(options.supplies, upgradeCost);
  state.day = Math.max(state.day, day);

  const previousTier = colony.tier;
  colony.tier = nextTier;
  colony.growthProgress = 0;
  colony.population = Math.min(nextTier * 3 + 1, colony.population + 1);
  colony.garrisonStrength = clamp(colony.garrisonStrength + 12, 10, 100);
  colony.integrity = clamp(colony.integrity + 10, 0, 100);

  pushChronicle(
    state,
    day,
    'colony_upgraded',
    `Day ${day}: ${colony.name} expanded to Tier ${nextTier} ${spec.shortLabel} using ${formatSupplyManifestPlain(costPaid)}.`
  );

  return {
    ok: true,
    colony,
    previousTier,
    newTier: nextTier,
    costPaid,
    missingSupplies: {},
    reason: `Upgraded ${colony.name} from Tier ${previousTier} to Tier ${nextTier}.`,
  };
}

export function reinforceDaughterColonyDefense(
  state: OffworldMigrationState,
  colonyId: string,
  options: ReinforceDaughterColonyOptions
): ReinforceDaughterColonyResult {
  const day = Math.max(1, Math.floor(options.day));
  const colony = state.daughterColonies.find((c) => c.id === colonyId) ?? null;

  if (!colony) {
    return {
      ok: false,
      colony: null,
      repelledActiveRaid: false,
      costPaid: {},
      missingSupplies: {},
      newGarrisonStrength: 0,
      newIntegrity: 0,
      reason: 'Target Daughter Colony was not found.',
    };
  }

  const activeRaid = colony.activeRaid;
  const requiredCost = activeRaid
    ? activeRaid.reinforceCost
    : computeProactiveReinforceCost(colony.tier);

  const missingSupplies = checkSupplyShortfall(options.supplies, requiredCost);
  if (hasAnyMissingSupply(missingSupplies)) {
    return {
      ok: false,
      colony,
      repelledActiveRaid: false,
      costPaid: {},
      missingSupplies,
      newGarrisonStrength: colony.garrisonStrength,
      newIntegrity: colony.integrity,
      reason: `Insufficient defense supplies for ${colony.name}: missing ${formatSupplyManifestPlain(missingSupplies)}.`,
    };
  }

  const costPaid = debitSuppliesAtomic(options.supplies, requiredCost);
  state.day = Math.max(state.day, day);

  if (activeRaid) {
    const factionName = activeRaid.raiderFaction;
    colony.activeRaid = null;
    colony.status = 'active';
    colony.raidsRepelled += 1;
    colony.garrisonStrength = clamp(colony.garrisonStrength + 28, 10, 100);
    colony.integrity = clamp(colony.integrity + 18, 30, 100);

    pushChronicle(
      state,
      day,
      'defense_reinforced',
      `Day ${day}: Relief squad reinforced ${colony.name} and drove back ${factionName} (${formatSupplyManifestPlain(costPaid)}).`
    );

    return {
      ok: true,
      colony,
      repelledActiveRaid: true,
      costPaid,
      missingSupplies: {},
      newGarrisonStrength: colony.garrisonStrength,
      newIntegrity: colony.integrity,
      reason: `Relief forces repelled ${factionName} at ${colony.name}.`,
    };
  }

  colony.garrisonStrength = clamp(colony.garrisonStrength + 24, 10, 100);
  colony.integrity = clamp(colony.integrity + 25, 0, 100);
  if (colony.status === 'damaged' && colony.integrity >= 35) {
    colony.status = 'active';
  }

  pushChronicle(
    state,
    day,
    'defense_reinforced',
    `Day ${day}: Bolstered ${colony.name} perimeter garrison to ${colony.garrisonStrength} strength (${formatSupplyManifestPlain(costPaid)}).`
  );

  return {
    ok: true,
    colony,
    repelledActiveRaid: false,
    costPaid,
    missingSupplies: {},
    newGarrisonStrength: colony.garrisonStrength,
    newIntegrity: colony.integrity,
    reason: `Bolstered ${colony.name} garrison to ${colony.garrisonStrength} and integrity to ${colony.integrity}%.`,
  };
}

export function stepOffworldMigrationDaily(
  state: OffworldMigrationState,
  options: StepOffworldMigrationDailyOptions
): StepOffworldMigrationDailyResult {
  const day = Math.max(1, Math.floor(options.day));
  state.day = day;

  const tributeDeliveries: TributeDeliveryRecord[] = [];
  const raidEvents: DailyRaidEventRecord[] = [];
  let totalResearchYield = 0;
  let totalAlienSignalIntel = 0;

  for (let idx = 0; idx < state.daughterColonies.length; idx += 1) {
    const colony = state.daughterColonies[idx];
    const spec = DAUGHTER_COLONY_CATALOG[colony.specialization];

    colony.ageDays += 1;

    // 1. Check overdue active frontier raid (strict consequences, zero enemy nerfs)
    if (colony.activeRaid) {
      if (day > colony.activeRaid.deadlineDay) {
        const raid = colony.activeRaid;
        colony.activeRaid = null;
        colony.integrity = clamp(colony.integrity - 38, 0, 100);
        colony.garrisonStrength = clamp(colony.garrisonStrength - 15, 10, 100);
        colony.daysUntilNextTribute = Math.max(colony.daysUntilNextTribute, spec.tributeIntervalDays + 2);
        colony.status = colony.integrity < 35 ? 'damaged' : 'active';

        const summary = `${raid.raiderFaction} breached ${colony.name} after relief failed to arrive; integrity fell to ${colony.integrity}% and tribute shipments were plundered.`;
        raidEvents.push({
          day,
          colonyId: colony.id,
          colonyName: colony.name,
          raiderFaction: raid.raiderFaction,
          threatStrength: raid.threatStrength,
          outcome: 'raid_breach',
          summary,
        });
        pushChronicle(state, day, 'raid_breach', `Day ${day}: ${summary}`);
        continue;
      } else {
        // Still under siege; growth and tribute remain paused until reinforced
        colony.status = 'under_raid';
        continue;
      }
    }

    // 2. Skip tribute & growth if colony is heavily damaged (requires paid repairs)
    if (colony.status === 'damaged' || colony.integrity < 35) {
      colony.status = 'damaged';
      continue;
    }

    // 3. Deterministic frontier raid roll (honest scaling, zero enemy nerfs)
    const forced = options.forceRaidColonyId === colony.id;
    const eligibleForRaid =
      forced || (colony.ageDays >= 3 && day - colony.lastRaidDay >= 6);

    if (eligibleForRaid) {
      const raidRoll = hashUnit(state.seed, state.worldNumber, day, colony.id, 'frontier_raid');
      const raidChance = Math.min(0.28, 0.12 + colony.tier * 0.04);
      if (forced || raidRoll < raidChance) {
        const factionIdx =
          hash32(state.seed, state.worldNumber, day, colony.id, 'raid_faction') %
          RIVAL_FRONTIER_FACTIONS.length;
        const raiderFaction = RIVAL_FRONTIER_FACTIONS[factionIdx];
        const variance =
          hash32(state.seed, state.worldNumber, day, colony.id, 'raid_var') % 11;
        const dayPressure = Math.min(26, Math.max(0, Math.floor((day - MIN_DAUGHTER_COLONY_FOUND_DAY) / 3)));
        const threatStrength = clamp(44 + colony.tier * 14 + dayPressure + variance, 50, 96);
        colony.lastRaidDay = day;

        if (colony.garrisonStrength >= threatStrength) {
          // Garrison holds autonomously, paying real wear so upkeep still matters
          colony.garrisonStrength = clamp(colony.garrisonStrength - 12, 10, 100);
          colony.integrity = clamp(colony.integrity - 6, 15, 100);
          colony.raidsRepelled += 1;

          const summary = `${colony.name} garrison repelled ${raiderFaction} (threat ${threatStrength}) along the outer perimeter.`;
          raidEvents.push({
            day,
            colonyId: colony.id,
            colonyName: colony.name,
            raiderFaction,
            threatStrength,
            outcome: 'garrison_held',
            summary,
          });
          pushChronicle(state, day, 'frontier_raid', `Day ${day}: ${summary}`);
        } else {
          // Unmet threat raises active frontier raid alert requiring paid reinforcement
          const raidId = `fr-${state.nextRaidSeq}`;
          state.nextRaidSeq += 1;
          const reinforceCost = computeRaidReinforceCost(colony.tier, threatStrength);
          colony.activeRaid = {
            id: raidId,
            startedDay: day,
            deadlineDay: day + 2,
            raiderFaction,
            threatStrength,
            reinforceCost,
          };
          colony.status = 'under_raid';

          const summary = `${raiderFaction} besieged ${colony.name} (threat ${threatStrength} vs garrison ${colony.garrisonStrength}); dispatch paid reinforcement by Day ${day + 2}.`;
          raidEvents.push({
            day,
            colonyId: colony.id,
            colonyName: colony.name,
            raiderFaction,
            threatStrength,
            outcome: 'alert_raised',
            summary,
          });
          pushChronicle(state, day, 'frontier_raid', `Day ${day}: ${summary}`);
          continue;
        }
      }
    }

    // 4. Daily outpost maturity & population growth (bounded by tier)
    const growthStep = 14 + colony.tier * 2;
    colony.growthProgress = clamp(colony.growthProgress + growthStep, 0, 100);
    const maxPopForTier = colony.tier * 3 + 1;
    if (colony.population < maxPopForTier && colony.ageDays % 6 === 0) {
      colony.population += 1;
    }

    // 5. Periodic bounded tribute delivery
    colony.daysUntilNextTribute -= 1;
    if (colony.daysUntilNextTribute <= 0) {
      colony.daysUntilNextTribute = spec.tributeIntervalDays;
      colony.totalTributeShipments += 1;

      const tierYield = spec.tributeByTier[colony.tier];
      const deliveredResources: SupplyCostManifest = { ...tierYield.resources };
      if (options.supplies) {
        creditSupplies(options.supplies, deliveredResources);
      }

      if (tierYield.researchPoints > 0) {
        state.accumulatedResearchPoints += tierYield.researchPoints;
        totalResearchYield += tierYield.researchPoints;
      }
      if (tierYield.alienSignalIntel > 0) {
        state.accumulatedAlienSignalIntel += tierYield.alienSignalIntel;
        totalAlienSignalIntel += tierYield.alienSignalIntel;
      }

      const silverValue = computeDaughterColonyTributeValue(colony.specialization, colony.tier);
      tributeDeliveries.push({
        day,
        colonyId: colony.id,
        colonyName: colony.name,
        specialization: colony.specialization,
        tier: colony.tier,
        resources: deliveredResources,
        researchPoints: tierYield.researchPoints,
        alienSignalIntel: tierYield.alienSignalIntel,
        silverValue,
      });

      const yieldParts: string[] = [];
      const resSummary = formatSupplyManifestPlain(deliveredResources);
      if (resSummary !== 'no supplies') yieldParts.push(resSummary);
      if (tierYield.researchPoints > 0) yieldParts.push(`${tierYield.researchPoints} Research Points`);
      if (tierYield.alienSignalIntel > 0) {
        yieldParts.push(`${tierYield.alienSignalIntel} Alien Signal Intel`);
      }

      pushChronicle(
        state,
        day,
        'tribute_delivered',
        `Day ${day}: ${colony.name} delivered Tier ${colony.tier} tribute (${yieldParts.join(', ')}).`
      );
    }
  }

  return {
    day,
    tributeDeliveries,
    raidEvents,
    totalResearchYield,
    totalAlienSignalIntel,
    activeColonyCount: state.daughterColonies.length,
    activeRaidCount: state.daughterColonies.filter((c) => c.activeRaid !== null).length,
  };
}

// ── PART B: OFF-WORLD PLANET MIGRATION (EXOPLANET ASCENSION) ─────────────────

function isModularStarshipComplete(
  starship: ModularStarshipStatus | null,
  organicFounderCount: number
): { ready: boolean; blockers: string[] } {
  if (!starship) {
    return {
      ready: false,
      blockers: [
        'Construct a Modular Starship (Reactor, Structural Beams, Thruster Engines, AI Core, and Cryptosleep Caskets) or a Xeno-Drive Gravship.',
      ],
    };
  }

  const reqBeams = Math.max(1, Math.floor(starship.requiredBeams ?? DEFAULT_MODULAR_SHIP_BEAMS));
  const reqEngines = Math.max(1, Math.floor(starship.requiredEngines ?? DEFAULT_MODULAR_SHIP_ENGINES));
  const reqAiCores = Math.max(1, Math.floor(starship.requiredAiCores ?? DEFAULT_MODULAR_SHIP_AI_CORES));
  const reqCaskets = Math.max(
    1,
    Math.floor(starship.requiredCaskets ?? Math.max(1, organicFounderCount)),
    organicFounderCount
  );

  const blockers: string[] = [];
  if (!starship.hasReactor) {
    blockers.push('Modular Starship requires a connected Ship Reactor core.');
  }
  if (starship.connectedBeams < reqBeams) {
    blockers.push(
      `Modular Starship needs ${reqBeams} connected Structural Beams (${starship.connectedBeams}/${reqBeams}).`
    );
  }
  if (starship.connectedEngines < reqEngines) {
    blockers.push(
      `Modular Starship needs ${reqEngines} connected Thruster Engines (${starship.connectedEngines}/${reqEngines}).`
    );
  }
  if (starship.connectedAiCores < reqAiCores) {
    blockers.push(
      `Modular Starship needs ${reqAiCores} connected AI Core (${starship.connectedAiCores}/${reqAiCores}).`
    );
  }
  if (starship.connectedCaskets < reqCaskets) {
    blockers.push(
      `Modular Starship needs ${reqCaskets} connected Cryptosleep Caskets for departing founders (${starship.connectedCaskets}/${reqCaskets}).`
    );
  }
  if (starship.hullComplete === false && blockers.length === 0) {
    blockers.push('Connect all detached Modular Starship hull modules to the Ship Reactor.');
  }

  return { ready: blockers.length === 0, blockers };
}

export function evaluateOffworldLaunchReadiness(
  state: Readonly<OffworldMigrationState>,
  options: EvaluateOffworldLaunchOptions
): OffworldLaunchReadiness {
  const exo = EXOPLANET_CATALOG[options.exoplanetId];
  const blockers: string[] = [];

  if (!exo) {
    return {
      ready: false,
      exoplanetId: options.exoplanetId,
      exoplanetName: 'Unknown Destination',
      vesselMode: 'none',
      modularStarshipReady: false,
      xenoDriveGravshipReady: false,
      alienTechGateMet: false,
      fuelReady: false,
      manifestReady: false,
      requiredCost: { chemfuel: 0, meal: 0 },
      missingSupplies: {},
      blockers: ['Selected exoplanet destination is not on the star chart.'],
      summary: 'Launch blocked: invalid exoplanet target.',
    };
  }

  const manifest = options.manifest;
  const founders = manifest.founders ?? [];
  const androids = manifest.androids ?? [];
  const knowledgeBooks = manifest.knowledgeBooks ?? [];
  const selectedBlueprints = manifest.decodedAlienBlueprints ?? [];

  // 1. Vessel readiness (Modular Starship OR Xeno-Drive Gravship)
  const starshipEval = isModularStarshipComplete(options.starship, founders.length);
  const modularStarshipReady = starshipEval.ready;
  const xenoDriveGravshipReady = Boolean(
    options.alienTech && Math.floor(options.alienTech.xenoDriveGravshipBuilt) >= 1
  );

  let vesselMode: LaunchVesselMode = 'none';
  if (modularStarshipReady && xenoDriveGravshipReady) {
    vesselMode = 'dual_fleet';
  } else if (xenoDriveGravshipReady) {
    vesselMode = 'xeno_drive_gravship';
  } else if (modularStarshipReady) {
    vesselMode = 'modular_starship';
  } else {
    blockers.push(...starshipEval.blockers);
  }

  // 2. Alien Tech gate (Archon Prime requires Xeno-Drive Gravship OR >= 1 decoded Alien Tech blueprint)
  const decodedSet = new Set<string>(options.alienTech?.decodedAlienBlueprints ?? []);
  const alienTechGateMet =
    !exo.requiresAlienTech || xenoDriveGravshipReady || decodedSet.size >= 1;
  if (!alienTechGateMet) {
    blockers.push(
      `${exo.name} requires a built Xeno-Drive Gravship or at least 1 decoded Alien Tech blueprint to navigate its relic orbit.`
    );
  }

  // 3. Fuel & Provisions gate (strict real Chemfuel + Meals check)
  const requiredCost = { chemfuel: exo.launchCost.chemfuel, meal: exo.launchCost.meal };
  const missingSupplies = checkSupplyShortfall(options.supplies, requiredCost);
  const fuelReady = !hasAnyMissingSupply(missingSupplies);
  if (!fuelReady) {
    blockers.push(
      `Insufficient launch fuel and provisions for ${exo.name}: missing ${formatSupplyManifestPlain(missingSupplies)}.`
    );
  }

  // 4. Launch Manifest validation (no empty launch, capacity caps, no un-decoded blueprint smuggling)
  const manifestBlockers: string[] = [];
  if (founders.length + androids.length === 0) {
    manifestBlockers.push(
      'Select at least 1 Dynasty Founder or Ascended Xeno-Android for the departure manifest.'
    );
  }
  if (founders.length > MAX_CARRYOVER_FOUNDERS) {
    manifestBlockers.push(
      `Departure manifest exceeds maximum of ${MAX_CARRYOVER_FOUNDERS} Dynasty Founders.`
    );
  }
  if (androids.length > MAX_CARRYOVER_ANDROIDS) {
    manifestBlockers.push(
      `Departure manifest exceeds maximum of ${MAX_CARRYOVER_ANDROIDS} Ascended Xeno-Androids.`
    );
  }
  if (knowledgeBooks.length > MAX_CARRYOVER_BOOKS) {
    manifestBlockers.push(
      `Departure manifest exceeds maximum of ${MAX_CARRYOVER_BOOKS} Knowledge Books.`
    );
  }
  if (selectedBlueprints.length > MAX_CARRYOVER_BLUEPRINTS) {
    manifestBlockers.push(
      `Departure manifest exceeds maximum of ${MAX_CARRYOVER_BLUEPRINTS} Alien Tech Blueprints.`
    );
  }
  for (const bp of selectedBlueprints) {
    if (!decodedSet.has(bp)) {
      manifestBlockers.push(
        `Alien blueprint ${formatPlainAlienBlueprintName(bp)} has not been decoded yet and cannot be loaded onto the manifest.`
      );
      break;
    }
  }
  if (
    options.alienTech &&
    typeof options.alienTech.ascendedAndroidCount === 'number' &&
    androids.length > Math.max(0, Math.floor(options.alienTech.ascendedAndroidCount))
  ) {
    manifestBlockers.push(
      `Manifest lists ${androids.length} Xeno-Androids, exceeding the ${Math.max(0, Math.floor(options.alienTech.ascendedAndroidCount))} ascended androids available.`
    );
  }

  const manifestReady = manifestBlockers.length === 0;
  blockers.push(...manifestBlockers);

  const ready =
    vesselMode !== 'none' && alienTechGateMet && fuelReady && manifestReady;

  const summary = ready
    ? `Ready for World ${state.worldNumber + 1} launch to ${exo.name} aboard ${VESSEL_DISPLAY_LABELS[vesselMode]} (${requiredCost.chemfuel} Chemfuel, ${requiredCost.meal} Meals).`
    : `Launch to ${exo.name} blocked (${blockers.length} requirement${blockers.length === 1 ? '' : 's'} unmet).`;

  return {
    ready,
    exoplanetId: exo.id,
    exoplanetName: exo.name,
    vesselMode,
    modularStarshipReady,
    xenoDriveGravshipReady,
    alienTechGateMet,
    fuelReady,
    manifestReady,
    requiredCost,
    missingSupplies,
    blockers,
    summary,
  };
}

export function executeOffworldPlanetMigration(
  state: OffworldMigrationState,
  options: ExecuteOffworldMigrationOptions
): ExecuteOffworldMigrationResult {
  const readiness = evaluateOffworldLaunchReadiness(state, options);
  if (!readiness.ready || readiness.vesselMode === 'none') {
    return {
      ok: false,
      readiness,
      costPaid: { chemfuel: 0, meal: 0 },
      legacyRecord: null,
      seedManifest: null,
      reason: readiness.blockers[0] ?? readiness.summary,
    };
  }

  const exo = EXOPLANET_CATALOG[options.exoplanetId];
  const launchDay = Math.max(1, Math.floor(options.day));

  // Atomic debit of Chemfuel & Meals
  debitSuppliesAtomic(options.supplies, readiness.requiredCost);
  const costPaid = {
    chemfuel: readiness.requiredCost.chemfuel,
    meal: readiness.requiredCost.meal,
  };

  const originWorldNumber = state.worldNumber;
  const destinationWorldNumber = originWorldNumber + 1;
  const originPlanetName = state.currentPlanetName;
  const cleanColonyName = sanitizePlainText(options.colonyName, `Frontier World ${originWorldNumber}`, 22);

  // Sanitize & deduplicate approved carryover manifest
  const heirloomFounders: OffworldFounderManifestEntry[] = [];
  const seenFounders = new Set<string>();
  for (const f of options.manifest.founders) {
    const id = sanitizeIdentifier(f.id, `founder-${heirloomFounders.length + 1}`, 18);
    if (seenFounders.has(id)) continue;
    seenFounders.add(id);
    heirloomFounders.push({
      id,
      name: sanitizePlainText(f.name, 'Frontier Founder', 18),
      dynastyRole: f.dynastyRole ? sanitizePlainText(f.dynastyRole, 'Founder', 18) : 'Founder',
      generation: Math.max(1, Math.floor(f.generation ?? 1)),
      specialty: f.specialty ? sanitizePlainText(f.specialty, 'Pioneer', 18) : undefined,
    });
  }

  const xenoAndroids: OffworldAndroidManifestEntry[] = [];
  const seenAndroids = new Set<string>();
  for (const a of options.manifest.androids) {
    const id = sanitizeIdentifier(a.id, `android-${xenoAndroids.length + 1}`, 18);
    if (seenAndroids.has(id)) continue;
    seenAndroids.add(id);
    xenoAndroids.push({
      id,
      name: sanitizePlainText(a.name, 'Xeno-Android', 20),
      chassisTier: a.chassisTier ? sanitizePlainText(a.chassisTier, 'Xeno-Android', 20) : 'Xeno-Android',
    });
  }

  const knowledgeBooks: OffworldKnowledgeBookEntry[] = [];
  const seenBooks = new Set<string>();
  for (const b of options.manifest.knowledgeBooks) {
    const id = sanitizeIdentifier(b.id, `book-${knowledgeBooks.length + 1}`, 18);
    if (seenBooks.has(id)) continue;
    seenBooks.add(id);
    knowledgeBooks.push({
      id,
      title: sanitizePlainText(b.title, 'Frontier Codex', 30),
      doctrineId: sanitizeIdentifier(b.doctrineId, 'frontier', 24),
    });
  }

  const decodedAlienBlueprints: string[] = [];
  const seenBlueprints = new Set<string>();
  for (const bp of options.manifest.decodedAlienBlueprints) {
    const cleanBp = sanitizeIdentifier(bp, '', 24);
    if (!cleanBp || seenBlueprints.has(cleanBp)) continue;
    seenBlueprints.add(cleanBp);
    decodedAlienBlueprints.push(cleanBp);
  }

  const defaultDynasty =
    heirloomFounders.length > 0
      ? `House ${heirloomFounders[0].name.split(' ').pop() || 'Vanguard'}`
      : 'Starborn Vanguard';
  const dynastyName = sanitizePlainText(options.dynastyName ?? '', defaultDynasty, 22);

  // Active daughter colonies on the departed planet become Allied Star-Federation Partners
  const alliedPartnerNames = state.daughterColonies.map((c) => c.name);
  const alliedLeftBehind = alliedPartnerNames.length;
  state.alliedStarFederationPartners += alliedLeftBehind;

  const legacyRecord: InterstellarLegacyRecord = {
    worldNumber: originWorldNumber,
    colonyName: cleanColonyName,
    originPlanetName,
    destinationExoplanetId: exo.id,
    destinationPlanetName: exo.name,
    launchDay,
    eraReached: options.eraReached,
    vesselMode: readiness.vesselMode,
    foundingDynastyName: dynastyName,
    departedFounderNames: heirloomFounders.map((f) => f.name),
    androidCount: xenoAndroids.length,
    knowledgeBookCount: knowledgeBooks.length,
    alienBlueprintsCarried: [...decodedAlienBlueprints],
    alliedDaughterColoniesLeftBehind: alliedLeftBehind,
    alliedPartnerNames,
    legacyPrestigeAwarded: exo.legacyPrestige,
  };

  state.legacyArchive.push(legacyRecord);
  if (state.legacyArchive.length > MAX_LEGACY_WORLD_ARCHIVES) {
    state.legacyArchive.splice(0, state.legacyArchive.length - MAX_LEGACY_WORLD_ARCHIVES);
  }

  state.worldNumber = destinationWorldNumber;
  state.currentPlanetName = exo.name;
  state.currentExoplanetId = exo.id;
  state.totalMigrationsCompleted += 1;
  state.totalLegacyPrestige += exo.legacyPrestige;
  state.lastLaunchDay = launchDay;
  state.day = launchDay;
  if (!state.chartedExoplanets.includes(exo.id)) {
    state.chartedExoplanets.push(exo.id);
  }
  // Reset local planet outposts for the new exoplanet frontier
  state.daughterColonies = [];

  const nextSeed = hash32(
    state.seed,
    destinationWorldNumber,
    exo.id,
    launchDay,
    cleanColonyName
  );

  const chronicleHeadline = `World ${originWorldNumber} (${cleanColonyName}) launched aboard ${VESSEL_DISPLAY_LABELS[readiness.vesselMode]} to settle ${exo.name} as World ${destinationWorldNumber} (${ERA_DISPLAY_LABELS[options.eraReached]}).`;

  pushChronicle(
    state,
    launchDay,
    'planet_migration',
    `Day ${launchDay}: ${chronicleHeadline}`
  );

  const seedManifest: NewWorldSeedManifest = {
    worldNumber: destinationWorldNumber,
    seed: nextSeed,
    exoplanetId: exo.id,
    exoplanetName: exo.name,
    recommendedBiome: exo.recommendedBiome,
    startingDay: 1,
    originColonyName: cleanColonyName,
    originWorldNumber,
    vesselMode: readiness.vesselMode,
    dynastyName,
    heirloomFounders,
    xenoAndroids,
    knowledgeBooks,
    decodedAlienBlueprints,
    alliedStarFederationPartners: state.alliedStarFederationPartners,
    worldModifiers: { ...exo.worldModifiers },
    legacyPrestigeTotal: state.totalLegacyPrestige,
    chronicleHeadline,
  };

  return {
    ok: true,
    readiness,
    costPaid,
    legacyRecord,
    seedManifest,
    reason: chronicleHeadline,
  };
}

// ── PART C: SUMMARY, PLAIN-ENGLISH CHRONICLE & AI MIND DIGEST ────────────────

export function getOffworldMigrationSummary(
  state: Readonly<OffworldMigrationState>
): OffworldMigrationSummary {
  let totalTributeShipments = 0;
  let activeFrontierRaids = 0;
  for (const colony of state.daughterColonies) {
    totalTributeShipments += colony.totalTributeShipments;
    if (colony.activeRaid) activeFrontierRaids += 1;
  }
  return {
    worldNumber: state.worldNumber,
    currentPlanetName: state.currentPlanetName,
    activeDaughterColonies: state.daughterColonies.length,
    maxDaughterColonies: MAX_ACTIVE_DAUGHTER_COLONIES,
    activeFrontierRaids,
    totalTributeShipments,
    accumulatedResearchPoints: state.accumulatedResearchPoints,
    accumulatedAlienSignalIntel: state.accumulatedAlienSignalIntel,
    totalMigrationsCompleted: state.totalMigrationsCompleted,
    alliedStarFederationPartners: state.alliedStarFederationPartners,
    totalLegacyPrestige: state.totalLegacyPrestige,
    chartedExoplanetsCount: state.chartedExoplanets.length,
  };
}

export function formatOffworldChronicleDigest(
  state: Readonly<OffworldMigrationState>,
  maxLines = 5
): string {
  if (state.chronicle.length === 0) {
    return 'No frontier Daughter Colonies or off-world planet launches recorded yet. Reach Day 12 to charter an outpost, or construct a Starship to ascend to new exoplanets.';
  }
  const recent = state.chronicle.slice(-Math.max(1, maxLines));
  return recent.map((entry) => entry.text.replace(/_/g, ' ')).join('\n');
}

export function buildOffworldMigrationAiMindDigest(
  state: Readonly<OffworldMigrationState>
): string {
  const summary = getOffworldMigrationSummary(state);

  if (
    summary.activeDaughterColonies === 0 &&
    summary.totalMigrationsCompleted === 0 &&
    summary.alliedStarFederationPartners === 0
  ) {
    return `Frontier Expansion Watch (World ${summary.worldNumber} on ${summary.currentPlanetName}): No Daughter Colonies chartered yet; frontier charters unlock on Day ${MIN_DAUGHTER_COLONY_FOUND_DAY}, and 4 exoplanets stand ready for Starship or Xeno-Drive Gravship ascension.`;
  }

  const parts: string[] = [];
  parts.push(
    `World ${summary.worldNumber} (${summary.currentPlanetName}): ${summary.activeDaughterColonies}/${summary.maxDaughterColonies} Daughter Colonies active`
  );

  if (state.daughterColonies.length > 0) {
    const outpostList = state.daughterColonies
      .map((c) => {
        const spec = DAUGHTER_COLONY_CATALOG[c.specialization];
        const alertTag = c.activeRaid
          ? ' [Under Raid]'
          : c.status === 'damaged'
            ? ' [Damaged]'
            : '';
        return `${c.name} (Tier ${c.tier} ${spec.shortLabel}${alertTag})`;
      })
      .join(', ');
    parts.push(`Outposts: ${outpostList}`);
  }

  if (summary.activeFrontierRaids > 0) {
    parts.push(
      `Defense Alert: ${summary.activeFrontierRaids} frontier raid${summary.activeFrontierRaids === 1 ? '' : 's'} awaiting paid reinforcement`
    );
  }

  if (summary.accumulatedResearchPoints > 0 || summary.accumulatedAlienSignalIntel > 0) {
    parts.push(
      `Xeno Intel: ${summary.accumulatedResearchPoints} Research Points, ${summary.accumulatedAlienSignalIntel} Alien Signal Intel`
    );
  }

  if (summary.totalMigrationsCompleted > 0 || summary.alliedStarFederationPartners > 0) {
    parts.push(
      `Interstellar Legacy: ${summary.totalMigrationsCompleted} planet ascension${summary.totalMigrationsCompleted === 1 ? '' : 's'}, ${summary.alliedStarFederationPartners} Allied Star-Federation partner${summary.alliedStarFederationPartners === 1 ? '' : 's'}, ${summary.totalLegacyPrestige} Legacy Prestige`
    );
  }

  return parts.join(' | ').replace(/_/g, ' ');
}

// ── COMPACT LOSSLESS SERIALIZATION (< 2.5 KB JSON) ───────────────────────────

const SPEC_INDEX = new Map<DaughterColonySpecialization, number>(
  DAUGHTER_COLONY_SPECIALIZATIONS.map((id, idx) => [id, idx])
);

const EXO_INDEX = new Map<ExoplanetId, number>(
  EXOPLANET_IDS.map((id, idx) => [id, idx])
);

const STATUS_CODES: readonly DaughterColonyStatus[] = ['active', 'under_raid', 'damaged'] as const;

const ERA_CODES: readonly CivilizationEraLabel[] = [
  'primitive',
  'industrial',
  'spacer',
  'alien',
] as const;

const VESSEL_CODES: readonly Exclude<LaunchVesselMode, 'none'>[] = [
  'modular_starship',
  'xeno_drive_gravship',
  'dual_fleet',
] as const;

const CHRONICLE_CODES: readonly OffworldChronicleKind[] = [
  'colony_founded',
  'colony_upgraded',
  'tribute_delivered',
  'frontier_raid',
  'defense_reinforced',
  'raid_breach',
  'planet_migration',
] as const;

const BLUEPRINT_CODE_INDEX = new Map<string, number>(
  KNOWN_ALIEN_BLUEPRINT_IDS.map((id, idx) => [id, idx])
);

type CompactRaidTuple = [
  string, // id
  number, // startedDay
  number, // deadlineDay
  string, // raiderFaction
  number, // threatStrength
  [number, number, number], // [steel, meal, silver]
];

type CompactColonyTuple = [
  string, // id
  string, // name
  string, // regionName
  number, // specialization index
  number, // tier
  number, // status index
  number, // foundedDay
  number, // ageDays
  number, // growthProgress
  number, // population
  number, // garrisonStrength
  number, // integrity
  number, // daysUntilNextTribute
  number, // totalTributeShipments
  number, // lastRaidDay
  number, // raidsRepelled
  [string, string][], // founders [id, name]
  CompactRaidTuple | null, // activeRaid
];

type CompactLegacyTuple = [
  number, // worldNumber
  string, // colonyName
  string, // originPlanetName
  number, // destExoplanetIndex
  number, // launchDay
  number, // eraIndex
  number, // vesselIndex
  string, // dynastyName
  string[], // departedFounderNames
  number, // androidCount
  number, // knowledgeBookCount
  (number | string)[], // alienBlueprintsCarried (compact index or custom string)
  number, // alliedDaughterColoniesLeftBehind
  string[], // alliedPartnerNames
  number, // legacyPrestigeAwarded
];

interface CompactOffworldMigrationSave {
  v: number;
  s: number;
  d: number;
  w: number;
  cp: string;
  ce: number; // -1 if null
  st: [number, number, number, number, number, number, number, number];
  // [totalMigrations, totalPrestige, alliedPartners, researchPts, alienIntel, nextColonySeq, nextRaidSeq, lastLaunchDay]
  cx: number[]; // chartedExoplanets indices
  dc: CompactColonyTuple[];
  la: CompactLegacyTuple[];
  ch: [number, number, string][];
}

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

export function serializeOffworldMigration(
  state: Readonly<OffworldMigrationState>
): string {
  const compact: CompactOffworldMigrationSave = {
    v: OFFWORLD_MIGRATION_SAVE_VERSION,
    s: state.seed >>> 0,
    d: Math.max(1, Math.floor(state.day)),
    w: Math.max(1, Math.floor(state.worldNumber)),
    cp: state.currentPlanetName.slice(0, 24),
    ce: state.currentExoplanetId ? (EXO_INDEX.get(state.currentExoplanetId) ?? -1) : -1,
    st: [
      Math.max(0, Math.floor(state.totalMigrationsCompleted)),
      Math.max(0, Math.floor(state.totalLegacyPrestige)),
      Math.max(0, Math.floor(state.alliedStarFederationPartners)),
      Math.max(0, Math.floor(state.accumulatedResearchPoints)),
      Math.max(0, Math.floor(state.accumulatedAlienSignalIntel)),
      Math.max(1, Math.floor(state.nextColonySeq)),
      Math.max(1, Math.floor(state.nextRaidSeq)),
      Math.max(0, Math.floor(state.lastLaunchDay)),
    ],
    cx: state.chartedExoplanets
      .map((id) => EXO_INDEX.get(id) ?? -1)
      .filter((idx) => idx >= 0),
    dc: state.daughterColonies.slice(0, MAX_ACTIVE_DAUGHTER_COLONIES).map((c) => [
      c.id.slice(0, 12),
      c.name.slice(0, 24),
      c.regionName.slice(0, 22),
      SPEC_INDEX.get(c.specialization) ?? 0,
      c.tier,
      Math.max(0, STATUS_CODES.indexOf(c.status)),
      c.foundedDay,
      c.ageDays,
      c.growthProgress,
      c.population,
      c.garrisonStrength,
      c.integrity,
      c.daysUntilNextTribute,
      c.totalTributeShipments,
      c.lastRaidDay,
      c.raidsRepelled,
      c.founders.slice(0, 3).map((f) => [f.id.slice(0, 16), f.name.slice(0, 20)]),
      c.activeRaid
        ? [
            c.activeRaid.id.slice(0, 12),
            c.activeRaid.startedDay,
            c.activeRaid.deadlineDay,
            c.activeRaid.raiderFaction.slice(0, 24),
            c.activeRaid.threatStrength,
            [
              Math.max(0, Math.floor(c.activeRaid.reinforceCost.steel ?? 0)),
              Math.max(0, Math.floor(c.activeRaid.reinforceCost.meal ?? 0)),
              Math.max(0, Math.floor(c.activeRaid.reinforceCost.silver ?? 0)),
            ],
          ]
        : null,
    ]),
    la: state.legacyArchive.slice(-MAX_LEGACY_WORLD_ARCHIVES).map((rec) => [
      rec.worldNumber,
      rec.colonyName.slice(0, 22),
      rec.originPlanetName.slice(0, 22),
      EXO_INDEX.get(rec.destinationExoplanetId) ?? 0,
      rec.launchDay,
      Math.max(0, ERA_CODES.indexOf(rec.eraReached)),
      Math.max(0, VESSEL_CODES.indexOf(rec.vesselMode)),
      rec.foundingDynastyName.slice(0, 22),
      rec.departedFounderNames.slice(0, MAX_CARRYOVER_FOUNDERS).map((n) => n.slice(0, 18)),
      rec.androidCount,
      rec.knowledgeBookCount,
      rec.alienBlueprintsCarried
        .slice(0, MAX_CARRYOVER_BLUEPRINTS)
        .map((bp) => BLUEPRINT_CODE_INDEX.get(bp) ?? bp.slice(0, 24)),
      rec.alliedDaughterColoniesLeftBehind,
      rec.alliedPartnerNames.slice(0, MAX_ACTIVE_DAUGHTER_COLONIES).map((n) => n.slice(0, 20)),
      rec.legacyPrestigeAwarded,
    ]),
    ch: state.chronicle.slice(-MAX_OFFWORLD_CHRONICLE_ENTRIES).map((entry) => [
      entry.day,
      Math.max(0, CHRONICLE_CODES.indexOf(entry.kind)),
      entry.text.slice(0, 110),
    ]),
  };

  let json = JSON.stringify(compact);
  while (utf8ByteLength(json) >= OFFWORLD_MIGRATION_MAX_SAVE_BYTES && compact.ch.length > 0) {
    compact.ch.shift();
    json = JSON.stringify(compact);
  }
  while (utf8ByteLength(json) >= OFFWORLD_MIGRATION_MAX_SAVE_BYTES && compact.la.length > 2) {
    compact.la.shift();
    json = JSON.stringify(compact);
  }
  return json;
}

export function deserializeOffworldMigration(raw: string): OffworldMigrationState {
  try {
    const parsed = JSON.parse(raw) as Partial<CompactOffworldMigrationSave>;
    if (!parsed || typeof parsed !== 'object') {
      return createOffworldMigrationState();
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s) ? parsed.s >>> 0 : 4903;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d)
        ? Math.max(1, Math.floor(parsed.d))
        : 1;

    const state = createOffworldMigrationState(seed, day);
    state.worldNumber =
      typeof parsed.w === 'number' && Number.isFinite(parsed.w)
        ? Math.max(1, Math.floor(parsed.w))
        : 1;
    state.currentPlanetName = sanitizePlainText(
      typeof parsed.cp === 'string' ? parsed.cp : '',
      DEFAULT_HOME_PLANET_NAME,
      24
    );
    state.currentExoplanetId =
      typeof parsed.ce === 'number' && parsed.ce >= 0 && EXOPLANET_IDS[parsed.ce]
        ? EXOPLANET_IDS[parsed.ce]
        : null;

    if (Array.isArray(parsed.st) && parsed.st.length >= 8) {
      state.totalMigrationsCompleted = Math.max(0, Math.floor(Number(parsed.st[0]) || 0));
      state.totalLegacyPrestige = Math.max(0, Math.floor(Number(parsed.st[1]) || 0));
      state.alliedStarFederationPartners = Math.max(0, Math.floor(Number(parsed.st[2]) || 0));
      state.accumulatedResearchPoints = Math.max(0, Math.floor(Number(parsed.st[3]) || 0));
      state.accumulatedAlienSignalIntel = Math.max(0, Math.floor(Number(parsed.st[4]) || 0));
      state.nextColonySeq = Math.max(1, Math.floor(Number(parsed.st[5]) || 1));
      state.nextRaidSeq = Math.max(1, Math.floor(Number(parsed.st[6]) || 1));
      state.lastLaunchDay = Math.max(0, Math.floor(Number(parsed.st[7]) || 0));
    }

    if (Array.isArray(parsed.cx)) {
      const seenExo = new Set<ExoplanetId>();
      for (const idx of parsed.cx) {
        const exoId = EXOPLANET_IDS[Number(idx)];
        if (exoId && !seenExo.has(exoId)) {
          seenExo.add(exoId);
          state.chartedExoplanets.push(exoId);
        }
      }
    }

    if (Array.isArray(parsed.dc)) {
      for (const row of parsed.dc.slice(0, MAX_ACTIVE_DAUGHTER_COLONIES)) {
        if (!Array.isArray(row) || row.length < 18) continue;
        const spec = DAUGHTER_COLONY_SPECIALIZATIONS[Number(row[3])] ?? 'mining_outpost';
        const tierRaw = Math.floor(Number(row[4]) || 1);
        const tier: DaughterColonyTier = tierRaw >= 3 ? 3 : tierRaw === 2 ? 2 : 1;
        const status = STATUS_CODES[Number(row[5])] ?? 'active';

        const founders: DaughterColonyFounderRecord[] = Array.isArray(row[16])
          ? row[16]
              .filter((pair): pair is [string, string] => Array.isArray(pair) && pair.length >= 2)
              .map((pair) => ({
                id: sanitizeIdentifier(String(pair[0] ?? 'founder'), 'founder', 18),
                name: sanitizePlainText(String(pair[1] ?? ''), 'Founder', 22),
              }))
          : [];

        let activeRaid: DaughterColonyRaidIncident | null = null;
        const raidRow = row[17];
        if (Array.isArray(raidRow) && raidRow.length >= 6) {
          const costs = Array.isArray(raidRow[5]) ? raidRow[5] : [35, 10, 75];
          const reinforceCost: SupplyCostManifest = {};
          const steelC = Math.max(0, Math.floor(Number(costs[0]) || 0));
          const mealC = Math.max(0, Math.floor(Number(costs[1]) || 0));
          const silverC = Math.max(0, Math.floor(Number(costs[2]) || 0));
          if (steelC > 0) reinforceCost.steel = steelC;
          if (mealC > 0) reinforceCost.meal = mealC;
          if (silverC > 0) reinforceCost.silver = silverC;

          activeRaid = {
            id: sanitizeIdentifier(String(raidRow[0] ?? 'fr-1'), 'fr-1', 12),
            startedDay: Math.max(1, Math.floor(Number(raidRow[1]) || 1)),
            deadlineDay: Math.max(1, Math.floor(Number(raidRow[2]) || 3)),
            raiderFaction: sanitizePlainText(String(raidRow[3] ?? ''), 'Frontier Raiders', 24),
            threatStrength: clamp(Math.floor(Number(raidRow[4]) || 50), 20, 100),
            reinforceCost,
          };
        }

        state.daughterColonies.push({
          id: sanitizeIdentifier(String(row[0] ?? 'dc-1'), 'dc-1', 12),
          name: sanitizePlainText(String(row[1] ?? ''), DAUGHTER_COLONY_CATALOG[spec].name, 24),
          regionName: sanitizePlainText(String(row[2] ?? ''), 'Frontier Sector', 22),
          specialization: spec,
          tier,
          status,
          foundedDay: Math.max(1, Math.floor(Number(row[6]) || MIN_DAUGHTER_COLONY_FOUND_DAY)),
          ageDays: Math.max(0, Math.floor(Number(row[7]) || 0)),
          growthProgress: clamp(Math.floor(Number(row[8]) || 0), 0, 100),
          population: Math.max(1, Math.floor(Number(row[9]) || 1)),
          garrisonStrength: clamp(Math.floor(Number(row[10]) || 30), 10, 100),
          integrity: clamp(Math.floor(Number(row[11]) || 100), 0, 100),
          daysUntilNextTribute: Math.max(1, Math.floor(Number(row[12]) || 1)),
          totalTributeShipments: Math.max(0, Math.floor(Number(row[13]) || 0)),
          lastRaidDay: Math.max(1, Math.floor(Number(row[14]) || 1)),
          raidsRepelled: Math.max(0, Math.floor(Number(row[15]) || 0)),
          founders,
          activeRaid,
        });
      }
    }

    if (Array.isArray(parsed.la)) {
      for (const row of parsed.la.slice(-MAX_LEGACY_WORLD_ARCHIVES)) {
        if (!Array.isArray(row) || row.length < 15) continue;
        const destId = EXOPLANET_IDS[Number(row[3])] ?? 'verdant_gaia';
        const destSpec = EXOPLANET_CATALOG[destId];
        const blueprints: string[] = Array.isArray(row[11])
          ? row[11]
              .map((entry) => {
                if (typeof entry === 'number') {
                  return KNOWN_ALIEN_BLUEPRINT_IDS[entry] ?? '';
                }
                return typeof entry === 'string' ? entry.trim() : '';
              })
              .filter((bp) => bp.length > 0)
          : [];

        state.legacyArchive.push({
          worldNumber: Math.max(1, Math.floor(Number(row[0]) || 1)),
          colonyName: sanitizePlainText(String(row[1] ?? ''), 'Frontier Colony', 24),
          originPlanetName: sanitizePlainText(String(row[2] ?? ''), DEFAULT_HOME_PLANET_NAME, 24),
          destinationExoplanetId: destId,
          destinationPlanetName: destSpec.name,
          launchDay: Math.max(1, Math.floor(Number(row[4]) || 1)),
          eraReached: ERA_CODES[Number(row[5])] ?? 'spacer',
          vesselMode: VESSEL_CODES[Number(row[6])] ?? 'modular_starship',
          foundingDynastyName: sanitizePlainText(String(row[7] ?? ''), 'Frontier Dynasty', 24),
          departedFounderNames: Array.isArray(row[8])
            ? row[8].map((n) => sanitizePlainText(String(n ?? ''), 'Founder', 22))
            : [],
          androidCount: Math.max(0, Math.floor(Number(row[9]) || 0)),
          knowledgeBookCount: Math.max(0, Math.floor(Number(row[10]) || 0)),
          alienBlueprintsCarried: blueprints,
          alliedDaughterColoniesLeftBehind: Math.max(0, Math.floor(Number(row[12]) || 0)),
          alliedPartnerNames: Array.isArray(row[13])
            ? row[13].map((n) => sanitizePlainText(String(n ?? ''), 'Allied Outpost', 22))
            : [],
          legacyPrestigeAwarded: Math.max(0, Math.floor(Number(row[14]) || destSpec.legacyPrestige)),
        });
      }
    }

    if (Array.isArray(parsed.ch)) {
      for (const row of parsed.ch.slice(-MAX_OFFWORLD_CHRONICLE_ENTRIES)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        state.chronicle.push({
          day: Math.max(1, Math.floor(Number(row[0]) || 1)),
          kind: CHRONICLE_CODES[Number(row[1])] ?? 'colony_founded',
          text: sanitizePlainText(String(row[2] ?? ''), 'Frontier update.', 120),
        });
      }
    }

    return state;
  } catch {
    return createOffworldMigrationState();
  }
}

export function getOffworldMigrationSaveBytes(
  state: Readonly<OffworldMigrationState>
): number {
  return utf8ByteLength(serializeOffworldMigration(state));
}
