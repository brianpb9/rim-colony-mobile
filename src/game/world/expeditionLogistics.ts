import { DAYS_PER_SEASON } from '../constants';
import { availableForAssignment } from '../character/journey';
import { simulationId, simulationRandom } from '../simulation';
import { addPawnMemory } from '../social/social';
import {
  FactionId,
  GameState,
  Pawn,
  ResourceType,
  SkillKey,
  WeaponType,
  WorldNode,
} from '../types';
import { getWorldDay, getWorldSeasonAndYear } from './worldCalendar';

export type TacticalSiteAction = 'raid' | 'sabotage' | 'stealth_steal';

export type SiteOperationalStatus =
  | 'untouched'
  | 'raided_cleared'
  | 'sabotaged'
  | 'pilfered'
  | 'reoccupied_hostile'
  | 'reoccupied_friendly'
  | 'seasonal_shift';

export type SiteDiscoveryMethod =
  | 'scout_patrol'
  | 'radio_intercept'
  | 'caravan_rumor'
  | 'site_chain_clue'
  | 'captured_map';

export interface SiteDiscoveryPath {
  id: string;
  method: SiteDiscoveryMethod;
  label: string;
  description: string;
  requiredSkill?: SkillKey;
  minSkillLevel?: number;
  prerequisiteNodeId?: string;
  requiredFactionId?: FactionId;
  minFactionGoodwill?: number;
  silverCost?: number;
  requiresResearchBench?: boolean;
  requiresDefeatedRaid?: boolean;
}

export interface DiscoveryEvidence {
  scoutPawnId?: string;
  sourceNodeId?: string;
  factionId?: FactionId;
  paySilver?: boolean;
  hasSignalIntercept?: boolean;
  capturedFromRaid?: boolean;
}

export interface DiscoveryResult {
  ok: boolean;
  alreadyDiscovered?: boolean;
  nodeId: string;
  pathId: string;
  method?: SiteDiscoveryMethod;
  reason?: string;
  summary: string;
  discoveredWorldDay?: number;
}

export interface ExpeditionProvisionPlan {
  nodeId: string;
  squadSize: number;
  distanceDays: number;
  mealsRequired: number;
  mealsAvailable: number;
  canFullyProvision: boolean;
  shortfallMeals: number;
  medicineRecommended: number;
  medicineAvailable: number;
  unprovisionedFoodPenalty: number;
  unprovisionedMoodPenalty: number;
  warning?: string;
}

export interface ExpeditionProvisionOptions {
  allowUnprovisioned?: boolean;
  packMedkit?: boolean;
}

export interface ExpeditionProvisionRecord {
  expeditionId: string;
  nodeId: string;
  pawnIds: string[];
  departedWorldDay: number;
  provisioned: boolean;
  mealsRequired: number;
  mealsDebited: number;
  shortfallMeals: number;
  medkitPacked: boolean;
  foodPenaltyApplied: number;
  moodPenaltyApplied: number;
  returnProcessed: boolean;
}

export interface ExpeditionProvisionOutcome {
  ok: boolean;
  reason?: 'invalid_node' | 'invalid_squad' | 'insufficient_rations';
  plan: ExpeditionProvisionPlan;
  record?: ExpeditionProvisionRecord;
  summary: string;
}

export interface SiteActionHistoryEntry {
  worldDay: number;
  action: TacticalSiteAction;
  passed: boolean;
  detected: boolean;
  summary: string;
}

export interface SiteEvolutionEvent {
  nodeId: string;
  nodeName: string;
  worldDay: number;
  previousStatus: SiteOperationalStatus;
  newStatus: SiteOperationalStatus;
  occupant: string;
  reopened: boolean;
  summary: string;
}

export interface SitePersistenceRecord {
  nodeId: string;
  status: SiteOperationalStatus;
  lastAction?: TacticalSiteAction;
  lastActionWorldDay?: number;
  lastVisitWorldDay?: number;
  alertLevel: number;
  enemyStrengthModifier: number;
  raidDelayUntilWorldDay: number;
  notoriety: number;
  occupant?: string;
  reoccupationCount: number;
  discoveredViaPath?: string;
  discoveredByPawnId?: string;
  discoveredWorldDay?: number;
  evidenceSummary?: string;
  actionHistory: SiteActionHistoryEntry[];
  evolutionHistory: SiteEvolutionEvent[];
}

export interface SiteOperationOutcome {
  ok: boolean;
  reason?: string;
  nodeId: string;
  action: TacticalSiteAction;
  passed: boolean;
  detected: boolean;
  loot: Partial<Record<ResourceType, number>>;
  weaponLoot?: Partial<Record<WeaponType, number>>;
  woundedPawnIds: string[];
  totalDamageTaken: number;
  goodwillChanges: Partial<Record<FactionId, number>>;
  raidDelayDays: number;
  enemyStrengthModifier: number;
  alertLevel: number;
  siteStatus: SiteOperationalStatus;
  summary: string;
}

export type LeaderDebtKind =
  | 'ransom_waived'
  | 'shelter_owed'
  | 'supply_credit'
  | 'border_truce'
  | 'blood_debt';

export type DebtForgivenessMethod =
  | 'mutual_aid'
  | 'joint_defense'
  | 'envoy_apology'
  | 'trade_concession'
  | 'echo_mediation';

export interface LeaderDiplomaticDebt {
  id: string;
  debtorFactionId: FactionId;
  creditorFactionId: FactionId;
  debtorLeaderName: string;
  creditorLeaderName: string;
  kind: LeaderDebtKind;
  magnitude: number; // 1..100
  silverEquivalent: number;
  createdWorldDay: number;
  dueWorldDay: number;
  status: 'open' | 'repaid' | 'forgiven' | 'defaulted';
  forgivenessMethod?: DebtForgivenessMethod;
  mediatorEchoId?: string;
  resolvedWorldDay?: number;
  resolutionNote?: string;
}

export interface ForgivenessEvaluation {
  eligible: boolean;
  method: DebtForgivenessMethod;
  reason?: string;
  silverCost: number;
  mealCost: number;
  medicineCost: number;
  mediatorEchoId?: string;
  mediatorEchoName?: string;
  goodwillBonusCreditor: number;
  goodwillBonusNeighbors: number;
  summary: string;
}

export interface DebtResolutionResult {
  ok: boolean;
  reason?: string;
  debt?: LeaderDiplomaticDebt;
  goodwillDeltas: Partial<Record<FactionId, number>>;
  resourcesSpent: Partial<Record<ResourceType, number>>;
  summary: string;
}

export interface FactionDiplomaticStanding {
  factionId: FactionId;
  factionName: string;
  baseGoodwill: number;
  openDebtCount: number;
  openDebtMagnitude: number;
  forgivenDebtCount: number;
  repaidDebtCount: number;
  defaultedDebtCount: number;
  effectiveStanding: number;
  tier: 'allied' | 'cordial' | 'neutral' | 'strained' | 'hostile';
}

export interface WorldLogisticsState {
  version: 1;
  provisions: Record<string, ExpeditionProvisionRecord>;
  sites: Record<string, SitePersistenceRecord>;
  leaderDebts: LeaderDiplomaticDebt[];
  lastEvolutionWorldDay: number;
  globalRaidDelayUntilWorldDay: number;
}

type GameStateWithLogistics = GameState & {
  worldLogistics?: WorldLogisticsState;
};

function makeId(prefix: string): string {
  const scoped = simulationId(prefix);
  if (scoped) return scoped;
  return `${prefix}_${Math.floor(simulationRandom() * 1e9).toString(36)}`;
}

export function ensureWorldLogistics(state: GameState): WorldLogisticsState {
  const s = state as GameStateWithLogistics;
  if (
    s.worldLogistics &&
    s.worldLogistics.version === 1 &&
    s.worldLogistics.sites &&
    s.worldLogistics.provisions &&
    Array.isArray(s.worldLogistics.leaderDebts)
  ) {
    return s.worldLogistics;
  }
  const created: WorldLogisticsState = {
    version: 1,
    provisions: {},
    sites: {},
    leaderDebts: [],
    lastEvolutionWorldDay: 0,
    globalRaidDelayUntilWorldDay: 0,
  };
  s.worldLogistics = created;
  return created;
}

export function getSitePersistence(state: GameState, nodeId: string): SitePersistenceRecord {
  const logistics = ensureWorldLogistics(state);
  if (!logistics.sites[nodeId]) {
    logistics.sites[nodeId] = {
      nodeId,
      status: 'untouched',
      alertLevel: 0,
      enemyStrengthModifier: 0,
      raidDelayUntilWorldDay: 0,
      notoriety: 0,
      reoccupationCount: 0,
      actionHistory: [],
      evolutionHistory: [],
    };
  }
  return logistics.sites[nodeId];
}

function adjustFaction(state: GameState, factionId: FactionId, delta: number): number {
  const faction = state.factions?.find((f) => f.id === factionId);
  if (!faction) return 0;
  const before = faction.goodwill;
  faction.goodwill = Math.max(-100, Math.min(100, Math.round(faction.goodwill + delta)));
  return faction.goodwill - before;
}

function getValidSquad(state: GameState, pawnIds: string[]): Pawn[] {
  const uniqueIds = Array.from(new Set(pawnIds));
  if (uniqueIds.length === 0) return [];
  const squad: Pawn[] = [];
  for (const id of uniqueIds) {
    const p = state.pawns.find((x) => x.id === id);
    if (!p || p.faction !== 'colony' || p.dead || p.downed || p.awayOnExpeditionId) {
      return [];
    }
    if (!availableForAssignment(state, p)) return [];
    squad.push(p);
  }
  return squad;
}

// ---------------------------------------------------------------------------
// 1. Upfront Expedition Ration / Supply Debit vs Unprovisioned Risk (RF-036)
// ---------------------------------------------------------------------------

export function calculateExpeditionProvisionPlan(
  state: GameState,
  nodeId: string,
  pawnIds: string[]
): ExpeditionProvisionPlan {
  const node = state.worldNodes?.find((n) => n.id === nodeId);
  const uniqueIds = Array.from(new Set(pawnIds));
  const squadSize = uniqueIds.length;
  const distanceDays = Math.max(1, node?.distanceDays ?? 1);
  // 2 meals per scout per travel day (round-trip factor)
  const mealsRequired = squadSize > 0 ? Math.max(1, squadSize * distanceDays * 2) : 0;
  const mealsAvailable = Math.max(0, Math.floor(state.resources.meal ?? 0));
  const shortfallMeals = Math.max(0, mealsRequired - mealsAvailable);
  const canFullyProvision = shortfallMeals === 0;
  const medicineRecommended = node?.risk === 'high' ? 1 : 0;
  const medicineAvailable = Math.max(0, Math.floor(state.resources.medicine ?? 0));

  const unprovisionedFoodPenalty = canFullyProvision
    ? 0
    : Math.min(38, 14 + shortfallMeals * 6);
  const unprovisionedMoodPenalty = canFullyProvision
    ? 0
    : -Math.min(16, 6 + shortfallMeals * 2);

  let warning: string | undefined;
  if (!canFullyProvision) {
    warning = `Short ${shortfallMeals} meal${shortfallMeals === 1 ? '' : 's'} (need ${mealsRequired}, have ${mealsAvailable}). Departing unprovisioned causes -${unprovisionedFoodPenalty} hunger & ${unprovisionedMoodPenalty} morale.`;
  } else if (medicineRecommended > 0 && medicineAvailable < medicineRecommended) {
    warning = 'High-risk sector with no field medkit available to pack.';
  }

  return {
    nodeId,
    squadSize,
    distanceDays,
    mealsRequired,
    mealsAvailable,
    canFullyProvision,
    shortfallMeals,
    medicineRecommended,
    medicineAvailable,
    unprovisionedFoodPenalty,
    unprovisionedMoodPenalty,
    warning,
  };
}

/**
 * Debits expedition travel rations (and optional medkit) upfront before departure,
 * or applies explicit unprovisioned hunger & morale penalties if departing short (RF-036).
 */
export function debitExpeditionProvisions(
  state: GameState,
  expeditionId: string,
  nodeId: string,
  pawnIds: string[],
  options: ExpeditionProvisionOptions = {}
): ExpeditionProvisionOutcome {
  const node = state.worldNodes?.find((n) => n.id === nodeId);
  const plan = calculateExpeditionProvisionPlan(state, nodeId, pawnIds);
  if (!node) {
    return {
      ok: false,
      reason: 'invalid_node',
      plan,
      summary: 'Cannot provision expedition: target sector does not exist.',
    };
  }

  const squad = getValidSquad(state, pawnIds);
  if (squad.length === 0 || squad.length !== new Set(pawnIds).size) {
    return {
      ok: false,
      reason: 'invalid_squad',
      plan,
      summary: 'Cannot provision expedition: all scouts must be living, healthy, and present.',
    };
  }

  if (!plan.canFullyProvision && !options.allowUnprovisioned) {
    return {
      ok: false,
      reason: 'insufficient_rations',
      plan,
      summary: `Expedition blocked: need ${plan.mealsRequired} Meals for travel rations (only ${plan.mealsAvailable} in stock).`,
    };
  }

  const mealsDebited = Math.min(plan.mealsAvailable, plan.mealsRequired);
  state.resources.meal = Math.max(0, (state.resources.meal ?? 0) - mealsDebited);

  let medkitPacked = false;
  if (options.packMedkit && (state.resources.medicine ?? 0) >= 1) {
    state.resources.medicine -= 1;
    medkitPacked = true;
  }

  const provisioned = plan.canFullyProvision;
  let foodPenaltyApplied = 0;
  let moodPenaltyApplied = 0;

  if (!provisioned) {
    foodPenaltyApplied = plan.unprovisionedFoodPenalty;
    moodPenaltyApplied = plan.unprovisionedMoodPenalty;
    for (const scout of squad) {
      scout.food = Math.max(8, Math.round(scout.food - foodPenaltyApplied));
      scout.thoughts = scout.thoughts.filter((t) => t.id !== 'expedition_unprovisioned');
      scout.thoughts.push({
        id: 'expedition_unprovisioned',
        label: `Departed ${node.name} short on travel rations (-${plan.shortfallMeals} Meals)`,
        moodDelta: moodPenaltyApplied,
        expiresAt: state.gameTime + 480,
      });
      scout.mood = Math.max(0, Math.round(scout.mood + moodPenaltyApplied));
    }
  }

  const logistics = ensureWorldLogistics(state);
  const record: ExpeditionProvisionRecord = {
    expeditionId,
    nodeId,
    pawnIds: squad.map((p) => p.id),
    departedWorldDay: getWorldDay(state),
    provisioned,
    mealsRequired: plan.mealsRequired,
    mealsDebited,
    shortfallMeals: plan.shortfallMeals,
    medkitPacked,
    foodPenaltyApplied,
    moodPenaltyApplied,
    returnProcessed: false,
  };
  logistics.provisions[expeditionId] = record;

  const summary = provisioned
    ? `Packed ${mealsDebited} Travel Meals${medkitPacked ? ' + 1 Field Medkit' : ''} for ${node.name}.`
    : `Departed ${node.name} UNPROVISIONED (packed ${mealsDebited}/${plan.mealsRequired} Meals): squad suffered -${foodPenaltyApplied} Food & ${moodPenaltyApplied} Mood.`;

  return {
    ok: true,
    plan,
    record,
    summary,
  };
}

/**
 * Applies return-trip logistical effects: unprovisioned squads arrive exhausted &
 * hungry; packed medkits stabilize wounded returning scouts.
 */
export function applyExpeditionReturnLogistics(
  state: GameState,
  expeditionId: string
): { processed: boolean; note: string } {
  const logistics = ensureWorldLogistics(state);
  const record = logistics.provisions[expeditionId];
  if (!record || record.returnProcessed) {
    return { processed: false, note: '' };
  }

  record.returnProcessed = true;
  const returningSquad = record.pawnIds
    .map((id) => state.pawns.find((p) => p.id === id))
    .filter((p): p is Pawn => Boolean(p && !p.dead));

  const notes: string[] = [];

  if (!record.provisioned && returningSquad.length > 0) {
    for (const p of returningSquad) {
      p.food = Math.max(5, Math.round(p.food - Math.min(18, 6 + record.shortfallMeals * 3)));
      p.rest = Math.max(10, Math.round(p.rest - 12));
      p.thoughts = p.thoughts.filter((t) => t.id !== 'expedition_starved_march');
      p.thoughts.push({
        id: 'expedition_starved_march',
        label: 'Marched home on empty rations',
        moodDelta: -8,
        expiresAt: state.gameTime + 360,
      });
    }
    notes.push('Team returned hungry and exhausted from marching without full rations.');
  }

  if (record.medkitPacked) {
    const wounded = returningSquad.find((p) => p.hp < p.maxHp || p.bleeding > 0);
    if (wounded) {
      wounded.bleeding = 0;
      wounded.hp = Math.min(wounded.maxHp, wounded.hp + 15);
      notes.push(`Field medkit stabilized ${wounded.name} on the return march (+15 HP, bleeding stopped).`);
    } else {
      // Unused packed medkit returns to colony stores!
      state.resources.medicine = (state.resources.medicine ?? 0) + 1;
      notes.push('Unused field medkit returned to colony medicine stores (+1 Medicine).');
    }
  }

  return { processed: true, note: notes.join(' ') };
}

// ---------------------------------------------------------------------------
// 2. Multi-Path World Site Discovery Requiring Valid Scout/Evidence (RF-019, RF-021)
// ---------------------------------------------------------------------------

const SITE_DISCOVERY_CATALOG: Record<string, SiteDiscoveryPath[]> = {
  node_signal_404: [
    {
      id: 'signal_scout_triangulation',
      method: 'scout_patrol',
      label: 'Ridge Patrol Bearing',
      description: 'Send a mobile scout (Shooting or Intellectual >= 3) to triangulate the crater ping.',
      requiredSkill: 'intellectual',
      minSkillLevel: 3,
    },
    {
      id: 'signal_radio_sweep',
      method: 'radio_intercept',
      label: 'Relay Frequency Sweep',
      description: 'Use a Research Bench with an Intellectual >= 4 colonist to lock onto the distress carrier.',
      requiredSkill: 'intellectual',
      minSkillLevel: 4,
      requiresResearchBench: true,
    },
  ],
  node_bunker_d7: [
    {
      id: 'bunker_signal_chain',
      method: 'site_chain_clue',
      label: 'Decode Signal 404 Coordinates',
      description: 'Extract Delta-7 coordinates from a resolved Signal 404 Crater expedition.',
      prerequisiteNodeId: 'node_signal_404',
    },
    {
      id: 'bunker_radio_intercept',
      method: 'radio_intercept',
      label: 'Research Bench Telemetry Lock',
      description: 'Have a present scholar (Intellectual >= 5) triangulate Starfarer IFF pings at a Research Bench.',
      requiredSkill: 'intellectual',
      minSkillLevel: 5,
      requiresResearchBench: true,
    },
    {
      id: 'bunker_guild_chart',
      method: 'caravan_rumor',
      label: 'Starfarer Guild Survey Chart',
      description: 'Purchase pre-collapse bunker coordinates from Starfarer Guild (Goodwill >= 20, 30 Silver).',
      requiredFactionId: 'starfarer_guild',
      minFactionGoodwill: 20,
      silverCost: 30,
    },
  ],
  node_ancient_vault: [
    {
      id: 'vault_bunker_key',
      method: 'site_chain_clue',
      label: 'Bunker Delta-7 Orbital Key',
      description: 'Recover orbital vault telemetry from a resolved Buried Bunker Delta-7 site.',
      prerequisiteNodeId: 'node_bunker_d7',
    },
    {
      id: 'vault_deep_scout',
      method: 'scout_patrol',
      label: 'High-Ridge Recon Sweep',
      description: 'Have a seasoned scout (Shooting >= 6) trace orbital debris trails across the northern ridge.',
      requiredSkill: 'shooting',
      minSkillLevel: 6,
    },
    {
      id: 'vault_radio_decode',
      method: 'radio_intercept',
      label: 'Automaton Beacon Intercept',
      description: 'Decode dormant Drift Automaton pulses at a Research Bench (Intellectual >= 6).',
      requiredSkill: 'intellectual',
      minSkillLevel: 6,
      requiresResearchBench: true,
    },
  ],
  node_dead_town: [
    {
      id: 'town_scout_tracks',
      method: 'scout_patrol',
      label: 'Old Road Survey',
      description: 'Send a living scout (Growing or Construction >= 3) along the overgrown market road.',
      requiredSkill: 'construction',
      minSkillLevel: 3,
    },
    {
      id: 'town_outlander_tip',
      method: 'caravan_rumor',
      label: 'Outlander Homestead Map',
      description: 'Get directions to Ashen Crossing from Outlander Union neighbors (Goodwill >= 10).',
      requiredFactionId: 'outlander_union',
      minFactionGoodwill: 10,
      silverCost: 0,
    },
  ],
  node_smuggler_cove: [
    {
      id: 'smuggler_radio_code',
      method: 'radio_intercept',
      label: 'Unlicensed Strobe Intercept',
      description: 'Crack contraband strobe timings at a Research Bench (Intellectual >= 4).',
      requiredSkill: 'intellectual',
      minSkillLevel: 4,
      requiresResearchBench: true,
    },
    {
      id: 'smuggler_guild_whisper',
      method: 'caravan_rumor',
      label: 'Caravan Whisper Lead',
      description: 'Buy black-market relay coordinates from Starfarer traders (Goodwill >= 15, 25 Silver).',
      requiredFactionId: 'starfarer_guild',
      minFactionGoodwill: 15,
      silverCost: 25,
    },
  ],
  node_shrine: [
    {
      id: 'shrine_scout_compass',
      method: 'scout_patrol',
      label: 'Harmonic Compass Bearing',
      description: 'Follow magnetic compass drift with a present scout (Intellectual >= 3).',
      requiredSkill: 'intellectual',
      minSkillLevel: 3,
    },
    {
      id: 'shrine_outlander_lore',
      method: 'caravan_rumor',
      label: 'Pilgrim Trail Directions',
      description: 'Learn the Whispering Monolith trail from Outlander Union travelers (Goodwill >= 15).',
      requiredFactionId: 'outlander_union',
      minFactionGoodwill: 15,
      silverCost: 0,
    },
  ],
  node_pirate_camp: [
    {
      id: 'pirate_captured_map',
      method: 'captured_map',
      label: 'Captured Raider Map',
      description: 'Trace Bloodclaw staging coordinates from a defeated raid (requires >= 1 defeated raid + living scout).',
      requiredSkill: 'shooting',
      minSkillLevel: 3,
      requiresDefeatedRaid: true,
    },
    {
      id: 'pirate_scout_tracks',
      method: 'scout_patrol',
      label: 'Track Raider Footprints',
      description: 'Track raider supply sleds with an experienced scout (Shooting >= 5).',
      requiredSkill: 'shooting',
      minSkillLevel: 5,
    },
    {
      id: 'pirate_outlander_intel',
      method: 'caravan_rumor',
      label: 'Outlander Border Warning',
      description: 'Receive Bloodclaw camp sightings from Outlander Union scouts (Goodwill >= 20).',
      requiredFactionId: 'outlander_union',
      minFactionGoodwill: 20,
      silverCost: 0,
    },
  ],
};

/**
 * Returns at least 2 distinct discovery paths for any world site (RF-021).
 */
export function getSiteDiscoveryPaths(nodeId: string): SiteDiscoveryPath[] {
  const listed = SITE_DISCOVERY_CATALOG[nodeId];
  if (listed && listed.length >= 2) {
    return listed.map((p) => ({ ...p }));
  }
  // Fallback for Echo cities or custom dynamically generated sites: always >= 2 paths
  return [
    {
      id: `${nodeId}_scout_survey`,
      method: 'scout_patrol',
      label: 'Frontier Scout Survey',
      description: 'Chart sector bearings using a present, healthy colonist scout (Intellectual >= 3).',
      requiredSkill: 'intellectual',
      minSkillLevel: 3,
    },
    {
      id: `${nodeId}_neighbor_directions`,
      method: 'caravan_rumor',
      label: 'Neighboring Caravan Directions',
      description: 'Confirm sector location through Outlander Union contacts (Goodwill >= 10).',
      requiredFactionId: 'outlander_union',
      minFactionGoodwill: 10,
      silverCost: 0,
    },
  ];
}

function hasWorkingResearchBench(state: GameState): boolean {
  return state.tiles.some((row) =>
    row.some((t) => t.structure?.type === 'research_bench' && (t.structure.hp ?? 1) > 0)
  );
}

/**
 * Attempts to discover a world site along a specific discovery path, strictly
 * verifying real scout/evidence preconditions (RF-019, RF-021).
 */
export function attemptSiteDiscovery(
  state: GameState,
  nodeId: string,
  pathId: string,
  evidence: DiscoveryEvidence
): DiscoveryResult {
  const node = state.worldNodes?.find((n) => n.id === nodeId);
  if (!node) {
    return {
      ok: false,
      nodeId,
      pathId,
      reason: 'unknown_site',
      summary: `Unknown world site "${nodeId}".`,
    };
  }

  const paths = getSiteDiscoveryPaths(nodeId);
  const path = paths.find((p) => p.id === pathId);
  if (!path) {
    return {
      ok: false,
      nodeId,
      pathId,
      reason: 'unknown_path',
      summary: `Discovery path "${pathId}" does not apply to ${node.name}.`,
    };
  }

  if (node.discovered) {
    return {
      ok: true,
      alreadyDiscovered: true,
      nodeId,
      pathId,
      method: path.method,
      summary: `${node.name} is already charted on the world map.`,
    };
  }

  let verifiedScout: Pawn | undefined;
  let evidenceSummary = '';

  const requireValidScout = (skill?: SkillKey, minLevel = 1): string | null => {
    if (!evidence.scoutPawnId) return 'A living, present scout pawn must be assigned.';
    const pawn = state.pawns.find((p) => p.id === evidence.scoutPawnId);
    if (!pawn || pawn.faction !== 'colony') return 'Assigned scout is not a colony member.';
    if (pawn.dead) return `${pawn.name} is dead and cannot verify field evidence.`;
    if (pawn.downed) return `${pawn.name} is downed and cannot scout.`;
    if (pawn.awayOnExpeditionId) return `${pawn.name} is currently away on another expedition.`;
    if (!availableForAssignment(state, pawn)) return `${pawn.name} is unavailable for assignment.`;
    if (skill) {
      const effective = pawn.skills[skill] + (pawn.hasBionic ? 3 : 0);
      if (effective < minLevel) {
        return `${pawn.name}'s ${skill} skill (${effective}) is below required ${minLevel}.`;
      }
    }
    verifiedScout = pawn;
    return null;
  };

  if (path.method === 'site_chain_clue') {
    const reqId = path.prerequisiteNodeId;
    const sourceId = evidence.sourceNodeId ?? reqId;
    const sourceNode = state.worldNodes?.find((n) => n.id === sourceId);
    if (!sourceNode || (reqId && sourceNode.id !== reqId) || !sourceNode.resolved) {
      return {
        ok: false,
        nodeId,
        pathId,
        method: path.method,
        reason: 'missing_prerequisite_clue',
        summary: `Discovery denied: must first resolve ${reqId ?? 'prerequisite site'} to recover authentic coordinates.`,
      };
    }
    evidenceSummary = `Recovered coordinates from resolved ${sourceNode.name}.`;
  } else if (path.method === 'scout_patrol') {
    const err = requireValidScout(path.requiredSkill, path.minSkillLevel ?? 3);
    if (err) {
      return {
        ok: false,
        nodeId,
        pathId,
        method: path.method,
        reason: 'invalid_scout',
        summary: `Scout patrol failed: ${err}`,
      };
    }
    evidenceSummary = `${verifiedScout!.name} charted ${node.name} via ${path.label}.`;
  } else if (path.method === 'radio_intercept') {
    if (path.requiresResearchBench && !hasWorkingResearchBench(state)) {
      return {
        ok: false,
        nodeId,
        pathId,
        method: path.method,
        reason: 'missing_research_bench',
        summary: 'Radio intercept requires a built, intact Research Bench.',
      };
    }
    const err = requireValidScout(path.requiredSkill ?? 'intellectual', path.minSkillLevel ?? 4);
    if (err) {
      return {
        ok: false,
        nodeId,
        pathId,
        method: path.method,
        reason: 'invalid_operator',
        summary: `Radio intercept failed: ${err}`,
      };
    }
    if (evidence.hasSignalIntercept === false) {
      return {
        ok: false,
        nodeId,
        pathId,
        method: path.method,
        reason: 'no_signal_evidence',
        summary: 'No radio carrier signal was logged to triangulate.',
      };
    }
    evidenceSummary = `${verifiedScout!.name} triangulated ${node.name} from the Research Bench.`;
  } else if (path.method === 'caravan_rumor') {
    const targetFactionId = evidence.factionId ?? path.requiredFactionId;
    const faction = state.factions?.find((f) => f.id === targetFactionId);
    if (!faction || (path.requiredFactionId && faction.id !== path.requiredFactionId)) {
      return {
        ok: false,
        nodeId,
        pathId,
        method: path.method,
        reason: 'invalid_faction',
        summary: `Caravan intel requires contact with ${path.requiredFactionId ?? 'a neighboring faction'}.`,
      };
    }
    const minGw = path.minFactionGoodwill ?? 10;
    if (faction.goodwill < minGw) {
      return {
        ok: false,
        nodeId,
        pathId,
        method: path.method,
        reason: 'insufficient_goodwill',
        summary: `${faction.name} will not share coordinates (Goodwill ${faction.goodwill}, need ${minGw}+).`,
      };
    }
    const cost = path.silverCost ?? 0;
    if (cost > 0) {
      if (evidence.paySilver === false || (state.resources.silver ?? 0) < cost) {
        return {
          ok: false,
          nodeId,
          pathId,
          method: path.method,
          reason: 'insufficient_silver',
          summary: `${faction.name} asks ${cost} Silver for verified survey charts (have ${state.resources.silver ?? 0}).`,
        };
      }
      state.resources.silver -= cost;
    }
    evidenceSummary = `Acquired verified coordinates from ${faction.name}${cost > 0 ? ` for ${cost} Silver` : ''}.`;
  } else if (path.method === 'captured_map') {
    const defeatedRaids = Math.max(
      state.raidsDefeated ?? 0,
      state.stats?.raidersDefeated ?? 0,
      state.directorState?.raidMemory?.raidsCount ?? 0
    );
    if (path.requiresDefeatedRaid && defeatedRaids <= 0 && !evidence.capturedFromRaid) {
      return {
        ok: false,
        nodeId,
        pathId,
        method: path.method,
        reason: 'missing_raid_evidence',
        summary: 'No captured raider intel available — repel a raid first to recover staging charts.',
      };
    }
    const err = requireValidScout(path.requiredSkill ?? 'shooting', path.minSkillLevel ?? 3);
    if (err) {
      return {
        ok: false,
        nodeId,
        pathId,
        method: path.method,
        reason: 'invalid_scout',
        summary: `Map verification failed: ${err}`,
      };
    }
    evidenceSummary = `${verifiedScout!.name} verified captured Bloodclaw staging charts.`;
  }

  const worldDay = getWorldDay(state);
  node.discovered = true;
  const siteRec = getSitePersistence(state, node.id);
  siteRec.discoveredViaPath = path.id;
  siteRec.discoveredByPawnId = verifiedScout?.id;
  siteRec.discoveredWorldDay = worldDay;
  siteRec.evidenceSummary = evidenceSummary;

  return {
    ok: true,
    nodeId: node.id,
    pathId: path.id,
    method: path.method,
    discoveredWorldDay: worldDay,
    summary: `Discovered ${node.name} via ${path.label}: ${evidenceSummary}`,
  };
}

// ---------------------------------------------------------------------------
// 3. Distinct Raid vs Sabotage vs Stealth-Steal Persistent Consequences (RF-035)
// ---------------------------------------------------------------------------

/**
 * Records a tactical site action onto persistent site state (also called from
 * `livingWorld.ts` when resolving expedition choices).
 */
export function recordExpeditionSiteAction(
  state: GameState,
  nodeId: string,
  action: TacticalSiteAction,
  passed: boolean,
  detected: boolean,
  summary: string
): SitePersistenceRecord {
  const worldDay = getWorldDay(state);
  const logistics = ensureWorldLogistics(state);
  const rec = getSitePersistence(state, nodeId);

  rec.lastAction = action;
  rec.lastActionWorldDay = worldDay;
  rec.lastVisitWorldDay = worldDay;

  if (action === 'raid') {
    rec.status = 'raided_cleared';
    rec.raidDelayUntilWorldDay = Math.max(rec.raidDelayUntilWorldDay, worldDay + (passed ? 6 : 3));
    rec.notoriety = Math.min(10, rec.notoriety + 2);
    rec.occupant = 'cleared_ruins';
    logistics.globalRaidDelayUntilWorldDay = Math.max(
      logistics.globalRaidDelayUntilWorldDay,
      rec.raidDelayUntilWorldDay
    );
  } else if (action === 'sabotage') {
    rec.status = 'sabotaged';
    rec.enemyStrengthModifier = Math.max(-4, rec.enemyStrengthModifier - (passed ? 2 : 1));
    rec.raidDelayUntilWorldDay = Math.max(rec.raidDelayUntilWorldDay, worldDay + (passed ? 9 : 5));
    rec.notoriety = Math.min(10, rec.notoriety + 1);
    rec.occupant = 'crippled_depot';
    logistics.globalRaidDelayUntilWorldDay = Math.max(
      logistics.globalRaidDelayUntilWorldDay,
      rec.raidDelayUntilWorldDay
    );
  } else {
    // stealth_steal
    rec.status = 'pilfered';
    rec.alertLevel = Math.min(5, rec.alertLevel + (detected ? 2 : 1));
    rec.occupant = 'alert_garrison';
  }

  rec.actionHistory.push({
    worldDay,
    action,
    passed,
    detected,
    summary,
  });
  if (rec.actionHistory.length > 12) {
    rec.actionHistory = rec.actionHistory.slice(-12);
  }
  return rec;
}

/**
 * Executes a distinct tactical site operation (`raid`, `sabotage`, or `stealth_steal`)
 * with diverging loot, wound risk, faction goodwill, enemy strength/raid delay, and
 * persistent site state (RF-035).
 */
export function executeSiteOperation(
  state: GameState,
  nodeId: string,
  action: TacticalSiteAction,
  squadPawnIds: string[],
  rng: () => number = simulationRandom
): SiteOperationOutcome {
  const node = state.worldNodes?.find((n) => n.id === nodeId);
  const emptyFail = (reason: string, summary: string): SiteOperationOutcome => ({
    ok: false,
    reason,
    nodeId,
    action,
    passed: false,
    detected: false,
    loot: {},
    woundedPawnIds: [],
    totalDamageTaken: 0,
    goodwillChanges: {},
    raidDelayDays: 0,
    enemyStrengthModifier: 0,
    alertLevel: 0,
    siteStatus: 'untouched',
    summary,
  });

  if (!node || !node.discovered) {
    return emptyFail('undiscovered_site', 'Cannot run operation on an undiscovered world site.');
  }
  if (node.resolved && node.kind !== 'echo_city') {
    return emptyFail('site_depleted', `${node.name} is already cleared until regional conditions shift.`);
  }

  const squad = getValidSquad(state, squadPawnIds);
  if (squad.length === 0 || squad.length !== new Set(squadPawnIds).size) {
    return emptyFail('invalid_squad', 'Operation requires at least 1 living, present, healthy colonist.');
  }

  const siteRec = getSitePersistence(state, node.id);
  const worldDay = getWorldDay(state);
  const loot: Partial<Record<ResourceType, number>> = {};
  const weaponLoot: Partial<Record<WeaponType, number>> = {};
  const woundedPawnIds: string[] = [];
  const goodwillChanges: Partial<Record<FactionId, number>> = {};
  let totalDamageTaken = 0;

  const bestSkill = (key: SkillKey) =>
    Math.max(...squad.map((p) => p.skills[key] + (p.hasBionic ? 3 : 0)));

  let passed = false;
  let detected = false;
  let raidDelayDays = 0;
  let summary = '';

  if (action === 'raid') {
    detected = true;
    const shooting = bestSkill('shooting');
    const melee = bestSkill('melee');
    const score = Math.max(shooting, melee) + Math.floor(rng() * 4);
    passed = score >= 7;

    loot.silver = passed ? 180 : 85;
    loot.steel = passed ? 35 : 15;
    if (passed) {
      weaponLoot.rifle = 1;
      if (!state.weaponStash) state.weaponStash = {};
      state.weaponStash.rifle = (state.weaponStash.rifle ?? 0) + 1;
    }

    // Raid always risks real combat wounds (heavier on fail)
    const woundDmg = passed ? 8 : 22;
    for (const p of squad) {
      if (!passed || rng() < 0.55) {
        const applied = Math.min(p.hp - 15, woundDmg);
        if (applied > 0) {
          p.hp -= applied;
          woundedPawnIds.push(p.id);
          totalDamageTaken += applied;
        }
      }
    }

    goodwillChanges.bloodclaw_pirates = adjustFaction(state, 'bloodclaw_pirates', -25);
    goodwillChanges.outlander_union = adjustFaction(state, 'outlander_union', passed ? 20 : 8);
    raidDelayDays = passed ? 6 : 3;

    state.resources.silver += loot.silver;
    state.resources.steel += loot.steel;
    node.resolved = true;
    node.resolvedDay = state.day;
    summary = passed
      ? `Direct raid crushed ${node.name} (+${loot.silver} Silver, +${loot.steel} Steel, 1x Bolt Rifle; raids delayed ${raidDelayDays}d; Bloodclaw hostility spiked).`
      : `Costly raid on ${node.name} withdrew with +${loot.silver} Silver & +${loot.steel} Steel (-${totalDamageTaken} total squad HP).`;
  } else if (action === 'sabotage') {
    const construction = bestSkill('construction');
    const intellect = bestSkill('intellectual');
    const score = Math.max(construction, intellect) + Math.floor(rng() * 4);
    passed = score >= 6;
    detected = !passed;

    loot.silver = passed ? 115 : 65;
    loot.steel = passed ? 45 : 25;

    if (!passed && squad[0]) {
      const dmg = Math.min(squad[0].hp - 15, 10);
      if (dmg > 0) {
        squad[0].hp -= dmg;
        woundedPawnIds.push(squad[0].id);
        totalDamageTaken += dmg;
      }
    }

    goodwillChanges.starfarer_guild = adjustFaction(state, 'starfarer_guild', passed ? 15 : 8);
    goodwillChanges.bloodclaw_pirates = adjustFaction(state, 'bloodclaw_pirates', -15);
    raidDelayDays = passed ? 9 : 5;

    // Directly cripple Bloodclaw strength persistently
    const pirates = state.factions?.find((f) => f.id === 'bloodclaw_pirates');
    if (pirates) {
      pirates.strength = Math.max(1, pirates.strength - (passed ? 2 : 1));
    }

    state.resources.silver += loot.silver;
    state.resources.steel += loot.steel;
    node.resolved = true;
    node.resolvedDay = state.day;
    summary = passed
      ? `Sabotaged fuel & comms at ${node.name} (+${loot.silver} Silver, +${loot.steel} Steel; enemy strength crippled, raids delayed ${raidDelayDays}d).`
      : `Partial sabotage at ${node.name} (+${loot.silver} Silver, +${loot.steel} Steel; patrol grazed squad -${totalDamageTaken} HP).`;
  } else {
    // stealth_steal
    const intellect = bestSkill('intellectual');
    const alertPenalty = siteRec.alertLevel * 2;
    const score = intellect - alertPenalty + Math.floor(rng() * 4);
    passed = score >= 5;
    detected = !passed;

    loot.silver = passed ? 95 : 50;
    loot.medicine = passed ? 3 : 1;

    if (detected) {
      goodwillChanges.bloodclaw_pirates = adjustFaction(state, 'bloodclaw_pirates', -12);
      if (squad[0]) {
        const dmg = Math.min(squad[0].hp - 15, 6);
        if (dmg > 0) {
          squad[0].hp -= dmg;
          woundedPawnIds.push(squad[0].id);
          totalDamageTaken += dmg;
        }
      }
    } else {
      // Undetected theft avoids open-war escalation!
      goodwillChanges.bloodclaw_pirates = adjustFaction(state, 'bloodclaw_pirates', -4);
    }

    raidDelayDays = 0; // Garrison remains intact
    state.resources.silver += loot.silver;
    state.resources.medicine += loot.medicine;
    node.resolved = true;
    node.resolvedDay = state.day;
    summary = detected
      ? `Stealth heist at ${node.name} tripped perimeter sensors (+${loot.silver} Silver, +${loot.medicine} Meds; security alert raised).`
      : `Clean stealth heist at ${node.name} (+${loot.silver} Silver, +${loot.medicine} Meds; zero combat wounds, garrison intact on heightened alert).`;
  }

  const updated = recordExpeditionSiteAction(state, node.id, action, passed, detected, summary);
  node.visits = (node.visits ?? 0) + 1;
  node.resolvedOutcome = summary;

  // Record memory on squad members
  for (const p of squad) {
    addPawnMemory(state, p, {
      kind: 'expedition',
      moodDelta: passed ? 6 : -3,
      opinionDelta: 0,
      summary: `Executed ${action.replace('_', ' ')} at ${node.name} on World Day ${worldDay}.`,
    });
  }

  return {
    ok: true,
    nodeId: node.id,
    action,
    passed,
    detected,
    loot,
    weaponLoot: Object.keys(weaponLoot).length > 0 ? weaponLoot : undefined,
    woundedPawnIds,
    totalDamageTaken,
    goodwillChanges,
    raidDelayDays,
    enemyStrengthModifier: updated.enemyStrengthModifier,
    alertLevel: updated.alertLevel,
    siteStatus: updated.status,
    summary,
  };
}

// ---------------------------------------------------------------------------
// 4. Visited-Site Re-Occupation & Seasonal Evolution (RF-038)
// ---------------------------------------------------------------------------

/**
 * Evolves visited/cleared world sites after quiet seasons have elapsed on the
 * persistent World Day calendar (RF-038). Never immediately re-opens recently
 * cleared sites (requires >= DAYS_PER_SEASON quiet World Days).
 */
export function stepWorldSiteEvolution(
  state: GameState,
  options?: { quietSeasonDays?: number }
): SiteEvolutionEvent[] {
  const events: SiteEvolutionEvent[] = [];
  if (!state.worldNodes || state.worldNodes.length === 0) return events;

  const existingLogistics = (state as GameStateWithLogistics).worldLogistics;
  const hasAnyVisitedSite =
    Boolean(existingLogistics && Object.keys(existingLogistics.sites).length > 0) ||
    state.worldNodes.some((n) => n.kind !== 'echo_city' && n.resolved);
  if (!hasAnyVisitedSite) return events;

  const worldDay = getWorldDay(state);
  const logistics = ensureWorldLogistics(state);
  const quietThreshold = Math.max(DAYS_PER_SEASON, options?.quietSeasonDays ?? DAYS_PER_SEASON);
  if (logistics.lastEvolutionWorldDay === worldDay) return events;
  logistics.lastEvolutionWorldDay = worldDay;

  const { season } = getWorldSeasonAndYear(worldDay);
  const outlanderGoodwill =
    state.factions?.find((f) => f.id === 'outlander_union')?.goodwill ?? 0;

  for (const node of state.worldNodes) {
    if (node.kind === 'echo_city') continue;
    if (!node.resolved && !logistics.sites[node.id]?.lastVisitWorldDay) continue;

    // Never mutate a site that currently has an expedition en route
    if (state.activeExpeditions?.some((e) => e.nodeId === node.id)) continue;

    const rec = getSitePersistence(state, node.id);
    const anchorDay = rec.lastVisitWorldDay ?? node.resolvedDay;
    if (anchorDay === undefined) continue;

    const requiredQuiet =
      rec.status === 'sabotaged' ? quietThreshold + 4 : quietThreshold;
    const elapsedQuiet = worldDay - anchorDay;
    if (elapsedQuiet < requiredQuiet) continue;

    const previousStatus = rec.status;
    let newStatus: SiteOperationalStatus = rec.status;
    let occupant = rec.occupant ?? 'wanderers';
    let reopened = false;
    let summary = '';

    if (node.kind === 'pirate_camp') {
      if (rec.status === 'raided_cleared' && outlanderGoodwill >= 35) {
        newStatus = 'reoccupied_friendly';
        occupant = 'outlander_rangers';
        reopened = true;
        node.risk = 'low';
        node.clueText = `Former Bloodclaw camp claimed by Outlander Rangers during quiet ${season}. Safe supply stop & intel exchange.`;
        summary = `${node.name} was claimed by Outlander Rangers after ${elapsedQuiet} quiet days.`;
      } else if (rec.status === 'sabotaged') {
        newStatus = 'reoccupied_hostile';
        occupant = 'makeshift_scavengers';
        reopened = true;
        node.risk = 'medium';
        node.clueText = `Scorched depots at ${node.name} were re-occupied by scavengers rebuilding makeshift rigs.`;
        summary = `Sabotaged ${node.name} saw scavenger re-occupation after ${elapsedQuiet} quiet days.`;
      } else {
        newStatus = 'reoccupied_hostile';
        occupant = rec.status === 'pilfered' ? 'fortified_garrison' : 'raider_splinter';
        reopened = true;
        rec.alertLevel = Math.min(5, rec.alertLevel + 1);
        node.risk = 'high';
        node.clueText =
          rec.status === 'pilfered'
            ? `After past thefts, Bloodclaw guards rotated stashes and doubled patrols at ${node.name}.`
            : `A Bloodclaw splinter crew re-occupied ${node.name} over the quiet ${season}.`;
        summary = `${node.name} shifted to ${occupant.replace('_', ' ')} after ${elapsedQuiet} quiet days.`;
      }
    } else if (node.kind === 'ruined_city' || node.kind === 'shrine' || node.kind === 'smuggler') {
      newStatus = 'seasonal_shift';
      occupant =
        node.kind === 'ruined_city'
          ? 'refugee_squatters'
          : node.kind === 'smuggler'
            ? 'new_relay_broker'
            : 'seasonal_pilgrims';
      reopened = true;
      node.clueText = `Seasonal shift (${season}): ${occupant.replace(/_/g, ' ')} have moved into ${node.name}.`;
      summary = `${node.name} evolved over quiet ${season}: ${occupant.replace(/_/g, ' ')} arrived.`;
    } else {
      // Bunker / shipwreck / signal: can undergo seasonal salvage/scavenger re-occupation
      newStatus = 'seasonal_shift';
      occupant = 'frontier_scavengers';
      reopened = true;
      node.clueText = `Frontier scavengers set up camp near ${node.name} during ${season}, exposing new side shafts.`;
      summary = `Scavengers moved into ${node.name} after ${elapsedQuiet} quiet days.`;
    }

    rec.status = newStatus;
    rec.occupant = occupant;
    rec.reoccupationCount += 1;
    rec.lastVisitWorldDay = worldDay;

    if (reopened) {
      node.resolved = false;
      node.mysteryStage = 1;
      // Clear legacy claim ID for this new seasonal incarnation while keeping evolution history
      const claimable = node as WorldNode & { claimedIds?: string[] };
      claimable.claimedIds = [];
    }

    const ev: SiteEvolutionEvent = {
      nodeId: node.id,
      nodeName: node.name,
      worldDay,
      previousStatus,
      newStatus,
      occupant,
      reopened,
      summary,
    };
    rec.evolutionHistory.push(ev);
    if (rec.evolutionHistory.length > 8) rec.evolutionHistory = rec.evolutionHistory.slice(-8);
    events.push(ev);

    if (!state.worldNews) state.worldNews = [];
    state.worldNews.unshift(`World Day ${worldDay}: ${summary}`);
    if (state.worldNews.length > 14) state.worldNews.length = 14;
  }

  return events;
}

// ---------------------------------------------------------------------------
// 5. Personal Leader Debt & Diplomacy Forgiveness Across Neighbors (RF-081)
// ---------------------------------------------------------------------------

export function recordLeaderDebt(
  state: GameState,
  params: {
    debtorFactionId: FactionId;
    creditorFactionId: FactionId;
    debtorLeaderName: string;
    creditorLeaderName: string;
    kind: LeaderDebtKind;
    magnitude: number;
    dueInDays?: number;
  }
): LeaderDiplomaticDebt {
  const logistics = ensureWorldLogistics(state);
  const worldDay = getWorldDay(state);
  const magnitude = Math.max(5, Math.min(100, Math.round(params.magnitude)));
  const silverEquivalent = Math.max(20, Math.round(magnitude * 2.5));

  const debt: LeaderDiplomaticDebt = {
    id: makeId('ldebt'),
    debtorFactionId: params.debtorFactionId,
    creditorFactionId: params.creditorFactionId,
    debtorLeaderName: params.debtorLeaderName,
    creditorLeaderName: params.creditorLeaderName,
    kind: params.kind,
    magnitude,
    silverEquivalent,
    createdWorldDay: worldDay,
    dueWorldDay: worldDay + Math.max(2, Math.floor(params.dueInDays ?? 8)),
    status: 'open',
  };

  logistics.leaderDebts.unshift(debt);
  if (logistics.leaderDebts.length > 24) logistics.leaderDebts.length = 24;
  return debt;
}

function findNeighboringFactions(state: GameState, excludeId: FactionId): FactionId[] {
  const result: FactionId[] = [];
  for (const f of state.factions ?? []) {
    if (f.id === excludeId || f.kind === 'mech' || f.kind === 'pirate') continue;
    if (f.isEchoColony && f.strength <= 0) continue;
    result.push(f.id);
  }
  return result;
}

export function evaluateDebtForgiveness(
  state: GameState,
  debtId: string,
  method: DebtForgivenessMethod,
  envoyPawnId?: string
): ForgivenessEvaluation {
  const logistics = ensureWorldLogistics(state);
  const debt = logistics.leaderDebts.find((d) => d.id === debtId);
  const fail = (reason: string, summary: string): ForgivenessEvaluation => ({
    eligible: false,
    method,
    reason,
    silverCost: 0,
    mealCost: 0,
    medicineCost: 0,
    goodwillBonusCreditor: 0,
    goodwillBonusNeighbors: 0,
    summary,
  });

  if (!debt) return fail('debt_not_found', 'Diplomatic debt record not found.');
  if (debt.status !== 'open') return fail('debt_closed', `Debt is already ${debt.status}.`);

  // Envoy check for personal diplomacy methods
  if (method === 'envoy_apology' || method === 'mutual_aid' || method === 'trade_concession') {
    if (envoyPawnId) {
      const envoy = state.pawns.find((p) => p.id === envoyPawnId);
      if (!envoy || envoy.faction !== 'colony' || envoy.dead || envoy.downed || envoy.awayOnExpeditionId) {
        return fail('invalid_envoy', 'Assigned diplomatic envoy must be a living, present colonist.');
      }
    }
  }

  if (method === 'mutual_aid') {
    const mealCost = Math.max(4, Math.ceil(debt.magnitude / 10));
    const medicineCost = debt.magnitude >= 30 ? 2 : 1;
    if ((state.resources.meal ?? 0) < mealCost || (state.resources.medicine ?? 0) < medicineCost) {
      return fail(
        'insufficient_aid_supplies',
        `Mutual aid forgiveness requires ${mealCost} Meals & ${medicineCost} Medicine.`
      );
    }
    return {
      eligible: true,
      method,
      silverCost: 0,
      mealCost,
      medicineCost,
      goodwillBonusCreditor: 16,
      goodwillBonusNeighbors: 8,
      summary: `${debt.creditorLeaderName} will forgive the ${debt.kind.replace('_', ' ')} in exchange for ${mealCost} Meals & ${medicineCost} Medicine in mutual aid.`,
    };
  }

  if (method === 'trade_concession') {
    const silverCost = Math.max(15, Math.round(debt.silverEquivalent * 0.6));
    if ((state.resources.silver ?? 0) < silverCost) {
      return fail(
        'insufficient_silver',
        `Trade concession requires ${silverCost} Silver (have ${state.resources.silver ?? 0}).`
      );
    }
    return {
      eligible: true,
      method,
      silverCost,
      mealCost: 0,
      medicineCost: 0,
      goodwillBonusCreditor: 12,
      goodwillBonusNeighbors: 6,
      summary: `Settle and forgive ${debt.debtorLeaderName}'s debt via ${silverCost} Silver trade concession.`,
    };
  }

  if (method === 'joint_defense') {
    const defeated = Math.max(state.raidsDefeated ?? 0, state.stats?.raidersDefeated ?? 0);
    if (defeated < 1) {
      return fail(
        'no_joint_defense_record',
        'Joint defense forgiveness requires defeating at least 1 hostile raid on the frontier.'
      );
    }
    return {
      eligible: true,
      method,
      silverCost: 0,
      mealCost: 0,
      medicineCost: 0,
      goodwillBonusCreditor: 18,
      goodwillBonusNeighbors: 10,
      summary: `${debt.creditorLeaderName} recognizes your frontier defense and forgives the debt, lifting regional trust.`,
    };
  }

  if (method === 'echo_mediation') {
    const mediator = (state.echoColonies ?? []).find(
      (ec) => ec.status === 'thriving' && ec.population > 0 && ec.goodwill >= 40
    );
    if (!mediator) {
      return fail(
        'no_qualifying_echo',
        'Echo mediation requires a living, thriving Echo Colony with Goodwill >= 40.'
      );
    }
    return {
      eligible: true,
      method,
      silverCost: 0,
      mealCost: 0,
      medicineCost: 0,
      mediatorEchoId: mediator.id,
      mediatorEchoName: mediator.name,
      goodwillBonusCreditor: 20,
      goodwillBonusNeighbors: 12,
      summary: `${mediator.leaderName ?? mediator.name} (Echo Colony) vouches for ${debt.debtorLeaderName}, securing full forgiveness across neighbors.`,
    };
  }

  // envoy_apology: requires an envoy with decent social/intellectual OR existing goodwill >= 10
  const envoy = envoyPawnId ? state.pawns.find((p) => p.id === envoyPawnId) : undefined;
  const creditor = state.factions?.find((f) => f.id === debt.creditorFactionId);
  const envoySkill = envoy ? envoy.skills.intellectual + (envoy.trait === 'Kind' || envoy.trait === 'Socialite' ? 3 : 0) : 0;
  if (!envoy || (envoySkill < 5 && (creditor?.goodwill ?? 0) < 15)) {
    return fail(
      'envoy_unconvincing',
      'Personal envoy apology requires a present colonist with Intellectual >= 5 (or Kind/Socialite) or Creditor Goodwill >= 15.'
    );
  }
  return {
    eligible: true,
    method,
    silverCost: 0,
    mealCost: 0,
    medicineCost: 0,
    goodwillBonusCreditor: 10,
    goodwillBonusNeighbors: 5,
    summary: `${envoy.name} delivered a formal apology to ${debt.creditorLeaderName}, winning forgiveness.`,
  };
}

/**
 * Resolves a personal leader diplomatic debt (`repay`, `forgive`, or `default`)
 * with real cost deduction and goodwill spillover across neighboring factions (RF-081).
 */
export function resolveLeaderDebt(
  state: GameState,
  debtId: string,
  action: 'repay' | 'forgive' | 'default',
  options?: { method?: DebtForgivenessMethod; envoyPawnId?: string }
): DebtResolutionResult {
  const logistics = ensureWorldLogistics(state);
  const debt = logistics.leaderDebts.find((d) => d.id === debtId);
  if (!debt) {
    return {
      ok: false,
      reason: 'debt_not_found',
      goodwillDeltas: {},
      resourcesSpent: {},
      summary: 'Leader debt not found.',
    };
  }
  if (debt.status !== 'open') {
    return {
      ok: false,
      reason: 'debt_closed',
      debt,
      goodwillDeltas: {},
      resourcesSpent: {},
      summary: `Debt "${debt.id}" is already ${debt.status}.`,
    };
  }

  const worldDay = getWorldDay(state);
  const goodwillDeltas: Partial<Record<FactionId, number>> = {};
  const resourcesSpent: Partial<Record<ResourceType, number>> = {};
  const neighbors = findNeighboringFactions(state, debt.creditorFactionId);

  if (action === 'repay') {
    if ((state.resources.silver ?? 0) < debt.silverEquivalent) {
      return {
        ok: false,
        reason: 'insufficient_silver',
        debt,
        goodwillDeltas,
        resourcesSpent,
        summary: `Need ${debt.silverEquivalent} Silver to repay ${debt.creditorLeaderName} in full.`,
      };
    }
    state.resources.silver -= debt.silverEquivalent;
    resourcesSpent.silver = debt.silverEquivalent;
    debt.status = 'repaid';
    debt.resolvedWorldDay = worldDay;
    debt.resolutionNote = `Repaid ${debt.silverEquivalent} Silver in full on World Day ${worldDay}.`;

    goodwillDeltas[debt.creditorFactionId] = adjustFaction(state, debt.creditorFactionId, 14);
    for (const nId of neighbors) {
      goodwillDeltas[nId] = adjustFaction(state, nId, 5);
    }

    return {
      ok: true,
      debt,
      goodwillDeltas,
      resourcesSpent,
      summary: `${debt.debtorLeaderName} repaid ${debt.silverEquivalent} Silver to ${debt.creditorLeaderName}; creditor and neighboring factions applauded the integrity.`,
    };
  }

  if (action === 'forgive') {
    const method = options?.method ?? 'mutual_aid';
    const evalRes = evaluateDebtForgiveness(state, debtId, method, options?.envoyPawnId);
    if (!evalRes.eligible) {
      return {
        ok: false,
        reason: evalRes.reason,
        debt,
        goodwillDeltas,
        resourcesSpent,
        summary: evalRes.summary,
      };
    }

    if (evalRes.silverCost > 0) {
      state.resources.silver -= evalRes.silverCost;
      resourcesSpent.silver = evalRes.silverCost;
    }
    if (evalRes.mealCost > 0) {
      state.resources.meal -= evalRes.mealCost;
      resourcesSpent.meal = evalRes.mealCost;
    }
    if (evalRes.medicineCost > 0) {
      state.resources.medicine -= evalRes.medicineCost;
      resourcesSpent.medicine = evalRes.medicineCost;
    }

    debt.status = 'forgiven';
    debt.forgivenessMethod = method;
    debt.mediatorEchoId = evalRes.mediatorEchoId;
    debt.resolvedWorldDay = worldDay;
    debt.resolutionNote = evalRes.summary;

    goodwillDeltas[debt.creditorFactionId] = adjustFaction(
      state,
      debt.creditorFactionId,
      evalRes.goodwillBonusCreditor
    );
    for (const nId of neighbors) {
      goodwillDeltas[nId] = adjustFaction(state, nId, evalRes.goodwillBonusNeighbors);
    }

    // Record chronicle on mediating Echo Colony if used
    if (evalRes.mediatorEchoId) {
      const echo = state.echoColonies?.find((e) => e.id === evalRes.mediatorEchoId);
      if (echo) {
        if (!echo.chronicle) echo.chronicle = [];
        echo.chronicle.push(
          `World Day ${worldDay}: ${echo.leaderName ?? echo.name} mediated forgiveness of ${debt.debtorLeaderName}'s debt to ${debt.creditorLeaderName}.`
        );
      }
    }

    return {
      ok: true,
      debt,
      goodwillDeltas,
      resourcesSpent,
      summary: `Debt forgiven (${method.replace('_', ' ')}): ${evalRes.summary}`,
    };
  }

  // Defaulted: hurts creditor AND spills distrust across neighboring factions
  debt.status = 'defaulted';
  debt.resolvedWorldDay = worldDay;
  debt.resolutionNote = `Defaulted on debt to ${debt.creditorLeaderName} on World Day ${worldDay}.`;

  goodwillDeltas[debt.creditorFactionId] = adjustFaction(state, debt.creditorFactionId, -24);
  for (const nId of neighbors) {
    goodwillDeltas[nId] = adjustFaction(state, nId, -8);
  }

  return {
    ok: true,
    debt,
    goodwillDeltas,
    resourcesSpent,
    summary: `${debt.debtorLeaderName} defaulted on ${debt.creditorLeaderName}'s debt — goodwill dropped across ${neighbors.length + 1} regional factions.`,
  };
}

export function getFactionDiplomaticStanding(
  state: GameState,
  factionId: FactionId
): FactionDiplomaticStanding {
  const faction = state.factions?.find((f) => f.id === factionId);
  const logistics = ensureWorldLogistics(state);
  const related = logistics.leaderDebts.filter(
    (d) => d.creditorFactionId === factionId || d.debtorFactionId === factionId
  );

  const openDebts = related.filter((d) => d.status === 'open');
  const openDebtMagnitude = openDebts.reduce((sum, d) => sum + d.magnitude, 0);
  const forgivenDebtCount = related.filter((d) => d.status === 'forgiven').length;
  const repaidDebtCount = related.filter((d) => d.status === 'repaid').length;
  const defaultedDebtCount = related.filter((d) => d.status === 'defaulted').length;

  const baseGoodwill = faction?.goodwill ?? 0;
  const effectiveStanding = Math.max(
    -100,
    Math.min(
      100,
      Math.round(
        baseGoodwill -
          Math.min(25, Math.floor(openDebtMagnitude * 0.2)) +
          forgivenDebtCount * 4 +
          repaidDebtCount * 3 -
          defaultedDebtCount * 10
      )
    )
  );

  const tier: FactionDiplomaticStanding['tier'] =
    effectiveStanding >= 50
      ? 'allied'
      : effectiveStanding >= 15
        ? 'cordial'
        : effectiveStanding >= -15
          ? 'neutral'
          : effectiveStanding >= -50
            ? 'strained'
            : 'hostile';

  return {
    factionId,
    factionName: faction?.name ?? factionId,
    baseGoodwill,
    openDebtCount: openDebts.length,
    openDebtMagnitude,
    forgivenDebtCount,
    repaidDebtCount,
    defaultedDebtCount,
    effectiveStanding,
    tier,
  };
}
