import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BedDouble,
  BookOpen,
  Brain,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Coffee,
  Coins,
  Cpu,
  Crown,
  Eye,
  Flame,
  HeartHandshake,
  HeartPulse,
  KeyRound,
  Landmark,
  MessageSquare,
  Minus,
  PawPrint,
  Plus,
  Scale,
  ScrollText,
  Shield,
  Soup,
  Sparkles,
  Stethoscope,
  Store,
  TreePine,
  UserPlus,
  Users,
  Wine,
  Wrench,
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
import {
  assignSpecialistRole,
  CREED_PRESET_IDS,
  CREED_PRESETS,
  createColonistFaithState,
  createIdeoligionFaithState,
  donateToMatriarch,
  evaluateDisasterImpact,
  getColonyIdeoligionModifiers,
  MATRIARCH_PROPHECY_MIN_STANDING,
  maybeIssueDisasterProphecy,
  PROPHECY_MAX_LEAD_DAYS,
  PROPHECY_MIN_LEAD_DAYS,
  revokeSpecialistRole,
  RITUAL_DEFINITIONS,
  runIdeoligionRitual,
  SPECIALIST_ROLE_IDS,
  SPECIALIST_ROLES,
  type CaptivePolicy,
  type CreedPresetId,
  type CreedSpectrumTier,
  type DisasterKind,
  type DisasterProphecy,
  type IdeoligionFaithState,
  type IdeoligionMeme,
  type IdeoligionRitualId,
  type SpecialistCandidateInput,
  type SpecialistRoleId,
  type SpecialistSkillKey,
} from '../game/systems/ideoligionFaith';
import {
  ALL_DOMESTIC_GOODS,
  ALL_MARKET_COMMODITIES,
  assignColonyProfessions,
  COMMODITY_MARKET_CAP_UNITS,
  createInitialDomesticEconomyState,
  DEFAULT_CAPTIVE_LABOR_CONFIG,
  DEFAULT_EXTERNAL_BASE_PRICES,
  evaluateCaptiveLaborDay,
  getSaturatedExportMultiplier,
  LOW_VOLUME_GRACE_SATURATION,
  MAX_DAILY_WAGE,
  MAX_DOMESTIC_PRICE,
  MAX_MARKET_SATURATION,
  MIN_DAILY_WAGE,
  MIN_DOMESTIC_PRICE,
  setDailyWage,
  setDomesticPrice,
  SPECULATION_PRICE_RATIO_THRESHOLD,
  type CaptiveRevoltEventKind,
  type ColonyProfessionNeeds,
  type DomesticEconomyState,
  type DomesticGood,
  type MarketCommodity,
  type ProfessionColonistInput,
  type ProfessionId,
} from '../game/systems/livingJobsMarket';
import {
  computeImplantSurgerySuccessChance,
  computeLimbPerformanceModifiers,
  CRAFTABLE_IMPLANT_IDS,
  craftImplantItem,
  createInitialMedicalRecoveryState,
  createNaturalImplants,
  IMPLANT_CATALOG,
  isColonistRestrictedToBedRest,
  isCraftableImplantId,
  LIMB_SLOT_LABELS,
  LIMB_SLOTS,
  normalizePawnImplants,
  performImplantSurgery,
  type ColonistBionicsRecord,
  type CraftableImplantId,
  type ImplantCraftCost,
  type ImplantStock,
  type ImplantSurgeryStock,
  type ImplantTier,
  type LimbSlot,
  type MedicalRecoveryState,
  type PawnImplants,
} from '../game/systems/prostheticsBionics';
import {
  DEEP_TECH_BY_ID,
  getColonyTechEra,
  normalizeUnlockedTechs,
  TECH_ERA_META,
  type DeepTechId,
  type TechEra,
} from '../game/systems/deepTechTree';
import {
  assignMilitaryDefenseCorps,
  COLONY_CREED_LABELS,
  createInitialGovernmentCivilWarState,
  DICTATORSHIP_LOW_LEGITIMACY_THRESHOLD,
  DICTATORSHIP_SEIZURE_DRIFT,
  getCreedFriction,
  GOVERNMENT_REGIMES,
  MILITARY_GUARD_POP_RATIO,
  resolveCivilWar,
  type CivilWarResolution,
  type ColonyCreedId,
  type ConflictStageId,
  type DefenseAlertMode,
  type DefenseCorpsCandidate,
  type GovernmentCivilWarState,
  type GovernmentRegimeId,
  type InternalFaction,
  type TaxOrRationPolicy,
} from '../game/systems/governmentCivilWar';
import {
  adoptCompanionPet,
  CIVIC_LANDMARK_BLUEPRINTS,
  computeColonyPetBonuses,
  createMayorPetsCivState,
  fundCivicLandmarkOrder,
  getCivicLandmarkBlueprint,
  getPetPrimarySkillValue,
  getPetSkillTierLabel,
  MAX_COMPANION_PETS,
  PET_ADOPTION_RAW_FOOD_COST,
  PET_SPECIES_SPECS,
  planMayorAndCivicLandmarks,
  type CivicLandmarkId,
  type CivicMaterialCost,
  type ColonyPetBonuses,
  type CompanionPet,
  type EngagedCoupleSnapshot,
  type MayorPetsCivState,
  type PetSpeciesId,
} from '../game/systems/mayorPetsAndCivDrive';
import {
  assignHorseMount,
  attemptTameHorseFromResources,
  countTamedHorses,
  dismountHorse,
  HORSE_MIN_RIDEABLE_HEALTH,
  HORSE_TAME_RAW_FOOD_COST,
  MAX_HORSE_HERD_CAP,
  MOUNTED_CARAVAN_SPEED_MULTIPLIER,
  MOUNTED_MAP_SPEED_MULTIPLIER,
  type HorseCoat,
  type HorseRecord,
} from '../game/systems/frontierTransport';
import {
  buyOffSchemer,
  COMPANION_LONGING_STRESS_DAY,
  createInitialNorlandCourtCombatState,
  evaluateStewardMandate,
  exposeSchemerPlot,
  issueStewardMandate,
  renewStewardMandate,
  SCHEMER_BRIBE_SILVER_COST,
  SCHEMER_MAX_LOYALTY,
  SCHEMER_MIN_AMBITION,
  STEWARD_EFFICIENCY_BONUS,
  STEWARD_MANDATE_DURATION_DAYS,
  STEWARD_MAX_BUILDINGS,
  transcribeKnowledgeBook,
  type CoupBribeTarget,
  type KnowledgeBook,
  type KnowledgeBookSource,
  type NoblePsycheState,
  type NorlandCourtCombatState,
  type StewardMandate,
} from '../game/systems/norlandCourtCombat';
import {
  BIOTECH_MECH_SPECS,
  createInitialArchitecturalEvolutionState,
  MAX_COLONY_HELPER_MECHS,
  startMechGestation,
  type ActiveHelperMech,
  type ArchitecturalEvolutionState,
  type BiotechHelperMech,
  type MechGestationJob,
} from '../game/systems/architecturalEvolution';
import {
  ANIMAL_SPECIES_CATALOG,
  ANIMAL_SPECIES_IDS,
  ANIMAL_TRAINING_CATALOG,
  ANIMAL_TRAINING_SKILLS,
  BONDED_ANIMAL_MOOD_BONUS,
  BONDED_PET_GRIEF_MOOD_PENALTY,
  CLIMATE_HAZARD_CATALOG,
  CROP_BLIGHT_DAILY_SPREAD_PCT,
  CROP_CATALOG,
  DEFAULT_OUTDOOR_TEMP_C,
  MAX_COLONY_ANIMALS,
  SOIL_TIER_CATALOG,
  WILDNESS_DAILY_DECAY_SCALE,
  computeCropEffectiveFertility,
  computeEffectiveOutdoorEnvironment,
  createAgriTamingCaravanState,
  deserializeAgriTamingFromSave,
  getAgriTamingCaravanDigest,
  quarantineCropBlight,
  sanitizePlainEnglishLabel,
  serializeAgriTamingForSave,
  tameWildAnimal,
  trainColonyAnimal,
  type AgriTamingCaravanState,
  type AnimalSpeciesId,
  type AnimalTrainingSkill,
  type CropId,
  type CropPlot,
  type SoilTierId,
} from '../game/systems/rimworldAgriTamingCaravans';
import {
  IDEOLOGY_MEME_CATALOG,
  IDEOLOGY_MEME_IDS,
  MAX_ACTIVE_MEMES,
  MORAL_CONVERSION_COOLDOWN_DAYS,
  PRECEPT_CATALOG,
  PRECEPT_IDS,
  RELIC_CLUES_REQUIRED,
  RELIC_STATUS_LABELS,
  RITUAL_CATALOG,
  RITUAL_COOLDOWN_DAYS,
  RITUAL_IDS,
  ROOM_IMPRESSIVENESS_LABELS,
  SACRED_RELIC_CATALOG,
  SACRED_RELIC_IDS,
  calculateRitualQuality,
  createIdeologyPreceptsState,
  deserializeIdeologyPreceptsFromSave,
  enshrineSacredRelic,
  getEnshrinedRelicBonuses,
  getMoralConversionCooldownRemainingDays,
  getRitualCooldownRemainingDays,
  performIdeologyRitual,
  performMoralConversion,
  recoverSacredRelic,
  sanitizePlainEnglishLabel as sanitizeWave66IdeoLabel,
  serializeIdeologyPreceptsForSave,
  type IdeologyMemeId,
  type IdeologyRitualId,
  type PreceptId,
  type RelicStatus,
  type RimworldIdeologyPreceptsState,
  type RitualOutcomeTier,
  type RoomImpressivenessTier,
  type SacredRelicId,
} from '../game/systems/rimworldIdeologyPrecepts';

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

export interface ColonyBionicsRuntimeState {
  version: 1;
  colonists: Record<string, ColonistBionicsRecord>;
  implantStock: ImplantStock;
  surgeryCount: number;
}

export interface FrontierTransportUiSlice {
  horses?: HorseRecord[];
}

type StateWithOptionalDepth = GameState & {
  civicSystems14?: CivicSystems14State;
  signatureStories16?: SignatureStories16State;
  everydayBonds16?: EverydayBonds16State;
  civicPolitics16?: CivicPolitics16State;
  societyLegacy16?: SocietyLegacy16State;
  ideoligionFaith?: IdeoligionFaithState;
  domesticEconomy?: DomesticEconomyState;
  colonyBionics?: ColonyBionicsRuntimeState;
  deepTechUnlocked?: DeepTechId[];
  governmentCivilWar?: GovernmentCivilWarState;
  mayorPetsCiv?: MayorPetsCivState;
  frontierTransport?: FrontierTransportUiSlice;
  norlandCourt?: NorlandCourtCombatState;
  architecturalEvolution?: ArchitecturalEvolutionState;
  wave43DynastyInnov?: unknown;
  grandWorldAtlas?: {
    norlandCourt?: NorlandCourtCombatState;
  };
  livingExpansion?: {
    governmentCivilWar?: GovernmentCivilWarState;
    mayorPetsCiv?: MayorPetsCivState;
    frontierTransport?: FrontierTransportUiSlice;
    norlandCourt?: NorlandCourtCombatState;
    architecturalEvolution?: ArchitecturalEvolutionState;
    dynastyInnov?: unknown;
  };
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

// ============================================================================
// WAVE 30–32 CIVILIZATION DEPTH UI:
// A. Faith, AI Ideoligion & Matriarch 5–8 Day Prophecies
// B. 14 Living Professions & Norland Wage / Domestic Market / Market Cap
// C. Medical Bed Rest & 3-Tier Prosthetics / Bionics / Neural AI Clinic
// ============================================================================

export const MATRIARCH_DONATION_SILVER = 20;

export const FEATURED_IDEOLIGION_RITUALS: readonly IdeoligionRitualId[] = [
  'dawn_sermon',
  'data_communion',
  'harvest_blessing',
] as const;

const CREED_TIER_LABELS: Record<CreedSpectrumTier, string> = {
  traditional: 'Traditional Faith',
  naturalist: 'Naturalist Creed',
  martial: 'Martial Order',
  transhumanist: 'Transhumanist Creed',
  singularity_cult: 'AI Machine Cult',
};

const MEME_LABELS: Record<IdeoligionMeme, string> = {
  collectivist: 'Collectivist',
  rancher: 'Rancher',
  transhumanist: 'Transhumanist',
  machine_worship: 'Machine Worship',
  nature_primacy: 'Nature Primacy',
  vanguard: 'Vanguard',
  charity: 'Charity',
  scholarly: 'Scholarly',
};

const CAPTIVE_POLICY_LABELS: Record<CaptivePolicy, string> = {
  merciful: 'Merciful Care',
  honorable_detention: 'Honorable Detention',
  strict_interrogation: 'Strict Interrogation',
  reeducate: 'Creed Re-Education',
};

const SPECIALIST_SHORT_LABELS: Record<SpecialistRoleId, string> = {
  moral_guide: 'Moral Guide',
  production_specialist: 'Production',
  shooting_specialist: 'Shooting',
  research_specialist: 'Research',
};

const SPECIALIST_SKILL_LABELS: Record<SpecialistSkillKey, string> = {
  social: 'Social',
  crafting: 'Crafting',
  shooting: 'Shooting',
  intellectual: 'Intellectual',
};

const DOMESTIC_GOOD_LABELS: Record<DomesticGood, string> = {
  meal: 'Meals',
  ale: 'Ale',
  cloth: 'Cloth',
  medicine: 'Medicine',
};

const MARKET_COMMODITY_LABELS: Record<MarketCommodity, string> = {
  steel: 'Steel',
  wood: 'Wood',
  stone: 'Stone',
  ale: 'Ale',
  meal: 'Meals',
  cloth: 'Cloth',
  sculpture: 'Sculptures',
  chemfuel: 'Chemfuel',
};

const IMPLANT_TIER_LABELS: Record<'wooden' | 'steel' | 'bionic' | 'neural', string> = {
  wooden: 'Tier 1 · Wooden',
  steel: 'Tier 2 · Steel',
  bionic: 'Tier 3 · Bionic',
  neural: 'Tier 3 · Neural AI',
};

const DISASTER_PREP_ADVICE: Record<DisasterKind, string> = {
  frontier_pox: 'Stockpile Medicine and keep Infirmary beds ready before impact.',
  crop_blight: 'Store surplus Meals and harvest ripe fields early.',
  fleshwolf_pack: 'Reinforce perimeter walls and post armed Guards.',
  drifter_migrant_wave: 'Prepare extra Meals, beds, and perimeter Guards.',
};

const DISASTER_SEVERITY_LABELS: Record<'contained' | 'moderate' | 'severe' | 'catastrophic', string> = {
  contained: 'Contained',
  moderate: 'Moderate',
  severe: 'Severe',
  catastrophic: 'Catastrophic',
};

const AFFORDABILITY_TIER_LABELS: Record<'starvation' | 'tight' | 'balanced' | 'generous', string> = {
  starvation: 'Priced Out Risk',
  tight: 'Tight Budget',
  balanced: 'Balanced',
  generous: 'Generous',
};

const CAPTIVE_REVOLT_EVENT_LABELS: Record<CaptiveRevoltEventKind, string> = {
  none: 'Orderly Shift',
  work_slowdown: 'Slowdown Risk',
  escape_attempt: 'Escape Risk',
  armed_rebellion: 'Revolt Risk',
};

const DEPTH_SKILL_LABELS: Record<SkillKey, string> = {
  shooting: 'Shooting',
  melee: 'Melee',
  construction: 'Construction',
  mining: 'Mining',
  growing: 'Growing',
  cooking: 'Cooking',
  medical: 'Medical',
  intellectual: 'Intellectual',
};

const RESOURCE_DISPLAY_LABELS: Record<keyof ImplantCraftCost, string> = {
  wood: 'Wood',
  steel: 'Steel',
  component: 'Components',
  silver: 'Silver',
};

export interface CreedChoiceUiItem {
  id: CreedPresetId;
  name: string;
  tierLabel: string;
  summary: string;
  deityOrIdeal: string;
  memeLabels: string[];
  isSingularityCult: boolean;
  active: boolean;
  canSelect: boolean;
  disabledReason: string | null;
}

export interface SpecialistRoleUiItem {
  roleId: SpecialistRoleId;
  shortLabel: string;
  defaultTitle: string;
  creedTitle: string;
  requiredSkillLabel: string;
  minSkillLevel: number;
  holderPawnId: string | null;
  holderName: string | null;
  bestCandidatePawnId: string | null;
  bestCandidateName: string | null;
  bestCandidateSkill: number;
  canAssign: boolean;
  canRevoke: boolean;
  disabledReason: string | null;
}

export interface IdeoligionRitualUiItem {
  id: IdeoligionRitualId;
  name: string;
  description: string;
  cooldownDays: number;
  cooldownRemainingDays: number;
  favored: boolean;
  canHold: boolean;
  disabledReason: string | null;
}

export interface ActiveProphecyUiBanner {
  id: string;
  kind: DisasterKind;
  title: string;
  warningIssuedDay: number;
  impactDay: number;
  daysUntilImpact: number;
  leadDays: number;
  blindStrike: boolean;
  readinessScore: number;
  severityLabel: string;
  advice: string;
}

export interface LivingProfessionUiItem {
  colonistId: string;
  colonistName: string;
  profession: ProfessionId;
  title: string;
  shortBadge: string;
  primarySkillLabel: string;
  primarySkillLevel: number;
  fitScore: number;
  dailyWageSilver: number;
  reason: string;
}

export interface DomesticGoodPriceUiItem {
  good: DomesticGood;
  label: string;
  price: number;
  externalBasePrice: number;
  ratioPct: number;
  stockCount: number;
  speculationRisk: boolean;
  pricedOutRisk: boolean;
  canDecrease: boolean;
  canIncrease: boolean;
  disabledReason: string | null;
}

export interface CommodityMarketCapUiItem {
  commodity: MarketCommodity;
  label: string;
  saturationPct: number;
  capFillPct: number;
  exportMultiplierPct: number;
  capUnits: number;
  oversupplied: boolean;
}

export interface ClinicPatientUiItem {
  pawnId: string;
  name: string;
  hpPct: number;
  onBedRest: boolean;
  bedRestDaysRemaining: number;
  bedRestReason: string;
  missingLimbLabels: string[];
  installedImplantLabels: string[];
  movePct: number;
  workPct: number;
  aimPct: number;
  researchPct: number;
  hasMissingLimb: boolean;
  hasProsthetic: boolean;
  hasBionic: boolean;
  summary: string;
}

export interface ImplantClinicOptionUiItem {
  id: CraftableImplantId;
  name: string;
  shortLabel: string;
  tierClass: 'wooden' | 'steel' | 'bionic' | 'neural';
  tierLabel: string;
  efficiencyPct: number;
  researchBonusPct: number;
  compatibleSlotLabels: string[];
  requiredTechName: string;
  techUnlocked: boolean;
  costLabel: string;
  stockCount: number;
  canCraft: boolean;
  craftDisabledReason: string | null;
  canInstallOnDefaultPatient: boolean;
  surgerySuccessChancePct: number;
  installDisabledReason: string | null;
}

export interface CivilizationDepthUiViewModel {
  day: number;
  campaignEnded: boolean;
  faith: {
    colonyCreedId: CreedPresetId;
    colonyCreedName: string;
    colonyCreedTierLabel: string;
    deityOrIdeal: string;
    summary: string;
    altarLabel: string;
    templeLabel: string;
    memeLabels: string[];
    captivePolicyLabel: string;
    hasAltar: boolean;
    hasTemple: boolean;
    adherentCount: number;
    totalRitualsHeld: number;
    modifiers: {
      researchPct: number;
      workPct: number;
      combatPct: number;
      bionicMoodBonus: number;
      auraMoodBonus: number;
    };
    creeds: CreedChoiceUiItem[];
    specialists: SpecialistRoleUiItem[];
    rituals: IdeoligionRitualUiItem[];
    activeRitualBuff: {
      ritualName: string;
      quality: string;
      moodDelta: number;
      bionicMoodDelta: number;
      researchBonusPct: number;
      workBonusPct: number;
      expiresDay: number;
    } | null;
    matriarch: {
      standing: number;
      standingPct: number;
      prophecyThreshold: number;
      prophecyQualified: boolean;
      statusLabel: string;
      donateAmountSilver: number;
      silverAvailable: number;
      canDonate: boolean;
      donateDisabledReason: string | null;
      canConsultProphecy: boolean;
      consultDisabledReason: string | null;
      activeProphecy: ActiveProphecyUiBanner | null;
      totalSilverDonated: number;
    };
  };
  jobsAndMarket: {
    livingAdultsCount: number;
    assignedAdultsCount: number;
    unassignedAdultsCount: number;
    coveragePct: number;
    distinctProfessionsCount: number;
    professions: LivingProfessionUiItem[];
    ineligibleColonists: Array<{ colonistId: string; colonistName: string; statusLabel: string }>;
    dailyWageSilver: number;
    minDailyWage: number;
    maxDailyWage: number;
    canDecreaseWage: boolean;
    canIncreaseWage: boolean;
    affordabilityTier: 'starvation' | 'tight' | 'balanced' | 'generous';
    affordabilityLabel: string;
    pricedOutRisk: boolean;
    wageWarning: string | null;
    treasurySilver: number;
    domesticGoods: DomesticGoodPriceUiItem[];
    speculationWarning: string | null;
    externalSpeculationPressure: number;
    underpricedGoodLabels: string[];
    commodityCaps: CommodityMarketCapUiItem[];
    captiveLabor: {
      captivesCount: number;
      activeGuardsCount: number;
      requiredGuardsCount: number;
      guardDeficitCount: number;
      guardRatioPct: number;
      underGuarded: boolean;
      shiftWindowLabel: string;
      extraOutputPct: number;
      revoltRiskPct: number;
      eventLabel: string;
      summary: string;
    };
  };
  clinic: {
    techEra: TechEra;
    techEraLabel: string;
    hospitalBedCount: number;
    normalBedCount: number;
    hasVitalsMonitor: boolean;
    bestDoctorName: string | null;
    bestDoctorSkill: number;
    medicineStock: number;
    woodStock: number;
    steelStock: number;
    componentStock: number;
    silverStock: number;
    totalImplantStock: number;
    bedRestCount: number;
    missingLimbCount: number;
    bionicColonistCount: number;
    defaultPatientPawnId: string | null;
    patients: ClinicPatientUiItem[];
    implants: ImplantClinicOptionUiItem[];
  };
}

function sanitizeDepthUiText(raw: string | undefined | null, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  let cleaned = raw
    .replace(/\[histfig\]/gi, '')
    .replace(/\s*\(\s*(?:alive|dead)\s*\)/gi, '')
    .replace(/\b(?:pawn|raider|col|animal|cap|fac|proph|blind|w\d+_col)[_-][a-z0-9_-]+\b/gi, '')
    .replace(/\b(wood_prosthetics|steel_prosthetics|bionic_surgery|neural_ai_chips|primitive_smithing|sacred_doctrines|medicine_craft|precision_turrets)\b/gi, (m) => {
      const node = DEEP_TECH_BY_ID[m.toLowerCase() as DeepTechId];
      return node ? node.name : m.replace(/_/g, ' ');
    })
    .replace(/\b(peg_leg|wooden_hand|steel_prosthetic_leg|steel_prosthetic_arm|bionic_leg|bionic_arm|bionic_eye|neural_ai_chip)\b/gi, (m) => {
      const entry = IMPLANT_CATALOG[m.toLowerCase() as ImplantTier];
      return entry ? entry.name : m.replace(/_/g, ' ');
    })
    .replace(/\b(left_leg|right_leg|left_arm|right_arm)\b/gi, (m) => {
      return LIMB_SLOT_LABELS[m.toLowerCase() as LimbSlot] ?? m.replace(/_/g, ' ');
    })
    .replace(/\b(work_slowdown|escape_attempt|armed_rebellion)\b/gi, (m) => {
      return CAPTIVE_REVOLT_EVENT_LABELS[m.toLowerCase() as CaptiveRevoltEventKind] ?? m.replace(/_/g, ' ');
    })
    .replace(/\b(church_of_dawn|wilderness_pact|iron_vanguard|church_of_singularity|archon_logic_creed)\b/gi, (m) => {
      const creed = CREED_PRESETS[m.toLowerCase() as CreedPresetId];
      return creed ? creed.name : m.replace(/_/g, ' ');
    })
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned;
}

function getLivingColonyPawns(state: GameState): Pawn[] {
  const pawns = Array.isArray(state?.pawns) ? state.pawns : [];
  return pawns
    .filter((p): p is Pawn => Boolean(p) && p.faction === 'colony' && !p.dead)
    .sort((a, b) => a.id.localeCompare(b.id));
}

function computePawnSpecialistSkills(pawn: Pawn): Record<SpecialistSkillKey, number> {
  const s = pawn.skills ?? {
    shooting: 0,
    melee: 0,
    construction: 0,
    mining: 0,
    growing: 0,
    cooking: 0,
    medical: 0,
    intellectual: 0,
  };
  const socialFromOrigin = typeof pawn.origin?.socialSkill === 'number' ? pawn.origin.socialSkill : 0;
  const social = Math.max(socialFromOrigin, s.intellectual ?? 0, s.cooking ?? 0);
  const crafting = Math.max(s.construction ?? 0, s.cooking ?? 0, s.mining ?? 0);
  return {
    social,
    crafting,
    shooting: s.shooting ?? 0,
    intellectual: s.intellectual ?? 0,
  };
}

function resolveUnlockedDeepTechs(state: StateWithOptionalDepth): Set<DeepTechId> {
  const set = normalizeUnlockedTechs(state.research?.unlocked as Record<string, boolean | undefined> | undefined);
  if (Array.isArray(state.deepTechUnlocked)) {
    for (const id of normalizeUnlockedTechs(state.deepTechUnlocked)) {
      set.add(id);
    }
  }
  const base = state.research?.unlocked;
  if (base) {
    if (base.herbalism || base.medicine_craft || base.metallurgy) {
      set.add('primitive_smithing');
      set.add('wood_prosthetics');
    }
    if ((base.medicine_craft && base.electricity) || (base.medicine_craft && base.metallurgy)) {
      set.add('steel_prosthetics');
    }
    if ((base.precision_turrets && base.medicine_craft && base.electricity) || base.starship) {
      set.add('fabrication');
      set.add('bionic_surgery');
    }
    if (base.starship) {
      set.add('neural_ai_chips');
    }
  }
  return set;
}

interface DepthStructureScan {
  hospitalBedCount: number;
  normalBedCount: number;
  hasMultiAnalyzer: boolean;
  hasFabricationBench: boolean;
  hasAltar: boolean;
  hasTemple: boolean;
  wallStrength: number;
  constructionBacklog: number;
  hasWaterAccess: boolean;
  hasForgeOrSmelter: boolean;
  hasMarketVenue: boolean;
}

function scanCivilizationDepthStructures(state: StateWithOptionalDepth): DepthStructureScan {
  let hospitalBedCount = 0;
  let normalBedCount = 0;
  let hasMultiAnalyzer = false;
  let hasFabricationBench = false;
  let hasAltar = false;
  let hasTemple = false;
  let wallScore = 0;
  let constructionBacklog = 0;
  let hasWaterAccess = false;
  let hasForgeOrSmelter = false;
  let hasMarketVenue = false;
  let hasTable = false;

  const tiles = Array.isArray(state?.tiles) ? state.tiles : [];
  for (const row of tiles) {
    if (!Array.isArray(row)) continue;
    for (const tile of row) {
      if (!tile) continue;
      if (tile.terrain === 'water') hasWaterAccess = true;
      if (tile.blueprint) constructionBacklog += 1;
      const st = tile.structure?.type;
      if (!st) continue;
      if (st === 'med_bed') hospitalBedCount += 1;
      else if (st === 'bed') normalBedCount += 1;
      else if (st === 'multi_analyzer') hasMultiAnalyzer = true;
      else if (st === 'fabrication_bench') {
        hasFabricationBench = true;
        hasForgeOrSmelter = true;
      } else if (st === 'forge' || st === 'electric_smelter' || st === 'machining_table') {
        hasForgeOrSmelter = true;
      } else if (st === 'wood_wall') wallScore += 2;
      else if (st === 'stone_wall') wallScore += 4;
      else if (st === 'sandbag') wallScore += 2;
      else if (st === 'turret' || st === 'mortar') wallScore += 10;
      else if (st === 'art_bench') {
        hasAltar = true;
        hasTemple = true;
      } else if (st === 'grave' || st === 'campfire') {
        hasAltar = true;
      } else if (st === 'table') {
        hasTable = true;
        hasAltar = true;
      } else if (st === 'tavern_bar' || st === 'hearth_cafe' || st === 'game_hall') {
        hasMarketVenue = true;
        hasAltar = true;
      }
    }
  }
  if (hasMarketVenue && hasTable) hasTemple = true;

  return {
    hospitalBedCount,
    normalBedCount,
    hasMultiAnalyzer,
    hasFabricationBench,
    hasAltar,
    hasTemple,
    wallStrength: Math.min(100, wallScore),
    constructionBacklog,
    hasWaterAccess,
    hasForgeOrSmelter,
    hasMarketVenue,
  };
}

function readReadOnlyFaithSnapshot(
  state: StateWithOptionalDepth,
  livingPawns: Pawn[],
  safeDay: number
): IdeoligionFaithState {
  const existing = state.ideoligionFaith;
  if (existing && existing.version === 1 && CREED_PRESETS[existing.colonyCreed]) {
    const colonistsCopy: Record<string, IdeoligionFaithState['colonists'][string]> = {};
    for (const [id, cf] of Object.entries(existing.colonists ?? {})) {
      if (cf) colonistsCopy[id] = { ...cf };
    }
    for (const p of livingPawns) {
      if (!colonistsCopy[p.id]) {
        colonistsCopy[p.id] = createColonistFaithState(existing.colonyCreed, {
          certainty: 76,
          worshipNeed: 74,
          lastWorshipDay: safeDay,
        });
      }
    }
    return {
      ...existing,
      colonists: colonistsCopy,
      ritualCooldownUntilDay: { ...(existing.ritualCooldownUntilDay ?? {}) },
      activeRitualBuff: existing.activeRitualBuff ? { ...existing.activeRitualBuff } : null,
      matriarch: {
        ...existing.matriarch,
        activeProphecy: existing.matriarch?.activeProphecy
          ? { ...existing.matriarch.activeProphecy }
          : null,
      },
    };
  }

  return createIdeoligionFaithState('church_of_dawn', {
    foundedDay: 1,
    colonistIds: livingPawns.map((p) => p.id),
  });
}

function ensureMutableFaithState(state: StateWithOptionalDepth): IdeoligionFaithState {
  const safeDay = Math.max(1, Math.floor(state.day || 1));
  const living = getLivingColonyPawns(state);
  if (!state.ideoligionFaith || state.ideoligionFaith.version !== 1 || !CREED_PRESETS[state.ideoligionFaith.colonyCreed]) {
    state.ideoligionFaith = createIdeoligionFaithState('church_of_dawn', {
      foundedDay: safeDay,
      colonistIds: living.map((p) => p.id),
    });
  }
  for (const p of living) {
    if (!state.ideoligionFaith.colonists[p.id]) {
      state.ideoligionFaith.colonists[p.id] = createColonistFaithState(state.ideoligionFaith.colonyCreed, {
        certainty: 76,
        worshipNeed: 74,
        lastWorshipDay: safeDay,
      });
    }
  }
  return state.ideoligionFaith;
}

function readReadOnlyDomesticEconomy(
  state: StateWithOptionalDepth,
  silverAvailable: number
): DomesticEconomyState {
  const existing = state.domesticEconomy;
  if (existing && existing.version === 1) {
    return {
      ...existing,
      marketPrices: { ...existing.marketPrices },
      wallets: { ...existing.wallets },
      marketCapSaturation: { ...existing.marketCapSaturation },
      treasurySilver: silverAvailable,
      dailyLedger: {
        ...existing.dailyLedger,
        goodsBoughtByType: { ...existing.dailyLedger.goodsBoughtByType },
      },
    };
  }
  return createInitialDomesticEconomyState(silverAvailable, 10);
}

function ensureMutableDomesticEconomy(state: StateWithOptionalDepth): DomesticEconomyState {
  const silverAvailable =
    state.resources && Number.isFinite(state.resources.silver)
      ? Math.max(0, Math.floor(state.resources.silver))
      : 0;
  if (!state.domesticEconomy || state.domesticEconomy.version !== 1) {
    state.domesticEconomy = createInitialDomesticEconomyState(silverAvailable, 10);
    state.domesticEconomy.day = Math.max(1, Math.floor(state.day || 1));
  } else {
    state.domesticEconomy.treasurySilver = silverAvailable;
  }
  return state.domesticEconomy;
}

function derivePawnBionicsRecordReadOnly(
  state: StateWithOptionalDepth,
  pawn: Pawn
): ColonistBionicsRecord {
  const stored = state.colonyBionics?.colonists?.[pawn.id];
  if (stored) {
    return {
      implants: normalizePawnImplants(stored.implants),
      recovery: {
        bedRestDaysRemaining: Number.isFinite(stored.recovery?.bedRestDaysRemaining)
          ? Math.max(0, stored.recovery.bedRestDaysRemaining)
          : 0,
        bedRestReason: stored.recovery?.bedRestReason ?? '',
        lastTendedDay: stored.recovery?.lastTendedDay ?? -1,
        surgeryRecoveryDays: stored.recovery?.surgeryRecoveryDays ?? 0,
      },
    };
  }

  const implants: PawnImplants = createNaturalImplants();
  if (pawn.hasBionic) {
    implants.right_arm = 'bionic_arm';
  }
  const recovery: MedicalRecoveryState = createInitialMedicalRecoveryState();
  const safeGameTime = Number.isFinite(state.gameTime) ? state.gameTime : 0;
  if (typeof pawn.medicalRecoveryUntil === 'number' && pawn.medicalRecoveryUntil > safeGameTime) {
    const remainingDays = Math.max(0.25, Math.min(4.5, (pawn.medicalRecoveryUntil - safeGameTime) / 144));
    recovery.bedRestDaysRemaining = Math.round(remainingDays * 100) / 100;
    recovery.bedRestReason = 'Active medical recovery';
  } else if (pawn.downed) {
    recovery.bedRestDaysRemaining = 1.5;
    recovery.bedRestReason = 'Downed combat trauma';
  }
  return { implants, recovery };
}

function ensureMutableBionicsState(state: StateWithOptionalDepth): ColonyBionicsRuntimeState {
  if (!state.colonyBionics || state.colonyBionics.version !== 1) {
    state.colonyBionics = {
      version: 1,
      colonists: {},
      implantStock: {},
      surgeryCount: 0,
    };
  }
  const living = getLivingColonyPawns(state);
  for (const pawn of living) {
    if (!state.colonyBionics.colonists[pawn.id]) {
      state.colonyBionics.colonists[pawn.id] = derivePawnBionicsRecordReadOnly(state, pawn);
    }
  }
  return state.colonyBionics;
}

function formatImplantCostLabel(cost: Readonly<ImplantCraftCost>): string {
  const parts: string[] = [];
  const order: Array<keyof ImplantCraftCost> = ['wood', 'steel', 'component', 'silver'];
  for (const key of order) {
    const qty = cost[key] ?? 0;
    if (qty > 0) {
      parts.push(`${qty} ${RESOURCE_DISPLAY_LABELS[key]}`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : 'No materials';
}

function findMissingResourceForCost(
  resources: { wood: number; steel: number; component: number; silver: number },
  cost: Readonly<ImplantCraftCost>
): string | null {
  const order: Array<keyof ImplantCraftCost> = ['wood', 'steel', 'component', 'silver'];
  for (const key of order) {
    const needed = cost[key] ?? 0;
    if (needed <= 0) continue;
    const have = resources[key];
    if (have < needed) {
      return `Need ${needed} ${RESOURCE_DISPLAY_LABELS[key]} (have ${have}).`;
    }
  }
  return null;
}

function hasCompatibleSurgeryTarget(implants: PawnImplants, implantId: CraftableImplantId): boolean {
  const entry = IMPLANT_CATALOG[implantId];
  for (const slot of entry.compatibleSlots) {
    const existing = implants[slot];
    if (existing === 'missing') return true;
    if (IMPLANT_CATALOG[existing].efficiency < entry.efficiency) return true;
  }
  return false;
}

/**
 * Pure zero-mutation eligibility evaluator for installing a stocked implant on a specific colonist.
 */
export function evaluateImplantInstallEligibility(
  state: GameState,
  pawnId: string | null,
  implantId: CraftableImplantId
): {
  canInstall: boolean;
  successChancePct: number;
  disabledReason: string | null;
} {
  const s = (state ?? {}) as StateWithOptionalDepth;
  const campaignEnded = Boolean(s.gameOver || s.victory);
  const living = getLivingColonyPawns(s);
  const scan = scanCivilizationDepthStructures(s);
  const unlocked = resolveUnlockedDeepTechs(s);
  const hasVitalsMonitor = scan.hasMultiAnalyzer || (scan.hospitalBedCount > 0 && unlocked.has('steel_prosthetics'));
  const bestDoc = living.reduce(
    (best, p) => ((p.skills?.medical ?? 0) > best ? p.skills?.medical ?? 0 : best),
    0
  );
  const successChancePct = Math.round(
    computeImplantSurgerySuccessChance(implantId, {
      doctorSkill: bestDoc,
      inHospitalBed: scan.hospitalBedCount > 0,
      hasVitalsMonitor,
    }) * 100
  );

  if (campaignEnded) {
    return { canInstall: false, successChancePct, disabledReason: 'Campaign has ended.' };
  }
  const patient = pawnId ? living.find((p) => p.id === pawnId) ?? null : living[0] ?? null;
  if (!patient) {
    return { canInstall: false, successChancePct, disabledReason: 'No living colonist available for surgery.' };
  }
  const entry = IMPLANT_CATALOG[implantId];
  const stockCount = Math.max(0, Math.floor(s.colonyBionics?.implantStock?.[implantId] ?? 0));
  if (stockCount < 1) {
    return { canInstall: false, successChancePct, disabledReason: `Craft 1 ${entry.shortLabel} first.` };
  }
  const medStock =
    s.resources && Number.isFinite(s.resources.medicine) ? Math.max(0, Math.floor(s.resources.medicine)) : 0;
  if (medStock < 1) {
    return { canInstall: false, successChancePct, disabledReason: 'Need 1 Medicine for surgery.' };
  }
  const rec = derivePawnBionicsRecordReadOnly(s, patient);
  if (!hasCompatibleSurgeryTarget(rec.implants, implantId)) {
    return {
      canInstall: false,
      successChancePct,
      disabledReason: `${sanitizeDepthUiText(patient.name, 'Colonist')} already has an equal or better limb.`,
    };
  }
  return { canInstall: true, successChancePct, disabledReason: null };
}

/**
 * Pure zero-mutation view-model builder for Wave 30–32 Civilization Depth UI:
 * A. Faith, AI Ideoligion & Matriarch 5–8 Day Prophecies
 * B. 14 Living Professions & Norland Domestic Market / Commodity Caps / Captive Labor
 * C. Medical Bed Rest & 3-Tier Prosthetics / Bionics / Neural AI Clinic
 *
 * Strictly safe on fresh, populated, and sparse legacy saves with zero GameState mutation.
 */
export function buildCivilizationDepthUiViewModel(state: GameState): CivilizationDepthUiViewModel {
  const s = (state ?? {}) as StateWithOptionalDepth;
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const campaignEnded = Boolean(s.gameOver || s.victory);

  const silverStock =
    s.resources && Number.isFinite(s.resources.silver) ? Math.max(0, Math.floor(s.resources.silver)) : 0;
  const woodStock =
    s.resources && Number.isFinite(s.resources.wood) ? Math.max(0, Math.floor(s.resources.wood)) : 0;
  const steelStock =
    s.resources && Number.isFinite(s.resources.steel) ? Math.max(0, Math.floor(s.resources.steel)) : 0;
  const componentStock =
    s.resources && Number.isFinite(s.resources.component)
      ? Math.max(0, Math.floor(s.resources.component ?? 0))
      : 0;
  const medicineStock =
    s.resources && Number.isFinite(s.resources.medicine) ? Math.max(0, Math.floor(s.resources.medicine)) : 0;
  const mealStock =
    s.resources && Number.isFinite(s.resources.meal) ? Math.max(0, Math.floor(s.resources.meal)) : 0;
  const rawFoodStock =
    s.resources && Number.isFinite(s.resources.raw_food) ? Math.max(0, Math.floor(s.resources.raw_food)) : 0;

  const livingPawns = getLivingColonyPawns(s);
  const scan = scanCivilizationDepthStructures(s);
  const unlockedTechs = resolveUnlockedDeepTechs(s);
  if (scan.hasFabricationBench && scan.hasMultiAnalyzer && unlockedTechs.has('bionic_surgery')) {
    unlockedTechs.add('neural_ai_chips');
  }

  // Captive summary (pure read)
  const hasValidGridAndPawns =
    Array.isArray(s.tiles) && s.tiles.length > 0 && Array.isArray(s.pawns) && s.resources != null;
  const captiveSummary = hasValidGridAndPawns
    ? getCaptiveRosterSummary(s)
    : { held: [], totalHeld: 0, prisonBedCount: 0, recruitedCount: 0, ransomedCount: 0, releasedCount: 0 };
  const captivesCount = captiveSummary.held.length;
  const captiveMoraleAvg =
    captivesCount > 0
      ? Math.round(
          captiveSummary.held.reduce((sum, c) => sum + (Number.isFinite(c.treatmentScore) ? c.treatmentScore : 50), 0) /
            captivesCount
        )
      : 55;

  // -------------------------------------------------------------------------
  // SECTION B: 14 Living Professions & Norland Market Economy (computed first for guard count!)
  // -------------------------------------------------------------------------
  const professionInputs: ProfessionColonistInput[] = livingPawns.map((p) => ({
    id: p.id,
    name: sanitizeDepthUiText(p.name, 'Colonist'),
    skills: p.skills ?? {},
    passions: p.passions,
    age: p.age,
    isYouth: Boolean(p.isYouth),
    dead: Boolean(p.dead),
    downed: Boolean(p.downed),
    isCaptive: false,
    trait: p.trait,
  }));

  const woundedCount = livingPawns.filter((p) => p.downed || p.hp < p.maxHp * 0.78).length;
  const avgMood =
    livingPawns.length > 0
      ? livingPawns.reduce((sum, p) => sum + (Number.isFinite(p.mood) ? p.mood : 65), 0) / livingPawns.length
      : 65;
  const ranchSummary = getLivestockRanchSummary(s);
  const professionNeeds: ColonyProfessionNeeds = {
    foodShortage: mealStock + Math.floor(rawFoodStock / 2) < Math.max(4, livingPawns.length * 2),
    constructionBacklog: scan.constructionBacklog,
    woundedCount,
    captivesCount,
    raidThreat: Math.round(s.directorState?.tension ?? 0),
    oreShortage: steelStock < 35,
    activeResearch: Boolean(s.research?.activeTech),
    moraleCrisis: avgMood < 45,
    hasWaterAccess: scan.hasWaterAccess,
    hasLivestock: ranchSummary.livestockCount > 0,
    activeMarket: scan.hasMarketVenue,
    smithingBacklog: scan.hasForgeOrSmelter,
  };

  const roster = assignColonyProfessions(professionInputs, professionNeeds);
  const econ = readReadOnlyDomesticEconomy(s, silverStock);

  const professions: LivingProfessionUiItem[] = roster.assignments.map((a) => ({
    colonistId: a.colonistId,
    colonistName: sanitizeDepthUiText(a.colonistName, 'Colonist'),
    profession: a.profession,
    title: a.title,
    shortBadge: a.title,
    primarySkillLabel: DEPTH_SKILL_LABELS[a.primarySkill] ?? 'Skill',
    primarySkillLevel: Math.round(a.primarySkillLevel),
    fitScore: Math.round(a.fitScore),
    dailyWageSilver: Math.max(1, Math.round(econ.dailyWageSilver * a.dailyWageWeight)),
    reason: sanitizeDepthUiText(a.reason, 'Assigned to colony duty'),
  }));

  const ineligibleColonists = roster.ineligible.map((e) => ({
    colonistId: e.colonistId,
    colonistName: sanitizeDepthUiText(e.colonistName, 'Colonist'),
    statusLabel:
      e.reason === 'youth'
        ? 'Youth'
        : e.reason === 'downed'
          ? 'Incapacitated'
          : e.reason === 'captive'
            ? 'Captive'
            : 'Fallen',
  }));

  const mealPrice = Math.max(1, econ.marketPrices.meal);
  const pricedOutRisk = econ.dailyWageSilver < mealPrice;
  let affordabilityTier: 'starvation' | 'tight' | 'balanced' | 'generous' = 'balanced';
  let wageWarning: string | null = null;
  if (pricedOutRisk) {
    affordabilityTier = 'starvation';
    wageWarning = `Daily wage (${econ.dailyWageSilver} Ag) is below Meal price (${mealPrice} Ag): workers risk going hungry.`;
  } else if (econ.dailyWageSilver < mealPrice + Math.ceil(econ.marketPrices.ale * 0.5)) {
    affordabilityTier = 'tight';
  } else if (econ.dailyWageSilver >= mealPrice + econ.marketPrices.ale) {
    affordabilityTier = 'generous';
  }

  const underpricedGoodLabels: string[] = [];
  const domesticGoods: DomesticGoodPriceUiItem[] = ALL_DOMESTIC_GOODS.map((good) => {
    const price = econ.marketPrices[good];
    const ext = DEFAULT_EXTERNAL_BASE_PRICES[good];
    const ratio = price / Math.max(1, ext);
    const ratioPct = Math.round(ratio * 100);
    const speculationRisk = ratio < SPECULATION_PRICE_RATIO_THRESHOLD;
    const goodPricedOut = good === 'meal' && econ.dailyWageSilver < price;
    if (speculationRisk) {
      underpricedGoodLabels.push(`${DOMESTIC_GOOD_LABELS[good]} (${price} Ag / ${ratioPct}%)`);
    }
    const stockCount =
      good === 'meal'
        ? mealStock
        : good === 'medicine'
          ? medicineStock
          : good === 'ale'
            ? Math.max(0, Math.floor((s.resources?.raw_food ?? 0) / 4))
            : Math.max(0, Math.floor((s.resources?.wood ?? 0) / 6));

    return {
      good,
      label: DOMESTIC_GOOD_LABELS[good],
      price,
      externalBasePrice: ext,
      ratioPct,
      stockCount,
      speculationRisk,
      pricedOutRisk: goodPricedOut,
      canDecrease: !campaignEnded && price > MIN_DOMESTIC_PRICE,
      canIncrease: !campaignEnded && price < MAX_DOMESTIC_PRICE,
      disabledReason: campaignEnded ? 'Campaign has ended.' : null,
    };
  });

  const externalSpeculationPressure = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        Math.max(
          econ.externalSpeculationPressure ?? 0,
          underpricedGoodLabels.length > 0 ? 30 + underpricedGoodLabels.length * 20 : 0
        )
      )
    )
  );
  const speculationWarning =
    underpricedGoodLabels.length > 0
      ? `External Speculation Risk: ${underpricedGoodLabels.join(', ')} priced below 60% of regional value — smugglers may drain stock.`
      : externalSpeculationPressure > 0
        ? `Lingering external speculation pressure (${externalSpeculationPressure}/100) from recent underpricing.`
        : null;

  const commodityCaps: CommodityMarketCapUiItem[] = ALL_MARKET_COMMODITIES.map((commodity) => {
    const sat = Math.max(0, Math.min(MAX_MARKET_SATURATION, econ.marketCapSaturation[commodity] ?? 0));
    const mult = getSaturatedExportMultiplier(econ, commodity);
    return {
      commodity,
      label: MARKET_COMMODITY_LABELS[commodity],
      saturationPct: Math.round(sat * 100),
      capFillPct: Math.min(100, Math.round((sat / MAX_MARKET_SATURATION) * 100)),
      exportMultiplierPct: Math.round(mult * 100),
      capUnits: COMMODITY_MARKET_CAP_UNITS[commodity],
      oversupplied: sat > LOW_VOLUME_GRACE_SATURATION,
    };
  });

  const captiveLaborReport = evaluateCaptiveLaborDay(
    captivesCount,
    roster.metrics.guardCount,
    captiveMoraleAvg,
    DEFAULT_CAPTIVE_LABOR_CONFIG
  );
  const captiveLabor = {
    captivesCount: captiveLaborReport.captivesCount,
    activeGuardsCount: captiveLaborReport.activeGuardsCount,
    requiredGuardsCount: captiveLaborReport.requiredGuardsCount,
    guardDeficitCount: captiveLaborReport.guardDeficitCount,
    guardRatioPct: Math.min(200, Math.round(captiveLaborReport.guardRatio * 100)),
    underGuarded: captiveLaborReport.underGuarded,
    shiftWindowLabel: '06:00–21:00 (15h Unpaid)',
    extraOutputPct: captiveLaborReport.extraOutputPct,
    revoltRiskPct: captiveLaborReport.revoltRiskPct,
    eventLabel: CAPTIVE_REVOLT_EVENT_LABELS[captiveLaborReport.eventTriggered],
    summary: sanitizeDepthUiText(captiveLaborReport.summary, 'No captives assigned to labor shifts today.'),
  };

  // -------------------------------------------------------------------------
  // SECTION A: Faith, AI Ideoligion & Matriarch 5–8 Day Prophecies
  // -------------------------------------------------------------------------
  const faith = readReadOnlyFaithSnapshot(s, livingPawns, safeDay);
  const activeCreed = CREED_PRESETS[faith.colonyCreed];
  const faithMods = getColonyIdeoligionModifiers(faith, safeDay);

  const adherentCount = livingPawns.filter(
    (p) => faith.colonists[p.id]?.creedId === faith.colonyCreed
  ).length;

  const creeds: CreedChoiceUiItem[] = CREED_PRESET_IDS.map((id) => {
    const def = CREED_PRESETS[id];
    const active = faith.colonyCreed === id;
    const canSelect = !campaignEnded && !active;
    return {
      id,
      name: def.name,
      tierLabel: CREED_TIER_LABELS[def.tier],
      summary: def.summary,
      deityOrIdeal: def.deityOrIdeal,
      memeLabels: def.memes.map((m) => MEME_LABELS[m]),
      isSingularityCult: id === 'church_of_singularity' || id === 'archon_logic_creed',
      active,
      canSelect,
      disabledReason: campaignEnded ? 'Campaign has ended.' : active ? 'Active colony creed.' : null,
    };
  });

  const specialists: SpecialistRoleUiItem[] = SPECIALIST_ROLE_IDS.map((roleId) => {
    const roleDef = SPECIALIST_ROLES[roleId];
    const creedTitle = activeCreed.roleTitles[roleId];
    let holderPawnId: string | null = null;
    let holderName: string | null = null;
    for (const p of livingPawns) {
      const cf = faith.colonists[p.id];
      if (cf?.role === roleId && cf.creedId === faith.colonyCreed) {
        holderPawnId = p.id;
        holderName = sanitizeDepthUiText(p.name, 'Colonist');
        break;
      }
    }

    let bestCandidate: { pawnId: string; name: string; skill: number } | null = null;
    for (const p of livingPawns) {
      const cf = faith.colonists[p.id];
      if (!cf || cf.creedId !== faith.colonyCreed || cf.certainty < roleDef.minCertainty) continue;
      if (cf.role && cf.role !== roleId) continue;
      const skills = computePawnSpecialistSkills(p);
      const skillVal = skills[roleDef.requiredSkill];
      if (skillVal < roleDef.minSkillLevel) continue;
      if (!bestCandidate || skillVal > bestCandidate.skill) {
        bestCandidate = {
          pawnId: p.id,
          name: sanitizeDepthUiText(p.name, 'Colonist'),
          skill: skillVal,
        };
      }
    }

    const canAssign = !campaignEnded && holderPawnId === null && bestCandidate !== null;
    const canRevoke = !campaignEnded && holderPawnId !== null;
    let disabledReason: string | null = null;
    if (campaignEnded) {
      disabledReason = 'Campaign has ended.';
    } else if (holderPawnId === null && bestCandidate === null) {
      disabledReason = `Needs an adherent with ${SPECIALIST_SKILL_LABELS[roleDef.requiredSkill]} >= ${roleDef.minSkillLevel} and certainty >= ${roleDef.minCertainty}%.`;
    }

    return {
      roleId,
      shortLabel: SPECIALIST_SHORT_LABELS[roleId],
      defaultTitle: roleDef.defaultTitle,
      creedTitle,
      requiredSkillLabel: SPECIALIST_SKILL_LABELS[roleDef.requiredSkill],
      minSkillLevel: roleDef.minSkillLevel,
      holderPawnId,
      holderName,
      bestCandidatePawnId: bestCandidate?.pawnId ?? null,
      bestCandidateName: bestCandidate?.name ?? null,
      bestCandidateSkill: bestCandidate?.skill ?? 0,
      canAssign,
      canRevoke,
      disabledReason,
    };
  });

  const rituals: IdeoligionRitualUiItem[] = FEATURED_IDEOLIGION_RITUALS.map((ritualId) => {
    const def = RITUAL_DEFINITIONS[ritualId];
    const cooldownUntil = faith.ritualCooldownUntilDay[ritualId] ?? 0;
    const cooldownRemainingDays = Math.max(0, cooldownUntil - safeDay);
    const favored = def.favoredCreeds.includes(faith.colonyCreed);
    const hasParticipants = livingPawns.length > 0;
    const canHold = !campaignEnded && cooldownRemainingDays === 0 && hasParticipants;
    let disabledReason: string | null = null;
    if (campaignEnded) disabledReason = 'Campaign has ended.';
    else if (!hasParticipants) disabledReason = 'No living colonists available to attend.';
    else if (cooldownRemainingDays > 0) {
      disabledReason = `On cooldown (${cooldownRemainingDays}d remaining).`;
    }
    return {
      id: ritualId,
      name: def.name,
      description: def.description,
      cooldownDays: def.cooldownDays,
      cooldownRemainingDays,
      favored,
      canHold,
      disabledReason,
    };
  });

  const rawBuff = faith.activeRitualBuff;
  const activeRitualBuff =
    rawBuff && safeDay <= rawBuff.expiresDay
      ? {
          ritualName: RITUAL_DEFINITIONS[rawBuff.ritualId]?.name ?? 'Sacred Ceremony',
          quality: rawBuff.quality,
          moodDelta: rawBuff.moodDelta,
          bionicMoodDelta: rawBuff.bionicMoodDelta,
          researchBonusPct: rawBuff.researchBonusPct,
          workBonusPct: rawBuff.workBonusPct,
          expiresDay: rawBuff.expiresDay,
        }
      : null;

  const standing = Math.max(-100, Math.min(100, Math.round(faith.matriarch.standing)));
  const prophecyQualified = standing > MATRIARCH_PROPHECY_MIN_STANDING;
  const statusLabel =
    standing >= 20
      ? 'Favored (> -25)'
      : prophecyQualified
        ? 'Cautious (> -25)'
        : 'Heresy (<= -25 · Blind Strikes)';

  let activeProphecyBanner: ActiveProphecyUiBanner | null = null;
  const rawProphecy = faith.matriarch.activeProphecy;
  if (rawProphecy && !rawProphecy.resolved) {
    // Pass a shallow clone to evaluateDisasterImpact so we NEVER mutate the caller's state!
    const clonedProphecy: DisasterProphecy = { ...rawProphecy };
    const impactPreview = evaluateDisasterImpact(clonedProphecy, {
      medicineStock,
      wallStrength: scan.wallStrength,
      foodReserve: mealStock + Math.floor(rawFoodStock / 2),
      guards: roster.metrics.guardCount,
    });
    const leadDays = Math.max(0, rawProphecy.impactDay - rawProphecy.warningIssuedDay);
    const daysUntilImpact = Math.max(0, rawProphecy.impactDay - safeDay);
    activeProphecyBanner = {
      id: rawProphecy.id,
      kind: rawProphecy.kind,
      title: sanitizeDepthUiText(rawProphecy.title, 'Foretold Frontier Disaster'),
      warningIssuedDay: rawProphecy.warningIssuedDay,
      impactDay: rawProphecy.impactDay,
      daysUntilImpact,
      leadDays,
      blindStrike: Boolean(rawProphecy.blindStrike || leadDays === 0),
      readinessScore: impactPreview.readinessScore,
      severityLabel: DISASTER_SEVERITY_LABELS[impactPreview.severityTier],
      advice: DISASTER_PREP_ADVICE[rawProphecy.kind],
    };
  }

  const canDonate = !campaignEnded && silverStock >= MATRIARCH_DONATION_SILVER;
  const donateDisabledReason = campaignEnded
    ? 'Campaign has ended.'
    : silverStock < MATRIARCH_DONATION_SILVER
      ? `Need ${MATRIARCH_DONATION_SILVER} Silver (have ${silverStock}).`
      : null;

  const canConsultProphecy = !campaignEnded && activeProphecyBanner === null;
  const consultDisabledReason = campaignEnded
    ? 'Campaign has ended.'
    : activeProphecyBanner !== null
      ? 'An active prophecy is already being tracked.'
      : null;

  // -------------------------------------------------------------------------
  // SECTION C: Medical Bed Rest & 3-Tier Prosthetics / Bionics Clinic
  // -------------------------------------------------------------------------
  const techEra = getColonyTechEra(unlockedTechs);
  const techEraLabel = TECH_ERA_META[techEra].label;
  const hasVitalsMonitor = scan.hasMultiAnalyzer || (scan.hospitalBedCount > 0 && unlockedTechs.has('steel_prosthetics'));

  let bestDoctorName: string | null = null;
  let bestDoctorSkill = 0;
  for (const p of livingPawns) {
    const medSkill = Math.round(p.skills?.medical ?? 0);
    if (bestDoctorName === null || medSkill > bestDoctorSkill) {
      bestDoctorName = sanitizeDepthUiText(p.name, 'Colonist');
      bestDoctorSkill = medSkill;
    }
  }

  const patients: ClinicPatientUiItem[] = livingPawns.map((p) => {
    const rec = derivePawnBionicsRecordReadOnly(s, p);
    const mods = computeLimbPerformanceModifiers(rec.implants);
    const onBedRest = isColonistRestrictedToBedRest(rec.recovery);
    const missingLimbLabels: string[] = [];
    const installedImplantLabels: string[] = [];
    for (const slot of LIMB_SLOTS) {
      const tier = rec.implants[slot];
      if (tier === 'missing') {
        missingLimbLabels.push(LIMB_SLOT_LABELS[slot]);
      } else if (tier !== 'natural') {
        installedImplantLabels.push(`${IMPLANT_CATALOG[tier].shortLabel} (${LIMB_SLOT_LABELS[slot]})`);
      }
    }
    const maxHp = Math.max(1, p.maxHp || 100);
    const hpPct = Math.max(0, Math.min(100, Math.round(((p.hp ?? maxHp) / maxHp) * 100)));
    return {
      pawnId: p.id,
      name: sanitizeDepthUiText(p.name, 'Colonist'),
      hpPct,
      onBedRest,
      bedRestDaysRemaining: Math.round(rec.recovery.bedRestDaysRemaining * 10) / 10,
      bedRestReason: sanitizeDepthUiText(rec.recovery.bedRestReason, 'Mandatory bed rest'),
      missingLimbLabels,
      installedImplantLabels,
      movePct: Math.round(mods.moveSpeedMult * 100),
      workPct: Math.round(mods.workSpeedMult * 100),
      aimPct: Math.round(mods.accuracyMult * 100),
      researchPct: Math.round(mods.researchMult * 100),
      hasMissingLimb: mods.hasMissingLimb,
      hasProsthetic: mods.hasProsthetic,
      hasBionic: mods.hasBionic,
      summary: sanitizeDepthUiText(mods.summary, 'All limbs natural (100%)'),
    };
  });

  const bedRestCount = patients.filter((p) => p.onBedRest).length;
  const missingLimbCount = patients.filter((p) => p.hasMissingLimb).length;
  const bionicColonistCount = patients.filter((p) => p.hasBionic).length;
  const defaultPatient =
    patients.find((p) => p.hasMissingLimb) ??
    patients.find((p) => p.onBedRest) ??
    patients[0] ??
    null;
  const defaultPatientPawnId = defaultPatient?.pawnId ?? null;

  const resourceBag = {
    wood: woodStock,
    steel: steelStock,
    component: componentStock,
    silver: silverStock,
  };

  let totalImplantStock = 0;
  const implants: ImplantClinicOptionUiItem[] = CRAFTABLE_IMPLANT_IDS.map((implantId) => {
    const entry = IMPLANT_CATALOG[implantId];
    const reqTechId = entry.requiredTech;
    const reqTechName = reqTechId ? DEEP_TECH_BY_ID[reqTechId].name : 'Frontier Craft';
    const techUnlocked = !reqTechId || unlockedTechs.has(reqTechId);
    const stockCount = Math.max(0, Math.floor(s.colonyBionics?.implantStock?.[implantId] ?? 0));
    totalImplantStock += stockCount;

    const missingRes = findMissingResourceForCost(resourceBag, entry.craftCost);
    const canCraft = !campaignEnded && techUnlocked && missingRes === null;
    let craftDisabledReason: string | null = null;
    if (campaignEnded) {
      craftDisabledReason = 'Campaign has ended.';
    } else if (!techUnlocked) {
      craftDisabledReason = `Requires ${reqTechName}.`;
    } else if (missingRes) {
      craftDisabledReason = missingRes;
    }

    const installEval = evaluateImplantInstallEligibility(s, defaultPatientPawnId, implantId);
    return {
      id: implantId,
      name: entry.name,
      shortLabel: entry.shortLabel,
      tierClass: entry.tierClass as 'wooden' | 'steel' | 'bionic' | 'neural',
      tierLabel: IMPLANT_TIER_LABELS[entry.tierClass as 'wooden' | 'steel' | 'bionic' | 'neural'],
      efficiencyPct: Math.round(entry.efficiency * 100),
      researchBonusPct: Math.round(entry.researchBonus * 100),
      compatibleSlotLabels: entry.compatibleSlots.map((slot) => LIMB_SLOT_LABELS[slot]),
      requiredTechName: reqTechName,
      techUnlocked,
      costLabel: formatImplantCostLabel(entry.craftCost),
      stockCount,
      canCraft,
      craftDisabledReason,
      canInstallOnDefaultPatient: installEval.canInstall,
      surgerySuccessChancePct: installEval.successChancePct,
      installDisabledReason: installEval.disabledReason,
    };
  });

  return {
    day: safeDay,
    campaignEnded,
    faith: {
      colonyCreedId: faith.colonyCreed,
      colonyCreedName: activeCreed.name,
      colonyCreedTierLabel: CREED_TIER_LABELS[activeCreed.tier],
      deityOrIdeal: activeCreed.deityOrIdeal,
      summary: activeCreed.summary,
      altarLabel: activeCreed.altarLabel,
      templeLabel: activeCreed.templeLabel,
      memeLabels: activeCreed.memes.map((m) => MEME_LABELS[m]),
      captivePolicyLabel: CAPTIVE_POLICY_LABELS[activeCreed.precepts.captivePolicy],
      hasAltar: scan.hasAltar,
      hasTemple: scan.hasTemple,
      adherentCount,
      totalRitualsHeld: faith.totalRitualsHeld,
      modifiers: {
        researchPct: Math.round(faithMods.researchMult * 100),
        workPct: Math.round(faithMods.workMult * 100),
        combatPct: Math.round(faithMods.combatMult * 100),
        bionicMoodBonus: activeCreed.precepts.bionicMoodBonus,
        auraMoodBonus: faithMods.auraMoodBonus,
      },
      creeds,
      specialists,
      rituals,
      activeRitualBuff,
      matriarch: {
        standing,
        standingPct: Math.round(((standing + 100) / 200) * 100),
        prophecyThreshold: MATRIARCH_PROPHECY_MIN_STANDING,
        prophecyQualified,
        statusLabel,
        donateAmountSilver: MATRIARCH_DONATION_SILVER,
        silverAvailable: silverStock,
        canDonate,
        donateDisabledReason,
        canConsultProphecy,
        consultDisabledReason,
        activeProphecy: activeProphecyBanner,
        totalSilverDonated: Math.max(0, Math.floor(faith.matriarch.totalSilverDonated ?? 0)),
      },
    },
    jobsAndMarket: {
      livingAdultsCount: roster.metrics.capableAdults,
      assignedAdultsCount: roster.metrics.assignedAdults,
      unassignedAdultsCount: roster.metrics.unassignedAdults,
      coveragePct: roster.metrics.coveragePct,
      distinctProfessionsCount: roster.metrics.distinctProfessions,
      professions,
      ineligibleColonists,
      dailyWageSilver: econ.dailyWageSilver,
      minDailyWage: MIN_DAILY_WAGE,
      maxDailyWage: MAX_DAILY_WAGE,
      canDecreaseWage: !campaignEnded && econ.dailyWageSilver > MIN_DAILY_WAGE,
      canIncreaseWage: !campaignEnded && econ.dailyWageSilver < MAX_DAILY_WAGE,
      affordabilityTier,
      affordabilityLabel: AFFORDABILITY_TIER_LABELS[affordabilityTier],
      pricedOutRisk,
      wageWarning,
      treasurySilver: silverStock,
      domesticGoods,
      speculationWarning,
      externalSpeculationPressure,
      underpricedGoodLabels,
      commodityCaps,
      captiveLabor,
    },
    clinic: {
      techEra,
      techEraLabel,
      hospitalBedCount: scan.hospitalBedCount,
      normalBedCount: scan.normalBedCount,
      hasVitalsMonitor,
      bestDoctorName,
      bestDoctorSkill,
      medicineStock,
      woodStock,
      steelStock,
      componentStock,
      silverStock,
      totalImplantStock,
      bedRestCount,
      missingLimbCount,
      bionicColonistCount,
      defaultPatientPawnId,
      patients,
      implants,
    },
  };
}

/**
 * Interactive 1-tap colony creed switcher (Traditional Faiths -> AI Singularity Machine Cult).
 */
export function selectColonyCreedAction(
  state: GameState,
  creedId: CreedPresetId
): {
  ok: boolean;
  previousCreed?: CreedPresetId;
  colonyCreed?: CreedPresetId;
  creedName?: string;
  matriarchStanding?: number;
  message: string;
} {
  if (state.gameOver || state.victory) {
    return { ok: false, message: 'Cannot change colony creed after the campaign ends.' };
  }
  if (!CREED_PRESETS[creedId]) {
    return { ok: false, message: 'Selected creed is not recognized.' };
  }
  const s = state as StateWithOptionalDepth;
  const faith = ensureMutableFaithState(s);
  const previousCreed = faith.colonyCreed;
  if (previousCreed === creedId) {
    return {
      ok: false,
      previousCreed,
      colonyCreed: creedId,
      creedName: CREED_PRESETS[creedId].name,
      matriarchStanding: faith.matriarch.standing,
      message: `${CREED_PRESETS[creedId].name} is already the active colony creed.`,
    };
  }

  const prevDef = CREED_PRESETS[previousCreed];
  const nextDef = CREED_PRESETS[creedId];
  faith.colonyCreed = creedId;

  // Realign living colonists to the adopted creed while clearing outdated role assignments
  const living = getLivingColonyPawns(s);
  for (const p of living) {
    const cf = faith.colonists[p.id];
    if (cf) {
      cf.creedId = creedId;
      cf.certainty = Math.max(60, Math.min(90, Math.round(cf.certainty)));
      delete cf.role;
    } else {
      faith.colonists[p.id] = createColonistFaithState(creedId, {
        certainty: 76,
        worshipNeed: 74,
        lastWorshipDay: Math.max(1, Math.floor(s.day || 1)),
      });
    }
  }

  // Apply honest Matriarch standing offset shift between creeds (bounded -100..100)
  const standingShift = nextDef.matriarchStandingOffset - prevDef.matriarchStandingOffset;
  faith.matriarch.standing = Math.max(-100, Math.min(100, Math.round(faith.matriarch.standing + standingShift)));

  return {
    ok: true,
    previousCreed,
    colonyCreed: creedId,
    creedName: nextDef.name,
    matriarchStanding: faith.matriarch.standing,
    message: `Adopted ${nextDef.name} (${CREED_TIER_LABELS[nextDef.tier]}). Matriarch standing is now ${faith.matriarch.standing}.`,
  };
}

/**
 * Interactive 1-tap Ideoligion Specialist Role assignment (Moral Guide, Production, Shooting, Research).
 */
export function assignIdeoligionSpecialistAction(
  state: GameState,
  roleId: SpecialistRoleId,
  pawnId?: string
): { ok: boolean; pawnName?: string; title?: string; message: string } {
  if (state.gameOver || state.victory) {
    return { ok: false, message: 'Cannot appoint specialists after the campaign ends.' };
  }
  const roleDef = SPECIALIST_ROLES[roleId];
  if (!roleDef) {
    return { ok: false, message: 'Invalid specialist role requested.' };
  }
  const s = state as StateWithOptionalDepth;
  const faith = ensureMutableFaithState(s);
  const living = getLivingColonyPawns(s);

  let chosen: Pawn | null = null;
  if (pawnId) {
    chosen = living.find((p) => p.id === pawnId) ?? null;
  } else {
    let bestScore = -1;
    for (const p of living) {
      const cf = faith.colonists[p.id];
      if (!cf || cf.creedId !== faith.colonyCreed || cf.certainty < roleDef.minCertainty) continue;
      if (cf.role && cf.role !== roleId) continue;
      const skillVal = computePawnSpecialistSkills(p)[roleDef.requiredSkill];
      if (skillVal >= roleDef.minSkillLevel && skillVal > bestScore) {
        bestScore = skillVal;
        chosen = p;
      }
    }
  }

  if (!chosen) {
    return {
      ok: false,
      message: `No adherent currently qualifies for ${SPECIALIST_SHORT_LABELS[roleId]} (${SPECIALIST_SKILL_LABELS[roleDef.requiredSkill]} >= ${roleDef.minSkillLevel}).`,
    };
  }

  const candidate: SpecialistCandidateInput = {
    id: chosen.id,
    name: sanitizeDepthUiText(chosen.name, 'Colonist'),
    skills: computePawnSpecialistSkills(chosen),
    faith: faith.colonists[chosen.id],
  };
  const res = assignSpecialistRole(faith, candidate, roleId, { replaceExisting: true });
  if (!res.ok) {
    return {
      ok: false,
      message: `${candidate.name} cannot hold ${SPECIALIST_SHORT_LABELS[roleId]} right now.`,
    };
  }
  return {
    ok: true,
    pawnName: candidate.name,
    title: res.title,
    message: sanitizeDepthUiText(
      res.chronicleLine,
      `${candidate.name} appointed as ${res.title ?? roleDef.defaultTitle}.`
    ),
  };
}

/**
 * Interactive 1-tap Specialist Role revocation.
 */
export function revokeIdeoligionSpecialistAction(
  state: GameState,
  roleId: SpecialistRoleId
): { ok: boolean; message: string } {
  if (state.gameOver || state.victory) {
    return { ok: false, message: 'Cannot revoke roles after the campaign ends.' };
  }
  const s = state as StateWithOptionalDepth;
  const faith = ensureMutableFaithState(s);
  for (const [id, cf] of Object.entries(faith.colonists)) {
    if (cf.role === roleId) {
      revokeSpecialistRole(faith, id);
      const name = sanitizeDepthUiText(resolvePawnName(s, id), 'Colonist');
      return {
        ok: true,
        message: `${name} stepped down from ${SPECIALIST_SHORT_LABELS[roleId]} duty.`,
      };
    }
  }
  return { ok: false, message: `No colonist currently holds ${SPECIALIST_SHORT_LABELS[roleId]}.` };
}

/**
 * Interactive 1-tap Ideoligion Ritual execution (Dawn Sermon / Data-Communion / Harvest Blessing).
 * Strict 3–5 day cooldown, zero free resources.
 */
export function holdIdeoligionRitualAction(
  state: GameState,
  ritualId: IdeoligionRitualId
): {
  ok: boolean;
  quality?: string;
  cooldownDays?: number;
  freeResourcesGranted: 0;
  message: string;
} {
  if (state.gameOver || state.victory) {
    return { ok: false, freeResourcesGranted: 0, message: 'Cannot hold rituals after the campaign ends.' };
  }
  const s = state as StateWithOptionalDepth;
  const faith = ensureMutableFaithState(s);
  const living = getLivingColonyPawns(s);
  const scan = scanCivilizationDepthStructures(s);
  const safeDay = Math.max(1, Math.floor(s.day || 1));

  let moralGuideSkill = 0;
  let hasMoralGuide = false;
  for (const p of living) {
    const cf = faith.colonists[p.id];
    if (cf?.role === 'moral_guide' && cf.creedId === faith.colonyCreed) {
      hasMoralGuide = true;
      moralGuideSkill = computePawnSpecialistSkills(p).social;
      break;
    }
  }

  const seed = (s.mapSeed ?? 1337) + safeDay * 31 + faith.totalRitualsHeld * 17;
  const res = runIdeoligionRitual(faith, {
    ritualId,
    currentDay: safeDay,
    hasAltar: scan.hasAltar,
    hasTemple: scan.hasTemple,
    participantIds: living.map((p) => p.id),
    hasMoralGuide,
    moralGuideSocialSkill: moralGuideSkill,
    seed,
  });

  return {
    ok: res.ok,
    quality: res.quality,
    cooldownDays: res.cooldownRemainingDays,
    freeResourcesGranted: 0,
    message: sanitizeDepthUiText(res.chronicleLine, res.ok ? 'Ritual completed.' : 'Ritual unavailable.'),
  };
}

/**
 * Interactive 1-tap Silver tithe to the Matriarch / High Seer (default 20 Silver).
 * Strictly deducts real state.resources.silver — zero free standing!
 */
export function donateToMatriarchAction(
  state: GameState,
  amount = MATRIARCH_DONATION_SILVER
): {
  ok: boolean;
  silverSpent: number;
  newStanding: number;
  standingDelta: number;
  message: string;
} {
  const s = state as StateWithOptionalDepth;
  if (s.gameOver || s.victory) {
    const standing = s.ideoligionFaith?.matriarch?.standing ?? 20;
    return {
      ok: false,
      silverSpent: 0,
      newStanding: standing,
      standingDelta: 0,
      message: 'Cannot send a tithe after the campaign ends.',
    };
  }
  const faith = ensureMutableFaithState(s);
  const silverBefore =
    s.resources && Number.isFinite(s.resources.silver) ? Math.max(0, Math.floor(s.resources.silver)) : 0;
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const res = donateToMatriarch(faith.matriarch, silverBefore, amount, safeDay);
  if (res.ok) {
    s.resources.silver = res.remainingSilver;
  }
  return {
    ok: res.ok,
    silverSpent: res.silverSpent,
    newStanding: res.newStanding,
    standingDelta: res.standingDelta,
    message: sanitizeDepthUiText(res.chronicleLine, res.ok ? 'Tithe sent to the High Seer.' : 'Donation failed.'),
  };
}

/**
 * Interactive 1-tap High Seer omen consultation (5–8 day disaster prophecy if standing > -25).
 */
export function consultMatriarchProphecyAction(
  state: GameState,
  forcedKind?: DisasterKind
): {
  ok: boolean;
  earlyWarning: boolean;
  blindStrike: boolean;
  prophecy: DisasterProphecy | null;
  message: string;
} {
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      earlyWarning: false,
      blindStrike: false,
      prophecy: null,
      message: 'Cannot consult the High Seer after the campaign ends.',
    };
  }
  const s = state as StateWithOptionalDepth;
  const faith = ensureMutableFaithState(s);
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const seed = (s.mapSeed ?? 1337) + safeDay * 47 + faith.matriarch.prophecyHistoryCount * 19;
  const res = maybeIssueDisasterProphecy(faith.matriarch, safeDay, seed, {
    forcedKind,
  });
  return {
    ok: res.issued,
    earlyWarning: res.earlyWarning,
    blindStrike: res.blindStrike,
    prophecy: res.prophecy,
    message: sanitizeDepthUiText(res.chronicleLine, 'High Seer consultation complete.'),
  };
}

/**
 * Interactive 1-tap Norland Daily Wage Silver adjustment (- / +).
 */
export function adjustDailyWageAction(
  state: GameState,
  delta: number
): {
  ok: boolean;
  dailyWageSilver: number;
  pricedOutRisk: boolean;
  warning: string | null;
  message: string;
} {
  const s = state as StateWithOptionalDepth;
  if (s.gameOver || s.victory) {
    const current = s.domesticEconomy?.dailyWageSilver ?? 10;
    return {
      ok: false,
      dailyWageSilver: current,
      pricedOutRisk: false,
      warning: null,
      message: 'Cannot change wages after the campaign ends.',
    };
  }
  const econ = ensureMutableDomesticEconomy(s);
  const res = setDailyWage(econ, econ.dailyWageSilver + Math.trunc(delta));
  const changed = res.dailyWageSilver !== res.previousWage;
  return {
    ok: changed,
    dailyWageSilver: res.dailyWageSilver,
    pricedOutRisk: res.pricedOutRisk,
    warning: res.warning,
    message: res.warning
      ? sanitizeDepthUiText(res.warning, `Daily wage set to ${res.dailyWageSilver} Silver.`)
      : changed
        ? `Daily wage set to ${res.dailyWageSilver} Silver (${AFFORDABILITY_TIER_LABELS[res.affordabilityTier]}).`
        : `Daily wage is already at the ${res.dailyWageSilver} Silver limit.`,
  };
}

/**
 * Interactive 1-tap Norland Domestic Good Price adjustment (- / +) for Meal, Ale, Cloth, or Medicine.
 */
export function adjustDomesticPriceAction(
  state: GameState,
  good: DomesticGood,
  delta: number
): {
  ok: boolean;
  good: DomesticGood;
  newPrice: number;
  speculationRisk: boolean;
  pricedOutRisk: boolean;
  warning: string | null;
  message: string;
} {
  const s = state as StateWithOptionalDepth;
  if (s.gameOver || s.victory) {
    const cur = s.domesticEconomy?.marketPrices?.[good] ?? DEFAULT_EXTERNAL_BASE_PRICES[good];
    return {
      ok: false,
      good,
      newPrice: cur,
      speculationRisk: false,
      pricedOutRisk: false,
      warning: null,
      message: 'Cannot change market prices after the campaign ends.',
    };
  }
  const econ = ensureMutableDomesticEconomy(s);
  const res = setDomesticPrice(econ, good, econ.marketPrices[good] + Math.trunc(delta));
  const changed = res.newPrice !== res.previousPrice;
  const label = DOMESTIC_GOOD_LABELS[good];
  return {
    ok: changed,
    good,
    newPrice: res.newPrice,
    speculationRisk: res.speculationRisk,
    pricedOutRisk: res.pricedOutRisk,
    warning: res.warning,
    message: res.warning
      ? sanitizeDepthUiText(res.warning, `${label} price set to ${res.newPrice} Silver.`)
      : changed
        ? `${label} domestic price set to ${res.newPrice} Silver (${Math.round(res.ratioToExternal * 100)}% of regional base).`
        : `${label} price is already at the ${res.newPrice} Silver limit.`,
  };
}

/**
 * Interactive 1-tap paid Prosthetic / Bionic / Neural AI Chip crafting.
 * Strictly deducts real Wood, Steel, Components, and Silver — zero freebies!
 */
export function craftImplantAction(
  state: GameState,
  implantId: CraftableImplantId
): {
  ok: boolean;
  implantId: CraftableImplantId | null;
  costPaid: ImplantCraftCost;
  stockCount: number;
  message: string;
} {
  const s = state as StateWithOptionalDepth;
  if (s.gameOver || s.victory) {
    return {
      ok: false,
      implantId,
      costPaid: {},
      stockCount: s.colonyBionics?.implantStock?.[implantId] ?? 0,
      message: 'Cannot craft implants after the campaign ends.',
    };
  }
  if (!isCraftableImplantId(implantId)) {
    return { ok: false, implantId: null, costPaid: {}, stockCount: 0, message: 'Unknown implant type.' };
  }
  const unlocked = resolveUnlockedDeepTechs(s);
  const scan = scanCivilizationDepthStructures(s);
  if (scan.hasFabricationBench && scan.hasMultiAnalyzer && unlocked.has('bionic_surgery')) {
    unlocked.add('neural_ai_chips');
  }
  const bionics = ensureMutableBionicsState(s);
  const res = craftImplantItem(s.resources, unlocked, implantId, bionics.implantStock);
  return {
    ok: res.ok,
    implantId: res.implantId,
    costPaid: res.costPaid,
    stockCount: res.stockCount,
    message: sanitizeDepthUiText(res.reason, res.ok ? `Crafted ${IMPLANT_CATALOG[implantId].name}.` : 'Crafting unavailable.'),
  };
}

/**
 * Interactive 1-tap paid Prosthetic / Bionic / Neural AI Implant Surgery.
 * Strictly consumes 1 stocked implant + 1 real Medicine and assigns mandatory post-op bed rest!
 */
export function installImplantSurgeryAction(
  state: GameState,
  pawnId: string,
  implantId: CraftableImplantId,
  targetSlot?: LimbSlot
): {
  ok: boolean;
  attempted: boolean;
  succeeded: boolean;
  postOpBedRestDays: number;
  message: string;
} {
  const s = state as StateWithOptionalDepth;
  if (s.gameOver || s.victory) {
    return {
      ok: false,
      attempted: false,
      succeeded: false,
      postOpBedRestDays: 0,
      message: 'Cannot perform surgery after the campaign ends.',
    };
  }
  const living = getLivingColonyPawns(s);
  const patient = living.find((p) => p.id === pawnId) ?? null;
  if (!patient) {
    return {
      ok: false,
      attempted: false,
      succeeded: false,
      postOpBedRestDays: 0,
      message: 'Selected patient is not available for surgery.',
    };
  }
  const bionics = ensureMutableBionicsState(s);
  const record = bionics.colonists[patient.id];
  const scan = scanCivilizationDepthStructures(s);
  const unlocked = resolveUnlockedDeepTechs(s);
  const hasVitalsMonitor = scan.hasMultiAnalyzer || (scan.hospitalBedCount > 0 && unlocked.has('steel_prosthetics'));
  const bestDoc = living.reduce(
    (best, p) => ((p.skills?.medical ?? 0) > best ? p.skills?.medical ?? 0 : best),
    0
  );
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const medBefore =
    s.resources && Number.isFinite(s.resources.medicine) ? Math.max(0, Math.floor(s.resources.medicine)) : 0;

  const surgeryStock: ImplantSurgeryStock = {
    implants: bionics.implantStock,
    medicine: medBefore,
  };
  const seed = (s.mapSeed ?? 1337) + safeDay * 53 + bionics.surgeryCount * 29;
  const res = performImplantSurgery(record.implants, record.recovery, implantId, surgeryStock, {
    doctorSkill: bestDoc,
    hasMedicine: medBefore >= 1,
    inHospitalBed: scan.hospitalBedCount > 0,
    hasVitalsMonitor,
    seed,
    targetSlot,
    currentDay: safeDay,
  });

  if (res.attempted) {
    bionics.surgeryCount += 1;
  }
  if (res.consumedMedicine && typeof surgeryStock.medicine === 'number') {
    s.resources.medicine = Math.max(0, Math.floor(surgeryStock.medicine));
  }
  if (res.succeeded) {
    const entry = IMPLANT_CATALOG[implantId];
    if (entry.tierClass === 'bionic' || entry.tierClass === 'neural') {
      patient.hasBionic = true;
    }
  } else if (res.attempted && res.complicationDamage > 0) {
    patient.hp = Math.max(5, Math.round(patient.hp - res.complicationDamage));
  }

  return {
    ok: res.ok,
    attempted: res.attempted,
    succeeded: res.succeeded,
    postOpBedRestDays: res.postOpBedRestDays,
    message: sanitizeDepthUiText(res.reason, res.succeeded ? 'Surgery succeeded.' : 'Surgery unavailable.'),
  };
}

// ============================================================================
// WAVE 32: GOVERNMENT / REGIMES / CIVIL WAR & COMPANION PETS / STABLE / LANDMARKS
// ============================================================================

const WAVE32_TAX_POLICY_LABELS: Readonly<Record<TaxOrRationPolicy, string>> = {
  balanced_tithe: 'Balanced Tithe',
  generous_commons: 'Generous Commons',
  war_rationing: 'War Rationing',
  heavy_extraction: 'Heavy Extraction',
  sacred_tithe: 'Sacred Tithe',
  algorithmic_quota: 'Algorithmic Quota',
};

const WAVE32_CONFLICT_STAGE_LABELS: Readonly<Record<ConflictStageId, string>> = {
  calm: 'Calm',
  heated_debates: 'Heated Debates',
  sectarian_clash: 'Sectarian Clash',
  civil_war: 'Open Civil War',
};

const WAVE32_DEFENSE_ALERT_LABELS: Readonly<Record<DefenseAlertMode, string>> = {
  peacetime_patrol: 'Peacetime Patrol',
  raid_first_response: 'Raid First Response',
  civil_war_response: 'Civil War Response',
  captive_escort: 'Captive Escort',
};

const WAVE32_HORSE_COAT_LABELS: Readonly<Record<HorseCoat, string>> = {
  bay: 'Bay',
  chestnut: 'Chestnut',
  dapple_grey: 'Dapple Grey',
  black_stallion: 'Black Stallion',
  palomino: 'Palomino',
};

const WAVE32_PET_SPECIES_ORDER: readonly PetSpeciesId[] = [
  'tracker_dog',
  'hauling_husky',
  'guard_mastiff',
  'hearth_cat',
];

const WAVE32_PET_BENEFIT_BADGES: Readonly<Record<PetSpeciesId, string>> = {
  tracker_dog: '+25% raid warning · +15% relics',
  hauling_husky: 'Up to 12 depot hauls/day',
  guard_mastiff: 'Bonded melee guard (11-24 dmg)',
  hearth_cat: '-15% pantry spoilage · +5 mood',
};

const WAVE32_PET_NAME_POOLS: Readonly<Record<PetSpeciesId, readonly string[]>> = {
  tracker_dog: ['Scout', 'Bramble', 'Kestrel', 'Flint', 'Rye', 'Beacon'],
  hauling_husky: ['Tundra', 'Boreal', 'Sled', 'Frost', 'Drift', 'Glacier'],
  guard_mastiff: ['Bastion', 'Ironjaw', 'Warden', 'Bulwark', 'Vanguard', 'Aegis'],
  hearth_cat: ['Ember', 'Cinder', 'Mittens', 'Hearth', 'Clover', 'Saffron'],
};

const WAVE32_CIVIC_LANDMARK_ORDER: readonly CivicLandmarkId[] = [
  'mayor_manor',
  'council_hall',
  'wedding_pavilion',
];

export interface Wave32RegimeCardViewModel {
  regimeId: GovernmentRegimeId;
  regimeName: string;
  rulerTitle: string;
  rulerName: string;
  policyLabel: string;
  regimeSummary: string;
  publicLegitimacy: number;
  dictatorshipDrift: number;
  dictatorRiskLabel: 'Low' | 'Elevated' | 'Critical' | 'Seized';
  emergencyPowersActive: boolean;
  activeDecreesCount: number;
  workSpeedPct: number;
  researchSpeedPct: number;
  militaryReadinessBonus: number;
  defenseCaptainName: string;
  guardCount: number;
  targetGuardCount: number;
  totalPopulation: number;
  guardRatioLabel: string;
  alertModeLabel: string;
  readinessScore: number;
  officialCreedId: ColonyCreedId;
  officialCreedName: string;
  rivalCultName: string;
  creedFrictionScore: number;
  creedTensionPct: number;
  conflictStage: ConflictStageId;
  conflictStageLabel: string;
  civilWarActive: boolean;
  rebelLeaderName: string | null;
  activeDemands: string[];
  factionCount: number;
  factions: Array<{
    id: string;
    name: string;
    leaderName: string;
    memberCount: number;
    grievance: number;
    radicalization: number;
    demand: string;
  }>;
  exiledLeadersCount: number;
  canEnactToleranceCharter: boolean;
  toleranceCharterHint: string;
  canExileRebelLeader: boolean;
  exileRebelHint: string;
  canArmedSuppression: boolean;
  armedSuppressionHint: string;
  canReorganizeDefenseCorps: boolean;
  campaignEnded: boolean;
}

export interface Wave32PetSpeciesOptionViewModel {
  species: PetSpeciesId;
  name: string;
  roleTitle: string;
  benefitBadge: string;
  description: string;
  dailyUpkeepLabel: string;
  adoptCostRawFood: number;
  ownedCount: number;
  canAdopt: boolean;
  blockedReason: string | null;
}

export interface Wave32OwnedPetViewModel {
  id: string;
  name: string;
  species: PetSpeciesId;
  speciesName: string;
  bondedMasterName: string | null;
  primarySkillTier: string;
  primarySkillValue: number;
  hp: number;
  maxHp: number;
  fedToday: boolean;
}

export interface Wave32HorseItemViewModel {
  id: string;
  name: string;
  coatLabel: string;
  tamed: boolean;
  tameProgress: number;
  health: number;
  riderName: string | null;
  stabled: boolean;
  canTame: boolean;
  tameBlockedReason: string | null;
  canMount: boolean;
  canDismount: boolean;
}

export interface Wave32CivicLandmarkViewModel {
  id: CivicLandmarkId;
  name: string;
  shortName: string;
  dimensionsLabel: string;
  status: 'built' | 'queued' | 'planned' | 'locked';
  statusLabel: string;
  prestigeBonus: number;
  beautyBonus: number;
  costLabel: string;
  canFund: boolean;
  fundBlockedReason: string | null;
  reason: string;
}

export interface Wave32PetsStableLandmarksViewModel {
  livingPetCount: number;
  maxPetCap: number;
  rawFoodStock: number;
  dailyPetUpkeepRawFood: number;
  bonuses: ColonyPetBonuses;
  speciesOptions: Wave32PetSpeciesOptionViewModel[];
  ownedPets: Wave32OwnedPetViewModel[];
  totalHorseCount: number;
  maxHorseCap: number;
  wildHorseCount: number;
  tamedHorseCount: number;
  mountedRiderCount: number;
  mountedMapSpeedLabel: string;
  mountedCaravanSpeedLabel: string;
  horseTameCostRawFood: number;
  horses: Wave32HorseItemViewModel[];
  nextWildHorseId: string | null;
  canTameNextWildHorse: boolean;
  tameNextWildHorseBlockedReason: string | null;
  builtLandmarkCount: number;
  totalLandmarkCount: number;
  landmarks: Wave32CivicLandmarkViewModel[];
  landmarksSummary: string;
  campaignEnded: boolean;
}

export interface Wave32RegimesAndPetsViewModel {
  government: Wave32RegimeCardViewModel;
  petsAndLandmarks: Wave32PetsStableLandmarksViewModel;
}

function formatWave32MaterialCost(cost: CivicMaterialCost): string {
  const parts: string[] = [];
  if (cost.wood > 0) parts.push(`${cost.wood} Wood`);
  if (cost.stone > 0) parts.push(`${cost.stone} Stone`);
  if (cost.steel > 0) parts.push(`${cost.steel} Steel`);
  if (cost.component > 0) parts.push(`${cost.component} Components`);
  if (cost.silver > 0) parts.push(`${cost.silver} Silver`);
  return parts.length > 0 ? parts.join(' · ') : 'No materials required';
}

function resolveWave32OfficialCreed(s: StateWithOptionalDepth): ColonyCreedId {
  const creed = s.ideoligionFaith?.colonyCreed;
  if (
    creed === 'church_of_dawn' ||
    creed === 'wilderness_pact' ||
    creed === 'iron_vanguard' ||
    creed === 'church_of_singularity' ||
    creed === 'archon_logic_creed'
  ) {
    return creed;
  }
  return 'church_of_dawn';
}

function buildDefenseCandidatesFromState(
  s: StateWithOptionalDepth,
  rulerPawnId: string | null
): DefenseCorpsCandidate[] {
  const living = getLivingColonyPawns(s);
  return living.map((p) => {
    const weaponTier =
      p.weapon === 'charge_rifle'
        ? 4
        : p.weapon === 'rifle'
          ? 3
          : p.weapon === 'smg' || p.weapon === 'pistol'
            ? 2
            : 1;
    return {
      id: p.id,
      name: sanitizeDepthUiText(p.name, 'Colonist'),
      shooting: Number.isFinite(p.skills?.shooting) ? p.skills.shooting : 4,
      melee: Number.isFinite(p.skills?.melee) ? p.skills.melee : 4,
      leadership: Number.isFinite(p.skills?.intellectual) ? p.skills.intellectual : 4,
      weaponTier,
      hasArmor: Boolean(p.hasArmor),
      healthy: !p.dead && !p.downed && p.hp >= Math.max(25, p.maxHp * 0.45),
      downed: Boolean(p.downed),
      dead: Boolean(p.dead),
      isYouth: Boolean(p.isYouth),
      isRuler: rulerPawnId !== null && p.id === rulerPawnId,
      loyalty: Number.isFinite(p.mood) ? Math.max(0, Math.min(100, Math.round(p.mood))) : 65,
    };
  });
}

function readReadOnlyGovernmentState(s: StateWithOptionalDepth): GovernmentCivilWarState {
  const existing = s.livingExpansion?.governmentCivilWar ?? s.governmentCivilWar;
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  if (existing && existing.version === 1 && existing.government) {
    return existing;
  }
  const office = Array.isArray(s.pawns) ? leadership(s) : { mayor: undefined, steward: undefined };
  const ruler = office.mayor ?? office.steward ?? null;
  const initial = createInitialGovernmentCivilWarState({
    regime: 'communal_collective',
    rulerPawnId: ruler?.id ?? null,
    rulerName: ruler ? sanitizeDepthUiText(ruler.name, 'Acting Steward') : null,
    officialCreedId: resolveWave32OfficialCreed(s),
    day: safeDay,
  });
  const candidates = buildDefenseCandidatesFromState(s, initial.government.rulerPawnId);
  const corpsRes = assignMilitaryDefenseCorps({
    colonists: candidates,
    day: safeDay,
    regime: initial.government.regime,
  });
  return {
    ...initial,
    defenseCorps: corpsRes.corps,
  };
}

function ensureMutableGovernmentState(s: StateWithOptionalDepth): GovernmentCivilWarState {
  if (s.livingExpansion?.governmentCivilWar && s.livingExpansion.governmentCivilWar.version === 1) {
    return s.livingExpansion.governmentCivilWar;
  }
  if (!s.governmentCivilWar || s.governmentCivilWar.version !== 1) {
    const base = readReadOnlyGovernmentState(s);
    s.governmentCivilWar = {
      ...base,
      government: {
        ...base.government,
        activeDecrees: base.government.activeDecrees.map((d) => ({ ...d })),
        civilWar: base.government.civilWar ? { ...base.government.civilWar } : null,
      },
      factions: base.factions.map((f) => ({ ...f, memberPawnIds: [...f.memberPawnIds] })),
      defenseCorps: {
        ...base.defenseCorps,
        guards: base.defenseCorps.guards.map((g) => ({ ...g })),
      },
      exiledLeaders: base.exiledLeaders.map((e) => ({ ...e })),
      chronicle: base.chronicle.map((c) => ({ ...c })),
      mindFeed: base.mindFeed.map((m) => ({ ...m })),
    };
  }
  return s.governmentCivilWar;
}

function readReadOnlyMayorPetsState(s: StateWithOptionalDepth): MayorPetsCivState {
  const existing = s.livingExpansion?.mayorPetsCiv ?? s.mayorPetsCiv;
  if (existing && existing.version === 1) {
    return existing;
  }
  const office = Array.isArray(s.pawns) ? leadership(s) : { mayor: undefined, steward: undefined };
  return createMayorPetsCivState({
    mayorId: office.mayor?.id ?? null,
    mayorName: office.mayor ? sanitizeDepthUiText(office.mayor.name, 'Elected Mayor') : null,
  });
}

function ensureMutableMayorPetsState(s: StateWithOptionalDepth): MayorPetsCivState {
  if (s.livingExpansion?.mayorPetsCiv && s.livingExpansion.mayorPetsCiv.version === 1) {
    return s.livingExpansion.mayorPetsCiv;
  }
  if (!s.mayorPetsCiv || s.mayorPetsCiv.version !== 1) {
    const base = readReadOnlyMayorPetsState(s);
    s.mayorPetsCiv = {
      ...base,
      builtLandmarks: [...base.builtLandmarks],
      pendingLandmarks: [...base.pendingLandmarks],
      weddings: base.weddings.map((w) => ({ ...w })),
      pets: base.pets.map((p) => ({ ...p })),
      petGrief: base.petGrief.map((g) => ({ ...g })),
      daughterColonies: base.daughterColonies.map((d) => ({ ...d })),
      activeDispatches: base.activeDispatches.map((a) => ({ ...a })),
      chronicle: base.chronicle.map((c) => ({ ...c })),
    };
  }
  return s.mayorPetsCiv;
}

function readReadOnlyHorses(s: StateWithOptionalDepth): readonly HorseRecord[] {
  const raw = s.livingExpansion?.frontierTransport?.horses ?? s.frontierTransport?.horses;
  return Array.isArray(raw) ? raw : [];
}

function ensureMutableHorses(s: StateWithOptionalDepth): HorseRecord[] {
  if (Array.isArray(s.livingExpansion?.frontierTransport?.horses)) {
    return s.livingExpansion!.frontierTransport!.horses!;
  }
  if (!s.frontierTransport) {
    s.frontierTransport = { horses: [] };
  }
  if (!Array.isArray(s.frontierTransport.horses)) {
    s.frontierTransport.horses = [];
  }
  return s.frontierTransport.horses;
}

function extractEngagedCouplesReadOnly(s: StateWithOptionalDepth): EngagedCoupleSnapshot[] {
  const couples: EngagedCoupleSnapshot[] = [];
  const seen = new Set<string>();
  const living = getLivingColonyPawns(s);
  const relMatrix = s.relationships ?? {};
  for (const pawn of living) {
    const edges = relMatrix[pawn.id] ?? {};
    for (const [otherId, edge] of Object.entries(edges)) {
      if (!edge || otherId === pawn.id) continue;
      const isEngagedOrLover = edge.status === 'lover' || (edge.status !== 'spouse' && edge.opinion >= 75);
      if (!isEngagedOrLover) continue;
      const partner = living.find((p) => p.id === otherId);
      if (!partner) continue;
      const pairKey = [pawn.id, partner.id].sort().join('::');
      if (seen.has(pairKey)) continue;
      seen.add(pairKey);
      couples.push({
        partnerAId: pawn.id,
        partnerAName: sanitizeDepthUiText(pawn.name, 'Colonist'),
        partnerBId: partner.id,
        partnerBName: sanitizeDepthUiText(partner.name, 'Colonist'),
        alreadyMarried: edge.status === 'spouse',
      });
    }
  }
  return couples;
}

/**
 * Pure zero-mutation Wave 32 view model for:
 * 1) Government, Regimes, Military Defense Corps & Religious Civil War
 * 2) Companion Pets (4 species), Wild Horse Stable & Civic Landmarks
 */
export function buildWave32RegimesAndPetsViewModel(state: GameState): Wave32RegimesAndPetsViewModel {
  const s = (state ?? {}) as StateWithOptionalDepth;
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const campaignEnded = Boolean(s.gameOver || s.victory);
  const livingPawns = getLivingColonyPawns(s);

  const rawFoodStock =
    s.resources && Number.isFinite(s.resources.raw_food) ? Math.max(0, Math.floor(s.resources.raw_food)) : 0;
  const resourcePool = {
    wood: s.resources && Number.isFinite(s.resources.wood) ? Math.max(0, Math.floor(s.resources.wood)) : 0,
    stone: s.resources && Number.isFinite(s.resources.stone) ? Math.max(0, Math.floor(s.resources.stone)) : 0,
    steel: s.resources && Number.isFinite(s.resources.steel) ? Math.max(0, Math.floor(s.resources.steel)) : 0,
    component:
      s.resources && Number.isFinite(s.resources.component) ? Math.max(0, Math.floor(s.resources.component ?? 0)) : 0,
    silver: s.resources && Number.isFinite(s.resources.silver) ? Math.max(0, Math.floor(s.resources.silver)) : 0,
    raw_food: rawFoodStock,
    meal: s.resources && Number.isFinite(s.resources.meal) ? Math.max(0, Math.floor(s.resources.meal)) : 0,
  };

  // -------------------------------------------------------------------------
  // 1. Government, Regimes, Military Defense Corps & Religious Civil War
  // -------------------------------------------------------------------------
  const govState = readReadOnlyGovernmentState(s);
  const gov = govState.government;
  const regimeDef = GOVERNMENT_REGIMES[gov.regime] ?? GOVERNMENT_REGIMES.communal_collective;
  const office = Array.isArray(s.pawns) ? leadership(s) : { mayor: undefined, steward: undefined };
  const rulerName =
    gov.rulerName?.trim()
      ? sanitizeDepthUiText(gov.rulerName, 'Unassigned')
      : office.mayor
        ? sanitizeDepthUiText(office.mayor.name, 'Elected Mayor')
        : office.steward
          ? sanitizeDepthUiText(office.steward.name, 'Acting Steward')
          : 'Council Assembly';

  const dictatorshipDrift = Math.max(0, Math.min(DICTATORSHIP_SEIZURE_DRIFT, Math.round(gov.dictatorshipDrift)));
  const publicLegitimacy = Math.max(0, Math.min(100, Math.round(gov.publicLegitimacy)));
  const dictatorRiskLabel: Wave32RegimeCardViewModel['dictatorRiskLabel'] =
    gov.regime === 'authoritarian_dictatorship'
      ? 'Seized'
      : dictatorshipDrift >= 75 || (gov.emergencyPowersActive && publicLegitimacy < DICTATORSHIP_LOW_LEGITIMACY_THRESHOLD)
        ? 'Critical'
        : dictatorshipDrift >= 35 || gov.emergencyPowersActive
          ? 'Elevated'
          : 'Low';

  // Pure Defense Corps readout (if saved corps is empty while colonists exist, compute ephemeral preview)
  const effectiveCorps =
    govState.defenseCorps.totalPopulation > 0 || livingPawns.length === 0
      ? govState.defenseCorps
      : assignMilitaryDefenseCorps({
          colonists: buildDefenseCandidatesFromState(s, gov.rulerPawnId),
          day: safeDay,
          regime: gov.regime,
          civilWarActive: Boolean(gov.civilWar && !gov.civilWar.resolved && gov.civilWar.stage === 'civil_war'),
        }).corps;

  const totalPop = effectiveCorps.totalPopulation || livingPawns.length;
  const guardCount = effectiveCorps.guards.length;
  const targetGuardCount = effectiveCorps.targetGuardCount;
  const defenseCaptainName = effectiveCorps.captainName
    ? sanitizeDepthUiText(effectiveCorps.captainName, 'Unassigned')
    : 'Unassigned';

  const officialCreedId: ColonyCreedId = gov.officialCreedId ?? resolveWave32OfficialCreed(s);
  const officialCreedName = COLONY_CREED_LABELS[officialCreedId] ?? 'Church of Dawn';
  const rivalCreedId: ColonyCreedId =
    officialCreedId === 'church_of_singularity' ? 'church_of_dawn' : 'church_of_singularity';
  const rivalCultName = COLONY_CREED_LABELS[rivalCreedId] ?? 'Church of the Singularity AI Cult';
  const creedFrictionScore = getCreedFriction(officialCreedId, rivalCreedId);

  const activeCivilWar = gov.civilWar && !gov.civilWar.resolved ? gov.civilWar : null;
  const conflictStage: ConflictStageId = activeCivilWar?.stage ?? 'calm';
  const factionsList = govState.factions ?? [];
  const maxFactionGrievance = factionsList.reduce(
    (mx, f) => Math.max(mx, Math.round(f.grievance ?? 0), Math.round(f.radicalization ?? 0)),
    0
  );
  const creedTensionPct = activeCivilWar
    ? Math.max(0, Math.min(100, Math.round(activeCivilWar.tension)))
    : Math.max(
        0,
        Math.min(
          100,
          Math.round(Math.max(maxFactionGrievance, Math.round((creedFrictionScore - 0.5) * 18)))
        )
      );

  const hasCrisisOrDrift =
    Boolean(activeCivilWar) ||
    factionsList.some((f) => f.grievance >= 20 || f.radicalization >= 20) ||
    dictatorshipDrift > 0 ||
    gov.emergencyPowersActive ||
    gov.regime !== 'frontier_republic';

  const canEnactToleranceCharter = !campaignEnded && hasCrisisOrDrift;
  const toleranceCharterHint = campaignEnded
    ? 'Campaign has ended.'
    : activeCivilWar
      ? 'Ends the conflict peacefully and establishes a Frontier Republic.'
      : hasCrisisOrDrift
        ? 'Reduces dictator drift, lifts legitimacy, and affirms civic tolerance.'
        : 'Colony is already a stable Frontier Republic with zero drift.';

  const hasRebelTarget = Boolean(activeCivilWar || factionsList.length > 0);
  const canExileRebelLeader = !campaignEnded && hasRebelTarget;
  const exileRebelHint = campaignEnded
    ? 'Campaign has ended.'
    : hasRebelTarget
      ? 'Banishes the faction leader from the colony (may return as a frontier rival).'
      : 'No active dissident faction leader to exile.';

  const canArmedSuppression =
    !campaignEnded && Boolean(activeCivilWar && (activeCivilWar.stage === 'sectarian_clash' || activeCivilWar.stage === 'civil_war'));
  const armedSuppressionHint = campaignEnded
    ? 'Campaign has ended.'
    : canArmedSuppression
      ? 'Deploys the Defense Corps to crush barricades (risks casualties & legitimacy).'
      : 'Only available during an active Sectarian Clash or Open Civil War.';

  const governmentVm: Wave32RegimeCardViewModel = {
    regimeId: gov.regime,
    regimeName: regimeDef.name,
    rulerTitle: regimeDef.rulerTitle,
    rulerName,
    policyLabel: WAVE32_TAX_POLICY_LABELS[gov.taxOrRationPolicy] ?? 'Balanced Tithe',
    regimeSummary: regimeDef.summary,
    publicLegitimacy,
    dictatorshipDrift,
    dictatorRiskLabel,
    emergencyPowersActive: Boolean(gov.emergencyPowersActive),
    activeDecreesCount: gov.activeDecrees.length,
    workSpeedPct: Math.round(regimeDef.workSpeedMult * 100),
    researchSpeedPct: Math.round(regimeDef.researchMult * 100),
    militaryReadinessBonus: regimeDef.militaryReadinessBonus,
    defenseCaptainName,
    guardCount,
    targetGuardCount,
    totalPopulation: totalPop,
    guardRatioLabel: `${guardCount}/${targetGuardCount} guards (1:${MILITARY_GUARD_POP_RATIO} ratio)`,
    alertModeLabel: WAVE32_DEFENSE_ALERT_LABELS[effectiveCorps.alertMode] ?? 'Peacetime Patrol',
    readinessScore: Math.round(effectiveCorps.readinessScore),
    officialCreedId,
    officialCreedName,
    rivalCultName,
    creedFrictionScore,
    creedTensionPct,
    conflictStage,
    conflictStageLabel: WAVE32_CONFLICT_STAGE_LABELS[conflictStage] ?? 'Calm',
    civilWarActive: Boolean(activeCivilWar && activeCivilWar.stage === 'civil_war'),
    rebelLeaderName: activeCivilWar?.rebelLeaderName
      ? sanitizeDepthUiText(activeCivilWar.rebelLeaderName, 'Dissident Leader')
      : factionsList[0]?.leaderName
        ? sanitizeDepthUiText(factionsList[0].leaderName, 'Dissident Leader')
        : null,
    activeDemands: (activeCivilWar?.activeDemands ?? []).map((d) => sanitizeDepthUiText(d, 'Civic reform')).slice(0, 3),
    factionCount: factionsList.length,
    factions: factionsList.slice(0, 4).map((f) => ({
      id: f.id,
      name: sanitizeDepthUiText(f.name, 'Internal Faction'),
      leaderName: sanitizeDepthUiText(f.leaderName, 'Leader'),
      memberCount: f.memberPawnIds.length,
      grievance: Math.round(f.grievance),
      radicalization: Math.round(f.radicalization),
      demand: sanitizeDepthUiText(f.demand, 'Civic concession'),
    })),
    exiledLeadersCount: govState.exiledLeaders.length,
    canEnactToleranceCharter,
    toleranceCharterHint,
    canExileRebelLeader,
    exileRebelHint,
    canArmedSuppression,
    armedSuppressionHint,
    canReorganizeDefenseCorps: !campaignEnded && livingPawns.length > 0,
    campaignEnded,
  };

  // -------------------------------------------------------------------------
  // 2. Companion Pets, Horse Stable & Civic Landmarks
  // -------------------------------------------------------------------------
  const mayorPets = readReadOnlyMayorPetsState(s);
  const livingPets = mayorPets.pets.filter((p) => p.alive);
  const bonuses = computeColonyPetBonuses(mayorPets.pets, mayorPets.petGrief, safeDay);

  const speciesOptions: Wave32PetSpeciesOptionViewModel[] = WAVE32_PET_SPECIES_ORDER.map((species) => {
    const spec = PET_SPECIES_SPECS[species];
    const ownedCount = livingPets.filter((p) => p.species === species).length;
    let blockedReason: string | null = null;
    if (campaignEnded) {
      blockedReason = 'Campaign ended';
    } else if (livingPets.length >= MAX_COMPANION_PETS) {
      blockedReason = `Pet cap reached (${MAX_COMPANION_PETS}/${MAX_COMPANION_PETS})`;
    } else if (rawFoodStock < PET_ADOPTION_RAW_FOOD_COST) {
      blockedReason = `Need ${PET_ADOPTION_RAW_FOOD_COST} Raw Food`;
    }
    return {
      species,
      name: spec.name,
      roleTitle: spec.roleTitle,
      benefitBadge: WAVE32_PET_BENEFIT_BADGES[species],
      description: spec.description,
      dailyUpkeepLabel: `${spec.dailyRawFoodUpkeep} Raw Food/day`,
      adoptCostRawFood: PET_ADOPTION_RAW_FOOD_COST,
      ownedCount,
      canAdopt: blockedReason === null,
      blockedReason,
    };
  });

  const ownedPets: Wave32OwnedPetViewModel[] = livingPets.slice(0, MAX_COMPANION_PETS).map((pet) => {
    const spec = PET_SPECIES_SPECS[pet.species];
    const skillVal = getPetPrimarySkillValue(pet);
    return {
      id: pet.id,
      name: sanitizeDepthUiText(pet.name, spec.name),
      species: pet.species,
      speciesName: spec.name,
      bondedMasterName: pet.bondedMasterName ? sanitizeDepthUiText(pet.bondedMasterName, 'Colonist') : null,
      primarySkillTier: getPetSkillTierLabel(skillVal),
      primarySkillValue: Math.round(skillVal),
      hp: Math.round(pet.hp),
      maxHp: Math.round(pet.maxHp),
      fedToday: Boolean(pet.fedToday),
    };
  });

  // Wild Horses & Mounted Riders
  const herd = readReadOnlyHorses(s);
  const tamedHorseCount = countTamedHorses(herd);
  const wildHorses = herd.filter((h) => !h.tamed && h.health > 0);
  const mountedRiderCount = herd.filter((h) => h.tamed && h.riderPawnId !== null).length;
  const adultRiders = livingPawns.filter((p) => !p.isYouth && !p.downed);
  const mountedPawnIds = new Set(herd.filter((h) => h.tamed && h.riderPawnId).map((h) => h.riderPawnId!));
  const hasFreeRider = adultRiders.some((p) => !mountedPawnIds.has(p.id));

  const horseItems: Wave32HorseItemViewModel[] = herd.slice(0, MAX_HORSE_HERD_CAP).map((h) => {
    const riderName = h.riderPawnId ? sanitizeDepthUiText(resolvePawnName(s, h.riderPawnId), 'Rider') : null;
    let tameBlockedReason: string | null = null;
    if (campaignEnded) {
      tameBlockedReason = 'Campaign ended';
    } else if (h.tamed) {
      tameBlockedReason = 'Already tamed';
    } else if (h.health <= 0) {
      tameBlockedReason = 'Incapacitated';
    } else if (rawFoodStock < HORSE_TAME_RAW_FOOD_COST) {
      tameBlockedReason = `Need ${HORSE_TAME_RAW_FOOD_COST} Raw Food`;
    }
    return {
      id: h.id,
      name: sanitizeDepthUiText(h.name, 'Frontier Horse'),
      coatLabel: WAVE32_HORSE_COAT_LABELS[h.coat] ?? 'Bay',
      tamed: Boolean(h.tamed),
      tameProgress: Math.max(0, Math.min(100, Math.round(h.tameProgress))),
      health: Math.max(0, Math.min(100, Math.round(h.health))),
      riderName,
      stabled: Boolean(h.stabled),
      canTame: !h.tamed && tameBlockedReason === null,
      tameBlockedReason,
      canMount: !campaignEnded && h.tamed && h.health >= HORSE_MIN_RIDEABLE_HEALTH && !h.riderPawnId && hasFreeRider,
      canDismount: !campaignEnded && h.tamed && Boolean(h.riderPawnId),
    };
  });

  const nextWildHorse = wildHorses[0] ?? null;
  const tameNextWildHorseBlockedReason = campaignEnded
    ? 'Campaign ended'
    : !nextWildHorse
      ? 'No wild horses sighted'
      : rawFoodStock < HORSE_TAME_RAW_FOOD_COST
        ? `Need ${HORSE_TAME_RAW_FOOD_COST} Raw Food`
        : null;

  // Civic Landmarks (Mayor's Manor, Town Council Hall, Wedding Pavilion)
  const mayorId = mayorPets.mayorId ?? office.mayor?.id ?? null;
  const mayorName = mayorPets.mayorName ?? (office.mayor ? sanitizeDepthUiText(office.mayor.name, 'Mayor') : null);
  const engagedCouples = extractEngagedCouplesReadOnly(s);
  const landmarkPlan = planMayorAndCivicLandmarks({
    day: safeDay,
    population: livingPawns.length,
    architectureTier: 2,
    mayorId,
    mayorName,
    existingLandmarks: mayorPets.builtLandmarks,
    pendingLandmarks: mayorPets.pendingLandmarks,
    engagedCouples,
    resources: resourcePool,
  });

  const orderById = new Map(landmarkPlan.orders.map((o) => [o.landmarkId, o]));
  const builtSet = new Set<CivicLandmarkId>(mayorPets.builtLandmarks);
  const pendingSet = new Set<CivicLandmarkId>(mayorPets.pendingLandmarks);

  const landmarks: Wave32CivicLandmarkViewModel[] = WAVE32_CIVIC_LANDMARK_ORDER.map((id) => {
    const order = orderById.get(id);
    const bp = order?.blueprint ?? getCivicLandmarkBlueprint(id, 2) ?? CIVIC_LANDMARK_BLUEPRINTS[id];
    const isBuilt = builtSet.has(id);
    const isQueued = !isBuilt && pendingSet.has(id);
    const isPlanned = !isBuilt && !isQueued && Boolean(order);

    let status: Wave32CivicLandmarkViewModel['status'] = 'locked';
    let statusLabel = 'Milestone Locked';
    let reason =
      id === 'mayor_manor'
        ? 'Unlocks once a Mayor is elected.'
        : id === 'council_hall'
          ? 'Unlocks at 5+ colonists.'
          : 'Unlocks when a bonded couple becomes engaged.';

    if (isBuilt) {
      status = 'built';
      statusLabel = 'Built';
      reason = bp.purpose;
    } else if (isQueued) {
      status = 'queued';
      statusLabel = 'Funded & Queued';
      reason = 'Materials funded; builders will raise this landmark.';
    } else if (isPlanned && order) {
      status = 'planned';
      statusLabel = order.affordable ? 'Ready to Fund' : 'Awaiting Materials';
      reason = sanitizeDepthUiText(order.reason, bp.purpose);
    }

    const canFund = !campaignEnded && isPlanned && Boolean(order?.affordable);
    const fundBlockedReason = campaignEnded
      ? 'Campaign ended'
      : isBuilt
        ? 'Already built'
        : isQueued
          ? 'Already funded'
          : !order
            ? 'Milestone not yet met'
            : !order.affordable
              ? 'Insufficient materials'
              : null;

    return {
      id,
      name: bp.name,
      shortName: bp.shortName,
      dimensionsLabel: `${bp.width}x${bp.height}`,
      status,
      statusLabel,
      prestigeBonus: bp.prestigeBonus,
      beautyBonus: bp.beautyBonus,
      costLabel: formatWave32MaterialCost(order?.materialCost ?? bp.materialCost),
      canFund,
      fundBlockedReason,
      reason,
    };
  });

  const petsAndLandmarksVm: Wave32PetsStableLandmarksViewModel = {
    livingPetCount: livingPets.length,
    maxPetCap: MAX_COMPANION_PETS,
    rawFoodStock,
    dailyPetUpkeepRawFood: bonuses.dailyRawFoodUpkeep,
    bonuses,
    speciesOptions,
    ownedPets,
    totalHorseCount: herd.length,
    maxHorseCap: MAX_HORSE_HERD_CAP,
    wildHorseCount: wildHorses.length,
    tamedHorseCount,
    mountedRiderCount,
    mountedMapSpeedLabel: `${MOUNTED_MAP_SPEED_MULTIPLIER.toFixed(2)}x map`,
    mountedCaravanSpeedLabel: `${MOUNTED_CARAVAN_SPEED_MULTIPLIER.toFixed(2)}x caravan`,
    horseTameCostRawFood: HORSE_TAME_RAW_FOOD_COST,
    horses: horseItems,
    nextWildHorseId: nextWildHorse?.id ?? null,
    canTameNextWildHorse: tameNextWildHorseBlockedReason === null,
    tameNextWildHorseBlockedReason,
    builtLandmarkCount: mayorPets.builtLandmarks.length,
    totalLandmarkCount: WAVE32_CIVIC_LANDMARK_ORDER.length,
    landmarks,
    landmarksSummary: sanitizeDepthUiText(landmarkPlan.summary, 'Civic landmarks evaluated.'),
    campaignEnded,
  };

  return {
    government: governmentVm,
    petsAndLandmarks: petsAndLandmarksVm,
  };
}

/**
 * 1-tap Charter of Tolerance / Civil War resolution action.
 * Uses pure `resolveCivilWar` when a conflict/faction exists, or affirms civic charter in peacetime.
 */
export function resolveColonyCivilWarAction(
  state: GameState,
  resolution: CivilWarResolution
): {
  ok: boolean;
  newRegime?: GovernmentRegimeId;
  exiledLeaderName?: string | null;
  message: string;
} {
  if (state.gameOver || state.victory) {
    return { ok: false, message: 'Cannot alter colony governance after the campaign ends.' };
  }
  const s = state as StateWithOptionalDepth;
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const govState = ensureMutableGovernmentState(s);
  const activeCivilWar = govState.government.civilWar && !govState.government.civilWar.resolved
    ? govState.government.civilWar
    : null;

  if (resolution === 'armed_suppression') {
    if (!activeCivilWar || (activeCivilWar.stage !== 'sectarian_clash' && activeCivilWar.stage !== 'civil_war')) {
      return { ok: false, message: 'Armed suppression is only available during an active clash or civil war.' };
    }
  }
  if (resolution === 'exile_rebel_leader' && !activeCivilWar && govState.factions.length === 0) {
    return { ok: false, message: 'No active dissident leader to exile.' };
  }

  if (activeCivilWar || govState.factions.length > 0) {
    const res = resolveCivilWar({
      government: govState.government,
      factions: govState.factions,
      resolution,
      day: safeDay,
      hour: Math.floor(s.hour || 12),
      colonyName: s.colonyName || 'RimFront Colony',
      defenseCorps: govState.defenseCorps,
      seed: (s.mapSeed ?? 1337) + safeDay * 71,
    });
    govState.government = res.government;
    govState.factions = res.factions;
    if (res.exiledLeaderProfile) {
      govState.exiledLeaders = [...govState.exiledLeaders, res.exiledLeaderProfile].slice(-6);
    }
    const headline = res.chronicle[0]?.headline;
    return {
      ok: true,
      newRegime: res.newRegime,
      exiledLeaderName: res.exiledLeaderProfile?.name ?? null,
      message: sanitizeDepthUiText(
        headline,
        `Resolved crisis via ${resolution === 'charter_of_tolerance' ? 'Charter of Tolerance' : resolution === 'exile_rebel_leader' ? 'Exile of Rebel Leader' : resolution === 'armed_suppression' ? 'Armed Suppression' : 'Regime Transition'}.`
      ),
    };
  }

  // Peacetime Charter of Tolerance affirmation: lowers Dictator drift and affirms Frontier Republic
  if (resolution === 'charter_of_tolerance') {
    const gov = govState.government;
    const changed =
      gov.regime !== 'frontier_republic' ||
      gov.dictatorshipDrift > 0 ||
      gov.emergencyPowersActive;
    if (!changed) {
      return {
        ok: false,
        newRegime: gov.regime,
        message: 'Frontier Republic already operates under a stable Charter of Tolerance.',
      };
    }
    gov.formerRegime = gov.regime !== 'frontier_republic' ? gov.regime : gov.formerRegime;
    gov.regime = 'frontier_republic';
    gov.emergencyPowersActive = false;
    gov.dictatorshipDrift = Math.max(0, gov.dictatorshipDrift - 25);
    gov.publicLegitimacy = Math.min(96, gov.publicLegitimacy + 10);
    gov.taxOrRationPolicy = 'balanced_tithe';
    gov.activeDecrees = [];
    return {
      ok: true,
      newRegime: gov.regime,
      message: `Enacted Charter of Tolerance: Frontier Republic affirmed (Legitimacy ${gov.publicLegitimacy}%, Dictator drift ${gov.dictatorshipDrift}%).`,
    };
  }

  return { ok: false, message: 'No active civil conflict requires this resolution.' };
}

/**
 * 1-tap Military Defense Corps muster using pure `assignMilitaryDefenseCorps`.
 */
export function reorganizeDefenseCorpsAction(state: GameState): {
  ok: boolean;
  captainName?: string | null;
  guardCount?: number;
  message: string;
} {
  if (state.gameOver || state.victory) {
    return { ok: false, message: 'Cannot reorganize the Defense Corps after the campaign ends.' };
  }
  const s = state as StateWithOptionalDepth;
  const living = getLivingColonyPawns(s);
  if (living.length === 0) {
    return { ok: false, message: 'No healthy colonists available for the Military Defense Corps.' };
  }
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const govState = ensureMutableGovernmentState(s);
  const candidates = buildDefenseCandidatesFromState(s, govState.government.rulerPawnId);
  const res = assignMilitaryDefenseCorps({
    colonists: candidates,
    day: safeDay,
    hour: Math.floor(s.hour || 8),
    regime: govState.government.regime,
    civilWarActive: Boolean(
      govState.government.civilWar &&
        !govState.government.civilWar.resolved &&
        govState.government.civilWar.stage === 'civil_war'
    ),
    previousCaptainId: govState.defenseCorps.captainPawnId,
  });
  govState.defenseCorps = res.corps;
  const cap = res.corps.captainName ? sanitizeDepthUiText(res.corps.captainName, 'Captain') : 'Unassigned';
  return {
    ok: true,
    captainName: res.corps.captainName,
    guardCount: res.corps.guards.length,
    message: `Defense Corps mustered: ${res.corps.guards.length}/${res.corps.targetGuardCount} guards under Captain ${cap}.`,
  };
}

/**
 * Paid 1-tap companion pet adoption using pure `adoptCompanionPet`.
 * Atomically debits real `PET_ADOPTION_RAW_FOOD_COST` (2 Raw Food) — zero freebies.
 */
export function adoptColonyPetAction(
  state: GameState,
  species: PetSpeciesId
): {
  ok: boolean;
  petName?: string;
  rawFoodSpent: number;
  message: string;
} {
  if (state.gameOver || state.victory) {
    return { ok: false, rawFoodSpent: 0, message: 'Cannot adopt companion pets after the campaign ends.' };
  }
  const spec = PET_SPECIES_SPECS[species];
  if (!spec) {
    return { ok: false, rawFoodSpent: 0, message: 'Selected pet species is not recognized.' };
  }
  const s = state as StateWithOptionalDepth;
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const mayorPets = ensureMutableMayorPetsState(s);
  const pool = WAVE32_PET_NAME_POOLS[species];
  const petName = pool[mayorPets.pets.length % pool.length] ?? spec.name;

  const bondedIds = new Set(
    mayorPets.pets.filter((p) => p.alive && p.bondedMasterId).map((p) => p.bondedMasterId!)
  );
  const living = getLivingColonyPawns(s);
  const master = living.find((p) => !bondedIds.has(p.id)) ?? living[0] ?? null;

  const res = adoptCompanionPet(
    mayorPets.pets,
    {
      name: petName,
      species,
      bondedMasterId: master?.id ?? null,
      bondedMasterName: master ? sanitizeDepthUiText(master.name, 'Colonist') : null,
      day: safeDay,
      seed: (s.mapSeed ?? 1337) + safeDay * 37 + mayorPets.pets.length * 17,
    },
    s.resources
  );

  if (!res.ok) {
    return {
      ok: false,
      rawFoodSpent: 0,
      message: sanitizeDepthUiText(res.reason, `Unable to adopt ${spec.name}.`),
    };
  }

  mayorPets.pets = res.pets;
  if (res.remainingResources && typeof res.remainingResources.raw_food === 'number' && s.resources) {
    s.resources.raw_food = res.remainingResources.raw_food;
  }

  return {
    ok: true,
    petName: res.pet?.name ?? petName,
    rawFoodSpent: res.rawFoodSpent,
    message: sanitizeDepthUiText(
      res.reason,
      `Adopted ${petName} (${spec.name}) for ${res.rawFoodSpent} Raw Food.`
    ),
  };
}

/**
 * Paid 1-tap wild horse taming using pure `attemptTameHorseFromResources`.
 * Debits real `HORSE_TAME_RAW_FOOD_COST` (4 Raw Food) — zero freebies.
 */
export function tameWildHorseAction(
  state: GameState,
  horseId?: string
): {
  ok: boolean;
  horseName?: string;
  tameProgress?: number;
  newlyTamed?: boolean;
  rawFoodSpent: number;
  message: string;
} {
  if (state.gameOver || state.victory) {
    return { ok: false, rawFoodSpent: 0, message: 'Cannot tame horses after the campaign ends.' };
  }
  const s = state as StateWithOptionalDepth;
  const horses = ensureMutableHorses(s);
  const target = horseId
    ? horses.find((h) => h.id === horseId)
    : horses.find((h) => !h.tamed && h.health > 0);

  if (!target) {
    return { ok: false, rawFoodSpent: 0, message: 'No wild horse available to tame right now.' };
  }

  const living = getLivingColonyPawns(s);
  const bestHandlerSkill = living.reduce(
    (best, p) => Math.max(best, Math.round(p.skills?.growing ?? 4), Math.round(p.skills?.medical ?? 4)),
    5
  );
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const seed = (s.mapSeed ?? 1337) + safeDay * 59 + Math.round(target.tameProgress);
  const res = attemptTameHorseFromResources(target, bestHandlerSkill, s.resources, seed);

  return {
    ok: res.ok,
    horseName: target.name,
    tameProgress: res.tameProgress,
    newlyTamed: res.newlyTamed,
    rawFoodSpent: res.rawFoodSpent,
    message: sanitizeDepthUiText(res.chronicleLine, res.ok ? `Taming ${target.name} progressed.` : 'Horse taming blocked.'),
  };
}

/**
 * 1-tap Mount / Dismount toggle using pure `assignHorseMount` / `dismountHorse`.
 */
export function toggleHorseMountAction(
  state: GameState,
  horseId: string,
  pawnId?: string
): {
  ok: boolean;
  mounted: boolean;
  message: string;
} {
  if (state.gameOver || state.victory) {
    return { ok: false, mounted: false, message: 'Cannot change mounted riders after the campaign ends.' };
  }
  const s = state as StateWithOptionalDepth;
  const horses = ensureMutableHorses(s);
  const target = horses.find((h) => h.id === horseId);
  if (!target) {
    return { ok: false, mounted: false, message: 'Horse not found in the colony stable.' };
  }

  if (target.riderPawnId) {
    const prevName = sanitizeDepthUiText(resolvePawnName(s, target.riderPawnId), 'Rider');
    const dis = dismountHorse(horses, target.riderPawnId, true);
    return {
      ok: dis.ok,
      mounted: false,
      message: dis.ok ? `${prevName} dismounted and stabled ${target.name}.` : 'Unable to dismount horse.',
    };
  }

  const living = getLivingColonyPawns(s).filter((p) => !p.isYouth && !p.downed);
  const mountedSet = new Set(horses.filter((h) => h.tamed && h.riderPawnId).map((h) => h.riderPawnId!));
  const rider =
    (pawnId ? living.find((p) => p.id === pawnId) : null) ??
    living.find((p) => !mountedSet.has(p.id)) ??
    null;

  if (!rider) {
    return { ok: false, mounted: false, message: 'No unmounted adult colonist is available to ride.' };
  }

  const res = assignHorseMount(horses, target.id, rider.id);
  const riderName = sanitizeDepthUiText(rider.name, 'Rider');
  return {
    ok: res.ok,
    mounted: res.ok,
    message: res.ok
      ? `${riderName} mounted ${target.name} (${MOUNTED_MAP_SPEED_MULTIPLIER.toFixed(2)}x map / ${MOUNTED_CARAVAN_SPEED_MULTIPLIER.toFixed(2)}x caravan).`
      : sanitizeDepthUiText(res.chronicleLine, 'Unable to assign mount.'),
  };
}

/**
 * Paid 1-tap Civic Landmark blueprint funding using pure `planMayorAndCivicLandmarks` + `fundCivicLandmarkOrder`.
 * Atomically debits real Wood/Stone/Steel/Components/Silver — zero freebies.
 */
export function fundCivicLandmarkAction(
  state: GameState,
  landmarkId: CivicLandmarkId
): {
  ok: boolean;
  message: string;
} {
  if (state.gameOver || state.victory) {
    return { ok: false, message: 'Cannot fund civic landmarks after the campaign ends.' };
  }
  const s = state as StateWithOptionalDepth;
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const mayorPets = ensureMutableMayorPetsState(s);
  const living = getLivingColonyPawns(s);
  const office = Array.isArray(s.pawns) ? leadership(s) : { mayor: undefined };

  const plan = planMayorAndCivicLandmarks({
    day: safeDay,
    population: living.length,
    architectureTier: 2,
    mayorId: mayorPets.mayorId ?? office.mayor?.id ?? null,
    mayorName: mayorPets.mayorName ?? office.mayor?.name ?? null,
    existingLandmarks: mayorPets.builtLandmarks,
    pendingLandmarks: mayorPets.pendingLandmarks,
    engagedCouples: extractEngagedCouplesReadOnly(s),
    resources: s.resources,
  });

  const order = plan.orders.find((o) => o.landmarkId === landmarkId);
  if (!order) {
    return { ok: false, message: 'This civic landmark is already funded, built, or not yet unlocked.' };
  }

  const funded = fundCivicLandmarkOrder(order, s.resources);
  if (!funded.ok) {
    return { ok: false, message: sanitizeDepthUiText(funded.reason, 'Insufficient materials to fund landmark.') };
  }

  if (typeof funded.remainingResources.wood === 'number') s.resources.wood = funded.remainingResources.wood;
  if (typeof funded.remainingResources.stone === 'number') s.resources.stone = funded.remainingResources.stone;
  if (typeof funded.remainingResources.steel === 'number') s.resources.steel = funded.remainingResources.steel;
  if (typeof funded.remainingResources.component === 'number') {
    s.resources.component = funded.remainingResources.component;
  }
  if (typeof funded.remainingResources.silver === 'number') s.resources.silver = funded.remainingResources.silver;

  if (!mayorPets.pendingLandmarks.includes(landmarkId)) {
    mayorPets.pendingLandmarks.push(landmarkId);
  }

  return {
    ok: true,
    message: sanitizeDepthUiText(funded.reason, `Funded ${order.blueprint.name}.`),
  };
}

// ============================================================================
// WAVE 39: NORLAND NOBLE COURT, STEWARD MANDATES, KNOWLEDGE BOOKS & MECH BAY
// ============================================================================

export const WAVE39_COUNTER_PLOT_SILVER_COST = SCHEMER_BRIBE_SILVER_COST;
export const WAVE39_BOOK_TRANSCRIBE_WOOD_COST = 20;
export const WAVE39_BOOK_TRANSCRIBE_SILVER_COST = 10;

const WAVE39_BRIBE_TARGET_LABELS: Record<CoupBribeTarget, string> = {
  guards: 'Palace Guards',
  clergy: 'Court Clergy',
  rival_faction: 'Rival Faction',
};

const WAVE39_BOOK_SOURCE_LABELS: Record<KnowledgeBookSource, string> = {
  caravan: 'Caravan Trade',
  vault: 'Ancient Vault',
  heist: 'Covert Heist',
  transcribed: 'Transcribed Volume',
};

const WAVE39_MECH_ORDER: readonly BiotechHelperMech[] = ['agrihand', 'lifter', 'constructoid'] as const;

const WAVE39_MECH_SHORT_NAMES: Record<BiotechHelperMech, 'Agrihand' | 'Lifter' | 'Constructoid'> = {
  agrihand: 'Agrihand',
  lifter: 'Lifter',
  constructoid: 'Constructoid',
};

export interface Wave39StewardMandateViewModel {
  stewardId: string;
  stewardName: string;
  assignedBuildingCount: number;
  maxBuildings: number;
  issuedDay: number;
  expiresDay: number;
  daysRemaining: number;
  active: boolean;
  expired: boolean;
  needsRenewal: boolean;
  efficiencyBonusPct: number;
  statusLabel: 'Active' | 'Expires Today' | 'Expired';
  countdownLabel: string;
  canRenew: boolean;
  renewBlockedReason: string | null;
}

export interface Wave39NobleIntrigueViewModel {
  nobleId: string;
  name: string;
  loyalty: number;
  ambition: number;
  jealousy: number;
  personalSilver: number;
  companionLongingDays: number;
  longingWarning: boolean;
  isSchemer: boolean;
  loyaltyWarning: boolean;
  exposed: boolean;
  coupPlotProgress: number;
  bribeTargetLabel: string | null;
  statusLabel: 'Coup Plot Active' | 'Active Schemer' | 'Low Loyalty Risk' | 'Plot Exposed' | 'Loyal Noble';
  counterPlotSilverCost: number;
  canCounterPlot: boolean;
  counterPlotBlockedReason: string | null;
}

export interface Wave39KnowledgeBookViewModel {
  id: string;
  doctrineId: string;
  doctrineLabel: string;
  title: string;
  copies: number;
  livingMastersCount: number;
  livingMasterNames: string[];
  sourceLabel: string;
  mortalLossWarning: boolean;
  isLost: boolean;
  riskLabel: 'Sole-Master Mortal-Loss Risk' | 'Knowledge Lost' | 'Fragile (1 Copy)' | 'Preserved';
  warningMessage: string | null;
  transcribeWoodCost: number;
  transcribeSilverCost: number;
  canTranscribe: boolean;
  transcribeBlockedReason: string | null;
}

export interface Wave39BiotechMechItemViewModel {
  kind: BiotechHelperMech;
  shortName: 'Agrihand' | 'Lifter' | 'Constructoid';
  name: string;
  roleSummary: string;
  activeCount: number;
  gestatingCount: number;
  gestationDays: number;
  gestatorPowerW: number;
  rechargePowerW: number;
  steelCost: number;
  componentCost: number;
  costLabel: string;
  techUnlocked: boolean;
  canAfford: boolean;
  underCap: boolean;
  statusLabel: string;
  canGestate: boolean;
  gestateBlockedReason: string | null;
}

export interface Wave39CourtMechsViewModel {
  day: number;
  campaignEnded: boolean;
  silverStock: number;
  woodStock: number;
  steelStock: number;
  componentStock: number;
  court: {
    mandates: Wave39StewardMandateViewModel[];
    activeMandateCount: number;
    expiredMandateCount: number;
    mandateDurationDays: number;
    stewardEfficiencyBonusPct: number;
    canIssueFirstMandate: boolean;
    defaultStewardCandidateName: string | null;
    nobles: Wave39NobleIntrigueViewModel[];
    activeSchemerCount: number;
    loyaltyWarningCount: number;
    maxCoupPlotProgress: number;
    counterPlotSilverCost: number;
    books: Wave39KnowledgeBookViewModel[];
    mortalLossRiskCount: number;
    lostDoctrineCount: number;
    lostDoctrineLabels: string[];
  };
  mechBay: {
    techId: DeepTechId;
    techName: string;
    techUnlocked: boolean;
    activeMechCount: number;
    gestatingMechCount: number;
    totalCommittedMechs: number;
    maxMechCap: number;
    mechs: Wave39BiotechMechItemViewModel[];
  };
}

function formatWave39EnglishLabel(raw: string | undefined | null, fallback: string): string {
  const cleaned = (raw ?? '').trim();
  if (!cleaned) return fallback;
  if (cleaned.includes('_') || cleaned.includes('-')) {
    const words = cleaned
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    if (words.length > 0) {
      return sanitizeDepthUiText(words.join(' '), fallback);
    }
  }
  return sanitizeDepthUiText(cleaned, fallback);
}

function readReadOnlyNorlandCourtState(s: StateWithOptionalDepth): NorlandCourtCombatState {
  const raw =
    s.livingExpansion?.norlandCourt ?? s.norlandCourt ?? s.grandWorldAtlas?.norlandCourt;
  if (raw && typeof raw === 'object') {
    return {
      version: 1,
      lastSteppedDay: typeof raw.lastSteppedDay === 'number' ? raw.lastSteppedDay : Math.max(1, Math.floor(s.day || 1)),
      mandates: Array.isArray(raw.mandates) ? raw.mandates : [],
      nobles: Array.isArray(raw.nobles) ? raw.nobles : [],
      books: Array.isArray(raw.books) ? raw.books : [],
      lostDoctrines: Array.isArray(raw.lostDoctrines) ? raw.lostDoctrines : [],
      shadowOpLog: Array.isArray(raw.shadowOpLog) ? raw.shadowOpLog : [],
      activeExperiments: Array.isArray(raw.activeExperiments) ? raw.activeExperiments : [],
      completedExperimentIds: Array.isArray(raw.completedExperimentIds) ? raw.completedExperimentIds : [],
    };
  }
  return createInitialNorlandCourtCombatState();
}

function ensureMutableNorlandCourtState(s: StateWithOptionalDepth): NorlandCourtCombatState {
  if (s.livingExpansion?.norlandCourt && typeof s.livingExpansion.norlandCourt === 'object') {
    return s.livingExpansion.norlandCourt;
  }
  if (s.norlandCourt && typeof s.norlandCourt === 'object') {
    return s.norlandCourt;
  }
  if (s.grandWorldAtlas?.norlandCourt && typeof s.grandWorldAtlas.norlandCourt === 'object') {
    return s.grandWorldAtlas.norlandCourt;
  }
  const created = createInitialNorlandCourtCombatState();
  created.lastSteppedDay = Math.max(1, Math.floor(s.day || 1));
  if (!s.livingExpansion || typeof s.livingExpansion !== 'object') {
    s.livingExpansion = {};
  }
  s.livingExpansion.norlandCourt = created;
  return created;
}

function readReadOnlyArchEvoState(s: StateWithOptionalDepth): ArchitecturalEvolutionState {
  const raw = s.livingExpansion?.architecturalEvolution ?? s.architecturalEvolution;
  if (raw && typeof raw === 'object') {
    return raw;
  }
  return createInitialArchitecturalEvolutionState();
}

function ensureMutableArchEvoState(s: StateWithOptionalDepth): ArchitecturalEvolutionState {
  if (s.livingExpansion?.architecturalEvolution && typeof s.livingExpansion.architecturalEvolution === 'object') {
    return s.livingExpansion.architecturalEvolution;
  }
  if (s.architecturalEvolution && typeof s.architecturalEvolution === 'object') {
    return s.architecturalEvolution;
  }
  const created = createInitialArchitecturalEvolutionState();
  if (!s.livingExpansion || typeof s.livingExpansion !== 'object') {
    s.livingExpansion = {};
  }
  s.livingExpansion.architecturalEvolution = created;
  return created;
}

function collectWave39UnlockedTechSet(s: StateWithOptionalDepth): Set<DeepTechId> {
  const merged = new Set<DeepTechId>();
  for (const id of normalizeUnlockedTechs(s.deepTechUnlocked)) {
    merged.add(id);
  }
  for (const id of normalizeUnlockedTechs(s.research?.unlocked)) {
    merged.add(id);
  }
  return merged;
}

function resolveWave39StewardName(
  s: StateWithOptionalDepth,
  nobles: readonly NoblePsycheState[],
  stewardId: string
): string {
  const nobleMatch = nobles.find((n) => n.nobleId === stewardId && n.name);
  if (nobleMatch?.name) {
    return formatWave39EnglishLabel(nobleMatch.name, 'Noble Steward');
  }
  const pawns = Array.isArray(s.pawns) ? s.pawns : [];
  const pawnMatch = pawns.find((p) => p.id === stewardId && p.name);
  if (pawnMatch?.name) {
    return formatWave39EnglishLabel(pawnMatch.name, 'Noble Steward');
  }
  const resolved = resolvePawnName(s, stewardId);
  if (resolved !== 'Former Resident' && resolved !== 'Unassigned') {
    return formatWave39EnglishLabel(resolved, 'Noble Steward');
  }
  return formatWave39EnglishLabel(stewardId, 'Noble Steward');
}

function resolveWave39LivingBookMasters(
  s: StateWithOptionalDepth,
  book: KnowledgeBook
): string[] {
  const pawns = Array.isArray(s.pawns) ? s.pawns : [];
  const memorials = Array.isArray(s.memorials) ? s.memorials : [];
  const deadIds = new Set<string>([
    ...pawns.filter((p) => p.dead).map((p) => p.id),
    ...memorials.map((m) => m.id),
  ]);
  const rawMasters = Array.isArray(book.masteredByPawnIds) ? book.masteredByPawnIds : [];
  return rawMasters.filter((id) => typeof id === 'string' && id.trim().length > 0 && !deadIds.has(id));
}

/**
 * Pure zero-mutation Wave 39 view-model for:
 * 1) Norland Noble Court, 3-Day Steward Mandates, Schemer Intrigue & Physical Knowledge Books
 * 2) Biotech Helper Mech Bay (Agrihand, Lifter, Constructoid)
 */
export function buildWave39CourtMechsViewModel(state: GameState): Wave39CourtMechsViewModel {
  const s = (state ?? {}) as StateWithOptionalDepth;
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const campaignEnded = Boolean(s.gameOver || s.victory);
  const livingPawns = getLivingColonyPawns(s);

  const silverStock =
    s.resources && Number.isFinite(s.resources.silver) ? Math.max(0, Math.floor(s.resources.silver)) : 0;
  const woodStock =
    s.resources && Number.isFinite(s.resources.wood) ? Math.max(0, Math.floor(s.resources.wood)) : 0;
  const steelStock =
    s.resources && Number.isFinite(s.resources.steel) ? Math.max(0, Math.floor(s.resources.steel)) : 0;
  const componentStock =
    s.resources && Number.isFinite(s.resources.component)
      ? Math.max(0, Math.floor(s.resources.component ?? 0))
      : 0;

  // -------------------------------------------------------------------------
  // 1. Norland Noble Court, 3-Day Steward Mandates & Schemer Intrigue
  // -------------------------------------------------------------------------
  const courtState = readReadOnlyNorlandCourtState(s);
  const noblesRaw = courtState.nobles;
  const mandatesRaw = courtState.mandates;
  const booksRaw = courtState.books;

  const mandates: Wave39StewardMandateViewModel[] = mandatesRaw.slice(0, 8).map((m) => {
    const evalRes = evaluateStewardMandate(m, safeDay);
    const statusLabel: Wave39StewardMandateViewModel['statusLabel'] = evalRes.expired
      ? 'Expired'
      : evalRes.daysRemaining === 0
        ? 'Expires Today'
        : 'Active';
    const countdownLabel = evalRes.expired
      ? 'Expired'
      : evalRes.daysRemaining === 0
        ? 'Due today'
        : `${evalRes.daysRemaining}d left`;

    return {
      stewardId: m.stewardId,
      stewardName: resolveWave39StewardName(s, noblesRaw, m.stewardId),
      assignedBuildingCount: evalRes.assignedBuildingCount,
      maxBuildings: STEWARD_MAX_BUILDINGS,
      issuedDay: Math.max(1, Math.floor(m.issuedDay)),
      expiresDay: Math.max(1, Math.floor(m.expiresDay)),
      daysRemaining: evalRes.daysRemaining,
      active: evalRes.active,
      expired: evalRes.expired,
      needsRenewal: evalRes.needsRenewal,
      efficiencyBonusPct: Math.round(evalRes.efficiencyBonus * 100),
      statusLabel,
      countdownLabel,
      canRenew: !campaignEnded,
      renewBlockedReason: campaignEnded ? 'Campaign ended' : null,
    };
  });

  const activeMandateCount = mandates.filter((m) => m.active).length;
  const expiredMandateCount = mandates.filter((m) => m.expired).length;

  const office = Array.isArray(s.pawns) ? leadership(s) : { mayor: undefined, steward: undefined };
  const defaultCandidate = office.steward ?? office.mayor ?? livingPawns[0] ?? null;
  const defaultStewardCandidateName = defaultCandidate
    ? formatWave39EnglishLabel(defaultCandidate.name, 'Senior Steward')
    : null;
  const canIssueFirstMandate = !campaignEnded && mandates.length === 0 && Boolean(defaultCandidate);

  const nobles: Wave39NobleIntrigueViewModel[] = noblesRaw.slice(0, 8).map((n, idx) => {
    const nobleId = n.nobleId ?? `noble-${idx + 1}`;
    const name = formatWave39EnglishLabel(n.name ?? resolvePawnName(s, nobleId), `Noble ${idx + 1}`);
    const loyalty = Math.max(0, Math.min(100, Math.round(n.loyalty ?? 0)));
    const ambition = Math.max(0, Math.min(100, Math.round(n.ambition ?? 0)));
    const jealousy = Math.max(0, Math.min(100, Math.round(n.jealousy ?? 0)));
    const personalSilver = Math.max(0, Math.floor(n.personalSilver ?? 0));
    const companionLongingDays = Math.max(0, Math.floor(n.companionLongingDays ?? 0));
    const longingWarning = !n.hasPartner && companionLongingDays >= COMPANION_LONGING_STRESS_DAY;
    const exposed = Boolean(n.exposed);
    const coupPlotProgress = Math.max(0, Math.min(100, Math.round(n.coupPlotProgress ?? 0)));
    const isSchemer =
      !exposed &&
      (Boolean(n.isSchemer) || (loyalty < SCHEMER_MAX_LOYALTY && ambition >= SCHEMER_MIN_AMBITION));
    const loyaltyWarning = !exposed && (isSchemer || loyalty < SCHEMER_MAX_LOYALTY || coupPlotProgress > 0);
    const bribeTargetLabel = n.bribeTarget
      ? WAVE39_BRIBE_TARGET_LABELS[n.bribeTarget] ?? formatWave39EnglishLabel(n.bribeTarget, 'Court Target')
      : null;

    const statusLabel: Wave39NobleIntrigueViewModel['statusLabel'] = exposed
      ? 'Plot Exposed'
      : coupPlotProgress > 0
        ? 'Coup Plot Active'
        : isSchemer
          ? 'Active Schemer'
          : loyalty < SCHEMER_MAX_LOYALTY
            ? 'Low Loyalty Risk'
            : 'Loyal Noble';

    const needsCounterPlot = !exposed && (isSchemer || coupPlotProgress > 0 || loyalty < SCHEMER_MAX_LOYALTY);
    let counterPlotBlockedReason: string | null = null;
    if (campaignEnded) {
      counterPlotBlockedReason = 'Campaign ended';
    } else if (exposed) {
      counterPlotBlockedReason = 'Plot already exposed';
    } else if (!needsCounterPlot) {
      counterPlotBlockedReason = 'Noble is loyal';
    } else if (silverStock < WAVE39_COUNTER_PLOT_SILVER_COST) {
      counterPlotBlockedReason = `Need ${WAVE39_COUNTER_PLOT_SILVER_COST} Silver`;
    }

    return {
      nobleId,
      name,
      loyalty,
      ambition,
      jealousy,
      personalSilver,
      companionLongingDays,
      longingWarning,
      isSchemer,
      loyaltyWarning,
      exposed,
      coupPlotProgress,
      bribeTargetLabel,
      statusLabel,
      counterPlotSilverCost: WAVE39_COUNTER_PLOT_SILVER_COST,
      canCounterPlot: counterPlotBlockedReason === null,
      counterPlotBlockedReason,
    };
  });

  const activeSchemerCount = nobles.filter((n) => n.isSchemer).length;
  const loyaltyWarningCount = nobles.filter((n) => n.loyaltyWarning).length;
  const maxCoupPlotProgress = nobles.reduce((mx, n) => Math.max(mx, n.coupPlotProgress), 0);

  const books: Wave39KnowledgeBookViewModel[] = booksRaw.slice(0, 12).map((b) => {
    const copies = Math.max(0, Math.floor(b.copies ?? 0));
    const livingMasterIds = resolveWave39LivingBookMasters(s, b);
    const livingMastersCount = livingMasterIds.length;
    const livingMasterNames = livingMasterIds.map((id) => resolveWave39StewardName(s, noblesRaw, id));
    const mortalLossWarning = copies <= 0 && livingMastersCount === 1;
    const isLost = copies <= 0 && livingMastersCount === 0;
    const doctrineLabel = formatWave39EnglishLabel(b.doctrineId, 'Frontier Doctrine');
    const title = formatWave39EnglishLabel(b.title, doctrineLabel);
    const sourceLabel =
      WAVE39_BOOK_SOURCE_LABELS[b.source] ?? formatWave39EnglishLabel(b.source, 'Colony Archive');

    const riskLabel: Wave39KnowledgeBookViewModel['riskLabel'] = isLost
      ? 'Knowledge Lost'
      : mortalLossWarning
        ? 'Sole-Master Mortal-Loss Risk'
        : copies <= 1 && livingMastersCount <= 1
          ? 'Fragile (1 Copy)'
          : 'Preserved';

    const warningMessage = isLost
      ? '0 copies and 0 living masters remain — this doctrine is lost.'
      : mortalLossWarning
        ? `Sole keeper ${livingMasterNames[0] ?? 'Scholar'} with 0 backup copies — death will erase this doctrine permanently.`
        : null;

    let transcribeBlockedReason: string | null = null;
    if (campaignEnded) {
      transcribeBlockedReason = 'Campaign ended';
    } else if (livingMastersCount === 0) {
      transcribeBlockedReason = 'No living master to transcribe';
    } else if (
      woodStock < WAVE39_BOOK_TRANSCRIBE_WOOD_COST ||
      silverStock < WAVE39_BOOK_TRANSCRIBE_SILVER_COST
    ) {
      transcribeBlockedReason = `Need ${WAVE39_BOOK_TRANSCRIBE_WOOD_COST} Wood & ${WAVE39_BOOK_TRANSCRIBE_SILVER_COST} Silver`;
    }

    return {
      id: b.id,
      doctrineId: b.doctrineId,
      doctrineLabel,
      title,
      copies,
      livingMastersCount,
      livingMasterNames,
      sourceLabel,
      mortalLossWarning,
      isLost,
      riskLabel,
      warningMessage,
      transcribeWoodCost: WAVE39_BOOK_TRANSCRIBE_WOOD_COST,
      transcribeSilverCost: WAVE39_BOOK_TRANSCRIBE_SILVER_COST,
      canTranscribe: transcribeBlockedReason === null,
      transcribeBlockedReason,
    };
  });

  const mortalLossRiskCount = books.filter((b) => b.mortalLossWarning).length;
  const lostDoctrineLabels = Array.from(new Set(courtState.lostDoctrines))
    .slice(0, 6)
    .map((d) => formatWave39EnglishLabel(d, 'Lost Doctrine'));
  const lostDoctrineCount = Math.max(
    lostDoctrineLabels.length,
    books.filter((b) => b.isLost).length
  );

  // -------------------------------------------------------------------------
  // 2. Biotech Helper Mech Bay (Agrihand, Lifter, Constructoid)
  // -------------------------------------------------------------------------
  const unlockedSet = collectWave39UnlockedTechSet(s);
  const biotechTechNode = DEEP_TECH_BY_ID.biotech_gestation;
  const techUnlocked =
    unlockedSet.has('biotech_gestation') ||
    (unlockedSet.has('electricity') && unlockedSet.has('mechanized_farming'));

  const archEvo = readReadOnlyArchEvoState(s);
  const helperMechs: readonly ActiveHelperMech[] = Array.isArray(archEvo.helperMechs)
    ? archEvo.helperMechs
    : [];
  const gestationJobs: readonly MechGestationJob[] = Array.isArray(archEvo.gestationJobs)
    ? archEvo.gestationJobs
    : [];

  const activeMechCount = helperMechs.filter((m) => m.active).length;
  const gestatingMechCount = gestationJobs.length;
  const totalCommittedMechs = helperMechs.length + gestationJobs.length;
  const underCap = totalCommittedMechs < MAX_COLONY_HELPER_MECHS;

  const mechs: Wave39BiotechMechItemViewModel[] = WAVE39_MECH_ORDER.map((kind) => {
    const spec = BIOTECH_MECH_SPECS[kind];
    const activeCount = helperMechs.filter((m) => m.kind === kind && m.active).length;
    const gestatingCount = gestationJobs.filter((j) => j.mechKind === kind).length;
    const canAfford = steelStock >= spec.cost.steel && componentStock >= spec.cost.component;

    let gestateBlockedReason: string | null = null;
    if (campaignEnded) {
      gestateBlockedReason = 'Campaign ended';
    } else if (!techUnlocked) {
      gestateBlockedReason = `Requires ${biotechTechNode.name}`;
    } else if (!underCap) {
      gestateBlockedReason = `Mech cap reached (${MAX_COLONY_HELPER_MECHS}/${MAX_COLONY_HELPER_MECHS})`;
    } else if (!canAfford) {
      gestateBlockedReason = `Need ${spec.cost.steel} Steel & ${spec.cost.component} Components`;
    }

    const statusLabel =
      activeCount > 0
        ? `${activeCount} Active${gestatingCount > 0 ? ` · ${gestatingCount} Gestating` : ''}`
        : gestatingCount > 0
          ? `${gestatingCount} Gestating`
          : !techUnlocked
            ? 'Tech Locked'
            : !underCap
              ? 'Bay Full'
              : !canAfford
                ? 'Needs Materials'
                : 'Ready to Gestate';

    return {
      kind,
      shortName: WAVE39_MECH_SHORT_NAMES[kind],
      name: spec.name,
      roleSummary: spec.role,
      activeCount,
      gestatingCount,
      gestationDays: spec.gestationDays,
      gestatorPowerW: spec.gestatorPowerDrawW,
      rechargePowerW: spec.activeRechargePowerW,
      steelCost: spec.cost.steel,
      componentCost: spec.cost.component,
      costLabel: `${spec.cost.steel} Steel · ${spec.cost.component} Components`,
      techUnlocked,
      canAfford,
      underCap,
      statusLabel,
      canGestate: gestateBlockedReason === null,
      gestateBlockedReason,
    };
  });

  return {
    day: safeDay,
    campaignEnded,
    silverStock,
    woodStock,
    steelStock,
    componentStock,
    court: {
      mandates,
      activeMandateCount,
      expiredMandateCount,
      mandateDurationDays: STEWARD_MANDATE_DURATION_DAYS,
      stewardEfficiencyBonusPct: Math.round(STEWARD_EFFICIENCY_BONUS * 100),
      canIssueFirstMandate,
      defaultStewardCandidateName,
      nobles,
      activeSchemerCount,
      loyaltyWarningCount,
      maxCoupPlotProgress,
      counterPlotSilverCost: WAVE39_COUNTER_PLOT_SILVER_COST,
      books,
      mortalLossRiskCount,
      lostDoctrineCount,
      lostDoctrineLabels,
    },
    mechBay: {
      techId: 'biotech_gestation',
      techName: biotechTechNode.name,
      techUnlocked,
      activeMechCount,
      gestatingMechCount,
      totalCommittedMechs,
      maxMechCap: MAX_COLONY_HELPER_MECHS,
      mechs,
    },
  };
}

/**
 * 1-tap Renew (or issue first) 3-Day Norland Steward Mandate.
 */
export function renewStewardMandateAction(
  state: GameState,
  stewardId?: string
): { ok: boolean; mandate?: StewardMandate; message: string } {
  if (state.gameOver || state.victory) {
    return { ok: false, message: 'Campaign has ended.' };
  }
  const s = state as StateWithOptionalDepth;
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const court = ensureMutableNorlandCourtState(s);

  const existingIdx = stewardId
    ? court.mandates.findIndex((m) => m.stewardId === stewardId)
    : -1;

  if (existingIdx >= 0) {
    const existing = court.mandates[existingIdx];
    const renewed = renewStewardMandate(existing, safeDay);
    court.mandates[existingIdx] = renewed;
    court.lastSteppedDay = Math.max(court.lastSteppedDay, safeDay);
    const name = resolveWave39StewardName(s, court.nobles, renewed.stewardId);
    return {
      ok: true,
      mandate: renewed,
      message: `Renewed 3-day steward mandate for ${name} (expires Day ${renewed.expiresDay}, +${Math.round(STEWARD_EFFICIENCY_BONUS * 100)}% output).`,
    };
  }

  const living = getLivingColonyPawns(s);
  const office = Array.isArray(s.pawns) ? leadership(s) : { mayor: undefined, steward: undefined };
  const targetId = stewardId ?? office.steward?.id ?? office.mayor?.id ?? living[0]?.id;
  if (!targetId) {
    return { ok: false, message: 'No living steward available for a 3-day mandate.' };
  }

  const buildingCount = Math.min(
    STEWARD_MAX_BUILDINGS,
    Math.max(2, Array.isArray(s.tiles) ? Math.min(STEWARD_MAX_BUILDINGS, Math.max(2, living.length)) : 3)
  );
  const issued = issueStewardMandate(targetId, buildingCount, safeDay);
  court.mandates.push(issued);
  court.lastSteppedDay = Math.max(court.lastSteppedDay, safeDay);
  const name = resolveWave39StewardName(s, court.nobles, issued.stewardId);
  return {
    ok: true,
    mandate: issued,
    message: `Issued 3-day steward mandate to ${name} (${issued.assignedBuildingCount} buildings, expires Day ${issued.expiresDay}).`,
  };
}

/**
 * Paid Counter-Plot action against a scheming or low-loyalty noble.
 * Spends real colony Silver (40 Silver — zero freebies), boosts loyalty,
 * and neutralizes active coup plot progress.
 */
export function executeCourtCounterPlotAction(
  state: GameState,
  nobleId: string
): {
  ok: boolean;
  silverSpent: number;
  loyalty?: number;
  coupPlotProgress?: number;
  message: string;
} {
  if (state.gameOver || state.victory) {
    return { ok: false, silverSpent: 0, message: 'Campaign has ended.' };
  }
  const s = state as StateWithOptionalDepth;
  const availableSilver =
    s.resources && Number.isFinite(s.resources.silver) ? Math.max(0, Math.floor(s.resources.silver)) : 0;
  if (availableSilver < WAVE39_COUNTER_PLOT_SILVER_COST) {
    return {
      ok: false,
      silverSpent: 0,
      message: `Need ${WAVE39_COUNTER_PLOT_SILVER_COST} Silver to fund a Counter-Plot (have ${availableSilver}).`,
    };
  }

  const court = ensureMutableNorlandCourtState(s);
  const noble = court.nobles.find((n) => n.nobleId === nobleId);
  if (!noble) {
    return { ok: false, silverSpent: 0, message: 'Noble not found in the court roster.' };
  }
  if (noble.exposed) {
    return { ok: false, silverSpent: 0, message: 'This plot has already been exposed and neutralized.' };
  }

  const buyOff = buyOffSchemer(noble, s.resources, WAVE39_COUNTER_PLOT_SILVER_COST);
  if (!buyOff.ok) {
    return {
      ok: false,
      silverSpent: 0,
      message: `Need ${WAVE39_COUNTER_PLOT_SILVER_COST} Silver to fund a Counter-Plot.`,
    };
  }

  if (noble.isSchemer || (noble.coupPlotProgress ?? 0) > 0) {
    exposeSchemerPlot(noble);
  }

  const nobleName = formatWave39EnglishLabel(noble.name ?? noble.nobleId, 'Court Noble');
  return {
    ok: true,
    silverSpent: buyOff.silverSpent,
    loyalty: noble.loyalty,
    coupPlotProgress: noble.coupPlotProgress ?? 0,
    message: `Counter-Plot succeeded (${buyOff.silverSpent} Silver): neutralized ${nobleName}'s intrigue (loyalty ${noble.loyalty}%).`,
  };
}

/**
 * Paid Physical Knowledge Book transcription action (20 Wood + 10 Silver — zero freebies)
 * to eliminate sole-master mortal-loss risk by creating a physical backup volume.
 */
export function transcribeCourtBookAction(
  state: GameState,
  bookId: string
): {
  ok: boolean;
  woodSpent: number;
  silverSpent: number;
  copies?: number;
  message: string;
} {
  if (state.gameOver || state.victory) {
    return { ok: false, woodSpent: 0, silverSpent: 0, message: 'Campaign has ended.' };
  }
  const s = state as StateWithOptionalDepth;
  const court = ensureMutableNorlandCourtState(s);
  const book = court.books.find((b) => b.id === bookId);
  if (!book) {
    return { ok: false, woodSpent: 0, silverSpent: 0, message: 'Knowledge Book not found.' };
  }

  const livingMasters = resolveWave39LivingBookMasters(s, book);
  const masterId = livingMasters[0];
  if (!masterId) {
    return {
      ok: false,
      woodSpent: 0,
      silverSpent: 0,
      message: 'No living master is available to transcribe a backup copy.',
    };
  }

  const res = transcribeKnowledgeBook(
    book,
    masterId,
    WAVE39_BOOK_TRANSCRIBE_WOOD_COST,
    s.resources,
    WAVE39_BOOK_TRANSCRIBE_SILVER_COST
  );
  if (!res.ok) {
    return {
      ok: false,
      woodSpent: 0,
      silverSpent: 0,
      copies: res.copies,
      message: `Need ${WAVE39_BOOK_TRANSCRIBE_WOOD_COST} Wood & ${WAVE39_BOOK_TRANSCRIBE_SILVER_COST} Silver to transcribe "${formatWave39EnglishLabel(book.title, 'Knowledge Book')}".`,
    };
  }

  return {
    ok: true,
    woodSpent: res.woodSpent,
    silverSpent: res.silverSpent,
    copies: res.copies,
    message: `Transcribed backup copy of "${formatWave39EnglishLabel(book.title, 'Knowledge Book')}" (${res.woodSpent} Wood, ${res.silverSpent} Silver · ${res.copies} copies).`,
  };
}

/**
 * Paid Biotech Helper Mech gestation action (Agrihand / Lifter / Constructoid).
 * Spends real Steel (55) and Components (4) — zero freebies — and enforces the 6-mech colony cap.
 */
export function gestateBiotechHelperMechAction(
  state: GameState,
  kind: BiotechHelperMech
): {
  ok: boolean;
  job?: MechGestationJob;
  steelSpent: number;
  componentSpent: number;
  message: string;
} {
  if (state.gameOver || state.victory) {
    return { ok: false, steelSpent: 0, componentSpent: 0, message: 'Campaign has ended.' };
  }
  const s = state as StateWithOptionalDepth;
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const spec = BIOTECH_MECH_SPECS[kind];
  const unlockedSet = collectWave39UnlockedTechSet(s);
  const techUnlocked =
    unlockedSet.has('biotech_gestation') ||
    (unlockedSet.has('electricity') && unlockedSet.has('mechanized_farming'));

  if (!techUnlocked) {
    return {
      ok: false,
      steelSpent: 0,
      componentSpent: 0,
      message: `Requires ${DEEP_TECH_BY_ID.biotech_gestation.name} before gestating ${spec.name}.`,
    };
  }

  const archEvo = ensureMutableArchEvoState(s);
  const effectiveTechs: string[] = Array.from(unlockedSet);
  if (unlockedSet.has('biotech_gestation')) {
    effectiveTechs.push('electricity', 'biotech_mechs');
  }

  const res = startMechGestation({
    mechKind: kind,
    currentDay: safeDay,
    resources: {
      wood: s.resources?.wood ?? 0,
      stone: s.resources?.stone ?? 0,
      steel: s.resources?.steel ?? 0,
      component: s.resources?.component ?? 0,
    },
    unlockedTech: effectiveTechs,
    hasMechGestator: true,
    existingMechs: archEvo.helperMechs,
    activeJobs: archEvo.gestationJobs,
  });

  if (!res.ok || !res.job) {
    const reasonText =
      res.reason === 'mech_cap_reached'
        ? `Colony mech bay cap reached (${MAX_COLONY_HELPER_MECHS}/${MAX_COLONY_HELPER_MECHS}).`
        : res.reason === 'insufficient_resources'
          ? `Need ${spec.cost.steel} Steel & ${spec.cost.component} Components to gestate ${spec.name}.`
          : `Unable to start ${spec.name} gestation.`;
    return { ok: false, steelSpent: 0, componentSpent: 0, message: reasonText };
  }

  s.resources.steel = Math.max(0, Math.floor(s.resources.steel) - res.debitedCost.steel);
  s.resources.component = Math.max(0, Math.floor(s.resources.component ?? 0) - res.debitedCost.component);
  archEvo.gestationJobs.push(res.job);

  return {
    ok: true,
    job: res.job,
    steelSpent: res.debitedCost.steel,
    componentSpent: res.debitedCost.component,
    message: `Started ${spec.name} gestation (${res.debitedCost.steel} Steel, ${res.debitedCost.component} Components · ${spec.gestationDays}d).`,
  };
}

// ============================================================================
// WAVE 43: DYNASTY MARRIAGES / CHILDREN SCHOOLING & EXPERIMENTAL INNOVATION LAB
// ============================================================================

export type Wave43ChildGrowthStage = 'infant' | 'child' | 'apprentice' | 'young_adult';
export type Wave43ChildGrowthStageLabel = 'Infant' | 'Child' | 'Apprentice' | 'Young Adult';
export type Wave43InnovationDomain =
  | 'civic'
  | 'agronomy'
  | 'cybernetics'
  | 'culture'
  | 'defense'
  | 'logistics';
export type Wave43InnovationStatus = 'proposed' | 'active' | 'completed';

export interface Wave43MarriageViewModel {
  id: string;
  spouseAId: string;
  spouseBId: string;
  spouseAName: string;
  spouseBName: string;
  houseName: string;
  marriedDay: number;
  householdStatus: 'Newlywed' | 'Established Household' | 'Growing Family' | 'Legacy Household';
  childCount: number;
  harmonyPct: number;
}

export interface Wave43ChildSchoolingViewModel {
  id: string;
  name: string;
  parentNames: string[];
  stage: Wave43ChildGrowthStage;
  stageLabel: Wave43ChildGrowthStageLabel;
  ageYears: number;
  schoolingPct: number;
  mentorName: string | null;
  inheritedTraits: string[];
  graduated: boolean;
}

export interface Wave43InnovationViewModel {
  id: string;
  title: string;
  domain: Wave43InnovationDomain;
  domainLabel: string;
  status: Wave43InnovationStatus;
  statusLabel: 'Proposed' | 'In R&D' | 'Completed';
  proposerName: string;
  steelCost: number;
  silverCost: number;
  componentCost: number;
  progressPct: number;
  expectedModifier: string;
  canFund: boolean;
  fundBlockedReason: string | null;
}

export interface Wave43DynastyInnovViewModel {
  day: number;
  campaignEnded: boolean;
  hasLiveData: boolean;
  steelStock: number;
  silverStock: number;
  componentStock: number;
  marriages: Wave43MarriageViewModel[];
  children: Wave43ChildSchoolingViewModel[];
  innovations: Wave43InnovationViewModel[];
  marriedCoupleCount: number;
  childCount: number;
  apprenticeCount: number;
  avgSchoolingPct: number;
  proposedInnovationCount: number;
  activeInnovationCount: number;
  completedInnovationCount: number;
}

export interface Wave43FundInnovationResult {
  ok: boolean;
  proposalId: string;
  title: string;
  steelSpent: number;
  silverSpent: number;
  componentSpent: number;
  progressPct: number;
  chronicleEntry: string | null;
  message: string;
}

interface Wave43CatalogEntry {
  id: string;
  title: string;
  domain: Wave43InnovationDomain;
  steelCost: number;
  silverCost: number;
  componentCost: number;
  expectedModifier: string;
}

const WAVE43_DOMAIN_LABELS: Record<Wave43InnovationDomain, string> = {
  civic: 'Civic',
  agronomy: 'Agronomy',
  cybernetics: 'Cybernetics',
  culture: 'Culture',
  defense: 'Defense',
  logistics: 'Logistics',
};

const WAVE43_STAGE_LABELS: Record<Wave43ChildGrowthStage, Wave43ChildGrowthStageLabel> = {
  infant: 'Infant',
  child: 'Child',
  apprentice: 'Apprentice',
  young_adult: 'Young Adult',
};

export const WAVE43_INNOVATION_CATALOG: readonly Wave43CatalogEntry[] = [
  {
    id: 'geothermal_greenhouse_dome',
    title: 'Geothermal Greenhouse Dome',
    domain: 'agronomy',
    steelCost: 45,
    silverCost: 40,
    componentCost: 2,
    expectedModifier: '+12% Crop Yield & Frost Shelter',
  },
  {
    id: 'acoustic_peace_bell',
    title: 'Acoustic Peace-Bell',
    domain: 'civic',
    steelCost: 35,
    silverCost: 50,
    componentCost: 1,
    expectedModifier: '+8% Colony Mood & -15% Unrest',
  },
  {
    id: 'bionic_apprenticeship_guild',
    title: 'Bionic Apprenticeship Guild',
    domain: 'cybernetics',
    steelCost: 55,
    silverCost: 60,
    componentCost: 3,
    expectedModifier: '+15% Apprentice Schooling & +8% Craft Speed',
  },
  {
    id: 'solar_night_market',
    title: 'Solar Night Market',
    domain: 'culture',
    steelCost: 30,
    silverCost: 45,
    componentCost: 1,
    expectedModifier: '+10% Trade Goodwill & +6% Evening Joy',
  },
  {
    id: 'kinetic_rail_pylon',
    title: 'Kinetic Rail-Pylon',
    domain: 'defense',
    steelCost: 60,
    silverCost: 50,
    componentCost: 3,
    expectedModifier: '+12% Turret Range & +10% Perimeter Armor',
  },
  {
    id: 'clockwork_postal_automata',
    title: 'Clockwork Postal Automata',
    domain: 'logistics',
    steelCost: 40,
    silverCost: 35,
    componentCost: 2,
    expectedModifier: '+10% Haul Speed & +8% Workshop Supply',
  },
];

const WAVE43_CATALOG_BY_ID: Record<string, Wave43CatalogEntry> = Object.fromEntries(
  WAVE43_INNOVATION_CATALOG.map((entry) => [entry.id, entry])
);

function formatWave43EnglishText(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (trimmed.includes('_') || (!trimmed.includes(' ') && trimmed.includes('-'))) {
    return formatWave39EnglishLabel(trimmed, fallback);
  }
  return sanitizeDepthUiText(trimmed, fallback);
}

function normalizeWave43Stage(rawStage: unknown, ageYears: number): Wave43ChildGrowthStage {
  if (typeof rawStage === 'string') {
    const k = rawStage.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (k === 'infant' || k === 'baby' || k === 'toddler') return 'infant';
    if (k === 'child' || k === 'kid' || k === 'pupil') return 'child';
    if (k === 'apprentice' || k === 'youth' || k === 'teen' || k === 'student') return 'apprentice';
    if (k === 'young_adult' || k === 'adult' || k === 'graduate') return 'young_adult';
  }
  if (ageYears < 3) return 'infant';
  if (ageYears < 12) return 'child';
  if (ageYears < 17) return 'apprentice';
  return 'young_adult';
}

function normalizeWave43Domain(rawDomain: unknown): Wave43InnovationDomain {
  if (typeof rawDomain === 'string') {
    const k = rawDomain.trim().toLowerCase();
    if (
      k === 'civic' ||
      k === 'agronomy' ||
      k === 'cybernetics' ||
      k === 'culture' ||
      k === 'defense' ||
      k === 'logistics'
    ) {
      return k;
    }
  }
  return 'civic';
}

function normalizeWave43Status(rawStatus: unknown, progressPct: number): Wave43InnovationStatus {
  if (typeof rawStatus === 'string') {
    const k = rawStatus.trim().toLowerCase();
    if (k === 'completed' || k === 'done' || k === 'complete' || k === 'finished') return 'completed';
    if (k === 'active' || k === 'in_progress' || k === 'researching' || k === 'funded') return 'active';
    if (k === 'proposed' || k === 'queued' || k === 'pending') return 'proposed';
  }
  if (progressPct >= 100) return 'completed';
  if (progressPct > 0) return 'active';
  return 'proposed';
}

function parseWave43RawDynastyInnov(s: StateWithOptionalDepth): Record<string, unknown> | null {
  const raw = s.livingExpansion?.dynastyInnov ?? s.wave43DynastyInnov;
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
}

function readWave43Number(obj: Record<string, unknown>, keys: string[], fallback: number): number {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return fallback;
}

function resolveWave43PawnLabel(s: StateWithOptionalDepth, idOrName: unknown, fallback: string): string {
  if (typeof idOrName !== 'string' || !idOrName.trim()) return fallback;
  const trimmed = idOrName.trim();
  const pawns = Array.isArray(s.pawns) ? s.pawns : [];
  const byId = pawns.find((p) => p.id === trimmed);
  if (byId?.name) return formatWave43EnglishText(byId.name, fallback);
  return formatWave43EnglishText(trimmed, fallback);
}

/**
 * Pure zero-mutation Wave 43 view-model passively reading `livingExpansion.dynastyInnov`
 * (with read-only fallback from colony pawns, family ledger, and canonical frontier proposals).
 */
export function buildWave43DynastyInnovViewModel(state: GameState): Wave43DynastyInnovViewModel {
  const s = (state ?? {}) as StateWithOptionalDepth;
  const safeDay = Math.max(1, Math.floor(s.day || 1));
  const campaignEnded = Boolean(s.gameOver || s.victory);
  const livingPawns = getLivingColonyPawns(s);

  const steelStock =
    s.resources && Number.isFinite(s.resources.steel) ? Math.max(0, Math.floor(s.resources.steel)) : 0;
  const silverStock =
    s.resources && Number.isFinite(s.resources.silver) ? Math.max(0, Math.floor(s.resources.silver)) : 0;
  const componentStock =
    s.resources && Number.isFinite(s.resources.component)
      ? Math.max(0, Math.floor(s.resources.component ?? 0))
      : 0;

  const rawDynasty = parseWave43RawDynastyInnov(s);
  const hasLiveData = rawDynasty !== null;

  // -------------------------------------------------------------------------
  // 1. Married Couples & Household Status
  // -------------------------------------------------------------------------
  const rawMarriages = Array.isArray(rawDynasty?.marriages)
    ? (rawDynasty.marriages as unknown[])
    : Array.isArray(rawDynasty?.couples)
      ? (rawDynasty.couples as unknown[])
      : [];

  const marriages: Wave43MarriageViewModel[] = [];
  for (let i = 0; i < Math.min(8, rawMarriages.length); i++) {
    const item = rawMarriages[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const spouseAId = String(rec.spouseAId ?? rec.partnerAId ?? rec.a ?? `spouse_a_${i + 1}`);
    const spouseBId = String(rec.spouseBId ?? rec.partnerBId ?? rec.b ?? `spouse_b_${i + 1}`);
    const spouseAName =
      typeof rec.spouseAName === 'string' && rec.spouseAName.trim()
        ? formatWave43EnglishText(rec.spouseAName, 'Settler')
        : resolveWave43PawnLabel(s, spouseAId, `Settler ${i * 2 + 1}`);
    const spouseBName =
      typeof rec.spouseBName === 'string' && rec.spouseBName.trim()
        ? formatWave43EnglishText(rec.spouseBName, 'Settler')
        : resolveWave43PawnLabel(s, spouseBId, `Settler ${i * 2 + 2}`);
    const marriedDay = Math.max(1, Math.floor(readWave43Number(rec, ['marriedDay', 'weddingDay', 'day', 'd'], safeDay)));
    const childCount = Math.max(0, Math.floor(readWave43Number(rec, ['childCount', 'childrenCount', 'kids'], 0)));
    const harmonyPct = Math.max(0, Math.min(100, Math.round(readWave43Number(rec, ['harmonyPct', 'harmony', 'affinity'], 82))));
    const daysMarried = Math.max(0, safeDay - marriedDay);
    const explicitStatus = typeof rec.householdStatus === 'string' ? rec.householdStatus.trim() : '';
    const householdStatus: Wave43MarriageViewModel['householdStatus'] =
      explicitStatus === 'Newlywed' ||
      explicitStatus === 'Established Household' ||
      explicitStatus === 'Growing Family' ||
      explicitStatus === 'Legacy Household'
        ? explicitStatus
        : childCount >= 2 || daysMarried >= 15
          ? 'Legacy Household'
          : childCount > 0
            ? 'Growing Family'
            : daysMarried < 4
              ? 'Newlywed'
              : 'Established Household';
    const rawHouse =
      typeof rec.houseName === 'string' && rec.houseName.trim()
        ? formatWave43EnglishText(rec.houseName, `House ${spouseAName.split(' ').pop() ?? 'Frontier'}`)
        : `House ${spouseAName.split(' ').pop() ?? 'Frontier'}`;

    marriages.push({
      id: String(rec.id ?? `marriage-${i + 1}`),
      spouseAId,
      spouseBId,
      spouseAName,
      spouseBName,
      houseName: rawHouse,
      marriedDay,
      householdStatus,
      childCount,
      harmonyPct,
    });
  }

  // Pure read-only fallback: detect spouse links from state.relationships if no bridge marriages yet
  if (marriages.length === 0 && livingPawns.length >= 2 && s.relationships) {
    const seenPairs = new Set<string>();
    for (const pawn of livingPawns) {
      const rels = s.relationships[pawn.id] ?? {};
      for (const [otherId, rel] of Object.entries(rels)) {
        if (!rel || rel.status !== 'spouse') continue;
        const pairKey = [pawn.id, otherId].sort().join('::');
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        const partner = livingPawns.find((p) => p.id === otherId);
        if (!partner) continue;
        const spouseAName = formatWave43EnglishText(pawn.name, 'Settler');
        const spouseBName = formatWave43EnglishText(partner.name, 'Settler');
        const surname = spouseAName.split(' ').pop() ?? 'Frontier';
        marriages.push({
          id: `household-${marriages.length + 1}`,
          spouseAId: pawn.id,
          spouseBId: partner.id,
          spouseAName,
          spouseBName,
          houseName: `House ${surname}`,
          marriedDay: Math.max(1, safeDay - 3),
          householdStatus: 'Established Household',
          childCount: 0,
          harmonyPct: Math.max(
            50,
            Math.min(
              100,
              Math.round(
                (rel as { score?: number; affinity?: number }).score ??
                  (rel as { affinity?: number }).affinity ??
                  80
              )
            )
          ),
        });
        if (marriages.length >= 8) break;
      }
      if (marriages.length >= 8) break;
    }
  }

  // -------------------------------------------------------------------------
  // 2. Children & Apprentices Schooling
  // -------------------------------------------------------------------------
  const rawChildren = Array.isArray(rawDynasty?.children)
    ? (rawDynasty.children as unknown[])
    : Array.isArray(rawDynasty?.youth)
      ? (rawDynasty.youth as unknown[])
      : [];

  const children: Wave43ChildSchoolingViewModel[] = [];
  for (let i = 0; i < Math.min(10, rawChildren.length); i++) {
    const item = rawChildren[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const ageYears = Math.max(0, Math.floor(readWave43Number(rec, ['ageYears', 'age', 'a'], 8)));
    const stage = normalizeWave43Stage(rec.stage ?? rec.lifeStage ?? rec.st, ageYears);
    const schoolingPct = Math.max(
      0,
      Math.min(100, Math.round(readWave43Number(rec, ['schoolingPct', 'schooling', 'progressPct', 'sc'], stage === 'young_adult' ? 100 : 25)))
    );
    const rawTraits = Array.isArray(rec.inheritedTraits)
      ? rec.inheritedTraits
      : Array.isArray(rec.traits)
        ? rec.traits
        : typeof rec.inheritedTrait === 'string' && rec.inheritedTrait.trim()
          ? [rec.inheritedTrait]
          : typeof rec.trait === 'string' && rec.trait.trim()
            ? [rec.trait]
            : [];
    const inheritedTraits = rawTraits
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .slice(0, 4)
      .map((t) => formatWave43EnglishText(t, 'Resilient'));

    const rawParents = Array.isArray(rec.parentNames)
      ? rec.parentNames
      : Array.isArray(rec.parentIds)
        ? rec.parentIds
        : [];
    const parentNames = rawParents
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .slice(0, 2)
      .map((p) => resolveWave43PawnLabel(s, p, 'Parent'));

    const mentorRaw = rec.mentorName ?? rec.mentorId ?? rec.mentor;
    const mentorName =
      typeof mentorRaw === 'string' && mentorRaw.trim()
        ? resolveWave43PawnLabel(s, mentorRaw, 'Colony Mentor')
        : null;

    children.push({
      id: String(rec.id ?? rec.childId ?? `child-${i + 1}`),
      name: formatWave43EnglishText(rec.name, `Frontier Youth ${i + 1}`),
      parentNames,
      stage,
      stageLabel: WAVE43_STAGE_LABELS[stage],
      ageYears,
      schoolingPct,
      mentorName,
      inheritedTraits: inheritedTraits.length > 0 ? inheritedTraits : ['Frontier Born'],
      graduated: stage === 'young_adult' || schoolingPct >= 100,
    });
  }

  // Pure read-only fallback: inspect youth colonists on state.pawns if bridge children absent
  if (children.length === 0) {
    const youthPawns = livingPawns.filter((p) => p.isYouth || (typeof p.age === 'number' && p.age < 20));
    for (let i = 0; i < Math.min(8, youthPawns.length); i++) {
      const yp = youthPawns[i];
      const ageYears = Math.max(0, Math.floor(yp.age ?? 10));
      const stage = normalizeWave43Stage(undefined, ageYears);
      const schoolingPct =
        stage === 'young_adult'
          ? 100
          : stage === 'apprentice'
            ? Math.min(95, 55 + Math.max(0, ageYears - 12) * 8)
            : stage === 'child'
              ? Math.min(54, 15 + Math.max(0, ageYears - 3) * 4)
              : 5;
      const traits =
        typeof yp.trait === 'string' && yp.trait.trim().length > 0
          ? [formatWave43EnglishText(yp.trait, 'Quick Learner')]
          : ['Frontier Born'];
      children.push({
        id: yp.id,
        name: formatWave43EnglishText(yp.name, `Youth ${i + 1}`),
        parentNames: [],
        stage,
        stageLabel: WAVE43_STAGE_LABELS[stage],
        ageYears,
        schoolingPct,
        mentorName: livingPawns.find((p) => p.id !== yp.id && !p.isYouth)?.name ?? null,
        inheritedTraits: traits.length > 0 ? traits : ['Frontier Born'],
        graduated: stage === 'young_adult',
      });
    }
  }

  // -------------------------------------------------------------------------
  // 3. Active & Proposed Colony Experimental Innovations
  // -------------------------------------------------------------------------
  const rawInnovations = Array.isArray(rawDynasty?.innovations)
    ? (rawDynasty.innovations as unknown[])
    : Array.isArray(rawDynasty?.proposals)
      ? (rawDynasty.proposals as unknown[])
      : [];

  const defaultProposer = livingPawns[0]?.name
    ? formatWave43EnglishText(livingPawns[0].name, 'Lead Researcher')
    : 'Colony Lab';

  const innovations: Wave43InnovationViewModel[] = [];
  const seenInnovIds = new Set<string>();

  const buildInnovationVm = (input: {
    id: string;
    title: string;
    domain: Wave43InnovationDomain;
    status: Wave43InnovationStatus;
    proposerName: string;
    steelCost: number;
    silverCost: number;
    componentCost: number;
    progressPct: number;
    expectedModifier: string;
  }): Wave43InnovationViewModel => {
    const statusLabel: Wave43InnovationViewModel['statusLabel'] =
      input.status === 'completed' ? 'Completed' : input.status === 'active' ? 'In R&D' : 'Proposed';

    let fundBlockedReason: string | null = null;
    if (campaignEnded) {
      fundBlockedReason = 'Campaign ended';
    } else if (input.status === 'completed') {
      fundBlockedReason = 'Breakthrough completed';
    } else if (input.status === 'active') {
      fundBlockedReason = 'Already funded in R&D';
    } else {
      const missing: string[] = [];
      if (steelStock < input.steelCost) missing.push(`${input.steelCost} Steel`);
      if (silverStock < input.silverCost) missing.push(`${input.silverCost} Silver`);
      if (componentStock < input.componentCost) missing.push(`${input.componentCost} Components`);
      if (missing.length > 0) {
        fundBlockedReason = `Need ${missing.join(', ')}`;
      }
    }

    return {
      ...input,
      domainLabel: WAVE43_DOMAIN_LABELS[input.domain],
      statusLabel,
      canFund: fundBlockedReason === null,
      fundBlockedReason,
    };
  };

  for (let i = 0; i < Math.min(12, rawInnovations.length); i++) {
    const item = rawInnovations[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = String(rec.id ?? rec.proposalId ?? `innovation_${i + 1}`);
    if (seenInnovIds.has(id)) continue;
    seenInnovIds.add(id);

    const catalogMatch = WAVE43_CATALOG_BY_ID[id];
    const progressPct = Math.max(
      0,
      Math.min(100, Math.round(readWave43Number(rec, ['progressPct', 'progress', 'pr'], 0)))
    );
    const status = normalizeWave43Status(rec.status ?? rec.st, progressPct);
    const costObj = rec.cost && typeof rec.cost === 'object' ? (rec.cost as Record<string, unknown>) : {};
    const steelCost = Math.max(
      1,
      Math.floor(readWave43Number(rec, ['steelCost'], readWave43Number(costObj, ['steel'], catalogMatch?.steelCost ?? 40)))
    );
    const silverCost = Math.max(
      1,
      Math.floor(readWave43Number(rec, ['silverCost'], readWave43Number(costObj, ['silver'], catalogMatch?.silverCost ?? 40)))
    );
    const componentCost = Math.max(
      1,
      Math.floor(
        readWave43Number(
          rec,
          ['componentCost'],
          readWave43Number(costObj, ['component', 'components'], catalogMatch?.componentCost ?? 2)
        )
      )
    );

    const domain = normalizeWave43Domain(rec.domain ?? rec.d ?? catalogMatch?.domain);
    const title =
      typeof rec.title === 'string' && rec.title.trim()
        ? formatWave43EnglishText(rec.title, catalogMatch?.title ?? 'Frontier Prototype')
        : catalogMatch?.title ?? formatWave43EnglishText(id, 'Frontier Prototype');
    const expectedModifier =
      typeof rec.expectedModifier === 'string' && rec.expectedModifier.trim()
        ? formatWave43EnglishText(rec.expectedModifier, catalogMatch?.expectedModifier ?? '+10% Colony Efficiency')
        : typeof rec.modifierSummary === 'string' && rec.modifierSummary.trim()
          ? formatWave43EnglishText(rec.modifierSummary, catalogMatch?.expectedModifier ?? '+10% Colony Efficiency')
          : catalogMatch?.expectedModifier ?? '+10% Colony Efficiency';
    const proposerName =
      typeof rec.proposerName === 'string' && rec.proposerName.trim()
        ? formatWave43EnglishText(rec.proposerName, defaultProposer)
        : typeof rec.proposerId === 'string' && rec.proposerId.trim()
          ? resolveWave43PawnLabel(s, rec.proposerId, defaultProposer)
          : defaultProposer;

    innovations.push(
      buildInnovationVm({
        id,
        title,
        domain,
        status,
        proposerName,
        steelCost,
        silverCost,
        componentCost,
        progressPct: status === 'completed' ? 100 : progressPct,
        expectedModifier,
      })
    );
  }

  // Pure read-only fallback: expose 3 frontier innovation proposals when bridge has none yet
  if (innovations.length === 0) {
    for (let i = 0; i < 3; i++) {
      const cat = WAVE43_INNOVATION_CATALOG[i];
      const proposer = livingPawns[i % Math.max(1, livingPawns.length)]?.name
        ? formatWave43EnglishText(livingPawns[i % Math.max(1, livingPawns.length)].name, defaultProposer)
        : defaultProposer;
      innovations.push(
        buildInnovationVm({
          id: cat.id,
          title: cat.title,
          domain: cat.domain,
          status: 'proposed',
          proposerName: proposer,
          steelCost: cat.steelCost,
          silverCost: cat.silverCost,
          componentCost: cat.componentCost,
          progressPct: 0,
          expectedModifier: cat.expectedModifier,
        })
      );
    }
  }

  const marriedCoupleCount = marriages.length;
  const childCount = children.length;
  const apprenticeCount = children.filter((c) => c.stage === 'apprentice').length;
  const avgSchoolingPct =
    children.length > 0
      ? Math.round(children.reduce((acc, c) => acc + c.schoolingPct, 0) / children.length)
      : 0;
  const proposedInnovationCount = innovations.filter((inv) => inv.status === 'proposed').length;
  const activeInnovationCount = innovations.filter((inv) => inv.status === 'active').length;
  const completedInnovationCount = innovations.filter((inv) => inv.status === 'completed').length;

  return {
    day: safeDay,
    campaignEnded,
    hasLiveData,
    steelStock,
    silverStock,
    componentStock,
    marriages,
    children,
    innovations,
    marriedCoupleCount,
    childCount,
    apprenticeCount,
    avgSchoolingPct,
    proposedInnovationCount,
    activeInnovationCount,
    completedInnovationCount,
  };
}

function appendWave43ChronicleEntry(state: GameState, title: string, detail: string): string {
  const day = Math.max(1, Math.floor(state.day ?? 1));
  const hourVal = Number.isFinite(state.hour) ? state.hour : 12;
  const hh = String(Math.floor(hourVal) % 24).padStart(2, '0');
  const mm = String(Math.floor((hourVal % 1) * 60)).padStart(2, '0');
  const line = `D${day} ${hh}:${mm} — ${title}: ${detail}`;
  if (!Array.isArray(state.eventLog)) state.eventLog = [];
  state.eventLog.unshift(line);
  if (state.eventLog.length > 24) state.eventLog.length = 24;

  if (!Array.isArray(state.eventHistory)) state.eventHistory = [];
  state.eventHistory.unshift({
    id: `w43_innov_${day}_${state.eventHistory.length + 1}`,
    day,
    hour: hourVal,
    severity: 'good',
    title,
    detail,
  });
  if (state.eventHistory.length > 60) state.eventHistory.length = 60;
  return line;
}

/**
 * 1-tap paid zero-freebie Colony Experimental Innovation funding action.
 * Deducts real Steel, Silver, and Components with a strict zero-mutation shortfall guard
 * and records a plain-English Colony Chronicle entry on success.
 */
export function fundWave43ColonyInnovationAction(
  state: GameState,
  proposalId: string
): Wave43FundInnovationResult {
  const cleanId = typeof proposalId === 'string' ? proposalId.trim() : '';
  if (!state || state.gameOver || state.victory) {
    return {
      ok: false,
      proposalId: cleanId,
      title: 'Innovation Proposal',
      steelSpent: 0,
      silverSpent: 0,
      componentSpent: 0,
      progressPct: 0,
      chronicleEntry: null,
      message: 'Campaign has ended.',
    };
  }

  // Pure read-only validation BEFORE any mutation to guarantee strict zero-mutation on shortfall
  const vm = buildWave43DynastyInnovViewModel(state);
  const target = vm.innovations.find((inv) => inv.id === cleanId);
  if (!target) {
    return {
      ok: false,
      proposalId: cleanId,
      title: 'Unknown Proposal',
      steelSpent: 0,
      silverSpent: 0,
      componentSpent: 0,
      progressPct: 0,
      chronicleEntry: null,
      message: 'Experimental innovation proposal not found.',
    };
  }

  if (target.status !== 'proposed') {
    return {
      ok: false,
      proposalId: target.id,
      title: target.title,
      steelSpent: 0,
      silverSpent: 0,
      componentSpent: 0,
      progressPct: target.progressPct,
      chronicleEntry: null,
      message:
        target.status === 'completed'
          ? `${target.title} has already achieved breakthrough.`
          : `${target.title} is already funded and in active R&D.`,
    };
  }

  const steelAvail =
    state.resources && Number.isFinite(state.resources.steel)
      ? Math.max(0, Math.floor(state.resources.steel))
      : 0;
  const silverAvail =
    state.resources && Number.isFinite(state.resources.silver)
      ? Math.max(0, Math.floor(state.resources.silver))
      : 0;
  const compAvail =
    state.resources && Number.isFinite(state.resources.component)
      ? Math.max(0, Math.floor(state.resources.component ?? 0))
      : 0;

  if (
    steelAvail < target.steelCost ||
    silverAvail < target.silverCost ||
    compAvail < target.componentCost
  ) {
    const missing: string[] = [];
    if (steelAvail < target.steelCost) missing.push(`${target.steelCost} Steel (have ${steelAvail})`);
    if (silverAvail < target.silverCost) missing.push(`${target.silverCost} Silver (have ${silverAvail})`);
    if (compAvail < target.componentCost) {
      missing.push(`${target.componentCost} Components (have ${compAvail})`);
    }
    return {
      ok: false,
      proposalId: target.id,
      title: target.title,
      steelSpent: 0,
      silverSpent: 0,
      componentSpent: 0,
      progressPct: target.progressPct,
      chronicleEntry: null,
      message: `Insufficient reserves to fund ${target.title}: need ${missing.join(', ')}.`,
    };
  }

  // All guards passed — deduct real resources and persist updated innovation state
  state.resources.steel = Math.max(0, Math.floor(state.resources.steel) - target.steelCost);
  state.resources.silver = Math.max(0, Math.floor(state.resources.silver) - target.silverCost);
  state.resources.component = Math.max(0, Math.floor(state.resources.component ?? 0) - target.componentCost);

  const s = state as StateWithOptionalDepth;
  const existingObj = parseWave43RawDynastyInnov(s) ?? {};
  const nextProgress = Math.max(10, target.progressPct);
  const nextInnovations = vm.innovations.map((inv) =>
    inv.id === target.id
      ? {
          id: inv.id,
          title: inv.title,
          domain: inv.domain,
          status: 'active' as const,
          proposerName: inv.proposerName,
          steelCost: inv.steelCost,
          silverCost: inv.silverCost,
          componentCost: inv.componentCost,
          progressPct: nextProgress,
          expectedModifier: inv.expectedModifier,
          fundedDay: vm.day,
        }
      : {
          id: inv.id,
          title: inv.title,
          domain: inv.domain,
          status: inv.status,
          proposerName: inv.proposerName,
          steelCost: inv.steelCost,
          silverCost: inv.silverCost,
          componentCost: inv.componentCost,
          progressPct: inv.progressPct,
          expectedModifier: inv.expectedModifier,
        }
  );

  if (!s.livingExpansion || typeof s.livingExpansion !== 'object') {
    s.livingExpansion = {};
  }
  s.livingExpansion.dynastyInnov = {
    ...existingObj,
    lastUpdatedDay: vm.day,
    innovations: nextInnovations,
  };

  const chronicleEntry = appendWave43ChronicleEntry(
    state,
    `Innovation Funded: ${target.title}`,
    `Committed ${target.steelCost} Steel, ${target.silverCost} Silver, and ${target.componentCost} Components to launch ${target.domainLabel} R&D (${target.expectedModifier}).`
  );

  return {
    ok: true,
    proposalId: target.id,
    title: target.title,
    steelSpent: target.steelCost,
    silverSpent: target.silverCost,
    componentSpent: target.componentCost,
    progressPct: nextProgress,
    chronicleEntry,
    message: `Funded ${target.title} (${target.steelCost} Steel, ${target.silverCost} Silver, ${target.componentCost} Components · R&D ${nextProgress}%).`,
  };
}

// ============================================================================
// Wave 63 Track 2: Soil Fertility, Crop Blight & 4-Tier Animal Training UI
// ============================================================================

export const WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES = 900;

type StateWithWave63CivicAgri = GameState & {
  livingExpansion?: {
    rimworldAgri?: unknown;
    [key: string]: unknown;
  };
  wave63RimworldAgri?: unknown;
};

export interface Wave63CropPlotVm {
  id: string;
  name: string;
  cropId: CropId;
  cropLabel: string;
  soilType: SoilTierId;
  soilLabel: string;
  soilFertilityPct: number;
  soilBadgeLabel: string;
  effectiveFertilityPct: number;
  totalTiles: number;
  growthPct: number;
  intactPct: number;
  blightedPct: number;
  isBlighted: boolean;
  blightSpreadWarning: string | null;
  roofed: boolean;
  powered: boolean;
  sunLampActive: boolean;
  indoorWeatherImmune: boolean;
  climateThreatLabel: string | null;
  canQuarantine: boolean;
  quarantineDisabledReason: string | null;
}

export interface Wave63TrainingBadgeVm {
  skill: AnimalTrainingSkill;
  label: string;
  level: number;
  stepsRequired: number;
  mastered: boolean;
  prerequisiteLocked: boolean;
  foodCost: number;
  canTrain: boolean;
  disabledReason: string | null;
}

export interface Wave63TamedAnimalVm {
  id: string;
  name: string;
  speciesId: AnimalSpeciesId;
  speciesLabel: string;
  wildnessPct: number;
  dailyDecayPoints: number;
  decayProgressPct: number;
  decayUrgent: boolean;
  packCarryKg: number;
  caravanSpeedBonusPct: number;
  combatPower: number;
  yieldLabel: string | null;
  bonded: boolean;
  bondedColonistName: string | null;
  bondBadgeLabel: string;
  healthPct: number;
  toxicBuildupPct: number;
  onCaravan: boolean;
  minHandlingSkill: number;
  trainFoodCost: number;
  trainingBadges: Wave63TrainingBadgeVm[];
  nextRecommendedSkill: AnimalTrainingSkill | null;
}

export interface Wave63BondedGriefVm {
  colonistId: string;
  colonistName: string;
  animalName: string;
  speciesLabel: string;
  moodPenalty: number;
  remainingDays: number;
  badgeLabel: string;
}

export interface Wave63TameSpeciesOptionVm {
  speciesId: AnimalSpeciesId;
  label: string;
  wildnessPct: number;
  minHandlingSkill: number;
  tameFoodCost: number;
  packCarryKg: number;
  combatPower: number;
  caravanSpeedBonusPct: number;
  canTame: boolean;
  disabledReason: string | null;
}

export interface Wave63AgriAnimalsViewModel {
  day: number;
  persistedPresent: boolean;
  availableRawFood: number;
  bestHandlerId: string;
  bestHandlerName: string;
  bestHandlerSkill: number;
  livingCampAdults: number;
  effectiveOutdoorTempC: number;
  effectiveOutdoorLightPct: number;
  activeHazardLabels: string[];
  toxicFalloutActive: boolean;
  plots: Wave63CropPlotVm[];
  blightedPlotCount: number;
  hydroponicsPlotCount: number;
  soilTiersLegend: ReadonlyArray<{
    id: SoilTierId;
    label: string;
    fertilityPct: number;
    badge: string;
  }>;
  animals: Wave63TamedAnimalVm[];
  animalCount: number;
  maxAnimals: number;
  bondedCount: number;
  griefs: Wave63BondedGriefVm[];
  tameOptions: Wave63TameSpeciesOptionVm[];
  totalHarvests: number;
  totalBlightQuarantines: number;
  totalTrainings: number;
  headline: string;
  alerts: string[];
}

export interface Wave63QuarantineBlightActionResult {
  ok: boolean;
  plotId: string;
  blightedPctCleared: number;
  tilesDestroyed: number;
  remainingIntactRatio: number;
  freeHarvestYield: 0;
  persistedBytes: number;
  summary: string;
}

export interface Wave63TameAnimalOptions {
  name?: string;
  handlerId?: string;
  handlerName?: string;
  handlerSkill?: number;
  inspiredTaming?: boolean;
}

export interface Wave63TameAnimalActionResult {
  ok: boolean;
  tamed: boolean;
  animalId: string | null;
  speciesId: AnimalSpeciesId;
  rawFoodSpent: number;
  successChance: number;
  revengeTriggered: boolean;
  bonded: boolean;
  persistedBytes: number;
  summary: string;
}

export interface Wave63TrainAnimalOptions {
  handlerId?: string;
  handlerName?: string;
  handlerSkill?: number;
  inspiredTaming?: boolean;
}

export interface Wave63TrainAnimalActionResult {
  ok: boolean;
  trained: boolean;
  animalId: string;
  skill: AnimalTrainingSkill;
  skillLabel: string;
  levelBefore: number;
  levelAfter: number;
  mastered: boolean;
  rawFoodSpent: number;
  bondedNow: boolean;
  bondedColonistName: string | null;
  persistedBytes: number;
  summary: string;
}

function wave63CivicSafeNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function wave63CivicUtf8Bytes(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function wave63CivicDeriveSeed(state: GameState | null | undefined): number {
  const base = Math.floor(wave63CivicSafeNum(state?.mapSeed, 6302));
  const day = Math.max(1, Math.floor(wave63CivicSafeNum(state?.day, 1)));
  return ((base >>> 0) ^ Math.imul(day, 2654435761)) >>> 0;
}

function wave63CivicDeriveBaseTemp(state: GameState | null | undefined): number {
  const biome = state?.biome;
  const season = state?.season;
  let temp = biome === 'desert' ? 30 : biome === 'tundra' ? 6 : DEFAULT_OUTDOOR_TEMP_C;
  if (season === 'winter') temp -= 10;
  else if (season === 'summer') temp += 6;
  return temp;
}

function cloneWave63CivicAgriState(
  src: Readonly<AgriTamingCaravanState>
): AgriTamingCaravanState {
  return {
    version: src.version,
    seed: src.seed,
    day: src.day,
    baseOutdoorTempC: src.baseOutdoorTempC,
    stockpile: { ...src.stockpile },
    factionGoodwill: src.factionGoodwill,
    totalHarvests: src.totalHarvests,
    totalBlightQuarantines: src.totalBlightQuarantines,
    totalTrainings: src.totalTrainings,
    totalCaravansCompleted: src.totalCaravansCompleted,
    totalQuestsCompleted: src.totalQuestsCompleted,
    totalQuestsFailed: src.totalQuestsFailed,
    totalAmbushesSurvived: src.totalAmbushesSurvived,
    totalAnimalsLost: src.totalAnimalsLost,
    rescuedColonists: src.rescuedColonists,
    seq: src.seq,
    plots: Array.isArray(src.plots) ? src.plots.map((p) => ({ ...p })) : [],
    activeHazards: Array.isArray(src.activeHazards)
      ? src.activeHazards.map((h) => ({ ...h }))
      : [],
    colonistToxics: Array.isArray(src.colonistToxics)
      ? src.colonistToxics.map((c) => ({ ...c }))
      : [],
    animals: Array.isArray(src.animals)
      ? src.animals.map((a) => ({ ...a, training: { ...a.training } }))
      : [],
    griefs: Array.isArray(src.griefs) ? src.griefs.map((g) => ({ ...g })) : [],
    caravans: Array.isArray(src.caravans)
      ? src.caravans.map((cv) => ({ ...cv, animalIds: [...cv.animalIds] }))
      : [],
    quests: Array.isArray(src.quests) ? src.quests.map((q) => ({ ...q })) : [],
    chronicle: Array.isArray(src.chronicle) ? src.chronicle.map((e) => ({ ...e })) : [],
  };
}

function readWave63CivicAgriState(state: GameState | null | undefined): {
  agri: AgriTamingCaravanState;
  persistedPresent: boolean;
  rawMeta: { ld?: number; hd?: number };
} {
  const safeDay = Math.max(1, Math.floor(wave63CivicSafeNum(state?.day, 1)));
  const fallback = (): {
    agri: AgriTamingCaravanState;
    persistedPresent: boolean;
    rawMeta: { ld?: number; hd?: number };
  } => ({
    agri: createAgriTamingCaravanState({
      seed: wave63CivicDeriveSeed(state),
      day: safeDay,
      baseOutdoorTempC: wave63CivicDeriveBaseTemp(state),
    }),
    persistedPresent: false,
    rawMeta: {},
  });

  const host = state as StateWithWave63CivicAgri | null | undefined;
  const candidate: unknown = host?.livingExpansion?.rimworldAgri;
  if (!candidate) return fallback();

  const rawMeta: { ld?: number; hd?: number } = {};
  if (typeof candidate === 'object' && candidate !== null && !Array.isArray(candidate)) {
    const rec = candidate as Record<string, unknown>;
    if (typeof rec.ld === 'number' && Number.isFinite(rec.ld)) {
      rawMeta.ld = Math.floor(rec.ld);
    }
    if (typeof rec.hd === 'number' && Number.isFinite(rec.hd)) {
      rawMeta.hd = Math.floor(rec.hd);
    }
  }

  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed.startsWith('{')) return fallback();
    try {
      return {
        agri: deserializeAgriTamingFromSave(trimmed),
        persistedPresent: true,
        rawMeta,
      };
    } catch {
      return fallback();
    }
  }

  if (typeof candidate === 'object' && !Array.isArray(candidate)) {
    const obj = candidate as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      const inner = obj.p;
      try {
        if (typeof inner === 'string') {
          return {
            agri: deserializeAgriTamingFromSave(inner),
            persistedPresent: true,
            rawMeta,
          };
        }
        if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
          const rec = inner as Record<string, unknown>;
          if (Array.isArray(rec.plots) && Array.isArray(rec.animals)) {
            return {
              agri: cloneWave63CivicAgriState(rec as unknown as AgriTamingCaravanState),
              persistedPresent: true,
              rawMeta,
            };
          }
          return {
            agri: deserializeAgriTamingFromSave(rec),
            persistedPresent: true,
            rawMeta,
          };
        }
      } catch {
        return fallback();
      }
    }
    if (Array.isArray(obj.plots) && Array.isArray(obj.animals)) {
      return {
        agri: cloneWave63CivicAgriState(obj as unknown as AgriTamingCaravanState),
        persistedPresent: true,
        rawMeta,
      };
    }
    if (
      Array.isArray(obj.st) ||
      Array.isArray(obj.pl) ||
      Array.isArray(obj.an) ||
      Array.isArray(obj.qs) ||
      Array.isArray(obj.cv) ||
      Array.isArray(obj.hz)
    ) {
      try {
        return {
          agri: deserializeAgriTamingFromSave(obj),
          persistedPresent: true,
          rawMeta,
        };
      } catch {
        return fallback();
      }
    }
  }

  return fallback();
}

function persistWave63CivicAgriCompact(
  state: GameState,
  next: Readonly<AgriTamingCaravanState>,
  rawMeta: { ld?: number; hd?: number },
  opts: { keepPlotId?: string; keepAnimalId?: string } = {}
): number {
  const compact = JSON.parse(serializeAgriTamingForSave(next)) as Record<string, unknown>;
  if (typeof rawMeta.ld === 'number' && Number.isFinite(rawMeta.ld)) {
    compact.ld = Math.floor(rawMeta.ld);
  }
  if (typeof rawMeta.hd === 'number' && Number.isFinite(rawMeta.hd)) {
    compact.hd = Math.floor(rawMeta.hd);
  }

  const measure = (): number => wave63CivicUtf8Bytes(JSON.stringify(compact));
  let bytes = measure();

  // 1. Trim oldest chronicle entries first
  if (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.ch)) {
    const ch = compact.ch as unknown[];
    while (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && ch.length > 0) {
      ch.shift();
      bytes = measure();
    }
  }

  // 2. Drop closed quests not linked to an active caravan
  if (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.qs)) {
    const qs = compact.qs as unknown[][];
    const activeQuestIds = new Set<string>();
    if (Array.isArray(compact.cv)) {
      for (const row of compact.cv as unknown[][]) {
        if (typeof row[2] === 'string' && row[2].length > 0) activeQuestIds.add(row[2]);
      }
    }
    for (let i = qs.length - 1; i >= 0 && bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES; i -= 1) {
      const qid = String(qs[i]?.[0] ?? '');
      const statusIdx = Number(qs[i]?.[5] ?? 0);
      if (statusIdx >= 2 && !activeQuestIds.has(qid)) {
        qs.splice(i, 1);
        bytes = measure();
      }
    }
  }

  // 3. Drop returned/lost caravans
  if (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.cv)) {
    const cv = compact.cv as unknown[][];
    for (let i = cv.length - 1; i >= 0 && bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES; i -= 1) {
      if (Number(cv[i]?.[3] ?? 0) >= 3) {
        cv.splice(i, 1);
        bytes = measure();
      }
    }
  }

  // 4. Trim zero-buildup colonist toxic entries first
  if (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.tx)) {
    const tx = compact.tx as unknown[][];
    while (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && tx.length > 0) {
      let idx = tx.findIndex((r) => Number(r?.[2] ?? 0) <= 0);
      if (idx < 0) idx = 0;
      tx.splice(idx, 1);
      bytes = measure();
    }
  }

  // 5. Shorten display strings gently
  if (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES) {
    if (Array.isArray(compact.pl)) {
      for (const row of compact.pl as unknown[][]) {
        if (typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
      }
    }
    if (Array.isArray(compact.an)) {
      for (const row of compact.an as unknown[][]) {
        if (typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
        if (typeof row[8] === 'string') row[8] = row[8].slice(0, 10);
      }
    }
    if (Array.isArray(compact.qs)) {
      for (const row of compact.qs as unknown[][]) {
        if (typeof row[2] === 'string') row[2] = row[2].slice(0, 14);
      }
    }
    if (Array.isArray(compact.cv)) {
      for (const row of compact.cv as unknown[][]) {
        if (typeof row[1] === 'string') row[1] = row[1].slice(0, 12);
      }
    }
    bytes = measure();
  }

  // 6. Drop oldest griefs if still over budget
  if (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.gr)) {
    const gr = compact.gr as unknown[];
    while (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && gr.length > 0) {
      gr.shift();
      bytes = measure();
    }
  }

  // 7. Extreme synthetic stress fallback: trim oldest non-target items while keeping target plot/animal intact
  if (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.qs)) {
    const qs = compact.qs as unknown[][];
    while (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && qs.length > 0) {
      qs.shift();
      bytes = measure();
    }
  }
  if (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.pl)) {
    const pl = compact.pl as unknown[][];
    while (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && pl.length > 1) {
      const idx = pl.findIndex((r) => String(r?.[0] ?? '') !== opts.keepPlotId && Number(r?.[7] ?? 0) <= 0);
      if (idx < 0) {
        const fallbackIdx = pl.findIndex((r) => String(r?.[0] ?? '') !== opts.keepPlotId);
        if (fallbackIdx < 0) break;
        pl.splice(fallbackIdx, 1);
      } else {
        pl.splice(idx, 1);
      }
      bytes = measure();
    }
  }
  if (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.an)) {
    const an = compact.an as unknown[][];
    while (bytes > WAVE63_CIVIC_AGRI_MAX_PERSIST_BYTES && an.length > 1) {
      const idx = an.findIndex(
        (r) => String(r?.[0] ?? '') !== opts.keepAnimalId && (!r?.[12] || r[12] === 0)
      );
      if (idx < 0) break;
      an.splice(idx, 1);
      bytes = measure();
    }
  }

  const host = state as StateWithWave63CivicAgri;
  if (!host.livingExpansion || typeof host.livingExpansion !== 'object') {
    host.livingExpansion = {};
  }
  host.livingExpansion.rimworldAgri = compact;
  if ('wave63RimworldAgri' in host) {
    delete host.wave63RimworldAgri;
  }
  return bytes;
}

function getWave63CivicCampAdults(state: GameState | null | undefined): Pawn[] {
  const pawns = Array.isArray(state?.pawns) ? state.pawns : [];
  return pawns.filter(
    (p) =>
      p &&
      p.faction === 'colony' &&
      !p.dead &&
      !p.downed &&
      !p.isYouth &&
      !p.awayOnExpeditionId
  );
}

function selectWave63BestHandler(adults: ReadonlyArray<Pawn>): {
  id: string;
  name: string;
  skill: number;
  growSkill: number;
} {
  if (adults.length === 0) {
    return { id: 'handler', name: 'Colony Handler', skill: 0, growSkill: 0 };
  }
  let best = adults[0];
  let bestSkill = Math.max(
    Math.round(best.skills?.growing ?? 0),
    Math.round(best.skills?.medical ?? 0)
  );
  let bestGrow = Math.round(best.skills?.growing ?? 0);

  for (const p of adults) {
    const sk = Math.max(Math.round(p.skills?.growing ?? 0), Math.round(p.skills?.medical ?? 0));
    const gr = Math.round(p.skills?.growing ?? 0);
    if (gr > bestGrow) bestGrow = gr;
    if (sk > bestSkill) {
      bestSkill = sk;
      best = p;
    }
  }
  return {
    id: best.id,
    name: sanitizePlainEnglishLabel(best.name, 'Colony Handler', 18),
    skill: Math.max(0, Math.min(20, bestSkill)),
    growSkill: Math.max(0, Math.min(20, bestGrow)),
  };
}

function deriveReadOnlyLiveTilePlots(state: GameState | null | undefined): CropPlot[] {
  if (!state || !Array.isArray(state.tiles)) return [];
  let growNormalTiles = 0;
  let growRichTiles = 0;
  let growStonyTiles = 0;
  let hydroTiles = 0;
  let hasSunLamp = false;

  for (let y = 0; y < state.tiles.length; y += 1) {
    const row = state.tiles[y];
    if (!Array.isArray(row)) continue;
    for (let x = 0; x < row.length; x += 1) {
      const tile = row[x];
      if (!tile) continue;
      if (tile.structure?.type === 'sun_lamp') {
        hasSunLamp = true;
      }
      if (tile.structure?.type === 'hydroponics_basin') {
        hydroTiles += 1;
      } else if (tile.zone === 'grow') {
        if (tile.terrain === 'rich_soil') growRichTiles += 1;
        else if (tile.terrain === 'sand' || tile.terrain === 'dirt') growStonyTiles += 1;
        else growNormalTiles += 1;
      }
    }
  }

  const out: CropPlot[] = [];
  if (growRichTiles > 0) {
    out.push({
      id: 'live-rich',
      name: 'Rich Loam Field',
      cropId: 'corn',
      soilType: 'rich_soil',
      totalTiles: growRichTiles,
      growthProgress: 0.45,
      intactRatio: 1,
      blightedPct: 0,
      roofed: false,
      powered: false,
      sunLampActive: false,
      indoorTempC: 21,
    });
  }
  if (growNormalTiles > 0) {
    out.push({
      id: 'live-normal',
      name: 'Main Grow Field',
      cropId: 'rice',
      soilType: 'normal_soil',
      totalTiles: growNormalTiles,
      growthProgress: 0.5,
      intactRatio: 1,
      blightedPct: 0,
      roofed: false,
      powered: false,
      sunLampActive: false,
      indoorTempC: 21,
    });
  }
  if (growStonyTiles > 0) {
    out.push({
      id: 'live-stony',
      name: 'Stony Terrace Patch',
      cropId: 'potato',
      soilType: 'stony_soil',
      totalTiles: growStonyTiles,
      growthProgress: 0.4,
      intactRatio: 1,
      blightedPct: 0,
      roofed: false,
      powered: false,
      sunLampActive: false,
      indoorTempC: 21,
    });
  }
  if (hydroTiles > 0) {
    out.push({
      id: 'live-hydro',
      name: 'Hydroponics Bay',
      cropId: 'rice',
      soilType: 'hydroponics_basin',
      totalTiles: hydroTiles,
      growthProgress: 0.6,
      intactRatio: 1,
      blightedPct: 0,
      roofed: true,
      powered: true,
      sunLampActive: hasSunLamp,
      indoorTempC: 21,
    });
  }
  return out;
}

export function buildWave63AgriAnimalsViewModel(
  state: GameState
): Wave63AgriAnimalsViewModel {
  const { agri, persistedPresent } = readWave63CivicAgriState(state);
  const day = Math.max(1, Math.floor(wave63CivicSafeNum(state?.day, agri.day)));
  const availableRawFood = Math.max(0, Math.floor(wave63CivicSafeNum(state?.resources?.raw_food, 0)));
  const campAdults = getWave63CivicCampAdults(state);
  const handler = selectWave63BestHandler(campAdults);
  const env = computeEffectiveOutdoorEnvironment(agri.baseOutdoorTempC, agri.activeHazards);
  const digest = getAgriTamingCaravanDigest(agri);

  const sourcePlots = agri.plots.length > 0 ? agri.plots : deriveReadOnlyLiveTilePlots(state);

  const plots: Wave63CropPlotVm[] = sourcePlots.map((p) => {
    const crop = CROP_CATALOG[p.cropId];
    const soil = SOIL_TIER_CATALOG[p.soilType];
    const effFert = Math.round(computeCropEffectiveFertility(p.cropId, p.soilType) * 100);
    const isBlighted = p.blightedPct > 0;
    const isHydro = p.soilType === 'hydroponics_basin';
    const indoorWeatherImmune = isHydro && p.roofed && p.powered && p.sunLampActive;

    let climateThreatLabel: string | null = null;
    if (isHydro && (!p.powered || !p.sunLampActive)) {
      climateThreatLabel = !p.powered
        ? 'Unpowered Hydroponics Basin — crops wilting'
        : 'Sun Lamp offline — indoor growth halted';
    } else if (env.toxicFalloutActive && !p.roofed) {
      climateThreatLabel = 'Exposed to Toxic Fallout — outdoor crops dying';
    } else if (env.volcanicWinterActive && !p.roofed) {
      climateThreatLabel = 'Volcanic Winter dims outdoor sunlight by 45%';
    } else if (env.coldSnapActive && !p.roofed) {
      climateThreatLabel = 'Cold Snap freezing outdoor soil';
    } else if (env.heatWaveActive && !p.roofed) {
      climateThreatLabel = 'Heat Wave stressing outdoor stalks';
    }

    let quarantineDisabledReason: string | null = null;
    if (state?.gameOver || state?.victory) {
      quarantineDisabledReason = 'Campaign ended';
    } else if (!isBlighted) {
      quarantineDisabledReason = 'Healthy crop bed';
    } else if (campAdults.length === 0) {
      quarantineDisabledReason = 'Need a healthy settler';
    }

    return {
      id: p.id,
      name: sanitizePlainEnglishLabel(p.name, `${crop.label} Bed`, 24),
      cropId: p.cropId,
      cropLabel: crop.label,
      soilType: p.soilType,
      soilLabel: soil.label,
      soilFertilityPct: soil.fertilityPct,
      soilBadgeLabel: `${soil.label} ${soil.fertilityPct}%`,
      effectiveFertilityPct: effFert,
      totalTiles: p.totalTiles,
      growthPct: Math.round(Math.max(0, Math.min(1, p.growthProgress)) * 100),
      intactPct: Math.round(Math.max(0, Math.min(1, p.intactRatio)) * 100),
      blightedPct: Math.round(p.blightedPct),
      isBlighted,
      blightSpreadWarning: isBlighted
        ? `Blight ${Math.round(p.blightedPct)}% infected (+${CROP_BLIGHT_DAILY_SPREAD_PCT}%/day spread) — cut infected plants immediately (zero free harvest).`
        : null,
      roofed: p.roofed,
      powered: p.powered,
      sunLampActive: p.sunLampActive,
      indoorWeatherImmune,
      climateThreatLabel,
      canQuarantine: quarantineDisabledReason === null,
      quarantineDisabledReason,
    };
  });

  const animals: Wave63TamedAnimalVm[] = agri.animals.map((a) => {
    const sp = ANIMAL_SPECIES_CATALOG[a.speciesId];
    const wildnessPct = Math.round(sp.wildness * 100);
    const dailyDecayPoints = Math.round(sp.wildness * WILDNESS_DAILY_DECAY_SCALE);
    const decayProgressPct = Math.round(Math.max(0, Math.min(100, a.trainingDecayProgress)));
    const decayUrgent = decayProgressPct >= 50 || (sp.wildness >= 0.8 && decayProgressPct >= 30);

    const yieldParts: string[] = [];
    if (sp.woolPerDay > 0 && sp.woolLabel !== 'None') {
      yieldParts.push(`${sp.woolPerDay} ${sp.woolLabel}/d`);
    }
    if (sp.milkPerDay > 0) {
      yieldParts.push(`${sp.milkPerDay} Fresh Milk/d`);
    }

    const obedienceMastered =
      a.training.obedience >= ANIMAL_TRAINING_CATALOG.obedience.stepsRequired;

    const trainingBadges: Wave63TrainingBadgeVm[] = ANIMAL_TRAINING_SKILLS.map((sk) => {
      const spec = ANIMAL_TRAINING_CATALOG[sk];
      const level = a.training[sk] ?? 0;
      const mastered = level >= spec.stepsRequired;
      const prerequisiteLocked = spec.prerequisite !== null && !obedienceMastered;

      let disabledReason: string | null = null;
      if (state?.gameOver || state?.victory) {
        disabledReason = 'Campaign ended';
      } else if (a.onCaravanId !== null) {
        disabledReason = 'Away on caravan';
      } else if (prerequisiteLocked) {
        disabledReason = 'Master Obedience first';
      } else if (mastered && decayProgressPct < 25) {
        disabledReason = 'Mastered';
      } else if (campAdults.length === 0) {
        disabledReason = 'Need a healthy handler';
      } else if (handler.skill < sp.minHandlingSkill) {
        disabledReason = `Need Handling ${sp.minHandlingSkill}`;
      } else if (availableRawFood < sp.trainFoodCost) {
        disabledReason = `Need ${sp.trainFoodCost} Raw Food`;
      }

      return {
        skill: sk,
        label: spec.label,
        level,
        stepsRequired: spec.stepsRequired,
        mastered,
        prerequisiteLocked,
        foodCost: sp.trainFoodCost,
        canTrain: disabledReason === null,
        disabledReason,
      };
    });

    const nextBadge = trainingBadges.find((b) => !b.mastered && !b.prerequisiteLocked) ?? null;

    return {
      id: a.id,
      name: sanitizePlainEnglishLabel(a.name, sp.label, 20),
      speciesId: a.speciesId,
      speciesLabel: sp.label,
      wildnessPct,
      dailyDecayPoints,
      decayProgressPct,
      decayUrgent,
      packCarryKg: sp.packCarryKg,
      caravanSpeedBonusPct: sp.caravanSpeedBonusPct,
      combatPower: sp.combatPower,
      yieldLabel: yieldParts.length > 0 ? yieldParts.join(' · ') : null,
      bonded: a.bondedColonistId !== null,
      bondedColonistName: a.bondedColonistName
        ? sanitizePlainEnglishLabel(a.bondedColonistName, 'Settler', 20)
        : null,
      bondBadgeLabel: a.bondedColonistName
        ? `Bonded to ${sanitizePlainEnglishLabel(a.bondedColonistName, 'Settler', 18)} (+${BONDED_ANIMAL_MOOD_BONUS} Mood)`
        : `Unbonded (${Math.round(a.bondAffinity)}% Affinity)`,
      healthPct: Math.round(a.healthPct),
      toxicBuildupPct: Math.round(a.toxicBuildupPct),
      onCaravan: a.onCaravanId !== null,
      minHandlingSkill: sp.minHandlingSkill,
      trainFoodCost: sp.trainFoodCost,
      trainingBadges,
      nextRecommendedSkill: nextBadge?.skill ?? null,
    };
  });

  const griefs: Wave63BondedGriefVm[] = agri.griefs
    .filter((g) => g.remainingDays > 0)
    .map((g) => {
      const sp = ANIMAL_SPECIES_CATALOG[g.speciesId];
      return {
        colonistId: g.colonistId,
        colonistName: sanitizePlainEnglishLabel(g.colonistName, 'Settler', 20),
        animalName: sanitizePlainEnglishLabel(g.animalName, sp.label, 20),
        speciesLabel: sp.label,
        moodPenalty: BONDED_PET_GRIEF_MOOD_PENALTY,
        remainingDays: g.remainingDays,
        badgeLabel: `Grief (${BONDED_PET_GRIEF_MOOD_PENALTY} Mood · ${g.remainingDays}d left)`,
      };
    });

  const tameOptions: Wave63TameSpeciesOptionVm[] = ANIMAL_SPECIES_IDS.map((speciesId) => {
    const sp = ANIMAL_SPECIES_CATALOG[speciesId];
    let disabledReason: string | null = null;
    if (state?.gameOver || state?.victory) {
      disabledReason = 'Campaign ended';
    } else if (agri.animals.length >= MAX_COLONY_ANIMALS) {
      disabledReason = `Herd full (${MAX_COLONY_ANIMALS}/${MAX_COLONY_ANIMALS})`;
    } else if (campAdults.length === 0) {
      disabledReason = 'Need a healthy handler';
    } else if (handler.skill < sp.minHandlingSkill) {
      disabledReason = `Need Handling ${sp.minHandlingSkill} (best ${handler.skill})`;
    } else if (availableRawFood < sp.tameFoodCost) {
      disabledReason = `Need ${sp.tameFoodCost} Raw Food (${availableRawFood} on hand)`;
    }

    return {
      speciesId,
      label: sp.label,
      wildnessPct: Math.round(sp.wildness * 100),
      minHandlingSkill: sp.minHandlingSkill,
      tameFoodCost: sp.tameFoodCost,
      packCarryKg: sp.packCarryKg,
      combatPower: sp.combatPower,
      caravanSpeedBonusPct: sp.caravanSpeedBonusPct,
      canTame: disabledReason === null,
      disabledReason,
    };
  });

  const soilTiersLegend = (
    ['stony_soil', 'normal_soil', 'rich_soil', 'hydroponics_basin'] as const
  ).map((id) => {
    const spec = SOIL_TIER_CATALOG[id];
    return {
      id,
      label: spec.label,
      fertilityPct: spec.fertilityPct,
      badge: `${spec.label} ${spec.fertilityPct}%`,
    };
  });

  return {
    day,
    persistedPresent,
    availableRawFood,
    bestHandlerId: handler.id,
    bestHandlerName: handler.name,
    bestHandlerSkill: handler.skill,
    livingCampAdults: campAdults.length,
    effectiveOutdoorTempC: env.effectiveOutdoorTempC,
    effectiveOutdoorLightPct: env.effectiveOutdoorLightPct,
    activeHazardLabels: agri.activeHazards
      .filter((h) => h.remainingDays > 0)
      .map((h) => `${CLIMATE_HAZARD_CATALOG[h.id].label} (${h.remainingDays}d)`),
    toxicFalloutActive: env.toxicFalloutActive,
    plots,
    blightedPlotCount: plots.filter((p) => p.isBlighted).length,
    hydroponicsPlotCount: plots.filter((p) => p.soilType === 'hydroponics_basin').length,
    soilTiersLegend,
    animals,
    animalCount: animals.length,
    maxAnimals: MAX_COLONY_ANIMALS,
    bondedCount: animals.filter((a) => a.bonded).length,
    griefs,
    tameOptions,
    totalHarvests: agri.totalHarvests,
    totalBlightQuarantines: agri.totalBlightQuarantines,
    totalTrainings: agri.totalTrainings,
    headline: sanitizePlainEnglishLabel(digest.headline, 'Soil Fertility, Crop Blight & Animal Training', 120),
    alerts: digest.alerts.map((a) => sanitizePlainEnglishLabel(a, 'Colony alert.', 140)),
  };
}

export function executeWave63QuarantineBlight(
  state: GameState,
  plotId: string
): Wave63QuarantineBlightActionResult {
  const fail = (summary: string): Wave63QuarantineBlightActionResult => ({
    ok: false,
    plotId,
    blightedPctCleared: 0,
    tilesDestroyed: 0,
    remainingIntactRatio: 0,
    freeHarvestYield: 0,
    persistedBytes: 0,
    summary: sanitizePlainEnglishLabel(summary, 'Crop blight quarantine blocked.', 160),
  });

  if (!state || state.gameOver || state.victory) {
    return fail('Cannot quarantine crop blight after the campaign has ended.');
  }

  const adults = getWave63CivicCampAdults(state);
  if (adults.length === 0) {
    return fail('Quarantining blighted crops requires at least one healthy settler.');
  }

  const handler = selectWave63BestHandler(adults);
  const { agri, rawMeta } = readWave63CivicAgriState(state);
  const res = quarantineCropBlight(agri, {
    plotId,
    workerCount: Math.max(1, Math.min(3, adults.length)),
    workerSkill: handler.growSkill,
  });

  if (!res.result.ok) {
    return fail(res.result.summary);
  }

  // Strictly zero free harvest: state.resources is NOT increased!
  const persistedBytes = persistWave63CivicAgriCompact(state, res.state, rawMeta, {
    keepPlotId: plotId,
  });

  return {
    ok: true,
    plotId: res.result.plotId,
    blightedPctCleared: res.result.blightedPctCleared,
    tilesDestroyed: res.result.tilesDestroyed,
    remainingIntactRatio: res.result.remainingIntactRatio,
    freeHarvestYield: 0,
    persistedBytes,
    summary: sanitizePlainEnglishLabel(
      `${res.result.summary} Zero harvest recovered from infected plants.`,
      'Blighted crop tiles cut and quarantined.',
      180
    ),
  };
}

export function executeWave63TameAnimal(
  state: GameState,
  speciesId: AnimalSpeciesId,
  opts: Wave63TameAnimalOptions = {}
): Wave63TameAnimalActionResult {
  const sp = ANIMAL_SPECIES_CATALOG[speciesId];
  const fail = (summary: string): Wave63TameAnimalActionResult => ({
    ok: false,
    tamed: false,
    animalId: null,
    speciesId,
    rawFoodSpent: 0,
    successChance: 0,
    revengeTriggered: false,
    bonded: false,
    persistedBytes: 0,
    summary: sanitizePlainEnglishLabel(summary, 'Animal taming blocked.', 160),
  });

  if (!sp) {
    return fail('Unknown frontier animal species selected.');
  }
  if (!state || state.gameOver || state.victory) {
    return fail('Cannot tame frontier animals after the campaign has ended.');
  }

  const adults = getWave63CivicCampAdults(state);
  if (adults.length === 0 && opts.handlerSkill === undefined) {
    return fail('Taming frontier wildlife requires at least one healthy settler.');
  }

  const best = selectWave63BestHandler(adults);
  const handlerId = opts.handlerId ?? best.id;
  const handlerName = sanitizePlainEnglishLabel(opts.handlerName ?? best.name, 'Handler', 18);
  const handlerSkill = Math.max(0, Math.min(20, Math.floor(opts.handlerSkill ?? best.skill)));

  const availableRawFood = Math.max(0, Math.floor(wave63CivicSafeNum(state.resources?.raw_food, 0)));
  if (availableRawFood < sp.tameFoodCost) {
    return fail(
      `Taming a wild ${sp.label} requires ${sp.tameFoodCost} Raw Food (only ${availableRawFood} available).`
    );
  }

  const { agri, rawMeta } = readWave63CivicAgriState(state);
  const working = cloneWave63CivicAgriState(agri);
  working.day = Math.max(working.day, Math.max(1, Math.floor(wave63CivicSafeNum(state.day, working.day))));

  const animalId = `an-${working.day}-${working.seq + working.animals.length + 1}-${speciesId.slice(0, 3)}`;
  const res = tameWildAnimal(working, {
    animalId,
    name: opts.name ?? sp.label,
    speciesId,
    handlerId,
    handlerName,
    handlerSkill,
    foodAvailable: availableRawFood,
    inspiredTaming: opts.inspiredTaming,
  });

  if (!res.result.ok) {
    // Atomic rollback: zero resource deduction on blocked attempt
    return fail(res.result.summary);
  }

  // Atomic commit: deduct real raw_food and persist compact <= 900 B wire
  const spent = Math.max(0, Math.floor(res.result.foodConsumed));
  state.resources.raw_food = Math.max(0, availableRawFood - spent);
  res.state.stockpile.food = Math.max(0, Math.floor(state.resources.raw_food));

  const persistedBytes = persistWave63CivicAgriCompact(state, res.state, rawMeta, {
    keepAnimalId: res.result.tamed ? animalId : undefined,
  });

  return {
    ok: true,
    tamed: res.result.tamed,
    animalId: res.result.tamed ? animalId : null,
    speciesId,
    rawFoodSpent: spent,
    successChance: res.result.successChance,
    revengeTriggered: res.result.revengeTriggered,
    bonded: res.result.bonded,
    persistedBytes,
    summary: sanitizePlainEnglishLabel(res.result.summary, `Taming attempt on ${sp.label} finished.`, 180),
  };
}

export function executeWave63TrainAnimal(
  state: GameState,
  animalId: string,
  skill: AnimalTrainingSkill,
  opts: Wave63TrainAnimalOptions = {}
): Wave63TrainAnimalActionResult {
  const skillSpec = ANIMAL_TRAINING_CATALOG[skill];
  const fail = (summary: string, level = 0): Wave63TrainAnimalActionResult => ({
    ok: false,
    trained: false,
    animalId,
    skill,
    skillLabel: skillSpec?.label ?? 'Training',
    levelBefore: level,
    levelAfter: level,
    mastered: skillSpec ? level >= skillSpec.stepsRequired : false,
    rawFoodSpent: 0,
    bondedNow: false,
    bondedColonistName: null,
    persistedBytes: 0,
    summary: sanitizePlainEnglishLabel(summary, 'Animal training blocked.', 160),
  });

  if (!skillSpec) {
    return fail('Unknown animal training skill selected.');
  }
  if (!state || state.gameOver || state.victory) {
    return fail('Cannot train colony animals after the campaign has ended.');
  }

  const adults = getWave63CivicCampAdults(state);
  if (adults.length === 0 && opts.handlerSkill === undefined) {
    return fail('Training colony animals requires at least one healthy settler.');
  }

  const { agri, rawMeta } = readWave63CivicAgriState(state);
  const working = cloneWave63CivicAgriState(agri);
  working.day = Math.max(working.day, Math.max(1, Math.floor(wave63CivicSafeNum(state.day, working.day))));

  const target = working.animals.find((a) => a.id === animalId);
  if (!target) {
    return fail('Target colony animal was not found.');
  }

  const currentLevel = target.training[skill] ?? 0;
  if (currentLevel >= skillSpec.stepsRequired && target.trainingDecayProgress <= 0) {
    return fail(
      `${sanitizePlainEnglishLabel(target.name, 'Animal', 20)} has already mastered ${skillSpec.label}.`,
      currentLevel
    );
  }

  const sp = ANIMAL_SPECIES_CATALOG[target.speciesId];
  const availableRawFood = Math.max(0, Math.floor(wave63CivicSafeNum(state.resources?.raw_food, 0)));
  if (availableRawFood < sp.trainFoodCost) {
    return fail(
      `Training ${sanitizePlainEnglishLabel(target.name, sp.label, 20)} in ${skillSpec.label} requires ${sp.trainFoodCost} Raw Food (only ${availableRawFood} available).`,
      currentLevel
    );
  }

  const best = selectWave63BestHandler(adults);
  const handlerId = opts.handlerId ?? best.id;
  const handlerName = sanitizePlainEnglishLabel(opts.handlerName ?? best.name, 'Handler', 18);
  const handlerSkill = Math.max(0, Math.min(20, Math.floor(opts.handlerSkill ?? best.skill)));

  const res = trainColonyAnimal(working, {
    animalId,
    skill,
    handlerId,
    handlerName,
    handlerSkill,
    foodAvailable: availableRawFood,
    inspiredTaming: opts.inspiredTaming,
  });

  if (!res.result.ok) {
    // Atomic rollback: zero resource deduction on prerequisite/caravan/skill rejection
    return fail(res.result.summary, currentLevel);
  }

  // Atomic commit: deduct real raw_food and persist compact <= 900 B wire
  const spent = Math.max(0, Math.floor(res.result.foodConsumed));
  state.resources.raw_food = Math.max(0, availableRawFood - spent);
  res.state.stockpile.food = Math.max(0, Math.floor(state.resources.raw_food));

  const persistedBytes = persistWave63CivicAgriCompact(state, res.state, rawMeta, {
    keepAnimalId: animalId,
  });

  return {
    ok: true,
    trained: res.result.trained,
    animalId: res.result.animalId,
    skill: res.result.skill,
    skillLabel: res.result.skillLabel,
    levelBefore: res.result.levelBefore,
    levelAfter: res.result.levelAfter,
    mastered: res.result.mastered,
    rawFoodSpent: spent,
    bondedNow: res.result.bondedNow,
    bondedColonistName: res.result.bondedColonistName,
    persistedBytes,
    summary: sanitizePlainEnglishLabel(res.result.summary, `Trained ${skillSpec.label}.`, 180),
  };
}

type DynastySubFilter =
  | 'all'
  | 'faith'
  | 'market'
  | 'clinic'
  | 'inn'
  | 'politics'
  | 'civic'
  | 'stories'
  | 'dynasty';

const cardCls = 'rim-panel rounded-2xl border border-white/10 p-3.5 space-y-2.5';
const headingCls = 'rim-display flex items-center gap-2 text-[16px] font-bold text-[#FFCA80]';
const pillCls = 'bg-[#65B5CE]/15 text-[#A1DCEB] px-2 py-0.5 rounded-md text-xs font-bold rf-nums';
const subCardCls = 'rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-1.5';
const hintCls = 'text-[#B3C7C8] text-xs leading-relaxed';

// ============================================================================
// Wave 66 Track 2: Deep Ideology Memes, Altar Rituals & Sacred Relics Sanctuary
// ============================================================================

export const WAVE66_IDEOLOGY_MAX_PERSIST_BYTES = 850;

const WAVE66_IDEO_CORE_KEYS = new Set<string>([
  'v',
  's',
  'd',
  'cr',
  'mg',
  'al',
  'fs',
  'rc',
  'rl',
  'pg',
  'hi',
  'st',
  'cp',
  'co',
  'ch',
]);

type StateWithWave66Ideology = GameState & {
  livingExpansion?: {
    ideologyPrecepts?: unknown;
    [key: string]: unknown;
  };
};

export interface Wave66IdeologyMemeVm {
  id: IdeologyMemeId;
  label: string;
  tagline: string;
  active: boolean;
  conflictsWithLabels: string[];
  hasConflictRule: boolean;
  conflictNote: string | null;
}

export interface Wave66PreceptBadgeVm {
  id: PreceptId;
  label: string;
  stance: string;
  stanceLabel: string;
  impactBadge: string;
  isHighlighted: boolean;
}

export interface Wave66IdeologyColonistCertaintyVm {
  id: string;
  name: string;
  creedId: string;
  creedName: string;
  followsColonyCreed: boolean;
  certaintyPct: number;
  ritualMoodDelta: number;
  ritualMoodRemainingDays: number;
  isMoralGuide: boolean;
  canConvert: boolean;
  convertDisabledReason: string | null;
}

export interface Wave66AltarRitualVm {
  id: IdeologyRitualId;
  label: string;
  description: string;
  cooldownDays: number;
  cooldownRemainingDays: number;
  onCooldown: boolean;
  expectedQualityPct: number;
  expectedOutcomeTier: RitualOutcomeTier;
  expectedOutcomeLabel: string;
  mealCost: number;
  woodCost: number;
  silverCost: number;
  teaBrewCost: number;
  requiresEnshrinedRelic: boolean;
  requiresDissenterTarget: boolean;
  synergyMemeLabel: string | null;
  synergyActive: boolean;
  shortfallReasons: string[];
  canHost: boolean;
  disabledReason: string | null;
}

export interface Wave66SacredRelicVm {
  id: SacredRelicId;
  label: string;
  title: string;
  description: string;
  status: RelicStatus;
  statusLabel: string;
  cluesFound: number;
  cluesRequired: number;
  cluesProgressLabel: string;
  recoveryMinPower: number;
  colonyExpeditionPower: number;
  silverCost: number;
  mealsCost: number;
  ritualQualityBonusPct: number;
  pilgrimageGoodwillBonus: number;
  colonyMoodBonus: number;
  canLaunchExpedition: boolean;
  expeditionDisabledReason: string | null;
  canEnshrine: boolean;
  enshrineDisabledReason: string | null;
}

export interface Wave66IdeologyPreceptsViewModel {
  day: number;
  persistedPresent: boolean;
  creedId: string;
  creedName: string;
  developmentPoints: number;
  reformsCompleted: number;
  activeMemes: Wave66IdeologyMemeVm[];
  allMemes: Wave66IdeologyMemeVm[];
  activeMemeCount: number;
  maxActiveMemes: number;
  hasTranshumanistActive: boolean;
  hasFleshPurityActive: boolean;
  transhumanistFleshPurityConflictLabel: string;
  preceptBadges: Wave66PreceptBadgeVm[];
  moralGuideId: string | null;
  moralGuideName: string | null;
  moralGuideSocialSkill: number;
  conversionCooldownDays: number;
  conversionCooldownRemainingDays: number;
  colonists: Wave66IdeologyColonistCertaintyVm[];
  adherentCount: number;
  dissenterCount: number;
  avgCertaintyPct: number;
  defaultConversionTargetId: string | null;
  defaultConversionTargetName: string | null;
  canPerformConversion: boolean;
  conversionDisabledReason: string | null;
  hasAltar: boolean;
  hasIdeogram: boolean;
  roomTier: RoomImpressivenessTier;
  roomTierLabel: string;
  reliquarySlots: number;
  enshrinedRelicCount: number;
  enshrinedRitualBonusPct: number;
  pilgrimageGoodwill: number;
  colonyMeals: number;
  colonyWood: number;
  colonySilver: number;
  colonyTeaBrew: number;
  participantCount: number;
  colonyExpeditionPower: number;
  rituals: Wave66AltarRitualVm[];
  relics: Wave66SacredRelicVm[];
  totalConversions: number;
  totalRitualsHeld: number;
  totalUnforgettableRituals: number;
  totalRelicsRecovered: number;
  headline: string;
  alerts: string[];
}

export interface Wave66MoralConversionOptions {
  guideColonistId?: string;
  guideSocialSkill?: number;
  targetStubbornnessPct?: number;
  targetMoodPct?: number;
}

export interface Wave66MoralConversionActionResult {
  ok: boolean;
  code: string;
  guideId: string | null;
  guideName: string | null;
  targetId: string;
  targetName: string | null;
  resisted: boolean;
  converted: boolean;
  certaintyBefore: number;
  certaintyAfter: number;
  cooldownDaysApplied: number;
  persistedBytes: number;
  summary: string;
}

export interface Wave66HostRitualOptions {
  targetDissenterId?: string;
  participantCount?: number;
  guideSocialSkill?: number;
  roomTierOverride?: RoomImpressivenessTier;
  hasAltarOverride?: boolean;
}

export interface Wave66HostRitualActionResult {
  ok: boolean;
  code: string;
  ritualId: IdeologyRitualId;
  ritualLabel: string;
  qualityPct: number;
  outcomeTier: RitualOutcomeTier | null;
  outcomeLabel: string | null;
  moodDelta: number;
  developmentPointsAwarded: number;
  mealsSpent: number;
  woodSpent: number;
  silverSpent: number;
  teaBrewSpent: number;
  cooldownDaysApplied: number;
  persistedBytes: number;
  summary: string;
}

export interface Wave66LaunchRelicExpeditionOptions {
  expeditionPower?: number;
  autoEnshrine?: boolean;
}

export interface Wave66LaunchRelicExpeditionActionResult {
  ok: boolean;
  code: string;
  relicId: SacredRelicId;
  relicLabel: string;
  recovered: boolean;
  enshrined: boolean;
  repelledByGuardians: boolean;
  expeditionPower: number;
  requiredPower: number;
  silverSpent: number;
  mealsSpent: number;
  developmentPointsAwarded: number;
  persistedBytes: number;
  summary: string;
}

export interface Wave66EnshrineRelicActionResult {
  ok: boolean;
  code: string;
  relicId: SacredRelicId;
  relicLabel: string;
  enshrinedCount: number;
  ritualQualityBonusPct: number;
  pilgrimageGoodwillDelta: number;
  persistedBytes: number;
  summary: string;
}

function wave66IdeoSafeNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function wave66IdeoUtf8Bytes(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function wave66IdeoDeriveSeed(state: GameState | null | undefined): number {
  const base = Math.floor(wave66IdeoSafeNum(state?.mapSeed, 6404));
  const day = Math.max(1, Math.floor(wave66IdeoSafeNum(state?.day, 1)));
  return ((base >>> 0) ^ Math.imul(day, 2654435761)) >>> 0;
}

function cloneWave66IdeologyState(
  src: Readonly<RimworldIdeologyPreceptsState>
): RimworldIdeologyPreceptsState {
  const relics = {} as RimworldIdeologyPreceptsState['relics'];
  for (const rid of SACRED_RELIC_IDS) {
    const entry = src.relics?.[rid];
    relics[rid] = entry
      ? {
          ...entry,
          clueSourceHashes: Array.isArray(entry.clueSourceHashes) ? [...entry.clueSourceHashes] : [],
        }
      : {
          id: rid,
          status: 'rumored',
          cluesFound: 0,
          clueSourceHashes: [],
          discoveredDay: 0,
          recoveredDay: 0,
          enshrinedDay: 0,
        };
  }
  const ritualLastPerformedDay = {} as Record<IdeologyRitualId, number>;
  for (const rid of RITUAL_IDS) {
    ritualLastPerformedDay[rid] = Math.max(0, wave66IdeoSafeNum(src.ritualLastPerformedDay?.[rid], 0));
  }

  return {
    version: src.version,
    seed: src.seed,
    day: src.day,
    creed: {
      ...src.creed,
      memes: Array.isArray(src.creed?.memes) ? [...src.creed.memes] : ['collectivist'],
      precepts: { ...src.creed.precepts },
    },
    moralGuideId: src.moralGuideId ?? null,
    lastMoralConversionDay: src.lastMoralConversionDay,
    altar: { ...src.altar },
    festivalStockpile: { ...src.festivalStockpile },
    ritualLastPerformedDay,
    relics,
    pilgrimageGoodwill: src.pilgrimageGoodwill,
    history: { ...src.history },
    colonists: Array.isArray(src.colonists) ? src.colonists.map((c) => ({ ...c })) : [],
    chronicle: Array.isArray(src.chronicle) ? src.chronicle.map((e) => ({ ...e })) : [],
    totalConversionAttempts: src.totalConversionAttempts,
    totalConversions: src.totalConversions,
    totalConversionResistances: src.totalConversionResistances,
    totalRitualsHeld: src.totalRitualsHeld,
    totalUnforgettableRituals: src.totalUnforgettableRituals,
    totalInspiredRecruits: src.totalInspiredRecruits,
    totalCluesDiscovered: src.totalCluesDiscovered,
    totalRelicsRecovered: src.totalRelicsRecovered,
  };
}

function isFullWave66IdeologyState(obj: Record<string, unknown>): boolean {
  return (
    Boolean(obj.creed && typeof obj.creed === 'object') &&
    Boolean(obj.altar && typeof obj.altar === 'object') &&
    Boolean(obj.relics && typeof obj.relics === 'object') &&
    Array.isArray(obj.colonists)
  );
}

function isCompactWave66IdeologyObject(obj: Record<string, unknown>): boolean {
  return (
    Array.isArray(obj.cr) ||
    Array.isArray(obj.al) ||
    Array.isArray(obj.rl) ||
    Array.isArray(obj.rc) ||
    Array.isArray(obj.co)
  );
}

function readWave66IdeologyPreceptsState(state: GameState | null | undefined): {
  ideo: RimworldIdeologyPreceptsState;
  persistedPresent: boolean;
  rawMeta: Record<string, number | boolean>;
} {
  const safeDay = Math.max(1, Math.floor(wave66IdeoSafeNum(state?.day, 1)));
  const fallback = (): {
    ideo: RimworldIdeologyPreceptsState;
    persistedPresent: boolean;
    rawMeta: Record<string, number | boolean>;
  } => ({
    ideo: createIdeologyPreceptsState({
      seed: wave66IdeoDeriveSeed(state),
      day: safeDay,
    }),
    persistedPresent: false,
    rawMeta: {},
  });

  const host = state as StateWithWave66Ideology | null | undefined;
  const candidate: unknown = host?.livingExpansion?.ideologyPrecepts;
  if (!candidate) return fallback();

  const rawMeta: Record<string, number | boolean> = {};
  const captureMeta = (rec: Record<string, unknown>): void => {
    for (const [k, v] of Object.entries(rec)) {
      if (k === 'p' || WAVE66_IDEO_CORE_KEYS.has(k)) continue;
      if (typeof v === 'number' && Number.isFinite(v)) {
        rawMeta[k] = v;
      } else if (typeof v === 'boolean') {
        rawMeta[k] = v;
      }
    }
  };

  const decodeInner = (val: unknown): RimworldIdeologyPreceptsState | null => {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed.startsWith('{')) return null;
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
        return decodeInner(parsed);
      } catch {
        return null;
      }
    }
    if (!val || typeof val !== 'object' || Array.isArray(val)) return null;
    const obj = val as Record<string, unknown>;
    captureMeta(obj);
    if ('p' in obj && obj.p !== undefined) {
      return decodeInner(obj.p);
    }
    if (isFullWave66IdeologyState(obj)) {
      return cloneWave66IdeologyState(obj as unknown as RimworldIdeologyPreceptsState);
    }
    if (isCompactWave66IdeologyObject(obj)) {
      return deserializeIdeologyPreceptsFromSave(obj);
    }
    return null;
  };

  const decoded = decodeInner(candidate);
  if (!decoded) return fallback();
  return {
    ideo: decoded,
    persistedPresent: true,
    rawMeta,
  };
}

function getWave66IdeoLivingAdults(state: GameState | null | undefined): Pawn[] {
  if (!state || !Array.isArray(state.pawns)) return [];
  return state.pawns.filter(
    (p) => p && p.faction === 'colony' && !p.dead && !p.downed && !p.isYouth && !p.awayOnExpeditionId
  );
}

function computeWave66GuideSocialSkill(
  state: GameState | null | undefined,
  guideId: string | null
): number {
  if (!state || !Array.isArray(state.pawns) || !guideId) return 8;
  const pawn = state.pawns.find((p) => p && p.id === guideId && !p.dead);
  if (!pawn) return 8;
  const intel = Math.max(0, Math.floor(wave66IdeoSafeNum(pawn.skills?.intellectual, 6)));
  const traitBonus = pawn.trait === 'Kind' || pawn.trait === 'Optimist' ? 3 : 0;
  return Math.max(2, Math.min(20, intel + traitBonus));
}

function computeWave66ColonyExpeditionPower(state: GameState | null | undefined): number {
  const adults = getWave66IdeoLivingAdults(state);
  let total = 0;
  for (const p of adults) {
    const shooting = Math.max(0, wave66IdeoSafeNum(p.skills?.shooting, 0));
    const melee = Math.max(0, wave66IdeoSafeNum(p.skills?.melee, 0));
    const armedBonus = p.weapon && p.weapon !== 'fists' ? 6 : 0;
    const armorBonus = p.hasArmor ? 6 : 0;
    total += 10 + shooting * 1.1 + melee * 0.7 + armedBonus + armorBonus;
  }
  return Math.round(total);
}

function computeWave66RitualEffectiveCost(
  ideo: Readonly<RimworldIdeologyPreceptsState>,
  ritualId: IdeologyRitualId
): {
  mealCost: number;
  woodCost: number;
  silverCost: number;
  teaBrewFromStock: number;
  teaBrewSubstituted: number;
} {
  const spec = RITUAL_CATALOG[ritualId];
  const needTea = spec.resourceCost.teaBrew;
  const stockTea = Math.max(0, Math.floor(ideo.festivalStockpile.teaBrew));
  const teaBrewFromStock = Math.min(needTea, stockTea);
  const teaBrewSubstituted = Math.max(0, needTea - teaBrewFromStock);
  // Zero freebies: any missing Tea Brew is freshly provisioned using +1 Meal & +5 Silver each
  return {
    mealCost: spec.resourceCost.meals + teaBrewSubstituted,
    woodCost: spec.resourceCost.wood,
    silverCost: spec.resourceCost.silver + teaBrewSubstituted * 5,
    teaBrewFromStock,
    teaBrewSubstituted,
  };
}

function describeWave66PreceptImpact(pid: PreceptId, stance: string): {
  impactBadge: string;
  isHighlighted: boolean;
} {
  if (pid === 'bionics_stance') {
    if (stance === 'abhorred') return { impactBadge: 'Natural +5 Mood · Bionics -8', isHighlighted: true };
    if (stance === 'demanded') return { impactBadge: 'Bionics +6 · Aging Flesh -5', isHighlighted: true };
    if (stance === 'approved') return { impactBadge: 'Bionics +3 Mood', isHighlighted: true };
    return { impactBadge: 'Neutral on Implants', isHighlighted: false };
  }
  if (pid === 'raiding_stance') {
    if (stance === 'required') return { impactBadge: 'Raid +6 · Peaceful >12d -6', isHighlighted: true };
    if (stance === 'prohibited') return { impactBadge: 'Peaceful Colony Stance', isHighlighted: true };
    return { impactBadge: 'Standard Frontier Raids', isHighlighted: false };
  }
  if (pid === 'research_speed') {
    if (stance === 'zealous') return { impactBadge: '+20% Void/Archive Research', isHighlighted: true };
    if (stance === 'accelerated') return { impactBadge: '+15% Lab Research Speed', isHighlighted: true };
    if (stance === 'slowed') return { impactBadge: 'Traditional Study Pace', isHighlighted: false };
    return { impactBadge: '100% Research Pace', isHighlighted: false };
  }
  if (pid === 'mining_yield') {
    if (stance === 'revered') return { impactBadge: '+25% Mining Yield · Underground +4', isHighlighted: true };
    if (stance === 'proficient') return { impactBadge: '+12% Mining Yield', isHighlighted: true };
    return { impactBadge: 'Standard Ore Yield', isHighlighted: false };
  }
  if (pid === 'tree_cutting') {
    if (stance === 'prohibited') return { impactBadge: 'Grove +5 · Mass Felling -6', isHighlighted: true };
    if (stance === 'disapproved') return { impactBadge: 'Heavy Logging -3 Mood', isHighlighted: true };
    return { impactBadge: 'Unrestricted Timber', isHighlighted: false };
  }
  if (pid === 'darkness_comfort') {
    if (stance === 'preferred') return { impactBadge: 'Darkness +3 · No Dark Penalty', isHighlighted: true };
    if (stance === 'tolerated') return { impactBadge: 'No Darkness Penalty', isHighlighted: true };
    return { impactBadge: 'Prefers Lit Rooms', isHighlighted: false };
  }
  if (pid === 'feast_expectation') {
    if (stance === 'celebratory') return { impactBadge: 'Tea Brew +5 · +10% Craft Trade', isHighlighted: true };
    if (stance === 'austere') return { impactBadge: '+12% Work Drive · Humble +3', isHighlighted: true };
    return { impactBadge: 'Standard Festival Tempo', isHighlighted: false };
  }
  if (pid === 'combat_fervor') {
    if (stance === 'zealous') return { impactBadge: 'Battle Morale & Discipline +10%', isHighlighted: true };
    if (stance === 'steadfast') return { impactBadge: 'Steady Defense Composure', isHighlighted: false };
    return { impactBadge: 'Defensive Posture', isHighlighted: false };
  }
  if (pid === 'anomaly_study') {
    if (stance === 'embrace') return { impactBadge: 'Monolith Study +5 · Suppress -6', isHighlighted: true };
    if (stance === 'suppress') return { impactBadge: 'Strict Containment Doctrine', isHighlighted: true };
    return { impactBadge: 'Cautious Observation', isHighlighted: false };
  }
  if (pid === 'charity_stance') {
    if (stance === 'essential') return { impactBadge: 'Aiding Travelers +5 Mood', isHighlighted: true };
    if (stance === 'worthwhile') return { impactBadge: 'Aiding Travelers +2 Mood', isHighlighted: false };
    return { impactBadge: 'Optional Charity', isHighlighted: false };
  }
  if (pid === 'slavery_stance') {
    if (stance === 'horrible') return { impactBadge: 'Captive Labor Abhorred', isHighlighted: true };
    if (stance === 'honorable') return { impactBadge: 'Captive Labor Accepted', isHighlighted: false };
    return { impactBadge: 'Free Settler Preference', isHighlighted: false };
  }
  if (stance === 'abhorrent') return { impactBadge: 'Executions Abhorred', isHighlighted: true };
  if (stance === 'respected') return { impactBadge: 'Harsh Frontier Justice', isHighlighted: false };
  return { impactBadge: 'Guilty Executions Only', isHighlighted: false };
}

function persistWave66IdeologyCompact(
  state: GameState,
  next: Readonly<RimworldIdeologyPreceptsState>,
  rawMeta: Record<string, number | boolean>,
  opts: { keepColonistIds?: ReadonlyArray<string> } = {}
): number {
  const compact = JSON.parse(serializeIdeologyPreceptsForSave(next)) as Record<string, unknown>;
  for (const [k, v] of Object.entries(rawMeta)) {
    if (!WAVE66_IDEO_CORE_KEYS.has(k)) {
      compact[k] = v;
    }
  }

  const protectedIds = new Set<string>(opts.keepColonistIds ?? []);
  if (next.moralGuideId) protectedIds.add(next.moralGuideId);

  const measure = (): number => wave66IdeoUtf8Bytes(JSON.stringify(compact));
  let bytes = measure();

  // 1. Trim oldest chronicle entries first (preserves 100% of mechanical state & 32-char IDs)
  if (bytes > WAVE66_IDEOLOGY_MAX_PERSIST_BYTES && Array.isArray(compact.ch)) {
    const ch = compact.ch as unknown[];
    while (bytes > WAVE66_IDEOLOGY_MAX_PERSIST_BYTES && ch.length > 0) {
      ch.shift();
      bytes = measure();
    }
  }

  // 2. Gently shorten display names (NEVER truncate 32-char colonist IDs in co[i][0] or mg[0]!)
  if (bytes > WAVE66_IDEOLOGY_MAX_PERSIST_BYTES) {
    if (Array.isArray(compact.cr) && typeof compact.cr[1] === 'string') {
      compact.cr[1] = compact.cr[1].slice(0, 20);
    }
    if (Array.isArray(compact.co)) {
      for (const row of compact.co as unknown[][]) {
        if (typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
      }
    }
    if (Array.isArray(compact.cp)) {
      for (const row of compact.cp as unknown[][]) {
        if (typeof row[1] === 'string') row[1] = row[1].slice(0, 14);
      }
    }
    bytes = measure();
  }

  // 3. Drop clueSourceHashes on relics whose 3/3 location is already revealed/recovered/enshrined
  if (bytes > WAVE66_IDEOLOGY_MAX_PERSIST_BYTES && Array.isArray(compact.rl)) {
    for (const row of compact.rl as unknown[][]) {
      if (Number(row?.[0] ?? 0) >= 2 && Array.isArray(row?.[2]) && row[2].length > 0) {
        row[2] = [];
      }
    }
    bytes = measure();
  }

  // 4. Trim non-protected adherents first (keep Moral Guide, protected targets & dissenters with full 32-char IDs!)
  if (bytes > WAVE66_IDEOLOGY_MAX_PERSIST_BYTES && Array.isArray(compact.co)) {
    const co = compact.co as unknown[][];
    for (let pass = 0; pass < 2 && bytes > WAVE66_IDEOLOGY_MAX_PERSIST_BYTES; pass += 1) {
      for (let i = co.length - 1; i >= 0 && bytes > WAVE66_IDEOLOGY_MAX_PERSIST_BYTES; i -= 1) {
        const cid = String(co[i]?.[0] ?? '');
        const palIdx = Number(co[i]?.[2] ?? 0);
        if (protectedIds.has(cid)) continue;
        if (pass === 0 && palIdx !== 0) continue; // Keep dissenters during pass 0
        co.splice(i, 1);
        bytes = measure();
      }
    }

    // Re-index creed palette cleanly if unused foreign creeds remain
    if (bytes > WAVE66_IDEOLOGY_MAX_PERSIST_BYTES && Array.isArray(compact.cp)) {
      const cp = compact.cp as unknown[][];
      const usedPalette = new Set<number>([0]);
      for (const row of co) {
        usedPalette.add(Number(row?.[2] ?? 0));
      }
      const nextPalette: unknown[][] = [];
      const remap = new Map<number, number>();
      for (let idx = 0; idx < cp.length; idx += 1) {
        if (usedPalette.has(idx)) {
          remap.set(idx, nextPalette.length);
          nextPalette.push(cp[idx]);
        }
      }
      for (const row of co) {
        const oldIdx = Number(row?.[2] ?? 0);
        row[2] = remap.get(oldIdx) ?? 0;
      }
      compact.cp = nextPalette;
      bytes = measure();
    }
  }

  const host = state as StateWithWave66Ideology;
  if (!host.livingExpansion || typeof host.livingExpansion !== 'object') {
    host.livingExpansion = {};
  }
  host.livingExpansion.ideologyPrecepts = compact;
  return bytes;
}

/**
 * Pure zero-mutation Wave 66 Deep Ideology Memes, Altar Rituals & Sacred Relics ViewModel.
 * Reads `livingExpansion?.ideologyPrecepts` across all 5 wire formats and sparse legacy saves.
 */
export function buildWave66IdeologyPreceptsViewModel(
  state: GameState | null | undefined
): Wave66IdeologyPreceptsViewModel {
  const { ideo, persistedPresent } = readWave66IdeologyPreceptsState(state);
  const day = Math.max(1, Math.floor(wave66IdeoSafeNum(state?.day, ideo.day)));
  const evalIdeo: RimworldIdeologyPreceptsState = {
    ...ideo,
    day: Math.max(ideo.day, day),
  };

  const colonyMeals = Math.max(
    0,
    Math.floor(wave66IdeoSafeNum(state?.resources?.meal, ideo.festivalStockpile.meals))
  );
  const colonyWood = Math.max(
    0,
    Math.floor(wave66IdeoSafeNum(state?.resources?.wood, ideo.festivalStockpile.wood))
  );
  const colonySilver = Math.max(
    0,
    Math.floor(wave66IdeoSafeNum(state?.resources?.silver, ideo.festivalStockpile.silver))
  );
  const colonyTeaBrew = Math.max(0, Math.floor(ideo.festivalStockpile.teaBrew));

  const activeMemeSet = new Set<IdeologyMemeId>(ideo.creed.memes.slice(0, MAX_ACTIVE_MEMES));
  const hasTranshumanistActive = activeMemeSet.has('transhumanist');
  const hasFleshPurityActive = activeMemeSet.has('flesh_purity');

  const allMemes: Wave66IdeologyMemeVm[] = IDEOLOGY_MEME_IDS.map((mid) => {
    const spec = IDEOLOGY_MEME_CATALOG[mid];
    const active = activeMemeSet.has(mid);
    const conflictsWithLabels = spec.conflictsWith.map((cid) => IDEOLOGY_MEME_CATALOG[cid].label);
    const hasConflictRule = spec.conflictsWith.length > 0;
    let conflictNote: string | null = null;
    if (mid === 'transhumanist') {
      conflictNote = hasFleshPurityActive
        ? 'Blocked by active Flesh Purity meme'
        : 'Mutually exclusive with Flesh Purity';
    } else if (mid === 'flesh_purity') {
      conflictNote = hasTranshumanistActive
        ? 'Blocked by active Transhumanist meme'
        : 'Mutually exclusive with Transhumanist';
    }
    return {
      id: mid,
      label: spec.label,
      tagline: spec.tagline,
      active,
      conflictsWithLabels,
      hasConflictRule,
      conflictNote,
    };
  });
  const activeMemes = allMemes.filter((m) => m.active);

  const transhumanistFleshPurityConflictLabel = hasTranshumanistActive
    ? 'Transhumanist Active · Flesh Purity Excluded (Mutual Conflict)'
    : hasFleshPurityActive
      ? 'Flesh Purity Active · Transhumanist Excluded (Mutual Conflict)'
      : 'Conflict Rule: Transhumanist & Flesh Purity are Mutually Exclusive';

  const preceptBadges: Wave66PreceptBadgeVm[] = PRECEPT_IDS.map((pid) => {
    const spec = PRECEPT_CATALOG[pid];
    const stance = String(ideo.creed.precepts[pid] ?? spec.defaultStance);
    const stanceLabel =
      (spec.stanceLabels as Record<string, string>)[stance] ??
      sanitizeWave66IdeoLabel(stance, 'Standard', 24);
    const impact = describeWave66PreceptImpact(pid, stance);
    return {
      id: pid,
      label: spec.label,
      stance,
      stanceLabel,
      impactBadge: impact.impactBadge,
      isHighlighted: impact.isHighlighted,
    };
  });

  // Read-only colonist list (preferring registered ideology colonists, falling back to living camp adults)
  const rawColonists =
    ideo.colonists.length > 0
      ? ideo.colonists
      : getWave66IdeoLivingAdults(state)
          .slice(0, 6)
          .map((p) => ({
            id: p.id,
            name: sanitizeWave66IdeoLabel(p.name, 'Settler', 24),
            creedId: ideo.creed.id,
            creedName: ideo.creed.name,
            certaintyPct: 75,
            ritualMoodDelta: 0,
            ritualMoodRemainingDays: 0,
            lastConvertedDay: 0,
          }));

  const moralGuideRec = ideo.moralGuideId
    ? rawColonists.find((c) => c.id === ideo.moralGuideId && c.creedId === ideo.creed.id) ?? null
    : null;
  const moralGuideSocialSkill = computeWave66GuideSocialSkill(state, moralGuideRec?.id ?? null);
  const conversionCooldownRemainingDays = getMoralConversionCooldownRemainingDays(evalIdeo);

  const colonists: Wave66IdeologyColonistCertaintyVm[] = rawColonists.map((c) => {
    const followsColonyCreed = c.creedId === ideo.creed.id;
    const isMoralGuide = Boolean(moralGuideRec && c.id === moralGuideRec.id);
    let convertDisabledReason: string | null = null;
    if (followsColonyCreed) {
      convertDisabledReason = `Already follows ${ideo.creed.name}.`;
    } else if (!moralGuideRec) {
      convertDisabledReason = 'Assign an adherent Moral Guide before leading conversion.';
    } else if (conversionCooldownRemainingDays > 0) {
      convertDisabledReason = `Moral Conversion on cooldown (${conversionCooldownRemainingDays}d left).`;
    }
    return {
      id: c.id,
      name: sanitizeWave66IdeoLabel(c.name, 'Settler', 24),
      creedId: c.creedId,
      creedName: sanitizeWave66IdeoLabel(c.creedName, 'Frontier Creed', 32),
      followsColonyCreed,
      certaintyPct: Math.round(c.certaintyPct),
      ritualMoodDelta: Math.round(c.ritualMoodDelta),
      ritualMoodRemainingDays: Math.round(c.ritualMoodRemainingDays * 10) / 10,
      isMoralGuide,
      canConvert: convertDisabledReason === null,
      convertDisabledReason,
    };
  });

  const adherentCount = colonists.filter((c) => c.followsColonyCreed).length;
  const dissenterCount = colonists.length - adherentCount;
  const avgCertaintyPct =
    colonists.length > 0
      ? Math.round(colonists.reduce((acc, c) => acc + c.certaintyPct, 0) / colonists.length)
      : 0;

  const firstDissenter = colonists.find((c) => !c.followsColonyCreed) ?? null;
  const canPerformConversion = Boolean(firstDissenter && firstDissenter.canConvert);
  const conversionDisabledReason = firstDissenter
    ? firstDissenter.convertDisabledReason
    : 'All settlers already follow the colony creed.';

  const enshrinedBonuses = getEnshrinedRelicBonuses(evalIdeo);
  const livingAdults = getWave66IdeoLivingAdults(state);
  const participantCount = Math.max(livingAdults.length, colonists.length);
  const colonyExpeditionPower = computeWave66ColonyExpeditionPower(state);

  // Build all 5 Altar Rituals with live expected Ritual Quality % & real shortfall checks
  const rituals: Wave66AltarRitualVm[] = RITUAL_IDS.map((rid) => {
    const spec = RITUAL_CATALOG[rid];
    const cooldownRemainingDays = getRitualCooldownRemainingDays(evalIdeo, rid);
    const onCooldown = cooldownRemainingDays > 0;
    const cost = computeWave66RitualEffectiveCost(evalIdeo, rid);

    const quality = calculateRitualQuality(evalIdeo, {
      ritualId: rid,
      participantCount,
      moralGuidePresent: Boolean(moralGuideRec),
      guideSocialSkill: moralGuideSocialSkill,
      serveTeaBrewToast: spec.resourceCost.teaBrew > 0,
    });

    const shortfallReasons: string[] = [];
    if (colonyMeals < cost.mealCost) shortfallReasons.push(`Need ${cost.mealCost - colonyMeals} more Meal`);
    if (colonyWood < cost.woodCost) shortfallReasons.push(`Need ${cost.woodCost - colonyWood} more Wood`);
    if (colonySilver < cost.silverCost) shortfallReasons.push(`Need ${cost.silverCost - colonySilver} more Silver`);

    let disabledReason: string | null = null;
    if (onCooldown) {
      disabledReason = `On cooldown (${cooldownRemainingDays}d remaining of ${spec.cooldownDays}d).`;
    } else if (participantCount <= 0) {
      disabledReason = 'Requires at least 1 living settler to attend.';
    } else if (spec.requiresEnshrinedRelic && enshrinedBonuses.enshrinedCount <= 0) {
      disabledReason = 'Enshrine at least 1 Sacred Relic on the Altar first.';
    } else if (spec.requiresDissenterTarget && dissenterCount <= 0) {
      disabledReason = 'Requires a dissenting settler from another creed.';
    } else if (shortfallReasons.length > 0) {
      disabledReason = shortfallReasons.join(' · ');
    }

    const synergyMemeLabel = spec.synergyMeme ? IDEOLOGY_MEME_CATALOG[spec.synergyMeme].label : null;
    const synergyActive = Boolean(spec.synergyMeme && activeMemeSet.has(spec.synergyMeme));

    return {
      id: rid,
      label: spec.label,
      description: spec.description,
      cooldownDays: spec.cooldownDays,
      cooldownRemainingDays,
      onCooldown,
      expectedQualityPct: Math.round(quality.qualityPct),
      expectedOutcomeTier: quality.expectedTier,
      expectedOutcomeLabel: quality.expectedTierLabel,
      mealCost: cost.mealCost,
      woodCost: cost.woodCost,
      silverCost: cost.silverCost,
      teaBrewCost: spec.resourceCost.teaBrew,
      requiresEnshrinedRelic: spec.requiresEnshrinedRelic,
      requiresDissenterTarget: spec.requiresDissenterTarget,
      synergyMemeLabel,
      synergyActive,
      shortfallReasons,
      canHost: disabledReason === null,
      disabledReason,
    };
  });

  // Build all 3 Sacred Relic Hunt Chains
  const relics: Wave66SacredRelicVm[] = SACRED_RELIC_IDS.map((rid) => {
    const spec = SACRED_RELIC_CATALOG[rid];
    const prog = evalIdeo.relics[rid];
    const statusLabel = RELIC_STATUS_LABELS[prog.status] ?? 'Rumored';

    let expeditionDisabledReason: string | null = null;
    if (prog.status === 'recovered' || prog.status === 'enshrined') {
      expeditionDisabledReason = `${spec.label} has already been recovered.`;
    } else if (prog.cluesFound < spec.cluesRequired || prog.status !== 'location_revealed') {
      expeditionDisabledReason = `Gather ${spec.cluesRequired - prog.cluesFound} more verified clue(s) (${prog.cluesFound}/${spec.cluesRequired}).`;
    } else if (colonySilver < spec.recoveryCostSilver || colonyMeals < spec.recoveryCostMeals) {
      expeditionDisabledReason = `Requires ${spec.recoveryCostSilver} Silver & ${spec.recoveryCostMeals} Meals.`;
    }

    let enshrineDisabledReason: string | null = null;
    if (prog.status === 'enshrined') {
      enshrineDisabledReason = 'Already enshrined on the Altar.';
    } else if (prog.status !== 'recovered') {
      enshrineDisabledReason = 'Recover this Sacred Relic via expedition first.';
    } else if (!evalIdeo.altar.hasAltar) {
      enshrineDisabledReason = 'Consecrate a colony Altar before enshrining relics.';
    } else if (enshrinedBonuses.enshrinedCount >= evalIdeo.altar.reliquarySlots) {
      enshrineDisabledReason = `All ${evalIdeo.altar.reliquarySlots} Altar reliquary slots are full.`;
    }

    return {
      id: rid,
      label: spec.label,
      title: spec.title,
      description: spec.description,
      status: prog.status,
      statusLabel,
      cluesFound: prog.cluesFound,
      cluesRequired: spec.cluesRequired,
      cluesProgressLabel: `${prog.cluesFound}/${spec.cluesRequired} Clues`,
      recoveryMinPower: spec.recoveryMinPower,
      colonyExpeditionPower,
      silverCost: spec.recoveryCostSilver,
      mealsCost: spec.recoveryCostMeals,
      ritualQualityBonusPct: spec.ritualQualityBonusPct,
      pilgrimageGoodwillBonus: spec.pilgrimageGoodwillBonus,
      colonyMoodBonus: spec.colonyMoodBonus,
      canLaunchExpedition: expeditionDisabledReason === null,
      expeditionDisabledReason,
      canEnshrine: enshrineDisabledReason === null,
      enshrineDisabledReason,
    };
  });

  const alerts: string[] = [];
  if (dissenterCount > 0) {
    alerts.push(
      `${dissenterCount} dissenting settler${dissenterCount === 1 ? '' : 's'} follow an outside creed — Moral Guide conversion available.`
    );
  }
  const revealedRelics = relics.filter((r) => r.status === 'location_revealed');
  if (revealedRelics.length > 0) {
    alerts.push(
      `Vault coordinates revealed for ${revealedRelics.map((r) => r.label).join(', ')} (3/3 Clues) — launch paid Relic Expedition.`
    );
  }
  const recoveredRelics = relics.filter((r) => r.status === 'recovered');
  if (recoveredRelics.length > 0) {
    alerts.push(
      `${recoveredRelics.map((r) => r.label).join(', ')} recovered and ready to Enshrine on the Altar (+10% Ritual Quality).`
    );
  }

  const creedName = sanitizeWave66IdeoLabel(ideo.creed.name, 'Frontier Charter', 36);
  const roomTierLabel = ROOM_IMPRESSIVENESS_LABELS[evalIdeo.altar.roomTier] ?? 'Mediocre';
  const headline = !persistedPresent
    ? `${creedName}: ${activeMemes.map((m) => m.label).join(' · ')} — consecrate an Altar to unlock high-quality rituals and Sacred Relic shrines.`
    : `${creedName} (${activeMemes.length}/${MAX_ACTIVE_MEMES} Memes) · ${roomTierLabel} Sanctuary · ${enshrinedBonuses.enshrinedCount}/3 Relics Enshrined (+${enshrinedBonuses.ritualQualityBonusPct}% Ritual Quality).`;

  return {
    day,
    persistedPresent,
    creedId: ideo.creed.id,
    creedName,
    developmentPoints: ideo.creed.developmentPoints,
    reformsCompleted: ideo.creed.reformsCompleted,
    activeMemes,
    allMemes,
    activeMemeCount: activeMemes.length,
    maxActiveMemes: MAX_ACTIVE_MEMES,
    hasTranshumanistActive,
    hasFleshPurityActive,
    transhumanistFleshPurityConflictLabel,
    preceptBadges,
    moralGuideId: moralGuideRec?.id ?? null,
    moralGuideName: moralGuideRec ? sanitizeWave66IdeoLabel(moralGuideRec.name, 'Moral Guide', 24) : null,
    moralGuideSocialSkill,
    conversionCooldownDays: MORAL_CONVERSION_COOLDOWN_DAYS,
    conversionCooldownRemainingDays,
    colonists,
    adherentCount,
    dissenterCount,
    avgCertaintyPct,
    defaultConversionTargetId: firstDissenter?.id ?? null,
    defaultConversionTargetName: firstDissenter?.name ?? null,
    canPerformConversion,
    conversionDisabledReason,
    hasAltar: evalIdeo.altar.hasAltar,
    hasIdeogram: evalIdeo.altar.hasIdeogram,
    roomTier: evalIdeo.altar.roomTier,
    roomTierLabel,
    reliquarySlots: evalIdeo.altar.reliquarySlots,
    enshrinedRelicCount: enshrinedBonuses.enshrinedCount,
    enshrinedRitualBonusPct: enshrinedBonuses.ritualQualityBonusPct,
    pilgrimageGoodwill: Math.round(evalIdeo.pilgrimageGoodwill),
    colonyMeals,
    colonyWood,
    colonySilver,
    colonyTeaBrew,
    participantCount,
    colonyExpeditionPower,
    rituals,
    relics,
    totalConversions: evalIdeo.totalConversions,
    totalRitualsHeld: evalIdeo.totalRitualsHeld,
    totalUnforgettableRituals: evalIdeo.totalUnforgettableRituals,
    totalRelicsRecovered: evalIdeo.totalRelicsRecovered,
    headline,
    alerts,
  };
}

/**
 * Atomic Moral Guide conversion executor (3-day cooldown, real Certainty & resistance).
 * Rejects cleanly with ZERO state mutation on cooldown/missing guide/already adherent.
 */
export function executeWave66MoralConversion(
  state: GameState,
  targetColonistId: string,
  opts: Wave66MoralConversionOptions = {}
): Wave66MoralConversionActionResult {
  const fail = (code: string, summary: string): Wave66MoralConversionActionResult => ({
    ok: false,
    code,
    guideId: null,
    guideName: null,
    targetId: targetColonistId,
    targetName: null,
    resisted: false,
    converted: false,
    certaintyBefore: 0,
    certaintyAfter: 0,
    cooldownDaysApplied: 0,
    persistedBytes: 0,
    summary: sanitizeWave66IdeoLabel(summary, 'Moral conversion blocked.', 180),
  });

  if (!state || state.gameOver || state.victory) {
    return fail('campaign_ended', 'Cannot perform moral conversion after the campaign has ended.');
  }

  const { ideo, rawMeta } = readWave66IdeologyPreceptsState(state);
  const working = cloneWave66IdeologyState(ideo);
  working.day = Math.max(working.day, Math.max(1, Math.floor(wave66IdeoSafeNum(state.day, working.day))));

  const guideId = opts.guideColonistId ?? working.moralGuideId;
  const guideSocialSkill =
    opts.guideSocialSkill !== undefined
      ? Math.max(0, Math.min(20, Math.floor(opts.guideSocialSkill)))
      : computeWave66GuideSocialSkill(state, guideId);

  const liveTarget = Array.isArray(state.pawns)
    ? state.pawns.find((p) => p && p.id === targetColonistId)
    : undefined;

  const res = performMoralConversion(working, {
    targetColonistId,
    guideColonistId: guideId ?? undefined,
    guideSocialSkill,
    targetStubbornnessPct: opts.targetStubbornnessPct ?? 10,
    targetMoodPct: opts.targetMoodPct ?? (liveTarget ? wave66IdeoSafeNum(liveTarget.mood, 55) : 55),
  });

  if (!res.result.ok) {
    const lower = (res.result.reason ?? res.result.summary).toLowerCase();
    const code = lower.includes('cooldown')
      ? 'on_cooldown'
      : lower.includes('guide')
        ? 'no_guide'
        : 'conversion_rejected';
    return fail(code, res.result.reason ?? res.result.summary);
  }

  const persistedBytes = persistWave66IdeologyCompact(state, res.state, rawMeta, {
    keepColonistIds: [res.result.targetId, ...(res.result.guideId ? [res.result.guideId] : [])],
  });

  return {
    ok: true,
    code: res.result.converted ? 'converted' : res.result.resisted ? 'resisted' : 'certainty_lowered',
    guideId: res.result.guideId,
    guideName: res.result.guideName,
    targetId: res.result.targetId,
    targetName: res.result.targetName,
    resisted: res.result.resisted,
    converted: res.result.converted,
    certaintyBefore: res.result.certaintyBefore,
    certaintyAfter: res.result.certaintyAfter,
    cooldownDaysApplied: res.result.cooldownDaysApplied,
    persistedBytes,
    summary: sanitizeWave66IdeoLabel(res.result.summary, 'Moral conversion sermon completed.', 180),
  };
}

/**
 * Atomic paid Altar Ritual executor covering all 5 rituals (6-day cooldown + real
 * meal/wood/silver deductions from `state.resources`, zero freebies, <= 850 B persistence).
 */
export function executeWave66HostAltarRitual(
  state: GameState,
  ritualId: IdeologyRitualId,
  opts: Wave66HostRitualOptions = {}
): Wave66HostRitualActionResult {
  const spec = RITUAL_CATALOG[ritualId];
  const fail = (code: string, summary: string): Wave66HostRitualActionResult => ({
    ok: false,
    code,
    ritualId,
    ritualLabel: spec?.label ?? 'Altar Ritual',
    qualityPct: 0,
    outcomeTier: null,
    outcomeLabel: null,
    moodDelta: 0,
    developmentPointsAwarded: 0,
    mealsSpent: 0,
    woodSpent: 0,
    silverSpent: 0,
    teaBrewSpent: 0,
    cooldownDaysApplied: 0,
    persistedBytes: 0,
    summary: sanitizeWave66IdeoLabel(summary, 'Altar ritual blocked.', 180),
  });

  if (!spec) {
    return fail('unknown_ritual', 'Unknown Altar Ritual requested.');
  }
  if (!state || state.gameOver || state.victory) {
    return fail('campaign_ended', 'Cannot host Altar Rituals after the campaign has ended.');
  }

  const { ideo, rawMeta } = readWave66IdeologyPreceptsState(state);
  const working = cloneWave66IdeologyState(ideo);
  working.day = Math.max(working.day, Math.max(1, Math.floor(wave66IdeoSafeNum(state.day, working.day))));

  const cooldownRem = getRitualCooldownRemainingDays(working, ritualId);
  if (cooldownRem > 0) {
    return fail('on_cooldown', `${spec.label} is on cooldown for ${cooldownRem} more days.`);
  }

  const colonyMeals = Math.max(0, Math.floor(wave66IdeoSafeNum(state.resources?.meal, 0)));
  const colonyWood = Math.max(0, Math.floor(wave66IdeoSafeNum(state.resources?.wood, 0)));
  const colonySilver = Math.max(0, Math.floor(wave66IdeoSafeNum(state.resources?.silver, 0)));
  const effCost = computeWave66RitualEffectiveCost(working, ritualId);

  const missing: string[] = [];
  if (colonyMeals < effCost.mealCost) missing.push(`${effCost.mealCost - colonyMeals} Meal`);
  if (colonyWood < effCost.woodCost) missing.push(`${effCost.woodCost - colonyWood} Wood`);
  if (colonySilver < effCost.silverCost) missing.push(`${effCost.silverCost - colonySilver} Silver`);
  if (missing.length > 0) {
    return fail(
      'insufficient_resources',
      `${spec.label} requires ${effCost.mealCost} Meal, ${effCost.woodCost} Wood, and ${effCost.silverCost} Silver (short: ${missing.join(', ')}).`
    );
  }

  const livingAdults = getWave66IdeoLivingAdults(state);
  const participantCount =
    opts.participantCount !== undefined
      ? Math.max(0, Math.floor(opts.participantCount))
      : Math.max(livingAdults.length, working.colonists.length);

  const guideSocialSkill =
    opts.guideSocialSkill !== undefined
      ? Math.max(0, Math.min(20, Math.floor(opts.guideSocialSkill)))
      : computeWave66GuideSocialSkill(state, working.moralGuideId);

  const res = performIdeologyRitual(working, {
    ritualId,
    participantCount,
    moralGuidePresent: Boolean(working.moralGuideId),
    guideSocialSkill,
    targetDissenterId: opts.targetDissenterId,
    availableResources: {
      meals: colonyMeals,
      wood: colonyWood,
      silver: colonySilver,
      teaBrew: spec.resourceCost.teaBrew,
    },
    serveTeaBrewToast: spec.resourceCost.teaBrew > 0,
    hasAltarOverride: opts.hasAltarOverride,
    roomTierOverride: opts.roomTierOverride,
  });

  if (!res.result.ok) {
    const lower = (res.result.reason ?? res.result.summary).toLowerCase();
    const code = lower.includes('relic')
      ? 'relic_required'
      : lower.includes('dissent')
        ? 'dissenter_required'
        : 'ritual_rejected';
    return fail(code, res.result.reason ?? res.result.summary);
  }

  // Atomic commit: deduct real Meal, Wood, Silver from state.resources & stocked Tea Brew
  if (state.resources) {
    state.resources.meal = Math.max(0, colonyMeals - effCost.mealCost);
    state.resources.wood = Math.max(0, colonyWood - effCost.woodCost);
    state.resources.silver = Math.max(0, colonySilver - effCost.silverCost);
  }
  res.state.festivalStockpile.teaBrew = Math.max(
    0,
    res.state.festivalStockpile.teaBrew - effCost.teaBrewFromStock
  );

  const persistedBytes = persistWave66IdeologyCompact(state, res.state, rawMeta, {
    keepColonistIds: opts.targetDissenterId ? [opts.targetDissenterId] : [],
  });

  return {
    ok: true,
    code: 'ritual_completed',
    ritualId: res.result.ritualId,
    ritualLabel: res.result.ritualLabel,
    qualityPct: Math.round(res.result.quality?.qualityPct ?? 0),
    outcomeTier: res.result.outcomeTier,
    outcomeLabel: res.result.outcomeLabel,
    moodDelta: res.result.moodDelta,
    developmentPointsAwarded: res.result.developmentPointsAwarded,
    mealsSpent: effCost.mealCost,
    woodSpent: effCost.woodCost,
    silverSpent: effCost.silverCost,
    teaBrewSpent: effCost.teaBrewFromStock,
    cooldownDaysApplied: res.result.cooldownDaysApplied,
    persistedBytes,
    summary: sanitizeWave66IdeoLabel(res.result.summary, `${spec.label} completed.`, 180),
  };
}

/**
 * Atomic paid Sacred Relic Expedition executor.
 * Requires 3/3 clues (`location_revealed`) and real Silver & Meal provisions; enforces
 * unnerfed ancient vault guardian power checks; persists compact <= 850 B.
 */
export function executeWave66LaunchRelicExpedition(
  state: GameState,
  relicId: SacredRelicId,
  opts: Wave66LaunchRelicExpeditionOptions = {}
): Wave66LaunchRelicExpeditionActionResult {
  const spec = SACRED_RELIC_CATALOG[relicId];
  const fail = (
    code: string,
    summary: string,
    extra?: Partial<Wave66LaunchRelicExpeditionActionResult>
  ): Wave66LaunchRelicExpeditionActionResult => ({
    ok: false,
    code,
    relicId,
    relicLabel: spec?.label ?? 'Sacred Relic',
    recovered: false,
    enshrined: false,
    repelledByGuardians: false,
    expeditionPower: 0,
    requiredPower: spec?.recoveryMinPower ?? 50,
    silverSpent: 0,
    mealsSpent: 0,
    developmentPointsAwarded: 0,
    persistedBytes: 0,
    summary: sanitizeWave66IdeoLabel(summary, 'Relic expedition aborted.', 180),
    ...extra,
  });

  if (!spec) {
    return fail('unknown_relic', 'Unknown Sacred Relic requested.');
  }
  if (!state || state.gameOver || state.victory) {
    return fail('campaign_ended', 'Cannot launch Sacred Relic expeditions after the campaign has ended.');
  }

  const { ideo, rawMeta } = readWave66IdeologyPreceptsState(state);
  const working = cloneWave66IdeologyState(ideo);
  working.day = Math.max(working.day, Math.max(1, Math.floor(wave66IdeoSafeNum(state.day, working.day))));

  const prog = working.relics[relicId];
  if (prog.status === 'recovered' || prog.status === 'enshrined') {
    return fail('already_recovered', `${spec.label} has already been recovered.`);
  }
  if (prog.cluesFound < spec.cluesRequired || prog.status !== 'location_revealed') {
    return fail(
      'clues_incomplete',
      `${spec.label} needs ${spec.cluesRequired} verified clues before launching an expedition (${prog.cluesFound}/${spec.cluesRequired}).`
    );
  }

  const colonySilver = Math.max(0, Math.floor(wave66IdeoSafeNum(state.resources?.silver, 0)));
  const colonyMeals = Math.max(0, Math.floor(wave66IdeoSafeNum(state.resources?.meal, 0)));
  if (colonySilver < spec.recoveryCostSilver || colonyMeals < spec.recoveryCostMeals) {
    return fail(
      'insufficient_resources',
      `Relic expedition for ${spec.label} requires ${spec.recoveryCostSilver} Silver and ${spec.recoveryCostMeals} Meals.`
    );
  }

  const expeditionPower =
    opts.expeditionPower !== undefined
      ? Math.max(0, Math.round(opts.expeditionPower))
      : computeWave66ColonyExpeditionPower(state);

  const res = recoverSacredRelic(working, {
    relicId,
    expeditionPower,
    availableResources: {
      silver: colonySilver,
      meals: colonyMeals,
    },
    autoEnshrine: opts.autoEnshrine,
  });

  // Deduct real expedition provisions whenever the party actually deployed (including guardian repulsion)
  if (res.result.silverSpent > 0 || res.result.mealsSpent > 0) {
    if (state.resources) {
      state.resources.silver = Math.max(0, colonySilver - res.result.silverSpent);
      state.resources.meal = Math.max(0, colonyMeals - res.result.mealsSpent);
    }
    const persistedBytes = persistWave66IdeologyCompact(state, res.state, rawMeta);
    if (!res.result.ok) {
      return fail('repelled_by_guardians', res.result.summary, {
        repelledByGuardians: res.result.repelledByGuardians,
        expeditionPower: res.result.expeditionPower,
        requiredPower: res.result.requiredPower,
        silverSpent: res.result.silverSpent,
        mealsSpent: res.result.mealsSpent,
        persistedBytes,
      });
    }

    return {
      ok: true,
      code: res.result.enshrined ? 'recovered_and_enshrined' : 'recovered',
      relicId: res.result.relicId,
      relicLabel: res.result.relicLabel,
      recovered: res.result.recovered,
      enshrined: res.result.enshrined,
      repelledByGuardians: false,
      expeditionPower: res.result.expeditionPower,
      requiredPower: res.result.requiredPower,
      silverSpent: res.result.silverSpent,
      mealsSpent: res.result.mealsSpent,
      developmentPointsAwarded: res.result.developmentPointsAwarded,
      persistedBytes,
      summary: sanitizeWave66IdeoLabel(res.result.summary, `Recovered ${spec.label}.`, 180),
    };
  }

  return fail('expedition_rejected', res.result.reason ?? res.result.summary);
}

/**
 * Atomic Enshrine Relic executor placing a recovered Sacred Relic on the colony Altar
 * (+10% Ritual Quality & +8 Pilgrimage Goodwill), persisting compact <= 850 B.
 */
export function executeWave66EnshrineRelic(
  state: GameState,
  relicId: SacredRelicId
): Wave66EnshrineRelicActionResult {
  const spec = SACRED_RELIC_CATALOG[relicId];
  const fail = (code: string, summary: string): Wave66EnshrineRelicActionResult => ({
    ok: false,
    code,
    relicId,
    relicLabel: spec?.label ?? 'Sacred Relic',
    enshrinedCount: 0,
    ritualQualityBonusPct: 0,
    pilgrimageGoodwillDelta: 0,
    persistedBytes: 0,
    summary: sanitizeWave66IdeoLabel(summary, 'Relic enshrinement blocked.', 180),
  });

  if (!spec) {
    return fail('unknown_relic', 'Unknown Sacred Relic requested.');
  }
  if (!state || state.gameOver || state.victory) {
    return fail('campaign_ended', 'Cannot enshrine Sacred Relics after the campaign has ended.');
  }

  const { ideo, rawMeta } = readWave66IdeologyPreceptsState(state);
  const working = cloneWave66IdeologyState(ideo);
  working.day = Math.max(working.day, Math.max(1, Math.floor(wave66IdeoSafeNum(state.day, working.day))));

  const res = enshrineSacredRelic(working, relicId);
  if (!res.result.ok) {
    const lower = (res.result.reason ?? res.result.summary).toLowerCase();
    const code = lower.includes('altar')
      ? 'altar_required'
      : lower.includes('recovered')
        ? 'not_recovered'
        : 'enshrine_rejected';
    return fail(code, res.result.reason ?? res.result.summary);
  }

  const persistedBytes = persistWave66IdeologyCompact(state, res.state, rawMeta);

  return {
    ok: true,
    code: 'enshrined',
    relicId: res.result.relicId,
    relicLabel: res.result.relicLabel,
    enshrinedCount: res.result.enshrinedCount,
    ritualQualityBonusPct: res.result.ritualQualityBonusPct,
    pilgrimageGoodwillDelta: res.result.pilgrimageGoodwillDelta,
    persistedBytes,
    summary: sanitizeWave66IdeoLabel(res.result.summary, `Enshrined ${spec.label} on the Altar.`, 180),
  };
}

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
  const [faithOpen, setFaithOpen] = useState(true);
  const [marketOpen, setMarketOpen] = useState(true);
  const [clinicOpen, setClinicOpen] = useState(true);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [faithFeedback, setFaithFeedback] = useState<string | null>(null);
  const [marketFeedback, setMarketFeedback] = useState<string | null>(null);
  const [clinicFeedback, setClinicFeedback] = useState<string | null>(null);
  const [charterFeedback, setCharterFeedback] = useState<string | null>(null);
  const [festivalFeedback, setFestivalFeedback] = useState<string | null>(null);
  const [traditionFeedback, setTraditionFeedback] = useState<string | null>(null);
  const [hearingFeedback, setHearingFeedback] = useState<string | null>(null);
  const [politicsFeedback, setPoliticsFeedback] = useState<string | null>(null);
  const [familyFeedback, setFamilyFeedback] = useState<string | null>(null);
  const [ranchFeedback, setRanchFeedback] = useState<string | null>(null);
  const [captiveFeedback, setCaptiveFeedback] = useState<string | null>(null);
  const [regimesOpen, setRegimesOpen] = useState(true);
  const [petsLandmarksOpen, setPetsLandmarksOpen] = useState(true);
  const [courtMechsOpen, setCourtMechsOpen] = useState(true);
  const [dynastyInnovOpen, setDynastyInnovOpen] = useState(true);
  const [agriAnimalsOpen, setAgriAnimalsOpen] = useState(true);
  const [ideologyPreceptsOpen, setIdeologyPreceptsOpen] = useState(true);
  const [regimeFeedback, setRegimeFeedback] = useState<string | null>(null);
  const [petsStableFeedback, setPetsStableFeedback] = useState<string | null>(null);
  const [courtMechsFeedback, setCourtMechsFeedback] = useState<string | null>(null);
  const [dynastyInnovFeedback, setDynastyInnovFeedback] = useState<string | null>(null);
  const [agriAnimalsFeedback, setAgriAnimalsFeedback] = useState<string | null>(null);
  const [ideologyPreceptsFeedback, setIdeologyPreceptsFeedback] = useState<string | null>(null);
  const [selectedHookActions, setSelectedHookActions] = useState<Record<string, HookActionKind>>({});

  const depthVm = useMemo(() => buildCivilizationDepthUiViewModel(s), [s, panelTick]);
  const regimesPetsVm = useMemo(() => buildWave32RegimesAndPetsViewModel(s), [s, panelTick]);
  const courtMechsVm = useMemo(() => buildWave39CourtMechsViewModel(s), [s, panelTick]);
  const dynastyInnovVm = useMemo(() => buildWave43DynastyInnovViewModel(s), [s, panelTick]);
  const agriAnimalsVm = useMemo(() => buildWave63AgriAnimalsViewModel(s), [s, panelTick]);
  const ideologyPreceptsVm = useMemo(() => buildWave66IdeologyPreceptsViewModel(s), [s, panelTick]);
  const vm = useMemo(() => buildCivicDynastyViewModel(s), [s, panelTick]);
  const charterVm = useMemo(() => buildCivicCharterEdictsViewModel(s), [s, panelTick]);
  const festivalsVm = useMemo(() => buildFrontierFestivalsViewModel(s), [s, panelTick]);
  const traditionsVm = useMemo(() => buildCultureTraditionsUiViewModel(s), [s, panelTick]);
  const hearingsVm = useMemo(() => buildPublicHearingsUiViewModel(s), [s, panelTick]);
  const venuesVm = useMemo(() => buildPrivateCitizenVenuesViewModel(s), [s, panelTick]);
  const politicsVm = useMemo(() => buildPoliticsHooksViewModel(s), [s, panelTick]);
  const familyVm = useMemo(() => buildFamilyDynastyUiViewModel(s), [s, panelTick]);
  const ranchCaptiveVm = useMemo(() => buildRanchAndCaptiveUiViewModel(s), [s, panelTick]);

  const activePatientId =
    selectedPatientId && depthVm.clinic.patients.some((p) => p.pawnId === selectedPatientId)
      ? selectedPatientId
      : depthVm.clinic.defaultPatientPawnId;
  const activePatient =
    depthVm.clinic.patients.find((p) => p.pawnId === activePatientId) ?? null;

  const showIdeologyPrecepts =
    filter === 'all' || filter === 'faith' || filter === 'politics' || filter === 'civic';
  const showFaith = filter === 'all' || filter === 'faith' || filter === 'politics';
  const showRegimes = filter === 'all' || filter === 'politics' || filter === 'faith';
  const showAgriAnimals =
    filter === 'all' || filter === 'civic' || filter === 'dynasty' || filter === 'stories';
  const showDynastyInnov =
    filter === 'all' || filter === 'dynasty' || filter === 'civic' || filter === 'stories';
  const showCourtMechs =
    filter === 'all' || filter === 'politics' || filter === 'civic' || filter === 'dynasty';
  const showPetsAndLandmarks =
    filter === 'all' || filter === 'civic' || filter === 'stories' || filter === 'dynasty';
  const showMarket = filter === 'all' || filter === 'market' || filter === 'civic' || filter === 'dynasty';
  const showClinic = filter === 'all' || filter === 'clinic' || filter === 'civic';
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
    { id: 'faith', label: 'Faith & AI' },
    { id: 'market', label: 'Jobs & Market' },
    { id: 'clinic', label: 'Bionics Clinic' },
    { id: 'inn', label: 'Frontier Inn' },
    { id: 'politics', label: 'Politics & Hooks' },
    { id: 'civic', label: 'Civic Tiers' },
    { id: 'stories', label: 'Stories & Bonds' },
    { id: 'dynasty', label: 'Dynasty & Work' },
  ];

  const notifyFaith = (message: string, ok: boolean) => {
    setFaithFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyMarket = (message: string, ok: boolean) => {
    setMarketFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyClinic = (message: string, ok: boolean) => {
    setClinicFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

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

  const notifyRegime = (message: string, ok: boolean) => {
    setRegimeFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyPetsStable = (message: string, ok: boolean) => {
    setPetsStableFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyCourtMechs = (message: string, ok: boolean) => {
    setCourtMechsFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyDynastyInnov = (message: string, ok: boolean) => {
    setDynastyInnovFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyAgriAnimals = (message: string, ok: boolean) => {
    setAgriAnimalsFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  const notifyIdeologyPrecepts = (message: string, ok: boolean) => {
    setIdeologyPreceptsFeedback(message);
    setPanelTick((t) => t + 1);
    if (ok) save?.();
  };

  return (
    <div className="space-y-3 overflow-x-hidden" data-testid="civic-dynasty-tab">
      {/* Compact mobile section filter (>= 44px touch targets) */}
      <div
        role="group"
        aria-label="Filter civic and dynasty sections"
        className="grid grid-cols-3 gap-1.5"
      >
        {filters.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={
              'min-h-11 rounded-xl px-1.5 text-xs font-bold leading-tight transition ' +
              (filter === item.id ? 'rim-btn-brass' : 'rim-btn-steel text-[#c2d1d1]')
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* ================================================================= */}
      {/* WAVE 66 DECK: IDEOLIGION MEMES, ALTAR RITUALS & SACRED RELICS     */}
      {/* ================================================================= */}
      {showIdeologyPrecepts && (
        <section className={cardCls} data-testid="wave66-ideology-precepts-panel">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
            <h3 className={`${headingCls} min-w-0 break-words`}>
              <Sparkles size={18} className="shrink-0 text-[#E8AD55]" aria-hidden="true" />
              <span className="min-w-0 break-words">
                Ideoligion Memes, Altar Rituals &amp; Sacred Relics Sanctuary
              </span>
            </h3>
            <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto shrink-0">
              <span
                data-testid="wave66-ideology-summary-badge"
                className={`${pillCls} whitespace-nowrap shrink-0`}
              >
                {ideologyPreceptsVm.creedName} · {ideologyPreceptsVm.activeMemeCount}/{ideologyPreceptsVm.maxActiveMemes} Memes · {ideologyPreceptsVm.enshrinedRelicCount}/3 Relics
              </span>
              <span
                data-testid="wave66-pilgrimage-goodwill-pill"
                className="px-2 py-0.5 rounded-md text-xs font-bold bg-[#1A2923] text-[#9BE3B2] border border-[#71BD88]/45 rf-nums whitespace-nowrap shrink-0"
              >
                Goodwill {ideologyPreceptsVm.pilgrimageGoodwill}
              </span>
              <button
                type="button"
                data-testid="wave66-ideology-toggle"
                onClick={() => setIdeologyPreceptsOpen((v) => !v)}
                aria-expanded={ideologyPreceptsOpen}
                className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold flex items-center gap-1 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
              >
                {ideologyPreceptsOpen ? (
                  <>
                    <ChevronUp size={15} aria-hidden="true" /> Hide
                  </>
                ) : (
                  <>
                    <ChevronDown size={15} aria-hidden="true" /> Expand
                  </>
                )}
              </button>
            </div>
          </div>

          <p className={`${hintCls} break-words`}>{ideologyPreceptsVm.headline}</p>

          {ideologyPreceptsFeedback && (
            <div
              data-testid="wave66-ideology-feedback"
              className="rounded-xl bg-[#18272B] border border-[#65B5CE]/45 px-3 py-2 text-xs font-semibold text-[#D6F1F7] break-words"
            >
              {ideologyPreceptsFeedback}
            </div>
          )}

          {ideologyPreceptsVm.alerts.length > 0 && (
            <div
              data-testid="wave66-ideology-alerts"
              className="rounded-xl bg-[#2A2218] border border-[#E8AD55]/45 p-2.5 space-y-1 min-w-0"
            >
              {ideologyPreceptsVm.alerts.map((alert, idx) => (
                <div key={idx} className="flex items-start gap-1.5 text-[11px] font-semibold text-[#F8D18E] min-w-0">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5 text-[#E8AD55]" aria-hidden="true" />
                  <span className="min-w-0 break-words">{alert}</span>
                </div>
              ))}
            </div>
          )}

          {ideologyPreceptsOpen && (
            <div className="space-y-3 min-w-0">
              {/* 1. Active Memes (<= 3, Transhumanist/Flesh Purity Conflict) & Precept Impact Badges */}
              <div
                data-testid="wave66-memes-precepts-section"
                className={`${subCardCls} space-y-2 min-w-0`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
                  <span className="text-xs font-bold text-[#F5EFE5] break-words">
                    Active Memes ({ideologyPreceptsVm.activeMemeCount}/{ideologyPreceptsVm.maxActiveMemes}) &amp; Precept Impacts
                  </span>
                  <span
                    data-testid="wave66-meme-conflict-indicator"
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-bold break-words self-start sm:self-auto ${
                      ideologyPreceptsVm.hasTranshumanistActive || ideologyPreceptsVm.hasFleshPurityActive
                        ? 'bg-[#2E2219] border-[#F1A543]/55 text-[#F8C87A]'
                        : 'bg-[#182428] border-white/15 text-[#B3C7C8]'
                    }`}
                  >
                    {ideologyPreceptsVm.transhumanistFleshPurityConflictLabel}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0">
                  {ideologyPreceptsVm.activeMemes.map((meme) => (
                    <div
                      key={meme.id}
                      data-testid={`wave66-active-meme-${meme.id.replace(/_/g, '-')}`}
                      className="rounded-xl bg-[#182428] border border-[#E8AD55]/40 p-2 space-y-1 min-w-0"
                    >
                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <strong className="text-xs text-[#FFCA80] break-words min-w-0">{meme.label}</strong>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#E8AD55]/20 text-[#FFCA80] shrink-0">
                          Active
                        </span>
                      </div>
                      <p className="text-[11px] text-[#C2D1D1] leading-snug break-words">{meme.tagline}</p>
                      {meme.conflictNote && (
                        <p className="text-[10px] font-semibold text-[#F49766] break-words">
                          {meme.conflictNote}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 min-w-0">
                  {ideologyPreceptsVm.preceptBadges.map((precept) => (
                    <div
                      key={precept.id}
                      data-testid={`wave66-precept-badge-${precept.id.replace(/_/g, '-')}`}
                      className={`rounded-lg border px-2 py-1.5 flex flex-col gap-0.5 min-w-0 ${
                        precept.isHighlighted
                          ? 'bg-[#19282D] border-[#65B5CE]/45'
                          : 'bg-[#141D20] border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <span className="text-[11px] font-bold text-[#F1EDE2] break-words min-w-0">
                          {precept.label}
                        </span>
                        <span className="text-[10px] font-bold text-[#A1DCEB] shrink-0">
                          {precept.stanceLabel}
                        </span>
                      </div>
                      <span className="text-[10px] text-[#B3C7C8] break-words">{precept.impactBadge}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 2. Moral Guide & Settler Certainty + Perform Moral Conversion (3-day cooldown) */}
              <div
                data-testid="wave66-moral-guide-section"
                className={`${subCardCls} space-y-2 min-w-0`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
                  <div className="text-xs font-bold text-[#F5EFE5] break-words">
                    Moral Guide &amp; Certainty ·{' '}
                    <span className="text-[#FFCA80]">
                      {ideologyPreceptsVm.moralGuideName
                        ? `${ideologyPreceptsVm.moralGuideName} (Social ${ideologyPreceptsVm.moralGuideSocialSkill})`
                        : 'No Moral Guide Assigned'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold rf-nums shrink-0">
                    <span className="px-2 py-0.5 rounded bg-[#18262A] text-[#A1DCEB]">
                      {ideologyPreceptsVm.adherentCount} Adherents · {ideologyPreceptsVm.dissenterCount} Dissenters · Avg {ideologyPreceptsVm.avgCertaintyPct}%
                    </span>
                    <span
                      data-testid="wave66-conversion-cooldown-pill"
                      className={`px-2 py-0.5 rounded ${
                        ideologyPreceptsVm.conversionCooldownRemainingDays > 0
                          ? 'bg-[#332219] text-[#F5BE6B]'
                          : 'bg-[#172821] text-[#9BE3B2]'
                      }`}
                    >
                      {ideologyPreceptsVm.conversionCooldownRemainingDays > 0
                        ? `Cooldown ${ideologyPreceptsVm.conversionCooldownRemainingDays}d / ${ideologyPreceptsVm.conversionCooldownDays}d`
                        : `Conversion Ready (${ideologyPreceptsVm.conversionCooldownDays}d CD)`}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                  {ideologyPreceptsVm.colonists.map((col) => (
                    <div
                      key={col.id}
                      data-testid={`wave66-ideo-colonist-${col.id}`}
                      className={`rounded-xl border p-2 flex flex-col justify-between gap-2 min-w-0 ${
                        col.followsColonyCreed
                          ? 'bg-[#162226] border-white/10'
                          : 'bg-[#281E1A] border-[#F1A543]/45'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center justify-between gap-1.5 min-w-0">
                          <span className="text-xs font-bold text-[#F1EDE2] break-words min-w-0">
                            {col.name}
                            {col.isMoralGuide ? ' · Moral Guide' : ''}
                          </span>
                          <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums shrink-0">
                            {col.certaintyPct}% Certainty
                          </span>
                        </div>
                        <div className="text-[11px] text-[#B3C7C8] break-words">
                          Creed: {col.creedName}
                          {col.ritualMoodRemainingDays > 0
                            ? ` · Ritual Mood ${col.ritualMoodDelta >= 0 ? `+${col.ritualMoodDelta}` : col.ritualMoodDelta} (${col.ritualMoodRemainingDays}d)`
                            : ''}
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#11191C] border border-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(0, Math.min(100, col.certaintyPct))}%`,
                              backgroundColor: col.followsColonyCreed ? '#71BD88' : '#F1A543',
                            }}
                          />
                        </div>
                      </div>

                      {!col.followsColonyCreed && (
                        <button
                          type="button"
                          data-testid={`wave66-convert-colonist-btn-${col.id}`}
                          disabled={!col.canConvert}
                          title={col.convertDisabledReason ?? `Perform Moral Conversion on ${col.name}`}
                          onClick={() => {
                            const res = executeWave66MoralConversion(s, col.id);
                            notifyIdeologyPrecepts(res.summary, res.ok);
                          }}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold break-words transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                        >
                          Perform Moral Conversion ({col.name})
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {ideologyPreceptsVm.dissenterCount === 0 && (
                  <button
                    type="button"
                    data-testid="wave66-convert-colonist-btn"
                    disabled
                    title={ideologyPreceptsVm.conversionDisabledReason ?? 'All settlers follow the colony creed.'}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold break-words transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                  >
                    Perform Moral Conversion (No Dissenters · {ideologyPreceptsVm.conversionCooldownDays}d Cooldown)
                  </button>
                )}
              </div>

              {/* 3. All 5 Altar Rituals with Live Expected Quality % & Real Meal/Wood/Silver Shortfalls */}
              <div
                data-testid="wave66-altar-rituals-section"
                className={`${subCardCls} space-y-2 min-w-0`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
                  <span className="text-xs font-bold text-[#F5EFE5] break-words">
                    Altar Sanctuary ({ideologyPreceptsVm.hasAltar ? 'Altar Consecrated' : ideologyPreceptsVm.hasIdeogram ? 'Ideogram Active' : 'No Altar Yet'} · {ideologyPreceptsVm.roomTierLabel}) &amp; 5 Altar Rituals
                  </span>
                  <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums break-words">
                    Stores: {ideologyPreceptsVm.colonyMeals} Meal · {ideologyPreceptsVm.colonyWood} Wood · {ideologyPreceptsVm.colonySilver} Silver · +{ideologyPreceptsVm.enshrinedRitualBonusPct}% Relic Shrine
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                  {ideologyPreceptsVm.rituals.map((rit) => (
                    <div
                      key={rit.id}
                      data-testid={`wave66-ritual-card-${rit.id.replace(/_/g, '-')}`}
                      className="rounded-xl bg-[#162226] border border-white/10 p-2.5 flex flex-col justify-between gap-2 min-w-0"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 min-w-0">
                          <strong className="text-xs text-[#F5EFE5] break-words min-w-0">{rit.label}</strong>
                          <span
                            data-testid={`wave66-ritual-quality-${rit.id.replace(/_/g, '-')}`}
                            className="px-2 py-0.5 rounded bg-[#1E2E33] text-[11px] font-bold text-[#FFCA80] rf-nums self-start sm:self-auto shrink-0"
                          >
                            {rit.expectedQualityPct}% Quality · {rit.expectedOutcomeLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#B3C7C8] leading-snug break-words">{rit.description}</p>
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-semibold text-[#A1DCEB] rf-nums">
                          <span>
                            Cost: {rit.mealCost} Meal · {rit.woodCost} Wood · {rit.silverCost} Silver
                          </span>
                          <span>
                            {rit.onCooldown
                              ? `Cooldown ${rit.cooldownRemainingDays}d / ${rit.cooldownDays}d`
                              : `Ready (${rit.cooldownDays}d CD)`}
                          </span>
                        </div>
                        {rit.disabledReason && (
                          <div className="text-[10px] font-semibold text-[#F49766] break-words">
                            {rit.disabledReason}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        data-testid={`wave66-host-ritual-btn-${rit.id.replace(/_/g, '-')}`}
                        disabled={!rit.canHost}
                        title={rit.disabledReason ?? `Host ${rit.label}`}
                        onClick={() => {
                          if (rit.canHost) {
                            const res = executeWave66HostAltarRitual(s, rit.id, {
                              targetDissenterId: ideologyPreceptsVm.defaultConversionTargetId ?? undefined,
                            });
                            notifyIdeologyPrecepts(res.summary, res.ok);
                          }
                        }}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold break-words transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                      >
                        Host Altar Ritual ({rit.label})
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4. 3 Sacred Relic Hunt Chains (3/3 Clues, Paid Launch Relic Expedition & Enshrine Relic) */}
              <div
                data-testid="wave66-sacred-relics-section"
                className={`${subCardCls} space-y-2 min-w-0`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
                  <span className="text-xs font-bold text-[#F5EFE5] break-words">
                    3 Sacred Relic Hunt Chains &amp; Altar Reliquaries ({ideologyPreceptsVm.enshrinedRelicCount}/{ideologyPreceptsVm.reliquarySlots} Enshrined)
                  </span>
                  <span className="text-[11px] font-bold text-[#9BE3B2] rf-nums break-words">
                    Colony Expedition Power: {ideologyPreceptsVm.colonyExpeditionPower} · +10% Quality &amp; +8 Goodwill per Relic
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0">
                  {ideologyPreceptsVm.relics.map((rel) => (
                    <div
                      key={rel.id}
                      data-testid={`wave66-relic-card-${rel.id.replace(/_/g, '-')}`}
                      className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 min-w-0 ${
                        rel.status === 'enshrined'
                          ? 'bg-[#172821] border-[#71BD88]/55'
                          : rel.status === 'recovered' || rel.status === 'location_revealed'
                            ? 'bg-[#232219] border-[#E8AD55]/55'
                            : 'bg-[#162226] border-white/10'
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-start justify-between gap-1.5 min-w-0">
                          <strong className="text-xs text-[#FFCA80] leading-tight break-words min-w-0">
                            {rel.label}
                          </strong>
                          <span className="px-1.5 py-0.5 rounded bg-[#11191C] text-[10px] font-bold text-[#A1DCEB] shrink-0">
                            {rel.statusLabel}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-bold rf-nums">
                            <span className="text-[#C2D1D1]">Investigation</span>
                            <span className="text-[#FFCA80]">{rel.cluesProgressLabel}</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-[#11191C] border border-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#E8AD55]"
                              style={{
                                width: `${Math.round((rel.cluesFound / Math.max(1, rel.cluesRequired)) * 100)}%`,
                              }}
                            />
                          </div>
                        </div>

                        <p className="text-[11px] text-[#B3C7C8] leading-snug break-words">
                          Expedition: {rel.silverCost} Silver · {rel.mealsCost} Meals · Min Power {rel.recoveryMinPower}
                        </p>
                        <p className="text-[10px] font-semibold text-[#9BE3B2] break-words">
                          Shrine Bonus: +{rel.ritualQualityBonusPct}% Ritual Quality · +{rel.pilgrimageGoodwillBonus} Goodwill
                        </p>
                      </div>

                      <div className="flex flex-col gap-1.5 min-w-0">
                        <button
                          type="button"
                          data-testid={`wave66-relic-expedition-btn-${rel.id.replace(/_/g, '-')}`}
                          disabled={!rel.canLaunchExpedition}
                          title={rel.expeditionDisabledReason ?? `Launch Relic Expedition for ${rel.label}`}
                          onClick={() => {
                            if (rel.canLaunchExpedition) {
                              const res = executeWave66LaunchRelicExpedition(s, rel.id);
                              notifyIdeologyPrecepts(res.summary, res.ok);
                            }
                          }}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold break-words transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                        >
                          Launch Relic Expedition ({rel.silverCost}s · {rel.mealsCost} Meal)
                        </button>

                        <button
                          type="button"
                          data-testid={`wave66-enshrine-relic-btn-${rel.id.replace(/_/g, '-')}`}
                          disabled={!rel.canEnshrine}
                          title={rel.enshrineDisabledReason ?? `Enshrine ${rel.label} on the Altar`}
                          onClick={() => {
                            if (rel.canEnshrine) {
                              const res = executeWave66EnshrineRelic(s, rel.id);
                              notifyIdeologyPrecepts(res.summary, res.ok);
                            }
                          }}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold text-[#F5EFE5] break-words transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                        >
                          Enshrine Relic
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* WAVE 63 DECK: SOIL FERTILITY, CROP BLIGHT & ANIMAL TRAINING       */}
      {/* ================================================================= */}
      {showAgriAnimals && (
        <section className={cardCls} data-testid="wave63-agri-animals-panel">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
            <h3 className={`${headingCls} min-w-0 break-words`}>
              <TreePine size={18} className="shrink-0 text-[#71BD88]" aria-hidden="true" />
              <span className="min-w-0 break-words">
                Soil Fertility, Crop Blight &amp; Animal Training
              </span>
            </h3>
            <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto shrink-0">
              <span
                data-testid="wave63-agri-summary-badge"
                className={`${pillCls} whitespace-nowrap shrink-0`}
              >
                {agriAnimalsVm.plots.length} Plots · {agriAnimalsVm.animalCount}/{agriAnimalsVm.maxAnimals} Animals ·{' '}
                {agriAnimalsVm.availableRawFood} Raw Food
              </span>
              {agriAnimalsVm.blightedPlotCount > 0 && (
                <span
                  data-testid="wave63-blight-urgent-pill"
                  className="px-2 py-0.5 rounded-md text-xs font-extrabold bg-rose-950/90 text-rose-200 border border-rose-400/60 whitespace-nowrap shrink-0"
                >
                  Blight Alert ({agriAnimalsVm.blightedPlotCount})
                </span>
              )}
              <button
                type="button"
                data-testid="wave63-agri-toggle"
                aria-expanded={agriAnimalsOpen}
                aria-label={
                  agriAnimalsOpen
                    ? 'Collapse Soil Fertility, Crop Blight and Animal Training panel'
                    : 'Expand Soil Fertility, Crop Blight and Animal Training panel'
                }
                onClick={() => setAgriAnimalsOpen((v) => !v)}
                className="min-h-[44px] min-w-[44px] px-2 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center shrink-0 disabled:opacity-50 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
              >
                {agriAnimalsOpen ? (
                  <ChevronUp size={16} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {agriAnimalsFeedback && (
            <div
              role="status"
              data-testid="wave63-agri-animals-feedback"
              className="rounded-xl bg-[#18282C] border border-[#65B5CE]/45 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0"
            >
              <span className="min-w-0 break-words">{agriAnimalsFeedback}</span>
              <button
                type="button"
                onClick={() => setAgriAnimalsFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0 disabled:opacity-50 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
              >
                Dismiss
              </button>
            </div>
          )}

          {agriAnimalsOpen && (
            <div className="space-y-3 min-w-0">
              {/* 1. Soil Fertility & Hydroponics Crop Plots */}
              <div className={subCardCls} data-testid="wave63-soil-crops-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
                  <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5 min-w-0">
                    <TreePine size={14} className="text-[#71BD88] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">Soil Fertility &amp; Hydroponics Crop Plots</span>
                  </h4>
                  <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto">
                    Outdoor {agriAnimalsVm.effectiveOutdoorTempC} C · {agriAnimalsVm.effectiveOutdoorLightPct}% Sun
                  </span>
                </div>

                {/* 4-tier Soil Fertility Legend */}
                <div
                  data-testid="wave63-soil-fertility-legend"
                  className="flex flex-wrap gap-1.5 pt-0.5"
                >
                  {agriAnimalsVm.soilTiersLegend.map((tier) => (
                    <span
                      key={tier.id}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        tier.id === 'hydroponics_basin'
                          ? 'bg-cyan-950/75 text-cyan-200 border-cyan-400/45'
                          : tier.id === 'rich_soil'
                            ? 'bg-emerald-950/75 text-emerald-200 border-emerald-400/45'
                            : tier.id === 'normal_soil'
                              ? 'bg-slate-800/80 text-slate-200 border-slate-500/40'
                              : 'bg-amber-950/75 text-amber-200 border-amber-400/45'
                      }`}
                    >
                      {tier.badge}
                    </span>
                  ))}
                </div>

                {agriAnimalsVm.activeHazardLabels.length > 0 && (
                  <div
                    data-testid="wave63-crops-hazard-notice"
                    className="rounded-lg bg-rose-950/65 border border-rose-400/55 px-2.5 py-2 text-[11px] text-rose-100 font-semibold flex items-start gap-2 min-w-0"
                  >
                    <AlertTriangle size={14} className="text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="min-w-0 break-words">
                      Active Climate Hazards: {agriAnimalsVm.activeHazardLabels.join(', ')}. Indoor powered Hydroponics Basins with Sun Lamps stay weather-immune at 280% fertility.
                    </span>
                  </div>
                )}

                {agriAnimalsVm.plots.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                    {agriAnimalsVm.plots.map((plot) => (
                      <article
                        key={plot.id}
                        data-testid={`wave63-plot-${plot.id}`}
                        className={`rounded-lg p-2.5 space-y-2 border min-w-0 ${
                          plot.isBlighted
                            ? 'bg-rose-950/45 border-rose-400/65'
                            : 'bg-[#162125] border-white/10'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 min-w-0">
                          <strong className="text-xs text-[#F5EFE5] min-w-0 break-words">
                            {plot.name} · {plot.cropLabel}
                          </strong>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold self-start sm:self-auto shrink-0 ${
                              plot.soilType === 'hydroponics_basin'
                                ? 'bg-cyan-950/85 text-cyan-200 border border-cyan-400/45'
                                : plot.soilType === 'rich_soil'
                                  ? 'bg-emerald-950/85 text-emerald-200 border border-emerald-400/45'
                                  : plot.soilType === 'stony_soil'
                                    ? 'bg-amber-950/85 text-amber-200 border border-amber-400/45'
                                    : 'bg-slate-800 text-slate-200 border border-slate-500/40'
                            }`}
                          >
                            {plot.soilBadgeLabel}
                          </span>
                        </div>

                        <div className="text-[11px] text-[#B3C7C8] space-y-0.5 rf-nums break-words">
                          <p className="break-words">
                            Growth <strong className="text-[#F1EDE2]">{plot.growthPct}%</strong> · Intact{' '}
                            <strong className="text-[#9BDFAC]">{plot.intactPct}%</strong> · {plot.totalTiles} Tiles · Eff. Fertility{' '}
                            <strong className="text-[#A1DCEB]">{plot.effectiveFertilityPct}%</strong>
                          </p>
                          {plot.indoorWeatherImmune && (
                            <p className="text-cyan-200 font-semibold break-words">
                              Indoor Powered Sun Lamp Active (Weather-Immune)
                            </p>
                          )}
                          {plot.climateThreatLabel && (
                            <p className="text-amber-200 font-semibold break-words">
                              {plot.climateThreatLabel}
                            </p>
                          )}
                        </div>

                        <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              plot.isBlighted ? 'bg-rose-400' : 'bg-[#71BD88]'
                            }`}
                            style={{ width: `${plot.growthPct}%` }}
                          />
                        </div>

                        {plot.isBlighted && (
                          <div className="space-y-1.5 pt-0.5">
                            <p className="text-[11px] font-bold text-rose-200 break-words">
                              {plot.blightSpreadWarning}
                            </p>
                            <button
                              type="button"
                              data-testid={`wave63-quarantine-blight-${plot.id}`}
                              disabled={!plot.canQuarantine}
                              onClick={() => {
                                const res = executeWave63QuarantineBlight(s, plot.id);
                                notifyAgriAnimals(res.summary, res.ok);
                              }}
                              className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 border border-rose-300/60 text-xs font-extrabold text-white transition disabled:opacity-50 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                            >
                              Quarantine Blight ({plot.blightedPct}% Infected · Zero Free Harvest)
                            </button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className={hintCls}>
                    No cultivated crop plots registered yet. Plant Rice, Potato, Corn, Healroot, or Devilstrand across Stony Soil 70%, Normal Soil 100%, Rich Soil 140%, or Hydroponics Basin 280%.
                  </p>
                )}
              </div>

              {/* 2. Bonded Pet Grief Alert Banner (when any colonist mourns a lost companion) */}
              {agriAnimalsVm.griefs.length > 0 && (
                <div
                  data-testid="wave63-bonded-grief-section"
                  className="rounded-xl bg-rose-950/55 border border-rose-400/55 p-2.5 space-y-1.5 min-w-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 min-w-0">
                    <h4 className="text-xs font-extrabold text-rose-100 flex items-center gap-1.5 min-w-0">
                      <AlertTriangle size={14} className="text-rose-300 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 break-words">Bonded Companion Grief</span>
                    </h4>
                    <span className="text-[11px] font-bold text-rose-200 rf-nums shrink-0">
                      {agriAnimalsVm.griefs.length} Mourning Settler{agriAnimalsVm.griefs.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {agriAnimalsVm.griefs.map((g, idx) => (
                      <div
                        key={`${g.colonistId}-${idx}`}
                        data-testid={`wave63-grief-${g.colonistId}`}
                        className="rounded-lg bg-[#1A1216] border border-rose-400/35 px-2.5 py-1.5 text-[11px] text-rose-100 flex flex-col sm:flex-row sm:items-center justify-between gap-1 min-w-0"
                      >
                        <span className="min-w-0 break-words">
                          <strong>{g.colonistName}</strong> mourns {g.animalName} ({g.speciesLabel})
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-rose-900/80 text-rose-100 font-bold text-[10px] rf-nums self-start sm:self-auto shrink-0">
                          {g.badgeLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Tamed Frontier Animals Roster & 4-Tier Training */}
              <div className={subCardCls} data-testid="wave63-animals-roster-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
                  <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5 min-w-0">
                    <PawPrint size={14} className="text-[#E8AD55] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">Tamed Frontier Animals &amp; 4-Tier Training</span>
                  </h4>
                  <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto">
                    {agriAnimalsVm.animalCount}/{agriAnimalsVm.maxAnimals} Herd · {agriAnimalsVm.bondedCount} Bonded · Handler{' '}
                    {agriAnimalsVm.bestHandlerName} (Skill {agriAnimalsVm.bestHandlerSkill})
                  </span>
                </div>

                {agriAnimalsVm.animals.length > 0 ? (
                  <div className="grid grid-cols-1 gap-2.5 min-w-0">
                    {agriAnimalsVm.animals.map((an) => (
                      <article
                        key={an.id}
                        data-testid={`wave63-animal-${an.id}`}
                        className="rounded-lg bg-[#162125] border border-white/10 p-2.5 space-y-2 min-w-0"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
                          <div className="min-w-0">
                            <strong className="text-xs sm:text-sm text-[#F5EFE5] break-words">
                              {an.name} ({an.speciesLabel})
                            </strong>
                            <p className="text-[11px] text-[#B3C7C8] rf-nums break-words">
                              Pack {an.packCarryKg} kg
                              {an.caravanSpeedBonusPct > 0 ? ` · +${an.caravanSpeedBonusPct}% Speed` : ''} · Combat{' '}
                              {an.combatPower}
                              {an.yieldLabel ? ` · ${an.yieldLabel}` : ''}
                              {an.onCaravan ? ' · Away on Caravan' : ''}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto shrink-0">
                            <span
                              data-testid={`wave63-bond-tag-${an.id}`}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                an.bonded
                                  ? 'bg-emerald-950/85 text-emerald-200 border border-emerald-400/50'
                                  : 'bg-slate-800 text-slate-200 border border-slate-600/40'
                              }`}
                            >
                              {an.bondBadgeLabel}
                            </span>
                          </div>
                        </div>

                        {/* Wildness Decay Indicator */}
                        <div
                          data-testid={`wave63-decay-${an.id}`}
                          className="space-y-1 min-w-0"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] rf-nums">
                            <span className="text-[#B3C7C8]">
                              Wildness {an.wildnessPct}% (+{an.dailyDecayPoints} decay/day)
                            </span>
                            <span
                              className={`font-bold ${
                                an.decayUrgent ? 'text-amber-300' : 'text-[#A1DCEB]'
                              }`}
                            >
                              Training Decay {an.decayProgressPct}/100
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                an.decayUrgent ? 'bg-amber-400' : 'bg-[#65B5CE]'
                              }`}
                              style={{ width: `${an.decayProgressPct}%` }}
                            />
                          </div>
                        </div>

                        {/* 4-Tier Training Badges & 1-Tap Paid Train Buttons */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 min-w-0">
                          {an.trainingBadges.map((tb) => (
                            <div
                              key={`${an.id}-${tb.skill}`}
                              className="rounded-lg bg-[#11191C] border border-white/10 p-2 flex flex-col justify-between gap-1.5 min-w-0"
                            >
                              <div className="flex items-center justify-between gap-1.5 min-w-0">
                                <span className="text-xs font-bold text-[#F5EFE5] min-w-0 break-words">
                                  {tb.label}
                                </span>
                                <span
                                  data-testid={`wave63-skill-badge-${an.id}-${tb.skill}`}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold rf-nums shrink-0 ${
                                    tb.mastered
                                      ? 'bg-[#71BD88]/25 text-[#9BDFAC]'
                                      : tb.prerequisiteLocked
                                        ? 'bg-slate-800 text-slate-400'
                                        : 'bg-[#E8AD55]/20 text-[#FFCA80]'
                                  }`}
                                >
                                  {tb.mastered
                                    ? `Mastered (${tb.level}/${tb.stepsRequired})`
                                    : `${tb.level}/${tb.stepsRequired}`}
                                </span>
                              </div>
                              <button
                                type="button"
                                data-testid={`wave63-train-${an.id}-${tb.skill}`}
                                disabled={!tb.canTrain}
                                title={
                                  tb.disabledReason ??
                                  `Train ${an.name} in ${tb.label} (${tb.foodCost} Raw Food)`
                                }
                                onClick={() => {
                                  const res = executeWave63TrainAnimal(s, an.id, tb.skill);
                                  notifyAgriAnimals(res.summary, res.ok);
                                }}
                                className="w-full min-h-[44px] px-2.5 py-1.5 rounded-xl rim-btn-brass text-[11px] font-bold leading-tight text-center transition disabled:opacity-50 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                              >
                                {tb.canTrain
                                  ? `Train ${tb.label} (${tb.foodCost} Raw Food)`
                                  : tb.disabledReason ?? 'Unavailable'}
                              </button>
                            </div>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className={hintCls}>
                    No frontier animals tamed yet. Spend Raw Food below to tame a Husky, Muffalo, Horse, Warg, or Thrumbo and unlock 4-tier Obedience, Release Attack, Rescue, and Haul training.
                  </p>
                )}
              </div>

              {/* 4. Paid Frontier Wildlife Taming Strip */}
              <div className={subCardCls} data-testid="wave63-tame-wildlife-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
                  <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5 min-w-0">
                    <HeartHandshake size={14} className="text-[#71BD88] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">Tame Frontier Species (Paid Raw Food)</span>
                  </h4>
                  <span className="text-[11px] font-bold text-[#9BDFAC] rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto">
                    Pantry: {agriAnimalsVm.availableRawFood} Raw Food
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                  {agriAnimalsVm.tameOptions.map((opt) => (
                    <div
                      key={opt.speciesId}
                      className="rounded-lg bg-[#162125] border border-white/10 p-2 space-y-1.5 flex flex-col justify-between min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 min-w-0">
                        <strong className="text-xs text-[#F5EFE5] break-words">{opt.label}</strong>
                        <span className="text-[10px] font-bold text-[#A1DCEB] rf-nums self-start sm:self-auto shrink-0">
                          Pack {opt.packCarryKg} kg · Combat {opt.combatPower} · Wild {opt.wildnessPct}%
                        </span>
                      </div>
                      <button
                        type="button"
                        data-testid={`wave63-tame-${opt.speciesId}`}
                        disabled={!opt.canTame}
                        title={
                          opt.disabledReason ??
                          `Tame wild ${opt.label} (${opt.tameFoodCost} Raw Food, Handling ${opt.minHandlingSkill}+)`
                        }
                        onClick={() => {
                          const res = executeWave63TameAnimal(s, opt.speciesId);
                          notifyAgriAnimals(res.summary, res.ok);
                        }}
                        className="w-full min-h-[44px] px-3 py-1.5 rounded-xl rim-btn-steel text-xs font-bold leading-tight text-center transition disabled:opacity-50 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                      >
                        {opt.canTame
                          ? `Tame ${opt.label} (${opt.tameFoodCost} Raw Food)`
                          : opt.disabledReason ?? 'Unavailable'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* WAVE 43 PANEL: DYNASTY MARRIAGES, SCHOOLING & INNOVATION LAB      */}
      {/* ================================================================= */}
      {showDynastyInnov && (
        <section className={cardCls} data-testid="wave43-dynasty-innov-panel">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className={`${headingCls} min-w-0 break-words`}>
              <Sparkles size={18} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">
                Dynasty Households, Schooling &amp; Experimental Innovation Lab
              </span>
            </h3>
            <div className="flex items-center gap-1.5 self-start sm:self-auto shrink-0">
              <span
                data-testid="wave43-dynasty-summary-badge"
                className={`${pillCls} whitespace-nowrap shrink-0`}
              >
                {dynastyInnovVm.marriedCoupleCount} Couples · {dynastyInnovVm.childCount} Youth ·{' '}
                {dynastyInnovVm.activeInnovationCount} Active R&amp;D
              </span>
              <button
                type="button"
                aria-expanded={dynastyInnovOpen}
                aria-label={
                  dynastyInnovOpen
                    ? 'Collapse Dynasty and Innovation Lab panel'
                    : 'Expand Dynasty and Innovation Lab panel'
                }
                onClick={() => setDynastyInnovOpen((v) => !v)}
                className="min-h-[44px] min-w-[44px] px-2 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center shrink-0 disabled:opacity-50 disabled:text-slate-400"
              >
                {dynastyInnovOpen ? (
                  <ChevronUp size={16} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {dynastyInnovFeedback && (
            <div
              role="status"
              data-testid="wave43-dynasty-innov-feedback"
              className="rounded-xl bg-[#18282C] border border-[#65B5CE]/45 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{dynastyInnovFeedback}</span>
              <button
                type="button"
                onClick={() => setDynastyInnovFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0 disabled:opacity-50 disabled:text-slate-400"
              >
                Dismiss
              </button>
            </div>
          )}

          {dynastyInnovOpen && (
            <div className="space-y-3">
              {/* 1. Married Couples & Household Status */}
              <div className={subCardCls} data-testid="wave43-marriages-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5 min-w-0">
                    <HeartHandshake size={14} className="text-[#E8AD55] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">Married Couples &amp; Households</span>
                  </h4>
                  <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto">
                    {dynastyInnovVm.marriedCoupleCount} Active Households
                  </span>
                </div>

                {dynastyInnovVm.marriages.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {dynastyInnovVm.marriages.map((couple) => (
                      <article
                        key={couple.id}
                        data-testid={`wave43-marriage-${couple.id}`}
                        className="rounded-lg bg-[#162125] border border-white/10 p-2.5 space-y-1.5"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <strong className="text-xs text-[#F5EFE5] min-w-0 break-words">
                            {couple.spouseAName} &amp; {couple.spouseBName}
                          </strong>
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#71BD88]/20 text-[#9BDFAC] whitespace-nowrap shrink-0 self-start sm:self-auto">
                            {couple.householdStatus}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#B3C7C8] rf-nums">
                          {couple.houseName} · Wed Day {couple.marriedDay} · Harmony {couple.harmonyPct}% ·{' '}
                          {couple.childCount} Children
                        </p>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className={hintCls}>
                    No married households recorded yet. Strong bonds and shared hearths will form lasting frontier families.
                  </p>
                )}
              </div>

              {/* 2. Children & Apprentices Schooling */}
              <div className={subCardCls} data-testid="wave43-children-schooling-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5 min-w-0">
                    <BookOpen size={14} className="text-[#65B5CE] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">Children &amp; Apprentices Schooling</span>
                  </h4>
                  <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto">
                    {dynastyInnovVm.childCount} Youth · Avg Schooling {dynastyInnovVm.avgSchoolingPct}%
                  </span>
                </div>

                {dynastyInnovVm.children.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {dynastyInnovVm.children.map((child) => (
                      <article
                        key={child.id}
                        data-testid={`wave43-child-${child.id}`}
                        className="rounded-lg bg-[#162125] border border-white/10 p-2.5 space-y-1.5"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <strong className="text-xs text-[#F5EFE5] min-w-0 break-words">
                            {child.name} (Age {child.ageYears})
                          </strong>
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#65B5CE]/20 text-[#A1DCEB] whitespace-nowrap shrink-0 self-start sm:self-auto">
                            {child.stageLabel}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#B3C7C8] rf-nums">
                          <span>Schooling Progress</span>
                          <span className="font-bold text-[#FFCA80]">{child.schoolingPct}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#65B5CE]"
                            style={{ width: `${child.schoolingPct}%` }}
                          />
                        </div>
                        {child.mentorName && (
                          <p className="text-[11px] text-[#B3C7C8]">Mentor: {child.mentorName}</p>
                        )}
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {child.inheritedTraits.map((trait) => (
                            <span
                              key={`${child.id}-${trait}`}
                              className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#E8AD55]/15 text-[#FFCA80]"
                            >
                              {trait}
                            </span>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className={hintCls}>
                    No children or apprentices enrolled yet. Youth progress from Infant to Child, Apprentice, and Young Adult with inherited traits.
                  </p>
                )}
              </div>

              {/* 3. Colony Experimental Innovation Lab */}
              <div className={subCardCls} data-testid="wave43-innovation-lab-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5 min-w-0">
                    <Brain size={14} className="text-[#E8AD55] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">Colony Experimental Innovation Lab</span>
                  </h4>
                  <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto">
                    {dynastyInnovVm.activeInnovationCount} In R&amp;D · {dynastyInnovVm.proposedInnovationCount}{' '}
                    Proposed · {dynastyInnovVm.completedInnovationCount} Complete
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {dynastyInnovVm.innovations.map((inv) => (
                    <article
                      key={inv.id}
                      data-testid={`wave43-innovation-${inv.id}`}
                      className="rounded-lg bg-[#162125] border border-white/10 p-2.5 space-y-2 flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <strong className="text-xs text-[#F5EFE5] min-w-0 break-words">{inv.title}</strong>
                          <span
                            className={
                              'px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap shrink-0 self-start sm:self-auto ' +
                              (inv.status === 'completed'
                                ? 'bg-[#71BD88]/25 text-[#9BDFAC]'
                                : inv.status === 'active'
                                  ? 'bg-[#65B5CE]/25 text-[#A1DCEB]'
                                  : 'bg-[#E8AD55]/20 text-[#FFCA80]')
                            }
                          >
                            {inv.domainLabel} · {inv.statusLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#9BDFAC] font-semibold">{inv.expectedModifier}</p>
                        <p className="text-[11px] text-[#B3C7C8] rf-nums">
                          Cost: {inv.steelCost} Steel, {inv.silverCost} Silver, {inv.componentCost} Components
                        </p>
                        <div className="flex items-center justify-between text-[11px] text-[#B3C7C8] rf-nums">
                          <span>R&amp;D Progress ({inv.proposerName})</span>
                          <span className="font-bold text-[#A1DCEB]">{inv.progressPct}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#E8AD55]"
                            style={{ width: `${inv.progressPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="pt-1">
                        <button
                          type="button"
                          disabled={!inv.canFund}
                          data-testid={`wave43-fund-${inv.id}`}
                          onClick={() => {
                            const res = fundWave43ColonyInnovationAction(s, inv.id);
                            notifyDynastyInnov(res.message, res.ok);
                          }}
                          className="w-full min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold leading-tight disabled:opacity-50 disabled:text-slate-400"
                        >
                          {inv.status === 'completed'
                            ? 'Breakthrough Complete'
                            : inv.status === 'active'
                              ? `In R&D (${inv.progressPct}%)`
                              : inv.canFund
                                ? `Fund Lab (${inv.steelCost} Steel · ${inv.silverCost} Silver · ${inv.componentCost} Comp)`
                                : inv.fundBlockedReason ?? 'Insufficient Reserves'}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* WAVE 39 CARD: NORLAND NOBLE COURT & BIOTECH HELPER MECH BAY       */}
      {/* ================================================================= */}
      {showCourtMechs && (
        <section className={cardCls} data-testid="norland-court-mechs-card">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className={`${headingCls} min-w-0 break-words`}>
              <Crown size={18} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">
                Norland Noble Court &amp; Biotech Helper Mech Bay
              </span>
            </h3>
            <div className="flex items-center gap-1.5 self-start sm:self-auto shrink-0">
              <span
                data-testid="wave39-court-summary-badge"
                className={`${pillCls} whitespace-nowrap shrink-0`}
              >
                {courtMechsVm.court.activeMandateCount} Mandates · {courtMechsVm.mechBay.totalCommittedMechs}/
                {courtMechsVm.mechBay.maxMechCap} Mechs
              </span>
              <button
                type="button"
                aria-expanded={courtMechsOpen}
                aria-label={
                  courtMechsOpen
                    ? 'Collapse Noble Court and Mech Bay card'
                    : 'Expand Noble Court and Mech Bay card'
                }
                onClick={() => setCourtMechsOpen((v) => !v)}
                className="min-h-[44px] min-w-[44px] px-2 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center shrink-0 disabled:opacity-50 disabled:text-slate-400"
              >
                {courtMechsOpen ? (
                  <ChevronUp size={16} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {courtMechsFeedback && (
            <div
              role="status"
              data-testid="wave39-court-mechs-feedback"
              className="rounded-xl bg-[#18282C] border border-[#65B5CE]/45 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{courtMechsFeedback}</span>
              <button
                type="button"
                onClick={() => setCourtMechsFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0 disabled:opacity-50 disabled:text-slate-400"
              >
                Dismiss
              </button>
            </div>
          )}

          {courtMechsOpen && (
            <div className="space-y-3">
              {/* 1. 3-Day Steward Mandates */}
              <div className={subCardCls} data-testid="wave39-steward-mandates-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5 min-w-0">
                    <Clock size={14} className="text-[#E8AD55] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">
                      3-Day Steward Mandates (+{courtMechsVm.court.stewardEfficiencyBonusPct}% Output)
                    </span>
                  </h4>
                  <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto">
                    {courtMechsVm.court.activeMandateCount} Active · {courtMechsVm.court.expiredMandateCount} Expired
                  </span>
                </div>

                {courtMechsVm.court.mandates.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {courtMechsVm.court.mandates.map((m) => (
                      <article
                        key={m.stewardId}
                        data-testid={`steward-mandate-${m.stewardId}`}
                        className="rounded-lg bg-[#162125] border border-white/10 p-2.5 space-y-2"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <strong className="text-xs text-[#F5EFE5] min-w-0 break-words">
                            {m.stewardName}
                          </strong>
                          <span
                            className={
                              'px-2 py-0.5 rounded text-[10px] font-bold rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto ' +
                              (m.expired
                                ? 'bg-[#D65A50]/25 text-[#F59B94]'
                                : m.daysRemaining === 0
                                  ? 'bg-[#E8AD55]/20 text-[#FFCA80]'
                                  : 'bg-[#71BD88]/20 text-[#9BDFAC]')
                            }
                          >
                            {m.statusLabel} · {m.countdownLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#B3C7C8] rf-nums">
                          Overseeing <strong className="text-[#F1EDE2]">{m.assignedBuildingCount}/{m.maxBuildings}</strong>{' '}
                          buildings · Bonus{' '}
                          <strong className={m.efficiencyBonusPct > 0 ? 'text-[#9BDFAC]' : 'text-[#F59B94]'}>
                            +{m.efficiencyBonusPct}%
                          </strong>{' '}
                          · Expires Day {m.expiresDay}
                        </p>
                        <button
                          type="button"
                          data-testid={`renew-mandate-btn-${m.stewardId}`}
                          disabled={!m.canRenew}
                          onClick={() => {
                            const res = renewStewardMandateAction(s, m.stewardId);
                            notifyCourtMechs(res.message, res.ok);
                          }}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold text-center transition disabled:opacity-50 disabled:text-slate-400"
                        >
                          Renew Mandate (3d)
                        </button>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p className={hintCls}>
                      No 3-day steward mandates issued yet. Assign a steward to boost up to 10 buildings by +18%.
                    </p>
                    <button
                      type="button"
                      data-testid="issue-first-mandate-btn"
                      disabled={!courtMechsVm.court.canIssueFirstMandate}
                      onClick={() => {
                        const res = renewStewardMandateAction(s);
                        notifyCourtMechs(res.message, res.ok);
                      }}
                      className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold whitespace-nowrap shrink-0 transition disabled:opacity-50 disabled:text-slate-400"
                    >
                      Issue 3-Day Mandate
                    </button>
                  </div>
                )}
              </div>

              {/* 2. Noble Court & Schemer Intrigue */}
              <div className={subCardCls} data-testid="wave39-schemer-intrigue-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5 min-w-0">
                    <Eye size={14} className="text-[#F49766] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">Noble Court &amp; Schemer Intrigue</span>
                  </h4>
                  <span
                    data-testid="wave39-schemer-counter"
                    className={
                      'px-2 py-0.5 rounded text-[11px] font-bold rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto ' +
                      (courtMechsVm.court.activeSchemerCount > 0 || courtMechsVm.court.loyaltyWarningCount > 0
                        ? 'bg-[#D65A50]/25 text-[#F59B94]'
                        : 'bg-[#71BD88]/20 text-[#9BDFAC]')
                    }
                  >
                    {courtMechsVm.court.activeSchemerCount} Schemers · Silver {courtMechsVm.silverStock}s
                  </span>
                </div>

                {courtMechsVm.court.nobles.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {courtMechsVm.court.nobles.map((n) => (
                      <article
                        key={n.nobleId}
                        data-testid={`court-noble-${n.nobleId}`}
                        className={
                          'rounded-lg bg-[#162125] border p-2.5 space-y-2 ' +
                          (n.loyaltyWarning ? 'border-[#E06A60]/45' : 'border-white/10')
                        }
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <strong className="text-xs text-[#F5EFE5] min-w-0 break-words">{n.name}</strong>
                          <span
                            data-testid={`noble-status-${n.nobleId}`}
                            className={
                              'px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap shrink-0 self-start sm:self-auto ' +
                              (n.isSchemer || n.coupPlotProgress > 0
                                ? 'bg-[#D65A50]/25 text-[#F59B94]'
                                : n.loyaltyWarning
                                  ? 'bg-[#E8AD55]/20 text-[#FFCA80]'
                                  : n.exposed
                                    ? 'bg-[#65B5CE]/20 text-[#A1DCEB]'
                                    : 'bg-[#71BD88]/20 text-[#9BDFAC]')
                            }
                          >
                            {n.statusLabel}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5 text-[11px] rf-nums text-[#DAE4E5]">
                          <span>
                            Loyalty{' '}
                            <strong className={n.loyalty < SCHEMER_MAX_LOYALTY ? 'text-[#F59B94]' : 'text-[#9BDFAC]'}>
                              {n.loyalty}%
                            </strong>
                          </span>
                          <span>· Ambition {n.ambition}%</span>
                          <span>· Purse {n.personalSilver}s</span>
                        </div>

                        {n.loyaltyWarning && (
                          <div
                            data-testid={`schemer-warning-${n.nobleId}`}
                            className="rounded-lg bg-[#3A1C1F]/70 border border-[#E06A60]/40 px-2.5 py-1.5 text-[11px] text-[#FFD3CE] space-y-1"
                          >
                            <div className="flex items-center gap-1.5 font-bold">
                              <AlertTriangle size={13} className="text-[#F49766] shrink-0" aria-hidden="true" />
                              <span>
                                {n.coupPlotProgress > 0
                                  ? `Coup Plot ${n.coupPlotProgress}%${n.bribeTargetLabel ? ` · Bribing ${n.bribeTargetLabel}` : ''}`
                                  : 'Schemer Loyalty Warning — risk of bribery & coup'}
                              </span>
                            </div>
                          </div>
                        )}

                        {n.longingWarning && (
                          <p className="text-[11px] text-[#FFCA80]">
                            Companion longing: {n.companionLongingDays}d solitary (loyalty stress risk).
                          </p>
                        )}

                        <button
                          type="button"
                          data-testid={`counter-plot-btn-${n.nobleId}`}
                          disabled={!n.canCounterPlot}
                          title={n.counterPlotBlockedReason ?? 'Neutralize schemer intrigue for 40 Silver'}
                          onClick={() => {
                            const res = executeCourtCounterPlotAction(s, n.nobleId);
                            notifyCourtMechs(res.message, res.ok);
                          }}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold text-center transition disabled:opacity-50 disabled:text-slate-400"
                        >
                          Counter-Plot ({n.counterPlotSilverCost} Silver)
                        </button>
                        {n.counterPlotBlockedReason && n.loyaltyWarning && (
                          <p className="text-[11px] text-[#F49766]">{n.counterPlotBlockedReason}</p>
                        )}
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className={hintCls}>
                    Court is calm with no active noble intrigue recorded. Watch loyalty below 35% and high ambition for emerging schemers.
                  </p>
                )}
              </div>

              {/* 3. Physical Knowledge Books & Sole-Master Mortal-Loss Risk */}
              <div className={subCardCls} data-testid="wave39-knowledge-books-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5 min-w-0">
                    <BookOpen size={14} className="text-[#A1DCEB] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">Physical Knowledge Books &amp; Mortal Loss Risk</span>
                  </h4>
                  <span
                    data-testid="wave39-books-risk-badge"
                    className={
                      'px-2 py-0.5 rounded text-[11px] font-bold rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto ' +
                      (courtMechsVm.court.mortalLossRiskCount > 0 || courtMechsVm.court.lostDoctrineCount > 0
                        ? 'bg-[#D65A50]/25 text-[#F59B94]'
                        : 'bg-[#71BD88]/20 text-[#9BDFAC]')
                    }
                  >
                    {courtMechsVm.court.books.length} Volumes · {courtMechsVm.court.mortalLossRiskCount} At Mortal Risk
                  </span>
                </div>

                {courtMechsVm.court.books.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {courtMechsVm.court.books.map((book) => (
                      <article
                        key={book.id}
                        data-testid={`knowledge-book-${book.id}`}
                        className={
                          'rounded-lg bg-[#162125] border p-2.5 space-y-2 ' +
                          (book.mortalLossWarning || book.isLost ? 'border-[#E06A60]/45' : 'border-white/10')
                        }
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <strong className="text-xs text-[#F5EFE5] min-w-0 break-words">{book.title}</strong>
                          <span
                            className={
                              'px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap shrink-0 self-start sm:self-auto ' +
                              (book.mortalLossWarning || book.isLost
                                ? 'bg-[#D65A50]/25 text-[#F59B94]'
                                : book.copies <= 1
                                  ? 'bg-[#E8AD55]/20 text-[#FFCA80]'
                                  : 'bg-[#71BD88]/20 text-[#9BDFAC]')
                            }
                          >
                            {book.riskLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#B3C7C8] rf-nums">
                          {book.doctrineLabel} · {book.sourceLabel} · Copies{' '}
                          <strong className="text-[#F1EDE2]">{book.copies}</strong> · Living Masters{' '}
                          <strong className="text-[#F1EDE2]">{book.livingMastersCount}</strong>
                        </p>
                        {book.warningMessage && (
                          <div
                            data-testid={`mortal-loss-warning-${book.id}`}
                            className="rounded-lg bg-[#3A1C1F]/70 border border-[#E06A60]/40 px-2.5 py-1.5 text-[11px] text-[#FFD3CE] flex items-start gap-1.5"
                          >
                            <AlertTriangle size={13} className="text-[#F49766] shrink-0 mt-0.5" aria-hidden="true" />
                            <span className="min-w-0 break-words">{book.warningMessage}</span>
                          </div>
                        )}
                        <button
                          type="button"
                          data-testid={`transcribe-book-btn-${book.id}`}
                          disabled={!book.canTranscribe}
                          title={book.transcribeBlockedReason ?? 'Transcribe a physical backup volume'}
                          onClick={() => {
                            const res = transcribeCourtBookAction(s, book.id);
                            notifyCourtMechs(res.message, res.ok);
                          }}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold text-center transition disabled:opacity-50 disabled:text-slate-400"
                        >
                          Transcribe Copy ({book.transcribeWoodCost} Wood · {book.transcribeSilverCost} Silver)
                        </button>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className={hintCls}>
                    No physical Knowledge Books archived yet. Acquire codices from caravans, ancient vaults, or covert heists, and transcribe backups before sole masters perish.
                  </p>
                )}
              </div>

              {/* 4. Biotech Helper Mech Bay (Agrihand / Lifter / Constructoid) */}
              <div className={subCardCls} data-testid="wave39-biotech-mech-bay-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <h4 className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5 min-w-0">
                    <Cpu size={14} className="text-[#A855F7] shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">Biotech Helper Mech Bay</span>
                  </h4>
                  <span
                    data-testid="wave39-mech-bay-cap"
                    className="text-[11px] font-bold text-[#A1DCEB] rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    {courtMechsVm.mechBay.activeMechCount} Active · {courtMechsVm.mechBay.gestatingMechCount}{' '}
                    Gestating ({courtMechsVm.mechBay.totalCommittedMechs}/{courtMechsVm.mechBay.maxMechCap} Cap)
                  </span>
                </div>

                <p className={hintCls}>
                  {courtMechsVm.mechBay.techUnlocked
                    ? `Gestator online (${courtMechsVm.steelStock} Steel · ${courtMechsVm.componentStock} Components available).`
                    : `Locked until ${courtMechsVm.mechBay.techName} is researched.`}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {courtMechsVm.mechBay.mechs.map((mech) => (
                    <article
                      key={mech.kind}
                      data-testid={`biotech-mech-card-${mech.kind}`}
                      className="rounded-lg bg-[#162125] border border-white/10 p-2.5 flex flex-col justify-between gap-2"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <strong className="text-xs text-[#F5EFE5] min-w-0 break-words">{mech.shortName}</strong>
                          <span className="px-2 py-0.5 rounded bg-[#26363B] text-[#A1DCEB] text-[10px] font-bold rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto">
                            {mech.statusLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#B3C7C8] leading-snug">{mech.roleSummary}</p>
                        <div className="text-[11px] text-[#FFCA80] font-semibold rf-nums">
                          {mech.costLabel} · {mech.gestationDays}d · {mech.rechargePowerW}W
                        </div>
                      </div>
                      <div className="space-y-1">
                        <button
                          type="button"
                          data-testid={`gestate-mech-btn-${mech.kind}`}
                          disabled={!mech.canGestate}
                          title={mech.gestateBlockedReason ?? `Gestate ${mech.name}`}
                          onClick={() => {
                            const res = gestateBiotechHelperMechAction(s, mech.kind);
                            notifyCourtMechs(res.message, res.ok);
                          }}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold text-center transition disabled:opacity-50 disabled:text-slate-400"
                        >
                          Gestate {mech.shortName}
                        </button>
                        {mech.gestateBlockedReason && (
                          <p className="text-[11px] text-[#AEC0C1]">{mech.gestateBlockedReason}</p>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* WAVE 32 CARD 1: GOVERNMENT, REGIMES & RELIGIOUS CIVIL WAR         */}
      {/* ================================================================= */}
      {showRegimes && (
        <section className={cardCls} data-testid="government-regimes-civil-war-card">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className={`${headingCls} min-w-0 break-words`}>
              <Scale size={18} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">Government, Regimes &amp; Religious Civil War</span>
            </h3>
            <div className="flex items-center gap-1.5 self-start sm:self-auto shrink-0">
              <span
                data-testid="active-regime-badge"
                className={`${pillCls} whitespace-nowrap shrink-0`}
              >
                {regimesPetsVm.government.regimeName}
              </span>
              <button
                type="button"
                aria-expanded={regimesOpen}
                aria-label={regimesOpen ? 'Collapse Government card' : 'Expand Government card'}
                onClick={() => setRegimesOpen((v) => !v)}
                className="min-h-[44px] min-w-[44px] px-2 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center shrink-0 disabled:text-slate-400"
              >
                {regimesOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>

          {regimeFeedback && (
            <div
              role="status"
              data-testid="regime-feedback-banner"
              className="rounded-xl bg-[#18282C] border border-[#65B5CE]/45 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{regimeFeedback}</span>
              <button
                type="button"
                onClick={() => setRegimeFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0 disabled:text-slate-400"
              >
                Dismiss
              </button>
            </div>
          )}

          {regimesOpen && (
            <div className="space-y-2.5">
              {/* Current Regime & Dictator Drift Risk */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className={subCardCls} data-testid="regime-overview-box">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="text-xs font-bold text-[#F5EFE5] min-w-0 break-words">
                      {regimesPetsVm.government.rulerTitle}: {regimesPetsVm.government.rulerName}
                    </span>
                    <span className="text-[11px] font-bold text-[#9BDFAC] rf-nums whitespace-nowrap shrink-0">
                      Legitimacy {regimesPetsVm.government.publicLegitimacy}%
                    </span>
                  </div>
                  <p className={hintCls}>{regimesPetsVm.government.regimeSummary}</p>
                  <div className="flex flex-wrap gap-1.5 text-[11px] rf-nums">
                    <span className="px-2 py-0.5 rounded bg-[#1A262B] text-[#DAE4E5]">
                      Policy: {regimesPetsVm.government.policyLabel}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#1A262B] text-[#A1DCEB]">
                      Work {regimesPetsVm.government.workSpeedPct}% · Research {regimesPetsVm.government.researchSpeedPct}%
                    </span>
                  </div>
                </div>

                <div className={subCardCls} data-testid="dictator-drift-box">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5 min-w-0">
                      <AlertTriangle size={14} className="text-[#F49766] shrink-0" aria-hidden="true" />
                      <span>Dictator Drift Risk</span>
                    </span>
                    <span
                      data-testid="dictator-risk-badge"
                      className={
                        'px-2 py-0.5 rounded text-[11px] font-bold rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto ' +
                        (regimesPetsVm.government.dictatorRiskLabel === 'Seized' ||
                        regimesPetsVm.government.dictatorRiskLabel === 'Critical'
                          ? 'bg-[#D65A50]/25 text-[#F59B94]'
                          : regimesPetsVm.government.dictatorRiskLabel === 'Elevated'
                            ? 'bg-[#E8AD55]/20 text-[#FFCA80]'
                            : 'bg-[#71BD88]/20 text-[#9BDFAC]')
                      }
                    >
                      {regimesPetsVm.government.dictatorRiskLabel} · {regimesPetsVm.government.dictatorshipDrift}%
                    </span>
                  </div>
                  <div
                    className="h-2 w-full rounded-full bg-[#1C2A2F] overflow-hidden"
                    role="progressbar"
                    aria-label="Dictator drift risk"
                    aria-valuenow={regimesPetsVm.government.dictatorshipDrift}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className={
                        'h-full transition-all ' +
                        (regimesPetsVm.government.dictatorshipDrift >= 75
                          ? 'bg-[#E06A60]'
                          : regimesPetsVm.government.dictatorshipDrift >= 35
                            ? 'bg-[#E8AD55]'
                            : 'bg-[#71BD88]')
                      }
                      style={{ width: `${regimesPetsVm.government.dictatorshipDrift}%` }}
                    />
                  </div>
                  <p className={hintCls}>
                    Emergency Powers:{' '}
                    <strong className="text-[#F1EDE2]">
                      {regimesPetsVm.government.emergencyPowersActive ? 'Active' : 'Inactive'}
                    </strong>{' '}
                    · Active Decrees:{' '}
                    <strong className="text-[#F1EDE2] rf-nums">{regimesPetsVm.government.activeDecreesCount}</strong>
                  </p>
                </div>
              </div>

              {/* Military Defense Corps Captain & 1:4 Ratio */}
              <div className={subCardCls} data-testid="defense-corps-box">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5">
                      <Shield size={14} className="text-[#65B5CE] shrink-0" aria-hidden="true" />
                      <span>Military Defense Corps</span>
                    </div>
                    <p className="text-xs text-[#DAE4E5] break-words" data-testid="defense-corps-readout">
                      Captain of the Guard:{' '}
                      <strong className="text-[#FFCA80]">{regimesPetsVm.government.defenseCaptainName}</strong> ·{' '}
                      <span className="rf-nums">{regimesPetsVm.government.guardRatioLabel}</span>
                    </p>
                    <p className={hintCls}>
                      Alert: <strong className="text-[#F1EDE2]">{regimesPetsVm.government.alertModeLabel}</strong> ·
                      Readiness <strong className="text-[#A1DCEB] rf-nums">{regimesPetsVm.government.readinessScore}/100</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="reorganize-defense-corps-btn"
                    disabled={!regimesPetsVm.government.canReorganizeDefenseCorps}
                    onClick={() => {
                      const res = reorganizeDefenseCorpsAction(s);
                      notifyRegime(res.message, res.ok);
                    }}
                    className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0 self-start sm:self-auto disabled:opacity-50 disabled:text-slate-400"
                  >
                    Muster Defense Corps
                  </button>
                </div>
              </div>

              {/* Church of Dawn vs Singularity AI Cult Tension & Civil War */}
              <div className={subCardCls} data-testid="sectarian-tension-box">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5 min-w-0 break-words">
                    <Flame size={14} className="text-[#F49766] shrink-0" aria-hidden="true" />
                    <span>
                      {regimesPetsVm.government.officialCreedName} vs {regimesPetsVm.government.rivalCultName}
                    </span>
                  </span>
                  <span
                    data-testid="conflict-stage-badge"
                    className={
                      'px-2 py-0.5 rounded text-[11px] font-bold rf-nums whitespace-nowrap shrink-0 self-start sm:self-auto ' +
                      (regimesPetsVm.government.conflictStage === 'civil_war'
                        ? 'bg-[#D65A50]/25 text-[#F59B94]'
                        : regimesPetsVm.government.conflictStage === 'sectarian_clash'
                          ? 'bg-[#E8AD55]/25 text-[#FFCA80]'
                          : regimesPetsVm.government.conflictStage === 'heated_debates'
                            ? 'bg-[#65B5CE]/20 text-[#A1DCEB]'
                            : 'bg-[#71BD88]/20 text-[#9BDFAC]')
                    }
                  >
                    {regimesPetsVm.government.conflictStageLabel} · Tension {regimesPetsVm.government.creedTensionPct}%
                  </span>
                </div>
                <p className={hintCls}>
                  Doctrinal friction{' '}
                  <strong className="text-[#F1EDE2] rf-nums">
                    {regimesPetsVm.government.creedFrictionScore.toFixed(1)}x
                  </strong>
                  {regimesPetsVm.government.rebelLeaderName
                    ? ` · Dissident leader: ${regimesPetsVm.government.rebelLeaderName}`
                    : ' · No active sectarian uprising'}
                  {regimesPetsVm.government.exiledLeadersCount > 0
                    ? ` · Exiled rivals: ${regimesPetsVm.government.exiledLeadersCount}`
                    : ''}
                </p>

                {regimesPetsVm.government.factions.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5" data-testid="internal-factions-list">
                    {regimesPetsVm.government.factions.map((fac) => (
                      <div
                        key={fac.id}
                        className="rounded-lg bg-[#162125] border border-white/10 px-2.5 py-1.5 text-[11px] space-y-0.5 min-w-0"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <strong className="text-[#FFCA80] truncate">{fac.name}</strong>
                          <span className="text-[#F59B94] rf-nums whitespace-nowrap shrink-0">
                            Grievance {fac.grievance}%
                          </span>
                        </div>
                        <div className="text-[#DAE4E5] break-words">
                          Leader: {fac.leaderName} ({fac.memberCount}{' '}
                          {fac.memberCount === 1 ? 'member' : 'members'})
                        </div>
                        <div className="text-[#B3C7C8] break-words">Demand: {fac.demand}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* 1-Tap Charter & Civil War Resolution Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-1" data-testid="civil-war-resolution-controls">
                  <button
                    type="button"
                    data-testid="enact-tolerance-charter-btn"
                    disabled={!regimesPetsVm.government.canEnactToleranceCharter}
                    onClick={() => {
                      const res = resolveColonyCivilWarAction(s, 'charter_of_tolerance');
                      notifyRegime(res.message, res.ok);
                    }}
                    title={regimesPetsVm.government.toleranceCharterHint}
                    className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold leading-snug text-center transition disabled:opacity-50 disabled:text-slate-400"
                  >
                    Charter of Tolerance
                  </button>
                  <button
                    type="button"
                    data-testid="exile-rebel-leader-btn"
                    disabled={!regimesPetsVm.government.canExileRebelLeader}
                    onClick={() => {
                      const res = resolveColonyCivilWarAction(s, 'exile_rebel_leader');
                      notifyRegime(res.message, res.ok);
                    }}
                    title={regimesPetsVm.government.exileRebelHint}
                    className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold leading-snug text-center text-[#F1EDE2] transition disabled:opacity-50 disabled:text-slate-400"
                  >
                    Exile Rebel Leader
                  </button>
                  <button
                    type="button"
                    data-testid="armed-suppression-btn"
                    disabled={!regimesPetsVm.government.canArmedSuppression}
                    onClick={() => {
                      const res = resolveColonyCivilWarAction(s, 'armed_suppression');
                      notifyRegime(res.message, res.ok);
                    }}
                    title={regimesPetsVm.government.armedSuppressionHint}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#4A2224] border border-[#E06A60]/45 text-xs font-bold leading-snug text-center text-[#FFD3CE] transition disabled:opacity-50 disabled:text-slate-400"
                  >
                    Armed Suppression
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* WAVE 32 CARD 2: COMPANION PETS, HORSE STABLE & CIVIC LANDMARKS    */}
      {/* ================================================================= */}
      {showPetsAndLandmarks && (
        <section className={cardCls} data-testid="pets-stable-landmarks-card">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className={`${headingCls} min-w-0 break-words`}>
              <PawPrint size={18} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">Companion Pets, Horse Stable &amp; Civic Landmarks</span>
            </h3>
            <div className="flex items-center gap-1.5 self-start sm:self-auto shrink-0">
              <span
                data-testid="companion-pets-counter"
                className={`${pillCls} whitespace-nowrap shrink-0`}
              >
                {regimesPetsVm.petsAndLandmarks.livingPetCount}/{regimesPetsVm.petsAndLandmarks.maxPetCap} Pets
              </span>
              <button
                type="button"
                aria-expanded={petsLandmarksOpen}
                aria-label={petsLandmarksOpen ? 'Collapse Pets and Landmarks card' : 'Expand Pets and Landmarks card'}
                onClick={() => setPetsLandmarksOpen((v) => !v)}
                className="min-h-[44px] min-w-[44px] px-2 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center shrink-0 disabled:text-slate-400"
              >
                {petsLandmarksOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>

          {petsStableFeedback && (
            <div
              role="status"
              data-testid="pets-stable-feedback-banner"
              className="rounded-xl bg-[#18282C] border border-[#71BD88]/45 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{petsStableFeedback}</span>
              <button
                type="button"
                onClick={() => setPetsStableFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0 disabled:text-slate-400"
              >
                Dismiss
              </button>
            </div>
          )}

          {petsLandmarksOpen && (
            <div className="space-y-2.5">
              {/* 4 Companion Pet Species + Paid 1-Tap Adopt Controls */}
              <div className={subCardCls} data-testid="companion-pets-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span className="text-xs font-bold text-[#F5EFE5]">
                    Companion Kennel (4 Frontier Species)
                  </span>
                  <span className="text-[11px] text-[#A1DCEB] rf-nums whitespace-nowrap shrink-0">
                    Raw Food: {regimesPetsVm.petsAndLandmarks.rawFoodStock} · Upkeep{' '}
                    {regimesPetsVm.petsAndLandmarks.dailyPetUpkeepRawFood.toFixed(1)}/day
                  </span>
                </div>

                {regimesPetsVm.petsAndLandmarks.livingPetCount > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-[11px] rf-nums" data-testid="companion-pet-bonuses">
                    {regimesPetsVm.petsAndLandmarks.bonuses.earlyWarningDetectionBonusPct > 0 && (
                      <span className="px-2 py-0.5 rounded bg-[#71BD88]/18 text-[#9BDFAC]">
                        +{regimesPetsVm.petsAndLandmarks.bonuses.earlyWarningDetectionBonusPct}% raid warning
                      </span>
                    )}
                    {regimesPetsVm.petsAndLandmarks.bonuses.dailyHaulBatchesToIndoorDepot > 0 && (
                      <span className="px-2 py-0.5 rounded bg-[#65B5CE]/18 text-[#A1DCEB]">
                        {regimesPetsVm.petsAndLandmarks.bonuses.dailyHaulBatchesToIndoorDepot} depot hauls/day
                      </span>
                    )}
                    {regimesPetsVm.petsAndLandmarks.bonuses.activeGuardMastiffs > 0 && (
                      <span className="px-2 py-0.5 rounded bg-[#E8AD55]/18 text-[#FFCA80]">
                        {regimesPetsVm.petsAndLandmarks.bonuses.activeGuardMastiffs} guard mastiff(s)
                      </span>
                    )}
                    {regimesPetsVm.petsAndLandmarks.bonuses.pantrySpoilageReductionPct > 0 && (
                      <span className="px-2 py-0.5 rounded bg-[#71BD88]/18 text-[#9BDFAC]">
                        -{regimesPetsVm.petsAndLandmarks.bonuses.pantrySpoilageReductionPct}% spoilage · +
                        {regimesPetsVm.petsAndLandmarks.bonuses.childAndPatientComfortMood} mood
                      </span>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5" data-testid="pet-species-grid">
                  {regimesPetsVm.petsAndLandmarks.speciesOptions.map((opt) => (
                    <article
                      key={opt.species}
                      data-testid={`pet-species-card-${opt.species}`}
                      className="rounded-lg bg-[#162125] border border-white/10 p-2 flex flex-col justify-between gap-2 min-w-0"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center justify-between gap-1.5">
                          <strong className="text-xs text-[#F5EFE5] truncate">{opt.name}</strong>
                          <span className="px-1.5 py-0.5 rounded bg-[#24343A] text-[#FFCA80] text-[10px] font-bold rf-nums whitespace-nowrap shrink-0">
                            Owned {opt.ownedCount}
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-[#9BDFAC] break-words">
                          {opt.benefitBadge}
                        </div>
                        <div className="text-[11px] text-[#B3C7C8] break-words">
                          {opt.roleTitle} · {opt.dailyUpkeepLabel}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={`adopt-pet-btn-${opt.species}`}
                        disabled={!opt.canAdopt}
                        onClick={() => {
                          const res = adoptColonyPetAction(s, opt.species);
                          notifyPetsStable(res.message, res.ok);
                        }}
                        className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl rim-btn-brass text-xs font-bold transition disabled:opacity-50 disabled:text-slate-400"
                      >
                        {opt.canAdopt
                          ? `Adopt ${opt.name} (${opt.adoptCostRawFood} Raw Food)`
                          : opt.blockedReason ?? `Adopt ${opt.name}`}
                      </button>
                    </article>
                  ))}
                </div>

                {regimesPetsVm.petsAndLandmarks.ownedPets.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1" data-testid="owned-pets-roster">
                    {regimesPetsVm.petsAndLandmarks.ownedPets.map((pet) => (
                      <span
                        key={pet.id}
                        className="px-2 py-1 rounded-lg bg-[#1A262B] border border-white/10 text-[11px] text-[#F1EDE2]"
                      >
                        <strong>{pet.name}</strong> ({pet.speciesName} · {pet.primarySkillTier}
                        {pet.bondedMasterName ? ` · Bonded: ${pet.bondedMasterName}` : ''})
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Wild Horse Taming & Mounted Rider Stable */}
              <div className={subCardCls} data-testid="horse-stable-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-bold text-[#F5EFE5]">
                      Frontier Horse Stable &amp; Mounted Riders
                    </div>
                    <p className="text-xs text-[#DAE4E5] rf-nums" data-testid="horse-stable-counts">
                      Tamed: <strong className="text-[#9BDFAC]">{regimesPetsVm.petsAndLandmarks.tamedHorseCount}</strong> ·
                      Wild: <strong className="text-[#FFCA80]">{regimesPetsVm.petsAndLandmarks.wildHorseCount}</strong> ·
                      Mounted Riders:{' '}
                      <strong className="text-[#A1DCEB]" data-testid="mounted-rider-count">
                        {regimesPetsVm.petsAndLandmarks.mountedRiderCount}
                      </strong>
                    </p>
                    <p className={hintCls}>
                      Mounted speed bonus: {regimesPetsVm.petsAndLandmarks.mountedMapSpeedLabel} /{' '}
                      {regimesPetsVm.petsAndLandmarks.mountedCaravanSpeedLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="tame-wild-horse-btn"
                    disabled={!regimesPetsVm.petsAndLandmarks.canTameNextWildHorse}
                    onClick={() => {
                      const res = tameWildHorseAction(s, regimesPetsVm.petsAndLandmarks.nextWildHorseId ?? undefined);
                      notifyPetsStable(res.message, res.ok);
                    }}
                    className="min-h-[44px] px-3 py-1.5 rounded-xl rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0 self-start sm:self-auto text-[#F1EDE2] disabled:opacity-50 disabled:text-slate-400"
                  >
                    {regimesPetsVm.petsAndLandmarks.canTameNextWildHorse
                      ? `Tame Wild Horse (${regimesPetsVm.petsAndLandmarks.horseTameCostRawFood} Raw Food)`
                      : regimesPetsVm.petsAndLandmarks.tameNextWildHorseBlockedReason ?? 'Tame Wild Horse'}
                  </button>
                </div>

                {regimesPetsVm.petsAndLandmarks.horses.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5" data-testid="horse-roster-grid">
                    {regimesPetsVm.petsAndLandmarks.horses.map((horse) => (
                      <div
                        key={horse.id}
                        className="rounded-lg bg-[#162125] border border-white/10 p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0"
                      >
                        <div className="min-w-0 text-[11px] space-y-0.5">
                          <div className="font-bold text-[#F5EFE5] truncate">
                            {horse.name} <span className="text-[#AEC0C1] font-normal">({horse.coatLabel})</span>
                          </div>
                          <div className="text-[#B3C7C8] rf-nums">
                            {horse.tamed
                              ? horse.riderName
                                ? `Mounted by ${horse.riderName}`
                                : horse.stabled
                                  ? 'Tamed · Stabled'
                                  : 'Tamed · Ready to ride'
                              : `Wild · Taming ${horse.tameProgress}%`}{' '}
                            · HP {horse.health}%
                          </div>
                        </div>
                        {horse.tamed ? (
                          <button
                            type="button"
                            data-testid={`horse-mount-btn-${horse.id}`}
                            disabled={!horse.canMount && !horse.canDismount}
                            onClick={() => {
                              const res = toggleHorseMountAction(s, horse.id);
                              notifyPetsStable(res.message, res.ok);
                            }}
                            className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0 self-start sm:self-auto disabled:opacity-50 disabled:text-slate-400"
                          >
                            {horse.riderName ? 'Dismount' : 'Assign Rider'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid={`horse-tame-btn-${horse.id}`}
                            disabled={!horse.canTame}
                            onClick={() => {
                              const res = tameWildHorseAction(s, horse.id);
                              notifyPetsStable(res.message, res.ok);
                            }}
                            className="min-h-[44px] px-2.5 rounded-lg rim-btn-brass text-xs font-bold whitespace-nowrap shrink-0 self-start sm:self-auto disabled:opacity-50 disabled:text-slate-400"
                          >
                            Tame ({regimesPetsVm.petsAndLandmarks.horseTameCostRawFood} Food)
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className={hintCls} data-testid="horse-stable-empty">
                    No wild horses sighted near the colony perimeter yet. Sighted mustangs can be tamed with Raw Food and assigned to riders.
                  </p>
                )}
              </div>

              {/* Civic Landmarks: Mayor's Manor, Town Council Hall & Wedding Pavilion */}
              <div className={subCardCls} data-testid="civic-landmarks-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5">
                    <Landmark size={14} className="text-[#E8AD55] shrink-0" aria-hidden="true" />
                    <span>Civic Landmarks</span>
                  </span>
                  <span className="text-[11px] font-bold text-[#FFCA80] rf-nums whitespace-nowrap shrink-0">
                    {regimesPetsVm.petsAndLandmarks.builtLandmarkCount}/
                    {regimesPetsVm.petsAndLandmarks.totalLandmarkCount} Built
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5" data-testid="civic-landmarks-grid">
                  {regimesPetsVm.petsAndLandmarks.landmarks.map((lm) => (
                    <article
                      key={lm.id}
                      data-testid={`civic-landmark-card-${lm.id}`}
                      className="rounded-lg bg-[#162125] border border-white/10 p-2 flex flex-col justify-between gap-2 min-w-0"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-col gap-1">
                          <strong className="text-xs text-[#F5EFE5] break-words">{lm.name}</strong>
                          <span
                            className={
                              'px-1.5 py-0.5 rounded text-[10px] font-bold self-start whitespace-nowrap ' +
                              (lm.status === 'built'
                                ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                                : lm.status === 'queued'
                                  ? 'bg-[#65B5CE]/20 text-[#A1DCEB]'
                                  : lm.status === 'planned'
                                    ? 'bg-[#E8AD55]/20 text-[#FFCA80]'
                                    : 'bg-[#2B373B] text-[#C2D1D1]')
                            }
                          >
                            {lm.statusLabel} · {lm.dimensionsLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#B3C7C8] break-words">{lm.reason}</p>
                        <p className="text-[10px] text-[#A1DCEB] rf-nums break-words">
                          Prestige +{lm.prestigeBonus} · Beauty +{lm.beautyBonus} · Cost: {lm.costLabel}
                        </p>
                      </div>
                      {lm.status !== 'built' && (
                        <button
                          type="button"
                          data-testid={`fund-landmark-btn-${lm.id}`}
                          disabled={!lm.canFund}
                          onClick={() => {
                            const res = fundCivicLandmarkAction(s, lm.id);
                            notifyPetsStable(res.message, res.ok);
                          }}
                          className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl rim-btn-steel text-xs font-bold text-[#F1EDE2] transition disabled:opacity-50 disabled:text-slate-400"
                        >
                          {lm.canFund
                            ? `Fund ${lm.shortName}`
                            : lm.fundBlockedReason ?? 'Milestone Locked'}
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* CARD A: FAITH, AI IDEOLIGION & MATRIARCH 5-8 DAY PROPHECIES       */}
      {/* ================================================================= */}
      {showFaith && (
        <section className={cardCls} data-testid="ideoligion-faith-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingCls}>
              <Flame size={18} aria-hidden="true" /> Faith, AI Ideoligion &amp; Prophecies
            </h3>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                data-testid="active-creed-badge"
                className={`${pillCls} whitespace-nowrap shrink-0`}
              >
                {depthVm.faith.colonyCreedName}
              </span>
              <button
                type="button"
                aria-expanded={faithOpen}
                aria-label={faithOpen ? 'Collapse Faith card' : 'Expand Faith card'}
                onClick={() => setFaithOpen((v) => !v)}
                className="min-h-[44px] min-w-[44px] px-2 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center shrink-0"
              >
                {faithOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>

          {faithFeedback && (
            <div
              role="status"
              data-testid="faith-feedback-banner"
              className="rounded-xl bg-[#18282C] border border-[#65B5CE]/45 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{faithFeedback}</span>
              <button
                type="button"
                onClick={() => setFaithFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {faithOpen && (
            <div className="space-y-2.5">
              {/* Active Creed Overview & Modifiers */}
              <div className={subCardCls}>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#F5EFE5] break-words">
                      {depthVm.faith.colonyCreedName}{' '}
                      <span className="text-[#FFCA80]">· {depthVm.faith.colonyCreedTierLabel}</span>
                    </div>
                    <div className="text-[11px] text-[#AEC0C1] break-words">
                      Ideal: <strong className="text-[#F1EDE2]">{depthVm.faith.deityOrIdeal}</strong> · Captive Rule:{' '}
                      <strong className="text-[#F1EDE2]">{depthVm.faith.captivePolicyLabel}</strong>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1 shrink-0">
                    {depthVm.faith.memeLabels.map((meme) => (
                      <span
                        key={meme}
                        className="px-2 py-0.5 rounded bg-[#233238] text-[#A1DCEB] text-[10px] font-bold whitespace-nowrap"
                      >
                        {meme}
                      </span>
                    ))}
                  </div>
                </div>
                <p className={hintCls}>{depthVm.faith.summary}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px] rf-nums">
                  <div className="rounded-lg bg-[#162125] px-2 py-1.5">
                    <div className="text-[#AEC0C1]">Research</div>
                    <div className="font-bold text-[#A1DCEB]">{depthVm.faith.modifiers.researchPct}%</div>
                  </div>
                  <div className="rounded-lg bg-[#162125] px-2 py-1.5">
                    <div className="text-[#AEC0C1]">Work Pace</div>
                    <div className="font-bold text-[#9BDFAC]">{depthVm.faith.modifiers.workPct}%</div>
                  </div>
                  <div className="rounded-lg bg-[#162125] px-2 py-1.5">
                    <div className="text-[#AEC0C1]">Combat</div>
                    <div className="font-bold text-[#FFCA80]">{depthVm.faith.modifiers.combatPct}%</div>
                  </div>
                  <div className="rounded-lg bg-[#162125] px-2 py-1.5">
                    <div className="text-[#AEC0C1]">Bionic Mood</div>
                    <div className="font-bold text-[#F1EDE2]">
                      {depthVm.faith.modifiers.bionicMoodBonus >= 0
                        ? `+${depthVm.faith.modifiers.bionicMoodBonus}`
                        : depthVm.faith.modifiers.bionicMoodBonus}
                    </div>
                  </div>
                </div>
              </div>

              {/* Creed Selector: Traditional Faiths -> AI Singularity Machine Cult */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                  <span className="font-bold text-[#F5EFE5] flex items-center gap-1.5">
                    <Cpu size={14} className="text-[#A1DCEB]" aria-hidden="true" />
                    Choose Colony Creed (Traditional to AI Machine Cult)
                  </span>
                  <span className="text-[11px] text-[#AEC0C1] rf-nums">
                    {depthVm.faith.adherentCount} adherents
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5" data-testid="creed-selector-grid">
                  {depthVm.faith.creeds.map((creed) => (
                    <button
                      key={creed.id}
                      type="button"
                      data-testid={`select-creed-btn-${creed.id}`}
                      aria-pressed={creed.active}
                      disabled={!creed.canSelect}
                      title={creed.disabledReason ?? `Adopt ${creed.name}`}
                      onClick={() => {
                        const res = selectColonyCreedAction(s, creed.id);
                        notifyFaith(res.message, res.ok);
                      }}
                      className={
                        'min-h-[44px] px-2.5 py-2 rounded-xl border text-left transition flex flex-col justify-center gap-0.5 ' +
                        (creed.active
                          ? 'bg-[#E8AD55]/18 border-[#E8AD55] text-[#F1EDE2] disabled:bg-[#E8AD55]/18 disabled:text-slate-400 disabled:border-slate-700/80'
                          : creed.isSingularityCult
                            ? 'rim-btn-steel border-[#A855F7]/50 text-[#F1EDE2] hover:border-[#A855F7] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed'
                            : 'rim-btn-steel border-white/15 text-[#F1EDE2] hover:border-[#E8AD55]/60 disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed')
                      }
                    >
                      <div className="flex items-center justify-between gap-1.5 w-full">
                        <span className="text-xs font-bold truncate">{creed.name}</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#162125] text-[#FFCA80] whitespace-nowrap shrink-0">
                          {creed.active ? 'Active' : creed.tierLabel}
                        </span>
                      </div>
                      <span className="text-[10px] opacity-85 truncate w-full">
                        {creed.memeLabels.join(' · ')}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Specialist Roles */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5">
                  <Crown size={14} className="text-[#E8AD55]" aria-hidden="true" />
                  Ideoligion Specialist Roles
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5" data-testid="specialist-roles-grid">
                  {depthVm.faith.specialists.map((role) => (
                    <div key={role.roleId} className={subCardCls}>
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <strong className="text-xs text-[#F5EFE5]">{role.shortLabel}</strong>
                        <span className="text-[10px] font-bold text-[#FFCA80] truncate">
                          {role.creedTitle}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#B3C7C8] break-words">
                        {role.holderName ? (
                          <>
                            Holder: <strong className="text-[#9BDFAC]">{role.holderName}</strong>
                          </>
                        ) : role.bestCandidateName ? (
                          <>
                            Eligible: <strong className="text-[#F1EDE2]">{role.bestCandidateName}</strong> ({role.requiredSkillLabel}{' '}
                            {role.bestCandidateSkill})
                          </>
                        ) : (
                          <span className="text-slate-400">
                            Vacant · Needs {role.requiredSkillLabel} {role.minSkillLevel}+
                          </span>
                        )}
                      </div>
                      {role.holderPawnId ? (
                        <button
                          type="button"
                          data-testid={`revoke-specialist-btn-${role.roleId}`}
                          disabled={!role.canRevoke}
                          onClick={() => {
                            const res = revokeIdeoligionSpecialistAction(s, role.roleId);
                            notifyFaith(res.message, res.ok);
                          }}
                          className="w-full min-h-[44px] px-2.5 py-1.5 rounded-xl border text-xs font-bold transition rim-btn-steel border-white/15 text-[#F1EDE2] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                        >
                          Revoke {role.shortLabel}
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`assign-specialist-btn-${role.roleId}`}
                          disabled={!role.canAssign}
                          title={role.disabledReason ?? `Appoint ${role.bestCandidateName ?? 'colonist'} as ${role.creedTitle}`}
                          onClick={() => {
                            const res = assignIdeoligionSpecialistAction(
                              s,
                              role.roleId,
                              role.bestCandidatePawnId ?? undefined
                            );
                            notifyFaith(res.message, res.ok);
                          }}
                          className="w-full min-h-[44px] px-2.5 py-1.5 rounded-xl border text-xs font-bold transition bg-[#65B5CE]/15 border-[#65B5CE]/50 text-[#A1DCEB] hover:border-[#65B5CE] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                        >
                          Appoint {role.shortLabel}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* 1-Tap Ideoligion Rituals */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                  <span className="font-bold text-[#F5EFE5] flex items-center gap-1.5">
                    <Sparkles size={14} className="text-[#FFCA80]" aria-hidden="true" />
                    Sacred Rituals (3–5 Day Cooldown · Zero Freebies)
                  </span>
                  <span className="text-[11px] text-[#AEC0C1] rf-nums">
                    {depthVm.faith.totalRitualsHeld} held
                  </span>
                </div>
                {depthVm.faith.activeRitualBuff && (
                  <div
                    data-testid="active-ritual-buff-banner"
                    className="rounded-xl bg-[#71BD88]/12 border border-[#71BD88]/40 px-2.5 py-1.5 text-[11px] text-[#DAE4E5]"
                  >
                    <strong className="text-[#9BDFAC]">
                      {depthVm.faith.activeRitualBuff.ritualName} ({depthVm.faith.activeRitualBuff.quality})
                    </strong>{' '}
                    active through Day {depthVm.faith.activeRitualBuff.expiresDay} · Mood{' '}
                    {depthVm.faith.activeRitualBuff.moodDelta >= 0
                      ? `+${depthVm.faith.activeRitualBuff.moodDelta}`
                      : depthVm.faith.activeRitualBuff.moodDelta}
                    {depthVm.faith.activeRitualBuff.researchBonusPct > 0
                      ? ` · Research +${depthVm.faith.activeRitualBuff.researchBonusPct}%`
                      : ''}
                    {depthVm.faith.activeRitualBuff.workBonusPct > 0
                      ? ` · Work +${Math.round(depthVm.faith.activeRitualBuff.workBonusPct)}%`
                      : ''}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5" data-testid="rituals-grid">
                  {depthVm.faith.rituals.map((ritual) => (
                    <div key={ritual.id} className="space-y-1 min-w-0">
                      <button
                        type="button"
                        data-testid={`hold-ritual-btn-${ritual.id}`}
                        disabled={!ritual.canHold}
                        title={ritual.disabledReason ?? ritual.description}
                        onClick={() => {
                          const res = holdIdeoligionRitualAction(s, ritual.id);
                          notifyFaith(res.message, res.ok);
                        }}
                        className="w-full min-h-[44px] px-2.5 py-1.5 rounded-xl border text-xs font-bold leading-tight text-center transition bg-[#E8AD55]/15 border-[#E8AD55]/55 text-[#FFCA80] hover:border-[#E8AD55] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                      >
                        <div>Hold {ritual.name}</div>
                        <div className="text-[10px] font-semibold opacity-90">
                          {ritual.cooldownRemainingDays > 0
                            ? `Cooldown ${ritual.cooldownRemainingDays}d`
                            : ritual.favored
                              ? 'Favored Rite'
                              : `${ritual.cooldownDays}d Cooldown`}
                        </div>
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Matriarch Standing & 5–8 Day Disaster Prophecy Banner */}
              <div className={subCardCls} data-testid="matriarch-prophecy-banner">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5">
                    <Eye size={14} className="text-[#E8AD55]" aria-hidden="true" />
                    Matriarch Standing &amp; {PROPHECY_MIN_LEAD_DAYS}–{PROPHECY_MAX_LEAD_DAYS} Day Prophecies
                  </div>
                  <span
                    data-testid="matriarch-standing-value"
                    className={
                      'px-2 py-0.5 rounded text-[10px] font-bold rf-nums whitespace-nowrap shrink-0 ' +
                      (depthVm.faith.matriarch.prophecyQualified
                        ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                        : 'bg-[#F08076]/20 text-[#F08076]')
                    }
                  >
                    Standing {depthVm.faith.matriarch.standing} · {depthVm.faith.matriarch.statusLabel}
                  </span>
                </div>

                <div
                  role="progressbar"
                  aria-label="Matriarch standing meter"
                  aria-valuenow={depthVm.faith.matriarch.standing}
                  aria-valuemin={-100}
                  aria-valuemax={100}
                  className="w-full h-2 rounded-full bg-[#1C2A2F] overflow-hidden"
                >
                  <div
                    className={
                      'h-full rounded-full transition-all ' +
                      (depthVm.faith.matriarch.prophecyQualified ? 'bg-[#E8AD55]' : 'bg-[#F08076]')
                    }
                    style={{ width: `${depthVm.faith.matriarch.standingPct}%` }}
                  />
                </div>

                {depthVm.faith.matriarch.activeProphecy ? (
                  <div
                    data-testid="matriarch-active-prophecy"
                    className="rounded-xl bg-[#F49766]/14 border border-[#F49766]/50 p-2.5 space-y-1 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <strong className="text-[#FFCA80] flex items-center gap-1">
                        <AlertTriangle size={14} aria-hidden="true" />
                        Prophecy: {depthVm.faith.matriarch.activeProphecy.title}
                      </strong>
                      <span className="px-1.5 py-0.5 rounded bg-[#162125] text-[#FFCA80] text-[10px] font-bold rf-nums whitespace-nowrap">
                        Impact Day {depthVm.faith.matriarch.activeProphecy.impactDay} ·{' '}
                        {depthVm.faith.matriarch.activeProphecy.daysUntilImpact}d left
                      </span>
                    </div>
                    <p className="text-[11px] text-[#F1EDE2]">
                      {depthVm.faith.matriarch.activeProphecy.leadDays}-day advance warning · Readiness{' '}
                      <strong className="rf-nums">{depthVm.faith.matriarch.activeProphecy.readinessScore}%</strong> (
                      {depthVm.faith.matriarch.activeProphecy.severityLabel})
                    </p>
                    <p className={hintCls}>{depthVm.faith.matriarch.activeProphecy.advice}</p>
                  </div>
                ) : (
                  <p className={hintCls}>
                    {depthVm.faith.matriarch.prophecyQualified
                      ? `High Seer favors your colony (standing > ${depthVm.faith.matriarch.prophecyThreshold}): upcoming disasters grant ${PROPHECY_MIN_LEAD_DAYS}–${PROPHECY_MAX_LEAD_DAYS} days advance warning.`
                      : `Warning: Matriarch standing is at or below ${depthVm.faith.matriarch.prophecyThreshold}. Future disasters strike blind until tithed back above ${depthVm.faith.matriarch.prophecyThreshold}.`}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="matriarch-donate-20-btn"
                    disabled={!depthVm.faith.matriarch.canDonate}
                    title={depthVm.faith.matriarch.donateDisabledReason ?? 'Send 20 Silver tithe to improve Matriarch standing'}
                    onClick={() => {
                      const res = donateToMatriarchAction(s, MATRIARCH_DONATION_SILVER);
                      notifyFaith(res.message, res.ok);
                    }}
                    className="min-h-[44px] px-3 py-1.5 rounded-xl border text-xs font-bold transition bg-[#E8AD55]/18 border-[#E8AD55]/55 text-[#FFCA80] hover:border-[#E8AD55] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                  >
                    Donate {depthVm.faith.matriarch.donateAmountSilver} Silver (Have {depthVm.faith.matriarch.silverAvailable} Ag)
                  </button>
                  <button
                    type="button"
                    data-testid="matriarch-consult-btn"
                    disabled={!depthVm.faith.matriarch.canConsultProphecy}
                    title={depthVm.faith.matriarch.consultDisabledReason ?? 'Consult the High Seer for an omen'}
                    onClick={() => {
                      const res = consultMatriarchProphecyAction(s);
                      notifyFaith(res.message, res.ok || res.blindStrike);
                    }}
                    className="min-h-[44px] px-3 py-1.5 rounded-xl border text-xs font-bold transition rim-btn-steel border-[#65B5CE]/45 text-[#A1DCEB] hover:border-[#65B5CE] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                  >
                    Consult High Seer
                  </button>
                </div>
                {depthVm.faith.matriarch.donateDisabledReason && (
                  <p className="text-[10px] text-slate-400">{depthVm.faith.matriarch.donateDisabledReason}</p>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* CARD B: LIVING PROFESSIONS & NORLAND MARKET ECONOMY               */}
      {/* ================================================================= */}
      {showMarket && (
        <section className={cardCls} data-testid="living-jobs-market-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingCls}>
              <Coins size={18} aria-hidden="true" /> Living Professions &amp; Norland Market
            </h3>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                data-testid="living-jobs-coverage-pill"
                className={`${pillCls} whitespace-nowrap shrink-0`}
              >
                {depthVm.jobsAndMarket.assignedAdultsCount}/{depthVm.jobsAndMarket.livingAdultsCount} Employed ·{' '}
                {depthVm.jobsAndMarket.unassignedAdultsCount} Jobless
              </span>
              <button
                type="button"
                aria-expanded={marketOpen}
                aria-label={marketOpen ? 'Collapse Market Economy card' : 'Expand Market Economy card'}
                onClick={() => setMarketOpen((v) => !v)}
                className="min-h-[44px] min-w-[44px] px-2 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center shrink-0"
              >
                {marketOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>

          {marketFeedback && (
            <div
              role="status"
              data-testid="market-feedback-banner"
              className="rounded-xl bg-[#18282C] border border-[#E8AD55]/45 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{marketFeedback}</span>
              <button
                type="button"
                onClick={() => setMarketFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {marketOpen && (
            <div className="space-y-2.5">
              {/* Assigned Living Professions Roster (Zero Jobless Adults) */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                  <span className="font-bold text-[#F5EFE5] flex items-center gap-1.5">
                    <Briefcase size={14} className="text-[#9BDFAC]" aria-hidden="true" />
                    Colonist Professions ({depthVm.jobsAndMarket.distinctProfessionsCount} active trades)
                  </span>
                  <span className="text-[11px] text-[#9BDFAC] rf-nums">
                    {depthVm.jobsAndMarket.coveragePct}% coverage
                  </span>
                </div>
                {depthVm.jobsAndMarket.professions.length > 0 ? (
                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 gap-1.5"
                    data-testid="living-professions-roster"
                  >
                    {depthVm.jobsAndMarket.professions.map((entry) => (
                      <div
                        key={entry.colonistId}
                        className="rounded-xl bg-[#11191C]/80 border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2 min-w-0"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#F5EFE5] truncate">
                            {entry.colonistName}
                          </div>
                          <div className="text-[11px] text-[#AEC0C1] truncate">
                            {entry.primarySkillLabel} {entry.primarySkillLevel} · {entry.dailyWageSilver} Ag/day
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-[#71BD88]/18 text-[#9BDFAC] text-[11px] font-bold whitespace-nowrap shrink-0">
                          {entry.title}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className={hintCls}>No living adult colonists available to assign professions.</p>
                )}
              </div>

              {/* Daily Wage Silver Policy (- / +) */}
              <div className={subCardCls} data-testid="market-wage-controls">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#F5EFE5]">Daily Wage Silver</div>
                    <div className="text-[11px] text-[#AEC0C1]">
                      Treasury: <strong className="text-[#FFCA80] rf-nums">{depthVm.jobsAndMarket.treasurySilver} Ag</strong> ·{' '}
                      <span className={depthVm.jobsAndMarket.pricedOutRisk ? 'text-[#F08076] font-bold' : 'text-[#9BDFAC]'}>
                        {depthVm.jobsAndMarket.affordabilityLabel}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-testid="market-wage-dec-btn"
                      aria-label="Decrease daily wage"
                      disabled={!depthVm.jobsAndMarket.canDecreaseWage}
                      onClick={() => {
                        const res = adjustDailyWageAction(s, -1);
                        notifyMarket(res.message, res.ok);
                      }}
                      className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl border text-xs font-bold flex items-center justify-center transition rim-btn-steel border-white/15 text-[#F1EDE2] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                    >
                      <Minus size={14} aria-hidden="true" />
                    </button>
                    <span
                      data-testid="market-daily-wage-value"
                      className="px-2.5 py-1 rounded-lg bg-[#162125] text-xs font-bold text-[#FFCA80] rf-nums whitespace-nowrap"
                    >
                      {depthVm.jobsAndMarket.dailyWageSilver} Ag/day
                    </span>
                    <button
                      type="button"
                      data-testid="market-wage-inc-btn"
                      aria-label="Increase daily wage"
                      disabled={!depthVm.jobsAndMarket.canIncreaseWage}
                      onClick={() => {
                        const res = adjustDailyWageAction(s, 1);
                        notifyMarket(res.message, res.ok);
                      }}
                      className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl border text-xs font-bold flex items-center justify-center transition rim-btn-steel border-white/15 text-[#F1EDE2] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                    >
                      <Plus size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {depthVm.jobsAndMarket.wageWarning && (
                  <p className="text-[11px] text-[#F08076] font-semibold" data-testid="market-wage-warning">
                    {depthVm.jobsAndMarket.wageWarning}
                  </p>
                )}
              </div>

              {/* Domestic Meal / Ale / Cloth / Medicine Prices (- / +) */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-[#F5EFE5]">Domestic Market Prices</div>
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 gap-1.5"
                  data-testid="market-domestic-prices"
                >
                  {depthVm.jobsAndMarket.domesticGoods.map((g) => (
                    <div key={g.good} className={subCardCls}>
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#F5EFE5] truncate">{g.label}</div>
                          <div className="text-[10px] text-[#AEC0C1] rf-nums">
                            {g.ratioPct}% of {g.externalBasePrice} Ag base
                            {g.speculationRisk ? ' · Smuggler Risk!' : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            data-testid={`market-price-dec-${g.good}`}
                            aria-label={`Decrease ${g.label} price`}
                            disabled={!g.canDecrease}
                            onClick={() => {
                              const res = adjustDomesticPriceAction(s, g.good, -1);
                              notifyMarket(res.message, res.ok);
                            }}
                            className="min-h-[44px] min-w-[44px] px-2 rounded-xl border text-xs font-bold flex items-center justify-center transition rim-btn-steel border-white/15 text-[#F1EDE2] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                          >
                            <Minus size={14} aria-hidden="true" />
                          </button>
                          <span
                            data-testid={`market-price-value-${g.good}`}
                            className={
                              'min-w-[44px] text-center text-xs font-bold rf-nums ' +
                              (g.speculationRisk ? 'text-[#F08076]' : 'text-[#FFCA80]')
                            }
                          >
                            {g.price} Ag
                          </span>
                          <button
                            type="button"
                            data-testid={`market-price-inc-${g.good}`}
                            aria-label={`Increase ${g.label} price`}
                            disabled={!g.canIncrease}
                            onClick={() => {
                              const res = adjustDomesticPriceAction(s, g.good, 1);
                              notifyMarket(res.message, res.ok);
                            }}
                            className="min-h-[44px] min-w-[44px] px-2 rounded-xl border text-xs font-bold flex items-center justify-center transition rim-btn-steel border-white/15 text-[#F1EDE2] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                          >
                            <Plus size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* External Speculation Warning Banner */}
              {depthVm.jobsAndMarket.speculationWarning && (
                <div
                  role="alert"
                  data-testid="market-speculation-warning"
                  className="rounded-xl bg-[#F08076]/14 border border-[#F08076]/50 px-3 py-2 text-xs text-[#F5EFE5] flex items-start gap-2"
                >
                  <AlertTriangle size={15} className="text-[#F08076] shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="min-w-0 break-words">{depthVm.jobsAndMarket.speculationWarning}</span>
                </div>
              )}

              {/* Commodity Market Cap Bars */}
              <div className="space-y-1.5" data-testid="market-cap-bars">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                  <span className="font-bold text-[#F5EFE5]">Regional Commodity Market Caps</span>
                  <span className="text-[11px] text-[#AEC0C1]">Oversupply lowers export price to 38%</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {depthVm.jobsAndMarket.commodityCaps.map((cap) => (
                    <div key={cap.commodity} className="rounded-lg bg-[#11191C]/80 border border-white/10 p-2 space-y-1">
                      <div className="flex items-center justify-between gap-1 text-[11px] rf-nums">
                        <span className="font-bold text-[#F1EDE2] truncate">{cap.label}</span>
                        <span className={cap.oversupplied ? 'text-[#F49766] font-bold' : 'text-[#9BDFAC] font-bold'}>
                          {cap.exportMultiplierPct}%
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={`${cap.label} market saturation`}
                        aria-valuenow={cap.capFillPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="w-full h-1.5 rounded-full bg-[#1C2A2F] overflow-hidden"
                      >
                        <div
                          className={'h-full rounded-full ' + (cap.oversupplied ? 'bg-[#F49766]' : 'bg-[#65B5CE]')}
                          style={{ width: `${cap.capFillPct}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-[#AEC0C1] rf-nums">
                        Sat {cap.saturationPct}% · Cap {cap.capUnits}u
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Captive Extended-Shift Guard Ratio Readout */}
              <div className={subCardCls} data-testid="captive-labor-guard-readout">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-[#F5EFE5] flex items-center gap-1.5">
                    <Shield size={14} className="text-[#65B5CE]" aria-hidden="true" />
                    Captive Extended-Shift Guard Ratio
                  </span>
                  <span
                    className={
                      'px-2 py-0.5 rounded text-[10px] font-bold rf-nums whitespace-nowrap shrink-0 ' +
                      (depthVm.jobsAndMarket.captiveLabor.underGuarded
                        ? 'bg-[#F08076]/20 text-[#F08076]'
                        : 'bg-[#71BD88]/20 text-[#9BDFAC]')
                    }
                  >
                    Guards {depthVm.jobsAndMarket.captiveLabor.activeGuardsCount}/
                    {depthVm.jobsAndMarket.captiveLabor.requiredGuardsCount} ·{' '}
                    {depthVm.jobsAndMarket.captiveLabor.eventLabel}
                  </span>
                </div>
                <div className="text-[11px] text-[#AEC0C1] rf-nums">
                  {depthVm.jobsAndMarket.captiveLabor.shiftWindowLabel} (+
                  {depthVm.jobsAndMarket.captiveLabor.extraOutputPct}% output) · Captives:{' '}
                  <strong className="text-[#F1EDE2]">{depthVm.jobsAndMarket.captiveLabor.captivesCount}</strong> ·
                  Revolt Risk:{' '}
                  <strong className={depthVm.jobsAndMarket.captiveLabor.underGuarded ? 'text-[#F08076]' : 'text-[#9BDFAC]'}>
                    {depthVm.jobsAndMarket.captiveLabor.revoltRiskPct}%
                  </strong>
                </div>
                <p className={hintCls}>{depthVm.jobsAndMarket.captiveLabor.summary}</p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* CARD C: MEDICAL BED REST & PROSTHETICS / BIONICS CLINIC           */}
      {/* ================================================================= */}
      {showClinic && (
        <section className={cardCls} data-testid="bionics-clinic-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={headingCls}>
              <Stethoscope size={18} aria-hidden="true" /> Medical Bed Rest &amp; Bionics Clinic
            </h3>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                data-testid="clinic-era-pill"
                className={`${pillCls} whitespace-nowrap shrink-0`}
              >
                {depthVm.clinic.techEraLabel} · {depthVm.clinic.totalImplantStock} Stock
              </span>
              <button
                type="button"
                aria-expanded={clinicOpen}
                aria-label={clinicOpen ? 'Collapse Bionics Clinic card' : 'Expand Bionics Clinic card'}
                onClick={() => setClinicOpen((v) => !v)}
                className="min-h-[44px] min-w-[44px] px-2 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center shrink-0"
              >
                {clinicOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>

          {clinicFeedback && (
            <div
              role="status"
              data-testid="clinic-feedback-banner"
              className="rounded-xl bg-[#18282C] border border-[#71BD88]/45 px-3 py-2 text-xs font-semibold text-[#F1EDE2] flex items-center justify-between gap-2"
            >
              <span className="min-w-0 break-words">{clinicFeedback}</span>
              <button
                type="button"
                onClick={() => setClinicFeedback(null)}
                className="min-h-[44px] px-2.5 rounded-lg rim-btn-steel text-xs font-bold whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {clinicOpen && (
            <div className="space-y-2.5">
              {/* Clinic Readiness & Surgical Materials KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs rf-nums">
                <div className={subCardCls}>
                  <div className="text-[11px] text-[#AEC0C1]">Beds / Ward</div>
                  <div className="font-bold text-[#9BDFAC]">
                    {depthVm.clinic.hospitalBedCount} Med · {depthVm.clinic.normalBedCount} Bed
                  </div>
                </div>
                <div className={subCardCls}>
                  <div className="text-[11px] text-[#AEC0C1]">Lead Surgeon</div>
                  <div className="font-bold text-[#A1DCEB] truncate">
                    {depthVm.clinic.bestDoctorName ? `Med ${depthVm.clinic.bestDoctorSkill}` : 'None'}
                  </div>
                </div>
                <div className={subCardCls}>
                  <div className="text-[11px] text-[#AEC0C1]">Med / Comp</div>
                  <div className="font-bold text-[#FFCA80]">
                    {depthVm.clinic.medicineStock} Med · {depthVm.clinic.componentStock} Comp
                  </div>
                </div>
                <div className={subCardCls}>
                  <div className="text-[11px] text-[#AEC0C1]">Wood / Steel</div>
                  <div className="font-bold text-[#F1EDE2]">
                    {depthVm.clinic.woodStock}W · {depthVm.clinic.steelStock}S
                  </div>
                </div>
              </div>

              {/* Mandatory Bed Rest & Missing Limb Patient Selector */}
              <div className="space-y-1.5" data-testid="bionics-patients-roster">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                  <span className="font-bold text-[#F5EFE5] flex items-center gap-1.5">
                    <HeartPulse size={14} className="text-[#F49766]" aria-hidden="true" />
                    Bed Rest &amp; Patient Limb Status
                  </span>
                  <span className="text-[11px] text-[#AEC0C1] rf-nums">
                    Bed Rest: {depthVm.clinic.bedRestCount} · Missing Limbs: {depthVm.clinic.missingLimbCount} · Bionics:{' '}
                    {depthVm.clinic.bionicColonistCount}
                  </span>
                </div>

                {depthVm.clinic.patients.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {depthVm.clinic.patients.map((patient) => {
                      const isSelected = patient.pawnId === activePatientId;
                      return (
                        <button
                          key={patient.pawnId}
                          type="button"
                          data-testid={`clinic-select-patient-${patient.pawnId}`}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedPatientId(patient.pawnId)}
                          className={
                            'min-h-[44px] p-2.5 rounded-xl border text-left transition space-y-1 ' +
                            (isSelected
                              ? 'bg-[#65B5CE]/16 border-[#65B5CE] text-[#F1EDE2]'
                              : 'bg-[#11191C]/80 border-white/10 text-[#DAE4E5] hover:border-white/25')
                          }
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <strong className="text-xs text-[#F5EFE5] truncate">{patient.name}</strong>
                            <span className="text-[10px] font-bold rf-nums text-[#A1DCEB] whitespace-nowrap">
                              HP {patient.hpPct}% · Move {patient.movePct}%
                            </span>
                          </div>
                          {patient.onBedRest && (
                            <div className="text-[11px] font-bold text-[#FFCA80] flex items-center gap-1">
                              <Activity size={12} aria-hidden="true" />
                              Mandatory Bed Rest: {patient.bedRestDaysRemaining}d ({patient.bedRestReason})
                            </div>
                          )}
                          {patient.missingLimbLabels.length > 0 && (
                            <div className="text-[11px] font-bold text-[#F08076]">
                              Missing: {patient.missingLimbLabels.join(', ')}
                            </div>
                          )}
                          {patient.installedImplantLabels.length > 0 && (
                            <div className="text-[11px] text-[#9BDFAC] break-words">
                              Implants: {patient.installedImplantLabels.join(', ')}
                            </div>
                          )}
                          {!patient.onBedRest &&
                            patient.missingLimbLabels.length === 0 &&
                            patient.installedImplantLabels.length === 0 && (
                              <div className="text-[11px] text-[#AEC0C1]">All limbs healthy (100%)</div>
                            )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className={hintCls}>No living colonists currently registered in the clinic.</p>
                )}
              </div>

              {/* 3-Tier Paid Prosthetics, Bionics & Neural AI Craft & Surgery Grid */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                  <span className="font-bold text-[#F5EFE5] flex items-center gap-1.5">
                    <Wrench size={14} className="text-[#E8AD55]" aria-hidden="true" />
                    3-Tier Prosthetics, Bionics &amp; Neural AI Surgery
                  </span>
                  {activePatient && (
                    <span className="text-[11px] text-[#A1DCEB] truncate">
                      Patient: <strong className="text-[#F1EDE2]">{activePatient.name}</strong>
                    </span>
                  )}
                </div>
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                  data-testid="bionics-implant-grid"
                >
                  {depthVm.clinic.implants.map((item) => {
                    const installEval = evaluateImplantInstallEligibility(s, activePatientId, item.id);
                    const effBadge =
                      item.researchBonusPct > 0
                        ? `+${item.researchBonusPct}% Research`
                        : `${item.efficiencyPct}% Efficiency`;
                    return (
                      <article
                        key={item.id}
                        data-testid={`implant-card-${item.id}`}
                        className={subCardCls}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <div className="min-w-0">
                            <strong className="text-xs text-[#F5EFE5] flex items-center gap-1">
                              {item.tierClass === 'neural' && (
                                <Brain size={13} className="text-[#D946EF] shrink-0" aria-hidden="true" />
                              )}
                              <span className="truncate">{item.name}</span>
                            </strong>
                            <div className="text-[10px] text-[#AEC0C1]">
                              {item.tierLabel} · {effBadge}
                            </div>
                          </div>
                          <span
                            data-testid={`implant-stock-${item.id}`}
                            className="px-2 py-0.5 rounded bg-[#162125] text-[#FFCA80] text-[10px] font-bold rf-nums whitespace-nowrap shrink-0"
                          >
                            Stock {item.stockCount}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#B3C7C8] rf-nums break-words">
                          Cost: <strong className="text-[#F1EDE2]">{item.costLabel}</strong>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            data-testid={`craft-implant-btn-${item.id}`}
                            disabled={!item.canCraft}
                            title={item.craftDisabledReason ?? `Craft ${item.name} (${item.costLabel})`}
                            onClick={() => {
                              const res = craftImplantAction(s, item.id);
                              notifyClinic(res.message, res.ok);
                            }}
                            className="min-h-[44px] px-2 py-1.5 rounded-xl border text-xs font-bold leading-tight text-center transition rim-btn-steel border-[#E8AD55]/50 text-[#F1EDE2] hover:border-[#E8AD55] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                          >
                            Craft
                          </button>
                          <button
                            type="button"
                            data-testid={`install-implant-btn-${item.id}`}
                            disabled={!installEval.canInstall}
                            title={
                              installEval.disabledReason ??
                              `Install ${item.shortLabel} on ${activePatient?.name ?? 'colonist'} (${installEval.successChancePct}% chance, -1 Medicine)`
                            }
                            onClick={() => {
                              if (!activePatientId) return;
                              const res = installImplantSurgeryAction(s, activePatientId, item.id);
                              notifyClinic(res.message, res.attempted);
                            }}
                            className="min-h-[44px] px-2 py-1.5 rounded-xl border text-xs font-bold leading-tight text-center transition bg-[#71BD88]/18 border-[#71BD88]/55 text-[#9BDFAC] hover:border-[#71BD88] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                          >
                            Install ({installEval.successChancePct}%)
                          </button>
                        </div>
                        {(item.craftDisabledReason || installEval.disabledReason) && (
                          <p className="text-[10px] text-slate-400 leading-snug break-words">
                            {item.craftDisabledReason ?? installEval.disabledReason}
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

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
