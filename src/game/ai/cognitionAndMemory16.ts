import { isAtCamp } from '../character/journey';
import { getAmbientTemperature } from '../engine';
import { getPersonalityVectors } from '../social/bonds';
import { addPawnMemory, adjustRelation, applyPawnStress, getRelation, recordRingMemory } from '../social/social';
import type { GameState, Pawn, ResourceType, SeasonType, SkillKey } from '../types';

// ============================================================================
// v1.6.0 Cognitive, Epistemic & Deliberation AI Systems
// Covers KERJA-GEMINI.csv 1.6.0 (13 RFs):
// - RF-113: 3-Horizon Planner (immediate minutes, 1-3d camp plans, cross-season)
// - RF-117: Single-Commitment Deduplication & Pre-Execution Re-Verification
// - RF-119: Epistemic Knowledge Ledger (firsthand vs rumor, certainty, age, ignorance, correction)
// - RF-121: Grounded Citizen Action Selector (work | wait | verify | ask_help | refuse)
// - RF-125: Cold-Weather Experience + Timber Rumor Inspection & Route Correction
// - RF-163: Priority Event & Agenda Queue (hazards/deadlines first, exactly-once, zero drops, costs)
// - RF-169: Atomic Resource/Tile/Quantity Reservation, Auto-Release & Anti-Pingpong Hysteresis
// - RF-170: Pre-Idle Evaluator (protects urgent/recovery; checks duties->social before idle)
// - RF-215 & RF-222: Learning Divergence (grit, passion, recency, burnout/saturation, potential, rust/retrain)
// - RF-297: Moral/Value Conflict Stress & Long-Term Habit Evolution
// - RF-305: Scored Emergent-Conflict Composer (preconditions, actors, evidence, feasibility, cooldowns)
// - RF-321: Causal Chronicle Graph (event <-> actor <-> fact <-> decision <-> outcome, root-cause, replay)
// ============================================================================

export const COGNITION_SCHEMA_VERSION = 1 as const;

export const COGNITION_SKILL_KEYS: readonly SkillKey[] = [
  'shooting',
  'melee',
  'construction',
  'mining',
  'growing',
  'cooking',
  'medical',
  'intellectual',
] as const;

export const COGNITION_RESOURCE_KEYS: readonly ResourceType[] = [
  'wood',
  'steel',
  'stone',
  'raw_food',
  'meal',
  'medicine',
  'silver',
] as const;

// ----------------------------------------------------------------------------
// 1. RF-113: 3-Horizon Planner Types
// ----------------------------------------------------------------------------

export type PlanHorizon = 'immediate' | 'camp_plan' | 'seasonal_strategy';
export type PlanEntryPoint = 'emergency' | 'council' | 'editor' | 'story' | 'autonomy';
export type PlanStatus = 'active' | 'suspended' | 'completed' | 'cancelled';

export interface HorizonPlan {
  id: string;
  horizon: PlanHorizon;
  entryPoint: PlanEntryPoint;
  outcomeKey: string;
  title: string;
  ownerId?: string;
  targetSeason?: SeasonType;
  /** Immediate: 1..180 minutes; Camp plan: 1..3 days (1440..4320 min); Seasonal: >= 15 days. */
  horizonSpanMinutes: number;
  urgency: number; // 0..100 within horizon band
  status: PlanStatus;
  createdDay: number;
  createdAt: number;
  duplicateEntryPoints: PlanEntryPoint[];
  suspendedByPlanId?: string;
  resolvedDay?: number;
  resolutionNote?: string;
}

export interface RegisterHorizonPlanInput {
  horizon: PlanHorizon;
  entryPoint: PlanEntryPoint;
  outcomeKey: string;
  title: string;
  ownerId?: string;
  targetSeason?: SeasonType;
  horizonSpanMinutes?: number;
  urgency?: number;
}

export interface RegisterHorizonPlanResult {
  accepted: boolean;
  deduplicated: boolean;
  reason: string;
  plan: HorizonPlan | null;
}

export interface HorizonScheduleSnapshot {
  immediate: HorizonPlan[];
  campPlans: HorizonPlan[];
  seasonalStrategies: HorizonPlan[];
  activeFocus: HorizonPlan | null;
  preemptionActive: boolean;
}

// ----------------------------------------------------------------------------
// 2. RF-117: Single-Commitment Deduplication & Pre-Execution Re-Verification
// ----------------------------------------------------------------------------

export type CommitmentDomain =
  | 'build'
  | 'craft'
  | 'haul'
  | 'cook'
  | 'medical'
  | 'harvest'
  | 'council';

export type SingleCommitmentStatus =
  | 'committed'
  | 'verified'
  | 'executed'
  | 'satisfied_elsewhere'
  | 'deferred_shortage'
  | 'stale_aborted'
  | 'cancelled';

export interface CommitmentRequesterRecord {
  requesterId: string;
  entryPoint: PlanEntryPoint;
  requestedAt: number;
}

export interface CommitmentPrecondition {
  /** If true, target tile must NOT already have a completed structure of expectedStructureType. */
  requireStructureAbsent?: boolean;
  expectedStructureType?: string;
  /** If true, target tile must still contain a natural tree/ore/bush. */
  requireNaturalType?: 'tree' | 'berry_bush' | 'rock' | 'steel_ore' | 'crop_rice';
  /** Minimum colony stock threshold that satisfies this outcome already (if >= threshold, no spend needed). */
  alreadySatisfiedIfResourceAtLeast?: { resource: ResourceType; amount: number };
  /** Minimum reserve floor that must remain after spending requiredResources. */
  reserveFloor?: Partial<Record<ResourceType, number>>;
}

export interface OutcomeCommitment {
  id: string;
  outcomeKey: string;
  domain: CommitmentDomain;
  title: string;
  actorId: string;
  coRequesters: CommitmentRequesterRecord[];
  requiredResources: Partial<Record<ResourceType, number>>;
  targetTile?: { x: number; y: number };
  precondition?: CommitmentPrecondition;
  status: SingleCommitmentStatus;
  createdDay: number;
  createdAt: number;
  lastVerifiedAt?: number;
  verificationPassed: boolean;
  verificationReasons: string[];
  executedAt?: number;
  spentResources?: Partial<Record<ResourceType, number>>;
  duplicateRequestsAbsorbed: number;
}

export interface RequestSingleCommitmentInput {
  outcomeKey: string;
  domain: CommitmentDomain;
  title: string;
  actorId: string;
  requesterId: string;
  entryPoint: PlanEntryPoint;
  requiredResources?: Partial<Record<ResourceType, number>>;
  targetTile?: { x: number; y: number };
  precondition?: CommitmentPrecondition;
}

export interface RequestSingleCommitmentResult {
  ok: boolean;
  deduplicated: boolean;
  doubleSpendPrevented: boolean;
  commitment: OutcomeCommitment | null;
  reason: string;
}

export interface ReverificationResult {
  valid: boolean;
  status: SingleCommitmentStatus;
  reasons: string[];
  shortfalls: Partial<Record<ResourceType, number>>;
}

export interface ExecuteCommitmentResult {
  executed: boolean;
  status: SingleCommitmentStatus;
  spent: Partial<Record<ResourceType, number>>;
  reason: string;
}

// ----------------------------------------------------------------------------
// 3. RF-119: Epistemic Knowledge Ledger
// ----------------------------------------------------------------------------

export type EpistemicSourceKind = 'firsthand' | 'rumor' | 'deduced';
export type EpistemicFactStatus = 'active' | 'stale' | 'corrected' | 'refuted';

export interface EpistemicValuePayload {
  exists?: boolean;
  count?: number;
  x?: number;
  y?: number;
  label?: string;
  tag?: string;
}

export interface EpistemicFact {
  id: string;
  actorId: string;
  topicKey: string;
  claim: string;
  value: EpistemicValuePayload;
  sourceKind: EpistemicSourceKind;
  reportedById?: string;
  originWitnessId?: string;
  hopCount: number;
  baseCertainty: number; // 0..1
  observedAt: number;
  observedDay: number;
  ttlSeconds: number;
  status: EpistemicFactStatus;
  supersededById?: string;
  correctionReason?: string;
}

export interface EpistemicQueryResult {
  known: boolean;
  status: EpistemicFactStatus | 'unknown';
  sourceKind: EpistemicSourceKind | 'none';
  effectiveCertainty: number; // 0..1
  ageSeconds: number | null;
  staleness: number; // 0..1
  isStale: boolean;
  requiresVerification: boolean;
  fact: EpistemicFact | null;
}

// ----------------------------------------------------------------------------
// 4. RF-121: Grounded Citizen Action Selector
// ----------------------------------------------------------------------------

export type CitizenActionChoice = 'work' | 'wait' | 'verify' | 'ask_help' | 'refuse';

export interface CitizenActionContext {
  actorId: string;
  requesterId?: string;
  domain: CommitmentDomain;
  topicKey?: string;
  urgency: number; // 0..1
  risk: number; // 0..1
  resourceCost: number; // 0..1
  requiredSkill?: SkillKey;
  minSkillLevel?: number;
  evidenceCertainty?: number; // 0..1 optional override if no topicKey
  evidenceSource?: EpistemicSourceKind | 'unknown';
  trustInRequester?: number; // 0..1 optional override
  moralConflictSeverity?: number; // 0..1
  helperAvailable?: boolean;
  safeToDelay?: boolean;
}

export interface CitizenActionEvaluation {
  action: CitizenActionChoice;
  scores: Record<CitizenActionChoice, number>;
  reasons: string[];
  evidenceCertainty: number;
  evidenceSource: EpistemicSourceKind | 'unknown';
  trustScore: number;
  capabilityRatio: number;
  needsPressure: number;
}

// ----------------------------------------------------------------------------
// 5. RF-125: Cold-Weather Experience & Timber Rumor Route Correction
// ----------------------------------------------------------------------------

export interface ColdWeatherExperience {
  actorId: string;
  exposures: number;
  coldestTempC: number;
  coldPenaltyWeight: number; // 0..2
  maxComfortableDistance: number;
  lastRecordedDay: number;
  depletedSites: Array<{ x: number; y: number; verifiedDay: number }>;
}

export interface TimberStandCandidate {
  id: string;
  label: string;
  x: number;
  y: number;
  estimatedTrees: number;
  source: 'firsthand' | 'rumor';
  reportedById?: string;
}

export interface TimberRoutePlan {
  actorId: string;
  chosenStandId: string | null;
  mode: 'inspect_rumor_stand' | 'harvest_known_stand' | 'no_viable_stand';
  ambientTempC: number;
  coldExperienceActive: boolean;
  target: { x: number; y: number } | null;
  distance: number;
  reason: string;
}

export interface TimberInspectionOutcome {
  site: { x: number; y: number };
  treesFound: number;
  rumorConfirmed: boolean;
  actorBeliefCorrected: boolean;
  reporterCorrected: boolean;
  reporterId?: string;
  reroutedTo: { x: number; y: number; label: string } | null;
  summary: string;
}

// ----------------------------------------------------------------------------
// 6. RF-163: Priority Event & Agenda Queue
// ----------------------------------------------------------------------------

export type AgendaCategory =
  | 'hazard'
  | 'deadline'
  | 'manual_intervention'
  | 'mission'
  | 'election'
  | 'routine';

export type AgendaStatus = 'queued' | 'active' | 'completed' | 'failed';

export interface AgendaItem {
  id: string;
  dedupeKey: string;
  category: AgendaCategory;
  title: string;
  severity: number; // 0..100
  createdAt: number;
  createdDay: number;
  deadlineAt?: number;
  estimatedCost: Partial<Record<ResourceType, number>>;
  actualCost?: Partial<Record<ResourceType, number>>;
  status: AgendaStatus;
  executions: number;
  preemptedCount: number;
  outcomeSummary?: string;
  completedAt?: number;
}

export interface EnqueueAgendaInput {
  dedupeKey: string;
  category: AgendaCategory;
  title: string;
  severity: number;
  deadlineAt?: number;
  estimatedCost?: Partial<Record<ResourceType, number>>;
}

export interface AgendaExecutionReport {
  executed: boolean;
  item: AgendaItem | null;
  reason: string;
  priorityScore?: number;
}

export interface AgendaAuditSummary {
  totalEnqueued: number;
  queuedCount: number;
  activeCount: number;
  completedCount: number;
  failedCount: number;
  droppedCount: number;
  duplicateExecutionViolations: number;
  totalPreemptions: number;
  totalRecordedCost: Partial<Record<ResourceType, number>>;
}

// ----------------------------------------------------------------------------
// 7. RF-169: Atomic Reservation & Anti-Pingpong Hysteresis
// ----------------------------------------------------------------------------

export type ReservationStatus = 'active' | 'consumed' | 'released' | 'handed_off' | 'expired';

export interface AtomicReservation {
  id: string;
  actorId: string;
  domain: CommitmentDomain;
  taskKey: string;
  resource?: ResourceType;
  quantity: number;
  tile?: { x: number; y: number };
  utilityScore: number;
  status: ReservationStatus;
  createdAt: number;
  expiresAt: number;
  lastActivityAt: number;
  paidAlready: boolean;
  handoffToActorId?: string;
  releaseReason?: string;
}

export interface ActorHysteresisState {
  lastTaskKey: string;
  lastSwitchAt: number;
  lastUtility: number;
  switchesPrevented: number;
}

export interface AcquireReservationInput {
  actorId: string;
  domain: CommitmentDomain;
  taskKey: string;
  resource?: ResourceType;
  quantity?: number;
  tile?: { x: number; y: number };
  utilityScore?: number;
  ttlSeconds?: number;
  hysteresisWindowSec?: number;
  minSwitchGain?: number;
  urgentOverride?: boolean;
}

export interface AcquireReservationResult {
  ok: boolean;
  reservation: AtomicReservation | null;
  reason: string;
  blockedBy?: 'tile_locked' | 'resource_shortfall' | 'pingpong_hysteresis' | 'invalid_input' | 'actor_unavailable';
}

// ----------------------------------------------------------------------------
// 8. RF-170: Pre-Idle Evaluator
// ----------------------------------------------------------------------------

export type PreIdleCategory =
  | 'urgent_priority'
  | 'recovery_guard'
  | 'duty'
  | 'self_care'
  | 'personal_interest'
  | 'learning'
  | 'hobby'
  | 'social_bond'
  | 'idle';

export interface PreIdleStageAudit {
  stage: PreIdleCategory;
  available: boolean;
  selected: boolean;
  detail: string;
}

export interface PreIdleContext {
  urgentTaskLabel?: string;
  pendingDutyLabel?: string;
  personalInterestLabel?: string;
  learningOpportunityLabel?: string;
  hobbyLabel?: string;
  socialPartnerId?: string;
  reviewIntervalSec?: number;
}

export interface PreIdleEvaluation {
  actorId: string;
  chosenCategory: PreIdleCategory;
  chosenActivity: string;
  protectedUrgent: boolean;
  protectedRecovery: boolean;
  reason: string;
  evaluatedAt: number;
  nextReviewAt: number;
  checkedStages: PreIdleStageAudit[];
}

// ----------------------------------------------------------------------------
// 9. RF-215 & RF-222: Learning Divergence, Grit, Passion, Recency, Burnout & Potential
// ----------------------------------------------------------------------------

export type PhysicalLimitation = 'none' | 'bad_back' | 'hand_tremor' | 'weak_vision' | 'chronic_fatigue';

export interface SkillAptitudeEntry {
  skill: SkillKey;
  grit: number; // 0..1 persistence
  passion: 0 | 1 | 2; // 0 none/averse, 1 interested, 2 burning
  potential: number; // 4..20 ceiling
  recency: number; // 0..1 freshness of recent practice
  dailySaturation: number; // 0..1 within-day diminishing returns
  burnout: number; // 0..1 multi-session exhaustion
  level: number; // 0..20 continuous
  peakLevel: number; // historical peak for faster retraining
  lastPracticedDay: number;
  sessionsToday: number;
  totalSessions: number;
}

export interface ColonistLearningProfile {
  actorId: string;
  limitation: PhysicalLimitation;
  skills: Record<SkillKey, SkillAptitudeEntry>;
  chosenCareer: SkillKey;
}

export interface PracticeSessionResult {
  actorId: string;
  skill: SkillKey;
  levelBefore: number;
  levelAfter: number;
  xpGained: number;
  effectiveRate: number;
  passionMultiplier: number;
  gritFactor: number;
  saturationFactor: number;
  burnoutFactor: number;
  potentialFactor: number;
  limitationFactor: number;
  retrainingBonusApplied: boolean;
  dailySaturationAfter: number;
  burnoutAfter: number;
}

export interface CareerTrajectoryRecommendation {
  actorId: string;
  primarySkill: SkillKey;
  secondarySkill: SkillKey;
  careerTitle: string;
  scores: Record<SkillKey, number>;
  reasons: string[];
}

// ----------------------------------------------------------------------------
// 10. RF-297: Moral/Value Conflict Stress & Habit Evolution
// ----------------------------------------------------------------------------

export type PersonalPrinciple =
  | 'compassion'
  | 'fairness'
  | 'honesty'
  | 'autonomy'
  | 'loyalty'
  | 'thrift'
  | 'pacifism';

export type MoralTemperament =
  | 'aligned'
  | 'strained'
  | 'hardened'
  | 'conscientious_objector';

export interface MoralDecisionRecord {
  id: string;
  day: number;
  label: string;
  violated: PersonalPrinciple[];
  upheld: PersonalPrinciple[];
  coerced: boolean;
  stressDelta: number;
  stressAfter: number;
}

export interface MoralHabitShifts {
  refusalTendency: number; // 0..1
  distrustAuthority: number; // 0..1
  complianceFatigue: number; // 0..1
  cautionBias: number; // 0..1
  protectiveInstinct: number; // 0..1
}

export interface ColonistMoralProfile {
  actorId: string;
  principles: Record<PersonalPrinciple, number>; // 0..100
  moralStress: number; // 0..100
  temperament: MoralTemperament;
  habits: MoralHabitShifts;
  violationCount: number;
  upheldCount: number;
  history: MoralDecisionRecord[];
}

export interface MoralDecisionInput {
  label: string;
  violates?: PersonalPrinciple[];
  upholds?: PersonalPrinciple[];
  severity: number; // 0..1
  coerced?: boolean;
}

export interface MoralReactionPrediction {
  actorId: string;
  predictedResponse: 'comply_willingly' | 'comply_reluctantly' | 'protest' | 'refuse';
  projectedStressDelta: number;
  effectiveConflictScore: number; // 0..1
  temperament: MoralTemperament;
  reasons: string[];
}

// ----------------------------------------------------------------------------
// 11. RF-305: Scored Emergent-Conflict Composer
// ----------------------------------------------------------------------------

export type ConflictTemplateId =
  | 'ration_dispute'
  | 'shelter_allocation'
  | 'work_overload_friction'
  | 'rumor_misunderstanding'
  | 'resource_reserve_clash'
  | 'moral_order_objection'
  | string;

export interface ConflictEvidenceItem {
  kind: 'resource' | 'epistemic_fact' | 'burnout' | 'moral_stress' | 'relation' | 'weather' | 'plan';
  refId: string;
  summary: string;
  weight: number;
}

export interface EmergentConflictCandidate {
  templateId: ConflictTemplateId;
  title: string;
  feasible: boolean;
  feasibilityScore: number; // 0..100
  actorIds: string[];
  roleBindings: Record<string, string>;
  evidence: ConflictEvidenceItem[];
  preconditionsMet: string[];
  preconditionsFailed: string[];
  consequencePreview: string[];
  cooldownBlocked: boolean;
}

export interface ActiveEmergentConflict {
  id: string;
  templateId: ConflictTemplateId;
  title: string;
  feasibilityScore: number;
  actorIds: string[];
  roleBindings: Record<string, string>;
  evidence: ConflictEvidenceItem[];
  status: 'active' | 'resolved_compromise' | 'resolved_concession' | 'deescalated' | 'escalated';
  startedDay: number;
  startedAt: number;
  resolvedDay?: number;
  resolutionSummary?: string;
}

export interface CustomConflictTemplate {
  templateId: ConflictTemplateId;
  title: string;
  cooldownDays: number;
  minActors: number;
  requiredResourceBelow?: { resource: ResourceType; threshold: number };
  requiredMaxOpinion?: number;
  consequencePreview: string[];
}

// ----------------------------------------------------------------------------
// 12. RF-321: Causal Chronicle Graph
// ----------------------------------------------------------------------------

export type CausalNodeKind = 'event' | 'actor' | 'fact' | 'decision' | 'outcome';
export type CausalDomain = 'world' | 'economy' | 'family' | 'mind' | 'politics' | 'survival';
export type CausalEdgeRelation =
  | 'participated_in'
  | 'observed'
  | 'relied_on'
  | 'triggered'
  | 'decided'
  | 'caused'
  | 'corrected'
  | 'affected';

export interface CausalNode {
  id: string;
  seq: number;
  kind: CausalNodeKind;
  domain: CausalDomain;
  day: number;
  at: number;
  label: string;
  summary: string;
  actorId?: string;
  refId?: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface CausalEdge {
  id: string;
  fromId: string;
  toId: string;
  relation: CausalEdgeRelation;
  day: number;
  at: number;
  note?: string;
}

export interface RootCauseTraceResult {
  targetNodeId: string;
  found: boolean;
  rootNodes: CausalNode[];
  paths: CausalNode[][];
  involvedActorIds: string[];
  involvedFactIds: string[];
  visitedCount: number;
}

export interface ChronicleReplayStep {
  stepIndex: number;
  node: CausalNode;
  incomingEdges: CausalEdge[];
  outgoingEdges: CausalEdge[];
}

export interface ChronicleReplayResult {
  steps: ChronicleReplayStep[];
  totalNodes: number;
  totalEdges: number;
  replayChecksum: string;
}

// ----------------------------------------------------------------------------
// Top-Level Persistent Container
// ----------------------------------------------------------------------------

export interface CognitionAndMemory16State {
  version: 1;
  serial: number;
  horizonPlans: HorizonPlan[];
  commitments: OutcomeCommitment[];
  epistemicFacts: EpistemicFact[];
  reporterReliability: Record<string, Record<string, number>>; // listenerId -> reporterId -> 0..1
  coldExperiences: Record<string, ColdWeatherExperience>;
  agendaQueue: AgendaItem[];
  reservations: AtomicReservation[];
  hysteresis: Record<string, ActorHysteresisState>;
  lastPreIdleByActor: Record<string, PreIdleEvaluation>;
  learningProfiles: Record<string, ColonistLearningProfile>;
  moralProfiles: Record<string, ColonistMoralProfile>;
  conflicts: ActiveEmergentConflict[];
  conflictCooldownUntilDay: Record<string, number>;
  customConflictTemplates: CustomConflictTemplate[];
  causalNodes: CausalNode[];
  causalEdges: CausalEdge[];
}

type GameStateWithCognitionAndMemory16 = GameState & {
  cognitionAndMemory16?: CognitionAndMemory16State;
};

// ============================================================================
// Internal Helpers & State Accessors
// ============================================================================

const PLAN_HORIZONS = new Set<PlanHorizon>(['immediate', 'camp_plan', 'seasonal_strategy']);
const PLAN_ENTRIES = new Set<PlanEntryPoint>(['emergency', 'council', 'editor', 'story', 'autonomy']);
const COMMITMENT_DOMAINS = new Set<CommitmentDomain>([
  'build',
  'craft',
  'haul',
  'cook',
  'medical',
  'harvest',
  'council',
]);
const AGENDA_CATEGORIES = new Set<AgendaCategory>([
  'hazard',
  'deadline',
  'manual_intervention',
  'mission',
  'election',
  'routine',
]);
const CAUSAL_NODE_KINDS = new Set<CausalNodeKind>(['event', 'actor', 'fact', 'decision', 'outcome']);
const CAUSAL_EDGE_RELATIONS = new Set<CausalEdgeRelation>([
  'participated_in',
  'observed',
  'relied_on',
  'triggered',
  'decided',
  'caused',
  'corrected',
  'affected',
]);
const PERSONAL_PRINCIPLES: readonly PersonalPrinciple[] = [
  'compassion',
  'fairness',
  'honesty',
  'autonomy',
  'loyalty',
  'thrift',
  'pacifism',
] as const;

const HORIZON_BAND_ORDER: Record<PlanHorizon, number> = {
  immediate: 3,
  camp_plan: 2,
  seasonal_strategy: 1,
};

const CAREER_TITLE_MAP: Record<SkillKey, string> = {
  shooting: 'Sharpshooter',
  melee: 'Vanguard',
  construction: 'Master Builder',
  mining: 'Excavator',
  growing: 'Agronomist',
  cooking: 'Head Chef',
  medical: 'Chief Medic',
  intellectual: 'Lead Scholar',
};

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.max(lo, Math.min(hi, v));
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function nextId(container: CognitionAndMemory16State, prefix: string): string {
  container.serial += 1;
  return `${prefix}_${container.serial}`;
}

function findPawn(state: GameState, id?: string | null): Pawn | undefined {
  return id ? state.pawns.find((p) => p.id === id) : undefined;
}

function isLivingAtCamp(pawn: Pawn | undefined): pawn is Pawn {
  return Boolean(pawn && !pawn.dead && isAtCamp(pawn));
}

function isCapableAtCamp(pawn: Pawn | undefined): pawn is Pawn {
  return Boolean(pawn && !pawn.dead && !pawn.downed && isAtCamp(pawn) && pawn.faction === 'colony');
}

function emptyCognitionState(): CognitionAndMemory16State {
  return {
    version: 1,
    serial: 0,
    horizonPlans: [],
    commitments: [],
    epistemicFacts: [],
    reporterReliability: {},
    coldExperiences: {},
    agendaQueue: [],
    reservations: [],
    hysteresis: {},
    lastPreIdleByActor: {},
    learningProfiles: {},
    moralProfiles: {},
    conflicts: [],
    conflictCooldownUntilDay: {},
    customConflictTemplates: [],
    causalNodes: [],
    causalEdges: [],
  };
}

export function getCognitionAndMemory16State(state: GameState): CognitionAndMemory16State {
  const holder = state as GameStateWithCognitionAndMemory16;
  if (!holder.cognitionAndMemory16 || holder.cognitionAndMemory16.version !== 1) {
    holder.cognitionAndMemory16 = emptyCognitionState();
  }
  return holder.cognitionAndMemory16;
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

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function isFiniteNonNeg(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

// ============================================================================
// 1. RF-113: 3-Horizon Planner
// ============================================================================

function defaultSpanForHorizon(horizon: PlanHorizon): number {
  if (horizon === 'immediate') return 30; // 30 minutes
  if (horizon === 'camp_plan') return 2 * 1440; // 2 days
  return 20 * 1440; // 20 days (cross-season)
}

function validateSpanForHorizon(horizon: PlanHorizon, spanMinutes: number): string | null {
  if (!Number.isFinite(spanMinutes) || spanMinutes <= 0) {
    return 'Horizon span must be a positive finite number of minutes.';
  }
  if (horizon === 'immediate' && spanMinutes > 180) {
    return `Immediate rescue/survival plans must be within 180 minutes (got ${spanMinutes}).`;
  }
  if (horizon === 'camp_plan' && (spanMinutes < 1440 || spanMinutes > 3 * 1440)) {
    return `Squad/camp plans must span 1-3 days (1440-4320 minutes, got ${spanMinutes}).`;
  }
  if (horizon === 'seasonal_strategy' && spanMinutes < 15 * 1440) {
    return `Cross-season strategic priorities must span at least 1 season (>= 21600 minutes, got ${spanMinutes}).`;
  }
  return null;
}

export function registerHorizonPlan(
  state: GameState,
  input: RegisterHorizonPlanInput
): RegisterHorizonPlanResult {
  const cog = getCognitionAndMemory16State(state);
  const key = input.outcomeKey.trim();
  if (!key || !input.title.trim()) {
    return { accepted: false, deduplicated: false, reason: 'Missing outcomeKey or title.', plan: null };
  }
  if (!PLAN_HORIZONS.has(input.horizon) || !PLAN_ENTRIES.has(input.entryPoint)) {
    return { accepted: false, deduplicated: false, reason: 'Invalid horizon or entryPoint.', plan: null };
  }

  const span = input.horizonSpanMinutes ?? defaultSpanForHorizon(input.horizon);
  const spanErr = validateSpanForHorizon(input.horizon, span);
  if (spanErr) {
    return { accepted: false, deduplicated: false, reason: spanErr, plan: null };
  }

  // Prevent duplicate orders across entry points (council, editor, story, autonomy, emergency).
  const existing = cog.horizonPlans.find(
    (p) => p.outcomeKey === key && (p.status === 'active' || p.status === 'suspended')
  );
  if (existing) {
    if (!existing.duplicateEntryPoints.includes(input.entryPoint)) {
      existing.duplicateEntryPoints.push(input.entryPoint);
    }
    // Elevate urgency or promote horizon if an emergency entry arrives for the same outcome.
    const nextUrgency = clamp(input.urgency ?? existing.urgency, 0, 100);
    if (nextUrgency > existing.urgency) existing.urgency = nextUrgency;
    if (HORIZON_BAND_ORDER[input.horizon] > HORIZON_BAND_ORDER[existing.horizon]) {
      existing.horizon = input.horizon;
      existing.horizonSpanMinutes = span;
      existing.status = 'active';
    }
    return {
      accepted: true,
      deduplicated: true,
      reason: `Merged duplicate order from '${input.entryPoint}' into existing plan ${existing.id} (${existing.horizon}).`,
      plan: existing,
    };
  }

  const plan: HorizonPlan = {
    id: nextId(cog, 'hplan'),
    horizon: input.horizon,
    entryPoint: input.entryPoint,
    outcomeKey: key,
    title: input.title.trim(),
    ownerId: input.ownerId,
    targetSeason: input.targetSeason,
    horizonSpanMinutes: span,
    urgency: clamp(input.urgency ?? (input.horizon === 'immediate' ? 90 : input.horizon === 'camp_plan' ? 55 : 35), 0, 100),
    status: 'active',
    createdDay: state.day,
    createdAt: state.gameTime,
    duplicateEntryPoints: [input.entryPoint],
  };

  cog.horizonPlans.push(plan);

  // If an immediate survival plan enters, suspend lower horizons cleanly without dropping them.
  if (plan.horizon === 'immediate') {
    for (const other of cog.horizonPlans) {
      if (other.id !== plan.id && other.horizon !== 'immediate' && other.status === 'active') {
        other.status = 'suspended';
        other.suspendedByPlanId = plan.id;
      }
    }
  } else {
    const activeImmediate = cog.horizonPlans.find(
      (p) => p.horizon === 'immediate' && p.status === 'active'
    );
    if (activeImmediate) {
      plan.status = 'suspended';
      plan.suspendedByPlanId = activeImmediate.id;
    }
  }

  return {
    accepted: true,
    deduplicated: false,
    reason: `Registered ${plan.horizon} plan '${plan.title}' via ${plan.entryPoint}.`,
    plan,
  };
}

export function selectActiveHorizonPlans(state: GameState): HorizonScheduleSnapshot {
  const cog = getCognitionAndMemory16State(state);
  const sortPlans = (list: HorizonPlan[]) =>
    [...list].sort((a, b) => b.urgency - a.urgency || a.createdAt - b.createdAt || a.id.localeCompare(b.id));

  const open = cog.horizonPlans.filter((p) => p.status === 'active' || p.status === 'suspended');
  const immediate = sortPlans(open.filter((p) => p.horizon === 'immediate'));
  const campPlans = sortPlans(open.filter((p) => p.horizon === 'camp_plan'));
  const seasonalStrategies = sortPlans(open.filter((p) => p.horizon === 'seasonal_strategy'));

  const preemptionActive = immediate.some((p) => p.status === 'active');
  const activeFocus =
    immediate.find((p) => p.status === 'active') ??
    campPlans.find((p) => p.status === 'active') ??
    seasonalStrategies.find((p) => p.status === 'active') ??
    null;

  return {
    immediate,
    campPlans,
    seasonalStrategies,
    activeFocus,
    preemptionActive,
  };
}

export function resolveHorizonPlan(
  state: GameState,
  planId: string,
  outcome: 'completed' | 'cancelled',
  note?: string
): HorizonPlan | null {
  const cog = getCognitionAndMemory16State(state);
  const plan = cog.horizonPlans.find((p) => p.id === planId);
  if (!plan || plan.status === 'completed' || plan.status === 'cancelled') return null;

  plan.status = outcome;
  plan.resolvedDay = state.day;
  plan.resolutionNote = note;

  // If no immediate plans remain active, resume suspended camp/seasonal plans cleanly.
  const anyActiveImmediate = cog.horizonPlans.some(
    (p) => p.horizon === 'immediate' && p.status === 'active'
  );
  if (!anyActiveImmediate) {
    for (const other of cog.horizonPlans) {
      if (other.status === 'suspended') {
        other.status = 'active';
        other.suspendedByPlanId = undefined;
      }
    }
  }
  return plan;
}

// ============================================================================
// 2. RF-117: Single-Commitment Deduplication & Pre-Execution Re-Verification
// ============================================================================

export function requestSingleCommitment(
  state: GameState,
  input: RequestSingleCommitmentInput
): RequestSingleCommitmentResult {
  const cog = getCognitionAndMemory16State(state);
  const key = input.outcomeKey.trim();
  if (!key || !input.title.trim() || !COMMITMENT_DOMAINS.has(input.domain)) {
    return {
      ok: false,
      deduplicated: false,
      doubleSpendPrevented: false,
      commitment: null,
      reason: 'Invalid commitment outcomeKey, title, or domain.',
    };
  }

  const actor = findPawn(state, input.actorId);
  if (!isCapableAtCamp(actor)) {
    return {
      ok: false,
      deduplicated: false,
      doubleSpendPrevented: false,
      commitment: null,
      reason: `Actor '${input.actorId}' is unavailable or incapacitated.`,
    };
  }

  // Deduplicate active or already-verified commitments targeting the exact same outcome.
  const existing = cog.commitments.find(
    (c) => c.outcomeKey === key && (c.status === 'committed' || c.status === 'verified')
  );
  if (existing) {
    if (!existing.coRequesters.some((r) => r.requesterId === input.requesterId && r.entryPoint === input.entryPoint)) {
      existing.coRequesters.push({
        requesterId: input.requesterId,
        entryPoint: input.entryPoint,
        requestedAt: state.gameTime,
      });
    }
    existing.duplicateRequestsAbsorbed += 1;
    return {
      ok: true,
      deduplicated: true,
      doubleSpendPrevented: true,
      commitment: existing,
      reason: `Attached requester '${input.requesterId}' to single active commitment ${existing.id} for '${key}'.`,
    };
  }

  const normalizedCost: Partial<Record<ResourceType, number>> = {};
  if (input.requiredResources) {
    for (const [res, amt] of Object.entries(input.requiredResources)) {
      const k = res as ResourceType;
      if (COGNITION_RESOURCE_KEYS.includes(k) && typeof amt === 'number' && Number.isFinite(amt) && amt > 0) {
        normalizedCost[k] = Math.ceil(amt);
      }
    }
  }

  const commitment: OutcomeCommitment = {
    id: nextId(cog, 'commit'),
    outcomeKey: key,
    domain: input.domain,
    title: input.title.trim(),
    actorId: actor.id,
    coRequesters: [
      {
        requesterId: input.requesterId,
        entryPoint: input.entryPoint,
        requestedAt: state.gameTime,
      },
    ],
    requiredResources: normalizedCost,
    targetTile: input.targetTile ? { x: input.targetTile.x, y: input.targetTile.y } : undefined,
    precondition: input.precondition ? structuredClone(input.precondition) : undefined,
    status: 'committed',
    createdDay: state.day,
    createdAt: state.gameTime,
    verificationPassed: false,
    verificationReasons: [],
    duplicateRequestsAbsorbed: 0,
  };

  cog.commitments.push(commitment);
  return {
    ok: true,
    deduplicated: false,
    doubleSpendPrevented: false,
    commitment,
    reason: `Created single commitment ${commitment.id} for '${key}'.`,
  };
}

export function reverifyCommitmentBeforeExecution(
  state: GameState,
  commitmentId: string
): ReverificationResult {
  const cog = getCognitionAndMemory16State(state);
  const commitment = cog.commitments.find((c) => c.id === commitmentId);
  if (!commitment) {
    return { valid: false, status: 'stale_aborted', reasons: ['Commitment not found.'], shortfalls: {} };
  }
  if (commitment.status === 'executed') {
    return { valid: false, status: 'executed', reasons: ['Commitment was already executed.'], shortfalls: {} };
  }
  if (commitment.status === 'cancelled' || commitment.status === 'satisfied_elsewhere') {
    return {
      valid: false,
      status: commitment.status,
      reasons: [`Commitment already closed with status '${commitment.status}'.`],
      shortfalls: {},
    };
  }

  const reasons: string[] = [];
  const shortfalls: Partial<Record<ResourceType, number>> = {};

  const actor = findPawn(state, commitment.actorId);
  if (!isCapableAtCamp(actor)) {
    commitment.status = 'stale_aborted';
    commitment.verificationPassed = false;
    commitment.lastVerifiedAt = state.gameTime;
    commitment.verificationReasons = [`Assigned actor '${commitment.actorId}' is no longer capable at camp.`];
    return { valid: false, status: commitment.status, reasons: commitment.verificationReasons, shortfalls };
  }

  const pre = commitment.precondition;
  // 1. Check if outcome is already satisfied externally (zero spend needed!).
  if (pre?.alreadySatisfiedIfResourceAtLeast) {
    const { resource, amount } = pre.alreadySatisfiedIfResourceAtLeast;
    if ((state.resources[resource] ?? 0) >= amount) {
      commitment.status = 'satisfied_elsewhere';
      commitment.verificationPassed = false;
      commitment.lastVerifiedAt = state.gameTime;
      commitment.verificationReasons = [
        `Outcome already satisfied: ${resource} is ${state.resources[resource]} (>= ${amount}).`,
      ];
      return { valid: false, status: commitment.status, reasons: commitment.verificationReasons, shortfalls };
    }
  }

  // 2. Check target tile state if specified.
  if (commitment.targetTile) {
    const { x, y } = commitment.targetTile;
    const tile = state.tiles[y]?.[x];
    if (!tile) {
      commitment.status = 'stale_aborted';
      commitment.verificationPassed = false;
      commitment.lastVerifiedAt = state.gameTime;
      commitment.verificationReasons = [`Target tile (${x},${y}) is out of bounds.`];
      return { valid: false, status: commitment.status, reasons: commitment.verificationReasons, shortfalls };
    }
    if (pre?.requireStructureAbsent && tile.structure) {
      const matchesExpected =
        !pre.expectedStructureType || tile.structure.type === pre.expectedStructureType;
      if (matchesExpected) {
        commitment.status = 'satisfied_elsewhere';
        commitment.verificationPassed = false;
        commitment.lastVerifiedAt = state.gameTime;
        commitment.verificationReasons = [
          `Target tile (${x},${y}) already has structure '${tile.structure.type}'.`,
        ];
        return { valid: false, status: commitment.status, reasons: commitment.verificationReasons, shortfalls };
      }
      commitment.status = 'stale_aborted';
      commitment.verificationPassed = false;
      commitment.lastVerifiedAt = state.gameTime;
      commitment.verificationReasons = [
        `Target tile (${x},${y}) is occupied by conflicting structure '${tile.structure.type}'.`,
      ];
      return { valid: false, status: commitment.status, reasons: commitment.verificationReasons, shortfalls };
    }
    if (pre?.requireNaturalType && tile.natural !== pre.requireNaturalType) {
      commitment.status = 'stale_aborted';
      commitment.verificationPassed = false;
      commitment.lastVerifiedAt = state.gameTime;
      commitment.verificationReasons = [
        `Target tile (${x},${y}) no longer has natural '${pre.requireNaturalType}' (found '${tile.natural}').`,
      ];
      return { valid: false, status: commitment.status, reasons: commitment.verificationReasons, shortfalls };
    }
  }

  // 3. Re-verify live colony inventory against requiredResources + reserve floor.
  for (const [res, needed] of Object.entries(commitment.requiredResources)) {
    const k = res as ResourceType;
    const req = needed ?? 0;
    const floor = pre?.reserveFloor?.[k] ?? 0;
    const available = state.resources[k] ?? 0;
    const spendable = available - floor;
    if (spendable < req) {
      shortfalls[k] = req - Math.max(0, spendable);
      reasons.push(
        `Insufficient ${k}: need ${req} (reserve floor ${floor}), available ${available}.`
      );
    }
  }

  if (reasons.length > 0) {
    commitment.status = 'deferred_shortage';
    commitment.verificationPassed = false;
    commitment.lastVerifiedAt = state.gameTime;
    commitment.verificationReasons = reasons;
    return { valid: false, status: commitment.status, reasons, shortfalls };
  }

  commitment.status = 'verified';
  commitment.verificationPassed = true;
  commitment.lastVerifiedAt = state.gameTime;
  commitment.verificationReasons = ['Live inventory, actor readiness, and target preconditions verified.'];
  return { valid: true, status: 'verified', reasons: commitment.verificationReasons, shortfalls };
}

export function executeVerifiedCommitment(
  state: GameState,
  commitmentId: string
): ExecuteCommitmentResult {
  const cog = getCognitionAndMemory16State(state);
  const commitment = cog.commitments.find((c) => c.id === commitmentId);
  if (!commitment) {
    return { executed: false, status: 'stale_aborted', spent: {}, reason: 'Commitment not found.' };
  }
  if (commitment.status === 'executed') {
    return {
      executed: false,
      status: 'executed',
      spent: {},
      reason: 'Already executed; double execution blocked.',
    };
  }
  if (!commitment.verificationPassed || commitment.status !== 'verified') {
    return {
      executed: false,
      status: commitment.status,
      spent: {},
      reason: 'Mandatory pre-execution re-verification has not passed.',
    };
  }

  // Re-check right at spend time so stale verification can never overdraw inventory.
  const recheck = reverifyCommitmentBeforeExecution(state, commitmentId);
  if (!recheck.valid) {
    return {
      executed: false,
      status: recheck.status,
      spent: {},
      reason: `Pre-spend safety recheck failed: ${recheck.reasons.join(' ')}`,
    };
  }

  const spent: Partial<Record<ResourceType, number>> = {};
  for (const [res, needed] of Object.entries(commitment.requiredResources)) {
    const k = res as ResourceType;
    const amt = needed ?? 0;
    if (amt > 0) {
      state.resources[k] = Math.max(0, (state.resources[k] ?? 0) - amt);
      spent[k] = amt;
    }
  }

  commitment.status = 'executed';
  commitment.executedAt = state.gameTime;
  commitment.spentResources = spent;
  return {
    executed: true,
    status: 'executed',
    spent,
    reason: `Executed commitment ${commitment.id} cleanly once.`,
  };
}

// ============================================================================
// 3. RF-119: Epistemic Knowledge Ledger
// ============================================================================

export function getReporterReliability(
  state: GameState,
  listenerId: string,
  reporterId: string
): number {
  const cog = getCognitionAndMemory16State(state);
  const stored = cog.reporterReliability[listenerId]?.[reporterId];
  if (typeof stored === 'number' && Number.isFinite(stored)) return clamp(stored, 0.1, 1.0);
  // Seed reliability mildly from social opinion (default 0.65).
  const rel = getRelation(state, listenerId, reporterId);
  return clamp(0.65 + (rel.opinion / 100) * 0.25, 0.2, 0.95);
}

function adjustReporterReliability(
  state: GameState,
  listenerId: string,
  reporterId: string,
  delta: number
): number {
  const cog = getCognitionAndMemory16State(state);
  const current = getReporterReliability(state, listenerId, reporterId);
  const next = clamp(round3(current + delta), 0.1, 1.0);
  if (!cog.reporterReliability[listenerId]) cog.reporterReliability[listenerId] = {};
  cog.reporterReliability[listenerId][reporterId] = next;
  return next;
}

export function recordFirsthandObservation(
  state: GameState,
  actorId: string,
  input: {
    topicKey: string;
    claim: string;
    value: EpistemicValuePayload;
    certainty?: number;
    ttlSeconds?: number;
  }
): { fact: EpistemicFact; correctedPrevious: boolean; refutedReporterId?: string } {
  const cog = getCognitionAndMemory16State(state);
  const topicKey = input.topicKey.trim();
  const baseCertainty = clamp(input.certainty ?? 0.95, 0.5, 1.0);
  const ttlSeconds = Math.max(60, input.ttlSeconds ?? 1800);

  const fact: EpistemicFact = {
    id: nextId(cog, 'fact'),
    actorId,
    topicKey,
    claim: input.claim.trim(),
    value: { ...input.value },
    sourceKind: 'firsthand',
    originWitnessId: actorId,
    hopCount: 0,
    baseCertainty,
    observedAt: state.gameTime,
    observedDay: state.day,
    ttlSeconds,
    status: 'active',
  };

  let correctedPrevious = false;
  let refutedReporterId: string | undefined;

  for (const prev of cog.epistemicFacts) {
    if (prev.actorId !== actorId || prev.topicKey !== topicKey || prev.status !== 'active') continue;
    const contradicts =
      (prev.value.exists !== undefined &&
        fact.value.exists !== undefined &&
        prev.value.exists !== fact.value.exists) ||
      (prev.value.count !== undefined &&
        fact.value.count !== undefined &&
        prev.value.count !== fact.value.count);

    prev.supersededById = fact.id;
    if (contradicts) {
      prev.status = 'refuted';
      prev.correctionReason = `Refuted by firsthand observation: ${fact.claim}`;
      correctedPrevious = true;
      if (prev.reportedById && prev.reportedById !== actorId) {
        refutedReporterId = prev.reportedById;
        adjustReporterReliability(state, actorId, prev.reportedById, -0.18);
      }
    } else {
      prev.status = 'corrected';
      prev.correctionReason = `Updated by fresher firsthand observation: ${fact.claim}`;
      if (prev.reportedById && prev.reportedById !== actorId) {
        adjustReporterReliability(state, actorId, prev.reportedById, 0.08);
      }
    }
  }

  cog.epistemicFacts.push(fact);
  return { fact, correctedPrevious, refutedReporterId };
}

export function spreadRumor(
  state: GameState,
  fromActorId: string,
  toActorId: string,
  topicKey: string,
  options?: { overrideClaim?: string; overrideValue?: EpistemicValuePayload; ttlSeconds?: number }
): { accepted: boolean; fact: EpistemicFact | null; reason: string } {
  const cog = getCognitionAndMemory16State(state);
  if (fromActorId === toActorId) {
    return { accepted: false, fact: null, reason: 'Cannot spread rumor to self.' };
  }

  const sourceFact = [...cog.epistemicFacts]
    .reverse()
    .find((f) => f.actorId === fromActorId && f.topicKey === topicKey && f.status === 'active');

  if (!sourceFact && !options?.overrideClaim) {
    return {
      accepted: false,
      fact: null,
      reason: `Speaker '${fromActorId}' has no active belief on '${topicKey}'.`,
    };
  }

  const listenerCurrent = queryActorKnowledge(state, toActorId, topicKey);
  const reliability = getReporterReliability(state, toActorId, fromActorId);
  const sourceCertainty = sourceFact ? sourceFact.baseCertainty : 0.72;
  const hopCount = (sourceFact?.hopCount ?? 0) + 1;
  // Rumors lose certainty per hop and scale by listener's trust/reliability in reporter.
  const rumorCertainty = clamp(
    round3(sourceCertainty * reliability * Math.pow(0.84, hopCount)),
    0.1,
    0.78
  );

  // Never let a weaker rumor overwrite a fresh, higher-certainty firsthand observation.
  if (
    listenerCurrent.known &&
    listenerCurrent.fact &&
    listenerCurrent.sourceKind === 'firsthand' &&
    !listenerCurrent.isStale &&
    listenerCurrent.effectiveCertainty >= rumorCertainty
  ) {
    return {
      accepted: false,
      fact: listenerCurrent.fact,
      reason: `Listener '${toActorId}' kept fresher firsthand knowledge over rumor from '${fromActorId}'.`,
    };
  }

  const newFact: EpistemicFact = {
    id: nextId(cog, 'rumor'),
    actorId: toActorId,
    topicKey,
    claim: options?.overrideClaim ?? sourceFact!.claim,
    value: options?.overrideValue ? { ...options.overrideValue } : { ...sourceFact!.value },
    sourceKind: 'rumor',
    reportedById: fromActorId,
    originWitnessId: sourceFact?.originWitnessId ?? fromActorId,
    hopCount,
    baseCertainty: rumorCertainty,
    observedAt: sourceFact?.observedAt ?? state.gameTime,
    observedDay: sourceFact?.observedDay ?? state.day,
    ttlSeconds: Math.max(60, options?.ttlSeconds ?? Math.round((sourceFact?.ttlSeconds ?? 1200) * 0.7)),
    status: 'active',
  };

  for (const prev of cog.epistemicFacts) {
    if (prev.actorId === toActorId && prev.topicKey === topicKey && prev.status === 'active') {
      prev.status = 'corrected';
      prev.supersededById = newFact.id;
      prev.correctionReason = `Superseded by rumor from ${fromActorId}`;
    }
  }

  cog.epistemicFacts.push(newFact);
  return {
    accepted: true,
    fact: newFact,
    reason: `Transferred rumor on '${topicKey}' (${fromActorId} -> ${toActorId}, certainty ${rumorCertainty}, hops ${hopCount}).`,
  };
}

export function queryActorKnowledge(
  state: GameState,
  actorId: string,
  topicKey: string
): EpistemicQueryResult {
  const cog = getCognitionAndMemory16State(state);
  const fact = [...cog.epistemicFacts]
    .reverse()
    .find((f) => f.actorId === actorId && f.topicKey === topicKey && f.status === 'active');

  if (!fact) {
    // Explicit ignorance: never fabricate omniscient knowledge!
    return {
      known: false,
      status: 'unknown',
      sourceKind: 'none',
      effectiveCertainty: 0,
      ageSeconds: null,
      staleness: 1,
      isStale: true,
      requiresVerification: true,
      fact: null,
    };
  }

  const ageSeconds = Math.max(0, state.gameTime - fact.observedAt);
  const decayMultiplier = fact.sourceKind === 'firsthand' ? 1.0 : 1.5;
  const staleness = clamp(round3((ageSeconds / Math.max(1, fact.ttlSeconds)) * decayMultiplier), 0, 1);
  const effectiveCertainty = clamp(round3(fact.baseCertainty * (1 - staleness * 0.75)), 0.05, 1.0);
  const isStale = staleness >= 0.65 || effectiveCertainty < 0.45;
  const requiresVerification = isStale || fact.sourceKind === 'rumor';

  return {
    known: true,
    status: isStale ? 'stale' : 'active',
    sourceKind: fact.sourceKind,
    effectiveCertainty,
    ageSeconds,
    staleness,
    isStale,
    requiresVerification,
    fact,
  };
}

export function correctBeliefWithEvidence(
  state: GameState,
  actorId: string,
  topicKey: string,
  evidence: {
    claim: string;
    value: EpistemicValuePayload;
    reason: string;
    notifyReporter?: boolean;
  }
): {
  newFact: EpistemicFact;
  refutedCount: number;
  notifiedReporterIds: string[];
} {
  const cog = getCognitionAndMemory16State(state);
  const priorActive = cog.epistemicFacts.filter(
    (f) => f.actorId === actorId && f.topicKey === topicKey && f.status === 'active'
  );
  const reporters = new Set<string>();
  for (const old of priorActive) {
    if (old.reportedById && old.reportedById !== actorId) reporters.add(old.reportedById);
  }

  const { fact: newFact } = recordFirsthandObservation(state, actorId, {
    topicKey,
    claim: evidence.claim,
    value: evidence.value,
    certainty: 0.98,
  });

  let refutedCount = 0;
  for (const old of priorActive) {
    old.status = 'refuted';
    old.supersededById = newFact.id;
    old.correctionReason = evidence.reason;
    refutedCount += 1;
  }

  const notifiedReporterIds: string[] = [];
  if (evidence.notifyReporter !== false) {
    for (const reporterId of reporters) {
      const reporterPrev = cog.epistemicFacts.filter(
        (f) => f.actorId === reporterId && f.topicKey === topicKey && f.status === 'active'
      );
      const correctionFact: EpistemicFact = {
        id: nextId(cog, 'corr'),
        actorId: reporterId,
        topicKey,
        claim: evidence.claim,
        value: { ...evidence.value },
        sourceKind: 'deduced',
        reportedById: actorId,
        originWitnessId: actorId,
        hopCount: 1,
        baseCertainty: 0.9,
        observedAt: state.gameTime,
        observedDay: state.day,
        ttlSeconds: 1800,
        status: 'active',
        correctionReason: `Corrected by ${actorId}: ${evidence.reason}`,
      };
      for (const old of reporterPrev) {
        old.status = 'refuted';
        old.supersededById = correctionFact.id;
        old.correctionReason = `Corrected by ${actorId}: ${evidence.reason}`;
      }
      cog.epistemicFacts.push(correctionFact);
      notifiedReporterIds.push(reporterId);
    }
  }

  return { newFact, refutedCount, notifiedReporterIds };
}

// ============================================================================
// 4. RF-121: Grounded Citizen Action Selector
// ============================================================================

export function selectGroundedCitizenAction(
  state: GameState,
  ctx: CitizenActionContext
): CitizenActionEvaluation {
  const actor = findPawn(state, ctx.actorId);
  const reasons: string[] = [];

  // 1. Evidence from RF-119 ledger (if topicKey provided) or explicit input.
  let evidenceCertainty = clamp(ctx.evidenceCertainty ?? 0.85, 0, 1);
  let evidenceSource: EpistemicSourceKind | 'unknown' = ctx.evidenceSource ?? 'firsthand';
  let needsVerifyFromLedger = false;

  if (ctx.topicKey) {
    const q = queryActorKnowledge(state, ctx.actorId, ctx.topicKey);
    evidenceCertainty = q.effectiveCertainty;
    evidenceSource = q.sourceKind === 'none' ? 'unknown' : q.sourceKind;
    needsVerifyFromLedger = q.requiresVerification;
  } else if (evidenceSource === 'unknown' || evidenceSource === 'rumor' || evidenceCertainty < 0.55) {
    needsVerifyFromLedger = true;
  }

  // 2. Trust in requester from real social relation or explicit override.
  let trustScore = 0.7;
  if (typeof ctx.trustInRequester === 'number' && Number.isFinite(ctx.trustInRequester)) {
    trustScore = clamp(ctx.trustInRequester, 0, 1);
  } else if (ctx.requesterId && ctx.requesterId !== ctx.actorId) {
    const rel = getRelation(state, ctx.actorId, ctx.requesterId);
    trustScore = clamp(0.5 + rel.opinion / 140, 0.05, 1.0);
  }

  // 3. Needs pressure & health capability.
  const hpRatio = actor ? clamp(actor.hp / Math.max(1, actor.maxHp), 0, 1) : 0.5;
  const foodNeed = actor ? clamp((100 - actor.food) / 100, 0, 1) : 0.2;
  const restNeed = actor ? clamp((100 - actor.rest) / 100, 0, 1) : 0.2;
  const needsPressure = round3(Math.max(foodNeed, restNeed, 1 - hpRatio));

  let capabilityRatio = hpRatio;
  if (actor && ctx.requiredSkill) {
    const skillVal = actor.skills[ctx.requiredSkill] ?? 0;
    const req = Math.max(1, ctx.minSkillLevel ?? 4);
    capabilityRatio = clamp((skillVal / req) * (0.45 + 0.55 * hpRatio), 0, 1.5);
  }

  // 4. Moral conflict (pulls in RF-297 refusalTendency if profile exists).
  const cog = getCognitionAndMemory16State(state);
  const moralProfile = cog.moralProfiles[ctx.actorId];
  const habitRefusalBoost = moralProfile ? moralProfile.habits.refusalTendency * 0.35 : 0;
  const moralSeverity = clamp((ctx.moralConflictSeverity ?? 0) + habitRefusalBoost, 0, 1.2);

  const urgency = clamp(ctx.urgency, 0, 1);
  const risk = clamp(ctx.risk, 0, 1);
  const cost = clamp(ctx.resourceCost, 0, 1);
  const helperAvailable = Boolean(ctx.helperAvailable);
  const safeToDelay = Boolean(ctx.safeToDelay);

  // Score all 5 actions transparently.
  const workScore = round3(
    35 +
      urgency * 28 +
      evidenceCertainty * 24 +
      Math.min(1, capabilityRatio) * 24 +
      trustScore * 14 -
      risk * 34 -
      cost * 14 -
      needsPressure * 30 -
      moralSeverity * 42 -
      (needsVerifyFromLedger ? 16 : 0)
  );

  const verifyScore = round3(
    18 +
      (needsVerifyFromLedger ? 36 : 0) +
      (1 - evidenceCertainty) * 34 +
      (evidenceSource === 'unknown' ? 16 : evidenceSource === 'rumor' ? 12 : -15) +
      risk * 20 +
      cost * 16 -
      (urgency > 0.92 && risk < 0.4 ? 22 : 0)
  );

  const askHelpScore = round3(
    (helperAvailable ? 24 : -40) +
      (capabilityRatio < 0.75 ? (0.85 - capabilityRatio) * 70 : -12) +
      (needsPressure > 0.5 ? needsPressure * 24 : 0) +
      trustScore * 22 +
      urgency * 14 -
      moralSeverity * 25
  );

  const waitScore = round3(
    12 +
      (safeToDelay ? 36 : -28) +
      (1 - urgency) * 28 +
      needsPressure * 22 +
      risk * 14 -
      (evidenceSource === 'unknown' ? 10 : 0)
  );

  const refuseScore = round3(
    8 +
      (risk >= 0.75 ? (risk - 0.5) * 95 : risk * 18) +
      (1 - trustScore) * 32 +
      moralSeverity * 68 +
      (needsPressure >= 0.72 ? (needsPressure - 0.5) * 60 : 0) +
      (cost >= 0.85 ? 20 : 0) -
      (urgency > 0.85 && moralSeverity < 0.2 && risk < 0.6 ? 18 : 0)
  );

  const scores: Record<CitizenActionChoice, number> = {
    work: workScore,
    wait: waitScore,
    verify: verifyScore,
    ask_help: askHelpScore,
    refuse: refuseScore,
  };

  const order: CitizenActionChoice[] = ['refuse', 'verify', 'ask_help', 'wait', 'work'];
  let best: CitizenActionChoice = 'work';
  let bestScore = -Infinity;
  for (const choice of order) {
    if (scores[choice] > bestScore) {
      bestScore = scores[choice];
      best = choice;
    }
  }

  if (best === 'refuse') {
    reasons.push(
      `Refused: risk=${round3(risk)}, trust=${round3(trustScore)}, moralConflict=${round3(moralSeverity)}, needsPressure=${needsPressure}.`
    );
  } else if (best === 'verify') {
    reasons.push(
      `Verify first: evidence source='${evidenceSource}' (certainty ${evidenceCertainty}) requires inspection before spending cost=${cost}.`
    );
  } else if (best === 'ask_help') {
    reasons.push(
      `Ask help: capabilityRatio=${round3(capabilityRatio)} is below task demand while helper is available (trust=${round3(trustScore)}).`
    );
  } else if (best === 'wait') {
    reasons.push(
      `Wait: safeToDelay=true with low urgency=${urgency} and needsPressure=${needsPressure}.`
    );
  } else {
    reasons.push(
      `Work: capable (${round3(capabilityRatio)}), grounded evidence (${evidenceSource}, ${evidenceCertainty}), tolerable risk (${risk}).`
    );
  }

  return {
    action: best,
    scores,
    reasons,
    evidenceCertainty,
    evidenceSource,
    trustScore: round3(trustScore),
    capabilityRatio: round3(capabilityRatio),
    needsPressure,
  };
}

// ============================================================================
// 5. RF-125: Cold-Weather Experience + Timber Rumor Inspection & Correction
// ============================================================================

export function recordColdExposureExperience(
  state: GameState,
  actorId: string,
  input: { tempC: number; exposureSeverity: number; distanceTraveled: number }
): ColdWeatherExperience {
  const cog = getCognitionAndMemory16State(state);
  const existing = cog.coldExperiences[actorId];
  const severity = clamp(input.exposureSeverity, 0.1, 1.0);
  const tempC = Number.isFinite(input.tempC) ? input.tempC : -5;

  if (!existing) {
    const created: ColdWeatherExperience = {
      actorId,
      exposures: 1,
      coldestTempC: tempC,
      coldPenaltyWeight: round3(clamp(0.6 + severity * 0.9, 0.5, 2.0)),
      maxComfortableDistance: Math.max(6, Math.round(Math.min(18, input.distanceTraveled * 0.7))),
      lastRecordedDay: state.day,
      depletedSites: [],
    };
    cog.coldExperiences[actorId] = created;
    return created;
  }

  existing.exposures += 1;
  existing.coldestTempC = Math.min(existing.coldestTempC, tempC);
  existing.coldPenaltyWeight = round3(clamp(existing.coldPenaltyWeight + severity * 0.25, 0.5, 2.0));
  existing.maxComfortableDistance = Math.max(
    5,
    Math.min(existing.maxComfortableDistance, Math.round(input.distanceTraveled * 0.7))
  );
  existing.lastRecordedDay = state.day;
  return existing;
}

export function receiveCloserTimberRumor(
  state: GameState,
  reporterId: string,
  actorId: string,
  site: { x: number; y: number; estimatedTrees: number; label: string }
): { topicKey: string; rumorFact: EpistemicFact | null } {
  const topicKey = `timber:${site.x},${site.y}`;
  // Ensure reporter holds the claim before spreading it so reporter can also be corrected later.
  const reporterKnows = queryActorKnowledge(state, reporterId, topicKey);
  if (!reporterKnows.known) {
    recordFirsthandObservation(state, reporterId, {
      topicKey,
      claim: `${site.label} has ~${site.estimatedTrees} standing trees`,
      value: { exists: site.estimatedTrees > 0, count: site.estimatedTrees, x: site.x, y: site.y, label: site.label },
      certainty: 0.85,
    });
  }
  const spread = spreadRumor(state, reporterId, actorId, topicKey);
  return { topicKey, rumorFact: spread.fact };
}

function countTreesNear(state: GameState, cx: number, cy: number, radius = 1): number {
  let count = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const tile = state.tiles[cy + dy]?.[cx + dx];
      if (tile && tile.natural === 'tree') count += 1;
    }
  }
  return count;
}

export function planTimberRouteWithColdAndRumor(
  state: GameState,
  actorId: string,
  candidates: TimberStandCandidate[]
): TimberRoutePlan {
  const cog = getCognitionAndMemory16State(state);
  const actor = findPawn(state, actorId);
  const ambientTempC = getAmbientTemperature(state);
  const coldExp = cog.coldExperiences[actorId];
  const isFreezing = ambientTempC <= 4 || state.weather.type === 'cold_snap';
  const coldExperienceActive = Boolean(coldExp && isFreezing);

  if (!actor || candidates.length === 0) {
    return {
      actorId,
      chosenStandId: null,
      mode: 'no_viable_stand',
      ambientTempC,
      coldExperienceActive,
      target: null,
      distance: 0,
      reason: 'No actor or timber candidates available.',
    };
  }

  let best: { cand: TimberStandCandidate; score: number; dist: number; needsInspect: boolean } | null = null;
  for (const cand of candidates) {
    const topicKey = `timber:${cand.x},${cand.y}`;
    const q = queryActorKnowledge(state, actorId, topicKey);
    // Skip sites already verified depleted by this actor.
    if (q.known && q.sourceKind === 'firsthand' && q.fact?.value.exists === false) continue;
    if (coldExp?.depletedSites.some((d) => d.x === cand.x && d.y === cand.y)) continue;

    const dist = Math.hypot(cand.x - actor.x, cand.y - actor.y);
    const coldPenalty = coldExperienceActive ? dist * (1.8 + coldExp!.coldPenaltyWeight) : dist * 0.9;
    const certBonus = q.known ? q.effectiveCertainty * 14 : cand.source === 'firsthand' ? 14 : 6;
    const treeValue = Math.min(20, cand.estimatedTrees * 2.5);
    const score = treeValue + certBonus - coldPenalty;
    const needsInspect = cand.source === 'rumor' || (q.known && q.sourceKind === 'rumor');

    if (!best || score > best.score) {
      best = { cand, score, dist, needsInspect };
    }
  }

  if (!best) {
    return {
      actorId,
      chosenStandId: null,
      mode: 'no_viable_stand',
      ambientTempC,
      coldExperienceActive,
      target: null,
      distance: 0,
      reason: 'All known timber candidates are verified depleted.',
    };
  }

  return {
    actorId,
    chosenStandId: best.cand.id,
    mode: best.needsInspect ? 'inspect_rumor_stand' : 'harvest_known_stand',
    ambientTempC,
    coldExperienceActive,
    target: { x: best.cand.x, y: best.cand.y },
    distance: round3(best.dist),
    reason: best.needsInspect
      ? `Cold experience (${ambientTempC}°C) favors inspecting closer rumored stand '${best.cand.label}' (${round3(best.dist)} tiles) before risking a long freezing haul.`
      : `Heading directly to confirmed timber stand '${best.cand.label}' (${round3(best.dist)} tiles).`,
  };
}

export function inspectTimberSiteAndReconcile(
  state: GameState,
  actorId: string,
  site: { x: number; y: number; label?: string },
  fallbackStand?: { x: number; y: number; label: string }
): TimberInspectionOutcome {
  const cog = getCognitionAndMemory16State(state);
  const topicKey = `timber:${site.x},${site.y}`;
  const prior = queryActorKnowledge(state, actorId, topicKey);
  const reporterId = prior.fact?.reportedById;
  const treesFound = countTreesNear(state, site.x, site.y, 1);

  if (treesFound > 0) {
    recordFirsthandObservation(state, actorId, {
      topicKey,
      claim: `${site.label ?? 'Timber stand'} confirmed with ${treesFound} standing tree(s)`,
      value: { exists: true, count: treesFound, x: site.x, y: site.y, label: site.label },
      certainty: 0.98,
    });
    return {
      site: { x: site.x, y: site.y },
      treesFound,
      rumorConfirmed: true,
      actorBeliefCorrected: false,
      reporterCorrected: false,
      reporterId,
      reroutedTo: null,
      summary: `Confirmed ${treesFound} tree(s) at (${site.x},${site.y}); closer route validated.`,
    };
  }

  // Trees were already felled: correct actor's belief AND notify/correct the original reporter!
  const correction = correctBeliefWithEvidence(state, actorId, topicKey, {
    claim: `${site.label ?? 'Timber stand'} at (${site.x},${site.y}) is already felled (0 trees)`,
    value: { exists: false, count: 0, x: site.x, y: site.y, label: site.label },
    reason: 'On-site inspection found 0 standing trees; rumor was outdated.',
    notifyReporter: true,
  });

  if (!cog.coldExperiences[actorId]) {
    cog.coldExperiences[actorId] = {
      actorId,
      exposures: 0,
      coldestTempC: getAmbientTemperature(state),
      coldPenaltyWeight: 0.6,
      maxComfortableDistance: 14,
      lastRecordedDay: state.day,
      depletedSites: [],
    };
  }
  const exp = cog.coldExperiences[actorId];
  if (!exp.depletedSites.some((d) => d.x === site.x && d.y === site.y)) {
    exp.depletedSites.push({ x: site.x, y: site.y, verifiedDay: state.day });
  }

  // Find fallback stand: explicit fallback or nearest surviving real tree tile on map.
  let reroutedTo: { x: number; y: number; label: string } | null = null;
  if (fallbackStand && countTreesNear(state, fallbackStand.x, fallbackStand.y, 1) > 0) {
    reroutedTo = { ...fallbackStand };
  } else {
    const actor = findPawn(state, actorId);
    const ax = actor?.x ?? site.x;
    const ay = actor?.y ?? site.y;
    let bestDist = Infinity;
    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        if (state.tiles[y]?.[x]?.natural === 'tree') {
          const d = Math.hypot(x - ax, y - ay);
          if (d < bestDist) {
            bestDist = d;
            reroutedTo = { x, y, label: `Surviving timber (${x},${y})` };
          }
        }
      }
    }
  }

  return {
    site: { x: site.x, y: site.y },
    treesFound: 0,
    rumorConfirmed: false,
    actorBeliefCorrected: true,
    reporterCorrected: correction.notifiedReporterIds.length > 0,
    reporterId: correction.notifiedReporterIds[0] ?? reporterId,
    reroutedTo,
    summary: reroutedTo
      ? `Site (${site.x},${site.y}) was already felled; corrected belief & reporter, rerouted to ${reroutedTo.label} (${reroutedTo.x},${reroutedTo.y}).`
      : `Site (${site.x},${site.y}) was already felled; corrected belief & reporter, no surviving trees found.`,
  };
}

// ============================================================================
// 6. RF-163: Priority Event & Agenda Queue
// ============================================================================

const AGENDA_CATEGORY_BASE_PRIORITY: Record<AgendaCategory, number> = {
  hazard: 1000,
  deadline: 750,
  manual_intervention: 620,
  election: 480,
  mission: 440,
  routine: 200,
};

function computeAgendaPriority(state: GameState, item: AgendaItem): number {
  let score = AGENDA_CATEGORY_BASE_PRIORITY[item.category] + clamp(item.severity, 0, 100) * 2;
  if (typeof item.deadlineAt === 'number' && Number.isFinite(item.deadlineAt)) {
    const remaining = item.deadlineAt - state.gameTime;
    if (remaining <= 0) score += 260;
    else if (remaining < 120) score += 220 - remaining;
    else if (remaining < 600) score += 100 - remaining * 0.1;
  }
  // Small anti-starvation boost for items preempted earlier.
  score += Math.min(40, item.preemptedCount * 8);
  return round3(score);
}

export function enqueueAgendaItem(
  state: GameState,
  input: EnqueueAgendaInput
): { enqueued: boolean; deduplicated: boolean; item: AgendaItem | null; reason: string } {
  const cog = getCognitionAndMemory16State(state);
  const key = input.dedupeKey.trim();
  if (!key || !input.title.trim() || !AGENDA_CATEGORIES.has(input.category)) {
    return { enqueued: false, deduplicated: false, item: null, reason: 'Invalid agenda input.' };
  }

  // Strictly prevent duplicate enqueueing of any existing (queued, active, or already-completed) event.
  const existing = cog.agendaQueue.find((i) => i.dedupeKey === key);
  if (existing) {
    return {
      enqueued: false,
      deduplicated: true,
      item: existing,
      reason: `Event '${key}' already registered (status=${existing.status}, executions=${existing.executions}).`,
    };
  }

  const item: AgendaItem = {
    id: nextId(cog, 'agenda'),
    dedupeKey: key,
    category: input.category,
    title: input.title.trim(),
    severity: clamp(input.severity, 0, 100),
    createdAt: state.gameTime,
    createdDay: state.day,
    deadlineAt: input.deadlineAt,
    estimatedCost: { ...(input.estimatedCost ?? {}) },
    status: 'queued',
    executions: 0,
    preemptedCount: 0,
  };

  cog.agendaQueue.push(item);

  // If a hazard arrives while a lower-priority item is currently active, safely preempt without dropping it.
  if (item.category === 'hazard') {
    for (const active of cog.agendaQueue) {
      if (active.status === 'active' && active.category !== 'hazard') {
        active.status = 'queued';
        active.preemptedCount += 1;
      }
    }
  }

  return {
    enqueued: true,
    deduplicated: false,
    item,
    reason: `Enqueued ${item.category} agenda '${item.title}'.`,
  };
}

export function beginActiveAgendaItem(state: GameState): AgendaItem | null {
  const cog = getCognitionAndMemory16State(state);
  const queued = cog.agendaQueue.filter((i) => i.status === 'queued');
  if (queued.length === 0) return null;
  queued.sort(
    (a, b) =>
      computeAgendaPriority(state, b) - computeAgendaPriority(state, a) ||
      a.createdAt - b.createdAt ||
      a.id.localeCompare(b.id)
  );
  const next = queued[0];
  next.status = 'active';
  return next;
}

export function processNextAgendaItem(
  state: GameState,
  executor?: (item: AgendaItem) => {
    ok: boolean;
    actualCost?: Partial<Record<ResourceType, number>>;
    outcomeSummary: string;
  }
): AgendaExecutionReport {
  const cog = getCognitionAndMemory16State(state);
  const candidates = cog.agendaQueue.filter((i) => i.status === 'queued' || i.status === 'active');
  if (candidates.length === 0) {
    return { executed: false, item: null, reason: 'Agenda queue is empty.' };
  }

  candidates.sort(
    (a, b) =>
      computeAgendaPriority(state, b) - computeAgendaPriority(state, a) ||
      a.createdAt - b.createdAt ||
      a.id.localeCompare(b.id)
  );

  const chosen = candidates[0];
  if (chosen.executions > 0) {
    return {
      executed: false,
      item: chosen,
      reason: `Blocked duplicate execution for '${chosen.dedupeKey}'.`,
    };
  }

  // Park any other active lower-priority item safely back to queued (zero drops).
  for (const other of cog.agendaQueue) {
    if (other.id !== chosen.id && other.status === 'active') {
      other.status = 'queued';
      other.preemptedCount += 1;
    }
  }

  const priorityScore = computeAgendaPriority(state, chosen);
  chosen.status = 'active';
  const result = executor
    ? executor(chosen)
    : {
        ok: true,
        actualCost: { ...chosen.estimatedCost },
        outcomeSummary: `Completed ${chosen.category}: ${chosen.title}`,
      };

  chosen.executions += 1;
  chosen.actualCost = { ...(result.actualCost ?? chosen.estimatedCost) };
  chosen.outcomeSummary = result.outcomeSummary;
  chosen.completedAt = state.gameTime;
  chosen.status = result.ok ? 'completed' : 'failed';

  return {
    executed: true,
    item: chosen,
    reason: result.outcomeSummary,
    priorityScore,
  };
}

export function executeSpecificAgendaItemOnce(
  state: GameState,
  itemId: string,
  outcomeSummary: string,
  actualCost?: Partial<Record<ResourceType, number>>
): AgendaExecutionReport {
  const cog = getCognitionAndMemory16State(state);
  const item = cog.agendaQueue.find((i) => i.id === itemId);
  if (!item) return { executed: false, item: null, reason: 'Agenda item not found.' };
  if (item.executions > 0 || item.status === 'completed' || item.status === 'failed') {
    return {
      executed: false,
      item,
      reason: `Already executed (${item.executions}x); exactly-once guard prevented rerun.`,
    };
  }
  item.executions = 1;
  item.actualCost = { ...(actualCost ?? item.estimatedCost) };
  item.outcomeSummary = outcomeSummary;
  item.completedAt = state.gameTime;
  item.status = 'completed';
  return { executed: true, item, reason: outcomeSummary };
}

export function auditAgendaQueue(state: GameState): AgendaAuditSummary {
  const cog = getCognitionAndMemory16State(state);
  const totalRecordedCost: Partial<Record<ResourceType, number>> = {};
  let queuedCount = 0;
  let activeCount = 0;
  let completedCount = 0;
  let failedCount = 0;
  let duplicateExecutionViolations = 0;
  let totalPreemptions = 0;

  for (const item of cog.agendaQueue) {
    if (item.status === 'queued') queuedCount += 1;
    else if (item.status === 'active') activeCount += 1;
    else if (item.status === 'completed') completedCount += 1;
    else if (item.status === 'failed') failedCount += 1;

    if (item.executions > 1) duplicateExecutionViolations += 1;
    totalPreemptions += item.preemptedCount;

    if (item.actualCost) {
      for (const [res, amt] of Object.entries(item.actualCost)) {
        const k = res as ResourceType;
        if (typeof amt === 'number' && Number.isFinite(amt) && amt > 0) {
          totalRecordedCost[k] = (totalRecordedCost[k] ?? 0) + amt;
        }
      }
    }
  }

  const accounted = queuedCount + activeCount + completedCount + failedCount;
  return {
    totalEnqueued: cog.agendaQueue.length,
    queuedCount,
    activeCount,
    completedCount,
    failedCount,
    droppedCount: Math.max(0, cog.agendaQueue.length - accounted),
    duplicateExecutionViolations,
    totalPreemptions,
    totalRecordedCost,
  };
}

// ============================================================================
// 7. RF-169: Atomic Resource/Tile/Quantity Reservation & Anti-Pingpong Hysteresis
// ============================================================================

export function getReservedResourceTotal(state: GameState, resource: ResourceType): number {
  const cog = getCognitionAndMemory16State(state);
  let total = 0;
  for (const r of cog.reservations) {
    if (r.status === 'active' && r.resource === resource && !r.paidAlready) {
      total += r.quantity;
    }
  }
  return total;
}

export function acquireAtomicReservation(
  state: GameState,
  input: AcquireReservationInput
): AcquireReservationResult {
  const cog = getCognitionAndMemory16State(state);
  const actor = findPawn(state, input.actorId);
  if (!isCapableAtCamp(actor)) {
    return {
      ok: false,
      reservation: null,
      reason: `Actor '${input.actorId}' is unavailable for reservation.`,
      blockedBy: 'actor_unavailable',
    };
  }

  const qty = input.quantity ?? 0;
  if (!input.taskKey.trim() || !Number.isInteger(qty) || qty < 0 || (input.resource && qty <= 0)) {
    return {
      ok: false,
      reservation: null,
      reason: 'Invalid taskKey or non-integer/negative quantity.',
      blockedBy: 'invalid_input',
    };
  }

  // First release any expired/incapacitated stale reservations so valid work isn't falsely blocked.
  reconcileStaleReservations(state);

  const utilityScore = clamp(input.utilityScore ?? 50, 0, 200);
  const hysteresisWindow = Math.max(0, input.hysteresisWindowSec ?? 30);
  const minSwitchGain = Math.max(0, input.minSwitchGain ?? 15);
  const hyst = cog.hysteresis[actor.id];

  // Anti-pingpong hysteresis check: block rapid bouncing between tasks unless urgent override or significant gain.
  if (
    !input.urgentOverride &&
    hyst &&
    hyst.lastTaskKey !== input.taskKey &&
    state.gameTime - hyst.lastSwitchAt < hysteresisWindow &&
    utilityScore < hyst.lastUtility + minSwitchGain
  ) {
    hyst.switchesPrevented += 1;
    return {
      ok: false,
      reservation: null,
      reason: `Anti-pingpong hysteresis blocked switch from '${hyst.lastTaskKey}' to '${input.taskKey}' (need +${minSwitchGain} utility or ${hysteresisWindow}s cooldown).`,
      blockedBy: 'pingpong_hysteresis',
    };
  }

  // Atomic check 1: Tile lock (zero double-booking).
  if (input.tile) {
    const conflict = cog.reservations.find(
      (r) =>
        r.status === 'active' &&
        r.tile &&
        r.tile.x === input.tile!.x &&
        r.tile.y === input.tile!.y
    );
    if (conflict) {
      return {
        ok: false,
        reservation: null,
        reason: `Tile (${input.tile.x},${input.tile.y}) is already atomically locked by ${conflict.actorId} (${conflict.id}).`,
        blockedBy: 'tile_locked',
      };
    }
  }

  // Atomic check 2: Exact resource quantity lock (zero double-booking).
  if (input.resource) {
    const stock = state.resources[input.resource] ?? 0;
    const alreadyReserved = getReservedResourceTotal(state, input.resource);
    const free = stock - alreadyReserved;
    if (free < qty) {
      return {
        ok: false,
        reservation: null,
        reason: `Insufficient unreserved ${input.resource}: requested ${qty}, free ${free} (stock ${stock}, reserved ${alreadyReserved}).`,
        blockedBy: 'resource_shortfall',
      };
    }
  }

  // All checks passed: commit resource + tile + exact quantity atomically!
  const ttl = Math.max(10, input.ttlSeconds ?? 180);
  const res: AtomicReservation = {
    id: nextId(cog, 'resv'),
    actorId: actor.id,
    domain: input.domain,
    taskKey: input.taskKey.trim(),
    resource: input.resource,
    quantity: qty,
    tile: input.tile ? { x: input.tile.x, y: input.tile.y } : undefined,
    utilityScore,
    status: 'active',
    createdAt: state.gameTime,
    expiresAt: state.gameTime + ttl,
    lastActivityAt: state.gameTime,
    paidAlready: false,
  };

  cog.reservations.push(res);
  cog.hysteresis[actor.id] = {
    lastTaskKey: res.taskKey,
    lastSwitchAt: state.gameTime,
    lastUtility: utilityScore,
    switchesPrevented: hyst?.switchesPrevented ?? 0,
  };

  return {
    ok: true,
    reservation: res,
    reason: `Atomically reserved ${res.resource ? `${res.quantity} ${res.resource}` : 'slot'}${res.tile ? ` at (${res.tile.x},${res.tile.y})` : ''} for ${actor.id}.`,
  };
}

export function interruptReservation(
  state: GameState,
  reservationId: string,
  reason: string
): boolean {
  const cog = getCognitionAndMemory16State(state);
  const res = cog.reservations.find((r) => r.id === reservationId);
  if (!res || res.status !== 'active') return false;
  res.status = 'released';
  res.releaseReason = reason;
  return true;
}

export function reconcileStaleReservations(state: GameState): string[] {
  const cog = getCognitionAndMemory16State(state);
  const releasedIds: string[] = [];
  for (const r of cog.reservations) {
    if (r.status !== 'active') continue;
    const actor = findPawn(state, r.actorId);
    if (!isCapableAtCamp(actor)) {
      r.status = 'released';
      r.releaseReason = 'Auto-released: actor dead, downed, or left camp.';
      releasedIds.push(r.id);
    } else if (actor.drafted || actor.mentalBreakUntil > state.gameTime) {
      r.status = 'released';
      r.releaseReason = 'Auto-released: actor interrupted by draft or mental break.';
      releasedIds.push(r.id);
    } else if (state.gameTime >= r.expiresAt) {
      r.status = 'expired';
      r.releaseReason = 'Auto-released: reservation TTL expired (stuck-job protection).';
      releasedIds.push(r.id);
    }
  }
  return releasedIds;
}

export function consumeReservation(
  state: GameState,
  reservationId: string
): { consumed: boolean; deducted: number; reason: string } {
  const cog = getCognitionAndMemory16State(state);
  const res = cog.reservations.find((r) => r.id === reservationId);
  if (!res || res.status !== 'active') {
    return { consumed: false, deducted: 0, reason: 'Reservation is not active.' };
  }

  let deducted = 0;
  if (res.resource && res.quantity > 0 && !res.paidAlready) {
    const avail = state.resources[res.resource] ?? 0;
    if (avail < res.quantity) {
      return { consumed: false, deducted: 0, reason: `Live stock shortfall for ${res.resource}.` };
    }
    state.resources[res.resource] = avail - res.quantity;
    deducted = res.quantity;
    res.paidAlready = true;
  }

  res.status = 'consumed';
  return {
    consumed: true,
    deducted,
    reason:
      deducted > 0
        ? `Consumed ${deducted} ${res.resource} cleanly.`
        : 'Completed already-paid reservation with zero duplicate charge.',
  };
}

export function handoffReservationWithoutRepayment(
  state: GameState,
  reservationId: string,
  newActorId: string,
  markPaidNow = true
): { ok: boolean; newReservation: AtomicReservation | null; reason: string } {
  const cog = getCognitionAndMemory16State(state);
  const oldRes = cog.reservations.find((r) => r.id === reservationId);
  if (!oldRes || (oldRes.status !== 'active' && oldRes.status !== 'released')) {
    return { ok: false, newReservation: null, reason: 'Reservation cannot be handed off.' };
  }
  const newActor = findPawn(state, newActorId);
  if (!isCapableAtCamp(newActor)) {
    return { ok: false, newReservation: null, reason: `Successor '${newActorId}' is unavailable.` };
  }

  // Pay once on handoff if requested and not yet paid, so continuation never repays.
  if (markPaidNow && oldRes.resource && oldRes.quantity > 0 && !oldRes.paidAlready) {
    const avail = state.resources[oldRes.resource] ?? 0;
    if (avail < oldRes.quantity) {
      return { ok: false, newReservation: null, reason: 'Insufficient stock to settle handoff payment.' };
    }
    state.resources[oldRes.resource] = avail - oldRes.quantity;
    oldRes.paidAlready = true;
  }

  oldRes.status = 'handed_off';
  oldRes.handoffToActorId = newActor.id;

  const replacement: AtomicReservation = {
    id: nextId(cog, 'resv'),
    actorId: newActor.id,
    domain: oldRes.domain,
    taskKey: oldRes.taskKey,
    resource: oldRes.resource,
    quantity: oldRes.quantity,
    tile: oldRes.tile ? { ...oldRes.tile } : undefined,
    utilityScore: oldRes.utilityScore,
    status: 'active',
    createdAt: state.gameTime,
    expiresAt: state.gameTime + 180,
    lastActivityAt: state.gameTime,
    paidAlready: oldRes.paidAlready,
  };
  cog.reservations.push(replacement);
  return {
    ok: true,
    newReservation: replacement,
    reason: `Handed off '${oldRes.taskKey}' to ${newActor.id} (paidAlready=${replacement.paidAlready}, zero double payment).`,
  };
}

// ============================================================================
// 8. RF-170: Pre-Idle Evaluator
// ============================================================================

export function evaluateBeforeIdle(
  state: GameState,
  actorId: string,
  ctx: PreIdleContext = {}
): PreIdleEvaluation {
  const cog = getCognitionAndMemory16State(state);
  const actor = findPawn(state, actorId);
  const reviewInterval = Math.max(10, ctx.reviewIntervalSec ?? 45);
  const checkedStages: PreIdleStageAudit[] = [];

  const finalize = (
    chosenCategory: PreIdleCategory,
    chosenActivity: string,
    reason: string,
    protectedUrgent: boolean,
    protectedRecovery: boolean
  ): PreIdleEvaluation => {
    const evalResult: PreIdleEvaluation = {
      actorId,
      chosenCategory,
      chosenActivity,
      protectedUrgent,
      protectedRecovery,
      reason,
      evaluatedAt: state.gameTime,
      nextReviewAt: state.gameTime + reviewInterval,
      checkedStages,
    };
    cog.lastPreIdleByActor[actorId] = evalResult;
    return evalResult;
  };

  if (!actor || actor.dead || !isAtCamp(actor)) {
    checkedStages.push({
      stage: 'idle',
      available: false,
      selected: true,
      detail: 'Actor dead or away from camp.',
    });
    return finalize('idle', 'Unavailable', 'Actor is not present and living at camp.', false, false);
  }

  // Stage 1: Urgent priorities (immediate horizon plans, active hazards, bleeding/raid).
  const activeImmediate = cog.horizonPlans.find(
    (p) => p.horizon === 'immediate' && p.status === 'active'
  );
  const activeHazard = cog.agendaQueue.find(
    (i) => i.category === 'hazard' && (i.status === 'queued' || i.status === 'active')
  );
  const urgentLabel = ctx.urgentTaskLabel ?? activeImmediate?.title ?? activeHazard?.title;
  if (urgentLabel) {
    checkedStages.push({
      stage: 'urgent_priority',
      available: true,
      selected: true,
      detail: `Protected urgent priority: ${urgentLabel}`,
    });
    return finalize(
      'urgent_priority',
      urgentLabel,
      `Urgent colony priority '${urgentLabel}' overrides leisure and idle.`,
      true,
      false
    );
  }
  checkedStages.push({ stage: 'urgent_priority', available: false, selected: false, detail: 'No urgent hazard.' });

  // Stage 2: Recovery guard (low HP, severe exhaustion, starving, medical recovery, high burnout).
  const profile = cog.learningProfiles[actor.id];
  const maxBurnout = profile
    ? Math.max(...COGNITION_SKILL_KEYS.map((k) => profile.skills[k].burnout))
    : 0;
  const needsRecovery =
    actor.hp < actor.maxHp * 0.65 ||
    actor.rest < 28 ||
    actor.food < 25 ||
    actor.bleeding > 0.1 ||
    (actor.medicalRecoveryUntil ?? 0) > state.gameTime ||
    maxBurnout >= 0.78;

  if (needsRecovery) {
    const recoveryActivity =
      actor.bleeding > 0.1 || actor.hp < actor.maxHp * 0.65
        ? 'Medical bed rest & recovery'
        : actor.food < 25
          ? 'Eat urgent meal'
          : actor.rest < 28
            ? 'Deep sleep recovery'
            : 'Burnout decompression rest';
    checkedStages.push({
      stage: 'recovery_guard',
      available: true,
      selected: true,
      detail: `Protected recovery: ${recoveryActivity}`,
    });
    return finalize(
      'recovery_guard',
      recoveryActivity,
      `Protected citizen recovery (${recoveryActivity}) before assigning routine work or idle.`,
      false,
      true
    );
  }
  checkedStages.push({ stage: 'recovery_guard', available: false, selected: false, detail: 'Health & stamina stable.' });

  // Stage 3: Colony duties.
  if (ctx.pendingDutyLabel) {
    checkedStages.push({ stage: 'duty', available: true, selected: true, detail: ctx.pendingDutyLabel });
    return finalize('duty', ctx.pendingDutyLabel, `Assigned open colony duty: ${ctx.pendingDutyLabel}.`, false, false);
  }
  checkedStages.push({ stage: 'duty', available: false, selected: false, detail: 'No open colony duty.' });

  // Stage 4: Proactive self-care (moderate hunger/fatigue/low joy).
  const needsSelfCare = actor.food < 55 || actor.rest < 52 || (actor.joy ?? 70) < 40;
  if (needsSelfCare) {
    const careAct = actor.food < 55 ? 'Have a meal' : actor.rest < 52 ? 'Short rest' : 'Quiet comfort break';
    checkedStages.push({ stage: 'self_care', available: true, selected: true, detail: careAct });
    return finalize('self_care', careAct, `Preventive self-care (${careAct}) chosen before idle.`, false, false);
  }
  checkedStages.push({ stage: 'self_care', available: false, selected: false, detail: 'Personal needs satisfied.' });

  // Stage 5: Personal interests.
  if (ctx.personalInterestLabel) {
    checkedStages.push({
      stage: 'personal_interest',
      available: true,
      selected: true,
      detail: ctx.personalInterestLabel,
    });
    return finalize(
      'personal_interest',
      ctx.personalInterestLabel,
      `Pursued personal interest: ${ctx.personalInterestLabel}.`,
      false,
      false
    );
  }
  checkedStages.push({ stage: 'personal_interest', available: false, selected: false, detail: 'No active personal project.' });

  // Stage 6: Learning / practice (skipped if burned out).
  if (ctx.learningOpportunityLabel && maxBurnout < 0.65) {
    checkedStages.push({
      stage: 'learning',
      available: true,
      selected: true,
      detail: ctx.learningOpportunityLabel,
    });
    return finalize(
      'learning',
      ctx.learningOpportunityLabel,
      `Selected constructive learning: ${ctx.learningOpportunityLabel}.`,
      false,
      false
    );
  }
  checkedStages.push({ stage: 'learning', available: false, selected: false, detail: 'No learning slot or saturated.' });

  // Stage 7: Hobby / recreation.
  if (ctx.hobbyLabel) {
    checkedStages.push({ stage: 'hobby', available: true, selected: true, detail: ctx.hobbyLabel });
    return finalize('hobby', ctx.hobbyLabel, `Relaxed with hobby: ${ctx.hobbyLabel}.`, false, false);
  }
  checkedStages.push({ stage: 'hobby', available: false, selected: false, detail: 'No hobby available.' });

  // Stage 8: Social bonds.
  const socialPartner = ctx.socialPartnerId
    ? findPawn(state, ctx.socialPartnerId)
    : state.pawns.find(
        (p) =>
          p.id !== actor.id &&
          isLivingAtCamp(p) &&
          p.faction === 'colony' &&
          getRelation(state, actor.id, p.id).opinion >= 10
      );
  if (socialPartner && isLivingAtCamp(socialPartner)) {
    const socialLabel = `Visit and talk with ${socialPartner.name}`;
    checkedStages.push({ stage: 'social_bond', available: true, selected: true, detail: socialLabel });
    return finalize('social_bond', socialLabel, `Strengthened social bond with ${socialPartner.name}.`, false, false);
  }
  checkedStages.push({ stage: 'social_bond', available: false, selected: false, detail: 'No available social companion.' });

  // Stage 9: Explainable idle fallback with explicit review timestamp.
  checkedStages.push({
    stage: 'idle',
    available: true,
    selected: true,
    detail: `All 8 higher categories exhausted; scheduled next review at t=${state.gameTime + reviewInterval}.`,
  });
  return finalize(
    'idle',
    'Observing camp (brief pause)',
    `All duties, recovery, self-care, interests, learning, hobbies, and social options checked; idle until review at t=${state.gameTime + reviewInterval}.`,
    false,
    false
  );
}

// ============================================================================
// 9. RF-215 & RF-222: Learning Divergence, Grit, Passion, Recency, Burnout & Potential
// ============================================================================

function limitationMultiplier(limitation: PhysicalLimitation, skill: SkillKey): number {
  if (limitation === 'bad_back' && (skill === 'mining' || skill === 'construction' || skill === 'growing')) {
    return 0.55;
  }
  if (limitation === 'hand_tremor' && (skill === 'medical' || skill === 'shooting' || skill === 'cooking')) {
    return 0.55;
  }
  if (limitation === 'weak_vision' && (skill === 'shooting' || skill === 'intellectual')) {
    return 0.6;
  }
  if (limitation === 'chronic_fatigue') {
    return 0.75;
  }
  return 1.0;
}

export function initLearningProfile(
  state: GameState,
  actorId: string,
  overrides?: {
    limitation?: PhysicalLimitation;
    grit?: Partial<Record<SkillKey, number>>;
    passion?: Partial<Record<SkillKey, 0 | 1 | 2>>;
    potential?: Partial<Record<SkillKey, number>>;
  }
): ColonistLearningProfile {
  const cog = getCognitionAndMemory16State(state);
  const pawn = findPawn(state, actorId);
  const skills = {} as Record<SkillKey, SkillAptitudeEntry>;

  for (const sk of COGNITION_SKILL_KEYS) {
    const baseLevel = pawn ? clamp(pawn.skills[sk] ?? 4, 0, 20) : 4;
    skills[sk] = {
      skill: sk,
      grit: clamp(overrides?.grit?.[sk] ?? 0.5, 0.1, 1.0),
      passion: overrides?.passion?.[sk] ?? 0,
      potential: clamp(overrides?.potential?.[sk] ?? 14, 4, 20),
      recency: 0.6,
      dailySaturation: 0,
      burnout: 0,
      level: baseLevel,
      peakLevel: baseLevel,
      lastPracticedDay: state.day,
      sessionsToday: 0,
      totalSessions: 0,
    };
  }

  const profile: ColonistLearningProfile = {
    actorId,
    limitation: overrides?.limitation ?? 'none',
    skills,
    chosenCareer: 'construction',
  };
  cog.learningProfiles[actorId] = profile;
  profile.chosenCareer = recommendCareerTrajectory(state, actorId).primarySkill;
  return profile;
}

export function getLearningProfile(state: GameState, actorId: string): ColonistLearningProfile {
  const cog = getCognitionAndMemory16State(state);
  return cog.learningProfiles[actorId] ?? initLearningProfile(state, actorId);
}

export function practiceSkillSession(
  state: GameState,
  actorId: string,
  skill: SkillKey,
  intensityMinutes = 60
): PracticeSessionResult {
  const profile = getLearningProfile(state, actorId);
  const entry = profile.skills[skill];
  const mins = clamp(intensityMinutes, 10, 360);

  const passionMultiplier = entry.passion === 2 ? 1.85 : entry.passion === 1 ? 1.35 : 0.72;
  const gritFactor = round3(0.75 + entry.grit * 0.5); // 0.8..1.25
  const headroom = Math.max(0, entry.potential - entry.level);
  const potentialFactor = round3(clamp(headroom / Math.max(2, entry.potential * 0.6), 0.08, 1.15));
  // Diminishing returns as daily saturation grows within the same day.
  const saturationFactor = round3(clamp(1 / (1 + entry.dailySaturation * 2.4), 0.18, 1.0));
  // Burnout strongly dampens learning until recovered.
  const burnoutFactor = round3(clamp(1 - entry.burnout * 0.78, 0.15, 1.0));
  const limFactor = limitationMultiplier(profile.limitation, skill);
  // Retraining bonus if rebuilding previously mastered peakLevel (RF-222 latihan ulang).
  const retrainingBonusApplied = entry.level < entry.peakLevel - 0.05;
  const retrainingMultiplier = retrainingBonusApplied ? 1.55 : 1.0;

  const baseXp = (mins / 60) * 0.55;
  const effectiveRate = round3(
    passionMultiplier *
      gritFactor *
      potentialFactor *
      saturationFactor *
      burnoutFactor *
      limFactor *
      retrainingMultiplier
  );
  const xpGained = round3(Math.min(headroom, baseXp * effectiveRate));

  const levelBefore = round3(entry.level);
  entry.level = round3(clamp(entry.level + xpGained, 0, entry.potential));
  if (entry.level > entry.peakLevel) entry.peakLevel = entry.level;
  entry.recency = 1.0;
  entry.lastPracticedDay = state.day;
  entry.sessionsToday += 1;
  entry.totalSessions += 1;

  // Daily saturation increases each session; burnout rises faster when passion is low or grit is low.
  const satAdd = (mins / 60) * 0.28;
  entry.dailySaturation = round3(clamp(entry.dailySaturation + satAdd, 0, 1.5));
  const burnoutSensitivity = (entry.passion === 2 ? 0.55 : entry.passion === 1 ? 0.8 : 1.25) * (1.25 - entry.grit * 0.5);
  const burnoutAdd = Math.max(0, (entry.dailySaturation - 0.35) * 0.28 * burnoutSensitivity);
  entry.burnout = round3(clamp(entry.burnout + burnoutAdd, 0, 1.0));

  // Sync integer floor back to Pawn.skills so downstream systems observe growth.
  const pawn = findPawn(state, actorId);
  if (pawn) {
    pawn.skills[skill] = Math.round(entry.level);
  }

  profile.chosenCareer = recommendCareerTrajectory(state, actorId).primarySkill;

  return {
    actorId,
    skill,
    levelBefore,
    levelAfter: entry.level,
    xpGained,
    effectiveRate,
    passionMultiplier,
    gritFactor,
    saturationFactor,
    burnoutFactor,
    potentialFactor,
    limitationFactor: limFactor,
    retrainingBonusApplied,
    dailySaturationAfter: entry.dailySaturation,
    burnoutAfter: entry.burnout,
  };
}

export function advanceLearningDay(
  state: GameState,
  actorId: string,
  daysElapsed = 1,
  restQuality = 0.75
): { decayedSkills: SkillKey[]; recoveredBurnoutSkills: SkillKey[] } {
  const profile = getLearningProfile(state, actorId);
  const days = Math.max(1, Math.floor(daysElapsed));
  const rest = clamp(restQuality, 0.1, 1.2);
  const decayedSkills: SkillKey[] = [];
  const recoveredBurnoutSkills: SkillKey[] = [];
  const pawn = findPawn(state, actorId);

  for (const sk of COGNITION_SKILL_KEYS) {
    const e = profile.skills[sk];
    // Reset daily saturation each new day.
    e.dailySaturation = 0;
    e.sessionsToday = 0;

    // Burnout recovery scales with rest quality & days rested.
    if (e.burnout > 0) {
      const recovery = days * (0.22 * rest + e.grit * 0.08);
      e.burnout = round3(clamp(e.burnout - recovery, 0, 1));
      recoveredBurnoutSkills.push(sk);
    }

    // Recency decay & skill rust when unpracticed past grace window (3 days).
    const idleDays = Math.max(0, state.day - e.lastPracticedDay);
    if (idleDays >= 1) {
      e.recency = round3(clamp(e.recency - days * 0.12, 0.05, 1));
    }
    if (idleDays > 3 && e.level > 2) {
      // High grit resists skill decay; peakLevel stays preserved for faster retraining!
      const rustRate = 0.09 * (1.25 - e.grit * 0.65);
      const decayAmt = round3(Math.min(e.level - 2, (idleDays - 3) * rustRate * 0.35 * days));
      if (decayAmt > 0.01) {
        e.level = round3(Math.max(2, e.level - decayAmt));
        decayedSkills.push(sk);
        if (pawn) pawn.skills[sk] = Math.round(e.level);
      }
    }
  }

  profile.chosenCareer = recommendCareerTrajectory(state, actorId).primarySkill;
  return { decayedSkills, recoveredBurnoutSkills };
}

export function recommendCareerTrajectory(
  state: GameState,
  actorId: string
): CareerTrajectoryRecommendation {
  const profile = getLearningProfile(state, actorId);
  const scores = {} as Record<SkillKey, number>;

  for (const sk of COGNITION_SKILL_KEYS) {
    const e = profile.skills[sk];
    const lim = limitationMultiplier(profile.limitation, sk);
    const raw =
      e.level * 4.5 +
      e.passion * 18 +
      e.grit * 10 +
      e.potential * 1.4 +
      e.recency * 6 -
      e.burnout * 14;
    scores[sk] = round3(raw * lim);
  }

  const ranked = [...COGNITION_SKILL_KEYS].sort((a, b) => scores[b] - scores[a] || a.localeCompare(b));
  const primarySkill = ranked[0];
  const secondarySkill = ranked[1];
  const primaryEntry = profile.skills[primarySkill];

  const reasons = [
    `Primary track ${CAREER_TITLE_MAP[primarySkill]} (${primarySkill}) scored ${scores[primarySkill]} (level=${primaryEntry.level}, passion=${primaryEntry.passion}, grit=${primaryEntry.grit}, potential=${primaryEntry.potential}).`,
    `Limitation profile '${profile.limitation}' yields multiplier ${limitationMultiplier(profile.limitation, primarySkill)} on ${primarySkill}.`,
  ];

  return {
    actorId,
    primarySkill,
    secondarySkill,
    careerTitle: CAREER_TITLE_MAP[primarySkill],
    scores,
    reasons,
  };
}

// ============================================================================
// 10. RF-297: Moral/Value Conflict Stress & Habit Evolution
// ============================================================================

export function initMoralProfile(
  state: GameState,
  actorId: string,
  principlesOverride?: Partial<Record<PersonalPrinciple, number>>
): ColonistMoralProfile {
  const cog = getCognitionAndMemory16State(state);
  const principles = {} as Record<PersonalPrinciple, number>;
  for (const p of PERSONAL_PRINCIPLES) {
    principles[p] = clamp(principlesOverride?.[p] ?? 50, 0, 100);
  }

  const profile: ColonistMoralProfile = {
    actorId,
    principles,
    moralStress: 0,
    temperament: 'aligned',
    habits: {
      refusalTendency: 0.1,
      distrustAuthority: 0.1,
      complianceFatigue: 0.05,
      cautionBias: 0.15,
      protectiveInstinct: 0.25,
    },
    violationCount: 0,
    upheldCount: 0,
    history: [],
  };

  cog.moralProfiles[actorId] = profile;
  return profile;
}

export function getMoralProfile(state: GameState, actorId: string): ColonistMoralProfile {
  const cog = getCognitionAndMemory16State(state);
  return cog.moralProfiles[actorId] ?? initMoralProfile(state, actorId);
}

function recomputeMoralTemperament(profile: ColonistMoralProfile): MoralTemperament {
  if (profile.habits.refusalTendency >= 0.55 || (profile.moralStress >= 60 && profile.habits.distrustAuthority >= 0.45)) {
    return 'conscientious_objector';
  }
  if (profile.violationCount >= 3 && profile.habits.complianceFatigue >= 0.55 && profile.habits.refusalTendency < 0.45) {
    return 'hardened';
  }
  if (profile.moralStress >= 25 || profile.habits.cautionBias >= 0.35) {
    return 'strained';
  }
  return 'aligned';
}

export function evaluateMoralDecision(
  state: GameState,
  actorId: string,
  input: MoralDecisionInput
): {
  profile: ColonistMoralProfile;
  record: MoralDecisionRecord;
  stressDelta: number;
  temperamentChanged: boolean;
} {
  const cog = getCognitionAndMemory16State(state);
  const profile = getMoralProfile(state, actorId);
  const severity = clamp(input.severity, 0.05, 1.0);
  const coerced = Boolean(input.coerced);
  const violated = (input.violates ?? []).filter((p) => PERSONAL_PRINCIPLES.includes(p));
  const upheld = (input.upholds ?? []).filter((p) => PERSONAL_PRINCIPLES.includes(p));

  const prevTemperament = profile.temperament;
  let stressDelta = 0;

  for (const p of violated) {
    const strength = profile.principles[p] / 100;
    stressDelta += severity * (12 + strength * 26) * (coerced ? 1.25 : 1.0);
  }
  for (const p of upheld) {
    const strength = profile.principles[p] / 100;
    stressDelta -= severity * (8 + strength * 14);
  }
  stressDelta = round3(stressDelta);
  profile.moralStress = round3(clamp(profile.moralStress + stressDelta, 0, 100));

  if (violated.length > 0 && stressDelta > 0) {
    profile.violationCount += 1;
    profile.habits.refusalTendency = round3(clamp(profile.habits.refusalTendency + severity * (coerced ? 0.16 : 0.1), 0, 1));
    profile.habits.distrustAuthority = round3(
      clamp(profile.habits.distrustAuthority + (coerced ? severity * 0.18 : severity * 0.07), 0, 1)
    );
    profile.habits.complianceFatigue = round3(clamp(profile.habits.complianceFatigue + severity * 0.14, 0, 1));
    profile.habits.cautionBias = round3(clamp(profile.habits.cautionBias + severity * 0.1, 0, 1));
    if (violated.includes('compassion') || violated.includes('loyalty')) {
      profile.habits.protectiveInstinct = round3(clamp(profile.habits.protectiveInstinct + severity * 0.12, 0, 1));
    }
  } else if (upheld.length > 0 && stressDelta < 0) {
    profile.upheldCount += 1;
    profile.habits.complianceFatigue = round3(clamp(profile.habits.complianceFatigue - severity * 0.08, 0, 1));
    profile.habits.distrustAuthority = round3(clamp(profile.habits.distrustAuthority - severity * 0.06, 0, 1));
  }

  profile.temperament = recomputeMoralTemperament(profile);

  const record: MoralDecisionRecord = {
    id: nextId(cog, 'moral'),
    day: state.day,
    label: input.label.trim(),
    violated,
    upheld,
    coerced,
    stressDelta,
    stressAfter: profile.moralStress,
  };
  profile.history.push(record);
  if (profile.history.length > 40) profile.history.shift();

  const pawn = findPawn(state, actorId);
  if (pawn && Math.abs(stressDelta) >= 4) {
    const moodDelta = stressDelta > 0 ? -Math.min(14, Math.ceil(stressDelta / 3)) : Math.min(8, Math.ceil(-stressDelta / 3));
    upsertThought(
      pawn,
      `moral_decision_${record.id}`,
      stressDelta > 0 ? `Violated principles: ${record.label}` : `Upheld principles: ${record.label}`,
      moodDelta,
      600,
      state.gameTime
    );
    pawn.mood = clamp(pawn.mood + moodDelta, 0, 100);
  }

  return {
    profile,
    record,
    stressDelta,
    temperamentChanged: profile.temperament !== prevTemperament,
  };
}

export function predictMoralReaction(
  state: GameState,
  actorId: string,
  proposed: MoralDecisionInput
): MoralReactionPrediction {
  const profile = getMoralProfile(state, actorId);
  const severity = clamp(proposed.severity, 0.05, 1.0);
  const violated = (proposed.violates ?? []).filter((p) => PERSONAL_PRINCIPLES.includes(p));

  let projectedStress = 0;
  for (const p of violated) {
    projectedStress += severity * (12 + (profile.principles[p] / 100) * 26) * (proposed.coerced ? 1.25 : 1.0);
  }
  projectedStress = round3(projectedStress);

  // Habit shifts from prior experiences amplify future pushback!
  const habitAmplifier =
    profile.habits.refusalTendency * 0.45 +
    profile.habits.distrustAuthority * 0.25 +
    (profile.moralStress / 100) * 0.3;

  const effectiveConflictScore = round3(
    clamp(violated.length === 0 ? 0 : (projectedStress / 45) * 0.65 + habitAmplifier, 0, 1.5)
  );

  let predictedResponse: MoralReactionPrediction['predictedResponse'] = 'comply_willingly';
  if (effectiveConflictScore >= 0.78) predictedResponse = 'refuse';
  else if (effectiveConflictScore >= 0.52) predictedResponse = 'protest';
  else if (effectiveConflictScore >= 0.25) predictedResponse = 'comply_reluctantly';

  const reasons = [
    `Temperament=${profile.temperament}, current moralStress=${profile.moralStress}, refusalTendency=${profile.habits.refusalTendency}.`,
    violated.length > 0
      ? `Violates [${violated.join(', ')}] (projected +${projectedStress} stress, conflictScore=${effectiveConflictScore}).`
      : 'No personal principles violated.',
  ];

  return {
    actorId,
    predictedResponse,
    projectedStressDelta: projectedStress,
    effectiveConflictScore,
    temperament: profile.temperament,
    reasons,
  };
}

// ============================================================================
// 11. RF-305: Scored Emergent-Conflict Composer
// ============================================================================

export function registerCustomConflictTemplate(
  state: GameState,
  template: CustomConflictTemplate
): void {
  const cog = getCognitionAndMemory16State(state);
  const idx = cog.customConflictTemplates.findIndex((t) => t.templateId === template.templateId);
  if (idx >= 0) cog.customConflictTemplates[idx] = { ...template };
  else cog.customConflictTemplates.push({ ...template });
}

export function composeEmergentConflicts(state: GameState): EmergentConflictCandidate[] {
  const cog = getCognitionAndMemory16State(state);
  const living = state.pawns.filter((p) => isCapableAtCamp(p));
  const candidates: EmergentConflictCandidate[] = [];

  const isOnCooldown = (templateId: string) =>
    (cog.conflictCooldownUntilDay[templateId] ?? -1) > state.day ||
    cog.conflicts.some((c) => c.templateId === templateId && c.status === 'active');

  // Helper to find the pair with sharpest tension or distinct roles.
  const findTensePair = (): [Pawn, Pawn, number] | null => {
    if (living.length < 2) return null;
    let best: [Pawn, Pawn, number] | null = null;
    for (let i = 0; i < living.length; i++) {
      for (let j = i + 1; j < living.length; j++) {
        const op = getRelation(state, living[i].id, living[j].id).opinion;
        if (!best || op < best[2]) best = [living[i], living[j], op];
      }
    }
    return best;
  };

  // Template 1: Ration Dispute
  {
    const templateId: ConflictTemplateId = 'ration_dispute';
    const cooldownBlocked = isOnCooldown(templateId);
    const totalFood = (state.resources.meal ?? 0) + (state.resources.raw_food ?? 0);
    const hungryPawns = living.filter((p) => p.food < 55);
    const met: string[] = [];
    const failed: string[] = [];
    const evidence: ConflictEvidenceItem[] = [];

    if (living.length >= 2) met.push(`At least 2 living colonists at camp (${living.length}).`);
    else failed.push('Need at least 2 living colonists at camp.');

    if (totalFood < Math.max(8, living.length * 4)) {
      met.push(`Food stores tight (${totalFood} units for ${living.length} colonists).`);
      evidence.push({ kind: 'resource', refId: 'food_stock', summary: `Combined food stock is ${totalFood}`, weight: 30 });
    } else {
      failed.push(`Food stock plentiful (${totalFood} units).`);
    }

    if (hungryPawns.length > 0) {
      evidence.push({
        kind: 'relation',
        refId: `hungry_${hungryPawns[0].id}`,
        summary: `${hungryPawns.length} colonist(s) currently hungry`,
        weight: 22,
      });
    }

    const pair = findTensePair();
    const actors = pair ? [pair[0].id, pair[1].id] : [];
    const tensionBonus = pair ? clamp((30 - pair[2]) * 0.5, 0, 28) : 0;
    const feasible = failed.length === 0 && !cooldownBlocked && actors.length >= 2;
    const score = feasible
      ? round3(clamp(32 + (totalFood < 5 ? 25 : 14) + (hungryPawns.length > 0 ? 18 : 0) + tensionBonus, 0, 100))
      : 0;

    candidates.push({
      templateId,
      title: 'Ration Distribution Dispute',
      feasible,
      feasibilityScore: score,
      actorIds: actors,
      roleBindings: pair ? { advocate: pair[0].id, steward: pair[1].id } : {},
      evidence,
      preconditionsMet: met,
      preconditionsFailed: failed,
      consequencePreview: ['Ration policy adjustment', 'Opinion shift between steward and advocate', 'Chronicle entry'],
      cooldownBlocked,
    });
  }

  // Template 2: Rumor Misunderstanding (linked to RF-119 refuted/rumor facts)
  {
    const templateId: ConflictTemplateId = 'rumor_misunderstanding';
    const cooldownBlocked = isOnCooldown(templateId);
    const badRumor = cog.epistemicFacts.find(
      (f) => f.sourceKind === 'rumor' && f.reportedById && (f.status === 'refuted' || f.baseCertainty < 0.55)
    );
    const met: string[] = [];
    const failed: string[] = [];
    const evidence: ConflictEvidenceItem[] = [];
    let actors: string[] = [];
    let roleBindings: Record<string, string> = {};

    if (badRumor && badRumor.reportedById) {
      const a = findPawn(state, badRumor.actorId);
      const b = findPawn(state, badRumor.reportedById);
      if (isCapableAtCamp(a) && isCapableAtCamp(b) && a.id !== b.id) {
        met.push(`Contested rumor '${badRumor.topicKey}' exists between ${a.name} and ${b.name}.`);
        actors = [a.id, b.id];
        roleBindings = { listener: a.id, reporter: b.id };
        evidence.push({
          kind: 'epistemic_fact',
          refId: badRumor.id,
          summary: `${badRumor.status} rumor on ${badRumor.topicKey}: ${badRumor.claim}`,
          weight: badRumor.status === 'refuted' ? 42 : 25,
        });
      } else {
        failed.push('Rumor participants are not both living at camp.');
      }
    } else {
      failed.push('No contested or refuted rumor exists in epistemic ledger.');
    }

    const feasible = failed.length === 0 && !cooldownBlocked && actors.length === 2;
    const score = feasible ? round3(clamp(44 + (badRumor?.status === 'refuted' ? 32 : 16), 0, 100)) : 0;

    candidates.push({
      templateId,
      title: 'Contested Rumor Confrontation',
      feasible,
      feasibilityScore: score,
      actorIds: actors,
      roleBindings,
      evidence,
      preconditionsMet: met,
      preconditionsFailed: failed,
      consequencePreview: ['Evidence reconciliation', 'Reporter reliability update', 'Trust repair or rift'],
      cooldownBlocked,
    });
  }

  // Template 3: Work Overload Friction (linked to RF-222 burnout)
  {
    const templateId: ConflictTemplateId = 'work_overload_friction';
    const cooldownBlocked = isOnCooldown(templateId);
    const burnedOutActors = living
      .map((p) => {
        const prof = cog.learningProfiles[p.id];
        const peakBurnout = prof ? Math.max(...COGNITION_SKILL_KEYS.map((k) => prof.skills[k].burnout)) : 0;
        return { pawn: p, peakBurnout };
      })
      .filter((x) => x.peakBurnout >= 0.45)
      .sort((a, b) => b.peakBurnout - a.peakBurnout);

    const met: string[] = [];
    const failed: string[] = [];
    const evidence: ConflictEvidenceItem[] = [];
    let actors: string[] = [];
    let roleBindings: Record<string, string> = {};

    if (burnedOutActors.length > 0 && living.length >= 2) {
      const overworked = burnedOutActors[0];
      const peer = living.find((p) => p.id !== overworked.pawn.id)!;
      met.push(`${overworked.pawn.name} shows burnout ${overworked.peakBurnout}.`);
      actors = [overworked.pawn.id, peer.id];
      roleBindings = { overworked: overworked.pawn.id, supervisor: peer.id };
      evidence.push({
        kind: 'burnout',
        refId: `burnout_${overworked.pawn.id}`,
        summary: `Peak skill burnout=${overworked.peakBurnout} for ${overworked.pawn.name}`,
        weight: round3(overworked.peakBurnout * 50),
      });
    } else {
      failed.push('No colonist currently shows significant skill burnout (>= 0.45).');
    }

    const feasible = failed.length === 0 && !cooldownBlocked && actors.length === 2;
    const score = feasible
      ? round3(clamp(35 + (burnedOutActors[0]?.peakBurnout ?? 0) * 55, 0, 100))
      : 0;

    candidates.push({
      templateId,
      title: 'Workload & Burnout Friction',
      feasible,
      feasibilityScore: score,
      actorIds: actors,
      roleBindings,
      evidence,
      preconditionsMet: met,
      preconditionsFailed: failed,
      consequencePreview: ['Shift rotation concession', 'Burnout relief or resentment'],
      cooldownBlocked,
    });
  }

  // Template 4: Moral Order Objection (linked to RF-297 moral stress)
  {
    const templateId: ConflictTemplateId = 'moral_order_objection';
    const cooldownBlocked = isOnCooldown(templateId);
    const stressed = living
      .map((p) => ({ pawn: p, profile: cog.moralProfiles[p.id] }))
      .filter((x) => x.profile && x.profile.moralStress >= 30)
      .sort((a, b) => b.profile!.moralStress - a.profile!.moralStress);

    const met: string[] = [];
    const failed: string[] = [];
    const evidence: ConflictEvidenceItem[] = [];
    let actors: string[] = [];
    let roleBindings: Record<string, string> = {};

    if (stressed.length > 0 && living.length >= 2) {
      const objector = stressed[0];
      const authority =
        living.find((p) => p.id === state.mayorId && p.id !== objector.pawn.id) ??
        living.find((p) => p.id !== objector.pawn.id)!;
      met.push(`${objector.pawn.name} carries moral stress ${objector.profile!.moralStress}.`);
      actors = [objector.pawn.id, authority.id];
      roleBindings = { objector: objector.pawn.id, authority: authority.id };
      evidence.push({
        kind: 'moral_stress',
        refId: `moral_${objector.pawn.id}`,
        summary: `Moral stress=${objector.profile!.moralStress}, temperament=${objector.profile!.temperament}`,
        weight: round3(objector.profile!.moralStress * 0.6),
      });
    } else {
      failed.push('No colonist carries elevated moral stress (>= 30).');
    }

    const feasible = failed.length === 0 && !cooldownBlocked && actors.length === 2;
    const score = feasible
      ? round3(clamp(30 + (stressed[0]?.profile?.moralStress ?? 0) * 0.65, 0, 100))
      : 0;

    candidates.push({
      templateId,
      title: 'Conscientious Objection to Colony Policy',
      feasible,
      feasibilityScore: score,
      actorIds: actors,
      roleBindings,
      evidence,
      preconditionsMet: met,
      preconditionsFailed: failed,
      consequencePreview: ['Policy review or exemption', 'Moral stress relief or entrenched distrust'],
      cooldownBlocked,
    });
  }

  // Template 5: Cold Shelter Allocation Clash
  {
    const templateId: ConflictTemplateId = 'shelter_allocation';
    const cooldownBlocked = isOnCooldown(templateId);
    const ambientTempC = getAmbientTemperature(state);
    const isCold = ambientTempC <= 4 || state.weather.type === 'cold_snap';
    const met: string[] = [];
    const failed: string[] = [];
    const evidence: ConflictEvidenceItem[] = [];
    const pair = findTensePair();

    if (isCold) {
      met.push(`Cold conditions active (${ambientTempC}°C, weather=${state.weather.type}).`);
      evidence.push({ kind: 'weather', refId: 'ambient_cold', summary: `Ambient temp ${ambientTempC}°C`, weight: 30 });
    } else {
      failed.push(`Ambient temperature mild (${ambientTempC}°C).`);
    }
    if (!pair) failed.push('Need at least 2 living colonists.');

    const feasible = failed.length === 0 && !cooldownBlocked && Boolean(pair);
    const score = feasible ? round3(clamp(46 + Math.max(0, 8 - ambientTempC) * 3, 0, 100)) : 0;

    candidates.push({
      templateId,
      title: 'Cold-Snap Shelter & Hearth Allocation',
      feasible,
      feasibilityScore: score,
      actorIds: pair ? [pair[0].id, pair[1].id] : [],
      roleBindings: pair ? { claimantA: pair[0].id, claimantB: pair[1].id } : {},
      evidence,
      preconditionsMet: met,
      preconditionsFailed: failed,
      consequencePreview: ['Shared hearth compromise', 'Bed expansion priority'],
      cooldownBlocked,
    });
  }

  // Custom templates registered dynamically
  for (const tpl of cog.customConflictTemplates) {
    const cooldownBlocked = isOnCooldown(tpl.templateId);
    const met: string[] = [];
    const failed: string[] = [];
    const evidence: ConflictEvidenceItem[] = [];
    if (living.length >= tpl.minActors) met.push(`Actor count ${living.length} >= ${tpl.minActors}.`);
    else failed.push(`Need >= ${tpl.minActors} actors.`);
    if (tpl.requiredResourceBelow) {
      const amt = state.resources[tpl.requiredResourceBelow.resource] ?? 0;
      if (amt < tpl.requiredResourceBelow.threshold) {
        met.push(`${tpl.requiredResourceBelow.resource} (${amt}) < ${tpl.requiredResourceBelow.threshold}.`);
        evidence.push({
          kind: 'resource',
          refId: tpl.requiredResourceBelow.resource,
          summary: `${tpl.requiredResourceBelow.resource}=${amt}`,
          weight: 30,
        });
      } else {
        failed.push(`${tpl.requiredResourceBelow.resource} (${amt}) >= ${tpl.requiredResourceBelow.threshold}.`);
      }
    }
    const pair = findTensePair();
    if (tpl.requiredMaxOpinion !== undefined && (!pair || pair[2] > tpl.requiredMaxOpinion)) {
      failed.push(`No pair with opinion <= ${tpl.requiredMaxOpinion}.`);
    }
    const feasible = failed.length === 0 && !cooldownBlocked && living.length >= tpl.minActors;
    candidates.push({
      templateId: tpl.templateId,
      title: tpl.title,
      feasible,
      feasibilityScore: feasible ? 68 : 0,
      actorIds: living.slice(0, tpl.minActors).map((p) => p.id),
      roleBindings: {},
      evidence,
      preconditionsMet: met,
      preconditionsFailed: failed,
      consequencePreview: tpl.consequencePreview,
      cooldownBlocked,
    });
  }

  return candidates.sort((a, b) => b.feasibilityScore - a.feasibilityScore || a.templateId.localeCompare(b.templateId));
}

export function activateEmergentConflict(
  state: GameState,
  templateId?: ConflictTemplateId,
  minFeasibility = 40
): ActiveEmergentConflict | null {
  const cog = getCognitionAndMemory16State(state);
  const candidates = composeEmergentConflicts(state);
  const picked = templateId
    ? candidates.find((c) => c.templateId === templateId && c.feasible && c.feasibilityScore >= minFeasibility)
    : candidates.find((c) => c.feasible && c.feasibilityScore >= minFeasibility);

  if (!picked) return null;

  const conflict: ActiveEmergentConflict = {
    id: nextId(cog, 'conf'),
    templateId: picked.templateId,
    title: picked.title,
    feasibilityScore: picked.feasibilityScore,
    actorIds: [...picked.actorIds],
    roleBindings: { ...picked.roleBindings },
    evidence: picked.evidence.map((e) => ({ ...e })),
    status: 'active',
    startedDay: state.day,
    startedAt: state.gameTime,
  };
  cog.conflicts.push(conflict);
  return conflict;
}

export function resolveEmergentConflict(
  state: GameState,
  conflictId: string,
  resolution: 'resolved_compromise' | 'resolved_concession' | 'deescalated' | 'escalated',
  summary: string,
  cooldownDays = 4
): ActiveEmergentConflict | null {
  const cog = getCognitionAndMemory16State(state);
  const conflict = cog.conflicts.find((c) => c.id === conflictId);
  if (!conflict || conflict.status !== 'active') return null;

  conflict.status = resolution;
  conflict.resolvedDay = state.day;
  conflict.resolutionSummary = summary;
  cog.conflictCooldownUntilDay[conflict.templateId] = state.day + Math.max(1, cooldownDays);

  const [aId, bId] = conflict.actorIds;
  const opinionDelta =
    resolution === 'resolved_compromise'
      ? 10
      : resolution === 'resolved_concession'
        ? 6
        : resolution === 'deescalated'
          ? 4
          : -14;

  if (aId && bId) {
    adjustRelation(state, aId, bId, opinionDelta);
    const a = findPawn(state, aId);
    const b = findPawn(state, bId);
    if (a && b) {
      addPawnMemory(state, a, {
        kind: resolution === 'escalated' ? 'insult' : 'chat',
        eventId: conflict.id,
        otherId: b.id,
        otherName: b.name,
        moodDelta: resolution === 'escalated' ? -5 : 3,
        summary: `${conflict.title}: ${summary}`,
      });
    }
  }

  // If moral conflict resolved cooperatively, relieve moral stress cleanly.
  if (resolution !== 'escalated') {
    for (const id of conflict.actorIds) {
      const mp = cog.moralProfiles[id];
      if (mp && mp.moralStress > 0) {
        mp.moralStress = round3(Math.max(0, mp.moralStress - 14));
        mp.temperament = recomputeMoralTemperament(mp);
      }
    }
  }

  return conflict;
}

// ============================================================================
// 12. RF-321: Causal Chronicle Graph
// ============================================================================

export function recordCausalNode(
  state: GameState,
  input: {
    id?: string;
    kind: CausalNodeKind;
    domain: CausalDomain;
    label: string;
    summary: string;
    day?: number;
    at?: number;
    actorId?: string;
    refId?: string;
    metadata?: Record<string, string | number | boolean>;
  }
): CausalNode {
  const cog = getCognitionAndMemory16State(state);
  if (input.id) {
    const existing = cog.causalNodes.find((n) => n.id === input.id);
    if (existing) return existing;
  }

  const seq = cog.causalNodes.length + 1;
  const node: CausalNode = {
    id: input.id?.trim() || nextId(cog, `cnode_${input.kind}`),
    seq,
    kind: input.kind,
    domain: input.domain,
    day: input.day ?? state.day,
    at: input.at ?? state.gameTime,
    label: input.label.trim(),
    summary: input.summary.trim(),
    actorId: input.actorId,
    refId: input.refId,
    metadata: input.metadata ? { ...input.metadata } : undefined,
  };
  cog.causalNodes.push(node);
  return node;
}

export function linkCausalNodes(
  state: GameState,
  fromId: string,
  toId: string,
  relation: CausalEdgeRelation,
  note?: string
): CausalEdge | null {
  const cog = getCognitionAndMemory16State(state);
  if (fromId === toId) return null; // Reject self-loops.
  const fromNode = cog.causalNodes.find((n) => n.id === fromId);
  const toNode = cog.causalNodes.find((n) => n.id === toId);
  if (!fromNode || !toNode) return null;

  const duplicate = cog.causalEdges.find(
    (e) => e.fromId === fromId && e.toId === toId && e.relation === relation
  );
  if (duplicate) return duplicate;

  const edge: CausalEdge = {
    id: nextId(cog, 'cedge'),
    fromId,
    toId,
    relation,
    day: state.day,
    at: state.gameTime,
    note,
  };
  cog.causalEdges.push(edge);
  return edge;
}

export function recordCausalChain(
  state: GameState,
  input: {
    domain: CausalDomain;
    event: { id?: string; label: string; summary: string; refId?: string };
    actors: Array<{ id?: string; actorId: string; label: string; summary: string }>;
    facts: Array<{ id?: string; label: string; summary: string; refId?: string }>;
    decision: { id?: string; label: string; summary: string; actorId?: string };
    outcome: { id?: string; label: string; summary: string; refId?: string };
  }
): {
  eventNode: CausalNode;
  actorNodes: CausalNode[];
  factNodes: CausalNode[];
  decisionNode: CausalNode;
  outcomeNode: CausalNode;
  edges: CausalEdge[];
} {
  const edges: CausalEdge[] = [];
  const pushEdge = (e: CausalEdge | null) => {
    if (e) edges.push(e);
  };

  const eventNode = recordCausalNode(state, {
    id: input.event.id,
    kind: 'event',
    domain: input.domain,
    label: input.event.label,
    summary: input.event.summary,
    refId: input.event.refId,
  });

  const actorNodes = input.actors.map((a) =>
    recordCausalNode(state, {
      id: a.id ?? `actor_${a.actorId}`,
      kind: 'actor',
      domain: input.domain,
      actorId: a.actorId,
      label: a.label,
      summary: a.summary,
    })
  );

  const factNodes = input.facts.map((f) =>
    recordCausalNode(state, {
      id: f.id,
      kind: 'fact',
      domain: input.domain,
      label: f.label,
      summary: f.summary,
      refId: f.refId,
    })
  );

  const decisionNode = recordCausalNode(state, {
    id: input.decision.id,
    kind: 'decision',
    domain: input.domain,
    actorId: input.decision.actorId,
    label: input.decision.label,
    summary: input.decision.summary,
  });

  const outcomeNode = recordCausalNode(state, {
    id: input.outcome.id,
    kind: 'outcome',
    domain: input.domain,
    label: input.outcome.label,
    summary: input.outcome.summary,
    refId: input.outcome.refId,
  });

  for (const an of actorNodes) {
    pushEdge(linkCausalNodes(state, eventNode.id, an.id, 'participated_in'));
    pushEdge(linkCausalNodes(state, an.id, decisionNode.id, 'decided'));
  }
  for (const fn of factNodes) {
    pushEdge(linkCausalNodes(state, eventNode.id, fn.id, 'observed'));
    pushEdge(linkCausalNodes(state, fn.id, decisionNode.id, 'relied_on'));
  }
  if (actorNodes.length === 0 && factNodes.length === 0) {
    pushEdge(linkCausalNodes(state, eventNode.id, decisionNode.id, 'triggered'));
  }
  pushEdge(linkCausalNodes(state, decisionNode.id, outcomeNode.id, 'caused'));
  for (const an of actorNodes) {
    pushEdge(linkCausalNodes(state, outcomeNode.id, an.id, 'affected'));
  }

  return { eventNode, actorNodes, factNodes, decisionNode, outcomeNode, edges };
}

export function queryCausalChronicle(
  state: GameState,
  filter?: {
    kind?: CausalNodeKind;
    domain?: CausalDomain;
    actorId?: string;
    minDay?: number;
    maxDay?: number;
    text?: string;
  }
): CausalNode[] {
  const cog = getCognitionAndMemory16State(state);
  const needle = filter?.text?.trim().toLowerCase();
  return cog.causalNodes
    .filter((n) => {
      if (filter?.kind && n.kind !== filter.kind) return false;
      if (filter?.domain && n.domain !== filter.domain) return false;
      if (filter?.actorId && n.actorId !== filter.actorId) return false;
      if (filter?.minDay !== undefined && n.day < filter.minDay) return false;
      if (filter?.maxDay !== undefined && n.day > filter.maxDay) return false;
      if (needle && !`${n.label} ${n.summary}`.toLowerCase().includes(needle)) return false;
      return true;
    })
    .sort((a, b) => a.day - b.day || a.at - b.at || a.seq - b.seq || a.id.localeCompare(b.id));
}

export function traceRootCauses(
  state: GameState,
  targetNodeId: string,
  maxDepth = 12
): RootCauseTraceResult {
  const cog = getCognitionAndMemory16State(state);
  const nodeMap = new Map<string, CausalNode>(cog.causalNodes.map((n) => [n.id, n]));
  const target = nodeMap.get(targetNodeId);
  if (!target) {
    return {
      targetNodeId,
      found: false,
      rootNodes: [],
      paths: [],
      involvedActorIds: [],
      involvedFactIds: [],
      visitedCount: 0,
    };
  }

  // Build reverse causal adjacency (exclude 'affected' back-edges from outcome -> actor so backward root-cause is acyclic & causal).
  const parentsByTo = new Map<string, CausalNode[]>();
  for (const e of cog.causalEdges) {
    if (e.relation === 'affected') continue;
    const parent = nodeMap.get(e.fromId);
    if (!parent) continue;
    const list = parentsByTo.get(e.toId) ?? [];
    list.push(parent);
    parentsByTo.set(e.toId, list);
  }
  for (const list of parentsByTo.values()) {
    list.sort((a, b) => a.seq - b.seq || a.id.localeCompare(b.id));
  }

  const rootMap = new Map<string, CausalNode>();
  const paths: CausalNode[][] = [];
  const visitedAll = new Set<string>();
  const actorIds = new Set<string>();
  const factIds = new Set<string>();

  const dfs = (curr: CausalNode, chainFromTarget: CausalNode[], inStack: Set<string>, depth: number) => {
    visitedAll.add(curr.id);
    if (curr.actorId) actorIds.add(curr.actorId);
    if (curr.kind === 'fact') factIds.add(curr.id);

    const parents = (parentsByTo.get(curr.id) ?? []).filter((p) => !inStack.has(p.id));
    if (parents.length === 0 || depth >= maxDepth) {
      rootMap.set(curr.id, curr);
      paths.push([...chainFromTarget].reverse());
      return;
    }

    for (const p of parents) {
      inStack.add(p.id);
      dfs(p, [...chainFromTarget, p], inStack, depth + 1);
      inStack.delete(p.id);
    }
  };

  dfs(target, [target], new Set([target.id]), 0);

  return {
    targetNodeId,
    found: true,
    rootNodes: Array.from(rootMap.values()).sort((a, b) => a.seq - b.seq || a.id.localeCompare(b.id)),
    paths,
    involvedActorIds: Array.from(actorIds).sort(),
    involvedFactIds: Array.from(factIds).sort(),
    visitedCount: visitedAll.size,
  };
}

function stableHash(input: string): string {
  // Deterministic FNV-1a 32-bit hex digest for replay verification.
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function replayCausalChronicle(
  state: GameState,
  filter?: { domain?: CausalDomain; actorId?: string; minDay?: number; maxDay?: number }
): ChronicleReplayResult {
  const cog = getCognitionAndMemory16State(state);
  const nodes = queryCausalChronicle(state, filter);
  const idSet = new Set(nodes.map((n) => n.id));
  const relevantEdges = cog.causalEdges
    .filter((e) => idSet.has(e.fromId) && idSet.has(e.toId))
    .sort((a, b) => a.day - b.day || a.at - b.at || a.id.localeCompare(b.id));

  const steps: ChronicleReplayStep[] = nodes.map((node, idx) => ({
    stepIndex: idx,
    node,
    incomingEdges: relevantEdges.filter((e) => e.toId === node.id),
    outgoingEdges: relevantEdges.filter((e) => e.fromId === node.id),
  }));

  const fingerprint = steps
    .map(
      (s) =>
        `${s.stepIndex}:${s.node.id}:${s.node.kind}:${s.node.day}:${s.node.at}:${s.node.label}|in=${s.incomingEdges
          .map((e) => `${e.fromId}>${e.relation}`)
          .join(',')}|out=${s.outgoingEdges.map((e) => `${e.relation}>${e.toId}`).join(',')}`
    )
    .join('\n');

  return {
    steps,
    totalNodes: nodes.length,
    totalEdges: relevantEdges.length,
    replayChecksum: stableHash(fingerprint),
  };
}

// ============================================================================
// Compact Save/Reload Serialization & Corrupt-Payload Guard
// ============================================================================

export function serializeCognitionAndMemory16(
  source: GameState | CognitionAndMemory16State
): string {
  const container: CognitionAndMemory16State =
    'pawns' in source ? getCognitionAndMemory16State(source) : source;
  return JSON.stringify(container);
}

function validateCognitionPayload(parsed: unknown): CognitionAndMemory16State | null {
  if (!isPlainObject(parsed)) return null;
  if (parsed.version !== COGNITION_SCHEMA_VERSION) return null;
  if (!Number.isSafeInteger(parsed.serial) || (parsed.serial as number) < 0) return null;

  const arrayKeys = [
    'horizonPlans',
    'commitments',
    'epistemicFacts',
    'agendaQueue',
    'reservations',
    'conflicts',
    'customConflictTemplates',
    'causalNodes',
    'causalEdges',
  ] as const;
  for (const k of arrayKeys) {
    if (!Array.isArray(parsed[k])) return null;
  }

  const recordKeys = [
    'reporterReliability',
    'coldExperiences',
    'hysteresis',
    'lastPreIdleByActor',
    'learningProfiles',
    'moralProfiles',
    'conflictCooldownUntilDay',
  ] as const;
  for (const k of recordKeys) {
    if (!isPlainObject(parsed[k])) return null;
  }

  // Deep structural sanity checks on core collections so corrupt entries never leak into runtime.
  for (const p of parsed.horizonPlans as unknown[]) {
    if (
      !isPlainObject(p) ||
      typeof p.id !== 'string' ||
      !PLAN_HORIZONS.has(p.horizon as PlanHorizon) ||
      !PLAN_ENTRIES.has(p.entryPoint as PlanEntryPoint) ||
      !isFiniteNonNeg(p.horizonSpanMinutes) ||
      !isFiniteNonNeg(p.urgency)
    ) {
      return null;
    }
  }

  for (const c of parsed.commitments as unknown[]) {
    if (
      !isPlainObject(c) ||
      typeof c.id !== 'string' ||
      typeof c.outcomeKey !== 'string' ||
      !COMMITMENT_DOMAINS.has(c.domain as CommitmentDomain) ||
      !Array.isArray(c.coRequesters)
    ) {
      return null;
    }
  }

  for (const f of parsed.epistemicFacts as unknown[]) {
    if (
      !isPlainObject(f) ||
      typeof f.id !== 'string' ||
      typeof f.actorId !== 'string' ||
      typeof f.topicKey !== 'string' ||
      typeof f.baseCertainty !== 'number' ||
      !Number.isFinite(f.baseCertainty) ||
      f.baseCertainty < 0 ||
      f.baseCertainty > 1
    ) {
      return null;
    }
  }

  for (const a of parsed.agendaQueue as unknown[]) {
    if (
      !isPlainObject(a) ||
      typeof a.id !== 'string' ||
      typeof a.dedupeKey !== 'string' ||
      !AGENDA_CATEGORIES.has(a.category as AgendaCategory) ||
      !Number.isSafeInteger(a.executions) ||
      (a.executions as number) < 0
    ) {
      return null;
    }
  }

  for (const r of parsed.reservations as unknown[]) {
    if (
      !isPlainObject(r) ||
      typeof r.id !== 'string' ||
      typeof r.actorId !== 'string' ||
      !Number.isInteger(r.quantity) ||
      (r.quantity as number) < 0
    ) {
      return null;
    }
  }

  for (const n of parsed.causalNodes as unknown[]) {
    if (
      !isPlainObject(n) ||
      typeof n.id !== 'string' ||
      !CAUSAL_NODE_KINDS.has(n.kind as CausalNodeKind) ||
      !Number.isSafeInteger(n.seq)
    ) {
      return null;
    }
  }

  for (const e of parsed.causalEdges as unknown[]) {
    if (
      !isPlainObject(e) ||
      typeof e.id !== 'string' ||
      typeof e.fromId !== 'string' ||
      typeof e.toId !== 'string' ||
      !CAUSAL_EDGE_RELATIONS.has(e.relation as CausalEdgeRelation)
    ) {
      return null;
    }
  }

  return parsed as unknown as CognitionAndMemory16State;
}

export function deserializeCognitionAndMemory16(raw: string): CognitionAndMemory16State | null {
  if (typeof raw !== 'string' || raw.trim().length === 0) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return validateCognitionPayload(parsed);
  } catch {
    return null;
  }
}

export function restoreCognitionAndMemory16(state: GameState, raw: string): boolean {
  const valid = deserializeCognitionAndMemory16(raw);
  if (!valid) return false;
  (state as GameStateWithCognitionAndMemory16).cognitionAndMemory16 = valid;
  return true;
}

// ============================================================================
// Combined Telemetry Summary
// ============================================================================

export function summarizeCognitionAndMemory16(state: GameState) {
  const cog = getCognitionAndMemory16State(state);
  const agendaAudit = auditAgendaQueue(state);
  return {
    horizonPlans: cog.horizonPlans.length,
    activeCommitments: cog.commitments.filter((c) => c.status === 'committed' || c.status === 'verified').length,
    epistemicFacts: cog.epistemicFacts.length,
    activeReservations: cog.reservations.filter((r) => r.status === 'active').length,
    agendaTotal: agendaAudit.totalEnqueued,
    agendaDropped: agendaAudit.droppedCount,
    learningProfiles: Object.keys(cog.learningProfiles).length,
    moralProfiles: Object.keys(cog.moralProfiles).length,
    conflictsTotal: cog.conflicts.length,
    causalNodes: cog.causalNodes.length,
    causalEdges: cog.causalEdges.length,
  };
}

// ============================================================================
// Wave 8 Track W8-C: 8-Vector Moral Profile Sync & Witness-Only Rumor Tick
// ============================================================================

export interface CognitionRumorTickReport {
  profilesSynced: number;
  rumorsPropagated: number;
  stressBridged: number;
}

/**
 * Maps a colonist's deterministic CK3 8-vector personality (-100..+100) into
 * their RF-297 ColonistMoralProfile principles (0..100) so both systems stay unified.
 */
export function syncMoralProfileFromVectors(
  state: GameState,
  actorId: string
): ColonistMoralProfile | null {
  const pawn = findPawn(state, actorId);
  if (!pawn) return null;
  const vec = getPersonalityVectors(pawn);
  const profile = getMoralProfile(state, actorId);

  const to100 = (v: number) => Math.round(clamp((v + 100) / 2, 5, 98));
  profile.principles.compassion = to100(vec.compassion);
  profile.principles.honesty = to100(vec.honor);
  profile.principles.fairness = to100(Math.round((vec.honor * 0.65 + vec.compassion * 0.35)));
  profile.principles.loyalty = to100(Math.round((vec.honor * 0.55 + vec.courage * 0.25 + vec.sociability * 0.2)));
  profile.principles.autonomy = to100(Math.round((vec.curiosity * 0.5 + vec.ambition * 0.35 - vec.zeal * 0.15)));
  profile.principles.thrift = to100(Math.round((vec.honor * 0.35 - vec.greed * 0.4 + vec.ambition * 0.25)));
  profile.principles.pacifism = to100(Math.round((vec.compassion * 0.65 - vec.courage * 0.2 - vec.zeal * 0.15)));

  return profile;
}

/**
 * Live hourly/hearth cognitive & epistemic rumor tick:
 * 1. Syncs active colonists' moral profiles with their 8-vector personalities.
 * 2. Propagates active firsthand/rumor epistemic facts strictly between nearby living
 *    colonists (zero telepathy — only actual witnesses/holders can spread a topic!).
 * 3. Bridges acute moralStress into CK3 0..400 stress and records salient observations
 *    into the colonist's 8+8 memory ring.
 */
export function stepCognitionAndRumorTick(
  state: GameState,
  options?: { maxPairs?: number; radius?: number }
): CognitionRumorTickReport {
  const cog = getCognitionAndMemory16State(state);
  const living = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p) && p.job.type !== 'sleep'
  );

  let profilesSynced = 0;
  let rumorsPropagated = 0;
  let stressBridged = 0;

  for (const pawn of living) {
    const profile = syncMoralProfileFromVectors(state, pawn.id);
    if (profile) {
      profilesSynced++;
      if (profile.moralStress >= 35 && (pawn.psych?.stress ?? 0) < profile.moralStress * 2) {
        const delta = Math.min(24, Math.round(profile.moralStress * 0.35));
        applyPawnStress(state, pawn, delta, 'Unresolved moral conflict');
        stressBridged++;
      }
    }
  }

  // Witness-only epistemic rumor spread among nearby conversing/dining colonists
  const maxPairs = options?.maxPairs ?? 6;
  const radius = options?.radius ?? 6.5;
  let pairsChecked = 0;

  // Collect latest active fact per (actorId, topicKey)
  const latestByActor = new Map<string, EpistemicFact[]>();
  for (let i = cog.epistemicFacts.length - 1; i >= 0; i--) {
    const fact = cog.epistemicFacts[i];
    if (fact.status !== 'active') continue;
    const list = latestByActor.get(fact.actorId) ?? [];
    if (!list.some((f) => f.topicKey === fact.topicKey)) {
      list.push(fact);
      latestByActor.set(fact.actorId, list);
    }
  }

  for (let i = 0; i < living.length && pairsChecked < maxPairs; i++) {
    for (let j = i + 1; j < living.length && pairsChecked < maxPairs; j++) {
      const a = living[i];
      const b = living[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) > radius) continue;
      pairsChecked++;

      for (const [speaker, listener] of [
        [a, b],
        [b, a],
      ] as const) {
        const speakerFacts = latestByActor.get(speaker.id);
        if (!speakerFacts || speakerFacts.length === 0) continue;
        const speakerVec = getPersonalityVectors(speaker);
        // Reclusive, low-sociability witnesses keep quiet unless close friends
        const rel = getRelation(state, listener.id, speaker.id).opinion;
        if (speakerVec.sociability < -45 && rel < 20) continue;

        for (const fact of speakerFacts) {
          const existing = queryActorKnowledge(state, listener.id, fact.topicKey);
          if (existing.known && !existing.isStale) continue;
          const res = spreadRumor(state, speaker.id, listener.id, fact.topicKey);
          if (res.accepted) {
            rumorsPropagated++;
            recordRingMemory(state, listener, {
              category: 'social',
              subjectKey: `rumor:${fact.topicKey}`,
              intensity: Math.round(clamp(fact.baseCertainty * 55, 20, 60)),
              valence: 0,
              summary: `Heard from ${speaker.name}: ${fact.claim}`,
              otherId: speaker.id,
              otherName: speaker.name,
            });
            break; // 1 rumor per pair direction per tick (compact, zero spam)
          }
        }
      }
    }
  }

  return {
    profilesSynced,
    rumorsPropagated,
    stressBridged,
  };
}

