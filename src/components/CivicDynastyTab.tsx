import { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Briefcase,
  Building2,
  CheckCircle2,
  Circle,
  Clock,
  HeartHandshake,
  Landmark,
  PawPrint,
  ScrollText,
  Soup,
  Sparkles,
  Store,
  TreePine,
  Users,
} from 'lucide-react';
import type { GameState } from '../game/types';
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
  SARI_STAGE_ORDER,
  type EverydayBonds16State,
  type SariArcStage,
} from '../game/social/everydayBonds16';
import type { CivicPolitics16State, CommitmentKind, EnterpriseKind } from '../game/social/civicPolitics16';
import { buildFamilyTreeSnapshot, type FamilyTreeNode } from '../game/social/familyGenerations';
import type { PortraitMarkKind, SocietyLegacy16State } from '../game/social/societyLegacy16';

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
    kindLabel: ENTERPRISE_KIND_LABELS[e.kind] ?? e.kind,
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

type DynastySubFilter = 'all' | 'civic' | 'stories' | 'dynasty';

const cardCls = 'rim-panel rounded-2xl border border-white/10 p-3.5 space-y-2.5';
const headingCls = 'rim-display flex items-center gap-2 text-[16px] font-bold text-[#FFCA80]';
const pillCls = 'bg-[#65B5CE]/15 text-[#A1DCEB] px-2 py-0.5 rounded-md text-xs font-bold rf-nums';
const subCardCls = 'rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-1.5';
const hintCls = 'text-[#B3C7C8] text-xs leading-relaxed';

export function CivicDynastyTab({ s }: { s: GameState; save?: () => void }) {
  const [filter, setFilter] = useState<DynastySubFilter>('all');
  const vm = useMemo(() => buildCivicDynastyViewModel(s), [s]);

  const showCivic = filter === 'all' || filter === 'civic';
  const showStories = filter === 'all' || filter === 'stories';
  const showDynasty = filter === 'all' || filter === 'dynasty';

  const filters: ReadonlyArray<{ id: DynastySubFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'civic', label: 'Civic Tiers' },
    { id: 'stories', label: 'Stories & Bonds' },
    { id: 'dynasty', label: 'Dynasty & Work' },
  ];

  return (
    <div className="space-y-3" data-testid="civic-dynasty-tab">
      {/* Compact mobile section filter (>= 44px touch targets) */}
      <div
        role="group"
        aria-label="Filter civic and dynasty sections"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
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
      {/* CARD 3: DELEGATED COMMITMENTS, TAVERN/ENTERPRISE & GENERATIONS    */}
      {/* ================================================================= */}
      {showDynasty && (
        <>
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
