import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BedDouble,
  BookOpen,
  Briefcase,
  Building2,
  CheckCircle2,
  Circle,
  Clock,
  Coffee,
  Crown,
  Eye,
  HeartHandshake,
  KeyRound,
  Landmark,
  MessageSquare,
  PawPrint,
  Scale,
  ScrollText,
  Soup,
  Sparkles,
  Store,
  TreePine,
  UserPlus,
  Users,
  Wine,
} from 'lucide-react';
import { COLONY_EDICTS } from '../game/constants';
import { enactColonyEdict } from '../game/engine';
import { createColonist } from '../game/mapGen';
import type { EdictId, GameState, Pawn, SkillKey } from '../game/types';
import {
  evaluateSettlementProgression,
  SETTLEMENT_TIER_LABELS,
  type CivicFacilityId,
  type CivicFacilityStatus,
  type CivicSystems14State,
  type SettlementProgressionReport,
  type SettlementTierId,
  type TierRequirementCheck,
} from '../game/ai/civicSystems14';
import {
  getRexProfileExplanation,
  type RejectedTravelerRecord,
  type RejectionPartialAid,
  type SignatureStories16State,
} from '../game/story/signatureStories16';
import {
  buyLivestock,
  getLivestockRanchSummary,
  LIVESTOCK_PURCHASE_PRICES,
  MAX_LIVESTOCK_HERD,
  type BuyLivestockResult,
  type LivestockRanchAnimalSummary,
  type PurchasableLivestockSpecies,
} from '../game/ai/animalHusbandry';
import {
  executeCaptiveNegotiation,
  getCaptiveRosterSummary,
  getFamilyTreeSummary,
  recordCaptiveTreatment,
  resolveFamilyLifeStage,
  SARI_STAGE_ORDER,
  setFamilyGrowthOptIn,
  type CaptiveNegotiationOption,
  type EverydayBonds16State,
  type FamilyLifeStage,
  type FamilyLineageMilestone,
  type FamilyTreeSummary,
  type MentorshipPairRecord,
  type NamedFamilyHeirloom,
  type SariArcStage,
} from '../game/social/everydayBonds16';
import {
  buildCultureAndHearingsSummary,
  canHoldColonyFestival,
  convenePublicHearing,
  FESTIVAL_COOLDOWN_DAYS,
  getEffectiveFestivalWorkMultiplier,
  isColonyFestivalDay,
  MAX_HEARING_HISTORY,
  PUBLIC_HEARING_COOLDOWN_DAYS,
  triggerColonyFestival,
  type CivicPolitics16State,
  type ColonyFestivalEligibility,
  type ColonyFestivalKind,
  type ColonyFestivalRecord,
  type CommitmentKind,
  type ConvenePublicHearingResult,
  type EnterpriseKind,
  type PrivateEnterprise,
  type PublicHearingDisputeKind,
  type PublicHearingRuling,
  type TriggerColonyFestivalResult,
} from '../game/social/civicPolitics16';
import { buildFamilyTreeSnapshot, type FamilyTreeNode } from '../game/social/familyGenerations';
import {
  adoptColonyTradition,
  COLONY_EDICT_CATALOG,
  COLONY_EDICT_IDS,
  COLONY_TRADITION_CATALOG,
  COLONY_TRADITION_IDS,
  enactColonyEdict as enactCharterEdict,
  getActiveColonyEdicts,
  getActiveEdictModifiers,
  getColonyTraditionModifiers,
  MAX_ACTIVE_COLONY_EDICTS,
  MAX_COLONY_TRADITIONS,
  repealColonyEdict as repealCharterEdict,
  type AdoptColonyTraditionResult,
  type ColonyEdictActionResult,
  type ColonyEdictId,
  type ColonyEdictModifiers,
  type ColonyTraditionId,
  type ColonyTraditionModifiers,
  type HookActionKind,
  type HookStrength,
  type HookUseResult,
  type PortraitMarkKind,
  type SocietyLegacy16State,
} from '../game/social/societyLegacy16';
import { addPawnMemory, exerciseSecretHook } from '../game/social/social';
import { beliefRoster, beliefState, causes } from '../game/world/beliefs';
import { electMayor, leadership, residents } from '../game/world/leadership';
import {
  adjustFactionGoodwill,
  attractInnTraveller,
  evaluateColonyInnCapacity,
  type ColonyInnCapacity,
} from '../game/world/livingWorld';
import {
  ensureDynamicHistfigsAndCorridors,
  recordEyewitnessIntel,
  type GeopoliticsLegacy17State,
  type LodgingGuest,
} from '../game/world/geopoliticsLegacy17';
import { getWorldDay } from '../game/world/worldCalendar';

export type DynastyPhaseId = 'camp' | 'homestead' | 'town' | 'frontier_power';

export interface DynastyPhaseStep {
  id: DynastyPhaseId;
  label: string;
  reached: boolean;
  current: boolean;
}

export interface CivicFacilityViewItem {
  id: CivicFacilityId;
  label: string;
  active: boolean;
  qualityScore: number;
  bonusSummary: string;
  missingRequirements: string[];
}

export interface StoppedWatchView {
  status: 'unrecovered' | 'active' | 'resolved';
  watchLabel: string;
  finderName: string | null;
  stoppedAtLabel: string | null;
  confidence: 'high' | 'moderate' | 'uncertain' | null;
  recommendedSiteName: string | null;
  witnessName: string | null;
  weatherLogCount: number;
  explanation: string;
}

export interface DeerBushSoupView {
  berriesRemaining: number;
  cookedBatchesCount: number;
  namedRecipes: Array<{
    id: string;
    name: string;
    cookName: string;
    coEaterNames: string[];
    recallCount: number;
  }>;
}

export interface RejectedTravelersView {
  total: number;
  livingCount: number;
  settledCount: number;
  deceasedCount: number;
  recent: Array<{
    id: string;
    name: string;
    rejectedDay: number;
    aidLabel: string;
    statusLabel: string;
    settledAtName: string | null;
  }>;
}

export interface RexCaregiverBondView {
  active: boolean;
  petName: string;
  originalOwnerName: string | null;
  originalBondWeight: number;
  originalBondPreserved: boolean;
  ownerAway: boolean;
  ownerDaysAway: number;
  secondaryCaregiverName: string | null;
  secondaryBondWeight: number;
  secondaryActionsCount: number;
  predictedFirstApproachName: string | null;
  predictedRole: 'original_owner' | 'secondary_caregiver' | null;
  lastHomecomingSummary: string | null;
  reasons: string[];
}

export interface SariHearthArcView {
  active: boolean;
  protagonistName: string | null;
  currentStage: SariArcStage | null;
  currentStageLabel: string;
  completedStagesCount: number;
  totalStagesCount: number;
  signatureRecipeName: string | null;
  tavernOpen: boolean;
  tavernName: string | null;
  tavernSilver: number;
  apprenticeLessons: number;
  openDebtCount: number;
  successorName: string | null;
}

export interface BedYieldGratitudeView {
  totalYields: number;
  pendingExpansions: number;
  recent: Array<{
    id: string;
    day: number;
    yieldedByName: string;
    recipientName: string;
    gratitudeDebtAmount: number;
    targetBedCount: number;
    expansionFulfilled: boolean;
    reason: string;
  }>;
}

export interface DelegatedCommitmentViewItem {
  id: string;
  title: string;
  kindLabel: string;
  status: 'active' | 'handed_off' | 'completed' | 'cancelled_refunded';
  ownerName: string;
  backupWorkerName: string | null;
  subtasksDone: number;
  subtasksTotal: number;
  deadlineDay: number;
  handoffCount: number;
}

export interface EnterpriseViewItem {
  id: string;
  name: string;
  kindLabel: string;
  proprietorName: string;
  active: boolean;
  privateSilver: number;
  totalServings: number;
  toolsDurability: number;
  reputation: number;
  stockTotal: number;
}

export interface EnterpriseDebtViewItem {
  id: string;
  source: 'enterprise' | 'tavern_ledger';
  debtorName: string;
  creditorName: string;
  amountSilver: number;
  status: string;
  dueDay: number | null;
  note: string;
}

export interface PermanentMarkViewItem {
  id: string;
  pawnId: string;
  pawnName: string;
  label: string;
  kind: PortraitMarkKind;
  location: string;
  acquiredDay: number;
  originStory: string;
}

export interface CivicTitleViewItem {
  id: string;
  label: string;
  holderName: string;
  legitimacy: number;
  obligationsFulfilled: number;
  culturalTenet: string;
  lineageLength: number;
  active: boolean;
}

export interface CivicDynastyViewModel {
  colonyName: string;
  day: number;
  settlement: {
    currentTier: SettlementTierId;
    tierLabel: string;
    dynastyPhase: DynastyPhaseId;
    dynastyPhaseLabel: string;
    phases: DynastyPhaseStep[];
    nextTierLabel: string | null;
    nextTierProgress: number;
    nextTierRequirements: TierRequirementCheck[];
    unlockedFacilityCount: number;
    totalFacilityCount: number;
    facilities: CivicFacilityViewItem[];
    summary: string;
  };
  livingStories: {
    stoppedWatch: StoppedWatchView;
    deerBushSoup: DeerBushSoupView;
    rejectedTravelers: RejectedTravelersView;
    rexCaregiverBond: RexCaregiverBondView;
    sariHearthArc: SariHearthArcView;
    bedYieldGratitude: BedYieldGratitudeView;
    campfireGatheringsCount: number;
  };
  commitmentsAndEnterprise: {
    activeCount: number;
    handedOffCount: number;
    completedCount: number;
    cancelledCount: number;
    commitments: DelegatedCommitmentViewItem[];
    recentRecoveryNotices: Array<{ id: string; day: number; message: string }>;
    enterprises: EnterpriseViewItem[];
    debts: EnterpriseDebtViewItem[];
    openDebtSilverTotal: number;
    activeApprenticeshipsCount: number;
    lostSkillsCount: number;
  };
  generationsAndLegacy: {
    generations: number;
    treeNodeCount: number;
    lineageCount: number;
    activePregnanciesCount: number;
    childrenInCareCount: number;
    familyNodes: Array<{
      id: string;
      name: string;
      generation: number;
      alive: boolean;
      careerTitle: string | null;
      parentCount: number;
      childCount: number;
    }>;
    permanentMarks: PermanentMarkViewItem[];
    retiredColonists: Array<{
      pawnId: string;
      pawnName: string;
      role: string;
      retiredDay: number | null;
    }>;
    totalRescuesRecorded: number;
    civicTitles: CivicTitleViewItem[];
    cultureCohesionScore: number;
    justiceReputation: number;
    registeredHouseholdsCount: number;
  };
}

type StateWithOptionalDepth = GameState & {
  civicSystems14?: CivicSystems14State;
  signatureStories16?: SignatureStories16State;
  everydayBonds16?: EverydayBonds16State;
  civicPolitics16?: CivicPolitics16State;
  societyLegacy16?: SocietyLegacy16State;
};

const DYNASTY_PHASE_ORDER: ReadonlyArray<{ id: DynastyPhaseId; label: string }> = [
  { id: 'camp', label: 'Camp' },
  { id: 'homestead', label: 'Homestead' },
  { id: 'town', label: 'Town' },
  { id: 'frontier_power', label: 'Frontier Power' },
];

const SARI_STAGE_LABELS: Record<SariArcStage, string> = {
  newcomer_learning: 'Newcomer Learning',
  hearth_stove: 'Hearth & Stove Craft',
  patient_soup_recipe: 'Patient Soup Recipe',
  backup_power_resilience: 'Backup Power Resilience',
  teaching_apprentice: 'Teaching an Apprentice',
  tavern_opening: 'Tavern Opening',
  recipe_debt_inheritance: 'Recipe & Debt Inheritance',
  named_successor: 'Named Successor',
};

const AID_LABELS: Record<RejectionPartialAid, string> = {
  none: 'No aid given',
  directions: 'Road directions',
  rations: 'Trail rations',
  bandage: 'Bandaged wounds',
  bandage_and_directions: 'Bandaged & guided',
};

const COMMITMENT_KIND_LABELS: Record<CommitmentKind, string> = {
  build_shelter: 'Shelter Build',
  build_hvac: 'Climate Control',
  craft_supplies: 'Supply Craft',
  medical_care: 'Medical Care',
  harvest_batch: 'Harvest Batch',
  civic_project: 'Civic Project',
};

const ENTERPRISE_KIND_LABELS: Record<EnterpriseKind, string> = {
  tavern: 'Frontier Tavern',
  workshop_shop: 'Artisan Shop',
  herbal_stall: 'Herbal Stall',
};

function resolveVenueKindLabel(
  kind: EnterpriseKind,
  venueType?: PrivateEnterprise['venueType']
): string {
  if (venueType === 'hearth_cafe') return 'Hearth Cafe';
  if (venueType === 'tavern_bar') return 'Frontier Tavern';
  return ENTERPRISE_KIND_LABELS[kind] ?? kind;
}

function mapTierToDynastyPhase(tier: SettlementTierId): DynastyPhaseId {
  if (tier === 'camp') return 'camp';
  if (tier === 'productive_village' || tier === 'powered_settlement') return 'homestead';
  if (tier === 'civic_town') return 'town';
  return 'frontier_power';
}

function resolvePawnName(state: GameState, pawnId?: string | null): string {
  if (!pawnId) return 'Unassigned';
  const pawns = Array.isArray(state.pawns) ? state.pawns : [];
  const found = pawns.find((p) => p.id === pawnId);
  if (found?.name) return found.name;
  const memorials = Array.isArray(state.memorials) ? state.memorials : [];
  const memorial = memorials.find((m) => m.id === pawnId);
  if (memorial?.name) return memorial.name;
  return 'Former Resident';
}

function formatHourClock(hour: number): string {
  const safe = Number.isFinite(hour) ? ((Math.floor(hour) % 24) + 24) % 24 : 0;
  return `${String(safe).padStart(2, '0')}:00`;
}

function buildFallbackProgression(day: number): SettlementProgressionReport {
  const mkFacility = (id: CivicFacilityId, label: string, bonusSummary: string): CivicFacilityStatus => ({
    id,
    label,
    active: false,
    roomId: null,
    location: null,
    qualityScore: 0,
    requirementsMet: [],
    missingRequirements: ['Build and enclose this civic room'],
    bonusSummary,
  });
  return {
    currentTier: 'camp',
    tierIndex: 0,
    tierLabel: SETTLEMENT_TIER_LABELS.camp,
    reachedTiers: { camp: day },
    facilities: {
      water_well: mkFacility('water_well', 'Water Well', '+15% crop growth & hygiene'),
      schoolroom: mkFacility('schoolroom', 'Schoolroom', '+35% learning & +30% youth growth'),
      clinic: mkFacility('clinic', 'Colony Clinic', '+30% treatment & recovery'),
      tavern: mkFacility('tavern', 'Tavern / Recreation Hall', '+25% joy recovery & +5 mood'),
      library: mkFacility('library', 'Colony Library', '+25% research & +15% learning'),
    },
    unlockedFacilities: [],
    modifiers: {
      cropGrowthBonus: 0,
      hygieneBonus: 0,
      learningRateBonus: 0,
      youthGrowthBonus: 0,
      healRateBonus: 0,
      joyRecoveryBonus: 0,
      moodBonus: 0,
      researchSpeedBonus: 0,
    },
    nextTier: 'productive_village',
    nextTierLabel: SETTLEMENT_TIER_LABELS.productive_village,
    nextTierProgress: 0,
    nextTierRequirements: [
      { id: 'pop_4', label: 'Colonists (>= 4)', met: false, current: 0, target: 4 },
      { id: 'rooms_2', label: 'Enclosed rooms (>= 2)', met: false, current: 0, target: 2 },
    ],
    summary: 'Frontier Camp (0/5 civic institutions) — 0% toward Productive Village.',
  };
}

function safeEvaluateProgression(state: StateWithOptionalDepth): SettlementProgressionReport {
  const safeDay = Math.max(1, Math.floor(state.day || 1));
  if (!Array.isArray(state.tiles) || state.tiles.length === 0 || !Array.isArray(state.pawns)) {
    return buildFallbackProgression(safeDay);
  }
  try {
    const existingCivic = state.civicSystems14;
    const clonedCivic: CivicSystems14State | undefined = existingCivic
      ? {
          ...existingCivic,
          reachedTiers: { ...existingCivic.reachedTiers },
          designatedRooms: { ...existingCivic.designatedRooms },
          utilityNodes: existingCivic.utilityNodes.map((n) => ({ ...n })),
          utilityConduits: existingCivic.utilityConduits.map((c) => ({ ...c })),
          utilityTrackers: {
            water: { ...existingCivic.utilityTrackers.water },
            ventilation: { ...existingCivic.utilityTrackers.ventilation },
          },
        }
      : undefined;
    const clone: StateWithOptionalDepth = {
      ...state,
      resources: state.resources ?? {
        wood: 0,
        steel: 0,
        stone: 0,
        raw_food: 0,
        meal: 0,
        medicine: 0,
        silver: 0,
      },
      research: state.research ?? { current: null, progress: {}, unlocked: {} },
      civicSystems14: clonedCivic,
    };
    return evaluateSettlementProgression(clone);
  } catch {
    return buildFallbackProgression(safeDay);
  }
}

function safeBuildFamilySnapshot(state: GameState): {
  generations: number;
  nodes: FamilyTreeNode[];
  lineageCount: number;
  activePregnanciesCount: number;
  childrenInCareCount: number;
} {
  const ledger = state.campLife?.familyLedger;
  if (!ledger || ledger.version !== 1 || !ledger.tree) {
    return {
      generations: 0,
      nodes: [],
      lineageCount: 0,
      activePregnanciesCount: 0,
      childrenInCareCount: 0,
    };
  }
  try {
    const clonedTree: Record<string, FamilyTreeNode> = {};
    for (const [id, node] of Object.entries(ledger.tree)) {
      clonedTree[id] = {
        ...node,
        parentIds: [...(node.parentIds ?? [])],
        spouseIds: [...(node.spouseIds ?? [])],
        childIds: [...(node.childIds ?? [])],
        inheritedFeatures: [...(node.inheritedFeatures ?? [])],
        lifeMilestones: [...(node.lifeMilestones ?? [])],
      };
    }
    const clone: GameState = {
      ...state,
      pawns: Array.isArray(state.pawns) ? state.pawns : [],
      campLife: {
        ...state.campLife!,
        familyLedger: {
          ...ledger,
          tree: clonedTree,
        },
      },
    };
    const snap = buildFamilyTreeSnapshot(clone);
    const activePregnanciesCount = Array.isArray(ledger.pregnancies)
      ? ledger.pregnancies.filter((p) => p.status === 'active').length
      : 0;
    const childrenInCareCount = Array.isArray(ledger.children) ? ledger.children.length : 0;
    return {
      generations: snap.generations,
      nodes: snap.nodes,
      lineageCount: snap.lineages.length,
      activePregnanciesCount,
      childrenInCareCount,
    };
  } catch {
    return {
      generations: 0,
      nodes: [],
      lineageCount: 0,
      activePregnanciesCount: 0,
      childrenInCareCount: 0,
    };
  }
}

function safeReadRexProfile(
  state: StateWithOptionalDepth,
  stories: SignatureStories16State | undefined
): RexCaregiverBondView {
  if (!stories?.rexAttachment) {
    return {
      active: false,
      petName: 'Rex',
      originalOwnerName: null,
      originalBondWeight: 0,
      originalBondPreserved: true,
      ownerAway: false,
      ownerDaysAway: 0,
      secondaryCaregiverName: null,
      secondaryBondWeight: 0,
      secondaryActionsCount: 0,
      predictedFirstApproachName: null,
      predictedRole: null,
      lastHomecomingSummary: null,
      reasons: [],
    };
  }
  try {
    const clone: StateWithOptionalDepth = {
      ...state,
      pawns: Array.isArray(state.pawns) ? state.pawns : [],
      signatureStories16: {
        ...stories,
        rexAttachment: {
          ...stories.rexAttachment,
          caregivers: { ...stories.rexAttachment.caregivers },
          profileReasons: [...stories.rexAttachment.profileReasons],
        },
      },
    };
    const profile = getRexProfileExplanation(clone);
    if (!profile) {
      return {
        active: false,
        petName: stories.rexAttachment.petName || 'Rex',
        originalOwnerName: stories.rexAttachment.originalOwnerName || null,
        originalBondWeight: stories.rexAttachment.originalOwnerBondWeight || 0,
        originalBondPreserved: true,
        ownerAway: stories.rexAttachment.ownerAwaySinceDay !== null,
        ownerDaysAway: stories.rexAttachment.ownerAwayDaysAccumulated || 0,
        secondaryCaregiverName: stories.rexAttachment.secondaryAttachmentName || null,
        secondaryBondWeight: 0,
        secondaryActionsCount: 0,
        predictedFirstApproachName: null,
        predictedRole: null,
        lastHomecomingSummary: stories.rexAttachment.lastHomecoming?.explanation ?? null,
        reasons: stories.rexAttachment.profileReasons ?? [],
      };
    }
    return {
      active: true,
      petName: profile.petName,
      originalOwnerName: profile.originalOwner.name,
      originalBondWeight: profile.originalOwner.bondWeight,
      originalBondPreserved: profile.originalOwner.preserved,
      ownerAway: profile.originalOwner.currentlyAway,
      ownerDaysAway: profile.originalOwner.daysAwayAccumulated,
      secondaryCaregiverName: profile.secondaryCaregiver?.name ?? null,
      secondaryBondWeight: profile.secondaryCaregiver?.bondWeight ?? 0,
      secondaryActionsCount: profile.secondaryCaregiver?.actionsCount ?? 0,
      predictedFirstApproachName: profile.predictedFirstApproachName,
      predictedRole: profile.predictedRole,
      lastHomecomingSummary: profile.lastHomecoming?.explanation ?? null,
      reasons: profile.reasons,
    };
  } catch {
    return {
      active: false,
      petName: 'Rex',
      originalOwnerName: null,
      originalBondWeight: 0,
      originalBondPreserved: true,
      ownerAway: false,
      ownerDaysAway: 0,
      secondaryCaregiverName: null,
      secondaryBondWeight: 0,
      secondaryActionsCount: 0,
      predictedFirstApproachName: null,
      predictedRole: null,
      lastHomecomingSummary: null,
      reasons: [],
    };
  }
}

/**
 * Pure view-model builder for the Civic & Dynasty tab inside SocietyModal.
 * Reads live Wave 2–4 civic, story, bond, politics, family, and legacy modules
 * with safe defaults and zero mutations on fresh or legacy saves.
 */
export function buildCivicDynastyViewModel(state: GameState): CivicDynastyViewModel {
  const s = state as StateWithOptionalDepth;
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const colonyName = s.colonyName || 'Frontier Camp';

  // 1. Settlement Tier & Civic Institutions
  const prog = safeEvaluateProgression(s);
  const currentPhase = mapTierToDynastyPhase(prog.currentTier);
  const currentPhaseIdx = DYNASTY_PHASE_ORDER.findIndex((p) => p.id === currentPhase);
  const phases: DynastyPhaseStep[] = DYNASTY_PHASE_ORDER.map((step, idx) => ({
    id: step.id,
    label: step.label,
    reached: idx <= currentPhaseIdx,
    current: idx === currentPhaseIdx,
  }));
  const facilityOrder: CivicFacilityId[] = ['water_well', 'schoolroom', 'clinic', 'tavern', 'library'];
  const facilities: CivicFacilityViewItem[] = facilityOrder.map((id) => {
    const f = prog.facilities[id];
    return {
      id,
      label: f.label,
      active: f.active,
      qualityScore: Math.round(f.qualityScore),
      bonusSummary: f.bonusSummary,
      missingRequirements: [...f.missingRequirements],
    };
  });

  // 2. Living Stories & Everyday Bonds
  const stories = s.signatureStories16?.version === 1 ? s.signatureStories16 : undefined;
  const watch = stories?.stoppedWatch ?? null;
  const recommendedSiteName = watch?.evaluation?.recommendedSiteId
    ? watch.evaluation.recommendedSiteId === 'siteA'
      ? watch.siteA.name
      : watch.siteB.name
    : null;
  const stoppedWatch: StoppedWatchView = watch
    ? {
        status: watch.resolvedDay != null ? 'resolved' : 'active',
        watchLabel: watch.watchItemLabel,
        finderName: watch.finderName,
        stoppedAtLabel: `Day ${watch.stoppedDay}, ${formatHourClock(watch.stoppedHour)}`,
        confidence: watch.evaluation?.confidence ?? 'uncertain',
        recommendedSiteName,
        witnessName: watch.witnessName ?? null,
        weatherLogCount: stories?.weatherHistory?.length ?? 0,
        explanation:
          watch.outcome ??
          watch.evaluation?.explanation ??
          'Comparing stopped watch timestamp against camp weather records and witnesses.',
      }
    : {
        status: 'unrecovered',
        watchLabel: 'No stopped watch recovered yet',
        finderName: null,
        stoppedAtLabel: null,
        confidence: null,
        recommendedSiteName: null,
        witnessName: null,
        weatherLogCount: stories?.weatherHistory?.length ?? 0,
        explanation:
          'Colony weather logs accumulate naturally and help corroborate crash-site clues when discovered.',
      };

  const bp = stories?.berryProvenance;
  const berriesRemaining = (bp?.lots ?? []).reduce(
    (sum, lot) => sum + Math.max(0, Math.round(lot.amountRemaining || 0)),
    0
  );
  const deerBushSoup: DeerBushSoupView = {
    berriesRemaining,
    cookedBatchesCount: bp?.cookedBatches?.length ?? 0,
    namedRecipes: (bp?.namedRecipes ?? []).slice(0, 4).map((r) => ({
      id: r.id,
      name: r.name,
      cookName: r.cookName,
      coEaterNames: [...(r.coEaterNames ?? [])],
      recallCount: r.recallCount ?? 0,
    })),
  };

  const travelers: RejectedTravelerRecord[] = stories?.rejectedTravelers ?? [];
  const livingTravelers = travelers.filter((t) => t.status === 'alive');
  const settledTravelers = travelers.filter((t) => t.status === 'joined_settlement');
  const deceasedTravelers = travelers.filter((t) => t.status === 'dead');
  const rejectedTravelers: RejectedTravelersView = {
    total: travelers.length,
    livingCount: livingTravelers.length,
    settledCount: settledTravelers.length,
    deceasedCount: deceasedTravelers.length,
    recent: [...travelers]
      .sort((a, b) => b.rejectedDay - a.rejectedDay)
      .slice(0, 4)
      .map((t) => ({
        id: t.id,
        name: t.name,
        rejectedDay: t.rejectedDay,
        aidLabel: AID_LABELS[t.partialAid] ?? 'No aid given',
        statusLabel:
          t.status === 'joined_settlement'
            ? `Settled${t.settledAtName ? ` at ${t.settledAtName}` : ''}`
            : t.status === 'dead'
              ? 'Perished on the frontier'
              : 'Still traveling',
        settledAtName: t.settledAtName ?? null,
      })),
  };

  const rexCaregiverBond = safeReadRexProfile(s, stories);

  const bonds = s.everydayBonds16?.version === 1 ? s.everydayBonds16 : undefined;
  const activeSari = bonds?.sariArcs?.[bonds.sariArcs.length - 1] ?? null;
  const sariHearthArc: SariHearthArcView = activeSari
    ? {
        active: true,
        protagonistName: activeSari.protagonistName,
        currentStage: activeSari.currentStage,
        currentStageLabel: SARI_STAGE_LABELS[activeSari.currentStage] ?? activeSari.currentStage,
        completedStagesCount: activeSari.completedStages?.length ?? 0,
        totalStagesCount: SARI_STAGE_ORDER.length,
        signatureRecipeName: activeSari.signatureRecipeName ?? null,
        tavernOpen: Boolean(activeSari.tavernOpen),
        tavernName: activeSari.tavernName ?? null,
        tavernSilver: Math.max(0, Math.round(activeSari.tavernSilver || 0)),
        apprenticeLessons: activeSari.apprenticeLessons ?? 0,
        openDebtCount: (activeSari.debtLedger ?? []).filter((d) => d.status === 'open').length,
        successorName: activeSari.successorName ?? null,
      }
    : {
        active: false,
        protagonistName: null,
        currentStage: null,
        currentStageLabel: 'Not started yet',
        completedStagesCount: 0,
        totalStagesCount: SARI_STAGE_ORDER.length,
        signatureRecipeName: null,
        tavernOpen: false,
        tavernName: null,
        tavernSilver: 0,
        apprenticeLessons: 0,
        openDebtCount: 0,
        successorName: null,
      };

  const contentions = (bonds?.bedContentions ?? []).filter((b) => b.outcome === 'yielded_last_bed');
  const bedYieldGratitude: BedYieldGratitudeView = {
    totalYields: contentions.length,
    pendingExpansions: contentions.filter((b) => b.expansionPrompted && !b.expansionFulfilled).length,
    recent: [...contentions]
      .sort((a, b) => b.day - a.day)
      .slice(0, 4)
      .map((b) => ({
        id: b.id,
        day: b.day,
        yieldedByName: resolvePawnName(state, b.yieldedById),
        recipientName: resolvePawnName(state, b.bedRecipientId),
        gratitudeDebtAmount: b.gratitudeDebtAmount,
        targetBedCount: b.targetBedCount,
        expansionFulfilled: b.expansionFulfilled,
        reason: b.reason,
      })),
  };

  // 3. Delegated Commitments, Tavern / Enterprise & Debts
  const politics = s.civicPolitics16?.version === 1 ? s.civicPolitics16 : undefined;
  const rawCommitments = politics?.commitments ?? [];
  const commitments: DelegatedCommitmentViewItem[] = rawCommitments.slice(0, 6).map((c) => ({
    id: c.id,
    title: c.title,
    kindLabel: COMMITMENT_KIND_LABELS[c.kind] ?? c.kind,
    status: c.status,
    ownerName: resolvePawnName(state, c.ownerId),
    backupWorkerName: c.backupWorkerId ? resolvePawnName(state, c.backupWorkerId) : null,
    subtasksDone: (c.subTasks ?? []).filter((st) => st.status === 'completed').length,
    subtasksTotal: (c.subTasks ?? []).length,
    deadlineDay: c.deadlineDay,
    handoffCount: c.handoffHistory?.length ?? 0,
  }));

  const recentRecoveryNotices = (politics?.recoveryNotices ?? [])
    .slice(-3)
    .reverse()
    .map((n) => ({ id: n.id, day: n.day, message: n.message }));

  const enterprises: EnterpriseViewItem[] = (politics?.enterprises ?? []).map((e) => ({
    id: e.id,
    name: e.name,
    kindLabel: resolveVenueKindLabel(e.kind, e.venueType),
    proprietorName: e.proprietorName || resolvePawnName(state, e.proprietorId),
    active: Boolean(e.active),
    privateSilver: Math.max(0, Math.round(e.privateSilver || 0)),
    totalServings: Math.max(0, Math.round(e.totalServings || 0)),
    toolsDurability: Math.max(0, Math.round(e.toolsDurability || 0)),
    reputation: Math.max(0, Math.round(e.reputation || 0)),
    stockTotal: Object.values(e.stock ?? {}).reduce((sum, n) => sum + Math.max(0, Math.round(n || 0)), 0),
  }));

  const enterpriseDebts: EnterpriseDebtViewItem[] = (politics?.patronageDebts ?? []).map((d) => ({
    id: d.id,
    source: 'enterprise',
    debtorName: resolvePawnName(state, d.debtorId),
    creditorName: resolvePawnName(state, d.creditorId),
    amountSilver: Math.max(0, Math.round(d.amountSilver || 0)),
    status: d.status,
    dueDay: d.dueDay ?? null,
    note: d.reason,
  }));

  const sariDebts: EnterpriseDebtViewItem[] = (bonds?.sariArcs ?? []).flatMap((arc) =>
    (arc.debtLedger ?? []).map((entry) => ({
      id: entry.id,
      source: 'tavern_ledger' as const,
      debtorName: entry.debtorName || resolvePawnName(state, entry.debtorId),
      creditorName: arc.protagonistName,
      amountSilver: Math.max(0, Math.round(entry.amountSilver || 0)),
      status: entry.status,
      dueDay: null,
      note: entry.note,
    }))
  );

  const allDebts = [...enterpriseDebts, ...sariDebts].slice(0, 8);
  const openDebtSilverTotal = [...enterpriseDebts, ...sariDebts]
    .filter((d) => d.status === 'open')
    .reduce((sum, d) => sum + d.amountSilver, 0);

  const activeApprenticeshipsCount = (politics?.apprenticeships ?? []).filter(
    (a) => a.status === 'active'
  ).length;
  const lostSkillsCount = politics?.knowledgeLedger
    ? Object.values(politics.knowledgeLedger).filter((k) => k.knowledgeLost).length
    : 0;

  // 4. Family Tree, Permanent Scars & Civic Titles
  const familySnap = safeBuildFamilySnapshot(state);
  const legacy = s.societyLegacy16?.version === 1 ? s.societyLegacy16 : undefined;
  const permanentMarks: PermanentMarkViewItem[] = [];
  const retiredColonists: Array<{
    pawnId: string;
    pawnName: string;
    role: string;
    retiredDay: number | null;
  }> = [];
  let totalRescuesRecorded = 0;

  if (legacy?.lifeMarks) {
    for (const [pawnId, profile] of Object.entries(legacy.lifeMarks)) {
      const pawnName = resolvePawnName(state, pawnId);
      for (const mark of profile.portraitMarks ?? []) {
        permanentMarks.push({
          id: mark.id,
          pawnId,
          pawnName,
          label: mark.label,
          kind: mark.kind,
          location: mark.location,
          acquiredDay: mark.acquiredDay,
          originStory: mark.originStory,
        });
      }
      if (profile.retired) {
        retiredColonists.push({
          pawnId,
          pawnName,
          role: (profile.retirementRole ?? 'elder_counsel').replace(/_/g, ' '),
          retiredDay: profile.retiredDay ?? null,
        });
      }
      totalRescuesRecorded += profile.rescuesPerformed?.length ?? 0;
    }
  }

  const civicTitles: CivicTitleViewItem[] = (bonds?.titles ?? []).map((t) => ({
    id: t.id,
    label: t.label,
    holderName: t.holderName || resolvePawnName(state, t.holderId),
    legitimacy: Math.round(t.legitimacy ?? 0),
    obligationsFulfilled: t.obligationsFulfilled ?? 0,
    culturalTenet: t.culturalTenet,
    lineageLength: t.lineageChain?.length ?? 1,
    active: Boolean(t.active),
  }));

  return {
    colonyName,
    day: safeDay,
    settlement: {
      currentTier: prog.currentTier,
      tierLabel: prog.tierLabel,
      dynastyPhase: currentPhase,
      dynastyPhaseLabel: DYNASTY_PHASE_ORDER[currentPhaseIdx]?.label ?? 'Camp',
      phases,
      nextTierLabel: prog.nextTierLabel,
      nextTierProgress: prog.nextTierProgress,
      nextTierRequirements: prog.nextTierRequirements,
      unlockedFacilityCount: prog.unlockedFacilities.length,
      totalFacilityCount: facilityOrder.length,
      facilities,
      summary: prog.summary,
    },
    livingStories: {
      stoppedWatch,
      deerBushSoup,
      rejectedTravelers,
      rexCaregiverBond,
      sariHearthArc,
      bedYieldGratitude,
      campfireGatheringsCount: bonds?.gatherings?.length ?? 0,
    },
    commitmentsAndEnterprise: {
      activeCount: rawCommitments.filter((c) => c.status === 'active').length,
      handedOffCount: rawCommitments.filter((c) => c.status === 'handed_off').length,
      completedCount: rawCommitments.filter((c) => c.status === 'completed').length,
      cancelledCount: rawCommitments.filter((c) => c.status === 'cancelled_refunded').length,
      commitments,
      recentRecoveryNotices,
      enterprises,
      debts: allDebts,
      openDebtSilverTotal,
      activeApprenticeshipsCount,
      lostSkillsCount,
    },
    generationsAndLegacy: {
      generations: familySnap.generations,
      treeNodeCount: familySnap.nodes.length,
      lineageCount: familySnap.lineageCount,
      activePregnanciesCount: familySnap.activePregnanciesCount,
      childrenInCareCount: familySnap.childrenInCareCount,
      familyNodes: familySnap.nodes.slice(0, 8).map((n) => ({
        id: n.id,
        name: n.name,
        generation: n.generation,
        alive: n.alive,
        careerTitle: n.careerTitle ?? null,
        parentCount: n.parentIds.length,
        childCount: n.childIds.length,
      })),
      permanentMarks: permanentMarks.slice(0, 8),
      retiredColonists,
      totalRescuesRecorded,
      civicTitles,
      cultureCohesionScore: Math.round(legacy?.localCulture?.cohesionScore ?? 55),
      justiceReputation: Math.round(legacy?.justiceReputation ?? 65),
      registeredHouseholdsCount: Object.keys(legacy?.households ?? {}).length,
    },
  };
}

// ============================================================================
// Wave 10 Track 4: Frontier Inn & Seasonal Travellers View-Model & Actions
// ============================================================================

export const INN_ROAD_INTEL_SILVER_COST = 8;
export const INN_RECRUIT_SILVER_COST = 35;
export const INN_RECRUIT_MIN_HOSPITALITY = 75;
export const INN_RECRUIT_MIN_DAYS_STAYED = 2;

const SKILL_DISPLAY_LABELS: Record<SkillKey, string> = {
  shooting: 'Shooting',
  melee: 'Melee',
  construction: 'Construction',
  mining: 'Mining',
  growing: 'Growing',
  cooking: 'Cooking',
  medical: 'Medical',
  intellectual: 'Intellectual',
};

const GUEST_STATUS_LABELS: Record<LodgingGuest['status'], string> = {
  staying: 'Staying',
  departed_amicable: 'Departed Amicable',
  departed_soured: 'Departed Soured',
  returned_partner: 'Returned Partner',
  returned_rival: 'Returned Rival',
  joined_colony: 'Joined Colony',
};

export interface FrontierInnCapacityView extends ColonyInnCapacity {
  residentMealReserve: number;
  currentMeals: number;
  vacancyBlockerReason: string | null;
}

export interface FrontierInnStayingGuestView {
  id: string;
  name: string;
  originFactionId: string;
  originFactionName: string;
  skill: SkillKey;
  skillLabel: string;
  skillLevel: number;
  dailyBedFeeSilver: number;
  dailyMealFeeSilver: number;
  silverPerDay: number;
  silverPaid: number;
  workHoursContributed: number;
  hospitalityScore: number;
  daysStayed: number;
  seasonLengthDays: number;
  daysRemaining: number;
  gossipBrought: string[];
  latestGossip: string | null;
  intelAskedToday: boolean;
  roadIntelCostSilver: number;
  canAskRoadIntel: boolean;
  roadIntelBlocker: string | null;
  recruitCostSilver: number;
  recruitMinHospitality: number;
  recruitMinDaysStayed: number;
  canRecruit: boolean;
  recruitBlocker: string | null;
}

export interface FrontierInnPastGuestView {
  id: string;
  name: string;
  originFactionId: string;
  originFactionName: string;
  skill: SkillKey;
  skillLabel: string;
  skillLevel: number;
  hospitalityScore: number;
  silverPaid: number;
  status: LodgingGuest['status'];
  statusLabel: string;
  returnOutcomeNote: string | null;
  departedWorldDay: number | null;
}

export interface FrontierInnViewModel {
  colonyName: string;
  day: number;
  worldDay: number;
  colonySilver: number;
  capacity: FrontierInnCapacityView;
  canWelcomeTraveller: boolean;
  welcomeBlockerReason: string | null;
  stayingGuests: FrontierInnStayingGuestView[];
  pastGuests: FrontierInnPastGuestView[];
  stayingCount: number;
  pastCount: number;
  returnedPartnerCount: number;
  returnedRivalCount: number;
  joinedColonyCount: number;
  totalSilverEarned: number;
  totalWorkHours: number;
}

type StateWithWorldAndSocial = StateWithOptionalDepth & {
  geopoliticsLegacy17?: GeopoliticsLegacy17State;
};

function safeResolveWorldDay(state: GameState): number {
  const safeDay = Math.max(1, Math.floor(state.day || 1));
  try {
    const ext = state as GameState & { worldCalendar?: { worldDay?: number } };
    if (ext.worldCalendar && typeof ext.worldCalendar.worldDay === 'number' && Number.isFinite(ext.worldCalendar.worldDay)) {
      return Math.max(1, Math.floor(ext.worldCalendar.worldDay));
    }
    return safeDay;
  } catch {
    return safeDay;
  }
}

function resolveFactionLabel(state: GameState, factionId: string): string {
  const found = (state.factions ?? []).find((f) => f.id === factionId);
  if (found?.name) return found.name;
  return factionId.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatVacancyBlocker(cap: ColonyInnCapacity, state: GameState): string | null {
  if (state.gameOver) return 'Colony has fallen';
  if (state.victory) return 'Campaign already concluded';
  if (cap.hasVacancy) return null;
  if (cap.spareBeds < 1 && cap.spareMeals < 4) {
    return 'Need 1 spare bed & 4 surplus meals';
  }
  if (cap.spareBeds < 1) {
    return 'Need 1 spare bed for a guest';
  }
  return `Need 4 surplus meals above 3-day safe buffer (${cap.spareMeals}/4)`;
}

function safeEvaluateInnCapacityPure(state: StateWithWorldAndSocial): ColonyInnCapacity {
  const safePawns = Array.isArray(state.pawns) ? state.pawns : [];
  const safeTiles = Array.isArray(state.tiles) ? state.tiles : [];
  const safeResources = state.resources ?? {
    wood: 0,
    steel: 0,
    stone: 0,
    raw_food: 0,
    meal: 0,
    medicine: 0,
    silver: 0,
  };
  const geo = state.geopoliticsLegacy17?.version === 1 ? state.geopoliticsLegacy17 : undefined;
  const clonedGeo: GeopoliticsLegacy17State | undefined = geo
    ? {
        ...geo,
        lodgingGuests: Array.isArray(geo.lodgingGuests) ? geo.lodgingGuests.map((g) => ({ ...g })) : [],
      }
    : undefined;

  const clone: StateWithWorldAndSocial = {
    ...state,
    pawns: safePawns,
    tiles: safeTiles,
    resources: { ...safeResources },
    geopoliticsLegacy17: clonedGeo,
  };
  return evaluateColonyInnCapacity(clone);
}

/**
 * Pure read-only view-model for the Clanfolk Frontier Inn & Seasonal Travellers section.
 * Zero state mutations on fresh, active, or legacy sparse saves.
 */
export function buildFrontierInnViewModel(state: GameState): FrontierInnViewModel {
  const s = state as StateWithWorldAndSocial;
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const worldDay = safeResolveWorldDay(s);
  const colonyName = s.colonyName || 'Frontier Camp';
  const colonySilver = Math.max(0, Math.floor(s.resources?.silver ?? 0));
  const currentMeals = Math.max(0, Math.floor(s.resources?.meal ?? 0));

  const cap = safeEvaluateInnCapacityPure(s);
  const residentMealReserve = (cap.residentCount + 1) * 6;
  const vacancyBlockerReason = formatVacancyBlocker(cap, s);

  const geo = s.geopoliticsLegacy17?.version === 1 ? s.geopoliticsLegacy17 : undefined;
  const rawGuests: LodgingGuest[] = Array.isArray(geo?.lodgingGuests) ? geo!.lodgingGuests : [];
  const rawIntel = Array.isArray(geo?.eyewitnessIntel) ? geo!.eyewitnessIntel : [];
  const corridors = Array.isArray(geo?.corridors) ? geo!.corridors : [];

  const stayingGuests: FrontierInnStayingGuestView[] = [];
  const pastGuests: FrontierInnPastGuestView[] = [];
  let totalSilverEarned = 0;
  let totalWorkHours = 0;

  for (const g of rawGuests) {
    totalSilverEarned += Math.max(0, Math.round(g.silverPaid || 0));
    totalWorkHours += Math.max(0, Math.round(g.workHoursContributed || 0));
    const originFactionName = resolveFactionLabel(s, g.originFactionId);
    const skillLabel = SKILL_DISPLAY_LABELS[g.skill] ?? g.skill;
    const hospitalityScore = Math.round(g.hospitalityScore ?? 0);

    if (g.status === 'staying') {
      const guestIntel = rawIntel.filter((item) => item.witnessName === g.name);
      const gossipBrought = guestIntel.slice(-3).map((item) => {
        const corName =
          corridors.find((c) => c.corridorId === item.sourceLocationId)?.name ??
          item.sourceLocationId.replace(/^cor_/, '').replace(/_/g, ' ');
        const claim = item.claimKind.replace(/_/g, ' ');
        return `Day ${item.recordedWorldDay} · ${corName}: ${claim} (${item.credibility}% credibility)`;
      });
      const intelAskedToday = guestIntel.some((item) => item.recordedWorldDay === worldDay);

      let roadIntelBlocker: string | null = null;
      if (s.gameOver) roadIntelBlocker = 'Colony has fallen';
      else if (s.victory) roadIntelBlocker = 'Campaign already concluded';
      else if (intelAskedToday) roadIntelBlocker = 'Already shared road intel today';
      else if (colonySilver < INN_ROAD_INTEL_SILVER_COST) {
        roadIntelBlocker = `Need ${INN_ROAD_INTEL_SILVER_COST} silver for hearth round (have ${colonySilver})`;
      }

      let recruitBlocker: string | null = null;
      if (s.gameOver) recruitBlocker = 'Colony has fallen';
      else if (s.victory) recruitBlocker = 'Campaign already concluded';
      else if (hospitalityScore < INN_RECRUIT_MIN_HOSPITALITY) {
        recruitBlocker = `Need hospitality >= ${INN_RECRUIT_MIN_HOSPITALITY} (currently ${hospitalityScore})`;
      } else if (g.daysStayed < INN_RECRUIT_MIN_DAYS_STAYED) {
        recruitBlocker = `Must stay at least ${INN_RECRUIT_MIN_DAYS_STAYED} days (${g.daysStayed}/${INN_RECRUIT_MIN_DAYS_STAYED})`;
      } else if (colonySilver < INN_RECRUIT_SILVER_COST) {
        recruitBlocker = `Need ${INN_RECRUIT_SILVER_COST} silver signing stipend (have ${colonySilver})`;
      } else if (cap.spareMeals < 4) {
        recruitBlocker = `Need 4 surplus meals above 3-day buffer (have ${cap.spareMeals})`;
      } else if (cap.totalBeds < cap.residentCount + 1) {
        recruitBlocker = 'Need a permanent colony bed before recruiting';
      }

      const silverPerDay = Math.round((g.dailyBedFeeSilver || 0) + (g.dailyMealFeeSilver || 0));
      stayingGuests.push({
        id: g.id,
        name: g.name,
        originFactionId: g.originFactionId,
        originFactionName,
        skill: g.skill,
        skillLabel,
        skillLevel: Math.round(g.skillLevel || 1),
        dailyBedFeeSilver: Math.round(g.dailyBedFeeSilver || 0),
        dailyMealFeeSilver: Math.round(g.dailyMealFeeSilver || 0),
        silverPerDay,
        silverPaid: Math.round(g.silverPaid || 0),
        workHoursContributed: Math.round(g.workHoursContributed || 0),
        hospitalityScore,
        daysStayed: Math.max(0, Math.round(g.daysStayed || 0)),
        seasonLengthDays: Math.max(1, Math.round(g.seasonLengthDays || 1)),
        daysRemaining: Math.max(0, Math.round((g.seasonLengthDays || 1) - (g.daysStayed || 0))),
        gossipBrought,
        latestGossip: gossipBrought.length > 0 ? gossipBrought[gossipBrought.length - 1] : null,
        intelAskedToday,
        roadIntelCostSilver: INN_ROAD_INTEL_SILVER_COST,
        canAskRoadIntel: roadIntelBlocker === null,
        roadIntelBlocker,
        recruitCostSilver: INN_RECRUIT_SILVER_COST,
        recruitMinHospitality: INN_RECRUIT_MIN_HOSPITALITY,
        recruitMinDaysStayed: INN_RECRUIT_MIN_DAYS_STAYED,
        canRecruit: recruitBlocker === null,
        recruitBlocker,
      });
    } else {
      pastGuests.push({
        id: g.id,
        name: g.name,
        originFactionId: g.originFactionId,
        originFactionName,
        skill: g.skill,
        skillLabel,
        skillLevel: Math.round(g.skillLevel || 1),
        hospitalityScore,
        silverPaid: Math.round(g.silverPaid || 0),
        status: g.status,
        statusLabel: GUEST_STATUS_LABELS[g.status] ?? g.status.replace(/_/g, ' '),
        returnOutcomeNote: g.returnOutcomeNote ?? null,
        departedWorldDay: typeof g.departedWorldDay === 'number' ? g.departedWorldDay : null,
      });
    }
  }

  return {
    colonyName,
    day: safeDay,
    worldDay,
    colonySilver,
    capacity: {
      ...cap,
      residentMealReserve,
      currentMeals,
      vacancyBlockerReason,
    },
    canWelcomeTraveller: cap.hasVacancy && !s.gameOver && !s.victory,
    welcomeBlockerReason: vacancyBlockerReason,
    stayingGuests,
    pastGuests: pastGuests.slice(-8).reverse(),
    stayingCount: stayingGuests.length,
    pastCount: pastGuests.length,
    returnedPartnerCount: pastGuests.filter((g) => g.status === 'returned_partner').length,
    returnedRivalCount: pastGuests.filter((g) => g.status === 'returned_rival').length,
    joinedColonyCount: pastGuests.filter((g) => g.status === 'joined_colony').length,
    totalSilverEarned,
    totalWorkHours,
  };
}

/**
 * Interactive action: Welcome a paying Frontier Inn traveller.
 * Strictly blocked unless `evaluateColonyInnCapacity(state).hasVacancy` is true.
 */
export function welcomeInnTravellerAction(
  state: GameState,
  options?: { customName?: string }
): { ok: boolean; reason?: string; guest?: LodgingGuest; message: string } {
  if (state.gameOver || state.victory) {
    return { ok: false, reason: 'campaign_inactive', message: 'Cannot admit guests after the campaign ends.' };
  }
  const cap = evaluateColonyInnCapacity(state);
  if (!cap.hasVacancy) {
    const blocker = formatVacancyBlocker(cap, state) ?? 'Need 1 spare bed & 4 surplus meals';
    return { ok: false, reason: 'no_vacancy', message: blocker };
  }
  const guest = attractInnTraveller(state, options?.customName ? { customName: options.customName } : undefined);
  if (!guest) {
    return {
      ok: false,
      reason: 'admit_failed',
      message: 'No traveller could be accommodated right now. Check spare beds and meals.',
    };
  }
  const rate = Math.round(guest.dailyBedFeeSilver + guest.dailyMealFeeSilver);
  return {
    ok: true,
    guest,
    message: `Welcomed ${guest.name} (${SKILL_DISPLAY_LABELS[guest.skill]} ${guest.skillLevel}) at ${rate} silver/day for ${guest.seasonLengthDays} days.`,
  };
}

/**
 * Interactive action: Buy a staying guest a hearth round (8 silver) for corroborated road intel.
 * Once per guest per world day — zero free exploits.
 */
export function askGuestRoadIntelAction(
  state: GameState,
  guestId: string
): { ok: boolean; reason?: string; summary?: string; message: string } {
  if (state.gameOver || state.victory) {
    return { ok: false, reason: 'campaign_inactive', message: 'Cannot gather road intel after the campaign ends.' };
  }
  const s = state as StateWithWorldAndSocial;
  const geo = s.geopoliticsLegacy17?.version === 1 ? s.geopoliticsLegacy17 : undefined;
  const guest = geo?.lodgingGuests.find((g) => g.id === guestId && g.status === 'staying');
  if (!guest) {
    return { ok: false, reason: 'guest_not_staying', message: 'That guest is no longer staying at the inn.' };
  }
  const today = getWorldDay(state);
  const alreadyAskedToday = (geo?.eyewitnessIntel ?? []).some(
    (item) => item.witnessName === guest.name && item.recordedWorldDay === today
  );
  if (alreadyAskedToday) {
    return { ok: false, reason: 'intel_cooldown', message: `${guest.name} already shared road intel today.` };
  }
  const silver = Math.floor(state.resources?.silver ?? 0);
  if (silver < INN_ROAD_INTEL_SILVER_COST) {
    return {
      ok: false,
      reason: 'insufficient_silver',
      message: `Need ${INN_ROAD_INTEL_SILVER_COST} silver for a hearth round (have ${silver}).`,
    };
  }

  state.resources.silver = silver - INN_ROAD_INTEL_SILVER_COST;
  const { histfigs, corridors } = ensureDynamicHistfigsAndCorridors(state);
  const targetCorridor =
    corridors.find((c) => c.controllingFactionId === guest.originFactionId) ??
    [...corridors].sort((a, b) => b.crimeIndex - a.crimeIndex)[0];
  const corId = targetCorridor?.corridorId ?? 'cor_frontier_road';
  const corName = targetCorridor?.name ?? 'Frontier Road';
  const claimKind =
    (targetCorridor?.crimeIndex ?? 30) >= 50
      ? 'imminent_invasion'
      : (targetCorridor?.priceIndexMultiplier ?? 1) >= 1.1
        ? 'smuggling_ring'
        : 'treaty_breach';
  const credibility = Math.max(58, Math.min(88, Math.round(56 + guest.hospitalityScore * 0.25)));

  recordEyewitnessIntel(state, {
    witnessName: guest.name,
    sourceLocationId: corId,
    subjectFactionId: guest.originFactionId,
    claimKind,
    credibility,
  });
  guest.hospitalityScore = Math.min(100, Math.round(guest.hospitalityScore + 2));

  const fig = histfigs.find((h) => h.homeCorridorId === corId) ?? histfigs[0];
  const figNote = fig ? `${fig.title} ${fig.name} (${fig.status})` : 'regional patrols';
  const summary = `${guest.name} reported ${claimKind.replace(/_/g, ' ')} near ${corName} (${credibility}% credibility; ${figNote}).`;
  return { ok: true, summary, message: `${summary} (-${INN_ROAD_INTEL_SILVER_COST} silver, +2 hospitality)` };
}

/**
 * Interactive action: Invite a well-hosted staying guest to join the colony permanently.
 * Requires hospitality >= 75, >= 2 days stayed, 35 silver stipend, surplus meals >= 4, and permanent bed capacity.
 */
export function recruitInnGuestAction(
  state: GameState,
  guestId: string
): { ok: boolean; reason?: string; pawn?: Pawn; message: string } {
  if (state.gameOver || state.victory) {
    return { ok: false, reason: 'campaign_inactive', message: 'Cannot recruit guests after the campaign ends.' };
  }
  const s = state as StateWithWorldAndSocial;
  const geo = s.geopoliticsLegacy17?.version === 1 ? s.geopoliticsLegacy17 : undefined;
  const guest = geo?.lodgingGuests.find((g) => g.id === guestId);
  if (!guest) {
    return { ok: false, reason: 'guest_not_found', message: 'Lodging guest record not found.' };
  }
  if (guest.status === 'joined_colony') {
    return { ok: false, reason: 'guest_already_joined', message: `${guest.name} already joined the colony.` };
  }
  if (guest.status !== 'staying') {
    return { ok: false, reason: 'guest_not_staying', message: `${guest.name} is not currently staying at the inn.` };
  }
  if (guest.hospitalityScore < INN_RECRUIT_MIN_HOSPITALITY) {
    return {
      ok: false,
      reason: 'insufficient_hospitality',
      message: `Need hospitality >= ${INN_RECRUIT_MIN_HOSPITALITY} before recruiting (currently ${Math.round(guest.hospitalityScore)}).`,
    };
  }
  if (guest.daysStayed < INN_RECRUIT_MIN_DAYS_STAYED) {
    return {
      ok: false,
      reason: 'insufficient_stay_days',
      message: `${guest.name} must stay at least ${INN_RECRUIT_MIN_DAYS_STAYED} days (${guest.daysStayed}/${INN_RECRUIT_MIN_DAYS_STAYED}).`,
    };
  }
  const silver = Math.floor(state.resources?.silver ?? 0);
  if (silver < INN_RECRUIT_SILVER_COST) {
    return {
      ok: false,
      reason: 'insufficient_silver',
      message: `Need ${INN_RECRUIT_SILVER_COST} silver signing stipend (have ${silver}).`,
    };
  }
  const cap = evaluateColonyInnCapacity(state);
  if (cap.spareMeals < 4) {
    return {
      ok: false,
      reason: 'insufficient_meal_buffer',
      message: `Need 4 surplus meals above 3-day safe buffer (have ${cap.spareMeals}).`,
    };
  }
  if (cap.totalBeds < cap.residentCount + 1) {
    return {
      ok: false,
      reason: 'insufficient_beds',
      message: 'Need a permanent colony bed before recruiting.',
    };
  }

  state.resources.silver = silver - INN_RECRUIT_SILVER_COST;
  guest.status = 'joined_colony';
  guest.departedWorldDay = getWorldDay(state);
  guest.returnOutcomeNote = `${guest.name} accepted permanent residency after warm hospitality (${Math.round(guest.hospitalityScore)}/100).`;

  const existingAnchor = state.pawns.find((p) => p.faction === 'colony' && !p.dead);
  const spawnX = existingAnchor?.x ?? Math.max(2, Math.floor((state.width || 24) / 2));
  const spawnY = existingAnchor?.y ?? Math.max(2, Math.floor((state.height || 18) / 2));
  const usedNames = new Set(state.pawns.map((p) => p.name));
  const pawn = createColonist(spawnX, spawnY, state.pawns.length, 'fists', usedNames);
  pawn.name = guest.name;
  pawn.skills[guest.skill] = Math.max(pawn.skills[guest.skill], guest.skillLevel);
  if (pawn.passions) {
    pawn.passions[guest.skill] = 2;
  }
  pawn.backstory = `Former ${resolveFactionLabel(state, guest.originFactionId)} Seasonal Hand`;
  if (pawn.lifeStats) {
    pawn.lifeStats.joinedDay = Math.max(1, Math.floor(state.day || 1));
  }
  addPawnMemory(state, pawn, {
    kind: 'recruited',
    moodDelta: 10,
    opinionDelta: 0,
    summary: `Settled permanently from the Frontier Inn (${Math.round(guest.hospitalityScore)} hospitality).`,
  });
  state.pawns.push(pawn);
  adjustFactionGoodwill(state, guest.originFactionId, 4);

  return {
    ok: true,
    pawn,
    message: `${guest.name} joined ${state.colonyName} permanently (-${INN_RECRUIT_SILVER_COST} silver, +4 faction goodwill).`,
  };
}

// ============================================================================
// Wave 10 Track 4: Politics, Laws/Edicts & Norland Leverage Hooks View-Model
// ============================================================================

export interface HookActionPreview {
  action: HookActionKind;
  label: string;
  targetStressDelta: number;
  scandalIntensity: number;
  scandalValence: -65;
  relationPenalty: number;
  effectSummary: string;
  consequenceWarning: string;
  retiresAllHooksOnSecret: boolean;
}

export interface SecretHookViewItem {
  id: string;
  secretId: string;
  secretKind: string;
  secretSummary: string;
  secretSeverity: number;
  holderId: string;
  holderName: string;
  targetId: string;
  targetName: string;
  strength: HookStrength;
  strengthLabel: string;
  usedCount: number;
  maxUses: number;
  usesRemaining: number;
  active: boolean;
  reason: string;
  canExercise: boolean;
  exerciseBlocker: string | null;
  actionPreviews: HookActionPreview[];
}

export interface WitnessedSecretViewItem {
  id: string;
  subjectId: string;
  subjectName: string;
  kindLabel: string;
  summary: string;
  severity: number;
  witnessNames: string[];
  revealedPublicly: boolean;
  leverageCount: number;
}

export interface ColonistApprovalBreakdownItem {
  pawnId: string;
  pawnName: string;
  creedLabel: string;
  stance: 'approving' | 'neutral' | 'protesting';
  pressure: number;
  grievance: string | null;
  edictReaction: string;
}

export interface PoliticsHooksViewModel {
  mayor: {
    active: boolean;
    pawnId: string | null;
    name: string | null;
    trait: string | null;
    electedDay: number | null;
    mandatePledge: string | null;
    mandateDueDay: number | null;
    mandateOutcome: 'kept' | 'missed' | null;
    backersCount: number;
    runnerUp: string | null;
    stewardName: string | null;
    termsRecorded: number;
    eligibleVotersCount: number;
    canHoldElection: boolean;
    electionStatusText: string;
    electionBlocker: string | null;
  };
  lawsAndEdicts: {
    activeEdictId: EdictId;
    activeEdictName: string;
    activeEdictEffect: string;
    activeEdictTradeoff: string;
    allEdicts: Array<{
      id: EdictId;
      name: string;
      effect: string;
      tradeoff: string;
      active: boolean;
    }>;
    approvingCount: number;
    neutralCount: number;
    protestingCount: number;
    colonistBreakdown: ColonistApprovalBreakdownItem[];
    activeMovement: {
      causeName: string;
      stage: 'petition' | 'rebellion';
      speakerName: string;
      memberCount: number;
      fixHint: string;
      accordActive: boolean;
    } | null;
    charter: {
      rightToHearing: boolean;
      requireCorroboratingWitness: boolean;
      maxProportionalPenalty: string;
      lawCasesCount: number;
      justiceReputation: number;
    };
  };
  secretsAndHooks: {
    witnessedSecrets: WitnessedSecretViewItem[];
    hooks: SecretHookViewItem[];
    activeHooksCount: number;
    exhaustedHooksCount: number;
  };
}

function buildHookActionPreviews(strength: HookStrength, severity: number): HookActionPreview[] {
  const baseStress = strength === 'strong' ? 36 : 20;
  const exposeStress = Math.round(severity * 0.75);
  const scandalIntensity = strength === 'strong' ? 78 : 56;
  const silverDemand = strength === 'strong' ? 18 : 9;
  const voteCompliance = strength === 'strong' ? 30 : 18;
  const favorCompliance = strength === 'strong' ? 24 : 14;
  const blackmailRel = strength === 'strong' ? -22 : -14;

  return [
    {
      action: 'demand_favor',
      label: 'Demand Favor',
      targetStressDelta: baseStress,
      scandalIntensity,
      scandalValence: -65,
      relationPenalty: -12,
      effectSummary: `+${favorCompliance} coerced compliance`,
      consequenceWarning: `CK3 Stress +${baseStress}, Scandal memory (intensity ${scandalIntensity}, valence -65), Relation -12.`,
      retiresAllHooksOnSecret: false,
    },
    {
      action: 'block_vote',
      label: 'Block Council Vote',
      targetStressDelta: baseStress,
      scandalIntensity,
      scandalValence: -65,
      relationPenalty: -16,
      effectSummary: `+${voteCompliance} coerced vote compliance`,
      consequenceWarning: `CK3 Stress +${baseStress}, Scandal memory (intensity ${scandalIntensity}, valence -65), Relation -16.`,
      retiresAllHooksOnSecret: false,
    },
    {
      action: 'blackmail_silver',
      label: `Extort Silver (up to ${silverDemand}s)`,
      targetStressDelta: baseStress,
      scandalIntensity,
      scandalValence: -65,
      relationPenalty: blackmailRel,
      effectSummary: `Extorts up to ${silverDemand} silver`,
      consequenceWarning: `CK3 Stress +${baseStress}, Scandal memory (intensity ${scandalIntensity}, valence -65), Relation ${blackmailRel}.`,
      retiresAllHooksOnSecret: false,
    },
    {
      action: 'expose_secret',
      label: 'Expose Secret Publicly',
      targetStressDelta: exposeStress,
      scandalIntensity,
      scandalValence: -65,
      relationPenalty: -25,
      effectSummary: 'Public scandal; retires all hooks on this secret',
      consequenceWarning: `CK3 Stress +${exposeStress}, Public Scandal memory (intensity ${scandalIntensity}, valence -65), retires all hooks on secret.`,
      retiresAllHooksOnSecret: true,
    },
  ];
}

/**
 * Pure read-only view-model for active Mayor, Election Status, Laws/Edicts with
 * colonist approval/protest breakdown, and Norland Witnessed Secrets & Leverage Hooks.
 */
export function buildPoliticsHooksViewModel(state: GameState): PoliticsHooksViewModel {
  const s = state as StateWithWorldAndSocial;
  const safePawns = Array.isArray(s.pawns) ? s.pawns : [];
  const safeState: GameState = {
    ...s,
    pawns: safePawns,
    resources: s.resources ?? {
      wood: 0,
      steel: 0,
      stone: 0,
      raw_food: 0,
      meal: 0,
      medicine: 0,
      silver: 0,
    },
  };

  // 1. Mayor & Election Status
  const lead = leadership(safeState);
  const living = residents(safeState);
  const eligibleVoters = living.filter(
    (p) => !p.isYouth && (p.age == null || p.age >= 18) && !p.downed && !p.awayOnExpeditionId && !p.mentalBreakType
  );
  const activeMandate =
    lead.mayor && lead.last?.pawnId === lead.mayor.id ? lead.last.mandate : undefined;
  let electionBlocker: string | null = null;
  if (s.gameOver) electionBlocker = 'Colony has fallen';
  else if (s.victory) electionBlocker = 'Campaign already concluded';
  else if (lead.mayor) electionBlocker = `${lead.mayor.name} is currently serving as Mayor`;
  else if (eligibleVoters.length < 4) {
    electionBlocker = `Need 4 eligible adult colonists to hold election (${eligibleVoters.length}/4)`;
  }

  const electionStatusText = lead.mayor
    ? `Incumbent Mayor: ${lead.mayor.name}${lead.last?.electedDay != null ? ` (elected Day ${lead.last.electedDay})` : ''}`
    : eligibleVoters.length >= 4
      ? `Seat vacant — ${eligibleVoters.length} eligible voters ready to elect a Mayor`
      : `Seat vacant — ${eligibleVoters.length}/4 eligible adult voters at camp`;

  // 2. Laws / Edicts & Colonist Approval / Protest Breakdown
  const activeEdictId: EdictId = s.activeEdict ?? 'balanced';
  const activeEdictDef = COLONY_EDICTS.find((e) => e.id === activeEdictId) ?? COLONY_EDICTS[0];
  const bState = beliefState(safeState);
  const bRoster = safePawns.length > 0 ? beliefRoster(safeState) : [];
  const movement = bState?.movement;

  const creedNames: Record<string, string> = {
    lantern: 'Lantern Faith',
    commons: 'Common Share',
    free: 'Free Hands',
  };

  const colonistBreakdown: ColonistApprovalBreakdownItem[] = bRoster.map((row) => {
    const inMovement = Boolean(movement?.members.includes(row.p.id));
    const edictGrievance =
      activeEdictId === 'overtime'
        ? 'Strained by Emergency Overtime (-6 mood)'
        : activeEdictId === 'martial_law'
          ? 'Resents Frontier Militia curfews (-5 mood)'
          : activeEdictId === 'generous_rations'
            ? 'Welcomes Generous Rations (+7 mood)'
            : activeEdictId === 'open_hospitality'
              ? 'Supports Open Frontier trade'
              : 'Content with Balanced Charter';

    const isProtesting = inMovement || row.pressure >= 24 || Boolean(row.reason && (row.reason === 'Overtime' || row.reason === 'Martial law'));
    const isApproving = !isProtesting && (row.p.mood ?? 60) >= 62 && row.pressure < 10;
    const stance: ColonistApprovalBreakdownItem['stance'] = isProtesting
      ? 'protesting'
      : isApproving
        ? 'approving'
        : 'neutral';

    return {
      pawnId: row.p.id,
      pawnName: row.p.name,
      creedLabel: creedNames[row.creed] ?? row.creed,
      stance,
      pressure: Math.round(row.pressure),
      grievance: row.reason ?? null,
      edictReaction: edictGrievance,
    };
  });

  const approvingCount = colonistBreakdown.filter((c) => c.stance === 'approving').length;
  const protestingCount = colonistBreakdown.filter((c) => c.stance === 'protesting').length;
  const neutralCount = colonistBreakdown.filter((c) => c.stance === 'neutral').length;

  const legacy = s.societyLegacy16?.version === 1 ? s.societyLegacy16 : undefined;
  const charter = {
    rightToHearing: legacy?.charter?.rightToHearing ?? true,
    requireCorroboratingWitness: legacy?.charter?.requireCorroboratingWitness ?? true,
    maxProportionalPenalty: (legacy?.charter?.maxProportionalPenalty ?? 'detention').replace(/_/g, ' '),
    lawCasesCount: legacy?.lawCases?.length ?? 0,
    justiceReputation: Math.round(legacy?.justiceReputation ?? 65),
  };

  // 3. Witnessed Secrets & Leverage Hooks (Norland / CK3)
  const rawSecrets = Array.isArray(legacy?.secrets) ? legacy!.secrets : [];
  const rawHooks = Array.isArray(legacy?.secretHooks) ? legacy!.secretHooks : [];

  const witnessedSecrets: WitnessedSecretViewItem[] = rawSecrets.map((sec) => ({
    id: sec.id,
    subjectId: sec.subjectId,
    subjectName: resolvePawnName(safeState, sec.subjectId),
    kindLabel: sec.kind.replace(/_/g, ' '),
    summary: sec.summary,
    severity: Math.round(sec.severity),
    witnessNames: (sec.holderIds ?? [])
      .filter((id) => id !== sec.subjectId)
      .map((id) => resolvePawnName(safeState, id)),
    revealedPublicly: Boolean(sec.revealedPublicly),
    leverageCount: sec.leverageHistory?.length ?? 0,
  }));

  const hooks: SecretHookViewItem[] = rawHooks.map((h) => {
    const sec = rawSecrets.find((item) => item.id === h.secretId);
    const usesRemaining = Math.max(0, h.maxUses - h.usedCount);
    const holderAlive = safePawns.some((p) => p.id === h.holderId && p.faction === 'colony' && !p.dead);
    const targetAlive = safePawns.some((p) => p.id === h.targetId && p.faction === 'colony' && !p.dead);

    let exerciseBlocker: string | null = null;
    if (s.gameOver) exerciseBlocker = 'Colony has fallen';
    else if (s.victory) exerciseBlocker = 'Campaign already concluded';
    else if (!h.active || usesRemaining <= 0) exerciseBlocker = 'Hook exhausted';
    else if (!sec || !sec.holderIds.includes(h.holderId)) exerciseBlocker = 'Holder lacks witness proof of secret';
    else if (!holderAlive || !targetAlive) exerciseBlocker = 'Participant is no longer an active colonist';

    return {
      id: h.id,
      secretId: h.secretId,
      secretKind: (sec?.kind ?? 'secret').replace(/_/g, ' '),
      secretSummary: sec?.summary ?? h.reason,
      secretSeverity: Math.round(sec?.severity ?? 50),
      holderId: h.holderId,
      holderName: resolvePawnName(safeState, h.holderId),
      targetId: h.targetId,
      targetName: resolvePawnName(safeState, h.targetId),
      strength: h.strength,
      strengthLabel: h.strength === 'strong' ? 'Strong Hook (3 uses)' : 'Weak Hook (1 use)',
      usedCount: h.usedCount,
      maxUses: h.maxUses,
      usesRemaining,
      active: Boolean(h.active && usesRemaining > 0),
      reason: h.reason,
      canExercise: exerciseBlocker === null,
      exerciseBlocker,
      actionPreviews: buildHookActionPreviews(h.strength, Math.round(sec?.severity ?? 50)),
    };
  });

  return {
    mayor: {
      active: Boolean(lead.mayor),
      pawnId: lead.mayor?.id ?? null,
      name: lead.mayor?.name ?? null,
      trait: lead.mayor?.trait ?? null,
      electedDay: lead.mayor && lead.last?.pawnId === lead.mayor.id ? lead.last.electedDay ?? null : null,
      mandatePledge: activeMandate?.pledge ?? null,
      mandateDueDay: activeMandate?.due ?? null,
      mandateOutcome: activeMandate?.outcome ?? null,
      backersCount: activeMandate?.backers?.length ?? 0,
      runnerUp: activeMandate?.runnerUp ?? null,
      stewardName: lead.steward?.name ?? null,
      termsRecorded: lead.history.length,
      eligibleVotersCount: eligibleVoters.length,
      canHoldElection: electionBlocker === null,
      electionStatusText,
      electionBlocker,
    },
    lawsAndEdicts: {
      activeEdictId,
      activeEdictName: activeEdictDef.name,
      activeEdictEffect: activeEdictDef.effect,
      activeEdictTradeoff: activeEdictDef.tradeoff,
      allEdicts: COLONY_EDICTS.map((ed) => ({
        id: ed.id,
        name: ed.name,
        effect: ed.effect,
        tradeoff: ed.tradeoff,
        active: ed.id === activeEdictId,
      })),
      approvingCount,
      neutralCount,
      protestingCount,
      colonistBreakdown,
      activeMovement: movement
        ? {
            causeName: causes[movement.cause]?.name ?? movement.cause,
            stage: movement.stage,
            speakerName: resolvePawnName(safeState, movement.speaker),
            memberCount: movement.members.length,
            fixHint: causes[movement.cause]?.fix ?? '',
            accordActive: Boolean(movement.accord && !movement.accord.broken && movement.accord.until > (s.gameTime ?? 0)),
          }
        : null,
      charter,
    },
    secretsAndHooks: {
      witnessedSecrets,
      hooks,
      activeHooksCount: hooks.filter((h) => h.active).length,
      exhaustedHooksCount: hooks.filter((h) => !h.active).length,
    },
  };
}

/**
 * Interactive action: Exercise a witnessed Norland/CK3 secret hook with authentic stress & scandal consequences.
 */
export function exerciseHookAction(
  state: GameState,
  hookId: string,
  action: HookActionKind,
  holderId?: string
): HookUseResult & { message: string } {
  if (state.gameOver || state.victory) {
    return { ok: false, reason: 'campaign_inactive', message: 'Cannot exercise leverage hooks after the campaign ends.' };
  }
  const res = exerciseSecretHook(state, hookId, action, { holderId });
  if (!res.ok) {
    return {
      ...res,
      message: `Hook could not be exercised (${(res.reason ?? 'blocked').replace(/_/g, ' ')}).`,
    };
  }
  const stressNote = res.targetStressDelta ? ` · Target CK3 Stress +${res.targetStressDelta}` : '';
  const silverNote = res.silverTransferred && res.silverTransferred > 0 ? ` · +${res.silverTransferred} silver` : '';
  return {
    ...res,
    message: `${res.outcome ?? 'Secret hook exercised.'}${stressNote}${silverNote}`,
  };
}

/**
 * Interactive action: Hold a colony Mayor election when the seat is vacant and >= 4 adult residents are present.
 */
export function holdColonyElectionAction(state: GameState): { ok: boolean; winnerName?: string; message: string } {
  if (state.gameOver || state.victory) {
    return { ok: false, message: 'Cannot hold an election after the campaign ends.' };
  }
  const winner = electMayor(state, residents(state));
  if (!winner) {
    return {
      ok: false,
      message: 'Election requirements not met (seat must be vacant with at least 4 eligible adult colonists).',
    };
  }
  return { ok: true, winnerName: winner.name, message: `${winner.name} was elected Mayor of ${state.colonyName}!` };
}

// ============================================================================
// Wave 14 Track 2: Civic Charter Edicts, Frontier Festivals & Citizen Venues
// ============================================================================

export interface CharterEdictViewItem {
  id: ColonyEdictId;
  label: string;
  upside: string;
  downside: string;
  active: boolean;
  enactedDay: number | null;
  canEnact: boolean;
  canRepeal: boolean;
  disabledReason: string | null;
}

export interface CivicCharterEdictsViewModel {
  activeCount: number;
  maxActive: number;
  slotsFull: boolean;
  slotSummary: string;
  edicts: CharterEdictViewItem[];
  modifiers: ColonyEdictModifiers;
}

export const FRONTIER_FESTIVAL_KINDS: readonly ColonyFestivalKind[] = [
  'harvest_feast',
  'victory_toast',
  'winter_hearth',
  'founding_day',
] as const;

const FRONTIER_FESTIVAL_COPY: Record<
  ColonyFestivalKind,
  { title: string; subtitle: string }
> = {
  harvest_feast: {
    title: 'Harvest Feast',
    subtitle: 'Share the harvest bounty around the hearth tables.',
  },
  victory_toast: {
    title: 'Victory Toast',
    subtitle: 'Raise mugs together after defending the frontier.',
  },
  winter_hearth: {
    title: 'Winter Hearth Festival',
    subtitle: 'Warm broth and stories to lift winter spirits.',
  },
  founding_day: {
    title: 'Founding Day Jubilee',
    subtitle: 'Lanterns, bread, and songs honoring the settlement.',
  },
};

const EMERGENCY_BLOCKER_LABELS: Record<string, string> = {
  active_raid: 'active raid',
  pending_raid_negotiation: 'raid parley',
  active_fire: 'active fire',
  medical_emergency: 'medical emergency',
};

export interface FrontierFestivalOptionView {
  kind: ColonyFestivalKind;
  title: string;
  subtitle: string;
  mealCost: number;
  moodBonus: number;
  stressRelief: number;
  bondGain: number;
  effectSummary: string;
  canHost: boolean;
  disabledReason: string | null;
}

export interface ActiveFestivalBannerView {
  active: boolean;
  title: string;
  kind: ColonyFestivalKind | null;
  day: number;
  mealsSpent: number;
  participantCount: number;
  moodBonusApplied: number;
  stressReducedTotal: number;
  workOutputMult: number;
  charterWorkTradeoffNote: string | null;
}

export interface FrontierFestivalsViewModel {
  isFestivalToday: boolean;
  activeBanner: ActiveFestivalBannerView | null;
  eligibility: ColonyFestivalEligibility;
  festivalCharterActive: boolean;
  availableMeals: number;
  requiredMealReserve: number;
  mealCost: number;
  cooldownRemainingDays: number;
  cooldownDaysTotal: number;
  emergencyBlockers: string[];
  disabledReason: string | null;
  canHostAny: boolean;
  festivals: FrontierFestivalOptionView[];
  recentHistory: Array<{
    id: string;
    day: number;
    kind: ColonyFestivalKind;
    title: string;
    mealsSpent: number;
    participantCount: number;
    moodBonusApplied: number;
  }>;
}

export const CITIZEN_VENUES_EMPTY_STATE =
  'Builds organically once an enclosed Tavern or Hearth Cafe opens and thrives.';

export interface CitizenVenueViewItem {
  id: string;
  name: string;
  kind: EnterpriseKind;
  venueType: 'tavern_bar' | 'hearth_cafe' | null;
  venueKindLabel: string;
  proprietorId: string;
  proprietorName: string;
  active: boolean;
  patronsServed: number;
  revenueSilver: number;
  balanceSilver: number;
  reputation: number;
  stockTotal: number;
  toolsDurability: number;
  openedDay: number;
}

export interface PrivateCitizenVenuesViewModel {
  venues: CitizenVenueViewItem[];
  activeCount: number;
  totalCount: number;
  totalPatronsServed: number;
  totalRevenueSilver: number;
  totalBalanceSilver: number;
  tavernCount: number;
  hearthCafeCount: number;
  emptyStateMessage: string;
}

function buildSafeGovernanceState(state: GameState): StateWithOptionalDepth {
  const s = state as StateWithOptionalDepth;
  return {
    ...s,
    day: Math.max(1, Math.floor(s.day || 1)),
    pawns: Array.isArray(s.pawns) ? s.pawns : [],
    tiles: Array.isArray(s.tiles) ? s.tiles : [],
    resources: s.resources ?? {
      wood: 0,
      steel: 0,
      stone: 0,
      raw_food: 0,
      meal: 0,
      medicine: 0,
      silver: 0,
    },
  };
}

function formatFestivalDisabledReason(
  state: GameState,
  eligibility: ColonyFestivalEligibility
): string | null {
  if (state.gameOver) return 'Colony has fallen';
  if (state.victory) return 'Campaign already concluded';
  if (eligibility.allowed) return null;
  if (eligibility.participantCount < 1) {
    return 'Need at least 1 active colonist at camp';
  }
  if (eligibility.emergencyBlockers.length > 0) {
    const labels = eligibility.emergencyBlockers.map(
      (code) => EMERGENCY_BLOCKER_LABELS[code] ?? code.replace(/_/g, ' ')
    );
    return `Blocked during emergency: ${labels.join(', ')}`;
  }
  if (eligibility.cooldownRemainingDays > 0) {
    return `Cooldown active: ${eligibility.cooldownRemainingDays} day${
      eligibility.cooldownRemainingDays === 1 ? '' : 's'
    } remaining`;
  }
  const needed = eligibility.mealCost + eligibility.requiredMealReserve;
  return `Need ${needed} meals (${eligibility.mealCost} cost + ${eligibility.requiredMealReserve} reserve; have ${eligibility.availableMeals})`;
}

/**
 * Pure read-only view-model for Wave 13 Civic Charter Edicts (max 2 active).
 * Never mutates state or allocates societyLegacy16 on fresh/sparse saves.
 */
export function buildCivicCharterEdictsViewModel(state: GameState): CivicCharterEdictsViewModel {
  const safeState = buildSafeGovernanceState(state);
  const activeList = getActiveColonyEdicts(safeState);
  const activeMap = new Map(activeList.map((entry) => [entry.id, entry.enactedDay]));
  const modifiers = getActiveEdictModifiers(safeState);
  const activeCount = activeList.length;
  const maxActive = MAX_ACTIVE_COLONY_EDICTS;
  const slotsFull = activeCount >= maxActive;
  const campaignEnded = Boolean(safeState.gameOver || safeState.victory);
  const campaignReason = safeState.gameOver
    ? 'Colony has fallen'
    : safeState.victory
      ? 'Campaign already concluded'
      : null;

  const edicts: CharterEdictViewItem[] = COLONY_EDICT_IDS.map((id) => {
    const def = COLONY_EDICT_CATALOG[id];
    const enactedDay = activeMap.get(id) ?? null;
    const active = enactedDay !== null;
    const canEnact = !campaignEnded && !active && !slotsFull;
    const canRepeal = !campaignEnded && active;

    let disabledReason: string | null = null;
    if (campaignReason) {
      disabledReason = campaignReason;
    } else if (!active && slotsFull) {
      disabledReason = `Max ${maxActive}/${maxActive} charter edicts active — repeal one first`;
    }

    return {
      id,
      label: def.label,
      upside: def.upside,
      downside: def.downside,
      active,
      enactedDay,
      canEnact,
      canRepeal,
      disabledReason,
    };
  });

  return {
    activeCount,
    maxActive,
    slotsFull,
    slotSummary: `${activeCount}/${maxActive} Active`,
    edicts,
    modifiers,
  };
}

/**
 * Interactive action: Enact a Wave 13 Civic Charter Edict (strict max-2 enforcement).
 */
export function enactCharterEdictAction(
  state: GameState,
  edictId: ColonyEdictId
): ColonyEdictActionResult & { message: string } {
  if (state.gameOver || state.victory) {
    const modifiers = getActiveEdictModifiers(buildSafeGovernanceState(state));
    return {
      ok: false,
      reason: 'campaign_inactive',
      edictId,
      activeEdicts: modifiers.activeEdicts,
      modifiers,
      message: 'Cannot change charter edicts after the campaign ends.',
    };
  }
  const res = enactCharterEdict(state, edictId);
  if (res.ok) {
    return { ...res, message: res.reason };
  }
  if (res.reason === 'max_edicts_reached') {
    return {
      ...res,
      message: `Cannot enact: ${MAX_ACTIVE_COLONY_EDICTS}/${MAX_ACTIVE_COLONY_EDICTS} charter edict slots are full. Repeal an active edict first.`,
    };
  }
  if (res.reason === 'already_active') {
    return {
      ...res,
      message: `${COLONY_EDICT_CATALOG[edictId]?.label ?? edictId} is already active.`,
    };
  }
  return {
    ...res,
    message: `Could not enact charter edict (${res.reason.replace(/_/g, ' ')}).`,
  };
}

/**
 * Interactive action: Repeal an active Wave 13 Civic Charter Edict.
 */
export function repealCharterEdictAction(
  state: GameState,
  edictId: ColonyEdictId
): ColonyEdictActionResult & { message: string } {
  if (state.gameOver || state.victory) {
    const modifiers = getActiveEdictModifiers(buildSafeGovernanceState(state));
    return {
      ok: false,
      reason: 'campaign_inactive',
      edictId,
      activeEdicts: modifiers.activeEdicts,
      modifiers,
      message: 'Cannot repeal charter edicts after the campaign ends.',
    };
  }
  const res = repealCharterEdict(state, edictId);
  if (res.ok) {
    return { ...res, message: res.reason };
  }
  if (res.reason === 'not_active') {
    return {
      ...res,
      message: `${COLONY_EDICT_CATALOG[edictId]?.label ?? edictId} is not currently active.`,
    };
  }
  return {
    ...res,
    message: `Could not repeal charter edict (${res.reason.replace(/_/g, ' ')}).`,
  };
}

/**
 * Interactive action: 1-tap toggle for a Civic Charter Edict (Repeal if active, Enact if inactive).
 */
export function toggleCharterEdictAction(
  state: GameState,
  edictId: ColonyEdictId
): ColonyEdictActionResult & { action: 'enact' | 'repeal'; message: string } {
  const isActive = getActiveColonyEdicts(buildSafeGovernanceState(state)).some((e) => e.id === edictId);
  if (isActive) {
    return { ...repealCharterEdictAction(state, edictId), action: 'repeal' };
  }
  return { ...enactCharterEdictAction(state, edictId), action: 'enact' };
}

/**
 * Pure read-only view-model for Wave 13 Frontier Festivals.
 * Never mutates state or allocates civicPolitics16 on fresh/sparse saves.
 */
export function buildFrontierFestivalsViewModel(state: GameState): FrontierFestivalsViewModel {
  const safeState = buildSafeGovernanceState(state);
  const eligibility = canHoldColonyFestival(safeState);
  const mods = getActiveEdictModifiers(safeState);
  const festivalCharterActive = mods.activeEdicts.includes('festival_charter');
  const isFestivalToday = isColonyFestivalDay(safeState);
  const workOutputMult = getEffectiveFestivalWorkMultiplier(safeState);
  const politics = safeState.civicPolitics16?.version === 1 ? safeState.civicPolitics16 : undefined;
  const rawHistory: ColonyFestivalRecord[] = Array.isArray(politics?.festivalHistory)
    ? politics!.festivalHistory!
    : [];

  const moodBonus = 10 + mods.festivalMoodBonus;
  const stressRelief = 22 + mods.festivalStressReliefBonus;
  const bondGain = 4 + mods.festivalBondGainBonus;
  const effectSummary = `+${moodBonus} mood · -${stressRelief} stress · +${bondGain} bonds`;

  const disabledReason = formatFestivalDisabledReason(safeState, eligibility);
  const canHostAny = !safeState.gameOver && !safeState.victory && eligibility.allowed;

  let activeBanner: ActiveFestivalBannerView | null = null;
  if (isFestivalToday) {
    const todayRecord = [...rawHistory].reverse().find((r) => r.day === safeState.day) ?? null;
    const workPenaltyPct = workOutputMult < 1 ? Math.round((1 - workOutputMult) * 100) : 0;
    activeBanner = {
      active: true,
      title: todayRecord?.title ?? 'Frontier Celebration',
      kind: todayRecord?.kind ?? null,
      day: safeState.day,
      mealsSpent: todayRecord?.mealsSpent ?? 0,
      participantCount: todayRecord?.participantIds?.length ?? eligibility.participantCount,
      moodBonusApplied: todayRecord?.moodBonusApplied ?? moodBonus,
      stressReducedTotal: Math.round(todayRecord?.stressReducedTotal ?? 0),
      workOutputMult,
      charterWorkTradeoffNote:
        workPenaltyPct > 0
          ? `Festival Charter tradeoff: -${workPenaltyPct}% work output today`
          : null,
    };
  }

  const festivals: FrontierFestivalOptionView[] = FRONTIER_FESTIVAL_KINDS.map((kind) => {
    const copy = FRONTIER_FESTIVAL_COPY[kind];
    return {
      kind,
      title: copy.title,
      subtitle: copy.subtitle,
      mealCost: eligibility.mealCost,
      moodBonus,
      stressRelief,
      bondGain,
      effectSummary,
      canHost: canHostAny,
      disabledReason,
    };
  });

  const recentHistory = [...rawHistory]
    .slice(-3)
    .reverse()
    .map((r) => ({
      id: r.id,
      day: r.day,
      kind: r.kind,
      title: r.title,
      mealsSpent: r.mealsSpent,
      participantCount: r.participantIds.length,
      moodBonusApplied: r.moodBonusApplied,
    }));

  return {
    isFestivalToday,
    activeBanner,
    eligibility,
    festivalCharterActive,
    availableMeals: eligibility.availableMeals,
    requiredMealReserve: eligibility.requiredMealReserve,
    mealCost: eligibility.mealCost,
    cooldownRemainingDays: eligibility.cooldownRemainingDays,
    cooldownDaysTotal: FESTIVAL_COOLDOWN_DAYS,
    emergencyBlockers: [...eligibility.emergencyBlockers],
    disabledReason,
    canHostAny,
    festivals,
    recentHistory,
  };
}

/**
 * Interactive action: Host a Frontier Festival. Strictly enforces real meal cost,
 * reserve buffer, cooldown, and emergency blockers (NEVER free!).
 */
export function hostFrontierFestivalAction(
  state: GameState,
  kind: ColonyFestivalKind
): TriggerColonyFestivalResult & { message: string } {
  const safeState = buildSafeGovernanceState(state);
  if (state.gameOver || state.victory) {
    const eligibility = canHoldColonyFestival(safeState, kind);
    return {
      ok: false,
      reason: 'campaign_inactive',
      eligibility,
      message: 'Cannot host a festival after the campaign ends.',
    };
  }
  const res = triggerColonyFestival(state, kind);
  if (res.ok && res.festival) {
    return {
      ...res,
      message: `${res.festival.title} hosted! Spent ${res.festival.mealsSpent} meals for ${res.festival.participantIds.length} colonists (+${res.festival.moodBonusApplied} mood).`,
    };
  }
  const friendly =
    formatFestivalDisabledReason(state, res.eligibility) ??
    `Festival unavailable (${res.reason.replace(/_/g, ' ')}).`;
  return {
    ...res,
    message: friendly,
  };
}

/**
 * Pure read-only view-model for organically opened citizen-run Frontier Taverns
 * and Hearth Cafes (and other private citizen venues). Zero state mutations.
 */
export function buildPrivateCitizenVenuesViewModel(state: GameState): PrivateCitizenVenuesViewModel {
  const s = state as StateWithOptionalDepth;
  const politics = s.civicPolitics16?.version === 1 ? s.civicPolitics16 : undefined;
  const rawEnterprises: PrivateEnterprise[] = Array.isArray(politics?.enterprises)
    ? politics!.enterprises
    : [];

  const venues: CitizenVenueViewItem[] = rawEnterprises.map((ent) => ({
    id: ent.id,
    name: ent.name,
    kind: ent.kind,
    venueType: ent.venueType ?? null,
    venueKindLabel: resolveVenueKindLabel(ent.kind, ent.venueType),
    proprietorId: ent.proprietorId,
    proprietorName: ent.proprietorName || resolvePawnName(state, ent.proprietorId),
    active: Boolean(ent.active),
    patronsServed: Math.max(0, Math.round(ent.totalServings || 0)),
    revenueSilver: Math.max(0, Math.round(ent.totalRevenueSilver || 0)),
    balanceSilver: Math.max(0, Math.round(ent.privateSilver || 0)),
    reputation: Math.max(0, Math.round(ent.reputation || 0)),
    stockTotal: Object.values(ent.stock ?? {}).reduce(
      (sum, qty) => sum + Math.max(0, Math.round(qty || 0)),
      0
    ),
    toolsDurability: Math.max(0, Math.round(ent.toolsDurability || 0)),
    openedDay: Math.max(1, Math.floor(ent.openedDay || 1)),
  }));

  return {
    venues,
    activeCount: venues.filter((v) => v.active).length,
    totalCount: venues.length,
    totalPatronsServed: venues.reduce((sum, v) => sum + v.patronsServed, 0),
    totalRevenueSilver: venues.reduce((sum, v) => sum + v.revenueSilver, 0),
    totalBalanceSilver: venues.reduce((sum, v) => sum + v.balanceSilver, 0),
    tavernCount: venues.filter(
      (v) => v.venueType === 'tavern_bar' || (!v.venueType && v.kind === 'tavern')
    ).length,
    hearthCafeCount: venues.filter((v) => v.venueType === 'hearth_cafe').length,
    emptyStateMessage: CITIZEN_VENUES_EMPTY_STATE,
  };
}

export const FAMILY_DYNASTY_EMPTY_STATE =
  'No bonded frontier couples, children, or named heirlooms yet. As colonists share meals and shelter around the hearth, bonded couples pledge kinship oaths, mentor kin, and inscribe named family heirlooms.';

export const FAMILY_GROWTH_EXPLANATION =
  'When Open, sheltered bonded couples with spare sheltered beds and surplus meals can raise Generation-2 children. Zero free resources or gear are granted.';

const FAMILY_LIFE_STAGE_LABELS: Record<FamilyLifeStage, string> = {
  child: 'Child',
  youth: 'Youth',
  adult: 'Adult',
  elder: 'Elder',
};

const FAMILY_SKILL_LABELS: Record<SkillKey, string> = {
  shooting: 'Shooting',
  melee: 'Melee',
  construction: 'Construction',
  mining: 'Mining',
  growing: 'Growing',
  cooking: 'Cooking',
  medical: 'Medical',
  intellectual: 'Intellectual',
};

export interface FamilyDynastyCoupleView {
  id: string;
  houseName: string;
  spouseIds: string[];
  spouseNames: string[];
  childIds: string[];
  childNames: string[];
  heirName: string | null;
  heirloomNames: string[];
  highestGeneration: number;
  isCouple: boolean;
}

export interface FamilyDynastyLineageLinkView {
  childId: string;
  childName: string;
  generation: number;
  lifeStage: FamilyLifeStage;
  lifeStageLabel: string;
  parentIds: string[];
  parentNames: string[];
  alive: boolean;
}

export interface FamilyDynastyMentorshipView {
  mentorId: string;
  mentorName: string;
  learnerId: string;
  learnerName: string;
  skill: SkillKey;
  skillLabel: string;
  sessions: number;
  totalXpShared: number;
  lastSessionDay: number;
}

export interface FamilyDynastyHeirloomView {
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

export interface FamilyDynastyUiViewModel {
  summary: FamilyTreeSummary;
  headline: string;
  highestGeneration: number;
  gen1FoundersCount: number;
  gen2FrontierBornCount: number;
  gen2PlusCount: number;
  totalLivingColonists: number;
  lifeStageCounts: Record<FamilyLifeStage, number>;
  couples: FamilyDynastyCoupleView[];
  activeCouplesCount: number;
  parentChildLinks: FamilyDynastyLineageLinkView[];
  mentorshipPairs: FamilyDynastyMentorshipView[];
  heirlooms: FamilyDynastyHeirloomView[];
  recentMilestones: FamilyLineageMilestone[];
  familyGrowthOptIn: boolean;
  gatesInviteOpen: boolean;
  familyGrowthStatusLabel: 'Open' | 'Closed';
  familyGrowthToggleLabel: 'Family Growth: Open' | 'Family Growth: Closed';
  familyGrowthExplanation: string;
  canToggleFamilyGrowth: boolean;
  isEmpty: boolean;
  emptyStateMessage: string;
}

function buildSafeFamilySummary(state: StateWithOptionalDepth): FamilyTreeSummary {
  const safeState: StateWithOptionalDepth = {
    ...state,
    pawns: Array.isArray(state.pawns) ? state.pawns : [],
  };
  return getFamilyTreeSummary(safeState);
}

/**
 * Pure read-only view-model builder for the Wave 16 Frontier Family Tree & Generations panel.
 * Reads live Wave 15 family legacy state via `getFamilyTreeSummary` without mutating `state`.
 */
export function buildFamilyDynastyUiViewModel(state: GameState): FamilyDynastyUiViewModel {
  const s = state as StateWithOptionalDepth;
  const pawns = Array.isArray(s.pawns) ? s.pawns : [];
  const pawnById = new Map<string, Pawn>(pawns.map((p) => [p.id, p]));
  const fl = s.everydayBonds16?.version === 1 ? s.everydayBonds16.familyLegacy : undefined;

  const summary = buildSafeFamilySummary(s);
  const gen1FoundersCount = summary.generationCounts[1] ?? 0;
  let gen2PlusCount = 0;
  for (const [genKey, count] of Object.entries(summary.generationCounts)) {
    const genNum = Number(genKey);
    if (Number.isFinite(genNum) && genNum >= 2) {
      gen2PlusCount += count;
    }
  }
  const gen2FrontierBornCount = summary.generationCounts[2] ?? 0;
  const totalLivingColonists = Object.values(summary.generationCounts).reduce(
    (sum, n) => sum + (Number.isFinite(n) ? n : 0),
    0
  );

  const couples: FamilyDynastyCoupleView[] = summary.families.map((fam) => ({
    id: fam.id,
    houseName: fam.houseName,
    spouseIds: [...fam.spouseIds],
    spouseNames: [...fam.spouseNames],
    childIds: [...fam.childIds],
    childNames: [...fam.childNames],
    heirName: fam.heirName ?? null,
    heirloomNames: [...fam.heirloomNames],
    highestGeneration: fam.highestGeneration,
    isCouple: fam.spouseIds.length >= 2,
  }));

  const resolveLineageName = (id: string): string => {
    const p = pawnById.get(id);
    if (p?.name) return p.name;
    const stored = fl?.members?.[id]?.name;
    if (stored) return stored;
    return resolvePawnName(s, id);
  };

  const parentChildLinks: FamilyDynastyLineageLinkView[] = [];
  for (const bucket of summary.generations) {
    for (const member of bucket.members) {
      if (!Array.isArray(member.parentIds) || member.parentIds.length === 0) continue;
      const livePawn = pawnById.get(member.pawnId);
      const stage = livePawn ? resolveFamilyLifeStage(livePawn) : member.lifeStage;
      parentChildLinks.push({
        childId: member.pawnId,
        childName: member.name,
        generation: bucket.generation,
        lifeStage: stage,
        lifeStageLabel: FAMILY_LIFE_STAGE_LABELS[stage] ?? 'Adult',
        parentIds: [...member.parentIds],
        parentNames: member.parentIds.map(resolveLineageName),
        alive: member.alive,
      });
    }
  }
  parentChildLinks.sort(
    (a, b) => b.generation - a.generation || a.childName.localeCompare(b.childName)
  );

  const mentorshipPairs: FamilyDynastyMentorshipView[] = summary.mentorshipPairs.map(
    (pair: MentorshipPairRecord) => ({
      mentorId: pair.mentorId,
      mentorName: pair.mentorName || resolveLineageName(pair.mentorId),
      learnerId: pair.learnerId,
      learnerName: pair.learnerName || resolveLineageName(pair.learnerId),
      skill: pair.skill,
      skillLabel: FAMILY_SKILL_LABELS[pair.skill] ?? pair.skill,
      sessions: Math.max(1, Math.round(pair.sessions || 1)),
      totalXpShared: Math.max(0, Math.round(pair.totalXpShared || 0)),
      lastSessionDay: Math.max(1, Math.floor(pair.lastSessionDay || 1)),
    })
  );

  const heirlooms: FamilyDynastyHeirloomView[] = summary.heirlooms.map(
    (item: NamedFamilyHeirloom) => ({
      id: item.id,
      day: Math.max(1, Math.floor(item.day || 1)),
      houseName: item.houseName,
      itemName: item.itemName,
      baseItem: item.baseItem,
      ownerId: item.ownerId,
      ownerName: item.ownerName || resolveLineageName(item.ownerId),
      partnerId: item.partnerId,
      partnerName: item.partnerName || resolveLineageName(item.partnerId),
      affinityAtNaming: Math.round(item.affinityAtNaming || 0),
    })
  );

  const familyGrowthOptIn = Boolean(fl?.familyGrowthOptIn);
  const gatesInviteOpen = Boolean(s.autopilot?.invite);
  const familyGrowthStatusLabel: 'Open' | 'Closed' = familyGrowthOptIn ? 'Open' : 'Closed';
  const familyGrowthToggleLabel: 'Family Growth: Open' | 'Family Growth: Closed' = familyGrowthOptIn
    ? 'Family Growth: Open'
    : 'Family Growth: Closed';

  const activeCouplesCount = couples.filter((c) => c.isCouple).length;
  const isEmpty =
    couples.length === 0 &&
    parentChildLinks.length === 0 &&
    mentorshipPairs.length === 0 &&
    heirlooms.length === 0;

  return {
    summary,
    headline: summary.headline,
    highestGeneration: summary.highestGeneration,
    gen1FoundersCount,
    gen2FrontierBornCount,
    gen2PlusCount,
    totalLivingColonists,
    lifeStageCounts: { ...summary.lifeStageCounts },
    couples,
    activeCouplesCount,
    parentChildLinks,
    mentorshipPairs,
    heirlooms,
    recentMilestones: summary.recentMilestones,
    familyGrowthOptIn,
    gatesInviteOpen,
    familyGrowthStatusLabel,
    familyGrowthToggleLabel,
    familyGrowthExplanation: FAMILY_GROWTH_EXPLANATION,
    canToggleFamilyGrowth: !Boolean(s.gameOver || s.victory),
    isEmpty,
    emptyStateMessage: FAMILY_DYNASTY_EMPTY_STATE,
  };
}

export function toggleFamilyGrowthAction(state: GameState): {
  ok: boolean;
  enabled: boolean;
  message: string;
} {
  const s = state as StateWithOptionalDepth;
  const current = Boolean(s.everydayBonds16?.version === 1 && s.everydayBonds16.familyLegacy?.familyGrowthOptIn);
  if (s.gameOver || s.victory) {
    return {
      ok: false,
      enabled: current,
      message: 'Cannot change Family Growth after the campaign ends.',
    };
  }
  const enabled = setFamilyGrowthOptIn(state, !current);
  return {
    ok: true,
    enabled,
    message: enabled
      ? 'Family Growth is now Open. Sheltered bonded couples with spare beds and surplus meals can raise Generation-2 children.'
      : 'Family Growth is now Closed. Frontier births are paused while kinship oaths, mentorship, and heirlooms continue.',
  };
}

// ============================================================================
// Wave 20 Track 2: Colony Cultural Traditions & Public Hearth Assemblies UI
// ============================================================================

export const PUBLIC_HEARING_RULINGS: readonly PublicHearingRuling[] = [
  'forgive_and_reconcile',
  'fine_and_restitution',
  'public_censure',
] as const;

export const PUBLIC_HEARING_CALM_EMPTY_STATE =
  'Camp spirits are calm — no open tension, rumor, or debt disputes await a hearth assembly.';

export interface CultureTraditionUiItem {
  id: ColonyTraditionId;
  label: string;
  motto: string;
  adopted: boolean;
  unlocked: boolean;
  canAdopt: boolean;
  statusKind: 'adopted' | 'ready' | 'limit_reached' | 'locked';
  statusLabel: string;
  unlockRequirement: string;
  unlockDetail: string;
  progressCurrent: number;
  progressTarget: number;
  progressPercent: number;
  progressLabel: string;
  benefit: string;
  tradeoff: string;
  disabledReason: string | null;
}

export interface CultureTraditionsUiViewModel {
  day: number;
  activeCount: number;
  maxTraditions: number;
  slotsRemaining: number;
  slotsFull: boolean;
  adoptedSummary: string;
  readyToAdoptCount: number;
  unlockedCount: number;
  traditions: CultureTraditionUiItem[];
  modifiers: ColonyTraditionModifiers;
  campaignEnded: boolean;
  briefing: string;
}

export type PublicHearingSeverity = 'low' | 'moderate' | 'high';

export interface HearingRestitutionPreview {
  suggestedFineSilver: number;
  expectedTransferSilver: number;
  sourceLabel: string;
  recipientLabel: string;
  summary: string;
}

export interface PublicHearingActiveCaseUi {
  disputeKind: PublicHearingDisputeKind;
  disputeLabel: string;
  subjectPawnId: string;
  subjectName: string;
  counterpartyPawnId?: string;
  counterpartyName?: string;
  partiesLabel: string;
  venueLabel: string;
  headline: string;
  reason: string;
  severity: PublicHearingSeverity;
  severityLabel: string;
  suggestedFineSilver: number;
  restitutionPreview: HearingRestitutionPreview;
}

export interface PublicHearingRulingOptionUi {
  ruling: PublicHearingRuling;
  label: string;
  effectSummary: string;
  zeroSumPreview: string | null;
  canSelect: boolean;
  disabledReason: string | null;
}

export interface PublicHearingHistoryUiItem {
  day: number;
  ruling: PublicHearingRuling;
  rulingLabel: string;
  subjectName: string;
  counterpartyName?: string;
  partiesLabel: string;
  venueLabel: string;
  silverTransferred: number;
  civicAuthorityDelta: number;
  narrative: string;
}

export interface PublicHearingsUiViewModel {
  day: number;
  civicAuthority: number;
  effectiveCivicAuthority: number;
  cooldownDaysTotal: number;
  cooldownRemainingDays: number;
  cooldownLabel: string | null;
  canConvene: boolean;
  isCalm: boolean;
  statusLabel: string;
  emptyStateMessage: string;
  activeCase: PublicHearingActiveCaseUi | null;
  rulings: PublicHearingRulingOptionUi[];
  recentHearings: PublicHearingHistoryUiItem[];
  campaignEnded: boolean;
  briefing: string;
}

const HEARING_RULING_DISPLAY_LABELS: Record<PublicHearingRuling, string> = {
  forgive_and_reconcile: 'Forgive & Reconcile',
  fine_and_restitution: 'Fine & Restitution',
  public_censure: 'Public Censure',
};

const HEARING_SEVERITY_LABELS: Record<PublicHearingSeverity, string> = {
  low: 'Low Severity',
  moderate: 'Moderate Severity',
  high: 'High Severity',
};

function sanitizeHearingCopy(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/\[histfig\]/gi, '')
    .replace(/\(\s*(?:alive|dead)\s*\)/gi, '')
    .replace(/\b[a-z][a-z0-9]*_[a-z0-9_]+\b/gi, '')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

function peekPatronSilverReadOnly(state: StateWithOptionalDepth, pawnId: string): number {
  const wallet = state.civicPolitics16?.patronWallets?.[pawnId];
  if (typeof wallet === 'number' && Number.isFinite(wallet)) {
    return Math.max(0, Math.floor(wallet));
  }
  const econAccount = state.economy?.accounts?.find((a) => a.id === pawnId);
  return econAccount && Number.isFinite(econAccount.silver)
    ? Math.max(0, Math.floor(econAccount.silver))
    : 0;
}

function hasTileBlueprintType(state: StateWithOptionalDepth, targets: readonly string[]): boolean {
  if (!Array.isArray(state.tiles)) return false;
  for (let y = 0; y < state.tiles.length; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x++) {
      const bpType = row[x]?.blueprint?.structure;
      if (bpType && targets.includes(bpType)) return true;
    }
  }
  return false;
}

function computeTraditionProgress(
  safeState: StateWithOptionalDepth,
  id: ColonyTraditionId,
  unlocked: boolean
): { current: number; target: number; percent: number; label: string } {
  if (unlocked) {
    return { current: 1, target: 1, percent: 100, label: 'Milestone met (1/1)' };
  }

  const civic = safeState.civicPolitics16;
  const society = safeState.societyLegacy16;

  if (id === 'frontier_hospitality') {
    const bpPlaced = hasTileBlueprintType(safeState, ['tavern_bar', 'hearth_cafe']);
    return bpPlaced
      ? { current: 1, target: 2, percent: 50, label: '1/2 · Venue blueprint placed' }
      : { current: 0, target: 1, percent: 0, label: '0/1 · Host a festival or open a Tavern / Hearth Cafe' };
  }

  if (id === 'iron_guild_oath') {
    const forgeBp = hasTileBlueprintType(safeState, ['forge']);
    const activeCommitment =
      Array.isArray(civic?.commitments) &&
      civic.commitments.some((c) => c?.status === 'active' || c?.status === 'handed_off');
    return forgeBp || activeCommitment
      ? { current: 1, target: 2, percent: 50, label: '1/2 · Forge or guild task underway' }
      : { current: 0, target: 1, percent: 0, label: '0/1 · Build a Forge or finish a guild commitment' };
  }

  if (id === 'hearth_storytellers') {
    const convCount = Array.isArray(society?.conversations)
      ? Math.min(2, society.conversations.length)
      : 0;
    const livingColony = safeState.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    let bestOpinion = 0;
    if (safeState.relationships && livingColony.length >= 2) {
      const livingIds = new Set(livingColony.map((p) => p.id));
      for (const [aId, map] of Object.entries(safeState.relationships)) {
        if (!livingIds.has(aId) || !map) continue;
        for (const [bId, edge] of Object.entries(map)) {
          if (!livingIds.has(bId) || aId === bId || !edge) continue;
          if (typeof edge.opinion === 'number' && Number.isFinite(edge.opinion)) {
            bestOpinion = Math.max(bestOpinion, edge.opinion);
          }
        }
      }
    }
    if (convCount >= 1) {
      return {
        current: convCount,
        target: 2,
        percent: Math.min(95, Math.round((convCount / 2) * 100)),
        label: `${convCount}/2 hearth conversations`,
      };
    }
    if (bestOpinion > 0) {
      const clampedOp = Math.min(34, Math.round(bestOpinion));
      return {
        current: clampedOp,
        target: 35,
        percent: Math.max(5, Math.min(95, Math.round((clampedOp / 35) * 100))),
        label: `Closest bond ${clampedOp}/35 (or 2 conversations)`,
      };
    }
    return {
      current: 0,
      target: 2,
      percent: 0,
      label: '0/2 conversations · bond 0/35',
    };
  }

  // vigilant_militia
  return {
    current: 0,
    target: 1,
    percent: 0,
    label: '0/1 frontier raids repelled',
  };
}

/**
 * Pure read-only view-model builder for Wave 20 Colony Cultural Traditions UI.
 * Safe on fresh, sparse, and legacy saves; never allocates or mutates GameState.
 */
export function buildCultureTraditionsUiViewModel(state: GameState): CultureTraditionsUiViewModel {
  const safeState = buildSafeGovernanceState(state);
  const summary = buildCultureAndHearingsSummary(safeState);
  const campaignEnded = Boolean(safeState.gameOver || safeState.victory);
  const campaignReason = safeState.gameOver
    ? 'Colony has fallen'
    : safeState.victory
      ? 'Campaign already concluded'
      : null;

  const activeCount = summary.activeTraditions.length;
  const maxTraditions = summary.maxTraditions || MAX_COLONY_TRADITIONS;
  const slotsFull = activeCount >= maxTraditions;

  const byId = new Map(summary.traditions.map((t) => [t.id, t]));
  const traditions: CultureTraditionUiItem[] = COLONY_TRADITION_IDS.map((id) => {
    const item = byId.get(id);
    const def = COLONY_TRADITION_CATALOG[id];
    const adopted = Boolean(item?.adopted);
    const unlocked = Boolean(item?.unlocked || adopted);
    const canAdopt = !campaignEnded && Boolean(item?.canAdopt);
    const statusKind: CultureTraditionUiItem['statusKind'] = adopted
      ? 'adopted'
      : canAdopt
        ? 'ready'
        : unlocked && slotsFull
          ? 'limit_reached'
          : 'locked';
    const statusLabel = adopted
      ? 'Adopted'
      : canAdopt
        ? 'Ready to Adopt'
        : unlocked && slotsFull
          ? 'Limit Reached'
          : 'Locked';

    let disabledReason: string | null = null;
    if (!adopted && !canAdopt) {
      if (campaignReason) {
        disabledReason = campaignReason;
      } else if (unlocked && slotsFull) {
        disabledReason = `Max ${maxTraditions}/${maxTraditions} colony traditions already adopted`;
      } else {
        disabledReason = item?.unlockDetail || def.unlockRequirement;
      }
    }

    const progress = computeTraditionProgress(safeState, id, unlocked);

    return {
      id,
      label: def.label,
      motto: def.motto,
      adopted,
      unlocked,
      canAdopt,
      statusKind,
      statusLabel,
      unlockRequirement: def.unlockRequirement,
      unlockDetail: item?.unlockDetail || def.unlockRequirement,
      progressCurrent: progress.current,
      progressTarget: progress.target,
      progressPercent: progress.percent,
      progressLabel: progress.label,
      benefit: def.upside,
      tradeoff: def.tradeoff,
      disabledReason,
    };
  });

  return {
    day: summary.day,
    activeCount,
    maxTraditions,
    slotsRemaining: Math.max(0, maxTraditions - activeCount),
    slotsFull,
    adoptedSummary: `${activeCount}/${maxTraditions} Adopted`,
    readyToAdoptCount: traditions.filter((t) => t.canAdopt).length,
    unlockedCount: traditions.filter((t) => t.unlocked).length,
    traditions,
    modifiers: summary.modifiers,
    campaignEnded,
    briefing: summary.briefing,
  };
}

/**
 * Interactive action wrapper: Adopt an unlocked Colony Cultural Tradition (strict max-2 enforcement).
 */
export function adoptTraditionAction(
  state: GameState,
  traditionId: ColonyTraditionId
): AdoptColonyTraditionResult & { message: string } {
  const safeState = buildSafeGovernanceState(state);
  if (safeState.gameOver || safeState.victory) {
    const modifiers = getColonyTraditionModifiers(safeState);
    return {
      ok: false,
      reason: 'campaign_inactive',
      detail: 'Cannot adopt cultural traditions after the campaign ends.',
      traditionId,
      activeTraditions: modifiers.activeTraditions,
      modifiers,
      message: 'Cannot adopt cultural traditions after the campaign ends.',
    };
  }
  const res = adoptColonyTradition(state, traditionId);
  if (res.ok) {
    return {
      ...res,
      message: sanitizeHearingCopy(res.detail || res.reason, 'Colony tradition adopted.'),
    };
  }
  return {
    ...res,
    message: sanitizeHearingCopy(
      res.detail,
      `Could not adopt tradition (${res.reason.replace(/_/g, ' ')}).`
    ),
  };
}

function estimateHearingSeverity(
  safeState: StateWithOptionalDepth,
  pending: NonNullable<ReturnType<typeof buildCultureAndHearingsSummary>['pendingHearing']>
): PublicHearingSeverity {
  const civic = safeState.civicPolitics16;
  const society = safeState.societyLegacy16;

  if (pending.disputeKind === 'debt_dispute') {
    const openDebt = (civic?.patronageDebts ?? []).find(
      (d) => d && (d.status === 'open' || d.status === 'defaulted') && d.debtorId === pending.subjectPawnId
    );
    if (openDebt?.status === 'defaulted' || pending.suggestedFineSilver >= 12) return 'high';
    return 'moderate';
  }

  if (pending.disputeKind === 'rumor_dispute') {
    const claim = (society?.opinionClaims ?? []).find(
      (c) =>
        c &&
        (c.status === 'active' || c.status === 'contested') &&
        (c.originActorId === pending.subjectPawnId || c.targetId === pending.subjectPawnId)
    );
    if (claim && (claim.status === 'contested' || (typeof claim.valence === 'number' && claim.valence <= -15))) {
      return 'high';
    }
    return 'moderate';
  }

  // camp_tension
  const hasRetaliation = (civic?.retaliationEvents ?? []).some(
    (r) => r && r.active && r.offenderId === pending.subjectPawnId
  );
  if (hasRetaliation) return 'high';
  const labor = (society?.laborDisputes ?? []).find(
    (d) => d && d.stage !== 'resolved' && d.spokespersonId === pending.subjectPawnId
  );
  if (labor) return labor.severity >= 60 ? 'high' : 'moderate';

  if (pending.counterpartyPawnId && safeState.relationships) {
    const opA = safeState.relationships[pending.subjectPawnId]?.[pending.counterpartyPawnId]?.opinion ?? 0;
    const opB = safeState.relationships[pending.counterpartyPawnId]?.[pending.subjectPawnId]?.opinion ?? 0;
    const minOp = Math.min(opA, opB);
    if (minOp <= -30) return 'high';
    if (minOp <= -15) return 'moderate';
  }

  const subject = safeState.pawns.find((p) => p.id === pending.subjectPawnId);
  const stress = typeof subject?.psych?.stress === 'number' ? subject.psych.stress : 0;
  if (stress >= 70 || (subject && subject.mood <= 30)) return 'high';
  if (stress >= 50 || (subject && subject.mood <= 45)) return 'moderate';
  return 'low';
}

function computeRestitutionPreview(
  safeState: StateWithOptionalDepth,
  pending: NonNullable<ReturnType<typeof buildCultureAndHearingsSummary>['pendingHearing']>
): HearingRestitutionPreview {
  const targetFine = Math.max(2, Math.min(20, Math.floor(pending.suggestedFineSilver || 6)));
  const offenderPurse = peekPatronSilverReadOnly(safeState, pending.subjectPawnId);
  const treasurySilver = Math.max(0, Math.floor(safeState.resources?.silver ?? 0));

  const linkedDebt =
    pending.disputeKind === 'debt_dispute'
      ? (safeState.civicPolitics16?.patronageDebts ?? []).find(
          (d) =>
            d &&
            (d.status === 'open' || d.status === 'defaulted') &&
            d.debtorId === pending.subjectPawnId
        )
      : undefined;
  const linkedEnterprise = linkedDebt
    ? (safeState.civicPolitics16?.enterprises ?? []).find((e) => e.id === linkedDebt.enterpriseId)
    : undefined;

  const subjectName = sanitizeHearingCopy(pending.subjectName, 'Colonist');
  const counterpartyName = pending.counterpartyName
    ? sanitizeHearingCopy(pending.counterpartyName, 'Colonist')
    : undefined;
  const hasDistinctCounterparty = Boolean(
    pending.counterpartyPawnId && pending.counterpartyPawnId !== pending.subjectPawnId
  );

  if (offenderPurse > 0) {
    const amount = Math.min(targetFine, offenderPurse);
    const sourceLabel = `${subjectName}'s purse`;
    const recipientLabel = linkedEnterprise
      ? sanitizeHearingCopy(linkedEnterprise.name, 'Local enterprise')
      : hasDistinctCounterparty && counterpartyName
        ? `${counterpartyName}'s purse`
        : 'Colony treasury';
    return {
      suggestedFineSilver: targetFine,
      expectedTransferSilver: amount,
      sourceLabel,
      recipientLabel,
      summary: `Zero-sum: ${amount} silver from ${sourceLabel} → ${recipientLabel}`,
    };
  }

  if ((linkedEnterprise || hasDistinctCounterparty) && treasurySilver > 0) {
    const amount = Math.min(targetFine, treasurySilver);
    const sourceLabel = 'Colony treasury';
    const recipientLabel = linkedEnterprise
      ? sanitizeHearingCopy(linkedEnterprise.name, 'Local enterprise')
      : `${counterpartyName ?? 'Harmed colonist'}'s purse`;
    return {
      suggestedFineSilver: targetFine,
      expectedTransferSilver: amount,
      sourceLabel,
      recipientLabel,
      summary: `Zero-sum: ${amount} silver from ${sourceLabel} → ${recipientLabel}`,
    };
  }

  return {
    suggestedFineSilver: targetFine,
    expectedTransferSilver: 0,
    sourceLabel: 'No silver available',
    recipientLabel: 'Restitution service',
    summary: 'Zero-sum: 0 silver available (restitution service only)',
  };
}

/**
 * Pure read-only view-model builder for Wave 20 Public Hearth Assemblies & Dispute Hearings UI.
 * Safe on fresh, sparse, and legacy saves; never allocates or mutates GameState.
 */
export function buildPublicHearingsUiViewModel(state: GameState): PublicHearingsUiViewModel {
  const safeState = buildSafeGovernanceState(state);
  const summary = buildCultureAndHearingsSummary(safeState);
  const campaignEnded = Boolean(safeState.gameOver || safeState.victory);
  const campaignReason = safeState.gameOver
    ? 'Colony has fallen'
    : safeState.victory
      ? 'Campaign already concluded'
      : null;

  const cooldownDaysTotal = PUBLIC_HEARING_COOLDOWN_DAYS;
  const cooldownRemainingDays = Math.max(0, Math.floor(summary.hearingCooldownRemainingDays || 0));
  const cooldownLabel =
    cooldownRemainingDays > 0
      ? `Cooldown: ${cooldownRemainingDays} of ${cooldownDaysTotal} day${cooldownRemainingDays === 1 ? '' : 's'} remaining`
      : null;

  const pending = summary.pendingHearing;
  const activeCase: PublicHearingActiveCaseUi | null = pending
    ? (() => {
        const subjectName = sanitizeHearingCopy(pending.subjectName, 'Colonist');
        const counterpartyName = pending.counterpartyName
          ? sanitizeHearingCopy(pending.counterpartyName, 'Colonist')
          : undefined;
        const severity = estimateHearingSeverity(safeState, pending);
        const restitutionPreview = computeRestitutionPreview(safeState, pending);
        return {
          disputeKind: pending.disputeKind,
          disputeLabel: sanitizeHearingCopy(pending.disputeLabel, 'Camp Dispute'),
          subjectPawnId: pending.subjectPawnId,
          subjectName,
          ...(pending.counterpartyPawnId ? { counterpartyPawnId: pending.counterpartyPawnId } : {}),
          ...(counterpartyName ? { counterpartyName } : {}),
          partiesLabel: counterpartyName
            ? `${subjectName} & ${counterpartyName}`
            : `${subjectName} (Camp Assembly)`,
          venueLabel: sanitizeHearingCopy(pending.venueLabel, 'Campfire Hearth'),
          headline: sanitizeHearingCopy(pending.headline, 'Hearth Assembly Dispute'),
          reason: sanitizeHearingCopy(pending.detail, 'Colonists request a clear public ruling at the hearth.'),
          severity,
          severityLabel: HEARING_SEVERITY_LABELS[severity],
          suggestedFineSilver: restitutionPreview.suggestedFineSilver,
          restitutionPreview,
        };
      })()
    : null;

  const canConvene = !campaignEnded && Boolean(activeCase && cooldownRemainingDays === 0);
  const isCalm = activeCase === null;

  let disabledReason: string | null = null;
  if (!canConvene) {
    if (campaignReason) {
      disabledReason = campaignReason;
    } else if (cooldownRemainingDays > 0) {
      disabledReason = `Hearth assembly on ${cooldownDaysTotal}-day cooldown (${cooldownRemainingDays}d remaining)`;
    } else {
      disabledReason = 'No active camp tension, rumor, or debt dispute to rule on';
    }
  }

  const statusLabel = canConvene
    ? 'Hearing Ready'
    : cooldownRemainingDays > 0
      ? `Cooldown · ${cooldownRemainingDays}d left`
      : 'Calm Camp';

  const bondGain = 12 + summary.modifiers.bondGainBonus;
  const stressRelief = 12 + summary.modifiers.stressReliefBonus;
  const restitutionSummary =
    activeCase?.restitutionPreview.summary ?? 'Zero-sum transfer between existing purses or treasury';

  const rulings: PublicHearingRulingOptionUi[] = PUBLIC_HEARING_RULINGS.map((ruling) => {
    if (ruling === 'forgive_and_reconcile') {
      return {
        ruling,
        label: HEARING_RULING_DISPLAY_LABELS[ruling],
        effectSummary: `+${bondGain} opinion, -${stressRelief} stress · -4 authority`,
        zeroSumPreview: null,
        canSelect: canConvene,
        disabledReason,
      };
    }
    if (ruling === 'fine_and_restitution') {
      return {
        ruling,
        label: HEARING_RULING_DISPLAY_LABELS[ruling],
        effectSummary: '+6 authority · -6 opinion, +5 stress on accused',
        zeroSumPreview: restitutionSummary,
        canSelect: canConvene,
        disabledReason,
      };
    }
    return {
      ruling,
      label: HEARING_RULING_DISPLAY_LABELS[ruling],
      effectSummary: '+8 authority, boosts witness trust · -10 opinion & +10 stress on accused',
      zeroSumPreview: null,
      canSelect: canConvene,
      disabledReason,
    };
  });

  const recentHearings: PublicHearingHistoryUiItem[] = summary.recentHearings
    .slice(-MAX_HEARING_HISTORY)
    .reverse()
    .map((h) => {
      const subjectName = sanitizeHearingCopy(h.subjectName, 'Colonist');
      const counterpartyName = h.counterpartyName
        ? sanitizeHearingCopy(h.counterpartyName, 'Colonist')
        : undefined;
      return {
        day: h.day,
        ruling: h.ruling,
        rulingLabel: HEARING_RULING_DISPLAY_LABELS[h.ruling] ?? sanitizeHearingCopy(h.rulingLabel, 'Ruling'),
        subjectName,
        ...(counterpartyName ? { counterpartyName } : {}),
        partiesLabel: counterpartyName ? `${subjectName} & ${counterpartyName}` : subjectName,
        venueLabel: sanitizeHearingCopy(h.venueLabel, 'Campfire Hearth'),
        silverTransferred: Math.max(0, Math.floor(h.silverTransferred || 0)),
        civicAuthorityDelta: Number.isFinite(h.civicAuthorityDelta) ? Math.round(h.civicAuthorityDelta) : 0,
        narrative: sanitizeHearingCopy(h.narrative, 'Hearth assembly ruling recorded.'),
      };
    });

  return {
    day: summary.day,
    civicAuthority: summary.civicAuthority,
    effectiveCivicAuthority: summary.effectiveCivicAuthority,
    cooldownDaysTotal,
    cooldownRemainingDays,
    cooldownLabel,
    canConvene,
    isCalm,
    statusLabel,
    emptyStateMessage: PUBLIC_HEARING_CALM_EMPTY_STATE,
    activeCase,
    rulings,
    recentHearings,
    campaignEnded,
    briefing: sanitizeHearingCopy(summary.briefing, PUBLIC_HEARING_CALM_EMPTY_STATE),
  };
}

/**
 * Interactive action wrapper: Convene a Public Hearth Assembly with one of the 3 rulings.
 * Delegates strictly to Wave 19's convenePublicHearing (4-day cooldown & zero-sum silver).
 */
export function conveneHearingAction(
  state: GameState,
  ruling: PublicHearingRuling,
  subjectPawnId?: string
): ConvenePublicHearingResult & { message: string } {
  const safeState = buildSafeGovernanceState(state);
  if (safeState.gameOver || safeState.victory) {
    const summary = buildCultureAndHearingsSummary(safeState);
    return {
      ok: false,
      reason: 'campaign_inactive',
      cooldownRemainingDays: summary.hearingCooldownRemainingDays,
      civicAuthority: summary.civicAuthority,
      message: 'Cannot convene a public hearing after the campaign ends.',
    };
  }

  const res = convenePublicHearing(state, ruling, subjectPawnId);
  if (res.ok) {
    return {
      ...res,
      message: sanitizeHearingCopy(res.hearing?.narrative || res.reason, 'Hearth ruling recorded.'),
    };
  }
  if (res.reason === 'hearing_cooldown') {
    return {
      ...res,
      message: `Hearth assembly is on cooldown (${res.cooldownRemainingDays} day${res.cooldownRemainingDays === 1 ? '' : 's'} remaining).`,
    };
  }
  if (res.reason === 'no_active_dispute') {
    return {
      ...res,
      message: PUBLIC_HEARING_CALM_EMPTY_STATE,
    };
  }
  if (res.reason === 'insufficient_colonists') {
    return {
      ...res,
      message: 'At least 2 active colonists at camp are needed to convene a public hearing.',
    };
  }
  if (res.reason === 'invalid_subject') {
    return {
      ...res,
      message: 'Selected colonist is not available at camp for a hearth assembly.',
    };
  }
  return {
    ...res,
    message: `Could not convene public hearing (${res.reason.replace(/_/g, ' ')}).`,
  };
}

// ============================================================================
// Wave 26 Track 3: Living Ranch & Barn + Detention & Warden UI View Model
// ============================================================================

export const CAPTIVE_WARDEN_EMPTY_STATE = 'No captives held';

export interface RanchAnimalUiItem {
  id: string;
  name: string;
  species: LivestockRanchAnimalSummary['species'];
  speciesLabel: string;
  sheltered: boolean;
  health: number;
  hunger: number;
  care: number;
  yieldLabel: string;
}

export interface RanchBuyOptionUiItem {
  species: PurchasableLivestockSpecies;
  label: string;
  speciesLabel: string;
  price: number;
  yieldLabel: string;
  canAfford: boolean;
  atCap: boolean;
  canBuy: boolean;
  disabledReason: string | null;
}

export interface CaptiveHeldUiItem {
  pawnId: string;
  name: string;
  factionLabel: string;
  daysHeld: number;
  trustPct: number;
  treatmentScore: number;
  hasPrisonBed: boolean;
  mealsProvided: number;
  canCare: boolean;
  canRecruit: boolean;
  canRansom: boolean;
  canRelease: boolean;
  ransomSilver: number;
  releaseGoodwill: number;
  recruitDisabledReason: string | null;
  ransomDisabledReason: string | null;
  releaseDisabledReason: string | null;
}

export interface RanchAndCaptiveUiViewModel {
  ranch: {
    animals: RanchAnimalUiItem[];
    totalCount: number;
    maxCap: number;
    pensCount: number;
    shelteredCount: number;
    fodderStock: number;
    dailyMilkEggs: number;
    dailyWool: number;
    silverAvailable: number;
    buyOptions: RanchBuyOptionUiItem[];
  };
  captives: {
    held: CaptiveHeldUiItem[];
    prisonBedCount: number;
    recruitedCount: number;
    ransomedCount: number;
    releasedCount: number;
    emptyStateMessage: string;
  };
  campaignEnded: boolean;
}

const RANCH_BUY_SPECS: ReadonlyArray<{
  species: PurchasableLivestockSpecies;
  shortName: string;
  speciesLabel: string;
  yieldLabel: string;
}> = [
  { species: 'chicken', shortName: 'Hen', speciesLabel: 'Coop Hen', yieldLabel: 'Eggs' },
  { species: 'goat', shortName: 'Goat', speciesLabel: 'Frontier Goat', yieldLabel: 'Milk' },
  { species: 'sheep', shortName: 'Sheep', speciesLabel: 'Highland Sheep', yieldLabel: 'Wool' },
  { species: 'muffalo', shortName: 'Muffalo', speciesLabel: 'Drift Muffalo', yieldLabel: 'Milk & Wool' },
];

const YIELD_KIND_LABELS: Record<LivestockRanchAnimalSummary['yieldKind'], string> = {
  eggs: 'Eggs',
  milk: 'Milk',
  wool: 'Wool',
  milk_and_wool: 'Milk & Wool',
  companionship: 'Companion',
};

function sanitizeRanchCaptiveDisplay(raw: string | undefined | null, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/\[histfig\]/gi, '')
    .replace(/\s*\(\s*(?:alive|dead)\s*\)/gi, '')
    .replace(/\b(?:pawn|raider|col|animal|cap|fac)[_-][a-z0-9_-]+\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function humanizeFactionDisplay(raw: string | undefined | null): string {
  const cleaned = sanitizeRanchCaptiveDisplay(raw, '');
  if (!cleaned) return 'Frontier Band';
  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(cleaned)) {
    return cleaned
      .split('_')
      .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
      .join(' ');
  }
  return cleaned;
}

/**
 * Pure zero-mutation view-model builder for Frontier Ranch & Barn and
 * Detention & Warden Ledger cards in CivicDynastyTab.
 * Safe on fresh, populated, captive, and sparse legacy saves.
 */
export function buildRanchAndCaptiveUiViewModel(state: GameState): RanchAndCaptiveUiViewModel {
  const safeState = (state ?? {}) as GameState;
  const campaignEnded = Boolean(safeState.gameOver || safeState.victory);
  const silverAvailable =
    safeState.resources && Number.isFinite(safeState.resources.silver)
      ? Math.max(0, Math.floor(safeState.resources.silver))
      : 0;
  const mealAvailable =
    safeState.resources && Number.isFinite(safeState.resources.meal)
      ? Math.max(0, Math.floor(safeState.resources.meal))
      : 0;

  const ranchSummary = getLivestockRanchSummary(safeState);
  const maxCap = ranchSummary.maxLivestockCap || MAX_LIVESTOCK_HERD;
  const totalCount = ranchSummary.livestockCount;
  const atCap = totalCount >= maxCap;

  const animals: RanchAnimalUiItem[] = ranchSummary.animals.map((a) => ({
    id: a.id,
    name: sanitizeRanchCaptiveDisplay(a.name, a.speciesLabel),
    species: a.species,
    speciesLabel: sanitizeRanchCaptiveDisplay(a.speciesLabel, 'Livestock'),
    sheltered: Boolean(a.sheltered),
    health: Math.round(a.health),
    hunger: Math.round(a.hunger),
    care: Math.round(a.care),
    yieldLabel: YIELD_KIND_LABELS[a.yieldKind] ?? 'Produce',
  }));

  const buyOptions: RanchBuyOptionUiItem[] = RANCH_BUY_SPECS.map((spec) => {
    const price = ranchSummary.prices[spec.species] ?? LIVESTOCK_PURCHASE_PRICES[spec.species];
    const canAfford = silverAvailable >= price;
    const canBuy = !campaignEnded && !atCap && canAfford;
    let disabledReason: string | null = null;
    if (campaignEnded) {
      disabledReason = 'Campaign has ended.';
    } else if (atCap) {
      disabledReason = `Barn full (${totalCount}/${maxCap}).`;
    } else if (!canAfford) {
      disabledReason = `Need ${price} Silver (have ${silverAvailable}).`;
    }
    return {
      species: spec.species,
      label: `Buy ${spec.shortName} (${price} Ag)`,
      speciesLabel: spec.speciesLabel,
      price,
      yieldLabel: spec.yieldLabel,
      canAfford,
      atCap,
      canBuy,
      disabledReason,
    };
  });

  const hasValidGridAndPawns =
    Array.isArray(safeState.tiles) &&
    safeState.tiles.length > 0 &&
    Array.isArray(safeState.pawns) &&
    safeState.resources != null;
  const hasLivingColonist = Array.isArray(safeState.pawns)
    ? safeState.pawns.some((p) => p && p.faction === 'colony' && !p.dead)
    : false;

  const captiveSummary = hasValidGridAndPawns
    ? getCaptiveRosterSummary(safeState)
    : {
        held: [],
        totalHeld: 0,
        prisonBedCount: 0,
        recruitedCount: 0,
        ransomedCount: 0,
        releasedCount: 0,
      };

  const held: CaptiveHeldUiItem[] = captiveSummary.held.map((entry) => {
    const canRecruit = !campaignEnded && entry.canRecruit;
    const canRansom = !campaignEnded && entry.canRansom;
    const canRelease = !campaignEnded && entry.canRelease;
    const canCare = !campaignEnded && hasLivingColonist && mealAvailable >= 1;

    const recruitDisabledReason = campaignEnded
      ? 'Campaign has ended.'
      : entry.canRecruit
        ? null
        : sanitizeRanchCaptiveDisplay(
            entry.recruitBlockers[0],
            'Needs higher trust and humane care to recruit.'
          );
    const ransomDisabledReason = campaignEnded
      ? 'Campaign has ended.'
      : entry.canRansom
        ? null
        : hasLivingColonist
          ? 'Origin faction refuses ransom due to abuse history.'
          : 'No living colonist available to negotiate.';
    const releaseDisabledReason = campaignEnded
      ? 'Campaign has ended.'
      : entry.canRelease
        ? null
        : 'No living colonist available to escort release.';

    return {
      pawnId: entry.pawnId,
      name: sanitizeRanchCaptiveDisplay(entry.name, 'Detained Raider'),
      factionLabel: humanizeFactionDisplay(entry.factionLabel),
      daysHeld: Math.max(0, Math.floor(entry.daysHeld)),
      trustPct: Math.max(0, Math.min(100, Math.round(entry.trustPct))),
      treatmentScore: Math.max(0, Math.min(100, Math.round(entry.treatmentScore))),
      hasPrisonBed: Boolean(entry.hasPrisonBed),
      mealsProvided: Math.max(0, Math.floor(entry.mealsProvided)),
      canCare,
      canRecruit,
      canRansom,
      canRelease,
      ransomSilver: Math.max(0, Math.round(entry.ransomSilver)),
      releaseGoodwill: Math.round(entry.releaseGoodwill),
      recruitDisabledReason,
      ransomDisabledReason,
      releaseDisabledReason,
    };
  });

  return {
    ranch: {
      animals,
      totalCount,
      maxCap,
      pensCount: ranchSummary.pensCount,
      shelteredCount: ranchSummary.shelteredCount,
      fodderStock: ranchSummary.fodderStock,
      dailyMilkEggs: ranchSummary.dailyMilkEggs,
      dailyWool: ranchSummary.dailyWool,
      silverAvailable,
      buyOptions,
    },
    captives: {
      held,
      prisonBedCount: captiveSummary.prisonBedCount,
      recruitedCount: captiveSummary.recruitedCount,
      ransomedCount: captiveSummary.ransomedCount,
      releasedCount: captiveSummary.releasedCount,
      emptyStateMessage: CAPTIVE_WARDEN_EMPTY_STATE,
    },
    campaignEnded,
  };
}

function pickCaptiveNegotiator(state: GameState): Pawn | null {
  const candidates = (state.pawns ?? []).filter(
    (p) => p && p.faction === 'colony' && !p.dead && !p.downed
  );
  if (candidates.length === 0) {
    return (state.pawns ?? []).find((p) => p && p.faction === 'colony' && !p.dead) ?? null;
  }
  return [...candidates].sort(
    (a, b) => (b.skills?.intellectual ?? 0) - (a.skills?.intellectual ?? 0) || a.id.localeCompare(b.id)
  )[0];
}

/**
 * Interactive 1-tap paid livestock purchase wrapper.
 * Strictly delegates to Wave 26 buyLivestock (real Silver debit, zero free animals).
 */
export function buyLivestockAction(
  state: GameState,
  species: PurchasableLivestockSpecies,
  customName?: string
): BuyLivestockResult & { message: string } {
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      costSilver: 0,
      reason: 'Campaign has ended.',
      message: 'Cannot purchase livestock after the campaign ends.',
    };
  }
  const res = buyLivestock(state, species, customName);
  return {
    ...res,
    message: sanitizeRanchCaptiveDisplay(res.reason, res.ok ? 'Livestock purchased.' : 'Purchase failed.'),
  };
}

/**
 * Interactive 1-tap captive negotiation wrapper (Recruit, Ransom, Release).
 * Delegates strictly to executeCaptiveNegotiation using the highest-social living colonist.
 */
export function captiveNegotiationAction(
  state: GameState,
  pawnId: string,
  option: CaptiveNegotiationOption
): {
  ok: boolean;
  option: CaptiveNegotiationOption;
  silverGained?: number;
  goodwillDelta?: number;
  blockers?: string[];
  message: string;
} {
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      option,
      blockers: ['Campaign has ended.'],
      message: 'Cannot resolve captives after the campaign ends.',
    };
  }
  const negotiator = pickCaptiveNegotiator(state);
  if (!negotiator) {
    return {
      ok: false,
      option,
      blockers: ['No living colonist available to negotiate.'],
      message: 'No living colonist is available to handle captive negotiations.',
    };
  }
  const res = executeCaptiveNegotiation(state, pawnId, option, negotiator.id);
  if (!res.ok) {
    const reason = sanitizeRanchCaptiveDisplay(
      res.blockers?.[0],
      'Captive action is currently unavailable.'
    );
    return { ok: false, option, blockers: res.blockers, message: reason };
  }
  const captiveName = sanitizeRanchCaptiveDisplay(res.captive?.pawnName, 'Captive');
  if (option === 'recruit') {
    return {
      ok: true,
      option,
      message: `${captiveName} accepted ${negotiator.name}'s offer and joined the colony.`,
    };
  }
  if (option === 'ransom') {
    const silver = res.silverGained ?? 0;
    return {
      ok: true,
      option,
      silverGained: silver,
      message: `${captiveName} was ransomed for +${silver} Silver.`,
    };
  }
  const gw = res.goodwillDelta ?? 0;
  const gwText = `${gw >= 0 ? '+' : ''}${gw} Goodwill`;
  return {
    ok: true,
    option,
    goodwillDelta: gw,
    message: `${captiveName} was released (${gwText}).`,
  };
}

/**
 * Interactive 1-tap humane warden meal care (spends 1 real meal from state.resources.meal).
 */
export function tendCaptiveWithMealAction(
  state: GameState,
  pawnId: string
): { ok: boolean; message: string } {
  if (state.gameOver || state.victory) {
    return { ok: false, message: 'Cannot tend captives after the campaign ends.' };
  }
  const warden = pickCaptiveNegotiator(state);
  if (!warden) {
    return { ok: false, message: 'No living colonist is available to serve warden duty.' };
  }
  if ((state.resources.meal ?? 0) < 1) {
    return { ok: false, message: 'Need at least 1 Meal to serve a humane ration.' };
  }
  const res = recordCaptiveTreatment(state, pawnId, 'humane_meal');
  if (!res.ok) {
    return { ok: false, message: res.error ?? 'Active captive not found.' };
  }
  state.resources.meal = Math.max(0, Number((state.resources.meal - 1).toFixed(2)));
  const captiveName = sanitizeRanchCaptiveDisplay(res.captive?.pawnName, 'Captive');
  return {
    ok: true,
    message: `${warden.name} brought a warm meal to ${captiveName} (-1 Meal, trust improved).`,
  };
}

type DynastySubFilter = 'all' | 'inn' | 'politics' | 'civic' | 'stories' | 'dynasty';

const cardCls = 'rim-panel rounded-2xl border border-white/10 p-3.5 space-y-2.5';
const headingCls = 'rim-display flex items-center gap-2 text-[16px] font-bold text-[#FFCA80]';
const pillCls = 'bg-[#65B5CE]/15 text-[#A1DCEB] px-2 py-0.5 rounded-md text-xs font-bold rf-nums';
const subCardCls = 'rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-1.5';
const hintCls = 'text-[#B3C7C8] text-xs leading-relaxed';

/**
 * Reusable interactive Frontier Inn & Seasonal Travellers panel used inside both
 * SocietyModal (dedicated Frontier Inn section) and CivicDynastyTab.
 */
export function FrontierInnSection({ s, save }: { s: GameState; save?: () => void }) {
  const [innTick, setInnTick] = useState(0);
  const [innFeedback, setInnFeedback] = useState<string | null>(null);
  const innVm = useMemo(() => buildFrontierInnViewModel(s), [s, innTick]);

  const mutate = (message: string, ok: boolean) => {
    setInnFeedback(message);
    setInnTick((t) => t + 1);
    if (ok) save?.();
  };

  return (
    <section className={cardCls} data-testid="frontier-inn-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={headingCls}>
          <BedDouble size={18} aria-hidden="true" /> Frontier Inn &amp; Seasonal Travellers
        </h3>
        <span className={pillCls}>
          {innVm.stayingCount} staying · {innVm.capacity.spareBeds} spare bed{innVm.capacity.spareBeds === 1 ? '' : 's'}
        </span>
      </div>

      {innFeedback && (
        <div
          role="status"
          className="rounded-xl bg-[#18282C] border border-[#65B5CE]/45 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
        >
          <span>{innFeedback}</span>
          <button
            type="button"
            onClick={() => setInnFeedback(null)}
            className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Inn Capacity Readiness KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs rf-nums">
        <div className={subCardCls}>
          <div className="text-[11px] text-[#AEC0C1]">Spare Beds</div>
          <div className="font-bold text-[#F1EDE2]">
            {innVm.capacity.spareBeds} <span className="text-[11px] font-normal text-[#AEC0C1]">({innVm.capacity.totalBeds} total)</span>
          </div>
        </div>
        <div className={subCardCls}>
          <div className="text-[11px] text-[#AEC0C1]">3-Day Safe Meal Buffer</div>
          <div className={innVm.capacity.spareMeals >= 4 ? 'font-bold text-[#9BDFAC]' : 'font-bold text-[#F49766]'}>
            +{innVm.capacity.spareMeals} surplus
          </div>
          <div className="text-[10px] text-[#AEC0C1]">
            {innVm.capacity.currentMeals} meals · reserve {innVm.capacity.residentMealReserve}
          </div>
        </div>
        <div className={subCardCls}>
          <div className="text-[11px] text-[#AEC0C1]">Comfort Score</div>
          <div className="font-bold text-[#FFCA80]">{innVm.capacity.bedComfortScore}/100</div>
        </div>
        <div className={subCardCls}>
          <div className="text-[11px] text-[#AEC0C1]">Inn Ledger</div>
          <div className="font-bold text-[#A1DCEB]">{innVm.totalSilverEarned}s · {innVm.totalWorkHours}h</div>
        </div>
      </div>

      {/* Welcome Traveller Action */}
      <div className="space-y-1">
        <button
          type="button"
          disabled={!innVm.canWelcomeTraveller}
          onClick={() => {
            const res = welcomeInnTravellerAction(s);
            mutate(res.message, res.ok);
          }}
          className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <UserPlus size={16} aria-hidden="true" /> Welcome Traveller
        </button>
        {!innVm.canWelcomeTraveller && innVm.welcomeBlockerReason && (
          <p className="text-[11px] text-[#F49766] font-medium" data-testid="inn-welcome-blocker">
            Unavailable: {innVm.welcomeBlockerReason}
          </p>
        )}
      </div>

      {/* Currently Staying Guests */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-bold text-[#F1EDE2]">
          <span>Currently Staying ({innVm.stayingCount})</span>
          <span className="text-[#AEC0C1] rf-nums">Colony Silver: {innVm.colonySilver}s</span>
        </div>

        {innVm.stayingGuests.length > 0 ? (
          <div className="space-y-2">
            {innVm.stayingGuests.map((guest) => (
              <article key={guest.id} className={subCardCls} data-testid={`inn-guest-${guest.id}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong className="text-sm text-[#F5EFE5]">{guest.name}</strong>
                    <span className="text-xs text-[#AEC0C1]"> · {guest.originFactionName}</span>
                  </div>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#193026] text-[#9BDFAC] rf-nums">
                    {guest.silverPerDay}s/day · {guest.daysRemaining}d left
                  </span>
                </div>

                <div className="text-xs text-[#DAE4E5] rf-nums">
                  Skill: <strong className="text-[#FFCA80]">{guest.skillLabel} {guest.skillLevel}</strong> · Hospitality{' '}
                  <strong className={guest.hospitalityScore >= 75 ? 'text-[#9BDFAC]' : 'text-[#FFCA80]'}>
                    {guest.hospitalityScore}/100
                  </strong>{' '}
                  · Stayed {guest.daysStayed}/{guest.seasonLengthDays}d · Paid {guest.silverPaid}s
                </div>

                {guest.gossipBrought.length > 0 ? (
                  <div className="rounded-lg bg-[#162125] px-2.5 py-1.5 space-y-0.5">
                    <div className="text-[10px] uppercase tracking-wider font-bold text-[#65B5CE]">
                      Road Gossip Brought
                    </div>
                    {guest.gossipBrought.map((line, i) => (
                      <p key={i} className="text-[11px] text-[#DAE4E5]">
                        {line}
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className={hintCls}>No regional road gossip logged from this guest yet.</p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                  <div className="space-y-1">
                    <button
                      type="button"
                      disabled={!guest.canAskRoadIntel}
                      onClick={() => {
                        const res = askGuestRoadIntelAction(s, guest.id);
                        mutate(res.message, res.ok);
                      }}
                      className="w-full min-h-[44px] px-3 py-1.5 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <MessageSquare size={14} aria-hidden="true" /> Ask for Road Intel ({guest.roadIntelCostSilver}s)
                    </button>
                    {guest.roadIntelBlocker && (
                      <p className="text-[11px] text-[#AEC0C1]">{guest.roadIntelBlocker}</p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <button
                      type="button"
                      disabled={!guest.canRecruit}
                      onClick={() => {
                        const res = recruitInnGuestAction(s, guest.id);
                        mutate(res.message, res.ok);
                      }}
                      className="w-full min-h-[44px] px-3 py-1.5 rounded-xl rim-btn-brass text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <UserPlus size={14} aria-hidden="true" /> Recruit Guest ({guest.recruitCostSilver}s)
                    </button>
                    {guest.recruitBlocker && (
                      <p className="text-[11px] text-[#AEC0C1]">{guest.recruitBlocker}</p>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className={hintCls}>
            No seasonal travellers currently lodging. Keep spare beds, warmth, and a 3-day meal cushion to host paying hands.
          </p>
        )}
      </div>

      {/* Past Guests (Returned Partners / Rivals / Joined Colony) */}
      <div className="space-y-1.5 pt-2 border-t border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-[#F1EDE2]">Past Guests &amp; Returning Ties ({innVm.pastCount})</span>
          <span className="text-[#AEC0C1] rf-nums">
            Partners {innVm.returnedPartnerCount} · Rivals {innVm.returnedRivalCount} · Recruited {innVm.joinedColonyCount}
          </span>
        </div>
        {innVm.pastGuests.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {innVm.pastGuests.map((pg) => (
              <div key={pg.id} className={subCardCls}>
                <div className="flex items-center justify-between gap-1.5">
                  <strong className="text-xs text-[#F5EFE5] truncate">{pg.name}</strong>
                  <span
                    className={
                      'text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ' +
                      (pg.status === 'returned_partner'
                        ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                        : pg.status === 'returned_rival'
                          ? 'bg-[#E56358]/20 text-[#F08076]'
                          : pg.status === 'joined_colony'
                            ? 'bg-[#E8AD55]/20 text-[#FFCA80]'
                            : 'bg-[#1D2A2F] text-[#AEC0C1]')
                    }
                  >
                    {pg.statusLabel}
                  </span>
                </div>
                <div className="text-[11px] text-[#AEC0C1] rf-nums">
                  {pg.originFactionName} · {pg.skillLabel} {pg.skillLevel} · Hospitality {pg.hospitalityScore}/100 · Paid {pg.silverPaid}s
                </div>
                {pg.returnOutcomeNote && (
                  <p className="text-[11px] text-[#DAE4E5]">{pg.returnOutcomeNote}</p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className={hintCls}>
            Past guests who leave happy return later as trusted trade partners; starved or neglected guests return as regional rivals.
          </p>
        )}
      </div>
    </section>
  );
}

export function CivicDynastyTab({ s, save }: { s: GameState; save?: () => void }) {
  const [filter, setFilter] = useState<DynastySubFilter>('all');
  const [panelTick, setPanelTick] = useState(0);
  const [charterFeedback, setCharterFeedback] = useState<string | null>(null);
  const [festivalFeedback, setFestivalFeedback] = useState<string | null>(null);
  const [traditionFeedback, setTraditionFeedback] = useState<string | null>(null);
  const [hearingFeedback, setHearingFeedback] = useState<string | null>(null);
  const [politicsFeedback, setPoliticsFeedback] = useState<string | null>(null);
  const [familyFeedback, setFamilyFeedback] = useState<string | null>(null);
  const [ranchFeedback, setRanchFeedback] = useState<string | null>(null);
  const [captiveFeedback, setCaptiveFeedback] = useState<string | null>(null);
  const [selectedHookActions, setSelectedHookActions] = useState<Record<string, HookActionKind>>({});

  const vm = useMemo(() => buildCivicDynastyViewModel(s), [s, panelTick]);
  const charterVm = useMemo(() => buildCivicCharterEdictsViewModel(s), [s, panelTick]);
  const festivalsVm = useMemo(() => buildFrontierFestivalsViewModel(s), [s, panelTick]);
  const traditionsVm = useMemo(() => buildCultureTraditionsUiViewModel(s), [s, panelTick]);
  const hearingsVm = useMemo(() => buildPublicHearingsUiViewModel(s), [s, panelTick]);
  const venuesVm = useMemo(() => buildPrivateCitizenVenuesViewModel(s), [s, panelTick]);
  const politicsVm = useMemo(() => buildPoliticsHooksViewModel(s), [s, panelTick]);
  const familyVm = useMemo(() => buildFamilyDynastyUiViewModel(s), [s, panelTick]);
  const ranchCaptiveVm = useMemo(() => buildRanchAndCaptiveUiViewModel(s), [s, panelTick]);

  const showInn = filter === 'all' || filter === 'inn';
  const showPolitics = filter === 'all' || filter === 'politics';
  const showCivic = filter === 'all' || filter === 'civic';
  const showStories = filter === 'all' || filter === 'stories';
  const showDynasty = filter === 'all' || filter === 'dynasty';
  const showCharterAndFestivals = showPolitics || showCivic;
  const showCitizenVenues = showCivic || showDynasty;
  const showRanch = showCivic || showDynasty;
  const showCaptives = showPolitics || showCivic;

  const filters: ReadonlyArray<{ id: DynastySubFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'inn', label: 'Frontier Inn' },
    { id: 'politics', label: 'Politics & Hooks' },
    { id: 'civic', label: 'Civic Tiers' },
    { id: 'stories', label: 'Stories & Bonds' },
    { id: 'dynasty', label: 'Dynasty & Work' },
  ];

  const notifyCharter = (message: string, ok: boolean) => {
    setCharterFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyFestival = (message: string, ok: boolean) => {
    setFestivalFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyTradition = (message: string, ok: boolean) => {
    setTraditionFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyHearing = (message: string, ok: boolean) => {
    setHearingFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyPolitics = (message: string, ok: boolean) => {
    setPoliticsFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyFamily = (message: string, ok: boolean) => {
    setFamilyFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyRanch = (message: string, ok: boolean) => {
    setRanchFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyCaptive = (message: string, ok: boolean) => {
    setCaptiveFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  return (
    <div className="space-y-3 overflow-x-hidden" data-testid="civic-dynasty-tab">
      {/* Compact mobile section filter (>= 44px touch targets) */}
      <div
        role="group"
        aria-label="Filter civic and dynasty sections"
        className="grid grid-cols-2 sm:grid-cols-3 gap-1.5"
      >
        {filters.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={
              'min-h-11 rounded-xl px-2 text-xs font-bold transition ' +
              (filter === item.id ? 'rim-btn-brass' : 'rim-btn-steel text-[#c2d1d1]')
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* ================================================================= */}
      {/* CARD 0A: FRONTIER INN & SEASONAL TRAVELLERS                       */}
      {/* ================================================================= */}
      {showInn && <FrontierInnSection s={s} save={save} />}

      {/* ================================================================= */}
      {/* CARD 0A-2: FRONTIER RANCH & BARN (PAID LIVESTOCK & DAILY YIELDS)  */}
      {/* ================================================================= */}
      {showRanch && (
        <section className={cardCls} data-testid="ranch-barn-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingCls}>
              <PawPrint size={18} aria-hidden="true" /> Frontier Ranch &amp; Barn
            </h3>
            <span
              data-testid="ranch-herd-counter"
              className={`${pillCls} whitespace-nowrap shrink-0`}
            >
              {ranchCaptiveVm.ranch.totalCount}/{ranchCaptiveVm.ranch.maxCap} Herd
            </span>
          </div>

          {ranchFeedback && (
            <div
              role="status"
              data-testid="ranch-feedback-banner"
              className="rounded-xl bg-[#18282C] border border-[#71BD88]/45 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{ranchFeedback}</span>
              <button
                type="button"
                onClick={() => setRanchFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Ranch KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs rf-nums">
            <div className={subCardCls}>
              <div className="text-[11px] text-[#AEC0C1]">Milk &amp; Eggs</div>
              <div className="font-bold text-[#9BDFAC]" data-testid="ranch-daily-milk-eggs">
                +{ranchCaptiveVm.ranch.dailyMilkEggs}/day
              </div>
            </div>
            <div className={subCardCls}>
              <div className="text-[11px] text-[#AEC0C1]">Daily Wool</div>
              <div className="font-bold text-[#A1DCEB]" data-testid="ranch-daily-wool">
                +{ranchCaptiveVm.ranch.dailyWool}/day
              </div>
            </div>
            <div className={subCardCls}>
              <div className="text-[11px] text-[#AEC0C1]">Barn Shelter</div>
              <div className="font-bold text-[#F1EDE2]" data-testid="ranch-shelter-status">
                {ranchCaptiveVm.ranch.shelteredCount}/{ranchCaptiveVm.ranch.totalCount} sheltered
              </div>
            </div>
            <div className={subCardCls}>
              <div className="text-[11px] text-[#AEC0C1]">Fodder / Silver</div>
              <div className="font-bold text-[#FFCA80]">
                {ranchCaptiveVm.ranch.fodderStock} hay · {ranchCaptiveVm.ranch.silverAvailable} Ag
              </div>
            </div>
          </div>

          {/* Living Livestock Roster Pills */}
          {ranchCaptiveVm.ranch.animals.length > 0 ? (
            <div className="flex flex-wrap gap-1.5" data-testid="ranch-animal-roster">
              {ranchCaptiveVm.ranch.animals.map((animal) => (
                <span
                  key={animal.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#162328] border border-white/10 text-[11px] text-[#F1EDE2] max-w-full"
                >
                  <strong className="truncate">{animal.name}</strong>
                  <span className="text-[#AEC0C1] shrink-0">{animal.speciesLabel}</span>
                  <span
                    className={
                      'px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ' +
                      (animal.sheltered
                        ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                        : 'bg-[#F1A543]/20 text-[#FFCA80]')
                    }
                  >
                    {animal.sheltered ? 'Sheltered' : 'Open'}
                  </span>
                </span>
              ))}
            </div>
          ) : (
            <p className={hintCls} data-testid="ranch-empty-note">
              No livestock in the camp barn yet. Purchase animals with Silver for steady daily eggs, milk, and wool.
            </p>
          )}

          {/* 1-Tap Paid Livestock Purchase Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5" data-testid="ranch-buy-grid">
            {ranchCaptiveVm.ranch.buyOptions.map((opt) => (
              <div key={opt.species} className="space-y-1 min-w-0">
                <button
                  type="button"
                  data-testid={`buy-livestock-btn-${opt.species}`}
                  disabled={!opt.canBuy}
                  title={opt.disabledReason ?? `${opt.speciesLabel} · Yields ${opt.yieldLabel}`}
                  onClick={() => {
                    const res = buyLivestockAction(s, opt.species);
                    notifyRanch(res.message, res.ok);
                  }}
                  className="w-full min-h-[44px] px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition rim-btn-steel border-[#E8AD55]/45 text-[#F1EDE2] hover:border-[#E8AD55] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                >
                  <span className="truncate">{opt.label}</span>
                  <span className="text-[10px] font-semibold opacity-90 whitespace-nowrap shrink-0">
                    {opt.yieldLabel}
                  </span>
                </button>
                {opt.disabledReason && (
                  <p className="text-[10px] text-slate-400 px-1 truncate">{opt.disabledReason}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* CARD 0A-3: DETENTION & WARDEN LEDGER (CAPTIVES)                   */}
      {/* ================================================================= */}
      {showCaptives && (
        <section className={cardCls} data-testid="captive-warden-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingCls}>
              <KeyRound size={18} aria-hidden="true" /> Detention &amp; Warden Ledger
            </h3>
            <span
              data-testid="captive-held-counter"
              className={`${pillCls} whitespace-nowrap shrink-0`}
            >
              {ranchCaptiveVm.captives.held.length} Held · {ranchCaptiveVm.captives.prisonBedCount}{' '}
              {ranchCaptiveVm.captives.prisonBedCount === 1 ? 'Bed' : 'Beds'}
            </span>
          </div>

          {captiveFeedback && (
            <div
              role="status"
              data-testid="captive-feedback-banner"
              className="rounded-xl bg-[#18282C] border border-[#65B5CE]/45 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{captiveFeedback}</span>
              <button
                type="button"
                onClick={() => setCaptiveFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {ranchCaptiveVm.captives.held.length === 0 ? (
            <div className={subCardCls} data-testid="captive-warden-empty">
              <div className="text-xs font-bold text-[#F1EDE2]">
                {ranchCaptiveVm.captives.emptyStateMessage}
              </div>
              <p className={hintCls}>
                Downed raiders detained by camp wardens appear here for humane persuasion, recruitment, ransom, or diplomatic release.
              </p>
              {(ranchCaptiveVm.captives.recruitedCount > 0 ||
                ranchCaptiveVm.captives.ransomedCount > 0 ||
                ranchCaptiveVm.captives.releasedCount > 0) && (
                <p className="text-[11px] text-[#A1DCEB] rf-nums">
                  Past outcomes: {ranchCaptiveVm.captives.recruitedCount} recruited ·{' '}
                  {ranchCaptiveVm.captives.ransomedCount} ransomed ·{' '}
                  {ranchCaptiveVm.captives.releasedCount} released
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2" data-testid="captive-warden-list">
              {ranchCaptiveVm.captives.held.map((cap) => {
                const goodwillLabel =
                  cap.releaseGoodwill >= 0
                    ? `+${cap.releaseGoodwill} Goodwill`
                    : `${cap.releaseGoodwill} Goodwill`;
                return (
                  <article
                    key={cap.pawnId}
                    data-testid={`captive-card-${cap.pawnId}`}
                    className={subCardCls}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="min-w-0">
                        <strong className="text-xs text-[#F5EFE5] break-words">{cap.name}</strong>
                        <span className="ml-1.5 text-[11px] text-[#AEC0C1]">
                          {cap.factionLabel}
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-[#1B2B30] text-[#A1DCEB] text-[10px] font-bold rf-nums whitespace-nowrap shrink-0">
                        {cap.daysHeld}d held · {cap.hasPrisonBed ? 'Prison Bed' : 'Restrained'}
                      </span>
                    </div>

                    {/* Trust & Persuasion Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] rf-nums">
                        <span className="text-[#AEC0C1]">Trust &amp; Persuasion</span>
                        <span className="font-bold text-[#9BDFAC]">
                          {cap.trustPct}% · Care {cap.treatmentScore}/100
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={`${cap.name} trust progress`}
                        aria-valuenow={cap.trustPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="w-full h-2 rounded-full bg-[#1C2A2F] overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full bg-[#71BD88] transition-all"
                          style={{ width: `${cap.trustPct}%` }}
                        />
                      </div>
                    </div>

                    {cap.recruitDisabledReason && (
                      <p className="text-[11px] text-slate-400 leading-snug">
                        Recruit locked: {cap.recruitDisabledReason}
                      </p>
                    )}

                    {/* 1-Tap Captive Resolution & Care Buttons (>= 44px, 390px safe 2x2 grid) */}
                    <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                      <button
                        type="button"
                        data-testid={`captive-recruit-btn-${cap.pawnId}`}
                        disabled={!cap.canRecruit}
                        title={cap.recruitDisabledReason ?? `Recruit ${cap.name}`}
                        onClick={() => {
                          const res = captiveNegotiationAction(s, cap.pawnId, 'recruit');
                          notifyCaptive(res.message, res.ok);
                        }}
                        className="min-h-[44px] px-2 py-1.5 rounded-xl border text-xs font-bold leading-tight text-center transition bg-[#71BD88]/20 border-[#71BD88]/55 text-[#9BDFAC] hover:border-[#71BD88] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                      >
                        Recruit
                      </button>
                      <button
                        type="button"
                        data-testid={`captive-ransom-btn-${cap.pawnId}`}
                        disabled={!cap.canRansom}
                        title={cap.ransomDisabledReason ?? `Ransom ${cap.name} for ${cap.ransomSilver} Silver`}
                        onClick={() => {
                          const res = captiveNegotiationAction(s, cap.pawnId, 'ransom');
                          notifyCaptive(res.message, res.ok);
                        }}
                        className="min-h-[44px] px-2 py-1.5 rounded-xl border text-xs font-bold leading-tight text-center transition bg-[#E8AD55]/18 border-[#E8AD55]/55 text-[#FFCA80] hover:border-[#E8AD55] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                      >
                        Ransom (+{cap.ransomSilver} Ag)
                      </button>
                      <button
                        type="button"
                        data-testid={`captive-release-btn-${cap.pawnId}`}
                        disabled={!cap.canRelease}
                        title={cap.releaseDisabledReason ?? `Release ${cap.name} (${goodwillLabel})`}
                        onClick={() => {
                          const res = captiveNegotiationAction(s, cap.pawnId, 'release');
                          notifyCaptive(res.message, res.ok);
                        }}
                        className="min-h-[44px] px-2 py-1.5 rounded-xl border text-xs font-bold leading-tight text-center transition bg-[#65B5CE]/18 border-[#65B5CE]/55 text-[#A1DCEB] hover:border-[#65B5CE] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                      >
                        Release ({goodwillLabel})
                      </button>
                      <button
                        type="button"
                        data-testid={`captive-meal-btn-${cap.pawnId}`}
                        disabled={!cap.canCare}
                        title="Spend 1 Meal to improve captive trust and treatment"
                        onClick={() => {
                          const res = tendCaptiveWithMealAction(s, cap.pawnId);
                          notifyCaptive(res.message, res.ok);
                        }}
                        className="min-h-[44px] px-2 py-1.5 rounded-xl border text-xs font-bold leading-tight text-center transition rim-btn-steel border-white/15 text-[#F1EDE2] hover:border-[#E8AD55]/60 disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                      >
                        Give Meal (-1)
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* CARD 0B: CIVIC CHARTER EDICTS (MAX 2 ACTIVE)                      */}
      {/* ================================================================= */}
      {showCharterAndFestivals && (
        <section className={cardCls} data-testid="civic-charter-edicts-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingCls}>
              <ScrollText size={18} aria-hidden="true" /> Civic Charter Edicts
            </h3>
            <span
              data-testid="charter-edicts-slot-counter"
              className={
                'px-2 py-0.5 rounded-md text-xs font-bold rf-nums ' +
                (charterVm.slotsFull
                  ? 'bg-[#E8AD55]/20 text-[#FFCA80]'
                  : 'bg-[#65B5CE]/15 text-[#A1DCEB]')
              }
            >
              {charterVm.slotSummary}
            </span>
          </div>

          <p className={hintCls}>
            Enact up to {charterVm.maxActive} strategic charter edicts at a time. Every charter carries a real frontier tradeoff.
          </p>

          {charterFeedback && (
            <div
              role="status"
              className="rounded-xl bg-[#18282C] border border-[#E8AD55]/50 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{charterFeedback}</span>
              <button
                type="button"
                onClick={() => setCharterFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {charterVm.edicts.map((edict) => (
              <article
                key={edict.id}
                data-testid={`charter-edict-${edict.id}`}
                className={
                  'rounded-xl border p-2.5 space-y-2 min-w-0 ' +
                  (edict.active
                    ? 'bg-[#182622]/90 border-[#71BD88]/55'
                    : 'bg-[#11191C]/80 border-white/10')
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <strong className="text-xs text-[#F5EFE5] min-w-0 break-words">{edict.label}</strong>
                  <span
                    className={
                      'text-[10px] font-bold px-2 py-0.5 rounded shrink-0 rf-nums ' +
                      (edict.active
                        ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                        : 'bg-[#1D2A2F] text-[#AEC0C1]')
                    }
                  >
                    {edict.active ? `Active · Day ${edict.enactedDay}` : 'Available'}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="rounded-lg bg-[#71BD88]/15 border border-[#71BD88]/35 px-2 py-1 text-[11px] text-[#9BDFAC] break-words">
                    <span className="font-bold uppercase tracking-wide text-[10px] mr-1">Upside:</span>
                    {edict.upside}
                  </div>
                  <div className="rounded-lg bg-[#E8AD55]/15 border border-[#E8AD55]/40 px-2 py-1 text-[11px] text-[#F4C477] break-words">
                    <span className="font-bold uppercase tracking-wide text-[10px] mr-1">Tradeoff:</span>
                    {edict.downside}
                  </div>
                </div>

                <div className="space-y-1 pt-0.5">
                  <button
                    type="button"
                    data-testid={`charter-edict-btn-${edict.id}`}
                    disabled={edict.active ? !edict.canRepeal : !edict.canEnact}
                    onClick={() => {
                      const res = toggleCharterEdictAction(s, edict.id);
                      notifyCharter(res.message, res.ok);
                    }}
                    className={
                      'w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition disabled:opacity-50 ' +
                      (edict.active ? 'rim-btn-steel text-[#F4C477]' : 'rim-btn-brass')
                    }
                  >
                    {edict.active ? 'Repeal' : 'Enact'}
                  </button>
                  {!edict.active && edict.disabledReason && (
                    <p
                      className="text-[11px] text-[#F49766] font-medium"
                      data-testid={`charter-edict-reason-${edict.id}`}
                    >
                      {edict.disabledReason}
                    </p>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* CARD 0C: FRONTIER FESTIVALS                                       */}
      {/* ================================================================= */}
      {showCharterAndFestivals && (
        <section className={cardCls} data-testid="frontier-festivals-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingCls}>
              <Sparkles size={18} aria-hidden="true" /> Frontier Festivals
            </h3>
            <span
              className={
                'px-2 py-0.5 rounded-md text-xs font-bold rf-nums ' +
                (festivalsVm.isFestivalToday
                  ? 'bg-[#E8AD55]/25 text-[#FFCA80]'
                  : festivalsVm.canHostAny
                    ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                    : 'bg-[#1D2A2F] text-[#AEC0C1]')
              }
            >
              {festivalsVm.isFestivalToday
                ? 'Celebration Active'
                : festivalsVm.canHostAny
                  ? `Ready · ${festivalsVm.mealCost} meals`
                  : festivalsVm.cooldownRemainingDays > 0
                    ? `Cooldown ${festivalsVm.cooldownRemainingDays}d`
                    : 'Unavailable'}
            </span>
          </div>

          {festivalFeedback && (
            <div
              role="status"
              className="rounded-xl bg-[#18282C] border border-[#71BD88]/45 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{festivalFeedback}</span>
              <button
                type="button"
                onClick={() => setFestivalFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Active Celebration Banner */}
          {festivalsVm.activeBanner && (
            <div
              data-testid="active-festival-banner"
              className="rounded-xl bg-[#2E2A1E] border border-[#E8AD55]/60 px-3 py-2.5 space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <strong className="text-xs text-[#FFCA80] flex items-center gap-1.5">
                  <Sparkles size={14} aria-hidden="true" /> Active Celebration: {festivalsVm.activeBanner.title}
                </strong>
                <span className="text-[11px] font-bold text-[#9BDFAC] rf-nums">
                  Day {festivalsVm.activeBanner.day}
                </span>
              </div>
              <p className="text-[11px] text-[#F1EDE2] rf-nums">
                {festivalsVm.activeBanner.participantCount} colonists celebrating · -{festivalsVm.activeBanner.mealsSpent} meals · +
                {festivalsVm.activeBanner.moodBonusApplied} mood · -{festivalsVm.activeBanner.stressReducedTotal} stress
              </p>
              {festivalsVm.activeBanner.charterWorkTradeoffNote && (
                <p className="text-[11px] text-[#F4C477] font-medium">
                  {festivalsVm.activeBanner.charterWorkTradeoffNote}
                </p>
              )}
            </div>
          )}

          {/* Meal Reserve & Effect Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs rf-nums">
            <div className={subCardCls}>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-[11px] text-[#AEC0C1]">Meal Cost &amp; Reserve</span>
                {festivalsVm.festivalCharterActive && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#71BD88]/20 text-[#9BDFAC]">
                    -25% Charter
                  </span>
                )}
              </div>
              <div className="font-bold text-[#F1EDE2]">
                {festivalsVm.mealCost} meals cost{' '}
                <span className="text-[11px] font-normal text-[#AEC0C1]">
                  ({festivalsVm.availableMeals} avail · {festivalsVm.requiredMealReserve} reserve)
                </span>
              </div>
            </div>
            <div className={subCardCls}>
              <div className="text-[11px] text-[#AEC0C1]">Celebration Boost</div>
              <div className="font-bold text-[#9BDFAC]">
                {festivalsVm.festivals[0]?.effectSummary}
              </div>
            </div>
          </div>

          {/* Blocker Notice When Hosting Is Disabled */}
          {!festivalsVm.canHostAny && festivalsVm.disabledReason && (
            <div
              data-testid="festival-blocker-notice"
              className="rounded-xl bg-[#2E1E1B] border border-[#F49766]/50 px-3 py-2 text-[11px] text-[#F4C477] font-medium flex items-start gap-2"
            >
              <AlertTriangle size={14} className="text-[#F49766] shrink-0 mt-0.5" aria-hidden="true" />
              <span className="min-w-0 break-words">{festivalsVm.disabledReason}</span>
            </div>
          )}

          {/* 4 Frontier Festival Cards with 1-Tap Host Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {festivalsVm.festivals.map((fest) => (
              <article
                key={fest.kind}
                data-testid={`frontier-festival-${fest.kind}`}
                className={subCardCls + ' min-w-0'}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <strong className="text-xs text-[#F5EFE5] min-w-0 break-words">{fest.title}</strong>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#E8AD55]/20 text-[#F4C477] rf-nums shrink-0">
                    {fest.mealCost} meals
                  </span>
                </div>
                <p className="text-[11px] text-[#B3C7C8] leading-snug">{fest.subtitle}</p>
                <p className="text-[11px] text-[#9BDFAC] font-medium rf-nums">{fest.effectSummary}</p>
                <button
                  type="button"
                  data-testid={`host-festival-btn-${fest.kind}`}
                  disabled={!fest.canHost}
                  onClick={() => {
                    const res = hostFrontierFestivalAction(s, fest.kind);
                    notifyFestival(res.message, res.ok);
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-50"
                >
                  Host {fest.title}
                </button>
              </article>
            ))}
          </div>

          {festivalsVm.recentHistory.length > 0 && (
            <div className="pt-2 border-t border-white/10 space-y-1">
              <div className="text-[11px] font-bold text-[#AEC0C1]">Recent Celebrations</div>
              <ul className="space-y-1">
                {festivalsVm.recentHistory.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-lg bg-[#162125] px-2.5 py-1.5 text-[11px] text-[#DAE4E5] flex flex-wrap items-center justify-between gap-1.5 rf-nums"
                  >
                    <span>
                      <strong className="text-[#FFCA80]">{item.title}</strong> (Day {item.day})
                    </span>
                    <span className="text-[#A1DCEB]">
                      {item.participantCount} guests · -{item.mealsSpent} meals · +{item.moodBonusApplied} mood
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* CARD 0C2: COLONY CULTURAL TRADITIONS (WAVE 20, MAX 2 ADOPTED)     */}
      {/* ================================================================= */}
      {showCharterAndFestivals && (
        <section className={cardCls} data-testid="colony-traditions-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingCls}>
              <Landmark size={18} aria-hidden="true" /> Colony Cultural Traditions
            </h3>
            <span
              data-testid="traditions-adopted-counter"
              className={
                'px-2 py-0.5 rounded-md text-xs font-bold rf-nums whitespace-nowrap shrink-0 ' +
                (traditionsVm.slotsFull
                  ? 'bg-[#E8AD55]/20 text-[#FFCA80]'
                  : traditionsVm.readyToAdoptCount > 0
                    ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                    : 'bg-[#65B5CE]/15 text-[#A1DCEB]')
              }
            >
              {traditionsVm.adoptedSummary}
            </span>
          </div>

          <p className={hintCls}>
            Unlock cultural traditions through real frontier milestones and adopt up to{' '}
            {traditionsVm.maxTraditions}. Each tradition brings lasting colony benefits and honest tradeoffs.
          </p>

          {traditionFeedback && (
            <div
              role="status"
              className="rounded-xl bg-[#18282C] border border-[#E8AD55]/50 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{traditionFeedback}</span>
              <button
                type="button"
                onClick={() => setTraditionFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {traditionsVm.traditions.map((item) => (
              <article
                key={item.id}
                data-testid={`tradition-item-${item.id}`}
                className={
                  'rounded-xl border p-2.5 space-y-2 min-w-0 ' +
                  (item.adopted
                    ? 'bg-[#182622]/90 border-[#71BD88]/55'
                    : item.canAdopt
                      ? 'bg-[#1A2422]/90 border-[#E8AD55]/45'
                      : 'bg-[#11191C]/80 border-white/10')
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <strong className="text-xs text-[#F5EFE5] block leading-snug break-words">
                      {item.label}
                    </strong>
                    <span className="text-[11px] italic text-[#AEC0C1] block break-words">
                      &ldquo;{item.motto}&rdquo;
                    </span>
                  </div>
                  <span
                    className={
                      'text-[10px] font-bold px-2 py-0.5 rounded shrink-0 whitespace-nowrap ' +
                      (item.statusKind === 'adopted'
                        ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                        : item.statusKind === 'ready'
                          ? 'bg-[#E8AD55]/20 text-[#FFCA80]'
                          : 'bg-slate-800/80 text-slate-300 border border-slate-700/80')
                    }
                  >
                    {item.statusLabel}
                  </span>
                </div>

                {/* Live Milestone Progress Bar & Readout */}
                <div className="space-y-1" data-testid={`tradition-progress-${item.id}`}>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] rf-nums">
                    <span className="font-semibold text-[#A1DCEB] min-w-0 break-words">
                      {item.progressLabel}
                    </span>
                    <span className="text-[#AEC0C1] shrink-0">{item.progressPercent}%</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${item.label} milestone progress`}
                    aria-valuenow={item.progressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-1.5 rounded-full bg-[#1C282D] overflow-hidden"
                  >
                    <div
                      className={
                        'h-full rounded-full transition-all ' +
                        (item.adopted
                          ? 'bg-[#71BD88]'
                          : item.unlocked
                            ? 'bg-[#E8AD55]'
                            : 'bg-[#65B5CE]')
                      }
                      style={{ width: `${item.progressPercent}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-[#B3C7C8] leading-snug break-words">
                    {item.unlockDetail}
                  </p>
                </div>

                {/* Benefit & Tradeoff Badges */}
                <div className="space-y-1.5">
                  <div className="rounded-lg bg-[#71BD88]/15 border border-[#71BD88]/35 px-2 py-1 text-[11px] text-[#9BDFAC] break-words">
                    <span className="font-bold uppercase tracking-wide text-[10px] mr-1">Benefit:</span>
                    {item.benefit}
                  </div>
                  <div className="rounded-lg bg-[#E8AD55]/15 border border-[#E8AD55]/40 px-2 py-1 text-[11px] text-[#F4C477] break-words">
                    <span className="font-bold uppercase tracking-wide text-[10px] mr-1">Tradeoff:</span>
                    {item.tradeoff}
                  </div>
                </div>

                {/* 1-Tap Adopt Tradition Button (>= 44px) or Clear Adopted/Locked State */}
                <div className="space-y-1 pt-0.5">
                  {item.adopted ? (
                    <div
                      data-testid={`tradition-adopted-badge-${item.id}`}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#71BD88]/15 border border-[#71BD88]/45 text-xs font-bold text-[#9BDFAC] flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 size={14} aria-hidden="true" /> Adopted Tradition
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        data-testid={`adopt-tradition-btn-${item.id}`}
                        disabled={!item.canAdopt}
                        onClick={() => {
                          const res = adoptTraditionAction(s, item.id);
                          notifyTradition(res.message, res.ok);
                        }}
                        className={
                          'w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 ' +
                          (item.canAdopt
                            ? 'rim-btn-brass'
                            : 'bg-slate-800/80 border border-slate-700/80 text-slate-400 cursor-not-allowed')
                        }
                      >
                        {item.canAdopt
                          ? 'Adopt Tradition'
                          : item.statusKind === 'limit_reached'
                            ? `Slots Full (${traditionsVm.maxTraditions}/${traditionsVm.maxTraditions})`
                            : 'Locked'}
                      </button>
                      {item.disabledReason && (
                        <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                          {item.disabledReason}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* CARD 0C3: PUBLIC HEARTH ASSEMBLY & DISPUTE HEARINGS (WAVE 20)     */}
      {/* ================================================================= */}
      {showCharterAndFestivals && (
        <section className={cardCls} data-testid="public-hearing-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingCls}>
              <Scale size={18} aria-hidden="true" /> Public Hearth Assembly &amp; Dispute Hearings
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={pillCls}>
                Authority {hearingsVm.effectiveCivicAuthority}/100
              </span>
              <span
                data-testid="public-hearing-status-pill"
                className={
                  'px-2 py-0.5 rounded-md text-xs font-bold rf-nums whitespace-nowrap shrink-0 ' +
                  (hearingsVm.canConvene
                    ? 'bg-[#E8AD55]/20 text-[#FFCA80]'
                    : hearingsVm.cooldownRemainingDays > 0
                      ? 'bg-slate-800/80 text-slate-300 border border-slate-700/80'
                      : 'bg-[#71BD88]/20 text-[#9BDFAC]')
                }
              >
                {hearingsVm.statusLabel}
              </span>
            </div>
          </div>

          {hearingFeedback && (
            <div
              role="status"
              className="rounded-xl bg-[#18282C] border border-[#65B5CE]/50 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{hearingFeedback}</span>
              <button
                type="button"
                onClick={() => setHearingFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* 4-Day Cooldown Countdown Banner */}
          {hearingsVm.cooldownRemainingDays > 0 && hearingsVm.cooldownLabel && (
            <div
              data-testid="public-hearing-cooldown"
              className="rounded-xl bg-[#1A2428] border border-slate-700/80 px-3 py-2 text-xs text-[#C2D1D1] flex items-start gap-2"
            >
              <Clock size={14} className="text-[#A1DCEB] shrink-0 mt-0.5" aria-hidden="true" />
              <span className="min-w-0 break-words rf-nums">
                <strong className="text-[#F1EDE2]">{hearingsVm.cooldownLabel}.</strong> Public hearth assemblies
                observe a {hearingsVm.cooldownDaysTotal}-day recess between rulings.
              </span>
            </div>
          )}

          {/* Active Dispute Case OR Calm Empty State */}
          {hearingsVm.activeCase ? (
            <div
              data-testid="public-hearing-active-case"
              className="rounded-xl bg-[#1E1C18] border border-[#E8AD55]/45 p-3 space-y-2 min-w-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-[#E8AD55]/20 text-[#FFCA80] text-[10px] font-bold uppercase tracking-wide whitespace-nowrap">
                    {hearingsVm.activeCase.disputeLabel}
                  </span>
                  <span
                    data-testid="public-hearing-severity"
                    className={
                      'px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide whitespace-nowrap ' +
                      (hearingsVm.activeCase.severity === 'high'
                        ? 'bg-[#D96B52]/25 text-[#F6A592]'
                        : hearingsVm.activeCase.severity === 'moderate'
                          ? 'bg-[#E8AD55]/20 text-[#F4C477]'
                          : 'bg-[#65B5CE]/15 text-[#A1DCEB]')
                    }
                  >
                    {hearingsVm.activeCase.severityLabel}
                  </span>
                </div>
                <span className="text-[11px] text-[#AEC0C1] whitespace-nowrap">
                  Venue: <strong className="text-[#F1EDE2]">{hearingsVm.activeCase.venueLabel}</strong>
                </span>
              </div>

              <div className="space-y-1 min-w-0">
                <strong className="text-xs text-[#F5EFE5] block leading-snug break-words">
                  {hearingsVm.activeCase.headline}
                </strong>
                <p className="text-[11px] text-[#DAE4E5] break-words">
                  <span className="font-semibold text-[#AEC0C1]">Parties:</span>{' '}
                  <strong className="text-[#F1EDE2]">{hearingsVm.activeCase.partiesLabel}</strong>
                </p>
                <p className="text-[11px] text-[#B3C7C8] leading-snug break-words">
                  <span className="font-semibold text-[#AEC0C1]">Reason:</span> {hearingsVm.activeCase.reason}
                </p>
              </div>

              <div
                data-testid="public-hearing-restitution-preview"
                className="rounded-lg bg-[#11191C]/85 border border-[#65B5CE]/30 px-2.5 py-1.5 text-[11px] text-[#A1DCEB] break-words rf-nums"
              >
                <span className="font-bold text-[#F1EDE2] mr-1">Restitution Preview:</span>
                {hearingsVm.activeCase.restitutionPreview.summary}
              </div>
            </div>
          ) : (
            <div className={subCardCls} data-testid="public-hearing-empty">
              <p className={hintCls}>{hearingsVm.emptyStateMessage}</p>
            </div>
          )}

          {/* 3 1-Tap Ruling Buttons (>= 44px, Accessible Slate Disabled Contrast) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {hearingsVm.rulings.map((opt) => (
              <div key={opt.ruling} className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2 space-y-1.5 min-w-0 flex flex-col justify-between">
                <div className="space-y-1 min-w-0">
                  <div className="text-[11px] font-bold text-[#F5EFE5] leading-snug break-words">
                    {opt.label}
                  </div>
                  <p className="text-[11px] text-[#B3C7C8] leading-snug break-words">
                    {opt.effectSummary}
                  </p>
                  {opt.zeroSumPreview && (
                    <p className="text-[10px] text-[#A1DCEB] leading-snug break-words rf-nums">
                      {opt.zeroSumPreview}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  data-testid={`hearing-ruling-btn-${opt.ruling}`}
                  disabled={!opt.canSelect}
                  onClick={() => {
                    const res = conveneHearingAction(s, opt.ruling, hearingsVm.activeCase?.subjectPawnId);
                    notifyHearing(res.message, res.ok);
                  }}
                  className={
                    'w-full min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold transition disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 ' +
                    (opt.canSelect
                      ? opt.ruling === 'forgive_and_reconcile'
                        ? 'rim-btn-steel text-[#9BDFAC]'
                        : opt.ruling === 'fine_and_restitution'
                          ? 'rim-btn-brass'
                          : 'rim-btn-steel text-[#F4C477]'
                      : 'bg-slate-800/80 border border-slate-700/80 text-slate-400 cursor-not-allowed')
                  }
                >
                  {opt.label}
                </button>
              </div>
            ))}
          </div>

          {/* Recent Resolved Rulings (<= 6, Zero Raw IDs) */}
          <div className="pt-2 border-t border-white/10 space-y-1.5" data-testid="public-hearing-history">
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
              <span className="font-bold text-[#AEC0C1]">Recent Resolved Rulings</span>
              <span className="text-[#A1DCEB] rf-nums">
                {hearingsVm.recentHearings.length}/{MAX_HEARING_HISTORY} recorded
              </span>
            </div>
            {hearingsVm.recentHearings.length > 0 ? (
              <ul className="space-y-1.5">
                {hearingsVm.recentHearings.map((item, idx) => (
                  <li
                    key={`${item.day}_${item.ruling}_${idx}`}
                    className="rounded-lg bg-[#162125] border border-white/10 px-2.5 py-2 text-[11px] space-y-1 min-w-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5 rf-nums">
                      <span className="font-bold text-[#FFCA80] break-words">
                        Day {item.day} · {item.rulingLabel}
                      </span>
                      <span className="text-[10px] text-[#A1DCEB] whitespace-nowrap shrink-0">
                        {item.silverTransferred > 0 ? `${item.silverTransferred}s transferred · ` : ''}
                        {item.civicAuthorityDelta >= 0 ? `+${item.civicAuthorityDelta}` : item.civicAuthorityDelta} auth
                      </span>
                    </div>
                    <div className="text-[#DAE4E5] break-words">
                      <strong className="text-[#F1EDE2]">{item.partiesLabel}</strong> · {item.venueLabel}
                    </div>
                    <p className="text-[#B3C7C8] leading-snug break-words">{item.narrative}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={hintCls}>No resolved hearth rulings recorded yet.</p>
            )}
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* CARD 0D: PRIVATE CITIZEN VENUES (TAVERNS & HEARTH CAFES)          */}
      {/* ================================================================= */}
      {showCitizenVenues && (
        <section className={cardCls} data-testid="private-citizen-venues-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingCls}>
              <Store size={18} aria-hidden="true" /> Private Citizen Venues
            </h3>
            <span className={pillCls}>
              {venuesVm.activeCount > 0 ? `${venuesVm.activeCount} open` : 'Organic'}
            </span>
          </div>

          {venuesVm.venues.length > 0 ? (
            <>
              <div className="grid grid-cols-3 gap-1.5 text-xs rf-nums">
                <div className={subCardCls}>
                  <div className="text-[10px] text-[#AEC0C1]">Patrons</div>
                  <div className="font-bold text-[#F1EDE2]">{venuesVm.totalPatronsServed}</div>
                </div>
                <div className={subCardCls}>
                  <div className="text-[10px] text-[#AEC0C1]">Revenue</div>
                  <div className="font-bold text-[#9BDFAC]">{venuesVm.totalRevenueSilver}s</div>
                </div>
                <div className={subCardCls}>
                  <div className="text-[10px] text-[#AEC0C1]">Balance</div>
                  <div className="font-bold text-[#FFCA80]">{venuesVm.totalBalanceSilver}s</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {venuesVm.venues.map((venue) => (
                  <article
                    key={venue.id}
                    data-testid={`citizen-venue-${venue.id}`}
                    className={subCardCls + ' min-w-0'}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <strong className="text-xs text-[#F5EFE5] flex items-center gap-1.5 min-w-0 break-words">
                        {venue.venueType === 'hearth_cafe' ? (
                          <Coffee size={13} className="text-[#E8AD55] shrink-0" aria-hidden="true" />
                        ) : (
                          <Wine size={13} className="text-[#65B5CE] shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">{venue.name}</span>
                      </strong>
                      <span
                        className={
                          'text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ' +
                          (venue.active
                            ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                            : 'bg-[#2B2F33] text-[#AEC0C1]')
                        }
                      >
                        {venue.venueKindLabel}
                      </span>
                    </div>

                    <p className="text-[11px] text-[#DAE4E5]">
                      Owner: <strong className="text-[#FFCA80]">{venue.proprietorName}</strong> ·{' '}
                      <span className={venue.active ? 'text-[#9BDFAC]' : 'text-[#AEC0C1]'}>
                        {venue.active ? 'Open' : 'Paused'}
                      </span>
                    </p>

                    <div className="text-[11px] text-[#A1DCEB] rf-nums">
                      Patrons served: <strong className="text-[#F1EDE2]">{venue.patronsServed}</strong> · Revenue{' '}
                      <strong className="text-[#9BDFAC]">{venue.revenueSilver}s</strong> · Balance{' '}
                      <strong className="text-[#FFCA80]">{venue.balanceSilver}s</strong>
                    </div>

                    <div className="text-[10px] text-[#AEC0C1] rf-nums">
                      Reputation {venue.reputation}/100 · Stock {venue.stockTotal} · Opened Day {venue.openedDay}
                    </div>
                  </article>
                ))}
              </div>
            </>
          ) : (
            <div className={subCardCls} data-testid="citizen-venues-empty">
              <p className={hintCls}>{venuesVm.emptyStateMessage}</p>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* CARD 0E: POLITICS, LAWS & NORLAND LEVERAGE HOOKS                  */}
      {/* ================================================================= */}
      {showPolitics && (
        <section className={cardCls} data-testid="politics-hooks-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingCls}>
              <Scale size={18} aria-hidden="true" /> Politics, Laws &amp; Leverage Hooks
            </h3>
            <span className={pillCls}>
              {politicsVm.secretsAndHooks.activeHooksCount} active hook
              {politicsVm.secretsAndHooks.activeHooksCount === 1 ? '' : 's'}
            </span>
          </div>

          {politicsFeedback && (
            <div
              role="status"
              className="rounded-xl bg-[#18282C] border border-[#E8AD55]/50 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
            >
              <span>{politicsFeedback}</span>
              <button
                type="button"
                onClick={() => setPoliticsFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Active Mayor & Election Status */}
          <div className={subCardCls} data-testid="mayor-election-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-xs text-[#F5EFE5] flex items-center gap-1.5">
                <Crown size={14} className="text-[#E8AD55]" aria-hidden="true" /> Mayor &amp; Election Status
              </strong>
              <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums">
                {politicsVm.mayor.eligibleVotersCount} eligible voters · {politicsVm.mayor.termsRecorded} term(s)
              </span>
            </div>
            <p className="text-xs text-[#F1EDE2] font-semibold">{politicsVm.mayor.electionStatusText}</p>
            {politicsVm.mayor.active ? (
              <div className="space-y-0.5 text-[11px] text-[#C8D6D7]">
                {politicsVm.mayor.trait && <p>Trait: {politicsVm.mayor.trait}</p>}
                {politicsVm.mayor.mandatePledge && (
                  <p className="text-[#FFCA80]">
                    Mandate: “{politicsVm.mayor.mandatePledge}” by Day {politicsVm.mayor.mandateDueDay} ({politicsVm.mayor.backersCount} backers
                    {politicsVm.mayor.runnerUp ? ` · runner-up ${politicsVm.mayor.runnerUp}` : ''})
                    {politicsVm.mayor.mandateOutcome ? ` — ${politicsVm.mayor.mandateOutcome}` : ''}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-1 pt-1">
                {politicsVm.mayor.stewardName && (
                  <p className={hintCls}>Acting Steward: <strong className="text-[#F1EDE2]">{politicsVm.mayor.stewardName}</strong></p>
                )}
                <button
                  type="button"
                  disabled={!politicsVm.mayor.canHoldElection}
                  onClick={() => {
                    const res = holdColonyElectionAction(s);
                    notifyPolitics(res.message, res.ok);
                  }}
                  className="w-full min-h-[44px] px-3 py-1.5 rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-50"
                >
                  Hold Colony Mayor Election
                </button>
                {politicsVm.mayor.electionBlocker && (
                  <p className="text-[11px] text-[#AEC0C1]">{politicsVm.mayor.electionBlocker}</p>
                )}
              </div>
            )}
          </div>

          {/* Active Laws / Edicts & Colonist Approval / Protest Breakdown */}
          <div className={subCardCls} data-testid="edicts-approval-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-xs text-[#F5EFE5] flex items-center gap-1.5">
                <Landmark size={14} className="text-[#65B5CE]" aria-hidden="true" /> Active Law &amp; Edict Approval
              </strong>
              <span className="text-[11px] font-bold rf-nums text-[#FFCA80]">
                {politicsVm.lawsAndEdicts.activeEdictName}
              </span>
            </div>
            <p className="text-[11px] text-[#9BDFAC]">Effect: {politicsVm.lawsAndEdicts.activeEdictEffect}</p>
            <p className="text-[11px] text-[#F49766]">Tradeoff: {politicsVm.lawsAndEdicts.activeEdictTradeoff}</p>

            {/* Quick Edict Switcher */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-1">
              {politicsVm.lawsAndEdicts.allEdicts.map((ed) => (
                <button
                  key={ed.id}
                  type="button"
                  disabled={ed.active || s.gameOver || s.victory}
                  onClick={() => {
                    enactColonyEdict(s, ed.id);
                    notifyPolitics(`Enacted ${ed.name}.`, true);
                  }}
                  className={
                    'min-h-[44px] px-2.5 py-1.5 rounded-xl text-xs font-bold transition ' +
                    (ed.active
                      ? 'bg-[#29271E] border border-[#E8AD55] text-[#FFCA80] cursor-default'
                      : 'rim-btn-steel text-[#DAE4E5] disabled:opacity-50')
                  }
                >
                  {ed.active ? `${ed.name} (Active)` : `Enact ${ed.name}`}
                </button>
              ))}
            </div>

            {/* Colonist Approval vs Protest Summary */}
            <div className="pt-2 border-t border-white/10 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs rf-nums">
                <span className="font-bold text-[#F1EDE2]">Colonist Sentiment</span>
                <span>
                  <strong className="text-[#9BDFAC]">{politicsVm.lawsAndEdicts.approvingCount} approving</strong> ·{' '}
                  <strong className="text-[#AEC0C1]">{politicsVm.lawsAndEdicts.neutralCount} neutral</strong> ·{' '}
                  <strong className="text-[#F08076]">{politicsVm.lawsAndEdicts.protestingCount} protesting</strong>
                </span>
              </div>

              {politicsVm.lawsAndEdicts.activeMovement && (
                <div className="rounded-lg bg-[#2E1E1B] border border-[#F08076]/50 p-2 text-[11px] space-y-0.5">
                  <div className="font-bold text-[#F08076] uppercase">
                    Active {politicsVm.lawsAndEdicts.activeMovement.stage}: {politicsVm.lawsAndEdicts.activeMovement.causeName}
                  </div>
                  <p className="text-[#F1EDE2]">
                    Speaker: {politicsVm.lawsAndEdicts.activeMovement.speakerName} ({politicsVm.lawsAndEdicts.activeMovement.memberCount} supporters)
                    {politicsVm.lawsAndEdicts.activeMovement.accordActive ? ' · Accord truce active' : ''}
                  </p>
                  <p className="text-[#C8D6D7]">Fix: {politicsVm.lawsAndEdicts.activeMovement.fixHint}</p>
                </div>
              )}

              {politicsVm.lawsAndEdicts.colonistBreakdown.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {politicsVm.lawsAndEdicts.colonistBreakdown.slice(0, 6).map((c) => (
                    <div key={c.pawnId} className="rounded-lg bg-[#162125] px-2.5 py-1.5 text-[11px] space-y-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <strong className="text-[#F1EDE2]">{c.pawnName}</strong>
                        <span
                          className={
                            'font-bold uppercase text-[10px] px-1.5 py-0.5 rounded ' +
                            (c.stance === 'protesting'
                              ? 'bg-[#E56358]/20 text-[#F08076]'
                              : c.stance === 'approving'
                                ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                                : 'bg-[#1D2A2F] text-[#AEC0C1]')
                          }
                        >
                          {c.stance}
                        </span>
                      </div>
                      <div className="text-[#AEC0C1]">
                        {c.creedLabel} · {c.grievance ? `Grievance: ${c.grievance} (${c.pressure}/100)` : c.edictReaction}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <p className="text-[11px] text-[#AEC0C1]">
                Citizen Charter: {politicsVm.lawsAndEdicts.charter.rightToHearing ? 'Right to hearing' : 'Summary ruling'} · Max penalty{' '}
                <span className="capitalize">{politicsVm.lawsAndEdicts.charter.maxProportionalPenalty}</span> ·{' '}
                <span className="rf-nums">{politicsVm.lawsAndEdicts.charter.lawCasesCount}</span> cases · Justice Rep{' '}
                <span className="rf-nums">{politicsVm.lawsAndEdicts.charter.justiceReputation}/100</span>
              </p>
            </div>
          </div>

          {/* Witnessed Secrets & Norland/CK3 Leverage Hooks */}
          <div className={subCardCls} data-testid="secrets-hooks-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-xs text-[#F5EFE5] flex items-center gap-1.5">
                <KeyRound size={14} className="text-[#F49766]" aria-hidden="true" /> Witnessed Secrets &amp; Leverage Hooks
              </strong>
              <span className="text-[11px] text-[#A1DCEB] rf-nums">
                {politicsVm.secretsAndHooks.witnessedSecrets.length} secret(s) · {politicsVm.secretsAndHooks.activeHooksCount} active hook(s)
              </span>
            </div>

            {politicsVm.secretsAndHooks.witnessedSecrets.length > 0 ? (
              <div className="space-y-1.5">
                {politicsVm.secretsAndHooks.witnessedSecrets.map((sec) => (
                  <div key={sec.id} className="rounded-lg bg-[#162125] px-2.5 py-2 text-[11px] space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-bold text-[#F5EFE5] flex items-center gap-1">
                        <Eye size={12} className="text-[#E8AD55]" aria-hidden="true" /> {sec.subjectName} —{' '}
                        <span className="capitalize">{sec.kindLabel}</span>
                      </span>
                      <span
                        className={
                          'text-[10px] font-bold px-1.5 py-0.5 rounded rf-nums ' +
                          (sec.revealedPublicly
                            ? 'bg-[#E56358]/20 text-[#F08076]'
                            : 'bg-[#E8AD55]/20 text-[#FFCA80]')
                        }
                      >
                        {sec.revealedPublicly ? 'Exposed' : `Severity ${sec.severity}/100`}
                      </span>
                    </div>
                    <p className="text-[#DAE4E5]">{sec.summary}</p>
                    <p className="text-[#AEC0C1]">
                      Witnesses: {sec.witnessNames.length > 0 ? sec.witnessNames.join(', ') : 'None yet'}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className={hintCls}>
                No witnessed secrets uncovered yet. Eyewitnesses to misconduct gain weak or strong leverage hooks that can be exercised here.
              </p>
            )}

            {politicsVm.secretsAndHooks.hooks.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-white/10">
                <div className="text-xs font-bold text-[#FFCA80]">Leverage Hooks</div>
                {politicsVm.secretsAndHooks.hooks.map((hook) => {
                  const chosenAction: HookActionKind = selectedHookActions[hook.id] ?? 'demand_favor';
                  const activePreview =
                    hook.actionPreviews.find((p) => p.action === chosenAction) ?? hook.actionPreviews[0];
                  return (
                    <article
                      key={hook.id}
                      className="rounded-xl bg-[#162125] border border-[#F49766]/35 p-2.5 space-y-2"
                      data-testid={`secret-hook-${hook.id}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="text-xs font-bold text-[#F5EFE5]">
                          {hook.holderName} → {hook.targetName}
                        </div>
                        <span
                          className={
                            'text-[10px] font-bold px-2 py-0.5 rounded rf-nums ' +
                            (hook.active
                              ? hook.strength === 'strong'
                                ? 'bg-[#E56358]/25 text-[#F08076]'
                                : 'bg-[#E8AD55]/25 text-[#FFCA80]'
                              : 'bg-[#2B2F33] text-[#AEC0C1]')
                          }
                        >
                          {hook.active
                            ? `${hook.strengthLabel} · ${hook.usesRemaining}/${hook.maxUses} left`
                            : 'Exhausted'}
                        </span>
                      </div>

                      <p className="text-[11px] text-[#C8D6D7]">{hook.reason}</p>

                      {hook.active && (
                        <>
                          {/* Action Selector Buttons (>= 44px) */}
                          <div className="grid grid-cols-2 gap-1.5">
                            {hook.actionPreviews.map((prev) => (
                              <button
                                key={prev.action}
                                type="button"
                                aria-pressed={chosenAction === prev.action}
                                onClick={() =>
                                  setSelectedHookActions((curr) => ({ ...curr, [hook.id]: prev.action }))
                                }
                                className={
                                  'min-h-[44px] px-2 py-1.5 rounded-xl text-[11px] font-bold transition ' +
                                  (chosenAction === prev.action ? 'rim-btn-brass' : 'rim-btn-steel text-[#DAE4E5]')
                                }
                              >
                                {prev.label}
                              </button>
                            ))}
                          </div>

                          {/* Explicit CK3 Stress & Scandal Consequence Warning BEFORE Tapping */}
                          <div
                            className="rounded-lg bg-[#2E1E1B] border border-[#F08076]/50 px-2.5 py-2 text-[11px] space-y-0.5"
                            data-testid={`hook-consequence-preview-${hook.id}`}
                          >
                            <div className="font-bold text-[#F08076] flex items-center gap-1">
                              <AlertTriangle size={13} aria-hidden="true" /> Consequences Before Exercise
                            </div>
                            <p className="text-[#F1EDE2]">{activePreview.consequenceWarning}</p>
                            <p className="text-[#FFCA80]">Effect: {activePreview.effectSummary}</p>
                          </div>

                          <button
                            type="button"
                            disabled={!hook.canExercise}
                            onClick={() => {
                              const res = exerciseHookAction(s, hook.id, chosenAction, hook.holderId);
                              notifyPolitics(res.message, res.ok);
                            }}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-danger text-xs font-extrabold disabled:opacity-50"
                          >
                            Exercise Hook: {activePreview.label} (+{activePreview.targetStressDelta} CK3 Stress)
                          </button>
                        </>
                      )}
                      {hook.exerciseBlocker && (
                        <p className="text-[11px] text-[#AEC0C1]">{hook.exerciseBlocker}</p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* CARD 1: SETTLEMENT TIER & CIVIC INSTITUTIONS                      */}
      {/* ================================================================= */}
      {showCivic && (
        <section className={cardCls} data-testid="civic-tier-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingCls}>
              <Landmark size={18} aria-hidden="true" /> Settlement Tier &amp; Civic Institutions
            </h3>
            <span className={pillCls}>{vm.settlement.tierLabel}</span>
          </div>

          <p className={hintCls}>{vm.settlement.summary}</p>

          {/* 4-Step Arc: Camp -> Homestead -> Town -> Frontier Power */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {vm.settlement.phases.map((phase) => (
              <div
                key={phase.id}
                className={
                  'rounded-xl border px-2.5 py-2 text-center ' +
                  (phase.current
                    ? 'bg-[#2E2A1E] border-[#E8AD55] text-[#FFCA80]'
                    : phase.reached
                      ? 'bg-[#193026] border-[#71BD88]/55 text-[#9BDFAC]'
                      : 'bg-[#11191C]/80 border-white/10 text-[#9FB2B4]')
                }
              >
                <div className="text-xs font-bold leading-tight">{phase.label}</div>
                <div className="text-[11px] opacity-85">
                  {phase.current ? 'Current' : phase.reached ? 'Reached' : 'Upcoming'}
                </div>
              </div>
            ))}
          </div>

          {/* Next Milestone Requirements */}
          {vm.settlement.nextTierLabel && (
            <div className={subCardCls}>
              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span className="text-[#F1EDE2]">Next Tier: {vm.settlement.nextTierLabel}</span>
                <span className="text-[#E8AD55] rf-nums">{vm.settlement.nextTierProgress}%</span>
              </div>
              <div className="rounded-full h-1.5 overflow-hidden bg-[#0A1012]">
                <div
                  className="h-full rounded-full bg-[#E8AD55]"
                  style={{ width: `${Math.min(100, Math.max(0, vm.settlement.nextTierProgress))}%` }}
                />
              </div>
              <ul className="space-y-1 pt-1">
                {vm.settlement.nextTierRequirements.map((req) => (
                  <li key={req.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 min-w-0">
                      {req.met ? (
                        <CheckCircle2 size={14} className="text-[#71BD88] shrink-0" aria-hidden="true" />
                      ) : (
                        <Circle size={14} className="text-[#889FA1] shrink-0" aria-hidden="true" />
                      )}
                      <span className={req.met ? 'text-[#D6EFE0]' : 'text-[#C8D6D7]'}>
                        {req.label}
                      </span>
                    </span>
                    <span className="text-[11px] font-bold rf-nums text-[#AEC0C1] shrink-0">
                      {req.current}/{req.target}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 5 Civic Institutions */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#F1EDE2]">
              <span className="flex items-center gap-1.5">
                <Building2 size={14} className="text-[#65B5CE]" aria-hidden="true" /> Civic
                Institutions
              </span>
              <span className="rf-nums text-[#A1DCEB]">
                {vm.settlement.unlockedFacilityCount}/{vm.settlement.totalFacilityCount} active
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {vm.settlement.facilities.map((fac) => (
                <div key={fac.id} className={subCardCls}>
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-xs text-[#F5EFE5]">{fac.label}</strong>
                    <span
                      className={
                        'text-[11px] font-bold px-1.5 py-0.5 rounded ' +
                        (fac.active
                          ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                          : 'bg-[#1D2A2F] text-[#9FB2B4]')
                      }
                    >
                      {fac.active ? `Active · Q${fac.qualityScore}` : 'Inactive'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#A1DCEB]">{fac.bonusSummary}</p>
                  {!fac.active && fac.missingRequirements[0] && (
                    <p className="text-[11px] text-[#B3C7C8]">Needs: {fac.missingRequirements[0]}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* CARD 2: LIVING STORIES & EVERYDAY BONDS                           */}
      {/* ================================================================= */}
      {showStories && (
        <section className={cardCls} data-testid="living-stories-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingCls}>
              <Sparkles size={18} aria-hidden="true" /> Living Stories &amp; Everyday Bonds
            </h3>
            {vm.livingStories.campfireGatheringsCount > 0 && (
              <span className={pillCls}>
                {vm.livingStories.campfireGatheringsCount} gatherings
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {/* Stopped Watch */}
            <article className={subCardCls}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5">
                  <Clock size={14} className="text-[#E8AD55]" aria-hidden="true" /> Stopped Watch
                </h4>
                <span className="text-[11px] font-bold text-[#A1DCEB] capitalize">
                  {vm.livingStories.stoppedWatch.confidence ?? vm.livingStories.stoppedWatch.status}
                </span>
              </div>
              <p className="text-xs font-semibold text-[#F1EDE2]">
                {vm.livingStories.stoppedWatch.watchLabel}
              </p>
              {vm.livingStories.stoppedWatch.stoppedAtLabel && (
                <p className={hintCls}>
                  Frozen at {vm.livingStories.stoppedWatch.stoppedAtLabel}
                  {vm.livingStories.stoppedWatch.finderName
                    ? ` · Found by ${vm.livingStories.stoppedWatch.finderName}`
                    : ''}
                </p>
              )}
              {vm.livingStories.stoppedWatch.recommendedSiteName && (
                <p className="text-xs text-[#9BDFAC]">
                  Corroborated lead: <strong>{vm.livingStories.stoppedWatch.recommendedSiteName}</strong>
                </p>
              )}
              <p className={hintCls}>
                {vm.livingStories.stoppedWatch.explanation} (Weather log:{' '}
                <span className="rf-nums">{vm.livingStories.stoppedWatch.weatherLogCount}</span>)
              </p>
            </article>

            {/* Deer-Bush Soup */}
            <article className={subCardCls}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5">
                  <Soup size={14} className="text-[#71BD88]" aria-hidden="true" /> Deer-Bush Soup
                </h4>
                <span className="text-[11px] font-bold rf-nums text-[#9BDFAC]">
                  {vm.livingStories.deerBushSoup.namedRecipes.length} recipes
                </span>
              </div>
              <p className={hintCls}>
                Tracked berries: <strong className="text-[#F1EDE2] rf-nums">{vm.livingStories.deerBushSoup.berriesRemaining}</strong>{' '}
                · Provenance batches:{' '}
                <strong className="text-[#F1EDE2] rf-nums">{vm.livingStories.deerBushSoup.cookedBatchesCount}</strong>
              </p>
              {vm.livingStories.deerBushSoup.namedRecipes.length > 0 ? (
                <ul className="space-y-1">
                  {vm.livingStories.deerBushSoup.namedRecipes.map((r) => (
                    <li key={r.id} className="text-[11px] text-[#DAE4E5]">
                      <strong className="text-[#FFCA80]">{r.name}</strong> by {r.cookName}
                      {r.coEaterNames.length > 0 ? ` · Shared with ${r.coEaterNames.join(', ')}` : ''}
                      {r.recallCount > 0 ? ` (${r.recallCount} recalls)` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={hintCls}>
                  Follow a deer trail to wild berries and cook a shared meal to create a named camp recipe.
                </p>
              )}
            </article>

            {/* Rejected Travelers */}
            <article className={subCardCls}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5">
                  <Users size={14} className="text-[#F49766]" aria-hidden="true" /> Rejected Travelers
                </h4>
                <span className="text-[11px] font-bold rf-nums text-[#F4C477]">
                  {vm.livingStories.rejectedTravelers.total} recorded
                </span>
              </div>
              <p className={hintCls}>
                Living <strong className="text-[#F1EDE2]">{vm.livingStories.rejectedTravelers.livingCount}</strong> ·
                Settled <strong className="text-[#9BDFAC]">{vm.livingStories.rejectedTravelers.settledCount}</strong> ·
                Lost <strong className="text-[#F08076]">{vm.livingStories.rejectedTravelers.deceasedCount}</strong>
              </p>
              {vm.livingStories.rejectedTravelers.recent.length > 0 ? (
                <ul className="space-y-1">
                  {vm.livingStories.rejectedTravelers.recent.map((t) => (
                    <li key={t.id} className="text-[11px] text-[#DAE4E5]">
                      <strong>{t.name}</strong> (Day {t.rejectedDay}) · {t.aidLabel} · {t.statusLabel}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={hintCls}>
                  No travelers turned away at the gate. Gate aid shapes how survivors remember you later.
                </p>
              )}
            </article>

            {/* Rex Caregiver Bond */}
            <article className={subCardCls}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5">
                  <PawPrint size={14} className="text-[#65B5CE]" aria-hidden="true" /> Rex Caregiver Bond
                </h4>
                <span className="text-[11px] font-bold text-[#A1DCEB]">
                  {vm.livingStories.rexCaregiverBond.active ? vm.livingStories.rexCaregiverBond.petName : 'Waiting'}
                </span>
              </div>
              {vm.livingStories.rexCaregiverBond.active ? (
                <>
                  <p className="text-[11px] text-[#DAE4E5]">
                    Original bond: <strong>{vm.livingStories.rexCaregiverBond.originalOwnerName}</strong> (
                    <span className="rf-nums">{vm.livingStories.rexCaregiverBond.originalBondWeight}</span>, preserved
                    {vm.livingStories.rexCaregiverBond.ownerAway
                      ? `, away ${vm.livingStories.rexCaregiverBond.ownerDaysAway}d`
                      : ', at camp'}
                    )
                  </p>
                  {vm.livingStories.rexCaregiverBond.secondaryCaregiverName && (
                    <p className="text-[11px] text-[#9BDFAC]">
                      Caregiver: <strong>{vm.livingStories.rexCaregiverBond.secondaryCaregiverName}</strong> (weight{' '}
                      <span className="rf-nums">{vm.livingStories.rexCaregiverBond.secondaryBondWeight}</span> ·{' '}
                      {vm.livingStories.rexCaregiverBond.secondaryActionsCount} care acts)
                    </p>
                  )}
                  {vm.livingStories.rexCaregiverBond.predictedFirstApproachName && (
                    <p className={hintCls}>
                      First approach on return:{' '}
                      <strong className="text-[#FFCA80]">
                        {vm.livingStories.rexCaregiverBond.predictedFirstApproachName}
                      </strong>
                    </p>
                  )}
                  {vm.livingStories.rexCaregiverBond.lastHomecomingSummary && (
                    <p className={hintCls}>{vm.livingStories.rexCaregiverBond.lastHomecomingSummary}</p>
                  )}
                </>
              ) : (
                <p className={hintCls}>
                  When a bonded pet is cared for while its owner travels, both original and caregiver loyalties are tracked here.
                </p>
              )}
            </article>

            {/* Sari Hearth / Tavern Arc */}
            <article className={subCardCls}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5">
                  <Store size={14} className="text-[#E8AD55]" aria-hidden="true" /> Sari Hearth &amp; Tavern Arc
                </h4>
                <span className="text-[11px] font-bold rf-nums text-[#FFCA80]">
                  {vm.livingStories.sariHearthArc.completedStagesCount}/
                  {vm.livingStories.sariHearthArc.totalStagesCount}
                </span>
              </div>
              {vm.livingStories.sariHearthArc.active ? (
                <>
                  <p className="text-xs font-semibold text-[#F1EDE2]">
                    {vm.livingStories.sariHearthArc.protagonistName} ·{' '}
                    {vm.livingStories.sariHearthArc.currentStageLabel}
                  </p>
                  <p className={hintCls}>
                    {vm.livingStories.sariHearthArc.tavernOpen
                      ? `${vm.livingStories.sariHearthArc.tavernName ?? 'Frontier Tavern'} open (${vm.livingStories.sariHearthArc.tavernSilver} silver)`
                      : 'Tavern not open yet'}
                    {vm.livingStories.sariHearthArc.signatureRecipeName
                      ? ` · Recipe: ${vm.livingStories.sariHearthArc.signatureRecipeName}`
                      : ''}
                  </p>
                  <p className={hintCls}>
                    Apprentice lessons: {vm.livingStories.sariHearthArc.apprenticeLessons} · Open tabs:{' '}
                    {vm.livingStories.sariHearthArc.openDebtCount}
                    {vm.livingStories.sariHearthArc.successorName
                      ? ` · Successor: ${vm.livingStories.sariHearthArc.successorName}`
                      : ''}
                  </p>
                </>
              ) : (
                <p className={hintCls}>
                  No active hearth-to-tavern story arc yet. Cooking, patient care, and mentorship can grow into a named tavern legacy.
                </p>
              )}
            </article>

            {/* Bed-Yield Gratitude */}
            <article className={subCardCls}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5">
                  <HeartHandshake size={14} className="text-[#71BD88]" aria-hidden="true" /> Bed-Yield Gratitude
                </h4>
                <span className="text-[11px] font-bold rf-nums text-[#9BDFAC]">
                  {vm.livingStories.bedYieldGratitude.totalYields} yields
                </span>
              </div>
              {vm.livingStories.bedYieldGratitude.recent.length > 0 ? (
                <ul className="space-y-1">
                  {vm.livingStories.bedYieldGratitude.recent.map((b) => (
                    <li key={b.id} className="text-[11px] text-[#DAE4E5]">
                      <strong>{b.yieldedByName}</strong> yielded bed to <strong>{b.recipientName}</strong>{' '}
                      (Day {b.day}, gratitude +{b.gratitudeDebtAmount} ·{' '}
                      {b.expansionFulfilled ? 'extra bed built' : `target ${b.targetBedCount} beds`})
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={hintCls}>
                  When two tired residents share a single spare bed, yielding creates gratitude and prompts bunk expansion.
                </p>
              )}
            </article>
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* CARD 3: FRONTIER FAMILY TREE, COMMITMENTS, ENTERPRISE & LEGACY    */}
      {/* ================================================================= */}
      {showDynasty && (
        <>
          <section className={cardCls} data-testid="family-dynasty-panel">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className={headingCls}>
                <TreePine size={18} aria-hidden="true" /> Frontier Family Tree &amp; Generations
              </h3>
              <span className={`${pillCls} whitespace-nowrap shrink-0`}>
                Gen {familyVm.highestGeneration} · {familyVm.activeCouplesCount}{' '}
                {familyVm.activeCouplesCount === 1 ? 'couple' : 'couples'}
              </span>
            </div>

            {familyFeedback && (
              <div
                role="status"
                className="rounded-xl bg-[#18282C] border border-[#71BD88]/45 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
              >
                <span className="min-w-0 break-words">{familyFeedback}</span>
                <button
                  type="button"
                  onClick={() => setFamilyFeedback(null)}
                  className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Generation & Dynasty KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs rf-nums">
              <div className={subCardCls}>
                <div className="text-[11px] text-[#AEC0C1]">Gen 1 Founders</div>
                <div className="font-bold text-[#F1EDE2]" data-testid="family-gen1-count">
                  {familyVm.gen1FoundersCount}
                </div>
              </div>
              <div className={subCardCls}>
                <div className="text-[11px] text-[#AEC0C1]">Gen 2 Frontier-Born</div>
                <div className="font-bold text-[#9BDFAC]" data-testid="family-gen2-count">
                  {familyVm.gen2PlusCount}
                </div>
              </div>
              <div className={subCardCls}>
                <div className="text-[11px] text-[#AEC0C1]">Bonded Couples</div>
                <div className="font-bold text-[#FFCA80]">{familyVm.activeCouplesCount}</div>
              </div>
              <div className={subCardCls}>
                <div className="text-[11px] text-[#AEC0C1]">Named Heirlooms</div>
                <div className="font-bold text-[#A1DCEB]">{familyVm.heirlooms.length}</div>
              </div>
            </div>

            {/* 1-Tap Family Growth Opt-In Toggle */}
            <div className={`${subCardCls} flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`}>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-bold text-[#F5EFE5]">Family Growth Opt-In</span>
                  <span
                    className={
                      'px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap shrink-0 ' +
                      (familyVm.familyGrowthOptIn
                        ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                        : 'bg-[#2B373B] text-[#C2D1D1]')
                    }
                  >
                    {familyVm.familyGrowthStatusLabel}
                  </span>
                </div>
                <p className={hintCls}>{familyVm.familyGrowthExplanation}</p>
                {familyVm.gatesInviteOpen && !familyVm.familyGrowthOptIn && (
                  <p className="text-[11px] text-[#A1DCEB]">
                    Open Colony Gates also permit sheltered family growth.
                  </p>
                )}
              </div>
              <button
                type="button"
                data-testid="family-growth-toggle"
                aria-pressed={familyVm.familyGrowthOptIn}
                disabled={!familyVm.canToggleFamilyGrowth}
                onClick={() => {
                  const res = toggleFamilyGrowthAction(s);
                  notifyFamily(res.message, res.ok);
                }}
                className={
                  'min-h-[44px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition disabled:opacity-45 ' +
                  (familyVm.familyGrowthOptIn
                    ? 'bg-[#71BD88]/20 border border-[#71BD88]/60 text-[#9BDFAC]'
                    : 'rim-btn-steel text-[#F1EDE2]')
                }
              >
                {familyVm.familyGrowthToggleLabel}
              </button>
            </div>

            {familyVm.isEmpty ? (
              <div className={subCardCls} data-testid="family-dynasty-empty">
                <p className={hintCls}>{familyVm.emptyStateMessage}</p>
              </div>
            ) : (
              <div className="space-y-2">
                {/* Active Married / Bonded Couples & Houses */}
                {familyVm.couples.length > 0 && (
                  <div className={subCardCls} data-testid="family-dynasty-couples">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                      <span className="font-bold text-[#F5EFE5] flex items-center gap-1.5">
                        <HeartHandshake size={14} className="text-[#F49766]" aria-hidden="true" />
                        Bonded Couples &amp; Frontier Houses
                      </span>
                      <span className="text-[11px] rf-nums text-[#A1DCEB] whitespace-nowrap shrink-0">
                        {familyVm.couples.length}{' '}
                        {familyVm.couples.length === 1 ? 'house' : 'houses'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {familyVm.couples.map((fam) => (
                        <article
                          key={fam.id}
                          className="rounded-lg bg-[#162125] border border-white/10 p-2 space-y-1 text-[11px] min-w-0"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <strong className="text-[#FFCA80] truncate">{fam.houseName}</strong>
                            <span className="px-1.5 py-0.5 rounded bg-[#26363B] text-[#A1DCEB] text-[10px] font-bold rf-nums whitespace-nowrap shrink-0">
                              Gen {fam.highestGeneration}
                            </span>
                          </div>
                          <div className="text-[#F1EDE2] break-words">
                            {fam.isCouple ? 'Spouses: ' : 'Parent: '}
                            <span className="font-semibold">{fam.spouseNames.join(' & ')}</span>
                          </div>
                          {fam.childNames.length > 0 && (
                            <div className="text-[#9BDFAC] break-words">
                              Children: {fam.childNames.join(', ')}
                            </div>
                          )}
                          {fam.heirName && (
                            <div className="text-[#B3C7C8]">
                              Hearth Heir: <strong className="text-[#F1EDE2]">{fam.heirName}</strong>
                            </div>
                          )}
                          {fam.heirloomNames.length > 0 && (
                            <div className="text-[#E8AD55] break-words">
                              Heirloom: {fam.heirloomNames.join(', ')}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  </div>
                )}

                {/* Parent -> Child Lineage Links */}
                {familyVm.parentChildLinks.length > 0 && (
                  <div className={subCardCls} data-testid="family-dynasty-lineage">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                      <span className="font-bold text-[#F5EFE5] flex items-center gap-1.5">
                        <Users size={14} className="text-[#71BD88]" aria-hidden="true" />
                        Parent to Child Lineage
                      </span>
                      <span className="text-[11px] rf-nums text-[#9BDFAC] whitespace-nowrap shrink-0">
                        {familyVm.parentChildLinks.length}{' '}
                        {familyVm.parentChildLinks.length === 1 ? 'link' : 'links'}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {familyVm.parentChildLinks.map((link) => (
                        <div
                          key={link.childId}
                          className="rounded-lg bg-[#162125] border border-white/10 px-2.5 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-1.5"
                        >
                          <div className="min-w-0 text-[#F1EDE2] break-words">
                            <span className="text-[#B3C7C8]">{link.parentNames.join(' & ')}</span>
                            <span className="mx-1.5 text-[#E8AD55]" aria-hidden="true">
                              &rarr;
                            </span>
                            <strong className="text-[#F1EDE2]">{link.childName}</strong>
                          </div>
                          <span className="px-1.5 py-0.5 rounded bg-[#71BD88]/18 text-[#9BDFAC] text-[10px] font-bold rf-nums whitespace-nowrap shrink-0">
                            Gen {link.generation} · {link.lifeStageLabel}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Hearth Mentorship Pairs & Named Family Heirlooms */}
                {(familyVm.mentorshipPairs.length > 0 || familyVm.heirlooms.length > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {familyVm.mentorshipPairs.length > 0 && (
                      <div className={subCardCls} data-testid="family-dynasty-mentorship">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                          <span className="font-bold text-[#F5EFE5] flex items-center gap-1.5">
                            <Sparkles size={14} className="text-[#A1DCEB]" aria-hidden="true" />
                            Hearth Mentorship
                          </span>
                          <span className="text-[11px] rf-nums text-[#A1DCEB] whitespace-nowrap shrink-0">
                            {familyVm.mentorshipPairs.length}{' '}
                            {familyVm.mentorshipPairs.length === 1 ? 'pair' : 'pairs'}
                          </span>
                        </div>
                        <ul className="space-y-1">
                          {familyVm.mentorshipPairs.map((pair) => (
                            <li
                              key={`${pair.mentorId}_${pair.learnerId}`}
                              className="rounded-lg bg-[#162125] px-2 py-1.5 text-[11px] text-[#DAE4E5] flex flex-wrap items-center justify-between gap-1"
                            >
                              <span className="min-w-0 break-words">
                                <strong className="text-[#F1EDE2]">{pair.mentorName}</strong>
                                <span className="mx-1 text-[#A1DCEB]" aria-hidden="true">
                                  &rarr;
                                </span>
                                <strong className="text-[#F1EDE2]">{pair.learnerName}</strong>
                              </span>
                              <span className="text-[10px] text-[#A1DCEB] rf-nums whitespace-nowrap shrink-0">
                                {pair.skillLabel} · {pair.sessions}x (+{pair.totalXpShared} XP)
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {familyVm.heirlooms.length > 0 && (
                      <div className={subCardCls} data-testid="family-dynasty-heirlooms">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                          <span className="font-bold text-[#F5EFE5] flex items-center gap-1.5">
                            <Award size={14} className="text-[#E8AD55]" aria-hidden="true" />
                            Named Family Heirlooms
                          </span>
                          <span className="text-[11px] rf-nums text-[#FFCA80] whitespace-nowrap shrink-0">
                            {familyVm.heirlooms.length}{' '}
                            {familyVm.heirlooms.length === 1 ? 'item' : 'items'}
                          </span>
                        </div>
                        <ul className="space-y-1">
                          {familyVm.heirlooms.map((item) => (
                            <li
                              key={item.id}
                              className="rounded-lg bg-[#162125] px-2 py-1.5 text-[11px] space-y-0.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <strong className="text-[#FFCA80] break-words">{item.itemName}</strong>
                                <span className="text-[10px] text-[#AEC0C1] rf-nums whitespace-nowrap shrink-0">
                                  Day {item.day}
                                </span>
                              </div>
                              <div className="text-[#B3C7C8] break-words">
                                Held by <strong className="text-[#F1EDE2]">{item.ownerName}</strong>
                                {item.partnerName ? ` · Honoring ${item.partnerName}` : ''} ·{' '}
                                {item.houseName}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className={cardCls} data-testid="commitments-enterprise-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className={headingCls}>
                <Briefcase size={18} aria-hidden="true" /> Delegated Commitments &amp; Private Enterprise
              </h3>
              <span className={pillCls}>
                {vm.commitmentsAndEnterprise.activeCount + vm.commitmentsAndEnterprise.handedOffCount} active
              </span>
            </div>

            {/* Delegated Commitments */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#AEC0C1]">
                <span className="font-bold text-[#F1EDE2]">Delegated Commitments</span>
                <span className="rf-nums">
                  Done {vm.commitmentsAndEnterprise.completedCount} · Handed off{' '}
                  {vm.commitmentsAndEnterprise.handedOffCount} · Refunded{' '}
                  {vm.commitmentsAndEnterprise.cancelledCount}
                </span>
              </div>
              {vm.commitmentsAndEnterprise.commitments.length > 0 ? (
                <div className="space-y-1.5">
                  {vm.commitmentsAndEnterprise.commitments.map((c) => (
                    <div key={c.id} className={subCardCls}>
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <strong className="text-xs text-[#F5EFE5]">{c.title}</strong>
                        <span className="text-[11px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#1B2B30] text-[#FFCA80]">
                          {c.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className={hintCls}>
                        {c.kindLabel} · Owner: <strong className="text-[#F1EDE2]">{c.ownerName}</strong>
                        {c.backupWorkerName ? ` · Backup: ${c.backupWorkerName}` : ' · No backup assigned'}
                      </p>
                      <p className="text-[11px] text-[#A1DCEB] rf-nums">
                        Subtasks {c.subtasksDone}/{c.subtasksTotal} · Due Day {c.deadlineDay}
                        {c.handoffCount > 0 ? ` · ${c.handoffCount} handoff(s)` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className={hintCls}>
                  No delegated commitments queued. Assigned projects track owner, backup worker, and automatic refunds if blocked.
                </p>
              )}

              {vm.commitmentsAndEnterprise.recentRecoveryNotices.length > 0 && (
                <div className="rounded-xl bg-[#18282C] border border-[#65B5CE]/30 p-2 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#A1DCEB]">
                    Recovery Notices
                  </div>
                  {vm.commitmentsAndEnterprise.recentRecoveryNotices.map((n) => (
                    <p key={n.id} className="text-[11px] text-[#DAE4E5]">
                      Day {n.day} · {n.message}
                    </p>
                  ))}
                </div>
              )}
            </div>

            {/* Private Enterprises & Debts */}
            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#F1EDE2]">Private Enterprises &amp; Patronage Debts</span>
                <span className="text-[#FFCA80] font-bold rf-nums">
                  Open tabs: {vm.commitmentsAndEnterprise.openDebtSilverTotal} Silver
                </span>
              </div>
              {vm.commitmentsAndEnterprise.enterprises.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {vm.commitmentsAndEnterprise.enterprises.map((ent) => (
                    <div key={ent.id} className={subCardCls}>
                      <div className="flex items-center justify-between gap-1.5">
                        <strong className="text-xs text-[#F5EFE5]">{ent.name}</strong>
                        <span className="text-[11px] text-[#9BDFAC] font-bold rf-nums">
                          {ent.privateSilver}s
                        </span>
                      </div>
                      <p className={hintCls}>
                        {ent.kindLabel} · Proprietor {ent.proprietorName}
                      </p>
                      <p className="text-[11px] text-[#A1DCEB] rf-nums">
                        Stock {ent.stockTotal} · Servings {ent.totalServings} · Tools {ent.toolsDurability}% · Rep {ent.reputation}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className={hintCls}>
                  No private taverns or stalls open yet. Enterprises restock only from surplus above colony reserve floors.
                </p>
              )}

              {vm.commitmentsAndEnterprise.debts.length > 0 && (
                <ul className="space-y-1 pt-1">
                  {vm.commitmentsAndEnterprise.debts.map((debt) => (
                    <li
                      key={debt.id}
                      className="rounded-lg bg-[#11191C]/75 px-2.5 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-1.5"
                    >
                      <span className="text-[#F1EDE2]">
                        <strong>{debt.debtorName}</strong> → {debt.creditorName} ·{' '}
                        <strong className="text-[#FFCA80] rf-nums">{debt.amountSilver} Silver</strong>
                      </span>
                      <span className="text-[#A1DCEB] capitalize">
                        {debt.status}
                        {debt.dueDay ? ` · Due Day ${debt.dueDay}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {(vm.commitmentsAndEnterprise.activeApprenticeshipsCount > 0 ||
                vm.commitmentsAndEnterprise.lostSkillsCount > 0) && (
                <p className={hintCls}>
                  Active apprenticeships: <strong className="text-[#F1EDE2]">{vm.commitmentsAndEnterprise.activeApprenticeshipsCount}</strong> ·
                  Lost craft skills awaiting relearning:{' '}
                  <strong className="text-[#F49766]">{vm.commitmentsAndEnterprise.lostSkillsCount}</strong>
                </p>
              )}
            </div>
          </section>

          {/* Family Tree, Permanent Scars & Civic Titles */}
          <section className={cardCls} data-testid="generations-legacy-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className={headingCls}>
                <TreePine size={18} aria-hidden="true" /> Generations, Permanent Scars &amp; Civic Titles
              </h3>
              <span className={pillCls}>
                Gen {Math.max(1, vm.generationsAndLegacy.generations)}
              </span>
            </div>

            {/* Family Tree Summary */}
            <div className={subCardCls}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#F5EFE5] flex items-center gap-1.5">
                  <BookOpen size={14} className="text-[#71BD88]" aria-hidden="true" /> Family Tree &amp; Lineages
                </span>
                <span className="rf-nums text-[#A1DCEB]">
                  {vm.generationsAndLegacy.treeNodeCount} members · {vm.generationsAndLegacy.lineageCount} lineages
                </span>
              </div>
              <p className={hintCls}>
                Active pregnancies: <strong className="text-[#F1EDE2]">{vm.generationsAndLegacy.activePregnanciesCount}</strong> ·
                Children in care/schooling:{' '}
                <strong className="text-[#F1EDE2]">{vm.generationsAndLegacy.childrenInCareCount}</strong> ·
                Households registered:{' '}
                <strong className="text-[#F1EDE2]">{vm.generationsAndLegacy.registeredHouseholdsCount}</strong>
              </p>
              {vm.generationsAndLegacy.familyNodes.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                  {vm.generationsAndLegacy.familyNodes.map((node) => (
                    <div
                      key={node.id}
                      className="rounded-lg bg-[#162125] px-2 py-1.5 text-[11px] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#F1EDE2] truncate">
                          {node.name}{' '}
                          <span className="text-[#AEC0C1] font-normal">· Gen {node.generation}</span>
                        </div>
                        <div className="text-[#B3C7C8] truncate">
                          {node.careerTitle ?? (node.alive ? 'Active resident' : 'Remembered ancestor')}
                        </div>
                      </div>
                      <span
                        className={
                          'text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ' +
                          (node.alive ? 'bg-[#71BD88]/20 text-[#9BDFAC]' : 'bg-[#2B2F33] text-[#AEC0C1]')
                        }
                      >
                        {node.alive ? 'Living' : 'Passed'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className={hintCls}>
                  Founding generation on site. Couples with privacy, food reserves, and clinic support can raise the next generation.
                </p>
              )}
            </div>

            {/* Permanent Scars, Retirement & Rescues */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className={subCardCls}>
                <div className="flex items-center justify-between gap-1.5">
                  <strong className="text-xs text-[#F5EFE5] flex items-center gap-1.5">
                    <ScrollText size={14} className="text-[#F49766]" aria-hidden="true" /> Permanent Scars &amp; Marks
                  </strong>
                  <span className="text-[11px] rf-nums text-[#F4C477]">
                    {vm.generationsAndLegacy.permanentMarks.length} marks
                  </span>
                </div>
                {vm.generationsAndLegacy.permanentMarks.length > 0 ? (
                  <ul className="space-y-1">
                    {vm.generationsAndLegacy.permanentMarks.map((m) => (
                      <li key={m.id} className="text-[11px] text-[#DAE4E5]">
                        <strong>{m.pawnName}</strong>: {m.label} ({m.location}, Day {m.acquiredDay}) —{' '}
                        <span className="text-[#B3C7C8]">{m.originStory}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={hintCls}>
                    No permanent scars or rescuer ribbons recorded yet. Battle wounds, rescues, and retirement persist across migrations.
                  </p>
                )}
                {(vm.generationsAndLegacy.retiredColonists.length > 0 ||
                  vm.generationsAndLegacy.totalRescuesRecorded > 0) && (
                  <p className={hintCls}>
                    Retired elders: {vm.generationsAndLegacy.retiredColonists.length} · Life-saving rescues:{' '}
                    {vm.generationsAndLegacy.totalRescuesRecorded}
                  </p>
                )}
              </div>

              {/* Civic Titles & Culture */}
              <div className={subCardCls}>
                <div className="flex items-center justify-between gap-1.5">
                  <strong className="text-xs text-[#F5EFE5] flex items-center gap-1.5">
                    <Award size={14} className="text-[#E8AD55]" aria-hidden="true" /> Civic Titles &amp; Standing
                  </strong>
                  <span className="text-[11px] rf-nums text-[#A1DCEB]">
                    {vm.generationsAndLegacy.civicTitles.length} titles
                  </span>
                </div>
                {vm.generationsAndLegacy.civicTitles.length > 0 ? (
                  <ul className="space-y-1">
                    {vm.generationsAndLegacy.civicTitles.map((t) => (
                      <li key={t.id} className="text-[11px] text-[#DAE4E5]">
                        <strong className="text-[#FFCA80]">{t.label}</strong> — {t.holderName} (Legitimacy{' '}
                        <span className="rf-nums">{t.legitimacy}</span> · {t.obligationsFulfilled} duties)
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={hintCls}>
                    No civic titles conferred yet (Hearth Warden, Route Marshal, Granary Steward, Elder Chronicler).
                  </p>
                )}
                <p className={hintCls}>
                  Cultural cohesion <strong className="text-[#F1EDE2] rf-nums">{vm.generationsAndLegacy.cultureCohesionScore}/100</strong> ·
                  Justice reputation <strong className="text-[#F1EDE2] rf-nums">{vm.generationsAndLegacy.justiceReputation}/100</strong>
                </p>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
