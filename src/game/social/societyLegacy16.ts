import { isAtCamp } from '../character/journey';
import { getColonyIndex } from '../colonyIndex';
import { SECONDS_PER_DAY } from '../constants';
import { announce } from '../world/campNews';
import type {
  BodyPartSlot,
  FactionId,
  GameState,
  Pawn,
  ResourceType,
  SkillKey,
} from '../types';
import { getPersonalityVectors } from './bonds';
import { addPawnMemory, adjustRelation, applyPawnStress, getRelation, setSpeechBubble } from './social';

// ============================================================================
// v1.6.0 Society, Justice, Economy & Generational Legacy Systems
// Covers ALL 14 1.6.0 Society & Generational Legacy RFs from KERJA-GEMINI.csv:
// - RF-248: Household condition, origin, services received, dialect & civic support
// - RF-249: Law & infraction resolution, witness/rights/proportionality & migration pull
// - RF-250: Two-colonist deep conversation engine (interests, values, memories)
// - RF-252: Citizen wages, staple market consumption bounds, job preference & patronage
// - RF-253: Unfair treatment, social-bloc grievances, strikes & leadership challenges
// - RF-256: Celebrations, public debates & outside cultural visits with trade/value terms
// - RF-260: Birth/guardianship, childcare, illness, age & heir rivalry succession odds
// - RF-298: Voluntary loyalty vs coerced compliance + actor-held secrets & leverage
// - RF-299: Multi-generational household debts, rivalries, reconciliations & cultural drift
// - RF-300: Trait/skill/knowledge event actor casting & three-party relational dilemmas
// - RF-301: Permanent scars, retirement & life-saving rescues surviving migration recovery
// - RF-302: Leader lifestyle & hypocrisy tracker weighted by citizen values & prestige cap
// - RF-303: Refutable opinion propagation via valid interactions + faction defection/votes
// - RF-309: Observable behavioral cues (friends/kin/rivals) & remembered-loss session impact
// ============================================================================

export type ColonistValueAxis =
  | 'fairness'
  | 'tradition'
  | 'merit'
  | 'compassion'
  | 'autonomy'
  | 'order';

export const VALUE_AXES: readonly ColonistValueAxis[] = [
  'fairness',
  'tradition',
  'merit',
  'compassion',
  'autonomy',
  'order',
] as const;

export type ColonistInterest =
  | 'craft'
  | 'horticulture'
  | 'medicine'
  | 'governance'
  | 'lore'
  | 'trade'
  | 'defense';

// ----------------------------------------------------------------------------
// 1. RF-248: Household Condition, Origin, Services & Local Culture Identity
// ----------------------------------------------------------------------------

export type HouseholdOrigin =
  | 'founders'
  | 'riverfolk'
  | 'highland_miners'
  | 'steppe_traders'
  | 'refugees';

export type DialectKind =
  | 'frontier_cant'
  | 'river_tongue'
  | 'highland_brogue'
  | 'trade_pidgin'
  | 'blended_common';

export type CivicServiceKind = 'medical' | 'shelter' | 'education' | 'security' | 'hearth';

export interface HouseholdProfile {
  householdId: string;
  name: string;
  origin: HouseholdOrigin;
  dialect: DialectKind;
  memberIds: string[];
  housingQuality: number; // 0..100
  foodSecurity: number; // 0..100
  servicesReceived: Record<CivicServiceKind, number>;
  trustInLeadership: number; // -100..100
  civicSupport: number; // 0..100
  tension: number; // 0..100
  activeNeeds: string[];
  activeDemands: string[];
  interminglingCount: number;
  lastEvaluatedDay: number;
}

export interface LocalCultureIdentity {
  dominantDialect: DialectKind;
  blendedTraditions: string[];
  cohesionScore: number; // 0..100
  dialectFluency: Record<string, number>; // householdId -> 0..100
  integrationEvents: number;
}

export interface HouseholdStandingReport {
  householdId: string;
  name: string;
  origin: HouseholdOrigin;
  dialect: DialectKind;
  civicSupport: number;
  tension: number;
  trustInLeadership: number;
  serviceCoverageScore: number;
  culturalIntegrationScore: number;
  activeNeeds: string[];
  activeDemands: string[];
  summary: string;
}

// ----------------------------------------------------------------------------
// 2. RF-249: Law, Citizen Rights, Infraction Resolution & Migration Reputation
// ----------------------------------------------------------------------------

export type InfractionKind =
  | 'theft'
  | 'assault'
  | 'wage_skimming'
  | 'sabotage'
  | 'curfew_breach'
  | 'embezzlement';

export type PenaltyKind =
  | 'dismissed'
  | 'warning'
  | 'restitution_fine'
  | 'community_service'
  | 'detention'
  | 'exile';

export interface CitizenRightsCharter {
  rightToHearing: boolean;
  requireCorroboratingWitness: boolean;
  maxProportionalPenalty: Exclude<PenaltyKind, 'dismissed' | 'warning'>;
  equalProtectionForNewcomers: boolean;
}

export interface LawCaseRecord {
  id: string;
  day: number;
  accusedId: string;
  victimId?: string;
  infraction: InfractionKind;
  severity: number; // 1..100
  witnessIds: string[];
  credibleWitnessIds: string[];
  hearingHeld: boolean;
  rightsViolated: string[];
  chosenPenalty: PenaltyKind;
  proportionatePenalty: PenaltyKind;
  disproportionate: boolean;
  trustFallout: number;
  campSafetyDelta: number;
  justiceReputationDelta: number;
  summary: string;
}

export interface MigrationAttractionReport {
  justiceScore: number; // 0..100
  safetyScore: number; // 0..100
  fairnessRating: number; // 0..100
  expectedNewcomerFlow: 'surging' | 'steady' | 'hesitant' | 'avoiding';
  recentRightsViolations: number;
  reasons: string[];
}

// ----------------------------------------------------------------------------
// 3. RF-250: Two-Colonist Deep Conversation Engine
// ----------------------------------------------------------------------------

export interface ColonistProfile {
  pawnId: string;
  values: Record<ColonistValueAxis, number>; // -100..100
  interests: ColonistInterest[];
  strengths: string[];
  flaws: string[];
  loyaltyToLeader: number; // -100..100
}

export type ConversationTopic =
  | 'colony_policy'
  | 'shared_craft'
  | 'past_grievance'
  | 'leadership_conduct'
  | 'trade_idea'
  | 'family_future'
  | 'rumor_check';

export type ConversationOutcomeKind =
  | 'idea_sparked'
  | 'loyalty_shifted'
  | 'disagreement_exposed'
  | 'bond_deepened'
  | 'conflict_escalated';

export interface ConversationRecord {
  id: string;
  day: number;
  speakerId: string;
  listenerId: string;
  topic: ConversationTopic;
  sharedInterests: ColonistInterest[];
  valueAlignment: number; // -100..100
  memoriesReferenced: string[];
  outcomeKind: ConversationOutcomeKind;
  opinionDeltaAtoB: number;
  opinionDeltaBtoA: number;
  loyaltyDeltaSpeaker: number;
  loyaltyDeltaListener: number;
  unlockedIdea?: { id: string; label: string; skill?: SkillKey };
  longTermEffect: string;
}

// ----------------------------------------------------------------------------
// 4. RF-252: Citizen Wages, Staple Market Bounds & Patronage Capacity
// ----------------------------------------------------------------------------

export type StapleGoodKind =
  | 'bread_ration'
  | 'warm_coat'
  | 'herbal_salve'
  | 'lamp_oil'
  | 'hearth_brew';

export interface BuildingWorkContract {
  id: string;
  workplaceType: string;
  workerId: string;
  wagePerCycle: number;
  cycleDays: number;
  lastPaidDay: number;
  arrears: number;
  active: boolean;
}

export type ConsumptionTier = 'destitute' | 'subsistence' | 'modest' | 'comfortable';

export interface WageAccount {
  pawnId: string;
  walletSilver: number;
  lifetimeEarned: number;
  unpaidArrears: number;
  preferredJob: string;
  consumptionTier: ConsumptionTier;
  civicSupportMod: number;
  patronageBudget: number;
  staplesOwned: Partial<Record<StapleGoodKind, number>>;
  lastPurchaseDay?: number;
}

export interface StaplePurchaseResult {
  ok: boolean;
  reason: string;
  spentSilver: number;
  remainingWallet: number;
  consumptionTier: ConsumptionTier;
  patronageBudget: number;
}

export interface CitizenEconomicStanding {
  pawnId: string;
  walletSilver: number;
  unpaidArrears: number;
  consumptionTier: ConsumptionTier;
  civicSupportMod: number;
  patronageCapacity: number;
  preferredJob: string;
  affordableStaples: StapleGoodKind[];
}

// ----------------------------------------------------------------------------
// 5. RF-253: Unfair Treatment, Grievances, Strikes & Leadership Challenges
// ----------------------------------------------------------------------------

export type SocialBloc = 'workers' | 'newcomers' | 'artisans' | 'founders' | 'caretakers';

export type GrievanceCause =
  | 'unpaid_wages'
  | 'overtime_abuse'
  | 'unfair_verdict'
  | 'newcomer_exclusion'
  | 'ration_favoritism'
  | 'unsafe_work';

export type LaborDisputeStage =
  | 'grievance'
  | 'work_stoppage'
  | 'leadership_challenge'
  | 'resolved';

export type DisputeResolutionMethod = 'concession' | 'reform' | 'succession' | 'cracked_down';

export interface LaborDispute {
  id: string;
  day: number;
  bloc: SocialBloc;
  cause: GrievanceCause;
  spokespersonId: string;
  participantIds: string[];
  severity: number; // 0..100
  stage: LaborDisputeStage;
  demandedConcession: string;
  requiredSilverCost: number;
  workOutputPenaltyPct: number; // 0..100
  resolutionMethod?: DisputeResolutionMethod;
  resolvedDay?: number;
  successorId?: string;
  notes: string[];
}

// ----------------------------------------------------------------------------
// 6. RF-256: Celebrations, Public Debates & Outside Cultural Visits
// ----------------------------------------------------------------------------

export type CivicGatheringKind = 'celebration' | 'public_debate' | 'cultural_visit';

export type GatheringChoiceId =
  | 'embrace_exchange'
  | 'negotiate_terms'
  | 'protect_tradition'
  | 'open_floor'
  | 'restrict_access';

export interface CulturalVisitTerms {
  visitorFactionId: FactionId;
  visitorName: string;
  stipulatedCondition: 'equal_market_tariff' | 'shared_feast' | 'honor_protocol';
  tradeOffer?: {
    giveResource: ResourceType;
    giveAmount: number;
    receiveResource: ResourceType;
    receiveAmount: number;
  };
  valueShiftAxis: ColonistValueAxis;
  valueShiftDelta: number;
}

export interface CivicGatheringRecord {
  id: string;
  day: number;
  kind: CivicGatheringKind;
  title: string;
  hostId: string;
  attendeeIds: string[];
  visitTerms?: CulturalVisitTerms;
  chosenOption: GatheringChoiceId;
  trustDelta: number;
  valueShiftApplied: number;
  tradeExecuted: boolean;
  rumorsSpawned: string[];
  summary: string;
}

// ----------------------------------------------------------------------------
// 7. RF-260: Birth/Guardianship, Childcare, Illness, Age & Heir Rivalry
// ----------------------------------------------------------------------------

export type HeirRelationKind = 'child' | 'ward' | 'sibling' | 'adopted_heir';

export interface HeirRecord {
  pawnId: string;
  relation: HeirRelationKind;
  birthDay: number;
  guardianId?: string;
  childcareQuality: number; // 0..100
  dailyCareSessions: number;
  illnessPenalty: number; // 0..100
  ageReadiness: number; // 0..100
  rivalClaimsAgainst: string[];
  successionOddsPct: number; // 0..100
}

export interface EstateDistributionEntry {
  heirId: string;
  silverShare: number;
  heirlooms: string[];
}

export interface SuccessionHouse {
  houseId: string;
  headId: string;
  estateSilver: number;
  estateHeirlooms: string[];
  guardianId?: string;
  heirs: HeirRecord[];
  rivalryIndex: number; // 0..100
  settled: boolean;
  estateDistribution?: EstateDistributionEntry[];
}

// ----------------------------------------------------------------------------
// 8. RF-298: Voluntary Loyalty vs Coerced Compliance & Actor-Held Secrets
// ----------------------------------------------------------------------------

export interface ComplianceAxes {
  pawnId: string;
  voluntaryLoyalty: number; // 0..100
  coercedCompliance: number; // 0..100
  lastReason: string;
}

export interface ComplianceStabilityReport {
  pawnId: string;
  voluntaryLoyalty: number;
  coercedCompliance: number;
  enforcementPresent: boolean;
  effectiveObedience: number; // 0..100
  rebellionRisk: number; // 0..100
  stance: 'devoted' | 'cooperative' | 'cowardly_compliant' | 'defiant_opportunist' | 'mutinous';
}

export type SecretKind =
  | 'embezzlement'
  | 'coverup'
  | 'illicit_pact'
  | 'desertion'
  | 'forged_ledger';

export type SecretActionKind = 'refuse_pressure' | 'expose_secret' | 'recruit_ally';

export interface SecretLeverageEntry {
  day: number;
  actorId: string;
  targetId: string;
  action: SecretActionKind;
  allyId?: string;
  outcome: string;
}

export interface ActorSecret {
  id: string;
  subjectId: string;
  kind: SecretKind;
  summary: string;
  severity: number; // 1..100
  holderIds: string[];
  revealedPublicly: boolean;
  leverageHistory: SecretLeverageEntry[];
}

// ----------------------------------------------------------------------------
// 9. RF-299: Multi-Generational Household Ties & Cultural Value Evolution
// ----------------------------------------------------------------------------

export type InterHouseholdTieKind = 'debt' | 'rivalry' | 'reconciliation_pact';

export interface InterHouseholdTie {
  id: string;
  houseAId: string;
  houseBId: string;
  kind: InterHouseholdTieKind;
  amountSilver: number;
  intensity: number; // 0..100
  originGeneration: number;
  currentGeneration: number;
  originSummary: string;
  inheritedByIds: string[];
  status: 'active' | 'settled' | 'reconciled';
  history: Array<{ generation: number; day: number; note: string }>;
}

export interface CulturalNormRule {
  id: string;
  name: string;
  axis: ColonistValueAxis;
  stanceScore: number; // -100..100
  generationsReinforced: number;
  emergent: boolean;
  originNote: string;
}

// ----------------------------------------------------------------------------
// 10. RF-300: Event Actor Casting & Three-Party Relational Dilemmas
// ----------------------------------------------------------------------------

export interface RoleCastRequirement {
  roleName: string;
  preferredTraits?: string[];
  minSkill?: { skill: SkillKey; level: number };
  requiredSecretId?: string;
  requiredKnowledgeTag?: string;
  excludeIds?: string[];
}

export interface CastResult {
  roleName: string;
  pawnId: string | null;
  score: number;
  matchedReasons: string[];
}

export type TriadPattern =
  | 'all_allied'
  | 'mediator_torn'
  | 'rival_axis'
  | 'mediator_biased_a'
  | 'mediator_biased_b';

export interface TriadDilemmaOption {
  id: string;
  label: string;
  favorsId: string;
  costsId: string;
  mediatorCost: string;
  projectedOpinionShifts: Record<string, number>;
  availableReason: string;
}

export interface TriadDilemma {
  id: string;
  day: number;
  title: string;
  partyAId: string;
  partyBId: string;
  mediatorCId: string;
  relationAB: number;
  relationAC: number;
  relationBC: number;
  trianglePattern: TriadPattern;
  options: TriadDilemmaOption[];
  chosenOptionId?: string;
  resolved: boolean;
}

// ----------------------------------------------------------------------------
// 11. RF-301: Permanent Scars, Retirement & Life-Saving Rescues
// ----------------------------------------------------------------------------

export type PortraitMarkKind =
  | 'scar'
  | 'retirement_ribbon'
  | 'rescuer_emblem'
  | 'frostbite_mark';

export type PortraitMarkLocation = 'cheek' | 'brow' | 'forearm' | 'shoulder' | 'collar';

export interface PortraitMark {
  id: string;
  kind: PortraitMarkKind;
  label: string;
  location: PortraitMarkLocation;
  acquiredDay: number;
  permanent: true;
  originStory: string;
}

export type RetirementRole = 'elder_counsel' | 'mentor' | 'chronicler';

export interface LifeMarkProfile {
  pawnId: string;
  portraitMarks: PortraitMark[];
  capabilityModifiers: {
    moveSpeedMult: number;
    workSpeedMult: number;
    combatMult: number;
    mentoringBonus: number;
  };
  retired: boolean;
  retiredDay?: number;
  retirementRole?: RetirementRole;
  rescuesPerformed: Array<{ day: number; savedPawnId: string; context: string }>;
  rescuedByHistory: Array<{ day: number; rescuerId: string; context: string }>;
  migratedPreservedCount: number;
}

// ----------------------------------------------------------------------------
// 12. RF-302: Leader Lifestyle & Hypocrisy Tracker
// ----------------------------------------------------------------------------

export interface LeaderDecreeStance {
  leaderId: string;
  austerityPreached: boolean;
  equalRationsPreached: boolean;
  noOvertimePreached: boolean;
  temperancePreached: boolean;
  openJusticePreached: boolean;
}

export type LeaderConductKind =
  | 'luxury_feast'
  | 'hoarded_medicine'
  | 'skipped_shift'
  | 'exempted_kin'
  | 'shared_hardship'
  | 'kept_austerity';

export interface LeaderConductRecord {
  id: string;
  day: number;
  leaderId: string;
  kind: LeaderConductKind;
  contradictsDecree: boolean;
  hypocrisyDelta: number;
  note: string;
}

export interface CitizenJudgmentEntry {
  pawnId: string;
  dominantValue: ColonistValueAxis;
  judgmentDelta: number;
  accessResentment: number;
  standingOpinion: number;
  verdict: 'admiring' | 'tolerant' | 'skeptical' | 'condemning';
}

export interface AuthorityCapacityReport {
  leaderId: string;
  hypocrisyIndex: number; // 0..100
  authorityPrestige: number; // 0..100
  socialCarryingCapacity: number;
  judgments: CitizenJudgmentEntry[];
}

// ----------------------------------------------------------------------------
// 13. RF-303: Refutable Opinion Propagation & Faction Membership/Votes
// ----------------------------------------------------------------------------

export interface OpinionHolderEntry {
  beliefStrength: number; // 0..100
  hops: number;
  sourceId: string;
  receivedDay: number;
}

export interface OpinionClaim {
  id: string;
  topic: string;
  targetId: string;
  claimText: string;
  valence: number; // -100..100
  originActorId: string;
  originDay: number;
  status: 'active' | 'contested' | 'refuted' | 'corroborated';
  evidenceStrength: number; // 0..100
  counterEvidenceStrength: number; // 0..100
  holders: Record<string, OpinionHolderEntry>;
  refutationHistory: Array<{
    day: number;
    refuterId: string;
    evidenceNote: string;
    strength: number;
  }>;
}

export interface FactionAffiliationDecision {
  pawnId: string;
  previousFaction: string;
  newFaction: string;
  action: 'stay' | 'defect' | 'rejoin' | 'switch_vote';
  voteChoice: 'support_leader' | 'oppose_leader' | 'abstain';
  netOpinionInfluence: number;
  reason: string;
}

// ----------------------------------------------------------------------------
// 14. RF-309: Observable Behavioral Cues & Remembered Relationship Impact
// ----------------------------------------------------------------------------

export type RelationshipCategory = 'kin' | 'friend' | 'rival' | 'rescuer' | 'neutral';

export type BehavioralCueKind =
  | 'shares_meal_or_hearth'
  | 'guards_bedside'
  | 'keeps_distance'
  | 'refuses_shared_table'
  | 'salutes_rescuer'
  | 'honors_memorial'
  | 'interrupts_argument';

export interface ObservableBehavioralCue {
  id: string;
  day: number;
  actorId: string;
  targetId: string;
  category: RelationshipCategory;
  cueKind: BehavioralCueKind;
  visibleActionText: string;
  speechIcon: string;
  outcomeEffect: string;
  statPanelRequired: false;
}

export interface RememberedPersonImpact {
  pawnId: string;
  name: string;
  salienceScore: number; // 0..100
  rememberedFor: string[];
  living: boolean;
  lossShiftRecommendations: string[];
}

// ----------------------------------------------------------------------------
// Master State Container & Serialization
// ----------------------------------------------------------------------------

export type HookStrength = 'weak' | 'strong';

export interface SecretHook {
  id: string;
  secretId: string;
  holderId: string;
  targetId: string;
  strength: HookStrength;
  formedDay: number;
  usedCount: number;
  maxUses: number;
  active: boolean;
  reason: string;
}

export type HookActionKind = 'demand_favor' | 'block_vote' | 'blackmail_silver' | 'expose_secret';

export interface HookUseResult {
  ok: boolean;
  reason?: string;
  hook?: SecretHook;
  silverTransferred?: number;
  targetStressDelta?: number;
  outcome?: string;
}

export interface WitnessGossipResult {
  spread: boolean;
  reason: string;
  secretId?: string;
  claimId?: string;
  hookFormed?: SecretHook;
  opinionDelta?: number;
}

export interface SocietySecretsTickResult {
  gossipSpreadCount: number;
  hooksCreated: number;
  claimsSpread: number;
  secretsWitnessed?: number;
}

export type ColonyEdictId =
  | 'open_hearth_hospitality'
  | 'double_watch_shifts'
  | 'guild_craft_standards'
  | 'festival_charter';

export const MAX_ACTIVE_COLONY_EDICTS = 2;

export const COLONY_EDICT_IDS: readonly ColonyEdictId[] = [
  'open_hearth_hospitality',
  'double_watch_shifts',
  'guild_craft_standards',
  'festival_charter',
] as const;

export interface ActiveColonyEdict {
  id: ColonyEdictId;
  enactedDay: number;
}

export interface ColonyEdictDefinition {
  id: ColonyEdictId;
  label: string;
  upside: string;
  downside: string;
}

export const COLONY_EDICT_CATALOG: Record<ColonyEdictId, ColonyEdictDefinition> = {
  open_hearth_hospitality: {
    id: 'open_hearth_hospitality',
    label: 'Open Hearth Hospitality',
    upside: '+25% Inn guest & wanderer attraction, +4 Tavern/Cafe joy',
    downside: '+1 extra meal reserve required per colonist',
  },
  double_watch_shifts: {
    id: 'double_watch_shifts',
    label: 'Double Watch Shifts',
    upside: '+15% combat & repair readiness, -10% raid surprise',
    downside: '+8 daily stress and -4 mood across camp watch',
  },
  guild_craft_standards: {
    id: 'guild_craft_standards',
    label: 'Guild Craft Standards',
    upside: '+10% craft quality chance',
    downside: '-12% craft speed',
  },
  festival_charter: {
    id: 'festival_charter',
    label: 'Festival Charter',
    upside: '-25% festival meal cost, +3 mood, +6 stress relief & +5 bond gain',
    downside: '-8% work output on festival days',
  },
};

export interface ColonyEdictModifiers {
  activeEdicts: ColonyEdictId[];
  innAttractionMult: number;
  tavernJoyBonus: number;
  extraMealReservePerColonist: number;
  combatReadinessMult: number;
  raidSurpriseReduction: number;
  dailyStressDelta: number;
  dailyMoodDelta: number;
  craftQualityBonus: number;
  craftSpeedMult: number;
  festivalCostMult: number;
  festivalMoodBonus: number;
  festivalStressReliefBonus: number;
  festivalBondGainBonus: number;
  festivalDayWorkOutputMult: number;
}

export interface ColonyEdictActionResult {
  ok: boolean;
  reason: string;
  edictId: ColonyEdictId;
  activeEdicts: ColonyEdictId[];
  modifiers: ColonyEdictModifiers;
}

// ----------------------------------------------------------------------------
// 15. Colony Cultural Traditions (Wave 19: Max 2 Adopted, Real Tradeoffs)
// ----------------------------------------------------------------------------

export type ColonyTraditionId =
  | 'frontier_hospitality'
  | 'iron_guild_oath'
  | 'hearth_storytellers'
  | 'vigilant_militia';

export const MAX_COLONY_TRADITIONS = 2;

export const COLONY_TRADITION_IDS: readonly ColonyTraditionId[] = [
  'frontier_hospitality',
  'iron_guild_oath',
  'hearth_storytellers',
  'vigilant_militia',
] as const;

export interface ColonyTraditionDefinition {
  id: ColonyTraditionId;
  label: string;
  motto: string;
  unlockRequirement: string;
  upside: string;
  tradeoff: string;
}

export const COLONY_TRADITION_CATALOG: Record<ColonyTraditionId, ColonyTraditionDefinition> = {
  frontier_hospitality: {
    id: 'frontier_hospitality',
    label: 'Frontier Hospitality',
    motto: 'An extra chair at every hearth.',
    unlockRequirement: 'Host a colony festival or gathering, or open a Tavern or Hearth Cafe.',
    upside: '+15% visitor and inn attraction, +4 hearth morale, and +2 bond gain',
    tradeoff: '+1 extra meal reserve expected per colonist and -4% solo work pace',
  },
  iron_guild_oath: {
    id: 'iron_guild_oath',
    label: 'Iron Guild Oath',
    motto: 'Measure twice, temper true.',
    unlockRequirement: 'Build a Forge, forge or stockpile a weapon, or establish a guild work contract.',
    upside: '+8% craft quality chance and +6% repair and build durability',
    tradeoff: '-8% crafting speed and +5% outsider trade markup',
  },
  hearth_storytellers: {
    id: 'hearth_storytellers',
    label: 'Hearth Storytellers',
    motto: 'No name is lost while the embers glow.',
    unlockRequirement: 'Start an apprenticeship, hold two deep conversations, or forge a close bond.',
    upside: '+15% mentoring speed, +5 hearth stress relief, and +3 bond gain',
    tradeoff: '-5% raw labor speed during evening tales',
  },
  vigilant_militia: {
    id: 'vigilant_militia',
    label: 'Vigilant Militia',
    motto: 'Every hand knows the wall.',
    unlockRequirement: 'Survive or repel a frontier raid.',
    upside: '+10% combat readiness, -8% raid surprise, and +4 civic order',
    tradeoff: '+4 daily watch stress and -10% outsider attraction',
  },
};

export interface ColonyTraditionModifiers {
  activeTraditions: ColonyTraditionId[];
  visitorAttractionMult: number;
  hearthMoodBonus: number;
  bondGainBonus: number;
  extraMealReservePerColonist: number;
  craftQualityBonus: number;
  craftSpeedMult: number;
  structureDurabilityBonus: number;
  tradePriceMult: number;
  mentoringSpeedMult: number;
  stressReliefBonus: number;
  workPaceMult: number;
  combatReadinessMult: number;
  raidSurpriseReduction: number;
  civicOrderBonus: number;
  dailyStressDelta: number;
}

export interface ColonyTraditionUnlockStatus {
  id: ColonyTraditionId;
  unlocked: boolean;
  adopted: boolean;
  canAdopt: boolean;
  reason: string;
}

export interface AdoptColonyTraditionResult {
  ok: boolean;
  reason: string;
  detail: string;
  traditionId: ColonyTraditionId;
  activeTraditions: ColonyTraditionId[];
  modifiers: ColonyTraditionModifiers;
}

export interface SocietyLegacy16State {
  version: 1;
  serial: number;
  households: Record<string, HouseholdProfile>;
  localCulture: LocalCultureIdentity;
  charter: CitizenRightsCharter;
  lawCases: LawCaseRecord[];
  justiceReputation: number; // 0..100
  campSafetyScore: number; // 0..100
  profiles: Record<string, ColonistProfile>;
  conversations: ConversationRecord[];
  unlockedIdeas: Array<{ id: string; label: string; day: number; byIds: [string, string]; skill?: SkillKey }>;
  staplePrices: Record<StapleGoodKind, number>;
  workContracts: BuildingWorkContract[];
  wageAccounts: Record<string, WageAccount>;
  laborDisputes: LaborDispute[];
  gatherings: CivicGatheringRecord[];
  successionHouses: Record<string, SuccessionHouse>;
  complianceAxes: Record<string, ComplianceAxes>;
  secrets: ActorSecret[];
  secretHooks?: SecretHook[];
  interHouseholdTies: InterHouseholdTie[];
  culturalNorms: CulturalNormRule[];
  communityValueDrift: Record<ColonistValueAxis, number>;
  triadDilemmas: TriadDilemma[];
  lifeMarks: Record<string, LifeMarkProfile>;
  colonyHistory: Array<{ day: number; category: string; text: string }>;
  leaderDecrees: Record<string, LeaderDecreeStance>;
  leaderConductLog: LeaderConductRecord[];
  leaderHypocrisy: Record<string, number>;
  leaderPrestige: Record<string, number>;
  opinionClaims: OpinionClaim[];
  behavioralCues: ObservableBehavioralCue[];
  colonyEdicts?: ActiveColonyEdict[];
  lastEdictEffectDay?: number;
  colonyTraditions?: ColonyTraditionId[];
}

type GameStateWithSocietyLegacy16 = GameState & {
  societyLegacy16?: SocietyLegacy16State;
};

const DEFAULT_STAPLE_PRICES: Record<StapleGoodKind, number> = {
  bread_ration: 4,
  warm_coat: 14,
  herbal_salve: 9,
  lamp_oil: 6,
  hearth_brew: 5,
};

const DEFAULT_CHARTER: CitizenRightsCharter = {
  rightToHearing: true,
  requireCorroboratingWitness: true,
  maxProportionalPenalty: 'detention',
  equalProtectionForNewcomers: true,
};

const PENALTY_RANK: Record<PenaltyKind, number> = {
  dismissed: 0,
  warning: 1,
  restitution_fine: 2,
  community_service: 3,
  detention: 4,
  exile: 5,
};

const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function safeNum(v: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return clamp(v, min, max);
}

function safeStr(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function safeStrArr(v: unknown, maxLen = 64): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const item of v) {
    if (typeof item === 'string' && item.length > 0) out.push(item);
    if (out.length >= maxLen) break;
  }
  return out;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function createZeroValueRecord(): Record<ColonistValueAxis, number> {
  return {
    fairness: 0,
    tradition: 0,
    merit: 0,
    compassion: 0,
    autonomy: 0,
    order: 0,
  };
}

export function createSocietyLegacy16State(): SocietyLegacy16State {
  return {
    version: 1,
    serial: 0,
    households: {},
    localCulture: {
      dominantDialect: 'frontier_cant',
      blendedTraditions: [],
      cohesionScore: 55,
      dialectFluency: {},
      integrationEvents: 0,
    },
    charter: { ...DEFAULT_CHARTER },
    lawCases: [],
    justiceReputation: 65,
    campSafetyScore: 68,
    profiles: {},
    conversations: [],
    unlockedIdeas: [],
    staplePrices: { ...DEFAULT_STAPLE_PRICES },
    workContracts: [],
    wageAccounts: {},
    laborDisputes: [],
    gatherings: [],
    successionHouses: {},
    complianceAxes: {},
    secrets: [],
    secretHooks: [],
    interHouseholdTies: [],
    culturalNorms: [],
    communityValueDrift: createZeroValueRecord(),
    triadDilemmas: [],
    lifeMarks: {},
    colonyHistory: [],
    leaderDecrees: {},
    leaderConductLog: [],
    leaderHypocrisy: {},
    leaderPrestige: {},
    opinionClaims: [],
    behavioralCues: [],
    colonyEdicts: [],
  };
}

function isValidSocietyLegacy16State(candidate: unknown): candidate is SocietyLegacy16State {
  if (!isPlainObject(candidate)) return false;
  const c = candidate as Partial<SocietyLegacy16State>;
  return (
    c.version === 1 &&
    typeof c.serial === 'number' &&
    Number.isSafeInteger(c.serial) &&
    c.serial >= 0 &&
    isPlainObject(c.households) &&
    isPlainObject(c.localCulture) &&
    isPlainObject(c.charter) &&
    Array.isArray(c.lawCases) &&
    typeof c.justiceReputation === 'number' &&
    Number.isFinite(c.justiceReputation) &&
    typeof c.campSafetyScore === 'number' &&
    Number.isFinite(c.campSafetyScore) &&
    isPlainObject(c.profiles) &&
    Array.isArray(c.conversations) &&
    Array.isArray(c.unlockedIdeas) &&
    isPlainObject(c.staplePrices) &&
    Array.isArray(c.workContracts) &&
    isPlainObject(c.wageAccounts) &&
    Array.isArray(c.laborDisputes) &&
    Array.isArray(c.gatherings) &&
    isPlainObject(c.successionHouses) &&
    isPlainObject(c.complianceAxes) &&
    Array.isArray(c.secrets) &&
    Array.isArray(c.interHouseholdTies) &&
    Array.isArray(c.culturalNorms) &&
    isPlainObject(c.communityValueDrift) &&
    Array.isArray(c.triadDilemmas) &&
    isPlainObject(c.lifeMarks) &&
    Array.isArray(c.colonyHistory) &&
    isPlainObject(c.leaderDecrees) &&
    Array.isArray(c.leaderConductLog) &&
    isPlainObject(c.leaderHypocrisy) &&
    isPlainObject(c.leaderPrestige) &&
    Array.isArray(c.opinionClaims) &&
    Array.isArray(c.behavioralCues)
  );
}

export function getSocietyLegacy16State(state: GameState): SocietyLegacy16State {
  const holder = state as GameStateWithSocietyLegacy16;
  if (isValidSocietyLegacy16State(holder.societyLegacy16)) {
    return holder.societyLegacy16;
  }
  const created = createSocietyLegacy16State();
  holder.societyLegacy16 = created;
  return created;
}

function nextId(store: SocietyLegacy16State, prefix: string): string {
  store.serial += 1;
  return `${prefix}_${store.serial}`;
}

function findPawn(state: GameState, id?: string): Pawn | undefined {
  if (!id) return undefined;
  return state.pawns.find((p) => p.id === id);
}

function findLivingColonist(state: GameState, id?: string): Pawn | undefined {
  if (!id) return undefined;
  return state.pawns.find((p) => p.id === id && p.faction === 'colony' && !p.dead);
}

function recordHistory(store: SocietyLegacy16State, day: number, category: string, text: string): void {
  store.colonyHistory.push({ day, category, text });
  if (store.colonyHistory.length > 96) {
    store.colonyHistory.splice(0, store.colonyHistory.length - 96);
  }
}

function ensureColonistProfile(state: GameState, pawnId: string): ColonistProfile {
  const store = getSocietyLegacy16State(state);
  const existing = store.profiles[pawnId];
  if (existing) return existing;

  const pawn = findPawn(state, pawnId);
  const values = createZeroValueRecord();
  const interests: ColonistInterest[] = [];
  const strengths: string[] = [];
  const flaws: string[] = [];

  if (pawn) {
    const trait = (pawn.trait || '').toLowerCase();
    if (trait.includes('kind') || trait.includes('empat') || trait.includes('care')) {
      values.compassion = 55;
      values.fairness = 45;
      strengths.push('empathetic_listener');
    } else if (trait.includes('steady') || trait.includes('stoic')) {
      values.order = 40;
      values.merit = 35;
      strengths.push('level_headed');
    } else if (trait.includes('brave') || trait.includes('bold')) {
      values.autonomy = 40;
      values.merit = 30;
      strengths.push('forthright');
    } else if (trait.includes('loner')) {
      values.autonomy = 60;
      values.order = -15;
      flaws.push('guarded');
    } else if (trait.includes('greedy') || trait.includes('abrasive')) {
      values.merit = 45;
      values.compassion = -35;
      flaws.push('sharp_tongued');
    } else {
      values.fairness = 25;
      values.tradition = 20;
    }

    if (pawn.skills.construction >= 6 || pawn.skills.mining >= 6) interests.push('craft');
    if (pawn.skills.growing >= 6 || pawn.skills.cooking >= 6) interests.push('horticulture');
    if (pawn.skills.medical >= 6) interests.push('medicine');
    if (pawn.skills.intellectual >= 6) interests.push('lore');
    if (pawn.skills.shooting >= 6 || pawn.skills.melee >= 6) interests.push('defense');
    if (pawn.isMayor) interests.push('governance');
  }
  if (interests.length === 0) interests.push('craft');

  const created: ColonistProfile = {
    pawnId,
    values,
    interests,
    strengths,
    flaws,
    loyaltyToLeader: 25,
  };
  store.profiles[pawnId] = created;
  return created;
}

function ensureWageAccount(state: GameState, pawnId: string): WageAccount {
  const store = getSocietyLegacy16State(state);
  const existing = store.wageAccounts[pawnId];
  if (existing) return existing;
  const created: WageAccount = {
    pawnId,
    walletSilver: 0,
    lifetimeEarned: 0,
    unpaidArrears: 0,
    preferredJob: 'general_labor',
    consumptionTier: 'destitute',
    civicSupportMod: -5,
    patronageBudget: 0,
    staplesOwned: {},
  };
  store.wageAccounts[pawnId] = created;
  return created;
}

function ensureComplianceAxes(state: GameState, pawnId: string): ComplianceAxes {
  const store = getSocietyLegacy16State(state);
  const existing = store.complianceAxes[pawnId];
  if (existing) return existing;
  const created: ComplianceAxes = {
    pawnId,
    voluntaryLoyalty: 55,
    coercedCompliance: 10,
    lastReason: 'initial_settlement',
  };
  store.complianceAxes[pawnId] = created;
  return created;
}

function ensureLifeMarkProfile(state: GameState, pawnId: string): LifeMarkProfile {
  const store = getSocietyLegacy16State(state);
  const existing = store.lifeMarks[pawnId];
  if (existing) return existing;
  const created: LifeMarkProfile = {
    pawnId,
    portraitMarks: [],
    capabilityModifiers: {
      moveSpeedMult: 1,
      workSpeedMult: 1,
      combatMult: 1,
      mentoringBonus: 0,
    },
    retired: false,
    rescuesPerformed: [],
    rescuedByHistory: [],
    migratedPreservedCount: 0,
  };
  store.lifeMarks[pawnId] = created;
  return created;
}

// ============================================================================
// RF-248: Household Condition, Origin, Services Received & Local Cultural Identity
// ============================================================================

const ORIGIN_DEFAULT_DIALECT: Record<HouseholdOrigin, DialectKind> = {
  founders: 'frontier_cant',
  riverfolk: 'river_tongue',
  highland_miners: 'highland_brogue',
  steppe_traders: 'trade_pidgin',
  refugees: 'river_tongue',
};

export function registerHousehold(
  state: GameState,
  input: {
    householdId: string;
    name: string;
    origin: HouseholdOrigin;
    dialect?: DialectKind;
    memberIds: string[];
    housingQuality?: number;
    foodSecurity?: number;
    trustInLeadership?: number;
  }
): { ok: boolean; reason?: string; household?: HouseholdProfile } {
  const store = getSocietyLegacy16State(state);
  const id = input.householdId.trim();
  if (!id || BLOCKED_KEYS.has(id)) {
    return { ok: false, reason: 'invalid_household_id' };
  }
  const uniqueMembers = Array.from(
    new Set(input.memberIds.filter((pid) => !!findLivingColonist(state, pid)))
  );
  if (uniqueMembers.length === 0) {
    return { ok: false, reason: 'no_living_members' };
  }

  const dialect = input.dialect ?? ORIGIN_DEFAULT_DIALECT[input.origin];
  const baseTrust =
    input.trustInLeadership ??
    (input.origin === 'founders' ? 35 : input.origin === 'refugees' ? 5 : 15);

  const profile: HouseholdProfile = {
    householdId: id,
    name: input.name.trim() || id,
    origin: input.origin,
    dialect,
    memberIds: uniqueMembers,
    housingQuality: clamp(input.housingQuality ?? 55, 0, 100),
    foodSecurity: clamp(input.foodSecurity ?? 60, 0, 100),
    servicesReceived: {
      medical: 0,
      shelter: 0,
      education: 0,
      security: 0,
      hearth: 0,
    },
    trustInLeadership: clamp(baseTrust, -100, 100),
    civicSupport: 50,
    tension: 20,
    activeNeeds: [],
    activeDemands: [],
    interminglingCount: 0,
    lastEvaluatedDay: state.day,
  };

  store.households[id] = profile;
  const fluencyBase = dialect === store.localCulture.dominantDialect ? 90 : 35;
  store.localCulture.dialectFluency[id] = fluencyBase;
  evaluateHouseholdCivicStanding(state, id);
  return { ok: true, household: store.households[id] };
}

export function recordHouseholdService(
  state: GameState,
  householdId: string,
  service: CivicServiceKind,
  qualityScore = 20
): { ok: boolean; reason?: string; report?: HouseholdStandingReport } {
  const store = getSocietyLegacy16State(state);
  const house = store.households[householdId];
  if (!house) return { ok: false, reason: 'unknown_household' };
  const gain = clamp(qualityScore, 1, 60);
  house.servicesReceived[service] = clamp((house.servicesReceived[service] ?? 0) + gain, 0, 100);
  house.trustInLeadership = clamp(house.trustInLeadership + Math.round(gain * 0.35), -100, 100);
  if (service === 'shelter') {
    house.housingQuality = clamp(house.housingQuality + Math.round(gain * 0.45), 0, 100);
  }
  if (service === 'hearth') {
    house.foodSecurity = clamp(house.foodSecurity + Math.round(gain * 0.3), 0, 100);
  }
  const report = evaluateHouseholdCivicStanding(state, householdId);
  return { ok: true, report: report ?? undefined };
}

export function recordInterHouseholdContact(
  state: GameState,
  householdAId: string,
  householdBId: string,
  context: 'shared_meal' | 'work_crew' | 'festival' | 'language_lesson'
): { ok: boolean; reason?: string; localCulture?: LocalCultureIdentity } {
  const store = getSocietyLegacy16State(state);
  if (householdAId === householdBId) return { ok: false, reason: 'same_household' };
  const houseA = store.households[householdAId];
  const houseB = store.households[householdBId];
  if (!houseA || !houseB) return { ok: false, reason: 'unknown_household' };

  houseA.interminglingCount += 1;
  houseB.interminglingCount += 1;
  store.localCulture.integrationEvents += 1;

  const fluencyGain = context === 'language_lesson' ? 18 : context === 'festival' ? 14 : 9;
  store.localCulture.dialectFluency[householdAId] = clamp(
    (store.localCulture.dialectFluency[householdAId] ?? 40) + fluencyGain,
    0,
    100
  );
  store.localCulture.dialectFluency[householdBId] = clamp(
    (store.localCulture.dialectFluency[householdBId] ?? 40) + fluencyGain,
    0,
    100
  );

  // Strengthen relations between representatives
  const repA = findLivingColonist(state, houseA.memberIds[0]);
  const repB = findLivingColonist(state, houseB.memberIds[0]);
  if (repA && repB) {
    adjustRelation(state, repA.id, repB.id, 6);
    adjustRelation(state, repB.id, repA.id, 6);
  }

  // Emergent blended tradition when distinct origins mingle repeatedly
  if (houseA.origin !== houseB.origin) {
    const traditionTag = `${houseA.origin}_${houseB.origin}_${context}`;
    if (!store.localCulture.blendedTraditions.includes(traditionTag)) {
      store.localCulture.blendedTraditions.push(traditionTag);
    }
    if (
      store.localCulture.integrationEvents >= 3 &&
      store.localCulture.blendedTraditions.length >= 2
    ) {
      store.localCulture.dominantDialect = 'blended_common';
    }
  }

  const fluencyValues = Object.values(store.localCulture.dialectFluency);
  const avgFluency =
    fluencyValues.length > 0
      ? fluencyValues.reduce((sum, v) => sum + v, 0) / fluencyValues.length
      : 50;
  store.localCulture.cohesionScore = clamp(
    Math.round(avgFluency * 0.6 + store.localCulture.blendedTraditions.length * 8 + 15),
    0,
    100
  );

  evaluateHouseholdCivicStanding(state, householdAId);
  evaluateHouseholdCivicStanding(state, householdBId);
  return { ok: true, localCulture: store.localCulture };
}

export function evaluateHouseholdCivicStanding(
  state: GameState,
  householdId: string
): HouseholdStandingReport | null {
  const store = getSocietyLegacy16State(state);
  const house = store.households[householdId];
  if (!house) return null;

  const liveMembers = house.memberIds
    .map((id) => findLivingColonist(state, id))
    .filter((p): p is Pawn => !!p);

  const avgMood =
    liveMembers.length > 0
      ? liveMembers.reduce((sum, p) => sum + p.mood, 0) / liveMembers.length
      : 45;
  const avgFood =
    liveMembers.length > 0
      ? liveMembers.reduce((sum, p) => sum + p.food, 0) / liveMembers.length
      : house.foodSecurity;
  const sickCount = liveMembers.filter((p) => !!p.illness).length;

  const effectiveFood = Math.round((house.foodSecurity + avgFood) / 2);
  const services = house.servicesReceived;
  const serviceCoverageScore = clamp(
    Math.round(
      (services.medical +
        services.shelter +
        services.education +
        services.security +
        services.hearth) /
        5
    ),
    0,
    100
  );

  const dialectFluency = store.localCulture.dialectFluency[householdId] ?? 50;
  const culturalIntegrationScore = clamp(
    Math.round(dialectFluency * 0.7 + Math.min(30, house.interminglingCount * 8)),
    0,
    100
  );

  const needs: string[] = [];
  const demands: string[] = [];

  if (house.housingQuality < 45) {
    needs.push('adequate_housing');
    demands.push('Upgrade shelter insulation and bedding');
  }
  if (effectiveFood < 45) {
    needs.push('food_security');
    demands.push('Guarantee daily hearth rations');
  }
  if (sickCount > 0 && services.medical < 30) {
    needs.push('medical_care');
    demands.push('Provide clinic triage and medicine');
  }
  if (house.origin !== 'founders' && culturalIntegrationScore < 50) {
    needs.push('cultural_inclusion');
    demands.push('Recognize newcomer dialect and council seat');
  }
  if (house.trustInLeadership < 0) {
    needs.push('leadership_accountability');
    demands.push('Hold open hearing on local grievances');
  }

  const originFriction =
    house.origin === 'founders' ? 0 : Math.max(0, Math.round((60 - culturalIntegrationScore) * 0.35));
  const rawSupport =
    house.housingQuality * 0.22 +
    effectiveFood * 0.22 +
    serviceCoverageScore * 0.22 +
    ((house.trustInLeadership + 100) / 2) * 0.24 +
    avgMood * 0.1 -
    originFriction * 0.5;

  const civicSupport = clamp(Math.round(rawSupport), 0, 100);
  const tension = clamp(
    Math.round(100 - civicSupport + originFriction + demands.length * 5 - services.security * 0.15),
    0,
    100
  );

  house.civicSupport = civicSupport;
  house.tension = tension;
  house.activeNeeds = needs;
  house.activeDemands = demands;
  house.lastEvaluatedDay = state.day;

  return {
    householdId: house.householdId,
    name: house.name,
    origin: house.origin,
    dialect: house.dialect,
    civicSupport,
    tension,
    trustInLeadership: house.trustInLeadership,
    serviceCoverageScore,
    culturalIntegrationScore,
    activeNeeds: [...needs],
    activeDemands: [...demands],
    summary: `${house.name} (${house.origin}): support ${civicSupport}%, tension ${tension}%, needs=${needs.join(',') || 'none'}.`,
  };
}

// ============================================================================
// RF-249: Law & Infraction Resolution + Migration Reputation Pull
// ============================================================================

export function setCitizenRightsCharter(
  state: GameState,
  patch: Partial<CitizenRightsCharter>
): CitizenRightsCharter {
  const store = getSocietyLegacy16State(state);
  store.charter = {
    rightToHearing: patch.rightToHearing ?? store.charter.rightToHearing,
    requireCorroboratingWitness:
      patch.requireCorroboratingWitness ?? store.charter.requireCorroboratingWitness,
    maxProportionalPenalty: patch.maxProportionalPenalty ?? store.charter.maxProportionalPenalty,
    equalProtectionForNewcomers:
      patch.equalProtectionForNewcomers ?? store.charter.equalProtectionForNewcomers,
  };
  return { ...store.charter };
}

function computeProportionatePenalty(severity: number, credibleWitnesses: number): PenaltyKind {
  if (credibleWitnesses === 0) return 'dismissed';
  if (severity < 25) return 'warning';
  if (severity < 50) return 'restitution_fine';
  if (severity < 72) return 'community_service';
  if (severity < 90) return 'detention';
  return 'exile';
}

export function resolveInfractionCase(
  state: GameState,
  input: {
    accusedId: string;
    victimId?: string;
    infraction: InfractionKind;
    severity: number; // 1..100
    witnessIds: string[];
    hearingHeld: boolean;
    chosenPenalty: PenaltyKind;
    accusedIsNewcomer?: boolean;
  }
): { ok: boolean; reason?: string; record?: LawCaseRecord } {
  const store = getSocietyLegacy16State(state);
  const accused = findLivingColonist(state, input.accusedId);
  if (!accused) return { ok: false, reason: 'invalid_accused' };

  const severity = clamp(Math.round(input.severity), 1, 100);
  // Credible witnesses must be living colonists present at camp and distinct from the accused.
  const credibleWitnessIds = Array.from(
    new Set(
      input.witnessIds.filter((wid) => {
        if (wid === accused.id) return false;
        const w = findLivingColonist(state, wid);
        return !!w && isAtCamp(w);
      })
    )
  );

  const proportionatePenalty = computeProportionatePenalty(severity, credibleWitnessIds.length);
  const rightsViolated: string[] = [];

  if (store.charter.rightToHearing && !input.hearingHeld && input.chosenPenalty !== 'dismissed') {
    rightsViolated.push('denied_fair_hearing');
  }
  if (
    store.charter.requireCorroboratingWitness &&
    credibleWitnessIds.length === 0 &&
    input.chosenPenalty !== 'dismissed'
  ) {
    rightsViolated.push('punished_without_witness');
  }
  if (PENALTY_RANK[input.chosenPenalty] > PENALTY_RANK[store.charter.maxProportionalPenalty]) {
    rightsViolated.push('exceeded_charter_penalty_cap');
  }
  const penaltyGap = PENALTY_RANK[input.chosenPenalty] - PENALTY_RANK[proportionatePenalty];
  const disproportionate = penaltyGap > 0 || (credibleWitnessIds.length > 0 && severity >= 65 && input.chosenPenalty === 'dismissed');
  if (penaltyGap > 0) {
    rightsViolated.push('disproportionate_punishment');
  }
  if (store.charter.equalProtectionForNewcomers && input.accusedIsNewcomer && penaltyGap > 0) {
    rightsViolated.push('newcomer_bias');
  }

  let trustFallout = 0;
  let campSafetyDelta = 0;
  let justiceReputationDelta = 0;

  if (rightsViolated.length > 0) {
    trustFallout = -(rightsViolated.length * 11 + Math.max(0, penaltyGap) * 7);
    justiceReputationDelta = -(rightsViolated.length * 9 + Math.max(0, penaltyGap) * 5);
    campSafetyDelta = input.chosenPenalty === 'exile' || input.chosenPenalty === 'detention' ? 2 : -4;
  } else if (credibleWitnessIds.length > 0 && input.chosenPenalty === 'dismissed' && severity >= 55) {
    // Impunity for serious witnessed offense hurts safety & trust
    trustFallout = -12;
    justiceReputationDelta = -10;
    campSafetyDelta = -14;
  } else {
    trustFallout = 6;
    justiceReputationDelta = 7;
    campSafetyDelta = input.chosenPenalty === 'dismissed' ? 0 : 8;
  }

  store.justiceReputation = clamp(store.justiceReputation + justiceReputationDelta, 0, 100);
  store.campSafetyScore = clamp(store.campSafetyScore + campSafetyDelta, 0, 100);

  // Propagate trust fallout to households and mayor relations
  for (const house of Object.values(store.households)) {
    const involvesHouse =
      house.memberIds.includes(accused.id) ||
      (input.victimId ? house.memberIds.includes(input.victimId) : false);
    const delta = involvesHouse ? trustFallout : Math.round(trustFallout * 0.45);
    house.trustInLeadership = clamp(house.trustInLeadership + delta, -100, 100);
  }

  const mayor = state.pawns.find((p) => p.faction === 'colony' && !p.dead && p.isMayor);
  if (mayor && mayor.id !== accused.id) {
    adjustRelation(state, accused.id, mayor.id, trustFallout);
    for (const wid of credibleWitnessIds) {
      if (wid !== mayor.id) {
        adjustRelation(state, wid, mayor.id, Math.round(trustFallout * 0.6));
      }
    }
  }

  addPawnMemory(state, accused, {
    kind: rightsViolated.length > 0 ? 'betrayal' : 'kept_promise',
    moodDelta: rightsViolated.length > 0 ? -12 : -2,
    opinionDelta: 0,
    summary:
      rightsViolated.length > 0
        ? `Faced harsh ${input.chosenPenalty} without full rights for ${input.infraction}.`
        : `Received proportionate ${input.chosenPenalty} hearing for ${input.infraction}.`,
  });

  const record: LawCaseRecord = {
    id: nextId(store, 'case'),
    day: state.day,
    accusedId: accused.id,
    victimId: input.victimId,
    infraction: input.infraction,
    severity,
    witnessIds: [...input.witnessIds],
    credibleWitnessIds,
    hearingHeld: input.hearingHeld,
    rightsViolated,
    chosenPenalty: input.chosenPenalty,
    proportionatePenalty,
    disproportionate,
    trustFallout,
    campSafetyDelta,
    justiceReputationDelta,
    summary: `${accused.name} (${input.infraction}, sev ${severity}): penalty=${input.chosenPenalty} vs proportionate=${proportionatePenalty}, violations=${rightsViolated.length}.`,
  };

  store.lawCases.push(record);
  recordHistory(store, state.day, 'justice', record.summary);
  return { ok: true, record };
}

export function evaluateMigrationReputation(state: GameState): MigrationAttractionReport {
  const store = getSocietyLegacy16State(state);
  const recentCases = store.lawCases.slice(-6);
  const recentViolations = recentCases.reduce((sum, c) => sum + c.rightsViolated.length, 0);
  const fairnessRating = clamp(
    Math.round(store.justiceReputation * 0.65 + store.campSafetyScore * 0.35 - recentViolations * 4),
    0,
    100
  );

  let expectedNewcomerFlow: MigrationAttractionReport['expectedNewcomerFlow'] = 'steady';
  const reasons: string[] = [];

  if (fairnessRating >= 75 && store.campSafetyScore >= 65) {
    expectedNewcomerFlow = 'surging';
    reasons.push('Word spreads of fair hearings and safe streets.');
  } else if (fairnessRating >= 50) {
    expectedNewcomerFlow = 'steady';
    reasons.push('Travelers view the camp as workable and predictable.');
  } else if (fairnessRating >= 30) {
    expectedNewcomerFlow = 'hesitant';
    reasons.push('Rumors of uneven justice make newcomers cautious.');
  } else {
    expectedNewcomerFlow = 'avoiding';
    reasons.push('Arbitrary punishments or rampant impunity deter migrants.');
  }

  if (recentViolations > 0) {
    reasons.push(`${recentViolations} recent citizen-rights violations noted by caravans.`);
  }
  if (store.campSafetyScore < 45) {
    reasons.push('Unchecked crime lowers perceived camp security.');
  }

  return {
    justiceScore: store.justiceReputation,
    safetyScore: store.campSafetyScore,
    fairnessRating,
    expectedNewcomerFlow,
    recentRightsViolations: recentViolations,
    reasons,
  };
}

// ============================================================================
// RF-250: Two-Colonist Deep Conversation Engine
// ============================================================================

export function configureColonistProfile(
  state: GameState,
  pawnId: string,
  patch: {
    values?: Partial<Record<ColonistValueAxis, number>>;
    interests?: ColonistInterest[];
    strengths?: string[];
    flaws?: string[];
    loyaltyToLeader?: number;
  }
): ColonistProfile | null {
  if (!findPawn(state, pawnId)) return null;
  const profile = ensureColonistProfile(state, pawnId);
  if (patch.values) {
    for (const axis of VALUE_AXES) {
      if (typeof patch.values[axis] === 'number') {
        profile.values[axis] = clamp(patch.values[axis]!, -100, 100);
      }
    }
  }
  if (patch.interests && patch.interests.length > 0) {
    profile.interests = Array.from(new Set(patch.interests));
  }
  if (patch.strengths) profile.strengths = Array.from(new Set(patch.strengths));
  if (patch.flaws) profile.flaws = Array.from(new Set(patch.flaws));
  if (typeof patch.loyaltyToLeader === 'number') {
    profile.loyaltyToLeader = clamp(patch.loyaltyToLeader, -100, 100);
  }
  return profile;
}

function computeValueAlignment(a: ColonistProfile, b: ColonistProfile): number {
  let diffSum = 0;
  for (const axis of VALUE_AXES) {
    diffSum += Math.abs(a.values[axis] - b.values[axis]);
  }
  // Max possible diffSum = 6 * 200 = 1200 -> map to +100..-100
  return clamp(Math.round(100 - (diffSum / 1200) * 200), -100, 100);
}

export function runDeepConversation(
  state: GameState,
  speakerId: string,
  listenerId: string,
  topic: ConversationTopic
): { ok: boolean; reason?: string; record?: ConversationRecord } {
  const store = getSocietyLegacy16State(state);
  if (speakerId === listenerId) return { ok: false, reason: 'cannot_converse_with_self' };
  const speaker = findLivingColonist(state, speakerId);
  const listener = findLivingColonist(state, listenerId);
  if (!speaker || !listener) return { ok: false, reason: 'missing_or_dead_participant' };
  if (!isAtCamp(speaker) || !isAtCamp(listener)) return { ok: false, reason: 'participant_away' };

  const profA = ensureColonistProfile(state, speaker.id);
  const profB = ensureColonistProfile(state, listener.id);
  const sharedInterests = profA.interests.filter((i) => profB.interests.includes(i));
  const valueAlignment = computeValueAlignment(profA, profB);

  const memoriesReferenced: string[] = [];
  let memoryBias = 0;
  for (const mem of [...(speaker.memories ?? []), ...(listener.memories ?? [])]) {
    if (mem.otherId === listener.id || mem.otherId === speaker.id) {
      memoriesReferenced.push(mem.summary);
      if (mem.kind === 'betrayal' || mem.kind === 'broken_promise' || mem.kind === 'insult') {
        memoryBias -= 18;
      } else if (mem.kind === 'saved_life' || mem.kind === 'owed_life' || mem.kind === 'kept_promise') {
        memoryBias += 16;
      }
    }
    if (memoriesReferenced.length >= 4) break;
  }

  const strengthBonus =
    (profA.strengths.includes('empathetic_listener') || profB.strengths.includes('empathetic_listener')
      ? 10
      : 0) +
    (profA.strengths.includes('level_headed') || profB.strengths.includes('level_headed') ? 6 : 0);
  const flawPenalty =
    (profA.flaws.includes('sharp_tongued') || profB.flaws.includes('sharp_tongued') ? 16 : 0) +
    (profA.flaws.includes('guarded') || profB.flaws.includes('guarded') ? 8 : 0);

  const harmonyScore = valueAlignment + sharedInterests.length * 18 + memoryBias + strengthBonus - flawPenalty;

  let outcomeKind: ConversationOutcomeKind;
  let opinionDeltaAtoB = 0;
  let opinionDeltaBtoA = 0;
  let loyaltyDeltaSpeaker = 0;
  let loyaltyDeltaListener = 0;
  let unlockedIdea: ConversationRecord['unlockedIdea'];
  let longTermEffect = '';

  if (
    (topic === 'shared_craft' || topic === 'trade_idea') &&
    sharedInterests.length > 0 &&
    harmonyScore >= 20
  ) {
    outcomeKind = 'idea_sparked';
    opinionDeltaAtoB = 8;
    opinionDeltaBtoA = 8;
    const focusInterest = sharedInterests[0];
    const ideaSkill: SkillKey =
      focusInterest === 'medicine'
        ? 'medical'
        : focusInterest === 'horticulture'
          ? 'growing'
          : focusInterest === 'lore'
            ? 'intellectual'
            : focusInterest === 'defense'
              ? 'shooting'
              : 'construction';
    const ideaId = nextId(store, 'idea');
    const ideaLabel = `Joint ${focusInterest} improvement by ${speaker.name} & ${listener.name}`;
    unlockedIdea = { id: ideaId, label: ideaLabel, skill: ideaSkill };
    store.unlockedIdeas.push({
      id: ideaId,
      label: ideaLabel,
      day: state.day,
      byIds: [speaker.id, listener.id],
      skill: ideaSkill,
    });
    longTermEffect = `Unlocked new civic/craft idea (${ideaLabel}).`;
  } else if (topic === 'leadership_conduct' || topic === 'colony_policy') {
    if (valueAlignment < -15 || memoryBias < -10) {
      outcomeKind = 'disagreement_exposed';
      opinionDeltaAtoB = -9;
      opinionDeltaBtoA = -9;
      loyaltyDeltaListener = profA.loyaltyToLeader < 0 ? -6 : 4;
      longTermEffect = 'Exposed deep ideological split on colony direction.';
    } else {
      outcomeKind = 'loyalty_shifted';
      opinionDeltaAtoB = 5;
      opinionDeltaBtoA = 6;
      const pull = Math.round((profA.loyaltyToLeader - profB.loyaltyToLeader) * 0.35);
      loyaltyDeltaListener = pull === 0 ? (profA.loyaltyToLeader >= 0 ? 6 : -6) : pull;
      loyaltyDeltaSpeaker = Math.round((profB.loyaltyToLeader - profA.loyaltyToLeader) * 0.15);
      longTermEffect = `Shifted ${listener.name}'s loyalty by ${loyaltyDeltaListener >= 0 ? '+' : ''}${loyaltyDeltaListener}.`;
    }
  } else if (harmonyScore < -15) {
    outcomeKind = topic === 'past_grievance' ? 'conflict_escalated' : 'disagreement_exposed';
    opinionDeltaAtoB = -12;
    opinionDeltaBtoA = -12;
    longTermEffect = 'Unresolved values clash hardened mutual distrust.';
  } else {
    outcomeKind = 'bond_deepened';
    opinionDeltaAtoB = 7;
    opinionDeltaBtoA = 7;
    longTermEffect = 'Shared understanding strengthened mutual trust.';
  }

  profA.loyaltyToLeader = clamp(profA.loyaltyToLeader + loyaltyDeltaSpeaker, -100, 100);
  profB.loyaltyToLeader = clamp(profB.loyaltyToLeader + loyaltyDeltaListener, -100, 100);

  if (loyaltyDeltaListener !== 0) {
    const axesB = ensureComplianceAxes(state, listener.id);
    axesB.voluntaryLoyalty = clamp(axesB.voluntaryLoyalty + Math.round(loyaltyDeltaListener * 0.6), 0, 100);
    axesB.lastReason = `conversation_${topic}`;
  }

  adjustRelation(state, speaker.id, listener.id, opinionDeltaAtoB);
  adjustRelation(state, listener.id, speaker.id, opinionDeltaBtoA);

  addPawnMemory(state, speaker, {
    kind: outcomeKind === 'conflict_escalated' || outcomeKind === 'disagreement_exposed' ? 'insult' : 'chat',
    otherId: listener.id,
    otherName: listener.name,
    moodDelta: opinionDeltaAtoB >= 0 ? 4 : -5,
    opinionDelta: 0,
    summary: `${outcomeKind} with ${listener.name} over ${topic}.`,
  });
  addPawnMemory(state, listener, {
    kind: outcomeKind === 'conflict_escalated' || outcomeKind === 'disagreement_exposed' ? 'insult' : 'chat',
    otherId: speaker.id,
    otherName: speaker.name,
    moodDelta: opinionDeltaBtoA >= 0 ? 4 : -5,
    opinionDelta: 0,
    summary: `${outcomeKind} with ${speaker.name} over ${topic}.`,
  });

  const record: ConversationRecord = {
    id: nextId(store, 'conv'),
    day: state.day,
    speakerId: speaker.id,
    listenerId: listener.id,
    topic,
    sharedInterests,
    valueAlignment,
    memoriesReferenced,
    outcomeKind,
    opinionDeltaAtoB,
    opinionDeltaBtoA,
    loyaltyDeltaSpeaker,
    loyaltyDeltaListener,
    unlockedIdea,
    longTermEffect,
  };
  store.conversations.push(record);
  return { ok: true, record };
}

// ============================================================================
// RF-252: Citizen Wages, Consumption Bounds, Job Preference & Patronage
// ============================================================================

export function setStapleMarketPrices(
  state: GameState,
  prices: Partial<Record<StapleGoodKind, number>>
): Record<StapleGoodKind, number> {
  const store = getSocietyLegacy16State(state);
  for (const key of Object.keys(DEFAULT_STAPLE_PRICES) as StapleGoodKind[]) {
    if (typeof prices[key] === 'number' && Number.isFinite(prices[key]!)) {
      store.staplePrices[key] = clamp(Math.round(prices[key]!), 1, 500);
    }
  }
  return { ...store.staplePrices };
}

function recalcWageAccountStanding(store: SocietyLegacy16State, acc: WageAccount): void {
  const stapleCount = Object.values(acc.staplesOwned).reduce((sum, n) => sum + (n ?? 0), 0);
  const liquid = acc.walletSilver;
  if (liquid >= 30 || (liquid >= 18 && stapleCount >= 2)) {
    acc.consumptionTier = 'comfortable';
  } else if (liquid >= 12 || stapleCount >= 1) {
    acc.consumptionTier = 'modest';
  } else if (liquid >= 4) {
    acc.consumptionTier = 'subsistence';
  } else {
    acc.consumptionTier = 'destitute';
  }

  // Patronage budget is strictly bounded by surplus above basic bread_ration cost
  const basicCost = store.staplePrices.bread_ration;
  acc.patronageBudget = Math.max(0, Math.floor((liquid - basicCost) * 0.6));

  const tierMod =
    acc.consumptionTier === 'comfortable'
      ? 14
      : acc.consumptionTier === 'modest'
        ? 6
        : acc.consumptionTier === 'subsistence'
          ? -2
          : -12;
  const arrearsPenalty = Math.min(30, Math.floor(acc.unpaidArrears * 1.5));
  acc.civicSupportMod = clamp(tierMod - arrearsPenalty, -40, 25);
}

export function createWorkContract(
  state: GameState,
  input: {
    workerId: string;
    workplaceType: string;
    wagePerCycle: number;
    cycleDays?: number;
  }
): { ok: boolean; reason?: string; contract?: BuildingWorkContract } {
  const store = getSocietyLegacy16State(state);
  const worker = findLivingColonist(state, input.workerId);
  if (!worker) return { ok: false, reason: 'invalid_worker' };
  const wage = Math.round(input.wagePerCycle);
  if (!Number.isFinite(wage) || wage <= 0) return { ok: false, reason: 'invalid_wage' };
  const cycleDays = clamp(Math.round(input.cycleDays ?? 3), 1, 30);

  const contract: BuildingWorkContract = {
    id: nextId(store, 'contract'),
    workplaceType: input.workplaceType.trim() || 'workshop',
    workerId: worker.id,
    wagePerCycle: wage,
    cycleDays,
    lastPaidDay: state.day,
    arrears: 0,
    active: true,
  };
  store.workContracts.push(contract);
  const acc = ensureWageAccount(state, worker.id);
  acc.preferredJob = contract.workplaceType;
  recalcWageAccountStanding(store, acc);
  return { ok: true, contract };
}

export function settleWorkContractPayroll(
  state: GameState,
  contractId: string
): { ok: boolean; reason?: string; paidSilver: number; addedArrears: number; walletSilver: number } {
  const store = getSocietyLegacy16State(state);
  const contract = store.workContracts.find((c) => c.id === contractId && c.active);
  if (!contract) return { ok: false, reason: 'contract_not_found', paidSilver: 0, addedArrears: 0, walletSilver: 0 };

  const worker = findLivingColonist(state, contract.workerId);
  if (!worker) return { ok: false, reason: 'worker_unavailable', paidSilver: 0, addedArrears: 0, walletSilver: 0 };

  const acc = ensureWageAccount(state, worker.id);
  const due = contract.wagePerCycle + contract.arrears;
  const treasury = Math.max(0, Math.floor(state.resources.silver ?? 0));
  const paid = Math.min(due, treasury);
  const unpaid = due - paid;

  // Never mint free silver: deduct paid amount directly from colony treasury
  state.resources.silver = treasury - paid;
  acc.walletSilver += paid;
  acc.lifetimeEarned += paid;
  contract.arrears = unpaid;
  acc.unpaidArrears = store.workContracts
    .filter((c) => c.workerId === worker.id && c.active)
    .reduce((sum, c) => sum + c.arrears, 0);
  contract.lastPaidDay = state.day;

  // Unpaid arrears shift job preference away from defaulting workplace
  if (unpaid > 0) {
    acc.preferredJob = `seeking_paid_work_away_from_${contract.workplaceType}`;
  } else {
    // Prefer highest-wage solvent active contract
    const bestContract = store.workContracts
      .filter((c) => c.workerId === worker.id && c.active && c.arrears === 0)
      .sort((a, b) => b.wagePerCycle - a.wagePerCycle)[0];
    if (bestContract) acc.preferredJob = bestContract.workplaceType;
  }

  recalcWageAccountStanding(store, acc);
  return {
    ok: true,
    paidSilver: paid,
    addedArrears: unpaid,
    walletSilver: acc.walletSilver,
  };
}

export function purchaseStapleGood(
  state: GameState,
  pawnId: string,
  good: StapleGoodKind,
  quantity = 1
): StaplePurchaseResult {
  const store = getSocietyLegacy16State(state);
  const pawn = findLivingColonist(state, pawnId);
  const acc = ensureWageAccount(state, pawnId);
  if (!pawn) {
    return {
      ok: false,
      reason: 'invalid_citizen',
      spentSilver: 0,
      remainingWallet: acc.walletSilver,
      consumptionTier: acc.consumptionTier,
      patronageBudget: acc.patronageBudget,
    };
  }
  const qty = Math.floor(quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    return {
      ok: false,
      reason: 'invalid_quantity',
      spentSilver: 0,
      remainingWallet: acc.walletSilver,
      consumptionTier: acc.consumptionTier,
      patronageBudget: acc.patronageBudget,
    };
  }
  const unitPrice = store.staplePrices[good] ?? DEFAULT_STAPLE_PRICES[good];
  const totalCost = unitPrice * qty;
  if (acc.walletSilver < totalCost) {
    recalcWageAccountStanding(store, acc);
    return {
      ok: false,
      reason: 'insufficient_wages',
      spentSilver: 0,
      remainingWallet: acc.walletSilver,
      consumptionTier: acc.consumptionTier,
      patronageBudget: acc.patronageBudget,
    };
  }

  acc.walletSilver -= totalCost;
  acc.staplesOwned[good] = (acc.staplesOwned[good] ?? 0) + qty;
  acc.lastPurchaseDay = state.day;

  if (good === 'bread_ration') pawn.food = clamp(pawn.food + 15 * qty, 0, 100);
  if (good === 'hearth_brew' || good === 'warm_coat') pawn.mood = clamp(pawn.mood + 6 * qty, 0, 100);

  recalcWageAccountStanding(store, acc);
  return {
    ok: true,
    reason: 'purchased',
    spentSilver: totalCost,
    remainingWallet: acc.walletSilver,
    consumptionTier: acc.consumptionTier,
    patronageBudget: acc.patronageBudget,
  };
}

export function evaluateCitizenEconomicStanding(
  state: GameState,
  pawnId: string
): CitizenEconomicStanding {
  const store = getSocietyLegacy16State(state);
  const acc = ensureWageAccount(state, pawnId);
  recalcWageAccountStanding(store, acc);
  const affordableStaples = (Object.keys(store.staplePrices) as StapleGoodKind[]).filter(
    (g) => acc.walletSilver >= store.staplePrices[g]
  );
  return {
    pawnId,
    walletSilver: acc.walletSilver,
    unpaidArrears: acc.unpaidArrears,
    consumptionTier: acc.consumptionTier,
    civicSupportMod: acc.civicSupportMod,
    patronageCapacity: acc.patronageBudget,
    preferredJob: acc.preferredJob,
    affordableStaples,
  };
}

// ============================================================================
// RF-253: Unfair Treatment, Grievances, Strikes & Leadership Challenges
// ============================================================================

const BLOC_CONCESSIONS: Record<SocialBloc, string> = {
  workers: 'Clear wage arrears and end mandatory overtime',
  newcomers: 'Guarantee equal hearing rights and newcomer housing quota',
  artisans: 'Protect workshop autonomy and tool upkeep stipend',
  founders: 'Honor founding council representation',
  caretakers: 'Stock clinic medicine and rotate rest shifts',
};

export function registerUnfairTreatment(
  state: GameState,
  input: {
    bloc: SocialBloc;
    cause: GrievanceCause;
    spokespersonId: string;
    participantIds: string[];
    severityDelta: number;
    requiredSilverCost?: number;
  }
): { ok: boolean; reason?: string; dispute?: LaborDispute } {
  const store = getSocietyLegacy16State(state);
  const spokesperson = findLivingColonist(state, input.spokespersonId);
  if (!spokesperson) return { ok: false, reason: 'invalid_spokesperson' };

  const participants = Array.from(
    new Set([
      spokesperson.id,
      ...input.participantIds.filter((id) => !!findLivingColonist(state, id)),
    ])
  );
  const delta = clamp(Math.round(input.severityDelta), 5, 100);

  let dispute = store.laborDisputes.find(
    (d) => d.bloc === input.bloc && d.stage !== 'resolved'
  );

  if (!dispute) {
    dispute = {
      id: nextId(store, 'dispute'),
      day: state.day,
      bloc: input.bloc,
      cause: input.cause,
      spokespersonId: spokesperson.id,
      participantIds: participants,
      severity: delta,
      stage: 'grievance',
      demandedConcession: BLOC_CONCESSIONS[input.bloc],
      requiredSilverCost: Math.max(0, Math.round(input.requiredSilverCost ?? 15)),
      workOutputPenaltyPct: 0,
      notes: [`Day ${state.day}: ${input.bloc} raised grievance over ${input.cause}.`],
    };
    store.laborDisputes.push(dispute);
  } else {
    dispute.severity = clamp(dispute.severity + delta, 0, 100);
    dispute.participantIds = Array.from(new Set([...dispute.participantIds, ...participants]));
    dispute.notes.push(`Day ${state.day}: Escalated by ${input.cause} (+${delta}).`);
  }

  if (dispute.severity >= 75) {
    dispute.stage = 'leadership_challenge';
    dispute.workOutputPenaltyPct = 55;
  } else if (dispute.severity >= 45) {
    dispute.stage = 'work_stoppage';
    dispute.workOutputPenaltyPct = 35;
  } else {
    dispute.stage = 'grievance';
    dispute.workOutputPenaltyPct = 10;
  }

  // Unfair treatment lowers voluntary loyalty of participants
  for (const pid of dispute.participantIds) {
    const axes = ensureComplianceAxes(state, pid);
    axes.voluntaryLoyalty = clamp(axes.voluntaryLoyalty - Math.round(delta * 0.3), 0, 100);
    axes.lastReason = `unfair_treatment_${input.cause}`;
  }

  return { ok: true, dispute };
}

export function resolveLaborDispute(
  state: GameState,
  disputeId: string,
  resolution: {
    method: DisputeResolutionMethod;
    successorId?: string;
    reformCharterPatch?: Partial<CitizenRightsCharter>;
  }
): { ok: boolean; reason?: string; dispute?: LaborDispute } {
  const store = getSocietyLegacy16State(state);
  const dispute = store.laborDisputes.find((d) => d.id === disputeId);
  if (!dispute) return { ok: false, reason: 'dispute_not_found' };
  if (dispute.stage === 'resolved') return { ok: false, reason: 'already_resolved' };

  if (resolution.method === 'concession') {
    const treasury = Math.max(0, Math.floor(state.resources.silver ?? 0));
    if (treasury < dispute.requiredSilverCost) {
      return { ok: false, reason: 'insufficient_silver_for_concession' };
    }
    state.resources.silver = treasury - dispute.requiredSilverCost;
    // Distribute concession silver across participants
    const perCapita = Math.floor(dispute.requiredSilverCost / Math.max(1, dispute.participantIds.length));
    for (const pid of dispute.participantIds) {
      const acc = ensureWageAccount(state, pid);
      acc.walletSilver += perCapita;
      recalcWageAccountStanding(store, acc);
      const axes = ensureComplianceAxes(state, pid);
      axes.voluntaryLoyalty = clamp(axes.voluntaryLoyalty + 18, 0, 100);
      axes.lastReason = 'concession_granted';
    }
    if (state.activeEdict === 'overtime') state.activeEdict = 'balanced';
  } else if (resolution.method === 'reform') {
    setCitizenRightsCharter(state, {
      rightToHearing: true,
      equalProtectionForNewcomers: true,
      ...(resolution.reformCharterPatch ?? {}),
    });
    store.justiceReputation = clamp(store.justiceReputation + 10, 0, 100);
    for (const pid of dispute.participantIds) {
      const axes = ensureComplianceAxes(state, pid);
      axes.voluntaryLoyalty = clamp(axes.voluntaryLoyalty + 15, 0, 100);
      axes.lastReason = 'institutional_reform';
    }
  } else if (resolution.method === 'succession') {
    const successor = findLivingColonist(state, resolution.successorId);
    if (!successor) return { ok: false, reason: 'invalid_successor' };
    for (const p of state.pawns) {
      if (p.faction === 'colony') p.isMayor = p.id === successor.id;
    }
    dispute.successorId = successor.id;
    for (const pid of dispute.participantIds) {
      const axes = ensureComplianceAxes(state, pid);
      axes.voluntaryLoyalty = clamp(axes.voluntaryLoyalty + 22, 0, 100);
      axes.lastReason = 'peaceful_succession';
    }
    recordHistory(store, state.day, 'politics', `${successor.name} assumed leadership to resolve ${dispute.bloc} challenge.`);
  } else if (resolution.method === 'cracked_down') {
    // Crackdown suppresses stoppage via fear: coerced compliance rises, voluntary loyalty plunges!
    for (const pid of dispute.participantIds) {
      const axes = ensureComplianceAxes(state, pid);
      axes.coercedCompliance = clamp(axes.coercedCompliance + 30, 0, 100);
      axes.voluntaryLoyalty = clamp(axes.voluntaryLoyalty - 22, 0, 100);
      axes.lastReason = 'strike_crackdown';
    }
    store.justiceReputation = clamp(store.justiceReputation - 12, 0, 100);
  }

  dispute.stage = 'resolved';
  dispute.workOutputPenaltyPct = 0;
  dispute.resolutionMethod = resolution.method;
  dispute.resolvedDay = state.day;
  dispute.notes.push(`Day ${state.day}: Resolved via ${resolution.method}.`);
  return { ok: true, dispute };
}

// ============================================================================
// RF-256: Celebrations, Public Debates & Outside Cultural Visits
// ============================================================================

export function hostCivicGathering(
  state: GameState,
  input: {
    kind: CivicGatheringKind;
    title: string;
    hostId: string;
    attendeeIds: string[];
    chosenOption: GatheringChoiceId;
    visitTerms?: CulturalVisitTerms;
  }
): { ok: boolean; reason?: string; record?: CivicGatheringRecord } {
  const store = getSocietyLegacy16State(state);
  const host = findLivingColonist(state, input.hostId);
  if (!host) return { ok: false, reason: 'invalid_host' };
  const attendees = Array.from(
    new Set(input.attendeeIds.filter((id) => !!findLivingColonist(state, id)))
  );
  if (attendees.length === 0) return { ok: false, reason: 'no_attendees' };

  let trustDelta = 0;
  let valueShiftApplied = 0;
  let tradeExecuted = false;
  const rumorsSpawned: string[] = [];

  if (input.kind === 'cultural_visit' && input.visitTerms) {
    const terms = input.visitTerms;
    if (input.chosenOption === 'embrace_exchange' || input.chosenOption === 'negotiate_terms') {
      if (terms.tradeOffer) {
        const have = state.resources[terms.tradeOffer.giveResource] ?? 0;
        if (have < terms.tradeOffer.giveAmount) {
          return { ok: false, reason: 'insufficient_trade_goods_for_visit_terms' };
        }
        state.resources[terms.tradeOffer.giveResource] = have - terms.tradeOffer.giveAmount;
        state.resources[terms.tradeOffer.receiveResource] =
          (state.resources[terms.tradeOffer.receiveResource] ?? 0) + terms.tradeOffer.receiveAmount;
        tradeExecuted = true;
      }
      trustDelta = input.chosenOption === 'embrace_exchange' ? 12 : 8;
      valueShiftApplied =
        input.chosenOption === 'embrace_exchange'
          ? terms.valueShiftDelta
          : Math.round(terms.valueShiftDelta * 0.5);
      store.communityValueDrift[terms.valueShiftAxis] = clamp(
        store.communityValueDrift[terms.valueShiftAxis] + valueShiftApplied,
        -100,
        100
      );
      for (const pid of attendees) {
        const prof = ensureColonistProfile(state, pid);
        prof.values[terms.valueShiftAxis] = clamp(
          prof.values[terms.valueShiftAxis] + valueShiftApplied,
          -100,
          100
        );
      }
      rumorsSpawned.push(
        `${terms.visitorName} praised ${host.name} for honoring ${terms.stipulatedCondition}.`
      );
    } else {
      trustDelta = -6;
      valueShiftApplied = -Math.round(terms.valueShiftDelta * 0.4);
      store.communityValueDrift.tradition = clamp(store.communityValueDrift.tradition + 8, -100, 100);
      rumorsSpawned.push(
        `${terms.visitorName} departed early after ${host.name} guarded local customs.`
      );
    }
  } else if (input.kind === 'public_debate') {
    if (input.chosenOption === 'open_floor') {
      trustDelta = 9;
      rumorsSpawned.push(`Open debate "${input.title}" aired grievances without censorship.`);
    } else if (input.chosenOption === 'restrict_access') {
      trustDelta = -11;
      rumorsSpawned.push(`Whispered resentment: "${input.title}" barred critics from speaking.`);
    } else {
      trustDelta = 4;
      rumorsSpawned.push(`Negotiated compromise emerged from "${input.title}".`);
    }
  } else {
    // celebration
    trustDelta = input.chosenOption === 'restrict_access' ? -5 : 10;
    rumorsSpawned.push(
      input.chosenOption === 'restrict_access'
        ? `Exclusive celebration "${input.title}" stirred envy in the outer cabins.`
        : `Shared feast "${input.title}" warmed friendships across households.`
    );
  }

  for (const pid of attendees) {
    const p = findLivingColonist(state, pid);
    if (!p) continue;
    if (p.id !== host.id) {
      adjustRelation(state, p.id, host.id, trustDelta);
    }
    p.mood = clamp(p.mood + Math.round(trustDelta * 0.6), 0, 100);
  }
  for (const house of Object.values(store.households)) {
    if (house.memberIds.some((id) => attendees.includes(id))) {
      house.trustInLeadership = clamp(house.trustInLeadership + trustDelta, -100, 100);
    }
  }

  // Feed spawned rumor into RF-303 opinion network as an active claim!
  if (rumorsSpawned.length > 0) {
    originateOpinionClaim(state, {
      topic: input.kind,
      targetId: host.id,
      claimText: rumorsSpawned[0],
      valence: trustDelta * 4,
      originActorId: attendees[0],
      evidenceStrength: 55,
    });
  }

  const record: CivicGatheringRecord = {
    id: nextId(store, 'gather'),
    day: state.day,
    kind: input.kind,
    title: input.title,
    hostId: host.id,
    attendeeIds: attendees,
    visitTerms: input.visitTerms,
    chosenOption: input.chosenOption,
    trustDelta,
    valueShiftApplied,
    tradeExecuted,
    rumorsSpawned,
    summary: `${input.kind} "${input.title}" (${input.chosenOption}): trust ${trustDelta >= 0 ? '+' : ''}${trustDelta}, trade=${tradeExecuted}.`,
  };
  store.gatherings.push(record);
  recordHistory(store, state.day, 'gathering', record.summary);
  return { ok: true, record };
}

// ============================================================================
// RF-260: Birth/Guardianship, Childcare, Illness, Age & Heir Rivalry
// ============================================================================

export function registerSuccessionHouse(
  state: GameState,
  input: {
    houseId: string;
    headId: string;
    estateSilver: number;
    estateHeirlooms?: string[];
    guardianId?: string;
  }
): { ok: boolean; reason?: string; house?: SuccessionHouse } {
  const store = getSocietyLegacy16State(state);
  const id = input.houseId.trim();
  if (!id || BLOCKED_KEYS.has(id)) return { ok: false, reason: 'invalid_house_id' };
  if (!findPawn(state, input.headId)) return { ok: false, reason: 'invalid_head' };
  const house: SuccessionHouse = {
    houseId: id,
    headId: input.headId,
    estateSilver: Math.max(0, Math.round(input.estateSilver)),
    estateHeirlooms: [...(input.estateHeirlooms ?? [])],
    guardianId: input.guardianId,
    heirs: [],
    rivalryIndex: 0,
    settled: false,
  };
  store.successionHouses[id] = house;
  return { ok: true, house };
}

export function recordBirthOrGuardianship(
  state: GameState,
  input: {
    houseId: string;
    heirId: string;
    relation: HeirRelationKind;
    guardianId?: string;
    initialChildcareQuality?: number;
  }
): { ok: boolean; reason?: string; heir?: HeirRecord } {
  const store = getSocietyLegacy16State(state);
  const house = store.successionHouses[input.houseId];
  if (!house) return { ok: false, reason: 'house_not_found' };
  const heirPawn = findLivingColonist(state, input.heirId);
  if (!heirPawn) return { ok: false, reason: 'invalid_heir' };
  if (house.heirs.some((h) => h.pawnId === heirPawn.id)) {
    return { ok: false, reason: 'duplicate_heir' };
  }

  // Bind kinship on Pawn.familyIds
  const head = findPawn(state, house.headId);
  if (head) {
    head.familyIds = Array.from(new Set([...(head.familyIds ?? []), heirPawn.id]));
    heirPawn.familyIds = Array.from(new Set([...(heirPawn.familyIds ?? []), head.id]));
  }

  const record: HeirRecord = {
    pawnId: heirPawn.id,
    relation: input.relation,
    birthDay: state.day,
    guardianId: input.guardianId ?? house.guardianId,
    childcareQuality: clamp(input.initialChildcareQuality ?? 50, 0, 100),
    dailyCareSessions: 0,
    illnessPenalty: 0,
    ageReadiness: 0,
    rivalClaimsAgainst: [],
    successionOddsPct: 0,
  };
  house.heirs.push(record);
  computeSuccessionOdds(state, input.houseId);
  return { ok: true, heir: record };
}

export function logDailyChildcare(
  state: GameState,
  houseId: string,
  heirId: string,
  caregiverId: string,
  careQuality = 15
): { ok: boolean; reason?: string; heir?: HeirRecord } {
  const store = getSocietyLegacy16State(state);
  const house = store.successionHouses[houseId];
  if (!house) return { ok: false, reason: 'house_not_found' };
  const heir = house.heirs.find((h) => h.pawnId === heirId);
  if (!heir) return { ok: false, reason: 'heir_not_found' };
  const caregiver = findLivingColonist(state, caregiverId);
  if (!caregiver) return { ok: false, reason: 'invalid_caregiver' };

  heir.dailyCareSessions += 1;
  heir.childcareQuality = clamp(heir.childcareQuality + clamp(careQuality, 1, 35), 0, 100);
  adjustRelation(state, heirId, caregiverId, 5);
  adjustRelation(state, caregiverId, heirId, 5);
  computeSuccessionOdds(state, houseId);
  return { ok: true, heir };
}

export function registerHeirRivalry(
  state: GameState,
  houseId: string,
  challengerId: string,
  targetHeirId: string,
  intensity = 25
): { ok: boolean; reason?: string; rivalryIndex?: number } {
  const store = getSocietyLegacy16State(state);
  const house = store.successionHouses[houseId];
  if (!house) return { ok: false, reason: 'house_not_found' };
  if (challengerId === targetHeirId) return { ok: false, reason: 'self_rivalry_invalid' };
  const challenger = house.heirs.find((h) => h.pawnId === challengerId);
  const target = house.heirs.find((h) => h.pawnId === targetHeirId);
  if (!challenger || !target) return { ok: false, reason: 'heir_not_found' };

  if (!challenger.rivalClaimsAgainst.includes(targetHeirId)) {
    challenger.rivalClaimsAgainst.push(targetHeirId);
  }
  house.rivalryIndex = clamp(house.rivalryIndex + clamp(intensity, 5, 60), 0, 100);
  adjustRelation(state, challengerId, targetHeirId, -18);
  adjustRelation(state, targetHeirId, challengerId, -18);
  computeSuccessionOdds(state, houseId);
  return { ok: true, rivalryIndex: house.rivalryIndex };
}

export function computeSuccessionOdds(
  state: GameState,
  houseId: string
): Array<{ pawnId: string; oddsPct: number; rawWeight: number }> {
  const store = getSocietyLegacy16State(state);
  const house = store.successionHouses[houseId];
  if (!house) return [];

  const scored: Array<{ heir: HeirRecord; weight: number }> = [];
  for (const heir of house.heirs) {
    const pawn = findLivingColonist(state, heir.pawnId);
    if (!pawn) {
      heir.successionOddsPct = 0;
      continue;
    }
    const age = pawn.age ?? 20;
    // Prime age 18..48 has highest readiness; infants/children rely on guardian & childcare; frail elders dip
    const ageReadiness =
      age < 6
        ? 18
        : age < 14
          ? 38
          : age < 18
            ? 62
            : age <= 50
              ? 92
              : Math.max(40, 92 - (age - 50) * 2);
    heir.ageReadiness = ageReadiness;

    const illnessSev = pawn.illness ? clamp(Math.round(pawn.illness.severity * 100), 10, 95) : 0;
    heir.illnessPenalty = illnessSev;

    const guardianLiving = heir.guardianId ? !!findLivingColonist(state, heir.guardianId) : false;
    const guardianBonus = age < 18 && guardianLiving ? 18 : guardianLiving ? 6 : 0;
    const relationBonus = heir.relation === 'child' ? 14 : heir.relation === 'adopted_heir' ? 8 : 5;
    const rivalTargets = house.heirs.filter((other) => other.rivalClaimsAgainst.includes(heir.pawnId)).length;
    const rivalryDrag = rivalTargets * Math.round(house.rivalryIndex * 0.25);
    const skillAvg =
      (pawn.skills.intellectual + pawn.skills.construction + pawn.skills.medical + pawn.skills.growing) / 4;

    const raw = Math.max(
      4,
      Math.round(
        ageReadiness * 0.45 +
          heir.childcareQuality * 0.35 +
          Math.min(15, heir.dailyCareSessions * 3) +
          guardianBonus +
          relationBonus +
          skillAvg * 2 -
          illnessSev * 0.55 -
          rivalryDrag
      )
    );
    scored.push({ heir, weight: raw });
  }

  const total = scored.reduce((s, e) => s + e.weight, 0);
  if (total <= 0) return [];

  let allocated = 0;
  const out: Array<{ pawnId: string; oddsPct: number; rawWeight: number }> = [];
  for (let i = 0; i < scored.length; i++) {
    const entry = scored[i];
    const pct =
      i === scored.length - 1
        ? Math.max(0, 100 - allocated)
        : Math.round((entry.weight / total) * 100);
    allocated += pct;
    entry.heir.successionOddsPct = pct;
    out.push({ pawnId: entry.heir.pawnId, oddsPct: pct, rawWeight: entry.weight });
  }
  return out;
}

export function executeEstateSuccession(
  state: GameState,
  houseId: string,
  splitMode: 'primogeniture' | 'merit_weighted' | 'shared_heirs'
): { ok: boolean; reason?: string; distribution?: EstateDistributionEntry[] } {
  const store = getSocietyLegacy16State(state);
  const house = store.successionHouses[houseId];
  if (!house) return { ok: false, reason: 'house_not_found' };
  if (house.settled) return { ok: false, reason: 'already_settled' };

  const odds = computeSuccessionOdds(state, houseId);
  if (odds.length === 0) return { ok: false, reason: 'no_living_heirs' };

  const sorted = [...odds].sort((a, b) => b.oddsPct - a.oddsPct);
  const totalSilver = house.estateSilver;
  const distribution: EstateDistributionEntry[] = [];

  if (splitMode === 'primogeniture') {
    for (let i = 0; i < sorted.length; i++) {
      distribution.push({
        heirId: sorted[i].pawnId,
        silverShare: i === 0 ? totalSilver : 0,
        heirlooms: i === 0 ? [...house.estateHeirlooms] : [],
      });
    }
  } else if (splitMode === 'shared_heirs') {
    const base = Math.floor(totalSilver / sorted.length);
    let rem = totalSilver - base * sorted.length;
    for (let i = 0; i < sorted.length; i++) {
      const share = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem -= 1;
      distribution.push({
        heirId: sorted[i].pawnId,
        silverShare: share,
        heirlooms: house.estateHeirlooms.filter((_, idx) => idx % sorted.length === i),
      });
    }
  } else {
    // merit_weighted strictly conserving totalSilver
    let given = 0;
    for (let i = 0; i < sorted.length; i++) {
      const share =
        i === sorted.length - 1
          ? totalSilver - given
          : Math.floor((totalSilver * sorted[i].oddsPct) / 100);
      given += share;
      distribution.push({
        heirId: sorted[i].pawnId,
        silverShare: share,
        heirlooms: house.estateHeirlooms.filter((_, idx) => idx % sorted.length === i),
      });
    }
  }

  for (const entry of distribution) {
    const acc = ensureWageAccount(state, entry.heirId);
    acc.walletSilver += entry.silverShare;
    recalcWageAccountStanding(store, acc);
  }

  house.settled = true;
  house.estateDistribution = distribution;
  house.headId = sorted[0].pawnId;
  recordHistory(
    store,
    state.day,
    'succession',
    `House ${house.houseId} settled (${splitMode}) across ${distribution.length} heirs.`
  );
  return { ok: true, distribution };
}

// ============================================================================
// RF-298: Voluntary Loyalty vs Coerced Compliance + Actor-Held Secrets
// ============================================================================

export function adjustComplianceAxes(
  state: GameState,
  pawnId: string,
  input: { voluntaryDelta?: number; coercedDelta?: number; reason: string }
): ComplianceAxes | null {
  if (!findLivingColonist(state, pawnId)) return null;
  const axes = ensureComplianceAxes(state, pawnId);
  if (typeof input.voluntaryDelta === 'number') {
    axes.voluntaryLoyalty = clamp(axes.voluntaryLoyalty + Math.round(input.voluntaryDelta), 0, 100);
  }
  if (typeof input.coercedDelta === 'number') {
    axes.coercedCompliance = clamp(axes.coercedCompliance + Math.round(input.coercedDelta), 0, 100);
  }
  axes.lastReason = input.reason;
  return { ...axes };
}

export function evaluateComplianceStability(
  state: GameState,
  pawnId: string,
  enforcementPresent: boolean
): ComplianceStabilityReport | null {
  if (!findLivingColonist(state, pawnId)) return null;
  const axes = ensureComplianceAxes(state, pawnId);

  // Key RF-298 invariant: voluntary loyalty holds without enforcement; coerced compliance collapses without it!
  const effectiveCoercion = enforcementPresent
    ? axes.coercedCompliance
    : Math.round(axes.coercedCompliance * 0.15);
  const effectiveObedience = clamp(
    Math.round(Math.max(axes.voluntaryLoyalty, effectiveCoercion * 0.9) + Math.min(axes.voluntaryLoyalty, effectiveCoercion) * 0.1),
    0,
    100
  );
  const resentmentGap = Math.max(0, axes.coercedCompliance - axes.voluntaryLoyalty);
  const rebellionRisk = clamp(
    Math.round(
      (100 - axes.voluntaryLoyalty) * 0.55 +
        (enforcementPresent ? resentmentGap * 0.25 : resentmentGap * 0.85)
    ),
    0,
    100
  );

  let stance: ComplianceStabilityReport['stance'];
  if (axes.voluntaryLoyalty >= 75) stance = 'devoted';
  else if (axes.voluntaryLoyalty >= 50) stance = 'cooperative';
  else if (enforcementPresent && effectiveCoercion >= 55) stance = 'cowardly_compliant';
  else if (rebellionRisk >= 70) stance = 'mutinous';
  else stance = 'defiant_opportunist';

  return {
    pawnId,
    voluntaryLoyalty: axes.voluntaryLoyalty,
    coercedCompliance: axes.coercedCompliance,
    enforcementPresent,
    effectiveObedience,
    rebellionRisk,
    stance,
  };
}

export const SECRET_KIND_LABELS: Readonly<Record<SecretKind, string>> = {
  embezzlement: 'Ration Embezzlement',
  coverup: 'Leadership Cover-Up',
  illicit_pact: 'Illicit Pact',
  desertion: 'Watch Desertion',
  forged_ledger: 'Forged Ledger',
};

export function formatSecretKindLabel(kind: SecretKind): string {
  return SECRET_KIND_LABELS[kind] ?? kind.replace(/_/g, ' ');
}

/**
 * Formats any secret discovery or reveal into crisp, natural English regardless of whether
 * `secretLabel` is a noun phrase ("Former Bloodclaw Pirate Scout") or a verb/clause phrase
 * ("Knows Black-Market Frequencies", "Hid Stolen Rations"). Never emits `"is a \"<verb>\""`.
 */
export function formatSecretRevealLine(
  discovererName: string,
  subjectName: string,
  secretLabel: string,
  context?: string
): string {
  const discoverer = (discovererName || 'A colonist').trim();
  const subject = (subjectName || 'a settler').trim();
  const rawLabel = (secretLabel || '')
    .replace(/^["'\s]+|["'\s]+$/g, '')
    .replace(/[.!?]+$/g, '')
    .trim();
  const mappedLabel =
    rawLabel in SECRET_KIND_LABELS
      ? SECRET_KIND_LABELS[rawLabel as SecretKind]
      : rawLabel;
  const safeLabel = mappedLabel || 'a hidden past';
  const ctx = (context ?? '').trim().replace(/[.!?]+$/g, '');
  if (ctx) {
    return `${discoverer} uncovered a secret about ${subject}: "${safeLabel}" ${ctx}.`;
  }
  return `${discoverer} uncovered a secret about ${subject}: "${safeLabel}".`;
}

export function recordActorSecret(
  state: GameState,
  input: {
    subjectId: string;
    kind: SecretKind;
    summary: string;
    severity: number;
    witnessIds: string[];
  }
): { ok: boolean; reason?: string; secret?: ActorSecret } {
  const store = getSocietyLegacy16State(state);
  if (!findPawn(state, input.subjectId)) return { ok: false, reason: 'invalid_subject' };
  const holders = Array.from(
    new Set([
      input.subjectId,
      ...input.witnessIds.filter((id) => !!findLivingColonist(state, id)),
    ])
  );
  const secret: ActorSecret = {
    id: nextId(store, 'secret'),
    subjectId: input.subjectId,
    kind: input.kind,
    summary: input.summary,
    severity: clamp(Math.round(input.severity), 1, 100),
    holderIds: holders,
    revealedPublicly: false,
    leverageHistory: [],
  };
  store.secrets.push(secret);
  return { ok: true, secret };
}

export function shareSecretWithActor(
  state: GameState,
  secretId: string,
  fromActorId: string,
  toActorId: string
): { ok: boolean; reason?: string } {
  const store = getSocietyLegacy16State(state);
  const secret = store.secrets.find((s) => s.id === secretId);
  if (!secret) return { ok: false, reason: 'secret_not_found' };
  if (!secret.holderIds.includes(fromActorId)) return { ok: false, reason: 'sender_does_not_know_secret' };
  if (!findLivingColonist(state, toActorId)) return { ok: false, reason: 'invalid_recipient' };
  if (!secret.holderIds.includes(toActorId)) {
    secret.holderIds.push(toActorId);
  }
  return { ok: true };
}

export function actOnSecret(
  state: GameState,
  input: {
    secretId: string;
    actorId: string;
    action: SecretActionKind;
    allyId?: string;
  }
): { ok: boolean; reason?: string; outcome?: string } {
  const store = getSocietyLegacy16State(state);
  const secret = store.secrets.find((s) => s.id === input.secretId);
  if (!secret) return { ok: false, reason: 'secret_not_found' };
  const actor = findLivingColonist(state, input.actorId);
  if (!actor) return { ok: false, reason: 'invalid_actor' };

  // STRICT EPISTEMIC GUARD: only actors who witnessed/learned the secret can reveal or leverage it
  if (!secret.holderIds.includes(actor.id)) {
    return { ok: false, reason: 'actor_lacks_knowledge_of_secret' };
  }

  const kindLabel = formatSecretKindLabel(secret.kind);
  const subjectName = findPawn(state, secret.subjectId)?.name ?? 'a rival';
  let outcome = '';
  if (input.action === 'refuse_pressure') {
    const axes = ensureComplianceAxes(state, actor.id);
    axes.coercedCompliance = clamp(axes.coercedCompliance - 35, 0, 100);
    axes.lastReason = `leveraged_secret_${secret.kind}`;
    adjustRelation(state, secret.subjectId, actor.id, -12);
    outcome = `${actor.name} leveraged ${subjectName}'s secret ("${kindLabel}") to refuse coercion.`;
  } else if (input.action === 'expose_secret') {
    secret.revealedPublicly = true;
    for (const p of state.pawns) {
      if (p.faction === 'colony' && !p.dead && !secret.holderIds.includes(p.id)) {
        secret.holderIds.push(p.id);
        if (p.id !== secret.subjectId) {
          adjustRelation(state, p.id, secret.subjectId, -Math.round(secret.severity * 0.35));
        }
      }
    }
    store.leaderPrestige[secret.subjectId] = clamp(
      (store.leaderPrestige[secret.subjectId] ?? 65) - Math.round(secret.severity * 0.45),
      0,
      100
    );
    originateOpinionClaim(state, {
      topic: `exposed_${secret.kind}`,
      targetId: secret.subjectId,
      claimText: secret.summary,
      valence: -secret.severity,
      originActorId: actor.id,
      evidenceStrength: 80,
    });
    outcome = formatSecretRevealLine(
      actor.name,
      subjectName,
      secret.summary || kindLabel,
      'before the whole colony'
    );
  } else {
    const ally = findLivingColonist(state, input.allyId);
    if (!ally || ally.id === actor.id || ally.id === secret.subjectId) {
      return { ok: false, reason: 'invalid_ally' };
    }
    if (!secret.holderIds.includes(ally.id)) secret.holderIds.push(ally.id);
    adjustRelation(state, actor.id, ally.id, 14);
    adjustRelation(state, ally.id, actor.id, 14);
    adjustRelation(state, ally.id, secret.subjectId, -16);
    outcome = `${actor.name} shared ${subjectName}'s secret ("${kindLabel}") to form an interest pact with ${ally.name}.`;
  }

  secret.leverageHistory.push({
    day: state.day,
    actorId: actor.id,
    targetId: secret.subjectId,
    action: input.action,
    allyId: input.allyId,
    outcome,
  });
  return { ok: true, outcome };
}

function ensureSecretHooks(store: SocietyLegacy16State): SecretHook[] {
  if (!Array.isArray(store.secretHooks)) store.secretHooks = [];
  return store.secretHooks;
}

export function createSecretHook(
  state: GameState,
  input: {
    secretId: string;
    holderId: string;
    targetId: string;
    strength: HookStrength;
    reason: string;
  }
): SecretHook | null {
  if (input.holderId === input.targetId) return null;
  if (!findLivingColonist(state, input.holderId) || !findPawn(state, input.targetId)) return null;
  const store = getSocietyLegacy16State(state);
  const hooks = ensureSecretHooks(store);

  const existing = hooks.find(
    (h) =>
      h.active &&
      h.secretId === input.secretId &&
      h.holderId === input.holderId &&
      h.targetId === input.targetId
  );
  if (existing) {
    if (input.strength === 'strong' && existing.strength === 'weak') {
      existing.strength = 'strong';
      existing.maxUses = 3;
    }
    return existing;
  }

  const hook: SecretHook = {
    id: nextId(store, 'hook'),
    secretId: input.secretId,
    holderId: input.holderId,
    targetId: input.targetId,
    strength: input.strength,
    formedDay: state.day,
    usedCount: 0,
    maxUses: input.strength === 'strong' ? 3 : 1,
    active: true,
    reason: input.reason.slice(0, 140),
  };
  hooks.push(hook);
  if (hooks.length > 32) {
    const inactiveIdx = hooks.findIndex((h) => !h.active);
    if (inactiveIdx >= 0) hooks.splice(inactiveIdx, 1);
    else hooks.shift();
  }
  return hook;
}

/**
 * Norland/CK3 Eyewitness Secret Registration:
 * Records a secret held strictly by subject + eyewitnesses, automatically granting
 * 'strong' hooks to eyewitnesses of severe secrets (>= 65) and 'weak' hooks otherwise.
 */
export function recordWitnessedSecret(
  state: GameState,
  input: {
    subjectId: string;
    kind: SecretKind;
    summary: string;
    severity: number;
    witnessIds: string[];
  }
): { ok: boolean; reason?: string; secret?: ActorSecret; hooks: SecretHook[] } {
  const res = recordActorSecret(state, input);
  if (!res.ok || !res.secret) {
    return { ok: false, reason: res.reason, hooks: [] };
  }
  const secret = res.secret;
  const hooks: SecretHook[] = [];
  const strength: HookStrength = secret.severity >= 65 ? 'strong' : 'weak';

  for (const witnessId of secret.holderIds) {
    if (witnessId === secret.subjectId) continue;
    const hook = createSecretHook(state, {
      secretId: secret.id,
      holderId: witnessId,
      targetId: secret.subjectId,
      strength,
      reason: `Witnessed ${formatSecretKindLabel(secret.kind)} on Day ${state.day}`,
    });
    if (hook) hooks.push(hook);

    const witness = findLivingColonist(state, witnessId);
    const subject = findPawn(state, secret.subjectId);
    if (witness && subject) {
      const vec = getPersonalityVectors(witness);
      const moralReaction = Math.round(
        -((secret.severity / 100) * (10 + Math.max(0, vec.honor) * 0.14 + Math.max(0, vec.compassion) * 0.08))
      );
      if (moralReaction < 0) {
        adjustRelation(state, witness.id, subject.id, moralReaction);
      }
    }
  }

  return { ok: true, secret, hooks };
}

export function getActorHooks(state: GameState, holderId: string): SecretHook[] {
  const store = getSocietyLegacy16State(state);
  return ensureSecretHooks(store).filter((h) => h.active && h.holderId === holderId);
}

export function getHooksAgainst(state: GameState, targetId: string): SecretHook[] {
  const store = getSocietyLegacy16State(state);
  return ensureSecretHooks(store).filter((h) => h.active && h.targetId === targetId);
}

/**
 * Exercises a held 'weak' (1-use) or 'strong' (reusable up to 3x) leverage hook.
 * Strictly blocked if holder does not possess an active hook.
 */
export function useSecretHook(
  state: GameState,
  hookId: string,
  action: HookActionKind,
  options?: { holderId?: string }
): HookUseResult {
  const store = getSocietyLegacy16State(state);
  const hooks = ensureSecretHooks(store);
  const hook = hooks.find((h) => h.id === hookId);
  if (!hook) return { ok: false, reason: 'hook_not_found' };
  if (!hook.active || hook.usedCount >= hook.maxUses) return { ok: false, reason: 'hook_exhausted' };
  if (options?.holderId && hook.holderId !== options.holderId) {
    return { ok: false, reason: 'actor_lacks_hook' };
  }

  const secret = store.secrets.find((s) => s.id === hook.secretId);
  if (!secret || !secret.holderIds.includes(hook.holderId)) {
    return { ok: false, reason: 'actor_lacks_knowledge_of_secret' };
  }

  const holder = findLivingColonist(state, hook.holderId);
  const target = findLivingColonist(state, hook.targetId);
  if (!holder || !target) return { ok: false, reason: 'invalid_participants' };

  let silverTransferred = 0;
  let targetStressDelta = hook.strength === 'strong' ? 36 : 20;
  let outcome = '';

  if (action === 'expose_secret') {
    const exp = actOnSecret(state, {
      secretId: secret.id,
      actorId: holder.id,
      action: 'expose_secret',
    });
    if (!exp.ok) return { ok: false, reason: exp.reason };
    // Public exposure retires leverage hooks on that secret
    for (const h of hooks) {
      if (h.secretId === secret.id) h.active = false;
    }
    targetStressDelta = Math.round(secret.severity * 0.75);
    outcome =
      exp.outcome ??
      formatSecretRevealLine(
        holder.name,
        target.name,
        secret.summary || formatSecretKindLabel(secret.kind),
        'before the whole colony'
      );
  } else if (action === 'blackmail_silver') {
    const demand = hook.strength === 'strong' ? 18 : 9;
    const acct = store.wageAccounts[target.id];
    if (acct && acct.walletSilver > 0) {
      silverTransferred = Math.min(demand, acct.walletSilver);
      acct.walletSilver -= silverTransferred;
      const holderAcct =
        store.wageAccounts[holder.id] ??
        (store.wageAccounts[holder.id] = {
          pawnId: holder.id,
          walletSilver: 0,
          lifetimeEarned: 0,
          unpaidArrears: 0,
          preferredJob: 'general',
          consumptionTier: 'subsistence',
          civicSupportMod: 0,
          patronageBudget: 0,
          staplesOwned: {},
        });
      holderAcct.walletSilver += silverTransferred;
    } else if (state.resources.silver > 0) {
      silverTransferred = Math.min(demand, state.resources.silver);
    }
    adjustRelation(state, target.id, holder.id, hook.strength === 'strong' ? -22 : -14);
    outcome = `${holder.name} leveraged a ${hook.strength} hook to extort ${silverTransferred} silver from ${target.name}.`;
  } else if (action === 'block_vote') {
    const axes = ensureComplianceAxes(state, target.id);
    axes.coercedCompliance = clamp(axes.coercedCompliance + (hook.strength === 'strong' ? 30 : 18), 0, 100);
    axes.lastReason = `hook_vote_pressure_${hook.id}`;
    adjustRelation(state, target.id, holder.id, -16);
    outcome = `${holder.name} used a ${hook.strength} hook to silence ${target.name}'s council vote.`;
  } else {
    // demand_favor
    const axes = ensureComplianceAxes(state, target.id);
    axes.coercedCompliance = clamp(axes.coercedCompliance + (hook.strength === 'strong' ? 24 : 14), 0, 100);
    axes.lastReason = `hook_favor_${hook.id}`;
    adjustRelation(state, target.id, holder.id, -12);
    outcome = `${holder.name} cashed a ${hook.strength} hook to force a favor from ${target.name}.`;
  }

  hook.usedCount += 1;
  if (hook.usedCount >= hook.maxUses) {
    hook.active = false;
  }

  if (action !== 'expose_secret') {
    secret.leverageHistory.push({
      day: state.day,
      actorId: holder.id,
      targetId: target.id,
      action: 'refuse_pressure',
      outcome,
    });
  }

  return {
    ok: true,
    hook,
    silverTransferred,
    targetStressDelta,
    outcome,
  };
}

/**
 * Norland Witness-Only Gossip Propagation:
 * Only a speaker who actually knows an unrevealed secret or holds an active opinion claim
 * can gossip it to a nearby listener. Modulated by speaker's sociability & honor, and listener's
 * honor/compassion reaction! Secondhand recipients gain a 'weak' hook on severe secrets.
 */
export function spreadWitnessGossip(
  state: GameState,
  speaker: Pawn,
  listener: Pawn,
  options?: { maxDistance?: number; ignoreDistance?: boolean; forceSecretId?: string }
): WitnessGossipResult {
  if (speaker.id === listener.id) {
    return { spread: false, reason: 'self_gossip_invalid' };
  }
  if (!findLivingColonist(state, speaker.id) || !findLivingColonist(state, listener.id)) {
    return { spread: false, reason: 'invalid_participants' };
  }
  if (!options?.ignoreDistance) {
    const maxDist = options?.maxDistance ?? 6.5;
    if (Math.hypot(speaker.x - listener.x, speaker.y - listener.y) > maxDist) {
      return { spread: false, reason: 'too_far_to_gossip' };
    }
  }

  const store = getSocietyLegacy16State(state);
  const speakerVec = getPersonalityVectors(speaker);
  const listenerVec = getPersonalityVectors(listener);
  const trustInSpeaker = getRelation(state, listener.id, speaker.id).opinion;

  // 1. Try spreading an unrevealed secret that speaker ACTUALLY holds (and listener does not)
  const candidateSecrets = store.secrets.filter((s) => {
    if (options?.forceSecretId && s.id !== options.forceSecretId) return false;
    if (s.revealedPublicly) return false;
    if (s.subjectId === speaker.id || s.subjectId === listener.id) return false;
    return s.holderIds.includes(speaker.id) && !s.holderIds.includes(listener.id);
  });

  if (candidateSecrets.length > 0) {
    // High honor + low sociability resists gossiping unless trust/severity is high
    const secret = candidateSecrets.sort((a, b) => b.severity - a.severity)[0];
    const gossipDrive =
      50 +
      speakerVec.sociability * 0.4 -
      Math.max(0, speakerVec.honor) * 0.35 +
      secret.severity * 0.3 +
      trustInSpeaker * 0.25;

    if (!options?.forceSecretId && gossipDrive < 35) {
      return { spread: false, reason: 'speaker_kept_confidence' };
    }

    const shared = shareSecretWithActor(state, secret.id, speaker.id, listener.id);
    if (!shared.ok) {
      return { spread: false, reason: shared.reason ?? 'share_failed' };
    }

    // Listener judges the subject using their own 8-vector honor & compassion!
    const honorWeight = 1 + Math.max(-0.4, listenerVec.honor / 120);
    const compassionWeight = 1 + Math.max(-0.3, listenerVec.compassion / 160);
    const trustScale = clamp(0.6 + trustInSpeaker / 140, 0.35, 1.25);
    const opinionDelta = -Math.max(
      4,
      Math.round((secret.severity * 0.24) * honorWeight * compassionWeight * trustScale)
    );
    adjustRelation(state, listener.id, secret.subjectId, opinionDelta);

    // Secondhand listener gains a 'weak' leverage hook (eyewitnesses hold 'strong' hooks!)
    const kindLabel = formatSecretKindLabel(secret.kind);
    let hookFormed: SecretHook | undefined;
    if (secret.severity >= 45) {
      hookFormed =
        createSecretHook(state, {
          secretId: secret.id,
          holderId: listener.id,
          targetId: secret.subjectId,
          strength: 'weak',
          reason: `Heard gossip from ${speaker.name} (${kindLabel})`,
        }) ?? undefined;
    }

    const subject = findPawn(state, secret.subjectId);
    addPawnMemory(state, listener, {
      kind: 'chat',
      otherId: secret.subjectId,
      otherName: subject?.name,
      moodDelta: -2,
      opinionDelta: 0,
      summary: formatSecretRevealLine(
        listener.name,
        subject?.name ?? 'a colonist',
        kindLabel,
        `from ${speaker.name}`
      ),
    });
    setSpeechBubble(speaker, '🗣️', state.gameTime, 4.2, 'Did you hear...?');
    setSpeechBubble(listener, '👀', state.gameTime, 4.2);

    return {
      spread: true,
      reason: 'secret_gossiped',
      secretId: secret.id,
      hookFormed,
      opinionDelta,
    };
  }

  // 2. Otherwise try spreading an active opinion claim that speaker holds and listener does not
  const candidateClaim = store.opinionClaims.find(
    (c) =>
      c.status !== 'refuted' &&
      c.targetId !== listener.id &&
      !!c.holders[speaker.id] &&
      !c.holders[listener.id]
  );
  if (candidateClaim) {
    const prop = propagateOpinionClaim(state, candidateClaim.id, speaker.id, listener.id, {
      maxDistance: options?.maxDistance ?? 6.5,
      ignoreDistance: options?.ignoreDistance,
    });
    if (prop.ok) {
      return {
        spread: true,
        reason: 'opinion_claim_gossiped',
        claimId: candidateClaim.id,
      };
    }
  }

  return { spread: false, reason: 'nothing_new_to_gossip' };
}

const MAX_STORED_SECRETS = 6;
const MAX_STORED_OPINION_CLAIMS = 5;

interface EarlySecretCandidate {
  subject: Pawn;
  witness: Pawn;
  kind: SecretKind;
  severity: number;
  summary: string;
  topic: string;
}

function findNearestEyewitness(
  subject: Pawn,
  living: Pawn[],
  maxSightDistance: number
): Pawn | undefined {
  let best: Pawn | undefined;
  let bestDist = Infinity;
  for (const other of living) {
    if (other.id === subject.id) continue;
    const dist = Math.hypot(other.x - subject.x, other.y - subject.y);
    if (dist > maxSightDistance) continue;
    if (dist < bestDist - 0.001 || (Math.abs(dist - bestDist) <= 0.001 && best && other.id < best.id)) {
      best = other;
      bestDist = dist;
    }
  }
  return best;
}

function hasSocialHearthStructure(state: GameState): boolean {
  const counts = getColonyIndex(state).structureCounts;
  return (
    (counts.campfire ?? 0) > 0 ||
    (counts.table ?? 0) > 0 ||
    (counts.stove ?? 0) > 0 ||
    (counts.tavern_bar ?? 0) > 0 ||
    (counts.hearth_cafe ?? 0) > 0 ||
    (counts.game_hall ?? 0) > 0
  );
}

/**
 * Observes authentic early Norland-style camp secrets during Days 4+ strictly when
 * real camp conditions match AND a real awake eyewitness is physically within sight range.
 * Never omniscient: only `subject` and `witness` hold the secret until gossip spreads.
 */
function observeEarlyCampSecretAndGossip(
  state: GameState,
  living: Pawn[],
  maxSightDistance: number
): { witnessed: boolean; hooksCreated: number } {
  if (state.day < 5 || living.length < 2) {
    return { witnessed: false, hooksCreated: 0 };
  }

  const raw = (state as GameStateWithSocietyLegacy16).societyLegacy16;
  const existingSecrets = raw?.secrets ?? [];
  const dayQuota = Math.min(2, Math.floor((state.day - 1) / 4));
  if (existingSecrets.length >= dayQuota) {
    return { witnessed: false, hooksCreated: 0 };
  }

  const existingHooks = raw?.secretHooks ?? [];
  let lastFormedDay = -999;
  for (const h of existingHooks) {
    if (h.formedDay > lastFormedDay) lastFormedDay = h.formedDay;
  }
  if (state.day - lastFormedDay < 3) {
    return { witnessed: false, hooksCreated: 0 };
  }

  const existingKeys = new Set(existingSecrets.map((s) => `${s.subjectId}:${s.kind}`));
  const existingKinds = new Set(existingSecrets.map((s) => s.kind));
  const hasDebtShortfall = (state.economy?.accounts ?? []).some((a) => (a.short ?? 0) > 0);
  const hasHearth = hasSocialHearthStructure(state);
  const isEvening = state.hour >= 17 || state.hour < 6;

  // Deterministic ordering by pawn id so roster array order never changes drama outcomes
  const ordered = living.slice().sort((a, b) => a.id.localeCompare(b.id));
  const candidates: Array<EarlySecretCandidate & { priority: number }> = [];

  for (const subject of ordered) {
    const witness = findNearestEyewitness(subject, ordered, maxSightDistance);
    if (!witness) continue;
    const vec = getPersonalityVectors(subject);
    const rel = getRelation(state, witness.id, subject.id);

    // 1. Broken shift promise / slipping watch (desertion)
    if (
      !existingKeys.has(`${subject.id}:desertion`) &&
      (subject.promiseBrokenAtDay !== undefined ||
        state.activeEdict === 'overtime' ||
        subject.rest < 58 ||
        subject.mood < 64 ||
        vec.ambition <= -8)
    ) {
      const severe = subject.promiseBrokenAtDay !== undefined || state.activeEdict === 'overtime' || subject.rest < 45;
      candidates.push({
        subject,
        witness,
        kind: 'desertion',
        severity: severe ? 72 : 66,
        topic: 'broken_shift_promise',
        summary: `${subject.name} slipped off watch shift on Day ${state.day} (seen by ${witness.name}).`,
        priority: (existingKinds.has('desertion') ? 20 : 58) + (severe ? 14 : 0),
      });
    }

    // 2. Private debt tension / altered supply tally (forged_ledger)
    if (
      !existingKeys.has(`${subject.id}:forged_ledger`) &&
      (hasDebtShortfall || state.resources.silver <= 120 || vec.greed >= 8)
    ) {
      const strong = hasDebtShortfall || vec.greed >= 20;
      candidates.push({
        subject,
        witness,
        kind: 'forged_ledger',
        severity: strong ? 68 : 58,
        topic: 'private_debt_tension',
        summary: `${subject.name} altered a debt tally (${Math.floor(state.resources.silver)}Ag) as ${witness.name} passed.`,
        priority: (existingKinds.has('forged_ledger') ? 18 : 56) + (hasDebtShortfall ? 14 : 0) + Math.max(0, Math.floor(vec.greed / 6)),
      });
    }

    // 3. Black-market barter (illicit_pact)
    if (
      !existingKeys.has(`${subject.id}:illicit_pact`) &&
      (state.trader?.available ||
        subject.secretTrait?.id === 'smuggler_contact' ||
        subject.secretTrait?.id === 'ex_pirate' ||
        (state.resources.silver >= 25 && vec.honor <= 18))
    ) {
      candidates.push({
        subject,
        witness,
        kind: 'illicit_pact',
        severity: 70,
        topic: 'black_market_barter',
        summary: `${subject.name} stashed stock for off-ledger barter on Day ${state.day} (${witness.name} saw).`,
        priority:
          (existingKinds.has('illicit_pact') ? 16 : 55) +
          (state.trader?.available ? 12 : 0) +
          (subject.secretTrait?.id === 'smuggler_contact' ? 15 : 0),
      });
    }

    // 4. Ambitious leadership whisper (coverup)
    if (
      !existingKeys.has(`${subject.id}:coverup`) &&
      (subject.isMayor ||
        Boolean(state.mayorId && living.length >= 3) ||
        vec.ambition >= 12 ||
        subject.secretTrait?.id === 'noble_heir')
    ) {
      const strong = Boolean(subject.isMayor) || vec.ambition >= 32;
      candidates.push({
        subject,
        witness,
        kind: 'coverup',
        severity: strong ? 68 : 60,
        topic: 'leadership_whisper',
        summary: `${subject.name} whispered a bid to steer camp authority (overheard by ${witness.name}).`,
        priority:
          (existingKinds.has('coverup') ? 15 : 54) +
          (subject.isMayor ? 10 : 0) +
          Math.max(0, Math.floor(vec.ambition / 5)),
      });
    }

    // 5. Tavern / hearth late-evening confession (embezzlement)
    if (
      !existingKeys.has(`${subject.id}:embezzlement`) &&
      hasHearth &&
      (isEvening || rel.sharedEvents >= 1 || state.day >= 5)
    ) {
      const strong = state.resources.meal < 10;
      candidates.push({
        subject,
        witness,
        kind: 'embezzlement',
        severity: strong ? 68 : 56,
        topic: 'tavern_confession',
        summary: `Over hearth mugs on Day ${state.day}, ${subject.name} confessed skimming rations to ${witness.name}.`,
        priority: (existingKinds.has('embezzlement') ? 14 : 52) + (isEvening ? 10 : 0) + (strong ? 8 : 0),
      });
    }
  }

  if (candidates.length === 0) {
    return { witnessed: false, hooksCreated: 0 };
  }

  candidates.sort(
    (a, b) =>
      b.priority - a.priority ||
      a.subject.id.localeCompare(b.subject.id) ||
      a.kind.localeCompare(b.kind)
  );
  const chosen = candidates[0];

  const recorded = recordWitnessedSecret(state, {
    subjectId: chosen.subject.id,
    kind: chosen.kind,
    summary: chosen.summary,
    severity: chosen.severity,
    witnessIds: [chosen.witness.id],
  });
  if (!recorded.ok || !recorded.secret) {
    return { witnessed: false, hooksCreated: 0 };
  }

  // Register a witness-only gossip claim (strictly held by witness at hops=0; spreads only via proximity!)
  originateOpinionClaim(state, {
    topic: chosen.topic,
    targetId: chosen.subject.id,
    claimText: chosen.summary,
    valence: -Math.round(chosen.severity * 0.55),
    originActorId: chosen.witness.id,
    evidenceStrength: Math.min(82, chosen.severity),
  });

  // Strict bounded storage so saves never bloat over long runs
  const store = getSocietyLegacy16State(state);
  if (store.secrets.length > MAX_STORED_SECRETS) {
    const revIdx = store.secrets.findIndex((s) => s.revealedPublicly);
    if (revIdx >= 0) store.secrets.splice(revIdx, 1);
    else store.secrets.shift();
  }
  if (store.opinionClaims.length > MAX_STORED_OPINION_CLAIMS) {
    store.opinionClaims.splice(0, store.opinionClaims.length - MAX_STORED_OPINION_CLAIMS);
  }

  setSpeechBubble(chosen.witness, '👀', state.gameTime, 4.2, 'Saw that...');
  return { witnessed: true, hooksCreated: recorded.hooks.length };
}

/**
 * Hourly/periodic witness gossip sweep across nearby colonists at camp.
 * Never allocates societyLegacy16 state on Days 1-3 unless secrets or opinion claims already exist.
 */
export function stepSocietyAndSecrets(
  state: GameState,
  options?: {
    maxPairs?: number;
    maxDistance?: number;
    observeEarlySecrets?: boolean;
    witnessSightRange?: number;
  }
): SocietySecretsTickResult {
  const living = state.pawns
    .filter((p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p) && p.job.type !== 'sleep')
    .sort((a, b) => a.id.localeCompare(b.id));

  let hooksCreated = 0;
  let secretsWitnessed = 0;

  if (options?.observeEarlySecrets !== false && state.day >= 5 && living.length >= 2) {
    const observed = observeEarlyCampSecretAndGossip(
      state,
      living,
      options?.witnessSightRange ?? 14
    );
    if (observed.witnessed) {
      secretsWitnessed += 1;
      hooksCreated += observed.hooksCreated;
    }
  }

  const raw = (state as GameStateWithSocietyLegacy16).societyLegacy16;
  if (raw?.colonyEdicts && raw.colonyEdicts.length > 0) {
    applyDailyColonyEdictEffects(state);
  }
  if (!raw || (raw.secrets.length === 0 && raw.opinionClaims.length === 0)) {
    return { gossipSpreadCount: 0, hooksCreated, claimsSpread: 0, secretsWitnessed };
  }

  const maxPairs = options?.maxPairs ?? 6;
  const maxDistance = options?.maxDistance ?? 8.5;

  let gossipSpreadCount = 0;
  let claimsSpread = 0;
  let pairsChecked = 0;

  for (let i = 0; i < living.length && pairsChecked < maxPairs; i++) {
    for (let j = i + 1; j < living.length && pairsChecked < maxPairs; j++) {
      const a = living[i];
      const b = living[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) > maxDistance) continue;
      pairsChecked++;

      const ab = spreadWitnessGossip(state, a, b, { maxDistance });
      if (ab.spread) {
        gossipSpreadCount++;
        if (ab.hookFormed) hooksCreated++;
        if (ab.claimId) claimsSpread++;
        continue;
      }
      const ba = spreadWitnessGossip(state, b, a, { maxDistance });
      if (ba.spread) {
        gossipSpreadCount++;
        if (ba.hookFormed) hooksCreated++;
        if (ba.claimId) claimsSpread++;
      }
    }
  }

  return { gossipSpreadCount, hooksCreated, claimsSpread, secretsWitnessed };
}

// ============================================================================
// RF-299: Multi-Generational Household Debts, Rivalries & Cultural Evolution
// ============================================================================

export function createInterHouseholdTie(
  state: GameState,
  input: {
    houseAId: string;
    houseBId: string;
    kind: InterHouseholdTieKind;
    amountSilver?: number;
    intensity?: number;
    originGeneration?: number;
    originSummary: string;
  }
): { ok: boolean; reason?: string; tie?: InterHouseholdTie } {
  const store = getSocietyLegacy16State(state);
  if (input.houseAId === input.houseBId) return { ok: false, reason: 'same_household' };
  const tie: InterHouseholdTie = {
    id: nextId(store, 'htie'),
    houseAId: input.houseAId,
    houseBId: input.houseBId,
    kind: input.kind,
    amountSilver: Math.max(0, Math.round(input.amountSilver ?? 0)),
    intensity: clamp(Math.round(input.intensity ?? 50), 1, 100),
    originGeneration: Math.max(1, Math.round(input.originGeneration ?? 1)),
    currentGeneration: Math.max(1, Math.round(input.originGeneration ?? 1)),
    originSummary: input.originSummary,
    inheritedByIds: [],
    status: input.kind === 'reconciliation_pact' ? 'reconciled' : 'active',
    history: [
      {
        generation: Math.max(1, Math.round(input.originGeneration ?? 1)),
        day: state.day,
        note: input.originSummary,
      },
    ],
  };
  store.interHouseholdTies.push(tie);
  return { ok: true, tie };
}

export function passTiesToNextGeneration(
  state: GameState,
  houseId: string,
  outgoingElderId: string,
  successorIds: string[]
): { inheritedTies: InterHouseholdTie[]; generation: number } {
  const store = getSocietyLegacy16State(state);
  const validSuccessors = successorIds.filter((id) => !!findLivingColonist(state, id));
  const inheritedTies: InterHouseholdTie[] = [];
  let maxGen = 1;

  for (const tie of store.interHouseholdTies) {
    if (tie.houseAId !== houseId && tie.houseBId !== houseId) continue;
    if (tie.status === 'settled') continue;

    tie.currentGeneration += 1;
    maxGen = Math.max(maxGen, tie.currentGeneration);
    tie.inheritedByIds = Array.from(new Set([...tie.inheritedByIds, ...validSuccessors]));
    tie.history.push({
      generation: tie.currentGeneration,
      day: state.day,
      note: `Passed from ${outgoingElderId} to generation ${tie.currentGeneration} (${validSuccessors.join(', ') || 'house record'}).`,
    });

    // Apply inherited relation tone against members of the counterpart household
    const otherHouseId = tie.houseAId === houseId ? tie.houseBId : tie.houseAId;
    const otherHouse = store.households[otherHouseId];
    if (otherHouse) {
      const delta =
        tie.kind === 'rivalry' ? -15 : tie.kind === 'debt' ? -8 : 12;
      for (const succId of validSuccessors) {
        for (const otherId of otherHouse.memberIds) {
          if (findLivingColonist(state, otherId)) {
            adjustRelation(state, succId, otherId, delta);
          }
        }
      }
    }
    inheritedTies.push(tie);
  }

  return { inheritedTies, generation: maxGen };
}

export function reconcileInterHouseholdTie(
  state: GameState,
  tieId: string,
  mediatorId: string,
  settlementNote: string
): { ok: boolean; reason?: string; tie?: InterHouseholdTie } {
  const store = getSocietyLegacy16State(state);
  const tie = store.interHouseholdTies.find((t) => t.id === tieId);
  if (!tie) return { ok: false, reason: 'tie_not_found' };
  const mediator = findLivingColonist(state, mediatorId);
  if (!mediator) return { ok: false, reason: 'invalid_mediator' };

  if (tie.kind === 'debt' && tie.amountSilver > 0) {
    const treasury = Math.max(0, Math.floor(state.resources.silver ?? 0));
    if (treasury < tie.amountSilver) {
      return { ok: false, reason: 'insufficient_silver_to_settle_debt' };
    }
    state.resources.silver = treasury - tie.amountSilver;
    tie.amountSilver = 0;
    tie.status = 'settled';
  } else {
    tie.status = 'reconciled';
    tie.kind = 'reconciliation_pact';
  }

  tie.intensity = Math.max(10, Math.round(tie.intensity * 0.5));
  tie.history.push({
    generation: tie.currentGeneration,
    day: state.day,
    note: `Reconciled with ${mediator.name}: ${settlementNote}`,
  });

  evolveCulturalValues(state, 'compassion', 14, 1, `Inter-house reconciliation: ${settlementNote}`);
  return { ok: true, tie };
}

export function evolveCulturalValues(
  state: GameState,
  axis: ColonistValueAxis,
  delta: number,
  generationsReinforcedDelta: number,
  reason: string
): { axisScore: number; emergentNorm?: CulturalNormRule } {
  const store = getSocietyLegacy16State(state);
  store.communityValueDrift[axis] = clamp(
    store.communityValueDrift[axis] + Math.round(delta),
    -100,
    100
  );
  const axisScore = store.communityValueDrift[axis];

  let norm = store.culturalNorms.find((n) => n.axis === axis);
  if (!norm) {
    norm = {
      id: nextId(store, 'norm'),
      name: `Custom of ${axis}`,
      axis,
      stanceScore: axisScore,
      generationsReinforced: Math.max(1, Math.round(generationsReinforcedDelta)),
      emergent: false,
      originNote: reason,
    };
    store.culturalNorms.push(norm);
  } else {
    norm.stanceScore = axisScore;
    norm.generationsReinforced += Math.max(0, Math.round(generationsReinforcedDelta));
    norm.originNote = reason;
  }

  if (Math.abs(norm.stanceScore) >= 35 && norm.generationsReinforced >= 2) {
    norm.emergent = true;
    norm.name =
      norm.stanceScore > 0
        ? `Generational Charter of ${axis[0].toUpperCase()}${axis.slice(1)}`
        : `Skeptical Custom Against ${axis[0].toUpperCase()}${axis.slice(1)}`;
  }

  return { axisScore, emergentNorm: norm.emergent ? norm : undefined };
}

// ============================================================================
// RF-300: Event Actor Casting & Three-Party Relational Dilemmas
// ============================================================================

export function castEventActors(
  state: GameState,
  requirements: RoleCastRequirement[],
  knowledgeTagsByPawn: Record<string, string[]> = {}
): CastResult[] {
  const store = getSocietyLegacy16State(state);
  const chosenIds = new Set<string>();
  const results: CastResult[] = [];

  for (const req of requirements) {
    let bestPawn: Pawn | null = null;
    let bestScore = -Infinity;
    let bestReasons: string[] = [];

    for (const p of state.pawns) {
      if (p.faction !== 'colony' || p.dead || !isAtCamp(p)) continue;
      if (chosenIds.has(p.id)) continue;
      if (req.excludeIds?.includes(p.id)) continue;

      // Hard skill & epistemic gates
      if (req.minSkill && (p.skills[req.minSkill.skill] ?? 0) < req.minSkill.level) continue;
      if (req.requiredSecretId) {
        const sec = store.secrets.find((s) => s.id === req.requiredSecretId);
        if (!sec || !sec.holderIds.includes(p.id)) continue;
      }
      if (req.requiredKnowledgeTag) {
        const tags = knowledgeTagsByPawn[p.id] ?? [];
        if (!tags.includes(req.requiredKnowledgeTag)) continue;
      }

      let score = 10;
      const reasons: string[] = [];
      if (req.minSkill) {
        const lvl = p.skills[req.minSkill.skill];
        score += lvl * 4;
        reasons.push(`skill:${req.minSkill.skill}=${lvl}`);
      }
      if (req.preferredTraits && req.preferredTraits.length > 0) {
        const lowerTrait = (p.trait || '').toLowerCase();
        if (req.preferredTraits.some((t) => lowerTrait.includes(t.toLowerCase()))) {
          score += 25;
          reasons.push(`trait:${p.trait}`);
        }
      }
      if (req.requiredSecretId) {
        score += 20;
        reasons.push(`holds_secret:${req.requiredSecretId}`);
      }
      if (req.requiredKnowledgeTag) {
        score += 18;
        reasons.push(`knows:${req.requiredKnowledgeTag}`);
      }

      if (score > bestScore || (score === bestScore && bestPawn && p.id < bestPawn.id)) {
        bestPawn = p;
        bestScore = score;
        bestReasons = reasons;
      }
    }

    if (bestPawn) {
      chosenIds.add(bestPawn.id);
      results.push({
        roleName: req.roleName,
        pawnId: bestPawn.id,
        score: bestScore,
        matchedReasons: bestReasons,
      });
    } else {
      results.push({
        roleName: req.roleName,
        pawnId: null,
        score: 0,
        matchedReasons: ['no_eligible_actor'],
      });
    }
  }

  return results;
}

export function generateTriadDilemma(
  state: GameState,
  partyAId: string,
  partyBId: string,
  mediatorCId: string,
  title: string
): { ok: boolean; reason?: string; dilemma?: TriadDilemma } {
  const store = getSocietyLegacy16State(state);
  if (new Set([partyAId, partyBId, mediatorCId]).size !== 3) {
    return { ok: false, reason: 'distinct_three_parties_required' };
  }
  const pA = findLivingColonist(state, partyAId);
  const pB = findLivingColonist(state, partyBId);
  const pC = findLivingColonist(state, mediatorCId);
  if (!pA || !pB || !pC) return { ok: false, reason: 'invalid_party_member' };

  const relAB = Math.round((getRelation(state, pA.id, pB.id).opinion + getRelation(state, pB.id, pA.id).opinion) / 2);
  const relAC = Math.round((getRelation(state, pA.id, pC.id).opinion + getRelation(state, pC.id, pA.id).opinion) / 2);
  const relBC = Math.round((getRelation(state, pB.id, pC.id).opinion + getRelation(state, pC.id, pB.id).opinion) / 2);

  let trianglePattern: TriadPattern;
  if (relAB >= 15 && relAC >= 15 && relBC >= 15) {
    trianglePattern = 'all_allied';
  } else if (relAB <= -15 && relAC >= 15 && relBC >= 15) {
    trianglePattern = 'mediator_torn';
  } else if (relAC - relBC >= 25) {
    trianglePattern = 'mediator_biased_a';
  } else if (relBC - relAC >= 25) {
    trianglePattern = 'mediator_biased_b';
  } else {
    trianglePattern = 'rival_axis';
  }

  const options: TriadDilemmaOption[] = [];
  if (trianglePattern === 'all_allied') {
    options.push(
      {
        id: 'shared_compromise',
        label: `Forge joint pact uniting ${pA.name} and ${pB.name}`,
        favorsId: pC.id,
        costsId: 'none',
        mediatorCost: `${pC.name} stakes personal credibility on enforcing both sides`,
        projectedOpinionShifts: { [pA.id]: 6, [pB.id]: 6, [pC.id]: 4 },
        availableReason: 'All three parties share baseline goodwill.',
      },
      {
        id: 'prioritize_a_quietly',
        label: `Quietly grant ${pA.name}'s claim first`,
        favorsId: pA.id,
        costsId: pB.id,
        mediatorCost: `${pB.name} feels overlooked`,
        projectedOpinionShifts: { [pA.id]: 12, [pB.id]: -10 },
        availableReason: 'Faster settlement at the expense of symmetry.',
      }
    );
  } else if (trianglePattern === 'mediator_torn') {
    options.push(
      {
        id: 'split_burden_arbitration',
        label: `${pC.name} absorbs part of the cost to keep both ${pA.name} and ${pB.name}`,
        favorsId: pC.id,
        costsId: pC.id,
        mediatorCost: `${pC.name} takes mood/reputation strain from both rivals`,
        projectedOpinionShifts: { [pA.id]: -4, [pB.id]: -4 },
        availableReason: 'Mediator values both conflicting parties.',
      },
      {
        id: 'side_with_a_break_b',
        label: `Back ${pA.name} and rupture friendship with ${pB.name}`,
        favorsId: pA.id,
        costsId: pB.id,
        mediatorCost: `Breaks ${pC.name}-${pB.name} bond`,
        projectedOpinionShifts: { [pA.id]: 15, [pB.id]: -24 },
        availableReason: 'Resolves deadlock by choosing one ally.',
      },
      {
        id: 'side_with_b_break_a',
        label: `Back ${pB.name} and rupture friendship with ${pA.name}`,
        favorsId: pB.id,
        costsId: pA.id,
        mediatorCost: `Breaks ${pC.name}-${pA.name} bond`,
        projectedOpinionShifts: { [pB.id]: 15, [pA.id]: -24 },
        availableReason: 'Resolves deadlock by choosing the other ally.',
      }
    );
  } else if (trianglePattern === 'mediator_biased_a') {
    options.push(
      {
        id: 'enforce_a_claim',
        label: `${pC.name} openly backs ally ${pA.name} over ${pB.name}`,
        favorsId: pA.id,
        costsId: pB.id,
        mediatorCost: `Deepens ${pB.name}'s hostility toward both`,
        projectedOpinionShifts: { [pA.id]: 10, [pB.id]: -20 },
        availableReason: `${pC.name} strongly favors ${pA.name}.`,
      },
      {
        id: 'recuse_biased_mediator',
        label: `${pC.name} steps aside for impartial hearing to win ${pB.name}'s trust`,
        favorsId: pB.id,
        costsId: pA.id,
        mediatorCost: `${pA.name} views recusal as betrayal of loyalty`,
        projectedOpinionShifts: { [pA.id]: -14, [pB.id]: 12 },
        availableReason: 'Prevents accusations of favoritism.',
      }
    );
  } else if (trianglePattern === 'mediator_biased_b') {
    options.push(
      {
        id: 'enforce_b_claim',
        label: `${pC.name} openly backs ally ${pB.name} over ${pA.name}`,
        favorsId: pB.id,
        costsId: pA.id,
        mediatorCost: `Deepens ${pA.name}'s hostility toward both`,
        projectedOpinionShifts: { [pB.id]: 10, [pA.id]: -20 },
        availableReason: `${pC.name} strongly favors ${pB.name}.`,
      },
      {
        id: 'recuse_biased_mediator',
        label: `${pC.name} steps aside for impartial hearing to win ${pA.name}'s trust`,
        favorsId: pA.id,
        costsId: pB.id,
        mediatorCost: `${pB.name} views recusal as betrayal of loyalty`,
        projectedOpinionShifts: { [pB.id]: -14, [pA.id]: 12 },
        availableReason: 'Prevents accusations of favoritism.',
      }
    );
  } else {
    options.push(
      {
        id: 'cold_truce_separation',
        label: `Separate ${pA.name} and ${pB.name} onto opposite shifts`,
        favorsId: pC.id,
        costsId: pA.id,
        mediatorCost: 'Reduces shift flexibility but prevents open brawl',
        projectedOpinionShifts: { [pA.id]: -5, [pB.id]: -5 },
        availableReason: 'Low trust across triangle prevents easy compromise.',
      },
      {
        id: 'public_confrontation',
        label: `Force public accounting between ${pA.name} and ${pB.name}`,
        favorsId: pB.id,
        costsId: pA.id,
        mediatorCost: 'High risk of lasting feud',
        projectedOpinionShifts: { [pA.id]: -16, [pB.id]: 6 },
        availableReason: 'Clears the air decisively at steep relational cost.',
      }
    );
  }

  const dilemma: TriadDilemma = {
    id: nextId(store, 'triad'),
    day: state.day,
    title,
    partyAId: pA.id,
    partyBId: pB.id,
    mediatorCId: pC.id,
    relationAB: relAB,
    relationAC: relAC,
    relationBC: relBC,
    trianglePattern,
    options,
    resolved: false,
  };
  store.triadDilemmas.push(dilemma);
  return { ok: true, dilemma };
}

export function resolveTriadDilemma(
  state: GameState,
  dilemmaId: string,
  optionId: string
): { ok: boolean; reason?: string; dilemma?: TriadDilemma } {
  const store = getSocietyLegacy16State(state);
  const dilemma = store.triadDilemmas.find((d) => d.id === dilemmaId);
  if (!dilemma) return { ok: false, reason: 'dilemma_not_found' };
  if (dilemma.resolved) return { ok: false, reason: 'already_resolved' };
  const opt = dilemma.options.find((o) => o.id === optionId);
  if (!opt) return { ok: false, reason: 'invalid_option' };

  for (const [pid, delta] of Object.entries(opt.projectedOpinionShifts)) {
    if (pid !== dilemma.mediatorCId) {
      adjustRelation(state, pid, dilemma.mediatorCId, delta);
    }
  }
  dilemma.chosenOptionId = opt.id;
  dilemma.resolved = true;
  recordHistory(store, state.day, 'dilemma', `Triad "${dilemma.title}" resolved via ${opt.id} (${dilemma.trianglePattern}).`);
  return { ok: true, dilemma };
}

// ============================================================================
// RF-301: Permanent Scars, Retirement & Life-Saving Rescues (Migration-Safe)
// ============================================================================

export function recordPermanentScar(
  state: GameState,
  pawnId: string,
  input: {
    bodyPart: BodyPartSlot;
    label: string;
    location: PortraitMarkLocation;
    originStory: string;
    severity?: 'minor' | 'major';
  }
): { ok: boolean; reason?: string; profile?: LifeMarkProfile } {
  const store = getSocietyLegacy16State(state);
  const pawn = findPawn(state, pawnId);
  if (!pawn) return { ok: false, reason: 'pawn_not_found' };

  const profile = ensureLifeMarkProfile(state, pawn.id);
  const mark: PortraitMark = {
    id: nextId(store, 'mark'),
    kind: 'scar',
    label: input.label,
    location: input.location,
    acquiredDay: state.day,
    permanent: true,
    originStory: input.originStory,
  };
  profile.portraitMarks.push(mark);

  pawn.scars = Array.from(new Set([...(pawn.scars ?? []), input.label]));
  if (pawn.bodyParts && pawn.bodyParts[input.bodyPart]) {
    pawn.bodyParts[input.bodyPart].scarred = true;
  }

  const penalty = input.severity === 'major' ? 0.14 : 0.06;
  if (input.bodyPart === 'left_leg' || input.bodyPart === 'right_leg') {
    profile.capabilityModifiers.moveSpeedMult = clamp(
      Number((profile.capabilityModifiers.moveSpeedMult - penalty).toFixed(2)),
      0.55,
      1.2
    );
  } else if (input.bodyPart === 'left_arm' || input.bodyPart === 'right_arm') {
    profile.capabilityModifiers.workSpeedMult = clamp(
      Number((profile.capabilityModifiers.workSpeedMult - penalty).toFixed(2)),
      0.55,
      1.2
    );
  } else {
    profile.capabilityModifiers.combatMult = clamp(
      Number((profile.capabilityModifiers.combatMult - penalty * 0.7).toFixed(2)),
      0.6,
      1.2
    );
  }

  recordHistory(store, state.day, 'life_mark', `${pawn.name} bears permanent scar "${input.label}" (${input.originStory}).`);
  return { ok: true, profile };
}

export function retireColonist(
  state: GameState,
  pawnId: string,
  role: RetirementRole,
  reason: string
): { ok: boolean; reason?: string; profile?: LifeMarkProfile } {
  const store = getSocietyLegacy16State(state);
  const pawn = findLivingColonist(state, pawnId);
  if (!pawn) return { ok: false, reason: 'invalid_colonist' };

  const profile = ensureLifeMarkProfile(state, pawn.id);
  if (profile.retired) return { ok: false, reason: 'already_retired' };

  profile.retired = true;
  profile.retiredDay = state.day;
  profile.retirementRole = role;
  profile.capabilityModifiers.workSpeedMult = clamp(
    Number((profile.capabilityModifiers.workSpeedMult * 0.72).toFixed(2)),
    0.45,
    1.2
  );
  profile.capabilityModifiers.mentoringBonus = clamp(
    Number((profile.capabilityModifiers.mentoringBonus + 0.35).toFixed(2)),
    0,
    1
  );
  profile.portraitMarks.push({
    id: nextId(store, 'mark'),
    kind: 'retirement_ribbon',
    label: `Retired ${role.replace('_', ' ')}`,
    location: 'collar',
    acquiredDay: state.day,
    permanent: true,
    originStory: reason,
  });

  recordHistory(store, state.day, 'retirement', `${pawn.name} retired as ${role}: ${reason}.`);
  return { ok: true, profile };
}

export function recordLifeSavingRescue(
  state: GameState,
  rescuerId: string,
  savedId: string,
  context: string
): { ok: boolean; reason?: string; rescuerProfile?: LifeMarkProfile; savedProfile?: LifeMarkProfile } {
  const store = getSocietyLegacy16State(state);
  if (rescuerId === savedId) return { ok: false, reason: 'cannot_rescue_self' };
  const rescuer = findLivingColonist(state, rescuerId);
  const saved = findLivingColonist(state, savedId);
  if (!rescuer || !saved) return { ok: false, reason: 'invalid_rescue_participants' };

  const rescuerProfile = ensureLifeMarkProfile(state, rescuer.id);
  const savedProfile = ensureLifeMarkProfile(state, saved.id);

  rescuerProfile.rescuesPerformed.push({ day: state.day, savedPawnId: saved.id, context });
  savedProfile.rescuedByHistory.push({ day: state.day, rescuerId: rescuer.id, context });

  if (!rescuerProfile.portraitMarks.some((m) => m.kind === 'rescuer_emblem')) {
    rescuerProfile.portraitMarks.push({
      id: nextId(store, 'mark'),
      kind: 'rescuer_emblem',
      label: 'Lifesaver Clasp',
      location: 'shoulder',
      acquiredDay: state.day,
      permanent: true,
      originStory: `Saved ${saved.name}: ${context}`,
    });
  }

  saved.owedLifeTo = rescuer.id;
  if (rescuer.lifeStats) rescuer.lifeStats.alliesRescued += 1;

  addPawnMemory(state, rescuer, {
    kind: 'saved_life',
    otherId: saved.id,
    otherName: saved.name,
    moodDelta: 10,
    opinionDelta: 18,
    summary: `Pulled ${saved.name} from danger (${context}).`,
  });
  addPawnMemory(state, saved, {
    kind: 'owed_life',
    otherId: rescuer.id,
    otherName: rescuer.name,
    moodDelta: 8,
    opinionDelta: 26,
    summary: `Owed life to ${rescuer.name} (${context}).`,
  });

  recordHistory(store, state.day, 'rescue', `${rescuer.name} saved ${saved.name}'s life (${context}).`);
  return { ok: true, rescuerProfile, savedProfile };
}

export function applyMigrationBodyRecovery(
  state: GameState,
  pawnId: string
): { ok: boolean; reason?: string; preservedMarks: number; preservedScars: string[] } {
  const pawn = findLivingColonist(state, pawnId);
  if (!pawn) return { ok: false, reason: 'invalid_colonist', preservedMarks: 0, preservedScars: [] };
  const profile = ensureLifeMarkProfile(state, pawn.id);

  // Heal transient HP, bleeding, and acute wounds during settlement migration...
  pawn.hp = pawn.maxHp;
  if (pawn.bodyParts) {
    for (const part of Object.values(pawn.bodyParts)) {
      part.hp = part.maxHp;
      part.bleeding = 0;
      part.status = 'healthy';
      part.infected = false;
      // ...while preserving permanent scar flags!
    }
  }

  // Re-assert permanent scars onto pawn.scars so migration never wipes visual/capability marks!
  const permanentScarLabels = profile.portraitMarks
    .filter((m) => m.kind === 'scar')
    .map((m) => m.label);
  pawn.scars = Array.from(new Set([...(pawn.scars ?? []), ...permanentScarLabels]));
  profile.migratedPreservedCount += 1;

  return {
    ok: true,
    preservedMarks: profile.portraitMarks.length,
    preservedScars: [...pawn.scars],
  };
}

// ============================================================================
// RF-302: Leader Lifestyle & Hypocrisy Tracker
// ============================================================================

export function setLeaderDecreeStance(
  state: GameState,
  leaderId: string,
  stance: Partial<Omit<LeaderDecreeStance, 'leaderId'>>
): LeaderDecreeStance | null {
  if (!findLivingColonist(state, leaderId)) return null;
  const store = getSocietyLegacy16State(state);
  const prev = store.leaderDecrees[leaderId] ?? {
    leaderId,
    austerityPreached: false,
    equalRationsPreached: false,
    noOvertimePreached: false,
    temperancePreached: false,
    openJusticePreached: false,
  };
  store.leaderDecrees[leaderId] = {
    leaderId,
    austerityPreached: stance.austerityPreached ?? prev.austerityPreached,
    equalRationsPreached: stance.equalRationsPreached ?? prev.equalRationsPreached,
    noOvertimePreached: stance.noOvertimePreached ?? prev.noOvertimePreached,
    temperancePreached: stance.temperancePreached ?? prev.temperancePreached,
    openJusticePreached: stance.openJusticePreached ?? prev.openJusticePreached,
  };
  return { ...store.leaderDecrees[leaderId] };
}

function dominantValueOf(profile: ColonistProfile): ColonistValueAxis {
  let bestAxis: ColonistValueAxis = 'fairness';
  let bestAbs = -1;
  for (const axis of VALUE_AXES) {
    if (profile.values[axis] > bestAbs) {
      bestAbs = profile.values[axis];
      bestAxis = axis;
    }
  }
  return bestAxis;
}

export function recordLeaderConduct(
  state: GameState,
  leaderId: string,
  kind: LeaderConductKind,
  note: string
): { ok: boolean; reason?: string; report?: AuthorityCapacityReport } {
  const store = getSocietyLegacy16State(state);
  const leader = findLivingColonist(state, leaderId);
  if (!leader) return { ok: false, reason: 'invalid_leader' };

  const stance = store.leaderDecrees[leaderId] ?? {
    leaderId,
    austerityPreached: false,
    equalRationsPreached: false,
    noOvertimePreached: false,
    temperancePreached: false,
    openJusticePreached: false,
  };

  let contradicts = false;
  let hypocrisyDelta = 0;
  let prestigeDelta = 0;

  if (kind === 'luxury_feast') {
    contradicts = stance.austerityPreached || stance.equalRationsPreached || stance.temperancePreached;
    hypocrisyDelta = contradicts ? 24 : 7;
    prestigeDelta = contradicts ? -18 : -4;
  } else if (kind === 'hoarded_medicine') {
    contradicts = stance.equalRationsPreached || stance.austerityPreached;
    hypocrisyDelta = contradicts ? 28 : 12;
    prestigeDelta = contradicts ? -22 : -9;
  } else if (kind === 'skipped_shift') {
    contradicts = stance.noOvertimePreached || state.activeEdict === 'overtime';
    hypocrisyDelta = contradicts ? 20 : 6;
    prestigeDelta = contradicts ? -14 : -4;
  } else if (kind === 'exempted_kin') {
    contradicts = stance.openJusticePreached || store.charter.equalProtectionForNewcomers;
    hypocrisyDelta = contradicts ? 26 : 10;
    prestigeDelta = contradicts ? -20 : -8;
  } else if (kind === 'shared_hardship' || kind === 'kept_austerity') {
    contradicts = false;
    hypocrisyDelta = -12;
    prestigeDelta = 11;
  }

  store.leaderHypocrisy[leaderId] = clamp((store.leaderHypocrisy[leaderId] ?? 10) + hypocrisyDelta, 0, 100);
  store.leaderPrestige[leaderId] = clamp((store.leaderPrestige[leaderId] ?? 65) + prestigeDelta, 0, 100);

  store.leaderConductLog.push({
    id: nextId(store, 'conduct'),
    day: state.day,
    leaderId,
    kind,
    contradictsDecree: contradicts,
    hypocrisyDelta,
    note,
  });

  // Evaluate per-citizen judgment weighted by each citizen's values & service access
  const judgments: CitizenJudgmentEntry[] = [];
  for (const citizen of state.pawns) {
    if (citizen.faction !== 'colony' || citizen.dead || citizen.id === leaderId) continue;
    const prof = ensureColonistProfile(state, citizen.id);
    const dom = dominantValueOf(prof);

    // Value multiplier: fairness/compassion judge hypocrisy harshly; order/tradition are more forgiving
    let valueWeight = 1.0;
    if (dom === 'fairness') valueWeight = 1.55;
    else if (dom === 'compassion') valueWeight = kind === 'hoarded_medicine' ? 1.65 : 1.3;
    else if (dom === 'merit') valueWeight = kind === 'exempted_kin' || kind === 'skipped_shift' ? 1.45 : 0.9;
    else if (dom === 'autonomy') valueWeight = 1.15;
    else if (dom === 'tradition') valueWeight = 0.65;
    else if (dom === 'order') valueWeight = 0.55;

    // CK3 8-vector honor & compassion modulation (high honor/compassion judge hypocrisy sharply)
    const vec = getPersonalityVectors(citizen);
    const honorCompassionFactor = clamp(
      1 + (vec.honor * 0.0045 + vec.compassion * 0.003 - Math.max(0, vec.greed) * 0.0025),
      0.55,
      1.65
    );
    valueWeight = clamp(valueWeight * honorCompassionFactor, 0.35, 2.2);

    // Poor service access amplifies resentment
    const house = Object.values(store.households).find((h) => h.memberIds.includes(citizen.id));
    const serviceTotal = house
      ? Object.values(house.servicesReceived).reduce((s, v) => s + v, 0) / 5
      : 50;
    const accessResentment = serviceTotal < 35 && hypocrisyDelta > 0 ? Math.round((35 - serviceTotal) * 0.25) : 0;

    const judgmentDelta =
      hypocrisyDelta > 0
        ? -Math.round(hypocrisyDelta * 0.65 * valueWeight + accessResentment)
        : Math.round(prestigeDelta * 0.75 * Math.max(0.8, valueWeight * 0.9));

    adjustRelation(state, citizen.id, leaderId, judgmentDelta);
    const standingOpinion = getRelation(state, citizen.id, leaderId).opinion;

    const verdict: CitizenJudgmentEntry['verdict'] =
      standingOpinion >= 35
        ? 'admiring'
        : standingOpinion >= 5
          ? 'tolerant'
          : standingOpinion >= -25
            ? 'skeptical'
            : 'condemning';

    judgments.push({
      pawnId: citizen.id,
      dominantValue: dom,
      judgmentDelta,
      accessResentment,
      standingOpinion,
      verdict,
    });
  }

  const hypocrisyIndex = store.leaderHypocrisy[leaderId];
  const authorityPrestige = store.leaderPrestige[leaderId];
  const socialCarryingCapacity = Math.max(
    2,
    Math.round(4 + authorityPrestige * 0.14 - hypocrisyIndex * 0.08)
  );

  return {
    ok: true,
    report: {
      leaderId,
      hypocrisyIndex,
      authorityPrestige,
      socialCarryingCapacity,
      judgments,
    },
  };
}

export function evaluateLeaderAuthorityCapacity(
  state: GameState,
  leaderId: string
): AuthorityCapacityReport | null {
  if (!findLivingColonist(state, leaderId)) return null;
  const store = getSocietyLegacy16State(state);
  const hypocrisyIndex = store.leaderHypocrisy[leaderId] ?? 10;
  const authorityPrestige = store.leaderPrestige[leaderId] ?? 65;
  const socialCarryingCapacity = Math.max(
    2,
    Math.round(4 + authorityPrestige * 0.14 - hypocrisyIndex * 0.08)
  );
  const judgments: CitizenJudgmentEntry[] = state.pawns
    .filter((p) => p.faction === 'colony' && !p.dead && p.id !== leaderId)
    .map((p) => {
      const prof = ensureColonistProfile(state, p.id);
      const standingOpinion = getRelation(state, p.id, leaderId).opinion;
      const verdict: CitizenJudgmentEntry['verdict'] =
        standingOpinion >= 35
          ? 'admiring'
          : standingOpinion >= 5
            ? 'tolerant'
            : standingOpinion >= -25
              ? 'skeptical'
              : 'condemning';
      return {
        pawnId: p.id,
        dominantValue: dominantValueOf(prof),
        judgmentDelta: 0,
        accessResentment: 0,
        standingOpinion,
        verdict,
      };
    });
  return {
    leaderId,
    hypocrisyIndex,
    authorityPrestige,
    socialCarryingCapacity,
    judgments,
  };
}

// ============================================================================
// RF-303: Refutable Opinion Propagation & Faction Membership / Votes
// ============================================================================

export function originateOpinionClaim(
  state: GameState,
  input: {
    topic: string;
    targetId: string;
    claimText: string;
    valence: number; // -100..100
    originActorId: string;
    evidenceStrength?: number;
  }
): { ok: boolean; reason?: string; claim?: OpinionClaim } {
  const store = getSocietyLegacy16State(state);
  const originator = findLivingColonist(state, input.originActorId);
  if (!originator) return { ok: false, reason: 'invalid_originator' };

  const evidenceStrength = clamp(Math.round(input.evidenceStrength ?? 55), 5, 100);
  const claim: OpinionClaim = {
    id: nextId(store, 'claim'),
    topic: input.topic,
    targetId: input.targetId,
    claimText: input.claimText,
    valence: clamp(Math.round(input.valence), -100, 100),
    originActorId: originator.id,
    originDay: state.day,
    status: 'active',
    evidenceStrength,
    counterEvidenceStrength: 0,
    holders: {
      [originator.id]: {
        beliefStrength: clamp(Math.round(evidenceStrength + 20), 20, 100),
        hops: 0,
        sourceId: originator.id,
        receivedDay: state.day,
      },
    },
    refutationHistory: [],
  };
  store.opinionClaims.push(claim);
  return { ok: true, claim };
}

export function propagateOpinionClaim(
  state: GameState,
  claimId: string,
  fromId: string,
  toId: string,
  options: { maxDistance?: number; ignoreDistance?: boolean } = {}
): { ok: boolean; reason?: string; holder?: OpinionHolderEntry } {
  const store = getSocietyLegacy16State(state);
  if (fromId === toId) return { ok: false, reason: 'self_propagation_invalid' };
  const claim = store.opinionClaims.find((c) => c.id === claimId);
  if (!claim) return { ok: false, reason: 'claim_not_found' };
  if (claim.status === 'refuted') return { ok: false, reason: 'claim_already_refuted' };

  const fromPawn = findLivingColonist(state, fromId);
  const toPawn = findLivingColonist(state, toId);
  if (!fromPawn || !toPawn) return { ok: false, reason: 'invalid_participants' };
  if (!isAtCamp(fromPawn) || !isAtCamp(toPawn)) return { ok: false, reason: 'participant_away' };

  // Must actually hold the claim to spread it (no telepathic spread!)
  const sourceHolder = claim.holders[fromPawn.id];
  if (!sourceHolder || sourceHolder.beliefStrength < 15) {
    return { ok: false, reason: 'sender_does_not_hold_claim' };
  }

  // Enforce social proximity unless explicitly conducted via forum/messenger (ignoreDistance)
  if (!options.ignoreDistance) {
    const maxDist = options.maxDistance ?? 12;
    const dist = Math.hypot(fromPawn.x - toPawn.x, fromPawn.y - toPawn.y);
    if (dist > maxDist) return { ok: false, reason: 'too_far_for_interaction' };
  }

  // Trust in speaker modulates adoption; hostile listener resists the claim
  const trustInSpeaker = getRelation(state, toPawn.id, fromPawn.id).opinion;
  const hopDecay = 10;
  const trustBonus = Math.round(trustInSpeaker * 0.25);
  const adoptedBelief = clamp(
    Math.round(sourceHolder.beliefStrength - hopDecay + trustBonus),
    5,
    100
  );

  const entry: OpinionHolderEntry = {
    beliefStrength: adoptedBelief,
    hops: sourceHolder.hops + 1,
    sourceId: fromPawn.id,
    receivedDay: state.day,
  };
  claim.holders[toPawn.id] = entry;

  // Shift listener's relation toward target slightly proportional to belief & valence
  if (toPawn.id !== claim.targetId) {
    const relShift = Math.round((claim.valence * (adoptedBelief / 100)) * 0.2);
    if (relShift !== 0) adjustRelation(state, toPawn.id, claim.targetId, relShift);
  }

  return { ok: true, holder: entry };
}

export function refuteOpinionClaim(
  state: GameState,
  claimId: string,
  refuterId: string,
  counterEvidenceStrength: number,
  evidenceNote: string
): { ok: boolean; reason?: string; status?: OpinionClaim['status'] } {
  const store = getSocietyLegacy16State(state);
  const claim = store.opinionClaims.find((c) => c.id === claimId);
  if (!claim) return { ok: false, reason: 'claim_not_found' };
  const refuter = findLivingColonist(state, refuterId);
  if (!refuter) return { ok: false, reason: 'invalid_refuter' };

  const strength = clamp(Math.round(counterEvidenceStrength), 1, 100);
  claim.counterEvidenceStrength = clamp(claim.counterEvidenceStrength + strength, 0, 100);
  claim.refutationHistory.push({
    day: state.day,
    refuterId: refuter.id,
    evidenceNote,
    strength,
  });

  if (claim.counterEvidenceStrength >= claim.evidenceStrength) {
    claim.status = 'refuted';
    for (const [holderId, entry] of Object.entries(claim.holders)) {
      const priorBelief = entry.beliefStrength;
      entry.beliefStrength = Math.max(0, Math.round(entry.beliefStrength * 0.15));
      if (holderId !== claim.targetId && priorBelief > 20) {
        // Reimburse relation damage caused by refuted smear (or reverse undue praise)
        const correction = -Math.round((claim.valence * (priorBelief / 100)) * 0.18);
        adjustRelation(state, holderId, claim.targetId, correction);
      }
    }
  } else {
    claim.status = 'contested';
    for (const entry of Object.values(claim.holders)) {
      entry.beliefStrength = Math.max(5, Math.round(entry.beliefStrength * 0.65));
    }
  }

  return { ok: true, status: claim.status };
}

export function evaluateFactionMembershipAndVote(
  state: GameState,
  pawnId: string,
  currentFaction: string,
  alternativeFaction: string,
  leaderId: string
): FactionAffiliationDecision | null {
  const store = getSocietyLegacy16State(state);
  const pawn = findLivingColonist(state, pawnId);
  if (!pawn) return null;

  let netOpinionInfluence = 0;
  for (const claim of store.opinionClaims) {
    if (claim.targetId !== leaderId) continue;
    const holder = claim.holders[pawn.id];
    if (!holder || holder.beliefStrength < 10) continue;
    // Fully refuted claims carry zero influence on votes or defection
    const statusMult = claim.status === 'refuted' ? 0 : claim.status === 'contested' ? 0.5 : 1.0;
    netOpinionInfluence += Math.round((claim.valence * (holder.beliefStrength / 100)) * statusMult);
  }

  const personalRel = getRelation(state, pawn.id, leaderId).opinion;
  const axes = ensureComplianceAxes(state, pawn.id);
  const composite = Math.round(netOpinionInfluence * 0.6 + personalRel * 0.4 + (axes.voluntaryLoyalty - 50) * 0.5);

  let action: FactionAffiliationDecision['action'] = 'stay';
  let newFaction = currentFaction;
  let voteChoice: FactionAffiliationDecision['voteChoice'] = 'support_leader';
  let reason = 'Aligned with current faction and leadership.';

  if (composite <= -35) {
    action = currentFaction === alternativeFaction ? 'stay' : 'defect';
    newFaction = alternativeFaction;
    voteChoice = 'oppose_leader';
    reason = 'Propagated grievances and low trust drove defection and opposition vote.';
  } else if (composite <= -10) {
    action = 'switch_vote';
    newFaction = currentFaction;
    voteChoice = 'oppose_leader';
    reason = 'Remains in faction for now but votes against leadership.';
  } else if (composite >= 20 && currentFaction !== 'colony_loyalists' && alternativeFaction === 'colony_loyalists') {
    action = 'rejoin';
    newFaction = alternativeFaction;
    voteChoice = 'support_leader';
    reason = 'Refuted rumors and restored trust led citizen to rejoin loyalist bloc.';
  } else if (composite < 10) {
    action = 'stay';
    voteChoice = 'abstain';
    reason = 'Uncertain standing leads to abstention.';
  }

  return {
    pawnId: pawn.id,
    previousFaction: currentFaction,
    newFaction,
    action,
    voteChoice,
    netOpinionInfluence,
    reason,
  };
}

// ============================================================================
// RF-309: Observable Behavioral Cues & Remembered Loss Session Impact
// ============================================================================

export function classifyObservableRelationship(
  state: GameState,
  actorId: string,
  targetId: string
): RelationshipCategory {
  const actor = findPawn(state, actorId);
  const target = findPawn(state, targetId);
  if (!actor || !target || actor.id === target.id) return 'neutral';
  if (actor.owedLifeTo === target.id || target.owedLifeTo === actor.id) return 'rescuer';
  if (actor.familyIds?.includes(target.id) || target.familyIds?.includes(actor.id)) return 'kin';
  const rel = getRelation(state, actor.id, target.id).opinion;
  if (rel <= -20) return 'rival';
  if (rel >= 25) return 'friend';
  return 'neutral';
}

export function emitObservableBehavioralCue(
  state: GameState,
  actorId: string,
  targetId: string
): { ok: boolean; reason?: string; cue?: ObservableBehavioralCue } {
  const store = getSocietyLegacy16State(state);
  if (actorId === targetId) return { ok: false, reason: 'same_actor_and_target' };
  const actor = findLivingColonist(state, actorId);
  const target = findPawn(state, targetId);
  if (!actor || !target) return { ok: false, reason: 'invalid_actor_or_target' };

  const category = classifyObservableRelationship(state, actor.id, target.id);
  let cueKind: BehavioralCueKind;
  let visibleActionText: string;
  let speechIcon: string;
  let outcomeEffect: string;

  if (target.dead) {
    cueKind = 'honors_memorial';
    visibleActionText = `${actor.name} pauses at ${target.name}'s grave to leave a lantern token.`;
    speechIcon = '🕯️';
    outcomeEffect = 'Visible memorial pause signals lasting bond without opening stat panels.';
    actor.mood = clamp(actor.mood + 2, 0, 100);
  } else if (category === 'rescuer') {
    cueKind = 'salutes_rescuer';
    visibleActionText = `${actor.name} steps beside ${target.name} and hands over the warmest seat.`;
    speechIcon = '🛡️';
    outcomeEffect = 'Mutual morale lift (+4) visibly marks a life-debt bond.';
    actor.mood = clamp(actor.mood + 4, 0, 100);
    target.mood = clamp(target.mood + 4, 0, 100);
  } else if (category === 'kin') {
    cueKind = target.illness || target.hp < target.maxHp * 0.8 ? 'guards_bedside' : 'shares_meal_or_hearth';
    visibleActionText =
      cueKind === 'guards_bedside'
        ? `${actor.name} keeps quiet watch beside kin ${target.name}'s cot.`
        : `${actor.name} sets aside an extra bowl for kin ${target.name}.`;
    speechIcon = '🏠';
    outcomeEffect = 'Kin care action visibly restores comfort (+5 mood) for both.';
    actor.mood = clamp(actor.mood + 3, 0, 100);
    target.mood = clamp(target.mood + 5, 0, 100);
  } else if (category === 'friend') {
    cueKind = 'shares_meal_or_hearth';
    visibleActionText = `${actor.name} pulls up a stool beside friend ${target.name} at the hearth.`;
    speechIcon = '☕';
    outcomeEffect = 'Shared table fellowship boosts mood (+4) visibly on-map.';
    actor.mood = clamp(actor.mood + 4, 0, 100);
    target.mood = clamp(target.mood + 4, 0, 100);
  } else if (category === 'rival') {
    cueKind = 'refuses_shared_table';
    visibleActionText = `${actor.name} carries their plate to the far bench to avoid rival ${target.name}.`;
    speechIcon = '⚡';
    outcomeEffect = 'Visible table avoidance & terse glare (-3 mood) signals rivalry on-map.';
    actor.mood = clamp(actor.mood - 3, 0, 100);
  } else {
    cueKind = 'keeps_distance';
    visibleActionText = `${actor.name} exchanges a brief nod with ${target.name} and resumes work.`;
    speechIcon = '👋';
    outcomeEffect = 'Neutral workday nod.';
  }

  setSpeechBubble(actor, speechIcon, state.gameTime, 5, visibleActionText);
  announce(state, {
    actor,
    other: target,
    category: 'house',
    title: `${category} cue`,
    text: visibleActionText,
    plan: `behavior_${cueKind}`,
  });

  const cue: ObservableBehavioralCue = {
    id: nextId(store, 'cue'),
    day: state.day,
    actorId: actor.id,
    targetId: target.id,
    category,
    cueKind,
    visibleActionText,
    speechIcon,
    outcomeEffect,
    statPanelRequired: false,
  };
  store.behavioralCues.push(cue);
  return { ok: true, cue };
}

export function measureRememberedRelationships(state: GameState): RememberedPersonImpact[] {
  const store = getSocietyLegacy16State(state);
  const impacts: RememberedPersonImpact[] = [];

  for (const pawn of state.pawns) {
    if (pawn.faction !== 'colony') continue;
    const rememberedFor: string[] = [];
    let salience = 10;

    const marks = store.lifeMarks[pawn.id];
    if (marks) {
      if (marks.rescuesPerformed.length > 0) {
        salience += marks.rescuesPerformed.length * 22;
        rememberedFor.push(`Saved ${marks.rescuesPerformed.length} comrade(s)`);
      }
      if (marks.retired) {
        salience += 16;
        rememberedFor.push(`Retired ${marks.retirementRole ?? 'elder'}`);
      }
      if (marks.portraitMarks.some((m) => m.kind === 'scar')) {
        salience += 10;
        rememberedFor.push('Bore visible frontier scars');
      }
    }

    const cueCount = store.behavioralCues.filter(
      (c) => c.actorId === pawn.id || c.targetId === pawn.id
    ).length;
    if (cueCount > 0) {
      salience += Math.min(25, cueCount * 7);
      rememberedFor.push(`${cueCount} observable social moment(s)`);
    }

    const kinCount = pawn.familyIds?.length ?? 0;
    if (kinCount > 0) {
      salience += Math.min(20, kinCount * 10);
      rememberedFor.push(`Family tie to ${kinCount} colonist(s)`);
    }

    const lossShiftRecommendations: string[] = [];
    if (pawn.dead && salience >= 30) {
      lossShiftRecommendations.push(
        `Honor ${pawn.name}'s memorial before scheduling overtime shifts`,
        `Reassign ${pawn.name}'s surviving kin/wards to safe indoor tasks next session`
      );
      if (marks && marks.rescuesPerformed.length > 0) {
        lossShiftRecommendations.push(
          `Those saved by ${pawn.name} expect protective defenses on the next campaign arc`
        );
      }
    }

    impacts.push({
      pawnId: pawn.id,
      name: pawn.name,
      salienceScore: clamp(salience, 0, 100),
      rememberedFor,
      living: !pawn.dead,
      lossShiftRecommendations,
    });
  }

  return impacts.sort((a, b) => b.salienceScore - a.salienceScore);
}

// ============================================================================
// Wave 13: Colony Edicts With Genuine Strategic Tradeoffs (Max 2 Active)
// ============================================================================

function isValidColonyEdictId(value: unknown): value is ColonyEdictId {
  return (
    value === 'open_hearth_hospitality' ||
    value === 'double_watch_shifts' ||
    value === 'guild_craft_standards' ||
    value === 'festival_charter'
  );
}

function upsertEdictThought(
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

/** Read active colony edicts without allocating societyLegacy16 on pristine states. */
export function getActiveColonyEdicts(state: GameState): ActiveColonyEdict[] {
  const raw = (state as GameStateWithSocietyLegacy16).societyLegacy16;
  if (!raw || !Array.isArray(raw.colonyEdicts) || raw.colonyEdicts.length === 0) {
    return [];
  }
  const seen = new Set<ColonyEdictId>();
  const valid: ActiveColonyEdict[] = [];
  for (const entry of raw.colonyEdicts) {
    if (entry && isValidColonyEdictId(entry.id) && !seen.has(entry.id)) {
      seen.add(entry.id);
      valid.push({ id: entry.id, enactedDay: Math.max(1, Math.floor(entry.enactedDay || 1)) });
      if (valid.length >= MAX_ACTIVE_COLONY_EDICTS) break;
    }
  }
  return valid;
}

/**
 * Computes combined upside + downside modifiers for all currently active Colony Edicts.
 * Pure peek: never allocates societyLegacy16 on states without edicts.
 */
export function getActiveEdictModifiers(state: GameState): ColonyEdictModifiers {
  const active = getActiveColonyEdicts(state).map((e) => e.id);
  const has = (id: ColonyEdictId): boolean => active.includes(id);

  return {
    activeEdicts: active,
    // open_hearth_hospitality: +25% Inn guest/wanderer attraction & +4 Tavern joy, BUT +1 meal reserve/colonist
    innAttractionMult: has('open_hearth_hospitality') ? 1.25 : 1.0,
    tavernJoyBonus: has('open_hearth_hospitality') ? 4 : 0,
    extraMealReservePerColonist: has('open_hearth_hospitality') ? 1 : 0,
    // double_watch_shifts: +15% combat/repair readiness & -10% raid surprise, BUT +8 daily stress & -4 mood
    combatReadinessMult: has('double_watch_shifts') ? 1.15 : 1.0,
    raidSurpriseReduction: has('double_watch_shifts') ? 0.1 : 0,
    dailyStressDelta: has('double_watch_shifts') ? 8 : 0,
    dailyMoodDelta: has('double_watch_shifts') ? -4 : 0,
    // guild_craft_standards: +10% craft quality chance, BUT -12% craft speed
    craftQualityBonus: has('guild_craft_standards') ? 0.1 : 0,
    craftSpeedMult: has('guild_craft_standards') ? 0.88 : 1.0,
    // festival_charter: cheaper (-25%) & stronger festivals (+3 mood, +6 stress relief, +5 bond), BUT -8% work on festival days
    festivalCostMult: has('festival_charter') ? 0.75 : 1.0,
    festivalMoodBonus: has('festival_charter') ? 3 : 0,
    festivalStressReliefBonus: has('festival_charter') ? 6 : 0,
    festivalBondGainBonus: has('festival_charter') ? 5 : 0,
    festivalDayWorkOutputMult: has('festival_charter') ? 0.92 : 1.0,
  };
}

export function enactColonyEdict(
  state: GameState,
  edictId: ColonyEdictId
): ColonyEdictActionResult {
  if (!isValidColonyEdictId(edictId)) {
    const mods = getActiveEdictModifiers(state);
    return {
      ok: false,
      reason: 'invalid_edict',
      edictId,
      activeEdicts: mods.activeEdicts,
      modifiers: mods,
    };
  }

  const store = getSocietyLegacy16State(state);
  if (!Array.isArray(store.colonyEdicts)) store.colonyEdicts = [];

  if (store.colonyEdicts.some((e) => e.id === edictId)) {
    const mods = getActiveEdictModifiers(state);
    return {
      ok: false,
      reason: 'already_active',
      edictId,
      activeEdicts: mods.activeEdicts,
      modifiers: mods,
    };
  }

  if (store.colonyEdicts.length >= MAX_ACTIVE_COLONY_EDICTS) {
    const mods = getActiveEdictModifiers(state);
    return {
      ok: false,
      reason: 'max_edicts_reached',
      edictId,
      activeEdicts: mods.activeEdicts,
      modifiers: mods,
    };
  }

  store.colonyEdicts.push({ id: edictId, enactedDay: state.day });
  const def = COLONY_EDICT_CATALOG[edictId];
  recordHistory(store, state.day, 'edict', `Enacted ${def.label} (${def.upside}; tradeoff: ${def.downside}).`);

  const speaker = state.pawns.find((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  if (speaker) {
    announce(state, {
      actor: speaker,
      category: 'house',
      title: `Edict Enacted: ${def.label}`,
      text: `${def.label} is now active: ${def.upside} — Tradeoff: ${def.downside}.`,
      plan: `edict_enact_${edictId}_${state.day}`,
    });
  }

  const mods = getActiveEdictModifiers(state);
  return {
    ok: true,
    reason: `Enacted ${def.label}.`,
    edictId,
    activeEdicts: mods.activeEdicts,
    modifiers: mods,
  };
}

export function repealColonyEdict(
  state: GameState,
  edictId: ColonyEdictId
): ColonyEdictActionResult {
  if (!isValidColonyEdictId(edictId)) {
    const mods = getActiveEdictModifiers(state);
    return {
      ok: false,
      reason: 'invalid_edict',
      edictId,
      activeEdicts: mods.activeEdicts,
      modifiers: mods,
    };
  }

  const raw = (state as GameStateWithSocietyLegacy16).societyLegacy16;
  if (!raw || !Array.isArray(raw.colonyEdicts) || !raw.colonyEdicts.some((e) => e.id === edictId)) {
    const mods = getActiveEdictModifiers(state);
    return {
      ok: false,
      reason: 'not_active',
      edictId,
      activeEdicts: mods.activeEdicts,
      modifiers: mods,
    };
  }

  raw.colonyEdicts = raw.colonyEdicts.filter((e) => e.id !== edictId);
  const def = COLONY_EDICT_CATALOG[edictId];
  recordHistory(raw, state.day, 'edict', `Repealed ${def.label}.`);

  const speaker = state.pawns.find((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  if (speaker) {
    announce(state, {
      actor: speaker,
      category: 'house',
      title: `Edict Repealed: ${def.label}`,
      text: `${def.label} has been repealed; camp shifts and reserves return to baseline.`,
      plan: `edict_repeal_${edictId}_${state.day}`,
    });
  }

  const mods = getActiveEdictModifiers(state);
  return {
    ok: true,
    reason: `Repealed ${def.label}.`,
    edictId,
    activeEdicts: mods.activeEdicts,
    modifiers: mods,
  };
}

/**
 * Applies ongoing daily edict costs (e.g. Double Watch Shifts +8 stress & -4 mood)
 * strictly once per in-game day so repeated ticks never stack penalties.
 */
export function applyDailyColonyEdictEffects(
  state: GameState
): { applied: boolean; affectedCount: number; stressAddedTotal: number } {
  const raw = (state as GameStateWithSocietyLegacy16).societyLegacy16;
  if (!raw || !Array.isArray(raw.colonyEdicts) || raw.colonyEdicts.length === 0) {
    return { applied: false, affectedCount: 0, stressAddedTotal: 0 };
  }
  if (raw.lastEdictEffectDay === state.day) {
    return { applied: false, affectedCount: 0, stressAddedTotal: 0 };
  }

  const mods = getActiveEdictModifiers(state);
  raw.lastEdictEffectDay = state.day;

  if (mods.dailyStressDelta === 0 && mods.dailyMoodDelta === 0) {
    return { applied: true, affectedCount: 0, stressAddedTotal: 0 };
  }

  let affectedCount = 0;
  let stressAddedTotal = 0;
  for (const pawn of state.pawns) {
    if (pawn.faction !== 'colony' || pawn.dead || !isAtCamp(pawn)) continue;
    if (pawn.isYouth || (pawn.age ?? 25) < 18) continue;

    affectedCount += 1;
    if (mods.dailyStressDelta !== 0) {
      applyPawnStress(state, pawn, mods.dailyStressDelta, 'Double Watch Shifts edict');
      stressAddedTotal += mods.dailyStressDelta;
    }
    if (mods.dailyMoodDelta !== 0) {
      upsertEdictThought(
        pawn,
        'edict_double_watch',
        'Double Watch Shifts fatigue',
        mods.dailyMoodDelta,
        SECONDS_PER_DAY,
        state.gameTime
      );
      pawn.mood = clamp(pawn.mood + mods.dailyMoodDelta, 0, 100);
    }
  }

  return { applied: true, affectedCount, stressAddedTotal };
}

// ============================================================================
// Colony Cultural Traditions (Wave 19: Max 2 Adopted, Milestone-Unlocked)
// ============================================================================

interface CivicPoliticsPeek {
  festivalHistory?: Array<{ id?: string }>;
  enterprises?: Array<{ active?: boolean; kind?: string; venueType?: string }>;
  commitments?: Array<{ status?: string }>;
  apprenticeships?: Array<{ id?: string }>;
}

export function isValidColonyTraditionId(value: unknown): value is ColonyTraditionId {
  return (
    value === 'frontier_hospitality' ||
    value === 'iron_guild_oath' ||
    value === 'hearth_storytellers' ||
    value === 'vigilant_militia'
  );
}

function hasBuiltStructureType(state: GameState, targets: readonly string[]): boolean {
  if (!Array.isArray(state.tiles)) return false;
  for (let y = 0; y < state.tiles.length; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x++) {
      const st = row[x]?.structure?.type;
      if (st && targets.includes(st)) return true;
    }
  }
  return false;
}

function roundModifier(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Pure read-only accessor for active Colony Cultural Traditions.
 * Never allocates societyLegacy16 on pristine states; enforces unique valid IDs <= 2.
 */
export function getActiveColonyTraditions(state: GameState): ColonyTraditionId[] {
  const raw = (state as GameStateWithSocietyLegacy16).societyLegacy16;
  if (!raw || !Array.isArray(raw.colonyTraditions) || raw.colonyTraditions.length === 0) {
    return [];
  }
  const seen = new Set<ColonyTraditionId>();
  const valid: ColonyTraditionId[] = [];
  for (const id of raw.colonyTraditions) {
    if (isValidColonyTraditionId(id) && !seen.has(id)) {
      seen.add(id);
      valid.push(id);
      if (valid.length >= MAX_COLONY_TRADITIONS) break;
    }
  }
  return valid;
}

/**
 * Evaluates whether a Colony Cultural Tradition's milestone unlock condition is satisfied.
 * Pure read-only: never allocates or mutates state.
 */
export function checkColonyTraditionUnlock(
  state: GameState,
  id: ColonyTraditionId
): ColonyTraditionUnlockStatus {
  const active = getActiveColonyTraditions(state);
  const adopted = active.includes(id);
  const hasCapacity = active.length < MAX_COLONY_TRADITIONS;

  if (!isValidColonyTraditionId(id)) {
    return {
      id,
      unlocked: false,
      adopted: false,
      canAdopt: false,
      reason: 'Unknown tradition.',
    };
  }

  const society = (state as GameStateWithSocietyLegacy16).societyLegacy16;
  const civic = (state as GameState & { civicPolitics16?: CivicPoliticsPeek }).civicPolitics16;
  const livingColony = Array.isArray(state.pawns)
    ? state.pawns.filter((p) => p.faction === 'colony' && !p.dead)
    : [];

  let unlocked = false;
  let reason = COLONY_TRADITION_CATALOG[id].unlockRequirement;

  if (id === 'frontier_hospitality') {
    const hasFestival = Array.isArray(civic?.festivalHistory) && civic.festivalHistory.length > 0;
    const hasGathering = Array.isArray(society?.gatherings) && society.gatherings.length > 0;
    const hasEnterprise =
      Array.isArray(civic?.enterprises) &&
      civic.enterprises.some(
        (e) => e?.active && (e.kind === 'tavern' || e.venueType === 'tavern_bar' || e.venueType === 'hearth_cafe')
      );
    const hasVenue = hasBuiltStructureType(state, ['tavern_bar', 'hearth_cafe']);
    unlocked = hasFestival || hasGathering || hasEnterprise || hasVenue;
    reason = hasFestival
      ? 'Unlocked by hosting a colony festival.'
      : hasEnterprise || hasVenue
        ? 'Unlocked by establishing a Tavern or Hearth Cafe.'
        : hasGathering
          ? 'Unlocked by hosting a civic gathering.'
          : COLONY_TRADITION_CATALOG[id].unlockRequirement;
  } else if (id === 'iron_guild_oath') {
    const hasForge = hasBuiltStructureType(state, ['forge']);
    const hasForgedWeapon = Array.isArray(state.weaponOrders?.fits) && state.weaponOrders.fits.length >= 1;
    const hasWorkContract = Array.isArray(society?.workContracts) && society.workContracts.length > 0;
    const hasCompletedCommitment =
      Array.isArray(civic?.commitments) && civic.commitments.some((c) => c?.status === 'completed');
    const hasMasterwork = livingColony.some((p) => p.memories?.some((m) => m.kind === 'masterwork'));
    unlocked = hasForge || hasForgedWeapon || hasWorkContract || hasCompletedCommitment || hasMasterwork;
    reason = hasForge
      ? 'Unlocked by building a colony Forge.'
      : hasForgedWeapon
        ? 'Unlocked by forging fitted colony arms.'
        : hasWorkContract || hasCompletedCommitment
          ? 'Unlocked by completing guild work commitments.'
          : hasMasterwork
            ? 'Unlocked by crafting a colony masterwork.'
            : COLONY_TRADITION_CATALOG[id].unlockRequirement;
  } else if (id === 'hearth_storytellers') {
    const hasApprenticeship = Array.isArray(civic?.apprenticeships) && civic.apprenticeships.length > 0;
    const hasConversations = Array.isArray(society?.conversations) && society.conversations.length >= 2;
    const hasMentoredMemory = livingColony.some((p) =>
      p.memories?.some((m) => m.kind === 'mentored' || m.kind === 'wedding')
    );
    let hasCloseBond = false;
    if (state.relationships && livingColony.length >= 2) {
      const livingIds = new Set(livingColony.map((p) => p.id));
      outer: for (const [aId, map] of Object.entries(state.relationships)) {
        if (!livingIds.has(aId) || !map) continue;
        for (const [bId, edge] of Object.entries(map)) {
          if (!livingIds.has(bId) || aId === bId || !edge) continue;
          if (edge.opinion >= 35 || edge.status === 'spouse' || edge.status === 'lover') {
            hasCloseBond = true;
            break outer;
          }
        }
      }
    }
    unlocked = hasApprenticeship || hasConversations || hasMentoredMemory || hasCloseBond;
    reason = hasApprenticeship
      ? 'Unlocked by establishing a colony apprenticeship.'
      : hasConversations
        ? 'Unlocked through deep hearthside conversations.'
        : hasMentoredMemory || hasCloseBond
          ? 'Unlocked through lasting bonds and mentorship.'
          : COLONY_TRADITION_CATALOG[id].unlockRequirement;
  } else if (id === 'vigilant_militia') {
    const raidsSurvived = Math.max(0, Math.floor(state.raidsDefeated ?? 0));
    const raidersDefeated = Math.max(0, Math.floor(state.stats?.raidersDefeated ?? 0));
    const hasRaidMemory = livingColony.some((p) =>
      p.memories?.some((m) => m.kind === 'raid_survived' || m.kind === 'fought_together')
    );
    unlocked = raidsSurvived >= 1 || raidersDefeated >= 1 || hasRaidMemory;
    reason = unlocked
      ? 'Unlocked by defending the colony against raiders.'
      : COLONY_TRADITION_CATALOG[id].unlockRequirement;
  }

  return {
    id,
    unlocked: unlocked || adopted,
    adopted,
    canAdopt: unlocked && !adopted && hasCapacity,
    reason: adopted ? 'Adopted as an active colony tradition.' : reason,
  };
}

/** Pure read-only status list for all four Colony Cultural Traditions. */
export function getAllColonyTraditionStatuses(state: GameState): ColonyTraditionUnlockStatus[] {
  return COLONY_TRADITION_IDS.map((id) => checkColonyTraditionUnlock(state, id));
}

/**
 * Pure read-only combined upside and tradeoff modifiers for active Colony Cultural Traditions.
 * Never allocates societyLegacy16 on pristine states.
 */
export function getColonyTraditionModifiers(state: GameState): ColonyTraditionModifiers {
  const active = getActiveColonyTraditions(state);
  const has = (id: ColonyTraditionId): boolean => active.includes(id);

  let visitorAttractionMult = 1.0;
  let hearthMoodBonus = 0;
  let bondGainBonus = 0;
  let extraMealReservePerColonist = 0;
  let craftQualityBonus = 0;
  let craftSpeedMult = 1.0;
  let structureDurabilityBonus = 0;
  let tradePriceMult = 1.0;
  let mentoringSpeedMult = 1.0;
  let stressReliefBonus = 0;
  let workPaceMult = 1.0;
  let combatReadinessMult = 1.0;
  let raidSurpriseReduction = 0;
  let civicOrderBonus = 0;
  let dailyStressDelta = 0;

  if (has('frontier_hospitality')) {
    visitorAttractionMult *= 1.15;
    hearthMoodBonus += 4;
    bondGainBonus += 2;
    extraMealReservePerColonist += 1;
    workPaceMult *= 0.96;
  }
  if (has('iron_guild_oath')) {
    craftQualityBonus += 0.08;
    craftSpeedMult *= 0.92;
    structureDurabilityBonus += 0.06;
    tradePriceMult *= 1.05;
  }
  if (has('hearth_storytellers')) {
    mentoringSpeedMult *= 1.15;
    stressReliefBonus += 5;
    bondGainBonus += 3;
    workPaceMult *= 0.95;
  }
  if (has('vigilant_militia')) {
    combatReadinessMult *= 1.1;
    raidSurpriseReduction += 0.08;
    civicOrderBonus += 4;
    dailyStressDelta += 4;
    visitorAttractionMult *= 0.9;
  }

  return {
    activeTraditions: active,
    visitorAttractionMult: roundModifier(visitorAttractionMult),
    hearthMoodBonus,
    bondGainBonus,
    extraMealReservePerColonist,
    craftQualityBonus: roundModifier(craftQualityBonus),
    craftSpeedMult: roundModifier(craftSpeedMult),
    structureDurabilityBonus: roundModifier(structureDurabilityBonus),
    tradePriceMult: roundModifier(tradePriceMult),
    mentoringSpeedMult: roundModifier(mentoringSpeedMult),
    stressReliefBonus,
    workPaceMult: roundModifier(workPaceMult),
    combatReadinessMult: roundModifier(combatReadinessMult),
    raidSurpriseReduction: roundModifier(raidSurpriseReduction),
    civicOrderBonus,
    dailyStressDelta,
  };
}

/**
 * Adopts an unlocked Colony Cultural Tradition (strictly bounded to max 2 per colony).
 */
export function adoptColonyTradition(
  state: GameState,
  id: ColonyTraditionId
): AdoptColonyTraditionResult {
  if (!isValidColonyTraditionId(id)) {
    const mods = getColonyTraditionModifiers(state);
    return {
      ok: false,
      reason: 'invalid_tradition',
      detail: 'Unknown colony tradition.',
      traditionId: id,
      activeTraditions: mods.activeTraditions,
      modifiers: mods,
    };
  }

  const active = getActiveColonyTraditions(state);
  if (active.includes(id)) {
    const mods = getColonyTraditionModifiers(state);
    return {
      ok: false,
      reason: 'already_adopted',
      detail: `${COLONY_TRADITION_CATALOG[id].label} is already adopted by this colony.`,
      traditionId: id,
      activeTraditions: mods.activeTraditions,
      modifiers: mods,
    };
  }

  if (active.length >= MAX_COLONY_TRADITIONS) {
    const mods = getColonyTraditionModifiers(state);
    return {
      ok: false,
      reason: 'max_traditions_reached',
      detail: `Colonies may uphold at most ${MAX_COLONY_TRADITIONS} cultural traditions.`,
      traditionId: id,
      activeTraditions: mods.activeTraditions,
      modifiers: mods,
    };
  }

  const unlock = checkColonyTraditionUnlock(state, id);
  if (!unlock.unlocked) {
    const mods = getColonyTraditionModifiers(state);
    return {
      ok: false,
      reason: 'milestone_not_met',
      detail: unlock.reason,
      traditionId: id,
      activeTraditions: mods.activeTraditions,
      modifiers: mods,
    };
  }

  const store = getSocietyLegacy16State(state);
  const nextList = [...active, id].slice(0, MAX_COLONY_TRADITIONS);
  store.colonyTraditions = nextList;

  const def = COLONY_TRADITION_CATALOG[id];
  if (!store.localCulture.blendedTraditions.includes(def.label)) {
    store.localCulture.blendedTraditions.push(def.label);
    if (store.localCulture.blendedTraditions.length > 12) {
      store.localCulture.blendedTraditions.splice(0, store.localCulture.blendedTraditions.length - 12);
    }
  }
  store.localCulture.cohesionScore = clamp(store.localCulture.cohesionScore + 4, 0, 100);
  recordHistory(
    store,
    state.day,
    'tradition',
    `Adopted ${def.label} (${def.upside}; tradeoff: ${def.tradeoff}).`
  );

  const speaker = state.pawns.find((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  if (speaker) {
    announce(state, {
      actor: speaker,
      category: 'house',
      title: `Tradition Adopted: ${def.label}`,
      text: `${def.label} now shapes colony life: "${def.motto}" Benefit: ${def.upside}. Tradeoff: ${def.tradeoff}.`,
      plan: `tradition_adopt_${id}_${state.day}`,
    });
  }

  const mods = getColonyTraditionModifiers(state);
  return {
    ok: true,
    reason: `Adopted ${def.label}.`,
    detail: `${def.label} is now part of colony culture.`,
    traditionId: id,
    activeTraditions: mods.activeTraditions,
    modifiers: mods,
  };
}

// ============================================================================
// Compact Save / Reload Serialization (Corrupt-Payload Safe)
// ============================================================================

export function serializeSocietyLegacy16(state: GameState): string {
  return JSON.stringify(getSocietyLegacy16State(state));
}

export function deserializeSocietyLegacy16(raw: unknown): SocietyLegacy16State {
  const fresh = createSocietyLegacy16State();
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return fresh;
    }
  }
  if (!isPlainObject(parsed) || parsed.version !== 1) {
    return fresh;
  }

  fresh.serial = Math.max(0, Math.floor(safeNum(parsed.serial, 0, 0, Number.MAX_SAFE_INTEGER)));
  fresh.justiceReputation = safeNum(parsed.justiceReputation, 65, 0, 100);
  fresh.campSafetyScore = safeNum(parsed.campSafetyScore, 68, 0, 100);

  if (isPlainObject(parsed.localCulture)) {
    const lc = parsed.localCulture;
    const validDialects: DialectKind[] = [
      'frontier_cant',
      'river_tongue',
      'highland_brogue',
      'trade_pidgin',
      'blended_common',
    ];
    fresh.localCulture.dominantDialect = validDialects.includes(lc.dominantDialect as DialectKind)
      ? (lc.dominantDialect as DialectKind)
      : 'frontier_cant';
    fresh.localCulture.blendedTraditions = safeStrArr(lc.blendedTraditions, 32);
    fresh.localCulture.cohesionScore = safeNum(lc.cohesionScore, 55, 0, 100);
    fresh.localCulture.integrationEvents = Math.max(0, Math.floor(safeNum(lc.integrationEvents, 0, 0, 10000)));
    if (isPlainObject(lc.dialectFluency)) {
      for (const [k, v] of Object.entries(lc.dialectFluency)) {
        if (!BLOCKED_KEYS.has(k) && typeof v === 'number' && Number.isFinite(v)) {
          fresh.localCulture.dialectFluency[k] = clamp(v, 0, 100);
        }
      }
    }
  }

  if (isPlainObject(parsed.charter)) {
    const ch = parsed.charter;
    fresh.charter = {
      rightToHearing: typeof ch.rightToHearing === 'boolean' ? ch.rightToHearing : true,
      requireCorroboratingWitness:
        typeof ch.requireCorroboratingWitness === 'boolean' ? ch.requireCorroboratingWitness : true,
      maxProportionalPenalty:
        ch.maxProportionalPenalty === 'restitution_fine' ||
        ch.maxProportionalPenalty === 'community_service' ||
        ch.maxProportionalPenalty === 'detention' ||
        ch.maxProportionalPenalty === 'exile'
          ? ch.maxProportionalPenalty
          : 'detention',
      equalProtectionForNewcomers:
        typeof ch.equalProtectionForNewcomers === 'boolean' ? ch.equalProtectionForNewcomers : true,
    };
  }

  if (isPlainObject(parsed.households)) {
    for (const [k, v] of Object.entries(parsed.households)) {
      if (BLOCKED_KEYS.has(k) || !isPlainObject(v)) continue;
      const srv = isPlainObject(v.servicesReceived) ? v.servicesReceived : {};
      fresh.households[k] = {
        householdId: safeStr(v.householdId, k),
        name: safeStr(v.name, k),
        origin:
          v.origin === 'founders' ||
          v.origin === 'riverfolk' ||
          v.origin === 'highland_miners' ||
          v.origin === 'steppe_traders' ||
          v.origin === 'refugees'
            ? v.origin
            : 'founders',
        dialect:
          v.dialect === 'frontier_cant' ||
          v.dialect === 'river_tongue' ||
          v.dialect === 'highland_brogue' ||
          v.dialect === 'trade_pidgin' ||
          v.dialect === 'blended_common'
            ? v.dialect
            : 'frontier_cant',
        memberIds: safeStrArr(v.memberIds, 24),
        housingQuality: safeNum(v.housingQuality, 55, 0, 100),
        foodSecurity: safeNum(v.foodSecurity, 60, 0, 100),
        servicesReceived: {
          medical: safeNum(srv.medical, 0, 0, 100),
          shelter: safeNum(srv.shelter, 0, 0, 100),
          education: safeNum(srv.education, 0, 0, 100),
          security: safeNum(srv.security, 0, 0, 100),
          hearth: safeNum(srv.hearth, 0, 0, 100),
        },
        trustInLeadership: safeNum(v.trustInLeadership, 10, -100, 100),
        civicSupport: safeNum(v.civicSupport, 50, 0, 100),
        tension: safeNum(v.tension, 20, 0, 100),
        activeNeeds: safeStrArr(v.activeNeeds, 16),
        activeDemands: safeStrArr(v.activeDemands, 16),
        interminglingCount: Math.max(0, Math.floor(safeNum(v.interminglingCount, 0, 0, 10000))),
        lastEvaluatedDay: Math.max(1, Math.floor(safeNum(v.lastEvaluatedDay, 1, 1, 100000))),
      };
    }
  }

  if (isPlainObject(parsed.staplePrices)) {
    for (const key of Object.keys(DEFAULT_STAPLE_PRICES) as StapleGoodKind[]) {
      fresh.staplePrices[key] = Math.round(
        safeNum(parsed.staplePrices[key], DEFAULT_STAPLE_PRICES[key], 1, 500)
      );
    }
  }

  if (isPlainObject(parsed.communityValueDrift)) {
    for (const axis of VALUE_AXES) {
      fresh.communityValueDrift[axis] = safeNum(parsed.communityValueDrift[axis], 0, -100, 100);
    }
  }

  // Safely copy validated arrays and maps while rejecting prototype pollution or corrupt entries
  if (Array.isArray(parsed.lawCases)) {
    for (const item of parsed.lawCases) {
      if (isPlainObject(item) && typeof item.id === 'string' && typeof item.accusedId === 'string') {
        fresh.lawCases.push(item as unknown as LawCaseRecord);
      }
    }
  }
  if (isPlainObject(parsed.profiles)) {
    for (const [k, v] of Object.entries(parsed.profiles)) {
      if (!BLOCKED_KEYS.has(k) && isPlainObject(v) && isPlainObject(v.values)) {
        const vals = createZeroValueRecord();
        for (const axis of VALUE_AXES) vals[axis] = safeNum(v.values[axis], 0, -100, 100);
        fresh.profiles[k] = {
          pawnId: safeStr(v.pawnId, k),
          values: vals,
          interests: safeStrArr(v.interests, 8) as ColonistInterest[],
          strengths: safeStrArr(v.strengths, 12),
          flaws: safeStrArr(v.flaws, 12),
          loyaltyToLeader: safeNum(v.loyaltyToLeader, 25, -100, 100),
        };
      }
    }
  }
  if (Array.isArray(parsed.conversations)) {
    for (const item of parsed.conversations) {
      if (isPlainObject(item) && typeof item.id === 'string' && typeof item.speakerId === 'string') {
        fresh.conversations.push(item as unknown as ConversationRecord);
      }
    }
  }
  if (Array.isArray(parsed.unlockedIdeas)) {
    for (const item of parsed.unlockedIdeas) {
      if (isPlainObject(item) && typeof item.id === 'string' && typeof item.label === 'string') {
        fresh.unlockedIdeas.push(item as SocietyLegacy16State['unlockedIdeas'][number]);
      }
    }
  }
  if (Array.isArray(parsed.workContracts)) {
    for (const item of parsed.workContracts) {
      if (isPlainObject(item) && typeof item.id === 'string' && typeof item.workerId === 'string') {
        fresh.workContracts.push({
          id: item.id,
          workplaceType: safeStr(item.workplaceType, 'workshop'),
          workerId: item.workerId,
          wagePerCycle: Math.max(1, Math.round(safeNum(item.wagePerCycle, 5, 1, 10000))),
          cycleDays: Math.max(1, Math.round(safeNum(item.cycleDays, 3, 1, 60))),
          lastPaidDay: Math.max(1, Math.round(safeNum(item.lastPaidDay, 1, 1, 100000))),
          arrears: Math.max(0, Math.round(safeNum(item.arrears, 0, 0, 100000))),
          active: typeof item.active === 'boolean' ? item.active : true,
        });
      }
    }
  }
  if (isPlainObject(parsed.wageAccounts)) {
    for (const [k, v] of Object.entries(parsed.wageAccounts)) {
      if (!BLOCKED_KEYS.has(k) && isPlainObject(v)) {
        fresh.wageAccounts[k] = {
          pawnId: safeStr(v.pawnId, k),
          walletSilver: Math.max(0, Math.round(safeNum(v.walletSilver, 0, 0, 1000000))),
          lifetimeEarned: Math.max(0, Math.round(safeNum(v.lifetimeEarned, 0, 0, 1000000))),
          unpaidArrears: Math.max(0, Math.round(safeNum(v.unpaidArrears, 0, 0, 1000000))),
          preferredJob: safeStr(v.preferredJob, 'general_labor'),
          consumptionTier:
            v.consumptionTier === 'destitute' ||
            v.consumptionTier === 'subsistence' ||
            v.consumptionTier === 'modest' ||
            v.consumptionTier === 'comfortable'
              ? v.consumptionTier
              : 'destitute',
          civicSupportMod: safeNum(v.civicSupportMod, 0, -40, 25),
          patronageBudget: Math.max(0, Math.round(safeNum(v.patronageBudget, 0, 0, 100000))),
          staplesOwned: isPlainObject(v.staplesOwned)
            ? (v.staplesOwned as Partial<Record<StapleGoodKind, number>>)
            : {},
          lastPurchaseDay:
            typeof v.lastPurchaseDay === 'number' && Number.isFinite(v.lastPurchaseDay)
              ? v.lastPurchaseDay
              : undefined,
        };
      }
    }
  }
  if (Array.isArray(parsed.laborDisputes)) {
    for (const item of parsed.laborDisputes) {
      if (isPlainObject(item) && typeof item.id === 'string' && typeof item.spokespersonId === 'string') {
        fresh.laborDisputes.push(item as unknown as LaborDispute);
      }
    }
  }
  if (Array.isArray(parsed.gatherings)) {
    for (const item of parsed.gatherings) {
      if (isPlainObject(item) && typeof item.id === 'string' && typeof item.hostId === 'string') {
        fresh.gatherings.push(item as unknown as CivicGatheringRecord);
      }
    }
  }
  if (isPlainObject(parsed.successionHouses)) {
    for (const [k, v] of Object.entries(parsed.successionHouses)) {
      if (!BLOCKED_KEYS.has(k) && isPlainObject(v) && Array.isArray(v.heirs)) {
        fresh.successionHouses[k] = v as unknown as SuccessionHouse;
      }
    }
  }
  if (isPlainObject(parsed.complianceAxes)) {
    for (const [k, v] of Object.entries(parsed.complianceAxes)) {
      if (!BLOCKED_KEYS.has(k) && isPlainObject(v)) {
        fresh.complianceAxes[k] = {
          pawnId: safeStr(v.pawnId, k),
          voluntaryLoyalty: safeNum(v.voluntaryLoyalty, 55, 0, 100),
          coercedCompliance: safeNum(v.coercedCompliance, 10, 0, 100),
          lastReason: safeStr(v.lastReason, 'restored'),
        };
      }
    }
  }
  if (Array.isArray(parsed.secrets)) {
    for (const item of parsed.secrets) {
      if (isPlainObject(item) && typeof item.id === 'string' && Array.isArray(item.holderIds)) {
        fresh.secrets.push(item as unknown as ActorSecret);
      }
    }
  }
  if (Array.isArray(parsed.interHouseholdTies)) {
    for (const item of parsed.interHouseholdTies) {
      if (isPlainObject(item) && typeof item.id === 'string' && typeof item.houseAId === 'string') {
        fresh.interHouseholdTies.push(item as unknown as InterHouseholdTie);
      }
    }
  }
  if (Array.isArray(parsed.culturalNorms)) {
    for (const item of parsed.culturalNorms) {
      if (isPlainObject(item) && typeof item.id === 'string' && typeof item.axis === 'string') {
        fresh.culturalNorms.push(item as unknown as CulturalNormRule);
      }
    }
  }
  if (Array.isArray(parsed.triadDilemmas)) {
    for (const item of parsed.triadDilemmas) {
      if (isPlainObject(item) && typeof item.id === 'string' && Array.isArray(item.options)) {
        fresh.triadDilemmas.push(item as unknown as TriadDilemma);
      }
    }
  }
  if (isPlainObject(parsed.lifeMarks)) {
    for (const [k, v] of Object.entries(parsed.lifeMarks)) {
      if (!BLOCKED_KEYS.has(k) && isPlainObject(v) && Array.isArray(v.portraitMarks)) {
        fresh.lifeMarks[k] = v as unknown as LifeMarkProfile;
      }
    }
  }
  if (Array.isArray(parsed.colonyHistory)) {
    for (const item of parsed.colonyHistory) {
      if (isPlainObject(item) && typeof item.text === 'string') {
        fresh.colonyHistory.push({
          day: Math.max(1, Math.round(safeNum(item.day, 1, 1, 100000))),
          category: safeStr(item.category, 'general'),
          text: item.text,
        });
      }
    }
  }
  if (isPlainObject(parsed.leaderDecrees)) {
    for (const [k, v] of Object.entries(parsed.leaderDecrees)) {
      if (!BLOCKED_KEYS.has(k) && isPlainObject(v)) {
        fresh.leaderDecrees[k] = {
          leaderId: safeStr(v.leaderId, k),
          austerityPreached: !!v.austerityPreached,
          equalRationsPreached: !!v.equalRationsPreached,
          noOvertimePreached: !!v.noOvertimePreached,
          temperancePreached: !!v.temperancePreached,
          openJusticePreached: !!v.openJusticePreached,
        };
      }
    }
  }
  if (Array.isArray(parsed.leaderConductLog)) {
    for (const item of parsed.leaderConductLog) {
      if (isPlainObject(item) && typeof item.id === 'string' && typeof item.leaderId === 'string') {
        fresh.leaderConductLog.push(item as unknown as LeaderConductRecord);
      }
    }
  }
  if (isPlainObject(parsed.leaderHypocrisy)) {
    for (const [k, v] of Object.entries(parsed.leaderHypocrisy)) {
      if (!BLOCKED_KEYS.has(k) && typeof v === 'number' && Number.isFinite(v)) {
        fresh.leaderHypocrisy[k] = clamp(v, 0, 100);
      }
    }
  }
  if (isPlainObject(parsed.leaderPrestige)) {
    for (const [k, v] of Object.entries(parsed.leaderPrestige)) {
      if (!BLOCKED_KEYS.has(k) && typeof v === 'number' && Number.isFinite(v)) {
        fresh.leaderPrestige[k] = clamp(v, 0, 100);
      }
    }
  }
  if (Array.isArray(parsed.opinionClaims)) {
    for (const item of parsed.opinionClaims) {
      if (isPlainObject(item) && typeof item.id === 'string' && isPlainObject(item.holders)) {
        fresh.opinionClaims.push(item as unknown as OpinionClaim);
      }
    }
  }
  if (Array.isArray(parsed.behavioralCues)) {
    for (const item of parsed.behavioralCues) {
      if (isPlainObject(item) && typeof item.id === 'string' && typeof item.visibleActionText === 'string') {
        fresh.behavioralCues.push(item as unknown as ObservableBehavioralCue);
      }
    }
  }
  if (Array.isArray(parsed.secretHooks)) {
    fresh.secretHooks = [];
    for (const item of parsed.secretHooks) {
      if (
        isPlainObject(item) &&
        typeof item.id === 'string' &&
        typeof item.secretId === 'string' &&
        typeof item.holderId === 'string' &&
        typeof item.targetId === 'string'
      ) {
        const strength: HookStrength = item.strength === 'strong' ? 'strong' : 'weak';
        const maxUses = Math.round(safeNum(item.maxUses, strength === 'strong' ? 3 : 1, 1, 5));
        const usedCount = Math.round(safeNum(item.usedCount, 0, 0, maxUses));
        fresh.secretHooks.push({
          id: item.id,
          secretId: item.secretId,
          holderId: item.holderId,
          targetId: item.targetId,
          strength,
          formedDay: Math.max(1, Math.round(safeNum(item.formedDay, 1, 1, 100000))),
          usedCount,
          maxUses,
          active: Boolean(item.active) && usedCount < maxUses,
          reason: safeStr(item.reason, 'Secret leverage').slice(0, 140),
        });
        if (fresh.secretHooks.length >= 32) break;
      }
    }
  }
  if (Array.isArray(parsed.colonyEdicts)) {
    const seen = new Set<ColonyEdictId>();
    fresh.colonyEdicts = [];
    for (const item of parsed.colonyEdicts) {
      if (isPlainObject(item) && isValidColonyEdictId(item.id) && !seen.has(item.id)) {
        seen.add(item.id);
        fresh.colonyEdicts.push({
          id: item.id,
          enactedDay: Math.max(1, Math.round(safeNum(item.enactedDay, 1, 1, 100000))),
        });
        if (fresh.colonyEdicts.length >= MAX_ACTIVE_COLONY_EDICTS) break;
      }
    }
  }
  if (typeof parsed.lastEdictEffectDay === 'number' && Number.isFinite(parsed.lastEdictEffectDay)) {
    fresh.lastEdictEffectDay = Math.max(1, Math.round(safeNum(parsed.lastEdictEffectDay, 1, 1, 100000)));
  }
  if (Array.isArray(parsed.colonyTraditions)) {
    const seen = new Set<ColonyTraditionId>();
    const clean: ColonyTraditionId[] = [];
    for (const item of parsed.colonyTraditions) {
      if (isValidColonyTraditionId(item) && !seen.has(item)) {
        seen.add(item);
        clean.push(item);
        if (clean.length >= MAX_COLONY_TRADITIONS) break;
      }
    }
    if (clean.length > 0) {
      fresh.colonyTraditions = clean;
    }
  }

  return fresh;
}

export function restoreSocietyLegacy16(state: GameState, raw: unknown): SocietyLegacy16State {
  const restored = deserializeSocietyLegacy16(raw);
  (state as GameStateWithSocietyLegacy16).societyLegacy16 = restored;
  return restored;
}
