import { isAtCamp } from '../character/journey';
import { SECONDS_PER_DAY, WEAPONS } from '../constants';
import type {
  BodyPartSlot,
  FactionId,
  GameState,
  Pawn,
  ResourceType,
  RoleType,
  SkillKey,
  WeaponType,
} from '../types';

// ============================================================================
// v1.7.0 Tactical Defense, Combat, Siege & Medicine Systems
// Covers all 13 1.7.0 Tactical/Combat/Medical RFs:
// - RF-103: Three-tier crisis response separation (auto_low_cost / ask_me / manual_order)
// - RF-186: Directional raid-experience memory, safe patrol routes & exposure re-measurement
// - RF-220 & RF-308: Adaptive threat pressure controller, anti-spam & post-crisis pivot windows
// - RF-225: Physiological combat/work coupling (wounds, organs, pain, bleed, immunity, limbs)
// - RF-226: Distinct illness/infection etiology, contagion, chronic recurrence & targeted care
// - RF-227 & RF-272: Permanent scars/impairments, adaptive profession pivot & prosthetic surgery queue
// - RF-235: Directional tactical engagement resolver (angle, range, melee, skill, zoned armor, cover)
// - RF-236: Non-omniscient adaptive enemy tactics & actionable counter-intel cues
// - RF-259: Squad command, patrol roster, equipment readiness, morale & retreat/surrender aftermath
// - RF-270: Elevation, siege approach paths, counter-tactics & radio/messenger allied aid
// - RF-274: Regional outposts altering faction demands & small-detachment survival-first reversion
// ============================================================================

export type CardinalFlank = 'N' | 'S' | 'E' | 'W';
export type CrisisTier = 'auto_low_cost' | 'ask_me' | 'manual_order';
export type CrisisStatus = 'active' | 'resolved' | 'expired_fallback' | 'cancelled';
export type RaidArchetype =
  | 'skirmish'
  | 'flank_assault'
  | 'sapper_breach'
  | 'siege_shelling'
  | 'wildlife_pack'
  | 'tribunal_probe';

export type OrganTraumaKind =
  | 'none'
  | 'concussion'
  | 'lung_puncture'
  | 'arterial_bleed'
  | 'fracture'
  | 'muscle_tear';

export type IllnessEtiology =
  | 'wound_infection'
  | 'food_poisoning'
  | 'chronic_recurring'
  | 'exhaustion_deficit'
  | 'communicable_contagion';

export type MedicalTreatmentKind =
  | 'antiseptic_debridement'
  | 'hydration_charcoal_rest'
  | 'maintenance_regimen'
  | 'scheduled_sleep_recovery'
  | 'quarantine_antiviral'
  | 'tourniquet'
  | 'splint'
  | 'chest_seal'
  | 'analgesic';

export type ProstheticKind =
  | 'peg_leg'
  | 'mechanical_hand'
  | 'bionic_arm'
  | 'bionic_leg'
  | 'ocular_implant'
  | 'nerve_reconstruct';

export type ArmorMaterial = 'none' | 'cloth' | 'leather' | 'miner_rig' | 'steel_plate' | 'composite';
export type AttackAngle = 'front' | 'flank' | 'rear';
export type FortificationProfile =
  | 'open_lane'
  | 'sandbag_line'
  | 'killbox_choke'
  | 'stone_wall_ring'
  | 'turret_nest';

export type EnemyTacticPlan =
  | 'frontal_probe'
  | 'flank_switch'
  | 'sapper_breach'
  | 'smoke_suppress'
  | 'siege_standoff';

export type SquadDecision = 'hold' | 'advance' | 'fighting_retreat' | 'surrender';
export type SiegeCounterTactic =
  | 'counter_battery'
  | 'high_ground_overwatch'
  | 'sally_flank_raid'
  | 'fortified_shelter_endure';

export type AidChannel = 'radio' | 'messenger';

// ============================================================================
// RF-103: Three-Tier Crisis Response Separation
// ============================================================================

export type CrisisCostMap = Partial<Record<'medicine' | 'silver' | 'steel' | 'wood' | 'pawnHours', number>>;

export interface CrisisAskOption {
  id: string;
  label: string;
  tierEffect: 'defend' | 'evacuate' | 'negotiate' | 'fortify';
  projectedCost: CrisisCostMap;
  riskSummary: string;
  requiresPawnCount?: number;
}

export interface CrisisIncident {
  id: string;
  title: string;
  threatKind: RaidArchetype;
  flank: CardinalFlank;
  tier: CrisisTier;
  status: CrisisStatus;
  createdAt: number;
  deadlineAt: number;
  resolvedAt?: number;
  budgetCap: CrisisCostMap;
  reservedCost: CrisisCostMap;
  spentCost: CrisisCostMap;
  refundedCost?: CrisisCostMap;
  lockedPawnIds: string[];
  autoOverrideAllowed: boolean;
  askOptions?: CrisisAskOption[];
  selectedOptionId?: string;
  fallbackOptionId?: string;
  outcomeSummary?: string;
}

export const AUTO_LOW_COST_LIMITS: Readonly<Required<CrisisCostMap>> = {
  medicine: 2,
  silver: 40,
  steel: 25,
  wood: 35,
  pawnHours: 6,
};

// ============================================================================
// RF-186: Directional Raid-Experience Memory
// ============================================================================

export interface FlankEncounterRecord {
  id: string;
  day: number;
  time: number;
  flank: CardinalFlank;
  witnessId: string;
  enemyWeapon: WeaponType;
  breachX: number;
  breachY: number;
  casualtiesOnFlank: number;
  defenderExposureBefore: number; // 0..100 (higher = more exposed)
  evacuationSecBefore: number;
}

export interface FlankDefenseMemory {
  flank: CardinalFlank;
  encounters: number;
  lastAttackDay: number;
  dominantEnemyWeapon: WeaponType;
  watchpostCoverBonus: number; // 0..0.85
  safePatrolRouteActive: boolean;
  evacuationLaneCleared: boolean;
  baselineExposure: number; // 0..100
  currentExposure: number; // 0..100
  baselineEvacSec: number;
  currentEvacSec: number;
  history: FlankEncounterRecord[];
}

// ============================================================================
// RF-220 & RF-308: Adaptive Threat Pressure Controller
// ============================================================================

export interface ColonyPressureSnapshot {
  defenseCapacity: number; // 0..100
  assetWealth: number; // raw asset score
  recentCasualtyBurden: number; // 0..100
  recoveryRatio: number; // 0..1 (1 = fully recovered)
  threatPressure: number; // 10..100
  raidBudgetPoints: number;
  pressureTrend: 'easing' | 'steady' | 'escalating';
  inRecoveryWindow: boolean;
  planPivotAllowed: boolean;
  recommendedPivotOptions: string[];
  suppressedArchetypes: RaidArchetype[];
  selectedArchetype: RaidArchetype;
}

export interface ThreatDirectorState {
  currentPressure: number; // 10..100
  lastPressure: number;
  lastRaidDay: number;
  lastSetbackDay: number;
  recoveryWindowUntilDay: number;
  recentCasualties: number;
  recentLossesValue: number;
  recentArchetypes: RaidArchetype[];
  activePivotPlans: string[];
  history: Array<{
    day: number;
    archetype: RaidArchetype;
    pressure: number;
    raidBudget: number;
    casualtiesAfter: number;
  }>;
}

// ============================================================================
// RF-225: Physiological Combat & Work Coupling
// ============================================================================

export interface LimbPhysiology {
  slot: BodyPartSlot;
  integrity: number; // 0..100
  bleedingRate: number; // 0..20
  pain: number; // 0..100
  organTrauma: OrganTraumaKind;
  treated: boolean;
}

export interface PawnPhysiologyRecord {
  pawnId: string;
  bloodLoss: number; // 0..100 (100 = fatal)
  painLevel: number; // 0..100 (>=80 = pain shock)
  feverImmunityLoad: number; // 0..100
  limbs: Record<BodyPartSlot, LimbPhysiology>;
  lastEvaluatedAt: number;
}

export interface PhysiologyImpact {
  pawnId: string;
  handFunction: number; // 0..1
  legFunction: number; // 0..1
  headClarity: number; // 0..1
  totalPain: number; // 0..100
  painShock: boolean;
  bloodLoss: number; // 0..100
  bloodLossSeverity: 'none' | 'mild' | 'moderate' | 'severe' | 'critical';
  bleedingPerSec: number;
  routeSpeedMult: number; // 0.15..1.15
  shootingAccuracyMult: number; // 0.15..1.15
  meleeEfficiencyMult: number; // 0.15..1.15
  workEfficiencyMult: number; // 0.15..1.15
  recommendedTreatment: MedicalTreatmentKind;
  summary: string;
}

// ============================================================================
// RF-226: Distinct Illness & Infection Etiology
// ============================================================================

export interface ClinicalCondition {
  id: string;
  pawnId: string;
  name: string;
  etiology: IllnessEtiology;
  causeDetail: string;
  originPart?: BodyPartSlot;
  severity: number; // 0..100
  immunity: number; // 0..100
  contagious: boolean;
  transmissionRisk: number; // 0..1
  chronic: boolean;
  flareCount: number;
  dormant: boolean;
  startedDay: number;
  lastFlareDay: number;
  lastTreatedDay?: number;
  lastTreatmentKind?: MedicalTreatmentKind;
  treatmentMatch: 'unassigned' | 'targeted' | 'mismatched';
  recoveryChance: number; // 0..1
  resolved: boolean;
  recurrenceHistory: Array<{ day: number; year: number; trigger: string; peakSeverity: number }>;
}

// ============================================================================
// RF-227 & RF-272: Permanent Injuries/Scars, Prosthetics & Adaptive Roles
// ============================================================================

export interface PermanentImpairment {
  id: string;
  pawnId: string;
  slot: BodyPartSlot;
  label: string;
  severity: number; // 0.1..0.9 permanent loss fraction
  acquiredDay: number;
  cause: string;
  impairedRoles: RoleType[];
  combatPenalty: number; // 0..0.75
  restoredByProsthetic?: ProstheticKind;
}

export interface ProstheticSpec {
  kind: ProstheticKind;
  label: string;
  validSlots: readonly BodyPartSlot[];
  steelCost: number;
  silverCost: number;
  medicineCost: number;
  minDoctorSkill: number;
  baseRisk: number; // 0..0.5
  rehabDays: number;
  restoredEfficiency: number; // 0.75..1.25
  unlockedRoles: readonly RoleType[];
}

export interface SurgicalQueueItem {
  id: string;
  pawnId: string;
  impairmentId: string;
  slot: BodyPartSlot;
  prosthetic: ProstheticKind;
  surgeonId: string;
  queuedDay: number;
  status: 'queued' | 'in_rehab' | 'completed' | 'failed_complication' | 'cancelled';
  costPaid: { steel: number; silver: number; medicine: number };
  computedRisk: number;
  rehabDaysTotal: number;
  rehabDaysRemaining: number;
  scheduleNote: string;
  outcomeNote?: string;
}

export interface AdaptiveProfessionPlan {
  pawnId: string;
  impairmentSummary: string;
  restrictedRoles: RoleType[];
  recommendedRoles: RoleType[];
  prioritiesAfterPivot: Partial<Record<RoleType, 0 | 1 | 2 | 3 | 4>>;
  rationale: string;
}

// ============================================================================
// RF-235: Directional Tactical Engagement Resolver
// ============================================================================

export interface ArmorZoneSpec {
  material: ArmorMaterial;
  rating: number; // 0..100
  weightKg: number;
}

export interface ArmorLoadout {
  head: ArmorZoneSpec;
  torso: ArmorZoneSpec;
  arms: ArmorZoneSpec;
  legs: ArmorZoneSpec;
}

export interface EngagementInput {
  attackerId: string;
  defenderId: string;
  weapon: WeaponType;
  distance: number;
  attackAngle: AttackAngle;
  attackerSkill: number; // 0..20
  defenderCoverRating: number; // 0..0.85
  coverFacesAngle: AttackAngle; // direction cover protects against
  defenderArmor: ArmorLoadout;
  attackerEncumbranceKg?: number;
  defenderEncumbranceKg?: number;
  elevationDelta?: number; // attacker elevation minus defender elevation (meters)
  attackerPhysiology?: PhysiologyImpact;
  defenderPhysiology?: PhysiologyImpact;
  hitRoll?: number; // deterministic 0..1
  zoneRoll?: number; // deterministic 0..1
}

export interface EngagementResolution {
  inRange: boolean;
  isMelee: boolean;
  attackAngle: AttackAngle;
  effectiveCover: number;
  hitChance: number;
  didHit: boolean;
  hitZone: BodyPartSlot;
  armorMaterial: ArmorMaterial;
  armorRating: number;
  penetrationRatio: number;
  rawDamage: number;
  armorMitigated: number;
  finalDamage: number;
  bleedingAdded: number;
  attackerEncumbrancePenalty: number;
  defenderDodgePenalty: number;
  elevationAccuracyBonus: number;
  summary: string;
}

// ============================================================================
// RF-236: Adaptive Enemy Tactics (Non-Omniscient)
// ============================================================================

export interface ObservedFlankIntel {
  flank: CardinalFlank;
  observedProfile: FortificationProfile;
  observedTurrets: number;
  observedCoverScore: number; // 0..1
  lastScoutedDay: number;
  casualtiesSufferedHere: number;
  timesAttacked: number;
}

export interface EnemyFactionTacticalMemory {
  factionId: FactionId;
  observedFlanks: Partial<Record<CardinalFlank, ObservedFlankIntel>>;
  lastPlanUsed?: EnemyTacticPlan;
  lastTargetFlank?: CardinalFlank;
  consecutiveSameFortHits: number;
}

export interface ActionableIntelCue {
  id: string;
  day: number;
  factionId: FactionId;
  observedFlank: CardinalFlank;
  predictedCounterFlank: CardinalFlank;
  predictedPlan: EnemyTacticPlan;
  cueText: string;
  recommendedAction: string;
}

// ============================================================================
// RF-259: Squad Command, Patrol, Morale & Retreat/Surrender Aftermath
// ============================================================================

export interface TacticalSquad {
  id: string;
  name: string;
  commanderId: string;
  deputyId?: string;
  memberIds: string[];
  patrolFlank: CardinalFlank;
  patrolShift: 'day' | 'night' | 'rotating';
  readinessScore: number; // 0..100
  morale: number; // 0..100
  routeSecurity: number; // 0..100
  engaged: boolean;
  lastDecision: SquadDecision;
  captivesCount: number;
  aftermathHistory: Array<{
    day: number;
    decision: SquadDecision;
    recoverySilverCost: number;
    recoveryMedicineCost: number;
    routeSecurityDelta: number;
    moraleDelta: number;
    summary: string;
  }>;
}

// ============================================================================
// RF-270: Elevation, Siege Approach Paths & Allied Aid Requests
// ============================================================================

export interface SiegeApproachPath {
  id: string;
  flank: CardinalFlank;
  attackerFactionId: FactionId;
  attackerElevationM: number;
  defenderElevationM: number;
  approachDistance: number;
  siegeArtilleryCount: number;
  active: boolean;
  pressureLevel: number; // 0..100
  selectedCounterTactic?: SiegeCounterTactic;
  counterEffectiveness?: number; // 0..100
}

export interface AlliedAidRequest {
  id: string;
  allyFactionId: FactionId;
  channel: AidChannel;
  requestedDay: number;
  etaDays: number;
  arrivesOnDay: number;
  status: 'en_route' | 'arrived' | 'intercepted' | 'denied';
  promisedReinforcements: number;
  favorDebtIncurred: number;
  messengerId?: string;
  routeRisk: number; // 0..1
  summary: string;
}

// ============================================================================
// RF-274: Regional Outposts & Small-Detachment Survival Reversion
// ============================================================================

export interface RegionalOutpost {
  id: string;
  name: string;
  regionId: string;
  controllingFactionHint?: FactionId;
  garrisonIds: string[];
  fortificationScore: number; // 0..100
  supplyDays: number;
  establishedDay: number;
  posture: 'garrison_alert' | 'survival_first';
  lastPriorityRevertDay?: number;
  demandRecords: Array<{
    day: number;
    factionId: FactionId;
    demandType: 'tribute' | 'withdrawal_ultimatum' | 'trade_tariff' | 'allied_discount';
    silverAmount: number;
    reason: string;
  }>;
}

// ============================================================================
// Root Module State & GameState Attachment
// ============================================================================

export interface TacticalMedicine17State {
  version: 1;
  nextSeq: number;
  crises: CrisisIncident[];
  flankMemory: Record<CardinalFlank, FlankDefenseMemory>;
  threatDirector: ThreatDirectorState;
  physiology: Record<string, PawnPhysiologyRecord>;
  conditions: ClinicalCondition[];
  impairments: PermanentImpairment[];
  surgicalQueue: SurgicalQueueItem[];
  enemyMemory: Record<string, EnemyFactionTacticalMemory>;
  intelCues: ActionableIntelCue[];
  squads: TacticalSquad[];
  siegePaths: SiegeApproachPath[];
  aidRequests: AlliedAidRequest[];
  outposts: RegionalOutpost[];
}

export interface GameStateWithTacticalMedicine17 extends GameState {
  tacticalMedicine17?: TacticalMedicine17State;
}

// ============================================================================
// Constants & Catalogs
// ============================================================================

export const FLANKS: readonly CardinalFlank[] = ['N', 'S', 'E', 'W'] as const;
export const BODY_SLOTS: readonly BodyPartSlot[] = [
  'head',
  'torso',
  'left_arm',
  'right_arm',
  'left_leg',
  'right_leg',
] as const;

export const RAID_ARCHETYPES: readonly RaidArchetype[] = [
  'skirmish',
  'flank_assault',
  'sapper_breach',
  'siege_shelling',
  'wildlife_pack',
  'tribunal_probe',
] as const;

export const PROSTHETIC_CATALOG: Record<ProstheticKind, ProstheticSpec> = {
  peg_leg: {
    kind: 'peg_leg',
    label: 'Reinforced Peg Leg',
    validSlots: ['left_leg', 'right_leg'],
    steelCost: 12,
    silverCost: 30,
    medicineCost: 2,
    minDoctorSkill: 4,
    baseRisk: 0.14,
    rehabDays: 2,
    restoredEfficiency: 0.78,
    unlockedRoles: ['hauler', 'grower'],
  },
  mechanical_hand: {
    kind: 'mechanical_hand',
    label: 'Articulated Mechanical Hand',
    validSlots: ['left_arm', 'right_arm'],
    steelCost: 25,
    silverCost: 75,
    medicineCost: 3,
    minDoctorSkill: 6,
    baseRisk: 0.16,
    rehabDays: 3,
    restoredEfficiency: 0.9,
    unlockedRoles: ['builder', 'cook', 'miner'],
  },
  bionic_arm: {
    kind: 'bionic_arm',
    label: 'Precision Bionic Arm',
    validSlots: ['left_arm', 'right_arm'],
    steelCost: 45,
    silverCost: 180,
    medicineCost: 4,
    minDoctorSkill: 8,
    baseRisk: 0.18,
    rehabDays: 4,
    restoredEfficiency: 1.18,
    unlockedRoles: ['builder', 'doctor', 'cook', 'miner'],
  },
  bionic_leg: {
    kind: 'bionic_leg',
    label: 'Hydraulic Bionic Leg',
    validSlots: ['left_leg', 'right_leg'],
    steelCost: 45,
    silverCost: 170,
    medicineCost: 4,
    minDoctorSkill: 8,
    baseRisk: 0.18,
    rehabDays: 4,
    restoredEfficiency: 1.2,
    unlockedRoles: ['hauler', 'miner', 'grower', 'builder'],
  },
  ocular_implant: {
    kind: 'ocular_implant',
    label: 'Optical Targeting Implant',
    validSlots: ['head'],
    steelCost: 30,
    silverCost: 160,
    medicineCost: 4,
    minDoctorSkill: 9,
    baseRisk: 0.22,
    rehabDays: 3,
    restoredEfficiency: 1.15,
    unlockedRoles: ['researcher', 'doctor'],
  },
  nerve_reconstruct: {
    kind: 'nerve_reconstruct',
    label: 'Spinal & Torso Nerve Graft',
    validSlots: ['torso'],
    steelCost: 20,
    silverCost: 190,
    medicineCost: 5,
    minDoctorSkill: 9,
    baseRisk: 0.25,
    rehabDays: 5,
    restoredEfficiency: 1.05,
    unlockedRoles: ['builder', 'miner', 'hauler', 'doctor'],
  },
};

export const ARMOR_MATERIAL_RESISTANCE: Record<ArmorMaterial, { sharpResist: number; bluntResist: number; defaultWeightKg: number }> = {
  none: { sharpResist: 0, bluntResist: 0, defaultWeightKg: 0 },
  cloth: { sharpResist: 8, bluntResist: 5, defaultWeightKg: 1.0 },
  leather: { sharpResist: 22, bluntResist: 15, defaultWeightKg: 2.5 },
  miner_rig: { sharpResist: 38, bluntResist: 48, defaultWeightKg: 8.0 },
  steel_plate: { sharpResist: 68, bluntResist: 52, defaultWeightKg: 13.5 },
  composite: { sharpResist: 76, bluntResist: 64, defaultWeightKg: 7.5 },
};

const WEAPON_ARMOR_PENETRATION: Record<WeaponType, { ap: number; blunt: boolean }> = {
  fists: { ap: 5, blunt: true },
  club: { ap: 12, blunt: true },
  knife: { ap: 18, blunt: false },
  bow: { ap: 22, blunt: false },
  pistol: { ap: 25, blunt: false },
  smg: { ap: 24, blunt: false },
  rifle: { ap: 46, blunt: false },
  charge_rifle: { ap: 68, blunt: false },
};

const TARGETED_TREATMENT_FOR_ETIOLOGY: Record<IllnessEtiology, MedicalTreatmentKind> = {
  wound_infection: 'antiseptic_debridement',
  food_poisoning: 'hydration_charcoal_rest',
  chronic_recurring: 'maintenance_regimen',
  exhaustion_deficit: 'scheduled_sleep_recovery',
  communicable_contagion: 'quarantine_antiviral',
};

// ============================================================================
// Helpers & State Access
// ============================================================================

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function nonNegInt(n: unknown): number {
  const num = Number(n);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.floor(num);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function nextId(store: TacticalMedicine17State, prefix: string): string {
  store.nextSeq += 1;
  return `${prefix}_${store.nextSeq}`;
}

function defaultFlankMemory(flank: CardinalFlank): FlankDefenseMemory {
  return {
    flank,
    encounters: 0,
    lastAttackDay: 0,
    dominantEnemyWeapon: 'pistol',
    watchpostCoverBonus: 0,
    safePatrolRouteActive: false,
    evacuationLaneCleared: false,
    baselineExposure: 72,
    currentExposure: 72,
    baselineEvacSec: 18,
    currentEvacSec: 18,
    history: [],
  };
}

export function createEmptyTacticalMedicine17State(): TacticalMedicine17State {
  return {
    version: 1,
    nextSeq: 0,
    crises: [],
    flankMemory: {
      N: defaultFlankMemory('N'),
      S: defaultFlankMemory('S'),
      E: defaultFlankMemory('E'),
      W: defaultFlankMemory('W'),
    },
    threatDirector: {
      currentPressure: 32,
      lastPressure: 32,
      lastRaidDay: 0,
      lastSetbackDay: 0,
      recoveryWindowUntilDay: 0,
      recentCasualties: 0,
      recentLossesValue: 0,
      recentArchetypes: [],
      activePivotPlans: [],
      history: [],
    },
    physiology: {},
    conditions: [],
    impairments: [],
    surgicalQueue: [],
    enemyMemory: {},
    intelCues: [],
    squads: [],
    siegePaths: [],
    aidRequests: [],
    outposts: [],
  };
}

export function getTacticalMedicine17State(state: GameState): TacticalMedicine17State {
  const holder = state as GameStateWithTacticalMedicine17;
  if (!holder.tacticalMedicine17 || holder.tacticalMedicine17.version !== 1) {
    holder.tacticalMedicine17 = createEmptyTacticalMedicine17State();
  }
  return holder.tacticalMedicine17;
}

function findLivingColonist(state: GameState, pawnId: string): Pawn | undefined {
  return state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead);
}

function isEligibleAdultFighter(state: GameState, p: Pawn | undefined): p is Pawn {
  return Boolean(
    p &&
      p.faction === 'colony' &&
      !p.dead &&
      !p.downed &&
      !p.isYouth &&
      (p.age ?? 25) >= 18 &&
      isAtCamp(p)
  );
}

function hasSufficientResources(state: GameState, cost: CrisisCostMap): boolean {
  if ((cost.medicine ?? 0) > state.resources.medicine) return false;
  if ((cost.silver ?? 0) > state.resources.silver) return false;
  if ((cost.steel ?? 0) > state.resources.steel) return false;
  if ((cost.wood ?? 0) > state.resources.wood) return false;
  return true;
}

function deductResources(state: GameState, cost: CrisisCostMap): void {
  if (cost.medicine) state.resources.medicine = Math.max(0, state.resources.medicine - cost.medicine);
  if (cost.silver) state.resources.silver = Math.max(0, state.resources.silver - cost.silver);
  if (cost.steel) state.resources.steel = Math.max(0, state.resources.steel - cost.steel);
  if (cost.wood) state.resources.wood = Math.max(0, state.resources.wood - cost.wood);
}

function refundResources(state: GameState, cost: CrisisCostMap): void {
  if (cost.medicine) state.resources.medicine += cost.medicine;
  if (cost.silver) state.resources.silver += cost.silver;
  if (cost.steel) state.resources.steel += cost.steel;
  if (cost.wood) state.resources.wood += cost.wood;
}

// ============================================================================
// RF-103: Three-Tier Crisis Response Separation
// ============================================================================

export interface OpenCrisisInput {
  title: string;
  threatKind: RaidArchetype;
  flank: CardinalFlank;
  tier: CrisisTier;
  deadlineSec: number;
  budgetCap: CrisisCostMap;
  pawnIds?: string[];
  askOptions?: CrisisAskOption[];
  fallbackOptionId?: string;
}

export function openCrisisResponse(
  state: GameState,
  input: OpenCrisisInput
): { ok: boolean; reason?: string; incident?: CrisisIncident } {
  const store = getTacticalMedicine17State(state);
  if (input.deadlineSec <= 0 || !Number.isFinite(input.deadlineSec)) {
    return { ok: false, reason: 'Deadline must be a positive duration.' };
  }

  const pawnIds = Array.from(new Set(input.pawnIds ?? []));
  for (const pid of pawnIds) {
    const pawn = findLivingColonist(state, pid);
    if (!pawn) return { ok: false, reason: `Colonist ${pid} is unavailable.` };
  }

  // Authority boundary: auto_low_cost cannot hijack pawns locked by an active manual_order
  if (input.tier === 'auto_low_cost') {
    const manualLocks = new Set(
      store.crises
        .filter((c) => c.status === 'active' && c.tier === 'manual_order')
        .flatMap((c) => c.lockedPawnIds)
    );
    const conflict = pawnIds.find((id) => manualLocks.has(id));
    if (conflict) {
      return {
        ok: false,
        reason: `Authority boundary violated: pawn ${conflict} is locked under an explicit manual order.`,
      };
    }

    // Strict low-cost bounds check
    const keys: Array<keyof CrisisCostMap> = ['medicine', 'silver', 'steel', 'wood', 'pawnHours'];
    for (const k of keys) {
      if ((input.budgetCap[k] ?? 0) > AUTO_LOW_COST_LIMITS[k]) {
        return {
          ok: false,
          reason: `Auto defense cost cap exceeded for ${k} (${input.budgetCap[k]} > ${AUTO_LOW_COST_LIMITS[k]}). Escalate to ask_me or manual_order.`,
        };
      }
    }
    if (!hasSufficientResources(state, input.budgetCap)) {
      return { ok: false, reason: 'Insufficient colony stock for auto low-cost reserve.' };
    }
    deductResources(state, input.budgetCap);
  } else if (input.tier === 'ask_me') {
    if (!input.askOptions || input.askOptions.length < 2) {
      return { ok: false, reason: 'Ask-Me prompt requires at least two player options.' };
    }
    if (input.fallbackOptionId && !input.askOptions.some((o) => o.id === input.fallbackOptionId)) {
      return { ok: false, reason: 'Fallback option ID must match one of the Ask-Me options.' };
    }
    // Ask-Me NEVER spends resources before player approval or deadline fallback
  } else if (input.tier === 'manual_order') {
    if (!hasSufficientResources(state, input.budgetCap)) {
      return { ok: false, reason: 'Insufficient colony stock for manual order budget.' };
    }
    // Manual order overrides any active auto_low_cost locks on the same pawns cleanly
    for (const activeAuto of store.crises) {
      if (activeAuto.status === 'active' && activeAuto.tier === 'auto_low_cost') {
        activeAuto.lockedPawnIds = activeAuto.lockedPawnIds.filter((id) => !pawnIds.includes(id));
      }
    }
    deductResources(state, input.budgetCap);
  }

  const incident: CrisisIncident = {
    id: nextId(store, 'crisis'),
    title: input.title,
    threatKind: input.threatKind,
    flank: input.flank,
    tier: input.tier,
    status: 'active',
    createdAt: state.gameTime,
    deadlineAt: state.gameTime + input.deadlineSec,
    budgetCap: { ...input.budgetCap },
    reservedCost: input.tier === 'ask_me' ? {} : { ...input.budgetCap },
    spentCost: {},
    lockedPawnIds: pawnIds,
    autoOverrideAllowed: input.tier === 'auto_low_cost',
    askOptions: input.askOptions ? input.askOptions.map((o) => ({ ...o, projectedCost: { ...o.projectedCost } })) : undefined,
    fallbackOptionId: input.fallbackOptionId,
  };

  store.crises.push(incident);
  return { ok: true, incident };
}

export function resolveAskMeDecision(
  state: GameState,
  incidentId: string,
  optionId: string
): { ok: boolean; reason?: string; incident?: CrisisIncident } {
  const store = getTacticalMedicine17State(state);
  const incident = store.crises.find((c) => c.id === incidentId);
  if (!incident) return { ok: false, reason: 'Crisis incident not found.' };
  if (incident.tier !== 'ask_me') return { ok: false, reason: 'Incident is not an Ask-Me prompt.' };
  if (incident.status !== 'active') return { ok: false, reason: 'Crisis incident is already closed.' };
  if (state.gameTime > incident.deadlineAt) {
    return { ok: false, reason: 'Ask-Me decision deadline has expired.' };
  }

  const opt = incident.askOptions?.find((o) => o.id === optionId);
  if (!opt) return { ok: false, reason: 'Unknown Ask-Me option.' };
  if (!hasSufficientResources(state, opt.projectedCost)) {
    return { ok: false, reason: 'Insufficient colony resources for chosen Ask-Me option.' };
  }
  const availablePawns = state.pawns.filter((p) => isEligibleAdultFighter(state, p)).length;
  if ((opt.requiresPawnCount ?? 0) > availablePawns) {
    return { ok: false, reason: 'Not enough capable defenders available for this option.' };
  }

  deductResources(state, opt.projectedCost);
  incident.reservedCost = { ...opt.projectedCost };
  incident.selectedOptionId = opt.id;
  incident.outcomeSummary = `Player selected "${opt.label}" (${opt.tierEffect}).`;
  return { ok: true, incident };
}

export function tickCrisisDeadlines(state: GameState): CrisisIncident[] {
  const store = getTacticalMedicine17State(state);
  const expired: CrisisIncident[] = [];
  for (const incident of store.crises) {
    if (incident.status !== 'active') continue;
    if (state.gameTime <= incident.deadlineAt) continue;

    if (incident.tier === 'ask_me' && !incident.selectedOptionId) {
      const fallback =
        incident.askOptions?.find((o) => o.id === incident.fallbackOptionId) ??
        incident.askOptions?.slice().sort((a, b) => {
          const ca = (a.projectedCost.medicine ?? 0) * 10 + (a.projectedCost.silver ?? 0) + (a.projectedCost.steel ?? 0);
          const cb = (b.projectedCost.medicine ?? 0) * 10 + (b.projectedCost.silver ?? 0) + (b.projectedCost.steel ?? 0);
          return ca - cb;
        })[0];

      if (fallback && hasSufficientResources(state, fallback.projectedCost)) {
        deductResources(state, fallback.projectedCost);
        incident.reservedCost = { ...fallback.projectedCost };
        incident.spentCost = { ...fallback.projectedCost };
        incident.selectedOptionId = fallback.id;
        incident.status = 'expired_fallback';
        incident.resolvedAt = state.gameTime;
        incident.lockedPawnIds = [];
        incident.outcomeSummary = `Ask-Me deadline expired; safe fallback "${fallback.label}" executed.`;
      } else {
        incident.status = 'expired_fallback';
        incident.resolvedAt = state.gameTime;
        incident.lockedPawnIds = [];
        incident.outcomeSummary = 'Ask-Me deadline expired with zero-spend defensive hold.';
      }
      expired.push(incident);
    }
  }
  return expired;
}

export function recordCrisisSpend(
  state: GameState,
  incidentId: string,
  spend: CrisisCostMap
): { ok: boolean; reason?: string } {
  const store = getTacticalMedicine17State(state);
  const incident = store.crises.find((c) => c.id === incidentId);
  if (!incident || incident.status !== 'active') {
    return { ok: false, reason: 'Active crisis incident not found.' };
  }
  const keys: Array<keyof CrisisCostMap> = ['medicine', 'silver', 'steel', 'wood', 'pawnHours'];
  for (const k of keys) {
    const add = spend[k] ?? 0;
    if (add < 0 || !Number.isFinite(add)) return { ok: false, reason: `Invalid spend amount for ${k}.` };
    const nextTotal = (incident.spentCost[k] ?? 0) + add;
    const cap = incident.reservedCost[k] ?? incident.budgetCap[k] ?? 0;
    if (nextTotal > cap) {
      return { ok: false, reason: `Spend for ${k} (${nextTotal}) exceeds authorized reserve (${cap}).` };
    }
  }
  for (const k of keys) {
    if (spend[k]) incident.spentCost[k] = (incident.spentCost[k] ?? 0) + (spend[k] ?? 0);
  }
  return { ok: true };
}

export function closeCrisisIncident(
  state: GameState,
  incidentId: string,
  outcomeSummary: string,
  cancelled = false
): { ok: boolean; refunded?: CrisisCostMap; incident?: CrisisIncident; reason?: string } {
  const store = getTacticalMedicine17State(state);
  const incident = store.crises.find((c) => c.id === incidentId);
  if (!incident) return { ok: false, reason: 'Crisis incident not found.' };
  if (incident.status !== 'active') return { ok: false, reason: 'Crisis incident already closed.' };

  const refunded: CrisisCostMap = {};
  const resKeys: Array<'medicine' | 'silver' | 'steel' | 'wood'> = ['medicine', 'silver', 'steel', 'wood'];
  for (const k of resKeys) {
    const reserved = incident.reservedCost[k] ?? 0;
    const spent = incident.spentCost[k] ?? 0;
    const rem = Math.max(0, reserved - spent);
    if (rem > 0) refunded[k] = rem;
  }
  refundResources(state, refunded);
  incident.refundedCost = refunded;
  incident.status = cancelled ? 'cancelled' : 'resolved';
  incident.resolvedAt = state.gameTime;
  incident.lockedPawnIds = [];
  incident.outcomeSummary = outcomeSummary;
  return { ok: true, refunded, incident };
}

// ============================================================================
// RF-186: Directional Raid-Experience Memory & Exposure Re-Measurement
// ============================================================================

export interface RecordFlankRaidInput {
  flank: CardinalFlank;
  witnessId: string;
  enemyWeapon: WeaponType;
  breachX: number;
  breachY: number;
  casualtiesOnFlank: number;
  openTilesRatio?: number; // 0..1
  evacuationDistanceTiles?: number;
}

export function recordFlankRaidExperience(
  state: GameState,
  input: RecordFlankRaidInput
): { ok: boolean; reason?: string; memory?: FlankDefenseMemory } {
  const witness = findLivingColonist(state, input.witnessId);
  if (!witness) {
    return { ok: false, reason: 'Valid living eyewitness required to record flank raid memory.' };
  }
  const store = getTacticalMedicine17State(state);
  const mem = store.flankMemory[input.flank];

  const openRatio = clamp(input.openTilesRatio ?? 0.72, 0.05, 1);
  const evacDist = clamp(input.evacuationDistanceTiles ?? 18, 4, 48);
  const rawExposure = clamp(
    Math.round(openRatio * 80 + input.casualtiesOnFlank * 10 - mem.watchpostCoverBonus * 45 - (mem.safePatrolRouteActive ? 14 : 0)),
    8,
    100
  );
  const rawEvacSec = round2(
    Math.max(4, evacDist * (mem.evacuationLaneCleared ? 0.62 : 1.0) - (mem.safePatrolRouteActive ? 2.5 : 0))
  );

  if (mem.encounters === 0) {
    mem.baselineExposure = rawExposure;
    mem.baselineEvacSec = rawEvacSec;
  }
  mem.encounters += 1;
  mem.lastAttackDay = state.day;
  mem.dominantEnemyWeapon = input.enemyWeapon;
  mem.currentExposure = rawExposure;
  mem.currentEvacSec = rawEvacSec;
  mem.history.push({
    id: nextId(store, 'flank_exp'),
    day: state.day,
    time: state.gameTime,
    flank: input.flank,
    witnessId: witness.id,
    enemyWeapon: input.enemyWeapon,
    breachX: Math.floor(input.breachX),
    breachY: Math.floor(input.breachY),
    casualtiesOnFlank: nonNegInt(input.casualtiesOnFlank),
    defenderExposureBefore: rawExposure,
    evacuationSecBefore: rawEvacSec,
  });
  if (mem.history.length > 12) mem.history = mem.history.slice(-12);

  return { ok: true, memory: mem };
}

export function applyFlankHardeningFromMemory(
  state: GameState,
  flank: CardinalFlank,
  options: { installWatchpostCover?: number; rerouteSafePatrol?: boolean; clearEvacLane?: boolean }
): { ok: boolean; reason?: string; exposureDelta?: number; evacSecDelta?: number; memory?: FlankDefenseMemory } {
  const store = getTacticalMedicine17State(state);
  const mem = store.flankMemory[flank];
  if (mem.encounters === 0) {
    return { ok: false, reason: `No recorded raid experience on flank ${flank} yet.` };
  }

  const prevExposure = mem.currentExposure;
  const prevEvac = mem.currentEvacSec;

  if (options.installWatchpostCover !== undefined) {
    mem.watchpostCoverBonus = clamp(Math.max(mem.watchpostCoverBonus, options.installWatchpostCover), 0, 0.85);
  }
  if (options.rerouteSafePatrol) mem.safePatrolRouteActive = true;
  if (options.clearEvacLane) mem.evacuationLaneCleared = true;

  const coverReduction = Math.round(mem.watchpostCoverBonus * 42);
  const patrolReduction = mem.safePatrolRouteActive ? 15 : 0;
  const evacReduction = mem.evacuationLaneCleared ? 8 : 0;
  mem.currentExposure = clamp(mem.baselineExposure - coverReduction - patrolReduction - evacReduction, 8, 100);
  mem.currentEvacSec = round2(
    Math.max(
      4,
      mem.baselineEvacSec * (mem.evacuationLaneCleared ? 0.62 : 1.0) -
        (mem.safePatrolRouteActive ? 2.5 : 0) -
        mem.watchpostCoverBonus * 3
    )
  );

  return {
    ok: true,
    exposureDelta: prevExposure - mem.currentExposure,
    evacSecDelta: round2(prevEvac - mem.currentEvacSec),
    memory: mem,
  };
}

export function measureFlankExposureComparison(state: GameState, flank: CardinalFlank): {
  flank: CardinalFlank;
  encounters: number;
  baselineExposure: number;
  currentExposure: number;
  exposureReductionPct: number;
  baselineEvacSec: number;
  currentEvacSec: number;
  evacImprovementSec: number;
  hardened: boolean;
} {
  const mem = getTacticalMedicine17State(state).flankMemory[flank];
  const exposureReductionPct =
    mem.baselineExposure > 0
      ? round2(((mem.baselineExposure - mem.currentExposure) / mem.baselineExposure) * 100)
      : 0;
  return {
    flank,
    encounters: mem.encounters,
    baselineExposure: mem.baselineExposure,
    currentExposure: mem.currentExposure,
    exposureReductionPct,
    baselineEvacSec: mem.baselineEvacSec,
    currentEvacSec: mem.currentEvacSec,
    evacImprovementSec: round2(mem.baselineEvacSec - mem.currentEvacSec),
    hardened: mem.watchpostCoverBonus > 0 || mem.safePatrolRouteActive || mem.evacuationLaneCleared,
  };
}

// ============================================================================
// RF-220 & RF-308: Adaptive Threat Pressure Controller & Recovery Pivot
// ============================================================================

export function computeColonyDefenseAndWealth(state: GameState): {
  defenseCapacity: number;
  assetWealth: number;
  recentCasualtyBurden: number;
} {
  const store = getTacticalMedicine17State(state);
  const colonists = state.pawns.filter((p) => p.faction === 'colony');
  const ableFighters = colonists.filter((p) => isEligibleAdultFighter(state, p));
  const downedOrWounded = colonists.filter((p) => !p.dead && (p.downed || p.bleeding > 0 || p.hp < p.maxHp * 0.7));
  const deadCount = colonists.filter((p) => p.dead).length;

  let weaponPower = 0;
  for (const p of ableFighters) {
    const w = WEAPONS[p.weapon];
    const base = w ? w.damage * (w.melee ? 0.65 : 1.0) : 7;
    const armorBonus = p.hasArmor ? 6 : 0;
    const skillBonus = (w?.melee ? p.skills.melee : p.skills.shooting) * 1.1;
    weaponPower += base + armorBonus + skillBonus;
  }

  let turretCount = 0;
  let coverCount = 0;
  let structureValue = 0;
  for (const row of state.tiles) {
    for (const tile of row) {
      if (!tile.structure || tile.structure.hp <= 0) continue;
      structureValue += tile.structure.maxHp * 0.2;
      if (tile.structure.type === 'turret' || tile.structure.type === 'mortar') turretCount += 1;
      if (tile.structure.type === 'sandbag' || tile.structure.type === 'stone_wall') coverCount += 1;
    }
  }

  const assetWealth = Math.round(
    state.resources.silver * 1.0 +
      state.resources.steel * 2.2 +
      state.resources.wood * 0.8 +
      state.resources.stone * 1.1 +
      state.resources.medicine * 14 +
      state.resources.meal * 4 +
      structureValue
  );

  const medReadiness = Math.min(18, state.resources.medicine * 2);
  const defenseCapacity = clamp(
    Math.round(weaponPower * 0.45 + turretCount * 12 + Math.min(20, coverCount * 0.8) + medReadiness),
    0,
    100
  );

  const recentCasualtyBurden = clamp(
    Math.round(
      deadCount * 22 +
        downedOrWounded.length * 14 +
        store.threatDirector.recentCasualties * 16 +
        store.threatDirector.recentLossesValue * 0.04
    ),
    0,
    100
  );

  return { defenseCapacity, assetWealth, recentCasualtyBurden };
}

export function recordThreatSetback(
  state: GameState,
  casualties: number,
  lossesValue: number,
  raidArchetype?: RaidArchetype
): ThreatDirectorState {
  const store = getTacticalMedicine17State(state);
  const dir = store.threatDirector;
  dir.recentCasualties += nonNegInt(casualties);
  dir.recentLossesValue += nonNegInt(lossesValue);
  dir.lastSetbackDay = state.day;
  const recoveryDays = clamp(2 + Math.ceil(casualties * 1.5 + lossesValue / 350), 2, 7);
  dir.recoveryWindowUntilDay = Math.max(dir.recoveryWindowUntilDay, state.day + recoveryDays);
  if (raidArchetype) {
    dir.lastRaidDay = state.day;
    dir.recentArchetypes.push(raidArchetype);
    if (dir.recentArchetypes.length > 4) dir.recentArchetypes = dir.recentArchetypes.slice(-4);
  }
  return dir;
}

export function evaluateThreatPressure(
  state: GameState,
  preferredArchetype?: RaidArchetype
): ColonyPressureSnapshot {
  const store = getTacticalMedicine17State(state);
  const dir = store.threatDirector;
  const { defenseCapacity, assetWealth, recentCasualtyBurden } = computeColonyDefenseAndWealth(state);

  const daysSinceSetback = dir.lastSetbackDay > 0 ? Math.max(0, state.day - dir.lastSetbackDay) : 10;
  const inRecoveryWindow = state.day < dir.recoveryWindowUntilDay;
  const recoveryRatio = dir.lastSetbackDay === 0 ? 1 : clamp(daysSinceSetback / 6, 0.15, 1);

  // Wealth raises baseline attention, defense capacity scales challenge,
  // while recent casualties and active recovery window genuinely dial pressure DOWN.
  const wealthFactor = clamp(Math.sqrt(Math.max(0, assetWealth)) * 0.95, 8, 52);
  const defenseFactor = defenseCapacity * 0.42;
  const casualtyRelief = recentCasualtyBurden * 0.48;
  const recoveryScale = inRecoveryWindow ? 0.62 : 0.72 + recoveryRatio * 0.28;

  const rawPressure = (wealthFactor + defenseFactor - casualtyRelief) * recoveryScale;
  const threatPressure = clamp(Math.round(rawPressure), 10, 100);

  const delta = threatPressure - dir.currentPressure;
  const pressureTrend: ColonyPressureSnapshot['pressureTrend'] =
    delta <= -3 || inRecoveryWindow ? 'easing' : delta >= 3 ? 'escalating' : 'steady';

  // Anti-monotony: suppress the last two archetypes if they repeat back-to-back,
  // and always suppress the immediately previous archetype on consecutive raids.
  const suppressedSet = new Set<RaidArchetype>();
  const lastOne = dir.recentArchetypes[dir.recentArchetypes.length - 1];
  const prevOne = dir.recentArchetypes[dir.recentArchetypes.length - 2];
  if (lastOne) suppressedSet.add(lastOne);
  if (prevOne && prevOne === lastOne) suppressedSet.add(prevOne);

  const suppressedArchetypes = Array.from(suppressedSet);
  const eligibleArchetypes = RAID_ARCHETYPES.filter((a) => !suppressedSet.has(a));

  let selectedArchetype: RaidArchetype;
  if (preferredArchetype && !suppressedSet.has(preferredArchetype)) {
    selectedArchetype = preferredArchetype;
  } else if (inRecoveryWindow) {
    selectedArchetype = eligibleArchetypes.includes('tribunal_probe')
      ? 'tribunal_probe'
      : eligibleArchetypes.includes('wildlife_pack')
        ? 'wildlife_pack'
        : eligibleArchetypes[0] ?? 'skirmish';
  } else {
    const idx = (state.day + dir.history.length) % Math.max(1, eligibleArchetypes.length);
    selectedArchetype = eligibleArchetypes[idx] ?? 'skirmish';
  }

  // Real raid budget scales strictly with pressure and defense readiness
  const raidBudgetPoints = Math.max(
    45,
    Math.round(threatPressure * 4.5 + defenseCapacity * 1.4 - recentCasualtyBurden * 1.8)
  );

  // Plan-pivot options stay open when setbacks occur so defeat remains preventable
  const planPivotAllowed = inRecoveryWindow || recentCasualtyBurden >= 20 || defenseCapacity < 40;
  const recommendedPivotOptions: string[] = [];
  if (recentCasualtyBurden >= 20) recommendedPivotOptions.push('triage_and_fortify_perimeter');
  if (defenseCapacity < 45) recommendedPivotOptions.push('craft_ranged_weapons_and_cover');
  if (state.resources.silver >= 60) recommendedPivotOptions.push('negotiate_temporary_truce');
  if (inRecoveryWindow) recommendedPivotOptions.push('relocate_vulnerable_workstations');

  dir.lastPressure = dir.currentPressure;
  dir.currentPressure = threatPressure;

  return {
    defenseCapacity,
    assetWealth,
    recentCasualtyBurden,
    recoveryRatio: round2(recoveryRatio),
    threatPressure,
    raidBudgetPoints,
    pressureTrend,
    inRecoveryWindow,
    planPivotAllowed,
    recommendedPivotOptions,
    suppressedArchetypes,
    selectedArchetype,
  };
}

export function commitScheduledRaidEvent(
  state: GameState,
  preferredArchetype?: RaidArchetype
): { snapshot: ColonyPressureSnapshot; committedArchetype: RaidArchetype } {
  const store = getTacticalMedicine17State(state);
  const snapshot = evaluateThreatPressure(state, preferredArchetype);
  const dir = store.threatDirector;
  dir.lastRaidDay = state.day;
  dir.recentArchetypes.push(snapshot.selectedArchetype);
  if (dir.recentArchetypes.length > 4) dir.recentArchetypes = dir.recentArchetypes.slice(-4);
  dir.history.push({
    day: state.day,
    archetype: snapshot.selectedArchetype,
    pressure: snapshot.threatPressure,
    raidBudget: snapshot.raidBudgetPoints,
    casualtiesAfter: dir.recentCasualties,
  });
  if (dir.history.length > 24) dir.history = dir.history.slice(-24);
  return { snapshot, committedArchetype: snapshot.selectedArchetype };
}

export function adoptRecoveryPivotPlan(
  state: GameState,
  planName: string
): { ok: boolean; reason?: string; activePlans: string[] } {
  const store = getTacticalMedicine17State(state);
  const snap = evaluateThreatPressure(state);
  if (!snap.planPivotAllowed) {
    return {
      ok: false,
      reason: 'Colony is not in a recovery or high-risk pivot window.',
      activePlans: [...store.threatDirector.activePivotPlans],
    };
  }
  const clean = planName.trim();
  if (!clean) {
    return {
      ok: false,
      reason: 'Pivot plan name cannot be empty.',
      activePlans: [...store.threatDirector.activePivotPlans],
    };
  }
  if (!store.threatDirector.activePivotPlans.includes(clean)) {
    store.threatDirector.activePivotPlans.push(clean);
  }
  // Executing a concrete pivot slightly reduces burden over time as crew reorganizes
  store.threatDirector.recentCasualties = Math.max(0, store.threatDirector.recentCasualties - 1);
  return { ok: true, activePlans: [...store.threatDirector.activePivotPlans] };
}

// ============================================================================
// RF-225: Physiological Combat & Work Coupling
// ============================================================================

function defaultLimbs(): Record<BodyPartSlot, LimbPhysiology> {
  return {
    head: { slot: 'head', integrity: 100, bleedingRate: 0, pain: 0, organTrauma: 'none', treated: true },
    torso: { slot: 'torso', integrity: 100, bleedingRate: 0, pain: 0, organTrauma: 'none', treated: true },
    left_arm: { slot: 'left_arm', integrity: 100, bleedingRate: 0, pain: 0, organTrauma: 'none', treated: true },
    right_arm: { slot: 'right_arm', integrity: 100, bleedingRate: 0, pain: 0, organTrauma: 'none', treated: true },
    left_leg: { slot: 'left_leg', integrity: 100, bleedingRate: 0, pain: 0, organTrauma: 'none', treated: true },
    right_leg: { slot: 'right_leg', integrity: 100, bleedingRate: 0, pain: 0, organTrauma: 'none', treated: true },
  };
}

export function getOrInitPawnPhysiology(state: GameState, pawnId: string): PawnPhysiologyRecord | null {
  const pawn = state.pawns.find((p) => p.id === pawnId);
  if (!pawn) return null;
  const store = getTacticalMedicine17State(state);
  let rec = store.physiology[pawnId];
  if (!rec) {
    const limbs = defaultLimbs();
    if (pawn.bodyParts) {
      for (const slot of BODY_SLOTS) {
        const bp = pawn.bodyParts[slot];
        if (!bp) continue;
        const pct = clamp(Math.round((bp.hp / Math.max(1, bp.maxHp)) * 100), 0, 100);
        limbs[slot] = {
          slot,
          integrity: pct,
          bleedingRate: clamp(bp.bleeding ?? 0, 0, 20),
          pain: clamp(Math.round((100 - pct) * 0.65), 0, 100),
          organTrauma: 'none',
          treated: bp.treated ?? true,
        };
      }
    }
    rec = {
      pawnId,
      bloodLoss: clamp(pawn.bleeding * 4, 0, 100),
      painLevel: 0,
      feverImmunityLoad: pawn.illness ? clamp(pawn.illness.severity * 0.7, 0, 100) : 0,
      limbs,
      lastEvaluatedAt: state.gameTime,
    };
    store.physiology[pawnId] = rec;
  }
  return rec;
}

export function applyPhysiologicalTrauma(
  state: GameState,
  pawnId: string,
  input: {
    slot: BodyPartSlot;
    damageIntegrity: number;
    bleedingRate?: number;
    painDelta?: number;
    organTrauma?: OrganTraumaKind;
    feverLoadDelta?: number;
  }
): { ok: boolean; reason?: string; impact?: PhysiologyImpact } {
  const pawn = state.pawns.find((p) => p.id === pawnId);
  if (!pawn || pawn.dead) return { ok: false, reason: 'Cannot apply trauma to missing or dead pawn.' };
  if (input.damageIntegrity < 0 || !Number.isFinite(input.damageIntegrity)) {
    return { ok: false, reason: 'Trauma integrity damage must be non-negative.' };
  }
  const rec = getOrInitPawnPhysiology(state, pawnId)!;
  const limb = rec.limbs[input.slot];
  limb.integrity = clamp(limb.integrity - input.damageIntegrity, 0, 100);
  if (input.bleedingRate !== undefined) {
    limb.bleedingRate = clamp(limb.bleedingRate + Math.max(0, input.bleedingRate), 0, 20);
  }
  const autoPain = Math.round(input.damageIntegrity * 0.75);
  limb.pain = clamp(limb.pain + (input.painDelta ?? autoPain), 0, 100);
  if (input.organTrauma && input.organTrauma !== 'none') {
    limb.organTrauma = input.organTrauma;
    if (input.organTrauma === 'arterial_bleed') {
      limb.bleedingRate = clamp(limb.bleedingRate + 5, 0, 20);
      limb.pain = clamp(limb.pain + 15, 0, 100);
    }
    if (input.organTrauma === 'fracture' || input.organTrauma === 'lung_puncture') {
      limb.pain = clamp(limb.pain + 18, 0, 100);
    }
  }
  limb.treated = false;
  if (input.feverLoadDelta) {
    rec.feverImmunityLoad = clamp(rec.feverImmunityLoad + input.feverLoadDelta, 0, 100);
  }

  // Sync to core Pawn bleeding & bodyParts if present
  const totalBleed = BODY_SLOTS.reduce((acc, s) => acc + rec.limbs[s].bleedingRate, 0);
  pawn.bleeding = round2(totalBleed);
  if (pawn.bodyParts?.[input.slot]) {
    const bp = pawn.bodyParts[input.slot];
    bp.hp = Math.max(0, Math.round((limb.integrity / 100) * bp.maxHp));
    bp.bleeding = limb.bleedingRate;
    bp.treated = false;
    bp.status = limb.integrity <= 25 ? 'critical' : limb.integrity <= 65 ? 'wounded' : limb.integrity < 95 ? 'bruised' : 'healthy';
  }

  const impact = evaluatePhysiologyImpact(state, pawnId);
  if (impact.painShock) pawn.downed = true;
  return { ok: true, impact };
}

export function stepPhysiologyBleeding(
  state: GameState,
  pawnId: string,
  elapsedSec: number
): { ok: boolean; impact?: PhysiologyImpact; reason?: string } {
  const pawn = state.pawns.find((p) => p.id === pawnId);
  if (!pawn || pawn.dead) return { ok: false, reason: 'Pawn missing or dead.' };
  if (elapsedSec < 0 || !Number.isFinite(elapsedSec)) return { ok: false, reason: 'Invalid elapsed seconds.' };

  const rec = getOrInitPawnPhysiology(state, pawnId)!;
  const totalBleed = BODY_SLOTS.reduce((acc, s) => acc + rec.limbs[s].bleedingRate, 0);
  if (totalBleed > 0) {
    rec.bloodLoss = clamp(rec.bloodLoss + totalBleed * elapsedSec * 0.18, 0, 100);
  } else {
    // Natural blood regeneration when not bleeding
    rec.bloodLoss = clamp(rec.bloodLoss - elapsedSec * 0.05, 0, 100);
  }
  rec.lastEvaluatedAt = state.gameTime;
  const impact = evaluatePhysiologyImpact(state, pawnId);
  if (rec.bloodLoss >= 85 || impact.painShock) {
    pawn.downed = true;
  }
  return { ok: true, impact };
}

export function treatPhysiologicalLimb(
  state: GameState,
  pawnId: string,
  slot: BodyPartSlot,
  treatment: MedicalTreatmentKind,
  doctorSkill = 6
): { ok: boolean; reason?: string; impact?: PhysiologyImpact } {
  const pawn = state.pawns.find((p) => p.id === pawnId);
  if (!pawn || pawn.dead) return { ok: false, reason: 'Pawn missing or dead.' };
  const rec = getOrInitPawnPhysiology(state, pawnId)!;
  const limb = rec.limbs[slot];
  const skillFactor = clamp(0.65 + doctorSkill * 0.04, 0.65, 1.45);

  if (treatment === 'tourniquet') {
    const stopRatio = clamp(0.78 + doctorSkill * 0.018, 0.78, 0.95);
    limb.bleedingRate = round2(Math.max(0, limb.bleedingRate * (1 - stopRatio)));
    if (limb.organTrauma === 'arterial_bleed') limb.organTrauma = 'none';
    limb.treated = true;
  } else if (treatment === 'splint') {
    if (limb.organTrauma === 'fracture') limb.organTrauma = 'none';
    limb.pain = clamp(Math.round(limb.pain * 0.65), 0, 100);
    limb.treated = true;
  } else if (treatment === 'chest_seal') {
    if (slot === 'torso' && limb.organTrauma === 'lung_puncture') limb.organTrauma = 'none';
    limb.bleedingRate = round2(Math.max(0, limb.bleedingRate * 0.3));
    limb.treated = true;
  } else if (treatment === 'analgesic') {
    for (const s of BODY_SLOTS) {
      rec.limbs[s].pain = clamp(Math.round(rec.limbs[s].pain * 0.55), 0, 100);
    }
  } else if (treatment === 'antiseptic_debridement') {
    rec.feverImmunityLoad = clamp(Math.round(rec.feverImmunityLoad * 0.55), 0, 100);
    limb.treated = true;
  } else {
    limb.treated = true;
  }

  pawn.bleeding = round2(BODY_SLOTS.reduce((acc, s) => acc + rec.limbs[s].bleedingRate, 0));
  if (pawn.bodyParts?.[slot]) {
    pawn.bodyParts[slot].treated = limb.treated;
    pawn.bodyParts[slot].bleeding = limb.bleedingRate;
  }
  const impact = evaluatePhysiologyImpact(state, pawnId);
  if (!impact.painShock && rec.bloodLoss < 75 && pawn.hp > 10) {
    pawn.downed = false;
  }
  return { ok: true, impact };
}

export function evaluatePhysiologyImpact(state: GameState, pawnId: string): PhysiologyImpact {
  const store = getTacticalMedicine17State(state);
  const rec = getOrInitPawnPhysiology(state, pawnId);
  if (!rec) {
    return {
      pawnId,
      handFunction: 0,
      legFunction: 0,
      headClarity: 0,
      totalPain: 100,
      painShock: true,
      bloodLoss: 100,
      bloodLossSeverity: 'critical',
      bleedingPerSec: 0,
      routeSpeedMult: 0.15,
      shootingAccuracyMult: 0.15,
      meleeEfficiencyMult: 0.15,
      workEfficiencyMult: 0.15,
      recommendedTreatment: 'tourniquet',
      summary: 'Pawn not found.',
    };
  }

  // Factor in permanent impairments & installed prosthetics (RF-227/RF-272 coupling!)
  const impairments = store.impairments.filter((imp) => imp.pawnId === pawnId);
  const slotFactor = (slot: BodyPartSlot): number => {
    const limb = rec.limbs[slot];
    let base = limb.integrity / 100;
    if (limb.organTrauma === 'fracture') base *= 0.65;
    if (limb.organTrauma === 'muscle_tear') base *= 0.78;
    if (limb.organTrauma === 'concussion') base *= 0.68;
    if (limb.organTrauma === 'lung_puncture') base *= 0.72;

    for (const imp of impairments) {
      if (imp.slot !== slot) continue;
      if (imp.restoredByProsthetic) {
        base = Math.min(1.25, base * PROSTHETIC_CATALOG[imp.restoredByProsthetic].restoredEfficiency);
      } else {
        base *= Math.max(0.25, 1 - imp.severity);
      }
    }
    return clamp(base, 0.15, 1.25);
  };

  const handFunction = round2((slotFactor('left_arm') + slotFactor('right_arm')) / 2);
  const legFunction = round2((slotFactor('left_leg') + slotFactor('right_leg')) / 2);
  const headClarity = round2(slotFactor('head'));
  const torsoStability = slotFactor('torso');

  // Active clinical conditions also add immunity/fever/exhaustion load (RF-226 coupling!)
  const activeConds = store.conditions.filter((c) => c.pawnId === pawnId && !c.resolved && !c.dormant);
  const condLoad = activeConds.reduce((acc, c) => acc + c.severity * 0.45, 0);
  const feverLoad = clamp(rec.feverImmunityLoad + condLoad, 0, 100);

  const rawPain = BODY_SLOTS.reduce((acc, s) => acc + rec.limbs[s].pain, 0) * 0.65 + (rec.limbs.torso.organTrauma === 'lung_puncture' ? 12 : 0);
  const totalPain = clamp(Math.round(rawPain), 0, 100);
  rec.painLevel = totalPain;
  const painShock = totalPain >= 80;

  const bleedingPerSec = round2(BODY_SLOTS.reduce((acc, s) => acc + rec.limbs[s].bleedingRate, 0));
  const bloodLoss = round2(rec.bloodLoss);
  const bloodLossSeverity: PhysiologyImpact['bloodLossSeverity'] =
    bloodLoss >= 70 ? 'critical' : bloodLoss >= 45 ? 'severe' : bloodLoss >= 25 ? 'moderate' : bloodLoss >= 10 ? 'mild' : 'none';

  const painPenalty = 1 - (totalPain / 100) * 0.45;
  const bloodPenalty = 1 - (bloodLoss / 100) * 0.55;
  const feverPenalty = 1 - (feverLoad / 100) * 0.35;
  const systemic = Math.max(0.25, painPenalty * bloodPenalty * feverPenalty * Math.min(1.0, 0.25 + torsoStability * 0.75));

  const routeSpeedMult = round2(clamp(legFunction * systemic, 0.15, 1.15));
  const shootingAccuracyMult = round2(clamp((handFunction * 0.55 + headClarity * 0.45) * systemic, 0.15, 1.15));
  const meleeEfficiencyMult = round2(clamp((handFunction * 0.6 + legFunction * 0.4) * systemic, 0.15, 1.15));
  const workEfficiencyMult = round2(clamp((handFunction * 0.72 + headClarity * 0.28) * systemic, 0.15, 1.15));

  let recommendedTreatment: MedicalTreatmentKind = 'scheduled_sleep_recovery';
  if (bleedingPerSec >= 3 || rec.limbs.left_arm.organTrauma === 'arterial_bleed' || rec.limbs.right_arm.organTrauma === 'arterial_bleed' || rec.limbs.left_leg.organTrauma === 'arterial_bleed' || rec.limbs.right_leg.organTrauma === 'arterial_bleed') {
    recommendedTreatment = 'tourniquet';
  } else if (rec.limbs.torso.organTrauma === 'lung_puncture') {
    recommendedTreatment = 'chest_seal';
  } else if (BODY_SLOTS.some((s) => rec.limbs[s].organTrauma === 'fracture')) {
    recommendedTreatment = 'splint';
  } else if (totalPain >= 45) {
    recommendedTreatment = 'analgesic';
  } else if (feverLoad >= 30) {
    recommendedTreatment = 'antiseptic_debridement';
  }

  return {
    pawnId,
    handFunction,
    legFunction,
    headClarity,
    totalPain,
    painShock,
    bloodLoss,
    bloodLossSeverity,
    bleedingPerSec,
    routeSpeedMult,
    shootingAccuracyMult,
    meleeEfficiencyMult,
    workEfficiencyMult,
    recommendedTreatment,
    summary: `Speed ${Math.round(routeSpeedMult * 100)}% · Aim ${Math.round(shootingAccuracyMult * 100)}% · Work ${Math.round(workEfficiencyMult * 100)}% · Pain ${totalPain}% · BloodLoss ${bloodLoss}%`,
  };
}

// ============================================================================
// RF-226: Distinct Illness & Infection Etiology
// ============================================================================

export interface DiagnoseConditionInput {
  pawnId: string;
  etiology: IllnessEtiology;
  name: string;
  causeDetail: string;
  originPart?: BodyPartSlot;
  initialSeverity?: number;
  chronic?: boolean;
  trigger?: string;
}

export function diagnoseClinicalCondition(
  state: GameState,
  input: DiagnoseConditionInput
): { ok: boolean; reason?: string; condition?: ClinicalCondition } {
  const pawn = findLivingColonist(state, input.pawnId);
  if (!pawn) return { ok: false, reason: 'Living colonist required for diagnosis.' };
  const store = getTacticalMedicine17State(state);

  const chronic = input.chronic ?? input.etiology === 'chronic_recurring';
  const contagious = input.etiology === 'communicable_contagion';
  const severity = clamp(input.initialSeverity ?? 24, 5, 95);
  const year = Math.floor((state.day - 1) / 12) + 1;

  // Check if chronic condition already exists and is flaring again
  if (chronic) {
    const existing = store.conditions.find(
      (c) => c.pawnId === input.pawnId && c.chronic && c.name === input.name
    );
    if (existing) {
      existing.dormant = false;
      existing.resolved = false;
      existing.flareCount += 1;
      existing.lastFlareDay = state.day;
      existing.severity = clamp(Math.max(existing.severity, severity), 10, 95);
      existing.causeDetail = input.causeDetail;
      existing.recurrenceHistory.push({
        day: state.day,
        year,
        trigger: input.trigger ?? input.causeDetail,
        peakSeverity: existing.severity,
      });
      existing.recoveryChance = computeConditionRecoveryChance(pawn, existing, false, 0, 5);
      return { ok: true, condition: existing };
    }
  }

  const cond: ClinicalCondition = {
    id: nextId(store, 'cond'),
    pawnId: input.pawnId,
    name: input.name,
    etiology: input.etiology,
    causeDetail: input.causeDetail,
    originPart: input.originPart,
    severity,
    immunity: input.etiology === 'exhaustion_deficit' || chronic ? 100 : 8,
    contagious,
    transmissionRisk: contagious ? 0.32 : 0,
    chronic,
    flareCount: chronic ? 1 : 0,
    dormant: false,
    startedDay: state.day,
    lastFlareDay: state.day,
    treatmentMatch: 'unassigned',
    recoveryChance: 0.5,
    resolved: false,
    recurrenceHistory: chronic
      ? [{ day: state.day, year, trigger: input.trigger ?? input.causeDetail, peakSeverity: severity }]
      : [],
  };
  cond.recoveryChance = computeConditionRecoveryChance(pawn, cond, false, 0, 5);
  store.conditions.push(cond);
  return { ok: true, condition: cond };
}

function computeConditionRecoveryChance(
  pawn: Pawn,
  cond: ClinicalCondition,
  inMedBed: boolean,
  hygienePenalty: number,
  doctorSkill: number
): number {
  const nutritionBonus = pawn.food >= 55 ? 0.12 : pawn.food < 25 ? -0.15 : 0;
  const restBonus = pawn.rest >= 50 ? 0.12 : pawn.rest < 20 ? -0.18 : 0;
  const bedBonus = inMedBed ? 0.18 : 0;
  const treatmentBonus =
    cond.treatmentMatch === 'targeted' ? 0.24 + doctorSkill * 0.01 : cond.treatmentMatch === 'mismatched' ? -0.08 : 0;
  const severityDrag = (cond.severity / 100) * 0.35;
  return round2(clamp(0.45 + nutritionBonus + restBonus + bedBonus + treatmentBonus - hygienePenalty - severityDrag, 0.05, 0.99));
}

export function applyTargetedMedicalTreatment(
  state: GameState,
  conditionId: string,
  treatment: MedicalTreatmentKind,
  options: { doctorSkill?: number; inMedBed?: boolean; hygienePenalty?: number; consumeMedicine?: boolean } = {}
): { ok: boolean; targetedMatch: boolean; warning?: string; condition?: ClinicalCondition; reason?: string } {
  const store = getTacticalMedicine17State(state);
  const cond = store.conditions.find((c) => c.id === conditionId);
  if (!cond) return { ok: false, targetedMatch: false, reason: 'Clinical condition not found.' };
  if (cond.resolved) return { ok: false, targetedMatch: false, reason: 'Condition is already resolved.' };
  const pawn = findLivingColonist(state, cond.pawnId);
  if (!pawn) return { ok: false, targetedMatch: false, reason: 'Patient is unavailable.' };

  const expected = TARGETED_TREATMENT_FOR_ETIOLOGY[cond.etiology];
  const targetedMatch = treatment === expected;
  const doctorSkill = clamp(options.doctorSkill ?? 6, 0, 20);
  const inMedBed = Boolean(options.inMedBed);
  const hygienePenalty = clamp(options.hygienePenalty ?? 0, 0, 0.35);

  const needsMedicine =
    treatment === 'antiseptic_debridement' ||
    treatment === 'maintenance_regimen' ||
    treatment === 'quarantine_antiviral';
  if (options.consumeMedicine && needsMedicine) {
    if (state.resources.medicine < 1) {
      return { ok: false, targetedMatch, reason: 'Not enough medicine in colony stockpile.' };
    }
    state.resources.medicine -= 1;
  }

  cond.lastTreatedDay = state.day;
  cond.lastTreatmentKind = treatment;
  cond.treatmentMatch = targetedMatch ? 'targeted' : 'mismatched';

  if (targetedMatch) {
    const efficacy = 18 + doctorSkill * 1.6 + (inMedBed ? 12 : 0);
    if (cond.etiology === 'exhaustion_deficit') {
      cond.severity = clamp(cond.severity - efficacy * 1.4, 0, 100);
      pawn.rest = clamp(pawn.rest + 32, 0, 100);
    } else if (cond.chronic) {
      cond.severity = clamp(cond.severity - efficacy, 0, 100);
      if (cond.severity <= 10) {
        cond.dormant = true;
      }
    } else {
      cond.immunity = clamp(cond.immunity + efficacy * 1.35, 0, 100);
      cond.severity = clamp(cond.severity - efficacy * 0.55, 0, 100);
      if (cond.contagious) cond.transmissionRisk = round2(Math.max(0.04, cond.transmissionRisk * 0.25));
    }
  } else {
    // Mismatched treatment provides minimal/no benefit and exposes clear diagnostic warning
    cond.severity = clamp(cond.severity + 4, 0, 100);
  }

  cond.recoveryChance = computeConditionRecoveryChance(pawn, cond, inMedBed, hygienePenalty, doctorSkill);

  const infectious =
    cond.etiology === 'wound_infection' ||
    cond.etiology === 'food_poisoning' ||
    cond.etiology === 'communicable_contagion';
  if (!cond.chronic && (cond.severity <= 0 || (infectious && cond.immunity >= 100))) {
    cond.resolved = true;
    cond.severity = 0;
  }

  return {
    ok: true,
    targetedMatch,
    warning: targetedMatch
      ? undefined
      : `Mismatched treatment (${treatment}) for ${cond.etiology}; expected ${expected}.`,
    condition: cond,
  };
}

export function stepContagionTransmission(
  state: GameState,
  sourceConditionId: string,
  contactPawnIds: string[],
  options: { roomFilth?: number; quarantined?: boolean; roll?: number } = {}
): { transmittedTo: string[]; blockedReason?: string } {
  const store = getTacticalMedicine17State(state);
  const source = store.conditions.find((c) => c.id === sourceConditionId);
  if (!source || source.resolved || !source.contagious) {
    return { transmittedTo: [], blockedReason: 'Condition is non-contagious or inactive.' };
  }
  if (options.quarantined) {
    return { transmittedTo: [], blockedReason: 'Patient is isolated under quarantine.' };
  }

  const filth = clamp(options.roomFilth ?? 0.3, 0, 1);
  const effectiveRisk = clamp(source.transmissionRisk + filth * 0.3, 0, 0.92);
  const roll = clamp(options.roll ?? 0.2, 0, 1);
  const transmittedTo: string[] = [];

  for (const pid of contactPawnIds) {
    if (pid === source.pawnId) continue;
    const contact = findLivingColonist(state, pid);
    if (!contact) continue;
    const alreadyHas = store.conditions.some(
      (c) => c.pawnId === pid && c.etiology === 'communicable_contagion' && c.name === source.name && !c.resolved
    );
    if (alreadyHas) continue;
    if (roll <= effectiveRisk) {
      const res = diagnoseClinicalCondition(state, {
        pawnId: pid,
        etiology: 'communicable_contagion',
        name: source.name,
        causeDetail: `Transmitted via close contact with ${source.pawnId} (filth ${Math.round(filth * 100)}%).`,
        initialSeverity: 16,
      });
      if (res.ok) transmittedTo.push(pid);
    }
  }
  return { transmittedTo };
}

// ============================================================================
// RF-227 & RF-272: Permanent Injuries/Scars, Adaptive Profession & Prosthetics
// ============================================================================

function rolesImpactedBySlot(slot: BodyPartSlot): RoleType[] {
  if (slot === 'left_arm' || slot === 'right_arm') return ['builder', 'cook', 'doctor', 'miner'];
  if (slot === 'left_leg' || slot === 'right_leg') return ['hauler', 'grower', 'miner'];
  if (slot === 'head') return ['researcher', 'doctor'];
  return ['miner', 'hauler', 'builder'];
}

export function recordPermanentImpairment(
  state: GameState,
  input: {
    pawnId: string;
    slot: BodyPartSlot;
    label: string;
    severity: number; // 0.1..0.9
    cause: string;
  }
): { ok: boolean; reason?: string; impairment?: PermanentImpairment } {
  const pawn = findLivingColonist(state, input.pawnId);
  if (!pawn) return { ok: false, reason: 'Living colonist required.' };
  if (input.severity <= 0 || input.severity > 0.9 || !Number.isFinite(input.severity)) {
    return { ok: false, reason: 'Permanent impairment severity must be within (0, 0.9].' };
  }

  const store = getTacticalMedicine17State(state);
  const impairedRoles = rolesImpactedBySlot(input.slot);
  const impairment: PermanentImpairment = {
    id: nextId(store, 'impair'),
    pawnId: input.pawnId,
    slot: input.slot,
    label: input.label,
    severity: round2(input.severity),
    acquiredDay: state.day,
    cause: input.cause,
    impairedRoles,
    combatPenalty: round2(clamp(input.severity * 0.7, 0.05, 0.75)),
  };
  store.impairments.push(impairment);

  // Reflect visibly on Pawn scars & bodyPart
  pawn.scars ??= [];
  if (!pawn.scars.includes(input.label)) pawn.scars.push(input.label);
  if (pawn.bodyParts?.[input.slot]) pawn.bodyParts[input.slot].scarred = true;

  return { ok: true, impairment };
}

export function evaluateAdaptiveProfessionPivot(
  state: GameState,
  pawnId: string,
  applyToPawn = false
): { ok: boolean; reason?: string; plan?: AdaptiveProfessionPlan } {
  const pawn = findLivingColonist(state, pawnId);
  if (!pawn) return { ok: false, reason: 'Living colonist required.' };
  const store = getTacticalMedicine17State(state);
  const activeImpairments = store.impairments.filter((i) => i.pawnId === pawnId && !i.restoredByProsthetic);
  if (activeImpairments.length === 0) {
    return { ok: false, reason: 'No unrestored permanent impairments requiring profession pivot.' };
  }

  const restrictedSet = new Set<RoleType>();
  for (const imp of activeImpairments) {
    for (const r of imp.impairedRoles) restrictedSet.add(r);
  }
  const allRoles: RoleType[] = ['doctor', 'cook', 'builder', 'grower', 'miner', 'researcher', 'hauler'];
  const roleSkill: Record<RoleType, SkillKey> = {
    doctor: 'medical',
    cook: 'cooking',
    builder: 'construction',
    grower: 'growing',
    miner: 'mining',
    researcher: 'intellectual',
    hauler: 'melee',
  };

  const viable = allRoles
    .filter((r) => !restrictedSet.has(r))
    .sort((a, b) => pawn.skills[roleSkill[b]] - pawn.skills[roleSkill[a]]);
  const recommendedRoles = viable.length > 0 ? viable.slice(0, 3) : ['researcher'];

  const prioritiesAfterPivot: Partial<Record<RoleType, 0 | 1 | 2 | 3 | 4>> = {};
  for (const r of allRoles) {
    if (recommendedRoles.includes(r)) {
      prioritiesAfterPivot[r] = r === recommendedRoles[0] ? 1 : 2;
    } else if (restrictedSet.has(r)) {
      prioritiesAfterPivot[r] = 0;
    } else {
      prioritiesAfterPivot[r] = 3;
    }
  }

  if (applyToPawn) {
    pawn.priorities ??= {
      doctor: 2,
      cook: 2,
      builder: 2,
      grower: 2,
      miner: 2,
      researcher: 2,
      hauler: 2,
    };
    for (const r of allRoles) {
      const pVal = prioritiesAfterPivot[r] ?? 0;
      pawn.priorities[r] = pVal;
      pawn.roles[r] = pVal > 0;
    }
  }

  const summary = activeImpairments.map((i) => `${i.label} (${i.slot})`).join(', ');
  return {
    ok: true,
    plan: {
      pawnId,
      impairmentSummary: summary,
      restrictedRoles: Array.from(restrictedSet),
      recommendedRoles: recommendedRoles as RoleType[],
      prioritiesAfterPivot,
      rationale: `Pivoted away from ${Array.from(restrictedSet).join(', ')} toward ${recommendedRoles.join(', ')} after permanent ${summary}.`,
    },
  };
}

export function queueProstheticSurgery(
  state: GameState,
  input: {
    pawnId: string;
    impairmentId: string;
    prosthetic: ProstheticKind;
    surgeonId: string;
    sterileRoom?: boolean;
  }
): { ok: boolean; reason?: string; item?: SurgicalQueueItem } {
  const store = getTacticalMedicine17State(state);
  const patient = findLivingColonist(state, input.pawnId);
  const surgeon = findLivingColonist(state, input.surgeonId);
  if (!patient) return { ok: false, reason: 'Patient not found or dead.' };
  if (!surgeon || surgeon.downed || surgeon.id === patient.id) {
    return { ok: false, reason: 'Capable separate surgeon required.' };
  }

  const imp = store.impairments.find((i) => i.id === input.impairmentId && i.pawnId === input.pawnId);
  if (!imp) return { ok: false, reason: 'Matching permanent impairment not found for patient.' };
  if (imp.restoredByProsthetic) return { ok: false, reason: 'Impairment is already restored.' };

  const spec = PROSTHETIC_CATALOG[input.prosthetic];
  if (!spec.validSlots.includes(imp.slot)) {
    return {
      ok: false,
      reason: `Prosthetic ${spec.label} cannot be installed on ${imp.slot} (valid: ${spec.validSlots.join(', ')}).`,
    };
  }
  if (
    store.surgicalQueue.some(
      (q) => q.pawnId === input.pawnId && q.slot === imp.slot && (q.status === 'queued' || q.status === 'in_rehab')
    )
  ) {
    return { ok: false, reason: `A procedure for ${imp.slot} is already queued or in rehabilitation.` };
  }
  if (surgeon.skills.medical < spec.minDoctorSkill) {
    return {
      ok: false,
      reason: `Surgeon medical skill ${surgeon.skills.medical} is below required ${spec.minDoctorSkill}.`,
    };
  }
  if (
    state.resources.steel < spec.steelCost ||
    state.resources.silver < spec.silverCost ||
    state.resources.medicine < spec.medicineCost
  ) {
    return { ok: false, reason: 'Insufficient steel, silver, or medicine for surgical procedure.' };
  }

  state.resources.steel -= spec.steelCost;
  state.resources.silver -= spec.silverCost;
  state.resources.medicine -= spec.medicineCost;

  const skillBonus = (surgeon.skills.medical - spec.minDoctorSkill) * 0.025;
  const sterileBonus = input.sterileRoom ? 0.06 : -0.05;
  const computedRisk = round2(clamp(spec.baseRisk - skillBonus - sterileBonus, 0.02, 0.55));

  const item: SurgicalQueueItem = {
    id: nextId(store, 'surg'),
    pawnId: patient.id,
    impairmentId: imp.id,
    slot: imp.slot,
    prosthetic: input.prosthetic,
    surgeonId: surgeon.id,
    queuedDay: state.day,
    status: 'queued',
    costPaid: { steel: spec.steelCost, silver: spec.silverCost, medicine: spec.medicineCost },
    computedRisk,
    rehabDaysTotal: spec.rehabDays,
    rehabDaysRemaining: spec.rehabDays,
    scheduleNote: `Queued for ${spec.label} (${spec.rehabDays}d post-op rehab).`,
  };
  store.surgicalQueue.push(item);
  return { ok: true, item };
}

export function performQueuedSurgery(
  state: GameState,
  surgeryId: string,
  outcomeRoll = 0.75
): { ok: boolean; succeeded: boolean; reason?: string; item?: SurgicalQueueItem } {
  const store = getTacticalMedicine17State(state);
  const item = store.surgicalQueue.find((q) => q.id === surgeryId);
  if (!item) return { ok: false, succeeded: false, reason: 'Surgical queue item not found.' };
  if (item.status !== 'queued') return { ok: false, succeeded: false, reason: `Surgery is in status ${item.status}.` };

  const patient = findLivingColonist(state, item.pawnId);
  if (!patient) return { ok: false, succeeded: false, reason: 'Patient unavailable.' };

  const roll = clamp(outcomeRoll, 0, 1);
  if (roll < item.computedRisk) {
    item.status = 'failed_complication';
    item.outcomeNote = `Surgical complication occurred (roll ${roll} < risk ${item.computedRisk}); wound requires recovery.`;
    applyPhysiologicalTrauma(state, patient.id, {
      slot: item.slot,
      damageIntegrity: 18,
      bleedingRate: 2.5,
      painDelta: 22,
    });
    return { ok: true, succeeded: false, item };
  }

  item.status = 'in_rehab';
  item.scheduleNote = `Post-op rehabilitation: ${item.rehabDaysRemaining} days light/rest schedule required.`;
  item.outcomeNote = `Implantation succeeded; entering ${item.rehabDaysTotal}-day functional rehab.`;
  patient.schedule = 'leisure';
  patient.medicalRecoveryUntil = state.gameTime + item.rehabDaysTotal * SECONDS_PER_DAY;
  return { ok: true, succeeded: true, item };
}

export function advanceSurgicalRehabilitation(
  state: GameState,
  surgeryId: string,
  daysElapsed: number
): { ok: boolean; completed: boolean; unlockedRoles?: RoleType[]; item?: SurgicalQueueItem; reason?: string } {
  const store = getTacticalMedicine17State(state);
  const item = store.surgicalQueue.find((q) => q.id === surgeryId);
  if (!item) return { ok: false, completed: false, reason: 'Surgery item not found.' };
  if (item.status !== 'in_rehab') return { ok: false, completed: false, reason: 'Surgery is not in rehabilitation.' };
  if (daysElapsed <= 0 || !Number.isFinite(daysElapsed)) {
    return { ok: false, completed: false, reason: 'Days elapsed must be positive.' };
  }

  item.rehabDaysRemaining = Math.max(0, round2(item.rehabDaysRemaining - daysElapsed));
  if (item.rehabDaysRemaining > 0) {
    item.scheduleNote = `Post-op rehabilitation: ${item.rehabDaysRemaining} days remaining.`;
    return { ok: true, completed: false, item };
  }

  item.status = 'completed';
  const spec = PROSTHETIC_CATALOG[item.prosthetic];
  const imp = store.impairments.find((i) => i.id === item.impairmentId);
  if (imp) {
    imp.restoredByProsthetic = item.prosthetic;
    imp.combatPenalty = 0;
  }

  const patient = findLivingColonist(state, item.pawnId);
  const unlockedRoles = [...spec.unlockedRoles];
  if (patient) {
    patient.schedule = 'standard';
    if (item.prosthetic === 'bionic_arm' || item.prosthetic === 'bionic_leg' || item.prosthetic === 'ocular_implant') {
      patient.hasBionic = true;
    }
    patient.priorities ??= {
      doctor: 2,
      cook: 2,
      builder: 2,
      grower: 2,
      miner: 2,
      researcher: 2,
      hauler: 2,
    };
    for (const r of unlockedRoles) {
      patient.roles[r] = true;
      if (patient.priorities[r] === 0) patient.priorities[r] = 2;
    }
  }
  item.scheduleNote = `Rehabilitation complete; restored with ${spec.label}.`;
  item.outcomeNote = `Unlocked renewed roles: ${unlockedRoles.join(', ')}.`;
  return { ok: true, completed: true, unlockedRoles, item };
}

// ============================================================================
// RF-235: Directional Tactical Engagement Resolver
// ============================================================================

export function createArmorLoadout(preset: 'unarmored' | 'miner_suit' | 'flak_vest' | 'heavy_plate'): ArmorLoadout {
  if (preset === 'unarmored') {
    return {
      head: { material: 'none', rating: 0, weightKg: 0 },
      torso: { material: 'cloth', rating: 8, weightKg: 1.0 },
      arms: { material: 'cloth', rating: 6, weightKg: 0.6 },
      legs: { material: 'cloth', rating: 6, weightKg: 0.6 },
    };
  }
  if (preset === 'miner_suit') {
    return {
      head: { material: 'miner_rig', rating: 42, weightKg: 2.2 },
      torso: { material: 'miner_rig', rating: 44, weightKg: 4.0 },
      arms: { material: 'leather', rating: 22, weightKg: 1.4 },
      legs: { material: 'miner_rig', rating: 36, weightKg: 2.4 },
    };
  }
  if (preset === 'flak_vest') {
    return {
      head: { material: 'leather', rating: 20, weightKg: 1.0 },
      torso: { material: 'composite', rating: 74, weightKg: 4.2 },
      arms: { material: 'leather', rating: 24, weightKg: 1.3 },
      legs: { material: 'leather', rating: 24, weightKg: 1.5 },
    };
  }
  return {
    head: { material: 'steel_plate', rating: 65, weightKg: 3.0 },
    torso: { material: 'steel_plate', rating: 78, weightKg: 7.0 },
    arms: { material: 'steel_plate', rating: 58, weightKg: 3.0 },
    legs: { material: 'steel_plate', rating: 60, weightKg: 3.5 },
  };
}

function selectHitZone(zoneRoll: number, isMelee: boolean, attackAngle: AttackAngle): BodyPartSlot {
  const r = clamp(zoneRoll, 0, 0.9999);
  if (attackAngle === 'rear') {
    if (r < 0.56) return 'torso';
    if (r < 0.68) return 'head';
    if (r < 0.78) return 'left_arm';
    if (r < 0.88) return 'right_arm';
    if (r < 0.94) return 'left_leg';
    return 'right_leg';
  }
  if (isMelee) {
    if (r < 0.36) return 'torso';
    if (r < 0.52) return 'left_arm';
    if (r < 0.68) return 'right_arm';
    if (r < 0.8) return 'head';
    if (r < 0.9) return 'left_leg';
    return 'right_leg';
  }
  if (r < 0.44) return 'torso';
  if (r < 0.56) return 'head';
  if (r < 0.67) return 'left_arm';
  if (r < 0.78) return 'right_arm';
  if (r < 0.89) return 'left_leg';
  return 'right_leg';
}

function getZoneArmor(loadout: ArmorLoadout, slot: BodyPartSlot): ArmorZoneSpec {
  if (slot === 'head') return loadout.head;
  if (slot === 'torso') return loadout.torso;
  if (slot === 'left_arm' || slot === 'right_arm') return loadout.arms;
  return loadout.legs;
}

export function resolveDirectionalEngagement(input: EngagementInput): EngagementResolution {
  const weaponDef = WEAPONS[input.weapon];
  const isMelee = weaponDef.melee;
  const maxRange = isMelee ? Math.max(1.5, weaponDef.range) : weaponDef.range + (input.elevationDelta && input.elevationDelta > 0 ? Math.min(3, input.elevationDelta * 0.25) : 0);
  const inRange = input.distance <= maxRange && input.distance >= 0;

  const defenderWeight =
    input.defenderEncumbranceKg ??
    input.defenderArmor.head.weightKg +
      input.defenderArmor.torso.weightKg +
      input.defenderArmor.arms.weightKg +
      input.defenderArmor.legs.weightKg;
  const attackerWeight = input.attackerEncumbranceKg ?? 4;

  const attackerEncumbrancePenalty = round2(Math.max(0, (attackerWeight - 10) * 0.015));
  const defenderDodgePenalty = round2(Math.max(0, (defenderWeight - 8) * 0.014));

  // Cover ONLY protects if the attack comes from the protected angle AND is not melee!
  const coverProtected = !isMelee && input.attackAngle === input.coverFacesAngle;
  const partialFlankCover = !isMelee && input.attackAngle === 'flank' && input.coverFacesAngle === 'front';
  const effectiveCover = round2(
    coverProtected
      ? clamp(input.defenderCoverRating, 0, 0.85)
      : partialFlankCover
        ? clamp(input.defenderCoverRating * 0.25, 0, 0.25)
        : 0
  );

  const elevationAccuracyBonus = round2(clamp((input.elevationDelta ?? 0) * 0.012, -0.14, 0.16));

  if (!inRange) {
    return {
      inRange: false,
      isMelee,
      attackAngle: input.attackAngle,
      effectiveCover,
      hitChance: 0,
      didHit: false,
      hitZone: 'torso',
      armorMaterial: input.defenderArmor.torso.material,
      armorRating: input.defenderArmor.torso.rating,
      penetrationRatio: 0,
      rawDamage: weaponDef.damage,
      armorMitigated: 0,
      finalDamage: 0,
      bleedingAdded: 0,
      attackerEncumbrancePenalty,
      defenderDodgePenalty,
      elevationAccuracyBonus,
      summary: `Target out of ${weaponDef.name} range (${round2(input.distance)} > ${round2(maxRange)}).`,
    };
  }

  const skillFactor = 0.72 + clamp(input.attackerSkill, 0, 20) * 0.022;
  const physMult = input.attackerPhysiology
    ? isMelee
      ? input.attackerPhysiology.meleeEfficiencyMult
      : input.attackerPhysiology.shootingAccuracyMult
    : 1.0;

  // Range curve: long-range rifles suffer slightly at point-blank; ranged drops near max range
  let rangeMod = 1.0;
  if (!isMelee) {
    const ratio = input.distance / Math.max(1, maxRange);
    if (input.weapon === 'rifle' && input.distance < 2.2) rangeMod = 0.78;
    else rangeMod = clamp(1.06 - ratio * 0.28, 0.65, 1.05);
  }

  const flankBonus = input.attackAngle === 'rear' ? 0.16 : input.attackAngle === 'flank' ? 0.08 : 0;
  const rawHitChance =
    weaponDef.accuracy * skillFactor * physMult * rangeMod * (1 - effectiveCover * 0.78) +
    flankBonus +
    elevationAccuracyBonus +
    defenderDodgePenalty -
    attackerEncumbrancePenalty;

  const hitChance = round2(clamp(rawHitChance, 0.05, 0.98));
  const didHit = clamp(input.hitRoll ?? 0.45, 0, 1) <= hitChance;

  const hitZone = selectHitZone(input.zoneRoll ?? 0.25, isMelee, input.attackAngle);
  const zoneArmor = getZoneArmor(input.defenderArmor, hitZone);
  const matProfile = ARMOR_MATERIAL_RESISTANCE[zoneArmor.material];
  const weaponAp = WEAPON_ARMOR_PENETRATION[input.weapon];

  // Flanking/rear hits bypass part of frontal plate seams
  const angleArmorScale = input.attackAngle === 'rear' ? 0.72 : input.attackAngle === 'flank' ? 0.86 : 1.0;
  const materialBase = weaponAp.blunt ? matProfile.bluntResist : matProfile.sharpResist;
  const effectiveArmor = Math.max(0, ((zoneArmor.rating * 0.6 + materialBase * 0.4) * angleArmorScale) - weaponAp.ap);
  const mitigationFraction = clamp(effectiveArmor / 100, 0, 0.82);
  const penetrationRatio = round2(1 - mitigationFraction);

  const angleDmgMult = input.attackAngle === 'rear' ? 1.2 : input.attackAngle === 'flank' ? 1.08 : 1.0;
  const rawDamage = round2(weaponDef.damage * angleDmgMult * (hitZone === 'head' ? 1.25 : 1.0));
  const finalDamage = didHit ? round2(Math.max(1, rawDamage * penetrationRatio)) : 0;
  const armorMitigated = didHit ? round2(Math.max(0, rawDamage - finalDamage)) : 0;
  const bleedingAdded = didHit && !weaponAp.blunt ? round2(finalDamage * 0.14) : 0;

  return {
    inRange: true,
    isMelee,
    attackAngle: input.attackAngle,
    effectiveCover,
    hitChance,
    didHit,
    hitZone,
    armorMaterial: zoneArmor.material,
    armorRating: zoneArmor.rating,
    penetrationRatio,
    rawDamage,
    armorMitigated,
    finalDamage,
    bleedingAdded,
    attackerEncumbrancePenalty,
    defenderDodgePenalty,
    elevationAccuracyBonus,
    summary: didHit
      ? `${weaponDef.name} (${input.attackAngle}) hit ${hitZone} through ${zoneArmor.material} for ${finalDamage} dmg (mitigated ${armorMitigated}).`
      : `${weaponDef.name} (${input.attackAngle}) missed (hitChance ${Math.round(hitChance * 100)}%, cover ${Math.round(effectiveCover * 100)}%).`,
  };
}

// ============================================================================
// RF-236: Adaptive Enemy Tactics (Non-Omniscient)
// ============================================================================

export function recordEnemyScoutObservation(
  state: GameState,
  input: {
    factionId: FactionId;
    flank: CardinalFlank;
    observedProfile: FortificationProfile;
    observedTurrets: number;
    observedCoverScore: number;
    casualtiesSufferedHere?: number;
    scoutEscaped: boolean;
  }
): { ok: boolean; recorded: boolean; reason?: string } {
  if (!input.scoutEscaped) {
    // Non-omniscient invariant: if no scout/raider escaped to report back, enemy faction learns NOTHING!
    return { ok: true, recorded: false, reason: 'Scout did not escape; enemy faction gained no intelligence.' };
  }
  const store = getTacticalMedicine17State(state);
  const mem = (store.enemyMemory[input.factionId] ??= {
    factionId: input.factionId,
    observedFlanks: {},
    consecutiveSameFortHits: 0,
  });
  const prev = mem.observedFlanks[input.flank];
  mem.observedFlanks[input.flank] = {
    flank: input.flank,
    observedProfile: input.observedProfile,
    observedTurrets: nonNegInt(input.observedTurrets),
    observedCoverScore: clamp(input.observedCoverScore, 0, 1),
    lastScoutedDay: state.day,
    casualtiesSufferedHere: (prev?.casualtiesSufferedHere ?? 0) + nonNegInt(input.casualtiesSufferedHere),
    timesAttacked: (prev?.timesAttacked ?? 0) + (input.casualtiesSufferedHere !== undefined ? 1 : 0),
  };
  return { ok: true, recorded: true };
}

export function planAdaptiveEnemyRaid(
  state: GameState,
  factionId: FactionId,
  defaultEntryFlank: CardinalFlank = 'W'
): {
  targetFlank: CardinalFlank;
  plan: EnemyTacticPlan;
  usedObservedIntelOnly: boolean;
  reason: string;
  playerCue: ActionableIntelCue;
} {
  const store = getTacticalMedicine17State(state);
  const mem = (store.enemyMemory[factionId] ??= {
    factionId,
    observedFlanks: {},
    consecutiveSameFortHits: 0,
  });

  const knownFlanks = FLANKS.map((f) => mem.observedFlanks[f]).filter(
    (x): x is ObservedFlankIntel => Boolean(x)
  );

  let targetFlank: CardinalFlank = defaultEntryFlank;
  let plan: EnemyTacticPlan = 'frontal_probe';
  let reason = 'No prior scout intelligence; launching standard frontal probe.';

  if (knownFlanks.length > 0) {
    // Prefer an observed open_lane if known
    const openFlank = knownFlanks.find((k) => k.observedProfile === 'open_lane');
    const heavilyFortifiedLast = mem.lastTargetFlank ? mem.observedFlanks[mem.lastTargetFlank] : undefined;

    if (openFlank) {
      targetFlank = openFlank.flank;
      plan = mem.lastTargetFlank && openFlank.flank !== mem.lastTargetFlank ? 'flank_switch' : 'frontal_probe';
      reason = `Scouts identified open lane on flank ${openFlank.flank}.`;
    } else if (heavilyFortifiedLast && heavilyFortifiedLast.casualtiesSufferedHere >= 2) {
      // Switch away from bloody fortified flank to an unobserved or weaker flank, or adapt tactics against the same fortress
      const alternative = FLANKS.find((f) => f !== heavilyFortifiedLast.flank && !mem.observedFlanks[f]) ??
        knownFlanks
          .filter((k) => k.flank !== heavilyFortifiedLast.flank)
          .sort((a, b) => a.observedCoverScore - b.observedCoverScore)[0]?.flank;

      if (alternative && heavilyFortifiedLast.observedProfile !== 'stone_wall_ring') {
        targetFlank = alternative;
        plan = 'flank_switch';
        reason = `Previous assault on ${heavilyFortifiedLast.flank} (${heavilyFortifiedLast.observedProfile}) took ${heavilyFortifiedLast.casualtiesSufferedHere} casualties; switching to ${alternative}.`;
      } else if (heavilyFortifiedLast.observedProfile === 'stone_wall_ring') {
        targetFlank = heavilyFortifiedLast.flank;
        plan = 'sapper_breach';
        reason = `Observed stone wall ring on ${heavilyFortifiedLast.flank}; deploying sappers to breach perimeter.`;
      } else if (heavilyFortifiedLast.observedProfile === 'turret_nest') {
        targetFlank = heavilyFortifiedLast.flank;
        plan = 'smoke_suppress';
        reason = `Observed turret nest (${heavilyFortifiedLast.observedTurrets} turrets) on ${heavilyFortifiedLast.flank}; deploying smoke suppression.`;
      } else {
        targetFlank = heavilyFortifiedLast.flank;
        plan = 'siege_standoff';
        reason = `Observed killbox/fortress on ${heavilyFortifiedLast.flank}; shifting to standoff siege bombardment.`;
      }
    } else {
      // Single observed profile adaptation
      const primary = knownFlanks[0];
      targetFlank = primary.flank;
      if (primary.observedProfile === 'turret_nest') {
        plan = 'smoke_suppress';
        reason = `Observed turret nest on ${primary.flank}; suppressing turrets with smoke.`;
      } else if (primary.observedProfile === 'stone_wall_ring') {
        plan = 'sapper_breach';
        reason = `Observed stone walls on ${primary.flank}; bringing sapper charges.`;
      } else if (primary.observedProfile === 'killbox_choke') {
        const alt = FLANKS.find((f) => f !== primary.flank) ?? primary.flank;
        targetFlank = alt;
        plan = 'flank_switch';
        reason = `Observed killbox choke on ${primary.flank}; bypassing via flank ${alt}.`;
      } else {
        plan = 'frontal_probe';
        reason = `Observed light cover (${primary.observedProfile}) on ${primary.flank}; probing defenses.`;
      }
    }
  }

  const prevFlank = mem.lastTargetFlank;
  mem.consecutiveSameFortHits = prevFlank === targetFlank ? mem.consecutiveSameFortHits + 1 : 1;
  mem.lastTargetFlank = targetFlank;
  mem.lastPlanUsed = plan;

  const recommendedActionMap: Record<EnemyTacticPlan, string> = {
    frontal_probe: `Post watch squad behind cover on ${targetFlank} flank.`,
    flank_switch: `Shift reserve defenders and lay sandbags on ${targetFlank} flank.`,
    sapper_breach: `Prepare mobile interceptors behind ${targetFlank} perimeter walls.`,
    smoke_suppress: `Position melee/short-range guards to protect ${targetFlank} turrets.`,
    siege_standoff: `Prepare counter-battery mortar or sally squad on ${targetFlank} approach.`,
  };

  const playerCue: ActionableIntelCue = {
    id: nextId(store, 'cue'),
    day: state.day,
    factionId,
    observedFlank: knownFlanks[0]?.flank ?? defaultEntryFlank,
    predictedCounterFlank: targetFlank,
    predictedPlan: plan,
    cueText: `${factionId} reconnaissance signals ${plan.replace('_', ' ')} toward ${targetFlank} flank.`,
    recommendedAction: recommendedActionMap[plan],
  };
  store.intelCues.push(playerCue);
  if (store.intelCues.length > 16) store.intelCues = store.intelCues.slice(-16);

  return {
    targetFlank,
    plan,
    usedObservedIntelOnly: true,
    reason,
    playerCue,
  };
}

// ============================================================================
// RF-259: Squad Command, Patrol Roster, Readiness, Morale & Retreat/Surrender
// ============================================================================

export function computeSquadReadiness(state: GameState, memberIds: string[], commanderId: string): number {
  const members = memberIds
    .map((id) => state.pawns.find((p) => p.id === id))
    .filter((p): p is Pawn => isEligibleAdultFighter(state, p));
  if (members.length === 0) return 0;

  let sum = 0;
  for (const p of members) {
    const w = WEAPONS[p.weapon];
    const weaponScore = w?.melee ? 22 : w?.id === 'charge_rifle' ? 42 : w?.id === 'rifle' ? 38 : 30;
    const armorScore = p.hasArmor ? 20 : 6;
    const vitalsScore = ((p.hp / Math.max(1, p.maxHp)) * 20) + (p.rest >= 40 && p.food >= 35 ? 18 : 6);
    sum += Math.min(100, weaponScore + armorScore + vitalsScore);
  }
  const commander = state.pawns.find((p) => p.id === commanderId);
  const cmdBonus = isEligibleAdultFighter(state, commander) ? Math.min(10, (commander.skills.intellectual + commander.skills.shooting) * 0.4) : -12;
  return clamp(Math.round(sum / members.length + cmdBonus), 0, 100);
}

export function createTacticalSquad(
  state: GameState,
  input: {
    name: string;
    commanderId: string;
    deputyId?: string;
    memberIds: string[];
    patrolFlank: CardinalFlank;
    patrolShift?: 'day' | 'night' | 'rotating';
  }
): { ok: boolean; reason?: string; squad?: TacticalSquad } {
  const commander = state.pawns.find((p) => p.id === input.commanderId);
  if (!isEligibleAdultFighter(state, commander)) {
    return { ok: false, reason: 'Commander must be a healthy adult colonist at camp.' };
  }
  const uniqueMembers = Array.from(new Set([input.commanderId, ...input.memberIds]));
  for (const mid of uniqueMembers) {
    const m = state.pawns.find((p) => p.id === mid);
    if (!isEligibleAdultFighter(state, m)) {
      return { ok: false, reason: `Squad member ${mid} is ineligible (dead, downed, youth, or away).` };
    }
  }
  if (input.deputyId && !uniqueMembers.includes(input.deputyId)) {
    return { ok: false, reason: 'Deputy commander must be a member of the squad.' };
  }

  const store = getTacticalMedicine17State(state);
  const readinessScore = computeSquadReadiness(state, uniqueMembers, input.commanderId);
  const squad: TacticalSquad = {
    id: nextId(store, 'sqd'),
    name: input.name,
    commanderId: input.commanderId,
    deputyId: input.deputyId ?? uniqueMembers.find((id) => id !== input.commanderId),
    memberIds: uniqueMembers,
    patrolFlank: input.patrolFlank,
    patrolShift: input.patrolShift ?? 'rotating',
    readinessScore,
    morale: clamp(Math.round(58 + readinessScore * 0.3), 20, 100),
    routeSecurity: clamp(Math.round(55 + uniqueMembers.length * 7), 15, 100),
    engaged: false,
    lastDecision: 'hold',
    captivesCount: 0,
    aftermathHistory: [],
  };
  store.squads.push(squad);
  return { ok: true, squad };
}

export function updateSquadCommandAndMorale(
  state: GameState,
  squadId: string,
  events: { casualtiesTaken?: number; enemiesRouted?: number; engaged?: boolean; outnumberedRatio?: number }
): { ok: boolean; commanderReplaced: boolean; newCommanderId?: string; squad?: TacticalSquad; reason?: string } {
  const store = getTacticalMedicine17State(state);
  const squad = store.squads.find((q) => q.id === squadId);
  if (!squad) return { ok: false, commanderReplaced: false, reason: 'Squad not found.' };

  if (events.engaged !== undefined) squad.engaged = events.engaged;
  let commanderReplaced = false;
  const cmd = state.pawns.find((p) => p.id === squad.commanderId);
  if (!isEligibleAdultFighter(state, cmd)) {
    const successor =
      (squad.deputyId && isEligibleAdultFighter(state, state.pawns.find((p) => p.id === squad.deputyId))
        ? squad.deputyId
        : squad.memberIds.find((id) => id !== squad.commanderId && isEligibleAdultFighter(state, state.pawns.find((p) => p.id === id))));
    if (successor) {
      squad.commanderId = successor;
      squad.deputyId = squad.memberIds.find((id) => id !== successor && isEligibleAdultFighter(state, state.pawns.find((p) => p.id === id)));
      commanderReplaced = true;
      squad.morale = clamp(squad.morale - 14, 0, 100);
    } else {
      squad.morale = clamp(squad.morale - 28, 0, 100);
    }
  }

  const casualties = nonNegInt(events.casualtiesTaken);
  const routed = nonNegInt(events.enemiesRouted);
  const outnumbered = Math.max(0, (events.outnumberedRatio ?? 1) - 1);
  squad.morale = clamp(
    Math.round(squad.morale - casualties * 12 + routed * 8 - outnumbered * 10),
    0,
    100
  );
  squad.readinessScore = computeSquadReadiness(state, squad.memberIds, squad.commanderId);

  return { ok: true, commanderReplaced, newCommanderId: squad.commanderId, squad };
}

export function executeSquadDecision(
  state: GameState,
  squadId: string,
  decision: SquadDecision
): {
  ok: boolean;
  reason?: string;
  recoverySilverCost?: number;
  recoveryMedicineCost?: number;
  routeSecurityDelta?: number;
  squad?: TacticalSquad;
} {
  const store = getTacticalMedicine17State(state);
  const squad = store.squads.find((q) => q.id === squadId);
  if (!squad) return { ok: false, reason: 'Squad not found.' };
  if ((decision === 'fighting_retreat' || decision === 'surrender') && !squad.engaged) {
    return { ok: false, reason: `Cannot order ${decision} when squad is not engaged.` };
  }

  let recoverySilverCost = 0;
  let recoveryMedicineCost = 0;
  let routeSecurityDelta = 0;
  let moraleDelta = 0;
  let summary = '';

  if (decision === 'hold') {
    routeSecurityDelta = 4;
    moraleDelta = 2;
    summary = `${squad.name} held defensive line on ${squad.patrolFlank} flank.`;
  } else if (decision === 'advance') {
    if (squad.morale < 30) {
      return { ok: false, reason: 'Squad morale too low (<30) to execute an advance order.' };
    }
    routeSecurityDelta = 10;
    moraleDelta = 6;
    summary = `${squad.name} pushed forward to secure ${squad.patrolFlank} corridor.`;
  } else if (decision === 'fighting_retreat') {
    recoverySilverCost = 20;
    recoveryMedicineCost = 1;
    routeSecurityDelta = -16;
    moraleDelta = -10;
    squad.engaged = false;
    summary = `${squad.name} executed fighting retreat: lives preserved, flank route security dropped.`;
  } else if (decision === 'surrender') {
    const activeMembers = squad.memberIds.filter((id) =>
      isEligibleAdultFighter(state, state.pawns.find((p) => p.id === id))
    );
    const ransomSilver = Math.max(60, activeMembers.length * 45);
    recoverySilverCost = ransomSilver;
    recoveryMedicineCost = 2;
    routeSecurityDelta = -34;
    moraleDelta = -26;
    squad.captivesCount += Math.max(1, Math.min(2, activeMembers.length));
    squad.engaged = false;
    // Surrender incurs real immediate silver tribute or ransom debt and drops flank security
    state.resources.silver = Math.max(0, state.resources.silver - Math.min(state.resources.silver, Math.round(ransomSilver * 0.5)));
    summary = `${squad.name} surrendered: ${squad.captivesCount} captive(s) require ${ransomSilver} silver recovery; route security collapsed.`;
  }

  squad.lastDecision = decision;
  squad.routeSecurity = clamp(squad.routeSecurity + routeSecurityDelta, 0, 100);
  squad.morale = clamp(squad.morale + moraleDelta, 0, 100);
  squad.aftermathHistory.push({
    day: state.day,
    decision,
    recoverySilverCost,
    recoveryMedicineCost,
    routeSecurityDelta,
    moraleDelta,
    summary,
  });

  return {
    ok: true,
    recoverySilverCost,
    recoveryMedicineCost,
    routeSecurityDelta,
    squad,
  };
}

// ============================================================================
// RF-270: Elevation, Siege Approach Paths & Allied Aid Requests
// ============================================================================

export function registerSiegeApproachPath(
  state: GameState,
  input: {
    flank: CardinalFlank;
    attackerFactionId: FactionId;
    attackerElevationM: number;
    defenderElevationM: number;
    approachDistance: number;
    siegeArtilleryCount: number;
  }
): { ok: boolean; path?: SiegeApproachPath; reason?: string } {
  if (input.approachDistance <= 0 || !Number.isFinite(input.approachDistance)) {
    return { ok: false, reason: 'Approach distance must be positive.' };
  }
  const store = getTacticalMedicine17State(state);
  const elevAdv = input.attackerElevationM - input.defenderElevationM;
  const pressureLevel = clamp(
    Math.round(35 + input.siegeArtilleryCount * 16 + elevAdv * 1.8 - input.approachDistance * 0.4),
    15,
    100
  );
  const path: SiegeApproachPath = {
    id: nextId(store, 'siege'),
    flank: input.flank,
    attackerFactionId: input.attackerFactionId,
    attackerElevationM: input.attackerElevationM,
    defenderElevationM: input.defenderElevationM,
    approachDistance: input.approachDistance,
    siegeArtilleryCount: nonNegInt(input.siegeArtilleryCount),
    active: true,
    pressureLevel,
  };
  store.siegePaths.push(path);
  return { ok: true, path };
}

export function applySiegeCounterTactic(
  state: GameState,
  siegePathId: string,
  tactic: SiegeCounterTactic,
  options: { defenderMortars?: number; squadReadiness?: number; overheadCover?: boolean } = {}
): {
  ok: boolean;
  effectiveness?: number;
  pressureAfter?: number;
  elevationAdvantageM?: number;
  path?: SiegeApproachPath;
  reason?: string;
} {
  const store = getTacticalMedicine17State(state);
  const path = store.siegePaths.find((s) => s.id === siegePathId);
  if (!path || !path.active) return { ok: false, reason: 'Active siege approach path not found.' };

  const elevationAdvantageM = path.defenderElevationM - path.attackerElevationM;
  const mortars = nonNegInt(options.defenderMortars);
  const readiness = clamp(options.squadReadiness ?? 65, 0, 100);

  let effectiveness = 0;
  if (tactic === 'counter_battery') {
    if (mortars < 1) {
      return { ok: false, reason: 'Counter-battery tactic requires at least one operational defender mortar.' };
    }
    effectiveness = clamp(Math.round(52 + mortars * 14 + elevationAdvantageM * 2.2), 20, 96);
  } else if (tactic === 'high_ground_overwatch') {
    effectiveness = clamp(Math.round(40 + elevationAdvantageM * 4.5 + readiness * 0.3), 10, 95);
  } else if (tactic === 'sally_flank_raid') {
    // Uphill sally is harder; downhill/level sally is much stronger
    effectiveness = clamp(Math.round(38 + readiness * 0.45 + elevationAdvantageM * 2.0 - path.approachDistance * 0.4), 12, 92);
  } else {
    effectiveness = clamp(Math.round(35 + (options.overheadCover ? 32 : 8)), 15, 85);
  }

  path.selectedCounterTactic = tactic;
  path.counterEffectiveness = effectiveness;
  path.pressureLevel = clamp(Math.round(path.pressureLevel - effectiveness * 0.55), 5, 100);
  return {
    ok: true,
    effectiveness,
    pressureAfter: path.pressureLevel,
    elevationAdvantageM,
    path,
  };
}

export function requestAlliedMilitaryAid(
  state: GameState,
  input: {
    allyFactionId: FactionId;
    channel: AidChannel;
    hasRadioPower?: boolean;
    messengerId?: string;
    routeRisk?: number; // 0..1
  }
): { ok: boolean; reason?: string; request?: AlliedAidRequest } {
  const faction = (state.factions ?? []).find((f) => f.id === input.allyFactionId);
  if (!faction) return { ok: false, reason: `Faction ${input.allyFactionId} not found.` };
  if (faction.goodwill < 20) {
    return {
      ok: false,
      reason: `Goodwill with ${faction.name} (${faction.goodwill}) is below treaty aid threshold (20).`,
    };
  }

  if (input.channel === 'radio') {
    const powered = input.hasRadioPower ?? Boolean(state.research.unlocked.electricity);
    if (!powered) {
      return { ok: false, reason: 'Radio aid request requires powered communications / Electricity tech.' };
    }
  } else {
    const runner = input.messengerId ? state.pawns.find((p) => p.id === input.messengerId) : undefined;
    if (!isEligibleAdultFighter(state, runner)) {
      return { ok: false, reason: 'Messenger aid request requires an eligible living adult runner.' };
    }
  }

  const store = getTacticalMedicine17State(state);
  const routeRisk = clamp(input.routeRisk ?? (input.channel === 'radio' ? 0.05 : 0.25), 0, 0.9);
  const etaDays = input.channel === 'radio' ? 1 : 3;
  const promisedReinforcements = clamp(Math.round(2 + faction.goodwill / 25 + faction.strength * 0.3), 2, 8);
  const favorDebtIncurred = Math.round(promisedReinforcements * 12);

  // Calling in military aid consumes goodwill / creates diplomatic reciprocity debt
  faction.goodwill = clamp(faction.goodwill - 8, -100, 100);

  const request: AlliedAidRequest = {
    id: nextId(store, 'aid'),
    allyFactionId: input.allyFactionId,
    channel: input.channel,
    requestedDay: state.day,
    etaDays,
    arrivesOnDay: state.day + etaDays,
    status: 'en_route',
    promisedReinforcements,
    favorDebtIncurred,
    messengerId: input.messengerId,
    routeRisk,
    summary: `${faction.name} dispatched ${promisedReinforcements} troops via ${input.channel} (ETA ${etaDays}d, favor debt ${favorDebtIncurred}).`,
  };
  store.aidRequests.push(request);
  return { ok: true, request };
}

export function advanceAlliedAidRequests(
  state: GameState,
  interceptionRoll = 0.85
): AlliedAidRequest[] {
  const store = getTacticalMedicine17State(state);
  const updated: AlliedAidRequest[] = [];
  for (const req of store.aidRequests) {
    if (req.status !== 'en_route') continue;
    if (state.day < req.arrivesOnDay) continue;
    if (req.channel === 'messenger' && clamp(interceptionRoll, 0, 1) < req.routeRisk) {
      req.status = 'intercepted';
      req.summary = `Messenger to ${req.allyFactionId} was intercepted along high-risk route.`;
    } else {
      req.status = 'arrived';
      req.summary = `${req.promisedReinforcements} allied troops from ${req.allyFactionId} arrived on day ${state.day}.`;
    }
    updated.push(req);
  }
  return updated;
}

// ============================================================================
// RF-274: Regional Outposts & Small-Detachment Survival Reversion
// ============================================================================

export function establishRegionalOutpost(
  state: GameState,
  input: {
    name: string;
    regionId: string;
    garrisonIds: string[];
    controllingFactionHint?: FactionId;
    fortificationScore?: number;
    supplyDays?: number;
  }
): { ok: boolean; reason?: string; outpost?: RegionalOutpost } {
  if (!input.regionId.trim()) return { ok: false, reason: 'Region ID is required.' };
  const validGarrison = input.garrisonIds.filter((id) => isEligibleAdultFighter(state, state.pawns.find((p) => p.id === id)));
  if (validGarrison.length === 0) {
    return { ok: false, reason: 'Outpost requires at least one healthy adult colonist in garrison.' };
  }

  const store = getTacticalMedicine17State(state);
  const outpost: RegionalOutpost = {
    id: nextId(store, 'outpost'),
    name: input.name,
    regionId: input.regionId,
    controllingFactionHint: input.controllingFactionHint,
    garrisonIds: Array.from(new Set(validGarrison)),
    fortificationScore: clamp(input.fortificationScore ?? 35, 0, 100),
    supplyDays: clamp(input.supplyDays ?? 6, 1, 60),
    establishedDay: state.day,
    posture: 'garrison_alert',
    demandRecords: [],
  };
  store.outposts.push(outpost);
  return { ok: true, outpost };
}

export function evaluateRegionalFactionDemand(
  state: GameState,
  regionId: string,
  factionId: FactionId,
  baseTributeSilver = 120
): {
  factionId: FactionId;
  regionId: string;
  hasLocalOutpost: boolean;
  demandType: 'tribute' | 'withdrawal_ultimatum' | 'trade_tariff' | 'allied_discount';
  adjustedSilver: number;
  reason: string;
} {
  const store = getTacticalMedicine17State(state);
  const faction = (state.factions ?? []).find((f) => f.id === factionId);
  const goodwill = faction?.goodwill ?? 0;
  const outpost = store.outposts.find((o) => o.regionId === regionId);

  if (!outpost) {
    return {
      factionId,
      regionId,
      hasLocalOutpost: false,
      demandType: 'tribute',
      adjustedSilver: baseTributeSilver,
      reason: `No colony outpost in ${regionId}; standard external demand applies.`,
    };
  }

  let demandType: 'tribute' | 'withdrawal_ultimatum' | 'trade_tariff' | 'allied_discount';
  let adjustedSilver = baseTributeSilver;
  let reason = '';

  if (goodwill >= 25) {
    demandType = 'allied_discount';
    adjustedSilver = Math.max(0, Math.round(baseTributeSilver * (0.55 - outpost.fortificationScore * 0.002)));
    reason = `Allied outpost "${outpost.name}" in ${regionId} secures mutual patrol discount.`;
  } else if (outpost.controllingFactionHint === factionId && goodwill < 0) {
    demandType = 'withdrawal_ultimatum';
    adjustedSilver = Math.round(baseTributeSilver * (1.45 - outpost.fortificationScore * 0.004));
    reason = `Outpost "${outpost.name}" sits inside ${factionId}'s claimed corridor in ${regionId}, escalating demand to withdrawal/tribute ultimatum.`;
  } else if (goodwill < -15) {
    demandType = 'tribute';
    // Stronger fortification deters bandit extortion
    adjustedSilver = Math.max(30, Math.round(baseTributeSilver * (1.15 - outpost.fortificationScore * 0.006)));
    reason = `Fortified outpost "${outpost.name}" (fort ${outpost.fortificationScore}) alters hostile tribute demand in ${regionId}.`;
  } else {
    demandType = 'trade_tariff';
    adjustedSilver = Math.max(20, Math.round(baseTributeSilver * 0.8));
    reason = `Neutral outpost "${outpost.name}" converts raw extortion into structured regional trade tariff.`;
  }

  outpost.demandRecords.push({
    day: state.day,
    factionId,
    demandType,
    silverAmount: adjustedSilver,
    reason,
  });
  return {
    factionId,
    regionId,
    hasLocalOutpost: true,
    demandType,
    adjustedSilver,
    reason,
  };
}

export function evaluateDetachmentSurvivalReversion(
  state: GameState,
  outpostId: string,
  activeThreatPresent: boolean
): {
  ok: boolean;
  revertedToSurvival: boolean;
  ableCount: number;
  posture?: 'garrison_alert' | 'survival_first';
  reason?: string;
} {
  const store = getTacticalMedicine17State(state);
  const outpost = store.outposts.find((o) => o.id === outpostId);
  if (!outpost) return { ok: false, revertedToSurvival: false, ableCount: 0, reason: 'Outpost not found.' };

  const ablePawns = outpost.garrisonIds
    .map((id) => state.pawns.find((p) => p.id === id))
    .filter((p): p is Pawn => Boolean(p && p.faction === 'colony' && !p.dead && !p.downed));

  // Small detachment (<= 3 able) with no active immediate threat cleanly reverts to survival-first work priorities!
  const shouldRevert = !activeThreatPresent && (ablePawns.length <= 3 || outpost.supplyDays <= 2);
  if (shouldRevert) {
    outpost.posture = 'survival_first';
    outpost.lastPriorityRevertDay = state.day;
    for (const p of ablePawns) {
      p.drafted = false;
      p.priorities ??= {
        doctor: 2,
        cook: 2,
        builder: 2,
        grower: 2,
        miner: 3,
        researcher: 3,
        hauler: 3,
      };
      p.roles.doctor = true;
      p.roles.cook = true;
      p.roles.grower = true;
      p.roles.builder = true;
      p.priorities.doctor = 1;
      p.priorities.cook = 1;
      p.priorities.grower = 2;
      p.priorities.builder = 2;
      if (p.job.type === 'attack') {
        p.job = { type: 'idle', label: 'Reverted to survival work' };
      }
    }
    return {
      ok: true,
      revertedToSurvival: true,
      ableCount: ablePawns.length,
      posture: outpost.posture,
      reason: `Small detachment (${ablePawns.length} able) cleanly reverted from combat alert to survival-first priorities.`,
    };
  }

  outpost.posture = 'garrison_alert';
  return {
    ok: true,
    revertedToSurvival: false,
    ableCount: ablePawns.length,
    posture: outpost.posture,
    reason: activeThreatPresent
      ? 'Active threat persists; maintaining garrison alert.'
      : `Large well-supplied garrison (${ablePawns.length} able, ${outpost.supplyDays}d supply) maintains watch posture.`,
  };
}

// ============================================================================
// Compact Save / Reload Serialization (Corrupt-Payload Safe)
// ============================================================================

export function serializeTacticalMedicine17(state: GameState): string {
  const store = getTacticalMedicine17State(state);
  return JSON.stringify(store);
}

function isFlank(v: unknown): v is CardinalFlank {
  return v === 'N' || v === 'S' || v === 'E' || v === 'W';
}

function isCrisisTier(v: unknown): v is CrisisTier {
  return v === 'auto_low_cost' || v === 'ask_me' || v === 'manual_order';
}

function isCrisisStatus(v: unknown): v is CrisisStatus {
  return v === 'active' || v === 'resolved' || v === 'expired_fallback' || v === 'cancelled';
}

function isRaidArchetype(v: unknown): v is RaidArchetype {
  return (
    v === 'skirmish' ||
    v === 'flank_assault' ||
    v === 'sapper_breach' ||
    v === 'siege_shelling' ||
    v === 'wildlife_pack' ||
    v === 'tribunal_probe'
  );
}

function isBodySlot(v: unknown): v is BodyPartSlot {
  return (
    v === 'head' ||
    v === 'torso' ||
    v === 'left_arm' ||
    v === 'right_arm' ||
    v === 'left_leg' ||
    v === 'right_leg'
  );
}

function isEtiology(v: unknown): v is IllnessEtiology {
  return (
    v === 'wound_infection' ||
    v === 'food_poisoning' ||
    v === 'chronic_recurring' ||
    v === 'exhaustion_deficit' ||
    v === 'communicable_contagion'
  );
}

function isProsthetic(v: unknown): v is ProstheticKind {
  return typeof v === 'string' && v in PROSTHETIC_CATALOG;
}

function sanitizeCostMap(raw: unknown): CrisisCostMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const out: CrisisCostMap = {};
  for (const k of ['medicine', 'silver', 'steel', 'wood', 'pawnHours'] as const) {
    const val = Number(obj[k]);
    if (Number.isFinite(val) && val > 0) out[k] = val;
  }
  return out;
}

export function deserializeTacticalMedicine17(raw: unknown): TacticalMedicine17State {
  const out = createEmptyTacticalMedicine17State();
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return out;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return out;
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1) return out;

  out.nextSeq = nonNegInt(obj.nextSeq);

  if (Array.isArray(obj.crises)) {
    out.crises = obj.crises
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object' && typeof (c as Record<string, unknown>).id === 'string'))
      .map((c): CrisisIncident => ({
        id: String(c.id),
        title: typeof c.title === 'string' ? c.title : 'Crisis',
        threatKind: isRaidArchetype(c.threatKind) ? c.threatKind : 'skirmish',
        flank: isFlank(c.flank) ? c.flank : 'N',
        tier: isCrisisTier(c.tier) ? c.tier : 'ask_me',
        status: isCrisisStatus(c.status) ? c.status : 'resolved',
        createdAt: Number.isFinite(Number(c.createdAt)) ? Number(c.createdAt) : 0,
        deadlineAt: Number.isFinite(Number(c.deadlineAt)) ? Number(c.deadlineAt) : 0,
        resolvedAt: Number.isFinite(Number(c.resolvedAt)) ? Number(c.resolvedAt) : undefined,
        budgetCap: sanitizeCostMap(c.budgetCap),
        reservedCost: sanitizeCostMap(c.reservedCost),
        spentCost: sanitizeCostMap(c.spentCost),
        refundedCost: c.refundedCost ? sanitizeCostMap(c.refundedCost) : undefined,
        lockedPawnIds: Array.isArray(c.lockedPawnIds)
          ? c.lockedPawnIds.filter((id): id is string => typeof id === 'string')
          : [],
        autoOverrideAllowed: Boolean(c.autoOverrideAllowed),
        askOptions: Array.isArray(c.askOptions)
          ? c.askOptions
              .filter((o): o is CrisisAskOption => Boolean(o && typeof o === 'object' && typeof (o as CrisisAskOption).id === 'string'))
              .map((o) => ({ ...o, projectedCost: sanitizeCostMap(o.projectedCost) }))
          : undefined,
        selectedOptionId: typeof c.selectedOptionId === 'string' ? c.selectedOptionId : undefined,
        fallbackOptionId: typeof c.fallbackOptionId === 'string' ? c.fallbackOptionId : undefined,
        outcomeSummary: typeof c.outcomeSummary === 'string' ? c.outcomeSummary : undefined,
      }));
  }

  if (obj.flankMemory && typeof obj.flankMemory === 'object' && !Array.isArray(obj.flankMemory)) {
    const fmObj = obj.flankMemory as Record<string, unknown>;
    for (const flank of FLANKS) {
      const fRaw = fmObj[flank];
      if (!fRaw || typeof fRaw !== 'object' || Array.isArray(fRaw)) continue;
      const f = fRaw as Record<string, unknown>;
      out.flankMemory[flank] = {
        flank,
        encounters: nonNegInt(f.encounters),
        lastAttackDay: nonNegInt(f.lastAttackDay),
        dominantEnemyWeapon: typeof f.dominantEnemyWeapon === 'string' && f.dominantEnemyWeapon in WEAPONS
          ? (f.dominantEnemyWeapon as WeaponType)
          : 'pistol',
        watchpostCoverBonus: clamp(Number(f.watchpostCoverBonus ?? 0), 0, 0.85),
        safePatrolRouteActive: Boolean(f.safePatrolRouteActive),
        evacuationLaneCleared: Boolean(f.evacuationLaneCleared),
        baselineExposure: clamp(Number(f.baselineExposure ?? 72), 8, 100),
        currentExposure: clamp(Number(f.currentExposure ?? 72), 8, 100),
        baselineEvacSec: clamp(Number(f.baselineEvacSec ?? 18), 4, 60),
        currentEvacSec: clamp(Number(f.currentEvacSec ?? 18), 4, 60),
        history: Array.isArray(f.history)
          ? f.history
              .filter((h): h is FlankEncounterRecord => Boolean(h && typeof h === 'object' && typeof (h as FlankEncounterRecord).id === 'string'))
              .slice(-12)
              .map((h) => ({ ...h }))
          : [],
      };
    }
  }

  if (obj.threatDirector && typeof obj.threatDirector === 'object' && !Array.isArray(obj.threatDirector)) {
    const td = obj.threatDirector as Record<string, unknown>;
    out.threatDirector = {
      currentPressure: clamp(Number(td.currentPressure ?? 32), 10, 100),
      lastPressure: clamp(Number(td.lastPressure ?? 32), 10, 100),
      lastRaidDay: nonNegInt(td.lastRaidDay),
      lastSetbackDay: nonNegInt(td.lastSetbackDay),
      recoveryWindowUntilDay: nonNegInt(td.recoveryWindowUntilDay),
      recentCasualties: nonNegInt(td.recentCasualties),
      recentLossesValue: nonNegInt(td.recentLossesValue),
      recentArchetypes: Array.isArray(td.recentArchetypes)
        ? td.recentArchetypes.filter(isRaidArchetype).slice(-4)
        : [],
      activePivotPlans: Array.isArray(td.activePivotPlans)
        ? td.activePivotPlans.filter((x): x is string => typeof x === 'string')
        : [],
      history: Array.isArray(td.history)
        ? td.history
            .filter((h): h is ThreatDirectorState['history'][number] => Boolean(h && typeof h === 'object' && isRaidArchetype((h as Record<string, unknown>).archetype)))
            .slice(-24)
            .map((h) => ({ ...h }))
        : [],
    };
  }

  if (obj.physiology && typeof obj.physiology === 'object' && !Array.isArray(obj.physiology)) {
    const pObj = obj.physiology as Record<string, unknown>;
    for (const [pid, rawRec] of Object.entries(pObj)) {
      if (!rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec)) continue;
      const r = rawRec as Record<string, unknown>;
      const limbs = defaultLimbs();
      if (r.limbs && typeof r.limbs === 'object' && !Array.isArray(r.limbs)) {
        const lObj = r.limbs as Record<string, unknown>;
        for (const slot of BODY_SLOTS) {
          const l = lObj[slot];
          if (!l || typeof l !== 'object' || Array.isArray(l)) continue;
          const lr = l as Record<string, unknown>;
          limbs[slot] = {
            slot,
            integrity: clamp(Number(lr.integrity ?? 100), 0, 100),
            bleedingRate: clamp(Number(lr.bleedingRate ?? 0), 0, 20),
            pain: clamp(Number(lr.pain ?? 0), 0, 100),
            organTrauma:
              lr.organTrauma === 'concussion' ||
              lr.organTrauma === 'lung_puncture' ||
              lr.organTrauma === 'arterial_bleed' ||
              lr.organTrauma === 'fracture' ||
              lr.organTrauma === 'muscle_tear'
                ? lr.organTrauma
                : 'none',
            treated: Boolean(lr.treated ?? true),
          };
        }
      }
      out.physiology[pid] = {
        pawnId: pid,
        bloodLoss: clamp(Number(r.bloodLoss ?? 0), 0, 100),
        painLevel: clamp(Number(r.painLevel ?? 0), 0, 100),
        feverImmunityLoad: clamp(Number(r.feverImmunityLoad ?? 0), 0, 100),
        limbs,
        lastEvaluatedAt: Number.isFinite(Number(r.lastEvaluatedAt)) ? Number(r.lastEvaluatedAt) : 0,
      };
    }
  }

  if (Array.isArray(obj.conditions)) {
    out.conditions = obj.conditions
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object' && typeof (c as Record<string, unknown>).id === 'string' && isEtiology((c as Record<string, unknown>).etiology)))
      .map((c): ClinicalCondition => ({
        id: String(c.id),
        pawnId: typeof c.pawnId === 'string' ? c.pawnId : '',
        name: typeof c.name === 'string' ? c.name : 'Condition',
        etiology: c.etiology as IllnessEtiology,
        causeDetail: typeof c.causeDetail === 'string' ? c.causeDetail : '',
        originPart: isBodySlot(c.originPart) ? c.originPart : undefined,
        severity: clamp(Number(c.severity ?? 0), 0, 100),
        immunity: clamp(Number(c.immunity ?? 0), 0, 100),
        contagious: Boolean(c.contagious),
        transmissionRisk: clamp(Number(c.transmissionRisk ?? 0), 0, 1),
        chronic: Boolean(c.chronic),
        flareCount: nonNegInt(c.flareCount),
        dormant: Boolean(c.dormant),
        startedDay: nonNegInt(c.startedDay),
        lastFlareDay: nonNegInt(c.lastFlareDay),
        lastTreatedDay: typeof c.lastTreatedDay === 'number' ? nonNegInt(c.lastTreatedDay) : undefined,
        lastTreatmentKind: typeof c.lastTreatmentKind === 'string' ? (c.lastTreatmentKind as MedicalTreatmentKind) : undefined,
        treatmentMatch:
          c.treatmentMatch === 'targeted' || c.treatmentMatch === 'mismatched'
            ? c.treatmentMatch
            : 'unassigned',
        recoveryChance: clamp(Number(c.recoveryChance ?? 0.5), 0.05, 0.99),
        resolved: Boolean(c.resolved),
        recurrenceHistory: Array.isArray(c.recurrenceHistory)
          ? c.recurrenceHistory
              .filter((r): r is ClinicalCondition['recurrenceHistory'][number] => Boolean(r && typeof r === 'object'))
              .map((r) => ({ ...r }))
          : [],
      }));
  }

  if (Array.isArray(obj.impairments)) {
    out.impairments = obj.impairments
      .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === 'object' && typeof (i as Record<string, unknown>).id === 'string' && isBodySlot((i as Record<string, unknown>).slot)))
      .map((i): PermanentImpairment => ({
        id: String(i.id),
        pawnId: typeof i.pawnId === 'string' ? i.pawnId : '',
        slot: i.slot as BodyPartSlot,
        label: typeof i.label === 'string' ? i.label : 'Permanent Scar',
        severity: clamp(Number(i.severity ?? 0.3), 0.1, 0.9),
        acquiredDay: nonNegInt(i.acquiredDay),
        cause: typeof i.cause === 'string' ? i.cause : '',
        impairedRoles: Array.isArray(i.impairedRoles) ? (i.impairedRoles as RoleType[]) : [],
        combatPenalty: clamp(Number(i.combatPenalty ?? 0.1), 0, 0.75),
        restoredByProsthetic: isProsthetic(i.restoredByProsthetic) ? i.restoredByProsthetic : undefined,
      }));
  }

  if (Array.isArray(obj.surgicalQueue)) {
    out.surgicalQueue = obj.surgicalQueue
      .filter((q): q is Record<string, unknown> => Boolean(q && typeof q === 'object' && typeof (q as Record<string, unknown>).id === 'string' && isBodySlot((q as Record<string, unknown>).slot) && isProsthetic((q as Record<string, unknown>).prosthetic)))
      .map((q): SurgicalQueueItem => {
        const cp = (q.costPaid && typeof q.costPaid === 'object' ? q.costPaid : {}) as Record<string, unknown>;
        return {
          id: String(q.id),
          pawnId: typeof q.pawnId === 'string' ? q.pawnId : '',
          impairmentId: typeof q.impairmentId === 'string' ? q.impairmentId : '',
          slot: q.slot as BodyPartSlot,
          prosthetic: q.prosthetic as ProstheticKind,
          surgeonId: typeof q.surgeonId === 'string' ? q.surgeonId : '',
          queuedDay: nonNegInt(q.queuedDay),
          status:
            q.status === 'queued' ||
            q.status === 'in_rehab' ||
            q.status === 'completed' ||
            q.status === 'failed_complication' ||
            q.status === 'cancelled'
              ? q.status
              : 'queued',
          costPaid: {
            steel: nonNegInt(cp.steel),
            silver: nonNegInt(cp.silver),
            medicine: nonNegInt(cp.medicine),
          },
          computedRisk: clamp(Number(q.computedRisk ?? 0.15), 0.02, 0.55),
          rehabDaysTotal: clamp(Number(q.rehabDaysTotal ?? 2), 1, 14),
          rehabDaysRemaining: clamp(Number(q.rehabDaysRemaining ?? 0), 0, 14),
          scheduleNote: typeof q.scheduleNote === 'string' ? q.scheduleNote : '',
          outcomeNote: typeof q.outcomeNote === 'string' ? q.outcomeNote : undefined,
        };
      });
  }

  if (obj.enemyMemory && typeof obj.enemyMemory === 'object' && !Array.isArray(obj.enemyMemory)) {
    const emObj = obj.enemyMemory as Record<string, unknown>;
    for (const [fid, rawMem] of Object.entries(emObj)) {
      if (!rawMem || typeof rawMem !== 'object' || Array.isArray(rawMem)) continue;
      const m = rawMem as Record<string, unknown>;
      const observedFlanks: Partial<Record<CardinalFlank, ObservedFlankIntel>> = {};
      if (m.observedFlanks && typeof m.observedFlanks === 'object' && !Array.isArray(m.observedFlanks)) {
        const ofObj = m.observedFlanks as Record<string, unknown>;
        for (const fl of FLANKS) {
          const item = ofObj[fl];
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            const it = item as Record<string, unknown>;
            observedFlanks[fl] = {
              flank: fl,
              observedProfile:
                it.observedProfile === 'open_lane' ||
                it.observedProfile === 'sandbag_line' ||
                it.observedProfile === 'killbox_choke' ||
                it.observedProfile === 'stone_wall_ring' ||
                it.observedProfile === 'turret_nest'
                  ? it.observedProfile
                  : 'open_lane',
              observedTurrets: nonNegInt(it.observedTurrets),
              observedCoverScore: clamp(Number(it.observedCoverScore ?? 0), 0, 1),
              lastScoutedDay: nonNegInt(it.lastScoutedDay),
              casualtiesSufferedHere: nonNegInt(it.casualtiesSufferedHere),
              timesAttacked: nonNegInt(it.timesAttacked),
            };
          }
        }
      }
      out.enemyMemory[fid] = {
        factionId: fid,
        observedFlanks,
        lastPlanUsed: typeof m.lastPlanUsed === 'string' ? (m.lastPlanUsed as EnemyTacticPlan) : undefined,
        lastTargetFlank: isFlank(m.lastTargetFlank) ? m.lastTargetFlank : undefined,
        consecutiveSameFortHits: nonNegInt(m.consecutiveSameFortHits),
      };
    }
  }

  if (Array.isArray(obj.intelCues)) {
    out.intelCues = obj.intelCues
      .filter((c): c is ActionableIntelCue => Boolean(c && typeof c === 'object' && typeof (c as ActionableIntelCue).id === 'string'))
      .slice(-16)
      .map((c) => ({ ...c }));
  }

  if (Array.isArray(obj.squads)) {
    out.squads = obj.squads
      .filter((s): s is TacticalSquad => Boolean(s && typeof s === 'object' && typeof (s as TacticalSquad).id === 'string'))
      .map((s) => ({
        ...s,
        memberIds: Array.isArray(s.memberIds) ? s.memberIds.filter((id): id is string => typeof id === 'string') : [],
        patrolFlank: isFlank(s.patrolFlank) ? s.patrolFlank : 'N',
        readinessScore: clamp(Number(s.readinessScore ?? 50), 0, 100),
        morale: clamp(Number(s.morale ?? 50), 0, 100),
        routeSecurity: clamp(Number(s.routeSecurity ?? 50), 0, 100),
        captivesCount: nonNegInt(s.captivesCount),
        aftermathHistory: Array.isArray(s.aftermathHistory) ? s.aftermathHistory.map((a) => ({ ...a })) : [],
      }));
  }

  if (Array.isArray(obj.siegePaths)) {
    out.siegePaths = obj.siegePaths
      .filter((p): p is SiegeApproachPath => Boolean(p && typeof p === 'object' && typeof (p as SiegeApproachPath).id === 'string'))
      .map((p) => ({
        ...p,
        flank: isFlank(p.flank) ? p.flank : 'N',
        pressureLevel: clamp(Number(p.pressureLevel ?? 40), 5, 100),
      }));
  }

  if (Array.isArray(obj.aidRequests)) {
    out.aidRequests = obj.aidRequests
      .filter((a): a is AlliedAidRequest => Boolean(a && typeof a === 'object' && typeof (a as AlliedAidRequest).id === 'string'))
      .map((a) => ({ ...a }));
  }

  if (Array.isArray(obj.outposts)) {
    out.outposts = obj.outposts
      .filter((o): o is RegionalOutpost => Boolean(o && typeof o === 'object' && typeof (o as RegionalOutpost).id === 'string'))
      .map((o) => ({
        ...o,
        garrisonIds: Array.isArray(o.garrisonIds) ? o.garrisonIds.filter((id): id is string => typeof id === 'string') : [],
        fortificationScore: clamp(Number(o.fortificationScore ?? 30), 0, 100),
        supplyDays: clamp(Number(o.supplyDays ?? 5), 0, 60),
        posture: o.posture === 'survival_first' ? 'survival_first' : 'garrison_alert',
        demandRecords: Array.isArray(o.demandRecords) ? o.demandRecords.map((d) => ({ ...d })) : [],
      }));
  }

  return out;
}

export function restoreTacticalMedicine17(state: GameState, raw: unknown): TacticalMedicine17State {
  const restored = deserializeTacticalMedicine17(raw);
  (state as GameStateWithTacticalMedicine17).tacticalMedicine17 = restored;
  return restored;
}
