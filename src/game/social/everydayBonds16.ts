import { isAtCamp } from '../character/journey';
import { getColonyIndex, isTileIndoors } from '../colonyIndex';
import { WEAPONS } from '../constants';
import { addAlert, getColonyPower, isWithdrawingUnderTruce } from '../engine';
import { createColonist, createInitialLifeStats } from '../mapGen';
import { findPath, isTileWalkable } from '../pathfinding';
import { announce } from '../world/campNews';
import type {
  FactionId,
  GameState,
  Pawn,
  SkillKey,
  StructureType,
  Tile,
} from '../types';
import { addPawnMemory, adjustRelation, getRelation, setSpeechBubble } from './social';

// ============================================================================
// v1.6.0 Everyday Human-Life & Relationship Systems
// Implements all 14 1.6.0 Everyday Bonds RFs from KERJA-GEMINI.csv:
// - RF-016: Non-disruptive campfire voice/reason gatherings
// - RF-027: Opening human moments with Rex, personal tools, safe-spots,
//           competing needs, delayed reactions, and remembered personal goals
// - RF-108 & RF-181: Multi-stage Sari story arc (newcomer learning -> hearth
//           stove -> patient soup -> backup power -> apprentice -> tavern ->
//           recipe/debt inheritance -> named successor) with failure adaptation
// - RF-124: Last-bed contention, yielding gratitude/debt, real bed expansion
// - RF-129: Eyewitness food-portion misunderstanding & mid-story save safety
// - RF-130: Dining-partner absence (away vs dead) without false grief/memorial
// - RF-191: Cross-linked integrated life-web with verified evidence
// - RF-199: Newcomer welcome, non-duplicating bed allocation, tour, first bond
// - RF-218: Cross-household reciprocity & favors diverging two runs
// - RF-223: Deterioration behavioral shifts vs thriving deadline breakthroughs
// - RF-224: Captive release/ransom/recruitment by treatment, trust & readiness
// - RF-242: Titles, cultural tensions, mentoring duties & lineage inheritance
// - RF-280: Hygiene, crowding & rest-space quality -> stress & illness risk
// ============================================================================

export const OPENING_SESSION_WINDOW_SEC = 1800; // 30-minute default opening budget

// ----------------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------------

// RF-016
export type GatheringExclusionReason =
  | 'active_patient'
  | 'tending_doctor'
  | 'emergency_responder'
  | 'away_or_unavailable';

export interface GatheringExcludedEntry {
  pawnId: string;
  pawnName: string;
  reason: GatheringExclusionReason;
  preservedJobType: Pawn['job']['type'];
}

export interface GatheringParticipant {
  pawnId: string;
  pawnName: string;
  seatX: number;
  seatY: number;
  pathLength: number;
  walkedToFire: boolean;
}

export interface GatheringBallot {
  voterId: string;
  voterName: string;
  choice: string;
  reason: string;
  day: number;
  spokenLine: string;
}

export interface CampfireGathering {
  id: string;
  topic: string;
  options: string[];
  day: number;
  anchorX: number;
  anchorY: number;
  anchorType: 'campfire' | 'table' | 'hearth_fallback';
  status: 'open' | 'closed';
  participants: GatheringParticipant[];
  excluded: GatheringExcludedEntry[];
  ballots: GatheringBallot[];
  tallies: Record<string, number>;
  winner?: string;
}

// RF-027
export type OpeningWindowKey =
  | 'rex_tool_moment'
  | 'safe_spot_choice'
  | 'competing_needs'
  | 'delayed_reaction'
  | 'personal_goal';

export interface SafeSpotCandidate {
  id: string;
  label: string;
  x: number;
  y: number;
  coverScore: number;
  warmthScore: number;
  sightScore: number;
  tradeoffNote: string;
}

export interface CompetingNeedsDilemma {
  needA: string;
  needB: string;
  chosenNeed: string;
  deferredNeed: string;
  urgencyA: number;
  urgencyB: number;
  rationale: string;
  atSec: number;
}

export interface DelayedHumanReaction {
  id: string;
  sourceWindow: Exclude<OpeningWindowKey, 'delayed_reaction'>;
  actorId: string;
  actorName: string;
  spokenText: string;
  moodDelta: number;
  atSec: number;
}

export interface PersonalGoalRecord {
  id: string;
  pawnId: string;
  pawnName: string;
  title: string;
  anchoredMemory: string;
  targetSkill: SkillKey;
  status: 'active' | 'fulfilled' | 'deferred';
  setAtSec: number;
  fulfilledAtSec?: number;
}

export interface OpeningHumanArc {
  id: string;
  startedAtSec: number;
  protagonistId: string;
  rexId?: string;
  personalTool: string;
  rexInteraction?: {
    style: 'warm' | 'strict';
    toolName: string;
    atSec: number;
    observableCue: string;
  };
  safeSpotOptions: SafeSpotCandidate[];
  chosenSafeSpotId?: string;
  safeSpotAtSec?: number;
  competingNeeds?: CompetingNeedsDilemma;
  delayedReactions: DelayedHumanReaction[];
  personalGoal?: PersonalGoalRecord;
}

// RF-108 & RF-181
export type SariArcStage =
  | 'newcomer_learning'
  | 'hearth_stove'
  | 'patient_soup_recipe'
  | 'backup_power_resilience'
  | 'teaching_apprentice'
  | 'tavern_opening'
  | 'recipe_debt_inheritance'
  | 'named_successor';

export const SARI_STAGE_ORDER: readonly SariArcStage[] = [
  'newcomer_learning',
  'hearth_stove',
  'patient_soup_recipe',
  'backup_power_resilience',
  'teaching_apprentice',
  'tavern_opening',
  'recipe_debt_inheritance',
  'named_successor',
] as const;

export interface SariPlanAdaptation {
  stage: SariArcStage;
  day: number;
  failedCondition: string;
  adaptedPlan: string;
  resolved: boolean;
}

export interface TavernDebtEntry {
  id: string;
  debtorId: string;
  debtorName: string;
  amountSilver: number;
  note: string;
  recordedDay: number;
  status: 'open' | 'repaid' | 'forgiven';
  settledDay?: number;
  settledById?: string;
}

export interface SariStoryArc {
  id: string;
  protagonistId: string;
  protagonistName: string;
  currentStage: SariArcStage;
  completedStages: SariArcStage[];
  teacherId?: string;
  learnedTechnique?: string;
  stovePos?: { x: number; y: number; structure: 'stove' | 'campfire' };
  signatureRecipeName?: string;
  soupPatientId?: string;
  backupPowerVerified: boolean;
  techProgressRecorded: string[];
  apprenticeId?: string;
  apprenticeLessons: number;
  tavernName?: string;
  tavernPos?: { x: number; y: number };
  tavernOpen: boolean;
  tavernSilver: number;
  debtLedger: TavernDebtEntry[];
  heirloomRecipes: string[];
  inheritedOnDay?: number;
  successorId?: string;
  successorName?: string;
  adaptations: SariPlanAdaptation[];
  chronicle: string[];
}

// RF-124
export interface BedContentionRecord {
  id: string;
  day: number;
  freeBedsBefore: number;
  candidateAId: string;
  candidateBId: string;
  outcome: 'yielded_last_bed' | 'both_assigned_beds' | 'no_bed_available';
  bedRecipientId?: string;
  yieldedById?: string;
  bedTile?: { x: number; y: number };
  secondBedTile?: { x: number; y: number };
  gratitudeDebtAmount: number;
  expansionPrompted: boolean;
  targetBedCount: number;
  expansionFulfilled: boolean;
  expansionFulfilledDay?: number;
  reason: string;
}

// RF-129
export type PortionMisunderstandingStage =
  | 'witnessed_carry'
  | 'intent_questioned'
  | 'patient_inspected'
  | 'retracted_repaired'
  | 'confirmed_misuse';

export interface PortionMisunderstandingArc {
  id: string;
  day: number;
  witnessId: string;
  witnessName: string;
  carrierId: string;
  carrierName: string;
  patientId?: string;
  patientName?: string;
  stage: PortionMisunderstandingStage;
  witnessTestimony: string;
  carrierTestimony?: string;
  patientVerifiedSick: boolean;
  portionReachedPatient: boolean;
  baselineOpinion: number;
  opinionAfterSuspicion: number;
  opinionAfterResolution?: number;
  accusationRetracted: boolean;
  trustRepaired: boolean;
  notes: string[];
}

// RF-130
export type DiningHabitMode =
  | 'shared_table'
  | 'saving_seat_awaiting_return'
  | 'mourning_empty_chair'
  | 'reunited';

export interface DiningPairHabit {
  id: string;
  pawnAId: string;
  pawnBId: string;
  tableX: number;
  tableY: number;
  seatA: { x: number; y: number };
  seatB: { x: number; y: number };
  sharedMeals: number;
  lastSharedDay: number;
  habitByPawn: Record<
    string,
    {
      mode: DiningHabitMode;
      preferredSeat: { x: number; y: number };
      emptySeatKeptOpen: boolean;
      deathGriefTriggered: boolean;
      falseMemorialCreated: boolean;
      hallucinatedLivingPartner: boolean;
      lastEvaluatedDay: number;
      note: string;
    }
  >;
}

// RF-191
export type LifeWebDomain =
  | 'rivalry'
  | 'secret'
  | 'marriage'
  | 'bereavement'
  | 'inheritance'
  | 'election'
  | 'peace_initiative'
  | 'crop_failure_conflict'
  | 'untaught_legacy';

export const CORE_LIFE_WEB_DOMAINS: readonly LifeWebDomain[] = [
  'rivalry',
  'secret',
  'marriage',
  'bereavement',
  'inheritance',
  'election',
  'peace_initiative',
] as const;

export interface LifeWebNode {
  id: string;
  domain: LifeWebDomain;
  day: number;
  actorIds: string[];
  witnessIds: string[];
  causedByEventIds: string[];
  summary: string;
  opinionShift: number;
  resolved?: boolean;
}

// RF-199
export type RecruitmentPathway =
  | 'wayfarer'
  | 'rescue'
  | 'prisoner_recruit'
  | 'trader_join'
  | 'birth_coming_of_age';

export interface NewcomerOnboardingRecord {
  id: string;
  newcomerId: string;
  newcomerName: string;
  pathway: RecruitmentPathway;
  startedDay: number;
  greeterId?: string;
  greeted: boolean;
  bedStatus: 'claimed_existing' | 'kept_existing' | 'queued_need_bed';
  bedTile?: { x: number; y: number };
  workplaceTourDone: boolean;
  workplaceStructure?: StructureType | 'grow_zone';
  workplaceTile?: { x: number; y: number };
  firstBondPartnerId?: string;
  firstBondOpinion?: number;
  completed: boolean;
}

// RF-218
export type HouseholdFavorKind =
  | 'food_share'
  | 'harvest_help'
  | 'sick_care'
  | 'fuel_loan'
  | 'shelter_host';

export interface HouseholdProfile {
  id: string;
  name: string;
  memberIds: string[];
  pantryReserve: number;
  solidarityScore: number;
  favorsGiven: number;
  favorsReceived: number;
  favorsRepaid: number;
  favorsDefaulted: number;
}

export interface HouseholdFavor {
  id: string;
  fromHouseholdId: string;
  toHouseholdId: string;
  kind: HouseholdFavorKind;
  value: number;
  day: number;
  status: 'owed' | 'repaid' | 'defaulted';
  repaidDay?: number;
  repaymentKind?: HouseholdFavorKind;
}

export interface LeanSeasonResult {
  day: number;
  severity: number;
  pooledAidUnits: number;
  householdsSustained: number;
  householdsDistressed: number;
  averageSolidarity: number;
  moraleDelta: number;
  survivalRate: number;
}

// RF-223
export type BehavioralShiftKind =
  | 'steady'
  | 'withdrawal'
  | 'irritable_friction'
  | 'protective_vigilance'
  | 'exhausted_slump';

export type BreakthroughGoalKind =
  | 'masterwork_tool'
  | 'community_feast'
  | 'clinic_protocol'
  | 'hearth_upgrade';

export interface BehavioralConditionReport {
  pawnId: string;
  day: number;
  physicalScore: number;
  relationalScore: number;
  shift: BehavioralShiftKind;
  causes: string[];
  workSpeedModifier: number;
  socialFrictionDelta: number;
  eligibleForBreakthrough: boolean;
}

export interface ConstructiveBreakthrough {
  id: string;
  pawnId: string;
  pawnName: string;
  goal: BreakthroughGoalKind;
  title: string;
  createdDay: number;
  deadlineDay: number;
  workRequired: number;
  workDone: number;
  neglectedDutiesCount: number;
  neglectRiskLevel: 'low' | 'moderate' | 'high';
  status: 'active' | 'completed' | 'expired' | 'abandoned';
  completedDay?: number;
  rewardSummary?: string;
}

// RF-224
export type CaptiveNegotiationOption = 'release' | 'ransom' | 'recruit';

export interface CaptiveRecord {
  pawnId: string;
  pawnName: string;
  originFactionId: FactionId;
  capturedDay: number;
  hasPrisonBed: boolean;
  treatmentScore: number; // 0..100
  trustScore: number; // -100..100
  mealsProvided: number;
  medicalTends: number;
  abuseIncidents: number;
  neglectIncidents: number;
  status: 'held' | 'released' | 'ransomed' | 'recruited';
  postReleaseTrust?: number;
  integrationStage?: 'probation' | 'trusted_member';
  integrationProgress?: number; // 0..100
  resolvedDay?: number;
  history: string[];
}

// RF-242
export type CivicTitleKind =
  | 'hearth_warden'
  | 'route_marshal'
  | 'granary_steward'
  | 'elder_chronicler';

export type CulturalValueAxis =
  | 'hospitality_vs_caution'
  | 'tradition_vs_innovation'
  | 'communal_vs_private';

export interface CivicTitleRecord {
  id: string;
  kind: CivicTitleKind;
  label: string;
  holderId: string;
  holderName: string;
  conferredDay: number;
  crossTownObligations: string[];
  obligationsFulfilled: number;
  obligationsNeglected: number;
  mentoringDutiesRequired: number;
  mentoringDutiesCompleted: number;
  culturalTenet: string;
  legitimacy: number; // 0..100
  lineageChain: Array<{
    holderId: string;
    holderName: string;
    fromDay: number;
    toDay?: number;
    preparedTransition: boolean;
  }>;
  active: boolean;
}

export interface CulturalTensionRecord {
  id: string;
  day: number;
  pawnAId: string;
  pawnBId: string;
  axis: CulturalValueAxis;
  positionA: string;
  positionB: string;
  tensionScore: number;
  resolution?: 'compromise' | 'uphold_tradition' | 'adopt_reform';
  outcomeNote?: string;
}

// RF-280
export type WorkActivityKind = 'kitchen' | 'infirmary' | 'workshop' | 'dormitory';

export interface SpaceQualityAssessment {
  zoneId: string;
  label: string;
  activity: WorkActivityKind;
  day: number;
  hygieneScore: number; // 0..100
  crowdingScore: number; // 0..100 (higher = more crowded)
  restSpaceQuality: number; // 0..100
  workerStressDelta: number;
  illnessRisk: number; // 0..1
  contagionRisk: number; // 0..1
  recoveryMultiplier: number; // 0.5..1.5
  tileCount: number;
  occupantCount: number;
}

// Wave 15: Multi-Generation Family Legacy, Mentorship & Heirloom Naming
export type FamilyLifeStage = 'child' | 'youth' | 'adult' | 'elder';

export type FamilyLineageRole = 'parent' | 'mentor' | 'ward' | 'heir' | 'spouse' | 'child';

export type PawnWithFamilyMeta = Pawn & {
  generation?: number;
  lifeStage?: FamilyLifeStage;
  parentIds?: string[];
  heirloomWeaponName?: string;
};

export interface FamilyLineageMilestone {
  id: string;
  day: number;
  kind: 'kinship_oath' | 'hearth_mentorship' | 'heirloom_named' | 'frontier_birth';
  role: FamilyLineageRole;
  actorId: string;
  actorName: string;
  relatedIds: string[];
  relatedNames: string[];
  generation: number;
  summary: string;
}

export interface NamedFamilyHeirloom {
  id: string;
  day: number;
  houseName: string;
  itemName: string;
  baseItem: string;
  ownerId: string;
  ownerName: string;
  partnerId: string;
  partnerName: string;
  affinityAtNaming: number;
}

export interface FamilyLineageMemberRecord {
  pawnId: string;
  name: string;
  generation: number;
  lifeStage: FamilyLifeStage;
  parentIds: string[];
  mentorId?: string;
  wardIds: string[];
  heirId?: string;
  houseName: string;
  joinedDay: number;
}

export interface MentorshipPairRecord {
  mentorId: string;
  mentorName: string;
  learnerId: string;
  learnerName: string;
  skill: SkillKey;
  sessions: number;
  totalXpShared: number;
  lastSessionDay: number;
}

export interface FamilyLegacyStore {
  lastStepDay: number;
  lastMentorshipDay: number;
  lastBirthDay: number;
  familyGrowthOptIn?: boolean;
  members: Record<string, FamilyLineageMemberRecord>;
  mentorshipPairs: MentorshipPairRecord[];
  heirlooms: NamedFamilyHeirloom[];
  familyLineage: FamilyLineageMilestone[];
}

export interface FamilyLegacyStepOptions {
  allowFamilyGrowth?: boolean;
}

export interface FamilyTreeGroupSummary {
  id: string;
  houseName: string;
  spouseIds: string[];
  spouseNames: string[];
  childIds: string[];
  childNames: string[];
  heirId?: string;
  heirName?: string;
  heirloomNames: string[];
  highestGeneration: number;
}

export interface FamilyTreeGenerationBucket {
  generation: number;
  count: number;
  livingCount: number;
  members: Array<{
    pawnId: string;
    name: string;
    lifeStage: FamilyLifeStage;
    parentIds: string[];
    alive: boolean;
  }>;
}

export interface FamilyTreeSummary {
  totalFamilies: number;
  highestGeneration: number;
  generationCounts: Record<number, number>;
  lifeStageCounts: Record<FamilyLifeStage, number>;
  families: FamilyTreeGroupSummary[];
  generations: FamilyTreeGenerationBucket[];
  mentorshipPairs: MentorshipPairRecord[];
  heirlooms: NamedFamilyHeirloom[];
  recentMilestones: FamilyLineageMilestone[];
  headline: string;
}

export interface FamilyLegacyStepResult {
  day: number;
  kinshipOathsRecorded: number;
  mentorshipSessions: number;
  heirloomsNamed: number;
  childBornId?: string;
  childBornName?: string;
  birthBlockedReason?: string;
  summary: FamilyTreeSummary;
}

// Master store
export interface EverydayBonds16State {
  version: 1;
  serial: number;
  gatherings: CampfireGathering[];
  openingArcs: OpeningHumanArc[];
  sariArcs: SariStoryArc[];
  bedContentions: BedContentionRecord[];
  portionArcs: PortionMisunderstandingArc[];
  diningHabits: DiningPairHabit[];
  lifeWeb: LifeWebNode[];
  onboardings: NewcomerOnboardingRecord[];
  households: HouseholdProfile[];
  householdFavors: HouseholdFavor[];
  leanSeasonHistory: LeanSeasonResult[];
  behavioralReports: BehavioralConditionReport[];
  breakthroughs: ConstructiveBreakthrough[];
  captives: Record<string, CaptiveRecord>;
  titles: CivicTitleRecord[];
  culturalTensions: CulturalTensionRecord[];
  spaceAssessments: SpaceQualityAssessment[];
  familyLegacy?: FamilyLegacyStore;
}

type GameStateWithEverydayBonds16 = GameState & {
  everydayBonds16?: EverydayBonds16State;
};

// ----------------------------------------------------------------------------
// State Factory & Helpers
// ----------------------------------------------------------------------------

export function createFamilyLegacyStore(): FamilyLegacyStore {
  return {
    lastStepDay: 0,
    lastMentorshipDay: 0,
    lastBirthDay: 0,
    members: {},
    mentorshipPairs: [],
    heirlooms: [],
    familyLineage: [],
  };
}

export function createEverydayBonds16State(): EverydayBonds16State {
  return {
    version: 1,
    serial: 0,
    gatherings: [],
    openingArcs: [],
    sariArcs: [],
    bedContentions: [],
    portionArcs: [],
    diningHabits: [],
    lifeWeb: [],
    onboardings: [],
    households: [],
    householdFavors: [],
    leanSeasonHistory: [],
    behavioralReports: [],
    breakthroughs: [],
    captives: {},
    titles: [],
    culturalTensions: [],
    spaceAssessments: [],
    familyLegacy: createFamilyLegacyStore(),
  };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function isValidEverydayBonds16State(candidate: unknown): candidate is EverydayBonds16State {
  if (!isPlainObject(candidate)) return false;
  const c = candidate as Partial<EverydayBonds16State>;
  return (
    c.version === 1 &&
    typeof c.serial === 'number' &&
    Number.isSafeInteger(c.serial) &&
    c.serial >= 0 &&
    Array.isArray(c.gatherings) &&
    Array.isArray(c.openingArcs) &&
    Array.isArray(c.sariArcs) &&
    Array.isArray(c.bedContentions) &&
    Array.isArray(c.portionArcs) &&
    Array.isArray(c.diningHabits) &&
    Array.isArray(c.lifeWeb) &&
    Array.isArray(c.onboardings) &&
    Array.isArray(c.households) &&
    Array.isArray(c.householdFavors) &&
    Array.isArray(c.leanSeasonHistory) &&
    Array.isArray(c.behavioralReports) &&
    Array.isArray(c.breakthroughs) &&
    isPlainObject(c.captives) &&
    Array.isArray(c.titles) &&
    Array.isArray(c.culturalTensions) &&
    Array.isArray(c.spaceAssessments)
  );
}

export function getEverydayBonds16State(state: GameState): EverydayBonds16State {
  const holder = state as GameStateWithEverydayBonds16;
  if (isValidEverydayBonds16State(holder.everydayBonds16)) {
    return holder.everydayBonds16;
  }
  const created = createEverydayBonds16State();
  holder.everydayBonds16 = created;
  return created;
}

function nextId(store: EverydayBonds16State, prefix: string): string {
  store.serial += 1;
  return `${prefix}_${store.serial}`;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function wholeNonNeg(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

function findPawn(state: GameState, id?: string): Pawn | undefined {
  return id ? state.pawns.find((p) => p.id === id) : undefined;
}

function upsertThought(
  pawn: Pawn,
  id: string,
  label: string,
  moodDelta: number,
  durationSec: number,
  now: number
): void {
  const existing = pawn.thoughts.find((t) => t.id === id);
  if (existing) {
    existing.label = label;
    existing.moodDelta = moodDelta;
    existing.expiresAt = now + durationSec;
  } else {
    pawn.thoughts.push({ id, label, moodDelta, expiresAt: now + durationSec });
  }
}

function inBounds(state: GameState, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < state.width && y < state.height;
}

function getTileSafe(state: GameState, x: number, y: number): Tile | null {
  if (!inBounds(state, x, y)) return null;
  return state.tiles[y]?.[x] ?? null;
}

function findStructuresOfType(state: GameState, types: StructureType[]): Tile[] {
  const set = new Set<string>(types);
  const out: Tile[] = [];
  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < state.width; x++) {
      const tile = row[x];
      if (tile?.structure && set.has(tile.structure.type)) {
        out.push(tile);
      }
    }
  }
  return out;
}

function isPawnSickOrInjured(state: GameState, p: Pawn): boolean {
  if (p.dead) return false;
  if (p.downed || p.bleeding > 0) return true;
  if (p.hp < p.maxHp * 0.72) return true;
  if (p.illness && p.illness.severity >= 0.25) return true;
  if (p.medicalRecoveryUntil && p.medicalRecoveryUntil > state.gameTime) return true;
  const tile = getTileSafe(state, Math.floor(p.x), Math.floor(p.y));
  if (p.job.type === 'sleep' && tile?.structure?.type === 'med_bed') return true;
  return false;
}

// ============================================================================
// 1. RF-016: Non-Disruptive Voice/Reason Gatherings
// ============================================================================

export function classifyGatheringEligibility(
  state: GameState,
  pawn: Pawn
): { eligible: boolean; reason?: GatheringExclusionReason } {
  if (pawn.faction !== 'colony' || pawn.dead || !isAtCamp(pawn)) {
    return { eligible: false, reason: 'away_or_unavailable' };
  }
  // Active patients are strictly excluded and never interrupted.
  if (
    pawn.downed ||
    pawn.bleeding > 0 ||
    pawn.hp < pawn.maxHp * 0.65 ||
    (pawn.illness && pawn.illness.severity >= 0.3) ||
    (pawn.medicalRecoveryUntil !== undefined && pawn.medicalRecoveryUntil > state.gameTime)
  ) {
    return { eligible: false, reason: 'active_patient' };
  }
  const standingTile = getTileSafe(state, Math.floor(pawn.x), Math.floor(pawn.y));
  if (pawn.job.type === 'sleep' && standingTile?.structure?.type === 'med_bed') {
    return { eligible: false, reason: 'active_patient' };
  }
  // Tending doctors & rescuers are strictly excluded.
  if (pawn.job.type === 'tend' || pawn.job.type === 'rescue') {
    return { eligible: false, reason: 'tending_doctor' };
  }
  // Emergency responders (firefighting, combat, drafted, shelter emergency) are strictly excluded.
  if (
    pawn.drafted ||
    pawn.job.type === 'firefight' ||
    pawn.job.type === 'attack' ||
    pawn.job.type === 'shelter' ||
    Boolean(pawn.fireCall && state.gameTime - pawn.fireCall.time <= 45)
  ) {
    return { eligible: false, reason: 'emergency_responder' };
  }
  return { eligible: true };
}

function findGatheringAnchor(
  state: GameState,
  explicit?: { x: number; y: number }
): { x: number; y: number; anchorType: 'campfire' | 'table' | 'hearth_fallback' } {
  if (explicit && inBounds(state, explicit.x, explicit.y)) {
    const t = getTileSafe(state, explicit.x, explicit.y);
    const anchorType =
      t?.structure?.type === 'campfire'
        ? 'campfire'
        : t?.structure?.type === 'table'
          ? 'table'
          : 'hearth_fallback';
    return { x: explicit.x, y: explicit.y, anchorType };
  }
  const campfires = findStructuresOfType(state, ['campfire']);
  if (campfires.length > 0) {
    return { x: campfires[0].x, y: campfires[0].y, anchorType: 'campfire' };
  }
  const tables = findStructuresOfType(state, ['table']);
  if (tables.length > 0) {
    return { x: tables[0].x, y: tables[0].y, anchorType: 'table' };
  }
  return {
    x: Math.floor(state.width / 2),
    y: Math.floor(state.height / 2),
    anchorType: 'hearth_fallback',
  };
}

function findRingSeats(
  state: GameState,
  ax: number,
  ay: number,
  count: number
): Array<{ x: number; y: number }> {
  const offsets: Array<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
    [2, 0],
    [-2, 0],
    [0, 2],
    [0, -2],
  ];
  const seats: Array<{ x: number; y: number }> = [];
  for (const [dx, dy] of offsets) {
    if (seats.length >= count) break;
    const tx = ax + dx;
    const ty = ay + dy;
    const tile = getTileSafe(state, tx, ty);
    if (tile && isTileWalkable(tile, 'colony')) {
      seats.push({ x: tx, y: ty });
    }
  }
  return seats;
}

export function conveneCampfireGathering(
  state: GameState,
  input: {
    topic: string;
    options: string[];
    anchor?: { x: number; y: number };
  }
): { ok: boolean; gathering?: CampfireGathering; reason?: string } {
  const cleanOptions = Array.from(new Set(input.options.map((o) => o.trim()).filter(Boolean)));
  if (!input.topic.trim() || cleanOptions.length < 2) {
    return { ok: false, reason: 'Gathering requires a topic and at least two distinct options.' };
  }
  const store = getEverydayBonds16State(state);
  const anchor = findGatheringAnchor(state, input.anchor);

  const colonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const eligiblePawns: Pawn[] = [];
  const excluded: GatheringExcludedEntry[] = [];

  for (const p of colonists) {
    const check = classifyGatheringEligibility(state, p);
    if (!check.eligible) {
      // Strictly preserve excluded pawns' current job and path untouched.
      excluded.push({
        pawnId: p.id,
        pawnName: p.name,
        reason: check.reason ?? 'away_or_unavailable',
        preservedJobType: p.job.type,
      });
    } else {
      eligiblePawns.push(p);
    }
  }

  const ringSeats = findRingSeats(state, anchor.x, anchor.y, Math.max(eligiblePawns.length, 4));
  const participants: GatheringParticipant[] = [];

  for (let i = 0; i < eligiblePawns.length; i++) {
    const p = eligiblePawns[i];
    const seat = ringSeats[i % Math.max(1, ringSeats.length)] ?? { x: anchor.x, y: anchor.y };
    const path = findPath(state, p.x, p.y, seat.x, seat.y, {
      adjacentOk: true,
      faction: 'colony',
      maxIterations: 400,
    });
    const alreadyNear = Math.abs(Math.floor(p.x) - seat.x) + Math.abs(Math.floor(p.y) - seat.y) <= 1;
    const walkedToFire = alreadyNear || path.length > 0;
    if (walkedToFire) {
      p.path = path;
      p.job = {
        type: 'hearth',
        targetX: seat.x,
        targetY: seat.y,
        label: `Gathering: ${input.topic}`,
      };
      setSpeechBubble(p, '🗣️', state.gameTime, 5, `Walking to fire for ${input.topic}`);
    }
    participants.push({
      pawnId: p.id,
      pawnName: p.name,
      seatX: seat.x,
      seatY: seat.y,
      pathLength: path.length,
      walkedToFire,
    });
  }

  const tallies: Record<string, number> = {};
  for (const opt of cleanOptions) tallies[opt] = 0;

  const gathering: CampfireGathering = {
    id: nextId(store, 'gather'),
    topic: input.topic.trim(),
    options: cleanOptions,
    day: state.day,
    anchorX: anchor.x,
    anchorY: anchor.y,
    anchorType: anchor.anchorType,
    status: 'open',
    participants,
    excluded,
    ballots: [],
    tallies,
  };
  store.gatherings.push(gathering);
  return { ok: true, gathering };
}

export function recordGatheringVote(
  state: GameState,
  gatheringId: string,
  voterId: string,
  choice: string,
  reason: string
): { ok: boolean; ballot?: GatheringBallot; error?: string } {
  const store = getEverydayBonds16State(state);
  const gathering = store.gatherings.find((g) => g.id === gatheringId);
  if (!gathering) return { ok: false, error: 'Gathering not found.' };
  if (gathering.status !== 'open') return { ok: false, error: 'Gathering is already closed.' };
  if (!gathering.options.includes(choice)) {
    return { ok: false, error: 'Vote choice is not on the gathering agenda.' };
  }
  if (!reason.trim()) {
    return { ok: false, error: 'Voice/reason gathering requires a concrete reason.' };
  }
  const pawn = findPawn(state, voterId);
  if (!pawn) return { ok: false, error: 'Voter not found.' };

  // Re-verify live eligibility so a newly injured/tending/drafted colonist is never pulled in.
  const eligibility = classifyGatheringEligibility(state, pawn);
  if (!eligibility.eligible) {
    return {
      ok: false,
      error: `Voter excluded (${eligibility.reason}) to avoid disrupting care or emergency work.`,
    };
  }
  if (!gathering.participants.some((p) => p.pawnId === voterId)) {
    return { ok: false, error: 'Pawn is not an eligible participant of this gathering.' };
  }
  if (gathering.ballots.some((b) => b.voterId === voterId)) {
    return { ok: false, error: 'Voter already cast a ballot in this gathering.' };
  }

  const spokenLine = `${pawn.name} voices "${choice}": ${reason.trim()}`;
  const ballot: GatheringBallot = {
    voterId: pawn.id,
    voterName: pawn.name,
    choice,
    reason: reason.trim(),
    day: state.day,
    spokenLine,
  };
  gathering.ballots.push(ballot);
  gathering.tallies[choice] = (gathering.tallies[choice] ?? 0) + 1;
  setSpeechBubble(pawn, '🗳️', state.gameTime, 5, spokenLine);
  return { ok: true, ballot };
}

export function closeCampfireGathering(
  state: GameState,
  gatheringId: string
): { ok: boolean; winner?: string; gathering?: CampfireGathering; error?: string } {
  const store = getEverydayBonds16State(state);
  const gathering = store.gatherings.find((g) => g.id === gatheringId);
  if (!gathering) return { ok: false, error: 'Gathering not found.' };
  if (gathering.status === 'closed') {
    return { ok: true, winner: gathering.winner, gathering };
  }

  let bestChoice = gathering.options[0];
  let bestCount = -1;
  for (const opt of gathering.options) {
    const cnt = gathering.tallies[opt] ?? 0;
    if (cnt > bestCount) {
      bestCount = cnt;
      bestChoice = opt;
    }
  }
  gathering.status = 'closed';
  gathering.winner = bestCount > 0 ? bestChoice : 'no_quorum';
  const announcer =
    findPawn(state, gathering.ballots[0]?.voterId) ??
    findPawn(state, gathering.participants[0]?.pawnId) ??
    state.pawns.find((p) => p.faction === 'colony' && !p.dead);
  if (announcer) {
    announce(state, {
      actor: announcer,
      category: 'ring',
      title: `Campfire vote: ${gathering.topic}`,
      text: `Outcome: ${gathering.winner} (${gathering.ballots.length} voices, ${gathering.excluded.length} protected on care/emergency duty).`,
      plan: `gathering:${gathering.id}`,
    });
  }
  return { ok: true, winner: gathering.winner, gathering };
}

// ============================================================================
// 2. RF-027: Opening Human Moments (Rex, Tools, Safe-Spot, Competing Needs,
//            Delayed Reactions, Personal Goal within 30m Window)
// ============================================================================

export function initOpeningHumanArc(
  state: GameState,
  input: {
    protagonistId: string;
    personalTool: string;
    rexId?: string;
    startedAtSec?: number;
  }
): { ok: boolean; arc?: OpeningHumanArc; error?: string } {
  const protagonist = findPawn(state, input.protagonistId);
  if (!protagonist || protagonist.dead || protagonist.faction !== 'colony') {
    return { ok: false, error: 'Protagonist must be a living colonist.' };
  }
  const rex = input.rexId
    ? findPawn(state, input.rexId)
    : state.pawns.find((p) => p.faction === 'pet' && !p.dead);
  const store = getEverydayBonds16State(state);

  const px = Math.floor(protagonist.x);
  const py = Math.floor(protagonist.y);
  const safeSpotOptions: SafeSpotCandidate[] = [
    {
      id: 'sheltered_hollow',
      label: 'Sheltered Hollow',
      x: clamp(px - 2, 1, state.width - 2),
      y: clamp(py - 1, 1, state.height - 2),
      coverScore: 84,
      warmthScore: 78,
      sightScore: 48,
      tradeoffNote: 'High wind cover and warmth, narrower horizon sightline.',
    },
    {
      id: 'ridge_lookout',
      label: 'Ridge Lookout',
      x: clamp(px + 3, 1, state.width - 2),
      y: clamp(py + 1, 1, state.height - 2),
      coverScore: 52,
      warmthScore: 55,
      sightScore: 88,
      tradeoffNote: 'Wide early warning sightline, more exposed to cold drafts.',
    },
  ];

  const arc: OpeningHumanArc = {
    id: nextId(store, 'open_arc'),
    startedAtSec: input.startedAtSec ?? state.gameTime,
    protagonistId: protagonist.id,
    rexId: rex?.id,
    personalTool: input.personalTool.trim() || 'field wrench',
    safeSpotOptions,
    delayedReactions: [],
  };
  store.openingArcs.push(arc);
  return { ok: true, arc };
}

export function triggerRexToolMoment(
  state: GameState,
  arcId: string,
  style: 'warm' | 'strict',
  atSec?: number
): { ok: boolean; observableCue?: string; error?: string } {
  const store = getEverydayBonds16State(state);
  const arc = store.openingArcs.find((a) => a.id === arcId);
  if (!arc) return { ok: false, error: 'Opening arc not found.' };
  const protagonist = findPawn(state, arc.protagonistId);
  if (!protagonist || protagonist.dead) return { ok: false, error: 'Protagonist unavailable.' };

  const rex = arc.rexId
    ? findPawn(state, arc.rexId)
    : state.pawns.find((p) => p.faction === 'pet' && !p.dead);
  const rexName = rex?.name ?? 'Rex';
  const timeSec = atSec ?? state.gameTime;
  const observableCue =
    style === 'warm'
      ? `${protagonist.name} laughs and lets ${rexName} carry the ${arc.personalTool} back to camp.`
      : `${protagonist.name} firmly reclaims the ${arc.personalTool} from ${rexName} and pats his head once.`;

  arc.rexId = rex?.id;
  arc.rexInteraction = {
    style,
    toolName: arc.personalTool,
    atSec: timeSec,
    observableCue,
  };

  if (rex) {
    protagonist.bondedPetId = rex.id;
    adjustRelation(state, protagonist.id, rex.id, style === 'warm' ? 14 : 5);
  }
  upsertThought(
    protagonist,
    'rex_tool_moment',
    style === 'warm' ? `Warm moment with ${rexName}` : `Steady discipline with ${rexName}`,
    style === 'warm' ? 7 : 3,
    600,
    state.gameTime
  );
  setSpeechBubble(protagonist, style === 'warm' ? '🐕' : '🔧', state.gameTime, 5, observableCue);
  addPawnMemory(state, protagonist, {
    eventId: `${arc.id}_rex`,
    kind: 'chat',
    otherId: rex?.id,
    otherName: rexName,
    moodDelta: style === 'warm' ? 6 : 2,
    opinionDelta: style === 'warm' ? 10 : 4,
    summary: observableCue,
  });
  return { ok: true, observableCue };
}

export function chooseSafeSpot(
  state: GameState,
  arcId: string,
  spotId: string,
  atSec?: number
): { ok: boolean; chosen?: SafeSpotCandidate; error?: string } {
  const store = getEverydayBonds16State(state);
  const arc = store.openingArcs.find((a) => a.id === arcId);
  if (!arc) return { ok: false, error: 'Opening arc not found.' };
  const spot = arc.safeSpotOptions.find((s) => s.id === spotId);
  if (!spot) return { ok: false, error: 'Safe-spot option does not exist.' };
  const protagonist = findPawn(state, arc.protagonistId);
  if (!protagonist || protagonist.dead) return { ok: false, error: 'Protagonist unavailable.' };

  arc.chosenSafeSpotId = spot.id;
  arc.safeSpotAtSec = atSec ?? state.gameTime;
  setSpeechBubble(protagonist, '⛺', state.gameTime, 5, `Settling near ${spot.label}`);
  addPawnMemory(state, protagonist, {
    eventId: `${arc.id}_spot`,
    kind: 'kept_promise',
    moodDelta: 4,
    opinionDelta: 0,
    summary: `Chose ${spot.label} (${spot.tradeoffNote})`,
  });
  return { ok: true, chosen: spot };
}

export function resolveCompetingNeeds(
  state: GameState,
  arcId: string,
  input: {
    needA: string;
    needB: string;
    chosenNeed: string;
    urgencyA: number;
    urgencyB: number;
    rationale: string;
    atSec?: number;
  }
): { ok: boolean; dilemma?: CompetingNeedsDilemma; error?: string } {
  const store = getEverydayBonds16State(state);
  const arc = store.openingArcs.find((a) => a.id === arcId);
  if (!arc) return { ok: false, error: 'Opening arc not found.' };
  if (input.needA.trim() === input.needB.trim() || !input.needA.trim() || !input.needB.trim()) {
    return { ok: false, error: 'Competing needs must be two distinct personal needs.' };
  }
  if (input.chosenNeed !== input.needA && input.chosenNeed !== input.needB) {
    return { ok: false, error: 'Chosen need must match either needA or needB.' };
  }
  const protagonist = findPawn(state, arc.protagonistId);
  if (!protagonist || protagonist.dead) return { ok: false, error: 'Protagonist unavailable.' };

  const deferredNeed = input.chosenNeed === input.needA ? input.needB : input.needA;
  const dilemma: CompetingNeedsDilemma = {
    needA: input.needA.trim(),
    needB: input.needB.trim(),
    chosenNeed: input.chosenNeed.trim(),
    deferredNeed: deferredNeed.trim(),
    urgencyA: clamp(input.urgencyA, 0, 100),
    urgencyB: clamp(input.urgencyB, 0, 100),
    rationale: input.rationale.trim(),
    atSec: input.atSec ?? state.gameTime,
  };
  arc.competingNeeds = dilemma;
  setSpeechBubble(
    protagonist,
    '⚖️',
    state.gameTime,
    5,
    `Prioritized ${dilemma.chosenNeed} over ${dilemma.deferredNeed}`
  );
  return { ok: true, dilemma };
}

export function emitDelayedHumanReaction(
  state: GameState,
  arcId: string,
  input: {
    sourceWindow: Exclude<OpeningWindowKey, 'delayed_reaction'>;
    actorId?: string;
    spokenText: string;
    moodDelta?: number;
    atSec?: number;
  }
): { ok: boolean; reaction?: DelayedHumanReaction; error?: string } {
  const store = getEverydayBonds16State(state);
  const arc = store.openingArcs.find((a) => a.id === arcId);
  if (!arc) return { ok: false, error: 'Opening arc not found.' };

  // Must reference an earlier moment that actually happened.
  if (input.sourceWindow === 'rex_tool_moment' && !arc.rexInteraction) {
    return { ok: false, error: 'Cannot react to rex_tool_moment before it occurs.' };
  }
  if (input.sourceWindow === 'safe_spot_choice' && !arc.chosenSafeSpotId) {
    return { ok: false, error: 'Cannot react to safe_spot_choice before a spot is chosen.' };
  }
  if (input.sourceWindow === 'competing_needs' && !arc.competingNeeds) {
    return { ok: false, error: 'Cannot react to competing_needs before a dilemma is resolved.' };
  }
  if (input.sourceWindow === 'personal_goal' && !arc.personalGoal) {
    return { ok: false, error: 'Cannot react to personal_goal before a goal is committed.' };
  }

  const actor = findPawn(state, input.actorId ?? arc.protagonistId);
  if (!actor || actor.dead) return { ok: false, error: 'Reaction actor unavailable.' };

  const moodDelta = clamp(input.moodDelta ?? 4, -20, 20);
  const reaction: DelayedHumanReaction = {
    id: nextId(store, 'react'),
    sourceWindow: input.sourceWindow,
    actorId: actor.id,
    actorName: actor.name,
    spokenText: input.spokenText.trim(),
    moodDelta,
    atSec: input.atSec ?? state.gameTime,
  };
  arc.delayedReactions.push(reaction);
  actor.mood = clamp(actor.mood + moodDelta, 0, 100);
  setSpeechBubble(actor, '💬', state.gameTime, 5, reaction.spokenText);
  return { ok: true, reaction };
}

export function commitPersonalGoal(
  state: GameState,
  arcId: string,
  input: {
    title: string;
    anchoredMemory: string;
    targetSkill: SkillKey;
    setAtSec?: number;
  }
): { ok: boolean; goal?: PersonalGoalRecord; error?: string } {
  const store = getEverydayBonds16State(state);
  const arc = store.openingArcs.find((a) => a.id === arcId);
  if (!arc) return { ok: false, error: 'Opening arc not found.' };
  const protagonist = findPawn(state, arc.protagonistId);
  if (!protagonist || protagonist.dead) return { ok: false, error: 'Protagonist unavailable.' };
  if (!input.title.trim()) return { ok: false, error: 'Personal goal requires a title.' };

  const goal: PersonalGoalRecord = {
    id: nextId(store, 'pgoal'),
    pawnId: protagonist.id,
    pawnName: protagonist.name,
    title: input.title.trim(),
    anchoredMemory: input.anchoredMemory.trim(),
    targetSkill: input.targetSkill,
    status: 'active',
    setAtSec: input.setAtSec ?? state.gameTime,
  };
  arc.personalGoal = goal;
  protagonist.aim = {
    skill: input.targetSkill,
    guided: true,
    level: protagonist.skills[input.targetSkill] + 1,
    until: state.gameTime + 1800,
  };
  return { ok: true, goal };
}

export function evaluateOpeningWindowCoverage(
  state: GameState,
  arcId: string
): {
  found: boolean;
  coveredWindows: OpeningWindowKey[];
  missingWindows: OpeningWindowKey[];
  allFiveWithin30Min: boolean;
  spanSec: number;
} {
  const store = getEverydayBonds16State(state);
  const arc = store.openingArcs.find((a) => a.id === arcId);
  if (!arc) {
    return {
      found: false,
      coveredWindows: [],
      missingWindows: [
        'rex_tool_moment',
        'safe_spot_choice',
        'competing_needs',
        'delayed_reaction',
        'personal_goal',
      ],
      allFiveWithin30Min: false,
      spanSec: 0,
    };
  }
  const covered: OpeningWindowKey[] = [];
  const timestamps: number[] = [];
  if (arc.rexInteraction) {
    covered.push('rex_tool_moment');
    timestamps.push(arc.rexInteraction.atSec);
  }
  if (arc.chosenSafeSpotId && arc.safeSpotAtSec !== undefined) {
    covered.push('safe_spot_choice');
    timestamps.push(arc.safeSpotAtSec);
  }
  if (arc.competingNeeds) {
    covered.push('competing_needs');
    timestamps.push(arc.competingNeeds.atSec);
  }
  if (arc.delayedReactions.length > 0) {
    covered.push('delayed_reaction');
    timestamps.push(arc.delayedReactions[arc.delayedReactions.length - 1].atSec);
  }
  if (arc.personalGoal) {
    covered.push('personal_goal');
    timestamps.push(arc.personalGoal.setAtSec);
  }
  const allKeys: OpeningWindowKey[] = [
    'rex_tool_moment',
    'safe_spot_choice',
    'competing_needs',
    'delayed_reaction',
    'personal_goal',
  ];
  const missing = allKeys.filter((k) => !covered.includes(k));
  const maxTs = timestamps.length > 0 ? Math.max(...timestamps) : arc.startedAtSec;
  const spanSec = Math.max(0, maxTs - arc.startedAtSec);
  return {
    found: true,
    coveredWindows: covered,
    missingWindows: missing,
    allFiveWithin30Min: missing.length === 0 && spanSec <= OPENING_SESSION_WINDOW_SEC,
    spanSec,
  };
}

// ============================================================================
// 3. RF-108 & RF-181: Full Multi-Stage Sari Story Arc with Failure Adaptation
// ============================================================================

export function startSariStoryArc(
  state: GameState,
  input: {
    protagonistId: string;
    teacherId: string;
    learnedTechnique: string;
  }
): { ok: boolean; arc?: SariStoryArc; error?: string } {
  const sari = findPawn(state, input.protagonistId);
  const teacher = findPawn(state, input.teacherId);
  if (!sari || sari.dead) return { ok: false, error: 'Protagonist must be alive.' };
  if (!teacher || teacher.dead || teacher.id === sari.id) {
    return { ok: false, error: 'Teacher must be a distinct living person.' };
  }

  const store = getEverydayBonds16State(state);
  sari.skills.cooking = Math.min(20, sari.skills.cooking + 1);
  adjustRelation(state, sari.id, teacher.id, 12);
  addPawnMemory(state, sari, {
    eventId: `sari_learn_${store.serial + 1}`,
    kind: 'mentored',
    otherId: teacher.id,
    otherName: teacher.name,
    moodDelta: 6,
    opinionDelta: 10,
    summary: `Learned "${input.learnedTechnique}" from newcomer ${teacher.name}.`,
  });

  const arc: SariStoryArc = {
    id: nextId(store, 'sari_arc'),
    protagonistId: sari.id,
    protagonistName: sari.name,
    currentStage: 'hearth_stove',
    completedStages: ['newcomer_learning'],
    teacherId: teacher.id,
    learnedTechnique: input.learnedTechnique.trim() || 'slow-simmer hearth broth',
    backupPowerVerified: false,
    techProgressRecorded: [],
    apprenticeLessons: 0,
    tavernOpen: false,
    tavernSilver: 0,
    debtLedger: [],
    heirloomRecipes: [],
    adaptations: [],
    chronicle: [
      `Day ${state.day}: ${sari.name} learned ${input.learnedTechnique} from ${teacher.name}.`,
    ],
  };
  store.sariArcs.push(arc);
  return { ok: true, arc };
}

export type SariStageAction =
  | { stage: 'hearth_stove'; allowCampfireFallback?: boolean }
  | { stage: 'patient_soup_recipe'; patientId: string; recipeName: string }
  | { stage: 'backup_power_resilience'; allowFuelFallback?: boolean }
  | { stage: 'teaching_apprentice'; apprenticeId: string; lessons?: number }
  | {
      stage: 'tavern_opening';
      tavernName: string;
      location: { x: number; y: number };
      startingSilver?: number;
      allowPopUpFallback?: boolean;
    }
  | { stage: 'recipe_debt_inheritance'; successorId: string }
  | { stage: 'named_successor'; successorId: string };

export function advanceSariStage(
  state: GameState,
  arcId: string,
  action: SariStageAction
): {
  ok: boolean;
  adapted?: boolean;
  stageCompleted?: SariArcStage;
  adaptation?: SariPlanAdaptation;
  error?: string;
} {
  const store = getEverydayBonds16State(state);
  const arc = store.sariArcs.find((a) => a.id === arcId);
  if (!arc) return { ok: false, error: 'Sari story arc not found.' };
  const sari = findPawn(state, arc.protagonistId);

  const stageIdx = SARI_STAGE_ORDER.indexOf(action.stage);
  const prevStage = stageIdx > 0 ? SARI_STAGE_ORDER[stageIdx - 1] : null;
  if (prevStage && !arc.completedStages.includes(prevStage)) {
    return {
      ok: false,
      error: `Cannot enter ${action.stage} before completing prerequisite stage ${prevStage}.`,
    };
  }

  switch (action.stage) {
    case 'hearth_stove': {
      if (!sari || sari.dead) return { ok: false, error: 'Protagonist must be alive to set up stove.' };
      const stoves = findStructuresOfType(state, ['stove']);
      if (stoves.length > 0) {
        arc.stovePos = { x: stoves[0].x, y: stoves[0].y, structure: 'stove' };
        if (!arc.completedStages.includes('hearth_stove')) arc.completedStages.push('hearth_stove');
        arc.currentStage = 'patient_soup_recipe';
        arc.chronicle.push(`Day ${state.day}: ${sari.name} lit a proper hearth stove at (${stoves[0].x},${stoves[0].y}).`);
        for (const ad of arc.adaptations) {
          if (ad.stage === 'hearth_stove') ad.resolved = true;
        }
        return { ok: true, stageCompleted: 'hearth_stove' };
      }
      const fires = findStructuresOfType(state, ['campfire']);
      if (action.allowCampfireFallback && fires.length > 0) {
        const adaptation: SariPlanAdaptation = {
          stage: 'hearth_stove',
          day: state.day,
          failedCondition: 'No built stove available yet.',
          adaptedPlan: 'wood_hearth_detour: cook on campfire until stove is constructed.',
          resolved: false,
        };
        arc.stovePos = { x: fires[0].x, y: fires[0].y, structure: 'campfire' };
        arc.adaptations.push(adaptation);
        arc.chronicle.push(`Day ${state.day}: Stove missing — adapted plan to campfire hearth.`);
        return { ok: true, adapted: true, adaptation };
      }
      return { ok: false, error: 'No stove found on map; build a stove or enable campfire fallback.' };
    }

    case 'patient_soup_recipe': {
      if (!sari || sari.dead) return { ok: false, error: 'Protagonist must be alive to cook soup.' };
      const patient = findPawn(state, action.patientId);
      if (!patient || patient.dead || !isPawnSickOrInjured(state, patient)) {
        return { ok: false, error: 'Convalescent soup requires a living injured or ill patient.' };
      }
      if (state.resources.raw_food < 2 && state.resources.meal < 1) {
        return { ok: false, error: 'Insufficient ingredients for convalescent soup.' };
      }
      if (state.resources.raw_food >= 2) {
        state.resources.raw_food -= 2;
      } else {
        state.resources.meal -= 1;
      }
      const recipeName = action.recipeName.trim() || `${sari.name}'s Convalescent Soup`;
      arc.signatureRecipeName = recipeName;
      arc.soupPatientId = patient.id;
      if (!arc.heirloomRecipes.includes(recipeName)) arc.heirloomRecipes.push(recipeName);

      // Genuine convalescent benefit to the patient
      patient.food = clamp(patient.food + 35, 0, 100);
      patient.hp = clamp(patient.hp + 12, 1, patient.maxHp);
      if (patient.illness) {
        patient.illness.immunity = clamp(patient.illness.immunity + 0.2, 0, 1);
      }
      adjustRelation(state, patient.id, sari.id, 18);
      addPawnMemory(state, patient, {
        eventId: `${arc.id}_soup`,
        kind: 'reciprocity',
        otherId: sari.id,
        otherName: sari.name,
        moodDelta: 8,
        opinionDelta: 15,
        summary: `Recovered strength with ${recipeName} cooked by ${sari.name}.`,
      });
      if (!arc.completedStages.includes('patient_soup_recipe')) {
        arc.completedStages.push('patient_soup_recipe');
      }
      arc.currentStage = 'backup_power_resilience';
      arc.chronicle.push(`Day ${state.day}: Served "${recipeName}" to convalescent patient ${patient.name}.`);
      return { ok: true, stageCompleted: 'patient_soup_recipe' };
    }

    case 'backup_power_resilience': {
      const power = getColonyPower(state);
      const batteries = findStructuresOfType(state, ['battery']);
      const solars = findStructuresOfType(state, ['solar_panel']);
      const hasElectricityTech = Boolean(state.research?.unlocked?.electricity);
      const gridResilient = (power.powered && batteries.length > 0) || (solars.length > 0 && batteries.length > 0);

      if (gridResilient) {
        arc.backupPowerVerified = true;
        if (hasElectricityTech && !arc.techProgressRecorded.includes('electricity')) {
          arc.techProgressRecorded.push('electricity');
        }
        if (!arc.techProgressRecorded.includes('battery_backup')) {
          arc.techProgressRecorded.push('battery_backup');
        }
        for (const ad of arc.adaptations) {
          if (ad.stage === 'backup_power_resilience') ad.resolved = true;
        }
        if (!arc.completedStages.includes('backup_power_resilience')) {
          arc.completedStages.push('backup_power_resilience');
        }
        arc.currentStage = 'teaching_apprentice';
        arc.chronicle.push(`Day ${state.day}: Kitchen secured with real backup power (${batteries.length} battery, ${solars.length} solar).`);
        return { ok: true, stageCompleted: 'backup_power_resilience' };
      }

      if (action.allowFuelFallback && state.resources.wood >= 10) {
        const adaptation: SariPlanAdaptation = {
          stage: 'backup_power_resilience',
          day: state.day,
          failedCondition: 'Colony lacks active battery/solar backup power.',
          adaptedPlan: 'fuel_reserve_fallback: stack dry firewood reserve until battery backup is built.',
          resolved: false,
        };
        arc.adaptations.push(adaptation);
        arc.chronicle.push(`Day ${state.day}: Power grid lacked backup — adapted to firewood reserve fallback.`);
        return { ok: true, adapted: true, adaptation };
      }
      return {
        ok: false,
        error: 'Backup power resilience failed: build solar + battery or enable wood fuel fallback.',
      };
    }

    case 'teaching_apprentice': {
      if (!sari || sari.dead) return { ok: false, error: 'Protagonist must be alive to teach.' };
      const apprentice = findPawn(state, action.apprenticeId);
      if (!apprentice || apprentice.dead || apprentice.faction !== 'colony' || apprentice.id === sari.id) {
        return { ok: false, error: 'Apprentice must be a distinct living colonist.' };
      }
      const lessons = Math.max(1, Math.floor(action.lessons ?? 3));
      arc.apprenticeId = apprentice.id;
      arc.apprenticeLessons += lessons;
      apprentice.mentorId = sari.id;
      apprentice.skills.cooking = Math.min(20, apprentice.skills.cooking + Math.min(4, lessons));
      adjustRelation(state, sari.id, apprentice.id, 15);
      addPawnMemory(state, apprentice, {
        eventId: `${arc.id}_apprentice`,
        kind: 'mentored',
        otherId: sari.id,
        otherName: sari.name,
        moodDelta: 7,
        opinionDelta: 12,
        summary: `Trained under ${sari.name} on ${arc.signatureRecipeName ?? 'hearth cooking'}.`,
      });
      if (!arc.completedStages.includes('teaching_apprentice')) {
        arc.completedStages.push('teaching_apprentice');
      }
      arc.currentStage = 'tavern_opening';
      arc.chronicle.push(`Day ${state.day}: ${sari.name} taught apprentice ${apprentice.name} (${lessons} lessons).`);
      return { ok: true, stageCompleted: 'teaching_apprentice' };
    }

    case 'tavern_opening': {
      if (!sari || sari.dead) return { ok: false, error: 'Protagonist must be alive to open tavern.' };
      if (!inBounds(state, action.location.x, action.location.y)) {
        return { ok: false, error: 'Tavern location is out of bounds.' };
      }
      const hasStock = state.resources.raw_food >= 6 || state.resources.meal >= 3;
      if (!hasStock) {
        if (action.allowPopUpFallback) {
          const adaptation: SariPlanAdaptation = {
            stage: 'tavern_opening',
            day: state.day,
            failedCondition: 'Insufficient kitchen stock to open full tavern.',
            adaptedPlan: 'deferred_pop_up_stall: hold hearth plans until pantry recovers.',
            resolved: false,
          };
          arc.adaptations.push(adaptation);
          arc.chronicle.push(`Day ${state.day}: Pantry thin — deferred tavern opening to pop-up stall plan.`);
          return { ok: true, adapted: true, adaptation };
        }
        return { ok: false, error: 'Insufficient food stock to open tavern without depleting colony.' };
      }
      if (state.resources.raw_food >= 6) {
        state.resources.raw_food -= 6;
      } else {
        state.resources.meal -= 3;
      }
      arc.tavernName = action.tavernName.trim() || `${sari.name}'s Hearth Kedai`;
      arc.tavernPos = { x: Math.floor(action.location.x), y: Math.floor(action.location.y) };
      arc.tavernOpen = true;
      arc.tavernSilver = wholeNonNeg(action.startingSilver ?? 25);
      for (const ad of arc.adaptations) {
        if (ad.stage === 'tavern_opening') ad.resolved = true;
      }
      if (!arc.completedStages.includes('tavern_opening')) {
        arc.completedStages.push('tavern_opening');
      }
      arc.currentStage = 'recipe_debt_inheritance';
      arc.chronicle.push(`Day ${state.day}: Opened "${arc.tavernName}" serving ${arc.signatureRecipeName}.`);
      announce(state, {
        actor: sari,
        category: 'market',
        title: `${arc.tavernName} opens`,
        text: `${sari.name} opened a hearth tavern featuring ${arc.signatureRecipeName}.`,
        plan: `sari_tavern:${arc.id}`,
      });
      return { ok: true, stageCompleted: 'tavern_opening' };
    }

    case 'recipe_debt_inheritance': {
      const successor = findPawn(state, action.successorId);
      if (!successor || successor.dead || successor.faction !== 'colony' || successor.id === arc.protagonistId) {
        return { ok: false, error: 'Inheritance requires a distinct living colonist successor.' };
      }
      if (arc.heirloomRecipes.length === 0) {
        return { ok: false, error: 'No heirloom recipes recorded to inherit.' };
      }
      arc.inheritedOnDay = state.day;
      arc.successorId = successor.id;
      arc.successorName = successor.name;
      if (!arc.completedStages.includes('recipe_debt_inheritance')) {
        arc.completedStages.push('recipe_debt_inheritance');
      }
      arc.currentStage = 'named_successor';
      arc.chronicle.push(
        `Day ${state.day}: Heirloom recipe book (${arc.heirloomRecipes.join(', ')}) and ${arc.debtLedger.length} tavern debt records passed to ${successor.name}.`
      );
      return { ok: true, stageCompleted: 'recipe_debt_inheritance' };
    }

    case 'named_successor': {
      const successor = findPawn(state, action.successorId);
      if (!successor || successor.dead || successor.faction !== 'colony') {
        return { ok: false, error: 'Named successor must be a living colonist.' };
      }
      if (arc.successorId && arc.successorId !== successor.id) {
        return { ok: false, error: 'Successor does not match designated inheritance recipient.' };
      }
      arc.successorId = successor.id;
      arc.successorName = successor.name;
      successor.epithet = `Keeper of ${arc.tavernName ?? 'the Hearth'}`;
      addPawnMemory(state, successor, {
        eventId: `${arc.id}_successor`,
        kind: 'kept_promise',
        otherId: arc.protagonistId,
        otherName: arc.protagonistName,
        moodDelta: 9,
        opinionDelta: 10,
        summary: `Named successor of ${arc.tavernName}, carrying forward ${arc.signatureRecipeName} and the ledger.`,
      });
      if (!arc.completedStages.includes('named_successor')) {
        arc.completedStages.push('named_successor');
      }
      arc.chronicle.push(`Day ${state.day}: ${successor.name} formally installed as named successor of ${arc.tavernName}.`);
      return { ok: true, stageCompleted: 'named_successor' };
    }
  }
}

export function recordTavernDebt(
  state: GameState,
  arcId: string,
  debtorId: string,
  amountSilver: number,
  note: string
): { ok: boolean; entry?: TavernDebtEntry; error?: string } {
  const store = getEverydayBonds16State(state);
  const arc = store.sariArcs.find((a) => a.id === arcId);
  if (!arc || !arc.tavernOpen) return { ok: false, error: 'Open tavern required before recording debt.' };
  const debtor = findPawn(state, debtorId);
  if (!debtor || debtor.dead) return { ok: false, error: 'Debtor must be alive.' };
  const amt = wholeNonNeg(amountSilver);
  if (amt <= 0) return { ok: false, error: 'Debt amount must be positive.' };

  const entry: TavernDebtEntry = {
    id: nextId(store, 'tdebt'),
    debtorId: debtor.id,
    debtorName: debtor.name,
    amountSilver: amt,
    note: note.trim() || 'Hearth meal tab',
    recordedDay: state.day,
    status: 'open',
  };
  arc.debtLedger.push(entry);
  return { ok: true, entry };
}

export function settleInheritedDebt(
  state: GameState,
  arcId: string,
  debtId: string,
  mode: 'repay' | 'forgive',
  actorId?: string
): { ok: boolean; entry?: TavernDebtEntry; error?: string } {
  const store = getEverydayBonds16State(state);
  const arc = store.sariArcs.find((a) => a.id === arcId);
  if (!arc) return { ok: false, error: 'Sari story arc not found.' };
  const entry = arc.debtLedger.find((d) => d.id === debtId);
  if (!entry) return { ok: false, error: 'Debt entry not found.' };
  if (entry.status !== 'open') return { ok: false, error: 'Debt entry is already settled.' };

  const keeperId = actorId ?? arc.successorId ?? arc.protagonistId;
  const keeper = findPawn(state, keeperId);
  if (!keeper || keeper.dead) return { ok: false, error: 'Ledger keeper unavailable.' };

  entry.status = mode === 'repay' ? 'repaid' : 'forgiven';
  entry.settledDay = state.day;
  entry.settledById = keeper.id;
  if (mode === 'repay') {
    arc.tavernSilver += entry.amountSilver;
    adjustRelation(state, keeper.id, entry.debtorId, 8);
  } else {
    adjustRelation(state, entry.debtorId, keeper.id, 16);
  }
  return { ok: true, entry };
}

// ============================================================================
// 4. RF-124: Last-Bed Contention, Yielding Gratitude & Bed Expansion
// ============================================================================

function computeBedVulnerability(state: GameState, p: Pawn): number {
  let score = 0;
  const hpRatio = p.maxHp > 0 ? p.hp / p.maxHp : 1;
  score += (1 - hpRatio) * 55;
  score += Math.min(35, p.bleeding * 40);
  if (p.downed) score += 45;
  if (p.illness) score += p.illness.severity * 40;
  score += Math.max(0, (60 - p.rest) * 0.5);
  if ((p.age ?? 25) >= 60 || p.isYouth) score += 10;
  return Number(score.toFixed(2));
}

function listAvailableBeds(state: GameState, excludeClaimedByOtherThan: Set<string>): Tile[] {
  const beds = findStructuresOfType(state, ['bed', 'med_bed']);
  return beds.filter((t) => {
    const claimed = t.structure?.claimedBy;
    if (!claimed) return true;
    if (excludeClaimedByOtherThan.has(claimed)) return true;
    const owner = findPawn(state, claimed);
    return !owner || owner.dead || !isAtCamp(owner);
  });
}

export function resolveBedContention(
  state: GameState,
  candidateAId: string,
  candidateBId: string
): { ok: boolean; record?: BedContentionRecord; error?: string } {
  if (candidateAId === candidateBId) {
    return { ok: false, error: 'Contention requires two distinct colonists.' };
  }
  const a = findPawn(state, candidateAId);
  const b = findPawn(state, candidateBId);
  if (!a || !b || a.dead || b.dead || !isAtCamp(a) || !isAtCamp(b)) {
    return { ok: false, error: 'Both bed candidates must be living colonists at camp.' };
  }

  const store = getEverydayBonds16State(state);
  const freeBeds = listAvailableBeds(state, new Set([a.id, b.id]));

  if (freeBeds.length === 0) {
    const record: BedContentionRecord = {
      id: nextId(store, 'bedc'),
      day: state.day,
      freeBedsBefore: 0,
      candidateAId: a.id,
      candidateBId: b.id,
      outcome: 'no_bed_available',
      gratitudeDebtAmount: 0,
      expansionPrompted: true,
      targetBedCount: 2,
      expansionFulfilled: false,
      reason: 'No free beds available; urgent bed expansion needed.',
    };
    store.bedContentions.push(record);
    return { ok: true, record };
  }

  if (freeBeds.length >= 2) {
    freeBeds[0].structure!.claimedBy = a.id;
    freeBeds[1].structure!.claimedBy = b.id;
    const record: BedContentionRecord = {
      id: nextId(store, 'bedc'),
      day: state.day,
      freeBedsBefore: freeBeds.length,
      candidateAId: a.id,
      candidateBId: b.id,
      outcome: 'both_assigned_beds',
      bedRecipientId: a.id,
      bedTile: { x: freeBeds[0].x, y: freeBeds[0].y },
      secondBedTile: { x: freeBeds[1].x, y: freeBeds[1].y },
      gratitudeDebtAmount: 0,
      expansionPrompted: false,
      targetBedCount: freeBeds.length,
      expansionFulfilled: true,
      expansionFulfilledDay: state.day,
      reason: 'Adequate beds available — neither colonist had to sacrifice rest.',
    };
    store.bedContentions.push(record);
    return { ok: true, record };
  }

  // Exactly 1 last bed: fitter colonist yields to the weaker/injured one.
  const vulnA = computeBedVulnerability(state, a);
  const vulnB = computeBedVulnerability(state, b);
  const recipient = vulnA >= vulnB ? a : b;
  const yielder = recipient.id === a.id ? b : a;
  const lastBed = freeBeds[0];
  lastBed.structure!.claimedBy = recipient.id;

  const gratitudeDebt = Math.max(10, Math.round(12 + Math.abs(vulnA - vulnB) * 0.25));
  adjustRelation(state, recipient.id, yielder.id, 16);
  adjustRelation(state, yielder.id, recipient.id, 6);
  addPawnMemory(state, recipient, {
    eventId: `last_bed_${store.serial + 1}`,
    kind: 'reciprocity',
    otherId: yielder.id,
    otherName: yielder.name,
    moodDelta: 8,
    opinionDelta: 14,
    summary: `${yielder.name} yielded the last bed when I needed rest most.`,
  });
  addPawnMemory(state, yielder, {
    eventId: `last_bed_${store.serial + 1}`,
    kind: 'kept_promise',
    otherId: recipient.id,
    otherName: recipient.name,
    moodDelta: 4,
    opinionDelta: 5,
    summary: `Gave up the last bed for ${recipient.name}; we need another proper bed.`,
  });
  setSpeechBubble(yielder, '🛏️', state.gameTime, 5, `Take the last bed, ${recipient.name}.`);

  const totalBedsNow = findStructuresOfType(state, ['bed', 'med_bed']).length;
  const record: BedContentionRecord = {
    id: nextId(store, 'bedc'),
    day: state.day,
    freeBedsBefore: 1,
    candidateAId: a.id,
    candidateBId: b.id,
    outcome: 'yielded_last_bed',
    bedRecipientId: recipient.id,
    yieldedById: yielder.id,
    bedTile: { x: lastBed.x, y: lastBed.y },
    gratitudeDebtAmount: gratitudeDebt,
    expansionPrompted: true,
    targetBedCount: totalBedsNow + 1,
    expansionFulfilled: false,
    reason: `${yielder.name} (vulnerability ${Math.min(vulnA, vulnB)}) yielded the last bed to ${recipient.name} (vulnerability ${Math.max(vulnA, vulnB)}).`,
  };
  store.bedContentions.push(record);
  return { ok: true, record };
}

export function evaluateBedExpansionFulfillment(
  state: GameState,
  contentionId: string
): { ok: boolean; fulfilled: boolean; currentBeds: number; targetBedCount: number } {
  const store = getEverydayBonds16State(state);
  const rec = store.bedContentions.find((c) => c.id === contentionId);
  if (!rec) return { ok: false, fulfilled: false, currentBeds: 0, targetBedCount: 0 };
  const currentBeds = findStructuresOfType(state, ['bed', 'med_bed']).length;
  if (!rec.expansionFulfilled && currentBeds >= rec.targetBedCount) {
    rec.expansionFulfilled = true;
    rec.expansionFulfilledDay = state.day;
  }
  return {
    ok: true,
    fulfilled: rec.expansionFulfilled,
    currentBeds,
    targetBedCount: rec.targetBedCount,
  };
}

// ============================================================================
// 5. RF-129: Eyewitness Food-Portion Misunderstanding (Mid-Story Save Safe)
// ============================================================================

export function reportPortionCarried(
  state: GameState,
  input: {
    witnessId: string;
    carrierId: string;
    patientId?: string;
    witnessTestimony?: string;
  }
): { ok: boolean; arc?: PortionMisunderstandingArc; error?: string } {
  if (input.witnessId === input.carrierId) {
    return { ok: false, error: 'Witness and carrier must be different colonists.' };
  }
  const witness = findPawn(state, input.witnessId);
  const carrier = findPawn(state, input.carrierId);
  if (!witness || !carrier || witness.dead || carrier.dead) {
    return { ok: false, error: 'Witness and carrier must be alive.' };
  }
  const patient = input.patientId ? findPawn(state, input.patientId) : undefined;
  const store = getEverydayBonds16State(state);

  const baselineOpinion = getRelation(state, witness.id, carrier.id).opinion;
  adjustRelation(state, witness.id, carrier.id, -14);
  const afterSuspicion = getRelation(state, witness.id, carrier.id).opinion;

  const arc: PortionMisunderstandingArc = {
    id: nextId(store, 'portion'),
    day: state.day,
    witnessId: witness.id,
    witnessName: witness.name,
    carrierId: carrier.id,
    carrierName: carrier.name,
    patientId: patient?.id,
    patientName: patient?.name,
    stage: 'witnessed_carry',
    witnessTestimony:
      input.witnessTestimony?.trim() ||
      `Saw ${carrier.name} carrying an extra meal away from the pantry without explanation.`,
    patientVerifiedSick: false,
    portionReachedPatient: false,
    baselineOpinion,
    opinionAfterSuspicion: afterSuspicion,
    accusationRetracted: false,
    trustRepaired: false,
    notes: [`Day ${state.day}: ${witness.name} suspected portion theft.`],
  };
  setSpeechBubble(witness, '🤨', state.gameTime, 5, `Where is ${carrier.name} taking that portion?`);
  store.portionArcs.push(arc);
  return { ok: true, arc };
}

export function questionPortionIntent(
  state: GameState,
  arcId: string,
  carrierTestimony: string,
  namedPatientId?: string
): { ok: boolean; arc?: PortionMisunderstandingArc; error?: string } {
  const store = getEverydayBonds16State(state);
  const arc = store.portionArcs.find((a) => a.id === arcId);
  if (!arc) return { ok: false, error: 'Portion misunderstanding arc not found.' };
  if (arc.stage !== 'witnessed_carry') {
    return { ok: false, error: `Cannot question intent from stage ${arc.stage}.` };
  }
  arc.carrierTestimony = carrierTestimony.trim() || 'I am bringing warm food to a sick colonist.';
  if (namedPatientId) {
    const p = findPawn(state, namedPatientId);
    if (p) {
      arc.patientId = p.id;
      arc.patientName = p.name;
    }
  }
  arc.stage = 'intent_questioned';
  arc.notes.push(`Day ${state.day}: ${arc.carrierName} explained: "${arc.carrierTestimony}".`);
  return { ok: true, arc };
}

export function inspectPatientForPortion(
  state: GameState,
  arcId: string,
  portionDeliveredToPatient: boolean
): { ok: boolean; arc?: PortionMisunderstandingArc; error?: string } {
  const store = getEverydayBonds16State(state);
  const arc = store.portionArcs.find((a) => a.id === arcId);
  if (!arc) return { ok: false, error: 'Portion misunderstanding arc not found.' };
  if (arc.stage !== 'intent_questioned') {
    return { ok: false, error: `Must question intent before inspecting patient (current: ${arc.stage}).` };
  }
  const patient = arc.patientId ? findPawn(state, arc.patientId) : undefined;
  const sick = patient ? isPawnSickOrInjured(state, patient) : false;
  arc.patientVerifiedSick = sick;
  arc.portionReachedPatient = Boolean(sick && portionDeliveredToPatient);
  arc.stage = 'patient_inspected';
  arc.notes.push(
    sick && portionDeliveredToPatient
      ? `Day ${state.day}: ${arc.witnessName} checked ${patient?.name} and confirmed the meal was for their recovery.`
      : `Day ${state.day}: ${arc.witnessName} inspected and found no sick patient receiving that portion.`
  );
  return { ok: true, arc };
}

export function resolvePortionMisunderstanding(
  state: GameState,
  arcId: string
): { ok: boolean; arc?: PortionMisunderstandingArc; error?: string } {
  const store = getEverydayBonds16State(state);
  const arc = store.portionArcs.find((a) => a.id === arcId);
  if (!arc) return { ok: false, error: 'Portion misunderstanding arc not found.' };
  if (arc.stage !== 'patient_inspected') {
    return { ok: false, error: `Inspect patient before resolving (current: ${arc.stage}).` };
  }
  const witness = findPawn(state, arc.witnessId);
  const carrier = findPawn(state, arc.carrierId);
  if (!witness || !carrier) return { ok: false, error: 'Actors no longer present.' };

  if (arc.patientVerifiedSick && arc.portionReachedPatient) {
    // Retract accusation & repair trust above original baseline
    adjustRelation(state, witness.id, carrier.id, 20);
    adjustRelation(state, carrier.id, witness.id, 8);
    arc.accusationRetracted = true;
    arc.trustRepaired = true;
    arc.stage = 'retracted_repaired';
    arc.opinionAfterResolution = getRelation(state, witness.id, carrier.id).opinion;
    addPawnMemory(state, witness, {
      eventId: `${arc.id}_retract`,
      kind: 'reciprocity',
      otherId: carrier.id,
      otherName: carrier.name,
      moodDelta: 5,
      opinionDelta: 6,
      summary: `Retracted accusation after seeing ${carrier.name} feeding sick ${arc.patientName}.`,
    });
    setSpeechBubble(witness, '🤝', state.gameTime, 5, `I was wrong, ${carrier.name} — thank you for tending ${arc.patientName}.`);
    arc.notes.push(`Day ${state.day}: Accusation retracted; trust repaired.`);
  } else {
    // Carrier lied: accusation stands
    adjustRelation(state, witness.id, carrier.id, -8);
    arc.accusationRetracted = false;
    arc.trustRepaired = false;
    arc.stage = 'confirmed_misuse';
    arc.opinionAfterResolution = getRelation(state, witness.id, carrier.id).opinion;
    arc.notes.push(`Day ${state.day}: Claim unverified; trust remained damaged.`);
  }
  return { ok: true, arc };
}

// ============================================================================
// 6. RF-130: Dining-Partner Absence (Away vs Dead — No False Grief/Memorial)
// ============================================================================

export function recordSharedDining(
  state: GameState,
  pawnAId: string,
  pawnBId: string,
  tableX: number,
  tableY: number
): { ok: boolean; habit?: DiningPairHabit; error?: string } {
  if (pawnAId === pawnBId) return { ok: false, error: 'Dining pair requires two distinct colonists.' };
  const a = findPawn(state, pawnAId);
  const b = findPawn(state, pawnBId);
  if (!a || !b || a.dead || b.dead || !isAtCamp(a) || !isAtCamp(b)) {
    return { ok: false, error: 'Both dining partners must be alive at camp.' };
  }
  const store = getEverydayBonds16State(state);
  const existing = store.diningHabits.find(
    (h) =>
      (h.pawnAId === a.id && h.pawnBId === b.id) || (h.pawnAId === b.id && h.pawnBId === a.id)
  );
  if (existing) {
    existing.sharedMeals += 1;
    existing.lastSharedDay = state.day;
    existing.tableX = Math.floor(tableX);
    existing.tableY = Math.floor(tableY);
    for (const pid of [a.id, b.id]) {
      const seat = pid === existing.pawnAId ? existing.seatA : existing.seatB;
      existing.habitByPawn[pid] = {
        mode: 'shared_table',
        preferredSeat: seat,
        emptySeatKeptOpen: false,
        deathGriefTriggered: false,
        falseMemorialCreated: false,
        hallucinatedLivingPartner: false,
        lastEvaluatedDay: state.day,
        note: 'Sharing daily meals together at their usual table.',
      };
    }
    return { ok: true, habit: existing };
  }

  const tx = Math.floor(tableX);
  const ty = Math.floor(tableY);
  const seatA = { x: clamp(tx - 1, 0, state.width - 1), y: ty };
  const seatB = { x: clamp(tx + 1, 0, state.width - 1), y: ty };

  const habit: DiningPairHabit = {
    id: nextId(store, 'dine'),
    pawnAId: a.id,
    pawnBId: b.id,
    tableX: tx,
    tableY: ty,
    seatA,
    seatB,
    sharedMeals: 1,
    lastSharedDay: state.day,
    habitByPawn: {
      [a.id]: {
        mode: 'shared_table',
        preferredSeat: seatA,
        emptySeatKeptOpen: false,
        deathGriefTriggered: false,
        falseMemorialCreated: false,
        hallucinatedLivingPartner: false,
        lastEvaluatedDay: state.day,
        note: `Eats regularly with ${b.name}.`,
      },
      [b.id]: {
        mode: 'shared_table',
        preferredSeat: seatB,
        emptySeatKeptOpen: false,
        deathGriefTriggered: false,
        falseMemorialCreated: false,
        hallucinatedLivingPartner: false,
        lastEvaluatedDay: state.day,
        note: `Eats regularly with ${a.name}.`,
      },
    },
  };
  store.diningHabits.push(habit);
  adjustRelation(state, a.id, b.id, 6);
  return { ok: true, habit };
}

export function evaluateDiningPartnerStatus(
  state: GameState,
  pawnId: string
): {
  ok: boolean;
  mode?: DiningHabitMode;
  partnerStatus?: 'at_camp' | 'away' | 'dead';
  emptySeatKeptOpen?: boolean;
  deathGriefTriggered?: boolean;
  falseMemorialCreated?: boolean;
  hallucinatedLivingPartner?: boolean;
  error?: string;
} {
  const store = getEverydayBonds16State(state);
  const habit = store.diningHabits.find((h) => h.pawnAId === pawnId || h.pawnBId === pawnId);
  if (!habit) return { ok: false, error: 'No dining-partner habit recorded for this colonist.' };

  const pawn = findPawn(state, pawnId);
  const partnerId = habit.pawnAId === pawnId ? habit.pawnBId : habit.pawnAId;
  const partner = findPawn(state, partnerId);
  if (!pawn || pawn.dead || !partner) {
    return { ok: false, error: 'Colonist or partner record missing.' };
  }

  const prev = habit.habitByPawn[pawn.id];
  const ownSeat = habit.pawnAId === pawn.id ? habit.seatA : habit.seatB;

  if (!partner.dead && !isAtCamp(partner)) {
    // Temporarily away on expedition/travel: await return, strictly NO death grief or memorial.
    habit.habitByPawn[pawn.id] = {
      mode: 'saving_seat_awaiting_return',
      preferredSeat: ownSeat,
      emptySeatKeptOpen: true,
      deathGriefTriggered: false,
      falseMemorialCreated: false,
      hallucinatedLivingPartner: false,
      lastEvaluatedDay: state.day,
      note: `Saves ${partner.name}'s chair while awaiting return from travel — no mourning.`,
    };
    upsertThought(
      pawn,
      `miss_traveler_${partner.id}`,
      `Waiting for ${partner.name} to return`,
      -2,
      300,
      state.gameTime
    );
    return {
      ok: true,
      mode: 'saving_seat_awaiting_return',
      partnerStatus: 'away',
      emptySeatKeptOpen: true,
      deathGriefTriggered: false,
      falseMemorialCreated: false,
      hallucinatedLivingPartner: false,
    };
  }

  if (partner.dead) {
    // Actual death: authentic mourning, shift away from empty chair, never hallucinate a living return.
    const shiftedSeat = {
      x: clamp(habit.tableX, 0, state.width - 1),
      y: clamp(habit.tableY + 1, 0, state.height - 1),
    };
    habit.habitByPawn[pawn.id] = {
      mode: 'mourning_empty_chair',
      preferredSeat: shiftedSeat,
      emptySeatKeptOpen: true,
      deathGriefTriggered: true,
      falseMemorialCreated: false,
      hallucinatedLivingPartner: false,
      lastEvaluatedDay: state.day,
      note: `Mourns ${partner.name} at the empty chair and changes daily seating habit.`,
    };
    upsertThought(
      pawn,
      `empty_chair_grief_${partner.id}`,
      `Empty chair of ${partner.name}`,
      -10,
      900,
      state.gameTime
    );
    addPawnMemory(state, pawn, {
      eventId: `empty_chair_${partner.id}`,
      kind: 'grief',
      otherId: partner.id,
      otherName: partner.name,
      moodDelta: -10,
      opinionDelta: 0,
      summary: `Sat beside ${partner.name}'s empty dining chair in quiet mourning.`,
    });
    return {
      ok: true,
      mode: 'mourning_empty_chair',
      partnerStatus: 'dead',
      emptySeatKeptOpen: true,
      deathGriefTriggered: true,
      falseMemorialCreated: false,
      hallucinatedLivingPartner: false,
    };
  }

  // Partner is alive and back at camp
  const wasAway = prev?.mode === 'saving_seat_awaiting_return';
  const mode: DiningHabitMode = wasAway ? 'reunited' : 'shared_table';
  habit.habitByPawn[pawn.id] = {
    mode,
    preferredSeat: ownSeat,
    emptySeatKeptOpen: false,
    deathGriefTriggered: false,
    falseMemorialCreated: false,
    hallucinatedLivingPartner: false,
    lastEvaluatedDay: state.day,
    note: wasAway
      ? `Reunited with ${partner.name} at their regular table.`
      : `Dines together with ${partner.name}.`,
  };
  if (wasAway) {
    upsertThought(
      pawn,
      `reunited_table_${partner.id}`,
      `Shared meal again with ${partner.name}`,
      6,
      400,
      state.gameTime
    );
  }
  return {
    ok: true,
    mode,
    partnerStatus: 'at_camp',
    emptySeatKeptOpen: false,
    deathGriefTriggered: false,
    falseMemorialCreated: false,
    hallucinatedLivingPartner: false,
  };
}

export function guardMemorialCreation(
  state: GameState,
  pawnId: string
): { allowed: boolean; reason: string } {
  const pawn = findPawn(state, pawnId);
  if (!pawn) return { allowed: false, reason: 'Pawn not found.' };
  if (!pawn.dead) {
    return {
      allowed: false,
      reason: pawn.awayOnExpeditionId
        ? `${pawn.name} is alive and away on expedition — cannot create false memorial.`
        : `${pawn.name} is still alive — cannot create memorial.`,
    };
  }
  return { allowed: true, reason: `${pawn.name} is deceased; memorial permitted.` };
}

// ============================================================================
// 7. RF-191: Integrated Life-Web with Cross-Linked Evidence
// ============================================================================

export function recordLifeWebEvent(
  state: GameState,
  input: {
    domain: LifeWebDomain;
    actorIds: string[];
    witnessIds: string[];
    causedByEventIds?: string[];
    summary: string;
    opinionShift?: number;
  }
): { ok: boolean; node?: LifeWebNode; error?: string } {
  const store = getEverydayBonds16State(state);
  const actors = Array.from(new Set(input.actorIds.filter((id) => Boolean(findPawn(state, id)))));
  if (actors.length === 0) {
    return { ok: false, error: 'Life-web event requires at least one valid actor.' };
  }
  const witnesses = Array.from(
    new Set(
      input.witnessIds.filter((id) => {
        const w = findPawn(state, id);
        return Boolean(w && !w.dead);
      })
    )
  );
  const causes = Array.from(new Set(input.causedByEventIds ?? []));
  for (const cid of causes) {
    if (!store.lifeWeb.some((n) => n.id === cid)) {
      return { ok: false, error: `Causal evidence link "${cid}" does not exist in life-web.` };
    }
  }

  const opinionShift = clamp(input.opinionShift ?? 0, -40, 40);
  const node: LifeWebNode = {
    id: nextId(store, 'lweb'),
    domain: input.domain,
    day: state.day,
    actorIds: actors,
    witnessIds: witnesses,
    causedByEventIds: causes,
    summary: input.summary.trim(),
    opinionShift,
    resolved: input.domain === 'peace_initiative',
  };
  store.lifeWeb.push(node);

  // Apply observable cross-actor opinion shift
  if (actors.length >= 2 && opinionShift !== 0) {
    adjustRelation(state, actors[0], actors[1], opinionShift);
  }
  // If a peace_initiative links to a rivalry or crop_failure_conflict, mark the cause resolved.
  if (input.domain === 'peace_initiative') {
    for (const cid of causes) {
      const parent = store.lifeWeb.find((n) => n.id === cid);
      if (parent && (parent.domain === 'rivalry' || parent.domain === 'crop_failure_conflict')) {
        parent.resolved = true;
      }
    }
  }
  return { ok: true, node };
}

export function traceLifeWebChain(
  state: GameState,
  eventId: string
): {
  found: boolean;
  ancestors: LifeWebNode[];
  descendants: LifeWebNode[];
  connectedDomains: LifeWebDomain[];
  verifiedWitnessCount: number;
} {
  const store = getEverydayBonds16State(state);
  const root = store.lifeWeb.find((n) => n.id === eventId);
  if (!root) {
    return {
      found: false,
      ancestors: [],
      descendants: [],
      connectedDomains: [],
      verifiedWitnessCount: 0,
    };
  }

  const ancestorIds = new Set<string>();
  const queueUp = [...root.causedByEventIds];
  while (queueUp.length > 0) {
    const id = queueUp.shift()!;
    if (ancestorIds.has(id)) continue;
    const node = store.lifeWeb.find((n) => n.id === id);
    if (!node) continue;
    ancestorIds.add(id);
    for (const parentId of node.causedByEventIds) queueUp.push(parentId);
  }

  const descendantIds = new Set<string>();
  const queueDown = [root.id];
  while (queueDown.length > 0) {
    const id = queueDown.shift()!;
    for (const candidate of store.lifeWeb) {
      if (candidate.causedByEventIds.includes(id) && !descendantIds.has(candidate.id)) {
        descendantIds.add(candidate.id);
        queueDown.push(candidate.id);
      }
    }
  }

  const ancestors = store.lifeWeb.filter((n) => ancestorIds.has(n.id));
  const descendants = store.lifeWeb.filter((n) => descendantIds.has(n.id));
  const allNodes = [root, ...ancestors, ...descendants];
  const connectedDomains = Array.from(new Set(allNodes.map((n) => n.domain)));
  const witnesses = new Set<string>();
  for (const n of allNodes) {
    for (const w of n.witnessIds) witnesses.add(w);
  }
  return {
    found: true,
    ancestors,
    descendants,
    connectedDomains,
    verifiedWitnessCount: witnesses.size,
  };
}

export function summarizeLifeWebCoverage(state: GameState): {
  totalEvents: number;
  totalCausalLinks: number;
  coveredCoreDomains: LifeWebDomain[];
  missingCoreDomains: LifeWebDomain[];
  allCoreConnected: boolean;
} {
  const store = getEverydayBonds16State(state);
  const present = new Set<LifeWebDomain>(store.lifeWeb.map((n) => n.domain));
  const coveredCore = CORE_LIFE_WEB_DOMAINS.filter((d) => present.has(d));
  const missingCore = CORE_LIFE_WEB_DOMAINS.filter((d) => !present.has(d));
  const totalCausalLinks = store.lifeWeb.reduce((sum, n) => sum + n.causedByEventIds.length, 0);
  return {
    totalEvents: store.lifeWeb.length,
    totalCausalLinks,
    coveredCoreDomains: coveredCore,
    missingCoreDomains: missingCore,
    allCoreConnected: missingCore.length === 0 && totalCausalLinks >= CORE_LIFE_WEB_DOMAINS.length - 1,
  };
}

// ============================================================================
// 8. RF-199: Newcomer Welcome & Onboarding Flow (No Duplicate Beds)
// ============================================================================

function pickWorkplaceForPawn(
  state: GameState,
  pawn: Pawn
): { structure: StructureType | 'grow_zone'; tile: { x: number; y: number } } | null {
  const skillOrder: Array<{ skill: SkillKey; structures: StructureType[] }> = [
    { skill: 'cooking', structures: ['stove', 'campfire'] },
    { skill: 'intellectual', structures: ['research_bench'] },
    { skill: 'medical', structures: ['med_bed', 'herb_bench'] },
    { skill: 'construction', structures: ['forge', 'sewing_table', 'table'] },
    { skill: 'growing', structures: ['mill', 'irrigator'] },
  ];
  skillOrder.sort((a, b) => pawn.skills[b.skill] - pawn.skills[a.skill]);

  for (const entry of skillOrder) {
    for (const st of entry.structures) {
      const found = findStructuresOfType(state, [st]);
      if (found.length > 0) {
        return {
          structure: found[0].structure!.type,
          tile: { x: found[0].x, y: found[0].y },
        };
      }
    }
  }
  // Fallback to grow zone if present
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      if (state.tiles[y]?.[x]?.zone === 'grow') {
        return { structure: 'grow_zone', tile: { x, y } };
      }
    }
  }
  const anyTable = findStructuresOfType(state, ['table', 'campfire', 'stove', 'research_bench']);
  if (anyTable.length > 0) {
    return {
      structure: anyTable[0].structure!.type,
      tile: { x: anyTable[0].x, y: anyTable[0].y },
    };
  }
  return null;
}

export function runNewcomerOnboarding(
  state: GameState,
  input: {
    newcomerId: string;
    pathway: RecruitmentPathway;
    greeterId?: string;
  }
): { ok: boolean; record?: NewcomerOnboardingRecord; error?: string } {
  const newcomer = findPawn(state, input.newcomerId);
  if (!newcomer || newcomer.dead || newcomer.faction !== 'colony' || !isAtCamp(newcomer)) {
    return { ok: false, error: 'Newcomer must be a living colonist at camp.' };
  }
  const store = getEverydayBonds16State(state);

  // Idempotent guard: never duplicate bed allocation if already onboarded.
  const existing = store.onboardings.find((o) => o.newcomerId === newcomer.id);
  if (existing && existing.completed) {
    return { ok: true, record: existing };
  }

  const greeter =
    (input.greeterId ? findPawn(state, input.greeterId) : undefined) ??
    state.pawns.find(
      (p) => p.faction === 'colony' && !p.dead && isAtCamp(p) && p.id !== newcomer.id
    );
  if (!greeter || greeter.dead || greeter.id === newcomer.id) {
    return { ok: false, error: 'Onboarding requires a distinct living greeter.' };
  }

  // Step 1: Greeting
  const topSkill = (Object.keys(newcomer.skills) as SkillKey[]).sort(
    (a, b) => newcomer.skills[b] - newcomer.skills[a]
  )[0];
  newcomer.welcome = {
    joinedAt: state.gameTime,
    skill: topSkill,
    seen: true,
    greeting: {
      from: state.gameTime,
      until: state.gameTime + 120,
      text: `Welcome to ${state.colonyName}, ${newcomer.name}!`,
      icon: '👋',
    },
  };
  setSpeechBubble(greeter, '👋', state.gameTime, 5, `Welcome, ${newcomer.name}!`);

  // Step 2: Bed allocation without duplicating or stealing living colonists' beds
  const allBeds = findStructuresOfType(state, ['bed']);
  const alreadyOwned = allBeds.find((b) => b.structure?.claimedBy === newcomer.id);
  let bedStatus: NewcomerOnboardingRecord['bedStatus'] = 'queued_need_bed';
  let bedTile: { x: number; y: number } | undefined;

  if (alreadyOwned) {
    bedStatus = 'kept_existing';
    bedTile = { x: alreadyOwned.x, y: alreadyOwned.y };
  } else {
    const unclaimed = allBeds.find((b) => {
      const ownerId = b.structure?.claimedBy;
      if (!ownerId) return true;
      const owner = findPawn(state, ownerId);
      return !owner || owner.dead;
    });
    if (unclaimed && unclaimed.structure) {
      unclaimed.structure.claimedBy = newcomer.id;
      bedStatus = 'claimed_existing';
      bedTile = { x: unclaimed.x, y: unclaimed.y };
    }
  }

  // Step 3: Workplace tour
  const workplace = pickWorkplaceForPawn(state, newcomer);
  const workplaceTourDone = Boolean(workplace);

  // Step 4: First social bond
  adjustRelation(state, newcomer.id, greeter.id, 14);
  adjustRelation(state, greeter.id, newcomer.id, 10);
  const bondOpinion = getRelation(state, newcomer.id, greeter.id).opinion;
  addPawnMemory(state, newcomer, {
    eventId: `onboard_${newcomer.id}`,
    kind: 'recruited',
    otherId: greeter.id,
    otherName: greeter.name,
    moodDelta: 8,
    opinionDelta: 10,
    summary: `Welcomed via ${input.pathway} by ${greeter.name}${workplace ? ` and toured ${workplace.structure}` : ''}.`,
  });

  const record: NewcomerOnboardingRecord = {
    id: existing?.id ?? nextId(store, 'onboard'),
    newcomerId: newcomer.id,
    newcomerName: newcomer.name,
    pathway: input.pathway,
    startedDay: state.day,
    greeterId: greeter.id,
    greeted: true,
    bedStatus,
    bedTile,
    workplaceTourDone,
    workplaceStructure: workplace?.structure,
    workplaceTile: workplace?.tile,
    firstBondPartnerId: greeter.id,
    firstBondOpinion: bondOpinion,
    completed: true,
  };
  if (existing) {
    Object.assign(existing, record);
  } else {
    store.onboardings.push(record);
  }
  return { ok: true, record };
}

// ============================================================================
// 9. RF-218: Cross-Household Reciprocity & Favors (Divergent Run Trajectories)
// ============================================================================

export function registerHousehold(
  state: GameState,
  input: { name: string; memberIds: string[]; pantryReserve?: number }
): { ok: boolean; household?: HouseholdProfile; error?: string } {
  const validMembers = Array.from(
    new Set(
      input.memberIds.filter((id) => {
        const p = findPawn(state, id);
        return Boolean(p && !p.dead && p.faction === 'colony');
      })
    )
  );
  if (!input.name.trim() || validMembers.length === 0) {
    return { ok: false, error: 'Household requires a name and at least one living colonist.' };
  }
  const store = getEverydayBonds16State(state);
  const household: HouseholdProfile = {
    id: nextId(store, 'house'),
    name: input.name.trim(),
    memberIds: validMembers,
    pantryReserve: wholeNonNeg(input.pantryReserve ?? 10),
    solidarityScore: 50,
    favorsGiven: 0,
    favorsReceived: 0,
    favorsRepaid: 0,
    favorsDefaulted: 0,
  };
  store.households.push(household);
  return { ok: true, household };
}

export function recordHouseholdFavor(
  state: GameState,
  input: {
    fromHouseholdId: string;
    toHouseholdId: string;
    kind: HouseholdFavorKind;
    value: number;
  }
): { ok: boolean; favor?: HouseholdFavor; error?: string } {
  if (input.fromHouseholdId === input.toHouseholdId) {
    return { ok: false, error: 'A household cannot owe a cross-household favor to itself.' };
  }
  const value = wholeNonNeg(input.value);
  if (value <= 0) return { ok: false, error: 'Favor value must be positive.' };

  const store = getEverydayBonds16State(state);
  const from = store.households.find((h) => h.id === input.fromHouseholdId);
  const to = store.households.find((h) => h.id === input.toHouseholdId);
  if (!from || !to) return { ok: false, error: 'Both households must be registered.' };

  const favor: HouseholdFavor = {
    id: nextId(store, 'hfavor'),
    fromHouseholdId: from.id,
    toHouseholdId: to.id,
    kind: input.kind,
    value,
    day: state.day,
    status: 'owed',
  };
  store.householdFavors.push(favor);
  from.favorsGiven += 1;
  to.favorsReceived += 1;
  from.solidarityScore = clamp(from.solidarityScore + Math.min(12, Math.ceil(value / 2)), 0, 100);
  to.solidarityScore = clamp(to.solidarityScore + Math.min(6, Math.ceil(value / 4)), 0, 100);

  if (from.memberIds[0] && to.memberIds[0]) {
    adjustRelation(state, to.memberIds[0], from.memberIds[0], 10);
  }
  return { ok: true, favor };
}

export function resolveHouseholdFavor(
  state: GameState,
  favorId: string,
  outcome: 'repay' | 'default',
  repaymentKind?: HouseholdFavorKind
): { ok: boolean; favor?: HouseholdFavor; error?: string } {
  const store = getEverydayBonds16State(state);
  const favor = store.householdFavors.find((f) => f.id === favorId);
  if (!favor) return { ok: false, error: 'Favor not found.' };
  if (favor.status !== 'owed') return { ok: false, error: 'Favor is already resolved.' };

  const from = store.households.find((h) => h.id === favor.fromHouseholdId);
  const to = store.households.find((h) => h.id === favor.toHouseholdId);

  if (outcome === 'repay') {
    favor.status = 'repaid';
    favor.repaidDay = state.day;
    favor.repaymentKind = repaymentKind ?? favor.kind;
    if (from) from.solidarityScore = clamp(from.solidarityScore + 10, 0, 100);
    if (to) {
      to.favorsRepaid += 1;
      to.solidarityScore = clamp(to.solidarityScore + 12, 0, 100);
    }
    if (from?.memberIds[0] && to?.memberIds[0]) {
      adjustRelation(state, from.memberIds[0], to.memberIds[0], 14);
    }
  } else {
    favor.status = 'defaulted';
    if (from) from.solidarityScore = clamp(from.solidarityScore - 12, 0, 100);
    if (to) {
      to.favorsDefaulted += 1;
      to.solidarityScore = clamp(to.solidarityScore - 18, 0, 100);
    }
    if (from?.memberIds[0] && to?.memberIds[0]) {
      adjustRelation(state, from.memberIds[0], to.memberIds[0], -18);
    }
  }
  return { ok: true, favor };
}

export function simulateLeanSeasonOutcome(
  state: GameState,
  severity: number
): LeanSeasonResult {
  const store = getEverydayBonds16State(state);
  const clampedSev = clamp(severity, 1, 25);
  if (store.households.length === 0) {
    const empty: LeanSeasonResult = {
      day: state.day,
      severity: clampedSev,
      pooledAidUnits: 0,
      householdsSustained: 0,
      householdsDistressed: 0,
      averageSolidarity: 0,
      moraleDelta: 0,
      survivalRate: 1,
    };
    store.leanSeasonHistory.push(empty);
    return empty;
  }

  // Households with solidarity >= 60 voluntarily share surplus pantry units into the mutual aid pool
  let pooledAid = 0;
  const effectiveReserve = new Map<string, number>();
  for (const h of store.households) {
    effectiveReserve.set(h.id, h.pantryReserve);
    if (h.solidarityScore >= 60 && h.pantryReserve > clampedSev) {
      const share = Math.floor((h.pantryReserve - clampedSev) * 0.65);
      pooledAid += share;
      effectiveReserve.set(h.id, h.pantryReserve - share);
    }
  }

  let poolRemaining = pooledAid;
  let sustained = 0;
  let distressed = 0;
  let solidaritySum = 0;

  for (const h of store.households) {
    solidaritySum += h.solidarityScore;
    let res = effectiveReserve.get(h.id) ?? 0;
    if (res < clampedSev && poolRemaining > 0 && h.solidarityScore >= 40) {
      const needed = clampedSev - res;
      const grant = Math.min(needed, poolRemaining);
      res += grant;
      poolRemaining -= grant;
    }
    if (res >= clampedSev) {
      sustained += 1;
    } else {
      distressed += 1;
    }
  }

  const avgSolidarity = Number((solidaritySum / store.households.length).toFixed(2));
  const survivalRate = Number((sustained / store.households.length).toFixed(3));
  const moraleDelta = distressed === 0 && pooledAid > 0 ? 10 : distressed > 0 ? -distressed * 7 : 0;

  const result: LeanSeasonResult = {
    day: state.day,
    severity: clampedSev,
    pooledAidUnits: pooledAid,
    householdsSustained: sustained,
    householdsDistressed: distressed,
    averageSolidarity: avgSolidarity,
    moraleDelta,
    survivalRate,
  };
  store.leanSeasonHistory.push(result);
  return result;
}

export function compareReciprocityTrajectories(
  stateA: GameState,
  stateB: GameState
): {
  solidarityDelta: number;
  repaidRatioDelta: number;
  leanSeasonSurvivalDelta: number;
  pooledAidDelta: number;
  trajectoryDiverged: boolean;
  summary: string;
} {
  const a = getEverydayBonds16State(stateA);
  const b = getEverydayBonds16State(stateB);

  const avgSol = (s: EverydayBonds16State) =>
    s.households.length > 0
      ? s.households.reduce((acc, h) => acc + h.solidarityScore, 0) / s.households.length
      : 0;
  const repaidRatio = (s: EverydayBonds16State) =>
    s.householdFavors.length > 0
      ? s.householdFavors.filter((f) => f.status === 'repaid').length / s.householdFavors.length
      : 0;
  const lastLean = (s: EverydayBonds16State) => s.leanSeasonHistory[s.leanSeasonHistory.length - 1];

  const solDelta = Number((avgSol(a) - avgSol(b)).toFixed(2));
  const repDelta = Number((repaidRatio(a) - repaidRatio(b)).toFixed(3));
  const leanA = lastLean(a);
  const leanB = lastLean(b);
  const survDelta = Number(((leanA?.survivalRate ?? 0) - (leanB?.survivalRate ?? 0)).toFixed(3));
  const aidDelta = (leanA?.pooledAidUnits ?? 0) - (leanB?.pooledAidUnits ?? 0);

  const trajectoryDiverged =
    Math.abs(solDelta) >= 15 || Math.abs(survDelta) >= 0.2 || Math.abs(aidDelta) >= 4;

  return {
    solidarityDelta: solDelta,
    repaidRatioDelta: repDelta,
    leanSeasonSurvivalDelta: survDelta,
    pooledAidDelta: aidDelta,
    trajectoryDiverged,
    summary: trajectoryDiverged
      ? `Runs diverged sharply: solidarity Δ${solDelta}, lean survival Δ${survDelta}, pooled aid Δ${aidDelta}.`
      : 'Runs show similar reciprocity trajectories.',
  };
}

// ============================================================================
// 10. RF-223: Deterioration Behavioral Shifts vs Thriving Breakthroughs
// ============================================================================

export function evaluateBehavioralPressureAndBreakthrough(
  state: GameState,
  pawnId: string,
  preferredGoal?: BreakthroughGoalKind
): {
  ok: boolean;
  report?: BehavioralConditionReport;
  breakthrough?: ConstructiveBreakthrough;
  error?: string;
} {
  const pawn = findPawn(state, pawnId);
  if (!pawn || pawn.dead || pawn.faction !== 'colony') {
    return { ok: false, error: 'Colonist must be alive.' };
  }
  const store = getEverydayBonds16State(state);

  // Physical score (0..100)
  const hpPct = pawn.maxHp > 0 ? (pawn.hp / pawn.maxHp) * 100 : 100;
  let physicalScore = hpPct * 0.4 + pawn.food * 0.3 + pawn.rest * 0.3;
  if (pawn.bleeding > 0) physicalScore -= 25;
  if (pawn.illness) physicalScore -= pawn.illness.severity * 35;
  physicalScore = Number(clamp(physicalScore, 0, 100).toFixed(1));

  // Relational score (0..100)
  const peers = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && p.id !== pawn.id
  );
  let avgOp = 0;
  let rivalCount = 0;
  if (peers.length > 0) {
    let sum = 0;
    for (const peer of peers) {
      const rel = getRelation(state, pawn.id, peer.id);
      sum += rel.opinion;
      if (rel.opinion <= -20 || rel.status === 'rival') rivalCount += 1;
    }
    avgOp = sum / peers.length;
  }
  const relationalScore = Number(clamp(50 + avgOp * 0.8 - rivalCount * 10, 0, 100).toFixed(1));

  const causes: string[] = [];
  let shift: BehavioralShiftKind = 'steady';
  let workSpeedModifier = 1.0;
  let socialFrictionDelta = 0;

  if (physicalScore < 45) {
    causes.push(`physical_deterioration (${physicalScore})`);
  }
  if (relationalScore < 40) {
    causes.push(`relational_strain (${relationalScore})`);
  }
  if (pawn.mood < 35) {
    causes.push(`low_mood (${Math.round(pawn.mood)})`);
  }

  if (physicalScore < 42 && pawn.rest < 35) {
    shift = 'exhausted_slump';
    workSpeedModifier = 0.7;
    socialFrictionDelta = -3;
  } else if (relationalScore < 38 && pawn.mood < 45) {
    shift = 'irritable_friction';
    workSpeedModifier = 0.85;
    socialFrictionDelta = -8;
  } else if (physicalScore < 50 && relationalScore < 50) {
    shift = 'withdrawal';
    workSpeedModifier = 0.8;
    socialFrictionDelta = -5;
  } else if (pawn.bleeding > 0 || (pawn.illness && pawn.illness.severity >= 0.4)) {
    shift = 'protective_vigilance';
    workSpeedModifier = 0.75;
    socialFrictionDelta = -2;
  }

  const eligibleForBreakthrough =
    shift === 'steady' &&
    physicalScore >= 72 &&
    relationalScore >= 60 &&
    pawn.mood >= 72 &&
    !pawn.downed &&
    !pawn.illness;

  const report: BehavioralConditionReport = {
    pawnId: pawn.id,
    day: state.day,
    physicalScore,
    relationalScore,
    shift,
    causes: causes.length > 0 ? causes : ['thriving_balanced_conditions'],
    workSpeedModifier,
    socialFrictionDelta,
    eligibleForBreakthrough,
  };
  store.behavioralReports.push(report);

  let breakthrough: ConstructiveBreakthrough | undefined;
  if (eligibleForBreakthrough) {
    const activeExisting = store.breakthroughs.find(
      (b) => b.pawnId === pawn.id && b.status === 'active'
    );
    if (activeExisting) {
      breakthrough = activeExisting;
    } else {
      const goal: BreakthroughGoalKind = preferredGoal ?? (
        pawn.skills.cooking >= pawn.skills.medical
          ? 'community_feast'
          : 'clinic_protocol'
      );
      const titles: Record<BreakthroughGoalKind, string> = {
        masterwork_tool: 'Forge Balanced Frontier Tool',
        community_feast: 'Prepare Uplifting Hearth Feast',
        clinic_protocol: 'Draft Sterile Triage Protocol',
        hearth_upgrade: 'Build Draft-Free Hearth Baffle',
      };
      breakthrough = {
        id: nextId(store, 'brk'),
        pawnId: pawn.id,
        pawnName: pawn.name,
        goal,
        title: titles[goal],
        createdDay: state.day,
        deadlineDay: state.day + 3,
        workRequired: 6,
        workDone: 0,
        neglectedDutiesCount: 0,
        neglectRiskLevel: 'low',
        status: 'active',
      };
      store.breakthroughs.push(breakthrough);
      setSpeechBubble(pawn, '💡', state.gameTime, 5, `Inspired: ${breakthrough.title}!`);
    }
  }

  return { ok: true, report, breakthrough };
}

export function progressBreakthrough(
  state: GameState,
  breakthroughId: string,
  hoursSpent: number,
  essentialDutyPending: boolean
): { ok: boolean; breakthrough?: ConstructiveBreakthrough; error?: string } {
  const store = getEverydayBonds16State(state);
  const brk = store.breakthroughs.find((b) => b.id === breakthroughId);
  if (!brk) return { ok: false, error: 'Breakthrough not found.' };
  if (brk.status !== 'active') {
    return { ok: false, error: `Breakthrough is already ${brk.status}.` };
  }
  if (state.day > brk.deadlineDay) {
    brk.status = 'expired';
    return { ok: false, error: 'Breakthrough missed its deadline and expired.' };
  }
  const pawn = findPawn(state, brk.pawnId);
  if (!pawn || pawn.dead) {
    brk.status = 'abandoned';
    return { ok: false, error: 'Breakthrough author unavailable.' };
  }

  const hrs = clamp(hoursSpent, 0.5, 12);
  brk.workDone = Number((brk.workDone + hrs).toFixed(2));
  if (essentialDutyPending) {
    brk.neglectedDutiesCount += 1;
    brk.neglectRiskLevel =
      brk.neglectedDutiesCount >= 3 ? 'high' : brk.neglectedDutiesCount >= 1 ? 'moderate' : 'low';
    upsertThought(
      pawn,
      'breakthrough_neglect_strain',
      'Essential chores slipped during inspired project',
      -4 * brk.neglectedDutiesCount,
      360,
      state.gameTime
    );
  }

  if (brk.workDone >= brk.workRequired) {
    brk.status = 'completed';
    brk.completedDay = state.day;
    brk.rewardSummary = `${pawn.name} completed "${brk.title}"${
      brk.neglectedDutiesCount > 0
        ? ` (with ${brk.neglectedDutiesCount} neglected essential duty warnings)`
        : ' cleanly'
    }.`;
    pawn.mood = clamp(pawn.mood + 12, 0, 100);
    addPawnMemory(state, pawn, {
      eventId: brk.id,
      kind: 'masterwork',
      moodDelta: 10,
      opinionDelta: 0,
      summary: brk.rewardSummary,
    });
  }
  return { ok: true, breakthrough: brk };
}

// ============================================================================
// 11. RF-224: Captive Release, Ransom & Recruitment Negotiation
// ============================================================================

export interface CaptureDownedRaiderResult {
  ok: boolean;
  captive?: CaptiveRecord;
  wardenId?: string;
  reason: string;
}

export interface CaptiveRosterEntry {
  pawnId: string;
  name: string;
  factionId: FactionId;
  factionLabel: string;
  hasPrisonBed: boolean;
  treatmentScore: number;
  trust: number;
  trustPct: number;
  resistance: number;
  daysHeld: number;
  mealsProvided: number;
  medicalTends: number;
  canRecruit: boolean;
  canRansom: boolean;
  canRelease: boolean;
  ransomSilver: number;
  releaseGoodwill: number;
  recruitBlockers: string[];
}

export interface CaptiveRosterSummary {
  held: CaptiveRosterEntry[];
  totalHeld: number;
  prisonBedCount: number;
  recruitedCount: number;
  ransomedCount: number;
  releasedCount: number;
}

const CAPTIVE_FACTION_FALLBACK_LABELS: Record<string, string> = {
  outlander_union: 'Outlander Union',
  starfarer_guild: 'Starfarer Guild',
  bloodclaw_pirates: 'Bloodclaw Pirates',
  mechanoid_hive: 'Mechanoid Hive',
};

function resolveCaptiveFactionLabel(state: GameState, factionId: FactionId): string {
  const matched = (state.factions ?? []).find((f) => f.id === factionId);
  if (matched?.name) return matched.name;
  if (Object.hasOwn(CAPTIVE_FACTION_FALLBACK_LABELS, factionId)) {
    return CAPTIVE_FACTION_FALLBACK_LABELS[factionId];
  }
  return String(factionId)
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function computeCaptiveRansomSilver(cap: CaptiveRecord): number {
  const base = 60;
  const treatmentBonus = Math.round((cap.treatmentScore - 50) * 0.5);
  return Math.max(20, base + treatmentBonus);
}

function computeCaptiveReleaseGoodwill(cap: CaptiveRecord): number {
  if (cap.originFactionId === 'mechanoid_hive') return 0;
  if (cap.abuseIncidents > 0 || cap.treatmentScore < 35) {
    return -Math.min(15, 5 + cap.abuseIncidents * 5);
  }
  const raw = 4 + Math.max(0, cap.treatmentScore - 40) * 0.15 + Math.max(0, cap.trustScore) * 0.08;
  return Math.max(4, Math.min(15, Math.round(raw)));
}

function computeCaptiveTrustPct(trustScore: number): number {
  // Maps trustScore -20..+20 (recruitment threshold) cleanly to 0..100%
  return Math.round(clamp(((trustScore + 20) / 40) * 100, 0, 100));
}

function trimCaptiveHistory(cap: CaptiveRecord): void {
  if (cap.history.length > 10) {
    cap.history.splice(0, cap.history.length - 10);
  }
}

export function registerCaptive(
  state: GameState,
  pawnId: string,
  originFactionId: FactionId,
  hasPrisonBed?: boolean
): { ok: boolean; captive?: CaptiveRecord; error?: string } {
  const pawn = findPawn(state, pawnId);
  if (!pawn || pawn.dead) return { ok: false, error: 'Captive must be alive.' };
  const store = getEverydayBonds16State(state);
  const prisonBeds = findStructuresOfType(state, ['prison_bed']);
  const bedPresent = hasPrisonBed ?? prisonBeds.length > 0;

  const captive: CaptiveRecord = {
    pawnId: pawn.id,
    pawnName: pawn.name,
    originFactionId,
    capturedDay: state.day,
    hasPrisonBed: bedPresent,
    treatmentScore: bedPresent ? 52 : 38,
    trustScore: bedPresent ? 5 : -5,
    mealsProvided: 0,
    medicalTends: 0,
    abuseIncidents: 0,
    neglectIncidents: 0,
    status: 'held',
    history: [`Day ${state.day}: Captured from ${originFactionId}.`],
  };
  store.captives[pawn.id] = captive;
  return { ok: true, captive };
}

/**
 * Wave 26 Track 2: Live capture & safe detention of a downed living non-withdrawing raider.
 * Strictly honors tribute truce (never touches withdrawing raiders) and grants ZERO freebies.
 */
export function captureDownedRaider(
  state: GameState,
  raiderId: string,
  wardenId?: string
): CaptureDownedRaiderResult {
  const raider = findPawn(state, raiderId);
  if (!raider || raider.dead) {
    return { ok: false, reason: 'Target raider is not alive.' };
  }
  if (raider.faction !== 'raider') {
    return { ok: false, reason: 'Only hostile raiders can be detained as captives.' };
  }
  if (!raider.downed) {
    return { ok: false, reason: 'Raider must be downed before capture.' };
  }
  if (!isAtCamp(raider) || isWithdrawingUnderTruce(raider) || raider.fleeing) {
    return { ok: false, reason: 'Cannot capture a withdrawing or departing raider.' };
  }

  const store = getEverydayBonds16State(state);
  const existing = store.captives[raider.id];
  if (existing && existing.status === 'held') {
    return {
      ok: true,
      captive: existing,
      wardenId,
      reason: `${raider.name} is already safely detained.`,
    };
  }

  let warden: Pawn | undefined;
  if (wardenId !== undefined) {
    warden = state.pawns.find(
      (p) => p.id === wardenId && p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
    );
    if (!warden) {
      return { ok: false, reason: 'Selected warden must be an active living colonist at camp.' };
    }
  } else {
    const candidates = state.pawns
      .filter((p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p))
      .sort(
        (a, b) =>
          (b.skills.intellectual + b.skills.medical) - (a.skills.intellectual + a.skills.medical) ||
          a.id.localeCompare(b.id)
      );
    warden = candidates[0];
    if (!warden) {
      return { ok: false, reason: 'No active colonist available to detain the downed raider.' };
    }
  }

  const originFactionId: FactionId = raider.factionId ?? 'bloodclaw_pirates';
  const prisonBeds = findStructuresOfType(state, ['prison_bed']);
  const occupiedKeys = new Set<string>();
  for (const cap of Object.values(store.captives)) {
    if (cap.status !== 'held' || cap.pawnId === raider.id) continue;
    const heldPawn = findPawn(state, cap.pawnId);
    if (heldPawn && !heldPawn.dead) {
      occupiedKeys.add(`${Math.floor(heldPawn.x)},${Math.floor(heldPawn.y)}`);
    }
  }
  const freePrisonBed = prisonBeds.find((t) => !occupiedKeys.has(`${t.x},${t.y}`)) ?? prisonBeds[0];
  const hasPrisonBed = Boolean(freePrisonBed);

  const reg = registerCaptive(state, raider.id, originFactionId, hasPrisonBed);
  if (!reg.ok || !reg.captive) {
    return { ok: false, reason: reg.error ?? 'Failed to register captive.' };
  }

  // Safely detain raider (stabilize active bleeding without granting free resources or HP buffs)
  raider.downed = true;
  raider.fleeing = false;
  raider.bleeding = 0;
  raider.path = [];
  raider.job = { type: 'idle', label: 'Detained captive' };
  if (freePrisonBed) {
    raider.x = freePrisonBed.x + 0.5;
    raider.y = freePrisonBed.y + 0.5;
  }

  const factionLabel = resolveCaptiveFactionLabel(state, originFactionId);
  const note = `${warden.name} detained ${raider.name} (${factionLabel})${hasPrisonBed ? ' in a prison bed' : ''}.`;
  reg.captive.history = [`Day ${state.day}: ${note}`];

  addAlert(state, 'Captive Detained', note, 'info', raider.x, raider.y);
  announce(state, {
    actor: warden,
    other: raider,
    category: 'house',
    title: 'Captive Detained',
    text: note,
    plan: `capture_raider_${raider.id}`,
  });

  return {
    ok: true,
    captive: reg.captive,
    wardenId: warden.id,
    reason: note,
  };
}

/**
 * Wave 26 Track 2: Pure read-only captive roster summary for UI & Autopilot governance.
 * Guaranteed zero mutation (safe on legacy saves with no everydayBonds16 store).
 */
export function getCaptiveRosterSummary(state: GameState): CaptiveRosterSummary {
  const prisonBedCount = getColonyIndex(state).structureCounts.prison_bed ?? 0;
  const store = (state as GameStateWithEverydayBonds16).everydayBonds16;
  if (!store || !isPlainObject(store.captives)) {
    return {
      held: [],
      totalHeld: 0,
      prisonBedCount,
      recruitedCount: 0,
      ransomedCount: 0,
      releasedCount: 0,
    };
  }

  const hasLivingColonist = state.pawns.some((p) => p.faction === 'colony' && !p.dead);
  const hasFoodReadiness =
    (state.resources.meal ?? 0) >= 2 || (state.resources.raw_food ?? 0) >= 8;

  const held: CaptiveRosterEntry[] = [];
  let recruitedCount = 0;
  let ransomedCount = 0;
  let releasedCount = 0;

  for (const cap of Object.values(store.captives)) {
    if (!cap || typeof cap !== 'object') continue;
    if (cap.status === 'recruited') {
      recruitedCount += 1;
      continue;
    }
    if (cap.status === 'ransomed') {
      ransomedCount += 1;
      continue;
    }
    if (cap.status === 'released') {
      releasedCount += 1;
      continue;
    }
    if (cap.status !== 'held') continue;

    const pawn = findPawn(state, cap.pawnId);
    if (!pawn || pawn.dead) continue;

    const recruitBlockers: string[] = [];
    if (!hasLivingColonist) {
      recruitBlockers.push('No living colonist available to negotiate.');
    }
    if (cap.abuseIncidents > 0 || cap.treatmentScore < 55) {
      recruitBlockers.push('Captive refuses recruitment due to poor treatment history.');
    }
    if (cap.trustScore < 20) {
      recruitBlockers.push(`Insufficient trust (${cap.trustScore} < 20) for recruitment.`);
    }
    if (!hasFoodReadiness) {
      recruitBlockers.push('Colony lacks food readiness to support a newly recruited member.');
    }

    const trustPct = computeCaptiveTrustPct(cap.trustScore);
    const resistance = Math.max(0, 100 - trustPct);
    const ransomSilver = computeCaptiveRansomSilver(cap);
    const releaseGoodwill = computeCaptiveReleaseGoodwill(cap);

    held.push({
      pawnId: cap.pawnId,
      name: pawn.name || cap.pawnName,
      factionId: cap.originFactionId,
      factionLabel: resolveCaptiveFactionLabel(state, cap.originFactionId),
      hasPrisonBed: Boolean(cap.hasPrisonBed),
      treatmentScore: cap.treatmentScore,
      trust: cap.trustScore,
      trustPct,
      resistance,
      daysHeld: Math.max(0, state.day - cap.capturedDay),
      mealsProvided: cap.mealsProvided,
      medicalTends: cap.medicalTends,
      canRecruit: recruitBlockers.length === 0,
      canRansom: hasLivingColonist && cap.abuseIncidents < 2,
      canRelease: hasLivingColonist,
      ransomSilver,
      releaseGoodwill,
      recruitBlockers,
    });
  }

  held.sort((a, b) => b.daysHeld - a.daysHeld || a.pawnId.localeCompare(b.pawnId));

  return {
    held,
    totalHeld: held.length,
    prisonBedCount,
    recruitedCount,
    ransomedCount,
    releasedCount,
  };
}

export function recordCaptiveTreatment(
  state: GameState,
  pawnId: string,
  event: 'humane_meal' | 'medical_tend' | 'respectful_talk' | 'abuse' | 'neglect'
): { ok: boolean; captive?: CaptiveRecord; error?: string } {
  const store = getEverydayBonds16State(state);
  const cap = store.captives[pawnId];
  if (!cap || cap.status !== 'held') return { ok: false, error: 'Active captive not found.' };

  switch (event) {
    case 'humane_meal':
      cap.mealsProvided += 1;
      cap.treatmentScore = clamp(cap.treatmentScore + 8, 0, 100);
      cap.trustScore = clamp(cap.trustScore + 6, -100, 100);
      cap.history.push(`Day ${state.day}: Provided warm meal.`);
      break;
    case 'medical_tend':
      cap.medicalTends += 1;
      cap.treatmentScore = clamp(cap.treatmentScore + 14, 0, 100);
      cap.trustScore = clamp(cap.trustScore + 12, -100, 100);
      cap.history.push(`Day ${state.day}: Treated wounds humanely.`);
      break;
    case 'respectful_talk':
      cap.treatmentScore = clamp(cap.treatmentScore + 5, 0, 100);
      cap.trustScore = clamp(cap.trustScore + 10, -100, 100);
      cap.history.push(`Day ${state.day}: Held respectful conversation.`);
      break;
    case 'abuse':
      cap.abuseIncidents += 1;
      cap.treatmentScore = clamp(cap.treatmentScore - 30, 0, 100);
      cap.trustScore = clamp(cap.trustScore - 35, -100, 100);
      cap.history.push(`Day ${state.day}: Mistreated captive (abuse recorded).`);
      break;
    case 'neglect':
      cap.neglectIncidents += 1;
      cap.treatmentScore = clamp(cap.treatmentScore - 16, 0, 100);
      cap.trustScore = clamp(cap.trustScore - 15, -100, 100);
      cap.history.push(`Day ${state.day}: Neglected food/care for captive.`);
      break;
  }
  trimCaptiveHistory(cap);
  return { ok: true, captive: cap };
}

export function evaluateCaptiveNegotiation(
  state: GameState,
  pawnId: string,
  option: CaptiveNegotiationOption,
  negotiatorId: string
): {
  allowed: boolean;
  option: CaptiveNegotiationOption;
  ransomSilver?: number;
  expectedPostReleaseTrust?: number;
  expectedGoodwillDelta?: number;
  blockers: string[];
} {
  const store = getEverydayBonds16State(state);
  const cap = store.captives[pawnId];
  const pawn = findPawn(state, pawnId);
  const negotiator = findPawn(state, negotiatorId);
  const blockers: string[] = [];

  if (!cap || cap.status !== 'held' || !pawn || pawn.dead) {
    return { allowed: false, option, blockers: ['Captive is not currently held alive.'] };
  }
  if (!negotiator || negotiator.dead || negotiator.faction !== 'colony') {
    return { allowed: false, option, blockers: ['Negotiator must be a living colonist.'] };
  }

  if (option === 'release') {
    const postTrust =
      cap.abuseIncidents > 0 || cap.treatmentScore < 35
        ? -25 - cap.abuseIncidents * 10
        : Math.round((cap.treatmentScore - 40) * 0.6 + cap.trustScore * 0.3);
    return {
      allowed: true,
      option,
      expectedPostReleaseTrust: clamp(postTrust, -80, 80),
      expectedGoodwillDelta: computeCaptiveReleaseGoodwill(cap),
      blockers: [],
    };
  }

  if (option === 'ransom') {
    const ransomSilver = computeCaptiveRansomSilver(cap);
    if (cap.abuseIncidents >= 2) {
      blockers.push('Origin faction refuses ransom due to severe abuse history.');
    }
    return {
      allowed: blockers.length === 0,
      option,
      ransomSilver,
      blockers,
    };
  }

  // Recruit requires humane treatment, trust, and colony readiness (beds/food).
  if (cap.abuseIncidents > 0 || cap.treatmentScore < 55) {
    blockers.push('Captive refuses recruitment due to poor treatment history.');
  }
  if (cap.trustScore < 20) {
    blockers.push(`Insufficient trust (${cap.trustScore} < 20) for recruitment.`);
  }
  const hasFoodReadiness = state.resources.meal >= 2 || state.resources.raw_food >= 8;
  if (!hasFoodReadiness) {
    blockers.push('Colony lacks food readiness to support a newly recruited member.');
  }
  return {
    allowed: blockers.length === 0,
    option,
    blockers,
  };
}

export function executeCaptiveNegotiation(
  state: GameState,
  pawnId: string,
  option: CaptiveNegotiationOption,
  negotiatorId: string
): {
  ok: boolean;
  captive?: CaptiveRecord;
  blockers?: string[];
  silverGained?: number;
  goodwillDelta?: number;
} {
  const evalRes = evaluateCaptiveNegotiation(state, pawnId, option, negotiatorId);
  if (!evalRes.allowed) {
    return { ok: false, blockers: evalRes.blockers };
  }
  const store = getEverydayBonds16State(state);
  const cap = store.captives[pawnId];
  const pawn = findPawn(state, pawnId)!;
  const negotiator = findPawn(state, negotiatorId)!;
  const factionLabel = resolveCaptiveFactionLabel(state, cap.originFactionId);

  cap.resolvedDay = state.day;
  if (option === 'release') {
    cap.status = 'released';
    cap.postReleaseTrust = evalRes.expectedPostReleaseTrust ?? 0;
    const goodwillDelta = evalRes.expectedGoodwillDelta ?? computeCaptiveReleaseGoodwill(cap);
    const faction = (state.factions ?? []).find((f) => f.id === cap.originFactionId);
    if (faction && faction.kind !== 'mech' && goodwillDelta !== 0) {
      faction.goodwill = clamp(faction.goodwill + goodwillDelta, -100, 100);
    }
    pawn.downed = false;
    pawn.fleeing = true;
    pawn.faction = 'visitor';
    cap.history.push(
      `Day ${state.day}: Released by ${negotiator.name} (post-release trust ${cap.postReleaseTrust}).`
    );
    trimCaptiveHistory(cap);
    const gwSign = goodwillDelta >= 0 ? '+' : '';
    const msg = `${negotiator.name} released captive ${pawn.name} to ${factionLabel} (${gwSign}${goodwillDelta} Goodwill).`;
    addAlert(state, 'Captive Released', msg, goodwillDelta >= 0 ? 'good' : 'warn', pawn.x, pawn.y);
    announce(state, {
      actor: negotiator,
      other: pawn,
      category: 'house',
      title: 'Captive Released',
      text: msg,
      plan: `captive_release_${pawn.id}`,
    });
    return { ok: true, captive: cap, goodwillDelta };
  }

  if (option === 'ransom') {
    const silver = evalRes.ransomSilver ?? 50;
    cap.status = 'ransomed';
    state.resources.silver += silver;
    pawn.downed = false;
    pawn.fleeing = true;
    pawn.faction = 'visitor';
    cap.history.push(`Day ${state.day}: Ransomed for ${silver} silver via ${negotiator.name}.`);
    trimCaptiveHistory(cap);
    const msg = `${negotiator.name} ransomed captive ${pawn.name} to ${factionLabel} for +${silver} Silver.`;
    addAlert(state, 'Captive Ransomed', msg, 'good', pawn.x, pawn.y);
    announce(state, {
      actor: negotiator,
      other: pawn,
      category: 'market',
      title: 'Captive Ransomed',
      text: msg,
      plan: `captive_ransom_${pawn.id}`,
    });
    return { ok: true, captive: cap, silverGained: silver };
  }

  // Recruit with gradual integration probation
  cap.status = 'recruited';
  cap.integrationStage = 'probation';
  cap.integrationProgress = 20;
  pawn.faction = 'colony';
  pawn.downed = false;
  pawn.fleeing = false;
  pawn.bleeding = 0;
  pawn.hp = Math.max(pawn.hp, Math.round(pawn.maxHp * 0.5));
  if (!pawn.roles) {
    pawn.roles = {
      builder: true,
      miner: true,
      grower: true,
      cook: false,
      doctor: false,
      hauler: true,
      researcher: false,
    };
  }
  if (!pawn.priorities) {
    pawn.priorities = {
      builder: 2,
      miner: 2,
      grower: 2,
      cook: 0,
      doctor: 0,
      hauler: 2,
      researcher: 0,
    };
  }
  if (!pawn.schedule) pawn.schedule = 'standard';
  pawn.job = { type: 'idle', label: 'Integrating into colony' };
  adjustRelation(state, pawn.id, negotiator.id, 15);
  addPawnMemory(state, pawn, {
    eventId: `recruit_${pawn.id}_${state.day}`,
    kind: 'recruited',
    otherId: negotiator.id,
    otherName: negotiator.name,
    moodDelta: 8,
    opinionDelta: 12,
    summary: `Agreed to join after humane care and negotiation with ${negotiator.name}.`,
  });
  cap.history.push(`Day ${state.day}: Recruited by ${negotiator.name}; entered probation integration.`);
  trimCaptiveHistory(cap);
  const msg = `${pawn.name} joined the colony after humane care from ${negotiator.name}.`;
  addAlert(state, 'Captive Recruited', msg, 'good', pawn.x, pawn.y);
  announce(state, {
    actor: negotiator,
    other: pawn,
    category: 'house',
    title: 'Captive Recruited',
    text: msg,
    plan: `captive_recruit_${pawn.id}`,
  });
  return { ok: true, captive: cap };
}

export function advanceCaptiveIntegration(
  state: GameState,
  pawnId: string,
  sharedWorkDays: number
): { ok: boolean; stage?: 'probation' | 'trusted_member'; progress?: number; error?: string } {
  const store = getEverydayBonds16State(state);
  const cap = store.captives[pawnId];
  if (!cap || cap.status !== 'recruited') {
    return { ok: false, error: 'Recruited captive record not found.' };
  }
  const days = Math.max(1, Math.floor(sharedWorkDays));
  const nextProgress = clamp((cap.integrationProgress ?? 0) + days * 25, 0, 100);
  cap.integrationProgress = nextProgress;
  if (nextProgress >= 100) {
    cap.integrationStage = 'trusted_member';
    cap.history.push(`Day ${state.day}: Completed gradual integration as trusted colony member.`);
    trimCaptiveHistory(cap);
  }
  return { ok: true, stage: cap.integrationStage, progress: cap.integrationProgress };
}

// ============================================================================
// 12. RF-242: Titles, Local Culture & Inheritance as Real Responsibilities
// ============================================================================

export function conferCivicTitle(
  state: GameState,
  input: {
    kind: CivicTitleKind;
    label: string;
    holderId: string;
    crossTownObligations: string[];
    mentoringDutiesRequired: number;
    culturalTenet: string;
  }
): { ok: boolean; title?: CivicTitleRecord; error?: string } {
  const holder = findPawn(state, input.holderId);
  if (!holder || holder.dead || holder.faction !== 'colony' || !isAtCamp(holder)) {
    return { ok: false, error: 'Title holder must be a living colonist at camp.' };
  }
  const store = getEverydayBonds16State(state);
  if (store.titles.some((t) => t.kind === input.kind && t.active)) {
    return { ok: false, error: `Active title of kind "${input.kind}" already has a holder.` };
  }

  const title: CivicTitleRecord = {
    id: nextId(store, 'title'),
    kind: input.kind,
    label: input.label.trim() || input.kind,
    holderId: holder.id,
    holderName: holder.name,
    conferredDay: state.day,
    crossTownObligations: input.crossTownObligations.map((s) => s.trim()).filter(Boolean),
    obligationsFulfilled: 0,
    obligationsNeglected: 0,
    mentoringDutiesRequired: Math.max(1, Math.floor(input.mentoringDutiesRequired)),
    mentoringDutiesCompleted: 0,
    culturalTenet: input.culturalTenet.trim() || 'Shared frontier hospitality',
    legitimacy: 70,
    lineageChain: [
      {
        holderId: holder.id,
        holderName: holder.name,
        fromDay: state.day,
        preparedTransition: true,
      },
    ],
    active: true,
  };
  holder.epithet = title.label;
  store.titles.push(title);
  return { ok: true, title };
}

export function recordTitleDuty(
  state: GameState,
  titleId: string,
  duty: 'cross_town_fulfilled' | 'cross_town_neglected' | 'mentoring_session'
): { ok: boolean; title?: CivicTitleRecord; error?: string } {
  const store = getEverydayBonds16State(state);
  const title = store.titles.find((t) => t.id === titleId && t.active);
  if (!title) return { ok: false, error: 'Active civic title not found.' };

  if (duty === 'cross_town_fulfilled') {
    title.obligationsFulfilled += 1;
    title.legitimacy = clamp(title.legitimacy + 8, 0, 100);
  } else if (duty === 'cross_town_neglected') {
    title.obligationsNeglected += 1;
    title.legitimacy = clamp(title.legitimacy - 15, 0, 100);
  } else {
    title.mentoringDutiesCompleted += 1;
    title.legitimacy = clamp(title.legitimacy + 6, 0, 100);
  }
  return { ok: true, title };
}

export function evaluateCulturalValueTension(
  state: GameState,
  input: {
    pawnAId: string;
    pawnBId: string;
    axis: CulturalValueAxis;
    positionA: string;
    positionB: string;
    resolution?: 'compromise' | 'uphold_tradition' | 'adopt_reform';
  }
): { ok: boolean; record?: CulturalTensionRecord; error?: string } {
  if (input.pawnAId === input.pawnBId) {
    return { ok: false, error: 'Cultural value tension requires two distinct colonists.' };
  }
  const a = findPawn(state, input.pawnAId);
  const b = findPawn(state, input.pawnBId);
  if (!a || !b || a.dead || b.dead) {
    return { ok: false, error: 'Both colonists must be alive.' };
  }
  const store = getEverydayBonds16State(state);
  const ageGap = Math.abs((a.age ?? 30) - (b.age ?? 30));
  const rel = getRelation(state, a.id, b.id).opinion;
  const tensionScore = clamp(Math.round(35 + ageGap * 0.8 - rel * 0.3), 10, 95);

  let outcomeNote: string | undefined;
  if (input.resolution === 'compromise') {
    adjustRelation(state, a.id, b.id, 8);
    outcomeNote = 'Bridged generational values through practical compromise.';
  } else if (input.resolution === 'uphold_tradition') {
    adjustRelation(state, a.id, b.id, -4);
    outcomeNote = 'Preserved elder frontier custom while noting younger dissent.';
  } else if (input.resolution === 'adopt_reform') {
    adjustRelation(state, a.id, b.id, -3);
    outcomeNote = 'Adopted frontier reform while keeping respect for predecessors.';
  }

  const record: CulturalTensionRecord = {
    id: nextId(store, 'ctens'),
    day: state.day,
    pawnAId: a.id,
    pawnBId: b.id,
    axis: input.axis,
    positionA: input.positionA.trim(),
    positionB: input.positionB.trim(),
    tensionScore,
    resolution: input.resolution,
    outcomeNote,
  };
  store.culturalTensions.push(record);
  return { ok: true, record };
}

export function transferTitleAndLineage(
  state: GameState,
  titleId: string,
  heirId: string
): {
  ok: boolean;
  preparedTransition?: boolean;
  legitimacyAfter?: number;
  title?: CivicTitleRecord;
  error?: string;
} {
  const store = getEverydayBonds16State(state);
  const title = store.titles.find((t) => t.id === titleId && t.active);
  if (!title) return { ok: false, error: 'Active civic title not found.' };
  const heir = findPawn(state, heirId);
  if (!heir || heir.dead || heir.faction !== 'colony') {
    return { ok: false, error: 'Heir must be a living colonist.' };
  }
  if (heir.id === title.holderId) {
    return { ok: false, error: 'Cannot transfer title to the current holder.' };
  }

  const preparedTransition = title.mentoringDutiesCompleted >= title.mentoringDutiesRequired;
  const lastLink = title.lineageChain[title.lineageChain.length - 1];
  if (lastLink) lastLink.toDay = state.day;

  title.holderId = heir.id;
  title.holderName = heir.name;
  title.mentoringDutiesCompleted = 0;
  title.legitimacy = preparedTransition
    ? clamp(title.legitimacy + 10, 0, 100)
    : clamp(title.legitimacy - 22, 10, 100);

  title.lineageChain.push({
    holderId: heir.id,
    holderName: heir.name,
    fromDay: state.day,
    preparedTransition,
  });
  heir.epithet = title.label;

  return {
    ok: true,
    preparedTransition,
    legitimacyAfter: title.legitimacy,
    title,
  };
}

// ============================================================================
// 13. RF-280: Hygiene, Crowding & Rest-Space Quality -> Stress & Illness Risk
// ============================================================================

export function assessEnvironmentQuality(
  state: GameState,
  zone: {
    id: string;
    label: string;
    activity: WorkActivityKind;
    x: number;
    y: number;
    radius: number;
  }
): SpaceQualityAssessment {
  const cx = clamp(Math.floor(zone.x), 0, state.width - 1);
  const cy = clamp(Math.floor(zone.y), 0, state.height - 1);
  const r = clamp(Math.floor(zone.radius), 1, 8);

  let tileCount = 0;
  let filthSum = 0;
  let flooredTiles = 0;
  let indoorTiles = 0;
  let beds = 0;
  let lights = 0;

  for (let y = Math.max(0, cy - r); y <= Math.min(state.height - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(state.width - 1, cx + r); x++) {
      const tile = state.tiles[y]?.[x];
      if (!tile) continue;
      tileCount += 1;
      filthSum += clamp(tile.filth ?? 0, 0, 1);
      if (tile.terrain === 'wood_floor' || tile.terrain === 'stone_floor') flooredTiles += 1;
      if (isTileIndoors(state, x, y)) indoorTiles += 1;
      if (tile.structure?.type === 'bed' || tile.structure?.type === 'med_bed') beds += 1;
      if (tile.structure?.type === 'lamp' || tile.structure?.type === 'torch') lights += 1;
    }
  }

  const occupants = state.pawns.filter(
    (p) =>
      p.faction === 'colony' &&
      !p.dead &&
      isAtCamp(p) &&
      Math.abs(p.x - cx) <= r &&
      Math.abs(p.y - cy) <= r
  );
  const sickOccupants = occupants.filter((p) => Boolean(p.illness && p.illness.severity > 0.1)).length;

  const avgFilth = tileCount > 0 ? filthSum / tileCount : 0;
  const floorRatio = tileCount > 0 ? flooredTiles / tileCount : 0;
  const hygieneScore = Number(clamp(90 - avgFilth * 85 + floorRatio * 10, 0, 100).toFixed(1));

  const areaPerPerson = occupants.length > 0 ? tileCount / occupants.length : tileCount;
  const crowdingRaw = occupants.length === 0 ? 0 : clamp((12 - areaPerPerson) * 10, 0, 100);
  const crowdingScore = Number(crowdingRaw.toFixed(1));

  const indoorRatio = tileCount > 0 ? indoorTiles / tileCount : 0;
  const restRaw =
    hygieneScore * 0.45 +
    (100 - crowdingScore) * 0.3 +
    Math.min(15, beds * 5) +
    Math.min(10, lights * 5) +
    indoorRatio * 10;
  const restSpaceQuality = Number(clamp(restRaw, 0, 100).toFixed(1));

  // Activity-weighted illness & contagion risks
  const hygieneDeficit = (100 - hygieneScore) / 100;
  const crowdingFactor = crowdingScore / 100;
  const activityBase =
    zone.activity === 'kitchen'
      ? 0.45
      : zone.activity === 'infirmary'
        ? 0.4
        : zone.activity === 'dormitory'
          ? 0.3
          : 0.25;

  const illnessRisk = Number(
    clamp(activityBase * (hygieneDeficit * 0.75 + crowdingFactor * 0.45), 0.01, 0.95).toFixed(3)
  );
  const contagionRisk = Number(
    clamp(
      crowdingFactor * 0.45 + hygieneDeficit * 0.3 + sickOccupants * 0.14,
      0.01,
      0.95
    ).toFixed(3)
  );
  const workerStressDelta = Number(
    clamp((restSpaceQuality - 55) * 0.28 - crowdingFactor * 8, -20, 12).toFixed(1)
  );
  const recoveryMultiplier = Number(
    clamp(0.6 + (restSpaceQuality / 100) * 0.85, 0.55, 1.45).toFixed(2)
  );

  const assessment: SpaceQualityAssessment = {
    zoneId: zone.id,
    label: zone.label,
    activity: zone.activity,
    day: state.day,
    hygieneScore,
    crowdingScore,
    restSpaceQuality,
    workerStressDelta,
    illnessRisk,
    contagionRisk,
    recoveryMultiplier,
    tileCount,
    occupantCount: occupants.length,
  };

  const store = getEverydayBonds16State(state);
  store.spaceAssessments.push(assessment);
  if (store.spaceAssessments.length > 40) store.spaceAssessments.shift();
  return assessment;
}

export function applyWorkplaceHealthImpact(
  state: GameState,
  assessment: SpaceQualityAssessment,
  pawnIds: string[],
  hoursExposed: number
): {
  affectedCount: number;
  illnessTriggeredIds: string[];
  averageRecoveryMultiplier: number;
} {
  const hrs = clamp(hoursExposed, 0.5, 24);
  const illnessTriggeredIds: string[] = [];
  let affectedCount = 0;

  for (const pid of pawnIds) {
    const p = findPawn(state, pid);
    if (!p || p.dead || !isAtCamp(p)) continue;
    affectedCount += 1;

    p.mood = clamp(p.mood + assessment.workerStressDelta * (hrs / 6), 0, 100);
    if (assessment.workerStressDelta < -3) {
      upsertThought(
        p,
        `space_stress_${assessment.zoneId}`,
        `Cramped or filthy ${assessment.label}`,
        Math.round(assessment.workerStressDelta),
        400,
        state.gameTime
      );
    } else if (assessment.workerStressDelta >= 4) {
      upsertThought(
        p,
        `space_comfort_${assessment.zoneId}`,
        `Clean restful ${assessment.label}`,
        Math.round(assessment.workerStressDelta),
        400,
        state.gameTime
      );
    }

    // Recovery acceleration or slowdown for existing illness
    if (p.illness) {
      p.illness.immunity = clamp(
        p.illness.immunity + 0.04 * assessment.recoveryMultiplier * (hrs / 4),
        0,
        1
      );
    } else {
      // Deterministic cross-activity illness trigger when risk * exposure crosses threshold
      const exposureRisk = (assessment.illnessRisk + assessment.contagionRisk * 0.5) * (hrs / 8);
      if (exposureRisk >= 0.42) {
        const illnessName =
          assessment.activity === 'kitchen'
            ? 'Foodborne Stomach Fever'
            : assessment.activity === 'infirmary'
              ? 'Ward Cross-Infection'
              : 'Crowded Camp Fever';
        p.illness = { name: illnessName, severity: 0.35, immunity: 0.1 };
        illnessTriggeredIds.push(p.id);
      }
    }
  }

  return {
    affectedCount,
    illnessTriggeredIds,
    averageRecoveryMultiplier: assessment.recoveryMultiplier,
  };
}

export function cleanSpaceTiles(
  state: GameState,
  x: number,
  y: number,
  radius: number
): number {
  const cx = clamp(Math.floor(x), 0, state.width - 1);
  const cy = clamp(Math.floor(y), 0, state.height - 1);
  const r = clamp(Math.floor(radius), 1, 8);
  let cleaned = 0;
  for (let ty = Math.max(0, cy - r); ty <= Math.min(state.height - 1, cy + r); ty++) {
    for (let tx = Math.max(0, cx - r); tx <= Math.min(state.width - 1, cx + r); tx++) {
      const tile = state.tiles[ty]?.[tx];
      if (tile && (tile.filth ?? 0) > 0) {
        tile.filth = 0;
        cleaned += 1;
      }
    }
  }
  return cleaned;
}

// ============================================================================
// 13B. Wave 15: Multi-Generation Family Legacy, Mentorship & Heirloom Naming
// ============================================================================

export const FAMILY_BIRTH_COOLDOWN_DAYS = 10;
export const FAMILY_MAX_COLONY_POP = 20;
export const HEIRLOOM_MIN_AFFINITY = 70;
export const HEARTH_MENTORSHIP_RADIUS = 5.5;

const FAMILY_SKILL_KEYS: readonly SkillKey[] = [
  'construction',
  'cooking',
  'growing',
  'medical',
  'mining',
  'intellectual',
  'shooting',
  'melee',
] as const;

const HEARTH_STRUCTURE_TYPES: StructureType[] = [
  'campfire',
  'stove',
  'table',
  'tavern_bar',
  'hearth_cafe',
];

const FRONTIER_CHILD_NAMES: readonly string[] = [
  'Pip',
  'Wren',
  'Rowan',
  'Lark',
  'Clover',
  'Finch',
  'Tansy',
  'Alder',
  'Juniper',
  'Reed',
  'Hazel',
  'Bramble',
  'Maple',
  'Kestrel',
  'Robin',
  'Briar',
] as const;

const CHILD_SHIRT_COLORS: readonly string[] = [
  '#d97706',
  '#2f855a',
  '#b45309',
  '#2b6cb0',
  '#9b2c2c',
  '#4c7c59',
] as const;

function stableFamilyHash(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function capitalizeWord(raw: string): string {
  if (!raw) return '';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function resolveFamilyLifeStage(pawn: Pawn): FamilyLifeStage {
  const explicit = (pawn as PawnWithFamilyMeta).lifeStage;
  if (explicit === 'child' || explicit === 'youth' || explicit === 'adult' || explicit === 'elder') {
    return explicit;
  }
  const age = Number.isFinite(pawn.age) ? pawn.age! : pawn.isYouth ? 14 : 26;
  if (age < 12) return 'child';
  if (age < 18 || pawn.isYouth) return 'youth';
  if (age >= 58) return 'elder';
  return 'adult';
}

function resolvePawnGenerationReadOnly(
  state: GameState,
  pawn: Pawn,
  legacy?: FamilyLegacyStore
): number {
  const metaGen = (pawn as PawnWithFamilyMeta).generation;
  if (typeof metaGen === 'number' && Number.isFinite(metaGen) && metaGen >= 1) {
    return Math.floor(metaGen);
  }
  const stored = legacy?.members?.[pawn.id]?.generation;
  if (typeof stored === 'number' && Number.isFinite(stored) && stored >= 1) {
    return Math.floor(stored);
  }
  const civicChild = state.civicLife?.children?.find((c) => c.id === pawn.id);
  if (civicChild && Number.isFinite(civicChild.generation) && civicChild.generation >= 1) {
    return Math.floor(civicChild.generation);
  }
  return 1;
}

function resolvePawnParentIdsReadOnly(
  state: GameState,
  pawn: Pawn,
  legacy?: FamilyLegacyStore
): string[] {
  const metaParents = (pawn as PawnWithFamilyMeta).parentIds;
  if (Array.isArray(metaParents) && metaParents.length > 0) {
    return metaParents.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, 2);
  }
  const stored = legacy?.members?.[pawn.id]?.parentIds;
  if (Array.isArray(stored) && stored.length > 0) {
    return stored.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, 2);
  }
  const civicChild = state.civicLife?.children?.find((c) => c.id === pawn.id);
  if (civicChild?.parent) {
    return [civicChild.parent];
  }
  return [];
}

function ensureFamilyLegacyStore(state: GameState): FamilyLegacyStore {
  const store = getEverydayBonds16State(state);
  if (!store.familyLegacy || !isPlainObject(store.familyLegacy)) {
    store.familyLegacy = createFamilyLegacyStore();
  }
  const fl = store.familyLegacy;
  if (!isPlainObject(fl.members)) fl.members = {};
  if (!Array.isArray(fl.mentorshipPairs)) fl.mentorshipPairs = [];
  if (!Array.isArray(fl.heirlooms)) fl.heirlooms = [];
  if (!Array.isArray(fl.familyLineage)) fl.familyLineage = [];
  return fl;
}

export function setFamilyGrowthOptIn(state: GameState, enabled: boolean): boolean {
  const fl = ensureFamilyLegacyStore(state);
  fl.familyGrowthOptIn = Boolean(enabled);
  return fl.familyGrowthOptIn;
}

function isFamilyGrowthAllowed(
  state: GameState,
  fl: FamilyLegacyStore,
  options?: FamilyLegacyStepOptions
): boolean {
  if (state.autopilot?.invite === true) return true;
  if (options?.allowFamilyGrowth === true) return true;
  if (fl.familyGrowthOptIn === true) return true;
  return false;
}

function findSpousePairs(state: GameState, colonists: Pawn[]): Array<[Pawn, Pawn]> {
  const sorted = colonists.slice().sort((a, b) => a.id.localeCompare(b.id));
  const pairs: Array<[Pawn, Pawn]> = [];
  const paired = new Set<string>();
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    if (paired.has(a.id)) continue;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (paired.has(b.id)) continue;
      const ab = state.relationships?.[a.id]?.[b.id];
      const ba = state.relationships?.[b.id]?.[a.id];
      if (ab?.status === 'spouse' && ba?.status === 'spouse') {
        pairs.push([a, b]);
        paired.add(a.id);
        paired.add(b.id);
        break;
      }
    }
  }
  return pairs;
}

function deriveHouseName(state: GameState, a: Pawn, b?: Pawn): string {
  const eb = (state as GameStateWithEverydayBonds16).everydayBonds16;
  if (eb && Array.isArray(eb.households)) {
    const existing = eb.households.find(
      (h) => h.memberIds.includes(a.id) && (!b || h.memberIds.includes(b.id))
    );
    if (existing?.name) return existing.name;
  }
  return b ? `House of ${a.name} & ${b.name}` : `House of ${a.name}`;
}

function resolveCherishedItem(
  state: GameState,
  store: EverydayBonds16State,
  a: Pawn,
  b: Pawn
): { owner: Pawn; partner: Pawn; baseItem: string; label: string } | null {
  const candidates: Array<{ owner: Pawn; partner: Pawn }> = [
    { owner: a, partner: b },
    { owner: b, partner: a },
  ];
  for (const { owner, partner } of candidates) {
    if (owner.weapon && owner.weapon !== 'fists') {
      const weaponDef = WEAPONS[owner.weapon];
      const label = weaponDef?.name ?? capitalizeWord(owner.weapon);
      return { owner, partner, baseItem: owner.weapon, label };
    }
  }
  for (const { owner, partner } of candidates) {
    const arc = store.openingArcs.find(
      (o) => o.protagonistId === owner.id && typeof o.personalTool === 'string' && o.personalTool.length > 0
    );
    if (arc?.personalTool) {
      const label = arc.personalTool
        .split(/\s+/)
        .map(capitalizeWord)
        .join(' ');
      return { owner, partner, baseItem: arc.personalTool, label };
    }
    if (owner.workGear?.kind) {
      const label = `Frontier ${capitalizeWord(owner.workGear.kind)}`;
      return { owner, partner, baseItem: owner.workGear.kind, label };
    }
  }
  return null;
}

function hasActiveColonyEmergency(state: GameState, campCrew: Pawn[]): boolean {
  if (state.gameOver || state.victory) return true;
  if (state.pawns.some((p) => p.faction === 'raider' && !p.dead)) return true;
  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < state.width; x++) {
      if ((row[x]?.fire ?? 0) > 0) return true;
    }
  }
  for (const p of campCrew) {
    if (
      p.downed ||
      p.bleeding > 0 ||
      p.food < 25 ||
      p.mentalBreakUntil > state.gameTime ||
      (p.illness && p.illness.severity >= 0.45)
    ) {
      return true;
    }
  }
  return false;
}

function findShelteredBedTiles(state: GameState): Tile[] {
  const idx = getColonyIndex(state);
  const beds = idx.structureTiles.bed ?? [];
  const sheltered: Tile[] = [];
  for (let i = 0; i < beds.length; i++) {
    const tile = beds[i];
    if (!tile.structure || tile.structure.hp <= 0 || tile.designation === 'deconstruct') continue;
    if (isTileIndoors(state, tile.x, tile.y)) {
      sheltered.push(tile);
    }
  }
  return sheltered;
}

function pushLineageMilestone(
  fl: FamilyLegacyStore,
  milestone: FamilyLineageMilestone
): void {
  fl.familyLineage.push(milestone);
  if (fl.familyLineage.length > 16) {
    fl.familyLineage.splice(0, fl.familyLineage.length - 16);
  }
}

function pruneFamilyMembers(state: GameState, fl: FamilyLegacyStore): void {
  const livingIds = new Set(
    state.pawns.filter((p) => p.faction === 'colony' && !p.dead).map((p) => p.id)
  );
  const keys = Object.keys(fl.members);
  if (keys.length <= 28) return;
  const historical = keys
    .filter((id) => !livingIds.has(id))
    .sort((a, b) => (fl.members[a]?.joinedDay ?? 0) - (fl.members[b]?.joinedDay ?? 0));
  while (Object.keys(fl.members).length > 28 && historical.length > 0) {
    const dropId = historical.shift()!;
    delete fl.members[dropId];
  }
}

function isNearHearthOrIndoorsTogether(
  state: GameState,
  hearthTiles: Tile[],
  a: Pawn,
  b: Pawn
): boolean {
  if (Math.hypot(a.x - b.x, a.y - b.y) > 4.5) return false;
  for (let i = 0; i < hearthTiles.length; i++) {
    const h = hearthTiles[i];
    const hx = h.x + 0.5;
    const hy = h.y + 0.5;
    if (
      Math.hypot(a.x - hx, a.y - hy) <= HEARTH_MENTORSHIP_RADIUS ||
      Math.hypot(b.x - hx, b.y - hy) <= HEARTH_MENTORSHIP_RADIUS
    ) {
      return true;
    }
  }
  return (
    isTileIndoors(state, Math.floor(a.x), Math.floor(a.y)) &&
    isTileIndoors(state, Math.floor(b.x), Math.floor(b.y))
  );
}

function pickTeachableSkill(mentor: Pawn, learner: Pawn): SkillKey | null {
  let bestSkill: SkillKey | null = null;
  let bestGap = 0;
  let bestMentorLevel = 0;

  for (const skill of FAMILY_SKILL_KEYS) {
    const mLvl = mentor.skills[skill] ?? 0;
    const lLvl = learner.skills[skill] ?? 0;
    if (mLvl < 4 || lLvl >= 16 || mLvl <= lLvl) continue;
    const gap = mLvl - lLvl;
    if (
      bestSkill === null ||
      gap > bestGap ||
      (gap === bestGap && mLvl > bestMentorLevel) ||
      (gap === bestGap && mLvl === bestMentorLevel && skill < bestSkill)
    ) {
      bestSkill = skill;
      bestGap = gap;
      bestMentorLevel = mLvl;
    }
  }

  return bestSkill;
}

/**
 * Pure read-only family tree & mentorship summary (100% English, bounded, save-safe).
 * Never mutates GameState.
 */
export function getFamilyTreeSummary(state: GameState): FamilyTreeSummary {
  const eb = (state as GameStateWithEverydayBonds16).everydayBonds16;
  const fl = eb?.familyLegacy;
  const colonyPawns = state.pawns.filter((p) => p.faction === 'colony');
  const livingColonists = colonyPawns.filter((p) => !p.dead);
  const pawnById = new Map<string, Pawn>(colonyPawns.map((p) => [p.id, p]));

  const lifeStageCounts: Record<FamilyLifeStage, number> = {
    child: 0,
    youth: 0,
    adult: 0,
    elder: 0,
  };
  const generationCounts: Record<number, number> = {};
  const genBucketsMap = new Map<number, FamilyTreeGenerationBucket>();

  for (const pawn of colonyPawns) {
    const gen = resolvePawnGenerationReadOnly(state, pawn, fl);
    const stage = resolveFamilyLifeStage(pawn);
    const parentIds = resolvePawnParentIdsReadOnly(state, pawn, fl);
    if (!pawn.dead) {
      lifeStageCounts[stage] += 1;
      generationCounts[gen] = (generationCounts[gen] ?? 0) + 1;
    }
    let bucket = genBucketsMap.get(gen);
    if (!bucket) {
      bucket = { generation: gen, count: 0, livingCount: 0, members: [] };
      genBucketsMap.set(gen, bucket);
    }
    bucket.count += 1;
    if (!pawn.dead) bucket.livingCount += 1;
    if (bucket.members.length < 24) {
      bucket.members.push({
        pawnId: pawn.id,
        name: pawn.name,
        lifeStage: stage,
        parentIds,
        alive: !pawn.dead,
      });
    }
  }

  const generations = Array.from(genBucketsMap.values()).sort(
    (a, b) => a.generation - b.generation
  );
  const highestGeneration =
    generations.length > 0 ? generations[generations.length - 1].generation : 1;

  // Build compact family groups from bonded spouse pairs + parent-child links
  const spousePairs = findSpousePairs(state, livingColonists);
  const families: FamilyTreeGroupSummary[] = [];
  const usedInFamily = new Set<string>();

  for (const [a, b] of spousePairs) {
    const houseName = deriveHouseName(state, a, b);
    const children = colonyPawns
      .filter((p) => {
        const pids = resolvePawnParentIdsReadOnly(state, p, fl);
        return pids.includes(a.id) || pids.includes(b.id);
      })
      .sort((x, y) => x.id.localeCompare(y.id));

    const livingChild = children.find((c) => !c.dead);
    const storedHeirId = fl?.members?.[a.id]?.heirId ?? fl?.members?.[b.id]?.heirId;
    const heirId = livingChild?.id ?? storedHeirId ?? b.id;
    const heirName = pawnById.get(heirId)?.name ?? fl?.members?.[heirId]?.name;
    const heirloomNames = (fl?.heirlooms ?? [])
      .filter(
        (h) =>
          (h.ownerId === a.id && h.partnerId === b.id) ||
          (h.ownerId === b.id && h.partnerId === a.id)
      )
      .map((h) => h.itemName)
      .slice(0, 4);

    let maxGen = Math.max(
      resolvePawnGenerationReadOnly(state, a, fl),
      resolvePawnGenerationReadOnly(state, b, fl)
    );
    for (const c of children) {
      maxGen = Math.max(maxGen, resolvePawnGenerationReadOnly(state, c, fl));
    }

    families.push({
      id: `fam_${a.id}_${b.id}`,
      houseName,
      spouseIds: [a.id, b.id],
      spouseNames: [a.name, b.name],
      childIds: children.map((c) => c.id),
      childNames: children.map((c) => c.name),
      heirId,
      heirName,
      heirloomNames,
      highestGeneration: maxGen,
    });
    usedInFamily.add(a.id);
    usedInFamily.add(b.id);
    for (const c of children) usedInFamily.add(c.id);
  }

  // Include single-parent households if a parent has a child without a living spouse
  for (const pawn of livingColonists) {
    if (usedInFamily.has(pawn.id)) continue;
    const children = colonyPawns
      .filter((c) => resolvePawnParentIdsReadOnly(state, c, fl).includes(pawn.id))
      .sort((x, y) => x.id.localeCompare(y.id));
    if (children.length === 0) continue;
    let maxGen = resolvePawnGenerationReadOnly(state, pawn, fl);
    for (const c of children) {
      maxGen = Math.max(maxGen, resolvePawnGenerationReadOnly(state, c, fl));
    }
    const livingChild = children.find((c) => !c.dead);
    families.push({
      id: `fam_${pawn.id}`,
      houseName: deriveHouseName(state, pawn),
      spouseIds: [pawn.id],
      spouseNames: [pawn.name],
      childIds: children.map((c) => c.id),
      childNames: children.map((c) => c.name),
      heirId: livingChild?.id,
      heirName: livingChild?.name,
      heirloomNames: (fl?.heirlooms ?? [])
        .filter((h) => h.ownerId === pawn.id)
        .map((h) => h.itemName)
        .slice(0, 4),
      highestGeneration: maxGen,
    });
  }

  const boundedFamilies = families.slice(0, 12);
  const mentorshipPairs = (fl?.mentorshipPairs ?? []).slice(-12).map((m) => ({ ...m }));
  const heirlooms = (fl?.heirlooms ?? []).slice(-12).map((h) => ({ ...h }));
  const recentMilestones = (fl?.familyLineage ?? []).slice(-8).map((m) => ({
    ...m,
    relatedIds: [...m.relatedIds],
    relatedNames: [...m.relatedNames],
  }));

  const headline =
    boundedFamilies.length > 0
      ? `${boundedFamilies.length} family ${boundedFamilies.length === 1 ? 'house' : 'houses'} · ${highestGeneration} ${highestGeneration === 1 ? 'generation' : 'generations'} · ${mentorshipPairs.length} mentorship ${mentorshipPairs.length === 1 ? 'tie' : 'ties'}`
      : `No bonded families yet · ${livingColonists.length} Generation-${highestGeneration} ${livingColonists.length === 1 ? 'settler' : 'settlers'}`;

  return {
    totalFamilies: boundedFamilies.length,
    highestGeneration,
    generationCounts,
    lifeStageCounts,
    families: boundedFamilies,
    generations,
    mentorshipPairs,
    heirlooms,
    recentMilestones,
    headline,
  };
}

/**
 * Wave 15: Multi-Generation Family Legacy, Hearth Mentorship, Heirloom Naming &
 * Safe Open-Gate Frontier Birth / Ward Arrival.
 *
 * - Kinship Oaths, Hearth Mentorship & Heirloom Naming work in ALL colonies
 *   (including 3-colonist closed-gate camps).
 * - Multi-Generation Frontier Birth ONLY occurs when `gatesOpen` (`state.autopilot?.invite === true`)
 *   or explicit family growth opt-in is enabled, with an enclosed shelter, spare sheltered bed,
 *   surplus meals (`>= pop * 3 + 4`), zero active emergencies, pop cap, and >= 10-day cooldown.
 *   Zero free resources are ever granted.
 */
export function stepFamilyLegacyAndMentorship(
  state: GameState,
  options?: FamilyLegacyStepOptions
): FamilyLegacyStepResult {
  const store = getEverydayBonds16State(state);
  const fl = ensureFamilyLegacyStore(state);
  fl.lastStepDay = state.day;

  const livingColonists = state.pawns
    .filter((p) => p.faction === 'colony' && !p.dead)
    .sort((a, b) => a.id.localeCompare(b.id));
  const campCrew = livingColonists.filter(
    (p) =>
      isAtCamp(p) &&
      !p.downed &&
      !p.drafted &&
      p.job.type !== 'sleep' &&
      p.mentalBreakUntil <= state.gameTime
  );

  // 1. Sync compact member lineage records for all living colonists
  for (const pawn of livingColonists) {
    const gen = resolvePawnGenerationReadOnly(state, pawn, fl);
    const stage = resolveFamilyLifeStage(pawn);
    const parentIds = resolvePawnParentIdsReadOnly(state, pawn, fl);
    const existing = fl.members[pawn.id];
    const houseName = existing?.houseName || deriveHouseName(state, pawn);
    fl.members[pawn.id] = {
      pawnId: pawn.id,
      name: pawn.name,
      generation: gen,
      lifeStage: stage,
      parentIds,
      mentorId: pawn.mentorId ?? pawn.origin?.mentorId ?? existing?.mentorId,
      wardIds: existing ? [...existing.wardIds] : [],
      heirId: existing?.heirId,
      houseName,
      joinedDay: existing?.joinedDay ?? pawn.lifeStats?.joinedDay ?? state.day,
    };
  }

  let kinshipOathsRecorded = 0;
  let mentorshipSessions = 0;
  let heirloomsNamed = 0;

  // 2. Kinship Oaths & Heirloom Naming (works in ALL colonies, even 3-colonist closed-gate camps!)
  const spousePairs = findSpousePairs(state, livingColonists);
  for (const [a, b] of spousePairs) {
    const houseName = deriveHouseName(state, a, b);
    const recA = fl.members[a.id];
    const recB = fl.members[b.id];
    if (recA) {
      recA.houseName = houseName;
      if (!recA.heirId) recA.heirId = b.id;
    }
    if (recB) {
      recB.houseName = houseName;
      if (!recB.heirId) recB.heirId = a.id;
    }

    const oathExists = fl.familyLineage.some(
      (m) =>
        m.kind === 'kinship_oath' &&
        ((m.actorId === a.id && m.relatedIds.includes(b.id)) ||
          (m.actorId === b.id && m.relatedIds.includes(a.id)))
    );
    if (!oathExists) {
      const gen = Math.max(recA?.generation ?? 1, recB?.generation ?? 1);
      pushLineageMilestone(fl, {
        id: nextId(store, 'lin_oath'),
        day: state.day,
        kind: 'kinship_oath',
        role: 'heir',
        actorId: a.id,
        actorName: a.name,
        relatedIds: [b.id],
        relatedNames: [b.name],
        generation: gen,
        summary: `${a.name} and ${b.name} pledged a frontier kinship oath for ${houseName}, naming each other hearth-heir.`,
      });
      kinshipOathsRecorded += 1;
    }

    // Heirloom naming when mutual affinity >= 70
    const relAB = getRelation(state, a.id, b.id);
    const relBA = getRelation(state, b.id, a.id);
    const minAffinity = Math.min(relAB.opinion, relBA.opinion);
    const alreadyNamed = fl.heirlooms.some(
      (h) =>
        (h.ownerId === a.id && h.partnerId === b.id) ||
        (h.ownerId === b.id && h.partnerId === a.id)
    );
    if (minAffinity >= HEIRLOOM_MIN_AFFINITY && !alreadyNamed) {
      const cherished = resolveCherishedItem(state, store, a, b);
      if (cherished) {
        const itemName = `${cherished.partner.name}'s Oath ${cherished.label}`;
        const heirloom: NamedFamilyHeirloom = {
          id: nextId(store, 'heirloom'),
          day: state.day,
          houseName,
          itemName,
          baseItem: cherished.baseItem,
          ownerId: cherished.owner.id,
          ownerName: cherished.owner.name,
          partnerId: cherished.partner.id,
          partnerName: cherished.partner.name,
          affinityAtNaming: Math.round(minAffinity),
        };
        fl.heirlooms.push(heirloom);
        if (fl.heirlooms.length > 12) {
          fl.heirlooms.splice(0, fl.heirlooms.length - 12);
        }
        (cherished.owner as PawnWithFamilyMeta).heirloomWeaponName = itemName;

        addPawnMemory(state, cherished.owner, {
          kind: 'masterwork',
          eventId: `family_heirloom_${heirloom.id}`,
          otherId: cherished.partner.id,
          otherName: cherished.partner.name,
          moodDelta: 3,
          opinionDelta: 2,
          durationSec: 720,
          summary: `Named my ${cherished.label} "${itemName}" in honor of ${cherished.partner.name} and ${houseName}.`,
        });
        addPawnMemory(state, cherished.partner, {
          kind: 'masterwork',
          eventId: `family_heirloom_${heirloom.id}`,
          otherId: cherished.owner.id,
          otherName: cherished.owner.name,
          moodDelta: 3,
          opinionDelta: 2,
          durationSec: 720,
          summary: `${cherished.owner.name} inscribed "${itemName}" as an heirloom of ${houseName}.`,
        });
        pushLineageMilestone(fl, {
          id: nextId(store, 'lin_heirloom'),
          day: state.day,
          kind: 'heirloom_named',
          role: 'spouse',
          actorId: cherished.owner.id,
          actorName: cherished.owner.name,
          relatedIds: [cherished.partner.id],
          relatedNames: [cherished.partner.name],
          generation: resolvePawnGenerationReadOnly(state, cherished.owner, fl),
          summary: `${cherished.owner.name} named their ${cherished.label} "${itemName}" for ${houseName}.`,
        });
        heirloomsNamed += 1;
      }
    }
  }

  // 3. Hearth Mentorship (bonded spouses, parent->child/youth, and mentors->wards around hearth/shelter)
  const hearthTiles = findStructuresOfType(state, HEARTH_STRUCTURE_TYPES);
  const mentoredLearnerToday = new Set<string>();
  const candidatePairs: Array<{ mentor: Pawn; learner: Pawn; priority: number }> = [];

  for (let i = 0; i < campCrew.length; i++) {
    for (let j = i + 1; j < campCrew.length; j++) {
      const p1 = campCrew[i];
      const p2 = campCrew[j];
      if (!isNearHearthOrIndoorsTogether(state, hearthTiles, p1, p2)) continue;

      const p1Parents = resolvePawnParentIdsReadOnly(state, p1, fl);
      const p2Parents = resolvePawnParentIdsReadOnly(state, p2, fl);
      const p1Stage = resolveFamilyLifeStage(p1);
      const p2Stage = resolveFamilyLifeStage(p2);
      const rel12 = getRelation(state, p1.id, p2.id);
      const rel21 = getRelation(state, p2.id, p1.id);
      const areSpouses = rel12.status === 'spouse' && rel21.status === 'spouse';
      const minOp = Math.min(rel12.opinion, rel21.opinion);

      if (p2Parents.includes(p1.id) || (p1.familyIds?.includes(p2.id) && (p2Stage === 'child' || p2Stage === 'youth'))) {
        candidatePairs.push({ mentor: p1, learner: p2, priority: 4 });
      } else if (p1Parents.includes(p2.id) || (p2.familyIds?.includes(p1.id) && (p1Stage === 'child' || p1Stage === 'youth'))) {
        candidatePairs.push({ mentor: p2, learner: p1, priority: 4 });
      } else if (p2.mentorId === p1.id || p2.origin?.mentorId === p1.id) {
        candidatePairs.push({ mentor: p1, learner: p2, priority: 3 });
      } else if (p1.mentorId === p2.id || p1.origin?.mentorId === p2.id) {
        candidatePairs.push({ mentor: p2, learner: p1, priority: 3 });
      } else if (areSpouses) {
        candidatePairs.push({ mentor: p1, learner: p2, priority: 2 });
        candidatePairs.push({ mentor: p2, learner: p1, priority: 2 });
      } else if (minOp >= 45) {
        candidatePairs.push({ mentor: p1, learner: p2, priority: 1 });
        candidatePairs.push({ mentor: p2, learner: p1, priority: 1 });
      }
    }
  }

  candidatePairs.sort(
    (x, y) =>
      y.priority - x.priority ||
      x.mentor.id.localeCompare(y.mentor.id) ||
      x.learner.id.localeCompare(y.learner.id)
  );

  for (const cand of candidatePairs) {
    const { mentor, learner } = cand;
    if (mentoredLearnerToday.has(learner.id)) continue;
    const mentorStage = resolveFamilyLifeStage(mentor);
    if (mentorStage === 'child') continue;

    const existingPair = fl.mentorshipPairs.find(
      (mp) => mp.mentorId === mentor.id && mp.learnerId === learner.id
    );
    if (existingPair && existingPair.lastSessionDay >= state.day) continue;

    const skill = pickTeachableSkill(mentor, learner);
    if (!skill) continue;

    const practice = (learner.practice ??= { skills: {}, mentorUntil: {} });
    const skillRec = (practice.skills[skill] ??= { day: state.day, attempts: 0 });
    const prevDay = skillRec.day;
    if (prevDay !== state.day) {
      skillRec.day = state.day;
      skillRec.attempts = 0;
    }
    skillRec.attempts += 1;
    practice.mentorUntil[mentor.id] = state.gameTime + 480;

    // Modest real XP + capped +1 skill level per day when below mentor
    const passionBonus = (learner.passions?.[skill] ?? 0) > 0 ? 4 : 0;
    const xpGain = Math.min(30, (mentorStage === 'elder' ? 26 : 20) + passionBonus);
    const canGainLevelToday =
      learner.skills[skill] < mentor.skills[skill] &&
      learner.skills[skill] < 16 &&
      (skillRec.lastGain == null || prevDay !== state.day);

    if (canGainLevelToday) {
      learner.skills[skill] += 1;
      skillRec.lastGain = state.gameTime;
    }

    if (existingPair) {
      existingPair.skill = skill;
      existingPair.sessions += 1;
      existingPair.totalXpShared += xpGain;
      existingPair.lastSessionDay = state.day;
      existingPair.mentorName = mentor.name;
      existingPair.learnerName = learner.name;
    } else {
      fl.mentorshipPairs.push({
        mentorId: mentor.id,
        mentorName: mentor.name,
        learnerId: learner.id,
        learnerName: learner.name,
        skill,
        sessions: 1,
        totalXpShared: xpGain,
        lastSessionDay: state.day,
      });
      if (fl.mentorshipPairs.length > 16) {
        fl.mentorshipPairs.sort((x, y) => x.lastSessionDay - y.lastSessionDay);
        fl.mentorshipPairs.splice(0, fl.mentorshipPairs.length - 16);
      }
    }

    if (!learner.mentorId) learner.mentorId = mentor.id;
    const mentorRec = fl.members[mentor.id];
    const learnerRec = fl.members[learner.id];
    if (mentorRec && !mentorRec.wardIds.includes(learner.id)) {
      mentorRec.wardIds.push(learner.id);
      if (mentorRec.wardIds.length > 8) mentorRec.wardIds.shift();
    }
    if (learnerRec && !learnerRec.mentorId) {
      learnerRec.mentorId = mentor.id;
    }

    const skillLabel = capitalizeWord(skill);
    addPawnMemory(state, learner, {
      kind: 'mentored',
      eventId: `family_mentor_${state.day}_${mentor.id}_${learner.id}_${skill}`,
      otherId: mentor.id,
      otherName: mentor.name,
      moodDelta: 3,
      opinionDelta: 4,
      durationSec: 600,
      summary: `${mentor.name} mentored me in ${skillLabel} (Lv.${learner.skills[skill]}).`,
    });
    addPawnMemory(state, mentor, {
      kind: 'mentored',
      eventId: `family_mentor_${state.day}_${mentor.id}_${learner.id}_${skill}`,
      otherId: learner.id,
      otherName: learner.name,
      moodDelta: 2,
      opinionDelta: 3,
      durationSec: 600,
      summary: `Shared ${skillLabel} craft around the hearth with ${learner.name}.`,
    });
    setSpeechBubble(mentor, '🔥', state.gameTime, 3.6, `Keep steady with ${skillLabel.toLowerCase()}.`);

    pushLineageMilestone(fl, {
      id: nextId(store, 'lin_mentor'),
      day: state.day,
      kind: 'hearth_mentorship',
      role: 'mentor',
      actorId: mentor.id,
      actorName: mentor.name,
      relatedIds: [learner.id],
      relatedNames: [learner.name],
      generation: learnerRec?.generation ?? 1,
      summary: `${mentor.name} mentored ${learner.name} in ${skillLabel} (+${xpGain} XP) around the hearth.`,
    });

    fl.lastMentorshipDay = state.day;
    mentoredLearnerToday.add(learner.id);
    mentorshipSessions += 1;
    if (mentorshipSessions >= 3) break; // Bounded per step
  }

  // 4. Safe Multi-Generation Frontier Birth / Ward Arrival (STRICTLY gated!)
  let childBornId: string | undefined;
  let childBornName: string | undefined;
  let birthBlockedReason: string | undefined;

  const livingPop = livingColonists.length;
  const requiredMeals = livingPop * 3 + 4;
  const currentMeals = wholeNonNeg(state.resources.meal);

  if (!isFamilyGrowthAllowed(state, fl, options)) {
    birthBlockedReason = 'gates_closed';
  } else if (livingPop >= FAMILY_MAX_COLONY_POP) {
    birthBlockedReason = 'pop_cap_reached';
  } else if (fl.lastBirthDay > 0 && state.day - fl.lastBirthDay < FAMILY_BIRTH_COOLDOWN_DAYS) {
    birthBlockedReason = 'birth_cooldown';
  } else if (hasActiveColonyEmergency(state, livingColonists.filter(isAtCamp))) {
    birthBlockedReason = 'active_emergency';
  } else if (currentMeals < requiredMeals) {
    birthBlockedReason = 'insufficient_meals';
  } else {
    const shelteredBeds = findShelteredBedTiles(state);
    if (shelteredBeds.length < livingPop + 1) {
      birthBlockedReason = 'no_spare_sheltered_bed';
    } else {
      // Find an eligible bonded spouse pair living in/near an enclosed shelter
      let chosenParents: [Pawn, Pawn] | null = null;
      let chosenBed: Tile | null = null;

      for (const [a, b] of spousePairs) {
        const stageA = resolveFamilyLifeStage(a);
        const stageB = resolveFamilyLifeStage(b);
        if (stageA === 'child' || stageA === 'youth' || stageB === 'child' || stageB === 'youth') {
          continue;
        }
        if (!isAtCamp(a) || !isAtCamp(b)) continue;
        if (a.hp < a.maxHp * 0.75 || b.hp < b.maxHp * 0.75) continue;
        if (a.food < 40 || b.food < 40 || a.mood < 45 || b.mood < 45) continue;
        const minAffinity = Math.min(
          getRelation(state, a.id, b.id).opinion,
          getRelation(state, b.id, a.id).opinion
        );
        if (minAffinity < 60) continue;

        // Pick closest sheltered bed within 14 tiles of either spouse (in enclosed shelter)
        const nearBed = shelteredBeds
          .slice()
          .sort(
            (t1, t2) =>
              Math.min(
                Math.hypot(a.x - (t1.x + 0.5), a.y - (t1.y + 0.5)),
                Math.hypot(b.x - (t1.x + 0.5), b.y - (t1.y + 0.5))
              ) -
              Math.min(
                Math.hypot(a.x - (t2.x + 0.5), a.y - (t2.y + 0.5)),
                Math.hypot(b.x - (t2.x + 0.5), b.y - (t2.y + 0.5))
              )
          )
          .find(
            (t) =>
              Math.hypot(a.x - (t.x + 0.5), a.y - (t.y + 0.5)) <= 14 ||
              Math.hypot(b.x - (t.x + 0.5), b.y - (t.y + 0.5)) <= 14
          );

        if (nearBed) {
          chosenParents = [a, b];
          chosenBed = nearBed;
          break;
        }
      }

      if (!chosenParents || !chosenBed) {
        birthBlockedReason = 'no_eligible_spouse_pair';
      } else {
        const [parentA, parentB] = chosenParents;
        const usedNames = new Set(state.pawns.map((p) => p.name.toLowerCase()));
        const hash = stableFamilyHash(
          `${parentA.id}:${parentB.id}:${state.day}:${store.serial}`
        );
        const availableNames = FRONTIER_CHILD_NAMES.filter(
          (n) => !usedNames.has(n.toLowerCase())
        );
        const childName =
          availableNames.length > 0
            ? availableNames[hash % availableNames.length]
            : `Pip ${store.serial + 1}`;

        const childGen =
          Math.max(
            resolvePawnGenerationReadOnly(state, parentA, fl),
            resolvePawnGenerationReadOnly(state, parentB, fl)
          ) + 1;
        const houseName = deriveHouseName(state, parentA, parentB);

        // Create child colonist with real needs and ZERO free gear or resources
        const child = createColonist(
          chosenBed.x + 0.5,
          chosenBed.y + 0.5,
          state.pawns.length,
          'fists',
          new Set(state.pawns.map((p) => p.name))
        );
        child.id = nextId(store, 'gen_child');
        child.name = childName;
        child.age = 7;
        child.isYouth = true;
        child.growthProgress = 0;
        child.weapon = 'fists';
        child.hasArmor = false;
        child.hasBionic = false;
        child.maxHp = 75;
        child.hp = 75;
        child.food = 74;
        child.rest = 80;
        child.joy = 82;
        child.social = 84;
        child.comfort = 78;
        child.mood = 80;
        child.targetMood = 80;
        child.lifeStats = createInitialLifeStats(state.day);
        child.skinColor = hash % 2 === 0 ? parentA.skinColor : parentB.skinColor;
        child.hairColor = hash % 2 === 0 ? parentB.hairColor : parentA.hairColor;
        child.shirtColor = CHILD_SHIRT_COLORS[hash % CHILD_SHIRT_COLORS.length];
        child.hatColor = undefined;

        // Inherited trait blend from both parents
        child.trait = hash % 2 === 0 ? parentA.trait : parentB.trait;
        child.traitDesc =
          parentA.trait === parentB.trait
            ? `Inherited ${parentA.trait} resilience from ${parentA.name} and ${parentB.name}.`
            : `Blended ${parentA.trait} (${parentA.name}) and ${parentB.trait} (${parentB.name}) frontier heritage.`;
        child.backstory = `Generation-${childGen} frontier child of ${parentA.name} & ${parentB.name} (${houseName})`;
        child.mentorId = parentA.id;

        // Modest child-appropriate starting skills & inherited passions
        const topSkillA = FAMILY_SKILL_KEYS.slice().sort(
          (x, y) => (parentA.skills[y] ?? 0) - (parentA.skills[x] ?? 0)
        )[0];
        const topSkillB = FAMILY_SKILL_KEYS.slice().sort(
          (x, y) => (parentB.skills[y] ?? 0) - (parentB.skills[x] ?? 0)
        )[0];
        for (const sk of FAMILY_SKILL_KEYS) {
          const parentAvg = Math.floor(((parentA.skills[sk] ?? 2) + (parentB.skills[sk] ?? 2)) / 6);
          child.skills[sk] = clamp(1 + parentAvg, 1, 3);
          if (child.passions) {
            child.passions[sk] = sk === topSkillA ? 2 : sk === topSkillB ? 1 : 0;
          }
        }
        // Child-safe light chore roles only (no heavy labor or combat)
        child.roles = {
          builder: false,
          miner: false,
          grower: true,
          cook: false,
          doctor: false,
          hauler: true,
          researcher: false,
        };
        child.priorities = {
          doctor: 0,
          cook: 0,
          builder: 0,
          grower: 2,
          miner: 0,
          researcher: 0,
          hauler: 2,
        };
        child.thoughts = [
          {
            id: 'warm_frontier_home',
            label: `Safe in ${houseName}`,
            moodDelta: 8,
            expiresAt: state.gameTime + 600,
          },
        ];

        // Attach explicit Generation-2 lineage metadata
        const childMeta = child as PawnWithFamilyMeta;
        childMeta.generation = childGen;
        childMeta.lifeStage = 'child';
        childMeta.parentIds = [parentA.id, parentB.id];

        // Marriage-safe familyIds: child knows both parents & existing siblings,
        // while ONLY parentA registers child.id reciprocally so canPair(parentA, parentB)
        // never annuls the parents' marriage on normalizeBonds().
        const existingSiblings = state.pawns.filter((p) => {
          const pids = resolvePawnParentIdsReadOnly(state, p, fl);
          return pids.includes(parentA.id) || pids.includes(parentB.id);
        });
        child.familyIds = [
          parentA.id,
          parentB.id,
          ...existingSiblings.map((sib) => sib.id),
        ];
        if (!Array.isArray(parentA.familyIds)) parentA.familyIds = [];
        if (!parentA.familyIds.includes(child.id)) {
          parentA.familyIds.push(child.id);
        }
        for (const sib of existingSiblings) {
          if (!Array.isArray(sib.familyIds)) sib.familyIds = [];
          if (!sib.familyIds.includes(child.id)) sib.familyIds.push(child.id);
        }

        state.pawns.push(child);

        // Warm parent-child relations & memories
        adjustRelation(state, child.id, parentA.id, 55, true);
        adjustRelation(state, child.id, parentB.id, 55, true);
        addPawnMemory(state, parentA, {
          kind: 'feast',
          eventId: `frontier_birth_${child.id}`,
          otherId: child.id,
          otherName: child.name,
          moodDelta: 8,
          opinionDelta: 12,
          durationSec: 960,
          summary: `Welcomed our Generation-${childGen} child ${child.name} into the shelter.`,
        });
        addPawnMemory(state, parentB, {
          kind: 'feast',
          eventId: `frontier_birth_${child.id}`,
          otherId: child.id,
          otherName: child.name,
          moodDelta: 8,
          opinionDelta: 12,
          durationSec: 960,
          summary: `Welcomed our Generation-${childGen} child ${child.name} into the shelter.`,
        });

        fl.lastBirthDay = state.day;
        fl.members[child.id] = {
          pawnId: child.id,
          name: child.name,
          generation: childGen,
          lifeStage: 'child',
          parentIds: [parentA.id, parentB.id],
          mentorId: parentA.id,
          wardIds: [],
          houseName,
          joinedDay: state.day,
        };
        if (fl.members[parentA.id]) {
          fl.members[parentA.id].heirId = child.id;
          if (!fl.members[parentA.id].wardIds.includes(child.id)) {
            fl.members[parentA.id].wardIds.push(child.id);
          }
        }
        if (fl.members[parentB.id]) {
          fl.members[parentB.id].heirId = child.id;
          if (!fl.members[parentB.id].wardIds.includes(child.id)) {
            fl.members[parentB.id].wardIds.push(child.id);
          }
        }

        pushLineageMilestone(fl, {
          id: nextId(store, 'lin_birth'),
          day: state.day,
          kind: 'frontier_birth',
          role: 'parent',
          actorId: child.id,
          actorName: child.name,
          relatedIds: [parentA.id, parentB.id],
          relatedNames: [parentA.name, parentB.name],
          generation: childGen,
          summary: `${parentA.name} and ${parentB.name} welcomed Generation-${childGen} frontier child ${child.name} in ${houseName}.`,
        });

        announce(state, {
          category: 'house',
          actor: parentA,
          title: `Generation-${childGen} Frontier Child: ${child.name}`,
          text: `${parentA.name} and ${parentB.name} welcomed ${child.name} into their enclosed shelter (${houseName}).`,
          plan: `frontier_birth_${child.id}`,
        });

        childBornId = child.id;
        childBornName = child.name;
      }
    }
  }

  pruneFamilyMembers(state, fl);

  return {
    day: state.day,
    kinshipOathsRecorded,
    mentorshipSessions,
    heirloomsNamed,
    ...(childBornId ? { childBornId, childBornName } : {}),
    ...(birthBlockedReason ? { birthBlockedReason } : {}),
    summary: getFamilyTreeSummary(state),
  };
}

// ============================================================================
// 14. Compact Save / Reload Serialization (Corrupt-Payload Safe)
// ============================================================================

export function serializeEverydayBonds16(state: GameState): string {
  return JSON.stringify(getEverydayBonds16State(state));
}

function deserializeFamilyLegacyStore(raw: unknown): FamilyLegacyStore {
  const out = createFamilyLegacyStore();
  if (!isPlainObject(raw)) return out;
  const obj = raw as Partial<FamilyLegacyStore>;
  out.lastStepDay = wholeNonNeg(obj.lastStepDay);
  out.lastMentorshipDay = wholeNonNeg(obj.lastMentorshipDay);
  out.lastBirthDay = wholeNonNeg(obj.lastBirthDay);
  if (typeof obj.familyGrowthOptIn === 'boolean') {
    out.familyGrowthOptIn = obj.familyGrowthOptIn;
  }

  const validStages = new Set<FamilyLifeStage>(['child', 'youth', 'adult', 'elder']);
  if (isPlainObject(obj.members)) {
    let count = 0;
    for (const [pid, rec] of Object.entries(obj.members)) {
      if (count >= 28) break;
      if (!isPlainObject(rec) || typeof rec.pawnId !== 'string' || typeof rec.name !== 'string') {
        continue;
      }
      const r = rec as Partial<FamilyLineageMemberRecord>;
      out.members[pid] = {
        pawnId: r.pawnId!,
        name: r.name!,
        generation: Math.max(1, wholeNonNeg(r.generation || 1)),
        lifeStage: validStages.has(r.lifeStage as FamilyLifeStage)
          ? (r.lifeStage as FamilyLifeStage)
          : 'adult',
        parentIds: Array.isArray(r.parentIds)
          ? r.parentIds.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 2)
          : [],
        ...(typeof r.mentorId === 'string' && r.mentorId ? { mentorId: r.mentorId } : {}),
        wardIds: Array.isArray(r.wardIds)
          ? r.wardIds.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 8)
          : [],
        ...(typeof r.heirId === 'string' && r.heirId ? { heirId: r.heirId } : {}),
        houseName: typeof r.houseName === 'string' && r.houseName ? r.houseName.slice(0, 64) : `House of ${r.name}`,
        joinedDay: Math.max(1, wholeNonNeg(r.joinedDay || 1)),
      };
      count += 1;
    }
  }

  if (Array.isArray(obj.mentorshipPairs)) {
    out.mentorshipPairs = obj.mentorshipPairs
      .filter(
        (m): m is MentorshipPairRecord =>
          isPlainObject(m) &&
          typeof m.mentorId === 'string' &&
          typeof m.learnerId === 'string' &&
          typeof m.skill === 'string'
      )
      .slice(-16)
      .map((m) => ({
        mentorId: m.mentorId,
        mentorName: typeof m.mentorName === 'string' ? m.mentorName : m.mentorId,
        learnerId: m.learnerId,
        learnerName: typeof m.learnerName === 'string' ? m.learnerName : m.learnerId,
        skill: m.skill,
        sessions: Math.max(1, wholeNonNeg(m.sessions || 1)),
        totalXpShared: wholeNonNeg(m.totalXpShared),
        lastSessionDay: wholeNonNeg(m.lastSessionDay),
      }));
  }

  if (Array.isArray(obj.heirlooms)) {
    out.heirlooms = obj.heirlooms
      .filter(
        (h): h is NamedFamilyHeirloom =>
          isPlainObject(h) &&
          typeof h.id === 'string' &&
          typeof h.itemName === 'string' &&
          typeof h.ownerId === 'string'
      )
      .slice(-12)
      .map((h) => ({
        id: h.id,
        day: Math.max(1, wholeNonNeg(h.day || 1)),
        houseName: typeof h.houseName === 'string' ? h.houseName.slice(0, 64) : 'Frontier House',
        itemName: h.itemName.slice(0, 72),
        baseItem: typeof h.baseItem === 'string' ? h.baseItem : 'tool',
        ownerId: h.ownerId,
        ownerName: typeof h.ownerName === 'string' ? h.ownerName : h.ownerId,
        partnerId: typeof h.partnerId === 'string' ? h.partnerId : '',
        partnerName: typeof h.partnerName === 'string' ? h.partnerName : '',
        affinityAtNaming: clamp(Number(h.affinityAtNaming ?? 70), 0, 100),
      }));
  }

  if (Array.isArray(obj.familyLineage)) {
    out.familyLineage = obj.familyLineage
      .filter(
        (m): m is FamilyLineageMilestone =>
          isPlainObject(m) &&
          typeof m.id === 'string' &&
          typeof m.actorId === 'string' &&
          typeof m.summary === 'string'
      )
      .slice(-16)
      .map((m) => ({
        id: m.id,
        day: Math.max(1, wholeNonNeg(m.day || 1)),
        kind: m.kind,
        role: m.role,
        actorId: m.actorId,
        actorName: typeof m.actorName === 'string' ? m.actorName : m.actorId,
        relatedIds: Array.isArray(m.relatedIds)
          ? m.relatedIds.filter((x): x is string => typeof x === 'string').slice(0, 4)
          : [],
        relatedNames: Array.isArray(m.relatedNames)
          ? m.relatedNames.filter((x): x is string => typeof x === 'string').slice(0, 4)
          : [],
        generation: Math.max(1, wholeNonNeg(m.generation || 1)),
        summary: m.summary.slice(0, 160),
      }));
  }

  return out;
}

export function deserializeEverydayBonds16(raw: unknown): EverydayBonds16State {
  if (typeof raw === 'string') {
    try {
      return deserializeEverydayBonds16(JSON.parse(raw));
    } catch {
      return createEverydayBonds16State();
    }
  }
  if (!isPlainObject(raw)) {
    return createEverydayBonds16State();
  }

  const obj = raw as Partial<EverydayBonds16State>;
  const out = createEverydayBonds16State();
  out.serial = wholeNonNeg(obj.serial);

  if (Array.isArray(obj.gatherings)) {
    out.gatherings = obj.gatherings
      .filter(
        (g): g is CampfireGathering =>
          isPlainObject(g) &&
          typeof g.id === 'string' &&
          typeof g.topic === 'string' &&
          Array.isArray(g.options)
      )
      .slice(-24)
      .map((g) => ({
        ...g,
        options: g.options.filter((o): o is string => typeof o === 'string'),
        participants: Array.isArray(g.participants) ? g.participants.map((p) => ({ ...p })) : [],
        excluded: Array.isArray(g.excluded) ? g.excluded.map((e) => ({ ...e })) : [],
        ballots: Array.isArray(g.ballots) ? g.ballots.map((b) => ({ ...b })) : [],
        tallies: isPlainObject(g.tallies)
          ? Object.fromEntries(
              Object.entries(g.tallies).map(([k, v]) => [k, wholeNonNeg(v)])
            )
          : {},
      }));
  }

  if (Array.isArray(obj.openingArcs)) {
    out.openingArcs = obj.openingArcs
      .filter(
        (a): a is OpeningHumanArc =>
          isPlainObject(a) && typeof a.id === 'string' && typeof a.protagonistId === 'string'
      )
      .slice(-8)
      .map((a) => ({
        ...a,
        safeSpotOptions: Array.isArray(a.safeSpotOptions)
          ? a.safeSpotOptions.map((s) => ({ ...s }))
          : [],
        rexInteraction: a.rexInteraction ? { ...a.rexInteraction } : undefined,
        competingNeeds: a.competingNeeds ? { ...a.competingNeeds } : undefined,
        delayedReactions: Array.isArray(a.delayedReactions)
          ? a.delayedReactions.map((r) => ({ ...r }))
          : [],
        personalGoal: a.personalGoal ? { ...a.personalGoal } : undefined,
      }));
  }

  if (Array.isArray(obj.sariArcs)) {
    out.sariArcs = obj.sariArcs
      .filter(
        (a): a is SariStoryArc =>
          isPlainObject(a) && typeof a.id === 'string' && typeof a.protagonistId === 'string'
      )
      .slice(-8)
      .map((a) => ({
        ...a,
        completedStages: Array.isArray(a.completedStages) ? [...a.completedStages] : [],
        techProgressRecorded: Array.isArray(a.techProgressRecorded)
          ? [...a.techProgressRecorded]
          : [],
        debtLedger: Array.isArray(a.debtLedger) ? a.debtLedger.map((d) => ({ ...d })) : [],
        heirloomRecipes: Array.isArray(a.heirloomRecipes) ? [...a.heirloomRecipes] : [],
        adaptations: Array.isArray(a.adaptations) ? a.adaptations.map((ad) => ({ ...ad })) : [],
        chronicle: Array.isArray(a.chronicle) ? a.chronicle.slice(-24) : [],
        stovePos: a.stovePos ? { ...a.stovePos } : undefined,
        tavernPos: a.tavernPos ? { ...a.tavernPos } : undefined,
      }));
  }

  if (Array.isArray(obj.bedContentions)) {
    out.bedContentions = obj.bedContentions
      .filter(
        (c): c is BedContentionRecord =>
          isPlainObject(c) && typeof c.id === 'string' && typeof c.candidateAId === 'string'
      )
      .slice(-30)
      .map((c) => ({
        ...c,
        bedTile: c.bedTile ? { ...c.bedTile } : undefined,
        secondBedTile: c.secondBedTile ? { ...c.secondBedTile } : undefined,
      }));
  }

  if (Array.isArray(obj.portionArcs)) {
    out.portionArcs = obj.portionArcs
      .filter(
        (p): p is PortionMisunderstandingArc =>
          isPlainObject(p) &&
          typeof p.id === 'string' &&
          typeof p.witnessId === 'string' &&
          typeof p.carrierId === 'string'
      )
      .slice(-24)
      .map((p) => ({
        ...p,
        notes: Array.isArray(p.notes) ? [...p.notes] : [],
      }));
  }

  if (Array.isArray(obj.diningHabits)) {
    out.diningHabits = obj.diningHabits
      .filter(
        (d): d is DiningPairHabit =>
          isPlainObject(d) && typeof d.id === 'string' && typeof d.pawnAId === 'string'
      )
      .slice(-30)
      .map((d) => ({
        ...d,
        seatA: { x: wholeNonNeg(d.seatA?.x), y: wholeNonNeg(d.seatA?.y) },
        seatB: { x: wholeNonNeg(d.seatB?.x), y: wholeNonNeg(d.seatB?.y) },
        habitByPawn: isPlainObject(d.habitByPawn)
          ? Object.fromEntries(
              Object.entries(d.habitByPawn).map(([k, v]) => [
                k,
                {
                  ...v,
                  preferredSeat: {
                    x: wholeNonNeg(v?.preferredSeat?.x),
                    y: wholeNonNeg(v?.preferredSeat?.y),
                  },
                },
              ])
            )
          : {},
      }));
  }

  if (Array.isArray(obj.lifeWeb)) {
    out.lifeWeb = obj.lifeWeb
      .filter(
        (n): n is LifeWebNode =>
          isPlainObject(n) && typeof n.id === 'string' && typeof n.domain === 'string'
      )
      .slice(-80)
      .map((n) => ({
        ...n,
        actorIds: Array.isArray(n.actorIds) ? [...n.actorIds] : [],
        witnessIds: Array.isArray(n.witnessIds) ? [...n.witnessIds] : [],
        causedByEventIds: Array.isArray(n.causedByEventIds) ? [...n.causedByEventIds] : [],
      }));
  }

  if (Array.isArray(obj.onboardings)) {
    out.onboardings = obj.onboardings
      .filter(
        (o): o is NewcomerOnboardingRecord =>
          isPlainObject(o) && typeof o.id === 'string' && typeof o.newcomerId === 'string'
      )
      .slice(-40)
      .map((o) => ({
        ...o,
        bedTile: o.bedTile ? { ...o.bedTile } : undefined,
        workplaceTile: o.workplaceTile ? { ...o.workplaceTile } : undefined,
      }));
  }

  if (Array.isArray(obj.households)) {
    out.households = obj.households
      .filter(
        (h): h is HouseholdProfile =>
          isPlainObject(h) && typeof h.id === 'string' && typeof h.name === 'string'
      )
      .slice(-24)
      .map((h) => ({
        ...h,
        memberIds: Array.isArray(h.memberIds) ? [...h.memberIds] : [],
        pantryReserve: wholeNonNeg(h.pantryReserve),
        solidarityScore: clamp(Number(h.solidarityScore ?? 50), 0, 100),
      }));
  }

  if (Array.isArray(obj.householdFavors)) {
    out.householdFavors = obj.householdFavors
      .filter(
        (f): f is HouseholdFavor =>
          isPlainObject(f) &&
          typeof f.id === 'string' &&
          typeof f.fromHouseholdId === 'string' &&
          typeof f.toHouseholdId === 'string'
      )
      .slice(-60)
      .map((f) => ({ ...f, value: wholeNonNeg(f.value) }));
  }

  if (Array.isArray(obj.leanSeasonHistory)) {
    out.leanSeasonHistory = obj.leanSeasonHistory
      .filter((l): l is LeanSeasonResult => isPlainObject(l) && typeof l.day === 'number')
      .slice(-20)
      .map((l) => ({ ...l }));
  }

  if (Array.isArray(obj.behavioralReports)) {
    out.behavioralReports = obj.behavioralReports
      .filter((r): r is BehavioralConditionReport => isPlainObject(r) && typeof r.pawnId === 'string')
      .slice(-40)
      .map((r) => ({ ...r, causes: Array.isArray(r.causes) ? [...r.causes] : [] }));
  }

  if (Array.isArray(obj.breakthroughs)) {
    out.breakthroughs = obj.breakthroughs
      .filter(
        (b): b is ConstructiveBreakthrough =>
          isPlainObject(b) && typeof b.id === 'string' && typeof b.pawnId === 'string'
      )
      .slice(-30)
      .map((b) => ({ ...b }));
  }

  if (isPlainObject(obj.captives)) {
    for (const [pid, cap] of Object.entries(obj.captives)) {
      if (isPlainObject(cap) && typeof cap.pawnId === 'string') {
        const c = cap as unknown as CaptiveRecord;
        out.captives[pid] = {
          ...c,
          treatmentScore: clamp(Number(c.treatmentScore ?? 50), 0, 100),
          trustScore: clamp(Number(c.trustScore ?? 0), -100, 100),
          history: Array.isArray(c.history) ? [...c.history] : [],
        };
      }
    }
  }

  if (Array.isArray(obj.titles)) {
    out.titles = obj.titles
      .filter(
        (t): t is CivicTitleRecord =>
          isPlainObject(t) && typeof t.id === 'string' && typeof t.holderId === 'string'
      )
      .slice(-24)
      .map((t) => ({
        ...t,
        crossTownObligations: Array.isArray(t.crossTownObligations)
          ? [...t.crossTownObligations]
          : [],
        lineageChain: Array.isArray(t.lineageChain)
          ? t.lineageChain.map((l) => ({ ...l }))
          : [],
        legitimacy: clamp(Number(t.legitimacy ?? 50), 0, 100),
      }));
  }

  if (Array.isArray(obj.culturalTensions)) {
    out.culturalTensions = obj.culturalTensions
      .filter(
        (ct): ct is CulturalTensionRecord =>
          isPlainObject(ct) && typeof ct.id === 'string' && typeof ct.pawnAId === 'string'
      )
      .slice(-30)
      .map((ct) => ({ ...ct }));
  }

  if (Array.isArray(obj.spaceAssessments)) {
    out.spaceAssessments = obj.spaceAssessments
      .filter(
        (sa): sa is SpaceQualityAssessment =>
          isPlainObject(sa) && typeof sa.zoneId === 'string' && typeof sa.activity === 'string'
      )
      .slice(-40)
      .map((sa) => ({ ...sa }));
  }

  out.familyLegacy = deserializeFamilyLegacyStore(obj.familyLegacy);

  return out;
}

export function restoreEverydayBonds16(state: GameState, raw: unknown): EverydayBonds16State {
  const restored = deserializeEverydayBonds16(raw);
  (state as GameStateWithEverydayBonds16).everydayBonds16 = restored;
  return restored;
}
