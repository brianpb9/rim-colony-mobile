/**
 * RimWorld Anomaly & Odyssey Frontier Depth System
 * (Wave 37 Track 4 Standalone Core Module).
 *
 * Pure, 100% deterministic (zero non-deterministic RNG), zero-freebie, zero-arbitrage,
 * save-compact (< 4 KB) simulation engine covering:
 *  1. Anomaly — Ancient Void Monolith (Levels 0->3 awakening), Containment Cells,
 *     Bioferrite Harvesters, Electric Inhibitors & Dark Study Benches studying 4
 *     Frontier Anomalies (`sightstealer`, `shambler_pack`, `metalhorror`,
 *     `obelisk_shard`) for Dark Research & Bioferrite with real Containment
 *     Strength vs Escape Risk and severe power-loss escape risk spikes.
 *  2. Odyssey — Modular Gravship Expedition Vessel (`gravcore`, `thrusters`,
 *     `chemfuel_tank`, `crew_cabins`) launching multi-day regional hops to 5
 *     unique Frontier Landmarks (`sunken_mech_vault`, `glacial_reliquary`,
 *     `volcanic_bioferrite_vent`, `sky_dock_derelict`, `archon_observatory`)
 *     with real Chemfuel & provisions costs, crew risk/reward salvage, hull
 *     wear, and landmark/turnaround cooldowns.
 *  3. Compact lossless serialization (< 4 KB) and plain-English Chronicle &
 *     AI Mind digests.
 */

import {
  normalizeUnlockedTechs,
  type DeepTechId,
  type UnlockedTechInput,
} from './deepTechTree';

// ── CONSTANTS ────────────────────────────────────────────────────────────────

export const ANOMALY_ODYSSEY_SAVE_VERSION = 1;
export const ANOMALY_ODYSSEY_SAVE_MAX_BYTES = 4096;

export const MAX_RETAINED_CHRONICLE = 10;
export const MAX_RETAINED_INCIDENTS = 6;
export const MAX_RETAINED_EXPEDITIONS = 6;

export const MONOLITH_MAX_LEVEL = 3;
export const CONTAINMENT_CELL_BASE_STRENGTH = 65;
export const CONTAINMENT_CELL_POWER_W = 50;
export const BIOFERRITE_HARVESTER_POWER_W = 150;
export const ELECTRIC_INHIBITOR_POWER_W = 120;
export const ELECTRIC_INHIBITOR_BONUS_STRENGTH = 40;
export const DARK_STUDY_BENCH_POWER_W = 80;
export const HARVESTER_AGITATION_PRESSURE = 12;
export const REINFORCEMENT_MAX_LEVEL = 2;
export const REINFORCEMENT_STRENGTH_PER_LEVEL = 20;
export const POWER_LOSS_CONTAINMENT_MULTIPLIER = 0.45;
export const POWER_LOSS_ESCAPE_SPIKE_PCT = 32;

export const GRAVSHIP_MAX_MODULE_TIER = 3;
export const GRAVSHIP_MIN_LAUNCH_HULL_PCT = 30;
export const GRAVSHIP_TURNAROUND_COOLDOWN_DAYS = 2;
export const GRAVSHIP_DOCKED_POWER_W = 180;
export const GRAVSHIP_MEALS_PER_CREW_PER_DAY = 2;

export const SALVAGE_RECOVERY_RATIO = 0.5;

// ── CANONICAL ENUMS & TYPES ──────────────────────────────────────────────────

export const ANOMALY_ENTITY_IDS = [
  'sightstealer',
  'shambler_pack',
  'metalhorror',
  'obelisk_shard',
] as const;

export type AnomalyEntityId = (typeof ANOMALY_ENTITY_IDS)[number];

export const ANOMALY_STRUCTURE_IDS = [
  'containment_cell',
  'bioferrite_harvester',
  'electric_inhibitor',
  'dark_study_bench',
] as const;

export type AnomalyStructureId = (typeof ANOMALY_STRUCTURE_IDS)[number];

export const DARK_RESEARCH_PROJECT_IDS = [
  'bioferrite_shaping',
  'containment_reinforcement',
  'void_provocation',
  'grav_void_shielding',
] as const;

export type DarkResearchProjectId = (typeof DARK_RESEARCH_PROJECT_IDS)[number];

export const GRAVSHIP_MODULE_IDS = [
  'gravcore',
  'thrusters',
  'chemfuel_tank',
  'crew_cabins',
] as const;

export type GravshipModuleId = (typeof GRAVSHIP_MODULE_IDS)[number];

export const ODYSSEY_LANDMARK_IDS = [
  'sunken_mech_vault',
  'glacial_reliquary',
  'volcanic_bioferrite_vent',
  'sky_dock_derelict',
  'archon_observatory',
] as const;

export type OdysseyLandmarkId = (typeof ODYSSEY_LANDMARK_IDS)[number];

export const EXPEDITION_OUTCOMES = [
  'triumph',
  'success',
  'rough_return',
  'aborted_damaged',
] as const;

export type ExpeditionOutcome = (typeof EXPEDITION_OUTCOMES)[number];

export const CHRONICLE_CATEGORIES = [
  'monolith',
  'containment',
  'dark_research',
  'gravship',
  'expedition',
] as const;

export type AnomalyChronicleCategory = (typeof CHRONICLE_CATEGORIES)[number];

export type FrontierResourceKey =
  | 'wood'
  | 'stone'
  | 'steel'
  | 'plasteel'
  | 'component'
  | 'chemfuel'
  | 'bioferrite'
  | 'meal'
  | 'medicine'
  | 'silver';

export type ColonyResourceMap = Partial<Record<FrontierResourceKey, number>>;

// ── RESOURCE VALUATION (FOR ZERO-ARBITRAGE PROOFS) ──────────────────────────

export const RESOURCE_SILVER_VALUES: Readonly<Record<FrontierResourceKey, number>> = {
  wood: 1.5,
  stone: 2,
  steel: 2.5,
  plasteel: 12,
  component: 35,
  chemfuel: 3,
  bioferrite: 14,
  meal: 12,
  medicine: 24,
  silver: 1,
};

// ── MONOLITH AWAKENING CATALOG ───────────────────────────────────────────────

export interface MonolithLevelSpec {
  readonly level: 0 | 1 | 2 | 3;
  readonly label: string;
  readonly summary: string;
  readonly upgradeCost: Readonly<ColonyResourceMap>;
  readonly requiredDarkResearch: number;
  readonly requiredStudiesCompleted: number;
  readonly ambientVoidPressure: number;
  readonly darkResearchMultiplier: number;
  readonly bioferriteMultiplier: number;
}

export const MONOLITH_LEVEL_SPECS: readonly MonolithLevelSpec[] = [
  {
    level: 0,
    label: 'Dormant Monolith',
    summary: 'Silent archotech obsidian obelisk; no active void entities.',
    upgradeCost: {},
    requiredDarkResearch: 0,
    requiredStudiesCompleted: 0,
    ambientVoidPressure: 0,
    darkResearchMultiplier: 1.0,
    bioferriteMultiplier: 1.0,
  },
  {
    level: 1,
    label: 'Stirring Void (Level 1)',
    summary: 'Awakened monolith drawing Tier 1 Frontier Anomalies (Sightstealer, Shambler Pack).',
    upgradeCost: { stone: 40, steel: 30, silver: 60 },
    requiredDarkResearch: 0,
    requiredStudiesCompleted: 0,
    ambientVoidPressure: 4,
    darkResearchMultiplier: 1.0,
    bioferriteMultiplier: 1.0,
  },
  {
    level: 2,
    label: 'Resonating Rift (Level 2)',
    summary: 'Deep void hum unlocking Tier 2 Anomalies (Metalhorror, Obelisk Shard) and stronger yields.',
    upgradeCost: { steel: 80, bioferrite: 24, component: 2 },
    requiredDarkResearch: 45,
    requiredStudiesCompleted: 3,
    ambientVoidPressure: 10,
    darkResearchMultiplier: 1.25,
    bioferriteMultiplier: 1.2,
  },
  {
    level: 3,
    label: 'Void Ascendant (Level 3)',
    summary: 'Full archotech resonance with maximum Dark Research & Bioferrite output under intense escape pressure.',
    upgradeCost: { plasteel: 40, bioferrite: 60, component: 5 },
    requiredDarkResearch: 130,
    requiredStudiesCompleted: 8,
    ambientVoidPressure: 18,
    darkResearchMultiplier: 1.5,
    bioferriteMultiplier: 1.4,
  },
] as const;

// ── ANOMALY ENTITY CATALOG ───────────────────────────────────────────────────

export interface AnomalyEntitySpec {
  readonly id: AnomalyEntityId;
  readonly name: string;
  readonly minMonolithLevel: 1 | 2 | 3;
  readonly baseThreat: number;
  readonly minContainment: number;
  readonly bioferritePerDay: number;
  readonly darkResearchPerStudy: number;
  readonly captureCost: Readonly<ColonyResourceMap>;
  readonly escapeSeverity: 'low' | 'moderate' | 'high' | 'critical';
  readonly breachDamageToCell: number;
  readonly description: string;
}

export const ANOMALY_ENTITY_CATALOG: Readonly<Record<AnomalyEntityId, AnomalyEntitySpec>> = {
  sightstealer: {
    id: 'sightstealer',
    name: 'Sightstealer',
    minMonolithLevel: 1,
    baseThreat: 46,
    minContainment: 60,
    bioferritePerDay: 4,
    darkResearchPerStudy: 14,
    captureCost: { steel: 20, medicine: 2 },
    escapeSeverity: 'moderate',
    breachDamageToCell: 28,
    description: 'Phase-cloaked stalker emitting bioferrite shards when held under illuminated containment.',
  },
  shambler_pack: {
    id: 'shambler_pack',
    name: 'Shambler Pack',
    minMonolithLevel: 1,
    baseThreat: 34,
    minContainment: 48,
    bioferritePerDay: 3,
    darkResearchPerStudy: 10,
    captureCost: { steel: 15, medicine: 1 },
    escapeSeverity: 'low',
    breachDamageToCell: 20,
    description: 'Reanimated void-dust husks that leak steady bioferrite sediment.',
  },
  metalhorror: {
    id: 'metalhorror',
    name: 'Metalhorror',
    minMonolithLevel: 2,
    baseThreat: 82,
    minContainment: 100,
    bioferritePerDay: 7,
    darkResearchPerStudy: 24,
    captureCost: { steel: 40, plasteel: 8, medicine: 4 },
    escapeSeverity: 'critical',
    breachDamageToCell: 45,
    description: 'Bladed archotech parasite demanding reinforced powered containment to prevent lethal outbreaks.',
  },
  obelisk_shard: {
    id: 'obelisk_shard',
    name: 'Obelisk Shard',
    minMonolithLevel: 2,
    baseThreat: 68,
    minContainment: 88,
    bioferritePerDay: 6,
    darkResearchPerStudy: 20,
    captureCost: { steel: 30, component: 1, medicine: 2 },
    escapeSeverity: 'high',
    breachDamageToCell: 36,
    description: 'Warped monolith splinter pulsing with psychic static and dense dark research telemetry.',
  },
};

// ── ANOMALY STRUCTURE CATALOG ────────────────────────────────────────────────

export interface AnomalyStructureSpec {
  readonly id: AnomalyStructureId;
  readonly name: string;
  readonly powerW: number;
  readonly buildCost: Readonly<ColonyResourceMap>;
  readonly requiredTech?: DeepTechId;
  readonly description: string;
}

export const ANOMALY_STRUCTURE_CATALOG: Readonly<Record<AnomalyStructureId, AnomalyStructureSpec>> = {
  containment_cell: {
    id: 'containment_cell',
    name: 'Containment Cell',
    powerW: CONTAINMENT_CELL_POWER_W,
    buildCost: { stone: 60, steel: 50, component: 1 },
    requiredTech: 'electricity',
    description: 'Reinforced holding platform with magnetic shackles (65 base containment, 50W).',
  },
  bioferrite_harvester: {
    id: 'bioferrite_harvester',
    name: 'Bioferrite Harvester',
    powerW: BIOFERRITE_HARVESTER_POWER_W,
    buildCost: { steel: 75, component: 2 },
    requiredTech: 'electricity',
    description: 'Extracts bioferrite daily from a linked Containment Cell (150W, +12 agitation pressure).',
  },
  electric_inhibitor: {
    id: 'electric_inhibitor',
    name: 'Electric Inhibitor',
    powerW: ELECTRIC_INHIBITOR_POWER_W,
    buildCost: { steel: 65, component: 2, bioferrite: 8 },
    requiredTech: 'electricity',
    description: 'Projects a +40 containment field onto a linked cell while powered (120W).',
  },
  dark_study_bench: {
    id: 'dark_study_bench',
    name: 'Dark Study Bench',
    powerW: DARK_STUDY_BENCH_POWER_W,
    buildCost: { steel: 55, component: 1, bioferrite: 6 },
    requiredTech: 'electricity',
    description: 'Instruments dark telemetry for +25% Dark Research yield per study (80W).',
  },
};

export const CONTAINMENT_REINFORCEMENT_COST: Readonly<ColonyResourceMap> = {
  steel: 45,
  bioferrite: 10,
};

// ── DARK RESEARCH PROJECT CATALOG ────────────────────────────────────────────

export interface DarkResearchProjectSpec {
  readonly id: DarkResearchProjectId;
  readonly name: string;
  readonly minMonolithLevel: 1 | 2 | 3;
  readonly darkResearchCost: number;
  readonly bioferriteCost: number;
  readonly summary: string;
}

export const DARK_RESEARCH_CATALOG: Readonly<Record<DarkResearchProjectId, DarkResearchProjectSpec>> = {
  bioferrite_shaping: {
    id: 'bioferrite_shaping',
    name: 'Bioferrite Shaping',
    minMonolithLevel: 1,
    darkResearchCost: 30,
    bioferriteCost: 12,
    summary: '+20% daily Bioferrite Harvester yield across all powered cells.',
  },
  containment_reinforcement: {
    id: 'containment_reinforcement',
    name: 'Containment Reinforcement',
    minMonolithLevel: 1,
    darkResearchCost: 40,
    bioferriteCost: 16,
    summary: '+12 global Containment Strength on all powered Containment Cells.',
  },
  void_provocation: {
    id: 'void_provocation',
    name: 'Void Provocation',
    minMonolithLevel: 2,
    darkResearchCost: 65,
    bioferriteCost: 24,
    summary: '+20% Dark Research yield when studying contained anomalies.',
  },
  grav_void_shielding: {
    id: 'grav_void_shielding',
    name: 'Grav-Void Shielding',
    minMonolithLevel: 2,
    darkResearchCost: 85,
    bioferriteCost: 32,
    summary: '+10 Gravship Expedition Safety Rating and -25% hull damage on rough returns.',
  },
};

// ── ODYSSEY GRAVSHIP MODULE CATALOG ──────────────────────────────────────────

export interface GravshipModuleTierSpec {
  readonly tier: 1 | 2 | 3;
  readonly cost: Readonly<ColonyResourceMap>;
  readonly requiredTech?: DeepTechId;
  readonly summary: string;
}

export interface GravshipModuleSpec {
  readonly id: GravshipModuleId;
  readonly name: string;
  readonly tiers: readonly [GravshipModuleTierSpec, GravshipModuleTierSpec, GravshipModuleTierSpec];
}

export const GRAVSHIP_MODULE_CATALOG: Readonly<Record<GravshipModuleId, GravshipModuleSpec>> = {
  gravcore: {
    id: 'gravcore',
    name: 'Gravcore Drive',
    tiers: [
      {
        tier: 1,
        cost: { steel: 140, plasteel: 20, component: 4 },
        requiredTech: 'electricity',
        summary: 'Base Gravcore: 22 tile jump radius, 100 max hull, +20 safety.',
      },
      {
        tier: 2,
        cost: { steel: 180, plasteel: 45, component: 6, bioferrite: 16 },
        requiredTech: 'fabrication',
        summary: 'Tuned Gravcore: 36 tile jump radius, 140 max hull, +36 safety.',
      },
      {
        tier: 3,
        cost: { plasteel: 80, component: 10, bioferrite: 40 },
        requiredTech: 'transport_pods',
        summary: 'Archotech Gravcore: 54 tile jump radius, 180 max hull, +54 safety.',
      },
    ],
  },
  thrusters: {
    id: 'thrusters',
    name: 'Grav-Thruster Array',
    tiers: [
      {
        tier: 1,
        cost: { steel: 110, component: 3, chemfuel: 40 },
        requiredTech: 'electricity',
        summary: 'Standard Thrusters: 5.0 Chemfuel/tile round-trip burn, +4 tile range.',
      },
      {
        tier: 2,
        cost: { steel: 140, plasteel: 25, component: 5, chemfuel: 60 },
        requiredTech: 'fabrication',
        summary: 'Vectored Thrusters: 4.2 Chemfuel/tile burn, +8 tile range, -1d on long hops.',
      },
      {
        tier: 3,
        cost: { plasteel: 55, component: 8, bioferrite: 24 },
        requiredTech: 'transport_pods',
        summary: 'Pulse-Void Thrusters: 3.5 Chemfuel/tile burn, +14 tile range, -1d travel.',
      },
    ],
  },
  chemfuel_tank: {
    id: 'chemfuel_tank',
    name: 'Pressurized Chemfuel Tank',
    tiers: [
      {
        tier: 1,
        cost: { steel: 90, component: 2 },
        requiredTech: 'electricity',
        summary: '220 Chemfuel capacity.',
      },
      {
        tier: 2,
        cost: { steel: 130, plasteel: 18, component: 3 },
        requiredTech: 'fabrication',
        summary: '380 Chemfuel capacity.',
      },
      {
        tier: 3,
        cost: { plasteel: 40, component: 5, bioferrite: 14 },
        requiredTech: 'transport_pods',
        summary: '600 Chemfuel capacity.',
      },
    ],
  },
  crew_cabins: {
    id: 'crew_cabins',
    name: 'Pressurized Crew Cabins',
    tiers: [
      {
        tier: 1,
        cost: { steel: 80, wood: 60, component: 2 },
        requiredTech: 'electricity',
        summary: 'Berths for 2 expedition colonists, +8 safety.',
      },
      {
        tier: 2,
        cost: { steel: 120, plasteel: 15, component: 4 },
        requiredTech: 'fabrication',
        summary: 'Berths for 4 expedition colonists, +16 safety.',
      },
      {
        tier: 3,
        cost: { plasteel: 35, component: 6, bioferrite: 12 },
        requiredTech: 'transport_pods',
        summary: 'Berths for 6 expedition colonists, +24 safety.',
      },
    ],
  },
};

// ── ODYSSEY FRONTIER LANDMARK CATALOG ────────────────────────────────────────

export interface OdysseyLandmarkSpec {
  readonly id: OdysseyLandmarkId;
  readonly name: string;
  readonly distanceTiles: number;
  readonly baseTripDays: number;
  readonly minCrew: number;
  readonly hazardRating: number;
  readonly cooldownDays: number;
  readonly baseSalvage: Readonly<ColonyResourceMap>;
  readonly bonusDarkResearch: number;
  readonly description: string;
}

export const ODYSSEY_LANDMARK_CATALOG: Readonly<Record<OdysseyLandmarkId, OdysseyLandmarkSpec>> = {
  sunken_mech_vault: {
    id: 'sunken_mech_vault',
    name: 'Sunken Mech Vault',
    distanceTiles: 18,
    baseTripDays: 3,
    minCrew: 2,
    hazardRating: 52,
    cooldownDays: 8,
    baseSalvage: { plasteel: 26, component: 3, steel: 70, silver: 120 },
    bonusDarkResearch: 0,
    description: 'Flooded mechanoid bunker rich in plasteel plating and intact industrial components.',
  },
  glacial_reliquary: {
    id: 'glacial_reliquary',
    name: 'Glacial Reliquary',
    distanceTiles: 24,
    baseTripDays: 4,
    minCrew: 2,
    hazardRating: 48,
    cooldownDays: 9,
    baseSalvage: { medicine: 10, component: 3, silver: 180 },
    bonusDarkResearch: 18,
    description: 'Cryo-sealed frontier monastery preserving glitterworld medicine and ancient data tablets.',
  },
  volcanic_bioferrite_vent: {
    id: 'volcanic_bioferrite_vent',
    name: 'Volcanic Bioferrite Vent',
    distanceTiles: 30,
    baseTripDays: 4,
    minCrew: 3,
    hazardRating: 66,
    cooldownDays: 10,
    baseSalvage: { bioferrite: 24, chemfuel: 75, plasteel: 20, steel: 55 },
    bonusDarkResearch: 10,
    description: 'Superheated basalt fissure venting crystalline bioferrite crust and raw hydrocarbon pockets.',
  },
  sky_dock_derelict: {
    id: 'sky_dock_derelict',
    name: 'Sky-Dock Derelict',
    distanceTiles: 38,
    baseTripDays: 5,
    minCrew: 3,
    hazardRating: 74,
    cooldownDays: 12,
    baseSalvage: { component: 6, plasteel: 38, chemfuel: 90, silver: 220 },
    bonusDarkResearch: 12,
    description: 'High-altitude orbital tether hulk with salvageable flight components and fuel cells.',
  },
  archon_observatory: {
    id: 'archon_observatory',
    name: 'Archon Observatory',
    distanceTiles: 48,
    baseTripDays: 6,
    minCrew: 4,
    hazardRating: 86,
    cooldownDays: 14,
    baseSalvage: { bioferrite: 34, plasteel: 48, component: 7, silver: 260 },
    bonusDarkResearch: 36,
    description: 'Apex archotech spire overlooking the rim; extreme hazard yielding rare bioferrite and void telemetry.',
  },
};

// ── STATE INTERFACES ─────────────────────────────────────────────────────────

export interface ContainmentCellState {
  readonly uid: string;
  readonly x: number;
  readonly y: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly reinforcementLevel: number;
  readonly hasHarvester: boolean;
  readonly hasInhibitor: boolean;
  readonly entityId: AnomalyEntityId | null;
  readonly capturedDay: number | null;
  readonly lastStudiedDay: number;
  readonly agitation: number;
}

export interface AnomalyIncidentRecord {
  readonly day: number;
  readonly cellUid: string;
  readonly entityId: AnomalyEntityId;
  readonly kind: 'escape_breach' | 'power_loss_alarm';
  readonly severity: 'low' | 'moderate' | 'high' | 'critical';
  readonly summary: string;
}

export interface VoidMonolithState {
  readonly level: 0 | 1 | 2 | 3;
  readonly awakenedDay: number | null;
  readonly darkResearch: number;
  readonly totalDarkResearchEarned: number;
  readonly totalBioferriteHarvested: number;
  readonly totalStudiesCompleted: number;
  readonly totalEscapes: number;
  readonly unlockedProjects: readonly DarkResearchProjectId[];
}

export interface GravshipCrewMember {
  readonly colonistId: string;
  readonly name: string;
  readonly combatSkill: number;
  readonly intelSkill: number;
}

export interface ActiveGravshipExpedition {
  readonly id: string;
  readonly landmarkId: OdysseyLandmarkId;
  readonly departDay: number;
  readonly returnDay: number;
  readonly chemfuelSpent: number;
  readonly mealsSpent: number;
  readonly medicineSpent: number;
  readonly crew: readonly GravshipCrewMember[];
}

export interface ExpeditionReport {
  readonly id: string;
  readonly landmarkId: OdysseyLandmarkId;
  readonly departDay: number;
  readonly returnDay: number;
  readonly outcome: ExpeditionOutcome;
  readonly chemfuelSpent: number;
  readonly hullDamageTaken: number;
  readonly injuredCrewIds: readonly string[];
  readonly salvage: Readonly<ColonyResourceMap>;
  readonly darkResearchGained: number;
  readonly summary: string;
}

export interface GravshipState {
  readonly modules: Readonly<Record<GravshipModuleId, number>>;
  readonly hull: number;
  readonly maxHull: number;
  readonly fuelChemfuel: number;
  readonly cooldownUntilDay: number;
  readonly activeExpedition: ActiveGravshipExpedition | null;
  readonly totalHopsCompleted: number;
}

export interface LandmarkTrackerState {
  readonly id: OdysseyLandmarkId;
  readonly visits: number;
  readonly cooldownUntilDay: number;
  readonly lastOutcome: ExpeditionOutcome | null;
}

export interface AnomalyChronicleEntry {
  readonly day: number;
  readonly category: AnomalyChronicleCategory;
  readonly text: string;
}

export interface AnomalyOdysseyState {
  readonly seed: number;
  readonly rngState: number;
  readonly day: number;
  readonly nextUid: number;
  readonly monolith: VoidMonolithState;
  readonly cells: readonly ContainmentCellState[];
  readonly darkStudyBenches: number;
  readonly gravship: GravshipState;
  readonly landmarks: readonly LandmarkTrackerState[];
  readonly recentIncidents: readonly AnomalyIncidentRecord[];
  readonly recentExpeditions: readonly ExpeditionReport[];
  readonly chronicle: readonly AnomalyChronicleEntry[];
}

// ── COMPUTED METRICS & DIGESTS ───────────────────────────────────────────────

export interface CellContainmentMetrics {
  readonly cellUid: string;
  readonly entityId: AnomalyEntityId | null;
  readonly effectiveContainmentStrength: number;
  readonly requiredContainment: number;
  readonly dailyEscapeRiskPct: number;
  readonly meanTimeBetweenEscapesDays: number;
  readonly expectedBioferritePerDay: number;
  readonly powerLossSpiked: boolean;
}

export interface GravshipComputedSpecs {
  readonly launchReady: boolean;
  readonly missingModules: readonly GravshipModuleId[];
  readonly maxRangeTiles: number;
  readonly fuelCapacity: number;
  readonly fuelPerTile: number;
  readonly maxCrew: number;
  readonly maxHull: number;
  readonly hullPct: number;
  readonly safetyRating: number;
  readonly travelDayReduction: number;
  readonly dockedPowerW: number;
}

export interface AnomalyOdysseyTickDelta {
  readonly day: number;
  readonly bioferriteHarvested: number;
  readonly escapedEntities: readonly AnomalyIncidentRecord[];
  readonly completedExpedition: ExpeditionReport | null;
  readonly powerLossWarning: boolean;
}

export interface AnomalyOdysseyAiMindDigest {
  readonly headline: string;
  readonly anomalySummary: string;
  readonly containmentSummary: string;
  readonly odysseySummary: string;
  readonly alerts: readonly string[];
  readonly recommendations: readonly string[];
  readonly plainText: string;
}

// ── ACTION RESULT TYPES ──────────────────────────────────────────────────────

export interface ActionResult {
  readonly ok: boolean;
  readonly reason?: string;
  readonly state: AnomalyOdysseyState;
  readonly resources: ColonyResourceMap;
}

export interface BuildCellResult extends ActionResult {
  readonly cellUid?: string;
}

export interface StudyResult extends ActionResult {
  readonly darkResearchGained?: number;
}

export interface LaunchExpeditionResult extends ActionResult {
  readonly expeditionId?: string;
  readonly chemfuelSpent?: number;
  readonly mealsSpent?: number;
  readonly medicineSpent?: number;
  readonly returnDay?: number;
}

export interface TickResult {
  readonly state: AnomalyOdysseyState;
  readonly resources: ColonyResourceMap;
  readonly delta: AnomalyOdysseyTickDelta;
}

// ── DETERMINISTIC PRNG (ZERO NON-DETERMINISTIC RNG) ──────────────────────────

function normalizeSeed(seed: number): number {
  const n = Math.floor(Number.isFinite(seed) ? seed : 1337) >>> 0;
  return n === 0 ? 0x9e3779b9 : n;
}

/** Pure Mulberry32 step returning next rngState and float in [0, 1). */
function nextRandom(rngState: number): { readonly nextState: number; readonly value: number } {
  const nextState = (rngState + 0x6d2b79f5) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { nextState, value };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return n < min ? min : n > max ? max : n;
}

// ── RESOURCE HELPERS (STRICT CONSERVATION, ZERO FREEBIES) ────────────────────

function cloneResources(resources: ColonyResourceMap): ColonyResourceMap {
  const out: ColonyResourceMap = {};
  for (const key of Object.keys(resources) as FrontierResourceKey[]) {
    const v = resources[key];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      out[key] = round2(v);
    }
  }
  return out;
}

function checkAffordability(
  resources: ColonyResourceMap,
  cost: Readonly<ColonyResourceMap>
): string | null {
  for (const key of Object.keys(cost) as FrontierResourceKey[]) {
    const need = cost[key] ?? 0;
    if (need <= 0) continue;
    const have = resources[key] ?? 0;
    if (have + 1e-9 < need) {
      return `Insufficient ${key}: need ${need}, have ${round2(have)}`;
    }
  }
  return null;
}

function deductResources(
  resources: ColonyResourceMap,
  cost: Readonly<ColonyResourceMap>
): ColonyResourceMap {
  const next = cloneResources(resources);
  for (const key of Object.keys(cost) as FrontierResourceKey[]) {
    const need = cost[key] ?? 0;
    if (need <= 0) continue;
    const remaining = round2(Math.max(0, (next[key] ?? 0) - need));
    if (remaining > 0) {
      next[key] = remaining;
    } else {
      delete next[key];
    }
  }
  return next;
}

function addResources(
  resources: ColonyResourceMap,
  gain: Readonly<ColonyResourceMap>
): ColonyResourceMap {
  const next = cloneResources(resources);
  for (const key of Object.keys(gain) as FrontierResourceKey[]) {
    const amt = gain[key] ?? 0;
    if (amt <= 0) continue;
    next[key] = round2((next[key] ?? 0) + amt);
  }
  return next;
}

export function getResourceBundleSilverValue(bundle: Readonly<ColonyResourceMap>): number {
  let total = 0;
  for (const key of Object.keys(bundle) as FrontierResourceKey[]) {
    const qty = bundle[key] ?? 0;
    if (qty > 0) {
      total += qty * (RESOURCE_SILVER_VALUES[key] ?? 0);
    }
  }
  return round2(total);
}

export function computeSalvageBundle(
  buildCost: Readonly<ColonyResourceMap>
): ColonyResourceMap {
  const out: ColonyResourceMap = {};
  for (const key of Object.keys(buildCost) as FrontierResourceKey[]) {
    const amt = buildCost[key] ?? 0;
    const recovered = Math.floor(amt * SALVAGE_RECOVERY_RATIO);
    if (recovered > 0) {
      out[key] = recovered;
    }
  }
  return out;
}

export function getAnomalyStructureBuildCostSilver(id: AnomalyStructureId): number {
  return getResourceBundleSilverValue(ANOMALY_STRUCTURE_CATALOG[id].buildCost);
}

export function getAnomalyStructureSalvageSilver(id: AnomalyStructureId): number {
  return getResourceBundleSilverValue(
    computeSalvageBundle(ANOMALY_STRUCTURE_CATALOG[id].buildCost)
  );
}

function appendChronicle(
  chronicle: readonly AnomalyChronicleEntry[],
  day: number,
  category: AnomalyChronicleCategory,
  text: string
): readonly AnomalyChronicleEntry[] {
  const next = [...chronicle, { day, category, text }];
  return next.length > MAX_RETAINED_CHRONICLE
    ? next.slice(next.length - MAX_RETAINED_CHRONICLE)
    : next;
}

function appendIncident(
  incidents: readonly AnomalyIncidentRecord[],
  record: AnomalyIncidentRecord
): readonly AnomalyIncidentRecord[] {
  const next = [...incidents, record];
  return next.length > MAX_RETAINED_INCIDENTS
    ? next.slice(next.length - MAX_RETAINED_INCIDENTS)
    : next;
}

function appendExpeditionReport(
  reports: readonly ExpeditionReport[],
  report: ExpeditionReport
): readonly ExpeditionReport[] {
  const next = [...reports, report];
  return next.length > MAX_RETAINED_EXPEDITIONS
    ? next.slice(next.length - MAX_RETAINED_EXPEDITIONS)
    : next;
}

// ── INITIALIZATION ───────────────────────────────────────────────────────────

export function createInitialAnomalyOdysseyState(opts?: {
  seed?: number;
  day?: number;
}): AnomalyOdysseyState {
  const seed = normalizeSeed(opts?.seed ?? 3704);
  const day = Math.max(1, Math.floor(opts?.day ?? 1));
  return {
    seed,
    rngState: seed,
    day,
    nextUid: 1,
    monolith: {
      level: 0,
      awakenedDay: null,
      darkResearch: 0,
      totalDarkResearchEarned: 0,
      totalBioferriteHarvested: 0,
      totalStudiesCompleted: 0,
      totalEscapes: 0,
      unlockedProjects: [],
    },
    cells: [],
    darkStudyBenches: 0,
    gravship: {
      modules: {
        gravcore: 0,
        thrusters: 0,
        chemfuel_tank: 0,
        crew_cabins: 0,
      },
      hull: 0,
      maxHull: 0,
      fuelChemfuel: 0,
      cooldownUntilDay: 0,
      activeExpedition: null,
      totalHopsCompleted: 0,
    },
    landmarks: ODYSSEY_LANDMARK_IDS.map((id) => ({
      id,
      visits: 0,
      cooldownUntilDay: 0,
      lastOutcome: null,
    })),
    recentIncidents: [],
    recentExpeditions: [],
    chronicle: [
      {
        day,
        category: 'monolith',
        text: 'Ancient Void Monolith stands dormant at the colony perimeter; Gravship berth lies empty.',
      },
    ],
  };
}

// ── POWER DRAW & CONTAINMENT METRICS ─────────────────────────────────────────

export function getTotalAnomalyOdysseyPowerDrawW(state: AnomalyOdysseyState): number {
  let total = state.darkStudyBenches * DARK_STUDY_BENCH_POWER_W;
  for (const cell of state.cells) {
    total += CONTAINMENT_CELL_POWER_W;
    if (cell.hasHarvester) total += BIOFERRITE_HARVESTER_POWER_W;
    if (cell.hasInhibitor) total += ELECTRIC_INHIBITOR_POWER_W;
  }
  const specs = getGravshipSpecs(state);
  if (specs.launchReady && state.gravship.activeExpedition === null) {
    total += GRAVSHIP_DOCKED_POWER_W;
  }
  return total;
}

export function calculateCellContainmentMetrics(
  state: AnomalyOdysseyState,
  cell: ContainmentCellState,
  opts?: { gridPowered?: boolean }
): CellContainmentMetrics {
  const gridPowered = opts?.gridPowered ?? true;
  const monolithSpec = MONOLITH_LEVEL_SPECS[state.monolith.level];
  const hasReinforcementTech = state.monolith.unlockedProjects.includes(
    'containment_reinforcement'
  );
  const hasBioferriteShaping = state.monolith.unlockedProjects.includes(
    'bioferrite_shaping'
  );

  const hpFactor = clamp(cell.hp / Math.max(1, cell.maxHp), 0.25, 1.0);
  const structuralBase =
    CONTAINMENT_CELL_BASE_STRENGTH +
    cell.reinforcementLevel * REINFORCEMENT_STRENGTH_PER_LEVEL;

  let effectiveStrength: number;
  if (gridPowered) {
    const poweredBonus =
      (cell.hasInhibitor ? ELECTRIC_INHIBITOR_BONUS_STRENGTH : 0) +
      (hasReinforcementTech ? 12 : 0);
    effectiveStrength = round2((structuralBase + poweredBonus) * hpFactor);
  } else {
    // Power loss disables magnetic locks, inhibitors, and reinforcement field
    effectiveStrength = round2(
      structuralBase * POWER_LOSS_CONTAINMENT_MULTIPLIER * hpFactor
    );
  }

  if (cell.entityId === null) {
    return {
      cellUid: cell.uid,
      entityId: null,
      effectiveContainmentStrength: effectiveStrength,
      requiredContainment: 0,
      dailyEscapeRiskPct: 0,
      meanTimeBetweenEscapesDays: 999,
      expectedBioferritePerDay: 0,
      powerLossSpiked: false,
    };
  }

  const entitySpec = ANOMALY_ENTITY_CATALOG[cell.entityId];
  const harvesterPressure = cell.hasHarvester ? HARVESTER_AGITATION_PRESSURE : 0;
  const requiredContainment = round2(
    entitySpec.minContainment +
      harvesterPressure +
      monolithSpec.ambientVoidPressure +
      cell.agitation
  );

  const margin = effectiveStrength - requiredContainment;
  let riskPct: number;
  if (margin >= 25) {
    riskPct = 1.5;
  } else if (margin >= 0) {
    // Smoothly scales from 6.5% at margin 0 down to 1.5% at margin 25
    riskPct = 6.5 - (margin / 25) * 5.0;
  } else {
    // Deficit ramps escape risk steeply: 6.5% + 1.15% per point of deficit
    riskPct = 6.5 + Math.abs(margin) * 1.15;
  }

  const powerLossSpiked = !gridPowered;
  if (powerLossSpiked) {
    riskPct += POWER_LOSS_ESCAPE_SPIKE_PCT;
  }

  const dailyEscapeRiskPct = round2(clamp(riskPct, 1, 95));
  const mtbe = round2(100 / dailyEscapeRiskPct);

  const expectedBioferritePerDay =
    gridPowered && cell.hasHarvester
      ? round2(
          entitySpec.bioferritePerDay *
            monolithSpec.bioferriteMultiplier *
            (hasBioferriteShaping ? 1.2 : 1.0)
        )
      : 0;

  return {
    cellUid: cell.uid,
    entityId: cell.entityId,
    effectiveContainmentStrength: effectiveStrength,
    requiredContainment,
    dailyEscapeRiskPct,
    meanTimeBetweenEscapesDays: mtbe,
    expectedBioferritePerDay,
    powerLossSpiked,
  };
}

// ── ANOMALY ACTIONS: MONOLITH, CONTAINMENT, STUDY, DARK RESEARCH ─────────────

export function awakenVoidMonolith(
  state: AnomalyOdysseyState,
  opts: {
    resources: ColonyResourceMap;
    researcherName?: string;
  }
): ActionResult {
  const resources = cloneResources(opts.resources);
  if (state.monolith.level >= MONOLITH_MAX_LEVEL) {
    return {
      ok: false,
      reason: `Void Monolith is already at maximum level (${MONOLITH_MAX_LEVEL}).`,
      state,
      resources,
    };
  }

  const nextLevel = (state.monolith.level + 1) as 1 | 2 | 3;
  const spec = MONOLITH_LEVEL_SPECS[nextLevel];

  if (state.monolith.darkResearch < spec.requiredDarkResearch) {
    return {
      ok: false,
      reason: `Requires ${spec.requiredDarkResearch} Dark Research (have ${round2(state.monolith.darkResearch)}).`,
      state,
      resources,
    };
  }

  if (state.monolith.totalStudiesCompleted < spec.requiredStudiesCompleted) {
    return {
      ok: false,
      reason: `Requires ${spec.requiredStudiesCompleted} completed anomaly studies (have ${state.monolith.totalStudiesCompleted}).`,
      state,
      resources,
    };
  }

  const affordErr = checkAffordability(resources, spec.upgradeCost);
  if (affordErr) {
    return { ok: false, reason: affordErr, state, resources };
  }

  const nextResources = deductResources(resources, spec.upgradeCost);
  const actor = opts.researcherName ?? 'Colony researcher';
  const nextState: AnomalyOdysseyState = {
    ...state,
    monolith: {
      ...state.monolith,
      level: nextLevel,
      awakenedDay: state.monolith.awakenedDay ?? state.day,
      darkResearch: round2(state.monolith.darkResearch - spec.requiredDarkResearch),
    },
    chronicle: appendChronicle(
      state.chronicle,
      state.day,
      'monolith',
      `${actor} awakened the Void Monolith to ${spec.label}.`
    ),
  };

  return { ok: true, state: nextState, resources: nextResources };
}

export function buildContainmentCell(
  state: AnomalyOdysseyState,
  opts: {
    x: number;
    y: number;
    resources: ColonyResourceMap;
    unlockedTechs?: UnlockedTechInput;
  }
): BuildCellResult {
  const resources = cloneResources(opts.resources);
  const spec = ANOMALY_STRUCTURE_CATALOG.containment_cell;
  if (spec.requiredTech && opts.unlockedTechs !== undefined) {
    const unlocked = normalizeUnlockedTechs(opts.unlockedTechs);
    if (!unlocked.has(spec.requiredTech)) {
      return {
        ok: false,
        reason: `Containment Cell requires tech: ${spec.requiredTech}.`,
        state,
        resources,
      };
    }
  }

  const affordErr = checkAffordability(resources, spec.buildCost);
  if (affordErr) {
    return { ok: false, reason: affordErr, state, resources };
  }

  const uid = `cell_${state.nextUid}`;
  const nextCell: ContainmentCellState = {
    uid,
    x: Math.floor(opts.x),
    y: Math.floor(opts.y),
    hp: 100,
    maxHp: 100,
    reinforcementLevel: 0,
    hasHarvester: false,
    hasInhibitor: false,
    entityId: null,
    capturedDay: null,
    lastStudiedDay: 0,
    agitation: 0,
  };

  const nextResources = deductResources(resources, spec.buildCost);
  const nextState: AnomalyOdysseyState = {
    ...state,
    nextUid: state.nextUid + 1,
    cells: [...state.cells, nextCell],
    chronicle: appendChronicle(
      state.chronicle,
      state.day,
      'containment',
      `Constructed Containment Cell ${uid} at (${nextCell.x}, ${nextCell.y}).`
    ),
  };

  return { ok: true, cellUid: uid, state: nextState, resources: nextResources };
}

export function installCellAttachment(
  state: AnomalyOdysseyState,
  opts: {
    cellUid: string;
    attachment: 'bioferrite_harvester' | 'electric_inhibitor' | 'reinforcement';
    resources: ColonyResourceMap;
    unlockedTechs?: UnlockedTechInput;
  }
): ActionResult {
  const resources = cloneResources(opts.resources);
  const idx = state.cells.findIndex((c) => c.uid === opts.cellUid);
  if (idx < 0) {
    return {
      ok: false,
      reason: `Containment Cell ${opts.cellUid} not found.`,
      state,
      resources,
    };
  }
  const cell = state.cells[idx];

  let cost: Readonly<ColonyResourceMap>;
  let requiredTech: DeepTechId | undefined;
  let updatedCell: ContainmentCellState;
  let label: string;

  if (opts.attachment === 'bioferrite_harvester') {
    if (cell.hasHarvester) {
      return { ok: false, reason: `${cell.uid} already has a Bioferrite Harvester.`, state, resources };
    }
    cost = ANOMALY_STRUCTURE_CATALOG.bioferrite_harvester.buildCost;
    requiredTech = ANOMALY_STRUCTURE_CATALOG.bioferrite_harvester.requiredTech;
    updatedCell = { ...cell, hasHarvester: true };
    label = 'Bioferrite Harvester';
  } else if (opts.attachment === 'electric_inhibitor') {
    if (cell.hasInhibitor) {
      return { ok: false, reason: `${cell.uid} already has an Electric Inhibitor.`, state, resources };
    }
    cost = ANOMALY_STRUCTURE_CATALOG.electric_inhibitor.buildCost;
    requiredTech = ANOMALY_STRUCTURE_CATALOG.electric_inhibitor.requiredTech;
    updatedCell = { ...cell, hasInhibitor: true };
    label = 'Electric Inhibitor';
  } else {
    if (cell.reinforcementLevel >= REINFORCEMENT_MAX_LEVEL) {
      return {
        ok: false,
        reason: `${cell.uid} is already at max reinforcement level (${REINFORCEMENT_MAX_LEVEL}).`,
        state,
        resources,
      };
    }
    cost = CONTAINMENT_REINFORCEMENT_COST;
    requiredTech = 'electricity';
    updatedCell = { ...cell, reinforcementLevel: cell.reinforcementLevel + 1 };
    label = `Bioferrite Wall Reinforcement (Lv ${updatedCell.reinforcementLevel})`;
  }

  if (requiredTech && opts.unlockedTechs !== undefined) {
    const unlocked = normalizeUnlockedTechs(opts.unlockedTechs);
    if (!unlocked.has(requiredTech)) {
      return { ok: false, reason: `${label} requires tech: ${requiredTech}.`, state, resources };
    }
  }

  const affordErr = checkAffordability(resources, cost);
  if (affordErr) {
    return { ok: false, reason: affordErr, state, resources };
  }

  const nextCells = state.cells.map((c, i) => (i === idx ? updatedCell : c));
  const nextResources = deductResources(resources, cost);
  const nextState: AnomalyOdysseyState = {
    ...state,
    cells: nextCells,
    chronicle: appendChronicle(
      state.chronicle,
      state.day,
      'containment',
      `Installed ${label} on Containment Cell ${cell.uid}.`
    ),
  };

  return { ok: true, state: nextState, resources: nextResources };
}

export function buildDarkStudyBench(
  state: AnomalyOdysseyState,
  opts: {
    resources: ColonyResourceMap;
    unlockedTechs?: UnlockedTechInput;
  }
): ActionResult {
  const resources = cloneResources(opts.resources);
  const spec = ANOMALY_STRUCTURE_CATALOG.dark_study_bench;
  if (spec.requiredTech && opts.unlockedTechs !== undefined) {
    const unlocked = normalizeUnlockedTechs(opts.unlockedTechs);
    if (!unlocked.has(spec.requiredTech)) {
      return { ok: false, reason: `Dark Study Bench requires tech: ${spec.requiredTech}.`, state, resources };
    }
  }
  const affordErr = checkAffordability(resources, spec.buildCost);
  if (affordErr) {
    return { ok: false, reason: affordErr, state, resources };
  }
  const nextResources = deductResources(resources, spec.buildCost);
  const nextState: AnomalyOdysseyState = {
    ...state,
    darkStudyBenches: state.darkStudyBenches + 1,
    chronicle: appendChronicle(
      state.chronicle,
      state.day,
      'dark_research',
      `Built Dark Study Bench #${state.darkStudyBenches + 1} (+25% Dark Research yield when powered).`
    ),
  };
  return { ok: true, state: nextState, resources: nextResources };
}

export function deconstructContainmentCell(
  state: AnomalyOdysseyState,
  opts: {
    cellUid: string;
    resources: ColonyResourceMap;
  }
): ActionResult {
  const resources = cloneResources(opts.resources);
  const cell = state.cells.find((c) => c.uid === opts.cellUid);
  if (!cell) {
    return { ok: false, reason: `Containment Cell ${opts.cellUid} not found.`, state, resources };
  }
  if (cell.entityId !== null) {
    return {
      ok: false,
      reason: `Cannot deconstruct occupied cell ${cell.uid} holding ${cell.entityId}.`,
      state,
      resources,
    };
  }

  let nextResources = addResources(
    resources,
    computeSalvageBundle(ANOMALY_STRUCTURE_CATALOG.containment_cell.buildCost)
  );
  if (cell.hasHarvester) {
    nextResources = addResources(
      nextResources,
      computeSalvageBundle(ANOMALY_STRUCTURE_CATALOG.bioferrite_harvester.buildCost)
    );
  }
  if (cell.hasInhibitor) {
    nextResources = addResources(
      nextResources,
      computeSalvageBundle(ANOMALY_STRUCTURE_CATALOG.electric_inhibitor.buildCost)
    );
  }
  for (let i = 0; i < cell.reinforcementLevel; i += 1) {
    nextResources = addResources(
      nextResources,
      computeSalvageBundle(CONTAINMENT_REINFORCEMENT_COST)
    );
  }

  const nextState: AnomalyOdysseyState = {
    ...state,
    cells: state.cells.filter((c) => c.uid !== opts.cellUid),
    chronicle: appendChronicle(
      state.chronicle,
      state.day,
      'containment',
      `Deconstructed empty Containment Cell ${cell.uid} for partial salvage.`
    ),
  };

  return { ok: true, state: nextState, resources: nextResources };
}

export function repairContainmentCell(
  state: AnomalyOdysseyState,
  opts: {
    cellUid: string;
    resources: ColonyResourceMap;
  }
): ActionResult {
  const resources = cloneResources(opts.resources);
  const idx = state.cells.findIndex((c) => c.uid === opts.cellUid);
  if (idx < 0) {
    return { ok: false, reason: `Containment Cell ${opts.cellUid} not found.`, state, resources };
  }
  const cell = state.cells[idx];
  const missingHp = cell.maxHp - cell.hp;
  if (missingHp <= 0) {
    return { ok: false, reason: `Containment Cell ${cell.uid} is already at full integrity.`, state, resources };
  }
  const steelCost = Math.max(5, Math.ceil(missingHp * 0.4));
  const affordErr = checkAffordability(resources, { steel: steelCost });
  if (affordErr) {
    return { ok: false, reason: affordErr, state, resources };
  }
  const nextResources = deductResources(resources, { steel: steelCost });
  const nextCells = state.cells.map((c, i) => (i === idx ? { ...c, hp: c.maxHp } : c));
  const nextState: AnomalyOdysseyState = {
    ...state,
    cells: nextCells,
    chronicle: appendChronicle(
      state.chronicle,
      state.day,
      'containment',
      `Repaired Containment Cell ${cell.uid} to 100% integrity (${steelCost} Steel).`
    ),
  };
  return { ok: true, state: nextState, resources: nextResources };
}

export function captureAnomalyEntity(
  state: AnomalyOdysseyState,
  opts: {
    cellUid: string;
    entityId: AnomalyEntityId;
    resources: ColonyResourceMap;
    captorName?: string;
  }
): ActionResult {
  const resources = cloneResources(opts.resources);
  const spec = ANOMALY_ENTITY_CATALOG[opts.entityId];
  if (state.monolith.level < spec.minMonolithLevel) {
    return {
      ok: false,
      reason: `${spec.name} requires Void Monolith Level ${spec.minMonolithLevel} (currently Level ${state.monolith.level}).`,
      state,
      resources,
    };
  }

  const idx = state.cells.findIndex((c) => c.uid === opts.cellUid);
  if (idx < 0) {
    return { ok: false, reason: `Containment Cell ${opts.cellUid} not found.`, state, resources };
  }
  const cell = state.cells[idx];
  if (cell.entityId !== null) {
    return {
      ok: false,
      reason: `Containment Cell ${cell.uid} is already occupied by ${cell.entityId}.`,
      state,
      resources,
    };
  }
  if (cell.hp < 40) {
    return {
      ok: false,
      reason: `Containment Cell ${cell.uid} is too damaged (${cell.hp} HP); repair before capture.`,
      state,
      resources,
    };
  }

  const affordErr = checkAffordability(resources, spec.captureCost);
  if (affordErr) {
    return { ok: false, reason: affordErr, state, resources };
  }

  const nextResources = deductResources(resources, spec.captureCost);
  const nextCells = state.cells.map((c, i) =>
    i === idx
      ? {
          ...c,
          entityId: opts.entityId,
          capturedDay: state.day,
          lastStudiedDay: 0,
          agitation: 0,
        }
      : c
  );

  const actor = opts.captorName ?? 'Containment squad';
  const nextState: AnomalyOdysseyState = {
    ...state,
    cells: nextCells,
    chronicle: appendChronicle(
      state.chronicle,
      state.day,
      'containment',
      `${actor} subdued and secured a ${spec.name} inside ${cell.uid}.`
    ),
  };

  return { ok: true, state: nextState, resources: nextResources };
}

export function studyContainedAnomaly(
  state: AnomalyOdysseyState,
  opts: {
    cellUid: string;
    researcherSkill: number;
    researcherName?: string;
    gridPowered?: boolean;
    resources?: ColonyResourceMap;
  }
): StudyResult {
  const resources = cloneResources(opts.resources ?? {});
  const idx = state.cells.findIndex((c) => c.uid === opts.cellUid);
  if (idx < 0) {
    return { ok: false, reason: `Containment Cell ${opts.cellUid} not found.`, state, resources };
  }
  const cell = state.cells[idx];
  if (cell.entityId === null) {
    return { ok: false, reason: `Containment Cell ${cell.uid} is empty.`, state, resources };
  }
  if (cell.lastStudiedDay >= state.day) {
    return {
      ok: false,
      reason: `${cell.uid} was already studied today (Day ${state.day}); wait until next day.`,
      state,
      resources,
    };
  }

  const gridPowered = opts.gridPowered ?? true;
  const spec = ANOMALY_ENTITY_CATALOG[cell.entityId];
  const monolithSpec = MONOLITH_LEVEL_SPECS[state.monolith.level];
  const skillFactor = 0.7 + clamp(opts.researcherSkill, 0, 20) * 0.04; // 0.70 .. 1.50
  const benchFactor = gridPowered && state.darkStudyBenches > 0 ? 1.25 : 1.0;
  const projectFactor = state.monolith.unlockedProjects.includes('void_provocation')
    ? 1.2
    : 1.0;

  const darkResearchGained = round2(
    spec.darkResearchPerStudy *
      monolithSpec.darkResearchMultiplier *
      skillFactor *
      benchFactor *
      projectFactor
  );

  const nextCells = state.cells.map((c, i) =>
    i === idx
      ? {
          ...c,
          lastStudiedDay: state.day,
          agitation: clamp(c.agitation + 3, 0, 25),
        }
      : c
  );

  const actor = opts.researcherName ?? 'Researcher';
  const nextState: AnomalyOdysseyState = {
    ...state,
    cells: nextCells,
    monolith: {
      ...state.monolith,
      darkResearch: round2(state.monolith.darkResearch + darkResearchGained),
      totalDarkResearchEarned: round2(
        state.monolith.totalDarkResearchEarned + darkResearchGained
      ),
      totalStudiesCompleted: state.monolith.totalStudiesCompleted + 1,
    },
    chronicle: appendChronicle(
      state.chronicle,
      state.day,
      'dark_research',
      `${actor} studied ${spec.name} in ${cell.uid} (+${darkResearchGained} Dark Research).`
    ),
  };

  return { ok: true, darkResearchGained, state: nextState, resources };
}

export function unlockDarkResearchProject(
  state: AnomalyOdysseyState,
  opts: {
    projectId: DarkResearchProjectId;
    resources: ColonyResourceMap;
  }
): ActionResult {
  const resources = cloneResources(opts.resources);
  const spec = DARK_RESEARCH_CATALOG[opts.projectId];
  if (state.monolith.unlockedProjects.includes(opts.projectId)) {
    return { ok: false, reason: `${spec.name} is already unlocked.`, state, resources };
  }
  if (state.monolith.level < spec.minMonolithLevel) {
    return {
      ok: false,
      reason: `${spec.name} requires Void Monolith Level ${spec.minMonolithLevel}.`,
      state,
      resources,
    };
  }
  if (state.monolith.darkResearch < spec.darkResearchCost) {
    return {
      ok: false,
      reason: `Need ${spec.darkResearchCost} Dark Research (have ${round2(state.monolith.darkResearch)}).`,
      state,
      resources,
    };
  }
  const affordErr = checkAffordability(resources, { bioferrite: spec.bioferriteCost });
  if (affordErr) {
    return { ok: false, reason: affordErr, state, resources };
  }

  const nextResources = deductResources(resources, { bioferrite: spec.bioferriteCost });
  const nextState: AnomalyOdysseyState = {
    ...state,
    monolith: {
      ...state.monolith,
      darkResearch: round2(state.monolith.darkResearch - spec.darkResearchCost),
      unlockedProjects: [...state.monolith.unlockedProjects, opts.projectId],
    },
    chronicle: appendChronicle(
      state.chronicle,
      state.day,
      'dark_research',
      `Unlocked Dark Research: ${spec.name} (${spec.darkResearchCost} Dark Research, ${spec.bioferriteCost} Bioferrite).`
    ),
  };

  return { ok: true, state: nextState, resources: nextResources };
}

// ── ODYSSEY GRAVSHIP SPECS & ACTIONS ─────────────────────────────────────────

export function getGravshipSpecs(state: AnomalyOdysseyState): GravshipComputedSpecs {
  const m = state.gravship.modules;
  const missingModules = GRAVSHIP_MODULE_IDS.filter((id) => (m[id] ?? 0) < 1);
  const launchReady = missingModules.length === 0;

  const gravcoreRanges = [0, 22, 36, 54] as const;
  const gravcoreHulls = [0, 100, 140, 180] as const;
  const gravcoreSafety = [0, 20, 36, 54] as const;

  const thrusterRangeBonus = [0, 4, 8, 14] as const;
  const thrusterFuelPerTile = [6.0, 5.0, 4.2, 3.5] as const;
  const thrusterDayReduction = [0, 0, 1, 1] as const;

  const tankCapacities = [0, 220, 380, 600] as const;
  const cabinCrews = [0, 2, 4, 6] as const;
  const cabinSafety = [0, 8, 16, 24] as const;

  const gTier = clamp(m.gravcore ?? 0, 0, 3);
  const tTier = clamp(m.thrusters ?? 0, 0, 3);
  const fTier = clamp(m.chemfuel_tank ?? 0, 0, 3);
  const cTier = clamp(m.crew_cabins ?? 0, 0, 3);

  const voidShieldBonus = state.monolith.unlockedProjects.includes('grav_void_shielding')
    ? 10
    : 0;

  const maxRangeTiles = launchReady ? gravcoreRanges[gTier] + thrusterRangeBonus[tTier] : 0;
  const fuelCapacity = tankCapacities[fTier];
  const fuelPerTile = thrusterFuelPerTile[tTier];
  const maxCrew = cabinCrews[cTier];
  const maxHull = gravcoreHulls[gTier];
  const hullPct = maxHull > 0 ? round2((state.gravship.hull / maxHull) * 100) : 0;
  const safetyRating = launchReady
    ? gravcoreSafety[gTier] + cabinSafety[cTier] + voidShieldBonus
    : 0;

  return {
    launchReady,
    missingModules,
    maxRangeTiles,
    fuelCapacity,
    fuelPerTile,
    maxCrew,
    maxHull,
    hullPct,
    safetyRating,
    travelDayReduction: thrusterDayReduction[tTier],
    dockedPowerW: launchReady ? GRAVSHIP_DOCKED_POWER_W : 0,
  };
}

export function calculateGravshipFuelCost(
  distanceTiles: number,
  thrustersTier: number
): number {
  const thrusterFuelPerTile = [6.0, 5.0, 4.2, 3.5] as const;
  const rate = thrusterFuelPerTile[clamp(Math.floor(thrustersTier), 0, 3)];
  return round2(Math.max(1, distanceTiles) * rate);
}

export function calculateExpeditionTripDays(
  landmarkId: OdysseyLandmarkId,
  thrustersTier: number
): number {
  const spec = ODYSSEY_LANDMARK_CATALOG[landmarkId];
  const reduction = thrustersTier >= 2 ? 1 : 0;
  return Math.max(2, spec.baseTripDays - reduction);
}

export function installOrUpgradeGravshipModule(
  state: AnomalyOdysseyState,
  opts: {
    moduleId: GravshipModuleId;
    resources: ColonyResourceMap;
    unlockedTechs?: UnlockedTechInput;
  }
): ActionResult {
  const resources = cloneResources(opts.resources);
  if (state.gravship.activeExpedition !== null) {
    return {
      ok: false,
      reason: 'Cannot modify Gravship modules while an expedition is in flight.',
      state,
      resources,
    };
  }

  const currentTier = state.gravship.modules[opts.moduleId] ?? 0;
  if (currentTier >= GRAVSHIP_MAX_MODULE_TIER) {
    return {
      ok: false,
      reason: `${GRAVSHIP_MODULE_CATALOG[opts.moduleId].name} is already at max Tier ${GRAVSHIP_MAX_MODULE_TIER}.`,
      state,
      resources,
    };
  }

  const nextTier = (currentTier + 1) as 1 | 2 | 3;
  const tierSpec = GRAVSHIP_MODULE_CATALOG[opts.moduleId].tiers[nextTier - 1];

  if (tierSpec.requiredTech && opts.unlockedTechs !== undefined) {
    const unlocked = normalizeUnlockedTechs(opts.unlockedTechs);
    if (!unlocked.has(tierSpec.requiredTech)) {
      return {
        ok: false,
        reason: `${GRAVSHIP_MODULE_CATALOG[opts.moduleId].name} Tier ${nextTier} requires tech: ${tierSpec.requiredTech}.`,
        state,
        resources,
      };
    }
  }

  const affordErr = checkAffordability(resources, tierSpec.cost);
  if (affordErr) {
    return { ok: false, reason: affordErr, state, resources };
  }

  const nextResources = deductResources(resources, tierSpec.cost);
  const nextModules = {
    ...state.gravship.modules,
    [opts.moduleId]: nextTier,
  };

  const gravcoreHulls = [0, 100, 140, 180] as const;
  const nextMaxHull = gravcoreHulls[nextModules.gravcore];
  const hullGain = Math.max(0, nextMaxHull - state.gravship.maxHull);
  const nextHull =
    opts.moduleId === 'gravcore'
      ? Math.min(nextMaxHull, state.gravship.hull + hullGain)
      : state.gravship.hull;

  const nextState: AnomalyOdysseyState = {
    ...state,
    gravship: {
      ...state.gravship,
      modules: nextModules,
      maxHull: nextMaxHull,
      hull: nextHull,
    },
    chronicle: appendChronicle(
      state.chronicle,
      state.day,
      'gravship',
      `${currentTier === 0 ? 'Installed' : 'Upgraded'} Gravship ${GRAVSHIP_MODULE_CATALOG[opts.moduleId].name} to Tier ${nextTier}.`
    ),
  };

  return { ok: true, state: nextState, resources: nextResources };
}

export function refuelGravship(
  state: AnomalyOdysseyState,
  opts: {
    amountChemfuel: number;
    resources: ColonyResourceMap;
  }
): ActionResult {
  const resources = cloneResources(opts.resources);
  if (state.gravship.activeExpedition !== null) {
    return { ok: false, reason: 'Cannot refuel Gravship while it is away on expedition.', state, resources };
  }
  const specs = getGravshipSpecs(state);
  if (specs.fuelCapacity <= 0) {
    return { ok: false, reason: 'Install a Pressurized Chemfuel Tank before refueling.', state, resources };
  }
  const room = round2(Math.max(0, specs.fuelCapacity - state.gravship.fuelChemfuel));
  if (room <= 0) {
    return { ok: false, reason: 'Gravship Chemfuel tank is already full.', state, resources };
  }
  const requested = round2(Math.min(room, Math.max(0, opts.amountChemfuel)));
  if (requested <= 0) {
    return { ok: false, reason: 'Refuel amount must be positive.', state, resources };
  }
  const affordErr = checkAffordability(resources, { chemfuel: requested });
  if (affordErr) {
    return { ok: false, reason: affordErr, state, resources };
  }

  const nextResources = deductResources(resources, { chemfuel: requested });
  const nextFuel = round2(state.gravship.fuelChemfuel + requested);
  const nextState: AnomalyOdysseyState = {
    ...state,
    gravship: {
      ...state.gravship,
      fuelChemfuel: nextFuel,
    },
    chronicle: appendChronicle(
      state.chronicle,
      state.day,
      'gravship',
      `Loaded ${requested} Chemfuel into Gravship tank (${nextFuel}/${specs.fuelCapacity}).`
    ),
  };

  return { ok: true, state: nextState, resources: nextResources };
}

export function repairGravshipHull(
  state: AnomalyOdysseyState,
  opts: {
    resources: ColonyResourceMap;
  }
): ActionResult {
  const resources = cloneResources(opts.resources);
  if (state.gravship.activeExpedition !== null) {
    return { ok: false, reason: 'Cannot repair Gravship while in flight.', state, resources };
  }
  if (state.gravship.maxHull <= 0) {
    return { ok: false, reason: 'Install a Gravcore before repairing hull.', state, resources };
  }
  const missingHull = round2(state.gravship.maxHull - state.gravship.hull);
  if (missingHull <= 0) {
    return { ok: false, reason: 'Gravship hull is already at 100% integrity.', state, resources };
  }

  const steelCost = Math.max(8, Math.ceil(missingHull * 0.8));
  const componentCost = missingHull >= 35 ? 1 : 0;
  const cost: ColonyResourceMap =
    componentCost > 0 ? { steel: steelCost, component: componentCost } : { steel: steelCost };

  const affordErr = checkAffordability(resources, cost);
  if (affordErr) {
    return { ok: false, reason: affordErr, state, resources };
  }

  const nextResources = deductResources(resources, cost);
  const nextState: AnomalyOdysseyState = {
    ...state,
    gravship: {
      ...state.gravship,
      hull: state.gravship.maxHull,
    },
    chronicle: appendChronicle(
      state.chronicle,
      state.day,
      'gravship',
      `Repaired Gravship hull to ${state.gravship.maxHull}/${state.gravship.maxHull} (${steelCost} Steel${componentCost > 0 ? ', 1 Component' : ''}).`
    ),
  };

  return { ok: true, state: nextState, resources: nextResources };
}

export function launchGravshipExpedition(
  state: AnomalyOdysseyState,
  opts: {
    landmarkId: OdysseyLandmarkId;
    crew: readonly GravshipCrewMember[];
    resources: ColonyResourceMap;
  }
): LaunchExpeditionResult {
  const resources = cloneResources(opts.resources);
  const specs = getGravshipSpecs(state);
  if (!specs.launchReady) {
    return {
      ok: false,
      reason: `Gravship incomplete; missing modules: ${specs.missingModules.join(', ')}.`,
      state,
      resources,
    };
  }
  if (state.gravship.activeExpedition !== null) {
    return {
      ok: false,
      reason: `Gravship is already on expedition to ${state.gravship.activeExpedition.landmarkId} (returns Day ${state.gravship.activeExpedition.returnDay}).`,
      state,
      resources,
    };
  }
  if (state.day < state.gravship.cooldownUntilDay) {
    return {
      ok: false,
      reason: `Gravship turnaround cooldown active until Day ${state.gravship.cooldownUntilDay}.`,
      state,
      resources,
    };
  }
  if (specs.hullPct < GRAVSHIP_MIN_LAUNCH_HULL_PCT) {
    return {
      ok: false,
      reason: `Gravship hull too damaged (${specs.hullPct}% < ${GRAVSHIP_MIN_LAUNCH_HULL_PCT}%); repair before launch.`,
      state,
      resources,
    };
  }

  const landmarkSpec = ODYSSEY_LANDMARK_CATALOG[opts.landmarkId];
  const tracker = state.landmarks.find((l) => l.id === opts.landmarkId);
  if (tracker && state.day < tracker.cooldownUntilDay) {
    return {
      ok: false,
      reason: `${landmarkSpec.name} is depleted/on cooldown until Day ${tracker.cooldownUntilDay}.`,
      state,
      resources,
    };
  }

  if (landmarkSpec.distanceTiles > specs.maxRangeTiles) {
    return {
      ok: false,
      reason: `${landmarkSpec.name} (${landmarkSpec.distanceTiles} tiles) exceeds Gravship max range (${specs.maxRangeTiles} tiles).`,
      state,
      resources,
    };
  }

  const uniqueCrewIds = new Set(opts.crew.map((c) => c.colonistId));
  if (uniqueCrewIds.size !== opts.crew.length) {
    return { ok: false, reason: 'Duplicate colonist IDs in Gravship crew manifest.', state, resources };
  }
  if (opts.crew.length < landmarkSpec.minCrew) {
    return {
      ok: false,
      reason: `${landmarkSpec.name} requires at least ${landmarkSpec.minCrew} crew (assigned ${opts.crew.length}).`,
      state,
      resources,
    };
  }
  if (opts.crew.length > specs.maxCrew) {
    return {
      ok: false,
      reason: `Crew cabins hold at most ${specs.maxCrew} colonists (assigned ${opts.crew.length}).`,
      state,
      resources,
    };
  }

  const chemfuelNeeded = calculateGravshipFuelCost(
    landmarkSpec.distanceTiles,
    state.gravship.modules.thrusters
  );
  if (state.gravship.fuelChemfuel + 1e-9 < chemfuelNeeded) {
    return {
      ok: false,
      reason: `Insufficient Gravship Chemfuel: need ${chemfuelNeeded}, tank has ${state.gravship.fuelChemfuel}.`,
      state,
      resources,
    };
  }

  const tripDays = calculateExpeditionTripDays(
    opts.landmarkId,
    state.gravship.modules.thrusters
  );
  const mealsNeeded = opts.crew.length * tripDays * GRAVSHIP_MEALS_PER_CREW_PER_DAY;
  const medicineNeeded = Math.max(1, Math.ceil(opts.crew.length / 2));

  const affordErr = checkAffordability(resources, {
    meal: mealsNeeded,
    medicine: medicineNeeded,
  });
  if (affordErr) {
    return { ok: false, reason: affordErr, state, resources };
  }

  const nextResources = deductResources(resources, {
    meal: mealsNeeded,
    medicine: medicineNeeded,
  });

  const expeditionId = `exp_${state.nextUid}`;
  const returnDay = state.day + tripDays;
  const activeExpedition: ActiveGravshipExpedition = {
    id: expeditionId,
    landmarkId: opts.landmarkId,
    departDay: state.day,
    returnDay,
    chemfuelSpent: chemfuelNeeded,
    mealsSpent: mealsNeeded,
    medicineSpent: medicineNeeded,
    crew: opts.crew.map((c) => ({
      colonistId: c.colonistId,
      name: c.name,
      combatSkill: clamp(Math.floor(c.combatSkill), 0, 20),
      intelSkill: clamp(Math.floor(c.intelSkill), 0, 20),
    })),
  };

  const nextState: AnomalyOdysseyState = {
    ...state,
    nextUid: state.nextUid + 1,
    gravship: {
      ...state.gravship,
      fuelChemfuel: round2(state.gravship.fuelChemfuel - chemfuelNeeded),
      activeExpedition,
    },
    chronicle: appendChronicle(
      state.chronicle,
      state.day,
      'expedition',
      `Gravship launched ${expeditionId} to ${landmarkSpec.name} (${opts.crew.length} crew, ${chemfuelNeeded} Chemfuel, returns Day ${returnDay}).`
    ),
  };

  return {
    ok: true,
    expeditionId,
    chemfuelSpent: chemfuelNeeded,
    mealsSpent: mealsNeeded,
    medicineSpent: medicineNeeded,
    returnDay,
    state: nextState,
    resources: nextResources,
  };
}

// ── DAILY SIMULATION TICK ────────────────────────────────────────────────────

function resolveGravshipExpedition(
  state: AnomalyOdysseyState,
  resources: ColonyResourceMap,
  day: number,
  rngStart: number
): {
  readonly nextState: AnomalyOdysseyState;
  readonly nextResources: ColonyResourceMap;
  readonly nextRng: number;
  readonly report: ExpeditionReport;
} {
  const exp = state.gravship.activeExpedition!;
  const spec = ODYSSEY_LANDMARK_CATALOG[exp.landmarkId];
  const shipSpecs = getGravshipSpecs(state);
  const hasVoidShield = state.monolith.unlockedProjects.includes('grav_void_shielding');

  const avgCombat =
    exp.crew.reduce((acc, c) => acc + c.combatSkill, 0) / Math.max(1, exp.crew.length);
  const avgIntel =
    exp.crew.reduce((acc, c) => acc + c.intelSkill, 0) / Math.max(1, exp.crew.length);
  const crewPower = avgCombat * 2.1 + avgIntel * 1.1 + exp.crew.length * 4;

  const r1 = nextRandom(rngStart);
  let rng = r1.nextState;
  const variance = (r1.value - 0.5) * 24; // [-12, +12]
  const score = shipSpecs.safetyRating + crewPower - spec.hazardRating + variance;

  let outcome: ExpeditionOutcome;
  let salvageMult: number;
  let baseHullDamage: number;
  let injuryChance: number;

  if (score >= 28) {
    outcome = 'triumph';
    salvageMult = 1.25;
    baseHullDamage = 6;
    injuryChance = 0.05;
  } else if (score >= 4) {
    outcome = 'success';
    salvageMult = 1.0;
    baseHullDamage = 14;
    injuryChance = 0.18;
  } else if (score >= -16) {
    outcome = 'rough_return';
    salvageMult = 0.6;
    baseHullDamage = 28;
    injuryChance = 0.45;
  } else {
    outcome = 'aborted_damaged';
    salvageMult = 0.2;
    baseHullDamage = 44;
    injuryChance = 0.7;
  }

  const hullDamageTaken = Math.max(
    2,
    Math.round(baseHullDamage * (hasVoidShield ? 0.75 : 1.0))
  );

  const injuredCrewIds: string[] = [];
  for (const member of exp.crew) {
    const rInjury = nextRandom(rng);
    rng = rInjury.nextState;
    if (rInjury.value < injuryChance) {
      injuredCrewIds.push(member.colonistId);
    }
  }

  const salvage: ColonyResourceMap = {};
  for (const key of Object.keys(spec.baseSalvage) as FrontierResourceKey[]) {
    const baseAmt = spec.baseSalvage[key] ?? 0;
    const gained = Math.floor(baseAmt * salvageMult);
    if (gained > 0) {
      salvage[key] = gained;
    }
  }

  const darkResearchGained =
    spec.bonusDarkResearch > 0 ? Math.floor(spec.bonusDarkResearch * salvageMult) : 0;

  const nextResources = addResources(resources, salvage);
  const nextHull = Math.max(5, state.gravship.hull - hullDamageTaken);

  const summary = `${spec.name} (${outcome}): -${hullDamageTaken} hull, ${injuredCrewIds.length} injured, salvage value ${getResourceBundleSilverValue(salvage)} Silver${darkResearchGained > 0 ? `, +${darkResearchGained} Dark Research` : ''}.`;

  const report: ExpeditionReport = {
    id: exp.id,
    landmarkId: exp.landmarkId,
    departDay: exp.departDay,
    returnDay: day,
    outcome,
    chemfuelSpent: exp.chemfuelSpent,
    hullDamageTaken,
    injuredCrewIds,
    salvage,
    darkResearchGained,
    summary,
  };

  const nextLandmarks = state.landmarks.map((l) =>
    l.id === exp.landmarkId
      ? {
          ...l,
          visits: l.visits + 1,
          cooldownUntilDay: day + spec.cooldownDays,
          lastOutcome: outcome,
        }
      : l
  );

  const nextState: AnomalyOdysseyState = {
    ...state,
    monolith: {
      ...state.monolith,
      darkResearch: round2(state.monolith.darkResearch + darkResearchGained),
      totalDarkResearchEarned: round2(
        state.monolith.totalDarkResearchEarned + darkResearchGained
      ),
    },
    gravship: {
      ...state.gravship,
      hull: nextHull,
      cooldownUntilDay: day + GRAVSHIP_TURNAROUND_COOLDOWN_DAYS,
      activeExpedition: null,
      totalHopsCompleted: state.gravship.totalHopsCompleted + 1,
    },
    landmarks: nextLandmarks,
    recentExpeditions: appendExpeditionReport(state.recentExpeditions, report),
    chronicle: appendChronicle(
      state.chronicle,
      day,
      'expedition',
      `Gravship returned from ${spec.name} (${outcome}): ${injuredCrewIds.length} injured, -${hullDamageTaken} hull.`
    ),
  };

  return { nextState, nextResources, nextRng: rng, report };
}

export function tickAnomalyOdyssey(
  state: AnomalyOdysseyState,
  opts?: {
    days?: number;
    gridPowered?: boolean;
    resources?: ColonyResourceMap;
  }
): TickResult {
  const stepDays = Math.max(1, Math.floor(opts?.days ?? 1));
  const gridPowered = opts?.gridPowered ?? true;
  let current = state;
  let resources = cloneResources(opts?.resources ?? {});

  let totalBioferriteHarvested = 0;
  const allEscaped: AnomalyIncidentRecord[] = [];
  let lastCompletedExpedition: ExpeditionReport | null = null;
  let powerLossWarning = false;

  for (let d = 0; d < stepDays; d += 1) {
    const nextDay = current.day + 1;
    let rng = current.rngState;
    let bioferriteToday = 0;
    let incidents = current.recentIncidents;
    let chronicle = current.chronicle;
    let escapesToday = 0;

    const nextCells: ContainmentCellState[] = [];
    for (const cell of current.cells) {
      if (cell.entityId === null) {
        nextCells.push({ ...cell, agitation: Math.max(0, cell.agitation - 2) });
        continue;
      }

      const metrics = calculateCellContainmentMetrics(current, cell, { gridPowered });
      if (metrics.powerLossSpiked) {
        powerLossWarning = true;
      }

      // Deterministic escape roll
      const roll = nextRandom(rng);
      rng = roll.nextState;
      if (roll.value * 100 < metrics.dailyEscapeRiskPct) {
        const entitySpec = ANOMALY_ENTITY_CATALOG[cell.entityId];
        const breachHp = Math.max(10, cell.hp - entitySpec.breachDamageToCell);
        const incident: AnomalyIncidentRecord = {
          day: nextDay,
          cellUid: cell.uid,
          entityId: cell.entityId,
          kind: 'escape_breach',
          severity: entitySpec.escapeSeverity,
          summary: `${entitySpec.name} breached ${cell.uid} (${gridPowered ? 'containment overrun' : 'POWER LOSS SPIKE'}, risk ${metrics.dailyEscapeRiskPct}%).`,
        };
        allEscaped.push(incident);
        incidents = appendIncident(incidents, incident);
        chronicle = appendChronicle(chronicle, nextDay, 'containment', incident.summary);
        escapesToday += 1;

        nextCells.push({
          ...cell,
          hp: breachHp,
          entityId: null,
          capturedDay: null,
          agitation: 0,
        });
      } else {
        // Held: harvest bioferrite if powered harvester is attached
        if (metrics.expectedBioferritePerDay > 0) {
          bioferriteToday = round2(bioferriteToday + metrics.expectedBioferritePerDay);
        }
        // Agitation gently decays when not actively spiked, or rises +1 when harvested unpowered
        const nextAgitation = clamp(
          cell.agitation + (cell.hasHarvester && !gridPowered ? 2 : -1),
          0,
          25
        );
        nextCells.push({
          ...cell,
          agitation: nextAgitation,
        });
      }
    }

    if (bioferriteToday > 0) {
      resources = addResources(resources, { bioferrite: bioferriteToday });
      totalBioferriteHarvested = round2(totalBioferriteHarvested + bioferriteToday);
    }

    current = {
      ...current,
      day: nextDay,
      rngState: rng,
      cells: nextCells,
      monolith: {
        ...current.monolith,
        totalBioferriteHarvested: round2(
          current.monolith.totalBioferriteHarvested + bioferriteToday
        ),
        totalEscapes: current.monolith.totalEscapes + escapesToday,
      },
      recentIncidents: incidents,
      chronicle,
    };

    // Resolve Gravship expedition if due back today
    if (
      current.gravship.activeExpedition !== null &&
      nextDay >= current.gravship.activeExpedition.returnDay
    ) {
      const resolved = resolveGravshipExpedition(current, resources, nextDay, current.rngState);
      current = { ...resolved.nextState, rngState: resolved.nextRng };
      resources = resolved.nextResources;
      lastCompletedExpedition = resolved.report;
    }
  }

  return {
    state: current,
    resources,
    delta: {
      day: current.day,
      bioferriteHarvested: totalBioferriteHarvested,
      escapedEntities: allEscaped,
      completedExpedition: lastCompletedExpedition,
      powerLossWarning,
    },
  };
}

// ── PLAIN-ENGLISH CHRONICLE & AI MIND DIGESTS ────────────────────────────────

export function formatAnomalyOdysseyChronicleDigest(
  state: AnomalyOdysseyState,
  limit = 6
): string[] {
  const n = Math.max(1, Math.floor(limit));
  return state.chronicle
    .slice(-n)
    .map((entry) => `Day ${entry.day}: ${entry.text}`);
}

export function buildAnomalyOdysseyAiMindDigest(
  state: AnomalyOdysseyState,
  opts?: { gridPowered?: boolean }
): AnomalyOdysseyAiMindDigest {
  const gridPowered = opts?.gridPowered ?? true;
  const monolithSpec = MONOLITH_LEVEL_SPECS[state.monolith.level];
  const powerDrawW = getTotalAnomalyOdysseyPowerDrawW(state);
  const occupiedCells = state.cells.filter((c) => c.entityId !== null);
  const shipSpecs = getGravshipSpecs(state);

  const alerts: string[] = [];
  const recommendations: string[] = [];

  let highestRisk = 0;
  let totalDailyBioferrite = 0;

  for (const cell of occupiedCells) {
    const m = calculateCellContainmentMetrics(state, cell, { gridPowered });
    if (m.dailyEscapeRiskPct > highestRisk) highestRisk = m.dailyEscapeRiskPct;
    totalDailyBioferrite = round2(totalDailyBioferrite + m.expectedBioferritePerDay);
    if (!gridPowered) {
      alerts.push(
        `Power offline: ${cell.uid} (${ANOMALY_ENTITY_CATALOG[cell.entityId!].name}) escape risk spiked to ${m.dailyEscapeRiskPct}%!`
      );
    } else if (m.dailyEscapeRiskPct >= 18) {
      alerts.push(
        `High escape risk (${m.dailyEscapeRiskPct}%) in ${cell.uid} holding ${ANOMALY_ENTITY_CATALOG[cell.entityId!].name}.`
      );
      recommendations.push(
        `Install an Electric Inhibitor or Bioferrite Wall Reinforcement on ${cell.uid}.`
      );
    }
  }

  if (state.monolith.level === 0) {
    recommendations.push(
      'Awaken the Ancient Void Monolith to Level 1 to begin Anomaly containment and Dark Research.'
    );
  }
  if (!shipSpecs.launchReady) {
    recommendations.push(
      `Complete Gravship modules (${shipSpecs.missingModules.join(', ')}) to unlock Odyssey landmark hops.`
    );
  } else if (
    state.gravship.activeExpedition === null &&
    shipSpecs.hullPct < GRAVSHIP_MIN_LAUNCH_HULL_PCT
  ) {
    alerts.push(`Gravship hull critically damaged (${shipSpecs.hullPct}%); grounded until repaired.`);
  }

  const headline = `Anomaly & Odyssey (${powerDrawW}W): Monolith Lv ${state.monolith.level} (${monolithSpec.label}), ${occupiedCells.length}/${state.cells.length} cells occupied, Gravship ${state.gravship.activeExpedition ? `en route to ${ODYSSEY_LANDMARK_CATALOG[state.gravship.activeExpedition.landmarkId].name}` : shipSpecs.launchReady ? 'docked & launch-ready' : 'under construction'}.`;

  const anomalySummary = `Void Monolith Lv ${state.monolith.level} | Dark Research: ${state.monolith.darkResearch} (${state.monolith.totalStudiesCompleted} studies, ${state.monolith.unlockedProjects.length}/4 dark projects) | Total Bioferrite harvested: ${state.monolith.totalBioferriteHarvested}.`;

  const containmentSummary =
    occupiedCells.length === 0
      ? `${state.cells.length} Containment Cells built, 0 anomalies held (${gridPowered ? 'grid powered' : 'POWER OFFLINE'}).`
      : `${occupiedCells.length}/${state.cells.length} cells holding anomalies | Peak daily escape risk: ${highestRisk}% | Bioferrite yield: ${totalDailyBioferrite}/day (${gridPowered ? 'powered' : 'POWER OFFLINE'}).`;

  const odysseySummary = state.gravship.activeExpedition
    ? `Gravship on hop to ${ODYSSEY_LANDMARK_CATALOG[state.gravship.activeExpedition.landmarkId].name} (${state.gravship.activeExpedition.crew.length} crew, returns Day ${state.gravship.activeExpedition.returnDay}).`
    : shipSpecs.launchReady
      ? `Gravship docked: Range ${shipSpecs.maxRangeTiles} tiles, Fuel ${state.gravship.fuelChemfuel}/${shipSpecs.fuelCapacity} Chemfuel, Hull ${state.gravship.hull}/${shipSpecs.maxHull}, Max Crew ${shipSpecs.maxCrew}, Hops completed: ${state.gravship.totalHopsCompleted}.`
      : `Gravship incomplete (missing ${shipSpecs.missingModules.join(', ')}).`;

  const plainText = [
    headline,
    anomalySummary,
    containmentSummary,
    odysseySummary,
    ...(alerts.length > 0 ? [`Alerts: ${alerts.join(' ')}`] : []),
  ].join(' ');

  return {
    headline,
    anomalySummary,
    containmentSummary,
    odysseySummary,
    alerts,
    recommendations,
    plainText,
  };
}

// ── COMPACT LOSSLESS SERIALIZATION (< 4 KB) ──────────────────────────────────

export interface SerializedAnomalyOdysseyStateV1 {
  readonly v: 1;
  readonly s: number;
  readonly r: number;
  readonly d: number;
  readonly u: number;
  readonly m: [
    0 | 1 | 2 | 3,
    number | null,
    number,
    number,
    number,
    number,
    number,
    readonly DarkResearchProjectId[],
  ];
  readonly b: number;
  readonly c: readonly [
    string,
    number,
    number,
    number,
    number,
    number,
    0 | 1,
    0 | 1,
    AnomalyEntityId | null,
    number | null,
    number,
    number,
  ][];
  readonly g: {
    readonly md: readonly [number, number, number, number];
    readonly h: number;
    readonly mh: number;
    readonly f: number;
    readonly cd: number;
    readonly hc: number;
    readonly ax:
      | [
          string,
          OdysseyLandmarkId,
          number,
          number,
          number,
          number,
          number,
          readonly [string, string, number, number][],
        ]
      | null;
  };
  readonly l: readonly [OdysseyLandmarkId, number, number, ExpeditionOutcome | null][];
  readonly inc: readonly [
    number,
    string,
    AnomalyEntityId,
    'escape_breach' | 'power_loss_alarm',
    'low' | 'moderate' | 'high' | 'critical',
    string,
  ][];
  readonly exp: readonly [
    string,
    OdysseyLandmarkId,
    number,
    number,
    ExpeditionOutcome,
    number,
    number,
    readonly string[],
    Readonly<ColonyResourceMap>,
    number,
    string,
  ][];
  readonly ch: readonly [number, AnomalyChronicleCategory, string][];
}

export function serializeAnomalyOdysseyState(
  state: AnomalyOdysseyState
): SerializedAnomalyOdysseyStateV1 {
  const ax = state.gravship.activeExpedition;
  return {
    v: 1,
    s: state.seed,
    r: state.rngState,
    d: state.day,
    u: state.nextUid,
    m: [
      state.monolith.level,
      state.monolith.awakenedDay,
      state.monolith.darkResearch,
      state.monolith.totalDarkResearchEarned,
      state.monolith.totalBioferriteHarvested,
      state.monolith.totalStudiesCompleted,
      state.monolith.totalEscapes,
      [...state.monolith.unlockedProjects],
    ],
    b: state.darkStudyBenches,
    c: state.cells.map((cell) => [
      cell.uid,
      cell.x,
      cell.y,
      cell.hp,
      cell.maxHp,
      cell.reinforcementLevel,
      cell.hasHarvester ? 1 : 0,
      cell.hasInhibitor ? 1 : 0,
      cell.entityId,
      cell.capturedDay,
      cell.lastStudiedDay,
      cell.agitation,
    ]),
    g: {
      md: [
        state.gravship.modules.gravcore,
        state.gravship.modules.thrusters,
        state.gravship.modules.chemfuel_tank,
        state.gravship.modules.crew_cabins,
      ],
      h: state.gravship.hull,
      mh: state.gravship.maxHull,
      f: state.gravship.fuelChemfuel,
      cd: state.gravship.cooldownUntilDay,
      hc: state.gravship.totalHopsCompleted,
      ax: ax
        ? [
            ax.id,
            ax.landmarkId,
            ax.departDay,
            ax.returnDay,
            ax.chemfuelSpent,
            ax.mealsSpent,
            ax.medicineSpent,
            ax.crew.map((cm) => [cm.colonistId, cm.name, cm.combatSkill, cm.intelSkill]),
          ]
        : null,
    },
    l: state.landmarks.map((lm) => [lm.id, lm.visits, lm.cooldownUntilDay, lm.lastOutcome]),
    inc: state.recentIncidents.map((i) => [
      i.day,
      i.cellUid,
      i.entityId,
      i.kind,
      i.severity,
      i.summary,
    ]),
    exp: state.recentExpeditions.map((e) => [
      e.id,
      e.landmarkId,
      e.departDay,
      e.returnDay,
      e.outcome,
      e.chemfuelSpent,
      e.hullDamageTaken,
      [...e.injuredCrewIds],
      cloneResources(e.salvage),
      e.darkResearchGained,
      e.summary,
    ]),
    ch: state.chronicle.map((e) => [e.day, e.category, e.text]),
  };
}

export function deserializeAnomalyOdysseyState(
  raw: SerializedAnomalyOdysseyStateV1
): AnomalyOdysseyState {
  if (!raw || raw.v !== 1) {
    throw new Error(`Unsupported Anomaly & Odyssey save version: ${String(raw?.v)}`);
  }
  const ax = raw.g.ax;
  return {
    seed: raw.s,
    rngState: raw.r,
    day: raw.d,
    nextUid: raw.u,
    monolith: {
      level: raw.m[0],
      awakenedDay: raw.m[1],
      darkResearch: raw.m[2],
      totalDarkResearchEarned: raw.m[3],
      totalBioferriteHarvested: raw.m[4],
      totalStudiesCompleted: raw.m[5],
      totalEscapes: raw.m[6],
      unlockedProjects: [...raw.m[7]],
    },
    cells: raw.c.map((t) => ({
      uid: t[0],
      x: t[1],
      y: t[2],
      hp: t[3],
      maxHp: t[4],
      reinforcementLevel: t[5],
      hasHarvester: t[6] === 1,
      hasInhibitor: t[7] === 1,
      entityId: t[8],
      capturedDay: t[9],
      lastStudiedDay: t[10],
      agitation: t[11],
    })),
    darkStudyBenches: raw.b,
    gravship: {
      modules: {
        gravcore: raw.g.md[0],
        thrusters: raw.g.md[1],
        chemfuel_tank: raw.g.md[2],
        crew_cabins: raw.g.md[3],
      },
      hull: raw.g.h,
      maxHull: raw.g.mh,
      fuelChemfuel: raw.g.f,
      cooldownUntilDay: raw.g.cd,
      activeExpedition: ax
        ? {
            id: ax[0],
            landmarkId: ax[1],
            departDay: ax[2],
            returnDay: ax[3],
            chemfuelSpent: ax[4],
            mealsSpent: ax[5],
            medicineSpent: ax[6],
            crew: ax[7].map((cm) => ({
              colonistId: cm[0],
              name: cm[1],
              combatSkill: cm[2],
              intelSkill: cm[3],
            })),
          }
        : null,
      totalHopsCompleted: raw.g.hc,
    },
    landmarks: raw.l.map((lm) => ({
      id: lm[0],
      visits: lm[1],
      cooldownUntilDay: lm[2],
      lastOutcome: lm[3],
    })),
    recentIncidents: raw.inc.map((i) => ({
      day: i[0],
      cellUid: i[1],
      entityId: i[2],
      kind: i[3],
      severity: i[4],
      summary: i[5],
    })),
    recentExpeditions: raw.exp.map((e) => ({
      id: e[0],
      landmarkId: e[1],
      departDay: e[2],
      returnDay: e[3],
      outcome: e[4],
      chemfuelSpent: e[5],
      hullDamageTaken: e[6],
      injuredCrewIds: [...e[7]],
      salvage: cloneResources(e[8]),
      darkResearchGained: e[9],
      summary: e[10],
    })),
    chronicle: raw.ch.map((e) => ({
      day: e[0],
      category: e[1],
      text: e[2],
    })),
  };
}

export function measureAnomalyOdysseySaveBytes(state: AnomalyOdysseyState): number {
  const json = JSON.stringify(serializeAnomalyOdysseyState(state));
  return new TextEncoder().encode(json).length;
}
