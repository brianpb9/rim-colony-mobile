import { isAtCamp } from '../character/journey';
import { getColonyIndex } from '../colonyIndex';
import { TECH_TREE, type TechDef } from '../constants';
import { canColonyReach, findPath, isTileWalkable } from '../pathfinding';
import type { GameState, Pawn, TechId, Tile } from '../types';
import {
  DEEP_TECH_BY_ID,
  DEEP_TECH_TREE,
  normalizeUnlockedTechs,
  type DeepTechId,
} from './deepTechTree';

export type CivilizationStageNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type MissionPriorityJob =
  | 'chop'
  | 'mine'
  | 'farm'
  | 'build'
  | 'craft'
  | 'research'
  | 'fortify'
  | 'starship';

export interface CivilizationStageDefinition {
  stage: CivilizationStageNumber;
  title: string;
  eraLabel: string;
  summary: string;
  keyTechIds: readonly TechId[];
}

export interface CivilizationStageProgress {
  stage: CivilizationStageNumber;
  title: string;
  completed: boolean;
  progressPct: number;
  metCriteria: number;
  totalCriteria: number;
}

export interface CivilizationMissionEvaluation {
  stage: CivilizationStageNumber;
  stageTitle: string;
  eraLabel: string;
  progressPct: number;
  stageProgressPct: number;
  overallProgressPct: number;
  nextObjective: string;
  activeBottleneck: string | null;
  recommendedPriorityJob: MissionPriorityJob;
  recommendedTechId: TechId | null;
  stages: CivilizationStageProgress[];
}

export interface MissionTechRecommendation {
  techId: TechId | null;
  techName: string | null;
  deepTechId: DeepTechId | null;
  deepTechName: string | null;
  stage: CivilizationStageNumber;
  reason: string;
  prerequisitesMet: boolean;
}

export type WatchedWorkJobType = 'chop' | 'mine' | 'harvest' | 'sow';

export interface BlacklistedWorkTile {
  x: number;
  y: number;
  jobType: WatchedWorkJobType;
  blacklistedAt: number;
  expiresAt: number;
}

export interface WorkStallBreakEvent {
  pawnId: string;
  pawnName: string;
  jobType: WatchedWorkJobType;
  stalledDurationSec: number;
  blockedX: number;
  blockedY: number;
  blacklistUntil: number;
  reassignedTo: { x: number; y: number } | null;
  releasedToIdle: boolean;
}

export interface WorkStallWatchdogResult {
  checkedPawns: number;
  stallsBroken: number;
  reassignedCount: number;
  activeBlacklistCount: number;
  events: WorkStallBreakEvent[];
}

export const WORK_STALL_THRESHOLD_SEC = 3.0;
export const UNREACHABLE_TILE_BLACKLIST_SEC = 45.0;

export const CIVILIZATION_STAGES: readonly CivilizationStageDefinition[] = Object.freeze([
  {
    stage: 1,
    title: 'Camp & Shelter',
    eraLabel: 'Survival Camp',
    summary: 'Raise sheltered beds, light a cooking hearth, and sow dependable frontier crops.',
    keyTechIds: ['horticulture'],
  },
  {
    stage: 2,
    title: 'Industry & Power',
    eraLabel: 'Frontier Industry',
    summary: 'Build a research desk and workshops, unlock solar power, and stabilize battery storage.',
    keyTechIds: ['electricity', 'stonecutting'],
  },
  {
    stage: 3,
    title: 'Fortified Perimeter & Armory',
    eraLabel: 'Fortified Stronghold',
    summary: 'Unlock composite armory, equip every adult defender, and reinforce perimeter walls and cover.',
    keyTechIds: ['armory'],
  },
  {
    stage: 4,
    title: 'Tech & Innovation',
    eraLabel: 'Mechanized Frontier',
    summary: 'Deploy automated turrets, expand industrial benches, and drive frontier research breakthroughs.',
    keyTechIds: ['precision_turrets', 'medicine_craft', 'metallurgy'],
  },
  {
    stage: 5,
    title: 'Dynasty & District Expansion',
    eraLabel: 'Civic Dynasty',
    summary: 'Grow multi-room districts, civic halls, and multi-generational settlers with thriving trades.',
    keyTechIds: ['weaving', 'irrigation', 'milling', 'herbalism'],
  },
  {
    stage: 6,
    title: 'Territory Raids & Alien Salvage',
    eraLabel: 'Regional Dominion',
    summary: 'Project strength across world sites, decode alien salvage, and master orbital launch physics.',
    keyTechIds: ['starship'],
  },
  {
    stage: 7,
    title: 'Starship & Off-World Launch',
    eraLabel: 'Off-World Ascent',
    summary: 'Assemble the modular orbital starship or gravship drive and launch the colony into the stars.',
    keyTechIds: ['starship'],
  },
]);

type LivingExpansionInspection = GameState & {
  livingExpansion?: {
    dynastyInnov?: unknown;
    alienAscension?: unknown;
    deepTech?: { unlocked?: string[] };
    [key: string]: unknown;
  };
  wave43DynastyInnov?: unknown;
  wave45AlienAscension?: unknown;
};

interface PawnWorkWatchRecord {
  jobType: WatchedWorkJobType;
  targetX: number;
  targetY: number;
  lastTileX: number;
  lastTileY: number;
  lastX: number;
  lastY: number;
  lastProgress: number;
  lastNaturalHp: number;
  lastAdvanceTime: number;
}

interface WatchdogMemory {
  pawnWatchers: Map<string, PawnWorkWatchRecord>;
  blacklistedTiles: Map<string, BlacklistedWorkTile>;
}

const watchdogStore = new WeakMap<GameState, WatchdogMemory>();

function getWatchdogMemory(state: GameState): WatchdogMemory {
  let mem = watchdogStore.get(state);
  if (!mem) {
    mem = {
      pawnWatchers: new Map<string, PawnWorkWatchRecord>(),
      blacklistedTiles: new Map<string, BlacklistedWorkTile>(),
    };
    watchdogStore.set(state, mem);
  }
  return mem;
}

/**
 * Clears all WeakMap anti-stuck watchdog state for a GameState (called by releaseIndustry).
 */
export function clearCivilizationMissionState(state: GameState): void {
  watchdogStore.delete(state);
}

function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

function pruneExpiredBlacklists(mem: WatchdogMemory, gameTime: number): void {
  for (const [key, entry] of mem.blacklistedTiles.entries()) {
    if (entry.expiresAt <= gameTime) {
      mem.blacklistedTiles.delete(key);
    }
  }
}

/**
 * Returns true if the given resource tile is currently blacklisted as unreachable.
 */
export function isWorkTileBlacklisted(state: GameState, x: number, y: number): boolean {
  const mem = watchdogStore.get(state);
  if (!mem) return false;
  pruneExpiredBlacklists(mem, state.gameTime);
  const entry = mem.blacklistedTiles.get(tileKey(x, y));
  return Boolean(entry && entry.expiresAt > state.gameTime);
}

/**
 * Returns all currently active unreachable resource tile blacklist entries.
 */
export function getBlacklistedWorkTiles(state: GameState): BlacklistedWorkTile[] {
  const mem = watchdogStore.get(state);
  if (!mem) return [];
  pruneExpiredBlacklists(mem, state.gameTime);
  return Array.from(mem.blacklistedTiles.values()).sort(
    (a, b) => a.expiresAt - b.expiresAt || a.y - b.y || a.x - b.x
  );
}

function isLocalColonist(p: Pawn): boolean {
  return p.faction === 'colony' && !p.dead && isAtCamp(p);
}

function parseOptionalPayload(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return null;
}

function inspectDynastyAndAlienProgress(state: GameState): {
  fundedInnovations: number;
  dynastyMembers: number;
  alienSalvageOrBlueprints: number;
  alienGravshipReady: boolean;
} {
  const aug = state as LivingExpansionInspection;
  let fundedInnovations = 0;
  let dynastyMembers = 0;

  const dynPayload = parseOptionalPayload(
    aug.livingExpansion?.dynastyInnov ?? aug.wave43DynastyInnov
  );
  if (dynPayload) {
    const compactInnov = Array.isArray(dynPayload.i) ? dynPayload.i : [];
    for (const item of compactInnov) {
      if (item && typeof item === 'object' && Number((item as Record<string, unknown>).st ?? 0) >= 1) {
        fundedInnovations++;
      }
    }
    const fullInnov = Array.isArray(dynPayload.innovations)
      ? dynPayload.innovations
      : Array.isArray(dynPayload.proposals)
        ? dynPayload.proposals
        : [];
    for (const item of fullInnov) {
      if (!item || typeof item !== 'object') continue;
      const st = String((item as Record<string, unknown>).status ?? '').toLowerCase();
      if (st === 'active' || st === 'completed' || st === 'deployed' || st === 'funded') {
        fundedInnovations++;
      }
    }
    const children = Array.isArray(dynPayload.c)
      ? dynPayload.c
      : Array.isArray(dynPayload.children)
        ? dynPayload.children
        : [];
    dynastyMembers += children.length;
  }

  let alienSalvageOrBlueprints = 0;
  let alienGravshipReady = false;
  const alienPayload = parseOptionalPayload(
    aug.livingExpansion?.alienAscension ?? aug.wave45AlienAscension
  );
  if (alienPayload) {
    const salvage = alienPayload.salvage ?? alienPayload.s;
    if (salvage && typeof salvage === 'object') {
      for (const val of Object.values(salvage as Record<string, unknown>)) {
        if (typeof val === 'number' && val > 0) alienSalvageOrBlueprints += Math.floor(val);
      }
    }
    const unlockedBp = Array.isArray(alienPayload.unlockedBlueprints)
      ? alienPayload.unlockedBlueprints
      : Array.isArray(alienPayload.u)
        ? alienPayload.u
        : [];
    alienSalvageOrBlueprints += unlockedBp.length;
    if (
      unlockedBp.some(
        (id) =>
          typeof id === 'string' &&
          (id.includes('gravship') || id.includes('skiff') || id.includes('warp'))
      )
    ) {
      alienGravshipReady = true;
    }
    const completedProjects = Array.isArray(alienPayload.craftedEquipment)
      ? alienPayload.craftedEquipment.length
      : 0;
    alienSalvageOrBlueprints += completedProjects;
  }

  return {
    fundedInnovations,
    dynastyMembers,
    alienSalvageOrBlueprints,
    alienGravshipReady,
  };
}

function countPowerGenerators(counts: Partial<Record<string, number>>): number {
  return (
    (counts.solar_panel ?? 0) +
    (counts.wood_generator ?? 0) +
    (counts.chemfuel_generator ?? 0) +
    (counts.wind_turbine ?? 0) +
    (counts.watermill_generator ?? 0) +
    (counts.geothermal_generator ?? 0) +
    (counts.vanometric_cell ?? 0)
  );
}

function countIndustryStations(counts: Partial<Record<string, number>>): number {
  return (
    (counts.forge ?? 0) +
    (counts.sewing_table ?? 0) +
    (counts.loom ?? 0) +
    (counts.mill ?? 0) +
    (counts.herb_bench ?? 0) +
    (counts.stonecutter ?? 0) +
    (counts.machining_table ?? 0)
  );
}

function countAdvancedLabs(counts: Partial<Record<string, number>>): number {
  return (
    (counts.multi_analyzer ?? 0) +
    (counts.fabrication_bench ?? 0) +
    (counts.machining_table ?? 0) +
    (counts.drug_lab ?? 0) +
    (counts.electric_smelter ?? 0) +
    (counts.biofuel_refinery ?? 0)
  );
}

function countPerimeterStructures(counts: Partial<Record<string, number>>): number {
  return (
    (counts.stone_wall ?? 0) +
    (counts.sandbag ?? 0) +
    (counts.spike_trap ?? 0) * 2 +
    (counts.turret ?? 0) * 4 +
    (counts.mortar ?? 0) * 4
  );
}

function isTechReady(state: GameState, tech: TechDef): boolean {
  if (state.research.unlocked[tech.id]) return false;
  if (!tech.requires || tech.requires.length === 0) return true;
  return tech.requires.every((req) => Boolean(state.research.unlocked[req]));
}

const STAGE_TECH_PRIORITY: Readonly<Record<CivilizationStageNumber, readonly TechId[]>> = {
  1: [
    'electricity',
    'horticulture',
    'stonecutting',
    'weaving',
    'milling',
    'herbalism',
    'medicine_craft',
    'armory',
    'metallurgy',
    'irrigation',
    'precision_turrets',
    'starship',
  ],
  2: [
    'electricity',
    'stonecutting',
    'horticulture',
    'weaving',
    'armory',
    'medicine_craft',
    'milling',
    'metallurgy',
    'herbalism',
    'irrigation',
    'precision_turrets',
    'starship',
  ],
  3: [
    'electricity',
    'armory',
    'medicine_craft',
    'stonecutting',
    'precision_turrets',
    'metallurgy',
    'weaving',
    'horticulture',
    'irrigation',
    'milling',
    'herbalism',
    'starship',
  ],
  4: [
    'electricity',
    'armory',
    'precision_turrets',
    'medicine_craft',
    'stonecutting',
    'metallurgy',
    'irrigation',
    'weaving',
    'milling',
    'herbalism',
    'horticulture',
    'starship',
  ],
  5: [
    'electricity',
    'armory',
    'precision_turrets',
    'horticulture',
    'irrigation',
    'weaving',
    'milling',
    'herbalism',
    'medicine_craft',
    'stonecutting',
    'metallurgy',
    'starship',
  ],
  6: [
    'electricity',
    'armory',
    'precision_turrets',
    'starship',
    'medicine_craft',
    'metallurgy',
    'stonecutting',
    'irrigation',
    'milling',
    'weaving',
    'herbalism',
    'horticulture',
  ],
  7: [
    'electricity',
    'armory',
    'precision_turrets',
    'starship',
    'medicine_craft',
    'metallurgy',
    'stonecutting',
    'irrigation',
    'milling',
    'weaving',
    'herbalism',
    'horticulture',
  ],
};

const DEEP_TECH_MISSION_SPINE: readonly DeepTechId[] = [
  'primitive_smithing',
  'stonecutting',
  'electricity',
  'armory',
  'precision_turrets',
  'geothermal_power',
  'deep_drilling',
  'fabrication',
  'wood_prosthetics',
  'medicine_craft',
  'steel_prosthetics',
  'bionic_surgery',
  'biotech_gestation',
  'neural_ai_chips',
  'transport_pods',
  'starship',
];

function collectUnlockedDeepTechs(state: GameState): Set<DeepTechId> {
  const unlockedKeys: string[] = [];
  for (const [key, val] of Object.entries(state.research?.unlocked ?? {})) {
    if (val) unlockedKeys.push(key);
  }
  const aug = state as LivingExpansionInspection;
  if (Array.isArray(aug.livingExpansion?.deepTech?.unlocked)) {
    for (const id of aug.livingExpansion.deepTech.unlocked) {
      if (typeof id === 'string') unlockedKeys.push(id);
    }
  }
  const normalized = normalizeUnlockedTechs(unlockedKeys);
  // If core electricity or armory is unlocked in GameState, also treat frontier/masonry prerequisites as satisfied for deep spine progression
  if (state.research?.unlocked?.electricity) {
    normalized.add('primitive_smithing');
    normalized.add('stonecutting');
    normalized.add('electricity');
  }
  if (state.research?.unlocked?.armory) {
    normalized.add('armory');
  }
  if (state.research?.unlocked?.precision_turrets) {
    normalized.add('precision_turrets');
  }
  if (state.research?.unlocked?.medicine_craft) {
    normalized.add('wood_prosthetics');
    normalized.add('medicine_craft');
  }
  if (state.research?.unlocked?.starship) {
    normalized.add('starship');
  }
  return normalized;
}

function pickNextDeepTech(state: GameState, stage: CivilizationStageNumber): DeepTechId | null {
  const unlocked = collectUnlockedDeepTechs(state);
  const isDeepReady = (id: DeepTechId): boolean => {
    if (unlocked.has(id)) return false;
    const node = DEEP_TECH_BY_ID[id];
    if (!node) return false;
    return node.prerequisites.every((pre) => unlocked.has(pre));
  };

  // Stage 4+ actively pushes deep drilling -> fabrication -> bionic surgery -> neural AI -> starship
  const preferredOrder: DeepTechId[] =
    stage >= 6
      ? [
          'starship',
          'transport_pods',
          'neural_ai_chips',
          'bionic_surgery',
          'biotech_gestation',
          'fabrication',
          'deep_drilling',
          ...DEEP_TECH_MISSION_SPINE,
        ]
      : stage >= 4
        ? [
            'precision_turrets',
            'geothermal_power',
            'deep_drilling',
            'fabrication',
            'steel_prosthetics',
            'bionic_surgery',
            'biotech_gestation',
            'neural_ai_chips',
            ...DEEP_TECH_MISSION_SPINE,
          ]
        : [...DEEP_TECH_MISSION_SPINE];

  for (const id of preferredOrder) {
    if (isDeepReady(id)) return id;
  }
  for (const node of DEEP_TECH_TREE) {
    if (isDeepReady(node.id)) return node.id;
  }
  return null;
}

function chooseTechForStage(state: GameState, stage: CivilizationStageNumber): TechDef | null {
  const priorityList = STAGE_TECH_PRIORITY[stage];
  for (const techId of priorityList) {
    const def = TECH_TREE.find((t) => t.id === techId);
    if (def && isTechReady(state, def)) {
      return def;
    }
  }
  for (const def of TECH_TREE) {
    if (isTechReady(state, def)) return def;
  }
  return null;
}

/**
 * Pure evaluator for the 7-Stage Purposeful Civilization Mission Chain.
 * Computes active stage (1..7), progressPct (0..100), plain-English nextObjective,
 * activeBottleneck, and recommendedPriorityJob with zero side effects.
 */
export function evaluateCivilizationMission(state: GameState): CivilizationMissionEvaluation {
  const index = getColonyIndex(state);
  const counts = index.structureCounts;
  const crew = state.pawns.filter(isLocalColonist);
  const heads = Math.max(1, crew.length);
  const adults = crew.filter((p) => (p.age ?? 18) >= 18);
  const unlocked = state.research?.unlocked ?? ({} as Record<TechId, boolean>);
  const unlockedCount = TECH_TREE.filter((t) => Boolean(unlocked[t.id])).length;
  const extra = inspectDynastyAndAlienProgress(state);

  const wood = Math.floor(state.resources.wood ?? 0);
  const steel = Math.floor(state.resources.steel ?? 0);
  const meals = Math.floor(state.resources.meal ?? 0);
  const rawFood = Math.floor(state.resources.raw_food ?? 0);

  // Stage 1: Camp & Shelter
  const hasShelter = index.shelteredBeds >= heads;
  const hasHearth = (counts.campfire ?? 0) > 0 || (counts.stove ?? 0) > 0;
  const hasFarm = index.growTiles.length >= 4;
  const hasFoodBuffer = meals >= heads || rawFood >= 8;
  const s1Met = [hasShelter, hasHearth, hasFarm, hasFoodBuffer].filter(Boolean).length;
  const s1Done = hasShelter && hasHearth && (hasFarm || meals >= heads * 2);

  // Stage 2: Industry & Power
  const hasResearchDesk = (counts.research_bench ?? 0) > 0;
  const hasElectricity = Boolean(unlocked.electricity);
  const hasPowerGrid = countPowerGenerators(counts) >= 1 && (counts.battery ?? 0) >= 1;
  const hasWorkshop = countIndustryStations(counts) >= 1;
  const s2Met = [hasResearchDesk, hasElectricity, hasPowerGrid, hasWorkshop].filter(Boolean).length;
  const s2Done = s1Done && hasResearchDesk && hasElectricity && hasPowerGrid && hasWorkshop;

  // Stage 3: Fortified Perimeter & Armory
  const hasArmory = Boolean(unlocked.armory);
  const unarmedAdults = adults.filter(
    (p) => p.weapon === 'fists' && !p.storedWeapon && !p.gearLocked
  ).length;
  const allAdultsArmed = adults.length === 0 || unarmedAdults === 0;
  const armoredAdults = adults.filter((p) => p.hasArmor || p.workGear?.kind === 'vest').length;
  const hasArmorBaseline =
    adults.length === 0 || armoredAdults >= Math.max(1, Math.ceil(adults.length * 0.5));
  const perimeterScore = countPerimeterStructures(counts);
  const hasPerimeter = perimeterScore >= 8 || (counts.turret ?? 0) >= 1 || (counts.mortar ?? 0) >= 1;
  const s3Met = [hasArmory, allAdultsArmed, hasPerimeter, hasArmorBaseline].filter(Boolean).length;
  const s3Done = s2Done && hasArmory && allAdultsArmed && hasPerimeter;

  // Stage 4: Tech & Innovation
  const hasTurretTech = Boolean(unlocked.precision_turrets);
  const hasTechBreadth = unlockedCount >= 5;
  const hasAutoDefenses = (counts.turret ?? 0) >= 1 || (counts.mortar ?? 0) >= 1;
  const hasAdvancedLabOrInnov = countAdvancedLabs(counts) >= 1 || extra.fundedInnovations >= 1;
  const s4Met = [hasTurretTech, hasTechBreadth, hasAutoDefenses, hasAdvancedLabOrInnov].filter(
    Boolean
  ).length;
  const s4Done =
    s3Done && hasTurretTech && hasTechBreadth && (hasAutoDefenses || hasAdvancedLabOrInnov);

  // Stage 5: Dynasty & District Expansion
  let enclosedRooms = 0;
  for (const room of index.rooms.values()) {
    if (room.enclosed && room.isIndoors) enclosedRooms++;
  }
  const hasDistrictRooms = enclosedRooms >= 3;
  const hasDynastyPopulation =
    crew.length >= 5 ||
    extra.dynastyMembers >= 1 ||
    crew.some((p) => p.isYouth) ||
    (state.stats?.weddingsHeld ?? 0) >= 1;
  const hasCivicCulture =
    (counts.tavern_bar ?? 0) +
      (counts.hearth_cafe ?? 0) +
      (counts.game_hall ?? 0) +
      (counts.horseshoe_pin ?? 0) >=
      1 ||
    Boolean(state.mayorId) ||
    (state.sculptures?.length ?? 0) >= 1;
  const hasCivicTech = unlockedCount >= 7;
  const s5Met = [hasDistrictRooms, hasDynastyPopulation, hasCivicCulture, hasCivicTech].filter(
    Boolean
  ).length;
  const s5Done = s4Done && hasDistrictRooms && hasCivicCulture && (hasDynastyPopulation || hasCivicTech);

  // Stage 6: Territory Raids & Alien Salvage
  const resolvedWorldNodes = (state.worldNodes ?? []).filter((n) => n.resolved).length;
  const expeditionsDone = state.stats?.expeditionsCompleted ?? 0;
  const raidsWon = state.raidsDefeated ?? 0;
  const hasFieldVictory =
    raidsWon >= 2 || expeditionsDone >= 1 || resolvedWorldNodes >= 1;
  const hasSalvageOrAugments =
    extra.alienSalvageOrBlueprints >= 1 ||
    crew.some((p) => Boolean(p.hasBionic)) ||
    (state.autoIndustry?.helperMechs?.length ?? 0) >= 1;
  const hasStarshipTech = Boolean(unlocked.starship);
  const s6Met = [hasFieldVictory, hasSalvageOrAugments, hasStarshipTech].filter(Boolean).length;
  const s6Done = s5Done && hasStarshipTech && (hasFieldVictory || hasSalvageOrAugments);

  // Stage 7: Starship / Xeno-Drive Gravship Launch
  const hasReactor = (counts.ship_reactor ?? 0) >= 1;
  const hasBeams = (counts.ship_beam ?? 0) >= 1;
  const hasEngines = (counts.ship_engine ?? 0) >= 1;
  const hasAiCore = (counts.ship_ai_core ?? 0) >= 1;
  const hasCasket = (counts.ship_casket ?? 0) >= 1;
  const hullModules = [hasReactor, hasBeams, hasEngines, hasAiCore, hasCasket].filter(Boolean).length;
  const launchActiveOrDone =
    Boolean(state.victory) ||
    Boolean(state.shipLaunch?.active) ||
    extra.alienGravshipReady;
  const s7Met = state.victory
    ? 6
    : Math.min(6, hullModules + (launchActiveOrDone ? 1 : 0));
  const s7Done = Boolean(state.victory) || (hullModules >= 5 && launchActiveOrDone);

  const stageRows: CivilizationStageProgress[] = [
    {
      stage: 1,
      title: CIVILIZATION_STAGES[0].title,
      completed: s1Done,
      progressPct: s1Done ? 100 : Math.round((s1Met / 4) * 100),
      metCriteria: s1Met,
      totalCriteria: 4,
    },
    {
      stage: 2,
      title: CIVILIZATION_STAGES[1].title,
      completed: s2Done,
      progressPct: s2Done ? 100 : s1Done ? Math.round((s2Met / 4) * 100) : 0,
      metCriteria: s2Met,
      totalCriteria: 4,
    },
    {
      stage: 3,
      title: CIVILIZATION_STAGES[2].title,
      completed: s3Done,
      progressPct: s3Done ? 100 : s2Done ? Math.round((s3Met / 4) * 100) : 0,
      metCriteria: s3Met,
      totalCriteria: 4,
    },
    {
      stage: 4,
      title: CIVILIZATION_STAGES[3].title,
      completed: s4Done,
      progressPct: s4Done ? 100 : s3Done ? Math.round((s4Met / 4) * 100) : 0,
      metCriteria: s4Met,
      totalCriteria: 4,
    },
    {
      stage: 5,
      title: CIVILIZATION_STAGES[4].title,
      completed: s5Done,
      progressPct: s5Done ? 100 : s4Done ? Math.round((s5Met / 4) * 100) : 0,
      metCriteria: s5Met,
      totalCriteria: 4,
    },
    {
      stage: 6,
      title: CIVILIZATION_STAGES[5].title,
      completed: s6Done,
      progressPct: s6Done ? 100 : s5Done ? Math.round((s6Met / 3) * 100) : 0,
      metCriteria: s6Met,
      totalCriteria: 3,
    },
    {
      stage: 7,
      title: CIVILIZATION_STAGES[6].title,
      completed: s7Done,
      progressPct: s7Done
        ? 100
        : s6Done
          ? Math.max(
              Math.round((s7Met / 6) * 100),
              Math.round(state.shipLaunch?.progress ?? 0)
            )
          : 0,
      metCriteria: s7Met,
      totalCriteria: 6,
    },
  ];

  const activeStageRow = stageRows.find((r) => !r.completed) ?? stageRows[6];
  const activeStage = activeStageRow.stage;
  const stageDef = CIVILIZATION_STAGES[activeStage - 1];
  const stageProgressPct = activeStageRow.progressPct;
  const overallProgressPct = s7Done
    ? 100
    : Math.min(99, Math.round(((activeStage - 1) * 100 + stageProgressPct) / 7));

  let nextObjective = '';
  let activeBottleneck: string | null = null;
  let recommendedPriorityJob: MissionPriorityJob = 'build';

  if (activeStage === 1) {
    if (!hasShelter) {
      if (wood < 25) {
        nextObjective = 'Chop timber to raise sheltered beds for every colonist.';
        activeBottleneck = 'Low timber reserves are delaying shelter construction.';
        recommendedPriorityJob = 'chop';
      } else {
        nextObjective = 'Build enclosed shelter walls and beds for every colonist.';
        activeBottleneck = 'Colonists still need sheltered beds under a roof.';
        recommendedPriorityJob = 'build';
      }
    } else if (!hasHearth) {
      nextObjective = 'Build a cooking hearth to prepare warm frontier meals.';
      activeBottleneck = 'Camp lacks a hearth or stove for cooking.';
      recommendedPriorityJob = wood < 15 ? 'chop' : 'build';
    } else if (!hasFarm) {
      nextObjective = 'Establish a fertile grow zone and sow frontier food crops.';
      activeBottleneck = 'No active farmland is producing renewable harvests.';
      recommendedPriorityJob = 'farm';
    } else {
      nextObjective = 'Harvest crops and cook a safe reserve of colony meals.';
      activeBottleneck = 'Meal stores are below a safe buffer for the crew.';
      recommendedPriorityJob = 'farm';
    }
  } else if (activeStage === 2) {
    if (!hasResearchDesk) {
      nextObjective = 'Build a research desk to begin colony technological advancement.';
      activeBottleneck = 'No research desk is available for scholars.';
      recommendedPriorityJob = wood < 30 ? 'chop' : 'build';
    } else if (!hasElectricity) {
      nextObjective = 'Research Solar & Batteries to unlock modern colony power.';
      activeBottleneck = 'Electrical grid technology is not yet researched.';
      recommendedPriorityJob = 'research';
    } else if (!hasPowerGrid) {
      if (steel < 35) {
        nextObjective = 'Mine steel ore to construct solar panels and battery banks.';
        activeBottleneck = 'Low steel reserves are blocking power grid construction.';
        recommendedPriorityJob = 'mine';
      } else {
        nextObjective = 'Build a power generator and battery bank to electrify camp.';
        activeBottleneck = 'Colony lacks both power generation and battery storage.';
        recommendedPriorityJob = 'build';
      }
    } else {
      nextObjective = 'Construct a forge or tailoring bench to equip frontier industry.';
      activeBottleneck = 'No production station is built for tools and gear.';
      recommendedPriorityJob = wood < 25 ? 'chop' : 'craft';
    }
  } else if (activeStage === 3) {
    if (!hasArmory) {
      nextObjective = 'Research Composite Armory to unlock firearms and protective vests.';
      activeBottleneck = 'Composite Armory research is still incomplete.';
      recommendedPriorityJob = 'research';
    } else if (!allAdultsArmed) {
      if (steel < 25) {
        nextObjective = 'Mine steel ore to forge weapons for unarmed adult colonists.';
        activeBottleneck = 'Insufficient steel to arm every adult defender.';
        recommendedPriorityJob = 'mine';
      } else {
        nextObjective = 'Forge fitted weapons so every adult colonist can defend camp.';
        activeBottleneck = 'Some adult colonists are still fighting unarmed.';
        recommendedPriorityJob = 'craft';
      }
    } else {
      nextObjective = 'Fortify the colony perimeter with walls, sandbags, and defensive cover.';
      activeBottleneck = 'Outer perimeter defenses are too thin against organized raids.';
      recommendedPriorityJob = 'fortify';
    }
  } else if (activeStage === 4) {
    if (!hasTurretTech) {
      nextObjective = 'Research Gun Turrets & Mortars to automate perimeter fire control.';
      activeBottleneck = 'Automated defense technology has not been completed.';
      recommendedPriorityJob = 'research';
    } else if (!hasTechBreadth) {
      nextObjective = 'Complete core industrial and medical technologies at the research desk.';
      activeBottleneck = 'Research bench needs continuous study to broaden colony tech.';
      recommendedPriorityJob = 'research';
    } else if (!hasAutoDefenses) {
      nextObjective = 'Deploy optical auto-turrets or a mortar battery along key approaches.';
      activeBottleneck = 'No automated turret or artillery guards the perimeter yet.';
      recommendedPriorityJob = steel < 45 ? 'mine' : 'fortify';
    } else {
      nextObjective = 'Build advanced machining or fabrication benches to drive innovation.';
      activeBottleneck = 'Colony lacks advanced industrial benches for late-game crafting.';
      recommendedPriorityJob = 'craft';
    }
  } else if (activeStage === 5) {
    if (!hasDistrictRooms) {
      nextObjective = 'Expand the settlement into at least three enclosed indoor rooms.';
      activeBottleneck = 'Colony layout needs dedicated indoor districts for living and work.';
      recommendedPriorityJob = wood < 40 ? 'chop' : 'build';
    } else if (!hasCivicCulture) {
      nextObjective = 'Establish a tavern, cafe, or civic hall to elevate colony morale.';
      activeBottleneck = 'Citizens lack a dedicated civic venue for gathering and culture.';
      recommendedPriorityJob = 'build';
    } else if (!hasCivicTech) {
      nextObjective = 'Research agriculture, weaving, and metallurgy to mature the economy.';
      activeBottleneck = 'Supporting civil technologies are still unfinished.';
      recommendedPriorityJob = 'research';
    } else {
      nextObjective = 'Grow the colony dynasty through recruitment, families, and mentoring.';
      activeBottleneck = 'Colony population is still small for a full regional dynasty.';
      recommendedPriorityJob = meals < heads * 2 ? 'farm' : 'build';
    }
  } else if (activeStage === 6) {
    if (!hasStarshipTech) {
      nextObjective = 'Research Orbital Launch Drive to unlock modular starship engineering.';
      activeBottleneck = 'Orbital Launch Drive technology is required before hull assembly.';
      recommendedPriorityJob = 'research';
    } else if (!hasFieldVictory && !hasSalvageOrAugments) {
      nextObjective = 'Repel frontier raids, scout world sites, and recover alien salvage.';
      activeBottleneck = 'Colony needs regional raid victories or alien salvage breakthroughs.';
      recommendedPriorityJob = 'fortify';
    } else {
      nextObjective = 'Stockpile steel and components to prepare for orbital hull construction.';
      activeBottleneck = 'Heavy orbital construction demands deeper mineral reserves.';
      recommendedPriorityJob = 'mine';
    }
  } else {
    if (state.victory) {
      nextObjective = 'Starship launched successfully and the colony ascended off-world.';
      activeBottleneck = null;
      recommendedPriorityJob = 'starship';
    } else if (!hasReactor) {
      nextObjective = 'Construct the Ship Reactor core to anchor the orbital starship.';
      activeBottleneck = steel < 60 ? 'Steel reserves are low for Ship Reactor assembly.' : 'Ship Reactor core is not yet built.';
      recommendedPriorityJob = steel < 60 ? 'mine' : 'starship';
    } else if (hullModules < 5) {
      nextObjective = 'Attach structural beams, thruster engines, AI core, and cryptosleep caskets.';
      activeBottleneck = 'Starship hull is missing required launch modules.';
      recommendedPriorityJob = steel < 50 ? 'mine' : 'starship';
    } else if (!state.shipLaunch?.active) {
      nextObjective = 'Power up the completed starship or gravship and initiate orbital launch.';
      activeBottleneck = 'Starship hull is ready and awaiting launch authorization.';
      recommendedPriorityJob = 'starship';
    } else {
      nextObjective = 'Defend the active launch reactor until orbital ignition reaches completion.';
      activeBottleneck = 'Starship launch sequence is underway and requires perimeter defense.';
      recommendedPriorityJob = 'starship';
    }
  }

  const nextTech = chooseTechForStage(state, activeStage);

  return {
    stage: activeStage,
    stageTitle: stageDef.title,
    eraLabel: stageDef.eraLabel,
    progressPct: overallProgressPct,
    stageProgressPct,
    overallProgressPct,
    nextObjective,
    activeBottleneck,
    recommendedPriorityJob,
    recommendedTechId: nextTech?.id ?? null,
    stages: stageRows,
  };
}

/**
 * Tech Completion Strategist:
 * Prioritizes the next prerequisite-ready technology that directly unlocks the active
 * Civilization Stage's missing capability (electricity -> armory -> precision_turrets ->
 * fabrication/bionics -> starship), preventing idle research benches.
 */
export function chooseNextMissionTech(state: GameState): MissionTechRecommendation {
  const evalResult = evaluateCivilizationMission(state);
  const chosenCore = chooseTechForStage(state, evalResult.stage);
  const chosenDeepId = pickNextDeepTech(state, evalResult.stage);
  const chosenDeepNode = chosenDeepId ? DEEP_TECH_BY_ID[chosenDeepId] : null;

  if (!chosenCore) {
    return {
      techId: null,
      techName: null,
      deepTechId: chosenDeepId,
      deepTechName: chosenDeepNode?.name ?? null,
      stage: evalResult.stage,
      reason: chosenDeepNode
        ? `Core technologies are complete; advance ${chosenDeepNode.name} next.`
        : 'All core and deep frontier technologies have been mastered.',
      prerequisitesMet: Boolean(chosenDeepNode),
    };
  }

  return {
    techId: chosenCore.id,
    techName: chosenCore.name,
    deepTechId: chosenDeepId,
    deepTechName: chosenDeepNode?.name ?? null,
    stage: evalResult.stage,
    reason: `Prioritize ${chosenCore.name} to advance Stage ${evalResult.stage} (${evalResult.stageTitle}).`,
    prerequisitesMet: true,
  };
}

function normalizeWatchedJobType(type: string): WatchedWorkJobType | null {
  if (type === 'chop' || type === 'mine' || type === 'harvest' || type === 'sow') {
    return type;
  }
  if (type === 'farm') {
    return 'sow';
  }
  return null;
}

function hasWalkableAdjacentTile(state: GameState, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
      if (isTileWalkable(state.tiles[ny][nx], 'colony')) return true;
    }
  }
  return false;
}

function collectCandidateTilesForJob(
  state: GameState,
  jobType: WatchedWorkJobType
): Tile[] {
  const index = getColonyIndex(state);
  if (jobType === 'chop') {
    return index.designations.chop.filter(
      (t) => t.natural === 'tree' && t.designation === 'chop'
    );
  }
  if (jobType === 'mine') {
    return index.designations.mine.filter(
      (t) => (t.natural === 'rock' || t.natural === 'steel_ore') && t.designation === 'mine'
    );
  }
  if (jobType === 'harvest') {
    const out: Tile[] = [];
    const seen = new Set<string>();
    for (const t of [...index.harvestTiles, ...index.designations.harvest]) {
      const k = tileKey(t.x, t.y);
      if (seen.has(k)) continue;
      const readyCrop = t.natural === 'crop_rice' && t.cropGrowth >= 1;
      const readyBerry = t.natural === 'berry_bush' && t.designation === 'harvest';
      if (readyCrop || readyBerry) {
        seen.add(k);
        out.push(t);
      }
    }
    return out;
  }
  // sow
  return index.growTiles.filter(
    (t) =>
      t.zone === 'grow' &&
      !t.zonePolicy &&
      t.natural === 'none' &&
      !t.structure &&
      !t.blueprint
  );
}

function findNearestReachableWorkTile(
  state: GameState,
  pawn: Pawn,
  jobType: WatchedWorkJobType,
  mem: WatchdogMemory,
  reservedKeys: Set<string>
): { tile: Tile; path: Array<{ x: number; y: number }> } | null {
  const candidates = collectCandidateTilesForJob(state, jobType)
    .filter((t) => {
      const k = tileKey(t.x, t.y);
      if (reservedKeys.has(k)) return false;
      const bl = mem.blacklistedTiles.get(k);
      if (bl && bl.expiresAt > state.gameTime) return false;
      return true;
    })
    .sort((a, b) => {
      const da = Math.hypot(a.x + 0.5 - pawn.x, a.y + 0.5 - pawn.y);
      const db = Math.hypot(b.x + 0.5 - pawn.x, b.y + 0.5 - pawn.y);
      return da - db || a.y - b.y || a.x - b.x;
    });

  for (const tile of candidates) {
    const needsAdjacent = jobType === 'chop' || jobType === 'mine';
    if (needsAdjacent && !hasWalkableAdjacentTile(state, tile.x, tile.y)) {
      continue;
    }
    if (!canColonyReach(state, pawn.x, pawn.y, tile.x, tile.y, true)) {
      continue;
    }
    const alreadyAdjacent =
      Math.max(Math.abs(Math.floor(pawn.x) - tile.x), Math.abs(Math.floor(pawn.y) - tile.y)) <= 1;
    const path = alreadyAdjacent
      ? []
      : findPath(state, pawn.x, pawn.y, tile.x, tile.y, {
          faction: 'colony',
          adjacentOk: needsAdjacent,
          maxIterations: 400,
        });
    if (!alreadyAdjacent && path.length === 0) {
      continue;
    }
    return { tile, path };
  }
  return null;
}

/**
 * Anti-Stuck Chopping / Mining / Farming Watchdog:
 * Tracks per-pawn tile position and work progress across chop/mine/sow/harvest jobs.
 * If a pawn makes zero position or progress change for > 3.0 sim seconds, cleanly releases
 * the stuck job, blacklists that unreachable resource tile for 45 sim seconds, and selects
 * the nearest reachable adjacent work tile so resource gathering never stalls.
 */
export function detectAndBreakWorkStalls(state: GameState): WorkStallWatchdogResult {
  const mem = getWatchdogMemory(state);
  const now = state.gameTime;
  pruneExpiredBlacklists(mem, now);

  const activeColonistIds = new Set<string>();
  const reservedKeys = new Set<string>();
  for (const p of state.pawns) {
    if (!isLocalColonist(p)) continue;
    activeColonistIds.add(p.id);
    if (
      p.job.targetX !== undefined &&
      p.job.targetY !== undefined &&
      normalizeWatchedJobType(p.job.type) !== null
    ) {
      reservedKeys.add(tileKey(p.job.targetX, p.job.targetY));
    }
  }

  for (const id of mem.pawnWatchers.keys()) {
    if (!activeColonistIds.has(id)) {
      mem.pawnWatchers.delete(id);
    }
  }

  let checkedPawns = 0;
  let stallsBroken = 0;
  let reassignedCount = 0;
  const events: WorkStallBreakEvent[] = [];

  for (const pawn of state.pawns) {
    if (!isLocalColonist(pawn) || pawn.downed || pawn.drafted) {
      mem.pawnWatchers.delete(pawn.id);
      continue;
    }
    const watchedType = normalizeWatchedJobType(pawn.job.type);
    if (!watchedType || pawn.job.targetX === undefined || pawn.job.targetY === undefined) {
      mem.pawnWatchers.delete(pawn.id);
      continue;
    }

    checkedPawns++;
    const tx = pawn.job.targetX;
    const ty = pawn.job.targetY;
    const tileX = Math.floor(pawn.x);
    const tileY = Math.floor(pawn.y);
    const progress = typeof pawn.job.progress === 'number' ? pawn.job.progress : 0;
    const targetTile = state.tiles[ty]?.[tx];
    const naturalHp = targetTile ? targetTile.naturalHp : 0;

    const prev = mem.pawnWatchers.get(pawn.id);
    if (
      !prev ||
      prev.jobType !== watchedType ||
      prev.targetX !== tx ||
      prev.targetY !== ty ||
      now < prev.lastAdvanceTime
    ) {
      mem.pawnWatchers.set(pawn.id, {
        jobType: watchedType,
        targetX: tx,
        targetY: ty,
        lastTileX: tileX,
        lastTileY: tileY,
        lastX: pawn.x,
        lastY: pawn.y,
        lastProgress: progress,
        lastNaturalHp: naturalHp,
        lastAdvanceTime: now,
      });
      continue;
    }

    const moved =
      tileX !== prev.lastTileX ||
      tileY !== prev.lastTileY ||
      Math.hypot(pawn.x - prev.lastX, pawn.y - prev.lastY) >= 0.15;
    const madeProgress =
      progress > prev.lastProgress + 1e-4 ||
      (targetTile !== undefined && naturalHp < prev.lastNaturalHp - 1e-4);

    if (moved || madeProgress) {
      prev.lastTileX = tileX;
      prev.lastTileY = tileY;
      prev.lastX = pawn.x;
      prev.lastY = pawn.y;
      prev.lastProgress = progress;
      prev.lastNaturalHp = naturalHp;
      prev.lastAdvanceTime = now;
      continue;
    }

    const stalledDurationSec = now - prev.lastAdvanceTime;
    if (stalledDurationSec <= WORK_STALL_THRESHOLD_SEC) {
      continue;
    }

    // Stall detected (> 3.0 sim seconds with zero position/progress change)!
    const blockedKey = tileKey(tx, ty);
    const blacklistUntil = now + UNREACHABLE_TILE_BLACKLIST_SEC;
    mem.blacklistedTiles.set(blockedKey, {
      x: tx,
      y: ty,
      jobType: watchedType,
      blacklistedAt: now,
      expiresAt: blacklistUntil,
    });
    reservedKeys.delete(blockedKey);
    mem.pawnWatchers.delete(pawn.id);

    // Cleanly release the stuck job
    pawn.job = { type: 'idle', label: 'Idle' };
    pawn.path = [];
    pawn.idleWaitUntil = 0;
    pawn.stuckTimer = 0;

    // Redirect to the nearest reachable alternative work tile of the same category
    const replacement = findNearestReachableWorkTile(state, pawn, watchedType, mem, reservedKeys);
    let reassignedTo: { x: number; y: number } | null = null;
    if (replacement) {
      const nextTile = replacement.tile;
      const nextKey = tileKey(nextTile.x, nextTile.y);
      reservedKeys.add(nextKey);
      const label =
        watchedType === 'chop'
          ? 'Chopping timber'
          : watchedType === 'mine'
            ? nextTile.natural === 'steel_ore'
              ? 'Mining steel ore'
              : 'Mining stone'
            : watchedType === 'harvest'
              ? 'Harvesting crops'
              : 'Sowing crops';
      const progressMax =
        watchedType === 'chop' || watchedType === 'mine'
          ? 100
          : watchedType === 'harvest'
            ? 1.2
            : 1.1;
      pawn.job = {
        type: watchedType,
        targetX: nextTile.x,
        targetY: nextTile.y,
        progress: 0,
        progressMax,
        label,
      };
      pawn.path = replacement.path;
      mem.pawnWatchers.set(pawn.id, {
        jobType: watchedType,
        targetX: nextTile.x,
        targetY: nextTile.y,
        lastTileX: tileX,
        lastTileY: tileY,
        lastX: pawn.x,
        lastY: pawn.y,
        lastProgress: 0,
        lastNaturalHp: nextTile.naturalHp,
        lastAdvanceTime: now,
      });
      reassignedTo = { x: nextTile.x, y: nextTile.y };
      reassignedCount++;
    }

    stallsBroken++;
    events.push({
      pawnId: pawn.id,
      pawnName: pawn.name,
      jobType: watchedType,
      stalledDurationSec,
      blockedX: tx,
      blockedY: ty,
      blacklistUntil,
      reassignedTo,
      releasedToIdle: reassignedTo === null,
    });
  }

  return {
    checkedPawns,
    stallsBroken,
    reassignedCount,
    activeBlacklistCount: mem.blacklistedTiles.size,
    events,
  };
}
