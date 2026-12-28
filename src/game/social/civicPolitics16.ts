import { emitLiving } from '../ai/living';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { getColonyIndex } from '../colonyIndex';
import { DAYS_PER_SEASON, SECONDS_PER_DAY, STRUCTURES } from '../constants';
import { getAmbientTemperature, getColonyPower } from '../engine';
import { announce } from '../world/campNews';
import type { FactionId, GameState, Pawn, ResourceType, SkillKey } from '../types';
import { canPair, getPersonalityVectors } from './bonds';
import { computeAgeProgression } from './familyGenerations';
import {
  addPawnMemory,
  adjustRelation,
  applyPawnStress,
  getPawnPsychology,
  getRelation,
  setSpeechBubble,
} from './social';
import {
  COLONY_TRADITION_CATALOG,
  MAX_COLONY_TRADITIONS,
  applyDailyColonyEdictEffects,
  getActiveColonyTraditions,
  getActiveEdictModifiers,
  getAllColonyTraditionStatuses,
  getColonyTraditionModifiers,
  getSocietyLegacy16State,
  isValidColonyTraditionId,
  recordInterHouseholdContact,
  registerHousehold,
  type ColonyEdictId,
  type ColonyTraditionId,
  type ColonyTraditionModifiers,
  type SocietyLegacy16State,
} from './societyLegacy16';

// ============================================================================
// v1.6.0 Civic Politics & Institutional Social Systems
// Covers PENYELESAIAN.md 1.6.0 P2:
// - Delegated Commitment Lifecycle (RF-010, RF-031, RF-075)
// - Kinship-Scaled Grief & Relationship-Driven Politics (RF-030, RF-033, RF-034)
// - HVAC / Infrastructure Promise Feasibility Validator (RF-076)
// - Citizen-Run Tavern & Private Enterprise (RF-079)
// - Apprenticeship & Knowledge Loss (RF-082) + Calendar Life-Stages (RF-083)
// ============================================================================

export const DAYS_PER_YEAR = DAYS_PER_SEASON * 4;
export const SPECIALIST_SKILL_THRESHOLD = 8;
export const APPRENTICE_GRADUATION_THRESHOLD = 8;

export const SKILL_KEYS: readonly SkillKey[] = [
  'shooting',
  'melee',
  'construction',
  'mining',
  'growing',
  'cooking',
  'medical',
  'intellectual',
] as const;

export type CommitmentResource = Extract<
  ResourceType,
  'wood' | 'steel' | 'stone' | 'raw_food' | 'meal' | 'medicine' | 'silver'
>;

export type CommitmentKind =
  | 'build_shelter'
  | 'build_hvac'
  | 'craft_supplies'
  | 'medical_care'
  | 'harvest_batch'
  | 'civic_project';

export type CommitmentStatus =
  | 'active'
  | 'handed_off'
  | 'completed'
  | 'cancelled_refunded';

export type CommitmentOwnerState =
  | 'capable'
  | 'dead'
  | 'away'
  | 'incapacitated'
  | 'missing';

export interface CommitmentSubTask {
  id: string;
  label: string;
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  assignedToId?: string;
  workRequired: number;
  workDone: number;
  completedDay?: number;
}

export interface CommitmentHandoffEntry {
  day: number;
  fromOwnerId: string;
  toOwnerId: string;
  reason: string;
  opinionShift: number;
}

export interface DelegatedCommitment {
  id: string;
  title: string;
  kind: CommitmentKind;
  proposerId: string;
  ownerId: string;
  originalOwnerId: string;
  backupWorkerId?: string;
  beneficiaryId?: string;
  resourceBounds: Partial<Record<CommitmentResource, number>>;
  reservedResources: Partial<Record<CommitmentResource, number>>;
  spentResources: Partial<Record<CommitmentResource, number>>;
  subTasks: CommitmentSubTask[];
  status: CommitmentStatus;
  createdDay: number;
  createdAt: number;
  deadlineDay: number;
  handoffHistory: CommitmentHandoffEntry[];
  cancellationReason?: string;
  refundedResources?: Partial<Record<CommitmentResource, number>>;
  recoveryNoticeId?: string;
  completedDay?: number;
}

export interface CommitmentRecoveryNotice {
  id: string;
  commitmentId: string;
  day: number;
  kind: 'handoff_succeeded' | 'cancelled_with_refund';
  proposerId: string;
  previousOwnerId: string;
  newOwnerId?: string;
  beneficiaryId?: string;
  refundedResources: Partial<Record<CommitmentResource, number>>;
  message: string;
}

export interface CreateDelegatedCommitmentInput {
  title: string;
  kind: CommitmentKind;
  proposerId: string;
  ownerId: string;
  backupWorkerId?: string;
  beneficiaryId?: string;
  resourceBounds: Partial<Record<CommitmentResource, number>>;
  reserveNow?: Partial<Record<CommitmentResource, number>>;
  deadlineDays?: number;
  subTasks: Array<{ label: string; workRequired: number }>;
}

export interface CreateDelegatedCommitmentResult {
  ok: boolean;
  commitment?: DelegatedCommitment;
  reason?: string;
}

export interface ReconcileCommitmentResult {
  action: 'unchanged' | 'handed_off' | 'cancelled_refunded' | 'not_found' | 'already_closed';
  ownerState?: CommitmentOwnerState;
  commitment?: DelegatedCommitment;
  notice?: CommitmentRecoveryNotice;
  reason: string;
}

// ----------------------------------------------------------------------------
// 2. Kinship-Scaled Grief & Relationship-Driven Politics (RF-030, RF-033, RF-034)
// ----------------------------------------------------------------------------

export type GriefLinkKind =
  | 'spouse'
  | 'parent_child'
  | 'kin'
  | 'lover'
  | 'beneficiary'
  | 'rescuer'
  | 'close_friend'
  | 'eyewitness'
  | 'acquaintance'
  | 'rival';

export interface KinshipGriefEntry {
  survivorId: string;
  survivorName: string;
  deceasedId: string;
  deceasedName: string;
  links: GriefLinkKind[];
  isEyewitness: boolean;
  moodPenalty: number;
  durationSec: number;
  workPenaltyPct: number;
  mourningApplied: boolean;
  explanation: string;
}

export interface KinshipGriefRecord {
  id: string;
  day: number;
  deceasedId: string;
  deceasedName: string;
  causeOfDeath: string;
  entries: KinshipGriefEntry[];
}

export interface PoliticalVoteBallot {
  voterId: string;
  voterName: string;
  choice: string;
  baseMeritScore: number;
  relationshipSwing: number;
  kinshipBonus: number;
  betrayalPenalty: number;
  totalScore: number;
  reason: string;
}

export interface PoliticalVoteRecord {
  id: string;
  day: number;
  title: string;
  proposerId: string;
  candidates: string[];
  ballots: PoliticalVoteBallot[];
  tallies: Record<string, number>;
  winner: string;
  passed: boolean;
  relationshipFlippedOutcome: boolean;
  summary: string;
}

export type VoluntaryAidResource = Extract<ResourceType, 'meal' | 'medicine' | 'silver' | 'wood'>;

export interface VoluntaryAidRecord {
  id: string;
  day: number;
  helperId: string;
  recipientId: string;
  resource: VoluntaryAidResource;
  requestedAmount: number;
  grantedAmount: number;
  granted: boolean;
  relationshipScore: number;
  kinOrRescueLink: boolean;
  activeBetrayalBlock: boolean;
  reason: string;
}

export type BetrayalKind =
  | 'broken_promise'
  | 'stolen_share'
  | 'abandoned_ally'
  | 'tribute_default'
  | 'sabotage';

export type RetaliationAction =
  | 'withdraw_aid'
  | 'oppose_politically'
  | 'demand_restitution'
  | 'sabotage_or_confront';

export interface RetaliationRecord {
  id: string;
  day: number;
  offenderId: string;
  victimId: string;
  kind: BetrayalKind;
  severity: number; // 1..100
  opinionDelta: number;
  action: RetaliationAction;
  kinRalliedIds: string[];
  active: boolean;
  summary: string;
}

export type TributeMemoryKind =
  | 'tribute_paid'
  | 'tribute_refused'
  | 'tribute_extorted'
  | 'gift_sent'
  | 'betrayal_raid'
  | 'aid_honored';

export interface FactionTributeMemory {
  id: string;
  day: number;
  factionId: FactionId;
  leaderName: string;
  regionId: string;
  kind: TributeMemoryKind;
  silverAmount: number;
  goodsSummary: string;
  reputationDelta: number;
  note: string;
}

export interface FactionDispositionReport {
  factionId: FactionId;
  leaderName: string;
  regionId: string;
  stance: 'allied' | 'cordial' | 'wary' | 'extortionate' | 'hostile';
  effectiveGoodwill: number;
  tributePaidCount: number;
  tributeRefusedCount: number;
  betrayalCount: number;
  giftCount: number;
  nextTributeDemandMultiplier: number;
  tradePriceMultiplier: number;
  retaliationRiskPct: number;
  memorySummary: string;
  memories: FactionTributeMemory[];
}

// ----------------------------------------------------------------------------
// 3. HVAC / Infrastructure Promise Feasibility Validator (RF-076)
// ----------------------------------------------------------------------------

export type HvacApplianceKind = 'heater' | 'cooler';
export type WeatherUrgencyLevel =
  | 'critical'
  | 'high'
  | 'moderate'
  | 'low'
  | 'counterproductive';

export interface HvacPromiseInput {
  kind: HvacApplianceKind;
  proposerId: string;
  ownerId?: string;
  backupWorkerId?: string;
  beneficiaryId?: string;
  requireBackupWorker?: boolean;
  roomTile?: { x: number; y: number };
  allowLowUrgency?: boolean;
}

export interface HvacPromiseAssessment {
  id: string;
  day: number;
  kind: HvacApplianceKind;
  feasible: boolean;
  recommendedAction: 'accept_promise' | 'defer_missing_prereqs' | 'reject_infeasible';
  blockers: string[];
  warnings: string[];
  powerReport: {
    electricityUnlocked: boolean;
    solarFlareActive: boolean;
    currentDemandW: number;
    queuedBlueprintLoadW: number;
    addedLoadW: number;
    projectedDemandW: number;
    solarCapacityW: number;
    batteryDischargeW: number;
    batteryMaxWh: number;
    storedWh: number;
    currentHeadroomW: number;
    projectedHeadroomW: number;
    overnightWhRequired: number;
    daytimeSolarWhRequired: number;
    daytimeSolarWhAvailable: number;
    powerSufficient: boolean;
  };
  materialReport: {
    steelNeeded: number;
    steelAvailable: number;
    steelShortfall: number;
    materialsSufficient: boolean;
  };
  weatherReport: {
    ambientTempC: number;
    weatherType: GameState['weather']['type'];
    season: NonNullable<GameState['season']>;
    biome: GameState['biome'];
    urgency: WeatherUrgencyLevel;
    weatherSummary: string;
  };
  workerReport: {
    primaryWorkerId?: string;
    primaryWorkerName?: string;
    backupWorkerId?: string;
    backupWorkerName?: string;
    availableBuilderCount: number;
    backupSatisfied: boolean;
  };
}

// ----------------------------------------------------------------------------
// 4. Citizen-Run Tavern & Private Enterprise (RF-079)
// ----------------------------------------------------------------------------

export type EnterpriseKind = 'tavern' | 'workshop_shop' | 'herbal_stall';
export type EnterpriseGoodKind =
  | 'spiced_brew'
  | 'hearth_supper'
  | 'crafted_tool'
  | 'herbal_tonic';

export type EnterpriseIngredientKey = 'wood' | 'raw_food' | 'steel' | 'medicine';

export interface ColonyReserveFloor {
  wood: number;
  raw_food: number;
  meal: number;
  steel: number;
  medicine: number;
}

export interface PrivateEnterprise {
  id: string;
  name: string;
  kind: EnterpriseKind;
  venueType?: 'tavern_bar' | 'hearth_cafe';
  proprietorId: string;
  proprietorName: string;
  roomId?: number;
  location: { x: number; y: number };
  active: boolean;
  toolsDurability: number; // 0..100
  privateSilver: number;
  totalRevenueSilver: number;
  totalServings: number;
  stock: Partial<Record<EnterpriseGoodKind, number>>;
  ingredients: Record<EnterpriseIngredientKey, number>;
  openedDay: number;
  lastOperatedDay: number;
  reputation: number; // 0..100
}

export interface PatronageDebt {
  id: string;
  enterpriseId: string;
  creditorId: string;
  debtorId: string;
  amountSilver: number;
  createdDay: number;
  dueDay: number;
  status: 'open' | 'settled' | 'forgiven' | 'defaulted';
  settledDay?: number;
  reason: string;
}

export interface EnterpriseTransaction {
  id: string;
  enterpriseId: string;
  day: number;
  kind:
    | 'wholesale_restock'
    | 'restock_blocked_reserve'
    | 'brew_or_craft'
    | 'cash_sale'
    | 'tab_sale'
    | 'debt_settled'
    | 'debt_forgiven'
    | 'debt_defaulted'
    | 'tool_repair';
  actorId: string;
  otherId?: string;
  good?: EnterpriseGoodKind;
  quantity?: number;
  silverAmount: number;
  note: string;
}

// ----------------------------------------------------------------------------
// 5. Apprenticeship & Knowledge Loss (RF-082) + Calendar Life-Stages (RF-083)
// ----------------------------------------------------------------------------

export interface ApprenticeshipBond {
  id: string;
  mentorId: string;
  apprenticeId: string;
  skill: SkillKey;
  startedDay: number;
  lessonsCompleted: number;
  xpAccumulated: number;
  status: 'active' | 'graduated' | 'disrupted_mentor_lost' | 'ended';
  graduatedDay?: number;
  disruptedDay?: number;
}

export interface InstitutionalSkillState {
  skill: SkillKey;
  peakKnownLevel: number;
  activeSpecialistIds: string[];
  knowledgeLost: boolean;
  lostOnDay?: number;
  lostMasterName?: string;
  relearnedOnDay?: number;
  relearnProgress: number; // 0..100
  craftResearchSpeedMultiplier: number; // 0.62 when lost, 1.0 normal, up to 1.12 with mastery/apprenticeship
}

export type CivicLifeStage = 'child' | 'youth' | 'adult' | 'elder';

export type LifeStageActionKind =
  | 'light_work'
  | 'heavy_work'
  | 'combat_draft'
  | 'romance'
  | 'civic_office'
  | 'apprentice_study';

export interface LifeStageBoundaries {
  stage: CivicLifeStage;
  ageYears: number;
  canWorkLightChores: boolean;
  canWorkHeavyLabor: boolean;
  canCombatDraft: boolean;
  canRomanceOrMarry: boolean;
  canHoldCivicOffice: boolean;
  canApprenticeStudy: boolean;
  workSpeedMultiplier: number;
  teachingMultiplier: number;
}

export interface CalendarLifeStageRecord {
  pawnId: string;
  ageYears: number;
  stage: CivicLifeStage;
  lastSyncedDay: number;
  comingOfAgeDay?: number;
  elderDay?: number;
}

export interface LifeStageTransitionEvent {
  id: string;
  day: number;
  pawnId: string;
  pawnName: string;
  fromStage: CivicLifeStage;
  toStage: CivicLifeStage;
  ageYears: number;
  summary: string;
}

export interface LifeStageActionValidation {
  allowed: boolean;
  stage: CivicLifeStage;
  ageYears: number;
  reason: string;
}

// ----------------------------------------------------------------------------
// 5C. Scheduled Frontier Festivals & Organic Private Enterprise Life (Wave 13)
// ----------------------------------------------------------------------------

export type ColonyFestivalKind =
  | 'harvest_feast'
  | 'victory_toast'
  | 'winter_hearth'
  | 'founding_day';

export const FESTIVAL_COOLDOWN_DAYS = 5;

export interface ColonyFestivalRecord {
  id: string;
  day: number;
  kind: ColonyFestivalKind;
  title: string;
  mealsSpent: number;
  participantIds: string[];
  contactsRecorded: number;
  stressReducedTotal: number;
  moodBonusApplied: number;
  edictsApplied: ColonyEdictId[];
}

export interface ColonyFestivalEligibility {
  allowed: boolean;
  reason: string;
  mealCost: number;
  requiredMealReserve: number;
  availableMeals: number;
  cooldownRemainingDays: number;
  emergencyBlockers: string[];
  participantCount: number;
}

export interface TriggerColonyFestivalResult {
  ok: boolean;
  reason: string;
  eligibility: ColonyFestivalEligibility;
  festival?: ColonyFestivalRecord;
}

export interface OrganicEnterpriseStepResult {
  skipped: boolean;
  reason: string;
  openedEnterprises: PrivateEnterprise[];
  restockedCount: number;
  craftedUnits: number;
  patronsServed: number;
  silverTransferred: number;
  festivalTriggered?: ColonyFestivalRecord;
}

// ----------------------------------------------------------------------------
// 5D. Public Hearth Assemblies & Rumor/Debt Dispute Hearings (Wave 19)
// ----------------------------------------------------------------------------

export type PublicHearingRuling =
  | 'forgive_and_reconcile'
  | 'fine_and_restitution'
  | 'public_censure';

export type PublicHearingDisputeKind = 'debt_dispute' | 'rumor_dispute' | 'camp_tension';

export const PUBLIC_HEARING_COOLDOWN_DAYS = 4;
export const MAX_HEARING_HISTORY = 6;
export const DEFAULT_CIVIC_AUTHORITY = 60;

export interface PublicHearingCase {
  disputeKind: PublicHearingDisputeKind;
  subjectPawnId: string;
  subjectName: string;
  counterpartyPawnId?: string;
  counterpartyName?: string;
  venueLabel: string;
  headline: string;
  detail: string;
  suggestedFineSilver: number;
  sourceDebtId?: string;
  sourceClaimId?: string;
  sourceDisputeId?: string;
  sourceRetaliationId?: string;
}

export interface PublicHearingRecord {
  id: string;
  day: number;
  ruling: PublicHearingRuling;
  disputeKind: PublicHearingDisputeKind;
  subjectPawnId: string;
  subjectName: string;
  counterpartyPawnId?: string;
  counterpartyName?: string;
  venueLabel: string;
  silverTransferred: number;
  civicAuthorityDelta: number;
  civicAuthorityAfter: number;
  opinionDelta: number;
  stressDelta: number;
  witnessCount: number;
  narrative: string;
}

export interface ConvenePublicHearingResult {
  ok: boolean;
  reason: string;
  cooldownRemainingDays: number;
  hearing?: PublicHearingRecord;
  civicAuthority: number;
}

export interface CulturalTraditionsAndHearingsStepResult {
  skipped: boolean;
  reason: string;
  activeTraditions: ColonyTraditionId[];
  readyTraditions: ColonyTraditionId[];
  newlyUnlockedTraditions: ColonyTraditionId[];
  hearingOpportunity: PublicHearingCase | null;
  hearingReady: boolean;
  cooldownRemainingDays: number;
  announcementsEmitted: number;
}

export interface ColonyTraditionSummaryItem {
  id: ColonyTraditionId;
  label: string;
  motto: string;
  adopted: boolean;
  unlocked: boolean;
  canAdopt: boolean;
  statusLabel: string;
  unlockRequirement: string;
  unlockDetail: string;
  upside: string;
  tradeoff: string;
}

export interface CultureAndHearingsSummary {
  day: number;
  activeTraditions: ColonyTraditionId[];
  activeTraditionLabels: string[];
  maxTraditions: number;
  traditionSlotsRemaining: number;
  readyToAdoptCount: number;
  traditions: ColonyTraditionSummaryItem[];
  modifiers: ColonyTraditionModifiers;
  civicAuthority: number;
  effectiveCivicAuthority: number;
  hearingReady: boolean;
  hearingCooldownRemainingDays: number;
  pendingHearing: {
    disputeKind: PublicHearingDisputeKind;
    disputeLabel: string;
    subjectPawnId: string;
    subjectName: string;
    counterpartyPawnId?: string;
    counterpartyName?: string;
    venueLabel: string;
    headline: string;
    detail: string;
    suggestedFineSilver: number;
  } | null;
  recentHearings: Array<{
    day: number;
    ruling: PublicHearingRuling;
    rulingLabel: string;
    subjectName: string;
    counterpartyName?: string;
    venueLabel: string;
    silverTransferred: number;
    civicAuthorityDelta: number;
    narrative: string;
  }>;
  briefing: string;
}

// ----------------------------------------------------------------------------
// Persistent Root State & Serialization
// ----------------------------------------------------------------------------

export interface CivicPolitics16State {
  version: 1;
  serial: number;
  commitments: DelegatedCommitment[];
  recoveryNotices: CommitmentRecoveryNotice[];
  griefRecords: KinshipGriefRecord[];
  politicalVotes: PoliticalVoteRecord[];
  aidDecisions: VoluntaryAidRecord[];
  retaliationEvents: RetaliationRecord[];
  tributeMemories: FactionTributeMemory[];
  hvacAssessments: HvacPromiseAssessment[];
  enterprises: PrivateEnterprise[];
  patronWallets: Record<string, number>;
  patronageDebts: PatronageDebt[];
  enterpriseLedger: EnterpriseTransaction[];
  apprenticeships: ApprenticeshipBond[];
  knowledgeLedger: Record<SkillKey, InstitutionalSkillState>;
  lifeStageRecords: Record<string, CalendarLifeStageRecord>;
  lifeStageTransitions: LifeStageTransitionEvent[];
  lastOrganicEnterpriseDay?: number;
  lastFestivalDay?: number;
  lastVictoryToastRaidersDefeated?: number;
  festivalHistory?: ColonyFestivalRecord[];
  civicAuthority?: number;
  lastHearingDay?: number;
  hearingHistory?: PublicHearingRecord[];
  lastCultureStepDay?: number;
  readyTraditionNotified?: ColonyTraditionId[];
  pendingHearingNoticeDay?: number;
}

type GameStateWithCivicPolitics16 = GameState & {
  civicPolitics16?: CivicPolitics16State;
};

function createEmptyKnowledgeLedger(): Record<SkillKey, InstitutionalSkillState> {
  const ledger = {} as Record<SkillKey, InstitutionalSkillState>;
  for (const skill of SKILL_KEYS) {
    ledger[skill] = {
      skill,
      peakKnownLevel: 0,
      activeSpecialistIds: [],
      knowledgeLost: false,
      relearnProgress: 0,
      craftResearchSpeedMultiplier: 1.0,
    };
  }
  return ledger;
}

export function createCivicPolitics16State(): CivicPolitics16State {
  return {
    version: 1,
    serial: 0,
    commitments: [],
    recoveryNotices: [],
    griefRecords: [],
    politicalVotes: [],
    aidDecisions: [],
    retaliationEvents: [],
    tributeMemories: [],
    hvacAssessments: [],
    enterprises: [],
    patronWallets: {},
    patronageDebts: [],
    enterpriseLedger: [],
    apprenticeships: [],
    knowledgeLedger: createEmptyKnowledgeLedger(),
    lifeStageRecords: {},
    lifeStageTransitions: [],
    festivalHistory: [],
  };
}

function isValidCivicPolitics16State(candidate: unknown): candidate is CivicPolitics16State {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return false;
  const c = candidate as Partial<CivicPolitics16State>;
  return (
    c.version === 1 &&
    typeof c.serial === 'number' &&
    Number.isSafeInteger(c.serial) &&
    c.serial >= 0 &&
    Array.isArray(c.commitments) &&
    Array.isArray(c.recoveryNotices) &&
    Array.isArray(c.griefRecords) &&
    Array.isArray(c.politicalVotes) &&
    Array.isArray(c.aidDecisions) &&
    Array.isArray(c.retaliationEvents) &&
    Array.isArray(c.tributeMemories) &&
    Array.isArray(c.hvacAssessments) &&
    Array.isArray(c.enterprises) &&
    !!c.patronWallets &&
    typeof c.patronWallets === 'object' &&
    !Array.isArray(c.patronWallets) &&
    Array.isArray(c.patronageDebts) &&
    Array.isArray(c.enterpriseLedger) &&
    Array.isArray(c.apprenticeships) &&
    !!c.knowledgeLedger &&
    typeof c.knowledgeLedger === 'object' &&
    !Array.isArray(c.knowledgeLedger) &&
    !!c.lifeStageRecords &&
    typeof c.lifeStageRecords === 'object' &&
    !Array.isArray(c.lifeStageRecords) &&
    Array.isArray(c.lifeStageTransitions)
  );
}

export function getCivicPolitics16State(state: GameState): CivicPolitics16State {
  const holder = state as GameStateWithCivicPolitics16;
  if (isValidCivicPolitics16State(holder.civicPolitics16)) {
    return holder.civicPolitics16;
  }
  const created = createCivicPolitics16State();
  holder.civicPolitics16 = created;
  return created;
}

function nextId(store: CivicPolitics16State, prefix: string): string {
  store.serial += 1;
  return `${prefix}_${store.serial}`;
}

function findPawn(state: GameState, id?: string): Pawn | undefined {
  return id ? state.pawns.find((p) => p.id === id) : undefined;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function wholeNonNeg(val: unknown): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : 0;
  return Math.max(0, n);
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

function isKinLink(state: GameState, a: Pawn, b: Pawn): boolean {
  if (a.id === b.id) return false;
  if (a.familyIds?.includes(b.id) || b.familyIds?.includes(a.id)) return true;
  const edge = getRelation(state, a.id, b.id);
  return edge.status === 'spouse';
}

function isParentChildLink(state: GameState, a: Pawn, b: Pawn): boolean {
  const children = state.campLife?.familyLedger?.children;
  if (Array.isArray(children)) {
    for (const c of children) {
      if (
        (c.childId === a.id && c.parentIds.includes(b.id)) ||
        (c.childId === b.id && c.parentIds.includes(a.id))
      ) {
        return true;
      }
    }
  }
  const ageGap = Math.abs((a.age ?? 25) - (b.age ?? 25));
  return Boolean((a.familyIds?.includes(b.id) || b.familyIds?.includes(a.id)) && ageGap >= 15);
}

function hasRescuerLink(rescuer: Pawn, beneficiary: Pawn): boolean {
  if (beneficiary.owedLifeTo === rescuer.id) return true;
  return Boolean(
    rescuer.memories?.some((m) => m.kind === 'saved_life' && m.otherId === beneficiary.id)
  );
}

function hasBeneficiaryLink(beneficiary: Pawn, rescuer: Pawn): boolean {
  if (beneficiary.owedLifeTo === rescuer.id) return true;
  return Boolean(
    beneficiary.memories?.some(
      (m) => (m.kind === 'owed_life' || m.kind === 'reciprocity') && m.otherId === rescuer.id
    )
  );
}

const COMMITMENT_RESOURCES: readonly CommitmentResource[] = [
  'wood',
  'steel',
  'stone',
  'raw_food',
  'meal',
  'medicine',
  'silver',
] as const;

function sanitizeResourceMap(
  input?: Partial<Record<CommitmentResource, number>>
): Partial<Record<CommitmentResource, number>> {
  const out: Partial<Record<CommitmentResource, number>> = {};
  if (!input) return out;
  for (const key of COMMITMENT_RESOURCES) {
    const val = wholeNonNeg(input[key]);
    if (val > 0) out[key] = val;
  }
  return out;
}

function formatResourceSummary(map: Partial<Record<CommitmentResource, number>>): string {
  const parts: string[] = [];
  for (const key of COMMITMENT_RESOURCES) {
    const qty = map[key] ?? 0;
    if (qty > 0) parts.push(`${qty} ${key}`);
  }
  return parts.length > 0 ? parts.join(', ') : 'no materials';
}

// ============================================================================
// 1. Delegated Commitment Lifecycle (RF-010, RF-031, RF-075)
// ============================================================================

export function checkOwnerCapability(
  state: GameState,
  pawnId: string
): { capable: boolean; state: CommitmentOwnerState; detail: string } {
  const pawn = findPawn(state, pawnId);
  if (!pawn || pawn.faction !== 'colony') {
    return { capable: false, state: 'missing', detail: 'Colonist is no longer in the colony.' };
  }
  if (pawn.dead) {
    return { capable: false, state: 'dead', detail: `${pawn.name} died.` };
  }
  if (!isAtCamp(pawn) || Boolean(pawn.awayOnExpeditionId)) {
    return {
      capable: false,
      state: 'away',
      detail: `${pawn.name} left camp or is away on expedition.`,
    };
  }
  if (
    pawn.downed ||
    pawn.bleeding > 0.25 ||
    Boolean(pawn.mentalBreakType) ||
    pawn.mentalBreakUntil > state.gameTime ||
    pawn.hp < pawn.maxHp * 0.35 ||
    pawn.rest < 12
  ) {
    return {
      capable: false,
      state: 'incapacitated',
      detail: `${pawn.name} is incapacitated or severely exhausted.`,
    };
  }
  const life = getLifeStageBoundaries(pawn);
  if (!life.canWorkLightChores) {
    return {
      capable: false,
      state: 'incapacitated',
      detail: `${pawn.name} is too young to hold a delegated work commitment.`,
    };
  }
  return { capable: true, state: 'capable', detail: `${pawn.name} is able to work.` };
}

export function isBackupWorkerWilling(
  state: GameState,
  backupId: string,
  commitment: Pick<DelegatedCommitment, 'ownerId' | 'proposerId' | 'beneficiaryId' | 'kind'>
): { willing: boolean; reason: string } {
  if (!backupId || backupId === commitment.ownerId) {
    return { willing: false, reason: 'Backup must be a distinct colonist.' };
  }
  const cap = checkOwnerCapability(state, backupId);
  if (!cap.capable) {
    return { willing: false, reason: cap.detail };
  }
  const backup = findPawn(state, backupId)!;
  const stage = getLifeStageBoundaries(backup);
  if (
    (commitment.kind === 'build_hvac' ||
      commitment.kind === 'build_shelter' ||
      commitment.kind === 'civic_project') &&
    !stage.canWorkHeavyLabor
  ) {
    return {
      willing: false,
      reason: `${backup.name} (${stage.stage}) cannot assume heavy infrastructure commitments.`,
    };
  }
  if (backup.drafted) {
    return { willing: false, reason: `${backup.name} is drafted for combat duty.` };
  }
  if (backup.rest < 25 || backup.mood < 30) {
    return {
      willing: false,
      reason: `${backup.name} is too fatigued or stressed to take over the commitment.`,
    };
  }
  const proposerEdge = getRelation(state, backup.id, commitment.proposerId);
  if (proposerEdge.status === 'rival' || proposerEdge.opinion <= -20) {
    return {
      willing: false,
      reason: `${backup.name} refuses to cover a commitment proposed by rival ${
        findPawn(state, commitment.proposerId)?.name ?? commitment.proposerId
      }.`,
    };
  }
  if (commitment.beneficiaryId && commitment.beneficiaryId !== backup.id) {
    const benEdge = getRelation(state, backup.id, commitment.beneficiaryId);
    if (benEdge.status === 'rival' || benEdge.opinion <= -20) {
      return {
        willing: false,
        reason: `${backup.name} refuses to work on behalf of rival beneficiary ${
          findPawn(state, commitment.beneficiaryId)?.name ?? commitment.beneficiaryId
        }.`,
      };
    }
  }
  // Check active betrayal by proposer or beneficiary against backup
  const store = getCivicPolitics16State(state);
  const betrayedByProposer = store.retaliationEvents.some(
    (r) => r.active && r.victimId === backup.id && r.offenderId === commitment.proposerId
  );
  if (betrayedByProposer) {
    return {
      willing: false,
      reason: `${backup.name} withholds backup support after a recent betrayal.`,
    };
  }
  return { willing: true, reason: `${backup.name} is capable and willing to take over.` };
}

export function createDelegatedCommitment(
  state: GameState,
  input: CreateDelegatedCommitmentInput
): CreateDelegatedCommitmentResult {
  const proposer = findPawn(state, input.proposerId);
  if (!proposer || proposer.faction !== 'colony' || proposer.dead) {
    return { ok: false, reason: 'Proposer must be a living colony member.' };
  }
  const ownerCap = checkOwnerCapability(state, input.ownerId);
  if (!ownerCap.capable) {
    return { ok: false, reason: `Owner unavailable: ${ownerCap.detail}` };
  }
  const owner = findPawn(state, input.ownerId)!;
  const ownerStage = getLifeStageBoundaries(owner);
  if (
    (input.kind === 'build_hvac' ||
      input.kind === 'build_shelter' ||
      input.kind === 'civic_project') &&
    !ownerStage.canWorkHeavyLabor
  ) {
    return {
      ok: false,
      reason: `${owner.name} (${ownerStage.stage}) is not eligible for heavy delegated labor.`,
    };
  }
  if (!input.subTasks.length) {
    return { ok: false, reason: 'A delegated commitment must include at least one concrete sub-task.' };
  }

  const bounds = sanitizeResourceMap(input.resourceBounds);
  const reserveReq = sanitizeResourceMap(input.reserveNow ?? bounds);

  for (const key of COMMITMENT_RESOURCES) {
    const req = reserveReq[key] ?? 0;
    const bound = bounds[key] ?? 0;
    if (req > bound) {
      return {
        ok: false,
        reason: `Requested reservation of ${req} ${key} exceeds commitment bound (${bound} ${key}).`,
      };
    }
    if (req > (state.resources[key] ?? 0)) {
      return {
        ok: false,
        reason: `Insufficient colony ${key}: need ${req}, have ${Math.floor(state.resources[key] ?? 0)}.`,
      };
    }
  }

  // Escrow reserved materials from colony stockpile
  for (const key of COMMITMENT_RESOURCES) {
    const req = reserveReq[key] ?? 0;
    if (req > 0) {
      state.resources[key] -= req;
    }
  }

  const store = getCivicPolitics16State(state);
  const id = nextId(store, 'commit');
  const subTasks: CommitmentSubTask[] = input.subTasks.map((st, idx) => ({
    id: `${id}_sub_${idx + 1}`,
    label: st.label,
    status: idx === 0 ? 'in_progress' : 'pending',
    assignedToId: owner.id,
    workRequired: Math.max(1, Math.round(st.workRequired)),
    workDone: 0,
  }));

  const commitment: DelegatedCommitment = {
    id,
    title: input.title,
    kind: input.kind,
    proposerId: proposer.id,
    ownerId: owner.id,
    originalOwnerId: owner.id,
    backupWorkerId: input.backupWorkerId,
    beneficiaryId: input.beneficiaryId,
    resourceBounds: bounds,
    reservedResources: { ...reserveReq },
    spentResources: {},
    subTasks,
    status: 'active',
    createdDay: state.day,
    createdAt: state.gameTime,
    deadlineDay: state.day + Math.max(1, Math.round(input.deadlineDays ?? 3)),
    handoffHistory: [],
  };

  store.commitments.push(commitment);
  emitLiving(state, {
    kind: 'decision',
    action: 'delegatedCommitment',
    plan: id,
    actor: owner.id,
    other: proposer.id,
    x: owner.x,
    y: owner.y,
    text: `${owner.name} accepted "${input.title}" proposed by ${proposer.name} (${formatResourceSummary(
      reserveReq
    )} reserved).`,
    knownBy: [owner.id, proposer.id, ...(input.beneficiaryId ? [input.beneficiaryId] : [])],
  });

  return { ok: true, commitment };
}

export function advanceCommitmentSubTask(
  state: GameState,
  commitmentId: string,
  subTaskId: string,
  workDelta: number,
  spendMaterials?: Partial<Record<CommitmentResource, number>>
): { ok: boolean; completedCommitment: boolean; commitment?: DelegatedCommitment; reason?: string } {
  const store = getCivicPolitics16State(state);
  const commitment = store.commitments.find((c) => c.id === commitmentId);
  if (!commitment) return { ok: false, completedCommitment: false, reason: 'Commitment not found.' };
  if (commitment.status !== 'active' && commitment.status !== 'handed_off') {
    return {
      ok: false,
      completedCommitment: false,
      commitment,
      reason: `Commitment is already ${commitment.status}.`,
    };
  }

  const ownerCap = checkOwnerCapability(state, commitment.ownerId);
  if (!ownerCap.capable) {
    return {
      ok: false,
      completedCommitment: false,
      commitment,
      reason: `Owner cannot advance sub-task: ${ownerCap.detail}`,
    };
  }

  const subTask = commitment.subTasks.find((t) => t.id === subTaskId);
  if (!subTask || subTask.status === 'completed' || subTask.status === 'cancelled') {
    return {
      ok: false,
      completedCommitment: false,
      commitment,
      reason: 'Sub-task is missing or already closed.',
    };
  }

  const spend = sanitizeResourceMap(spendMaterials);
  for (const key of COMMITMENT_RESOURCES) {
    const qty = spend[key] ?? 0;
    if (qty <= 0) continue;
    const reserved = commitment.reservedResources[key] ?? 0;
    const spentSoFar = commitment.spentResources[key] ?? 0;
    const bound = commitment.resourceBounds[key] ?? 0;
    if (qty > reserved) {
      return {
        ok: false,
        completedCommitment: false,
        commitment,
        reason: `Cannot spend ${qty} ${key}: only ${reserved} reserved in commitment escrow.`,
      };
    }
    if (spentSoFar + qty > bound) {
      return {
        ok: false,
        completedCommitment: false,
        commitment,
        reason: `Spending ${qty} ${key} would exceed resource bound (${bound}).`,
      };
    }
  }

  for (const key of COMMITMENT_RESOURCES) {
    const qty = spend[key] ?? 0;
    if (qty > 0) {
      commitment.reservedResources[key] = (commitment.reservedResources[key] ?? 0) - qty;
      commitment.spentResources[key] = (commitment.spentResources[key] ?? 0) + qty;
    }
  }

  subTask.status = 'in_progress';
  subTask.assignedToId = commitment.ownerId;
  subTask.workDone = Math.min(subTask.workRequired, subTask.workDone + Math.max(0, workDelta));
  if (subTask.workDone >= subTask.workRequired) {
    subTask.status = 'completed';
    subTask.completedDay = state.day;
    const nextPending = commitment.subTasks.find((t) => t.status === 'pending');
    if (nextPending) {
      nextPending.status = 'in_progress';
      nextPending.assignedToId = commitment.ownerId;
    }
  }

  const allDone = commitment.subTasks.every((t) => t.status === 'completed');
  if (allDone) {
    commitment.status = 'completed';
    commitment.completedDay = state.day;
    // Refund any leftover unspent escrow back to colony stockpile
    const leftover: Partial<Record<CommitmentResource, number>> = {};
    for (const key of COMMITMENT_RESOURCES) {
      const rem = commitment.reservedResources[key] ?? 0;
      if (rem > 0) {
        state.resources[key] += rem;
        leftover[key] = rem;
        commitment.reservedResources[key] = 0;
      }
    }
    if (Object.keys(leftover).length > 0) {
      commitment.refundedResources = leftover;
    }

    const owner = findPawn(state, commitment.ownerId);
    const proposer = findPawn(state, commitment.proposerId);
    const beneficiary = findPawn(state, commitment.beneficiaryId);
    if (owner && proposer && owner.id !== proposer.id) {
      adjustRelation(state, proposer.id, owner.id, 8, true);
      addPawnMemory(state, proposer, {
        kind: 'kept_promise',
        eventId: commitment.id,
        otherId: owner.id,
        otherName: owner.name,
        moodDelta: 5,
        opinionDelta: 0,
        summary: `${owner.name} completed delegated commitment "${commitment.title}".`,
      });
    }
    if (owner && beneficiary && owner.id !== beneficiary.id) {
      adjustRelation(state, beneficiary.id, owner.id, 7, true);
    }
  }

  return { ok: true, completedCommitment: allDone, commitment };
}

export function reconcileDelegatedCommitment(
  state: GameState,
  commitmentId: string,
  fallbackCandidateIds: string[] = []
): ReconcileCommitmentResult {
  const store = getCivicPolitics16State(state);
  const commitment = store.commitments.find((c) => c.id === commitmentId);
  if (!commitment) {
    return { action: 'not_found', reason: 'Commitment not found.' };
  }
  if (commitment.status === 'completed' || commitment.status === 'cancelled_refunded') {
    return {
      action: 'already_closed',
      commitment,
      reason: `Commitment already ${commitment.status}.`,
    };
  }

  const ownerCap = checkOwnerCapability(state, commitment.ownerId);
  if (ownerCap.capable) {
    return {
      action: 'unchanged',
      ownerState: 'capable',
      commitment,
      reason: ownerCap.detail,
    };
  }

  const previousOwnerId = commitment.ownerId;
  const previousOwnerName = findPawn(state, previousOwnerId)?.name ?? previousOwnerId;
  const proposer = findPawn(state, commitment.proposerId);
  const beneficiary = findPawn(state, commitment.beneficiaryId);

  const candidateIds: string[] = [];
  if (commitment.backupWorkerId) candidateIds.push(commitment.backupWorkerId);
  for (const cid of fallbackCandidateIds) {
    if (!candidateIds.includes(cid)) candidateIds.push(cid);
  }

  let rejectionNotes: string[] = [];
  for (const candId of candidateIds) {
    const check = isBackupWorkerWilling(state, candId, commitment);
    if (check.willing) {
      const backup = findPawn(state, candId)!;
      commitment.ownerId = backup.id;
      if (commitment.backupWorkerId === backup.id) {
        commitment.backupWorkerId = undefined;
      }
      commitment.status = 'handed_off';
      for (const st of commitment.subTasks) {
        if (st.status === 'pending' || st.status === 'in_progress') {
          st.assignedToId = backup.id;
        }
      }
      const opinionShift = 6;
      commitment.handoffHistory.push({
        day: state.day,
        fromOwnerId: previousOwnerId,
        toOwnerId: backup.id,
        reason: ownerCap.detail,
        opinionShift,
      });

      const noticeId = nextId(store, 'notice');
      const notice: CommitmentRecoveryNotice = {
        id: noticeId,
        commitmentId: commitment.id,
        day: state.day,
        kind: 'handoff_succeeded',
        proposerId: commitment.proposerId,
        previousOwnerId,
        newOwnerId: backup.id,
        beneficiaryId: commitment.beneficiaryId,
        refundedResources: {},
        message: `${backup.name} stepped in to carry "${commitment.title}" after ${ownerCap.detail}`,
      };
      commitment.recoveryNoticeId = noticeId;
      store.recoveryNotices.push(notice);

      if (proposer && proposer.id !== backup.id) {
        adjustRelation(state, proposer.id, backup.id, opinionShift, true);
      }
      if (beneficiary && beneficiary.id !== backup.id) {
        adjustRelation(state, beneficiary.id, backup.id, 4, true);
      }
      setSpeechBubble(backup, '🤝', state.gameTime, 4.5, 'I will finish it.');
      emitLiving(state, {
        kind: 'effect',
        action: 'commitmentHandoff',
        plan: commitment.id,
        actor: backup.id,
        other: previousOwnerId,
        x: backup.x,
        y: backup.y,
        text: notice.message,
        knownBy: [backup.id, commitment.proposerId, ...(beneficiary ? [beneficiary.id] : [])],
      });
      announce(state, {
        category: 'house',
        actor: backup,
        other: proposer,
        title: `Commitment Handed Off: ${commitment.title}`,
        text: notice.message,
        plan: commitment.id,
      });

      return {
        action: 'handed_off',
        ownerState: ownerCap.state,
        commitment,
        notice,
        reason: notice.message,
      };
    } else {
      rejectionNotes.push(check.reason);
    }
  }

  // No willing backup available -> honest cancellation with full refund of unspent escrowed materials
  const refunded: Partial<Record<CommitmentResource, number>> = {};
  for (const key of COMMITMENT_RESOURCES) {
    const rem = commitment.reservedResources[key] ?? 0;
    if (rem > 0) {
      state.resources[key] += rem;
      refunded[key] = rem;
      commitment.reservedResources[key] = 0;
    }
  }

  for (const st of commitment.subTasks) {
    if (st.status === 'pending' || st.status === 'in_progress') {
      st.status = 'cancelled';
    }
  }

  const backupSummary =
    rejectionNotes.length > 0 ? ` Backup unavailable: ${rejectionNotes[0]}` : ' No backup worker was assigned.';
  const cancelReason = `${ownerCap.detail}${backupSummary}`;
  commitment.status = 'cancelled_refunded';
  commitment.cancellationReason = cancelReason;
  commitment.refundedResources = refunded;

  const noticeId = nextId(store, 'notice');
  const notice: CommitmentRecoveryNotice = {
    id: noticeId,
    commitmentId: commitment.id,
    day: state.day,
    kind: 'cancelled_with_refund',
    proposerId: commitment.proposerId,
    previousOwnerId,
    beneficiaryId: commitment.beneficiaryId,
    refundedResources: refunded,
    message: `Cancelled "${commitment.title}" (${previousOwnerName}: ${ownerCap.state}). Released ${formatResourceSummary(
      refunded
    )} back to colony stores.${backupSummary}`,
  };
  commitment.recoveryNoticeId = noticeId;
  store.recoveryNotices.push(notice);

  if (proposer && !proposer.dead) {
    upsertThought(
      proposer,
      `commit_cancel_${commitment.id}`,
      `Plan "${commitment.title}" cancelled (materials recovered)`,
      ownerCap.state === 'dead' ? -3 : -4,
      SECONDS_PER_DAY,
      state.gameTime
    );
    emitLiving(state, {
      kind: 'effect',
      action: 'commitmentCancelled',
      plan: commitment.id,
      actor: proposer.id,
      other: previousOwnerId,
      x: proposer.x,
      y: proposer.y,
      text: notice.message,
      knownBy: [proposer.id, ...(beneficiary ? [beneficiary.id] : [])],
    });
    announce(state, {
      category: 'house',
      actor: proposer,
      other: beneficiary,
      title: `Commitment Cancelled & Refunded: ${commitment.title}`,
      text: notice.message,
      plan: commitment.id,
    });
  }

  return {
    action: 'cancelled_refunded',
    ownerState: ownerCap.state,
    commitment,
    notice,
    reason: notice.message,
  };
}

export function reconcileAllDelegatedCommitments(state: GameState): ReconcileCommitmentResult[] {
  const store = getCivicPolitics16State(state);
  const results: ReconcileCommitmentResult[] = [];
  for (const c of store.commitments) {
    if (c.status === 'active' || c.status === 'handed_off') {
      results.push(reconcileDelegatedCommitment(state, c.id));
    }
  }
  return results;
}

// ============================================================================
// 2. Kinship-Scaled Grief & Relationship-Driven Politics (RF-030, RF-033, RF-034)
// ============================================================================

export function applyKinshipScaledGrief(
  state: GameState,
  deceasedId: string,
  options?: { eyewitnessIds?: string[]; causeOfDeath?: string; eventId?: string }
): KinshipGriefRecord | null {
  const deceased = findPawn(state, deceasedId);
  if (!deceased) return null;

  const store = getCivicPolitics16State(state);
  const eventId = options?.eventId ?? nextId(store, 'death');
  const causeOfDeath = options?.causeOfDeath ?? 'fatal injuries';
  const explicitEyewitnesses = new Set(options?.eyewitnessIds ?? []);

  const entries: KinshipGriefEntry[] = [];
  const living = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && p.id !== deceased.id
  );

  for (const survivor of living) {
    const edge = getRelation(state, survivor.id, deceased.id);
    const links: GriefLinkKind[] = [];

    if (edge.status === 'spouse') links.push('spouse');
    if (isParentChildLink(state, survivor, deceased)) links.push('parent_child');
    else if (isKinLink(state, survivor, deceased) && !links.includes('spouse')) links.push('kin');
    if (edge.status === 'lover') links.push('lover');
    if (hasBeneficiaryLink(survivor, deceased)) links.push('beneficiary');
    if (hasRescuerLink(survivor, deceased)) links.push('rescuer');
    if (edge.status === 'friend' || edge.opinion >= 35) links.push('close_friend');
    if ((edge.status === 'rival' || edge.opinion <= -32) && links.length === 0) {
      links.push('rival');
    }

    const dist = Math.hypot(survivor.x - deceased.x, survivor.y - deceased.y);
    const isEyewitness =
      explicitEyewitnesses.has(survivor.id) || (isAtCamp(survivor) && dist <= 7.5);
    if (isEyewitness) links.push('eyewitness');

    if (links.length === 0 || (links.length === 1 && links[0] === 'eyewitness')) {
      links.unshift('acquaintance');
    }

    const baseTable: Record<Exclude<GriefLinkKind, 'eyewitness'>, { mood: number; days: number }> = {
      spouse: { mood: -28, days: 5.0 },
      parent_child: { mood: -26, days: 5.0 },
      lover: { mood: -22, days: 4.0 },
      kin: { mood: -20, days: 4.0 },
      beneficiary: { mood: -18, days: 3.5 },
      rescuer: { mood: -15, days: 3.0 },
      close_friend: { mood: -12, days: 2.5 },
      acquaintance: { mood: -5, days: 1.0 },
      rival: { mood: edge.opinion <= -60 ? 0 : -2, days: 0.5 },
    };

    const nonEyeLinks = links.filter((l): l is Exclude<GriefLinkKind, 'eyewitness'> => l !== 'eyewitness');
    nonEyeLinks.sort((a, b) => baseTable[a].mood - baseTable[b].mood);
    const primary = nonEyeLinks[0] ?? 'acquaintance';
    let moodPenalty = baseTable[primary].mood;
    let durationDays = baseTable[primary].days;

    // Additional distinct personal bonds compound grief honestly (capped)
    const secondaryCount = nonEyeLinks.filter(
      (l, idx) => idx > 0 && l !== 'acquaintance' && l !== 'rival'
    ).length;
    if (secondaryCount > 0) {
      moodPenalty -= Math.min(8, secondaryCount * 4);
      durationDays += Math.min(1.5, secondaryCount * 0.5);
    }

    if (isEyewitness) {
      moodPenalty -= 6;
      durationDays += 0.5;
    }

    moodPenalty = clamp(Math.round(moodPenalty), -38, 0);
    const durationSec = Math.round(durationDays * SECONDS_PER_DAY);
    const workPenaltyPct =
      moodPenalty <= -24 ? 25 : moodPenalty <= -16 ? 16 : moodPenalty <= -10 ? 10 : moodPenalty <= -5 ? 4 : 0;

    const labelParts = links.map((l) => l.replace('_', ' '));
    const explanation = `${survivor.name} mourns ${deceased.name} (${labelParts.join(
      ' + '
    )}): mood ${moodPenalty}, ${durationDays.toFixed(1)}d.`;

    if (moodPenalty < 0) {
      upsertThought(
        survivor,
        `grief_${deceased.id}`,
        `Grieving ${deceased.name} (${primary.replace('_', ' ')})`,
        moodPenalty,
        durationSec,
        state.gameTime
      );
      survivor.mood = clamp(survivor.mood + Math.round(moodPenalty * 0.6), 0, 100);
    }

    addPawnMemory(state, survivor, {
      kind: isEyewitness ? 'witnessed_death' : 'grief',
      eventId,
      otherId: deceased.id,
      otherName: deceased.name,
      moodDelta: moodPenalty,
      opinionDelta: 0,
      durationSec,
      summary: explanation,
    });

    let mourningApplied = false;
    if (moodPenalty <= -14) {
      survivor.mourning = {
        otherId: deceased.id,
        until: state.gameTime + durationSec,
      };
      mourningApplied = true;
    }

    entries.push({
      survivorId: survivor.id,
      survivorName: survivor.name,
      deceasedId: deceased.id,
      deceasedName: deceased.name,
      links,
      isEyewitness,
      moodPenalty,
      durationSec,
      workPenaltyPct,
      mourningApplied,
      explanation,
    });
  }

  const record: KinshipGriefRecord = {
    id: nextId(store, 'grief'),
    day: state.day,
    deceasedId: deceased.id,
    deceasedName: deceased.name,
    causeOfDeath,
    entries,
  };
  store.griefRecords.push(record);
  return record;
}

export function evaluateRelationshipVote(
  state: GameState,
  input: {
    title: string;
    proposerId: string;
    candidates?: string[]; // If omitted, binary vote ['support', 'oppose'] on proposer's motion
    baseMeritByChoice?: Record<string, number>;
    voterIds?: string[];
  }
): PoliticalVoteRecord {
  const store = getCivicPolitics16State(state);
  const candidates =
    input.candidates && input.candidates.length >= 2 ? [...input.candidates] : ['support', 'oppose'];
  const isBinaryMotion = !input.candidates || input.candidates.length < 2;

  const eligibleVoters = state.pawns
    .filter((p) => {
      if (p.faction !== 'colony' || p.dead || !isAtCamp(p)) return false;
      if (input.voterIds && !input.voterIds.includes(p.id)) return false;
      const bounds = getLifeStageBoundaries(p);
      return bounds.canHoldCivicOffice;
    })
    .sort((a, b) => a.id.localeCompare(b.id));

  const ballots: PoliticalVoteBallot[] = [];
  const tallies: Record<string, number> = {};
  const meritOnlyTallies: Record<string, number> = {};
  for (const c of candidates) {
    tallies[c] = 0;
    meritOnlyTallies[c] = 0;
  }

  for (const voter of eligibleVoters) {
    if (isBinaryMotion) {
      const baseMerit = input.baseMeritByChoice?.support ?? 2;
      const opposeMerit = input.baseMeritByChoice?.oppose ?? 0;
      const edge =
        voter.id === input.proposerId
          ? { opinion: 40, status: 'friend' as const }
          : getRelation(state, voter.id, input.proposerId);
      const proposer = findPawn(state, input.proposerId);

      const relationshipSwing =
        voter.id === input.proposerId ? 25 : Math.round(edge.opinion * 0.45);
      let kinshipBonus = 0;
      if (proposer && voter.id !== proposer.id) {
        if (isKinLink(state, voter, proposer)) kinshipBonus += 16;
        if (hasBeneficiaryLink(voter, proposer)) kinshipBonus += 12;
        if (hasRescuerLink(voter, proposer)) kinshipBonus += 8;
      }

      const activeBetrayal = store.retaliationEvents.some(
        (r) => r.active && r.victimId === voter.id && r.offenderId === input.proposerId
      );
      const betrayalMemory = Boolean(
        voter.memories?.some((m) => m.kind === 'betrayal' && m.otherId === input.proposerId)
      );
      const betrayalPenalty = activeBetrayal ? -28 : betrayalMemory ? -16 : 0;

      const totalSupportScore = baseMerit + relationshipSwing + kinshipBonus + betrayalPenalty;
      const choice = totalSupportScore >= opposeMerit ? 'support' : 'oppose';
      const meritChoice = baseMerit >= opposeMerit ? 'support' : 'oppose';

      tallies[choice] = (tallies[choice] ?? 0) + 1;
      meritOnlyTallies[meritChoice] = (meritOnlyTallies[meritChoice] ?? 0) + 1;

      ballots.push({
        voterId: voter.id,
        voterName: voter.name,
        choice,
        baseMeritScore: baseMerit,
        relationshipSwing,
        kinshipBonus,
        betrayalPenalty,
        totalScore: totalSupportScore,
        reason:
          choice === 'support'
            ? `Backed motion (merit ${baseMerit}, relation ${relationshipSwing >= 0 ? '+' : ''}${relationshipSwing}, kin +${kinshipBonus}, betrayal ${betrayalPenalty}).`
            : `Opposed motion (merit ${baseMerit}, relation ${relationshipSwing >= 0 ? '+' : ''}${relationshipSwing}, kin +${kinshipBonus}, betrayal ${betrayalPenalty}).`,
      });
    } else {
      // Multi-candidate vote: candidates are pawn IDs
      let bestChoice = candidates[0];
      let bestScore = -Infinity;
      let bestBreakdown = { merit: 0, rel: 0, kin: 0, bet: 0 };

      let meritOnlyChoice = candidates[0];
      let meritOnlyBest = -Infinity;

      for (const candId of candidates) {
        const candPawn = findPawn(state, candId);
        const baseMerit =
          input.baseMeritByChoice?.[candId] ??
          (candPawn
            ? candPawn.skills.intellectual * 2 +
              candPawn.skills.construction +
              candPawn.skills.medical
            : 10);

        if (baseMerit > meritOnlyBest) {
          meritOnlyBest = baseMerit;
          meritOnlyChoice = candId;
        }

        const edge =
          voter.id === candId
            ? { opinion: 25, status: 'friend' as const }
            : getRelation(state, voter.id, candId);
        const relSwing = voter.id === candId ? 10 : Math.round(edge.opinion * 0.5);
        let kinBonus = 0;
        if (candPawn && voter.id !== candId) {
          if (isKinLink(state, voter, candPawn)) kinBonus += 18;
          if (hasBeneficiaryLink(voter, candPawn)) kinBonus += 14;
        }
        const activeBetrayal = store.retaliationEvents.some(
          (r) => r.active && r.victimId === voter.id && r.offenderId === candId
        );
        const betrayalMem = Boolean(
          voter.memories?.some((m) => m.kind === 'betrayal' && m.otherId === candId)
        );
        const betPenalty = activeBetrayal ? -30 : betrayalMem ? -18 : 0;

        const total = baseMerit + relSwing + kinBonus + betPenalty;
        if (total > bestScore || (total === bestScore && candId < bestChoice)) {
          bestScore = total;
          bestChoice = candId;
          bestBreakdown = { merit: baseMerit, rel: relSwing, kin: kinBonus, bet: betPenalty };
        }
      }

      tallies[bestChoice] = (tallies[bestChoice] ?? 0) + 1;
      meritOnlyTallies[meritOnlyChoice] = (meritOnlyTallies[meritOnlyChoice] ?? 0) + 1;

      ballots.push({
        voterId: voter.id,
        voterName: voter.name,
        choice: bestChoice,
        baseMeritScore: bestBreakdown.merit,
        relationshipSwing: bestBreakdown.rel,
        kinshipBonus: bestBreakdown.kin,
        betrayalPenalty: bestBreakdown.bet,
        totalScore: bestScore,
        reason: `Voted for ${findPawn(state, bestChoice)?.name ?? bestChoice} (merit ${
          bestBreakdown.merit
        }, rel ${bestBreakdown.rel >= 0 ? '+' : ''}${bestBreakdown.rel}, kin +${
          bestBreakdown.kin
        }, betrayal ${bestBreakdown.bet}).`,
      });
    }
  }

  const ranked = [...candidates].sort(
    (a, b) => (tallies[b] ?? 0) - (tallies[a] ?? 0) || a.localeCompare(b)
  );
  const meritRanked = [...candidates].sort(
    (a, b) => (meritOnlyTallies[b] ?? 0) - (meritOnlyTallies[a] ?? 0) || a.localeCompare(b)
  );

  const winner = ranked[0];
  const passed = isBinaryMotion
    ? (tallies.support ?? 0) > (tallies.oppose ?? 0)
    : (tallies[winner] ?? 0) > 0;
  const relationshipFlippedOutcome = winner !== meritRanked[0];

  const record: PoliticalVoteRecord = {
    id: nextId(store, 'vote'),
    day: state.day,
    title: input.title,
    proposerId: input.proposerId,
    candidates,
    ballots,
    tallies,
    winner,
    passed,
    relationshipFlippedOutcome,
    summary: isBinaryMotion
      ? `"${input.title}" ${passed ? 'passed' : 'failed'} (${tallies.support ?? 0} support / ${
          tallies.oppose ?? 0
        } oppose).`
      : `"${input.title}" elected ${findPawn(state, winner)?.name ?? winner} (${
          tallies[winner] ?? 0
        } votes).`,
  };

  store.politicalVotes.push(record);
  return record;
}

export function evaluateVoluntaryAid(
  state: GameState,
  input: {
    helperId: string;
    recipientId: string;
    resource: VoluntaryAidResource;
    requestedAmount: number;
  }
): VoluntaryAidRecord {
  const store = getCivicPolitics16State(state);
  const helper = findPawn(state, input.helperId);
  const recipient = findPawn(state, input.recipientId);
  const requested = Math.max(1, wholeNonNeg(input.requestedAmount));

  if (!helper || !recipient || helper.dead || recipient.dead || helper.id === recipient.id) {
    const rec: VoluntaryAidRecord = {
      id: nextId(store, 'aid'),
      day: state.day,
      helperId: input.helperId,
      recipientId: input.recipientId,
      resource: input.resource,
      requestedAmount: requested,
      grantedAmount: 0,
      granted: false,
      relationshipScore: 0,
      kinOrRescueLink: false,
      activeBetrayalBlock: false,
      reason: 'Both helper and recipient must be distinct living colonists.',
    };
    store.aidDecisions.push(rec);
    return rec;
  }

  const edge = getRelation(state, helper.id, recipient.id);
  const kinOrRescue =
    isKinLink(state, helper, recipient) ||
    hasBeneficiaryLink(helper, recipient) ||
    hasRescuerLink(helper, recipient);
  const activeBetrayalBlock = store.retaliationEvents.some(
    (r) =>
      r.active &&
      r.victimId === helper.id &&
      r.offenderId === recipient.id &&
      (r.action === 'withdraw_aid' || r.action === 'sabotage_or_confront' || r.severity >= 40)
  );

  const relationshipScore =
    edge.opinion +
    (kinOrRescue ? 30 : 0) +
    (helper.trait === 'Kind' ? 12 : helper.trait === 'Abrasive' ? -10 : 0) -
    (activeBetrayalBlock ? 50 : 0);

  let granted = false;
  let grantedAmount = 0;
  let reason = '';

  const available =
    input.resource === 'silver'
      ? getPatronSilver(state, helper.id)
      : Math.floor(state.resources[input.resource] ?? 0);

  if (activeBetrayalBlock) {
    reason = `${helper.name} refused voluntary aid to ${recipient.name} due to active betrayal/retaliation.`;
  } else if (edge.status === 'rival' || relationshipScore < -5) {
    reason = `${helper.name} declined to help ${recipient.name} (relationship score ${relationshipScore}).`;
  } else if (available < requested) {
    reason = `${helper.name} wanted to help ${recipient.name}, but lacks sufficient ${input.resource} (${available}/${requested}).`;
  } else {
    granted = true;
    grantedAmount = requested;
    if (input.resource === 'silver') {
      adjustPatronSilver(state, helper.id, -grantedAmount);
      adjustPatronSilver(state, recipient.id, grantedAmount);
    } else {
      state.resources[input.resource] -= grantedAmount;
      if (input.resource === 'meal') {
        recipient.food = clamp(recipient.food + 28 * grantedAmount, 0, 100);
        recipient.mood = clamp(recipient.mood + 6, 0, 100);
      } else if (input.resource === 'medicine') {
        recipient.hp = clamp(recipient.hp + 18 * grantedAmount, 0, recipient.maxHp);
        recipient.bleeding = Math.max(0, recipient.bleeding - 0.5 * grantedAmount);
      }
    }
    adjustRelation(state, recipient.id, helper.id, 8, true);
    addPawnMemory(state, recipient, {
      kind: 'reciprocity',
      otherId: helper.id,
      otherName: helper.name,
      moodDelta: 5,
      opinionDelta: 0,
      summary: `${helper.name} voluntarily shared ${grantedAmount} ${input.resource}.`,
    });
    reason = `${helper.name} voluntarily gave ${grantedAmount} ${input.resource} to ${recipient.name} (relationship score ${relationshipScore}).`;
  }

  const record: VoluntaryAidRecord = {
    id: nextId(store, 'aid'),
    day: state.day,
    helperId: helper.id,
    recipientId: recipient.id,
    resource: input.resource,
    requestedAmount: requested,
    grantedAmount,
    granted,
    relationshipScore,
    kinOrRescueLink: kinOrRescue,
    activeBetrayalBlock,
    reason,
  };
  store.aidDecisions.push(record);
  return record;
}

export function recordBetrayalAndEvaluateRetaliation(
  state: GameState,
  input: {
    offenderId: string;
    victimId: string;
    kind: BetrayalKind;
    severity?: number; // 1..100
    detail?: string;
  }
): RetaliationRecord | null {
  const offender = findPawn(state, input.offenderId);
  const victim = findPawn(state, input.victimId);
  if (!offender || !victim || offender.id === victim.id) return null;

  const store = getCivicPolitics16State(state);
  const baseSeverity: Record<BetrayalKind, number> = {
    broken_promise: 42,
    stolen_share: 58,
    abandoned_ally: 72,
    tribute_default: 52,
    sabotage: 85,
  };
  const severity = clamp(Math.round(input.severity ?? baseSeverity[input.kind]), 1, 100);
  const opinionDelta = -Math.max(12, Math.round(severity * 0.55));

  adjustRelation(state, victim.id, offender.id, opinionDelta, false);
  const summaryText =
    input.detail ?? `${offender.name} committed ${input.kind.replace('_', ' ')} against ${victim.name}.`;

  addPawnMemory(state, victim, {
    kind: 'betrayal',
    otherId: offender.id,
    otherName: offender.name,
    moodDelta: -Math.min(18, Math.round(severity * 0.2)),
    opinionDelta: 0,
    durationSec: 4 * SECONDS_PER_DAY,
    summary: summaryText,
  });

  // Loyal kin of the victim also react against the offender
  const kinRalliedIds: string[] = [];
  for (const other of state.pawns) {
    if (
      other.faction === 'colony' &&
      !other.dead &&
      other.id !== victim.id &&
      other.id !== offender.id &&
      isKinLink(state, other, victim)
    ) {
      adjustRelation(state, other.id, offender.id, Math.round(opinionDelta * 0.5), false);
      kinRalliedIds.push(other.id);
    }
  }

  let action: RetaliationAction = 'withdraw_aid';
  if (severity >= 75 || (severity >= 60 && (victim.trait === 'Volatile' || victim.trait === 'Abrasive'))) {
    action = 'sabotage_or_confront';
  } else if (severity >= 55) {
    action = 'demand_restitution';
  } else if (severity >= 40) {
    action = 'oppose_politically';
  }

  const record: RetaliationRecord = {
    id: nextId(store, 'retal'),
    day: state.day,
    offenderId: offender.id,
    victimId: victim.id,
    kind: input.kind,
    severity,
    opinionDelta,
    action,
    kinRalliedIds,
    active: true,
    summary: `${victim.name} answered ${offender.name}'s ${input.kind.replace('_', ' ')} with ${action.replace(
      /_/g,
      ' '
    )} (${kinRalliedIds.length} kin rallied).`,
  };
  store.retaliationEvents.push(record);
  return record;
}

export function recordFactionTributeMemory(
  state: GameState,
  input: {
    factionId: FactionId;
    leaderName: string;
    regionId: string;
    kind: TributeMemoryKind;
    silverAmount?: number;
    goodsSummary?: string;
    note?: string;
  }
): FactionTributeMemory {
  const store = getCivicPolitics16State(state);
  const silverAmount = wholeNonNeg(input.silverAmount ?? 0);

  const deltaMap: Record<TributeMemoryKind, number> = {
    tribute_paid: 6,
    tribute_refused: -14,
    tribute_extorted: -10,
    gift_sent: 16,
    betrayal_raid: -30,
    aid_honored: 18,
  };
  const reputationDelta = deltaMap[input.kind];

  const memory: FactionTributeMemory = {
    id: nextId(store, 'trib'),
    day: state.day,
    factionId: input.factionId,
    leaderName: input.leaderName,
    regionId: input.regionId,
    kind: input.kind,
    silverAmount,
    goodsSummary: input.goodsSummary ?? (silverAmount > 0 ? `${silverAmount} silver` : 'none'),
    reputationDelta,
    note:
      input.note ??
      `${input.leaderName} (${input.regionId}) recorded ${input.kind.replace('_', ' ')} (${silverAmount} silver).`,
  };

  store.tributeMemories.push(memory);

  const faction = state.factions?.find((f) => f.id === input.factionId);
  if (faction) {
    faction.goodwill = clamp(faction.goodwill + reputationDelta, -100, 100);
  }

  return memory;
}

export function evaluateFactionDisposition(
  state: GameState,
  factionId: FactionId,
  regionId: string,
  leaderName?: string
): FactionDispositionReport {
  const store = getCivicPolitics16State(state);
  const faction = state.factions?.find((f) => f.id === factionId);
  const isPirate = faction?.kind === 'pirate' || factionId.includes('pirate');

  const memories = store.tributeMemories.filter(
    (m) =>
      m.factionId === factionId &&
      m.regionId === regionId &&
      (!leaderName || m.leaderName === leaderName)
  );

  const resolvedLeader = leaderName ?? memories.at(-1)?.leaderName ?? `${faction?.name ?? factionId} Envoy`;
  let tributePaidCount = 0;
  let tributeRefusedCount = 0;
  let betrayalCount = 0;
  let giftCount = 0;
  let memoryDelta = 0;

  for (const m of memories) {
    memoryDelta += m.reputationDelta;
    if (m.kind === 'tribute_paid' || m.kind === 'tribute_extorted') tributePaidCount += 1;
    if (m.kind === 'tribute_refused') tributeRefusedCount += 1;
    if (m.kind === 'betrayal_raid') betrayalCount += 1;
    if (m.kind === 'gift_sent' || m.kind === 'aid_honored') giftCount += 1;
  }

  const baseGoodwill = faction?.goodwill ?? 0;
  const effectiveGoodwill = clamp(Math.round(baseGoodwill + memoryDelta * 0.5), -100, 100);

  // Paying tribute repeatedly to pirates emboldens higher future demands; fair gifts with traders earn discounts
  const nextTributeDemandMultiplier = Number(
    clamp(
      1 +
        (isPirate ? tributePaidCount * 0.22 : -giftCount * 0.1) +
        betrayalCount * 0.35 +
        (isPirate ? 0 : tributeRefusedCount * 0.1),
      0.65,
      2.4
    ).toFixed(2)
  );
  const tradePriceMultiplier = Number(
    clamp(1 - giftCount * 0.06 + betrayalCount * 0.25 + tributeRefusedCount * 0.08, 0.75, 1.8).toFixed(2)
  );
  const retaliationRiskPct = clamp(
    (isPirate ? 25 : 5) +
      tributeRefusedCount * 20 +
      betrayalCount * 35 -
      giftCount * 12 -
      (isPirate ? 0 : tributePaidCount * 5),
    0,
    100
  );

  let stance: FactionDispositionReport['stance'] = 'wary';
  if (betrayalCount > 0) {
    stance = 'hostile';
  } else if (isPirate && tributePaidCount >= 2 && tributeRefusedCount === 0) {
    stance = 'extortionate';
  } else if (effectiveGoodwill <= -45) {
    stance = 'hostile';
  } else if (effectiveGoodwill >= 45 && giftCount > 0) {
    stance = 'allied';
  } else if (effectiveGoodwill >= 15) {
    stance = 'cordial';
  }

  return {
    factionId,
    leaderName: resolvedLeader,
    regionId,
    stance,
    effectiveGoodwill,
    tributePaidCount,
    tributeRefusedCount,
    betrayalCount,
    giftCount,
    nextTributeDemandMultiplier,
    tradePriceMultiplier,
    retaliationRiskPct,
    memorySummary:
      memories.length === 0
        ? `No recorded tribute history with ${resolvedLeader} in ${regionId}.`
        : `${resolvedLeader} (${regionId}): ${tributePaidCount} tribute paid, ${tributeRefusedCount} refused, ${giftCount} gifts/aid, ${betrayalCount} betrayals -> ${stance}.`,
    memories,
  };
}

// ============================================================================
// 3. HVAC / Infrastructure Promise Feasibility Validator (RF-076)
// ============================================================================

export function validateHvacPromiseFeasibility(
  state: GameState,
  input: HvacPromiseInput
): HvacPromiseAssessment {
  const store = getCivicPolitics16State(state);
  const def = STRUCTURES[input.kind];
  const idx = getColonyIndex(state);
  const counts = idx.structureCounts;
  const grid = getColonyPower(state);

  const queuedBlueprintLoadW = idx.blueprints.reduce(
    (sum, t) => sum + (t.blueprint ? (STRUCTURES[t.blueprint.structure].powerUse ?? 0) : 0),
    0
  );
  const currentDemandW = grid.demand + queuedBlueprintLoadW;
  const addedLoadW = def.powerUse ?? (input.kind === 'heater' ? 90 : 110);
  const projectedDemandW = currentDemandW + addedLoadW;

  const solarPanels = counts.solar_panel ?? 0;
  const batteries = counts.battery ?? 0;
  const solarCapacityW = solarPanels * 420;
  const batteryDischargeW = batteries * 320;
  const batteryMaxWh = batteries * 600;
  const storedWh = grid.storedWh;

  const currentHeadroomW = solarCapacityW - currentDemandW;
  const projectedHeadroomW = solarCapacityW - projectedDemandW;
  const overnightWhRequired = projectedDemandW * 11;
  const daytimeSolarWhRequired = projectedDemandW * 24;
  const daytimeSolarWhAvailable = solarCapacityW * 13;

  const electricityUnlocked = Boolean(state.research.unlocked.electricity);
  const solarFlareActive = state.weather.type === 'solar_flare';

  const blockers: string[] = [];
  const warnings: string[] = [];

  if (!electricityUnlocked) {
    blockers.push('Electricity research is not unlocked yet.');
  }
  if (solarFlareActive) {
    blockers.push('Solar flare is disrupting grid power; wait until it clears.');
  }
  if (projectedHeadroomW < 0) {
    blockers.push(
      `Insufficient daytime solar capacity: projected load ${projectedDemandW}W exceeds ${solarCapacityW}W solar supply (shortfall ${Math.abs(
        projectedHeadroomW
      )}W).`
    );
  }
  if (daytimeSolarWhAvailable < daytimeSolarWhRequired) {
    blockers.push(
      `24-hour energy balance deficit: need ${daytimeSolarWhRequired} Wh/day from solar, have ${daytimeSolarWhAvailable} Wh/day.`
    );
  }
  if (batteryDischargeW < projectedDemandW || batteryMaxWh < overnightWhRequired) {
    blockers.push(
      `Insufficient battery headroom for overnight ${input.kind} load (${projectedDemandW}W / ${overnightWhRequired} Wh needed, have ${batteryDischargeW}W / ${batteryMaxWh} Wh).`
    );
  }

  const powerSufficient =
    electricityUnlocked &&
    !solarFlareActive &&
    projectedHeadroomW >= 0 &&
    daytimeSolarWhAvailable >= daytimeSolarWhRequired &&
    batteryDischargeW >= projectedDemandW &&
    batteryMaxWh >= overnightWhRequired;

  // Materials check
  const steelNeeded = def.cost.steel ?? (input.kind === 'heater' ? 16 : 18);
  const steelAvailable = Math.floor(state.resources.steel ?? 0);
  const steelShortfall = Math.max(0, steelNeeded - steelAvailable);
  const materialsSufficient = steelShortfall === 0;
  if (!materialsSufficient) {
    blockers.push(`Insufficient steel stock: need ${steelNeeded}, have ${steelAvailable} (short ${steelShortfall}).`);
  }

  // Weather urgency check
  const ambientTempC = getAmbientTemperature(state);
  const season = state.season ?? 'spring';
  let urgency: WeatherUrgencyLevel = 'moderate';
  let weatherSummary = '';

  if (input.kind === 'heater') {
    if (state.weather.type === 'cold_snap' || ambientTempC <= 0) {
      urgency = 'critical';
      weatherSummary = `Freezing conditions (${ambientTempC}°C, ${state.weather.type}) make heating critical.`;
    } else if (season === 'winter' || state.biome === 'tundra' || ambientTempC <= 10) {
      urgency = 'high';
      weatherSummary = `Cold forecast (${ambientTempC}°C, ${season}/${state.biome}) justifies immediate heating.`;
    } else if (state.weather.type === 'heatwave' || ambientTempC >= 30) {
      urgency = 'counterproductive';
      weatherSummary = `Heatwave/hot weather (${ambientTempC}°C) makes a heater counterproductive right now.`;
      blockers.push(weatherSummary);
    } else if (ambientTempC <= 18) {
      urgency = 'moderate';
      weatherSummary = `Cool ambient temperature (${ambientTempC}°C) supports preventative heating.`;
    } else {
      urgency = 'low';
      weatherSummary = `Mild/warm weather (${ambientTempC}°C) means a heater is low urgency.`;
      if (!input.allowLowUrgency) {
        warnings.push(weatherSummary);
      }
    }
  } else {
    if (state.weather.type === 'heatwave' || ambientTempC >= 32) {
      urgency = 'critical';
      weatherSummary = `Severe heat (${ambientTempC}°C, ${state.weather.type}) makes cooling critical.`;
    } else if (season === 'summer' || state.biome === 'desert' || ambientTempC >= 24) {
      urgency = 'high';
      weatherSummary = `Warm conditions (${ambientTempC}°C, ${season}/${state.biome}) justify cooling.`;
    } else if (state.weather.type === 'cold_snap' || ambientTempC <= 5) {
      urgency = 'counterproductive';
      weatherSummary = `Cold conditions (${ambientTempC}°C) make a cooler counterproductive; prioritize warmth.`;
      blockers.push(weatherSummary);
    } else if (ambientTempC >= 18) {
      urgency = 'moderate';
      weatherSummary = `Temperate weather (${ambientTempC}°C) supports food preservation cooling.`;
    } else {
      urgency = 'low';
      weatherSummary = `Cool weather (${ambientTempC}°C) makes a cooler low urgency.`;
      if (!input.allowLowUrgency) {
        warnings.push(weatherSummary);
      }
    }
  }

  // Worker + backup worker availability check
  const builders = state.pawns
    .filter((p) => {
      if (!availableForAssignment(state, p)) return false;
      if (p.drafted || p.mentalBreakType || p.mentalBreakUntil > state.gameTime) return false;
      if (!p.roles.builder || p.priorities?.builder === 0) return false;
      if (p.hp < p.maxHp * 0.45 || p.bleeding > 0 || p.food < 15 || p.rest < 20) return false;
      const life = getLifeStageBoundaries(p);
      return life.canWorkHeavyLabor;
    })
    .sort((a, b) => b.skills.construction - a.skills.construction || a.id.localeCompare(b.id));

  const primaryWorker =
    (input.ownerId ? builders.find((b) => b.id === input.ownerId) : undefined) ?? builders[0];
  const backupCandidates = builders.filter((b) => b.id !== primaryWorker?.id);
  const backupWorker =
    (input.backupWorkerId ? backupCandidates.find((b) => b.id === input.backupWorkerId) : undefined) ??
    backupCandidates[0];

  const requireBackup = input.requireBackupWorker ?? true;
  if (!primaryWorker) {
    blockers.push('No rested adult builder is available to own the HVAC promise.');
  }
  const backupSatisfied = !requireBackup || Boolean(backupWorker);
  if (requireBackup && !backupWorker) {
    blockers.push('No willing/available backup builder exists to cover the HVAC promise if the owner falls.');
  }

  const feasible = blockers.length === 0;
  const recommendedAction: HvacPromiseAssessment['recommendedAction'] = feasible
    ? 'accept_promise'
    : urgency === 'counterproductive'
      ? 'reject_infeasible'
      : 'defer_missing_prereqs';

  return {
    id: nextId(store, 'hvac_eval'),
    day: state.day,
    kind: input.kind,
    feasible,
    recommendedAction,
    blockers,
    warnings,
    powerReport: {
      electricityUnlocked,
      solarFlareActive,
      currentDemandW,
      queuedBlueprintLoadW,
      addedLoadW,
      projectedDemandW,
      solarCapacityW,
      batteryDischargeW,
      batteryMaxWh,
      storedWh,
      currentHeadroomW,
      projectedHeadroomW,
      overnightWhRequired,
      daytimeSolarWhRequired,
      daytimeSolarWhAvailable,
      powerSufficient,
    },
    materialReport: {
      steelNeeded,
      steelAvailable,
      steelShortfall,
      materialsSufficient,
    },
    weatherReport: {
      ambientTempC,
      weatherType: state.weather.type,
      season,
      biome: state.biome,
      urgency,
      weatherSummary,
    },
    workerReport: {
      primaryWorkerId: primaryWorker?.id,
      primaryWorkerName: primaryWorker?.name,
      backupWorkerId: backupWorker?.id,
      backupWorkerName: backupWorker?.name,
      availableBuilderCount: builders.length,
      backupSatisfied,
    },
  };
}

export function acceptValidatedHvacPromise(
  state: GameState,
  input: HvacPromiseInput
): { accepted: boolean; assessment: HvacPromiseAssessment; commitment?: DelegatedCommitment } {
  const store = getCivicPolitics16State(state);
  const assessment = validateHvacPromiseFeasibility(state, input);
  store.hvacAssessments.push(assessment);

  if (!assessment.feasible || !assessment.workerReport.primaryWorkerId) {
    return { accepted: false, assessment };
  }

  const created = createDelegatedCommitment(state, {
    title: `Install Electric ${input.kind === 'heater' ? 'Heater' : 'Cooler'}`,
    kind: 'build_hvac',
    proposerId: input.proposerId,
    ownerId: assessment.workerReport.primaryWorkerId,
    backupWorkerId: assessment.workerReport.backupWorkerId,
    beneficiaryId: input.beneficiaryId,
    resourceBounds: { steel: assessment.materialReport.steelNeeded },
    reserveNow: { steel: assessment.materialReport.steelNeeded },
    deadlineDays: assessment.weatherReport.urgency === 'critical' ? 2 : 3,
    subTasks: [
      { label: `Stage ${assessment.materialReport.steelNeeded} steel & verify grid tap`, workRequired: 2 },
      { label: `Assemble and commission ${input.kind}`, workRequired: 3 },
    ],
  });

  if (!created.ok || !created.commitment) {
    assessment.feasible = false;
    assessment.blockers.push(created.reason ?? 'Could not escrow commitment resources.');
    assessment.recommendedAction = 'reject_infeasible';
    return { accepted: false, assessment };
  }

  return { accepted: true, assessment, commitment: created.commitment };
}

// ============================================================================
// 4. Citizen-Run Tavern & Private Enterprise (RF-079)
// ============================================================================

const WHOLESALE_PRICES: Record<EnterpriseIngredientKey, number> = {
  wood: 2,
  raw_food: 3,
  steel: 5,
  medicine: 8,
};

const ENTERPRISE_RECIPES: Record<
  EnterpriseGoodKind,
  {
    ingredients: Partial<Record<EnterpriseIngredientKey, number>>;
    defaultPriceSilver: number;
    toolWear: number;
    joyGain: number;
    moodGain: number;
    socialGain: number;
    adultOnly: boolean;
  }
> = {
  spiced_brew: {
    ingredients: { raw_food: 1, wood: 1 },
    defaultPriceSilver: 6,
    toolWear: 5,
    joyGain: 18,
    moodGain: 8,
    socialGain: 14,
    adultOnly: true,
  },
  hearth_supper: {
    ingredients: { raw_food: 2, wood: 1 },
    defaultPriceSilver: 8,
    toolWear: 6,
    joyGain: 12,
    moodGain: 10,
    socialGain: 10,
    adultOnly: false,
  },
  crafted_tool: {
    ingredients: { steel: 1, wood: 1 },
    defaultPriceSilver: 12,
    toolWear: 8,
    joyGain: 6,
    moodGain: 6,
    socialGain: 4,
    adultOnly: false,
  },
  herbal_tonic: {
    ingredients: { medicine: 1, wood: 1 },
    defaultPriceSilver: 14,
    toolWear: 5,
    joyGain: 8,
    moodGain: 9,
    socialGain: 6,
    adultOnly: false,
  },
};

export function computeColonyReserveFloor(
  state: GameState,
  override?: Partial<ColonyReserveFloor>
): ColonyReserveFloor {
  const livingCount = Math.max(
    1,
    state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length
  );
  const edictMods = getActiveEdictModifiers(state);
  const traditionMods = getColonyTraditionModifiers(state);
  return {
    wood: override?.wood ?? 25,
    raw_food: override?.raw_food ?? livingCount * 4,
    meal:
      override?.meal ??
      livingCount * (3 + edictMods.extraMealReservePerColonist + traditionMods.extraMealReservePerColonist),
    steel: override?.steel ?? 20,
    medicine: override?.medicine ?? Math.max(4, livingCount),
  };
}

export function getPatronSilver(state: GameState, pawnId: string): number {
  const store = getCivicPolitics16State(state);
  if (typeof store.patronWallets[pawnId] === 'number') {
    return store.patronWallets[pawnId];
  }
  const econAccount = state.economy?.accounts?.find((a) => a.id === pawnId);
  return econAccount ? Math.max(0, Math.floor(econAccount.silver)) : 0;
}

export function adjustPatronSilver(state: GameState, pawnId: string, delta: number): number {
  const store = getCivicPolitics16State(state);
  const current = getPatronSilver(state, pawnId);
  const next = Math.max(0, Math.floor(current + delta));
  store.patronWallets[pawnId] = next;
  const econAccount = state.economy?.accounts?.find((a) => a.id === pawnId);
  if (econAccount) {
    econAccount.silver = next;
  }
  return next;
}

export function openPrivateEnterprise(
  state: GameState,
  input: {
    proprietorId: string;
    name: string;
    kind: EnterpriseKind;
    venueType?: 'tavern_bar' | 'hearth_cafe';
    location: { x: number; y: number };
    startingSilver?: number;
    roomId?: number;
  }
): { ok: boolean; enterprise?: PrivateEnterprise; reason?: string } {
  const proprietor = findPawn(state, input.proprietorId);
  if (!proprietor || proprietor.faction !== 'colony' || proprietor.dead || !isAtCamp(proprietor)) {
    return { ok: false, reason: 'Proprietor must be a living colonist at camp.' };
  }
  const life = getLifeStageBoundaries(proprietor);
  if (!life.canHoldCivicOffice) {
    return {
      ok: false,
      reason: `${proprietor.name} (${life.stage}) is too young to open a private enterprise.`,
    };
  }

  const store = getCivicPolitics16State(state);
  const enterprise: PrivateEnterprise = {
    id: nextId(store, 'shop'),
    name: input.name,
    kind: input.kind,
    ...(input.venueType ? { venueType: input.venueType } : {}),
    proprietorId: proprietor.id,
    proprietorName: proprietor.name,
    roomId: input.roomId,
    location: { x: Math.floor(input.location.x), y: Math.floor(input.location.y) },
    active: true,
    toolsDurability: 100,
    privateSilver: wholeNonNeg(input.startingSilver ?? 24),
    totalRevenueSilver: 0,
    totalServings: 0,
    stock: {},
    ingredients: { wood: 0, raw_food: 0, steel: 0, medicine: 0 },
    openedDay: state.day,
    lastOperatedDay: state.day,
    reputation: 55,
  };

  store.enterprises.push(enterprise);
  announce(state, {
    category: 'market',
    actor: proprietor,
    title: `Private Enterprise Opened: ${enterprise.name}`,
    text: `${proprietor.name} opened ${enterprise.name} (${enterprise.kind}) using private funds.`,
    plan: enterprise.id,
  });

  return { ok: true, enterprise };
}

export function restockEnterpriseFromSurplus(
  state: GameState,
  enterpriseId: string,
  request: Partial<Record<EnterpriseIngredientKey, number>>,
  customFloor?: Partial<ColonyReserveFloor>
): {
  ok: boolean;
  purchased: Partial<Record<EnterpriseIngredientKey, number>>;
  blockedByReserve: EnterpriseIngredientKey[];
  silverPaidToColony: number;
  reason: string;
} {
  const store = getCivicPolitics16State(state);
  const enterprise = store.enterprises.find((e) => e.id === enterpriseId);
  if (!enterprise || !enterprise.active) {
    return {
      ok: false,
      purchased: {},
      blockedByReserve: [],
      silverPaidToColony: 0,
      reason: 'Enterprise is missing or closed.',
    };
  }

  const floor = computeColonyReserveFloor(state, customFloor);
  const purchased: Partial<Record<EnterpriseIngredientKey, number>> = {};
  const blockedByReserve: EnterpriseIngredientKey[] = [];
  let silverPaidToColony = 0;

  for (const key of ['wood', 'raw_food', 'steel', 'medicine'] as const) {
    const wanted = wholeNonNeg(request[key]);
    if (wanted <= 0) continue;

    const currentStock = Math.floor(state.resources[key] ?? 0);
    const surplus = Math.max(0, currentStock - floor[key]);
    if (surplus <= 0) {
      blockedByReserve.push(key);
      continue;
    }

    const unitPrice = WHOLESALE_PRICES[key];
    const maxAffordable = Math.floor(enterprise.privateSilver / unitPrice);
    const qty = Math.min(wanted, surplus, maxAffordable);
    if (qty <= 0) {
      if (surplus < wanted) blockedByReserve.push(key);
      continue;
    }

    const cost = qty * unitPrice;
    state.resources[key] -= qty;
    state.resources.silver += cost;
    enterprise.privateSilver -= cost;
    enterprise.ingredients[key] += qty;
    purchased[key] = qty;
    silverPaidToColony += cost;

    if (qty < wanted && surplus < wanted) {
      blockedByReserve.push(key);
    }
  }

  const boughtAny = Object.keys(purchased).length > 0;
  const note = boughtAny
    ? `${enterprise.name} bought surplus stock for ${silverPaidToColony} silver (colony reserve floors respected).`
    : `Colony reserve floor blocked wholesale restock for ${enterprise.name} (${blockedByReserve.join(', ') || 'insufficient private silver'}).`;

  store.enterpriseLedger.push({
    id: nextId(store, 'etx'),
    enterpriseId: enterprise.id,
    day: state.day,
    kind: boughtAny ? 'wholesale_restock' : 'restock_blocked_reserve',
    actorId: enterprise.proprietorId,
    silverAmount: silverPaidToColony,
    note,
  });

  return {
    ok: boughtAny,
    purchased,
    blockedByReserve,
    silverPaidToColony,
    reason: note,
  };
}

export function produceEnterpriseStock(
  state: GameState,
  enterpriseId: string,
  good: EnterpriseGoodKind,
  batches = 1
): { ok: boolean; produced: number; toolsDurability: number; reason: string } {
  const store = getCivicPolitics16State(state);
  const enterprise = store.enterprises.find((e) => e.id === enterpriseId);
  if (!enterprise || !enterprise.active) {
    return { ok: false, produced: 0, toolsDurability: 0, reason: 'Enterprise is missing or closed.' };
  }
  const proprietorCap = checkOwnerCapability(state, enterprise.proprietorId);
  if (!proprietorCap.capable) {
    return {
      ok: false,
      produced: 0,
      toolsDurability: enterprise.toolsDurability,
      reason: `Proprietor unavailable: ${proprietorCap.detail}`,
    };
  }

  const recipe = ENTERPRISE_RECIPES[good];
  const count = Math.max(1, wholeNonNeg(batches));
  if (enterprise.toolsDurability < 15) {
    return {
      ok: false,
      produced: 0,
      toolsDurability: enterprise.toolsDurability,
      reason: `Enterprise tools are too worn (${enterprise.toolsDurability}/100); repair tools before crafting.`,
    };
  }

  for (const [ingKey, perBatch] of Object.entries(recipe.ingredients) as Array<
    [EnterpriseIngredientKey, number]
  >) {
    const need = perBatch * count;
    if ((enterprise.ingredients[ingKey] ?? 0) < need) {
      return {
        ok: false,
        produced: 0,
        toolsDurability: enterprise.toolsDurability,
        reason: `Insufficient private ${ingKey} ingredients: need ${need}, have ${enterprise.ingredients[ingKey] ?? 0}.`,
      };
    }
  }

  for (const [ingKey, perBatch] of Object.entries(recipe.ingredients) as Array<
    [EnterpriseIngredientKey, number]
  >) {
    enterprise.ingredients[ingKey] -= perBatch * count;
  }

  enterprise.toolsDurability = clamp(enterprise.toolsDurability - recipe.toolWear * count, 0, 100);
  enterprise.stock[good] = (enterprise.stock[good] ?? 0) + count;
  enterprise.lastOperatedDay = state.day;

  const note = `${enterprise.proprietorName} prepared ${count}x ${good.replace('_', ' ')} at ${enterprise.name}.`;
  store.enterpriseLedger.push({
    id: nextId(store, 'etx'),
    enterpriseId: enterprise.id,
    day: state.day,
    kind: 'brew_or_craft',
    actorId: enterprise.proprietorId,
    good,
    quantity: count,
    silverAmount: 0,
    note,
  });

  return { ok: true, produced: count, toolsDurability: enterprise.toolsDurability, reason: note };
}

export function repairEnterpriseTools(
  state: GameState,
  enterpriseId: string,
  repairCostSilver = 8
): { ok: boolean; toolsDurability: number; reason: string } {
  const store = getCivicPolitics16State(state);
  const enterprise = store.enterprises.find((e) => e.id === enterpriseId);
  if (!enterprise) return { ok: false, toolsDurability: 0, reason: 'Enterprise not found.' };
  const cost = Math.max(1, wholeNonNeg(repairCostSilver));
  if (enterprise.privateSilver < cost) {
    return {
      ok: false,
      toolsDurability: enterprise.toolsDurability,
      reason: `Need ${cost} private silver to repair tools (have ${enterprise.privateSilver}).`,
    };
  }
  enterprise.privateSilver -= cost;
  enterprise.toolsDurability = 100;
  store.enterpriseLedger.push({
    id: nextId(store, 'etx'),
    enterpriseId: enterprise.id,
    day: state.day,
    kind: 'tool_repair',
    actorId: enterprise.proprietorId,
    silverAmount: cost,
    note: `${enterprise.name} repaired private tools for ${cost} silver.`,
  });
  return { ok: true, toolsDurability: 100, reason: 'Enterprise tools restored to 100 durability.' };
}

export function serveEnterprisePatron(
  state: GameState,
  enterpriseId: string,
  patronId: string,
  good: EnterpriseGoodKind,
  options?: { allowTab?: boolean; priceSilver?: number }
): {
  ok: boolean;
  paymentMode?: 'cash' | 'tab';
  silverPaid: number;
  debt?: PatronageDebt;
  reason: string;
} {
  const store = getCivicPolitics16State(state);
  const enterprise = store.enterprises.find((e) => e.id === enterpriseId);
  const patron = findPawn(state, patronId);
  const proprietor = enterprise ? findPawn(state, enterprise.proprietorId) : undefined;

  if (!enterprise || !enterprise.active || !proprietor || proprietor.dead || !isAtCamp(proprietor)) {
    return { ok: false, silverPaid: 0, reason: 'Enterprise or proprietor is unavailable.' };
  }
  if (!patron || patron.dead || !isAtCamp(patron)) {
    return { ok: false, silverPaid: 0, reason: 'Patron is not at camp.' };
  }
  if (patron.id === proprietor.id) {
    return { ok: false, silverPaid: 0, reason: 'Proprietor cannot record a self-sale as patron revenue.' };
  }

  const recipe = ENTERPRISE_RECIPES[good];
  const patronLife = getLifeStageBoundaries(patron);
  if (recipe.adultOnly && !patronLife.canRomanceOrMarry) {
    return {
      ok: false,
      silverPaid: 0,
      reason: `${enterprise.name} refused to serve ${good.replace('_', ' ')} to ${patron.name} (${patronLife.stage}).`,
    };
  }
  if (enterprise.toolsDurability < 10) {
    return { ok: false, silverPaid: 0, reason: 'Enterprise tools are broken; cannot serve patrons.' };
  }
  if ((enterprise.stock[good] ?? 0) < 1) {
    return { ok: false, silverPaid: 0, reason: `${enterprise.name} is out of ${good.replace('_', ' ')}.` };
  }

  const price = Math.max(1, wholeNonNeg(options?.priceSilver ?? recipe.defaultPriceSilver));
  const patronSilver = getPatronSilver(state, patron.id);
  const edge = getRelation(state, proprietor.id, patron.id);

  if (patronSilver >= price) {
    adjustPatronSilver(state, patron.id, -price);
    enterprise.privateSilver += price;
    enterprise.totalRevenueSilver += price;
    enterprise.totalServings += 1;
    enterprise.stock[good] = (enterprise.stock[good] ?? 1) - 1;
    enterprise.toolsDurability = clamp(enterprise.toolsDurability - 2, 0, 100);
    enterprise.lastOperatedDay = state.day;
    enterprise.reputation = clamp(enterprise.reputation + 2, 0, 100);

    const joyBonus = enterprise.kind === 'tavern' ? getActiveEdictModifiers(state).tavernJoyBonus : 0;
    patron.joy = clamp((patron.joy ?? 60) + recipe.joyGain + joyBonus, 0, 100);
    patron.mood = clamp(patron.mood + recipe.moodGain, 0, 100);
    patron.social = clamp((patron.social ?? 60) + recipe.socialGain, 0, 100);
    adjustRelation(state, patron.id, proprietor.id, 4, true);

    const note = `${patron.name} bought ${good.replace('_', ' ')} at ${enterprise.name} for ${price} silver.`;
    store.enterpriseLedger.push({
      id: nextId(store, 'etx'),
      enterpriseId: enterprise.id,
      day: state.day,
      kind: 'cash_sale',
      actorId: proprietor.id,
      otherId: patron.id,
      good,
      quantity: 1,
      silverAmount: price,
      note,
    });
    return { ok: true, paymentMode: 'cash', silverPaid: price, reason: note };
  }

  // Insufficient cash -> check tab eligibility
  if (!options?.allowTab) {
    return {
      ok: false,
      silverPaid: 0,
      reason: `${patron.name} has ${patronSilver} silver (needs ${price}) and tab was not enabled.`,
    };
  }

  const hasPriorDefault = store.patronageDebts.some(
    (d) => d.enterpriseId === enterprise.id && d.debtorId === patron.id && d.status === 'defaulted'
  );
  if (hasPriorDefault || edge.status === 'rival' || edge.opinion < -5) {
    return {
      ok: false,
      silverPaid: 0,
      reason: `${proprietor.name} refused credit tab to ${patron.name} due to low trust or unpaid default.`,
    };
  }

  enterprise.stock[good] = (enterprise.stock[good] ?? 1) - 1;
  enterprise.totalServings += 1;
  enterprise.toolsDurability = clamp(enterprise.toolsDurability - 2, 0, 100);
  enterprise.lastOperatedDay = state.day;

  const debt: PatronageDebt = {
    id: nextId(store, 'debt'),
    enterpriseId: enterprise.id,
    creditorId: proprietor.id,
    debtorId: patron.id,
    amountSilver: price,
    createdDay: state.day,
    dueDay: state.day + 4,
    status: 'open',
    reason: `Tavern/shop tab for 1x ${good.replace('_', ' ')} at ${enterprise.name}.`,
  };
  store.patronageDebts.push(debt);

  const tabJoyBonus = enterprise.kind === 'tavern' ? getActiveEdictModifiers(state).tavernJoyBonus : 0;
  patron.joy = clamp((patron.joy ?? 60) + recipe.joyGain + tabJoyBonus, 0, 100);
  patron.mood = clamp(patron.mood + recipe.moodGain, 0, 100);
  patron.social = clamp((patron.social ?? 60) + recipe.socialGain, 0, 100);
  adjustRelation(state, patron.id, proprietor.id, 5, true);

  const note = `${proprietor.name} extended a ${price}-silver tab to ${patron.name} at ${enterprise.name}.`;
  store.enterpriseLedger.push({
    id: nextId(store, 'etx'),
    enterpriseId: enterprise.id,
    day: state.day,
    kind: 'tab_sale',
    actorId: proprietor.id,
    otherId: patron.id,
    good,
    quantity: 1,
    silverAmount: price,
    note,
  });

  return { ok: true, paymentMode: 'tab', silverPaid: 0, debt, reason: note };
}

export function settleOrEvaluatePatronageDebts(
  state: GameState,
  enterpriseId?: string,
  options?: { forgiveIfFriend?: boolean }
): { settled: PatronageDebt[]; forgiven: PatronageDebt[]; defaulted: PatronageDebt[] } {
  const store = getCivicPolitics16State(state);
  const settled: PatronageDebt[] = [];
  const forgiven: PatronageDebt[] = [];
  const defaulted: PatronageDebt[] = [];

  for (const debt of store.patronageDebts) {
    if (debt.status !== 'open') continue;
    if (enterpriseId && debt.enterpriseId !== enterpriseId) continue;

    const enterprise = store.enterprises.find((e) => e.id === debt.enterpriseId);
    const creditor = findPawn(state, debt.creditorId);
    const debtor = findPawn(state, debt.debtorId);
    if (!enterprise || !creditor || !debtor) continue;

    const debtorSilver = getPatronSilver(state, debtor.id);
    if (debtorSilver >= debt.amountSilver) {
      adjustPatronSilver(state, debtor.id, -debt.amountSilver);
      enterprise.privateSilver += debt.amountSilver;
      enterprise.totalRevenueSilver += debt.amountSilver;
      debt.status = 'settled';
      debt.settledDay = state.day;
      adjustRelation(state, creditor.id, debtor.id, 6, true);
      store.enterpriseLedger.push({
        id: nextId(store, 'etx'),
        enterpriseId: enterprise.id,
        day: state.day,
        kind: 'debt_settled',
        actorId: debtor.id,
        otherId: creditor.id,
        silverAmount: debt.amountSilver,
        note: `${debtor.name} repaid ${debt.amountSilver} silver tab to ${creditor.name}.`,
      });
      settled.push(debt);
      continue;
    }

    if (state.day > debt.dueDay) {
      const edge = getRelation(state, creditor.id, debtor.id);
      if (options?.forgiveIfFriend && (edge.opinion >= 45 || isKinLink(state, creditor, debtor))) {
        debt.status = 'forgiven';
        debt.settledDay = state.day;
        adjustRelation(state, debtor.id, creditor.id, 8, false);
        store.enterpriseLedger.push({
          id: nextId(store, 'etx'),
          enterpriseId: enterprise.id,
          day: state.day,
          kind: 'debt_forgiven',
          actorId: creditor.id,
          otherId: debtor.id,
          silverAmount: debt.amountSilver,
          note: `${creditor.name} forgave ${debtor.name}'s ${debt.amountSilver} silver tab.`,
        });
        forgiven.push(debt);
      } else {
        debt.status = 'defaulted';
        debt.settledDay = state.day;
        adjustRelation(state, creditor.id, debtor.id, -14, false);
        enterprise.reputation = clamp(enterprise.reputation - 4, 0, 100);
        store.enterpriseLedger.push({
          id: nextId(store, 'etx'),
          enterpriseId: enterprise.id,
          day: state.day,
          kind: 'debt_defaulted',
          actorId: debtor.id,
          otherId: creditor.id,
          silverAmount: debt.amountSilver,
          note: `${debtor.name} defaulted on ${debt.amountSilver} silver tab at ${enterprise.name}.`,
        });
        defaulted.push(debt);
      }
    }
  }

  return { settled, forgiven, defaulted };
}

// ============================================================================
// 5A. Apprenticeship & Institutional Knowledge Loss (RF-082)
// ============================================================================

export function evaluateInstitutionalKnowledge(
  state: GameState,
  skill: SkillKey
): InstitutionalSkillState {
  const store = getCivicPolitics16State(state);
  const entry =
    store.knowledgeLedger[skill] ??
    (store.knowledgeLedger[skill] = {
      skill,
      peakKnownLevel: 0,
      activeSpecialistIds: [],
      knowledgeLost: false,
      relearnProgress: 0,
      craftResearchSpeedMultiplier: 1.0,
    });

  const livingColony = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const deadSpecialists = state.pawns.filter(
    (p) => p.faction === 'colony' && p.dead && (p.skills[skill] ?? 0) >= SPECIALIST_SKILL_THRESHOLD
  );

  const specialists = livingColony.filter((p) => (p.skills[skill] ?? 0) >= SPECIALIST_SKILL_THRESHOLD);
  const highestLiving = livingColony.reduce((mx, p) => Math.max(mx, p.skills[skill] ?? 0), 0);
  const highestDead = deadSpecialists.reduce((mx, p) => Math.max(mx, p.skills[skill] ?? 0), 0);

  entry.peakKnownLevel = Math.max(entry.peakKnownLevel, highestLiving, highestDead);
  entry.activeSpecialistIds = specialists.map((p) => p.id);

  // Mark disrupted apprenticeships if mentor died
  for (const bond of store.apprenticeships) {
    if (bond.skill === skill && bond.status === 'active') {
      const mentor = findPawn(state, bond.mentorId);
      if (!mentor || mentor.dead) {
        bond.status = 'disrupted_mentor_lost';
        bond.disruptedDay = state.day;
      }
    }
  }

  if (entry.peakKnownLevel >= SPECIALIST_SKILL_THRESHOLD && specialists.length === 0) {
    if (!entry.knowledgeLost) {
      entry.knowledgeLost = true;
      entry.lostOnDay = state.day;
      entry.lostMasterName = deadSpecialists.at(-1)?.name ?? 'Last specialist';
      entry.relearnProgress = 0;
    }
    entry.craftResearchSpeedMultiplier = 0.62;
  } else if (specialists.length > 0) {
    if (entry.knowledgeLost) {
      entry.knowledgeLost = false;
      entry.relearnedOnDay = state.day;
      entry.relearnProgress = 100;
    }
    const activeApprentice = store.apprenticeships.some(
      (b) => b.skill === skill && (b.status === 'active' || b.status === 'graduated')
    );
    entry.craftResearchSpeedMultiplier = activeApprentice ? 1.12 : 1.0;
  } else {
    entry.craftResearchSpeedMultiplier = 1.0;
  }

  return entry;
}

export function getCraftResearchSpeedMultiplier(state: GameState, skill: SkillKey): number {
  const base = evaluateInstitutionalKnowledge(state, skill).craftResearchSpeedMultiplier;
  const edictMult = getActiveEdictModifiers(state).craftSpeedMult;
  return edictMult === 1 ? base : Number((base * edictMult).toFixed(4));
}

export function startApprenticeship(
  state: GameState,
  mentorId: string,
  apprenticeId: string,
  skill: SkillKey
): { ok: boolean; bond?: ApprenticeshipBond; reason: string } {
  const mentor = findPawn(state, mentorId);
  const apprentice = findPawn(state, apprenticeId);
  if (!mentor || !apprentice || mentor.id === apprentice.id) {
    return { ok: false, reason: 'Mentor and apprentice must be distinct colonists.' };
  }
  if (mentor.dead || !isAtCamp(mentor) || mentor.faction !== 'colony') {
    return { ok: false, reason: 'Mentor must be a living colonist at camp.' };
  }
  if (apprentice.dead || !isAtCamp(apprentice) || apprentice.faction !== 'colony') {
    return { ok: false, reason: 'Apprentice must be a living colonist at camp.' };
  }

  const mentorLife = getLifeStageBoundaries(mentor);
  const apprenticeLife = getLifeStageBoundaries(apprentice);
  if (!mentorLife.canHoldCivicOffice) {
    return { ok: false, reason: `${mentor.name} (${mentorLife.stage}) is too young to mentor.` };
  }
  if (!apprenticeLife.canApprenticeStudy) {
    return {
      ok: false,
      reason: `${apprentice.name} (${apprenticeLife.stage}) is too young for formal trade apprenticeship.`,
    };
  }
  if ((mentor.skills[skill] ?? 0) < SPECIALIST_SKILL_THRESHOLD) {
    return {
      ok: false,
      reason: `${mentor.name} needs at least ${skill} ${SPECIALIST_SKILL_THRESHOLD} to take an apprentice (has ${mentor.skills[skill]}).`,
    };
  }
  if ((apprentice.skills[skill] ?? 0) >= mentor.skills[skill]) {
    return {
      ok: false,
      reason: `${apprentice.name} already matches or exceeds ${mentor.name} in ${skill}.`,
    };
  }

  const edge = getRelation(state, mentor.id, apprentice.id);
  if (edge.status === 'rival' || edge.opinion <= -20) {
    return {
      ok: false,
      reason: `${mentor.name} and ${apprentice.name} are rivals and refuse an apprenticeship.`,
    };
  }

  const store = getCivicPolitics16State(state);
  const existing = store.apprenticeships.find(
    (b) => b.mentorId === mentor.id && b.apprenticeId === apprentice.id && b.skill === skill && b.status === 'active'
  );
  if (existing) {
    return { ok: true, bond: existing, reason: 'Apprenticeship already active.' };
  }

  const bond: ApprenticeshipBond = {
    id: nextId(store, 'appr'),
    mentorId: mentor.id,
    apprenticeId: apprentice.id,
    skill,
    startedDay: state.day,
    lessonsCompleted: 0,
    xpAccumulated: 0,
    status: 'active',
  };
  store.apprenticeships.push(bond);
  apprentice.mentorId = mentor.id;
  evaluateInstitutionalKnowledge(state, skill);

  return {
    ok: true,
    bond,
    reason: `${mentor.name} began mentoring ${apprentice.name} in ${skill}.`,
  };
}

export function conductApprenticeshipLesson(
  state: GameState,
  bondId: string,
  hours = 2
): {
  ok: boolean;
  levelGained: boolean;
  graduated: boolean;
  newLevel: number;
  bond?: ApprenticeshipBond;
  reason: string;
} {
  const store = getCivicPolitics16State(state);
  const bond = store.apprenticeships.find((b) => b.id === bondId);
  if (!bond || bond.status !== 'active') {
    return {
      ok: false,
      levelGained: false,
      graduated: false,
      newLevel: 0,
      bond,
      reason: 'Apprenticeship bond is missing or not active.',
    };
  }

  const mentorCap = checkOwnerCapability(state, bond.mentorId);
  const apprCap = checkOwnerCapability(state, bond.apprenticeId);
  if (!mentorCap.capable) {
    evaluateInstitutionalKnowledge(state, bond.skill);
    return {
      ok: false,
      levelGained: false,
      graduated: false,
      newLevel: findPawn(state, bond.apprenticeId)?.skills[bond.skill] ?? 0,
      bond,
      reason: `Lesson cancelled: ${mentorCap.detail}`,
    };
  }
  if (!apprCap.capable) {
    return {
      ok: false,
      levelGained: false,
      graduated: false,
      newLevel: findPawn(state, bond.apprenticeId)?.skills[bond.skill] ?? 0,
      bond,
      reason: `Lesson cancelled: ${apprCap.detail}`,
    };
  }

  const mentor = findPawn(state, bond.mentorId)!;
  const apprentice = findPawn(state, bond.apprenticeId)!;
  const mentorProfile = computeAgeProgression(mentor.age ?? 30, mentor.isYouth);
  const passion = apprentice.passions?.[bond.skill] ?? 0;
  const skillGap = Math.max(1, mentor.skills[bond.skill] - apprentice.skills[bond.skill]);

  const traditionMods = getColonyTraditionModifiers(state);
  const xpGain = Math.round(
    Math.max(1, hours) *
      22 *
      mentorProfile.teachingMultiplier *
      traditionMods.mentoringSpeedMult *
      (1 + passion * 0.25) *
      (1 + Math.min(4, skillGap) * 0.1)
  );

  bond.lessonsCompleted += 1;
  bond.xpAccumulated += xpGain;

  let levelGained = false;
  while (bond.xpAccumulated >= 100 && apprentice.skills[bond.skill] < mentor.skills[bond.skill]) {
    bond.xpAccumulated -= 100;
    apprentice.skills[bond.skill] = Math.min(20, apprentice.skills[bond.skill] + 1);
    levelGained = true;
  }

  adjustRelation(state, apprentice.id, mentor.id, 4, true);
  if (levelGained) {
    addPawnMemory(state, apprentice, {
      kind: 'mentored',
      otherId: mentor.id,
      otherName: mentor.name,
      moodDelta: 5,
      opinionDelta: 0,
      summary: `Advanced ${bond.skill} to ${apprentice.skills[bond.skill]} under ${mentor.name}.`,
    });
  }

  let graduated = false;
  if (apprentice.skills[bond.skill] >= APPRENTICE_GRADUATION_THRESHOLD) {
    bond.status = 'graduated';
    bond.graduatedDay = state.day;
    graduated = true;
  }

  evaluateInstitutionalKnowledge(state, bond.skill);

  return {
    ok: true,
    levelGained,
    graduated,
    newLevel: apprentice.skills[bond.skill],
    bond,
    reason: graduated
      ? `${apprentice.name} graduated to specialist (${bond.skill} ${apprentice.skills[bond.skill]}), preserving colony mastery.`
      : `${apprentice.name} completed lesson #${bond.lessonsCompleted} in ${bond.skill} (level ${apprentice.skills[bond.skill]}).`,
  };
}

export function relearnLostSkill(
  state: GameState,
  learnerId: string,
  skill: SkillKey,
  studyHours: number
): { ok: boolean; relearned: boolean; knowledgeState: InstitutionalSkillState; reason: string } {
  const learner = findPawn(state, learnerId);
  const kState = evaluateInstitutionalKnowledge(state, skill);
  if (!learner || learner.dead || !isAtCamp(learner)) {
    return { ok: false, relearned: false, knowledgeState: kState, reason: 'Learner must be alive at camp.' };
  }
  if (!kState.knowledgeLost) {
    return {
      ok: false,
      relearned: false,
      knowledgeState: kState,
      reason: `Institutional knowledge for ${skill} is not currently lost.`,
    };
  }

  const passion = learner.passions?.[skill] ?? 0;
  // Relearning without a specialist is penalized by the lost-knowledge multiplier
  const effectiveGain = Math.round(
    Math.max(1, studyHours) * 14 * kState.craftResearchSpeedMultiplier * (1 + passion * 0.2)
  );
  kState.relearnProgress = clamp(kState.relearnProgress + effectiveGain, 0, 100);

  let relearned = false;
  if (kState.relearnProgress >= 100) {
    learner.skills[skill] = Math.max(learner.skills[skill], SPECIALIST_SKILL_THRESHOLD);
    evaluateInstitutionalKnowledge(state, skill);
    relearned = !kState.knowledgeLost;
  }

  return {
    ok: true,
    relearned,
    knowledgeState: kState,
    reason: relearned
      ? `${learner.name} reconstructed lost ${skill} mastery (level ${learner.skills[skill]}), restoring full craft/research speed.`
      : `${learner.name} studied lost ${skill} records (${kState.relearnProgress}% recovered).`,
  };
}

// ============================================================================
// 5B. Calendar Life-Stages & Honest Boundaries (RF-083)
// ============================================================================

export function classifyCalendarLifeStage(ageYears: number): CivicLifeStage {
  const age = Math.max(0, Number.isFinite(ageYears) ? ageYears : 24);
  if (age < 12) return 'child';
  if (age < 18) return 'youth';
  if (age < 58) return 'adult';
  return 'elder';
}

export function getLifeStageBoundaries(pawn: Pawn): LifeStageBoundaries {
  const ageYears = Math.max(0, Number.isFinite(pawn.age) ? pawn.age! : pawn.isYouth ? 14 : 26);
  const stage: CivicLifeStage =
    ageYears < 12 ? 'child' : ageYears < 18 || pawn.isYouth ? 'youth' : ageYears < 58 ? 'adult' : 'elder';
  const prog = computeAgeProgression(ageYears, stage === 'child' || stage === 'youth');

  if (stage === 'child') {
    return {
      stage,
      ageYears,
      canWorkLightChores: ageYears >= 6,
      canWorkHeavyLabor: false,
      canCombatDraft: false,
      canRomanceOrMarry: false,
      canHoldCivicOffice: false,
      canApprenticeStudy: false,
      workSpeedMultiplier: ageYears >= 6 ? 0.35 : 0,
      teachingMultiplier: 0,
    };
  }
  if (stage === 'youth') {
    return {
      stage,
      ageYears,
      canWorkLightChores: true,
      canWorkHeavyLabor: false,
      canCombatDraft: false,
      canRomanceOrMarry: false,
      canHoldCivicOffice: false,
      canApprenticeStudy: true,
      workSpeedMultiplier: 0.78,
      teachingMultiplier: 0.4,
    };
  }
  if (stage === 'adult') {
    return {
      stage,
      ageYears,
      canWorkLightChores: true,
      canWorkHeavyLabor: true,
      canCombatDraft: true,
      canRomanceOrMarry: true,
      canHoldCivicOffice: true,
      canApprenticeStudy: true,
      workSpeedMultiplier: prog.workSpeedMultiplier,
      teachingMultiplier: prog.teachingMultiplier,
    };
  }
  return {
    stage: 'elder',
    ageYears,
    canWorkLightChores: true,
    canWorkHeavyLabor: true,
    canCombatDraft: true,
    canRomanceOrMarry: true,
    canHoldCivicOffice: true,
    canApprenticeStudy: true,
    workSpeedMultiplier: 0.82,
    teachingMultiplier: 1.28,
  };
}

export function validateLifeStageAction(
  state: GameState,
  pawnId: string,
  action: LifeStageActionKind,
  partnerId?: string
): LifeStageActionValidation {
  const pawn = findPawn(state, pawnId);
  if (!pawn || pawn.dead) {
    return { allowed: false, stage: 'adult', ageYears: 0, reason: 'Colonist not found or deceased.' };
  }

  const b = getLifeStageBoundaries(pawn);

  switch (action) {
    case 'light_work':
      return b.canWorkLightChores
        ? { allowed: true, stage: b.stage, ageYears: b.ageYears, reason: `${pawn.name} can perform light chores.` }
        : {
            allowed: false,
            stage: b.stage,
            ageYears: b.ageYears,
            reason: `${pawn.name} (age ${b.ageYears.toFixed(1)}, ${b.stage}) is too young for chores.`,
          };

    case 'heavy_work':
      return b.canWorkHeavyLabor
        ? { allowed: true, stage: b.stage, ageYears: b.ageYears, reason: `${pawn.name} can perform full adult labor.` }
        : {
            allowed: false,
            stage: b.stage,
            ageYears: b.ageYears,
            reason: `${pawn.name} (${b.stage}, age ${b.ageYears.toFixed(1)}) cannot be assigned heavy adult labor.`,
          };

    case 'combat_draft':
      return b.canCombatDraft
        ? { allowed: true, stage: b.stage, ageYears: b.ageYears, reason: `${pawn.name} is eligible for combat draft.` }
        : {
            allowed: false,
            stage: b.stage,
            ageYears: b.ageYears,
            reason: `Combat draft rejected: ${pawn.name} is a ${b.stage} (age ${b.ageYears.toFixed(1)}).`,
          };

    case 'civic_office':
      return b.canHoldCivicOffice
        ? { allowed: true, stage: b.stage, ageYears: b.ageYears, reason: `${pawn.name} is eligible for civic office and voting.` }
        : {
            allowed: false,
            stage: b.stage,
            ageYears: b.ageYears,
            reason: `Civic office/voting rejected: ${pawn.name} is a ${b.stage} (must be 18+).`,
          };

    case 'apprentice_study':
      return b.canApprenticeStudy
        ? { allowed: true, stage: b.stage, ageYears: b.ageYears, reason: `${pawn.name} can enter an apprenticeship.` }
        : {
            allowed: false,
            stage: b.stage,
            ageYears: b.ageYears,
            reason: `Apprenticeship rejected: ${pawn.name} is a child (must be 12+).`,
          };

    case 'romance': {
      if (!b.canRomanceOrMarry) {
        return {
          allowed: false,
          stage: b.stage,
          ageYears: b.ageYears,
          reason: `Romance rejected: ${pawn.name} is a ${b.stage} (age ${b.ageYears.toFixed(1)}, must be 18+).`,
        };
      }
      if (partnerId) {
        const partner = findPawn(state, partnerId);
        if (!partner || partner.dead) {
          return {
            allowed: false,
            stage: b.stage,
            ageYears: b.ageYears,
            reason: 'Partner is not available.',
          };
        }
        const pb = getLifeStageBoundaries(partner);
        if (!pb.canRomanceOrMarry) {
          return {
            allowed: false,
            stage: b.stage,
            ageYears: b.ageYears,
            reason: `Romance rejected: partner ${partner.name} is a ${pb.stage} (age ${pb.ageYears.toFixed(1)}, must be 18+).`,
          };
        }
        if (!canPair(pawn, partner)) {
          return {
            allowed: false,
            stage: b.stage,
            ageYears: b.ageYears,
            reason: `Romance rejected: ${pawn.name} and ${partner.name} cannot pair (kinship or eligibility guardrail).`,
          };
        }
      }
      return {
        allowed: true,
        stage: b.stage,
        ageYears: b.ageYears,
        reason: `${pawn.name} is eligible for adult romance.`,
      };
    }
  }
}

export function advanceCalendarLifeStages(
  state: GameState,
  daysElapsed?: number
): LifeStageTransitionEvent[] {
  const store = getCivicPolitics16State(state);
  const newTransitions: LifeStageTransitionEvent[] = [];

  for (const pawn of state.pawns) {
    if (pawn.faction !== 'colony' || pawn.dead) continue;

    let rec = store.lifeStageRecords[pawn.id];
    if (!rec) {
      const initialAge = Math.max(0, Number.isFinite(pawn.age) ? pawn.age! : pawn.isYouth ? 14 : 26);
      rec = {
        pawnId: pawn.id,
        ageYears: initialAge,
        stage: classifyCalendarLifeStage(initialAge),
        lastSyncedDay: state.day,
      };
      store.lifeStageRecords[pawn.id] = rec;
    }

    const deltaDays =
      daysElapsed != null ? Math.max(0, daysElapsed) : Math.max(0, state.day - rec.lastSyncedDay);
    if (deltaDays > 0) {
      rec.ageYears = Number((rec.ageYears + deltaDays / DAYS_PER_YEAR).toFixed(4));
      rec.lastSyncedDay = state.day;
    }

    const prevStage = rec.stage;
    const nextStage = classifyCalendarLifeStage(rec.ageYears);
    pawn.age = Math.floor(rec.ageYears);
    pawn.isYouth = nextStage === 'child' || nextStage === 'youth';

    if (nextStage !== prevStage) {
      rec.stage = nextStage;
      if (nextStage === 'adult') rec.comingOfAgeDay = state.day;
      if (nextStage === 'elder') rec.elderDay = state.day;

      const ev: LifeStageTransitionEvent = {
        id: nextId(store, 'stage'),
        day: state.day,
        pawnId: pawn.id,
        pawnName: pawn.name,
        fromStage: prevStage,
        toStage: nextStage,
        ageYears: Number(rec.ageYears.toFixed(2)),
        summary: `${pawn.name} transitioned from ${prevStage} to ${nextStage} (age ${Math.floor(rec.ageYears)}).`,
      };
      store.lifeStageTransitions.push(ev);
      newTransitions.push(ev);

      emitLiving(state, {
        kind: 'effect',
        action: 'lifeStageTransition',
        plan: ev.id,
        actor: pawn.id,
        x: pawn.x,
        y: pawn.y,
        text: ev.summary,
        knownBy: [pawn.id],
      });
      announce(state, {
        category: 'house',
        actor: pawn,
        title: `Life Stage Milestone: ${pawn.name}`,
        text: ev.summary,
        plan: ev.id,
      });
    }
  }

  enforceLifeStageGuardrails(state);
  if (daysElapsed == null && state.day >= 4) {
    stepOrganicEnterprisesAndFestivals(state);
  }
  return newTransitions;
}

export function enforceLifeStageGuardrails(state: GameState): string[] {
  const corrections: string[] = [];

  for (const pawn of state.pawns) {
    if (pawn.faction !== 'colony' || pawn.dead) continue;
    const b = getLifeStageBoundaries(pawn);

    if (!b.canCombatDraft && pawn.drafted) {
      pawn.drafted = false;
      corrections.push(`Undrafted ${pawn.name} (${b.stage}, age ${b.ageYears.toFixed(1)}).`);
    }

    if (!b.canRomanceOrMarry && state.relationships?.[pawn.id]) {
      for (const [otherId, edge] of Object.entries(state.relationships[pawn.id])) {
        if (edge.status === 'lover' || edge.status === 'spouse') {
          edge.status = edge.opinion >= 30 ? 'friend' : 'acquaintance';
          delete edge.courtship;
          const reverse = state.relationships[otherId]?.[pawn.id];
          if (reverse && (reverse.status === 'lover' || reverse.status === 'spouse')) {
            reverse.status = reverse.opinion >= 30 ? 'friend' : 'acquaintance';
            delete reverse.courtship;
          }
          corrections.push(
            `Cleared underage romance edge for ${pawn.name} (${b.stage}) with ${otherId}.`
          );
        }
      }
    }
  }

  return corrections;
}

// ============================================================================
// 5C. Organic Private Tavern/Cafe Enterprises & Scheduled Frontier Festivals
// ============================================================================

const FESTIVAL_META: Record<
  ColonyFestivalKind,
  { title: string; thoughtLabel: string; newsLine: string }
> = {
  harvest_feast: {
    title: 'Harvest Feast',
    thoughtLabel: 'Harvest Feast celebration',
    newsLine: 'shared a warm Harvest Feast around the hearth tables',
  },
  victory_toast: {
    title: 'Victory Toast',
    thoughtLabel: 'Victory Toast celebration',
    newsLine: 'raised mugs in a Victory Toast after defending the frontier',
  },
  winter_hearth: {
    title: 'Winter Hearth Festival',
    thoughtLabel: 'Winter Hearth celebration',
    newsLine: 'gathered around the Winter Hearth to share broth and stories',
  },
  founding_day: {
    title: 'Founding Day Jubilee',
    thoughtLabel: 'Founding Day celebration',
    newsLine: 'celebrated Founding Day with lanterns, bread, and frontier songs',
  },
};

function detectColonyEmergencies(state: GameState): string[] {
  const blockers: string[] = [];
  const activeRaider = state.pawns.some(
    (p) => p.faction === 'raider' && !p.dead && !p.downed
  );
  if (activeRaider) blockers.push('active_raid');
  if (state.pendingRaidNegotiation) blockers.push('pending_raid_negotiation');

  let hasFire = false;
  if (Array.isArray(state.tiles)) {
    for (let y = 0; y < state.tiles.length && !hasFire; y++) {
      const row = state.tiles[y];
      if (!row) continue;
      for (let x = 0; x < row.length; x++) {
        if ((row[x]?.fire ?? 0) > 0.05) {
          hasFire = true;
          break;
        }
      }
    }
  }
  if (hasFire) blockers.push('active_fire');

  const medicalEmergency = state.pawns.some(
    (p) =>
      p.faction === 'colony' &&
      !p.dead &&
      isAtCamp(p) &&
      (p.downed || p.bleeding > 0.25)
  );
  if (medicalEmergency) blockers.push('medical_emergency');

  return blockers;
}

export function isColonyFestivalDay(state: GameState): boolean {
  const raw = (state as GameStateWithCivicPolitics16).civicPolitics16;
  return Boolean(raw && raw.lastFestivalDay === state.day);
}

/**
 * Returns the effective work output multiplier for festival-charter tradeoffs:
 * 0.92 (-8%) on active festival days when `festival_charter` is enacted, else 1.0.
 */
export function getEffectiveFestivalWorkMultiplier(state: GameState): number {
  if (!isColonyFestivalDay(state)) return 1.0;
  return getActiveEdictModifiers(state).festivalDayWorkOutputMult;
}

export function canHoldColonyFestival(
  state: GameState,
  _kind?: ColonyFestivalKind
): ColonyFestivalEligibility {
  const participants = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && isAtCamp(p)
  );
  const pop = participants.length;
  const mods = getActiveEdictModifiers(state);
  const baseMealCost = Math.max(2, Math.floor(pop * 0.75));
  const mealCost = Math.max(2, Math.floor(baseMealCost * mods.festivalCostMult));
  const requiredMealReserve = pop * (2 + mods.extraMealReservePerColonist);
  const availableMeals = Math.floor(state.resources.meal ?? 0);

  const raw = (state as GameStateWithCivicPolitics16).civicPolitics16;
  const cooldownRemainingDays =
    raw?.lastFestivalDay != null
      ? Math.max(0, FESTIVAL_COOLDOWN_DAYS - (state.day - raw.lastFestivalDay))
      : 0;

  const emergencyBlockers = detectColonyEmergencies(state);

  if (pop < 1) {
    return {
      allowed: false,
      reason: 'no_colonists_at_camp',
      mealCost,
      requiredMealReserve,
      availableMeals,
      cooldownRemainingDays,
      emergencyBlockers,
      participantCount: pop,
    };
  }
  if (emergencyBlockers.length > 0) {
    return {
      allowed: false,
      reason: `emergency_active:${emergencyBlockers.join(',')}`,
      mealCost,
      requiredMealReserve,
      availableMeals,
      cooldownRemainingDays,
      emergencyBlockers,
      participantCount: pop,
    };
  }
  if (cooldownRemainingDays > 0) {
    return {
      allowed: false,
      reason: `festival_cooldown_active:${cooldownRemainingDays}d`,
      mealCost,
      requiredMealReserve,
      availableMeals,
      cooldownRemainingDays,
      emergencyBlockers,
      participantCount: pop,
    };
  }
  if (availableMeals - mealCost < requiredMealReserve) {
    return {
      allowed: false,
      reason: `insufficient_meal_surplus:have_${availableMeals}_need_${mealCost + requiredMealReserve}`,
      mealCost,
      requiredMealReserve,
      availableMeals,
      cooldownRemainingDays,
      emergencyBlockers,
      participantCount: pop,
    };
  }

  return {
    allowed: true,
    reason: 'eligible',
    mealCost,
    requiredMealReserve,
    availableMeals,
    cooldownRemainingDays: 0,
    emergencyBlockers: [],
    participantCount: pop,
  };
}

function resolveParticipantHouseholdIds(state: GameState, participants: Pawn[]): string[] {
  const society = getSocietyLegacy16State(state);
  const participantSet = new Set(participants.map((p) => p.id));
  const coveredPawns = new Set<string>();
  const houseIds: string[] = [];

  for (const house of Object.values(society.households)) {
    const presentMembers = house.memberIds.filter((id) => participantSet.has(id));
    if (presentMembers.length > 0) {
      houseIds.push(house.householdId);
      for (const id of presentMembers) coveredPawns.add(id);
    }
  }

  // Ensure at least two participating households exist so inter-household festival
  // contact genuinely fires even before manual household registration.
  if (houseIds.length < 2 && participants.length >= 2) {
    const uncovered = participants
      .filter((p) => !coveredPawns.has(p.id))
      .sort((a, b) => a.id.localeCompare(b.id));
    for (const pawn of uncovered) {
      if (houseIds.length >= 4) break;
      const householdId = `hearth_${pawn.id}`;
      if (!society.households[householdId]) {
        const res = registerHousehold(state, {
          householdId,
          name: `${pawn.name.split(/\s+/)[0] || pawn.name} Hearth`,
          origin: 'founders',
          memberIds: [pawn.id],
        });
        if (res.ok && res.household) {
          houseIds.push(res.household.householdId);
          coveredPawns.add(pawn.id);
        }
      } else {
        houseIds.push(householdId);
        coveredPawns.add(pawn.id);
      }
    }
  }

  return Array.from(new Set(houseIds));
}

export function triggerColonyFestival(
  state: GameState,
  kind: ColonyFestivalKind
): TriggerColonyFestivalResult {
  const eligibility = canHoldColonyFestival(state, kind);
  if (!eligibility.allowed) {
    return {
      ok: false,
      reason: eligibility.reason,
      eligibility,
    };
  }

  const participants = state.pawns
    .filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p))
    .sort((a, b) => a.id.localeCompare(b.id));
  const mods = getActiveEdictModifiers(state);
  const traditionMods = getColonyTraditionModifiers(state);
  const meta = FESTIVAL_META[kind];
  const store = getCivicPolitics16State(state);
  const recordId = nextId(store, 'fest');

  // Consume real surplus meals (never free!)
  state.resources.meal = Math.max(0, state.resources.meal - eligibility.mealCost);

  const moodBonus = 10 + mods.festivalMoodBonus + traditionMods.hearthMoodBonus;
  const stressRelief = 22 + mods.festivalStressReliefBonus + traditionMods.stressReliefBonus;
  const bondGain = 4 + mods.festivalBondGainBonus + traditionMods.bondGainBonus;

  let stressReducedTotal = 0;
  for (const pawn of participants) {
    upsertThought(
      pawn,
      'colony_festival',
      meta.thoughtLabel,
      moodBonus,
      SECONDS_PER_DAY * 2,
      state.gameTime
    );
    pawn.mood = clamp(pawn.mood + moodBonus, 0, 100);
    pawn.joy = clamp((pawn.joy ?? 60) + 12, 0, 100);
    pawn.social = clamp((pawn.social ?? 60) + 10, 0, 100);

    const psych = getPawnPsychology(pawn);
    const beforeStress = psych.stress;
    applyPawnStress(state, pawn, -stressRelief, `${meta.title} celebration`);
    stressReducedTotal += Math.max(0, beforeStress - psych.stress);

    setSpeechBubble(pawn, '🥂', state.gameTime, 5.5, '🥂 To the frontier!');
    addPawnMemory(state, pawn, {
      kind: 'feast',
      eventId: recordId,
      moodDelta: moodBonus,
      summary: `Celebrated ${meta.title} on Day ${state.day} (-${eligibility.mealCost} meals).`,
    });
  }

  // Record authentic inter-household cultural mingling via societyLegacy16
  let contactsRecorded = 0;
  const houseIds = resolveParticipantHouseholdIds(state, participants);
  for (let i = 0; i < houseIds.length && contactsRecorded < 6; i++) {
    for (let j = i + 1; j < houseIds.length && contactsRecorded < 6; j++) {
      const contact = recordInterHouseholdContact(state, houseIds[i], houseIds[j], 'festival');
      if (contact.ok) contactsRecorded += 1;
    }
  }

  // Strengthen interpersonal bonds between participating colonists
  let bondPairs = 0;
  for (let i = 0; i < participants.length && bondPairs < 8; i++) {
    for (let j = i + 1; j < participants.length && bondPairs < 8; j++) {
      adjustRelation(state, participants[i].id, participants[j].id, bondGain, true);
      bondPairs += 1;
    }
  }

  const record: ColonyFestivalRecord = {
    id: recordId,
    day: state.day,
    kind,
    title: meta.title,
    mealsSpent: eligibility.mealCost,
    participantIds: participants.map((p) => p.id),
    contactsRecorded,
    stressReducedTotal,
    moodBonusApplied: moodBonus,
    edictsApplied: [...mods.activeEdicts],
  };

  store.lastFestivalDay = state.day;
  if (!Array.isArray(store.festivalHistory)) store.festivalHistory = [];
  store.festivalHistory.push(record);
  if (store.festivalHistory.length > 8) {
    store.festivalHistory.splice(0, store.festivalHistory.length - 8);
  }

  const host = participants[0];
  if (host) {
    announce(state, {
      actor: host,
      category: 'house',
      title: `${meta.title} Held`,
      text: `${participants.length} colonists ${meta.newsLine} (-${eligibility.mealCost} meals, +${moodBonus} mood, -${stressRelief} stress).`,
      plan: record.id,
    });
  }

  return {
    ok: true,
    reason: `${meta.title} celebrated (-${eligibility.mealCost} meals).`,
    eligibility,
    festival: record,
  };
}

function findBuiltSocialVenues(
  state: GameState
): Partial<Record<'tavern_bar' | 'hearth_cafe', { x: number; y: number }>> {
  const found: Partial<Record<'tavern_bar' | 'hearth_cafe', { x: number; y: number }>> = {};
  if (!Array.isArray(state.tiles)) return found;
  for (let y = 0; y < state.tiles.length; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x++) {
      const st = row[x]?.structure?.type;
      if (st === 'tavern_bar' && !found.tavern_bar) {
        found.tavern_bar = { x, y };
      } else if (st === 'hearth_cafe' && !found.hearth_cafe) {
        found.hearth_cafe = { x, y };
      }
      if (found.tavern_bar && found.hearth_cafe) return found;
    }
  }
  return found;
}

function scoreEnterpriseProprietor(
  state: GameState,
  pawn: Pawn,
  alreadyOwnsEnterprise: boolean
): number {
  const vec = getPersonalityVectors(pawn);
  const cookingScore = (pawn.skills?.cooking ?? 0) * 10;
  const sociabilityScore = Math.max(0, Math.round((vec.sociability + 50) * 0.2));
  const cookRoleBonus = pawn.roles?.cook ? 8 : 0;
  const traitBonus =
    pawn.trait === 'Social' || pawn.trait === 'Kind' || pawn.trait === 'Optimist' ? 6 : 0;
  const silverBonus = getPatronSilver(state, pawn.id) >= 8 ? 12 : 0;
  const diversityPenalty = alreadyOwnsEnterprise ? -40 : 0;
  return cookingScore + sociabilityScore + cookRoleBonus + traitBonus + silverBonus + diversityPenalty;
}

function formatOrganicEnterpriseName(
  proprietorName: string,
  venueType: 'tavern_bar' | 'hearth_cafe'
): string {
  const first = proprietorName.trim().split(/\s+/)[0] || proprietorName;
  return venueType === 'tavern_bar'
    ? `${first}'s Lantern Tavern`
    : `${first}'s Hearth Bakery`;
}

/**
 * Daily/periodic autonomous runner for:
 * 1. Ongoing Colony Edict tradeoffs (strict idempotent day-guard)
 * 2. Organic opening of colonist-owned Tavern / Hearth Cafe enterprises (day >= 4, surplus meals >= pop * 3)
 * 3. Surplus restocking, crafting, and real-silver patron service (strict silver conservation: ZERO minting!)
 * 4. Scheduled Frontier Festivals when a social venue or Festival Charter is active & reserves allow
 */
export function stepOrganicEnterprisesAndFestivals(
  state: GameState,
  options?: { force?: boolean; allowAutoFestival?: boolean }
): OrganicEnterpriseStepResult {
  // Always respect daily edict tradeoffs (no-op & zero allocation if no edicts enacted)
  applyDailyColonyEdictEffects(state);

  const raw = (state as GameStateWithCivicPolitics16).civicPolitics16;
  if (!options?.force && raw?.lastOrganicEnterpriseDay === state.day) {
    return {
      skipped: true,
      reason: 'already_stepped_today',
      openedEnterprises: [],
      restockedCount: 0,
      craftedUnits: 0,
      patronsServed: 0,
      silverTransferred: 0,
    };
  }

  const venues = findBuiltSocialVenues(state);
  const hasVenue = Boolean(venues.tavern_bar || venues.hearth_cafe);
  const hasActiveEnterprise = Boolean(raw?.enterprises?.some((e) => e.active));
  const edictMods = getActiveEdictModifiers(state);
  const hasFestivalCharter = edictMods.activeEdicts.includes('festival_charter');

  if (state.day < 4 && !hasActiveEnterprise) {
    return {
      skipped: true,
      reason: 'early_days_guard',
      openedEnterprises: [],
      restockedCount: 0,
      craftedUnits: 0,
      patronsServed: 0,
      silverTransferred: 0,
    };
  }

  if (!hasVenue && !hasActiveEnterprise && !hasFestivalCharter) {
    return {
      skipped: true,
      reason: 'no_social_venue_or_enterprise',
      openedEnterprises: [],
      restockedCount: 0,
      craftedUnits: 0,
      patronsServed: 0,
      silverTransferred: 0,
    };
  }

  const store = getCivicPolitics16State(state);
  const livingAtCamp = state.pawns
    .filter((p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p))
    .sort((a, b) => a.id.localeCompare(b.id));
  const pop = livingAtCamp.length;

  const openedEnterprises: PrivateEnterprise[] = [];
  let restockedCount = 0;
  let craftedUnits = 0;
  let patronsServed = 0;
  let silverTransferred = 0;

  // 1. Organic opening of Tavern / Hearth Cafe enterprises (day >= 4, surplus meals >= pop * 3)
  if (state.day >= 4 && pop >= 1 && Math.floor(state.resources.meal ?? 0) >= pop * 3) {
    const eligibleAdults = livingAtCamp.filter((p) => getLifeStageBoundaries(p).canHoldCivicOffice);

    for (const venueType of ['tavern_bar', 'hearth_cafe'] as const) {
      const loc = venues[venueType];
      if (!loc || eligibleAdults.length === 0) continue;

      const hasKind = store.enterprises.some((e) => {
        if (!e.active) return false;
        if (venueType === 'hearth_cafe') return e.venueType === 'hearth_cafe';
        return e.venueType === 'tavern_bar' || (!e.venueType && e.kind === 'tavern');
      });
      if (hasKind) continue;

      const ownedIds = new Set(store.enterprises.filter((e) => e.active).map((e) => e.proprietorId));
      const ranked = eligibleAdults
        .slice()
        .sort(
          (a, b) =>
            scoreEnterpriseProprietor(state, b, ownedIds.has(b.id)) -
              scoreEnterpriseProprietor(state, a, ownedIds.has(a.id)) ||
            a.id.localeCompare(b.id)
        );
      const proprietor = ranked[0];
      if (!proprietor) continue;

      // Strict silver conservation: fund startup capital from proprietor's real purse
      // and/or modest colony charter surplus (above 20Ag treasury reserve). NEVER mint silver!
      const targetCapital = 18;
      const minCapital = 8;
      const purse = getPatronSilver(state, proprietor.id);
      const fromPurse = Math.min(targetCapital, purse);
      const treasurySurplus = Math.max(0, Math.floor(state.resources.silver ?? 0) - 20);
      const fromCharter = Math.min(targetCapital - fromPurse, treasurySurplus);
      const startupCapital = fromPurse + fromCharter;

      if (startupCapital < minCapital) continue;

      if (fromPurse > 0) adjustPatronSilver(state, proprietor.id, -fromPurse);
      if (fromCharter > 0) state.resources.silver = Math.max(0, state.resources.silver - fromCharter);

      const opened = openPrivateEnterprise(state, {
        proprietorId: proprietor.id,
        name: formatOrganicEnterpriseName(proprietor.name, venueType),
        kind: 'tavern',
        venueType,
        location: loc,
        startingSilver: startupCapital,
      });
      if (opened.ok && opened.enterprise) {
        openedEnterprises.push(opened.enterprise);
        silverTransferred += startupCapital;
        setSpeechBubble(proprietor, '🏮', state.gameTime, 4.5, `${opened.enterprise.name} is open!`);
      } else {
        // Roll back any deducted capital if opening unexpectedly failed
        if (fromPurse > 0) adjustPatronSilver(state, proprietor.id, fromPurse);
        if (fromCharter > 0) state.resources.silver += fromCharter;
      }
    }
  }

  // 2. Organic daily restocking, crafting & real-silver patron service
  const potentialPatrons = state.pawns
    .filter(
      (p) =>
        !p.dead &&
        !p.downed &&
        isAtCamp(p) &&
        (p.faction === 'colony' || p.faction === 'visitor' || p.faction === 'trader')
    )
    .sort((a, b) => a.id.localeCompare(b.id));

  for (const ent of store.enterprises) {
    if (!ent.active) continue;
    const cap = checkOwnerCapability(state, ent.proprietorId);
    if (!cap.capable) continue;

    const good: EnterpriseGoodKind =
      ent.venueType === 'hearth_cafe'
        ? 'hearth_supper'
        : ent.kind === 'workshop_shop'
          ? 'crafted_tool'
          : ent.kind === 'herbal_stall'
            ? 'herbal_tonic'
            : 'spiced_brew';
    const recipe = ENTERPRISE_RECIPES[good];

    // Restock private ingredients strictly from colony surplus (silver -> colony treasury)
    if ((ent.stock[good] ?? 0) < 2) {
      const req: Partial<Record<EnterpriseIngredientKey, number>> = {};
      for (const [ingKey, perBatch] of Object.entries(recipe.ingredients) as Array<
        [EnterpriseIngredientKey, number]
      >) {
        const deficit = Math.max(0, perBatch * 2 - (ent.ingredients[ingKey] ?? 0));
        if (deficit > 0) req[ingKey] = deficit;
      }
      if (Object.keys(req).length > 0) {
        const restock = restockEnterpriseFromSurplus(state, ent.id, req);
        if (restock.ok) {
          restockedCount += 1;
          silverTransferred += restock.silverPaidToColony;
        }
      }

      // Craft up to 2 batches using owned private ingredients
      let craftable = 2;
      for (const [ingKey, perBatch] of Object.entries(recipe.ingredients) as Array<
        [EnterpriseIngredientKey, number]
      >) {
        craftable = Math.min(craftable, Math.floor((ent.ingredients[ingKey] ?? 0) / perBatch));
      }
      if (craftable > 0 && ent.toolsDurability >= 15) {
        const produced = produceEnterpriseStock(state, ent.id, good, craftable);
        if (produced.ok) craftedUnits += produced.produced;
      }
    }

    // Serve up to 2 paying patrons with real private silver (strict conservation, cash only)
    let servedHere = 0;
    for (const patron of potentialPatrons) {
      if (servedHere >= 2 || (ent.stock[good] ?? 0) < 1) break;
      if (patron.id === ent.proprietorId) continue;
      if (recipe.adultOnly && !getLifeStageBoundaries(patron).canRomanceOrMarry) continue;
      if (getPatronSilver(state, patron.id) < recipe.defaultPriceSilver) continue;

      const sale = serveEnterprisePatron(state, ent.id, patron.id, good, { allowTab: false });
      if (sale.ok) {
        servedHere += 1;
        patronsServed += 1;
        silverTransferred += sale.silverPaid;
      }
    }
  }

  // 3. Organic scheduled frontier festivals (only when social venue or Festival Charter is active)
  let festivalTriggered: ColonyFestivalRecord | undefined;
  if (options?.allowAutoFestival !== false && (hasVenue || hasFestivalCharter)) {
    const elig = canHoldColonyFestival(state);
    if (elig.allowed) {
      const defeated = state.stats?.raidersDefeated ?? 0;
      const prevDefeated = store.lastVictoryToastRaidersDefeated ?? 0;
      const dayInSeason = ((Math.max(1, state.day) - 1) % DAYS_PER_SEASON) + 1;

      let scheduledKind: ColonyFestivalKind | null = null;
      if (defeated > prevDefeated) {
        scheduledKind = 'victory_toast';
      } else if (state.season === 'autumn' && dayInSeason === DAYS_PER_SEASON) {
        scheduledKind = 'harvest_feast';
      } else if (state.season === 'winter' && dayInSeason === Math.ceil(DAYS_PER_SEASON / 2)) {
        scheduledKind = 'winter_hearth';
      } else if (state.day >= 12 && state.day % 12 === 0) {
        scheduledKind = 'founding_day';
      }

      if (scheduledKind) {
        const fest = triggerColonyFestival(state, scheduledKind);
        if (fest.ok && fest.festival) {
          festivalTriggered = fest.festival;
          if (scheduledKind === 'victory_toast') {
            store.lastVictoryToastRaidersDefeated = defeated;
          }
        }
      }
    }
  }

  store.lastOrganicEnterpriseDay = state.day;
  if (store.enterpriseLedger.length > 48) {
    store.enterpriseLedger.splice(0, store.enterpriseLedger.length - 48);
  }

  return {
    skipped: false,
    reason: 'stepped',
    openedEnterprises,
    restockedCount,
    craftedUnits,
    patronsServed,
    silverTransferred,
    festivalTriggered,
  };
}

// ============================================================================
// 5D. Public Hearth Assemblies & Rumor/Debt Dispute Hearings (Wave 19)
// ============================================================================

const HEARING_RULING_LABELS: Record<PublicHearingRuling, string> = {
  forgive_and_reconcile: 'Forgive & Reconcile',
  fine_and_restitution: 'Fine & Restitution',
  public_censure: 'Public Censure',
};

const HEARING_DISPUTE_LABELS: Record<PublicHearingDisputeKind, string> = {
  debt_dispute: 'Unpaid Debt',
  rumor_dispute: 'Camp Rumor',
  camp_tension: 'Camp Tension',
};

function isValidPublicHearingRuling(value: unknown): value is PublicHearingRuling {
  return (
    value === 'forgive_and_reconcile' ||
    value === 'fine_and_restitution' ||
    value === 'public_censure'
  );
}

function isValidPublicHearingDisputeKind(value: unknown): value is PublicHearingDisputeKind {
  return value === 'debt_dispute' || value === 'rumor_dispute' || value === 'camp_tension';
}

function peekOpinion(state: GameState, aId: string, bId: string): number {
  const val = state.relationships?.[aId]?.[bId]?.opinion;
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

function peekPawnStress(pawn: Pawn): number {
  const val = pawn.psych?.stress;
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

function peekCivicAuthority(state: GameState): number {
  const raw = (state as GameStateWithCivicPolitics16).civicPolitics16;
  const val = raw?.civicAuthority;
  return typeof val === 'number' && Number.isFinite(val) ? clamp(Math.round(val), 0, 100) : DEFAULT_CIVIC_AUTHORITY;
}

function peekHearingCooldownRemaining(state: GameState): number {
  const raw = (state as GameStateWithCivicPolitics16).civicPolitics16;
  if (!raw || typeof raw.lastHearingDay !== 'number' || !Number.isFinite(raw.lastHearingDay)) {
    return 0;
  }
  const day = Math.max(1, Math.floor(state.day || 1));
  const elapsed = day - Math.floor(raw.lastHearingDay);
  if (elapsed < 0) return 0;
  return Math.max(0, PUBLIC_HEARING_COOLDOWN_DAYS - elapsed);
}

function resolveHearingVenueLabel(state: GameState): string {
  const raw = (state as GameStateWithCivicPolitics16).civicPolitics16;
  const activeEnt = raw?.enterprises?.find((e) => e?.active && e.name);
  if (activeEnt) return activeEnt.name;

  const venues = findBuiltSocialVenues(state);
  if (venues.tavern_bar) return 'Lantern Tavern';
  if (venues.hearth_cafe) return 'Hearth Cafe';

  if (Array.isArray(state.tiles)) {
    for (let y = 0; y < state.tiles.length; y++) {
      const row = state.tiles[y];
      if (!row) continue;
      for (let x = 0; x < row.length; x++) {
        if (row[x]?.structure?.type === 'table') return 'Assembly Hall';
      }
    }
  }
  return 'Campfire Hearth';
}

function findPresiderPawn(state: GameState, excludeIds: Set<string>): Pawn | undefined {
  const living = (state.pawns ?? [])
    .filter((p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p) && !excludeIds.has(p.id))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (living.length === 0) return undefined;
  if (state.mayorId) {
    const mayor = living.find((p) => p.id === state.mayorId);
    if (mayor) return mayor;
  }
  return living[0];
}

/**
 * Pure read-only scanner for the highest-priority active camp debt, rumor, or tension dispute
 * eligible for a Public Hearth Assembly hearing. Never mutates or allocates state.
 */
export function findActivePublicHearingCase(
  state: GameState,
  subjectPawnId?: string
): PublicHearingCase | null {
  const livingAtCamp = (state.pawns ?? [])
    .filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (livingAtCamp.length < 2) return null;

  const byId = new Map<string, Pawn>();
  for (const p of livingAtCamp) byId.set(p.id, p);

  if (subjectPawnId && !byId.has(subjectPawnId)) {
    return null;
  }

  const venueLabel = resolveHearingVenueLabel(state);
  const civic = (state as GameStateWithCivicPolitics16).civicPolitics16;
  const society = (state as GameState & { societyLegacy16?: SocietyLegacy16State }).societyLegacy16;

  // Priority 1: Open or defaulted patronage debt at a tavern/enterprise
  if (Array.isArray(civic?.patronageDebts)) {
    for (const debt of civic.patronageDebts) {
      if (!debt || (debt.status !== 'open' && debt.status !== 'defaulted')) continue;
      if (subjectPawnId && debt.debtorId !== subjectPawnId) continue;
      const debtor = byId.get(debt.debtorId);
      if (!debtor) continue;
      const creditor = byId.get(debt.creditorId);
      const amount = Math.max(1, wholeNonNeg(debt.amountSilver));
      return {
        disputeKind: 'debt_dispute',
        subjectPawnId: debtor.id,
        subjectName: debtor.name,
        counterpartyPawnId: creditor?.id,
        counterpartyName: creditor?.name,
        venueLabel,
        headline: creditor
          ? `Unpaid Tab: ${debtor.name} owes ${creditor.name} ${amount} silver`
          : `Unpaid Tab: ${debtor.name} owes ${amount} silver`,
        detail: creditor
          ? `${debtor.name} has an unsettled ${amount}-silver tab with ${creditor.name} awaiting a hearth ruling.`
          : `${debtor.name} carries an unsettled ${amount}-silver tab awaiting a hearth ruling.`,
        suggestedFineSilver: Math.max(2, Math.min(20, amount)),
        sourceDebtId: debt.id,
      };
    }
  }

  // Priority 2: Active negative rumor / opinion claim
  if (Array.isArray(society?.opinionClaims)) {
    for (const claim of society.opinionClaims) {
      if (!claim || (claim.status !== 'active' && claim.status !== 'contested')) continue;
      if (typeof claim.valence !== 'number' || claim.valence >= 0) continue;
      const originPawn = byId.get(claim.originActorId);
      const targetPawn = byId.get(claim.targetId);
      if (!originPawn && !targetPawn) continue;

      let subject: Pawn | undefined;
      let counterparty: Pawn | undefined;
      if (subjectPawnId) {
        if (originPawn?.id === subjectPawnId) {
          subject = originPawn;
          counterparty = targetPawn && targetPawn.id !== subject.id ? targetPawn : undefined;
        } else if (targetPawn?.id === subjectPawnId) {
          subject = targetPawn;
          counterparty = originPawn && originPawn.id !== subject.id ? originPawn : undefined;
        } else {
          continue;
        }
      } else {
        subject = originPawn ?? targetPawn;
        counterparty =
          subject && targetPawn && targetPawn.id !== subject.id
            ? targetPawn
            : subject && originPawn && originPawn.id !== subject.id
              ? originPawn
              : undefined;
      }

      if (!subject) continue;
      return {
        disputeKind: 'rumor_dispute',
        subjectPawnId: subject.id,
        subjectName: subject.name,
        counterpartyPawnId: counterparty?.id,
        counterpartyName: counterparty?.name,
        venueLabel,
        headline: counterparty
          ? `Rumor Dispute: ${subject.name} and ${counterparty.name}`
          : `Camp Rumor Involving ${subject.name}`,
        detail: counterparty
          ? `Bitter gossip between ${subject.name} and ${counterparty.name} is dividing camp spirits.`
          : `Unsettled camp rumors centered on ${subject.name} need a public hearth answer.`,
        suggestedFineSilver: 6,
        sourceClaimId: claim.id,
      };
    }
  }

  // Priority 3: Active betrayal retaliation or unresolved labor dispute
  if (Array.isArray(civic?.retaliationEvents)) {
    for (const ret of civic.retaliationEvents) {
      if (!ret || !ret.active) continue;
      if (subjectPawnId && ret.offenderId !== subjectPawnId) continue;
      const offender = byId.get(ret.offenderId);
      if (!offender) continue;
      const victim = byId.get(ret.victimId);
      return {
        disputeKind: 'camp_tension',
        subjectPawnId: offender.id,
        subjectName: offender.name,
        counterpartyPawnId: victim?.id,
        counterpartyName: victim?.name,
        venueLabel,
        headline: victim
          ? `Broken Trust: ${offender.name} and ${victim.name}`
          : `Camp Grievance Against ${offender.name}`,
        detail: victim
          ? `${victim.name} demands accountability from ${offender.name} before the whole camp.`
          : `Colonists call for a hearth ruling to settle grievances involving ${offender.name}.`,
        suggestedFineSilver: 8,
        sourceRetaliationId: ret.id,
      };
    }
  }

  if (Array.isArray(society?.laborDisputes)) {
    for (const disp of society.laborDisputes) {
      if (!disp || disp.stage === 'resolved') continue;
      if (subjectPawnId && disp.spokespersonId !== subjectPawnId) continue;
      const spoke = byId.get(disp.spokespersonId);
      if (!spoke) continue;
      const peer = livingAtCamp.find((p) => p.id !== spoke.id);
      return {
        disputeKind: 'camp_tension',
        subjectPawnId: spoke.id,
        subjectName: spoke.name,
        counterpartyPawnId: peer?.id,
        counterpartyName: peer?.name,
        venueLabel,
        headline: `Workforce Dispute Led by ${spoke.name}`,
        detail: `${spoke.name} has brought a heated camp grievance before the hearth assembly.`,
        suggestedFineSilver: Math.max(4, Math.min(12, wholeNonNeg(disp.requiredSilverCost) || 6)),
        sourceDisputeId: disp.id,
      };
    }
  }

  // Priority 4: Interpersonal friction (opinion <= -10) or high personal stress/tension
  let worstPair: { a: Pawn; b: Pawn; opinion: number } | null = null;
  const candidates = subjectPawnId ? [byId.get(subjectPawnId)!] : livingAtCamp;
  for (const a of candidates) {
    for (const b of livingAtCamp) {
      if (a.id === b.id) continue;
      const op = Math.min(peekOpinion(state, a.id, b.id), peekOpinion(state, b.id, a.id));
      if (op <= -10 && (!worstPair || op < worstPair.opinion)) {
        worstPair = { a, b, opinion: op };
      }
    }
  }

  if (worstPair) {
    return {
      disputeKind: 'camp_tension',
      subjectPawnId: worstPair.a.id,
      subjectName: worstPair.a.name,
      counterpartyPawnId: worstPair.b.id,
      counterpartyName: worstPair.b.name,
      venueLabel,
      headline: `Camp Friction: ${worstPair.a.name} and ${worstPair.b.name}`,
      detail: `Sharp words between ${worstPair.a.name} and ${worstPair.b.name} have soured the mood around camp.`,
      suggestedFineSilver: 6,
    };
  }

  // Elevated stress / low mood / recent negative social memory
  let stressedSubject: Pawn | null = null;
  let maxTensionScore = 0;
  for (const pawn of candidates) {
    const stress = peekPawnStress(pawn);
    const hasNegMem = Boolean(
      pawn.memories?.some(
        (m) =>
          m.kind === 'insult' ||
          m.kind === 'social_fight' ||
          m.kind === 'betrayal' ||
          m.kind === 'broken_promise'
      )
    );
    const stressThreshold = subjectPawnId ? 35 : 45;
    const moodThreshold = subjectPawnId ? 52 : 45;
    if (stress >= stressThreshold || pawn.mood <= moodThreshold || hasNegMem) {
      const score = stress + Math.max(0, 60 - pawn.mood) + (hasNegMem ? 20 : 0);
      if (score > maxTensionScore) {
        maxTensionScore = score;
        stressedSubject = pawn;
      }
    }
  }

  if (stressedSubject) {
    const peer = livingAtCamp
      .filter((p) => p.id !== stressedSubject!.id)
      .sort(
        (a, b) =>
          peekOpinion(state, stressedSubject!.id, a.id) - peekOpinion(state, stressedSubject!.id, b.id) ||
          a.id.localeCompare(b.id)
      )[0];
    return {
      disputeKind: 'camp_tension',
      subjectPawnId: stressedSubject.id,
      subjectName: stressedSubject.name,
      counterpartyPawnId: peer?.id,
      counterpartyName: peer?.name,
      venueLabel,
      headline: `Hearth Tension Around ${stressedSubject.name}`,
      detail: `${stressedSubject.name} has been on edge in camp and needs a clear public settlement.`,
      suggestedFineSilver: 5,
    };
  }

  return null;
}

/**
 * Convenes a Public Hearth Assembly to resolve an active camp tension, rumor, or debt dispute.
 * Enforces 4-day cooldown, strict zero-sum silver conservation, bounded history (<= 6), and
 * crisp 100% English narratives with zero raw internal IDs.
 */
export function convenePublicHearing(
  state: GameState,
  ruling: PublicHearingRuling,
  subjectPawnId?: string
): ConvenePublicHearingResult {
  const currentAuthority = peekCivicAuthority(state);
  const cooldownRemaining = peekHearingCooldownRemaining(state);

  if (!isValidPublicHearingRuling(ruling)) {
    return {
      ok: false,
      reason: 'invalid_ruling',
      cooldownRemainingDays: cooldownRemaining,
      civicAuthority: currentAuthority,
    };
  }

  const livingAtCamp = (state.pawns ?? [])
    .filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (livingAtCamp.length < 2) {
    return {
      ok: false,
      reason: 'insufficient_colonists',
      cooldownRemainingDays: cooldownRemaining,
      civicAuthority: currentAuthority,
    };
  }

  if (cooldownRemaining > 0) {
    return {
      ok: false,
      reason: 'hearing_cooldown',
      cooldownRemainingDays: cooldownRemaining,
      civicAuthority: currentAuthority,
    };
  }

  if (subjectPawnId && !livingAtCamp.some((p) => p.id === subjectPawnId)) {
    return {
      ok: false,
      reason: 'invalid_subject',
      cooldownRemainingDays: 0,
      civicAuthority: currentAuthority,
    };
  }

  const hearingCase = findActivePublicHearingCase(state, subjectPawnId);
  if (!hearingCase) {
    return {
      ok: false,
      reason: 'no_active_dispute',
      cooldownRemainingDays: 0,
      civicAuthority: currentAuthority,
    };
  }

  const subject = findPawn(state, hearingCase.subjectPawnId)!;
  const counterparty = hearingCase.counterpartyPawnId
    ? findPawn(state, hearingCase.counterpartyPawnId)
    : undefined;
  const presider = findPresiderPawn(
    state,
    new Set([subject.id, ...(counterparty ? [counterparty.id] : [])])
  ) ?? counterparty;
  const witnesses = livingAtCamp.filter((p) => p.id !== subject.id);

  const store = getCivicPolitics16State(state);
  const society = (state as GameState & { societyLegacy16?: SocietyLegacy16State }).societyLegacy16;
  const traditionMods = getColonyTraditionModifiers(state);
  const recordId = nextId(store, 'hear');
  const prevAuthority = peekCivicAuthority(state);

  let silverTransferred = 0;
  let civicAuthorityDelta = 0;
  let opinionDelta = 0;
  let stressDelta = 0;
  let narrative = '';

  const linkedDebt = hearingCase.sourceDebtId
    ? store.patronageDebts.find((d) => d.id === hearingCase.sourceDebtId)
    : undefined;
  const linkedEnterprise = linkedDebt
    ? store.enterprises.find((e) => e.id === linkedDebt.enterpriseId)
    : undefined;
  const linkedClaim =
    hearingCase.sourceClaimId && Array.isArray(society?.opinionClaims)
      ? society.opinionClaims.find((c) => c.id === hearingCase.sourceClaimId)
      : undefined;
  const linkedRetaliation = hearingCase.sourceRetaliationId
    ? store.retaliationEvents.find((r) => r.id === hearingCase.sourceRetaliationId)
    : undefined;
  const linkedLaborDispute =
    hearingCase.sourceDisputeId && Array.isArray(society?.laborDisputes)
      ? society.laborDisputes.find((d) => d.id === hearingCase.sourceDisputeId)
      : undefined;

  if (ruling === 'forgive_and_reconcile') {
    const opinionGain = 12 + traditionMods.bondGainBonus;
    const stressRelief = 12 + traditionMods.stressReliefBonus;
    civicAuthorityDelta = -4;
    opinionDelta = opinionGain;
    stressDelta = -stressRelief;

    if (counterparty && counterparty.id !== subject.id) {
      adjustRelation(state, subject.id, counterparty.id, opinionGain, true);
      applyPawnStress(state, counterparty, -Math.round(stressRelief * 0.75), 'Hearth reconciliation');
      upsertThought(
        counterparty,
        'hearth_hearing_reconciled',
        'Reconciled at hearth assembly',
        4,
        SECONDS_PER_DAY * 2,
        state.gameTime
      );
      counterparty.mood = clamp(counterparty.mood + 4, 0, 100);
      addPawnMemory(state, counterparty, {
        kind: 'reciprocity',
        eventId: recordId,
        otherId: subject.id,
        otherName: subject.name,
        moodDelta: 4,
        opinionDelta: opinionGain,
        summary: `Made peace with ${subject.name} during the hearth hearing at ${hearingCase.venueLabel}.`,
      });
    } else if (presider && presider.id !== subject.id) {
      adjustRelation(state, subject.id, presider.id, opinionGain, true);
    }

    applyPawnStress(state, subject, -stressRelief, 'Hearth reconciliation');
    upsertThought(
      subject,
      'hearth_hearing_reconciled',
      'Forgiven at hearth assembly',
      5,
      SECONDS_PER_DAY * 2,
      state.gameTime
    );
    subject.mood = clamp(subject.mood + 5, 0, 100);
    setSpeechBubble(subject, '🤝', state.gameTime, 4.5, 'Let us put this behind us.');
    addPawnMemory(state, subject, {
      kind: 'reciprocity',
      eventId: recordId,
      otherId: counterparty?.id ?? presider?.id,
      otherName: counterparty?.name ?? presider?.name,
      moodDelta: 5,
      opinionDelta: opinionGain,
      summary: counterparty
        ? `Reconciled with ${counterparty.name} at ${hearingCase.venueLabel} on Day ${state.day}.`
        : `Cleared the air before the colony at ${hearingCase.venueLabel} on Day ${state.day}.`,
    });

    if (linkedDebt && (linkedDebt.status === 'open' || linkedDebt.status === 'defaulted')) {
      linkedDebt.status = 'forgiven';
      linkedDebt.settledDay = state.day;
      store.enterpriseLedger.push({
        id: nextId(store, 'enttx'),
        enterpriseId: linkedDebt.enterpriseId,
        day: state.day,
        kind: 'debt_forgiven',
        actorId: subject.id,
        otherId: linkedDebt.creditorId,
        silverAmount: 0,
        note: `Hearth assembly forgave ${subject.name}'s unpaid tab.`,
      });
    }
    if (linkedClaim) linkedClaim.status = 'refuted';
    if (linkedRetaliation) linkedRetaliation.active = false;
    if (linkedLaborDispute) {
      linkedLaborDispute.severity = Math.max(0, linkedLaborDispute.severity - 25);
      if (linkedLaborDispute.severity <= 20) {
        linkedLaborDispute.stage = 'resolved';
        linkedLaborDispute.resolvedDay = state.day;
      }
    }

    narrative = counterparty
      ? `At ${hearingCase.venueLabel}, the colony chose reconciliation between ${subject.name} and ${counterparty.name}, easing tension at a small cost to discipline.`
      : `At ${hearingCase.venueLabel}, the colony forgave ${subject.name} and eased camp tension, accepting a slight dip in civic order.`;
  } else if (ruling === 'fine_and_restitution') {
    const targetFine = Math.max(2, Math.min(20, hearingCase.suggestedFineSilver));
    const offenderPurse = getPatronSilver(state, subject.id);

    // STRICT ZERO-SUM SILVER TRANSFER: never mints or destroys silver!
    if (offenderPurse > 0) {
      const paid = Math.min(targetFine, offenderPurse);
      adjustPatronSilver(state, subject.id, -paid);
      if (linkedEnterprise) {
        linkedEnterprise.privateSilver += paid;
        linkedEnterprise.totalRevenueSilver += paid;
      } else if (counterparty && counterparty.id !== subject.id) {
        adjustPatronSilver(state, counterparty.id, paid);
      } else {
        state.resources.silver = Math.floor(state.resources.silver ?? 0) + paid;
      }
      silverTransferred = paid;
    } else if (
      (linkedEnterprise || (counterparty && counterparty.id !== subject.id)) &&
      Math.floor(state.resources.silver ?? 0) > 0
    ) {
      // Colony ledger advances restitution directly from treasury to harmed party (zero-sum)
      const fromTreasury = Math.min(targetFine, Math.floor(state.resources.silver ?? 0));
      state.resources.silver = Math.floor(state.resources.silver ?? 0) - fromTreasury;
      if (linkedEnterprise) {
        linkedEnterprise.privateSilver += fromTreasury;
        linkedEnterprise.totalRevenueSilver += fromTreasury;
      } else if (counterparty) {
        adjustPatronSilver(state, counterparty.id, fromTreasury);
      }
      silverTransferred = fromTreasury;
    } else {
      silverTransferred = 0;
    }

    civicAuthorityDelta = 6;
    opinionDelta = -6;
    stressDelta = 5;

    if (counterparty && counterparty.id !== subject.id) {
      adjustRelation(state, subject.id, counterparty.id, -6, false);
      adjustRelation(state, counterparty.id, presider?.id ?? subject.id, 4, false);
    } else if (presider && presider.id !== subject.id) {
      adjustRelation(state, subject.id, presider.id, -6, false);
    }

    applyPawnStress(state, subject, 5, 'Fined at hearth assembly');
    upsertThought(
      subject,
      'hearth_hearing_fined',
      'Fined at hearth assembly',
      -4,
      SECONDS_PER_DAY * 2,
      state.gameTime
    );
    subject.mood = clamp(subject.mood - 4, 0, 100);
    setSpeechBubble(subject, '🪙', state.gameTime, 4.5, 'Fine paid. Let it be settled.');
    addPawnMemory(state, subject, {
      kind: 'insult',
      eventId: recordId,
      otherId: counterparty?.id ?? presider?.id,
      otherName: counterparty?.name ?? presider?.name,
      moodDelta: -4,
      opinionDelta: -6,
      summary:
        silverTransferred > 0
          ? `Ordered to pay ${silverTransferred} silver in restitution at ${hearingCase.venueLabel} on Day ${state.day}.`
          : `Ordered to make restitution at ${hearingCase.venueLabel} on Day ${state.day}.`,
    });

    if (linkedDebt && (linkedDebt.status === 'open' || linkedDebt.status === 'defaulted')) {
      if (silverTransferred >= linkedDebt.amountSilver) {
        linkedDebt.status = 'settled';
        linkedDebt.settledDay = state.day;
      } else if (silverTransferred > 0) {
        linkedDebt.amountSilver = Math.max(1, linkedDebt.amountSilver - silverTransferred);
      }
      store.enterpriseLedger.push({
        id: nextId(store, 'enttx'),
        enterpriseId: linkedDebt.enterpriseId,
        day: state.day,
        kind: 'debt_settled',
        actorId: subject.id,
        otherId: linkedDebt.creditorId,
        silverAmount: silverTransferred,
        note: `Hearth restitution transferred ${silverTransferred} silver for ${subject.name}'s tab.`,
      });
    }
    if (linkedClaim) linkedClaim.status = 'refuted';
    if (linkedRetaliation) linkedRetaliation.active = false;
    if (linkedLaborDispute) {
      linkedLaborDispute.stage = 'resolved';
      linkedLaborDispute.resolvedDay = state.day;
    }

    narrative =
      silverTransferred > 0
        ? counterparty
          ? `At ${hearingCase.venueLabel}, ${subject.name} was ordered to settle ${silverTransferred} silver in restitution for ${counterparty.name}, restoring civic order.`
          : `At ${hearingCase.venueLabel}, ${subject.name} paid ${silverTransferred} silver into the colony ledger in restitution, restoring civic order.`
        : `At ${hearingCase.venueLabel}, ${subject.name} was bound to restitution service with no silver available to transfer, restoring civic order.`;
  } else {
    // public_censure
    civicAuthorityDelta = 8;
    opinionDelta = -10;
    stressDelta = 10;

    if (presider && presider.id !== subject.id) {
      adjustRelation(state, subject.id, presider.id, -10, false);
    }
    if (counterparty && counterparty.id !== subject.id) {
      adjustRelation(state, subject.id, counterparty.id, -8, false);
    }

    for (const witness of witnesses.slice(0, 8)) {
      if (presider && witness.id !== presider.id) {
        adjustRelation(state, witness.id, presider.id, 5, false);
      }
      adjustRelation(state, witness.id, subject.id, -4, false);
      upsertThought(
        witness,
        'hearth_hearing_order_upheld',
        'Order upheld at hearth assembly',
        2,
        SECONDS_PER_DAY * 2,
        state.gameTime
      );
      witness.mood = clamp(witness.mood + 2, 0, 100);
      if (society?.profiles?.[witness.id]) {
        society.profiles[witness.id].loyaltyToLeader = clamp(
          society.profiles[witness.id].loyaltyToLeader + 4,
          -100,
          100
        );
      }
    }

    if (society) {
      society.justiceReputation = clamp(society.justiceReputation + 3, 0, 100);
      for (const hh of Object.values(society.households)) {
        if (!hh.memberIds.includes(subject.id)) {
          hh.trustInLeadership = clamp(hh.trustInLeadership + 4, -100, 100);
        }
      }
    }

    applyPawnStress(state, subject, 10, 'Public censure at hearth assembly');
    upsertThought(
      subject,
      'hearth_hearing_censured',
      'Publicly censured at hearth assembly',
      -8,
      SECONDS_PER_DAY * 2,
      state.gameTime
    );
    subject.mood = clamp(subject.mood - 8, 0, 100);
    setSpeechBubble(subject, '😣', state.gameTime, 5.0, 'You did not have to shame me in public.');
    addPawnMemory(state, subject, {
      kind: 'insult',
      eventId: recordId,
      otherId: presider?.id ?? counterparty?.id,
      otherName: presider?.name ?? counterparty?.name,
      moodDelta: -8,
      opinionDelta: -10,
      summary: `Publicly censured before ${witnesses.length} colonists at ${hearingCase.venueLabel} on Day ${state.day}.`,
    });

    if (linkedClaim) linkedClaim.status = 'refuted';
    if (linkedRetaliation) linkedRetaliation.active = false;
    if (linkedLaborDispute) {
      linkedLaborDispute.stage = 'resolved';
      linkedLaborDispute.resolvedDay = state.day;
    }

    narrative = `At ${hearingCase.venueLabel}, the assembly issued a public censure against ${subject.name}, strengthening leadership trust among ${witnesses.length} witnesses while leaving ${subject.name} stung.`;
  }

  const civicAuthorityAfter = clamp(prevAuthority + civicAuthorityDelta, 0, 100);
  store.civicAuthority = civicAuthorityAfter;
  store.lastHearingDay = state.day;

  const record: PublicHearingRecord = {
    id: recordId,
    day: state.day,
    ruling,
    disputeKind: hearingCase.disputeKind,
    subjectPawnId: subject.id,
    subjectName: subject.name,
    ...(counterparty ? { counterpartyPawnId: counterparty.id, counterpartyName: counterparty.name } : {}),
    venueLabel: hearingCase.venueLabel,
    silverTransferred,
    civicAuthorityDelta,
    civicAuthorityAfter,
    opinionDelta,
    stressDelta,
    witnessCount: witnesses.length,
    narrative,
  };

  if (!Array.isArray(store.hearingHistory)) store.hearingHistory = [];
  store.hearingHistory.push(record);
  if (store.hearingHistory.length > MAX_HEARING_HISTORY) {
    store.hearingHistory.splice(0, store.hearingHistory.length - MAX_HEARING_HISTORY);
  }
  if (store.enterpriseLedger.length > 48) {
    store.enterpriseLedger.splice(0, store.enterpriseLedger.length - 48);
  }

  const announcer = presider ?? subject;
  announce(state, {
    actor: announcer,
    category: 'house',
    title: `Hearth Hearing: ${HEARING_RULING_LABELS[ruling]}`,
    text: narrative,
    plan: recordId,
  });

  return {
    ok: true,
    reason: `${HEARING_RULING_LABELS[ruling]} ruling recorded.`,
    cooldownRemainingDays: PUBLIC_HEARING_COOLDOWN_DAYS,
    hearing: record,
    civicAuthority: civicAuthorityAfter,
  };
}

/**
 * Daily helper that organically checks Colony Cultural Tradition milestone readiness,
 * applies ongoing tradition tradeoffs once per day, and surfaces hearth hearing opportunities
 * without bloating saves on quiet colonies.
 */
export function stepCulturalTraditionsAndHearings(
  state: GameState,
  options?: { force?: boolean }
): CulturalTraditionsAndHearingsStepResult {
  const raw = (state as GameStateWithCivicPolitics16).civicPolitics16;
  const activeTraditions = getActiveColonyTraditions(state);
  const statuses = getAllColonyTraditionStatuses(state);
  const readyTraditions = statuses.filter((s) => s.canAdopt).map((s) => s.id);
  const hearingOpportunity = findActivePublicHearingCase(state);
  const cooldownRemainingDays = peekHearingCooldownRemaining(state);
  const hearingReady = Boolean(hearingOpportunity && cooldownRemainingDays === 0);

  if (!options?.force && raw?.lastCultureStepDay === state.day) {
    return {
      skipped: true,
      reason: 'already_stepped_today',
      activeTraditions,
      readyTraditions,
      newlyUnlockedTraditions: [],
      hearingOpportunity,
      hearingReady,
      cooldownRemainingDays,
      announcementsEmitted: 0,
    };
  }

  const traditionMods = getColonyTraditionModifiers(state);
  const notifiedSet = new Set<ColonyTraditionId>(
    Array.isArray(raw?.readyTraditionNotified) ? raw.readyTraditionNotified : []
  );
  const newlyUnlockedTraditions = readyTraditions.filter((id) => !notifiedSet.has(id));
  const shouldEmitHearingNotice =
    hearingReady &&
    (raw?.pendingHearingNoticeDay === undefined || state.day - raw.pendingHearingNoticeDay >= 3);
  const hasDailyTraditionStress = traditionMods.dailyStressDelta > 0;

  // Avoid allocating civicPolitics16 on calm early colonies with nothing to record or notify
  if (
    !raw &&
    newlyUnlockedTraditions.length === 0 &&
    !shouldEmitHearingNotice &&
    !hasDailyTraditionStress
  ) {
    return {
      skipped: false,
      reason: 'calm_no_alloc',
      activeTraditions,
      readyTraditions,
      newlyUnlockedTraditions: [],
      hearingOpportunity,
      hearingReady,
      cooldownRemainingDays,
      announcementsEmitted: 0,
    };
  }

  const store = getCivicPolitics16State(state);
  store.lastCultureStepDay = state.day;

  let announcementsEmitted = 0;
  const speaker = state.pawns.find((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));

  // Surface newly unlocked traditions (bounded notification ledger <= 4)
  if (newlyUnlockedTraditions.length > 0) {
    const nextNotified = Array.from(new Set([...notifiedSet, ...newlyUnlockedTraditions])).slice(0, 4);
    store.readyTraditionNotified = nextNotified;
    if (speaker) {
      const labels = newlyUnlockedTraditions.map((id) => COLONY_TRADITION_CATALOG[id].label);
      announce(state, {
        actor: speaker,
        category: 'house',
        title:
          labels.length === 1
            ? `Cultural Tradition Ready: ${labels[0]}`
            : `Cultural Traditions Ready (${labels.length})`,
        text: `${labels.join(' and ')} ${labels.length === 1 ? 'is' : 'are'} ready to be adopted at the hearth.`,
        plan: `tradition_ready_${state.day}`,
      });
      announcementsEmitted += 1;
    }
  }

  // Surface pending hearing opportunity without spamming
  if (shouldEmitHearingNotice && hearingOpportunity) {
    store.pendingHearingNoticeDay = state.day;
    if (speaker) {
      announce(state, {
        actor: speaker,
        category: 'house',
        title: `Hearth Assembly Requested`,
        text: `${hearingOpportunity.headline}. Convene a public hearing at ${hearingOpportunity.venueLabel} to settle it.`,
        plan: `hearing_notice_${state.day}`,
      });
      announcementsEmitted += 1;
    }
  }

  // Apply daily Vigilant Militia watch stress tradeoff strictly once per day
  if (hasDailyTraditionStress) {
    for (const pawn of state.pawns) {
      if (pawn.faction !== 'colony' || pawn.dead || !isAtCamp(pawn)) continue;
      if (pawn.isYouth || (pawn.age ?? 25) < 18) continue;
      applyPawnStress(state, pawn, traditionMods.dailyStressDelta, 'Vigilant Militia watch drills');
    }
  }

  return {
    skipped: false,
    reason: 'stepped',
    activeTraditions,
    readyTraditions,
    newlyUnlockedTraditions,
    hearingOpportunity,
    hearingReady,
    cooldownRemainingDays,
    announcementsEmitted,
  };
}

/**
 * Pure read-only view-model builder for Colony Cultural Traditions & Public Hearth Hearings.
 * Safe for UI panels and LLM director prompts on fresh, legacy, and mid-game saves.
 * Never mutates or allocates state; 100% English copy with zero raw internal IDs.
 */
export function buildCultureAndHearingsSummary(state: GameState): CultureAndHearingsSummary {
  const day = Math.max(1, Math.floor(state?.day || 1));
  const activeTraditions = getActiveColonyTraditions(state);
  const activeTraditionLabels = activeTraditions.map((id) => COLONY_TRADITION_CATALOG[id].label);
  const modifiers = getColonyTraditionModifiers(state);
  const statuses = getAllColonyTraditionStatuses(state);

  const traditions: ColonyTraditionSummaryItem[] = statuses.map((st) => {
    const def = COLONY_TRADITION_CATALOG[st.id];
    const statusLabel = st.adopted
      ? 'Adopted'
      : st.canAdopt
        ? 'Ready to Adopt'
        : st.unlocked
          ? 'Unlocked (Limit Reached)'
          : 'Locked';
    return {
      id: st.id,
      label: def.label,
      motto: def.motto,
      adopted: st.adopted,
      unlocked: st.unlocked,
      canAdopt: st.canAdopt,
      statusLabel,
      unlockRequirement: def.unlockRequirement,
      unlockDetail: st.reason,
      upside: def.upside,
      tradeoff: def.tradeoff,
    };
  });

  const readyToAdoptCount = traditions.filter((t) => t.canAdopt).length;
  const traditionSlotsRemaining = Math.max(0, MAX_COLONY_TRADITIONS - activeTraditions.length);
  const civicAuthority = peekCivicAuthority(state);
  const effectiveCivicAuthority = clamp(civicAuthority + modifiers.civicOrderBonus, 0, 100);
  const hearingCooldownRemainingDays = peekHearingCooldownRemaining(state);
  const activeCase = findActivePublicHearingCase(state);
  const hearingReady = Boolean(activeCase && hearingCooldownRemainingDays === 0);

  const pendingHearing = activeCase
    ? {
        disputeKind: activeCase.disputeKind,
        disputeLabel: HEARING_DISPUTE_LABELS[activeCase.disputeKind],
        subjectPawnId: activeCase.subjectPawnId,
        subjectName: activeCase.subjectName,
        ...(activeCase.counterpartyPawnId ? { counterpartyPawnId: activeCase.counterpartyPawnId } : {}),
        ...(activeCase.counterpartyName ? { counterpartyName: activeCase.counterpartyName } : {}),
        venueLabel: activeCase.venueLabel,
        headline: activeCase.headline,
        detail: activeCase.detail,
        suggestedFineSilver: activeCase.suggestedFineSilver,
      }
    : null;

  const raw = (state as GameStateWithCivicPolitics16).civicPolitics16;
  const rawHistory = Array.isArray(raw?.hearingHistory) ? raw.hearingHistory : [];
  const recentHearings = rawHistory
    .filter((h): h is PublicHearingRecord => Boolean(h && isValidPublicHearingRuling(h.ruling)))
    .slice(-MAX_HEARING_HISTORY)
    .map((h) => ({
      day: wholeNonNeg(h.day),
      ruling: h.ruling,
      rulingLabel: HEARING_RULING_LABELS[h.ruling],
      subjectName: typeof h.subjectName === 'string' && h.subjectName ? h.subjectName : 'Colonist',
      ...(typeof h.counterpartyName === 'string' && h.counterpartyName
        ? { counterpartyName: h.counterpartyName }
        : {}),
      venueLabel: typeof h.venueLabel === 'string' && h.venueLabel ? h.venueLabel : 'Campfire Hearth',
      silverTransferred: wholeNonNeg(h.silverTransferred),
      civicAuthorityDelta: Number.isFinite(h.civicAuthorityDelta) ? Math.round(h.civicAuthorityDelta) : 0,
      narrative: typeof h.narrative === 'string' && h.narrative ? h.narrative : 'Hearth assembly concluded.',
    }));

  const traditionLine =
    activeTraditionLabels.length > 0
      ? `Traditions (${activeTraditionLabels.length}/${MAX_COLONY_TRADITIONS}): ${activeTraditionLabels.join(', ')}.`
      : readyToAdoptCount > 0
        ? `No traditions adopted yet (${readyToAdoptCount} ready to adopt).`
        : 'No traditions adopted yet.';

  const hearingLine = pendingHearing
    ? hearingReady
      ? `Pending hearing at ${pendingHearing.venueLabel}: ${pendingHearing.headline}.`
      : `Dispute awaiting hearth cooldown (${hearingCooldownRemainingDays}d): ${pendingHearing.headline}.`
    : recentHearings.length > 0
      ? `Camp disputes are calm (authority ${effectiveCivicAuthority}/100; ${recentHearings.length} past hearings).`
      : `Camp disputes are calm (authority ${effectiveCivicAuthority}/100).`;

  return {
    day,
    activeTraditions,
    activeTraditionLabels,
    maxTraditions: MAX_COLONY_TRADITIONS,
    traditionSlotsRemaining,
    readyToAdoptCount,
    traditions,
    modifiers,
    civicAuthority,
    effectiveCivicAuthority,
    hearingReady,
    hearingCooldownRemainingDays,
    pendingHearing,
    recentHearings,
    briefing: `${traditionLine} ${hearingLine}`,
  };
}

// ============================================================================
// 6. Save / Reload Serialization & Validation
// ============================================================================

export function serializeCivicPolitics16(state: GameState): string {
  return JSON.stringify(getCivicPolitics16State(state));
}

export function deserializeCivicPolitics16(raw: unknown): CivicPolitics16State {
  if (typeof raw === 'string') {
    try {
      return deserializeCivicPolitics16(JSON.parse(raw));
    } catch {
      return createCivicPolitics16State();
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createCivicPolitics16State();
  }

  const obj = raw as Partial<CivicPolitics16State>;
  const out = createCivicPolitics16State();

  out.serial = wholeNonNeg(obj.serial);

  if (Array.isArray(obj.commitments)) {
    out.commitments = obj.commitments
      .filter(
        (c): c is DelegatedCommitment =>
          !!c &&
          typeof c === 'object' &&
          typeof c.id === 'string' &&
          typeof c.proposerId === 'string' &&
          typeof c.ownerId === 'string' &&
          Array.isArray(c.subTasks)
      )
      .map((c) => ({
        ...c,
        resourceBounds: sanitizeResourceMap(c.resourceBounds),
        reservedResources: sanitizeResourceMap(c.reservedResources),
        spentResources: sanitizeResourceMap(c.spentResources),
        refundedResources: c.refundedResources ? sanitizeResourceMap(c.refundedResources) : undefined,
        subTasks: c.subTasks.map((st) => ({ ...st })),
        handoffHistory: Array.isArray(c.handoffHistory) ? c.handoffHistory.map((h) => ({ ...h })) : [],
      }));
  }

  if (Array.isArray(obj.recoveryNotices)) {
    out.recoveryNotices = obj.recoveryNotices
      .filter((n): n is CommitmentRecoveryNotice => !!n && typeof n.id === 'string' && typeof n.commitmentId === 'string')
      .map((n) => ({ ...n, refundedResources: sanitizeResourceMap(n.refundedResources) }));
  }

  if (Array.isArray(obj.griefRecords)) {
    out.griefRecords = obj.griefRecords
      .filter((g): g is KinshipGriefRecord => !!g && typeof g.id === 'string' && Array.isArray(g.entries))
      .map((g) => ({ ...g, entries: g.entries.map((e) => ({ ...e, links: [...e.links] })) }));
  }

  if (Array.isArray(obj.politicalVotes)) {
    out.politicalVotes = obj.politicalVotes
      .filter((v): v is PoliticalVoteRecord => !!v && typeof v.id === 'string' && Array.isArray(v.ballots))
      .map((v) => ({
        ...v,
        candidates: [...v.candidates],
        ballots: v.ballots.map((b) => ({ ...b })),
        tallies: { ...v.tallies },
      }));
  }

  if (Array.isArray(obj.aidDecisions)) {
    out.aidDecisions = obj.aidDecisions
      .filter((a): a is VoluntaryAidRecord => !!a && typeof a.id === 'string' && typeof a.helperId === 'string')
      .map((a) => ({ ...a }));
  }

  if (Array.isArray(obj.retaliationEvents)) {
    out.retaliationEvents = obj.retaliationEvents
      .filter((r): r is RetaliationRecord => !!r && typeof r.id === 'string' && typeof r.offenderId === 'string')
      .map((r) => ({ ...r, kinRalliedIds: Array.isArray(r.kinRalliedIds) ? [...r.kinRalliedIds] : [] }));
  }

  if (Array.isArray(obj.tributeMemories)) {
    out.tributeMemories = obj.tributeMemories
      .filter((t): t is FactionTributeMemory => !!t && typeof t.id === 'string' && typeof t.factionId === 'string')
      .map((t) => ({ ...t }));
  }

  if (Array.isArray(obj.hvacAssessments)) {
    out.hvacAssessments = obj.hvacAssessments
      .filter((h): h is HvacPromiseAssessment => !!h && typeof h.id === 'string' && (h.kind === 'heater' || h.kind === 'cooler'))
      .map((h) => ({
        ...h,
        blockers: Array.isArray(h.blockers) ? [...h.blockers] : [],
        warnings: Array.isArray(h.warnings) ? [...h.warnings] : [],
        powerReport: { ...h.powerReport },
        materialReport: { ...h.materialReport },
        weatherReport: { ...h.weatherReport },
        workerReport: { ...h.workerReport },
      }));
  }

  if (Array.isArray(obj.enterprises)) {
    out.enterprises = obj.enterprises
      .filter((e): e is PrivateEnterprise => !!e && typeof e.id === 'string' && typeof e.proprietorId === 'string')
      .map((e) => ({
        ...e,
        ...(e.venueType === 'tavern_bar' || e.venueType === 'hearth_cafe'
          ? { venueType: e.venueType }
          : { venueType: undefined }),
        location: { x: Math.floor(e.location?.x ?? 0), y: Math.floor(e.location?.y ?? 0) },
        toolsDurability: clamp(Number(e.toolsDurability ?? 100), 0, 100),
        privateSilver: wholeNonNeg(e.privateSilver),
        totalRevenueSilver: wholeNonNeg(e.totalRevenueSilver),
        totalServings: wholeNonNeg(e.totalServings),
        stock: { ...(e.stock ?? {}) },
        ingredients: {
          wood: wholeNonNeg(e.ingredients?.wood),
          raw_food: wholeNonNeg(e.ingredients?.raw_food),
          steel: wholeNonNeg(e.ingredients?.steel),
          medicine: wholeNonNeg(e.ingredients?.medicine),
        },
      }));
  }

  if (obj.patronWallets && typeof obj.patronWallets === 'object' && !Array.isArray(obj.patronWallets)) {
    for (const [pid, amt] of Object.entries(obj.patronWallets)) {
      if (typeof pid === 'string') out.patronWallets[pid] = wholeNonNeg(amt);
    }
  }

  if (Array.isArray(obj.patronageDebts)) {
    out.patronageDebts = obj.patronageDebts
      .filter((d): d is PatronageDebt => !!d && typeof d.id === 'string' && typeof d.enterpriseId === 'string')
      .map((d) => ({ ...d, amountSilver: wholeNonNeg(d.amountSilver) }));
  }

  if (Array.isArray(obj.enterpriseLedger)) {
    out.enterpriseLedger = obj.enterpriseLedger
      .filter((tx): tx is EnterpriseTransaction => !!tx && typeof tx.id === 'string' && typeof tx.enterpriseId === 'string')
      .slice(-80)
      .map((tx) => ({ ...tx }));
  }

  if (Array.isArray(obj.apprenticeships)) {
    out.apprenticeships = obj.apprenticeships
      .filter((a): a is ApprenticeshipBond => !!a && typeof a.id === 'string' && typeof a.mentorId === 'string')
      .map((a) => ({ ...a }));
  }

  if (obj.knowledgeLedger && typeof obj.knowledgeLedger === 'object' && !Array.isArray(obj.knowledgeLedger)) {
    for (const skill of SKILL_KEYS) {
      const k = obj.knowledgeLedger[skill];
      if (k && typeof k === 'object') {
        out.knowledgeLedger[skill] = {
          skill,
          peakKnownLevel: wholeNonNeg(k.peakKnownLevel),
          activeSpecialistIds: Array.isArray(k.activeSpecialistIds)
            ? k.activeSpecialistIds.filter((id): id is string => typeof id === 'string')
            : [],
          knowledgeLost: Boolean(k.knowledgeLost),
          lostOnDay: typeof k.lostOnDay === 'number' ? k.lostOnDay : undefined,
          lostMasterName: typeof k.lostMasterName === 'string' ? k.lostMasterName : undefined,
          relearnedOnDay: typeof k.relearnedOnDay === 'number' ? k.relearnedOnDay : undefined,
          relearnProgress: clamp(Number(k.relearnProgress ?? 0), 0, 100),
          craftResearchSpeedMultiplier:
            typeof k.craftResearchSpeedMultiplier === 'number' && Number.isFinite(k.craftResearchSpeedMultiplier)
              ? clamp(k.craftResearchSpeedMultiplier, 0.25, 2.0)
              : 1.0,
        };
      }
    }
  }

  if (obj.lifeStageRecords && typeof obj.lifeStageRecords === 'object' && !Array.isArray(obj.lifeStageRecords)) {
    for (const [pid, rec] of Object.entries(obj.lifeStageRecords)) {
      if (rec && typeof rec === 'object' && typeof rec.ageYears === 'number' && Number.isFinite(rec.ageYears)) {
        out.lifeStageRecords[pid] = {
          pawnId: pid,
          ageYears: Math.max(0, rec.ageYears),
          stage: classifyCalendarLifeStage(rec.ageYears),
          lastSyncedDay: wholeNonNeg(rec.lastSyncedDay),
          comingOfAgeDay: typeof rec.comingOfAgeDay === 'number' ? rec.comingOfAgeDay : undefined,
          elderDay: typeof rec.elderDay === 'number' ? rec.elderDay : undefined,
        };
      }
    }
  }

  if (Array.isArray(obj.lifeStageTransitions)) {
    out.lifeStageTransitions = obj.lifeStageTransitions
      .filter((t): t is LifeStageTransitionEvent => !!t && typeof t.id === 'string' && typeof t.pawnId === 'string')
      .map((t) => ({ ...t }));
  }

  if (typeof obj.lastOrganicEnterpriseDay === 'number' && Number.isFinite(obj.lastOrganicEnterpriseDay)) {
    out.lastOrganicEnterpriseDay = wholeNonNeg(obj.lastOrganicEnterpriseDay);
  }
  if (typeof obj.lastFestivalDay === 'number' && Number.isFinite(obj.lastFestivalDay)) {
    out.lastFestivalDay = wholeNonNeg(obj.lastFestivalDay);
  }
  if (
    typeof obj.lastVictoryToastRaidersDefeated === 'number' &&
    Number.isFinite(obj.lastVictoryToastRaidersDefeated)
  ) {
    out.lastVictoryToastRaidersDefeated = wholeNonNeg(obj.lastVictoryToastRaidersDefeated);
  }
  if (Array.isArray(obj.festivalHistory)) {
    const validKinds = new Set<ColonyFestivalKind>([
      'harvest_feast',
      'victory_toast',
      'winter_hearth',
      'founding_day',
    ]);
    out.festivalHistory = obj.festivalHistory
      .filter(
        (f): f is ColonyFestivalRecord =>
          !!f &&
          typeof f.id === 'string' &&
          typeof f.kind === 'string' &&
          validKinds.has(f.kind as ColonyFestivalKind)
      )
      .slice(-8)
      .map((f) => ({
        id: f.id,
        day: wholeNonNeg(f.day),
        kind: f.kind,
        title: typeof f.title === 'string' ? f.title : FESTIVAL_META[f.kind].title,
        mealsSpent: wholeNonNeg(f.mealsSpent),
        participantIds: Array.isArray(f.participantIds)
          ? f.participantIds.filter((id): id is string => typeof id === 'string').slice(0, 24)
          : [],
        contactsRecorded: wholeNonNeg(f.contactsRecorded),
        stressReducedTotal: wholeNonNeg(f.stressReducedTotal),
        moodBonusApplied: wholeNonNeg(f.moodBonusApplied),
        edictsApplied: Array.isArray(f.edictsApplied)
          ? (f.edictsApplied.filter((id): id is ColonyEdictId => typeof id === 'string').slice(0, 2))
          : [],
      }));
  }

  if (typeof obj.civicAuthority === 'number' && Number.isFinite(obj.civicAuthority)) {
    out.civicAuthority = clamp(Math.round(obj.civicAuthority), 0, 100);
  }
  if (typeof obj.lastHearingDay === 'number' && Number.isFinite(obj.lastHearingDay)) {
    out.lastHearingDay = wholeNonNeg(obj.lastHearingDay);
  }
  if (Array.isArray(obj.hearingHistory)) {
    out.hearingHistory = obj.hearingHistory
      .filter(
        (h): h is PublicHearingRecord =>
          !!h &&
          typeof h === 'object' &&
          typeof h.id === 'string' &&
          typeof h.subjectPawnId === 'string' &&
          isValidPublicHearingRuling(h.ruling) &&
          isValidPublicHearingDisputeKind(h.disputeKind)
      )
      .slice(-MAX_HEARING_HISTORY)
      .map((h) => ({
        id: h.id,
        day: wholeNonNeg(h.day),
        ruling: h.ruling,
        disputeKind: h.disputeKind,
        subjectPawnId: h.subjectPawnId,
        subjectName: typeof h.subjectName === 'string' && h.subjectName ? h.subjectName.slice(0, 64) : 'Colonist',
        ...(typeof h.counterpartyPawnId === 'string' && h.counterpartyPawnId
          ? { counterpartyPawnId: h.counterpartyPawnId }
          : {}),
        ...(typeof h.counterpartyName === 'string' && h.counterpartyName
          ? { counterpartyName: h.counterpartyName.slice(0, 64) }
          : {}),
        venueLabel: typeof h.venueLabel === 'string' && h.venueLabel ? h.venueLabel.slice(0, 64) : 'Campfire Hearth',
        silverTransferred: wholeNonNeg(h.silverTransferred),
        civicAuthorityDelta:
          typeof h.civicAuthorityDelta === 'number' && Number.isFinite(h.civicAuthorityDelta)
            ? clamp(Math.round(h.civicAuthorityDelta), -30, 30)
            : 0,
        civicAuthorityAfter:
          typeof h.civicAuthorityAfter === 'number' && Number.isFinite(h.civicAuthorityAfter)
            ? clamp(Math.round(h.civicAuthorityAfter), 0, 100)
            : DEFAULT_CIVIC_AUTHORITY,
        opinionDelta:
          typeof h.opinionDelta === 'number' && Number.isFinite(h.opinionDelta)
            ? clamp(Math.round(h.opinionDelta), -50, 50)
            : 0,
        stressDelta:
          typeof h.stressDelta === 'number' && Number.isFinite(h.stressDelta)
            ? clamp(Math.round(h.stressDelta), -50, 50)
            : 0,
        witnessCount: wholeNonNeg(h.witnessCount),
        narrative:
          typeof h.narrative === 'string' && h.narrative
            ? h.narrative.slice(0, 260)
            : 'Hearth assembly concluded.',
      }));
  }
  if (typeof obj.lastCultureStepDay === 'number' && Number.isFinite(obj.lastCultureStepDay)) {
    out.lastCultureStepDay = wholeNonNeg(obj.lastCultureStepDay);
  }
  if (Array.isArray(obj.readyTraditionNotified)) {
    const seen = new Set<ColonyTraditionId>();
    const clean: ColonyTraditionId[] = [];
    for (const id of obj.readyTraditionNotified) {
      if (isValidColonyTraditionId(id) && !seen.has(id)) {
        seen.add(id);
        clean.push(id);
        if (clean.length >= 4) break;
      }
    }
    if (clean.length > 0) out.readyTraditionNotified = clean;
  }
  if (typeof obj.pendingHearingNoticeDay === 'number' && Number.isFinite(obj.pendingHearingNoticeDay)) {
    out.pendingHearingNoticeDay = wholeNonNeg(obj.pendingHearingNoticeDay);
  }

  return out;
}

export function restoreCivicPolitics16(state: GameState, raw: unknown): CivicPolitics16State {
  const restored = deserializeCivicPolitics16(raw);
  (state as GameStateWithCivicPolitics16).civicPolitics16 = restored;
  return restored;
}
