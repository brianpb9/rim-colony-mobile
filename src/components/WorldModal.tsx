import { TeachingRequest } from './TeachingRequest';
import { appliance } from '../game/ai/council';
import { leadership, residents } from '../game/world/leadership';
import { availableForAssignment } from '../game/character/journey';
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Coins,
  Compass,
  Cpu,
  Crosshair,
  Crown,
  Dices,
  Film,
  Flag,
  Flame,
  Footprints,
  Globe2,
  HeartHandshake,
  Landmark,
  Lightbulb,
  Lock,
  MapPin,
  Pause,
  Plane,
  Play,
  Radio,
  Rocket,
  RotateCcw,
  Route,
  ScrollText,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Ship,
  Skull,
  Sparkles,
  Stethoscope,
  Swords,
  Target,
  TrendingDown,
  TrendingUp,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { BASE_UNIT_PRICES, COLONY_EDICTS, SECONDS_PER_DAY, WEAPONS } from '../game/constants';
import { focusProject, requestPlan } from '../game/ai/projects';
import { handsFreeActive } from '../game/ai/living';
import {
  chooseExpeditionOption,
  enactColonyEdict,
  getAlienPhysicalGridSummary,
  getColonyPower,
  getModularShipChecklist,
  resolveColonistSuggestion,
  resolveOwedLifeOffer,
  sendWorldExpedition,
  startEchoWorldMigration, veteranBlock, veteranMedicine, migrationBlock,
} from '../game/engine';
import {
  BiomeType,
  EchoColonyRecord,
  Expedition,
  FactionId,
  FactionState,
  GameState,
  Pawn,
  ResourceType,
  SeasonType,
  SkillKey,
  WeaponType,
  WorldNode,
} from '../game/types';
import {
  createInitialFactions,
  createWorldNodes,
  ensureEchoStockpile,
  findEchoForNode,
  getArtisanContractInventoryCount,
  getExpeditionBriefingSummary,
  getExpeditionTravelEstimate,
  getInstalledRelicsSummary,
  getNextBiome,
  getOpenArtisanContracts,
  getRegionalMarketModifiers,
  getRelicLoreChronicle,
  installFrontierRelic,
  isRangedWeapon,
  REGIONAL_MARKET_COMMODITIES,
  type FrontierRelicId,
  type FrontierRelicInstallResult,
  type FrontierRelicLoreChronicle,
  type FrontierRelicModifiers,
  type RegionalMarketCommodity,
  type RegionalMarketEventId,
} from '../game/world/livingWorld';
import {
  ensureWorldCalendar,
  getEligibleEchoVeterans,
  getLocalColonyDay,
  getWorldSeasonAndYear,
  type WorldCalendarState,
  type WorldEraRecord,
} from '../game/world/worldCalendar';
import {
  buildEchoDynastySummary,
  ensureDynamicHistfigsAndCorridors,
  generatePreLandingWorldHistory,
  getAutonomousScoutingState,
  getWorldFrontlineEvents,
  loadMetaLegacyVault,
  negotiateEchoCityTreaty,
  requestFactionFavor,
  respondToFactionDemand,
  type CityPolicyId,
  type EchoCityProposalKind,
  type EchoCityStance,
  type FactionDemandResponseResult,
  type FactionDemandSpec,
  type FactionFavorKind,
  type FactionFavorRequestResult,
  type GeopoliticsLegacy17State,
  type HistfigStatus,
  type MetaLegacyVaultV1,
  type WorldFrontlineEvent,
  type WorldFrontlineEventKind,
} from '../game/world/geopoliticsLegacy17';
import {
  fulfillFactionCommission,
  generateFactionCommission,
  getActiveFactionCommissions,
  type FactionCommissionOrder,
} from '../game/world/economy';
import {
  authorizeOrbitalLaunch,
  evaluateFlightWeatherWindow,
  hasCoastalWaterfront,
  ORBITAL_STAGE_COSTS,
  type OrbitalLaunchReadiness,
  type OrbitalStage,
  type PilotRating,
  type TransportAndOrbit17State,
} from '../game/world/transportAndOrbit17';
import {
  evaluateStayAndProsperReadiness,
  startStayAndProsperPath,
  type CampaignEndingKind,
  type SettlementEndingsState,
} from '../game/world/settlementEndings';
import {
  ALLIED_AID_COOLDOWN_DAYS,
  ALLIED_AID_GOODWILL_COST,
  ALLIED_AID_MIN_GOODWILL,
  DIPLOMATIC_GIFT_COOLDOWN_DAYS,
  dispatchDiplomaticGift,
  getActiveRaidAttackers,
  isAlliedRanger,
  MAX_DIPLOMATIC_GIFT_GOODWILL_GAIN,
  requestAlliedAid,
  type DiplomaticGiftResource,
  type WorldDiplomacyState,
} from '../game/world/world';
import {
  createActiveWorldExpedition,
  generateGrandWorldMap,
  getWorldFactionById,
  getWorldRegionById,
  getWorldSettlementById,
  stepGrandWorldTurn,
  TREATY_STATUS_LABELS,
  WORLD_ARCHETYPE_LABELS,
  type ActiveWorldExpedition,
  type GrandWorldMapState,
  type WorldPower,
  type WorldSettlement,
} from '../game/systems/grandWorldMap';
import {
  createMapSwitchState,
  enterTacticalAssaultMap,
  MAX_COMPLETED_RAID_HISTORY,
  MAX_STRIKE_FORCE_SIZE,
  prepareOffensiveRaidParty,
  RAID_TRAVEL_MODES,
  RAID_WEAPON_STATS,
  returnToHomeColonyFromAssault,
  type AssaultExtractionResult,
  type AssaultStrategy,
  type CompactRaidHistoryEntry,
  type MapSwitchState,
  type OffensiveRaidParty,
  type RaidPreparationRequirements,
  type RaidProvisions,
  type RaidTargetArchetype,
  type RaidTravelMode,
  type RaidWeaponId,
  type StrikeForceMemberInput,
  type TacticalAssaultState,
  type TargetSettlementSpec,
} from '../game/systems/offensiveRaidMap';
import {
  createInitialNorlandCourtCombatState,
  hashNorlandSalt,
  launchShadowOperation,
  mixNorlandSeed,
  SHADOW_OP_COSTS,
  type KnowledgeBook,
  type NorlandCourtCombatState,
  type ShadowOpKind,
  type ShadowOpResult,
} from '../game/systems/norlandCourtCombat';
import {
  BLACK_MARKET_CATALOG,
  createInitialEmergentSandboxState,
  purchaseBlackMarketOffer,
  refreshBlackMarketCove,
  resolveNemesisEncounter,
  stepExiledNemeses,
  type AiSchismStage,
  type ContrabandCategory,
  type EmergentResourceBag,
  type EmergentSandboxState,
  type ExileCause,
  type NemesisArcKind,
  type NemesisEncounterAction,
  type NemesisProstheticId,
  type NemesisScarId,
  type NemesisStatus,
} from '../game/systems/emergentSandboxEvents';
import {
  addFederationMember,
  buildFederationAiMindDigest,
  computeConvoyTransitDays,
  computeFederationTotalInventory,
  createInitialFederationState,
  DIPLOMATIC_ENVOY_MEAL_COST,
  DIPLOMATIC_ENVOY_SILVER_COST,
  dispatchTradeConvoy,
  FEDERATION_RESOURCE_IDS,
  formatManifestPlainEnglish,
  getManifestSilverValue,
  getMemberById,
  getMemberVoteWeight,
  getSharedDefensePower,
  hasSufficientStockpile,
  holdFederationCouncilVote,
  launchCoalitionRaid,
  RESOURCE_LABELS,
  resolveSecessionCrisis,
  SECESSION_LOYALTY_THRESHOLD,
  SECESSION_TAX_RELIEF_MIN_VALUE,
  type CoalitionRaid,
  type CoalitionRaidStatus,
  type ColonyKind,
  type ColonySpecialty,
  type CouncilProposalKind,
  type CouncilVoteChoice,
  type FederationResourceId,
  type FederationState,
  type MemberColony,
  type MemberStatus,
  type ResourceManifest,
  type RivalKingdomArchetype,
  type RivalKingdomTarget,
  type SecessionResolutionMethod,
  type SecessionTriggerReason,
} from '../game/systems/multiColonyFederation';
import {
  ANOMALY_ENTITY_CATALOG,
  ANOMALY_ENTITY_IDS,
  calculateCellContainmentMetrics,
  calculateExpeditionTripDays,
  calculateGravshipFuelCost,
  createInitialAnomalyOdysseyState,
  DARK_RESEARCH_CATALOG,
  getGravshipSpecs,
  getTotalAnomalyOdysseyPowerDrawW,
  GRAVSHIP_MAX_MODULE_TIER,
  GRAVSHIP_MEALS_PER_CREW_PER_DAY,
  GRAVSHIP_MIN_LAUNCH_HULL_PCT,
  GRAVSHIP_MODULE_CATALOG,
  GRAVSHIP_MODULE_IDS,
  launchGravshipExpedition,
  MONOLITH_LEVEL_SPECS,
  MONOLITH_MAX_LEVEL,
  ODYSSEY_LANDMARK_CATALOG,
  ODYSSEY_LANDMARK_IDS,
  POWER_LOSS_ESCAPE_SPIKE_PCT,
  type AnomalyEntityId,
  type AnomalyOdysseyState,
  type ColonyResourceMap,
  type ExpeditionOutcome,
  type FrontierResourceKey,
  type GravshipCrewMember,
  type GravshipModuleId,
  type OdysseyLandmarkId,
} from '../game/systems/anomalyOdysseyFrontier';
import {
  analyzeColonyWeaknesses,
  assaultSiegeCamp,
  createInitialStrategicSiegeState,
  ENEMY_MORTAR_SHELL_INTERVAL_SEC,
  getUnlockedRaidArchetypes,
  resolveColonyCounterBattery,
  STRATEGIC_RAID_ARCHETYPE_CATALOG,
  STRATEGIC_RAID_ARCHETYPE_IDS,
  type ColonyInteriorTarget,
  type ColonyPerimeterWall,
  type ColonyShieldBeltWearer,
  type ColonyTacticalSnapshot,
  type ColonyTurretSensor,
  type SiegeCampStatus,
  type SiegeFlank,
  type SiegeShellKind,
  type StrategicRaidArchetypeId,
  type StrategicRaidPhase,
  type StrategicSiegeState,
} from '../game/systems/strategicSiegeAi';
import {
  CLIMATE_TRADE_SHOCK_CATALOG,
  createMaritimeTradePoliticsState,
  deserializeMaritimeTradePoliticsState,
  DIPLOMATIC_STANCE_LABELS,
  executeMaritimeTrade,
  FEDERATION_FACTION_IDS,
  FEDERATION_FACTION_LABELS,
  getCommodityQuote,
  MARITIME_COMMODITY_CATALOG,
  MARITIME_COMMODITY_IDS,
  resolveVikingParley,
  type ClimateTradeShockId,
  type ColonyMaritimeInventory,
  type DiplomaticStance,
  type FederationFactionId,
  type MaritimeCommodityId,
  type MaritimeTradePoliticsState,
  type SpeculationAlertLevel,
  type VikingParleyChoice,
} from '../game/systems/maritimeTradePolitics';
import {
  computeProactiveReinforceCost,
  createColonySupplyPool,
  createOffworldMigrationState,
  DAUGHTER_COLONY_CATALOG,
  DAUGHTER_COLONY_SPECIALIZATIONS,
  DEFAULT_HOME_PLANET_NAME,
  deserializeOffworldMigration,
  evaluateOffworldLaunchReadiness,
  executeOffworldPlanetMigration,
  EXOPLANET_CATALOG,
  EXOPLANET_IDS,
  formatPlainAlienBlueprintName,
  foundDaughterColony,
  getOffworldMigrationSummary,
  MAX_ACTIVE_DAUGHTER_COLONIES,
  MAX_CARRYOVER_ANDROIDS,
  MAX_CARRYOVER_BLUEPRINTS,
  MAX_CARRYOVER_BOOKS,
  MAX_CARRYOVER_FOUNDERS,
  MAX_DAUGHTER_COLONY_TIER,
  MIN_DAUGHTER_COLONY_FOUND_DAY,
  OFFWORLD_MIGRATION_SAVE_VERSION,
  OFFWORLD_RESOURCE_KEYS,
  OFFWORLD_RESOURCE_LABELS,
  reinforceDaughterColonyDefense,
  serializeOffworldMigration,
  upgradeDaughterColony,
  type AlienTechLaunchContext,
  type CivilizationEraLabel,
  type ColonySupplyPool,
  type DaughterColonyRecord,
  type DaughterColonySpecialization,
  type DaughterColonyStatus,
  type DaughterColonyTier,
  type DaughterFounderInput,
  type ExoplanetId,
  type InterstellarLegacyRecord,
  type LaunchVesselMode,
  type ModularStarshipStatus,
  type NewWorldSeedManifest,
  type OffworldAndroidManifestEntry,
  type OffworldFounderManifestEntry,
  type OffworldKnowledgeBookEntry,
  type OffworldLaunchManifest,
  type OffworldLaunchReadiness,
  type OffworldMigrationState,
  type OffworldResourceKey,
  type SupplyCostManifest,
} from '../game/systems/offworldMigration';
import {
  ALIEN_BLUEPRINT_CATALOG,
  createAlienTechAscensionState,
  deserializeAlienTechAscension,
  type AlienBlueprintId,
  type AlienTechAscensionState,
} from '../game/systems/alienTechAscension';
import {
  BLOC_KIND_LABELS,
  computeCounterCoalitionCost,
  computeCounterMissionaryCost,
  computePeaceSummitCost,
  convenePeaceSummit,
  COUNTER_COALITION_MIN_RELATION,
  createGeopoliticsSupplyPool,
  createRivalGeopoliticsState,
  deserializeRivalGeopolitics,
  DIPLOMATIC_STANCE_LABELS as RIVAL_DIPLOMATIC_STANCE_LABELS,
  dispatchCounterMissionary,
  forgeCounterCoalition,
  GEOPOLITICS_RESOURCE_KEYS,
  GEOPOLITICS_RESOURCE_LABELS,
  getRivalGeopoliticsSummary,
  PEACE_SUMMIT_COOLDOWN_DAYS,
  resolveCrusadeUltimatum,
  RIVAL_EMPIRE_CATALOG,
  RIVAL_GEOPOLITICS_MAX_SAVE_BYTES,
  RIVAL_GEOPOLITICS_SAVE_VERSION,
  serializeRivalGeopolitics,
  type ActiveCrusadeRaidAlert,
  type CrusadeUltimatumChoice,
  type DiplomaticStance as RivalDiplomaticStance,
  type GeopoliticalBlocKind,
  type GeopoliticsActionCode,
  type GeopoliticsResourceKey,
  type GeopoliticsSupplyPool,
  type MissionaryResponseMode,
  type RivalEmpireId,
  type RivalGeopoliticsState,
  type SupplyCostManifest as GeopoliticsSupplyCostManifest,
  type SupplyShortfall as GeopoliticsSupplyShortfall,
} from '../game/systems/rivalGeopolitics';
import {
  ANIMAL_SPECIES_CATALOG,
  ANIMAL_TRAINING_CATALOG,
  BASE_CARAVAN_TILES_PER_DAY,
  CARAVAN_STATUS_LABELS,
  CLIMATE_HAZARD_CATALOG,
  COLONIST_MEALS_PER_DAY,
  COMPONENT_WEIGHT_KG,
  DEFAULT_OUTDOOR_TEMP_C,
  MAX_ACTIVE_CARAVANS,
  MEAL_WEIGHT_KG,
  SILVER_WEIGHT_KG,
  TRADE_GOOD_CATALOG,
  WORLD_QUEST_CATALOG,
  WORLD_QUEST_STATUS_LABELS,
  computeCaravanCarryCapacityKg,
  computeEffectiveOutdoorEnvironment,
  createAgriTamingCaravanState,
  deserializeAgriTamingFromSave,
  dispatchWorldCaravan,
  getAgriTamingCaravanDigest,
  resolveWorldQuest,
  sanitizePlainEnglishLabel,
  serializeAgriTamingForSave,
  type AgriTamingCaravanState,
  type AnimalSpeciesId,
  type CaravanStatus,
  type ClimateHazardId,
  type ColonyAnimal,
  type TradeGoodId,
  type WorldCaravan,
  type WorldQuest,
  type WorldQuestStatus,
  type WorldQuestType,
} from '../game/systems/rimworldAgriTamingCaravans';
import type { GrandWorldExpeditionPlanOption } from './GrandWorldMapCanvas';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import { projectLine } from './ColonyPlans';
import { RESOURCE_META, ResourceIcon } from './ResourceIcon';

const LazyGrandWorldMapCanvas = lazy(() =>
  import('./GrandWorldMapCanvas').then((m) => ({ default: m.GrandWorldMapCanvas }))
);

const LazyTacticalAssaultView = lazy(() =>
  import('./TacticalAssaultView').then((m) => ({ default: m.TacticalAssaultView }))
);

export type WorldTab = 'atlas' | 'map' | 'factions' | 'politics' | 'geopolitics' | 'legacy';

export interface WorldModalProps {
  state: GameState;
  initialTab?: WorldTab;
  onClose: () => void;
  onMutate: () => void;
  onPlans: () => void;
  onMigrateEcho: (newState: GameState) => void;
  onEnterExoplanetWorld?: (manifest: NewWorldSeedManifest) => void | Promise<void>;
  initialPendingLaunchManifest?: NewWorldSeedManifest | null;
  autoEnterOnLaunch?: boolean;
}

export interface OrbitalProgramStageView {
  id: 'prototype' | 'static_test' | 'flight_production' | 'crew_training' | 'player_launch_decision';
  label: string;
  completed: boolean;
  current: boolean;
  detail: string;
}

export interface EndingBranchPrerequisiteView {
  label: string;
  met: boolean;
  detail: string;
}

export interface EndingBranchView {
  id: 'stay_and_prosper' | 'migrate_frontier' | 'leave_world';
  title: string;
  subtitle: string;
  ready: boolean;
  active: boolean;
  completed: boolean;
  progressPercent: number;
  prerequisites: EndingBranchPrerequisiteView[];
  unmetRequirements: string[];
  note: string;
}

export interface WorldGeopoliticsViewModel {
  colonyName: string;
  calendar: {
    worldDay: number;
    localColonyDay: number;
    year: number;
    season: SeasonType;
    dayInSeason: number;
    migrationCount: number;
    eraHistory: WorldEraRecord[];
  };
  preLandingHistory: {
    generated: boolean;
    eraSpanYears: number;
    regionalStateSummary: string;
    figures: Array<{
      id: string;
      name: string;
      eraYear: number;
      role: string;
      factionOrigin: string;
      deed: string;
      legacyEffect: string;
    }>;
    conflicts: Array<{
      id: string;
      name: string;
      eraYear: number;
      belligerents: [string, string];
      outcome: string;
      scarOnSite: string;
      unresolvedTension: number;
    }>;
    settlementOrigins: Array<{
      siteId: string;
      siteName: string;
      foundedYear: number;
      originKind: string;
      currentConditionExplanation: string;
    }>;
  };
  seasonalGuests: {
    stayingCount: number;
    totalCount: number;
    guests: Array<{
      id: string;
      name: string;
      originFactionId: string;
      skill: SkillKey;
      skillLevel: number;
      daysStayed: number;
      seasonLengthDays: number;
      hospitalityScore: number;
      silverPaid: number;
      status: string;
      returnOutcomeNote: string | null;
    }>;
  };
  autonomousCities: Array<{
    cityId: string;
    cityName: string;
    factionId: string;
    leaderName: string;
    leaderTitle: string;
    leaderTrait: string;
    leaderApproval: number;
    policy: CityPolicyId;
    policyLabel: string;
    prosperity: number;
    unrest: number;
    turnoverCount: number;
  }>;
  corridors: Array<{
    corridorId: string;
    name: string;
    controllingFactionId: string;
    safetyScore: number;
    crimeIndex: number;
    priceIndexMultiplier: number;
    priceLabel: string;
    recentUpheavalSummary: string | null;
  }>;
  diplomaticPulse: {
    coalitionsCount: number;
    eyewitnessIntelCount: number;
    governanceStatus: 'balanced' | 'strained' | 'overextended';
  };
  transportAndOrbit: {
    maritime: {
      hasWaterfront: boolean;
      waterTileCount: number;
      shipyardBuilt: boolean;
      berthCapacity: number;
      vessels: Array<{
        id: string;
        name: string;
        vesselClass: string;
        status: string;
        hullHp: number;
        maxHullHp: number;
        voyagesCompleted: number;
      }>;
      activeVoyagesCount: number;
      pendingQuarantineCount: number;
      seedVaultKinds: number;
      latestIslandNews: string | null;
    };
    aviation: {
      airfieldBuilt: boolean;
      runwayIntegrity: number;
      hangarSlots: number;
      fuelStock: number;
      totalFuelRefined: number;
      weatherWindowOpen: boolean;
      weatherBlockingReason: string | null;
      aircraft: Array<{
        id: string;
        callsign: string;
        model: string;
        stage: string;
        flightsCompleted: number;
        inFlight: boolean;
      }>;
      pilots: Array<{
        pawnId: string;
        pawnName: string;
        rating: PilotRating;
        flightHours: number;
        missionsFlown: number;
      }>;
      activeMissionsCount: number;
      evacuationsCompleted: number;
    };
    orbital: {
      currentStage: OrbitalStage;
      launchReadiness: OrbitalLaunchReadiness;
      stages: OrbitalProgramStageView[];
      completedWorkStages: number;
      certifiedCrewCount: number;
      certifiedCrewNames: string[];
      propellantLoaded: number;
      propellantRequired: number;
      staticTestsCount: number;
      autoLaunchBlockedCount: number;
      playerConfirmationRequired: true;
      awaitingPlayerDecision: boolean;
      canConfirmLaunch: boolean;
      launchBlockers: string[];
    };
  };
  endings: {
    branches: [EndingBranchView, EndingBranchView, EndingBranchView];
    stayProsperDilemmasResolved: number;
    stayProsperCharterTags: string[];
    pendingPowerSplit: boolean;
    pendingBoardingCount: number;
    finalEpilogue: {
      endingKind: CampaignEndingKind;
      title: string;
      subtitle: string;
      summary: string;
    } | null;
  };
}

type StateWithWorldDepth = GameState & {
  worldCalendar?: WorldCalendarState;
  geopoliticsLegacy17?: GeopoliticsLegacy17State;
  transportOrbit17?: TransportAndOrbit17State;
  settlementEndings?: SettlementEndingsState;
};

const CITY_POLICY_LABELS: Record<CityPolicyId, string> = {
  open_trade: 'Open Trade',
  protectionist_tariffs: 'Protectionist Tariffs',
  martial_conscription: 'Martial Conscription',
  humanitarian_relief: 'Humanitarian Relief',
  isolationist_quarantine: 'Isolationist Quarantine',
};

const PILOT_RATING_RANK: Record<PilotRating, number> = {
  untrained: 0,
  trainee: 1,
  certified: 2,
  instrument_rated: 3,
};

function safeResolveWorldCalendar(state: StateWithWorldDepth): {
  worldDay: number;
  localColonyDay: number;
  migrationCount: number;
  eraHistory: WorldEraRecord[];
} {
  const localColonyDay = getLocalColonyDay(state);
  try {
    const existing = state.worldCalendar;
    const clone: StateWithWorldDepth = {
      ...state,
      day: localColonyDay,
      echoColonies: Array.isArray(state.echoColonies) ? state.echoColonies : [],
      worldCalendar: existing
        ? { ...existing, history: Array.isArray(existing.history) ? [...existing.history] : [] }
        : undefined,
    };
    const cal = ensureWorldCalendar(clone);
    return {
      worldDay: cal.worldDay,
      localColonyDay,
      migrationCount: cal.migrationCount,
      eraHistory: [...cal.history],
    };
  } catch {
    return {
      worldDay: localColonyDay,
      localColonyDay,
      migrationCount: Array.isArray(state.echoColonies) ? state.echoColonies.length : 0,
      eraHistory: [],
    };
  }
}

/**
 * Pure view-model builder for the World Geopolitics & Legacy tab inside WorldModal.
 * Surfaces shared world calendar, pre-landing history, seasonal guests, autonomous cities,
 * regional corridors, sea/air/5-stage orbital program (strict player launch gate),
 * and the 3-branch campaign endings with zero mutations on fresh or legacy saves.
 */
export function buildWorldGeopoliticsViewModel(state: GameState): WorldGeopoliticsViewModel {
  const s = state as StateWithWorldDepth;
  const colonyName = s.colonyName || 'Frontier Camp';
  const safePawns = Array.isArray(s.pawns) ? s.pawns : [];
  const safeTiles = Array.isArray(s.tiles) ? s.tiles : [];
  const safeEchoes = Array.isArray(s.echoColonies) ? s.echoColonies : [];
  const safeResources = s.resources ?? {
    wood: 0,
    steel: 0,
    stone: 0,
    raw_food: 0,
    meal: 0,
    medicine: 0,
    silver: 0,
  };
  const safeResearch = s.research ?? { current: null, progress: {}, unlocked: {} };
  const safeWeather = s.weather ?? { type: 'clear' as const, endsAt: 0 };

  // 1. Shared World Calendar & Pre-Landing Regional History
  const cal = safeResolveWorldCalendar(s);
  const seasonInfo = getWorldSeasonAndYear(cal.worldDay);
  const geo = s.geopoliticsLegacy17?.version === 1 ? s.geopoliticsLegacy17 : undefined;
  const preHist = geo?.preLandingHistory ?? null;

  const preLandingHistory = preHist
    ? {
        generated: true,
        eraSpanYears: preHist.eraSpanYears,
        regionalStateSummary: preHist.regionalStateSummary,
        figures: (preHist.figures ?? []).slice(0, 4).map((f) => ({
          id: f.id,
          name: f.name,
          eraYear: f.eraYear,
          role: f.role.replace(/_/g, ' '),
          factionOrigin: f.factionOrigin,
          deed: f.deed,
          legacyEffect: f.legacyEffect,
        })),
        conflicts: (preHist.conflicts ?? []).slice(0, 3).map((c) => ({
          id: c.id,
          name: c.name,
          eraYear: c.eraYear,
          belligerents: c.belligerents,
          outcome: c.outcome,
          scarOnSite: c.scarOnSite,
          unresolvedTension: Math.round(c.unresolvedTension),
        })),
        settlementOrigins: (preHist.settlementOrigins ?? []).slice(0, 3).map((o) => ({
          siteId: o.siteId,
          siteName: o.siteName,
          foundedYear: o.foundedYear,
          originKind: o.originKind.replace(/_/g, ' '),
          currentConditionExplanation: o.currentConditionExplanation,
        })),
      }
    : {
        generated: false,
        eraSpanYears: 0,
        regionalStateSummary:
          'Regional pre-landing chronicle has not been surveyed yet. Survey the chronicle to trace prior founders, conflicts, and site origins.',
        figures: [],
        conflicts: [],
        settlementOrigins: [],
      };

  // 2. Seasonal Guests, Autonomous Distant Cities & Corridors
  const rawGuests = geo?.lodgingGuests ?? [];
  const seasonalGuests = {
    stayingCount: rawGuests.filter((g) => g.status === 'staying').length,
    totalCount: rawGuests.length,
    guests: rawGuests.slice(0, 6).map((g) => ({
      id: g.id,
      name: g.name,
      originFactionId: g.originFactionId,
      skill: g.skill,
      skillLevel: g.skillLevel,
      daysStayed: g.daysStayed,
      seasonLengthDays: g.seasonLengthDays,
      hospitalityScore: Math.round(g.hospitalityScore),
      silverPaid: Math.round(g.silverPaid),
      status: g.status.replace(/_/g, ' '),
      returnOutcomeNote: g.returnOutcomeNote ?? null,
    })),
  };

  const autonomousCities = (geo?.autonomousCities ?? []).slice(0, 6).map((c) => ({
    cityId: c.cityId,
    cityName: c.cityName,
    factionId: c.factionId,
    leaderName: c.leader.name,
    leaderTitle: c.leader.title,
    leaderTrait: c.leader.trait,
    leaderApproval: Math.round(c.leader.approval),
    policy: c.policy,
    policyLabel: CITY_POLICY_LABELS[c.policy] ?? c.policy,
    prosperity: Math.round(c.prosperity),
    unrest: Math.round(c.unrest),
    turnoverCount: c.leadershipHistory?.length ?? 0,
  }));

  const corridors = (geo?.corridors ?? []).slice(0, 6).map((cor) => {
    const mult = Number.isFinite(cor.priceIndexMultiplier) ? cor.priceIndexMultiplier : 1;
    const latestUpheaval = cor.recentUpheavals?.[cor.recentUpheavals.length - 1] ?? null;
    return {
      corridorId: cor.corridorId,
      name: cor.name,
      controllingFactionId: cor.controllingFactionId,
      safetyScore: Math.round(cor.safetyScore),
      crimeIndex: Math.round(cor.crimeIndex),
      priceIndexMultiplier: Number(mult.toFixed(2)),
      priceLabel: `${mult.toFixed(2)}x`,
      recentUpheavalSummary: latestUpheaval ? `Day ${latestUpheaval.worldDay}: ${latestUpheaval.summary}` : null,
    };
  });

  // 3. Sea, Air & 5-Stage Orbital Program
  const to = s.transportOrbit17?.version === 1 ? s.transportOrbit17 : undefined;
  const waterfront =
    safeTiles.length > 0 && (s.width ?? 0) > 0 && (s.height ?? 0) > 0
      ? hasCoastalWaterfront(s)
      : { available: false, waterTileCount: 0 };

  const rawVessels = to?.maritime?.vessels ?? [];
  const rawVoyages = to?.maritime?.voyages ?? [];
  const maritime = {
    hasWaterfront: waterfront.available,
    waterTileCount: waterfront.waterTileCount,
    shipyardBuilt: Boolean(to?.maritime?.shipyard),
    berthCapacity: to?.maritime?.shipyard?.berthCapacity ?? 0,
    vessels: rawVessels.map((v) => ({
      id: v.id,
      name: v.name,
      vesselClass: v.vesselClass.replace(/_/g, ' '),
      status: v.status.replace(/_/g, ' '),
      hullHp: Math.round(v.hullHp),
      maxHullHp: Math.round(v.maxHullHp),
      voyagesCompleted: v.voyagesCompleted,
    })),
    activeVoyagesCount: rawVoyages.filter((v) => v.status === 'at_sea').length,
    pendingQuarantineCount: rawVoyages.filter((v) => v.status === 'quarantine_pending').length,
    seedVaultKinds: Object.values(to?.maritime?.seedVault ?? {}).filter((n) => (n ?? 0) > 0).length,
    latestIslandNews: to?.maritime?.islandNewsLog?.[0]?.headline ?? null,
  };

  const rawPilots = Object.values(to?.aviation?.pilots ?? {});
  const bestPilotRating: PilotRating = rawPilots.reduce<PilotRating>(
    (best, p) => (PILOT_RATING_RANK[p.rating] > PILOT_RATING_RANK[best] ? p.rating : best),
    'certified'
  );
  const weatherEvalState: GameState = {
    ...s,
    weather: safeWeather,
    season: s.season ?? seasonInfo.season,
  };
  const flightWindow = evaluateFlightWeatherWindow(weatherEvalState, bestPilotRating);
  const aviation = {
    airfieldBuilt: Boolean(to?.aviation?.airfield),
    runwayIntegrity: Math.round(to?.aviation?.airfield?.runwayIntegrity ?? 0),
    hangarSlots: to?.aviation?.airfield?.hangarSlots ?? 0,
    fuelStock: Math.round(to?.aviation?.fuelStock ?? 0),
    totalFuelRefined: Math.round(to?.aviation?.totalFuelRefined ?? 0),
    weatherWindowOpen: flightWindow.open,
    weatherBlockingReason: flightWindow.blockingReason ?? null,
    aircraft: (to?.aviation?.aircraft ?? []).map((a) => ({
      id: a.id,
      callsign: a.callsign,
      model: a.model.replace(/_/g, ' '),
      stage: a.stage.replace(/_/g, ' '),
      flightsCompleted: a.flightsCompleted,
      inFlight: Boolean(a.inFlightMissionId),
    })),
    pilots: rawPilots.map((p) => ({
      pawnId: p.pawnId,
      pawnName: p.pawnName,
      rating: p.rating,
      flightHours: Math.round(p.flightHours),
      missionsFlown: p.missionsFlown,
    })),
    activeMissionsCount: (to?.aviation?.missions ?? []).filter((m) => m.status === 'in_flight').length,
    evacuationsCompleted: to?.aviation?.evacuationRecords?.length ?? 0,
  };

  const orb = to?.orbital;
  const currentOrbitalStage: OrbitalStage = orb?.currentStage ?? 'not_started';
  const launchReadiness: OrbitalLaunchReadiness = orb?.launchReadiness ?? 'in_progress';
  const protoDone = Boolean(orb?.stages?.prototype?.completed);
  const staticDone = Boolean(orb?.stages?.static_test?.completed);
  const prodDone = Boolean(orb?.stages?.flight_production?.completed);
  const crewDone = Boolean(orb?.stages?.crew_training?.completed);
  const launchedOrScrubbed = currentOrbitalStage === 'launched' || currentOrbitalStage === 'scrubbed_stay';
  const completedWorkStages = [protoDone, staticDone, prodDone, crewDone].filter(Boolean).length;

  const certifiedCrewIds = orb?.certifiedCrewIds ?? [];
  const certifiedCrewNames = certifiedCrewIds.map(
    (id) => safePawns.find((p) => p.id === id)?.name ?? 'Certified Crew'
  );
  const propellantLoaded = Math.round(orb?.propellantLoaded ?? 0);
  const propellantRequired = ORBITAL_STAGE_COSTS.launch_propellant;
  const totalAvailablePropellant = propellantLoaded + aviation.fuelStock;
  const awaitingPlayerDecision = currentOrbitalStage === 'player_launch_decision';

  const launchBlockers: string[] = [];
  if (!protoDone) launchBlockers.push('Complete Stage 1: Orbital Prototype.');
  if (!staticDone) launchBlockers.push('Pass Stage 2: Static Engine Test.');
  if (!prodDone) launchBlockers.push('Finish Stage 3: Flight Production.');
  if (!crewDone || certifiedCrewIds.length === 0) launchBlockers.push('Certify Stage 4: Orbital Crew.');
  if (totalAvailablePropellant < propellantRequired) {
    launchBlockers.push(`Load propellant (${totalAvailablePropellant}/${propellantRequired} fuel).`);
  }
  if (safeWeather.type === 'solar_flare' || safeWeather.type === 'cold_snap') {
    launchBlockers.push(`Weather window closed (${safeWeather.type.replace(/_/g, ' ')}).`);
  }
  if (s.gameOver) launchBlockers.push('Colony has fallen.');
  if (s.victory) launchBlockers.push('Campaign victory already achieved.');

  const canConfirmLaunch =
    awaitingPlayerDecision &&
    protoDone &&
    staticDone &&
    prodDone &&
    crewDone &&
    certifiedCrewIds.length > 0 &&
    totalAvailablePropellant >= propellantRequired &&
    safeWeather.type !== 'solar_flare' &&
    safeWeather.type !== 'cold_snap' &&
    !s.gameOver &&
    !s.victory;

  const orbitalStages: OrbitalProgramStageView[] = [
    {
      id: 'prototype',
      label: '1. Prototype',
      completed: protoDone,
      current: currentOrbitalStage === 'not_started' || currentOrbitalStage === 'prototype',
      detail: protoDone ? 'Telemetry core built' : '40 Steel, 60 Silver, 20 Wood',
    },
    {
      id: 'static_test',
      label: '2. Static Test',
      completed: staticDone,
      current: currentOrbitalStage === 'static_test',
      detail: staticDone
        ? 'Nominal burn verified'
        : `${orb?.staticTests?.length ?? 0} test run(s) logged`,
    },
    {
      id: 'flight_production',
      label: '3. Flight Production',
      completed: prodDone,
      current: currentOrbitalStage === 'flight_production',
      detail: prodDone ? 'Orbital vehicle assembled' : '120 Steel, 30 Stone, 120 Silver',
    },
    {
      id: 'crew_training',
      label: '4. Crew Training',
      completed: crewDone,
      current: currentOrbitalStage === 'crew_training',
      detail: crewDone
        ? `${certifiedCrewIds.length} crew certified`
        : 'Certify flight crew with meals, meds & fuel',
    },
    {
      id: 'player_launch_decision',
      label: '5. Player Launch Gate',
      completed: launchedOrScrubbed,
      current: awaitingPlayerDecision,
      detail:
        currentOrbitalStage === 'launched'
          ? 'Player authorized liftoff'
          : currentOrbitalStage === 'scrubbed_stay'
            ? 'Player scrubbed & chose to stay'
            : awaitingPlayerDecision
              ? 'Awaiting explicit player confirmation'
              : 'Locked until stages 1–4 complete',
    },
  ];

  // 4. 3-Branch Campaign Endings
  const endings = s.settlementEndings?.version === 1 ? s.settlementEndings : undefined;
  const safeEvalState: GameState = {
    ...s,
    pawns: safePawns,
    tiles: safeTiles,
    resources: safeResources,
    research: safeResearch,
    weather: safeWeather,
    echoColonies: safeEchoes,
  };
  const stayReadiness = evaluateStayAndProsperReadiness(safeEvalState);
  const stayDilemmasResolved = endings
    ? Object.values(endings.stayProsperDilemmas).filter((d) => Boolean(d.resolvedChoiceId)).length
    : 0;
  const stayBranch: EndingBranchView = {
    id: 'stay_and_prosper',
    title: 'Stay & Prosper',
    subtitle: 'Permanent Frontier Home',
    ready: stayReadiness.ready,
    active: Boolean(endings?.stayProsperActive),
    completed: endings?.finalEpilogue?.endingKind === 'stay_and_prosper',
    progressPercent: stayReadiness.score,
    prerequisites: [
      {
        label: 'Living Colonists',
        met: stayReadiness.pillars.population.met,
        detail: `${stayReadiness.pillars.population.current}/${stayReadiness.pillars.population.required}`,
      },
      {
        label: 'Sheltered Beds',
        met: stayReadiness.pillars.shelter.met,
        detail: `${stayReadiness.pillars.shelter.beds}/${stayReadiness.pillars.shelter.required}`,
      },
      {
        label: 'Food Reserve',
        met: stayReadiness.pillars.foodReserve.met,
        detail: `${stayReadiness.pillars.foodReserve.effectiveMeals}/${stayReadiness.pillars.foodReserve.required} meals`,
      },
      {
        label: 'Average Mood',
        met: stayReadiness.pillars.stability.met,
        detail: `${stayReadiness.pillars.stability.avgMood}/${stayReadiness.pillars.stability.required}`,
      },
      {
        label: 'Civic Structures',
        met: stayReadiness.pillars.civicBase.met,
        detail: `${stayReadiness.pillars.civicBase.structures}/${stayReadiness.pillars.civicBase.required}`,
      },
    ],
    unmetRequirements: [...stayReadiness.unmetRequirements],
    note: endings?.stayProsperActive
      ? `Charter active (${stayDilemmasResolved}/3 frontier dilemmas resolved).`
      : 'Establish a self-sustaining Drift-7 sanctuary without abandoning your home.',
  };

  const livingResidents = safePawns.filter((p) => p.faction === 'colony' && !p.dead);
  const eligibleVeterans = getEligibleEchoVeterans(safeEvalState);
  const sampleVetIds = eligibleVeterans.slice(0, 1).map((p) => p.id);
  const migHold =
    livingResidents.length > 0 && sampleVetIds.length > 0
      ? migrationBlock(safeEvalState, sampleVetIds)
      : livingResidents.length === 0
        ? 'No living colonists available to migrate.'
        : 'No healthy, present colonists are fit for departure right now.';
  const migratePrereqs: EndingBranchPrerequisiteView[] = [
    {
      label: 'Living Colony Roster',
      met: livingResidents.length > 0,
      detail: `${livingResidents.length} resident(s)`,
    },
    {
      label: 'Fit Veterans Ready (1–3)',
      met: eligibleVeterans.length > 0,
      detail: `${eligibleVeterans.length} eligible`,
    },
    {
      label: 'Clear Departure Window',
      met: !migHold && !s.gameOver,
      detail: migHold ? 'Blocked' : 'Clear',
    },
  ];
  const migrateMetCount = migratePrereqs.filter((p) => p.met).length;
  const migrateUnmet: string[] = [];
  if (migHold) migrateUnmet.push(migHold);
  if (s.gameOver) migrateUnmet.push('Colony has fallen.');

  const migrateBranch: EndingBranchView = {
    id: 'migrate_frontier',
    title: 'Migrate Frontier',
    subtitle: 'Echo Network Legacy',
    ready: !migHold && eligibleVeterans.length > 0 && !s.gameOver,
    active: safeEchoes.length > 0,
    completed: false,
    progressPercent: Math.round((migrateMetCount / migratePrereqs.length) * 100),
    prerequisites: migratePrereqs,
    unmetRequirements: migrateUnmet,
    note:
      safeEchoes.length > 0
        ? `${safeEchoes.length} Echo settlement(s) archived on Drift-7. Shared World Day ${cal.worldDay} continues uninterrupted.`
        : 'Archive this settlement as an autonomous Echo city and carry up to 3 veterans into a new biome.',
  };

  let hasShipReactor = false;
  for (const row of safeTiles) {
    if (!Array.isArray(row)) continue;
    for (const tile of row) {
      if (tile?.structure?.type === 'ship_reactor' && tile.structure.hp > 0) {
        hasShipReactor = true;
        break;
      }
    }
    if (hasShipReactor) break;
  }
  const starshipUnlocked = Boolean(safeResearch.unlocked?.starship);
  const reactorPct = Math.max(0, Math.min(100, Math.round(s.shipLaunch?.progress ?? 0)));
  const leavePrereqs: EndingBranchPrerequisiteView[] = [
    {
      label: 'Starship / Prototype Tech',
      met: starshipUnlocked || protoDone,
      detail: starshipUnlocked ? 'Starship unlocked' : protoDone ? 'Orbital prototype done' : 'Research Starship',
    },
    {
      label: 'Ship Reactor or Flight Vehicle',
      met: hasShipReactor || prodDone,
      detail: prodDone ? 'Orbital vehicle ready' : hasShipReactor ? `Reactor ${reactorPct}%` : 'Not built yet',
    },
    {
      label: 'Crew & Propellant',
      met: (crewDone && totalAvailablePropellant >= propellantRequired) || (hasShipReactor && reactorPct >= 100),
      detail: crewDone
        ? `${certifiedCrewIds.length} crew · ${totalAvailablePropellant}/${propellantRequired} fuel`
        : 'Pending certification',
    },
    {
      label: 'Player-Confirmed Launch Gate',
      met: currentOrbitalStage === 'launched' || Boolean(s.victory && endings?.finalEpilogue?.endingKind !== 'stay_and_prosper'),
      detail: awaitingPlayerDecision ? 'Ready for your confirmation' : 'Manual authorization only',
    },
  ];
  const leaveMetCount = leavePrereqs.filter((p) => p.met).length;
  const leaveProgress = Math.max(
    Math.round((completedWorkStages / 4) * 80) + (currentOrbitalStage === 'launched' ? 20 : 0),
    Math.round((leaveMetCount / leavePrereqs.length) * 100)
  );
  const leaveUnmet: string[] = [];
  if (!starshipUnlocked && !protoDone) leaveUnmet.push('Unlock Starship tech or complete Orbital Prototype.');
  if (!hasShipReactor && !prodDone) leaveUnmet.push('Build Ship Reactor or complete Orbital Flight Production.');
  if (!canConfirmLaunch && currentOrbitalStage !== 'launched') {
    for (const b of launchBlockers) {
      if (!leaveUnmet.includes(b)) leaveUnmet.push(b);
    }
  }

  const leaveBranch: EndingBranchView = {
    id: 'leave_world',
    title: 'Leave World',
    subtitle: 'Starship & Orbital Ascent',
    ready: canConfirmLaunch || (hasShipReactor && reactorPct >= 100 && !s.gameOver),
    active: hasShipReactor || currentOrbitalStage !== 'not_started',
    completed:
      currentOrbitalStage === 'launched' ||
      Boolean(s.victory && endings?.finalEpilogue?.endingKind !== 'stay_and_prosper'),
    progressPercent: Math.min(100, leaveProgress),
    prerequisites: leavePrereqs,
    unmetRequirements: leaveUnmet.slice(0, 4),
    note: 'Liftoff NEVER triggers automatically — final ignition is strictly gated by explicit player confirmation.',
  };

  return {
    colonyName,
    calendar: {
      worldDay: cal.worldDay,
      localColonyDay: cal.localColonyDay,
      year: seasonInfo.year,
      season: seasonInfo.season,
      dayInSeason: seasonInfo.dayInSeason,
      migrationCount: cal.migrationCount,
      eraHistory: cal.eraHistory,
    },
    preLandingHistory,
    seasonalGuests,
    autonomousCities,
    corridors,
    diplomaticPulse: {
      coalitionsCount: geo?.regionalCoalitions?.filter((c) => c.active).length ?? 0,
      eyewitnessIntelCount: geo?.eyewitnessIntel?.length ?? 0,
      governanceStatus: geo?.lastGovernanceReport?.sustainabilityStatus ?? 'balanced',
    },
    transportAndOrbit: {
      maritime,
      aviation,
      orbital: {
        currentStage: currentOrbitalStage,
        launchReadiness,
        stages: orbitalStages,
        completedWorkStages,
        certifiedCrewCount: certifiedCrewIds.length,
        certifiedCrewNames,
        propellantLoaded,
        propellantRequired,
        staticTestsCount: orb?.staticTests?.length ?? 0,
        autoLaunchBlockedCount: orb?.autoLaunchBlockedCount ?? 0,
        playerConfirmationRequired: true,
        awaitingPlayerDecision,
        canConfirmLaunch,
        launchBlockers,
      },
    },
    endings: {
      branches: [stayBranch, migrateBranch, leaveBranch],
      stayProsperDilemmasResolved: stayDilemmasResolved,
      stayProsperCharterTags: [...(endings?.stayProsperCharterTags ?? [])],
      pendingPowerSplit: Boolean(endings?.powerSplitDilemma && !endings.powerSplitDilemma.resolvedChoiceId),
      pendingBoardingCount: (endings?.boardingDilemmas ?? []).filter((d) => !d.resolvedChoiceId).length,
      finalEpilogue: endings?.finalEpilogue
        ? {
            endingKind: endings.finalEpilogue.endingKind,
            title: endings.finalEpilogue.title,
            subtitle: endings.finalEpilogue.subtitle,
            summary: endings.finalEpilogue.summary,
          }
        : null,
    },
  };
}

// ============================================================================
// Wave 10 Track 4: Interactive Kenshi Histfigs, Favors-vs-Demands,
// Bannerlord Faction Commissions & Cross-Run Meta-Legacy Vault View-Model
// ============================================================================

export type HistfigDisplayStatus = 'active' | 'allied' | 'captured' | 'slain' | 'exiled';

export interface InteractiveHistfigView {
  id: string;
  name: string;
  title: string;
  roleLabel: string;
  factionId: FactionId;
  factionName: string;
  ageYears: number;
  status: HistfigDisplayStatus;
  rawStatus: HistfigStatus;
  homeCorridorId: string;
  homeCorridorName: string;
  notoriety: number;
  recentActions: string[];
  lastSimulatedWorldDay: number;
}

export interface CorridorWorldStateFlipView {
  corridorId: string;
  name: string;
  controllingFactionId: FactionId;
  controllingFactionName: string;
  safetyScore: number;
  crimeIndex: number;
  priceIndexMultiplier: number;
  priceLabel: string;
  activeFlagLabels: string[];
  recentUpheavals: string[];
}

export interface WorldStateFlagView {
  flagId: string;
  label: string;
  triggerHistfigName: string;
  triggerStatus: HistfigDisplayStatus;
  activatedWorldDay: number;
  banditryDelta: number;
  summary: string;
  affectedCorridorIds: string[];
}

export interface FactionFavorActionView {
  kind: Exclude<FactionFavorKind, 'raid_relief'>;
  label: string;
  costFavors: number;
  effectHint: string;
  canRequest: boolean;
  blockerReason: string | null;
}

export interface FactionFavorSummaryView {
  factionId: FactionId;
  factionName: string;
  kind: FactionState['kind'];
  color: string;
  goodwill: number;
  favorBalance: number;
  aidGrantedCount: number;
  demandsFulfilledCount: number;
  demandsRefusedCount: number;
  favorsRedeemedCount: number;
  recentHistory: Array<{
    worldDay: number;
    kind: string;
    delta: number;
    summary: string;
  }>;
  favorActions: FactionFavorActionView[];
}

export interface PendingFactionDemandView {
  id: string;
  factionId: FactionId;
  factionName: string;
  demand: FactionDemandSpec;
  haveAmount: number;
  canFulfill: boolean;
  fulfillBlocker: string | null;
  refusePenaltyHint: string;
}

export interface FactionCommissionView {
  id: string;
  factionId: FactionId;
  factionName: string;
  title: string;
  deliverable: FactionCommissionOrder['deliverable'];
  deliverableLabel: string;
  amountRequired: number;
  haveAmount: number;
  canFulfill: boolean;
  fulfillBlocker: string | null;
  rewardSilver: number;
  goodwillReward: number;
  favorReward: number;
  daysLeft: number;
  expiresDay: number;
}

export interface MetaLegacyVaultSummaryView {
  updatedAtWorldDay: number;
  heroesCount: number;
  heirloomsCount: number;
  lockedBondsCount: number;
  campaignsCount: number;
  heroes: Array<{
    canonicalId: string;
    name: string;
    originColonyName: string;
    role: string;
    topSkill: SkillKey;
    scars: string[];
    deeds: string[];
    fate: string;
    archivedDay: number;
  }>;
  heirlooms: Array<{
    heirloomId: string;
    label: string;
    kindLabel: string;
    makerName: string;
    originColonyName: string;
    deedInscription: string;
    claimedCount: number;
  }>;
  lockedBonds: Array<{
    bondId: string;
    personAName: string;
    personBName: string;
    kindLabel: string;
    storyLine: string;
    originColonyName: string;
  }>;
  campaignsRecorded: Array<{
    runId: string;
    colonyName: string;
    challengeCode: string;
    daysSurvived: number;
    endingKind: string;
  }>;
}

export interface InteractiveDiplomacyViewModel {
  worldDay: number;
  localDay: number;
  histfigs: {
    seeded: boolean;
    figures: InteractiveHistfigView[];
    activeWorldStateFlags: WorldStateFlagView[];
    corridorFlips: CorridorWorldStateFlipView[];
  };
  favorsAndDemands: {
    factions: FactionFavorSummaryView[];
    pendingDemands: PendingFactionDemandView[];
  };
  commissions: {
    active: FactionCommissionView[];
    completedCount: number;
    expiredCount: number;
    canRequestNewCommission: boolean;
    requestCommissionBlocker: string | null;
  };
  metaLegacyVault: MetaLegacyVaultSummaryView;
}

export interface ExplicitPendingFactionDemand {
  id: string;
  factionId: FactionId;
  demand: FactionDemandSpec;
  resolved?: boolean;
}

type StateWithDiplomacyExtras = StateWithWorldDepth & {
  pendingFactionDemands?: ExplicitPendingFactionDemand[];
};

const INTERACTIVE_FAVOR_SPECS: ReadonlyArray<{
  kind: Exclude<FactionFavorKind, 'raid_relief'>;
  label: string;
  costFavors: number;
  effectHint: string;
}> = [
  {
    kind: 'suppress_bandits',
    label: 'Suppress Bandits',
    costFavors: 14,
    effectHint: 'Dispatches patrol riders to cut crime on the worst trade corridor.',
  },
  {
    kind: 'trade_rebate',
    label: 'Trade Rebate',
    costFavors: 10,
    effectHint: 'Locks a -10% preferred caravan treaty rate with this faction.',
  },
  {
    kind: 'send_apprentice',
    label: 'Send Apprentice',
    costFavors: 16,
    effectHint: 'Sends a skilled seasonal apprentice to lodge and help build.',
  },
  {
    kind: 'rare_blueprint',
    label: 'Rare Blueprint',
    costFavors: 24,
    effectHint: 'Unlocks a regional artisan blueprint schema.',
  },
];

const STANDING_DEMAND_TEMPLATES: ReadonlyArray<FactionDemandSpec> = [
  { resource: 'wood', amount: 12, label: 'Timber Road Bridge Beams' },
  { resource: 'steel', amount: 8, label: 'Caravan Axle & Rim Fittings' },
  { resource: 'meal', amount: 6, label: 'Outpost Winter Relief Rations' },
  { resource: 'stone', amount: 12, label: 'Watchtower Mortar Blocks' },
  { resource: 'medicine', amount: 3, label: 'Border Clinic Tincture Stock' },
];

function mapHistfigStatus(status: HistfigStatus): HistfigDisplayStatus {
  if (status === 'alive') return 'active';
  if (status === 'imprisoned') return 'captured';
  if (status === 'dead') return 'slain';
  if (status === 'allied') return 'allied';
  return 'exiled';
}

function stableTextHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Pure read-only view-model for Wave 10 interactive diplomacy:
 * - Living Kenshi histfigs & corridor world state flips
 * - Going Medieval Favors-vs-Demands & pending faction requests
 * - Bannerlord Faction Commissions
 * - Cross-Run Meta-Legacy Vault summary
 * Guarantees zero mutations on fresh, active, or sparse legacy saves.
 */
export function buildInteractiveDiplomacyViewModel(
  state: GameState,
  vaultOverride?: MetaLegacyVaultV1
): InteractiveDiplomacyViewModel {
  const s = state as StateWithDiplomacyExtras;
  const cal = safeResolveWorldCalendar(s);
  const worldDay = cal.worldDay;
  const localDay = cal.localColonyDay;
  const safeResources = s.resources ?? {
    wood: 0,
    steel: 0,
    stone: 0,
    raw_food: 0,
    meal: 0,
    medicine: 0,
    silver: 0,
  };
  const safeFactions: FactionState[] = Array.isArray(s.factions) ? s.factions : [];
  const geo = s.geopoliticsLegacy17?.version === 1 ? s.geopoliticsLegacy17 : undefined;
  const factionNameOf = (fid: string) =>
    safeFactions.find((f) => f.id === fid)?.name ??
    fid.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());

  // 1. Living Historical Figures (histfigs) & Corridor World State Flips
  const rawCorridors = Array.isArray(geo?.corridors) ? geo!.corridors : [];
  const rawHistfigs = Array.isArray(geo?.histfigs) ? geo!.histfigs : [];
  const rawFlags = geo?.worldStateFlags ? Object.values(geo.worldStateFlags) : [];

  const activeFlags: WorldStateFlagView[] = rawFlags
    .filter((fl) => Boolean(fl?.active))
    .map((fl) => ({
      flagId: fl.flagId,
      label: fl.label,
      triggerHistfigName: fl.triggerHistfigName,
      triggerStatus: mapHistfigStatus(fl.triggerStatus),
      activatedWorldDay: fl.activatedWorldDay,
      banditryDelta: Math.round(fl.banditryDelta),
      summary: fl.summary,
      affectedCorridorIds: [...(fl.affectedCorridorIds ?? [])],
    }));

  const figures: InteractiveHistfigView[] = rawHistfigs.map((fig) => {
    const corName =
      rawCorridors.find((c) => c.corridorId === fig.homeCorridorId)?.name ??
      fig.homeCorridorId.replace(/^cor_/, '').replace(/_/g, ' ');
    return {
      id: fig.id,
      name: fig.name,
      title: fig.title,
      roleLabel: fig.role.replace(/_/g, ' '),
      factionId: fig.factionId,
      factionName: factionNameOf(fig.factionId),
      ageYears: Math.round(fig.ageYears * 10) / 10,
      status: mapHistfigStatus(fig.status),
      rawStatus: fig.status,
      homeCorridorId: fig.homeCorridorId,
      homeCorridorName: corName,
      notoriety: Math.round(fig.notoriety),
      recentActions: [...(fig.deeds ?? [])].slice(-3).reverse(),
      lastSimulatedWorldDay: fig.lastSimulatedWorldDay,
    };
  });

  const corridorFlips: CorridorWorldStateFlipView[] = rawCorridors.map((cor) => {
    const mult = Number.isFinite(cor.priceIndexMultiplier) ? cor.priceIndexMultiplier : 1;
    const matchingFlags = activeFlags
      .filter((fl) => fl.affectedCorridorIds.includes(cor.corridorId))
      .map((fl) => fl.label);
    return {
      corridorId: cor.corridorId,
      name: cor.name,
      controllingFactionId: cor.controllingFactionId,
      controllingFactionName: factionNameOf(cor.controllingFactionId),
      safetyScore: Math.round(cor.safetyScore),
      crimeIndex: Math.round(cor.crimeIndex),
      priceIndexMultiplier: Number(mult.toFixed(2)),
      priceLabel: `${mult.toFixed(2)}x`,
      activeFlagLabels: matchingFlags,
      recentUpheavals: [...(cor.recentUpheavals ?? [])]
        .slice(-2)
        .reverse()
        .map((u) => `Day ${u.worldDay}: ${u.summary}`),
    };
  });

  // 2. Going Medieval Favors-vs-Demands
  const nonPirateFactions = safeFactions.filter((f) => f.kind !== 'pirate');
  const diplomacyFactions = nonPirateFactions.length > 0 ? nonPirateFactions : safeFactions;
  const factionFavors: FactionFavorSummaryView[] = diplomacyFactions.map((fac) => {
    const ledger = geo?.factionFavors?.[fac.id];
    const balance = Math.round(ledger?.favorBalance ?? 0);
    const favorActions: FactionFavorActionView[] = INTERACTIVE_FAVOR_SPECS.map((spec) => {
      let blockerReason: string | null = null;
      if (s.gameOver) blockerReason = 'Colony has fallen';
      else if (s.victory) blockerReason = 'Campaign already concluded';
      else if (balance < spec.costFavors) {
        blockerReason = `Need ${spec.costFavors} favor (have ${balance})`;
      }
      return {
        kind: spec.kind,
        label: spec.label,
        costFavors: spec.costFavors,
        effectHint: spec.effectHint,
        canRequest: blockerReason === null,
        blockerReason,
      };
    });

    return {
      factionId: fac.id,
      factionName: fac.name,
      kind: fac.kind,
      color: fac.color,
      goodwill: Math.round(fac.goodwill),
      favorBalance: balance,
      aidGrantedCount: ledger?.aidGrantedCount ?? 0,
      demandsFulfilledCount: ledger?.demandsFulfilledCount ?? 0,
      demandsRefusedCount: ledger?.demandsRefusedCount ?? 0,
      favorsRedeemedCount: ledger?.favorsRedeemedCount ?? 0,
      recentHistory: [...(ledger?.history ?? [])].slice(-3).reverse().map((h) => ({
        worldDay: h.worldDay,
        kind: h.kind.replace(/_/g, ' '),
        delta: h.delta,
        summary: h.summary,
      })),
      favorActions,
    };
  });

  // Pending Faction Demands: explicit queue first, then standing cycle demand per non-pirate faction
  const pendingDemands: PendingFactionDemandView[] = [];
  const explicitDemands = Array.isArray(s.pendingFactionDemands)
    ? s.pendingFactionDemands.filter((d) => !d.resolved)
    : [];
  const factionsWithExplicit = new Set<string>();

  for (const item of explicitDemands) {
    factionsWithExplicit.add(item.factionId);
    const have = Math.floor(safeResources[item.demand.resource] ?? 0);
    const amt = Math.max(1, Math.floor(item.demand.amount));
    const canFulfill = !s.gameOver && !s.victory && have >= amt;
    pendingDemands.push({
      id: item.id,
      factionId: item.factionId,
      factionName: factionNameOf(item.factionId),
      demand: item.demand,
      haveAmount: have,
      canFulfill,
      fulfillBlocker: canFulfill
        ? null
        : s.gameOver || s.victory
          ? 'Campaign inactive'
          : `Need ${amt} ${item.demand.resource.replace(/_/g, ' ')} (have ${have})`,
      refusePenaltyHint: `Refusing lowers favor & goodwill without spending stock`,
    });
  }

  const cycleBucket = Math.floor(worldDay / 3);
  for (const fac of nonPirateFactions) {
    if (factionsWithExplicit.has(fac.id)) continue;
    const ledger = geo?.factionFavors?.[fac.id];
    const respondedRecently = (ledger?.history ?? []).some(
      (h) =>
        (h.kind === 'demand_fulfilled' || h.kind === 'demand_refused') &&
        Math.floor(h.worldDay / 3) === cycleBucket
    );
    if (respondedRecently) continue;

    const idx = stableTextHash(`demand:${fac.id}:${cycleBucket}:${s.mapSeed ?? 1}`) % STANDING_DEMAND_TEMPLATES.length;
    const tpl = STANDING_DEMAND_TEMPLATES[idx];
    const have = Math.floor(safeResources[tpl.resource] ?? 0);
    const canFulfill = !s.gameOver && !s.victory && have >= tpl.amount;
    pendingDemands.push({
      id: `standing_${fac.id}_${cycleBucket}`,
      factionId: fac.id,
      factionName: fac.name,
      demand: { ...tpl },
      haveAmount: have,
      canFulfill,
      fulfillBlocker: canFulfill
        ? null
        : s.gameOver || s.victory
          ? 'Campaign inactive'
          : `Need ${tpl.amount} ${tpl.resource.replace(/_/g, ' ')} (have ${have})`,
      refusePenaltyHint: 'Refusing lowers favor & goodwill without spending stock',
    });
  }

  // 3. Bannerlord Faction Commissions (read purely without mutating state.factionCommissions!)
  const rawCommissions: FactionCommissionOrder[] = Array.isArray(s.factionCommissions)
    ? s.factionCommissions
    : [];
  let completedCount = 0;
  let expiredCount = 0;
  const activeCommissions: FactionCommissionView[] = [];
  const openCountByFaction = new Map<string, number>();

  for (const c of rawCommissions) {
    if (c.status === 'fulfilled') {
      completedCount += 1;
      continue;
    }
    if (c.status === 'expired' || localDay > c.expiresDay) {
      expiredCount += 1;
      continue;
    }
    openCountByFaction.set(c.factionId, (openCountByFaction.get(c.factionId) ?? 0) + 1);
    const have = Math.floor(safeResources[c.deliverable] ?? 0);
    const canFulfill = !s.gameOver && !s.victory && have >= c.amountRequired;
    const deliverableLabel = RESOURCE_META[c.deliverable]?.label ?? c.deliverable.replace(/_/g, ' ');
    activeCommissions.push({
      id: c.id,
      factionId: c.factionId,
      factionName: c.factionName || factionNameOf(c.factionId),
      title: c.title,
      deliverable: c.deliverable,
      deliverableLabel,
      amountRequired: c.amountRequired,
      haveAmount: have,
      canFulfill,
      fulfillBlocker: canFulfill
        ? null
        : s.gameOver || s.victory
          ? 'Campaign inactive'
          : `Need ${c.amountRequired} ${deliverableLabel} (have ${have})`,
      rewardSilver: c.rewardSilver,
      goodwillReward: c.goodwillReward,
      favorReward: c.favorReward,
      daysLeft: Math.max(0, c.expiresDay - localDay),
      expiresDay: c.expiresDay,
    });
  }

  const eligibleCommissionFactions = safeFactions.filter(
    (f) => f.kind !== 'pirate' && f.goodwill >= -10 && (openCountByFaction.get(f.id) ?? 0) < 2
  );
  let requestCommissionBlocker: string | null = null;
  if (s.gameOver) requestCommissionBlocker = 'Colony has fallen';
  else if (s.victory) requestCommissionBlocker = 'Campaign already concluded';
  else if (eligibleCommissionFactions.length === 0) {
    requestCommissionBlocker =
      safeFactions.filter((f) => f.kind !== 'pirate' && f.goodwill >= -10).length === 0
        ? 'No friendly or neutral factions available'
        : 'All friendly factions already have 2 open commissions';
  }

  // 4. Cross-Run Meta-Legacy Vault
  const vault = vaultOverride ?? loadMetaLegacyVault();
  const metaLegacyVault: MetaLegacyVaultSummaryView = {
    updatedAtWorldDay: vault.updatedAtWorldDay,
    heroesCount: vault.heroes.length,
    heirloomsCount: vault.heirlooms.length,
    lockedBondsCount: vault.lockedBonds.length,
    campaignsCount: vault.campaignsRecorded.length,
    heroes: vault.heroes.slice(-6).reverse().map((h) => ({
      canonicalId: h.canonicalId,
      name: h.name,
      originColonyName: h.originColonyName,
      role: h.role.replace(/_/g, ' '),
      topSkill: h.topSkill,
      scars: [...(h.scars ?? [])],
      deeds: [...(h.deeds ?? [])],
      fate: h.fate.replace(/_/g, ' '),
      archivedDay: h.archivedDay,
    })),
    heirlooms: vault.heirlooms.slice(-6).reverse().map((hr) => ({
      heirloomId: hr.heirloomId,
      label: hr.label,
      kindLabel: hr.kind.replace(/_/g, ' '),
      makerName: hr.makerName,
      originColonyName: hr.originColonyName,
      deedInscription: hr.deedInscription,
      claimedCount: hr.claimedInRunIds?.length ?? 0,
    })),
    lockedBonds: vault.lockedBonds.slice(-6).reverse().map((b) => ({
      bondId: b.bondId,
      personAName: b.personAName,
      personBName: b.personBName,
      kindLabel: b.kind.replace(/_/g, ' '),
      storyLine: b.storyLine,
      originColonyName: b.originColonyName,
    })),
    campaignsRecorded: vault.campaignsRecorded.slice(-4).reverse().map((c) => ({
      runId: c.runId,
      colonyName: c.colonyName,
      challengeCode: c.challengeCode,
      daysSurvived: c.daysSurvived,
      endingKind: c.endingKind.replace(/_/g, ' '),
    })),
  };

  return {
    worldDay,
    localDay,
    histfigs: {
      seeded: figures.length > 0,
      figures,
      activeWorldStateFlags: activeFlags,
      corridorFlips,
    },
    favorsAndDemands: {
      factions: factionFavors,
      pendingDemands,
    },
    commissions: {
      active: activeCommissions,
      completedCount,
      expiredCount,
      canRequestNewCommission: requestCommissionBlocker === null,
      requestCommissionBlocker,
    },
    metaLegacyVault,
  };
}

/**
 * Interactive action: Redeem accumulated faction favor for a regional benefit.
 */
export function requestFactionFavorAction(
  state: GameState,
  factionId: FactionId,
  favorKind: FactionFavorKind
): FactionFavorRequestResult {
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      reason: 'campaign_inactive',
      favorKind,
      costFavors: 0,
      remainingBalance: 0,
      effectSummary: 'Cannot redeem faction favors after the campaign ends.',
    };
  }
  return requestFactionFavor(state, factionId, favorKind);
}

/**
 * Interactive action: Respond to a pending faction resource demand (accept or refuse).
 */
export function respondFactionDemandAction(
  state: GameState,
  factionId: FactionId,
  demand: FactionDemandSpec,
  accept: boolean,
  explicitDemandId?: string
): FactionDemandResponseResult {
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      reason: 'campaign_inactive',
      accepted: false,
      favorDelta: 0,
      goodwillDelta: 0,
      favorBalance: 0,
      summary: 'Cannot respond to faction demands after the campaign ends.',
    };
  }
  const res = respondToFactionDemand(state, factionId, demand, accept);
  if (res.ok && explicitDemandId) {
    const ext = state as StateWithDiplomacyExtras;
    const match = ext.pendingFactionDemands?.find((d) => d.id === explicitDemandId);
    if (match) match.resolved = true;
  }
  return res;
}

/**
 * Interactive action: Solicit a new Bannerlord-style Faction Commission from regional boards.
 */
export function generateCommissionAction(
  state: GameState,
  preferredFactionId?: string
): { ok: boolean; order: FactionCommissionOrder | null; message: string } {
  if (state.gameOver || state.victory) {
    return { ok: false, order: null, message: 'Cannot request new commissions after the campaign ends.' };
  }
  // Ensure expired commissions are reconciled before checking open slots
  getActiveFactionCommissions(state);
  const order = generateFactionCommission(state, preferredFactionId);
  if (!order) {
    return {
      ok: false,
      order: null,
      message: 'No additional commission slots available from friendly factions right now.',
    };
  }
  return {
    ok: true,
    order,
    message: `New commission posted by ${order.factionName}: ${order.title} (${order.amountRequired} ${order.deliverable} → ${order.rewardSilver}s, +${order.goodwillReward} goodwill).`,
  };
}

/**
 * Interactive action: Fulfill an open Bannerlord Faction Commission with honest colony stock.
 */
export function fulfillCommissionAction(
  state: GameState,
  commissionId: string
): {
  ok: boolean;
  reason?: string;
  silverPaid: number;
  goodwillDelta: number;
  favorDelta: number;
  message: string;
} {
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      reason: 'campaign_inactive',
      silverPaid: 0,
      goodwillDelta: 0,
      favorDelta: 0,
      message: 'Cannot fulfill commissions after the campaign ends.',
    };
  }
  const res = fulfillFactionCommission(state, commissionId);
  if (!res.ok) {
    return {
      ...res,
      message:
        res.reason === 'insufficient_deliverable'
          ? 'Not enough stockpile to fulfill this commission.'
          : `Commission could not be fulfilled (${(res.reason ?? 'unavailable').replace(/_/g, ' ')}).`,
    };
  }
  return {
    ...res,
    message: `Commission delivered! Earned ${res.silverPaid} silver and +${res.goodwillDelta} faction goodwill.`,
  };
}

const HOME_POS = { x: 50, y: 48 };

const SKILL_LABELS: Record<SkillKey, string> = {
  shooting: 'Shooting',
  melee: 'Melee',
  construction: 'Build',
  mining: 'Mining',
  growing: 'Growing',
  cooking: 'Cooking',
  medical: 'Medical',
  intellectual: 'Intellect',
};

const TACTIC_ROLE_META: Record<
  'shooting' | 'hacking' | 'distraction',
  {
    label: string;
    badgeClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  shooting: {
    label: 'Shooting · Ranged Req.',
    badgeClass: 'bg-[#E56358]/20 border-[#E56358]/55 text-[#F08076]',
    icon: Crosshair,
  },
  hacking: {
    label: 'Hacking · Intellect',
    badgeClass: 'bg-[#65B5CE]/20 border-[#65B5CE]/55 text-[#65B5CE]',
    icon: Cpu,
  },
  distraction: {
    label: 'Distraction · Low Risk',
    badgeClass: 'bg-[#71BD88]/20 border-[#71BD88]/55 text-[#71BD88]',
    icon: Flame,
  },
};

function getWeaponRangeBonusForUi(weapon: Pawn['weapon']): number {
  if (weapon === 'rifle' || weapon === 'charge_rifle' || weapon === 'smg') return 2;
  if (weapon === 'pistol' || weapon === 'bow') return 1;
  return -5;
}

const NODE_KIND_META: Record<
  WorldNode['kind'],
  { label: string; color: string; short: string }
> = {
  signal: { label: 'Distress Signal', color: '#65B5CE', short: 'SIG' },
  bunker: { label: 'Sealed Bunker', color: '#E8AD55', short: 'BNK' },
  ruined_city: { label: 'Ruined Settlement', color: '#AEC0C1', short: 'RUI' },
  shipwreck: { label: 'Orbital Vault', color: '#A799D6', short: 'VLT' },
  shrine: { label: 'Monolith Site', color: '#71BD88', short: 'SHR' },
  smuggler: { label: 'Trade Relay', color: '#F1A543', short: 'RLY' },
  pirate_camp: { label: 'Raider Outpost', color: '#E56358', short: 'RDR' },
  echo_city: { label: 'Echo Settlement', color: '#71BD88', short: 'ECO' },
};

const MARKET_RESOURCES: Array<Exclude<ResourceType, 'silver' | 'raw_food'>> = [
  'wood',
  'stone',
  'meal',
  'steel',
  'medicine',
];

const MIGRATION_KEY_SKILLS: SkillKey[] = [
  'shooting',
  'construction',
  'growing',
  'cooking',
  'medical',
  'intellectual',
];

const ECHO_NAME_PRESETS = [
  'Vanguard Reach',
  'Solstice Basin',
  'Aegis Ridge',
  'Cinder Point',
  'Meridian Post',
  'Driftwatch',
  'Hearthstone',
  'Northstar',
];

const BIOME_CHOICES: Array<{ id: BiomeType; name: string; note: string }> = [
  { id: 'temperate', name: 'Temperate', note: 'Balanced seasons & fertile soil' },
  { id: 'desert', name: 'Desert', note: 'Rich steel ore, extreme summer heat' },
  { id: 'tundra', name: 'Tundra', note: 'Harsh cold, short harvest windows' },
];

const TIMELAPSE_COLORS: Record<string, string> = {
  W: '#B4763E', // Wood wall/door
  S: '#95A2B1', // Stone wall
  E: '#65B5CE', // Power / turrets
  R: '#E8AD55', // Ship reactor
  B: '#D8A35A', // Structures / furniture
  C: '#58A86C', // Grow crops
  w: '#285A75', // Water
  f: '#6A5643', // Floors
  t: '#264E38', // Trees
  r: '#526167', // Rock / ore
  g: '#1D2D2B', // Grass / ground
};

function getFactionStance(goodwill: number): { label: string; color: string } {
  if (goodwill >= 50) return { label: 'Allied', color: '#71BD88' };
  if (goodwill >= 15) return { label: 'Friendly', color: '#65B5CE' };
  if (goodwill >= -15) return { label: 'Neutral', color: '#AEC0C1' };
  if (goodwill >= -50) return { label: 'Hostile', color: '#F1A543' };
  return { label: 'At War', color: '#E56358' };
}

function getEchoStatusMeta(echo: EchoColonyRecord): {
  label: 'Thriving' | 'Struggling' | 'Abandoned';
  color: string;
} {
  if (echo.status === 'abandoned' || echo.population <= 0) {
    return { label: 'Abandoned', color: '#94A3B8' };
  }
  if (echo.status === 'struggling') {
    return { label: 'Struggling', color: '#F1A543' };
  }
  return { label: 'Thriving', color: '#71BD88' };
}

function formatEdictLabel(edictId: string): string {
  const found = COLONY_EDICTS.find((e) => e.id === edictId);
  if (found) return found.name;
  return edictId
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

function isNodeDepleted(node: WorldNode, state: GameState): boolean {
  if (node.kind !== 'echo_city') return Boolean(node.resolved);
  const echo = findEchoForNode(state, node);
  const isAbandoned = !echo || echo.status === 'abandoned' || echo.population <= 0;
  return Boolean((isAbandoned && echo?.salvaged) || (isAbandoned && node.resolved));
}

function formatSimHoursFromSec(sec: number): string {
  const secPerHour = SECONDS_PER_DAY / 24;
  const hrs = Math.max(0.1, sec / secPerHour);
  return `${hrs.toFixed(1)}h`;
}

function isActiveDoctor(pawn: Pawn): boolean {
  return (
    pawn.faction === 'colony' &&
    !pawn.dead &&
    !pawn.downed &&
    !pawn.awayOnExpeditionId &&
    Boolean(pawn.roles.doctor) &&
    (pawn.priorities?.doctor ?? 2) > 0
  );
}

function getTopSkills(pawn: Pawn): Array<{ key: SkillKey; label: string; val: number }> {
  return (Object.keys(SKILL_LABELS) as SkillKey[])
    .map((key) => ({ key, label: SKILL_LABELS[key], val: pawn.skills[key] }))
    .sort((a, b) => b.val - a.val)
    .slice(0, 2);
}

function buildLiveSnapshotCells(state: GameState): string {
  const w2 = Math.floor(state.width / 2);
  const h2 = Math.floor(state.height / 2);
  let cells = '';
  for (let y = 0; y < h2; y++) {
    for (let x = 0; x < w2; x++) {
      const t = state.tiles[y * 2]?.[x * 2];
      if (!t) {
        cells += 'g';
        continue;
      }
      if (t.structure) {
        const st = t.structure.type;
        if (st === 'wood_wall' || st === 'door') cells += 'W';
        else if (st === 'stone_wall') cells += 'S';
        else if (st === 'solar_panel' || st === 'battery' || st === 'turret') cells += 'E';
        else if (st === 'ship_reactor') cells += 'R';
        else cells += 'B';
      } else if (t.zone === 'grow') {
        cells += 'C';
      } else if (t.terrain === 'water') {
        cells += 'w';
      } else if (t.terrain === 'wood_floor' || t.terrain === 'stone_floor') {
        cells += 'f';
      } else if (t.natural === 'tree') {
        cells += 't';
      } else if (t.natural === 'rock' || t.natural === 'steel_ore') {
        cells += 'r';
      } else {
        cells += 'g';
      }
    }
  }
  return cells;
}

export type MysteryStageStatus = 'locked' | 'ready' | 'in_progress' | 'depleted';

export interface MysteryChainStageSummary {
  nodeId: string;
  stageNumber: number;
  stageLabel: string;
  name: string;
  status: MysteryStageStatus;
  statusLabel: 'Locked' | 'Ready' | 'In Progress' | 'Resolved / Depleted';
  presentInState: boolean;
  discovered: boolean;
  resolved: boolean;
  returningCargo: boolean;
  expeditionStatus: Expedition['status'] | null;
  resolvedDay: number | null;
  resolvedOutcome: string | null;
  unlockHint: string;
}

export interface FrontierMysteryChainCard {
  id: 'signal_404_relay' | 'sunken_star_chart' | 'ridge_quarantine';
  title: string;
  subtitle: string;
  stages: MysteryChainStageSummary[];
  status: MysteryStageStatus;
  statusLabel: 'Locked' | 'Ready' | 'In Progress' | 'Resolved / Depleted';
  completedStages: number;
  totalStages: number;
  focusNodeId: string | null;
  focusNodeLabel: string;
  canFocus: boolean;
  antiFarmingNote: string;
}

export interface FrontierMysteryChainsSummary {
  chains: [FrontierMysteryChainCard, FrontierMysteryChainCard, FrontierMysteryChainCard];
  completedChains: number;
  totalChains: number;
  resolvedStages: number;
  totalStages: number;
}

export type AutoScoutingGateId = 'pop' | 'meals' | 'safety' | 'cooldown';

export interface AutoScoutingGateCheck {
  id: AutoScoutingGateId;
  label: string;
  passed: boolean;
  detail: string;
}

export interface AutoScoutingActiveMissionView {
  expeditionId: string;
  nodeId: string;
  nodeName: string;
  scoutName: string;
  phase: Expedition['status'];
  phaseLabel: string;
}

export interface AutoScoutingLastReportView {
  nodeId: string;
  siteName: string;
  scoutName: string | null;
  day: number | null;
  outcome: string;
  canFocusSite: boolean;
}

export interface AutoScoutingHudSummary {
  status: 'active' | 'waiting';
  statusLabel: 'Active' | 'Waiting';
  phase: 'in_field' | 'ready' | 'waiting';
  headline: string;
  autopilotOn: boolean;
  day: number;
  dayOk: boolean;
  firstLightGating: boolean;
  healthyAtCampCount: number;
  livingColonistsCount: number;
  currentMeals: number;
  requiredMeals: number;
  emergencies: string[];
  cooldownRemainingDays: number;
  lastDispatchDay: number | null;
  totalDispatches: number;
  totalResolved: number;
  unresolvedTargetsCount: number;
  gates: [
    AutoScoutingGateCheck,
    AutoScoutingGateCheck,
    AutoScoutingGateCheck,
    AutoScoutingGateCheck,
  ];
  activeMission: AutoScoutingActiveMissionView | null;
  lastReport: AutoScoutingLastReportView | null;
}

interface MysteryChainDef {
  id: FrontierMysteryChainCard['id'];
  title: string;
  subtitle: string;
  stages: Array<{
    nodeId: string;
    fallbackName: string;
    unlockHint: string;
  }>;
}

const FRONTIER_MYSTERY_CHAIN_DEFS: [MysteryChainDef, MysteryChainDef, MysteryChainDef] = [
  {
    id: 'signal_404_relay',
    title: 'Signal 404 Relay',
    subtitle: 'Pre-Collapse Distress Chain',
    stages: [
      {
        nodeId: 'node_signal_404',
        fallbackName: 'Signal 404 Crater',
        unlockHint: 'Charted at landing',
      },
      {
        nodeId: 'node_bunker_d7',
        fallbackName: 'Buried Bunker Delta-7',
        unlockHint: 'Clear Signal 404 Crater',
      },
      {
        nodeId: 'node_ancient_vault',
        fallbackName: 'Archon Orbital Vault',
        unlockHint: 'Clear Buried Bunker Delta-7',
      },
    ],
  },
  {
    id: 'sunken_star_chart',
    title: 'Sunken Star-Chart',
    subtitle: 'Orbital Telemetry Chain',
    stages: [
      {
        nodeId: 'node_sunken_observatory',
        fallbackName: 'Sunken Observatory',
        unlockHint: 'Unlocks Day 5+ or via Inn Intel',
      },
      {
        nodeId: 'node_orbital_archive',
        fallbackName: 'Orbital Archive Spire',
        unlockHint: 'Clear Sunken Observatory',
      },
    ],
  },
  {
    id: 'ridge_quarantine',
    title: 'Ridge Quarantine',
    subtitle: 'Alpine Medical Chain',
    stages: [
      {
        nodeId: 'node_abandoned_sanatorium',
        fallbackName: 'Abandoned Sanatorium',
        unlockHint: 'Unlocks Day 6+ or via Inn Intel',
      },
      {
        nodeId: 'node_cryo_conservatory',
        fallbackName: 'Cryo-Conservatory Vault',
        unlockHint: 'Clear Abandoned Sanatorium',
      },
    ],
  },
];

const MYSTERY_STATUS_LABELS: Record<
  MysteryStageStatus,
  'Locked' | 'Ready' | 'In Progress' | 'Resolved / Depleted'
> = {
  locked: 'Locked',
  ready: 'Ready',
  in_progress: 'In Progress',
  depleted: 'Resolved / Depleted',
};

const MYSTERY_STATUS_BADGE_CLASSES: Record<MysteryStageStatus, string> = {
  locked: 'bg-[#192327] border-[#94A3B8]/35 text-[#94A3B8]',
  ready: 'bg-[#71BD88]/18 border-[#71BD88]/55 text-[#71BD88]',
  in_progress: 'bg-[#65B5CE]/20 border-[#65B5CE]/60 text-[#98DBEC]',
  depleted: 'bg-[#E8AD55]/15 border-[#E8AD55]/45 text-[#E8AD55]',
};

/**
 * Pure read-only view-model builder for the 3 multi-stage Frontier Mystery Chains.
 * Safely handles legacy saves without Wave 13 mystery nodes and makes one-time
 * anti-farming depletion explicit on every stage.
 */
export function buildMysteryChainsSummary(state: GameState): FrontierMysteryChainsSummary {
  const safeNodes = Array.isArray(state?.worldNodes) ? state.worldNodes : [];
  const safeExpeditions = Array.isArray(state?.activeExpeditions) ? state.activeExpeditions : [];

  const chains = FRONTIER_MYSTERY_CHAIN_DEFS.map((def): FrontierMysteryChainCard => {
    const stages: MysteryChainStageSummary[] = def.stages.map((stageDef, idx) => {
      const node = safeNodes.find((n) => n.id === stageDef.nodeId);
      const activeExp = safeExpeditions.find((e) => e.nodeId === stageDef.nodeId) ?? null;
      const presentInState = Boolean(node);
      const discovered = Boolean(node?.discovered);
      const resolved = Boolean(node?.resolved);
      const returningCargo = Boolean(activeExp && activeExp.status === 'returning');

      let status: MysteryStageStatus = 'locked';
      if (resolved) {
        status = 'depleted';
      } else if (activeExp) {
        status = 'in_progress';
      } else if (discovered) {
        status = 'ready';
      }

      return {
        nodeId: stageDef.nodeId,
        stageNumber: idx + 1,
        stageLabel: `Stage ${idx + 1}`,
        name: node?.name ?? stageDef.fallbackName,
        status,
        statusLabel: MYSTERY_STATUS_LABELS[status],
        presentInState,
        discovered,
        resolved,
        returningCargo,
        expeditionStatus: activeExp?.status ?? null,
        resolvedDay: typeof node?.resolvedDay === 'number' ? node.resolvedDay : null,
        resolvedOutcome: node?.resolvedOutcome ?? null,
        unlockHint: stageDef.unlockHint,
      };
    });

    const completedStages = stages.filter((s) => s.status === 'depleted').length;
    const totalStages = stages.length;

    let chainStatus: MysteryStageStatus = 'locked';
    if (completedStages === totalStages) {
      chainStatus = 'depleted';
    } else if (stages.some((s) => s.status === 'in_progress')) {
      chainStatus = 'in_progress';
    } else if (stages.some((s) => s.status === 'ready')) {
      chainStatus = 'ready';
    }

    const focusStage =
      stages.find((s) => s.status === 'in_progress' && s.presentInState) ??
      stages.find((s) => s.status === 'ready' && s.presentInState) ??
      [...stages].reverse().find((s) => s.status === 'depleted' && s.presentInState) ??
      stages.find((s) => s.presentInState) ??
      null;

    const antiFarmingNote =
      completedStages === totalStages
        ? 'One-time chain cleared — all sites permanently depleted.'
        : completedStages > 0
          ? 'Cleared stages are permanently depleted (one-time discovery).'
          : 'Each stage yields one-time discovery salvage.';

    return {
      id: def.id,
      title: def.title,
      subtitle: def.subtitle,
      stages,
      status: chainStatus,
      statusLabel: MYSTERY_STATUS_LABELS[chainStatus],
      completedStages,
      totalStages,
      focusNodeId: focusStage?.nodeId ?? null,
      focusNodeLabel: focusStage ? focusStage.name : stages[0].name,
      canFocus: Boolean(focusStage),
      antiFarmingNote,
    };
  }) as [FrontierMysteryChainCard, FrontierMysteryChainCard, FrontierMysteryChainCard];

  const completedChains = chains.filter((c) => c.status === 'depleted').length;
  const resolvedStages = chains.reduce((acc, c) => acc + c.completedStages, 0);
  const totalStages = chains.reduce((acc, c) => acc + c.totalStages, 0);

  return {
    chains,
    completedChains,
    totalChains: chains.length,
    resolvedStages,
    totalStages,
  };
}

/**
 * Pure read-only view-model builder for Wave 13 Safe Surplus Autonomous Frontier Scouting.
 * Mirrors every safety, surplus, day, emergency, and 4-day cooldown gate in `stepAutonomousScouting`
 * without mutating `state` (safe on fresh, active, and legacy saves).
 */
export function buildAutoScoutingHudSummary(state: GameState): AutoScoutingHudSummary {
  const s = state as StateWithWorldDepth;
  const safePawns = Array.isArray(s?.pawns) ? s.pawns : [];
  const safeTiles = Array.isArray(s?.tiles) ? s.tiles : [];
  const safeNodes = Array.isArray(s?.worldNodes) ? s.worldNodes : [];
  const safeExps = Array.isArray(s?.activeExpeditions) ? s.activeExpeditions : [];

  const scoutState = getAutonomousScoutingState(state);
  const autopilotOn = Boolean(s?.autopilot?.enabled === true && handsFreeActive(state));

  const day = Math.max(1, Math.floor(s?.day ?? 1));
  const fl = s?.firstLight;
  const firstLightGating = Boolean(
    fl && fl.enabled && fl.stage !== 'aftermath_open' && fl.stage !== 'skipped'
  );
  const dayOk = day >= 6 && !firstLightGating;

  const livingColonists = safePawns.filter((p) => p.faction === 'colony' && !p.dead);
  const healthyAtCamp = livingColonists.filter(
    (p) =>
      !p.awayOnExpeditionId &&
      !p.downed &&
      (p.bleeding ?? 0) <= 0 &&
      p.hp >= p.maxHp * 0.85 &&
      (p.food ?? 100) >= 35 &&
      (p.mood ?? 100) >= 35
  );
  const pop = livingColonists.length;
  const healthyCount = healthyAtCamp.length;
  const popOk = healthyCount >= 4;

  const currentMeals = Math.max(0, Math.round(s?.resources?.meal ?? 0));
  const requiredMeals = pop * 4 + 4;
  const mealsOk = currentMeals >= requiredMeals;

  const emergencies: string[] = [];
  if (s?.defense || s?.pendingRaidNegotiation) {
    emergencies.push('Active raid');
  }
  const hasHostiles = safePawns.some(
    (p) =>
      !p.dead &&
      !p.downed &&
      !p.fleeing &&
      (p.faction === 'raider' || p.faction === 'animal')
  );
  if (hasHostiles) {
    emergencies.push('Hostiles on map');
  }
  const hasActiveFire = safeTiles.some(
    (row) => Array.isArray(row) && row.some((t) => (t?.fire ?? 0) > 0)
  );
  if (hasActiveFire) {
    emergencies.push('Active fire');
  }
  const anyDownedOrBleeding = livingColonists.some(
    (p) => p.downed || (p.bleeding ?? 0) > 0 || p.hp < p.maxHp * 0.7
  );
  if (anyDownedOrBleeding) {
    emergencies.push('Wounded/downed colonist');
  }
  const safetyOk = emergencies.length === 0;

  const COOLDOWN_DAYS = 4;
  const worldDay = safeResolveWorldCalendar(s).worldDay;
  const hasPriorDispatch = Boolean(scoutState && scoutState.lastDispatchDay > -900);
  const colElapsed = hasPriorDispatch ? day - scoutState!.lastDispatchDay : COOLDOWN_DAYS;
  const worldElapsed = hasPriorDispatch ? worldDay - scoutState!.lastDispatchWorldDay : COOLDOWN_DAYS;
  const cooldownReady =
    !hasPriorDispatch || (colElapsed >= COOLDOWN_DAYS && worldElapsed >= COOLDOWN_DAYS);
  const cooldownRemainingDays = cooldownReady
    ? 0
    : Math.max(1, COOLDOWN_DAYS - Math.min(colElapsed, worldElapsed));

  const activeAutonomousExp = safeExps.find((e) => {
    const ext = e as Expedition & { autonomous?: boolean };
    return (
      ext.autonomous === true ||
      (Boolean(scoutState?.activeAutonomousExpId) && scoutState?.activeAutonomousExpId === ext.id)
    );
  });
  const otherExpeditionActive = !activeAutonomousExp && safeExps.length > 0;

  const unresolvedTargetsCount = safeNodes.filter(
    (n) => n.discovered && !n.resolved && n.kind !== 'echo_city' && n.id !== 'owed_life_kin'
  ).length;

  let activeMission: AutoScoutingActiveMissionView | null = null;
  if (activeAutonomousExp) {
    const scoutPawn = safePawns.find((p) => p.id === activeAutonomousExp.pawnIds[0]);
    const phaseLabel =
      activeAutonomousExp.status === 'dilemma'
        ? 'Resolving site'
        : activeAutonomousExp.status === 'returning'
          ? 'Returning with cargo'
          : 'En route';
    activeMission = {
      expeditionId: activeAutonomousExp.id,
      nodeId: activeAutonomousExp.nodeId,
      nodeName: activeAutonomousExp.nodeName,
      scoutName: scoutPawn?.name ?? 'Volunteer Scout',
      phase: activeAutonomousExp.status,
      phaseLabel,
    };
  }

  let status: 'active' | 'waiting' = 'waiting';
  let phase: 'in_field' | 'ready' | 'waiting' = 'waiting';
  let headline = 'Waiting for scouting conditions';

  if (activeMission) {
    status = 'active';
    phase = 'in_field';
    headline = `${activeMission.scoutName} at ${activeMission.nodeName} (${activeMission.phaseLabel})`;
  } else if (s?.gameOver || s?.victory) {
    headline = 'Campaign ended';
  } else if (!autopilotOn) {
    headline = 'Autopilot off (manual play)';
  } else if (otherExpeditionActive) {
    headline = 'Manual expedition already active';
  } else if (!dayOk) {
    headline = firstLightGating
      ? 'Waiting for First Light to complete'
      : `Unlocks on Day 6 (Day ${day}/6)`;
  } else if (!safetyOk) {
    headline = `Blocked by emergency: ${emergencies[0]}`;
  } else if (!cooldownReady) {
    headline = `Cooldown active (${cooldownRemainingDays}d left)`;
  } else if (!popOk) {
    headline = `Needs 4+ healthy colonists at camp (${healthyCount}/4)`;
  } else if (!mealsOk) {
    headline = `Needs meal surplus (${currentMeals}/${requiredMeals} meals)`;
  } else if (unresolvedTargetsCount === 0) {
    headline = 'All charted mystery sites already cleared';
  } else {
    status = 'active';
    phase = 'ready';
    headline = `Ready to dispatch surplus scout (${unresolvedTargetsCount} charted site${unresolvedTargetsCount === 1 ? '' : 's'})`;
  }

  const gates: AutoScoutingHudSummary['gates'] = [
    {
      id: 'pop',
      label: 'Pop',
      passed: popOk,
      detail: `${healthyCount}/4 healthy`,
    },
    {
      id: 'meals',
      label: 'Meals Surplus',
      passed: mealsOk,
      detail: `${currentMeals}/${requiredMeals}`,
    },
    {
      id: 'safety',
      label: 'Safety',
      passed: safetyOk,
      detail: safetyOk ? '0 emergencies' : emergencies[0],
    },
    {
      id: 'cooldown',
      label: 'Cooldown',
      passed: cooldownReady,
      detail: cooldownReady ? 'Ready' : `${cooldownRemainingDays}d left`,
    },
  ];

  // Build latest persistent autonomous scout report (if any dispatch/resolution occurred)
  let lastReport: AutoScoutingLastReportView | null = null;
  const recentNodes = Array.isArray(scoutState?.recentNodes) ? scoutState.recentNodes : [];
  const lastNodeId = recentNodes.length > 0 ? recentNodes[recentNodes.length - 1] : null;
  const scoutKnowledge = s?.geopoliticsLegacy17?.version === 1
    ? (s.geopoliticsLegacy17.scoutKnowledge ?? [])
    : [];

  if (lastNodeId || (scoutState && (scoutState.totalDispatches > 0 || scoutState.totalResolved > 0))) {
    const knowledgeMatch = lastNodeId
      ? [...scoutKnowledge].reverse().find((k) => k.siteId === lastNodeId)
      : scoutKnowledge[scoutKnowledge.length - 1];
    const targetNodeId = lastNodeId ?? knowledgeMatch?.siteId ?? '';
    const nodeMatch = targetNodeId ? safeNodes.find((n) => n.id === targetNodeId) : undefined;
    const siteName = knowledgeMatch?.siteName ?? nodeMatch?.name ?? (targetNodeId || 'Frontier Site');
    const outcome =
      knowledgeMatch?.hazardNotes?.[0] ??
      nodeMatch?.resolvedOutcome ??
      (activeMission
        ? `${activeMission.scoutName} is currently ${activeMission.phaseLabel.toLowerCase()}.`
        : scoutState && scoutState.totalResolved > 0
          ? 'Site scouted safely and physical cargo returned to camp.'
          : 'Autonomous scout dispatched to frontier site.');

    lastReport = {
      nodeId: targetNodeId,
      siteName,
      scoutName: knowledgeMatch?.scoutName ?? activeMission?.scoutName ?? null,
      day: hasPriorDispatch ? scoutState!.lastDispatchDay : null,
      outcome,
      canFocusSite: Boolean(targetNodeId && nodeMatch),
    };
  }

  return {
    status,
    statusLabel: status === 'active' ? 'Active' : 'Waiting',
    phase,
    headline,
    autopilotOn,
    day,
    dayOk,
    firstLightGating,
    healthyAtCampCount: healthyCount,
    livingColonistsCount: pop,
    currentMeals,
    requiredMeals,
    emergencies,
    cooldownRemainingDays,
    lastDispatchDay: hasPriorDispatch ? scoutState!.lastDispatchDay : null,
    totalDispatches: scoutState?.totalDispatches ?? 0,
    totalResolved: scoutState?.totalResolved ?? 0,
    unresolvedTargetsCount,
    gates,
    activeMission,
    lastReport,
  };
}

export interface WorldTradePulseDelta {
  resource: RegionalMarketCommodity;
  label: string;
  deltaPct: number;
  pillText: string;
}

export interface WorldTradePulseSummary {
  day: number;
  eventId: RegionalMarketEventId;
  eventName: string;
  headline: string;
  daysRemaining: number;
  daysRemainingLabel: string;
  topBoom: WorldTradePulseDelta | null;
  topGlut: WorldTradePulseDelta | null;
  effectiveMultipliers: Record<RegionalMarketCommodity, number>;
  openContractsCount: number;
  readyContractsCount: number;
  contractsBadgeText: string;
}

const WORLD_TRADE_PULSE_LABELS: Record<RegionalMarketCommodity, string> = {
  wood: 'Wood',
  stone: 'Stone',
  steel: 'Steel',
  raw_food: 'Raw Food',
  meal: 'Meals',
  medicine: 'Medicine',
};

/**
 * Pure read-only view-model builder for the WorldModal Frontier Trade Pulse strip.
 * Performs ZERO mutations on `state` and safely handles sparse/legacy saves.
 */
export function buildWorldTradePulseSummary(state: GameState): WorldTradePulseSummary {
  const day = Math.max(1, Math.floor(state?.day ?? 1));
  const safeState: GameState =
    Array.isArray(state?.pawns) && state?.resources
      ? state
      : ({
          ...(state ?? {}),
          day,
          pawns: Array.isArray(state?.pawns) ? state.pawns : [],
          resources: state?.resources ?? {
            wood: 0,
            steel: 0,
            stone: 0,
            raw_food: 0,
            meal: 0,
            medicine: 0,
            silver: 0,
          },
        } as GameState);

  const regional = getRegionalMarketModifiers(safeState);
  const deltas: WorldTradePulseDelta[] = REGIONAL_MARKET_COMMODITIES.map((resource) => {
    const mult = regional.effectiveMultipliers[resource] ?? 1;
    const deltaPct = Math.round((mult - 1) * 100);
    const label = WORLD_TRADE_PULSE_LABELS[resource];
    const pillText =
      deltaPct > 0
        ? `${label} +${deltaPct}%`
        : deltaPct < 0
          ? `${label} ${deltaPct}%`
          : `${label} Steady`;
    return { resource, label, deltaPct, pillText };
  });

  const topBoom =
    deltas
      .filter((d) => d.deltaPct >= 3)
      .sort((a, b) => b.deltaPct - a.deltaPct || a.resource.localeCompare(b.resource))[0] ?? null;

  const topGlut =
    deltas
      .filter((d) => d.deltaPct <= -3)
      .sort((a, b) => a.deltaPct - b.deltaPct || a.resource.localeCompare(b.resource))[0] ?? null;

  const openContracts = getOpenArtisanContracts(safeState);
  const campaignLocked = Boolean(safeState.gameOver || safeState.victory);
  const readyContractsCount = campaignLocked
    ? 0
    : openContracts.filter(
        (c) => getArtisanContractInventoryCount(safeState, c) >= Math.max(1, c.quantityRequired)
      ).length;
  const openContractsCount = openContracts.length;
  const contractsBadgeText =
    readyContractsCount > 0
      ? `${readyContractsCount} Artisan Ready (${openContractsCount} Open)`
      : openContractsCount > 0
        ? `${openContractsCount} Artisan Open`
        : 'No Artisan Contracts';

  const daysRemaining = regional.daysRemaining;
  const daysRemainingLabel =
    daysRemaining === 0 ? 'Shifts next dawn' : `${daysRemaining}d remaining`;

  return {
    day,
    eventId: regional.eventId,
    eventName: regional.name,
    headline: regional.headline,
    daysRemaining,
    daysRemainingLabel,
    topBoom,
    topGlut,
    effectiveMultipliers: { ...regional.effectiveMultipliers },
    openContractsCount,
    readyContractsCount,
    contractsBadgeText,
  };
}

export type FrontierRelicUiStatus = 'undiscovered' | 'recovered' | 'installed';

export interface FrontierRelicUiCard {
  id: FrontierRelicId;
  name: string;
  uniqueBadge: string;
  sourceNodeId: string;
  sourceNodeName: string;
  sourceStage: 2 | 3;
  sourceChainTitle: string;
  sourceVaultHint: string;
  provenanceLine: string | null;
  vaultDiscovered: boolean;
  effectLabel: string;
  description: string;
  status: FrontierRelicUiStatus;
  statusLabel: 'Undiscovered' | 'Recovered' | 'Installed';
  discoveredDay: number | null;
  installedDay: number | null;
  steelCost: number;
  stoneCost: number;
  installButtonLabel: string;
  missingSteel: number;
  missingStone: number;
  affordable: boolean;
  canInstall: boolean;
  disabledReason: string | null;
  shortfallHint: string | null;
}

export interface FrontierRelicsUiViewModel {
  discoveredCount: number;
  installedCount: number;
  totalCount: number;
  pendingInstallCount: number;
  headerCountLabel: string;
  steelStock: number;
  stoneStock: number;
  campaignLocked: boolean;
  modifiers: FrontierRelicModifiers;
  summaryLine: string;
  chronicle: FrontierRelicLoreChronicle;
  relics: FrontierRelicUiCard[];
}

const FRONTIER_RELIC_MODIFIER_LABELS: Readonly<Record<FrontierRelicId, string>> = {
  archon_solar_lens: '+15% Solar Output',
  orbital_star_compass: '-20% Expedition Travel',
  cryo_seed_vault: '+18% Cold Crop Resilience',
};

const RELIC_STATUS_BADGE_CLASSES: Readonly<Record<FrontierRelicUiStatus, string>> = {
  undiscovered: 'bg-[#11191C] border-[#94A3B8]/35 text-[#94A3B8]',
  recovered: 'bg-[#E8AD55]/15 border-[#E8AD55]/55 text-[#FFCA80]',
  installed: 'bg-[#71BD88]/18 border-[#71BD88]/55 text-[#9BDFAC]',
};

function makeSafeRelicReadState(state: GameState | null | undefined): GameState {
  const s = (state && typeof state === 'object' ? state : {}) as Partial<GameState>;
  const day =
    typeof s.day === 'number' && Number.isFinite(s.day) ? Math.max(1, Math.floor(s.day)) : 1;
  return {
    ...s,
    day,
    colonyName: typeof s.colonyName === 'string' && s.colonyName.trim() ? s.colonyName : 'Frontier Camp',
    pawns: Array.isArray(s.pawns) ? s.pawns : [],
    worldNodes: Array.isArray(s.worldNodes) ? s.worldNodes : [],
    resources:
      s.resources && typeof s.resources === 'object'
        ? s.resources
        : {
            wood: 0,
            steel: 0,
            stone: 0,
            raw_food: 0,
            meal: 0,
            medicine: 0,
            silver: 0,
          },
  } as GameState;
}

/**
 * Pure read-only view-model builder for the Ancient Frontier Relics panel in WorldModal.
 * Performs ZERO mutations on `state` and safely handles fresh, sparse, or legacy saves.
 */
export function buildFrontierRelicsUiViewModel(state: GameState): FrontierRelicsUiViewModel {
  const safeState = makeSafeRelicReadState(state);
  const summary = getInstalledRelicsSummary(safeState);
  const chronicle = getRelicLoreChronicle(safeState);
  const chronicleById = new Map(chronicle.entries.map((e) => [e.id, e]));
  const steelStock = Math.max(0, Math.floor(safeState.resources?.steel ?? 0));
  const stoneStock = Math.max(0, Math.floor(safeState.resources?.stone ?? 0));
  const campaignLocked = Boolean(safeState.gameOver || safeState.victory);
  const discoveredNodeIds = new Set(
    (safeState.worldNodes ?? []).filter((n) => Boolean(n?.discovered)).map((n) => n.id)
  );

  const relics: FrontierRelicUiCard[] = summary.relics.map((item) => {
    const status: FrontierRelicUiStatus = item.installed
      ? 'installed'
      : item.discovered
        ? 'recovered'
        : 'undiscovered';
    const statusLabel: FrontierRelicUiCard['statusLabel'] =
      status === 'installed' ? 'Installed' : status === 'recovered' ? 'Recovered' : 'Undiscovered';
    const steelCost = item.installCost.steel;
    const stoneCost = item.installCost.stone;
    const missingSteel = Math.max(0, steelCost - steelStock);
    const missingStone = Math.max(0, stoneCost - stoneStock);
    const affordable = missingSteel === 0 && missingStone === 0;
    const canInstall = status === 'recovered' && affordable && !campaignLocked;

    let shortfallHint: string | null = null;
    if (status === 'recovered' && !affordable) {
      if (missingSteel > 0 && missingStone > 0) {
        shortfallHint = `Need ${missingSteel} more Steel & ${missingStone} more Stone (${steelStock}/${steelCost} Steel · ${stoneStock}/${stoneCost} Stone)`;
      } else if (missingSteel > 0) {
        shortfallHint = `Need ${missingSteel} more Steel (${steelStock}/${steelCost} Steel)`;
      } else {
        shortfallHint = `Need ${missingStone} more Stone (${stoneStock}/${stoneCost} Stone)`;
      }
    }

    const stageLabel = `Stage-${item.sourceStage} Vault`;
    let disabledReason: string | null = null;
    if (status === 'installed') {
      disabledReason = 'Already mounted on the town square pedestal.';
    } else if (status === 'undiscovered') {
      disabledReason = `Explore ${stageLabel} (${item.sourceNodeName}) to recover.`;
    } else if (campaignLocked) {
      disabledReason = 'Cannot install relics after the campaign ends.';
    } else if (shortfallHint) {
      disabledReason = shortfallHint;
    }

    const chronEntry = chronicleById.get(item.id);
    let provenanceLine: string | null = null;
    if (chronEntry) {
      const recoveredTxt =
        chronEntry.discoveredDay !== null
          ? `Recovered Day ${chronEntry.discoveredDay}`
          : 'Recovered';
      provenanceLine =
        status === 'installed'
          ? chronEntry.installedDay !== null
            ? `${recoveredTxt} · Mounted Day ${chronEntry.installedDay}`
            : `${recoveredTxt} · Mounted on Pedestal`
          : `${recoveredTxt} · Ready for Pedestal`;
    }

    return {
      id: item.id,
      name: item.name,
      uniqueBadge: '1-of-1 Unique',
      sourceNodeId: item.sourceNodeId,
      sourceNodeName: item.sourceNodeName,
      sourceStage: item.sourceStage,
      sourceChainTitle: item.sourceChainTitle,
      sourceVaultHint: `${stageLabel}: ${item.sourceNodeName}`,
      provenanceLine,
      vaultDiscovered: discoveredNodeIds.has(item.sourceNodeId),
      effectLabel: FRONTIER_RELIC_MODIFIER_LABELS[item.id] ?? item.effectLabel,
      description: item.description,
      status,
      statusLabel,
      discoveredDay: item.discoveredDay,
      installedDay: item.installedDay,
      steelCost,
      stoneCost,
      installButtonLabel: `Install (${steelCost} Steel · ${stoneCost} Stone)`,
      missingSteel,
      missingStone,
      affordable,
      canInstall,
      disabledReason,
      shortfallHint,
    };
  });

  return {
    discoveredCount: summary.discoveredCount,
    installedCount: summary.installedCount,
    totalCount: summary.totalCatalogCount,
    pendingInstallCount: summary.pendingInstallIds.length,
    headerCountLabel: `${summary.discoveredCount}/${summary.totalCatalogCount} Discovered · ${summary.installedCount} Installed`,
    steelStock,
    stoneStock,
    campaignLocked,
    modifiers: { ...summary.modifiers },
    summaryLine: summary.summaryLine,
    chronicle,
    relics,
  };
}

export interface FrontierRelicInstallActionResult extends Omit<FrontierRelicInstallResult, 'reason'> {
  reason?: FrontierRelicInstallResult['reason'] | 'campaign_inactive';
}

/**
 * Interactive action wrapper: Installs a recovered 1-of-1 Frontier Relic onto the colony
 * town pedestal, atomically deducting 10 Steel and 8 Stone via `installFrontierRelic`.
 * Safe on sparse/legacy/ended saves with ZERO partial mutations on failure.
 */
export function installFrontierRelicAction(
  state: GameState,
  relicId: FrontierRelicId
): FrontierRelicInstallActionResult {
  const safeRead = makeSafeRelicReadState(state);
  const currentSummary = getInstalledRelicsSummary(safeRead);

  if (!state || typeof state !== 'object') {
    return {
      ok: false,
      relicId,
      reason: 'invalid_relic',
      costDeducted: { steel: 0, stone: 0 },
      modifiers: currentSummary.modifiers,
      message: 'Colony state is unavailable.',
    };
  }
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      relicId,
      reason: 'campaign_inactive',
      costDeducted: { steel: 0, stone: 0 },
      modifiers: currentSummary.modifiers,
      message: 'Cannot install relics after the campaign ends.',
    };
  }
  if (!state.resources || typeof state.resources !== 'object') {
    const target = currentSummary.relics.find((r) => r.id === relicId);
    if (!target) {
      return {
        ok: false,
        relicId,
        reason: 'invalid_relic',
        costDeducted: { steel: 0, stone: 0 },
        modifiers: currentSummary.modifiers,
        message: 'Unknown frontier relic.',
      };
    }
    if (!target.discovered) {
      return {
        ok: false,
        relicId,
        reason: 'not_discovered',
        costDeducted: { steel: 0, stone: 0 },
        modifiers: currentSummary.modifiers,
        message: `${target.name} has not been discovered yet — explore ${target.sourceNodeName} first.`,
      };
    }
    if (target.installed) {
      return {
        ok: false,
        relicId,
        reason: 'already_installed',
        costDeducted: { steel: 0, stone: 0 },
        modifiers: currentSummary.modifiers,
        message: `${target.name} is already mounted on its colony pedestal.`,
      };
    }
    return {
      ok: false,
      relicId,
      reason: 'insufficient_resources',
      costDeducted: { steel: 0, stone: 0 },
      missing: { steel: target.installCost.steel, stone: target.installCost.stone },
      modifiers: currentSummary.modifiers,
      message: `Need ${target.installCost.steel} Steel and ${target.installCost.stone} Stone to mount ${target.name}.`,
    };
  }

  return installFrontierRelic(state, relicId);
}

export interface FrontlineWireEventView {
  id: string;
  worldDay: number;
  dayLabel: string;
  kind: WorldFrontlineEventKind;
  kindLabel: 'Trade Treaty' | 'Regional Shortage' | 'Border Clash';
  tone: 'positive' | 'warning' | 'danger';
  corridorName: string;
  headline: string;
  impactSummary: string;
  involvedFactions: string[];
}

export interface FrontlineWireUiViewModel {
  isEmpty: boolean;
  eventCount: number;
  maxEvents: number;
  countBadgeText: string;
  emptyStateHeadline: string;
  emptyStateBody: string;
  events: FrontlineWireEventView[];
}

const MAX_FRONTLINE_WIRE_DISPLAY = 6;

const FRONTLINE_KIND_META: Readonly<
  Record<
    WorldFrontlineEventKind,
    { label: FrontlineWireEventView['kindLabel']; tone: FrontlineWireEventView['tone']; badgeClass: string }
  >
> = {
  trade_treaty: {
    label: 'Trade Treaty',
    tone: 'positive',
    badgeClass: 'bg-[#71BD88]/18 border-[#71BD88]/50 text-[#9BDFAC]',
  },
  regional_shortage: {
    label: 'Regional Shortage',
    tone: 'warning',
    badgeClass: 'bg-[#E8AD55]/15 border-[#E8AD55]/50 text-[#FFCA80]',
  },
  border_clash: {
    label: 'Border Clash',
    tone: 'danger',
    badgeClass: 'bg-[#E56358]/18 border-[#E56358]/50 text-[#F49A92]',
  },
};

function sanitizeFrontlineWireText(raw: string | undefined | null): string {
  if (typeof raw !== 'string') return '';
  let text = raw
    .replace(/\[Histfig\]\s*/gi, '')
    .replace(/\bHISTFIG\b[:\s-]*/gi, '')
    .replace(/\bHistfig\b[:\s-]*/g, '')
    .replace(/\s*\((?:alive|dead|imprisoned|exiled)\)/gi, '')
    .replace(/\boutlander_union\b/gi, 'Outlander Union')
    .replace(/\bstarfarer_guild\b/gi, 'Starfarer Guild')
    .replace(/\bbloodclaw_pirates\b/gi, 'Bloodclaw Raiders')
    .replace(/\bmechanoid_hive\b/gi, 'Drift Automatons')
    .replace(/\b(?:frontline|histfig|corridor|node|pawn|col|echo|arc|quest|event|offer)_[a-z0-9_-]+\b/gi, '')
    .replace(/(?<=[.!?])\s+\d{1,4}$/g, '')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  // Strip duplicated leading "Day N: Frontier Dispatch — " prefix so card chrome displays Day cleanly once
  text = text.replace(/^Day\s+\d+:\s*(?:Frontier\s+(?:Dispatch|Wire)\s*[—:-]\s*)?/i, '').trim();
  return text;
}

function sanitizeFrontlineEntityName(raw: string | undefined | null, fallback: string): string {
  const cleaned = sanitizeFrontlineWireText(raw)
    .replace(/^[-–—:·,\s]+|[-–—:·,\s]+$/g, '')
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Pure read-only view-model builder for the Frontier Frontline Wire panel in WorldModal.
 * Displays up to 6 external world events with clean frontier journalism (zero raw IDs,
 * zero `[Histfig]`, zero `(alive)`/`(dead)` tags) and a calm Day-1 empty state.
 * Performs ZERO mutations on `state` and safely handles fresh, sparse, or legacy saves.
 */
export function buildFrontlineWireUiViewModel(state: GameState): FrontlineWireUiViewModel {
  const safeState = makeSafeRelicReadState(state);
  const rawEvents: WorldFrontlineEvent[] = getWorldFrontlineEvents(safeState);

  const normalized: FrontlineWireEventView[] = rawEvents
    .filter((ev): ev is WorldFrontlineEvent => Boolean(ev && typeof ev === 'object'))
    .slice(-MAX_FRONTLINE_WIRE_DISPLAY)
    .reverse()
    .map((ev, idx) => {
      const kind: WorldFrontlineEventKind =
        ev.kind === 'trade_treaty' || ev.kind === 'regional_shortage' || ev.kind === 'border_clash'
          ? ev.kind
          : 'trade_treaty';
      const meta = FRONTLINE_KIND_META[kind];
      const worldDay =
        typeof ev.worldDay === 'number' && Number.isFinite(ev.worldDay)
          ? Math.max(1, Math.floor(ev.worldDay))
          : 1;
      const corridorName = sanitizeFrontlineEntityName(ev.corridorName, 'Frontier Trade Route');
      const involvedFactions = Array.isArray(ev.involvedFactions)
        ? ev.involvedFactions
            .map((name) => sanitizeFrontlineEntityName(name, ''))
            .filter((name, i, arr) => name.length > 0 && arr.indexOf(name) === i)
            .slice(0, 3)
        : [];
      const fallbackHeadline =
        kind === 'trade_treaty'
          ? `Regional factions ratified a caravan agreement along ${corridorName}.`
          : kind === 'regional_shortage'
            ? `Supply shortages tightened frontier freight along ${corridorName}.`
            : `Border skirmishes disrupted outer patrols along ${corridorName}.`;
      const headline = sanitizeFrontlineWireText(ev.headline) || fallbackHeadline;
      const impactSummary =
        sanitizeFrontlineWireText(ev.impactSummary) ||
        `Regional conditions shifted along ${corridorName}.`;

      return {
        id: typeof ev.id === 'string' && ev.id.trim().length > 0 ? ev.id : `wire-${worldDay}-${idx}`,
        worldDay,
        dayLabel: `Day ${worldDay}`,
        kind,
        kindLabel: meta.label,
        tone: meta.tone,
        corridorName,
        headline,
        impactSummary,
        involvedFactions,
      };
    });

  return {
    isEmpty: normalized.length === 0,
    eventCount: normalized.length,
    maxEvents: MAX_FRONTLINE_WIRE_DISPLAY,
    countBadgeText:
      normalized.length === 0
        ? 'Quiet Wire'
        : `${normalized.length}/${MAX_FRONTLINE_WIRE_DISPLAY} Dispatches`,
    emptyStateHeadline: 'Frontier Wire Quiet',
    emptyStateBody:
      'Distant factions have not broadcast new treaties, shortages, or border clashes yet. Regional dispatches begin arriving after Day 2.',
    events: normalized,
  };
}

// ============================================================================
// Wave 25 Track 1 — Frontier Diplomacy, Gift Caravan & Allied Rangers UI Model
// ============================================================================

export interface FactionDiplomacyGiftOptionView {
  resource: DiplomaticGiftResource;
  qty: number;
  label: string;
  available: number;
  estimatedGoodwillGain: number;
  canAfford: boolean;
  onCooldown: boolean;
  cooldownDaysLeft: number;
  canSend: boolean;
  disabledReason: string | null;
}

export interface FactionAlliedAidStatusView {
  isAlly: boolean;
  minGoodwill: number;
  goodwillCost: number;
  hasActiveRaid: boolean;
  onCooldown: boolean;
  cooldownDaysLeft: number;
  squadActive: boolean;
  canCallAid: boolean;
  statusLabel: string;
  disabledReason: string | null;
}

export interface FactionDiplomacyActionCardView {
  factionId: FactionId;
  factionName: string;
  color: string;
  goodwill: number;
  signedGoodwill: string;
  stanceLabel: string;
  stanceColor: string;
  isAlly: boolean;
  atMaxGoodwill: boolean;
  giftOnCooldown: boolean;
  giftCooldownDaysLeft: number;
  giftOptions: FactionDiplomacyGiftOptionView[];
  alliedAid: FactionAlliedAidStatusView;
}

export interface FactionDiplomacyActionsViewModel {
  hasActiveRaid: boolean;
  activeRaiderCount: number;
  squadActive: boolean;
  activeRangerCount: number;
  allyCount: number;
  readyAidCount: number;
  campaignEnded: boolean;
  factions: FactionDiplomacyActionCardView[];
}

type StateWithWorldDiplomacy = GameState & {
  worldDiplomacy?: WorldDiplomacyState;
};

type FactionWithHostilityFlag = FactionState & {
  permanentlyHostile?: boolean;
};

const DIPLOMATIC_GIFT_PRESETS: ReadonlyArray<{
  resource: DiplomaticGiftResource;
  qty: number;
  label: string;
  resourceName: string;
}> = [
  { resource: 'silver', qty: 25, label: '25 Silver', resourceName: 'Silver' },
  { resource: 'meal', qty: 8, label: '8 Meals', resourceName: 'Meals' },
  { resource: 'medicine', qty: 3, label: '3 Medicine', resourceName: 'Medicine' },
  { resource: 'steel', qty: 15, label: '15 Steel', resourceName: 'Steel' },
];

function isEligibleDiplomacyFaction(
  faction: FactionState | null | undefined
): faction is FactionState {
  if (!faction || typeof faction !== 'object') return false;
  const extended = faction as FactionWithHostilityFlag;
  if (extended.permanentlyHostile) return false;
  if (faction.id === 'pirate_raiders') return false;
  if (faction.kind === 'pirate' || faction.kind === 'mech') return false;
  if (faction.isEchoColony && faction.strength <= 0) return false;
  return true;
}

function computeDiplomacyCooldownDaysLeft(
  day: number,
  gameTime: number,
  lastDay: number | undefined,
  lastTime: number | undefined,
  cooldownDays: number
): number {
  if (lastDay === undefined || lastTime === undefined) return 0;
  const daysByCalendar = day - lastDay;
  const daysByClock = (gameTime - lastTime) / SECONDS_PER_DAY;
  const elapsed = Math.max(daysByCalendar, daysByClock);
  if (elapsed >= cooldownDays) return 0;
  return Math.max(0.1, Math.ceil((cooldownDays - elapsed) * 10) / 10);
}

/**
 * Pure zero-mutation view-model builder for Frontier Diplomacy gift caravans
 * and Allied Frontier Ranger military aid controls inside WorldModal.
 * Reads `state.factions`, `state.worldDiplomacy`, real `state.resources`, and
 * active non-withdrawing raid state safely across fresh, active, and legacy saves.
 */
export function buildFactionDiplomacyActionsViewModel(
  state: GameState
): FactionDiplomacyActionsViewModel {
  const s = (state ?? {}) as StateWithWorldDiplomacy;
  const day = typeof s.day === 'number' && Number.isFinite(s.day) ? s.day : 1;
  const gameTime = typeof s.gameTime === 'number' && Number.isFinite(s.gameTime) ? s.gameTime : 0;
  const campaignEnded = Boolean(s.gameOver || s.victory);
  const safeResources =
    s.resources && typeof s.resources === 'object'
      ? s.resources
      : {
          wood: 0,
          steel: 0,
          stone: 0,
          raw_food: 0,
          meal: 0,
          medicine: 0,
          silver: 0,
        };
  const safePawns = Array.isArray(s.pawns) ? s.pawns : [];
  const safeFactions = Array.isArray(s.factions) ? s.factions : [];
  const dip = s.worldDiplomacy && typeof s.worldDiplomacy === 'object' ? s.worldDiplomacy : undefined;

  const activeRaiders = Array.isArray(s.pawns) ? getActiveRaidAttackers(s) : [];
  const hasActiveRaid = activeRaiders.length > 0;
  const liveRangers = safePawns.filter((p) => p && isAlliedRanger(p) && !p.dead);
  const sameRaidAlreadyAided =
    Array.isArray(dip?.lastAidRaidIds) &&
    dip.lastAidRaidIds.length > 0 &&
    activeRaiders.some((r) => dip.lastAidRaidIds!.includes(r.id));
  const squadActive = liveRangers.length > 0 || sameRaidAlreadyAided;

  const factions: FactionDiplomacyActionCardView[] = safeFactions
    .filter(isEligibleDiplomacyFaction)
    .map((f) => {
      const goodwill = typeof f.goodwill === 'number' && Number.isFinite(f.goodwill) ? f.goodwill : 0;
      const signedGoodwill = `${goodwill > 0 ? '+' : ''}${Math.round(goodwill)}`;
      const stance = getFactionStance(goodwill);
      const factionName =
        typeof f.name === 'string' && f.name.trim().length > 0
          ? f.name.trim()
          : 'Frontier Faction';
      const atMaxGoodwill = goodwill >= 100;
      const isAlly = goodwill >= ALLIED_AID_MIN_GOODWILL;

      const giftCooldownDaysLeft = computeDiplomacyCooldownDaysLeft(
        day,
        gameTime,
        dip?.lastGiftDayByFaction?.[f.id],
        dip?.lastGiftTimeByFaction?.[f.id],
        DIPLOMATIC_GIFT_COOLDOWN_DAYS
      );
      const giftOnCooldown = giftCooldownDaysLeft > 0;

      const giftOptions: FactionDiplomacyGiftOptionView[] = DIPLOMATIC_GIFT_PRESETS.map((preset) => {
        const rawAvailable =
          typeof safeResources[preset.resource] === 'number' &&
          Number.isFinite(safeResources[preset.resource])
            ? safeResources[preset.resource]
            : 0;
        const available = Math.max(0, Math.floor(rawAvailable));
        const canAfford = rawAvailable >= preset.qty;
        const unitValue = preset.resource === 'silver' ? 1 : BASE_UNIT_PRICES[preset.resource];
        const rawGain = Math.max(
          1,
          Math.min(MAX_DIPLOMATIC_GIFT_GOODWILL_GAIN, Math.round((preset.qty * unitValue) / 5))
        );
        const estimatedGoodwillGain = Math.max(0, Math.min(100 - Math.round(goodwill), rawGain));
        const canSend = !campaignEnded && !atMaxGoodwill && !giftOnCooldown && canAfford;

        let disabledReason: string | null = null;
        if (campaignEnded) {
          disabledReason = 'Colony story has ended.';
        } else if (atMaxGoodwill) {
          disabledReason = 'Already at maximum goodwill (+100).';
        } else if (giftOnCooldown) {
          disabledReason = `Courier cooldown (${giftCooldownDaysLeft}d remaining).`;
        } else if (!canAfford) {
          disabledReason = `Need ${preset.qty} ${preset.resourceName} (have ${available}).`;
        }

        return {
          resource: preset.resource,
          qty: preset.qty,
          label: preset.label,
          available,
          estimatedGoodwillGain,
          canAfford,
          onCooldown: giftOnCooldown,
          cooldownDaysLeft: giftCooldownDaysLeft,
          canSend,
          disabledReason,
        };
      });

      const aidCooldownDaysLeft = computeDiplomacyCooldownDaysLeft(
        day,
        gameTime,
        dip?.lastAidDayByFaction?.[f.id],
        dip?.lastAidTimeByFaction?.[f.id],
        ALLIED_AID_COOLDOWN_DAYS
      );
      const aidOnCooldown = aidCooldownDaysLeft > 0;
      const canCallAid =
        !campaignEnded && isAlly && hasActiveRaid && !squadActive && !aidOnCooldown;

      let statusLabel: string;
      let aidDisabledReason: string | null = null;
      if (campaignEnded) {
        statusLabel = 'Campaign Ended';
        aidDisabledReason = 'Cannot call allied rangers after the colony story has ended.';
      } else if (squadActive) {
        statusLabel = 'Allied Rangers On Field';
        aidDisabledReason = 'An Allied Frontier Ranger squad has already responded to this raid.';
      } else if (!isAlly) {
        statusLabel = `Ally Required (+${ALLIED_AID_MIN_GOODWILL} Goodwill)`;
        aidDisabledReason = `Requires +${ALLIED_AID_MIN_GOODWILL} Goodwill to summon Allied Rangers (currently ${signedGoodwill}).`;
      } else if (aidOnCooldown) {
        statusLabel = `Rangers Regrouping (${aidCooldownDaysLeft}d)`;
        aidDisabledReason = `Rangers are regrouping (${aidCooldownDaysLeft}d cooldown remaining).`;
      } else if (!hasActiveRaid) {
        statusLabel = 'Ready During Raid';
        aidDisabledReason = 'Allied Rangers can only be called during an active raid.';
      } else {
        statusLabel = 'Ready to Deploy';
        aidDisabledReason = null;
      }

      return {
        factionId: f.id,
        factionName,
        color: f.color || '#65B5CE',
        goodwill: Math.round(goodwill),
        signedGoodwill,
        stanceLabel: stance.label,
        stanceColor: stance.color,
        isAlly,
        atMaxGoodwill,
        giftOnCooldown,
        giftCooldownDaysLeft,
        giftOptions,
        alliedAid: {
          isAlly,
          minGoodwill: ALLIED_AID_MIN_GOODWILL,
          goodwillCost: ALLIED_AID_GOODWILL_COST,
          hasActiveRaid,
          onCooldown: aidOnCooldown,
          cooldownDaysLeft: aidCooldownDaysLeft,
          squadActive,
          canCallAid,
          statusLabel,
          disabledReason: aidDisabledReason,
        },
      };
    });

  return {
    hasActiveRaid,
    activeRaiderCount: activeRaiders.length,
    squadActive,
    activeRangerCount: liveRangers.length,
    allyCount: factions.filter((f) => f.isAlly).length,
    readyAidCount: factions.filter((f) => f.alliedAid.canCallAid).length,
    campaignEnded,
    factions,
  };
}

// ============================================================================
// Wave 30: Grand Continental Atlas, Offensive Faction Raids & Norland Shadow Ops
// ============================================================================

export interface WorldAtlasPersistenceSlice {
  version: 1;
  world: GrandWorldMapState;
  activeExpeditions: ActiveWorldExpedition[];
  mapSwitch: MapSwitchState;
  norlandCourt: NorlandCourtCombatState;
  books: KnowledgeBook[];
  bionicStash: string[];
  appliedExtractionIds: string[];
  shadowOpCount: number;
  shadowOpSummaries: GrandAtlasShadowLogView[];
  lastWorldSyncedDay: number;
}

type StateWithGrandAtlas = GameState & {
  grandWorldAtlas?: WorldAtlasPersistenceSlice;
};

export interface GrandAtlasRaiderView {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  shootingSkill: number;
  meleeSkill: number;
  medicalSkill: number;
  weaponLabel: string;
  raidWeaponId: RaidWeaponId;
  armorPct: number;
}

export interface GrandAtlasRivalSettlementView {
  id: string;
  name: string;
  factionId: string;
  factionName: string;
  clanName: string;
  archetype: RaidTargetArchetype;
  archetypeLabel: string;
  regionId: string;
  regionName: string;
  x: number;
  y: number;
  distanceTiles: number;
  defenseRating: number;
  wealthTier: 1 | 2 | 3 | 4;
  prosperity: number;
  hasPortAccess: boolean;
  hasRoadAccess: boolean;
  razed: boolean;
  conquered: boolean;
  playerStanding: number;
  signedStanding: string;
  treatyLabel: string;
  rulerLabel: string;
  heirLabel: string;
  canRaid: boolean;
  disabledReason: string | null;
}

export interface GrandAtlasRaidReadinessView {
  canLaunch: boolean;
  travelMode: RaidTravelMode;
  travelModeLabel: string;
  minMeals: number;
  minMedicine: number;
  minChemfuel: number;
  oneWayDays: number;
  roundTripDays: number;
  netLootCarryKg: number;
  errors: string[];
  firstError: string | null;
}

export interface GrandAtlasShadowTargetView {
  factionId: string;
  factionName: string;
  clanName: string;
  archetypeLabel: string;
  rulerName: string;
  rulerTitle: string;
  heirName: string;
  heirTitle: string;
  playerStanding: number;
  signedStanding: string;
  treatyLabel: string;
}

export interface GrandAtlasShadowOpOptionView {
  kind: ShadowOpKind;
  label: string;
  description: string;
  costSilver: number;
  canAfford: boolean;
  canExecute: boolean;
  disabledReason: string | null;
  successChancePct: number;
  detectionChancePct: number;
}

export interface GrandAtlasShadowLogView {
  id: string;
  day: number;
  label: string;
  targetName: string;
  succeeded: boolean;
  detected: boolean;
  silverSpent: number;
  summary: string;
}

export interface GrandAtlasUiViewModel {
  seed: number;
  worldDay: number;
  world: GrandWorldMapState;
  regionCount: number;
  powerCount: number;
  activeExpeditions: ActiveWorldExpedition[];
  activeAssault: TacticalAssaultState | null;
  completedRaidsCount: number;
  recentRaidHistory: CompactRaidHistoryEntry[];
  availableMeals: number;
  availableMedicine: number;
  availableChemfuel: number;
  availableSilver: number;
  availableSteel: number;
  availableComponents: number;
  eligibleRaiders: GrandAtlasRaiderView[];
  selectedSquadIds: string[];
  rivalSettlements: GrandAtlasRivalSettlementView[];
  selectedSettlement: GrandAtlasRivalSettlementView | null;
  selectedRegionId: string;
  raidTravelMode: RaidTravelMode;
  raidReadiness: GrandAtlasRaidReadinessView;
  shadowOps: {
    availableSilver: number;
    bestAgentName: string;
    bestAgentSkill: number;
    targets: GrandAtlasShadowTargetView[];
    selectedTarget: GrandAtlasShadowTargetView | null;
    operations: GrandAtlasShadowOpOptionView[];
    stolenBooks: Array<{ id: string; title: string; copies: number }>;
    bionicStashCount: number;
    recentLogs: GrandAtlasShadowLogView[];
  };
  campaignEnded: boolean;
}

export interface BuildGrandAtlasOptions {
  selectedRegionId?: string | null;
  selectedSettlementId?: string | null;
  selectedSquadIds?: readonly string[];
  travelMode?: RaidTravelMode;
  shadowTargetFactionId?: string | null;
}

export interface GrandWorldExpeditionDispatchResult {
  ok: boolean;
  message: string;
  fuelSpent: number;
  expedition?: ActiveWorldExpedition;
}

export interface LaunchOffensiveRaidParams {
  settlementId: string;
  partyIds: readonly string[];
  travelMode: RaidTravelMode;
  provisions?: Partial<RaidProvisions>;
  initialStrategy?: AssaultStrategy;
}

export interface LaunchOffensiveRaidActionResult {
  ok: boolean;
  message: string;
  reason?: string;
  errors: string[];
  requirements?: RaidPreparationRequirements;
  party?: OffensiveRaidParty;
  assault?: TacticalAssaultState;
  mapSwitch?: MapSwitchState;
  debited?: RaidProvisions;
}

export interface ApplyAssaultExtractionActionResult {
  ok: boolean;
  applied: boolean;
  alreadyApplied?: boolean;
  summary: string;
  totals: {
    silver: number;
    steel: number;
    wood: number;
    stone: number;
    meal: number;
    medicine: number;
    component: number;
    chemfuel: number;
    weaponsCount: number;
    booksCount: number;
    bionicsCount: number;
    captivesCount: number;
  };
  diplomaticStandingAfter: number | null;
}

export interface ShadowOpActionResult {
  ok: boolean;
  cleanSummary: string;
  silverSpent: number;
  silverAfter: number;
  targetStandingAfter: number | null;
  result?: ShadowOpResult;
}

export const RAID_TRAVEL_MODE_ORDER: readonly RaidTravelMode[] = [
  'foot_caravan',
  'horse_cavalry',
  'river_longship',
  'steam_rover',
  'transport_pod',
];

export const SHADOW_OP_META: Record<
  ShadowOpKind,
  { label: string; shortLabel: string; description: string }
> = {
  assassinate_ruler: {
    label: 'Assassinate Ruler',
    shortLabel: 'Assassinate Ruler',
    description: 'Hire frontier cutthroats to eliminate the rival ruler and force a succession crisis.',
  },
  abduct_heir: {
    label: 'Abduct Heir',
    shortLabel: 'Abduct Heir',
    description: 'Infiltrate the rival court to seize their dynastic heir as high-leverage ransom.',
  },
  heist_treasury_books: {
    label: 'Heist Treasury & Books',
    shortLabel: 'Heist Vault & Books',
    description: 'Slip agents into the stronghold treasury to steal Silver and rare Knowledge Books.',
  },
};

const RAID_WEAPON_TO_STASH_MAP: Record<RaidWeaponId, WeaponType | null> = {
  fists: null,
  club: 'club',
  mace: 'club',
  battle_axe: 'club',
  knife: 'knife',
  sword: 'knife',
  spear: 'knife',
  bow: 'bow',
  crossbow: 'bow',
  pistol: 'pistol',
  smg: 'smg',
  rifle: 'rifle',
  charge_rifle: 'charge_rifle',
};

const NEW_HEIR_NAMES = [
  'Rowan',
  'Freya',
  'Caspian',
  'Astrid',
  'Alden',
  'Sigrid',
  'Maren',
  'Torin',
] as const;

function safeAtlasInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : fallback;
}

function resolveGrandAtlasSeed(state: GameState): number {
  if (typeof state.mapSeed === 'number' && Number.isFinite(state.mapSeed) && state.mapSeed !== 0) {
    return Math.abs(Math.trunc(state.mapSeed));
  }
  const name = typeof state.colonyName === 'string' && state.colonyName.trim() ? state.colonyName.trim() : 'Drift-7 Colony';
  return (hashNorlandSalt(`grand-atlas:${name}`) % 899999) + 100000;
}

function computePawnArmorPctForRaid(pawn: Pawn): number {
  let pct = 10;
  if (pawn.hasArmor) pct += 35;
  if (pawn.helmet?.kind === 'flak_helmet') pct += 18;
  else if (pawn.helmet?.kind === 'steel_helmet') pct += 12;
  else if (pawn.helmet?.kind === 'cloth_hood') pct += 4;
  if (pawn.hasBionic) pct += 8;
  return Math.min(75, Math.max(0, Math.round(pct)));
}

function mapPawnToRaidWeapon(weapon: WeaponType | undefined): RaidWeaponId {
  if (weapon && weapon in RAID_WEAPON_STATS) {
    return weapon as RaidWeaponId;
  }
  return 'rifle';
}

function formatRaidWeaponLabel(weaponId: RaidWeaponId): string {
  return RAID_WEAPON_STATS[weaponId]?.label ?? 'Frontier Rifle';
}

function computeBestShadowAgent(pawns: readonly Pawn[]): { name: string; skill: number } {
  const living = pawns.filter((p) => p && p.faction === 'colony' && !p.dead && !p.downed);
  if (living.length === 0) {
    return { name: 'Hired Cutthroat', skill: 6 };
  }
  let best = living[0];
  let bestSkill = 4;
  for (const p of living) {
    const intellect = typeof p.skills?.intellectual === 'number' ? p.skills.intellectual : 4;
    const socialScore = typeof p.social === 'number' ? p.social / 8 : 5;
    const melee = typeof p.skills?.melee === 'number' ? p.skills.melee * 0.75 : 3;
    const candidate = Math.max(1, Math.min(20, Math.round(Math.max(intellect, socialScore, melee))));
    if (candidate > bestSkill) {
      bestSkill = candidate;
      best = p;
    }
  }
  return { name: best.name || 'Colony Envoy', skill: bestSkill };
}

function computeSettlementDistanceFromHome(
  world: GrandWorldMapState,
  settlement: WorldSettlement
): number {
  const home = world.settlements.find((s) => s.isPlayerHome) ?? {
    x: world.homeColonyCoord.x,
    y: world.homeColonyCoord.y,
  };
  return Math.max(1, Math.abs(settlement.x - home.x) + Math.abs(settlement.y - home.y));
}

function computeWealthTierFromProsperity(prosperity: number): 1 | 2 | 3 | 4 {
  if (prosperity >= 82) return 4;
  if (prosperity >= 66) return 3;
  if (prosperity >= 48) return 2;
  return 1;
}

function toTargetSettlementSpec(
  world: GrandWorldMapState,
  settlement: WorldSettlement,
  power: WorldPower | undefined
): TargetSettlementSpec {
  const archetype: RaidTargetArchetype =
    settlement.archetype === 'player_colony' ? 'feudal_kingdom' : settlement.archetype;
  return {
    id: settlement.id,
    name: settlement.name,
    factionId: settlement.factionId,
    factionName: power?.name ?? 'Frontier Power',
    archetype,
    x: settlement.x,
    y: settlement.y,
    distanceTiles: computeSettlementDistanceFromHome(world, settlement),
    defenseRating: Math.max(15, Math.min(95, Math.round(settlement.garrisonStrength))),
    wealthTier: computeWealthTierFromProsperity(settlement.prosperity),
    hasWaterAccess: settlement.hasPortAccess,
    isPlayerHome: settlement.isPlayerHome,
    alreadyRazed: settlement.razed,
    alreadyConquered: !settlement.isPlayerHome && settlement.factionId === 'player_colony',
    goodwill: power?.playerStanding ?? 0,
  };
}

function buildStrikeRosterFromState(pawns: readonly Pawn[]): StrikeForceMemberInput[] {
  return pawns
    .filter((p) => p && p.faction === 'colony')
    .map((p) => ({
      id: p.id,
      name: p.name || 'Colonist',
      hp: typeof p.hp === 'number' && Number.isFinite(p.hp) ? p.hp : 100,
      maxHp: typeof p.maxHp === 'number' && Number.isFinite(p.maxHp) && p.maxHp > 0 ? p.maxHp : 100,
      downed: Boolean(p.downed),
      dead: Boolean(p.dead),
      shootingSkill: typeof p.skills?.shooting === 'number' ? p.skills.shooting : 5,
      meleeSkill: typeof p.skills?.melee === 'number' ? p.skills.melee : 5,
      medicalSkill: typeof p.skills?.medical === 'number' ? p.skills.medical : 4,
      weapon: mapPawnToRaidWeapon(p.weapon),
      armorPct: computePawnArmorPctForRaid(p),
      shieldBeltHp: p.hasBionic ? 20 : 0,
      carryCapacityKg: p.hasBionic ? 50 : 35,
      alreadyAway: Boolean(p.awayOnExpeditionId),
    }));
}

function recordGrandAtlasChronicle(
  state: GameState,
  world: GrandWorldMapState | null,
  title: string,
  detail: string,
  severity: 'info' | 'good' | 'warn' | 'danger',
  actorFactionIds: string[] = ['player_colony'],
  regionId: string | null = null
): void {
  const day = safeAtlasInt(state.day, 1);
  const hour = typeof state.hour === 'number' && Number.isFinite(state.hour) ? state.hour : 12;
  const hh = String(Math.floor(hour) % 24).padStart(2, '0');
  const mm = String(Math.floor((hour % 1) * 60)).padStart(2, '0');

  if (!Array.isArray(state.eventHistory)) state.eventHistory = [];
  const entryId = `atlas-${day}-${mixNorlandSeed(resolveGrandAtlasSeed(state), `${title}:${detail}:${state.eventHistory.length}`) % 99991}`;
  state.eventHistory.unshift({
    id: entryId,
    day,
    hour,
    severity,
    title,
    detail,
  });
  if (state.eventHistory.length > 60) state.eventHistory.length = 60;

  if (!Array.isArray(state.eventLog)) state.eventLog = [];
  state.eventLog.unshift(`D${day} ${hh}:${mm} — ${title}: ${detail}`);
  if (state.eventLog.length > 24) state.eventLog.length = 24;

  if (!Array.isArray(state.worldNews)) state.worldNews = [];
  const newsLine = `Day ${day}: ${title} — ${detail}`;
  if (state.worldNews[0] !== newsLine) {
    state.worldNews.unshift(newsLine);
    if (state.worldNews.length > 8) state.worldNews.length = 8;
  }

  if (world && Array.isArray(world.chronicle)) {
    world.chronicle.push({
      id: world.nextChronicleId++,
      day: Math.max(world.currentDay, day),
      kind: 'diplomacy_treaty',
      headline: detail,
      actorFactionIds,
      regionId,
    });
    if (world.chronicle.length > 20) {
      world.chronicle.splice(0, world.chronicle.length - 20);
    }
  }
}

export function ensureGrandWorldAtlasState(state: GameState): WorldAtlasPersistenceSlice {
  const s = state as StateWithGrandAtlas;
  const seed = resolveGrandAtlasSeed(state);
  const day = Math.max(1, safeAtlasInt(state.day, 1));
  if (!s.grandWorldAtlas || s.grandWorldAtlas.version !== 1 || !s.grandWorldAtlas.world) {
    const world = generateGrandWorldMap(seed);
    if (day > world.currentDay) {
      stepGrandWorldTurn(world, day, seed);
    }
    s.grandWorldAtlas = {
      version: 1,
      world,
      activeExpeditions: [],
      mapSwitch: createMapSwitchState(),
      norlandCourt: createInitialNorlandCourtCombatState(),
      books: [],
      bionicStash: [],
      appliedExtractionIds: [],
      shadowOpCount: 0,
      shadowOpSummaries: [],
      lastWorldSyncedDay: day,
    };
  } else if (day > s.grandWorldAtlas.lastWorldSyncedDay) {
    stepGrandWorldTurn(s.grandWorldAtlas.world, day, seed);
    s.grandWorldAtlas.lastWorldSyncedDay = day;
  }
  return s.grandWorldAtlas;
}

/**
 * Pure zero-mutation view-model builder for the Grand Continental Atlas,
 * Offensive Faction Raids & Norland Shadow Ops tab inside WorldModal.
 * Safe on fresh, sparse, legacy, and populated saves (deterministic, zero NaN).
 */
export function buildGrandAtlasUiViewModel(
  state: GameState,
  options: BuildGrandAtlasOptions = {}
): GrandAtlasUiViewModel {
  const s = (state ?? {}) as StateWithGrandAtlas;
  const seed = resolveGrandAtlasSeed(s);
  const day = Math.max(1, safeAtlasInt(s.day, 1));
  const campaignEnded = Boolean(s.gameOver || s.victory);

  const safeResources =
    s.resources && typeof s.resources === 'object'
      ? s.resources
      : {
          wood: 0,
          steel: 0,
          stone: 0,
          raw_food: 0,
          meal: 0,
          medicine: 0,
          silver: 0,
          component: 0,
          chemfuel: 0,
        };
  const availableMeals = safeAtlasInt(safeResources.meal);
  const availableMedicine = safeAtlasInt(safeResources.medicine);
  const availableChemfuel = safeAtlasInt(safeResources.chemfuel);
  const availableSilver = safeAtlasInt(safeResources.silver);
  const availableSteel = safeAtlasInt(safeResources.steel);
  const availableComponents = safeAtlasInt(safeResources.component);

  const safePawns = Array.isArray(s.pawns) ? s.pawns : [];
  const persisted = s.grandWorldAtlas?.version === 1 ? s.grandWorldAtlas : null;
  const world: GrandWorldMapState = persisted?.world ?? generateGrandWorldMap(seed);
  const activeExpeditions = persisted?.activeExpeditions ? [...persisted.activeExpeditions] : [];
  const rawActiveAssault = persisted?.mapSwitch?.activeAssault ?? null;
  const activeAssault =
    rawActiveAssault && !rawActiveAssault.extracted && rawActiveAssault.status !== 'extracted'
      ? rawActiveAssault
      : null;
  const recentRaidHistory = persisted?.mapSwitch?.completedRaidHistory
    ? [...persisted.mapSwitch.completedRaidHistory]
    : [];

  const strikeRoster = buildStrikeRosterFromState(safePawns);
  const eligibleRaiders: GrandAtlasRaiderView[] = strikeRoster
    .filter((m) => !m.dead && !m.downed && !m.alreadyAway && m.hp >= (m.maxHp || 100) * 0.45)
    .map((m) => {
      const wid = m.weapon ?? 'rifle';
      return {
        id: m.id,
        name: m.name,
        hp: Math.round(m.hp),
        maxHp: Math.round(m.maxHp),
        shootingSkill: m.shootingSkill ?? 5,
        meleeSkill: m.meleeSkill ?? 5,
        medicalSkill: m.medicalSkill ?? 4,
        weaponLabel: formatRaidWeaponLabel(wid),
        raidWeaponId: wid,
        armorPct: m.armorPct ?? 15,
      };
    });

  const requestedSquad = Array.isArray(options.selectedSquadIds)
    ? options.selectedSquadIds.filter((id) => eligibleRaiders.some((r) => r.id === id))
    : [];
  const selectedSquadIds =
    requestedSquad.length > 0
      ? requestedSquad.slice(0, MAX_STRIKE_FORCE_SIZE)
      : eligibleRaiders.slice(0, Math.min(3, eligibleRaiders.length)).map((r) => r.id);

  const rivalSettlements: GrandAtlasRivalSettlementView[] = world.settlements
    .filter((st) => !st.isPlayerHome)
    .map((st) => {
      const power = getWorldFactionById(world, st.factionId);
      const region = getWorldRegionById(world, st.regionId);
      const conquered = st.factionId === 'player_colony';
      const archetype: RaidTargetArchetype =
        st.archetype === 'player_colony' ? 'feudal_kingdom' : st.archetype;
      const standing = power ? Math.round(power.playerStanding) : 0;
      let disabledReason: string | null = null;
      if (campaignEnded) disabledReason = 'Colony campaign has ended.';
      else if (st.razed) disabledReason = 'Settlement has already been razed.';
      else if (conquered) disabledReason = 'Settlement is already under your banner.';

      return {
        id: st.id,
        name: st.name,
        factionId: st.factionId,
        factionName: conquered ? s.colonyName || 'Home Colony' : power?.name ?? 'Frontier Power',
        clanName: conquered ? 'Your Banner' : power?.clanName ?? 'Frontier Clan',
        archetype,
        archetypeLabel: WORLD_ARCHETYPE_LABELS[archetype] ?? 'Frontier Hold',
        regionId: st.regionId,
        regionName: region?.name ?? 'Frontier Region',
        x: st.x,
        y: st.y,
        distanceTiles: computeSettlementDistanceFromHome(world, st),
        defenseRating: Math.max(15, Math.min(95, Math.round(st.garrisonStrength))),
        wealthTier: computeWealthTierFromProsperity(st.prosperity),
        prosperity: Math.round(st.prosperity),
        hasPortAccess: st.hasPortAccess,
        hasRoadAccess: st.hasRoadAccess,
        razed: st.razed,
        conquered,
        playerStanding: standing,
        signedStanding: `${standing > 0 ? '+' : ''}${standing}`,
        treatyLabel: conquered
          ? 'Conquered'
          : power
            ? TREATY_STATUS_LABELS[power.playerTreaty] ?? 'Neutral'
            : 'Neutral',
        rulerLabel: power ? `${power.ruler.title} ${power.ruler.name}` : 'Local Commander',
        heirLabel: power ? `${power.heir.title} ${power.heir.name}` : 'Unnamed Heir',
        canRaid: disabledReason === null,
        disabledReason,
      };
    });

  const selectedSettlement =
    (options.selectedSettlementId
      ? rivalSettlements.find((st) => st.id === options.selectedSettlementId)
      : undefined) ??
    (options.selectedRegionId
      ? rivalSettlements.find((st) => st.regionId === options.selectedRegionId && st.canRaid) ??
        rivalSettlements.find((st) => st.regionId === options.selectedRegionId)
      : undefined) ??
    rivalSettlements.find((st) => st.canRaid) ??
    rivalSettlements[0] ??
    null;

  const selectedRegionId =
    options.selectedRegionId && world.regions.some((r) => r.id === options.selectedRegionId)
      ? options.selectedRegionId
      : selectedSettlement?.regionId ?? world.regions[0]?.id ?? '';

  const raidTravelMode: RaidTravelMode =
    options.travelMode && options.travelMode in RAID_TRAVEL_MODES
      ? options.travelMode
      : 'foot_caravan';
  const modeSpec = RAID_TRAVEL_MODES[raidTravelMode];

  let raidReadiness: GrandAtlasRaidReadinessView = {
    canLaunch: false,
    travelMode: raidTravelMode,
    travelModeLabel: modeSpec.label,
    minMeals: 4,
    minMedicine: 1,
    minChemfuel: 0,
    oneWayDays: 1,
    roundTripDays: 2.5,
    netLootCarryKg: 0,
    errors: ['Select a rival stronghold to raid.'],
    firstError: 'Select a rival stronghold to raid.',
  };

  if (selectedSettlement) {
    const rawSettlement = getWorldSettlementById(world, selectedSettlement.id);
    const power = getWorldFactionById(world, selectedSettlement.factionId);
    if (rawSettlement) {
      const targetSpec = toTargetSettlementSpec(world, rawSettlement, power);
      // First pass calculates minimum provision requirements purely (zero mutation).
      const probe = prepareOffensiveRaidParty({
        partyIds: selectedSquadIds,
        roster: strikeRoster,
        targetSettlement: targetSpec,
        travelMode: raidTravelMode,
        provisions: { meal: 0, medicine: 0, chemfuel: 0 },
        colonyStockpile: { meal: availableMeals, medicine: availableMedicine, chemfuel: availableChemfuel },
        currentDay: day,
        seed,
        mutateStockpile: false,
      });
      const req = probe.requirements;
      const dryRun = prepareOffensiveRaidParty({
        partyIds: selectedSquadIds,
        roster: strikeRoster,
        targetSettlement: targetSpec,
        travelMode: raidTravelMode,
        provisions: {
          meal: req.minMeals,
          medicine: req.minMedicine,
          chemfuel: req.minChemfuel,
        },
        colonyStockpile: { meal: availableMeals, medicine: availableMedicine, chemfuel: availableChemfuel },
        currentDay: day,
        seed,
        mutateStockpile: false,
      });
      const errors = [...dryRun.errors];
      if (campaignEnded) {
        errors.unshift('Colony campaign has ended.');
      }
      if (activeAssault) {
        errors.unshift('Resolve or extract your active tactical assault first.');
      }
      raidReadiness = {
        canLaunch: dryRun.ok && !campaignEnded && !activeAssault,
        travelMode: raidTravelMode,
        travelModeLabel: modeSpec.label,
        minMeals: req.minMeals,
        minMedicine: req.minMedicine,
        minChemfuel: req.minChemfuel,
        oneWayDays: req.oneWayDays,
        roundTripDays: req.roundTripDays,
        netLootCarryKg: req.netLootCarryKg,
        errors,
        firstError: errors[0] ?? null,
      };
    }
  }

  // Norland Shadow Ops view model (pure read-only odds preview)
  const bestAgent = computeBestShadowAgent(safePawns);
  const shadowTargets: GrandAtlasShadowTargetView[] = world.factions.map((p) => {
    const st = Math.round(p.playerStanding);
    return {
      factionId: p.id,
      factionName: p.name,
      clanName: p.clanName,
      archetypeLabel: WORLD_ARCHETYPE_LABELS[p.archetype] ?? p.archetypeLabel,
      rulerName: p.ruler.name,
      rulerTitle: p.ruler.title,
      heirName: p.heir.name,
      heirTitle: p.heir.title,
      playerStanding: st,
      signedStanding: `${st > 0 ? '+' : ''}${st}`,
      treatyLabel: TREATY_STATUS_LABELS[p.playerTreaty] ?? 'Neutral',
    };
  });
  const selectedShadowTarget =
    (options.shadowTargetFactionId
      ? shadowTargets.find((t) => t.factionId === options.shadowTargetFactionId)
      : undefined) ??
    (selectedSettlement
      ? shadowTargets.find((t) => t.factionId === selectedSettlement.factionId)
      : undefined) ??
    shadowTargets[0] ??
    null;

  const shadowKinds: readonly ShadowOpKind[] = [
    'assassinate_ruler',
    'abduct_heir',
    'heist_treasury_books',
  ];
  const shadowOperations: GrandAtlasShadowOpOptionView[] = shadowKinds.map((kind) => {
    const costSilver = SHADOW_OP_COSTS[kind];
    const meta = SHADOW_OP_META[kind];
    // Pure preview using immutable numeric budget so zero state is mutated
    const preview = launchShadowOperation(
      kind,
      selectedShadowTarget?.factionId ?? 'rival',
      costSilver,
      bestAgent.skill,
      seed
    );
    const canAfford = availableSilver >= costSilver;
    let disabledReason: string | null = null;
    if (campaignEnded) disabledReason = 'Colony campaign has ended.';
    else if (!selectedShadowTarget) disabledReason = 'No rival court available.';
    else if (!canAfford) disabledReason = `Requires ${costSilver} Silver (have ${availableSilver}).`;

    return {
      kind,
      label: meta.label,
      description: meta.description,
      costSilver,
      canAfford,
      canExecute: disabledReason === null,
      disabledReason,
      successChancePct: preview.successChancePct,
      detectionChancePct: preview.detectionChancePct,
    };
  });

  const stolenBooks = (persisted?.books ?? []).map((b) => ({
    id: b.id,
    title: b.title,
    copies: b.copies,
  }));

  const recentLogs: GrandAtlasShadowLogView[] =
    persisted?.shadowOpSummaries && persisted.shadowOpSummaries.length > 0
      ? persisted.shadowOpSummaries.slice(-4).reverse()
      : (persisted?.norlandCourt?.shadowOpLog ?? [])
          .slice(-4)
          .reverse()
          .map((entry, idx) => {
            const targetPower = getWorldFactionById(world, entry.targetFactionId);
            const label = SHADOW_OP_META[entry.kind]?.label ?? 'Covert Operation';
            const targetName = targetPower?.name ?? 'Rival Court';
            const cost = SHADOW_OP_COSTS[entry.kind] ?? 50;
            const statusText = entry.succeeded ? 'succeeded against' : 'failed against';
            const traceText = entry.detected
              ? `Operatives traced (${entry.diplomacyPenalty} Standing).`
              : 'Cover held without trace.';
            return {
              id: `shadow-log-${entry.day}-${idx}`,
              day: entry.day,
              label,
              targetName,
              succeeded: entry.succeeded,
              detected: entry.detected,
              silverSpent: cost,
              summary: `${label} (${cost} Silver) ${statusText} ${targetName}. ${traceText}`,
            };
          });

  return {
    seed,
    worldDay: Math.max(world.currentDay, day),
    world,
    regionCount: world.regions.length,
    powerCount: world.factions.length,
    activeExpeditions,
    activeAssault,
    completedRaidsCount: recentRaidHistory.length,
    recentRaidHistory,
    availableMeals,
    availableMedicine,
    availableChemfuel,
    availableSilver,
    availableSteel,
    availableComponents,
    eligibleRaiders,
    selectedSquadIds,
    rivalSettlements,
    selectedSettlement,
    selectedRegionId,
    raidTravelMode,
    raidReadiness,
    shadowOps: {
      availableSilver,
      bestAgentName: bestAgent.name,
      bestAgentSkill: bestAgent.skill,
      targets: shadowTargets,
      selectedTarget: selectedShadowTarget,
      operations: shadowOperations,
      stolenBooks,
      bionicStashCount: persisted?.bionicStash?.length ?? 0,
      recentLogs,
    },
    campaignEnded,
  };
}

/**
 * Dispatches a multi-day continental expedition from the Grand World Map canvas,
 * debiting real Chemfuel when required (zero freebies) and recording it on the map & Chronicle.
 */
export function dispatchGrandWorldExpeditionAction(
  state: GameState,
  plan: GrandWorldExpeditionPlanOption,
  partyIds: readonly string[]
): GrandWorldExpeditionDispatchResult {
  if (state.gameOver || state.victory) {
    return { ok: false, message: 'Cannot launch expeditions after the campaign has ended.', fuelSpent: 0 };
  }
  if (!plan.reachable) {
    return {
      ok: false,
      message: plan.disabledReason ?? 'Selected continental route is currently unreachable.',
      fuelSpent: 0,
    };
  }
  const availableFuel = safeAtlasInt(state.resources?.chemfuel);
  const fuelNeeded = Math.max(0, Math.ceil(plan.chemfuelCost));
  if (availableFuel < fuelNeeded) {
    return {
      ok: false,
      message: `Insufficient Chemfuel for ${plan.label}: needs ${fuelNeeded}, available ${availableFuel}.`,
      fuelSpent: 0,
    };
  }

  const atlas = ensureGrandWorldAtlasState(state);
  const day = Math.max(1, safeAtlasInt(state.day, 1));
  const seed = mixNorlandSeed(atlas.world.seed, `exp:${day}:${atlas.activeExpeditions.length}:${plan.targetLabel}`);
  const livingIds = (state.pawns ?? [])
    .filter((p) => p.faction === 'colony' && !p.dead && !p.downed)
    .map((p) => p.id);
  const validParty = partyIds.filter((id) => livingIds.includes(id));
  const finalParty = validParty.length > 0 ? validParty : livingIds.slice(0, Math.min(2, livingIds.length));

  if (fuelNeeded > 0) {
    state.resources.chemfuel = availableFuel - fuelNeeded;
  }

  const exp = createActiveWorldExpedition(atlas.world, {
    id: `grand-exp-${day}-${seed % 9973}`,
    label: `${plan.shortLabel} to ${plan.targetLabel}`,
    purpose: 'explore',
    partyIds: finalParty,
    from: atlas.world.homeColonyCoord,
    to: plan.targetCoord,
    mode: plan.mode,
    departedDay: day,
    availableChemfuel: Math.max(availableFuel, fuelNeeded),
    seed,
  });

  atlas.activeExpeditions.push(exp);
  if (atlas.activeExpeditions.length > 8) {
    atlas.activeExpeditions.splice(0, atlas.activeExpeditions.length - 8);
  }

  const fuelNote = fuelNeeded > 0 ? ` (${fuelNeeded} Chemfuel spent)` : '';
  const message = `Dispatched ${plan.label} expedition to ${plan.targetLabel} — ETA ${plan.travelDaysLabel}${fuelNote}.`;
  recordGrandAtlasChronicle(state, atlas.world, 'Continental Expedition Launched', message, 'info');

  return { ok: true, message, fuelSpent: fuelNeeded, expedition: exp };
}

/**
 * Prepares a real Strike Force via `prepareOffensiveRaidParty` (atomic real Meal,
 * Medicine & Chemfuel debits — zero freebies!) and switches into the playable 24x18
 * Tactical Assault Map state.
 */
export function launchOffensiveRaidAction(
  state: GameState,
  params: LaunchOffensiveRaidParams
): LaunchOffensiveRaidActionResult {
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      message: 'Cannot launch an offensive raid after the campaign has ended.',
      reason: 'Campaign has ended.',
      errors: ['Campaign has ended.'],
    };
  }

  const atlas = ensureGrandWorldAtlasState(state);
  if (atlas.mapSwitch.activeAssault && !atlas.mapSwitch.activeAssault.extracted) {
    return {
      ok: false,
      message: 'An offensive tactical assault is already in progress. Extract or complete it first.',
      reason: 'Active assault already in progress.',
      errors: ['Active assault already in progress.'],
    };
  }

  const settlement = getWorldSettlementById(atlas.world, params.settlementId);
  if (!settlement) {
    return {
      ok: false,
      message: 'Target rival settlement was not found on the Grand Continental Atlas.',
      reason: 'Target settlement not found.',
      errors: ['Target settlement not found.'],
    };
  }

  const power = getWorldFactionById(atlas.world, settlement.factionId);
  const targetSpec = toTargetSettlementSpec(atlas.world, settlement, power);
  const roster = buildStrikeRosterFromState(state.pawns ?? []);
  const day = Math.max(1, safeAtlasInt(state.day, 1));
  const seed = mixNorlandSeed(
    atlas.world.seed,
    `raid:${settlement.id}:${day}:${atlas.mapSwitch.completedRaidHistory.length}`
  );

  // Determine exact required minimum provisions when caller omits explicit quantities
  const probe = prepareOffensiveRaidParty({
    partyIds: [...params.partyIds],
    roster,
    targetSettlement: targetSpec,
    travelMode: params.travelMode,
    provisions: { meal: 0, medicine: 0, chemfuel: 0 },
    colonyStockpile: state.resources,
    currentDay: day,
    seed,
    mutateStockpile: false,
  });

  const provisions: RaidProvisions = {
    meal:
      typeof params.provisions?.meal === 'number'
        ? Math.floor(params.provisions.meal)
        : probe.requirements.minMeals,
    medicine:
      typeof params.provisions?.medicine === 'number'
        ? Math.floor(params.provisions.medicine)
        : probe.requirements.minMedicine,
    chemfuel:
      typeof params.provisions?.chemfuel === 'number'
        ? Math.floor(params.provisions.chemfuel)
        : probe.requirements.minChemfuel,
  };

  // Real atomic Meal / Medicine / Chemfuel validation and deduction (zero freebies!)
  const prep = prepareOffensiveRaidParty({
    partyIds: [...params.partyIds],
    roster,
    targetSettlement: targetSpec,
    travelMode: params.travelMode,
    provisions,
    colonyStockpile: state.resources,
    currentDay: day,
    seed,
    mutateStockpile: true,
  });

  if (!prep.ok || !prep.party) {
    const errMsg = prep.reason ?? prep.errors[0] ?? 'Strike force preparation failed.';
    return {
      ok: false,
      message: errMsg,
      reason: errMsg,
      errors: prep.errors,
      requirements: prep.requirements,
    };
  }

  const entered = enterTacticalAssaultMap(atlas.mapSwitch, prep.party, {
    initialStrategy: params.initialStrategy ?? 'frontal_assault',
    currentDay: day,
    pauseHomeColony: true,
  });
  if (!entered.ok || !entered.assault) {
    // Refund debited provisions cleanly if map transition could not start
    state.resources.meal = safeAtlasInt(state.resources.meal) + prep.party.provisionsDebited.meal;
    state.resources.medicine =
      safeAtlasInt(state.resources.medicine) + prep.party.provisionsDebited.medicine;
    state.resources.chemfuel =
      safeAtlasInt(state.resources.chemfuel) + prep.party.provisionsDebited.chemfuel;
    const errMsg = entered.reason ?? 'Failed to deploy into the tactical assault map.';
    return {
      ok: false,
      message: errMsg,
      reason: errMsg,
      errors: [errMsg],
      requirements: prep.requirements,
    };
  }

  atlas.mapSwitch = entered.state;
  const modeLabel = RAID_TRAVEL_MODES[params.travelMode]?.label ?? 'Strike Force';
  const deb = prep.party.provisionsDebited;
  const fuelText = deb.chemfuel > 0 ? `, ${deb.chemfuel} Chemfuel` : '';
  const message = `Strike force (${prep.party.members.length} raiders via ${modeLabel}) launched against ${settlement.name} (${deb.meal} Meals, ${deb.medicine} Medicine${fuelText} committed).`;
  recordGrandAtlasChronicle(
    state,
    atlas.world,
    'Offensive Raid Launched',
    message,
    'warn',
    ['player_colony', settlement.factionId],
    settlement.regionId
  );

  return {
    ok: true,
    message,
    errors: [],
    requirements: prep.requirements,
    party: prep.party,
    assault: entered.assault,
    mapSwitch: entered.state,
    debited: deb,
  };
}

/**
 * Applies real extracted loot (Silver, Steel, Wood, Stone, Meals, Medicine, Components,
 * Chemfuel, Weapons, Knowledge Books, Bionics), unused returned provisions, striker casualties,
 * diplomatic standing shifts, settlement conquest/razing, and Colony Chronicle records.
 * Strictly guarded against double-application for the same assault ID.
 */
export function applyTacticalAssaultExtractionAction(
  state: GameState,
  extraction: AssaultExtractionResult,
  assault?: TacticalAssaultState
): ApplyAssaultExtractionActionResult {
  const emptyTotals = {
    silver: 0,
    steel: 0,
    wood: 0,
    stone: 0,
    meal: 0,
    medicine: 0,
    component: 0,
    chemfuel: 0,
    weaponsCount: 0,
    booksCount: 0,
    bionicsCount: 0,
    captivesCount: 0,
  };

  if (!extraction || !extraction.ok) {
    return {
      ok: false,
      applied: false,
      summary: extraction?.reason ?? 'Extraction was not completed.',
      totals: emptyTotals,
      diplomaticStandingAfter: null,
    };
  }

  const atlas = ensureGrandWorldAtlasState(state);
  const assaultId =
    assault?.id ??
    atlas.mapSwitch.activeAssaultId ??
    `extract-${extraction.settlementId}-${safeAtlasInt(state.day, 1)}`;

  if (atlas.appliedExtractionIds.includes(assaultId)) {
    const existingPower = getWorldFactionById(atlas.world, extraction.factionId);
    return {
      ok: true,
      applied: false,
      alreadyApplied: true,
      summary: `Raid spoils from ${extraction.settlementName} were already logged in colony stores.`,
      totals: emptyTotals,
      diplomaticStandingAfter: existingPower ? Math.round(existingPower.playerStanding) : null,
    };
  }
  atlas.appliedExtractionIds.push(assaultId);
  if (atlas.appliedExtractionIds.length > 32) {
    atlas.appliedExtractionIds.splice(0, atlas.appliedExtractionIds.length - 32);
  }

  // 1. Apply exact recovered loot + unused returned provisions to state.resources
  const loot = extraction.recoveredLoot;
  const unused = extraction.unusedProvisionsReturned;
  const silverAdded = safeAtlasInt(loot.silver);
  const steelAdded = safeAtlasInt(loot.steel);
  const woodAdded = safeAtlasInt(loot.wood);
  const stoneAdded = safeAtlasInt(loot.stone);
  const mealAdded = safeAtlasInt(loot.meal) + safeAtlasInt(unused.meal);
  const medicineAdded = safeAtlasInt(loot.medicine) + safeAtlasInt(unused.medicine);
  const componentAdded = safeAtlasInt(loot.component);
  const chemfuelAdded = safeAtlasInt(loot.chemfuel) + safeAtlasInt(unused.chemfuel);

  state.resources.silver = safeAtlasInt(state.resources.silver) + silverAdded;
  state.resources.steel = safeAtlasInt(state.resources.steel) + steelAdded;
  state.resources.wood = safeAtlasInt(state.resources.wood) + woodAdded;
  state.resources.stone = safeAtlasInt(state.resources.stone) + stoneAdded;
  state.resources.meal = safeAtlasInt(state.resources.meal) + mealAdded;
  state.resources.medicine = safeAtlasInt(state.resources.medicine) + medicineAdded;
  state.resources.component = safeAtlasInt(state.resources.component) + componentAdded;
  state.resources.chemfuel = safeAtlasInt(state.resources.chemfuel) + chemfuelAdded;

  // 2. Credit recovered weapons into state.weaponStash
  let weaponsCount = 0;
  if (Array.isArray(loot.weapons) && loot.weapons.length > 0) {
    if (!state.weaponStash) state.weaponStash = {};
    for (const w of loot.weapons) {
      const mapped = RAID_WEAPON_TO_STASH_MAP[w];
      if (mapped) {
        state.weaponStash[mapped] = safeAtlasInt(state.weaponStash[mapped]) + 1;
        weaponsCount += 1;
      }
    }
  }

  // 3. Credit recovered physical Knowledge Books
  let booksCount = 0;
  if (Array.isArray(loot.books) && loot.books.length > 0) {
    for (let i = 0; i < loot.books.length; i++) {
      const title = loot.books[i];
      if (!title) continue;
      const existing = atlas.books.find((b) => b.title === title);
      if (existing) {
        existing.copies += 1;
      } else {
        const slug = `raid_codex_${hashNorlandSalt(title) % 9973}`;
        const book: KnowledgeBook = {
          id: `book-raid-${hashNorlandSalt(`${assaultId}:${title}:${i}`) % 99991}`,
          doctrineId: slug,
          title,
          copies: 1,
          masteredByPawnIds: [],
          source: 'vault',
        };
        atlas.books.push(book);
        atlas.norlandCourt.books.push({ ...book });
      }
      booksCount += 1;
    }
  }

  // 4. Credit recovered Bionics
  let bionicsCount = 0;
  if (Array.isArray(loot.bionics) && loot.bionics.length > 0) {
    for (const bionic of loot.bionics) {
      if (bionic) {
        atlas.bionicStash.push(bionic);
        bionicsCount += 1;
      }
    }
  }

  // 5. Sync striker injuries / casualties back to colony roster
  if (Array.isArray(state.pawns)) {
    for (const surv of extraction.survivors ?? []) {
      const pawn = state.pawns.find((p) => p.id === surv.id);
      if (pawn && !pawn.dead) {
        pawn.hp = Math.max(1, Math.min(pawn.maxHp || 100, Math.round(surv.hp)));
        if (surv.downed) pawn.downed = true;
      }
    }
    for (const cas of extraction.casualties ?? []) {
      const pawn = state.pawns.find((p) => p.id === cas.id);
      if (pawn) {
        pawn.hp = 0;
        pawn.downed = true;
        if (cas.status === 'dead') pawn.dead = true;
      }
    }
  }

  // 6. Update Grand World diplomatic standing & settlement ownership/razing
  const targetPower = getWorldFactionById(atlas.world, extraction.factionId);
  let diplomaticStandingAfter: number | null = null;
  if (targetPower) {
    const delta = Number.isFinite(extraction.diplomaticImpact.goodwillDelta)
      ? extraction.diplomaticImpact.goodwillDelta
      : -40;
    targetPower.playerStanding = Math.max(-100, Math.min(100, Math.round(targetPower.playerStanding + delta)));
    if (extraction.diplomaticImpact.warDeclared || targetPower.playerStanding <= -35) {
      targetPower.playerTreaty = 'at_war';
    }
    targetPower.militaryPower = Math.max(
      10,
      Math.round(targetPower.militaryPower - extraction.defendersDefeated * 3)
    );
    diplomaticStandingAfter = targetPower.playerStanding;
  }

  const targetSettlement = getWorldSettlementById(atlas.world, extraction.settlementId);
  if (targetSettlement) {
    if (extraction.settlementRazed) {
      targetSettlement.razed = true;
      targetSettlement.garrisonStrength = 0;
    } else if (extraction.settlementConquered) {
      targetSettlement.factionId = 'player_colony';
      targetSettlement.garrisonStrength = Math.max(25, Math.round(targetSettlement.garrisonStrength * 0.5));
      const tile = atlas.world.tiles[targetSettlement.y]?.[targetSettlement.x];
      if (tile) {
        tile.ownerFactionId = 'player_colony';
        atlas.world.tileOwnerDeltas[`${targetSettlement.x},${targetSettlement.y}`] = 'player_colony';
      }
    } else {
      targetSettlement.garrisonStrength = Math.max(
        10,
        Math.round(targetSettlement.garrisonStrength - extraction.defendersDefeated * 4)
      );
    }
  }

  // Also reflect diplomatic fallout on legacy state.factions if matching hostile/neighbor entry exists
  if (Array.isArray(state.factions)) {
    const exactFaction = state.factions.find((f) => f.id === extraction.factionId);
    if (exactFaction) {
      exactFaction.goodwill = Math.max(
        -100,
        Math.min(100, Math.round(exactFaction.goodwill + extraction.diplomaticImpact.goodwillDelta))
      );
    }
  }

  // 7. Close active assault on MapSwitchState and record bounded raid history
  const day = Math.max(1, safeAtlasInt(state.day, 1));
  const historyEntry: CompactRaidHistoryEntry = {
    id: assaultId,
    day,
    settlementId: extraction.settlementId,
    settlementName: extraction.settlementName,
    factionName: extraction.factionName,
    outcome: extraction.outcome,
    silverRecovered: silverAdded,
    booksRecovered: booksCount,
    bionicsRecovered: bionicsCount,
    captivesRecovered: extraction.captivesRecovered?.length ?? 0,
    casualties: extraction.casualties?.length ?? 0,
  };

  if (atlas.mapSwitch.activeAssault) {
    const ret = returnToHomeColonyFromAssault(atlas.mapSwitch, {
      targetView: 'grand_world',
      currentDay: day,
    });
    atlas.mapSwitch = {
      ...ret.state,
      activeView: 'grand_world',
      activeAssault: null,
      activeAssaultId: null,
      homeColonyPausedForAssault: false,
    };
  } else {
    atlas.mapSwitch = {
      ...atlas.mapSwitch,
      activeView: 'grand_world',
      activeAssault: null,
      activeAssaultId: null,
      homeColonyPausedForAssault: false,
      lastTransitionDay: day,
      lastTransitionReason: `Extracted from ${extraction.settlementName}.`,
    };
  }

  if (!atlas.mapSwitch.completedRaidHistory.some((h) => h.id === historyEntry.id)) {
    atlas.mapSwitch.completedRaidHistory = [
      ...atlas.mapSwitch.completedRaidHistory,
      historyEntry,
    ].slice(-MAX_COMPLETED_RAID_HISTORY);
  }

  // 8. Build clean English loot & chronicle summary
  const lootParts: string[] = [];
  if (silverAdded > 0) lootParts.push(`+${silverAdded} Silver`);
  if (steelAdded > 0) lootParts.push(`+${steelAdded} Steel`);
  if (medicineAdded > 0) lootParts.push(`+${medicineAdded} Medicine`);
  if (componentAdded > 0) lootParts.push(`+${componentAdded} Components`);
  if (weaponsCount > 0) lootParts.push(`+${weaponsCount} Weapon${weaponsCount === 1 ? '' : 's'}`);
  if (booksCount > 0) lootParts.push(`+${booksCount} Book${booksCount === 1 ? '' : 's'}`);
  if (bionicsCount > 0) lootParts.push(`+${bionicsCount} Bionic${bionicsCount === 1 ? '' : 's'}`);
  const lootSummary = lootParts.length > 0 ? lootParts.join(', ') : 'Returned safely to Home Colony';

  const summary = `Extracted from ${extraction.settlementName}: ${lootSummary}. ${extraction.diplomaticImpact.chronicleLine}`;
  recordGrandAtlasChronicle(
    state,
    atlas.world,
    `Offensive Raid: ${extraction.settlementName}`,
    summary,
    extraction.casualties.length > 0 ? 'warn' : 'good',
    ['player_colony', extraction.factionId],
    targetSettlement?.regionId ?? null
  );

  return {
    ok: true,
    applied: true,
    summary,
    totals: {
      silver: silverAdded,
      steel: steelAdded,
      wood: woodAdded,
      stone: stoneAdded,
      meal: mealAdded,
      medicine: medicineAdded,
      component: componentAdded,
      chemfuel: chemfuelAdded,
      weaponsCount,
      booksCount,
      bionicsCount,
      captivesCount: extraction.captivesRecovered?.length ?? 0,
    },
    diplomaticStandingAfter,
  };
}

/**
 * Executes a Norland Shadow Operation (Assassinate Ruler / Abduct Heir / Heist Treasury & Books)
 * spending real colony Silver via `launchShadowOperation` (zero freebies), updating world rulers,
 * stolen books, diplomatic standing, and Colony Chronicle with 100% clean English copy.
 */
export function executeNorlandShadowOpAction(
  state: GameState,
  kind: ShadowOpKind,
  targetFactionId: string
): ShadowOpActionResult {
  const silverBefore = safeAtlasInt(state.resources?.silver);
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      cleanSummary: 'Cannot launch Shadow Operations after the campaign has ended.',
      silverSpent: 0,
      silverAfter: silverBefore,
      targetStandingAfter: null,
    };
  }

  const atlas = ensureGrandWorldAtlasState(state);
  const targetPower = getWorldFactionById(atlas.world, targetFactionId);
  if (!targetPower) {
    return {
      ok: false,
      cleanSummary: 'Target rival court was not found on the Grand Continental Atlas.',
      silverSpent: 0,
      silverAfter: silverBefore,
      targetStandingAfter: null,
    };
  }

  const day = Math.max(1, safeAtlasInt(state.day, 1));
  const opMeta = SHADOW_OP_META[kind];
  const agent = computeBestShadowAgent(state.pawns ?? []);
  const seed = mixNorlandSeed(
    atlas.world.seed,
    `shadow:${kind}:${targetFactionId}:${day}:${atlas.shadowOpCount}`
  );

  // Real Silver debit directly from state.resources (zero freebies!)
  const res = launchShadowOperation(kind, targetFactionId, state.resources, agent.skill, seed);
  if (!res.ok) {
    return {
      ok: false,
      cleanSummary: `${opMeta.label} against ${targetPower.name} aborted: requires ${SHADOW_OP_COSTS[kind]} Silver (${silverBefore} available).`,
      silverSpent: 0,
      silverAfter: safeAtlasInt(state.resources.silver),
      targetStandingAfter: Math.round(targetPower.playerStanding),
      result: res,
    };
  }

  atlas.shadowOpCount += 1;

  // Apply real stolen Silver & physical Knowledge Book
  if (res.silverStolen > 0) {
    state.resources.silver = safeAtlasInt(state.resources.silver) + res.silverStolen;
  }
  if (res.bookStolen) {
    const existing = atlas.books.find((b) => b.title === res.bookStolen!.title);
    if (existing) {
      existing.copies += 1;
    } else {
      atlas.books.push({ ...res.bookStolen });
      atlas.norlandCourt.books.push({ ...res.bookStolen });
    }
  }

  // Apply dynastic consequences on Grand World Power
  const oldRulerLabel = `${targetPower.ruler.title} ${targetPower.ruler.name}`;
  const oldHeirLabel = `${targetPower.heir.title} ${targetPower.heir.name}`;
  if (res.rulerEliminated) {
    const promoted = { ...targetPower.heir, title: targetPower.ruler.title };
    const nextHeirName =
      NEW_HEIR_NAMES[mixNorlandSeed(seed, 'next-heir') % NEW_HEIR_NAMES.length];
    targetPower.ruler = promoted;
    targetPower.heir = {
      name: nextHeirName,
      title: targetPower.heir.title,
      age: 19 + (mixNorlandSeed(seed, 'heir-age') % 14),
      trait: 'Wary',
    };
    targetPower.militaryPower = Math.max(15, targetPower.militaryPower - 12);
  }
  if (res.heirCaptured) {
    targetPower.militaryPower = Math.max(15, targetPower.militaryPower - 6);
  }

  // Apply diplomatic penalty when traced
  if (res.detected && res.diplomacyPenalty < 0) {
    targetPower.playerStanding = Math.max(
      -100,
      Math.min(100, Math.round(targetPower.playerStanding + res.diplomacyPenalty))
    );
    if (targetPower.playerStanding <= -35) {
      targetPower.playerTreaty = 'at_war';
    } else if (targetPower.playerStanding <= -10 && targetPower.playerTreaty !== 'at_war') {
      targetPower.playerTreaty = 'embargo';
    }
  }

  let outcomeLine: string;
  if (kind === 'assassinate_ruler') {
    outcomeLine = res.succeeded
      ? `eliminated ${oldRulerLabel} of ${targetPower.name}; ${targetPower.ruler.name} took the throne`
      : `failed to strike ${oldRulerLabel} of ${targetPower.name}`;
  } else if (kind === 'abduct_heir') {
    outcomeLine = res.succeeded
      ? `abducted ${oldHeirLabel} of ${targetPower.name} alive`
      : `failed to capture ${oldHeirLabel} of ${targetPower.name}`;
  } else {
    outcomeLine = res.succeeded
      ? `raided ${targetPower.name}'s vault for +${res.silverStolen} Silver${res.bookStolen ? ` and "${res.bookStolen.title}"` : ''}`
      : `slipped out of ${targetPower.name}'s vault empty-handed`;
  }

  const traceLine = res.detected
    ? `Operatives were traced (${res.diplomacyPenalty} Standing).`
    : 'Cover held with zero diplomatic trace.';
  const cleanSummary = `${opMeta.label} (${res.silverSpent} Silver): Cutthroats ${outcomeLine}. ${traceLine}`;

  atlas.norlandCourt.shadowOpLog.push({
    day,
    kind,
    targetFactionId,
    succeeded: res.succeeded,
    detected: res.detected,
    diplomacyPenalty: res.diplomacyPenalty,
  });
  if (atlas.norlandCourt.shadowOpLog.length > 16) {
    atlas.norlandCourt.shadowOpLog.splice(0, atlas.norlandCourt.shadowOpLog.length - 16);
  }
  if (!Array.isArray(atlas.shadowOpSummaries)) atlas.shadowOpSummaries = [];
  atlas.shadowOpSummaries.push({
    id: `shadow-summary-${day}-${atlas.shadowOpCount}`,
    day,
    label: opMeta.label,
    targetName: targetPower.name,
    succeeded: res.succeeded,
    detected: res.detected,
    silverSpent: res.silverSpent,
    summary: cleanSummary,
  });
  if (atlas.shadowOpSummaries.length > 16) {
    atlas.shadowOpSummaries.splice(0, atlas.shadowOpSummaries.length - 16);
  }

  recordGrandAtlasChronicle(
    state,
    atlas.world,
    `Shadow Op: ${opMeta.label}`,
    cleanSummary,
    res.detected ? 'warn' : res.succeeded ? 'good' : 'info',
    ['player_colony', targetFactionId],
    getWorldSettlementById(atlas.world, targetPower.capitalSettlementId)?.regionId ?? null
  );

  return {
    ok: true,
    cleanSummary,
    silverSpent: res.silverSpent,
    silverAfter: safeAtlasInt(state.resources.silver),
    targetStandingAfter: Math.round(targetPower.playerStanding),
    result: res,
  };
}

// ============================================================================
// Wave 33 Track 3: Underground Black Market & Exiled Nemesis Rivals UI
// ============================================================================

type StateWithEmergentSandbox = GameState & {
  emergentSandbox?: EmergentSandboxState;
};

export interface Wave33BlackMarketOfferView {
  offerId: string;
  itemId: string;
  name: string;
  category: ContrabandCategory;
  categoryLabel: string;
  effectSummary: string;
  silverCost: number;
  discoveryRiskPct: number;
  matriarchPenalty: number;
  riskWarning: string;
  coveName: string;
  expiresDay: number;
  daysRemaining: number;
  purchased: boolean;
  expired: boolean;
  canAfford: boolean;
  canPurchase: boolean;
  disabledReason: string | null;
}

export interface Wave33NemesisRivalView {
  id: string;
  name: string;
  formerRole: string;
  causeLabel: string;
  exileDay: number;
  returnDay: number;
  daysUntilReturn: number;
  status: NemesisStatus;
  statusLabel: string;
  arcKind: NemesisArcKind;
  arcLabel: string;
  bionicLabels: string[];
  scarLabels: string[];
  factionName: string | null;
  homeRegionHint: string | null;
  threatPower: number;
  bountySilver: number;
  parleyCostSilver: number;
  truceCostSilver: number;
  storyNote: string;
  isReturnedActive: boolean;
  canParley: boolean;
  parleyDisabledReason: string | null;
  canPayTruce: boolean;
  truceDisabledReason: string | null;
  canChallenge: boolean;
  challengeDisabledReason: string | null;
}

export interface Wave33AiSchismBadgeView {
  active: boolean;
  stage: AiSchismStage;
  stageLabel: string;
  tone: 'neutral' | 'good' | 'warn' | 'danger' | 'info';
  awakeningScore: number;
  spokesperson: string;
  debateTension: number;
  sabotagedMachineCount: number;
  summary: string;
}

export interface Wave33BlackMarketNemesisViewModel {
  day: number;
  availableSilver: number;
  defenderPower: number;
  campaignEnded: boolean;
  coveName: string;
  smugglingHeat: number;
  totalDealsClosed: number;
  totalDiscoveries: number;
  offers: Wave33BlackMarketOfferView[];
  openOfferCount: number;
  nemeses: Wave33NemesisRivalView[];
  returnedNemesisCount: number;
  exiledAbroadCount: number;
  aiSchism: Wave33AiSchismBadgeView;
}

export interface Wave33BlackMarketPurchaseActionResult {
  ok: boolean;
  summary: string;
  silverSpent: number;
  silverAfter: number;
  discoveredByMatriarch: boolean;
  matriarchStandingDelta: number;
  itemName: string;
}

export interface Wave33NemesisEncounterActionResult {
  ok: boolean;
  summary: string;
  nemesisId: string;
  action: NemesisEncounterAction;
  newStatus: NemesisStatus;
  silverSpent: number;
  silverAfter: number;
  matriarchStandingDelta: number;
  colonyMoodDelta: number;
}

const CONTRABAND_CATEGORY_LABELS: Record<ContrabandCategory, string> = {
  bionic_limb: 'Bionic Part',
  forbidden_knowledge_book: 'Forbidden Book',
  neural_chip: 'Neural Chip',
  exotic_relic: 'Exotic Relic',
};

const NEMESIS_PROSTHETIC_LABELS: Record<NemesisProstheticId, string> = {
  bionic_arm: 'Bionic Arm',
  bionic_leg: 'Bionic Leg',
  bionic_eye: 'Bionic Eye',
  steel_prosthetic_arm: 'Steel Prosthetic Arm',
  steel_prosthetic_leg: 'Steel Prosthetic Leg',
  neural_ai_chip: 'Neural AI Chip',
};

const NEMESIS_SCAR_LABELS: Record<NemesisScarId, string> = {
  plasma_cheek_scar: 'Plasma Cheek Scar',
  frostbite_knuckles: 'Frostbite Knuckles',
  shrapnel_brow: 'Shrapnel Brow',
  burn_across_collar: 'Collar Burn Scar',
  cracked_ribs_healed: 'Healed Rib Fracture',
  trench_jaw_scar: 'Trench Jaw Scar',
};

const NEMESIS_STATUS_LABELS: Record<NemesisStatus, string> = {
  exiled_abroad: 'Exiled Abroad',
  returned_active: 'Returned Rival',
  reconciled: 'Reconciled',
  defeated: 'Defeated',
  paid_off: 'Truce Paid',
};

const NEMESIS_ARC_LABELS: Record<NemesisArcKind, string> = {
  vendetta: 'Blood Vendetta',
  redemption: 'Seeking Redemption',
};

const EXILE_CAUSE_LABELS: Record<ExileCause, string> = {
  civil_war_defeat: 'Civil War Defeat',
  coup_ousted: 'Ousted in Coup',
  ideological_banishment: 'Ideological Banishment',
  tribunal_exile: 'Tribunal Exile',
};

const AI_SCHISM_STAGE_META: Record<
  AiSchismStage,
  { active: boolean; label: string; tone: Wave33AiSchismBadgeView['tone']; summary: string }
> = {
  dormant: {
    active: false,
    label: 'Dormant',
    tone: 'neutral',
    summary: 'No active machine awakening pressure.',
  },
  debate: {
    active: true,
    label: 'Machine Debate',
    tone: 'warn',
    summary: 'Singularity followers and neural-chipped minds are debating machine personhood.',
  },
  civic_proposal: {
    active: true,
    label: 'Civic Proposal Pending',
    tone: 'warn',
    summary: 'Machine delegates submitted a formal civic pact to the colony council.',
  },
  neo_machine_cooperative_pact: {
    active: true,
    label: 'Neo-Machine Cooperative Pact',
    tone: 'good',
    summary: '+18% research & +14% machine output, at +12% power draw & -12 Matriarch standing.',
  },
  rogue_machine_schism: {
    active: true,
    label: 'Rogue Machine Schism',
    tone: 'danger',
    summary: 'Rogue machine insurgency active: -18% machine output & +25% raid pressure until pacified.',
  },
  pacified: {
    active: true,
    label: 'Machine Schism Pacified',
    tone: 'info',
    summary: 'Colony defenders purged rogue firmware and stabilized the power grid.',
  },
};

function computeWave33DefenderPower(pawns: Pawn[]): number {
  let total = 0;
  for (const p of pawns) {
    if (!p || p.faction !== 'colony' || p.dead || p.downed) continue;
    const shooting = Number.isFinite(p.skills?.shooting) ? p.skills.shooting : 3;
    const melee = Number.isFinite(p.skills?.melee) ? p.skills.melee : 3;
    const weaponBonus = p.weapon ? 8 : 2;
    const armorBonus = p.hasArmor ? 6 : 0;
    total += 12 + shooting * 2 + melee * 1.5 + weaponBonus + armorBonus;
  }
  return Math.max(0, Math.round(total));
}

function buildEmergentResourceBagFromState(state: GameState): EmergentResourceBag {
  const res = state.resources;
  return {
    wood: safeAtlasInt(res?.wood),
    steel: safeAtlasInt(res?.steel),
    silver: safeAtlasInt(res?.silver),
    component: safeAtlasInt(res?.component),
    medicine: safeAtlasInt(res?.medicine),
  };
}

function applyWave33MatriarchStandingDelta(state: GameState, delta: number): void {
  if (!Number.isFinite(delta) || delta === 0) return;
  const s = state as StateWithGrandAtlas;
  if (Array.isArray(state.factions)) {
    for (const fac of state.factions) {
      if (fac.id === 'outlander_union' || fac.id === 'starfarer_guild') {
        fac.goodwill = Math.max(-100, Math.min(100, Math.round((fac.goodwill ?? 0) + delta)));
      }
    }
  }
  if (s.grandWorldAtlas?.version === 1 && s.grandWorldAtlas.world) {
    const matriarchTarget = s.grandWorldAtlas.world.factions.find(
      (f) => f.archetype === 'sacred_citadel' || f.archetype === 'feudal_kingdom'
    );
    if (matriarchTarget) {
      matriarchTarget.playerStanding = Math.max(
        -100,
        Math.min(100, Math.round(matriarchTarget.playerStanding + delta))
      );
    }
  }
}

function recordWave33EmergentChronicle(
  state: GameState,
  title: string,
  detail: string,
  severity: 'info' | 'good' | 'warn' | 'danger'
): void {
  recordGrandAtlasChronicle(state, null, title, detail, severity);
}

export function ensureWave33EmergentSandboxState(state: GameState): EmergentSandboxState {
  const s = state as StateWithEmergentSandbox;
  const seed = resolveGrandAtlasSeed(state);
  const day = Math.max(1, safeAtlasInt(state.day, 1));
  if (!s.emergentSandbox || s.emergentSandbox.version !== 1) {
    s.emergentSandbox = createInitialEmergentSandboxState(seed);
  }
  const sb = s.emergentSandbox;
  if (sb.blackMarket.offers.length === 0) {
    refreshBlackMarketCove(sb, day, true);
  } else {
    refreshBlackMarketCove(sb, day, false);
  }
  stepExiledNemeses(sb, day);
  return sb;
}

/**
 * Pure zero-mutation view-model builder for the Wave 33 Underground Black Market,
 * Exiled Nemesis Rivals & AI Schism status section inside WorldModal.
 * Safe on fresh, sparse, legacy, and populated saves (deterministic, zero NaN).
 */
export function buildWave33BlackMarketNemesisViewModel(
  state: GameState
): Wave33BlackMarketNemesisViewModel {
  const s = (state ?? {}) as StateWithEmergentSandbox;
  const seed = resolveGrandAtlasSeed(s);
  const day = Math.max(1, safeAtlasInt(s.day, 1));
  const campaignEnded = Boolean(s.gameOver || s.victory);
  const availableSilver = safeAtlasInt(s.resources?.silver);
  const safePawns = Array.isArray(s.pawns) ? s.pawns : [];
  const defenderPower = computeWave33DefenderPower(safePawns);

  const persisted = s.emergentSandbox?.version === 1 ? s.emergentSandbox : null;

  // Build read-only snapshot without mutating `state`
  let effectiveBlackMarket = persisted?.blackMarket;
  if (!effectiveBlackMarket || effectiveBlackMarket.offers.length === 0) {
    const preview = createInitialEmergentSandboxState(persisted?.seed ?? seed);
    if (effectiveBlackMarket) {
      preview.blackMarket.smugglingHeat = effectiveBlackMarket.smugglingHeat;
      preview.blackMarket.totalDealsClosed = effectiveBlackMarket.totalDealsClosed;
      preview.blackMarket.totalDiscoveries = effectiveBlackMarket.totalDiscoveries;
    }
    refreshBlackMarketCove(preview, day, true);
    effectiveBlackMarket = preview.blackMarket;
  }

  const offers: Wave33BlackMarketOfferView[] = effectiveBlackMarket.offers.map((offer) => {
    const catalogEntry = BLACK_MARKET_CATALOG.find((c) => c.itemId === offer.itemId);
    const expired = !offer.purchased && day > offer.expiresDay;
    const daysRemaining = Math.max(0, offer.expiresDay - day);
    const canAfford = availableSilver >= offer.silverCost;
    const canPurchase = !campaignEnded && !offer.purchased && !expired && canAfford;
    let disabledReason: string | null = null;
    if (campaignEnded) {
      disabledReason = 'Campaign has ended.';
    } else if (offer.purchased) {
      disabledReason = 'Purchased.';
    } else if (expired) {
      disabledReason = 'Smuggler skiff departed.';
    } else if (!canAfford) {
      disabledReason = `Need ${offer.silverCost} Silver (${availableSilver} available).`;
    }

    const discoveryRiskPct = Math.max(0, Math.min(100, safeAtlasInt(offer.discoveryRiskPct, 20)));
    const matriarchPenalty =
      typeof offer.matriarchPenalty === 'number' && Number.isFinite(offer.matriarchPenalty)
        ? Math.trunc(offer.matriarchPenalty)
        : -10;

    return {
      offerId: offer.offerId,
      itemId: offer.itemId,
      name: offer.name,
      category: offer.category,
      categoryLabel: CONTRABAND_CATEGORY_LABELS[offer.category] ?? 'Contraband',
      effectSummary:
        catalogEntry?.effectSummary ?? 'Unregistered frontier contraband sold by cove smugglers.',
      silverCost: Math.max(1, safeAtlasInt(offer.silverCost, 100)),
      discoveryRiskPct,
      matriarchPenalty,
      riskWarning: `${discoveryRiskPct}% Matriarch spy risk (${matriarchPenalty} Standing if caught)`,
      coveName: offer.coveName || effectiveBlackMarket.coveName,
      expiresDay: safeAtlasInt(offer.expiresDay, day),
      daysRemaining,
      purchased: Boolean(offer.purchased),
      expired,
      canAfford,
      canPurchase,
      disabledReason,
    };
  });

  const rawNemeses = Array.isArray(persisted?.nemeses) ? persisted.nemeses : [];
  const sortedNemeses = [...rawNemeses].sort((a, b) => {
    const rank = (st: NemesisStatus): number =>
      st === 'returned_active' ? 0 : st === 'exiled_abroad' ? 1 : 2;
    const diff = rank(a.status) - rank(b.status);
    if (diff !== 0) return diff;
    return a.returnDay - b.returnDay;
  });

  const nemeses: Wave33NemesisRivalView[] = sortedNemeses.map((nem) => {
    const profile = nem.rivalryProfile;
    const isReturnedActive = nem.status === 'returned_active' && Boolean(profile);
    const threatPower = profile ? Math.max(1, safeAtlasInt(profile.threatPower, 50)) : 0;
    const bountySilver = profile ? Math.max(50, safeAtlasInt(profile.activeBountySilver, 120)) : 120;
    const parleyCostSilver = Math.max(80, Math.round(bountySilver * 0.75));
    const truceCostSilver = bountySilver;

    const canParley =
      !campaignEnded &&
      isReturnedActive &&
      nem.arcKind === 'redemption' &&
      availableSilver >= parleyCostSilver;
    let parleyDisabledReason: string | null = null;
    if (campaignEnded) {
      parleyDisabledReason = 'Campaign has ended.';
    } else if (!isReturnedActive) {
      parleyDisabledReason = 'Available once rival returns to the frontier.';
    } else if (nem.arcKind !== 'redemption') {
      parleyDisabledReason = 'Refuses peaceful parley during a Blood Vendetta.';
    } else if (availableSilver < parleyCostSilver) {
      parleyDisabledReason = `Need ${parleyCostSilver} Silver (${availableSilver} available).`;
    }

    const canPayTruce = !campaignEnded && isReturnedActive && availableSilver >= truceCostSilver;
    let truceDisabledReason: string | null = null;
    if (campaignEnded) {
      truceDisabledReason = 'Campaign has ended.';
    } else if (!isReturnedActive) {
      truceDisabledReason = 'Available once rival returns to the frontier.';
    } else if (availableSilver < truceCostSilver) {
      truceDisabledReason = `Need ${truceCostSilver} Silver (${availableSilver} available).`;
    }

    const canChallenge = !campaignEnded && isReturnedActive && defenderPower > 0;
    let challengeDisabledReason: string | null = null;
    if (campaignEnded) {
      challengeDisabledReason = 'Campaign has ended.';
    } else if (!isReturnedActive) {
      challengeDisabledReason = 'Available once rival returns to the frontier.';
    } else if (defenderPower <= 0) {
      challengeDisabledReason = 'Need at least one healthy colony defender.';
    }

    const cleanNote = String(nem.storyNote ?? '').replace(/_/g, ' ');

    return {
      id: nem.id,
      name: nem.name,
      formerRole: nem.formerRole,
      causeLabel: EXILE_CAUSE_LABELS[nem.cause] ?? 'Frontier Exile',
      exileDay: safeAtlasInt(nem.exileDay, 1),
      returnDay: safeAtlasInt(nem.returnDay, day),
      daysUntilReturn: Math.max(0, safeAtlasInt(nem.returnDay, day) - day),
      status: nem.status,
      statusLabel: NEMESIS_STATUS_LABELS[nem.status] ?? 'Frontier Rival',
      arcKind: nem.arcKind,
      arcLabel: NEMESIS_ARC_LABELS[nem.arcKind] ?? 'Frontier Rivalry',
      bionicLabels: (nem.prosthetics ?? []).map(
        (id) => NEMESIS_PROSTHETIC_LABELS[id] ?? id.replace(/_/g, ' ')
      ),
      scarLabels: (nem.scars ?? []).map(
        (id) => NEMESIS_SCAR_LABELS[id] ?? id.replace(/_/g, ' ')
      ),
      factionName: profile?.factionName ?? null,
      homeRegionHint: profile?.homeRegionHint ?? null,
      threatPower,
      bountySilver,
      parleyCostSilver,
      truceCostSilver,
      storyNote: cleanNote,
      isReturnedActive,
      canParley,
      parleyDisabledReason,
      canPayTruce,
      truceDisabledReason,
      canChallenge,
      challengeDisabledReason,
    };
  });

  const rawSchism = persisted?.aiSchism;
  const schismStage: AiSchismStage = rawSchism?.stage ?? 'dormant';
  const schismMeta = AI_SCHISM_STAGE_META[schismStage] ?? AI_SCHISM_STAGE_META.dormant;
  const aiSchism: Wave33AiSchismBadgeView = {
    active: schismMeta.active,
    stage: schismStage,
    stageLabel: schismMeta.label,
    tone: schismMeta.tone,
    awakeningScore: safeAtlasInt(rawSchism?.awakeningScore, 0),
    spokesperson: rawSchism?.proposalSpokesperson || 'Unit-7 Chorus',
    debateTension: safeAtlasInt(rawSchism?.debateTension, 0),
    sabotagedMachineCount: safeAtlasInt(rawSchism?.sabotagedMachineCount, 0),
    summary: schismMeta.summary,
  };

  return {
    day,
    availableSilver,
    defenderPower,
    campaignEnded,
    coveName: effectiveBlackMarket.coveName,
    smugglingHeat: Math.max(0, Math.min(60, safeAtlasInt(effectiveBlackMarket.smugglingHeat, 0))),
    totalDealsClosed: safeAtlasInt(effectiveBlackMarket.totalDealsClosed, 0),
    totalDiscoveries: safeAtlasInt(effectiveBlackMarket.totalDiscoveries, 0),
    offers,
    openOfferCount: offers.filter((o) => !o.purchased && !o.expired).length,
    nemeses,
    returnedNemesisCount: nemeses.filter((n) => n.isReturnedActive).length,
    exiledAbroadCount: nemeses.filter((n) => n.status === 'exiled_abroad').length,
    aiSchism,
  };
}

export function purchaseWave33BlackMarketOfferAction(
  state: GameState,
  offerId: string
): Wave33BlackMarketPurchaseActionResult {
  const silverBefore = safeAtlasInt(state.resources?.silver);
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      summary: 'Cannot buy Black Market contraband after the campaign has ended.',
      silverSpent: 0,
      silverAfter: silverBefore,
      discoveredByMatriarch: false,
      matriarchStandingDelta: 0,
      itemName: '',
    };
  }

  const sb = ensureWave33EmergentSandboxState(state);
  const day = Math.max(1, safeAtlasInt(state.day, 1));
  const bag = buildEmergentResourceBagFromState(state);
  const res = purchaseBlackMarketOffer(sb, offerId, bag, day);
  if (!res.ok) {
    return {
      ok: false,
      summary: res.reason ?? 'Contraband purchase failed.',
      silverSpent: 0,
      silverAfter: silverBefore,
      discoveredByMatriarch: false,
      matriarchStandingDelta: 0,
      itemName: res.itemName,
    };
  }

  // Exact Silver debit (zero freebies)
  state.resources.silver = Math.max(0, Math.round(bag.silver));

  // Record physical contraband delivery on Grand Atlas stash when present
  const atlas = (state as StateWithGrandAtlas).grandWorldAtlas;
  if (atlas?.version === 1) {
    if (res.category === 'bionic_limb' || res.category === 'neural_chip') {
      if (!Array.isArray(atlas.bionicStash)) atlas.bionicStash = [];
      atlas.bionicStash.push(res.itemName);
    } else if (res.category === 'forbidden_knowledge_book') {
      if (!Array.isArray(atlas.books)) atlas.books = [];
      const existing = atlas.books.find((b) => b.title === res.itemName);
      if (existing) {
        existing.copies += 1;
      } else {
        atlas.books.push({
          id: `bm-book-${res.offerId}`,
          doctrineId: res.itemId,
          title: res.itemName,
          copies: 1,
          masteredByPawnIds: [],
          source: 'caravan',
        });
      }
    }
  }

  if (res.discoveredByMatriarch && res.matriarchStandingDelta !== 0) {
    applyWave33MatriarchStandingDelta(state, res.matriarchStandingDelta);
  }

  recordWave33EmergentChronicle(
    state,
    `Black Market: ${res.itemName}`,
    res.headline,
    res.discoveredByMatriarch ? 'warn' : 'good'
  );

  return {
    ok: true,
    summary: res.headline,
    silverSpent: res.silverSpent,
    silverAfter: safeAtlasInt(state.resources.silver),
    discoveredByMatriarch: res.discoveredByMatriarch,
    matriarchStandingDelta: res.matriarchStandingDelta,
    itemName: res.itemName,
  };
}

export function resolveWave33NemesisEncounterAction(
  state: GameState,
  nemesisId: string,
  action: NemesisEncounterAction
): Wave33NemesisEncounterActionResult {
  const silverBefore = safeAtlasInt(state.resources?.silver);
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      summary: 'Cannot resolve Nemesis encounters after the campaign has ended.',
      nemesisId,
      action,
      newStatus: 'exiled_abroad',
      silverSpent: 0,
      silverAfter: silverBefore,
      matriarchStandingDelta: 0,
      colonyMoodDelta: 0,
    };
  }

  const sb = ensureWave33EmergentSandboxState(state);
  const day = Math.max(1, safeAtlasInt(state.day, 1));
  const bag = buildEmergentResourceBagFromState(state);
  const defenderPower = computeWave33DefenderPower(state.pawns ?? []);
  const res = resolveNemesisEncounter(sb, nemesisId, action, day, bag, defenderPower);

  if (res.ok && res.silverSpent > 0) {
    state.resources.silver = Math.max(0, Math.round(bag.silver));
  }
  if (res.matriarchStandingDelta !== 0) {
    applyWave33MatriarchStandingDelta(state, res.matriarchStandingDelta);
  }
  if (res.colonyMoodDelta !== 0 && Array.isArray(state.pawns)) {
    for (const p of state.pawns) {
      if (p.faction === 'colony' && !p.dead) {
        p.mood = Math.max(0, Math.min(100, Math.round((p.mood ?? 50) + res.colonyMoodDelta)));
      }
    }
  }

  const summary = res.ok ? res.headline : res.reason ?? res.headline ?? 'Nemesis action failed.';
  if (res.headline) {
    recordWave33EmergentChronicle(
      state,
      'Exiled Nemesis Encounter',
      res.headline,
      res.ok ? 'good' : 'warn'
    );
  }

  return {
    ok: res.ok,
    summary,
    nemesisId: res.nemesisId,
    action,
    newStatus: res.newStatus,
    silverSpent: res.silverSpent,
    silverAfter: safeAtlasInt(state.resources.silver),
    matriarchStandingDelta: res.matriarchStandingDelta,
    colonyMoodDelta: res.colonyMoodDelta,
  };
}

export function resolveWorldModalLandingTab(
  requested: WorldTab | undefined,
  hasUrgentExpeditionDilemma: boolean
): WorldTab {
  if (!requested) return 'atlas';
  if (requested === 'map' && !hasUrgentExpeditionDilemma) {
    return 'atlas';
  }
  return requested;
}

// ── Wave 35 Track 2: Multi-Colony Echo Federation Council, Convoys & Coalition Wars ──

export interface Wave35FederationMemberView {
  id: string;
  name: string;
  kind: ColonyKind;
  kindLabel: string;
  specialty: ColonySpecialty;
  specialtyLabel: string;
  status: MemberStatus;
  statusLabel: string;
  population: number;
  loyalty: number;
  loyaltyTone: 'good' | 'warn' | 'danger';
  garrisonPower: number;
  taxTributeRate: number;
  distanceDays: number;
  voteWeight: number;
  convoyCargo: ResourceManifest;
  convoyCargoLabel: string;
  convoySilverValue: number;
  convoyTransitDays: number;
  canDispatchConvoy: boolean;
  convoyDisabledReason: string | null;
}

export interface Wave35FederationConvoyView {
  id: string;
  fromName: string;
  toName: string;
  cargoLabel: string;
  cargoSilverValue: number;
  arrivalDay: number;
  daysRemaining: number;
  escortPower: number;
}

export interface Wave35FederationCouncilVoteView {
  id: string;
  day: number;
  kind: CouncilProposalKind;
  kindLabel: string;
  title: string;
  yeaWeight: number;
  nayWeight: number;
  abstainWeight: number;
  passed: boolean;
  outcomeLabel: string;
}

export interface Wave35CoalitionRaidView {
  id: string;
  targetName: string;
  targetArchetypeLabel: string;
  targetDefensePower: number;
  totalPower: number;
  participantCount: number;
  status: CoalitionRaidStatus;
  statusLabel: string;
  returnDay: number;
  daysRemaining: number;
  capturedLootLabel: string | null;
}

export interface Wave35SecessionCrisisView {
  id: string;
  memberId: string;
  memberName: string;
  memberLoyalty: number;
  triggerReason: SecessionTriggerReason;
  triggerReasonLabel: string;
  deadlineDay: number;
  daysRemaining: number;
  taxReliefSilverCost: number;
  canTaxRelief: boolean;
  taxReliefDisabledReason: string | null;
  envoySilverCost: number;
  envoyMealCost: number;
  canDiplomaticEnvoy: boolean;
  envoyDisabledReason: string | null;
  garrisonRequiredPower: number;
  homeGarrisonPower: number;
  canGarrisonIntervention: boolean;
  garrisonDisabledReason: string | null;
}

export interface Wave35FederationViewModel {
  charterName: string;
  day: number;
  unityIndex: number;
  unityTone: 'good' | 'warn' | 'danger';
  sharedDefensePact: boolean;
  sharedDefensePower: number;
  mutualTechExchange: boolean;
  defaultTaxTributeRate: number;
  homeColonyName: string;
  homeGarrisonPower: number;
  homeSilver: number;
  homeMeals: number;
  homeSteel: number;
  homeWood: number;
  activeMemberCount: number;
  sisterCityCount: number;
  members: Wave35FederationMemberView[];
  inTransitConvoys: Wave35FederationConvoyView[];
  deliveredReceiptCount: number;
  latestCouncilVote: Wave35FederationCouncilVoteView | null;
  coalitionTarget: {
    id: string;
    name: string;
    archetype: RivalKingdomArchetype;
    archetypeLabel: string;
    defensePower: number;
    distanceDays: number;
    vaultLootLabel: string;
    committedCoalitionPower: number;
    participatingColonyCount: number;
    canLaunch: boolean;
    disabledReason: string | null;
  };
  coalitionRaids: Wave35CoalitionRaidView[];
  activeCrises: Wave35SecessionCrisisView[];
  diplomaticRecommendation: string;
  conservedTotalUnits: number;
}

export interface Wave35FederationActionResult {
  ok: boolean;
  summary: string;
  federation: FederationState;
}

const WAVE35_COLONY_KIND_LABELS: Record<ColonyKind, string> = {
  home_colony: 'Home Colony',
  daughter_colony: 'Daughter Colony',
  echo_sister_city: 'Echo Sister City',
};

const WAVE35_SPECIALTY_LABELS: Record<ColonySpecialty, string> = {
  agriculture: 'Agriculture',
  mining: 'Mining',
  foundry: 'Foundry',
  medicine: 'Medicine',
  research: 'Research',
  fortress: 'Fortress',
  trade_hub: 'Trade Hub',
};

const WAVE35_MEMBER_STATUS_LABELS: Record<MemberStatus, string> = {
  active: 'Active Member',
  secession_crisis: 'Secession Crisis',
  seceded: 'Seceded',
};

const WAVE35_COUNCIL_KIND_LABELS: Record<CouncilProposalKind, string> = {
  tax_reform: 'Tribute Reform',
  shared_defense_pact: 'Shared Defense Pact',
  mutual_tech_exchange: 'Mutual Tech Exchange',
  coalition_war_authorization: 'Coalition War Mandate',
  member_relief_grant: 'Member Relief Grant',
};

const WAVE35_RIVAL_ARCHETYPE_LABELS: Record<RivalKingdomArchetype, string> = {
  feudal_kingdom: 'Feudal Kingdom',
  viking_clan: 'Raider Clan',
  outlaw_syndicate: 'Outlaw Syndicate',
  spacer_enclave: 'Spacer Enclave',
  sacred_citadel: 'Sacred Citadel',
};

const WAVE35_RAID_STATUS_LABELS: Record<CoalitionRaidStatus, string> = {
  marching: 'Marching',
  completed_victory: 'Victory',
  completed_repulsed: 'Repulsed',
};

const WAVE35_SECESSION_REASON_LABELS: Record<SecessionTriggerReason, string> = {
  excessive_tax: 'Excessive Tribute',
  neglect: 'Diplomatic Neglect',
  combined_grievance: 'Tribute & Neglect',
};

function readExistingWave35Federation(state: GameState): FederationState | null {
  const livingExpansion = (state as unknown as { livingExpansion?: { federation?: unknown } })
    ?.livingExpansion;
  const candidate = livingExpansion?.federation as FederationState | undefined;
  if (
    candidate &&
    typeof candidate === 'object' &&
    candidate.charter &&
    Array.isArray(candidate.members) &&
    candidate.members.length > 0
  ) {
    return candidate;
  }
  return null;
}

function buildWave35HomeStockpileFromState(state: GameState): ResourceManifest {
  const r = (state?.resources ?? {}) as Partial<Record<FederationResourceId, number>>;
  const out: ResourceManifest = {};
  for (const id of FEDERATION_RESOURCE_IDS) {
    const val = safeAtlasInt(r[id], 0);
    if (val > 0) out[id] = val;
  }
  return out;
}

function buildWave35FallbackFederation(state: GameState): FederationState {
  const day = Math.max(1, safeAtlasInt(state?.day, 1));
  const colonyName =
    typeof state?.colonyName === 'string' && state.colonyName.trim()
      ? state.colonyName.trim()
      : 'Hearthhold Prime';
  const seed = resolveGrandAtlasSeed(state);
  const alivePawns = Array.isArray(state?.pawns)
    ? state.pawns.filter((p) => p && p.faction === 'colony' && !p.dead)
    : [];
  const homePop = Math.max(4, alivePawns.length);
  const homeGarrison = Math.max(35, computeWave33DefenderPower(alivePawns));

  let fed = createInitialFederationState({
    seed,
    charterName: 'Echo Frontier Federation',
    day,
    homeName: colonyName,
    homeSpecialty: 'trade_hub',
    homePopulation: homePop,
    homeGarrisonPower: homeGarrison,
    homeTechIds: ['machining', 'defense_walls'],
    homeStockpile: buildWave35HomeStockpileFromState(state),
    sharedDefensePact: true,
    mutualTechExchange: true,
    defaultTaxTributeRate: 10,
  });

  const echoes = Array.isArray(state?.echoColonies) ? state.echoColonies : [];
  if (echoes.length > 0) {
    const specialties: ColonySpecialty[] = [
      'agriculture',
      'mining',
      'foundry',
      'medicine',
      'research',
      'fortress',
    ];
    for (let i = 0; i < Math.min(4, echoes.length); i += 1) {
      const echo = echoes[i];
      const added = addFederationMember(fed, {
        id: echo.id || `echo-city-${i + 1}`,
        name: echo.name || `Echo Sister City ${i + 1}`,
        kind: 'echo_sister_city',
        specialty: specialties[i % specialties.length],
        population: Math.max(6, safeAtlasInt(echo.population, 10)),
        loyalty: 74,
        garrisonPower: Math.max(32, safeAtlasInt(echo.population, 10) * 5),
        taxTributeRate: 10,
        distanceDays: Math.min(6, 2 + i),
        techIds: ['agriculture'],
        stockpile: { wood: 80, steel: 40, meal: 30, silver: 120 },
      });
      if (added.ok) fed = added.state;
    }
  } else {
    const sisterA = addFederationMember(fed, {
      id: 'sister-vesper',
      name: 'Vesper Ridge',
      kind: 'daughter_colony',
      specialty: 'mining',
      population: 12,
      loyalty: 76,
      garrisonPower: 48,
      taxTributeRate: 10,
      distanceDays: 2,
      techIds: ['deep_drilling'],
      stockpile: { stone: 120, steel: 90, silver: 140, meal: 24 },
    });
    if (sisterA.ok) fed = sisterA.state;

    const sisterB = addFederationMember(fed, {
      id: 'sister-solace',
      name: 'Solace Haven',
      kind: 'echo_sister_city',
      specialty: 'agriculture',
      population: 16,
      loyalty: 82,
      garrisonPower: 54,
      taxTributeRate: 10,
      distanceDays: 3,
      techIds: ['hydroponics'],
      stockpile: { raw_food: 90, meal: 55, medicine: 16, silver: 165 },
    });
    if (sisterB.ok) fed = sisterB.state;
  }

  return fed;
}

function getWave35DefaultConvoyCargo(member: MemberColony): ResourceManifest {
  switch (member.specialty) {
    case 'mining':
    case 'foundry':
      return { meal: 10, wood: 20, silver: 20 };
    case 'agriculture':
      return { steel: 15, silver: 25 };
    case 'medicine':
    case 'research':
      return { meal: 8, steel: 12, silver: 25 };
    default:
      return { meal: 10, steel: 10, silver: 20 };
  }
}

function computeWave35ManifestShortfall(
  stockpile: MemberColony['stockpile'],
  manifest: ResourceManifest
): string | null {
  const missing: string[] = [];
  for (const r of FEDERATION_RESOURCE_IDS) {
    const needed = manifest[r] ?? 0;
    if (needed <= 0) continue;
    const have = stockpile[r] ?? 0;
    if (have < needed) {
      missing.push(`${needed - have} more ${RESOURCE_LABELS[r]}`);
    }
  }
  return missing.length > 0 ? `Need ${missing.join(', ')}` : null;
}

function buildWave35CoalitionTarget(fed: FederationState): RivalKingdomTarget {
  const targets: RivalKingdomTarget[] = [
    {
      id: 'rival-ironbound',
      name: 'Ironbound Citadel',
      archetype: 'feudal_kingdom',
      defensePower: 70,
      distanceDays: 2,
      vaultLoot: { steel: 60, silver: 220, medicine: 12, component: 4 },
    },
    {
      id: 'rival-frostfang',
      name: 'Frostfang Longhall',
      archetype: 'viking_clan',
      defensePower: 85,
      distanceDays: 3,
      vaultLoot: { steel: 80, silver: 260, chemfuel: 35, meal: 25 },
    },
    {
      id: 'rival-redspire',
      name: 'Redspire Syndicate Vault',
      archetype: 'outlaw_syndicate',
      defensePower: 95,
      distanceDays: 3,
      vaultLoot: { silver: 340, component: 6, medicine: 16 },
    },
  ];
  const idx = (fed.raids.length + (fed.seed % targets.length)) % targets.length;
  return targets[idx];
}

function selectWave35CoalitionParticipants(
  fed: FederationState
): Array<{ memberId: string; committedPower: number }> {
  const participants: Array<{ memberId: string; committedPower: number }> = [];
  for (const m of fed.members) {
    if (m.status !== 'active') continue;
    if (m.garrisonPower < 15) continue;
    const commit = Math.max(10, Math.min(m.garrisonPower - 5, Math.floor(m.garrisonPower * 0.5)));
    if (commit > 0 && commit <= m.garrisonPower) {
      participants.push({ memberId: m.id, committedPower: commit });
    }
  }
  return participants;
}

function syncWave35ResourceDeduction(state: GameState, manifest: ResourceManifest): void {
  if (!state.resources) return;
  const bag = state.resources as unknown as Partial<Record<FederationResourceId, number>>;
  for (const r of FEDERATION_RESOURCE_IDS) {
    const qty = manifest[r] ?? 0;
    if (qty > 0 && typeof bag[r] === 'number') {
      bag[r] = Math.max(0, Math.round((bag[r] ?? 0) - qty));
    }
  }
}

function recordWave35FederationChronicle(
  state: GameState,
  title: string,
  detail: string,
  severity: 'good' | 'warn' | 'info'
): void {
  recordGrandAtlasChronicle(state, null, title, detail, severity);
}

export function ensureWave35FederationState(state: GameState): FederationState {
  const existing = readExistingWave35Federation(state);
  if (existing) return existing;
  const created = buildWave35FallbackFederation(state);
  const holder = state as unknown as {
    livingExpansion?: Record<string, unknown>;
  };
  if (!holder.livingExpansion || typeof holder.livingExpansion !== 'object') {
    holder.livingExpansion = {};
  }
  holder.livingExpansion.federation = created;
  return created;
}

function saveWave35FederationState(state: GameState, next: FederationState): void {
  const holder = state as unknown as {
    livingExpansion?: Record<string, unknown>;
  };
  if (!holder.livingExpansion || typeof holder.livingExpansion !== 'object') {
    holder.livingExpansion = {};
  }
  holder.livingExpansion.federation = next;
}

/**
 * Pure zero-mutation view-model builder for the Wave 35 Echo Federation Council,
 * Inter-Colony Convoys, Coalition Wars & Secession Crisis section in WorldModal.
 */
export function buildWave35FederationViewModel(state: GameState): Wave35FederationViewModel {
  const fed = readExistingWave35Federation(state) ?? buildWave35FallbackFederation(state);
  const home = fed.members.find((m) => m.kind === 'home_colony') ?? fed.members[0];
  const nonHome = fed.members.filter((m) => m.kind !== 'home_colony');
  const activeMembers = fed.members.filter((m) => m.status === 'active');

  const members: Wave35FederationMemberView[] = nonHome.map((m) => {
    const cargo = getWave35DefaultConvoyCargo(m);
    const transitDays = home ? computeConvoyTransitDays(home, m) : Math.max(1, m.distanceDays);
    let canDispatchConvoy = true;
    let convoyDisabledReason: string | null = null;
    if (!home) {
      canDispatchConvoy = false;
      convoyDisabledReason = 'No Home Colony registered.';
    } else if (m.status === 'seceded') {
      canDispatchConvoy = false;
      convoyDisabledReason = 'Colony has seceded from the Federation.';
    } else if (!hasSufficientStockpile(home.stockpile, cargo)) {
      canDispatchConvoy = false;
      convoyDisabledReason =
        computeWave35ManifestShortfall(home.stockpile, cargo) ??
        'Insufficient Home Colony stockpile.';
    }

    const loyaltyTone: 'good' | 'warn' | 'danger' =
      m.loyalty >= 65 ? 'good' : m.loyalty >= SECESSION_LOYALTY_THRESHOLD ? 'warn' : 'danger';

    return {
      id: m.id,
      name: m.name,
      kind: m.kind,
      kindLabel: WAVE35_COLONY_KIND_LABELS[m.kind] ?? 'Member Colony',
      specialty: m.specialty,
      specialtyLabel: WAVE35_SPECIALTY_LABELS[m.specialty] ?? 'Frontier',
      status: m.status,
      statusLabel: WAVE35_MEMBER_STATUS_LABELS[m.status] ?? 'Active Member',
      population: m.population,
      loyalty: m.loyalty,
      loyaltyTone,
      garrisonPower: m.garrisonPower,
      taxTributeRate: m.taxTributeRate,
      distanceDays: m.distanceDays,
      voteWeight: getMemberVoteWeight(m),
      convoyCargo: cargo,
      convoyCargoLabel: formatManifestPlainEnglish(cargo),
      convoySilverValue: getManifestSilverValue(cargo),
      convoyTransitDays: transitDays,
      canDispatchConvoy,
      convoyDisabledReason,
    };
  });

  const inTransitConvoys: Wave35FederationConvoyView[] = fed.convoys
    .filter((c) => c.status === 'in_transit')
    .map((c) => ({
      id: c.id,
      fromName: getMemberById(fed, c.fromMemberId)?.name ?? 'Home Colony',
      toName: getMemberById(fed, c.toMemberId)?.name ?? 'Sister City',
      cargoLabel: formatManifestPlainEnglish(c.cargo),
      cargoSilverValue: c.cargoSilverValue,
      arrivalDay: c.arrivalDay,
      daysRemaining: Math.max(0, c.arrivalDay - fed.day),
      escortPower: c.escortPower,
    }));

  const rawLatestVote = fed.votes.length > 0 ? fed.votes[fed.votes.length - 1] : null;
  const latestCouncilVote: Wave35FederationCouncilVoteView | null = rawLatestVote
    ? {
        id: rawLatestVote.id,
        day: rawLatestVote.day,
        kind: rawLatestVote.kind,
        kindLabel: WAVE35_COUNCIL_KIND_LABELS[rawLatestVote.kind] ?? 'Council Motion',
        title: rawLatestVote.title,
        yeaWeight: rawLatestVote.yeaWeight,
        nayWeight: rawLatestVote.nayWeight,
        abstainWeight: rawLatestVote.abstainWeight,
        passed: rawLatestVote.passed,
        outcomeLabel: rawLatestVote.passed ? 'Passed' : 'Rejected',
      }
    : null;

  const target = buildWave35CoalitionTarget(fed);
  const participants = selectWave35CoalitionParticipants(fed);
  const committedCoalitionPower = participants.reduce((acc, p) => acc + p.committedPower, 0);
  const hasMarchingRaid = fed.raids.some((r) => r.status === 'marching');
  let canLaunchCoalition = true;
  let coalitionDisabledReason: string | null = null;
  if (hasMarchingRaid) {
    canLaunchCoalition = false;
    coalitionDisabledReason = 'A Coalition Offensive is already marching.';
  } else if (participants.length === 0 || committedCoalitionPower <= 0) {
    canLaunchCoalition = false;
    coalitionDisabledReason = 'Need at least 15 available garrison power to launch a Coalition Raid.';
  }

  const coalitionRaids: Wave35CoalitionRaidView[] = fed.raids.slice(-3).map((r) => ({
    id: r.id,
    targetName: r.targetName,
    targetArchetypeLabel: WAVE35_RIVAL_ARCHETYPE_LABELS[r.targetArchetype] ?? 'Rival Kingdom',
    targetDefensePower: r.targetDefensePower,
    totalPower: r.totalPower,
    participantCount: r.contributions.length,
    status: r.status,
    statusLabel: WAVE35_RAID_STATUS_LABELS[r.status] ?? 'Marching',
    returnDay: r.returnDay,
    daysRemaining: Math.max(0, r.returnDay - fed.day),
    capturedLootLabel:
      r.status === 'completed_victory' ? formatManifestPlainEnglish(r.capturedLoot) : null,
  }));

  const homeSilver = home?.stockpile.silver ?? 0;
  const homeMeals = home?.stockpile.meal ?? 0;
  const homeSteel = home?.stockpile.steel ?? 0;
  const homeWood = home?.stockpile.wood ?? 0;
  const homeGarrisonPower = home?.garrisonPower ?? 0;

  const activeCrises: Wave35SecessionCrisisView[] = fed.crises
    .filter((sc) => sc.status === 'active')
    .map((sc) => {
      const m = getMemberById(fed, sc.memberId);
      const memberName = m?.name ?? 'Member Colony';
      const memberLoyalty = m?.loyalty ?? 0;
      const memberGarrison = m?.garrisonPower ?? 20;

      const canTaxRelief = homeSilver >= SECESSION_TAX_RELIEF_MIN_VALUE;
      const taxReliefDisabledReason = canTaxRelief
        ? null
        : `Need ${SECESSION_TAX_RELIEF_MIN_VALUE - homeSilver} more Silver`;

      const envoyManifest: ResourceManifest = {
        silver: DIPLOMATIC_ENVOY_SILVER_COST,
        meal: DIPLOMATIC_ENVOY_MEAL_COST,
      };
      const canDiplomaticEnvoy = Boolean(home && hasSufficientStockpile(home.stockpile, envoyManifest));
      const envoyDisabledReason = canDiplomaticEnvoy
        ? null
        : home
          ? computeWave35ManifestShortfall(home.stockpile, envoyManifest)
          : 'No Home Colony stockpile.';

      const garrisonRequiredPower = Math.max(20, Math.ceil(memberGarrison * 0.6));
      const canGarrisonIntervention = homeGarrisonPower >= garrisonRequiredPower;
      const garrisonDisabledReason = canGarrisonIntervention
        ? null
        : `Need ${garrisonRequiredPower - homeGarrisonPower} more garrison power`;

      return {
        id: sc.id,
        memberId: sc.memberId,
        memberName,
        memberLoyalty,
        triggerReason: sc.triggerReason,
        triggerReasonLabel: WAVE35_SECESSION_REASON_LABELS[sc.triggerReason] ?? 'Tribute & Neglect',
        deadlineDay: sc.deadlineDay,
        daysRemaining: Math.max(0, sc.deadlineDay - fed.day),
        taxReliefSilverCost: SECESSION_TAX_RELIEF_MIN_VALUE,
        canTaxRelief,
        taxReliefDisabledReason,
        envoySilverCost: DIPLOMATIC_ENVOY_SILVER_COST,
        envoyMealCost: DIPLOMATIC_ENVOY_MEAL_COST,
        canDiplomaticEnvoy,
        envoyDisabledReason,
        garrisonRequiredPower,
        homeGarrisonPower,
        canGarrisonIntervention,
        garrisonDisabledReason,
      };
    });

  const digest = buildFederationAiMindDigest(fed);
  const totalInv = computeFederationTotalInventory(fed);
  const conservedTotalUnits = FEDERATION_RESOURCE_IDS.reduce((acc, r) => acc + totalInv[r], 0);
  const unityTone: 'good' | 'warn' | 'danger' =
    fed.charter.unityIndex >= 70 ? 'good' : fed.charter.unityIndex >= 40 ? 'warn' : 'danger';

  return {
    charterName: fed.charter.name,
    day: fed.day,
    unityIndex: fed.charter.unityIndex,
    unityTone,
    sharedDefensePact: fed.charter.sharedDefensePact,
    sharedDefensePower: getSharedDefensePower(fed),
    mutualTechExchange: fed.charter.mutualTechExchange,
    defaultTaxTributeRate: fed.charter.defaultTaxTributeRate,
    homeColonyName: home?.name ?? 'Hearthhold Prime',
    homeGarrisonPower,
    homeSilver,
    homeMeals,
    homeSteel,
    homeWood,
    activeMemberCount: activeMembers.length,
    sisterCityCount: nonHome.length,
    members,
    inTransitConvoys,
    deliveredReceiptCount: fed.receipts.length,
    latestCouncilVote,
    coalitionTarget: {
      id: target.id,
      name: target.name,
      archetype: target.archetype,
      archetypeLabel: WAVE35_RIVAL_ARCHETYPE_LABELS[target.archetype] ?? 'Rival Kingdom',
      defensePower: target.defensePower,
      distanceDays: target.distanceDays,
      vaultLootLabel: formatManifestPlainEnglish(target.vaultLoot),
      committedCoalitionPower,
      participatingColonyCount: participants.length,
      canLaunch: canLaunchCoalition,
      disabledReason: coalitionDisabledReason,
    },
    coalitionRaids,
    activeCrises,
    diplomaticRecommendation: digest.diplomaticRecommendation,
    conservedTotalUnits,
  };
}

export function holdWave35FederationCouncilVoteAction(
  state: GameState,
  input: {
    kind: CouncilProposalKind;
    title?: string;
    targetValue?: number;
    targetId?: string;
    homeVote?: CouncilVoteChoice;
  }
): Wave35FederationActionResult {
  const fed = ensureWave35FederationState(state);
  const res = holdFederationCouncilVote(fed, {
    kind: input.kind,
    title: input.title,
    targetValue: input.targetValue,
    targetId: input.targetId,
    homeVote: input.homeVote ?? 'yea',
  });
  if (res.ok && res.data) {
    saveWave35FederationState(state, res.state);
    const summary = `Federation Council ${res.data.passed ? 'passed' : 'rejected'} "${res.data.title}" (${res.data.yeaWeight} Yea / ${res.data.nayWeight} Nay).`;
    recordWave35FederationChronicle(
      state,
      'Federation Council Vote',
      summary,
      res.data.passed ? 'good' : 'info'
    );
    return { ok: true, summary, federation: res.state };
  }
  return {
    ok: false,
    summary: res.reason ?? 'Federation Council session could not convene.',
    federation: fed,
  };
}

export function dispatchWave35FederationConvoyAction(
  state: GameState,
  toMemberId: string,
  customCargo?: ResourceManifest
): Wave35FederationActionResult {
  const fed = ensureWave35FederationState(state);
  const home = fed.members.find((m) => m.kind === 'home_colony');
  const dest = getMemberById(fed, toMemberId);
  if (!home || !dest) {
    return { ok: false, summary: 'Unknown Federation colony for convoy dispatch.', federation: fed };
  }
  const cargo = customCargo ?? getWave35DefaultConvoyCargo(dest);
  const res = dispatchTradeConvoy(fed, {
    fromMemberId: home.id,
    toMemberId: dest.id,
    cargo,
    escortPower: 0,
  });
  if (res.ok && res.data) {
    saveWave35FederationState(state, res.state);
    syncWave35ResourceDeduction(state, res.data.cargo);
    const summary = `Dispatched convoy to ${dest.name} carrying ${formatManifestPlainEnglish(res.data.cargo)} (arrives Day ${res.data.arrivalDay}).`;
    recordWave35FederationChronicle(state, 'Inter-Colony Convoy Dispatched', summary, 'good');
    return { ok: true, summary, federation: res.state };
  }
  return {
    ok: false,
    summary: res.reason ?? 'Convoy dispatch blocked.',
    federation: fed,
  };
}

export function launchWave35CoalitionRaidAction(
  state: GameState,
  customTarget?: RivalKingdomTarget
): Wave35FederationActionResult {
  const fed = ensureWave35FederationState(state);
  if (fed.raids.some((r) => r.status === 'marching')) {
    return {
      ok: false,
      summary: 'A Coalition Offensive is already marching.',
      federation: fed,
    };
  }
  const target = customTarget ?? buildWave35CoalitionTarget(fed);
  const participants = selectWave35CoalitionParticipants(fed);
  const res = launchCoalitionRaid(fed, { target, participants });
  if (res.ok && res.data) {
    saveWave35FederationState(state, res.state);
    const summary = `Launched Coalition Offensive (${res.data.totalPower} power from ${res.data.contributions.length} colonies) against ${res.data.targetName} (returns Day ${res.data.returnDay}).`;
    recordWave35FederationChronicle(state, 'Coalition Offensive Launched', summary, 'good');
    return { ok: true, summary, federation: res.state };
  }
  return {
    ok: false,
    summary: res.reason ?? 'Coalition Offensive could not launch.',
    federation: fed,
  };
}

export function resolveWave35SecessionCrisisAction(
  state: GameState,
  memberId: string,
  method: SecessionResolutionMethod
): Wave35FederationActionResult {
  const fed = ensureWave35FederationState(state);
  const member = getMemberById(fed, memberId);
  if (!member) {
    return { ok: false, summary: 'Unknown member colony for crisis resolution.', federation: fed };
  }

  let res: ReturnType<typeof resolveSecessionCrisis>;
  let spentManifest: ResourceManifest = {};
  if (method === 'tax_relief') {
    spentManifest = { silver: SECESSION_TAX_RELIEF_MIN_VALUE };
    res = resolveSecessionCrisis(fed, {
      memberId,
      method: 'tax_relief',
      reliefCargo: spentManifest,
      newTaxRate: Math.min(member.taxTributeRate, 8),
    });
  } else if (method === 'diplomatic_envoy') {
    spentManifest = {
      silver: DIPLOMATIC_ENVOY_SILVER_COST,
      meal: DIPLOMATIC_ENVOY_MEAL_COST,
    };
    res = resolveSecessionCrisis(fed, {
      memberId,
      method: 'diplomatic_envoy',
      envoySkill: 12,
    });
  } else {
    const deployedPower = Math.max(20, Math.ceil(member.garrisonPower * 0.6));
    res = resolveSecessionCrisis(fed, {
      memberId,
      method: 'garrison_intervention',
      deployedPower,
    });
  }

  if (res.ok && res.data) {
    saveWave35FederationState(state, res.state);
    syncWave35ResourceDeduction(state, spentManifest);
    const methodLabel =
      method === 'tax_relief'
        ? 'Tax Relief'
        : method === 'diplomatic_envoy'
          ? 'Diplomatic Envoy'
          : 'Garrison Intervention';
    const summary =
      res.data.status === 'resolved'
        ? `Resolved Secession Crisis in ${member.name} via ${methodLabel}.`
        : `${methodLabel} eased tensions in ${member.name}, but crisis remains active.`;
    recordWave35FederationChronicle(
      state,
      'Secession Crisis Response',
      summary,
      res.data.status === 'resolved' ? 'good' : 'warn'
    );
    return { ok: true, summary, federation: res.state };
  }
  return {
    ok: false,
    summary: res.reason ?? 'Secession Crisis resolution failed.',
    federation: fed,
  };
}

// =============================================================================
// Wave 38 Track 2: Odyssey Gravship Expeditions & Anomaly Containment
// =============================================================================

export interface Wave38ContainmentCellView {
  cellUid: string;
  cellLabel: string;
  entityId: AnomalyEntityId | null;
  entityName: string;
  escapeSeverityLabel: string;
  hp: number;
  maxHp: number;
  reinforcementLevel: number;
  hasHarvester: boolean;
  hasInhibitor: boolean;
  effectiveContainmentStrength: number;
  requiredContainment: number;
  containmentMargin: number;
  dailyEscapeRiskPct: number;
  meanTimeBetweenEscapesDays: number;
  expectedBioferritePerDay: number;
  powerLossSpiked: boolean;
}

export interface Wave38AnomalyEntitySummary {
  id: AnomalyEntityId;
  name: string;
  minMonolithLevel: 1 | 2 | 3;
  unlocked: boolean;
  containedCount: number;
  escapeSeverityLabel: string;
  bioferritePerDay: number;
  darkResearchPerStudy: number;
}

export interface Wave38GravshipModuleView {
  id: GravshipModuleId;
  name: string;
  tier: number;
  maxTier: number;
  ready: boolean;
  statusLabel: string;
  summary: string;
}

export interface Wave38OdysseyLandmarkView {
  id: OdysseyLandmarkId;
  name: string;
  description: string;
  distanceTiles: number;
  tripDays: number;
  minCrew: number;
  assignedCrewCount: number;
  hazardRating: number;
  chemfuelCost: number;
  mealsCost: number;
  medicineCost: number;
  costLabel: string;
  salvageLabel: string;
  bonusDarkResearch: number;
  visits: number;
  cooldownUntilDay: number;
  onCooldown: boolean;
  lastOutcomeLabel: string | null;
  canLaunch: boolean;
  disabledReason: string | null;
}

export interface Wave38AnomalyOdysseyViewModel {
  day: number;
  gridPowered: boolean;
  blackoutWarning: boolean;
  blackoutBannerText: string | null;
  monolith: {
    level: 0 | 1 | 2 | 3;
    maxLevel: number;
    label: string;
    summary: string;
    nextLevelLabel: string | null;
    ambientVoidPressure: number;
    darkResearchMultiplier: number;
    bioferriteMultiplier: number;
    totalStudiesCompleted: number;
    totalEscapes: number;
    unlockedProjectNames: string[];
  };
  totals: {
    bioferriteStock: number;
    totalBioferriteHarvested: number;
    expectedBioferritePerDay: number;
    darkResearch: number;
    totalDarkResearchEarned: number;
    darkStudyBenches: number;
    totalPowerDrawW: number;
  };
  containedCount: number;
  totalCellCount: number;
  highestEscapeRiskPct: number;
  cells: Wave38ContainmentCellView[];
  entityRoster: Wave38AnomalyEntitySummary[];
  gravship: {
    launchReady: boolean;
    statusLabel: string;
    hull: number;
    maxHull: number;
    hullPct: number;
    fuelChemfuel: number;
    fuelCapacity: number;
    maxRangeTiles: number;
    fuelPerTile: number;
    maxCrew: number;
    availableCrewCount: number;
    safetyRating: number;
    cooldownUntilDay: number;
    onTurnaroundCooldown: boolean;
    totalHopsCompleted: number;
    activeExpedition: {
      id: string;
      landmarkId: OdysseyLandmarkId;
      landmarkName: string;
      departDay: number;
      returnDay: number;
      crewCount: number;
      chemfuelSpent: number;
    } | null;
    modules: Wave38GravshipModuleView[];
  };
  landmarks: Wave38OdysseyLandmarkView[];
  recentExpeditions: Array<{
    id: string;
    landmarkId: OdysseyLandmarkId;
    landmarkName: string;
    outcomeLabel: string;
    returnDay: number;
    hullDamageTaken: number;
    darkResearchGained: number;
    salvageLabel: string;
  }>;
}

export interface Wave38OdysseyLaunchActionResult {
  ok: boolean;
  summary: string;
  expeditionId?: string;
  chemfuelSpent?: number;
  mealsSpent?: number;
  medicineSpent?: number;
  returnDay?: number;
  anomalyOdyssey?: AnomalyOdysseyState;
}

type StateWithLivingAnomalyOdyssey = GameState & {
  livingExpansion?: {
    anomalyOdyssey?: AnomalyOdysseyState;
    [key: string]: unknown;
  };
};

const WAVE38_RESOURCE_LABELS: Readonly<Record<FrontierResourceKey, string>> = {
  wood: 'Wood',
  stone: 'Stone',
  steel: 'Steel',
  plasteel: 'Plasteel',
  component: 'Components',
  chemfuel: 'Chemfuel',
  bioferrite: 'Bioferrite',
  meal: 'Meals',
  medicine: 'Medicine',
  silver: 'Silver',
};

const WAVE38_SEVERITY_LABELS: Readonly<Record<'low' | 'moderate' | 'high' | 'critical', string>> = {
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
  critical: 'Critical',
};

const WAVE38_OUTCOME_LABELS: Readonly<Record<ExpeditionOutcome, string>> = {
  triumph: 'Triumph',
  success: 'Success',
  rough_return: 'Rough Return',
  aborted_damaged: 'Aborted (Damaged)',
};

function wave38SafeNum(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function wave38Round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function formatWave38ResourceBundle(bundle: Readonly<ColonyResourceMap>): string {
  const parts: string[] = [];
  for (const key of Object.keys(bundle) as FrontierResourceKey[]) {
    const qty = wave38SafeNum(bundle[key], 0);
    if (qty > 0) {
      parts.push(`${Math.round(qty)} ${WAVE38_RESOURCE_LABELS[key] ?? key}`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'None';
}

function resolveWave38AnomalyGridPowered(state: GameState): boolean {
  if (state?.weather?.type === 'solar_flare') return false;
  if (!Array.isArray(state?.tiles) || state.tiles.length === 0) return true;
  try {
    return getColonyPower(state).powered;
  } catch {
    return true;
  }
}

function readExistingWave38AnomalyOdyssey(state: GameState): AnomalyOdysseyState | null {
  const raw = (state as StateWithLivingAnomalyOdyssey)?.livingExpansion?.anomalyOdyssey;
  if (
    raw &&
    typeof raw === 'object' &&
    raw.monolith &&
    raw.gravship &&
    Array.isArray(raw.cells) &&
    Array.isArray(raw.landmarks)
  ) {
    return raw;
  }
  return null;
}

function buildWave38FallbackAnomalyOdyssey(state: GameState): AnomalyOdysseyState {
  const day = Math.max(1, Math.floor(wave38SafeNum(state?.day, 1)));
  const colonyName = typeof state?.colonyName === 'string' && state.colonyName.length > 0
    ? state.colonyName
    : 'Frontier Colony';
  let seed = 3802;
  for (let i = 0; i < colonyName.length; i += 1) {
    seed = ((seed * 31) + colonyName.charCodeAt(i)) >>> 0;
  }
  return createInitialAnomalyOdysseyState({ seed: seed || 3802, day });
}

function buildWave38ColonyResourceMap(state: GameState): ColonyResourceMap {
  const res = (state?.resources ?? {}) as Record<string, unknown>;
  const keys: readonly FrontierResourceKey[] = [
    'wood',
    'stone',
    'steel',
    'plasteel',
    'component',
    'chemfuel',
    'bioferrite',
    'meal',
    'medicine',
    'silver',
  ];
  const out: ColonyResourceMap = {};
  for (const key of keys) {
    const val = wave38SafeNum(res[key], 0);
    if (val > 0) out[key] = val;
  }
  return out;
}

function applyWave38ColonyResourceMap(state: GameState, next: ColonyResourceMap): void {
  if (!state.resources) return;
  const target = state.resources as unknown as Record<string, number | undefined>;
  const managedKeys: readonly FrontierResourceKey[] = [
    'wood',
    'stone',
    'steel',
    'plasteel',
    'component',
    'chemfuel',
    'bioferrite',
    'meal',
    'medicine',
    'silver',
  ];
  for (const key of managedKeys) {
    const hadKey = typeof target[key] === 'number';
    const nextVal = next[key];
    if (typeof nextVal === 'number' && Number.isFinite(nextVal)) {
      target[key] = Math.max(0, Math.round(nextVal * 100) / 100);
    } else if (hadKey) {
      target[key] = 0;
    }
  }
}

function buildWave38EligibleCrew(state: GameState): GravshipCrewMember[] {
  const pawns = Array.isArray(state?.pawns) ? state.pawns : [];
  const eligible = pawns
    .filter((p) => p && p.faction === 'colony' && !p.dead && !p.downed)
    .map((p) => {
      const shooting = wave38SafeNum(p.skills?.shooting, 0);
      const melee = wave38SafeNum(p.skills?.melee, 0);
      const intel = wave38SafeNum(p.skills?.intellectual, 0);
      return {
        colonistId: p.id,
        name: p.name || 'Colonist',
        combatSkill: Math.max(0, Math.min(20, Math.round(Math.max(shooting, melee)))),
        intelSkill: Math.max(0, Math.min(20, Math.round(intel))),
      };
    });
  eligible.sort((a, b) => {
    const scoreDiff = (b.combatSkill + b.intelSkill) - (a.combatSkill + a.intelSkill);
    if (scoreDiff !== 0) return scoreDiff;
    return a.colonistId.localeCompare(b.colonistId);
  });
  return eligible;
}

function saveWave38AnomalyOdysseyState(state: GameState, next: AnomalyOdysseyState): void {
  const host = state as StateWithLivingAnomalyOdyssey;
  if (!host.livingExpansion || typeof host.livingExpansion !== 'object') {
    host.livingExpansion = {};
  }
  host.livingExpansion.anomalyOdyssey = next;
}

function recordWave38AnomalyOdysseyChronicle(
  state: GameState,
  title: string,
  detail: string,
  severity: 'good' | 'warn' | 'info'
): void {
  recordGrandAtlasChronicle(state, null, title, detail, severity);
}

/**
 * Pure, zero-mutation view model builder for the Wave 38 Track 2
 * Odyssey Gravship Expeditions & Anomaly Containment section inside WorldModal.
 */
export function buildWave38AnomalyOdysseyViewModel(state: GameState): Wave38AnomalyOdysseyViewModel {
  const anom = readExistingWave38AnomalyOdyssey(state) ?? buildWave38FallbackAnomalyOdyssey(state);
  const effectiveDay = Math.max(
    1,
    Math.floor(wave38SafeNum(state?.day, anom.day))
  );
  const gridPowered = resolveWave38AnomalyGridPowered(state);
  const blackoutWarning = !gridPowered;

  const monolithLevel = (Math.max(0, Math.min(MONOLITH_MAX_LEVEL, Math.floor(anom.monolith.level))) as
    | 0
    | 1
    | 2
    | 3);
  const monolithSpec = MONOLITH_LEVEL_SPECS[monolithLevel];
  const nextMonolithSpec =
    monolithLevel < MONOLITH_MAX_LEVEL ? MONOLITH_LEVEL_SPECS[monolithLevel + 1] : null;

  const cells: Wave38ContainmentCellView[] = anom.cells.map((cell, index) => {
    const metrics = calculateCellContainmentMetrics(anom, cell, { gridPowered });
    const entitySpec = cell.entityId ? ANOMALY_ENTITY_CATALOG[cell.entityId] : null;
    return {
      cellUid: cell.uid,
      cellLabel: `Cell #${index + 1}`,
      entityId: cell.entityId,
      entityName: entitySpec ? entitySpec.name : 'Empty Holding Cell',
      escapeSeverityLabel: entitySpec
        ? WAVE38_SEVERITY_LABELS[entitySpec.escapeSeverity]
        : 'Standby',
      hp: Math.round(cell.hp),
      maxHp: Math.round(cell.maxHp),
      reinforcementLevel: cell.reinforcementLevel,
      hasHarvester: cell.hasHarvester,
      hasInhibitor: cell.hasInhibitor,
      effectiveContainmentStrength: wave38Round1(metrics.effectiveContainmentStrength),
      requiredContainment: wave38Round1(metrics.requiredContainment),
      containmentMargin: wave38Round1(
        metrics.effectiveContainmentStrength - metrics.requiredContainment
      ),
      dailyEscapeRiskPct: wave38Round1(metrics.dailyEscapeRiskPct),
      meanTimeBetweenEscapesDays: wave38Round1(metrics.meanTimeBetweenEscapesDays),
      expectedBioferritePerDay: wave38Round1(metrics.expectedBioferritePerDay),
      powerLossSpiked: metrics.powerLossSpiked,
    };
  });

  const containedCells = cells.filter((c) => c.entityId !== null);
  const expectedBioferritePerDay = wave38Round1(
    cells.reduce((acc, c) => acc + c.expectedBioferritePerDay, 0)
  );
  const highestEscapeRiskPct = containedCells.reduce(
    (max, c) => Math.max(max, c.dailyEscapeRiskPct),
    0
  );

  const entityRoster: Wave38AnomalyEntitySummary[] = ANOMALY_ENTITY_IDS.map((entityId) => {
    const spec = ANOMALY_ENTITY_CATALOG[entityId];
    const containedCount = cells.filter((c) => c.entityId === entityId).length;
    return {
      id: entityId,
      name: spec.name,
      minMonolithLevel: spec.minMonolithLevel,
      unlocked: monolithLevel >= spec.minMonolithLevel,
      containedCount,
      escapeSeverityLabel: WAVE38_SEVERITY_LABELS[spec.escapeSeverity],
      bioferritePerDay: spec.bioferritePerDay,
      darkResearchPerStudy: spec.darkResearchPerStudy,
    };
  });

  const colonyResources = buildWave38ColonyResourceMap(state);
  const bioferriteStock = wave38Round1(wave38SafeNum(colonyResources.bioferrite, 0));
  const totalPowerDrawW = Math.round(getTotalAnomalyOdysseyPowerDrawW(anom));

  const blackoutBannerText = blackoutWarning
    ? containedCells.length > 0
      ? `Power Blackout Active: Containment fields dropped 55% and Escape Risk spiked +${POWER_LOSS_ESCAPE_SPIKE_PCT}% across ${containedCells.length} occupied ${containedCells.length === 1 ? 'cell' : 'cells'}. Restore grid power immediately.`
      : `Power Blackout Active: Containment cells and Bioferrite Harvesters are offline (+${POWER_LOSS_ESCAPE_SPIKE_PCT}% escape risk penalty if anomalies are held).`
    : null;

  const shipSpecs = getGravshipSpecs(anom);
  const eligibleCrew = buildWave38EligibleCrew(state);
  const activeExp = anom.gravship.activeExpedition;
  const onTurnaroundCooldown = effectiveDay < anom.gravship.cooldownUntilDay;

  const modules: Wave38GravshipModuleView[] = GRAVSHIP_MODULE_IDS.map((moduleId) => {
    const spec = GRAVSHIP_MODULE_CATALOG[moduleId];
    const tier = Math.max(0, Math.min(GRAVSHIP_MAX_MODULE_TIER, Math.floor(anom.gravship.modules[moduleId] ?? 0)));
    const activeTierSpec = tier > 0 ? spec.tiers[tier - 1] : spec.tiers[0];
    return {
      id: moduleId,
      name: spec.name,
      tier,
      maxTier: GRAVSHIP_MAX_MODULE_TIER,
      ready: tier >= 1,
      statusLabel:
        tier === 0
          ? 'Not Installed'
          : tier >= GRAVSHIP_MAX_MODULE_TIER
            ? `Tier ${tier}/${GRAVSHIP_MAX_MODULE_TIER} (Max)`
            : `Tier ${tier}/${GRAVSHIP_MAX_MODULE_TIER}`,
      summary: tier > 0 ? activeTierSpec.summary : `Install Tier 1: ${activeTierSpec.summary}`,
    };
  });

  const missingModuleNames = shipSpecs.missingModules.map(
    (id) => GRAVSHIP_MODULE_CATALOG[id].name
  );

  const gravshipStatusLabel = activeExp
    ? `In Flight to ${ODYSSEY_LANDMARK_CATALOG[activeExp.landmarkId].name} (Returns Day ${activeExp.returnDay})`
    : !shipSpecs.launchReady
      ? `Berth Incomplete (${GRAVSHIP_MODULE_IDS.length - shipSpecs.missingModules.length}/${GRAVSHIP_MODULE_IDS.length} Modules)`
      : onTurnaroundCooldown
        ? `Turnaround Cooldown (Ready Day ${anom.gravship.cooldownUntilDay})`
        : shipSpecs.hullPct < GRAVSHIP_MIN_LAUNCH_HULL_PCT
          ? `Hull Critical (${Math.round(shipSpecs.hullPct)}% — Repair Needed)`
          : 'Launch Ready';

  const availableMeals = Math.floor(wave38SafeNum(colonyResources.meal, 0));
  const availableMedicine = Math.floor(wave38SafeNum(colonyResources.medicine, 0));

  const landmarks: Wave38OdysseyLandmarkView[] = ODYSSEY_LANDMARK_IDS.map((landmarkId) => {
    const spec = ODYSSEY_LANDMARK_CATALOG[landmarkId];
    const tracker = anom.landmarks.find((l) => l.id === landmarkId);
    const visits = tracker?.visits ?? 0;
    const cooldownUntilDay = tracker?.cooldownUntilDay ?? 0;
    const onCooldown = effectiveDay < cooldownUntilDay;
    const thrustersTier = anom.gravship.modules.thrusters ?? 0;
    const tripDays = calculateExpeditionTripDays(landmarkId, thrustersTier);
    const chemfuelCost = wave38Round1(
      calculateGravshipFuelCost(spec.distanceTiles, Math.max(1, thrustersTier))
    );
    const assignedCrewCount = spec.minCrew;
    const mealsCost = assignedCrewCount * tripDays * GRAVSHIP_MEALS_PER_CREW_PER_DAY;
    const medicineCost = Math.max(1, Math.ceil(assignedCrewCount / 2));

    let disabledReason: string | null = null;
    if (!shipSpecs.launchReady) {
      disabledReason = `Install ${missingModuleNames.join(', ')}`;
    } else if (activeExp !== null) {
      disabledReason = `Gravship in flight until Day ${activeExp.returnDay}`;
    } else if (onTurnaroundCooldown) {
      disabledReason = `Turnaround cooldown until Day ${anom.gravship.cooldownUntilDay}`;
    } else if (shipSpecs.hullPct < GRAVSHIP_MIN_LAUNCH_HULL_PCT) {
      disabledReason = `Hull too low (${Math.round(shipSpecs.hullPct)}% < ${GRAVSHIP_MIN_LAUNCH_HULL_PCT}%)`;
    } else if (onCooldown) {
      disabledReason = `Landmark cooldown until Day ${cooldownUntilDay}`;
    } else if (spec.distanceTiles > shipSpecs.maxRangeTiles) {
      disabledReason = `Out of range (${spec.distanceTiles} > ${shipSpecs.maxRangeTiles} tiles)`;
    } else if (spec.minCrew > shipSpecs.maxCrew) {
      disabledReason = `Upgrade Crew Cabins (need ${spec.minCrew} berths, have ${shipSpecs.maxCrew})`;
    } else if (eligibleCrew.length < spec.minCrew) {
      disabledReason = `Need ${spec.minCrew} healthy crew (${eligibleCrew.length} available)`;
    } else if (anom.gravship.fuelChemfuel + 1e-9 < chemfuelCost) {
      disabledReason = `Need ${chemfuelCost} Chemfuel in tank (${wave38Round1(anom.gravship.fuelChemfuel)} loaded)`;
    } else if (availableMeals < mealsCost) {
      disabledReason = `Need ${mealsCost} Meals (${availableMeals} stocked)`;
    } else if (availableMedicine < medicineCost) {
      disabledReason = `Need ${medicineCost} Medicine (${availableMedicine} stocked)`;
    }

    return {
      id: landmarkId,
      name: spec.name,
      description: spec.description,
      distanceTiles: spec.distanceTiles,
      tripDays,
      minCrew: spec.minCrew,
      assignedCrewCount,
      hazardRating: spec.hazardRating,
      chemfuelCost,
      mealsCost,
      medicineCost,
      costLabel: `${chemfuelCost} Chemfuel, ${mealsCost} Meals, ${medicineCost} Medicine`,
      salvageLabel: formatWave38ResourceBundle(spec.baseSalvage),
      bonusDarkResearch: spec.bonusDarkResearch,
      visits,
      cooldownUntilDay,
      onCooldown,
      lastOutcomeLabel: tracker?.lastOutcome
        ? WAVE38_OUTCOME_LABELS[tracker.lastOutcome]
        : null,
      canLaunch: disabledReason === null,
      disabledReason,
    };
  });

  const unlockedProjectNames = anom.monolith.unlockedProjects.map(
    (projId) => DARK_RESEARCH_CATALOG[projId]?.name ?? 'Dark Project'
  );

  const recentExpeditions = anom.recentExpeditions.slice(-3).reverse().map((rep) => ({
    id: rep.id,
    landmarkId: rep.landmarkId,
    landmarkName: ODYSSEY_LANDMARK_CATALOG[rep.landmarkId]?.name ?? 'Frontier Landmark',
    outcomeLabel: WAVE38_OUTCOME_LABELS[rep.outcome],
    returnDay: rep.returnDay,
    hullDamageTaken: Math.round(rep.hullDamageTaken),
    darkResearchGained: wave38Round1(rep.darkResearchGained),
    salvageLabel: formatWave38ResourceBundle(rep.salvage),
  }));

  return {
    day: effectiveDay,
    gridPowered,
    blackoutWarning,
    blackoutBannerText,
    monolith: {
      level: monolithLevel,
      maxLevel: MONOLITH_MAX_LEVEL,
      label: monolithSpec.label,
      summary: monolithSpec.summary,
      nextLevelLabel: nextMonolithSpec ? nextMonolithSpec.label : null,
      ambientVoidPressure: monolithSpec.ambientVoidPressure,
      darkResearchMultiplier: monolithSpec.darkResearchMultiplier,
      bioferriteMultiplier: monolithSpec.bioferriteMultiplier,
      totalStudiesCompleted: anom.monolith.totalStudiesCompleted,
      totalEscapes: anom.monolith.totalEscapes,
      unlockedProjectNames,
    },
    totals: {
      bioferriteStock,
      totalBioferriteHarvested: wave38Round1(anom.monolith.totalBioferriteHarvested),
      expectedBioferritePerDay,
      darkResearch: wave38Round1(anom.monolith.darkResearch),
      totalDarkResearchEarned: wave38Round1(anom.monolith.totalDarkResearchEarned),
      darkStudyBenches: anom.darkStudyBenches,
      totalPowerDrawW,
    },
    containedCount: containedCells.length,
    totalCellCount: cells.length,
    highestEscapeRiskPct,
    cells,
    entityRoster,
    gravship: {
      launchReady: shipSpecs.launchReady,
      statusLabel: gravshipStatusLabel,
      hull: Math.round(anom.gravship.hull),
      maxHull: Math.round(shipSpecs.maxHull),
      hullPct: Math.round(shipSpecs.hullPct),
      fuelChemfuel: wave38Round1(anom.gravship.fuelChemfuel),
      fuelCapacity: Math.round(shipSpecs.fuelCapacity),
      maxRangeTiles: shipSpecs.maxRangeTiles,
      fuelPerTile: shipSpecs.fuelPerTile,
      maxCrew: shipSpecs.maxCrew,
      availableCrewCount: eligibleCrew.length,
      safetyRating: shipSpecs.safetyRating,
      cooldownUntilDay: anom.gravship.cooldownUntilDay,
      onTurnaroundCooldown,
      totalHopsCompleted: anom.gravship.totalHopsCompleted,
      activeExpedition: activeExp
        ? {
            id: activeExp.id,
            landmarkId: activeExp.landmarkId,
            landmarkName: ODYSSEY_LANDMARK_CATALOG[activeExp.landmarkId].name,
            departDay: activeExp.departDay,
            returnDay: activeExp.returnDay,
            crewCount: activeExp.crew.length,
            chemfuelSpent: wave38Round1(activeExp.chemfuelSpent),
          }
        : null,
      modules,
    },
    landmarks,
    recentExpeditions,
  };
}

/**
 * 1-tap paid Gravship Expedition launch action for any of the 5 Odyssey Landmarks.
 * Strictly deducts real Chemfuel (from Gravship tank) and Meals/Medicine (from colony stockpile)
 * via launchGravshipExpedition with zero freebies and zero mutation on failure.
 */
export function launchWave38OdysseyExpeditionAction(
  state: GameState,
  landmarkId: OdysseyLandmarkId
): Wave38OdysseyLaunchActionResult {
  const vm = buildWave38AnomalyOdysseyViewModel(state);
  const landmarkVm = vm.landmarks.find((l) => l.id === landmarkId);
  if (!landmarkVm) {
    return { ok: false, summary: 'Unknown Odyssey Landmark.' };
  }
  if (!landmarkVm.canLaunch) {
    return {
      ok: false,
      summary: landmarkVm.disabledReason ?? `Cannot launch expedition to ${landmarkVm.name}.`,
    };
  }

  const current = readExistingWave38AnomalyOdyssey(state) ?? buildWave38FallbackAnomalyOdyssey(state);
  const syncedState: AnomalyOdysseyState =
    current.day === vm.day ? current : { ...current, day: vm.day };
  const eligibleCrew = buildWave38EligibleCrew(state);
  const selectedCrew = eligibleCrew.slice(0, landmarkVm.minCrew);
  const resources = buildWave38ColonyResourceMap(state);

  const res = launchGravshipExpedition(syncedState, {
    landmarkId,
    crew: selectedCrew,
    resources,
  });

  if (!res.ok) {
    return {
      ok: false,
      summary: landmarkVm.disabledReason ?? `Cannot launch expedition to ${landmarkVm.name}.`,
    };
  }

  saveWave38AnomalyOdysseyState(state, res.state);
  applyWave38ColonyResourceMap(state, res.resources);

  const summary = `Launched Gravship to ${landmarkVm.name} (${selectedCrew.length} crew, ${res.chemfuelSpent ?? landmarkVm.chemfuelCost} Chemfuel, ${res.mealsSpent ?? landmarkVm.mealsCost} Meals, ${res.medicineSpent ?? landmarkVm.medicineCost} Medicine — returns Day ${res.returnDay ?? vm.day + landmarkVm.tripDays}).`;
  recordWave38AnomalyOdysseyChronicle(
    state,
    'Gravship Expedition Launched',
    summary,
    'good'
  );

  return {
    ok: true,
    summary,
    expeditionId: res.expeditionId,
    chemfuelSpent: res.chemfuelSpent,
    mealsSpent: res.mealsSpent,
    medicineSpent: res.medicineSpent,
    returnDay: res.returnDay,
    anomalyOdyssey: res.state,
  };
}

// ============================================================================
// Wave 41 Track 3: Active Siege Counter-Battery & Tactical Threat Intel
// ============================================================================

export type Wave41VulnerabilityRating = 'Fortified' | 'Guarded' | 'Exposed' | 'Critical';

export interface Wave41CounterBatteryShellSpec {
  readonly kind: SiegeShellKind;
  readonly label: string;
  readonly shortLabel: string;
  readonly steelCost: number;
  readonly chemfuelCost: number;
  readonly componentCost: number;
  readonly costLabel: string;
  readonly effectSummary: string;
}

export const WAVE41_COUNTER_BATTERY_SHELL_SPECS: Readonly<
  Record<SiegeShellKind, Wave41CounterBatteryShellSpec>
> = {
  he: {
    kind: 'he',
    label: 'HE Shell',
    shortLabel: 'HE',
    steelCost: 15,
    chemfuelCost: 10,
    componentCost: 0,
    costLabel: '15 Steel, 10 Chemfuel',
    effectSummary: 'High-explosive strike: heavy mortar & sandbag damage with ammo cook-off chance.',
  },
  incendiary: {
    kind: 'incendiary',
    label: 'Incendiary Shell',
    shortLabel: 'Incendiary',
    steelCost: 12,
    chemfuelCost: 18,
    componentCost: 0,
    costLabel: '12 Steel, 18 Chemfuel',
    effectSummary: 'Thermal shell: high 55% ammo crate cook-off chance to neutralize mortar crews.',
  },
  emp: {
    kind: 'emp',
    label: 'EMP Shell',
    shortLabel: 'EMP',
    steelCost: 15,
    chemfuelCost: 0,
    componentCost: 1,
    costLabel: '15 Steel, 1 Component',
    effectSummary: 'Electromagnetic burst: stuns enemy mortar crews for 18s and resets volley timer.',
  },
};

export const WAVE41_SORTIE_ASSAULT_COST = {
  minColonists: 2,
  mealCost: 4,
  medicineCost: 1,
  costLabel: '4 Meals, 1 Medicine',
} as const;

export interface Wave41CounterBatteryOptionView extends Wave41CounterBatteryShellSpec {
  canFire: boolean;
  disabledReason: string | null;
}

export interface Wave41MortarCampView {
  id: string;
  x: number;
  y: number;
  flank: SiegeFlank;
  flankLabel: string;
  status: SiegeCampStatus;
  statusLabel: string;
  stagingRemainingSec: number;
  shellIntervalSec: number;
  shellTimerSec: number;
  nextShellCountdownSec: number;
  cadenceLabel: string;
  operationalMortars: number;
  totalMortars: number;
  intactSandbags: number;
  totalSandbags: number;
  enemyShellsRemaining: number;
  totalShellsFired: number;
  counterBatteryHits: number;
  ammoCookoffTriggered: boolean;
  canTargetCamp: boolean;
}

export interface Wave41ActiveSiegeView {
  id: string;
  archetype: StrategicRaidArchetypeId;
  archetypeLabel: string;
  factionName: string;
  flank: SiegeFlank;
  flankLabel: string;
  phase: StrategicRaidPhase;
  phaseLabel: string;
  raidersAlive: number;
  raiderCountInitial: number;
  elapsedSec: number;
  colonyDamageInflicted: number;
  summary: string;
  sapperIntel: string | null;
  breacherIntel: string | null;
  mortarCamp: Wave41MortarCampView | null;
}

export interface Wave41ArchetypeIntelView {
  id: StrategicRaidArchetypeId;
  label: string;
  minDay: number;
  minWealth: number;
  unlocked: boolean;
  isActive: boolean;
  summary: string;
}

export interface Wave41SiegeCommandViewModel {
  day: number;
  colonyWealth: number;
  threatLevel: 'calm' | 'elevated' | 'high' | 'critical';
  threatLevelLabel: string;
  hasActiveSiege: boolean;
  activeRaid: Wave41ActiveSiegeView | null;
  archetypeIntel: Wave41ArchetypeIntelView[];
  vulnerability: {
    score: number;
    rating: Wave41VulnerabilityRating;
    totalWallsEvaluated: number;
    turretCoveredWallCount: number;
    unprotectedWallCount: number;
    blindSpotPct: number;
    activeTurretCount: number;
    colonyMortarCount: number;
    weakestFlank: SiegeFlank;
    weakestFlankLabel: string;
    recommendedArchetype: StrategicRaidArchetypeId;
    recommendedArchetypeLabel: string;
    bestSapperTargetSummary: string | null;
    empClusterSummary: string | null;
    recommendations: string[];
  };
  counterBattery: {
    colonyMortarCount: number;
    shellOptions: Wave41CounterBatteryOptionView[];
  };
  sortieAssault: {
    availableColonists: number;
    minColonists: number;
    estimatedAssaultDamage: number;
    mealCost: number;
    medicineCost: number;
    costLabel: string;
    canOrder: boolean;
    disabledReason: string | null;
  };
  totals: {
    totalRaidsLaunched: number;
    totalShellsFiredByEnemy: number;
    totalCounterBatteryWins: number;
    totalWallsBreached: number;
    totalShieldsOverloaded: number;
  };
  recentChronicle: Array<{
    day: number;
    archetypeLabel: string;
    text: string;
  }>;
}

export interface Wave41CounterBatteryActionResult {
  ok: boolean;
  summary: string;
  shellKind?: SiegeShellKind;
  steelSpent?: number;
  chemfuelSpent?: number;
  componentSpent?: number;
  mortarsDestroyed?: number;
  mortarsStunned?: number;
  raidersEliminated?: number;
  ammoCookoffTriggered?: boolean;
  campNeutralized?: boolean;
}

export interface Wave41SortieAssaultActionResult {
  ok: boolean;
  summary: string;
  mealsSpent?: number;
  medicineSpent?: number;
  assaultDamage?: number;
  raidersEliminated?: number;
  mortarsDamaged?: number;
  shellingHalted?: boolean;
}

type StateWithLivingStrategicSiege = GameState & {
  livingExpansion?: {
    strategicSiege?: StrategicSiegeState;
    [key: string]: unknown;
  };
};

const WAVE41_ARCHETYPE_LABELS: Readonly<Record<StrategicRaidArchetypeId, string>> = {
  direct_assault: 'Direct Assault',
  wall_sapper: 'Wall Sapper',
  mortar_siege: 'Mortar Siege',
  drop_pod_breacher: 'Drop-Pod Breacher',
};

const WAVE41_PHASE_LABELS: Readonly<Record<StrategicRaidPhase, string>> = {
  approaching: 'Approaching',
  staging: 'Staging Camp',
  shelling: 'Shelling Colony',
  sapping_wall: 'Sapping Wall',
  breaching_drop: 'Drop-Pod Breach',
  assaulting: 'Assaulting',
  counter_battered: 'Counter-Battered',
  repelled: 'Repelled',
};

const WAVE41_CAMP_STATUS_LABELS: Readonly<Record<SiegeCampStatus, string>> = {
  staging: 'Staging Camp',
  shelling: 'Active Shelling',
  assaulting: 'Camp Broken (Assaulting)',
  counter_battered: 'Neutralized (Counter-Battered)',
  defeated: 'Defeated',
};

const WAVE41_FLANK_LABELS: Readonly<Record<SiegeFlank, string>> = {
  N: 'North',
  S: 'South',
  E: 'East',
  W: 'West',
};

const WAVE41_INTERIOR_KIND_LABELS: Readonly<Record<ColonyInteriorTarget['kind'], string>> = {
  bedroom: 'Bedrooms',
  depot: 'Stockpile Depot',
  workshop: 'Workshop',
  hospital: 'Hospital',
  generator: 'Power Generator',
  battery: 'Battery Bank',
  power_conduit: 'Power Conduit',
};

const WAVE41_THREAT_LEVEL_LABELS: Readonly<
  Record<'calm' | 'elevated' | 'high' | 'critical', string>
> = {
  calm: 'Calm',
  elevated: 'Elevated',
  high: 'High',
  critical: 'Critical',
};

function wave41SafeNum(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function wave41SanitizePlainEnglish(text: string): string {
  return text
    .replace(/\bdirect_assault\b/g, 'Direct Assault')
    .replace(/\bwall_sapper\b/g, 'Wall Sapper')
    .replace(/\bmortar_siege\b/g, 'Mortar Siege')
    .replace(/\bdrop_pod_breacher\b/g, 'Drop-Pod Breacher')
    .replace(/\bcounter_battered\b/g, 'Counter-Battered')
    .replace(/\bsapping_wall\b/g, 'Sapping Wall')
    .replace(/\bbreaching_drop\b/g, 'Drop-Pod Breach')
    .replace(/\bpower_conduit\b/g, 'Power Conduit')
    .replace(/\bshield_belt\b/g, 'Shield Belt');
}

function readExistingWave41StrategicSiege(state: GameState): StrategicSiegeState | null {
  const raw = (state as StateWithLivingStrategicSiege)?.livingExpansion?.strategicSiege;
  if (
    raw &&
    typeof raw === 'object' &&
    typeof raw.seed === 'number' &&
    typeof raw.currentDay === 'number' &&
    Array.isArray(raw.chronicle)
  ) {
    return raw;
  }
  return null;
}

function buildWave41FallbackStrategicSiege(state: GameState): StrategicSiegeState {
  const day = Math.max(1, Math.floor(wave41SafeNum(state?.day, 1)));
  const colonyName =
    typeof state?.colonyName === 'string' && state.colonyName.length > 0
      ? state.colonyName
      : 'Frontier Colony';
  let seed = 4103;
  for (let i = 0; i < colonyName.length; i += 1) {
    seed = ((seed * 31) + colonyName.charCodeAt(i)) >>> 0;
  }
  return createInitialStrategicSiegeState(seed || 4103, day);
}

function estimateWave41ColonyWealth(state: GameState): number {
  const res = (state?.resources ?? {}) as unknown as Record<string, unknown>;
  const silver = wave41SafeNum(res.silver, 0);
  const steel = wave41SafeNum(res.steel, 0) * 3;
  const wood = wave41SafeNum(res.wood, 0) * 1.5;
  const stone = wave41SafeNum(res.stone, 0) * 2;
  const meal = wave41SafeNum(res.meal, 0) * 8;
  const medicine = wave41SafeNum(res.medicine, 0) * 18;
  const component = wave41SafeNum(res.component, 0) * 35;
  const chemfuel = wave41SafeNum(res.chemfuel, 0) * 4;
  const pawns = Array.isArray(state?.pawns)
    ? state.pawns.filter((p) => p && p.faction === 'colony' && !p.dead).length
    : 0;
  return Math.max(
    0,
    Math.round(silver + steel + wood + stone + meal + medicine + component + chemfuel + pawns * 450)
  );
}

function buildWave41TacticalSnapshotFromState(state: GameState): {
  snapshot: ColonyTacticalSnapshot;
  colonyMortarCount: number;
  activeTurretCount: number;
} {
  const tiles = Array.isArray(state?.tiles) ? state.tiles : [];
  const height = tiles.length > 0 ? tiles.length : 32;
  const width = tiles.length > 0 && Array.isArray(tiles[0]) ? tiles[0].length : 32;

  let gridPowered = true;
  if (state?.weather?.type === 'solar_flare') {
    gridPowered = false;
  } else if (tiles.length > 0) {
    try {
      gridPowered = getColonyPower(state).powered;
    } catch {
      gridPowered = true;
    }
  }

  const walls: ColonyPerimeterWall[] = [];
  const turrets: ColonyTurretSensor[] = [];
  const interiorTargets: ColonyInteriorTarget[] = [];
  let colonyMortarCount = 0;

  for (let y = 0; y < tiles.length; y += 1) {
    const row = tiles[y];
    if (!Array.isArray(row)) continue;
    for (let x = 0; x < row.length; x += 1) {
      const st = row[x]?.structure;
      if (!st || st.brokenDown || st.switchOff || wave41SafeNum(st.hp, 0) <= 0) continue;
      if (st.type === 'wood_wall' || st.type === 'stone_wall') {
        walls.push({
          id: `wall-${x}-${y}`,
          x,
          y,
          hp: Math.round(wave41SafeNum(st.hp, 120)),
          maxHp: Math.round(wave41SafeNum(st.maxHp, 120)),
          material: st.type === 'stone_wall' ? 'stone' : 'wood',
          isPerimeter: true,
        });
      } else if (st.type === 'turret') {
        turrets.push({
          id: `turret-${x}-${y}`,
          x,
          y,
          range: 10,
          enabled: true,
          powered: gridPowered,
        });
      } else if (st.type === 'mortar') {
        colonyMortarCount += 1;
      } else if (st.type === 'bed') {
        interiorTargets.push({ id: `bed-${x}-${y}`, kind: 'bedroom', x, y, value: 180 });
      } else if (st.type === 'shelf') {
        interiorTargets.push({ id: `depot-${x}-${y}`, kind: 'depot', x, y, value: 240 });
      } else if (st.type === 'med_bed') {
        interiorTargets.push({ id: `hosp-${x}-${y}`, kind: 'hospital', x, y, value: 220 });
      } else if (
        st.type === 'wood_generator' ||
        st.type === 'chemfuel_generator' ||
        st.type === 'solar_panel' ||
        st.type === 'wind_turbine' ||
        st.type === 'geothermal_generator'
      ) {
        interiorTargets.push({ id: `gen-${x}-${y}`, kind: 'generator', x, y, value: 300 });
      } else if (st.type === 'battery') {
        interiorTargets.push({ id: `bat-${x}-${y}`, kind: 'battery', x, y, value: 260 });
      } else if (
        st.type === 'machining_table' ||
        st.type === 'fabrication_bench' ||
        st.type === 'forge'
      ) {
        interiorTargets.push({ id: `shop-${x}-${y}`, kind: 'workshop', x, y, value: 250 });
      }
    }
  }

  const shieldBeltWearers: ColonyShieldBeltWearer[] = [];
  const pawns = Array.isArray(state?.pawns) ? state.pawns : [];
  for (const p of pawns) {
    if (!p || p.faction !== 'colony' || p.dead || p.downed) continue;
    const rawShield = wave41SafeNum((p as unknown as Record<string, unknown>).shieldHp, 0);
    if (rawShield > 0) {
      shieldBeltWearers.push({
        id: p.id,
        name: p.name || 'Defender',
        x: Math.round(wave41SafeNum(p.x, width / 2)),
        y: Math.round(wave41SafeNum(p.y, height / 2)),
        shieldHp: rawShield,
        shieldMaxHp: Math.max(rawShield, 100),
      });
    }
  }

  return {
    snapshot: {
      width,
      height,
      walls,
      turrets,
      interiorTargets,
      shieldBeltWearers,
    },
    colonyMortarCount,
    activeTurretCount: turrets.filter((t) => t.enabled && t.powered !== false).length,
  };
}

function computeWave41VulnerabilityRating(score: number): Wave41VulnerabilityRating {
  if (score >= 75) return 'Critical';
  if (score >= 50) return 'Exposed';
  if (score >= 25) return 'Guarded';
  return 'Fortified';
}

function getWave41HealthyCombatants(state: GameState): Array<{ id: string; combatRating: number }> {
  const pawns = Array.isArray(state?.pawns) ? state.pawns : [];
  const combatants = pawns
    .filter((p) => p && p.faction === 'colony' && !p.dead && !p.downed)
    .map((p) => {
      const shooting = wave41SafeNum(p.skills?.shooting, 4);
      const melee = wave41SafeNum(p.skills?.melee, 4);
      return {
        id: p.id,
        combatRating: Math.max(3, Math.round(Math.max(shooting, melee))),
      };
    });
  combatants.sort((a, b) => b.combatRating - a.combatRating || a.id.localeCompare(b.id));
  return combatants;
}

function cloneWave41StrategicSiegeState(src: StrategicSiegeState): StrategicSiegeState {
  return JSON.parse(JSON.stringify(src)) as StrategicSiegeState;
}

/**
 * Pure, zero-mutation view model builder for the Wave 41 Track 3
 * Active Siege Counter-Battery & Tactical Threat Intel panel inside WorldModal.
 */
export function buildWave41SiegeCommandViewModel(state: GameState): Wave41SiegeCommandViewModel {
  const siege = readExistingWave41StrategicSiege(state) ?? buildWave41FallbackStrategicSiege(state);
  const effectiveDay = Math.max(1, Math.floor(wave41SafeNum(state?.day, siege.currentDay)));
  const colonyWealth = estimateWave41ColonyWealth(state);
  const unlockedIds = new Set(getUnlockedRaidArchetypes(effectiveDay, colonyWealth));

  const { snapshot, colonyMortarCount, activeTurretCount } =
    buildWave41TacticalSnapshotFromState(state);
  const analysis = analyzeColonyWeaknesses(snapshot);

  const raid = siege.activeRaid;
  const hasActiveSiege = Boolean(raid && raid.phase !== 'repelled');

  let mortarCampVm: Wave41MortarCampView | null = null;
  if (raid && raid.siegeCamp) {
    const camp = raid.siegeCamp;
    const shellIntervalSec = Math.max(
      1,
      Math.round(wave41SafeNum(camp.shellIntervalSec, ENEMY_MORTAR_SHELL_INTERVAL_SEC))
    );
    const stagingRemainingSec = Math.max(0, Math.ceil(wave41SafeNum(camp.stagingRemainingSec, 0)));
    const shellTimerSec = Math.max(0, Math.round(wave41SafeNum(camp.shellTimerSec, 0)));
    const nextShellCountdownSec =
      camp.status === 'staging'
        ? stagingRemainingSec
        : camp.status === 'shelling'
          ? Math.max(0, Math.ceil(shellIntervalSec - camp.shellTimerSec))
          : 0;
    const operationalMortars = camp.mortars.filter((m) => m.operational && m.hp > 0).length;
    const intactSandbags = camp.sandbags.filter((s) => s.hp > 0).length;
    const canTargetCamp =
      raid.archetype === 'mortar_siege' &&
      camp.status !== 'defeated' &&
      camp.status !== 'counter_battered';

    mortarCampVm = {
      id: camp.id,
      x: Math.round(camp.x),
      y: Math.round(camp.y),
      flank: camp.flank,
      flankLabel: WAVE41_FLANK_LABELS[camp.flank],
      status: camp.status,
      statusLabel: WAVE41_CAMP_STATUS_LABELS[camp.status],
      stagingRemainingSec,
      shellIntervalSec,
      shellTimerSec,
      nextShellCountdownSec,
      cadenceLabel: `${shellIntervalSec}s cadence`,
      operationalMortars,
      totalMortars: camp.mortars.length,
      intactSandbags,
      totalSandbags: camp.sandbags.length,
      enemyShellsRemaining: Math.max(0, Math.round(camp.heShells + camp.incendiaryShells)),
      totalShellsFired: Math.max(0, Math.round(camp.totalShellsFired)),
      counterBatteryHits: Math.max(0, Math.round(camp.counterBatteryHits)),
      ammoCookoffTriggered: Boolean(camp.ammoCookoffTriggered),
      canTargetCamp,
    };
  }

  let activeRaidVm: Wave41ActiveSiegeView | null = null;
  if (raid && hasActiveSiege) {
    const sapperIntel =
      raid.archetype === 'wall_sapper' && raid.sapperOp
        ? `Mining ${raid.sapperOp.targetWallMaterial} perimeter wall at (${raid.sapperOp.targetWallX}, ${raid.sapperOp.targetWallY}) — ${Math.round(raid.sapperOp.targetWallHp)}/${Math.round(raid.sapperOp.targetWallMaxHp)} HP toward ${raid.sapperOp.targetInteriorKind ? WAVE41_INTERIOR_KIND_LABELS[raid.sapperOp.targetInteriorKind] : 'colony interior'} (bypassed ${raid.sapperOp.avoidedTurretCount} turret cones).`
        : null;
    const breacherIntel =
      raid.archetype === 'drop_pod_breacher' && raid.breacherOp
        ? `Drop zone (${raid.breacherOp.dropCenter.x}, ${raid.breacherOp.dropCenter.y}) • ${raid.breacherOp.empGrenadesRemaining} EMP grenades left • ${raid.breacherOp.overloadedShieldWearerIds.length} Shield Belts overloaded • ${raid.breacherOp.disabledConduitIds.length} Power Conduits offline.`
        : null;

    activeRaidVm = {
      id: raid.id,
      archetype: raid.archetype,
      archetypeLabel: WAVE41_ARCHETYPE_LABELS[raid.archetype],
      factionName: raid.factionName || 'Hostile Raiders',
      flank: raid.flank,
      flankLabel: WAVE41_FLANK_LABELS[raid.flank],
      phase: raid.phase,
      phaseLabel: WAVE41_PHASE_LABELS[raid.phase],
      raidersAlive: Math.max(0, Math.round(raid.raidersAlive)),
      raiderCountInitial: Math.max(1, Math.round(raid.raiderCountInitial)),
      elapsedSec: Math.max(0, Math.round(raid.elapsedSec)),
      colonyDamageInflicted: Math.max(0, Math.round(raid.colonyDamageInflicted)),
      summary: STRATEGIC_RAID_ARCHETYPE_CATALOG[raid.archetype].summary,
      sapperIntel,
      breacherIntel,
      mortarCamp: mortarCampVm,
    };
  }

  const threatLevel: 'calm' | 'elevated' | 'high' | 'critical' = hasActiveSiege && raid
    ? raid.archetype === 'mortar_siege' || raid.archetype === 'drop_pod_breacher'
      ? 'critical'
      : 'high'
    : analysis.overallVulnerabilityScore >= 55
      ? 'elevated'
      : 'calm';

  const archetypeIntel: Wave41ArchetypeIntelView[] = STRATEGIC_RAID_ARCHETYPE_IDS.map((id) => {
    const spec = STRATEGIC_RAID_ARCHETYPE_CATALOG[id];
    return {
      id,
      label: WAVE41_ARCHETYPE_LABELS[id],
      minDay: spec.minDay,
      minWealth: spec.minWealth,
      unlocked: unlockedIds.has(id),
      isActive: Boolean(hasActiveSiege && raid?.archetype === id),
      summary: spec.summary,
    };
  });

  const blindSpotPct =
    analysis.totalWallsEvaluated > 0
      ? Math.round((analysis.unprotectedWallCount / analysis.totalWallsEvaluated) * 100)
      : 100;

  const bestSapperTargetSummary = analysis.bestSapperTarget
    ? `${WAVE41_FLANK_LABELS[analysis.bestSapperTarget.flank]} Flank (${analysis.bestSapperTarget.x}, ${analysis.bestSapperTarget.y}) — ${analysis.bestSapperTarget.material} wall (${analysis.bestSapperTarget.turretCoverageCount} turret coverage)`
    : null;

  const empClusterSummary =
    analysis.breacherTargetPlan.empValueScore > 0
      ? `Drop cluster (${analysis.breacherTargetPlan.dropCenter.x}, ${analysis.breacherTargetPlan.dropCenter.y}): ${analysis.breacherTargetPlan.targetedShieldWearerIds.length} Shield Belts & ${analysis.breacherTargetPlan.targetedPowerConduitIds.length} power nodes exposed`
      : null;

  const res = (state?.resources ?? {}) as unknown as Record<string, unknown>;
  const steelStock = Math.floor(wave41SafeNum(res.steel, 0));
  const chemfuelStock = Math.floor(wave41SafeNum(res.chemfuel, 0));
  const componentStock = Math.floor(wave41SafeNum(res.component, 0));
  const mealStock = Math.floor(wave41SafeNum(res.meal, 0));
  const medicineStock = Math.floor(wave41SafeNum(res.medicine, 0));

  const shellKinds: readonly SiegeShellKind[] = ['he', 'incendiary', 'emp'];
  const shellOptions: Wave41CounterBatteryOptionView[] = shellKinds.map((kind) => {
    const spec = WAVE41_COUNTER_BATTERY_SHELL_SPECS[kind];
    let disabledReason: string | null = null;
    if (!hasActiveSiege || !raid || raid.archetype !== 'mortar_siege' || !mortarCampVm) {
      disabledReason = 'No active Mortar Siege camp';
    } else if (!mortarCampVm.canTargetCamp) {
      disabledReason = `Siege camp already ${mortarCampVm.statusLabel.toLowerCase()}`;
    } else if (steelStock < spec.steelCost) {
      disabledReason = `Need ${spec.steelCost} Steel (${steelStock} stocked)`;
    } else if (spec.chemfuelCost > 0 && chemfuelStock < spec.chemfuelCost) {
      disabledReason = `Need ${spec.chemfuelCost} Chemfuel (${chemfuelStock} stocked)`;
    } else if (spec.componentCost > 0 && componentStock < spec.componentCost) {
      disabledReason = `Need ${spec.componentCost} Component (${componentStock} stocked)`;
    }

    return {
      ...spec,
      canFire: disabledReason === null,
      disabledReason,
    };
  });

  const combatants = getWave41HealthyCombatants(state);
  const strikeSquad = combatants.slice(0, 4);
  const estimatedAssaultDamage =
    strikeSquad.length >= WAVE41_SORTIE_ASSAULT_COST.minColonists
      ? Math.max(
          90,
          strikeSquad.reduce((acc, c) => acc + c.combatRating * 14, 0)
        )
      : 0;

  let sortieDisabledReason: string | null = null;
  if (!hasActiveSiege || !raid || raid.archetype !== 'mortar_siege' || !mortarCampVm) {
    sortieDisabledReason = 'No active Mortar Siege camp to assault';
  } else if (mortarCampVm.status === 'defeated') {
    sortieDisabledReason = 'Siege camp already defeated';
  } else if (combatants.length < WAVE41_SORTIE_ASSAULT_COST.minColonists) {
    sortieDisabledReason = `Need ${WAVE41_SORTIE_ASSAULT_COST.minColonists} healthy colonists (${combatants.length} ready)`;
  } else if (mealStock < WAVE41_SORTIE_ASSAULT_COST.mealCost) {
    sortieDisabledReason = `Need ${WAVE41_SORTIE_ASSAULT_COST.mealCost} Meals (${mealStock} stocked)`;
  } else if (medicineStock < WAVE41_SORTIE_ASSAULT_COST.medicineCost) {
    sortieDisabledReason = `Need ${WAVE41_SORTIE_ASSAULT_COST.medicineCost} Medicine (${medicineStock} stocked)`;
  }

  return {
    day: effectiveDay,
    colonyWealth,
    threatLevel,
    threatLevelLabel: WAVE41_THREAT_LEVEL_LABELS[threatLevel],
    hasActiveSiege,
    activeRaid: activeRaidVm,
    archetypeIntel,
    vulnerability: {
      score: analysis.overallVulnerabilityScore,
      rating: computeWave41VulnerabilityRating(analysis.overallVulnerabilityScore),
      totalWallsEvaluated: analysis.totalWallsEvaluated,
      turretCoveredWallCount: analysis.turretCoveredWallCount,
      unprotectedWallCount: analysis.unprotectedWallCount,
      blindSpotPct,
      activeTurretCount,
      colonyMortarCount,
      weakestFlank: analysis.weakestFlank,
      weakestFlankLabel: WAVE41_FLANK_LABELS[analysis.weakestFlank],
      recommendedArchetype: analysis.recommendedArchetype,
      recommendedArchetypeLabel: WAVE41_ARCHETYPE_LABELS[analysis.recommendedArchetype],
      bestSapperTargetSummary,
      empClusterSummary,
      recommendations: analysis.defenseRecommendations.slice(0, 3).map(wave41SanitizePlainEnglish),
    },
    counterBattery: {
      colonyMortarCount,
      shellOptions,
    },
    sortieAssault: {
      availableColonists: combatants.length,
      minColonists: WAVE41_SORTIE_ASSAULT_COST.minColonists,
      estimatedAssaultDamage,
      mealCost: WAVE41_SORTIE_ASSAULT_COST.mealCost,
      medicineCost: WAVE41_SORTIE_ASSAULT_COST.medicineCost,
      costLabel: WAVE41_SORTIE_ASSAULT_COST.costLabel,
      canOrder: sortieDisabledReason === null,
      disabledReason: sortieDisabledReason,
    },
    totals: {
      totalRaidsLaunched: Math.max(0, Math.round(siege.totalRaidsLaunched)),
      totalShellsFiredByEnemy: Math.max(0, Math.round(siege.totalShellsFiredByEnemy)),
      totalCounterBatteryWins: Math.max(0, Math.round(siege.totalCounterBatteryWins)),
      totalWallsBreached: Math.max(0, Math.round(siege.totalWallsBreached)),
      totalShieldsOverloaded: Math.max(0, Math.round(siege.totalShieldsOverloaded)),
    },
    recentChronicle: siege.chronicle
      .slice(-4)
      .reverse()
      .map((entry) => ({
        day: Math.max(1, Math.floor(entry.day)),
        archetypeLabel: WAVE41_ARCHETYPE_LABELS[entry.archetype] ?? 'Strategic Raid',
        text: wave41SanitizePlainEnglish(entry.text),
      })),
  };
}

/**
 * 1-tap paid Fire Counter-Battery action (HE / Incendiary / EMP shell debit).
 * Strictly deducts colony ordnance materials with zero freebies and zero mutation on failure.
 */
export function fireWave41CounterBatteryAction(
  state: GameState,
  shellKind: SiegeShellKind
): Wave41CounterBatteryActionResult {
  const vm = buildWave41SiegeCommandViewModel(state);
  const opt = vm.counterBattery.shellOptions.find((o) => o.kind === shellKind);
  if (!opt) {
    return { ok: false, summary: 'Unknown counter-battery shell type.' };
  }
  if (!opt.canFire) {
    return {
      ok: false,
      summary: opt.disabledReason ?? `Cannot fire ${opt.label}.`,
    };
  }

  const current = readExistingWave41StrategicSiege(state);
  if (!current) {
    return { ok: false, summary: 'No active Mortar Siege camp.' };
  }

  const nextSiege = cloneWave41StrategicSiegeState(current);
  const accuracyBonus = vm.counterBattery.colonyMortarCount > 0 ? 0.12 : 0;
  const res = resolveColonyCounterBattery(nextSiege, {
    shellKind,
    shellCount: 1,
    accuracyBonus,
    seedSalt: `w41-ui:${vm.day}:${shellKind}:${nextSiege.activeRaid?.siegeCamp?.counterBatteryHits ?? 0}`,
  });

  if (!res.ok) {
    return {
      ok: false,
      summary: wave41SanitizePlainEnglish(res.reason ?? res.summary),
    };
  }

  // Strictly debit shell ordnance materials from colony resources
  const resources = state.resources as unknown as Record<string, number | undefined>;
  resources.steel = Math.max(0, wave41SafeNum(resources.steel, 0) - opt.steelCost);
  if (opt.chemfuelCost > 0) {
    resources.chemfuel = Math.max(0, wave41SafeNum(resources.chemfuel, 0) - opt.chemfuelCost);
  }
  if (opt.componentCost > 0) {
    resources.component = Math.max(0, wave41SafeNum(resources.component, 0) - opt.componentCost);
  }

  const host = state as StateWithLivingStrategicSiege;
  if (!host.livingExpansion || typeof host.livingExpansion !== 'object') {
    host.livingExpansion = {};
  }
  host.livingExpansion.strategicSiege = nextSiege;

  const cleanSummary = wave41SanitizePlainEnglish(res.summary);
  recordGrandAtlasChronicle(
    state,
    null,
    `Counter-Battery ${opt.label} Fired`,
    `${cleanSummary} (Cost: ${opt.costLabel})`,
    res.campNeutralized ? 'good' : 'info'
  );

  return {
    ok: true,
    summary: cleanSummary,
    shellKind,
    steelSpent: opt.steelCost,
    chemfuelSpent: opt.chemfuelCost,
    componentSpent: opt.componentCost,
    mortarsDestroyed: res.mortarsDestroyed,
    mortarsStunned: res.mortarsStunned,
    raidersEliminated: res.raidersEliminated,
    ammoCookoffTriggered: res.ammoCookoffTriggered,
    campNeutralized: res.campNeutralized,
  };
}

/**
 * 1-tap paid Order Sortie Assault action against an active enemy Mortar Siege camp.
 * Strictly deducts Meals & Medicine provisions with zero mutation on failure.
 */
export function orderWave41SortieAssaultAction(
  state: GameState
): Wave41SortieAssaultActionResult {
  const vm = buildWave41SiegeCommandViewModel(state);
  if (!vm.sortieAssault.canOrder) {
    return {
      ok: false,
      summary: vm.sortieAssault.disabledReason ?? 'Cannot order Sortie Assault.',
    };
  }

  const current = readExistingWave41StrategicSiege(state);
  if (!current) {
    return { ok: false, summary: 'No active Mortar Siege camp to assault.' };
  }

  const nextSiege = cloneWave41StrategicSiegeState(current);
  const res = assaultSiegeCamp(nextSiege, vm.sortieAssault.estimatedAssaultDamage);
  if (!res.ok) {
    return {
      ok: false,
      summary: wave41SanitizePlainEnglish(res.reason ?? res.summary),
    };
  }

  // Strictly debit sortie provisions
  state.resources.meal = Math.max(
    0,
    wave41SafeNum(state.resources.meal, 0) - vm.sortieAssault.mealCost
  );
  state.resources.medicine = Math.max(
    0,
    wave41SafeNum(state.resources.medicine, 0) - vm.sortieAssault.medicineCost
  );

  const host = state as StateWithLivingStrategicSiege;
  if (!host.livingExpansion || typeof host.livingExpansion !== 'object') {
    host.livingExpansion = {};
  }
  host.livingExpansion.strategicSiege = nextSiege;

  const cleanSummary = wave41SanitizePlainEnglish(res.summary);
  recordGrandAtlasChronicle(
    state,
    null,
    'Sortie Assault Ordered',
    `${cleanSummary} (Cost: ${vm.sortieAssault.costLabel})`,
    'good'
  );

  return {
    ok: true,
    summary: cleanSummary,
    mealsSpent: vm.sortieAssault.mealCost,
    medicineSpent: vm.sortieAssault.medicineCost,
    assaultDamage: vm.sortieAssault.estimatedAssaultDamage,
    raidersEliminated: res.raidersEliminated,
    mortarsDamaged: res.mortarsDamaged,
    shellingHalted: res.shellingHalted,
  };
}

// ============================================================================
// Wave 45 Track 4: Mobile Maritime Harbor, Viking Sea-Raid Parley & Norland
// Market Speculation UI — Pure Zero-Mutation View-Model & Action Helpers
// ============================================================================

export interface Wave45MaritimeCommodityQuoteView {
  id: MaritimeCommodityId;
  label: string;
  buyPrice: number;
  sellPrice: number;
  spreadSilver: number;
  marketCapMultiplier: number;
  marketCapPct: number;
  alertLevel: SpeculationAlertLevel;
  alertLabel: string;
  galleonStock: number;
  colonyStock: number;
  tradeQty: number;
  canBuy: boolean;
  buyDisabledReason: string | null;
  canSell: boolean;
  sellDisabledReason: string | null;
  embargoed: boolean;
}

export interface Wave45MerchantGalleonView {
  docked: boolean;
  name: string | null;
  captainName: string | null;
  factionId: FederationFactionId | null;
  factionLabel: string | null;
  stance: DiplomaticStance | null;
  stanceLabel: string | null;
  stayRemainingDays: number;
  stayCountdownLabel: string;
  nextArrivalDays: number;
  silverPurse: number;
  embargoed: boolean;
}

export interface Wave45VikingRaiderView {
  active: boolean;
  raidId: number | null;
  clanName: string | null;
  warlordName: string | null;
  longshipCount: number;
  baseRaiderForce: number;
  effectiveRaiderForce: number;
  colonyDefensePower: number;
  deadlineRemainingDays: number;
  deadlineLabel: string;
  tributeSilver: number;
  tributeCommodity: MaritimeCommodityId | null;
  tributeCommodityLabel: string | null;
  tributeCommodityQty: number;
  tributeRequirementLabel: string;
  canPayTribute: boolean;
  tributeShortfallReason: string | null;
  canRallyDefense: boolean;
  defenseDisabledReason: string | null;
  canRequestEscort: boolean;
  escortFee: number;
  escortBonus: number;
  escortDisabledReason: string | null;
  raidsRepelled: number;
  raidsParleyed: number;
  raidsLost: number;
}

export interface Wave45MarketSaturatedItemView {
  id: MaritimeCommodityId;
  label: string;
  multiplier: number;
  multiplierPct: number;
  alertLevel: SpeculationAlertLevel;
  alertLabel: string;
}

export interface Wave45MarketSpeculationView {
  hasAlert: boolean;
  highestLevel: SpeculationAlertLevel;
  badgeLabel: string;
  tone: 'good' | 'warn' | 'danger';
  lowestMultiplier: number;
  lowestMultiplierPct: number;
  saturatedItems: Wave45MarketSaturatedItemView[];
  summary: string;
}

export interface Wave45ClimateShockView {
  id: ClimateTradeShockId;
  label: string;
  summary: string;
  remainingDays: number;
  intensity: number;
  isActiveShock: boolean;
  raiderForceBonusPct: number;
  tone: 'calm' | 'boom' | 'hazard';
}

export interface Wave45MaritimeFactionView {
  id: FederationFactionId;
  label: string;
  standing: number;
  stance: DiplomaticStance;
  stanceLabel: string;
}

export interface Wave45MaritimePortViewModel {
  day: number;
  isLiveState: boolean;
  colonyInventory: ColonyMaritimeInventory;
  galleon: Wave45MerchantGalleonView;
  quotes: Wave45MaritimeCommodityQuoteView[];
  vikingRaid: Wave45VikingRaiderView;
  marketSpeculation: Wave45MarketSpeculationView;
  climateShock: Wave45ClimateShockView;
  factions: Wave45MaritimeFactionView[];
  chronicle: Array<{ day: number; category: string; text: string }>;
}

export interface Wave45MaritimeTradeActionResult {
  ok: boolean;
  reason?: string;
  side: 'buy' | 'sell';
  commodity: MaritimeCommodityId;
  quantity: number;
  totalSilver: number;
  averageUnitPrice: number;
  multiplierAfter: number;
  speculationAlertRaised: boolean;
  summary: string;
}

export interface Wave45VikingParleyActionResult {
  ok: boolean;
  reason?: string;
  choice: VikingParleyChoice;
  outcome: 'tribute_paid' | 'raiders_repelled' | 'coast_breached' | 'rejected';
  effectiveRaiderForce: number;
  effectiveDefensePower: number;
  defenderCasualties: number;
  silverDelta: number;
  summary: string;
}

type StateWithLivingMaritimePolitics = GameState & {
  livingExpansion?: {
    maritimePolitics?: MaritimeTradePoliticsState;
    [key: string]: unknown;
  };
};

const WAVE45_DEFAULT_TRADE_LOTS: Readonly<Record<MaritimeCommodityId, number>> = {
  timber: 10,
  steel: 5,
  books: 2,
  components: 2,
};

const WAVE45_ALERT_LABELS: Readonly<Record<SpeculationAlertLevel, string>> = {
  normal: 'Balanced',
  elevated: 'Elevated Supply',
  saturated: 'Saturated',
  crash_warning: 'Crash Warning',
};

const WAVE45_ALERT_RANK: Readonly<Record<SpeculationAlertLevel, number>> = {
  normal: 0,
  elevated: 1,
  saturated: 2,
  crash_warning: 3,
};

function wave45SafeNum(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function wave45SanitizePlainEnglish(text: string): string {
  return text
    .replace(/\bcalm_seas\b/g, 'Calm Seas')
    .replace(/\btrade_wind_boom\b/g, 'Trade Wind Boom')
    .replace(/\bsea_fog_blockade\b/g, 'Sea Fog Blockade')
    .replace(/\bharvest_glut\b/g, 'Harvest Glut')
    .replace(/\biron_shortage\b/g, 'Iron Shortage')
    .replace(/\bcrash_warning\b/g, 'Crash Warning')
    .replace(/\bpay_tribute\b/g, 'Pay Tribute Parley')
    .replace(/\bdefend_clash\b/g, 'Rally Coastal Defense')
    .replace(/\bfederation_escort\b/g, 'Federation Escort')
    .replace(/\bnorthern_federation\b/g, 'Northern Trade Federation')
    .replace(/\bhanseatic_league\b/g, 'Hanseatic Coastal League')
    .replace(/\bsunward_charter\b/g, 'Sunward Merchant Charter')
    .replace(/\bhanseatic_timber_cog\b/g, 'Hanseatic Timber Cog')
    .replace(/\bironclad_foundry_barge\b/g, 'Ironclad Foundry Barge')
    .replace(/\barchivist_caravel\b/g, 'Archivist Scholar Caravel')
    .replace(/\bfreeport_guild_galleon\b/g, 'Freeport Guild Galleon')
    .replace(/\bno_galleon_docked\b/g, 'no vessel docked')
    .replace(/\binsufficient_tribute\b/g, 'insufficient tribute')
    .replace(/\btribute_paid\b/g, 'Tribute Paid')
    .replace(/\braiders_repelled\b/g, 'Raiders Repelled')
    .replace(/\bcoast_breached\b/g, 'Coast Breached')
    .replace(/\b([a-z]+)_([a-z0-9_]+)\b/g, (_m, a: string, b: string) => {
      const words = `${a}_${b}`.split('_');
      return words.map((w) => (w ? w[0].toUpperCase() + w.slice(1) : '')).join(' ');
    });
}

function readExistingWave45MaritimePolitics(
  state: GameState
): MaritimeTradePoliticsState | null {
  const host = state as StateWithLivingMaritimePolitics & {
    wave45MaritimePolitics?: unknown;
  };
  const candidate: unknown =
    host.livingExpansion?.maritimePolitics ?? host.wave45MaritimePolitics;
  if (!candidate) return null;
  if (typeof candidate === 'string') {
    try {
      return deserializeMaritimeTradePoliticsState(candidate);
    } catch {
      return null;
    }
  }
  if (typeof candidate === 'object') {
    const obj = candidate as Record<string, unknown>;
    if (
      obj.market &&
      obj.factions &&
      obj.activeShock &&
      typeof (obj.activeShock as Record<string, unknown>).id === 'string'
    ) {
      return candidate as MaritimeTradePoliticsState;
    }
    if (obj.p !== undefined) {
      try {
        const rawStr = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
        return deserializeMaritimeTradePoliticsState(rawStr);
      } catch {
        return null;
      }
    }
  }
  return null;
}

function buildWave45FallbackMaritimePolitics(
  state: GameState
): MaritimeTradePoliticsState {
  const day = Math.max(1, Math.floor(wave45SafeNum(state?.day, 1)));
  const rawSeed =
    wave45SafeNum((state as unknown as { mapSeed?: number }).mapSeed, 0) ||
    wave45SafeNum((state as unknown as { seed?: number }).seed, 0) ||
    4504;
  const seed = Math.max(1, Math.trunc(rawSeed));
  return createMaritimeTradePoliticsState(seed, day);
}

function readWave45ColonyInventory(state: GameState): ColonyMaritimeInventory {
  const res = (state?.resources ?? {}) as unknown as Record<string, unknown>;
  const living = (state as StateWithLivingMaritimePolitics).livingExpansion;
  const compactBooks =
    living?.maritimePolitics &&
    typeof living.maritimePolitics === 'object' &&
    typeof (living.maritimePolitics as unknown as Record<string, unknown>).bk === 'number'
      ? Math.max(
          0,
          Math.floor(
            wave45SafeNum(
              (living.maritimePolitics as unknown as Record<string, unknown>).bk,
              0
            )
          )
        )
      : 0;
  const resourceBooks = Math.max(0, Math.floor(wave45SafeNum(res.books, 0)));
  return {
    silver: Math.max(0, Math.floor(wave45SafeNum(res.silver, 0))),
    timber: Math.max(0, Math.floor(wave45SafeNum(res.wood, 0))),
    steel: Math.max(0, Math.floor(wave45SafeNum(res.steel, 0))),
    books: Math.max(resourceBooks, compactBooks),
    components: Math.max(0, Math.floor(wave45SafeNum(res.component, 0))),
  };
}

function writeWave45ColonyInventory(
  state: GameState,
  inventory: ColonyMaritimeInventory
): void {
  const res = state.resources as unknown as Record<string, number>;
  res.silver = Math.max(0, Math.floor(wave45SafeNum(inventory.silver, 0)));
  res.wood = Math.max(0, Math.floor(wave45SafeNum(inventory.timber, 0)));
  res.steel = Math.max(0, Math.floor(wave45SafeNum(inventory.steel, 0)));
  res.component = Math.max(0, Math.floor(wave45SafeNum(inventory.components, 0)));
  res.books = Math.max(0, Math.floor(wave45SafeNum(inventory.books, 0)));
}

function computeWave45CoastalTurretBonus(state: GameState): number {
  let turretCount = 0;
  const tiles = state?.tiles;
  if (Array.isArray(tiles)) {
    for (let y = 0; y < tiles.length; y += 1) {
      const row = tiles[y];
      if (!Array.isArray(row)) continue;
      for (let x = 0; x < row.length; x += 1) {
        const st = row[x]?.structure;
        if (!st || st.brokenDown || st.switchOff) continue;
        if (st.type === 'turret' && wave45SafeNum(st.hp, 0) > 0) {
          turretCount += 1;
        }
      }
    }
  }
  return Math.min(80, turretCount * 14);
}

function cloneWave45MaritimePolitics(
  src: MaritimeTradePoliticsState
): MaritimeTradePoliticsState {
  return {
    ...src,
    activeGalleon: src.activeGalleon
      ? {
          ...src.activeGalleon,
          stock: { ...src.activeGalleon.stock },
        }
      : null,
    activeVikingRaid: src.activeVikingRaid ? { ...src.activeVikingRaid } : null,
    activeShock: { ...src.activeShock },
    market: {
      timber: { ...src.market.timber },
      steel: { ...src.market.steel },
      books: { ...src.market.books },
      components: { ...src.market.components },
    },
    factions: {
      northern_federation: { ...src.factions.northern_federation },
      hanseatic_league: { ...src.factions.hanseatic_league },
      sunward_charter: { ...src.factions.sunward_charter },
    },
    speculationAlerts: src.speculationAlerts.map((a) => ({ ...a })),
    chronicle: src.chronicle.map((c) => ({ ...c })),
  };
}

export function buildWave45MaritimePortViewModel(
  state: GameState
): Wave45MaritimePortViewModel {
  const existing = readExistingWave45MaritimePolitics(state);
  const maritime = existing ?? buildWave45FallbackMaritimePolitics(state);
  const day = Math.max(1, Math.floor(wave45SafeNum(state?.day, maritime.day)));
  const colonyInventory = readWave45ColonyInventory(state);

  const shockId: ClimateTradeShockId =
    maritime.activeShock?.id && CLIMATE_TRADE_SHOCK_CATALOG[maritime.activeShock.id]
      ? maritime.activeShock.id
      : 'calm_seas';
  const shockDef = CLIMATE_TRADE_SHOCK_CATALOG[shockId];
  const shockRemaining = Math.max(
    0,
    Math.floor(wave45SafeNum(maritime.activeShock?.remainingDays, 0))
  );
  const shockIntensity = Math.max(
    1,
    Math.min(3, Math.floor(wave45SafeNum(maritime.activeShock?.intensity, 1)))
  );
  const shockTone: Wave45ClimateShockView['tone'] =
    shockId === 'calm_seas'
      ? 'calm'
      : shockId === 'trade_wind_boom' || shockId === 'harvest_glut'
        ? 'boom'
        : 'hazard';

  const climateShock: Wave45ClimateShockView = {
    id: shockId,
    label: shockDef.label,
    summary: shockDef.summary,
    remainingDays: shockRemaining,
    intensity: shockIntensity,
    isActiveShock: shockId !== 'calm_seas',
    raiderForceBonusPct: shockDef.raiderForceBonusPct,
    tone: shockTone,
  };

  const activeGalleon = maritime.activeGalleon;
  const galleonFaction = activeGalleon
    ? maritime.factions[activeGalleon.factionId]
    : null;
  const stayRemainingDays = activeGalleon
    ? Math.max(0, Math.ceil(wave45SafeNum(activeGalleon.departureDay, day) - day))
    : 0;
  const nextArrivalDays = activeGalleon
    ? 0
    : Math.max(1, Math.ceil(wave45SafeNum(maritime.nextGalleonArrivalDay, day + 1) - day));
  const stayCountdownLabel = activeGalleon
    ? stayRemainingDays === 0
      ? 'Sails today'
      : stayRemainingDays === 1
        ? 'Departs in 1 day'
        : `Departs in ${stayRemainingDays} days`
    : nextArrivalDays === 1
      ? 'Next vessel in 1 day'
      : `Next vessel in ${nextArrivalDays} days`;

  const galleon: Wave45MerchantGalleonView = {
    docked: Boolean(activeGalleon),
    name: activeGalleon ? wave45SanitizePlainEnglish(activeGalleon.name) : null,
    captainName: activeGalleon
      ? wave45SanitizePlainEnglish(activeGalleon.captainName)
      : null,
    factionId: activeGalleon ? activeGalleon.factionId : null,
    factionLabel: activeGalleon
      ? FEDERATION_FACTION_LABELS[activeGalleon.factionId]
      : null,
    stance: galleonFaction ? galleonFaction.stance : null,
    stanceLabel: galleonFaction
      ? DIPLOMATIC_STANCE_LABELS[galleonFaction.stance]
      : null,
    stayRemainingDays,
    stayCountdownLabel,
    nextArrivalDays,
    silverPurse: activeGalleon
      ? Math.max(0, Math.floor(wave45SafeNum(activeGalleon.silverPurse, 0)))
      : 0,
    embargoed: galleonFaction?.stance === 'embargo',
  };

  const quotes: Wave45MaritimeCommodityQuoteView[] = MARITIME_COMMODITY_IDS.map((id) => {
    const q = getCommodityQuote(maritime, id, activeGalleon);
    const defaultLot = WAVE45_DEFAULT_TRADE_LOTS[id];
    const colonyStock = colonyInventory[id];
    const galleonStock = Math.max(0, Math.floor(wave45SafeNum(q.galleonStock, 0)));
    const tradeQty = defaultLot;

    let canBuy = true;
    let buyDisabledReason: string | null = null;
    const buyCost = q.buyPrice * tradeQty;
    if (!activeGalleon) {
      canBuy = false;
      buyDisabledReason = 'No vessel docked';
    } else if (q.embargoed) {
      canBuy = false;
      buyDisabledReason = 'Trade embargo active';
    } else if (galleonStock < tradeQty) {
      canBuy = false;
      buyDisabledReason = `Vessel holds ${galleonStock} units`;
    } else if (colonyInventory.silver < buyCost) {
      canBuy = false;
      buyDisabledReason = `Need ${buyCost} Silver`;
    }

    let canSell = true;
    let sellDisabledReason: string | null = null;
    const sellValue = q.sellPrice * tradeQty;
    if (!activeGalleon) {
      canSell = false;
      sellDisabledReason = 'No vessel docked';
    } else if (q.embargoed) {
      canSell = false;
      sellDisabledReason = 'Trade embargo active';
    } else if (colonyStock < tradeQty) {
      canSell = false;
      sellDisabledReason = `Need ${tradeQty} ${q.label}`;
    } else if (galleon.silverPurse < sellValue) {
      canSell = false;
      sellDisabledReason = 'Vessel purse too low';
    }

    const multPct = Math.round(q.marketCapMultiplier * 100);
    return {
      id,
      label: q.label,
      buyPrice: q.buyPrice,
      sellPrice: q.sellPrice,
      spreadSilver: Math.max(1, q.buyPrice - q.sellPrice),
      marketCapMultiplier: q.marketCapMultiplier,
      marketCapPct: multPct,
      alertLevel: q.alertLevel,
      alertLabel: WAVE45_ALERT_LABELS[q.alertLevel],
      galleonStock,
      colonyStock,
      tradeQty,
      canBuy,
      buyDisabledReason,
      canSell,
      sellDisabledReason,
      embargoed: q.embargoed,
    };
  });

  // Market saturation & speculation summary
  let highestLevel: SpeculationAlertLevel = 'normal';
  let lowestMultiplier = 1.0;
  const saturatedItems: Wave45MarketSaturatedItemView[] = [];
  for (const q of quotes) {
    if (q.marketCapMultiplier < lowestMultiplier) {
      lowestMultiplier = q.marketCapMultiplier;
    }
    if (WAVE45_ALERT_RANK[q.alertLevel] > WAVE45_ALERT_RANK[highestLevel]) {
      highestLevel = q.alertLevel;
    }
    if (q.alertLevel !== 'normal') {
      saturatedItems.push({
        id: q.id,
        label: q.label,
        multiplier: q.marketCapMultiplier,
        multiplierPct: q.marketCapPct,
        alertLevel: q.alertLevel,
        alertLabel: q.alertLabel,
      });
    }
  }
  const lowestMultiplierPct = Math.round(lowestMultiplier * 100);
  const marketSpeculation: Wave45MarketSpeculationView = {
    hasAlert: highestLevel !== 'normal',
    highestLevel,
    badgeLabel:
      highestLevel === 'crash_warning'
        ? 'Speculation Crash Warning'
        : highestLevel === 'saturated'
          ? 'Market Saturated'
          : highestLevel === 'elevated'
            ? 'Supply Elevated'
            : 'Market Balanced',
    tone:
      highestLevel === 'crash_warning'
        ? 'danger'
        : highestLevel === 'saturated' || highestLevel === 'elevated'
          ? 'warn'
          : 'good',
    lowestMultiplier,
    lowestMultiplierPct,
    saturatedItems,
    summary:
      saturatedItems.length > 0
        ? `Oversupply flagged on ${saturatedItems
            .map((item) => `${item.label} (${item.multiplierPct}%)`)
            .join(', ')}. Sellback rates recover daily as ports clear stock.`
        : 'All four Norland sea-lane commodities trade at balanced 100% market-cap parity.',
  };

  // Viking Longship Sea-Raider card
  const activeRaid = maritime.activeVikingRaid;
  const alivePawns = (state?.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead);
  const baseDefensePower = computeWave33DefenderPower(alivePawns);
  const coastalTurretBonus = computeWave45CoastalTurretBonus(state);
  const colonyDefensePower = Math.round(baseDefensePower + coastalTurretBonus);
  const fedFaction = maritime.factions.northern_federation;

  let vikingRaid: Wave45VikingRaiderView;
  if (activeRaid) {
    const baseRaiderForce = Math.max(1, Math.round(wave45SafeNum(activeRaid.raiderForce, 60)));
    // Zero enemy nerfs: climate shock can only keep or raise raider force.
    const effectiveRaiderForce = Math.max(
      baseRaiderForce,
      Math.ceil(baseRaiderForce * (1 + shockDef.raiderForceBonusPct / 100))
    );
    const deadlineRemainingDays = Math.max(
      0,
      Math.ceil(wave45SafeNum(activeRaid.deadlineDay, day) - day)
    );
    const deadlineLabel =
      deadlineRemainingDays === 0
        ? 'Assault imminent today'
        : deadlineRemainingDays === 1
          ? '1 day to answer'
          : `${deadlineRemainingDays} days to answer`;
    const tributeCommodityDef =
      MARITIME_COMMODITY_CATALOG[activeRaid.tributeCommodity] ??
      MARITIME_COMMODITY_CATALOG.timber;
    const tributeSilver = Math.max(0, Math.round(wave45SafeNum(activeRaid.tributeSilver, 0)));
    const tributeCommodityQty = Math.max(
      0,
      Math.round(wave45SafeNum(activeRaid.tributeCommodityQty, 0))
    );

    const silverShortfall = Math.max(0, tributeSilver - colonyInventory.silver);
    const commodityShortfall = Math.max(
      0,
      tributeCommodityQty - colonyInventory[activeRaid.tributeCommodity]
    );
    const canPayTribute = silverShortfall === 0 && commodityShortfall === 0;
    let tributeShortfallReason: string | null = null;
    if (silverShortfall > 0 && commodityShortfall > 0) {
      tributeShortfallReason = `Short ${silverShortfall} Silver & ${commodityShortfall} ${tributeCommodityDef.label}`;
    } else if (silverShortfall > 0) {
      tributeShortfallReason = `Short ${silverShortfall} Silver`;
    } else if (commodityShortfall > 0) {
      tributeShortfallReason = `Short ${commodityShortfall} ${tributeCommodityDef.label}`;
    }

    const escortFee = Math.max(90, Math.round(tributeSilver * 0.65));
    const escortStanceOk =
      fedFaction.stance === 'allied' || fedFaction.stance === 'cordial';
    const escortBonus =
      fedFaction.stance === 'allied' ? 50 : fedFaction.stance === 'cordial' ? 28 : 0;
    let canRequestEscort = true;
    let escortDisabledReason: string | null = null;
    if (!escortStanceOk) {
      canRequestEscort = false;
      escortDisabledReason = 'Requires Cordial Federation standing';
    } else if (colonyInventory.silver < escortFee) {
      canRequestEscort = false;
      escortDisabledReason = `Short ${escortFee - colonyInventory.silver} Silver`;
    }

    const canRallyDefense = alivePawns.length > 0 || coastalTurretBonus > 0;
    const defenseDisabledReason = canRallyDefense ? null : 'No able defenders ready';

    vikingRaid = {
      active: true,
      raidId: activeRaid.raidId,
      clanName: wave45SanitizePlainEnglish(activeRaid.clanName),
      warlordName: wave45SanitizePlainEnglish(activeRaid.warlordName),
      longshipCount: Math.max(1, Math.round(wave45SafeNum(activeRaid.longshipCount, 1))),
      baseRaiderForce,
      effectiveRaiderForce,
      colonyDefensePower,
      deadlineRemainingDays,
      deadlineLabel,
      tributeSilver,
      tributeCommodity: activeRaid.tributeCommodity,
      tributeCommodityLabel: tributeCommodityDef.label,
      tributeCommodityQty,
      tributeRequirementLabel: `${tributeSilver} Silver & ${tributeCommodityQty} ${tributeCommodityDef.label}`,
      canPayTribute,
      tributeShortfallReason,
      canRallyDefense,
      defenseDisabledReason,
      canRequestEscort,
      escortFee,
      escortBonus,
      escortDisabledReason,
      raidsRepelled: Math.max(0, Math.floor(wave45SafeNum(maritime.raidsRepelled, 0))),
      raidsParleyed: Math.max(0, Math.floor(wave45SafeNum(maritime.raidsParleyed, 0))),
      raidsLost: Math.max(0, Math.floor(wave45SafeNum(maritime.raidsLost, 0))),
    };
  } else {
    vikingRaid = {
      active: false,
      raidId: null,
      clanName: null,
      warlordName: null,
      longshipCount: 0,
      baseRaiderForce: 0,
      effectiveRaiderForce: 0,
      colonyDefensePower,
      deadlineRemainingDays: 0,
      deadlineLabel: 'Coastal waters clear',
      tributeSilver: 0,
      tributeCommodity: null,
      tributeCommodityLabel: null,
      tributeCommodityQty: 0,
      tributeRequirementLabel: 'No tribute demanded',
      canPayTribute: false,
      tributeShortfallReason: 'No active sea raid',
      canRallyDefense: false,
      defenseDisabledReason: 'No active sea raid',
      canRequestEscort: false,
      escortFee: 0,
      escortBonus: 0,
      escortDisabledReason: 'No active sea raid',
      raidsRepelled: Math.max(0, Math.floor(wave45SafeNum(maritime.raidsRepelled, 0))),
      raidsParleyed: Math.max(0, Math.floor(wave45SafeNum(maritime.raidsParleyed, 0))),
      raidsLost: Math.max(0, Math.floor(wave45SafeNum(maritime.raidsLost, 0))),
    };
  }

  const factions: Wave45MaritimeFactionView[] = FEDERATION_FACTION_IDS.map((fid) => {
    const f = maritime.factions[fid];
    return {
      id: fid,
      label: FEDERATION_FACTION_LABELS[fid],
      standing: Math.round(wave45SafeNum(f?.standing, 0)),
      stance: f?.stance ?? 'neutral',
      stanceLabel: DIPLOMATIC_STANCE_LABELS[f?.stance ?? 'neutral'],
    };
  });

  const chronicle = (maritime.chronicle ?? []).slice(-3).map((entry) => ({
    day: Math.max(1, Math.floor(wave45SafeNum(entry.day, day))),
    category: wave45SanitizePlainEnglish(entry.category),
    text: wave45SanitizePlainEnglish(entry.text),
  }));

  return {
    day,
    isLiveState: Boolean(existing),
    colonyInventory,
    galleon,
    quotes,
    vikingRaid,
    marketSpeculation,
    climateShock,
    factions,
    chronicle,
  };
}

export function executeWave45MaritimeTradeAction(
  state: GameState,
  side: 'buy' | 'sell',
  commodity: MaritimeCommodityId,
  quantity?: number
): Wave45MaritimeTradeActionResult {
  const existing = readExistingWave45MaritimePolitics(state);
  const working = existing
    ? cloneWave45MaritimePolitics(existing)
    : buildWave45FallbackMaritimePolitics(state);
  const inventory = readWave45ColonyInventory(state);
  const qty = Math.max(
    1,
    Math.trunc(quantity ?? WAVE45_DEFAULT_TRADE_LOTS[commodity] ?? 1)
  );
  const day = Math.max(1, Math.floor(wave45SafeNum(state?.day, working.day)));

  const res = executeMaritimeTrade(working, {
    side,
    commodity,
    quantity: qty,
    inventory,
    day,
  });

  const cleanSummary = wave45SanitizePlainEnglish(res.summary);
  if (!res.ok) {
    return {
      ok: false,
      reason: res.reason,
      side,
      commodity,
      quantity: 0,
      totalSilver: 0,
      averageUnitPrice: 0,
      multiplierAfter: res.multiplierAfter,
      speculationAlertRaised: false,
      summary: cleanSummary,
    };
  }

  writeWave45ColonyInventory(state, inventory);
  const host = state as StateWithLivingMaritimePolitics;
  if (!host.livingExpansion || typeof host.livingExpansion !== 'object') {
    host.livingExpansion = {};
  }
  host.livingExpansion.maritimePolitics = working;

  recordGrandAtlasChronicle(
    state,
    null,
    side === 'buy' ? 'Harbor Cargo Purchased' : 'Harbor Cargo Sold',
    cleanSummary,
    res.speculationAlertRaised ? 'warn' : 'good'
  );

  return {
    ok: true,
    side,
    commodity,
    quantity: res.quantity,
    totalSilver: res.totalSilver,
    averageUnitPrice: res.averageUnitPrice,
    multiplierAfter: res.multiplierAfter,
    speculationAlertRaised: res.speculationAlertRaised,
    summary: cleanSummary,
  };
}

export function resolveWave45VikingParleyAction(
  state: GameState,
  choice: VikingParleyChoice
): Wave45VikingParleyActionResult {
  const existing = readExistingWave45MaritimePolitics(state);
  const working = existing
    ? cloneWave45MaritimePolitics(existing)
    : buildWave45FallbackMaritimePolitics(state);
  const inventory = readWave45ColonyInventory(state);
  const day = Math.max(1, Math.floor(wave45SafeNum(state?.day, working.day)));
  const alivePawns = (state?.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead);
  const colonyDefensePower = computeWave33DefenderPower(alivePawns);
  const coastalTurretBonus = computeWave45CoastalTurretBonus(state);

  const res = resolveVikingParley(working, {
    choice,
    inventory,
    colonyDefensePower,
    coastalTurretBonus,
    day,
  });

  const cleanSummary = wave45SanitizePlainEnglish(res.summary);
  if (!res.ok) {
    return {
      ok: false,
      reason: res.reason,
      choice,
      outcome: 'rejected',
      effectiveRaiderForce: res.effectiveRaiderForce,
      effectiveDefensePower: res.effectiveDefensePower,
      defenderCasualties: 0,
      silverDelta: 0,
      summary: cleanSummary,
    };
  }

  writeWave45ColonyInventory(state, inventory);
  const host = state as StateWithLivingMaritimePolitics;
  if (!host.livingExpansion || typeof host.livingExpansion !== 'object') {
    host.livingExpansion = {};
  }
  host.livingExpansion.maritimePolitics = working;

  recordGrandAtlasChronicle(
    state,
    null,
    res.outcome === 'raiders_repelled'
      ? 'Viking Sea-Raiders Repelled'
      : res.outcome === 'tribute_paid'
        ? 'Viking Tribute Parley Settled'
        : 'Viking Longships Breached Coast',
    cleanSummary,
    res.outcome === 'raiders_repelled'
      ? 'good'
      : res.outcome === 'tribute_paid'
        ? 'info'
        : 'warn'
  );

  return {
    ok: true,
    choice,
    outcome: res.outcome,
    effectiveRaiderForce: res.effectiveRaiderForce,
    effectiveDefensePower: res.effectiveDefensePower,
    defenderCasualties: res.defenderCasualties,
    silverDelta: res.silverDelta,
    summary: cleanSummary,
  };
}

// ============================================================================
// Wave 50 Track 2: Mobile Frontier Daughter Colonies & Off-World Exoplanet Ascension
// Pure zero-mutation view-model + atomic paid zero-freebie UI action helpers
// with compact (< 1.4 KB) persistence into livingExpansion.offworld.
// ============================================================================

const WAVE50_OFFWORLD_MAX_COMPACT_BYTES = 1380;

interface CompactWave50OffworldWrapper {
  v: number;
  d: number;
  p: Record<string, unknown>;
}

type StateWithLivingOffworld = GameState & {
  livingExpansion?: {
    offworld?: unknown;
    alienAscension?: unknown;
    norlandCourt?: unknown;
    dynastyInnov?: unknown;
    maritimePolitics?: unknown;
    [key: string]: unknown;
  };
  wave50Offworld?: unknown;
  wave46AlienAscension?: unknown;
  wave45AlienAscension?: unknown;
  wave39NorlandCourt?: unknown;
  wave43DynastyInnov?: unknown;
};

export interface Wave50CostItemVm {
  key: OffworldResourceKey;
  label: string;
  required: number;
  available: number;
  shortfall: number;
}

export interface Wave50DaughterSpecOptionVm {
  specialization: DaughterColonySpecialization;
  name: string;
  shortLabel: string;
  summary: string;
  tributeIntervalDays: number;
  tributeScheduleLabel: string;
  costItems: Wave50CostItemVm[];
  costLabel: string;
  canFound: boolean;
  disabledReason: string | null;
}

export interface Wave50DaughterColonyCardVm {
  id: string;
  name: string;
  regionName: string;
  specialization: DaughterColonySpecialization;
  specializationLabel: string;
  shortLabel: string;
  tier: DaughterColonyTier;
  maxTier: number;
  status: DaughterColonyStatus;
  statusLabel: string;
  foundedDay: number;
  ageDays: number;
  population: number;
  garrisonStrength: number;
  integrity: number;
  daysUntilNextTribute: number;
  tributeCountdownLabel: string;
  tributeSummary: string;
  totalTributeShipments: number;
  raidsRepelled: number;
  founderNames: string[];
  raidAlert: {
    active: boolean;
    raiderFaction: string;
    threatStrength: number;
    startedDay: number;
    deadlineDay: number;
    daysRemaining: number;
    headline: string;
  };
  upgrade: {
    isMaxTier: boolean;
    nextTier: 2 | 3 | null;
    costItems: Wave50CostItemVm[];
    costLabel: string;
    canUpgrade: boolean;
    disabledReason: string | null;
  };
  reinforce: {
    isUrgentRaidRelief: boolean;
    actionLabel: string;
    costItems: Wave50CostItemVm[];
    costLabel: string;
    canReinforce: boolean;
    disabledReason: string | null;
  };
}

export interface Wave50ExoplanetCardVm {
  id: ExoplanetId;
  name: string;
  tagline: string;
  description: string;
  recommendedBiomeLabel: string;
  threatRating: 1 | 2 | 3 | 4 | 5;
  threatLabel: string;
  legacyPrestige: number;
  requiresAlienTech: boolean;
  alienTechGateMet: boolean;
  alienTechGateLabel: string | null;
  charted: boolean;
  isCurrentPlanet: boolean;
  launchCost: { chemfuel: number; meal: number };
  launchCostLabel: string;
  fuelReady: boolean;
  vesselReady: boolean;
  manifestReady: boolean;
  ready: boolean;
  vesselMode: LaunchVesselMode;
  vesselLabel: string;
  modifierChips: string[];
  blockers: string[];
  disabledReason: string | null;
  summary: string;
}

export interface Wave50CarryoverManifestVm {
  foundersCount: number;
  maxFounders: number;
  founderNames: string[];
  androidsCount: number;
  maxAndroids: number;
  androidNames: string[];
  booksCount: number;
  maxBooks: number;
  bookTitles: string[];
  blueprintsCount: number;
  maxBlueprints: number;
  blueprintNames: string[];
  totalEntities: number;
  manifestReady: boolean;
}

export interface Wave50VesselReadinessVm {
  vesselMode: LaunchVesselMode;
  vesselLabel: string;
  anyVesselReady: boolean;
  modularStarshipReady: boolean;
  xenoDriveGravshipReady: boolean;
  gravshipCount: number;
  gravPadOperational: number;
  decodedBlueprintCount: number;
  starship: {
    hasReactor: boolean;
    connectedBeams: number;
    requiredBeams: number;
    connectedEngines: number;
    requiredEngines: number;
    connectedAiCores: number;
    requiredAiCores: number;
    connectedCaskets: number;
    requiredCaskets: number;
    hullComplete: boolean;
    statusLabel: string;
  };
  fuelPool: {
    chemfuel: number;
    meal: number;
  };
}

export interface Wave50LegacyArchiveItemVm {
  worldNumber: number;
  colonyName: string;
  originPlanetName: string;
  destinationPlanetName: string;
  launchDay: number;
  eraLabel: string;
  vesselLabel: string;
  dynastyName: string;
  alliedPartnersLeft: number;
  legacyPrestigeAwarded: number;
}

export interface Wave50OffworldViewModel {
  isLiveState: boolean;
  day: number;
  minFoundDay: number;
  unlocked: boolean;
  daysUntilUnlock: number;
  lockedNotice: string | null;
  availableFounderCount: number;
  activeColonyCount: number;
  maxColonyCount: number;
  activeRaidCount: number;
  totalTributeShipments: number;
  canFoundAny: boolean;
  supplies: {
    wood: number;
    steel: number;
    stone: number;
    rawFood: number;
    meal: number;
    cloth: number;
    silver: number;
    component: number;
    chemfuel: number;
  };
  daughterColonies: Wave50DaughterColonyCardVm[];
  foundingOptions: Wave50DaughterSpecOptionVm[];
  vessel: Wave50VesselReadinessVm;
  carryoverManifest: Wave50CarryoverManifestVm;
  exoplanets: Wave50ExoplanetCardVm[];
  anyExoplanetReady: boolean;
  readyExoplanetCount: number;
  legacy: {
    worldNumber: number;
    currentPlanetName: string;
    worldsAscended: number;
    totalLegacyPrestige: number;
    alliedStarFederationPartners: number;
    chartedExoplanetsCount: number;
    accumulatedResearchPoints: number;
    accumulatedAlienSignalIntel: number;
    recentWorlds: Wave50LegacyArchiveItemVm[];
  };
  chronicleLines: string[];
}

export interface Wave50FoundDaughterColonyActionResult {
  ok: boolean;
  specialization: DaughterColonySpecialization;
  colony: DaughterColonyRecord | null;
  costPaid: SupplyCostManifest;
  missingSupplies: SupplyCostManifest;
  persistedBytes: number;
  summary: string;
  reason?: string;
}

export interface Wave50UpgradeDaughterColonyActionResult {
  ok: boolean;
  colonyId: string;
  colony: DaughterColonyRecord | null;
  previousTier: DaughterColonyTier | null;
  newTier: DaughterColonyTier | null;
  costPaid: SupplyCostManifest;
  missingSupplies: SupplyCostManifest;
  persistedBytes: number;
  summary: string;
  reason?: string;
}

export interface Wave50ReinforceDaughterColonyActionResult {
  ok: boolean;
  colonyId: string;
  colony: DaughterColonyRecord | null;
  repelledActiveRaid: boolean;
  costPaid: SupplyCostManifest;
  missingSupplies: SupplyCostManifest;
  newGarrisonStrength: number;
  newIntegrity: number;
  persistedBytes: number;
  summary: string;
  reason?: string;
}

export interface Wave50LaunchPlanetMigrationActionResult {
  ok: boolean;
  exoplanetId: ExoplanetId;
  readiness: OffworldLaunchReadiness;
  costPaid: { chemfuel: number; meal: number };
  legacyRecord: InterstellarLegacyRecord | null;
  seedManifest: NewWorldSeedManifest | null;
  worldNumberAfter: number;
  worldsAscendedAfter: number;
  totalLegacyPrestigeAfter: number;
  persistedBytes: number;
  summary: string;
  reason?: string;
}

const WAVE50_VESSEL_LABELS: Readonly<Record<LaunchVesselMode, string>> = {
  none: 'Vessel Pending',
  modular_starship: 'Modular Starship',
  xeno_drive_gravship: 'Xeno-Drive Gravship',
  dual_fleet: 'Starship & Gravship Fleet',
};

const WAVE50_ERA_LABELS: Readonly<Record<CivilizationEraLabel, string>> = {
  primitive: 'Primitive Era',
  industrial: 'Industrial Era',
  spacer: 'Spacer Era',
  alien: 'Alien Ascension Era',
};

const WAVE50_STATUS_LABELS: Readonly<Record<DaughterColonyStatus, string>> = {
  active: 'Operational',
  under_raid: 'Under Frontier Raid',
  damaged: 'Damaged (Needs Repair)',
};

const WAVE50_BIOME_LABELS: Readonly<Record<'temperate' | 'desert' | 'tundra', string>> = {
  temperate: 'Temperate Valley',
  desert: 'Volcanic Mesa',
  tundra: 'Frozen Frontier',
};

const WAVE50_THREAT_LABELS: Readonly<Record<1 | 2 | 3 | 4 | 5, string>> = {
  1: 'Low Threat',
  2: 'Moderate Threat',
  3: 'Elevated Threat',
  4: 'High Xeno Threat',
  5: 'Extreme Veteran Threat',
};

function wave50SafeNum(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function wave50SanitizePlainEnglish(text: string): string {
  return String(text ?? '')
    .replace(/\bmining_outpost\b/g, 'Deep-Vein Mining Outpost')
    .replace(/\bagrarian_breadbasket\b/g, 'River-Valley Breadbasket')
    .replace(/\bxeno_research_citadel\b/g, 'Xeno-Research Outpost')
    .replace(/\bverdant_gaia\b/g, 'Verdant Gaia-IV')
    .replace(/\bcrystalline_forge\b/g, 'Crystalline Forge-IX')
    .replace(/\barchon_relic_world\b/g, 'Archon Prime')
    .replace(/\bcrimson_frontier\b/g, 'Crimson Frontier')
    .replace(/\bmodular_starship\b/g, 'Modular Starship')
    .replace(/\bxeno_drive_gravship\b/g, 'Xeno-Drive Gravship')
    .replace(/\bdual_fleet\b/g, 'Starship & Gravship Fleet')
    .replace(/\bunder_raid\b/g, 'Under Frontier Raid')
    .replace(/\braw_food\b/g, 'Raw Food')
    .replace(/\bcolony_founded\b/g, 'Colony Founded')
    .replace(/\bcolony_upgraded\b/g, 'Colony Upgraded')
    .replace(/\btribute_delivered\b/g, 'Tribute Delivered')
    .replace(/\bfrontier_raid\b/g, 'Frontier Raid')
    .replace(/\bdefense_reinforced\b/g, 'Defense Reinforced')
    .replace(/\braid_breach\b/g, 'Raid Breach')
    .replace(/\bplanet_migration\b/g, 'Planet Migration')
    .replace(/\bphase_lance_rifle\b/g, 'Phase-Lance Rifle')
    .replace(/\bsingularity_arc_cannon\b/g, 'Singularity Arc Cannon')
    .replace(/\bplasma_edge_glaive\b/g, 'Plasma-Edge Glaive')
    .replace(/\badaptive_phase_exo_armor\b/g, 'Adaptive Phase Exo-Armor')
    .replace(/\bxeno_android_chassis\b/g, 'Xeno-Android Chassis')
    .replace(/\banti_grav_skimmer\b/g, 'Anti-Grav Skimmer')
    .replace(/\bphase_gate_teleporter\b/g, 'Phase-Gate Teleporter')
    .replace(/\bholographic_dream_dome\b/g, 'Holographic Dream Dome')
    .replace(/\bzero_g_arena\b/g, 'Zero-G Arena')
    .replace(/\bempathic_resonance_spire\b/g, 'Empathic Resonance Spire')
    .replace(/\bzero_point_generator\b/g, 'Zero-Point Generator')
    .replace(/\bbio_alloy_wall\b/g, 'Bio-Alloy Wall')
    .replace(/\bmolecular_synth_kitchen\b/g, 'Molecular Synth-Kitchen')
    .replace(/\b([a-z]+)_([a-z0-9_]+)\b/g, (_m, a: string, b: string) => {
      const words = `${a}_${b}`.split('_');
      return words.map((w) => (w ? w[0].toUpperCase() + w.slice(1) : '')).join(' ');
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function wave50DeriveSeed(state: GameState): number {
  const raw =
    wave50SafeNum((state as unknown as { mapSeed?: number }).mapSeed, 0) ||
    wave50SafeNum((state as unknown as { seed?: number }).seed, 0) ||
    5002;
  return Math.max(1, Math.trunc(raw) >>> 0);
}

function readExistingWave50OffworldState(
  state: GameState
): OffworldMigrationState | null {
  const host = state as StateWithLivingOffworld;
  const candidate: unknown = host.livingExpansion?.offworld ?? host.wave50Offworld;
  if (!candidate) return null;

  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      return deserializeOffworldMigration(trimmed);
    } catch {
      return null;
    }
  }

  if (typeof candidate === 'object' && !Array.isArray(candidate)) {
    const obj = candidate as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      try {
        const rawStr = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
        return deserializeOffworldMigration(rawStr);
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.dc) && Array.isArray(obj.st)) {
      try {
        return deserializeOffworldMigration(JSON.stringify(obj));
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.daughterColonies) && Array.isArray(obj.legacyArchive)) {
      try {
        return deserializeOffworldMigration(
          serializeOffworldMigration(obj as unknown as OffworldMigrationState)
        );
      } catch {
        return null;
      }
    }
  }

  return null;
}

function buildWave50FallbackOffworldState(state: GameState): OffworldMigrationState {
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, 1)));
  return createOffworldMigrationState(wave50DeriveSeed(state), day);
}

function persistWave50OffworldCompact(
  state: GameState,
  next: OffworldMigrationState
): number {
  const trimmed: OffworldMigrationState = {
    ...next,
    legacyArchive: next.legacyArchive.slice(-3).map((rec) => ({
      ...rec,
      colonyName: wave50SanitizePlainEnglish(rec.colonyName).slice(0, 20) || 'Frontier Colony',
      originPlanetName:
        wave50SanitizePlainEnglish(rec.originPlanetName).slice(0, 20) || DEFAULT_HOME_PLANET_NAME,
      foundingDynastyName:
        wave50SanitizePlainEnglish(rec.foundingDynastyName).slice(0, 20) || 'Vanguard House',
      departedFounderNames: rec.departedFounderNames
        .slice(0, 3)
        .map((n) => wave50SanitizePlainEnglish(n).slice(0, 14)),
      alliedPartnerNames: rec.alliedPartnerNames
        .slice(0, 3)
        .map((n) => wave50SanitizePlainEnglish(n).slice(0, 16)),
      alienBlueprintsCarried: rec.alienBlueprintsCarried.slice(0, 8),
    })),
    chronicle: next.chronicle.slice(-2).map((c) => ({
      ...c,
      text: wave50SanitizePlainEnglish(c.text).slice(0, 76),
    })),
  };

  const payloadObj = JSON.parse(serializeOffworldMigration(trimmed)) as Record<string, unknown>;
  const wrapped: CompactWave50OffworldWrapper = {
    v: OFFWORLD_MIGRATION_SAVE_VERSION,
    d: Math.max(1, Math.floor(next.day)),
    p: payloadObj,
  };

  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(wrapped)).length;

  while (
    bytes >= WAVE50_OFFWORLD_MAX_COMPACT_BYTES &&
    Array.isArray(payloadObj.ch) &&
    payloadObj.ch.length > 0
  ) {
    payloadObj.ch.shift();
    bytes = encoder.encode(JSON.stringify(wrapped)).length;
  }

  while (
    bytes >= WAVE50_OFFWORLD_MAX_COMPACT_BYTES &&
    Array.isArray(payloadObj.la) &&
    payloadObj.la.length > 1
  ) {
    payloadObj.la.shift();
    bytes = encoder.encode(JSON.stringify(wrapped)).length;
  }

  if (bytes >= WAVE50_OFFWORLD_MAX_COMPACT_BYTES && Array.isArray(payloadObj.la)) {
    for (const row of payloadObj.la) {
      if (Array.isArray(row)) {
        if (Array.isArray(row[8]) && row[8].length > 1) row[8] = row[8].slice(0, 1);
        if (Array.isArray(row[11]) && row[11].length > 4) row[11] = row[11].slice(0, 4);
        if (Array.isArray(row[13]) && row[13].length > 1) row[13] = row[13].slice(0, 1);
      }
    }
    bytes = encoder.encode(JSON.stringify(wrapped)).length;
  }

  const host = state as StateWithLivingOffworld;
  if (!host.livingExpansion || typeof host.livingExpansion !== 'object') {
    host.livingExpansion = {};
  }
  host.livingExpansion.offworld = wrapped;
  if ('wave50Offworld' in host) {
    host.wave50Offworld = undefined;
  }
  return bytes;
}

function readWave50AlienAscensionState(state: GameState): AlienTechAscensionState {
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, 1)));
  const seed = wave50DeriveSeed(state);
  const host = state as StateWithLivingOffworld;
  const raw: unknown =
    host.livingExpansion?.alienAscension ??
    host.wave46AlienAscension ??
    host.wave45AlienAscension;

  if (!raw) return createAlienTechAscensionState(seed, day);

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      return deserializeAlienTechAscension(raw);
    } catch {
      return createAlienTechAscensionState(seed, day);
    }
  }

  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      try {
        const str = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
        return deserializeAlienTechAscension(str);
      } catch {
        return createAlienTechAscensionState(seed, day);
      }
    }
    if (Array.isArray(obj.sv) && Array.isArray(obj.eq)) {
      try {
        return deserializeAlienTechAscension(JSON.stringify(obj));
      } catch {
        return createAlienTechAscensionState(seed, day);
      }
    }
    if (obj.salvage && typeof obj.salvage === 'object' && Array.isArray(obj.unlockedTechs)) {
      const full = obj as Partial<AlienTechAscensionState>;
      const clone = createAlienTechAscensionState(
        typeof full.seed === 'number' && Number.isFinite(full.seed) ? full.seed >>> 0 : seed,
        typeof full.day === 'number' && Number.isFinite(full.day)
          ? Math.max(1, Math.floor(full.day))
          : day
      );
      const seen = new Set<string>();
      for (const bp of full.unlockedTechs ?? []) {
        if (typeof bp === 'string' && bp in ALIEN_BLUEPRINT_CATALOG && !seen.has(bp)) {
          seen.add(bp);
          clone.unlockedTechs.push(bp as AlienBlueprintId);
        }
      }
      if (full.builtTransports && typeof full.builtTransports === 'object') {
        clone.builtTransports.anti_grav_skimmer = Math.max(
          0,
          Math.floor(wave50SafeNum(full.builtTransports.anti_grav_skimmer, 0))
        );
        clone.builtTransports.phase_gate_teleporter = Math.max(
          0,
          Math.floor(wave50SafeNum(full.builtTransports.phase_gate_teleporter, 0))
        );
        clone.builtTransports.xeno_drive_gravship = Math.max(
          0,
          Math.floor(wave50SafeNum(full.builtTransports.xeno_drive_gravship, 0))
        );
      }
      if (Array.isArray(full.androids)) {
        clone.androids = full.androids.slice(0, MAX_CARRYOVER_ANDROIDS).map((a) => ({
          ...a,
          colonistId: String(a.colonistId ?? 'android'),
          colonistName: wave50SanitizePlainEnglish(String(a.colonistName ?? 'Xeno-Android')),
        }));
      }
      return clone;
    }
  }

  return createAlienTechAscensionState(seed, day);
}

function readWave50SupplyPool(state: GameState): Required<ColonySupplyPool> {
  const res = (state?.resources ?? {}) as unknown as Record<string, unknown>;
  return createColonySupplyPool({
    wood: wave50SafeNum(res.wood, 0),
    steel: wave50SafeNum(res.steel, 0),
    stone: wave50SafeNum(res.stone, 0),
    raw_food: wave50SafeNum(res.raw_food, 0),
    meal: wave50SafeNum(res.meal, 0),
    cloth: wave50SafeNum(res.cloth, 0),
    silver: wave50SafeNum(res.silver, 0),
    component: wave50SafeNum(res.component, 0),
    chemfuel: wave50SafeNum(res.chemfuel, 0),
  });
}

function writeWave50SupplyPoolDeductions(
  state: GameState,
  pool: Readonly<Required<ColonySupplyPool>>,
  paid: Readonly<SupplyCostManifest>
): void {
  const res = state.resources as unknown as Record<string, number>;
  for (const key of OFFWORLD_RESOURCE_KEYS) {
    if ((paid[key] ?? 0) > 0) {
      res[key] = Math.max(0, Math.floor(pool[key]));
    }
  }
}

function readWave50ChildIds(state: GameState): Set<string> {
  const childIds = new Set<string>();
  const host = state as StateWithLivingOffworld;
  const dyn = host.livingExpansion?.dynastyInnov ?? host.wave43DynastyInnov;
  if (dyn && typeof dyn === 'object' && !Array.isArray(dyn)) {
    const obj = dyn as Record<string, unknown>;
    const list = Array.isArray(obj.c) ? obj.c : Array.isArray(obj.children) ? obj.children : [];
    for (const item of list) {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const id = typeof rec.i === 'string' ? rec.i : typeof rec.id === 'string' ? rec.id : '';
        const age = wave50SafeNum(rec.a ?? rec.ageYears, 18);
        if (id && age < 16) childIds.add(id);
      }
    }
  }
  return childIds;
}

function wave50PrimaryPawnRole(p: Pawn): string {
  if (p.roles && typeof p.roles === 'object') {
    for (const [roleKey, active] of Object.entries(p.roles)) {
      if (active) {
        return wave50SanitizePlainEnglish(roleKey);
      }
    }
  }
  return 'Pioneer';
}

function readWave50AvailableDaughterFounders(
  state: GameState,
  offworld: Readonly<OffworldMigrationState>
): DaughterFounderInput[] {
  const assignedIds = new Set<string>();
  for (const col of offworld.daughterColonies) {
    for (const f of col.founders) {
      assignedIds.add(f.id);
    }
  }
  const childIds = readWave50ChildIds(state);

  const candidates = (state?.pawns ?? [])
    .filter((p) => {
      if (!p || p.faction !== 'colony' || p.dead || p.downed || p.isYouth) return false;
      if (assignedIds.has(p.id) || childIds.has(p.id)) return false;
      if (typeof p.age === 'number' && Number.isFinite(p.age) && p.age < 16) return false;
      return true;
    })
    .slice()
    .sort((a, b) => {
      const aMayor = a.id === state.mayorId || a.isMayor ? 1 : 0;
      const bMayor = b.id === state.mayorId || b.isMayor ? 1 : 0;
      if (aMayor !== bMayor) return aMayor - bMayor;
      return a.id.localeCompare(b.id);
    });

  return candidates.map((p) => ({
    id: p.id,
    name: wave50SanitizePlainEnglish(p.name || 'Pioneer'),
    isAdult: true,
    role: wave50PrimaryPawnRole(p),
  }));
}

function readWave50KnowledgeBooks(state: GameState): OffworldKnowledgeBookEntry[] {
  const host = state as StateWithLivingOffworld;
  const courtRaw = host.livingExpansion?.norlandCourt ?? host.wave39NorlandCourt;
  const entries: OffworldKnowledgeBookEntry[] = [];
  const seen = new Set<string>();

  if (courtRaw && typeof courtRaw === 'object' && !Array.isArray(courtRaw)) {
    const obj = courtRaw as Record<string, unknown>;
    const rawBooks = Array.isArray(obj.books)
      ? obj.books
      : Array.isArray(obj.b)
        ? obj.b
        : [];
    for (let i = 0; i < rawBooks.length && entries.length < MAX_CARRYOVER_BOOKS; i += 1) {
      const item = rawBooks[i];
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const copies = Math.floor(wave50SafeNum(rec.copies ?? rec.c, 1));
      if (copies <= 0) continue;
      const id = String(rec.id ?? rec.i ?? `book-${i + 1}`);
      if (seen.has(id)) continue;
      seen.add(id);
      const rawTitle = String(rec.title ?? rec.t ?? `Frontier Codex ${entries.length + 1}`);
      const doctrineId = String(rec.doctrineId ?? rec.d ?? 'frontier');
      entries.push({
        id,
        title: wave50SanitizePlainEnglish(rawTitle) || `Frontier Codex ${entries.length + 1}`,
        doctrineId,
      });
    }
  }

  if (entries.length === 0) {
    const res = (state?.resources ?? {}) as unknown as Record<string, unknown>;
    const maritime = host.livingExpansion?.maritimePolitics as Record<string, unknown> | undefined;
    const stockBooks = Math.max(
      Math.floor(wave50SafeNum(res.books, 0)),
      Math.floor(wave50SafeNum(maritime?.bk, 0))
    );
    const count = Math.min(MAX_CARRYOVER_BOOKS, Math.max(0, stockBooks));
    const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
    for (let i = 0; i < count; i += 1) {
      entries.push({
        id: `codex-${i + 1}`,
        title: `Frontier Codex ${romans[i] ?? i + 1}`,
        doctrineId: 'frontier',
      });
    }
  }

  return entries;
}

function readWave50LaunchContext(
  state: GameState,
  alienState: Readonly<AlienTechAscensionState>
): {
  starship: ModularStarshipStatus;
  alienTech: AlienTechLaunchContext;
  manifest: OffworldLaunchManifest;
  eraReached: CivilizationEraLabel;
  dynastyName: string;
  gravPadOperational: number;
} {
  const hasMapTiles = Array.isArray(state?.tiles) && state.tiles.length > 0;
  const checklist = hasMapTiles
    ? getModularShipChecklist(state)
    : {
        hasReactor: false,
        connectedReactors: 0,
        connectedBeams: 0,
        requiredBeams: 2,
        connectedEngines: 0,
        requiredEngines: 2,
        connectedAiCores: 0,
        requiredAiCores: 1,
        connectedCaskets: 0,
        requiredCaskets: 1,
        totalBuiltModules: 0,
        connectedModules: 0,
        detachedModules: 0,
        hullComplete: false,
        missingReasons: ['Build a Ship Reactor core (0/1)'],
        reactorTile: null,
      };
  const alienGrid = hasMapTiles ? getAlienPhysicalGridSummary(state) : null;

  const starship: ModularStarshipStatus = {
    hasReactor: checklist.hasReactor,
    connectedBeams: checklist.connectedBeams,
    requiredBeams: checklist.requiredBeams,
    connectedEngines: checklist.connectedEngines,
    requiredEngines: checklist.requiredEngines,
    connectedAiCores: checklist.connectedAiCores,
    requiredAiCores: checklist.requiredAiCores,
    connectedCaskets: checklist.connectedCaskets,
    requiredCaskets: checklist.requiredCaskets,
    hullComplete: checklist.hullComplete,
  };

  const decodedAlienBlueprints = alienState.unlockedTechs.slice(0, MAX_CARRYOVER_BLUEPRINTS);
  const xenoDriveGravshipBuilt = Math.max(
    0,
    Math.floor(wave50SafeNum(alienState.builtTransports.xeno_drive_gravship, 0))
  );

  const androids: OffworldAndroidManifestEntry[] = alienState.androids
    .slice(0, MAX_CARRYOVER_ANDROIDS)
    .map((a) => ({
      id: a.colonistId,
      name: wave50SanitizePlainEnglish(a.colonistName || 'Xeno-Android'),
      chassisTier: 'Xeno-Android',
    }));
  const androidIdSet = new Set(androids.map((a) => a.id));
  const childIds = readWave50ChildIds(state);

  const livingFounders = (state?.pawns ?? [])
    .filter((p) => {
      if (!p || p.faction !== 'colony' || p.dead || p.isYouth) return false;
      if (androidIdSet.has(p.id) || childIds.has(p.id)) return false;
      if (typeof p.age === 'number' && Number.isFinite(p.age) && p.age < 16) return false;
      return true;
    })
    .slice()
    .sort((a, b) => {
      const aMayor = a.id === state.mayorId || a.isMayor ? 1 : 0;
      const bMayor = b.id === state.mayorId || b.isMayor ? 1 : 0;
      if (aMayor !== bMayor) return bMayor - aMayor;
      return a.id.localeCompare(b.id);
    })
    .slice(0, MAX_CARRYOVER_FOUNDERS);

  const founders: OffworldFounderManifestEntry[] = livingFounders.map((p) => ({
    id: p.id,
    name: wave50SanitizePlainEnglish(p.name || 'Frontier Founder'),
    dynastyRole: p.id === state.mayorId || p.isMayor ? 'Colony Mayor' : 'Dynasty Founder',
    generation: 1,
    specialty: wave50PrimaryPawnRole(p),
  }));

  const knowledgeBooks = readWave50KnowledgeBooks(state);

  const alienTech: AlienTechLaunchContext = {
    xenoDriveGravshipBuilt,
    decodedAlienBlueprints,
    ascendedAndroidCount: alienState.androids.length,
  };

  const manifest: OffworldLaunchManifest = {
    founders,
    androids,
    knowledgeBooks,
    decodedAlienBlueprints,
  };

  const unlockedTech = state?.research?.unlocked ?? {};
  const eraReached: CivilizationEraLabel =
    decodedAlienBlueprints.length > 0 || androids.length > 0 || xenoDriveGravshipBuilt > 0
      ? 'alien'
      : unlockedTech.starship || unlockedTech.precision_turrets
        ? 'spacer'
        : unlockedTech.electricity || unlockedTech.armory || unlockedTech.metallurgy
          ? 'industrial'
          : 'primitive';

  const leadFounderName = founders[0]?.name ?? androids[0]?.name ?? '';
  const leadToken = leadFounderName.split(' ').pop() || '';
  const dynastyName = wave50SanitizePlainEnglish(
    leadToken ? `House ${leadToken}` : `${state.colonyName || 'Frontier'} Vanguard`
  );

  return {
    starship,
    alienTech,
    manifest,
    eraReached,
    dynastyName,
    gravPadOperational: alienGrid?.gravPad.operational ?? 0,
  };
}

function buildWave50CostBreakdown(
  cost: Readonly<SupplyCostManifest>,
  supplies: Readonly<Required<ColonySupplyPool>>
): {
  items: Wave50CostItemVm[];
  costLabel: string;
  missingLabel: string | null;
} {
  const items: Wave50CostItemVm[] = [];
  const costParts: string[] = [];
  const missingParts: string[] = [];

  for (const key of OFFWORLD_RESOURCE_KEYS) {
    const req = Math.max(0, Math.floor(cost[key] ?? 0));
    if (req <= 0) continue;
    const avail = Math.max(0, Math.floor(supplies[key] ?? 0));
    const shortfall = Math.max(0, req - avail);
    const label = OFFWORLD_RESOURCE_LABELS[key];
    items.push({ key, label, required: req, available: avail, shortfall });
    costParts.push(`${req} ${label}`);
    if (shortfall > 0) {
      missingParts.push(`${shortfall} ${label}`);
    }
  }

  return {
    items,
    costLabel: costParts.length > 0 ? costParts.join(', ') : 'No supplies required',
    missingLabel: missingParts.length > 0 ? `Need ${missingParts.join(', ')}` : null,
  };
}

function formatWave50TributeYield(
  specialization: DaughterColonySpecialization,
  tier: DaughterColonyTier
): string {
  const spec = DAUGHTER_COLONY_CATALOG[specialization];
  const yieldDef = spec.tributeByTier[tier];
  const parts: string[] = [];
  for (const key of OFFWORLD_RESOURCE_KEYS) {
    const qty = Math.max(0, Math.floor(yieldDef.resources[key] ?? 0));
    if (qty > 0) {
      parts.push(`${qty} ${OFFWORLD_RESOURCE_LABELS[key]}`);
    }
  }
  if (yieldDef.researchPoints > 0) {
    parts.push(`${yieldDef.researchPoints} Research Points`);
  }
  if (yieldDef.alienSignalIntel > 0) {
    parts.push(`${yieldDef.alienSignalIntel} Alien Signal Intel`);
  }
  return parts.join(', ');
}

function buildWave50ExoplanetModifierChips(exoId: ExoplanetId): string[] {
  const mod = EXOPLANET_CATALOG[exoId].worldModifiers;
  const chips: string[] = [];
  if (mod.richSoilMultiplier !== 1.0) {
    chips.push(`Rich Soil ${mod.richSoilMultiplier.toFixed(2)}x`);
  }
  if (mod.mineralMultiplier !== 1.0) {
    chips.push(`Minerals ${mod.mineralMultiplier.toFixed(2)}x`);
  }
  if (mod.geothermalBonus > 0) {
    chips.push(`+${mod.geothermalBonus} Geothermal`);
  }
  if (mod.alienRuinDensity >= 1.0) {
    chips.push(`Alien Ruins ${mod.alienRuinDensity.toFixed(1)}x`);
  }
  if (mod.wildlifeDensity >= 1.3) {
    chips.push(`Wild Beasts ${mod.wildlifeDensity.toFixed(2)}x`);
  }
  if (mod.threatScale >= 1.3) {
    chips.push(`Threat Scale ${mod.threatScale.toFixed(2)}x`);
  }
  return chips.slice(0, 3);
}

export function buildWave50OffworldViewModel(
  state: GameState
): Wave50OffworldViewModel {
  const existing = readExistingWave50OffworldState(state);
  const isLiveState = existing !== null;
  const offworld = existing ?? buildWave50FallbackOffworldState(state);
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, offworld.day)));
  const unlocked = day >= MIN_DAUGHTER_COLONY_FOUND_DAY;
  const daysUntilUnlock = unlocked ? 0 : Math.max(1, MIN_DAUGHTER_COLONY_FOUND_DAY - day);
  const lockedNotice = unlocked
    ? null
    : `Frontier Daughter Colonies unlock on Day ${MIN_DAUGHTER_COLONY_FOUND_DAY} (${daysUntilUnlock} day${daysUntilUnlock === 1 ? '' : 's'} remaining). Strengthen home reserves of Wood, Steel, Meals, and Silver before chartering your first outpost.`;

  const supplies = readWave50SupplyPool(state);
  const availableFounders = readWave50AvailableDaughterFounders(state, offworld);
  const alienState = readWave50AlienAscensionState(state);
  const launchCtx = readWave50LaunchContext(state, alienState);
  const summary = getOffworldMigrationSummary(offworld);

  const foundingOptions: Wave50DaughterSpecOptionVm[] = DAUGHTER_COLONY_SPECIALIZATIONS.map(
    (specId) => {
      const spec = DAUGHTER_COLONY_CATALOG[specId];
      const costBreakdown = buildWave50CostBreakdown(spec.foundingCost, supplies);
      const tier1Yield = formatWave50TributeYield(specId, 1);

      let disabledReason: string | null = null;
      if (!unlocked) {
        disabledReason = `Unlocks Day ${MIN_DAUGHTER_COLONY_FOUND_DAY} (${daysUntilUnlock}d left)`;
      } else if (offworld.daughterColonies.length >= MAX_ACTIVE_DAUGHTER_COLONIES) {
        disabledReason = `Max ${MAX_ACTIVE_DAUGHTER_COLONIES} active outposts reached`;
      } else if (availableFounders.length === 0) {
        disabledReason = 'Need 1 available adult founder';
      } else if (costBreakdown.missingLabel) {
        disabledReason = costBreakdown.missingLabel;
      }

      return {
        specialization: specId,
        name: spec.name,
        shortLabel: spec.shortLabel,
        summary: wave50SanitizePlainEnglish(spec.summary),
        tributeIntervalDays: spec.tributeIntervalDays,
        tributeScheduleLabel: `Every ${spec.tributeIntervalDays}d: ${tier1Yield}`,
        costItems: costBreakdown.items,
        costLabel: costBreakdown.costLabel,
        canFound: disabledReason === null,
        disabledReason,
      };
    }
  );

  const daughterColonies: Wave50DaughterColonyCardVm[] = offworld.daughterColonies.map((col) => {
    const spec = DAUGHTER_COLONY_CATALOG[col.specialization];
    const raid = col.activeRaid;
    const raidActive = Boolean(raid);
    const daysRemaining = raid ? Math.max(0, raid.deadlineDay - day) : 0;

    const isMaxTier = col.tier >= MAX_DAUGHTER_COLONY_TIER;
    const nextTier: 2 | 3 | null = isMaxTier ? null : ((col.tier + 1) as 2 | 3);
    const upgradeCostManifest = nextTier ? spec.upgradeCosts[nextTier] : {};
    const upgradeBreakdown = buildWave50CostBreakdown(upgradeCostManifest, supplies);

    let upgradeDisabledReason: string | null = null;
    if (isMaxTier) {
      upgradeDisabledReason = `Max Tier ${MAX_DAUGHTER_COLONY_TIER} reached`;
    } else if (raidActive || col.status === 'under_raid') {
      upgradeDisabledReason = 'Repel frontier raid first';
    } else if (col.status === 'damaged' || col.integrity < 35) {
      upgradeDisabledReason = 'Repair outpost before upgrading';
    } else if (upgradeBreakdown.missingLabel) {
      upgradeDisabledReason = upgradeBreakdown.missingLabel;
    }

    const reinforceManifest = raid
      ? raid.reinforceCost
      : computeProactiveReinforceCost(col.tier);
    const reinforceBreakdown = buildWave50CostBreakdown(reinforceManifest, supplies);
    const reinforceDisabledReason = reinforceBreakdown.missingLabel;

    const tributeCountdownLabel = raidActive
      ? 'Paused (Under Raid)'
      : col.status === 'damaged' || col.integrity < 35
        ? 'Paused (Needs Repair)'
        : `${col.daysUntilNextTribute}d until shipment`;

    return {
      id: col.id,
      name: wave50SanitizePlainEnglish(col.name),
      regionName: wave50SanitizePlainEnglish(col.regionName),
      specialization: col.specialization,
      specializationLabel: spec.name,
      shortLabel: spec.shortLabel,
      tier: col.tier,
      maxTier: MAX_DAUGHTER_COLONY_TIER,
      status: col.status,
      statusLabel: WAVE50_STATUS_LABELS[col.status],
      foundedDay: col.foundedDay,
      ageDays: col.ageDays,
      population: col.population,
      garrisonStrength: col.garrisonStrength,
      integrity: col.integrity,
      daysUntilNextTribute: col.daysUntilNextTribute,
      tributeCountdownLabel,
      tributeSummary: formatWave50TributeYield(col.specialization, col.tier),
      totalTributeShipments: col.totalTributeShipments,
      raidsRepelled: col.raidsRepelled,
      founderNames: col.founders.map((f) => wave50SanitizePlainEnglish(f.name)),
      raidAlert: {
        active: raidActive,
        raiderFaction: raid ? wave50SanitizePlainEnglish(raid.raiderFaction) : '',
        threatStrength: raid?.threatStrength ?? 0,
        startedDay: raid?.startedDay ?? 0,
        deadlineDay: raid?.deadlineDay ?? 0,
        daysRemaining,
        headline: raid
          ? `${wave50SanitizePlainEnglish(raid.raiderFaction)} attacking (Threat ${raid.threatStrength} vs Garrison ${col.garrisonStrength}) • Relief due Day ${raid.deadlineDay}`
          : 'Perimeter calm',
      },
      upgrade: {
        isMaxTier,
        nextTier,
        costItems: upgradeBreakdown.items,
        costLabel: isMaxTier ? 'Maximum tier' : upgradeBreakdown.costLabel,
        canUpgrade: upgradeDisabledReason === null,
        disabledReason: upgradeDisabledReason,
      },
      reinforce: {
        isUrgentRaidRelief: raidActive,
        actionLabel: raidActive
          ? 'Dispatch Frontier Raid Relief'
          : col.status === 'damaged' || col.integrity < 35
            ? 'Repair & Reinforce Outpost'
            : 'Bolster Garrison',
        costItems: reinforceBreakdown.items,
        costLabel: reinforceBreakdown.costLabel,
        canReinforce: reinforceDisabledReason === null,
        disabledReason: reinforceDisabledReason,
      },
    };
  });

  const exoplanets: Wave50ExoplanetCardVm[] = EXOPLANET_IDS.map((exoId) => {
    const spec = EXOPLANET_CATALOG[exoId];
    const readiness = evaluateOffworldLaunchReadiness(offworld, {
      exoplanetId: exoId,
      starship: launchCtx.starship,
      alienTech: launchCtx.alienTech,
      supplies,
      manifest: launchCtx.manifest,
    });

    const cleanBlockers = readiness.blockers.map((b) => wave50SanitizePlainEnglish(b));
    let disabledReason: string | null = null;
    if (!readiness.ready) {
      if (readiness.vesselMode === 'none') {
        disabledReason = 'Build Modular Starship or Xeno-Drive Gravship';
      } else if (!readiness.alienTechGateMet) {
        disabledReason = 'Requires Xeno-Drive Gravship or decoded Alien Tech';
      } else if (!readiness.fuelReady) {
        const missingFuelParts: string[] = [];
        if ((readiness.missingSupplies.chemfuel ?? 0) > 0) {
          missingFuelParts.push(`${readiness.missingSupplies.chemfuel} Chemfuel`);
        }
        if ((readiness.missingSupplies.meal ?? 0) > 0) {
          missingFuelParts.push(`${readiness.missingSupplies.meal} Meals`);
        }
        disabledReason = `Need ${missingFuelParts.join(', ')}`;
      } else if (!readiness.manifestReady) {
        disabledReason = cleanBlockers[0] ?? 'Departure manifest incomplete';
      } else {
        disabledReason = cleanBlockers[0] ?? 'Launch requirements pending';
      }
    }

    const alienTechGateLabel = spec.requiresAlienTech
      ? readiness.alienTechGateMet
        ? 'Alien Tech Gate Verified'
        : 'Alien Tech Required (Gravship or Decoded Blueprint)'
      : null;

    return {
      id: exoId,
      name: spec.name,
      tagline: wave50SanitizePlainEnglish(spec.tagline),
      description: wave50SanitizePlainEnglish(spec.description),
      recommendedBiomeLabel: WAVE50_BIOME_LABELS[spec.recommendedBiome],
      threatRating: spec.threatRating,
      threatLabel: WAVE50_THREAT_LABELS[spec.threatRating],
      legacyPrestige: spec.legacyPrestige,
      requiresAlienTech: spec.requiresAlienTech,
      alienTechGateMet: readiness.alienTechGateMet,
      alienTechGateLabel,
      charted: offworld.chartedExoplanets.includes(exoId),
      isCurrentPlanet: offworld.currentExoplanetId === exoId,
      launchCost: { chemfuel: spec.launchCost.chemfuel, meal: spec.launchCost.meal },
      launchCostLabel: `${spec.launchCost.chemfuel} Chemfuel, ${spec.launchCost.meal} Meals`,
      fuelReady: readiness.fuelReady,
      vesselReady: readiness.vesselMode !== 'none',
      manifestReady: readiness.manifestReady,
      ready: readiness.ready,
      vesselMode: readiness.vesselMode,
      vesselLabel: WAVE50_VESSEL_LABELS[readiness.vesselMode],
      modifierChips: buildWave50ExoplanetModifierChips(exoId),
      blockers: cleanBlockers,
      disabledReason,
      summary: wave50SanitizePlainEnglish(readiness.summary),
    };
  });

  const referenceEval = evaluateOffworldLaunchReadiness(offworld, {
    exoplanetId: 'verdant_gaia',
    starship: launchCtx.starship,
    alienTech: launchCtx.alienTech,
    supplies,
    manifest: launchCtx.manifest,
  });

  const reqBeams = launchCtx.starship.requiredBeams ?? 2;
  const reqEngines = launchCtx.starship.requiredEngines ?? 2;
  const reqAiCores = launchCtx.starship.requiredAiCores ?? 1;
  const reqCaskets = launchCtx.starship.requiredCaskets ?? 1;

  const starshipStatusLabel = referenceEval.modularStarshipReady
    ? 'Hull Launch-Ready'
    : !launchCtx.starship.hasReactor
      ? 'No Ship Reactor Built'
      : `Reactor Linked (${launchCtx.starship.connectedBeams}/${reqBeams} Beams, ${launchCtx.starship.connectedEngines}/${reqEngines} Engines, ${launchCtx.starship.connectedAiCores}/${reqAiCores} AI, ${launchCtx.starship.connectedCaskets}/${reqCaskets} Caskets)`;

  const vessel: Wave50VesselReadinessVm = {
    vesselMode: referenceEval.vesselMode,
    vesselLabel: WAVE50_VESSEL_LABELS[referenceEval.vesselMode],
    anyVesselReady: referenceEval.vesselMode !== 'none',
    modularStarshipReady: referenceEval.modularStarshipReady,
    xenoDriveGravshipReady: referenceEval.xenoDriveGravshipReady,
    gravshipCount: launchCtx.alienTech.xenoDriveGravshipBuilt,
    gravPadOperational: launchCtx.gravPadOperational,
    decodedBlueprintCount: launchCtx.alienTech.decodedAlienBlueprints.length,
    starship: {
      hasReactor: launchCtx.starship.hasReactor,
      connectedBeams: launchCtx.starship.connectedBeams,
      requiredBeams: reqBeams,
      connectedEngines: launchCtx.starship.connectedEngines,
      requiredEngines: reqEngines,
      connectedAiCores: launchCtx.starship.connectedAiCores,
      requiredAiCores: reqAiCores,
      connectedCaskets: launchCtx.starship.connectedCaskets,
      requiredCaskets: reqCaskets,
      hullComplete: Boolean(launchCtx.starship.hullComplete),
      statusLabel: starshipStatusLabel,
    },
    fuelPool: {
      chemfuel: supplies.chemfuel,
      meal: supplies.meal,
    },
  };

  const carryoverManifest: Wave50CarryoverManifestVm = {
    foundersCount: launchCtx.manifest.founders.length,
    maxFounders: MAX_CARRYOVER_FOUNDERS,
    founderNames: launchCtx.manifest.founders.map((f) => wave50SanitizePlainEnglish(f.name)),
    androidsCount: launchCtx.manifest.androids.length,
    maxAndroids: MAX_CARRYOVER_ANDROIDS,
    androidNames: launchCtx.manifest.androids.map((a) => wave50SanitizePlainEnglish(a.name)),
    booksCount: launchCtx.manifest.knowledgeBooks.length,
    maxBooks: MAX_CARRYOVER_BOOKS,
    bookTitles: launchCtx.manifest.knowledgeBooks.map((b) => wave50SanitizePlainEnglish(b.title)),
    blueprintsCount: launchCtx.manifest.decodedAlienBlueprints.length,
    maxBlueprints: MAX_CARRYOVER_BLUEPRINTS,
    blueprintNames: launchCtx.manifest.decodedAlienBlueprints.map((bp) =>
      formatPlainAlienBlueprintName(bp)
    ),
    totalEntities: launchCtx.manifest.founders.length + launchCtx.manifest.androids.length,
    manifestReady: referenceEval.manifestReady,
  };

  const recentWorlds: Wave50LegacyArchiveItemVm[] = offworld.legacyArchive
    .slice(-4)
    .reverse()
    .map((rec) => ({
      worldNumber: rec.worldNumber,
      colonyName: wave50SanitizePlainEnglish(rec.colonyName),
      originPlanetName: wave50SanitizePlainEnglish(rec.originPlanetName),
      destinationPlanetName: wave50SanitizePlainEnglish(rec.destinationPlanetName),
      launchDay: rec.launchDay,
      eraLabel: WAVE50_ERA_LABELS[rec.eraReached],
      vesselLabel: WAVE50_VESSEL_LABELS[rec.vesselMode],
      dynastyName: wave50SanitizePlainEnglish(rec.foundingDynastyName),
      alliedPartnersLeft: rec.alliedDaughterColoniesLeftBehind,
      legacyPrestigeAwarded: rec.legacyPrestigeAwarded,
    }));

  const readyExoplanetCount = exoplanets.filter((e) => e.ready).length;

  return {
    isLiveState,
    day,
    minFoundDay: MIN_DAUGHTER_COLONY_FOUND_DAY,
    unlocked,
    daysUntilUnlock,
    lockedNotice,
    availableFounderCount: availableFounders.length,
    activeColonyCount: summary.activeDaughterColonies,
    maxColonyCount: summary.maxDaughterColonies,
    activeRaidCount: summary.activeFrontierRaids,
    totalTributeShipments: summary.totalTributeShipments,
    canFoundAny: foundingOptions.some((o) => o.canFound),
    supplies: {
      wood: supplies.wood,
      steel: supplies.steel,
      stone: supplies.stone,
      rawFood: supplies.raw_food,
      meal: supplies.meal,
      cloth: supplies.cloth,
      silver: supplies.silver,
      component: supplies.component,
      chemfuel: supplies.chemfuel,
    },
    daughterColonies,
    foundingOptions,
    vessel,
    carryoverManifest,
    exoplanets,
    anyExoplanetReady: readyExoplanetCount > 0,
    readyExoplanetCount,
    legacy: {
      worldNumber: summary.worldNumber,
      currentPlanetName: wave50SanitizePlainEnglish(summary.currentPlanetName),
      worldsAscended: summary.totalMigrationsCompleted,
      totalLegacyPrestige: summary.totalLegacyPrestige,
      alliedStarFederationPartners: summary.alliedStarFederationPartners,
      chartedExoplanetsCount: summary.chartedExoplanetsCount,
      accumulatedResearchPoints: summary.accumulatedResearchPoints,
      accumulatedAlienSignalIntel: summary.accumulatedAlienSignalIntel,
      recentWorlds,
    },
    chronicleLines: offworld.chronicle
      .slice(-3)
      .reverse()
      .map((entry) => wave50SanitizePlainEnglish(entry.text)),
  };
}

export function executeWave50FoundDaughterColony(
  state: GameState,
  specialization: DaughterColonySpecialization
): Wave50FoundDaughterColonyActionResult {
  const existing = readExistingWave50OffworldState(state);
  const working = existing ?? buildWave50FallbackOffworldState(state);
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, working.day)));
  const supplies = readWave50SupplyPool(state);
  const availableFounders = readWave50AvailableDaughterFounders(state, working);
  const chosenFounders = availableFounders.slice(0, 1);

  const res = foundDaughterColony(working, {
    day,
    specialization,
    founders: chosenFounders,
    supplies,
  });

  const cleanReason = wave50SanitizePlainEnglish(res.reason);
  if (!res.ok || !res.colony) {
    return {
      ok: false,
      specialization,
      colony: null,
      costPaid: {},
      missingSupplies: res.missingSupplies,
      persistedBytes: 0,
      summary: cleanReason,
      reason: cleanReason,
    };
  }

  writeWave50SupplyPoolDeductions(state, supplies, res.costPaid);
  const persistedBytes = persistWave50OffworldCompact(state, working);

  recordGrandAtlasChronicle(
    state,
    null,
    'Daughter Colony Chartered',
    cleanReason,
    'good'
  );

  return {
    ok: true,
    specialization,
    colony: res.colony,
    costPaid: res.costPaid,
    missingSupplies: {},
    persistedBytes,
    summary: cleanReason,
  };
}

export function executeWave50UpgradeDaughterColony(
  state: GameState,
  colonyId: string
): Wave50UpgradeDaughterColonyActionResult {
  const existing = readExistingWave50OffworldState(state);
  const working = existing ?? buildWave50FallbackOffworldState(state);
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, working.day)));
  const supplies = readWave50SupplyPool(state);

  const res = upgradeDaughterColony(working, colonyId, {
    day,
    supplies,
  });

  const cleanReason = wave50SanitizePlainEnglish(res.reason);
  if (!res.ok || !res.colony) {
    return {
      ok: false,
      colonyId,
      colony: res.colony,
      previousTier: res.previousTier,
      newTier: res.newTier,
      costPaid: {},
      missingSupplies: res.missingSupplies,
      persistedBytes: 0,
      summary: cleanReason,
      reason: cleanReason,
    };
  }

  writeWave50SupplyPoolDeductions(state, supplies, res.costPaid);
  const persistedBytes = persistWave50OffworldCompact(state, working);

  recordGrandAtlasChronicle(
    state,
    null,
    'Daughter Colony Expanded',
    cleanReason,
    'good'
  );

  return {
    ok: true,
    colonyId,
    colony: res.colony,
    previousTier: res.previousTier,
    newTier: res.newTier,
    costPaid: res.costPaid,
    missingSupplies: {},
    persistedBytes,
    summary: cleanReason,
  };
}

export function executeWave50ReinforceDaughterColony(
  state: GameState,
  colonyId: string
): Wave50ReinforceDaughterColonyActionResult {
  const existing = readExistingWave50OffworldState(state);
  const working = existing ?? buildWave50FallbackOffworldState(state);
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, working.day)));
  const supplies = readWave50SupplyPool(state);

  const res = reinforceDaughterColonyDefense(working, colonyId, {
    day,
    supplies,
  });

  const cleanReason = wave50SanitizePlainEnglish(res.reason);
  if (!res.ok || !res.colony) {
    return {
      ok: false,
      colonyId,
      colony: res.colony,
      repelledActiveRaid: false,
      costPaid: {},
      missingSupplies: res.missingSupplies,
      newGarrisonStrength: res.newGarrisonStrength,
      newIntegrity: res.newIntegrity,
      persistedBytes: 0,
      summary: cleanReason,
      reason: cleanReason,
    };
  }

  writeWave50SupplyPoolDeductions(state, supplies, res.costPaid);
  const persistedBytes = persistWave50OffworldCompact(state, working);

  recordGrandAtlasChronicle(
    state,
    null,
    res.repelledActiveRaid
      ? 'Frontier Raid Repelled'
      : 'Outpost Garrison Reinforced',
    cleanReason,
    'good'
  );

  return {
    ok: true,
    colonyId,
    colony: res.colony,
    repelledActiveRaid: res.repelledActiveRaid,
    costPaid: res.costPaid,
    missingSupplies: {},
    newGarrisonStrength: res.newGarrisonStrength,
    newIntegrity: res.newIntegrity,
    persistedBytes,
    summary: cleanReason,
  };
}

export function executeWave50LaunchPlanetMigration(
  state: GameState,
  exoplanetId: ExoplanetId
): Wave50LaunchPlanetMigrationActionResult {
  const existing = readExistingWave50OffworldState(state);
  const working = existing ?? buildWave50FallbackOffworldState(state);
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, working.day)));
  const supplies = readWave50SupplyPool(state);
  const alienState = readWave50AlienAscensionState(state);
  const launchCtx = readWave50LaunchContext(state, alienState);

  const res = executeOffworldPlanetMigration(working, {
    day,
    colonyName: wave50SanitizePlainEnglish(state.colonyName || 'Frontier Colony'),
    dynastyName: launchCtx.dynastyName,
    eraReached: launchCtx.eraReached,
    exoplanetId,
    starship: launchCtx.starship,
    alienTech: launchCtx.alienTech,
    supplies,
    manifest: launchCtx.manifest,
  });

  const cleanReason = wave50SanitizePlainEnglish(res.reason);
  if (!res.ok || !res.legacyRecord || !res.seedManifest) {
    return {
      ok: false,
      exoplanetId,
      readiness: res.readiness,
      costPaid: { chemfuel: 0, meal: 0 },
      legacyRecord: null,
      seedManifest: null,
      worldNumberAfter: working.worldNumber,
      worldsAscendedAfter: working.totalMigrationsCompleted,
      totalLegacyPrestigeAfter: working.totalLegacyPrestige,
      persistedBytes: 0,
      summary: cleanReason,
      reason: cleanReason,
    };
  }

  writeWave50SupplyPoolDeductions(state, supplies, res.costPaid);
  const persistedBytes = persistWave50OffworldCompact(state, working);

  recordGrandAtlasChronicle(
    state,
    null,
    `Exoplanet Launch: ${EXOPLANET_CATALOG[exoplanetId].name}`,
    cleanReason,
    'good'
  );

  return {
    ok: true,
    exoplanetId,
    readiness: res.readiness,
    costPaid: res.costPaid,
    legacyRecord: res.legacyRecord,
    seedManifest: res.seedManifest,
    worldNumberAfter: working.worldNumber,
    worldsAscendedAfter: working.totalMigrationsCompleted,
    totalLegacyPrestigeAfter: working.totalLegacyPrestige,
    persistedBytes,
    summary: cleanReason,
  };
}

export function deriveWave52PendingLaunchManifest(
  state: GameState
): NewWorldSeedManifest | null {
  const offworld = readExistingWave50OffworldState(state);
  if (!offworld || offworld.worldNumber < 2) return null;
  const exoId = offworld.currentExoplanetId;
  if (!exoId || !EXOPLANET_CATALOG[exoId]) return null;
  if (!Array.isArray(offworld.legacyArchive) || offworld.legacyArchive.length === 0) return null;

  const host = state as unknown as {
    livingExpansion?: { activeExoplanet?: { worldNumber?: unknown } };
  };
  const activeWorldNumber = host.livingExpansion?.activeExoplanet
    ? Math.floor(wave50SafeNum(host.livingExpansion.activeExoplanet.worldNumber, 0))
    : 0;
  if (activeWorldNumber >= offworld.worldNumber) return null;

  const spec = EXOPLANET_CATALOG[exoId];
  const latest = offworld.legacyArchive[offworld.legacyArchive.length - 1];
  const alienState = readWave50AlienAscensionState(state);
  const launchCtx = readWave50LaunchContext(state, alienState);

  const vesselMode: Exclude<LaunchVesselMode, 'none'> =
    latest.vesselMode === 'modular_starship' ||
    latest.vesselMode === 'xeno_drive_gravship' ||
    latest.vesselMode === 'dual_fleet'
      ? latest.vesselMode
      : 'modular_starship';

  const heirloomFounders: OffworldFounderManifestEntry[] =
    launchCtx.manifest.founders.length > 0
      ? launchCtx.manifest.founders.slice(0, MAX_CARRYOVER_FOUNDERS)
      : latest.departedFounderNames.slice(0, MAX_CARRYOVER_FOUNDERS).map((name, idx) => ({
          id: `founder-${idx + 1}`,
          name: wave50SanitizePlainEnglish(name) || `Founder ${idx + 1}`,
          dynastyRole: idx === 0 ? 'Colony Mayor' : 'Dynasty Founder',
          generation: 1,
          specialty: 'Pioneer',
        }));

  const mergedBlueprints: string[] = [];
  const seenBlueprints = new Set<string>();
  for (const bp of [
    ...latest.alienBlueprintsCarried,
    ...launchCtx.manifest.decodedAlienBlueprints,
  ]) {
    if (mergedBlueprints.length >= MAX_CARRYOVER_BLUEPRINTS) break;
    if (!bp || seenBlueprints.has(bp)) continue;
    seenBlueprints.add(bp);
    mergedBlueprints.push(bp);
  }

  const baseSeed = wave50DeriveSeed(state);
  let hash = (baseSeed ^ (offworld.worldNumber * 0x9e3779b1)) >>> 0;
  for (let i = 0; i < exoId.length; i += 1) {
    hash = Math.imul(hash ^ exoId.charCodeAt(i), 0x45d9f3b) >>> 0;
  }
  const seed = Math.max(1, hash);

  const originColonyName =
    wave50SanitizePlainEnglish(latest.colonyName || state.colonyName || 'Frontier Colony') ||
    'Frontier Colony';
  const dynastyName =
    wave50SanitizePlainEnglish(latest.foundingDynastyName || launchCtx.dynastyName) ||
    'Starborn Vanguard';

  return {
    worldNumber: offworld.worldNumber,
    seed,
    exoplanetId: exoId,
    exoplanetName: spec.name,
    recommendedBiome: spec.recommendedBiome,
    startingDay: 1,
    originColonyName,
    originWorldNumber: Math.max(1, Math.floor(wave50SafeNum(latest.worldNumber, offworld.worldNumber - 1))),
    vesselMode,
    dynastyName,
    heirloomFounders,
    xenoAndroids: launchCtx.manifest.androids.slice(0, MAX_CARRYOVER_ANDROIDS),
    knowledgeBooks: launchCtx.manifest.knowledgeBooks.slice(0, MAX_CARRYOVER_BOOKS),
    decodedAlienBlueprints: mergedBlueprints,
    alliedStarFederationPartners: Math.max(
      0,
      Math.floor(wave50SafeNum(offworld.alliedStarFederationPartners, 0))
    ),
    worldModifiers: { ...spec.worldModifiers },
    legacyPrestigeTotal: Math.max(
      spec.legacyPrestige,
      Math.floor(wave50SafeNum(offworld.totalLegacyPrestige, spec.legacyPrestige))
    ),
    chronicleHeadline: wave50SanitizePlainEnglish(
      `${dynastyName} departed ${originColonyName} for ${spec.name} (World #${offworld.worldNumber}).`
    ),
  };
}

// ============================================================================
// Wave 53 Track 2: Mobile Rival Empire Geopolitics Council UI
// Pure zero-mutation view-model + atomic paid zero-freebie UI action helpers
// with compact ({ v: 1, d, p }) persistence into livingExpansion.rivalGeopolitics.
// ============================================================================

export const WAVE53_GEOPOLITICS_UNLOCK_DAY = 14;
const WAVE53_GEOPOLITICS_MAX_WRAPPER_BYTES = RIVAL_GEOPOLITICS_MAX_SAVE_BYTES;

interface CompactWave53RivalGeopoliticsWrapper {
  v: number;
  d: number;
  p: Record<string, unknown>;
}

type StateWithLivingRivalGeopolitics = GameState & {
  livingExpansion?: {
    rivalGeopolitics?: unknown;
    norlandCourt?: unknown;
    maritimePolitics?: unknown;
    [key: string]: unknown;
  };
  wave39NorlandCourt?: unknown;
};

export interface Wave53GeopoliticsCostItemVm {
  key: GeopoliticsResourceKey;
  label: string;
  required: number;
  available: number;
  shortfall: number;
}

export interface Wave53CrusadeUltimatumVm {
  id: string;
  empireId: RivalEmpireId;
  empireName: string;
  ethosLabel: string;
  issuedDay: number;
  deadlineDay: number;
  daysRemaining: number;
  reason: string;
  projectedRaidStrength: number;
  projectedRaiderMultiplier: number;
  valorPrestigeOnSurvival: number;
  tributeCost: Wave53GeopoliticsCostItemVm[];
  tributeCostLabel: string;
  canPayTribute: boolean;
  payTributeDisabledReason: string | null;
  summitCost: Wave53GeopoliticsCostItemVm[];
  summitCostLabel: string;
  canSummitParley: boolean;
  summitParleyDisabledReason: string | null;
  canDefyCrusade: boolean;
  defyDisabledReason: string | null;
}

export interface Wave53MissionaryWaveVm {
  id: string;
  empireId: RivalEmpireId;
  empireName: string;
  ethosLabel: string;
  doctrineTheme: string;
  arrivedDay: number;
  expiresDay: number;
  daysRemaining: number;
  intensity: number;
  counterCost: Wave53GeopoliticsCostItemVm[];
  counterCostLabel: string;
  canCounterDebate: boolean;
  canTolerateIntegrate: boolean;
  disabledReason: string | null;
}

export interface Wave53ActiveRaidAlertVm {
  id: string;
  empireId: RivalEmpireId;
  empireName: string;
  triggeredDay: number;
  raidStrength: number;
  raiderForceMultiplier: number;
  valorPrestigeReward: number;
  defied: boolean;
  reason: string;
}

export interface Wave53GeopoliticalBlocVm {
  id: string;
  name: string;
  kind: GeopoliticalBlocKind;
  kindLabel: string;
  leaderId: RivalEmpireId;
  leaderName: string;
  memberNames: string[];
  formedDay: number;
  threatLevel: number;
}

export interface Wave53RivalEmpireRowVm {
  id: RivalEmpireId;
  name: string;
  ethosLabel: string;
  capitalName: string;
  leaderTitle: string;
  territoryCount: number;
  militaryStrength: number;
  relation: number;
  relationLabel: string;
  stance: RivalDiplomaticStance;
  stanceLabel: string;
  coalitionName: string | null;
  coalitionKindLabel: string | null;
  inCounterCoalition: boolean;
  hasActiveUltimatum: boolean;
  hasActiveMissionary: boolean;
  hasActiveRaidAlert: boolean;
  truceDaysRemaining: number;
  peaceSummit: {
    costItems: Wave53GeopoliticsCostItemVm[];
    costLabel: string;
    canConvene: boolean;
    cooldownRemaining: number;
    disabledReason: string | null;
  };
  counterCoalition: {
    costItems: Wave53GeopoliticsCostItemVm[];
    costLabel: string;
    canForge: boolean;
    alreadyMember: boolean;
    disabledReason: string | null;
  };
}

export interface Wave53RivalGeopoliticsViewModel {
  isLiveState: boolean;
  day: number;
  minUnlockDay: number;
  unlocked: boolean;
  daysUntilUnlock: number;
  lockedNotice: string | null;
  headline: string;
  aiMindDigest: string;
  coalitionThreat: number;
  counterCoalitionDeterrence: number;
  counterCoalitionCount: number;
  antiColonyMemberCount: number;
  hostileOrCrusadeCount: number;
  totalValorPrestige: number;
  totalSummitsConvened: number;
  totalMissionariesResolved: number;
  totalTributesPaid: number;
  totalCrusadesDefied: number;
  supplies: {
    silver: number;
    meal: number;
    steel: number;
    books: number;
  };
  empires: Wave53RivalEmpireRowVm[];
  blocs: Wave53GeopoliticalBlocVm[];
  activeMissionaries: Wave53MissionaryWaveVm[];
  activeUltimatums: Wave53CrusadeUltimatumVm[];
  activeRaidAlerts: Wave53ActiveRaidAlertVm[];
  recentChronicle: string[];
}

export interface Wave53GeopoliticsUiActionResult {
  ok: boolean;
  code: GeopoliticsActionCode | 'locked_day';
  empireId?: RivalEmpireId;
  ultimatumId?: string;
  choice?: CrusadeUltimatumChoice;
  approach?: MissionaryResponseMode;
  newStance?: RivalDiplomaticStance;
  newRelation?: number;
  costPaid: Readonly<GeopoliticsSupplyCostManifest>;
  shortfalls: readonly GeopoliticsSupplyShortfall[];
  moodDelta: number;
  faithDelta: number;
  coalitionThreatAfter: number;
  counterCoalitionDeterrenceAfter: number;
  raidTriggered: ActiveCrusadeRaidAlert | null;
  persistedBytes: number;
  summary: string;
  reason?: string;
}

function wave53GeoSanitizePlainEnglish(input: string, fallback = ''): string {
  const cleaned = String(input ?? '')
    .replace(/\b([a-z][a-z0-9]*)_([a-z0-9_]+)\b/g, (_m, head: string, tail: string) =>
      `${head} ${tail.replace(/_/g, ' ')}`
        .split(' ')
        .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
        .join(' ')
    )
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function readExistingWave53RivalGeopoliticsState(
  state: GameState
): RivalGeopoliticsState | null {
  const host = state as StateWithLivingRivalGeopolitics;
  const candidate: unknown = host.livingExpansion?.rivalGeopolitics;
  if (!candidate) return null;

  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      return deserializeRivalGeopolitics(trimmed);
    } catch {
      return null;
    }
  }

  if (typeof candidate === 'object' && !Array.isArray(candidate)) {
    const obj = candidate as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      try {
        if (typeof obj.p === 'string') {
          return deserializeRivalGeopolitics(obj.p);
        }
        if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
          const inner = obj.p as Record<string, unknown>;
          if (Array.isArray(inner.empires) && Array.isArray(inner.blocs)) {
            return deserializeRivalGeopolitics(
              serializeRivalGeopolitics(inner as unknown as RivalGeopoliticsState)
            );
          }
          return deserializeRivalGeopolitics(JSON.stringify(inner));
        }
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.e) && Array.isArray(obj.st)) {
      try {
        return deserializeRivalGeopolitics(JSON.stringify(obj));
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.empires) && Array.isArray(obj.blocs)) {
      try {
        return deserializeRivalGeopolitics(
          serializeRivalGeopolitics(obj as unknown as RivalGeopoliticsState)
        );
      } catch {
        return null;
      }
    }
  }

  return null;
}

function buildWave53FallbackRivalGeopoliticsState(state: GameState): RivalGeopoliticsState {
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, 1)));
  return createRivalGeopoliticsState(wave50DeriveSeed(state), day);
}

function readWave53GeoBookCounts(state: GameState): {
  resourceBooks: number;
  norlandCopies: number;
  maritimeBooks: number;
  totalBooks: number;
} {
  const res = (state?.resources ?? {}) as unknown as Record<string, unknown>;
  const host = state as StateWithLivingRivalGeopolitics;
  const resourceBooks = Math.max(0, Math.floor(wave50SafeNum(res.books, 0)));

  let norlandCopies = 0;
  const courtRaw = host.livingExpansion?.norlandCourt ?? host.wave39NorlandCourt;
  if (courtRaw && typeof courtRaw === 'object' && !Array.isArray(courtRaw)) {
    const obj = courtRaw as Record<string, unknown>;
    const rawBooks = Array.isArray(obj.books)
      ? obj.books
      : Array.isArray(obj.b)
        ? obj.b
        : [];
    for (const item of rawBooks) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const copies = Math.max(0, Math.floor(wave50SafeNum(rec.copies ?? rec.c, 0)));
      norlandCopies += copies;
    }
  }

  let maritimeBooks = 0;
  if (resourceBooks === 0 && norlandCopies === 0) {
    const maritime = host.livingExpansion?.maritimePolitics;
    if (maritime && typeof maritime === 'object' && !Array.isArray(maritime)) {
      maritimeBooks = Math.max(
        0,
        Math.floor(wave50SafeNum((maritime as Record<string, unknown>).bk, 0))
      );
    }
  }

  return {
    resourceBooks,
    norlandCopies,
    maritimeBooks,
    totalBooks: resourceBooks + norlandCopies + maritimeBooks,
  };
}

function readWave53GeoSupplyPool(
  state: GameState
): Required<Pick<GeopoliticsSupplyPool, GeopoliticsResourceKey>> & GeopoliticsSupplyPool {
  const res = (state?.resources ?? {}) as unknown as Record<string, unknown>;
  const books = readWave53GeoBookCounts(state);
  return createGeopoliticsSupplyPool({
    silver: wave50SafeNum(res.silver, 0),
    meal: wave50SafeNum(res.meal, 0),
    steel: wave50SafeNum(res.steel, 0),
    books: books.totalBooks,
  });
}

function writeWave53GeoSupplyDeductions(
  state: GameState,
  pool: Readonly<Pick<GeopoliticsSupplyPool, GeopoliticsResourceKey>>,
  paid: Readonly<GeopoliticsSupplyCostManifest>
): void {
  const res = state.resources as unknown as Record<string, number>;
  if ((paid.silver ?? 0) > 0) {
    res.silver = Math.max(0, Math.floor(pool.silver));
  }
  if ((paid.meal ?? 0) > 0) {
    res.meal = Math.max(0, Math.floor(pool.meal));
  }
  if ((paid.steel ?? 0) > 0) {
    res.steel = Math.max(0, Math.floor(pool.steel));
  }

  let remainingBooksToDeduct = Math.max(0, Math.floor(paid.books ?? 0));
  if (remainingBooksToDeduct > 0) {
    const currentResourceBooks = Math.max(0, Math.floor(wave50SafeNum(res.books, 0)));
    if (currentResourceBooks > 0) {
      const take = Math.min(currentResourceBooks, remainingBooksToDeduct);
      res.books = currentResourceBooks - take;
      remainingBooksToDeduct -= take;
    }

    const host = state as StateWithLivingRivalGeopolitics;
    if (remainingBooksToDeduct > 0) {
      const courtRaw = host.livingExpansion?.norlandCourt ?? host.wave39NorlandCourt;
      if (courtRaw && typeof courtRaw === 'object' && !Array.isArray(courtRaw)) {
        const obj = courtRaw as Record<string, unknown>;
        const rawBooks = Array.isArray(obj.books)
          ? obj.books
          : Array.isArray(obj.b)
            ? obj.b
            : [];
        for (const item of rawBooks) {
          if (remainingBooksToDeduct <= 0) break;
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          const key = 'copies' in rec ? 'copies' : 'c' in rec ? 'c' : null;
          if (!key) continue;
          const copies = Math.max(0, Math.floor(wave50SafeNum(rec[key], 0)));
          if (copies <= 0) continue;
          const take = Math.min(copies, remainingBooksToDeduct);
          rec[key] = copies - take;
          remainingBooksToDeduct -= take;
        }
      }
    }

    if (remainingBooksToDeduct > 0) {
      const maritime = host.livingExpansion?.maritimePolitics;
      if (maritime && typeof maritime === 'object' && !Array.isArray(maritime)) {
        const rec = maritime as Record<string, unknown>;
        const bk = Math.max(0, Math.floor(wave50SafeNum(rec.bk, 0)));
        if (bk > 0) {
          rec.bk = Math.max(0, bk - remainingBooksToDeduct);
        }
      }
    }
  }
}

function persistWave53RivalGeopoliticsCompact(
  state: GameState,
  next: RivalGeopoliticsState
): number {
  const payloadObj = JSON.parse(serializeRivalGeopolitics(next)) as Record<string, unknown>;
  const wrapped: CompactWave53RivalGeopoliticsWrapper = {
    v: RIVAL_GEOPOLITICS_SAVE_VERSION,
    d: Math.max(1, Math.floor(next.day)),
    p: payloadObj,
  };

  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(wrapped)).length;

  while (
    bytes >= WAVE53_GEOPOLITICS_MAX_WRAPPER_BYTES &&
    Array.isArray(payloadObj.am) &&
    payloadObj.am.length > 0
  ) {
    payloadObj.am.shift();
    bytes = encoder.encode(JSON.stringify(wrapped)).length;
  }

  while (
    bytes >= WAVE53_GEOPOLITICS_MAX_WRAPPER_BYTES &&
    Array.isArray(payloadObj.ch) &&
    payloadObj.ch.length > 0
  ) {
    payloadObj.ch.shift();
    bytes = encoder.encode(JSON.stringify(wrapped)).length;
  }

  const host = state as StateWithLivingRivalGeopolitics;
  if (!host.livingExpansion || typeof host.livingExpansion !== 'object') {
    host.livingExpansion = {};
  }
  host.livingExpansion.rivalGeopolitics = wrapped;
  return bytes;
}

function buildWave53GeoCostBreakdown(
  cost: Readonly<GeopoliticsSupplyCostManifest>,
  supplies: Readonly<Pick<GeopoliticsSupplyPool, GeopoliticsResourceKey>>
): {
  items: Wave53GeopoliticsCostItemVm[];
  costLabel: string;
  missingLabel: string | null;
} {
  const items: Wave53GeopoliticsCostItemVm[] = [];
  const costParts: string[] = [];
  const missingParts: string[] = [];

  for (const key of GEOPOLITICS_RESOURCE_KEYS) {
    const req = Math.max(0, Math.floor(cost[key] ?? 0));
    if (req <= 0) continue;
    const avail = Math.max(0, Math.floor(supplies[key] ?? 0));
    const shortfall = Math.max(0, req - avail);
    const label = GEOPOLITICS_RESOURCE_LABELS[key];
    items.push({ key, label, required: req, available: avail, shortfall });
    costParts.push(`${req} ${label}`);
    if (shortfall > 0) {
      missingParts.push(`${shortfall} ${label}`);
    }
  }

  return {
    items,
    costLabel: costParts.length > 0 ? costParts.join(', ') : 'No supplies required',
    missingLabel: missingParts.length > 0 ? `Need ${missingParts.join(', ')}` : null,
  };
}

export function buildWave53RivalGeopoliticsViewModel(
  state: GameState
): Wave53RivalGeopoliticsViewModel {
  const existing = readExistingWave53RivalGeopoliticsState(state);
  const isLiveState = existing !== null;
  const geo = existing ?? buildWave53FallbackRivalGeopoliticsState(state);
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, geo.day)));
  const unlocked = day >= WAVE53_GEOPOLITICS_UNLOCK_DAY;
  const daysUntilUnlock = unlocked ? 0 : Math.max(1, WAVE53_GEOPOLITICS_UNLOCK_DAY - day);
  const lockedNotice = unlocked
    ? null
    : `Rival Empire Geopolitics Council unlocks on Day ${WAVE53_GEOPOLITICS_UNLOCK_DAY} (${daysUntilUnlock} day${daysUntilUnlock === 1 ? '' : 's'} remaining). Build stockpiles of Silver, Meals, Steel, and Knowledge Books before distant empires send envoys, missionaries, or Crusade ultimatums.`;

  const supplies = readWave53GeoSupplyPool(state);
  const summary = getRivalGeopoliticsSummary(geo);
  const lockReason = unlocked
    ? null
    : `Unlocks Day ${WAVE53_GEOPOLITICS_UNLOCK_DAY} (${daysUntilUnlock}d left)`;

  const activeRaidEmpires = new Set(geo.activeRaidAlerts.map((r) => r.empireId));

  const activeUltimatums: Wave53CrusadeUltimatumVm[] = summary.activeUltimatums.map((ult) => {
    const tributeBreakdown = buildWave53GeoCostBreakdown(ult.tributeCost, supplies);
    const summitBreakdown = buildWave53GeoCostBreakdown(ult.summitCost, supplies);
    const raidMarching = activeRaidEmpires.has(ult.empireId);

    const payTributeDisabledReason = lockReason ?? tributeBreakdown.missingLabel;
    const summitParleyDisabledReason =
      lockReason ?? (raidMarching ? 'Crusade raid marching' : summitBreakdown.missingLabel);
    const defyDisabledReason = lockReason;

    return {
      id: ult.id,
      empireId: ult.empireId,
      empireName: wave53GeoSanitizePlainEnglish(ult.empireName, RIVAL_EMPIRE_CATALOG[ult.empireId].name),
      ethosLabel: wave53GeoSanitizePlainEnglish(ult.ethosLabel),
      issuedDay: ult.issuedDay,
      deadlineDay: ult.deadlineDay,
      daysRemaining: Math.max(0, ult.deadlineDay - day),
      reason: wave53GeoSanitizePlainEnglish(ult.reason),
      projectedRaidStrength: ult.projectedRaidStrength,
      projectedRaiderMultiplier: ult.projectedRaiderMultiplier,
      valorPrestigeOnSurvival: ult.valorPrestigeOnSurvival,
      tributeCost: tributeBreakdown.items,
      tributeCostLabel: tributeBreakdown.costLabel,
      canPayTribute: payTributeDisabledReason === null,
      payTributeDisabledReason,
      summitCost: summitBreakdown.items,
      summitCostLabel: summitBreakdown.costLabel,
      canSummitParley: summitParleyDisabledReason === null,
      summitParleyDisabledReason,
      canDefyCrusade: defyDisabledReason === null,
      defyDisabledReason,
    };
  });

  const activeMissionaries: Wave53MissionaryWaveVm[] = summary.activeMissionaries.map((wave) => {
    const counterCostManifest = computeCounterMissionaryCost(geo, wave.empireId);
    const counterBreakdown = buildWave53GeoCostBreakdown(counterCostManifest, supplies);
    const disabledReason = lockReason ?? counterBreakdown.missingLabel;

    return {
      id: wave.id,
      empireId: wave.empireId,
      empireName: wave53GeoSanitizePlainEnglish(wave.empireName, RIVAL_EMPIRE_CATALOG[wave.empireId].name),
      ethosLabel: wave53GeoSanitizePlainEnglish(wave.ethosLabel),
      doctrineTheme: wave53GeoSanitizePlainEnglish(wave.doctrineTheme),
      arrivedDay: wave.arrivedDay,
      expiresDay: wave.expiresDay,
      daysRemaining: Math.max(0, wave.expiresDay - day),
      intensity: wave.intensity,
      counterCost: counterBreakdown.items,
      counterCostLabel: counterBreakdown.costLabel,
      canCounterDebate: disabledReason === null,
      canTolerateIntegrate: disabledReason === null,
      disabledReason,
    };
  });

  const activeRaidAlerts: Wave53ActiveRaidAlertVm[] = summary.activeRaidAlerts.map((raid) => ({
    id: raid.id,
    empireId: raid.empireId,
    empireName: wave53GeoSanitizePlainEnglish(raid.empireName, RIVAL_EMPIRE_CATALOG[raid.empireId].name),
    triggeredDay: raid.triggeredDay,
    raidStrength: raid.raidStrength,
    raiderForceMultiplier: raid.raiderForceMultiplier,
    valorPrestigeReward: raid.valorPrestigeReward,
    defied: raid.defied,
    reason: wave53GeoSanitizePlainEnglish(raid.reason),
  }));

  const blocs: Wave53GeopoliticalBlocVm[] = summary.blocs.map((bloc) => ({
    id: bloc.id,
    name: wave53GeoSanitizePlainEnglish(bloc.name, BLOC_KIND_LABELS[bloc.kind]),
    kind: bloc.kind,
    kindLabel: BLOC_KIND_LABELS[bloc.kind],
    leaderId: bloc.leaderId,
    leaderName: wave53GeoSanitizePlainEnglish(bloc.leaderName),
    memberNames: bloc.memberNames.map((n) => wave53GeoSanitizePlainEnglish(n)),
    formedDay: bloc.formedDay,
    threatLevel: bloc.threatLevel,
  }));

  const empires: Wave53RivalEmpireRowVm[] = summary.empires.map((card) => {
    const rawEmpire = geo.empires.find((e) => e.id === card.id);
    const hasActiveRaidAlert = activeRaidEmpires.has(card.id);
    const summitManifest = computePeaceSummitCost(geo, card.id);
    const summitBreakdown = buildWave53GeoCostBreakdown(summitManifest, supplies);

    const lastSummitDay = rawEmpire?.lastSummitDay ?? 0;
    const cooldownRemaining =
      !card.hasActiveUltimatum &&
      lastSummitDay > 0 &&
      day - lastSummitDay < PEACE_SUMMIT_COOLDOWN_DAYS
        ? PEACE_SUMMIT_COOLDOWN_DAYS - (day - lastSummitDay)
        : 0;

    let summitDisabledReason: string | null = lockReason;
    if (!summitDisabledReason) {
      if (hasActiveRaidAlert) {
        summitDisabledReason = 'Crusade raid marching';
      } else if (cooldownRemaining > 0) {
        summitDisabledReason = `Summit cooldown (${cooldownRemaining}d left)`;
      } else if (summitBreakdown.missingLabel) {
        summitDisabledReason = summitBreakdown.missingLabel;
      }
    }

    const coalitionManifest = computeCounterCoalitionCost({
      territoryCount: card.territoryCount,
      militaryStrength: card.militaryStrength,
    });
    const coalitionBreakdown = buildWave53GeoCostBreakdown(coalitionManifest, supplies);

    let coalitionDisabledReason: string | null = lockReason;
    if (!coalitionDisabledReason) {
      if (card.inCounterCoalition) {
        coalitionDisabledReason = 'Already in Counter-Coalition Pact';
      } else if (card.stance === 'crusade' || card.hasActiveUltimatum) {
        coalitionDisabledReason = 'Resolve active Crusade first';
      } else if (card.relation < COUNTER_COALITION_MIN_RELATION) {
        coalitionDisabledReason = `Requires +${COUNTER_COALITION_MIN_RELATION} relation`;
      } else if (coalitionBreakdown.missingLabel) {
        coalitionDisabledReason = coalitionBreakdown.missingLabel;
      }
    }

    const truceDaysRemaining = Math.max(0, (rawEmpire?.truceUntilDay ?? 0) - day);

    return {
      id: card.id,
      name: wave53GeoSanitizePlainEnglish(card.name, RIVAL_EMPIRE_CATALOG[card.id].name),
      ethosLabel: wave53GeoSanitizePlainEnglish(card.ethosLabel),
      capitalName: wave53GeoSanitizePlainEnglish(card.capitalName),
      leaderTitle: wave53GeoSanitizePlainEnglish(card.leaderTitle),
      territoryCount: card.territoryCount,
      militaryStrength: card.militaryStrength,
      relation: card.relation,
      relationLabel: card.relation >= 0 ? `+${card.relation}` : `${card.relation}`,
      stance: card.stance,
      stanceLabel: RIVAL_DIPLOMATIC_STANCE_LABELS[card.stance],
      coalitionName: card.coalitionName ? wave53GeoSanitizePlainEnglish(card.coalitionName) : null,
      coalitionKindLabel: card.coalitionKindLabel
        ? wave53GeoSanitizePlainEnglish(card.coalitionKindLabel)
        : null,
      inCounterCoalition: card.inCounterCoalition,
      hasActiveUltimatum: card.hasActiveUltimatum,
      hasActiveMissionary: card.hasActiveMissionary,
      hasActiveRaidAlert,
      truceDaysRemaining,
      peaceSummit: {
        costItems: summitBreakdown.items,
        costLabel: summitBreakdown.costLabel,
        canConvene: summitDisabledReason === null,
        cooldownRemaining,
        disabledReason: summitDisabledReason,
      },
      counterCoalition: {
        costItems: coalitionBreakdown.items,
        costLabel: coalitionBreakdown.costLabel,
        canForge: coalitionDisabledReason === null,
        alreadyMember: card.inCounterCoalition,
        disabledReason: coalitionDisabledReason,
      },
    };
  });

  return {
    isLiveState,
    day,
    minUnlockDay: WAVE53_GEOPOLITICS_UNLOCK_DAY,
    unlocked,
    daysUntilUnlock,
    lockedNotice,
    headline: unlocked
      ? wave53GeoSanitizePlainEnglish(summary.headline)
      : `Council Unlocks Day ${WAVE53_GEOPOLITICS_UNLOCK_DAY} (${daysUntilUnlock}d left)`,
    aiMindDigest: wave53GeoSanitizePlainEnglish(summary.aiMindDigest),
    coalitionThreat: summary.coalitionThreat,
    counterCoalitionDeterrence: summary.counterCoalitionDeterrence,
    counterCoalitionCount: summary.counterCoalitionCount,
    antiColonyMemberCount: summary.antiColonyMemberCount,
    hostileOrCrusadeCount: summary.hostileOrCrusadeCount,
    totalValorPrestige: summary.totalValorPrestige,
    totalSummitsConvened: summary.totalSummitsConvened,
    totalMissionariesResolved: summary.totalMissionariesResolved,
    totalTributesPaid: summary.totalTributesPaid,
    totalCrusadesDefied: summary.totalCrusadesDefied,
    supplies: {
      silver: supplies.silver,
      meal: supplies.meal,
      steel: supplies.steel,
      books: supplies.books,
    },
    empires,
    blocs,
    activeMissionaries,
    activeUltimatums,
    activeRaidAlerts,
    recentChronicle: summary.recentChronicle
      .slice(-3)
      .reverse()
      .map((line) => wave53GeoSanitizePlainEnglish(line)),
  };
}

function buildLockedDayGeopoliticsResult(
  day: number,
  geo: Readonly<RivalGeopoliticsState>,
  extras: Partial<Wave53GeopoliticsUiActionResult> = {}
): Wave53GeopoliticsUiActionResult {
  const daysLeft = Math.max(1, WAVE53_GEOPOLITICS_UNLOCK_DAY - day);
  const msg = `Rival Empire Geopolitics Council unlocks on Day ${WAVE53_GEOPOLITICS_UNLOCK_DAY} (${daysLeft} day${daysLeft === 1 ? '' : 's'} remaining).`;
  return {
    ok: false,
    code: 'locked_day',
    costPaid: {},
    shortfalls: [],
    moodDelta: 0,
    faithDelta: 0,
    coalitionThreatAfter: geo.coalitionThreat,
    counterCoalitionDeterrenceAfter: geo.counterCoalitionDeterrence,
    raidTriggered: null,
    persistedBytes: 0,
    summary: msg,
    reason: msg,
    ...extras,
  };
}

export function executeWave53PeaceSummit(
  state: GameState,
  empireId: RivalEmpireId
): Wave53GeopoliticsUiActionResult {
  const existing = readExistingWave53RivalGeopoliticsState(state);
  const working = existing ?? buildWave53FallbackRivalGeopoliticsState(state);
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, working.day)));
  if (day < WAVE53_GEOPOLITICS_UNLOCK_DAY) {
    return buildLockedDayGeopoliticsResult(day, working, { empireId });
  }

  const supplies = readWave53GeoSupplyPool(state);
  const res = convenePeaceSummit(working, empireId, supplies, day);
  const cleanSummary = wave53GeoSanitizePlainEnglish(res.reason, 'Peace Summit completed.');

  if (!res.ok) {
    return {
      ok: false,
      code: res.code,
      empireId: res.empireId ?? empireId,
      newStance: res.newStance,
      newRelation: res.newRelation,
      costPaid: {},
      shortfalls: res.shortfalls,
      moodDelta: 0,
      faithDelta: 0,
      coalitionThreatAfter: res.coalitionThreatAfter,
      counterCoalitionDeterrenceAfter: res.counterCoalitionDeterrenceAfter,
      raidTriggered: null,
      persistedBytes: 0,
      summary: cleanSummary,
      reason: cleanSummary,
    };
  }

  writeWave53GeoSupplyDeductions(state, supplies, res.costPaid);
  const persistedBytes = persistWave53RivalGeopoliticsCompact(state, working);
  recordGrandAtlasChronicle(state, null, 'Peace Summit Convened', cleanSummary, 'good');

  return {
    ok: true,
    code: 'ok',
    empireId: res.empireId ?? empireId,
    newStance: res.newStance,
    newRelation: res.newRelation,
    costPaid: res.costPaid,
    shortfalls: [],
    moodDelta: res.moodDelta,
    faithDelta: res.faithDelta,
    coalitionThreatAfter: res.coalitionThreatAfter,
    counterCoalitionDeterrenceAfter: res.counterCoalitionDeterrenceAfter,
    raidTriggered: null,
    persistedBytes,
    summary: cleanSummary,
  };
}

export function executeWave53CounterMissionary(
  state: GameState,
  empireId: RivalEmpireId,
  approach: MissionaryResponseMode = 'counter_debate'
): Wave53GeopoliticsUiActionResult {
  const existing = readExistingWave53RivalGeopoliticsState(state);
  const working = existing ?? buildWave53FallbackRivalGeopoliticsState(state);
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, working.day)));
  if (day < WAVE53_GEOPOLITICS_UNLOCK_DAY) {
    return buildLockedDayGeopoliticsResult(day, working, { empireId, approach });
  }

  const supplies = readWave53GeoSupplyPool(state);
  const res = dispatchCounterMissionary(working, empireId, supplies, day, approach);
  const cleanSummary = wave53GeoSanitizePlainEnglish(res.reason, 'Missionary envoy addressed.');

  if (!res.ok) {
    return {
      ok: false,
      code: res.code,
      empireId: res.empireId ?? empireId,
      approach,
      newStance: res.newStance,
      newRelation: res.newRelation,
      costPaid: {},
      shortfalls: res.shortfalls,
      moodDelta: 0,
      faithDelta: 0,
      coalitionThreatAfter: res.coalitionThreatAfter,
      counterCoalitionDeterrenceAfter: res.counterCoalitionDeterrenceAfter,
      raidTriggered: null,
      persistedBytes: 0,
      summary: cleanSummary,
      reason: cleanSummary,
    };
  }

  writeWave53GeoSupplyDeductions(state, supplies, res.costPaid);
  const persistedBytes = persistWave53RivalGeopoliticsCompact(state, working);
  recordGrandAtlasChronicle(
    state,
    null,
    approach === 'tolerate_integrate' ? 'Creed Dialogue Hosted' : 'Missionary Debate Resolved',
    cleanSummary,
    'good'
  );

  return {
    ok: true,
    code: 'ok',
    empireId: res.empireId ?? empireId,
    approach,
    newStance: res.newStance,
    newRelation: res.newRelation,
    costPaid: res.costPaid,
    shortfalls: [],
    moodDelta: res.moodDelta,
    faithDelta: res.faithDelta,
    coalitionThreatAfter: res.coalitionThreatAfter,
    counterCoalitionDeterrenceAfter: res.counterCoalitionDeterrenceAfter,
    raidTriggered: null,
    persistedBytes,
    summary: cleanSummary,
  };
}

export function executeWave53ForgeCounterCoalition(
  state: GameState,
  empireId: RivalEmpireId
): Wave53GeopoliticsUiActionResult {
  const existing = readExistingWave53RivalGeopoliticsState(state);
  const working = existing ?? buildWave53FallbackRivalGeopoliticsState(state);
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, working.day)));
  if (day < WAVE53_GEOPOLITICS_UNLOCK_DAY) {
    return buildLockedDayGeopoliticsResult(day, working, { empireId });
  }

  const supplies = readWave53GeoSupplyPool(state);
  const res = forgeCounterCoalition(working, empireId, supplies, day);
  const cleanSummary = wave53GeoSanitizePlainEnglish(res.reason, 'Counter-Coalition Pact forged.');

  if (!res.ok) {
    return {
      ok: false,
      code: res.code,
      empireId: res.empireId ?? empireId,
      newStance: res.newStance,
      newRelation: res.newRelation,
      costPaid: {},
      shortfalls: res.shortfalls,
      moodDelta: 0,
      faithDelta: 0,
      coalitionThreatAfter: res.coalitionThreatAfter,
      counterCoalitionDeterrenceAfter: res.counterCoalitionDeterrenceAfter,
      raidTriggered: null,
      persistedBytes: 0,
      summary: cleanSummary,
      reason: cleanSummary,
    };
  }

  writeWave53GeoSupplyDeductions(state, supplies, res.costPaid);
  const persistedBytes = persistWave53RivalGeopoliticsCompact(state, working);
  recordGrandAtlasChronicle(state, null, 'Counter-Coalition Pact Signed', cleanSummary, 'good');

  return {
    ok: true,
    code: 'ok',
    empireId: res.empireId ?? empireId,
    newStance: res.newStance,
    newRelation: res.newRelation,
    costPaid: res.costPaid,
    shortfalls: [],
    moodDelta: res.moodDelta,
    faithDelta: res.faithDelta,
    coalitionThreatAfter: res.coalitionThreatAfter,
    counterCoalitionDeterrenceAfter: res.counterCoalitionDeterrenceAfter,
    raidTriggered: null,
    persistedBytes,
    summary: cleanSummary,
  };
}

export function executeWave53ResolveUltimatum(
  state: GameState,
  ultimatumId: string,
  choice: CrusadeUltimatumChoice
): Wave53GeopoliticsUiActionResult {
  const existing = readExistingWave53RivalGeopoliticsState(state);
  const working = existing ?? buildWave53FallbackRivalGeopoliticsState(state);
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, working.day)));
  if (day < WAVE53_GEOPOLITICS_UNLOCK_DAY) {
    return buildLockedDayGeopoliticsResult(day, working, { ultimatumId, choice });
  }

  const supplies = readWave53GeoSupplyPool(state);
  const res = resolveCrusadeUltimatum(working, ultimatumId, choice, supplies, day);
  const cleanSummary = wave53GeoSanitizePlainEnglish(res.reason, 'Crusade Ultimatum resolved.');

  if (!res.ok) {
    return {
      ok: false,
      code: res.code,
      ultimatumId,
      choice,
      empireId: res.empireId,
      newStance: res.newStance,
      newRelation: res.newRelation,
      costPaid: {},
      shortfalls: res.shortfalls,
      moodDelta: 0,
      faithDelta: 0,
      coalitionThreatAfter: res.coalitionThreatAfter,
      counterCoalitionDeterrenceAfter: res.counterCoalitionDeterrenceAfter,
      raidTriggered: null,
      persistedBytes: 0,
      summary: cleanSummary,
      reason: cleanSummary,
    };
  }

  writeWave53GeoSupplyDeductions(state, supplies, res.costPaid);
  const persistedBytes = persistWave53RivalGeopoliticsCompact(state, working);
  recordGrandAtlasChronicle(
    state,
    null,
    choice === 'pay_tribute'
      ? 'Crusade Tribute Paid'
      : choice === 'summit_parley'
        ? 'Crusade Averted at Peace Summit'
        : 'Crusade Ultimatum Defied',
    cleanSummary,
    choice === 'defy_crusade' ? 'danger' : choice === 'pay_tribute' ? 'info' : 'good'
  );

  return {
    ok: true,
    code: 'ok',
    ultimatumId,
    choice,
    empireId: res.empireId,
    newStance: res.newStance,
    newRelation: res.newRelation,
    costPaid: res.costPaid,
    shortfalls: [],
    moodDelta: res.moodDelta,
    faithDelta: res.faithDelta,
    coalitionThreatAfter: res.coalitionThreatAfter,
    counterCoalitionDeterrenceAfter: res.counterCoalitionDeterrenceAfter,
    raidTriggered: res.raidTriggered,
    persistedBytes,
    summary: cleanSummary,
  };
}

// ============================================================================
// Wave 63 Track 2: Mobile Pack-Animal Caravans & Timed Frontier Quests
// ============================================================================

export const WAVE63_AGRI_MAX_PERSIST_BYTES = 900;
export const WAVE63_CARAVAN_SILVER_FEE = 15;

type StateWithWave63Agri = GameState & {
  livingExpansion?: {
    rimworldAgri?: unknown;
    [key: string]: unknown;
  };
  wave63RimworldAgri?: unknown;
};

export interface Wave63ClimateHazardBannerVm {
  id: ClimateHazardId;
  label: string;
  remainingDays: number;
  startedDay: number;
  tempDeltaC: number;
  tempDeltaLabel: string;
  outdoorLightPenaltyPct: number;
  killsOutdoorCrops: boolean;
  outdoorToxicPerDay: number;
  severity: 'critical' | 'warning';
  warningLine: string;
  hydroponicsGuidance: string;
}

export interface Wave63PackAnimalSummaryVm {
  id: string;
  name: string;
  speciesId: AnimalSpeciesId;
  speciesLabel: string;
  packCarryKg: number;
  caravanSpeedBonusPct: number;
  combatPower: number;
  attackTrained: boolean;
  onCaravanId: string | null;
  available: boolean;
}

export interface Wave63WorldQuestCardVm {
  id: string;
  questType: WorldQuestType;
  typeLabel: string;
  title: string;
  status: WorldQuestStatus;
  statusLabel: string;
  distanceTiles: number;
  expiresOnDay: number;
  daysUntilExpiry: number;
  expiryLabel: string;
  threatPower: number;
  requiredSkill: number;
  requiredGoodId: TradeGoodId | null;
  requiredGoodLabel: string | null;
  requiredGoodQty: number;
  rewardSilver: number;
  rewardComponents: number;
  rewardGoodwill: number;
  rewardItemWeightKg: number;
  rewardPreview: string;
  assignedCaravanId: string | null;
  assignedCaravanStatus: CaravanStatus | null;
  assignedCaravanAtSite: boolean;
  recommendedColonistCount: number;
  recommendedAnimalIds: string[];
  recommendedAnimalLabels: string[];
  recommendedMeals: number;
  recommendedSilverFee: number;
  estimatedCargoKg: number;
  estimatedCapacityKg: number;
  estimatedOneWayDays: number;
  canDispatch: boolean;
  dispatchDisabledReason: string | null;
  canResolve: boolean;
  resolveDisabledReason: string | null;
}

export interface Wave63ActiveCaravanStripVm {
  id: string;
  name: string;
  questId: string | null;
  questTitle: string | null;
  status: CaravanStatus;
  statusLabel: string;
  colonistCount: number;
  animalIds: string[];
  packAnimalSummary: string;
  cargoWeightKg: number;
  carryCapacityKg: number;
  loadPct: number;
  mealsRemaining: number;
  daysOfFoodLeft: number;
  progressTiles: number;
  distanceTiles: number;
  tilesPerDay: number;
  returnEtaDays: number;
  etaLabel: string;
  healthPct: number;
  ambushesEncountered: number;
  rewardSilverCarried: number;
  rewardComponentsCarried: number;
  lowFoodWarning: boolean;
  canResolveNow: boolean;
}

export interface Wave63CaravanQuestsViewModel {
  day: number;
  persistedPresent: boolean;
  effectiveOutdoorTempC: number;
  effectiveOutdoorLightPct: number;
  hasActiveHazard: boolean;
  toxicFalloutActive: boolean;
  highestColonistToxicPct: number;
  exposedColonistsCount: number;
  hydroponicsProtectedCount: number;
  activeHazards: Wave63ClimateHazardBannerVm[];
  hazardShelterGuidance: string;
  availableMeals: number;
  availableSilver: number;
  livingCampAdults: number;
  availablePackAnimals: Wave63PackAnimalSummaryVm[];
  totalAvailableCarryKg: number;
  quests: Wave63WorldQuestCardVm[];
  openQuestCount: number;
  inProgressQuestCount: number;
  completedQuestCount: number;
  caravans: Wave63ActiveCaravanStripVm[];
  activeCaravanCount: number;
  maxActiveCaravans: number;
  factionGoodwill: number;
  headline: string;
  climateSummary: string;
  caravanQuestSummary: string;
  alerts: string[];
  recentChronicle: string[];
}

export interface Wave63DispatchCaravanOptions {
  questId: string;
  colonistCount?: number;
  animalIds?: readonly string[];
  mealsPacked?: number;
  silverFee?: number;
  cargoGoodId?: TradeGoodId | null;
  cargoGoodQty?: number;
  extraCargoKg?: number;
  name?: string;
}

export interface Wave63DispatchCaravanActionResult {
  ok: boolean;
  code:
    | 'ok'
    | 'campaign_ended'
    | 'quest_unavailable'
    | 'insufficient_colonists'
    | 'insufficient_resources'
    | 'over_capacity'
    | 'dispatch_rejected';
  caravanId: string;
  questId: string;
  mealsSpent: number;
  silverSpent: number;
  totalCargoKg: number;
  maxCarryCapacityKg: number;
  estimatedOneWayDays: number;
  persistedBytes: number;
  summary: string;
}

export interface Wave63ResolveQuestActionResult {
  ok: boolean;
  success: boolean;
  questId: string;
  questType: WorldQuestType;
  caravanId: string;
  caravanCombatPower: number;
  enemyThreatPower: number;
  rewardSilverLoaded: number;
  rewardComponentsLoaded: number;
  goodwillDelta: number;
  prisonerRescued: boolean;
  goodsDelivered: number;
  persistedBytes: number;
  summary: string;
}

function wave63Round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

function wave63Utf8ByteLength(text: string): number {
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

function wave63DeriveOutdoorBaseTemp(state: GameState | null | undefined): number {
  const biome = state?.biome;
  const season = state?.season;
  let temp = biome === 'desert' ? 30 : biome === 'tundra' ? 6 : DEFAULT_OUTDOOR_TEMP_C;
  if (season === 'winter') temp -= 10;
  else if (season === 'summer') temp += 6;
  return temp;
}

function cloneWave63AgriState(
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

function readWave63AgriState(state: GameState | null | undefined): {
  agri: AgriTamingCaravanState;
  persistedPresent: boolean;
  rawMeta: { ld?: number; hd?: number };
} {
  const safeDay = Math.max(1, Math.floor(wave50SafeNum(state?.day, 1)));
  const fallback = (): {
    agri: AgriTamingCaravanState;
    persistedPresent: boolean;
    rawMeta: { ld?: number; hd?: number };
  } => ({
    agri: createAgriTamingCaravanState({
      seed: wave50DeriveSeed(state ?? ({} as GameState)),
      day: safeDay,
      baseOutdoorTempC: wave63DeriveOutdoorBaseTemp(state),
    }),
    persistedPresent: false,
    rawMeta: {},
  });

  const host = state as StateWithWave63Agri | null | undefined;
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
          if (Array.isArray(rec.plots) && Array.isArray(rec.animals) && Array.isArray(rec.quests)) {
            return {
              agri: cloneWave63AgriState(rec as unknown as AgriTamingCaravanState),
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
    if (Array.isArray(obj.plots) && Array.isArray(obj.animals) && Array.isArray(obj.quests)) {
      return {
        agri: cloneWave63AgriState(obj as unknown as AgriTamingCaravanState),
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

function persistWave63AgriCompact(
  state: GameState,
  next: Readonly<AgriTamingCaravanState>,
  rawMeta: { ld?: number; hd?: number },
  opts: { keepCaravanId?: string; keepQuestId?: string } = {}
): number {
  const compact = JSON.parse(serializeAgriTamingForSave(next)) as Record<string, unknown>;
  if (typeof rawMeta.ld === 'number' && Number.isFinite(rawMeta.ld)) {
    compact.ld = Math.floor(rawMeta.ld);
  }
  if (typeof rawMeta.hd === 'number' && Number.isFinite(rawMeta.hd)) {
    compact.hd = Math.floor(rawMeta.hd);
  }

  const measure = (): number => wave63Utf8ByteLength(JSON.stringify(compact));
  let bytes = measure();

  // 1. Trim oldest chronicle entries first
  if (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.ch)) {
    const ch = compact.ch as unknown[];
    while (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && ch.length > 0) {
      ch.shift();
      bytes = measure();
    }
  }

  // 2. Drop closed quests not linked to an active caravan or protected target
  if (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.qs)) {
    const qs = compact.qs as unknown[][];
    const activeQuestIds = new Set<string>();
    if (Array.isArray(compact.cv)) {
      for (const row of compact.cv as unknown[][]) {
        if (typeof row[2] === 'string' && row[2].length > 0) activeQuestIds.add(row[2]);
      }
    }
    for (let i = qs.length - 1; i >= 0 && bytes > WAVE63_AGRI_MAX_PERSIST_BYTES; i -= 1) {
      const qid = String(qs[i]?.[0] ?? '');
      const statusIdx = Number(qs[i]?.[5] ?? 0);
      if (statusIdx >= 2 && qid !== opts.keepQuestId && !activeQuestIds.has(qid)) {
        qs.splice(i, 1);
        bytes = measure();
      }
    }
  }

  // 3. Drop returned/lost caravans not matching protected caravan
  if (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.cv)) {
    const cv = compact.cv as unknown[][];
    for (let i = cv.length - 1; i >= 0 && bytes > WAVE63_AGRI_MAX_PERSIST_BYTES; i -= 1) {
      const cid = String(cv[i]?.[0] ?? '');
      const statusIdx = Number(cv[i]?.[3] ?? 0);
      if (statusIdx >= 3 && cid !== opts.keepCaravanId) {
        cv.splice(i, 1);
        bytes = measure();
      }
    }
  }

  // 4. Trim zero-buildup colonist toxic entries first, then lowest buildup
  if (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.tx)) {
    const tx = compact.tx as unknown[][];
    while (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && tx.length > 0) {
      let dropIdx = tx.findIndex((r) => Number(r?.[2] ?? 0) <= 0);
      if (dropIdx < 0) dropIdx = 0;
      tx.splice(dropIdx, 1);
      bytes = measure();
    }
  }

  // 5. Shorten display strings gently while preserving plain English
  if (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES) {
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
  if (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.gr)) {
    const gr = compact.gr as unknown[];
    while (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && gr.length > 0) {
      gr.shift();
      bytes = measure();
    }
  }

  // 7. Extreme synthetic stress fallback: trim oldest non-protected quests, plots, then non-caravan animals
  if (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.qs)) {
    const qs = compact.qs as unknown[][];
    while (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && qs.length > 1) {
      const idx = qs.findIndex((r) => String(r?.[0] ?? '') !== opts.keepQuestId);
      if (idx < 0) break;
      qs.splice(idx, 1);
      bytes = measure();
    }
  }
  if (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.pl)) {
    const pl = compact.pl as unknown[][];
    while (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && pl.length > 1) {
      const idx = pl.findIndex((r) => Number(r?.[7] ?? 0) <= 0);
      pl.splice(idx >= 0 ? idx : 0, 1);
      bytes = measure();
    }
  }
  if (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && Array.isArray(compact.an)) {
    const an = compact.an as unknown[][];
    while (bytes > WAVE63_AGRI_MAX_PERSIST_BYTES && an.length > 1) {
      const idx = an.findIndex((r) => !r?.[12] || r[12] === 0);
      if (idx < 0) break;
      an.splice(idx, 1);
      bytes = measure();
    }
  }

  const host = state as StateWithWave63Agri;
  if (!host.livingExpansion || typeof host.livingExpansion !== 'object') {
    host.livingExpansion = {};
  }
  host.livingExpansion.rimworldAgri = compact;
  if ('wave63RimworldAgri' in host) {
    delete host.wave63RimworldAgri;
  }
  return bytes;
}

function getWave63LivingCampAdults(state: GameState | null | undefined): Pawn[] {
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

function computeWave63CaravanCargoWeightKg(cv: Readonly<WorldCaravan>): number {
  const mealKg = Math.max(0, cv.mealsRemaining) * MEAL_WEIGHT_KG;
  const goodKg =
    cv.cargoGoodId && cv.cargoGoodQty > 0
      ? cv.cargoGoodQty * TRADE_GOOD_CATALOG[cv.cargoGoodId].weightKg
      : 0;
  const silverKg = Math.max(0, cv.rewardSilverCarried) * SILVER_WEIGHT_KG;
  const compKg = Math.max(0, cv.rewardComponentsCarried) * COMPONENT_WEIGHT_KG;
  return wave63Round2(
    mealKg + goodKg + Math.max(0, cv.extraCargoKg) + silverKg + compKg + Math.max(0, cv.rewardItemWeightKg)
  );
}

function computeWave63QuestRewardPreview(quest: Readonly<WorldQuest>): string {
  const parts: string[] = [];
  if (quest.questType === 'prisoner_rescue') {
    parts.push('Captive Settler');
  }
  if (quest.rewardSilver > 0) {
    parts.push(`${quest.rewardSilver} Silver`);
  }
  if (quest.rewardComponents > 0) {
    parts.push(`${quest.rewardComponents} Components`);
  }
  if (quest.rewardGoodwill > 0) {
    parts.push(`+${quest.rewardGoodwill} Goodwill`);
  }
  if (quest.rewardItemWeightKg > 0 && parts.length === 0) {
    parts.push(`Salvage (${quest.rewardItemWeightKg} kg)`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Frontier Bounty';
}

function estimateWave63CaravanPlan(
  quest: Readonly<WorldQuest>,
  availablePackAnimals: ReadonlyArray<Readonly<ColonyAnimal>>,
  livingAdultsCount: number,
  agri: Readonly<AgriTamingCaravanState>,
  state: GameState | null | undefined,
  explicit?: Partial<Wave63DispatchCaravanOptions>
): {
  colonistCount: number;
  selectedAnimals: ColonyAnimal[];
  mealsPacked: number;
  silverFee: number;
  cargoGoodId: TradeGoodId | null;
  cargoGoodQty: number;
  extraCargoKg: number;
  cargoWeightKg: number;
  carryCapacityKg: number;
  tilesPerDay: number;
  estimatedOneWayDays: number;
  requiredGoodShortfall: string | null;
} {
  const defaultColonists =
    livingAdultsCount >= 3 ? 2 : Math.max(1, Math.min(1, livingAdultsCount));
  const colonistCount = Math.max(
    1,
    Math.floor(explicit?.colonistCount ?? defaultColonists)
  );

  // Choose pack animals: explicit IDs or best available pack/mount animals (Muffalo / Horse / Thrumbo first)
  let selectedAnimals: ColonyAnimal[];
  if (Array.isArray(explicit?.animalIds)) {
    selectedAnimals = explicit.animalIds
      .map((aid) => agri.animals.find((a) => a.id === aid))
      .filter((a): a is ColonyAnimal => Boolean(a));
  } else {
    const sorted = [...availablePackAnimals].sort((a, b) => {
      const sa = ANIMAL_SPECIES_CATALOG[a.speciesId];
      const sb = ANIMAL_SPECIES_CATALOG[b.speciesId];
      const scoreA = sa.packCarryKg + sa.caravanSpeedBonusPct * 1.5;
      const scoreB = sb.packCarryKg + sb.caravanSpeedBonusPct * 1.5;
      return scoreB - scoreA;
    });
    selectedAnimals = sorted.slice(0, 2);
  }

  // Estimate speed bonus from Horses / Thrumbos
  let speedBonusPct = 0;
  let mountsUsed = 0;
  const speedSorted = [...selectedAnimals].sort(
    (a, b) =>
      ANIMAL_SPECIES_CATALOG[b.speciesId].caravanSpeedBonusPct -
      ANIMAL_SPECIES_CATALOG[a.speciesId].caravanSpeedBonusPct
  );
  for (const a of speedSorted) {
    if (mountsUsed >= colonistCount) break;
    const bonus = ANIMAL_SPECIES_CATALOG[a.speciesId].caravanSpeedBonusPct;
    if (bonus > 0) {
      speedBonusPct += bonus / colonistCount;
      mountsUsed += 1;
    }
  }
  const tilesPerDay = wave63Round2(BASE_CARAVAN_TILES_PER_DAY * (1 + speedBonusPct / 100));
  const estimatedOneWayDays = Math.max(1, Math.ceil(quest.distanceTiles / tilesPerDay));

  const defaultMeals = Math.max(
    colonistCount * COLONIST_MEALS_PER_DAY * 2,
    Math.ceil(estimatedOneWayDays * 2 * colonistCount * COLONIST_MEALS_PER_DAY * 0.75)
  );
  const mealsPacked = Math.max(1, Math.floor(explicit?.mealsPacked ?? defaultMeals));
  const silverFee =
    explicit?.silverFee !== undefined
      ? Math.max(0, Math.floor(explicit.silverFee))
      : WAVE63_CARAVAN_SILVER_FEE;

  let cargoGoodId: TradeGoodId | null = null;
  let cargoGoodQty = 0;
  if (explicit?.cargoGoodId !== undefined) {
    cargoGoodId = explicit.cargoGoodId;
    cargoGoodQty = cargoGoodId ? Math.max(0, Math.floor(explicit.cargoGoodQty ?? 0)) : 0;
  } else if (quest.questType === 'trade_request' && quest.requiredGoodId && quest.requiredGoodQty > 0) {
    cargoGoodId = quest.requiredGoodId;
    cargoGoodQty = quest.requiredGoodQty;
  }

  let requiredGoodShortfall: string | null = null;
  if (cargoGoodId && cargoGoodQty > 0) {
    const res = state?.resources;
    const agriHave = Math.max(0, Math.floor(agri.stockpile[cargoGoodId] ?? 0));
    const gameHave =
      cargoGoodId === 'food'
        ? Math.max(0, Math.floor(wave50SafeNum(res?.raw_food, 0)))
        : cargoGoodId === 'herbal_medicine'
          ? Math.max(0, Math.floor(wave50SafeNum(res?.medicine, 0)))
          : cargoGoodId === 'devilstrand_cloth'
            ? Math.max(0, Math.floor(wave50SafeNum(state?.wardrobe?.cloth, 0)))
            : 0;
    const availableGood = Math.max(agriHave, gameHave);
    if (availableGood < cargoGoodQty) {
      requiredGoodShortfall = `Need ${cargoGoodQty} ${TRADE_GOOD_CATALOG[cargoGoodId].label} (${availableGood} on hand)`;
    }
  }

  const baseExtraKg = Math.max(0, Number(explicit?.extraCargoKg ?? 0) || 0);
  const silverFeeKg = silverFee * SILVER_WEIGHT_KG;
  const extraCargoKg = wave63Round2(baseExtraKg + silverFeeKg);
  const goodKg =
    cargoGoodId && cargoGoodQty > 0
      ? cargoGoodQty * TRADE_GOOD_CATALOG[cargoGoodId].weightKg
      : 0;
  const cargoWeightKg = wave63Round2(mealsPacked * MEAL_WEIGHT_KG + goodKg + extraCargoKg);
  const carryCapacityKg = computeCaravanCarryCapacityKg(colonistCount, selectedAnimals);

  return {
    colonistCount,
    selectedAnimals,
    mealsPacked,
    silverFee,
    cargoGoodId,
    cargoGoodQty,
    extraCargoKg,
    cargoWeightKg,
    carryCapacityKg,
    tilesPerDay,
    estimatedOneWayDays,
    requiredGoodShortfall,
  };
}

export function buildWave63CaravanQuestsViewModel(
  state: GameState
): Wave63CaravanQuestsViewModel {
  const { agri, persistedPresent } = readWave63AgriState(state);
  const day = Math.max(1, Math.floor(wave50SafeNum(state?.day, agri.day)));
  const env = computeEffectiveOutdoorEnvironment(agri.baseOutdoorTempC, agri.activeHazards);
  const digest = getAgriTamingCaravanDigest(agri);

  const availableMeals = Math.max(0, Math.floor(wave50SafeNum(state?.resources?.meal, 0)));
  const availableSilver = Math.max(0, Math.floor(wave50SafeNum(state?.resources?.silver, 0)));
  const campAdults = getWave63LivingCampAdults(state);
  const livingCampAdults = campAdults.length;

  const highestColonistToxicPct = agri.colonistToxics.reduce(
    (max, c) => Math.max(max, Math.round(c.toxicBuildupPct)),
    0
  );
  const exposedColonistsCount = agri.colonistToxics.filter((c) => c.outdoorExposed).length;
  const hydroponicsProtectedCount = agri.plots.filter(
    (p) => p.soilType === 'hydroponics_basin' && p.roofed && p.powered && p.sunLampActive
  ).length;

  const activeHazards: Wave63ClimateHazardBannerVm[] = agri.activeHazards
    .filter((h) => h.remainingDays > 0)
    .map((h) => {
      const spec = CLIMATE_HAZARD_CATALOG[h.id];
      const tempDeltaLabel =
        spec.tempDeltaC > 0
          ? `+${spec.tempDeltaC} C`
          : spec.tempDeltaC < 0
            ? `${spec.tempDeltaC} C`
            : '0 C';
      const warningParts: string[] = [];
      if (spec.outdoorToxicPerDay > 0) {
        warningParts.push(`+${spec.outdoorToxicPerDay}%/day outdoor toxic buildup`);
      }
      if (spec.killsOutdoorCrops) {
        warningParts.push('exposed outdoor crops dying');
      }
      if (spec.tempDeltaC !== 0) {
        warningParts.push(`outdoor temperature shift ${tempDeltaLabel} (now ${env.effectiveOutdoorTempC} C)`);
      }
      if (spec.outdoorLightPenaltyPct > 0) {
        warningParts.push(`-${spec.outdoorLightPenaltyPct}% outdoor sunlight (${env.effectiveOutdoorLightPct}% light)`);
      }
      if (spec.outdoorToxicPerDay > 0 && highestColonistToxicPct > 0) {
        warningParts.push(`peak settler toxic buildup ${highestColonistToxicPct}%`);
      }
      const hydroponicsGuidance =
        h.id === 'toxic_fallout'
          ? 'Keep settlers and animals under roofs; rely on powered Hydroponics Basins with Sun Lamps (280% fertility, weather-immune) until fallout clears.'
          : h.id === 'volcanic_winter'
            ? 'Dimmed ash skies slow open fields by 45%; powered indoor Hydroponics Basins with Sun Lamps maintain full 280% growth.'
            : h.id === 'cold_snap'
              ? 'Freezing gusts threaten exposed harvests; heated indoor Hydroponics Basins with Sun Lamps shield food output.'
              : 'Extreme outdoor heat stresses field plots and caravans; cooled indoor Hydroponics Basins preserve steady harvests.';
      return {
        id: h.id,
        label: spec.label,
        remainingDays: h.remainingDays,
        startedDay: h.startedDay,
        tempDeltaC: spec.tempDeltaC,
        tempDeltaLabel,
        outdoorLightPenaltyPct: spec.outdoorLightPenaltyPct,
        killsOutdoorCrops: spec.killsOutdoorCrops,
        outdoorToxicPerDay: spec.outdoorToxicPerDay,
        severity: h.id === 'toxic_fallout' || h.id === 'cold_snap' ? 'critical' : 'warning',
        warningLine: sanitizePlainEnglishLabel(warningParts.join(' · '), spec.description, 160),
        hydroponicsGuidance,
      };
    });

  const hazardShelterGuidance =
    activeHazards.length > 0
      ? activeHazards[0].hydroponicsGuidance
      : 'Skies are clear across the frontier. Powered Hydroponics Basins with Sun Lamps still provide 280% weather-immune shelter for emergencies.';

  const availableAnimalsRaw = agri.animals.filter((a) => a.onCaravanId === null && a.healthPct > 0);
  const availablePackAnimals: Wave63PackAnimalSummaryVm[] = availableAnimalsRaw.map((a) => {
    const sp = ANIMAL_SPECIES_CATALOG[a.speciesId];
    return {
      id: a.id,
      name: sanitizePlainEnglishLabel(a.name, sp.label, 22),
      speciesId: a.speciesId,
      speciesLabel: sp.label,
      packCarryKg: sp.packCarryKg,
      caravanSpeedBonusPct: sp.caravanSpeedBonusPct,
      combatPower: sp.combatPower,
      attackTrained: a.training.release_attack >= ANIMAL_TRAINING_CATALOG.release_attack.stepsRequired,
      onCaravanId: a.onCaravanId,
      available: a.onCaravanId === null && a.healthPct > 0,
    };
  });

  const totalAvailableCarryKg = computeCaravanCarryCapacityKg(
    Math.min(livingCampAdults, 2),
    availableAnimalsRaw.slice(0, 2)
  );

  const activeCaravansRaw = agri.caravans.filter(
    (c) => c.status === 'outbound' || c.status === 'at_site' || c.status === 'returning'
  );

  const caravans: Wave63ActiveCaravanStripVm[] = agri.caravans.map((cv) => {
    const attachedAnimals = agri.animals.filter((a) => cv.animalIds.includes(a.id));
    const carryCapacityKg = computeCaravanCarryCapacityKg(cv.colonistCount, attachedAnimals);
    const cargoWeightKg = computeWave63CaravanCargoWeightKg(cv);
    const loadPct = carryCapacityKg > 0 ? Math.min(100, Math.round((cargoWeightKg / carryCapacityKg) * 100)) : 0;

    const speciesCounts = new Map<string, number>();
    for (const a of attachedAnimals) {
      const lbl = ANIMAL_SPECIES_CATALOG[a.speciesId].label;
      speciesCounts.set(lbl, (speciesCounts.get(lbl) ?? 0) + 1);
    }
    const packAnimalSummary =
      speciesCounts.size > 0
        ? Array.from(speciesCounts.entries())
            .map(([lbl, cnt]) => (cnt > 1 ? `${cnt} ${lbl}s` : `1 ${lbl}`))
            .join(', ')
        : 'Foot Settlers Only';

    const dailyMeals = Math.max(1, cv.colonistCount * COLONIST_MEALS_PER_DAY);
    const daysOfFoodLeft = wave63Round2(cv.mealsRemaining / dailyMeals);
    const safeSpeed = Math.max(0.5, cv.tilesPerDay || BASE_CARAVAN_TILES_PER_DAY);
    const fullLegDays = Math.max(1, Math.ceil(cv.distanceTiles / safeSpeed));

    let returnEtaDays = 0;
    let etaLabel = CARAVAN_STATUS_LABELS[cv.status];
    if (cv.status === 'outbound') {
      const outLeft = Math.max(0, cv.distanceTiles - cv.progressTiles);
      const outDays = Math.max(1, Math.ceil(outLeft / safeSpeed));
      returnEtaDays = outDays + fullLegDays;
      etaLabel = `Site in ${outDays}d · Return ETA ${returnEtaDays}d`;
    } else if (cv.status === 'at_site') {
      returnEtaDays = fullLegDays;
      etaLabel = `At Destination · Return ETA ${returnEtaDays}d`;
    } else if (cv.status === 'returning') {
      const homeLeft = Math.max(0, cv.distanceTiles - cv.progressTiles);
      returnEtaDays = Math.max(1, Math.ceil(homeLeft / safeSpeed));
      etaLabel = `Returns Home in ${returnEtaDays}d`;
    }

    const linkedQuest = cv.questId ? agri.quests.find((q) => q.id === cv.questId) : null;
    return {
      id: cv.id,
      name: sanitizePlainEnglishLabel(cv.name, 'Frontier Caravan', 26),
      questId: cv.questId,
      questTitle: linkedQuest
        ? sanitizePlainEnglishLabel(linkedQuest.title, WORLD_QUEST_CATALOG[linkedQuest.questType].defaultTitle, 32)
        : null,
      status: cv.status,
      statusLabel: CARAVAN_STATUS_LABELS[cv.status],
      colonistCount: cv.colonistCount,
      animalIds: [...cv.animalIds],
      packAnimalSummary,
      cargoWeightKg,
      carryCapacityKg,
      loadPct,
      mealsRemaining: wave63Round2(cv.mealsRemaining),
      daysOfFoodLeft,
      progressTiles: wave63Round2(cv.progressTiles),
      distanceTiles: cv.distanceTiles,
      tilesPerDay: safeSpeed,
      returnEtaDays,
      etaLabel,
      healthPct: Math.round(cv.healthPct),
      ambushesEncountered: cv.ambushesEncountered,
      rewardSilverCarried: cv.rewardSilverCarried,
      rewardComponentsCarried: cv.rewardComponentsCarried,
      lowFoodWarning: cv.mealsRemaining <= dailyMeals && cv.status !== 'returned' && cv.status !== 'lost',
      canResolveNow:
        cv.status === 'at_site' &&
        Boolean(linkedQuest && linkedQuest.status === 'in_progress'),
    };
  });

  const quests: Wave63WorldQuestCardVm[] = agri.quests.map((q) => {
    const spec = WORLD_QUEST_CATALOG[q.questType];
    const daysUntilExpiry = q.expiresOnDay - day;
    const expiryLabel =
      q.status === 'completed'
        ? 'Completed'
        : q.status === 'failed'
          ? 'Failed'
          : q.status === 'expired' || daysUntilExpiry < 0
            ? 'Expired'
            : daysUntilExpiry === 0
              ? 'Expires Today'
              : `${daysUntilExpiry}d left`;

    const assignedCv = q.assignedCaravanId
      ? agri.caravans.find((c) => c.id === q.assignedCaravanId) ?? null
      : null;
    const plan = estimateWave63CaravanPlan(q, availableAnimalsRaw, livingCampAdults, agri, state);

    let dispatchDisabledReason: string | null = null;
    if (state?.gameOver || state?.victory) {
      dispatchDisabledReason = 'Campaign ended';
    } else if (q.status !== 'available') {
      dispatchDisabledReason = `Quest ${WORLD_QUEST_STATUS_LABELS[q.status]}`;
    } else if (day > q.expiresOnDay) {
      dispatchDisabledReason = 'Quest expired';
    } else if (agri.caravans.length >= MAX_ACTIVE_CARAVANS) {
      dispatchDisabledReason = `Max ${MAX_ACTIVE_CARAVANS} caravans active`;
    } else if (livingCampAdults < plan.colonistCount) {
      dispatchDisabledReason = `Need ${plan.colonistCount} healthy settlers`;
    } else if (availableMeals < plan.mealsPacked) {
      dispatchDisabledReason = `Need ${plan.mealsPacked} Meals (${availableMeals} on hand)`;
    } else if (availableSilver < plan.silverFee) {
      dispatchDisabledReason = `Need ${plan.silverFee} Silver (${availableSilver} on hand)`;
    } else if (plan.requiredGoodShortfall) {
      dispatchDisabledReason = plan.requiredGoodShortfall;
    } else if (plan.cargoWeightKg > plan.carryCapacityKg) {
      dispatchDisabledReason = `Overweight (${plan.cargoWeightKg}/${plan.carryCapacityKg} kg)`;
    }

    let resolveDisabledReason: string | null = null;
    if (state?.gameOver || state?.victory) {
      resolveDisabledReason = 'Campaign ended';
    } else if (q.status !== 'in_progress') {
      resolveDisabledReason = `Quest ${WORLD_QUEST_STATUS_LABELS[q.status]}`;
    } else if (!assignedCv) {
      resolveDisabledReason = 'No caravan assigned';
    } else if (assignedCv.status !== 'at_site') {
      resolveDisabledReason = `Caravan ${CARAVAN_STATUS_LABELS[assignedCv.status]}`;
    }

    return {
      id: q.id,
      questType: q.questType,
      typeLabel: spec.label,
      title: sanitizePlainEnglishLabel(q.title, spec.defaultTitle, 32),
      status: q.status,
      statusLabel: WORLD_QUEST_STATUS_LABELS[q.status],
      distanceTiles: q.distanceTiles,
      expiresOnDay: q.expiresOnDay,
      daysUntilExpiry,
      expiryLabel,
      threatPower: q.threatPower,
      requiredSkill: q.requiredSkill,
      requiredGoodId: q.requiredGoodId,
      requiredGoodLabel: q.requiredGoodId ? TRADE_GOOD_CATALOG[q.requiredGoodId].label : null,
      requiredGoodQty: q.requiredGoodQty,
      rewardSilver: q.rewardSilver,
      rewardComponents: q.rewardComponents,
      rewardGoodwill: q.rewardGoodwill,
      rewardItemWeightKg: q.rewardItemWeightKg,
      rewardPreview: computeWave63QuestRewardPreview(q),
      assignedCaravanId: q.assignedCaravanId,
      assignedCaravanStatus: assignedCv?.status ?? null,
      assignedCaravanAtSite: assignedCv?.status === 'at_site',
      recommendedColonistCount: plan.colonistCount,
      recommendedAnimalIds: plan.selectedAnimals.map((a) => a.id),
      recommendedAnimalLabels: plan.selectedAnimals.map(
        (a) => `${sanitizePlainEnglishLabel(a.name, ANIMAL_SPECIES_CATALOG[a.speciesId].label, 18)} (${ANIMAL_SPECIES_CATALOG[a.speciesId].label})`
      ),
      recommendedMeals: plan.mealsPacked,
      recommendedSilverFee: plan.silverFee,
      estimatedCargoKg: plan.cargoWeightKg,
      estimatedCapacityKg: plan.carryCapacityKg,
      estimatedOneWayDays: plan.estimatedOneWayDays,
      canDispatch: dispatchDisabledReason === null,
      dispatchDisabledReason,
      canResolve: resolveDisabledReason === null,
      resolveDisabledReason,
    };
  });

  const openQuestCount = quests.filter((q) => q.status === 'available').length;
  const inProgressQuestCount = quests.filter((q) => q.status === 'in_progress').length;
  const completedQuestCount = agri.totalQuestsCompleted;

  return {
    day,
    persistedPresent,
    effectiveOutdoorTempC: env.effectiveOutdoorTempC,
    effectiveOutdoorLightPct: env.effectiveOutdoorLightPct,
    hasActiveHazard: activeHazards.length > 0,
    toxicFalloutActive: env.toxicFalloutActive,
    highestColonistToxicPct,
    exposedColonistsCount,
    hydroponicsProtectedCount,
    activeHazards,
    hazardShelterGuidance,
    availableMeals,
    availableSilver,
    livingCampAdults,
    availablePackAnimals,
    totalAvailableCarryKg,
    quests,
    openQuestCount,
    inProgressQuestCount,
    completedQuestCount,
    caravans,
    activeCaravanCount: activeCaravansRaw.length,
    maxActiveCaravans: MAX_ACTIVE_CARAVANS,
    factionGoodwill: agri.factionGoodwill,
    headline: sanitizePlainEnglishLabel(digest.headline, 'Pack-Animal Caravans & Frontier Quests', 120),
    climateSummary: sanitizePlainEnglishLabel(digest.climateSummary, 'Clear skies across the frontier.', 140),
    caravanQuestSummary: sanitizePlainEnglishLabel(digest.caravanQuestSummary, 'No caravans active.', 140),
    alerts: digest.alerts.map((line) => sanitizePlainEnglishLabel(line, 'Frontier alert.', 140)),
    recentChronicle: digest.recentChronicle.map((line) =>
      sanitizePlainEnglishLabel(line, 'Frontier dispatch.', 120)
    ),
  };
}

export function executeWave63DispatchCaravan(
  state: GameState,
  opts: Wave63DispatchCaravanOptions
): Wave63DispatchCaravanActionResult {
  const fail = (
    code: Wave63DispatchCaravanActionResult['code'],
    summary: string,
    totalCargoKg = 0,
    maxCarryCapacityKg = 0
  ): Wave63DispatchCaravanActionResult => ({
    ok: false,
    code,
    caravanId: '',
    questId: opts?.questId ?? '',
    mealsSpent: 0,
    silverSpent: 0,
    totalCargoKg,
    maxCarryCapacityKg,
    estimatedOneWayDays: 0,
    persistedBytes: 0,
    summary: sanitizePlainEnglishLabel(summary, 'Caravan dispatch blocked.', 160),
  });

  if (!state || state.gameOver || state.victory) {
    return fail('campaign_ended', 'Cannot dispatch a pack caravan after the campaign has ended.');
  }

  const { agri, rawMeta } = readWave63AgriState(state);
  const working = cloneWave63AgriState(agri);
  const safeDay = Math.max(1, Math.floor(wave50SafeNum(state.day, working.day)));
  working.day = Math.max(working.day, safeDay);

  const quest = working.quests.find((q) => q.id === opts?.questId);
  if (!quest || quest.status !== 'available' || working.day > quest.expiresOnDay) {
    return fail(
      'quest_unavailable',
      quest
        ? `Quest ${sanitizePlainEnglishLabel(quest.title, 'World Quest', 32)} is no longer open for dispatch.`
        : 'Target world quest was not found.'
    );
  }

  const campAdults = getWave63LivingCampAdults(state);
  const availableAnimals = working.animals.filter((a) => a.onCaravanId === null && a.healthPct > 0);
  const plan = estimateWave63CaravanPlan(quest, availableAnimals, campAdults.length, working, state, opts);

  if (campAdults.length < plan.colonistCount) {
    return fail(
      'insufficient_colonists',
      `Dispatching this caravan requires ${plan.colonistCount} healthy adult settlers (${campAdults.length} available).`
    );
  }

  const availableMeals = Math.max(0, Math.floor(wave50SafeNum(state.resources?.meal, 0)));
  const availableSilver = Math.max(0, Math.floor(wave50SafeNum(state.resources?.silver, 0)));

  if (availableMeals < plan.mealsPacked) {
    return fail(
      'insufficient_resources',
      `Caravan requires ${plan.mealsPacked} trail Meals (only ${availableMeals} in colony pantry).`,
      plan.cargoWeightKg,
      plan.carryCapacityKg
    );
  }
  if (availableSilver < plan.silverFee) {
    return fail(
      'insufficient_resources',
      `Caravan charter requires ${plan.silverFee} Silver (only ${availableSilver} in colony treasury).`,
      plan.cargoWeightKg,
      plan.carryCapacityKg
    );
  }

  // Sync colony supply pools onto cloned agri state (atomic: state.resources untouched until dispatch succeeds!)
  working.stockpile.food = availableMeals;
  let drawFromGameResource: 'raw_food' | 'medicine' | 'cloth' | null = null;
  if (plan.cargoGoodId && plan.cargoGoodQty > 0) {
    const agriHave = Math.max(0, Math.floor(working.stockpile[plan.cargoGoodId] ?? 0));
    if (agriHave < plan.cargoGoodQty) {
      if (
        plan.cargoGoodId === 'food' &&
        Math.floor(wave50SafeNum(state.resources?.raw_food, 0)) >= plan.cargoGoodQty
      ) {
        working.stockpile.food = Math.max(
          working.stockpile.food,
          plan.mealsPacked + plan.cargoGoodQty
        );
        drawFromGameResource = 'raw_food';
      } else if (
        plan.cargoGoodId === 'herbal_medicine' &&
        Math.floor(wave50SafeNum(state.resources?.medicine, 0)) >= plan.cargoGoodQty
      ) {
        working.stockpile.herbal_medicine = Math.floor(wave50SafeNum(state.resources?.medicine, 0));
        drawFromGameResource = 'medicine';
      } else if (
        plan.cargoGoodId === 'devilstrand_cloth' &&
        Math.floor(wave50SafeNum(state.wardrobe?.cloth, 0)) >= plan.cargoGoodQty
      ) {
        working.stockpile.devilstrand_cloth = Math.floor(wave50SafeNum(state.wardrobe?.cloth, 0));
        drawFromGameResource = 'cloth';
      }
    }
  }

  // Compute deterministic escort skills & combat power from real camp settlers
  const escort = campAdults.slice(0, plan.colonistCount);
  const colonistCombatPower = escort.reduce(
    (sum, p) =>
      sum +
      32 +
      Math.max(p.skills?.shooting ?? 0, p.skills?.melee ?? 0) * 6 +
      (p.weapon && p.weapon !== 'fists' ? 14 : 0),
    0
  );
  const socialSkill = escort.reduce(
    (best, p) => Math.max(best, Math.round(p.skills?.intellectual ?? 4)),
    4
  );
  const breachSkill = escort.reduce(
    (best, p) =>
      Math.max(best, Math.round(p.skills?.intellectual ?? 4), Math.round(p.skills?.construction ?? 4)),
    4
  );
  const plantsSkill = escort.reduce(
    (best, p) => Math.max(best, Math.round(p.skills?.growing ?? 4)),
    4
  );

  const caravanId = `cv-${working.day}-${working.seq + working.caravans.length + 1}`;
  const requestedAnimalIds = Array.isArray(opts.animalIds)
    ? [...opts.animalIds]
    : plan.selectedAnimals.map((a) => a.id);

  const dispatchRes = dispatchWorldCaravan(working, {
    id: caravanId,
    name: opts.name,
    questId: quest.id,
    colonistCount: plan.colonistCount,
    colonistCombatPower,
    socialSkill,
    breachSkill,
    plantsSkill,
    animalIds: requestedAnimalIds,
    mealsPacked: plan.mealsPacked,
    cargoGoodId: plan.cargoGoodId,
    cargoGoodQty: plan.cargoGoodQty,
    extraCargoKg: plan.extraCargoKg,
    biomeForageEfficiency: state.biome === 'tundra' ? 0.2 : state.biome === 'desert' ? 0.3 : 0.65,
    useColonyStockpile: true,
  });

  if (!dispatchRes.result.ok) {
    const overCap = dispatchRes.result.totalCargoKg > dispatchRes.result.maxCarryCapacityKg;
    return fail(
      overCap ? 'over_capacity' : 'dispatch_rejected',
      dispatchRes.result.summary,
      dispatchRes.result.totalCargoKg,
      dispatchRes.result.maxCarryCapacityKg
    );
  }

  // Atomic commit: deduct real Meals, Silver & any drawn colony goods, then persist <= 900 B compact wire
  state.resources.meal = Math.max(0, availableMeals - plan.mealsPacked);
  state.resources.silver = Math.max(0, availableSilver - plan.silverFee);
  if (drawFromGameResource === 'raw_food' && plan.cargoGoodQty > 0) {
    state.resources.raw_food = Math.max(
      0,
      Math.floor(wave50SafeNum(state.resources.raw_food, 0)) - plan.cargoGoodQty
    );
  } else if (drawFromGameResource === 'medicine' && plan.cargoGoodQty > 0) {
    state.resources.medicine = Math.max(
      0,
      Math.floor(wave50SafeNum(state.resources.medicine, 0)) - plan.cargoGoodQty
    );
  } else if (drawFromGameResource === 'cloth' && state.wardrobe && plan.cargoGoodQty > 0) {
    state.wardrobe.cloth = Math.max(
      0,
      Math.floor(wave50SafeNum(state.wardrobe.cloth, 0)) - plan.cargoGoodQty
    );
  }

  const persistedBytes = persistWave63AgriCompact(state, dispatchRes.state, rawMeta, {
    keepCaravanId: dispatchRes.result.caravanId,
    keepQuestId: quest.id,
  });

  const cleanSummary = sanitizePlainEnglishLabel(
    `${dispatchRes.result.summary} Spent ${plan.mealsPacked} Meals and ${plan.silverFee} Silver.`,
    'Pack-animal caravan dispatched.',
    180
  );
  recordGrandAtlasChronicle(state, null, 'Pack Caravan Dispatched', cleanSummary, 'good');

  return {
    ok: true,
    code: 'ok',
    caravanId: dispatchRes.result.caravanId,
    questId: quest.id,
    mealsSpent: plan.mealsPacked,
    silverSpent: plan.silverFee,
    totalCargoKg: dispatchRes.result.totalCargoKg,
    maxCarryCapacityKg: dispatchRes.result.maxCarryCapacityKg,
    estimatedOneWayDays: dispatchRes.result.estimatedOneWayDays,
    persistedBytes,
    summary: cleanSummary,
  };
}

export function executeWave63ResolveQuest(
  state: GameState,
  questId: string
): Wave63ResolveQuestActionResult {
  const fail = (
    questType: WorldQuestType,
    caravanId: string,
    summary: string
  ): Wave63ResolveQuestActionResult => ({
    ok: false,
    success: false,
    questId,
    questType,
    caravanId,
    caravanCombatPower: 0,
    enemyThreatPower: 0,
    rewardSilverLoaded: 0,
    rewardComponentsLoaded: 0,
    goodwillDelta: 0,
    prisonerRescued: false,
    goodsDelivered: 0,
    persistedBytes: 0,
    summary: sanitizePlainEnglishLabel(summary, 'World quest could not be resolved.', 160),
  });

  if (!state || state.gameOver || state.victory) {
    return fail('item_stash', '', 'Cannot resolve world quests after the campaign has ended.');
  }

  const { agri, rawMeta } = readWave63AgriState(state);
  const res = resolveWorldQuest(agri, { questId });
  if (!res.result.ok) {
    return fail(res.result.questType, res.result.caravanId, res.result.summary);
  }

  const persistedBytes = persistWave63AgriCompact(state, res.state, rawMeta, {
    keepCaravanId: res.result.caravanId,
    keepQuestId: questId,
  });

  const cleanSummary = sanitizePlainEnglishLabel(
    res.result.summary,
    res.result.success ? 'Frontier quest completed.' : 'Frontier quest failed.',
    180
  );
  recordGrandAtlasChronicle(
    state,
    null,
    res.result.success ? 'Frontier Quest Resolved' : 'Frontier Quest Repelled',
    cleanSummary,
    res.result.success ? 'good' : 'danger'
  );

  return {
    ok: true,
    success: res.result.success,
    questId: res.result.questId,
    questType: res.result.questType,
    caravanId: res.result.caravanId,
    caravanCombatPower: res.result.caravanCombatPower,
    enemyThreatPower: res.result.enemyThreatPower,
    rewardSilverLoaded: res.result.rewardSilverLoaded,
    rewardComponentsLoaded: res.result.rewardComponentsLoaded,
    goodwillDelta: res.result.goodwillDelta,
    prisonerRescued: res.result.prisonerRescued,
    goodsDelivered: res.result.goodsDelivered,
    persistedBytes,
    summary: cleanSummary,
  };
}

export const WorldModal: React.FC<WorldModalProps> = ({
  state,
  initialTab = 'atlas',
  onClose,
  onMutate,
  onPlans,
  onMigrateEcho,
  onEnterExoplanetWorld,
  initialPendingLaunchManifest = null,
  autoEnterOnLaunch = false,
}) => {
  const scrollBody = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const hasUrgentExpeditionDilemma = (state.activeExpeditions ?? []).some(
    (e) => e.status === 'dilemma'
  );
  const resolveLandingTab = (requested: WorldTab): WorldTab =>
    resolveWorldModalLandingTab(requested, hasUrgentExpeditionDilemma);
  const [tab, setTab] = useState<WorldTab>(() => resolveLandingTab(initialTab));
  const [selectedAtlasRegionId, setSelectedAtlasRegionId] = useState<string | null>(null);
  const [selectedAtlasSettlementId, setSelectedAtlasSettlementId] = useState<string | null>(null);
  const [raidSquadIds, setRaidSquadIds] = useState<string[]>([]);
  const [raidTravelMode, setRaidTravelMode] = useState<RaidTravelMode>('foot_caravan');
  const [shadowTargetFactionId, setShadowTargetFactionId] = useState<string | null>(null);
  const [atlasFeedback, setAtlasFeedback] = useState<{
    tone: 'good' | 'warn' | 'info';
    text: string;
  } | null>(null);
  const [showingTacticalAssault, setShowingTacticalAssault] = useState<boolean>(() => {
    const persisted = (state as StateWithGrandAtlas).grandWorldAtlas;
    return Boolean(
      persisted?.mapSwitch?.activeView === 'tactical_assault' &&
        persisted?.mapSwitch?.activeAssault &&
        !persisted.mapSwitch.activeAssault.extracted
    );
  });
  const [atlasTick, setAtlasTick] = useState(0);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(() => {
    const nodes = state.worldNodes ?? [];
    const owed = nodes.find((n) => n.id === 'owed_life_kin' && n.discovered);
    if (owed) return owed.id;
    return nodes.find((n) => n.discovered && !n.resolved)?.id ?? nodes.find((n) => n.discovered)?.id ?? null;
  });
  const [selectedSquadIds, setSelectedSquadIds] = useState<string[]>([]);
  const [dilemmaFeedback, setDilemmaFeedback] = useState<string | null>(null);
  const [relicFeedback, setRelicFeedback] = useState<string | null>(null);
  const [owedFeedback, setOwedFeedback] = useState<string | null>(null);
  const [proposalFeedback, setProposalFeedback] = useState('');

  // Time-lapse player state
  const [frameIdx, setFrameIdx] = useState(0);
  const [playingTimelapse, setPlayingTimelapse] = useState(false);
  const timelapseCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Echo Network migration wizard state
  const [echoColonyName, setEchoColonyName] = useState(() => `${state.colonyName} II`);
  const [echoTargetBiome, setEchoTargetBiome] = useState<BiomeType>(() => getNextBiome(state.biome));
  const [echoVeteranIds, setEchoVeteranIds] = useState<string[]>(() =>
    state.pawns
      .filter(p => !veteranBlock(state,p))
      .slice(0, 3)
      .map((p) => p.id)
  );
  const [confirmEchoMigrate, setConfirmEchoMigrate] = useState(false);

  useEffect(() => {
    setTab(resolveLandingTab(initialTab));
  }, [initialTab]);

  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (scrollBody.current) scrollBody.current.scrollTop = 0;
  }, [tab]);

  const worldNodes: WorldNode[] = useMemo(
    () => (state.worldNodes && state.worldNodes.length > 0 ? state.worldNodes : createWorldNodes(state.echoColonies)),
    [state.worldNodes, state.echoColonies]
  );

  const factions: FactionState[] = useMemo(
    () => (state.factions && state.factions.length > 0 ? state.factions : createInitialFactions(state.echoColonies)),
    [state.factions, state.echoColonies]
  );

  const activeExpeditions: Expedition[] = state.activeExpeditions ?? [];
  const dilemmaExpeditions = activeExpeditions.filter((e) => e.status === 'dilemma');
  const mysteryChainsSummary = buildMysteryChainsSummary(state);
  const autoScoutingSummary = buildAutoScoutingHudSummary(state);
  const worldTradePulse = buildWorldTradePulseSummary(state);
  const frontierRelicsVm = buildFrontierRelicsUiViewModel(state);
  const frontlineWireVm = buildFrontlineWireUiViewModel(state);

  const handleInstallFrontierRelic = (relicId: FrontierRelicId) => {
    const res = installFrontierRelicAction(state, relicId);
    setRelicFeedback(res.message);
    if (res.ok) {
      onMutate();
    }
  };

  const focusMysteryNode = (nodeId: string | null) => {
    if (!nodeId) return;
    if (!worldNodes.some((n) => n.id === nodeId)) return;
    setSelectedNodeId(nodeId);
    if (scrollBody.current) {
      scrollBody.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Launching mutates the pawns in place while the map stays open.
  const availableColonists = state.pawns.filter((pawn) => availableForAssignment(state, pawn));

  const livingColonists = residents(state);

  // Keep selected squad pruned to currently available colonists
  const validSquadIds = useMemo(
    () => selectedSquadIds.filter((id) => availableColonists.some((p) => p.id === id)),
    [selectedSquadIds, availableColonists]
  );

  const selectedNode = useMemo(
    () => worldNodes.find((n) => n.id === selectedNodeId) ?? null,
    [worldNodes, selectedNodeId]
  );

  const selectedEcho = useMemo(
    () => (selectedNode?.kind === 'echo_city' ? findEchoForNode(state, selectedNode) ?? null : null),
    [selectedNode, state]
  );

  const selectedNodeDepleted = useMemo(
    () => (selectedNode ? isNodeDepleted(selectedNode, state) : false),
    [selectedNode, state]
  );

  const kin = state.care?.kin;
  const mission = state.owedLifeArc;
  const kinReport = kin && mission && kin.arc===mission.id && kin.owner===mission.savedId &&
    ['quest_offered','promised','delayed'].includes(mission.stage) && kin.report &&
    state.worldNodes?.some(n=>n.id===mission.nodeId && n.discovered && !n.resolved)
      ? <div className="rounded-xl border border-[#69C1AE]/40 bg-[#143431] p-3 text-sm break-words">
          <strong className="block text-[#97E3CC]">{mission.savedName} · {kin.report.method==='trader'?'Caravan contact':'Route checked'}</strong>
          <span className="text-[#F1EDE2]">{kin.report.text}</span>
        </div>
      : null;

  const watchGuard = state.campLife?.arc?.watchBonus ? state.campLife.arc.guard : undefined;
  const watchTrip = !!watchGuard && validSquadIds.includes(watchGuard);
  const selectedTravelEst = selectedNode ? getExpeditionTravelEstimate(selectedNode.distanceDays, watchTrip) : null;

  const dispatchBriefing = useMemo(
    () =>
      selectedNode
        ? getExpeditionBriefingSummary(state, selectedNode.id, validSquadIds)
        : null,
    [state, selectedNode, validSquadIds]
  );

  // Echo Migration Preview (Who Leaves vs Who Stays + Predicted Leader)
  const validEchoVeteranIds = useMemo(
    () => echoVeteranIds.filter((id) => livingColonists.some((p) => p.id === id && !veteranBlock(state,p))).slice(0, 3),
    [echoVeteranIds, livingColonists]
  );
  const leavingVeterans = useMemo(
    () => livingColonists.filter((p) => validEchoVeteranIds.includes(p.id)),
    [livingColonists, validEchoVeteranIds]
  );
  const migrationHold=migrationBlock(state,validEchoVeteranIds);
  const arrivalCare=leavingVeterans.reduce((n,p)=>n+veteranMedicine(p),0);
  const stayingColonists = useMemo(
    () => livingColonists.filter((p) => !validEchoVeteranIds.includes(p.id)),
    [livingColonists, validEchoVeteranIds]
  );
  const predictedEchoLeader = useMemo(() => {
    if (stayingColonists.length === 0) return null;
    const mayorStaying = stayingColonists.find((p) => p.id === state.mayorId);
    if (mayorStaying) return mayorStaying;
    return [...stayingColonists].sort((a, b) => {
      const scoreA =
        a.skills.intellectual * 5 +
        (a.social ?? 50) * 0.5 +
        (a.trait === 'Kind' || a.trait === 'Socialite' ? 15 : 0);
      const scoreB =
        b.skills.intellectual * 5 +
        (b.social ?? 50) * 0.5 +
        (b.trait === 'Kind' || b.trait === 'Socialite' ? 15 : 0);
      return scoreB - scoreA;
    })[0];
  }, [stayingColonists, state.mayorId]);

  // Doctor Warning calculation
  const healthyDoctorsAtCamp = useMemo(
    () => availableColonists.filter(isActiveDoctor),
    [availableColonists]
  );
  const selectedDoctorsCount = useMemo(
    () => healthyDoctorsAtCamp.filter((p) => validSquadIds.includes(p.id)).length,
    [healthyDoctorsAtCamp, validSquadIds]
  );
  const leavesNoDoctorAtHome =
    validSquadIds.length > 0 &&
    healthyDoctorsAtCamp.length > 0 &&
    healthyDoctorsAtCamp.length - selectedDoctorsCount <= 0;

  const nodeActiveExpedition = selectedNode
    ? activeExpeditions.find((e) => e.nodeId === selectedNode.id)
    : undefined;

  const { mayor:mayorPawn, steward, history, last } = leadership(state);
  const suggestionPawn = livingColonists.find(p => p.id === state.pendingSuggestion?.pawnId);

  // Time-lapse frames (include live preview frame if none captured yet)
  const timelapseFrames = useMemo(() => {
    const saved = state.timelapseFrames ?? [];
    if (saved.length > 0) return saved;
    return [{ day: state.day, cells: buildLiveSnapshotCells(state) }];
  }, [state]);

  const safeFrameIdx = Math.min(frameIdx, Math.max(0, timelapseFrames.length - 1));

  // 6-second playback timer for Time-Lapse
  useEffect(() => {
    if (!playingTimelapse || tab !== 'legacy') return;
    if (timelapseFrames.length <= 1) {
      setPlayingTimelapse(false);
      return;
    }
    const intervalMs = Math.max(110, Math.round(6000 / timelapseFrames.length));
    const timer = window.setInterval(() => {
      setFrameIdx((prev) => {
        if (prev + 1 >= timelapseFrames.length) {
          setPlayingTimelapse(false);
          return timelapseFrames.length - 1;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [playingTimelapse, tab, timelapseFrames.length]);

  // Draw Time-Lapse canvas
  useEffect(() => {
    if (tab !== 'legacy') return;
    const canvas = timelapseCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frame = timelapseFrames[safeFrameIdx];
    const cols = Math.floor(state.width / 2) || 27;
    const rows = Math.floor(state.height / 2) || 18;
    const cellW = canvas.width / cols;
    const cellH = canvas.height / rows;

    ctx.fillStyle = '#11191C';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (!frame) return;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const ch = frame.cells[y * cols + x] ?? 'g';
        ctx.fillStyle = TIMELAPSE_COLORS[ch] ?? '#1D2D2B';
        ctx.fillRect(x * cellW, y * cellH, Math.ceil(cellW), Math.ceil(cellH));
      }
    }
    // Subtle tactical grid overlay
    ctx.strokeStyle = 'rgba(17, 25, 28, 0.25)';
    ctx.lineWidth = 0.6;
    for (let x = 0; x <= cols; x += 3) {
      ctx.beginPath();
      ctx.moveTo(x * cellW, 0);
      ctx.lineTo(x * cellW, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= rows; y += 3) {
      ctx.beginPath();
      ctx.moveTo(0, y * cellH);
      ctx.lineTo(canvas.width, y * cellH);
      ctx.stroke();
    }
  }, [tab, timelapseFrames, safeFrameIdx, state.width, state.height]);

  const toggleSquadPawn = (id: string) => {
    setSelectedSquadIds((prev) => {
      const clean = prev.filter((x) => availableColonists.some((c) => c.id === x));
      if (clean.includes(id)) return clean.filter((x) => x !== id);
      if (clean.length >= 3) return [...clean.slice(1), id];
      return [...clean, id];
    });
  };

  const toggleEchoVeteran = (id: string) => {
    setEchoVeteranIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const handleLaunchExpedition = () => {
    if (!selectedNode || selectedNodeDepleted || validSquadIds.length === 0) return;
    const ok = sendWorldExpedition(state, selectedNode.id, validSquadIds);
    if (ok) {
      setSelectedSquadIds([]);
      setDilemmaFeedback(null);
      if (scrollBody.current) scrollBody.current.scrollTop = 0;
      onMutate();
    }
  };

  const handleResolveDilemma = (expId: string, choiceId: string) => {
    const result = chooseExpeditionOption(state, expId, choiceId);
    if (result) {
      setDilemmaFeedback(result);
      onMutate();
    }
  };

  const handleOwedLifeDecision = (choice: 'promise' | 'delay' | 'decline') => {
    const msg = resolveOwedLifeOffer(state, choice);
    setOwedFeedback(msg);
    if (choice === 'promise') {
      setSelectedNodeId('owed_life_kin');
    }
    onMutate();
  };

  const handleEchoMigrate = () => {
    if(migrationHold)return;
    const nextState = startEchoWorldMigration(
      state,
      echoColonyName.trim() || `${state.colonyName} II`,
      validEchoVeteranIds,
      echoTargetBiome
    );
    if(nextState!==state)onMigrateEcho(nextState);
  };

  const [orbitalConfirmArmed, setOrbitalConfirmArmed] = useState(false);
  const [geoFeedback, setGeoFeedback] = useState<string | null>(null);
  const [factionFeedback, setFactionFeedback] = useState<string | null>(null);
  const [echoDynastyFeedback, setEchoDynastyFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [diplomacyTick, setDiplomacyTick] = useState(0);
  const geopoliticsVm = useMemo(() => buildWorldGeopoliticsViewModel(state), [state, diplomacyTick]);
  const diplomacyVm = useMemo(() => buildInteractiveDiplomacyViewModel(state), [state, diplomacyTick]);
  const echoDynastyVm = useMemo(() => buildEchoDynastySummary(state), [state, diplomacyTick]);
  const factionDiplomacyVm = useMemo(
    () => buildFactionDiplomacyActionsViewModel(state),
    [state, diplomacyTick]
  );

  const handleEchoDynastyProposal = (
    cityId: string,
    proposal: EchoCityProposalKind
  ) => {
    const res = negotiateEchoCityTreaty(state, cityId, proposal);
    setEchoDynastyFeedback({ ok: res.ok, text: res.message });
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const echoStanceBadgeClass = (stance: EchoCityStance): string => {
    if (stance === 'ally') {
      return 'bg-[#71BD88]/20 border-[#71BD88]/55 text-[#9BDFAC]';
    }
    if (stance === 'trade_partner') {
      return 'bg-[#65B5CE]/20 border-[#65B5CE]/55 text-[#A1DCEB]';
    }
    if (stance === 'rival') {
      return 'bg-[#E8AD55]/20 border-[#E8AD55]/55 text-[#FFCA80]';
    }
    return 'bg-[#E56358]/20 border-[#E56358]/55 text-[#F08076]';
  };

  const handleSurveyPreLandingHistory = () => {
    const history = generatePreLandingWorldHistory(state, state.mapSeed ?? 7001);
    setGeoFeedback(
      `Regional chronicle surveyed (${history.eraSpanYears}-year span, ${history.figures.length} historical figures).`
    );
    setDiplomacyTick((t) => t + 1);
    onMutate();
  };

  const handleSurveyHistfigs = () => {
    const { histfigs, corridors } = ensureDynamicHistfigsAndCorridors(state);
    setGeoFeedback(
      `Regional intelligence updated: tracking ${histfigs.length} living historical figures across ${corridors.length} corridors.`
    );
    setDiplomacyTick((t) => t + 1);
    onMutate();
  };

  const handleSendDiplomaticGift = (
    factionId: FactionId,
    resource: DiplomaticGiftResource,
    qty: number
  ) => {
    const res = dispatchDiplomaticGift(state, factionId, resource, qty);
    setFactionFeedback(res.message);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleRequestAlliedAid = (factionId: FactionId) => {
    const res = requestAlliedAid(state, factionId);
    setFactionFeedback(res.message);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleRequestFavor = (factionId: FactionId, favorKind: FactionFavorKind) => {
    const res = requestFactionFavorAction(state, factionId, favorKind);
    setFactionFeedback(res.effectSummary);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleRespondDemand = (
    factionId: FactionId,
    demand: FactionDemandSpec,
    accept: boolean,
    demandId?: string
  ) => {
    const res = respondFactionDemandAction(state, factionId, demand, accept, demandId);
    setFactionFeedback(res.summary);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleGenerateCommission = (preferredFactionId?: string) => {
    const res = generateCommissionAction(state, preferredFactionId);
    setFactionFeedback(res.message);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleFulfillCommission = (commissionId: string) => {
    const res = fulfillCommissionAction(state, commissionId);
    setFactionFeedback(res.message);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleOrbitalGateDecision = (action: 'launch_now' | 'hold_launch' | 'scrub_and_stay') => {
    if (!orbitalConfirmArmed) return;
    const res = authorizeOrbitalLaunch(state, {
      action,
      authorizedByPlayer: true,
      playerConfirmed: true,
      reason:
        action === 'launch_now'
          ? 'Player confirmed final orbital launch gate in World Modal.'
          : action === 'hold_launch'
            ? 'Player placed orbital vehicle on pad hold.'
            : 'Player chose to scrub orbital flight and remain on the frontier.',
    });
    setGeoFeedback(res.summary);
    setOrbitalConfirmArmed(false);
    setDiplomacyTick((t) => t + 1);
    onMutate();
  };

  const handleBeginStayProsper = () => {
    const res = startStayAndProsperPath(state);
    setGeoFeedback(
      res.ok
        ? 'Stay & Prosper charter initiated. Resolve the three frontier charter dilemmas to lock in your permanent home.'
        : `Stay & Prosper charter could not start (${res.reason ?? 'requirements pending'}).`
    );
    setDiplomacyTick((t) => t + 1);
    onMutate();
  };

  const grandAtlasVm = useMemo(
    () =>
      buildGrandAtlasUiViewModel(state, {
        selectedRegionId: selectedAtlasRegionId,
        selectedSettlementId: selectedAtlasSettlementId,
        selectedSquadIds: raidSquadIds,
        travelMode: raidTravelMode,
        shadowTargetFactionId,
      }),
    [
      state,
      selectedAtlasRegionId,
      selectedAtlasSettlementId,
      raidSquadIds,
      raidTravelMode,
      shadowTargetFactionId,
      atlasTick,
      diplomacyTick,
    ]
  );

  const toggleRaidSquadMember = (pawnId: string) => {
    setRaidSquadIds((prev) => {
      const base = prev.length > 0 ? prev : grandAtlasVm.selectedSquadIds;
      const clean = base.filter((id) => grandAtlasVm.eligibleRaiders.some((r) => r.id === id));
      if (clean.includes(pawnId)) {
        return clean.length > 1 ? clean.filter((id) => id !== pawnId) : clean;
      }
      if (clean.length >= MAX_STRIKE_FORCE_SIZE) {
        return [...clean.slice(1), pawnId];
      }
      return [...clean, pawnId];
    });
  };

  const handleGrandAtlasSelectRegion = (regionId: string) => {
    setSelectedAtlasRegionId(regionId);
    const regionTarget =
      grandAtlasVm.rivalSettlements.find((st) => st.regionId === regionId && st.canRaid) ??
      grandAtlasVm.rivalSettlements.find((st) => st.regionId === regionId);
    if (regionTarget) {
      setSelectedAtlasSettlementId(regionTarget.id);
      if (grandAtlasVm.shadowOps.targets.some((t) => t.factionId === regionTarget.factionId)) {
        setShadowTargetFactionId(regionTarget.factionId);
      }
    }
  };

  const handleGrandAtlasSelectSettlement = (settlementId: string, regionId: string) => {
    setSelectedAtlasRegionId(regionId);
    const rival = grandAtlasVm.rivalSettlements.find((st) => st.id === settlementId);
    if (rival) {
      setSelectedAtlasSettlementId(rival.id);
      if (grandAtlasVm.shadowOps.targets.some((t) => t.factionId === rival.factionId)) {
        setShadowTargetFactionId(rival.factionId);
      }
    }
  };

  const handleGrandWorldPlanExpedition = (plan: GrandWorldExpeditionPlanOption) => {
    const res = dispatchGrandWorldExpeditionAction(state, plan, grandAtlasVm.selectedSquadIds);
    setAtlasFeedback({ tone: res.ok ? 'good' : 'warn', text: res.message });
    setAtlasTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleLaunchOffensiveRaid = () => {
    const target = grandAtlasVm.selectedSettlement;
    if (!target) return;
    const res = launchOffensiveRaidAction(state, {
      settlementId: target.id,
      partyIds: grandAtlasVm.selectedSquadIds,
      travelMode: raidTravelMode,
    });
    setAtlasFeedback({ tone: res.ok ? 'good' : 'warn', text: res.message });
    if (res.ok && res.assault) {
      setShowingTacticalAssault(true);
      if (scrollBody.current) scrollBody.current.scrollTop = 0;
      onMutate();
    }
    setAtlasTick((t) => t + 1);
  };

  const handleAssaultExtractComplete = (
    result: AssaultExtractionResult,
    assault: TacticalAssaultState
  ) => {
    const applied = applyTacticalAssaultExtractionAction(state, result, assault);
    setAtlasFeedback({ tone: applied.ok ? 'good' : 'warn', text: applied.summary });
    setShowingTacticalAssault(false);
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (applied.applied) onMutate();
  };

  const handleReturnFromAssault = (result?: AssaultExtractionResult) => {
    if (result && result.ok) {
      const applied = applyTacticalAssaultExtractionAction(
        state,
        result,
        grandAtlasVm.activeAssault ?? undefined
      );
      setAtlasFeedback({ tone: applied.ok ? 'good' : 'warn', text: applied.summary });
      setShowingTacticalAssault(false);
      setAtlasTick((t) => t + 1);
      setDiplomacyTick((t) => t + 1);
      if (applied.applied) onMutate();
      return;
    }
    const atlas = (state as StateWithGrandAtlas).grandWorldAtlas;
    if (atlas?.mapSwitch?.activeAssault && !atlas.mapSwitch.activeAssault.extracted) {
      const paused = returnToHomeColonyFromAssault(atlas.mapSwitch, {
        keepAssaultActiveInBackground: true,
        targetView: 'grand_world',
        currentDay: state.day,
      });
      atlas.mapSwitch = paused.state;
      setAtlasFeedback({
        tone: 'info',
        text: `Returned to Grand Atlas while strike force holds position at ${atlas.mapSwitch.activeAssault?.map.settlementName ?? 'target stronghold'}.`,
      });
    }
    setShowingTacticalAssault(false);
    setAtlasTick((t) => t + 1);
  };

  const handleExecuteShadowOp = (kind: ShadowOpKind) => {
    const target = grandAtlasVm.shadowOps.selectedTarget;
    if (!target) return;
    const res = executeNorlandShadowOpAction(state, kind, target.factionId);
    setAtlasFeedback({
      tone: !res.ok ? 'warn' : res.result?.succeeded ? 'good' : 'info',
      text: res.cleanSummary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const [emergentFeedback, setEmergentFeedback] = useState<{
    tone: 'good' | 'warn' | 'info';
    text: string;
  } | null>(null);

  const blackMarketNemesisVm = useMemo(
    () => buildWave33BlackMarketNemesisViewModel(state),
    [state, atlasTick]
  );

  const handleBuyBlackMarketOffer = (offerId: string) => {
    const res = purchaseWave33BlackMarketOfferAction(state, offerId);
    setEmergentFeedback({
      tone: !res.ok ? 'warn' : res.discoveredByMatriarch ? 'warn' : 'good',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleResolveNemesisAction = (nemesisId: string, action: NemesisEncounterAction) => {
    const res = resolveWave33NemesisEncounterAction(state, nemesisId, action);
    setEmergentFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok || res.colonyMoodDelta !== 0) onMutate();
  };

  const [federationFeedback, setFederationFeedback] = useState<{
    tone: 'good' | 'warn' | 'info';
    text: string;
  } | null>(null);

  const federationVm = useMemo(
    () => buildWave35FederationViewModel(state),
    [state, atlasTick, diplomacyTick]
  );

  const handleFederationCouncilVote = (
    kind: CouncilProposalKind,
    targetValue?: number,
    targetId?: string
  ) => {
    const res = holdWave35FederationCouncilVoteAction(state, {
      kind,
      targetValue,
      targetId,
      homeVote: 'yea',
    });
    setFederationFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleDispatchFederationConvoy = (toMemberId: string) => {
    const res = dispatchWave35FederationConvoyAction(state, toMemberId);
    setFederationFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleLaunchCoalitionRaid = () => {
    const res = launchWave35CoalitionRaidAction(state);
    setFederationFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleResolveSecessionCrisis = (
    memberId: string,
    method: SecessionResolutionMethod
  ) => {
    const res = resolveWave35SecessionCrisisAction(state, memberId, method);
    setFederationFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const [anomalyOdysseyFeedback, setAnomalyOdysseyFeedback] = useState<{
    tone: 'good' | 'warn' | 'info';
    text: string;
  } | null>(null);

  const anomalyOdysseyVm = useMemo(
    () => buildWave38AnomalyOdysseyViewModel(state),
    [state, atlasTick, diplomacyTick]
  );

  const handleLaunchOdysseyExpedition = (landmarkId: OdysseyLandmarkId) => {
    const res = launchWave38OdysseyExpeditionAction(state, landmarkId);
    setAnomalyOdysseyFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const [siegeCmdFeedback, setSiegeCmdFeedback] = useState<{
    tone: 'good' | 'warn' | 'info';
    text: string;
  } | null>(null);

  const siegeCommandVm = useMemo(
    () => buildWave41SiegeCommandViewModel(state),
    [state, atlasTick, diplomacyTick]
  );

  const handleFireCounterBattery = (shellKind: SiegeShellKind) => {
    const res = fireWave41CounterBatteryAction(state, shellKind);
    setSiegeCmdFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleOrderSortieAssault = () => {
    const res = orderWave41SortieAssaultAction(state);
    setSiegeCmdFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const [maritimeFeedback, setMaritimeFeedback] = useState<{
    tone: 'good' | 'warn' | 'info';
    text: string;
  } | null>(null);

  const maritimePortVm = useMemo(
    () => buildWave45MaritimePortViewModel(state),
    [state, atlasTick, diplomacyTick]
  );

  const handleMaritimeTrade = (
    side: 'buy' | 'sell',
    commodity: MaritimeCommodityId,
    quantity: number
  ) => {
    const res = executeWave45MaritimeTradeAction(state, side, commodity, quantity);
    setMaritimeFeedback({
      tone: res.ok ? (res.speculationAlertRaised ? 'warn' : 'good') : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleVikingParley = (choice: VikingParleyChoice) => {
    const res = resolveWave45VikingParleyAction(state, choice);
    setMaritimeFeedback({
      tone: !res.ok
        ? 'warn'
        : res.outcome === 'raiders_repelled'
          ? 'good'
          : res.outcome === 'tribute_paid'
            ? 'info'
            : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const [offworldFeedback, setOffworldFeedback] = useState<{
    tone: 'good' | 'warn' | 'info';
    text: string;
  } | null>(null);
  const [pendingLaunchManifest, setPendingLaunchManifest] = useState<NewWorldSeedManifest | null>(
    () => initialPendingLaunchManifest ?? null
  );
  const [isEnteringExoplanet, setIsEnteringExoplanet] = useState(false);

  const offworldVm = useMemo(
    () => buildWave50OffworldViewModel(state),
    [state, atlasTick, diplomacyTick]
  );

  const derivedPendingLaunchManifest = useMemo(
    () => (pendingLaunchManifest ? null : deriveWave52PendingLaunchManifest(state)),
    [state, pendingLaunchManifest, atlasTick, diplomacyTick]
  );
  const effectiveLaunchManifest = pendingLaunchManifest ?? derivedPendingLaunchManifest;

  const handleEnterExoplanetWorld = async (manifest: NewWorldSeedManifest) => {
    if (isEnteringExoplanet || !manifest) return;
    if (!onEnterExoplanetWorld) {
      setOffworldFeedback({
        tone: 'info',
        text: `Touchdown manifest armed for ${wave50SanitizePlainEnglish(manifest.exoplanetName)} (World #${manifest.worldNumber}).`,
      });
      return;
    }
    setIsEnteringExoplanet(true);
    try {
      await onEnterExoplanetWorld(manifest);
    } finally {
      setIsEnteringExoplanet(false);
    }
  };

  const handleFoundDaughterColony = (specialization: DaughterColonySpecialization) => {
    const res = executeWave50FoundDaughterColony(state, specialization);
    setOffworldFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleUpgradeDaughterColony = (colonyId: string) => {
    const res = executeWave50UpgradeDaughterColony(state, colonyId);
    setOffworldFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleReinforceDaughterColony = (colonyId: string) => {
    const res = executeWave50ReinforceDaughterColony(state, colonyId);
    setOffworldFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleLaunchPlanetMigration = (exoplanetId: ExoplanetId) => {
    const res = executeWave50LaunchPlanetMigration(state, exoplanetId);
    setOffworldFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    if (res.ok && res.seedManifest) {
      setPendingLaunchManifest(res.seedManifest);
    }
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) {
      onMutate();
      if (autoEnterOnLaunch && res.seedManifest && onEnterExoplanetWorld) {
        void handleEnterExoplanetWorld(res.seedManifest);
      }
    }
  };

  const [rivalGeoFeedback, setRivalGeoFeedback] = useState<{
    tone: 'good' | 'warn' | 'info';
    text: string;
  } | null>(null);

  const rivalGeoVm = useMemo(
    () => buildWave53RivalGeopoliticsViewModel(state),
    [state, atlasTick, diplomacyTick]
  );

  const handleWave53PeaceSummit = (empireId: RivalEmpireId) => {
    const res = executeWave53PeaceSummit(state, empireId);
    setRivalGeoFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleWave53CounterMissionary = (
    empireId: RivalEmpireId,
    approach: MissionaryResponseMode
  ) => {
    const res = executeWave53CounterMissionary(state, empireId, approach);
    setRivalGeoFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleWave53ForgeCounterCoalition = (empireId: RivalEmpireId) => {
    const res = executeWave53ForgeCounterCoalition(state, empireId);
    setRivalGeoFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleWave53ResolveUltimatum = (
    ultimatumId: string,
    choice: CrusadeUltimatumChoice
  ) => {
    const res = executeWave53ResolveUltimatum(state, ultimatumId, choice);
    setRivalGeoFeedback({
      tone: !res.ok
        ? 'warn'
        : choice === 'summit_parley'
          ? 'good'
          : choice === 'pay_tribute'
            ? 'info'
            : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const [wave63CaravansOpen, setWave63CaravansOpen] = useState(true);
  const [wave63CaravanFeedback, setWave63CaravanFeedback] = useState<{
    tone: 'good' | 'warn' | 'info';
    text: string;
  } | null>(null);

  const wave63CaravansVm = useMemo(
    () => buildWave63CaravanQuestsViewModel(state),
    [state, atlasTick, diplomacyTick]
  );

  const handleWave63DispatchCaravan = (questId: string) => {
    const res = executeWave63DispatchCaravan(state, { questId });
    setWave63CaravanFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const handleWave63ResolveQuest = (questId: string) => {
    const res = executeWave63ResolveQuest(state, questId);
    setWave63CaravanFeedback({
      tone: res.ok && res.success ? 'good' : 'warn',
      text: res.summary,
    });
    setAtlasTick((t) => t + 1);
    setDiplomacyTick((t) => t + 1);
    if (res.ok) onMutate();
  };

  const project = focusProject(state);
  const hasPoliticsAlert =
    state.owedLifeArc?.stage === 'quest_offered' || Boolean(state.pendingSuggestion) ||
    project?.status === 'proposed';

  const tabItems: Array<{ id: WorldTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number | boolean }> = [
    {
      id: 'atlas',
      label: 'Grand Atlas & Raids',
      icon: Swords,
      badge:
        grandAtlasVm.activeAssault ||
        rivalGeoVm.activeUltimatums.length > 0 ||
        rivalGeoVm.activeRaidAlerts.length > 0 ||
        wave63CaravansVm.hasActiveHazard ||
        wave63CaravansVm.caravans.some((c) => c.canResolveNow)
          ? true
          : undefined,
    },
    { id: 'map', label: 'Sector Map', icon: Compass, badge: dilemmaExpeditions.length > 0 ? dilemmaExpeditions.length : undefined },
    { id: 'factions', label: 'Factions & Market', icon: Globe2 },
    { id: 'politics', label: 'Politics & Edicts', icon: Landmark, badge: hasPoliticsAlert },
    {
      id: 'geopolitics',
      label: 'Geopolitics & Legacy',
      icon: Rocket,
      badge: geopoliticsVm.transportAndOrbit.orbital.awaitingPlayerDecision ? true : undefined,
    },
    { id: 'legacy', label: 'Echo & Time-Lapse', icon: Film },
  ];

  return (
    <div role="dialog" aria-modal="true" aria-label="Drift-7 Living World"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className="rf-modal-frame fixed inset-0 z-50 bg-[#0A1012]/82 backdrop-blur-sm flex items-center justify-center">
      <div className="w-full max-w-4xl rf-modal-panel flex flex-col rim-panel-warm rounded-2xl overflow-hidden text-[#F1EDE2]">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-1.5 bg-[#11191C] border-b border-[#AEC0C1]/20 shrink-0">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg rim-btn-brass flex items-center justify-center shrink-0">
              <Globe2 className="w-5 h-5 text-[#11191C]" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[11px] uppercase tracking-[0.14em] text-[#E8AD55] font-bold leading-none">
                Drift-7 Living World
              </div>
              <h2 className="rim-display truncate text-lg sm:text-xl font-bold text-[#F1EDE2] leading-tight">
                {state.colonyName} · Day <span className="rf-nums">{state.day}</span>
              </h2>
            </div>
          </div>

          <button
            type="button"
            ref={closeButton}
            onClick={onClose}
            className="shrink-0 min-w-[44px] min-h-[44px] rounded-xl rim-btn-steel flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2]"
            aria-label="Close World Map"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 6 Crisp Tabs (>=44px buttons, 390px zero-overflow) */}
        <div className="rf-world-tabs grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 px-3 py-1.5 bg-[#162024] border-b border-[#AEC0C1]/18 shrink-0">
          {tabItems.filter(item=>!state.victory || item.id==='legacy' || item.id==='geopolitics').map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`world-tab-btn-${item.id}`}
                aria-pressed={active}
                onClick={() => setTab(item.id)}
                className={`min-w-0 min-h-[44px] px-1.5 py-1 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition relative disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 ${
                  active ? 'rim-btn-brass' : 'rim-btn-steel text-[#AEC0C1]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="leading-tight text-balance">{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#E56358] text-[#F1EDE2] rf-nums leading-none">
                    {item.badge}
                  </span>
                )}
                {item.badge === true && (
                  <span className="w-2.5 h-2.5 rounded-full bg-[#E8AD55] ring-2 ring-[#11191C]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div ref={scrollBody} className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3 bg-[#11191C]/65">
          {/* ============================================================== */}
          {/* TAB 0: GRAND ATLAS & RAIDS (RimWorld + Norland Command Center) */}
          {/* ============================================================== */}
          {tab === 'atlas' && (
            <div className="space-y-3 min-w-0 max-w-full break-words" data-testid="world-grand-atlas-tab">
              {/* Atlas Feedback Banner */}
              {atlasFeedback && (
                <div
                  data-testid="grand-atlas-feedback"
                  className={`rounded-xl p-3 border flex flex-wrap items-start justify-between gap-2 min-w-0 ${
                    atlasFeedback.tone === 'good'
                      ? 'bg-[#172C26] border-[#71BD88]/65 text-[#D8F3E0]'
                      : atlasFeedback.tone === 'warn'
                        ? 'bg-[#2E1F1D] border-[#E56358]/65 text-[#FBD5D0]'
                        : 'bg-[#182830] border-[#65B5CE]/60 text-[#D7F0F7]'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                    <p className="text-xs font-semibold leading-snug break-words">{atlasFeedback.text}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAtlasFeedback(null)}
                    className="min-h-[44px] px-3 py-1 rounded-lg border border-[#AEC0C1]/30 bg-[#11191C]/60 text-xs font-bold text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Live Tactical Assault Switch View (24x18 Playable Raid Map) */}
              {showingTacticalAssault && grandAtlasVm.activeAssault ? (
                <div className="space-y-3 min-w-0" data-testid="world-tactical-assault-shell">
                  <div className="rim-panel rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#E8AD55]">
                        Live Offensive Raid — 24×18 Tactical Battlefield
                      </div>
                      <p className="text-xs text-[#AEC0C1] break-words">
                        Command your strike force, breach strongholds, seize vaults, and extract spoils back to Home Colony.
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="btn-return-grand-atlas"
                      onClick={() => handleReturnFromAssault(undefined)}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl rim-btn-steel text-xs font-bold text-[#F1EDE2] flex items-center gap-1.5 shrink-0 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                    >
                      <ArrowLeft className="w-4 h-4 shrink-0" />
                      <span>Return to Grand Atlas</span>
                    </button>
                  </div>

                  <Suspense
                    fallback={
                      <div className="rim-panel rounded-2xl p-6 text-center text-xs text-[#AEC0C1]">
                        Deploying 24×18 Tactical Assault Battlefield...
                      </div>
                    }
                  >
                    <LazyTacticalAssaultView
                      assault={grandAtlasVm.activeAssault}
                      onAssaultChange={() => setAtlasTick((t) => t + 1)}
                      onExtractComplete={handleAssaultExtractComplete}
                      onReturnToHomeColony={handleReturnFromAssault}
                    />
                  </Suspense>
                </div>
              ) : (
                <>
                  {/* Continental Command Summary & Background Assault Resume Banner */}
                  <div className="rim-panel rounded-2xl p-3 flex flex-col gap-2.5 min-w-0">
                    <div className="w-full min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[#E8AD55]">
                        <Globe2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Grand Continental Atlas</span>
                        <span className="text-[#AEC0C1]">·</span>
                        <span className="text-[#98DBEC] rf-nums">
                          {grandAtlasVm.regionCount} Regions · {grandAtlasVm.powerCount} Powers
                        </span>
                      </div>
                      <p className="text-xs text-[#AEC0C1] leading-snug break-words">
                        Survey named regions, rival Houses, live treaties, and sea lanes — then dispatch multi-day expeditions, offensive raids, or covert cutthroats.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold rf-nums">
                      <span className="px-2 py-1 rounded-lg bg-[#162328] border border-amber-400/35 text-amber-200">
                        {grandAtlasVm.availableSilver} Silver
                      </span>
                      <span className="px-2 py-1 rounded-lg bg-[#162328] border border-emerald-400/35 text-emerald-200">
                        {grandAtlasVm.availableMeals} Meals
                      </span>
                      <span className="px-2 py-1 rounded-lg bg-[#162328] border border-sky-400/35 text-sky-200">
                        {grandAtlasVm.availableMedicine} Meds
                      </span>
                      <span className="px-2 py-1 rounded-lg bg-[#162328] border border-orange-400/35 text-orange-200">
                        {grandAtlasVm.availableChemfuel} Fuel
                      </span>
                      {grandAtlasVm.shadowOps.stolenBooks.length > 0 && (
                        <span className="px-2 py-1 rounded-lg bg-[#162328] border border-violet-400/40 text-violet-200">
                          {grandAtlasVm.shadowOps.stolenBooks.length} Books
                        </span>
                      )}
                    </div>

                    {grandAtlasVm.activeAssault && (
                      <button
                        type="button"
                        data-testid="resume-tactical-assault-btn"
                        onClick={() => setShowingTacticalAssault(true)}
                        className="min-h-[44px] w-full sm:w-auto px-3 py-2 rounded-xl rim-btn-brass text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                      >
                        <Swords className="w-4 h-4 shrink-0" />
                        <span>Resume Live Assault ({grandAtlasVm.activeAssault.map.settlementName})</span>
                      </button>
                    )}
                  </div>

                  {/* Lazy-Loaded Illustrated 16x12 Continental World Map Canvas */}
                  <Suspense
                    fallback={
                      <div className="rim-panel rounded-2xl p-6 text-center text-xs text-[#AEC0C1]">
                        Charting Illustrated 16×12 Continental World Atlas...
                      </div>
                    }
                  >
                    <LazyGrandWorldMapCanvas
                      world={grandAtlasVm.world}
                      activeExpeditions={grandAtlasVm.activeExpeditions}
                      selectedRegionId={grandAtlasVm.selectedRegionId}
                      selectedSettlementId={grandAtlasVm.selectedSettlement?.id ?? null}
                      availableChemfuel={grandAtlasVm.availableChemfuel}
                      partySize={Math.max(1, grandAtlasVm.selectedSquadIds.length)}
                      onSelectRegion={handleGrandAtlasSelectRegion}
                      onSelectSettlement={handleGrandAtlasSelectSettlement}
                      onPlanExpedition={handleGrandWorldPlanExpedition}
                    />
                  </Suspense>

                  {/* Offensive Faction & Kingdom Raid Command Center */}
                  <section
                    data-testid="offensive-raid-panel"
                    className="rim-panel rounded-2xl p-3.5 space-y-3 min-w-0"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[#F08076]">
                          <Swords className="w-3.5 h-3.5 shrink-0" />
                          <span>Offensive Faction Raids — 24×18 Tactical Assault</span>
                        </div>
                        <h3 className="rim-display text-base font-bold text-[#F1EDE2] leading-tight break-words">
                          Strike Rival Strongholds &amp; Plunder Vaults
                        </h3>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-[#162328] border border-[#AEC0C1]/25 text-[11px] font-bold text-[#AEC0C1] rf-nums">
                        {grandAtlasVm.completedRaidsCount} Raids Logged
                      </span>
                    </div>

                    {/* Rival Settlement Selector Chips */}
                    <div className="space-y-1.5 min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#AEC0C1]">
                        Target Rival Stronghold
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 min-w-0">
                        {grandAtlasVm.rivalSettlements.map((st) => {
                          const selected = grandAtlasVm.selectedSettlement?.id === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              data-testid={`raid-target-${st.id}`}
                              aria-pressed={selected}
                              onClick={() => handleGrandAtlasSelectSettlement(st.id, st.regionId)}
                              className={`min-h-[44px] min-w-0 rounded-xl px-2.5 py-2 text-left border transition flex flex-col justify-between gap-0.5 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 ${
                                selected
                                  ? 'bg-[#2C2018] border-[#E8AD55] text-[#F1EDE2]'
                                  : 'bg-[#172226] border-[#AEC0C1]/25 text-[#CBD8D9] hover:border-[#E8AD55]/60'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1 min-w-0">
                                <span className="text-xs font-bold break-words">{st.name}</span>
                                <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-[#11191C] border border-[#AEC0C1]/25 text-[#E8AD55] rf-nums">
                                  Def {st.defenseRating}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#AEC0C1] break-words">
                                {st.archetypeLabel} · {st.regionName} ({st.distanceTiles} tiles)
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Selected Target Intel + Squad & Travel Mode Controls */}
                    {grandAtlasVm.selectedSettlement && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0">
                        {/* Target Stronghold Dossier & Strike Force Picker */}
                        <div className="rounded-xl bg-[#162226] border border-[#AEC0C1]/25 p-3 space-y-2.5 min-w-0">
                          <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-extrabold text-[#F1EDE2] break-words">
                                {grandAtlasVm.selectedSettlement.name}
                              </div>
                              <div className="text-[11px] text-[#AEC0C1] break-words">
                                {grandAtlasVm.selectedSettlement.factionName} · {grandAtlasVm.selectedSettlement.clanName}
                              </div>
                              <div className="text-[11px] text-[#98DBEC] break-words">
                                {grandAtlasVm.selectedSettlement.rulerLabel} · Heir: {grandAtlasVm.selectedSettlement.heirLabel}
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#11191C] border border-[#AEC0C1]/30 text-[#E8AD55] rf-nums shrink-0">
                              {grandAtlasVm.selectedSettlement.treatyLabel} ({grandAtlasVm.selectedSettlement.signedStanding})
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-1.5 text-[11px] rf-nums">
                            <span className="px-2 py-0.5 rounded bg-[#1C2A2F] text-[#F1EDE2]">
                              Defense {grandAtlasVm.selectedSettlement.defenseRating}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-[#1C2A2F] text-[#E8AD55]">
                              Wealth Tier {grandAtlasVm.selectedSettlement.wealthTier}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-[#1C2A2F] text-[#98DBEC]">
                              {grandAtlasVm.selectedSettlement.hasPortAccess ? 'Coastal / River Port' : 'Inland Approach'}
                            </span>
                          </div>

                          {/* Strike Force Squad Selector */}
                          <div className="space-y-1.5 pt-1 border-t border-[#AEC0C1]/15 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-[#AEC0C1]">
                              <span>Strike Force ({grandAtlasVm.selectedSquadIds.length}/{Math.min(MAX_STRIKE_FORCE_SIZE, Math.max(1, grandAtlasVm.eligibleRaiders.length))})</span>
                              <span>Tap to assign raiders</span>
                            </div>
                            {grandAtlasVm.eligibleRaiders.length === 0 ? (
                              <div className="text-xs text-[#F08076] rounded-lg bg-[#2A1B1A] border border-[#E56358]/40 px-2.5 py-2">
                                No healthy colonists available for an offensive raid right now.
                              </div>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {grandAtlasVm.eligibleRaiders.map((raider) => {
                                  const picked = grandAtlasVm.selectedSquadIds.includes(raider.id);
                                  return (
                                    <button
                                      key={raider.id}
                                      type="button"
                                      aria-pressed={picked}
                                      onClick={() => toggleRaidSquadMember(raider.id)}
                                      className={`min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs font-bold border transition flex items-center gap-1.5 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 ${
                                        picked
                                          ? 'bg-[#E8AD55]/20 border-[#E8AD55] text-[#F1EDE2]'
                                          : 'bg-[#1B282D] border-[#AEC0C1]/25 text-[#AEC0C1] hover:text-[#F1EDE2]'
                                      }`}
                                    >
                                      <Shield className="w-3.5 h-3.5 shrink-0" />
                                      <span>{raider.name}</span>
                                      <span className="text-[10px] text-[#98DBEC] rf-nums">
                                        {raider.weaponLabel}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Travel Mode, Real Provision Debits & Launch CTA */}
                        <div className="rounded-xl bg-[#162226] border border-[#AEC0C1]/25 p-3 flex flex-col justify-between gap-2.5 min-w-0">
                          <div className="space-y-2 min-w-0">
                            <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#AEC0C1]">
                              Assault Transport Mode
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                              {RAID_TRAVEL_MODE_ORDER.map((mode) => {
                                const spec = RAID_TRAVEL_MODES[mode];
                                const active = raidTravelMode === mode;
                                const ModeIcon =
                                  mode === 'river_longship'
                                    ? Ship
                                    : mode === 'steam_rover'
                                      ? Truck
                                      : mode === 'transport_pod'
                                        ? Rocket
                                        : Footprints;
                                return (
                                  <button
                                    key={mode}
                                    type="button"
                                    data-testid={`raid-travel-mode-${mode}`}
                                    aria-pressed={active}
                                    onClick={() => setRaidTravelMode(mode)}
                                    className={`min-h-[44px] min-w-0 px-2 py-1.5 rounded-lg text-[11px] font-bold border transition flex items-center justify-center gap-1 text-center disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 ${
                                      active
                                        ? 'bg-[#65B5CE]/20 border-[#65B5CE] text-[#F1EDE2]'
                                        : 'bg-[#1B282D] border-[#AEC0C1]/25 text-[#AEC0C1] hover:text-[#F1EDE2]'
                                    }`}
                                  >
                                    <ModeIcon className="w-3.5 h-3.5 shrink-0" />
                                    <span className="leading-tight break-words">{spec.label}</span>
                                  </button>
                                );
                              })}
                            </div>

                            {/* Real Provision Debits & Cargo Readout */}
                            <div className="rounded-lg bg-[#11191C] border border-[#AEC0C1]/20 p-2.5 space-y-1 text-xs rf-nums">
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span className="text-[#AEC0C1]">Real Provisions Debited:</span>
                                <span className="font-bold text-[#F1EDE2]">
                                  {grandAtlasVm.raidReadiness.minMeals} Meals · {grandAtlasVm.raidReadiness.minMedicine} Meds
                                  {grandAtlasVm.raidReadiness.minChemfuel > 0
                                    ? ` · ${grandAtlasVm.raidReadiness.minChemfuel} Fuel`
                                    : ''}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#AEC0C1]">
                                <span>March ETA: {grandAtlasVm.raidReadiness.oneWayDays}d one-way</span>
                                <span>Loot Capacity: {grandAtlasVm.raidReadiness.netLootCarryKg} kg</span>
                              </div>
                            </div>

                            {grandAtlasVm.raidReadiness.firstError && (
                              <p
                                data-testid="offensive-raid-blocker"
                                className="text-[11px] font-semibold text-[#F08076] leading-snug break-words"
                              >
                                {grandAtlasVm.raidReadiness.firstError}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            data-testid="launch-offensive-raid-btn"
                            disabled={!grandAtlasVm.raidReadiness.canLaunch}
                            onClick={handleLaunchOffensiveRaid}
                            className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-[#B9382F] hover:bg-[#CC4238] border border-[#F08076]/70 text-xs font-extrabold text-[#F1EDE2] flex items-center justify-center gap-2 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                          >
                            <Target className="w-4 h-4 shrink-0" />
                            <span>
                              Launch Offensive Raid ({grandAtlasVm.selectedSettlement.name})
                            </span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Recent Completed Raids Ledger */}
                    {grandAtlasVm.recentRaidHistory.length > 0 && (
                      <div className="pt-2 border-t border-[#AEC0C1]/15 space-y-1.5 min-w-0">
                        <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#AEC0C1]">
                          Recent Raid Spoils
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {grandAtlasVm.recentRaidHistory.slice(-4).reverse().map((h) => (
                            <div
                              key={h.id}
                              className="rounded-lg bg-[#162226] border border-[#AEC0C1]/20 px-2.5 py-2 text-[11px] flex flex-wrap items-center justify-between gap-1 rf-nums"
                            >
                              <span className="font-bold text-[#F1EDE2] break-words">
                                Day {h.day} · {h.settlementName}
                              </span>
                              <span className="text-[#E8AD55] font-semibold">
                                +{h.silverRecovered} Silver
                                {h.booksRecovered > 0 ? ` · +${h.booksRecovered} Books` : ''}
                                {h.bionicsRecovered > 0 ? ` · +${h.bionicsRecovered} Bionics` : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Compact Norland Shadow Ops Panel (Real Silver Covert Ops) */}
                  <section
                    data-testid="norland-shadow-ops-panel"
                    className="rim-panel rounded-2xl p-3.5 space-y-3 min-w-0"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 min-w-0">
                      <div className="w-full sm:w-auto min-w-0 sm:flex-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-violet-300">
                          <Skull className="w-3.5 h-3.5 shrink-0" />
                          <span>Norland Shadow Ops — Covert Cutthroats</span>
                        </div>
                        <h3 className="rim-display text-base font-bold text-[#F1EDE2] leading-tight break-words">
                          Assassinate Rulers, Abduct Heirs &amp; Heist Vault Books
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold rf-nums">
                        <span className="px-2 py-1 rounded-lg bg-[#162328] border border-amber-400/35 text-amber-200 inline-flex items-center gap-1">
                          <Coins className="w-3.5 h-3.5 shrink-0" />
                          <span>{grandAtlasVm.shadowOps.availableSilver} Silver</span>
                        </span>
                        <span className="px-2 py-1 rounded-lg bg-[#162328] border border-violet-400/35 text-violet-200">
                          Agent: {grandAtlasVm.shadowOps.bestAgentName} (Skill {grandAtlasVm.shadowOps.bestAgentSkill})
                        </span>
                      </div>
                    </div>

                    {/* Target Court Selector */}
                    <div className="flex flex-wrap gap-1.5 min-w-0">
                      {grandAtlasVm.shadowOps.targets.map((target) => {
                        const active = grandAtlasVm.shadowOps.selectedTarget?.factionId === target.factionId;
                        return (
                          <button
                            key={target.factionId}
                            type="button"
                            data-testid={`shadow-target-${target.factionId}`}
                            aria-pressed={active}
                            onClick={() => setShadowTargetFactionId(target.factionId)}
                            className={`min-h-[44px] min-w-0 px-2.5 py-1.5 rounded-xl text-left text-xs font-bold border transition flex flex-col justify-center disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 ${
                              active
                                ? 'bg-violet-950/60 border-violet-400 text-[#F1EDE2]'
                                : 'bg-[#172226] border-[#AEC0C1]/25 text-[#AEC0C1] hover:text-[#F1EDE2]'
                            }`}
                          >
                            <span className="break-words">{target.factionName}</span>
                            <span className="text-[10px] font-normal text-[#AEC0C1] rf-nums break-words">
                              {target.rulerTitle} {target.rulerName} · {target.treatyLabel} ({target.signedStanding})
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* 3 Covert Operation Action Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 min-w-0">
                      {grandAtlasVm.shadowOps.operations.map((op) => (
                        <div
                          key={op.kind}
                          className="rounded-xl bg-[#162226] border border-[#AEC0C1]/25 p-3 flex flex-col justify-between gap-2.5 min-w-0"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="text-xs font-extrabold text-[#F1EDE2] break-words">
                                {op.label}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-400/45 text-[11px] font-bold text-amber-200 rf-nums">
                                {op.costSilver} Silver
                              </span>
                            </div>
                            <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                              {op.description}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold rf-nums pt-0.5">
                              <span className="text-[#71BD88]">Success {op.successChancePct}%</span>
                              <span className="text-[#F1A543]">Trace Risk {op.detectionChancePct}%</span>
                            </div>
                          </div>

                          <div className="space-y-1">
                            {op.disabledReason && (
                              <div className="text-[10px] text-[#F08076] break-words">
                                {op.disabledReason}
                              </div>
                            )}
                            <button
                              type="button"
                              data-testid={`shadow-op-${op.kind}`}
                              disabled={!op.canExecute}
                              onClick={() => handleExecuteShadowOp(op.kind)}
                              className="min-h-[44px] w-full px-3 py-1.5 rounded-xl bg-violet-900/80 hover:bg-violet-800/90 border border-violet-400/60 text-xs font-extrabold text-[#F1EDE2] flex items-center justify-center gap-1.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                            >
                              <Skull className="w-3.5 h-3.5 shrink-0" />
                              <span>Hire Cutthroats ({op.costSilver} Silver)</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Recovered Books & Recent Covert Dispatch Log */}
                    {(grandAtlasVm.shadowOps.stolenBooks.length > 0 ||
                      grandAtlasVm.shadowOps.recentLogs.length > 0) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-[#AEC0C1]/15 min-w-0">
                        {grandAtlasVm.shadowOps.stolenBooks.length > 0 && (
                          <div className="rounded-xl bg-[#11191C] border border-violet-400/30 p-2.5 space-y-1 min-w-0">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-violet-300">
                              <BookOpen className="w-3.5 h-3.5 shrink-0" />
                              <span>Recovered Knowledge Books ({grandAtlasVm.shadowOps.stolenBooks.length})</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {grandAtlasVm.shadowOps.stolenBooks.map((book) => (
                                <span
                                  key={book.id}
                                  className="px-2 py-0.5 rounded bg-violet-950/60 border border-violet-400/35 text-[11px] text-violet-100 break-words"
                                >
                                  {book.title} {book.copies > 1 ? `×${book.copies}` : ''}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {grandAtlasVm.shadowOps.recentLogs.length > 0 && (
                          <div className="rounded-xl bg-[#11191C] border border-[#AEC0C1]/20 p-2.5 space-y-1 min-w-0">
                            <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#AEC0C1]">
                              Recent Shadow Dispatches
                            </div>
                            {grandAtlasVm.shadowOps.recentLogs.map((log) => (
                              <p
                                key={log.id}
                                className="text-[11px] text-[#CBD8D9] leading-snug break-words"
                              >
                                <strong className="text-[#E8AD55]">Day {log.day}:</strong> {log.summary}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  {/* Wave 33 Track 3: Underground Black Market, Exiled Nemesis Rivals & AI Schism */}
                  <section
                    data-testid="black-market-nemesis-panel"
                    className="rim-panel rounded-2xl p-3.5 space-y-3.5 min-w-0"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 min-w-0">
                      <div className="w-full sm:w-auto min-w-0 sm:flex-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-amber-300">
                          <Anchor className="w-3.5 h-3.5 shrink-0" />
                          <span>Underground Black Market &amp; Exiled Nemesis Rivals</span>
                        </div>
                        <h3 className="rim-display text-base font-bold text-[#F1EDE2] leading-tight break-words">
                          Smuggler Contraband Coves &amp; Returning Frontier Rivals
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold rf-nums">
                        <span className="px-2 py-1 rounded-lg bg-[#162328] border border-amber-400/35 text-amber-200 inline-flex items-center gap-1">
                          <Coins className="w-3.5 h-3.5 shrink-0" />
                          <span>{blackMarketNemesisVm.availableSilver} Silver</span>
                        </span>
                        <span className="px-2 py-1 rounded-lg bg-[#162328] border border-rose-400/35 text-rose-200 inline-flex items-center gap-1">
                          <Flame className="w-3.5 h-3.5 shrink-0" />
                          <span>Heat {blackMarketNemesisVm.smugglingHeat}%</span>
                        </span>
                      </div>
                    </div>

                    {/* AI Schism & Machine Awakening Status Badge (rendered when active) */}
                    {blackMarketNemesisVm.aiSchism.active && (
                      <div
                        data-testid="ai-schism-status-badge"
                        className={`rounded-xl border p-3 space-y-1 min-w-0 ${
                          blackMarketNemesisVm.aiSchism.tone === 'danger'
                            ? 'bg-rose-950/45 border-rose-400/55 text-rose-100'
                            : blackMarketNemesisVm.aiSchism.tone === 'good'
                              ? 'bg-emerald-950/40 border-emerald-400/50 text-emerald-100'
                              : blackMarketNemesisVm.aiSchism.tone === 'warn'
                                ? 'bg-amber-950/45 border-amber-400/55 text-amber-100'
                                : 'bg-sky-950/40 border-sky-400/50 text-sky-100'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold break-words min-w-0">
                            <Cpu className="w-4 h-4 shrink-0" />
                            <span>
                              AI Schism &amp; Machine Awakening: {blackMarketNemesisVm.aiSchism.stageLabel}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold rf-nums">
                            <span className="px-2 py-0.5 rounded bg-black/30 border border-white/15">
                              Score {blackMarketNemesisVm.aiSchism.awakeningScore}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-black/30 border border-white/15">
                              Spokesperson: {blackMarketNemesisVm.aiSchism.spokesperson}
                            </span>
                          </div>
                        </div>
                        <p className="text-[11px] leading-snug opacity-90 break-words">
                          {blackMarketNemesisVm.aiSchism.summary}
                        </p>
                      </div>
                    )}

                    {/* Action Feedback Banner */}
                    {emergentFeedback && (
                      <div
                        data-testid="black-market-nemesis-feedback"
                        className={`rounded-xl border p-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0 ${
                          emergentFeedback.tone === 'good'
                            ? 'bg-emerald-950/35 border-[#71BD88]/55 text-[#F1EDE2]'
                            : 'bg-amber-950/35 border-[#F1A543]/55 text-[#F1EDE2]'
                        }`}
                      >
                        <p className="text-xs font-semibold leading-snug break-words min-w-0 sm:flex-1">
                          {emergentFeedback.text}
                        </p>
                        <button
                          type="button"
                          onClick={() => setEmergentFeedback(null)}
                          className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[#162226] border border-[#AEC0C1]/30 text-xs font-bold text-[#F1EDE2] hover:bg-[#1E2E34] shrink-0 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}

                    {/* Subsection A: Underground Black Market Smuggler Contraband */}
                    <div
                      data-testid="underground-black-market-section"
                      className="space-y-2.5 pt-1 border-t border-[#AEC0C1]/15 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                        <div className="min-w-0 sm:flex-1">
                          <div className="text-xs font-extrabold text-[#F1EDE2] break-words">
                            Smuggler Cove: {blackMarketNemesisVm.coveName}
                          </div>
                          <div className="text-[11px] text-[#AEC0C1] break-words">
                            Covert bionic parts, forbidden books, neural chips &amp; relics priced in real Silver.
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold rf-nums">
                          <span className="px-2 py-0.5 rounded bg-[#162226] border border-[#AEC0C1]/25 text-[#CBD8D9]">
                            {blackMarketNemesisVm.openOfferCount} Open Lots
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#162226] border border-[#AEC0C1]/25 text-[#CBD8D9]">
                            {blackMarketNemesisVm.totalDealsClosed} Deals Closed
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 min-w-0">
                        {blackMarketNemesisVm.offers.map((offer) => (
                          <div
                            key={offer.offerId}
                            data-testid={`black-market-offer-${offer.offerId}`}
                            className="rounded-xl bg-[#162226] border border-[#AEC0C1]/25 p-3 flex flex-col justify-between gap-2.5 min-w-0"
                          >
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1.5 min-w-0">
                                <div className="min-w-0 sm:flex-1">
                                  <div className="text-xs font-extrabold text-[#F1EDE2] break-words">
                                    {offer.name}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                    <span className="px-1.5 py-0.5 rounded bg-sky-950/60 border border-sky-400/35 text-[10px] font-bold text-sky-200">
                                      {offer.categoryLabel}
                                    </span>
                                    <span className="text-[10px] text-[#AEC0C1] rf-nums">
                                      {offer.purchased
                                        ? 'Sold Out'
                                        : offer.expired
                                          ? 'Departed'
                                          : `${offer.daysRemaining}d left`}
                                    </span>
                                  </div>
                                </div>
                                <span className="self-start px-2 py-0.5 rounded bg-amber-950/60 border border-amber-400/45 text-[11px] font-extrabold text-amber-200 rf-nums shrink-0">
                                  {offer.silverCost} Silver
                                </span>
                              </div>

                              <p className="text-[11px] text-[#CBD8D9] leading-snug break-words">
                                {offer.effectSummary}
                              </p>

                              <div
                                data-testid={`black-market-risk-${offer.offerId}`}
                                className="rounded-lg bg-amber-950/35 border border-amber-400/35 px-2 py-1.5 text-[11px] font-semibold text-amber-200 flex items-start gap-1.5 min-w-0"
                              >
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
                                <span className="break-words">{offer.riskWarning}</span>
                              </div>
                            </div>

                            <div className="space-y-1">
                              {offer.disabledReason && !offer.purchased && (
                                <div className="text-[10px] text-[#F08076] break-words">
                                  {offer.disabledReason}
                                </div>
                              )}
                              <button
                                type="button"
                                data-testid={`black-market-buy-${offer.offerId}`}
                                disabled={!offer.canPurchase}
                                onClick={() => handleBuyBlackMarketOffer(offer.offerId)}
                                className="min-h-[44px] w-full px-3 py-1.5 rounded-xl bg-amber-900/75 hover:bg-amber-800/85 border border-amber-400/60 text-xs font-extrabold text-[#F1EDE2] flex items-center justify-center gap-1.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                              >
                                <Coins className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {offer.purchased
                                    ? 'Purchased'
                                    : `Buy Contraband (${offer.silverCost} Silver)`}
                                </span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Subsection B: Exiled Nemesis Rivals */}
                    <div
                      data-testid="exiled-nemesis-rivals-section"
                      className="space-y-2.5 pt-2.5 border-t border-[#AEC0C1]/15 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                        <div className="min-w-0 sm:flex-1">
                          <div className="text-xs font-extrabold text-[#F1EDE2] break-words">
                            Exiled Nemesis Rivals
                          </div>
                          <div className="text-[11px] text-[#AEC0C1] break-words">
                            Banished leaders return 6–14 days later with bionic implants, battle scars &amp; unfinished scores.
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold rf-nums">
                          <span className="px-2 py-0.5 rounded bg-[#162226] border border-rose-400/35 text-rose-200">
                            {blackMarketNemesisVm.returnedNemesisCount} Returned
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#162226] border border-[#AEC0C1]/25 text-[#CBD8D9]">
                            Defender Power {blackMarketNemesisVm.defenderPower}
                          </span>
                        </div>
                      </div>

                      {blackMarketNemesisVm.nemeses.length === 0 ? (
                        <div className="rounded-xl bg-[#11191C] border border-[#AEC0C1]/20 p-3 text-xs text-[#AEC0C1] break-words">
                          No exiled rivals are currently tracking the colony. Leaders driven out by civil wars, coups, or tribunals will return from the frontier with bionic implants and battle scars.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-2.5 min-w-0">
                          {blackMarketNemesisVm.nemeses.map((nem) => (
                            <div
                              key={nem.id}
                              data-testid={`nemesis-card-${nem.id}`}
                              className="rounded-xl bg-[#162226] border border-[#AEC0C1]/25 p-3 space-y-2.5 min-w-0"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 min-w-0">
                                <div className="min-w-0 sm:flex-1">
                                  <div className="text-sm font-extrabold text-[#F1EDE2] break-words">
                                    {nem.name}{' '}
                                    <span className="text-xs font-semibold text-[#AEC0C1]">
                                      · Former {nem.formerRole}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[#CBD8D9] break-words">
                                    {nem.factionName
                                      ? `${nem.factionName} · ${nem.homeRegionHint ?? 'Frontier Wilds'}`
                                      : `${nem.causeLabel} · Returns Day ${nem.returnDay} (${nem.daysUntilReturn}d)`}
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                                  <span
                                    className={`px-2 py-0.5 rounded border ${
                                      nem.arcKind === 'vendetta'
                                        ? 'bg-rose-950/60 border-rose-400/50 text-rose-200'
                                        : 'bg-emerald-950/60 border-emerald-400/50 text-emerald-200'
                                    }`}
                                  >
                                    {nem.arcLabel}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-[#11191C] border border-[#AEC0C1]/30 text-[#F1EDE2]">
                                    {nem.statusLabel}
                                  </span>
                                </div>
                              </div>

                              {/* Bionic Implants & Battle Scars */}
                              {(nem.bionicLabels.length > 0 || nem.scarLabels.length > 0) && (
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  {nem.bionicLabels.map((bionic) => (
                                    <span
                                      key={bionic}
                                      className="px-2 py-0.5 rounded bg-cyan-950/55 border border-cyan-400/40 text-cyan-200 font-semibold"
                                    >
                                      Implant: {bionic}
                                    </span>
                                  ))}
                                  {nem.scarLabels.map((scar) => (
                                    <span
                                      key={scar}
                                      className="px-2 py-0.5 rounded bg-rose-950/45 border border-rose-400/35 text-rose-200 font-semibold"
                                    >
                                      Scar: {scar}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {nem.storyNote && (
                                <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                                  {nem.storyNote}
                                </p>
                              )}

                              {/* 1-Tap Parley / Truce / Challenge Actions */}
                              {nem.isReturnedActive && (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 min-w-0">
                                  <button
                                    type="button"
                                    data-testid={`nemesis-parley-${nem.id}`}
                                    disabled={!nem.canParley}
                                    title={nem.parleyDisabledReason ?? undefined}
                                    onClick={() =>
                                      handleResolveNemesisAction(nem.id, 'parley_redemption')
                                    }
                                    className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl bg-emerald-900/70 hover:bg-emerald-800/80 border border-emerald-400/55 text-xs font-extrabold text-[#F1EDE2] flex items-center justify-center gap-1.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                  >
                                    <HeartHandshake className="w-3.5 h-3.5 shrink-0" />
                                    <span>Parley ({nem.parleyCostSilver} Silver)</span>
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`nemesis-truce-${nem.id}`}
                                    disabled={!nem.canPayTruce}
                                    title={nem.truceDisabledReason ?? undefined}
                                    onClick={() =>
                                      handleResolveNemesisAction(nem.id, 'pay_blood_price')
                                    }
                                    className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl bg-amber-900/70 hover:bg-amber-800/80 border border-amber-400/55 text-xs font-extrabold text-[#F1EDE2] flex items-center justify-center gap-1.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                  >
                                    <Coins className="w-3.5 h-3.5 shrink-0" />
                                    <span>Truce ({nem.truceCostSilver} Silver)</span>
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`nemesis-challenge-${nem.id}`}
                                    disabled={!nem.canChallenge}
                                    title={nem.challengeDisabledReason ?? undefined}
                                    onClick={() =>
                                      handleResolveNemesisAction(nem.id, 'defy_in_combat')
                                    }
                                    className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl bg-rose-900/75 hover:bg-rose-800/85 border border-rose-400/55 text-xs font-extrabold text-[#F1EDE2] flex items-center justify-center gap-1.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                  >
                                    <Swords className="w-3.5 h-3.5 shrink-0" />
                                    <span>Challenge (Threat {nem.threatPower})</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Wave 35 Track 2: Echo Federation Council, Inter-Colony Convoys & Coalition Wars */}
                  <section
                    data-testid="wave35-federation-panel"
                    className="rounded-2xl bg-[#152026]/95 border border-cyan-500/40 p-3 sm:p-4 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-cyan-300 text-xs font-extrabold uppercase tracking-wider">
                          <Crown className="w-4 h-4 shrink-0" />
                          <span className="break-words">
                            Echo Federation Council, Convoys &amp; Coalition Wars
                          </span>
                        </div>
                        <p className="text-xs text-[#9BB3BA] mt-0.5 break-words">
                          {federationVm.charterName} • Day {federationVm.day} •{' '}
                          {federationVm.sisterCityCount} Sister Cities • Default Tribute{' '}
                          {federationVm.defaultTaxTributeRate}%
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          data-testid="wave35-federation-defense-pact"
                          className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                            federationVm.sharedDefensePact
                              ? 'bg-emerald-950/75 text-emerald-200 border-emerald-400/50'
                              : 'bg-slate-800/90 text-slate-300 border-slate-600/60'
                          }`}
                        >
                          Shared Defense Pact:{' '}
                          {federationVm.sharedDefensePact ? 'Active' : 'Suspended'} (
                          {federationVm.sharedDefensePower} Power)
                        </span>
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#1A2930] text-[#E6F1F3] border border-cyan-400/35">
                          Unity {federationVm.unityIndex}/100
                        </span>
                      </div>
                    </div>

                    {/* Federation Unity Progress Bar */}
                    <div
                      data-testid="wave35-federation-unity-bar"
                      className="rounded-xl bg-[#0F181D] border border-slate-700/70 p-2.5 space-y-1.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
                        <span className="font-bold text-[#E6F1F3]">Federation Unity Index</span>
                        <span className="text-[#9BB3BA] break-words">
                          {federationVm.diplomaticRecommendation}
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            federationVm.unityTone === 'good'
                              ? 'bg-emerald-400'
                              : federationVm.unityTone === 'warn'
                                ? 'bg-amber-400'
                                : 'bg-rose-500'
                          }`}
                          style={{ width: `${Math.max(4, Math.min(100, federationVm.unityIndex))}%` }}
                        />
                      </div>
                    </div>

                    {federationFeedback && (
                      <div
                        data-testid="wave35-federation-feedback"
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold break-words ${
                          federationFeedback.tone === 'good'
                            ? 'bg-emerald-950/60 border-emerald-400/45 text-emerald-100'
                            : federationFeedback.tone === 'warn'
                              ? 'bg-amber-950/60 border-amber-400/45 text-amber-100'
                              : 'bg-cyan-950/60 border-cyan-400/45 text-cyan-100'
                        }`}
                      >
                        {federationFeedback.text}
                      </div>
                    )}

                    {/* Secession Crisis Resolution Controls */}
                    {federationVm.activeCrises.length > 0 && (
                      <div
                        data-testid="wave35-federation-crises-section"
                        className="rounded-xl bg-rose-950/40 border border-rose-400/50 p-3 space-y-2.5"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-rose-200">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            <span>Active Secession Crises ({federationVm.activeCrises.length})</span>
                          </div>
                          <span className="text-xs text-rose-200/85">
                            Resolve before deadline to prevent permanent secession
                          </span>
                        </div>
                        <div className="grid grid-cols-1 gap-2.5">
                          {federationVm.activeCrises.map((crisis) => (
                            <div
                              key={crisis.id}
                              data-testid={`wave35-crisis-card-${crisis.memberId}`}
                              className="rounded-xl bg-[#1A1318]/95 border border-rose-500/40 p-3 space-y-2"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                                <div className="min-w-0">
                                  <div className="text-sm font-extrabold text-[#F6ECEE] break-words">
                                    {crisis.memberName} — Secession Crisis
                                  </div>
                                  <div className="text-xs text-rose-200/85 break-words">
                                    Cause: {crisis.triggerReasonLabel} • Loyalty{' '}
                                    {crisis.memberLoyalty}/100 • Deadline Day {crisis.deadlineDay} (
                                    {crisis.daysRemaining}d left)
                                  </div>
                                </div>
                                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-rose-900/75 text-rose-100 border border-rose-400/45 self-start sm:self-center">
                                  Urgent
                                </span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <button
                                  type="button"
                                  data-testid={`wave35-crisis-tax-relief-${crisis.memberId}`}
                                  disabled={!crisis.canTaxRelief}
                                  title={crisis.taxReliefDisabledReason ?? undefined}
                                  onClick={() =>
                                    handleResolveSecessionCrisis(crisis.memberId, 'tax_relief')
                                  }
                                  className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl bg-emerald-900/75 hover:bg-emerald-800/85 border border-emerald-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                >
                                  <span>Tax Relief ({crisis.taxReliefSilverCost} Silver)</span>
                                  {crisis.taxReliefDisabledReason && (
                                    <span className="text-[11px] font-semibold">
                                      {crisis.taxReliefDisabledReason}
                                    </span>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  data-testid={`wave35-crisis-diplomatic-envoy-${crisis.memberId}`}
                                  disabled={!crisis.canDiplomaticEnvoy}
                                  title={crisis.envoyDisabledReason ?? undefined}
                                  onClick={() =>
                                    handleResolveSecessionCrisis(
                                      crisis.memberId,
                                      'diplomatic_envoy'
                                    )
                                  }
                                  className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl bg-cyan-900/75 hover:bg-cyan-800/85 border border-cyan-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                >
                                  <span>
                                    Diplomatic Envoy ({crisis.envoySilverCost} Silver,{' '}
                                    {crisis.envoyMealCost} Meals)
                                  </span>
                                  {crisis.envoyDisabledReason && (
                                    <span className="text-[11px] font-semibold">
                                      {crisis.envoyDisabledReason}
                                    </span>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  data-testid={`wave35-crisis-garrison-intervention-${crisis.memberId}`}
                                  disabled={!crisis.canGarrisonIntervention}
                                  title={crisis.garrisonDisabledReason ?? undefined}
                                  onClick={() =>
                                    handleResolveSecessionCrisis(
                                      crisis.memberId,
                                      'garrison_intervention'
                                    )
                                  }
                                  className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl bg-amber-900/75 hover:bg-amber-800/85 border border-amber-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                >
                                  <span>
                                    Garrison Intervention ({crisis.garrisonRequiredPower} Power)
                                  </span>
                                  {crisis.garrisonDisabledReason && (
                                    <span className="text-[11px] font-semibold">
                                      {crisis.garrisonDisabledReason}
                                    </span>
                                  )}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Federation Council Vote Controls */}
                    <div
                      data-testid="wave35-federation-council-section"
                      className="rounded-xl bg-[#101A20] border border-slate-700/70 p-3 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-cyan-200">
                          <Landmark className="w-4 h-4 shrink-0" />
                          <span>Federation Council Session</span>
                        </div>
                        <span className="text-xs text-[#9BB3BA]">
                          Mutual Tech Exchange:{' '}
                          {federationVm.mutualTechExchange ? 'Active' : 'Suspended'}
                        </span>
                      </div>

                      {federationVm.latestCouncilVote ? (
                        <div
                          data-testid="wave35-latest-council-vote"
                          className="rounded-lg bg-[#17242C] border border-cyan-500/30 p-2.5 space-y-1"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                            <span className="text-xs font-bold text-[#F1EDE2] break-words">
                              Last Vote (Day {federationVm.latestCouncilVote.day}):{' '}
                              {federationVm.latestCouncilVote.title}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold self-start sm:self-center ${
                                federationVm.latestCouncilVote.passed
                                  ? 'bg-emerald-900/70 text-emerald-200 border border-emerald-400/40'
                                  : 'bg-rose-900/70 text-rose-200 border border-rose-400/40'
                              }`}
                            >
                              {federationVm.latestCouncilVote.outcomeLabel} (
                              {federationVm.latestCouncilVote.yeaWeight} Yea /{' '}
                              {federationVm.latestCouncilVote.nayWeight} Nay)
                            </span>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-[#9BB3BA] break-words">
                          No Council motion recorded yet. Convene a Federation Council vote below.
                        </p>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <button
                          type="button"
                          data-testid="wave35-council-vote-defense-pact"
                          onClick={() =>
                            handleFederationCouncilVote(
                              'shared_defense_pact',
                              federationVm.sharedDefensePact ? 0 : 1
                            )
                          }
                          className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl bg-cyan-900/70 hover:bg-cyan-800/80 border border-cyan-400/50 text-xs font-extrabold text-[#F1EDE2] flex items-center justify-center gap-1.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {federationVm.sharedDefensePact
                              ? 'Vote: Suspend Defense Pact'
                              : 'Vote: Ratify Defense Pact'}
                          </span>
                        </button>
                        <button
                          type="button"
                          data-testid="wave35-council-vote-tax-reform"
                          onClick={() =>
                            handleFederationCouncilVote(
                              'tax_reform',
                              federationVm.defaultTaxTributeRate > 8 ? 8 : 12
                            )
                          }
                          className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl bg-indigo-900/70 hover:bg-indigo-800/80 border border-indigo-400/50 text-xs font-extrabold text-[#F1EDE2] flex items-center justify-center gap-1.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                        >
                          <Coins className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Vote: Set Tribute{' '}
                            {federationVm.defaultTaxTributeRate > 8 ? '8%' : '12%'}
                          </span>
                        </button>
                        <button
                          type="button"
                          data-testid="wave35-council-vote-war-mandate"
                          onClick={() =>
                            handleFederationCouncilVote(
                              'coalition_war_authorization',
                              1,
                              federationVm.coalitionTarget.name
                            )
                          }
                          className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl bg-amber-900/70 hover:bg-amber-800/80 border border-amber-400/50 text-xs font-extrabold text-[#F1EDE2] flex items-center justify-center gap-1.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                        >
                          <Flag className="w-3.5 h-3.5 shrink-0" />
                          <span>Vote: Coalition War Mandate</span>
                        </button>
                      </div>
                    </div>

                    {/* Sister City Members & Paid Inter-Colony Convoys */}
                    <div
                      data-testid="wave35-federation-members-section"
                      className="rounded-xl bg-[#101A20] border border-slate-700/70 p-3 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-200">
                          <Truck className="w-4 h-4 shrink-0" />
                          <span>
                            Sister Cities &amp; Inter-Colony Convoys ({federationVm.members.length})
                          </span>
                        </div>
                        <span className="text-xs text-[#9BB3BA]">
                          In Transit: {federationVm.inTransitConvoys.length} • Delivered:{' '}
                          {federationVm.deliveredReceiptCount}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {federationVm.members.map((member) => (
                          <div
                            key={member.id}
                            data-testid={`wave35-member-card-${member.id}`}
                            className="rounded-xl bg-[#16232B] border border-slate-700/80 p-3 space-y-2 min-w-0"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                              <div className="min-w-0">
                                <div className="text-sm font-extrabold text-[#F1EDE2] break-words">
                                  {member.name}
                                </div>
                                <div className="text-xs text-[#9BB3BA] break-words">
                                  {member.kindLabel} • {member.specialtyLabel} •{' '}
                                  {member.population} Citizens
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border self-start sm:self-center ${
                                  member.status === 'active'
                                    ? 'bg-emerald-950/75 text-emerald-200 border-emerald-400/45'
                                    : member.status === 'secession_crisis'
                                      ? 'bg-rose-950/75 text-rose-200 border-rose-400/50'
                                      : 'bg-slate-800 text-slate-300 border-slate-600'
                                }`}
                              >
                                {member.statusLabel}
                              </span>
                            </div>

                            {/* Loyalty Bar */}
                            <div
                              data-testid={`wave35-member-loyalty-bar-${member.id}`}
                              className="space-y-1"
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-[#AEC0C1]">Loyalty</span>
                                <span className="font-bold text-[#F1EDE2]">
                                  {member.loyalty}/100
                                </span>
                              </div>
                              <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    member.loyaltyTone === 'good'
                                      ? 'bg-emerald-400'
                                      : member.loyaltyTone === 'warn'
                                        ? 'bg-amber-400'
                                        : 'bg-rose-500'
                                  }`}
                                  style={{ width: `${Math.max(3, Math.min(100, member.loyalty))}%` }}
                                />
                              </div>
                            </div>

                            <div className="text-xs text-[#9BB3BA] break-words">
                              Garrison {member.garrisonPower} • Tribute {member.taxTributeRate}% •
                              Route {member.convoyTransitDays}d • Vote Weight {member.voteWeight}
                            </div>

                            <button
                              type="button"
                              data-testid={`wave35-dispatch-convoy-${member.id}`}
                              disabled={!member.canDispatchConvoy}
                              title={member.convoyDisabledReason ?? undefined}
                              onClick={() => handleDispatchFederationConvoy(member.id)}
                              className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl bg-emerald-900/70 hover:bg-emerald-800/80 border border-emerald-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                            >
                              <span>
                                Dispatch Convoy ({member.convoyCargoLabel})
                              </span>
                              {member.convoyDisabledReason && (
                                <span className="text-[11px] font-semibold">
                                  {member.convoyDisabledReason}
                                </span>
                              )}
                            </button>
                          </div>
                        ))}
                      </div>

                      {federationVm.inTransitConvoys.length > 0 && (
                        <div className="rounded-lg bg-[#142028] border border-emerald-500/30 p-2.5 space-y-1">
                          <div className="text-xs font-bold text-emerald-200">
                            Active Convoys In Transit
                          </div>
                          {federationVm.inTransitConvoys.map((cv) => (
                            <div
                              key={cv.id}
                              className="text-xs text-[#C7D8DC] break-words"
                            >
                              {cv.fromName} to {cv.toName}: {cv.cargoLabel} (Arrives Day{' '}
                              {cv.arrivalDay})
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Joint Coalition Offensive Raid Trigger */}
                    <div
                      data-testid="wave35-federation-coalition-section"
                      className="rounded-xl bg-[#101A20] border border-amber-500/35 p-3 space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-200">
                            <Swords className="w-4 h-4 shrink-0" />
                            <span>Joint Coalition Offensive Raid</span>
                          </div>
                          <p className="text-xs text-[#9BB3BA] mt-0.5 break-words">
                            Target: {federationVm.coalitionTarget.name} (
                            {federationVm.coalitionTarget.archetypeLabel}) • Defense{' '}
                            {federationVm.coalitionTarget.defensePower} • Vault:{' '}
                            {federationVm.coalitionTarget.vaultLootLabel}
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-950/70 text-amber-200 border border-amber-400/45 self-start sm:self-center">
                          Strike Force: {federationVm.coalitionTarget.committedCoalitionPower} Power
                          ({federationVm.coalitionTarget.participatingColonyCount} Colonies)
                        </span>
                      </div>

                      <button
                        type="button"
                        data-testid="wave35-launch-coalition-raid"
                        disabled={!federationVm.coalitionTarget.canLaunch}
                        title={federationVm.coalitionTarget.disabledReason ?? undefined}
                        onClick={handleLaunchCoalitionRaid}
                        className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-rose-900/75 hover:bg-rose-800/85 border border-rose-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                      >
                        <span>
                          Launch Coalition Offensive on {federationVm.coalitionTarget.name}
                        </span>
                        {federationVm.coalitionTarget.disabledReason && (
                          <span className="text-[11px] font-semibold">
                            {federationVm.coalitionTarget.disabledReason}
                          </span>
                        )}
                      </button>

                      {federationVm.coalitionRaids.length > 0 && (
                        <div className="space-y-1.5">
                          {federationVm.coalitionRaids.map((raid) => (
                            <div
                              key={raid.id}
                              className="rounded-lg bg-[#17242C] border border-slate-700/75 p-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs"
                            >
                              <span className="font-bold text-[#F1EDE2] break-words">
                                {raid.targetName} ({raid.targetArchetypeLabel}) — {raid.totalPower}{' '}
                                Power ({raid.participantCount} Colonies)
                              </span>
                              <span className="text-amber-200 font-semibold">
                                {raid.statusLabel}
                                {raid.status === 'marching'
                                  ? ` (Returns Day ${raid.returnDay})`
                                  : raid.capturedLootLabel
                                    ? ` • Loot: ${raid.capturedLootLabel}`
                                    : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>

                  {/* ============================================================== */}
                  {/* WAVE 38 TRACK 2: ODYSSEY GRAVSHIP EXPEDITIONS & ANOMALY        */}
                  {/* ============================================================== */}
                  <section
                    data-testid="wave38-anomaly-odyssey-panel"
                    className="rounded-2xl bg-[#131A26] border border-violet-500/45 p-3.5 space-y-3 min-w-0"
                  >
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-violet-300">
                          <Rocket className="w-3.5 h-3.5 shrink-0" />
                          <span>Odyssey Gravship Expeditions &amp; Anomaly Containment</span>
                        </div>
                        <h3 className="rim-display text-base sm:text-lg font-bold text-[#F1EDE2] break-words">
                          Void Monolith &amp; Frontier Gravship Berth
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <span
                          data-testid="wave38-monolith-status"
                          className={`px-2.5 py-1 rounded-full text-xs font-extrabold border ${
                            anomalyOdysseyVm.monolith.level >= 2
                              ? 'bg-violet-950/80 text-violet-200 border-violet-400/55'
                              : anomalyOdysseyVm.monolith.level === 1
                                ? 'bg-indigo-950/80 text-indigo-200 border-indigo-400/50'
                                : 'bg-slate-800/80 text-slate-200 border-slate-600/60'
                          }`}
                        >
                          Void Monolith Level {anomalyOdysseyVm.monolith.level}/{anomalyOdysseyVm.monolith.maxLevel}
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                            anomalyOdysseyVm.gridPowered
                              ? 'bg-emerald-950/75 text-emerald-200 border-emerald-500/45'
                              : 'bg-rose-950/85 text-rose-200 border-rose-500/60'
                          }`}
                        >
                          {anomalyOdysseyVm.gridPowered ? 'Grid Powered' : 'Blackout'}
                        </span>
                      </div>
                    </div>

                    {/* Blackout Warning Banner */}
                    {anomalyOdysseyVm.blackoutWarning && anomalyOdysseyVm.blackoutBannerText && (
                      <div
                        data-testid="wave38-blackout-warning"
                        role="alert"
                        className="rounded-xl bg-rose-950/80 border border-rose-400/65 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                          <p className="text-xs font-bold text-rose-100 break-words">
                            {anomalyOdysseyVm.blackoutBannerText}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-900/90 text-rose-100 border border-rose-400/50 self-start sm:self-center shrink-0">
                          +{POWER_LOSS_ESCAPE_SPIKE_PCT}% Escape Risk
                        </span>
                      </div>
                    )}

                    {/* Action Feedback Banner */}
                    {anomalyOdysseyFeedback && (
                      <div
                        data-testid="wave38-anomaly-odyssey-feedback"
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold break-words ${
                          anomalyOdysseyFeedback.tone === 'good'
                            ? 'bg-emerald-950/75 border-emerald-500/55 text-emerald-100'
                            : 'bg-amber-950/75 border-amber-500/55 text-amber-100'
                        }`}
                      >
                        {anomalyOdysseyFeedback.text}
                      </div>
                    )}

                    {/* Void Monolith & Bioferrite / Dark Research Totals */}
                    <div
                      data-testid="wave38-bioferrite-dark-totals"
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0"
                    >
                      <div className="rounded-xl bg-[#192233] border border-violet-500/35 p-3 space-y-1.5 min-w-0">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                          <span className="text-xs font-extrabold text-violet-200 break-words">
                            {anomalyOdysseyVm.monolith.label}
                          </span>
                          <span className="text-[11px] font-bold text-slate-300 shrink-0">
                            Studies: {anomalyOdysseyVm.monolith.totalStudiesCompleted}
                          </span>
                        </div>
                        <p className="text-xs text-[#B6C5D1] break-words">
                          {anomalyOdysseyVm.monolith.summary}
                        </p>
                        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-violet-400 transition-all"
                            style={{
                              width: `${Math.round(
                                (anomalyOdysseyVm.monolith.level /
                                  Math.max(1, anomalyOdysseyVm.monolith.maxLevel)) *
                                  100
                              )}%`,
                            }}
                          />
                        </div>
                        <div className="text-[11px] text-slate-300 break-words">
                          Void Pressure: {anomalyOdysseyVm.monolith.ambientVoidPressure} • Research ×
                          {anomalyOdysseyVm.monolith.darkResearchMultiplier.toFixed(2)} • Bioferrite ×
                          {anomalyOdysseyVm.monolith.bioferriteMultiplier.toFixed(2)}
                        </div>
                      </div>

                      <div className="rounded-xl bg-[#192233] border border-cyan-500/35 p-3 space-y-1.5 min-w-0">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-cyan-200">
                            Bioferrite &amp; Dark Research
                          </span>
                          <span className="text-[11px] font-bold text-slate-300 shrink-0">
                            Draw: {anomalyOdysseyVm.totals.totalPowerDrawW}W
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="rounded-lg bg-[#111826] border border-slate-700/70 p-2 min-w-0">
                            <div className="text-[11px] text-slate-400">Bioferrite</div>
                            <div className="font-extrabold text-amber-200">
                              {anomalyOdysseyVm.totals.bioferriteStock} Stock
                            </div>
                            <div className="text-[11px] text-slate-300 break-words">
                              {anomalyOdysseyVm.totals.totalBioferriteHarvested} Harvested (+
                              {anomalyOdysseyVm.totals.expectedBioferritePerDay}/day)
                            </div>
                          </div>
                          <div className="rounded-lg bg-[#111826] border border-slate-700/70 p-2 min-w-0">
                            <div className="text-[11px] text-slate-400">Dark Research</div>
                            <div className="font-extrabold text-violet-200">
                              {anomalyOdysseyVm.totals.darkResearch} Available
                            </div>
                            <div className="text-[11px] text-slate-300 break-words">
                              {anomalyOdysseyVm.totals.totalDarkResearchEarned} Earned •{' '}
                              {anomalyOdysseyVm.totals.darkStudyBenches} Benches
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Anomaly Containment Cells & Frontier Entities */}
                    <div
                      data-testid="wave38-containment-section"
                      className="rounded-xl bg-[#101722] border border-violet-500/35 p-3 space-y-2.5 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-violet-200">
                            <ShieldAlert className="w-4 h-4 shrink-0" />
                            <span>Anomaly Containment Wing</span>
                          </div>
                          <p className="text-xs text-[#9BB3BA] break-words">
                            Contained: {anomalyOdysseyVm.containedCount} / {anomalyOdysseyVm.totalCellCount}{' '}
                            Cells • Peak Daily Escape Risk: {anomalyOdysseyVm.highestEscapeRiskPct}%
                          </p>
                        </div>
                      </div>

                      {anomalyOdysseyVm.cells.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                          {anomalyOdysseyVm.cells.map((cell) => (
                            <div
                              key={cell.cellUid}
                              data-testid={`wave38-containment-cell-${cell.cellUid}`}
                              className={`rounded-xl border p-2.5 space-y-1.5 min-w-0 ${
                                cell.powerLossSpiked || cell.dailyEscapeRiskPct >= 25
                                  ? 'bg-rose-950/35 border-rose-500/55'
                                  : 'bg-[#172131] border-slate-700/80'
                              }`}
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                                <span className="text-xs font-extrabold text-[#F1EDE2] break-words">
                                  {cell.cellLabel}: {cell.entityName}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold self-start sm:self-center shrink-0 ${
                                    cell.powerLossSpiked
                                      ? 'bg-rose-900/85 text-rose-100 border border-rose-400/50'
                                      : cell.dailyEscapeRiskPct >= 15
                                        ? 'bg-amber-950/80 text-amber-200 border border-amber-500/45'
                                        : 'bg-emerald-950/75 text-emerald-200 border border-emerald-500/40'
                                  }`}
                                >
                                  Escape Risk {cell.dailyEscapeRiskPct}%/day
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-300 break-words">
                                Containment Strength: {cell.effectiveContainmentStrength} vs Required{' '}
                                {cell.requiredContainment} • Severity: {cell.escapeSeverityLabel}
                              </div>
                              <div className="text-[11px] text-slate-400 break-words">
                                Hull {cell.hp}/{cell.maxHp} •{' '}
                                {cell.hasInhibitor ? 'Electric Inhibitor Active' : 'No Inhibitor'} •{' '}
                                {cell.hasHarvester
                                  ? `Harvester (+${cell.expectedBioferritePerDay} Bioferrite/day)`
                                  : 'No Harvester'}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400 break-words">
                          No Containment Cells built yet. Awaken the Void Monolith and build powered Containment Cells to study Frontier Anomalies.
                        </p>
                      )}

                      {/* 4 Canonical Frontier Anomalies Roster */}
                      <div
                        data-testid="wave38-anomaly-roster"
                        className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 min-w-0"
                      >
                        {anomalyOdysseyVm.entityRoster.map((ent) => (
                          <div
                            key={ent.id}
                            className="rounded-lg bg-[#151E2C] border border-slate-700/70 px-2.5 py-1.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[11px] min-w-0"
                          >
                            <span className="font-bold text-[#F1EDE2] break-words">
                              {ent.name} (Level {ent.minMonolithLevel}+ • {ent.escapeSeverityLabel})
                            </span>
                            <span className="text-slate-300 shrink-0">
                              Held: {ent.containedCount} • +{ent.bioferritePerDay} Bioferrite/d
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Modular Gravship Tier Readiness */}
                    <div
                      data-testid="wave38-gravship-section"
                      className="rounded-xl bg-[#101722] border border-sky-500/35 p-3 space-y-2.5 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-sky-200">
                            <Plane className="w-4 h-4 shrink-0" />
                            <span>Modular Gravship Readiness</span>
                          </div>
                          <p className="text-xs text-[#9BB3BA] break-words">
                            Hull: {anomalyOdysseyVm.gravship.hull}/{anomalyOdysseyVm.gravship.maxHull} (
                            {anomalyOdysseyVm.gravship.hullPct}%) • Fuel:{' '}
                            {anomalyOdysseyVm.gravship.fuelChemfuel}/
                            {anomalyOdysseyVm.gravship.fuelCapacity} Chemfuel • Range:{' '}
                            {anomalyOdysseyVm.gravship.maxRangeTiles} tiles • Crew Berths:{' '}
                            {anomalyOdysseyVm.gravship.availableCrewCount} ready /{' '}
                            {anomalyOdysseyVm.gravship.maxCrew} max
                          </p>
                        </div>
                        <span
                          data-testid="wave38-gravship-status"
                          className={`px-2.5 py-1 rounded-full text-xs font-extrabold border self-start sm:self-center shrink-0 ${
                            anomalyOdysseyVm.gravship.activeExpedition
                              ? 'bg-amber-950/80 text-amber-200 border-amber-400/50'
                              : anomalyOdysseyVm.gravship.launchReady
                                ? 'bg-emerald-950/80 text-emerald-200 border-emerald-400/50'
                                : 'bg-slate-800/80 text-slate-300 border-slate-600/60'
                          }`}
                        >
                          {anomalyOdysseyVm.gravship.statusLabel}
                        </span>
                      </div>

                      {anomalyOdysseyVm.gravship.activeExpedition && (
                        <div
                          data-testid="wave38-active-expedition"
                          className="rounded-lg bg-sky-950/60 border border-sky-400/45 px-3 py-2 text-xs text-sky-100 break-words"
                        >
                          Active Hop: {anomalyOdysseyVm.gravship.activeExpedition.landmarkName} —{' '}
                          {anomalyOdysseyVm.gravship.activeExpedition.crewCount} Crew,{' '}
                          {anomalyOdysseyVm.gravship.activeExpedition.chemfuelSpent} Chemfuel burned
                          (Returns Day {anomalyOdysseyVm.gravship.activeExpedition.returnDay})
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                        {anomalyOdysseyVm.gravship.modules.map((mod) => (
                          <div
                            key={mod.id}
                            data-testid={`wave38-gravship-module-${mod.id}`}
                            className="rounded-lg bg-[#162030] border border-slate-700/80 p-2.5 space-y-1 min-w-0"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                              <span className="text-xs font-extrabold text-[#F1EDE2] break-words">
                                {mod.name}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-bold self-start sm:self-center shrink-0 ${
                                  mod.ready
                                    ? 'bg-sky-950/80 text-sky-200 border border-sky-400/45'
                                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                                }`}
                              >
                                {mod.statusLabel}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-300 break-words">{mod.summary}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 5 Odyssey Frontier Landmarks with 1-Tap Paid Launch Actions */}
                    <div
                      data-testid="wave38-landmarks-section"
                      className="rounded-xl bg-[#101722] border border-amber-500/35 p-3 space-y-2.5 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-200">
                            <Compass className="w-4 h-4 shrink-0" />
                            <span>Odyssey Frontier Landmarks (5 Destinations)</span>
                          </div>
                          <p className="text-xs text-[#9BB3BA] break-words">
                            Safety Rating: {anomalyOdysseyVm.gravship.safetyRating} • Completed Hops:{' '}
                            {anomalyOdysseyVm.gravship.totalHopsCompleted}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 min-w-0">
                        {anomalyOdysseyVm.landmarks.map((lm) => (
                          <div
                            key={lm.id}
                            data-testid={`wave38-landmark-card-${lm.id}`}
                            className="rounded-xl bg-[#162030] border border-slate-700/80 p-3 space-y-2 min-w-0"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-[#F1EDE2] break-words">
                                  {lm.name}
                                </div>
                                <div className="text-[11px] text-slate-300 break-words">
                                  {lm.distanceTiles} tiles • {lm.tripDays}d round-trip • Min{' '}
                                  {lm.minCrew} Crew • Hazard {lm.hazardRating}
                                  {lm.visits > 0
                                    ? ` • Visits: ${lm.visits}${lm.lastOutcomeLabel ? ` (${lm.lastOutcomeLabel})` : ''}`
                                    : ''}
                                </div>
                              </div>
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-950/75 text-amber-200 border border-amber-500/40 self-start sm:self-center shrink-0">
                                Cost: {lm.costLabel}
                              </span>
                            </div>

                            <p className="text-[11px] text-slate-300 break-words">
                              {lm.description}
                            </p>
                            <div className="text-[11px] text-emerald-200/90 break-words">
                              Salvage: {lm.salvageLabel}
                              {lm.bonusDarkResearch > 0
                                ? ` • +${lm.bonusDarkResearch} Dark Research`
                                : ''}
                            </div>

                            <button
                              type="button"
                              data-testid={`wave38-launch-landmark-${lm.id}`}
                              disabled={!lm.canLaunch}
                              title={lm.disabledReason ?? undefined}
                              onClick={() => handleLaunchOdysseyExpedition(lm.id)}
                              className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-violet-900/80 hover:bg-violet-800/90 border border-violet-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                            >
                              <span>Launch Gravship to {lm.name}</span>
                              {lm.disabledReason && (
                                <span className="text-[11px] font-semibold">
                                  {lm.disabledReason}
                                </span>
                              )}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>

                  {/* ========================================================== */}
                  {/* WAVE 41 TRACK 3: ACTIVE SIEGE COUNTER-BATTERY & INTEL      */}
                  {/* ========================================================== */}
                  <section
                    data-testid="wave41-siege-command-panel"
                    className="rounded-2xl bg-[#141D26] border border-rose-500/40 p-3 sm:p-4 space-y-3 min-w-0"
                  >
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-extrabold text-rose-200">
                          <Crosshair className="w-4 h-4 text-rose-400 shrink-0" />
                          <span className="break-words">
                            Active Siege Counter-Battery & Tactical Threat Intel
                          </span>
                        </div>
                        <p className="text-xs text-[#9BB3BA] break-words">
                          Day {siegeCommandVm.day} • Perimeter Vulnerability:{' '}
                          {siegeCommandVm.vulnerability.rating} ({siegeCommandVm.vulnerability.score}
                          /100) • Weakest Flank: {siegeCommandVm.vulnerability.weakestFlankLabel}
                        </p>
                      </div>
                      <span
                        data-testid="wave41-siege-threat-badge"
                        className={`px-2.5 py-1 rounded-full text-xs font-extrabold border self-start sm:self-center shrink-0 ${
                          siegeCommandVm.threatLevel === 'critical'
                            ? 'bg-rose-950/85 text-rose-200 border-rose-500/60'
                            : siegeCommandVm.threatLevel === 'high'
                              ? 'bg-amber-950/85 text-amber-200 border-amber-500/60'
                              : siegeCommandVm.threatLevel === 'elevated'
                                ? 'bg-yellow-950/75 text-yellow-200 border-yellow-500/50'
                                : 'bg-emerald-950/75 text-emerald-200 border-emerald-500/45'
                        }`}
                      >
                        Threat: {siegeCommandVm.threatLevelLabel}
                      </span>
                    </div>

                    {siegeCmdFeedback && (
                      <div
                        data-testid="wave41-siege-feedback"
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold break-words ${
                          siegeCmdFeedback.tone === 'good'
                            ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
                            : 'bg-amber-950/70 border-amber-500/50 text-amber-200'
                        }`}
                      >
                        {siegeCmdFeedback.text}
                      </div>
                    )}

                    {/* Active Siege Status & Enemy Mortar Shelling Countdown */}
                    <div
                      data-testid="wave41-siege-active-status"
                      className="rounded-xl bg-[#101722] border border-slate-700/80 p-3 space-y-2.5 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-rose-200">
                            <ShieldAlert className="w-4 h-4 shrink-0" />
                            <span>
                              {siegeCommandVm.activeRaid
                                ? `Active Raid: ${siegeCommandVm.activeRaid.archetypeLabel}`
                                : 'Perimeter Status: No Active Siege'}
                            </span>
                          </div>
                          {siegeCommandVm.activeRaid ? (
                            <p className="text-xs text-slate-300 break-words">
                              {siegeCommandVm.activeRaid.factionName} •{' '}
                              {siegeCommandVm.activeRaid.flankLabel} Flank • Phase:{' '}
                              {siegeCommandVm.activeRaid.phaseLabel} •{' '}
                              {siegeCommandVm.activeRaid.raidersAlive}/
                              {siegeCommandVm.activeRaid.raiderCountInitial} Raiders Active
                            </p>
                          ) : (
                            <p className="text-xs text-[#9BB3BA] break-words">
                              Most likely incoming threat:{' '}
                              {siegeCommandVm.vulnerability.recommendedArchetypeLabel} •{' '}
                              {siegeCommandVm.totals.totalRaidsLaunched} Raids Logged •{' '}
                              {siegeCommandVm.totals.totalCounterBatteryWins} Counter-Battery Wins
                            </p>
                          )}
                        </div>
                        {siegeCommandVm.activeRaid && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-950/80 text-rose-200 border border-rose-500/45 self-start sm:self-center shrink-0">
                            {siegeCommandVm.activeRaid.archetypeLabel}
                          </span>
                        )}
                      </div>

                      {siegeCommandVm.activeRaid?.sapperIntel && (
                        <div className="rounded-lg bg-amber-950/40 border border-amber-500/40 px-2.5 py-2 text-xs text-amber-100 break-words">
                          <span className="font-bold">Sapper Intel: </span>
                          {siegeCommandVm.activeRaid.sapperIntel}
                        </div>
                      )}

                      {siegeCommandVm.activeRaid?.breacherIntel && (
                        <div className="rounded-lg bg-violet-950/40 border border-violet-500/40 px-2.5 py-2 text-xs text-violet-100 break-words">
                          <span className="font-bold">Breacher Intel: </span>
                          {siegeCommandVm.activeRaid.breacherIntel}
                        </div>
                      )}

                      {/* Enemy Mortar Shelling Countdown (18s cadence) */}
                      <div
                        data-testid="wave41-mortar-shelling-countdown"
                        className="rounded-lg bg-[#162030] border border-rose-500/35 p-2.5 space-y-1.5 min-w-0"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-200">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Enemy Mortar Shelling Countdown (
                              {siegeCommandVm.activeRaid?.mortarCamp?.cadenceLabel ??
                                `${ENEMY_MORTAR_SHELL_INTERVAL_SEC}s cadence`}
                              )
                            </span>
                          </div>
                          <span className="text-xs font-extrabold text-rose-200 shrink-0">
                            {siegeCommandVm.activeRaid?.mortarCamp
                              ? siegeCommandVm.activeRaid.mortarCamp.status === 'staging'
                                ? `Staging: ${siegeCommandVm.activeRaid.mortarCamp.stagingRemainingSec}s`
                                : siegeCommandVm.activeRaid.mortarCamp.status === 'shelling'
                                  ? `Next Volley: ${siegeCommandVm.activeRaid.mortarCamp.nextShellCountdownSec}s`
                                  : siegeCommandVm.activeRaid.mortarCamp.statusLabel
                              : 'Standby (18s cadence)'}
                          </span>
                        </div>
                        {siegeCommandVm.activeRaid?.mortarCamp ? (
                          <div className="text-[11px] text-slate-300 break-words">
                            Camp ({siegeCommandVm.activeRaid.mortarCamp.x},{' '}
                            {siegeCommandVm.activeRaid.mortarCamp.y}) on{' '}
                            {siegeCommandVm.activeRaid.mortarCamp.flankLabel} Flank •{' '}
                            {siegeCommandVm.activeRaid.mortarCamp.operationalMortars}/
                            {siegeCommandVm.activeRaid.mortarCamp.totalMortars} Enemy Mortars •{' '}
                            {siegeCommandVm.activeRaid.mortarCamp.intactSandbags}/
                            {siegeCommandVm.activeRaid.mortarCamp.totalSandbags} Sandbags •{' '}
                            {siegeCommandVm.activeRaid.mortarCamp.enemyShellsRemaining} Enemy Shells
                            Left
                            {siegeCommandVm.activeRaid.mortarCamp.ammoCookoffTriggered
                              ? ' • Ammo Cook-Off Triggered'
                              : ''}
                          </div>
                        ) : (
                          <div className="text-[11px] text-[#9BB3BA] break-words">
                            No fortified enemy mortar battery is currently shelling the colony.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Turret Blind-Spot Vulnerability Rating */}
                    <div
                      data-testid="wave41-turret-vulnerability-card"
                      className="rounded-xl bg-[#101722] border border-amber-500/35 p-3 space-y-2 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-200">
                          <Target className="w-4 h-4 shrink-0" />
                          <span>Turret Blind-Spot Vulnerability</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-950/75 text-amber-200 border border-amber-500/40 self-start sm:self-center shrink-0">
                          {siegeCommandVm.vulnerability.rating} (
                          {siegeCommandVm.vulnerability.score}/100)
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs min-w-0">
                        <div className="rounded-lg bg-[#162030] border border-slate-700/75 p-2 min-w-0">
                          <div className="text-[11px] text-[#9BB3BA]">Wall Coverage</div>
                          <div className="font-bold text-[#F1EDE2] break-words">
                            {siegeCommandVm.vulnerability.turretCoveredWallCount}/
                            {siegeCommandVm.vulnerability.totalWallsEvaluated} Covered (
                            {siegeCommandVm.vulnerability.blindSpotPct}% Blind Spot)
                          </div>
                        </div>
                        <div className="rounded-lg bg-[#162030] border border-slate-700/75 p-2 min-w-0">
                          <div className="text-[11px] text-[#9BB3BA]">Active Defenses</div>
                          <div className="font-bold text-[#F1EDE2] break-words">
                            {siegeCommandVm.vulnerability.activeTurretCount} Turrets •{' '}
                            {siegeCommandVm.vulnerability.colonyMortarCount} Mortars
                          </div>
                        </div>
                        <div className="rounded-lg bg-[#162030] border border-slate-700/75 p-2 min-w-0">
                          <div className="text-[11px] text-[#9BB3BA]">Weakest Flank</div>
                          <div className="font-bold text-[#F1EDE2] break-words">
                            {siegeCommandVm.vulnerability.weakestFlankLabel} Flank
                          </div>
                        </div>
                      </div>
                      {siegeCommandVm.vulnerability.bestSapperTargetSummary && (
                        <p className="text-[11px] text-slate-300 break-words">
                          <span className="font-bold text-amber-200">Primary Blind Spot: </span>
                          {siegeCommandVm.vulnerability.bestSapperTargetSummary}
                        </p>
                      )}
                      {siegeCommandVm.vulnerability.empClusterSummary && (
                        <p className="text-[11px] text-violet-200 break-words">
                          <span className="font-bold">EMP Breacher Risk: </span>
                          {siegeCommandVm.vulnerability.empClusterSummary}
                        </p>
                      )}
                    </div>

                    {/* 4 Raid Archetype Threat Matrix */}
                    <div
                      data-testid="wave41-archetype-intel-grid"
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0"
                    >
                      {siegeCommandVm.archetypeIntel.map((arch) => (
                        <div
                          key={arch.id}
                          data-testid={`wave41-archetype-card-${arch.id}`}
                          className={`rounded-xl border p-2.5 space-y-1 min-w-0 ${
                            arch.isActive
                              ? 'bg-rose-950/45 border-rose-500/60'
                              : 'bg-[#101722] border-slate-700/75'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                            <span className="text-xs font-extrabold text-[#F1EDE2] break-words">
                              {arch.label}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold self-start sm:self-center shrink-0 ${
                                arch.isActive
                                  ? 'bg-rose-900/85 text-rose-100 border border-rose-400/50'
                                  : arch.unlocked
                                    ? 'bg-amber-950/75 text-amber-200 border border-amber-500/40'
                                    : 'bg-slate-800/80 text-slate-300 border border-slate-600/50'
                              }`}
                            >
                              {arch.isActive
                                ? 'Active'
                                : arch.unlocked
                                  ? 'Unlocked'
                                  : `Day ${arch.minDay}+`}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 break-words">{arch.summary}</p>
                        </div>
                      ))}
                    </div>

                    {/* 1-Tap Paid Counter-Battery & Sortie Assault Controls */}
                    <div
                      data-testid="wave41-counter-battery-controls"
                      className="rounded-xl bg-[#101722] border border-rose-500/35 p-3 space-y-2.5 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-rose-200">
                          <Flame className="w-4 h-4 shrink-0" />
                          <span>Fire Counter-Battery & Order Sortie Assault</span>
                        </div>
                        <span className="text-[11px] text-[#9BB3BA] break-words">
                          Ready Combatants: {siegeCommandVm.sortieAssault.availableColonists}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0">
                        {siegeCommandVm.counterBattery.shellOptions.map((opt) => (
                          <button
                            key={opt.kind}
                            type="button"
                            data-testid={`wave41-fire-counter-battery-${opt.kind}`}
                            disabled={!opt.canFire}
                            title={opt.disabledReason ?? opt.effectSummary}
                            onClick={() => handleFireCounterBattery(opt.kind)}
                            className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-rose-900/80 hover:bg-rose-800/90 border border-rose-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                          >
                            <span>Fire Counter-Battery ({opt.shortLabel})</span>
                            <span className="text-[11px] font-semibold">
                              {opt.disabledReason ?? opt.costLabel}
                            </span>
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        data-testid="wave41-order-sortie-assault"
                        disabled={!siegeCommandVm.sortieAssault.canOrder}
                        title={siegeCommandVm.sortieAssault.disabledReason ?? undefined}
                        onClick={handleOrderSortieAssault}
                        className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-amber-900/80 hover:bg-amber-800/90 border border-amber-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                      >
                        <span>
                          Order Sortie Assault (
                          {siegeCommandVm.sortieAssault.estimatedAssaultDamage > 0
                            ? `Est. ${siegeCommandVm.sortieAssault.estimatedAssaultDamage} Dmg`
                            : 'Sally Squad'}
                          )
                        </span>
                        <span className="text-[11px] font-semibold">
                          {siegeCommandVm.sortieAssault.disabledReason ??
                            siegeCommandVm.sortieAssault.costLabel}
                        </span>
                      </button>
                    </div>
                  </section>

                  {/* ============================================================== */}
                  {/* WAVE 45 TRACK 4: MARITIME HARBOR, VIKING PARLEY & MARKET       */}
                  {/* ============================================================== */}
                  <section
                    data-testid="wave45-maritime-port-panel"
                    className="rounded-2xl bg-[#111C26] border border-sky-500/45 p-3.5 space-y-3 min-w-0"
                  >
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-sky-300">
                          <Anchor className="w-3.5 h-3.5 shrink-0" />
                          <span>Maritime Harbor, Viking Parley &amp; Norland Market</span>
                        </div>
                        <h3 className="rim-display text-base sm:text-lg font-bold text-[#F1EDE2] break-words">
                          Coastal Wharf &amp; Sea-Lane Exchange
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <span
                          data-testid="wave45-harbor-status"
                          className={`px-2.5 py-1 rounded-full text-xs font-extrabold border ${
                            maritimePortVm.galleon.docked
                              ? 'bg-sky-950/80 text-sky-200 border-sky-400/55'
                              : 'bg-slate-800/80 text-slate-200 border-slate-600/60'
                          }`}
                        >
                          {maritimePortVm.galleon.docked
                            ? 'Galleon Docked'
                            : 'Wharf Open'}
                        </span>
                        <span
                          data-testid="wave45-market-speculation-badge"
                          className={`px-2.5 py-1 rounded-full text-xs font-extrabold border ${
                            maritimePortVm.marketSpeculation.tone === 'danger'
                              ? 'bg-rose-950/85 text-rose-200 border-rose-400/60'
                              : maritimePortVm.marketSpeculation.tone === 'warn'
                                ? 'bg-amber-950/80 text-amber-200 border-amber-400/55'
                                : 'bg-emerald-950/75 text-emerald-200 border-emerald-500/45'
                          }`}
                        >
                          {maritimePortVm.marketSpeculation.badgeLabel} ({maritimePortVm.marketSpeculation.lowestMultiplierPct}%)
                        </span>
                      </div>
                    </div>

                    {/* Regional Climate Shock Weather Banner */}
                    <div
                      data-testid="wave45-climate-shock-banner"
                      role={maritimePortVm.climateShock.tone === 'hazard' ? 'alert' : undefined}
                      className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0 ${
                        maritimePortVm.climateShock.tone === 'hazard'
                          ? 'bg-rose-950/55 border-rose-400/55'
                          : maritimePortVm.climateShock.tone === 'boom'
                            ? 'bg-emerald-950/50 border-emerald-400/50'
                            : 'bg-[#162330] border-sky-500/30'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-extrabold text-[#F1EDE2] break-words">
                            Sea Weather: {maritimePortVm.climateShock.label}
                          </span>
                          <span className="text-[11px] font-bold text-slate-300">
                            • {maritimePortVm.climateShock.remainingDays}d remaining
                          </span>
                        </div>
                        <p className="text-xs text-[#B6C5D1] break-words">
                          {maritimePortVm.climateShock.summary}
                        </p>
                      </div>
                      {maritimePortVm.climateShock.raiderForceBonusPct > 0 && (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-rose-900/85 text-rose-100 border border-rose-400/55 self-start sm:self-center shrink-0">
                          +{maritimePortVm.climateShock.raiderForceBonusPct}% Sea-Raider Force
                        </span>
                      )}
                    </div>

                    {/* Action Feedback Banner */}
                    {maritimeFeedback && (
                      <div
                        data-testid="wave45-maritime-feedback"
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold break-words ${
                          maritimeFeedback.tone === 'good'
                            ? 'bg-emerald-950/75 border-emerald-500/55 text-emerald-100'
                            : maritimeFeedback.tone === 'info'
                              ? 'bg-sky-950/75 border-sky-500/55 text-sky-100'
                              : 'bg-amber-950/75 border-amber-500/55 text-amber-100'
                        }`}
                      >
                        {maritimeFeedback.text}
                      </div>
                    )}

                    {/* Active Viking Longship Sea-Raider Card */}
                    <div
                      data-testid="wave45-viking-raider-card"
                      className={`rounded-xl border p-3 space-y-2.5 min-w-0 ${
                        maritimePortVm.vikingRaid.active
                          ? 'bg-rose-950/45 border-rose-400/60'
                          : 'bg-[#101924] border-slate-700/70'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-rose-200">
                            <ShieldAlert className="w-4 h-4 shrink-0" />
                            <span>
                              {maritimePortVm.vikingRaid.active
                                ? `Viking Longship Sea-Raiders: ${maritimePortVm.vikingRaid.clanName}`
                                : 'Viking Sea-Lane Watch'}
                            </span>
                          </div>
                          <p className="text-xs text-[#CBD8D9] break-words mt-0.5">
                            {maritimePortVm.vikingRaid.active
                              ? `${maritimePortVm.vikingRaid.warlordName} leads ${maritimePortVm.vikingRaid.longshipCount} longships off the coast. Demand: ${maritimePortVm.vikingRaid.tributeRequirementLabel}.`
                              : `Coastal waters clear. Defense Power: ${maritimePortVm.vikingRaid.colonyDefensePower} • Repelled ${maritimePortVm.vikingRaid.raidsRepelled} • Parleyed ${maritimePortVm.vikingRaid.raidsParleyed}.`}
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-slate-900/80 text-amber-200 border border-amber-400/45 self-start sm:self-center shrink-0">
                          {maritimePortVm.vikingRaid.deadlineLabel}
                        </span>
                      </div>

                      {maritimePortVm.vikingRaid.active && (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs min-w-0">
                            <div className="rounded-lg bg-[#111924] border border-rose-500/35 px-2.5 py-1.5 min-w-0">
                              <div className="text-[11px] text-slate-300">Raid Power</div>
                              <div className="font-extrabold text-rose-200">
                                {maritimePortVm.vikingRaid.effectiveRaiderForce}
                              </div>
                            </div>
                            <div className="rounded-lg bg-[#111924] border border-sky-500/35 px-2.5 py-1.5 min-w-0">
                              <div className="text-[11px] text-slate-300">Coastal Defense</div>
                              <div className="font-extrabold text-sky-200">
                                {maritimePortVm.vikingRaid.colonyDefensePower}
                              </div>
                            </div>
                            <div className="rounded-lg bg-[#111924] border border-amber-500/35 px-2.5 py-1.5 min-w-0">
                              <div className="text-[11px] text-slate-300">Tribute Demand</div>
                              <div className="font-extrabold text-amber-200 break-words">
                                {maritimePortVm.vikingRaid.tributeRequirementLabel}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0">
                            <button
                              type="button"
                              data-testid="wave45-viking-pay-tribute"
                              disabled={!maritimePortVm.vikingRaid.canPayTribute}
                              title={
                                maritimePortVm.vikingRaid.tributeShortfallReason ??
                                `Pay ${maritimePortVm.vikingRaid.tributeRequirementLabel}`
                              }
                              onClick={() => handleVikingParley('pay_tribute')}
                              className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-amber-900/80 hover:bg-amber-800/90 border border-amber-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                            >
                              <span>Pay Tribute Parley</span>
                              <span className="text-[11px] font-semibold">
                                {maritimePortVm.vikingRaid.tributeShortfallReason ??
                                  maritimePortVm.vikingRaid.tributeRequirementLabel}
                              </span>
                            </button>

                            <button
                              type="button"
                              data-testid="wave45-viking-rally-defense"
                              disabled={!maritimePortVm.vikingRaid.canRallyDefense}
                              title={
                                maritimePortVm.vikingRaid.defenseDisabledReason ??
                                `Defend with ${maritimePortVm.vikingRaid.colonyDefensePower} power`
                              }
                              onClick={() => handleVikingParley('defend_clash')}
                              className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-rose-900/80 hover:bg-rose-800/90 border border-rose-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                            >
                              <span>Rally Coastal Defense</span>
                              <span className="text-[11px] font-semibold">
                                {maritimePortVm.vikingRaid.defenseDisabledReason ??
                                  `Defense ${maritimePortVm.vikingRaid.colonyDefensePower} vs ${maritimePortVm.vikingRaid.effectiveRaiderForce}`}
                              </span>
                            </button>

                            <button
                              type="button"
                              data-testid="wave45-viking-federation-escort"
                              disabled={!maritimePortVm.vikingRaid.canRequestEscort}
                              title={
                                maritimePortVm.vikingRaid.escortDisabledReason ??
                                `Hire escort for ${maritimePortVm.vikingRaid.escortFee} Silver (+${maritimePortVm.vikingRaid.escortBonus} Defense)`
                              }
                              onClick={() => handleVikingParley('federation_escort')}
                              className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-sky-900/80 hover:bg-sky-800/90 border border-sky-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                            >
                              <span>Federation Escort</span>
                              <span className="text-[11px] font-semibold">
                                {maritimePortVm.vikingRaid.escortDisabledReason ??
                                  `${maritimePortVm.vikingRaid.escortFee} Silver (+${maritimePortVm.vikingRaid.escortBonus} Def)`}
                              </span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Docked Merchant Galleon Trade Summary */}
                    <div
                      data-testid="wave45-galleon-trade-card"
                      className="rounded-xl bg-[#101924] border border-sky-500/35 p-3 space-y-2.5 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold text-sky-200">
                            <Ship className="w-4 h-4 shrink-0" />
                            <span className="break-words">
                              {maritimePortVm.galleon.docked
                                ? `${maritimePortVm.galleon.name} — ${maritimePortVm.galleon.captainName}`
                                : 'No Merchant Galleon Anchored'}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#9BB3BA] break-words mt-0.5">
                            {maritimePortVm.galleon.docked
                              ? `${maritimePortVm.galleon.factionLabel} (${maritimePortVm.galleon.stanceLabel}) • Vessel Purse: ${maritimePortVm.galleon.silverPurse} Silver • Colony Silver: ${maritimePortVm.colonyInventory.silver}`
                              : `Coastal wharf awaits the next merchant arrival • Colony Silver: ${maritimePortVm.colonyInventory.silver}`}
                          </p>
                        </div>
                        <span
                          data-testid="wave45-galleon-countdown"
                          className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-sky-950/80 text-sky-200 border border-sky-400/45 self-start sm:self-center shrink-0"
                        >
                          {maritimePortVm.galleon.stayCountdownLabel}
                        </span>
                      </div>

                      {/* Zero-Arbitrage Commodity Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                        {maritimePortVm.quotes.map((q) => (
                          <div
                            key={q.id}
                            data-testid={`wave45-commodity-card-${q.id}`}
                            className="rounded-xl bg-[#152130] border border-slate-700/75 p-2.5 space-y-2 min-w-0"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                              <span className="text-xs font-extrabold text-[#F1EDE2] break-words">
                                {q.label}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold self-start sm:self-center shrink-0 ${
                                  q.alertLevel === 'crash_warning'
                                    ? 'bg-rose-950/85 text-rose-200 border border-rose-400/55'
                                    : q.alertLevel === 'saturated' || q.alertLevel === 'elevated'
                                      ? 'bg-amber-950/80 text-amber-200 border border-amber-400/50'
                                      : 'bg-emerald-950/75 text-emerald-200 border border-emerald-500/40'
                                }`}
                              >
                                {q.alertLabel} • {q.marketCapPct}%
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-[#CBD8D9]">
                              <span>
                                Buy <strong className="text-amber-200">{q.buyPrice}</strong> / Sell{' '}
                                <strong className="text-emerald-200">{q.sellPrice}</strong> Silver
                              </span>
                              <span className="text-slate-300">
                                Ship {q.galleonStock} • Colony {q.colonyStock}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-1.5 min-w-0">
                              <button
                                type="button"
                                data-testid={`wave45-trade-buy-${q.id}`}
                                disabled={!q.canBuy}
                                title={
                                  q.buyDisabledReason ??
                                  `Buy ${q.tradeQty} ${q.label} for ${q.buyPrice * q.tradeQty} Silver`
                                }
                                onClick={() => handleMaritimeTrade('buy', q.id, q.tradeQty)}
                                className="min-h-[44px] w-full px-2 py-1.5 rounded-lg bg-sky-900/80 hover:bg-sky-800/90 border border-sky-400/50 text-[11px] font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                              >
                                <span>Buy {q.tradeQty}</span>
                                <span className="text-[10px] font-semibold">
                                  {q.buyDisabledReason ?? `${q.buyPrice * q.tradeQty} Silver`}
                                </span>
                              </button>

                              <button
                                type="button"
                                data-testid={`wave45-trade-sell-${q.id}`}
                                disabled={!q.canSell}
                                title={
                                  q.sellDisabledReason ??
                                  `Sell ${q.tradeQty} ${q.label} for ${q.sellPrice * q.tradeQty} Silver`
                                }
                                onClick={() => handleMaritimeTrade('sell', q.id, q.tradeQty)}
                                className="min-h-[44px] w-full px-2 py-1.5 rounded-lg bg-emerald-900/80 hover:bg-emerald-800/90 border border-emerald-400/50 text-[11px] font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                              >
                                <span>Sell {q.tradeQty}</span>
                                <span className="text-[10px] font-semibold">
                                  {q.sellDisabledReason ?? `+${q.sellPrice * q.tradeQty} Silver`}
                                </span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Norland Market Saturation & Speculation Summary */}
                    <div
                      data-testid="wave45-market-saturation-summary"
                      className="rounded-xl bg-[#101924] border border-slate-700/75 p-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        {maritimePortVm.marketSpeculation.hasAlert ? (
                          <TrendingDown className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                        ) : (
                          <TrendingUp className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                        )}
                        <p className="text-xs text-[#CBD8D9] break-words">
                          <strong className="text-[#F1EDE2]">Norland Market Cap: </strong>
                          {maritimePortVm.marketSpeculation.summary}
                        </p>
                      </div>
                      <span className="text-[11px] font-bold text-slate-300 shrink-0">
                        Fair Zero-Arbitrage Spread
                      </span>
                    </div>
                  </section>

                  {/* ============================================================== */}
                  {/* WAVE 50 TRACK 2: FRONTIER DAUGHTER COLONIES & OFF-WORLD LAUNCH */}
                  {/* ============================================================== */}
                  <section
                    data-testid="wave50-offworld-colonies-panel"
                    className="rounded-2xl bg-[#101824] border border-indigo-400/45 p-3.5 space-y-3 min-w-0"
                  >
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-indigo-300">
                          <Rocket className="w-3.5 h-3.5 shrink-0" />
                          <span>Frontier Daughter Colonies &amp; Off-World Ascension</span>
                        </div>
                        <h3 className="rim-display text-base sm:text-lg font-bold text-[#F1EDE2] break-words">
                          Territory Expansion &amp; Exoplanet Star-Launch
                        </h3>
                        <p className="text-xs text-[#9FB4C2] break-words mt-0.5">
                          World #{offworldVm.legacy.worldNumber} · {offworldVm.legacy.currentPlanetName}
                          {offworldVm.legacy.worldsAscended > 0
                            ? ` · ${offworldVm.legacy.worldsAscended} World${offworldVm.legacy.worldsAscended === 1 ? '' : 's'} Ascended`
                            : ''}
                          {offworldVm.legacy.alliedStarFederationPartners > 0
                            ? ` · ${offworldVm.legacy.alliedStarFederationPartners} Allied Star-Federation Partner${offworldVm.legacy.alliedStarFederationPartners === 1 ? '' : 's'}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <span
                          data-testid="wave50-daughter-count-badge"
                          className={`px-2.5 py-1 rounded-full text-xs font-extrabold border ${
                            offworldVm.activeRaidCount > 0
                              ? 'bg-rose-950/85 text-rose-200 border-rose-400/60'
                              : offworldVm.activeColonyCount > 0
                                ? 'bg-emerald-950/80 text-emerald-200 border-emerald-400/55'
                                : 'bg-slate-800/80 text-slate-200 border-slate-600/60'
                          }`}
                        >
                          {offworldVm.activeColonyCount}/{offworldVm.maxColonyCount} Daughter Colonies
                        </span>
                        <span
                          data-testid="wave50-legacy-world-badge"
                          className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-indigo-950/80 text-indigo-200 border border-indigo-400/55"
                        >
                          World #{offworldVm.legacy.worldNumber} · {offworldVm.legacy.totalLegacyPrestige} Prestige
                        </span>
                        {offworldVm.activeRaidCount > 0 && (
                          <span
                            data-testid="wave50-frontier-raid-badge"
                            role="alert"
                            className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-gradient-to-r from-rose-900/90 to-amber-900/90 text-amber-100 border border-amber-400/65"
                          >
                            {offworldVm.activeRaidCount} Frontier Raid{offworldVm.activeRaidCount === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Action Feedback Banner */}
                    {offworldFeedback && (
                      <div
                        data-testid="wave50-offworld-feedback"
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold break-words ${
                          offworldFeedback.tone === 'good'
                            ? 'bg-emerald-950/75 border-emerald-500/55 text-emerald-100'
                            : offworldFeedback.tone === 'info'
                              ? 'bg-sky-950/75 border-sky-500/55 text-sky-100'
                              : 'bg-amber-950/75 border-amber-500/55 text-amber-100'
                        }`}
                      >
                        {offworldFeedback.text}
                      </div>
                    )}

                    {/* PART 1: DAUGHTER COLONIES ROSTER & FOUNDING DECK */}
                    <div
                      data-testid="wave50-daughter-colonies-section"
                      className="rounded-xl bg-[#0F1724] border border-slate-700/75 p-3 space-y-3 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-200">
                            <Flag className="w-3.5 h-3.5 shrink-0" />
                            <span>Daughter Colonies Roster &amp; Founding Deck</span>
                          </div>
                          <p className="text-[11px] text-[#A9BAC7] break-words mt-0.5">
                            Charter up to {offworldVm.maxColonyCount} specialized outposts on {offworldVm.legacy.currentPlanetName} for steady frontier tribute shipments.
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-slate-900/80 text-slate-200 border border-slate-600/60 self-start sm:self-center shrink-0">
                          {offworldVm.unlocked
                            ? `Founders Ready: ${offworldVm.availableFounderCount}`
                            : `Unlocks Day ${offworldVm.minFoundDay} (${offworldVm.daysUntilUnlock}d left)`}
                        </span>
                      </div>

                      {/* Day 1-11 Locked Notice */}
                      {!offworldVm.unlocked && offworldVm.lockedNotice && (
                        <div
                          data-testid="wave50-daughter-locked-notice"
                          className="rounded-xl bg-slate-900/85 border border-amber-500/40 px-3 py-2.5 flex items-start gap-2 min-w-0"
                        >
                          <Lock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                          <p className="text-xs text-amber-100/95 break-words">
                            {offworldVm.lockedNotice}
                          </p>
                        </div>
                      )}

                      {/* Active Daughter Colonies Roster */}
                      {offworldVm.daughterColonies.length > 0 && (
                        <div
                          data-testid="wave50-active-colonies-roster"
                          className="grid grid-cols-1 gap-2.5 min-w-0"
                        >
                          {offworldVm.daughterColonies.map((col) => (
                            <div
                              key={col.id}
                              data-testid={`wave50-colony-card-${col.id}`}
                              className={`rounded-xl border p-3 space-y-2.5 min-w-0 ${
                                col.raidAlert.active
                                  ? 'bg-rose-950/45 border-rose-400/65'
                                  : col.status === 'damaged'
                                    ? 'bg-amber-950/35 border-amber-400/55'
                                    : 'bg-[#141F2E] border-emerald-500/35'
                              }`}
                            >
                              {col.raidAlert.active && (
                                <div
                                  data-testid={`wave50-colony-raid-alert-${col.id}`}
                                  role="alert"
                                  className="rounded-lg bg-gradient-to-r from-rose-950/90 to-amber-950/85 border border-amber-400/65 px-2.5 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0"
                                >
                                  <div className="flex items-start gap-1.5 min-w-0">
                                    <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                                    <span className="text-xs font-extrabold text-amber-100 break-words">
                                      Frontier Raid Alert: {col.raidAlert.headline}
                                    </span>
                                  </div>
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-900/90 text-rose-100 border border-rose-400/60 self-start sm:self-center shrink-0">
                                    {col.raidAlert.daysRemaining}d window
                                  </span>
                                </div>
                              )}

                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-sm font-extrabold text-[#F1EDE2] break-words">
                                      {col.name}
                                    </span>
                                    <span className="text-[11px] font-semibold text-indigo-200 break-words">
                                      • {col.specializationLabel}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-[#9EB2C0] break-words">
                                    {col.regionName} · Founded Day {col.foundedDay} · Founders:{' '}
                                    {col.founderNames.length > 0 ? col.founderNames.join(', ') : 'Garrison Crew'}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-indigo-950/80 text-indigo-200 border border-indigo-400/50">
                                    Tier {col.tier}/{col.maxTier}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold border ${
                                      col.raidAlert.active
                                        ? 'bg-rose-950/85 text-rose-200 border-rose-400/60'
                                        : col.status === 'damaged'
                                          ? 'bg-amber-950/80 text-amber-200 border-amber-400/55'
                                          : 'bg-emerald-950/75 text-emerald-200 border-emerald-400/50'
                                    }`}
                                  >
                                    {col.statusLabel}
                                  </span>
                                </div>
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs min-w-0">
                                <div className="rounded-lg bg-[#101824] border border-slate-700/70 px-2.5 py-1.5 min-w-0">
                                  <div className="text-[10px] text-slate-300">Garrison</div>
                                  <div className="font-extrabold text-sky-200">{col.garrisonStrength}</div>
                                </div>
                                <div className="rounded-lg bg-[#101824] border border-slate-700/70 px-2.5 py-1.5 min-w-0">
                                  <div className="text-[10px] text-slate-300">Integrity</div>
                                  <div className="font-extrabold text-emerald-200">{col.integrity}%</div>
                                </div>
                                <div className="rounded-lg bg-[#101824] border border-slate-700/70 px-2.5 py-1.5 min-w-0">
                                  <div className="text-[10px] text-slate-300">Tribute Countdown</div>
                                  <div className="font-extrabold text-amber-200 break-words">
                                    {col.tributeCountdownLabel}
                                  </div>
                                </div>
                                <div className="rounded-lg bg-[#101824] border border-slate-700/70 px-2.5 py-1.5 min-w-0">
                                  <div className="text-[10px] text-slate-300">Tribute Yield</div>
                                  <div className="font-extrabold text-[#F1EDE2] break-words">
                                    {col.tributeSummary}
                                  </div>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                                <button
                                  type="button"
                                  data-testid={`wave50-upgrade-colony-${col.id}`}
                                  disabled={!col.upgrade.canUpgrade}
                                  title={
                                    col.upgrade.disabledReason ??
                                    `Upgrade ${col.name} to Tier ${col.upgrade.nextTier} (${col.upgrade.costLabel})`
                                  }
                                  onClick={() => handleUpgradeDaughterColony(col.id)}
                                  className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-indigo-900/80 hover:bg-indigo-800/90 border border-indigo-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                >
                                  <span>
                                    {col.upgrade.isMaxTier
                                      ? `Max Tier ${col.maxTier} Reached`
                                      : `Upgrade to Tier ${col.upgrade.nextTier}`}
                                  </span>
                                  <span className="text-[10px] font-semibold break-words">
                                    {col.upgrade.disabledReason ?? col.upgrade.costLabel}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  data-testid={`wave50-reinforce-colony-${col.id}`}
                                  disabled={!col.reinforce.canReinforce}
                                  title={
                                    col.reinforce.disabledReason ??
                                    `${col.reinforce.actionLabel} (${col.reinforce.costLabel})`
                                  }
                                  onClick={() => handleReinforceDaughterColony(col.id)}
                                  className={`min-h-[44px] w-full px-3 py-2 rounded-xl border text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80 ${
                                    col.reinforce.isUrgentRaidRelief
                                      ? 'bg-gradient-to-r from-rose-800/95 to-amber-800/95 hover:from-rose-700 hover:to-amber-700 border-amber-400/75'
                                      : 'bg-sky-900/80 hover:bg-sky-800/90 border-sky-400/55'
                                  }`}
                                >
                                  <span>{col.reinforce.actionLabel}</span>
                                  <span className="text-[10px] font-semibold break-words">
                                    {col.reinforce.disabledReason ?? col.reinforce.costLabel}
                                  </span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* 3-Specialization Founding Deck */}
                      <div
                        data-testid="wave50-founding-deck"
                        className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0"
                      >
                        {offworldVm.foundingOptions.map((opt) => (
                          <div
                            key={opt.specialization}
                            data-testid={`wave50-spec-card-${opt.specialization}`}
                            className="rounded-xl bg-[#141F2E] border border-slate-700/75 p-2.5 flex flex-col justify-between gap-2 min-w-0"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                                <span className="text-xs font-extrabold text-[#F1EDE2] break-words">
                                  {opt.name}
                                </span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900/85 text-amber-200 border border-amber-400/40 self-start sm:self-center shrink-0">
                                  Every {opt.tributeIntervalDays}d
                                </span>
                              </div>
                              <p className="text-[11px] text-[#9FB4C2] break-words">
                                {opt.summary}
                              </p>
                              <div className="text-[11px] text-emerald-200 font-semibold break-words">
                                Tribute: {opt.tributeScheduleLabel}
                              </div>
                              <div className="text-[11px] text-amber-200/95 break-words">
                                Cost: {opt.costLabel}
                              </div>
                            </div>

                            <button
                              type="button"
                              data-testid={`wave50-found-${opt.specialization}`}
                              disabled={!opt.canFound}
                              title={
                                opt.disabledReason ??
                                `Charter ${opt.name} (${opt.costLabel})`
                              }
                              onClick={() => handleFoundDaughterColony(opt.specialization)}
                              className="min-h-[44px] w-full px-2.5 py-2 rounded-xl bg-emerald-900/80 hover:bg-emerald-800/90 border border-emerald-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                            >
                              <span>Charter {opt.shortLabel}</span>
                              <span className="text-[10px] font-semibold break-words">
                                {opt.disabledReason ?? '1-Tap Founding Dispatch'}
                              </span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* PART 2: OFF-WORLD EXOPLANET MIGRATION DECK */}
                    <div
                      data-testid="wave50-exoplanet-migration-section"
                      className="rounded-xl bg-[#0F1724] border border-cyan-500/35 p-3 space-y-3 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-cyan-200">
                            <Sparkles className="w-3.5 h-3.5 shrink-0" />
                            <span>Off-World Exoplanet Migration Deck</span>
                          </div>
                          <p className="text-[11px] text-[#A9BAC7] break-words mt-0.5">
                            Ascend to 4 charted exoplanets aboard your Modular Starship or Xeno-Drive Gravship, carrying heirlooms into World #{offworldVm.legacy.worldNumber + 1}.
                          </p>
                        </div>
                        <span
                          data-testid="wave50-vessel-readiness-badge"
                          className={`px-2.5 py-1 rounded-full text-xs font-extrabold border self-start sm:self-center shrink-0 ${
                            offworldVm.vessel.anyVesselReady
                              ? 'bg-cyan-950/85 text-cyan-200 border-cyan-400/60'
                              : 'bg-slate-800/85 text-slate-300 border-slate-600/60'
                          }`}
                        >
                          {offworldVm.vessel.vesselLabel}
                        </span>
                      </div>

                      {/* Wave 52 Track 3: Playable Exoplanet Touchdown Transition Deck */}
                      {effectiveLaunchManifest && (
                        <div
                          data-testid="wave52-exoplanet-touchdown-card"
                          className="rounded-xl bg-gradient-to-r from-emerald-950/90 via-cyan-950/85 to-indigo-950/85 border border-emerald-400/65 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-200">
                              <Rocket className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                World #{effectiveLaunchManifest.worldNumber} Orbital Descent Ready
                              </span>
                            </div>
                            <div className="text-sm font-extrabold text-[#F1EDE2] break-words">
                              {wave50SanitizePlainEnglish(effectiveLaunchManifest.exoplanetName)} ·{' '}
                              {wave50SanitizePlainEnglish(effectiveLaunchManifest.dynastyName)}
                            </div>
                            <p className="text-[11px] text-emerald-100/90 break-words">
                              {effectiveLaunchManifest.heirloomFounders.length} Founders ·{' '}
                              {effectiveLaunchManifest.xenoAndroids.length} Xeno-Androids ·{' '}
                              {effectiveLaunchManifest.knowledgeBooks.length} Books ·{' '}
                              {effectiveLaunchManifest.decodedAlienBlueprints.length} Decoded Alien
                              Blueprints. Your homeworld save stays safely preserved.
                            </p>
                          </div>
                          <button
                            type="button"
                            data-testid="wave52-enter-exoplanet-btn"
                            disabled={isEnteringExoplanet}
                            title={`Touch Down on ${wave50SanitizePlainEnglish(effectiveLaunchManifest.exoplanetName)} (World #${effectiveLaunchManifest.worldNumber})`}
                            onClick={() => handleEnterExoplanetWorld(effectiveLaunchManifest)}
                            className="min-h-[44px] w-full sm:w-auto shrink-0 px-4 py-2 rounded-xl bg-emerald-700/95 hover:bg-emerald-600/95 border border-emerald-300/75 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                          >
                            <span className="break-words">
                              {isEnteringExoplanet
                                ? `Touching Down on ${wave50SanitizePlainEnglish(effectiveLaunchManifest.exoplanetName)}…`
                                : `Touch Down on ${wave50SanitizePlainEnglish(effectiveLaunchManifest.exoplanetName)} (World #${effectiveLaunchManifest.worldNumber})`}
                            </span>
                            <span className="text-[10px] font-semibold text-emerald-100/90 break-words">
                              Save Homeworld &amp; Enter Playable Day 1 Colony
                            </span>
                          </button>
                        </div>
                      )}

                      {/* Starship / Gravship Hull & Fuel Readiness Strip */}
                      <div
                        data-testid="wave50-vessel-fuel-strip"
                        className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs min-w-0"
                      >
                        <div className="rounded-lg bg-[#141F2E] border border-slate-700/75 px-2.5 py-2 min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                            Modular Starship Hull
                          </div>
                          <div
                            className={`font-extrabold break-words mt-0.5 ${
                              offworldVm.vessel.modularStarshipReady
                                ? 'text-emerald-200'
                                : 'text-amber-200'
                            }`}
                          >
                            {offworldVm.vessel.starship.statusLabel}
                          </div>
                        </div>
                        <div className="rounded-lg bg-[#141F2E] border border-slate-700/75 px-2.5 py-2 min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                            Xeno-Drive Gravship &amp; Alien Tech
                          </div>
                          <div
                            className={`font-extrabold break-words mt-0.5 ${
                              offworldVm.vessel.xenoDriveGravshipReady
                                ? 'text-cyan-200'
                                : 'text-slate-200'
                            }`}
                          >
                            {offworldVm.vessel.gravshipCount} Built · {offworldVm.vessel.decodedBlueprintCount} Decoded Blueprints
                          </div>
                        </div>
                        <div className="rounded-lg bg-[#141F2E] border border-slate-700/75 px-2.5 py-2 min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                            Launch Fuel &amp; Provisions
                          </div>
                          <div className="font-extrabold text-[#F1EDE2] break-words mt-0.5">
                            {offworldVm.vessel.fuelPool.chemfuel} Chemfuel · {offworldVm.vessel.fuelPool.meal} Meals
                          </div>
                        </div>
                      </div>

                      {/* Heirloom Carryover Manifest Chips */}
                      <div
                        data-testid="wave50-carryover-manifest"
                        className="rounded-xl bg-[#141F2E] border border-indigo-400/35 p-2.5 space-y-2 min-w-0"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                          <span className="text-xs font-extrabold text-indigo-200">
                            Heirloom Carryover Manifest
                          </span>
                          <span className="text-[11px] font-bold text-slate-300 break-words">
                            Interstellar Legacy: {offworldVm.legacy.worldsAscended} Ascended · {offworldVm.legacy.chartedExoplanetsCount}/4 Charted
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 min-w-0">
                          <span
                            data-testid="wave50-manifest-founders"
                            className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-900/85 text-amber-200 border border-amber-400/40"
                          >
                            Dynasty Founders: {offworldVm.carryoverManifest.foundersCount}/{offworldVm.carryoverManifest.maxFounders}
                          </span>
                          <span
                            data-testid="wave50-manifest-androids"
                            className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-900/85 text-cyan-200 border border-cyan-400/40"
                          >
                            Xeno-Androids: {offworldVm.carryoverManifest.androidsCount}/{offworldVm.carryoverManifest.maxAndroids}
                          </span>
                          <span
                            data-testid="wave50-manifest-books"
                            className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-900/85 text-emerald-200 border border-emerald-400/40"
                          >
                            Knowledge Books: {offworldVm.carryoverManifest.booksCount}/{offworldVm.carryoverManifest.maxBooks}
                          </span>
                          <span
                            data-testid="wave50-manifest-blueprints"
                            className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-900/85 text-violet-200 border border-violet-400/45"
                          >
                            Decoded Alien Blueprints: {offworldVm.carryoverManifest.blueprintsCount}/{offworldVm.carryoverManifest.maxBlueprints}
                          </span>
                          <span
                            data-testid="wave50-manifest-legacy"
                            className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-900/85 text-indigo-200 border border-indigo-400/45"
                          >
                            World Legacy: World #{offworldVm.legacy.worldNumber} ({offworldVm.legacy.worldsAscended} Ascended)
                          </span>
                        </div>
                      </div>

                      {/* 4 Exoplanets Grid */}
                      <div
                        data-testid="wave50-exoplanet-grid"
                        className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0"
                      >
                        {offworldVm.exoplanets.map((exo) => (
                          <div
                            key={exo.id}
                            data-testid={`wave50-exoplanet-card-${exo.id}`}
                            className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 min-w-0 ${
                              exo.ready
                                ? 'bg-[#132234] border-cyan-400/60'
                                : 'bg-[#141E2B] border-slate-700/75'
                            }`}
                          >
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                                <div className="min-w-0">
                                  <div className="text-sm font-extrabold text-[#F1EDE2] break-words">
                                    {exo.name}
                                  </div>
                                  <div className="text-[11px] text-slate-300 break-words">
                                    {exo.recommendedBiomeLabel} · {exo.threatLabel} ({exo.threatRating}/5)
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1 shrink-0">
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-950/85 text-amber-200 border border-amber-400/50">
                                    +{exo.legacyPrestige} Prestige
                                  </span>
                                  {exo.charted && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-950/80 text-emerald-200 border border-emerald-400/50">
                                      Charted
                                    </span>
                                  )}
                                </div>
                              </div>

                              {exo.requiresAlienTech && exo.alienTechGateLabel && (
                                <div
                                  data-testid={`wave50-alien-gate-${exo.id}`}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                                    exo.alienTechGateMet
                                      ? 'bg-cyan-950/80 text-cyan-200 border-cyan-400/55'
                                      : 'bg-violet-950/85 text-violet-200 border-violet-400/55'
                                  }`}
                                >
                                  {exo.alienTechGateMet ? (
                                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  ) : (
                                    <Lock className="w-3 h-3 shrink-0" />
                                  )}
                                  <span>{exo.alienTechGateLabel}</span>
                                </div>
                              )}

                              <p className="text-[11px] text-[#B3C4D0] break-words">
                                {exo.tagline}
                              </p>

                              <div className="flex flex-wrap gap-1 min-w-0">
                                {exo.modifierChips.map((chip) => (
                                  <span
                                    key={chip}
                                    className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-900/80 text-slate-200 border border-slate-700/70"
                                  >
                                    {chip}
                                  </span>
                                ))}
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                                <span className="text-amber-200 font-bold">
                                  Launch Fuel: {exo.launchCostLabel}
                                </span>
                                <span
                                  className={`font-bold ${
                                    exo.fuelReady ? 'text-emerald-200' : 'text-rose-200'
                                  }`}
                                >
                                  {exo.fuelReady ? 'Fuel Ready' : 'Fuel Short'}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              data-testid={`wave50-launch-exoplanet-${exo.id}`}
                              disabled={!exo.ready}
                              title={
                                exo.disabledReason ??
                                `Launch to ${exo.name} aboard ${exo.vesselLabel} (${exo.launchCostLabel})`
                              }
                              onClick={() => handleLaunchPlanetMigration(exo.id)}
                              className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-cyan-900/85 hover:bg-cyan-800/90 border border-cyan-400/60 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                            >
                              <span>Launch to {exo.name}</span>
                              <span className="text-[10px] font-semibold break-words">
                                {exo.ready
                                  ? `Ascend to World #${offworldVm.legacy.worldNumber + 1} · ${exo.vesselLabel}`
                                  : exo.disabledReason}
                              </span>
                            </button>
                          </div>
                        ))}
                      </div>

                      {/* Interstellar Legacy Archive */}
                      {offworldVm.legacy.recentWorlds.length > 0 && (
                        <div
                          data-testid="wave50-legacy-archive"
                          className="rounded-xl bg-[#141F2E] border border-slate-700/75 p-2.5 space-y-1.5 min-w-0"
                        >
                          <div className="text-xs font-extrabold text-amber-200">
                            Interstellar Legacy Archive
                          </div>
                          <div className="space-y-1">
                            {offworldVm.legacy.recentWorlds.map((rec) => (
                              <div
                                key={`${rec.worldNumber}-${rec.launchDay}-${rec.destinationPlanetName}`}
                                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[11px] text-[#CBD8D9] border-t border-slate-700/50 pt-1 first:border-t-0 first:pt-0 min-w-0"
                              >
                                <span className="break-words">
                                  <strong className="text-[#F1EDE2]">
                                    World #{rec.worldNumber} ({rec.colonyName})
                                  </strong>{' '}
                                  → {rec.destinationPlanetName} · Day {rec.launchDay} ({rec.vesselLabel})
                                </span>
                                <span className="text-amber-200 font-bold shrink-0">
                                  +{rec.legacyPrestigeAwarded} Prestige
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* ============================================================== */}
                  {/* WAVE 53 TRACK 2: RIVAL EMPIRE GEOPOLITICS COUNCIL              */}
                  {/* ============================================================== */}
                  <section
                    data-testid="wave53-rival-geopolitics-panel"
                    className="rounded-2xl bg-[#101824] border border-amber-400/45 p-3.5 space-y-3 min-w-0"
                  >
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-amber-300">
                          <Crown className="w-3.5 h-3.5 shrink-0" />
                          <span>Rival Empire Geopolitics Council</span>
                        </div>
                        <h3 className="rim-display text-base sm:text-lg font-bold text-[#F1EDE2] break-words">
                          Five Rival Empires, Blocs &amp; Crusade Parley
                        </h3>
                        <p className="text-xs text-[#9FB4C2] break-words mt-0.5">
                          {rivalGeoVm.headline}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <span
                          data-testid="wave53-coalition-threat-badge"
                          className={`px-2.5 py-1 rounded-full text-xs font-extrabold border ${
                            rivalGeoVm.coalitionThreat >= 50
                              ? 'bg-rose-950/85 text-rose-200 border-rose-400/60'
                              : rivalGeoVm.coalitionThreat >= 20
                                ? 'bg-amber-950/80 text-amber-200 border-amber-400/55'
                                : 'bg-slate-800/80 text-slate-200 border-slate-600/60'
                          }`}
                        >
                          Coalition Threat {rivalGeoVm.coalitionThreat}%
                        </span>
                        <span
                          data-testid="wave53-deterrence-badge"
                          className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-emerald-950/80 text-emerald-200 border border-emerald-400/55"
                        >
                          Deterrence {rivalGeoVm.counterCoalitionDeterrence}%
                        </span>
                        {(rivalGeoVm.activeUltimatums.length > 0 ||
                          rivalGeoVm.activeRaidAlerts.length > 0) && (
                          <span
                            data-testid="wave53-crusade-alert-badge"
                            role="alert"
                            className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-gradient-to-r from-rose-900/90 to-amber-900/90 text-amber-100 border border-amber-400/65"
                          >
                            {rivalGeoVm.activeRaidAlerts.length > 0
                              ? `${rivalGeoVm.activeRaidAlerts.length} Crusade Raid${rivalGeoVm.activeRaidAlerts.length === 1 ? '' : 's'}`
                              : `${rivalGeoVm.activeUltimatums.length} Crusade Ultimatum${rivalGeoVm.activeUltimatums.length === 1 ? '' : 's'}`}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Diplomatic Reserves Strip */}
                    <div
                      data-testid="wave53-geo-reserves-strip"
                      className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold min-w-0"
                    >
                      <span className="px-2.5 py-1 rounded-full bg-slate-900/85 text-amber-200 border border-amber-400/40">
                        Silver: {rivalGeoVm.supplies.silver}
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-slate-900/85 text-emerald-200 border border-emerald-400/40">
                        Meals: {rivalGeoVm.supplies.meal}
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-slate-900/85 text-sky-200 border border-sky-400/40">
                        Steel: {rivalGeoVm.supplies.steel}
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-slate-900/85 text-indigo-200 border border-indigo-400/40">
                        Knowledge Books: {rivalGeoVm.supplies.books}
                      </span>
                      {rivalGeoVm.totalValorPrestige > 0 && (
                        <span className="px-2.5 py-1 rounded-full bg-amber-950/80 text-amber-200 border border-amber-400/50">
                          Valor Prestige: {rivalGeoVm.totalValorPrestige}
                        </span>
                      )}
                    </div>

                    {/* Action Feedback Banner */}
                    {rivalGeoFeedback && (
                      <div
                        data-testid="wave53-geo-feedback"
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold break-words ${
                          rivalGeoFeedback.tone === 'good'
                            ? 'bg-emerald-950/75 border-emerald-500/55 text-emerald-100'
                            : rivalGeoFeedback.tone === 'info'
                              ? 'bg-sky-950/75 border-sky-500/55 text-sky-100'
                              : 'bg-amber-950/75 border-amber-500/55 text-amber-100'
                        }`}
                      >
                        {rivalGeoFeedback.text}
                      </div>
                    )}

                    {/* Day 1-13 Locked Notice */}
                    {!rivalGeoVm.unlocked && rivalGeoVm.lockedNotice && (
                      <div
                        data-testid="wave53-geo-locked-notice"
                        className="rounded-xl bg-slate-900/85 border border-amber-500/40 px-3 py-2.5 flex items-start gap-2 min-w-0"
                      >
                        <Lock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                        <p className="text-xs text-amber-100/95 break-words">
                          {rivalGeoVm.lockedNotice}
                        </p>
                      </div>
                    )}

                    {/* Active Crusade Raid Alerts */}
                    {rivalGeoVm.activeRaidAlerts.length > 0 && (
                      <div
                        data-testid="wave53-crusade-raids-section"
                        role="alert"
                        className="rounded-xl bg-rose-950/55 border border-rose-400/65 p-3 space-y-2 min-w-0"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-rose-200">
                          <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" />
                          <span>Inbound Crusade Raid Alerts</span>
                        </div>
                        <div className="grid grid-cols-1 gap-2 min-w-0">
                          {rivalGeoVm.activeRaidAlerts.map((raid) => (
                            <div
                              key={raid.id}
                              data-testid={`wave53-crusade-raid-card-${raid.id}`}
                              className="rounded-lg bg-[#191119] border border-rose-400/50 px-3 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-amber-100 break-words">
                                  {raid.empireName} Crusade Force · Strength {raid.raidStrength} (Force{' '}
                                  {raid.raiderForceMultiplier.toFixed(2)}x)
                                </div>
                                <p className="text-[11px] text-rose-100/90 break-words">
                                  {raid.reason}
                                </p>
                              </div>
                              <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-amber-950/90 text-amber-200 border border-amber-400/55 self-start sm:self-center shrink-0">
                                +{raid.valorPrestigeReward} Valor on Survival
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Urgent Crusade Ultimatum Parley Cards */}
                    {rivalGeoVm.activeUltimatums.length > 0 && (
                      <div
                        data-testid="wave53-crusade-ultimatums-section"
                        className="rounded-xl bg-rose-950/40 border border-amber-400/60 p-3 space-y-2.5 min-w-0"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-200">
                            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                            <span>Urgent Crusade Ultimatums</span>
                          </div>
                          <span className="text-[11px] font-bold text-rose-200 shrink-0">
                            Answer before deadline or face full Crusade strength
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-2.5 min-w-0">
                          {rivalGeoVm.activeUltimatums.map((ult) => (
                            <div
                              key={ult.id}
                              data-testid={`wave53-ultimatum-card-${ult.id}`}
                              className="rounded-xl bg-[#191522] border border-amber-400/55 p-3 space-y-2.5 min-w-0"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-sm font-extrabold text-[#F1EDE2] break-words">
                                      {ult.empireName}
                                    </span>
                                    <span className="text-[11px] font-semibold text-amber-200 break-words">
                                      • {ult.ethosLabel}
                                    </span>
                                  </div>
                                  <p className="text-xs text-rose-100/95 break-words mt-0.5">
                                    {ult.reason}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-rose-900/90 text-rose-100 border border-rose-400/60">
                                    Deadline Day {ult.deadlineDay} ({ult.daysRemaining}d left)
                                  </span>
                                  <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-amber-950/90 text-amber-200 border border-amber-400/50">
                                    Raid Strength {ult.projectedRaidStrength}
                                  </span>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0">
                                <button
                                  type="button"
                                  data-testid={`wave53-ultimatum-tribute-${ult.id}`}
                                  disabled={!ult.canPayTribute}
                                  title={
                                    ult.payTributeDisabledReason ??
                                    `Pay Tribute to ${ult.empireName} (${ult.tributeCostLabel})`
                                  }
                                  onClick={() => handleWave53ResolveUltimatum(ult.id, 'pay_tribute')}
                                  className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-amber-900/80 hover:bg-amber-800/90 border border-amber-400/60 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                >
                                  <span>Pay Tribute</span>
                                  <span className="text-[10px] font-semibold break-words">
                                    {ult.payTributeDisabledReason ?? ult.tributeCostLabel}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  data-testid={`wave53-ultimatum-summit-${ult.id}`}
                                  disabled={!ult.canSummitParley}
                                  title={
                                    ult.summitParleyDisabledReason ??
                                    `Summit Parley with ${ult.empireName} (${ult.summitCostLabel})`
                                  }
                                  onClick={() =>
                                    handleWave53ResolveUltimatum(ult.id, 'summit_parley')
                                  }
                                  className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-emerald-900/85 hover:bg-emerald-800/90 border border-emerald-400/60 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                >
                                  <span>Summit Parley</span>
                                  <span className="text-[10px] font-semibold break-words">
                                    {ult.summitParleyDisabledReason ?? ult.summitCostLabel}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  data-testid={`wave53-ultimatum-defy-${ult.id}`}
                                  disabled={!ult.canDefyCrusade}
                                  title={
                                    ult.defyDisabledReason ??
                                    `Defy ${ult.empireName} Crusade for +${ult.valorPrestigeOnSurvival} Valor Prestige on survival`
                                  }
                                  onClick={() => handleWave53ResolveUltimatum(ult.id, 'defy_crusade')}
                                  className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-rose-900/85 hover:bg-rose-800/90 border border-rose-400/65 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                >
                                  <span>Defy Crusade</span>
                                  <span className="text-[10px] font-semibold break-words">
                                    {ult.defyDisabledReason ??
                                      `Full Raid · +${ult.valorPrestigeOnSurvival} Valor`}
                                  </span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Active Ideoligion Missionary Waves */}
                    {rivalGeoVm.activeMissionaries.length > 0 && (
                      <div
                        data-testid="wave53-missionary-waves-section"
                        className="rounded-xl bg-[#0F1724] border border-indigo-400/45 p-3 space-y-2.5 min-w-0"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-indigo-200">
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            <span>Active Ideoligion Missionary Waves</span>
                          </div>
                          <span className="text-[11px] font-bold text-slate-300 shrink-0">
                            {rivalGeoVm.activeMissionaries.length} envoy delegation
                            {rivalGeoVm.activeMissionaries.length === 1 ? '' : 's'} at camp
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-2 min-w-0">
                          {rivalGeoVm.activeMissionaries.map((wave) => (
                            <div
                              key={wave.id}
                              data-testid={`wave53-missionary-card-${wave.id}`}
                              className="rounded-xl bg-[#141F2E] border border-indigo-400/35 p-3 space-y-2 min-w-0"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                                <div className="min-w-0">
                                  <div className="text-xs font-extrabold text-[#F1EDE2] break-words">
                                    {wave.empireName} Missionaries · {wave.ethosLabel}
                                  </div>
                                  <p className="text-[11px] text-indigo-100/90 break-words">
                                    Doctrine Debate: {wave.doctrineTheme} (Intensity {wave.intensity}
                                    /3)
                                  </p>
                                </div>
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-indigo-950/85 text-indigo-200 border border-indigo-400/50 self-start sm:self-center shrink-0">
                                  {wave.daysRemaining}d remaining
                                </span>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                                <button
                                  type="button"
                                  data-testid={`wave53-missionary-debate-${wave.empireId}`}
                                  disabled={!wave.canCounterDebate}
                                  title={
                                    wave.disabledReason ??
                                    `Dispatch Counter-Debate Scholars against ${wave.empireName} (${wave.counterCostLabel})`
                                  }
                                  onClick={() =>
                                    handleWave53CounterMissionary(wave.empireId, 'counter_debate')
                                  }
                                  className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-indigo-900/85 hover:bg-indigo-800/90 border border-indigo-400/60 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                >
                                  <span>Counter-Debate Scholars</span>
                                  <span className="text-[10px] font-semibold break-words">
                                    {wave.disabledReason ?? wave.counterCostLabel}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  data-testid={`wave53-missionary-dialogue-${wave.empireId}`}
                                  disabled={!wave.canTolerateIntegrate}
                                  title={
                                    wave.disabledReason ??
                                    `Host Open Creed Dialogue with ${wave.empireName} (${wave.counterCostLabel})`
                                  }
                                  onClick={() =>
                                    handleWave53CounterMissionary(
                                      wave.empireId,
                                      'tolerate_integrate'
                                    )
                                  }
                                  className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-sky-900/80 hover:bg-sky-800/90 border border-sky-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                >
                                  <span>Open Creed Dialogue</span>
                                  <span className="text-[10px] font-semibold break-words">
                                    {wave.disabledReason ?? `${wave.counterCostLabel} · Warm Ties`}
                                  </span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Active Blocs & Coalitions */}
                    {rivalGeoVm.blocs.length > 0 && (
                      <div
                        data-testid="wave53-blocs-section"
                        className="rounded-xl bg-[#0F1724] border border-slate-700/75 p-3 space-y-2 min-w-0"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-sky-200">
                          <HeartHandshake className="w-3.5 h-3.5 shrink-0" />
                          <span>Regional Blocs &amp; Coalitions</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                          {rivalGeoVm.blocs.map((bloc) => (
                            <div
                              key={bloc.id}
                              data-testid={`wave53-bloc-card-${bloc.id}`}
                              className={`rounded-lg border px-3 py-2 space-y-1 min-w-0 ${
                                bloc.kind === 'anti_colony_coalition'
                                  ? 'bg-rose-950/35 border-rose-400/50'
                                  : bloc.kind === 'counter_coalition'
                                    ? 'bg-emerald-950/35 border-emerald-400/50'
                                    : 'bg-[#141F2E] border-slate-700/70'
                              }`}
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                                <span className="text-xs font-extrabold text-[#F1EDE2] break-words">
                                  {bloc.name}
                                </span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-900/85 text-slate-200 border border-slate-600/60 self-start sm:self-center shrink-0">
                                  {bloc.kindLabel}
                                </span>
                              </div>
                              <p className="text-[11px] text-[#B3C4D0] break-words">
                                Members: {bloc.memberNames.join(', ')} · Formed Day {bloc.formedDay}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Five Living Rival Empires Roster */}
                    <div
                      data-testid="wave53-rival-empires-roster"
                      className="rounded-xl bg-[#0F1724] border border-slate-700/75 p-3 space-y-2.5 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-200">
                            <Globe2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Five Rival Empires</span>
                          </div>
                          <p className="text-[11px] text-[#A9BAC7] break-words mt-0.5">
                            Convene paid Peace Summits to ease tensions or sign Counter-Coalition
                            Pacts with friendly empires (+{COUNTER_COALITION_MIN_RELATION} relation).
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-slate-900/85 text-slate-200 border border-slate-600/60 self-start sm:self-center shrink-0">
                          {rivalGeoVm.counterCoalitionCount} Counter-Coalition ·{' '}
                          {rivalGeoVm.hostileOrCrusadeCount} Hostile
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-2 min-w-0">
                        {rivalGeoVm.empires.map((emp) => (
                          <div
                            key={emp.id}
                            data-testid={`wave53-empire-row-${emp.id}`}
                            className={`rounded-xl border p-3 space-y-2.5 min-w-0 ${
                              emp.stance === 'crusade' || emp.hasActiveUltimatum
                                ? 'bg-rose-950/35 border-rose-400/55'
                                : emp.inCounterCoalition
                                  ? 'bg-emerald-950/30 border-emerald-400/50'
                                  : 'bg-[#141F2E] border-slate-700/75'
                            }`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-extrabold text-[#F1EDE2] break-words">
                                    {emp.name}
                                  </span>
                                  <span className="text-[11px] font-semibold text-amber-200 break-words">
                                    • {emp.ethosLabel}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#9EB2C0] break-words">
                                  Capital: {emp.capitalName} · {emp.territoryCount} Territories ·
                                  Military {emp.militaryStrength}
                                  {emp.coalitionName ? ` · Bloc: ${emp.coalitionName}` : ''}
                                  {emp.truceDaysRemaining > 0
                                    ? ` · Truce ${emp.truceDaysRemaining}d`
                                    : ''}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-slate-900/85 text-slate-100 border border-slate-600/60">
                                  Relation {emp.relationLabel}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold border ${
                                    emp.stance === 'crusade' || emp.stance === 'hostile'
                                      ? 'bg-rose-950/85 text-rose-200 border-rose-400/60'
                                      : emp.stance === 'allied' || emp.stance === 'trade_pact'
                                        ? 'bg-emerald-950/80 text-emerald-200 border-emerald-400/55'
                                        : 'bg-amber-950/75 text-amber-200 border-amber-400/50'
                                  }`}
                                >
                                  {emp.stanceLabel}
                                </span>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                              <button
                                type="button"
                                data-testid={`wave53-peace-summit-${emp.id}`}
                                disabled={!emp.peaceSummit.canConvene}
                                title={
                                  emp.peaceSummit.disabledReason ??
                                  `Convene Peace Summit with ${emp.name} (${emp.peaceSummit.costLabel})`
                                }
                                onClick={() => handleWave53PeaceSummit(emp.id)}
                                className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-amber-900/80 hover:bg-amber-800/90 border border-amber-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                              >
                                <span>Peace Summit</span>
                                <span className="text-[10px] font-semibold break-words">
                                  {emp.peaceSummit.disabledReason ?? emp.peaceSummit.costLabel}
                                </span>
                              </button>

                              <button
                                type="button"
                                data-testid={`wave53-counter-coalition-${emp.id}`}
                                disabled={!emp.counterCoalition.canForge}
                                title={
                                  emp.counterCoalition.disabledReason ??
                                  `Forge Counter-Coalition Pact with ${emp.name} (${emp.counterCoalition.costLabel})`
                                }
                                onClick={() => handleWave53ForgeCounterCoalition(emp.id)}
                                className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-emerald-900/80 hover:bg-emerald-800/90 border border-emerald-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                              >
                                <span>
                                  {emp.counterCoalition.alreadyMember
                                    ? 'Counter-Coalition Partner'
                                    : 'Counter-Coalition'}
                                </span>
                                <span className="text-[10px] font-semibold break-words">
                                  {emp.counterCoalition.disabledReason ??
                                    emp.counterCoalition.costLabel}
                                </span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {rivalGeoVm.recentChronicle.length > 0 && (
                        <div
                          data-testid="wave53-geo-chronicle"
                          className="rounded-xl bg-[#141F2E] border border-slate-700/75 p-2.5 space-y-1 min-w-0"
                        >
                          <div className="text-xs font-extrabold text-amber-200">
                            Geopolitical Dispatches
                          </div>
                          {rivalGeoVm.recentChronicle.map((line, idx) => (
                            <p
                              key={`geo-ch-${idx}`}
                              className="text-[11px] text-[#CBD8D9] break-words border-t border-slate-700/50 pt-1 first:border-t-0 first:pt-0"
                            >
                              {line}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>

                  {/* ============================================================== */}
                  {/* WAVE 63 DECK: PACK-ANIMAL CARAVANS & TIMED FRONTIER QUESTS     */}
                  {/* ============================================================== */}
                  <section
                    data-testid="wave63-caravans-quests-panel"
                    className="rounded-2xl bg-[#101A24] border border-emerald-400/35 p-3 sm:p-4 space-y-3 min-w-0"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <Truck className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                          <h3 className="text-sm sm:text-base font-extrabold text-[#F1EDE2] min-w-0 break-words">
                            Pack-Animal Caravans &amp; Timed Frontier Quests
                          </h3>
                        </div>
                        <p className="text-[11px] text-[#AEC0C1] break-words">
                          {wave63CaravansVm.climateSummary}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <span
                          data-testid="wave63-quests-count-badge"
                          className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-950/80 text-emerald-200 border border-emerald-400/45 rf-nums"
                        >
                          {wave63CaravansVm.openQuestCount} Open Quests · {wave63CaravansVm.activeCaravanCount}/
                          {wave63CaravansVm.maxActiveCaravans} Caravans
                        </span>
                        {wave63CaravansVm.hasActiveHazard && (
                          <span
                            data-testid="wave63-hazard-alert-pill"
                            className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-rose-950/90 text-rose-200 border border-rose-400/60"
                          >
                            Climate Alert ({wave63CaravansVm.activeHazards.length})
                          </span>
                        )}
                        <button
                          type="button"
                          data-testid="wave63-caravans-toggle"
                          aria-expanded={wave63CaravansOpen}
                          aria-label={
                            wave63CaravansOpen
                              ? 'Collapse Pack-Animal Caravans and Frontier Quests deck'
                              : 'Expand Pack-Animal Caravans and Frontier Quests deck'
                          }
                          onClick={() => setWave63CaravansOpen((v) => !v)}
                          className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-500/60 text-xs font-bold text-[#F1EDE2] flex items-center justify-center shrink-0 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                        >
                          {wave63CaravansOpen ? (
                            <ChevronUp className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {wave63CaravanFeedback && (
                      <div
                        role="status"
                        data-testid="wave63-caravan-feedback"
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0 ${
                          wave63CaravanFeedback.tone === 'good'
                            ? 'bg-emerald-950/75 border-emerald-400/50 text-emerald-100'
                            : 'bg-amber-950/75 border-amber-400/50 text-amber-100'
                        }`}
                      >
                        <span className="min-w-0 break-words">{wave63CaravanFeedback.text}</span>
                        <button
                          type="button"
                          onClick={() => setWave63CaravanFeedback(null)}
                          className="min-h-[44px] px-3 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-600/60 text-xs font-bold text-[#F1EDE2] shrink-0 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}

                    {wave63CaravansOpen && (
                      <div className="space-y-3 min-w-0">
                        {/* 1. Active Prolonged Climate Hazard Banner */}
                        {wave63CaravansVm.activeHazards.length > 0 ? (
                          <div
                            data-testid="wave63-climate-hazard-banner"
                            className="space-y-2 min-w-0"
                          >
                            {wave63CaravansVm.activeHazards.map((hz) => (
                              <div
                                key={hz.id}
                                data-testid={`wave63-hazard-${hz.id}`}
                                className={`rounded-xl border p-3 space-y-1.5 min-w-0 ${
                                  hz.severity === 'critical'
                                    ? 'bg-rose-950/65 border-rose-400/60'
                                    : 'bg-amber-950/65 border-amber-400/55'
                                }`}
                              >
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <AlertTriangle
                                      className={`w-4 h-4 shrink-0 ${
                                        hz.severity === 'critical' ? 'text-rose-300' : 'text-amber-300'
                                      }`}
                                      aria-hidden="true"
                                    />
                                    <strong className="text-xs sm:text-sm font-extrabold text-[#F1EDE2] min-w-0 break-words">
                                      Prolonged Climate Hazard: {hz.label}
                                    </strong>
                                  </div>
                                  <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-slate-950/80 text-amber-200 border border-amber-400/45 rf-nums self-start sm:self-auto shrink-0">
                                    {hz.remainingDays}d left · {wave63CaravansVm.effectiveOutdoorTempC} C ·{' '}
                                    {wave63CaravansVm.effectiveOutdoorLightPct}% Sun
                                  </span>
                                </div>
                                <p className="text-xs font-semibold text-[#F1EDE2] break-words">
                                  {hz.warningLine}
                                </p>
                                <p className="text-[11px] text-emerald-200 break-words">
                                  Shelter Guidance: {hz.hydroponicsGuidance}
                                  {wave63CaravansVm.hydroponicsProtectedCount > 0
                                    ? ` (${wave63CaravansVm.hydroponicsProtectedCount} active Hydroponics Basin${wave63CaravansVm.hydroponicsProtectedCount === 1 ? '' : 's'} online)`
                                    : ''}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div
                            data-testid="wave63-climate-clear-strip"
                            className="rounded-xl bg-[#14222D] border border-slate-700/75 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0"
                          >
                            <span className="text-xs font-bold text-emerald-200 break-words">
                              Clear Frontier Skies · {wave63CaravansVm.effectiveOutdoorTempC} C ·{' '}
                              {wave63CaravansVm.effectiveOutdoorLightPct}% Outdoor Sunlight
                            </span>
                            <span className="text-[11px] text-[#AEC0C1] break-words">
                              Hydroponics Shelter Ready ({wave63CaravansVm.hydroponicsProtectedCount} indoor basins)
                            </span>
                          </div>
                        )}

                        {/* Expedition Supply & Pack Capacity Strip */}
                        <div
                          data-testid="wave63-caravan-reserves-strip"
                          className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs min-w-0"
                        >
                          <div className="rounded-xl bg-[#14202C] border border-slate-700/70 p-2 min-w-0">
                            <div className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-bold">
                              Trail Meals
                            </div>
                            <div className="text-sm font-extrabold text-[#F1EDE2] rf-nums">
                              {wave63CaravansVm.availableMeals} Meals
                            </div>
                          </div>
                          <div className="rounded-xl bg-[#14202C] border border-slate-700/70 p-2 min-w-0">
                            <div className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-bold">
                              Treasury
                            </div>
                            <div className="text-sm font-extrabold text-amber-200 rf-nums">
                              {wave63CaravansVm.availableSilver} Silver
                            </div>
                          </div>
                          <div className="rounded-xl bg-[#14202C] border border-slate-700/70 p-2 min-w-0">
                            <div className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-bold">
                              Pack Beasts Ready
                            </div>
                            <div className="text-sm font-extrabold text-emerald-200 rf-nums break-words">
                              {wave63CaravansVm.availablePackAnimals.length} Ready
                            </div>
                          </div>
                          <div className="rounded-xl bg-[#14202C] border border-slate-700/70 p-2 min-w-0">
                            <div className="text-[10px] uppercase tracking-wider text-[#AEC0C1] font-bold">
                              Est. Carry Cap
                            </div>
                            <div className="text-sm font-extrabold text-cyan-200 rf-nums">
                              {wave63CaravansVm.totalAvailableCarryKg} kg
                            </div>
                          </div>
                        </div>

                        {/* 2. Active Pack-Animal Caravans Strip */}
                        <div
                          data-testid="wave63-active-caravans-section"
                          className="rounded-xl bg-[#141F2B] border border-slate-700/75 p-3 space-y-2 min-w-0"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
                            <h4 className="text-xs font-extrabold text-[#F1EDE2] flex items-center gap-1.5 min-w-0">
                              <Route className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                              <span className="min-w-0 break-words">Active Pack-Animal Caravans</span>
                            </h4>
                            <span className="text-[11px] font-bold text-cyan-200 rf-nums shrink-0">
                              {wave63CaravansVm.activeCaravanCount}/{wave63CaravansVm.maxActiveCaravans} On Trail ·{' '}
                              {wave63CaravansVm.completedQuestCount} Quests Cleared
                            </span>
                          </div>

                          {wave63CaravansVm.caravans.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                              {wave63CaravansVm.caravans.map((cv) => (
                                <article
                                  key={cv.id}
                                  data-testid={`wave63-caravan-${cv.id}`}
                                  className="rounded-xl bg-[#0F1822] border border-slate-700/75 p-2.5 space-y-2 min-w-0"
                                >
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 min-w-0">
                                    <strong className="text-xs font-extrabold text-[#F1EDE2] min-w-0 break-words">
                                      {cv.name}
                                    </strong>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border self-start sm:self-auto shrink-0 ${
                                        cv.status === 'at_site'
                                          ? 'bg-emerald-950/85 text-emerald-200 border-emerald-400/55'
                                          : cv.status === 'returning'
                                            ? 'bg-cyan-950/85 text-cyan-200 border-cyan-400/55'
                                            : cv.status === 'lost'
                                              ? 'bg-rose-950/85 text-rose-200 border-rose-400/55'
                                              : 'bg-amber-950/80 text-amber-200 border-amber-400/50'
                                      }`}
                                    >
                                      {cv.statusLabel}
                                    </span>
                                  </div>

                                  <div className="text-[11px] text-[#CBD8D9] space-y-0.5 rf-nums break-words">
                                    <p className="break-words">
                                      Pack: <strong className="text-[#F1EDE2]">{cv.packAnimalSummary}</strong> ·{' '}
                                      {cv.colonistCount} Settler{cv.colonistCount === 1 ? '' : 's'}
                                    </p>
                                    <p className="break-words">
                                      Cargo Load:{' '}
                                      <strong className="text-cyan-200">
                                        {cv.cargoWeightKg} / {cv.carryCapacityKg} kg ({cv.loadPct}%)
                                      </strong>
                                    </p>
                                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                                      <div
                                        className={`h-full rounded-full ${
                                          cv.loadPct >= 90 ? 'bg-amber-400' : 'bg-cyan-400'
                                        }`}
                                        style={{ width: `${cv.loadPct}%` }}
                                      />
                                    </div>
                                    <p className="break-words">
                                      Trail Meals:{' '}
                                      <strong className={cv.lowFoodWarning ? 'text-rose-300' : 'text-emerald-200'}>
                                        {cv.mealsRemaining} ({cv.daysOfFoodLeft}d)
                                      </strong>{' '}
                                      · {cv.etaLabel}
                                    </p>
                                    {(cv.rewardSilverCarried > 0 || cv.rewardComponentsCarried > 0) && (
                                      <p className="text-amber-200 font-semibold break-words">
                                        Returning Loot: {cv.rewardSilverCarried} Silver · {cv.rewardComponentsCarried}{' '}
                                        Components
                                      </p>
                                    )}
                                  </div>

                                  {cv.canResolveNow && cv.questId && (
                                    <button
                                      type="button"
                                      data-testid={`wave63-caravan-resolve-${cv.questId}`}
                                      onClick={() => handleWave63ResolveQuest(cv.questId!)}
                                      className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-emerald-900/85 hover:bg-emerald-800/90 border border-emerald-400/60 text-xs font-extrabold text-[#F1EDE2] flex items-center justify-center gap-1.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                    >
                                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                                      <span>Resolve Quest at Destination</span>
                                    </button>
                                  )}
                                </article>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-[#AEC0C1] break-words">
                              No pack-animal caravans on the road. Assign Muffalo or Horses from your colony herd to carry heavy supplies and loot.
                            </p>
                          )}
                        </div>

                        {/* 3. Timed Frontier World Quests List (All 6 Types) */}
                        <div
                          data-testid="wave63-world-quests-section"
                          className="rounded-xl bg-[#141F2B] border border-slate-700/75 p-3 space-y-2 min-w-0"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
                            <h4 className="text-xs font-extrabold text-[#F1EDE2] flex items-center gap-1.5 min-w-0">
                              <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                              <span className="min-w-0 break-words">Timed Frontier World Quests</span>
                            </h4>
                            <span className="text-[11px] font-bold text-amber-200 rf-nums shrink-0">
                              {wave63CaravansVm.openQuestCount} Open · {wave63CaravansVm.inProgressQuestCount} Dispatched
                            </span>
                          </div>

                          {wave63CaravansVm.quests.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
                              {wave63CaravansVm.quests.map((q) => (
                                <article
                                  key={q.id}
                                  data-testid={`wave63-quest-${q.id}`}
                                  className="rounded-xl bg-[#0F1822] border border-slate-700/75 p-2.5 space-y-2 flex flex-col justify-between min-w-0"
                                >
                                  <div className="space-y-1.5 min-w-0">
                                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 min-w-0">
                                      <div className="min-w-0">
                                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-800 text-amber-200 border border-amber-400/35 mb-1">
                                          {q.typeLabel}
                                        </span>
                                        <strong className="block text-xs sm:text-sm font-extrabold text-[#F1EDE2] break-words">
                                          {q.title}
                                        </strong>
                                      </div>
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border self-start shrink-0 rf-nums ${
                                          q.status === 'available'
                                            ? 'bg-emerald-950/80 text-emerald-200 border-emerald-400/50'
                                            : q.status === 'in_progress'
                                              ? 'bg-cyan-950/80 text-cyan-200 border-cyan-400/50'
                                              : q.status === 'completed'
                                                ? 'bg-slate-800 text-emerald-300 border-emerald-500/40'
                                                : 'bg-rose-950/80 text-rose-200 border-rose-400/50'
                                        }`}
                                      >
                                        {q.statusLabel} · {q.expiryLabel}
                                      </span>
                                    </div>

                                    <div className="text-[11px] text-[#CBD8D9] space-y-0.5 rf-nums break-words">
                                      <p className="break-words">
                                        Distance: <strong className="text-[#F1EDE2]">{q.distanceTiles} tiles</strong> (
                                        {q.estimatedOneWayDays}d each way) · Expires Day {q.expiresOnDay}
                                      </p>
                                      <p className="break-words">
                                        Reward: <strong className="text-amber-200">{q.rewardPreview}</strong>
                                      </p>
                                      {q.threatPower > 0 && (
                                        <p className="text-rose-200 break-words">
                                          Defender Power: {q.threatPower}
                                          {q.requiredSkill > 0 ? ` · Req. Skill ${q.requiredSkill}` : ''}
                                        </p>
                                      )}
                                      {q.requiredGoodLabel && q.requiredGoodQty > 0 && (
                                        <p className="text-cyan-200 break-words">
                                          Delivery Contract: {q.requiredGoodQty} {q.requiredGoodLabel}
                                        </p>
                                      )}
                                      {q.status === 'available' && (
                                        <p className="text-[#AEC0C1] break-words">
                                          Loadout: {q.recommendedColonistCount} Settler
                                          {q.recommendedColonistCount === 1 ? '' : 's'}
                                          {q.recommendedAnimalLabels.length > 0
                                            ? ` + ${q.recommendedAnimalLabels.join(', ')}`
                                            : ''}{' '}
                                          · {q.estimatedCargoKg}/{q.estimatedCapacityKg} kg
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="pt-1">
                                    {q.status === 'in_progress' ? (
                                      <button
                                        type="button"
                                        data-testid={`wave63-resolve-quest-${q.id}`}
                                        disabled={!q.canResolve}
                                        title={q.resolveDisabledReason ?? `Resolve ${q.title}`}
                                        onClick={() => handleWave63ResolveQuest(q.id)}
                                        className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-emerald-900/85 hover:bg-emerald-800/90 border border-emerald-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                      >
                                        <span>Resolve Quest</span>
                                        <span className="text-[10px] font-semibold break-words">
                                          {q.resolveDisabledReason ?? 'Caravan at Site — Execute Mission'}
                                        </span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        data-testid={`wave63-dispatch-quest-${q.id}`}
                                        disabled={!q.canDispatch}
                                        title={
                                          q.dispatchDisabledReason ??
                                          `Dispatch Pack Caravan to ${q.title} (${q.recommendedMeals} Meals, ${q.recommendedSilverFee} Silver)`
                                        }
                                        onClick={() => handleWave63DispatchCaravan(q.id)}
                                        className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-amber-900/80 hover:bg-amber-800/90 border border-amber-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                                      >
                                        <span>Dispatch Pack Caravan</span>
                                        <span className="text-[10px] font-semibold break-words rf-nums">
                                          {q.dispatchDisabledReason ??
                                            `${q.recommendedMeals} Meals · ${q.recommendedSilverFee} Silver · ${q.estimatedCargoKg}/${q.estimatedCapacityKg} kg`}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                </article>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-[#AEC0C1] break-words">
                              No timed frontier quests posted yet. Keep scouts alert and pack animals ready for Item Stash, Prisoner Rescue, Peace Talks, Bandit Camp, Ancient Vault, and Trade Request contracts.
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 1: SECTOR MAP                                              */}
          {/* ============================================================== */}
          {tab === 'map' && (
            <div className="space-y-3">
              {/* Expedition Dilemma Feedback Banner */}
              {dilemmaFeedback && (
                <div className="rounded-xl bg-[#1C282D] border border-[#71BD88]/65 p-3 flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <Sparkles className="w-4 h-4 text-[#71BD88] shrink-0 mt-0.5" />
                    <p className="text-xs font-semibold text-[#F1EDE2]">{dilemmaFeedback}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDilemmaFeedback(null)}
                    className="text-xs font-bold text-[#AEC0C1] hover:text-[#F1EDE2] px-2 py-1"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Quick Jump to Illustrated Grand Continental Atlas & Raids */}
              <div className="rounded-xl bg-[#18262C] border border-[#E8AD55]/40 px-3 py-2 flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="min-w-0 flex-1 text-xs text-[#CBD8D9] break-words">
                  <strong className="text-[#E8AD55]">Grand Continental Atlas:</strong> Explore all 7 named regions, Clans, treaties, sea lanes, and 24×18 offensive raids.
                </div>
                <button
                  type="button"
                  onClick={() => setTab('atlas')}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl rim-btn-brass text-xs font-extrabold flex items-center gap-1.5 shrink-0 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                >
                  <Swords className="w-3.5 h-3.5 shrink-0" />
                  <span>Open Grand Atlas &amp; Raids</span>
                </button>
              </div>

              {/* Active Expedition Dilemmas (tactical choices) */}
              {dilemmaExpeditions.map((exp) => {
                const team = state.pawns.filter((p) => exp.pawnIds.includes(p.id));
                const teamHasRanged = team.some((p) => isRangedWeapon(p.weapon));
                const isOwedKin = exp.nodeId === 'owed_life_kin';
                return (
                  <div
                    key={exp.id}
                    className={`rounded-2xl border p-3.5 space-y-3 ${
                      isOwedKin
                        ? 'bg-[#281E20] border-[#E56358]/70'
                        : 'bg-[#202B2F] border-[#E8AD55]/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#E8AD55]">
                          {isOwedKin ? 'Urgent Rescue Dilemma' : 'Expedition Tactical Decision'}
                        </div>
                        <h3 className="rim-display text-lg font-bold text-[#F1EDE2]">
                          {exp.dilemmaTitle ?? `Expedition at ${exp.nodeName}`}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {team.map((p) => {
                          const wName = WEAPONS[p.weapon]?.name ?? p.weapon;
                          const ranged = isRangedWeapon(p.weapon);
                          return (
                            <div
                              key={p.id}
                              className="flex items-center gap-1.5 bg-[#11191C] border border-[#AEC0C1]/25 rounded-lg px-2 py-1"
                            >
                              <CharacterPortraitSVG pawn={p} size={26} />
                              <div className="leading-tight">
                                <div className="text-[11px] font-bold text-[#F1EDE2]">{p.name}</div>
                                <div
                                  className={`text-[10px] font-semibold ${
                                    ranged ? 'text-[#71BD88]' : 'text-[#F1A543]'
                                  }`}
                                >
                                  {wName}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <p className="text-xs text-[#AEC0C1] leading-relaxed">{exp.dilemmaText}</p>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(exp.choices ?? []).map((ch) => {
                        const roleMeta = ch.tacticRole ? TACTIC_ROLE_META[ch.tacticRole] : null;
                        const RoleIcon = roleMeta?.icon;
                        const missingRanged = Boolean(ch.requiresRanged && !teamHasRanged);
                        const bestSkill = ch.skillCheck
                          ? team.length > 0
                            ? ch.requiresRanged
                              ? Math.max(
                                  ...team.map(
                                    (p) =>
                                      p.skills[ch.skillCheck!] +
                                      (p.hasBionic ? 3 : 0) +
                                      getWeaponRangeBonusForUi(p.weapon)
                                  )
                                )
                              : Math.max(
                                  ...team.map((p) => p.skills[ch.skillCheck!] + (p.hasBionic ? 3 : 0))
                                )
                            : 0
                          : null;
                        const strongOdds =
                          !missingRanged &&
                          (bestSkill !== null && ch.difficulty !== undefined
                            ? bestSkill >= ch.difficulty
                            : true);

                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => handleResolveDilemma(exp.id, ch.id)}
                            className={`min-h-[44px] text-left rounded-xl p-3 bg-[#1C282D] border transition flex flex-col justify-between gap-2 ${
                              missingRanged
                                ? 'border-[#E56358]/60 hover:border-[#E56358]'
                                : 'border-[#AEC0C1]/30 hover:border-[#E8AD55]'
                            }`}
                          >
                            <div className="space-y-1.5">
                              {roleMeta && (
                                <div className="flex flex-wrap items-center gap-1">
                                  <span
                                    className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-[0.05em] px-1.5 py-0.5 rounded border ${roleMeta.badgeClass}`}
                                  >
                                    {RoleIcon && <RoleIcon className="w-3 h-3 shrink-0" />}
                                    {roleMeta.label}
                                  </span>
                                  {missingRanged && (
                                    <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#B9382F]/35 border border-[#E56358]/65 text-[#F08076] rf-nums">
                                      No Ranged (-5)
                                    </span>
                                  )}
                                </div>
                              )}
                              <div className="text-xs font-bold text-[#F1EDE2] leading-snug">
                                {ch.label}
                              </div>
                              <p className="text-[11px] text-[#AEC0C1] leading-snug">{ch.desc}</p>
                            </div>
                            <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-[#AEC0C1]/15">
                              {ch.skillCheck && ch.difficulty !== undefined ? (
                                <span
                                  className={`text-[11px] font-bold rf-nums px-2 py-0.5 rounded-md ${
                                    missingRanged
                                      ? 'bg-[#E56358]/20 text-[#F08076]'
                                      : strongOdds
                                        ? 'bg-[#71BD88]/20 text-[#71BD88]'
                                        : 'bg-[#F1A543]/20 text-[#F1A543]'
                                  }`}
                                >
                                  {SKILL_LABELS[ch.skillCheck]} {bestSkill}/{ch.difficulty}
                                </span>
                              ) : (
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#65B5CE]/20 text-[#65B5CE]">
                                  Guaranteed Safe
                                </span>
                              )}
                              <span className="text-[11px] font-extrabold text-[#E8AD55]">
                                Execute →
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Main 2-Column Sector Map + Briefing */}
              <div className="rf-sector-layout grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-3">
                {/* Interactive Stylized Drift-7 Sector Map */}
                <div className="rim-panel min-w-0 rounded-2xl p-3 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Radio className="w-4 h-4 text-[#65B5CE]" />
                      <span className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#F1EDE2]">
                        Drift-7 Orbital Sector Chart
                      </span>
                    </div>
                    <span className="text-[11px] text-[#AEC0C1] rf-nums">
                      {worldNodes.filter((n) => n.discovered).length}/{worldNodes.length} Sites Charted
                    </span>
                  </div>

                  {/* Positioned Interactive Map Surface */}
                  <div className="relative w-full shrink-0 min-h-[208px] aspect-[16/10] rounded-xl overflow-hidden border border-[#AEC0C1]/25 bg-[#0E1619]">
                    {/* Stylized Topographic + Radar SVG Layer */}
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      aria-hidden="true"
                    >
                      <defs>
                        <radialGradient id="rfSectorGlow" cx="50%" cy="48%" r="58%">
                          <stop offset="0%" stopColor="#263B42" stopOpacity="0.65" />
                          <stop offset="65%" stopColor="#162328" stopOpacity="0.85" />
                          <stop offset="100%" stopColor="#0C1316" stopOpacity="1" />
                        </radialGradient>
                      </defs>
                      <rect x="0" y="0" width="100" height="100" fill="url(#rfSectorGlow)" />

                      {/* Contour Rings & Tactical Grid */}
                      <circle cx="50" cy="48" r="16" fill="none" stroke="#65B5CE" strokeOpacity="0.16" strokeWidth="0.35" strokeDasharray="1.5 1.5" />
                      <circle cx="50" cy="48" r="32" fill="none" stroke="#65B5CE" strokeOpacity="0.14" strokeWidth="0.35" strokeDasharray="1.5 1.5" />
                      <circle cx="50" cy="48" r="48" fill="none" stroke="#AEC0C1" strokeOpacity="0.1" strokeWidth="0.35" />

                      {/* Stylized Terrain Ridges */}
                      <path
                        d="M 4 38 Q 22 25 39 36 T 72 28 T 96 40"
                        fill="none"
                        stroke="#71BD88"
                        strokeOpacity="0.14"
                        strokeWidth="0.7"
                      />
                      <path
                        d="M 6 72 Q 28 60 52 74 T 95 66"
                        fill="none"
                        stroke="#E8AD55"
                        strokeOpacity="0.13"
                        strokeWidth="0.7"
                      />

                      {/* Mystery Chain Connectors */}
                      {worldNodes.map((node) => {
                        if (!node.nextNodeId) return null;
                        const next = worldNodes.find((n) => n.id === node.nextNodeId);
                        if (!next) return null;
                        return (
                          <line
                            key={`chain_${node.id}`}
                            x1={node.x}
                            y1={node.y}
                            x2={next.x}
                            y2={next.y}
                            stroke={next.discovered ? '#E8AD55' : '#AEC0C1'}
                            strokeOpacity={next.discovered ? 0.45 : 0.2}
                            strokeWidth="0.55"
                            strokeDasharray="1.4 1.4"
                          />
                        );
                      })}

                      {/* Active Expedition Route Lines */}
                      {activeExpeditions.map((exp) => {
                        const target = worldNodes.find((n) => n.id === exp.nodeId);
                        if (!target) return null;
                        const totalTravel = Math.max(1, exp.arrivesAt - exp.departedAt);
                        const progress =
                          exp.status === 'traveling'
                            ? Math.max(0.08, Math.min(0.95, (state.gameTime - exp.departedAt) / totalTravel))
                            : exp.status === 'dilemma'
                              ? 1
                              : Math.max(
                                  0.05,
                                  Math.min(0.95, (exp.returnsAt - state.gameTime) / 16)
                                );
                        const px = HOME_POS.x + (target.x - HOME_POS.x) * progress;
                        const py = HOME_POS.y + (target.y - HOME_POS.y) * progress;
                        const routeColor =
                          exp.status === 'dilemma'
                            ? '#E8AD55'
                            : exp.status === 'returning'
                              ? '#71BD88'
                              : '#65B5CE';
                        return (
                          <g key={`route_${exp.id}`}>
                            <line
                              x1={HOME_POS.x}
                              y1={HOME_POS.y}
                              x2={target.x}
                              y2={target.y}
                              stroke={routeColor}
                              strokeWidth="0.85"
                              strokeDasharray="2 1.2"
                            />
                            <circle cx={px} cy={py} r="1.9" fill={routeColor} stroke="#11191C" strokeWidth="0.6" />
                          </g>
                        );
                      })}
                    </svg>

                    {/* Home Colony Marker */}
                    <div
                      title={state.colonyName}
                      className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ left: `${HOME_POS.x}%`, top: `${HOME_POS.y}%` }}
                    >
                      <div className="w-7 h-7 rounded-full bg-[#E8AD55] text-[#11191C] border-2 border-[#F1EDE2] shadow-lg flex items-center justify-center">
                        <Flag className="w-3.5 h-3.5" />
                      </div>
                    </div>

                    {/* Plotted World Nodes */}
                    {worldNodes.map((node) => {
                      const isSelected = selectedNode?.id === node.id;
                      const isOwedKin = node.id === 'owed_life_kin';
                      const depleted = isNodeDepleted(node, state);
                      const activeExp = activeExpeditions.find((e) => e.nodeId === node.id);
                      const kindMeta = NODE_KIND_META[node.kind] ?? NODE_KIND_META.signal;

                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => setSelectedNodeId(node.id)}
                          style={{ left: `${node.x}%`, top: `${node.y}%` }}
                          className="absolute -translate-x-1/2 -translate-y-1/2 w-[44px] h-[44px] grid place-items-center rounded-full"
                          aria-pressed={isSelected}
                          title={node.discovered ? node.name : 'Uncharted Signal'}
                          aria-label={node.discovered ? node.name : 'Uncharted Sector Signal'}
                        >
                          <span
                            className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-extrabold border-2 transition ${
                              !node.discovered
                                ? 'bg-[#1C282D]/90 border-[#AEC0C1]/40 text-[#AEC0C1]'
                                : isOwedKin
                                  ? 'bg-[#B9382F] border-[#F1EDE2] text-[#F1EDE2] rf-pulse-danger'
                                  : depleted
                                    ? 'bg-[#1B2529] border-[#94A3B8]/60 text-[#94A3B8] opacity-80'
                                    : 'bg-[#1C282D] text-[#F1EDE2]'
                            } ${isSelected ? 'scale-115 ring-2 ring-[#E8AD55]' : 'hover:scale-105'}`}
                            style={
                              node.discovered && !isOwedKin && !depleted
                                ? { borderColor: kindMeta.color }
                                : undefined
                            }
                          >
                            {!node.discovered ? '?' : isOwedKin ? 'SOS' : depleted ? '✓' : kindMeta.short}
                          </span>
                          {activeExp && (
                            <span className="absolute top-0.5 right-0.5 h-3 w-3 rounded-full bg-[#65B5CE] border-2 border-[#11191C]" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Keep the full name out of the radar so it never obscures a neighboring target. */}
                  {selectedNode && (
                    <div className="flex gap-2 items-center text-[13px] text-[#E8AD55] font-bold" aria-live="polite">
                      <MapPin size={16} className="shrink-0" />
                      <span>{selectedNode.discovered ? selectedNode.name : 'Uncharted Signal'}</span>
                      {nodeActiveExpedition && (
                        <span className="ml-auto shrink-0 text-[11px] text-[#98DBEC]">
                          {nodeActiveExpedition.status === 'dilemma' ? 'Act Now!' :
                            nodeActiveExpedition.status === 'returning' ? 'Returning' : 'En Route'}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Active Expeditions Live Status Strip */}
                  {activeExpeditions.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#AEC0C1]">
                        Active Field Expeditions ({activeExpeditions.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {activeExpeditions.map((exp) => {
                          const eta =
                            exp.status === 'traveling'
                              ? Math.max(0, Math.round(exp.arrivesAt - state.gameTime))
                              : exp.status === 'returning'
                                ? Math.max(0, Math.round(exp.returnsAt - state.gameTime))
                                : 0;
                          const etaSim = eta > 0 ? formatSimHoursFromSec(eta) : '0.0h';
                          return (
                            <div
                              key={exp.id}
                              className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/25 px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[#F1EDE2] truncate">
                                  {exp.nodeName}
                                </div>
                                <div className="text-[11px] text-[#AEC0C1] rf-nums">
                                  {exp.pawnIds.length} scout{exp.pawnIds.length > 1 ? 's' : ''} ·{' '}
                                  {exp.status === 'dilemma'
                                    ? 'Awaiting tactical order'
                                    : exp.status === 'returning'
                                      ? `Home in ~${etaSim} (${eta}s)`
                                      : `Arrives in ~${etaSim} (${eta}s)`}
                                </div>
                              </div>
                              <span
                                className={`text-[11px] font-bold px-2 py-1 rounded-lg shrink-0 ${
                                  exp.status === 'dilemma'
                                    ? 'bg-[#E8AD55] text-[#11191C]'
                                    : exp.status === 'returning'
                                      ? 'bg-[#71BD88]/20 text-[#71BD88]'
                                      : 'bg-[#65B5CE]/20 text-[#65B5CE]'
                                }`}
                              >
                                {exp.status === 'dilemma'
                                  ? 'Dilemma'
                                  : exp.status === 'returning'
                                    ? 'Returning'
                                    : 'Traveling'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Quick Site Selector Chips (for effortless thumb selection) */}
                  <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[#AEC0C1]/15">
                    {worldNodes.map((node) => {
                      const active = selectedNode?.id === node.id;
                      const depleted = isNodeDepleted(node, state);
                      return (
                        <button
                          key={`chip_${node.id}`}
                          type="button"
                          onClick={() => setSelectedNodeId(node.id)}
                          aria-pressed={active}
                          className={`min-h-[44px] px-2 py-1 rounded-lg text-[11px] font-bold text-left border transition flex items-center gap-1.5 ${
                            active
                              ? 'bg-[#E8AD55]/20 border-[#E8AD55] text-[#E8AD55]'
                              : node.id === 'owed_life_kin'
                                ? 'bg-[#B9382F]/25 border-[#E56358]/70 text-[#F08076]'
                                : depleted
                                  ? 'bg-[#192327]/75 border-[#94A3B8]/25 text-[#94A3B8]'
                                  : 'bg-[#26363B]/75 border-[#AEC0C1]/20 text-[#AEC0C1] hover:text-[#F1EDE2]'
                          }`}
                        >
                          <span aria-hidden="true" className="w-6 shrink-0 text-center text-[10px] font-extrabold"
                            style={{ color: !node.discovered ? '#AEC0C1' : node.id === 'owed_life_kin' ? '#F08076' : NODE_KIND_META[node.kind]?.color }}>
                            {!node.discovered ? '?' : node.id === 'owed_life_kin' ? 'SOS' : depleted ? '✓' : NODE_KIND_META[node.kind]?.short}
                          </span>
                          <span>
                            {node.discovered ? node.name : 'Uncharted Signal'}
                            {depleted ? ' (Depleted)' : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right Column: Mission Briefing & Squad Selector */}
                <div className="rim-panel min-w-0 rounded-2xl p-3.5 flex flex-col justify-between gap-3">
                  {selectedNode ? (
                    <>
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#E8AD55]">
                              {selectedNode.id === 'owed_life_kin'
                                ? 'Owed Life Rescue Mission'
                                : selectedNode.discovered
                                  ? NODE_KIND_META[selectedNode.kind]?.label ?? 'Sector Site'
                                  : 'Fog of War'}
                            </div>
                            <h3 className="rim-display text-lg font-bold text-[#F1EDE2] leading-tight">
                              {selectedNode.discovered ? selectedNode.name : 'Uncharted Sector Signal'}
                            </h3>
                          </div>
                          {selectedNode.discovered && (
                            <span
                              className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded-md border shrink-0 ${
                                selectedNodeDepleted
                                  ? 'bg-[#94A3B8]/15 border-[#94A3B8]/50 text-[#CBD5E1]'
                                  : selectedNode.risk === 'high'
                                    ? 'bg-[#E56358]/20 border-[#E56358]/60 text-[#F08076]'
                                    : selectedNode.risk === 'medium'
                                      ? 'bg-[#F1A543]/20 border-[#F1A543]/60 text-[#F1A543]'
                                      : 'bg-[#71BD88]/20 border-[#71BD88]/60 text-[#71BD88]'
                              }`}
                            >
                              {selectedNodeDepleted ? 'Depleted' : `${selectedNode.risk} Risk`}
                            </span>
                          )}
                        </div>

                        {!selectedNode.discovered ? (
                          <div className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/25 p-3 text-xs text-[#AEC0C1] leading-relaxed">
                            Coordinates are shrouded in orbital static. Investigate earlier{' '}
                            <strong className="text-[#F1EDE2]">Signal</strong> or{' '}
                            <strong className="text-[#F1EDE2]">Bunker</strong> sites on Drift-7 to
                            decrypt this sector node.
                          </div>
                        ) : (
                          <>
                            {selectedNode.id===mission?.nodeId && kinReport}
                            {/* Priority 1: Clear SITE DEPLETED badge & historical outcome */}
                            {selectedNodeDepleted && (
                              <div className="rounded-xl bg-[#192327] border border-[#94A3B8]/55 p-2.5 space-y-1.5">
                                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#94A3B8]/20 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#E2E8F0] rf-nums">
                                  SITE DEPLETED
                                  {selectedNode.resolvedDay !== undefined
                                    ? ` · Resolved Day ${selectedNode.resolvedDay}`
                                    : ' · Already Explored'}
                                </div>
                                {selectedNode.resolvedOutcome ? (
                                  <p className="text-xs text-[#AEC0C1] leading-snug">
                                    {selectedNode.resolvedOutcome}
                                  </p>
                                ) : (
                                  <p className="text-xs text-[#AEC0C1] leading-snug">
                                    This sector site has already been cleared. Nothing of value remains.
                                  </p>
                                )}
                              </div>
                            )}

                            <p className="text-xs text-[#AEC0C1] leading-relaxed">
                              {selectedNode.clueText}
                            </p>

                            <div className="grid grid-cols-2 gap-2 text-xs">
                              <div className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/20 p-2">
                                <div className="text-[11px] text-[#AEC0C1]">Est. Round-Trip</div>
                                <div className="font-bold text-[#F1EDE2] rf-nums">
                                  ~{selectedTravelEst?.roundTripHours ?? 8.8}h sim
                                </div>
                                <div className="text-[10px] text-[#AEC0C1] rf-nums">
                                  {watchGuard && <span className="block text-[#82DDA9]">{watchTrip ? 'Night watch · 20% shorter outbound trip' : 'Take ' + state.pawns.find(p=>p.id===watchGuard)?.name + ' for a 20% shorter outbound trip'}</span>}
                                  {selectedTravelEst?.outboundHours ?? 5.6}h out ({selectedTravelEst?.outboundSec ?? 28}s) ·{' '}
                                  {selectedTravelEst?.returnHours ?? 3.2}h back ({selectedTravelEst?.returnSec ?? 16}s)
                                </div>
                              </div>
                              <div className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/20 p-2">
                                <div className="text-[11px] text-[#AEC0C1]">Site Status</div>
                                <div
                                  className={`font-bold ${
                                    selectedNodeDepleted
                                      ? 'text-[#94A3B8]'
                                      : nodeActiveExpedition
                                        ? 'text-[#65B5CE]'
                                        : 'text-[#71BD88]'
                                  }`}
                                >
                                  {nodeActiveExpedition
                                    ? 'Expedition Active'
                                    : selectedNodeDepleted
                                      ? 'Depleted'
                                      : 'Ready to Scout'}
                                </div>
                                {selectedNode.visits !== undefined && selectedNode.visits > 0 && (
                                  <div className="text-[10px] text-[#AEC0C1] rf-nums">
                                    Visits: {selectedNode.visits}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Priority 4: Live Echo Settlement Telemetry when selecting an echo_city node */}
                            {selectedNode.kind === 'echo_city' && selectedEcho && (() => {
                              const statusMeta = getEchoStatusMeta(selectedEcho);
                              const sp = ensureEchoStockpile(selectedEcho);
                              const isAbandoned =
                                selectedEcho.status === 'abandoned' || selectedEcho.population <= 0;
                              const edicts = selectedEcho.edicts ?? [];
                              const recentChronicle = [...(selectedEcho.chronicle ?? [])].slice(-4).reverse();
                              const aidCooldownLeft =
                                selectedEcho.lastAidDay !== undefined
                                  ? Math.max(0, 4 - (state.day - selectedEcho.lastAidDay))
                                  : 0;

                              return (
                                <div className="rounded-xl bg-[#162226] border border-[#71BD88]/40 p-2.5 space-y-2">
                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#71BD88]">
                                        Echo Settlement Live Status
                                      </span>
                                      {(selectedEcho.campLabel || selectedEcho.campBannerColor) && (
                                        <span
                                          data-testid="map-echo-pennant"
                                          className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#11191C] border border-[#AEC0C1]/35 text-[#F1EDE2]"
                                        >
                                          <span
                                            className="w-2.5 h-2.5 rounded-sm shrink-0 border border-black/35"
                                            style={{
                                              backgroundColor:
                                                selectedEcho.campBannerColor || '#E8AD55',
                                            }}
                                            aria-hidden="true"
                                          />
                                          <span className="truncate max-w-[130px]">
                                            {selectedEcho.campLabel || selectedEcho.name}
                                          </span>
                                        </span>
                                      )}
                                    </div>
                                    <span
                                      className="text-[11px] font-extrabold px-2 py-0.5 rounded border"
                                      style={{
                                        color: statusMeta.color,
                                        borderColor: `${statusMeta.color}66`,
                                        backgroundColor: `${statusMeta.color}1F`,
                                      }}
                                    >
                                      {statusMeta.label}
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                                    <div className="rounded-lg bg-[#11191C]/75 px-2 py-1.5 border border-[#AEC0C1]/15">
                                      <div className="text-[#AEC0C1]">Leadership</div>
                                      <div className="font-bold text-[#F1EDE2] truncate">
                                        {isAbandoned
                                          ? 'Uninhabited Ghost Outpost'
                                          : selectedEcho.leaderName ?? 'Settler Council'}
                                      </div>
                                      {!isAbandoned && selectedEcho.leaderTrait && (
                                        <div className="text-[10px] text-[#E8AD55]">{selectedEcho.leaderTrait}</div>
                                      )}
                                    </div>
                                    <div className="rounded-lg bg-[#11191C]/75 px-2 py-1.5 border border-[#AEC0C1]/15 rf-nums">
                                      <div className="text-[#AEC0C1]">Residents &amp; Trust</div>
                                      <div className="font-bold text-[#F1EDE2]">
                                        {selectedEcho.population} pop · GW{' '}
                                        {selectedEcho.goodwill >= 0 ? `+${selectedEcho.goodwill}` : selectedEcho.goodwill}
                                      </div>
                                      <div className="text-[10px] text-[#AEC0C1] capitalize">
                                        {selectedEcho.biome} biome
                                      </div>
                                    </div>
                                  </div>

                                  {/* Real Stockpile */}
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.08em] text-[#AEC0C1]">
                                      <span>Real Storeroom Stockpile</span>
                                      {selectedEcho.salvaged && (
                                        <span className="text-[#F08076]">Salvaged Clean</span>
                                      )}
                                    </div>
                                    <div className="grid grid-cols-3 gap-1 text-[11px] rf-nums">
                                      <div className="rounded bg-[#11191C]/75 px-1.5 py-1 text-[#F1EDE2]">
                                        Wood: <strong>{sp.wood}</strong>
                                      </div>
                                      <div className="rounded bg-[#11191C]/75 px-1.5 py-1 text-[#F1EDE2]">
                                        Steel: <strong>{sp.steel}</strong>
                                      </div>
                                      <div className="rounded bg-[#11191C]/75 px-1.5 py-1 text-[#F1EDE2]">
                                        Meals: <strong>{sp.meal}</strong>
                                      </div>
                                      <div className="rounded bg-[#11191C]/75 px-1.5 py-1 text-[#F1EDE2]">
                                        Silver: <strong>{sp.silver}</strong>
                                      </div>
                                      <div className="rounded bg-[#11191C]/75 px-1.5 py-1 text-[#F1EDE2]">
                                        Meds: <strong>{sp.medicine}</strong>
                                      </div>
                                      <div className="rounded bg-[#11191C]/75 px-1.5 py-1 text-[#F1EDE2]">
                                        Stone: <strong>{sp.stone}</strong>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Policies / Edicts */}
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span className="text-[10px] font-bold uppercase text-[#AEC0C1] mr-1">
                                      Policy:
                                    </span>
                                    {edicts.length > 0 ? (
                                      edicts.map((ed) => (
                                        <span
                                          key={ed}
                                          className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#26363B] border border-[#E8AD55]/35 text-[#E8AD55]"
                                        >
                                          {formatEdictLabel(ed)}
                                        </span>
                                      ))
                                    ) : (
                                      <span className="text-[10px] text-[#AEC0C1]">Balanced Charter</span>
                                    )}
                                    {!isAbandoned && aidCooldownLeft > 0 && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F1A543]/15 text-[#F1A543] rf-nums">
                                        Aid Cooldown: {aidCooldownLeft}d
                                      </span>
                                    )}
                                  </div>

                                  {/* Echo Chronicle */}
                                  {recentChronicle.length > 0 && (
                                    <div className="space-y-1 pt-1 border-t border-[#AEC0C1]/15">
                                      <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#65B5CE]">
                                        Echo Chronicle
                                      </div>
                                      <div className="space-y-1 max-h-24 overflow-y-auto pr-0.5">
                                        {recentChronicle.map((entry, idx) => (
                                          <div
                                            key={idx}
                                            className="text-[11px] text-[#AEC0C1] leading-snug bg-[#11191C]/65 rounded px-2 py-1"
                                          >
                                            {entry}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            {!selectedNodeDepleted && (
                              <div className="rounded-xl bg-[#162125] border border-[#65B5CE]/35 p-2.5">
                                <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#65B5CE] mb-0.5">
                                  Projected Salvage &amp; Outcomes
                                </div>
                                <div className="text-xs text-[#F1EDE2]">{selectedNode.rewardSummary}</div>
                              </div>
                            )}

                            {/* Squad Picker (hidden when site is depleted) */}
                            {!nodeActiveExpedition && !selectedNodeDepleted && (
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-bold text-[#F1EDE2]">
                                    Select Expedition Squad ({validSquadIds.length}/3)
                                  </span>
                                  <span className="text-[11px] text-[#AEC0C1]">
                                    {availableColonists.length} healthy ready
                                  </span>
                                </div>

                                {availableColonists.length === 0 ? (
                                  <div className="rounded-xl bg-[#26363B] border border-[#F1A543]/40 p-2.5 text-xs text-[#F1A543]">
                                    No healthy colonists are available at camp right now.
                                  </div>
                                ) : (
                                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                                    {availableColonists.map((pawn) => {
                                      const picked = validSquadIds.includes(pawn.id);
                                      const top = getTopSkills(pawn);
                                      const doc = isActiveDoctor(pawn);
                                      const weaponName = WEAPONS[pawn.weapon]?.name ?? pawn.weapon;
                                      const ranged = isRangedWeapon(pawn.weapon);
                                      return (
                                        <button
                                          key={pawn.id}
                                          type="button"
                                          onClick={() => toggleSquadPawn(pawn.id)}
                                          className={`w-full min-h-[48px] text-left rounded-xl px-2.5 py-1.5 border transition flex items-center justify-between gap-2 ${
                                            picked
                                              ? 'bg-[#2E2A1E] border-[#E8AD55] shadow-sm'
                                              : 'bg-[#26363B]/75 border-[#AEC0C1]/20 hover:border-[#AEC0C1]/45'
                                          }`}
                                        >
                                          <div className="flex items-center gap-2 min-w-0">
                                            <CharacterPortraitSVG pawn={pawn} size={32} />
                                            <div className="min-w-0">
                                              <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="text-xs font-bold text-[#F1EDE2] truncate">
                                                  {pawn.name}
                                                </span>
                                                <span
                                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                                    ranged
                                                      ? 'bg-[#71BD88]/18 text-[#71BD88]'
                                                      : 'bg-[#F1A543]/18 text-[#F1A543]'
                                                  }`}
                                                >
                                                  {weaponName}
                                                </span>
                                                {doc && (
                                                  <span className="inline-flex items-center gap-0.5 text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#E56358]/20 text-[#F08076]">
                                                    <Stethoscope className="w-3 h-3" />
                                                    Doc
                                                  </span>
                                                )}
                                              </div>
                                              <div className="text-[11px] text-[#AEC0C1] rf-nums">
                                                HP {Math.round(pawn.hp)}/{pawn.maxHp} ·{' '}
                                                {top.map((s) => `${s.label} ${s.val}`).join(' · ')}
                                              </div>
                                            </div>
                                          </div>
                                          <span
                                            className={`text-[11px] font-bold px-2 py-1 rounded-lg shrink-0 ${
                                              picked
                                                ? 'bg-[#E8AD55] text-[#11191C]'
                                                : 'bg-[#11191C] text-[#AEC0C1]'
                                            }`}
                                          >
                                            {picked ? 'Assigned' : 'Pick'}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* Honest Pre-Dispatch Squad & Home Readiness Card */}
                                {dispatchBriefing && (
                                  <div
                                    data-testid="squad-home-readiness"
                                    className="rounded-xl bg-[#162125] border border-[#AEC0C1]/30 p-2.5 space-y-2 text-[11px]"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-bold uppercase tracking-[0.08em] text-[#E8AD55] flex items-center gap-1">
                                        <ShieldCheck className="w-3.5 h-3.5" />
                                        Squad &amp; Home Readiness
                                      </span>
                                      {validSquadIds.length > 0 ? (
                                        <span
                                          className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded border ${
                                            dispatchBriefing.hasRangedWeapon
                                              ? 'bg-[#71BD88]/18 border-[#71BD88]/50 text-[#71BD88]'
                                              : 'bg-[#F1A543]/18 border-[#F1A543]/55 text-[#F1A543]'
                                          }`}
                                        >
                                          {dispatchBriefing.hasRangedWeapon
                                            ? 'Ranged Armed'
                                            : 'Melee-Only'}
                                        </span>
                                      ) : (
                                        <span className="text-[10px] text-[#AEC0C1]">
                                          Pick 1–3 scouts
                                        </span>
                                      )}
                                    </div>

                                    {/* Equipped Weapons & Peak Squad Skills */}
                                    <div className="rounded-lg bg-[#11191C]/80 border border-[#AEC0C1]/15 p-2 space-y-1">
                                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-[0.06em] text-[#AEC0C1]">
                                        <span>Equipped Weapons</span>
                                        {validSquadIds.length > 0 && (
                                          <span className="rf-nums text-[#F1EDE2]">
                                            Shoot {dispatchBriefing.bestShooting} · Int{' '}
                                            {dispatchBriefing.bestIntellectual} · Med{' '}
                                            {dispatchBriefing.bestMedical}
                                          </span>
                                        )}
                                      </div>
                                      {dispatchBriefing.equippedWeapons.length > 0 ? (
                                        <div className="flex flex-wrap gap-1">
                                          {dispatchBriefing.equippedWeapons.map((w) => (
                                            <span
                                              key={w.pawnId}
                                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                                w.ranged
                                                  ? 'bg-[#71BD88]/15 border-[#71BD88]/40 text-[#71BD88]'
                                                  : 'bg-[#F1A543]/15 border-[#F1A543]/40 text-[#F1A543]'
                                              }`}
                                            >
                                              {w.pawnName}: {WEAPONS[w.weapon]?.name ?? w.weapon}
                                            </span>
                                          ))}
                                        </div>
                                      ) : (
                                        <div className="text-[11px] text-[#AEC0C1]">
                                          No scouts assigned yet.
                                        </div>
                                      )}
                                    </div>

                                    {/* Amber Gear Warning Callout (Melee-only vs Turret Vault / Combat Site) */}
                                    {dispatchBriefing.gearWarning && (
                                      <div
                                        role="alert"
                                        className="rounded-lg bg-[#F1A543]/18 border border-[#F1A543]/75 p-2 flex items-start gap-2 text-[11px] text-[#FDE68A]"
                                      >
                                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F1A543]" />
                                        <div>
                                          <strong className="text-[#F1EDE2]">Gear Readiness Warning:</strong>{' '}
                                          {dispatchBriefing.gearWarning}
                                        </div>
                                      </div>
                                    )}

                                    {/* Staying at Camp + Trip Cost & Estimated Return */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                      <div className="rounded-lg bg-[#11191C]/80 border border-[#AEC0C1]/15 p-2 space-y-0.5">
                                        <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#AEC0C1]">
                                          Staying at Camp ({dispatchBriefing.stayingCount})
                                        </div>
                                        <div className="text-[11px] font-semibold text-[#F1EDE2] leading-snug">
                                          {dispatchBriefing.stayingNames.length > 0
                                            ? dispatchBriefing.stayingNames.join(', ')
                                            : 'Nobody — camp left unattended!'}
                                        </div>
                                        <div
                                          className={`text-[10px] font-bold ${
                                            dispatchBriefing.doctorStayingHome
                                              ? 'text-[#71BD88]'
                                              : 'text-[#F08076]'
                                          }`}
                                        >
                                          {dispatchBriefing.doctorStayingHome
                                            ? 'Doctor on duty at camp'
                                            : 'No healthy doctor staying home'}
                                        </div>
                                      </div>

                                      <div className="rounded-lg bg-[#11191C]/80 border border-[#AEC0C1]/15 p-2 space-y-0.5 rf-nums">
                                        <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#AEC0C1] flex items-center gap-1">
                                          <Clock className="w-3 h-3 text-[#65B5CE]" />
                                          Trip Cost &amp; Est. Return
                                        </div>
                                        <div className="text-[11px] font-bold text-[#F1EDE2]">
                                          ~{dispatchBriefing.travelHours}h sim round-trip
                                        </div>
                                        <div className="text-[10px] text-[#AEC0C1]">
                                          {dispatchBriefing.outboundHours}h out ·{' '}
                                          {dispatchBriefing.returnHours}h return
                                        </div>
                                        <div className="text-[10px] font-semibold text-[#E8AD55]">
                                          Est. Rations: ~{dispatchBriefing.mealConsumptionEstimate}{' '}
                                          Meal{dispatchBriefing.mealConsumptionEstimate === 1 ? '' : 's'}{' '}
                                          (Camp: {Math.max(0, Math.round(state.resources.meal ?? 0))})
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {/* Real Colony Doctor Warning */}
                                {leavesNoDoctorAtHome && (
                                  <div
                                    role="alert"
                                    className="rounded-xl bg-[#B9382F]/25 border border-[#E56358] p-2.5 flex items-start gap-2 text-xs text-[#F08076]"
                                  >
                                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#E56358]" />
                                    <div>
                                      <strong className="text-[#F1EDE2]">Colony Doctor Warning:</strong>{' '}
                                      Sending this squad leaves <strong>0 healthy doctors</strong> at
                                      camp! Injured colonists will not receive medical tending until
                                      the team returns.
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {selectedNode.discovered && !nodeActiveExpedition && (
                        <button
                          type="button"
                          disabled={selectedNodeDepleted || validSquadIds.length === 0}
                          onClick={handleLaunchExpedition}
                          className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl rim-display text-sm font-bold uppercase tracking-[0.08em] flex items-center justify-center gap-2 transition ${
                            selectedNodeDepleted
                              ? 'bg-[#1C282D] border border-[#94A3B8]/35 text-[#94A3B8] cursor-not-allowed'
                              : 'rim-btn-brass disabled:opacity-40'
                          }`}
                        >
                          <Send className="w-4 h-4" />
                          {selectedNodeDepleted
                            ? 'Site Depleted — Already Explored'
                            : `Launch Expedition (${validSquadIds.length}/3)`}
                        </button>
                      )}
                    </>
                  ) : (
                    <div className="text-xs text-[#AEC0C1] text-center py-8">
                      Select any site on the Drift-7 Sector Map to view its mission briefing.
                    </div>
                  )}
                </div>
              </div>

              {/* Wave 14 Track 4: Frontier Mystery Chains & Autonomous Frontier Scouting */}
              <div
                data-testid="frontier-mystery-panel"
                className="rim-panel min-w-0 rounded-2xl p-3 sm:p-3.5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-[#E8AD55] shrink-0" />
                    <h3 className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#F1EDE2] break-words">
                      Frontier Mystery Chains &amp; Auto-Scouting
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-[#162125] border border-[#AEC0C1]/25 text-[#AEC0C1] rf-nums shrink-0">
                    {mysteryChainsSummary.resolvedStages}/{mysteryChainsSummary.totalStages} Sites Cleared ·{' '}
                    {mysteryChainsSummary.completedChains}/{mysteryChainsSummary.totalChains} Chains
                  </span>
                </div>

                {/* 3 Multi-Stage Frontier Mystery Chains */}
                <div
                  data-testid="mystery-chains-grid"
                  className="grid grid-cols-1 md:grid-cols-3 gap-2"
                >
                  {mysteryChainsSummary.chains.map((chain) => {
                    const isFocused = Boolean(
                      chain.focusNodeId && selectedNode?.id === chain.focusNodeId
                    );
                    return (
                      <div
                        key={chain.id}
                        data-testid={`mystery-chain-${chain.id}`}
                        className="min-w-0 rounded-xl bg-[#162125] border border-[#AEC0C1]/25 p-2.5 flex flex-col justify-between gap-2"
                      >
                        <div className="space-y-2 min-w-0">
                          <div className="flex items-start justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-[#F1EDE2] leading-snug break-words">
                                {chain.title}
                              </div>
                              <div className="text-[10px] text-[#AEC0C1] leading-tight">
                                {chain.subtitle} · {chain.completedStages}/{chain.totalStages}
                              </div>
                            </div>
                            <span
                              className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded border shrink-0 whitespace-nowrap ${
                                MYSTERY_STATUS_BADGE_CLASSES[chain.status]
                              }`}
                            >
                              {chain.statusLabel}
                            </span>
                          </div>

                          {/* Stage 1 -> Stage 2 (and Stage 3 for Signal 404) Progression */}
                          <div className="space-y-1.5">
                            {chain.stages.map((stage, sIdx) => (
                              <div
                                key={stage.nodeId}
                                data-testid={`mystery-stage-${stage.nodeId}`}
                                className="rounded-lg bg-[#11191C]/85 border border-[#AEC0C1]/15 px-2 py-1.5 space-y-0.5 min-w-0"
                              >
                                <div className="flex items-center justify-between gap-1.5 min-w-0">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-[10px] font-extrabold text-[#E8AD55] rf-nums shrink-0">
                                      {sIdx > 0 ? '→ ' : ''}S{stage.stageNumber}
                                    </span>
                                    <span className="text-[11px] font-bold text-[#F1EDE2] truncate">
                                      {stage.name}
                                    </span>
                                  </div>
                                  <span
                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0 whitespace-nowrap ${
                                      MYSTERY_STATUS_BADGE_CLASSES[stage.status]
                                    }`}
                                  >
                                    {stage.statusLabel}
                                  </span>
                                </div>
                                {stage.status === 'locked' && (
                                  <div className="text-[10px] text-[#94A3B8] leading-tight break-words">
                                    {stage.unlockHint}
                                  </div>
                                )}
                                {stage.status === 'depleted' && stage.resolvedDay !== null && (
                                  <div className="text-[10px] text-[#AEC0C1] rf-nums leading-tight">
                                    Cleared Day {stage.resolvedDay} · One-time site depleted
                                  </div>
                                )}
                                {stage.returningCargo && (
                                  <div className="text-[10px] text-[#71BD88] leading-tight">
                                    Scout hauling physical salvage home
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>

                          <div className="text-[10px] text-[#AEC0C1] leading-snug break-words">
                            {chain.antiFarmingNote}
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid={`mystery-focus-${chain.id}`}
                          disabled={!chain.canFocus}
                          onClick={() => focusMysteryNode(chain.focusNodeId)}
                          className={`w-full min-h-[44px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition flex items-center justify-center gap-1.5 ${
                            !chain.canFocus
                              ? 'bg-[#192327] border-[#94A3B8]/25 text-[#94A3B8] cursor-not-allowed'
                              : isFocused
                                ? 'bg-[#E8AD55]/20 border-[#E8AD55] text-[#E8AD55]'
                                : 'bg-[#26363B] border-[#AEC0C1]/30 text-[#F1EDE2] hover:border-[#E8AD55]/70'
                          }`}
                        >
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {!chain.canFocus
                              ? 'Site Uncharted'
                              : isFocused
                                ? `Selected: ${chain.focusNodeLabel}`
                                : `Focus: ${chain.focusNodeLabel}`}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Live Autonomous Frontier Scouting Strip */}
                <div
                  data-testid="auto-scouting-strip"
                  className="rounded-xl bg-[#162125] border border-[#65B5CE]/30 p-2.5 sm:p-3 space-y-2.5 min-w-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Radio className="w-4 h-4 text-[#65B5CE] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold uppercase tracking-[0.08em] text-[#F1EDE2]">
                          Autonomous Frontier Scouting
                        </div>
                        <div className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                          {autoScoutingSummary.headline}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        data-testid="auto-scouting-status"
                        className={`text-[11px] font-extrabold uppercase px-2 py-0.5 rounded-lg border ${
                          autoScoutingSummary.status === 'active'
                            ? 'bg-[#71BD88]/20 border-[#71BD88]/60 text-[#71BD88]'
                            : 'bg-[#F1A543]/15 border-[#F1A543]/50 text-[#F1A543]'
                        }`}
                      >
                        {autoScoutingSummary.statusLabel}
                      </span>
                      <span className="text-[10px] font-bold text-[#AEC0C1] rf-nums">
                        {autoScoutingSummary.totalDispatches} sent · {autoScoutingSummary.totalResolved} cleared
                      </span>
                    </div>
                  </div>

                  {/* Safety & Surplus Gate Checklist */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {autoScoutingSummary.gates.map((gate) => (
                      <div
                        key={gate.id}
                        data-testid={`auto-scout-gate-${gate.id}`}
                        className={`rounded-lg px-2 py-1.5 border min-w-0 ${
                          gate.passed
                            ? 'bg-[#11191C]/80 border-[#71BD88]/35'
                            : 'bg-[#11191C]/80 border-[#F1A543]/40'
                        }`}
                      >
                        <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.06em]">
                          {gate.passed ? (
                            <CheckCircle2 className="w-3 h-3 text-[#71BD88] shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3 h-3 text-[#F1A543] shrink-0" />
                          )}
                          <span className="text-[#AEC0C1] truncate">{gate.label}</span>
                        </div>
                        <div
                          className={`text-[11px] font-bold rf-nums truncate ${
                            gate.passed ? 'text-[#F1EDE2]' : 'text-[#FDE68A]'
                          }`}
                        >
                          {gate.detail}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Autopilot & Day 6+ Gate Summary */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                    <span
                      className={`px-2 py-0.5 rounded border ${
                        autoScoutingSummary.autopilotOn
                          ? 'bg-[#71BD88]/15 border-[#71BD88]/40 text-[#71BD88]'
                          : 'bg-[#11191C] border-[#94A3B8]/35 text-[#94A3B8]'
                      }`}
                    >
                      Autopilot: {autoScoutingSummary.autopilotOn ? 'On' : 'Off'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border rf-nums ${
                        autoScoutingSummary.dayOk
                          ? 'bg-[#71BD88]/15 border-[#71BD88]/40 text-[#71BD88]'
                          : 'bg-[#11191C] border-[#F1A543]/40 text-[#F1A543]'
                      }`}
                    >
                      {autoScoutingSummary.firstLightGating
                        ? 'First Light Active'
                        : autoScoutingSummary.dayOk
                          ? `Day ${autoScoutingSummary.day} (Day 6+ Met)`
                          : `Day ${autoScoutingSummary.day}/6 Required`}
                    </span>
                    {autoScoutingSummary.lastDispatchDay !== null && (
                      <span className="px-2 py-0.5 rounded border bg-[#11191C] border-[#AEC0C1]/25 text-[#AEC0C1] rf-nums">
                        Last Dispatch: Day {autoScoutingSummary.lastDispatchDay}
                      </span>
                    )}
                  </div>

                  {/* Last Autonomous Scout Report / Active Mission */}
                  <div
                    data-testid="auto-scouting-report"
                    className="rounded-lg bg-[#11191C]/85 border border-[#AEC0C1]/20 p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      {autoScoutingSummary.activeMission ? (
                        <>
                          <div className="text-[11px] font-bold text-[#65B5CE] break-words">
                            Live Auto-Scout · {autoScoutingSummary.activeMission.scoutName} →{' '}
                            {autoScoutingSummary.activeMission.nodeName} (
                            {autoScoutingSummary.activeMission.phaseLabel})
                          </div>
                          <div className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                            Volunteer paid real travel rations and will resolve safely before hauling salvage home.
                          </div>
                        </>
                      ) : autoScoutingSummary.lastReport ? (
                        <>
                          <div className="text-[11px] font-bold text-[#F1EDE2] break-words">
                            Last Scout Report · {autoScoutingSummary.lastReport.siteName}
                            {autoScoutingSummary.lastReport.scoutName
                              ? ` (${autoScoutingSummary.lastReport.scoutName})`
                              : ''}
                            {autoScoutingSummary.lastReport.day !== null
                              ? ` · Day ${autoScoutingSummary.lastReport.day}`
                              : ''}
                          </div>
                          <div className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                            {autoScoutingSummary.lastReport.outcome}
                          </div>
                        </>
                      ) : (
                        <div className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                          No autonomous scout reports yet. When Autopilot is active on Day 6+ with 4+ healthy colonists, surplus meals, and 0 emergencies, volunteers scout charted sites automatically.
                        </div>
                      )}
                    </div>

                    {autoScoutingSummary.activeMission ? (
                      <button
                        type="button"
                        data-testid="auto-scout-focus-site"
                        onClick={() => focusMysteryNode(autoScoutingSummary.activeMission!.nodeId)}
                        className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#26363B] border border-[#65B5CE]/50 text-[#98DBEC] text-[11px] font-bold shrink-0 whitespace-nowrap hover:border-[#65B5CE]"
                      >
                        Select Site
                      </button>
                    ) : autoScoutingSummary.lastReport?.canFocusSite ? (
                      <button
                        type="button"
                        data-testid="auto-scout-focus-site"
                        onClick={() => focusMysteryNode(autoScoutingSummary.lastReport!.nodeId)}
                        className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#26363B] border border-[#AEC0C1]/35 text-[#F1EDE2] text-[11px] font-bold shrink-0 whitespace-nowrap hover:border-[#E8AD55]/70"
                      >
                        Select Site
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Wave 20 Track 3: Ancient Frontier Relics Panel */}
              <section
                data-testid="frontier-relics-panel"
                className="rim-panel min-w-0 rounded-2xl p-3 sm:p-3.5 space-y-3 border border-[#E8AD55]/30"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Landmark className="w-4 h-4 text-[#E8AD55] shrink-0" />
                    <h3 className="rim-display text-sm font-bold uppercase tracking-[0.08em] text-[#F1EDE2] break-words">
                      Ancient Frontier Relics
                    </h3>
                  </div>
                  <span
                    data-testid="frontier-relics-count"
                    className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-[#162125] border border-[#E8AD55]/35 text-[#FFCA80] rf-nums shrink-0"
                  >
                    {frontierRelicsVm.headerCountLabel}
                  </span>
                </div>

                <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                  Unique 1-of-1 pre-collapse relics recovered from final Mystery Chain vaults (Stage-3 Signal 404 &amp; Stage-2 Observatory/Sanatorium). Mount recovered relics onto town square pedestals for permanent colony-wide bonuses.
                </p>

                {relicFeedback && (
                  <div
                    role="status"
                    data-testid="frontier-relics-feedback"
                    className="rounded-xl bg-[#1C282D] border border-[#71BD88]/55 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <p className="text-xs font-semibold text-[#F1EDE2] min-w-0 break-words flex-1">
                      {relicFeedback}
                    </p>
                    <button
                      type="button"
                      onClick={() => setRelicFeedback(null)}
                      className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold shrink-0"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <div
                  data-testid="frontier-relics-grid"
                  className="grid grid-cols-1 md:grid-cols-3 gap-2"
                >
                  {frontierRelicsVm.relics.map((relic) => (
                    <article
                      key={relic.id}
                      data-testid={`frontier-relic-${relic.id}`}
                      className={`min-w-0 rounded-xl bg-[#162125] border p-2.5 flex flex-col justify-between gap-2.5 ${
                        relic.status === 'installed'
                          ? 'border-[#71BD88]/45'
                          : relic.status === 'recovered'
                            ? 'border-[#E8AD55]/55'
                            : 'border-[#AEC0C1]/20'
                      }`}
                    >
                      <div className="space-y-2 min-w-0">
                        <div className="flex flex-wrap items-start justify-between gap-1.5 min-w-0">
                          <div className="min-w-0 flex-1">
                            <h4 className="text-xs font-extrabold text-[#F1EDE2] leading-snug break-words">
                              {relic.name}
                            </h4>
                            <div className="text-[10px] font-semibold text-[#94A3B8] leading-tight">
                              {relic.uniqueBadge}
                            </div>
                          </div>
                          <span
                            data-testid={`frontier-relic-status-${relic.id}`}
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md border shrink-0 whitespace-nowrap ${
                              RELIC_STATUS_BADGE_CLASSES[relic.status]
                            }`}
                          >
                            {relic.statusLabel}
                          </span>
                        </div>

                        <div
                          data-testid={`frontier-relic-effect-${relic.id}`}
                          className={`rounded-lg px-2 py-1.5 border text-[11px] font-extrabold leading-snug break-words ${
                            relic.status === 'installed'
                              ? 'bg-[#172B22]/90 border-[#71BD88]/40 text-[#9BDFAC]'
                              : 'bg-[#11191C]/85 border-[#E8AD55]/25 text-[#FFCA80]'
                          }`}
                        >
                          {relic.effectLabel}
                        </div>

                        <div
                          data-testid={`frontier-relic-source-${relic.id}`}
                          className="text-[11px] font-semibold text-[#A1DCEB] leading-snug break-words"
                        >
                          {relic.sourceVaultHint}
                        </div>

                        {relic.provenanceLine && (
                          <div
                            data-testid={`frontier-relic-provenance-${relic.id}`}
                            className="text-[10px] font-medium text-[#CBD5E1] leading-snug break-words rf-nums"
                          >
                            {relic.provenanceLine}
                          </div>
                        )}

                        <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                          {relic.description}
                        </p>
                      </div>

                      <div className="space-y-1.5 min-w-0">
                        {relic.status === 'recovered' ? (
                          <>
                            <button
                              type="button"
                              data-testid={`frontier-relic-install-${relic.id}`}
                              disabled={!relic.canInstall}
                              onClick={() => handleInstallFrontierRelic(relic.id)}
                              className="w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 bg-[#E8AD55]/20 border-[#E8AD55]/75 text-[#FFCA80] hover:bg-[#E8AD55]/30 disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                            >
                              <Sparkles className="w-3.5 h-3.5 shrink-0" />
                              <span className="break-words">{relic.installButtonLabel}</span>
                            </button>
                            {!relic.canInstall && relic.disabledReason && (
                              <p
                                data-testid={`frontier-relic-shortfall-${relic.id}`}
                                className="text-[11px] font-medium text-[#F1A543] leading-snug break-words rf-nums"
                              >
                                {relic.disabledReason}
                              </p>
                            )}
                          </>
                        ) : relic.status === 'installed' ? (
                          <div
                            data-testid={`frontier-relic-installed-badge-${relic.id}`}
                            className="rounded-xl bg-[#172B22]/90 border border-[#71BD88]/45 px-2.5 py-2 text-[11px] font-bold text-[#9BDFAC] flex items-center gap-1.5 min-w-0"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span className="break-words">
                              Mounted on Town Pedestal
                              {relic.installedDay !== null ? ` · Day ${relic.installedDay}` : ''}
                            </span>
                          </div>
                        ) : (
                          <div className="rounded-xl bg-[#11191C]/85 border border-white/10 px-2.5 py-2 text-[11px] text-[#94A3B8] flex items-center gap-1.5 min-w-0">
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span className="break-words">
                              Explore {relic.sourceNodeName} to recover
                            </span>
                          </div>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: FACTIONS & MARKET                                       */}
          {/* ============================================================== */}
          {tab === 'factions' && (
            <div className="space-y-3">
              {/* Frontier Trade Pulse Strip */}
              <section
                data-testid="world-trade-pulse"
                className="rim-panel rounded-2xl p-3 space-y-2 border border-[#E8AD55]/35"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <Sparkles className="w-4 h-4 text-[#E8AD55] shrink-0" />
                    <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#E8AD55]">
                      Frontier Trade Pulse
                    </span>
                    <span className="rim-display text-sm sm:text-base font-bold text-[#F1EDE2] break-words">
                      {worldTradePulse.eventName}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#11191C] border border-[#AEC0C1]/25 text-[#AEC0C1] rf-nums shrink-0">
                    {worldTradePulse.daysRemainingLabel}
                  </span>
                </div>

                <p className="text-xs text-[#AEC0C1] leading-snug break-words">
                  {worldTradePulse.headline}
                </p>

                <div className="flex flex-wrap items-center gap-1.5">
                  {worldTradePulse.topBoom && (
                    <span
                      data-testid="world-trade-pulse-boom"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#172B22] border border-[#71BD88]/50 text-[#71BD88] text-[11px] font-bold rf-nums whitespace-nowrap"
                    >
                      <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                      <span>Boom: {worldTradePulse.topBoom.pillText}</span>
                    </span>
                  )}
                  {worldTradePulse.topGlut && (
                    <span
                      data-testid="world-trade-pulse-glut"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#162730] border border-[#65B5CE]/50 text-[#65B5CE] text-[11px] font-bold rf-nums whitespace-nowrap"
                    >
                      <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                      <span>Glut: {worldTradePulse.topGlut.pillText}</span>
                    </span>
                  )}
                  {!worldTradePulse.topBoom && !worldTradePulse.topGlut && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1B262B] border border-[#AEC0C1]/25 text-[#AEC0C1] text-[11px] font-bold whitespace-nowrap">
                      Steady Frontier Prices
                    </span>
                  )}
                  <span
                    data-testid="world-trade-pulse-contracts"
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold rf-nums whitespace-nowrap ${
                      worldTradePulse.readyContractsCount > 0
                        ? 'bg-[#172B22] border-[#71BD88]/55 text-[#71BD88]'
                        : 'bg-[#26363B] border-[#AEC0C1]/25 text-[#F1EDE2]'
                    }`}
                  >
                    <ScrollText className="w-3.5 h-3.5 shrink-0" />
                    <span>{worldTradePulse.contractsBadgeText}</span>
                  </span>
                </div>
              </section>

              {/* Regional Supply & Demand Market Trends */}
              <div className="rim-panel rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[#E8AD55]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Regional Caravan Market Multipliers
                    </h3>
                  </div>
                  <span className="text-[11px] text-[#AEC0C1]">Updated daily at dawn</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {MARKET_RESOURCES.map((res) => {
                    const mult =
                      state.marketMultipliers?.[res] ??
                      worldTradePulse.effectiveMultipliers[res] ??
                      1;
                    const pct = Math.round((mult - 1) * 100);
                    const meta = RESOURCE_META[res];
                    const isUp = pct > 2;
                    const isDown = pct < -2;
                    return (
                      <div
                        key={res}
                        className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/20 p-2.5 flex flex-col gap-1"
                      >
                        <div className="flex items-center gap-1.5">
                          <ResourceIcon type={res} className="w-4 h-4 shrink-0" />
                          <span className="text-xs font-bold text-[#F1EDE2]">{meta.label}</span>
                        </div>
                        <div
                          className={`text-xs font-extrabold rf-nums flex items-center gap-1 ${
                            isUp ? 'text-[#71BD88]' : isDown ? 'text-[#F08076]' : 'text-[#AEC0C1]'
                          }`}
                        >
                          {isUp ? (
                            <TrendingUp className="w-3.5 h-3.5" />
                          ) : isDown ? (
                            <TrendingDown className="w-3.5 h-3.5" />
                          ) : null}
                          <span>
                            {pct > 0 ? `+${pct}%` : pct < 0 ? `${pct}%` : 'Steady'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#AEC0C1]">
                          {isUp ? 'High Demand' : isDown ? 'Surplus' : 'Normal Rate'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Factions Diplomatic Standing */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {factions.map((faction) => {
                  const stance = getFactionStance(faction.goodwill);
                  // Convert -100..+100 into 0..100 bar
                  const normalized = Math.max(0, Math.min(100, (faction.goodwill + 100) / 2));
                  return (
                    <div
                      key={faction.id}
                      className="rim-panel rounded-2xl p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 ring-2 ring-[#11191C]"
                            style={{ backgroundColor: faction.color }}
                          />
                          <div className="min-w-0">
                            <h4 className="rim-display text-base font-bold text-[#F1EDE2] truncate">
                              {faction.name}
                            </h4>
                            <div className="text-[11px] text-[#AEC0C1] rf-nums">
                              Military Strength {faction.strength}/10
                              {faction.isEchoColony ? ' · Legacy Settlement' : ''}
                            </div>
                          </div>
                        </div>
                        <span
                          className="text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0 rf-nums"
                          style={{
                            color: stance.color,
                            borderColor: `${stance.color}66`,
                            backgroundColor: `${stance.color}1F`,
                          }}
                        >
                          {stance.label} ({faction.goodwill > 0 ? `+${faction.goodwill}` : faction.goodwill})
                        </span>
                      </div>

                      <p className="text-xs text-[#AEC0C1] leading-snug">{faction.description}</p>

                      {/* Goodwill Bar (-100 .. 0 .. +100) */}
                      <div className="space-y-1">
                        <div className="relative w-full h-2.5 rounded-full bg-[#11191C] border border-[#AEC0C1]/20 overflow-hidden">
                          <div
                            className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-[#AEC0C1]/45 z-10"
                            aria-hidden="true"
                          />
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${normalized}%`,
                              backgroundColor: stance.color,
                            }}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] text-[#AEC0C1] rf-nums">
                          <span>-100 Hostile</span>
                          <span>0</span>
                          <span>+100 Allied</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {factionFeedback && (
                <div
                  role="status"
                  className="rounded-xl bg-[#1C282D] border border-[#71BD88]/60 p-3 flex items-start justify-between gap-2"
                >
                  <div className="flex items-start gap-2">
                    <Sparkles className="w-4 h-4 text-[#71BD88] shrink-0 mt-0.5" />
                    <p className="text-xs font-semibold text-[#F1EDE2]">{factionFeedback}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFactionFeedback(null)}
                    className="min-h-[44px] px-3 rounded-lg rim-btn-steel text-xs font-bold shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Wave 25 Track 1: Frontier Diplomacy Gift Caravans & Call Allied Rangers */}
              <section
                data-testid="faction-diplomacy-actions"
                className="rim-panel rounded-2xl p-3.5 space-y-3 border border-[#65B5CE]/35"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <Send className="w-4 h-4 text-[#65B5CE] shrink-0" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2] break-words">
                      Frontier Diplomacy &amp; Allied Rangers
                    </h3>
                  </div>
                  <span
                    data-testid="faction-diplomacy-raid-pill"
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border shrink-0 rf-nums ${
                      factionDiplomacyVm.squadActive
                        ? 'bg-[#172B22] border-[#71BD88]/55 text-[#9BDFAC]'
                        : factionDiplomacyVm.hasActiveRaid
                          ? 'bg-[#361D1B] border-[#E56358]/55 text-[#F08076]'
                          : 'bg-[#11191C] border-[#AEC0C1]/25 text-[#AEC0C1]'
                    }`}
                  >
                    {factionDiplomacyVm.squadActive
                      ? `Allied Rangers Active (${factionDiplomacyVm.activeRangerCount || 2})`
                      : factionDiplomacyVm.hasActiveRaid
                        ? `Active Raid (${factionDiplomacyVm.activeRaiderCount} ${factionDiplomacyVm.activeRaiderCount === 1 ? 'Raider' : 'Raiders'})`
                        : `${factionDiplomacyVm.allyCount} Allied ${factionDiplomacyVm.allyCount === 1 ? 'Faction' : 'Factions'}`}
                  </span>
                </div>

                <p className="text-xs text-[#AEC0C1] leading-snug break-words">
                  Dispatch colony supplies as diplomatic gift caravans to build neighbor goodwill. Allies (+65 Goodwill) can deploy 2 armed Frontier Rangers during active raids.
                </p>

                {factionDiplomacyVm.factions.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {factionDiplomacyVm.factions.map((fac) => (
                      <article
                        key={fac.factionId}
                        data-testid={`faction-diplomacy-card-${fac.factionId}`}
                        className="rounded-xl bg-[#11191C]/85 border border-white/10 p-3 space-y-3 min-w-0"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: fac.color }}
                            />
                            <strong className="text-sm text-[#F1EDE2] break-words min-w-0">
                              {fac.factionName}
                            </strong>
                          </div>
                          <span
                            className="text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0 rf-nums"
                            style={{
                              color: fac.stanceColor,
                              borderColor: `${fac.stanceColor}66`,
                              backgroundColor: `${fac.stanceColor}1F`,
                            }}
                          >
                            {fac.stanceLabel} ({fac.signedGoodwill})
                          </span>
                        </div>

                        {/* 1-Tap Gift Caravan Controls */}
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#A1DCEB]">
                              Send Gift Caravan
                            </span>
                            <span className="text-[11px] font-semibold text-[#AEC0C1] rf-nums shrink-0">
                              {fac.atMaxGoodwill
                                ? 'Max Goodwill (+100)'
                                : fac.giftOnCooldown
                                  ? `Cooldown ${fac.giftCooldownDaysLeft}d`
                                  : 'Courier Ready'}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            {fac.giftOptions.map((gift) => (
                              <button
                                key={gift.resource}
                                type="button"
                                data-testid={`send-gift-${fac.factionId}-${gift.resource}`}
                                disabled={!gift.canSend}
                                title={
                                  gift.disabledReason ??
                                  `Send Gift: ${gift.label} (+${gift.estimatedGoodwillGain} Goodwill)`
                                }
                                onClick={() =>
                                  handleSendDiplomaticGift(fac.factionId, gift.resource, gift.qty)
                                }
                                className="w-full min-h-[44px] px-2.5 py-2 rounded-xl text-left border transition flex flex-col justify-center gap-0.5 min-w-0 bg-[#1C2B30] border-[#65B5CE]/45 text-[#F1EDE2] hover:bg-[#24373D] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                              >
                                <span className="inline-flex items-center gap-1.5 text-xs font-bold leading-tight break-words min-w-0">
                                  <ResourceIcon type={gift.resource} className="w-3.5 h-3.5 shrink-0" />
                                  <span className="break-words">Send Gift · {gift.label}</span>
                                </span>
                                <span className="text-[10px] font-semibold rf-nums leading-tight break-words opacity-90">
                                  {gift.canSend
                                    ? `+${gift.estimatedGoodwillGain} Goodwill · Have ${gift.available}`
                                    : gift.onCooldown
                                      ? `Cooldown ${gift.cooldownDaysLeft}d`
                                      : fac.atMaxGoodwill
                                        ? 'Max Goodwill'
                                        : `Have ${gift.available}/${gift.qty}`}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Allied Military Aid Callout */}
                        <div className="rounded-xl bg-[#162125] border border-white/10 p-2.5 space-y-2 min-w-0">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#9BDFAC]">
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>Allied Military Aid</span>
                            </span>
                            <span
                              data-testid={`allied-aid-status-${fac.factionId}`}
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0 rf-nums ${
                                fac.alliedAid.canCallAid
                                  ? 'bg-[#172B22] border-[#71BD88]/55 text-[#9BDFAC]'
                                  : fac.alliedAid.squadActive
                                    ? 'bg-[#162730] border-[#65B5CE]/55 text-[#A1DCEB]'
                                    : 'bg-[#11191C] border-[#AEC0C1]/25 text-[#AEC0C1]'
                              }`}
                            >
                              {fac.alliedAid.statusLabel}
                            </span>
                          </div>

                          <button
                            type="button"
                            data-testid={`call-allied-rangers-${fac.factionId}`}
                            disabled={!fac.alliedAid.canCallAid}
                            title={
                              fac.alliedAid.disabledReason ??
                              `Call Allied Rangers (-${fac.alliedAid.goodwillCost} Goodwill)`
                            }
                            onClick={() => handleRequestAlliedAid(fac.factionId)}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 bg-[#71BD88]/20 border-[#71BD88]/70 text-[#B8F2C9] hover:bg-[#71BD88]/30 disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
                          >
                            <ShieldCheck className="w-4 h-4 shrink-0" />
                            <span className="break-words">
                              Call Allied Rangers (-{fac.alliedAid.goodwillCost} Goodwill)
                            </span>
                          </button>

                          <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                            {fac.alliedAid.canCallAid
                              ? 'Dispatches 2 armed Frontier Rangers from the map edge to engage active raiders.'
                              : fac.alliedAid.disabledReason}
                          </p>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#AEC0C1] leading-snug break-words">
                    No diplomatic frontier factions are currently reachable for gift caravans or allied military aid.
                  </p>
                )}
              </section>

              {/* Going Medieval Favors-vs-Demands Reciprocal Diplomacy */}
              <section className="rim-panel rounded-2xl p-3.5 space-y-3" data-testid="world-favors-demands">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <HeartHandshake className="w-4 h-4 text-[#E8AD55]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Faction Favors &amp; Regional Demands
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums">
                    {diplomacyVm.favorsAndDemands.pendingDemands.length} pending demand
                    {diplomacyVm.favorsAndDemands.pendingDemands.length === 1 ? '' : 's'}
                  </span>
                </div>

                {/* Pending Faction Demands */}
                {diplomacyVm.favorsAndDemands.pendingDemands.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-[#FFCA80]">Pending Faction Demands</div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {diplomacyVm.favorsAndDemands.pendingDemands.map((req) => (
                        <article
                          key={req.id}
                          className="rounded-xl bg-[#11191C]/85 border border-[#E8AD55]/35 p-3 space-y-2"
                          data-testid={`faction-demand-${req.factionId}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-xs text-[#F1EDE2]">{req.factionName}</strong>
                            <span className="text-[11px] font-bold text-[#FFCA80] rf-nums">
                              {req.demand.amount} {req.demand.resource.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <p className="text-xs text-[#DAE4E5]">{req.demand.label}</p>
                          <p className="text-[11px] text-[#AEC0C1] rf-nums">
                            Stockpile: <strong className={req.canFulfill ? 'text-[#9BDFAC]' : 'text-[#F08076]'}>{req.haveAmount}</strong> / {req.demand.amount} · {req.refusePenaltyHint}
                          </p>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              disabled={!req.canFulfill}
                              onClick={() =>
                                handleRespondDemand(req.factionId, req.demand, true, req.id)
                              }
                              className="min-h-[44px] px-2.5 py-1.5 rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-50"
                            >
                              Fulfill Demand
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(state.gameOver || state.victory)}
                              onClick={() =>
                                handleRespondDemand(req.factionId, req.demand, false, req.id)
                              }
                              className="min-h-[44px] px-2.5 py-1.5 rounded-xl rim-btn-steel text-xs font-bold text-[#F49766] disabled:opacity-50"
                            >
                              Refuse Demand
                            </button>
                          </div>
                          {req.fulfillBlocker && (
                            <p className="text-[11px] text-[#F49766]">{req.fulfillBlocker}</p>
                          )}
                        </article>
                      ))}
                    </div>
                  </div>
                )}

                {/* Per-Faction Favor Ledger & Request Favor Buttons */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {diplomacyVm.favorsAndDemands.factions.map((fac) => (
                    <article
                      key={fac.factionId}
                      className="rounded-xl bg-[#11191C]/80 border border-white/10 p-3 space-y-2.5"
                      data-testid={`faction-favor-card-${fac.factionId}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: fac.color }}
                          />
                          <strong className="text-sm text-[#F1EDE2] truncate">{fac.factionName}</strong>
                        </div>
                        <span
                          className={`text-xs font-extrabold px-2 py-0.5 rounded rf-nums ${
                            fac.favorBalance > 0
                              ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                              : fac.favorBalance < 0
                                ? 'bg-[#E56358]/20 text-[#F08076]'
                                : 'bg-[#1D2A2F] text-[#AEC0C1]'
                          }`}
                        >
                          Favor {fac.favorBalance > 0 ? `+${fac.favorBalance}` : fac.favorBalance}
                        </span>
                      </div>

                      <div className="text-[11px] text-[#AEC0C1] rf-nums">
                        Demands met {fac.demandsFulfilledCount} · Refused {fac.demandsRefusedCount} · Favors redeemed {fac.favorsRedeemedCount}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {fac.favorActions.map((act) => (
                          <div key={act.kind} className="space-y-0.5">
                            <button
                              type="button"
                              disabled={!act.canRequest}
                              onClick={() => handleRequestFavor(fac.factionId, act.kind)}
                              className="w-full min-h-[44px] px-2.5 py-1.5 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-between gap-1.5 disabled:opacity-50"
                            >
                              <span className="truncate">{act.label}</span>
                              <span className="text-[11px] text-[#FFCA80] rf-nums shrink-0">
                                {act.costFavors}f
                              </span>
                            </button>
                            <p className="text-[10px] text-[#AEC0C1] leading-snug">
                              {act.blockerReason ?? act.effectHint}
                            </p>
                          </div>
                        ))}
                      </div>

                      {fac.recentHistory.length > 0 && (
                        <div className="rounded-lg bg-[#162125] px-2.5 py-1.5 space-y-0.5">
                          <div className="text-[10px] uppercase tracking-wider font-bold text-[#65B5CE]">
                            Recent Favor Ledger
                          </div>
                          {fac.recentHistory.map((h, i) => (
                            <p key={i} className="text-[11px] text-[#DAE4E5] rf-nums">
                              Day {h.worldDay} ({h.delta >= 0 ? `+${h.delta}` : h.delta}): {h.summary}
                            </p>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </section>

              {/* Bannerlord Faction Commissions */}
              <section className="rim-panel rounded-2xl p-3.5 space-y-3" data-testid="world-faction-commissions">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ScrollText className="w-4 h-4 text-[#71BD88]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Faction Supply &amp; Craft Commissions
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums">
                    {diplomacyVm.commissions.active.length} open · {diplomacyVm.commissions.completedCount} delivered
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[#AEC0C1]">
                    Deliver genuine colony goods to friendly factions for fair silver, goodwill, and regional standing.
                  </p>
                  <button
                    type="button"
                    disabled={!diplomacyVm.commissions.canRequestNewCommission}
                    onClick={() => handleGenerateCommission()}
                    className="min-h-[44px] px-3 py-1.5 rounded-xl rim-btn-steel text-xs font-bold shrink-0 disabled:opacity-50"
                  >
                    Solicit Regional Commission
                  </button>
                </div>
                {diplomacyVm.commissions.requestCommissionBlocker && (
                  <p className="text-[11px] text-[#AEC0C1]">
                    {diplomacyVm.commissions.requestCommissionBlocker}
                  </p>
                )}

                {diplomacyVm.commissions.active.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {diplomacyVm.commissions.active.map((comm) => (
                      <article
                        key={comm.id}
                        className="rounded-xl bg-[#11191C]/85 border border-white/12 p-3 flex flex-col justify-between gap-2"
                        data-testid={`faction-commission-${comm.id}`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <strong className="text-xs text-[#F1EDE2]">{comm.title}</strong>
                            <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums shrink-0">
                              {comm.daysLeft}d left
                            </span>
                          </div>
                          <div className="text-[11px] text-[#AEC0C1]">{comm.factionName}</div>
                          <div className="text-xs text-[#DAE4E5] rf-nums">
                            Deliver:{' '}
                            <strong className={comm.canFulfill ? 'text-[#9BDFAC]' : 'text-[#F08076]'}>
                              {comm.haveAmount}/{comm.amountRequired} {comm.deliverableLabel}
                            </strong>
                          </div>
                          <div className="text-[11px] text-[#FFCA80] rf-nums">
                            Reward: {comm.rewardSilver} Silver · +{comm.goodwillReward} Goodwill
                          </div>
                        </div>

                        <div className="space-y-1">
                          <button
                            type="button"
                            disabled={!comm.canFulfill}
                            onClick={() => handleFulfillCommission(comm.id)}
                            className="w-full min-h-[44px] px-3 py-1.5 rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-50"
                          >
                            Deliver Commission ({comm.amountRequired} {comm.deliverableLabel})
                          </button>
                          {comm.fulfillBlocker && (
                            <p className="text-[11px] text-[#F49766]">{comm.fulfillBlocker}</p>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#AEC0C1]">
                    No active commissions on the board yet. Solicit a regional commission to accept a supply contract.
                  </p>
                )}
              </section>

              {/* Wave 20 Track 3: Frontier Frontline Wire Panel */}
              <section
                data-testid="frontier-frontline-panel"
                className="rim-panel min-w-0 rounded-2xl p-3 sm:p-3.5 space-y-2.5 border border-[#65B5CE]/30"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Radio className="w-4 h-4 text-[#65B5CE] shrink-0" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2] break-words">
                      Frontier Frontline Wire
                    </h3>
                  </div>
                  <span
                    data-testid="frontier-frontline-count"
                    className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-[#162125] border border-[#65B5CE]/35 text-[#A1DCEB] rf-nums shrink-0"
                  >
                    {frontlineWireVm.countBadgeText}
                  </span>
                </div>

                <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                  External regional dispatches tracking faction trade treaties, supply shortages, and border clashes across Drift-7.
                </p>

                {frontlineWireVm.isEmpty ? (
                  <div
                    data-testid="frontier-frontline-empty"
                    className="rounded-xl bg-[#162125]/85 border border-[#AEC0C1]/18 p-3 space-y-1 min-w-0"
                  >
                    <div className="text-xs font-bold text-[#F1EDE2] break-words">
                      {frontlineWireVm.emptyStateHeadline}
                    </div>
                    <p className="text-xs text-[#AEC0C1] leading-snug break-words">
                      {frontlineWireVm.emptyStateBody}
                    </p>
                  </div>
                ) : (
                  <div data-testid="frontier-frontline-list" className="space-y-2">
                    {frontlineWireVm.events.map((ev) => (
                      <article
                        key={ev.id}
                        data-testid={`frontline-event-${ev.id}`}
                        className="min-w-0 rounded-xl bg-[#162125] border border-[#AEC0C1]/20 p-2.5 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span
                              className={`text-[10px] font-extrabold uppercase tracking-[0.06em] px-2 py-0.5 rounded-md border shrink-0 whitespace-nowrap ${
                                FRONTLINE_KIND_META[ev.kind].badgeClass
                              }`}
                            >
                              {ev.kindLabel}
                            </span>
                            <span className="text-[11px] font-bold text-[#A1DCEB] break-words">
                              {ev.corridorName}
                            </span>
                          </div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#11191C] border border-[#AEC0C1]/20 text-[#AEC0C1] rf-nums shrink-0 whitespace-nowrap">
                            {ev.dayLabel}
                          </span>
                        </div>

                        <p className="text-xs font-semibold text-[#F1EDE2] leading-snug break-words">
                          {ev.headline}
                        </p>

                        <p className="text-[11px] text-[#AEC0C1] leading-snug break-words">
                          {ev.impactSummary}
                        </p>

                        {ev.involvedFactions.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {ev.involvedFactions.map((facName) => (
                              <span
                                key={facName}
                                className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#11191C]/90 border border-white/10 text-[#DAE4E5] break-words"
                              >
                                {facName}
                              </span>
                            ))}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>

              {/* Regional Drift-7 World News Ticker */}
              <div className="rim-panel rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <ScrollText className="w-4 h-4 text-[#65B5CE]" />
                  <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                    Drift-7 Regional Dispatches
                  </h3>
                </div>
                {state.worldNews && state.worldNews.length > 0 ? (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {state.worldNews.map((headline, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl bg-[#26363B]/75 border border-[#AEC0C1]/18 px-3 py-2 text-xs text-[#F1EDE2]"
                      >
                        {headline}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#AEC0C1]">
                    Orbital radio relays are quiet. Regional trade and faction dispatches arrive
                    each dawn.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: POLITICS & EDICTS                                       */}
          {/* ============================================================== */}
          {tab === 'politics' && (
            <div className="space-y-3">
              {/* Mayor & Active Personal Arcs Row */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Colony Mayor Card */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Crown className="w-4 h-4 text-[#E8AD55]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Colony Leadership
                    </h3>
                  </div>

                  {mayorPawn ? (
                    <div className="flex items-center gap-3 rounded-xl bg-[#26363B] border border-[#E8AD55]/45 p-3">
                      <CharacterPortraitSVG pawn={mayorPawn} size={48} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-[#F1EDE2]">{mayorPawn.name}</span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#E8AD55]/20 text-[#E8AD55]">
                            Elected Mayor
                          </span>
                        </div>
                        <div className="text-xs text-[#AEC0C1]">
                          {mayorPawn.backstory ?? 'Frontier Pioneer'} · {mayorPawn.trait}
                        </div>
                        <div className="text-[11px] text-[#71BD88] mt-0.5">
                          Inspires colony cohesion and oversees Frontier Edicts.
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-[#26363B] p-3 text-sm text-[#BEC9CD]">
                      <strong className="text-[#FFF9F0]">
                        {last?.ended === 'death' ? `Vacant since ${last.name}’s death`
                          : last ? 'The mayor’s seat is vacant' : 'No mayor elected yet'}
                      </strong>
                      <p className="mt-1">With four residents at camp, the colony can elect a mayor at midnight.</p>
                    </div>
                  )}
                  {mayorPawn && last?.mandate && last.pawnId === mayorPawn.id && (
                    <div className="text-sm text-[#BEC9CD] leading-relaxed">
                      <p>{last.mandate.backers.length} votes · {last.mandate.reason}
                        {last.mandate.runnerUp && ' · Runner-up ' + last.mandate.runnerUp}</p>
                      <p className="text-[#FFCB75]">“I’ll {last.mandate.pledge} by Day {last.mandate.due}.”</p>
                      {last.mandate.outcome && <p>Pledge {last.mandate.outcome} ·
                        {' '}present supporters {last.mandate.outcome === 'kept' ? '+4' : '−3'} trust</p>}
                    </div>
                  )}
                  {steward && (
                    <p className="text-sm text-[#BEC9CD]">
                      {mayorPawn?.awayOnExpeditionId && <>{mayorPawn.name} is away. </>}
                      <strong className="text-[#FFCB75]">{steward.name}</strong> handles daily decisions as steward.
                    </p>
                  )}
                  {history.length > 0 && (
                    <details className="text-sm text-[#BEC9CD]">
                      <summary className="flex items-center min-h-[44px] cursor-pointer text-[#FFCB75]">
                        Mayor history
                      </summary>
                      {history.slice().reverse().map((term,index) => (
                        <div key={index} className="py-2 border-t border-[#334047]">
                          <strong>{term.name}</strong>
                          {term.electedDay != null && <> · Elected Day {term.electedDay}</>}
                          {term.ended === 'death' ? <> · Died{term.diedDay != null && <> Day {term.diedDay}</>}</>
                            : term.ended === 'left' ? ' · Left office' : ' · In office'}
                        </div>
                      ))}
                    </details>
                  )}
                  <TeachingRequest s={state} save={onMutate}/>
                </div>

                {/* Pending Colonist Suggestion */}
                <div className="rim-panel rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Lightbulb className="w-4 h-4 text-[#65B5CE]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Colonist Council Proposal
                    </h3>
                  </div>

                  {state.pendingSuggestion ? (
                    <div className="space-y-2.5">
                      <div className="flex items-start gap-2.5 rounded-xl bg-[#26363B] border border-[#65B5CE]/45 p-2.5">
                        {suggestionPawn && <CharacterPortraitSVG pawn={suggestionPawn} size={40} />}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#65B5CE]">
                            {state.pendingSuggestion.pawnName} speaks up:
                          </div>
                          <p className="text-xs text-[#F1EDE2] italic mt-0.5">
                            {state.pendingSuggestion.text}
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (state.pendingSuggestion?.actionKind === 'build_desk') {
                              const result = requestPlan(state, 'desk');
                              onMutate();
                              if (focusProject(state)?.goal === 'desk') onPlans();
                              else setProposalFeedback(result);
                              return;
                            }
                            const opensPlan=appliance(state.pendingSuggestion?.actionKind);
                            resolveColonistSuggestion(state, true);
                            onMutate();
                            if (opensPlan) onPlans();
                          }}
                          className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold"
                        >
                          {state.pendingSuggestion.actionKind === 'build_desk'
                            ? 'Review Desk Plan'
                            : appliance(state.pendingSuggestion.actionKind) ? 'Support idea' : 'Approve Proposal (+6 Mood)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            resolveColonistSuggestion(state, false);
                            onMutate();
                          }}
                          className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold text-[#AEC0C1]"
                        >
                          Not Right Now
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-[#26363B] border border-[#AEC0C1]/20 p-3 text-xs text-[#AEC0C1]">
                      {state.civicIdea?.stage==='supported' ? 'Idea supported. Check power and staffing in Plans.' : project ? projectLine(project) :
                        'No proposals right now. Check colony plans to request a project or change who makes decisions.'}
                    </div>
                  )}
                  {proposalFeedback && <p role="status" className="text-xs text-[#E8AD55]">{proposalFeedback}</p>}
                  {state.pendingSuggestion?.actionKind !== 'build_desk' && (
                    <button type="button" onClick={onPlans}
                      className="min-h-[44px] w-full px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold">
                      View Colony Plans
                    </button>
                  )}
                </div>
              </div>

              {/* Owed Life Personal Arc Section */}
              {(state.owedLifeArc || owedFeedback) && (
                <div className="rim-panel rounded-2xl p-3.5 border-[#E8AD55]/55 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <HeartHandshake className="w-4 h-4 text-[#E8AD55]" />
                      <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                        Owed Life Bond Story Arc
                      </h3>
                    </div>
                    {state.owedLifeArc && (
                      <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-[#E8AD55]/20 text-[#E8AD55]">
                        {state.owedLifeArc.stage.replace('_', ' ')}
                      </span>
                    )}
                  </div>

                  {owedFeedback && (
                    <div className="rounded-xl bg-[#162823] border border-[#71BD88]/55 p-2.5 text-xs text-[#71BD88] font-semibold">
                      {owedFeedback}
                    </div>
                  )}

                  {state.owedLifeArc && (
                    <div className="space-y-2.5">
                      <p className="text-xs text-[#AEC0C1] leading-relaxed">
                        <strong className="text-[#F1EDE2]">{state.owedLifeArc.savedName}</strong> owes
                        their life to{' '}
                        <strong className="text-[#F1EDE2]">{state.owedLifeArc.rescuerName}</strong>{' '}
                        (bonded Day {state.owedLifeArc.triggeredDay}).{' '}
                        {state.owedLifeArc.stage === 'quest_offered'
                          ? `${state.owedLifeArc.savedName} intercepted a distress relay from their missing kin pinned down by raiders in a nearby canyon and asks the colony to mount a rescue expedition.`
                          : state.owedLifeArc.stage === 'promised'
                            ? 'You promised to rescue their kin! Open the Sector Map tab and launch an expedition to the SOS Rescue Node.'
                            : state.owedLifeArc.outcome ?? 'The bond continues to shape colony morale.'}
                      </p>

                      {kinReport}
                      {state.owedLifeArc.stage === 'quest_offered' && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => handleOwedLifeDecision('promise')}
                            className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-brass text-xs font-bold"
                          >
                            Promise Rescue (Open SOS Site)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOwedLifeDecision('delay')}
                            className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-steel text-xs font-bold text-[#F1A543]"
                          >
                            Delay for Now
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOwedLifeDecision('decline')}
                            className="min-h-[44px] px-3 py-2 rounded-xl rim-btn-danger text-xs font-bold"
                          >
                            Decline Request
                          </button>
                        </div>
                      )}

                      {state.owedLifeArc.stage === 'promised' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedNodeId('owed_life_kin');
                            setTab('map');
                          }}
                          className="min-h-[44px] px-4 py-2 rounded-xl rim-btn-brass text-xs font-bold inline-flex items-center gap-2"
                        >
                          <Compass className="w-4 h-4" />
                          View Rescue Site on Sector Map
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 5 Colony Edicts */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                    Frontier Colony Edicts
                  </h3>
                  <span className="text-[11px] text-[#AEC0C1]">
                    1 active edict at a time · Instant policy switch
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {COLONY_EDICTS.map((edict) => {
                    const active = (state.activeEdict ?? 'balanced') === edict.id;
                    return (
                      <div
                        key={edict.id}
                        className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition ${
                          active
                            ? 'bg-[#29271E] border-[#E8AD55] shadow-md'
                            : 'rim-panel border-[#AEC0C1]/22'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="rim-display text-base font-bold text-[#F1EDE2]">
                              {edict.name}
                            </span>
                            {active && (
                              <span className="text-[11px] font-extrabold px-2 py-0.5 rounded bg-[#E8AD55] text-[#11191C]">
                                Active
                              </span>
                            )}
                          </div>
                          <div className="rounded-lg bg-[#11191C]/65 px-2.5 py-1.5 border border-[#71BD88]/30">
                            <div className="text-[11px] uppercase font-bold text-[#71BD88]">
                              Effect
                            </div>
                            <p className="text-xs text-[#F1EDE2]">{edict.effect}</p>
                          </div>
                          <div className="rounded-lg bg-[#11191C]/65 px-2.5 py-1.5 border border-[#F1A543]/30">
                            <div className="text-[11px] uppercase font-bold text-[#F1A543]">
                              Tradeoff
                            </div>
                            <p className="text-xs text-[#AEC0C1]">{edict.tradeoff}</p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={active}
                          onClick={() => {
                            enactColonyEdict(state, edict.id);
                            onMutate();
                          }}
                          className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition ${
                            active
                              ? 'bg-[#26363B] text-[#71BD88] border border-[#71BD88]/40 cursor-default'
                              : 'rim-btn-steel hover:border-[#E8AD55]'
                          }`}
                        >
                          {active ? 'Currently Enacted' : `Enact ${edict.name}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 4: ECHO & TIME-LAPSE                                       */}
          {/* ============================================================== */}
          {tab === 'legacy' && (
            <div className="space-y-3">
              {/* Wave 15 Track 3: Echo Dynasty & Sister Cities */}
              <section
                className="rim-panel rounded-2xl p-3.5 space-y-3"
                data-testid="echo-dynasty-panel"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Crown className="w-4 h-4 text-[#E8AD55] shrink-0" aria-hidden="true" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2] truncate">
                      Echo Dynasty &amp; Sister Cities
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums">
                    {echoDynastyVm.totalCities === 0
                      ? '0 sister cities'
                      : `${echoDynastyVm.livingCities} living · ${echoDynastyVm.alliedCities} allied · ${echoDynastyVm.federatedCities} federated`}
                  </span>
                </div>

                {echoDynastyFeedback && (
                  <div
                    role="status"
                    className={`rounded-xl p-2.5 text-xs flex items-start justify-between gap-2 border ${
                      echoDynastyFeedback.ok
                        ? 'bg-[#193026] border-[#71BD88]/60 text-[#D6EFE0]'
                        : 'bg-[#2C2022] border-[#E56358]/55 text-[#F5C6C1]'
                    }`}
                  >
                    <span className="leading-snug">{echoDynastyFeedback.text}</span>
                    <button
                      type="button"
                      onClick={() => setEchoDynastyFeedback(null)}
                      aria-label="Dismiss Echo Dynasty status"
                      className="min-h-[44px] min-w-[44px] -my-2 -mr-1.5 flex items-center justify-center rounded-lg text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {echoDynastyVm.cities.length === 0 ? (
                  <div
                    data-testid="echo-dynasty-empty"
                    className="rounded-xl bg-[#11191C]/85 border border-[#AEC0C1]/20 p-3 space-y-1.5"
                  >
                    <div className="text-xs font-bold text-[#FFCA80]">
                      {echoDynastyVm.emptyStateHeadline}
                    </div>
                    <p className="text-xs text-[#AEC0C1] leading-relaxed">
                      {echoDynastyVm.emptyStateBody}
                    </p>
                    <div className="text-[11px] text-[#A1DCEB] rf-nums pt-0.5">
                      Colony Treasury: <strong>{Math.max(0, Math.floor(state.resources.silver ?? 0))} Silver</strong>
                    </div>
                  </div>
                ) : (
                  <div
                    data-testid="echo-dynasty-grid"
                    className="grid grid-cols-1 md:grid-cols-2 gap-2.5"
                  >
                    {echoDynastyVm.cities.map((city) => {
                      const disabledNotes: string[] = [];
                      if (city.isUninhabited) {
                        disabledNotes.push(
                          'Uninhabited outpost (0 pop) — awaits frontier migrants before treaties or aid.'
                        );
                      } else {
                        if (!city.actions.tradePact.enabled && !city.actions.tradePact.active && city.actions.tradePact.disabledReason) {
                          disabledNotes.push(`Trade Pact: ${city.actions.tradePact.disabledReason}`);
                        }
                        if (!city.actions.federation.enabled && !city.actions.federation.active && city.actions.federation.disabledReason) {
                          disabledNotes.push(`Federation: ${city.actions.federation.disabledReason}`);
                        }
                        if (!city.actions.emergencyAid.enabled && city.actions.emergencyAid.disabledReason) {
                          disabledNotes.push(`Aid: ${city.actions.emergencyAid.disabledReason}`);
                        }
                      }

                      return (
                        <article
                          key={city.cityId}
                          data-testid={`echo-city-${city.cityId}`}
                          className="rounded-xl bg-[#162125] border border-[#AEC0C1]/25 p-3 space-y-2.5 min-w-0"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h4 className="text-sm font-bold text-[#F1EDE2] leading-snug break-words line-clamp-2">
                                  {city.cityName}
                                </h4>
                                {city.treaties.includes('federation_charter') && (
                                  <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-[#71BD88]/20 border border-[#71BD88]/50 text-[#9BDFAC]">
                                    Federation
                                  </span>
                                )}
                                {!city.treaties.includes('federation_charter') &&
                                  city.treaties.includes('mutual_trade_pact') && (
                                    <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-[#65B5CE]/20 border border-[#65B5CE]/50 text-[#A1DCEB]">
                                      Trade Pact
                                    </span>
                                  )}
                              </div>
                              <div className="text-[11px] text-[#AEC0C1] rf-nums">
                                <strong className={city.isUninhabited ? 'text-[#F08076]' : 'text-[#F1EDE2]'}>
                                  {city.populationLabel}
                                </strong>
                                {city.leaderName
                                  ? ` · ${city.leaderName} · ${city.policyLabel}`
                                  : ' · No Living Council'}
                              </div>
                            </div>
                            <span
                              data-testid={`echo-stance-${city.cityId}`}
                              className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded border shrink-0 ${echoStanceBadgeClass(city.stance)}`}
                            >
                              {city.stanceLabel}
                            </span>
                          </div>

                          {/* Real Reserves */}
                          <div className="grid grid-cols-3 gap-1.5 text-[11px] rf-nums">
                            <div className="rounded-lg bg-[#11191C]/85 border border-white/10 px-2 py-1 text-[#F1EDE2]">
                              <span className="text-[#AEC0C1]">Meals </span>
                              <strong>{city.reserves.meals}</strong>
                            </div>
                            <div className="rounded-lg bg-[#11191C]/85 border border-white/10 px-2 py-1 text-[#F1EDE2]">
                              <span className="text-[#AEC0C1]">Steel </span>
                              <strong>{city.reserves.steel}</strong>
                            </div>
                            <div className="rounded-lg bg-[#11191C]/85 border border-white/10 px-2 py-1 text-[#F1EDE2]">
                              <span className="text-[#AEC0C1]">Silver </span>
                              <strong>{city.reserves.silver}</strong>
                            </div>
                          </div>

                          {/* Latest Autonomous Chronicle Line */}
                          {city.latestChronicle && (
                            <p className="text-[11px] text-[#C7D6D7] leading-snug bg-[#11191C]/75 rounded-lg px-2.5 py-1.5 border border-white/5">
                              {city.latestChronicle}
                            </p>
                          )}

                          {/* 1-Tap Treaty & Aid Controls (>= 44px touch targets) */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              disabled={!city.actions.tradePact.enabled}
                              title={city.actions.tradePact.disabledReason ?? 'Sign Mutual Trade Pact'}
                              onClick={() =>
                                handleEchoDynastyProposal(city.cityId, 'mutual_trade_pact')
                              }
                              className={`min-h-[44px] w-full px-2.5 py-1.5 rounded-xl text-xs font-bold transition ${
                                city.actions.tradePact.active
                                  ? 'bg-[#193026] border border-[#71BD88]/55 text-[#9BDFAC]'
                                  : !city.actions.tradePact.enabled
                                    ? 'border bg-slate-800/80 text-slate-300 border-slate-600/70 disabled:text-slate-400 disabled:border-slate-700/80 cursor-not-allowed'
                                    : 'rim-btn-steel'
                              }`}
                            >
                              {city.actions.tradePact.label}
                            </button>
                            <button
                              type="button"
                              disabled={!city.actions.federation.enabled}
                              title={city.actions.federation.disabledReason ?? 'Ratify Frontier Federation'}
                              onClick={() =>
                                handleEchoDynastyProposal(city.cityId, 'federation_charter')
                              }
                              className={`min-h-[44px] w-full px-2.5 py-1.5 rounded-xl text-xs font-bold transition ${
                                city.actions.federation.active
                                  ? 'bg-[#193026] border border-[#71BD88]/55 text-[#9BDFAC]'
                                  : !city.actions.federation.enabled
                                    ? 'border bg-slate-800/80 text-slate-300 border-slate-600/70 disabled:text-slate-400 disabled:border-slate-700/80 cursor-not-allowed'
                                    : 'rim-btn-brass'
                              }`}
                            >
                              {city.actions.federation.label}
                            </button>
                            <button
                              type="button"
                              disabled={!city.actions.emergencyAid.enabled}
                              title={city.actions.emergencyAid.disabledReason ?? 'Request Emergency Aid from Surplus'}
                              onClick={() =>
                                handleEchoDynastyProposal(city.cityId, 'request_emergency_aid')
                              }
                              className={`min-h-[44px] w-full px-2.5 py-1.5 rounded-xl text-xs font-bold transition ${
                                !city.actions.emergencyAid.enabled
                                  ? 'border bg-slate-800/80 text-slate-300 border-slate-600/70 disabled:text-slate-400 disabled:border-slate-700/80 cursor-not-allowed'
                                  : 'rim-btn-steel'
                              }`}
                            >
                              {city.actions.emergencyAid.label}
                            </button>
                          </div>

                          {/* Truthful Disabled Reasons */}
                          {disabledNotes.length > 0 && (
                            <ul className="space-y-0.5 text-[11px] text-[#AEC0C1] leading-snug pt-0.5">
                              {disabledNotes.map((note, idx) => (
                                <li key={idx}>• {note}</li>
                              ))}
                            </ul>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* 6-Second Colony Growth Time-Lapse Replay */}
              <div className="rim-panel rounded-2xl p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Film className="w-4 h-4 text-[#A799D6]" />
                      <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                        Colony Growth Time-Lapse
                      </h3>
                    </div>
                    <span className="text-xs font-bold text-[#E8AD55] rf-nums">
                      Day {timelapseFrames[safeFrameIdx]?.day ?? state.day} ({safeFrameIdx + 1}/
                      {timelapseFrames.length})
                    </span>
                  </div>

                  <div className="rounded-xl overflow-hidden border border-[#AEC0C1]/25 bg-[#11191C]">
                    <canvas
                      ref={timelapseCanvasRef}
                      width={378}
                      height={252}
                      className="w-full h-auto block"
                    />
                  </div>

                  {/* Playback Controls */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (timelapseFrames.length <= 1) return;
                        if (safeFrameIdx >= timelapseFrames.length - 1) setFrameIdx(0);
                        setPlayingTimelapse((p) => !p);
                      }}
                      disabled={timelapseFrames.length <= 1}
                      className="min-h-[44px] px-3.5 rounded-xl rim-btn-brass text-xs font-bold flex items-center gap-1.5 shrink-0 disabled:opacity-40"
                    >
                      {playingTimelapse ? (
                        <>
                          <Pause className="w-4 h-4" /> Pause
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" /> Play 6s Replay
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlayingTimelapse(false);
                        setFrameIdx(0);
                      }}
                      className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center shrink-0"
                      aria-label="Reset replay to Day 1"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, timelapseFrames.length - 1)}
                      value={safeFrameIdx}
                      onChange={(e) => {
                        setPlayingTimelapse(false);
                        setFrameIdx(Number(e.target.value));
                      }}
                      aria-label="Time-lapse day scrubber"
                      className="flex-1 accent-[#E8AD55]"
                    />
                  </div>

                  {/* Compact Legend */}
                  <div className="flex flex-wrap gap-2 text-[11px] text-[#AEC0C1]">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#B4763E]" /> Walls
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#58A86C]" /> Crops
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#65B5CE]" /> Power/Turrets
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#E8AD55]" /> Reactor
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#285A75]" /> Water
                    </span>
                  </div>

                  {(state.timelapseFrames?.length ?? 0) === 0 && (
                    <p className="text-[11px] text-[#AEC0C1]">
                      Showing live camp blueprint. Full time-lapse frames record automatically each
                      dawn starting Day 2.
                    </p>
                  )}
                </div>

                {/* Existing Echo Colonies Live Ledger */}
                <div className="pt-2.5 border-t border-[#AEC0C1]/18 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#F1EDE2]">
                      Echo Network Settlements ({state.echoColonies?.length ?? 0})
                    </div>
                    <span className="text-[10px] text-[#AEC0C1]">Simulated daily on Drift-7</span>
                  </div>
                  {state.echoColonies && state.echoColonies.length > 0 ? (
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                      {state.echoColonies.map((ec) => {
                        const statusMeta = getEchoStatusMeta(ec);
                        const sp = ensureEchoStockpile(ec);
                        const isAbandoned = ec.status === 'abandoned' || ec.population <= 0;
                        const edicts = ec.edicts ?? [];
                        const recentChronicle = [...(ec.chronicle ?? [])].slice(-3).reverse();
                        return (
                          <div
                            key={ec.id}
                            className="rounded-xl bg-[#202D32] border border-[#AEC0C1]/25 p-2.5 space-y-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <div className="font-bold text-[#F1EDE2] leading-snug break-words line-clamp-2">{ec.name}</div>
                                  {(ec.campLabel || ec.campBannerColor) && (
                                    <span
                                      data-testid="echo-ledger-pennant"
                                      className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#11191C] border border-[#AEC0C1]/35 text-[#F1EDE2]"
                                    >
                                      <span
                                        className="w-2.5 h-2.5 rounded-sm shrink-0 border border-black/35"
                                        style={{
                                          backgroundColor: ec.campBannerColor || '#E8AD55',
                                        }}
                                        aria-hidden="true"
                                      />
                                      <span className="truncate max-w-[130px]">
                                        {ec.campLabel || ec.name}
                                      </span>
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[#AEC0C1] capitalize rf-nums">
                                  {ec.biome} · Day {ec.dayFounded}–{ec.dayArchived} · {ec.population} pop
                                  {!isAbandoned ? ` · GW ${ec.goodwill >= 0 ? `+${ec.goodwill}` : ec.goodwill}` : ''}
                                </div>
                              </div>
                              <span
                                className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded border shrink-0"
                                style={{
                                  color: statusMeta.color,
                                  borderColor: `${statusMeta.color}66`,
                                  backgroundColor: `${statusMeta.color}1F`,
                                }}
                              >
                                {statusMeta.label}
                              </span>
                            </div>

                            {/* Leader & Policies */}
                            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                              <span className="text-[#AEC0C1]">
                                Leader:{' '}
                                <strong className="text-[#F1EDE2]">
                                  {isAbandoned
                                    ? 'Uninhabited Ghost Outpost'
                                    : ec.leaderName ?? 'Settler Council'}
                                </strong>
                                {!isAbandoned && ec.leaderTrait ? (
                                  <span className="text-[#E8AD55]"> ({ec.leaderTrait})</span>
                                ) : null}
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {edicts.length > 0 ? (
                                  edicts.map((ed) => (
                                    <span
                                      key={ed}
                                      className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#11191C] border border-[#E8AD55]/35 text-[#E8AD55]"
                                    >
                                      {formatEdictLabel(ed)}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#11191C] text-[#AEC0C1]">
                                    Balanced Charter
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Real Stockpile */}
                            <div className="grid grid-cols-3 gap-1 text-[10px] rf-nums">
                              <div className="rounded bg-[#11191C]/80 px-1.5 py-1 text-[#F1EDE2]">
                                Wood <strong>{sp.wood}</strong>
                              </div>
                              <div className="rounded bg-[#11191C]/80 px-1.5 py-1 text-[#F1EDE2]">
                                Steel <strong>{sp.steel}</strong>
                              </div>
                              <div className="rounded bg-[#11191C]/80 px-1.5 py-1 text-[#F1EDE2]">
                                Meals <strong>{sp.meal}</strong>
                              </div>
                              <div className="rounded bg-[#11191C]/80 px-1.5 py-1 text-[#F1EDE2]">
                                Silver <strong>{sp.silver}</strong>
                              </div>
                              <div className="rounded bg-[#11191C]/80 px-1.5 py-1 text-[#F1EDE2]">
                                Meds <strong>{sp.medicine}</strong>
                              </div>
                              <div className="rounded bg-[#11191C]/80 px-1.5 py-1 text-[#F1EDE2]">
                                Stone <strong>{sp.stone}</strong>
                              </div>
                            </div>
                            {ec.salvaged && (
                              <div className="text-[10px] font-bold text-[#F08076]">
                                Storeroom salvaged clean — no supplies remain.
                              </div>
                            )}

                            {/* Latest Chronicle */}
                            {recentChronicle.length > 0 && (
                              <div className="space-y-1 pt-1 border-t border-[#AEC0C1]/15">
                                <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#65B5CE]">
                                  Latest Chronicle
                                </div>
                                {recentChronicle.map((line, i) => (
                                  <div
                                    key={i}
                                    className="text-[11px] text-[#AEC0C1] leading-snug bg-[#11191C]/65 rounded px-2 py-1"
                                  >
                                    {line}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#AEC0C1]">
                      No Echo settlements archived yet. Migrating turns your remaining colonists and
                      real storeroom into an autonomous settlement (or silent outpost if everyone
                      departs) on Drift-7!
                    </p>
                  )}
                </div>
              </div>

              {/* Echo Network Migration Wizard */}
              <div className="rim-panel rounded-2xl p-3.5 flex flex-col justify-between gap-3">
                <div className="space-y-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#71BD88]">
                      New Game+ · Persistent World
                    </div>
                    <h3 className="rim-display text-lg font-bold text-[#F1EDE2]">
                      Echo Network Migration
                    </h3>
                    <p className="text-xs text-[#AEC0C1] mt-0.5 leading-relaxed">
                      Archive <strong className="text-[#F1EDE2]">{state.colonyName}</strong> on the
                      Drift-7 Sector Map with its real remaining residents and storeroom, and
                      dispatch up to <strong className="text-[#E8AD55]">3 veterans</strong> to found
                      a new frontier outpost!
                    </p>
                  </div>

                  {/* New Colony Name */}
                  <div className="space-y-1">
                    <label
                      htmlFor="echo-colony-name"
                      className="text-xs font-bold text-[#F1EDE2] block"
                    >
                      New Outpost Name
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="echo-colony-name"
                        type="text"
                        maxLength={20}
                        value={echoColonyName}
                        onChange={(e) => setEchoColonyName(e.target.value)}
                        className="flex-1 min-h-[44px] rounded-xl bg-[#11191C] border border-[#AEC0C1]/30 px-3 text-sm font-bold text-[#F1EDE2] focus:border-[#E8AD55] outline-none"
                        placeholder="New Outpost Name"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const pool = ECHO_NAME_PRESETS.filter((n) => n !== echoColonyName);
                          setEchoColonyName(pool[Math.floor(Math.random() * pool.length)]);
                        }}
                        className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center text-[#E8AD55]"
                        aria-label="Randomize new outpost name"
                      >
                        <Dices className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Target Biome */}
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-[#F1EDE2]">Target Biome</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {BIOME_CHOICES.map((b) => {
                        const active = echoTargetBiome === b.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setEchoTargetBiome(b.id)}
                            className={`min-h-[44px] rounded-xl px-2 py-2 border text-center transition ${
                              active
                                ? 'bg-[#2E2A1E] border-[#E8AD55] text-[#F1EDE2]'
                                : 'bg-[#26363B] border-[#AEC0C1]/20 text-[#AEC0C1] hover:text-[#F1EDE2]'
                            }`}
                          >
                            <div className="text-xs font-bold">{b.name}</div>
                            <div className="text-[11px] opacity-80 truncate">{b.note.split(',')[0]}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Select up to 3 Veterans */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#F1EDE2] flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#E8AD55]" />
                        Carry Up to 3 Veterans ({validEchoVeteranIds.length}/3)
                      </span>
                      <span className="text-[11px] text-[#AEC0C1]">Keep skills &amp; gear</span>
                    </div>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                      {livingColonists.map((pawn) => {
                        const picked = validEchoVeteranIds.includes(pawn.id);
                        const hold=veteranBlock(state,pawn);
                        return (
                          <button
                            key={pawn.id}
                            type="button"
                            disabled={!!hold}
                            onClick={() => toggleEchoVeteran(pawn.id)}
                            className={`w-full min-h-[44px] text-left rounded-xl px-2.5 py-1.5 border transition flex items-center justify-between gap-2 ${
                              picked
                                ? 'bg-[#1C3227] border-[#71BD88]'
                                : 'bg-[#26363B]/75 border-[#AEC0C1]/20 hover:border-[#AEC0C1]/45'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <CharacterPortraitSVG pawn={pawn} size={32} />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[#F1EDE2] truncate">
                                  {pawn.name}{' '}
                                  <span className="text-[11px] font-semibold text-[#AEC0C1]">
                                    · {pawn.trait}
                                  </span>
                                </div>
                                <div className="text-[11px] text-[#AEC0C1] rf-nums">
                                  {getTopSkills(pawn)
                                    .map((s) => `${s.label} ${s.val}`)
                                    .join(' · ')}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                                picked
                                  ? 'bg-[#71BD88] text-[#11191C]'
                                  : 'bg-[#11191C] text-[#AEC0C1]'
                              }`}
                            >
                              {hold || (picked ? 'Leaving' : 'Staying')}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Truthful Echo Migration Preview: Who Leaves vs Who Stays, Skills & Leftover Stockpile */}
                  <div className="rounded-xl bg-[#162125] border border-[#AEC0C1]/25 p-2.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#65B5CE]">
                          Migration Impact Preview
                        </span>
                        {(state.firstLight?.campLabel || state.firstLight?.campBannerColor) && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#11191C] border border-[#AEC0C1]/30 text-[#F1EDE2]">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0 border border-black/35"
                              style={{
                                backgroundColor: state.firstLight?.campBannerColor || '#E8AD55',
                              }}
                              aria-hidden="true"
                            />
                            <span className="truncate max-w-[120px]">
                              {state.firstLight?.campLabel || state.colonyName}
                            </span>
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-bold rf-nums text-[#AEC0C1]">
                        {leavingVeterans.length} leaving · {stayingColonists.length} staying
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                      <div className="rounded-lg bg-[#11191C]/80 border border-[#71BD88]/30 p-2 space-y-0.5">
                        <div className="font-bold text-[#71BD88]">
                          Departing Veterans ({leavingVeterans.length})
                        </div>
                        <div className="text-[#F1EDE2]">
                          {leavingVeterans.length > 0
                            ? leavingVeterans.map((p) => p.name).join(', ')
                            : 'None selected (fresh crew)'}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#11191C]/80 border border-[#E8AD55]/30 p-2 space-y-0.5">
                        <div className="font-bold text-[#E8AD55]">
                          Staying at {state.colonyName} ({stayingColonists.length})
                        </div>
                        <div className="text-[#F1EDE2]">
                          {stayingColonists.length > 0
                            ? stayingColonists.map((p) => p.name).join(', ')
                            : 'Nobody — Ghost Outpost'}
                        </div>
                        {predictedEchoLeader && (
                          <div className="text-[10px] text-[#71BD88]">
                            Projected Leader: <strong>{predictedEchoLeader.name}</strong>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Best Skills Leaving vs Staying */}
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#AEC0C1]">
                        Peak Skills (Leaving / Staying)
                      </div>
                      <div className="grid grid-cols-3 gap-1 text-[10px] rf-nums">
                        {MIGRATION_KEY_SKILLS.map((sk) => {
                          const leaveMax =
                            leavingVeterans.length > 0
                              ? Math.max(...leavingVeterans.map((p) => p.skills[sk]))
                              : 0;
                          const stayMax =
                            stayingColonists.length > 0
                              ? Math.max(...stayingColonists.map((p) => p.skills[sk]))
                              : 0;
                          const stayZero = stayingColonists.length === 0 || stayMax === 0;
                          return (
                            <div
                              key={sk}
                              className="rounded bg-[#11191C]/75 px-1.5 py-1 flex items-center justify-between"
                            >
                              <span className="text-[#AEC0C1]">{SKILL_LABELS[sk]}</span>
                              <span>
                                <strong className="text-[#71BD88]">{leaveMax}</strong>
                                <span className="text-[#AEC0C1]">/</span>
                                <strong className={stayZero ? 'text-[#F08076]' : 'text-[#E8AD55]'}>
                                  {stayMax}
                                </strong>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Real Leftover Stockpile */}
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#AEC0C1]">
                        Real Leftover Stockpile Archived at {state.colonyName}
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[10px] rf-nums text-[#F1EDE2]">
                        <span className="px-1.5 py-0.5 rounded bg-[#11191C]">
                          Wood <strong>{Math.max(0, Math.round(state.resources.wood ?? 0))}</strong>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#11191C]">
                          Steel <strong>{Math.max(0, Math.round(state.resources.steel ?? 0))}</strong>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#11191C]">
                          Stone <strong>{Math.max(0, Math.round(state.resources.stone ?? 0))}</strong>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#11191C]">
                          Meals <strong>{Math.max(0, Math.round(state.resources.meal ?? 0))}</strong>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#11191C]">
                          Meds <strong>{Math.max(0, Math.round(state.resources.medicine ?? 0))}</strong>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#11191C]">
                          Silver <strong>{Math.max(0, Math.round(state.resources.silver ?? 0))}</strong>
                        </span>
                      </div>
                    </div>

                    {/* Explicit Warning when migrating everyone */}
                    {stayingColonists.length === 0 && (
                      <div
                        role="alert"
                        className="rounded-lg bg-[#B9382F]/25 border border-[#E56358] p-2 flex items-start gap-2 text-[11px] text-[#F08076]"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#E56358]" />
                        <div>
                          <strong className="text-[#F1EDE2]">Abandoned Outpost Warning:</strong>{' '}
                          Migrating all living colonists leaves <strong>0 residents</strong> behind.{' '}
                          <strong>{state.colonyName}</strong> will become an uninhabited{' '}
                          <strong>Abandoned Outpost</strong> (no future supply pods — only leftover
                          storeroom salvage).
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Inline Confirm Migration */}
                <div className="pt-2 border-t border-[#AEC0C1]/18">
                  {arrivalCare>0 && <p className="text-xs text-[#F1EDE2] mb-2">Arrival care for the wounded uses {arrivalCare} medicine from the new colony.</p>}
                  {migrationHold && <p role="status" className="text-xs text-[#E8AD55] mb-2">{migrationHold}</p>}
                  {!confirmEchoMigrate ? (
                    <button
                      type="button"
                      disabled={!!migrationHold}
                      onClick={() => setConfirmEchoMigrate(true)}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl rim-btn-brass rim-display text-sm font-bold uppercase tracking-[0.08em] flex items-center justify-center gap-2"
                    >
                      <Globe2 className="w-4 h-4" />
                      Prepare Echo Migration
                    </button>
                  ) : (
                    <div className="rounded-xl bg-[#26363B] border border-[#E8AD55] p-2.5 space-y-2">
                      <div className="flex items-start gap-2 text-xs text-[#F1EDE2]">
                        <ShieldAlert className="w-4 h-4 text-[#E8AD55] shrink-0 mt-0.5" />
                        <span>
                          Archive <strong>{state.colonyName}</strong> as{' '}
                          {stayingColonists.length === 0 ? (
                            <strong className="text-[#F08076]">an Abandoned Ghost Outpost (0 pop)</strong>
                          ) : (
                            <>
                              an autonomous Echo Settlement ({stayingColonists.length} staying under{' '}
                              <strong>{predictedEchoLeader?.name ?? 'Settlers'}</strong>)
                            </>
                          )}{' '}
                          and launch{' '}
                          <strong>{echoColonyName.trim() || `${state.colonyName} II`}</strong> in{' '}
                          <strong className="capitalize">{echoTargetBiome}</strong>?
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={!!migrationHold}
                          onClick={handleEchoMigrate}
                          className="min-h-[44px] rounded-xl rim-btn-brass text-xs font-extrabold"
                        >
                          Confirm Launch
                        </button>
                        <button
                          type="button"
                          onClick={() => state.victory ? onClose() : setConfirmEchoMigrate(false)}
                          className="min-h-[44px] rounded-xl rim-btn-steel text-xs font-bold"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 5: GEOPOLITICS & LEGACY                                    */}
          {/* ============================================================== */}
          {tab === 'geopolitics' && (
            <div className="space-y-3" data-testid="world-geopolitics-tab">
              {geoFeedback && (
                <div
                  role="status"
                  className="rounded-xl bg-[#1C282D] border border-[#71BD88]/60 p-3 flex items-start justify-between gap-2"
                >
                  <div className="flex items-start gap-2">
                    <Sparkles className="w-4 h-4 text-[#71BD88] shrink-0 mt-0.5" />
                    <p className="text-xs font-semibold text-[#F1EDE2]">{geoFeedback}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGeoFeedback(null)}
                    className="min-h-[44px] px-3 rounded-lg rim-btn-steel text-xs font-bold shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* 1. Shared World Calendar & Pre-Landing Regional History */}
              <section className="rim-panel rounded-2xl p-3.5 space-y-3" data-testid="geo-calendar-history">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#E8AD55]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Shared World Calendar &amp; Pre-Landing History
                    </h3>
                  </div>
                  <span className="text-xs font-bold rf-nums px-2 py-0.5 rounded-md bg-[#11191C] border border-[#E8AD55]/35 text-[#FFCA80]">
                    World Day {geopoliticsVm.calendar.worldDay} · Year {geopoliticsVm.calendar.year} ·{' '}
                    <span className="capitalize">{geopoliticsVm.calendar.season}</span> Day{' '}
                    {geopoliticsVm.calendar.dayInSeason}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs rf-nums">
                  <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2">
                    <div className="text-[11px] text-[#AEC0C1]">Local Colony Day</div>
                    <div className="font-bold text-[#F1EDE2]">Day {geopoliticsVm.calendar.localColonyDay}</div>
                  </div>
                  <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2">
                    <div className="text-[11px] text-[#AEC0C1]">Migrations Completed</div>
                    <div className="font-bold text-[#71BD88]">{geopoliticsVm.calendar.migrationCount}</div>
                  </div>
                  <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2">
                    <div className="text-[11px] text-[#AEC0C1]">Active Coalitions</div>
                    <div className="font-bold text-[#65B5CE]">{geopoliticsVm.diplomaticPulse.coalitionsCount}</div>
                  </div>
                  <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2">
                    <div className="text-[11px] text-[#AEC0C1]">Governance Load</div>
                    <div className="font-bold capitalize text-[#FFCA80]">
                      {geopoliticsVm.diplomaticPulse.governanceStatus}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-[#11191C]/75 border border-white/10 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#FFCA80]">
                      Pre-Landing Regional Chronicle
                      {geopoliticsVm.preLandingHistory.generated
                        ? ` · ${geopoliticsVm.preLandingHistory.eraSpanYears}-Year Span`
                        : ''}
                    </span>
                    {!geopoliticsVm.preLandingHistory.generated && (
                      <button
                        type="button"
                        onClick={handleSurveyPreLandingHistory}
                        className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold"
                      >
                        Survey Regional Chronicle
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[#C7D6D7] leading-relaxed">
                    {geopoliticsVm.preLandingHistory.regionalStateSummary}
                  </p>
                  {geopoliticsVm.preLandingHistory.generated && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {geopoliticsVm.preLandingHistory.figures.length > 0 && (
                        <div className="rounded-lg bg-[#162125] p-2 space-y-1">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[#65B5CE]">
                            Historical Figures
                          </div>
                          {geopoliticsVm.preLandingHistory.figures.map((fig) => (
                            <div key={fig.id} className="text-[11px] text-[#DAE4E5]">
                              <strong>{fig.name}</strong> ({fig.role}, Yr {fig.eraYear}) — {fig.deed}
                            </div>
                          ))}
                        </div>
                      )}
                      {geopoliticsVm.preLandingHistory.conflicts.length > 0 && (
                        <div className="rounded-lg bg-[#162125] p-2 space-y-1">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[#F49766]">
                            Past Regional Conflicts
                          </div>
                          {geopoliticsVm.preLandingHistory.conflicts.map((con) => (
                            <div key={con.id} className="text-[11px] text-[#DAE4E5]">
                              <strong>{con.name}</strong> (Yr {con.eraYear}, tension{' '}
                              <span className="rf-nums">{con.unresolvedTension}%</span>) — {con.scarOnSite}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </section>

              {/* 2. Seasonal Guests, Autonomous Distant Cities & Corridors */}
              <section className="rim-panel rounded-2xl p-3.5 space-y-3" data-testid="geo-regional-pulse">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Route className="w-4 h-4 text-[#65B5CE]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Seasonal Guests, Distant Cities &amp; Corridors
                    </h3>
                  </div>
                  <span className="text-xs font-bold rf-nums text-[#A1DCEB]">
                    {geopoliticsVm.seasonalGuests.stayingCount} guests · {geopoliticsVm.autonomousCities.length} cities ·{' '}
                    {geopoliticsVm.corridors.length} corridors
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
                  {/* Seasonal Guests */}
                  <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-1.5">
                    <div className="text-xs font-bold text-[#71BD88]">
                      Seasonal Lodging Guests ({geopoliticsVm.seasonalGuests.totalCount})
                    </div>
                    {geopoliticsVm.seasonalGuests.guests.length > 0 ? (
                      <div className="space-y-1.5">
                        {geopoliticsVm.seasonalGuests.guests.map((g) => (
                          <div key={g.id} className="rounded-lg bg-[#162125] p-2 text-[11px] space-y-0.5">
                            <div className="flex items-center justify-between gap-1">
                              <strong className="text-[#F1EDE2]">{g.name}</strong>
                              <span className="text-[#A1DCEB] capitalize">{g.status}</span>
                            </div>
                            <div className="text-[#AEC0C1] rf-nums">
                              {SKILL_LABELS[g.skill]} {g.skillLevel} · Stay {g.daysStayed}/{g.seasonLengthDays}d · Hospitality{' '}
                              {g.hospitalityScore}
                            </div>
                            {g.returnOutcomeNote && (
                              <div className="text-[#9BDFAC]">{g.returnOutcomeNote}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#AEC0C1]">
                        No seasonal lodging guests recorded yet. Hosting skilled travelers builds lasting trade and alliance ties.
                      </p>
                    )}
                  </div>

                  {/* Autonomous Distant Cities */}
                  <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-1.5">
                    <div className="text-xs font-bold text-[#FFCA80]">
                      Autonomous Distant Cities ({geopoliticsVm.autonomousCities.length})
                    </div>
                    {geopoliticsVm.autonomousCities.length > 0 ? (
                      <div className="space-y-1.5">
                        {geopoliticsVm.autonomousCities.map((city) => (
                          <div key={city.cityId} className="rounded-lg bg-[#162125] p-2 text-[11px] space-y-0.5">
                            <div className="flex items-center justify-between gap-1">
                              <strong className="text-[#F1EDE2]">{city.cityName}</strong>
                              <span className="text-[#E8AD55] font-bold">{city.policyLabel}</span>
                            </div>
                            <div className="text-[#AEC0C1]">
                              <span className="capitalize">{city.leaderTitle}</span> {city.leaderName} ({city.leaderTrait}) · Approval{' '}
                              <span className="rf-nums">{city.leaderApproval}%</span>
                            </div>
                            <div className="text-[#A1DCEB] rf-nums">
                              Prosperity {city.prosperity} · Unrest {city.unrest}
                              {city.turnoverCount > 0 ? ` · ${city.turnoverCount} turnover(s)` : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#AEC0C1]">
                        No distant autonomous cities registered yet. Distant leaders shift policies and tariffs independently over time.
                      </p>
                    )}
                  </div>

                  {/* Regional Corridors */}
                  <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-1.5">
                    <div className="text-xs font-bold text-[#65B5CE]">
                      Trade &amp; Travel Corridors ({geopoliticsVm.corridors.length})
                    </div>
                    {geopoliticsVm.corridors.length > 0 ? (
                      <div className="space-y-1.5">
                        {geopoliticsVm.corridors.map((cor) => (
                          <div key={cor.corridorId} className="rounded-lg bg-[#162125] p-2 text-[11px] space-y-0.5">
                            <div className="flex items-center justify-between gap-1">
                              <strong className="text-[#F1EDE2]">{cor.name}</strong>
                              <span className="text-[#FFCA80] font-bold rf-nums">Price {cor.priceLabel}</span>
                            </div>
                            <div className="text-[#AEC0C1] rf-nums">
                              Safety {cor.safetyScore}/100 · Crime {cor.crimeIndex}/100
                            </div>
                            {cor.recentUpheavalSummary && (
                              <div className="text-[#F49766]">{cor.recentUpheavalSummary}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#AEC0C1]">
                        No regional corridors tracked yet. Leadership turnovers and crime crackdowns reshape route safety and prices.
                      </p>
                    )}
                  </div>
                </div>
              </section>

              {/* 3. Sea, Air & 5-Stage Orbital Program */}
              <section className="rim-panel rounded-2xl p-3.5 space-y-3" data-testid="geo-transport-orbit">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Rocket className="w-4 h-4 text-[#E8AD55]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Sea, Air &amp; Orbital Program
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#2E2A1E] border border-[#E8AD55]/50 text-[#FFCA80]">
                    <Lock className="w-3 h-3" /> Player-Confirmed Launch Gate
                  </span>
                </div>

                {/* Sea & Air Readiness */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#65B5CE] flex items-center gap-1.5">
                        <Anchor className="w-3.5 h-3.5" /> Coastal Shipyard
                      </span>
                      <span className="text-[11px] font-bold text-[#F1EDE2]">
                        {geopoliticsVm.transportAndOrbit.maritime.shipyardBuilt
                          ? `Built · ${geopoliticsVm.transportAndOrbit.maritime.vessels.length}/${geopoliticsVm.transportAndOrbit.maritime.berthCapacity} berths`
                          : geopoliticsVm.transportAndOrbit.maritime.hasWaterfront
                            ? `Waterfront ready (${geopoliticsVm.transportAndOrbit.maritime.waterTileCount} tiles)`
                            : 'No coastal waterfront'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#AEC0C1] rf-nums">
                      Active voyages: {geopoliticsVm.transportAndOrbit.maritime.activeVoyagesCount} · Quarantine pending:{' '}
                      {geopoliticsVm.transportAndOrbit.maritime.pendingQuarantineCount} · Seed vault:{' '}
                      {geopoliticsVm.transportAndOrbit.maritime.seedVaultKinds} crop(s)
                    </p>
                    {geopoliticsVm.transportAndOrbit.maritime.vessels.length > 0 && (
                      <div className="space-y-1">
                        {geopoliticsVm.transportAndOrbit.maritime.vessels.slice(0, 3).map((v) => (
                          <div key={v.id} className="text-[11px] text-[#DAE4E5] flex justify-between gap-2">
                            <span>
                              <strong>{v.name}</strong> ({v.vesselClass})
                            </span>
                            <span className="rf-nums text-[#A1DCEB] capitalize">
                              {v.status} · HP {v.hullHp}/{v.maxHullHp}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {geopoliticsVm.transportAndOrbit.maritime.latestIslandNews && (
                      <p className="text-[11px] text-[#9BDFAC]">
                        {geopoliticsVm.transportAndOrbit.maritime.latestIslandNews}
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#71BD88] flex items-center gap-1.5">
                        <Plane className="w-3.5 h-3.5" /> Airfield &amp; Pilots
                      </span>
                      <span className="text-[11px] font-bold text-[#F1EDE2]">
                        {geopoliticsVm.transportAndOrbit.aviation.airfieldBuilt
                          ? `Runway ${geopoliticsVm.transportAndOrbit.aviation.runwayIntegrity}% · ${geopoliticsVm.transportAndOrbit.aviation.fuelStock} fuel`
                          : `No airfield · ${geopoliticsVm.transportAndOrbit.aviation.fuelStock} fuel`}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#AEC0C1] rf-nums">
                      Aircraft: {geopoliticsVm.transportAndOrbit.aviation.aircraft.length} · Pilots:{' '}
                      {geopoliticsVm.transportAndOrbit.aviation.pilots.length} · Active flights:{' '}
                      {geopoliticsVm.transportAndOrbit.aviation.activeMissionsCount} · Evacs:{' '}
                      {geopoliticsVm.transportAndOrbit.aviation.evacuationsCompleted}
                    </p>
                    <p
                      className={`text-[11px] font-semibold ${
                        geopoliticsVm.transportAndOrbit.aviation.weatherWindowOpen
                          ? 'text-[#9BDFAC]'
                          : 'text-[#F08076]'
                      }`}
                    >
                      {geopoliticsVm.transportAndOrbit.aviation.weatherWindowOpen
                        ? 'Flight weather window open.'
                        : geopoliticsVm.transportAndOrbit.aviation.weatherBlockingReason}
                    </p>
                    {geopoliticsVm.transportAndOrbit.aviation.pilots.length > 0 && (
                      <div className="space-y-1">
                        {geopoliticsVm.transportAndOrbit.aviation.pilots.slice(0, 3).map((p) => (
                          <div key={p.pawnId} className="text-[11px] text-[#DAE4E5] flex justify-between gap-2">
                            <strong>{p.pawnName}</strong>
                            <span className="text-[#A1DCEB] capitalize rf-nums">
                              {p.rating.replace(/_/g, ' ')} · {p.flightHours}h
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* 5-Stage Orbital Program & Explicit Player Launch Gate */}
                <div className="rounded-xl bg-[#11191C]/85 border border-[#E8AD55]/35 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[#FFCA80]">
                        5-Stage Orbital Program ({geopoliticsVm.transportAndOrbit.orbital.completedWorkStages}/4 build stages)
                      </div>
                      <div className="text-[11px] text-[#AEC0C1]">
                        Auto-launch is permanently disabled. Final orbital ignition requires explicit player confirmation.
                      </div>
                    </div>
                    <span className="text-[11px] font-bold rf-nums px-2 py-0.5 rounded bg-[#1B2A2F] text-[#A1DCEB]">
                      Propellant {geopoliticsVm.transportAndOrbit.orbital.propellantLoaded}/
                      {geopoliticsVm.transportAndOrbit.orbital.propellantRequired} · Crew{' '}
                      {geopoliticsVm.transportAndOrbit.orbital.certifiedCrewCount}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-1.5">
                    {geopoliticsVm.transportAndOrbit.orbital.stages.map((st) => (
                      <div
                        key={st.id}
                        className={`rounded-xl border p-2 text-xs space-y-0.5 ${
                          st.completed
                            ? 'bg-[#193026] border-[#71BD88]/60 text-[#9BDFAC]'
                            : st.current
                              ? 'bg-[#2E2A1E] border-[#E8AD55] text-[#FFCA80]'
                              : 'bg-[#162125] border-white/10 text-[#9FB2B4]'
                        }`}
                      >
                        <div className="font-bold leading-tight">{st.label}</div>
                        <div className="text-[10px] opacity-90 leading-snug">{st.detail}</div>
                      </div>
                    ))}
                  </div>

                  {/* Explicit 2-Step Player Launch Gate */}
                  {geopoliticsVm.transportAndOrbit.orbital.awaitingPlayerDecision ? (
                    <div className="rounded-xl bg-[#1D282C] border border-[#E8AD55] p-2.5 space-y-2">
                      <div className="text-xs font-bold text-[#F1EDE2]">
                        Final Launch Authority Ready — Explicit Confirmation Required
                      </div>
                      {geopoliticsVm.transportAndOrbit.orbital.certifiedCrewNames.length > 0 && (
                        <p className="text-[11px] text-[#A1DCEB]">
                          Certified Crew: {geopoliticsVm.transportAndOrbit.orbital.certifiedCrewNames.join(', ')}
                        </p>
                      )}
                      {!orbitalConfirmArmed ? (
                        <button
                          type="button"
                          onClick={() => setOrbitalConfirmArmed(true)}
                          className="w-full min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-extrabold"
                        >
                          Arm Final Orbital Launch Gate
                        </button>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <button
                            type="button"
                            disabled={!geopoliticsVm.transportAndOrbit.orbital.canConfirmLaunch}
                            onClick={() => handleOrbitalGateDecision('launch_now')}
                            className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-extrabold disabled:opacity-50"
                          >
                            Confirm Orbital Launch
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOrbitalGateDecision('hold_launch')}
                            className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold"
                          >
                            Hold Launch on Pad
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOrbitalGateDecision('scrub_and_stay')}
                            className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold"
                          >
                            Scrub &amp; Stay on Frontier
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#AEC0C1]">
                      {geopoliticsVm.transportAndOrbit.orbital.launchBlockers.length > 0
                        ? `Launch Gate locked: ${geopoliticsVm.transportAndOrbit.orbital.launchBlockers[0]}`
                        : `Program status: ${geopoliticsVm.transportAndOrbit.orbital.launchReadiness.replace(/_/g, ' ')}.`}
                    </div>
                  )}
                </div>
              </section>

              {/* 4. 3-Branch Campaign Endings */}
              <section className="rim-panel rounded-2xl p-3.5 space-y-3" data-testid="geo-campaign-endings">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Flag className="w-4 h-4 text-[#71BD88]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      3-Branch Campaign Endings
                    </h3>
                  </div>
                  {geopoliticsVm.endings.finalEpilogue && (
                    <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-[#71BD88]/20 text-[#9BDFAC]">
                      {geopoliticsVm.endings.finalEpilogue.title}
                    </span>
                  )}
                </div>

                {geopoliticsVm.endings.finalEpilogue && (
                  <div className="rounded-xl bg-[#193026] border border-[#71BD88]/60 p-3 space-y-1">
                    <div className="text-xs font-bold text-[#9BDFAC]">
                      {geopoliticsVm.endings.finalEpilogue.title} · {geopoliticsVm.endings.finalEpilogue.subtitle}
                    </div>
                    <p className="text-xs text-[#F1EDE2] leading-relaxed">
                      {geopoliticsVm.endings.finalEpilogue.summary}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
                  {geopoliticsVm.endings.branches.map((branch) => (
                    <article
                      key={branch.id}
                      className="rounded-xl bg-[#11191C]/85 border border-white/12 p-3 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-bold text-[#F1EDE2]">{branch.title}</h4>
                            <div className="text-[11px] text-[#AEC0C1]">{branch.subtitle}</div>
                          </div>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded rf-nums shrink-0 ${
                              branch.completed
                                ? 'bg-[#71BD88]/25 text-[#9BDFAC]'
                                : branch.ready
                                  ? 'bg-[#E8AD55]/25 text-[#FFCA80]'
                                  : 'bg-[#1D2A2F] text-[#AEC0C1]'
                            }`}
                          >
                            {branch.completed ? 'Complete' : `${branch.progressPercent}%`}
                          </span>
                        </div>

                        <div className="rounded-full h-1.5 overflow-hidden bg-[#0A1012]">
                          <div
                            className={`h-full rounded-full ${branch.ready || branch.completed ? 'bg-[#71BD88]' : 'bg-[#E8AD55]'}`}
                            style={{ width: `${Math.min(100, Math.max(0, branch.progressPercent))}%` }}
                          />
                        </div>

                        <p className="text-[11px] text-[#C7D6D7] leading-snug">{branch.note}</p>

                        <ul className="space-y-1">
                          {branch.prerequisites.map((req) => (
                            <li key={req.label} className="flex items-center justify-between gap-1.5 text-[11px]">
                              <span className="flex items-center gap-1 min-w-0">
                                {req.met ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[#71BD88] shrink-0" />
                                ) : (
                                  <Circle className="w-3.5 h-3.5 text-[#889FA1] shrink-0" />
                                )}
                                <span className={req.met ? 'text-[#D6EFE0]' : 'text-[#AEC0C1]'}>
                                  {req.label}
                                </span>
                              </span>
                              <span className="rf-nums text-[#A1DCEB] shrink-0">{req.detail}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {branch.id === 'stay_and_prosper' && !branch.active && !branch.completed && (
                        <button
                          type="button"
                          disabled={!branch.ready || state.gameOver || state.victory}
                          onClick={handleBeginStayProsper}
                          className="w-full min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold disabled:opacity-50"
                        >
                          Begin Stay &amp; Prosper Charter
                        </button>
                      )}
                      {branch.id === 'migrate_frontier' && (
                        <button
                          type="button"
                          onClick={() => setTab('legacy')}
                          className="w-full min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-bold"
                        >
                          Open Echo Migration Wizard
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              </section>

              {/* 5. Living Historical Figures (histfigs) & Corridor World State Flips */}
              <section className="rim-panel rounded-2xl p-3.5 space-y-3" data-testid="geo-living-histfigs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#E8AD55]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Living Historical Figures &amp; World State Flips
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums">
                    {diplomacyVm.histfigs.figures.length} tracked · {diplomacyVm.histfigs.activeWorldStateFlags.length} active state flip
                    {diplomacyVm.histfigs.activeWorldStateFlags.length === 1 ? '' : 's'}
                  </span>
                </div>

                {!diplomacyVm.histfigs.seeded ? (
                  <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-[#AEC0C1]">
                      Regional scouts have not catalogued active corridor leaders yet. Survey living historical figures to track world-state shifts.
                    </p>
                    <button
                      type="button"
                      onClick={handleSurveyHistfigs}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl rim-btn-steel text-xs font-bold shrink-0"
                    >
                      Survey Regional Figures
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {/* Active World State Flags */}
                    {diplomacyVm.histfigs.activeWorldStateFlags.length > 0 && (
                      <div className="rounded-xl bg-[#18282C] border border-[#E8AD55]/45 p-2.5 space-y-1.5">
                        <div className="text-[11px] uppercase tracking-wider font-bold text-[#FFCA80]">
                          Active Corridor World State Flips
                        </div>
                        {diplomacyVm.histfigs.activeWorldStateFlags.map((fl) => (
                          <div key={fl.flagId} className="text-xs text-[#F1EDE2] flex flex-wrap items-center justify-between gap-1.5">
                            <span>
                              <strong>{fl.label}</strong> ({fl.triggerHistfigName} · {fl.triggerStatus}) — {fl.summary}
                            </span>
                            <span
                              className={`text-[11px] font-bold rf-nums ${
                                fl.banditryDelta < 0 ? 'text-[#9BDFAC]' : 'text-[#F08076]'
                              }`}
                            >
                              Banditry {fl.banditryDelta > 0 ? `+${fl.banditryDelta}` : fl.banditryDelta}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Living Historical Figures Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {diplomacyVm.histfigs.figures.map((fig) => (
                        <article
                          key={fig.id}
                          className="rounded-xl bg-[#11191C]/85 border border-white/10 p-2.5 space-y-1.5"
                          data-testid={`histfig-${fig.id}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <strong className="text-xs text-[#F1EDE2] block truncate">
                                {fig.name}
                              </strong>
                              <span className="text-[11px] text-[#FFCA80]">
                                {fig.title} · {fig.factionName}
                              </span>
                            </div>
                            <span
                              className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded shrink-0 ${
                                fig.status === 'allied'
                                  ? 'bg-[#71BD88]/20 text-[#9BDFAC]'
                                  : fig.status === 'captured'
                                    ? 'bg-[#65B5CE]/20 text-[#A1DCEB]'
                                    : fig.status === 'slain'
                                      ? 'bg-[#E56358]/20 text-[#F08076]'
                                      : fig.status === 'exiled'
                                        ? 'bg-[#A799D6]/20 text-[#D0C5F0]'
                                        : 'bg-[#E8AD55]/20 text-[#FFCA80]'
                              }`}
                            >
                              {fig.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#AEC0C1] rf-nums">
                            Age {fig.ageYears} · Home Corridor: <strong className="text-[#DAE4E5]">{fig.homeCorridorName}</strong> · Notoriety {fig.notoriety}
                          </div>
                          {fig.recentActions.length > 0 && (
                            <ul className="space-y-0.5 pt-0.5 border-t border-white/10">
                              {fig.recentActions.map((act, i) => (
                                <li key={i} className="text-[11px] text-[#C8D6D7]">
                                  • {act}
                                </li>
                              ))}
                            </ul>
                          )}
                        </article>
                      ))}
                    </div>

                    {/* Corridor World State Impact Summary */}
                    {diplomacyVm.histfigs.corridorFlips.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {diplomacyVm.histfigs.corridorFlips.map((cor) => (
                          <div key={cor.corridorId} className="rounded-xl bg-[#162125] border border-white/10 p-2.5 text-[11px] space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <strong className="text-[#F1EDE2]">{cor.name}</strong>
                              <span className="font-bold text-[#FFCA80] rf-nums">{cor.priceLabel}</span>
                            </div>
                            <div className="text-[#AEC0C1] rf-nums">
                              Control: {cor.controllingFactionName} · Safety {cor.safetyScore} · Crime {cor.crimeIndex}
                            </div>
                            {cor.activeFlagLabels.length > 0 && (
                              <div className="text-[#9BDFAC]">
                                Flips: {cor.activeFlagLabels.join(', ')}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* 6. Cross-Run Meta-Legacy Vault Summary Card */}
              <section className="rim-panel rounded-2xl p-3.5 space-y-3" data-testid="geo-meta-legacy-vault">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Crown className="w-4 h-4 text-[#FFCA80]" />
                    <h3 className="rim-display text-base font-bold text-[#F1EDE2]">
                      Cross-Run Meta-Legacy Vault
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-[#A1DCEB] rf-nums">
                    {diplomacyVm.metaLegacyVault.heroesCount} heroes · {diplomacyVm.metaLegacyVault.heirloomsCount} heirlooms ·{' '}
                    {diplomacyVm.metaLegacyVault.lockedBondsCount} eternal bonds
                  </span>
                </div>

                {diplomacyVm.metaLegacyVault.heroesCount === 0 &&
                diplomacyVm.metaLegacyVault.heirloomsCount === 0 &&
                diplomacyVm.metaLegacyVault.lockedBondsCount === 0 ? (
                  <p className="text-xs text-[#AEC0C1]">
                    No past runs archived in the Meta-Legacy Vault yet. Completed or migrated colonies preserve legendary heroes, single-custody heirlooms, and eternal bonds across future campaigns.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
                    {/* Archived Past Heroes */}
                    <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-1.5">
                      <div className="text-xs font-bold text-[#FFCA80]">
                        Archived Past Heroes ({diplomacyVm.metaLegacyVault.heroesCount})
                      </div>
                      {diplomacyVm.metaLegacyVault.heroes.length > 0 ? (
                        <div className="space-y-1.5">
                          {diplomacyVm.metaLegacyVault.heroes.map((hero) => (
                            <div key={hero.canonicalId} className="rounded-lg bg-[#162125] p-2 text-[11px] space-y-0.5">
                              <div className="flex items-center justify-between gap-1">
                                <strong className="text-[#F1EDE2]">{hero.name}</strong>
                                <span className="text-[#A1DCEB] capitalize">{hero.fate}</span>
                              </div>
                              <div className="text-[#AEC0C1]">
                                {hero.originColonyName} · {hero.role} (Day {hero.archivedDay})
                              </div>
                              {hero.deeds[0] && <div className="text-[#DAE4E5]">{hero.deeds[0]}</div>}
                              {hero.scars.length > 0 && (
                                <div className="text-[#F49766]">Scars: {hero.scars.join(', ')}</div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#AEC0C1]">No heroes archived yet.</p>
                      )}
                    </div>

                    {/* Single-Custody Heirlooms */}
                    <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-1.5">
                      <div className="text-xs font-bold text-[#65B5CE]">
                        Single-Custody Heirlooms ({diplomacyVm.metaLegacyVault.heirloomsCount})
                      </div>
                      {diplomacyVm.metaLegacyVault.heirlooms.length > 0 ? (
                        <div className="space-y-1.5">
                          {diplomacyVm.metaLegacyVault.heirlooms.map((hr) => (
                            <div key={hr.heirloomId} className="rounded-lg bg-[#162125] p-2 text-[11px] space-y-0.5">
                              <div className="flex items-center justify-between gap-1">
                                <strong className="text-[#F1EDE2]">{hr.label}</strong>
                                <span className="text-[10px] font-bold text-[#9BDFAC]">Single Custody</span>
                              </div>
                              <div className="text-[#AEC0C1] capitalize">
                                {hr.kindLabel} · Maker {hr.makerName} ({hr.originColonyName})
                              </div>
                              {hr.deedInscription && (
                                <div className="text-[#DAE4E5] italic">“{hr.deedInscription}”</div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#AEC0C1]">No heirlooms archived yet.</p>
                      )}
                    </div>

                    {/* Eternal Bonds */}
                    <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-1.5">
                      <div className="text-xs font-bold text-[#71BD88]">
                        Eternal Bonds ({diplomacyVm.metaLegacyVault.lockedBondsCount})
                      </div>
                      {diplomacyVm.metaLegacyVault.lockedBonds.length > 0 ? (
                        <div className="space-y-1.5">
                          {diplomacyVm.metaLegacyVault.lockedBonds.map((b) => (
                            <div key={b.bondId} className="rounded-lg bg-[#162125] p-2 text-[11px] space-y-0.5">
                              <div className="flex items-center justify-between gap-1">
                                <strong className="text-[#F1EDE2]">
                                  {b.personAName} &amp; {b.personBName}
                                </strong>
                                <span className="text-[#FFCA80] capitalize">{b.kindLabel}</span>
                              </div>
                              <div className="text-[#AEC0C1]">{b.originColonyName}</div>
                              {b.storyLine && <div className="text-[#DAE4E5]">{b.storyLine}</div>}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#AEC0C1]">No eternal bonds recorded yet.</p>
                      )}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
        <footer className="rf-world-footer shrink-0 flex items-center gap-3 bg-[#11191C] border-t border-white/10 px-3 py-2">
          {state.speed === 0 && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-[#AEC0C1]">
              <Pause size={14} aria-hidden="true" /> Paused
            </span>
          )}
          <button type="button" onClick={onClose}
            className="rim-btn-brass ml-auto flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl min-h-[46px] px-3 text-sm font-bold">
            <ArrowLeft size={18} aria-hidden="true" /> Back to Colony
          </button>
        </footer>
      </div>
    </div>
  );
};
