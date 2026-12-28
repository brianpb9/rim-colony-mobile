import { availableForAssignment } from '../character/journey';
import { encodeStateChallengeCode } from '../challengeCode';
import type {
  BiomeType,
  EchoColonyRecord,
  EdictId,
  FactionId,
  FactionState,
  GameState,
  Pawn,
  ResourceType,
  SkillKey,
  WeatherState,
} from '../types';
import { getWorldDay } from './worldCalendar';

type WorldStateSettlementFlipHook = (
  state: GameState,
  settlementId: string,
  flip: {
    flagId: string;
    headline: string;
    newPolicy?: EdictId;
    newLeaderName?: string;
    moraleDelta?: number;
    stockpileDelta?: Partial<Record<ResourceType, number>>;
  }
) => { ok: boolean };

let worldStateSettlementFlipHook: WorldStateSettlementFlipHook | null = null;

/**
 * Registers the distant-settlement flip callback from `settlementContinuity14.ts`
 * without creating a circular dependency through `engine.ts`.
 */
export function registerWorldStateSettlementFlipHook(
  hook: WorldStateSettlementFlipHook
): void {
  worldStateSettlementFlipHook = hook;
}

// ============================================================================
// Constants & Shared Helpers
// ============================================================================

export const GEOPOLITICS_LEGACY_17_VERSION = 1 as const;

const RESOURCE_KEYS: readonly ResourceType[] = [
  'wood',
  'steel',
  'stone',
  'raw_food',
  'meal',
  'medicine',
  'silver',
] as const;

const BASE_RESOURCE_PRICE: Record<ResourceType, number> = {
  wood: 2.5,
  steel: 6.5,
  stone: 3.0,
  raw_food: 3.2,
  meal: 6.0,
  medicine: 18.0,
  silver: 1.0,
};

const RESOURCE_WEIGHT_KG: Record<ResourceType, number> = {
  wood: 1.2,
  steel: 2.4,
  stone: 3.0,
  raw_food: 0.7,
  meal: 0.5,
  medicine: 0.3,
  silver: 0.02,
};

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function mulberry32(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nextId(mod: GeopoliticsLegacy17State, prefix: string): string {
  mod.serial += 1;
  return `${prefix}_${mod.serial}`;
}

function livingColonyPawns(state: GameState): Pawn[] {
  return state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
}

function findFaction(state: GameState, factionId: FactionId): FactionState | undefined {
  return state.factions?.find((f) => f.id === factionId);
}

function adjustFactionGoodwill(state: GameState, factionId: FactionId, delta: number): number {
  const f = findFaction(state, factionId);
  if (!f) return 0;
  f.goodwill = clamp(Math.round(f.goodwill + delta), -100, 100);
  return f.goodwill;
}

function resolveFactionDisplayName(state: GameState, factionId: FactionId): string {
  const f = findFaction(state, factionId);
  if (f?.name) return f.name;
  switch (factionId) {
    case 'outlander_union':
    case 'outlander':
      return 'Outlander Union';
    case 'starfarer_guild':
    case 'guild':
      return 'Starfarer Guild';
    case 'bloodclaw_pirates':
    case 'pirate':
      return 'Bloodclaw Raiders';
    case 'mechanoid_hive':
    case 'mech':
      return 'Drift Automatons';
    default:
      return factionId
        .replace(/^echo_/, '')
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

function sanitizeWorldDispatchText(line: string): string {
  return line
    .replace(/\[Histfig\]\s*/gi, '')
    .replace(/\bHISTFIG\b[:\s-]*/gi, '')
    .replace(/\s*\((?:alive|dead|imprisoned|exiled)\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function pushWorldNews(state: GameState, line: string): void {
  if (!Array.isArray(state.worldNews)) state.worldNews = [];
  const trimmed = sanitizeWorldDispatchText(line);
  if (!trimmed || state.worldNews[0] === trimmed) return;
  state.worldNews.unshift(trimmed);
  if (state.worldNews.length > 8) {
    state.worldNews.length = 8;
  }
}

function applyResourceDelta(
  state: GameState,
  delta?: Partial<Record<ResourceType, number>>
): void {
  if (!delta) return;
  for (const key of RESOURCE_KEYS) {
    const d = delta[key];
    if (typeof d === 'number' && Number.isFinite(d) && d !== 0) {
      state.resources[key] = Math.max(0, Math.round((state.resources[key] ?? 0) + d));
    }
  }
}

function hasResources(
  state: GameState,
  cost: Partial<Record<ResourceType, number>>
): { ok: boolean; missing: Partial<Record<ResourceType, number>> } {
  const missing: Partial<Record<ResourceType, number>> = {};
  let ok = true;
  for (const key of RESOURCE_KEYS) {
    const need = cost[key] ?? 0;
    if (need > 0) {
      const have = state.resources[key] ?? 0;
      if (have < need) {
        ok = false;
        missing[key] = need - have;
      }
    }
  }
  return { ok, missing };
}

function debitResources(state: GameState, cost: Partial<Record<ResourceType, number>>): void {
  for (const key of RESOURCE_KEYS) {
    const need = cost[key] ?? 0;
    if (need > 0) {
      state.resources[key] = Math.max(0, (state.resources[key] ?? 0) - need);
    }
  }
}

// ============================================================================
// RF-095 Types: History-Driven World Event Selector
// ============================================================================

export type HistoricalArcKind =
  | 'upstream_talin'
  | 'former_comrade_dax'
  | 'cook_apprentice_medicine'
  | 'unpaid_debt';

export type HistoricalArcStatus = 'unresolved' | 'escalated' | 'resolved' | 'expired';

export interface HistoricalArcRecord {
  id: string;
  kind: HistoricalArcKind;
  title: string;
  originWorldDay: number;
  involvedNames: string[];
  originRegion: string;
  factionId?: FactionId;
  severity: number; // 1..10
  status: HistoricalArcStatus;
  followUpCount: number;
  lastTriggeredWorldDay?: number;
  resolutionNote?: string;
  causalEvidenceIds: string[];
}

export interface WorldFollowUpChoice {
  id: string;
  label: string;
  resolvesArc: boolean;
  goodwillDelta: number;
  resourceDelta?: Partial<Record<ResourceType, number>>;
  outcomeNote: string;
}

export interface WorldFollowUpEvent {
  id: string;
  arcId: string;
  arcKind: HistoricalArcKind;
  headline: string;
  summary: string;
  causalReason: string;
  urgencyScore: number;
  triggeredWorldDay: number;
  choices: WorldFollowUpChoice[];
  resolvedChoiceId?: string;
  resolvedWorldDay?: number;
}

// ============================================================================
// RF-134 Types: Scout Knowledge & Medical-Backup / Permission Departure Gate
// ============================================================================

export interface ScoutMapKnowledge {
  id: string;
  scoutPawnId: string;
  scoutName: string;
  siteId: string;
  siteName: string;
  learnedWorldDay: number;
  routeClarity: number; // 0..100
  hazardNotes: string[];
  sharedWithPawnIds: string[];
  unlockedFollowUpSiteIds: string[];
}

export interface ExpeditionPermissionReview {
  id: string;
  targetSiteId: string;
  partyPawnIds: string[];
  authorized: boolean;
  approvedBy: string;
  reviewedWorldDay: number;
  scoutKnowledgeUsedId?: string;
  medicalCoverageOk: boolean;
  remainingMedicIds: string[];
  departingMedicIds: string[];
  reasons: string[];
}

// ============================================================================
// RF-219 Types: Pre-Landing Site-Plan Differentiator
// ============================================================================

export type SiteAccessRoute =
  | 'river_corridor'
  | 'mountain_pass'
  | 'coastal_inlet'
  | 'arid_caravan_track'
  | 'frozen_ridge';

export type SiteHazard =
  | 'seasonal_flooding'
  | 'deep_freeze'
  | 'heat_drought'
  | 'bandit_corridor'
  | 'unstable_ruins'
  | 'blight_spores';

export type SiteDoctrine =
  | 'river_trade_hub'
  | 'insulated_fortress'
  | 'arid_water_bastion'
  | 'frontier_homestead';

export interface PreLandingSiteInput {
  siteId: string;
  siteName: string;
  biome: BiomeType;
  accessRoutes: SiteAccessRoute[];
  hazards: SiteHazard[];
  watershedQuality: number; // 0..100
  neighborPosture: 'cooperative' | 'wary' | 'hostile';
  historicalImprint?: string;
}

export interface PreLandingSitePlan {
  siteId: string;
  siteName: string;
  biome: BiomeType;
  recommendedDoctrine: SiteDoctrine;
  priorityBuilds: string[];
  initialRationDaysRecommended: number;
  hazardMitigations: string[];
  routeLogisticsModifier: number;
  waterAccessScore: number;
  historicalModifiers: string[];
  distinctPlanSignature: string;
}

// ============================================================================
// RF-221 Types: Population-Aware Quests & Offers (No Railroading)
// ============================================================================

export type PopulationOfferKind =
  | 'seasonal_contract'
  | 'refugee_escort'
  | 'artisan_commission'
  | 'frontier_levy';

export type PopulationOfferStatus = 'open' | 'accepted' | 'refused' | 'expired';

export interface PopulationOffer {
  id: string;
  kind: PopulationOfferKind;
  title: string;
  factionId: FactionId;
  targetPopulationBand: { min: number; max: number };
  currentPopulationAtOffer: number;
  requiresPopulationGrowth: false; // Invariant: offers never force colony growth
  benefits: {
    silver: number;
    medicine: number;
    goodwill: number;
    optionalRecruitCount: number;
  };
  hazards: {
    raidRiskDelta: number;
    rationDrain: number;
    hazardNote: string;
  };
  refusalCost: {
    goodwillDelta: number;
    reputationNote: string;
    longTermPenaltyDays: number;
  };
  createdWorldDay: number;
  deadlineWorldDay: number;
  status: PopulationOfferStatus;
  decidedWorldDay?: number;
}

export interface RefusalReputationRecord {
  factionId: FactionId;
  offerId: string;
  expiresWorldDay: number;
  note: string;
}

// ============================================================================
// RF-234 Types: Dynamic Regional Pricing & Caravan Risk
// ============================================================================

export interface RegionalMarketQuoteInput {
  regionId: string;
  factionId: FactionId;
  resource: ResourceType;
  quantity: number;
  side: 'buy' | 'sell';
  distanceDays: number;
  regionalSupplyRatio: number; // 0.1 (severe scarcity) .. 3.0 (glut)
  routeThreatLevel?: number; // 0..1
}

export interface TransactionConsequencePreview {
  regionId: string;
  factionId: FactionId;
  resource: ResourceType;
  quantity: number;
  side: 'buy' | 'sell';
  baseUnitPrice: number;
  scarcityMultiplier: number;
  distanceMultiplier: number;
  reputationMultiplier: number;
  wealthAttentionMultiplier: number;
  finalUnitPrice: number;
  totalSilver: number;
  caravanAmbushRisk: number; // 0..1
  postTradeSilver: number;
  postTradeResourceStock: number;
  netColonyWealthDelta: number;
  affordable: boolean;
  warnings: string[];
  transparentSummary: string;
}

export interface RegionalTradeRecord {
  id: string;
  worldDay: number;
  regionId: string;
  factionId: FactionId;
  resource: ResourceType;
  quantity: number;
  side: 'buy' | 'sell';
  totalSilver: number;
  caravanAmbushRisk: number;
}

// ============================================================================
// RF-237 Types: Trust-Gated Mutual Aid & Caravan Opportunity Cost
// ============================================================================

export type TrustGateTier = 'closed' | 'cautious_trade' | 'mutual_aid' | 'allied_compact';

export interface CaravanDispatchPlan {
  targetFactionId: FactionId;
  targetRegionId: string;
  purpose: 'trade' | 'mutual_aid';
  tier: TrustGateTier;
  allowed: boolean;
  denialReasons: string[];
  pawnIds: string[];
  roundTripDays: number;
  cargoWeightKg: number;
  maxCarryCapacityKg: number;
  rationsRequiredMeals: number;
  packAnimalFeedRequired: number;
  routeRiskScore: number; // 0..1
  homeCampOpportunityCost: {
    lostWorkHoursPerDay: number;
    remainingWorkers: number;
    remainingDefenders: number;
    homeCoverageRatio: number; // 0..1
    criticalRoleVacancies: string[];
  };
}

export interface CommittedCaravanRecord {
  id: string;
  worldDay: number;
  targetFactionId: FactionId;
  targetRegionId: string;
  purpose: 'trade' | 'mutual_aid';
  pawnIds: string[];
  roundTripDays: number;
  rationsDebited: number;
  cargo: Partial<Record<ResourceType, number>>;
}

// ============================================================================
// RF-238 Types: Distinct Campaign Outcome Branches & Persistent Aftermath
// ============================================================================

export type CampaignOutcomeBranch =
  | 'stay_and_endure'
  | 'migrate_frontier'
  | 'leave_world_orbit';

export interface ColonistAftermathRecord {
  pawnId: string;
  name: string;
  alive: boolean;
  role: string;
  fate:
    | 'remained_homestead'
    | 'migrated_caravan'
    | 'departed_orbit'
    | 'stayed_behind_after_launch'
    | 'fallen_in_memory';
  healthNote: string;
  legacyTitle: string;
}

export interface CampaignOutcomeRecord {
  id: string;
  branch: CampaignOutcomeBranch;
  resolvedWorldDay: number;
  colonyName: string;
  colonistFates: ColonistAftermathRecord[];
  persistentAftermath: {
    worldRegionStatus: string;
    successorHook: string;
    tradeNetworkEffect: string;
    monumentsKept: number;
    echoRecordEligible: boolean;
  };
  summary: string;
}

// ============================================================================
// RF-243 Types: Optional Original Anomaly Investigation & Containment
// ============================================================================

export type OriginalArtifactKind =
  | 'resonance_monolith'
  | 'amber_chronolith'
  | 'pale_geode_core';

export type AnomalyDecision = 'study_deep' | 'observe_cautiously' | 'seal_and_leave';

export interface ContainmentRoomSpec {
  id: string;
  roomLabel: string;
  stoneWallIntegrity: number; // 0..100
  doubleDoorAirlock: boolean;
  powerShielding: boolean;
  dedicatedGuardAssigned: boolean;
  preparedWorldDay: number;
  ready: boolean;
  deficiencies: string[];
}

export interface AnomalyInvestigationState {
  id: string;
  artifactKind: OriginalArtifactKind;
  artifactName: string;
  siteId: string;
  status:
    | 'ignored_unopened'
    | 'researched_safely'
    | 'researched_with_residual_risk'
    | 'sealed_permanently';
  containmentRoomId?: string;
  baseRiskScore: number; // 0..100
  projectedResearchGain: number;
  decision?: AnomalyDecision;
  residualRiskActive: boolean;
  residualHazardNote?: string;
  researchYieldAwarded: number;
  decidedWorldDay?: number;
  outcomeSummary?: string;
}

export interface AnomalyRiskBenefitPreview {
  anomalyId: string;
  artifactName: string;
  optionalNote: string;
  containmentReady: boolean;
  containmentDeficiencies: string[];
  estimatedRiskDeepStudy: number; // 0..100
  estimatedRiskCautiousObserve: number; // 0..100
  projectedGainDeepStudy: number;
  projectedGainCautiousObserve: number;
  projectedResidualHazard: string;
  sealOptionSafe: true;
}

// ============================================================================
// RF-244 & RF-281 Types: Post-Orbit Discoveries & Late-Game Missions
// ============================================================================

export interface SpecialistRequirement {
  skill: SkillKey;
  minLevel: number;
  roleLabel: string;
}

export interface PostOrbitDiscovery {
  id: string;
  sourceVoyageId: string;
  discoveryName: string;
  unlockedSiteId: string;
  unlockedSiteName: string;
  unlockedTechKey: string;
  requiredCargo: Partial<Record<ResourceType, number>>;
  requiredSpecialists: SpecialistRequirement[];
  discoveredWorldDay: number;
}

export interface LateGameMissionRecord {
  id: string;
  discoveryId: string;
  siteId: string;
  siteName: string;
  originColonyName: string;
  launchedWorldDay: number;
  arrivalWorldDay: number;
  sharedCalendarSpanDays: number;
  cargoLoaded: Partial<Record<ResourceType, number>>;
  specialistPawnIds: string[];
  status: 'en_route' | 'completed' | 'aborted';
  unlockedTechKey: string;
  unlockedOutcome?: string;
}

// ============================================================================
// RF-257 Types: Autonomous Distant-City Leadership & Inter-Official Relations
// ============================================================================

export type CityPolicyId =
  | 'open_trade'
  | 'protectionist_tariffs'
  | 'martial_conscription'
  | 'humanitarian_relief'
  | 'isolationist_quarantine';

export interface CityOfficial {
  id: string;
  name: string;
  title: 'mayor' | 'magistrate' | 'marshal' | 'envoy';
  trait: 'pragmatic' | 'hawkish' | 'mercantile' | 'compassionate';
  approval: number; // 0..100
  tenureDays: number;
}

export type EchoCityStance = 'ally' | 'trade_partner' | 'rival' | 'estranged';

export type EchoCityTreatyId = 'mutual_trade_pact' | 'federation_charter';

export type EchoCityProposalKind =
  | 'mutual_trade_pact'
  | 'federation_charter'
  | 'request_emergency_aid';

export interface AutonomousCityReserves {
  meals: number;
  steel: number;
  silver: number;
  wood: number;
}

export interface AutonomousCityState {
  cityId: string;
  cityName: string;
  factionId: FactionId;
  leader: CityOfficial;
  council: CityOfficial[];
  policy: CityPolicyId;
  prosperity: number; // 0..100
  unrest: number; // 0..100
  officialRelations: Record<string, number>; // -100..100 keyed by counterpart cityId / colonyId
  leadershipHistory: Array<{
    leaderName: string;
    replacedWorldDay: number;
    reason: string;
  }>;
  // Wave 15 Track 3: Living Autonomous Echo Cities & Multi-Colony Dynasty Treaties
  isEchoOrigin?: boolean;
  echoColonyId?: string;
  biome?: BiomeType;
  population?: number; // 0 = Empty Outpost / Ghost Settlement
  reserves?: AutonomousCityReserves;
  stance?: EchoCityStance;
  treaties?: EchoCityTreatyId[];
  chronicle?: string[]; // strictly bounded <= 6 entries for < 120 KB save budget
  lastAidWorldDay?: number;
  tradeDiscountPct?: number;
  convoyChancePct?: number;
  federatedWorldDay?: number;
}

export type AutonomousCityRecord = AutonomousCityState;

export interface EchoCityTreatyResult {
  ok: boolean;
  cityId: string;
  cityName: string;
  proposal: EchoCityProposalKind;
  reason?: string;
  message: string;
  stance: EchoCityStance;
  treaties: EchoCityTreatyId[];
  transferred?: {
    meals: number;
    steel: number;
    silver: number;
    wood: number;
  };
  colonySilverCost?: number;
  tradeDiscountPct?: number;
  convoyChancePct?: number;
}

export interface EchoDynastyActionAvailability {
  enabled: boolean;
  active: boolean;
  label: string;
  disabledReason: string | null;
}

export interface EchoDynastyCityView {
  cityId: string;
  cityName: string;
  factionId: FactionId;
  isEchoOrigin: boolean;
  isUninhabited: boolean;
  population: number;
  populationLabel: string;
  leaderName: string | null;
  leaderTitle: string | null;
  policy: CityPolicyId;
  policyLabel: string;
  stance: EchoCityStance;
  stanceLabel: 'Ally' | 'Partner' | 'Rival' | 'Estranged';
  relationScore: number;
  prosperity: number;
  unrest: number;
  reserves: AutonomousCityReserves;
  treaties: EchoCityTreatyId[];
  tradeDiscountPct: number;
  convoyChancePct: number;
  latestChronicle: string | null;
  chronicle: string[];
  actions: {
    tradePact: EchoDynastyActionAvailability;
    federation: EchoDynastyActionAvailability;
    emergencyAid: EchoDynastyActionAvailability;
  };
}

export interface EchoDynastySummary {
  totalCities: number;
  livingCities: number;
  uninhabitedOutposts: number;
  alliedCities: number;
  federatedCities: number;
  activeTradePacts: number;
  cities: EchoDynastyCityView[];
  emptyStateHeadline: string;
  emptyStateBody: string;
}

export interface InterOfficialDecision {
  cityId: string;
  counterpartId: string;
  requestKind: 'aid' | 'travel_permit' | 'treaty';
  approved: boolean;
  relationScore: number;
  activePolicy: CityPolicyId;
  termsNote: string;
  tariffModifier: number;
}

// ============================================================================
// RF-258 Types: Eyewitness Intelligence & Regional Coalitions
// ============================================================================

export type IntelClaimKind =
  | 'treaty_breach'
  | 'smuggling_ring'
  | 'imminent_invasion'
  | 'war_crime';

export interface EyewitnessIntel {
  id: string;
  witnessName: string;
  sourceLocationId: string;
  subjectFactionId: FactionId;
  claimKind: IntelClaimKind;
  credibility: number; // 0..100
  corroboratedBy: string[];
  recordedWorldDay: number;
  usedFor: string[];
}

export interface RegionalCoalition {
  id: string;
  name: string;
  targetThreatFactionId: FactionId;
  memberFactionIds: FactionId[];
  evidenceIntelIds: string[];
  formedWorldDay: number;
  cohesion: number; // 0..100
  active: boolean;
}

// ============================================================================
// RF-262 Types: Pre-Landing World History Generator
// ============================================================================

export interface HistoricalFigure {
  id: string;
  name: string;
  eraYear: number;
  role: 'founder' | 'peacekeeper' | 'raider_chieftain' | 'engineer' | 'chronicler';
  factionOrigin: string;
  deed: string;
  legacyEffect: string;
}

export interface PastConflictRecord {
  id: string;
  name: string;
  eraYear: number;
  belligerents: [string, string];
  outcome: string;
  scarOnSite: string;
  unresolvedTension: number; // 0..100
}

export interface SettlementOriginRecord {
  siteId: string;
  siteName: string;
  foundedYear: number;
  originKind:
    | 'hydro_mill_commune'
    | 'relay_outpost'
    | 'salt_caravan_crossroads'
    | 'observatory_haven';
  founderId: string;
  conflictId: string;
  currentConditionExplanation: string;
}

export interface PreLandingWorldHistory {
  seed: number;
  biome: BiomeType;
  eraSpanYears: number;
  figures: HistoricalFigure[];
  conflicts: PastConflictRecord[];
  settlementOrigins: SettlementOriginRecord[];
  regionalStateSummary: string;
}

// ============================================================================
// RF-267 Types: Seasonal Lodging Guests
// ============================================================================

export type LodgingGuestStatus =
  | 'staying'
  | 'departed_amicable'
  | 'departed_soured'
  | 'returned_partner'
  | 'returned_rival'
  | 'joined_colony';

export interface LodgingGuest {
  id: string;
  name: string;
  originFactionId: FactionId;
  skill: SkillKey;
  skillLevel: number;
  arrivedWorldDay: number;
  seasonLengthDays: number;
  daysStayed: number;
  dailyBedFeeSilver: number;
  dailyMealFeeSilver: number;
  mealsConsumed: number;
  silverPaid: number;
  workHoursContributed: number;
  hospitalityScore: number; // 0..100
  status: LodgingGuestStatus;
  departedWorldDay?: number;
  returnOutcomeNote?: string;
}

// ============================================================================
// RF-271 Types: Leadership Turnover & Crime Crackdowns on Corridors
// ============================================================================

export interface CorridorUpheavalEntry {
  worldDay: number;
  kind: 'leadership_turnover' | 'crime_crackdown' | 'district_takeover';
  summary: string;
}

export interface RegionalCorridorState {
  corridorId: string;
  name: string;
  controllingFactionId: FactionId;
  safetyScore: number; // 0..100
  crimeIndex: number; // 0..100
  priceIndexMultiplier: number; // e.g. 0.8 .. 2.5
  recentUpheavals: CorridorUpheavalEntry[];
}

// ============================================================================
// RF-277 Types: Administrative Overhead, Law Upkeep & Diplomatic Friction
// ============================================================================

export interface TerritoryGovernanceInput {
  controlledDistricts: number;
  garrisonStrength: number;
  activeAnnexations: number;
  neighborFactionCount: number;
  averageNeighborGoodwill: number;
}

export interface ExpansionFrictionReport {
  controlledDistricts: number;
  adminOverheadSilverPerDay: number;
  lawEnforcementUpkeepSilverPerDay: number;
  foodUpkeepMealsPerDay: number;
  diplomaticFrictionPerDay: number;
  overextensionIndex: number; // 0..100
  expansionCapped: boolean;
  sustainabilityStatus: 'balanced' | 'strained' | 'overextended';
  breakdown: string[];
}

// ============================================================================
// RF-306 Types: Cross-Campaign Veteran/Descendant Return (Anti-Clone / Anti-Dupe)
// ============================================================================

export interface CrossCampaignPersonIdentity {
  canonicalPersonId: string;
  fullName: string;
  generation: number;
  lineageParentId?: string;
  originColonyId: string;
  birthWorldDay: number;
  status: 'active_in_colony' | 'archived_echo' | 'deceased';
  currentColonyId?: string;
  carriedHeirloomIds: string[];
  obligationIds: string[];
}

export interface HeirloomAssetRecord {
  assetId: string;
  label: string;
  ownerCanonicalPersonId: string;
  currentColonyId: string;
  transferHistory: Array<{
    fromColonyId: string;
    toColonyId: string;
    worldDay: number;
  }>;
}

export interface LineageObligationRecord {
  obligationId: string;
  description: string;
  debtorCanonicalPersonId: string;
  creditorFactionId: FactionId;
  activeColonyId: string;
  settled: boolean;
}

export interface LineageImportResult {
  ok: boolean;
  reason?: string;
  importedPersonId?: string;
  transferredHeirloomIds: string[];
  transferredObligationIds: string[];
}

// ============================================================================
// RF-311 Types: Compound Context Outcome Resolver
// ============================================================================

export type CompoundActionKind =
  | 'field_harvest'
  | 'night_watch'
  | 'frontier_rescue'
  | 'caravan_march';

export interface CompoundContextInput {
  actionKind: CompoundActionKind;
  actorPawnId: string;
  weather: WeatherState['type'];
  dependentCount: number;
  apparelInsulation: number; // 0..100
  activeEventSeverity: 'none' | 'minor' | 'major';
  allyRelationshipScore: number; // -100..100
}

export interface CompoundCauseFactor {
  domain: 'weather' | 'dependents' | 'apparel' | 'event' | 'relationship';
  impact: number;
  explanation: string;
}

export interface CompoundOutcomeResult {
  id: string;
  worldDay: number;
  actionKind: CompoundActionKind;
  actorPawnId: string;
  baseScore: number;
  successScore: number; // 0..100
  outcomeTier: 'triumph' | 'success' | 'strained_success' | 'setback';
  fatigueDelta: number;
  moodDelta: number;
  causalFactors: CompoundCauseFactor[];
  traceSummary: string;
}

// ============================================================================
// RF-312 Types: Controlled Campaign-Legacy Challenge Modifiers (Zero Free Goods)
// ============================================================================

export type LegacyModifierId =
  | 'winter_oath_memory'
  | 'broken_truce_shadow'
  | 'guild_charter_reputation'
  | 'river_flood_chronicle';

export interface CampaignLegacyChoice {
  modifierId: LegacyModifierId;
  sourceColonyName: string;
  sourceMemoryTitle: string;
  optInEnabled: boolean;
  challengeEffects: {
    hazardIntensityDelta: number; // bounded -0.15..+0.25
    diplomacyStartDelta: number; // bounded -15..+15
    narrativeHook: string;
  };
  freeStartingGoodsGranted: 0;
  preservesInitialChoices: true;
}

// ============================================================================
// RF-317 Types: RimFront Original Identity Emphasis Profile
// ============================================================================

export type IdentityEmphasisProfileId =
  | 'multi_gen_artisans'
  | 'city_network'
  | 'frontier_family';

export interface LongHorizonObjective {
  id: string;
  label: string;
  metricKey:
    | 'masterworkHeirlooms'
    | 'apprenticeLineages'
    | 'alliedCities'
    | 'activeTradeCorridors'
    | 'multiGenHouseholds'
    | 'familyReunions';
  targetValue: number;
  currentValue: number;
  completed: boolean;
  replayHook: string;
}

export interface IdentityEmphasisState {
  activeProfile: IdentityEmphasisProfileId;
  selectedWorldDay: number;
  worldFocusWeights: {
    craftMastery: number;
    interCityDiplomacy: number;
    householdContinuity: number;
  };
  objectives: LongHorizonObjective[];
  epilogueReplayReasons: string[];
}

// ============================================================================
// Aggregate Root State & Serialization
// ============================================================================

export interface GeopoliticsLegacy17State {
  version: 1;
  serial: number;
  // RF-095
  historicalArcs: HistoricalArcRecord[];
  followUpEvents: WorldFollowUpEvent[];
  // RF-134
  scoutKnowledge: ScoutMapKnowledge[];
  departureReviews: ExpeditionPermissionReview[];
  // RF-219
  preLandingPlans: PreLandingSitePlan[];
  // RF-221
  populationOffers: PopulationOffer[];
  refusalReputationLog: RefusalReputationRecord[];
  // RF-234
  regionalScarcityOverrides: Record<string, number>; // `${regionId}:${resource}` -> ratio
  regionalTradeHistory: RegionalTradeRecord[];
  // RF-237
  committedCaravans: CommittedCaravanRecord[];
  // RF-238
  campaignOutcomes: CampaignOutcomeRecord[];
  // RF-243
  containmentRooms: ContainmentRoomSpec[];
  anomalies: AnomalyInvestigationState[];
  // RF-244 & RF-281
  postOrbitDiscoveries: PostOrbitDiscovery[];
  lateGameMissions: LateGameMissionRecord[];
  unlockedLateTechKeys: string[];
  // RF-257
  autonomousCities: AutonomousCityState[];
  // RF-258
  eyewitnessIntel: EyewitnessIntel[];
  regionalCoalitions: RegionalCoalition[];
  treatyModifiers: Record<string, number>; // factionId/cityId -> price multiplier delta
  // RF-262
  preLandingHistory: PreLandingWorldHistory | null;
  // RF-267
  lodgingGuests: LodgingGuest[];
  // RF-271
  corridors: RegionalCorridorState[];
  // RF-277
  lastGovernanceReport: ExpansionFrictionReport | null;
  governanceDeficitStreak: number;
  // RF-306
  lineageRegistry: {
    persons: CrossCampaignPersonIdentity[];
    heirlooms: HeirloomAssetRecord[];
    obligations: LineageObligationRecord[];
  };
  // RF-311
  compoundOutcomeTraces: CompoundOutcomeResult[];
  // RF-312
  availableLegacyModifiers: CampaignLegacyChoice[];
  activeLegacyModifiers: CampaignLegacyChoice[];
  // RF-317
  identityEmphasis: IdentityEmphasisState | null;
  // Wave 8 (W8-E): Kenshi Dynamic World States, Histfigs & Going Medieval Favors-vs-Demands
  histfigs?: DynamicHistfig[];
  worldStateFlags?: Record<string, WorldStateFlagRecord>;
  factionFavors?: Record<string, FactionFavorLedger>;
  // Wave 13 (Track 3): Safe Surplus Autopilot Scouting cooldown & history
  autonomousScouting?: AutonomousScoutingState;
  // Wave 19 (Track 2): Dynamic Faction Frontline Events (bounded <= 6)
  frontlineEvents?: WorldFrontlineEvent[];
  lastFrontlineEventWorldDay?: number;
}

export type WorldFrontlineEventKind =
  | 'trade_treaty'
  | 'regional_shortage'
  | 'border_clash';

export interface WorldFrontlineEvent {
  id: string;
  worldDay: number;
  kind: WorldFrontlineEventKind;
  headline: string;
  corridorName: string;
  involvedFactions: string[];
  impactSummary: string;
}

export interface AutonomousScoutingState {
  lastDispatchDay: number;
  lastDispatchWorldDay: number;
  activeAutonomousExpId?: string;
  totalDispatches: number;
  totalResolved: number;
  recentNodes: string[];
}

type GameStateWithGeopoliticsLegacy17 = GameState & {
  geopoliticsLegacy17?: GeopoliticsLegacy17State;
};

function createFreshState(): GeopoliticsLegacy17State {
  return {
    version: 1,
    serial: 0,
    historicalArcs: [],
    followUpEvents: [],
    scoutKnowledge: [],
    departureReviews: [],
    preLandingPlans: [],
    populationOffers: [],
    refusalReputationLog: [],
    regionalScarcityOverrides: {},
    regionalTradeHistory: [],
    committedCaravans: [],
    campaignOutcomes: [],
    containmentRooms: [],
    anomalies: [],
    postOrbitDiscoveries: [],
    lateGameMissions: [],
    unlockedLateTechKeys: [],
    autonomousCities: [],
    eyewitnessIntel: [],
    regionalCoalitions: [],
    treatyModifiers: {},
    preLandingHistory: null,
    lodgingGuests: [],
    corridors: [],
    lastGovernanceReport: null,
    governanceDeficitStreak: 0,
    lineageRegistry: {
      persons: [],
      heirlooms: [],
      obligations: [],
    },
    compoundOutcomeTraces: [],
    availableLegacyModifiers: [],
    activeLegacyModifiers: [],
    identityEmphasis: null,
    histfigs: [],
    worldStateFlags: {},
    factionFavors: {},
    frontlineEvents: [],
  };
}

export function ensureGeopoliticsLegacy17(state: GameState): GeopoliticsLegacy17State {
  const s = state as GameStateWithGeopoliticsLegacy17;
  if (s.geopoliticsLegacy17 && s.geopoliticsLegacy17.version === 1) {
    const mod = s.geopoliticsLegacy17;
    if (!Number.isFinite(mod.serial)) mod.serial = 0;
    if (!Array.isArray(mod.historicalArcs)) mod.historicalArcs = [];
    if (!Array.isArray(mod.followUpEvents)) mod.followUpEvents = [];
    if (!Array.isArray(mod.scoutKnowledge)) mod.scoutKnowledge = [];
    if (!Array.isArray(mod.departureReviews)) mod.departureReviews = [];
    if (!Array.isArray(mod.preLandingPlans)) mod.preLandingPlans = [];
    if (!Array.isArray(mod.populationOffers)) mod.populationOffers = [];
    if (!Array.isArray(mod.refusalReputationLog)) mod.refusalReputationLog = [];
    if (!isPlainObject(mod.regionalScarcityOverrides)) mod.regionalScarcityOverrides = {};
    if (!Array.isArray(mod.regionalTradeHistory)) mod.regionalTradeHistory = [];
    if (!Array.isArray(mod.committedCaravans)) mod.committedCaravans = [];
    if (!Array.isArray(mod.campaignOutcomes)) mod.campaignOutcomes = [];
    if (!Array.isArray(mod.containmentRooms)) mod.containmentRooms = [];
    if (!Array.isArray(mod.anomalies)) mod.anomalies = [];
    if (!Array.isArray(mod.postOrbitDiscoveries)) mod.postOrbitDiscoveries = [];
    if (!Array.isArray(mod.lateGameMissions)) mod.lateGameMissions = [];
    if (!Array.isArray(mod.unlockedLateTechKeys)) mod.unlockedLateTechKeys = [];
    if (!Array.isArray(mod.autonomousCities)) mod.autonomousCities = [];
    if (!Array.isArray(mod.eyewitnessIntel)) mod.eyewitnessIntel = [];
    if (!Array.isArray(mod.regionalCoalitions)) mod.regionalCoalitions = [];
    if (!isPlainObject(mod.treatyModifiers)) mod.treatyModifiers = {};
    if (!Array.isArray(mod.lodgingGuests)) mod.lodgingGuests = [];
    if (!Array.isArray(mod.corridors)) mod.corridors = [];
    if (!Number.isFinite(mod.governanceDeficitStreak)) mod.governanceDeficitStreak = 0;
    if (!isPlainObject(mod.lineageRegistry)) {
      mod.lineageRegistry = { persons: [], heirlooms: [], obligations: [] };
    }
    if (!Array.isArray(mod.lineageRegistry.persons)) mod.lineageRegistry.persons = [];
    if (!Array.isArray(mod.lineageRegistry.heirlooms)) mod.lineageRegistry.heirlooms = [];
    if (!Array.isArray(mod.lineageRegistry.obligations)) mod.lineageRegistry.obligations = [];
    if (!Array.isArray(mod.compoundOutcomeTraces)) mod.compoundOutcomeTraces = [];
    if (!Array.isArray(mod.availableLegacyModifiers)) mod.availableLegacyModifiers = [];
    if (!Array.isArray(mod.activeLegacyModifiers)) mod.activeLegacyModifiers = [];
    if (!Array.isArray(mod.histfigs)) mod.histfigs = [];
    if (!isPlainObject(mod.worldStateFlags)) mod.worldStateFlags = {};
    if (!isPlainObject(mod.factionFavors)) mod.factionFavors = {};
    if (!Array.isArray(mod.frontlineEvents)) {
      mod.frontlineEvents = [];
    } else if (mod.frontlineEvents.length > 6) {
      mod.frontlineEvents = mod.frontlineEvents.slice(-6);
    }
    return mod;
  }
  const fresh = createFreshState();
  s.geopoliticsLegacy17 = fresh;
  return fresh;
}

export function serializeGeopoliticsLegacy17State(state: GameState): string {
  return JSON.stringify(ensureGeopoliticsLegacy17(state));
}

function sanitizeNumberRecord(raw: unknown): Record<string, number> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = v;
    }
  }
  return out;
}

const VALID_ECHO_STANCES = new Set<EchoCityStance>([
  'ally',
  'trade_partner',
  'rival',
  'estranged',
]);

const VALID_ECHO_TREATIES = new Set<EchoCityTreatyId>([
  'mutual_trade_pact',
  'federation_charter',
]);

function sanitizeDeserializedAutonomousCities(raw: unknown): AutonomousCityState[] {
  if (!Array.isArray(raw)) return [];
  const out: AutonomousCityState[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    if (typeof item.cityId !== 'string' || typeof item.cityName !== 'string') continue;
    const city = { ...(item as unknown as AutonomousCityState) };
    if (typeof city.population === 'number' && Number.isFinite(city.population)) {
      city.population = clamp(Math.floor(city.population), 0, 30);
    }
    if (isPlainObject(item.reserves)) {
      const r = item.reserves;
      city.reserves = {
        meals: clamp(Math.round(typeof r.meals === 'number' ? r.meals : 0), 0, 200),
        steel: clamp(Math.round(typeof r.steel === 'number' ? r.steel : 0), 0, 600),
        silver: clamp(Math.round(typeof r.silver === 'number' ? r.silver : 0), 0, 2500),
        wood: clamp(Math.round(typeof r.wood === 'number' ? r.wood : 0), 0, 600),
      };
    }
    if (typeof city.stance === 'string' && !VALID_ECHO_STANCES.has(city.stance)) {
      delete city.stance;
    }
    if (Array.isArray(item.treaties)) {
      const deduped: EchoCityTreatyId[] = [];
      for (const t of item.treaties) {
        if (
          typeof t === 'string' &&
          VALID_ECHO_TREATIES.has(t as EchoCityTreatyId) &&
          !deduped.includes(t as EchoCityTreatyId)
        ) {
          deduped.push(t as EchoCityTreatyId);
        }
      }
      city.treaties = deduped;
    }
    if (Array.isArray(item.chronicle)) {
      city.chronicle = item.chronicle
        .filter((line): line is string => typeof line === 'string' && line.trim().length > 0)
        .map((line) => line.trim().slice(0, 150))
        .slice(-6);
    }
    if (Array.isArray(city.leadershipHistory) && city.leadershipHistory.length > 6) {
      city.leadershipHistory = city.leadershipHistory.slice(-6);
    }
    out.push(city);
  }
  return out;
}

export function deserializeGeopoliticsLegacy17State(
  raw: string
): GeopoliticsLegacy17State | null {
  if (typeof raw !== 'string' || raw.trim().length === 0) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return null;
    if (parsed.version !== 1) return null;
    if (
      typeof parsed.serial !== 'number' ||
      !Number.isFinite(parsed.serial) ||
      parsed.serial < 0
    ) {
      return null;
    }
    // Validate required structural anchors so truncated/arbitrary objects fail cleanly
    if (!isPlainObject(parsed.lineageRegistry)) return null;
    const lr = parsed.lineageRegistry;
    if (
      !Array.isArray(lr.persons) ||
      !Array.isArray(lr.heirlooms) ||
      !Array.isArray(lr.obligations)
    ) {
      return null;
    }

    const base = createFreshState();
    const restored: GeopoliticsLegacy17State = {
      ...base,
      version: 1,
      serial: Math.floor(parsed.serial),
      historicalArcs: Array.isArray(parsed.historicalArcs)
        ? (parsed.historicalArcs as HistoricalArcRecord[])
        : [],
      followUpEvents: Array.isArray(parsed.followUpEvents)
        ? (parsed.followUpEvents as WorldFollowUpEvent[])
        : [],
      scoutKnowledge: Array.isArray(parsed.scoutKnowledge)
        ? (parsed.scoutKnowledge as ScoutMapKnowledge[])
        : [],
      departureReviews: Array.isArray(parsed.departureReviews)
        ? (parsed.departureReviews as ExpeditionPermissionReview[])
        : [],
      preLandingPlans: Array.isArray(parsed.preLandingPlans)
        ? (parsed.preLandingPlans as PreLandingSitePlan[])
        : [],
      populationOffers: Array.isArray(parsed.populationOffers)
        ? (parsed.populationOffers as PopulationOffer[])
        : [],
      refusalReputationLog: Array.isArray(parsed.refusalReputationLog)
        ? (parsed.refusalReputationLog as RefusalReputationRecord[])
        : [],
      regionalScarcityOverrides: sanitizeNumberRecord(parsed.regionalScarcityOverrides),
      regionalTradeHistory: Array.isArray(parsed.regionalTradeHistory)
        ? (parsed.regionalTradeHistory as RegionalTradeRecord[])
        : [],
      committedCaravans: Array.isArray(parsed.committedCaravans)
        ? (parsed.committedCaravans as CommittedCaravanRecord[])
        : [],
      campaignOutcomes: Array.isArray(parsed.campaignOutcomes)
        ? (parsed.campaignOutcomes as CampaignOutcomeRecord[])
        : [],
      containmentRooms: Array.isArray(parsed.containmentRooms)
        ? (parsed.containmentRooms as ContainmentRoomSpec[])
        : [],
      anomalies: Array.isArray(parsed.anomalies)
        ? (parsed.anomalies as AnomalyInvestigationState[])
        : [],
      postOrbitDiscoveries: Array.isArray(parsed.postOrbitDiscoveries)
        ? (parsed.postOrbitDiscoveries as PostOrbitDiscovery[])
        : [],
      lateGameMissions: Array.isArray(parsed.lateGameMissions)
        ? (parsed.lateGameMissions as LateGameMissionRecord[])
        : [],
      unlockedLateTechKeys: Array.isArray(parsed.unlockedLateTechKeys)
        ? (parsed.unlockedLateTechKeys.filter((x): x is string => typeof x === 'string'))
        : [],
      autonomousCities: sanitizeDeserializedAutonomousCities(parsed.autonomousCities),
      eyewitnessIntel: Array.isArray(parsed.eyewitnessIntel)
        ? (parsed.eyewitnessIntel as EyewitnessIntel[])
        : [],
      regionalCoalitions: Array.isArray(parsed.regionalCoalitions)
        ? (parsed.regionalCoalitions as RegionalCoalition[])
        : [],
      treatyModifiers: sanitizeNumberRecord(parsed.treatyModifiers),
      preLandingHistory: isPlainObject(parsed.preLandingHistory)
        ? (parsed.preLandingHistory as unknown as PreLandingWorldHistory)
        : null,
      lodgingGuests: Array.isArray(parsed.lodgingGuests)
        ? (parsed.lodgingGuests as LodgingGuest[])
        : [],
      corridors: Array.isArray(parsed.corridors)
        ? (parsed.corridors as RegionalCorridorState[])
        : [],
      lastGovernanceReport: isPlainObject(parsed.lastGovernanceReport)
        ? (parsed.lastGovernanceReport as unknown as ExpansionFrictionReport)
        : null,
      governanceDeficitStreak:
        typeof parsed.governanceDeficitStreak === 'number' &&
        Number.isFinite(parsed.governanceDeficitStreak)
          ? Math.max(0, Math.floor(parsed.governanceDeficitStreak))
          : 0,
      lineageRegistry: {
        persons: lr.persons as CrossCampaignPersonIdentity[],
        heirlooms: lr.heirlooms as HeirloomAssetRecord[],
        obligations: lr.obligations as LineageObligationRecord[],
      },
      compoundOutcomeTraces: Array.isArray(parsed.compoundOutcomeTraces)
        ? (parsed.compoundOutcomeTraces as CompoundOutcomeResult[])
        : [],
      availableLegacyModifiers: Array.isArray(parsed.availableLegacyModifiers)
        ? (parsed.availableLegacyModifiers as CampaignLegacyChoice[])
        : [],
      activeLegacyModifiers: Array.isArray(parsed.activeLegacyModifiers)
        ? (parsed.activeLegacyModifiers as CampaignLegacyChoice[])
        : [],
      identityEmphasis: isPlainObject(parsed.identityEmphasis)
        ? (parsed.identityEmphasis as unknown as IdentityEmphasisState)
        : null,
      histfigs: Array.isArray(parsed.histfigs)
        ? (parsed.histfigs as DynamicHistfig[])
        : [],
      worldStateFlags: isPlainObject(parsed.worldStateFlags)
        ? (parsed.worldStateFlags as unknown as Record<string, WorldStateFlagRecord>)
        : {},
      factionFavors: isPlainObject(parsed.factionFavors)
        ? (parsed.factionFavors as unknown as Record<string, FactionFavorLedger>)
        : {},
      ...(isPlainObject(parsed.autonomousScouting)
        ? {
            autonomousScouting: {
              lastDispatchDay:
                typeof parsed.autonomousScouting.lastDispatchDay === 'number' &&
                Number.isFinite(parsed.autonomousScouting.lastDispatchDay)
                  ? Math.floor(parsed.autonomousScouting.lastDispatchDay)
                  : -999,
              lastDispatchWorldDay:
                typeof parsed.autonomousScouting.lastDispatchWorldDay === 'number' &&
                Number.isFinite(parsed.autonomousScouting.lastDispatchWorldDay)
                  ? Math.floor(parsed.autonomousScouting.lastDispatchWorldDay)
                  : -999,
              ...(typeof parsed.autonomousScouting.activeAutonomousExpId === 'string' &&
              parsed.autonomousScouting.activeAutonomousExpId.length > 0
                ? { activeAutonomousExpId: parsed.autonomousScouting.activeAutonomousExpId }
                : {}),
              totalDispatches:
                typeof parsed.autonomousScouting.totalDispatches === 'number' &&
                Number.isFinite(parsed.autonomousScouting.totalDispatches)
                  ? Math.max(0, Math.floor(parsed.autonomousScouting.totalDispatches))
                  : 0,
              totalResolved:
                typeof parsed.autonomousScouting.totalResolved === 'number' &&
                Number.isFinite(parsed.autonomousScouting.totalResolved)
                  ? Math.max(0, Math.floor(parsed.autonomousScouting.totalResolved))
                  : 0,
              recentNodes: Array.isArray(parsed.autonomousScouting.recentNodes)
                ? parsed.autonomousScouting.recentNodes
                    .filter((x): x is string => typeof x === 'string')
                    .slice(-8)
                : [],
            },
          }
        : {}),
      frontlineEvents: Array.isArray(parsed.frontlineEvents)
        ? parsed.frontlineEvents
            .filter(
              (item): item is WorldFrontlineEvent =>
                isPlainObject(item) &&
                typeof item.id === 'string' &&
                typeof item.headline === 'string' &&
                (item.kind === 'trade_treaty' ||
                  item.kind === 'regional_shortage' ||
                  item.kind === 'border_clash')
            )
            .map((item) => ({
              id: item.id.slice(0, 48),
              worldDay:
                typeof item.worldDay === 'number' && Number.isFinite(item.worldDay)
                  ? Math.max(1, Math.floor(item.worldDay))
                  : 1,
              kind: item.kind,
              headline: sanitizeWorldDispatchText(item.headline).slice(0, 180),
              corridorName:
                typeof item.corridorName === 'string' && item.corridorName.trim().length > 0
                  ? item.corridorName.trim().slice(0, 64)
                  : 'Outer Frontier',
              involvedFactions: Array.isArray(item.involvedFactions)
                ? item.involvedFactions
                    .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
                    .slice(0, 3)
                : [],
              impactSummary:
                typeof item.impactSummary === 'string'
                  ? sanitizeWorldDispatchText(item.impactSummary).slice(0, 120)
                  : '',
            }))
            .slice(-6)
        : [],
      ...(typeof parsed.lastFrontlineEventWorldDay === 'number' &&
      Number.isFinite(parsed.lastFrontlineEventWorldDay)
        ? { lastFrontlineEventWorldDay: Math.max(0, Math.floor(parsed.lastFrontlineEventWorldDay)) }
        : {}),
    };
    return restored;
  } catch {
    return null;
  }
}

export function restoreGeopoliticsLegacy17State(
  state: GameState,
  raw: string | GeopoliticsLegacy17State
): boolean {
  const restored =
    typeof raw === 'string' ? deserializeGeopoliticsLegacy17State(raw) : raw;
  if (!restored || restored.version !== 1) return false;
  (state as GameStateWithGeopoliticsLegacy17).geopoliticsLegacy17 = restored;
  ensureGeopoliticsLegacy17(state);
  return true;
}

// ============================================================================
// 1. RF-095: History-Driven World Event Selector
// ============================================================================

export function recordHistoricalArc(
  state: GameState,
  input: {
    id?: string;
    kind: HistoricalArcKind;
    title: string;
    involvedNames: string[];
    originRegion: string;
    factionId?: FactionId;
    severity?: number;
    causalEvidenceIds?: string[];
  }
): HistoricalArcRecord | null {
  const mod = ensureGeopoliticsLegacy17(state);
  const title = input.title.trim();
  if (!title || input.involvedNames.length === 0) return null;
  const id = input.id?.trim() || nextId(mod, 'arc');
  if (mod.historicalArcs.some((a) => a.id === id)) return null;

  const arc: HistoricalArcRecord = {
    id,
    kind: input.kind,
    title,
    originWorldDay: getWorldDay(state),
    involvedNames: input.involvedNames.map((n) => n.trim()).filter(Boolean),
    originRegion: input.originRegion.trim() || 'Frontier Valley',
    factionId: input.factionId,
    severity: clamp(Math.round(input.severity ?? 6), 1, 10),
    status: 'unresolved',
    followUpCount: 0,
    causalEvidenceIds: [...(input.causalEvidenceIds ?? [])],
  };
  mod.historicalArcs.push(arc);
  return arc;
}

export function selectHistoryDrivenWorldEvent(
  state: GameState,
  options?: { minCooldownDays?: number; preferredKind?: HistoricalArcKind }
): WorldFollowUpEvent | null {
  const mod = ensureGeopoliticsLegacy17(state);
  const today = getWorldDay(state);
  const cooldown = Math.max(0, options?.minCooldownDays ?? 3);

  const candidates = mod.historicalArcs.filter((arc) => {
    if (arc.status !== 'unresolved' && arc.status !== 'escalated') return false;
    if (
      arc.lastTriggeredWorldDay !== undefined &&
      today - arc.lastTriggeredWorldDay < cooldown
    ) {
      return false;
    }
    if (options?.preferredKind && arc.kind !== options.preferredKind) return false;
    return true;
  });

  if (candidates.length === 0) return null;

  // Deterministic priority: higher severity + older unresolved age + escalation bonus
  candidates.sort((a, b) => {
    const scoreA =
      a.severity * 10 +
      Math.max(0, today - a.originWorldDay) * 1.5 +
      (a.status === 'escalated' ? 18 : 0) -
      a.followUpCount * 4;
    const scoreB =
      b.severity * 10 +
      Math.max(0, today - b.originWorldDay) * 1.5 +
      (b.status === 'escalated' ? 18 : 0) -
      b.followUpCount * 4;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.id.localeCompare(b.id);
  });

  const chosen = candidates[0];
  const primaryName = chosen.involvedNames[0] ?? 'an old contact';
  const ageDays = Math.max(0, today - chosen.originWorldDay);
  const urgencyScore = clamp(
    Math.round(chosen.severity * 8 + ageDays * 1.2 + (chosen.status === 'escalated' ? 15 : 0)),
    10,
    100
  );

  let headline = '';
  let summary = '';
  let choices: WorldFollowUpChoice[] = [];

  switch (chosen.kind) {
    case 'upstream_talin':
      headline = `Upstream Talin Watershed Reckoning (${chosen.originRegion})`;
      summary = `Silt and timber markers linked to ${primaryName} wash downriver from ${chosen.originRegion}, reopening "${chosen.title}".`;
      choices = [
        {
          id: 'broker_watershed_pact',
          label: 'Broker joint sluice maintenance pact',
          resolvesArc: true,
          goodwillDelta: 14,
          resourceDelta: { wood: -15, silver: -25 },
          outcomeNote: 'Upstream Talin sluices stabilized; regional accord logged.',
        },
        {
          id: 'fortify_downstream_weir',
          label: 'Fortify our downstream weir alone',
          resolvesArc: false,
          goodwillDelta: -8,
          resourceDelta: { stone: -10 },
          outcomeNote: 'Short-term weir holds, but upstream resentment escalates.',
        },
      ];
      break;
    case 'former_comrade_dax':
      headline = `Former Comrade ${primaryName} Sends Urgent Dispatch`;
      summary = `Years after "${chosen.title}", ${primaryName}'s old watch crew seeks shelter and proof of loyalty near ${chosen.originRegion}.`;
      choices = [
        {
          id: 'honor_watch_oath',
          label: 'Honor old watch oath and shelter courier',
          resolvesArc: true,
          goodwillDelta: 16,
          resourceDelta: { meal: -6, medicine: -1 },
          outcomeNote: `Former comrade ${primaryName} settles the old blood-debt honorably.`,
        },
        {
          id: 'turn_away_comrade',
          label: 'Refuse involvement to stay neutral',
          resolvesArc: false,
          goodwillDelta: -12,
          outcomeNote: `${primaryName}'s faction marks the refusal as a lingering grievance.`,
        },
      ];
      break;
    case 'cook_apprentice_medicine':
      headline = `Cook's Apprentice Arrives With Medicine Satchel`;
      summary = `The apprentice remembered from "${chosen.title}" (${primaryName}) traveled from ${chosen.originRegion} bearing herbal tinctures and news.`;
      choices = [
        {
          id: 'accept_and_repay_hospitality',
          label: 'Welcome apprentice and exchange provisions',
          resolvesArc: true,
          goodwillDelta: 12,
          resourceDelta: { medicine: 3, meal: -4 },
          outcomeNote: 'Generational hospitality repaid with vital medicine.',
        },
        {
          id: 'take_medicine_dismiss',
          label: 'Accept delivery without reciprocal lodging',
          resolvesArc: false,
          goodwillDelta: -6,
          resourceDelta: { medicine: 2 },
          outcomeNote: 'Medicine received, though goodwill cools along the road.',
        },
      ];
      break;
    case 'unpaid_debt':
      headline = `Unpaid Frontier Debt Called Due (${primaryName})`;
      summary = `Envoys tied to "${chosen.title}" arrive from ${chosen.originRegion} citing unresolved ledger obligations after ${ageDays} days.`;
      choices = [
        {
          id: 'settle_ledger_full',
          label: 'Pay principal and clear the ledger',
          resolvesArc: true,
          goodwillDelta: 10,
          resourceDelta: { silver: -45 },
          outcomeNote: 'Unpaid debt cleared and receipts archived.',
        },
        {
          id: 'defer_payment',
          label: 'Defer settlement under protest',
          resolvesArc: false,
          goodwillDelta: -14,
          outcomeNote: 'Creditors escalate pressure on nearby trade routes.',
        },
      ];
      break;
  }

  chosen.followUpCount += 1;
  chosen.lastTriggeredWorldDay = today;

  const ev: WorldFollowUpEvent = {
    id: nextId(mod, 'hist_ev'),
    arcId: chosen.id,
    arcKind: chosen.kind,
    headline,
    summary,
    causalReason: `Triggered by unresolved arc "${chosen.title}" (day ${chosen.originWorldDay}, severity ${chosen.severity}, evidence: ${chosen.causalEvidenceIds.join(', ') || 'direct_record'}).`,
    urgencyScore,
    triggeredWorldDay: today,
    choices,
  };
  mod.followUpEvents.push(ev);
  pushWorldNews(state, `[History] ${ev.headline}`);
  return ev;
}

export function resolveHistoricalArcEvent(
  state: GameState,
  eventId: string,
  choiceId: string
): { ok: boolean; reason?: string; arcStatus?: HistoricalArcStatus; outcomeNote?: string } {
  const mod = ensureGeopoliticsLegacy17(state);
  const ev = mod.followUpEvents.find((e) => e.id === eventId);
  if (!ev) return { ok: false, reason: 'event_not_found' };
  if (ev.resolvedChoiceId) return { ok: false, reason: 'event_already_resolved' };

  const choice = ev.choices.find((c) => c.id === choiceId);
  if (!choice) return { ok: false, reason: 'choice_not_found' };

  const arc = mod.historicalArcs.find((a) => a.id === ev.arcId);
  if (!arc) return { ok: false, reason: 'arc_not_found' };

  // Check affordability for negative resource costs
  if (choice.resourceDelta) {
    const cost: Partial<Record<ResourceType, number>> = {};
    for (const key of RESOURCE_KEYS) {
      const val = choice.resourceDelta[key];
      if (typeof val === 'number' && val < 0) cost[key] = Math.abs(val);
    }
    const afford = hasResources(state, cost);
    if (!afford.ok) return { ok: false, reason: 'insufficient_resources' };
    applyResourceDelta(state, choice.resourceDelta);
  }

  if (arc.factionId) {
    adjustFactionGoodwill(state, arc.factionId, choice.goodwillDelta);
  }

  ev.resolvedChoiceId = choice.id;
  ev.resolvedWorldDay = getWorldDay(state);
  arc.status = choice.resolvesArc ? 'resolved' : 'escalated';
  if (!choice.resolvesArc) {
    arc.severity = clamp(arc.severity + 2, 1, 10);
  }
  arc.resolutionNote = choice.outcomeNote;

  return { ok: true, arcStatus: arc.status, outcomeNote: choice.outcomeNote };
}

// ============================================================================
// 2. RF-134: Scout Knowledge, Medical Backup & Permission Review Gate
// ============================================================================

export function recordScoutMapKnowledge(
  state: GameState,
  scoutPawnId: string,
  siteId: string,
  siteName: string,
  unlockedFollowUpSiteIds: string[],
  hazardNotes: string[] = []
): ScoutMapKnowledge | null {
  const mod = ensureGeopoliticsLegacy17(state);
  const scout = state.pawns.find((p) => p.id === scoutPawnId && p.faction === 'colony');
  if (!scout || scout.dead) return null;
  if (!siteId.trim() || !siteName.trim()) return null;

  const existing = mod.scoutKnowledge.find(
    (k) => k.scoutPawnId === scoutPawnId && k.siteId === siteId
  );
  if (existing) {
    existing.routeClarity = clamp(existing.routeClarity + 15, 0, 100);
    for (const nextSite of unlockedFollowUpSiteIds) {
      if (!existing.unlockedFollowUpSiteIds.includes(nextSite)) {
        existing.unlockedFollowUpSiteIds.push(nextSite);
      }
    }
    for (const note of hazardNotes) {
      if (!existing.hazardNotes.includes(note)) existing.hazardNotes.push(note);
    }
    return existing;
  }

  const record: ScoutMapKnowledge = {
    id: nextId(mod, 'map'),
    scoutPawnId: scout.id,
    scoutName: scout.name,
    siteId: siteId.trim(),
    siteName: siteName.trim(),
    learnedWorldDay: getWorldDay(state),
    routeClarity: clamp(55 + (scout.skills.intellectual ?? 0) * 4, 40, 100),
    hazardNotes: [...hazardNotes],
    sharedWithPawnIds: [],
    unlockedFollowUpSiteIds: [...unlockedFollowUpSiteIds],
  };
  mod.scoutKnowledge.push(record);
  return record;
}

export function shareScoutMapKnowledge(
  state: GameState,
  knowledgeId: string,
  recipientPawnId: string
): { ok: boolean; reason?: string } {
  const mod = ensureGeopoliticsLegacy17(state);
  const record = mod.scoutKnowledge.find((k) => k.id === knowledgeId);
  if (!record) return { ok: false, reason: 'knowledge_not_found' };

  const scout = state.pawns.find((p) => p.id === record.scoutPawnId);
  if (!scout || scout.dead || scout.awayOnExpeditionId) {
    return { ok: false, reason: 'scout_unavailable_to_brief' };
  }
  const recipient = state.pawns.find(
    (p) => p.id === recipientPawnId && p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId
  );
  if (!recipient) return { ok: false, reason: 'recipient_unavailable' };
  if (recipient.id === scout.id) return { ok: false, reason: 'cannot_share_with_self' };

  if (!record.sharedWithPawnIds.includes(recipient.id)) {
    record.sharedWithPawnIds.push(recipient.id);
  }
  return { ok: true };
}

export function reviewExpeditionDeparture(
  state: GameState,
  params: {
    targetSiteId: string;
    partyPawnIds: string[];
    commanderPermission: boolean;
    approverName?: string;
    minMedicalSkill?: number;
  }
): ExpeditionPermissionReview {
  const mod = ensureGeopoliticsLegacy17(state);
  const minMed = Math.max(1, params.minMedicalSkill ?? 4);
  const reasons: string[] = [];
  const partySet = new Set(params.partyPawnIds);

  if (params.partyPawnIds.length === 0) {
    reasons.push('empty_party');
  }

  const partyPawns: Pawn[] = [];
  for (const id of params.partyPawnIds) {
    const p = state.pawns.find((x) => x.id === id && x.faction === 'colony');
    if (!p || p.dead || p.downed || p.awayOnExpeditionId || !availableForAssignment(state, p)) {
      reasons.push(`pawn_unavailable:${id}`);
    } else {
      partyPawns.push(p);
    }
  }

  // 1. Individual scout map ownership check (direct site or unlocked follow-up)
  const matchingKnowledge = mod.scoutKnowledge.find((k) => {
    const coversTarget =
      k.siteId === params.targetSiteId ||
      k.unlockedFollowUpSiteIds.includes(params.targetSiteId);
    if (!coversTarget) return false;
    // Must be held by a living departing party member (either original scout or briefed recipient)
    const scoutInParty = partySet.has(k.scoutPawnId);
    const briefedInParty = k.sharedWithPawnIds.some((id) => partySet.has(id));
    return scoutInParty || briefedInParty;
  });

  if (!matchingKnowledge) {
    reasons.push('missing_scout_knowledge');
  }

  // 2. Home-camp medical backup review
  const homePool = livingColonyPawns(state).filter(
    (p) => !partySet.has(p.id) && !p.downed && !p.awayOnExpeditionId
  );
  const remainingMedics = homePool.filter((p) => (p.skills.medical ?? 0) >= minMed);
  const departingMedics = partyPawns.filter((p) => (p.skills.medical ?? 0) >= minMed);
  const medicalCoverageOk = remainingMedics.length >= 1;

  if (!medicalCoverageOk) {
    reasons.push('no_home_medical_backup');
  }

  // 3. Explicit permission review
  if (!params.commanderPermission) {
    reasons.push('permission_not_granted');
  }

  const review: ExpeditionPermissionReview = {
    id: nextId(mod, 'dep_rev'),
    targetSiteId: params.targetSiteId,
    partyPawnIds: [...params.partyPawnIds],
    authorized: reasons.length === 0,
    approvedBy: params.commanderPermission
      ? params.approverName?.trim() || 'Colony Council'
      : 'UNAPPROVED',
    reviewedWorldDay: getWorldDay(state),
    scoutKnowledgeUsedId: matchingKnowledge?.id,
    medicalCoverageOk,
    remainingMedicIds: remainingMedics.map((p) => p.id),
    departingMedicIds: departingMedics.map((p) => p.id),
    reasons,
  };

  mod.departureReviews.push(review);
  return review;
}

// ============================================================================
// 3. RF-219: Pre-Landing Site-Plan Differentiator
// ============================================================================

export function generatePreLandingSitePlan(
  state: GameState,
  input: PreLandingSiteInput
): PreLandingSitePlan {
  const mod = ensureGeopoliticsLegacy17(state);
  const priorityBuilds: string[] = [];
  const hazardMitigations: string[] = [];
  const historicalModifiers: string[] = [];

  // Biome baseline doctrine & builds
  let recommendedDoctrine: SiteDoctrine = 'frontier_homestead';
  let initialRationDaysRecommended = 8;

  if (input.biome === 'tundra') {
    recommendedDoctrine = 'insulated_fortress';
    initialRationDaysRecommended = 14;
    priorityBuilds.push('insulated_hearth_core', 'thermal_storehouse', 'heavy_coat_loom');
  } else if (input.biome === 'desert') {
    recommendedDoctrine = 'arid_water_bastion';
    initialRationDaysRecommended = 12;
    priorityBuilds.push('deep_cistern_well', 'evaporative_cooler', 'sunshade_granary');
  } else {
    recommendedDoctrine = input.accessRoutes.includes('river_corridor')
      ? 'river_trade_hub'
      : 'frontier_homestead';
    initialRationDaysRecommended = 7;
    priorityBuilds.push('timber_longhouse', 'fertile_crop_beds', 'drying_shed');
  }

  // Access route logistics impact
  let routeLogisticsModifier = 1.0;
  if (input.accessRoutes.includes('river_corridor')) {
    routeLogisticsModifier += 0.22;
    priorityBuilds.push('river_landing_pier');
  }
  if (input.accessRoutes.includes('coastal_inlet')) {
    routeLogisticsModifier += 0.18;
    priorityBuilds.push('tidal_slipway');
  }
  if (input.accessRoutes.includes('mountain_pass')) {
    routeLogisticsModifier -= 0.12;
    priorityBuilds.push('switchback_gatehouse');
  }
  if (input.accessRoutes.includes('frozen_ridge')) {
    routeLogisticsModifier -= 0.2;
    initialRationDaysRecommended += 3;
  }
  if (input.accessRoutes.includes('arid_caravan_track')) {
    routeLogisticsModifier += 0.08;
    priorityBuilds.push('caravan_watering_post');
  }

  // Hazards
  for (const h of input.hazards) {
    if (h === 'seasonal_flooding') {
      hazardMitigations.push('elevated_foundation_dykes');
      priorityBuilds.push('flood_levee');
    } else if (h === 'deep_freeze') {
      hazardMitigations.push('redundant_fuel_stockpile');
      initialRationDaysRecommended += 2;
    } else if (h === 'heat_drought') {
      hazardMitigations.push('shaded_water_rationing');
      initialRationDaysRecommended += 2;
    } else if (h === 'bandit_corridor') {
      hazardMitigations.push('early_watchtower_and_palisade');
      priorityBuilds.push('perimeter_watchtower');
    } else if (h === 'unstable_ruins') {
      hazardMitigations.push('structural_shoring_before_salvage');
    } else if (h === 'blight_spores') {
      hazardMitigations.push('quarantine_herb_bench');
      priorityBuilds.push('herb_bench');
    }
  }

  // Neighbor posture
  if (input.neighborPosture === 'hostile') {
    hazardMitigations.push('fortified_entry_chokepoint');
    if (recommendedDoctrine === 'river_trade_hub') {
      recommendedDoctrine = 'insulated_fortress';
    }
  } else if (input.neighborPosture === 'cooperative') {
    historicalModifiers.push('neighbor_charter_open_for_early_barter');
  }

  // Local history imprint + link to RF-262 generated world history if present
  if (input.historicalImprint && input.historicalImprint.trim()) {
    historicalModifiers.push(`site_imprint:${input.historicalImprint.trim()}`);
  }
  const matchingOrigin = mod.preLandingHistory?.settlementOrigins.find(
    (o) => o.siteId === input.siteId
  );
  if (matchingOrigin) {
    historicalModifiers.push(
      `origin:${matchingOrigin.originKind}:${matchingOrigin.currentConditionExplanation}`
    );
  }

  const waterAccessScore = clamp(
    Math.round(
      input.watershedQuality * 0.75 +
        (input.accessRoutes.includes('river_corridor') ? 20 : 0) -
        (input.hazards.includes('heat_drought') ? 15 : 0)
    ),
    0,
    100
  );

  const uniqueBuilds = Array.from(new Set(priorityBuilds));
  const uniqueMitigations = Array.from(new Set(hazardMitigations));
  const distinctPlanSignature = [
    input.biome,
    recommendedDoctrine,
    [...input.accessRoutes].sort().join('+'),
    [...input.hazards].sort().join('+'),
    input.neighborPosture,
    historicalModifiers.length > 0 ? historicalModifiers[0] : 'blank_history',
  ].join('|');

  const plan: PreLandingSitePlan = {
    siteId: input.siteId,
    siteName: input.siteName,
    biome: input.biome,
    recommendedDoctrine,
    priorityBuilds: uniqueBuilds,
    initialRationDaysRecommended,
    hazardMitigations: uniqueMitigations,
    routeLogisticsModifier: round2(clamp(routeLogisticsModifier, 0.45, 1.6)),
    waterAccessScore,
    historicalModifiers,
    distinctPlanSignature,
  };

  const idx = mod.preLandingPlans.findIndex((p) => p.siteId === plan.siteId);
  if (idx >= 0) mod.preLandingPlans[idx] = plan;
  else mod.preLandingPlans.push(plan);

  return plan;
}

// ============================================================================
// 4. RF-221: Population-Aware Quests & Offers (No Forced Growth)
// ============================================================================

export function generatePopulationAwareOffer(
  state: GameState,
  params: {
    factionId: FactionId;
    kind: PopulationOfferKind;
    deadlineDays?: number;
  }
): PopulationOffer {
  const mod = ensureGeopoliticsLegacy17(state);
  const today = getWorldDay(state);
  const pop = Math.max(1, livingColonyPawns(state).length);
  const deadlineDays = clamp(Math.round(params.deadlineDays ?? 6), 1, 30);

  // Scale offer band and stakes to current population without ever forcing expansion
  const smallBand = pop <= 4;
  const mediumBand = pop >= 5 && pop <= 9;
  const band = smallBand
    ? { min: 1, max: 4 }
    : mediumBand
      ? { min: 5, max: 9 }
      : { min: 10, max: 30 };

  const tierScale = smallBand ? 1 : mediumBand ? 1.65 : 2.4;
  const priorRefusals = mod.refusalReputationLog.filter(
    (r) => r.factionId === params.factionId && r.expiresWorldDay >= today
  ).length;
  const refusalDiscount = Math.max(0.65, 1 - priorRefusals * 0.12);

  const silver = Math.round(55 * tierScale * refusalDiscount);
  const medicine = Math.max(1, Math.round(1.5 * tierScale));
  const goodwill = Math.round(8 * tierScale);
  const optionalRecruitCount =
    params.kind === 'refugee_escort' ? (smallBand ? 1 : 2) : 0;

  const raidRiskDelta = round2(
    clamp(
      (params.kind === 'refugee_escort' ? 0.22 : params.kind === 'frontier_levy' ? 0.28 : 0.1) *
        (smallBand ? 0.7 : 1.15),
      0.05,
      0.55
    )
  );
  const rationDrain = Math.round((params.kind === 'refugee_escort' ? 6 : 3) * tierScale);

  const refusalPenalty = smallBand ? -3 : -6;
  const longTermPenaltyDays = smallBand ? 6 : 12;

  const offer: PopulationOffer = {
    id: nextId(mod, 'pop_offer'),
    kind: params.kind,
    title: `${params.kind.replace(/_/g, ' ')} (${band.min}-${band.max} crew tier)`,
    factionId: params.factionId,
    targetPopulationBand: band,
    currentPopulationAtOffer: pop,
    requiresPopulationGrowth: false,
    benefits: {
      silver,
      medicine,
      goodwill,
      optionalRecruitCount,
    },
    hazards: {
      raidRiskDelta,
      rationDrain,
      hazardNote: smallBand
        ? 'Right-sized frontier errand with bounded escort risk.'
        : 'Regional contract drawing extra patrol attention and ration load.',
    },
    refusalCost: {
      goodwillDelta: refusalPenalty,
      reputationNote: `Declining cools ${params.factionId} contract enthusiasm for ${longTermPenaltyDays} days without forcing recruitment.`,
      longTermPenaltyDays,
    },
    createdWorldDay: today,
    deadlineWorldDay: today + deadlineDays,
    status: 'open',
  };

  mod.populationOffers.push(offer);
  return offer;
}

export function expireOverduePopulationOffers(state: GameState): number {
  const mod = ensureGeopoliticsLegacy17(state);
  const today = getWorldDay(state);
  let expired = 0;
  for (const offer of mod.populationOffers) {
    if (offer.status === 'open' && today > offer.deadlineWorldDay) {
      offer.status = 'expired';
      offer.decidedWorldDay = today;
      expired += 1;
    }
  }
  return expired;
}

export function respondToPopulationOffer(
  state: GameState,
  offerId: string,
  decision: 'accept' | 'refuse'
): { ok: boolean; reason?: string; status?: PopulationOfferStatus } {
  const mod = ensureGeopoliticsLegacy17(state);
  const today = getWorldDay(state);
  const offer = mod.populationOffers.find((o) => o.id === offerId);
  if (!offer) return { ok: false, reason: 'offer_not_found' };
  if (offer.status !== 'open') return { ok: false, reason: `offer_already_${offer.status}` };
  if (today > offer.deadlineWorldDay) {
    offer.status = 'expired';
    offer.decidedWorldDay = today;
    return { ok: false, reason: 'offer_expired', status: 'expired' };
  }

  if (decision === 'accept') {
    if ((state.resources.meal ?? 0) < offer.hazards.rationDrain) {
      return { ok: false, reason: 'insufficient_meals_for_contract' };
    }
    state.resources.meal -= offer.hazards.rationDrain;
    state.resources.silver = (state.resources.silver ?? 0) + offer.benefits.silver;
    state.resources.medicine = (state.resources.medicine ?? 0) + offer.benefits.medicine;
    adjustFactionGoodwill(state, offer.factionId, offer.benefits.goodwill);
    offer.status = 'accepted';
    offer.decidedWorldDay = today;
    return { ok: true, status: 'accepted' };
  }

  // Refusal path: transparent cost, no forced population growth
  adjustFactionGoodwill(state, offer.factionId, offer.refusalCost.goodwillDelta);
  mod.refusalReputationLog.push({
    factionId: offer.factionId,
    offerId: offer.id,
    expiresWorldDay: today + offer.refusalCost.longTermPenaltyDays,
    note: offer.refusalCost.reputationNote,
  });
  offer.status = 'refused';
  offer.decidedWorldDay = today;
  return { ok: true, status: 'refused' };
}

// ============================================================================
// 5. RF-234: Dynamic Regional Pricing & Caravan Risk
// ============================================================================

export function computeColonyWealth(state: GameState): number {
  let wealth = 0;
  for (const key of RESOURCE_KEYS) {
    wealth += (state.resources[key] ?? 0) * BASE_RESOURCE_PRICE[key];
  }
  wealth += (state.stats?.structuresBuilt ?? 0) * 35;
  return Math.round(wealth);
}

export function previewRegionalTrade(
  state: GameState,
  input: RegionalMarketQuoteInput
): TransactionConsequencePreview | null {
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) return null;
  if (!Number.isFinite(input.distanceDays) || input.distanceDays < 0) return null;
  if (input.resource === 'silver') return null;

  const mod = ensureGeopoliticsLegacy17(state);
  const qty = Math.floor(input.quantity);
  if (qty <= 0) return null;

  const overrideKey = `${input.regionId}:${input.resource}`;
  const effectiveSupplyRatio = clamp(
    mod.regionalScarcityOverrides[overrideKey] ?? input.regionalSupplyRatio,
    0.15,
    3.0
  );

  const faction = findFaction(state, input.factionId);
  const goodwill = faction?.goodwill ?? 0;
  const colonyWealth = computeColonyWealth(state);

  const baseUnitPrice = BASE_RESOURCE_PRICE[input.resource];
  // Scarcity (<1) raises price sharply; surplus (>1) lowers price
  const scarcityMultiplier = round2(clamp(1 / Math.pow(effectiveSupplyRatio, 0.72), 0.5, 2.8));
  // Longer distance increases buy cost and reduces net sell margin
  const distanceMultiplier = round2(
    input.side === 'buy'
      ? 1 + input.distanceDays * 0.06
      : Math.max(0.55, 1 - input.distanceDays * 0.04)
  );
  // Reputation shifts prices favorably for allies, unfavorably for distrusted colonies
  const treatyShift = mod.treatyModifiers[input.factionId] ?? 0;
  const repBase =
    input.side === 'buy'
      ? 1 - goodwill * 0.0025 + treatyShift
      : 1 + goodwill * 0.0025 - treatyShift;
  const reputationMultiplier = round2(clamp(repBase, 0.65, 1.55));

  // Corridor price index if regionId matches a tracked corridor (RF-271 synergy)
  const corridor = mod.corridors.find((c) => c.corridorId === input.regionId);
  const corridorPriceFactor = corridor ? corridor.priceIndexMultiplier : 1.0;

  // High colony wealth attracts opportunistic markups & caravan raiders
  const wealthFactor = clamp(colonyWealth / 4000, 0, 1.5);
  const wealthAttentionMultiplier = round2(
    input.side === 'buy' ? 1 + wealthFactor * 0.12 : 1 - wealthFactor * 0.04
  );

  const finalUnitPrice = round2(
    Math.max(
      0.5,
      baseUnitPrice *
        scarcityMultiplier *
        distanceMultiplier *
        reputationMultiplier *
        wealthAttentionMultiplier *
        corridorPriceFactor
    )
  );
  const totalSilver = Math.max(1, Math.round(finalUnitPrice * qty));

  const routeThreat = clamp(
    input.routeThreatLevel ?? (corridor ? (100 - corridor.safetyScore) / 100 : 0.2),
    0,
    1
  );
  const caravanAmbushRisk = round2(
    clamp(
      0.05 +
        input.distanceDays * 0.035 +
        routeThreat * 0.35 +
        wealthFactor * 0.18 +
        (goodwill < 0 ? Math.abs(goodwill) * 0.002 : -goodwill * 0.001),
      0.02,
      0.92
    )
  );

  const curSilver = state.resources.silver ?? 0;
  const curStock = state.resources[input.resource] ?? 0;
  const affordable = input.side === 'buy' ? curSilver >= totalSilver : curStock >= qty;
  const postTradeSilver = input.side === 'buy' ? curSilver - totalSilver : curSilver + totalSilver;
  const postTradeResourceStock = input.side === 'buy' ? curStock + qty : curStock - qty;

  const intrinsicValue = Math.round(baseUnitPrice * qty);
  const netColonyWealthDelta =
    input.side === 'buy' ? intrinsicValue - totalSilver : totalSilver - intrinsicValue;

  const warnings: string[] = [];
  if (!affordable) {
    warnings.push(
      input.side === 'buy'
        ? `Insufficient silver: need ${totalSilver}, have ${curSilver}.`
        : `Insufficient ${input.resource}: need ${qty}, have ${curStock}.`
    );
  }
  if (effectiveSupplyRatio < 0.6) {
    warnings.push('Severe regional scarcity is driving steep prices.');
  }
  if (caravanAmbushRisk >= 0.45) {
    warnings.push(
      `High caravan ambush risk (${Math.round(caravanAmbushRisk * 100)}%) due to distance, wealth, or corridor threat.`
    );
  }
  if (goodwill < -15) {
    warnings.push('Poor faction reputation imposes a heavy price penalty.');
  }

  const transparentSummary = `${input.side.toUpperCase()} ${qty} ${input.resource} @ ${finalUnitPrice} silver/u = ${totalSilver} silver | ambush risk ${Math.round(
    caravanAmbushRisk * 100
  )}% | post-trade silver ${postTradeSilver}.`;

  return {
    regionId: input.regionId,
    factionId: input.factionId,
    resource: input.resource,
    quantity: qty,
    side: input.side,
    baseUnitPrice,
    scarcityMultiplier,
    distanceMultiplier,
    reputationMultiplier,
    wealthAttentionMultiplier,
    finalUnitPrice,
    totalSilver,
    caravanAmbushRisk,
    postTradeSilver,
    postTradeResourceStock,
    netColonyWealthDelta,
    affordable,
    warnings,
    transparentSummary,
  };
}

export function executeRegionalTrade(
  state: GameState,
  input: RegionalMarketQuoteInput,
  confirmedAfterPreview: boolean
): { ok: boolean; reason?: string; preview?: TransactionConsequencePreview } {
  if (!confirmedAfterPreview) {
    return { ok: false, reason: 'preview_confirmation_required' };
  }
  const preview = previewRegionalTrade(state, input);
  if (!preview) return { ok: false, reason: 'invalid_trade_quote' };
  if (!preview.affordable) {
    return { ok: false, reason: 'unaffordable_trade', preview };
  }

  const mod = ensureGeopoliticsLegacy17(state);
  state.resources.silver = preview.postTradeSilver;
  state.resources[preview.resource] = preview.postTradeResourceStock;

  // Cascading regional supply impact
  const key = `${preview.regionId}:${preview.resource}`;
  const curRatio = mod.regionalScarcityOverrides[key] ?? input.regionalSupplyRatio;
  const shift = Math.min(0.35, preview.quantity * 0.008);
  mod.regionalScarcityOverrides[key] = round2(
    clamp(preview.side === 'buy' ? curRatio - shift : curRatio + shift, 0.15, 3.0)
  );

  mod.regionalTradeHistory.push({
    id: nextId(mod, 'rtrade'),
    worldDay: getWorldDay(state),
    regionId: preview.regionId,
    factionId: preview.factionId,
    resource: preview.resource,
    quantity: preview.quantity,
    side: preview.side,
    totalSilver: preview.totalSilver,
    caravanAmbushRisk: preview.caravanAmbushRisk,
  });

  return { ok: true, preview };
}

// ============================================================================
// 6. RF-237: Trust-Gated Mutual Aid & Caravan Opportunity Cost
// ============================================================================

export function classifyTrustGateTier(goodwill: number): TrustGateTier {
  if (goodwill >= 65) return 'allied_compact';
  if (goodwill >= 35) return 'mutual_aid';
  if (goodwill >= -10) return 'cautious_trade';
  return 'closed';
}

export function evaluateTrustGatedCaravan(
  state: GameState,
  params: {
    factionId: FactionId;
    targetRegionId: string;
    purpose: 'trade' | 'mutual_aid';
    pawnIds: string[];
    roundTripDays: number;
    cargo: Partial<Record<ResourceType, number>>;
    packAnimals?: number;
  }
): CaravanDispatchPlan {
  const faction = findFaction(state, params.factionId);
  const goodwill = faction?.goodwill ?? 0;
  const tier = classifyTrustGateTier(goodwill);
  const denialReasons: string[] = [];

  if (tier === 'closed') {
    denialReasons.push('trust_below_trade_threshold');
  }
  if (params.purpose === 'mutual_aid' && tier !== 'mutual_aid' && tier !== 'allied_compact') {
    denialReasons.push('trust_below_mutual_aid_threshold');
  }

  const uniquePawnIds = Array.from(new Set(params.pawnIds));
  if (uniquePawnIds.length === 0) {
    denialReasons.push('empty_caravan_crew');
  }

  const roundTripDays = Math.max(1, Math.round(params.roundTripDays));
  const packAnimals = Math.max(0, Math.floor(params.packAnimals ?? 0));

  const crewPawns: Pawn[] = [];
  for (const id of uniquePawnIds) {
    const p = state.pawns.find((x) => x.id === id && x.faction === 'colony');
    if (!p || p.dead || p.downed || p.awayOnExpeditionId) {
      denialReasons.push(`crew_unavailable:${id}`);
    } else {
      crewPawns.push(p);
    }
  }

  // Cargo weight vs carry capacity
  let cargoWeightKg = 0;
  for (const key of RESOURCE_KEYS) {
    const amt = params.cargo[key] ?? 0;
    if (amt < 0) denialReasons.push(`negative_cargo:${key}`);
    if (amt > 0) cargoWeightKg += amt * RESOURCE_WEIGHT_KG[key];
  }
  cargoWeightKg = round2(cargoWeightKg);
  const maxCarryCapacityKg = round2(crewPawns.length * 32 + packAnimals * 75);
  if (cargoWeightKg > maxCarryCapacityKg) {
    denialReasons.push('cargo_overweight');
  }

  // Rations & pack-animal feed
  const rationsRequiredMeals = Math.max(1, Math.ceil(crewPawns.length * roundTripDays * 2));
  const packAnimalFeedRequired = Math.ceil(packAnimals * roundTripDays * 1.5);
  if ((state.resources.meal ?? 0) < rationsRequiredMeals) {
    denialReasons.push('insufficient_rations');
  }
  if ((state.resources.raw_food ?? 0) < packAnimalFeedRequired) {
    denialReasons.push('insufficient_pack_feed');
  }
  const cargoAfford = hasResources(state, params.cargo);
  if (!cargoAfford.ok) {
    denialReasons.push('insufficient_outbound_cargo');
  }

  // Home-camp opportunity cost
  const living = livingColonyPawns(state);
  const leavingSet = new Set(uniquePawnIds);
  const remaining = living.filter((p) => !leavingSet.has(p.id) && !p.awayOnExpeditionId);
  const remainingWorkers = remaining.filter((p) => !p.downed).length;
  const remainingDefenders = remaining.filter(
    (p) => !p.downed && ((p.skills.shooting ?? 0) >= 4 || (p.skills.melee ?? 0) >= 4)
  ).length;
  const lostWorkHoursPerDay = crewPawns.length * 10;
  const homeCoverageRatio = round2(living.length > 0 ? remainingWorkers / living.length : 0);

  const criticalRoleVacancies: string[] = [];
  if (!remaining.some((p) => !p.downed && (p.skills.medical ?? 0) >= 4)) {
    criticalRoleVacancies.push('doctor');
  }
  if (!remaining.some((p) => !p.downed && (p.skills.cooking ?? 0) >= 3)) {
    criticalRoleVacancies.push('cook');
  }
  if (remainingDefenders === 0) {
    criticalRoleVacancies.push('defender');
  }
  if (remainingWorkers <= 0) {
    denialReasons.push('home_camp_left_unmanned');
  }

  const mod = ensureGeopoliticsLegacy17(state);
  const corridor = mod.corridors.find((c) => c.corridorId === params.targetRegionId);
  const routeRiskScore = round2(
    clamp(
      0.1 +
        roundTripDays * 0.04 +
        (corridor ? (100 - corridor.safetyScore) / 140 : 0.15) -
        crewPawns.length * 0.04,
      0.04,
      0.95
    )
  );

  return {
    targetFactionId: params.factionId,
    targetRegionId: params.targetRegionId,
    purpose: params.purpose,
    tier,
    allowed: denialReasons.length === 0,
    denialReasons,
    pawnIds: uniquePawnIds,
    roundTripDays,
    cargoWeightKg,
    maxCarryCapacityKg,
    rationsRequiredMeals,
    packAnimalFeedRequired,
    routeRiskScore,
    homeCampOpportunityCost: {
      lostWorkHoursPerDay,
      remainingWorkers,
      remainingDefenders,
      homeCoverageRatio,
      criticalRoleVacancies,
    },
  };
}

export function commitTrustGatedCaravan(
  state: GameState,
  params: {
    factionId: FactionId;
    targetRegionId: string;
    purpose: 'trade' | 'mutual_aid';
    pawnIds: string[];
    roundTripDays: number;
    cargo: Partial<Record<ResourceType, number>>;
    packAnimals?: number;
  }
): { ok: boolean; plan: CaravanDispatchPlan; record?: CommittedCaravanRecord } {
  const plan = evaluateTrustGatedCaravan(state, params);
  if (!plan.allowed) return { ok: false, plan };

  // Also ensure combined meal deduction (rations + cargo meals) does not underflow
  const totalMealsNeeded = plan.rationsRequiredMeals + (params.cargo.meal ?? 0);
  const totalRawNeeded = plan.packAnimalFeedRequired + (params.cargo.raw_food ?? 0);
  if ((state.resources.meal ?? 0) < totalMealsNeeded) {
    plan.allowed = false;
    plan.denialReasons.push('insufficient_combined_meals');
    return { ok: false, plan };
  }
  if ((state.resources.raw_food ?? 0) < totalRawNeeded) {
    plan.allowed = false;
    plan.denialReasons.push('insufficient_combined_raw_food');
    return { ok: false, plan };
  }

  state.resources.meal -= plan.rationsRequiredMeals;
  state.resources.raw_food -= plan.packAnimalFeedRequired;
  debitResources(state, params.cargo);

  const mod = ensureGeopoliticsLegacy17(state);
  const record: CommittedCaravanRecord = {
    id: nextId(mod, 'caravan'),
    worldDay: getWorldDay(state),
    targetFactionId: plan.targetFactionId,
    targetRegionId: plan.targetRegionId,
    purpose: plan.purpose,
    pawnIds: [...plan.pawnIds],
    roundTripDays: plan.roundTripDays,
    rationsDebited: plan.rationsRequiredMeals,
    cargo: { ...params.cargo },
  };
  mod.committedCaravans.push(record);
  return { ok: true, plan, record };
}

// ============================================================================
// 7. RF-238: Distinct Campaign Outcome Branches & Persistent Aftermath
// ============================================================================

export function resolveCampaignOutcomeBranch(
  state: GameState,
  branch: CampaignOutcomeBranch,
  options?: {
    destinationName?: string;
    stayCharterNote?: string;
    boardingPawnIds?: string[];
  }
): { ok: boolean; reason?: string; outcome?: CampaignOutcomeRecord } {
  const mod = ensureGeopoliticsLegacy17(state);
  const living = livingColonyPawns(state);
  if (living.length === 0) {
    return { ok: false, reason: 'no_living_colonists' };
  }

  const boardingSet = new Set(options?.boardingPawnIds ?? living.map((p) => p.id));
  if (branch === 'leave_world_orbit') {
    const validBoarders = living.filter((p) => boardingSet.has(p.id));
    if (validBoarders.length === 0) {
      return { ok: false, reason: 'no_valid_orbit_boarders' };
    }
  }

  const colonistFates: ColonistAftermathRecord[] = [];
  for (const p of state.pawns.filter((x) => x.faction === 'colony')) {
    const topRole = Object.entries(p.roles ?? {}).find(([, active]) => active)?.[0] ?? 'settler';
    if (p.dead) {
      colonistFates.push({
        pawnId: p.id,
        name: p.name,
        alive: false,
        role: topRole,
        fate: 'fallen_in_memory',
        healthNote: 'Remembered in colony memorials.',
        legacyTitle: `${p.name} the Remembered`,
      });
      continue;
    }

    if (branch === 'stay_and_endure') {
      colonistFates.push({
        pawnId: p.id,
        name: p.name,
        alive: true,
        role: topRole,
        fate: 'remained_homestead',
        healthNote: p.hp < p.maxHp * 0.7 ? 'Recovering at home infirmary.' : 'Healthy steward.',
        legacyTitle: `Charter Keeper ${p.name}`,
      });
    } else if (branch === 'migrate_frontier') {
      colonistFates.push({
        pawnId: p.id,
        name: p.name,
        alive: true,
        role: topRole,
        fate: 'migrated_caravan',
        healthNote: 'Marched with packed stores and livestock.',
        legacyTitle: `Wayfarer ${p.name}`,
      });
    } else {
      const boarded = boardingSet.has(p.id);
      colonistFates.push({
        pawnId: p.id,
        name: p.name,
        alive: true,
        role: topRole,
        fate: boarded ? 'departed_orbit' : 'stayed_behind_after_launch',
        healthNote: boarded
          ? 'Ascended aboard orbital craft.'
          : 'Remained groundside to tend the beacon.',
        legacyTitle: boarded ? `Starfarer ${p.name}` : `Ground Anchor ${p.name}`,
      });
    }
  }

  // Also preserve names from memorials not present in pawns[]
  for (const m of state.memorials ?? []) {
    if (!colonistFates.some((c) => c.name === m.name)) {
      colonistFates.push({
        pawnId: m.id,
        name: m.name,
        alive: false,
        role: 'fallen',
        fate: 'fallen_in_memory',
        healthNote: `Fell on day ${m.diedDay}.`,
        legacyTitle: `${m.name} of the Cairn`,
      });
    }
  }

  const dest = options?.destinationName?.trim() || 'High Basin Frontier';
  const stayNote = options?.stayCharterNote?.trim() || 'Permanent Charter of the Hearth';

  const persistentAftermath =
    branch === 'stay_and_endure'
      ? {
          worldRegionStatus: `Anchored regional township (${stayNote})`,
          successorHook: `Future campaigns recognize ${state.colonyName} as an enduring regional hub.`,
          tradeNetworkEffect: 'Permanent +15% regional caravan stability around valley.',
          monumentsKept: (state.memorials?.length ?? 0) + 1,
          echoRecordEligible: true,
        }
      : branch === 'migrate_frontier'
        ? {
            worldRegionStatus: `Homestead archived as Echo; caravan settled ${dest}`,
            successorHook: `Old camp remains visitable on the world map while migrants open ${dest}.`,
            tradeNetworkEffect: `New frontier corridor opened toward ${dest}.`,
            monumentsKept: state.memorials?.length ?? 0,
            echoRecordEligible: true,
          }
        : {
            worldRegionStatus: 'Orbital ascent achieved; ground beacon left in valley',
            successorHook: 'Unlocks post-orbit telemetry and orbital-era discoveries for successors.',
            tradeNetworkEffect: 'High-tech salvage & orbital relay contracts emerge regionally.',
            monumentsKept: state.memorials?.length ?? 0,
            echoRecordEligible: colonistFates.some((c) => c.fate === 'stayed_behind_after_launch'),
          };

  const outcome: CampaignOutcomeRecord = {
    id: nextId(mod, 'ending'),
    branch,
    resolvedWorldDay: getWorldDay(state),
    colonyName: state.colonyName,
    colonistFates,
    persistentAftermath,
    summary: `[${branch}] ${state.colonyName} concluded on day ${getWorldDay(state)} with ${colonistFates.length} named records preserved.`,
  };

  mod.campaignOutcomes.push(outcome);
  pushWorldNews(state, outcome.summary);
  return { ok: true, outcome };
}

// ============================================================================
// 8. RF-243: Optional Original Anomaly Investigation & Containment Room
// ============================================================================

export function prepareAnomalyContainmentRoom(
  state: GameState,
  spec: {
    roomLabel: string;
    stoneWallIntegrity: number;
    doubleDoorAirlock: boolean;
    powerShielding: boolean;
    dedicatedGuardAssigned: boolean;
  }
): ContainmentRoomSpec {
  const mod = ensureGeopoliticsLegacy17(state);
  const deficiencies: string[] = [];
  if (spec.stoneWallIntegrity < 70) deficiencies.push('stone_walls_below_70');
  if (!spec.doubleDoorAirlock) deficiencies.push('missing_double_door_airlock');
  if (!spec.powerShielding) deficiencies.push('missing_power_shielding');

  const room: ContainmentRoomSpec = {
    id: nextId(mod, 'contain'),
    roomLabel: spec.roomLabel.trim() || 'Containment Vault',
    stoneWallIntegrity: clamp(Math.round(spec.stoneWallIntegrity), 0, 100),
    doubleDoorAirlock: Boolean(spec.doubleDoorAirlock),
    powerShielding: Boolean(spec.powerShielding),
    dedicatedGuardAssigned: Boolean(spec.dedicatedGuardAssigned),
    preparedWorldDay: getWorldDay(state),
    ready: deficiencies.length === 0,
    deficiencies,
  };
  mod.containmentRooms.push(room);
  return room;
}

export function registerUnknownArtifact(
  state: GameState,
  params: {
    artifactKind: OriginalArtifactKind;
    artifactName: string;
    siteId: string;
    baseRiskScore?: number;
    projectedResearchGain?: number;
  }
): AnomalyInvestigationState | null {
  const mod = ensureGeopoliticsLegacy17(state);
  if (!params.artifactName.trim() || !params.siteId.trim()) return null;

  const baseRiskByKind: Record<OriginalArtifactKind, number> = {
    resonance_monolith: 68,
    amber_chronolith: 52,
    pale_geode_core: 44,
  };
  const baseGainByKind: Record<OriginalArtifactKind, number> = {
    resonance_monolith: 95,
    amber_chronolith: 75,
    pale_geode_core: 60,
  };

  const anomaly: AnomalyInvestigationState = {
    id: nextId(mod, 'anom'),
    artifactKind: params.artifactKind,
    artifactName: params.artifactName.trim(),
    siteId: params.siteId.trim(),
    status: 'ignored_unopened',
    baseRiskScore: clamp(
      Math.round(params.baseRiskScore ?? baseRiskByKind[params.artifactKind]),
      10,
      95
    ),
    projectedResearchGain: clamp(
      Math.round(params.projectedResearchGain ?? baseGainByKind[params.artifactKind]),
      15,
      200
    ),
    residualRiskActive: false,
    researchYieldAwarded: 0,
  };
  mod.anomalies.push(anomaly);
  return anomaly;
}

export function previewAnomalyRiskVsBenefit(
  state: GameState,
  anomalyId: string,
  containmentRoomId?: string
): AnomalyRiskBenefitPreview | null {
  const mod = ensureGeopoliticsLegacy17(state);
  const anomaly = mod.anomalies.find((a) => a.id === anomalyId);
  if (!anomaly) return null;

  const room = containmentRoomId
    ? mod.containmentRooms.find((r) => r.id === containmentRoomId)
    : undefined;
  const ready = Boolean(room?.ready);
  const guardReduction = room?.dedicatedGuardAssigned ? 18 : 0;
  const integrityReduction = room ? Math.round((room.stoneWallIntegrity - 60) * 0.4) : 0;

  const estimatedRiskDeepStudy = clamp(
    anomaly.baseRiskScore - (ready ? 20 + guardReduction + integrityReduction : -20),
    8,
    98
  );
  const estimatedRiskCautiousObserve = clamp(
    Math.round(estimatedRiskDeepStudy * 0.45),
    4,
    70
  );

  return {
    anomalyId: anomaly.id,
    artifactName: anomaly.artifactName,
    optionalNote: 'Strictly optional investigation: sealing leaves zero residual threat.',
    containmentReady: ready,
    containmentDeficiencies: room ? [...room.deficiencies] : ['no_containment_room_assigned'],
    estimatedRiskDeepStudy,
    estimatedRiskCautiousObserve,
    projectedGainDeepStudy: anomaly.projectedResearchGain,
    projectedGainCautiousObserve: Math.round(anomaly.projectedResearchGain * 0.55),
    projectedResidualHazard:
      estimatedRiskDeepStudy >= 35
        ? 'Acoustic resonance pulses may persist after deep study.'
        : 'Containment dampens residual emissions.',
    sealOptionSafe: true,
  };
}

export function decideAnomalyInvestigation(
  state: GameState,
  anomalyId: string,
  decision: AnomalyDecision,
  containmentRoomId?: string
): {
  ok: boolean;
  reason?: string;
  anomaly?: AnomalyInvestigationState;
} {
  const mod = ensureGeopoliticsLegacy17(state);
  const anomaly = mod.anomalies.find((a) => a.id === anomalyId);
  if (!anomaly) return { ok: false, reason: 'anomaly_not_found' };
  if (anomaly.status !== 'ignored_unopened') {
    return { ok: false, reason: 'anomaly_already_decided' };
  }

  if (decision === 'seal_and_leave') {
    anomaly.decision = 'seal_and_leave';
    anomaly.status = 'sealed_permanently';
    anomaly.residualRiskActive = false;
    anomaly.researchYieldAwarded = 0;
    anomaly.decidedWorldDay = getWorldDay(state);
    anomaly.outcomeSummary = `${anomaly.artifactName} sealed untouched; zero residual hazard.`;
    return { ok: true, anomaly };
  }

  // Research decisions REQUIRE a prepared containment room
  const room = containmentRoomId
    ? mod.containmentRooms.find((r) => r.id === containmentRoomId)
    : undefined;
  if (!room) return { ok: false, reason: 'containment_room_required' };
  if (!room.ready) return { ok: false, reason: 'containment_room_not_ready' };

  const preview = previewAnomalyRiskVsBenefit(state, anomalyId, room.id);
  if (!preview) return { ok: false, reason: 'preview_failed' };

  anomaly.containmentRoomId = room.id;
  anomaly.decision = decision;
  anomaly.decidedWorldDay = getWorldDay(state);

  if (decision === 'study_deep') {
    const residual = preview.estimatedRiskDeepStudy >= 35;
    anomaly.researchYieldAwarded = preview.projectedGainDeepStudy;
    anomaly.residualRiskActive = residual;
    anomaly.residualHazardNote = residual ? preview.projectedResidualHazard : undefined;
    anomaly.status = residual ? 'researched_with_residual_risk' : 'researched_safely';
    anomaly.outcomeSummary = residual
      ? `Deep study of ${anomaly.artifactName} yielded ${anomaly.researchYieldAwarded} insight with lingering containment hum.`
      : `Deep study of ${anomaly.artifactName} yielded ${anomaly.researchYieldAwarded} insight safely inside ${room.roomLabel}.`;
  } else {
    anomaly.researchYieldAwarded = preview.projectedGainCautiousObserve;
    anomaly.residualRiskActive = false;
    anomaly.status = 'researched_safely';
    anomaly.outcomeSummary = `Cautious observation of ${anomaly.artifactName} yielded ${anomaly.researchYieldAwarded} insight with clean shutdown.`;
  }

  return { ok: true, anomaly };
}

// ============================================================================
// 9 & 10. RF-244 & RF-281: Post-Orbit Discoveries & Late-Game Missions
// ============================================================================

export function recordPostOrbitDiscovery(
  state: GameState,
  params: {
    sourceVoyageId: string;
    orbitAchieved: boolean;
    discoveryName: string;
    unlockedSiteId: string;
    unlockedSiteName: string;
    unlockedTechKey: string;
    requiredCargo: Partial<Record<ResourceType, number>>;
    requiredSpecialists: SpecialistRequirement[];
  }
): { ok: boolean; reason?: string; discovery?: PostOrbitDiscovery } {
  if (!params.orbitAchieved) {
    return { ok: false, reason: 'orbit_or_major_voyage_not_achieved' };
  }
  if (!params.discoveryName.trim() || !params.unlockedSiteId.trim() || !params.unlockedTechKey.trim()) {
    return { ok: false, reason: 'invalid_discovery_fields' };
  }
  if (params.requiredSpecialists.length === 0) {
    return { ok: false, reason: 'specialist_requirements_required' };
  }

  const mod = ensureGeopoliticsLegacy17(state);
  if (mod.postOrbitDiscoveries.some((d) => d.unlockedSiteId === params.unlockedSiteId)) {
    return { ok: false, reason: 'site_already_discovered' };
  }

  const discovery: PostOrbitDiscovery = {
    id: nextId(mod, 'orbit_disc'),
    sourceVoyageId: params.sourceVoyageId,
    discoveryName: params.discoveryName.trim(),
    unlockedSiteId: params.unlockedSiteId.trim(),
    unlockedSiteName: params.unlockedSiteName.trim(),
    unlockedTechKey: params.unlockedTechKey.trim(),
    requiredCargo: { ...params.requiredCargo },
    requiredSpecialists: params.requiredSpecialists.map((s) => ({ ...s })),
    discoveredWorldDay: getWorldDay(state),
  };

  mod.postOrbitDiscoveries.push(discovery);
  pushWorldNews(
    state,
    `[Orbit] Discovery "${discovery.discoveryName}" unlocked distant site ${discovery.unlockedSiteName}.`
  );
  return { ok: true, discovery };
}

export function launchPostOrbitFollowUpMission(
  state: GameState,
  params: {
    discoveryId: string;
    specialistPawnIds: string[];
    cargoToLoad: Partial<Record<ResourceType, number>>;
    transitDays: number;
  }
): { ok: boolean; reasons: string[]; mission?: LateGameMissionRecord } {
  const mod = ensureGeopoliticsLegacy17(state);
  const reasons: string[] = [];
  const discovery = mod.postOrbitDiscoveries.find((d) => d.id === params.discoveryId);
  if (!discovery) {
    return { ok: false, reasons: ['discovery_not_found'] };
  }

  const uniquePawns = Array.from(new Set(params.specialistPawnIds));
  const specialists: Pawn[] = [];
  for (const id of uniquePawns) {
    const p = state.pawns.find((x) => x.id === id && x.faction === 'colony');
    if (!p || p.dead || p.downed || p.awayOnExpeditionId) {
      reasons.push(`specialist_unavailable:${id}`);
    } else {
      specialists.push(p);
    }
  }

  // Verify each distinct late-game specialist requirement is satisfied
  for (const req of discovery.requiredSpecialists) {
    const met = specialists.some((p) => (p.skills[req.skill] ?? 0) >= req.minLevel);
    if (!met) {
      reasons.push(`missing_specialist:${req.roleLabel}(${req.skill}>=${req.minLevel})`);
    }
  }

  // Verify player-chosen cargo meets distinct late-game manifest
  for (const key of RESOURCE_KEYS) {
    const reqAmt = discovery.requiredCargo[key] ?? 0;
    const loadedAmt = params.cargoToLoad[key] ?? 0;
    if (loadedAmt < reqAmt) {
      reasons.push(`insufficient_manifest_cargo:${key}`);
    }
  }

  // Verify actual colony stock covers cargoToLoad
  const stockCheck = hasResources(state, params.cargoToLoad);
  if (!stockCheck.ok) {
    reasons.push('insufficient_colony_stock');
  }

  const transitDays = Math.max(2, Math.round(params.transitDays));
  if (reasons.length > 0) {
    return { ok: false, reasons };
  }

  debitResources(state, params.cargoToLoad);
  const today = getWorldDay(state);
  const mission: LateGameMissionRecord = {
    id: nextId(mod, 'orbit_msn'),
    discoveryId: discovery.id,
    siteId: discovery.unlockedSiteId,
    siteName: discovery.unlockedSiteName,
    originColonyName: state.colonyName,
    launchedWorldDay: today,
    arrivalWorldDay: today + transitDays,
    sharedCalendarSpanDays: transitDays,
    cargoLoaded: { ...params.cargoToLoad },
    specialistPawnIds: [...uniquePawns],
    status: 'en_route',
    unlockedTechKey: discovery.unlockedTechKey,
  };
  mod.lateGameMissions.push(mission);
  return { ok: true, reasons: [], mission };
}

export function stepPostOrbitMissions(state: GameState): LateGameMissionRecord[] {
  const mod = ensureGeopoliticsLegacy17(state);
  const today = getWorldDay(state);
  const completedNow: LateGameMissionRecord[] = [];

  for (const m of mod.lateGameMissions) {
    if (m.status === 'en_route' && today >= m.arrivalWorldDay) {
      m.status = 'completed';
      m.unlockedOutcome = `${m.originColonyName} linked to ${m.siteName} on world day ${today}; tech "${m.unlockedTechKey}" operational.`;
      if (!mod.unlockedLateTechKeys.includes(m.unlockedTechKey)) {
        mod.unlockedLateTechKeys.push(m.unlockedTechKey);
      }
      pushWorldNews(state, `[Orbit Mission] ${m.unlockedOutcome}`);
      completedNow.push(m);
    }
  }
  return completedNow;
}

// ============================================================================
// 11. RF-257 & Wave 15 Track 3: Autonomous Echo Cities & Dynasty Treaties
// ============================================================================

const ECHO_CHRONICLE_MAX = 6;
const ECHO_LEADERSHIP_HISTORY_MAX = 6;
const ECHO_AID_COOLDOWN_WORLD_DAYS = 3;
const ECHO_TRADE_PACT_SILVER_COST = 25;
const ECHO_TRADE_PACT_RIVAL_SILVER_COST = 40;
const ECHO_FEDERATION_SILVER_COST = 50;
const ECHO_FEDERATION_MIN_TRUST = 60;
const ECHO_FEDERATION_MIN_POP = 2;

const ECHO_RESERVE_CAPS: AutonomousCityReserves = {
  meals: 200,
  steel: 600,
  silver: 2500,
  wood: 600,
};

const ECHO_STANCE_LABELS: Record<EchoCityStance, 'Ally' | 'Partner' | 'Rival' | 'Estranged'> = {
  ally: 'Ally',
  trade_partner: 'Partner',
  rival: 'Rival',
  estranged: 'Estranged',
};

const ECHO_POLICY_LABELS: Record<CityPolicyId, string> = {
  open_trade: 'Open Trade',
  protectionist_tariffs: 'Protectionist Tariffs',
  martial_conscription: 'Martial Conscription',
  humanitarian_relief: 'Humanitarian Relief',
  isolationist_quarantine: 'Isolationist Quarantine',
};

function peekWorldDay(state: GameState): number {
  const wc = (state as (GameState & { worldCalendar?: { worldDay?: number } }) | undefined)?.worldCalendar;
  if (wc && typeof wc.worldDay === 'number' && Number.isFinite(wc.worldDay) && wc.worldDay >= 1) {
    return Math.floor(wc.worldDay);
  }
  return Math.max(1, Math.floor(state?.day ?? 1));
}

function sanitizeCityReserves(raw?: Partial<AutonomousCityReserves>): AutonomousCityReserves {
  return {
    meals: clamp(Math.round(raw?.meals ?? 0), 0, ECHO_RESERVE_CAPS.meals),
    steel: clamp(Math.round(raw?.steel ?? 0), 0, ECHO_RESERVE_CAPS.steel),
    silver: clamp(Math.round(raw?.silver ?? 0), 0, ECHO_RESERVE_CAPS.silver),
    wood: clamp(Math.round(raw?.wood ?? 0), 0, ECHO_RESERVE_CAPS.wood),
  };
}

function resolveCityPopulation(city: AutonomousCityState): number {
  if (typeof city.population === 'number' && Number.isFinite(city.population)) {
    return clamp(Math.floor(city.population), 0, 30);
  }
  return clamp(Math.round((city.prosperity ?? 50) / 10), 1, 12);
}

function resolveCityReserves(
  city: AutonomousCityState,
  population: number
): AutonomousCityReserves {
  if (city.reserves) {
    return sanitizeCityReserves(city.reserves);
  }
  if (population <= 0) {
    return { meals: 0, steel: 0, silver: 0, wood: 0 };
  }
  const prosperity = clamp(Math.round(city.prosperity ?? 50), 0, 100);
  return {
    meals: clamp(population * 3, 6, 40),
    steel: clamp(Math.round(prosperity * 0.45), 10, 60),
    silver: clamp(Math.round(prosperity * 1.5), 25, 180),
    wood: clamp(population * 6, 12, 80),
  };
}

function resolveCityTreaties(
  city: AutonomousCityState,
  population: number
): EchoCityTreatyId[] {
  if (population <= 0 || !Array.isArray(city.treaties)) return [];
  const deduped: EchoCityTreatyId[] = [];
  for (const t of city.treaties) {
    if (VALID_ECHO_TREATIES.has(t) && !deduped.includes(t)) {
      deduped.push(t);
    }
  }
  if (deduped.includes('federation_charter') && !deduped.includes('mutual_trade_pact')) {
    deduped.unshift('mutual_trade_pact');
  }
  return deduped;
}

function getPlayerColonyRelationScore(
  state: GameState,
  city: AutonomousCityState
): number {
  const rels = city.officialRelations ?? {};
  const colId = state?.colonyId;
  if (colId && typeof rels[colId] === 'number' && Number.isFinite(rels[colId])) {
    return clamp(Math.round(rels[colId]), -100, 100);
  }
  if (typeof rels.colony_home === 'number' && Number.isFinite(rels.colony_home)) {
    return clamp(Math.round(rels.colony_home), -100, 100);
  }
  if (typeof rels.player_colony === 'number' && Number.isFinite(rels.player_colony)) {
    return clamp(Math.round(rels.player_colony), -100, 100);
  }
  if (city.echoColonyId && Array.isArray(state?.echoColonies)) {
    const linked = state.echoColonies.find((e) => e.id === city.echoColonyId);
    if (linked && typeof linked.goodwill === 'number' && Number.isFinite(linked.goodwill)) {
      return clamp(Math.round(linked.goodwill), -100, 100);
    }
  }
  const faction = Array.isArray(state?.factions)
    ? state.factions.find((f) => f.id === city.factionId)
    : undefined;
  if (faction && typeof faction.goodwill === 'number' && Number.isFinite(faction.goodwill)) {
    return clamp(Math.round(faction.goodwill), -100, 100);
  }
  return 0;
}

function setPlayerColonyRelationScore(
  state: GameState,
  city: AutonomousCityState,
  nextScore: number
): number {
  const clamped = clamp(Math.round(nextScore), -100, 100);
  if (!isPlainObject(city.officialRelations)) {
    city.officialRelations = {};
  }
  city.officialRelations.colony_home = clamped;
  if (state.colonyId) {
    city.officialRelations[state.colonyId] = clamped;
  }
  return clamped;
}

function deriveEchoCityStance(
  relation: number,
  population: number,
  treaties: readonly EchoCityTreatyId[]
): EchoCityStance {
  if (population <= 0) return 'estranged';
  if (treaties.includes('federation_charter') || relation >= 55) return 'ally';
  if (relation >= 15 || (treaties.includes('mutual_trade_pact') && relation >= -10)) {
    return 'trade_partner';
  }
  if (relation >= -40) return 'rival';
  return 'estranged';
}

function resolveCityStance(
  state: GameState,
  city: AutonomousCityState,
  population: number,
  treaties: readonly EchoCityTreatyId[]
): EchoCityStance {
  if (population <= 0) return 'estranged';
  if (city.stance && VALID_ECHO_STANCES.has(city.stance)) {
    return city.stance;
  }
  return deriveEchoCityStance(
    getPlayerColonyRelationScore(state, city),
    population,
    treaties
  );
}

function pushCityChronicle(city: AutonomousCityState, line: string): void {
  const trimmed = line.trim().slice(0, 150);
  if (!trimmed) return;
  if (!Array.isArray(city.chronicle)) city.chronicle = [];
  if (city.chronicle[city.chronicle.length - 1] === trimmed) return;
  city.chronicle.push(trimmed);
  if (city.chronicle.length > ECHO_CHRONICLE_MAX) {
    city.chronicle = city.chronicle.slice(-ECHO_CHRONICLE_MAX);
  }
}

function computeEchoCityEmergencyAid(
  reserves: AutonomousCityReserves,
  population: number,
  stance: EchoCityStance,
  treaties: readonly EchoCityTreatyId[]
): {
  mealFloor: number;
  steelFloor: number;
  surplusMeals: number;
  surplusSteel: number;
  sendMeals: number;
  sendSteel: number;
} {
  if (population <= 0) {
    return {
      mealFloor: 0,
      steelFloor: 0,
      surplusMeals: 0,
      surplusSteel: 0,
      sendMeals: 0,
      sendSteel: 0,
    };
  }
  const mealFloor = Math.max(4, population * 2);
  const steelFloor = Math.max(10, population * 3);
  const surplusMeals = Math.max(0, reserves.meals - mealFloor);
  const surplusSteel = Math.max(0, reserves.steel - steelFloor);
  const maxMealsShare = treaties.includes('federation_charter')
    ? 12
    : stance === 'ally'
      ? 8
      : 5;
  const maxSteelShare = treaties.includes('federation_charter')
    ? 30
    : stance === 'ally'
      ? 20
      : 12;
  return {
    mealFloor,
    steelFloor,
    surplusMeals,
    surplusSteel,
    sendMeals: Math.min(surplusMeals, maxMealsShare),
    sendSteel: Math.min(surplusSteel, maxSteelShare),
  };
}

function buildReadOnlyCityFromEchoRecord(
  echo: EchoColonyRecord
): AutonomousCityState {
  const isAbandoned = echo.status === 'abandoned' || (echo.population ?? 0) <= 0;
  const pop = isAbandoned ? 0 : clamp(Math.floor(echo.population ?? 0), 0, 30);
  const sp = echo.stockpile;
  const reserves: AutonomousCityReserves = sp
    ? sanitizeCityReserves({
        meals: sp.meal,
        steel: sp.steel,
        silver: sp.silver,
        wood: sp.wood,
      })
    : { meals: 0, steel: 0, silver: 0, wood: 0 };
  const relation = isAbandoned ? -60 : clamp(Math.round(echo.goodwill ?? 0), -100, 100);
  const stance = deriveEchoCityStance(relation, pop, []);
  const policy: CityPolicyId = (echo.edicts ?? []).includes('martial_law')
    ? 'martial_conscription'
    : 'open_trade';
  const chronicle = Array.isArray(echo.chronicle)
    ? echo.chronicle
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 150))
        .slice(-ECHO_CHRONICLE_MAX)
    : [];
  const lastAidWorldDay = (
    echo as EchoColonyRecord & { lastAidWorldDay?: number }
  ).lastAidWorldDay;

  return {
    cityId: echo.id,
    cityName: echo.name,
    factionId: (`echo_${echo.id}` as FactionId),
    leader: isAbandoned
      ? {
          id: 'vacant',
          name: 'Uninhabited Outpost',
          title: 'mayor',
          trait: 'pragmatic',
          approval: 0,
          tenureDays: 0,
        }
      : {
          id: `leader_${echo.id}`,
          name: echo.leaderName || 'Settler Council',
          title: 'mayor',
          trait: 'pragmatic',
          approval: echo.status === 'struggling' ? 48 : 72,
          tenureDays: Math.max(1, (echo.dayArchived ?? 1) - (echo.dayFounded ?? 1) + 1),
        },
    council: [],
    policy,
    prosperity: isAbandoned ? 0 : echo.status === 'struggling' ? 42 : 70,
    unrest: isAbandoned ? 0 : echo.status === 'struggling' ? 38 : 14,
    officialRelations: { colony_home: relation },
    leadershipHistory: [],
    isEchoOrigin: true,
    echoColonyId: echo.id,
    biome: echo.biome,
    population: pop,
    reserves,
    stance,
    treaties: [],
    chronicle:
      chronicle.length > 0
        ? chronicle
        : [
            isAbandoned
              ? `Day ${echo.dayArchived ?? 1}: Left uninhabited (0 pop) — silent outpost awaits frontier resettlement.`
              : `Day ${echo.dayArchived ?? 1}: Archived as an autonomous Echo settlement (${pop} residents).`,
          ],
    ...(typeof lastAidWorldDay === 'number' && Number.isFinite(lastAidWorldDay)
      ? { lastAidWorldDay: Math.floor(lastAidWorldDay) }
      : {}),
    tradeDiscountPct: 0,
    convoyChancePct: 0,
  };
}

function syncAutonomousCityBackToEchoRecord(
  state: GameState,
  city: AutonomousCityState
): void {
  if (!city.echoColonyId || !Array.isArray(state.echoColonies)) return;
  const echo = state.echoColonies.find((e) => e.id === city.echoColonyId);
  if (!echo) return;

  const pop = resolveCityPopulation(city);
  const reserves = resolveCityReserves(city, pop);
  echo.population = pop;
  echo.status = pop <= 0 ? 'abandoned' : city.prosperity < 40 ? 'struggling' : 'thriving';
  echo.leaderName = pop <= 0 ? null : city.leader.name;
  echo.goodwill = pop <= 0 ? 0 : getPlayerColonyRelationScore(state, city);
  if (!echo.stockpile) {
    echo.stockpile = { wood: 0, steel: 0, stone: 0, meal: 0, medicine: 0, silver: 0 };
  }
  echo.stockpile.meal = reserves.meals;
  echo.stockpile.steel = reserves.steel;
  echo.stockpile.silver = reserves.silver;
  echo.stockpile.wood = reserves.wood;
  if (typeof city.lastAidWorldDay === 'number') {
    (echo as EchoColonyRecord & { lastAidWorldDay?: number }).lastAidWorldDay =
      city.lastAidWorldDay;
    echo.lastAidDay = state.day;
  }
  if (Array.isArray(city.chronicle) && city.chronicle.length > 0) {
    echo.chronicle = city.chronicle.slice(-ECHO_CHRONICLE_MAX);
  }
}

function buildEchoCityActions(
  state: GameState,
  city: AutonomousCityState,
  population: number,
  reserves: AutonomousCityReserves,
  stance: EchoCityStance,
  relation: number,
  treaties: readonly EchoCityTreatyId[],
  worldDay: number
): EchoDynastyCityView['actions'] {
  const colonySilver = Math.max(0, Math.floor(state?.resources?.silver ?? 0));
  const isUninhabited = population <= 0;
  const stanceLabel = ECHO_STANCE_LABELS[stance];

  // 1. Mutual Trade Pact
  const hasTradePact = treaties.includes('mutual_trade_pact');
  const tradePactCost =
    stance === 'rival' ? ECHO_TRADE_PACT_RIVAL_SILVER_COST : ECHO_TRADE_PACT_SILVER_COST;
  let tradePact: EchoDynastyActionAvailability;
  if (hasTradePact) {
    tradePact = {
      enabled: false,
      active: true,
      label: 'Trade Pact Active',
      disabledReason: 'Mutual Trade Pact is already active.',
    };
  } else if (isUninhabited) {
    tradePact = {
      enabled: false,
      active: false,
      label: 'Trade Pact',
      disabledReason: 'Uninhabited outpost (0 pop) — requires resettlement first.',
    };
  } else if (stance === 'estranged') {
    tradePact = {
      enabled: false,
      active: false,
      label: 'Trade Pact',
      disabledReason: 'Estranged stance — rebuild trust before proposing trade.',
    };
  } else if (colonySilver < tradePactCost) {
    tradePact = {
      enabled: false,
      active: false,
      label: 'Trade Pact',
      disabledReason: `Needs ${tradePactCost} Silver charter deposit (have ${colonySilver}).`,
    };
  } else {
    tradePact = {
      enabled: true,
      active: false,
      label: 'Trade Pact',
      disabledReason: null,
    };
  }

  // 2. Federation Charter
  const hasFederation = treaties.includes('federation_charter');
  let federation: EchoDynastyActionAvailability;
  if (hasFederation) {
    federation = {
      enabled: false,
      active: true,
      label: 'Federated',
      disabledReason: 'Frontier Federation Charter is already ratified.',
    };
  } else if (isUninhabited) {
    federation = {
      enabled: false,
      active: false,
      label: 'Federation',
      disabledReason: 'Uninhabited outpost (0 pop) — cannot join a federation.',
    };
  } else if (population < ECHO_FEDERATION_MIN_POP) {
    federation = {
      enabled: false,
      active: false,
      label: 'Federation',
      disabledReason: `Needs at least ${ECHO_FEDERATION_MIN_POP} residents (has ${population}).`,
    };
  } else if (stance !== 'ally' || relation < ECHO_FEDERATION_MIN_TRUST) {
    federation = {
      enabled: false,
      active: false,
      label: 'Federation',
      disabledReason: `Requires Ally stance & ${ECHO_FEDERATION_MIN_TRUST}+ trust (currently ${stanceLabel}, ${relation}).`,
    };
  } else if (colonySilver < ECHO_FEDERATION_SILVER_COST) {
    federation = {
      enabled: false,
      active: false,
      label: 'Federation',
      disabledReason: `Needs ${ECHO_FEDERATION_SILVER_COST} Silver treasury deposit (have ${colonySilver}).`,
    };
  } else {
    federation = {
      enabled: true,
      active: false,
      label: 'Federation',
      disabledReason: null,
    };
  }

  // 3. Request Emergency Aid (strict truth-in-reserves)
  const aidOffer = computeEchoCityEmergencyAid(reserves, population, stance, treaties);
  const lastAid =
    typeof city.lastAidWorldDay === 'number' && Number.isFinite(city.lastAidWorldDay)
      ? Math.floor(city.lastAidWorldDay)
      : undefined;
  const aidCooldownRemaining =
    lastAid !== undefined ? Math.max(0, ECHO_AID_COOLDOWN_WORLD_DAYS - (worldDay - lastAid)) : 0;

  let emergencyAid: EchoDynastyActionAvailability;
  if (isUninhabited) {
    emergencyAid = {
      enabled: false,
      active: false,
      label: 'Request Aid',
      disabledReason: 'Uninhabited outpost (0 pop) — no living council to dispatch aid.',
    };
  } else if (stance === 'rival' || stance === 'estranged') {
    emergencyAid = {
      enabled: false,
      active: false,
      label: 'Request Aid',
      disabledReason: `${stanceLabel} stance — emergency aid refused until relations warm.`,
    };
  } else if (aidCooldownRemaining > 0) {
    emergencyAid = {
      enabled: false,
      active: false,
      label: 'Request Aid',
      disabledReason: `Storerooms recovering (${aidCooldownRemaining}d cooldown).`,
    };
  } else if (aidOffer.sendMeals <= 0 && aidOffer.sendSteel <= 0) {
    emergencyAid = {
      enabled: false,
      active: false,
      label: 'Request Aid',
      disabledReason: `No surplus reserves (${reserves.meals} Meals, ${reserves.steel} Steel needed for ${population} residents).`,
    };
  } else {
    emergencyAid = {
      enabled: true,
      active: false,
      label: 'Request Aid',
      disabledReason: null,
    };
  }

  return { tradePact, federation, emergencyAid };
}

export function registerAutonomousCity(
  state: GameState,
  input: {
    cityId: string;
    cityName: string;
    factionId: FactionId;
    leader: CityOfficial;
    council: CityOfficial[];
    policy: CityPolicyId;
    prosperity?: number;
    unrest?: number;
    officialRelations?: Record<string, number>;
    isEchoOrigin?: boolean;
    echoColonyId?: string;
    biome?: BiomeType;
    population?: number;
    reserves?: Partial<AutonomousCityReserves>;
    stance?: EchoCityStance;
    treaties?: EchoCityTreatyId[];
    chronicle?: string[];
  }
): AutonomousCityState | null {
  const mod = ensureGeopoliticsLegacy17(state);
  if (!input.cityId.trim() || !input.cityName.trim()) return null;
  if (mod.autonomousCities.some((c) => c.cityId === input.cityId)) return null;

  const baseProsperity = clamp(Math.round(input.prosperity ?? 60), 0, 100);
  const hasExplicitPop =
    typeof input.population === 'number' && Number.isFinite(input.population);
  const population = hasExplicitPop
    ? clamp(Math.floor(input.population!), 0, 30)
    : clamp(Math.round(baseProsperity / 10), 2, 12);
  const isUninhabited = population <= 0;

  const reserves: AutonomousCityReserves =
    input.reserves !== undefined
      ? sanitizeCityReserves(input.reserves)
      : isUninhabited
        ? { meals: 0, steel: 0, silver: 0, wood: 0 }
        : {
            meals: clamp(population * 3, 6, 40),
            steel: clamp(Math.round(baseProsperity * 0.45), 10, 60),
            silver: clamp(Math.round(baseProsperity * 1.5), 25, 180),
            wood: clamp(population * 6, 12, 80),
          };

  const officialRelations: Record<string, number> = { ...(input.officialRelations ?? {}) };
  if (
    !isUninhabited &&
    input.stance &&
    officialRelations.colony_home === undefined &&
    (!state.colonyId || officialRelations[state.colonyId] === undefined)
  ) {
    const anchor =
      input.stance === 'ally'
        ? 65
        : input.stance === 'trade_partner'
          ? 30
          : input.stance === 'rival'
            ? -20
            : -65;
    officialRelations.colony_home = anchor;
  }

  const treaties: EchoCityTreatyId[] = [];
  if (!isUninhabited && Array.isArray(input.treaties)) {
    for (const t of input.treaties) {
      if (VALID_ECHO_TREATIES.has(t) && !treaties.includes(t)) {
        treaties.push(t);
      }
    }
    if (treaties.includes('federation_charter') && !treaties.includes('mutual_trade_pact')) {
      treaties.unshift('mutual_trade_pact');
    }
  }

  const today = getWorldDay(state);
  const cleanName = input.cityName.trim();
  const initialChronicle = (input.chronicle ?? [])
    .filter((line): line is string => typeof line === 'string' && line.trim().length > 0)
    .map((line) => line.trim().slice(0, 150))
    .slice(-ECHO_CHRONICLE_MAX);
  if (initialChronicle.length === 0) {
    initialChronicle.push(
      isUninhabited
        ? `Day ${today}: Left uninhabited (0 pop) — silent outpost awaits frontier resettlement.`
        : `Day ${today}: ${cleanName} charted under ${input.leader.name} (${population} residents).`
    );
  }

  const city: AutonomousCityState = {
    cityId: input.cityId.trim(),
    cityName: cleanName,
    factionId: input.factionId,
    leader: isUninhabited
      ? {
          id: 'vacant',
          name: 'Uninhabited Outpost',
          title: 'mayor',
          trait: 'pragmatic',
          approval: 0,
          tenureDays: 0,
        }
      : { ...input.leader },
    council: isUninhabited ? [] : input.council.map((c) => ({ ...c })),
    policy: input.policy,
    prosperity: isUninhabited ? 0 : baseProsperity,
    unrest: isUninhabited ? 0 : clamp(Math.round(input.unrest ?? 20), 0, 100),
    officialRelations,
    leadershipHistory: [],
    isEchoOrigin: Boolean(input.isEchoOrigin || input.echoColonyId),
    ...(input.echoColonyId ? { echoColonyId: input.echoColonyId } : {}),
    ...(input.biome ? { biome: input.biome } : {}),
    population,
    reserves,
    stance: isUninhabited
      ? 'estranged'
      : input.stance ??
        deriveEchoCityStance(
          officialRelations[state.colonyId ?? ''] ?? officialRelations.colony_home ?? 0,
          population,
          treaties
        ),
    treaties,
    chronicle: initialChronicle,
    tradeDiscountPct: treaties.includes('federation_charter')
      ? 20
      : treaties.includes('mutual_trade_pact')
        ? 12
        : 0,
    convoyChancePct: treaties.includes('federation_charter')
      ? 50
      : treaties.includes('mutual_trade_pact')
        ? 30
        : 0,
  };
  mod.autonomousCities.push(city);
  return city;
}

export function adjustOfficialRelation(
  state: GameState,
  cityId: string,
  counterpartId: string,
  delta: number
): number | null {
  const mod = ensureGeopoliticsLegacy17(state);
  const city = mod.autonomousCities.find((c) => c.cityId === cityId);
  if (!city) return null;
  const next = clamp(Math.round((city.officialRelations[counterpartId] ?? 0) + delta), -100, 100);
  city.officialRelations[counterpartId] = next;
  if (
    counterpartId === 'colony_home' ||
    counterpartId === 'player_colony' ||
    (state.colonyId && counterpartId === state.colonyId)
  ) {
    city.officialRelations.colony_home = next;
    if (state.colonyId) {
      city.officialRelations[state.colonyId] = next;
    }
    const pop = resolveCityPopulation(city);
    const treaties = resolveCityTreaties(city, pop);
    city.stance = deriveEchoCityStance(next, pop, treaties);
  }
  return next;
}

export function stepAutonomousCityPolitics(
  state: GameState,
  cityId: string,
  daysElapsed: number,
  pressure?: {
    raidPressure?: number;
    faminePressure?: number;
    tradeBoom?: number;
    migrantResettlement?: number;
  }
): {
  city: AutonomousCityState | null;
  policyChanged: boolean;
  leaderReplaced: boolean;
} {
  const mod = ensureGeopoliticsLegacy17(state);
  const city = mod.autonomousCities.find((c) => c.cityId === cityId);
  if (!city || daysElapsed <= 0) {
    return { city: null, policyChanged: false, leaderReplaced: false };
  }

  const today = getWorldDay(state);
  const pop = resolveCityPopulation(city);
  city.population = pop;
  city.reserves = resolveCityReserves(city, pop);
  city.treaties = resolveCityTreaties(city, pop);
  if (!Array.isArray(city.chronicle)) city.chronicle = [];

  // Strict truth-in-reserves: 0-pop abandoned Echo City is an Empty Outpost / Ghost Settlement.
  // Never invent a welcoming mayor or conjure steel/meals out of thin air until frontier migrants resettle it!
  if (pop <= 0) {
    const incomingMigrants =
      typeof pressure?.migrantResettlement === 'number' && Number.isFinite(pressure.migrantResettlement)
        ? Math.floor(pressure.migrantResettlement)
        : 0;
    if (incomingMigrants >= 1) {
      const settlers = clamp(incomingMigrants, 1, 4);
      city.population = settlers;
      city.leader = {
        id: nextId(mod, 'off'),
        name: 'Steward Rowan',
        title: 'mayor',
        trait: 'pragmatic',
        approval: 60,
        tenureDays: 1,
      };
      city.prosperity = 30;
      city.unrest = 15;
      city.stance = deriveEchoCityStance(
        getPlayerColonyRelationScore(state, city),
        settlers,
        city.treaties
      );
      pushCityChronicle(
        city,
        `Day ${today}: ${settlers} frontier migrant${settlers === 1 ? '' : 's'} resettled ${city.cityName} under ${city.leader.name}.`
      );
      syncAutonomousCityBackToEchoRecord(state, city);
      return { city, policyChanged: false, leaderReplaced: true };
    }

    city.population = 0;
    city.prosperity = 0;
    city.unrest = 0;
    city.treaties = [];
    city.stance = 'estranged';
    city.council = [];
    city.leader = {
      id: 'vacant',
      name: 'Uninhabited Outpost',
      title: 'mayor',
      trait: 'pragmatic',
      approval: 0,
      tenureDays: 0,
    };
    // Honest mild spoilage on leftover meals only — zero conjured steel/wood/silver/meals
    if (city.reserves.meals > 0 && daysElapsed >= 3) {
      city.reserves.meals = Math.max(0, city.reserves.meals - 1);
    }
    syncAutonomousCityBackToEchoRecord(state, city);
    return { city, policyChanged: false, leaderReplaced: false };
  }

  const raid = clamp(pressure?.raidPressure ?? 0, 0, 100);
  const famine = clamp(pressure?.faminePressure ?? 0, 0, 100);
  const boom = clamp(pressure?.tradeBoom ?? 0, 0, 100);

  city.leader.tenureDays += Math.round(daysElapsed);
  city.prosperity = clamp(
    Math.round(city.prosperity + boom * 0.35 - famine * 0.4 - raid * 0.25),
    0,
    100
  );
  city.unrest = clamp(
    Math.round(city.unrest + famine * 0.45 + raid * 0.35 - boom * 0.3),
    0,
    100
  );
  city.leader.approval = clamp(
    Math.round(city.leader.approval + boom * 0.25 - city.unrest * 0.35),
    0,
    100
  );

  let leaderReplaced = false;
  if ((city.unrest >= 75 || city.leader.approval <= 20) && city.council.length > 0) {
    const oldLeader = city.leader;
    // Promote highest-approval council member
    city.council.sort((a, b) => b.approval - a.approval);
    const successor = city.council.shift()!;
    successor.approval = clamp(Math.max(55, successor.approval), 55, 90);
    city.leadershipHistory.push({
      leaderName: oldLeader.name,
      replacedWorldDay: today,
      reason: city.unrest >= 75 ? 'civic_unrest_ousting' : 'council_no_confidence',
    });
    if (city.leadershipHistory.length > ECHO_LEADERSHIP_HISTORY_MAX) {
      city.leadershipHistory = city.leadershipHistory.slice(-ECHO_LEADERSHIP_HISTORY_MAX);
    }
    city.leader = successor;
    city.unrest = clamp(city.unrest - 22, 10, 100);
    leaderReplaced = true;
    pushWorldNews(
      state,
      `[City] ${city.cityName} replaced ${oldLeader.name} with ${successor.name}.`
    );
    pushCityChronicle(
      city,
      `Day ${today}: ${successor.name} replaced ${oldLeader.name} amid civic turnover.`
    );
  }

  const prevPolicy = city.policy;
  if (raid >= 60 || city.leader.trait === 'hawkish') {
    city.policy = 'martial_conscription';
  } else if (famine >= 55) {
    city.policy =
      city.leader.trait === 'compassionate'
        ? 'humanitarian_relief'
        : 'protectionist_tariffs';
  } else if (city.unrest >= 65) {
    city.policy = 'isolationist_quarantine';
  } else if (boom >= 40 || city.leader.trait === 'mercantile') {
    city.policy = 'open_trade';
  }
  const policyChanged = city.policy !== prevPolicy;

  // Bounded real economic evolution grounded in living population & seasonal pressures
  const d = clamp(Math.round(daysElapsed), 1, 30);
  const mealNet = Math.round(
    pop * d * (famine >= 55 ? -0.6 : boom >= 40 ? 0.55 : 0.25)
  );
  const steelDelta = Math.round(pop * d * (raid >= 60 ? -0.3 : 0.45));
  const woodDelta = Math.round(pop * d * (raid >= 60 ? 0.2 : 0.75));
  const treatySilverBonus =
    (city.treaties.includes('federation_charter')
      ? 3
      : city.treaties.includes('mutual_trade_pact')
        ? 2
        : 0) * d;
  const silverDelta = Math.round(
    pop * d * (city.policy === 'open_trade' ? 1.8 : 0.9) +
      boom * 0.15 * d +
      treatySilverBonus -
      raid * 0.15 * d
  );

  city.reserves = sanitizeCityReserves({
    meals: city.reserves.meals + mealNet,
    steel: city.reserves.steel + steelDelta,
    wood: city.reserves.wood + woodDelta,
    silver: city.reserves.silver + silverDelta,
  });

  city.stance = deriveEchoCityStance(
    getPlayerColonyRelationScore(state, city),
    pop,
    city.treaties
  );

  if (!leaderReplaced) {
    if (policyChanged) {
      pushCityChronicle(
        city,
        `Day ${today}: ${city.leader.name} pivoted policy to ${ECHO_POLICY_LABELS[city.policy]}.`
      );
    } else if (famine >= 55) {
      pushCityChronicle(
        city,
        `Day ${today}: Harvest strain left storerooms at ${city.reserves.meals} Meals.`
      );
    } else if (boom >= 45) {
      pushCityChronicle(
        city,
        `Day ${today}: Caravan boom lifted treasury to ${city.reserves.silver} Silver.`
      );
    }
  }

  syncAutonomousCityBackToEchoRecord(state, city);

  return {
    city,
    policyChanged,
    leaderReplaced,
  };
}

export function evaluateInterOfficialRequest(
  state: GameState,
  cityId: string,
  counterpartId: string,
  requestKind: 'aid' | 'travel_permit' | 'treaty'
): InterOfficialDecision | null {
  const mod = ensureGeopoliticsLegacy17(state);
  const city = mod.autonomousCities.find((c) => c.cityId === cityId);
  if (!city) return null;

  const relation = city.officialRelations[counterpartId] ?? 0;
  const pop = resolveCityPopulation(city);
  if (pop <= 0) {
    return {
      cityId: city.cityId,
      counterpartId,
      requestKind,
      approved: false,
      relationScore: relation,
      activePolicy: city.policy,
      termsNote: `${city.cityName} is an uninhabited outpost (0 pop) with no living council.`,
      tariffModifier: 0,
    };
  }

  let approved = false;
  let tariffModifier = 0;
  let termsNote = '';

  if (requestKind === 'travel_permit') {
    if (city.policy === 'isolationist_quarantine') {
      approved = relation >= 60;
      tariffModifier = 0.25;
      termsNote = approved
        ? 'Quarantine exception granted via strong inter-official trust.'
        : 'Isolationist quarantine blocks travel permits for low-trust officials.';
    } else if (city.policy === 'open_trade') {
      approved = relation >= -10;
      tariffModifier = -0.08;
      termsNote = approved
        ? 'Open trade charter expedites border passage.'
        : 'Border denied due to active hostility.';
    } else {
      approved = relation >= 15;
      tariffModifier = city.policy === 'protectionist_tariffs' ? 0.15 : 0.05;
      termsNote = approved
        ? 'Standard official transit seal issued.'
        : 'Official standing too low for transit clearance.';
    }
  } else if (requestKind === 'aid') {
    const threshold =
      city.policy === 'humanitarian_relief'
        ? 10
        : city.policy === 'martial_conscription'
          ? 45
          : 25;
    approved = relation >= threshold && city.prosperity >= 30;
    termsNote = approved
      ? city.policy === 'martial_conscription'
        ? 'Aid approved on condition of mutual defense pledge.'
        : `City ${city.cityName} authorizes relief convoy under ${city.leader.name}.`
      : `Aid denied (relation ${relation} < ${threshold} or prosperity ${city.prosperity} < 30).`;
  } else {
    // treaty
    const threshold = city.policy === 'protectionist_tariffs' ? 40 : 20;
    approved = relation >= threshold;
    tariffModifier = approved ? -0.12 : 0.1;
    termsNote = approved
      ? `Inter-official treaty ratified between ${city.cityName} and ${counterpartId}.`
      : `Officials declined treaty talks (relation ${relation} < ${threshold}).`;
  }

  return {
    cityId: city.cityId,
    counterpartId,
    requestKind,
    approved,
    relationScore: relation,
    activePolicy: city.policy,
    termsNote,
    tariffModifier,
  };
}

/**
 * Negotiates a treaty or emergency aid convoy with a living Autonomous Echo City.
 * Strictly enforces truth-in-reserves and resource conservation across settlements:
 * - 0-pop abandoned outposts NEVER conjure aid or ratify treaties until resettled.
 * - `request_emergency_aid` strictly transfers real surplus Meals/Steel out of the
 *   sister city's own reserves into the player's colony (zero-sum conservation).
 */
export function negotiateEchoCityTreaty(
  state: GameState,
  cityId: string,
  proposal: EchoCityProposalKind
): EchoCityTreatyResult {
  const mod = ensureGeopoliticsLegacy17(state);
  let city = mod.autonomousCities.find(
    (c) => c.cityId === cityId || c.echoColonyId === cityId
  );

  // Transparently materialize a migrated EchoColonyRecord on first diplomatic contact
  if (!city && Array.isArray(state.echoColonies)) {
    const echo = state.echoColonies.find(
      (e) => e.id === cityId || `echo_${e.id}` === cityId
    );
    if (echo) {
      city = buildReadOnlyCityFromEchoRecord(echo);
      mod.autonomousCities.push(city);
    }
  }

  if (!city) {
    return {
      ok: false,
      cityId,
      cityName: 'Unknown Settlement',
      proposal,
      reason: 'city_not_found',
      message: 'Echo city could not be located in frontier records.',
      stance: 'estranged',
      treaties: [],
    };
  }

  const today = getWorldDay(state);
  const pop = resolveCityPopulation(city);
  city.population = pop;
  city.reserves = resolveCityReserves(city, pop);
  city.treaties = resolveCityTreaties(city, pop);
  const relation = getPlayerColonyRelationScore(state, city);
  const stance = resolveCityStance(state, city, pop, city.treaties);
  city.stance = stance;

  // Hard guard: 0-pop Empty Outpost / Ghost Settlement
  if (pop <= 0) {
    return {
      ok: false,
      cityId: city.cityId,
      cityName: city.cityName,
      proposal,
      reason: 'uninhabited_outpost',
      message: `${city.cityName} is an uninhabited outpost (0 pop) — no council remains to sign treaties or dispatch aid until frontier migrants resettle it.`,
      stance: 'estranged',
      treaties: [],
    };
  }

  const colonyName = state.colonyName || 'your colony';
  const colonySilver = Math.max(0, Math.floor(state.resources?.silver ?? 0));

  if (proposal === 'mutual_trade_pact') {
    if (city.treaties.includes('mutual_trade_pact')) {
      return {
        ok: false,
        cityId: city.cityId,
        cityName: city.cityName,
        proposal,
        reason: 'already_active',
        message: `${city.cityName} already honors an active Mutual Trade Pact with ${colonyName}.`,
        stance,
        treaties: [...city.treaties],
      };
    }
    if (stance === 'estranged') {
      return {
        ok: false,
        cityId: city.cityId,
        cityName: city.cityName,
        proposal,
        reason: 'estranged_stance',
        message: `${city.leader.name} of ${city.cityName} refused trade talks while relations remain estranged (trust ${relation}).`,
        stance,
        treaties: [...city.treaties],
      };
    }
    const silverCost =
      stance === 'rival' ? ECHO_TRADE_PACT_RIVAL_SILVER_COST : ECHO_TRADE_PACT_SILVER_COST;
    if (colonySilver < silverCost) {
      return {
        ok: false,
        cityId: city.cityId,
        cityName: city.cityName,
        proposal,
        reason: 'insufficient_silver',
        message: `Mutual Trade Pact requires ${silverCost} Silver charter deposit (currently ${colonySilver} Silver).`,
        stance,
        treaties: [...city.treaties],
      };
    }

    // Real silver transfers from player colony to sister city treasury (conserved!)
    debitResources(state, { silver: silverCost });
    city.reserves.silver = clamp(
      city.reserves.silver + silverCost,
      0,
      ECHO_RESERVE_CAPS.silver
    );
    city.treaties.push('mutual_trade_pact');
    const nextRel = setPlayerColonyRelationScore(state, city, relation + 14);
    adjustFactionGoodwill(state, city.factionId, 8);
    city.stance = deriveEchoCityStance(nextRel, pop, city.treaties);
    city.tradeDiscountPct = Math.max(city.tradeDiscountPct ?? 0, 12);
    city.convoyChancePct = Math.max(city.convoyChancePct ?? 0, 30);
    mod.treatyModifiers[city.cityId] = -0.12;
    mod.treatyModifiers[city.factionId] = round2(
      clamp((mod.treatyModifiers[city.factionId] ?? 0) - 0.08, -0.35, 0.45)
    );

    const msg = `${city.cityName} signed a Mutual Trade Pact (${silverCost} Silver deposit; 12% trade discount, 30% convoy chance).`;
    pushCityChronicle(city, `Day ${today}: ${msg}`);
    pushWorldNews(state, `[Echo Dynasty] ${msg}`);
    syncAutonomousCityBackToEchoRecord(state, city);

    return {
      ok: true,
      cityId: city.cityId,
      cityName: city.cityName,
      proposal,
      message: msg,
      stance: city.stance,
      treaties: [...city.treaties],
      colonySilverCost: silverCost,
      tradeDiscountPct: city.tradeDiscountPct,
      convoyChancePct: city.convoyChancePct,
    };
  }

  if (proposal === 'federation_charter') {
    if (city.treaties.includes('federation_charter')) {
      return {
        ok: false,
        cityId: city.cityId,
        cityName: city.cityName,
        proposal,
        reason: 'already_active',
        message: `${city.cityName} is already united with ${colonyName} under a Frontier Federation Charter.`,
        stance,
        treaties: [...city.treaties],
      };
    }
    if (pop < ECHO_FEDERATION_MIN_POP) {
      return {
        ok: false,
        cityId: city.cityId,
        cityName: city.cityName,
        proposal,
        reason: 'insufficient_population',
        message: `${city.cityName} requires at least ${ECHO_FEDERATION_MIN_POP} residents (currently ${pop}) to ratify a Frontier Federation.`,
        stance,
        treaties: [...city.treaties],
      };
    }
    if (stance !== 'ally' || relation < ECHO_FEDERATION_MIN_TRUST) {
      return {
        ok: false,
        cityId: city.cityId,
        cityName: city.cityName,
        proposal,
        reason: 'requires_ally_trust',
        message: `Federation Charter requires Ally stance and ${ECHO_FEDERATION_MIN_TRUST}+ trust (currently ${ECHO_STANCE_LABELS[stance]}, trust ${relation}).`,
        stance,
        treaties: [...city.treaties],
      };
    }
    if (colonySilver < ECHO_FEDERATION_SILVER_COST) {
      return {
        ok: false,
        cityId: city.cityId,
        cityName: city.cityName,
        proposal,
        reason: 'insufficient_silver',
        message: `Federation Charter requires ${ECHO_FEDERATION_SILVER_COST} Silver shared treasury deposit (currently ${colonySilver} Silver).`,
        stance,
        treaties: [...city.treaties],
      };
    }

    debitResources(state, { silver: ECHO_FEDERATION_SILVER_COST });
    city.reserves.silver = clamp(
      city.reserves.silver + ECHO_FEDERATION_SILVER_COST,
      0,
      ECHO_RESERVE_CAPS.silver
    );
    if (!city.treaties.includes('mutual_trade_pact')) {
      city.treaties.push('mutual_trade_pact');
    }
    city.treaties.push('federation_charter');
    city.federatedWorldDay = today;
    const nextRel = setPlayerColonyRelationScore(state, city, relation + 12);
    adjustFactionGoodwill(state, city.factionId, 12);
    city.stance = deriveEchoCityStance(nextRel, pop, city.treaties);
    city.tradeDiscountPct = 20;
    city.convoyChancePct = 50;
    mod.treatyModifiers[city.cityId] = -0.2;
    mod.treatyModifiers[city.factionId] = round2(
      clamp((mod.treatyModifiers[city.factionId] ?? 0) - 0.12, -0.35, 0.45)
    );

    const msg = `${city.cityName} and ${colonyName} ratified a Frontier Federation Charter — united in trade (20% discount) and mutual aid.`;
    pushCityChronicle(city, `Day ${today}: Ratified Frontier Federation Charter with ${colonyName}.`);
    pushWorldNews(state, `[Echo Federation] ${msg}`);
    syncAutonomousCityBackToEchoRecord(state, city);

    return {
      ok: true,
      cityId: city.cityId,
      cityName: city.cityName,
      proposal,
      message: msg,
      stance: city.stance,
      treaties: [...city.treaties],
      colonySilverCost: ECHO_FEDERATION_SILVER_COST,
      tradeDiscountPct: city.tradeDiscountPct,
      convoyChancePct: city.convoyChancePct,
    };
  }

  // proposal === 'request_emergency_aid'
  if (stance === 'rival' || stance === 'estranged') {
    return {
      ok: false,
      cityId: city.cityId,
      cityName: city.cityName,
      proposal,
      reason: 'hostile_or_estranged_stance',
      message: `${city.leader.name} of ${city.cityName} refused emergency aid while relations remain ${stance} (trust ${relation}).`,
      stance,
      treaties: [...city.treaties],
    };
  }

  if (
    typeof city.lastAidWorldDay === 'number' &&
    today - city.lastAidWorldDay < ECHO_AID_COOLDOWN_WORLD_DAYS
  ) {
    const remaining = ECHO_AID_COOLDOWN_WORLD_DAYS - (today - city.lastAidWorldDay);
    return {
      ok: false,
      cityId: city.cityId,
      cityName: city.cityName,
      proposal,
      reason: 'aid_cooldown',
      message: `${city.leader.name} declined: storerooms need ${remaining} more world day${remaining === 1 ? '' : 's'} to replenish after the last convoy.`,
      stance,
      treaties: [...city.treaties],
    };
  }

  const offer = computeEchoCityEmergencyAid(city.reserves, pop, stance, city.treaties);
  if (offer.sendMeals <= 0 && offer.sendSteel <= 0) {
    return {
      ok: false,
      cityId: city.cityId,
      cityName: city.cityName,
      proposal,
      reason: 'insufficient_reserves',
      message: `${city.leader.name} of ${city.cityName} honestly refused: storerooms hold only ${city.reserves.meals} Meals and ${city.reserves.steel} Steel (must retain ${offer.mealFloor} Meals and ${offer.steelFloor} Steel for ${pop} residents).`,
      stance,
      treaties: [...city.treaties],
    };
  }

  // Strict zero-sum resource conservation across cities:
  // every unit delivered is strictly deducted from the sister city's real reserves!
  city.reserves.meals -= offer.sendMeals;
  city.reserves.steel -= offer.sendSteel;
  applyResourceDelta(state, {
    meal: offer.sendMeals,
    steel: offer.sendSteel,
  });
  city.lastAidWorldDay = today;

  // Modest diplomatic favor cost unless united in a Federation
  if (!city.treaties.includes('federation_charter')) {
    const nextRel = setPlayerColonyRelationScore(state, city, relation - 4);
    city.stance = deriveEchoCityStance(nextRel, pop, city.treaties);
  }

  const bundleParts: string[] = [];
  if (offer.sendMeals > 0) bundleParts.push(`${offer.sendMeals} Meals`);
  if (offer.sendSteel > 0) bundleParts.push(`${offer.sendSteel} Steel`);
  const msg = `${city.leader.name} of ${city.cityName} dispatched ${bundleParts.join(' and ')} from surplus reserves.`;
  pushCityChronicle(city, `Day ${today}: Sent emergency aid (${bundleParts.join(', ')}) to ${colonyName}.`);
  pushWorldNews(state, `[Echo Aid] ${msg}`);
  syncAutonomousCityBackToEchoRecord(state, city);

  return {
    ok: true,
    cityId: city.cityId,
    cityName: city.cityName,
    proposal,
    message: msg,
    stance: city.stance,
    treaties: [...city.treaties],
    transferred: {
      meals: offer.sendMeals,
      steel: offer.sendSteel,
      silver: 0,
      wood: 0,
    },
  };
}

/**
 * Pure read-only view-model builder for the Echo Dynasty & Sister Cities panel.
 * Never mutates `state` (safe for fresh, legacy, and sparse saves).
 */
export function buildEchoDynastySummary(state: GameState): EchoDynastySummary {
  const s = state as GameStateWithGeopoliticsLegacy17;
  const worldDay = peekWorldDay(s);
  const geo = s?.geopoliticsLegacy17?.version === 1 ? s.geopoliticsLegacy17 : undefined;
  const registered = Array.isArray(geo?.autonomousCities) ? geo.autonomousCities : [];
  const rawEchos = Array.isArray(s?.echoColonies) ? s.echoColonies : [];

  const merged: AutonomousCityState[] = [];
  const seenIds = new Set<string>();
  const seenEchoIds = new Set<string>();

  for (const city of registered) {
    if (!city || typeof city.cityId !== 'string') continue;
    merged.push(city);
    seenIds.add(city.cityId);
    if (city.echoColonyId) seenEchoIds.add(city.echoColonyId);
  }

  for (const echo of rawEchos) {
    if (!echo || typeof echo.id !== 'string') continue;
    if (seenEchoIds.has(echo.id) || seenIds.has(echo.id) || seenIds.has(`echo_${echo.id}`)) {
      continue;
    }
    merged.push(buildReadOnlyCityFromEchoRecord(echo));
    seenIds.add(echo.id);
    seenEchoIds.add(echo.id);
  }

  // Sort Echo-origin sister cities first, then remaining autonomous cities
  const ordered = merged
    .slice()
    .sort((a, b) => Number(Boolean(b.isEchoOrigin)) - Number(Boolean(a.isEchoOrigin)))
    .slice(0, 8);

  const cities: EchoDynastyCityView[] = ordered.map((city) => {
    const population = resolveCityPopulation(city);
    const isUninhabited = population <= 0;
    const reserves = resolveCityReserves(city, population);
    const treaties = resolveCityTreaties(city, population);
    const relationScore = isUninhabited
      ? 0
      : getPlayerColonyRelationScore(s, city);
    const stance = resolveCityStance(s, city, population, treaties);
    const chronicle = Array.isArray(city.chronicle)
      ? city.chronicle
          .filter((line): line is string => typeof line === 'string' && line.trim().length > 0)
          .slice(-ECHO_CHRONICLE_MAX)
      : [];
    const latestChronicle =
      chronicle.length > 0
        ? chronicle[chronicle.length - 1]
        : isUninhabited
          ? 'Silent outpost — awaits frontier migrants before trade or aid can resume.'
          : `${city.leader?.name ?? 'Council'} administers ${city.cityName} under ${ECHO_POLICY_LABELS[city.policy] ?? city.policy}.`;

    const tradeDiscountPct = isUninhabited
      ? 0
      : typeof city.tradeDiscountPct === 'number' && Number.isFinite(city.tradeDiscountPct)
        ? Math.max(0, Math.round(city.tradeDiscountPct))
        : treaties.includes('federation_charter')
          ? 20
          : treaties.includes('mutual_trade_pact')
            ? 12
            : 0;
    const convoyChancePct = isUninhabited
      ? 0
      : typeof city.convoyChancePct === 'number' && Number.isFinite(city.convoyChancePct)
        ? Math.max(0, Math.round(city.convoyChancePct))
        : treaties.includes('federation_charter')
          ? 50
          : treaties.includes('mutual_trade_pact')
            ? 30
            : 0;

    return {
      cityId: city.cityId,
      cityName: city.cityName,
      factionId: city.factionId,
      isEchoOrigin: Boolean(city.isEchoOrigin || city.echoColonyId),
      isUninhabited,
      population,
      populationLabel: isUninhabited
        ? 'Uninhabited Outpost'
        : `${population} ${population === 1 ? 'resident' : 'residents'}`,
      leaderName: isUninhabited ? null : city.leader?.name ?? 'Settler Council',
      leaderTitle: isUninhabited ? null : city.leader?.title ?? 'mayor',
      policy: city.policy,
      policyLabel: ECHO_POLICY_LABELS[city.policy] ?? city.policy,
      stance,
      stanceLabel: ECHO_STANCE_LABELS[stance],
      relationScore,
      prosperity: isUninhabited ? 0 : clamp(Math.round(city.prosperity ?? 50), 0, 100),
      unrest: isUninhabited ? 0 : clamp(Math.round(city.unrest ?? 15), 0, 100),
      reserves,
      treaties,
      tradeDiscountPct,
      convoyChancePct,
      latestChronicle,
      chronicle,
      actions: buildEchoCityActions(
        s,
        city,
        population,
        reserves,
        stance,
        relationScore,
        treaties,
        worldDay
      ),
    };
  });

  return {
    totalCities: cities.length,
    livingCities: cities.filter((c) => !c.isUninhabited).length,
    uninhabitedOutposts: cities.filter((c) => c.isUninhabited).length,
    alliedCities: cities.filter((c) => !c.isUninhabited && c.stance === 'ally').length,
    federatedCities: cities.filter((c) => c.treaties.includes('federation_charter')).length,
    activeTradePacts: cities.filter((c) => c.treaties.includes('mutual_trade_pact')).length,
    cities,
    emptyStateHeadline: 'No Sister Echo Cities Founded Yet',
    emptyStateBody:
      'Migrate veterans via the Echo Network Wizard to leave your current settlement running autonomously on Drift-7. Sister cities manage real storerooms, form trade pacts, unite in a Frontier Federation, or drift into rivalry based on your history.',
  };
}

// ============================================================================
// 12. RF-258: Eyewitness Intelligence & Multi-Faction Coalitions
// ============================================================================

export function recordEyewitnessIntel(
  state: GameState,
  input: {
    witnessName: string;
    sourceLocationId: string;
    subjectFactionId: FactionId;
    claimKind: IntelClaimKind;
    credibility: number;
  }
): EyewitnessIntel | null {
  const mod = ensureGeopoliticsLegacy17(state);
  if (!input.witnessName.trim() || !input.sourceLocationId.trim()) return null;

  const today = getWorldDay(state);
  const witness = input.witnessName.trim();
  const sourceLoc = input.sourceLocationId.trim();
  const existing = mod.eyewitnessIntel.find(
    (i) =>
      i.witnessName === witness &&
      i.sourceLocationId === sourceLoc &&
      i.claimKind === input.claimKind &&
      i.recordedWorldDay === today
  );
  if (existing) {
    existing.credibility = Math.max(existing.credibility, clamp(Math.round(input.credibility), 5, 100));
    return existing;
  }

  const intel: EyewitnessIntel = {
    id: nextId(mod, 'intel'),
    witnessName: witness,
    sourceLocationId: sourceLoc,
    subjectFactionId: input.subjectFactionId,
    claimKind: input.claimKind,
    credibility: clamp(Math.round(input.credibility), 5, 100),
    corroboratedBy: [],
    recordedWorldDay: today,
    usedFor: [],
  };
  mod.eyewitnessIntel.push(intel);
  if (mod.eyewitnessIntel.length > 5) {
    mod.eyewitnessIntel.splice(0, mod.eyewitnessIntel.length - 5);
  }
  return intel;
}

export function corroborateEyewitnessIntel(
  state: GameState,
  intelId: string,
  secondWitnessName: string
): { ok: boolean; reason?: string; credibility?: number } {
  const mod = ensureGeopoliticsLegacy17(state);
  const intel = mod.eyewitnessIntel.find((i) => i.id === intelId);
  if (!intel) return { ok: false, reason: 'intel_not_found' };
  const name = secondWitnessName.trim();
  if (!name) return { ok: false, reason: 'empty_witness_name' };
  if (name === intel.witnessName || intel.corroboratedBy.includes(name)) {
    return { ok: false, reason: 'duplicate_witness' };
  }
  intel.corroboratedBy.push(name);
  intel.credibility = clamp(intel.credibility + 24, 0, 100);
  return { ok: true, credibility: intel.credibility };
}

export function leverageIntelOnTradeTreaty(
  state: GameState,
  intelId: string,
  targetFactionId: FactionId,
  action: 'renegotiate_discount' | 'sanction_violator'
): { ok: boolean; reason?: string; treatyDelta?: number } {
  const mod = ensureGeopoliticsLegacy17(state);
  const intel = mod.eyewitnessIntel.find((i) => i.id === intelId);
  if (!intel) return { ok: false, reason: 'intel_not_found' };
  if (intel.credibility < 50) {
    return { ok: false, reason: 'uncorroborated_intel_too_weak' };
  }

  const delta = action === 'renegotiate_discount' ? -0.15 : 0.22;
  mod.treatyModifiers[targetFactionId] = round2(
    clamp((mod.treatyModifiers[targetFactionId] ?? 0) + delta, -0.35, 0.45)
  );
  if (action === 'sanction_violator') {
    adjustFactionGoodwill(state, intel.subjectFactionId, -15);
  }
  intel.usedFor.push(`${action}:${targetFactionId}`);
  pushWorldNews(
    state,
    `[Intel] Eyewitness ${intel.witnessName}'s testimony reshaped trade terms with ${targetFactionId}.`
  );
  return { ok: true, treatyDelta: mod.treatyModifiers[targetFactionId] };
}

export function rallyRegionalCoalition(
  state: GameState,
  params: {
    coalitionName: string;
    targetThreatFactionId: FactionId;
    candidateFactionIds: FactionId[];
    intelIds: string[];
  }
): { ok: boolean; reason?: string; coalition?: RegionalCoalition } {
  const mod = ensureGeopoliticsLegacy17(state);
  const matchingIntel = mod.eyewitnessIntel.filter(
    (i) =>
      params.intelIds.includes(i.id) &&
      i.subjectFactionId === params.targetThreatFactionId &&
      i.credibility >= 60
  );
  if (matchingIntel.length === 0) {
    return { ok: false, reason: 'insufficient_credible_evidence' };
  }

  const avgCred =
    matchingIntel.reduce((sum, i) => sum + i.credibility, 0) / matchingIntel.length;

  const joined: FactionId[] = [];
  for (const fid of Array.from(new Set(params.candidateFactionIds))) {
    if (fid === params.targetThreatFactionId) continue;
    const fac = findFaction(state, fid);
    const goodwill = fac?.goodwill ?? 0;
    // Faction joins if friendly enough OR strong evidence overcomes lukewarm standing
    if (goodwill + avgCred * 0.45 >= 35) {
      joined.push(fid);
    }
  }

  if (joined.length < 2) {
    return { ok: false, reason: 'not_enough_coalition_members' };
  }

  const coalition: RegionalCoalition = {
    id: nextId(mod, 'coal'),
    name: params.coalitionName.trim() || 'Frontier Defense Compact',
    targetThreatFactionId: params.targetThreatFactionId,
    memberFactionIds: joined,
    evidenceIntelIds: matchingIntel.map((i) => i.id),
    formedWorldDay: getWorldDay(state),
    cohesion: clamp(Math.round(avgCred * 0.7 + joined.length * 8), 40, 100),
    active: true,
  };
  mod.regionalCoalitions.push(coalition);
  for (const i of matchingIntel) {
    i.usedFor.push(`coalition:${coalition.id}`);
  }
  pushWorldNews(
    state,
    `[Coalition] "${coalition.name}" rallied ${joined.join(', ')} against ${params.targetThreatFactionId}.`
  );
  return { ok: true, coalition };
}

// ============================================================================
// 13. RF-262: Pre-Landing World History Generator
// ============================================================================

const HIST_FIRST_NAMES = [
  'Maren',
  'Kestrel',
  'Talin',
  'Sora',
  'Bram',
  'Nadia',
  'Orin',
  'Vesper',
  'Halen',
  'Rina',
];
const HIST_SURNAMES = [
  'Vane',
  'Korro',
  'Ashford',
  'Siltweaver',
  'Morrow',
  'Hearthstone',
  'Dusk',
  'Crest',
  'Linden',
  'Barrow',
];
const HIST_ROLES: HistoricalFigure['role'][] = [
  'founder',
  'peacekeeper',
  'raider_chieftain',
  'engineer',
  'chronicler',
];
const ORIGIN_KINDS: SettlementOriginRecord['originKind'][] = [
  'hydro_mill_commune',
  'relay_outpost',
  'salt_caravan_crossroads',
  'observatory_haven',
];

export function generatePreLandingWorldHistory(
  state: GameState,
  seed: number,
  options?: { biome?: BiomeType; regionCount?: number }
): PreLandingWorldHistory {
  const mod = ensureGeopoliticsLegacy17(state);
  const rng = mulberry32(seed);
  const biome = options?.biome ?? state.biome;
  const regionCount = clamp(Math.round(options?.regionCount ?? 3), 2, 6);
  const eraSpanYears = 45 + Math.floor(rng() * 80);

  const usedNames = new Set<string>();
  const pickName = (): string => {
    for (let attempt = 0; attempt < 25; attempt++) {
      const fn = HIST_FIRST_NAMES[Math.floor(rng() * HIST_FIRST_NAMES.length)];
      const sn = HIST_SURNAMES[Math.floor(rng() * HIST_SURNAMES.length)];
      const full = `${fn} ${sn}`;
      if (!usedNames.has(full)) {
        usedNames.add(full);
        return full;
      }
    }
    return `Elder_${usedNames.size + 1}`;
  };

  const figures: HistoricalFigure[] = [];
  for (let i = 0; i < regionCount + 1; i++) {
    const name = pickName();
    const role = HIST_ROLES[i % HIST_ROLES.length];
    const eraYear = -eraSpanYears + Math.floor(rng() * (eraSpanYears - 5));
    figures.push({
      id: `hfig_${seed}_${i + 1}`,
      name,
      eraYear,
      role,
      factionOrigin: i % 2 === 0 ? 'Old Valley League' : 'Highland Guilds',
      deed:
        role === 'founder'
          ? `Chartered the first ${biome} river-stone hearth.`
          : role === 'engineer'
            ? 'Built the floodgate aqueducts still visible in ruins.'
            : role === 'raider_chieftain'
              ? 'Taxed the salt roads until ousted by local watch.'
              : role === 'peacekeeper'
                ? 'Signed the Three-Lantern Truce.'
                : 'Preserved regional census tablets in stone vaults.',
      legacyEffect:
        role === 'raider_chieftain'
          ? 'Fortified roadblocks and wary caravans.'
          : 'Trusted boundary markers and salvageable masonry.',
    });
  }

  const conflicts: PastConflictRecord[] = [];
  for (let i = 0; i < regionCount; i++) {
    const fA = figures[i % figures.length];
    const fB = figures[(i + 1) % figures.length];
    const eraYear = Math.max(fA.eraYear, fB.eraYear) + 4;
    const unresolvedTension = Math.floor(25 + rng() * 65);
    conflicts.push({
      id: `hconf_${seed}_${i + 1}`,
      name: `Dispute of the ${['Sluice', 'Ridge', 'Granary', 'Lantern', 'Ford', 'Cistern'][i % 6]}`,
      eraYear,
      belligerents: [fA.name, fB.name],
      outcome:
        unresolvedTension > 55
          ? 'Stalemate leaving fractured toll borders.'
          : 'Negotiated partition with shared pasture rights.',
      scarOnSite:
        biome === 'tundra'
          ? 'Burnt timber watch-cairns along frozen pass.'
          : biome === 'desert'
            ? 'Shattered cistern arches along caravan basin.'
            : 'Half-sunken mill wheels and terraced dykes.',
      unresolvedTension,
    });
  }

  const settlementOrigins: SettlementOriginRecord[] = [];
  for (let i = 0; i < regionCount; i++) {
    const founder = figures[i % figures.length];
    const conflict = conflicts[i % conflicts.length];
    const originKind = ORIGIN_KINDS[Math.floor(rng() * ORIGIN_KINDS.length)];
    const siteId = `site_hist_${i + 1}`;
    const siteName = `${HIST_SURNAMES[(i + Math.floor(rng() * 5)) % HIST_SURNAMES.length]} Crossing`;
    settlementOrigins.push({
      siteId,
      siteName,
      foundedYear: founder.eraYear,
      originKind,
      founderId: founder.id,
      conflictId: conflict.id,
      currentConditionExplanation: `Founded by ${founder.name} as a ${originKind.replace(/_/g, ' ')}; shaped by "${conflict.name}" (${conflict.scarOnSite}).`,
    });
  }

  const history: PreLandingWorldHistory = {
    seed,
    biome,
    eraSpanYears,
    figures,
    conflicts,
    settlementOrigins,
    regionalStateSummary: `${eraSpanYears}-year ${biome} history with ${figures.length} named figures, ${conflicts.length} past conflicts, and ${settlementOrigins.length} explained settlement sites.`,
  };

  mod.preLandingHistory = history;
  return history;
}

// ============================================================================
// 14. RF-267: Seasonal Lodging Guests (Pay, Assist, Return as Partner/Rival)
// ============================================================================

export function admitLodgingGuest(
  state: GameState,
  params: {
    name: string;
    originFactionId: FactionId;
    skill: SkillKey;
    skillLevel: number;
    dailyBedFeeSilver: number;
    dailyMealFeeSilver: number;
    seasonLengthDays?: number;
    availableGuestBeds: number;
  }
): { ok: boolean; reason?: string; guest?: LodgingGuest } {
  const mod = ensureGeopoliticsLegacy17(state);
  if (!params.name.trim()) return { ok: false, reason: 'invalid_guest_name' };
  if (params.dailyBedFeeSilver < 0 || params.dailyMealFeeSilver < 0) {
    return { ok: false, reason: 'negative_lodging_fee' };
  }
  const activeCount = mod.lodgingGuests.filter((g) => g.status === 'staying').length;
  if (activeCount >= Math.max(0, Math.floor(params.availableGuestBeds))) {
    return { ok: false, reason: 'no_available_guest_beds' };
  }

  const guest: LodgingGuest = {
    id: nextId(mod, 'guest'),
    name: params.name.trim(),
    originFactionId: params.originFactionId,
    skill: params.skill,
    skillLevel: clamp(Math.round(params.skillLevel), 1, 20),
    arrivedWorldDay: getWorldDay(state),
    seasonLengthDays: clamp(Math.round(params.seasonLengthDays ?? 12), 3, 30),
    daysStayed: 0,
    dailyBedFeeSilver: round2(params.dailyBedFeeSilver),
    dailyMealFeeSilver: round2(params.dailyMealFeeSilver),
    mealsConsumed: 0,
    silverPaid: 0,
    workHoursContributed: 0,
    hospitalityScore: 65,
    status: 'staying',
  };
  mod.lodgingGuests.push(guest);
  if (mod.lodgingGuests.length > 5) {
    const staying = mod.lodgingGuests.filter((g) => g.status === 'staying');
    const past = mod.lodgingGuests.filter((g) => g.status !== 'staying').slice(-3);
    mod.lodgingGuests = [...staying, ...past];
  }
  return { ok: true, guest };
}

export function stepLodgingGuestsDay(
  state: GameState,
  options?: { mealsProvidedPerGuest?: number; bedComfortScore?: number }
): { silverEarned: number; workHoursGained: number; departedIds: string[] } {
  const mod = ensureGeopoliticsLegacy17(state);
  const mealsTarget = Math.max(0, Math.round(options?.mealsProvidedPerGuest ?? 2));
  const bedComfort = clamp(Math.round(options?.bedComfortScore ?? 70), 0, 100);
  const today = getWorldDay(state);

  let silverEarned = 0;
  let workHoursGained = 0;
  const departedIds: string[] = [];

  for (const guest of mod.lodgingGuests) {
    if (guest.status !== 'staying') continue;

    guest.daysStayed += 1;

    // Meals check
    const fedMeals = Math.min(mealsTarget, state.resources.meal ?? 0);
    if (fedMeals > 0) {
      state.resources.meal -= fedMeals;
      guest.mealsConsumed += fedMeals;
    }

    // Payment: pays bed fee always + meal fee proportionally if fed
    const mealPayment =
      mealsTarget > 0 ? Math.round((guest.dailyMealFeeSilver * fedMeals) / mealsTarget) : 0;
    const dayFee = Math.round(guest.dailyBedFeeSilver) + mealPayment;
    guest.silverPaid += dayFee;
    state.resources.silver = (state.resources.silver ?? 0) + dayFee;
    silverEarned += dayFee;

    // Seasonal labor assistance (scales with skill & whether fed)
    const hours = fedMeals > 0 ? Math.round(4 + guest.skillLevel * 0.4) : 1;
    guest.workHoursContributed += hours;
    workHoursGained += hours;

    // Hospitality tracking
    if (fedMeals < Math.max(1, mealsTarget)) {
      guest.hospitalityScore = clamp(guest.hospitalityScore - 14, 0, 100);
    } else if (bedComfort >= 65) {
      guest.hospitalityScore = clamp(guest.hospitalityScore + 3, 0, 100);
    } else if (bedComfort < 35) {
      guest.hospitalityScore = clamp(guest.hospitalityScore - 8, 0, 100);
    }

    if (guest.daysStayed >= guest.seasonLengthDays) {
      guest.departedWorldDay = today;
      guest.status = guest.hospitalityScore >= 55 ? 'departed_amicable' : 'departed_soured';
      departedIds.push(guest.id);
    }
  }

  return { silverEarned, workHoursGained, departedIds };
}

export function triggerGuestReturn(
  state: GameState,
  guestId: string,
  choice: 'partner' | 'recruit' = 'partner'
): { ok: boolean; reason?: string; status?: LodgingGuestStatus; goodwillDelta?: number } {
  const mod = ensureGeopoliticsLegacy17(state);
  const guest = mod.lodgingGuests.find((g) => g.id === guestId);
  if (!guest) return { ok: false, reason: 'guest_not_found' };
  if (guest.status === 'staying') return { ok: false, reason: 'guest_still_staying' };
  if (
    guest.status === 'returned_partner' ||
    guest.status === 'returned_rival' ||
    guest.status === 'joined_colony'
  ) {
    return { ok: false, reason: 'guest_already_returned' };
  }

  if (guest.status === 'departed_soured') {
    guest.status = 'returned_rival';
    guest.returnOutcomeNote = `${guest.name} returned as a regional rival citing poor lodging hospitality (${guest.hospitalityScore}).`;
    adjustFactionGoodwill(state, guest.originFactionId, -12);
    return { ok: true, status: guest.status, goodwillDelta: -12 };
  }

  if (choice === 'recruit') {
    guest.status = 'joined_colony';
    guest.returnOutcomeNote = `${guest.name} returned to settle permanently after a welcoming season.`;
    adjustFactionGoodwill(state, guest.originFactionId, 6);
    return { ok: true, status: guest.status, goodwillDelta: 6 };
  }

  guest.status = 'returned_partner';
  guest.returnOutcomeNote = `${guest.name} returned as a trusted trade partner bringing preferred rates.`;
  adjustFactionGoodwill(state, guest.originFactionId, 10);
  return { ok: true, status: guest.status, goodwillDelta: 10 };
}

// ============================================================================
// 15. RF-271: Leadership Turnover & Crime Crackdowns on Regional Corridors
// ============================================================================

export function registerRegionalCorridor(
  state: GameState,
  input: {
    corridorId: string;
    name: string;
    controllingFactionId: FactionId;
    safetyScore?: number;
    crimeIndex?: number;
    priceIndexMultiplier?: number;
  }
): RegionalCorridorState | null {
  const mod = ensureGeopoliticsLegacy17(state);
  if (!input.corridorId.trim() || !input.name.trim()) return null;
  if (mod.corridors.some((c) => c.corridorId === input.corridorId)) return null;

  const corridor: RegionalCorridorState = {
    corridorId: input.corridorId.trim(),
    name: input.name.trim(),
    controllingFactionId: input.controllingFactionId,
    safetyScore: clamp(Math.round(input.safetyScore ?? 65), 0, 100),
    crimeIndex: clamp(Math.round(input.crimeIndex ?? 30), 0, 100),
    priceIndexMultiplier: round2(clamp(input.priceIndexMultiplier ?? 1.0, 0.7, 2.5)),
    recentUpheavals: [],
  };
  mod.corridors.push(corridor);
  return corridor;
}

export function applyLeadershipTurnover(
  state: GameState,
  corridorId: string,
  params: {
    newControllerFactionId: FactionId;
    transitionKind: 'peaceful_succession' | 'violent_coup';
    newLeaderName: string;
  }
): RegionalCorridorState | null {
  const mod = ensureGeopoliticsLegacy17(state);
  const corridor = mod.corridors.find((c) => c.corridorId === corridorId);
  if (!corridor) return null;

  const prevController = corridor.controllingFactionId;
  corridor.controllingFactionId = params.newControllerFactionId;

  if (params.transitionKind === 'violent_coup') {
    corridor.safetyScore = clamp(corridor.safetyScore - 28, 5, 100);
    corridor.crimeIndex = clamp(corridor.crimeIndex + 25, 0, 100);
    corridor.priceIndexMultiplier = round2(
      clamp(corridor.priceIndexMultiplier + 0.32, 0.7, 2.5)
    );
  } else {
    corridor.safetyScore = clamp(corridor.safetyScore - 4, 5, 100);
    corridor.crimeIndex = clamp(corridor.crimeIndex + 2, 0, 100);
    corridor.priceIndexMultiplier = round2(
      clamp(corridor.priceIndexMultiplier + 0.05, 0.7, 2.5)
    );
  }

  const summary = `${params.transitionKind} under ${params.newLeaderName}: control shifted ${prevController} -> ${params.newControllerFactionId}.`;
  corridor.recentUpheavals.push({
    worldDay: getWorldDay(state),
    kind: 'leadership_turnover',
    summary,
  });
  if (corridor.recentUpheavals.length > 6) {
    corridor.recentUpheavals.splice(0, corridor.recentUpheavals.length - 6);
  }
  pushWorldNews(state, `[Corridor] ${corridor.name}: ${summary}`);
  return corridor;
}

export function executeCrimeCrackdown(
  state: GameState,
  corridorId: string,
  params: {
    intensity: 'targeted_patrol' | 'martial_sweep';
    enforcingFactionId: FactionId;
  }
): RegionalCorridorState | null {
  const mod = ensureGeopoliticsLegacy17(state);
  const corridor = mod.corridors.find((c) => c.corridorId === corridorId);
  if (!corridor) return null;

  const wasCrimeDominant = corridor.crimeIndex >= 65;
  if (params.intensity === 'martial_sweep') {
    corridor.crimeIndex = clamp(corridor.crimeIndex - 38, 0, 100);
    corridor.safetyScore = clamp(corridor.safetyScore + 26, 0, 100);
    // Lowers bandit premium overall, but martial checkpoints keep a small surcharge vs targeted patrol
    corridor.priceIndexMultiplier = round2(
      clamp(corridor.priceIndexMultiplier - 0.14, 0.75, 2.5)
    );
    if (wasCrimeDominant) {
      corridor.controllingFactionId = params.enforcingFactionId;
    }
  } else {
    corridor.crimeIndex = clamp(corridor.crimeIndex - 22, 0, 100);
    corridor.safetyScore = clamp(corridor.safetyScore + 16, 0, 100);
    corridor.priceIndexMultiplier = round2(
      clamp(corridor.priceIndexMultiplier - 0.18, 0.75, 2.5)
    );
  }

  const summary = `${params.intensity} by ${params.enforcingFactionId} raised safety to ${corridor.safetyScore} and trimmed prices to ${corridor.priceIndexMultiplier}x.`;
  corridor.recentUpheavals.push({
    worldDay: getWorldDay(state),
    kind: wasCrimeDominant && params.intensity === 'martial_sweep' ? 'district_takeover' : 'crime_crackdown',
    summary,
  });
  if (corridor.recentUpheavals.length > 6) {
    corridor.recentUpheavals.splice(0, corridor.recentUpheavals.length - 6);
  }
  return corridor;
}

// ============================================================================
// 16. RF-277: Administrative Overhead, Law Upkeep & Diplomatic Expansion Cap
// ============================================================================

export function evaluateExpansionOverhead(
  state: GameState,
  input: TerritoryGovernanceInput
): ExpansionFrictionReport {
  const districts = Math.max(1, Math.floor(input.controlledDistricts));
  const garrison = Math.max(0, Math.floor(input.garrisonStrength));
  const annexations = Math.max(0, Math.floor(input.activeAnnexations));
  const neighbors = Math.max(0, Math.floor(input.neighborFactionCount));

  // Superlinear administrative overhead past 2 districts caps runaway expansion naturally
  const extraDistricts = Math.max(0, districts - 2);
  const adminOverheadSilverPerDay = Math.round(
    districts * 8 + extraDistricts * extraDistricts * 14
  );
  const lawEnforcementUpkeepSilverPerDay = Math.round(districts * 6 + garrison * 4);
  const foodUpkeepMealsPerDay = Math.round(garrison * 1.5 + districts * 1);

  // Diplomatic friction climbs with aggressive annexations, big garrisons, and low goodwill
  const hostilityAmplifier = input.averageNeighborGoodwill < 0 ? 1.45 : 1.0;
  const diplomaticFrictionPerDay = round2(
    (extraDistricts * 1.6 + annexations * 4.5 + garrison * 0.45) *
      Math.max(1, neighbors * 0.5) *
      hostilityAmplifier
  );

  const silverStock = state.resources.silver ?? 0;
  const totalDailySilver = adminOverheadSilverPerDay + lawEnforcementUpkeepSilverPerDay;
  const treasuryStrain =
    totalDailySilver > 0 ? clamp((totalDailySilver * 5) / Math.max(25, silverStock), 0, 2) : 0;

  const overextensionIndex = clamp(
    Math.round(
      extraDistricts * 14 +
        annexations * 15 +
        diplomaticFrictionPerDay * 1.8 +
        treasuryStrain * 18
    ),
    0,
    100
  );

  const expansionCapped =
    overextensionIndex >= 75 || totalDailySilver > silverStock || (state.resources.meal ?? 0) < foodUpkeepMealsPerDay;

  const sustainabilityStatus: ExpansionFrictionReport['sustainabilityStatus'] =
    overextensionIndex >= 75
      ? 'overextended'
      : overextensionIndex >= 40
        ? 'strained'
        : 'balanced';

  const breakdown = [
    `Admin overhead: ${adminOverheadSilverPerDay} silver/day across ${districts} districts.`,
    `Law enforcement upkeep: ${lawEnforcementUpkeepSilverPerDay} silver/day & ${foodUpkeepMealsPerDay} meals/day for garrison ${garrison}.`,
    `Diplomatic friction: ${diplomaticFrictionPerDay}/day across ${neighbors} neighbors.`,
  ];

  const report: ExpansionFrictionReport = {
    controlledDistricts: districts,
    adminOverheadSilverPerDay,
    lawEnforcementUpkeepSilverPerDay,
    foodUpkeepMealsPerDay,
    diplomaticFrictionPerDay,
    overextensionIndex,
    expansionCapped,
    sustainabilityStatus,
    breakdown,
  };

  ensureGeopoliticsLegacy17(state).lastGovernanceReport = report;
  return report;
}

export function applyGovernanceUpkeepTick(
  state: GameState,
  input: TerritoryGovernanceInput
): { ok: boolean; covered: boolean; report: ExpansionFrictionReport; annexationBlocked: boolean } {
  const mod = ensureGeopoliticsLegacy17(state);
  const report = evaluateExpansionOverhead(state, input);
  const totalSilver =
    report.adminOverheadSilverPerDay + report.lawEnforcementUpkeepSilverPerDay;
  const covered =
    (state.resources.silver ?? 0) >= totalSilver &&
    (state.resources.meal ?? 0) >= report.foodUpkeepMealsPerDay;

  if (covered) {
    state.resources.silver -= totalSilver;
    state.resources.meal -= report.foodUpkeepMealsPerDay;
    mod.governanceDeficitStreak = 0;
  } else {
    state.resources.silver = Math.max(0, (state.resources.silver ?? 0) - totalSilver);
    state.resources.meal = Math.max(0, (state.resources.meal ?? 0) - report.foodUpkeepMealsPerDay);
    mod.governanceDeficitStreak += 1;
  }

  // Apply diplomatic friction to non-pirate neighbor factions
  if (report.diplomaticFrictionPerDay >= 4 && state.factions) {
    const penalty = -Math.min(8, Math.round(report.diplomaticFrictionPerDay * 0.5));
    for (const f of state.factions) {
      if (f.kind === 'outlander' || f.kind === 'guild' || f.kind === 'echo_colony') {
        f.goodwill = clamp(f.goodwill + penalty, -100, 100);
      }
    }
  }

  return {
    ok: true,
    covered,
    report,
    annexationBlocked: report.expansionCapped || !covered,
  };
}

// ============================================================================
// 17. RF-306: Cross-Campaign Veteran/Descendant Return (Anti-Clone / Anti-Dupe)
// ============================================================================

export function registerCrossCampaignLineage(
  state: GameState,
  person: CrossCampaignPersonIdentity,
  heirlooms: HeirloomAssetRecord[] = [],
  obligations: LineageObligationRecord[] = []
): { ok: boolean; reason?: string } {
  const mod = ensureGeopoliticsLegacy17(state);
  const reg = mod.lineageRegistry;

  if (!person.canonicalPersonId.trim() || !person.fullName.trim()) {
    return { ok: false, reason: 'invalid_person_identity' };
  }
  if (reg.persons.some((p) => p.canonicalPersonId === person.canonicalPersonId)) {
    return { ok: false, reason: 'duplicate_canonical_person_id' };
  }
  for (const h of heirlooms) {
    if (reg.heirlooms.some((x) => x.assetId === h.assetId)) {
      return { ok: false, reason: `duplicate_heirloom_id:${h.assetId}` };
    }
  }
  for (const o of obligations) {
    if (reg.obligations.some((x) => x.obligationId === o.obligationId)) {
      return { ok: false, reason: `duplicate_obligation_id:${o.obligationId}` };
    }
  }

  reg.persons.push({
    ...person,
    carriedHeirloomIds: [...person.carriedHeirloomIds],
    obligationIds: [...person.obligationIds],
  });
  for (const h of heirlooms) {
    reg.heirlooms.push({
      ...h,
      transferHistory: [...h.transferHistory],
    });
  }
  for (const o of obligations) {
    reg.obligations.push({ ...o });
  }
  return { ok: true };
}

export function importVeteranOrDescendant(
  state: GameState,
  params: {
    canonicalPersonId: string;
    mode: 'veteran_return' | 'descendant_arrival';
    targetColonyId: string;
    descendantName?: string;
    descendantBirthWorldDay?: number;
    requestedHeirloomIds?: string[];
    requestedObligationIds?: string[];
  }
): LineageImportResult {
  const mod = ensureGeopoliticsLegacy17(state);
  const reg = mod.lineageRegistry;
  const today = getWorldDay(state);

  const source = reg.persons.find((p) => p.canonicalPersonId === params.canonicalPersonId);
  if (!source) {
    return {
      ok: false,
      reason: 'canonical_person_not_found',
      transferredHeirloomIds: [],
      transferredObligationIds: [],
    };
  }

  // Validate requested heirlooms BEFORE mutating anything (atomic transfer, zero duplication)
  const reqHeirlooms = Array.from(new Set(params.requestedHeirloomIds ?? []));
  const heirloomRecords: HeirloomAssetRecord[] = [];
  for (const assetId of reqHeirlooms) {
    const asset = reg.heirlooms.find((h) => h.assetId === assetId);
    if (!asset) {
      return {
        ok: false,
        reason: `heirloom_not_found:${assetId}`,
        transferredHeirloomIds: [],
        transferredObligationIds: [],
      };
    }
    if (asset.currentColonyId === params.targetColonyId) {
      return {
        ok: false,
        reason: `heirloom_already_in_target_colony:${assetId}`,
        transferredHeirloomIds: [],
        transferredObligationIds: [],
      };
    }
    if (asset.ownerCanonicalPersonId !== source.canonicalPersonId) {
      return {
        ok: false,
        reason: `heirloom_owned_by_another_person:${assetId}`,
        transferredHeirloomIds: [],
        transferredObligationIds: [],
      };
    }
    heirloomRecords.push(asset);
  }

  // Validate requested obligations BEFORE mutating (never resurrect settled or duplicate active debts)
  const reqObligations = Array.from(new Set(params.requestedObligationIds ?? []));
  const obligationRecords: LineageObligationRecord[] = [];
  for (const obId of reqObligations) {
    const ob = reg.obligations.find((o) => o.obligationId === obId);
    if (!ob) {
      return {
        ok: false,
        reason: `obligation_not_found:${obId}`,
        transferredHeirloomIds: [],
        transferredObligationIds: [],
      };
    }
    if (ob.settled) {
      return {
        ok: false,
        reason: `obligation_already_settled:${obId}`,
        transferredHeirloomIds: [],
        transferredObligationIds: [],
      };
    }
    if (ob.activeColonyId === params.targetColonyId) {
      return {
        ok: false,
        reason: `obligation_already_active_in_colony:${obId}`,
        transferredHeirloomIds: [],
        transferredObligationIds: [],
      };
    }
    obligationRecords.push(ob);
  }

  if (params.mode === 'veteran_return') {
    // STRICT anti-cloning guards
    if (source.status === 'deceased') {
      return {
        ok: false,
        reason: 'cannot_clone_deceased_veteran',
        transferredHeirloomIds: [],
        transferredObligationIds: [],
      };
    }
    if (source.status === 'active_in_colony') {
      return {
        ok: false,
        reason: 'veteran_already_active_elsewhere_or_here',
        transferredHeirloomIds: [],
        transferredObligationIds: [],
      };
    }

    source.status = 'active_in_colony';
    source.currentColonyId = params.targetColonyId;

    for (const h of heirloomRecords) {
      const prev = h.currentColonyId;
      h.currentColonyId = params.targetColonyId;
      h.transferHistory.push({
        fromColonyId: prev,
        toColonyId: params.targetColonyId,
        worldDay: today,
      });
    }
    for (const ob of obligationRecords) {
      ob.activeColonyId = params.targetColonyId;
    }

    return {
      ok: true,
      importedPersonId: source.canonicalPersonId,
      transferredHeirloomIds: heirloomRecords.map((h) => h.assetId),
      transferredObligationIds: obligationRecords.map((o) => o.obligationId),
    };
  }

  // Descendant arrival mode: enforce historical timeline plausibility
  const descName = params.descendantName?.trim();
  if (!descName) {
    return {
      ok: false,
      reason: 'descendant_name_required',
      transferredHeirloomIds: [],
      transferredObligationIds: [],
    };
  }
  const birthDay = params.descendantBirthWorldDay ?? today - 18 * 60;
  // Parent must be at least 16 years (960 days at 60 days/year) older than descendant,
  // and descendant cannot be born in the future.
  if (birthDay < source.birthWorldDay + 960 || birthDay > today) {
    return {
      ok: false,
      reason: 'historical_timeline_paradox',
      transferredHeirloomIds: [],
      transferredObligationIds: [],
    };
  }

  const descId = nextId(mod, 'desc');
  const descendant: CrossCampaignPersonIdentity = {
    canonicalPersonId: descId,
    fullName: descName,
    generation: source.generation + 1,
    lineageParentId: source.canonicalPersonId,
    originColonyId: source.currentColonyId ?? source.originColonyId,
    birthWorldDay: birthDay,
    status: 'active_in_colony',
    currentColonyId: params.targetColonyId,
    carriedHeirloomIds: heirloomRecords.map((h) => h.assetId),
    obligationIds: obligationRecords.map((o) => o.obligationId),
  };
  reg.persons.push(descendant);

  // Atomically move heirloom ownership from parent to descendant (no cloning!)
  for (const h of heirloomRecords) {
    const prev = h.currentColonyId;
    h.ownerCanonicalPersonId = descId;
    h.currentColonyId = params.targetColonyId;
    h.transferHistory.push({
      fromColonyId: prev,
      toColonyId: params.targetColonyId,
      worldDay: today,
    });
    source.carriedHeirloomIds = source.carriedHeirloomIds.filter((id) => id !== h.assetId);
  }
  for (const ob of obligationRecords) {
    ob.debtorCanonicalPersonId = descId;
    ob.activeColonyId = params.targetColonyId;
    source.obligationIds = source.obligationIds.filter((id) => id !== ob.obligationId);
  }

  return {
    ok: true,
    importedPersonId: descId,
    transferredHeirloomIds: heirloomRecords.map((h) => h.assetId),
    transferredObligationIds: obligationRecords.map((o) => o.obligationId),
  };
}

// ============================================================================
// 18. RF-311: Compound Context Outcome Resolver (Traceable Multi-System Divergence)
// ============================================================================

export function resolveCompoundActionOutcome(
  state: GameState,
  input: CompoundContextInput
): CompoundOutcomeResult {
  const mod = ensureGeopoliticsLegacy17(state);
  const baseScore = 62;
  const factors: CompoundCauseFactor[] = [];

  // 1. Weather impact
  let weatherImpact = 0;
  let weatherExp = 'Clear sky supports steady work.';
  if (input.weather === 'cold_snap') {
    weatherImpact = -22;
    weatherExp = 'Biting cold snap drains stamina and slows fine work.';
  } else if (input.weather === 'heatwave') {
    weatherImpact = -18;
    weatherExp = 'Severe heatwave risks exhaustion outdoors.';
  } else if (input.weather === 'rain') {
    weatherImpact = -8;
    weatherExp = 'Slick rain reduces footing and visibility.';
  } else if (input.weather === 'eclipse') {
    weatherImpact = -10;
    weatherExp = 'Eclipse gloom unsettles field crews.';
  } else if (input.weather === 'solar_flare') {
    weatherImpact = -12;
    weatherExp = 'Solar flare disrupts relays and field coordination.';
  }
  factors.push({ domain: 'weather', impact: weatherImpact, explanation: weatherExp });

  // 2. Apparel insulation (counteracts harsh weather or causes heat burden)
  const insulation = clamp(Math.round(input.apparelInsulation), 0, 100);
  let apparelImpact = 0;
  let apparelExp = 'Standard garments fit conditions.';
  if (input.weather === 'cold_snap') {
    apparelImpact = insulation >= 70 ? 16 : insulation >= 40 ? 4 : -14;
    apparelExp =
      insulation >= 70
        ? 'Heavy insulated coat offsets cold snap.'
        : 'Light garments expose worker to hypothermia.';
  } else if (input.weather === 'heatwave') {
    apparelImpact = insulation <= 35 ? 10 : insulation >= 75 ? -12 : 0;
    apparelExp =
      insulation <= 35
        ? 'Breathable light clothing mitigates heatstroke.'
        : 'Heavy coat causes overheating in heatwave.';
  } else {
    apparelImpact = insulation >= 45 ? 4 : -2;
  }
  factors.push({ domain: 'apparel', impact: apparelImpact, explanation: apparelExp });

  // 3. Dependents pressure (caring for youths/wounded splits attention)
  const deps = Math.max(0, Math.floor(input.dependentCount));
  const depImpact = deps === 0 ? 4 : -Math.min(20, deps * 7);
  factors.push({
    domain: 'dependents',
    impact: depImpact,
    explanation:
      deps === 0
        ? 'No dependents requiring immediate care during shift.'
        : `${deps} dependent(s) divide focus and limit risk tolerance.`,
  });

  // 4. Active crisis/world event pressure
  const eventImpact =
    input.activeEventSeverity === 'major'
      ? -16
      : input.activeEventSeverity === 'minor'
        ? -7
        : 3;
  factors.push({
    domain: 'event',
    impact: eventImpact,
    explanation:
      input.activeEventSeverity === 'none'
        ? 'Calm camp schedule with no competing incident.'
        : `Ongoing ${input.activeEventSeverity} event strains camp cadence.`,
  });

  // 5. Relationship / ally solidarity
  const rel = clamp(Math.round(input.allyRelationshipScore), -100, 100);
  const relImpact = Math.round(rel * 0.16);
  factors.push({
    domain: 'relationship',
    impact: relImpact,
    explanation:
      rel >= 30
        ? 'Trusted ally solidarity boosts coordination and morale.'
        : rel <= -30
          ? 'Strained personal rivalry undermines teamwork.'
          : 'Neutral working rapport.',
  });

  const rawTotal = baseScore + factors.reduce((s, f) => s + f.impact, 0);
  const successScore = clamp(Math.round(rawTotal), 0, 100);

  const outcomeTier: CompoundOutcomeResult['outcomeTier'] =
    successScore >= 80
      ? 'triumph'
      : successScore >= 58
        ? 'success'
        : successScore >= 38
          ? 'strained_success'
          : 'setback';

  const fatigueDelta =
    outcomeTier === 'triumph'
      ? -8
      : outcomeTier === 'success'
        ? -14
        : outcomeTier === 'strained_success'
          ? -24
          : -34;

  const moodDelta =
    outcomeTier === 'triumph'
      ? 10
      : outcomeTier === 'success'
        ? 4
        : outcomeTier === 'strained_success'
          ? -5
          : -14;

  const traceSummary = `${input.actionKind} => ${outcomeTier} (${successScore}/100): ${factors
    .map((f) => `${f.domain}:${f.impact >= 0 ? '+' : ''}${f.impact}`)
    .join(', ')}`;

  const result: CompoundOutcomeResult = {
    id: nextId(mod, 'cmp'),
    worldDay: getWorldDay(state),
    actionKind: input.actionKind,
    actorPawnId: input.actorPawnId,
    baseScore,
    successScore,
    outcomeTier,
    fatigueDelta,
    moodDelta,
    causalFactors: factors,
    traceSummary,
  };
  mod.compoundOutcomeTraces.push(result);
  return result;
}

// ============================================================================
// 19. RF-312: Controlled Campaign-Legacy Modifiers (Zero Free Starting Goods)
// ============================================================================

const LEGACY_MODIFIER_CATALOG: Record<
  LegacyModifierId,
  {
    hazardIntensityDelta: number;
    diplomacyStartDelta: number;
    narrativeHook: string;
  }
> = {
  winter_oath_memory: {
    hazardIntensityDelta: 0.12,
    diplomacyStartDelta: 8,
    narrativeHook: 'Harsher first winter echoes the Oath of the Frost, yet neighbors remember your word.',
  },
  broken_truce_shadow: {
    hazardIntensityDelta: 0.15,
    diplomacyStartDelta: -12,
    narrativeHook: 'Frontier factions start guarded due to a prior broken truce, creating steeper diplomacy.',
  },
  guild_charter_reputation: {
    hazardIntensityDelta: 0.05,
    diplomacyStartDelta: 10,
    narrativeHook: 'Guild chroniclers note past craftsmanship; higher contract standards, zero free supplies.',
  },
  river_flood_chronicle: {
    hazardIntensityDelta: 0.18,
    diplomacyStartDelta: 4,
    narrativeHook: 'Watershed markers warn of seasonal surges while upstream elders recognize old surveys.',
  },
};

export function deriveLegacyModifiersFromArchive(
  state: GameState,
  archiveRecords: Array<{
    colonyName: string;
    memoryTag: LegacyModifierId;
    summary: string;
  }>
): CampaignLegacyChoice[] {
  const mod = ensureGeopoliticsLegacy17(state);
  const seen = new Set<LegacyModifierId>();
  const choices: CampaignLegacyChoice[] = [];

  for (const rec of archiveRecords) {
    if (seen.has(rec.memoryTag)) continue;
    const spec = LEGACY_MODIFIER_CATALOG[rec.memoryTag];
    if (!spec) continue;
    seen.add(rec.memoryTag);
    choices.push({
      modifierId: rec.memoryTag,
      sourceColonyName: rec.colonyName.trim() || 'Prior Settlement',
      sourceMemoryTitle: rec.summary.trim() || rec.memoryTag,
      optInEnabled: false,
      challengeEffects: {
        hazardIntensityDelta: clamp(spec.hazardIntensityDelta, -0.15, 0.25),
        diplomacyStartDelta: clamp(spec.diplomacyStartDelta, -15, 15),
        narrativeHook: spec.narrativeHook,
      },
      freeStartingGoodsGranted: 0,
      preservesInitialChoices: true,
    });
  }

  mod.availableLegacyModifiers = choices;
  return choices;
}

export function applySelectedLegacyModifiers(
  state: GameState,
  selectedModifierIds: LegacyModifierId[],
  playerOptIn: boolean
): {
  ok: boolean;
  appliedCount: number;
  totalHazardDelta: number;
  totalDiplomacyDelta: number;
  freeGoodsGranted: 0;
  initialChoicesPreserved: true;
} {
  const mod = ensureGeopoliticsLegacy17(state);

  // Strict invariant: NEVER mutate starting goods/resources
  if (!playerOptIn || selectedModifierIds.length === 0) {
    mod.activeLegacyModifiers = [];
    for (const c of mod.availableLegacyModifiers) c.optInEnabled = false;
    return {
      ok: true,
      appliedCount: 0,
      totalHazardDelta: 0,
      totalDiplomacyDelta: 0,
      freeGoodsGranted: 0,
      initialChoicesPreserved: true,
    };
  }

  const chosenSet = new Set(selectedModifierIds);
  const applied: CampaignLegacyChoice[] = [];
  for (const choice of mod.availableLegacyModifiers) {
    if (chosenSet.has(choice.modifierId)) {
      choice.optInEnabled = true;
      applied.push({
        ...choice,
        freeStartingGoodsGranted: 0,
        preservesInitialChoices: true,
      });
    } else {
      choice.optInEnabled = false;
    }
  }

  mod.activeLegacyModifiers = applied;
  const totalHazardDelta = round2(
    clamp(
      applied.reduce((s, c) => s + c.challengeEffects.hazardIntensityDelta, 0),
      -0.2,
      0.35
    )
  );
  const totalDiplomacyDelta = clamp(
    applied.reduce((s, c) => s + c.challengeEffects.diplomacyStartDelta, 0),
    -20,
    20
  );

  // Apply bounded diplomacy shift to outlander/guild factions only; zero free goods!
  if (totalDiplomacyDelta !== 0 && state.factions) {
    for (const f of state.factions) {
      if (f.kind === 'outlander' || f.kind === 'guild') {
        f.goodwill = clamp(f.goodwill + totalDiplomacyDelta, -100, 100);
      }
    }
  }

  return {
    ok: true,
    appliedCount: applied.length,
    totalHazardDelta,
    totalDiplomacyDelta,
    freeGoodsGranted: 0,
    initialChoicesPreserved: true,
  };
}

// ============================================================================
// 20. RF-317: RimFront Original Identity Emphasis Profile
// ============================================================================

export function selectIdentityEmphasisProfile(
  state: GameState,
  profile: IdentityEmphasisProfileId
): IdentityEmphasisState {
  const mod = ensureGeopoliticsLegacy17(state);
  const today = getWorldDay(state);

  let emphasis: IdentityEmphasisState;
  if (profile === 'multi_gen_artisans') {
    emphasis = {
      activeProfile: 'multi_gen_artisans',
      selectedWorldDay: today,
      worldFocusWeights: {
        craftMastery: 0.6,
        interCityDiplomacy: 0.2,
        householdContinuity: 0.2,
      },
      objectives: [
        {
          id: 'obj_artisan_heirlooms',
          label: 'Forge signed masterwork heirlooms passed to next generation',
          metricKey: 'masterworkHeirlooms',
          targetValue: 3,
          currentValue: 0,
          completed: false,
          replayHook: 'Signed heirlooms reappear in descendant caravans in future campaigns.',
        },
        {
          id: 'obj_artisan_apprentices',
          label: 'Graduate apprentice-to-master workshop lineages',
          metricKey: 'apprenticeLineages',
          targetValue: 2,
          currentValue: 0,
          completed: false,
          replayHook: 'Guild halls remember your signature craft school.',
        },
      ],
      epilogueReplayReasons: [
        'Track signed heirlooms across generations without cloning.',
        'Found a successor workshop specializing in a rival biome craft.',
      ],
    };
  } else if (profile === 'city_network') {
    emphasis = {
      activeProfile: 'city_network',
      selectedWorldDay: today,
      worldFocusWeights: {
        craftMastery: 0.2,
        interCityDiplomacy: 0.6,
        householdContinuity: 0.2,
      },
      objectives: [
        {
          id: 'obj_city_allies',
          label: 'Establish inter-official compacts with autonomous cities',
          metricKey: 'alliedCities',
          targetValue: 2,
          currentValue: 0,
          completed: false,
          replayHook: 'Allied autonomous cities evolve policies across subsequent runs.',
        },
        {
          id: 'obj_city_corridors',
          label: 'Stabilize regional trade corridors through policing & treaties',
          metricKey: 'activeTradeCorridors',
          targetValue: 2,
          currentValue: 0,
          completed: false,
          replayHook: 'Echo townships anchor a living multi-city frontier network.',
        },
      ],
      epilogueReplayReasons: [
        'Re-enter the same world calendar to see allied cities shift policies.',
        'Test federation limits against administrative overextension.',
      ],
    };
  } else {
    emphasis = {
      activeProfile: 'frontier_family',
      selectedWorldDay: today,
      worldFocusWeights: {
        craftMastery: 0.2,
        interCityDiplomacy: 0.2,
        householdContinuity: 0.6,
      },
      objectives: [
        {
          id: 'obj_family_generations',
          label: 'Sustain multi-generational households through harsh winters',
          metricKey: 'multiGenHouseholds',
          targetValue: 2,
          currentValue: 0,
          completed: false,
          replayHook: 'Named descendants carry family memories and kinship into new valleys.',
        },
        {
          id: 'obj_family_reunions',
          label: 'Achieve cross-region family reunions and lodging returns',
          metricKey: 'familyReunions',
          targetValue: 2,
          currentValue: 0,
          completed: false,
          replayHook: 'Every settler name and fate echoes honestly in the chronicle.',
        },
      ],
      epilogueReplayReasons: [
        'Follow descendants returning years later on the shared world calendar.',
        'Compare how weather, dependents, and bonds reshape family survival.',
      ],
    };
  }

  mod.identityEmphasis = emphasis;
  return emphasis;
}

export function evaluateIdentityEmphasisProgress(
  state: GameState,
  metrics: Partial<
    Record<
      | 'masterworkHeirlooms'
      | 'apprenticeLineages'
      | 'alliedCities'
      | 'activeTradeCorridors'
      | 'multiGenHouseholds'
      | 'familyReunions',
      number
    >
  >
): {
  activeProfile: IdentityEmphasisProfileId;
  completedCount: number;
  totalObjectives: number;
  completionRatio: number;
  replayHooksUnlocked: string[];
} | null {
  const mod = ensureGeopoliticsLegacy17(state);
  const em = mod.identityEmphasis;
  if (!em) return null;

  let completedCount = 0;
  const replayHooksUnlocked: string[] = [];

  for (const obj of em.objectives) {
    const val = metrics[obj.metricKey];
    if (typeof val === 'number' && Number.isFinite(val)) {
      obj.currentValue = Math.max(obj.currentValue, Math.floor(val));
    }
    obj.completed = obj.currentValue >= obj.targetValue;
    if (obj.completed) {
      completedCount += 1;
      replayHooksUnlocked.push(obj.replayHook);
    }
  }

  return {
    activeProfile: em.activeProfile,
    completedCount,
    totalObjectives: em.objectives.length,
    completionRatio: round2(em.objectives.length > 0 ? completedCount / em.objectives.length : 0),
    replayHooksUnlocked,
  };
}

// ============================================================================
// 21. Wave 8 (W8-E): Kenshi Dynamic World States & Living Historical Figures
// ============================================================================

export type HistfigStatus = 'alive' | 'imprisoned' | 'dead' | 'allied' | 'exiled';

export type HistfigRole =
  | 'faction_leader'
  | 'raider_captain'
  | 'caravan_master'
  | 'city_warden';

export interface DynamicHistfig {
  id: string;
  name: string;
  title: string;
  role: HistfigRole;
  factionId: FactionId;
  ageYears: number;
  status: HistfigStatus;
  homeCorridorId: string;
  controlledSettlementIds: string[];
  notoriety: number; // 0..100
  deeds: string[];
  treatyPartnerFactionIds: FactionId[];
  lastSimulatedWorldDay: number;
}

export interface WorldStateFlagRecord {
  flagId: string;
  label: string;
  triggerHistfigId: string;
  triggerHistfigName: string;
  triggerStatus: HistfigStatus;
  activatedWorldDay: number;
  affectedCorridorIds: string[];
  affectedSettlementIds: string[];
  priceModifiers: Partial<Record<ResourceType, number>>; // additive delta on market multiplier
  banditryDelta: number; // negative = safer, positive = more banditry
  newControllerFactionId?: FactionId;
  active: boolean;
  summary: string;
}

export interface HistfigWorldStateFlipResult {
  ok: boolean;
  reason?: string;
  histfig?: DynamicHistfig;
  activatedFlags: WorldStateFlagRecord[];
  flippedCorridorIds: string[];
  flippedSettlementIds: string[];
  headline: string;
}

function stableHash32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Deterministically initializes named regional leaders (`histfigs`) and their
 * connected trade corridors so Kenshi-style world-state cascades work out of the box.
 */
export function ensureDynamicHistfigsAndCorridors(state: GameState): {
  histfigs: DynamicHistfig[];
  corridors: RegionalCorridorState[];
} {
  const mod = ensureGeopoliticsLegacy17(state);
  if (!Array.isArray(mod.histfigs)) mod.histfigs = [];
  if (!isPlainObject(mod.worldStateFlags)) mod.worldStateFlags = {};

  const factions = state.factions ?? [];
  const outlander = factions.find((f) => f.kind === 'outlander')?.id ?? 'outlander';
  const guild = factions.find((f) => f.kind === 'guild')?.id ?? 'guild';
  const pirate = factions.find((f) => f.kind === 'pirate')?.id ?? 'pirate';

  if (mod.corridors.length === 0) {
    registerRegionalCorridor(state, {
      corridorId: 'cor_timber_road',
      name: 'Timber Basin Road',
      controllingFactionId: outlander,
      safetyScore: 72,
      crimeIndex: 22,
      priceIndexMultiplier: 1.0,
    });
    registerRegionalCorridor(state, {
      corridorId: 'cor_iron_pass',
      name: 'Ironridge Caravan Pass',
      controllingFactionId: guild,
      safetyScore: 68,
      crimeIndex: 28,
      priceIndexMultiplier: 1.04,
    });
    registerRegionalCorridor(state, {
      corridorId: 'cor_salt_ravine',
      name: 'Bloodclaw Salt Ravine',
      controllingFactionId: pirate,
      safetyScore: 34,
      crimeIndex: 72,
      priceIndexMultiplier: 1.24,
    });
  }

  if (mod.histfigs.length === 0) {
    const seed = Math.max(1, Math.floor(state.mapSeed ?? 18001));
    const rng = mulberry32(seed ^ 0x5f3759df);
    const today = getWorldDay(state);

    const pickHistName = (fallback: string, offset: number): string => {
      const pre = mod.preLandingHistory?.figures[offset];
      if (pre?.name) return pre.name;
      const fn = HIST_FIRST_NAMES[Math.floor(rng() * HIST_FIRST_NAMES.length)];
      const sn = HIST_SURNAMES[Math.floor(rng() * HIST_SURNAMES.length)];
      return `${fn} ${sn}` || fallback;
    };

    const seedDefs: Array<{
      id: string;
      fallback: string;
      title: string;
      role: HistfigRole;
      factionId: FactionId;
      ageYears: number;
      homeCorridorId: string;
      notoriety: number;
      deed: string;
    }> = [
      {
        id: 'hf_outlander_warden',
        fallback: 'Alder Vance',
        title: 'Timber Warden',
        role: 'faction_leader',
        factionId: outlander,
        ageYears: 41,
        homeCorridorId: mod.corridors[0]?.corridorId ?? 'cor_timber_road',
        notoriety: 68,
        deed: 'Chartered the Outlander grain-and-timber road compacts.',
      },
      {
        id: 'hf_outlander_master',
        fallback: 'Maren Hale',
        title: 'River Factor',
        role: 'caravan_master',
        factionId: outlander,
        ageYears: 34,
        homeCorridorId: mod.corridors[0]?.corridorId ?? 'cor_timber_road',
        notoriety: 52,
        deed: 'Keeps winter sled convoys moving along the Timber Basin.',
      },
      {
        id: 'hf_guild_archon',
        fallback: 'Tovin Okafor',
        title: 'Guild Factor-General',
        role: 'faction_leader',
        factionId: guild,
        ageYears: 46,
        homeCorridorId: mod.corridors[1]?.corridorId ?? 'cor_iron_pass',
        notoriety: 76,
        deed: 'Maintains the Ironridge relay depots and medicine exchanges.',
      },
      {
        id: 'hf_guild_warden',
        fallback: 'Sera Lin',
        title: 'Pass Constable',
        role: 'city_warden',
        factionId: guild,
        ageYears: 37,
        homeCorridorId: mod.corridors[1]?.corridorId ?? 'cor_iron_pass',
        notoriety: 58,
        deed: 'Built stone toll watchtowers at Ironridge Pass.',
      },
      {
        id: 'hf_pirate_chieftain',
        fallback: 'Kaelen Thorne',
        title: 'Bloodclaw Warlord',
        role: 'raider_captain',
        factionId: pirate,
        ageYears: 39,
        homeCorridorId: mod.corridors[2]?.corridorId ?? 'cor_salt_ravine',
        notoriety: 84,
        deed: 'Levies steel tribute across the Salt Ravine raids.',
      },
      {
        id: 'hf_pirate_raider',
        fallback: 'Nadia Cross',
        title: 'Ravine Reaver',
        role: 'raider_captain',
        factionId: pirate,
        ageYears: 31,
        homeCorridorId: mod.corridors[2]?.corridorId ?? 'cor_salt_ravine',
        notoriety: 64,
        deed: 'Ambushes unescorted iron haulers in dust storms.',
      },
    ];

    for (let i = 0; i < seedDefs.length; i++) {
      const def = seedDefs[i];
      mod.histfigs.push({
        id: def.id,
        name: pickHistName(def.fallback, i),
        title: def.title,
        role: def.role,
        factionId: def.factionId,
        ageYears: def.ageYears,
        status: 'alive',
        homeCorridorId: def.homeCorridorId,
        controlledSettlementIds: [],
        notoriety: def.notoriety,
        deeds: [def.deed],
        treatyPartnerFactionIds: [],
        lastSimulatedWorldDay: today,
      });
    }
  }

  return { histfigs: mod.histfigs, corridors: mod.corridors };
}

/**
 * Kenshi Dynamic World State trigger: killing, imprisoning, exiling, or allying
 * a named `histfig` flips connected corridors, trade price modifiers, banditry,
 * world nodes, and any linked distant settlements in `settlementContinuity14`.
 */
export function setHistfigStatus(
  state: GameState,
  histfigId: string,
  newStatus: HistfigStatus,
  options?: {
    reason?: string;
    successorFactionId?: FactionId;
    actorName?: string;
  }
): HistfigWorldStateFlipResult {
  const mod = ensureGeopoliticsLegacy17(state);
  ensureDynamicHistfigsAndCorridors(state);
  const histfigs = mod.histfigs!;
  const flags = mod.worldStateFlags!;

  const fig = histfigs.find((h) => h.id === histfigId);
  if (!fig) {
    return {
      ok: false,
      reason: 'histfig_not_found',
      activatedFlags: [],
      flippedCorridorIds: [],
      flippedSettlementIds: [],
      headline: '',
    };
  }

  fig.status = newStatus;
  const today = getWorldDay(state);
  fig.lastSimulatedWorldDay = today;

  const faction = findFaction(state, fig.factionId);
  const isPirate = faction?.kind === 'pirate' || fig.role === 'raider_captain';
  const outlanderId = state.factions?.find((f) => f.kind === 'outlander')?.id ?? 'outlander';
  const guildId = state.factions?.find((f) => f.kind === 'guild')?.id ?? 'guild';
  const pirateId = state.factions?.find((f) => f.kind === 'pirate')?.id ?? 'pirate';

  const connectedCorridors = mod.corridors.filter(
    (c) => c.corridorId === fig.homeCorridorId || c.controllingFactionId === fig.factionId
  );
  const flippedCorridorIds: string[] = [];
  const flippedSettlementIds: string[] = [];
  const activatedFlags: WorldStateFlagRecord[] = [];

  const actorTag = options?.actorName ? ` by ${options.actorName}` : '';
  const reasonTag = options?.reason ? ` — ${options.reason}` : '';
  const humanStatusVerb = (status: HistfigStatus): string => {
    switch (status) {
      case 'imprisoned':
        return 'was captured';
      case 'dead':
        return 'fell';
      case 'exiled':
        return 'was driven into exile';
      case 'allied':
        return 'swore an alliance';
      case 'alive':
        return 'returned to frontier duty';
    }
  };
  const statusVerb = humanStatusVerb(newStatus);
  let headline = `${fig.title} ${fig.name} ${statusVerb}${actorTag}${reasonTag}.`;

  if (newStatus === 'dead' || newStatus === 'imprisoned' || newStatus === 'exiled') {
    if (isPirate) {
      const successor = options?.successorFactionId ?? outlanderId;
      const successorName = resolveFactionDisplayName(state, successor);
      const flagId = `ws_raider_fall_${fig.id}`;
      for (const c of connectedCorridors) {
        c.crimeIndex = clamp(c.crimeIndex - 28, 0, 100);
        c.safetyScore = clamp(c.safetyScore + 24, 0, 100);
        c.priceIndexMultiplier = round2(clamp(c.priceIndexMultiplier - 0.18, 0.75, 2.5));
        if (c.controllingFactionId === fig.factionId) {
          c.controllingFactionId = successor;
        }
        c.recentUpheavals.push({
          worldDay: today,
          kind: 'district_takeover',
          summary: `${fig.name} ${statusVerb}: ${successorName} reclaimed ${c.name}; banditry plunged.`,
        });
        if (c.recentUpheavals.length > 6) {
          c.recentUpheavals.splice(0, c.recentUpheavals.length - 6);
        }
        flippedCorridorIds.push(c.corridorId);
      }

      // Update matching world nodes safely
      for (const node of state.worldNodes ?? []) {
        if (node.kind === 'pirate_camp' && !node.resolved) {
          node.risk = 'low';
          node.clueText = `${node.clueText} (${fig.name} ${statusVerb} — garrison weakened.)`;
        }
      }

      // Flip linked distant settlements in settlementContinuity14 via registered hook
      for (const sid of fig.controlledSettlementIds) {
        const res = worldStateSettlementFlipHook?.(state, sid, {
          flagId,
          newPolicy: 'generous_rations',
          newLeaderName: `${successorName} Garrison`,
          moraleDelta: 12,
          headline: `${fig.name} ${statusVerb}; ${successorName} liberated the trade road.`,
        });
        if (res?.ok) flippedSettlementIds.push(sid);
      }

      adjustFactionGoodwill(state, outlanderId, 10);
      adjustFactionGoodwill(state, guildId, 8);
      if (faction) adjustFactionGoodwill(state, faction.id, -15);

      headline = `${fig.title} ${fig.name} ${statusVerb}${actorTag}! Raider toll roads collapsed and ${successorName} secured the corridor.`;
      const flag: WorldStateFlagRecord = {
        flagId,
        label: `${fig.name} Fallen — Corridor Pacified`,
        triggerHistfigId: fig.id,
        triggerHistfigName: fig.name,
        triggerStatus: newStatus,
        activatedWorldDay: today,
        affectedCorridorIds: [...flippedCorridorIds],
        affectedSettlementIds: [...flippedSettlementIds],
        priceModifiers: { medicine: -0.1, steel: -0.08, meal: -0.06 },
        banditryDelta: -28,
        newControllerFactionId: successor,
        active: true,
        summary: headline,
      };
      flags[flagId] = flag;
      activatedFlags.push(flag);
    } else {
      // Civic / guild leader fallen -> power vacuum & bandit surge (Kenshi-style upheaval!)
      const successor = options?.successorFactionId ?? pirateId;
      const successorName = resolveFactionDisplayName(state, successor);
      const flagId = `ws_civic_vacuum_${fig.id}`;
      for (const c of connectedCorridors) {
        applyLeadershipTurnover(state, c.corridorId, {
          newControllerFactionId: successor,
          transitionKind: 'violent_coup',
          newLeaderName: successor === pirateId ? 'Opportunist Reavers' : `${successorName} Regent`,
        });
        flippedCorridorIds.push(c.corridorId);
      }

      for (const sid of fig.controlledSettlementIds) {
        const res = worldStateSettlementFlipHook?.(state, sid, {
          flagId,
          newPolicy: 'martial_law',
          newLeaderName: 'Emergency Regency',
          moraleDelta: -14,
          headline: `Loss of ${fig.name} plunged regional roads into turmoil.`,
        });
        if (res?.ok) flippedSettlementIds.push(sid);
      }

      if (faction) adjustFactionGoodwill(state, faction.id, -22);

      headline = `${fig.title} ${fig.name} ${statusVerb}${actorTag}! A power vacuum sparked banditry and supply spikes along connected roads.`;
      const flag: WorldStateFlagRecord = {
        flagId,
        label: `${fig.name} Lost — Regional Upheaval`,
        triggerHistfigId: fig.id,
        triggerHistfigName: fig.name,
        triggerStatus: newStatus,
        activatedWorldDay: today,
        affectedCorridorIds: [...flippedCorridorIds],
        affectedSettlementIds: [...flippedSettlementIds],
        priceModifiers: { medicine: 0.16, meal: 0.14, steel: 0.12 },
        banditryDelta: 25,
        newControllerFactionId: successor,
        active: true,
        summary: headline,
      };
      flags[flagId] = flag;
      activatedFlags.push(flag);
    }
  } else if (newStatus === 'allied') {
    const flagId = `ws_alliance_${fig.id}`;
    for (const c of connectedCorridors) {
      c.safetyScore = clamp(c.safetyScore + 12, 0, 100);
      c.crimeIndex = clamp(c.crimeIndex - 10, 0, 100);
      c.priceIndexMultiplier = round2(clamp(c.priceIndexMultiplier - 0.1, 0.75, 2.5));
      flippedCorridorIds.push(c.corridorId);
    }
    for (const sid of fig.controlledSettlementIds) {
      const res = worldStateSettlementFlipHook?.(state, sid, {
        flagId,
        newPolicy: 'generous_rations',
        moraleDelta: 8,
        headline: `${fig.name} ratified a mutual-aid corridor pact with ${state.colonyName}.`,
      });
      if (res?.ok) flippedSettlementIds.push(sid);
    }
    if (faction) adjustFactionGoodwill(state, faction.id, 15);
    mod.treatyModifiers[fig.factionId] = round2(
      clamp((mod.treatyModifiers[fig.factionId] ?? 0) - 0.08, -0.25, 0.25)
    );
    headline = `${fig.title} ${fig.name} swore an alliance pact — safer trade convoys and preferred exchange rates!`;
    const flag: WorldStateFlagRecord = {
      flagId,
      label: `${fig.name} Alliance Pact`,
      triggerHistfigId: fig.id,
      triggerHistfigName: fig.name,
      triggerStatus: newStatus,
      activatedWorldDay: today,
      affectedCorridorIds: [...flippedCorridorIds],
      affectedSettlementIds: [...flippedSettlementIds],
      priceModifiers: { wood: -0.06, steel: -0.06, meal: -0.05 },
      banditryDelta: -10,
      newControllerFactionId: fig.factionId,
      active: true,
      summary: headline,
    };
    flags[flagId] = flag;
    activatedFlags.push(flag);
  }

  fig.deeds.push(`Day ${today}: ${headline}`);
  if (fig.deeds.length > 8) fig.deeds.splice(0, fig.deeds.length - 8);
  pushWorldNews(state, `Frontier Wire: ${headline}`);

  return {
    ok: true,
    histfig: fig,
    activatedFlags,
    flippedCorridorIds,
    flippedSettlementIds,
    headline,
  };
}

export function getActiveWorldStateFlags(state: GameState): WorldStateFlagRecord[] {
  const mod = ensureGeopoliticsLegacy17(state);
  return Object.values(mod.worldStateFlags ?? {}).filter((f) => f && f.active);
}

/**
 * Aggregates active Kenshi world-state price deltas into clamped multipliers
 * (strictly respecting RimFront's [0.82, 1.25] zero-arbitrage bounds).
 */
export function getWorldStateMarketMultipliers(
  state: GameState
): Partial<Record<ResourceType, number>> {
  const active = getActiveWorldStateFlags(state);
  const accum: Partial<Record<ResourceType, number>> = {
    wood: 1,
    stone: 1,
    meal: 1,
    steel: 1,
    medicine: 1,
  };
  for (const flag of active) {
    for (const [res, delta] of Object.entries(flag.priceModifiers ?? {})) {
      const k = res as ResourceType;
      if (typeof delta === 'number' && Number.isFinite(delta)) {
        accum[k] = round2(clamp((accum[k] ?? 1) + delta, 0.82, 1.25));
      }
    }
  }
  return accum;
}

/**
 * Daily autonomous progression for `histfigs`: aging, regional treaties,
 * border skirmishes, caravan shifts, and natural succession without player intervention.
 * Emits concise, bounded world-state dispatches into `state.worldNews`.
 */
export function stepDynamicHistfigsDay(state: GameState): {
  agedCount: number;
  autonomousEvents: string[];
  activeWorldFlags: string[];
} {
  const mod = ensureGeopoliticsLegacy17(state);
  ensureDynamicHistfigsAndCorridors(state);
  const histfigs = mod.histfigs!;
  const today = getWorldDay(state);
  const seed = Math.max(1, Math.floor(state.mapSeed ?? 18001));

  let agedCount = 0;
  let maxElapsedDays = 0;
  const autonomousEvents: string[] = [];

  for (const fig of histfigs) {
    if (fig.status === 'dead') continue;
    const elapsedDays = Math.max(0, today - fig.lastSimulatedWorldDay);
    if (elapsedDays <= 0) continue;

    // 60 world days = 1 full year (4 seasons * 15 days)
    fig.ageYears = round2(fig.ageYears + elapsedDays / 60);
    fig.lastSimulatedWorldDay = today;
    agedCount += 1;
    if (elapsedDays > maxElapsedDays) maxElapsedDays = elapsedDays;

    // Natural old-age succession at >= 74 years
    if (fig.ageYears >= 74 && fig.status === 'alive') {
      fig.status = 'dead';
      const note = `${fig.title} ${fig.name} passed away of old age at ${Math.floor(fig.ageYears)}; a local heir took office.`;
      fig.deeds.push(`Day ${today}: ${note}`);
      if (fig.deeds.length > 6) fig.deeds.splice(0, fig.deeds.length - 6);
      autonomousEvents.push(note);
      pushWorldNews(state, `Day ${today}: Frontier Dispatch — ${note}`);
      continue;
    }
  }

  // Deterministic autonomous regional move every 3 world days (at most 1 dispatch/cadence day to protect <120KB saves)
  if (agedCount > 0 && today >= 3 && (today % 3 === 0 || maxElapsedDays >= 3)) {
    const activeActors = histfigs.filter((h) => h.status === 'alive' || h.status === 'allied');
    if (activeActors.length > 0 && mod.corridors.length > 0) {
      const slot = Math.floor(today / 3);
      const actorIdx = (slot + (stableHash32(`${seed}:histfig_turn`) % activeActors.length)) % activeActors.length;
      const fig = activeActors[actorIdx];
      const corridor =
        mod.corridors.find((c) => c.corridorId === fig.homeCorridorId) ?? mod.corridors[0];

      if (fig && corridor) {
        let note = '';
        if (fig.role === 'raider_captain') {
          corridor.crimeIndex = clamp(corridor.crimeIndex + 4, 0, 100);
          corridor.safetyScore = clamp(corridor.safetyScore - 3, 0, 100);
          corridor.priceIndexMultiplier = round2(clamp(corridor.priceIndexMultiplier + 0.04, 0.78, 1.45));
          fig.notoriety = clamp(fig.notoriety + 2, 0, 100);
          note = `${fig.title} ${fig.name} raided a stray convoy on ${corridor.name} — safety ${corridor.safetyScore}, rates ${corridor.priceIndexMultiplier.toFixed(2)}x.`;
        } else if (fig.role === 'faction_leader') {
          const otherFaction = (state.factions ?? []).find(
            (f) => f.id !== fig.factionId && f.kind !== 'pirate'
          );
          corridor.safetyScore = clamp(corridor.safetyScore + 4, 0, 100);
          corridor.crimeIndex = clamp(corridor.crimeIndex - 3, 0, 100);
          corridor.priceIndexMultiplier = round2(clamp(corridor.priceIndexMultiplier - 0.03, 0.8, 1.45));
          if (otherFaction && !fig.treatyPartnerFactionIds.includes(otherFaction.id)) {
            fig.treatyPartnerFactionIds.push(otherFaction.id);
            note = `${fig.title} ${fig.name} signed a road-watch compact with ${otherFaction.name} on ${corridor.name} (safety ${corridor.safetyScore}, ${corridor.priceIndexMultiplier.toFixed(2)}x).`;
          } else {
            note = `${fig.title} ${fig.name} reinforced road patrols along ${corridor.name} (safety ${corridor.safetyScore}, ${corridor.priceIndexMultiplier.toFixed(2)}x).`;
          }
        } else if (fig.role === 'caravan_master') {
          const eased = corridor.priceIndexMultiplier > 0.94;
          corridor.priceIndexMultiplier = round2(
            clamp(corridor.priceIndexMultiplier + (eased ? -0.04 : 0.03), 0.8, 1.45)
          );
          corridor.safetyScore = clamp(corridor.safetyScore + 2, 0, 100);
          note = `${fig.title} ${fig.name} led a seasonal freight convoy across ${corridor.name} — rates ${corridor.priceIndexMultiplier.toFixed(2)}x, safety ${corridor.safetyScore}.`;
        } else {
          // city_warden or other regional official
          corridor.crimeIndex = clamp(corridor.crimeIndex - 4, 0, 100);
          corridor.safetyScore = clamp(corridor.safetyScore + 3, 0, 100);
          corridor.priceIndexMultiplier = round2(clamp(corridor.priceIndexMultiplier - 0.02, 0.8, 1.45));
          note = `${fig.title} ${fig.name} swept bandit lookouts along ${corridor.name} (crime ${corridor.crimeIndex}, safety ${corridor.safetyScore}).`;
        }

        if (note) {
          fig.deeds.push(`Day ${today}: ${note}`);
          if (fig.deeds.length > 2) fig.deeds.splice(0, fig.deeds.length - 2);
          autonomousEvents.push(note);
          pushWorldNews(state, `Day ${today}: Frontier Dispatch — ${note}`);
        }
      }
    }
  }

  return {
    agedCount,
    autonomousEvents,
    activeWorldFlags: getActiveWorldStateFlags(state).map((f) => f.flagId),
  };
}

// ============================================================================
// 22. Wave 8 (W8-E): Going Medieval Favors-vs-Demands Reciprocal Diplomacy
// ============================================================================

export type FactionFavorEventKind =
  | 'aid_granted'
  | 'demand_fulfilled'
  | 'demand_refused'
  | 'favor_redeemed';

export interface FactionFavorHistoryEntry {
  worldDay: number;
  kind: FactionFavorEventKind;
  delta: number;
  summary: string;
}

export interface FactionFavorLedger {
  factionId: FactionId;
  favorBalance: number; // -100..+100 (positive = faction owes us favors)
  aidGrantedCount: number;
  demandsFulfilledCount: number;
  demandsRefusedCount: number;
  favorsRedeemedCount: number;
  lastInteractionWorldDay: number;
  history: FactionFavorHistoryEntry[];
}

export type FactionFavorKind =
  | 'raid_relief'
  | 'suppress_bandits'
  | 'send_apprentice'
  | 'rare_blueprint'
  | 'trade_rebate';

export interface FactionFavorRequestResult {
  ok: boolean;
  reason?: string;
  favorKind: FactionFavorKind;
  costFavors: number;
  remainingBalance: number;
  effectSummary: string;
}

export interface FactionDemandSpec {
  resource: ResourceType;
  amount: number;
  label: string;
}

export interface PendingDiplomaticDemand {
  id: string;
  factionId: FactionId;
  demand: FactionDemandSpec;
  issuedWorldDay: number;
  expiresWorldDay: number;
  kind: 'demand' | 'aid_opportunity';
  resolved?: boolean;
}

declare module '../types' {
  interface GameState {
    pendingFactionDemands?: PendingDiplomaticDemand[];
  }
}

export interface FactionDemandResponseResult {
  ok: boolean;
  reason?: string;
  accepted: boolean;
  favorDelta: number;
  goodwillDelta: number;
  favorBalance: number;
  summary: string;
}

const FAVOR_COST_TABLE: Record<FactionFavorKind, number> = {
  trade_rebate: 10,
  suppress_bandits: 14,
  send_apprentice: 16,
  raid_relief: 20,
  rare_blueprint: 24,
};

export function getFactionFavorLedger(
  state: GameState,
  factionId: FactionId
): FactionFavorLedger {
  const mod = ensureGeopoliticsLegacy17(state);
  if (!isPlainObject(mod.factionFavors)) mod.factionFavors = {};
  const existing = mod.factionFavors[factionId];
  if (existing && existing.factionId === factionId) {
    if (!Array.isArray(existing.history)) existing.history = [];
    return existing;
  }
  const fresh: FactionFavorLedger = {
    factionId,
    favorBalance: 0,
    aidGrantedCount: 0,
    demandsFulfilledCount: 0,
    demandsRefusedCount: 0,
    favorsRedeemedCount: 0,
    lastInteractionWorldDay: getWorldDay(state),
    history: [],
  };
  mod.factionFavors[factionId] = fresh;
  return fresh;
}

export function recordFactionFavorEvent(
  state: GameState,
  factionId: FactionId,
  kind: Exclude<FactionFavorEventKind, 'favor_redeemed'>,
  magnitude: number,
  summary: string
): FactionFavorLedger {
  const ledger = getFactionFavorLedger(state, factionId);
  const mag = clamp(Math.round(Math.abs(magnitude)), 1, 40);
  const today = getWorldDay(state);

  let delta = 0;
  let goodwillDelta = 0;
  if (kind === 'aid_granted') {
    delta = mag;
    goodwillDelta = Math.max(2, Math.round(mag * 0.45));
    ledger.aidGrantedCount += 1;
  } else if (kind === 'demand_fulfilled') {
    delta = Math.max(4, Math.round(mag * 0.85));
    goodwillDelta = Math.max(2, Math.round(mag * 0.4));
    ledger.demandsFulfilledCount += 1;
  } else {
    // demand_refused
    delta = -mag;
    goodwillDelta = -Math.max(2, Math.round(mag * 0.5));
    ledger.demandsRefusedCount += 1;
  }

  ledger.favorBalance = clamp(ledger.favorBalance + delta, -100, 100);
  ledger.lastInteractionWorldDay = today;
  ledger.history.push({ worldDay: today, kind, delta, summary });
  if (ledger.history.length > 16) ledger.history.splice(0, ledger.history.length - 16);

  if (goodwillDelta !== 0) {
    adjustFactionGoodwill(state, factionId, goodwillDelta);
  }
  return ledger;
}

/**
 * Credits exact favorBalance earned from completing a Bannerlord-style Faction Commission
 * without double-applying goodwill (which is already applied by fulfillFactionCommission).
 */
export function creditFactionCommissionFavor(
  state: GameState,
  factionId: FactionId,
  favorDelta: number,
  summary: string
): FactionFavorLedger {
  const ledger = getFactionFavorLedger(state, factionId);
  const delta = clamp(Math.round(Math.abs(favorDelta)), 1, 40);
  const today = getWorldDay(state);
  ledger.aidGrantedCount += 1;
  ledger.favorBalance = clamp(ledger.favorBalance + delta, -100, 100);
  ledger.lastInteractionWorldDay = today;
  ledger.history.push({ worldDay: today, kind: 'aid_granted', delta, summary });
  if (ledger.history.length > 16) ledger.history.splice(0, ledger.history.length - 16);
  return ledger;
}

const ORGANIC_DIPLOMATIC_REQUESTS: ReadonlyArray<{
  kind: 'demand' | 'aid_opportunity';
  demand: FactionDemandSpec;
}> = [
  { kind: 'aid_opportunity', demand: { resource: 'wood', amount: 10, label: 'Timber Road Bridge Beams' } },
  { kind: 'demand', demand: { resource: 'stone', amount: 10, label: 'Watchtower Mortar Blocks' } },
  { kind: 'aid_opportunity', demand: { resource: 'steel', amount: 8, label: 'Caravan Axle & Rim Fittings' } },
  { kind: 'demand', demand: { resource: 'medicine', amount: 2, label: 'Border Clinic Tincture Aid' } },
  { kind: 'aid_opportunity', demand: { resource: 'meal', amount: 5, label: 'Outpost Winter Relief Rations' } },
];

function prunePendingFactionDemands(state: GameState): void {
  const list = state.pendingFactionDemands;
  if (!Array.isArray(list) || list.length <= 2) return;
  const unresolved = list.filter((d) => !d.resolved);
  const resolved = list.filter((d) => d.resolved).slice(-1);
  state.pendingFactionDemands = [...resolved, ...unresolved];
}

/**
 * Organically surfaces 1 grounded Going Medieval Diplomatic Demand or Aid Opportunity
 * every ~7 days (starting Day 6 when camp is calm) so players can build real favorBalance
 * and redeem Favors without debug triggers. Strictly bounded (<= 2 stored records).
 */
export function stepDiplomaticDemandsDay(state: GameState): PendingDiplomaticDemand | null {
  if (state.gameOver || state.victory) return null;
  const today = getWorldDay(state);

  if (Array.isArray(state.pendingFactionDemands)) {
    for (const d of state.pendingFactionDemands) {
      if (!d.resolved && today > d.expiresWorldDay) {
        d.resolved = true;
      }
    }
    prunePendingFactionDemands(state);
  }

  if ((state.day ?? 1) < 6) return null;
  const campCalm =
    !state.defense &&
    !state.pendingRaidNegotiation &&
    !state.pawns.some((p) => !p.dead && !p.downed && !p.fleeing && p.faction === 'raider');
  if (!campCalm) return null;

  const friendly = (state.factions ?? []).filter(
    (f) => f.kind !== 'pirate' && f.kind !== 'mech' && f.goodwill >= -15
  );
  if (friendly.length === 0) return null;

  const queue = state.pendingFactionDemands ?? [];
  if (queue.some((d) => !d.resolved)) return null;

  const lastIssued = queue.reduce((max, d) => Math.max(max, d.issuedWorldDay ?? 0), 0);
  if (lastIssued > 0 && today - lastIssued < 7) return null;

  const seed = Math.max(1, Math.floor(state.mapSeed ?? 18001));
  const fac = friendly[(queue.length + Math.floor(today / 7) + seed) % friendly.length];
  let tpl =
    ORGANIC_DIPLOMATIC_REQUESTS[
      (queue.length + stableHash32(`${seed}:dip:${today}`)) % ORGANIC_DIPLOMATIC_REQUESTS.length
    ];
  // Never pressure a tight colony food reserve with a meal aid request
  if (tpl.demand.resource === 'meal' && (state.resources.meal ?? 0) < 36) {
    tpl = ORGANIC_DIPLOMATIC_REQUESTS[0];
  }

  const record: PendingDiplomaticDemand = {
    id: `dip_${today}_${fac.id}_${queue.length + 1}`,
    factionId: fac.id,
    demand: { ...tpl.demand },
    issuedWorldDay: today,
    expiresWorldDay: today + 6,
    kind: tpl.kind,
    resolved: false,
  };
  if (!state.pendingFactionDemands) state.pendingFactionDemands = [];
  state.pendingFactionDemands.push(record);
  prunePendingFactionDemands(state);

  const headline =
    record.kind === 'aid_opportunity'
      ? `Day ${state.day}: [Envoy] ${fac.name} requested frontier aid (${record.demand.amount} ${record.demand.resource} for ${record.demand.label}) — deliver to earn Favor.`
      : `Day ${state.day}: [Diplomacy] ${fac.name} envoy delivered a demand (${record.demand.amount} ${record.demand.resource} for ${record.demand.label}) — fulfill for Favor or refuse.`;
  pushWorldNews(state, headline);

  return record;
}

export function respondToFactionDemand(
  state: GameState,
  factionId: FactionId,
  demand: FactionDemandSpec,
  accept: boolean
): FactionDemandResponseResult {
  const amount = Math.max(1, Math.floor(demand.amount));
  const f = findFaction(state, factionId);
  const fName = f?.name ?? factionId;

  const markMatchingResolved = () => {
    const match = state.pendingFactionDemands?.find(
      (d) =>
        !d.resolved &&
        d.factionId === factionId &&
        d.demand.resource === demand.resource &&
        d.demand.amount === amount
    );
    if (match) match.resolved = true;
  };

  if (accept) {
    const have = state.resources[demand.resource] ?? 0;
    if (have < amount) {
      return {
        ok: false,
        reason: 'insufficient_resources_for_demand',
        accepted: false,
        favorDelta: 0,
        goodwillDelta: 0,
        favorBalance: getFactionFavorLedger(state, factionId).favorBalance,
        summary: `Not enough ${demand.resource} (${have}/${amount}) to fulfill ${fName}'s demand.`,
      };
    }
    state.resources[demand.resource] = have - amount;
    const favorGain = clamp(Math.round(6 + amount * 0.4), 6, 24);
    const prevGoodwill = f?.goodwill ?? 0;
    const ledger = recordFactionFavorEvent(
      state,
      factionId,
      'demand_fulfilled',
      favorGain,
      `Delivered ${amount} ${demand.resource} (${demand.label}) to ${fName}.`
    );
    markMatchingResolved();
    const actualGoodwillDelta = (f?.goodwill ?? prevGoodwill) - prevGoodwill;
    pushWorldNews(
      state,
      `Day ${state.day}: [Diplomacy] Delivered ${amount} ${demand.resource} to ${fName} (Favor ${ledger.favorBalance >= 0 ? '+' : ''}${ledger.favorBalance}).`
    );
    return {
      ok: true,
      accepted: true,
      favorDelta: ledger.history[ledger.history.length - 1]?.delta ?? favorGain,
      goodwillDelta: actualGoodwillDelta,
      favorBalance: ledger.favorBalance,
      summary: `Fulfilled ${fName}'s demand (${amount} ${demand.resource}); favor balance is now ${ledger.favorBalance}.`,
    };
  }

  const penalty = clamp(Math.round(5 + amount * 0.25), 5, 16);
  const prevGoodwill = f?.goodwill ?? 0;
  const ledger = recordFactionFavorEvent(
    state,
    factionId,
    'demand_refused',
    penalty,
    `Refused ${fName}'s demand for ${amount} ${demand.resource} (${demand.label}).`
  );
  markMatchingResolved();
  const actualGoodwillDelta = (f?.goodwill ?? prevGoodwill) - prevGoodwill;
  pushWorldNews(
    state,
    `Day ${state.day}: [Diplomacy] Refused ${fName}'s demand for ${amount} ${demand.resource} (Favor ${ledger.favorBalance}).`
  );
  return {
    ok: true,
    accepted: false,
    favorDelta: ledger.history[ledger.history.length - 1]?.delta ?? -penalty,
    goodwillDelta: actualGoodwillDelta,
    favorBalance: ledger.favorBalance,
    summary: `Refused ${fName}'s demand; favor balance dropped to ${ledger.favorBalance}.`,
  };
}

export function requestFactionFavor(
  state: GameState,
  factionId: FactionId,
  favorKind: FactionFavorKind
): FactionFavorRequestResult {
  const mod = ensureGeopoliticsLegacy17(state);
  const ledger = getFactionFavorLedger(state, factionId);
  const cost = FAVOR_COST_TABLE[favorKind];
  const f = findFaction(state, factionId);
  const fName = f?.name ?? factionId;

  if (ledger.favorBalance < cost) {
    return {
      ok: false,
      reason: 'insufficient_favor_balance',
      favorKind,
      costFavors: cost,
      remainingBalance: ledger.favorBalance,
      effectSummary: `Need ${cost} favor with ${fName} (currently ${ledger.favorBalance}).`,
    };
  }

  const today = getWorldDay(state);
  ledger.favorBalance = clamp(ledger.favorBalance - cost, -100, 100);
  ledger.favorsRedeemedCount += 1;
  ledger.lastInteractionWorldDay = today;

  let effectSummary = '';
  if (favorKind === 'suppress_bandits') {
    ensureDynamicHistfigsAndCorridors(state);
    const targetCorridor =
      [...mod.corridors].sort((a, b) => b.crimeIndex - a.crimeIndex)[0];
    if (targetCorridor) {
      executeCrimeCrackdown(state, targetCorridor.corridorId, {
        intensity: 'targeted_patrol',
        enforcingFactionId: factionId,
      });
      effectSummary = `${fName} dispatched patrol riders along ${targetCorridor.name} (crime reduced to ${targetCorridor.crimeIndex}).`;
    } else {
      effectSummary = `${fName} swept frontier roads to deter bandit ambushes.`;
    }
  } else if (favorKind === 'trade_rebate') {
    mod.treatyModifiers[factionId] = round2(
      clamp((mod.treatyModifiers[factionId] ?? 0) - 0.1, -0.25, 0.25)
    );
    effectSummary = `${fName} granted a preferred caravan rebate (modifier ${mod.treatyModifiers[factionId]}).`;
  } else if (favorKind === 'send_apprentice') {
    const admitted = admitLodgingGuest(state, {
      name: `${fName.split(' ')[0]} Apprentice`,
      originFactionId: factionId,
      skill: 'construction',
      skillLevel: 7,
      dailyBedFeeSilver: 2,
      dailyMealFeeSilver: 1,
      seasonLengthDays: 10,
      availableGuestBeds: Math.max(
        mod.lodgingGuests.filter((g) => g.status === 'staying').length + 1,
        2
      ),
    });
    effectSummary = admitted.ok
      ? `${fName} sent a skilled seasonal apprentice (${admitted.guest?.name}) to assist the colony.`
      : `${fName} pledged a seasonal apprentice once a spare bunk opens.`;
  } else if (favorKind === 'rare_blueprint') {
    const bpKey = `favor_bp_${factionId}_${today}`;
    if (!mod.unlockedLateTechKeys.includes(bpKey)) {
      mod.unlockedLateTechKeys.push(bpKey);
    }
    effectSummary = `${fName} shared a regional artisan blueprint schema (${bpKey}).`;
  } else {
    // raid_relief
    recordHistoricalArc(state, {
      factionId,
      kind: 'former_comrade_dax',
      title: `${fName} Rapid-Response Militia Pledge`,
      involvedNames: [fName, state.colonyName],
      originRegion: 'Frontier Road',
      severity: 4,
    });
    effectSummary = `${fName} committed militia relief scouts for the next major raid.`;
  }

  ledger.history.push({
    worldDay: today,
    kind: 'favor_redeemed',
    delta: -cost,
    summary: effectSummary,
  });
  if (ledger.history.length > 16) ledger.history.splice(0, ledger.history.length - 16);
  pushWorldNews(state, `[Favor] ${effectSummary}`);

  return {
    ok: true,
    favorKind,
    costFavors: cost,
    remainingBalance: ledger.favorBalance,
    effectSummary,
  };
}

// ============================================================================
// 23. Wave 8 (W8-E): Cross-Run Meta-Legacy Vault (`rimfront_meta_legacy_v1`)
// ============================================================================

export const META_LEGACY_VAULT_KEY = 'rimfront_meta_legacy_v1' as const;

export interface MetaLegacyHero {
  canonicalId: string;
  name: string;
  originColonyName: string;
  originChallengeCode: string;
  role: string;
  topSkill: SkillKey;
  scars: string[];
  deeds: string[];
  archivedDay: number;
  fate: 'legend' | 'wanderer' | 'fallen_myth';
}

export interface MetaLegacyHeirloom {
  heirloomId: string;
  label: string;
  kind: 'weapon_blueprint' | 'artifact_relic' | 'chronicle_tome';
  makerName: string;
  originColonyName: string;
  deedInscription: string;
  provenanceHolderRunId: string;
  claimedInRunIds: string[];
}

export interface MetaLegacyLockedBond {
  bondId: string;
  personAId: string;
  personAName: string;
  personBId: string;
  personBName: string;
  kind: 'eternal_bond' | 'blood_rivalry' | 'sworn_oath';
  storyLine: string;
  originColonyName: string;
}

export interface MetaLegacyCampaignRecord {
  runId: string;
  colonyName: string;
  challengeCode: string;
  daysSurvived: number;
  endingKind: string;
}

export interface MetaLegacyVaultV1 {
  version: 1;
  updatedAtWorldDay: number;
  heroes: MetaLegacyHero[];
  heirlooms: MetaLegacyHeirloom[];
  lockedBonds: MetaLegacyLockedBond[];
  campaignsRecorded: MetaLegacyCampaignRecord[];
}

export interface MetaLegacyRunEncounterSeed {
  sourceCampaignCount: number;
  visitingHeroes: Array<{
    hero: MetaLegacyHero;
    appearanceKind: 'inn_traveller' | 'world_rumor' | 'monument_myth';
    introLine: string;
  }>;
  discoverableHeirlooms: Array<{
    heirloom: MetaLegacyHeirloom;
    discoveryHook: string;
  }>;
  echoedBonds: Array<{
    bond: MetaLegacyLockedBond;
    hearthsideStory: string;
  }>;
  zeroFreeCombatPowerGuaranteed: true;
  zeroItemDuplicationGuaranteed: true;
}

export function createEmptyMetaLegacyVault(): MetaLegacyVaultV1 {
  return {
    version: 1,
    updatedAtWorldDay: 0,
    heroes: [],
    heirlooms: [],
    lockedBonds: [],
    campaignsRecorded: [],
  };
}

export function serializeMetaLegacyVault(vault: MetaLegacyVaultV1): string {
  const compact: MetaLegacyVaultV1 = {
    version: 1,
    updatedAtWorldDay: Math.max(0, Math.floor(vault.updatedAtWorldDay || 0)),
    heroes: (vault.heroes ?? []).slice(-12),
    heirlooms: (vault.heirlooms ?? []).slice(-12),
    lockedBonds: (vault.lockedBonds ?? []).slice(-12),
    campaignsRecorded: (vault.campaignsRecorded ?? []).slice(-10),
  };
  return JSON.stringify(compact);
}

export function deserializeMetaLegacyVault(raw: string | null | undefined): MetaLegacyVaultV1 {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return createEmptyMetaLegacyVault();
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed) || parsed.version !== 1) {
      return createEmptyMetaLegacyVault();
    }
    const heroes: MetaLegacyHero[] = Array.isArray(parsed.heroes)
      ? parsed.heroes
          .filter(
            (h): h is MetaLegacyHero =>
              isPlainObject(h) &&
              typeof h.canonicalId === 'string' &&
              typeof h.name === 'string' &&
              h.canonicalId.length > 0 &&
              h.name.length > 0
          )
          .slice(-12)
          .map((h) => ({
            canonicalId: h.canonicalId,
            name: h.name,
            originColonyName:
              typeof h.originColonyName === 'string' ? h.originColonyName : 'Frontier Colony',
            originChallengeCode:
              typeof h.originChallengeCode === 'string' ? h.originChallengeCode : '',
            role: typeof h.role === 'string' ? h.role : 'settler',
            topSkill: (typeof h.topSkill === 'string' ? h.topSkill : 'construction') as SkillKey,
            scars: Array.isArray(h.scars)
              ? h.scars.filter((x): x is string => typeof x === 'string').slice(0, 6)
              : [],
            deeds: Array.isArray(h.deeds)
              ? h.deeds.filter((x): x is string => typeof x === 'string').slice(0, 6)
              : [],
            archivedDay:
              typeof h.archivedDay === 'number' && Number.isFinite(h.archivedDay)
                ? Math.max(1, Math.floor(h.archivedDay))
                : 1,
            fate:
              h.fate === 'legend' || h.fate === 'wanderer' || h.fate === 'fallen_myth'
                ? h.fate
                : 'legend',
          }))
      : [];

    const heirlooms: MetaLegacyHeirloom[] = Array.isArray(parsed.heirlooms)
      ? parsed.heirlooms
          .filter(
            (x): x is MetaLegacyHeirloom =>
              isPlainObject(x) &&
              typeof x.heirloomId === 'string' &&
              typeof x.label === 'string' &&
              x.heirloomId.length > 0 &&
              x.label.length > 0
          )
          .slice(-12)
          .map((x) => ({
            heirloomId: x.heirloomId,
            label: x.label,
            kind:
              x.kind === 'weapon_blueprint' ||
              x.kind === 'artifact_relic' ||
              x.kind === 'chronicle_tome'
                ? x.kind
                : 'weapon_blueprint',
            makerName: typeof x.makerName === 'string' ? x.makerName : 'Unknown Smith',
            originColonyName:
              typeof x.originColonyName === 'string' ? x.originColonyName : 'Frontier Colony',
            deedInscription:
              typeof x.deedInscription === 'string' ? x.deedInscription : 'Forged on the frontier.',
            provenanceHolderRunId:
              typeof x.provenanceHolderRunId === 'string' ? x.provenanceHolderRunId : '',
            claimedInRunIds: Array.isArray(x.claimedInRunIds)
              ? Array.from(
                  new Set(x.claimedInRunIds.filter((id): id is string => typeof id === 'string'))
                )
              : [],
          }))
      : [];

    const lockedBonds: MetaLegacyLockedBond[] = Array.isArray(parsed.lockedBonds)
      ? parsed.lockedBonds
          .filter(
            (b): b is MetaLegacyLockedBond =>
              isPlainObject(b) &&
              typeof b.bondId === 'string' &&
              typeof b.personAName === 'string' &&
              typeof b.personBName === 'string'
          )
          .slice(-12)
          .map((b) => ({
            bondId: b.bondId,
            personAId: typeof b.personAId === 'string' ? b.personAId : b.personAName,
            personAName: b.personAName,
            personBId: typeof b.personBId === 'string' ? b.personBId : b.personBName,
            personBName: b.personBName,
            kind:
              b.kind === 'eternal_bond' || b.kind === 'blood_rivalry' || b.kind === 'sworn_oath'
                ? b.kind
                : 'eternal_bond',
            storyLine: typeof b.storyLine === 'string' ? b.storyLine : '',
            originColonyName:
              typeof b.originColonyName === 'string' ? b.originColonyName : 'Frontier Colony',
          }))
      : [];

    const campaignsRecorded: MetaLegacyCampaignRecord[] = Array.isArray(parsed.campaignsRecorded)
      ? parsed.campaignsRecorded
          .filter(
            (c): c is MetaLegacyCampaignRecord =>
              isPlainObject(c) && typeof c.runId === 'string' && typeof c.challengeCode === 'string'
          )
          .slice(-10)
          .map((c) => ({
            runId: c.runId,
            colonyName: typeof c.colonyName === 'string' ? c.colonyName : 'Frontier Colony',
            challengeCode: c.challengeCode,
            daysSurvived:
              typeof c.daysSurvived === 'number' && Number.isFinite(c.daysSurvived)
                ? Math.max(1, Math.floor(c.daysSurvived))
                : 1,
            endingKind: typeof c.endingKind === 'string' ? c.endingKind : 'active_archive',
          }))
      : [];

    return {
      version: 1,
      updatedAtWorldDay:
        typeof parsed.updatedAtWorldDay === 'number' && Number.isFinite(parsed.updatedAtWorldDay)
          ? Math.max(0, Math.floor(parsed.updatedAtWorldDay))
          : 0,
      heroes,
      heirlooms,
      lockedBonds,
      campaignsRecorded,
    };
  } catch {
    return createEmptyMetaLegacyVault();
  }
}

export function loadMetaLegacyVault(): MetaLegacyVaultV1 {
  if (typeof globalThis.localStorage === 'undefined') {
    return createEmptyMetaLegacyVault();
  }
  try {
    return deserializeMetaLegacyVault(globalThis.localStorage.getItem(META_LEGACY_VAULT_KEY));
  } catch {
    return createEmptyMetaLegacyVault();
  }
}

export function saveMetaLegacyVault(vault: MetaLegacyVaultV1): boolean {
  if (typeof globalThis.localStorage === 'undefined') return false;
  try {
    globalThis.localStorage.setItem(META_LEGACY_VAULT_KEY, serializeMetaLegacyVault(vault));
    return true;
  } catch {
    return false;
  }
}

export function clearMetaLegacyVault(): void {
  if (typeof globalThis.localStorage === 'undefined') return;
  try {
    globalThis.localStorage.removeItem(META_LEGACY_VAULT_KEY);
  } catch {
    // ignore storage errors
  }
}

function pickPawnTopSkill(p: Pawn): SkillKey {
  const keys = Object.keys(p.skills) as SkillKey[];
  let best: SkillKey = 'construction';
  let bestVal = -1;
  for (const k of keys) {
    const val = p.skills[k] ?? 0;
    if (val > bestVal) {
      bestVal = val;
      best = k;
    }
  }
  return best;
}

function extractPawnScarsAndDeeds(p: Pawn, day: number): { scars: string[]; deeds: string[] } {
  const scars: string[] = [];
  if (p.bodyParts) {
    for (const [slot, part] of Object.entries(p.bodyParts)) {
      if (!part) continue;
      if (part.scarred || part.status === 'critical') {
        scars.push(
          part.scarred
            ? `Scarred ${slot.replace(/_/g, ' ')}`
            : `Critical wound on ${slot.replace(/_/g, ' ')}`
        );
      }
    }
  }
  const deeds: string[] = [];
  const ls = p.lifeStats;
  if (ls) {
    if ((ls.raidersDowned ?? 0) > 0) deeds.push(`Fended off ${ls.raidersDowned} raiders`);
    if ((ls.alliesRescued ?? 0) > 0) deeds.push(`Rescued ${ls.alliesRescued} comrades`);
    if ((ls.structuresBuilt ?? 0) >= 5) deeds.push(`Raised ${ls.structuresBuilt} structures`);
    if ((ls.mealsCooked ?? 0) >= 10) deeds.push(`Cooked ${ls.mealsCooked} frontier meals`);
    if ((ls.patientsTended ?? 0) >= 3) deeds.push(`Tended ${ls.patientsTended} wounded`);
  }
  if (deeds.length === 0) {
    deeds.push(`Endured ${Math.max(1, Math.floor(day))} days on the frontier`);
  }
  return { scars: scars.slice(0, 4), deeds: deeds.slice(0, 4) };
}

/**
 * Persists a compact cross-run campaign legacy record into `rimfront_meta_legacy_v1`:
 * - Top 1–3 heroes with real scars & deeds
 * - Legendary Heirloom blueprints/items (strictly single-custody, deduplicated)
 * - Locked eternal bonds & blood rivalries
 * - Verified privacy-safe RF1 Seed+Challenge Code
 */
export function archiveRunToMetaLegacyVault(
  state: GameState,
  options?: {
    endingKind?: string;
    maxHeroes?: number;
    maxHeirlooms?: number;
    extraHeirlooms?: Array<{
      id?: string;
      label: string;
      kind: MetaLegacyHeirloom['kind'];
      makerName: string;
      deedInscription: string;
    }>;
  }
): {
  ok: boolean;
  vault: MetaLegacyVaultV1;
  addedHeroes: number;
  addedHeirlooms: number;
  addedBonds: number;
  challengeCode: string;
} {
  const vault = loadMetaLegacyVault();
  const challengeCode = encodeStateChallengeCode(state);
  const runId = state.colonyId || `run_${state.mapSeed ?? 1}_${state.day}`;
  const today = getWorldDay(state);
  const maxHeroes = clamp(Math.round(options?.maxHeroes ?? 3), 1, 5);
  const maxHeirlooms = clamp(Math.round(options?.maxHeirlooms ?? 3), 1, 5);

  let addedHeroes = 0;
  let addedHeirlooms = 0;
  let addedBonds = 0;

  // 1. Rank & archive top heroes (deduplicated by canonicalId)
  const colonyPawns = state.pawns.filter((p) => p.faction === 'colony');
  const scoredPawns = [...colonyPawns].sort((a, b) => {
    const scoreOf = (p: Pawn): number => {
      const ls = p.lifeStats;
      const statsScore = ls
        ? (ls.raidersDowned ?? 0) * 12 +
          (ls.alliesRescued ?? 0) * 14 +
          (ls.structuresBuilt ?? 0) * 2 +
          (ls.patientsTended ?? 0) * 5
        : 0;
      const skillSum = Object.values(p.skills).reduce((acc, v) => acc + (v ?? 0), 0);
      return statsScore + skillSum + (state.mayorId === p.id ? 15 : 0);
    };
    return scoreOf(b) - scoreOf(a);
  });

  for (const p of scoredPawns.slice(0, maxHeroes)) {
    const canonicalId = `hero_${runId}_${p.id}`;
    if (vault.heroes.some((h) => h.canonicalId === canonicalId)) continue;
    const { scars, deeds } = extractPawnScarsAndDeeds(p, state.day);
    const topSkill = pickPawnTopSkill(p);
    const activeRole =
      Object.entries(p.roles ?? {}).find(([, enabled]) => Boolean(enabled))?.[0] ?? topSkill;
    vault.heroes.push({
      canonicalId,
      name: p.name,
      originColonyName: state.colonyName,
      originChallengeCode: challengeCode,
      role: activeRole,
      topSkill,
      scars,
      deeds,
      archivedDay: Math.max(1, Math.floor(state.day)),
      fate: p.dead ? 'fallen_myth' : state.victory ? 'legend' : 'wanderer',
    });
    addedHeroes += 1;
  }

  // 2. Archive Heirlooms from lineageRegistry + explicit extraHeirlooms (strictly deduplicated!)
  const mod = ensureGeopoliticsLegacy17(state);
  const candidateHeirlooms: Array<{
    heirloomId: string;
    label: string;
    kind: MetaLegacyHeirloom['kind'];
    makerName: string;
    deedInscription: string;
  }> = [];

  for (const regH of mod.lineageRegistry.heirlooms) {
    const owner = mod.lineageRegistry.persons.find(
      (p) => p.canonicalPersonId === regH.ownerCanonicalPersonId
    );
    candidateHeirlooms.push({
      heirloomId: regH.assetId,
      label: regH.label,
      kind: 'artifact_relic',
      makerName: owner?.fullName ?? scoredPawns[0]?.name ?? 'Frontier Artisan',
      deedInscription: `Carried from ${state.colonyName} on Day ${state.day}.`,
    });
  }
  for (const ex of options?.extraHeirlooms ?? []) {
    candidateHeirlooms.push({
      heirloomId: ex.id?.trim() || `hl_${runId}_${stableHash32(ex.label).toString(16)}`,
      label: ex.label.trim(),
      kind: ex.kind,
      makerName: ex.makerName.trim() || 'Frontier Smith',
      deedInscription: ex.deedInscription.trim() || `Forged at ${state.colonyName}.`,
    });
  }

  for (const cand of candidateHeirlooms.slice(0, maxHeirlooms)) {
    if (!cand.label) continue;
    if (vault.heirlooms.some((h) => h.heirloomId === cand.heirloomId)) continue;
    vault.heirlooms.push({
      heirloomId: cand.heirloomId,
      label: cand.label,
      kind: cand.kind,
      makerName: cand.makerName,
      originColonyName: state.colonyName,
      deedInscription: cand.deedInscription,
      provenanceHolderRunId: runId,
      claimedInRunIds: [runId],
    });
    addedHeirlooms += 1;
  }

  // 3. Archive locked eternal bonds (>= 65) and blood rivalries (<= -55) from state.relationships
  const seenPairs = new Set<string>();
  const relGraph = state.relationships ?? {};
  for (const a of colonyPawns) {
    const edges = relGraph[a.id];
    if (!edges) continue;
    for (const [bId, edge] of Object.entries(edges)) {
      const score = edge?.opinion;
      if (typeof score !== 'number' || !Number.isFinite(score)) continue;
      const pairKey = [a.id, bId].sort().join(':');
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      const b = colonyPawns.find((p) => p.id === bId);
      if (!b) continue;
      if (score >= 65 || score <= -55) {
        const bondId = `bond_${runId}_${pairKey}`;
        if (vault.lockedBonds.some((x) => x.bondId === bondId)) continue;
        const kind: MetaLegacyLockedBond['kind'] =
          score <= -55 ? 'blood_rivalry' : score >= 85 ? 'eternal_bond' : 'sworn_oath';
        vault.lockedBonds.push({
          bondId,
          personAId: a.id,
          personAName: a.name,
          personBId: b.id,
          personBName: b.name,
          kind,
          storyLine:
            kind === 'blood_rivalry'
              ? `${a.name} and ${b.name} parted as bitter rivals at ${state.colonyName}.`
              : `${a.name} and ${b.name} forged an unbroken bond at ${state.colonyName}.`,
          originColonyName: state.colonyName,
        });
        addedBonds += 1;
        if (addedBonds >= 3) break;
      }
    }
    if (addedBonds >= 3) break;
  }

  // 4. Record campaign metadata
  if (!vault.campaignsRecorded.some((c) => c.runId === runId)) {
    vault.campaignsRecorded.push({
      runId,
      colonyName: state.colonyName,
      challengeCode,
      daysSurvived: Math.max(1, Math.floor(state.day)),
      endingKind: options?.endingKind ?? (state.victory ? 'victory' : 'chronicle_snapshot'),
    });
  }

  vault.updatedAtWorldDay = Math.max(vault.updatedAtWorldDay, today);
  vault.heroes = vault.heroes.slice(-12);
  vault.heirlooms = vault.heirlooms.slice(-12);
  vault.lockedBonds = vault.lockedBonds.slice(-12);
  vault.campaignsRecorded = vault.campaignsRecorded.slice(-10);

  const ok = saveMetaLegacyVault(vault);
  return { ok, vault, addedHeroes, addedHeirlooms, addedBonds, challengeCode };
}

/**
 * Single-custody atomic heirloom claim across campaigns: guarantees an heirloom
 * artifact/blueprint can NEVER be duplicated across or within the same run.
 */
export function claimMetaLegacyHeirloomInRun(
  vault: MetaLegacyVaultV1,
  heirloomId: string,
  targetRunId: string
): { ok: boolean; reason?: string; heirloom?: MetaLegacyHeirloom } {
  const cleanRun = targetRunId.trim();
  if (!cleanRun) return { ok: false, reason: 'invalid_target_run_id' };
  const h = vault.heirlooms.find((x) => x.heirloomId === heirloomId);
  if (!h) return { ok: false, reason: 'heirloom_not_found' };
  if (h.provenanceHolderRunId === cleanRun || h.claimedInRunIds.includes(cleanRun)) {
    return { ok: false, reason: 'heirloom_already_claimed_in_run' };
  }
  h.provenanceHolderRunId = cleanRun;
  h.claimedInRunIds.push(cleanRun);
  saveMetaLegacyVault(vault);
  return { ok: true, heirloom: h };
}

/**
 * Deterministically samples cross-run reappearances from `rimfront_meta_legacy_v1`
 * for a new campaign: visitors, myths, and discoverable heirloom blueprints.
 * Strictly zero free combat power and zero item duplication!
 */
export function sampleMetaLegacyEncountersForNewRun(
  state: GameState,
  vaultOverride?: MetaLegacyVaultV1
): MetaLegacyRunEncounterSeed {
  const vault = vaultOverride ?? loadMetaLegacyVault();
  const seed = Math.max(1, Math.floor(state.mapSeed ?? 18001));
  const currentRunId = state.colonyId || `run_${seed}_${state.day}`;

  const eligibleHeroes = vault.heroes.filter((h) => !h.canonicalId.startsWith(`hero_${currentRunId}_`));
  const visitingHeroes: MetaLegacyRunEncounterSeed['visitingHeroes'] = [];
  if (eligibleHeroes.length > 0) {
    const startIdx = stableHash32(`heroes:${seed}`) % eligibleHeroes.length;
    const count = Math.min(2, eligibleHeroes.length);
    for (let i = 0; i < count; i++) {
      const hero = eligibleHeroes[(startIdx + i) % eligibleHeroes.length];
      const appearanceKind: 'inn_traveller' | 'world_rumor' | 'monument_myth' =
        hero.fate === 'fallen_myth'
          ? 'monument_myth'
          : i === 0
            ? 'inn_traveller'
            : 'world_rumor';
      const scarText = hero.scars.length > 0 ? ` (${hero.scars[0]})` : '';
      visitingHeroes.push({
        hero,
        appearanceKind,
        introLine:
          appearanceKind === 'monument_myth'
            ? `Caravan songs still remember ${hero.name}${scarText} of ${hero.originColonyName}: ${hero.deeds[0] ?? 'stood the frontier'}.`
            : `${hero.name}${scarText}, veteran of ${hero.originColonyName}, travels these roads sharing craft stories.`,
      });
    }
  }

  // Only sample heirlooms not already claimed in this run (zero duplication!)
  const eligibleHeirlooms = vault.heirlooms.filter(
    (h) => h.provenanceHolderRunId !== currentRunId && !h.claimedInRunIds.includes(currentRunId)
  );
  const discoverableHeirlooms: MetaLegacyRunEncounterSeed['discoverableHeirlooms'] = [];
  if (eligibleHeirlooms.length > 0) {
    const idx = stableHash32(`heirlooms:${seed}`) % eligibleHeirlooms.length;
    const heirloom = eligibleHeirlooms[idx];
    discoverableHeirlooms.push({
      heirloom,
      discoveryHook: `Rumors place "${heirloom.label}" (forged by ${heirloom.makerName} of ${heirloom.originColonyName}) along a distant ruin or trader dossier — must be earned, never granted free.`,
    });
  }

  const eligibleBonds = vault.lockedBonds.filter((b) => !b.bondId.startsWith(`bond_${currentRunId}_`));
  const echoedBonds: MetaLegacyRunEncounterSeed['echoedBonds'] = [];
  if (eligibleBonds.length > 0) {
    const idx = stableHash32(`bonds:${seed}`) % eligibleBonds.length;
    const bond = eligibleBonds[idx];
    echoedBonds.push({
      bond,
      hearthsideStory: bond.storyLine || `Settlers recall the ${bond.kind.replace(/_/g, ' ')} of ${bond.personAName} and ${bond.personBName}.`,
    });
  }

  return {
    sourceCampaignCount: vault.campaignsRecorded.length,
    visitingHeroes,
    discoverableHeirlooms,
    echoedBonds,
    zeroFreeCombatPowerGuaranteed: true,
    zeroItemDuplicationGuaranteed: true,
  };
}

// ============================================================================
// Wave 13 (Track 3): Safe Surplus Autopilot Scouting Cooldown & Knowledge
// ============================================================================

/**
 * Pure read-only lookup for autonomous scouting state (never lazily mutates `state`).
 */
export function getAutonomousScoutingState(
  state: GameState
): AutonomousScoutingState | undefined {
  const s = state as GameStateWithGeopoliticsLegacy17;
  return s.geopoliticsLegacy17?.autonomousScouting;
}

/**
 * Checks whether at least `minCooldownDays` have elapsed on both colony day and
 * persistent World Day since the last autonomous scout dispatch.
 */
export function isAutonomousScoutCooldownReady(
  state: GameState,
  minCooldownDays = 4
): boolean {
  const scoutState = getAutonomousScoutingState(state);
  if (!scoutState || scoutState.lastDispatchDay <= -900) return true;
  const colElapsed = (state.day ?? 1) - scoutState.lastDispatchDay;
  const worldElapsed = getWorldDay(state) - scoutState.lastDispatchWorldDay;
  return colElapsed >= minCooldownDays && worldElapsed >= minCooldownDays;
}

/**
 * Persists an autonomous scout dispatch in `geopoliticsLegacy17.autonomousScouting`.
 */
export function recordAutonomousScoutDispatch(
  state: GameState,
  expeditionId: string,
  nodeId: string
): AutonomousScoutingState {
  const mod = ensureGeopoliticsLegacy17(state);
  const existing = mod.autonomousScouting ?? {
    lastDispatchDay: -999,
    lastDispatchWorldDay: -999,
    totalDispatches: 0,
    totalResolved: 0,
    recentNodes: [],
  };
  existing.lastDispatchDay = Math.max(1, Math.floor(state.day ?? 1));
  existing.lastDispatchWorldDay = getWorldDay(state);
  existing.activeAutonomousExpId = expeditionId;
  existing.totalDispatches += 1;
  if (!existing.recentNodes.includes(nodeId)) {
    existing.recentNodes.push(nodeId);
    if (existing.recentNodes.length > 8) {
      existing.recentNodes = existing.recentNodes.slice(-8);
    }
  }
  mod.autonomousScouting = existing;
  return existing;
}

/**
 * Persists autonomous expedition dilemma resolution and records compact scout
 * map knowledge (bounded so save snapshots remain well below 120 KB).
 */
export function recordAutonomousScoutResolution(
  state: GameState,
  params: {
    expeditionId: string;
    nodeId: string;
    nodeName: string;
    scoutPawnId?: string;
    scoutName?: string;
    unlockedNextId?: string;
    hazardNote?: string;
  }
): AutonomousScoutingState {
  const mod = ensureGeopoliticsLegacy17(state);
  const existing = mod.autonomousScouting ?? {
    lastDispatchDay: Math.max(1, Math.floor(state.day ?? 1)),
    lastDispatchWorldDay: getWorldDay(state),
    totalDispatches: 1,
    totalResolved: 0,
    recentNodes: [],
  };
  if (existing.activeAutonomousExpId === params.expeditionId) {
    delete existing.activeAutonomousExpId;
  }
  existing.totalResolved += 1;
  if (!existing.recentNodes.includes(params.nodeId)) {
    existing.recentNodes.push(params.nodeId);
    if (existing.recentNodes.length > 8) {
      existing.recentNodes = existing.recentNodes.slice(-8);
    }
  }
  mod.autonomousScouting = existing;

  // Record bounded ScoutMapKnowledge if not already recorded for this site
  if (
    params.scoutPawnId &&
    !mod.scoutKnowledge.some((k) => k.siteId === params.nodeId)
  ) {
    mod.scoutKnowledge.push({
      id: nextId(mod, 'scout_know'),
      scoutPawnId: params.scoutPawnId,
      scoutName: params.scoutName ?? 'Scout',
      siteId: params.nodeId,
      siteName: params.nodeName,
      learnedWorldDay: getWorldDay(state),
      routeClarity: 85,
      hazardNotes: params.hazardNote ? [params.hazardNote.slice(0, 90)] : [],
      sharedWithPawnIds: [],
      unlockedFollowUpSiteIds: params.unlockedNextId ? [params.unlockedNextId] : [],
    });
    if (mod.scoutKnowledge.length > 12) {
      mod.scoutKnowledge = mod.scoutKnowledge.slice(-12);
    }
  }

  return existing;
}

// ============================================================================
// Wave 19 (Track 2): Dynamic Faction Frontline Events (<= 6 Bounded Dispatches)
// ============================================================================

const MAX_WORLD_FRONTLINE_EVENTS = 6;
const FRONTLINE_EVENT_INTERVAL_DAYS = 4;

export interface StepWorldFrontlineEventsOptions {
  force?: boolean;
  kind?: WorldFrontlineEventKind;
}

export interface StepWorldFrontlineEventsResult {
  triggered: boolean;
  worldDay: number;
  event: WorldFrontlineEvent | null;
  totalEvents: number;
  events: WorldFrontlineEvent[];
}

/**
 * Pure read-only accessor for active external faction frontline events (zero mutations).
 */
export function getWorldFrontlineEvents(state: GameState): WorldFrontlineEvent[] {
  const s = state as GameStateWithGeopoliticsLegacy17;
  const list = s.geopoliticsLegacy17?.frontlineEvents;
  if (!Array.isArray(list)) return [];
  return list.slice(-MAX_WORLD_FRONTLINE_EVENTS).map((item) => ({
    ...item,
    involvedFactions: [...item.involvedFactions],
  }));
}

/**
 * Deterministically simulates distant external faction treaties, regional supply
 * shortages, and border skirmishes on world-day intervals (bounded <= 6 stored
 * entries) and publishes crisp 100% English frontier journalism into `state.worldNews`.
 * Never conjures or deducts player colony resources.
 */
export function stepWorldFrontlineEvents(
  state: GameState,
  options?: StepWorldFrontlineEventsOptions
): StepWorldFrontlineEventsResult {
  const mod = ensureGeopoliticsLegacy17(state);
  ensureDynamicHistfigsAndCorridors(state);
  if (!Array.isArray(mod.frontlineEvents)) mod.frontlineEvents = [];

  const today = getWorldDay(state);
  const lastDay = mod.lastFrontlineEventWorldDay;
  const force = options?.force === true;

  if (!force) {
    if (today < 2) {
      return {
        triggered: false,
        worldDay: today,
        event: null,
        totalEvents: mod.frontlineEvents.length,
        events: getWorldFrontlineEvents(state),
      };
    }
    if (typeof lastDay === 'number' && Number.isFinite(lastDay)) {
      if (today <= lastDay || today - lastDay < FRONTLINE_EVENT_INTERVAL_DAYS) {
        return {
          triggered: false,
          worldDay: today,
          event: null,
          totalEvents: mod.frontlineEvents.length,
          events: getWorldFrontlineEvents(state),
        };
      }
    }
  }

  const seed = Math.max(1, Math.floor(state.mapSeed ?? 19001));
  const rollHash = stableHash32(`${seed}:frontline:${today}:${mod.frontlineEvents.length}`);
  const allKinds: readonly WorldFrontlineEventKind[] = [
    'trade_treaty',
    'regional_shortage',
    'border_clash',
  ];
  const prevKind = mod.frontlineEvents[mod.frontlineEvents.length - 1]?.kind;
  let kind: WorldFrontlineEventKind =
    options?.kind ?? allKinds[rollHash % allKinds.length];
  if (!options?.kind && prevKind && kind === prevKind) {
    kind = allKinds[(allKinds.indexOf(kind) + 1) % allKinds.length];
  }

  const factions = state.factions ?? [];
  const outlander = factions.find((f) => f.kind === 'outlander');
  const guild = factions.find((f) => f.kind === 'guild');
  const pirate = factions.find((f) => f.kind === 'pirate');
  const mech = factions.find((f) => f.kind === 'mech');
  const echoFaction = factions.find(
    (f) => f.isEchoColony && f.strength > 0 && !f.name.includes('Abandoned')
  );

  const outlanderId: FactionId = outlander?.id ?? 'outlander_union';
  const guildId: FactionId = guild?.id ?? 'starfarer_guild';
  const pirateId: FactionId = pirate?.id ?? 'bloodclaw_pirates';
  const mechId: FactionId = mech?.id ?? 'mechanoid_hive';

  const outlanderName = resolveFactionDisplayName(state, outlanderId);
  const guildName = resolveFactionDisplayName(state, guildId);
  const pirateName = resolveFactionDisplayName(state, pirateId);
  const mechName = resolveFactionDisplayName(state, mechId);

  const corridors = mod.corridors;
  const corridor =
    corridors.length > 0
      ? corridors[stableHash32(`${seed}:frontline_cor:${today}`) % corridors.length]
      : undefined;
  const corridorName = corridor?.name ?? 'Timber Basin Road';

  let headline = '';
  let impactSummary = '';
  let involvedFactions: string[] = [];

  if (kind === 'trade_treaty') {
    const partnerA = echoFaction ? echoFaction.name.replace(/\s*\(Legacy\)$/i, '') : outlanderName;
    const partnerB = echoFaction ? (rollHash % 2 === 0 ? guildName : outlanderName) : guildName;
    involvedFactions = [partnerA, partnerB];

    if (corridor) {
      corridor.safetyScore = clamp(corridor.safetyScore + 3, 0, 100);
      corridor.crimeIndex = clamp(corridor.crimeIndex - 2, 0, 100);
      corridor.priceIndexMultiplier = round2(
        clamp(corridor.priceIndexMultiplier - 0.03, 0.82, 1.45)
      );
    }
    mod.treatyModifiers[guildId] = round2(
      clamp((mod.treatyModifiers[guildId] ?? 0) - 0.02, -0.12, 0.12)
    );

    const pactVariants = [
      `Day ${today}: Frontier Dispatch — ${partnerA} and ${partnerB} signed a caravan escort treaty along ${corridorName}, easing regional trade tariffs.`,
      `Day ${today}: Frontier Dispatch — ${partnerA} ratified a seasonal grain-and-steel exchange pact with ${partnerB} across ${corridorName}.`,
      `Day ${today}: Frontier Dispatch — Envoys from ${partnerA} and ${partnerB} opened a joint relay depot on ${corridorName}, steadying frontier freight.`,
    ];
    headline = pactVariants[stableHash32(`${seed}:treaty_txt:${today}`) % pactVariants.length];
    impactSummary = `${corridorName} caravan safety improved and trade tariffs eased.`;
  } else if (kind === 'regional_shortage') {
    const affectedName = rollHash % 2 === 0 ? guildName : outlanderName;
    const shortagePool: ReadonlyArray<{
      resource: ResourceType;
      label: string;
      cause: string;
    }> = [
      { resource: 'steel', label: 'steel', cause: 'collapsed iron shafts stalled ridge smelters' },
      { resource: 'medicine', label: 'medicine', cause: 'a fever wave drained outer clinic stores' },
      { resource: 'wood', label: 'timber', cause: 'storm blowdowns blocked northern logging tracks' },
      { resource: 'meal', label: 'preserved rations', cause: 'early frost thinned highland harvests' },
    ];
    const picked =
      shortagePool[stableHash32(`${seed}:shortage_res:${today}`) % shortagePool.length];
    involvedFactions = [affectedName];

    if (corridor) {
      corridor.priceIndexMultiplier = round2(
        clamp(corridor.priceIndexMultiplier + 0.04, 0.82, 1.45)
      );
      mod.regionalScarcityOverrides[`${corridor.corridorId}:${picked.resource}`] = 0.76;
    }

    headline = `Day ${today}: Frontier Dispatch — ${affectedName} outposts along ${corridorName} reported a regional ${picked.label} shortage after ${picked.cause}.`;
    impactSummary = `${picked.label.charAt(0).toUpperCase()}${picked.label.slice(1)} supply tightened along ${corridorName}.`;
  } else {
    // border_clash
    const defenderName = rollHash % 2 === 0 ? outlanderName : guildName;
    const aggressorName = rollHash % 3 === 0 ? mechName : pirateName;
    involvedFactions = [defenderName, aggressorName];

    const defendersHeld = stableHash32(`${seed}:clash_outcome:${today}`) % 2 === 0;
    if (corridor) {
      if (defendersHeld) {
        corridor.safetyScore = clamp(corridor.safetyScore + 2, 0, 100);
        corridor.crimeIndex = clamp(corridor.crimeIndex - 2, 0, 100);
      } else {
        corridor.safetyScore = clamp(corridor.safetyScore - 3, 0, 100);
        corridor.crimeIndex = clamp(corridor.crimeIndex + 3, 0, 100);
        corridor.priceIndexMultiplier = round2(
          clamp(corridor.priceIndexMultiplier + 0.03, 0.82, 1.45)
        );
      }
    }

    headline = defendersHeld
      ? `Day ${today}: Frontier Dispatch — ${defenderName} patrols repelled ${aggressorName} scouts in a border clash along ${corridorName}, keeping the pass open.`
      : `Day ${today}: Frontier Dispatch — ${aggressorName} warbands clashed with ${defenderName} escorts along ${corridorName}, forcing convoys onto high-ridge detours.`;
    impactSummary = defendersHeld
      ? `${defenderName} held ${corridorName} against ${aggressorName}.`
      : `Border skirmishes raised escort risk along ${corridorName}.`;
  }

  const cleanHeadline = sanitizeWorldDispatchText(headline);
  const event: WorldFrontlineEvent = {
    id: nextId(mod, 'frontline'),
    worldDay: today,
    kind,
    headline: cleanHeadline,
    corridorName,
    involvedFactions,
    impactSummary: sanitizeWorldDispatchText(impactSummary),
  };

  mod.frontlineEvents.push(event);
  if (mod.frontlineEvents.length > MAX_WORLD_FRONTLINE_EVENTS) {
    mod.frontlineEvents = mod.frontlineEvents.slice(-MAX_WORLD_FRONTLINE_EVENTS);
  }
  mod.lastFrontlineEventWorldDay = today;
  pushWorldNews(state, cleanHeadline);

  return {
    triggered: true,
    worldDay: today,
    event,
    totalEvents: mod.frontlineEvents.length,
    events: getWorldFrontlineEvents(state),
  };
}



