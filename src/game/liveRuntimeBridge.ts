import {
  buyLivestock,
  getLivestockRanchSummary,
  stepAnimalHusbandryDailyBridge,
  tendAnimal,
  type PurchasableLivestockSpecies,
} from './ai/animalHusbandry';
import {
  evaluateSettlementProgression,
  type CivicSystems14State,
  type SettlementProgressionReport,
  type SettlementTierId,
} from './ai/civicSystems14';
import { computeColonyForecast, type ColdRiskLevel } from './ai/colonyForecast';
import { emitLiving, handsFreeActive } from './ai/living';
import {
  evaluateColonyDistrictQuarters,
  planAutonomousCityDistricts,
  type AutonomousDistrictPlanResult,
  type DistrictCityTier,
  type DistrictQuarterId,
  type DistrictQuarterName,
  type DistrictQuarterTier,
} from './ai/neighborhood';
import { weaponQueue } from './ai/weaponOrders';
import { isAtCamp } from './character/journey';
import { getColonyIndex, isTileEnclosed, markGridDirty } from './colonyIndex';
import {
  evaluateRaiderMoraleAndRetreat,
  getRaiderCommanderSummary,
  getTacticalMedicine17State,
  planRaiderCommanderTactic,
  recordFlankRaidExperience,
  tickCrisisDeadlines,
  type CardinalFlank,
  type RaiderCommanderTactic,
  type TacticalMedicine17State,
} from './combat/tacticalMedicine17';
import { SECONDS_PER_DAY, TECH_TREE, TRADE_OFFERS } from './constants';
import {
  addAlert,
  executeTrade,
  getAlienPhysicalGridSummary,
  getAmbientTemperature,
  getCachedRoomThermalMap,
  getColonyPower,
  getModularShipChecklist,
  getPawnImplants,
  getPawnPowerArmorLoadout,
  hasNearbyVitalsMonitor,
  isWithdrawingUnderTruce,
  syncPhysicalInnGuests,
} from './engine';
import { isTileWalkable } from './pathfinding';
import {
  collectOnMapSceneCandidates,
  prioritizeSingleMapEvent,
} from './platform/uxAndContent18';
import {
  auditLongHaulLogistics,
  type HaulLogisticsAudit,
} from './production/supplyLogistics15';
import {
  advanceCalendarLifeStages,
  applyKinshipScaledGrief,
  canHoldColonyFestival,
  enforceLifeStageGuardrails,
  findActivePublicHearingCase,
  getCivicPolitics16State,
  isColonyFestivalDay,
  reconcileAllDelegatedCommitments,
  stepCulturalTraditionsAndHearings,
  stepOrganicEnterprisesAndFestivals,
  triggerColonyFestival,
  type CivicPolitics16State,
  type ColonyFestivalKind,
} from './social/civicPolitics16';
import {
  adoptColonyTradition,
  COLONY_EDICT_CATALOG,
  COLONY_TRADITION_CATALOG,
  getActiveColonyEdicts,
  getActiveColonyTraditions,
  getAllColonyTraditionStatuses,
  type ColonyTraditionId,
  type SocietyLegacy16State,
} from './social/societyLegacy16';
import {
  advanceCaptiveIntegration,
  advanceSariStage,
  captureDownedRaider,
  evaluateBedExpansionFulfillment,
  executeCaptiveNegotiation,
  getCaptiveRosterSummary,
  getEverydayBonds16State,
  getFamilyTreeSummary,
  initOpeningHumanArc,
  recordCaptiveTreatment,
  resolveBedContention,
  startSariStoryArc,
  stepFamilyLegacyAndMentorship,
  triggerRexToolMoment,
  type CaptiveNegotiationOption,
  type EverydayBonds16State,
} from './social/everydayBonds16';
import { addPawnMemory, adjustRelation } from './social/social';
import {
  getRemainingDeerTrailBerries,
  getSignatureStories16State,
  initRexAttachment,
  markRejectedTravelerDead,
  observeDeerShelterBush,
  recordOwnerDepartureForRex,
  recordRejectedTraveler,
  recordRexCareAction,
  recordWeatherObservation,
  resolveRexOwnerHomecoming,
  type DeerTrailBerryLot,
  type ProvenanceCookedBatch,
  type SharedNamedRecipe,
  type SignatureStories16State,
} from './story/signatureStories16';
import {
  getStoryletDirectorSummary,
  stepStoryletDirector18,
  type StoryletDirectorSummary,
} from './story/storyletDirector18';
import { mealHeld } from './story/campLife';
import type {
  ExtendedResourceType,
  FactionId,
  GameState,
  Pawn,
  Structure,
  TechId,
  Tile,
} from './types';
import { announce, type NewsCategory } from './world/campNews';
import {
  ensureGeopoliticsLegacy17,
  generatePreLandingWorldHistory,
  getWorldFrontlineEvents,
  registerAutonomousCity,
  stepAutonomousCityPolitics,
  stepLodgingGuestsDay,
  stepWorldFrontlineEvents,
  type GeopoliticsLegacy17State,
} from './world/geopoliticsLegacy17';
import {
  FRONTIER_RELIC_CATALOG,
  fulfillArtisanContract,
  getArtisanContractInventoryCount,
  getInstalledRelicsSummary,
  getOpenArtisanContracts,
  getRegionalMarketModifiers,
  installFrontierRelic,
  stepArtisanContractsDay,
  stepRegionalMarketCycle,
  type ArtisanContractItemKey,
  type FrontierRelicId,
} from './world/livingWorld';
import { computeCellarShelfLife } from './world/pantryCare';
import {
  evaluateOldCityPowerAid,
  evaluateStayAndProsperReadiness,
} from './world/settlementEndings';
import {
  stepOrbitalProgram,
  type TransportAndOrbit17State,
} from './world/transportAndOrbit17';
import {
  ALLIED_AID_MIN_GOODWILL,
  dispatchDiplomaticGift,
  getActiveRaidAttackers,
  requestAlliedAid,
  stepAlliedRangers,
} from './world/world';
import { getWorldDay, syncWorldDay } from './world/worldCalendar';
import {
  createAiMindStream,
  deserializeAiMindStream,
  extractColonyTelemetrySnapshot,
  recordAiThought,
  recordInterAiDialogue,
  serializeAiMindStream,
  synthesizeGroundedCouncilExchange,
  type AiMindStreamState,
  type AiThoughtCategory,
  type AiThoughtOption,
  type ColonyTelemetrySnapshot,
} from './systems/aiThoughtStream';
import {
  deserializeGrandWorldMap,
  generateGrandWorldMap,
  serializeGrandWorldMap,
  stepGrandWorldTurn,
  type CompactGrandWorldSave,
  type GrandWorldMapState,
} from './systems/grandWorldMap';
import {
  createIdeoligionFaithState,
  deserializeIdeoligionFaithState,
  maybeIssueDisasterProphecy,
  stepDailyWorshipAndFaith,
  type DailyFaithColonistInput,
  type IdeoligionFaithState,
} from './systems/ideoligionFaith';
import {
  assignColonyProfessions,
  createInitialDomesticEconomyState,
  decayMarketSaturationDaily,
  deserializeDomesticEconomyState,
  stepDailyWageAndMarketCycle,
  type ColonyProfessionNeeds,
  type ColonyProfessionRosterSummary,
  type DomesticEconomyState,
  type DomesticStock,
  type MarketColonistInput,
  type ProfessionColonistInput,
  type ProfessionId,
} from './systems/livingJobsMarket';
import {
  deserializeTacticalAssault,
  serializeTacticalAssault,
  type SerializedTacticalAssault,
  type TacticalAssaultState,
} from './systems/offensiveRaidMap';
import {
  stepProactiveColonySteward,
  type ProactiveStewardStepResult,
} from './systems/proactiveColonySteward';
import {
  CLIMATE_TRADE_SHOCK_CATALOG,
  DIPLOMATIC_STANCE_LABELS,
  FEDERATION_FACTION_IDS,
  FEDERATION_FACTION_LABELS,
  MARITIME_COMMODITY_CATALOG,
  MARITIME_COMMODITY_IDS,
  buildMaritimeAiMindDigest,
  createMaritimeTradePoliticsState,
  deserializeMaritimeTradePoliticsState,
  executeMaritimeTrade,
  formatMaritimeChronicleDigest,
  getCommodityQuote,
  resolveVikingParley,
  serializeMaritimeTradePoliticsState,
  stepMaritimeTradePoliticsDay,
  type ActiveClimateShock,
  type ActiveMerchantGalleon,
  type ActiveVikingRaid,
  type ClimateTradeShockId,
  type ColonyMaritimeInventory,
  type CommodityQuote,
  type DiplomaticStance,
  type ExecuteMaritimeTradeResult,
  type FederationFactionId,
  type MaritimeCommodityId,
  type MaritimeTradePoliticsState,
  type MaritimeTradeRejectReason,
  type ResolveVikingParleyResult,
  type SpeculationAlertEntry,
  type StepMaritimeDayResult,
  type VikingParleyChoice,
  type VikingParleyRejectReason,
} from './systems/maritimeTradePolitics';
import {
  ALIEN_BLUEPRINT_CATALOG,
  ALIEN_CIVIC_IDS,
  ALIEN_SALVAGE_CATALOG,
  ALIEN_SALVAGE_IDS,
  ALIEN_TRANSPORT_IDS,
  ascendColonistToAndroid,
  buildAlienAscensionAiMindDigest,
  constructAlienCivicMarvel,
  constructAlienTransport,
  craftAlienEquipment,
  createAlienTechAscensionState,
  createEmptySalvagePool,
  deserializeAlienTechAscension,
  formatAlienAscensionChronicleDigest,
  getAlienAscensionModifiers,
  rollRaidAlienSalvageDiscovery,
  serializeAlienTechAscension,
  startXenoDecoding,
  stepXenoDecodingDaily,
  type ActiveXenoDecoding,
  type AlienAscensionModifiers,
  type AlienBlueprintId,
  type AlienCivicId,
  type AlienEquipmentId,
  type AlienSalvageId,
  type AlienSalvagePool,
  type AlienTechAscensionState,
  type AlienTransportId,
  type AscendColonistResult,
  type AscendedXenoAndroid,
  type ColonyMaterialPool,
  type RaidAlienDiscoveryResult,
  type RaidSalvageProvenance,
  type RivalVaultTier,
  type StepXenoDecodingResult,
  type XenoActionResult,
} from './systems/alienTechAscension';
import {
  STORYTELLER_PERSONA_LABELS,
  SURPRISE_EVENT_CATALOG,
  autoResolveStorytellerEvent,
  buildStorytellerAiMindDigest,
  createDynamicStorytellerState,
  deserializeDynamicStoryteller,
  formatStorytellerChronicleDigest,
  getActiveEventChoices,
  getStorytellerActiveModifiers,
  resolveStorytellerEvent,
  serializeDynamicStoryteller,
  stepDynamicStorytellerDaily,
  triggerStorytellerEvent,
  type ActiveStorytellerEvent,
  type ActiveStorytellerModifier,
  type AlienCrashRumorMark,
  type AutopilotPosture,
  type CivilizationEra,
  type DynamicStorytellerState,
  type FactionPactRecord,
  type StorytellerAggregateModifiers,
  type StorytellerAiMindDigest,
  type StorytellerAutoResolveResult,
  type StorytellerChoiceDef,
  type StorytellerChronicleEntry,
  type StorytellerDailyStepResult,
  type StorytellerDynastySnapshot,
  type StorytellerPersona,
  type StorytellerResolutionResult,
  type StorytellerResourcePool,
  type SurpriseEventArchetypeId,
} from './systems/dynamicStoryteller';
import {
  DAUGHTER_COLONY_CATALOG,
  EXOPLANET_CATALOG,
  EXOPLANET_IDS,
  OFFWORLD_RESOURCE_LABELS,
  buildOffworldMigrationAiMindDigest,
  createColonySupplyPool,
  createOffworldMigrationState,
  deserializeOffworldMigration,
  evaluateOffworldLaunchReadiness,
  executeOffworldPlanetMigration,
  formatOffworldChronicleDigest,
  formatPlainAlienBlueprintName,
  foundDaughterColony,
  getOffworldMigrationSummary,
  reinforceDaughterColonyDefense,
  serializeOffworldMigration,
  stepOffworldMigrationDaily,
  upgradeDaughterColony,
  type AlienTechLaunchContext,
  type CivilizationEraLabel,
  type ColonySupplyPool,
  type DailyRaidEventRecord,
  type DaughterColonyRecord,
  type DaughterColonySpecialization,
  type DaughterFounderInput,
  type ExecuteOffworldMigrationResult,
  type ExoplanetId,
  type ExoplanetWorldModifiers,
  type FoundDaughterColonyResult,
  type InterstellarLegacyRecord,
  type LaunchVesselMode,
  type ModularStarshipStatus,
  type OffworldAndroidManifestEntry,
  type OffworldChronicleEntry,
  type OffworldFounderManifestEntry,
  type OffworldKnowledgeBookEntry,
  type OffworldLaunchManifest,
  type OffworldLaunchReadiness,
  type OffworldMigrationState,
  type OffworldMigrationSummary,
  type ReinforceDaughterColonyResult,
  type SupplyCostManifest,
  type TributeDeliveryRecord,
  type UpgradeDaughterColonyResult,
} from './systems/offworldMigration';
import {
  assignColonyCleaner,
  computeColonyCivicPride,
  createArchitectCleanerNightlifeState,
  deserializeArchitectCleanerNightlifeState,
  evaluateColonySanitationHealth,
  getPawnNightlifeModifiers,
  hasActiveColonyRaid,
  isEveningLeisureHour,
  isMorningHangoverHour,
  registerColonyFilthEvent,
  scanFilthyColonyZones,
  serializeArchitectCleanerNightlifeState,
  stepColonyCleaningShift,
  stepEveningTavernRevelry,
  type ArchitectCleanerNightlifeState,
  type CleanerAssignmentMode,
  type CleaningShiftResult,
  type EveningTavernRevelryResult,
} from './systems/architectCleanerNightlife';
import {
  COLONY_CREED_LABELS,
  GOVERNMENT_REGIMES,
  createInitialGovernmentCivilWarState,
  deserializeGovernmentCivilWarState,
  resolveCivilWar,
  serializeGovernmentCivilWarState,
  stepPoliticalRegime,
  stepReligiousAndPoliticalConflict,
  type CivilWarResolution,
  type ColonyCreedId,
  type ConflictStageId,
  type GovernmentCivilWarState,
  type GovernmentRegimeId,
  type InternalFaction,
  type PoliticianSnapshot,
  type ResolveCivilWarResult,
} from './systems/governmentCivilWar';
import {
  computeColonyPetBonuses,
  createMayorPetsCivState,
  deserializeMayorPetsCivState,
  getPetPrimarySkillValue,
  serializeMayorPetsCivState,
  stepDaughterColonies,
  stepPetCareAndTraining,
  type CivicLandmarkId,
  type ColonyPetBonuses,
  type MayorPetsCivState,
  type PetSpeciesId,
  type PetTrainerInput,
} from './systems/mayorPetsAndCivDrive';
import {
  MOUNTED_CARAVAN_SPEED_MULTIPLIER,
  MOUNTED_MAP_SPEED_MULTIPLIER,
  countTamedHorses,
  createInitialFrontierTransportState,
  deserializeFrontierTransportState,
  getMountedSpeedMultiplier,
  serializeFrontierTransportState,
  stepHorseHerd,
  stepTransportFleet,
  type FrontierTransportState,
  type TransportModeId,
} from './systems/frontierTransport';
import {
  AI_SCHISM_THRESHOLD_SCORE,
  FORBIDDEN_INVENTION_CATALOG,
  FORBIDDEN_INVENTION_IDS,
  buildEmergentChronicleDigest,
  buildEmergentSituationSummary,
  buildForbiddenInvention,
  createInitialEmergentSandboxState,
  deserializeEmergentSandbox,
  getEmergentColonyModifiers,
  pacifyRogueMachineSchism,
  purchaseBlackMarketOffer,
  registerExiledLeader,
  resolveAiSchismProposal,
  resolveNemesisEncounter,
  serializeEmergentSandbox,
  stepEmergentSandbox,
  type AiSchismDecision,
  type AiSchismResolutionResult,
  type AiSchismStage,
  type AiSchismTelemetry,
  type BlackMarketOffer,
  type BlackMarketPurchaseResult,
  type BuildForbiddenInventionResult,
  type EmergentColonyModifiers,
  type EmergentResourceBag,
  type EmergentSandboxState,
  type ExileCause,
  type ForbiddenInventionId,
  type ForbiddenLabContext,
  type GrandWorldRivalryProfile,
  type NemesisArcKind,
  type NemesisEncounterAction,
  type NemesisEncounterResult,
  type NemesisProstheticId,
  type NemesisScarId,
  type NemesisStatus,
  type PacifyRogueSchismResult,
} from './systems/emergentSandboxEvents';
import {
  FEDERATION_RESOURCE_IDS,
  FEDERATION_SAVE_VERSION,
  SECESSION_LOYALTY_THRESHOLD,
  addFederationMember,
  advanceFederationDay,
  buildFederationAiMindDigest,
  createEmptyStockpile,
  createInitialFederationState,
  deserializeFederationState,
  dispatchTradeConvoy,
  formatFederationChronicleDigest,
  formatManifestPlainEnglish,
  getMemberById,
  holdFederationCouncilVote,
  launchCoalitionRaid,
  resolveSecessionCrisis,
  serializeFederationState,
  type ActionResult,
  type CoalitionRaid,
  type ColonyStockpile,
  type CompactFederationSave,
  type CouncilProposalInput,
  type CouncilVoteRecord,
  type DispatchTradeConvoyInput,
  type FederationAiMindDigest,
  type FederationState,
  type LaunchCoalitionRaidInput,
  type ResolveSecessionInput,
  type ResourceManifest,
  type SecessionCrisis,
  type TradeConvoy,
} from './systems/multiColonyFederation';
import type { UnlockedTechInput } from './systems/deepTechTree';
import {
  AUTODOOR_BLACKOUT_OPEN_SPEED,
  AUTODOOR_POWERED_OPEN_SPEED,
  STRUCTURE_CATALOG,
  STRUCTURES_TEMP_SAVE_VERSION,
  buildStructure,
  buildStructuresTempDigest,
  createInitialStructuresTempState,
  deserializeStructuresTempState,
  evaluateBedComfortAndLinks,
  evaluateFreezerColdChain,
  evaluateRoomComfort,
  getTotalPowerDrawW,
  refuelPassiveCooler,
  registerRoom,
  serializeStructuresTempState,
  setVentOpen,
  tickTemperatureSystem,
  type BedComfortLinkReport,
  type BuildCost,
  type BuildMaterialType,
  type ColdChainStatus,
  type CompactStructuresTempSave,
  type PlacedStructure,
  type QualityTier,
  type RecreationKind,
  type ResourceStockpile,
  type RoomComfortReport,
  type StructureId,
  type StructuresTempDigest,
  type StructuresTempState,
  type TerrainKind,
  type TileCoord,
} from './systems/rimworldStructuresTemp';
import {
  ALLIED_CALL_GOODWILL_COST,
  ALLIED_CALL_SILVER_FEE,
  ALLIED_FACTION_MIN_GOODWILL,
  CHEMFUEL_PER_TILE,
  COMMS_CONSOLE_POWER_W,
  COMMS_ORBITAL_PODS_SAVE_VERSION,
  COMMS_STRUCTURE_CATALOG,
  DEFAULT_ORBITAL_FACTIONS,
  ORBITAL_ITEM_CATALOG,
  ORBITAL_ITEM_IDS,
  ORBITAL_SHIP_ARCHETYPE_SPECS,
  ORBITAL_TRADE_BEACON_POWER_W,
  ORBITAL_TRADE_BEACON_RADIUS,
  POD_LAUNCHER_MAX_FUEL,
  TRANSPORT_POD_MAX_MASS_KG,
  buildCommsOrbitalAiMindDigest,
  buildCommsStructure,
  calculatePodFuelCost,
  callAlliedFaction,
  createInitialCommsOrbitalPodsState,
  deserializeCommsOrbitalPodsState,
  executeOrbitalTrade,
  formatCommsOrbitalChronicleDigest,
  getOrbitalItemPrices,
  getPoweredBeacons,
  getTotalCommsPowerDrawW,
  hailOrbitalShip,
  hasPoweredCommsConsole,
  isShipInOrbit,
  launchTransportPod,
  measureCommsOrbitalPodsSaveBytes,
  refuelPodLauncher,
  serializeCommsOrbitalPodsState,
  tickCommsOrbitalPods,
  verifyOrbitalZeroArbitrage,
  type AlliedCallPurpose,
  type AlliedFactionCallReceipt,
  type AlliedPaymentMethod,
  type BuildCommsStructureResult,
  type CallAlliedFactionResult,
  type ColonyResourceMap,
  type CommsOrbitalAiMindDigest,
  type CommsOrbitalPodsState,
  type CommsStructureId,
  type CompactCommsOrbitalPodsSave,
  type HailOrbitalShipResult,
  type LaunchTransportPodResult,
  type OrbitalFactionStanding,
  type OrbitalItemId,
  type OrbitalShipArchetype,
  type OrbitalTradeQuote,
  type OrbitalTradeReceipt,
  type OrbitalTradeResult,
  type PlacedCommsStructure,
  type PodColonistPassenger,
  type PodMissionKind,
  type PodMissionReceipt,
  type StockpileTile,
} from './systems/commsOrbitalPods';
import {
  ANOMALY_ENTITY_CATALOG,
  ANOMALY_ODYSSEY_SAVE_VERSION,
  ANOMALY_STRUCTURE_CATALOG,
  DARK_RESEARCH_CATALOG,
  GRAVSHIP_MIN_LAUNCH_HULL_PCT,
  GRAVSHIP_MODULE_CATALOG,
  MONOLITH_LEVEL_SPECS,
  ODYSSEY_LANDMARK_CATALOG,
  awakenVoidMonolith,
  buildAnomalyOdysseyAiMindDigest,
  buildContainmentCell,
  buildDarkStudyBench,
  calculateCellContainmentMetrics,
  calculateGravshipFuelCost,
  captureAnomalyEntity,
  createInitialAnomalyOdysseyState,
  deserializeAnomalyOdysseyState,
  formatAnomalyOdysseyChronicleDigest,
  getGravshipSpecs,
  getTotalAnomalyOdysseyPowerDrawW,
  installCellAttachment,
  installOrUpgradeGravshipModule,
  launchGravshipExpedition,
  refuelGravship,
  repairGravshipHull,
  serializeAnomalyOdysseyState,
  studyContainedAnomaly,
  tickAnomalyOdyssey,
  unlockDarkResearchProject,
  type ActionResult as AnomalyOdysseyActionResult,
  type AnomalyEntityId,
  type AnomalyOdysseyAiMindDigest,
  type AnomalyOdysseyState,
  type BuildCellResult,
  type ColonyResourceMap as AnomalyOdysseyResourceMap,
  type DarkResearchProjectId,
  type FrontierResourceKey,
  type GravshipComputedSpecs,
  type GravshipCrewMember,
  type GravshipModuleId,
  type LaunchExpeditionResult,
  type OdysseyLandmarkId,
  type SerializedAnomalyOdysseyStateV1,
  type StudyResult,
} from './systems/anomalyOdysseyFrontier';
import {
  STEWARD_EFFICIENCY_BONUS,
  STEWARD_MANDATE_DURATION_DAYS,
  STEWARD_MAX_BUILDINGS,
  SCHEMER_BRIBE_SILVER_COST,
  SCHEMER_MAX_LOYALTY,
  SCHEMER_MIN_AMBITION,
  buyOffSchemer,
  evaluateStewardMandate,
  exposeSchemerPlot,
  issueStewardMandate,
  onScholarDeathCheckKnowledgeLoss,
  renewStewardMandate,
  stepNobleCourtIntrigue,
  transcribeKnowledgeBook,
  type CoupBribeTarget,
  type KnowledgeBook,
  type KnowledgeBookSource,
  type MortalKnowledgeLossEvent,
  type NoblePsycheState,
  type StewardMandate,
  type StewardMandateEvaluation,
} from './systems/norlandCourtCombat';
import {
  BIOTECH_MECH_SPECS,
  MAX_COLONY_HELPER_MECHS,
  getMechanizedFarmingOutput,
  startMechGestation,
  stepMechGestation,
  type ActiveHelperMech,
  type BiotechHelperMech,
  type MechGestationJob,
} from './systems/architecturalEvolution';
import {
  ENEMY_MORTAR_SHELL_INTERVAL_SEC,
  STRATEGIC_RAID_ARCHETYPE_CATALOG,
  STRATEGIC_SIEGE_SAVE_VERSION,
  analyzeColonyWeaknesses,
  assaultSiegeCamp,
  buildStrategicSiegeAiMindDigest,
  createInitialStrategicSiegeState,
  deserializeStrategicSiegeState,
  formatStrategicSiegeChronicleDigest,
  getUnlockedRaidArchetypes,
  isRaidArchetypeUnlocked,
  launchStrategicRaid,
  mixSiegeSeed,
  resolveColonyCounterBattery,
  serializeStrategicSiegeState,
  stepStrategicSiegeAi,
  type ActiveStrategicRaid,
  type AssaultSiegeCampResult,
  type ColonyInteriorTarget,
  type ColonyPerimeterWall,
  type ColonyShieldBeltWearer,
  type ColonyTacticalSnapshot,
  type ColonyTurretSensor,
  type ColonyWeaknessAnalysis,
  type CounterBatteryResult,
  type SiegeCampStatus,
  type SiegeFlank,
  type SiegeShellKind,
  type StrategicRaidArchetypeId,
  type StrategicRaidPhase,
  type StrategicSiegeAiMindDigest,
  type StrategicSiegeState,
  type StrategicSiegeStepResult,
  type WallMaterialKind,
} from './systems/strategicSiegeAi';
import {
  MEMOIR_KIND_LABELS,
  TOWN_FESTIVAL_CATALOG,
  TOWN_FESTIVAL_IDS,
  TOWN_FESTIVAL_RESOURCE_LABELS,
  TOWN_SEASON_LABELS,
  buildLivingTownAiMindDigest,
  canHostTownFestival,
  createLivingTownMemoirsState,
  createTownFestivalSupplyPool,
  deserializeLivingTownMemoirs,
  formatTownChronicleDigest,
  getColonistBiography,
  getLivingTownMemoirsSummary,
  hostTownFestival,
  listLivingMemoirs,
  listMemorialHallEpitaphs,
  recordColonistMemoirMilestone,
  serializeLivingTownMemoirs,
  stepTownFestivalsDaily,
  type ActiveTownFestival,
  type ColonistBiographyView,
  type FestivalParticipantInput,
  type FestivalPreflightCheck,
  type HostTownFestivalResult,
  type LivingTownMemoirsState,
  type LivingTownMemoirsSummary,
  type MemoirMilestoneKind,
  type MemorialHallEpitaph,
  type SeasonalFestivalId,
  type TownFestivalId,
  type TownFestivalSupplyPool,
  type TownSeasonType,
} from './systems/livingTownMemoirs';
import {
  DIPLOMATIC_STANCE_LABELS as RIVAL_DIPLOMATIC_STANCE_LABELS,
  GEOPOLITICS_RESOURCE_LABELS,
  RIVAL_EMPIRE_CATALOG,
  buildRivalGeopoliticsAiMindDigest,
  convenePeaceSummit,
  createGeopoliticsSupplyPool,
  createRivalGeopoliticsState,
  deserializeRivalGeopolitics,
  dispatchCounterMissionary,
  forgeCounterCoalition,
  formatRivalGeopoliticsChronicleDigest,
  getRivalGeopoliticsSummary,
  recordCrusadeRaidOutcome,
  resolveCrusadeUltimatum,
  serializeRivalGeopolitics,
  stepRivalGeopoliticsDaily,
  type ActiveCrusadeRaidAlert,
  type CrusadeUltimatum,
  type CrusadeUltimatumChoice,
  type GeopoliticalBlocSummary,
  type GeopoliticsActionResult,
  type GeopoliticsDailyEvent,
  type GeopoliticsSupplyPool,
  type IdeoligionMissionaryWave,
  type MissionaryResponseMode,
  type RivalEmpireId,
  type RivalEmpireSummaryCard,
  type RivalGeopoliticsState,
  type RivalGeopoliticsSummary,
  type SupplyCostManifest as RivalSupplyCostManifest,
} from './systems/rivalGeopolitics';
import {
  BIONIC_IMPLANT_CATALOG,
  BIONIC_IMPLANT_IDS,
  CRAFT_CATEGORY_LABELS,
  CRAFT_ITEM_CATEGORIES,
  DISEASE_CATALOG,
  DISEASE_IDS,
  MEDICINE_CATALOG,
  MEDICINE_TIERS,
  QUALITY_TIER_CATALOG,
  QUALITY_TIERS,
  computeImmunityGainFactor,
  computeQualityMarketValue,
  computeSurgerySuccessChance,
  createMedicalSupplyPool,
  createRimworldMedicalQualityState,
  createSurgerySupplyPool,
  deserializeMedicalQualityFromSave,
  getColonistBionicBonuses,
  getColonistMedicalDebuffs,
  getMedicalQualityDigest,
  getMedicalQualitySaveBytes,
  performBionicSurgery,
  rollCraftQualityWithEngraving,
  serializeMedicalQualityForSave,
  stepMedicalQualityDaily,
  tendColonistDisease,
  triggerDiseaseOutbreak,
  type ActiveDiseaseCase,
  type ArtEngraving,
  type BionicImplantId,
  type BionicStatBonuses,
  type BionicSurgeryResult,
  type ColonistBionicRecord,
  type ColonistCareContext,
  type CraftItemCategory,
  type CraftQualityRollResult,
  type CraftQualityTier,
  type CraftedMasterworkRecord,
  type DiseaseFatalityRecord,
  type DiseaseId,
  type MedicalQualityDigest,
  type MedicalQualityStats,
  type MedicineTier,
  type RimworldMedicalQualityState,
  type SurgeryOutcomeKind,
  type SurgeryResourceCost,
  type TendDiseaseResult,
} from './systems/rimworldMedicalQuality';
import {
  CATHARSIS_MOOD_BONUS,
  INSPIRATION_CATALOG,
  INSPIRATION_IDS,
  JOY_KIND_CATALOG,
  JOY_KINDS,
  MENTAL_BREAK_CATALOG,
  MENTAL_BREAK_IDS,
  ROOM_IMPRESSIVENESS_CATALOG,
  ROOM_ROLE_LABELS,
  ROOM_ROLES,
  calculateRoomImpressiveness,
  computeJoyToleranceMultiplier,
  computeJoyVarietyMoodDelta,
  consumeColonistInspiration,
  createRimworldMoodMentalState,
  deserializeMoodMentalFromSave,
  deterministicUnitFloat,
  getJoyFreshnessLabel,
  getMoodMentalDigest,
  getMoodMentalSaveBytes,
  recordColonistJoyActivity,
  registerColonyRoom,
  serializeMoodMentalForSave,
  stepMoodMentalDaily,
  type ActiveCatharsis,
  type ActiveInspiration,
  type ActiveMentalBreak,
  type ColonistDailyMoodInput,
  type ColonistMoodMentalRecord,
  type ColonyStructureTarget,
  type ConsumeInspirationResult,
  type InspirationId,
  type JoyFreshnessLabel,
  type JoyKind,
  type MentalBreakId,
  type MentalBreakSeverity,
  type MoodMentalDailyReport,
  type MoodMentalDigest,
  type RimworldMoodMentalState,
  type RoomEvaluationInput,
  type RoomImpressivenessReport,
  type RoomImpressivenessTier,
  type RoomRole,
  type TrackedColonyRoom,
} from './systems/rimworldMoodMental';

// ============================================================================
// Public Snapshot Types (Read-Only UI View Model)
// ============================================================================

export type SettlementDisplayTier = 'Camp' | 'Homestead' | 'Town' | 'Frontier Power';

export interface LiveRuntimeCueSummary {
  id: string;
  category: string;
  headline: string;
  subline: string;
  actionHint: string;
  focusX?: number;
  focusY?: number;
  actorId?: string;
}

export interface LiveForecastSummary {
  daysOfFoodLeft: number;
  mealsPerDay: number;
  effectiveMeals: number;
  woodStock: number;
  woodPerDayEstimate: number;
  powerGeneratedW: number;
  powerDemandW: number;
  powerNetW: number;
  batteryChargeWh: number;
  powered: boolean;
  haulAvgOneWayTiles: number;
  haulExceedsThreshold: boolean;
  coldRisk: ColdRiskLevel;
  summaryLine: string;
}

export interface LiveEndingBranchReadiness {
  branch: 'stay_and_endure' | 'migrate_frontier' | 'leave_world_orbit';
  label: string;
  ready: boolean;
  score: number;
  summary: string;
}

export interface LiveEndingReadinessSummary {
  stayAndProsper: LiveEndingBranchReadiness;
  migrateFrontier: LiveEndingBranchReadiness;
  leaveOrbit: LiveEndingBranchReadiness;
  highestScoreBranch: 'stay_and_endure' | 'migrate_frontier' | 'leave_world_orbit';
}

export interface LiveThermalSummary {
  coldCellarActive: boolean;
  storageRoomTemp: number;
  storageLabel: string;
  shelfLifeMultiplier: number;
  enclosedRoomsTracked: number;
}

export interface LiveFamilySummary {
  totalFamilies: number;
  highestGeneration: number;
  gen2Count: number;
  mentorshipCount: number;
  heirloomCount: number;
  latestHeirloomName: string | null;
  headline: string;
}

export interface LiveRaiderCommanderSummary {
  lastTactic: RaiderCommanderTactic | null;
  lastPrimaryFlank: CardinalFlank | null;
  lastFeintFlank: CardinalFlank | null;
  woundedRecoveredTotal: number;
  parleysIssued: number;
  historyCount: number;
}

export interface LiveColonyRuntimeSnapshot {
  day: number;
  gameTime: number;
  settlementTier: {
    tier: SettlementDisplayTier;
    tierId: SettlementTierId;
    civicLabel: string;
    nextTierLabel: string | null;
    nextTierProgress: number;
    unlockedFacilities: number;
    summary: string;
  };
  activeCue: LiveRuntimeCueSummary | null;
  forecastSummary: LiveForecastSummary;
  activeStoriesCount: number;
  recentCivicHighlights: string[];
  worldHistorySummary: string;
  endingReadiness: LiveEndingReadinessSummary;
  thermalSummary: LiveThermalSummary;
  storyletSummary: StoryletDirectorSummary;
  familySummary: LiveFamilySummary;
  raiderCommanderSummary: LiveRaiderCommanderSummary;
}

// ============================================================================
// WeakMap Clock & Internal Module Augmentation Accessors
// ============================================================================

const COARSE_INTERVAL_SEC = 20;
const BEAT_COOLDOWN_SEC = 25;
export const LIVE_CAMP_NEWS_CAP = 24;
export const SEASONAL_FAIR_SILVER_COST = 10;

export interface LivingExpansionStorage {
  version: 1;
  lastExpansionDay: number;
  /** Compact serialized AiMindStreamState payload object (strictly < 3 KB in saves). */
  aiMind?: unknown;
  /** Compact seed + delta GrandWorldMap save (strictly < 3 KB in saves). */
  grandWorld?: CompactGrandWorldSave;
  /** Compact map of adult colonistId -> ProfessionId. */
  professionsByColonist?: Record<string, ProfessionId>;
  /** Compact DomesticEconomyState (Norland wages, prices, wallets, saturation). */
  domesticEconomy?: DomesticEconomyState;
  /** Compact IdeoligionFaithState (creeds, specialist roles, Matriarch prophecies). */
  ideoligion?: IdeoligionFaithState;
  /** Compact active TacticalAssaultState (< 4 KB), omitted when no raid is active. */
  offensiveAssault?: SerializedTacticalAssault;
  /** Compact Multi-Colony Echo Federation save (strictly Day 10+ or explicitly activated). */
  federation?: CompactFederationSave;
  /** Compact Structures, Furniture, Temperature & Recreation save (strictly Day 8+ or explicitly activated). */
  structuresTemp?: CompactStructuresTempSave;
  /** Compact Comms Console, Orbital Trade & Transport Pods save (strictly Day 10+ or explicitly activated). */
  commsOrbital?: CompactCommsOrbitalPodsSave;
  /** Compact Anomaly (Void Monolith/Containment) & Odyssey (Gravship) save (strictly Day 12+ or explicitly activated). */
  anomalyOdyssey?: SerializedAnomalyOdysseyStateV1;
  /** Compact Norland Court (Noble Stewards, Schemers, Knowledge Books) & Biotech Helper Mechs save (strictly Day 10+ or explicitly activated, < 2.5 KB). */
  norlandCourt?: CompactNorlandCourtSave;
  /** Compact Strategic Siege AI save (strictly Day 5+ or explicitly activated, < 2.5 KB). */
  strategicSiege?: CompactStrategicSiegeSave;
  /** Compact Multi-District City Quarters save (strictly Day 14+, < 1.5 KB). */
  cityQuarters?: CompactLiveCityQuartersSave;
  /** Compact Live Dynasty (Marriages/Children/Schooling) & Colony Innovation save (strictly Day 12+, < 1.2 KB). */
  dynastyInnov?: CompactLiveDynastyInnovSave;
  /** Compact Live Maritime Galleons, Viking Sea-Raiders & Norland Market Shocks save (strictly Day 10+, < 1.2 KB). */
  maritimePolitics?: CompactLiveMaritimePoliticsSave;
  /** Compact Live Alien Salvage, Xeno-Decoding Lab & Ascension save (strictly Day 10+, < 1.2 KB). */
  alienAscension?: CompactLiveAlienAscensionSave;
  /** Compact Live Dynamic Storyteller & Surprise Events save (strictly Day 4+, < 1.2 KB). */
  storyteller?: CompactLiveDynamicStorytellerSave;
  /** Compact Live Frontier Daughter Colonies & Off-World Planet Migration save (strictly Day 12+, < 1.4 KB). */
  offworld?: CompactLiveOffworldSave;
  /** Compact active Exoplanet profile (< 450 B, strictly absent on World #1 homeworld). */
  activeExoplanet?: ActiveExoplanetRecord;
  /** Compact Wave 51 daily Exoplanet modifier cursor & Crimson Frontier valor tracking (< 90 B, strictly absent on World #1). */
  exoplanetRuntime?: CompactLiveExoplanetRuntimeSave;
  /** Compact carried Alien Tech lineage record written on New-World Exoplanet landing. */
  alienTech?: Record<string, unknown>;
  /** Compact Exoplanet carryover manifest (decoded blueprints / heirlooms) from prior worlds. */
  exoplanetCarryover?: Record<string, unknown>;
  /** Compact Live Living Town Festivals & Colonist Memoirs save (strictly Day 8+, < 1.4 KB normal / < 2.0 KB max). */
  townMemoirs?: CompactLiveTownMemoirsSave;
  /** Compact Live Rival Empire Geopolitics, Crusades & Peace Summits save (strictly Day 14+, < 1.4 KB normal / < 2.0 KB max). */
  rivalGeopolitics?: CompactLiveRivalGeopoliticsSave;
  /** Compact Live RimWorld Disease/Immunity, Bionic Surgery & 7-Tier Quality save (strictly Day 8+, <= 900 B). */
  rimworldMedQual?: CompactLiveRimworldMedQualSave;
  /** Compact Live RimWorld Mood, Mental Breaks/Catharsis, Joy Variety, Room Impressiveness & Inspirations save (strictly Day 8+, <= 900 B). */
  rimworldMoodMental?: CompactLiveRimworldMoodMentalSave;
}

export interface CompactWave32LifeSave {
  v: 1;
  /** Last integer day on which Wave 32 daily life systems stepped. */
  d: number;
  /** Last quantized hour key (day * 24 + floor(hour)) on which evening nightlife / hangover stepped. */
  nh: number;
  /** Last quantized hour key on which post-raid cleaner sweep stepped. */
  ch: number;
  /** Compact serialized ArchitectCleanerNightlifeState (pruned strictly < 1 KB). */
  acn?: string;
  /** Compact serialized GovernmentCivilWarState (pruned strictly < 1 KB). */
  gov?: string;
  /** Compact serialized MayorPetsCivState (pruned strictly < 1 KB). */
  mp?: string;
  /** Compact serialized FrontierTransportState (pruned strictly < 1 KB). */
  ft?: string;
}

export interface LiveRegimeAndCivilWarSummary {
  regimeId: GovernmentRegimeId;
  regimeName: string;
  rulerPawnId: string | null;
  rulerName: string | null;
  rulerTitle: string;
  dictatorshipDrift: number;
  publicLegitimacy: number;
  emergencyPowersActive: boolean;
  taxOrRationPolicy: string;
  officialCreedId: ColonyCreedId;
  officialCreedLabel: string;
  activeDecreesCount: number;
  undergroundOppositionStrength: number;
  factionsCount: number;
  sectarianClashActive: boolean;
  conflictStage: ConflictStageId;
  conflictTension: number;
  civilWarActive: boolean;
  civilWar: {
    id: string;
    cause: 'religious_schism' | 'anti_dictatorship_revolt' | 'combined_crisis';
    stage: ConflictStageId;
    tension: number;
    rebelLeaderName: string;
    incumbentFactionId: string;
    rebelFactionId: string;
    resolved: boolean;
    resolution: CivilWarResolution | null;
    summary: string;
  } | null;
  exiledLeadersCount: number;
  availableResolutions: readonly CivilWarResolution[];
  headline: string;
}

export interface LivePetsAndMayorSummary {
  mayorId: string | null;
  mayorName: string | null;
  legitimacy: number;
  coupDrift: number;
  councilSessionsHeld: number;
  builtLandmarks: CivicLandmarkId[];
  weddingsCount: number;
  daughterColoniesCount: number;
  activeDispatchesCount: number;
  livingPetCount: number;
  totalPetsCount: number;
  activeGriefCount: number;
  bonuses: ColonyPetBonuses;
  pets: Array<{
    id: string;
    name: string;
    species: PetSpeciesId;
    bondedMasterId: string | null;
    bondedMasterName: string | null;
    alive: boolean;
    fedToday: boolean;
    hp: number;
    maxHp: number;
    primarySkill: number;
  }>;
  headline: string;
}

export interface LiveFrontierTransportSummary {
  fishingPierBuilt: boolean;
  fishingPierCondition: number;
  totalFreshFish: number;
  totalPearlTrinkets: number;
  totalPearlSilver: number;
  totalHorses: number;
  tamedHorses: number;
  wildHorses: number;
  mountedRidersCount: number;
  mountedMapSpeedMultiplier: number;
  mountedCaravanSpeedMultiplier: number;
  fleetSize: number;
  inTransitCount: number;
  completedExpeditions: number;
  totalCargoDeliveredKg: number;
  vehicles: Array<{
    id: string;
    modeId: TransportModeId;
    name: string;
    durability: number;
    inTransit: boolean;
    destinationLabel: string | null;
    daysRemaining: number;
  }>;
  headline: string;
}

export interface LiveNightlifeAndCleanerSummary {
  architectName: string | null;
  cleanerName: string | null;
  cleanerMode: CleanerAssignmentMode;
  isEveningWindow: boolean;
  isMorningHangoverWindow: boolean;
  aleServings: number;
  totalAleConsumed: number;
  totalMealsConsumed: number;
  activeNightlifeCount: number;
  tipsyCount: number;
  hungoverCount: number;
  activeParticipantNames: string[];
  totalTilesScrubbed: number;
  totalFilthRemoved: number;
  hotspotCount: number;
  cleanlinessScore: number;
  isSpotless: boolean;
  infectionRiskPct: number;
  foodPoisonRiskPct: number;
  civicPrideScore: number;
  civicPrideMoodBonus: number;
  pavedWoodTiles: number;
  pavedStoneTiles: number;
  recentChronicleLines: string[];
  recentBanterLines: string[];
  headline: string;
}

export interface CompactWave33EmergentSave {
  v: 1;
  /** Last integer day on which Wave 33 Emergent Sandbox stepped (strictly Day 10+). */
  d: number;
  /** Compact serialized EmergentSandboxState (pruned strictly < 2.4 KB). */
  es: string;
  /** Black-market neural chips acquired (contributes to AI Schism awakening). */
  nc?: number;
}

export interface LiveEmergentSandboxSummary {
  day: number;
  active: boolean;
  aiSchism: {
    stage: AiSchismStage;
    awakeningScore: number;
    thresholdScore: number;
    proposalSpokesperson: string;
    debateTension: number;
    sabotagedMachineCount: number;
    pactSignedDay: number | null;
    schismPacifiedDay: number | null;
    singularityFollowers: number;
    neuralAiChipCount: number;
    awaitingDecision: boolean;
  };
  forbiddenLab: {
    discoveredIds: ForbiddenInventionId[];
    builtIds: ForbiddenInventionId[];
    activeInventions: Array<{
      id: ForbiddenInventionId;
      name: string;
      tagline: string;
      prosText: string;
      consText: string;
      builtDay: number;
      active: boolean;
    }>;
    catalogCount: number;
    lastBreakthroughDay: number;
    researchPointsAvailable: number;
  };
  nemeses: {
    exiledAbroadCount: number;
    returnedActiveCount: number;
    resolvedCount: number;
    rivals: Array<{
      id: string;
      name: string;
      formerRole: string;
      cause: ExileCause;
      exileDay: number;
      returnDay: number;
      status: NemesisStatus;
      arcKind: NemesisArcKind;
      prosthetics: NemesisProstheticId[];
      scars: NemesisScarId[];
      rivalryProfile: GrandWorldRivalryProfile | null;
      storyNote: string;
    }>;
  };
  blackMarket: {
    coveName: string;
    smugglingHeat: number;
    lastRefreshDay: number;
    totalDealsClosed: number;
    totalDiscoveries: number;
    openOffersCount: number;
    offers: BlackMarketOffer[];
  };
  modifiers: EmergentColonyModifiers;
  recentChronicleLines: string[];
  situationSummary: string;
  headline: string;
}

type BridgeAugmentedState = GameState & {
  signatureStories16?: SignatureStories16State;
  everydayBonds16?: EverydayBonds16State;
  civicPolitics16?: CivicPolitics16State;
  societyLegacy16?: SocietyLegacy16State;
  civicSystems14?: CivicSystems14State;
  tacticalMedicine17?: TacticalMedicine17State;
  geopoliticsLegacy17?: GeopoliticsLegacy17State;
  transportOrbit17?: TransportAndOrbit17State;
  livingExpansion?: LivingExpansionStorage;
  wave32Life?: CompactWave32LifeSave;
  wave33Emergent?: CompactWave33EmergentSave;
  wave35Federation?: CompactFederationSave;
  wave36StructuresTemp?: CompactStructuresTempSave;
  wave37CommsOrbital?: CompactCommsOrbitalPodsSave;
  wave38AnomalyOdyssey?: SerializedAnomalyOdysseyStateV1;
  wave39NorlandCourt?: CompactNorlandCourtSave;
  wave41StrategicSiege?: CompactStrategicSiegeSave;
  wave42CityQuarters?: CompactLiveCityQuartersSave;
  wave43DynastyInnov?: CompactLiveDynastyInnovSave;
  wave45MaritimePolitics?: CompactLiveMaritimePoliticsSave;
  wave46AlienAscension?: CompactLiveAlienAscensionSave;
  wave47Storyteller?: CompactLiveDynamicStorytellerSave;
  wave50Offworld?: CompactLiveOffworldSave;
};

export interface AutopilotGuildContractResult {
  fulfilled: boolean;
  reason:
    | 'fulfilled'
    | 'not_hands_free'
    | 'too_early'
    | 'already_fulfilled_today'
    | 'emergency'
    | 'no_eligible_contract'
    | 'game_ended';
  contractId?: string;
  itemKey?: ArtisanContractItemKey;
  quantityDeducted: number;
  silverPaid: number;
  trustGain: number;
}

export interface AutopilotCultureAndRelicsResult {
  traditionAdopted: ColonyTraditionId | null;
  traditionReason:
    | 'adopted'
    | 'not_hands_free'
    | 'too_early'
    | 'already_adopted_today'
    | 'emergency'
    | 'critical_food'
    | 'pending_weapon_orders'
    | 'no_eligible_tradition'
    | 'game_ended';
  relicInstalled: FrontierRelicId | null;
  relicReason:
    | 'installed'
    | 'not_hands_free'
    | 'too_early'
    | 'already_installed_today'
    | 'emergency'
    | 'critical_food'
    | 'pending_weapon_orders'
    | 'insufficient_buffer'
    | 'no_pending_relic'
    | 'game_ended';
  steelSpent: number;
  stoneSpent: number;
}

export interface AutopilotSeasonalFairResult {
  hosted: boolean;
  reason:
    | 'hosted'
    | 'not_hands_free'
    | 'not_seasonal_transition'
    | 'already_hosted_today'
    | 'emergency'
    | 'no_social_venue'
    | 'insufficient_meals'
    | 'insufficient_silver'
    | 'cooldown'
    | 'ineligible'
    | 'game_ended';
  festivalKind?: ColonyFestivalKind;
  festivalTitle?: string;
  mealsSpent: number;
  silverSpent: number;
}

export interface AutopilotLeaderTradeItem {
  offerId: string;
  side: 'buy' | 'sell';
  resource: ExtendedResourceType;
  quantity: number;
  silverDelta: number;
}

export interface AutopilotLeaderTradeResult {
  traded: boolean;
  reason:
    | 'traded'
    | 'not_hands_free'
    | 'no_trader'
    | 'already_traded_visit'
    | 'emergency'
    | 'no_eligible_trade'
    | 'game_ended';
  visitKey?: string;
  trades: AutopilotLeaderTradeItem[];
  netSilverDelta: number;
  summary?: string;
}

export interface AutopilotDiplomacyResult {
  action: 'none' | 'allied_aid' | 'diplomatic_gift';
  reason:
    | 'allied_aid_dispatched'
    | 'diplomatic_gift_sent'
    | 'game_ended'
    | 'not_autopilot'
    | 'care_trader_active'
    | 'cooldown'
    | 'no_eligible_action';
  factionId?: FactionId;
  factionName?: string;
  silverSpent: number;
  goodwillDelta: number;
  spawnedRangerIds: string[];
}

export interface LiveRanchAndCaptivesStepResult {
  dailyHusbandryStepped: boolean;
  harvestedRawFood: number;
  convertedCloth: number;
  autopilotAction: 'none' | 'bought_livestock' | 'tended_livestock';
  purchasedSpecies?: PurchasableLivestockSpecies;
  silverSpent: number;
  captivesCaptured: string[];
  captivesCared: string[];
  captivesResolved: Array<{
    pawnId: string;
    option: CaptiveNegotiationOption;
    silverGained?: number;
    goodwillDelta?: number;
  }>;
}

interface BridgeRuntimeClock {
  lastTickSim: number;
  lastCoarseSim: number;
  lastDailyBoundaryDay: number;
  lastAutoContractDay: number;
  lastAutoTraditionDay: number;
  lastAutoRelicDay: number;
  lastAutoFairDay: number;
  lastAutoDiplomacyGiftDay: number;
  lastAutoLivestockDay: number;
  lastAutoLivestockTendDay: number;
  lastCaptiveIntegrationDay: number;
  lastCaptiveCareDayById: Map<string, number>;
  tradedCaravanVisitKeys: Set<string>;
  lastObservedWeatherKey: string;
  lastDeerBushGrowth: number;
  deerBushObservedKey: string;
  lastMealsCooked: number;
  seenExiledKeys: Set<string>;
  seenDeadPawnIds: Set<string>;
  seenRaiderFlankKeys: Set<string>;
  lastPlannedRaidKey: string;
  lastMoraleRetreatKey: string;
  activeRaidMemberIds: Set<string>;
  lastBedContentionDay: number;
  lastRexCareDay: number;
  lastSariStepDay: number;
  lastBeatSim: number;
  lastTierId: SettlementTierId;
  lastSettlementReport: SettlementProgressionReport | null;
  lastHaulAudit: HaulLogisticsAudit | null;
  lastStewardRepairSig: string;
  lastCouncilSim: number;
  lastCouncilSig: string;
  lastCouncilRaidSignal: boolean;
  lastRaidsDefeatedObserved: number;
  wasRaidActiveForCleaner: boolean;
  lastMajorRaidSalvageRaidsObserved: number;
  lastMajorRaidSalvageRaidersObserved: number;
  lastMajorRaidSalvageWaveRaiderIds: Set<string>;
  lastStrategicSiegeBucket: number;
  lastCityQuartersBucket: number;
  lastDynastyInnovBucket: number;
  lastDynastyChildQuarterBucket: number;
}

const runtimeClocks = new WeakMap<GameState, BridgeRuntimeClock>();

function getOrCreateClock(s: GameState): BridgeRuntimeClock {
  const existing = runtimeClocks.get(s);
  if (existing) return existing;

  const aug = s as BridgeAugmentedState;
  const seenDead = new Set<string>();
  for (const p of s.pawns) {
    if (p.faction === 'colony' && p.dead) seenDead.add(p.id);
  }
  for (const g of aug.civicPolitics16?.griefRecords ?? []) {
    seenDead.add(g.deceasedId);
  }

  const seenExiled = new Set<string>();
  for (const r of aug.signatureStories16?.rejectedTravelers ?? []) {
    seenExiled.add(`${r.name}|${r.rejectedDay}`);
  }

  const seenFlanks = new Set<string>();
  if (aug.tacticalMedicine17?.flankMemory) {
    for (const flank of ['N', 'S', 'E', 'W'] as const) {
      for (const h of aug.tacticalMedicine17.flankMemory[flank]?.history ?? []) {
        seenFlanks.add(`${h.day}:${flank}`);
      }
    }
  }

  const clock: BridgeRuntimeClock = {
    lastTickSim: -1,
    lastCoarseSim: -Infinity,
    lastDailyBoundaryDay: 0,
    lastAutoContractDay: 0,
    lastAutoTraditionDay: 0,
    lastAutoRelicDay: 0,
    lastAutoFairDay: 0,
    lastAutoDiplomacyGiftDay: 0,
    lastAutoLivestockDay: 0,
    lastAutoLivestockTendDay: 0,
    lastCaptiveIntegrationDay: 0,
    lastCaptiveCareDayById: new Map<string, number>(),
    tradedCaravanVisitKeys: new Set<string>(),
    lastObservedWeatherKey: '',
    lastDeerBushGrowth: 0,
    deerBushObservedKey: '',
    lastMealsCooked: s.stats?.mealsCooked ?? 0,
    seenExiledKeys: seenExiled,
    seenDeadPawnIds: seenDead,
    seenRaiderFlankKeys: seenFlanks,
    lastPlannedRaidKey: '',
    lastMoraleRetreatKey: '',
    activeRaidMemberIds: new Set<string>(),
    lastBedContentionDay: 0,
    lastRexCareDay: 0,
    lastSariStepDay: 0,
    lastBeatSim: -Infinity,
    lastTierId: 'camp',
    lastSettlementReport: null,
    lastHaulAudit: null,
    lastStewardRepairSig: '',
    lastCouncilSim: -Infinity,
    lastCouncilSig: '',
    lastCouncilRaidSignal: false,
    lastRaidsDefeatedObserved: Math.max(0, Math.floor(s.raidsDefeated ?? 0)),
    wasRaidActiveForCleaner: hasActiveColonyRaid(s),
    lastMajorRaidSalvageRaidsObserved: Math.max(0, Math.floor(s.raidsDefeated ?? 0)),
    lastMajorRaidSalvageRaidersObserved: Math.max(0, Math.floor(s.stats?.raidersDefeated ?? 0)),
    lastMajorRaidSalvageWaveRaiderIds: new Set<string>(),
    lastStrategicSiegeBucket: -Infinity,
    lastCityQuartersBucket: -Infinity,
    lastDynastyInnovBucket: -Infinity,
    lastDynastyChildQuarterBucket: -Infinity,
  };
  runtimeClocks.set(s, clock);
  return clock;
}

// ============================================================================
// Pure Utility Helpers (Zero RNG, Zero Fake Resources)
// ============================================================================

function hashStringSeed(text: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1337;
}

function deriveWorldSeed(s: GameState): number {
  if (typeof s.mapSeed === 'number' && Number.isFinite(s.mapSeed) && s.mapSeed !== 0) {
    return (Math.floor(Math.abs(s.mapSeed)) >>> 0) || 1;
  }
  return hashStringSeed(`${s.colonyName || 'New Horizon'}:${s.biome}`);
}

function mapDisplayTier(tierId: SettlementTierId): SettlementDisplayTier {
  switch (tierId) {
    case 'regional_network':
      return 'Frontier Power';
    case 'civic_town':
      return 'Town';
    case 'powered_settlement':
    case 'productive_village':
      return 'Homestead';
    case 'camp':
    default:
      return 'Camp';
  }
}

function getLivingAtCampColonists(s: GameState): Pawn[] {
  return s.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
}

function trimLiveCampNews(s: GameState): void {
  if (s.campNews && s.campNews.entries.length > LIVE_CAMP_NEWS_CAP) {
    s.campNews.entries.length = LIVE_CAMP_NEWS_CAP;
  }
}

function surfaceBridgeBeat(
  s: GameState,
  clock: BridgeRuntimeClock,
  opts: {
    actor: Pawn;
    other?: Pawn;
    category: NewsCategory;
    title: string;
    text: string;
    plan: string;
    force?: boolean;
  }
): void {
  if (!opts.force && s.gameTime - clock.lastBeatSim < BEAT_COOLDOWN_SEC) return;
  clock.lastBeatSim = s.gameTime;
  announce(s, {
    actor: opts.actor,
    other: opts.other,
    category: opts.category,
    title: opts.title,
    text: opts.text,
    plan: opts.plan,
  });
  trimLiveCampNews(s);
  if (opts.force) {
    emitLiving(s, {
      kind: 'fact',
      actor: opts.actor.id,
      other: opts.other?.id,
      plan: opts.plan,
      text: opts.text,
      x: opts.actor.x,
      y: opts.actor.y,
      knownBy: opts.other ? [opts.actor.id, opts.other.id] : [opts.actor.id],
    });
  }
}

function countShelteredBedsAndFreeBeds(s: GameState): {
  totalBeds: number;
  shelteredBeds: number;
  freeBeds: Tile[];
} {
  const idx = getColonyIndex(s);
  const beds = [
    ...(idx.structureTiles.bed ?? []),
    ...(idx.structureTiles.med_bed ?? []),
  ].filter((t) => Boolean(t.structure && t.structure.hp > 0 && !t.fire));

  let shelteredBeds = 0;
  const freeBeds: Tile[] = [];
  for (const t of beds) {
    if (isTileEnclosed(s, t.x, t.y)) shelteredBeds += 1;
    const claimedBy = t.structure?.claimedBy;
    if (!claimedBy) {
      freeBeds.push(t);
    } else {
      const owner = s.pawns.find((p) => p.id === claimedBy);
      if (!owner || owner.dead || !isAtCamp(owner)) {
        freeBeds.push(t);
      }
    }
  }
  return { totalBeds: beds.length, shelteredBeds, freeBeds };
}

const FLANK_LABELS: Record<CardinalFlank, string> = {
  N: 'North',
  S: 'South',
  E: 'East',
  W: 'West',
};

function detectCardinalFlank(
  raiderX: number,
  raiderY: number,
  centerX: number,
  centerY: number
): CardinalFlank {
  const dx = raiderX - centerX;
  const dy = raiderY - centerY;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'E' : 'W';
  }
  return dy >= 0 ? 'S' : 'N';
}

function formatCommanderTacticTitle(tactic: RaiderCommanderTactic): string {
  switch (tactic) {
    case 'feint_and_flank':
      return 'Raider Feint & Flank';
    case 'rally_and_recover_wounded':
      return 'Raider Wounded Rally';
    case 'parley_demand':
      return 'Raider Parley Warning';
    case 'probe_weak_flank':
    default:
      return 'Raider Flank Probe';
  }
}

// ============================================================================
// Subsystem Observers & Drivers
// ============================================================================

function stepSignatureStoriesLive(s: GameState, clock: BridgeRuntimeClock): void {
  const stories = getSignatureStories16State(s);

  // 1. Weather history observation (RF-052) — deduplicated per (day, hour, weather)
  const weatherKey = `${s.day}:${Math.floor(s.hour)}:${s.weather.type}`;
  if (weatherKey !== clock.lastObservedWeatherKey) {
    clock.lastObservedWeatherKey = weatherKey;
    recordWeatherObservation(s);
    if (stories.weatherHistory.length > 4) {
      stories.weatherHistory.splice(0, stories.weatherHistory.length - 4);
    }
  }

  // 2. Real deer-shelter bush harvest & shared meal provenance (RF-053, zero fake resources)
  const ds = s.deerShelter;
  if (ds && ds.stage === 'found') {
    const bx = Math.floor(ds.targetX);
    const by = Math.floor(ds.targetY);
    const bushKey = `${bx},${by}`;
    const bushTile = s.tiles[by]?.[bx];
    const campCrew = getLivingAtCampColonists(s);

    if (clock.deerBushObservedKey !== bushKey) {
      clock.deerBushObservedKey = bushKey;
      const observerId =
        s.pawns.find((p) => p.id === ds.ownerId && !p.dead)?.id ?? campCrew[0]?.id;
      if (observerId) {
        observeDeerShelterBush(s, observerId, bx, by);
      }
      clock.lastDeerBushGrowth = bushTile?.natural === 'berry_bush' ? bushTile.cropGrowth : 0;
    } else if (bushTile && bushTile.natural === 'berry_bush') {
      const currentGrowth = bushTile.cropGrowth;
      // Detect genuine engine harvest: bush dropped from ripe (>= 0.85) to freshly picked (< 0.45)
      if (clock.lastDeerBushGrowth >= 0.85 && currentGrowth < 0.45) {
        const harvester =
          campCrew
            .slice()
            .sort(
              (a, b) =>
                Math.hypot(a.x - (bx + 0.5), a.y - (by + 0.5)) -
                Math.hypot(b.x - (bx + 0.5), b.y - (by + 0.5))
            )[0] ?? s.pawns.find((p) => p.id === ds.ownerId && !p.dead);
        if (harvester) {
          stories.serial += 1;
          const lot: DeerTrailBerryLot = {
            id: `berry_lot_${stories.serial}`,
            bushX: bx,
            bushY: by,
            deerId: ds.deerId,
            petId: ds.petId,
            harvesterId: harvester.id,
            harvesterName: harvester.name,
            harvestedDay: s.day,
            harvestedAt: s.gameTime,
            deerTrailOrigin: true,
            amountHarvested: 4,
            amountRemaining: 4,
          };
          stories.berryProvenance.lots.push(lot);
          if (stories.berryProvenance.lots.length > 12) {
            stories.berryProvenance.lots.splice(0, stories.berryProvenance.lots.length - 12);
          }
          surfaceBridgeBeat(s, clock, {
            actor: harvester,
            category: 'house',
            title: 'Deer-Trail Berries Harvested',
            text: `${harvester.name} brought in wild berries from the sheltered trail bush.`,
            plan: `rf053_harvest_${lot.id}`,
          });
        }
      }
      clock.lastDeerBushGrowth = currentGrowth;
    }
  }

  // Track real cooked meals that draw from harvested deer-trail berry lots (zero fabricated food)
  const cookedNow = s.stats?.mealsCooked ?? 0;
  if (cookedNow > clock.lastMealsCooked && getRemainingDeerTrailBerries(s) > 0) {
    const campCrew = getLivingAtCampColonists(s);
    const cook =
      campCrew.find((p) => p.job.type === 'cook') ??
      campCrew.slice().sort((a, b) => b.skills.cooking - a.skills.cooking)[0];
    if (cook) {
      let toTake = Math.min(2, getRemainingDeerTrailBerries(s));
      const usedLotIds: string[] = [];
      let bushX = 0;
      let bushY = 0;
      for (const lot of stories.berryProvenance.lots) {
        if (lot.amountRemaining <= 0 || toTake <= 0) continue;
        const take = Math.min(lot.amountRemaining, toTake);
        lot.amountRemaining -= take;
        toTake -= take;
        usedLotIds.push(lot.id);
        if (usedLotIds.length === 1) {
          bushX = lot.bushX;
          bushY = lot.bushY;
        }
      }
      if (usedLotIds.length > 0) {
        stories.serial += 1;
        const batch: ProvenanceCookedBatch = {
          id: `berry_batch_${stories.serial}`,
          lotIds: usedLotIds,
          bushX,
          bushY,
          dish: 'soup',
          cookId: cook.id,
          cookName: cook.name,
          cookedDay: s.day,
          cookedAt: s.gameTime,
          deerTrailOrigin: true,
          servingsTotal: 2,
          servingsRemaining: 2,
          eatenByIds: [],
        };
        stories.berryProvenance.cookedBatches.push(batch);
        if (stories.berryProvenance.cookedBatches.length > 12) {
          stories.berryProvenance.cookedBatches.splice(
            0,
            stories.berryProvenance.cookedBatches.length - 12
          );
        }
      }
    }
  }
  clock.lastMealsCooked = cookedNow;

  // Detect real shared consumption of a tracked deer-trail batch (zero double-eating)
  const activeBatch = stories.berryProvenance.cookedBatches.find(
    (b) => b.deerTrailOrigin && b.servingsRemaining > 0 && !b.namedRecipeId
  );
  if (activeBatch) {
    const campCrew = getLivingAtCampColonists(s);
    const recentDiners = campCrew.filter(
      (p) =>
        p.job.type === 'eat' ||
        p.thoughts.some(
          (t) =>
            (t.id.includes('meal') || t.id.includes('ate') || t.id.includes('supper')) &&
            t.expiresAt > s.gameTime
        )
    );
    for (const diner of recentDiners) {
      if (activeBatch.servingsRemaining <= 0) break;
      if (!activeBatch.eatenByIds.includes(diner.id)) {
        activeBatch.eatenByIds.push(diner.id);
        activeBatch.servingsRemaining = Math.max(0, activeBatch.servingsRemaining - 1);
      }
    }
    if (activeBatch.eatenByIds.length >= 2) {
      const coEaters = activeBatch.eatenByIds
        .map((id) => s.pawns.find((p) => p.id === id))
        .filter((p): p is Pawn => Boolean(p && !p.dead));
      if (coEaters.length >= 2) {
        stories.serial += 1;
        const recipe: SharedNamedRecipe = {
          id: `shared_recipe_${stories.serial}`,
          name: 'Deer-Trail Berry Soup',
          baseDish: activeBatch.dish,
          deerTrailOrigin: true,
          bushX: activeBatch.bushX,
          bushY: activeBatch.bushY,
          cookId: activeBatch.cookId,
          cookName: activeBatch.cookName,
          coEaterIds: coEaters.map((p) => p.id),
          coEaterNames: coEaters.map((p) => p.name),
          createdDay: s.day,
          createdAt: s.gameTime,
          recallCount: 0,
          reunionLog: [],
        };
        stories.berryProvenance.namedRecipes.push(recipe);
        activeBatch.namedRecipeId = recipe.id;
        activeBatch.sharedMealDay = s.day;
        adjustRelation(s, coEaters[0].id, coEaters[1].id, 4, true);
        addPawnMemory(s, coEaters[0], {
          kind: 'feast',
          eventId: `${recipe.id}_shared`,
          otherId: coEaters[1].id,
          otherName: coEaters[1].name,
          place: 'Hearth',
          moodDelta: 4,
          summary: `Shared "${recipe.name}" with ${coEaters[1].name}.`,
        });
        surfaceBridgeBeat(s, clock, {
          actor: coEaters[0],
          other: coEaters[1],
          category: 'house',
          title: 'Shared Trail Dish',
          text: `${coEaters[0].name} and ${coEaters[1].name} shared ${recipe.name} at the hearth.`,
          plan: `rf053_shared_${recipe.id}`,
          force: true,
        });
      }
    }
  }

  // 3. Track rejected travelers from real s.exiledNames (RF-054, zero resource spend)
  for (const ex of s.exiledNames ?? []) {
    const key = `${ex.name}|${ex.day}`;
    if (clock.seenExiledKeys.has(key)) continue;
    clock.seenExiledKeys.add(key);
    const already = stories.rejectedTravelers.some(
      (r) => r.name === ex.name && r.rejectedDay === ex.day
    );
    if (!already) {
      const res = recordRejectedTraveler(s, {
        name: ex.name,
        trait: ex.trait,
        rejectionReason: 'Turned away at the colony perimeter.',
        partialAid: 'none',
      });
      if (res.ok && res.record) {
        const speaker = getLivingAtCampColonists(s)[0];
        if (speaker) {
          surfaceBridgeBeat(s, clock, {
            actor: speaker,
            category: 'house',
            title: 'Traveler Turned Away',
            text: `${ex.name} left down the frontier trail after being turned away.`,
            plan: `rf054_rejected_${res.record.id}`,
          });
        }
      }
    }
  }
  // Keep dead-traveler invariant synced
  for (const r of stories.rejectedTravelers) {
    if (r.status === 'alive' && r.pawnId) {
      const p = s.pawns.find((x) => x.id === r.pawnId);
      if (p?.dead) {
        markRejectedTravelerDead(s, r.id, 'Confirmed fallen on the frontier.');
      }
    }
  }
  if (stories.rejectedTravelers.length > 24) {
    stories.rejectedTravelers.splice(0, stories.rejectedTravelers.length - 24);
  }

  // 4. Rex caregiver attachment & homecoming (RF-055)
  const pet = s.pawns.find((p) => p.faction === 'pet' && !p.dead && isAtCamp(p));
  if (pet) {
    const attachment = initRexAttachment(s, { petId: pet.id });
    if (attachment) {
      const owner = s.pawns.find((p) => p.id === attachment.originalOwnerId);
      const ownerAway =
        !owner ||
        owner.dead ||
        !isAtCamp(owner) ||
        Boolean(owner.awayOnExpeditionId) ||
        Boolean(s.activeExpeditions?.some((e) => e.pawnIds?.includes(owner.id)));

      if (ownerAway && owner && !owner.dead) {
        recordOwnerDepartureForRex(s, owner.id);
        if (clock.lastRexCareDay < s.day) {
          const nearbyCaregiver = getLivingAtCampColonists(s)
            .filter((p) => p.id !== owner.id && !p.downed)
            .sort(
              (a, b) =>
                Math.hypot(a.x - pet.x, a.y - pet.y) - Math.hypot(b.x - pet.x, b.y - pet.y)
            )[0];
          if (nearbyCaregiver && Math.hypot(nearbyCaregiver.x - pet.x, nearbyCaregiver.y - pet.y) <= 8) {
            const careRes = recordRexCareAction(s, nearbyCaregiver.id, 'walk_watch');
            clock.lastRexCareDay = s.day;
            if (careRes.ok && careRes.secondaryFormed) {
              surfaceBridgeBeat(s, clock, {
                actor: nearbyCaregiver,
                category: 'house',
                title: `${pet.name}'s Caregiver Bond`,
                text: `${pet.name} has grown attached to ${nearbyCaregiver.name} while ${owner.name} is away.`,
                plan: `rf055_caregiver_${s.day}`,
              });
            }
          }
        }
      } else if (!ownerAway && owner && attachment.ownerAwaySinceDay !== null) {
        const homeRes = resolveRexOwnerHomecoming(s, owner.id);
        if (homeRes) {
          surfaceBridgeBeat(s, clock, {
            actor: owner,
            category: 'house',
            title: `${pet.name} Greets ${owner.name}`,
            text: `${pet.name} rushed back to ${owner.name}'s side upon returning to camp.`,
            plan: `rf055_homecoming_${s.day}`,
          });
        }
      }
    }
  }
}

function stepEverydayBondsAndPoliticsLive(
  s: GameState,
  clock: BridgeRuntimeClock,
  dailyDue: boolean
): void {
  const bonds = getEverydayBonds16State(s);
  const politics = getCivicPolitics16State(s);
  const campCrew = getLivingAtCampColonists(s);

  // 1. Opening human arc & Rex/tool moment (after 20s so immediate startup stays clean)
  const pet = s.pawns.find((p) => p.faction === 'pet' && !p.dead && isAtCamp(p));
  if (pet && campCrew.length > 0) {
    if (bonds.openingArcs.length === 0) {
      const lead =
        campCrew.find((p) => p.bondedPetId === pet.id || pet.bondedPetId === p.id) ?? campCrew[0];
      initOpeningHumanArc(s, {
        protagonistId: lead.id,
        personalTool: 'field wrench',
        rexId: pet.id,
        startedAtSec: s.gameTime,
      });
    }
    const arc = bonds.openingArcs[0];
    if (arc && !arc.rexInteraction && s.gameTime >= 20) {
      const protagonist = campCrew.find((p) => p.id === arc.protagonistId);
      if (protagonist && Math.hypot(protagonist.x - pet.x, protagonist.y - pet.y) <= 10) {
        const warmTrait = ['Kind', 'Optimist', 'Jolly', 'Brawler'].includes(protagonist.trait);
        const style: 'warm' | 'strict' = warmTrait ? 'warm' : 'strict';
        const res = triggerRexToolMoment(s, arc.id, style, s.gameTime);
        if (res.ok && res.observableCue) {
          surfaceBridgeBeat(s, clock, {
            actor: protagonist,
            category: 'house',
            title: `${pet.name} & the Wrench`,
            text: res.observableCue,
            plan: `eb_rex_tool_${arc.id}`,
          });
        }
      }
    } else if (arc && arc.rexInteraction && arc.safeSpotOptions.length > 0 && s.gameTime >= 60) {
      arc.safeSpotOptions = [];
    }
  }

  // 2. Last-bed yield when shelteredBeds < livingColonists (RF-024 / everydayBonds16)
  if (campCrew.length >= 2) {
    const { shelteredBeds, freeBeds } = countShelteredBedsAndFreeBeds(s);
    // Check if previous bed expansion prompt is now fulfilled
    for (const c of bonds.bedContentions) {
      if (c.expansionPrompted && !c.expansionFulfilled) {
        evaluateBedExpansionFulfillment(s, c.id);
      }
    }
    const eveningOrTired =
      s.hour >= 15 || s.hour <= 6 || campCrew.some((p) => p.rest < 65);
    if (
      s.gameTime >= 40 &&
      clock.lastBedContentionDay < s.day &&
      shelteredBeds < campCrew.length &&
      freeBeds.length <= 1 &&
      eveningOrTired
    ) {
      // Pick the two colonists most needing a bed (lowest rest / injured)
      const ranked = campCrew
        .slice()
        .sort((a, b) => a.rest - b.rest || a.hp / a.maxHp - b.hp / b.maxHp);
      const res = resolveBedContention(s, ranked[0].id, ranked[1].id);
      if (res.ok && res.record) {
        clock.lastBedContentionDay = s.day;
        if (res.record.outcome === 'yielded_last_bed') {
          const yielder = campCrew.find((p) => p.id === res.record!.yieldedById) ?? ranked[1];
          const recipient = campCrew.find((p) => p.id === res.record!.bedRecipientId) ?? ranked[0];
          surfaceBridgeBeat(s, clock, {
            actor: yielder,
            other: recipient,
            category: 'house',
            title: 'Last Bed Yielded',
            text: `${yielder.name} gave up the last bed for ${recipient.name}; camp needs another sheltered bunk.`,
            plan: `eb_bed_${res.record.id}`,
          });
        } else if (res.record.outcome === 'no_bed_available') {
          surfaceBridgeBeat(s, clock, {
            actor: ranked[0],
            category: 'house',
            title: 'Short on Sheltered Bunks',
            text: `${ranked[0].name} and ${ranked[1].name} have no sheltered bed to share tonight.`,
            plan: `eb_nobed_${res.record.id}`,
          });
        }
      }
    }
  }

  // 3. Sari hearth / tavern progression grounded in real built structures (everydayBonds16)
  if (campCrew.length >= 2) {
    if (bonds.sariArcs.length === 0) {
      const sari =
        campCrew.find((p) => p.name.toLowerCase().includes('sari')) ??
        campCrew.slice().sort((a, b) => b.skills.cooking - a.skills.cooking)[0];
      const teacher = campCrew.find((p) => p.id !== sari.id);
      if (sari && teacher) {
        startSariStoryArc(s, {
          protagonistId: sari.id,
          teacherId: teacher.id,
          learnedTechnique: 'slow-simmer hearth broth',
        });
      }
    }
    const arc = bonds.sariArcs[0];
    if (arc && clock.lastSariStepDay < s.day) {
      const protagonist = campCrew.find((p) => p.id === arc.protagonistId);
      const idx = getColonyIndex(s);
      if (protagonist) {
        if (arc.currentStage === 'hearth_stove') {
          const hasStove = (idx.structureCounts.stove ?? 0) > 0;
          const hasCampfire = (idx.structureCounts.campfire ?? 0) > 0;
          const alreadyAdapted = arc.adaptations.some((a) => a.stage === 'hearth_stove');
          if (hasStove) {
            const r = advanceSariStage(s, arc.id, { stage: 'hearth_stove' });
            if (r.ok) {
              clock.lastSariStepDay = s.day;
              surfaceBridgeBeat(s, clock, {
                actor: protagonist,
                category: 'house',
                title: 'Hearth Stove Lit',
                text: `${protagonist.name} fired up the kitchen stove for proper hot meals.`,
                plan: `sari_stove_${s.day}`,
              });
            }
          } else if (hasCampfire && !alreadyAdapted) {
            const r = advanceSariStage(s, arc.id, {
              stage: 'hearth_stove',
              allowCampfireFallback: true,
            });
            if (r.ok) {
              clock.lastSariStepDay = s.day;
              surfaceBridgeBeat(s, clock, {
                actor: protagonist,
                category: 'house',
                title: 'Campfire Hearth Detour',
                text: `${protagonist.name} is simmering meals over the campfire until a stove is built.`,
                plan: `sari_campfire_${s.day}`,
              });
            }
          }
        } else if (arc.currentStage === 'patient_soup_recipe' && s.day >= 2) {
          const patient = campCrew.find(
            (p) =>
              p.id !== protagonist.id &&
              (p.hp < p.maxHp * 0.85 || Boolean(p.illness) || p.bleeding > 0)
          );
          if (patient && (s.resources.raw_food >= 6 || s.resources.meal >= 4)) {
            const r = advanceSariStage(s, arc.id, {
              stage: 'patient_soup_recipe',
              patientId: patient.id,
              recipeName: `${protagonist.name}'s Convalescent Broth`,
            });
            if (r.ok) {
              clock.lastSariStepDay = s.day;
              surfaceBridgeBeat(s, clock, {
                actor: protagonist,
                other: patient,
                category: 'house',
                title: 'Convalescent Hearth Broth',
                text: `${protagonist.name} served recovery broth to ${patient.name}.`,
                plan: `sari_soup_${s.day}`,
              });
            }
          }
        } else if (arc.currentStage === 'backup_power_resilience' && s.day >= 2) {
          const hasGrid =
            (idx.structureCounts.solar_panel ?? 0) > 0 &&
            (idx.structureCounts.battery ?? 0) > 0;
          if (hasGrid) {
            const r = advanceSariStage(s, arc.id, { stage: 'backup_power_resilience' });
            if (r.ok) {
              clock.lastSariStepDay = s.day;
              surfaceBridgeBeat(s, clock, {
                actor: protagonist,
                category: 'house',
                title: 'Kitchen Backup Power',
                text: `${protagonist.name}'s kitchen now runs on backed-up solar and battery power.`,
                plan: `sari_power_${s.day}`,
              });
            }
          }
        } else if (arc.currentStage === 'teaching_apprentice' && s.day >= 3) {
          const apprentice = campCrew.find((p) => p.id !== protagonist.id);
          if (apprentice) {
            const r = advanceSariStage(s, arc.id, {
              stage: 'teaching_apprentice',
              apprenticeId: apprentice.id,
              lessons: 1,
            });
            if (r.ok) {
              clock.lastSariStepDay = s.day;
              surfaceBridgeBeat(s, clock, {
                actor: protagonist,
                other: apprentice,
                category: 'house',
                title: 'Kitchen Apprenticeship',
                text: `${protagonist.name} began passing hearth recipes to ${apprentice.name}.`,
                plan: `sari_teach_${s.day}`,
              });
            }
          }
        } else if (arc.currentStage === 'tavern_opening' && s.day >= 4) {
          const tables = idx.structureTiles.table ?? [];
          if (tables.length > 0 && (s.resources.raw_food >= 12 || s.resources.meal >= 8)) {
            const r = advanceSariStage(s, arc.id, {
              stage: 'tavern_opening',
              tavernName: `${protagonist.name}'s Frontier Hearth`,
              location: { x: tables[0].x, y: tables[0].y },
              startingSilver: 0,
            });
            if (r.ok) {
              clock.lastSariStepDay = s.day;
              surfaceBridgeBeat(s, clock, {
                actor: protagonist,
                category: 'market',
                title: 'Frontier Hearth Opened',
                text: `${protagonist.name} opened ${arc.tavernName} around the communal table.`,
                plan: `sari_tavern_${s.day}`,
                force: true,
              });
            }
          }
        }
      }
    }
  }

  // 4. Kinship-scaled grief on real colonist death (civicPolitics16)
  for (const p of s.pawns) {
    if (p.faction === 'colony' && p.dead && !clock.seenDeadPawnIds.has(p.id)) {
      clock.seenDeadPawnIds.add(p.id);
      const alreadyRecorded = politics.griefRecords.some((g) => g.deceasedId === p.id);
      if (!alreadyRecorded) {
        const memorialCause =
          s.memorials?.find((m) => m.name === p.name)?.causeOfDeath ?? 'frontier injuries';
        const rec = applyKinshipScaledGrief(s, p.id, {
          causeOfDeath: memorialCause,
        });
        const mourner = campCrew[0];
        if (rec && mourner) {
          surfaceBridgeBeat(s, clock, {
            actor: mourner,
            category: 'house',
            title: `Mourning ${p.name}`,
            text: `The camp is grieving ${p.name}; closest companions carry the heaviest sorrow.`,
            plan: `cp_grief_${p.id}`,
            force: true,
          });
        }
      }
    }
  }

  // 5. Delegated commitment reconciliation (civicPolitics16)
  if (politics.commitments.length > 0) {
    const results = reconcileAllDelegatedCommitments(s);
    for (const r of results) {
      if (r.action === 'handed_off' || r.action === 'cancelled_refunded') {
        const speaker = campCrew[0];
        if (speaker) {
          surfaceBridgeBeat(s, clock, {
            actor: speaker,
            category: 'house',
            title: 'Delegated Work Reconciled',
            text: r.reason,
            plan: `cp_commit_${r.commitment?.id ?? 'task'}_${s.day}`,
          });
        }
      }
    }
  }

  // 6. Calendar life-stage sync, organic enterprises, festivals, daily edict tradeoffs,
  //    cultural traditions & public hearings, and family legacy
  if (dailyDue) {
    advanceCalendarLifeStages(s);
    enforceLifeStageGuardrails(s);
    // stepOrganicEnterprisesAndFestivals invokes applyDailyColonyEdictEffects internally
    // (both are strictly day-guarded, ensuring Days 1..3 edicts apply once per day and
    // Day 4+ enterprises/festivals never double-apply).
    stepOrganicEnterprisesAndFestivals(s);
    // Wave 20 Track 1: Live Cultural Traditions & Public Hearth Hearings (strictly day-guarded)
    if ((politics.lastCultureStepDay ?? 0) < s.day) {
      stepCulturalTraditionsAndHearings(s);
    }
    // Wave 16: Live Multi-Generation Family Legacy & Hearth Mentorship (once per day;
    // preserves closed-gate zero-spawn safety automatically when invite/opt-in is off).
    if ((bonds.familyLegacy?.lastStepDay ?? 0) < s.day) {
      const famRes = stepFamilyLegacyAndMentorship(s);
      if (famRes.heirloomsNamed > 0 && campCrew.length > 0) {
        const latestHeirloom =
          famRes.summary.heirlooms[famRes.summary.heirlooms.length - 1];
        if (latestHeirloom) {
          const owner =
            campCrew.find((p) => p.id === latestHeirloom.ownerId) ?? campCrew[0];
          const partner = campCrew.find((p) => p.id === latestHeirloom.partnerId);
          announce(s, {
            actor: owner,
            other: partner,
            category: 'house',
            title: 'Family Heirloom Named',
            text: `${latestHeirloom.ownerName} named "${latestHeirloom.itemName}" for ${latestHeirloom.houseName}.`,
            plan: `eb_heirloom_${latestHeirloom.id}`,
          });
          trimLiveCampNews(s);
        }
      }
    }
  }

  // Keep long-horizon arrays strictly bounded in live state too
  if (bonds.bedContentions.length > 6) {
    bonds.bedContentions.splice(0, bonds.bedContentions.length - 6);
  }
  for (const arc of bonds.sariArcs) {
    if (arc.chronicle.length > 2) {
      arc.chronicle.splice(0, arc.chronicle.length - 2);
    }
  }
  if (bonds.familyLegacy) {
    // Prune redundant default-only Gen-1 member records (getFamilyTreeSummary derives
    // baseline Gen-1 info directly from s.pawns; keep all Gen-2+, parents, heirs & spouse houses).
    for (const [pid, rec] of Object.entries(bonds.familyLegacy.members)) {
      if (
        rec.generation === 1 &&
        rec.parentIds.length === 0 &&
        !rec.heirId &&
        rec.houseName === `House of ${rec.name}`
      ) {
        delete bonds.familyLegacy.members[pid];
      }
    }
    if (bonds.familyLegacy.familyLineage.length > 1) {
      const major = bonds.familyLegacy.familyLineage
        .filter((m) => m.kind !== 'hearth_mentorship')
        .slice(-4);
      const recentMentors = bonds.familyLegacy.familyLineage
        .filter((m) => m.kind === 'hearth_mentorship')
        .slice(-1);
      bonds.familyLegacy.familyLineage = [...major, ...recentMentors]
        .sort((a, b) => a.day - b.day || a.id.localeCompare(b.id))
        .slice(-5);
    }
    if (bonds.familyLegacy.mentorshipPairs.length > 2) {
      bonds.familyLegacy.mentorshipPairs.sort(
        (a, b) => a.lastSessionDay - b.lastSessionDay || a.sessions - b.sessions
      );
      bonds.familyLegacy.mentorshipPairs.splice(
        0,
        bonds.familyLegacy.mentorshipPairs.length - 2
      );
    }
    if (bonds.familyLegacy.heirlooms.length > 6) {
      bonds.familyLegacy.heirlooms.splice(
        0,
        bonds.familyLegacy.heirlooms.length - 6
      );
    }
  }
  if (politics.griefRecords.length > 6) {
    politics.griefRecords.splice(0, politics.griefRecords.length - 6);
  }
  if (politics.lifeStageTransitions.length > 8) {
    politics.lifeStageTransitions.splice(0, politics.lifeStageTransitions.length - 8);
  }
  if (politics.enterpriseLedger.length > 20) {
    politics.enterpriseLedger.splice(0, politics.enterpriseLedger.length - 20);
  }
  if (Array.isArray(politics.festivalHistory) && politics.festivalHistory.length > 8) {
    politics.festivalHistory.splice(0, politics.festivalHistory.length - 8);
  }
  if (Array.isArray(politics.hearingHistory) && politics.hearingHistory.length > 6) {
    politics.hearingHistory.splice(0, politics.hearingHistory.length - 6);
  }
  if (
    Array.isArray(politics.readyTraditionNotified) &&
    politics.readyTraditionNotified.length > 4
  ) {
    politics.readyTraditionNotified.splice(0, politics.readyTraditionNotified.length - 4);
  }
  const society = (s as BridgeAugmentedState).societyLegacy16;
  if (society && Array.isArray(society.colonyHistory) && society.colonyHistory.length > 16) {
    society.colonyHistory.splice(0, society.colonyHistory.length - 16);
  }
}

function stepCivicForecastAndLogisticsLive(s: GameState, clock: BridgeRuntimeClock): void {
  // Refresh live settlement tier & utility progression (civicSystems14)
  const prevTier = clock.lastTierId;
  const report = evaluateSettlementProgression(s);
  clock.lastSettlementReport = report;
  clock.lastTierId = report.currentTier;

  if (prevTier !== report.currentTier && report.tierIndex > 0) {
    const speaker = getLivingAtCampColonists(s)[0];
    if (speaker) {
      surfaceBridgeBeat(s, clock, {
        actor: speaker,
        category: 'house',
        title: `Settlement Reached ${mapDisplayTier(report.currentTier)}`,
        text: report.summary,
        plan: `civic_tier_${report.currentTier}`,
        force: true,
      });
    }
  }

  // Refresh 24h food/wood/power forecast (WeakMap-cached in colonyForecast)
  computeColonyForecast(s);

  // Refresh haul-distance audit (supplyLogistics15)
  clock.lastHaulAudit = auditLongHaulLogistics(s);
}

function stepGeopoliticsTacticalAndEndingsLive(
  s: GameState,
  clock: BridgeRuntimeClock,
  dailyDue: boolean
): void {
  const geo = ensureGeopoliticsLegacy17(s);

  // 1. Pre-landing world history once per world (RF-262)
  if (!geo.preLandingHistory) {
    const seed = deriveWorldSeed(s);
    const history = generatePreLandingWorldHistory(s, seed, {
      biome: s.biome,
      regionCount: 2,
    });
    // Seed 2 distant autonomous cities from world history & real factions once per world
    if (geo.autonomousCities.length === 0) {
      const originA = history.settlementOrigins[0];
      const originB = history.settlementOrigins[1] ?? history.settlementOrigins[0];
      registerAutonomousCity(s, {
        cityId: 'city_outlander_bastion',
        cityName: originA ? originA.siteName : 'Redrock Crossing',
        factionId: 'outlander_union',
        leader: {
          id: 'off_out_1',
          name: history.figures[0]?.name ?? 'Warden Mara',
          title: 'mayor',
          trait: 'pragmatic',
          approval: 64,
          tenureDays: 40,
        },
        council: [],
        policy: 'open_trade',
        prosperity: 62,
        unrest: 18,
      });
      registerAutonomousCity(s, {
        cityId: 'city_guild_depot',
        cityName: originB ? `${originB.siteName} Depot` : 'Starfarer Waystation',
        factionId: 'starfarer_guild',
        leader: {
          id: 'off_gld_1',
          name: history.figures[1]?.name ?? 'Factor Lin',
          title: 'envoy',
          trait: 'mercantile',
          approval: 68,
          tenureDays: 55,
        },
        council: [],
        policy: 'open_trade',
        prosperity: 70,
        unrest: 14,
      });
    }
  }

  // 2. Eyewitness flank raid memory (RF-186) & Live Raider Commander Tactical Intel (Wave 16)
  const campRaiders = s.pawns.filter((p) => p.faction === 'raider' && isAtCamp(p));
  const activeRaiders = campRaiders.filter((p) => !p.dead && !p.downed);
  if (activeRaiders.length > 0) {
    const campCrew = getLivingAtCampColonists(s);
    if (campCrew.length > 0) {
      const idx = getColonyIndex(s);
      const leaderRaider = activeRaiders[0];
      const flank = detectCardinalFlank(
        leaderRaider.x,
        leaderRaider.y,
        idx.colonyCenterX,
        idx.colonyCenterY
      );
      const witness = campCrew
        .slice()
        .sort(
          (a, b) =>
            Math.hypot(a.x - leaderRaider.x, a.y - leaderRaider.y) -
            Math.hypot(b.x - leaderRaider.x, b.y - leaderRaider.y)
        )[0];

      // 2a. Plan Raider Commander tactic ONCE per new raid wave (before recording current
      //     wave flank memory so Wave 1 probes open camps and Wave 2+ adapts to prior intel).
      const continuesCurrentWave = activeRaiders.some((r) =>
        clock.activeRaidMemberIds.has(r.id)
      );
      if (!continuesCurrentWave) {
        clock.activeRaidMemberIds.clear();
        for (const r of campRaiders) {
          clock.activeRaidMemberIds.add(r.id);
        }
        const leadWaveId = activeRaiders
          .map((r) => r.id)
          .sort()[0];
        const plannedRaidKey = `${s.day}:${s.raidsDefeated}:${flank}:${leadWaveId}`;
        if (clock.lastPlannedRaidKey !== plannedRaidKey) {
          clock.lastPlannedRaidKey = plannedRaidKey;
          const raidStrength = Math.max(15, activeRaiders.length * 15);
          const plan = planRaiderCommanderTactic(s, raidStrength);
          announce(s, {
            actor: witness,
            category: 'house',
            title: formatCommanderTacticTitle(plan.tactic),
            text: plan.tacticalCallout,
            plan: `tm17_cmd_${plannedRaidKey}`,
          });
          trimLiveCampNews(s);
        }
      } else {
        for (const r of campRaiders) {
          clock.activeRaidMemberIds.add(r.id);
        }
      }

      // 2b. Eyewitness flank raid memory (RF-186, tacticalMedicine17)
      const waveKey = `${s.day}:${flank}`;
      if (!clock.seenRaiderFlankKeys.has(waveKey)) {
        clock.seenRaiderFlankKeys.add(waveKey);
        const casualtiesOnFlank = campCrew.filter(
          (p) => p.downed || p.bleeding > 0 || p.hp < p.maxHp * 0.75
        ).length;
        const res = recordFlankRaidExperience(s, {
          flank,
          witnessId: witness.id,
          enemyWeapon: leaderRaider.weapon ?? 'pistol',
          breachX: Math.floor(leaderRaider.x),
          breachY: Math.floor(leaderRaider.y),
          casualtiesOnFlank,
        });
        if (res.ok) {
          const flankName = FLANK_LABELS[flank];
          surfaceBridgeBeat(s, clock, {
            actor: witness,
            category: 'house',
            title: `${flankName} Flank Sighted`,
            text: `${witness.name} logged raider pressure on the ${flankName.toLowerCase()} flank (${leaderRaider.weapon ?? 'armed'}).`,
            plan: `tm17_flank_${s.day}_${flank}`,
          });
        }
      }

      // 2c. Live Raider Morale & Buddy-Carry Retreat Evaluator when raiders suffer attrition or combat retreat
      // Never override raiders who are peacefully leaving with paid tribute.
      const currentWaveKey = clock.lastPlannedRaidKey || waveKey;
      const isTributeWithdrawal = campRaiders.some(
        (p) => p.job?.label === 'Leaving with tribute'
      );
      const hasRaiderAttritionOrRetreat =
        !isTributeWithdrawal &&
        campRaiders.some(
          (p) => p.dead || p.downed || p.fleeing || p.hp < p.maxHp * 0.45 || p.bleeding > 0.4
        );
      if (hasRaiderAttritionOrRetreat && clock.lastMoraleRetreatKey !== currentWaveKey) {
        const moraleRes = evaluateRaiderMoraleAndRetreat(s);
        if (moraleRes.retreatTriggered) {
          clock.lastMoraleRetreatKey = currentWaveKey;
          const hasCarry = moraleRes.buddyOrders.some((o) => o.role === 'carry_wounded');
          announce(s, {
            actor: witness,
            category: 'house',
            title: hasCarry ? 'Raider Wounded Extraction' : 'Raider Retreat Called',
            text: moraleRes.callout,
            plan: `tm17_retreat_${currentWaveKey}`,
          });
          trimLiveCampNews(s);
        }
      }
    }
  } else if (clock.activeRaidMemberIds.size > 0) {
    clock.activeRaidMemberIds.clear();
  }
  const aug = s as BridgeAugmentedState;
  if (aug.tacticalMedicine17 && aug.tacticalMedicine17.crises.length > 0) {
    tickCrisisDeadlines(s);
  }

  // 3. Daily boundary: world calendar sync, frontline events, lodging guests, autonomous cities, orbital check
  if (dailyDue) {
    syncWorldDay(s);
    // Wave 20 Track 1: Live World Frontline Events (guarded against same-day double-stepping
    // with stepLivingWorldDay and avoids Day-1 histfig/corridor allocation bloat).
    const worldDay = getWorldDay(s);
    if (
      worldDay >= 2 &&
      (geo.lastFrontlineEventWorldDay === undefined ||
        worldDay > geo.lastFrontlineEventWorldDay)
    ) {
      stepWorldFrontlineEvents(s);
    }
    const daysElapsed =
      clock.lastDailyBoundaryDay > 0 ? Math.max(1, s.day - clock.lastDailyBoundaryDay) : 0;
    if (daysElapsed > 0) {
      // Seasonal lodging guests (RF-267) — steps only active staying guests
      if (geo.lodgingGuests.some((g) => g.status === 'staying')) {
        stepLodgingGuestsDay(s);
      }

      // Autonomous distant cities (RF-257) — deterministic seasonal/frontier pressures
      const winterFamine = s.season === 'winter' ? 28 : s.season === 'autumn' ? 10 : 4;
      const raidWave = Math.min(45, (s.raidsDefeated % 4) * 12);
      const tradeBoom = s.trader.available || s.season === 'summer' ? 24 : 12;
      for (const city of geo.autonomousCities) {
        stepAutonomousCityPolitics(s, city.cityId, daysElapsed, {
          faminePressure: winterFamine,
          raidPressure: raidWave,
          tradeBoom,
        });
        if (city.leadershipHistory.length > 1) {
          city.leadershipHistory.splice(0, city.leadershipHistory.length - 1);
        }
      }
      if (geo.lodgingGuests.length > 10) {
        const staying = geo.lodgingGuests.filter((g) => g.status === 'staying');
        const departed = geo.lodgingGuests
          .filter((g) => g.status !== 'staying')
          .slice(-4);
        geo.lodgingGuests = [...staying, ...departed];
      }
    }
  }
  if (Array.isArray(geo.frontlineEvents) && geo.frontlineEvents.length > 6) {
    geo.frontlineEvents.splice(0, geo.frontlineEvents.length - 6);
  }
  if (Array.isArray(s.worldNews) && s.worldNews.length > 8) {
    s.worldNews.length = 8;
  }

  // 3b. Wave 12: Sync physical walking map pawns for Frontier Inn guests (strictly visitor faction, max 3)
  if (
    geo.lodgingGuests.length > 0 ||
    s.pawns.some((p) => p.id.startsWith('inn_'))
  ) {
    syncPhysicalInnGuests(s);
  }

  // 4. Orbital program check when active or starship unlocked (RF-238 / transportAndOrbit17)
  const idx = getColonyIndex(s);
  if (
    aug.transportOrbit17 ||
    s.research?.unlocked?.starship ||
    (idx.structureCounts.ship_reactor ?? 0) > 0
  ) {
    stepOrbitalProgram(s);
  }
}

// ============================================================================
// Wave 18 Track 3: Regional Market Sync & Autopilot Surplus Guild Contracts
// ============================================================================

function hasActiveColonyEmergency(s: GameState, campCrew: Pawn[]): boolean {
  if (campCrew.length === 0) return true;
  if (s.defense || s.pendingRaidNegotiation) return true;
  if (
    s.pawns.some(
      (p) =>
        !p.dead &&
        isAtCamp(p) &&
        (p.faction === 'raider' || p.faction === 'animal') &&
        !p.downed &&
        !p.fleeing
    )
  ) {
    return true;
  }
  const idx = getColonyIndex(s);
  if (
    idx.fireTiles.length > 0 ||
    s.tiles.some((row) => row.some((t) => (t.fire ?? 0) > 0.05))
  ) {
    return true;
  }
  if (
    campCrew.some(
      (p) => p.downed || p.bleeding > 0.01 || p.food < 22 || p.hp < 35
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Ensures Wave 17 Regional Supply/Demand Market & Artisan Guild Contracts are initialized
 * and current on daily rollover without ever double-stepping when `stepLivingWorldDay`
 * already stepped them on the same day.
 */
function ensureRegionalMarketAndContractsCurrent(s: GameState): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (!s.regionalMarket || day >= s.regionalMarket.expiresDay) {
    stepRegionalMarketCycle(s);
  }

  const contracts = s.artisanContracts;
  const hasExpiredOpen =
    Array.isArray(contracts) &&
    contracts.some((c) => c.status === 'open' && day > c.expiresDay);
  const openCount = Array.isArray(contracts)
    ? contracts.filter((c) => c.status === 'open' && day <= c.expiresDay).length
    : 0;
  const lastIssued = Array.isArray(contracts)
    ? contracts.reduce((m, c) => Math.max(m, c.issuedDay ?? 0), 0)
    : 0;

  if (
    !Array.isArray(contracts) ||
    hasExpiredOpen ||
    (day >= 3 && openCount < 2 && (lastIssued === 0 || day - lastIssued >= 5))
  ) {
    stepArtisanContractsDay(s);
  }
}

/**
 * Autopilot Surplus Artisan Guild Contract fulfillment (Wave 18 Track 3):
 * Runs on daily rollover ONLY when hands-free Autopilot is active, Day >= 4,
 * ZERO active emergencies exist, and colony retains safe post-delivery survival buffers
 * (`meals - reqMeals >= pop * 4 + 4`, `wood - reqWood >= 45`, `steel - reqSteel >= 25`,
 * `medicine - reqMed >= 3`). Fulfills at most 1 contract per day via atomic
 * `fulfillArtisanContract` (real inventory deduction, fair Silver + faction trust,
 * crisp English `campNews` entry, zero freebies).
 */
export function stepAutopilotGuildContracts(s: GameState): AutopilotGuildContractResult {
  if (!s || s.gameOver || s.victory) {
    return {
      fulfilled: false,
      reason: 'game_ended',
      quantityDeducted: 0,
      silverPaid: 0,
      trustGain: 0,
    };
  }
  if (!handsFreeActive(s)) {
    return {
      fulfilled: false,
      reason: 'not_hands_free',
      quantityDeducted: 0,
      silverPaid: 0,
      trustGain: 0,
    };
  }
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (day < 4) {
    return {
      fulfilled: false,
      reason: 'too_early',
      quantityDeducted: 0,
      silverPaid: 0,
      trustGain: 0,
    };
  }

  const clock = getOrCreateClock(s);
  if (clock.lastAutoContractDay >= day) {
    return {
      fulfilled: false,
      reason: 'already_fulfilled_today',
      quantityDeducted: 0,
      silverPaid: 0,
      trustGain: 0,
    };
  }

  const campCrew = getLivingAtCampColonists(s);
  if (hasActiveColonyEmergency(s, campCrew)) {
    return {
      fulfilled: false,
      reason: 'emergency',
      quantityDeducted: 0,
      silverPaid: 0,
      trustGain: 0,
    };
  }

  const open = getOpenArtisanContracts(s);
  if (open.length === 0) {
    return {
      fulfilled: false,
      reason: 'no_eligible_contract',
      quantityDeducted: 0,
      silverPaid: 0,
      trustGain: 0,
    };
  }

  const pop = Math.max(1, campCrew.length);
  const mealsNow = Math.floor(s.resources.meal ?? 0);
  const woodNow = Math.floor(s.resources.wood ?? 0);
  const steelNow = Math.floor(s.resources.steel ?? 0);
  const medNow = Math.floor(s.resources.medicine ?? 0);

  const hasPendingWeaponOrders = weaponQueue(s).length > 0;
  const eligible = open
    .filter((c) => {
      if (getArtisanContractInventoryCount(s, c) < c.quantityRequired) return false;
      const reqMeals = c.inventoryKind === 'resource' && c.itemKey === 'meal' ? c.quantityRequired : 0;
      const reqWood = c.inventoryKind === 'resource' && c.itemKey === 'wood' ? c.quantityRequired : 0;
      const reqSteel = c.inventoryKind === 'resource' && c.itemKey === 'steel' ? c.quantityRequired : 0;
      const reqMed = c.inventoryKind === 'resource' && c.itemKey === 'medicine' ? c.quantityRequired : 0;
      if (hasPendingWeaponOrders && (reqSteel > 0 || reqWood > 0)) return false;
      return (
        mealsNow - reqMeals >= pop * 4 + 4 &&
        woodNow - reqWood >= 45 &&
        steelNow - reqSteel >= 25 &&
        medNow - reqMed >= 3
      );
    })
    .sort(
      (a, b) =>
        a.expiresDay - b.expiresDay ||
        b.silverPayout - a.silverPayout ||
        a.id.localeCompare(b.id)
    );

  const chosen = eligible[0];
  if (!chosen) {
    return {
      fulfilled: false,
      reason: 'no_eligible_contract',
      quantityDeducted: 0,
      silverPaid: 0,
      trustGain: 0,
    };
  }

  const res = fulfillArtisanContract(s, chosen.id);
  if (!res.ok) {
    return {
      fulfilled: false,
      reason: 'no_eligible_contract',
      quantityDeducted: 0,
      silverPaid: 0,
      trustGain: 0,
    };
  }

  clock.lastAutoContractDay = day;
  const speaker = campCrew[0];
  if (speaker) {
    announce(s, {
      actor: speaker,
      category: 'market',
      title: 'Guild Contract Fulfilled',
      text: `Shipped ${res.quantityDeducted} ${chosen.itemLabel.toLowerCase()} to ${chosen.factionName} for +${res.silverPaid} Silver and +${res.trustGain} Trust.`,
      plan: `guild_contract_${chosen.id}`,
    });
    trimLiveCampNews(s);
  }

  return {
    fulfilled: true,
    reason: 'fulfilled',
    contractId: chosen.id,
    itemKey: chosen.itemKey,
    quantityDeducted: res.quantityDeducted,
    silverPaid: res.silverPaid,
    trustGain: res.trustGain,
  };
}

/**
 * Autopilot Day 6+ organic cultural tradition adoption & paid Frontier Relic installation
 * (Wave 20 Track 1). Runs ONLY when hands-free Autopilot is active (`handsFreeActive(s)`),
 * Day >= 6, ZERO active emergencies (raids, fires, downed/bleeding/hungry colonists),
 * non-critical food reserves (`effectiveMeals >= pop * 3`), and ZERO pending `weaponQueue`
 * orders. Relic installation strictly requires `steel >= 35 && stone >= 25` so real
 * 10 Steel / 8 Stone costs leave safe survival buffers. Zero freebies!
 */
export function stepAutopilotCultureAndRelics(
  s: GameState
): AutopilotCultureAndRelicsResult {
  if (!s || s.gameOver || s.victory) {
    return {
      traditionAdopted: null,
      traditionReason: 'game_ended',
      relicInstalled: null,
      relicReason: 'game_ended',
      steelSpent: 0,
      stoneSpent: 0,
    };
  }
  if (!handsFreeActive(s)) {
    return {
      traditionAdopted: null,
      traditionReason: 'not_hands_free',
      relicInstalled: null,
      relicReason: 'not_hands_free',
      steelSpent: 0,
      stoneSpent: 0,
    };
  }
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (day < 6) {
    return {
      traditionAdopted: null,
      traditionReason: 'too_early',
      relicInstalled: null,
      relicReason: 'too_early',
      steelSpent: 0,
      stoneSpent: 0,
    };
  }

  const campCrew = getLivingAtCampColonists(s);
  if (hasActiveColonyEmergency(s, campCrew)) {
    return {
      traditionAdopted: null,
      traditionReason: 'emergency',
      relicInstalled: null,
      relicReason: 'emergency',
      steelSpent: 0,
      stoneSpent: 0,
    };
  }

  const pop = Math.max(1, campCrew.length);
  const effectiveMeals =
    Math.floor(s.resources.meal ?? 0) + Math.floor((s.resources.raw_food ?? 0) * 0.5);
  if (effectiveMeals < pop * 3) {
    return {
      traditionAdopted: null,
      traditionReason: 'critical_food',
      relicInstalled: null,
      relicReason: 'critical_food',
      steelSpent: 0,
      stoneSpent: 0,
    };
  }

  if (weaponQueue(s).length > 0) {
    return {
      traditionAdopted: null,
      traditionReason: 'pending_weapon_orders',
      relicInstalled: null,
      relicReason: 'pending_weapon_orders',
      steelSpent: 0,
      stoneSpent: 0,
    };
  }

  const clock = getOrCreateClock(s);
  let traditionAdopted: ColonyTraditionId | null = null;
  let traditionReason: AutopilotCultureAndRelicsResult['traditionReason'] =
    'no_eligible_tradition';

  // 1. Organic milestone tradition adoption (max 1 per day; adoptColonyTradition enforces milestones & max 2)
  if (clock.lastAutoTraditionDay >= day) {
    traditionReason = 'already_adopted_today';
  } else {
    const statuses = getAllColonyTraditionStatuses(s);
    const avgMood =
      campCrew.reduce((sum, p) => sum + (p.mood ?? 60), 0) / Math.max(1, campCrew.length);
    const preferredOrder: readonly ColonyTraditionId[] = [
      'iron_guild_oath',
      'hearth_storytellers',
      'frontier_hospitality',
      'vigilant_militia',
    ];
    const candidateId = preferredOrder.find((id) => {
      const st = statuses.find((x) => x.id === id);
      if (!st || !st.canAdopt) return false;
      if (id === 'vigilant_militia' && avgMood < 55) return false;
      return true;
    });
    if (candidateId) {
      const res = adoptColonyTradition(s, candidateId);
      if (res.ok) {
        clock.lastAutoTraditionDay = day;
        traditionAdopted = candidateId;
        traditionReason = 'adopted';
        trimLiveCampNews(s);
      }
    }
  }

  // 2. Paid 1-of-1 Frontier Relic installation (max 1 per day; strictly requires steel >= 35 & stone >= 25)
  let relicInstalled: FrontierRelicId | null = null;
  let relicReason: AutopilotCultureAndRelicsResult['relicReason'] = 'no_pending_relic';
  let steelSpent = 0;
  let stoneSpent = 0;

  if (clock.lastAutoRelicDay >= day) {
    relicReason = 'already_installed_today';
  } else {
    const relicsSummary = getInstalledRelicsSummary(s);
    if (relicsSummary.pendingInstallIds.length > 0) {
      const steelNow = Math.floor(s.resources.steel ?? 0);
      const stoneNow = Math.floor(s.resources.stone ?? 0);
      if (steelNow < 35 || stoneNow < 25) {
        relicReason = 'insufficient_buffer';
      } else {
        const relicOrder: readonly FrontierRelicId[] = [
          'archon_solar_lens',
          'cryo_seed_vault',
          'orbital_star_compass',
        ];
        const chosenRelic = relicOrder.find((id) =>
          relicsSummary.pendingInstallIds.includes(id)
        );
        if (chosenRelic) {
          const res = installFrontierRelic(s, chosenRelic);
          if (res.ok) {
            clock.lastAutoRelicDay = day;
            relicInstalled = chosenRelic;
            relicReason = 'installed';
            steelSpent = res.costDeducted.steel;
            stoneSpent = res.costDeducted.stone;
            const speaker = campCrew[0];
            if (speaker && res.relic) {
              announce(s, {
                actor: speaker,
                category: 'house',
                title: 'Frontier Relic Mounted',
                text: `Mounted ${res.relic.name} (${res.relic.effectLabel}) on the town pedestal (-${steelSpent} Steel, -${stoneSpent} Stone).`,
                plan: `relic_install_${chosenRelic}_${day}`,
              });
              trimLiveCampNews(s);
            }
          }
        }
      }
    }
  }

  return {
    traditionAdopted,
    traditionReason,
    relicInstalled,
    relicReason,
    steelSpent,
    stoneSpent,
  };
}

// ============================================================================
// Wave 21 Track 1: Seasonal Frontier Fair & Colony Chronicle Pulse
// ============================================================================

function hasBuiltSocialVenue(s: GameState): boolean {
  const idx = getColonyIndex(s);
  for (const kind of ['tavern_bar', 'hearth_cafe', 'game_hall'] as const) {
    const tiles = idx.structureTiles[kind];
    if (tiles && tiles.some((t) => Boolean(t.structure && t.structure.hp > 0 && !((t.fire ?? 0) > 0.05)))) {
      return true;
    }
  }
  return false;
}

/**
 * Autopilot Seasonal Frontier Fair runner (Wave 21 Track 1):
 * Runs on seasonal milestone transitions (Day 15, 30, 45...) ONLY when hands-free
 * Autopilot is active (`handsFreeActive(s)`), colony has a built Tavern, Hearth Cafe,
 * or Entertainment Hall, ZERO active emergencies exist, surplus meals >= pop * 3,
 * and real silver >= SEASONAL_FAIR_SILVER_COST. Delegates to `triggerColonyFestival`
 * so all real meal/silver costs and festival cooldowns are strictly honored (zero freebies!).
 */
export function stepAutopilotSeasonalFrontierFair(
  s: GameState
): AutopilotSeasonalFairResult {
  if (!s || s.gameOver || s.victory) {
    return { hosted: false, reason: 'game_ended', mealsSpent: 0, silverSpent: 0 };
  }
  if (!handsFreeActive(s)) {
    return { hosted: false, reason: 'not_hands_free', mealsSpent: 0, silverSpent: 0 };
  }
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (day < 15 || day % 15 !== 0) {
    return { hosted: false, reason: 'not_seasonal_transition', mealsSpent: 0, silverSpent: 0 };
  }

  const clock = getOrCreateClock(s);
  if (clock.lastAutoFairDay >= day) {
    return { hosted: false, reason: 'already_hosted_today', mealsSpent: 0, silverSpent: 0 };
  }

  const campCrew = getLivingAtCampColonists(s);
  if (hasActiveColonyEmergency(s, campCrew)) {
    return { hosted: false, reason: 'emergency', mealsSpent: 0, silverSpent: 0 };
  }

  if (!hasBuiltSocialVenue(s)) {
    return { hosted: false, reason: 'no_social_venue', mealsSpent: 0, silverSpent: 0 };
  }

  const kind: ColonyFestivalKind =
    s.season === 'winter'
      ? 'winter_hearth'
      : s.season === 'autumn'
        ? 'harvest_feast'
        : 'founding_day';

  const elig = canHoldColonyFestival(s, kind);
  if (elig.cooldownRemainingDays > 0) {
    return { hosted: false, reason: 'cooldown', mealsSpent: 0, silverSpent: 0 };
  }
  if (elig.emergencyBlockers.length > 0) {
    return { hosted: false, reason: 'emergency', mealsSpent: 0, silverSpent: 0 };
  }

  const pop = Math.max(1, campCrew.length);
  const mealsNow = Math.floor(s.resources.meal ?? 0);
  if (mealsNow < pop * 3 || (!elig.allowed && elig.reason.startsWith('insufficient_meal'))) {
    return { hosted: false, reason: 'insufficient_meals', mealsSpent: 0, silverSpent: 0 };
  }
  if (!elig.allowed) {
    return { hosted: false, reason: 'ineligible', mealsSpent: 0, silverSpent: 0 };
  }

  const silverNow = Math.floor(s.resources.silver ?? 0);
  if (silverNow < SEASONAL_FAIR_SILVER_COST) {
    return { hosted: false, reason: 'insufficient_silver', mealsSpent: 0, silverSpent: 0 };
  }

  const res = triggerColonyFestival(s, kind);
  if (!res.ok || !res.festival) {
    return { hosted: false, reason: 'ineligible', mealsSpent: 0, silverSpent: 0 };
  }

  s.resources.silver = Math.max(0, (s.resources.silver ?? 0) - SEASONAL_FAIR_SILVER_COST);
  clock.lastAutoFairDay = day;
  trimLiveCampNews(s);

  return {
    hosted: true,
    reason: 'hosted',
    festivalKind: kind,
    festivalTitle: res.festival.title,
    mealsSpent: res.festival.mealsSpent,
    silverSpent: SEASONAL_FAIR_SILVER_COST,
  };
}

/**
 * Pure read-only Colony Chronicle Pulse (Wave 21 Track 1):
 * Returns up to 6 concise, 100% English highlights summarizing active Cultural Traditions,
 * Installed Relics, Open/Completed Guild Contracts, Multi-Generation Family milestones,
 * and active Seasonal Frontier Fairs. Guaranteed zero raw IDs and zero state mutation.
 */
export function buildColonyChroniclePulse(s: GameState): string[] {
  if (!s) return [];
  const lines: string[] = [];

  // 1. Active Cultural Traditions
  const activeTraditions = getActiveColonyTraditions(s);
  if (activeTraditions.length > 0 && lines.length < 6) {
    const labels = activeTraditions
      .map((id) => COLONY_TRADITION_CATALOG[id].label)
      .join(', ');
    lines.push(`Cultural Traditions (${activeTraditions.length}): ${labels}.`);
  }

  // 2. Installed (or recovered awaiting pedestal) Frontier Relics
  const relicsSummary = getInstalledRelicsSummary(s);
  if (relicsSummary.installedIds.length > 0 && lines.length < 6) {
    const labels = relicsSummary.installedIds
      .map((id) => `${FRONTIER_RELIC_CATALOG[id].name} (${FRONTIER_RELIC_CATALOG[id].effectLabel})`)
      .join(', ');
    lines.push(`Installed Relics (${relicsSummary.installedIds.length}): ${labels}.`);
  } else if (relicsSummary.pendingInstallIds.length > 0 && lines.length < 6) {
    const labels = relicsSummary.pendingInstallIds
      .map((id) => FRONTIER_RELIC_CATALOG[id].name)
      .join(', ');
    lines.push(`Recovered Relics (${relicsSummary.pendingInstallIds.length}): ${labels} awaiting mounting.`);
  }

  // 3. Open & Completed Artisan Guild Contracts
  const completedContracts = (s.artisanContracts ?? []).filter(
    (c) => c && c.status === 'completed'
  );
  if (completedContracts.length > 0 && lines.length < 6) {
    const latest = completedContracts[completedContracts.length - 1];
    const totalSilver = completedContracts.reduce(
      (sum, c) => sum + Math.max(0, Math.floor(c.silverPayout ?? 0)),
      0
    );
    lines.push(
      `Completed Guild Contracts (${completedContracts.length}): ${totalSilver} Silver earned; latest delivery of ${latest.quantityRequired} ${latest.itemLabel} to ${latest.factionName}.`
    );
  }
  const openContracts = getOpenArtisanContracts(s);
  if (openContracts.length > 0 && lines.length < 6) {
    const ready = openContracts.find(
      (c) => getArtisanContractInventoryCount(s, c) >= c.quantityRequired
    );
    const featured = ready ?? openContracts[0];
    const prefix = ready
      ? 'Open Guild Contract Ready'
      : `Open Guild Contracts (${openContracts.length})`;
    lines.push(
      `${prefix}: ${featured.quantityRequired} ${featured.itemLabel} for ${featured.factionName} (+${featured.silverPayout} Silver).`
    );
  }

  // 4. Multi-Generation Family Milestones (Gen-2+, mentorships, named heirlooms)
  const tree = getFamilyTreeSummary(s);
  const gen2Count = Object.entries(tree.generationCounts).reduce(
    (sum, [genStr, count]) => (Number(genStr) >= 2 ? sum + count : sum),
    0
  );
  if ((gen2Count > 0 || tree.mentorshipPairs.length > 0) && lines.length < 6) {
    const houseCount = Math.max(1, tree.totalFamilies);
    if (gen2Count > 0) {
      const mentorSuffix =
        tree.mentorshipPairs.length > 0
          ? ` and ${tree.mentorshipPairs.length} ${tree.mentorshipPairs.length === 1 ? 'mentorship' : 'mentorships'}`
          : '';
      lines.push(
        `Family Legacy: ${gen2Count} Gen-2${tree.highestGeneration > 2 ? '+' : ''} ${gen2Count === 1 ? 'child' : 'children'} across ${houseCount} ${houseCount === 1 ? 'house' : 'houses'}${mentorSuffix}.`
      );
    } else {
      lines.push(
        `Hearth Mentorship: ${tree.mentorshipPairs.length} active craft ${tree.mentorshipPairs.length === 1 ? 'pairing' : 'pairings'} across ${houseCount} ${houseCount === 1 ? 'house' : 'houses'}.`
      );
    }
  }
  const latestHeirloom =
    tree.heirlooms.length > 0 ? tree.heirlooms[tree.heirlooms.length - 1] : null;
  if (latestHeirloom && lines.length < 6) {
    lines.push(`Family Heirloom: "${latestHeirloom.itemName}" (${latestHeirloom.houseName}).`);
  }

  // 5. Active Seasonal Fair / Festival Day (if space remains)
  if (isColonyFestivalDay(s) && lines.length < 6) {
    const festHistory = (s as BridgeAugmentedState).civicPolitics16?.festivalHistory ?? [];
    let todayFest: (typeof festHistory)[number] | undefined;
    for (let i = festHistory.length - 1; i >= 0; i--) {
      if (festHistory[i].day === s.day) {
        todayFest = festHistory[i];
        break;
      }
    }
    lines.push(
      todayFest
        ? `Seasonal Fair: ${todayFest.title} (${todayFest.participantIds.length} celebrating).`
        : 'Seasonal Fair: Colony festival active.'
    );
  }

  // Clean English fallback for pristine Day 1 colonies
  if (lines.length === 0) {
    const livingPop = (s.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead).length;
    const colonyTitle = (s.colonyName || 'Frontier Settlement').trim();
    const seasonWord =
      typeof s.season === 'string' && s.season.length > 0
        ? s.season.charAt(0).toUpperCase() + s.season.slice(1).toLowerCase()
        : 'Spring';
    lines.push(
      `Day ${Math.max(1, Math.floor(s.day ?? 1))} Chronicle: ${livingPop} ${livingPop === 1 ? 'colonist' : 'colonists'} building ${colonyTitle} in ${seasonWord}.`
    );
  }

  return lines.slice(0, 6);
}

// ============================================================================
// Wave 22 Track 5: Autonomous Leader Caravan Trading (Hands-Free Autopilot)
// ============================================================================

const LEADER_TRADE_LABELS: Record<ExtendedResourceType, string> = {
  wood: 'Wood',
  stone: 'Stone',
  steel: 'Steel',
  raw_food: 'Raw Food',
  meal: 'Meals',
  medicine: 'Medicine',
  silver: 'Silver',
  component: 'Components',
  chemfuel: 'Chemfuel',
};

/**
 * Autonomous Leader Caravan Trading (Wave 22 Track 5):
 * Runs ONLY when hands-free Autopilot is active (`handsFreeActive(s)`), a Frontier
 * Trader caravan is visiting (`s.trader?.available`), and ZERO active emergencies exist.
 * Strictly capped at 1 trade pass per trader arrival, protects pending `weaponQueue`
 * steel/wood spend (Suite 110), uses real colony Silver & real trader stock via atomic
 * `executeTrade(s, offer.id)` (zero freebies, zero arbitrage), and logs a crisp
 * Leader trade announcement without pausing or asking the player for clicks.
 */
export function stepAutopilotLeaderTrading(s: GameState): AutopilotLeaderTradeResult {
  if (!s || s.gameOver || s.victory) {
    return { traded: false, reason: 'game_ended', trades: [], netSilverDelta: 0 };
  }
  if (!handsFreeActive(s) || s.autopilot?.enabled !== true) {
    return { traded: false, reason: 'not_hands_free', trades: [], netSilverDelta: 0 };
  }
  if (s.care?.active?.kind === 'trader') {
    return { traded: false, reason: 'no_eligible_trade', trades: [], netSilverDelta: 0 };
  }
  if (!s.trader?.available || TRADE_OFFERS.length === 0) {
    return { traded: false, reason: 'no_trader', trades: [], netSilverDelta: 0 };
  }

  const visitKey =
    s.trader.visitId ??
    `${s.trader.name || 'frontier_caravan'}_${Math.floor(s.trader.leavesAt ?? 0)}`;
  const clock = getOrCreateClock(s);
  if (clock.tradedCaravanVisitKeys.has(visitKey)) {
    return {
      traded: false,
      reason: 'already_traded_visit',
      visitKey,
      trades: [],
      netSilverDelta: 0,
    };
  }

  const campCrew = getLivingAtCampColonists(s);
  if (hasActiveColonyEmergency(s, campCrew)) {
    return {
      traded: false,
      reason: 'emergency',
      visitKey,
      trades: [],
      netSilverDelta: 0,
    };
  }

  const pop = Math.max(1, campCrew.length);
  const hasPendingWeaponOrders = weaponQueue(s).length > 0;
  const trades: AutopilotLeaderTradeItem[] = [];
  const soldResources = new Set<ExtendedResourceType>();
  let netSilverDelta = 0;

  const tryOffer = (offerId: string): boolean => {
    const offer = TRADE_OFFERS.find((o) => o.id === offerId);
    if (!offer) return false;
    if (offer.side === 'buy' && soldResources.has(offer.resource)) return false;
    const silverBefore = s.resources.silver ?? 0;
    const resourceBefore = s.resources[offer.resource] ?? 0;
    if (!executeTrade(s, offer.id)) return false;
    const silverDelta = (s.resources.silver ?? 0) - silverBefore;
    const quantity = Math.abs((s.resources[offer.resource] ?? 0) - resourceBefore);
    trades.push({
      offerId: offer.id,
      side: offer.side,
      resource: offer.resource,
      quantity: quantity > 0 ? quantity : offer.quantity,
      silverDelta,
    });
    netSilverDelta += silverDelta;
    if (offer.side === 'sell') soldResources.add(offer.resource);
    return true;
  };

  // 1. Sell genuine surpluses first to grow colony Silver organically
  if (!hasPendingWeaponOrders && (s.resources.wood ?? 0) > 120) {
    tryOffer('sell_wood');
  }
  if ((s.resources.stone ?? 0) > 90) {
    tryOffer('sell_stone');
  }
  const availableMeals = (s.resources.meal ?? 0) - mealHeld(s);
  const hasSurplusFood =
    availableMeals >= Math.max(20, pop * 5) ||
    ((s.resources.raw_food ?? 0) > 80 && availableMeals >= pop * 3 + 5);
  if (hasSurplusFood) {
    tryOffer('sell_meals');
  }

  // 2. Buy genuinely needed supplies using real Silver & real trader stock
  const effectiveFood = availableMeals + (s.resources.raw_food ?? 0) * 0.5;
  if (effectiveFood < pop * 2 && (s.resources.silver ?? 0) >= 60) {
    tryOffer('buy_meals');
  }
  if ((s.resources.medicine ?? 0) < pop + 2) {
    tryOffer('buy_meds');
  }
  if ((s.resources.steel ?? 0) < 25 && (s.resources.silver ?? 0) >= 90) {
    tryOffer('buy_steel');
  }

  if (trades.length === 0) {
    return {
      traded: false,
      reason: 'no_eligible_trade',
      visitKey,
      trades: [],
      netSilverDelta: 0,
    };
  }

  clock.tradedCaravanVisitKeys.add(visitKey);
  if (clock.tradedCaravanVisitKeys.size > 16) {
    const oldest = clock.tradedCaravanVisitKeys.values().next().value;
    if (oldest !== undefined) clock.tradedCaravanVisitKeys.delete(oldest);
  }

  const parts = trades.map((t) => {
    const verb = t.side === 'buy' ? 'bought' : 'sold';
    const sign = t.silverDelta >= 0 ? '+' : '';
    return `${verb} ${t.quantity} ${LEADER_TRADE_LABELS[t.resource]} (${sign}${t.silverDelta} Silver)`;
  });
  const summary = `👑 Leader traded with visiting caravan: ${parts.join(', ')}.`;
  const leader =
    campCrew.find((p) => p.id === s.mayorId) ??
    campCrew.find((p) => p.isMayor) ??
    campCrew[0];

  if (leader) {
    addAlert(s, 'Leader Caravan Trade', summary, 'good', leader.x, leader.y);
    announce(s, {
      actor: leader,
      category: 'market',
      title: 'Leader Caravan Trade',
      text: summary,
      plan: `leader_trade_${visitKey}`,
    });
    trimLiveCampNews(s);
    emitLiving(s, {
      kind: 'effect',
      actor: leader.id,
      action: 'leader_trade',
      plan: `leader_trade_${visitKey}`,
      text: summary,
      x: leader.x,
      y: leader.y,
    });
  }

  return {
    traded: true,
    reason: 'traded',
    visitKey,
    trades,
    netSilverDelta,
    summary,
  };
}

// ============================================================================
// Wave 24 Track 3: Safe, Conservative Autopilot World Diplomacy
// ============================================================================

const AUTOPILOT_DIPLOMACY_GIFT_SILVER = 25;
const AUTOPILOT_DIPLOMACY_GIFT_CADENCE_DAYS = 3;

/**
 * Safe, conservative Autopilot diplomacy driver (Wave 24 Track 3):
 * - Runs ONLY when hands-free Autopilot is active (`state.autopilot?.enabled === true` &
 *   `handsFreeActive(state)`) and `s.care?.active?.kind !== 'trader'` (preserving Suite 61 & 64).
 * - Severe raid defense: when `>= 3` active non-withdrawing raiders threaten camp OR a colonist
 *   is downed during an active raid, and an allied faction has `goodwill >= 65`, calls
 *   `requestAlliedAid` (spending real goodwill, zero freebies).
 * - Peaceful alliance building: when peaceful (`day >= 5`, `silver >= 280`, `meal >= 40`, no raid
 *   or emergency, and 3-day cadence elapsed), sends a modest `25` Silver diplomatic gift to a
 *   neutral/friendly neighbor (`goodwill 20..74`).
 */
export function stepAutopilotDiplomacy(s: GameState): AutopilotDiplomacyResult {
  if (!s || s.gameOver || s.victory) {
    return {
      action: 'none',
      reason: 'game_ended',
      silverSpent: 0,
      goodwillDelta: 0,
      spawnedRangerIds: [],
    };
  }
  if (!handsFreeActive(s) || s.autopilot?.enabled !== true) {
    return {
      action: 'none',
      reason: 'not_autopilot',
      silverSpent: 0,
      goodwillDelta: 0,
      spawnedRangerIds: [],
    };
  }
  if (s.care?.active?.kind === 'trader') {
    return {
      action: 'none',
      reason: 'care_trader_active',
      silverSpent: 0,
      goodwillDelta: 0,
      spawnedRangerIds: [],
    };
  }

  const factions = s.factions ?? [];
  if (factions.length === 0) {
    return {
      action: 'none',
      reason: 'no_eligible_action',
      silverSpent: 0,
      goodwillDelta: 0,
      spawnedRangerIds: [],
    };
  }

  const campCrew = getLivingAtCampColonists(s);
  const activeRaiders = getActiveRaidAttackers(s);

  // 1. Severe raid military aid call (only on genuine active non-withdrawing raid)
  if (activeRaiders.length > 0) {
    const hasDownedColonist = campCrew.some((p) => p.downed);
    if (activeRaiders.length >= 3 || hasDownedColonist) {
      const allies = factions
        .filter(
          (f) =>
            f.kind !== 'pirate' &&
            f.kind !== 'mech' &&
            !(f.isEchoColony && f.strength <= 0) &&
            f.goodwill >= ALLIED_AID_MIN_GOODWILL
        )
        .sort((a, b) => b.goodwill - a.goodwill || a.id.localeCompare(b.id));

      for (const ally of allies) {
        const res = requestAlliedAid(s, ally.id);
        if (res.ok) {
          return {
            action: 'allied_aid',
            reason: 'allied_aid_dispatched',
            factionId: ally.id,
            factionName: ally.name,
            silverSpent: 0,
            goodwillDelta: -res.goodwillSpent,
            spawnedRangerIds: res.spawnedIds,
          };
        }
      }
    }
    return {
      action: 'none',
      reason: 'no_eligible_action',
      silverSpent: 0,
      goodwillDelta: 0,
      spawnedRangerIds: [],
    };
  }

  // 2. Peaceful surplus cultivation: modest 25 Silver gift to a neighbor (goodwill 20..74)
  if (hasActiveColonyEmergency(s, campCrew)) {
    return {
      action: 'none',
      reason: 'no_eligible_action',
      silverSpent: 0,
      goodwillDelta: 0,
      spawnedRangerIds: [],
    };
  }

  const availableMeals = (s.resources.meal ?? 0) - mealHeld(s);
  if (
    s.day < 5 ||
    (s.resources.silver ?? 0) < 280 ||
    (s.resources.meal ?? 0) < 40 ||
    availableMeals < 40
  ) {
    return {
      action: 'none',
      reason: 'no_eligible_action',
      silverSpent: 0,
      goodwillDelta: 0,
      spawnedRangerIds: [],
    };
  }

  const clock = getOrCreateClock(s);
  if (
    clock.lastAutoDiplomacyGiftDay > 0 &&
    s.day - clock.lastAutoDiplomacyGiftDay < AUTOPILOT_DIPLOMACY_GIFT_CADENCE_DAYS
  ) {
    return {
      action: 'none',
      reason: 'cooldown',
      silverSpent: 0,
      goodwillDelta: 0,
      spawnedRangerIds: [],
    };
  }

  const neighbors = factions
    .filter(
      (f) =>
        f.kind !== 'pirate' &&
        f.kind !== 'mech' &&
        !(f.isEchoColony && f.strength <= 0) &&
        f.goodwill >= 20 &&
        f.goodwill <= 74
    )
    .sort((a, b) => b.goodwill - a.goodwill || a.id.localeCompare(b.id));

  for (const neighbor of neighbors) {
    const res = dispatchDiplomaticGift(s, neighbor.id, 'silver', AUTOPILOT_DIPLOMACY_GIFT_SILVER);
    if (res.ok) {
      clock.lastAutoDiplomacyGiftDay = s.day;
      return {
        action: 'diplomatic_gift',
        reason: 'diplomatic_gift_sent',
        factionId: neighbor.id,
        factionName: neighbor.name,
        silverSpent: res.quantitySent,
        goodwillDelta: res.goodwillGain,
        spawnedRangerIds: [],
      };
    }
  }

  return {
    action: 'none',
    reason: 'no_eligible_action',
    silverSpent: 0,
    goodwillDelta: 0,
    spawnedRangerIds: [],
  };
}

// ============================================================================
// Wave 26 Track 2: Live Livestock Ranching & Captive/Warden Governance Bridge
// ============================================================================

const AUTOPILOT_LIVESTOCK_BUY_CADENCE_DAYS = 3;
const AUTOPILOT_MAX_HELD_CAPTIVES = 3;

/**
 * Live Livestock Ranching & Captive/Warden Governance driver (Wave 26 Track 2):
 * - On day rollover, invokes `stepAnimalHusbandryDailyBridge(s)` ONLY when living livestock
 *   exist (100% no-op on animal-free colonies, preserving legacy tests).
 * - Under Hands-Free Autopilot ONLY (`handsFreeActive(s) && s.autopilot?.enabled === true`
 *   and `s.care?.active?.kind !== 'trader'`, preserving Suite 61 & Suite 64):
 *   - Peaceful surplus starter ranching (`day >= 6`, `silver >= 320`, `meal >= 35`,
 *     `livestockCount < 2`): buys 1 starter `goat` or `chicken` using real Silver (`buyLivestock`).
 *   - Safe post-raid detention of downed living non-withdrawing raiders (honors tribute truce).
 *   - Daily warden care on held captives (`recordCaptiveTreatment`, spending 1 real meal when
 *     `meal >= 12`) and clean non-blocking resolution (`recruit` / `ransom` / `release`).
 */
export function stepLiveRanchAndCaptives(
  s: GameState,
  opts?: { dailyDue?: boolean }
): LiveRanchAndCaptivesStepResult {
  const result: LiveRanchAndCaptivesStepResult = {
    dailyHusbandryStepped: false,
    harvestedRawFood: 0,
    convertedCloth: 0,
    autopilotAction: 'none',
    silverSpent: 0,
    captivesCaptured: [],
    captivesCared: [],
    captivesResolved: [],
  };

  if (!s || s.gameOver || s.victory) {
    return result;
  }

  const clock = getOrCreateClock(s);
  const dailyDue = opts?.dailyDue ?? true;

  // 1. Daily livestock yields (milk/eggs -> raw_food, wool -> cloth) when living livestock exist
  const hasLivingLivestock = Boolean(
    s.animalHusbandry?.version === 1 &&
      s.animalHusbandry.animals.some((a) => !a.dead && a.kind === 'livestock')
  );
  if (dailyDue && hasLivingLivestock) {
    const hRes = stepAnimalHusbandryDailyBridge(s);
    if (hRes) {
      result.dailyHusbandryStepped = true;
      result.harvestedRawFood = Number((hRes.harvestedMilk + hRes.harvestedEggs).toFixed(2));
      result.convertedCloth = hRes.convertedCloth ?? 0;
    }
  }

  // 1b. Daily probation integration for already-recruited captives (only if store exists)
  const aug = s as BridgeAugmentedState;
  if (dailyDue && aug.everydayBonds16?.captives && clock.lastCaptiveIntegrationDay < s.day) {
    clock.lastCaptiveIntegrationDay = s.day;
    for (const cap of Object.values(aug.everydayBonds16.captives)) {
      if (cap && cap.status === 'recruited' && cap.integrationStage === 'probation') {
        advanceCaptiveIntegration(s, cap.pawnId, 1);
      }
    }
  }

  // 2. Hands-Free Autopilot ONLY governance (strictly silent in manual mode & active trader care)
  if (
    !handsFreeActive(s) ||
    s.autopilot?.enabled !== true ||
    s.care?.active?.kind === 'trader'
  ) {
    return result;
  }

  const campCrew = getLivingAtCampColonists(s);
  if (campCrew.length === 0) {
    return result;
  }
  const activeRaiders = getActiveRaidAttackers(s);
  const emergency = hasActiveColonyEmergency(s, campCrew);
  const peaceful = activeRaiders.length === 0 && !emergency;

  // 3. Peaceful Autopilot starter livestock acquisition & care (real Silver, zero freebies)
  if (peaceful) {
    const ranch = getLivestockRanchSummary(s);
    const availableMeals = (s.resources.meal ?? 0) - mealHeld(s);
    const buyCadenceReady =
      clock.lastAutoLivestockDay === 0 ||
      s.day - clock.lastAutoLivestockDay >= AUTOPILOT_LIVESTOCK_BUY_CADENCE_DAYS;

    if (
      s.day >= 6 &&
      (s.resources.silver ?? 0) >= 320 &&
      (s.resources.meal ?? 0) >= 35 &&
      availableMeals >= 35 &&
      ranch.livestockCount < 2 &&
      buyCadenceReady
    ) {
      const hasGoat = ranch.animals.some((a) => a.species === 'goat');
      const species: PurchasableLivestockSpecies = hasGoat ? 'chicken' : 'goat';
      const buyRes = buyLivestock(s, species);
      if (buyRes.ok) {
        clock.lastAutoLivestockDay = s.day;
        result.autopilotAction = 'bought_livestock';
        result.purchasedSpecies = species;
        result.silverSpent = buyRes.costSilver;
      }
    } else if (ranch.livestockCount > 0 && clock.lastAutoLivestockTendDay < s.day) {
      const needy = ranch.animals
        .filter((a) => a.care < 55)
        .sort((a, b) => a.care - b.care || a.id.localeCompare(b.id))[0];
      const handler = campCrew
        .filter((p) => !p.downed)
        .sort(
          (a, b) =>
            (b.skills.growing + b.skills.medical) - (a.skills.growing + a.skills.medical) ||
            a.id.localeCompare(b.id)
        )[0];
      if (needy && handler) {
        const tendRes = tendAnimal(s, needy.id, handler.id);
        if (tendRes.ok) {
          clock.lastAutoLivestockTendDay = s.day;
          result.autopilotAction = 'tended_livestock';
        }
      }
    }
  }

  // 4. Autopilot safe detention, warden care & non-blocking captive resolution
  if (activeRaiders.length === 0) {
    const warden = campCrew
      .filter((p) => !p.downed)
      .sort(
        (a, b) =>
          (b.skills.intellectual + b.skills.medical) -
            (a.skills.intellectual + a.skills.medical) || a.id.localeCompare(b.id)
      )[0];

    if (warden) {
      // 4a. Safely detain downed living non-withdrawing raiders when colony is not in emergency
      let roster = getCaptiveRosterSummary(s);
      if (peaceful && roster.totalHeld < AUTOPILOT_MAX_HELD_CAPTIVES) {
        const existingCaptives = aug.everydayBonds16?.captives ?? {};
        const downedRaiders = s.pawns
          .filter(
            (p) =>
              p.faction === 'raider' &&
              !p.dead &&
              p.downed &&
              isAtCamp(p) &&
              !p.fleeing &&
              !isWithdrawingUnderTruce(p) &&
              !existingCaptives[p.id]
          )
          .sort((a, b) => a.id.localeCompare(b.id));

        const slots = Math.max(0, AUTOPILOT_MAX_HELD_CAPTIVES - roster.totalHeld);
        for (const raider of downedRaiders.slice(0, slots)) {
          const capRes = captureDownedRaider(s, raider.id, warden.id);
          if (capRes.ok) {
            result.captivesCaptured.push(raider.id);
          }
        }
        if (result.captivesCaptured.length > 0) {
          roster = getCaptiveRosterSummary(s);
        }
      }

      // 4b. Advance warden care (using real meals when meal >= 12) and resolve ready captives
      if (roster.totalHeld > 0) {
        let colonySize = campCrew.length;
        for (const entry of roster.held) {
          const lastCareDay = clock.lastCaptiveCareDayById.get(entry.pawnId) ?? 0;
          if (lastCareDay < s.day) {
            const availMeals = (s.resources.meal ?? 0) - mealHeld(s);
            if ((s.resources.meal ?? 0) >= 12 && availMeals >= 12) {
              s.resources.meal = Number(Math.max(0, s.resources.meal - 1).toFixed(2));
              const careRes = recordCaptiveTreatment(s, entry.pawnId, 'humane_meal');
              if (careRes.ok) {
                if (entry.daysHeld >= 1 && !entry.canRecruit) {
                  recordCaptiveTreatment(s, entry.pawnId, 'respectful_talk');
                }
                clock.lastCaptiveCareDayById.set(entry.pawnId, s.day);
                result.captivesCared.push(entry.pawnId);
              }
            }
          }

          // Re-evaluate fresh readiness after daily care (zero blocking popups)
          const fresh = getCaptiveRosterSummary(s).held.find((c) => c.pawnId === entry.pawnId);
          if (!fresh) continue;

          const freeBeds = countShelteredBedsAndFreeBeds(s).freeBeds.length;
          if (
            fresh.canRecruit &&
            colonySize < 10 &&
            freeBeds > 0 &&
            (s.resources.meal ?? 0) >= 12
          ) {
            const neg = executeCaptiveNegotiation(s, fresh.pawnId, 'recruit', warden.id);
            if (neg.ok) {
              colonySize += 1;
              clock.lastCaptiveCareDayById.delete(fresh.pawnId);
              result.captivesResolved.push({ pawnId: fresh.pawnId, option: 'recruit' });
            }
          } else if (fresh.canRansom && fresh.daysHeld >= 2) {
            const neg = executeCaptiveNegotiation(s, fresh.pawnId, 'ransom', warden.id);
            if (neg.ok) {
              clock.lastCaptiveCareDayById.delete(fresh.pawnId);
              result.captivesResolved.push({
                pawnId: fresh.pawnId,
                option: 'ransom',
                silverGained: neg.silverGained,
              });
            }
          } else if (fresh.canRelease && fresh.daysHeld >= 3) {
            const neg = executeCaptiveNegotiation(s, fresh.pawnId, 'release', warden.id);
            if (neg.ok) {
              clock.lastCaptiveCareDayById.delete(fresh.pawnId);
              result.captivesResolved.push({
                pawnId: fresh.pawnId,
                option: 'release',
                goodwillDelta: neg.goodwillDelta,
              });
            }
          }
        }
      }
    }
  }

  return result;
}

// ============================================================================
// Wave 30 P0 Live Wiring: Living Expansion Metadata, Day-61 Proactive Steward,
// Grounded Inter-AI Council Stream, Grand World, Professions, Market & Faith
// ============================================================================

const LIVE_AI_MIND_PERSIST_THOUGHTS = 3;
const LIVE_AI_MIND_PERSIST_DIALOGUES = 4;
const LIVE_AI_MIND_PERSIST_MAX_BYTES = 1100;
const LIVE_GRAND_WORLD_PERSIST_CHRONICLE = 3;

interface LivingExpansionRuntimeCache {
  aiMind?: AiMindStreamState;
  aiMindSourceRef?: unknown;
  grandWorld?: GrandWorldMapState;
  grandWorldSourceRef?: CompactGrandWorldSave;
  professions?: ColonyProfessionRosterSummary;
  professionsKey?: string;
  domesticEconomyFallback?: DomesticEconomyState;
  ideoligionFallback?: IdeoligionFaithState;
  offensiveAssault?: TacticalAssaultState | null;
  offensiveAssaultSourceRef?: SerializedTacticalAssault;
  acn?: ArchitectCleanerNightlifeState;
  acnSourceRef?: string;
  gov?: GovernmentCivilWarState;
  govSourceRef?: string;
  mayorPets?: MayorPetsCivState;
  mayorPetsSourceRef?: string;
  frontierTransport?: FrontierTransportState;
  frontierTransportSourceRef?: string;
  emergentSandbox?: EmergentSandboxState;
  emergentSandboxSourceRef?: string;
  federation?: FederationState;
  federationSourceRef?: CompactFederationSave;
  structuresTemp?: StructuresTempState;
  structuresTempSourceRef?: CompactStructuresTempSave;
  commsOrbital?: CommsOrbitalPodsState;
  commsOrbitalSourceRef?: CompactCommsOrbitalPodsSave;
  anomalyOdyssey?: AnomalyOdysseyState;
  anomalyOdysseySourceRef?: SerializedAnomalyOdysseyStateV1;
  norlandCourt?: LiveNorlandCourtState;
  norlandCourtSourceRef?: CompactNorlandCourtSave;
  strategicSiege?: StrategicSiegeState;
  strategicSiegeSourceRef?: CompactStrategicSiegeSave;
}

const expansionRuntimeCache = new WeakMap<GameState, LivingExpansionRuntimeCache>();

function getExpansionCache(s: GameState): LivingExpansionRuntimeCache {
  let cache = expansionRuntimeCache.get(s);
  if (!cache) {
    cache = {};
    expansionRuntimeCache.set(s, cache);
  }
  return cache;
}

function ensureLivingExpansionStorage(s: GameState): LivingExpansionStorage {
  const aug = s as BridgeAugmentedState;
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {
      version: 1,
      lastExpansionDay: 0,
    };
  }
  return aug.livingExpansion;
}

function encodeCompactAiMindForSave(
  stream: AiMindStreamState,
  aggressivePrune = false
): unknown {
  let maxThoughts = aggressivePrune ? 2 : LIVE_AI_MIND_PERSIST_THOUGHTS;
  let maxDialogues = aggressivePrune ? 4 : LIVE_AI_MIND_PERSIST_DIALOGUES;
  const byteBudget = aggressivePrune ? 1200 : LIVE_AI_MIND_PERSIST_MAX_BYTES;

  let json = '';
  for (;;) {
    const trimmed: AiMindStreamState = {
      thoughts: stream.thoughts.slice(-maxThoughts),
      dialogues: stream.dialogues.slice(-maxDialogues),
      nextId: stream.nextId,
    };
    json = serializeAiMindStream(trimmed);
    if (json.length <= byteBudget || (maxThoughts <= 1 && maxDialogues <= 2)) {
      break;
    }
    if (maxDialogues > maxThoughts * 2) {
      maxDialogues = Math.max(2, maxDialogues - 2);
    } else {
      maxThoughts = Math.max(1, maxThoughts - 1);
      maxDialogues = Math.max(2, maxDialogues - 2);
    }
  }

  try {
    return JSON.parse(json);
  } catch {
    return {
      thoughts: stream.thoughts.slice(-1),
      dialogues: stream.dialogues.slice(-2),
      nextId: stream.nextId,
    };
  }
}

function encodeCompactGrandWorldForSave(
  world: GrandWorldMapState,
  aggressivePrune = false
): CompactGrandWorldSave {
  const compact = serializeGrandWorldMap(world);
  const maxChronicle = aggressivePrune ? 2 : LIVE_GRAND_WORLD_PERSIST_CHRONICLE;
  if (compact.ch.length > maxChronicle) {
    compact.ch = compact.ch.slice(-maxChronicle);
  }
  return compact;
}

function pruneDomesticEconomyInPlace(
  s: GameState,
  econ: DomesticEconomyState,
  aggressivePrune = false
): void {
  const livingIds = new Set<string>();
  for (const p of s.pawns ?? []) {
    if (p.faction === 'colony' && !p.dead) livingIds.add(p.id);
  }
  const hasLivingColony = livingIds.size > 0;
  for (const [id, bal] of Object.entries(econ.wallets)) {
    if (!Number.isFinite(bal) || (bal <= 0 && !livingIds.has(id))) {
      delete econ.wallets[id];
      continue;
    }
    if (aggressivePrune) {
      if (hasLivingColony && !livingIds.has(id)) {
        delete econ.wallets[id];
      } else {
        econ.wallets[id] = Math.max(0, Math.round(bal));
      }
    }
  }
  if (aggressivePrune) {
    econ.externalSpeculationPressure = Math.max(
      0,
      Math.min(100, Math.round(econ.externalSpeculationPressure ?? 0))
    );
    econ.treasurySilver = Math.max(0, Math.round(econ.treasurySilver ?? 0));
    if (econ.marketCapSaturation && typeof econ.marketCapSaturation === 'object') {
      for (const key of Object.keys(econ.marketCapSaturation) as Array<
        keyof typeof econ.marketCapSaturation
      >) {
        const val = econ.marketCapSaturation[key];
        econ.marketCapSaturation[key] = Number.isFinite(val)
          ? Math.round(val * 100) / 100
          : 0;
      }
    }
  }
}

function trimDomesticEconomyStage2InPlace(s: GameState, econ: DomesticEconomyState): void {
  pruneDomesticEconomyInPlace(s, econ, true);
  // Zero-balance wallets default to 0 on read; omit empty wallets in Stage-2 tight budget
  for (const [id, bal] of Object.entries(econ.wallets)) {
    if (!Number.isFinite(bal) || bal <= 0) {
      delete econ.wallets[id];
    }
  }
}

function pruneIdeoligionInPlace(
  s: GameState,
  faith: IdeoligionFaithState,
  aggressivePrune = false
): void {
  const currentDay = Math.max(1, Math.floor(s.day ?? 1));
  for (const [ritualId, untilDay] of Object.entries(faith.ritualCooldownUntilDay)) {
    if (typeof untilDay !== 'number' || !Number.isFinite(untilDay) || untilDay <= currentDay) {
      delete faith.ritualCooldownUntilDay[ritualId as keyof typeof faith.ritualCooldownUntilDay];
    }
  }
  if (faith.activeRitualBuff && currentDay > faith.activeRitualBuff.expiresDay) {
    faith.activeRitualBuff = null;
  }
  if (faith.matriarch?.activeProphecy?.resolved) {
    faith.matriarch.activeProphecy = null;
  }
  const entries = Object.entries(faith.colonists);
  const livingIds = new Set<string>();
  for (const p of s.pawns ?? []) {
    if (p.faction === 'colony' && !p.dead) livingIds.add(p.id);
  }
  const hasLivingColony = livingIds.size > 0;

  if (aggressivePrune) {
    for (const [id, cf] of entries) {
      if (hasLivingColony && !livingIds.has(id)) {
        delete faith.colonists[id];
        continue;
      }
      cf.certainty = Math.max(0, Math.min(100, Math.round(cf.certainty)));
      cf.worshipNeed = Math.max(0, Math.min(100, Math.round(cf.worshipNeed)));
      cf.lastWorshipDay = Math.max(0, Math.floor(cf.lastWorshipDay));
    }
  } else if (entries.length > 14 && hasLivingColony) {
    for (const [id, cf] of entries) {
      if (!livingIds.has(id) && !cf.role) {
        delete faith.colonists[id];
      }
    }
  }
}

function trimIdeoligionStage2InPlace(s: GameState, faith: IdeoligionFaithState): void {
  pruneIdeoligionInPlace(s, faith, true);
  // Preserve 100% of specialist roles, rival-creed colonists, and core creed/Matriarch state;
  // cap redundant default-creed non-specialist entries to 4 (re-registered automatically on next day).
  const entries = Object.entries(faith.colonists).sort((a, b) => a[0].localeCompare(b[0]));
  let keptDefault = 0;
  for (const [id, cf] of entries) {
    const isSpecial = Boolean(cf.role) || cf.creedId !== faith.colonyCreed;
    if (isSpecial) continue;
    keptDefault += 1;
    if (keptDefault > 4) {
      delete faith.colonists[id];
    }
  }
}

function countDamagedColonyStructures(s: GameState): number {
  const idx = getColonyIndex(s);
  let count = 0;
  for (const list of Object.values(idx.structureTiles)) {
    if (!Array.isArray(list)) continue;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t.structure && t.structure.hp < t.structure.maxHp && t.designation !== 'deconstruct') {
        count += 1;
      }
    }
  }
  return count;
}

function buildProfessionInputs(
  s: GameState,
  persistedMap?: Record<string, ProfessionId>
): ProfessionColonistInput[] {
  const captives = (s as BridgeAugmentedState).everydayBonds16?.captives ?? {};
  const list: ProfessionColonistInput[] = [];
  for (const p of s.pawns ?? []) {
    if (p.faction !== 'colony') continue;
    const cap = captives[p.id];
    const isCaptive = Boolean(cap && cap.status === 'held');
    list.push({
      id: p.id,
      name: p.name,
      skills: p.skills ?? {},
      passions: p.passions,
      age: p.age,
      isYouth: p.isYouth,
      dead: p.dead,
      downed: p.downed,
      isCaptive,
      currentProfession: persistedMap?.[p.id] ?? null,
      trait: p.trait,
    });
  }
  return list;
}

function buildColonyProfessionNeeds(s: GameState): ColonyProfessionNeeds {
  const campCrew = getLivingAtCampColonists(s);
  const idx = getColonyIndex(s);
  const activeRaiders = getActiveRaidAttackers(s);
  const captivesCount = getCaptiveRosterSummary(s).totalHeld;
  const effectiveMeals =
    Math.floor(s.resources?.meal ?? 0) + Math.floor((s.resources?.raw_food ?? 0) * 0.5);
  const woundedCount = campCrew.filter(
    (p) => p.downed || p.bleeding > 0 || p.hp < p.maxHp * 0.8 || Boolean(p.illness)
  ).length;
  const avgMood =
    campCrew.length > 0
      ? campCrew.reduce((acc, p) => acc + (p.mood ?? 70), 0) / campCrew.length
      : 70;
  const damagedCount = countDamagedColonyStructures(s);
  const blueprintsCount = idx.blueprints?.length ?? 0;

  return {
    foodShortage: effectiveMeals < Math.max(4, campCrew.length * 2),
    constructionBacklog: blueprintsCount + damagedCount,
    woundedCount,
    captivesCount,
    raidThreat:
      activeRaiders.length > 0
        ? 85
        : Math.min(75, (s.raidsDefeated ?? 0) * 10 + ((s.day ?? 1) >= 10 ? 25 : 10)),
    oreShortage: (s.resources?.steel ?? 0) < 60 || (s.resources?.stone ?? 0) < 50,
    apparelShortage: campCrew.some((p) => !p.worn || p.worn.condition < 45),
    activeResearch: Boolean(s.research?.activeTech),
    moraleCrisis: avgMood < 52,
    hasLivestock: Boolean(
      s.animalHusbandry?.animals?.some((a) => !a.dead && a.kind === 'livestock')
    ),
    activeMarket: Boolean(
      s.trader?.available ||
        (idx.structureCounts.tavern_bar ?? 0) > 0 ||
        (idx.structureCounts.hearth_cafe ?? 0) > 0
    ),
    smithingBacklog: weaponQueue(s).length > 0,
  };
}

/**
 * Pure typed accessor for the live AI Mind & Inter-AI Council Dialogue stream.
 * Never mutates `state` when `livingExpansion` is not yet initialized.
 */
export function getLiveAiMindStream(s: GameState): AiMindStreamState {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.livingExpansion?.aiMind;

  if (cache.aiMind && cache.aiMindSourceRef === persisted) {
    return cache.aiMind;
  }

  const hydrated = persisted !== undefined ? deserializeAiMindStream(persisted) : createAiMindStream();
  cache.aiMind = hydrated;
  cache.aiMindSourceRef = persisted;
  return hydrated;
}

/**
 * Updates the live AI Mind & Inter-AI Council stream and persists it compactly
 * under `state.livingExpansion.aiMind` (< 3 KB).
 */
export function setLiveAiMindStream(
  s: GameState,
  stream: AiMindStreamState
): AiMindStreamState {
  const exp = ensureLivingExpansionStorage(s);
  const cache = getExpansionCache(s);
  const compact = encodeCompactAiMindForSave(stream, false);
  exp.aiMind = compact;
  cache.aiMind = stream;
  cache.aiMindSourceRef = compact;
  return stream;
}

/**
 * Pure typed accessor for the seeded 16x12 Grand Continental World Map.
 * Hydrates from compact `state.livingExpansion.grandWorld` if present, or
 * deterministically generates from `deriveWorldSeed(state)` without mutating `state`.
 */
export function getLiveGrandWorld(s: GameState): GrandWorldMapState {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.livingExpansion?.grandWorld;

  if (cache.grandWorld && cache.grandWorldSourceRef === persisted) {
    return cache.grandWorld;
  }

  let world: GrandWorldMapState;
  if (persisted && persisted.v === 1) {
    world = deserializeGrandWorldMap(persisted);
  } else {
    world = generateGrandWorldMap(deriveWorldSeed(s));
    world.currentDay = Math.max(1, Math.floor(s.day ?? 1));
  }
  cache.grandWorld = world;
  cache.grandWorldSourceRef = persisted;
  return world;
}

/**
 * Persists a Grand World Map compactly under `state.livingExpansion.grandWorld`.
 */
export function setLiveGrandWorld(
  s: GameState,
  world: GrandWorldMapState
): GrandWorldMapState {
  const exp = ensureLivingExpansionStorage(s);
  const cache = getExpansionCache(s);
  const compact = encodeCompactGrandWorldForSave(world, false);
  exp.grandWorld = compact;
  cache.grandWorld = world;
  cache.grandWorldSourceRef = compact;
  return world;
}

/**
 * Pure typed accessor for the colony's 14 Living Professions roster.
 * Never mutates `state` or `pawn.roles`/`pawn.priorities`.
 */
export function getLiveProfessions(s: GameState): ColonyProfessionRosterSummary {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persistedMap = aug.livingExpansion?.professionsByColonist;
  const colonySig = (s.pawns ?? [])
    .filter((p) => p.faction === 'colony')
    .map((p) => `${p.id}:${p.dead ? 'D' : p.downed ? 'd' : 'a'}:${persistedMap?.[p.id] ?? ''}`)
    .join('|');
  const key = `${s.day ?? 1}|${colonySig}|${Math.floor(s.resources?.meal ?? 0)}:${Math.floor(s.resources?.steel ?? 0)}`;

  if (cache.professions && cache.professionsKey === key) {
    return cache.professions;
  }

  const roster = assignColonyProfessions(
    buildProfessionInputs(s, persistedMap),
    buildColonyProfessionNeeds(s)
  );
  cache.professions = roster;
  cache.professionsKey = key;
  return roster;
}

/**
 * Pure typed accessor for Norland Domestic Economy (wages, domestic prices,
 * household wallets, commodity market cap saturation).
 * Never mutates `state` when `livingExpansion` is not yet initialized.
 */
export function getLiveDomesticEconomy(s: GameState): DomesticEconomyState {
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.domesticEconomy;
  if (persisted) {
    if (typeof persisted === 'string') {
      return deserializeDomesticEconomyState(persisted);
    }
    return persisted;
  }
  const cache = getExpansionCache(s);
  if (!cache.domesticEconomyFallback) {
    cache.domesticEconomyFallback = createInitialDomesticEconomyState(
      Math.max(60, Math.floor(s.resources?.silver ?? 120)),
      10
    );
  }
  return cache.domesticEconomyFallback;
}

/**
 * Persists a `DomesticEconomyState` cleanly under `state.livingExpansion.domesticEconomy`.
 */
export function setLiveDomesticEconomy(
  s: GameState,
  econ: DomesticEconomyState
): DomesticEconomyState {
  const exp = ensureLivingExpansionStorage(s);
  pruneDomesticEconomyInPlace(s, econ);
  exp.domesticEconomy = econ;
  getExpansionCache(s).domesticEconomyFallback = econ;
  return econ;
}

/**
 * Pure typed accessor for Colony Ideoligion, Religions (including AI Machine Cults)
 * and Norland Matriarch 5–8 Day Disaster Prophecies.
 * Never mutates `state` when `livingExpansion` is not yet initialized.
 */
export function getLiveIdeoligion(s: GameState): IdeoligionFaithState {
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.ideoligion;
  if (persisted) {
    if (typeof persisted === 'string') {
      const parsed = deserializeIdeoligionFaithState(persisted);
      if (parsed) return parsed;
    } else {
      return persisted;
    }
  }
  const cache = getExpansionCache(s);
  if (!cache.ideoligionFallback) {
    const livingIds = (s.pawns ?? [])
      .filter((p) => p.faction === 'colony' && !p.dead)
      .map((p) => p.id);
    cache.ideoligionFallback = createIdeoligionFaithState('church_of_dawn', {
      foundedDay: Math.max(1, Math.floor(s.day ?? 1)),
      colonistIds: livingIds,
    });
  }
  return cache.ideoligionFallback;
}

/**
 * Persists an `IdeoligionFaithState` cleanly under `state.livingExpansion.ideoligion`.
 */
export function setLiveIdeoligion(
  s: GameState,
  faith: IdeoligionFaithState
): IdeoligionFaithState {
  const exp = ensureLivingExpansionStorage(s);
  pruneIdeoligionInPlace(s, faith);
  exp.ideoligion = faith;
  getExpansionCache(s).ideoligionFallback = faith;
  return faith;
}

/**
 * Pure typed accessor for an active Offensive Faction Raid (`24x18` Tactical Assault Map).
 * Returns `null` when no offensive raid is active; never mutates `state`.
 */
export function getLiveOffensiveAssault(s: GameState): TacticalAssaultState | null {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.livingExpansion?.offensiveAssault;

  if (cache.offensiveAssault !== undefined && cache.offensiveAssaultSourceRef === persisted) {
    return cache.offensiveAssault;
  }

  if (persisted && persisted.v === 2) {
    const hydrated = deserializeTacticalAssault(persisted);
    cache.offensiveAssault = hydrated;
    cache.offensiveAssaultSourceRef = persisted;
    return hydrated;
  }

  cache.offensiveAssault = null;
  cache.offensiveAssaultSourceRef = undefined;
  return null;
}

/**
 * Attaches, updates, or clears (`null`) the active Offensive Tactical Assault
 * cleanly in both live WeakMap cache and compact `state.livingExpansion.offensiveAssault`.
 */
export function setLiveOffensiveAssault(
  s: GameState,
  assault: TacticalAssaultState | null
): TacticalAssaultState | null {
  const cache = getExpansionCache(s);
  const prevStatus = cache.offensiveAssault?.status;
  if (!assault) {
    cache.offensiveAssault = null;
    cache.offensiveAssaultSourceRef = undefined;
    const aug = s as BridgeAugmentedState;
    if (aug.livingExpansion && 'offensiveAssault' in aug.livingExpansion) {
      delete aug.livingExpansion.offensiveAssault;
    }
    return null;
  }

  const exp = ensureLivingExpansionStorage(s);
  const compact = serializeTacticalAssault(assault);
  exp.offensiveAssault = compact;
  cache.offensiveAssault = assault;
  cache.offensiveAssaultSourceRef = compact;

  // Wave 46 Track 4: Hook Offensive Raid victory transition into Alien Crash Journey salvage discovery (Day >= 10)
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (
    day >= LIVE_ALIEN_ASCENSION_START_DAY &&
    assault.status === 'victory_secured' &&
    prevStatus !== 'victory_secured'
  ) {
    triggerLiveRaidAlienSalvageDiscovery(s, {
      raidSucceeded: true,
      sourceFactionName: assault.map?.factionName ?? 'Rival Stronghold',
      rivalTechTier: day >= 24 ? 'spacer' : 'industrial',
    });
  }

  return assault;
}

const LIVING_EXPANSION_STAGE1_THRESHOLD_BYTES = 7600;
const LIVING_EXPANSION_STAGE2_THRESHOLD_BYTES = 8750;
const LIVING_EXPANSION_HARD_TARGET_BYTES = 8950;
const LIVING_EXPANSION_UTF8_ENCODER = new TextEncoder();

function getLivingExpansionByteLength(obj: unknown): number {
  return LIVING_EXPANSION_UTF8_ENCODER.encode(JSON.stringify(obj)).length;
}

function copyAlienAscensionMeta(
  prev: CompactLiveAlienAscensionSave | undefined,
  next: CompactLiveAlienAscensionSave
): CompactLiveAlienAscensionSave {
  if (!prev) return next;
  const prevRec = prev as unknown as Record<string, unknown>;
  const nextRec = next as unknown as Record<string, unknown>;
  if (typeof prevRec.lr === 'number' && Number.isFinite(prevRec.lr)) {
    nextRec.lr = Math.max(0, Math.floor(prevRec.lr));
  }
  if (typeof prevRec.lk === 'number' && Number.isFinite(prevRec.lk)) {
    nextRec.lk = Math.max(0, Math.floor(prevRec.lk));
  }
  if (typeof prevRec.lc === 'number' && Number.isFinite(prevRec.lc) && prevRec.lc > 0) {
    nextRec.lc = Math.max(1, Math.floor(prevRec.lc));
  }
  return next;
}

function cloneDomesticEconomy(econ: DomesticEconomyState): DomesticEconomyState {
  return {
    ...econ,
    marketPrices: { ...econ.marketPrices },
    wallets: { ...econ.wallets },
    marketCapSaturation: { ...econ.marketCapSaturation },
    dailyLedger: {
      ...econ.dailyLedger,
      goodsBoughtByType: { ...econ.dailyLedger.goodsBoughtByType },
    },
  };
}

function cloneIdeoligionFaith(faith: IdeoligionFaithState): IdeoligionFaithState {
  const clonedColonists: IdeoligionFaithState['colonists'] = {};
  for (const [id, cf] of Object.entries(faith.colonists)) {
    clonedColonists[id] = { ...cf };
  }
  return {
    ...faith,
    colonists: clonedColonists,
    ritualCooldownUntilDay: { ...faith.ritualCooldownUntilDay },
    matriarch: {
      ...faith.matriarch,
      activeProphecy: faith.matriarch.activeProphecy
        ? { ...faith.matriarch.activeProphecy }
        : null,
    },
    activeRitualBuff: faith.activeRitualBuff ? { ...faith.activeRitualBuff } : null,
  };
}

/**
 * Shared 2-stage deterministic `< 10 KB` budget diet for `livingExpansion` when all 20+
 * subsystems + Exoplanet coexist.
 * - Stage 1 (> 7600 B): Aggressive compaction across ALL heavy subsystems (`grandWorld`,
 *   `federation`, `norlandCourt`, `townMemoirs`, `rivalGeopolitics`, `ideoligion`,
 *   `dynastyInnov`, `commsOrbital`, `domesticEconomy`, `maritimePolitics`, `storyteller`,
 *   `anomalyOdyssey`, `structuresTemp`, `offworld`, `alienAscension`).
 * - Stage 2 (> 9200 B): History-only trim (chronicle/recent arrays to last 1 entry while
 *   keeping 100% of active entities, unlocked techs, empires, daughter colonies, rooms & stats).
 * - CRITICAL: NEVER trims `target.aiMind` (Suite 238 asserts Steward AI Mind thoughts remain intact).
 */
function applyLivingExpansionBudgetDiet(
  s: GameState,
  target: LivingExpansionStorage,
  opts: { forceStage1?: boolean; forceStage2?: boolean; maxBytes?: number } = {}
): void {
  const hardTarget = opts.maxBytes ?? LIVING_EXPANSION_HARD_TARGET_BYTES;
  let bytes = getLivingExpansionByteLength(target);

  // Stage 1 (> 7600 B): Standard aggressive compaction across ALL heavy subsystems (NEVER aiMind)
  if (opts.forceStage1 || bytes > LIVING_EXPANSION_STAGE1_THRESHOLD_BYTES) {
    if (target.grandWorld) {
      target.grandWorld = encodeCompactGrandWorldForSave(getLiveGrandWorld(s), true);
    }
    if (target.federation) {
      target.federation = encodeCompactFederationForSave(getLiveFederationState(s), true);
    }
    if (target.norlandCourt) {
      target.norlandCourt = encodeCompactNorlandCourtForSave(getLiveNorlandCourtState(s), true);
    }
    if (target.townMemoirs) {
      const decoded = decodeCompactTownMemoirsFromSave(target.townMemoirs);
      if (decoded) {
        target.townMemoirs = encodeCompactTownMemoirsForSave(
          decoded,
          getPersistedTownMemoirsDay(target.townMemoirs, decoded),
          true
        );
      }
    }
    if (target.rivalGeopolitics) {
      const decoded = decodeCompactRivalGeopoliticsFromSave(target.rivalGeopolitics);
      if (decoded) {
        target.rivalGeopolitics = encodeCompactRivalGeopoliticsForSave(
          decoded,
          getPersistedRivalGeopoliticsDay(target.rivalGeopolitics, decoded),
          true
        );
      }
    }
    if (target.ideoligion) {
      const faithCopy = cloneIdeoligionFaith(target.ideoligion);
      pruneIdeoligionInPlace(s, faithCopy, true);
      target.ideoligion = faithCopy;
    }
    if (target.dynastyInnov) {
      target.dynastyInnov = encodeCompactDynastyInnovForSave(target.dynastyInnov, true, false);
    }
    if (target.commsOrbital) {
      target.commsOrbital = encodeCompactCommsOrbitalForSave(getLiveCommsOrbitalState(s), true);
    }
    if (target.domesticEconomy) {
      const econCopy = cloneDomesticEconomy(target.domesticEconomy);
      pruneDomesticEconomyInPlace(s, econCopy, true);
      target.domesticEconomy = econCopy;
    }
    if (target.maritimePolitics) {
      const decoded = decodeCompactMaritimePoliticsFromSave(target.maritimePolitics);
      if (decoded) {
        target.maritimePolitics = encodeCompactMaritimePoliticsForSave(
          decoded.state,
          decoded.colonyBooks,
          true
        );
      }
    }
    if (target.storyteller) {
      const decoded = decodeCompactStorytellerFromSave(target.storyteller);
      if (decoded) {
        target.storyteller = encodeCompactStorytellerForSave(decoded, true);
      }
    }
    if (target.anomalyOdyssey) {
      target.anomalyOdyssey = encodeCompactAnomalyOdysseyForSave(
        getLiveAnomalyOdysseyState(s),
        true
      );
    }
    if (target.structuresTemp) {
      target.structuresTemp = encodeCompactStructuresTempForSave(
        getLiveStructuresTempState(s),
        true
      );
    }
    if (target.offworld) {
      const decoded = decodeCompactOffworldFromSave(target.offworld);
      if (decoded) {
        target.offworld = encodeCompactOffworldForSave(decoded, true);
      }
    }
    if (target.alienAscension) {
      const prevAa = target.alienAscension;
      const decoded = decodeCompactAlienAscensionFromSave(prevAa);
      if (decoded) {
        target.alienAscension = copyAlienAscensionMeta(
          prevAa,
          encodeCompactAlienAscensionForSave(decoded, true)
        );
      }
    }
    if (target.rimworldMedQual) {
      const decoded = decodeCompactRimworldMedQualFromSave(target.rimworldMedQual);
      if (decoded) {
        target.rimworldMedQual = encodeCompactRimworldMedQualForSave(
          decoded.state,
          { lastEvalDay: decoded.lastEvalDay, lastOutbreakDay: decoded.lastOutbreakDay },
          true
        );
      }
    }
    if (target.rimworldMoodMental) {
      const decoded = decodeCompactRimworldMoodMentalFromSave(target.rimworldMoodMental);
      if (decoded) {
        target.rimworldMoodMental = encodeCompactRimworldMoodMentalForSave(
          decoded.state,
          { lastEvalDay: decoded.lastEvalDay },
          true
        );
      }
    }
    bytes = getLivingExpansionByteLength(target);
  }

  // Stage 2 (> 9200 B): History-only trim across all heavy subsystems (NEVER aiMind, 100% active state intact)
  if (opts.forceStage2 || bytes > LIVING_EXPANSION_STAGE2_THRESHOLD_BYTES) {
    if (target.grandWorld && Array.isArray(target.grandWorld.ch)) {
      target.grandWorld = {
        ...target.grandWorld,
        ch: target.grandWorld.ch.slice(-1).map((row) => [
          row[0],
          row[1],
          row[2],
          typeof row[3] === 'string' && row[3].length > 60 ? row[3].slice(0, 60).trim() : row[3],
          row[4],
          row[5],
        ]),
      };
    }
    if (target.federation) {
      const fed = getLiveFederationState(s);
      target.federation = serializeFederationState({
        ...fed,
        convoys: fed.convoys.filter((c) => c.status === 'in_transit'),
        receipts: fed.receipts.slice(-1),
        raids: [
          ...fed.raids.filter((r) => r.status === 'marching'),
          ...fed.raids.filter((r) => r.status !== 'marching').slice(-1),
        ],
        votes: fed.votes.slice(-1),
        crises: fed.crises.filter((c) => c.status === 'active'),
        chronicle: fed.chronicle.slice(-1),
      });
    }
    if (target.norlandCourt) {
      const nc = target.norlandCourt;
      target.norlandCourt = {
        ...nc,
        b: Array.isArray(nc.b)
          ? nc.b.slice(-4).map((bk) => ({
              ...bk,
              t: typeof bk.t === 'string' && bk.t.length > 24 ? bk.t.slice(0, 24).trim() : bk.t,
            }))
          : nc.b,
        ...(Array.isArray(nc.dp) ? { dp: nc.dp.slice(-2) } : {}),
        ...(Array.isArray(nc.ch)
          ? { ch: nc.ch.slice(-1).map((line) => String(line).slice(0, 56).trim()) }
          : {}),
      };
    }
    if (target.townMemoirs) {
      const tm = target.townMemoirs;
      const p = tm.p && typeof tm.p === 'object' ? { ...tm.p } : undefined;
      if (p) {
        if (Array.isArray(p.ch)) {
          p.ch = p.ch.slice(-1).map((row) =>
            Array.isArray(row) && typeof row[2] === 'string' && row[2].length > 48
              ? [row[0], row[1], row[2].slice(0, 48).trim()]
              : row
          );
        }
        if (Array.isArray(p.lm)) {
          p.lm = p.lm.slice(0, 8).map((row) => {
            if (!Array.isArray(row) || !Array.isArray(row[5])) return row;
            const chList = (row[5] as unknown[]).slice(0, 2).map((ch) =>
              Array.isArray(ch) && typeof ch[2] === 'string' && ch[2].length > 16
                ? [ch[0], ch[1], ch[2].slice(0, 16).trim()]
                : ch
            );
            const nextRow = [...row];
            nextRow[5] = chList;
            return nextRow;
          });
        }
        if (Array.isArray(p.mh)) {
          p.mh = p.mh.slice(0, 4).map((row) => {
            if (!Array.isArray(row) || typeof row[6] !== 'string' || row[6].length <= 24) return row;
            const nextRow = [...row];
            nextRow[6] = row[6].slice(0, 24).trim();
            return nextRow;
          });
        }
        target.townMemoirs = { ...tm, p };
      }
    }
    if (target.rivalGeopolitics) {
      const rg = target.rivalGeopolitics;
      const p = rg.p && typeof rg.p === 'object' ? { ...rg.p } : undefined;
      if (p) {
        if (Array.isArray(p.ch)) {
          p.ch = p.ch.slice(-1).map((row) =>
            Array.isArray(row) && typeof row[2] === 'string' && row[2].length > 48
              ? [row[0], row[1], row[2].slice(0, 48).trim()]
              : row
          );
        }
        if (Array.isArray(p.am)) {
          p.am = p.am.slice(-1).map((row) =>
            Array.isArray(row) && typeof row[1] === 'string' && row[1].length > 42
              ? [row[0], row[1].slice(0, 42).trim()]
              : row
          );
        }
        target.rivalGeopolitics = { ...rg, p };
      }
    }
    if (target.ideoligion) {
      const faithCopy = cloneIdeoligionFaith(target.ideoligion);
      trimIdeoligionStage2InPlace(s, faithCopy);
      target.ideoligion = faithCopy;
    }
    if (target.dynastyInnov) {
      target.dynastyInnov = encodeCompactDynastyInnovForSave(target.dynastyInnov, true, true);
    }
    if (target.commsOrbital) {
      const co = getLiveCommsOrbitalState(s);
      target.commsOrbital = serializeCommsOrbitalPodsState({
        ...co,
        tradeReceipts: co.tradeReceipts.slice(-1),
        factionCalls: co.factionCalls.slice(-1),
        podMissions: co.podMissions.slice(-1),
        chronicle: co.chronicle.slice(-1),
      });
    }
    if (target.domesticEconomy) {
      const econCopy = cloneDomesticEconomy(target.domesticEconomy);
      trimDomesticEconomyStage2InPlace(s, econCopy);
      target.domesticEconomy = econCopy;
    }
    if (target.maritimePolitics && target.maritimePolitics.p && typeof target.maritimePolitics.p === 'object') {
      const mpP = { ...target.maritimePolitics.p };
      if (Array.isArray(mpP.ch)) {
        mpP.ch = mpP.ch.slice(-1).map((row) =>
          Array.isArray(row) && typeof row[2] === 'string' && row[2].length > 48
            ? [row[0], row[1], row[2].slice(0, 48).trim()]
            : row
        );
      }
      if (Array.isArray(mpP.al)) {
        mpP.al = mpP.al.slice(-1);
      }
      target.maritimePolitics = { ...target.maritimePolitics, p: mpP };
    }
    if (target.storyteller && target.storyteller.p && typeof target.storyteller.p === 'object') {
      const stP = { ...target.storyteller.p };
      if (Array.isArray(stP.ch)) {
        stP.ch = stP.ch.slice(-1).map((row) =>
          Array.isArray(row)
            ? [
                row[0],
                typeof row[1] === 'string' && row[1].length > 28 ? row[1].slice(0, 28).trim() : row[1],
                typeof row[2] === 'string' && row[2].length > 48 ? row[2].slice(0, 48).trim() : row[2],
              ]
            : row
        );
      }
      target.storyteller = { ...target.storyteller, p: stP };
    }
    if (target.anomalyOdyssey) {
      const ao = getLiveAnomalyOdysseyState(s);
      target.anomalyOdyssey = serializeAnomalyOdysseyState({
        ...ao,
        recentIncidents: ao.recentIncidents.slice(-1),
        recentExpeditions: ao.recentExpeditions.slice(-1),
        chronicle: ao.chronicle.slice(-1).map((entry) => ({
          ...entry,
          text: entry.text.length > 56 ? entry.text.slice(0, 56).trim() : entry.text,
        })),
      });
    }
    if (target.structuresTemp) {
      const stTemp = getLiveStructuresTempState(s);
      target.structuresTemp = serializeStructuresTempState({
        ...stTemp,
        chronicle: stTemp.chronicle.slice(-1).map((entry) => ({
          ...entry,
          text: entry.text.length > 56 ? entry.text.slice(0, 56).trim() : entry.text,
        })),
      });
    }
    if (target.offworld && target.offworld.p && typeof target.offworld.p === 'object') {
      const owP = { ...target.offworld.p };
      if (Array.isArray(owP.ch)) {
        owP.ch = owP.ch.slice(-1).map((row) =>
          Array.isArray(row) && typeof row[2] === 'string' && row[2].length > 48
            ? [row[0], row[1], row[2].slice(0, 48).trim()]
            : row
        );
      }
      if (Array.isArray(owP.la) && owP.la.length > 2) {
        owP.la = owP.la.slice(-2);
      }
      target.offworld = { ...target.offworld, p: owP };
    }
    if (target.alienAscension && target.alienAscension.p && typeof target.alienAscension.p === 'object') {
      const aaP = { ...target.alienAscension.p };
      if (Array.isArray(aaP.ch)) {
        aaP.ch = aaP.ch.slice(-1);
      }
      if (Array.isArray(aaP.pr)) {
        aaP.pr = aaP.pr.slice(-1);
      }
      target.alienAscension = { ...target.alienAscension, p: aaP };
    }
    if (target.rimworldMedQual && typeof target.rimworldMedQual === 'object') {
      target.rimworldMedQual = trimCompactRimworldMedQualStage2(target.rimworldMedQual, false);
    }
    if (target.rimworldMoodMental && typeof target.rimworldMoodMental === 'object') {
      target.rimworldMoodMental = trimCompactRimworldMoodMentalStage2(target.rimworldMoodMental, false);
    }
    bytes = getLivingExpansionByteLength(target);
  }

  // Stage 2B final history-only guard (only if still > 9500 B even after Stage 2):
  // Trim optional pure-prose chronicle arrays in deterministic order until <= 9200 B;
  // NEVER touches aiMind, active entities, unlocked techs, or core counters.
  if (bytes > hardTarget) {
    const clearSteps: Array<() => void> = [
      () => {
        if (target.structuresTemp && Array.isArray((target.structuresTemp as unknown as { c?: unknown[] }).c)) {
          target.structuresTemp = {
            ...(target.structuresTemp as unknown as Record<string, unknown>),
            c: [],
          } as unknown as CompactStructuresTempSave;
        }
      },
      () => {
        if (target.anomalyOdyssey && Array.isArray((target.anomalyOdyssey as unknown as { ch?: unknown[] }).ch)) {
          target.anomalyOdyssey = {
            ...(target.anomalyOdyssey as unknown as Record<string, unknown>),
            ch: [],
          } as unknown as SerializedAnomalyOdysseyStateV1;
        }
      },
      () => {
        if (target.storyteller?.p && Array.isArray(target.storyteller.p.ch) && target.storyteller.p.ch.length > 1) {
          target.storyteller = {
            ...target.storyteller,
            p: { ...target.storyteller.p, ch: target.storyteller.p.ch.slice(-1) },
          };
        }
      },
      () => {
        if (target.maritimePolitics?.p && Array.isArray(target.maritimePolitics.p.ch)) {
          target.maritimePolitics = { ...target.maritimePolitics, p: { ...target.maritimePolitics.p, ch: [] } };
        }
      },
      () => {
        if (target.commsOrbital && Array.isArray((target.commsOrbital as unknown as { c?: unknown[] }).c)) {
          target.commsOrbital = {
            ...(target.commsOrbital as unknown as Record<string, unknown>),
            c: [],
          } as unknown as CompactCommsOrbitalPodsSave;
        }
      },
      () => {
        if (target.norlandCourt && Array.isArray(target.norlandCourt.ch)) {
          const nextNc = { ...target.norlandCourt };
          delete nextNc.ch;
          target.norlandCourt = nextNc;
        }
      },
      () => {
        if (target.rivalGeopolitics?.p && Array.isArray(target.rivalGeopolitics.p.am)) {
          target.rivalGeopolitics = { ...target.rivalGeopolitics, p: { ...target.rivalGeopolitics.p, am: [] } };
        }
      },
      () => {
        if (target.rivalGeopolitics?.p && Array.isArray(target.rivalGeopolitics.p.ch)) {
          target.rivalGeopolitics = { ...target.rivalGeopolitics, p: { ...target.rivalGeopolitics.p, ch: [] } };
        }
      },
      () => {
        if (target.townMemoirs?.p && Array.isArray(target.townMemoirs.p.ch)) {
          target.townMemoirs = { ...target.townMemoirs, p: { ...target.townMemoirs.p, ch: [] } };
        }
      },
      () => {
        if (target.offworld?.p && Array.isArray(target.offworld.p.ch)) {
          target.offworld = { ...target.offworld, p: { ...target.offworld.p, ch: [] } };
        }
      },
      () => {
        if (target.federation && Array.isArray((target.federation as unknown as { cr?: unknown[] }).cr)) {
          target.federation = {
            ...(target.federation as unknown as Record<string, unknown>),
            cr: [],
          } as unknown as CompactFederationSave;
        }
      },
      () => {
        if (target.grandWorld && Array.isArray(target.grandWorld.ch)) {
          target.grandWorld = { ...target.grandWorld, ch: [] };
        }
      },
      () => {
        if (target.rimworldMedQual && typeof target.rimworldMedQual === 'object') {
          target.rimworldMedQual = trimCompactRimworldMedQualStage2(target.rimworldMedQual, true);
        }
      },
      () => {
        if (target.rimworldMoodMental && typeof target.rimworldMoodMental === 'object') {
          target.rimworldMoodMental = trimCompactRimworldMoodMentalStage2(target.rimworldMoodMental, true);
        }
      },
      () => {
        if (target.townMemoirs?.p && Array.isArray(target.townMemoirs.p.lm)) {
          const nextLm = (target.townMemoirs.p.lm as unknown[]).slice(0, 4).map((row) => {
            if (!Array.isArray(row) || !Array.isArray(row[5])) return row;
            const nextRow = [...row];
            nextRow[5] = (row[5] as unknown[]).slice(0, 1).map((ch) =>
              Array.isArray(ch) ? [ch[0], ch[1], ''] : ch
            );
            return nextRow;
          });
          target.townMemoirs = { ...target.townMemoirs, p: { ...target.townMemoirs.p, lm: nextLm } };
        }
      },
      () => {
        if (target.offworld?.p && Array.isArray(target.offworld.p.la) && target.offworld.p.la.length > 1) {
          target.offworld = { ...target.offworld, p: { ...target.offworld.p, la: target.offworld.p.la.slice(-1) } };
        }
      },
      () => {
        if (target.commsOrbital) {
          const co = target.commsOrbital as unknown as Record<string, unknown>;
          target.commsOrbital = {
            ...co,
            tr: [],
            ...(Array.isArray(co.fc) ? { fc: co.fc.slice(-2) } : {}),
            ...(Array.isArray(co.pm) ? { pm: co.pm.slice(-2) } : {}),
          } as unknown as CompactCommsOrbitalPodsSave;
        }
      },
      () => {
        if (target.anomalyOdyssey) {
          const ao = target.anomalyOdyssey as unknown as Record<string, unknown>;
          target.anomalyOdyssey = { ...ao, inc: [], exp: [] } as unknown as SerializedAnomalyOdysseyStateV1;
        }
      },
      () => {
        if (target.maritimePolitics?.p && Array.isArray(target.maritimePolitics.p.al)) {
          target.maritimePolitics = { ...target.maritimePolitics, p: { ...target.maritimePolitics.p, al: [] } };
        }
      },
      () => {
        if (target.federation) {
          const f = target.federation as unknown as Record<string, unknown>;
          target.federation = {
            ...f,
            rc: [],
            ...(Array.isArray(f.vt) ? { vt: f.vt.slice(-2) } : {}),
          } as unknown as CompactFederationSave;
        }
      },
      () => {
        if (target.norlandCourt) {
          const nextNc = { ...target.norlandCourt };
          delete nextNc.dp;
          if (Array.isArray(nextNc.m)) {
            nextNc.m = nextNc.m.filter((md) => md.e >= nextNc.d);
          }
          if (Array.isArray(nextNc.b)) {
            nextNc.b = nextNc.b.map((bk) => ({
              ...bk,
              t: typeof bk.t === 'string' && bk.t.length > 16 ? bk.t.slice(0, 16).trim() : bk.t,
              m: Array.isArray(bk.m) ? bk.m.slice(0, 2) : bk.m,
            }));
          }
          target.norlandCourt = nextNc;
        }
      },
      () => {
        if (target.dynastyInnov) {
          // Preserve Day 12-22 couples raising their first 2 children; once >=2 children or graduations
          // exist, trim marriage history log & old innovations to free space without triggering re-births.
          const activeOrLatestInnov = target.dynastyInnov.i.filter((inv) => inv.st === 1);
          const keptInnovs =
            activeOrLatestInnov.length > 0
              ? activeOrLatestInnov.slice(-2)
              : target.dynastyInnov.i.slice(-1);
          const canClearMarriages =
            target.dynastyInnov.c.length >= 2 ||
            target.dynastyInnov.tg >= 2 ||
            target.dynastyInnov.tb >= 2;
          target.dynastyInnov = {
            ...target.dynastyInnov,
            m: canClearMarriages ? [] : target.dynastyInnov.m.slice(-1),
            i: keptInnovs,
          };
        }
      },
      () => {
        if (target.ideoligion) {
          const faithCopy = cloneIdeoligionFaith(target.ideoligion);
          const entries = Object.entries(faithCopy.colonists).sort((a, b) => a[0].localeCompare(b[0]));
          let keptDefault = 0;
          for (const [id, cf] of entries) {
            if (Boolean(cf.role) || cf.creedId !== faithCopy.colonyCreed) continue;
            keptDefault += 1;
            if (keptDefault > 2) {
              delete faithCopy.colonists[id];
            }
          }
          target.ideoligion = faithCopy;
        }
      },
      () => {
        if (target.storyteller?.p) {
          const stP = { ...target.storyteller.p };
          if (Array.isArray(stP.rh) && stP.rh.length > 1) stP.rh = stP.rh.slice(-1);
          target.storyteller = { ...target.storyteller, p: stP };
        }
      },
      () => {
        if (target.townMemoirs?.p && Array.isArray(target.townMemoirs.p.mh) && target.townMemoirs.p.mh.length > 2) {
          target.townMemoirs = {
            ...target.townMemoirs,
            p: { ...target.townMemoirs.p, mh: target.townMemoirs.p.mh.slice(-2) },
          };
        }
      },
      () => {
        if (target.alienAscension?.p && Array.isArray(target.alienAscension.p.ch)) {
          target.alienAscension = {
            ...target.alienAscension,
            p: { ...target.alienAscension.p, ch: [], pr: [] },
          };
        }
      },
      () => {
        if (target.townMemoirs?.p && Array.isArray(target.townMemoirs.p.lm) && target.townMemoirs.p.lm.length > 2) {
          target.townMemoirs = {
            ...target.townMemoirs,
            p: { ...target.townMemoirs.p, lm: target.townMemoirs.p.lm.slice(0, 2) },
          };
        }
      },
      () => {
        if (target.domesticEconomy && typeof target.domesticEconomy === 'object') {
          const econCopy = cloneDomesticEconomy(target.domesticEconomy);
          const entries = Object.entries(econCopy.wallets).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
          if (entries.length > 4) {
            const topWallets: Record<string, number> = {};
            for (const [k, v] of entries.slice(0, 4)) topWallets[k] = v;
            econCopy.wallets = topWallets;
            target.domesticEconomy = econCopy;
          }
        }
      },
      () => {
        if (target.dynastyInnov && target.dynastyInnov.i.length > 1) {
          target.dynastyInnov = {
            ...target.dynastyInnov,
            i: target.dynastyInnov.i.slice(-1),
          };
        }
      },
      () => {
        if (target.norlandCourt && Array.isArray(target.norlandCourt.b) && target.norlandCourt.b.length > 2) {
          target.norlandCourt = {
            ...target.norlandCourt,
            b: target.norlandCourt.b.slice(-2),
          };
        }
      },
      () => {
        if (target.townMemoirs?.p && Array.isArray(target.townMemoirs.p.lm) && target.townMemoirs.p.lm.length > 1) {
          target.townMemoirs = {
            ...target.townMemoirs,
            p: { ...target.townMemoirs.p, lm: target.townMemoirs.p.lm.slice(0, 1) },
          };
        }
      },
      () => {
        if (target.storyteller?.p && Array.isArray(target.storyteller.p.ch) && target.storyteller.p.ch.length > 0) {
          target.storyteller = {
            ...target.storyteller,
            p: {
              ...target.storyteller.p,
              ch: [],
            },
          };
        }
      },
      () => {
        if (target.professionsByColonist && typeof target.professionsByColonist === 'object') {
          const livingIds = new Set(
            (s.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead).map((p) => p.id)
          );
          if (livingIds.size > 0) {
            const nextProf: Record<string, ProfessionId> = {};
            for (const [cid, prof] of Object.entries(target.professionsByColonist)) {
              if (livingIds.has(cid)) nextProf[cid] = prof;
            }
            target.professionsByColonist = nextProf;
          }
        }
      },
      () => {
        if (target.norlandCourt && Array.isArray(target.norlandCourt.b) && target.norlandCourt.b.length > 1) {
          target.norlandCourt = {
            ...target.norlandCourt,
            b: target.norlandCourt.b.slice(-1),
          };
        }
      },
      () => {
        if (target.townMemoirs?.p && Array.isArray(target.townMemoirs.p.mh) && target.townMemoirs.p.mh.length > 1) {
          target.townMemoirs = {
            ...target.townMemoirs,
            p: { ...target.townMemoirs.p, mh: target.townMemoirs.p.mh.slice(-1) },
          };
        }
      },
      () => {
        if (target.rimworldMedQual && Array.isArray(target.rimworldMedQual.ft) && target.rimworldMedQual.ft.length > 0) {
          target.rimworldMedQual = { ...target.rimworldMedQual, ft: [] };
        }
      },
      () => {
        // Trim non-active calm mood colonist entries before ever touching graduated dynasty children
        if (target.rimworldMoodMental && typeof target.rimworldMoodMental === 'object') {
          target.rimworldMoodMental = trimCompactRimworldMoodMentalExtreme(target.rimworldMoodMental);
        }
      },
      () => {
        // Only if still over budget after all prose chronicles & calm mood entries are cleared AND marriage list is empty
        // (so pruning graduated records cannot trigger extra re-births): prune old already-graduated adult
        // history entries (graduated >= 3 days ago) while preserving 100% of active non-graduated children,
        // recently graduated adults, and lifetime counters.
        if (target.dynastyInnov && target.dynastyInnov.c.length > 1 && target.dynastyInnov.m.length === 0) {
          const currentDay = Math.max(1, Math.floor(s.day ?? 1));
          const preservedKids = target.dynastyInnov.c.filter(
            (ch) => ch.st < 3 || !ch.ap || (typeof ch.ad === 'number' && currentDay - ch.ad < 3)
          );
          const nextKids = preservedKids.length > 0 ? preservedKids : target.dynastyInnov.c.slice(-1);
          if (nextKids.length < target.dynastyInnov.c.length) {
            target.dynastyInnov = {
              ...target.dynastyInnov,
              c: nextKids,
            };
          }
        }
      },
      () => {
        if (target.commsOrbital) {
          const co = target.commsOrbital as unknown as Record<string, unknown>;
          target.commsOrbital = { ...co, tr: [], fc: [], pm: [] } as unknown as CompactCommsOrbitalPodsSave;
        }
        if (target.federation) {
          const f = target.federation as unknown as Record<string, unknown>;
          target.federation = { ...f, rc: [], vt: [] } as unknown as CompactFederationSave;
        }
      },
    ];
    const stopTarget = Math.min(LIVING_EXPANSION_STAGE2_THRESHOLD_BYTES, hardTarget);
    for (const step of clearSteps) {
      step();
      bytes = getLivingExpansionByteLength(target);
      if (bytes <= stopTarget) break;
    }
  }
}

/**
 * Produces a strictly size-bounded copy of `state.livingExpansion` for save-time compaction
 * (keeps full Autopilot saves strictly < 120 KB). Pure read-only with respect to `state`.
 */
export function compactLivingExpansionMetadata(
  s: GameState,
  aggressivePrune = false
): LivingExpansionStorage | undefined {
  const aug = s as BridgeAugmentedState;
  const exp = aug.livingExpansion;
  if (!exp || typeof exp !== 'object') return undefined;

  const out: LivingExpansionStorage = {
    version: 1,
    lastExpansionDay: Math.max(0, Math.floor(exp.lastExpansionDay ?? 0)),
  };

  if (exp.aiMind !== undefined) {
    const stream = getLiveAiMindStream(s);
    out.aiMind = encodeCompactAiMindForSave(stream, aggressivePrune);
  }
  if (exp.grandWorld) {
    const world = getLiveGrandWorld(s);
    out.grandWorld = encodeCompactGrandWorldForSave(world, aggressivePrune);
  }
  if (exp.professionsByColonist && typeof exp.professionsByColonist === 'object') {
    out.professionsByColonist = { ...exp.professionsByColonist };
  }
  if (exp.domesticEconomy) {
    const econCopy = cloneDomesticEconomy(exp.domesticEconomy);
    pruneDomesticEconomyInPlace(s, econCopy, aggressivePrune);
    out.domesticEconomy = econCopy;
  }
  if (exp.ideoligion) {
    const faithCopy = cloneIdeoligionFaith(exp.ideoligion);
    pruneIdeoligionInPlace(s, faithCopy, aggressivePrune);
    out.ideoligion = faithCopy;
  }
  if (exp.offensiveAssault) {
    out.offensiveAssault = exp.offensiveAssault;
  }
  if (exp.federation) {
    out.federation = encodeCompactFederationForSave(getLiveFederationState(s), aggressivePrune);
  }
  if (exp.structuresTemp) {
    out.structuresTemp = encodeCompactStructuresTempForSave(
      getLiveStructuresTempState(s),
      aggressivePrune
    );
  }
  if (exp.commsOrbital) {
    out.commsOrbital = encodeCompactCommsOrbitalForSave(
      getLiveCommsOrbitalState(s),
      aggressivePrune
    );
  }
  if (exp.anomalyOdyssey) {
    out.anomalyOdyssey = encodeCompactAnomalyOdysseyForSave(
      getLiveAnomalyOdysseyState(s),
      aggressivePrune
    );
  }
  if (exp.norlandCourt) {
    out.norlandCourt = encodeCompactNorlandCourtForSave(
      getLiveNorlandCourtState(s),
      aggressivePrune
    );
  }
  if (exp.strategicSiege) {
    out.strategicSiege = encodeCompactStrategicSiegeForSave(
      getLiveStrategicSiegeState(s),
      typeof exp.strategicSiege.lb === 'number' ? exp.strategicSiege.lb : undefined,
      aggressivePrune
    );
  }
  if (exp.cityQuarters) {
    out.cityQuarters = encodeCompactCityQuartersForSave(exp.cityQuarters);
  }
  if (exp.dynastyInnov) {
    out.dynastyInnov = encodeCompactDynastyInnovForSave(exp.dynastyInnov, aggressivePrune, false);
  }
  if (exp.maritimePolitics) {
    const decoded = decodeCompactMaritimePoliticsFromSave(exp.maritimePolitics);
    if (decoded) {
      out.maritimePolitics = encodeCompactMaritimePoliticsForSave(
        decoded.state,
        decoded.colonyBooks,
        aggressivePrune
      );
    }
  }
  if (exp.alienAscension) {
    const decoded = decodeCompactAlienAscensionFromSave(exp.alienAscension);
    if (decoded) {
      out.alienAscension = copyAlienAscensionMeta(
        exp.alienAscension,
        encodeCompactAlienAscensionForSave(decoded, aggressivePrune)
      );
    }
  }
  if (exp.storyteller) {
    const decoded = decodeCompactStorytellerFromSave(exp.storyteller);
    if (decoded) {
      out.storyteller = encodeCompactStorytellerForSave(decoded, aggressivePrune);
    }
  }
  if (exp.offworld) {
    const decoded = decodeCompactOffworldFromSave(exp.offworld);
    if (decoded) {
      out.offworld = encodeCompactOffworldForSave(decoded, aggressivePrune);
    }
  }
  if (exp.activeExoplanet) {
    out.activeExoplanet = { ...exp.activeExoplanet };
  }
  if (exp.exoplanetRuntime) {
    out.exoplanetRuntime = { ...exp.exoplanetRuntime };
  }
  if (exp.alienTech) {
    out.alienTech = { ...exp.alienTech };
  }
  if (exp.exoplanetCarryover) {
    out.exoplanetCarryover = { ...exp.exoplanetCarryover };
  }
  if (exp.townMemoirs) {
    const decoded = decodeCompactTownMemoirsFromSave(exp.townMemoirs);
    if (decoded) {
      out.townMemoirs = encodeCompactTownMemoirsForSave(
        decoded,
        getPersistedTownMemoirsDay(exp.townMemoirs, decoded),
        aggressivePrune
      );
    }
  }
  if (exp.rivalGeopolitics) {
    const decoded = decodeCompactRivalGeopoliticsFromSave(exp.rivalGeopolitics);
    if (decoded) {
      out.rivalGeopolitics = encodeCompactRivalGeopoliticsForSave(
        decoded,
        getPersistedRivalGeopoliticsDay(exp.rivalGeopolitics, decoded),
        aggressivePrune
      );
    }
  }
  if (exp.rimworldMedQual) {
    const decoded = decodeCompactRimworldMedQualFromSave(exp.rimworldMedQual);
    if (decoded) {
      out.rimworldMedQual = encodeCompactRimworldMedQualForSave(
        decoded.state,
        { lastEvalDay: decoded.lastEvalDay, lastOutbreakDay: decoded.lastOutbreakDay },
        aggressivePrune
      );
    }
  }
  if (exp.rimworldMoodMental) {
    const decoded = decodeCompactRimworldMoodMentalFromSave(exp.rimworldMoodMental);
    if (decoded) {
      out.rimworldMoodMental = encodeCompactRimworldMoodMentalForSave(
        decoded.state,
        { lastEvalDay: decoded.lastEvalDay },
        aggressivePrune
      );
    }
  }

  // Keep combined livingExpansion metadata strictly < 9.6 KB (< 10 KB) when all 20+
  // late-game subsystems + Exoplanet coexist without touching live aiMind in automatic mode.
  const expBytes = getLivingExpansionByteLength(exp);
  applyLivingExpansionBudgetDiet(s, out, {
    forceStage1: aggressivePrune,
    forceStage2: aggressivePrune && getLivingExpansionByteLength(out) > expBytes,
    maxBytes: aggressivePrune
      ? Math.min(LIVING_EXPANSION_HARD_TARGET_BYTES, expBytes)
      : LIVING_EXPANSION_HARD_TARGET_BYTES,
  });

  return out;
}

// ----------------------------------------------------------------------------
// Part A: LIVE Day-61 Anti-Gabut Proactive Steward + AI Mind Recording
// ----------------------------------------------------------------------------

function recordStewardInitiativeToAiMind(
  s: GameState,
  res: ProactiveStewardStepResult
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Number.isFinite(s.hour) ? s.hour : 10;
  const campCrew = getLivingAtCampColonists(s);

  const leaderPawn =
    campCrew.find((p) => p.id === s.mayorId || p.isMayor) ?? campCrew[0];
  const leaderId = leaderPawn?.id ?? 'leader';
  const leaderName = leaderPawn?.name ?? 'Leader AI';

  const stewardPawn = campCrew
    .filter((p) => p.id !== leaderId && !p.downed)
    .sort(
      (a, b) =>
        (b.skills.construction + b.skills.mining + b.skills.growing) -
          (a.skills.construction + a.skills.mining + a.skills.growing) ||
        a.id.localeCompare(b.id)
    )[0];
  const stewardId = stewardPawn?.id ?? 'steward-ai';
  const stewardName = stewardPawn?.name ?? 'Colony Steward';

  const actions: string[] = [];
  if (res.steelMarked > 0) {
    actions.push(`mark ${res.steelMarked} Steel Ore ${res.steelMarked === 1 ? 'vein' : 'veins'}`);
  }
  if (res.stoneMarked > 0) {
    actions.push(`mark ${res.stoneMarked} Rock ${res.stoneMarked === 1 ? 'outcrop' : 'outcrops'}`);
  }
  if (res.choppedMarked > 0) {
    actions.push(`chop ${res.choppedMarked} exterior ${res.choppedMarked === 1 ? 'tree' : 'trees'}`);
  }
  if (res.treesRegrown > 0) {
    actions.push(`regrow ${res.treesRegrown} wild ${res.treesRegrown === 1 ? 'sapling' : 'saplings'}`);
  }
  if (res.builderRestoredName) {
    actions.push(`restore Builder priority on ${res.builderRestoredName}`);
  }
  if (res.repairsQueued > 0) {
    actions.push(
      `repair ${res.repairsQueued} damaged ${res.repairsQueued === 1 ? 'structure' : 'structures'}`
    );
  }
  if (res.deadlocksCleared > 0) {
    actions.push(
      `clear ${res.deadlocksCleared} deadlocked ${res.deadlocksCleared === 1 ? 'project' : 'projects'}`
    );
  }

  const category: AiThoughtCategory =
    res.builderRestoredId ||
    res.deadlocksCleared > 0 ||
    (res.repairsQueued > 0 && res.minedMarked === 0 && res.choppedMarked === 0)
      ? 'building'
      : 'economy';

  const woodNow = Math.floor(s.resources?.wood ?? 0);
  const steelNow = Math.floor(s.resources?.steel ?? 0);
  const stoneNow = Math.floor(s.resources?.stone ?? 0);
  const situationParts = [
    `Day ${day} reserves stand at ${woodNow} Wood, ${steelNow} Steel, and ${stoneNow} Stone`,
  ];
  if (res.repairsQueued > 0) {
    situationParts.push(
      `${res.repairsQueued} damaged ${res.repairsQueued === 1 ? 'structure' : 'structures'} need repair`
    );
  }
  if (res.deadlocksCleared > 0) {
    situationParts.push(
      `${res.deadlocksCleared} unpaid autonomy ${res.deadlocksCleared === 1 ? 'project' : 'projects'} stalled`
    );
  }

  const chosenLabel =
    actions.length > 0
      ? `Execute proactive steward pass: ${actions.slice(0, 3).join(', ')}`
      : 'Execute proactive colony upkeep pass';

  const optionsConsidered: AiThoughtOption[] = [
    {
      label: chosenLabel,
      score: 94,
      chosen: true,
    },
    {
      label: 'Wait for colonists to self-assign nearby chores',
      score: 46,
      rejectedReason: 'Leaves healthy adults idle while reserves and perimeter walls degrade.',
    },
    {
      label: 'Wait for a passing trade caravan to buy raw materials',
      score: 32,
      rejectedReason: 'Spends Silver reserves when safe local veins and trees are reachable.',
    },
  ];

  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: stewardId,
    actorName: stewardName,
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category,
    situation: `${situationParts.join('; ')}.`,
    optionsConsidered,
    decision: `Dispatched proactive colony initiative to ${actions.slice(0, 3).join(' and ') || 'keep work flowing'}.`,
    actionTaken: res.summaryLine || `Steward AI executed ${actions.join(', ')}.`,
    outcome: `Active work orders updated (${actions.join(', ')}) so healthy adults stay productive.`,
  });

  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;

  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: stewardId,
    speakerName: stewardName,
    speakerRole: 'Steward AI',
    targetName: leaderName,
    intent: 'report',
    message: res.summaryLine || `Completed proactive upkeep: ${actions.join(', ')}.`,
    linkedDecisionId,
  });

  const approvalFocus = res.builderRestoredName
    ? `Keep ${res.builderRestoredName} prioritized on repairs while haulers and miners clear the queue.`
    : res.deadlocksCleared > 0
      ? 'Cleared the stalled blueprint queue so settlement expansion resumes cleanly.'
      : 'Keep mining, timber, and repair shifts moving so no colonist sits idle.';

  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: leaderId,
    speakerName: leaderName,
    speakerRole: 'Leader AI',
    targetName: stewardName,
    intent: 'approval',
    message: `Approved. ${approvalFocus}`,
    linkedDecisionId,
  });

  setLiveAiMindStream(s, stream);
}

function stepLiveProactiveSteward(
  s: GameState,
  clock: BridgeRuntimeClock,
  dailyDue: boolean
): ProactiveStewardStepResult | null {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  // Strictly untouched on Days 1–7 (Seed 154001 / Suite 162) and strictly Autopilot-only
  if (
    day < 8 ||
    !handsFreeActive(s) ||
    s.autopilot?.enabled !== true ||
    s.care?.active?.kind === 'trader'
  ) {
    return null;
  }

  const res = stepProactiveColonySteward(s, { force: dailyDue });
  if (!res.ran) {
    return res;
  }

  const repairSig =
    res.repairsQueued > 0 ? `${day}:${res.repairsQueued}:${res.damagedWoodWalls}` : '';
  const hasNewRepairDispatch = res.repairsQueued > 0 && repairSig !== clock.lastStewardRepairSig;
  const tookAction =
    res.minedMarked > 0 ||
    res.choppedMarked > 0 ||
    res.treesRegrown > 0 ||
    res.builderRestoredId !== null ||
    res.deadlocksCleared > 0 ||
    hasNewRepairDispatch;

  if (tookAction) {
    if (res.repairsQueued > 0) {
      clock.lastStewardRepairSig = repairSig;
    }
    recordStewardInitiativeToAiMind(s, res);
  } else if (res.repairsQueued === 0) {
    clock.lastStewardRepairSig = '';
  }

  return res;
}

// ----------------------------------------------------------------------------
// Part B: LIVE Grounded Inter-AI Council Stream (Periodic + Major State Change)
// ----------------------------------------------------------------------------

function stepLiveGroundedCouncilStream(
  s: GameState,
  clock: BridgeRuntimeClock,
  dailyDue: boolean
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const power = getColonyPower(s);
  const powerNetW = Math.round(power.generated - power.demand);
  const powerDeficit = power.demand > 0 && powerNetW < 0;
  const activeRaiders = getActiveRaidAttackers(s);
  const raidActive =
    activeRaiders.length > 0 || Boolean(s.defense || s.pendingRaidNegotiation);
  const campCrew = getLivingAtCampColonists(s);
  const injuredCount = campCrew.filter(
    (p) => p.downed || p.hp < p.maxHp * 0.72 || p.bleeding > 0 || Boolean(p.illness)
  ).length;
  const damagedCount = countDamagedColonyStructures(s);
  const woodLow = (s.resources?.wood ?? 0) < 60;
  const steelLow = (s.resources?.steel ?? 0) < 40;

  const councilSig = `${raidActive ? 'R' : '-'}:${powerDeficit ? 'P' : '-'}:${damagedCount > 0 ? 'D' : '-'}:${injuredCount > 0 ? 'M' : '-'}:${woodLow ? 'W' : '-'}:${steelLow ? 'S' : '-'}:d${day}`;
  const periodicDue =
    clock.lastCouncilSim === -Infinity || s.gameTime - clock.lastCouncilSim >= COARSE_INTERVAL_SEC;
  const stateChanged = councilSig !== clock.lastCouncilSig;

  if (!periodicDue && !stateChanged && !dailyDue) {
    return;
  }

  clock.lastCouncilSim = s.gameTime;
  clock.lastCouncilSig = councilSig;
  clock.lastCouncilRaidSignal = Boolean(s.defense || s.pendingRaidNegotiation);

  const idx = getColonyIndex(s);
  const overrides: Partial<ColonyTelemetrySnapshot> = {};

  if (powerDeficit || (power.demand > 0 && powerNetW < 60 && power.storedWh < 70)) {
    overrides.power = {
      netW: powerNetW,
      producedW: Math.round(power.generated),
      demandW: Math.round(power.demand),
      batteryPct: Math.max(0, Math.min(100, Math.round((power.storedWh / 200) * 100))),
      solarPanels: idx.structureCounts.solar_panel ?? 0,
    };
  }

  const faith = getLiveIdeoligion(s);
  if (faith.matriarch.activeProphecy && !faith.matriarch.activeProphecy.resolved) {
    overrides.prophecy = {
      title: faith.matriarch.activeProphecy.title,
      daysUntil: Math.max(1, faith.matriarch.activeProphecy.daysUntilImpact),
      severity: 'high',
    };
  } else if (s.season === 'autumn') {
    const seasonProgress = ((day - 1) % 15) + 1;
    const daysLeft = 15 - seasonProgress;
    if (daysLeft <= 5) {
      overrides.upcomingWinterDays = Math.max(1, daysLeft);
    }
  }

  if (raidActive) {
    overrides.focusTopic = 'raid';
  } else if (injuredCount > 0) {
    overrides.focusTopic = 'medical';
  } else if (powerDeficit) {
    overrides.focusTopic = 'power';
  } else if (overrides.prophecy || overrides.upcomingWinterDays !== undefined) {
    overrides.focusTopic = 'winter_prophecy';
  }

  const snapshot = extractColonyTelemetrySnapshot(s, overrides);
  const current = getLiveAiMindStream(s);
  const updated = synthesizeGroundedCouncilExchange(current, snapshot, { maxExchanges: 1 });
  setLiveAiMindStream(s, updated);
}

// ----------------------------------------------------------------------------
// Part C: LIVE Daily Grand Overworld + Professions + Economy + Ideoligion Tick
// ----------------------------------------------------------------------------

function stepLiveExpansionDaily(s: GameState): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const exp = ensureLivingExpansionStorage(s);
  const cache = getExpansionCache(s);

  // Sync any in-place UI edits to cached Grand World or active Offensive Assault
  if (cache.grandWorld && exp.grandWorld) {
    const syncedWorld = encodeCompactGrandWorldForSave(cache.grandWorld, false);
    exp.grandWorld = syncedWorld;
    cache.grandWorldSourceRef = syncedWorld;
  }
  if (cache.offensiveAssault) {
    const syncedAssault = serializeTacticalAssault(cache.offensiveAssault);
    exp.offensiveAssault = syncedAssault;
    cache.offensiveAssaultSourceRef = syncedAssault;
  }

  if (day <= exp.lastExpansionDay) {
    return;
  }

  const daysElapsed = exp.lastExpansionDay > 0 ? Math.max(1, day - exp.lastExpansionDay) : 0;
  exp.lastExpansionDay = day;

  const seed = deriveWorldSeed(s);

  // 1. Grand Overworld Map (deterministic 16x12 continental simulation stepped every 3 days)
  const world = getLiveGrandWorld(s);
  stepGrandWorldTurn(world, day, seed);
  setLiveGrandWorld(s, world);

  // 2. Living Professions (assigns every capable adult cleanly without touching pawn.roles)
  const roster = assignColonyProfessions(
    buildProfessionInputs(s, exp.professionsByColonist),
    buildColonyProfessionNeeds(s)
  );
  const nextProfMap: Record<string, ProfessionId> = {};
  for (let i = 0; i < roster.assignments.length; i++) {
    const a = roster.assignments[i];
    nextProfMap[a.colonistId] = a.profession;
  }
  exp.professionsByColonist = nextProfMap;
  cache.professions = roster;
  cache.professionsKey = undefined;

  // 3. Norland Domestic Economy (wage circulation + commodity saturation recovery;
  //    uses a read-only stock snapshot so s.resources stays 100% untouched in manual/trader modes)
  const econ = getLiveDomesticEconomy(s);
  if (day >= 2) {
    decayMarketSaturationDaily(econ, Math.max(1, daysElapsed || 1));
    const captives = (s as BridgeAugmentedState).everydayBonds16?.captives ?? {};
    const marketColonists: MarketColonistInput[] = [];
    for (const p of s.pawns ?? []) {
      if (p.faction !== 'colony') continue;
      const cap = captives[p.id];
      marketColonists.push({
        id: p.id,
        name: p.name,
        profession: nextProfMap[p.id],
        dead: p.dead,
        downed: p.downed,
        isCaptive: Boolean(cap && cap.status === 'held'),
        isYouth: p.isYouth,
        age: p.age,
        mood: p.mood,
        rest: p.rest,
        food: p.food,
        apparelCondition: p.worn?.condition ?? 100,
        needsMedicine: p.bleeding > 0 || Boolean(p.illness) || p.hp < p.maxHp * 0.75,
      });
    }
    const idx = getColonyIndex(s);
    const extRes = s.resources as unknown as Record<string, number | undefined>;
    const stockSnapshot: DomesticStock = {
      meal: Math.max(0, Math.floor(s.resources?.meal ?? 0)),
      ale: Math.max(
        0,
        Math.floor((extRes.ale ?? 0) + ((idx.structureCounts.tavern_bar ?? 0) > 0 ? 6 : 0))
      ),
      cloth: Math.max(0, Math.floor(extRes.cloth ?? 0)),
      medicine: Math.max(0, Math.floor(s.resources?.medicine ?? 0)),
    };
    stepDailyWageAndMarketCycle(econ, marketColonists, stockSnapshot, undefined, {
      useProfessionWeights: true,
    });
  }
  setLiveDomesticEconomy(s, econ);

  // 4. Colony Ideoligion & Matriarch Prophecies
  const faith = getLiveIdeoligion(s);
  if (day >= 2) {
    const idx = getColonyIndex(s);
    const counts = idx.structureCounts as unknown as Record<string, number | undefined>;
    const hasAltar = Boolean(
      (counts.altar ?? 0) > 0 ||
        (counts.temple ?? 0) > 0 ||
        (counts.hearth_cafe ?? 0) > 0 ||
        (counts.grave ?? 0) > 0
    );
    const hasTemple = Boolean(
      (counts.temple ?? 0) > 0 ||
        ((counts.hearth_cafe ?? 0) > 0 && (counts.art_bench ?? 0) > 0)
    );
    const power = getColonyPower(s);
    const faithColonists: DailyFaithColonistInput[] = (s.pawns ?? [])
      .filter((p) => p.faction === 'colony')
      .map((p) => ({
        id: p.id,
        name: p.name,
        alive: !p.dead,
      }));
    stepDailyWorshipAndFaith(faith, faithColonists, {
      hasAltar,
      hasTemple,
      day,
      hasPoweredTech: power.powered && power.generated > 0,
      hasBooksOrLibrary: (counts.research_bench ?? 0) > 0,
      hasLivestockOrTrees: Boolean(
        s.animalHusbandry?.animals?.some((a) => !a.dead && a.kind === 'livestock')
      ),
      hasStrongDefenses: (counts.turret ?? 0) > 0 || (counts.stone_wall ?? 0) >= 8,
      seed,
    });

    if (
      day >= 8 &&
      (hasAltar || hasTemple) &&
      !faith.matriarch.activeProphecy &&
      faith.matriarch.standing > -25 &&
      day % 10 === 0
    ) {
      maybeIssueDisasterProphecy(faith.matriarch, day, seed, { hasAltar, hasTemple });
    }
  }
  setLiveIdeoligion(s, faith);
}

// ============================================================================
// Wave 32 Track 1 Live Wiring: Evening Tavern Nightlife, Post-Raid Cleaner,
// Regimes & Religious Civil Wars, Companion Pets & Frontier Transport
// ============================================================================

const ALL_CIVIL_WAR_RESOLUTIONS: readonly CivilWarResolution[] = Object.freeze([
  'charter_of_tolerance',
  'exile_rebel_leader',
  'regime_overthrow',
  'armed_suppression',
]);

const VALID_CREED_IDS = new Set<ColonyCreedId>([
  'church_of_dawn',
  'wilderness_pact',
  'iron_vanguard',
  'church_of_singularity',
  'archon_logic_creed',
]);

function toColonyCreedId(raw: string | undefined): ColonyCreedId {
  if (raw && VALID_CREED_IDS.has(raw as ColonyCreedId)) {
    return raw as ColonyCreedId;
  }
  return 'church_of_dawn';
}

function ensureWave32LifeSave(s: GameState): CompactWave32LifeSave {
  const aug = s as BridgeAugmentedState;
  if (!aug.wave32Life || typeof aug.wave32Life !== 'object') {
    aug.wave32Life = {
      v: 1,
      d: 0,
      nh: -1,
      ch: -1,
    };
  }
  return aug.wave32Life;
}

function encodeCompactAcnForSave(state: ArchitectCleanerNightlifeState): string {
  const pruned: ArchitectCleanerNightlifeState = {
    ...state,
    innovationProposals: state.innovationProposals.slice(-1),
    filthTags: state.filthTags.slice(-4),
    chronicle: state.chronicle.slice(-2),
    banter: state.banter.slice(-2),
  };
  return serializeArchitectCleanerNightlifeState(pruned);
}

function encodeCompactGovForSave(state: GovernmentCivilWarState): string {
  const pruned: GovernmentCivilWarState = {
    ...state,
    exiledLeaders: state.exiledLeaders.slice(-3),
    chronicle: state.chronicle.slice(-2),
    mindFeed: state.mindFeed.slice(-2),
  };
  return serializeGovernmentCivilWarState(pruned);
}

function encodeCompactMayorPetsForSave(state: MayorPetsCivState): string {
  const pruned: MayorPetsCivState = {
    ...state,
    weddings: state.weddings.slice(-3),
    activeDispatches: state.activeDispatches.slice(-3),
    chronicle: state.chronicle.slice(-2),
  };
  return serializeMayorPetsCivState(pruned);
}

function encodeCompactFrontierTransportForSave(state: FrontierTransportState): string {
  return serializeFrontierTransportState(state);
}

function announceWave32Chronicle(
  s: GameState,
  title: string,
  text: string,
  category: NewsCategory = 'house',
  plan = 'wave32_life',
  actorPawn?: Pawn | null
): void {
  const actor =
    actorPawn ??
    (s.pawns ?? []).find((p) => p.faction === 'colony' && !p.dead && (p.id === s.mayorId || p.isMayor)) ??
    (s.pawns ?? []).find((p) => p.faction === 'colony' && !p.dead);
  if (!actor) return;
  announce(s, {
    actor,
    category,
    title,
    text,
    plan,
  });
}

function resolveCurrentMayor(s: GameState): { id: string | null; name: string | null } {
  const living = (s.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead);
  const mayor =
    living.find((p) => p.id === s.mayorId || p.isMayor) ?? living[0] ?? null;
  return mayor ? { id: mayor.id, name: mayor.name } : { id: null, name: null };
}

/**
 * Pure typed accessor for Wave 43 Architect, Post-Raid Cleaner & Evening Tavern Nightlife state.
 * Never mutates `s` when uninitialized.
 */
export function getLiveArchitectCleanerNightlifeState(
  s: GameState
): ArchitectCleanerNightlifeState {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.wave32Life?.acn;

  if (cache.acn && cache.acnSourceRef === persisted) {
    return cache.acn;
  }

  const hydrated =
    typeof persisted === 'string' && persisted.length > 0
      ? deserializeArchitectCleanerNightlifeState(persisted)
      : createArchitectCleanerNightlifeState(deriveWorldSeed(s));
  cache.acn = hydrated;
  cache.acnSourceRef = persisted;
  return hydrated;
}

export function setLiveArchitectCleanerNightlifeState(
  s: GameState,
  next: ArchitectCleanerNightlifeState
): ArchitectCleanerNightlifeState {
  const save = ensureWave32LifeSave(s);
  const cache = getExpansionCache(s);
  const encoded = encodeCompactAcnForSave(next);
  save.acn = encoded;
  cache.acn = next;
  cache.acnSourceRef = encoded;
  return next;
}

/**
 * Pure typed accessor for Wave 44 Political Regimes & Religious/Political Civil War state.
 * Never mutates `s` when uninitialized.
 */
export function getLiveGovernmentCivilWarState(s: GameState): GovernmentCivilWarState {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.wave32Life?.gov;

  if (cache.gov && cache.govSourceRef === persisted) {
    return cache.gov;
  }

  let hydrated: GovernmentCivilWarState;
  if (typeof persisted === 'string' && persisted.length > 0) {
    hydrated = deserializeGovernmentCivilWarState(persisted);
  } else {
    const mayor = resolveCurrentMayor(s);
    const faith = getLiveIdeoligion(s);
    hydrated = createInitialGovernmentCivilWarState({
      regime: 'communal_collective',
      rulerPawnId: mayor.id,
      rulerName: mayor.name,
      officialCreedId: toColonyCreedId(faith.colonyCreed),
      day: Math.max(1, Math.floor(s.day ?? 1)),
    });
  }
  cache.gov = hydrated;
  cache.govSourceRef = persisted;
  return hydrated;
}

export function setLiveGovernmentCivilWarState(
  s: GameState,
  next: GovernmentCivilWarState
): GovernmentCivilWarState {
  const save = ensureWave32LifeSave(s);
  const cache = getExpansionCache(s);
  const encoded = encodeCompactGovForSave(next);
  save.gov = encoded;
  cache.gov = next;
  cache.govSourceRef = encoded;
  return next;
}

/**
 * Pure typed accessor for Wave 45 Mayor Landmarks, Companion Pets & Civ Drive state.
 * Never mutates `s` when uninitialized.
 */
export function getLiveMayorPetsState(s: GameState): MayorPetsCivState {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.wave32Life?.mp;

  if (cache.mayorPets && cache.mayorPetsSourceRef === persisted) {
    return cache.mayorPets;
  }

  let hydrated: MayorPetsCivState;
  if (typeof persisted === 'string' && persisted.length > 0) {
    hydrated = deserializeMayorPetsCivState(persisted);
  } else {
    const mayor = resolveCurrentMayor(s);
    hydrated = createMayorPetsCivState({
      mayorId: mayor.id,
      mayorName: mayor.name,
      legitimacy: 72,
      coupDrift: 0,
    });
  }
  cache.mayorPets = hydrated;
  cache.mayorPetsSourceRef = persisted;
  return hydrated;
}

export function setLiveMayorPetsState(
  s: GameState,
  next: MayorPetsCivState
): MayorPetsCivState {
  const save = ensureWave32LifeSave(s);
  const cache = getExpansionCache(s);
  const encoded = encodeCompactMayorPetsForSave(next);
  save.mp = encoded;
  cache.mayorPets = next;
  cache.mayorPetsSourceRef = encoded;
  return next;
}

/**
 * Pure typed accessor for Wave 34 Frontier Fishing Piers, Wild Horses & Transport Fleet state.
 * Never mutates `s` when uninitialized.
 */
export function getLiveFrontierTransportState(s: GameState): FrontierTransportState {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.wave32Life?.ft;

  if (cache.frontierTransport && cache.frontierTransportSourceRef === persisted) {
    return cache.frontierTransport;
  }

  const hydrated =
    typeof persisted === 'string' && persisted.length > 0
      ? deserializeFrontierTransportState(persisted)
      : createInitialFrontierTransportState(Math.max(1, Math.floor(s.day ?? 1)));
  cache.frontierTransport = hydrated;
  cache.frontierTransportSourceRef = persisted;
  return hydrated;
}

export function setLiveFrontierTransportState(
  s: GameState,
  next: FrontierTransportState
): FrontierTransportState {
  const save = ensureWave32LifeSave(s);
  const cache = getExpansionCache(s);
  const encoded = encodeCompactFrontierTransportForSave(next);
  save.ft = encoded;
  cache.frontierTransport = next;
  cache.frontierTransportSourceRef = encoded;
  return next;
}

/**
 * Resolves an active sectarian clash or colony civil war using one of the 4 official resolutions:
 * `'charter_of_tolerance'`, `'exile_rebel_leader'`, `'regime_overthrow'`, or `'armed_suppression'`.
 */
export function resolveLiveCivilWar(
  s: GameState,
  resolution: CivilWarResolution
): ResolveCivilWarResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Number.isFinite(s.hour) ? Math.floor(s.hour) : 14;
  const govState = getLiveGovernmentCivilWarState(s);
  const pawnDirectory: Record<string, { name: string; x: number; y: number; trait?: string; age?: number }> = {};
  for (const p of s.pawns ?? []) {
    if (p.faction !== 'colony') continue;
    pawnDirectory[p.id] = {
      name: p.name,
      x: Math.round(p.x),
      y: Math.round(p.y),
      trait: p.trait,
      age: p.age,
    };
  }

  const res = resolveCivilWar({
    government: govState.government,
    factions: govState.factions,
    resolution,
    day,
    hour,
    colonyName: s.colonyName || 'RimFront Colony',
    defenseCorps: govState.defenseCorps,
    pawnDirectory,
    seed: deriveWorldSeed(s) ^ (day * 37),
  });

  const nextGovState: GovernmentCivilWarState = {
    ...govState,
    government: res.government,
    factions: res.factions,
    exiledLeaders: res.exiledLeaderProfile
      ? [...govState.exiledLeaders, res.exiledLeaderProfile].slice(-6)
      : govState.exiledLeaders,
    chronicle: [...govState.chronicle, ...res.chronicle].slice(-6),
    mindFeed: [...govState.mindFeed, ...res.mindFeed].slice(-6),
  };
  setLiveGovernmentCivilWarState(s, nextGovState);

  // Sync Mayor & Civ state legitimacy/coupDrift
  const mpState = getLiveMayorPetsState(s);
  mpState.legitimacy = res.government.publicLegitimacy;
  mpState.coupDrift = res.government.dictatorshipDrift;
  setLiveMayorPetsState(s, mpState);

  // Record grounded resolution headline into AiMindStream & Chronicle
  const leadHeadline = res.chronicle[0];
  if (leadHeadline) {
    let stream = getLiveAiMindStream(s);
    const mf = res.mindFeed[0];
    stream = recordAiThought(stream, {
      day,
      hour,
      actorId: mf?.actorId ?? res.newRulerPawnId ?? 'leader',
      actorName: mf?.actorName ?? res.government.rulerName ?? 'Colony Council',
      actorRole: mf?.actorRole ?? 'leader_ai',
      brainSource: 'tactical_brain',
      category: 'diplomacy',
      situation: mf?.situation ?? `Colony crisis resolved via ${resolution.replace(/_/g, ' ')}.`,
      optionsConsidered: mf?.optionsConsidered?.length
        ? mf.optionsConsidered
        : [{ label: `Enact ${resolution.replace(/_/g, ' ')}`, score: 92, chosen: true }],
      decision: mf?.decision ?? leadHeadline.headline,
      actionTaken: mf?.actionTaken ?? leadHeadline.detail,
      outcome: mf?.outcome ?? `Active regime is now ${GOVERNMENT_REGIMES[res.newRegime].name}.`,
    });
    setLiveAiMindStream(s, stream);
    announceWave32Chronicle(s, leadHeadline.headline, leadHeadline.detail, 'belief', `civil_war_${resolution}`);
  }

  return res;
}

// ----------------------------------------------------------------------------
// Read-Only Wave 32 Getters (Guaranteed Pure — Never Mutates `s`)
// ----------------------------------------------------------------------------

export function getLiveRegimeAndCivilWar(s: GameState): LiveRegimeAndCivilWarSummary {
  const govState = getLiveGovernmentCivilWarState(s);
  const g = govState.government;
  const def = GOVERNMENT_REGIMES[g.regime] ?? GOVERNMENT_REGIMES.communal_collective;
  const cw = g.civilWar;
  const conflictStage: ConflictStageId = cw && !cw.resolved ? cw.stage : 'calm';
  const conflictTension = cw && !cw.resolved ? cw.tension : 0;
  const civilWarActive = Boolean(cw && !cw.resolved && cw.stageNumber >= 3);
  const sectarianClashActive = Boolean(cw && !cw.resolved && cw.stageNumber >= 2);
  const officialCreedLabel = COLONY_CREED_LABELS[g.officialCreedId] ?? 'Church of Dawn';

  const headline = civilWarActive
    ? `CIVIL WAR: ${cw!.summary}`
    : sectarianClashActive
      ? `Sectarian Clash (${conflictTension}/100): ${cw!.summary}`
      : g.dictatorshipDrift >= 50
        ? `${def.name} — Dictator drift rising (${g.dictatorshipDrift}/100), legitimacy ${g.publicLegitimacy}/100.`
        : `${def.name} (${def.rulerTitle}: ${g.rulerName ?? 'Council'}) · Legitimacy ${g.publicLegitimacy}/100 · Creed: ${officialCreedLabel}.`;

  return {
    regimeId: g.regime,
    regimeName: def.name,
    rulerPawnId: g.rulerPawnId,
    rulerName: g.rulerName,
    rulerTitle: def.rulerTitle,
    dictatorshipDrift: g.dictatorshipDrift,
    publicLegitimacy: g.publicLegitimacy,
    emergencyPowersActive: g.emergencyPowersActive,
    taxOrRationPolicy: g.taxOrRationPolicy,
    officialCreedId: g.officialCreedId,
    officialCreedLabel,
    activeDecreesCount: g.activeDecrees.length,
    undergroundOppositionStrength: g.undergroundOppositionStrength,
    factionsCount: govState.factions.length,
    sectarianClashActive,
    conflictStage,
    conflictTension,
    civilWarActive,
    civilWar: cw
      ? {
          id: cw.id,
          cause: cw.cause,
          stage: cw.stage,
          tension: cw.tension,
          rebelLeaderName: cw.rebelLeaderName,
          incumbentFactionId: cw.incumbentFactionId,
          rebelFactionId: cw.rebelFactionId,
          resolved: cw.resolved,
          resolution: cw.resolution,
          summary: cw.summary,
        }
      : null,
    exiledLeadersCount: govState.exiledLeaders.length,
    availableResolutions: ALL_CIVIL_WAR_RESOLUTIONS,
    headline,
  };
}

export function getLivePetsAndMayorSummary(s: GameState): LivePetsAndMayorSummary {
  const mp = getLiveMayorPetsState(s);
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const bonuses = computeColonyPetBonuses(mp.pets, mp.petGrief, day);
  const activeGriefCount = mp.petGrief.filter((g) => day <= g.expiresDay).length;
  const mayor = mp.mayorName ? { id: mp.mayorId, name: mp.mayorName } : resolveCurrentMayor(s);

  const pets = mp.pets.map((p) => ({
    id: p.id,
    name: p.name,
    species: p.species,
    bondedMasterId: p.bondedMasterId,
    bondedMasterName: p.bondedMasterName,
    alive: p.alive,
    fedToday: p.fedToday,
    hp: p.hp,
    maxHp: p.maxHp,
    primarySkill: getPetPrimarySkillValue(p),
  }));

  const headline =
    bonuses.livingPetCount > 0
      ? `Mayor ${mayor.name ?? 'Council'} · ${bonuses.livingPetCount} companion ${bonuses.livingPetCount === 1 ? 'pet' : 'pets'} (+${bonuses.earlyWarningDetectionBonusPct}% recon, ${bonuses.dailyHaulBatchesToIndoorDepot} haul batches/d, ${bonuses.pantrySpoilageReductionPct}% less spoilage).`
      : `Mayor ${mayor.name ?? 'Council'} (Legitimacy ${mp.legitimacy}/100) · ${mp.builtLandmarks.length} civic landmarks · No companion pets yet.`;

  return {
    mayorId: mayor.id,
    mayorName: mayor.name,
    legitimacy: mp.legitimacy,
    coupDrift: mp.coupDrift,
    councilSessionsHeld: mp.councilSessionsHeld,
    builtLandmarks: [...mp.builtLandmarks],
    weddingsCount: mp.weddings.length,
    daughterColoniesCount: mp.daughterColonies.length,
    activeDispatchesCount: mp.activeDispatches.length,
    livingPetCount: bonuses.livingPetCount,
    totalPetsCount: mp.pets.length,
    activeGriefCount,
    bonuses,
    pets,
    headline,
  };
}

export function getLiveFrontierTransport(s: GameState): LiveFrontierTransportSummary {
  const ft = getLiveFrontierTransportState(s);
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const tamedHorses = countTamedHorses(ft.horses);
  const wildHorses = ft.horses.filter((h) => !h.tamed).length;
  const mountedRidersCount = ft.horses.filter((h) => h.tamed && Boolean(h.riderPawnId)).length;
  const hasRideableHorse = ft.horses.some((h) => h.tamed && h.health >= 40);
  const mountedMapSpeedMultiplier = ft.horses.reduce(
    (best, h) =>
      h.riderPawnId
        ? Math.max(best, getMountedSpeedMultiplier(ft.horses, h.riderPawnId).mapSpeedMultiplier)
        : best,
    hasRideableHorse ? MOUNTED_MAP_SPEED_MULTIPLIER : 1.0
  );
  const mountedCaravanSpeedMultiplier = ft.horses.reduce(
    (best, h) =>
      h.riderPawnId
        ? Math.max(best, getMountedSpeedMultiplier(ft.horses, h.riderPawnId).caravanSpeedMultiplier)
        : best,
    hasRideableHorse ? MOUNTED_CARAVAN_SPEED_MULTIPLIER : 1.0
  );

  const vehicles = ft.fleet.vehicles.map((v) => ({
    id: v.id,
    modeId: v.modeId,
    name: v.name,
    durability: v.durability,
    inTransit: v.inTransit,
    destinationLabel: v.transit?.destinationLabel ?? null,
    daysRemaining: v.inTransit && v.transit ? Math.max(0, Math.ceil(v.transit.returnDay - day)) : 0,
  }));
  const inTransitCount = vehicles.filter((v) => v.inTransit).length;

  const headline =
    ft.fleet.vehicles.length > 0 || tamedHorses > 0 || ft.fishingPier?.built
      ? `Transport: ${tamedHorses} tamed ${tamedHorses === 1 ? 'horse' : 'horses'} (${mountedMapSpeedMultiplier.toFixed(2)}x speed) · ${ft.fleet.vehicles.length} fleet ${ft.fleet.vehicles.length === 1 ? 'craft' : 'craft'} (${inTransitCount} in transit) · ${ft.fishingPier?.built ? 'Fishing Pier active' : 'No pier'}.`
      : `Frontier Transport: On foot (${wildHorses} wild ${wildHorses === 1 ? 'horse' : 'horses'} spotted, 0 fleet craft).`;

  return {
    fishingPierBuilt: Boolean(ft.fishingPier?.built),
    fishingPierCondition: ft.fishingPier?.condition ?? 0,
    totalFreshFish: ft.fishingStats.totalFreshFish,
    totalPearlTrinkets: ft.fishingStats.totalPearlTrinkets,
    totalPearlSilver: ft.fishingStats.totalPearlSilver,
    totalHorses: ft.horses.length,
    tamedHorses,
    wildHorses,
    mountedRidersCount,
    mountedMapSpeedMultiplier,
    mountedCaravanSpeedMultiplier,
    fleetSize: ft.fleet.vehicles.length,
    inTransitCount,
    completedExpeditions: ft.fleet.totalTripsCompleted,
    totalCargoDeliveredKg: ft.fleet.totalCargoMovedKg,
    vehicles,
    headline,
  };
}

export function getLiveNightlifeAndCleanerSummary(s: GameState): LiveNightlifeAndCleanerSummary {
  const acn = getLiveArchitectCleanerNightlifeState(s);
  const hour = Number.isFinite(s.hour) ? s.hour : 12;
  const civicPride = computeColonyCivicPride(s, acn);
  const sanitation = evaluateColonySanitationHealth(s, acn, false);

  let activeNightlifeCount = 0;
  let tipsyCount = 0;
  let hungoverCount = 0;
  const activeParticipantNames: string[] = [];

  for (const p of s.pawns ?? []) {
    if (p.faction !== 'colony' || p.dead) continue;
    const mod = getPawnNightlifeModifiers(acn, p.id, s);
    if (mod.activeState !== null) {
      activeNightlifeCount += 1;
      activeParticipantNames.push(p.name);
      if (mod.isTipsy) tipsyCount += 1;
      if (mod.isHungover) hungoverCount += 1;
    }
  }

  const recentChronicleLines = acn.chronicle.slice(-4).map((e) => e.text);
  const recentBanterLines = acn.banter.slice(-4).map((b) => `${b.speakerName}: "${b.line}"`);
  const isEveningWindow = isEveningLeisureHour(hour);
  const isMorningHangoverWindow = isMorningHangoverHour(hour);

  const headline =
    activeNightlifeCount > 0
      ? `Tavern Nightlife: ${activeNightlifeCount} ${activeNightlifeCount === 1 ? 'colonist' : 'colonists'} unwinding (${acn.tavernCellar.aleServings} Ale left) · Cleanliness ${sanitation.cleanlinessScore}/100 · Civic Pride ${civicPride.civicPrideScore}/100.`
      : sanitation.hotspotCount > 0
        ? `Post-Raid Sanitation: ${sanitation.hotspotCount} filthy ${sanitation.hotspotCount === 1 ? 'zone' : 'zones'} awaiting ${acn.cleanerName ?? 'cleaner'} (${acn.totalTilesScrubbed} scrubbed) · Civic Pride ${civicPride.civicPrideScore}/100.`
        : `Colony Spotless (${sanitation.cleanlinessScore}/100) · Civic Pride ${civicPride.civicPrideScore}/100 · Cellar ${acn.tavernCellar.aleServings} Frontier Ale.`;

  return {
    architectName: acn.architectName,
    cleanerName: acn.cleanerName,
    cleanerMode: acn.cleanerMode,
    isEveningWindow,
    isMorningHangoverWindow,
    aleServings: acn.tavernCellar.aleServings,
    totalAleConsumed: acn.tavernCellar.totalAleConsumed,
    totalMealsConsumed: acn.tavernCellar.totalMealsConsumed,
    activeNightlifeCount,
    tipsyCount,
    hungoverCount,
    activeParticipantNames,
    totalTilesScrubbed: acn.totalTilesScrubbed,
    totalFilthRemoved: acn.totalFilthRemoved,
    hotspotCount: sanitation.hotspotCount,
    cleanlinessScore: sanitation.cleanlinessScore,
    isSpotless: sanitation.isSpotless,
    infectionRiskPct: sanitation.infectionRiskPct,
    foodPoisonRiskPct: sanitation.foodPoisonRiskPct,
    civicPrideScore: civicPride.civicPrideScore,
    civicPrideMoodBonus: civicPride.moodBonus,
    pavedWoodTiles: civicPride.pavedTimberTiles,
    pavedStoneTiles: civicPride.pavedStoneTiles,
    recentChronicleLines,
    recentBanterLines,
    headline,
  };
}

// ----------------------------------------------------------------------------
// Live Hourly/Daily Wave 32 Steppers (Strictly Day 8+, 30Hz === 60Hz Parity)
// ----------------------------------------------------------------------------

function recordNightlifeToAiMindAndChronicle(
  s: GameState,
  res: EveningTavernRevelryResult
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Number.isFinite(s.hour) ? s.hour : 20;
  const firstEntry = res.chronicleEntries[0];
  const firstBanter = res.banterLines[0];
  const firstPart = res.participants[0];

  if (!firstEntry && !firstBanter && res.hangoverTriggeredIds.length === 0) {
    return;
  }

  let stream = getLiveAiMindStream(s);
  const actorId = firstBanter?.speakerId ?? firstPart?.pawnId ?? 'tavern_host';
  const actorName = firstBanter?.speakerName ?? firstPart?.pawnName ?? 'Colony Tavern';
  const venueLabel = res.venue?.label ?? 'Colony Hearth';

  if (res.phase === 'morning_hangover' && res.hangoverTriggeredIds.length > 0) {
    const hungoverNames = (s.pawns ?? [])
      .filter((p) => res.hangoverTriggeredIds.includes(p.id))
      .map((p) => p.name);
    const namesStr = hungoverNames.join(', ') || 'Revellers';
    stream = recordAiThought(stream, {
      day,
      hour,
      actorId,
      actorName,
      actorRole: 'crew_ai',
      brainSource: 'tactical_brain',
      category: 'diplomacy',
      situation: `Morning after lively Frontier Ale toasts at ${venueLabel}; ${namesStr} woke with a mild hangover.`,
      optionsConsidered: [
        { label: 'Hydrate with water and take steady morning duties', score: 86, chosen: true },
        { label: 'Push full sprint speed despite headache', score: 30, rejectedReason: 'Mild hangover slows movement by 10% until 09:00' },
      ],
      decision: `${namesStr} nurses a mild morning hangover until 09:00.`,
      actionTaken: `Applied mild morning hangover (-10% move speed) until 09:00 recovery.`,
      outcome: `Colony morale remains elevated from last night's camaraderie.`,
    });
    setLiveAiMindStream(s, stream);
    announceWave32Chronicle(
      s,
      'Morning After at the Tavern',
      `${namesStr} woke with a mild hangover after last night's Frontier Ale toasts.`,
      'house',
      'nightlife_hangover'
    );
    return;
  }

  const chronicleText =
    firstEntry?.text ??
    res.summaryLine ??
    `${actorName} raised a mug of Frontier Ale at ${venueLabel}.`;

  stream = recordAiThought(stream, {
    day,
    hour,
    actorId,
    actorName,
    actorRole: 'crew_ai',
    brainSource: 'tactical_brain',
    category: 'diplomacy',
    situation: `Evening leisure (${Math.floor(hour)}:00) at ${venueLabel} with ${res.participants.length} ${res.participants.length === 1 ? 'colonist' : 'colonists'}.`,
    optionsConsidered: [
      { label: `Gather at ${venueLabel} for Frontier Ale toasts & tavern games`, score: 91, chosen: true },
      { label: 'Skip evening leisure and sit alone in quarters', score: 38, rejectedReason: 'Shared revelry restores joy and deepens bonds' },
    ],
    decision: chronicleText,
    actionTaken: res.summaryLine || chronicleText,
    outcome: `${res.participants.length} revellers boosted morale (${res.aleServingsConsumed} Ale poured, ${res.socialBondsDeepened} bonds deepened).`,
  });

  const linkedId = stream.thoughts[stream.thoughts.length - 1]?.id;
  if (firstBanter) {
    const partner = res.participants.find((p) => p.pawnId !== firstBanter.speakerId);
    stream = recordInterAiDialogue(stream, {
      day,
      hour,
      speakerId: firstBanter.speakerId,
      speakerName: firstBanter.speakerName,
      speakerRole: 'Colonist',
      targetName: partner?.pawnName ?? 'Tavern Crowd',
      intent: 'proposal',
      message: firstBanter.line,
      linkedDecisionId: linkedId,
    });
  }
  setLiveAiMindStream(s, stream);

  if (firstEntry) {
    announceWave32Chronicle(s, `Evening at ${venueLabel}`, firstEntry.text, 'house', 'nightlife_evening');
  }
}

function recordCleanerSweepToAiMindAndChronicle(
  s: GameState,
  cleaning: CleaningShiftResult
): void {
  if (!cleaning.ran || cleaning.tilesCleaned <= 0) return;
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Number.isFinite(s.hour) ? s.hour : 11;
  const cleanerId = cleaning.cleanerPawnId ?? 'cleaner';
  const cleanerName = cleaning.cleanerName ?? 'Colony Cleaner';
  const line =
    cleaning.chronicleLine ??
    `${cleanerName} scrubbed ${cleaning.tilesCleaned} filthy ${cleaning.tilesCleaned === 1 ? 'tile' : 'tiles'} (cleanliness ${cleaning.sanitationReport.cleanlinessScore}/100).`;

  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: cleanerId,
    actorName: cleanerName,
    actorRole: 'specialist',
    brainSource: 'tactical_brain',
    category: 'medical',
    situation: `Sanitation sweep removed ${cleaning.filthRemoved.toFixed(1)} filth across ${cleaning.tilesCleaned} ${cleaning.tilesCleaned === 1 ? 'tile' : 'tiles'}.`,
    optionsConsidered: [
      { label: 'Scrub hospital, kitchen, and post-raid blood/rubble hotspots', score: 93, chosen: true },
      { label: 'Leave debris uncleaned', score: 22, rejectedReason: 'Filthy floors elevate infection and food-poisoning risk' },
    ],
    decision: line,
    actionTaken: line,
    outcome: `Infection risk ${cleaning.infectionRiskBeforePct}% -> ${cleaning.infectionRiskAfterPct}%; cleanliness ${cleaning.sanitationReport.cleanlinessScore}/100.`,
  });
  setLiveAiMindStream(s, stream);
  announceWave32Chronicle(s, 'Post-Raid Sanitation Sweep', line, 'house', 'post_raid_cleaner');
}

function stepLiveWave32NightlifeAndCleaner(s: GameState, clock: BridgeRuntimeClock): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  // Keep Days 1-7 and Suites 61/64/138/238 100% untouched
  if (day < 8) {
    clock.wasRaidActiveForCleaner = hasActiveColonyRaid(s);
    clock.lastRaidsDefeatedObserved = Math.max(0, Math.floor(s.raidsDefeated ?? 0));
    return;
  }

  const hour = Number.isFinite(s.hour) ? s.hour : 12;
  const hourInt = Math.max(0, Math.min(23, Math.floor(hour)));
  const hourKey = day * 24 + hourInt;
  const raidActiveNow = hasActiveColonyRaid(s);
  const raidsDefeatedNow = Math.max(0, Math.floor(s.raidsDefeated ?? 0));
  const raidJustEnded =
    (clock.wasRaidActiveForCleaner && !raidActiveNow) ||
    raidsDefeatedNow > clock.lastRaidsDefeatedObserved;

  clock.wasRaidActiveForCleaner = raidActiveNow;
  clock.lastRaidsDefeatedObserved = raidsDefeatedNow;

  const save = ensureWave32LifeSave(s);
  const acn = getLiveArchitectCleanerNightlifeState(s);
  let acnDirty = false;

  // 1. Post-Raid Filth Registration (when a raid finishes)
  if (raidJustEnded && !raidActiveNow) {
    const cx = Math.floor(s.landing?.x ?? s.width / 2);
    const cy = Math.floor(s.landing?.y ?? s.height / 2);
    const existingHotspots = scanFilthyColonyZones(s, acn);
    if (existingHotspots.length > 0) {
      const top = existingHotspots[0];
      registerColonyFilthEvent(acn, s, top.x, top.y, 0.35, 'raid_blood');
      acnDirty = true;
    } else if (cx >= 0 && cy >= 0 && cy < s.height && cx < s.width) {
      registerColonyFilthEvent(acn, s, cx, cy, 0.45, 'raid_blood');
      acnDirty = true;
    }
  }

  // 2. Post-Raid Cleaner Sweeps (quantized once per integer hour when hotspots exist)
  if (!raidActiveNow && hourKey > save.ch) {
    save.ch = hourKey;
    const hotspots = scanFilthyColonyZones(s, acn);
    if (hotspots.length > 0 && (acn.filthTags.length > 0 || hotspots.length >= 2 || (s.raidsDefeated ?? 0) > 0)) {
      const assignment = assignColonyCleaner(s, acn);
      const cleanerPawn = assignment.cleanerPawnId
        ? (s.pawns ?? []).find((p) => p.id === assignment.cleanerPawnId) ?? null
        : null;
      // Fixed deterministic 5s shift budget per quantized hour for 30Hz === 60Hz parity
      const cleaning = stepColonyCleaningShift(s, cleanerPawn, 5, acn);
      acnDirty = true;
      if (cleaning.ran && cleaning.tilesCleaned > 0) {
        recordCleanerSweepToAiMindAndChronicle(s, cleaning);
      }
    }
  }

  // 3. Evening Tavern Nightlife (19:00-23:30), Morning Hangover (06:00-09:00) & 10:00 recovery
  const hasPendingHangover = Object.values(acn.pawnNightlife).some(
    (rec) => rec.hangoverActive || (rec.hangoverForDay !== null && day >= rec.hangoverForDay)
  );
  const eveningWindow = isEveningLeisureHour(hour);
  const morningWindow = isMorningHangoverHour(hour);
  const recoveryWindow = hourInt === 10 && hasPendingHangover;

  if (hourKey > save.nh && (eveningWindow || morningWindow || recoveryWindow)) {
    const foodBufferOk =
      acn.tavernCellar.aleServings > 0 ||
      Math.floor(s.resources?.meal ?? 0) + Math.floor(s.resources?.raw_food ?? 0) >= 6;
    if (!eveningWindow || (!raidActiveNow && foodBufferOk)) {
      save.nh = hourKey;
      const nightlife = stepEveningTavernRevelry(s, acn, { rounds: 1 });
      if (nightlife.ran || nightlife.hangoverTriggeredIds.length > 0 || nightlife.hangoverRecoveredIds.length > 0) {
        acnDirty = true;
        recordNightlifeToAiMindAndChronicle(s, nightlife);
      }
    }
  }

  if (acnDirty) {
    setLiveArchitectCleanerNightlifeState(s, acn);
  }
}

function buildPoliticianSnapshotsForLive(
  s: GameState,
  faith: IdeoligionFaithState,
  govState: GovernmentCivilWarState
): PoliticianSnapshot[] {
  const list: PoliticianSnapshot[] = [];
  for (const p of s.pawns ?? []) {
    if (p.faction !== 'colony') continue;
    const cf = faith.colonists[p.id];
    const traitBonus =
      p.trait === 'Brave' || p.trait === 'Greedy' || p.trait === 'Hardworking' ? 14 : 0;
    const isRuler = p.id === govState.government.rulerPawnId || p.id === s.mayorId || Boolean(p.isMayor);
    const leadershipScore = Math.max(p.skills?.intellectual ?? 3, p.skills?.shooting ?? 3);
    const ambition = Math.min(
      95,
      Math.max(
        15,
        Math.round(30 + leadershipScore * 3 + traitBonus + (isRuler ? 12 : 0))
      )
    );
    list.push({
      id: p.id,
      name: p.name,
      ambition,
      loyalty: Math.round(p.mood ?? 65),
      charisma: Math.round(p.skills?.intellectual ?? 4),
      trait: p.trait,
      age: p.age,
      isRuler,
      creedId: toColonyCreedId(cf?.creedId ?? faith.colonyCreed),
      dead: p.dead,
    });
  }
  return list;
}

function syncReligiousSectFactions(
  s: GameState,
  faith: IdeoligionFaithState,
  govState: GovernmentCivilWarState
): InternalFaction[] {
  const existing = govState.factions.map((f) => ({ ...f, memberPawnIds: [...f.memberPawnIds] }));
  const byCreed = new Map<ColonyCreedId, Pawn[]>();
  for (const p of s.pawns ?? []) {
    if (p.faction !== 'colony' || p.dead) continue;
    const cid = toColonyCreedId(faith.colonists[p.id]?.creedId ?? faith.colonyCreed);
    const arr = byCreed.get(cid) ?? [];
    arr.push(p);
    byCreed.set(cid, arr);
  }

  if (byCreed.size >= 2) {
    const sortedCreeds = Array.from(byCreed.keys()).sort();
    for (const cid of sortedCreeds) {
      const members = byCreed.get(cid)!;
      const leader = members[0];
      const existingSect = existing.find((f) => f.kind === 'religious_sect' && f.creedId === cid);
      if (existingSect) {
        existingSect.memberPawnIds = members.map((m) => m.id);
        if (!members.some((m) => m.id === existingSect.leaderPawnId)) {
          existingSect.leaderPawnId = leader.id;
          existingSect.leaderName = leader.name;
        }
      } else {
        const label = COLONY_CREED_LABELS[cid];
        const isOfficial = cid === govState.government.officialCreedId;
        existing.push({
          id: `sect_${cid}`,
          name: label,
          kind: 'religious_sect',
          creedId: cid,
          leaderPawnId: leader.id,
          leaderName: leader.name,
          leaderTrait: leader.trait,
          leaderAge: leader.age,
          memberPawnIds: members.map((m) => m.id),
          grievance: isOfficial ? 24 : 58,
          radicalization: isOfficial ? 22 : 52,
          demand: isOfficial
            ? `Uphold ${label} as the colony's guiding creed`
            : `Grant shrine autonomy or primacy to ${label}`,
          demandKind: isOfficial ? 'creed_primacy' : 'shrine',
          armedBarricadesBuilt: false,
        });
      }
    }
  }
  return existing;
}

function stepLiveWave32LifeDaily(s: GameState): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  // Keep Days 1-7 and Suites 61/64/138/238 100% untouched
  if (day < 8) {
    return;
  }

  const save = ensureWave32LifeSave(s);
  if (day <= save.d) {
    return;
  }

  const daysElapsed = save.d > 0 ? Math.max(1, day - save.d) : 1;
  save.d = day;

  const seed = deriveWorldSeed(s);
  const hour = Number.isFinite(s.hour) ? Math.floor(s.hour) : 9;
  const campCrew = getLivingAtCampColonists(s);
  const avgMood =
    campCrew.length > 0
      ? campCrew.reduce((sum, p) => sum + (p.mood ?? 65), 0) / campCrew.length
      : 65;

  // 1. Regimes & Religious Civil Wars
  const faith = getLiveIdeoligion(s);
  const govState = getLiveGovernmentCivilWarState(s);
  const mayor = resolveCurrentMayor(s);
  if (!govState.government.rulerPawnId && mayor.id) {
    govState.government.rulerPawnId = mayor.id;
    govState.government.rulerName = mayor.name;
  }
  if (!govState.government.civilWar || govState.government.civilWar.resolved) {
    govState.government.officialCreedId = toColonyCreedId(faith.colonyCreed);
  }

  const politicians = buildPoliticianSnapshotsForLive(s, faith, govState);
  const crisisActive =
    hasActiveColonyRaid(s) ||
    Boolean(s.defense || s.pendingRaidNegotiation) ||
    avgMood < 42;

  const regimeRes = stepPoliticalRegime({
    government: govState.government,
    politicians,
    day,
    hour,
    crisisActive,
    averageMood: avgMood,
    autopilotEnabled: s.autopilot?.enabled === true,
    seed: seed ^ (day * 17),
  });

  let nextGov = regimeRes.government;
  let nextFactions = syncReligiousSectFactions(s, faith, {
    ...govState,
    government: nextGov,
  });

  if (
    regimeRes.spawnedOppositionFaction &&
    !nextFactions.some((f) => f.id === regimeRes.spawnedOppositionFaction!.id)
  ) {
    nextFactions.push(regimeRes.spawnedOppositionFaction);
  }

  const newChronicle = [...regimeRes.chronicle];
  const newMindFeed = [...regimeRes.mindFeed];

  if (
    nextFactions.length >= 2 ||
    (nextGov.civilWar && !nextGov.civilWar.resolved) ||
    nextGov.undergroundOppositionStrength >= 40
  ) {
    const conflictRes = stepReligiousAndPoliticalConflict({
      government: nextGov,
      factions: nextFactions,
      defenseCorps: govState.defenseCorps,
      day,
      hour,
      hasToleranceCharter: nextGov.regime === 'frontier_republic',
      averageMood: avgMood,
      seed: seed ^ (day * 29),
    });
    nextGov = conflictRes.government;
    nextFactions = conflictRes.factions;
    newChronicle.push(...conflictRes.chronicle);
    newMindFeed.push(...conflictRes.mindFeed);
  }

  const updatedGovState: GovernmentCivilWarState = {
    ...govState,
    government: nextGov,
    factions: nextFactions,
    chronicle: [...govState.chronicle, ...newChronicle].slice(-6),
    mindFeed: [...govState.mindFeed, ...newMindFeed].slice(-6),
  };
  setLiveGovernmentCivilWarState(s, updatedGovState);

  if (newChronicle.length > 0) {
    const top = newChronicle[newChronicle.length - 1];
    const mf = newMindFeed[newMindFeed.length - 1];
    let stream = getLiveAiMindStream(s);
    stream = recordAiThought(stream, {
      day,
      hour,
      actorId: mf?.actorId ?? nextGov.rulerPawnId ?? 'council',
      actorName: mf?.actorName ?? nextGov.rulerName ?? 'Colony Council',
      actorRole: mf?.actorRole ?? 'leader_ai',
      brainSource: 'tactical_brain',
      category: 'diplomacy',
      situation: mf?.situation ?? top.detail,
      optionsConsidered: mf?.optionsConsidered?.length
        ? mf.optionsConsidered
        : [{ label: top.headline, score: 85, chosen: true }],
      decision: mf?.decision ?? top.headline,
      actionTaken: mf?.actionTaken ?? top.detail,
      outcome: mf?.outcome ?? `Regime: ${GOVERNMENT_REGIMES[nextGov.regime].name} (Legitimacy ${nextGov.publicLegitimacy}/100).`,
    });
    setLiveAiMindStream(s, stream);
    announceWave32Chronicle(s, top.headline, top.detail, 'belief', 'regime_politics');
  }

  // 2. Companion Pets & Mayor Summary (real upkeep, zero freebies)
  const mpState = getLiveMayorPetsState(s);
  if (mayor.id) {
    mpState.mayorId = mayor.id;
    mpState.mayorName = mayor.name;
  }
  mpState.legitimacy = nextGov.publicLegitimacy;
  mpState.coupDrift = nextGov.dictatorshipDrift;

  if (mpState.pets.length > 0) {
    const trainers: PetTrainerInput[] = campCrew.map((p) => ({
      id: p.id,
      name: p.name,
      handlingSkill: Math.round(p.skills?.growing ?? 5),
      alive: !p.dead,
    }));
    const petStep = stepPetCareAndTraining(
      mpState.pets,
      { raw_food: Math.max(0, s.resources?.raw_food ?? 0) },
      trainers,
      day,
      { seed: seed ^ (day * 43), existingGrief: mpState.petGrief, trainEachDay: true }
    );
    if (petStep.rawFoodConsumed > 0 && s.resources) {
      s.resources.raw_food = Math.max(
        0,
        Math.round(((s.resources.raw_food ?? 0) - petStep.rawFoodConsumed) * 100) / 100
      );
    }
    mpState.pets = petStep.pets;
    mpState.petGrief = petStep.activeGriefRecords;
    if (petStep.chronicleLines.length > 0) {
      const note = petStep.chronicleLines[0];
      mpState.chronicle = [...mpState.chronicle, { day, category: 'pet' as const, text: note }].slice(-6);
      let stream = getLiveAiMindStream(s);
      stream = recordAiThought(stream, {
        day,
        hour,
        actorId: trainers[0]?.id ?? 'handler',
        actorName: trainers[0]?.name ?? 'Pet Handler',
        actorRole: 'specialist',
        brainSource: 'tactical_brain',
        category: 'diplomacy',
        situation: `Daily companion pet care (${petStep.fedCount} fed, ${petStep.rawFoodConsumed} raw food).`,
        optionsConsidered: [
          { label: 'Feed and train bonded companion pets', score: 88, chosen: true },
          { label: 'Skip training drills today', score: 42, rejectedReason: 'Trained pets boost recon, hauling, and camp security' },
        ],
        decision: note,
        actionTaken: note,
        outcome: `Living pets: ${petStep.bonuses.livingPetCount}; recon +${petStep.bonuses.earlyWarningDetectionBonusPct}%, hauls ${petStep.bonuses.dailyHaulBatchesToIndoorDepot}/d.`,
      });
      setLiveAiMindStream(s, stream);
    }
  }

  if (mpState.daughterColonies.length > 0) {
    const dcRes = stepDaughterColonies(mpState.daughterColonies, day, seed ^ (day * 53));
    mpState.daughterColonies = dcRes.daughterColonies;
    if (dcRes.deliveries.length > 0 && s.resources) {
      s.resources.silver = (s.resources.silver ?? 0) + dcRes.totalSilverDelivered;
      const line = dcRes.deliveries[0].chronicleLine;
      mpState.chronicle = [...mpState.chronicle, { day, category: 'director' as const, text: line }].slice(-6);
      announceWave32Chronicle(s, 'Daughter Colony Convoy', line, 'market', 'daughter_colony_convoy');
    }
  }
  setLiveMayorPetsState(s, mpState);

  // 3. Frontier Transport (Horses & Fleet Transit)
  const ftState = getLiveFrontierTransportState(s);
  let ftDirty = false;
  if (ftState.horses.length > 0) {
    stepHorseHerd(ftState.horses, daysElapsed);
    ftDirty = true;
  }
  if (ftState.fleet.vehicles.length > 0) {
    const fleetRes = stepTransportFleet(ftState.fleet, day);
    ftDirty = true;
    if (fleetRes.completedExpeditions.length > 0) {
      const done = fleetRes.completedExpeditions[0];
      const line = `${done.vehicleName} returned from ${done.destinationLabel ?? 'frontier route'} (${done.cargoWeightKg} kg cargo delivered).`;
      let stream = getLiveAiMindStream(s);
      stream = recordAiThought(stream, {
        day,
        hour,
        actorId: mayor.id ?? 'transport',
        actorName: mayor.name ?? 'Transport Quartermaster',
        actorRole: 'steward',
        brainSource: 'tactical_brain',
        category: 'economy',
        situation: `Frontier transport vehicle ${done.vehicleName} completed its ${done.distanceTiles}-tile expedition.`,
        optionsConsidered: [
          { label: 'Log cargo delivery and inspect vehicle durability', score: 90, chosen: true },
          { label: 'Leave vessel unlogged at depot', score: 25, rejectedReason: 'Fleet readiness requires inspection after transit' },
        ],
        decision: line,
        actionTaken: line,
        outcome: `Total fleet trips completed: ${ftState.fleet.totalTripsCompleted}.`,
      });
      setLiveAiMindStream(s, stream);
      announceWave32Chronicle(s, 'Frontier Transport Returned', line, 'market', 'frontier_transport_return');
    }
  }
  if (ftDirty) {
    setLiveFrontierTransportState(s, ftState);
  }
}

// ============================================================================
// Wave 33 Track 1 Live Wiring: Out-of-the-Box Emergent Sandbox (Day 10+)
// AI Schism, 6 Forbidden Lab Inventions, Exiled Nemesis Rivals & Black Market
// ============================================================================

const EMERGENT_SANDBOX_START_DAY = 10;

function ensureWave33EmergentSave(s: GameState): CompactWave33EmergentSave {
  const aug = s as BridgeAugmentedState;
  if (!aug.wave33Emergent || typeof aug.wave33Emergent !== 'object') {
    aug.wave33Emergent = {
      v: 1,
      d: 0,
      es: '',
    };
  }
  return aug.wave33Emergent;
}

function encodeCompactEmergentForSave(state: EmergentSandboxState): string {
  const pruned: EmergentSandboxState = {
    ...state,
    chronicle: state.chronicle.slice(-4),
    mindDigests: state.mindDigests.slice(-3),
  };
  return serializeEmergentSandbox(pruned);
}

/**
 * Pure typed accessor for Wave 33 Live Emergent Sandbox state.
 * Never mutates `s` when uninitialized.
 */
export function getLiveEmergentSandboxState(s: GameState): EmergentSandboxState {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.wave33Emergent?.es;

  if (cache.emergentSandbox && cache.emergentSandboxSourceRef === persisted) {
    return cache.emergentSandbox;
  }

  const hydrated =
    typeof persisted === 'string' && persisted.length > 0
      ? deserializeEmergentSandbox(persisted)
      : createInitialEmergentSandboxState(deriveWorldSeed(s));
  cache.emergentSandbox = hydrated;
  cache.emergentSandboxSourceRef = persisted;
  return hydrated;
}

export function setLiveEmergentSandboxState(
  s: GameState,
  next: EmergentSandboxState
): EmergentSandboxState {
  const save = ensureWave33EmergentSave(s);
  const cache = getExpansionCache(s);
  const encoded = encodeCompactEmergentForSave(next);
  save.es = encoded;
  cache.emergentSandbox = next;
  cache.emergentSandboxSourceRef = encoded;
  return next;
}

function computeColonyResearchPointsAvailable(s: GameState): number {
  let total = 0;
  const prog = s.research?.progress as Record<string, number> | undefined;
  const unlocked = s.research?.unlocked as Record<string, boolean> | undefined;
  if (prog) {
    for (const [techId, val] of Object.entries(prog)) {
      if (typeof val === 'number' && Number.isFinite(val) && val > 0 && !unlocked?.[techId]) {
        total += val;
      }
    }
  }
  for (const p of s.pawns ?? []) {
    if (
      p.faction === 'colony' &&
      !p.dead &&
      p.lifeStats &&
      typeof p.lifeStats.researchPoints === 'number' &&
      Number.isFinite(p.lifeStats.researchPoints) &&
      p.lifeStats.researchPoints > 0
    ) {
      total += p.lifeStats.researchPoints;
    }
  }
  return Math.floor(total);
}

function deductColonyResearchPoints(s: GameState, amount: number): void {
  let remaining = Math.max(0, amount);
  if (remaining <= 0) return;

  const prog = s.research?.progress as Record<string, number> | undefined;
  const unlocked = s.research?.unlocked as Record<string, boolean> | undefined;
  if (prog) {
    for (const techId of Object.keys(prog).sort()) {
      if (remaining <= 0) break;
      if (unlocked?.[techId]) continue;
      const avail = Math.max(0, Number(prog[techId] ?? 0));
      if (avail <= 0) continue;
      const take = Math.min(avail, remaining);
      prog[techId] = Math.round((avail - take) * 100) / 100;
      remaining -= take;
    }
  }

  if (remaining > 0) {
    for (const p of s.pawns ?? []) {
      if (remaining <= 0) break;
      if (p.faction !== 'colony' || p.dead || !p.lifeStats) continue;
      const avail = Math.max(0, Number(p.lifeStats.researchPoints ?? 0));
      if (avail <= 0) continue;
      const take = Math.min(avail, remaining);
      p.lifeStats.researchPoints = Math.round((avail - take) * 100) / 100;
      remaining -= take;
    }
  }
}

function buildLiveEmergentResourceBag(s: GameState): EmergentResourceBag {
  return {
    wood: Math.max(0, Math.floor(s.resources?.wood ?? 0)),
    steel: Math.max(0, Math.floor(s.resources?.steel ?? 0)),
    silver: Math.max(0, Math.floor(s.resources?.silver ?? 0)),
    component: Math.max(0, Math.floor(s.resources?.component ?? 0)),
    medicine: Math.max(0, Math.floor(s.resources?.medicine ?? 0)),
  };
}

function applyEmergentResourceDeduction(
  s: GameState,
  before: EmergentResourceBag,
  after: EmergentResourceBag
): void {
  if (!s.resources) return;
  const woodDelta = Math.max(0, before.wood - after.wood);
  const steelDelta = Math.max(0, before.steel - after.steel);
  const silverDelta = Math.max(0, before.silver - after.silver);
  const componentDelta = Math.max(0, before.component - after.component);

  if (woodDelta > 0) s.resources.wood = Math.max(0, (s.resources.wood ?? 0) - woodDelta);
  if (steelDelta > 0) s.resources.steel = Math.max(0, (s.resources.steel ?? 0) - steelDelta);
  if (silverDelta > 0) s.resources.silver = Math.max(0, (s.resources.silver ?? 0) - silverDelta);
  if (componentDelta > 0) {
    s.resources.component = Math.max(0, (s.resources.component ?? 0) - componentDelta);
  }
}

function applyMatriarchStandingDelta(s: GameState, delta: number): void {
  if (!Number.isFinite(delta) || delta === 0) return;
  const faith = getLiveIdeoligion(s);
  faith.matriarch.standing = Math.max(
    -100,
    Math.min(100, Math.round(faith.matriarch.standing + delta))
  );
  setLiveIdeoligion(s, faith);
}

function computeLiveAiSchismTelemetry(s: GameState): AiSchismTelemetry {
  const faith = getLiveIdeoligion(s);
  const govState = getLiveGovernmentCivilWarState(s);
  const aug = s as BridgeAugmentedState;
  const living = (s.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead);

  let singularityFollowers = 0;
  let neuralAiChipCount = Math.max(0, Math.floor(aug.wave33Emergent?.nc ?? 0));
  let moodSum = 0;

  for (const p of living) {
    moodSum += Number.isFinite(p.mood) ? p.mood : 60;
    const creedId = faith.colonists[p.id]?.creedId ?? faith.colonyCreed;
    if (creedId === 'church_of_singularity' || creedId === 'archon_logic_creed') {
      singularityFollowers += 1;
    }
    const implants = getPawnImplants(p);
    if (implants.brain === 'neural_ai_chip') {
      neuralAiChipCount += 1;
    }
  }

  const colonyHarmony =
    living.length > 0 ? Math.max(0, Math.min(100, Math.round(moodSum / living.length))) : 55;
  const power = getColonyPower(s);
  const counts = getColonyIndex(s).structureCounts as unknown as Record<string, number | undefined>;
  const poweredMachineCount = power.powered
    ? (counts.research_bench ?? 0) +
      (counts.turret ?? 0) +
      (counts.deep_drill ?? 0) +
      (counts.hydroponics ?? 0) +
      (counts.smelter ?? 0) +
      (counts.battery ?? 0) +
      (counts.solar_panel ?? 0) +
      (counts.wind_turbine ?? 0) +
      (counts.wood_generator ?? 0) +
      (counts.chemfuel_generator ?? 0) +
      (counts.watermill_generator ?? 0) +
      (counts.geothermal_generator ?? 0)
    : 0;

  return {
    singularityFollowers,
    neuralAiChipCount,
    colonyHarmony,
    regimeLegitimacy: govState.government.publicLegitimacy,
    poweredMachineCount,
  };
}

function computeLiveForbiddenLabContext(s: GameState): ForbiddenLabContext {
  const counts = getColonyIndex(s).structureCounts as unknown as Record<string, number | undefined>;
  const hasBench = (counts.research_bench ?? 0) > 0;
  const power = getColonyPower(s);
  const campCrew = getLivingAtCampColonists(s);
  const activeResearchers = hasBench
    ? campCrew.filter((p) => p.job?.type === 'research' || (p.skills?.intellectual ?? 0) >= 4).length
    : 0;

  return {
    activeResearchers,
    labPowered: hasBench && power.powered && power.generated > 0,
    researchPointsAvailable: computeColonyResearchPointsAvailable(s),
  };
}

function computeColonyDefenderPower(s: GameState): number {
  const campCrew = getLivingAtCampColonists(s);
  const counts = getColonyIndex(s).structureCounts as unknown as Record<string, number | undefined>;
  let power = 0;
  for (const p of campCrew) {
    if (p.downed) continue;
    const shoot = Number.isFinite(p.skills?.shooting) ? p.skills.shooting : 3;
    const melee = Number.isFinite(p.skills?.melee) ? p.skills.melee : 3;
    power += 10 + shoot * 2 + melee * 1.5 + (p.weapon ? 8 : 0);
  }
  power += (counts.turret ?? 0) * 14;
  power += (counts.stone_wall ?? 0) * 0.5;
  return Math.round(power);
}

function recordEmergentThoughtAndChronicle(
  s: GameState,
  opts: {
    title: string;
    headline: string;
    newsCategory: NewsCategory;
    plan: string;
    aiCategory: AiThoughtCategory;
    actorId: string;
    actorName: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Number.isFinite(s.hour) ? Math.floor(s.hour) : 12;
  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: opts.actorId,
    actorName: opts.actorName,
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: opts.situation,
    optionsConsidered: [
      { label: opts.decision, score: 88, chosen: true },
      { label: 'Hold steady and observe', score: 44, rejectedReason: 'Emergent colony development requires active response' },
    ],
    decision: opts.decision,
    actionTaken: opts.headline,
    outcome: opts.outcome,
  });
  setLiveAiMindStream(s, stream);
  announceWave32Chronicle(s, opts.title, opts.headline, opts.newsCategory, opts.plan);
}

/**
 * Pure read-only summary of Wave 33 Live Emergent Sandbox (AI Schism, Forbidden Lab,
 * Exiled Nemesis Rivals & Underground Black Market). Never mutates `s`.
 */
export function getLiveEmergentSandboxSummary(s: GameState): LiveEmergentSandboxSummary {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const emergent = getLiveEmergentSandboxState(s);
  const telemetry = computeLiveAiSchismTelemetry(s);
  const modifiers = getEmergentColonyModifiers(emergent);
  const researchPointsAvailable = computeColonyResearchPointsAvailable(s);

  const activeInventions = emergent.forbiddenLab.built.map((b) => {
    const def = FORBIDDEN_INVENTION_CATALOG[b.id];
    return {
      id: b.id,
      name: def.name,
      tagline: def.tagline,
      prosText: def.prosText,
      consText: def.consText,
      builtDay: b.builtDay,
      active: b.active,
    };
  });

  const exiledAbroadCount = emergent.nemeses.filter((n) => n.status === 'exiled_abroad').length;
  const returnedActiveCount = emergent.nemeses.filter((n) => n.status === 'returned_active').length;
  const resolvedCount = emergent.nemeses.filter(
    (n) => n.status === 'reconciled' || n.status === 'defeated' || n.status === 'paid_off'
  ).length;

  const openOffersCount = emergent.blackMarket.offers.filter((o) => !o.purchased).length;
  const awaitingDecision =
    emergent.aiSchism.stage === 'debate' || emergent.aiSchism.stage === 'civic_proposal';
  const situationSummary = buildEmergentSituationSummary(emergent);
  const recentChronicleLines = buildEmergentChronicleDigest(emergent, 6);

  const headline =
    returnedActiveCount > 0
      ? `Emergent Alert: ${returnedActiveCount} exiled ${returnedActiveCount === 1 ? 'nemesis has' : 'nemeses have'} returned to the frontier!`
      : awaitingDecision
        ? `AI Schism (${emergent.aiSchism.stage.replace(/_/g, ' ')}): ${emergent.aiSchism.proposalSpokesperson} awaits council verdict.`
        : emergent.aiSchism.stage === 'rogue_machine_schism'
          ? `Rogue Machine Schism active (${emergent.aiSchism.sabotagedMachineCount} sabotaged) · Black Market at ${emergent.blackMarket.coveName}.`
          : `Emergent Sandbox: ${activeInventions.filter((i) => i.active).length}/6 lab prototypes · ${openOffersCount} black-market lots at ${emergent.blackMarket.coveName}.`;

  return {
    day,
    active: day >= EMERGENT_SANDBOX_START_DAY || Boolean(aug.wave33Emergent?.es),
    aiSchism: {
      stage: emergent.aiSchism.stage,
      awakeningScore: emergent.aiSchism.awakeningScore,
      thresholdScore: AI_SCHISM_THRESHOLD_SCORE,
      proposalSpokesperson: emergent.aiSchism.proposalSpokesperson,
      debateTension: emergent.aiSchism.debateTension,
      sabotagedMachineCount: emergent.aiSchism.sabotagedMachineCount,
      pactSignedDay: emergent.aiSchism.pactSignedDay,
      schismPacifiedDay: emergent.aiSchism.schismPacifiedDay,
      singularityFollowers: telemetry.singularityFollowers,
      neuralAiChipCount: telemetry.neuralAiChipCount,
      awaitingDecision,
    },
    forbiddenLab: {
      discoveredIds: [...emergent.forbiddenLab.discoveredIds],
      builtIds: emergent.forbiddenLab.built.map((b) => b.id),
      activeInventions,
      catalogCount: FORBIDDEN_INVENTION_IDS.length,
      lastBreakthroughDay: emergent.forbiddenLab.lastBreakthroughDay,
      researchPointsAvailable,
    },
    nemeses: {
      exiledAbroadCount,
      returnedActiveCount,
      resolvedCount,
      rivals: emergent.nemeses.map((n) => ({
        id: n.id,
        name: n.name,
        formerRole: n.formerRole,
        cause: n.cause,
        exileDay: n.exileDay,
        returnDay: n.returnDay,
        status: n.status,
        arcKind: n.arcKind,
        prosthetics: [...n.prosthetics],
        scars: [...n.scars],
        rivalryProfile: n.rivalryProfile
          ? { ...n.rivalryProfile, coordHint: { ...n.rivalryProfile.coordHint } }
          : null,
        storyNote: n.storyNote,
      })),
    },
    blackMarket: {
      coveName: emergent.blackMarket.coveName,
      smugglingHeat: emergent.blackMarket.smugglingHeat,
      lastRefreshDay: emergent.blackMarket.lastRefreshDay,
      totalDealsClosed: emergent.blackMarket.totalDealsClosed,
      totalDiscoveries: emergent.blackMarket.totalDiscoveries,
      openOffersCount,
      offers: emergent.blackMarket.offers.map((o) => ({ ...o })),
    },
    modifiers,
    recentChronicleLines,
    situationSummary,
    headline,
  };
}

/**
 * Paid live action: build a Forbidden Lab accidental invention using real Steel,
 * Components, Wood/Silver, and accrued Research points (zero freebies).
 * If `inventionId` is omitted, selects the first discovered-but-unbuilt (or unbuilt)
 * affordable prototype from the 6-invention catalog.
 */
export function runLiveForbiddenLabExperiment(
  s: GameState,
  inventionId?: ForbiddenInventionId
): BuildForbiddenInventionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const emergent = getLiveEmergentSandboxState(s);
  const bagBefore = buildLiveEmergentResourceBag(s);
  const bagWorking: EmergentResourceBag = { ...bagBefore };
  const researchAvail = computeColonyResearchPointsAvailable(s);

  let targetId: ForbiddenInventionId | undefined = inventionId;
  if (!targetId) {
    const builtSet = new Set(emergent.forbiddenLab.built.map((b) => b.id));
    const discoveredUnbuilt = emergent.forbiddenLab.discoveredIds.filter((id) => !builtSet.has(id));
    const allUnbuilt = FORBIDDEN_INVENTION_IDS.filter((id) => !builtSet.has(id));
    const isAffordable = (id: ForbiddenInventionId): boolean => {
      const c = FORBIDDEN_INVENTION_CATALOG[id].cost;
      return (
        bagWorking.steel >= c.steel &&
        bagWorking.component >= c.component &&
        bagWorking.wood >= (c.wood ?? 0) &&
        bagWorking.silver >= (c.silver ?? 0) &&
        researchAvail >= c.researchPoints
      );
    };
    targetId =
      discoveredUnbuilt.find(isAffordable) ??
      discoveredUnbuilt[0] ??
      allUnbuilt.find(isAffordable) ??
      allUnbuilt[0] ??
      FORBIDDEN_INVENTION_IDS[0];
  }

  const res = buildForbiddenInvention(emergent, targetId, bagWorking, researchAvail, day);
  if (res.ok) {
    applyEmergentResourceDeduction(s, bagBefore, bagWorking);
    deductColonyResearchPoints(s, res.researchSpent);
    setLiveEmergentSandboxState(s, emergent);
    const def = FORBIDDEN_INVENTION_CATALOG[res.inventionId];
    recordEmergentThoughtAndChronicle(s, {
      title: `Forbidden Lab: ${def.name}`,
      headline: res.headline,
      newsCategory: 'house',
      plan: `forbidden_lab_${res.inventionId}`,
      aiCategory: 'innovation',
      actorId: 'emergent_forbidden_lab',
      actorName: 'Chief Engineer',
      situation: `Experimental prototype ${def.name} funded with ${res.steelSpent} Steel, ${res.componentSpent} Comp, ${res.researchSpent} Research.`,
      decision: `Construct ${def.name}`,
      outcome: `Pros: ${def.prosText} Tradeoff: ${def.consText}`,
    });
  }
  return res;
}

/**
 * Paid live action: purchase a secret contraband lot from the Underground Black Market
 * using real Silver. Applies Matriarch standing penalty if spies discover the deal,
 * credits real contraband utility, and records Chronicle & AiMindStream entries.
 */
export function tradeLiveBlackMarketOffer(
  s: GameState,
  offerId: string
): BlackMarketPurchaseResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const emergent = getLiveEmergentSandboxState(s);
  const bagBefore = buildLiveEmergentResourceBag(s);
  const bagWorking: EmergentResourceBag = { ...bagBefore };

  const res = purchaseBlackMarketOffer(emergent, offerId, bagWorking, day);
  if (res.ok) {
    applyEmergentResourceDeduction(s, bagBefore, bagWorking);
    if (res.matriarchStandingDelta !== 0) {
      applyMatriarchStandingDelta(s, res.matriarchStandingDelta);
    }

    const save = ensureWave33EmergentSave(s);
    if (res.category === 'neural_chip') {
      save.nc = Math.max(0, Math.floor(save.nc ?? 0)) + 1;
    } else if (res.category === 'forbidden_knowledge_book') {
      const living = (s.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead);
      const scholar = [...living].sort(
        (a, b) => (b.skills?.intellectual ?? 0) - (a.skills?.intellectual ?? 0) || a.id.localeCompare(b.id)
      )[0];
      if (scholar) {
        const stats = scholar.lifeStats ?? {
          joinedDay: 1,
          structuresBuilt: 0,
          mealsCooked: 0,
          raidersDowned: 0,
          alliesRescued: 0,
          patientsTended: 0,
          cropsHarvested: 0,
          tilesMined: 0,
          researchPoints: 0,
          expeditionsReturned: 0,
        };
        stats.researchPoints += 30;
        scholar.lifeStats = stats;
      }
    }

    setLiveEmergentSandboxState(s, emergent);
    recordEmergentThoughtAndChronicle(s, {
      title: res.discoveredByMatriarch ? 'Black Market Deal Exposed!' : 'Black Market Contraband Acquired',
      headline: res.headline,
      newsCategory: 'market',
      plan: `black_market_${res.itemId}`,
      aiCategory: 'economy',
      actorId: 'emergent_black_market',
      actorName: 'Quartermaster',
      situation: `Smuggler lot ${res.itemName} purchased for ${res.silverSpent} Silver (heat now ${res.smugglingHeatAfter}%).`,
      decision: `Acquire ${res.itemName} from ${emergent.blackMarket.coveName}`,
      outcome: res.discoveredByMatriarch
        ? `Discovered by Matriarch spies (${res.matriarchStandingDelta} standing).`
        : 'Contraband smuggled in undetected.',
    });
  }
  return res;
}

/**
 * Paid live action: resolve a returned Exiled Nemesis Rival encounter via
 * `'parley_redemption'`, `'pay_blood_price'`, or `'defy_in_combat'`.
 */
export function resolveLiveNemesisEncounter(
  s: GameState,
  rivalId: string,
  choice: NemesisEncounterAction
): NemesisEncounterResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const emergent = getLiveEmergentSandboxState(s);
  const bagBefore = buildLiveEmergentResourceBag(s);
  const bagWorking: EmergentResourceBag = { ...bagBefore };
  const defenderPower = computeColonyDefenderPower(s);

  const res = resolveNemesisEncounter(emergent, rivalId, choice, day, bagWorking, defenderPower);
  if (res.ok) {
    applyEmergentResourceDeduction(s, bagBefore, bagWorking);
    if (res.matriarchStandingDelta !== 0) {
      applyMatriarchStandingDelta(s, res.matriarchStandingDelta);
    }
    if (res.colonyMoodDelta !== 0) {
      for (const p of getLivingAtCampColonists(s)) {
        p.mood = Math.max(0, Math.min(100, Math.round((p.mood ?? 65) + res.colonyMoodDelta)));
      }
    }
    setLiveEmergentSandboxState(s, emergent);
    recordEmergentThoughtAndChronicle(s, {
      title: 'Exiled Nemesis Encounter Resolved',
      headline: res.headline,
      newsCategory: 'ring',
      plan: `nemesis_${choice}`,
      aiCategory: 'diplomacy',
      actorId: 'emergent_exiled_nemesis',
      actorName: resolveCurrentMayor(s).name ?? 'Colony Council',
      situation: `Resolved returned nemesis '${rivalId}' via ${choice.replace(/_/g, ' ')} (defender power ${defenderPower}).`,
      decision: `Execute ${choice.replace(/_/g, ' ')}`,
      outcome: `Rival status: ${res.newStatus} (${res.silverSpent} Silver spent, Matriarch ${res.matriarchStandingDelta >= 0 ? '+' : ''}${res.matriarchStandingDelta}).`,
    });
  } else if (res.headline) {
    setLiveEmergentSandboxState(s, emergent);
    recordEmergentThoughtAndChronicle(s, {
      title: 'Nemesis Sortie Repelled',
      headline: res.headline,
      newsCategory: 'ring',
      plan: 'nemesis_repelled',
      aiCategory: 'diplomacy',
      actorId: 'emergent_exiled_nemesis',
      actorName: resolveCurrentMayor(s).name ?? 'Defense Corps',
      situation: `Attempted ${choice.replace(/_/g, ' ')} against '${rivalId}' with defender power ${defenderPower}.`,
      decision: `Hold perimeter and regroup`,
      outcome: res.reason ?? res.headline,
    });
  }
  return res;
}

/**
 * Live action: resolve an active AI Schism debate or Civic Proposal into either
 * the Neo-Machine Cooperative Pact or Rogue Machine Schism.
 */
export function resolveLiveAiSchismProposal(
  s: GameState,
  decision: AiSchismDecision
): AiSchismResolutionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const emergent = getLiveEmergentSandboxState(s);
  const telemetry = computeLiveAiSchismTelemetry(s);
  const res = resolveAiSchismProposal(emergent, decision, day, {
    colonyHarmony: telemetry.colonyHarmony,
    regimeLegitimacy: telemetry.regimeLegitimacy,
  });
  if (res.ok) {
    if (res.matriarchStandingDelta !== 0) {
      applyMatriarchStandingDelta(s, res.matriarchStandingDelta);
    }
    setLiveEmergentSandboxState(s, emergent);
    recordEmergentThoughtAndChronicle(s, {
      title:
        res.outcomeStage === 'neo_machine_cooperative_pact'
          ? 'Neo-Machine Cooperative Pact Ratified'
          : 'Rogue Machine Schism Erupted!',
      headline: res.headline,
      newsCategory: 'belief',
      plan: `ai_schism_${res.outcomeStage}`,
      aiCategory: 'faith',
      actorId: 'emergent_ai_schism',
      actorName: resolveCurrentMayor(s).name ?? 'Colony Council',
      situation: `AI Schism proposal resolved with decision '${decision}'.`,
      decision: res.outcomeStage.replace(/_/g, ' '),
      outcome: `Pros: ${res.prosSummary} Cons: ${res.consSummary}`,
    });
  }
  return res;
}

/**
 * Paid live action: pacify an active Rogue Machine Schism using real Steel,
 * Components, and colony defender strength (zero freebies).
 */
export function pacifyLiveRogueMachineSchism(s: GameState): PacifyRogueSchismResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const emergent = getLiveEmergentSandboxState(s);
  const bagBefore = buildLiveEmergentResourceBag(s);
  const bagWorking: EmergentResourceBag = { ...bagBefore };
  const defenderPower = computeColonyDefenderPower(s);

  const res = pacifyRogueMachineSchism(emergent, day, bagWorking, defenderPower);
  if (res.ok) {
    applyEmergentResourceDeduction(s, bagBefore, bagWorking);
    setLiveEmergentSandboxState(s, emergent);
    recordEmergentThoughtAndChronicle(s, {
      title: 'Rogue Machine Schism Pacified',
      headline: res.headline,
      newsCategory: 'ring',
      plan: 'ai_schism_pacified',
      aiCategory: 'defense',
      actorId: 'emergent_ai_schism',
      actorName: 'Defense Corps',
      situation: `Containment purge completed with defender power ${defenderPower}.`,
      decision: 'Purge rogue firmware and stabilize grid',
      outcome: `Spent ${res.steelSpent} Steel and ${res.componentSpent} Components; grid stabilized.`,
    });
  }
  return res;
}

function stepLiveWave33EmergentDaily(s: GameState): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  // Strictly Day 10+ so Days 1-9 and Suites 61/64/66/138/238/263 stay 100% untouched
  if (day < EMERGENT_SANDBOX_START_DAY) {
    return;
  }

  const save = ensureWave33EmergentSave(s);
  if (day <= save.d) {
    return;
  }
  save.d = day;

  const emergent = getLiveEmergentSandboxState(s);

  // Sync any exiled leaders from live Civil War / Regime state into Exiled Nemesis Rivals
  const govState = getLiveGovernmentCivilWarState(s);
  for (const exiled of govState.exiledLeaders ?? []) {
    if (!emergent.nemeses.some((n) => n.id === exiled.pawnId)) {
      registerExiledLeader(emergent, {
        id: exiled.pawnId,
        name: exiled.name,
        formerRole: exiled.factionName || 'Exiled Leader',
        cause: 'civil_war_defeat',
        exileDay: exiled.exiledDay,
      });
    }
  }

  const telemetry = computeLiveAiSchismTelemetry(s);
  const labContext = computeLiveForbiddenLabContext(s);

  const tickRes = stepEmergentSandbox(emergent, {
    day,
    aiSchismTelemetry: telemetry,
    labContext,
    enableBlackMarket: true,
  });

  if (tickRes.matriarchStandingDelta !== 0) {
    applyMatriarchStandingDelta(s, tickRes.matriarchStandingDelta);
  }

  setLiveEmergentSandboxState(s, emergent);

  // Record grounded plain-English Chronicle & AiMindStream entries for emergent transitions
  if (tickRes.aiSchism.changed && tickRes.aiSchism.headline) {
    recordEmergentThoughtAndChronicle(s, {
      title: 'AI Schism & Machine Awakening',
      headline: tickRes.aiSchism.headline,
      newsCategory: 'belief',
      plan: `ai_schism_${tickRes.aiSchism.stage}`,
      aiCategory: 'faith',
      actorId: 'emergent_ai_schism',
      actorName: emergent.aiSchism.proposalSpokesperson,
      situation: `Machine Awakening score ${tickRes.aiSchism.awakeningScore}/${AI_SCHISM_THRESHOLD_SCORE} (${telemetry.singularityFollowers} Singularity followers, ${telemetry.neuralAiChipCount} Neural Chips).`,
      decision: `Advance AI Schism to ${tickRes.aiSchism.stage.replace(/_/g, ' ')}`,
      outcome: `Current AI Schism stage: ${tickRes.aiSchism.stage.replace(/_/g, ' ')}.`,
    });
  }

  if (tickRes.labDiscovery.discovered && tickRes.labDiscovery.headline && tickRes.labDiscovery.inventionId) {
    const def = FORBIDDEN_INVENTION_CATALOG[tickRes.labDiscovery.inventionId];
    recordEmergentThoughtAndChronicle(s, {
      title: `Forbidden Lab Breakthrough: ${def.name}`,
      headline: tickRes.labDiscovery.headline,
      newsCategory: 'house',
      plan: `forbidden_lab_discovery_${tickRes.labDiscovery.inventionId}`,
      aiCategory: 'innovation',
      actorId: 'emergent_forbidden_lab',
      actorName: 'Lead Researcher',
      situation: `Powered research bench accidental breakthrough with ${labContext.activeResearchers} researcher(s).`,
      decision: `Draft prototype blueprint for ${def.name}`,
      outcome: `Blueprint unlocked (${def.cost.steel} Steel, ${def.cost.component} Comp, ${def.cost.researchPoints} Research to build).`,
    });
  }

  for (const evt of tickRes.returnedNemeses) {
    recordEmergentThoughtAndChronicle(s, {
      title: `Exiled Nemesis Returned: ${evt.name}`,
      headline: evt.headline,
      newsCategory: 'ring',
      plan: `nemesis_return_${evt.nemesisId}`,
      aiCategory: 'diplomacy',
      actorId: `nemesis_${evt.nemesisId}`,
      actorName: evt.name,
      situation: `Exiled rival ${evt.name} returned on Day ${evt.returnDay} leading ${evt.rivalryProfile.factionName} (${evt.arcKind}).`,
      decision: evt.arcKind === 'vendetta' ? 'Declare frontier vendetta' : 'Request costly redemption parley',
      outcome: `Rivalry profile active in ${evt.rivalryProfile.homeRegionHint} (threat ${evt.rivalryProfile.threatPower}).`,
    });
  }

  if (tickRes.blackMarket.refreshed && tickRes.blackMarket.headline) {
    recordEmergentThoughtAndChronicle(s, {
      title: `Smugglers at ${tickRes.blackMarket.coveName}`,
      headline: tickRes.blackMarket.headline,
      newsCategory: 'market',
      plan: 'black_market_rotation',
      aiCategory: 'economy',
      actorId: 'emergent_black_market',
      actorName: 'Smuggler Lookout',
      situation: `Underground smugglers rotated ${tickRes.blackMarket.offers.length} contraband lots at ${tickRes.blackMarket.coveName} (heat ${emergent.blackMarket.smugglingHeat}%).`,
      decision: `Log contraband availability at ${tickRes.blackMarket.coveName}`,
      outcome: `${tickRes.blackMarket.offers.length} secret Silver-priced lots available until Day ${day + 4}.`,
    });
  }
}

// ============================================================================
// Wave 35 Track 1 Live Wiring: Multi-Colony Echo Federation (Day 10+)
// Convoys (strict conservation), Council Votes, Coalition Raids & Secession Crises
// ============================================================================

const FEDERATION_START_DAY = 10;

function readLiveHomeStockpile(s: GameState): ColonyStockpile {
  const res = s.resources;
  return createEmptyStockpile({
    wood: Math.max(0, Math.floor(res?.wood ?? 0)),
    stone: Math.max(0, Math.floor(res?.stone ?? 0)),
    steel: Math.max(0, Math.floor(res?.steel ?? 0)),
    raw_food: Math.max(0, Math.floor(res?.raw_food ?? 0)),
    meal: Math.max(0, Math.floor(res?.meal ?? 0)),
    medicine: Math.max(0, Math.floor(res?.medicine ?? 0)),
    component: Math.max(0, Math.floor(res?.component ?? 0)),
    chemfuel: Math.max(0, Math.floor(res?.chemfuel ?? 0)),
    silver: Math.max(0, Math.floor(res?.silver ?? 0)),
  });
}

function applyHomeStockpileDeltaToLiveState(
  s: GameState,
  before: ColonyStockpile,
  after: ColonyStockpile
): void {
  if (!s.resources) return;
  const res = s.resources as Record<string, number | undefined>;
  for (const r of FEDERATION_RESOURCE_IDS) {
    const delta = Math.floor(after[r] ?? 0) - Math.floor(before[r] ?? 0);
    if (delta === 0) continue;
    const current = Number.isFinite(res[r]) ? Number(res[r]) : 0;
    res[r] = Math.max(0, current + delta);
  }
}

function computeReservedHomeFederationPower(fed: FederationState): number {
  let reserved = 0;
  for (const c of fed.convoys) {
    if (c.status === 'in_transit' && c.fromMemberId === 'home') {
      reserved += Math.max(0, Math.floor(c.escortPower));
    }
  }
  for (const rd of fed.raids) {
    if (rd.status === 'marching') {
      for (const ct of rd.contributions) {
        if (ct.memberId === 'home') {
          reserved += Math.max(0, Math.floor(ct.committedPower));
        }
      }
    }
  }
  return reserved;
}

function syncHomeMemberFromLiveState(s: GameState, fed: FederationState): FederationState {
  const homeIdx = fed.members.findIndex((m) => m.kind === 'home_colony' || m.id === 'home');
  if (homeIdx < 0) return fed;

  const livingCount = Math.max(
    1,
    (s.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead).length
  );
  const reservedPower = computeReservedHomeFederationPower(fed);
  const rawPower = Math.max(25, computeColonyDefenderPower(s));
  const availableGarrison = Math.max(0, rawPower - reservedPower);
  const unlockedTechs = Object.keys(s.research?.unlocked ?? {})
    .filter((k) => Boolean((s.research?.unlocked as Record<string, boolean | undefined>)?.[k]))
    .sort();
  const nextTechIds = unlockedTechs.length > 0 ? unlockedTechs : fed.members[homeIdx].techIds;

  const updatedHome = {
    ...fed.members[homeIdx],
    name: s.colonyName?.trim() || fed.members[homeIdx].name,
    population: livingCount,
    garrisonPower: availableGarrison,
    techIds: nextTechIds,
    stockpile: readLiveHomeStockpile(s),
  };

  const nextMembers = fed.members.slice();
  nextMembers[homeIdx] = updatedHome;
  return {
    ...fed,
    members: nextMembers,
  };
}

function encodeCompactFederationForSave(
  state: FederationState,
  aggressivePrune = false
): CompactFederationSave {
  const marchingRaids = state.raids.filter((r) => r.status === 'marching');
  const completedRaids = state.raids
    .filter((r) => r.status !== 'marching')
    .slice(-(aggressivePrune ? 1 : 2));
  const activeCrises = state.crises.filter((c) => c.status === 'active');
  const closedCrises = state.crises
    .filter((c) => c.status !== 'active')
    .slice(-(aggressivePrune ? 1 : 2));

  const pruned: FederationState = {
    ...state,
    convoys: state.convoys.filter((c) => c.status === 'in_transit'),
    receipts: state.receipts.slice(-(aggressivePrune ? 2 : 4)),
    raids: [...completedRaids, ...marchingRaids],
    votes: state.votes.slice(-(aggressivePrune ? 2 : 3)),
    crises: [...closedCrises, ...activeCrises],
    chronicle: state.chronicle.slice(-(aggressivePrune ? 3 : 5)),
  };
  return serializeFederationState(pruned);
}

function buildInitialLiveFederationState(s: GameState): FederationState {
  const seed = deriveWorldSeed(s);
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const livingCount = Math.max(
    1,
    (s.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead).length
  );
  const homePower = Math.max(25, computeColonyDefenderPower(s));
  const unlockedTechs = Object.keys(s.research?.unlocked ?? {})
    .filter((k) => Boolean((s.research?.unlocked as Record<string, boolean | undefined>)?.[k]))
    .sort();

  let fed = createInitialFederationState({
    seed,
    day,
    charterName: 'Echo Frontier Federation',
    homeName: typeof s.colonyName === 'string' && s.colonyName.trim() ? s.colonyName.trim() : 'Hearthhold Prime',
    homeSpecialty: 'trade_hub',
    homePopulation: livingCount,
    homeGarrisonPower: homePower,
    homeTechIds: unlockedTechs.length > 0 ? unlockedTechs : ['machining'],
    homeStockpile: readLiveHomeStockpile(s),
    sharedDefensePact: true,
    mutualTechExchange: true,
    defaultTaxTributeRate: 10,
  });

  // Enroll existing Echo Colonies from GameState if present (up to 3)
  const echoList = (s.echoColonies ?? []).filter((ec) => ec.status !== 'abandoned').slice(0, 3);
  for (let i = 0; i < echoList.length; i += 1) {
    const ec = echoList[i];
    const ecStock: ResourceManifest = {
      wood: Math.max(40, Math.floor(ec.stockpile?.wood ?? 60)),
      stone: Math.max(20, Math.floor(ec.stockpile?.stone ?? 40)),
      steel: Math.max(20, Math.floor(ec.stockpile?.steel ?? 35)),
      meal: Math.max(10, Math.floor(ec.stockpile?.meal ?? 16)),
      medicine: Math.max(4, Math.floor(ec.stockpile?.medicine ?? 6)),
      silver: Math.max(120, Math.floor(ec.stockpile?.silver ?? 160)),
    };
    const res = addFederationMember(fed, {
      id: `echo_${ec.id}`,
      name: ec.name || `Echo Sister ${i + 1}`,
      kind: 'echo_sister_city',
      specialty: i % 2 === 0 ? 'agriculture' : 'foundry',
      population: Math.max(4, Math.floor(ec.population ?? 8)),
      loyalty: Math.max(35, Math.min(92, Math.round(55 + (ec.goodwill ?? 15) * 0.4))),
      garrisonPower: Math.max(30, Math.floor((ec.population ?? 8) * 6)),
      taxTributeRate: 10,
      distanceDays: Math.min(5, 2 + i),
      techIds: i % 2 === 0 ? ['hydroponics'] : ['smithing'],
      stockpile: ecStock,
    });
    if (res.ok) fed = res.state;
  }

  // Ensure at least 2 deterministic sister/daughter colonies exist so Federation is immediately playable
  const defaultSisters: Array<{
    id: string;
    name: string;
    kind: 'daughter_colony' | 'echo_sister_city';
    specialty: 'agriculture' | 'mining';
    population: number;
    loyalty: number;
    garrisonPower: number;
    distanceDays: number;
    techIds: string[];
    stockpile: ResourceManifest;
  }> = [
    {
      id: 'sister_valehaven',
      name: 'Valehaven Echo',
      kind: 'echo_sister_city',
      specialty: 'agriculture',
      population: 9,
      loyalty: 74,
      garrisonPower: 48,
      distanceDays: 2,
      techIds: ['hydroponics', 'brewing'],
      stockpile: {
        wood: 90,
        stone: 40,
        steel: 35,
        raw_food: 80,
        meal: 36,
        medicine: 10,
        silver: 180,
      },
    },
    {
      id: 'daughter_ironspire',
      name: 'Ironspire Outpost',
      kind: 'daughter_colony',
      specialty: 'mining',
      population: 7,
      loyalty: 68,
      garrisonPower: 52,
      distanceDays: 3,
      techIds: ['deep_drilling', 'smithing'],
      stockpile: {
        wood: 45,
        stone: 120,
        steel: 95,
        meal: 18,
        medicine: 6,
        component: 8,
        silver: 210,
      },
    },
  ];

  for (const sister of defaultSisters) {
    if (fed.members.length >= 3) break;
    if (fed.members.some((m) => m.id === sister.id)) continue;
    const res = addFederationMember(fed, sister);
    if (res.ok) fed = res.state;
  }

  return fed;
}

function recordFederationThoughtAndChronicle(
  s: GameState,
  opts: {
    title: string;
    headline: string;
    newsCategory: NewsCategory;
    plan: string;
    aiCategory: AiThoughtCategory;
    actorId: string;
    actorName: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Number.isFinite(s.hour) ? Math.floor(s.hour) : 12;
  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: opts.actorId,
    actorName: opts.actorName,
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: opts.situation,
    optionsConsidered: [
      { label: opts.decision, score: 89, chosen: true },
      { label: 'Defer Federation dispatch', score: 42, rejectedReason: 'Inter-colony charter coordination yields higher unity' },
    ],
    decision: opts.decision,
    actionTaken: opts.headline,
    outcome: opts.outcome,
  });
  setLiveAiMindStream(s, stream);
  announceWave32Chronicle(s, opts.title, opts.headline, opts.newsCategory, opts.plan);
}

/**
 * Pure read-only accessor for Wave 35 Live Multi-Colony Echo Federation state.
 * Lazy-hydrates from compact `livingExpansion.federation` (or `wave35Federation` save mirror)
 * or synthesizes a deterministic initial charter without mutating `s`.
 */
export function getLiveFederationState(s: GameState): FederationState {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.livingExpansion?.federation ?? aug.wave35Federation;

  if (cache.federation && cache.federationSourceRef === persisted) {
    return cache.federation;
  }

  const hydrated =
    persisted && typeof persisted === 'object' && persisted.v === FEDERATION_SAVE_VERSION
      ? deserializeFederationState(persisted)
      : buildInitialLiveFederationState(s);

  cache.federation = hydrated;
  cache.federationSourceRef = persisted;
  return hydrated;
}

/**
 * Persists a `FederationState` compactly into `livingExpansion.federation` (and the
 * `wave35Federation` mirror so `storage.ts` save/load preserves it cleanly with zero duplication
 * in saved JSON).
 */
export function setLiveFederationState(
  s: GameState,
  next: FederationState
): FederationState {
  const aug = s as BridgeAugmentedState;
  const exp = ensureLivingExpansionStorage(s);
  const cache = getExpansionCache(s);
  const compact = encodeCompactFederationForSave(next, false);
  exp.federation = compact;
  aug.wave35Federation = compact;
  cache.federation = next;
  cache.federationSourceRef = compact;
  return next;
}

/**
 * Pure read-only plain-English Federation AI Mind & Chronicle digest helper.
 */
export function getLiveFederationAiMindDigest(s: GameState): FederationAiMindDigest {
  return buildFederationAiMindDigest(getLiveFederationState(s));
}

/**
 * Live action: dispatch an Inter-Colony Trade Convoy with strict 1:1 resource conservation
 * (deducts real `s.resources` when departing from Home Colony; zero duplication or arbitrage).
 */
export function dispatchLiveFederationConvoy(
  s: GameState,
  input: DispatchTradeConvoyInput
): ActionResult<TradeConvoy> {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let fed = syncHomeMemberFromLiveState(s, getLiveFederationState(s));
  if (day > fed.day) {
    fed = { ...fed, day };
  }
  const homeBefore = { ...(getMemberById(fed, 'home')?.stockpile ?? readLiveHomeStockpile(s)) };

  const res = dispatchTradeConvoy(fed, input);
  if (res.ok && res.data) {
    if (hasPoweredGravOrPhaseLogistics(s) && res.data.transitDays > 1) {
      res.data.arrivalDay = Math.max(
        res.data.dispatchedDay + 1,
        res.data.dispatchedDay + res.data.transitDays - 1
      );
    }
    const homeAfter = getMemberById(res.state, 'home')?.stockpile;
    if (homeAfter) {
      applyHomeStockpileDeltaToLiveState(s, homeBefore, homeAfter);
    }
    setLiveFederationState(s, res.state);

    const fromName = getMemberById(res.state, res.data.fromMemberId)?.name ?? res.data.fromMemberId;
    const toName = getMemberById(res.state, res.data.toMemberId)?.name ?? res.data.toMemberId;
    const cargoText = formatManifestPlainEnglish(res.data.cargo);
    recordFederationThoughtAndChronicle(s, {
      title: 'Federation Trade Convoy Dispatched',
      headline: `Convoy departed ${fromName} for ${toName} carrying ${cargoText} (arrives Day ${res.data.arrivalDay}).`,
      newsCategory: 'market',
      plan: `federation_convoy_${res.data.id}`,
      aiCategory: 'economy',
      actorId: 'federation_logistics',
      actorName: resolveCurrentMayor(s).name ?? 'Federation Quartermaster',
      situation: `Inter-colony supply route opened from ${fromName} to ${toName} (${res.data.transitDays}d transit).`,
      decision: `Dispatch convoy with ${cargoText}`,
      outcome: `Cargo locked in transit (${res.data.cargoSilverValue} Silver value, strictly conserved).`,
    });
  }
  return res;
}

/**
 * Live action: propose and hold a Federation Council Vote (tax reform, shared defense pact,
 * mutual tech exchange, coalition war authorization, or member relief grant).
 */
export function proposeLiveFederationVote(
  s: GameState,
  input: CouncilProposalInput
): ActionResult<CouncilVoteRecord> {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let fed = syncHomeMemberFromLiveState(s, getLiveFederationState(s));
  if (day > fed.day) {
    fed = { ...fed, day };
  }
  const homeBefore = { ...(getMemberById(fed, 'home')?.stockpile ?? readLiveHomeStockpile(s)) };

  const res = holdFederationCouncilVote(fed, input);
  if (res.ok && res.data) {
    const homeAfter = getMemberById(res.state, 'home')?.stockpile;
    if (homeAfter) {
      applyHomeStockpileDeltaToLiveState(s, homeBefore, homeAfter);
    }
    setLiveFederationState(s, res.state);

    const vote = res.data;
    recordFederationThoughtAndChronicle(s, {
      title: `Federation Council: ${vote.passed ? 'Motion Passed' : 'Motion Rejected'}`,
      headline: `Council ${vote.passed ? 'passed' : 'rejected'} "${vote.title}" (${vote.yeaWeight} yea to ${vote.nayWeight} nay; Unity ${res.state.charter.unityIndex}/100).`,
      newsCategory: 'house',
      plan: `federation_vote_${vote.id}`,
      aiCategory: 'diplomacy',
      actorId: 'federation_council',
      actorName: resolveCurrentMayor(s).name ?? 'Federation Speaker',
      situation: `Federation Council convened on "${vote.title}" with ${vote.ballots.length} voting colonies.`,
      decision: `Record ${input.homeVote} ballot on ${vote.kind.replace(/_/g, ' ')}`,
      outcome: vote.passed
        ? `Motion enacted (${vote.yeaWeight}-${vote.nayWeight}); Unity ${res.state.charter.unityIndex}/100.`
        : `Motion defeated (${vote.yeaWeight}-${vote.nayWeight}); charter unchanged.`,
    });
  }
  return res;
}

/**
 * Live action: launch a Joint Coalition Offensive Raid against a Rival Kingdom using real
 * committed garrison power from participating Federation colonies.
 */
export function launchLiveCoalitionRaid(
  s: GameState,
  input: LaunchCoalitionRaidInput
): ActionResult<CoalitionRaid> {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let fed = syncHomeMemberFromLiveState(s, getLiveFederationState(s));
  if (day > fed.day) {
    fed = { ...fed, day };
  }

  const res = launchCoalitionRaid(fed, input);
  if (res.ok && res.data) {
    if (hasPoweredGravOrPhaseLogistics(s) && res.data.returnDay > res.data.launchedDay + 1) {
      res.data.returnDay = Math.max(res.data.launchedDay + 1, res.data.returnDay - 1);
    }
    setLiveFederationState(s, res.state);
    const raid = res.data;
    recordFederationThoughtAndChronicle(s, {
      title: `Coalition Raid Launched: ${raid.targetName}`,
      headline: `Joint coalition force (${raid.totalPower} power from ${raid.contributions.length} colonies) marched on ${raid.targetName}, returning Day ${raid.returnDay}.`,
      newsCategory: 'ring',
      plan: `federation_raid_${raid.id}`,
      aiCategory: 'defense',
      actorId: 'federation_coalition',
      actorName: resolveCurrentMayor(s).name ?? 'Coalition Marshal',
      situation: `Rival stronghold ${raid.targetName} (${raid.targetDefensePower} defense) targeted by ${raid.contributions.length} allied colonies.`,
      decision: `Commit ${raid.totalPower} joint garrison power`,
      outcome: `Campaign underway; surviving forces and proportional spoils return Day ${raid.returnDay}.`,
    });
  }
  return res;
}

/**
 * Live action: resolve an active Secession Crisis (`loyalty < 25`) via `'tax_relief'`,
 * `'diplomatic_envoy'`, or `'garrison_intervention'` using strictly conserved colony resources
 * or real garrison strength.
 */
export function resolveLiveSecessionCrisis(
  s: GameState,
  input: ResolveSecessionInput
): ActionResult<SecessionCrisis> {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let fed = syncHomeMemberFromLiveState(s, getLiveFederationState(s));
  if (day > fed.day) {
    fed = { ...fed, day };
  }
  const homeBefore = { ...(getMemberById(fed, 'home')?.stockpile ?? readLiveHomeStockpile(s)) };

  const res = resolveSecessionCrisis(fed, input);
  if (res.ok && res.data) {
    const homeAfter = getMemberById(res.state, 'home')?.stockpile;
    if (homeAfter) {
      applyHomeStockpileDeltaToLiveState(s, homeBefore, homeAfter);
    }
    setLiveFederationState(s, res.state);

    const member = getMemberById(res.state, input.memberId);
    const memberName = member?.name ?? input.memberId;
    const methodLabel = input.method.replace(/_/g, ' ');
    const resolved = res.data.status === 'resolved';
    recordFederationThoughtAndChronicle(s, {
      title: resolved ? `Secession Averted: ${memberName}` : `Secession Talks Ongoing: ${memberName}`,
      headline: resolved
        ? `Secession Crisis in ${memberName} resolved via ${methodLabel} (loyalty ${member?.loyalty ?? 0}/100, Unity ${res.state.charter.unityIndex}/100).`
        : `Diplomatic action (${methodLabel}) eased tensions in ${memberName} (loyalty ${member?.loyalty ?? 0}/100), but crisis remains active.`,
      newsCategory: 'ring',
      plan: `federation_secession_${res.data.id}`,
      aiCategory: 'diplomacy',
      actorId: 'federation_diplomacy',
      actorName: resolveCurrentMayor(s).name ?? 'Federation Envoy',
      situation: `Member colony ${memberName} faced secession deadline Day ${res.data.deadlineDay}.`,
      decision: `Execute ${methodLabel}`,
      outcome: resolved
        ? `${memberName} reconciled into ${res.state.charter.name}.`
        : `${memberName} requires further relief before Day ${res.data.deadlineDay}.`,
    });
  }
  return res;
}

function stepLiveWave35FederationDaily(s: GameState): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const isPersisted = Boolean(aug.livingExpansion?.federation || aug.wave35Federation);

  // Strictly lazy-init on Day 10+ (or when explicitly activated earlier via exported helpers),
  // leaving Day 1-9 saves & tests 100% untouched.
  if (day < FEDERATION_START_DAY && !isPersisted) {
    return;
  }

  let fed = getLiveFederationState(s);

  // First-time lazy initialization on Day 10+
  if (!isPersisted) {
    fed = syncHomeMemberFromLiveState(s, { ...fed, day });
    setLiveFederationState(s, fed);
    const digest = buildFederationAiMindDigest(fed);
    recordFederationThoughtAndChronicle(s, {
      title: `${fed.charter.name} Convened`,
      headline: digest.headline,
      newsCategory: 'house',
      plan: 'federation_charter_init',
      aiCategory: 'diplomacy',
      actorId: 'federation_council',
      actorName: resolveCurrentMayor(s).name ?? 'Federation Speaker',
      situation: digest.unitySummary,
      decision: 'Ratify Echo Frontier Federation charter with sister colonies',
      outcome: digest.diplomaticRecommendation,
    });
    return;
  }

  if (day <= fed.day) {
    return;
  }

  const daysToAdvance = Math.min(30, day - fed.day);
  const deliveredReceipts: Array<{ from: string; to: string; cargo: ResourceManifest; id: string }> = [];
  const resolvedRaids: CoalitionRaid[] = [];
  let totalTributeSilver = 0;
  const triggeredCrisisIds: string[] = [];
  const secededMemberIds: string[] = [];
  const fastLogistics = hasPoweredGravOrPhaseLogistics(s);

  for (let i = 0; i < daysToAdvance; i += 1) {
    fed = syncHomeMemberFromLiveState(s, fed);
    if (fastLogistics) {
      for (const convoy of fed.convoys) {
        if (
          convoy.status === 'in_transit' &&
          convoy.transitDays > 1 &&
          convoy.arrivalDay >= convoy.dispatchedDay + convoy.transitDays
        ) {
          convoy.arrivalDay = Math.max(fed.day + 1, convoy.arrivalDay - 1);
        }
      }
      for (const raid of fed.raids) {
        const span = raid.returnDay - raid.launchedDay;
        if (raid.status === 'marching' && span >= 2 && span % 2 === 0) {
          raid.returnDay = Math.max(fed.day + 1, raid.returnDay - 1);
        }
      }
    }
    const homeBefore = { ...(getMemberById(fed, 'home')?.stockpile ?? readLiveHomeStockpile(s)) };
    const stepRes = advanceFederationDay(fed);
    const homeAfter = getMemberById(stepRes.state, 'home')?.stockpile;
    if (homeAfter) {
      applyHomeStockpileDeltaToLiveState(s, homeBefore, homeAfter);
    }
    fed = stepRes.state;

    for (const rc of stepRes.deliveredReceipts) {
      deliveredReceipts.push({
        id: rc.receiptId,
        from: getMemberById(fed, rc.fromMemberId)?.name ?? rc.fromMemberId,
        to: getMemberById(fed, rc.toMemberId)?.name ?? rc.toMemberId,
        cargo: rc.cargo,
      });
    }
    resolvedRaids.push(...stepRes.resolvedRaids);
    totalTributeSilver += stepRes.tributeCollectedSilver;
    triggeredCrisisIds.push(...stepRes.triggeredCrisisIds);
    secededMemberIds.push(...stepRes.secededMemberIds);
  }

  setLiveFederationState(s, fed);

  const digest = buildFederationAiMindDigest(fed);
  const latestChronicle = formatFederationChronicleDigest(fed, 1)[0] ?? digest.headline;

  if (deliveredReceipts.length > 0) {
    const first = deliveredReceipts[0];
    recordFederationThoughtAndChronicle(s, {
      title: 'Federation Convoy Delivered',
      headline:
        deliveredReceipts.length === 1
          ? `Convoy from ${first.from} delivered ${formatManifestPlainEnglish(first.cargo)} to ${first.to}.`
          : `${deliveredReceipts.length} Federation convoys completed delivery (latest: ${formatManifestPlainEnglish(first.cargo)} to ${first.to}).`,
      newsCategory: 'market',
      plan: `federation_delivery_${first.id}`,
      aiCategory: 'economy',
      actorId: 'federation_logistics',
      actorName: 'Federation Quartermaster',
      situation: digest.unitySummary,
      decision: 'Confirm conserved cargo receipt in Federation ledger',
      outcome: latestChronicle,
    });
  }

  for (const raid of resolvedRaids) {
    const won = raid.status === 'completed_victory';
    recordFederationThoughtAndChronicle(s, {
      title: won ? `Coalition Victory: ${raid.targetName}` : `Coalition Repulsed: ${raid.targetName}`,
      headline: won
        ? `Coalition assault on ${raid.targetName} triumphed, securing ${formatManifestPlainEnglish(raid.capturedLoot)} split proportionally.`
        : `Coalition assault on ${raid.targetName} was repulsed; surviving garrisons returned home.`,
      newsCategory: 'ring',
      plan: `federation_raid_res_${raid.id}`,
      aiCategory: 'defense',
      actorId: 'federation_coalition',
      actorName: 'Coalition Marshal',
      situation: `Coalition strike (${raid.totalPower} power vs ${raid.targetDefensePower} defense) concluded on Day ${day}.`,
      decision: won ? 'Distribute proportional spoils to participating colonies' : 'Recall and rebuild surviving garrisons',
      outcome: digest.headline,
    });
  }

  for (const crisisId of triggeredCrisisIds) {
    const sc = fed.crises.find((c) => c.id === crisisId);
    const member = sc ? getMemberById(fed, sc.memberId) : undefined;
    recordFederationThoughtAndChronicle(s, {
      title: `Secession Crisis: ${member?.name ?? sc?.memberId ?? 'Member Colony'}`,
      headline: `${member?.name ?? 'Member Colony'} fell below ${SECESSION_LOYALTY_THRESHOLD} loyalty (${member?.loyalty ?? 0}/100) and entered a Secession Crisis; deadline Day ${sc?.deadlineDay ?? day + 6}.`,
      newsCategory: 'ring',
      plan: `federation_crisis_${crisisId}`,
      aiCategory: 'diplomacy',
      actorId: 'federation_diplomacy',
      actorName: 'Federation Envoy',
      situation: digest.urgentAlerts[0] ?? digest.unitySummary,
      decision: 'Issue emergency Secession Crisis alert to colony leadership',
      outcome: digest.diplomaticRecommendation,
    });
  }

  for (const memberId of secededMemberIds) {
    const member = getMemberById(fed, memberId);
    recordFederationThoughtAndChronicle(s, {
      title: `Colony Seceded: ${member?.name ?? memberId}`,
      headline: `${member?.name ?? memberId} formally seceded from ${fed.charter.name} after an unresolved Secession Crisis.`,
      newsCategory: 'ring',
      plan: `federation_seceded_${memberId}`,
      aiCategory: 'diplomacy',
      actorId: 'federation_council',
      actorName: 'Federation Speaker',
      situation: `Unresolved crisis reached deadline on Day ${day}.`,
      decision: 'Record formal secession and recalculate Federation unity',
      outcome: digest.headline,
    });
  }

  if (
    totalTributeSilver > 0 &&
    deliveredReceipts.length === 0 &&
    resolvedRaids.length === 0 &&
    triggeredCrisisIds.length === 0 &&
    secededMemberIds.length === 0
  ) {
    recordFederationThoughtAndChronicle(s, {
      title: 'Federation Tribute Collected',
      headline: `${fed.charter.name} collected ${totalTributeSilver} Silver in periodic member tribute (Unity ${fed.charter.unityIndex}/100).`,
      newsCategory: 'market',
      plan: `federation_tribute_d${day}`,
      aiCategory: 'economy',
      actorId: 'federation_treasury',
      actorName: 'Federation Treasurer',
      situation: digest.unitySummary,
      decision: 'Credit conserved Silver tribute to Home Colony treasury',
      outcome: digest.diplomaticRecommendation,
    });
  }
}

// ============================================================================
// Wave 36 Track 1 Live Wiring: RimWorld Structures, Furniture, Temperature &
// Recreation Depth (Day 8+ Lazy-Init, Zero Freebies, Compact Save Mirror)
// ============================================================================

const STRUCTURES_TEMP_START_DAY = 8;

const STRUCTURES_BUILD_MATERIAL_KEYS: readonly BuildMaterialType[] = [
  'wood',
  'stone',
  'steel',
  'cloth',
  'gold',
  'component',
] as const;

export interface BuildLiveStructureTempOptions {
  roomId?: string | null;
  linkedRoomId?: string | null;
  quality?: QualityTier;
  isOpen?: boolean;
  unlockedTechs?: UnlockedTechInput;
  terrain?: TerrainKind;
  blockedTiles?: readonly TileCoord[];
}

export interface BuildLiveStructureTempResult {
  ok: boolean;
  reason: string | null;
  state: StructuresTempState;
  placed: PlacedStructure | null;
  costDebited: BuildCost;
}

export interface RefuelLivePassiveCoolerResult {
  ok: boolean;
  woodUsed: number;
  state: StructuresTempState;
  cooler: PlacedStructure | null;
}

export interface ToggleLiveVentResult {
  ok: boolean;
  reason: string | null;
  isOpen: boolean;
  state: StructuresTempState;
  vent: PlacedStructure | null;
}

export interface LiveColdChainFoodFactor {
  status: ColdChainStatus;
  spoilageMultiplier: number;
  spoilageReductionPct: number;
  stopsSpoilageCompletely: boolean;
  bestRoomId: string | null;
  bestRoomName: string;
  tempC: number;
  frozenRoomCount: number;
  refrigeratedRoomCount: number;
  activePassiveCoolerCount: number;
  dryPassiveCoolerCount: number;
  openVentCount: number;
  label: string;
}

export interface LiveRoomComfortSummary {
  day: number;
  gridPowered: boolean;
  totalStructures: number;
  totalPowerDrawW: number;
  totalBeds: number;
  averageComfort: number;
  maxComfort: number;
  totalPrestige: number;
  totalBeauty: number;
  chessTableCount: number;
  billiardsTableCount: number;
  recreationTypes: RecreationKind[];
  autodoorCount: number;
  autodoorSpeedMultiplier: number;
  rooms: RoomComfortReport[];
  digest: StructuresTempDigest;
  headline: string;
}

function getDeterministicAmbientTempC(s: GameState): number {
  const hourInt = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 8)));
  const raw = getAmbientTemperature({
    biome: s.biome,
    season: s.season,
    hour: hourInt,
    weather: s.weather,
  });
  return Math.round(raw * 100) / 100;
}

function readLiveStructuresStockpile(s: GameState): ResourceStockpile {
  const ext = s.resources as unknown as Record<string, number | undefined>;
  return {
    wood: Math.max(0, Math.floor(s.resources?.wood ?? 0)),
    stone: Math.max(0, Math.floor(s.resources?.stone ?? 0)),
    steel: Math.max(0, Math.floor(s.resources?.steel ?? 0)),
    component: Math.max(0, Math.floor(s.resources?.component ?? 0)),
    cloth: Math.max(0, Math.floor(ext.cloth ?? 0)),
    gold: Math.max(0, Math.floor(ext.gold ?? 0)),
  };
}

function applyStructuresStockpileDeltaToLiveState(
  s: GameState,
  before: ResourceStockpile,
  after: ResourceStockpile
): BuildCost {
  const ext = s.resources as unknown as Record<string, number | undefined>;
  const debited: BuildCost = {};
  for (const key of STRUCTURES_BUILD_MATERIAL_KEYS) {
    const bVal = before[key] ?? 0;
    const aVal = after[key] ?? 0;
    const delta = aVal - bVal;
    if (delta === 0) continue;
    const current = ext[key] ?? 0;
    ext[key] = Math.max(0, current + delta);
    if (delta < 0) {
      debited[key] = -delta;
    }
  }
  return debited;
}

function collectLiveUnlockedTechs(
  s: GameState,
  extra?: UnlockedTechInput
): Set<string> {
  const set = new Set<string>();
  const unlocked = s.research?.unlocked as Record<string, boolean | undefined> | undefined;
  if (unlocked && typeof unlocked === 'object') {
    for (const key of Object.keys(unlocked)) {
      if (unlocked[key] === true) {
        set.add(key);
      }
    }
  }
  if (extra) {
    if (typeof (extra as Iterable<string>)[Symbol.iterator] === 'function') {
      for (const raw of extra as Iterable<string>) {
        if (typeof raw === 'string') set.add(raw);
      }
    } else if (typeof extra === 'object') {
      const rec = extra as Record<string, boolean | undefined>;
      for (const key of Object.keys(rec)) {
        if (rec[key] === true) set.add(key);
      }
    }
  }
  return set;
}

function encodeCompactStructuresTempForSave(
  state: StructuresTempState,
  aggressivePrune = false
): CompactStructuresTempSave {
  const pruned: StructuresTempState = {
    ...state,
    chronicle: state.chronicle.slice(-(aggressivePrune ? 3 : 6)),
  };
  return serializeStructuresTempState(pruned);
}

function buildInitialLiveStructuresTempState(s: GameState): StructuresTempState {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 8)));
  const ambientTempC = getDeterministicAmbientTempC(s);
  const idx = getColonyIndex(s);
  const hasCooler = (idx.structureCounts.cooler ?? 0) > 0;
  const hasHeater = (idx.structureCounts.heater ?? 0) > 0;
  const gridPowered = getColonyPower(s).powered;

  let st = createInitialStructuresTempState(day, hour);
  st = registerRoom(st, {
    id: 'freezer',
    name: 'Freezer Pantry',
    areaTiles: 16,
    currentTempC: hasCooler && gridPowered ? -6 : ambientTempC,
    ambientTempC,
    electricTargetTempC: hasCooler ? -6 : null,
    electricCapacityC: hasCooler ? 6 : 0,
    isRoofed: true,
    insulation: 0.9,
  });
  st = registerRoom(st, {
    id: 'barracks',
    name: 'Colony Quarters',
    areaTiles: 24,
    currentTempC: hasHeater && gridPowered ? 20 : ambientTempC,
    ambientTempC,
    electricTargetTempC: hasHeater ? 20 : null,
    electricCapacityC: hasHeater ? 4 : 0,
    isRoofed: true,
    insulation: 0.75,
  });
  st = registerRoom(st, {
    id: 'rec_hall',
    name: 'Recreation Hall',
    areaTiles: 30,
    currentTempC: ambientTempC,
    ambientTempC,
    electricTargetTempC: null,
    electricCapacityC: 0,
    isRoofed: true,
    insulation: 0.7,
  });
  return st;
}

function syncRoomHvacFromColonyMap(s: GameState, state: StructuresTempState): StructuresTempState {
  const idx = getColonyIndex(s);
  const hasCooler = (idx.structureCounts.cooler ?? 0) > 0;
  const hasHeater = (idx.structureCounts.heater ?? 0) > 0;
  let changed = false;
  const nextRooms = state.rooms.map((r) => {
    if (r.id === 'freezer' && hasCooler && r.electricTargetTempC === null) {
      changed = true;
      return { ...r, electricTargetTempC: -6, electricCapacityC: 6 };
    }
    if (r.id === 'barracks' && hasHeater && r.electricTargetTempC === null) {
      changed = true;
      return { ...r, electricTargetTempC: 20, electricCapacityC: 4 };
    }
    return r;
  });
  return changed ? { ...state, rooms: nextRooms } : state;
}

function recordStructuresTempThoughtAndChronicle(
  s: GameState,
  opts: {
    title: string;
    headline: string;
    newsCategory: NewsCategory;
    plan: string;
    aiCategory: AiThoughtCategory;
    actorId: string;
    actorName: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Number.isFinite(s.hour) ? Math.floor(s.hour) : 12;
  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: opts.actorId,
    actorName: opts.actorName,
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: opts.situation,
    optionsConsidered: [
      { label: opts.decision, score: 87, chosen: true },
      {
        label: 'Defer infrastructure update',
        score: 41,
        rejectedReason: 'Maintaining climate, cold-chain, and room comfort protects colony morale',
      },
    ],
    decision: opts.decision,
    actionTaken: opts.headline,
    outcome: opts.outcome,
  });
  setLiveAiMindStream(s, stream);
  announceWave32Chronicle(s, opts.title, opts.headline, opts.newsCategory, opts.plan);
}

/**
 * Pure read-only accessor for Wave 36 Live Structures, Furniture, Temperature & Recreation state.
 * Lazy-hydrates from compact `livingExpansion.structuresTemp` (or `wave36StructuresTemp` mirror)
 * or synthesizes a deterministic initial layout without mutating `s`.
 */
export function getLiveStructuresTempState(s: GameState): StructuresTempState {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.livingExpansion?.structuresTemp ?? aug.wave36StructuresTemp;

  if (cache.structuresTemp && cache.structuresTempSourceRef === persisted) {
    return cache.structuresTemp;
  }

  const hydrated =
    persisted && typeof persisted === 'object' && persisted.v === STRUCTURES_TEMP_SAVE_VERSION
      ? deserializeStructuresTempState(persisted)
      : buildInitialLiveStructuresTempState(s);

  cache.structuresTemp = hydrated;
  cache.structuresTempSourceRef = persisted;
  return hydrated;
}

/**
 * Persists a `StructuresTempState` compactly into `livingExpansion.structuresTemp` (and the
 * `wave36StructuresTemp` mirror for lossless `storage.ts` save/load round-trips).
 */
export function setLiveStructuresTempState(
  s: GameState,
  next: StructuresTempState
): StructuresTempState {
  const aug = s as BridgeAugmentedState;
  const exp = ensureLivingExpansionStorage(s);
  const cache = getExpansionCache(s);
  const compact = encodeCompactStructuresTempForSave(next, false);
  exp.structuresTemp = compact;
  aug.wave36StructuresTemp = compact;
  cache.structuresTemp = next;
  cache.structuresTempSourceRef = compact;
  return next;
}

function resolveDefaultRoomForItem(
  state: StructuresTempState,
  itemId: StructureId,
  opts?: BuildLiveStructureTempOptions
): { roomId: string | null; linkedRoomId: string | null } {
  const hasRoom = (id: string) => state.rooms.some((r) => r.id === id);
  const roomId =
    opts && 'roomId' in opts
      ? opts.roomId ?? null
      : itemId === 'vent'
        ? hasRoom('freezer')
          ? 'freezer'
          : state.rooms[0]?.id ?? null
        : itemId === 'passive_cooler'
          ? hasRoom('barracks')
            ? 'barracks'
            : state.rooms[0]?.id ?? null
          : itemId === 'chess_table' || itemId === 'billiards_table'
            ? hasRoom('rec_hall')
              ? 'rec_hall'
              : state.rooms[0]?.id ?? null
            : itemId === 'double_bed' ||
                itemId === 'royal_bed' ||
                itemId === 'hospital_bed' ||
                itemId === 'vitals_monitor' ||
                itemId === 'dresser' ||
                itemId === 'end_table'
              ? hasRoom('barracks')
                ? 'barracks'
                : state.rooms[0]?.id ?? null
              : null;

  const linkedRoomId =
    opts && 'linkedRoomId' in opts
      ? opts.linkedRoomId ?? null
      : itemId === 'vent' && roomId === 'freezer' && hasRoom('barracks')
        ? 'barracks'
        : null;

  return { roomId, linkedRoomId };
}

/**
 * Live action: construct a Wave 35/36 structure, furniture, temperature, or recreation item
 * with strict real resource debits from `s.resources` (zero freebies, zero arbitrage).
 */
export function buildLiveStructureTempItem(
  s: GameState,
  itemId: StructureId,
  x: number,
  y: number,
  opts?: BuildLiveStructureTempOptions
): BuildLiveStructureTempResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 8)));
  let st = getLiveStructuresTempState(s);
  if (day > st.day) {
    st = { ...st, day, hour };
  }

  const stockpileBefore = readLiveStructuresStockpile(s);
  const { roomId, linkedRoomId } = resolveDefaultRoomForItem(st, itemId, opts);
  const unlockedTechs = collectLiveUnlockedTechs(s, opts?.unlockedTechs);
  const mapBounds =
    s.width > 0 && s.height > 0 ? { width: s.width, height: s.height } : undefined;

  const res = buildStructure(st, stockpileBefore, {
    id: itemId,
    x,
    y,
    roomId,
    linkedRoomId,
    quality: opts?.quality,
    isOpen: opts?.isOpen,
    unlockedTechs,
    mapBounds,
    blockedTiles: opts?.blockedTiles,
    terrain: opts?.terrain,
  });

  if (!res.ok || !res.placed) {
    return {
      ok: false,
      reason: res.reason,
      state: st,
      placed: null,
      costDebited: {},
    };
  }

  const costDebited = applyStructuresStockpileDeltaToLiveState(s, stockpileBefore, res.resources);
  setLiveStructuresTempState(s, res.state);

  const spec = STRUCTURE_CATALOG[itemId];
  const roomName = res.placed.roomId
    ? res.state.rooms.find((r) => r.id === res.placed!.roomId)?.name ?? res.placed.roomId
    : `(${res.placed.x},${res.placed.y})`;
  recordStructuresTempThoughtAndChronicle(s, {
    title: `Constructed ${spec.name}`,
    headline: `Built ${spec.name} (${res.placed.uid}) in ${roomName} using colony stockpile materials.`,
    newsCategory: 'house',
    plan: `struct_build_${res.placed.uid}`,
    aiCategory: 'building',
    actorId: 'structures_temp_steward',
    actorName: resolveCurrentMayor(s).name ?? 'Colony Quartermaster',
    situation: `Colony expanded ${spec.category} infrastructure in ${roomName}.`,
    decision: `Construct ${spec.name} at (${res.placed.x},${res.placed.y})`,
    outcome: `${spec.name} operational (${res.state.placements.length} total tracked structures).`,
  });

  return {
    ok: true,
    reason: null,
    state: res.state,
    placed: res.placed,
    costDebited,
  };
}

/**
 * Live action: refuel an existing Passive Cooler from real colony `s.resources.wood`.
 */
export function refuelLivePassiveCooler(
  s: GameState,
  instanceId: string
): RefuelLivePassiveCoolerResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveStructuresTempState(s);
  if (day > st.day) {
    st = { ...st, day };
  }
  const stockpileBefore = readLiveStructuresStockpile(s);
  const res = refuelPassiveCooler(st, instanceId, stockpileBefore);
  if (!res.ok || res.woodUsed <= 0) {
    return {
      ok: false,
      woodUsed: 0,
      state: st,
      cooler: st.placements.find((p) => p.uid === instanceId) ?? null,
    };
  }

  applyStructuresStockpileDeltaToLiveState(s, stockpileBefore, res.resources);
  setLiveStructuresTempState(s, res.state);
  const cooler = res.state.placements.find((p) => p.uid === instanceId) ?? null;

  recordStructuresTempThoughtAndChronicle(s, {
    title: 'Passive Cooler Refueled',
    headline: `Refueled Passive Cooler (${instanceId}) with ${res.woodUsed} wood (${cooler?.fuelWood ?? 0} wood remaining).`,
    newsCategory: 'house',
    plan: `struct_refuel_${instanceId}_d${day}`,
    aiCategory: 'economy',
    actorId: 'structures_temp_steward',
    actorName: resolveCurrentMayor(s).name ?? 'Colony Quartermaster',
    situation: `Evaporative Passive Cooler ${instanceId} needed wood fuel replenishment.`,
    decision: `Spend ${res.woodUsed} wood to refuel ${instanceId}`,
    outcome: `Passive Cooler restored to ${cooler?.fuelWood ?? 0} wood fuel.`,
  });

  return {
    ok: true,
    woodUsed: res.woodUsed,
    state: res.state,
    cooler,
  };
}

/**
 * Live action: toggle (or explicitly set) an intact Thermal Vent's open/closed louver state.
 */
export function toggleLiveVent(
  s: GameState,
  instanceId: string,
  isOpen?: boolean
): ToggleLiveVentResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveStructuresTempState(s);
  if (day > st.day) {
    st = { ...st, day };
  }
  const target = st.placements.find((p) => p.uid === instanceId && p.id === 'vent' && p.hp > 0);
  if (!target) {
    return {
      ok: false,
      reason: `No intact vent found for '${instanceId}'.`,
      isOpen: false,
      state: st,
      vent: null,
    };
  }

  const nextOpen = typeof isOpen === 'boolean' ? isOpen : !target.isOpen;
  const nextState = setVentOpen(st, instanceId, nextOpen);
  setLiveStructuresTempState(s, nextState);
  const vent = nextState.placements.find((p) => p.uid === instanceId) ?? null;

  recordStructuresTempThoughtAndChronicle(s, {
    title: `Thermal Vent ${nextOpen ? 'Opened' : 'Closed'}`,
    headline: `Thermal Vent (${instanceId}) ${nextOpen ? 'opened to equalize adjacent room temperatures' : 'closed to seal thermal zones'}.`,
    newsCategory: 'house',
    plan: `struct_vent_${instanceId}_${nextOpen ? 'open' : 'closed'}`,
    aiCategory: 'building',
    actorId: 'structures_temp_steward',
    actorName: resolveCurrentMayor(s).name ?? 'Colony Quartermaster',
    situation: `Thermal airflow between ${target.roomId ?? 'room A'} and ${target.linkedRoomId ?? 'room B'} adjusted.`,
    decision: `${nextOpen ? 'Open' : 'Close'} vent ${instanceId}`,
    outcome: `Vent ${instanceId} is now ${nextOpen ? 'open' : 'closed'}.`,
  });

  return {
    ok: true,
    reason: null,
    isOpen: nextOpen,
    state: nextState,
    vent,
  };
}

/**
 * Pure read-only cold-chain food spoilage factor derived from live freezer & room temperatures.
 * Frozen (<= -4°C) returns spoilageMultiplier 0 (100% spoilage stop);
 * Refrigerated (0..4°C) returns spoilageMultiplier 0.30 (70% slowdown);
 * Uncooled returns 1.0.
 */
export function getLiveColdChainFoodFactor(s: GameState): LiveColdChainFoodFactor {
  const st = getLiveStructuresTempState(s);
  const intact = st.placements.filter((p) => p.hp > 0);
  const coolers = intact.filter((p) => p.id === 'passive_cooler');
  const activePassiveCoolerCount = coolers.filter((c) => c.fuelWood > 0).length;
  const dryPassiveCoolerCount = coolers.filter((c) => c.fuelWood <= 0).length;
  const openVentCount = intact.filter((p) => p.id === 'vent' && p.isOpen).length;

  let frozenRoomCount = 0;
  let refrigeratedRoomCount = 0;
  let bestRoom = st.rooms[0] ?? null;
  let bestReport = bestRoom
    ? evaluateFreezerColdChain(bestRoom.currentTempC)
    : evaluateFreezerColdChain(computeCellarShelfLife(s).roomTemp);

  for (const room of st.rooms) {
    const rep = evaluateFreezerColdChain(room.currentTempC);
    if (rep.status === 'frozen') frozenRoomCount += 1;
    else if (rep.status === 'refrigerated') refrigeratedRoomCount += 1;
    if (
      !bestRoom ||
      rep.spoilageMultiplier < bestReport.spoilageMultiplier ||
      (rep.spoilageMultiplier === bestReport.spoilageMultiplier &&
        room.currentTempC < bestRoom.currentTempC)
    ) {
      bestRoom = room;
      bestReport = rep;
    }
  }

  return {
    status: bestReport.status,
    spoilageMultiplier: bestReport.spoilageMultiplier,
    spoilageReductionPct: bestReport.spoilageReductionPct,
    stopsSpoilageCompletely: bestReport.stopsSpoilageCompletely,
    bestRoomId: bestRoom?.id ?? null,
    bestRoomName: bestRoom?.name ?? 'Colony Pantry',
    tempC: bestReport.tempC,
    frozenRoomCount,
    refrigeratedRoomCount,
    activePassiveCoolerCount,
    dryPassiveCoolerCount,
    openVentCount,
    label: bestReport.label,
  };
}

/**
 * Pure read-only room comfort, bed-link, autodoor, and recreation summary.
 */
export function getLiveRoomComfortSummary(s: GameState): LiveRoomComfortSummary {
  const st = getLiveStructuresTempState(s);
  const gridPowered = getColonyPower(s).powered;
  const intact = st.placements.filter((p) => p.hp > 0);
  const rooms = st.rooms.map((r) => evaluateRoomComfort(r.id, st, { gridPowered }));

  const bedReports: BedComfortLinkReport[] = [];
  for (const p of intact) {
    if (STRUCTURE_CATALOG[p.id].isBed) {
      const rep = evaluateBedComfortAndLinks(p.uid, st, { gridPowered });
      if (rep) bedReports.push(rep);
    }
  }

  const totalBeds = bedReports.length;
  const averageComfort =
    totalBeds > 0
      ? Math.round((bedReports.reduce((sum, b) => sum + b.totalComfort, 0) / totalBeds) * 100) / 100
      : 0;
  const maxComfort = totalBeds > 0 ? Math.max(...bedReports.map((b) => b.totalComfort)) : 0;
  const totalPrestige = rooms.reduce((sum, r) => sum + r.totalPrestige, 0);
  const totalBeauty = intact.reduce((sum, p) => sum + (STRUCTURE_CATALOG[p.id].beauty ?? 0), 0);

  const chessTableCount = intact.filter((p) => p.id === 'chess_table').length;
  const billiardsTableCount = intact.filter((p) => p.id === 'billiards_table').length;
  const recSet = new Set<RecreationKind>();
  if (chessTableCount > 0) recSet.add('cerebral');
  if (billiardsTableCount > 0) recSet.add('dexterity');

  const autodoorCount = intact.filter((p) => p.id === 'autodoor').length;
  const autodoorSpeedMultiplier = gridPowered
    ? AUTODOOR_POWERED_OPEN_SPEED
    : AUTODOOR_BLACKOUT_OPEN_SPEED;
  const totalPowerDrawW = getTotalPowerDrawW(st, gridPowered);
  const digest = buildStructuresTempDigest(st, gridPowered);

  return {
    day: st.day,
    gridPowered,
    totalStructures: intact.length,
    totalPowerDrawW,
    totalBeds,
    averageComfort,
    maxComfort,
    totalPrestige,
    totalBeauty,
    chessTableCount,
    billiardsTableCount,
    recreationTypes: Array.from(recSet),
    autodoorCount,
    autodoorSpeedMultiplier,
    rooms,
    digest,
    headline: digest.headline,
  };
}

function stepLiveWave36StructuresTempDaily(s: GameState): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const isPersisted = Boolean(aug.livingExpansion?.structuresTemp || aug.wave36StructuresTemp);

  // Strictly lazy-init on Day 8+ (or when explicitly activated earlier via exported wrappers),
  // leaving Day 1-7 saves & tests 100% untouched.
  if (day < STRUCTURES_TEMP_START_DAY && !isPersisted) {
    return;
  }

  const hourInt = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 8)));
  const ambientTempC = getDeterministicAmbientTempC(s);
  const gridPowered = getColonyPower(s).powered;

  let st = syncRoomHvacFromColonyMap(s, getLiveStructuresTempState(s));

  // First-time lazy initialization on Day 8+
  if (!isPersisted) {
    st = { ...st, day, hour: hourInt };
    setLiveStructuresTempState(s, st);
    const digest = buildStructuresTempDigest(st, gridPowered);
    const coldChain = getLiveColdChainFoodFactor(s);
    recordStructuresTempThoughtAndChronicle(s, {
      title: 'Colony Climate & Comfort Survey',
      headline: `${digest.headline} Cold-chain: ${coldChain.label}.`,
      newsCategory: 'house',
      plan: 'structures_temp_init',
      aiCategory: 'building',
      actorId: 'structures_temp_steward',
      actorName: resolveCurrentMayor(s).name ?? 'Colony Quartermaster',
      situation: digest.temperatureSummary,
      decision: 'Initialize live structures, room comfort, and cold-chain thermal monitoring',
      outcome: `${digest.comfortSummary} ${digest.recreationSummary}`,
    });
    return;
  }

  if (day <= st.day) {
    return;
  }

  const daysToAdvance = Math.min(14, day - st.day);
  const hoursToTick = daysToAdvance * 24;
  const tickRes = tickTemperatureSystem(st, {
    hours: hoursToTick,
    gridPowered,
    ambientTempC,
  });

  const nextState: StructuresTempState =
    tickRes.state.day === day
      ? tickRes.state
      : { ...tickRes.state, day, hour: hourInt };

  setLiveStructuresTempState(s, nextState);

  const digest = buildStructuresTempDigest(nextState, gridPowered);
  const coldChain = getLiveColdChainFoodFactor(s);
  const comfort = getLiveRoomComfortSummary(s);
  const dryCoolers = tickRes.report.coolerResults.filter((c) => c.ranOutOfFuel);
  const activeCoolers = tickRes.report.coolerResults.filter((c) => c.active);

  if (dryCoolers.length > 0) {
    recordStructuresTempThoughtAndChronicle(s, {
      title: 'Passive Cooler Out of Wood',
      headline: `${dryCoolers.length} Passive Cooler(s) exhausted wood fuel on Day ${day}; refuel needed to maintain evaporative cooling.`,
      newsCategory: 'house',
      plan: `structures_cooler_dry_d${day}`,
      aiCategory: 'economy',
      actorId: 'structures_temp_steward',
      actorName: resolveCurrentMayor(s).name ?? 'Colony Quartermaster',
      situation: digest.temperatureSummary,
      decision: 'Alert colony leadership to refuel dry passive coolers',
      outcome: `Cold-chain status: ${coldChain.label}.`,
    });
  } else if (
    activeCoolers.length > 0 ||
    coldChain.status !== 'uncooled' ||
    comfort.totalBeds > 0 ||
    comfort.chessTableCount > 0 ||
    comfort.billiardsTableCount > 0 ||
    day % 5 === 0
  ) {
    recordStructuresTempThoughtAndChronicle(s, {
      title: 'Climate & Comfort Digest',
      headline: `Day ${day} Infrastructure: ${coldChain.label}; ${comfort.totalBeds} bed(s) (${Math.round(comfort.averageComfort * 100)}% avg comfort), ${comfort.chessTableCount + comfort.billiardsTableCount} recreation table(s).`,
      newsCategory: 'house',
      plan: `structures_temp_digest_d${day}`,
      aiCategory: 'building',
      actorId: 'structures_temp_steward',
      actorName: resolveCurrentMayor(s).name ?? 'Colony Quartermaster',
      situation: `${digest.temperatureSummary} ${digest.comfortSummary}`,
      decision:
        activeCoolers.length > 0
          ? `Burn passive cooler wood fuel across ${activeCoolers.length} unit(s) and track cold-chain`
          : 'Monitor room temperatures, cold-chain freezer factor, and recreation comfort',
      outcome: digest.recreationSummary,
    });
  }
}

// ============================================================================
// Wave 37 Track 1 Live Wiring: Comms Console, Orbital Trade Beacon & Transport Pods
// ============================================================================

const COMMS_ORBITAL_START_DAY = 10;
const COMMS_ORBITAL_COMPACT_MAX_BYTES = 2000;

export interface HailLiveOrbitalShipOptions {
  negotiatorName?: string;
  negotiatorSocial?: number;
  gridPowered?: boolean;
}

export interface TradeLiveOrbitalItemInput {
  side: 'buy' | 'sell';
  itemId: OrbitalItemId;
  qty: number;
  negotiatorSocial?: number;
  gridPowered?: boolean;
  tiles?: readonly StockpileTile[];
}

export interface CallLiveAlliedFactionInput {
  factionId: string;
  purpose: AlliedCallPurpose;
  paymentMethod: AlliedPaymentMethod;
  negotiatorName?: string;
  gridPowered?: boolean;
}

export interface LaunchLiveTransportPodInput {
  launcherUid: string;
  kind: PodMissionKind;
  distanceTiles: number;
  targetId: string;
  targetName: string;
  cargo?: Partial<Record<OrbitalItemId, number>>;
  silver?: number;
  colonist?: PodColonistPassenger | null;
  extraColonists?: readonly PodColonistPassenger[];
  dropZoneX?: number;
  dropZoneY?: number;
  autoRefuelFromStockpile?: boolean;
}

export interface BuildLiveCommsStructureInput {
  id: CommsStructureId;
  x: number;
  y: number;
  launcherUid?: string;
  unlockedTechs?: UnlockedTechInput;
}

export interface LiveCommsOrbitalSummary {
  day: number;
  gridPowered: boolean;
  totalPowerDrawW: number;
  hasCommsConsole: boolean;
  poweredBeaconCount: number;
  launcherCount: number;
  readyPodCount: number;
  alliedFactionCount: number;
  activeShip: CommsOrbitalPodsState['activeShip'];
  nextShipArrivalDay: number;
  zeroArbitrageValid: boolean;
  digest: CommsOrbitalAiMindDigest;
  headline: string;
}

function roundComms2(n: number): number {
  return Math.round(n * 100) / 100;
}

function readLiveCommsResourceBag(s: GameState): ColonyResourceMap {
  const ext = s.resources as unknown as Record<string, number | undefined>;
  const bag: ColonyResourceMap = {};
  const silver = ext.silver;
  if (typeof silver === 'number' && Number.isFinite(silver) && silver > 0) {
    bag.silver = Math.floor(silver);
  }
  for (const itemId of ORBITAL_ITEM_IDS) {
    const raw = ext[itemId];
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) continue;
    bag[itemId] = itemId === 'chemfuel' ? roundComms2(raw) : Math.floor(raw);
  }
  return bag;
}

function applyCommsResourceBagDeltaToLiveState(
  s: GameState,
  before: ColonyResourceMap,
  after: ColonyResourceMap
): ColonyResourceMap {
  const ext = s.resources as unknown as Record<string, number | undefined>;
  const deltaMap: ColonyResourceMap = {};

  const silverDelta = Math.floor(after.silver ?? 0) - Math.floor(before.silver ?? 0);
  if (silverDelta !== 0) {
    ext.silver = Math.max(0, Math.floor((ext.silver ?? 0) + silverDelta));
    deltaMap.silver = silverDelta;
  }

  for (const itemId of ORBITAL_ITEM_IDS) {
    const bVal = before[itemId] ?? 0;
    const aVal = after[itemId] ?? 0;
    const rawDelta = itemId === 'chemfuel' ? roundComms2(aVal - bVal) : Math.floor(aVal) - Math.floor(bVal);
    if (rawDelta === 0) continue;
    const current = ext[itemId] ?? 0;
    const nextVal =
      itemId === 'chemfuel'
        ? Math.max(0, roundComms2(current + rawDelta))
        : Math.max(0, Math.floor(current + rawDelta));
    ext[itemId] = nextVal;
    deltaMap[itemId] = rawDelta;
  }

  return deltaMap;
}

function resolvePawnCommsSocialLevel(pawn: Pawn | null | undefined): number {
  if (!pawn) return 5;
  const rawSkills = pawn.skills as unknown as Record<string, number | undefined> | undefined;
  if (typeof rawSkills?.social === 'number' && Number.isFinite(rawSkills.social)) {
    return Math.max(0, Math.min(20, Math.floor(rawSkills.social)));
  }
  const intel = typeof pawn.skills?.intellectual === 'number' ? pawn.skills.intellectual : 5;
  const moraleBonus = typeof pawn.social === 'number' ? Math.floor(pawn.social / 25) : 2;
  return Math.max(0, Math.min(20, Math.floor(intel + moraleBonus)));
}

function resolveLiveCommsNegotiator(
  s: GameState,
  overrideName?: string,
  overrideSocial?: number
): { name: string; social: number } {
  const campCrew = getLivingAtCampColonists(s);
  let best = campCrew.find((p) => p.id === s.mayorId || p.isMayor) ?? campCrew[0] ?? null;
  for (const pawn of campCrew) {
    if (resolvePawnCommsSocialLevel(pawn) > resolvePawnCommsSocialLevel(best)) {
      best = pawn;
    }
  }
  const name =
    typeof overrideName === 'string' && overrideName.trim().length > 0
      ? overrideName.trim()
      : best?.name ?? resolveCurrentMayor(s).name ?? 'Colony Negotiator';
  const rawSocial =
    typeof overrideSocial === 'number' && Number.isFinite(overrideSocial)
      ? overrideSocial
      : resolvePawnCommsSocialLevel(best);
  const social = Math.max(0, Math.min(20, Math.floor(rawSocial)));
  return { name, social };
}

function resolveLiveCommsGridPowered(s: GameState, override?: boolean): boolean {
  return typeof override === 'boolean' ? override : getColonyPower(s).powered;
}

function encodeCompactCommsOrbitalForSave(
  state: CommsOrbitalPodsState,
  aggressivePrune = false
): CompactCommsOrbitalPodsSave {
  let maxChronicle = aggressivePrune ? 2 : 4;
  let maxReceipts = aggressivePrune ? 2 : 4;
  let maxCalls = aggressivePrune ? 2 : 4;
  let maxPods = aggressivePrune ? 2 : 4;

  let compact = serializeCommsOrbitalPodsState({
    ...state,
    tradeReceipts: state.tradeReceipts.slice(-maxReceipts),
    factionCalls: state.factionCalls.slice(-maxCalls),
    podMissions: state.podMissions.slice(-maxPods),
    chronicle: state.chronicle.slice(-maxChronicle),
  });

  // Strictly enforce < 2 KB payload cap in saves while preserving structures, ship & factions
  const encoder = new TextEncoder();
  while (
    encoder.encode(JSON.stringify(compact)).length > COMMS_ORBITAL_COMPACT_MAX_BYTES &&
    (maxChronicle > 0 || maxReceipts > 0 || maxCalls > 0 || maxPods > 0)
  ) {
    if (maxChronicle > 0) maxChronicle = Math.max(0, maxChronicle - 1);
    else if (maxPods > 0) maxPods = Math.max(0, maxPods - 1);
    else if (maxReceipts > 0) maxReceipts = Math.max(0, maxReceipts - 1);
    else if (maxCalls > 0) maxCalls = Math.max(0, maxCalls - 1);

    compact = serializeCommsOrbitalPodsState({
      ...state,
      tradeReceipts: state.tradeReceipts.slice(-maxReceipts),
      factionCalls: state.factionCalls.slice(-maxCalls),
      podMissions: state.podMissions.slice(-maxPods),
      chronicle: state.chronicle.slice(-maxChronicle),
    });
  }

  return compact;
}

function buildInitialLiveCommsOrbitalState(s: GameState): CommsOrbitalPodsState {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const seed = deriveWorldSeed(s);
  const factions: OrbitalFactionStanding[] = DEFAULT_ORBITAL_FACTIONS.map((f) => ({ ...f }));
  if (Array.isArray(s.factions)) {
    for (const fac of s.factions) {
      if (!fac || fac.kind === 'pirate' || fac.kind === 'mech' || fac.isEchoColony) continue;
      const existing = factions.find((f) => f.id === fac.id);
      if (existing) {
        existing.goodwill = Math.max(-100, Math.min(100, Math.floor(fac.goodwill)));
      } else if (factions.length < 5) {
        factions.push({
          id: fac.id,
          name: fac.name,
          goodwill: Math.max(-100, Math.min(100, Math.floor(fac.goodwill))),
          cooldownUntilDay: 1,
        });
      }
    }
  }
  return createInitialCommsOrbitalPodsState({ seed, day, factions });
}

function recordCommsOrbitalThoughtAndChronicle(
  s: GameState,
  opts: {
    title: string;
    headline: string;
    newsCategory: NewsCategory;
    plan: string;
    aiCategory: AiThoughtCategory;
    actorId: string;
    actorName: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Number.isFinite(s.hour) ? Math.floor(s.hour) : 12;
  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: opts.actorId,
    actorName: opts.actorName,
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: opts.situation,
    optionsConsidered: [
      { label: opts.decision, score: 88, chosen: true },
      {
        label: 'Hold orbital comms channel silent',
        score: 39,
        rejectedReason: 'Active orbital trade windows and transport pods strengthen colony logistics',
      },
    ],
    decision: opts.decision,
    actionTaken: opts.headline,
    outcome: opts.outcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  const mayor = resolveCurrentMayor(s);
  const peerId = mayor.id && mayor.id !== opts.actorId ? mayor.id : 'colony_quartermaster';
  const peerName = mayor.name && mayor.name !== opts.actorName ? mayor.name : 'Colony Quartermaster';
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: opts.actorId,
    speakerName: opts.actorName,
    speakerRole: 'Orbital Steward',
    targetName: peerName,
    intent: 'report',
    message: opts.headline,
    linkedDecisionId,
  });
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: peerId,
    speakerName: peerName,
    speakerRole: 'Leader AI',
    targetName: opts.actorName,
    intent: 'approval',
    message: opts.outcome,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);
  announceWave32Chronicle(s, opts.title, opts.headline, opts.newsCategory, opts.plan);
}

/**
 * Pure read-only accessor for Wave 37 Live Comms Console, Orbital Trade Beacon & Transport Pods state.
 * Lazy-hydrates from compact `livingExpansion.commsOrbital` (or `wave37CommsOrbital` mirror)
 * or synthesizes a deterministic initial state without mutating `s`.
 */
export function getLiveCommsOrbitalState(s: GameState): CommsOrbitalPodsState {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.livingExpansion?.commsOrbital ?? aug.wave37CommsOrbital;

  if (cache.commsOrbital && cache.commsOrbitalSourceRef === persisted) {
    return cache.commsOrbital;
  }

  const hydrated =
    persisted && typeof persisted === 'object' && persisted.v === COMMS_ORBITAL_PODS_SAVE_VERSION
      ? deserializeCommsOrbitalPodsState(persisted)
      : buildInitialLiveCommsOrbitalState(s);

  cache.commsOrbital = hydrated;
  cache.commsOrbitalSourceRef = persisted;
  return hydrated;
}

/**
 * Persists a `CommsOrbitalPodsState` compactly (< 2 KB) into `livingExpansion.commsOrbital`
 * (and the `wave37CommsOrbital` save mirror for lossless `storage.ts` round-trips).
 */
export function setLiveCommsOrbitalState(
  s: GameState,
  next: CommsOrbitalPodsState
): CommsOrbitalPodsState {
  const aug = s as BridgeAugmentedState;
  const exp = ensureLivingExpansionStorage(s);
  const cache = getExpansionCache(s);
  const compact = encodeCompactCommsOrbitalForSave(next, false);
  exp.commsOrbital = compact;
  aug.wave37CommsOrbital = compact;
  cache.commsOrbital = next;
  cache.commsOrbitalSourceRef = compact;
  return next;
}

/**
 * Live action: build a Comms Console, Orbital Trade Beacon, Pod Launcher, or Transport Pod
 * with strict real resource debits from `s.resources` and tech gating.
 */
export function buildLiveCommsStructure(
  s: GameState,
  input: BuildLiveCommsStructureInput
): BuildCommsStructureResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveCommsOrbitalState(s);
  if (day > st.currentDay) {
    st = tickCommsOrbitalPods(st, day);
  }

  const bagBefore = readLiveCommsResourceBag(s);
  const unlockedTechs = collectLiveUnlockedTechs(s, input.unlockedTechs);
  const res = buildCommsStructure(st, {
    id: input.id,
    x: input.x,
    y: input.y,
    launcherUid: input.launcherUid,
    resources: bagBefore,
    unlockedTechs,
  });

  if (!res.ok) {
    return res;
  }

  applyCommsResourceBagDeltaToLiveState(s, bagBefore, res.resources);
  setLiveCommsOrbitalState(s, res.state);

  const spec = COMMS_STRUCTURE_CATALOG[input.id];
  recordCommsOrbitalThoughtAndChronicle(s, {
    title: `Built ${spec.label}`,
    headline: `Constructed ${spec.label} (${res.uid ?? input.id}) at (${Math.floor(input.x)}, ${Math.floor(input.y)}).`,
    newsCategory: 'house',
    plan: `comms_build_${res.uid ?? input.id}_d${day}`,
    aiCategory: 'building',
    actorId: 'comms_orbital_steward',
    actorName: resolveCurrentMayor(s).name ?? 'Colony Quartermaster',
    situation: `Colony expanded orbital comms and pod launch infrastructure.`,
    decision: `Construct ${spec.label} using stockpile steel and components`,
    outcome: `${spec.label} operational (${spec.powerW > 0 ? `${spec.powerW}W draw` : 'unpowered'}).`,
  });

  return res;
}

/**
 * Live action: refuel an intact Pod Launcher from real colony `s.resources.chemfuel`.
 */
export function refuelLivePodLauncher(
  s: GameState,
  launcherUid: string,
  chemfuelAmount: number
): {
  ok: boolean;
  reason?: string;
  addedChemfuel: number;
  state: CommsOrbitalPodsState;
  resources: ColonyResourceMap;
} {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveCommsOrbitalState(s);
  if (day > st.currentDay) {
    st = tickCommsOrbitalPods(st, day);
  }

  const bagBefore = readLiveCommsResourceBag(s);
  const res = refuelPodLauncher(st, {
    launcherUid,
    chemfuelAmount,
    resources: bagBefore,
  });
  if (!res.ok || res.addedChemfuel <= 0) {
    return res;
  }

  applyCommsResourceBagDeltaToLiveState(s, bagBefore, res.resources);
  setLiveCommsOrbitalState(s, res.state);
  return res;
}

/**
 * Live action: hail the currently orbiting Orbital Trade Ship via a powered Comms Console (200W).
 */
export function hailLiveOrbitalShip(
  s: GameState,
  options?: HailLiveOrbitalShipOptions
): HailOrbitalShipResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveCommsOrbitalState(s);
  if (day > st.currentDay) {
    st = tickCommsOrbitalPods(st, day);
  }

  const gridPowered = resolveLiveCommsGridPowered(s, options?.gridPowered);
  const negotiator = resolveLiveCommsNegotiator(
    s,
    options?.negotiatorName,
    options?.negotiatorSocial
  );

  const res = hailOrbitalShip(st, {
    gridPowered,
    negotiatorName: negotiator.name,
    negotiatorSocial: negotiator.social,
  });

  if (!res.ok) {
    return res;
  }

  setLiveCommsOrbitalState(s, res.state);

  if (res.ship) {
    const archLabel = ORBITAL_SHIP_ARCHETYPE_SPECS[res.ship.archetype].label;
    recordCommsOrbitalThoughtAndChronicle(s, {
      title: `Hailed ${res.ship.name}`,
      headline: `${negotiator.name} hailed ${res.ship.name} (${archLabel}, ${res.ship.silverReserve} Silver reserve, ${res.remainingOrbitDays}d left in orbit).`,
      newsCategory: 'market',
      plan: `comms_hail_${res.ship.id}_d${day}`,
      aiCategory: 'diplomacy',
      actorId: 'comms_orbital_steward',
      actorName: negotiator.name,
      situation: `${res.ship.name} is passing overhead within Comms Console range.`,
      decision: `Open orbital trade channel with ${res.ship.name}`,
      outcome: `Received ${res.quotes.length} zero-arbitrage orbital trade quotes.`,
    });
  }

  return res;
}

/**
 * Live action: buy or sell an item with the orbiting Orbital Trade Ship via powered Orbital Trade Beacon.
 * Enforces real `s.resources` & Silver conservation and mathematical zero-arbitrage (`buyPrice > sellPrice`).
 */
export function tradeLiveOrbitalItem(
  s: GameState,
  input: TradeLiveOrbitalItemInput
): OrbitalTradeResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveCommsOrbitalState(s);
  if (day > st.currentDay) {
    st = tickCommsOrbitalPods(st, day);
  }

  const gridPowered = resolveLiveCommsGridPowered(s, input.gridPowered);
  const negotiator = resolveLiveCommsNegotiator(s, undefined, input.negotiatorSocial);
  const bagBefore = readLiveCommsResourceBag(s);

  let tiles: StockpileTile[];
  if (input.tiles) {
    tiles = input.tiles.map((t) => ({
      id: t.id,
      x: t.x,
      y: t.y,
      silver: Math.max(0, Math.floor(t.silver)),
      items: { ...t.items },
    }));
  } else {
    const beacons = getPoweredBeacons(st, gridPowered);
    const anchor = beacons[0];
    const items: Partial<Record<OrbitalItemId, number>> = {};
    for (const itemId of ORBITAL_ITEM_IDS) {
      const qty = Math.floor(bagBefore[itemId] ?? 0);
      if (qty > 0) items[itemId] = qty;
    }
    tiles = anchor
      ? [
          {
            id: `live_beacon_pad_${anchor.uid}`,
            x: anchor.x,
            y: anchor.y,
            silver: Math.floor(bagBefore.silver ?? 0),
            items,
          },
        ]
      : [];
  }

  const res = executeOrbitalTrade(st, {
    side: input.side,
    itemId: input.itemId,
    qty: input.qty,
    tiles,
    gridPowered,
    negotiatorSocial: negotiator.social,
  });

  if (!res.ok || !res.receipt || !res.conservation) {
    return res;
  }

  // Apply exact conserved Silver & item deltas to live s.resources
  const ext = s.resources as unknown as Record<string, number | undefined>;
  const silverDelta = res.conservation.colonySilverAfter - res.conservation.colonySilverBefore;
  const itemDelta = res.conservation.colonyItemAfter - res.conservation.colonyItemBefore;
  ext.silver = Math.max(0, Math.floor((ext.silver ?? 0) + silverDelta));
  ext[input.itemId] = Math.max(
    0,
    input.itemId === 'chemfuel'
      ? roundComms2((ext[input.itemId] ?? 0) + itemDelta)
      : Math.floor((ext[input.itemId] ?? 0) + itemDelta)
  );

  setLiveCommsOrbitalState(s, res.state);

  const itemLabel = ORBITAL_ITEM_CATALOG[input.itemId].label;
  const verb = input.side === 'buy' ? 'Bought' : 'Sold';
  const prep = input.side === 'buy' ? 'from' : 'to';
  const shipName = res.state.activeShip?.name ?? res.receipt.shipId;
  recordCommsOrbitalThoughtAndChronicle(s, {
    title: `Orbital Trade: ${verb} ${res.receipt.qty}x ${itemLabel}`,
    headline: `${verb} ${res.receipt.qty}x ${itemLabel} ${prep} ${shipName} for ${res.receipt.totalSilver} Silver (${res.receipt.unitPrice} each) via orbital drop-pod.`,
    newsCategory: 'market',
    plan: `comms_trade_${res.receipt.id}`,
    aiCategory: 'economy',
    actorId: 'comms_orbital_steward',
    actorName: negotiator.name,
    situation: `Orbital Trade Beacon covered stockpile exchange with ${shipName}.`,
    decision: `${verb} ${res.receipt.qty}x ${itemLabel} at ${res.receipt.unitPrice} Silver/unit`,
    outcome: `Conserved ${res.receipt.totalSilver} Silver and ${res.receipt.qty} ${itemLabel} between colony and ship.`,
  });

  return res;
}

/**
 * Live action: call an Allied Faction via powered Comms Console (real 15 goodwill or 60 Silver escort fee, zero freebies).
 */
export function callLiveAlliedFaction(
  s: GameState,
  input: CallLiveAlliedFactionInput
): CallAlliedFactionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveCommsOrbitalState(s);
  if (day > st.currentDay) {
    st = tickCommsOrbitalPods(st, day);
  }

  const gridPowered = resolveLiveCommsGridPowered(s, input.gridPowered);
  const negotiator = resolveLiveCommsNegotiator(s, input.negotiatorName);
  const silverBefore = Math.max(0, Math.floor(s.resources?.silver ?? 0));

  const res = callAlliedFaction(st, {
    factionId: input.factionId,
    purpose: input.purpose,
    paymentMethod: input.paymentMethod,
    gridPowered,
    colonySilver: silverBefore,
    negotiatorName: negotiator.name,
  });

  if (!res.ok || !res.receipt) {
    return res;
  }

  // Apply real Silver fee or goodwill cost to live colony state
  const silverDelta = res.colonySilver - silverBefore;
  if (silverDelta !== 0) {
    s.resources.silver = Math.max(0, Math.floor((s.resources.silver ?? 0) + silverDelta));
  }
  if (input.paymentMethod === 'goodwill' && Array.isArray(s.factions)) {
    const liveFaction = s.factions.find((f) => f.id === input.factionId);
    if (liveFaction) {
      liveFaction.goodwill = Math.max(
        -100,
        Math.min(100, liveFaction.goodwill - ALLIED_CALL_GOODWILL_COST)
      );
    }
  }

  setLiveCommsOrbitalState(s, res.state);

  const facName =
    res.state.factions.find((f) => f.id === input.factionId)?.name ?? input.factionId;
  const feeText =
    input.paymentMethod === 'goodwill'
      ? `-${ALLIED_CALL_GOODWILL_COST} goodwill`
      : `${ALLIED_CALL_SILVER_FEE} Silver escort fee`;
  recordCommsOrbitalThoughtAndChronicle(s, {
    title: `Allied Comms: ${facName}`,
    headline: `${negotiator.name} contacted ${facName} for ${input.purpose.replace(/_/g, ' ')} (${feeText}, ETA Day ${res.receipt.etaDay}).`,
    newsCategory: 'market',
    plan: `comms_call_${res.receipt.id}`,
    aiCategory: 'diplomacy',
    actorId: 'comms_orbital_steward',
    actorName: negotiator.name,
    situation: `Allied faction ${facName} reachable on Comms Console channel.`,
    decision: `Dispatch ${input.purpose.replace(/_/g, ' ')} request paying ${feeText}`,
    outcome: `${facName} confirmed dispatch arriving Day ${res.receipt.etaDay}.`,
  });

  return res;
}

/**
 * Live action: launch a Transport Pod (Gift Pod, Emergency Supply Drop, or Rapid Assault Drop-Pod).
 * Enforces real Chemfuel (2.25/tile), 150 kg mass cap, 1 colonist max, and atomic cargo debits from `s.resources`.
 */
export function launchLiveTransportPod(
  s: GameState,
  input: LaunchLiveTransportPodInput
): LaunchTransportPodResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveCommsOrbitalState(s);
  if (day > st.currentDay) {
    st = tickCommsOrbitalPods(st, day);
  }

  const bagBefore = readLiveCommsResourceBag(s);
  let workingState = st;
  let workingBag: ColonyResourceMap = { ...bagBefore };

  // Optional atomic top-up from real s.resources.chemfuel if launcher tank is short for this distance
  if (input.autoRefuelFromStockpile !== false) {
    const launcher = workingState.structures.find(
      (x) => x.uid === input.launcherUid && x.id === 'pod_launcher' && x.hp > 0
    );
    const requiredFuel = calculatePodFuelCost(input.distanceTiles);
    if (
      launcher &&
      launcher.hasPod &&
      requiredFuel > 0 &&
      requiredFuel <= POD_LAUNCHER_MAX_FUEL &&
      launcher.fuelChemfuel < requiredFuel
    ) {
      const shortfall = roundComms2(requiredFuel - launcher.fuelChemfuel);
      const refuelRes = refuelPodLauncher(workingState, {
        launcherUid: launcher.uid,
        chemfuelAmount: shortfall,
        resources: workingBag,
      });
      if (refuelRes.ok) {
        workingState = refuelRes.state;
        workingBag = refuelRes.resources;
      }
    }
  }

  const res = launchTransportPod(workingState, {
    launcherUid: input.launcherUid,
    kind: input.kind,
    distanceTiles: input.distanceTiles,
    targetId: input.targetId,
    targetName: input.targetName,
    resources: workingBag,
    cargo: input.cargo,
    silver: input.silver,
    colonist: input.colonist,
    extraColonists: input.extraColonists,
    dropZoneX: input.dropZoneX,
    dropZoneY: input.dropZoneY,
  });

  if (!res.ok || !res.receipt) {
    // Atomic rollback: do NOT debit Chemfuel or cargo if launch failed
    return {
      ...res,
      state: st,
      resources: bagBefore,
    };
  }

  applyCommsResourceBagDeltaToLiveState(s, bagBefore, res.resources);

  // Mirror gift_pod goodwill gain to live s.factions if matching faction exists
  if (input.kind === 'gift_pod' && res.giftGoodwillGain && Array.isArray(s.factions)) {
    const liveFaction = s.factions.find((f) => f.id === input.targetId);
    if (liveFaction) {
      liveFaction.goodwill = Math.max(
        -100,
        Math.min(100, liveFaction.goodwill + res.giftGoodwillGain)
      );
    }
  }

  setLiveCommsOrbitalState(s, res.state);

  const kindLabel =
    input.kind === 'gift_pod'
      ? 'Gift Pod'
      : input.kind === 'emergency_supply_drop'
        ? 'Emergency Supply Drop'
        : 'Rapid Assault Drop-Pod';
  recordCommsOrbitalThoughtAndChronicle(s, {
    title: `Launched ${kindLabel}`,
    headline: `Launched ${kindLabel} to ${input.targetName} (${res.receipt.distanceTiles} tiles, ${res.receipt.chemfuelSpent} Chemfuel, ${res.receipt.totalMassKg} kg payload).`,
    newsCategory: input.kind === 'rapid_assault_pod' ? 'ring' : 'market',
    plan: `comms_pod_${res.receipt.id}`,
    aiCategory: input.kind === 'rapid_assault_pod' ? 'defense' : 'economy',
    actorId: 'comms_orbital_steward',
    actorName: resolveCurrentMayor(s).name ?? 'Colony Quartermaster',
    situation: `Pod launcher ${input.launcherUid} cleared for ballistic trajectory to ${input.targetName}.`,
    decision: `Burn ${res.receipt.chemfuelSpent} Chemfuel (${CHEMFUEL_PER_TILE}/tile) to launch ${kindLabel}`,
    outcome: `Payload (${res.receipt.totalMassKg}/${TRANSPORT_POD_MAX_MASS_KG} kg) launched; touchdown settles on Day ${day + 1}.`,
  });

  return res;
}

/**
 * Pure read-only summary of Wave 37 Comms Console, Orbital Trade & Transport Pods state.
 */
export function getLiveCommsOrbitalSummary(s: GameState): LiveCommsOrbitalSummary {
  const st = getLiveCommsOrbitalState(s);
  const gridPowered = resolveLiveCommsGridPowered(s);
  const intact = st.structures.filter((x) => x.hp > 0);
  const launchers = intact.filter((x) => x.id === 'pod_launcher');
  const readyPods = launchers.filter((x) => x.hasPod && x.fuelChemfuel >= CHEMFUEL_PER_TILE);
  const alliedFactionCount = st.factions.filter(
    (f) => f.goodwill >= ALLIED_FACTION_MIN_GOODWILL
  ).length;
  const digest = buildCommsOrbitalAiMindDigest(st, { gridPowered });
  const activeShip =
    st.activeShip && isShipInOrbit(st.activeShip, st.currentDay) ? st.activeShip : null;

  return {
    day: st.currentDay,
    gridPowered,
    totalPowerDrawW: getTotalCommsPowerDrawW(st, gridPowered),
    hasCommsConsole: hasPoweredCommsConsole(st, gridPowered),
    poweredBeaconCount: getPoweredBeacons(st, gridPowered).length,
    launcherCount: launchers.length,
    readyPodCount: readyPods.length,
    alliedFactionCount,
    activeShip,
    nextShipArrivalDay: st.nextShipArrivalDay,
    zeroArbitrageValid: verifyOrbitalZeroArbitrage().valid,
    digest,
    headline: digest.headline,
  };
}

function stepLiveWave37CommsOrbitalDaily(s: GameState): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const isPersisted = Boolean(aug.livingExpansion?.commsOrbital || aug.wave37CommsOrbital);

  // Strictly lazy-init on Day 10+ (or when explicitly activated via exported wrappers),
  // leaving Day 1-9 saves & tests 100% untouched.
  if (day < COMMS_ORBITAL_START_DAY && !isPersisted) {
    return;
  }

  const gridPowered = resolveLiveCommsGridPowered(s);
  let st = getLiveCommsOrbitalState(s);

  // First-time lazy initialization on Day 10+
  if (!isPersisted) {
    st = { ...st, currentDay: day };
    setLiveCommsOrbitalState(s, st);
    const digest = buildCommsOrbitalAiMindDigest(st, { gridPowered });
    recordCommsOrbitalThoughtAndChronicle(s, {
      title: 'Orbital Comms & Pod Network Ready',
      headline: `${digest.headline} ${digest.orbitalTradeSummary}`,
      newsCategory: 'market',
      plan: 'comms_orbital_init',
      aiCategory: 'economy',
      actorId: 'comms_orbital_steward',
      actorName: resolveCurrentMayor(s).name ?? 'Colony Quartermaster',
      situation: digest.commsStatus,
      decision: 'Activate orbital trade ship tracking and transport pod telemetry',
      outcome: digest.transportPodSummary,
    });
    return;
  }

  if (day <= st.currentDay) {
    return;
  }

  const prevDay = st.currentDay;
  const prevShip = st.activeShip;
  const nextState = tickCommsOrbitalPods(st, day);
  setLiveCommsOrbitalState(s, nextState);

  const shipArrived =
    nextState.activeShip !== null && nextState.activeShip.id !== prevShip?.id;
  const shipDeparted =
    prevShip !== null && (nextState.activeShip === null || nextState.activeShip.id !== prevShip.id);

  // Settle arriving Transport Pods (launched on m.day, touchdown settles on m.day + 1)
  const settledPods = nextState.podMissions.filter(
    (m) => m.day + 1 > prevDay && m.day + 1 <= day
  );
  // Settle arriving Allied Faction Calls whose ETA fell in (prevDay, day]
  const settledCalls = nextState.factionCalls.filter(
    (c) => c.etaDay > prevDay && c.etaDay <= day
  );

  const digest = buildCommsOrbitalAiMindDigest(nextState, { gridPowered });
  const stewardName = resolveCurrentMayor(s).name ?? 'Colony Quartermaster';

  if (shipArrived && nextState.activeShip) {
    const sh = nextState.activeShip;
    const archLabel = ORBITAL_SHIP_ARCHETYPE_SPECS[sh.archetype].label;
    recordCommsOrbitalThoughtAndChronicle(s, {
      title: `Orbital Ship Overhead: ${sh.name}`,
      headline: `${sh.name} (${archLabel}) entered orbit on Day ${day} with ${sh.silverReserve} Silver reserve (departs Day ${sh.departureDay}).`,
      newsCategory: 'market',
      plan: `comms_ship_arrive_${sh.id}`,
      aiCategory: 'economy',
      actorId: 'comms_orbital_steward',
      actorName: stewardName,
      situation: digest.orbitalTradeSummary,
      decision: hasPoweredCommsConsole(nextState, gridPowered)
        ? `Ready Comms Console (${COMMS_CONSOLE_POWER_W}W) to hail ${sh.name}`
        : `Note ${sh.name} passing overhead; Comms Console (${COMMS_CONSOLE_POWER_W}W) & Beacon (${ORBITAL_TRADE_BEACON_POWER_W}W, r=${ORBITAL_TRADE_BEACON_RADIUS}) needed for trade`,
      outcome: formatCommsOrbitalChronicleDigest(nextState, 1)[0] ?? digest.headline,
    });
  } else if (shipDeparted && prevShip) {
    recordCommsOrbitalThoughtAndChronicle(s, {
      title: `Orbital Ship Departed: ${prevShip.name}`,
      headline: `${prevShip.name} left orbit on Day ${day}; next orbital trader expected Day ${nextState.nextShipArrivalDay}.`,
      newsCategory: 'market',
      plan: `comms_ship_depart_${prevShip.id}`,
      aiCategory: 'economy',
      actorId: 'comms_orbital_steward',
      actorName: stewardName,
      situation: digest.orbitalTradeSummary,
      decision: 'Log orbital window closure and prepare stockpile for next trader',
      outcome: `Next orbital trade window opens Day ${nextState.nextShipArrivalDay}.`,
    });
  }

  for (const pod of settledPods) {
    const summaryText =
      pod.kind === 'gift_pod'
        ? `Gift Pod (${pod.id}) touched down at ${pod.targetName}: +${pod.outcomeValue} goodwill confirmed.`
        : pod.kind === 'emergency_supply_drop'
          ? `Emergency Supply Drop (${pod.id}) reached Echo Sister City ${pod.targetName}: +${pod.outcomeValue} loyalty relief delivered.`
          : `Rapid Assault Drop-Pod (${pod.id}) landed at ${pod.targetName} with combat rating ${pod.outcomeValue}.`;
    recordCommsOrbitalThoughtAndChronicle(s, {
      title: `Transport Pod Settled: ${pod.targetName}`,
      headline: summaryText,
      newsCategory: pod.kind === 'rapid_assault_pod' ? 'ring' : 'market',
      plan: `comms_pod_settle_${pod.id}`,
      aiCategory: pod.kind === 'rapid_assault_pod' ? 'defense' : 'diplomacy',
      actorId: 'comms_orbital_steward',
      actorName: stewardName,
      situation: `Ballistic pod ${pod.id} completed ${pod.distanceTiles}-tile flight (${pod.chemfuelSpent} Chemfuel).`,
      decision: `Confirm touchdown and settle ${pod.kind.replace(/_/g, ' ')} outcome`,
      outcome: summaryText,
    });
  }

  for (const call of settledCalls) {
    const facName =
      nextState.factions.find((f) => f.id === call.factionId)?.name ?? call.factionId;
    const arrivalText = `${facName} ${call.purpose.replace(/_/g, ' ')} arrived on Day ${day} (called Day ${call.day}).`;
    recordCommsOrbitalThoughtAndChronicle(s, {
      title: `Allied Dispatch Arrived: ${facName}`,
      headline: arrivalText,
      newsCategory: call.purpose === 'request_military_aid' ? 'ring' : 'market',
      plan: `comms_call_arrive_${call.id}`,
      aiCategory: call.purpose === 'request_military_aid' ? 'defense' : 'diplomacy',
      actorId: 'comms_orbital_steward',
      actorName: stewardName,
      situation: `Allied comms dispatch ${call.id} reached ETA Day ${call.etaDay}.`,
      decision: `Receive ${facName} dispatch`,
      outcome: arrivalText,
    });
  }

  if (
    !shipArrived &&
    !shipDeparted &&
    settledPods.length === 0 &&
    settledCalls.length === 0 &&
    day % 6 === 0
  ) {
    recordCommsOrbitalThoughtAndChronicle(s, {
      title: 'Orbital & Pod Operations Digest',
      headline: `Day ${day} Comms & Pods: ${digest.orbitalTradeSummary} ${digest.transportPodSummary}`,
      newsCategory: 'market',
      plan: `comms_orbital_digest_d${day}`,
      aiCategory: 'economy',
      actorId: 'comms_orbital_steward',
      actorName: stewardName,
      situation: digest.commsStatus,
      decision: 'Publish periodic orbital traffic and transport pod readiness digest',
      outcome: digest.headline,
    });
  }
}

// ============================================================================
// Wave 38 Track 1 Live Wiring: Anomaly (Void Monolith & Containment) + Odyssey (Gravship)
// ============================================================================

const ANOMALY_ODYSSEY_START_DAY = 12;
const ANOMALY_ODYSSEY_COMPACT_MAX_BYTES = 2600;

const FRONTIER_RESOURCE_KEYS: readonly FrontierResourceKey[] = [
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

export interface AwakenLiveVoidMonolithOptions {
  researcherName?: string;
}

export interface BuildLiveContainmentCellInput {
  x: number;
  y: number;
  unlockedTechs?: UnlockedTechInput;
}

export interface InstallLiveCellAttachmentInput {
  cellUid: string;
  attachment: 'bioferrite_harvester' | 'electric_inhibitor' | 'reinforcement';
  unlockedTechs?: UnlockedTechInput;
}

export interface CaptureLiveAnomalyInput {
  cellUid: string;
  entityId: AnomalyEntityId;
  captorName?: string;
}

export interface StudyLiveContainedAnomalyInput {
  cellUid: string;
  researcherSkill?: number;
  researcherName?: string;
  gridPowered?: boolean;
}

export interface UpgradeLiveGravshipModuleOptions {
  unlockedTechs?: UnlockedTechInput;
}

export interface LaunchLiveGravshipExpeditionInput {
  landmarkId: OdysseyLandmarkId;
  crew?: readonly GravshipCrewMember[];
  crewCount?: number;
  autoRefuelFromStockpile?: boolean;
}

export interface LiveAnomalyOdysseySummary {
  day: number;
  gridPowered: boolean;
  totalPowerDrawW: number;
  monolithLevel: 0 | 1 | 2 | 3;
  monolithLabel: string;
  darkResearch: number;
  totalBioferriteHarvested: number;
  totalStudiesCompleted: number;
  totalEscapes: number;
  unlockedProjectsCount: number;
  cellCount: number;
  occupiedCellCount: number;
  peakDailyEscapeRiskPct: number;
  expectedBioferritePerDay: number;
  gravshipSpecs: GravshipComputedSpecs;
  gravshipFuelChemfuel: number;
  gravshipHull: number;
  activeExpedition: AnomalyOdysseyState['gravship']['activeExpedition'];
  totalHopsCompleted: number;
  digest: AnomalyOdysseyAiMindDigest;
  headline: string;
}

function roundAnomaly2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isFractionalFrontierResource(key: FrontierResourceKey): boolean {
  return key === 'chemfuel' || key === 'bioferrite';
}

function readLiveAnomalyResourceBag(s: GameState): AnomalyOdysseyResourceMap {
  const ext = s.resources as unknown as Record<string, number | undefined>;
  const bag: AnomalyOdysseyResourceMap = {};
  for (const key of FRONTIER_RESOURCE_KEYS) {
    const raw = ext[key];
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) continue;
    bag[key] = isFractionalFrontierResource(key) ? roundAnomaly2(raw) : Math.floor(raw);
  }
  return bag;
}

function applyAnomalyResourceBagDeltaToLiveState(
  s: GameState,
  before: AnomalyOdysseyResourceMap,
  after: AnomalyOdysseyResourceMap
): AnomalyOdysseyResourceMap {
  const ext = s.resources as unknown as Record<string, number | undefined>;
  const deltaMap: AnomalyOdysseyResourceMap = {};
  for (const key of FRONTIER_RESOURCE_KEYS) {
    const bVal = before[key] ?? 0;
    const aVal = after[key] ?? 0;
    const fractional = isFractionalFrontierResource(key);
    const rawDelta = fractional ? roundAnomaly2(aVal - bVal) : Math.floor(aVal) - Math.floor(bVal);
    if (rawDelta === 0) continue;
    const current = ext[key] ?? 0;
    const nextVal = fractional
      ? Math.max(0, roundAnomaly2(current + rawDelta))
      : Math.max(0, Math.floor(current + rawDelta));
    ext[key] = nextVal;
    deltaMap[key] = rawDelta;
  }
  return deltaMap;
}

function resolveLiveAnomalyGridPowered(s: GameState, override?: boolean): boolean {
  return typeof override === 'boolean' ? override : getColonyPower(s).powered;
}

function resolveLiveAnomalyResearcher(
  s: GameState,
  overrideName?: string,
  overrideSkill?: number
): { name: string; skill: number; hasColonist: boolean } {
  const campCrew = getLivingAtCampColonists(s);
  let best: Pawn | null = campCrew[0] ?? null;
  for (const pawn of campCrew) {
    const pIntel = typeof pawn.skills?.intellectual === 'number' ? pawn.skills.intellectual : 0;
    const bIntel = typeof best?.skills?.intellectual === 'number' ? best.skills.intellectual : -1;
    if (pIntel > bIntel || (pIntel === bIntel && best && pawn.id.localeCompare(best.id) < 0)) {
      best = pawn;
    }
  }
  const name =
    typeof overrideName === 'string' && overrideName.trim().length > 0
      ? overrideName.trim()
      : best?.name ?? resolveCurrentMayor(s).name ?? 'Colony Researcher';
  const rawSkill =
    typeof overrideSkill === 'number' && Number.isFinite(overrideSkill)
      ? overrideSkill
      : typeof best?.skills?.intellectual === 'number'
        ? best.skills.intellectual
        : 6;
  const skill = Math.max(0, Math.min(20, Math.floor(rawSkill)));
  return { name, skill, hasColonist: campCrew.length > 0 };
}

function resolveLiveGravshipCrew(
  s: GameState,
  state: AnomalyOdysseyState,
  landmarkId: OdysseyLandmarkId,
  input: LaunchLiveGravshipExpeditionInput
): readonly GravshipCrewMember[] {
  if (Array.isArray(input.crew)) {
    return input.crew;
  }
  const specs = getGravshipSpecs(state);
  const landmarkSpec = ODYSSEY_LANDMARK_CATALOG[landmarkId];
  const desiredCount = Math.max(
    landmarkSpec.minCrew,
    Math.min(specs.maxCrew, Math.floor(input.crewCount ?? landmarkSpec.minCrew))
  );
  const campCrew = getLivingAtCampColonists(s)
    .filter((p) => !p.downed)
    .slice()
    .sort((a, b) => {
      const aCombat = Math.max(a.skills?.shooting ?? 0, a.skills?.melee ?? 0);
      const bCombat = Math.max(b.skills?.shooting ?? 0, b.skills?.melee ?? 0);
      if (bCombat !== aCombat) return bCombat - aCombat;
      const aIntel = a.skills?.intellectual ?? 0;
      const bIntel = b.skills?.intellectual ?? 0;
      if (bIntel !== aIntel) return bIntel - aIntel;
      return a.id.localeCompare(b.id);
    });
  return campCrew.slice(0, Math.max(0, desiredCount)).map((p) => ({
    colonistId: p.id,
    name: p.name,
    combatSkill: Math.max(
      0,
      Math.min(20, Math.floor(Math.max(p.skills?.shooting ?? 0, p.skills?.melee ?? 0)))
    ),
    intelSkill: Math.max(0, Math.min(20, Math.floor(p.skills?.intellectual ?? 0))),
  }));
}

function encodeCompactAnomalyOdysseyForSave(
  state: AnomalyOdysseyState,
  aggressivePrune = false
): SerializedAnomalyOdysseyStateV1 {
  let maxChronicle = aggressivePrune ? 2 : 4;
  let maxIncidents = aggressivePrune ? 2 : 3;
  let maxExpeditions = aggressivePrune ? 2 : 3;
  const byteBudget = aggressivePrune ? 1600 : ANOMALY_ODYSSEY_COMPACT_MAX_BYTES;

  let compact = serializeAnomalyOdysseyState({
    ...state,
    recentIncidents: state.recentIncidents.slice(-maxIncidents),
    recentExpeditions: state.recentExpeditions.slice(-maxExpeditions),
    chronicle: state.chronicle.slice(-maxChronicle),
  });

  const encoder = new TextEncoder();
  while (
    encoder.encode(JSON.stringify(compact)).length > byteBudget &&
    (maxChronicle > 0 || maxExpeditions > 0 || maxIncidents > 0)
  ) {
    if (maxChronicle > 0) maxChronicle = Math.max(0, maxChronicle - 1);
    else if (maxExpeditions > 0) maxExpeditions = Math.max(0, maxExpeditions - 1);
    else if (maxIncidents > 0) maxIncidents = Math.max(0, maxIncidents - 1);

    compact = serializeAnomalyOdysseyState({
      ...state,
      recentIncidents: state.recentIncidents.slice(-maxIncidents),
      recentExpeditions: state.recentExpeditions.slice(-maxExpeditions),
      chronicle: state.chronicle.slice(-maxChronicle),
    });
  }

  return compact;
}

function buildInitialLiveAnomalyOdysseyState(s: GameState): AnomalyOdysseyState {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const seed = deriveWorldSeed(s);
  return createInitialAnomalyOdysseyState({ seed, day });
}

function recordAnomalyOdysseyThoughtAndChronicle(
  s: GameState,
  opts: {
    title: string;
    headline: string;
    newsCategory: NewsCategory;
    plan: string;
    aiCategory: AiThoughtCategory;
    actorId: string;
    actorName: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Number.isFinite(s.hour) ? Math.floor(s.hour) : 12;
  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: opts.actorId,
    actorName: opts.actorName,
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: opts.situation,
    optionsConsidered: [
      { label: opts.decision, score: 89, chosen: true },
      {
        label: 'Leave void containment and Gravship berth idle',
        score: 36,
        rejectedReason: 'Controlled anomaly study and Gravship hops yield bioferrite, dark research, and rare salvage',
      },
    ],
    decision: opts.decision,
    actionTaken: opts.headline,
    outcome: opts.outcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  const mayor = resolveCurrentMayor(s);
  const peerId = mayor.id && mayor.id !== opts.actorId ? mayor.id : 'colony_quartermaster';
  const peerName = mayor.name && mayor.name !== opts.actorName ? mayor.name : 'Colony Quartermaster';
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: opts.actorId,
    speakerName: opts.actorName,
    speakerRole: 'Frontier Research Steward',
    targetName: peerName,
    intent: 'report',
    message: opts.headline,
    linkedDecisionId,
  });
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: peerId,
    speakerName: peerName,
    speakerRole: 'Leader AI',
    targetName: opts.actorName,
    intent: 'approval',
    message: opts.outcome,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);
  announceWave32Chronicle(s, opts.title, opts.headline, opts.newsCategory, opts.plan);
}

/**
 * Pure read-only accessor for Wave 38 Live Anomaly (Void Monolith & Containment)
 * and Odyssey (Gravship Expeditions) state.
 * Lazy-hydrates from compact `livingExpansion.anomalyOdyssey` (or `wave38AnomalyOdyssey` mirror)
 * or synthesizes a deterministic initial state without mutating `s`.
 */
export function getLiveAnomalyOdysseyState(s: GameState): AnomalyOdysseyState {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.livingExpansion?.anomalyOdyssey ?? aug.wave38AnomalyOdyssey;

  if (cache.anomalyOdyssey && cache.anomalyOdysseySourceRef === persisted) {
    return cache.anomalyOdyssey;
  }

  const hydrated =
    persisted && typeof persisted === 'object' && persisted.v === ANOMALY_ODYSSEY_SAVE_VERSION
      ? deserializeAnomalyOdysseyState(persisted)
      : buildInitialLiveAnomalyOdysseyState(s);

  cache.anomalyOdyssey = hydrated;
  cache.anomalyOdysseySourceRef = persisted;
  return hydrated;
}

/**
 * Persists an `AnomalyOdysseyState` compactly (< 3 KB) into `livingExpansion.anomalyOdyssey`
 * (and the `wave38AnomalyOdyssey` save mirror for lossless `storage.ts` round-trips).
 */
export function setLiveAnomalyOdysseyState(
  s: GameState,
  next: AnomalyOdysseyState
): AnomalyOdysseyState {
  const aug = s as BridgeAugmentedState;
  const exp = ensureLivingExpansionStorage(s);
  const cache = getExpansionCache(s);
  const compact = encodeCompactAnomalyOdysseyForSave(next, false);
  exp.anomalyOdyssey = compact;
  aug.wave38AnomalyOdyssey = compact;
  cache.anomalyOdyssey = next;
  cache.anomalyOdysseySourceRef = compact;
  return next;
}

/**
 * Live action: awaken/upgrade the Ancient Void Monolith (Levels 0->3)
 * with strict real resource debits from `s.resources` and Dark Research / study gates.
 */
export function awakenLiveVoidMonolith(
  s: GameState,
  options?: AwakenLiveVoidMonolithOptions
): AnomalyOdysseyActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveAnomalyOdysseyState(s);
  if (day > st.day) {
    st = { ...st, day };
  }

  const bagBefore = readLiveAnomalyResourceBag(s);
  const researcher = resolveLiveAnomalyResearcher(s, options?.researcherName);
  const res = awakenVoidMonolith(st, {
    resources: bagBefore,
    researcherName: researcher.name,
  });

  if (!res.ok) {
    return res;
  }

  applyAnomalyResourceBagDeltaToLiveState(s, bagBefore, res.resources);
  setLiveAnomalyOdysseyState(s, res.state);

  const spec = MONOLITH_LEVEL_SPECS[res.state.monolith.level];
  recordAnomalyOdysseyThoughtAndChronicle(s, {
    title: `Void Monolith: ${spec.label}`,
    headline: `${researcher.name} awakened the Ancient Void Monolith to ${spec.label} on Day ${day}.`,
    newsCategory: 'ring',
    plan: `anom_monolith_lv${res.state.monolith.level}_d${day}`,
    aiCategory: 'research',
    actorId: 'anomaly_odyssey_steward',
    actorName: researcher.name,
    situation: `Colony invested stockpile materials to resonate with the perimeter Void Monolith.`,
    decision: `Awaken Void Monolith to Level ${res.state.monolith.level} (${spec.label})`,
    outcome: spec.summary,
  });

  return res;
}

/**
 * Live action: build a Containment Cell with real resource debits and tech gating.
 */
export function buildLiveContainmentCell(
  s: GameState,
  input: BuildLiveContainmentCellInput
): BuildCellResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveAnomalyOdysseyState(s);
  if (day > st.day) {
    st = { ...st, day };
  }

  const bagBefore = readLiveAnomalyResourceBag(s);
  const unlockedTechs = collectLiveUnlockedTechs(s, input.unlockedTechs);
  const res = buildContainmentCell(st, {
    x: input.x,
    y: input.y,
    resources: bagBefore,
    unlockedTechs,
  });

  if (!res.ok) {
    return res;
  }

  applyAnomalyResourceBagDeltaToLiveState(s, bagBefore, res.resources);
  setLiveAnomalyOdysseyState(s, res.state);

  recordAnomalyOdysseyThoughtAndChronicle(s, {
    title: `Built Containment Cell ${res.cellUid ?? ''}`.trim(),
    headline: `Constructed Containment Cell ${res.cellUid ?? ''} at (${Math.floor(input.x)}, ${Math.floor(input.y)}) (${ANOMALY_STRUCTURE_CATALOG.containment_cell.powerW}W).`,
    newsCategory: 'house',
    plan: `anom_cell_${res.cellUid ?? 'new'}_d${day}`,
    aiCategory: 'building',
    actorId: 'anomaly_odyssey_steward',
    actorName: resolveCurrentMayor(s).name ?? 'Colony Steward',
    situation: 'Colony expanded anomaly containment capacity.',
    decision: 'Construct reinforced Containment Cell from real colony stone, steel, and components',
    outcome: `Containment Cell ${res.cellUid ?? ''} ready to secure Frontier Anomalies.`,
  });

  return res;
}

/**
 * Live action: attach Bioferrite Harvester, Electric Inhibitor, or Wall Reinforcement to a Containment Cell.
 */
export function installLiveCellAttachment(
  s: GameState,
  input: InstallLiveCellAttachmentInput
): AnomalyOdysseyActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveAnomalyOdysseyState(s);
  if (day > st.day) {
    st = { ...st, day };
  }

  const bagBefore = readLiveAnomalyResourceBag(s);
  const unlockedTechs = collectLiveUnlockedTechs(s, input.unlockedTechs);
  const res = installCellAttachment(st, {
    cellUid: input.cellUid,
    attachment: input.attachment,
    resources: bagBefore,
    unlockedTechs,
  });

  if (!res.ok) {
    return res;
  }

  applyAnomalyResourceBagDeltaToLiveState(s, bagBefore, res.resources);
  setLiveAnomalyOdysseyState(s, res.state);
  return res;
}

/**
 * Live action: build a Dark Study Bench (+25% Dark Research yield when powered).
 */
export function buildLiveDarkStudyBench(
  s: GameState,
  options?: { unlockedTechs?: UnlockedTechInput }
): AnomalyOdysseyActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveAnomalyOdysseyState(s);
  if (day > st.day) {
    st = { ...st, day };
  }

  const bagBefore = readLiveAnomalyResourceBag(s);
  const unlockedTechs = collectLiveUnlockedTechs(s, options?.unlockedTechs);
  const res = buildDarkStudyBench(st, {
    resources: bagBefore,
    unlockedTechs,
  });

  if (!res.ok) {
    return res;
  }

  applyAnomalyResourceBagDeltaToLiveState(s, bagBefore, res.resources);
  setLiveAnomalyOdysseyState(s, res.state);
  return res;
}

/**
 * Live action: capture a Frontier Anomaly into an intact, empty Containment Cell
 * with strict real resource debits from `s.resources`.
 */
export function captureLiveAnomaly(
  s: GameState,
  input: CaptureLiveAnomalyInput
): AnomalyOdysseyActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveAnomalyOdysseyState(s);
  if (day > st.day) {
    st = { ...st, day };
  }

  const bagBefore = readLiveAnomalyResourceBag(s);
  const captor = resolveLiveAnomalyResearcher(s, input.captorName);
  const res = captureAnomalyEntity(st, {
    cellUid: input.cellUid,
    entityId: input.entityId,
    resources: bagBefore,
    captorName: captor.name,
  });

  if (!res.ok) {
    return res;
  }

  applyAnomalyResourceBagDeltaToLiveState(s, bagBefore, res.resources);
  setLiveAnomalyOdysseyState(s, res.state);

  const entitySpec = ANOMALY_ENTITY_CATALOG[input.entityId];
  const cell = res.state.cells.find((c) => c.uid === input.cellUid);
  const gridPowered = resolveLiveAnomalyGridPowered(s);
  const metrics = cell
    ? calculateCellContainmentMetrics(res.state, cell, { gridPowered })
    : null;
  recordAnomalyOdysseyThoughtAndChronicle(s, {
    title: `Contained ${entitySpec.name}`,
    headline: `${captor.name} secured ${entitySpec.name} inside ${input.cellUid} (${metrics ? `escape risk ${metrics.dailyEscapeRiskPct}%/day` : 'held'}).`,
    newsCategory: 'ring',
    plan: `anom_capture_${input.cellUid}_${input.entityId}_d${day}`,
    aiCategory: 'defense',
    actorId: 'anomaly_odyssey_steward',
    actorName: captor.name,
    situation: `${entitySpec.name} subdued at the perimeter and transferred to ${input.cellUid}.`,
    decision: `Commit capture supplies to secure ${entitySpec.name} for Dark Research and Bioferrite`,
    outcome: metrics
      ? `Effective containment ${metrics.effectiveContainmentStrength}/${metrics.requiredContainment} (${gridPowered ? 'grid powered' : 'POWER OFFLINE'}).`
      : `${entitySpec.name} held in ${input.cellUid}.`,
  });

  return res;
}

/**
 * Live action: study a contained Frontier Anomaly for Dark Research.
 */
export function studyLiveContainedAnomaly(
  s: GameState,
  input: StudyLiveContainedAnomalyInput
): StudyResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveAnomalyOdysseyState(s);
  if (day > st.day) {
    st = { ...st, day };
  }

  const researcher = resolveLiveAnomalyResearcher(s, input.researcherName, input.researcherSkill);
  const gridPowered = resolveLiveAnomalyGridPowered(s, input.gridPowered);
  const res = studyContainedAnomaly(st, {
    cellUid: input.cellUid,
    researcherSkill: researcher.skill,
    researcherName: researcher.name,
    gridPowered,
  });

  if (!res.ok) {
    return res;
  }

  setLiveAnomalyOdysseyState(s, res.state);
  return res;
}

/**
 * Live action: unlock a Dark Research project spending Dark Research and real Bioferrite.
 */
export function unlockLiveDarkResearchProject(
  s: GameState,
  projectId: DarkResearchProjectId
): AnomalyOdysseyActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveAnomalyOdysseyState(s);
  if (day > st.day) {
    st = { ...st, day };
  }

  const bagBefore = readLiveAnomalyResourceBag(s);
  const res = unlockDarkResearchProject(st, {
    projectId,
    resources: bagBefore,
  });

  if (!res.ok) {
    return res;
  }

  applyAnomalyResourceBagDeltaToLiveState(s, bagBefore, res.resources);
  setLiveAnomalyOdysseyState(s, res.state);

  const spec = DARK_RESEARCH_CATALOG[projectId];
  recordAnomalyOdysseyThoughtAndChronicle(s, {
    title: `Dark Research: ${spec.name}`,
    headline: `Unlocked Dark Research project ${spec.name} (${spec.darkResearchCost} Dark Research, ${spec.bioferriteCost} Bioferrite).`,
    newsCategory: 'house',
    plan: `anom_darkproj_${projectId}_d${day}`,
    aiCategory: 'research',
    actorId: 'anomaly_odyssey_steward',
    actorName: resolveLiveAnomalyResearcher(s).name,
    situation: `Colony reached required Dark Research and Bioferrite for ${spec.name}.`,
    decision: `Unlock ${spec.name}`,
    outcome: spec.summary,
  });

  return res;
}

/**
 * Live action: install or upgrade an Odyssey Gravship module (`gravcore`, `thrusters`,
 * `chemfuel_tank`, `crew_cabins`) with strict real resource debits and tech gating.
 */
export function upgradeLiveGravshipModule(
  s: GameState,
  moduleId: GravshipModuleId,
  options?: UpgradeLiveGravshipModuleOptions
): AnomalyOdysseyActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveAnomalyOdysseyState(s);
  if (day > st.day) {
    st = { ...st, day };
  }

  const bagBefore = readLiveAnomalyResourceBag(s);
  const unlockedTechs = collectLiveUnlockedTechs(s, options?.unlockedTechs);
  const prevTier = st.gravship.modules[moduleId] ?? 0;
  const res = installOrUpgradeGravshipModule(st, {
    moduleId,
    resources: bagBefore,
    unlockedTechs,
  });

  if (!res.ok) {
    return res;
  }

  applyAnomalyResourceBagDeltaToLiveState(s, bagBefore, res.resources);
  setLiveAnomalyOdysseyState(s, res.state);

  const modSpec = GRAVSHIP_MODULE_CATALOG[moduleId];
  const nextTier = res.state.gravship.modules[moduleId];
  const tierSpec = modSpec.tiers[Math.max(0, nextTier - 1)];
  const verb = prevTier === 0 ? 'Installed' : 'Upgraded';
  recordAnomalyOdysseyThoughtAndChronicle(s, {
    title: `Gravship ${verb}: ${modSpec.name} T${nextTier}`,
    headline: `${verb} Gravship ${modSpec.name} to Tier ${nextTier} on Day ${day}.`,
    newsCategory: 'house',
    plan: `odys_mod_${moduleId}_t${nextTier}_d${day}`,
    aiCategory: 'building',
    actorId: 'anomaly_odyssey_steward',
    actorName: resolveCurrentMayor(s).name ?? 'Colony Chief Engineer',
    situation: `Colony fabricated Odyssey Gravship flight hardware at the berth.`,
    decision: `${verb} ${modSpec.name} Tier ${nextTier} from real colony stockpile`,
    outcome: tierSpec?.summary ?? `${modSpec.name} now at Tier ${nextTier}.`,
  });

  return res;
}

/**
 * Live action: load real colony `s.resources.chemfuel` into the docked Gravship fuel tank.
 */
export function refuelLiveGravship(
  s: GameState,
  amountChemfuel: number
): AnomalyOdysseyActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveAnomalyOdysseyState(s);
  if (day > st.day) {
    st = { ...st, day };
  }

  const bagBefore = readLiveAnomalyResourceBag(s);
  const res = refuelGravship(st, {
    amountChemfuel,
    resources: bagBefore,
  });

  if (!res.ok) {
    return res;
  }

  applyAnomalyResourceBagDeltaToLiveState(s, bagBefore, res.resources);
  setLiveAnomalyOdysseyState(s, res.state);
  return res;
}

/**
 * Live action: repair docked Gravship hull integrity using real colony Steel (and Components for heavy damage).
 */
export function repairLiveGravshipHull(s: GameState): AnomalyOdysseyActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveAnomalyOdysseyState(s);
  if (day > st.day) {
    st = { ...st, day };
  }

  const bagBefore = readLiveAnomalyResourceBag(s);
  const res = repairGravshipHull(st, {
    resources: bagBefore,
  });

  if (!res.ok) {
    return res;
  }

  applyAnomalyResourceBagDeltaToLiveState(s, bagBefore, res.resources);
  setLiveAnomalyOdysseyState(s, res.state);
  return res;
}

/**
 * Live action: launch a multi-day Odyssey Gravship Expedition to a Frontier Landmark.
 * Enforces real Chemfuel, meal, and medicine debits from `s.resources` with atomic rollback on failure (zero freebies).
 */
export function launchLiveGravshipExpedition(
  s: GameState,
  input: LaunchLiveGravshipExpeditionInput
): LaunchExpeditionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  let st = getLiveAnomalyOdysseyState(s);
  if (day > st.day) {
    st = { ...st, day };
  }

  const bagBefore = readLiveAnomalyResourceBag(s);
  let workingState = st;
  let workingBag: AnomalyOdysseyResourceMap = { ...bagBefore };

  const specs = getGravshipSpecs(workingState);
  const landmarkSpec = ODYSSEY_LANDMARK_CATALOG[input.landmarkId];

  // Optional atomic top-up from real s.resources.chemfuel when tank is short for this hop
  if (
    input.autoRefuelFromStockpile !== false &&
    specs.launchReady &&
    workingState.gravship.activeExpedition === null &&
    specs.hullPct >= GRAVSHIP_MIN_LAUNCH_HULL_PCT &&
    landmarkSpec.distanceTiles <= specs.maxRangeTiles
  ) {
    const chemfuelNeeded = calculateGravshipFuelCost(
      landmarkSpec.distanceTiles,
      workingState.gravship.modules.thrusters
    );
    if (
      chemfuelNeeded <= specs.fuelCapacity &&
      workingState.gravship.fuelChemfuel + 1e-9 < chemfuelNeeded
    ) {
      const shortfall = roundAnomaly2(chemfuelNeeded - workingState.gravship.fuelChemfuel);
      const refuelRes = refuelGravship(workingState, {
        amountChemfuel: shortfall,
        resources: workingBag,
      });
      if (refuelRes.ok) {
        workingState = refuelRes.state;
        workingBag = refuelRes.resources;
      }
    }
  }

  const crew = resolveLiveGravshipCrew(s, workingState, input.landmarkId, input);
  const res = launchGravshipExpedition(workingState, {
    landmarkId: input.landmarkId,
    crew,
    resources: workingBag,
  });

  if (!res.ok) {
    // Atomic rollback: zero Chemfuel, meals, or medicine debited if launch failed
    return {
      ...res,
      state: st,
      resources: bagBefore,
    };
  }

  applyAnomalyResourceBagDeltaToLiveState(s, bagBefore, res.resources);
  setLiveAnomalyOdysseyState(s, res.state);

  recordAnomalyOdysseyThoughtAndChronicle(s, {
    title: `Gravship Launched: ${landmarkSpec.name}`,
    headline: `Gravship departed for ${landmarkSpec.name} (${crew.length} crew, ${res.chemfuelSpent ?? 0} Chemfuel, ${res.mealsSpent ?? 0} meals, ${res.medicineSpent ?? 0} medicine; returns Day ${res.returnDay ?? day}).`,
    newsCategory: 'market',
    plan: `odys_launch_${res.expeditionId ?? input.landmarkId}_d${day}`,
    aiCategory: 'economy',
    actorId: 'anomaly_odyssey_steward',
    actorName: resolveCurrentMayor(s).name ?? 'Colony Quartermaster',
    situation: `Gravship cleared for ${landmarkSpec.distanceTiles}-tile regional hop to ${landmarkSpec.name} (hazard ${landmarkSpec.hazardRating}).`,
    decision: `Burn ${res.chemfuelSpent ?? 0} Chemfuel and provision ${res.mealsSpent ?? 0} meals + ${res.medicineSpent ?? 0} medicine`,
    outcome: `Expedition ${res.expeditionId ?? ''} in flight; expected touchdown Day ${res.returnDay ?? day}.`,
  });

  return res;
}

/**
 * Pure read-only summary of Wave 38 Anomaly (Void Monolith & Containment)
 * and Odyssey (Gravship Expeditions) state.
 */
export function getLiveAnomalyOdysseySummary(s: GameState): LiveAnomalyOdysseySummary {
  const st = getLiveAnomalyOdysseyState(s);
  const gridPowered = resolveLiveAnomalyGridPowered(s);
  const monolithSpec = MONOLITH_LEVEL_SPECS[st.monolith.level];
  const gravshipSpecs = getGravshipSpecs(st);
  const digest = buildAnomalyOdysseyAiMindDigest(st, { gridPowered });

  let occupiedCellCount = 0;
  let peakDailyEscapeRiskPct = 0;
  let expectedBioferritePerDay = 0;
  for (const cell of st.cells) {
    if (cell.entityId === null) continue;
    occupiedCellCount += 1;
    const m = calculateCellContainmentMetrics(st, cell, { gridPowered });
    if (m.dailyEscapeRiskPct > peakDailyEscapeRiskPct) {
      peakDailyEscapeRiskPct = m.dailyEscapeRiskPct;
    }
    expectedBioferritePerDay = roundAnomaly2(
      expectedBioferritePerDay + m.expectedBioferritePerDay
    );
  }

  return {
    day: st.day,
    gridPowered,
    totalPowerDrawW: getTotalAnomalyOdysseyPowerDrawW(st),
    monolithLevel: st.monolith.level,
    monolithLabel: monolithSpec.label,
    darkResearch: st.monolith.darkResearch,
    totalBioferriteHarvested: st.monolith.totalBioferriteHarvested,
    totalStudiesCompleted: st.monolith.totalStudiesCompleted,
    totalEscapes: st.monolith.totalEscapes,
    unlockedProjectsCount: st.monolith.unlockedProjects.length,
    cellCount: st.cells.length,
    occupiedCellCount,
    peakDailyEscapeRiskPct,
    expectedBioferritePerDay,
    gravshipSpecs,
    gravshipFuelChemfuel: st.gravship.fuelChemfuel,
    gravshipHull: st.gravship.hull,
    activeExpedition: st.gravship.activeExpedition,
    totalHopsCompleted: st.gravship.totalHopsCompleted,
    digest,
    headline: digest.headline,
  };
}

function stepLiveWave38AnomalyOdysseyDaily(s: GameState): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const isPersisted = Boolean(aug.livingExpansion?.anomalyOdyssey || aug.wave38AnomalyOdyssey);

  // Strictly lazy-init on Day 12+ (or when explicitly activated via exported wrappers),
  // leaving Day 1-11 saves & tests 100% untouched.
  if (day < ANOMALY_ODYSSEY_START_DAY && !isPersisted) {
    return;
  }

  const gridPowered = resolveLiveAnomalyGridPowered(s);
  let st = getLiveAnomalyOdysseyState(s);

  // First-time lazy initialization on Day 12+
  if (!isPersisted) {
    st = { ...st, day };
    setLiveAnomalyOdysseyState(s, st);
    const digest = buildAnomalyOdysseyAiMindDigest(st, { gridPowered });
    recordAnomalyOdysseyThoughtAndChronicle(s, {
      title: 'Void Monolith & Gravship Berth Surveyed',
      headline: `${digest.headline} ${digest.odysseySummary}`,
      newsCategory: 'house',
      plan: 'anom_odys_init',
      aiCategory: 'research',
      actorId: 'anomaly_odyssey_steward',
      actorName: resolveLiveAnomalyResearcher(s).name,
      situation: digest.anomalySummary,
      decision: 'Register perimeter Void Monolith telemetry and Odyssey Gravship berth',
      outcome: digest.recommendations[0] ?? digest.headline,
    });
    return;
  }

  if (day <= st.day) {
    return;
  }

  const stepDays = day - st.day;
  const bagBefore = readLiveAnomalyResourceBag(s);
  const tickRes = tickAnomalyOdyssey(st, {
    days: stepDays,
    gridPowered,
    resources: bagBefore,
  });

  let nextState = tickRes.state;
  const nextResources = tickRes.resources;

  // Daily Dark Research study on occupied Containment Cells (deterministic, 0 non-deterministic RNG)
  const researcher = resolveLiveAnomalyResearcher(s);
  let dailyDarkResearchGained = 0;
  let dailyStudiesRun = 0;
  if (researcher.hasColonist) {
    for (const cell of nextState.cells) {
      if (cell.entityId !== null && cell.lastStudiedDay < nextState.day) {
        const studyRes = studyContainedAnomaly(nextState, {
          cellUid: cell.uid,
          researcherSkill: researcher.skill,
          researcherName: researcher.name,
          gridPowered,
        });
        if (studyRes.ok) {
          nextState = studyRes.state;
          dailyDarkResearchGained = roundAnomaly2(
            dailyDarkResearchGained + (studyRes.darkResearchGained ?? 0)
          );
          dailyStudiesRun += 1;
        }
      }
    }
  }

  applyAnomalyResourceBagDeltaToLiveState(s, bagBefore, nextResources);
  setLiveAnomalyOdysseyState(s, nextState);

  const digest = buildAnomalyOdysseyAiMindDigest(nextState, { gridPowered });
  const stewardName = researcher.name;
  let emittedEvent = false;

  if (tickRes.delta.escapedEntities.length > 0) {
    emittedEvent = true;
    const first = tickRes.delta.escapedEntities[0];
    recordAnomalyOdysseyThoughtAndChronicle(s, {
      title: `Containment Breach: ${ANOMALY_ENTITY_CATALOG[first.entityId].name}`,
      headline: `${first.summary}${tickRes.delta.escapedEntities.length > 1 ? ` (+${tickRes.delta.escapedEntities.length - 1} more breach)` : ''}`,
      newsCategory: 'ring',
      plan: `anom_breach_${first.cellUid}_d${day}`,
      aiCategory: 'defense',
      actorId: 'anomaly_odyssey_steward',
      actorName: stewardName,
      situation: digest.containmentSummary,
      decision: gridPowered
        ? 'Sound containment breach alert and reinforce damaged holding cells'
        : 'Restore colony power grid immediately to halt blackout escape risk spikes',
      outcome: formatAnomalyOdysseyChronicleDigest(nextState, 1)[0] ?? first.summary,
    });
  } else if (tickRes.delta.powerLossWarning) {
    emittedEvent = true;
    recordAnomalyOdysseyThoughtAndChronicle(s, {
      title: 'Containment Power-Loss Warning',
      headline: `Grid blackout spiked Anomaly containment escape risk on Day ${day}: ${digest.containmentSummary}`,
      newsCategory: 'ring',
      plan: `anom_blackout_d${day}`,
      aiCategory: 'defense',
      actorId: 'anomaly_odyssey_steward',
      actorName: stewardName,
      situation: digest.alerts[0] ?? digest.containmentSummary,
      decision: 'Prioritize power restoration to Containment Cells and Electric Inhibitors',
      outcome: digest.containmentSummary,
    });
  }

  if (tickRes.delta.completedExpedition) {
    emittedEvent = true;
    const rep = tickRes.delta.completedExpedition;
    const lmName = ODYSSEY_LANDMARK_CATALOG[rep.landmarkId].name;
    recordAnomalyOdysseyThoughtAndChronicle(s, {
      title: `Gravship Returned: ${lmName}`,
      headline: `Gravship touched down from ${lmName} (${rep.outcome}) on Day ${day}: ${rep.summary}`,
      newsCategory: 'market',
      plan: `odys_return_${rep.id}`,
      aiCategory: 'economy',
      actorId: 'anomaly_odyssey_steward',
      actorName: stewardName,
      situation: `Expedition ${rep.id} returned after ${rep.returnDay - rep.departDay}d hop (${rep.chemfuelSpent} Chemfuel burned).`,
      decision: 'Unload landmark salvage into colony stockpiles and log Gravship hull wear',
      outcome: `Hull at ${nextState.gravship.hull}/${nextState.gravship.maxHull}; ${digest.odysseySummary}`,
    });
  }

  if (
    !emittedEvent &&
    (tickRes.delta.bioferriteHarvested > 0 || dailyDarkResearchGained > 0)
  ) {
    emittedEvent = true;
    recordAnomalyOdysseyThoughtAndChronicle(s, {
      title: 'Anomaly Containment Harvest & Study',
      headline: `Day ${day} Containment: +${tickRes.delta.bioferriteHarvested} Bioferrite, +${dailyDarkResearchGained} Dark Research (${dailyStudiesRun} ${dailyStudiesRun === 1 ? 'study' : 'studies'}).`,
      newsCategory: 'house',
      plan: `anom_harvest_d${day}`,
      aiCategory: 'research',
      actorId: 'anomaly_odyssey_steward',
      actorName: stewardName,
      situation: digest.containmentSummary,
      decision: 'Harvest bioferrite and log daily dark telemetry from contained anomalies',
      outcome: digest.anomalySummary,
    });
  }

  if (!emittedEvent && day % 6 === 0) {
    recordAnomalyOdysseyThoughtAndChronicle(s, {
      title: 'Anomaly & Odyssey Operations Digest',
      headline: `Day ${day} Frontier Depth: ${digest.anomalySummary} ${digest.odysseySummary}`,
      newsCategory: 'house',
      plan: `anom_odys_digest_d${day}`,
      aiCategory: 'research',
      actorId: 'anomaly_odyssey_steward',
      actorName: stewardName,
      situation: digest.containmentSummary,
      decision: 'Publish periodic Void Monolith, Containment, and Gravship readiness digest',
      outcome: digest.headline,
    });
  }
}

// ============================================================================
// Wave 39 Track 1: Live Norland Court (Noble Stewards, Schemer Coups,
// Physical Knowledge Books) + Biotech Helper Mechs (Agrihand/Lifter/Constructoid)
// ============================================================================

export const NORLAND_COURT_START_DAY = 10;
export const NORLAND_COURT_SAVE_VERSION = 1;
export const NORLAND_COURT_COMPACT_MAX_BYTES = 2400; // Strictly < 2.5 KB (2560 B)
export const LIVE_STEWARD_MANDATE_RENEWAL_SILVER_COST = 15;
export const LIVE_COUNTER_PLOT_SILVER_COST = 25;
export const LIVE_BOOK_TRANSCRIBE_WOOD_COST = 20;
export const LIVE_BOOK_TRANSCRIBE_SILVER_COST = 10;

export type LiveHelperMechTypeInput =
  | BiotechHelperMech
  | 'Agrihand'
  | 'Lifter'
  | 'Constructoid';

export interface LiveMechLaborReport {
  day: number;
  powered: boolean;
  activeAgrihands: number;
  activeLifters: number;
  activeConstructoids: number;
  rawFoodHarvested: number;
  haulTrips: number;
  groundItemsHauled: number;
  structuresRepaired: number;
  buildWorkApplied: number;
  powerDrawW: number;
}

export interface LiveNorlandCourtState {
  version: 1;
  day: number;
  seed: number;
  mandates: StewardMandate[];
  nobles: NoblePsycheState[];
  books: KnowledgeBook[];
  lostDoctrines: string[];
  processedDeadPawnIds: string[];
  gestationJobs: MechGestationJob[];
  helperMechs: ActiveHelperMech[];
  totalMandatesRenewed: number;
  totalCoupsCountered: number;
  totalBooksTranscribed: number;
  totalMechRawFoodHarvested: number;
  totalMechHaulTrips: number;
  totalMechBuildWork: number;
  chronicle: string[];
}

export interface CompactNorlandCourtSave {
  v: 1;
  d: number;
  sd: number;
  m: Array<{ i: string; c: number; s: number; e: number }>;
  n: Array<{
    i: string;
    n?: string;
    l: number;
    a: number;
    j: number;
    cl: number;
    ps: number;
    sc?: 1;
    hp?: 1;
    cp?: number;
    bt?: CoupBribeTarget;
    ex?: 1;
  }>;
  b: Array<{
    i: string;
    d: string;
    t: string;
    c: number;
    m: string[];
    s: KnowledgeBookSource;
  }>;
  ld?: string[];
  dp?: string[];
  gj?: Array<{
    i: string;
    k: BiotechHelperMech;
    s: number;
    e: number;
    r: number;
    p?: 1;
  }>;
  hm?: Array<{
    i: string;
    k: BiotechHelperMech;
    g: number;
    c: number;
    a?: 0;
  }>;
  st: [number, number, number, number, number, number];
  ch?: string[];
}

export interface RenewLiveStewardMandateOptions {
  assignedBuildingCount?: number;
}

export interface RenewLiveStewardMandateResult {
  ok: boolean;
  reason?: 'steward_not_found' | 'insufficient_silver';
  stewardId: string;
  silverSpent: number;
  mandate: StewardMandate | null;
  evaluation: StewardMandateEvaluation | null;
  state: LiveNorlandCourtState;
}

export interface CounterLiveSchemerPlotOptions {
  method?: 'expose' | 'buy_off';
  silverGift?: number;
}

export interface CounterLiveSchemerPlotResult {
  ok: boolean;
  reason?: 'schemer_not_found' | 'not_scheming' | 'insufficient_silver';
  schemerId: string;
  method: 'expose' | 'buy_off';
  silverSpent: number;
  previousPlotProgress: number;
  remainingPlotProgress: number;
  noble: NoblePsycheState | null;
  state: LiveNorlandCourtState;
}

export interface TranscribeLiveKnowledgeBookOptions {
  scholarId?: string;
  paperWoodCost?: number;
  silverInkCost?: number;
}

export interface TranscribeLiveKnowledgeBookResult {
  ok: boolean;
  reason?: 'book_not_found' | 'scholar_not_master' | 'insufficient_resources';
  bookId: string;
  scholarId: string | null;
  woodSpent: number;
  silverSpent: number;
  copies: number;
  book: KnowledgeBook | null;
  state: LiveNorlandCourtState;
}

export interface GestateLiveHelperMechOptions {
  unlockedTechs?: UnlockedTechInput;
  hasMechGestator?: boolean;
}

export interface GestateLiveHelperMechResult {
  ok: boolean;
  reason?:
    | 'invalid_mech_type'
    | 'missing_mech_gestator'
    | 'missing_tech'
    | 'mech_cap_reached'
    | 'insufficient_resources';
  mechKind: BiotechHelperMech | null;
  steelSpent: number;
  componentSpent: number;
  job: MechGestationJob | null;
  state: LiveNorlandCourtState;
}

export interface LiveNorlandCourtSummary {
  day: number;
  activeMandateCount: number;
  expiredMandateCount: number;
  stewardEfficiencyBonusPct: number;
  nobleCount: number;
  activeSchemerCount: number;
  maxCoupPlotProgress: number;
  bookCount: number;
  atRiskBookCount: number;
  lostDoctrinesCount: number;
  gestatingMechCount: number;
  activeAgrihands: number;
  activeLifters: number;
  activeConstructoids: number;
  totalActiveMechs: number;
  mechPowerDrawW: number;
  gridPowered: boolean;
  headline: string;
}

function normalizeLiveHelperMechKind(
  input: LiveHelperMechTypeInput | string
): BiotechHelperMech | null {
  const key = String(input ?? '').trim().toLowerCase();
  if (key === 'agrihand') return 'agrihand';
  if (key === 'lifter') return 'lifter';
  if (key === 'constructoid') return 'constructoid';
  return null;
}

function cloneLiveNorlandCourtState(st: LiveNorlandCourtState): LiveNorlandCourtState {
  return {
    version: 1,
    day: st.day,
    seed: st.seed,
    mandates: st.mandates.map((m) => ({ ...m })),
    nobles: st.nobles.map((n) => ({ ...n })),
    books: st.books.map((b) => ({
      ...b,
      masteredByPawnIds: [...b.masteredByPawnIds],
    })),
    lostDoctrines: [...st.lostDoctrines],
    processedDeadPawnIds: [...st.processedDeadPawnIds],
    gestationJobs: st.gestationJobs.map((j) => ({ ...j })),
    helperMechs: st.helperMechs.map((h) => ({ ...h })),
    totalMandatesRenewed: st.totalMandatesRenewed,
    totalCoupsCountered: st.totalCoupsCountered,
    totalBooksTranscribed: st.totalBooksTranscribed,
    totalMechRawFoodHarvested: st.totalMechRawFoodHarvested,
    totalMechHaulTrips: st.totalMechHaulTrips,
    totalMechBuildWork: st.totalMechBuildWork,
    chronicle: [...st.chronicle],
  };
}

function encodeCompactNorlandCourtForSave(
  state: LiveNorlandCourtState,
  aggressivePrune = false
): CompactNorlandCourtSave {
  let maxChronicle = aggressivePrune ? 1 : 3;
  let maxDeadIds = aggressivePrune ? 4 : 8;
  let maxBooks = aggressivePrune ? 4 : 6;
  const byteBudget = aggressivePrune ? 1400 : NORLAND_COURT_COMPACT_MAX_BYTES;

  const buildPayload = (): CompactNorlandCourtSave => {
    const out: CompactNorlandCourtSave = {
      v: 1,
      d: Math.max(1, Math.floor(state.day || 1)),
      sd: Math.trunc(state.seed || 1),
      m: state.mandates.slice(-4).map((m) => ({
        i: String(m.stewardId).slice(0, 24),
        c: Math.max(0, Math.min(STEWARD_MAX_BUILDINGS, Math.round(m.assignedBuildingCount))),
        s: Math.max(1, Math.floor(m.issuedDay)),
        e: Math.max(1, Math.floor(m.expiresDay)),
      })),
      n: state.nobles.slice(-4).map((n, idx) => ({
        i: String(n.nobleId ?? `noble-${idx + 1}`).slice(0, 24),
        ...(n.name ? { n: String(n.name).slice(0, 22) } : {}),
        l: Math.max(0, Math.min(100, Math.round(n.loyalty))),
        a: Math.max(0, Math.min(100, Math.round(n.ambition))),
        j: Math.max(0, Math.min(100, Math.round(n.jealousy))),
        cl: Math.max(0, Math.min(14, Math.round(n.companionLongingDays))),
        ps: Math.max(0, Math.floor(n.personalSilver)),
        ...(n.isSchemer ? { sc: 1 as const } : {}),
        ...(n.hasPartner ? { hp: 1 as const } : {}),
        ...(n.coupPlotProgress ? { cp: Math.max(0, Math.min(100, Math.round(n.coupPlotProgress))) } : {}),
        ...(n.bribeTarget ? { bt: n.bribeTarget } : {}),
        ...(n.exposed ? { ex: 1 as const } : {}),
      })),
      b: state.books.slice(-maxBooks).map((b) => ({
        i: String(b.id).slice(0, 30),
        d: String(b.doctrineId).slice(0, 24),
        t: String(b.title).slice(0, 36),
        c: Math.max(0, Math.floor(b.copies)),
        m: b.masteredByPawnIds.slice(0, 4).map((id) => String(id).slice(0, 20)),
        s: b.source,
      })),
      st: [
        Math.max(0, Math.floor(state.totalMandatesRenewed)),
        Math.max(0, Math.floor(state.totalCoupsCountered)),
        Math.max(0, Math.floor(state.totalBooksTranscribed)),
        Math.max(0, Math.floor(state.totalMechRawFoodHarvested)),
        Math.max(0, Math.floor(state.totalMechHaulTrips)),
        Math.max(0, Math.floor(state.totalMechBuildWork)),
      ],
    };

    const lost = Array.from(new Set(state.lostDoctrines)).slice(-6).map((d) => String(d).slice(0, 24));
    if (lost.length > 0) out.ld = lost;

    const deadIds = Array.from(new Set(state.processedDeadPawnIds))
      .slice(-maxDeadIds)
      .map((id) => String(id).slice(0, 24));
    if (deadIds.length > 0) out.dp = deadIds;

    if (state.gestationJobs.length > 0) {
      out.gj = state.gestationJobs.slice(-MAX_COLONY_HELPER_MECHS).map((job) => ({
        i: String(job.id).slice(0, 28),
        k: job.mechKind,
        s: Math.round(job.startedDay * 100) / 100,
        e: Math.round(job.daysElapsed * 100) / 100,
        r: Math.round(job.daysRequired * 100) / 100,
        ...(job.pausedNoPower ? { p: 1 as const } : {}),
      }));
    }

    if (state.helperMechs.length > 0) {
      out.hm = state.helperMechs.slice(-MAX_COLONY_HELPER_MECHS).map((m) => ({
        i: String(m.id).slice(0, 28),
        k: m.kind,
        g: Math.round(m.gestatedDay * 100) / 100,
        c: Math.max(0, Math.min(100, Math.round(m.chargePct))),
        ...(m.active === false ? { a: 0 as const } : {}),
      }));
    }

    if (maxChronicle > 0 && state.chronicle.length > 0) {
      out.ch = state.chronicle.slice(-maxChronicle).map((line) => String(line).slice(0, 96));
    }

    return out;
  };

  const encoder = new TextEncoder();
  let compact = buildPayload();
  while (
    encoder.encode(JSON.stringify(compact)).length > byteBudget &&
    (maxChronicle > 0 || maxDeadIds > 2 || maxBooks > 2)
  ) {
    if (maxChronicle > 0) maxChronicle -= 1;
    else if (maxDeadIds > 2) maxDeadIds -= 1;
    else if (maxBooks > 2) maxBooks -= 1;
    compact = buildPayload();
  }

  return compact;
}

function decodeCompactNorlandCourtSave(
  raw: CompactNorlandCourtSave
): LiveNorlandCourtState {
  const st = Array.isArray(raw.st) ? raw.st : [0, 0, 0, 0, 0, 0];
  return {
    version: 1,
    day: Math.max(1, Math.floor(raw.d ?? 1)),
    seed: Math.trunc(raw.sd ?? 1),
    mandates: Array.isArray(raw.m)
      ? raw.m.map((m) => ({
          stewardId: String(m.i),
          assignedBuildingCount: Math.max(0, Math.min(STEWARD_MAX_BUILDINGS, Math.round(m.c))),
          issuedDay: Math.max(1, Math.floor(m.s)),
          expiresDay: Math.max(1, Math.floor(m.e)),
        }))
      : [],
    nobles: Array.isArray(raw.n)
      ? raw.n.map((n) => ({
          nobleId: String(n.i),
          ...(n.n ? { name: String(n.n) } : {}),
          loyalty: Math.max(0, Math.min(100, Math.round(n.l))),
          ambition: Math.max(0, Math.min(100, Math.round(n.a))),
          jealousy: Math.max(0, Math.min(100, Math.round(n.j))),
          companionLongingDays: Math.max(0, Math.min(14, Math.round(n.cl))),
          personalSilver: Math.max(0, Math.floor(n.ps)),
          isSchemer: n.sc === 1,
          ...(n.hp === 1 ? { hasPartner: true } : {}),
          ...(typeof n.cp === 'number' ? { coupPlotProgress: Math.max(0, Math.min(100, Math.round(n.cp))) } : {}),
          ...(n.bt ? { bribeTarget: n.bt } : {}),
          ...(n.ex === 1 ? { exposed: true } : {}),
        }))
      : [],
    books: Array.isArray(raw.b)
      ? raw.b.map((b) => ({
          id: String(b.i),
          doctrineId: String(b.d),
          title: String(b.t),
          copies: Math.max(0, Math.floor(b.c)),
          masteredByPawnIds: Array.isArray(b.m) ? b.m.map((id) => String(id)) : [],
          source: b.s,
        }))
      : [],
    lostDoctrines: Array.isArray(raw.ld) ? raw.ld.map((d) => String(d)) : [],
    processedDeadPawnIds: Array.isArray(raw.dp) ? raw.dp.map((id) => String(id)) : [],
    gestationJobs: Array.isArray(raw.gj)
      ? raw.gj.map((j) => ({
          id: String(j.i),
          mechKind: j.k,
          station: 'mech_gestator' as const,
          startedDay: Number(j.s) || 1,
          daysElapsed: Number(j.e) || 0,
          daysRequired: Number(j.r) || BIOTECH_MECH_SPECS[j.k].gestationDays,
          powerDrawW: BIOTECH_MECH_SPECS[j.k].gestatorPowerDrawW,
          pausedNoPower: j.p === 1,
        }))
      : [],
    helperMechs: Array.isArray(raw.hm)
      ? raw.hm.map((h) => ({
          id: String(h.i),
          kind: h.k,
          gestatedDay: Number(h.g) || 1,
          chargePct: Math.max(0, Math.min(100, Math.round(h.c ?? 100))),
          active: h.a !== 0,
        }))
      : [],
    totalMandatesRenewed: Math.max(0, Math.floor(st[0] ?? 0)),
    totalCoupsCountered: Math.max(0, Math.floor(st[1] ?? 0)),
    totalBooksTranscribed: Math.max(0, Math.floor(st[2] ?? 0)),
    totalMechRawFoodHarvested: Math.max(0, Math.floor(st[3] ?? 0)),
    totalMechHaulTrips: Math.max(0, Math.floor(st[4] ?? 0)),
    totalMechBuildWork: Math.max(0, Math.floor(st[5] ?? 0)),
    chronicle: Array.isArray(raw.ch) ? raw.ch.map((line) => String(line)) : [],
  };
}

function buildInitialLiveNorlandCourtState(s: GameState): LiveNorlandCourtState {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const seed = deriveWorldSeed(s);
  const living = s.pawns
    .filter((p) => p.faction === 'colony' && !p.dead)
    .slice()
    .sort((a, b) => {
      const aMayor = a.id === s.mayorId || a.isMayor ? 1 : 0;
      const bMayor = b.id === s.mayorId || b.isMayor ? 1 : 0;
      if (aMayor !== bMayor) return bMayor - aMayor;
      const aInt = a.skills?.intellectual ?? 0;
      const bInt = b.skills?.intellectual ?? 0;
      if (aInt !== bInt) return bInt - aInt;
      return a.id.localeCompare(b.id);
    });

  const idx = getColonyIndex(s);
  const totalStructures = Object.values(idx.structureCounts ?? {}).reduce(
    (sum, n) => sum + (typeof n === 'number' ? n : 0),
    0
  );
  const assignedBuildings = Math.max(2, Math.min(STEWARD_MAX_BUILDINGS, totalStructures || 4));

  const stewardPawn = living[0];
  const stewardId = stewardPawn?.id ?? 'steward-1';
  const mandates: StewardMandate[] = [
    issueStewardMandate(stewardId, assignedBuildings, day),
  ];

  const nobles: NoblePsycheState[] = [];
  if (living.length > 0) {
    const presets = [
      { loyalty: 74, ambition: 46, jealousy: 16, personalSilver: 55 },
      { loyalty: 56, ambition: 62, jealousy: 32, personalSilver: 50 },
      { loyalty: 66, ambition: 42, jealousy: 20, personalSilver: 40 },
    ];
    for (let i = 0; i < Math.min(3, living.length); i++) {
      const p = living[i];
      const preset = presets[i] ?? presets[2];
      nobles.push({
        nobleId: p.id,
        name: p.name,
        loyalty: preset.loyalty,
        ambition: preset.ambition,
        jealousy: preset.jealousy,
        companionLongingDays: 0,
        personalSilver: preset.personalSilver,
        isSchemer: false,
        hasPartner: Boolean((p as unknown as { spouseId?: string }).spouseId),
        coupPlotProgress: 0,
      });
    }
  } else {
    nobles.push({
      nobleId: 'steward-1',
      name: 'Colony Steward',
      loyalty: 74,
      ambition: 46,
      jealousy: 16,
      companionLongingDays: 0,
      personalSilver: 55,
      isSchemer: false,
      coupPlotProgress: 0,
    });
  }

  // Pick highest-intellectual living scholar to hold initial Knowledge Book mastery
  const scholar = living
    .slice()
    .sort((a, b) => (b.skills?.intellectual ?? 0) - (a.skills?.intellectual ?? 0) || a.id.localeCompare(b.id))[0];
  const scholarId = scholar?.id ?? stewardId;

  const books: KnowledgeBook[] = [
    {
      id: 'book-frontier-agronomy',
      doctrineId: 'deep_agronomy',
      title: 'Almanac of Deep Agronomy',
      copies: 1,
      masteredByPawnIds: [scholarId],
      source: 'caravan',
    },
    {
      id: 'book-bastion-masonry',
      doctrineId: 'high_masonry',
      title: 'Treatise on Bastion Masonry',
      copies: 1,
      masteredByPawnIds: [scholarId],
      source: 'vault',
    },
  ];

  return {
    version: 1,
    day,
    seed,
    mandates,
    nobles,
    books,
    lostDoctrines: [],
    processedDeadPawnIds: [],
    gestationJobs: [],
    helperMechs: [],
    totalMandatesRenewed: 0,
    totalCoupsCountered: 0,
    totalBooksTranscribed: 0,
    totalMechRawFoodHarvested: 0,
    totalMechHaulTrips: 0,
    totalMechBuildWork: 0,
    chronicle: [
      `Day ${day}: Noble Court convened (${mandates.length} active 3-day Steward mandate, ${books.length} archive books).`,
    ],
  };
}

function recordNorlandCourtThoughtAndChronicle(
  s: GameState,
  opts: {
    title: string;
    headline: string;
    newsCategory: NewsCategory;
    plan: string;
    aiCategory: AiThoughtCategory;
    actorId: string;
    actorName: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Number.isFinite(s.hour) ? Math.floor(s.hour) : 12;
  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: opts.actorId,
    actorName: opts.actorName,
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: opts.situation,
    optionsConsidered: [
      { label: opts.decision, score: 88, chosen: true },
      {
        label: 'Leave court mandates, archive books, and mech bay unmanaged',
        score: 34,
        rejectedReason: 'Expired mandates, uncountered schemers, and unbacked books risk coup or doctrine loss',
      },
    ],
    decision: opts.decision,
    actionTaken: opts.headline,
    outcome: opts.outcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  const mayor = resolveCurrentMayor(s);
  const peerId = mayor.id && mayor.id !== opts.actorId ? mayor.id : 'colony_quartermaster';
  const peerName = mayor.name && mayor.name !== opts.actorName ? mayor.name : 'Colony Quartermaster';
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: opts.actorId,
    speakerName: opts.actorName,
    speakerRole: 'Court Chancellor',
    targetName: peerName,
    intent: 'report',
    message: opts.headline,
    linkedDecisionId,
  });
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: peerId,
    speakerName: peerName,
    speakerRole: 'Leader AI',
    targetName: opts.actorName,
    intent: 'approval',
    message: opts.outcome,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);
  announceWave32Chronicle(s, opts.title, opts.headline, opts.newsCategory, opts.plan);
}

/**
 * Pure read-only accessor for Wave 39 Live Norland Court (Noble Stewards,
 * Schemer intrigue, Physical Knowledge Books) & Biotech Helper Mechs state.
 * Never mutates `s` or creates `livingExpansion` on Day 1-9 saves.
 */
export function getLiveNorlandCourtState(s: GameState): LiveNorlandCourtState {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.livingExpansion?.norlandCourt ?? aug.wave39NorlandCourt;

  if (cache.norlandCourt && cache.norlandCourtSourceRef === persisted) {
    return cache.norlandCourt;
  }

  const hydrated =
    persisted && typeof persisted === 'object' && persisted.v === NORLAND_COURT_SAVE_VERSION
      ? decodeCompactNorlandCourtSave(persisted)
      : buildInitialLiveNorlandCourtState(s);

  cache.norlandCourt = hydrated;
  cache.norlandCourtSourceRef = persisted;
  return hydrated;
}

/**
 * Persists `LiveNorlandCourtState` compactly (< 2.5 KB) under
 * `livingExpansion.norlandCourt` (and `wave39NorlandCourt` save mirror for
 * lossless `storage.ts` round-trips).
 */
export function setLiveNorlandCourtState(
  s: GameState,
  next: LiveNorlandCourtState
): LiveNorlandCourtState {
  const aug = s as BridgeAugmentedState;
  const exp = ensureLivingExpansionStorage(s);
  const cache = getExpansionCache(s);
  const compact = encodeCompactNorlandCourtForSave(next, false);
  exp.norlandCourt = compact;
  aug.wave39NorlandCourt = compact;
  cache.norlandCourt = next;
  cache.norlandCourtSourceRef = compact;
  return next;
}

/**
 * Paid zero-freebie wrapper: renews (or issues) a Noble Steward's 3-day mandate
 * for real colony Silver (`LIVE_STEWARD_MANDATE_RENEWAL_SILVER_COST = 15`).
 */
export function renewLiveStewardMandate(
  s: GameState,
  stewardId: string,
  options?: RenewLiveStewardMandateOptions
): RenewLiveStewardMandateResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const st = cloneLiveNorlandCourtState(getLiveNorlandCourtState(s));
  const existingIdx = st.mandates.findIndex((m) => m.stewardId === stewardId);
  const matchingPawn = s.pawns.find((p) => p.id === stewardId && p.faction === 'colony' && !p.dead);
  const matchingNoble = st.nobles.find((n) => n.nobleId === stewardId);

  if (existingIdx < 0 && !matchingPawn && !matchingNoble) {
    return {
      ok: false,
      reason: 'steward_not_found',
      stewardId,
      silverSpent: 0,
      mandate: null,
      evaluation: null,
      state: getLiveNorlandCourtState(s),
    };
  }

  const silverAvailable = Math.max(0, Math.floor(s.resources.silver ?? 0));
  if (silverAvailable < LIVE_STEWARD_MANDATE_RENEWAL_SILVER_COST) {
    return {
      ok: false,
      reason: 'insufficient_silver',
      stewardId,
      silverSpent: 0,
      mandate: existingIdx >= 0 ? st.mandates[existingIdx] : null,
      evaluation: existingIdx >= 0 ? evaluateStewardMandate(st.mandates[existingIdx], day) : null,
      state: getLiveNorlandCourtState(s),
    };
  }

  s.resources.silver = silverAvailable - LIVE_STEWARD_MANDATE_RENEWAL_SILVER_COST;
  const defaultBuildings = Math.max(
    2,
    Math.min(
      STEWARD_MAX_BUILDINGS,
      options?.assignedBuildingCount ??
        (existingIdx >= 0 ? st.mandates[existingIdx].assignedBuildingCount : 4)
    )
  );
  const nextMandate =
    existingIdx >= 0
      ? renewStewardMandate(st.mandates[existingIdx], day, options?.assignedBuildingCount)
      : issueStewardMandate(stewardId, defaultBuildings, day);

  if (existingIdx >= 0) {
    st.mandates[existingIdx] = nextMandate;
  } else {
    st.mandates.push(nextMandate);
  }

  if (matchingNoble) {
    matchingNoble.loyalty = Math.min(100, matchingNoble.loyalty + 4);
  }
  st.totalMandatesRenewed += 1;
  st.day = Math.max(st.day, day);

  const stewardName = matchingPawn?.name ?? matchingNoble?.name ?? stewardId;
  const headline = `Renewed ${stewardName}'s ${STEWARD_MANDATE_DURATION_DAYS}-day Steward Mandate (${nextMandate.assignedBuildingCount} buildings, +${Math.round(STEWARD_EFFICIENCY_BONUS * 100)}% output until Day ${nextMandate.expiresDay}) for ${LIVE_STEWARD_MANDATE_RENEWAL_SILVER_COST} Silver.`;
  st.chronicle = [...st.chronicle.slice(-5), headline];
  setLiveNorlandCourtState(s, st);

  recordNorlandCourtThoughtAndChronicle(s, {
    title: `Steward Mandate Renewed: ${stewardName}`,
    headline,
    newsCategory: 'house',
    plan: `norland_mandate_${stewardId}_d${day}`,
    aiCategory: 'economy',
    actorId: 'norland_court_chancellor',
    actorName: resolveCurrentMayor(s).name ?? 'Court Chancellor',
    situation: `${stewardName} required renewed 3-day authority over ${nextMandate.assignedBuildingCount} colony workshops.`,
    decision: `Pay ${LIVE_STEWARD_MANDATE_RENEWAL_SILVER_COST} Silver to renew 3-day Steward Mandate`,
    outcome: `Workshop efficiency boosted +${Math.round(STEWARD_EFFICIENCY_BONUS * 100)}% through Day ${nextMandate.expiresDay}.`,
  });

  return {
    ok: true,
    stewardId,
    silverSpent: LIVE_STEWARD_MANDATE_RENEWAL_SILVER_COST,
    mandate: nextMandate,
    evaluation: evaluateStewardMandate(nextMandate, day),
    state: st,
  };
}

/**
 * Paid zero-freebie wrapper: counters an active Noble Schemer's coup plot via
 * paid counter-intelligence exposure (`25 Silver`) or real treasury buy-off (`40 Silver`).
 */
export function counterLiveSchemerPlot(
  s: GameState,
  schemerId: string,
  options?: CounterLiveSchemerPlotOptions
): CounterLiveSchemerPlotResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const method: 'expose' | 'buy_off' = options?.method === 'buy_off' ? 'buy_off' : 'expose';
  const st = cloneLiveNorlandCourtState(getLiveNorlandCourtState(s));
  const noble = st.nobles.find((n) => n.nobleId === schemerId);

  if (!noble) {
    return {
      ok: false,
      reason: 'schemer_not_found',
      schemerId,
      method,
      silverSpent: 0,
      previousPlotProgress: 0,
      remainingPlotProgress: 0,
      noble: null,
      state: getLiveNorlandCourtState(s),
    };
  }

  const prevPlot = noble.coupPlotProgress ?? 0;
  const isActivePlot =
    noble.isSchemer ||
    prevPlot > 0 ||
    (!noble.exposed && noble.loyalty < SCHEMER_MAX_LOYALTY && noble.ambition >= SCHEMER_MIN_AMBITION);
  if (!isActivePlot) {
    return {
      ok: false,
      reason: 'not_scheming',
      schemerId,
      method,
      silverSpent: 0,
      previousPlotProgress: prevPlot,
      remainingPlotProgress: prevPlot,
      noble,
      state: getLiveNorlandCourtState(s),
    };
  }

  const silverAvailable = Math.max(0, Math.floor(s.resources.silver ?? 0));
  const displayName = noble.name ?? schemerId;

  if (method === 'buy_off') {
    const gift = Math.max(
      SCHEMER_BRIBE_SILVER_COST,
      Math.floor(options?.silverGift ?? SCHEMER_BRIBE_SILVER_COST)
    );
    const treasury = { silver: silverAvailable };
    const buyRes = buyOffSchemer(noble, treasury, gift);
    if (!buyRes.ok) {
      return {
        ok: false,
        reason: 'insufficient_silver',
        schemerId,
        method,
        silverSpent: 0,
        previousPlotProgress: prevPlot,
        remainingPlotProgress: prevPlot,
        noble,
        state: getLiveNorlandCourtState(s),
      };
    }
    s.resources.silver = treasury.silver;
    st.totalCoupsCountered += 1;
    st.day = Math.max(st.day, day);
    const headline = `Bought off schemer ${displayName} with ${buyRes.silverSpent} Silver (loyalty ${buyRes.loyalty}, coup plot ${prevPlot}% -> ${buyRes.coupPlotProgress}%).`;
    st.chronicle = [...st.chronicle.slice(-5), headline];
    setLiveNorlandCourtState(s, st);

    recordNorlandCourtThoughtAndChronicle(s, {
      title: `Court Plot Defused: ${displayName}`,
      headline,
      newsCategory: 'house',
      plan: `norland_counter_${schemerId}_d${day}`,
      aiCategory: 'diplomacy',
      actorId: 'norland_court_chancellor',
      actorName: resolveCurrentMayor(s).name ?? 'Court Chancellor',
      situation: `${displayName} was bribing court factions (coup plot ${prevPlot}%).`,
      decision: `Disburse ${buyRes.silverSpent} treasury Silver to pacify ${displayName}`,
      outcome: `Plot dropped to ${buyRes.coupPlotProgress}% and loyalty rose to ${buyRes.loyalty}.`,
    });

    return {
      ok: true,
      schemerId,
      method,
      silverSpent: buyRes.silverSpent,
      previousPlotProgress: prevPlot,
      remainingPlotProgress: buyRes.coupPlotProgress,
      noble,
      state: st,
    };
  }

  // Default: paid counter-intelligence sting to expose the plot cleanly
  if (silverAvailable < LIVE_COUNTER_PLOT_SILVER_COST) {
    return {
      ok: false,
      reason: 'insufficient_silver',
      schemerId,
      method,
      silverSpent: 0,
      previousPlotProgress: prevPlot,
      remainingPlotProgress: prevPlot,
      noble,
      state: getLiveNorlandCourtState(s),
    };
  }

  s.resources.silver = silverAvailable - LIVE_COUNTER_PLOT_SILVER_COST;
  const exposeRes = exposeSchemerPlot(noble);
  st.totalCoupsCountered += 1;
  st.day = Math.max(st.day, day);

  const headline = `Court watch spent ${LIVE_COUNTER_PLOT_SILVER_COST} Silver to expose ${displayName}'s coup plot (${exposeRes.previousPlotProgress}% -> 0%).`;
  st.chronicle = [...st.chronicle.slice(-5), headline];
  setLiveNorlandCourtState(s, st);

  recordNorlandCourtThoughtAndChronicle(s, {
    title: `Schemer Exposed: ${displayName}`,
    headline,
    newsCategory: 'ring',
    plan: `norland_expose_${schemerId}_d${day}`,
    aiCategory: 'defense',
    actorId: 'norland_court_chancellor',
    actorName: resolveCurrentMayor(s).name ?? 'Court Chancellor',
    situation: `${displayName} was plotting a court coup (progress ${exposeRes.previousPlotProgress}%).`,
    decision: `Fund ${LIVE_COUNTER_PLOT_SILVER_COST} Silver counter-intelligence sting to expose ${displayName}`,
    outcome: `Schemer exposed and coup plot neutralized to 0%.`,
  });

  return {
    ok: true,
    schemerId,
    method,
    silverSpent: LIVE_COUNTER_PLOT_SILVER_COST,
    previousPlotProgress: exposeRes.previousPlotProgress,
    remainingPlotProgress: 0,
    noble,
    state: st,
  };
}

/**
 * Paid zero-freebie wrapper: a living master scholar spends real Wood + Silver
 * to transcribe a physical backup copy of a Knowledge Book (`copies += 1`),
 * protecting the colony against sole-master mortal knowledge loss.
 */
export function transcribeLiveKnowledgeBook(
  s: GameState,
  bookId: string,
  options?: TranscribeLiveKnowledgeBookOptions
): TranscribeLiveKnowledgeBookResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const st = cloneLiveNorlandCourtState(getLiveNorlandCourtState(s));
  const book = st.books.find((b) => b.id === bookId);

  if (!book) {
    return {
      ok: false,
      reason: 'book_not_found',
      bookId,
      scholarId: null,
      woodSpent: 0,
      silverSpent: 0,
      copies: 0,
      book: null,
      state: getLiveNorlandCourtState(s),
    };
  }

  const deadSet = new Set(s.pawns.filter((p) => p.dead).map((p) => p.id));
  let scholarId: string | null = null;
  if (options?.scholarId) {
    scholarId = deadSet.has(options.scholarId) ? null : options.scholarId;
  } else {
    scholarId = book.masteredByPawnIds.find((id) => !deadSet.has(id)) ?? null;
  }

  if (!scholarId) {
    return {
      ok: false,
      reason: 'scholar_not_master',
      bookId,
      scholarId: null,
      woodSpent: 0,
      silverSpent: 0,
      copies: book.copies,
      book,
      state: getLiveNorlandCourtState(s),
    };
  }

  const woodCost = Math.max(1, Math.round(options?.paperWoodCost ?? LIVE_BOOK_TRANSCRIBE_WOOD_COST));
  const silverCost = Math.max(
    1,
    Math.round(options?.silverInkCost ?? LIVE_BOOK_TRANSCRIBE_SILVER_COST)
  );
  const pool = {
    wood: Math.max(0, Math.floor(s.resources.wood ?? 0)),
    silver: Math.max(0, Math.floor(s.resources.silver ?? 0)),
  };

  const res = transcribeKnowledgeBook(book, scholarId, woodCost, pool, silverCost);
  if (!res.ok) {
    return {
      ok: false,
      reason: res.reason,
      bookId,
      scholarId,
      woodSpent: 0,
      silverSpent: 0,
      copies: book.copies,
      book,
      state: getLiveNorlandCourtState(s),
    };
  }

  s.resources.wood = pool.wood;
  s.resources.silver = pool.silver;
  st.totalBooksTranscribed += 1;
  st.day = Math.max(st.day, day);

  const scholarName = s.pawns.find((p) => p.id === scholarId)?.name ?? scholarId;
  const headline = `${scholarName} transcribed a backup copy of "${book.title}" (${res.woodSpent} Wood, ${res.silverSpent} Silver; copies: ${res.copies}).`;
  st.chronicle = [...st.chronicle.slice(-5), headline];
  setLiveNorlandCourtState(s, st);

  recordNorlandCourtThoughtAndChronicle(s, {
    title: `Knowledge Book Transcribed: ${book.title}`,
    headline,
    newsCategory: 'house',
    plan: `norland_book_${book.id}_d${day}`,
    aiCategory: 'research',
    actorId: 'norland_court_chancellor',
    actorName: scholarName,
    situation: `"${book.title}" needed a physical backup volume to guard against mortal knowledge loss.`,
    decision: `Spend ${res.woodSpent} Wood and ${res.silverSpent} Silver to transcribe "${book.title}"`,
    outcome: `Archive now holds ${res.copies} physical copies of "${book.title}".`,
  });

  return {
    ok: true,
    bookId,
    scholarId,
    woodSpent: res.woodSpent,
    silverSpent: res.silverSpent,
    copies: res.copies,
    book,
    state: st,
  };
}

/**
 * Paid zero-freebie wrapper: starts multi-day gestation of a Biotech Helper Mech
 * (`Agrihand`, `Lifter`, or `Constructoid`) with real Steel (`55`) and Component (`4`)
 * debits, deep-tech gating (`biotech_gestation` / `mechanized_farming` + `electricity`),
 * and the colony-wide hard cap (`6` helper mechs).
 */
export function gestateLiveHelperMech(
  s: GameState,
  mechType: LiveHelperMechTypeInput,
  options?: GestateLiveHelperMechOptions
): GestateLiveHelperMechResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const mechKind = normalizeLiveHelperMechKind(mechType);
  if (!mechKind) {
    return {
      ok: false,
      reason: 'invalid_mech_type',
      mechKind: null,
      steelSpent: 0,
      componentSpent: 0,
      job: null,
      state: getLiveNorlandCourtState(s),
    };
  }

  const st = cloneLiveNorlandCourtState(getLiveNorlandCourtState(s));
  const unlockedSet = collectLiveUnlockedTechs(s, options?.unlockedTechs);
  if (unlockedSet.has('biotech_gestation')) {
    unlockedSet.add('biotech_mechs');
    unlockedSet.add('electricity');
  }

  const idx = getColonyIndex(s);
  const hasGestatorBay =
    options?.hasMechGestator !== undefined
      ? options.hasMechGestator
      : (idx.structureCounts.research_bench ?? 0) > 0 ||
        (idx.structureCounts.fabrication_bench ?? 0) > 0 ||
        (idx.structureCounts.machining_table ?? 0) > 0;

  const res = startMechGestation({
    mechKind,
    hasMechGestator: hasGestatorBay,
    resources: {
      wood: s.resources.wood ?? 0,
      stone: s.resources.stone ?? 0,
      steel: s.resources.steel ?? 0,
      component: s.resources.component ?? 0,
    },
    unlockedTech: Array.from(unlockedSet),
    existingMechs: st.helperMechs,
    activeJobs: st.gestationJobs,
    currentDay: day,
    nextSequenceId: st.helperMechs.length + st.gestationJobs.length + 1,
  });

  if (!res.ok || !res.job) {
    return {
      ok: false,
      reason: res.reason ?? 'insufficient_resources',
      mechKind,
      steelSpent: 0,
      componentSpent: 0,
      job: null,
      state: getLiveNorlandCourtState(s),
    };
  }

  s.resources.steel = res.remainingResources.steel;
  s.resources.component = res.remainingResources.component;
  st.gestationJobs.push(res.job);
  st.day = Math.max(st.day, day);

  const spec = BIOTECH_MECH_SPECS[mechKind];
  const headline = `Started gestating ${spec.name} (${res.debitedCost.steel} Steel, ${res.debitedCost.component} Components; ready in ${spec.gestationDays}d at ${spec.gestatorPowerDrawW}W).`;
  st.chronicle = [...st.chronicle.slice(-5), headline];
  setLiveNorlandCourtState(s, st);

  recordNorlandCourtThoughtAndChronicle(s, {
    title: `Biotech Mech Gestation: ${spec.name}`,
    headline,
    newsCategory: 'house',
    plan: `norland_mech_gestate_${res.job.id}`,
    aiCategory: 'building',
    actorId: 'norland_court_chancellor',
    actorName: resolveCurrentMayor(s).name ?? 'Colony Mechanitor',
    situation: `Colony committed ${res.debitedCost.steel} Steel and ${res.debitedCost.component} Components to expand helper mech labor.`,
    decision: `Gestate ${spec.name} (${st.helperMechs.length + st.gestationJobs.length}/${MAX_COLONY_HELPER_MECHS} mech cap)`,
    outcome: spec.role,
  });

  return {
    ok: true,
    mechKind,
    steelSpent: res.debitedCost.steel,
    componentSpent: res.debitedCost.component,
    job: res.job,
    state: st,
  };
}

/**
 * Pure read-only summary of Wave 39 Live Norland Court & Biotech Helper Mechs.
 */
export function getLiveNorlandCourtSummary(s: GameState): LiveNorlandCourtSummary {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const st = getLiveNorlandCourtState(s);
  const gridPowered = getColonyPower(s).powered;

  let activeMandateCount = 0;
  let expiredMandateCount = 0;
  let totalEffBonus = 0;
  for (const m of st.mandates) {
    const ev = evaluateStewardMandate(m, day);
    if (ev.active) {
      activeMandateCount += 1;
      totalEffBonus += ev.efficiencyBonus;
    } else if (ev.expired) {
      expiredMandateCount += 1;
    }
  }

  let activeSchemerCount = 0;
  let maxCoupPlotProgress = 0;
  for (const n of st.nobles) {
    if (n.isSchemer && !n.exposed) activeSchemerCount += 1;
    if ((n.coupPlotProgress ?? 0) > maxCoupPlotProgress) {
      maxCoupPlotProgress = n.coupPlotProgress ?? 0;
    }
  }

  const atRiskBookCount = st.books.filter(
    (b) => b.copies <= 0 && b.masteredByPawnIds.length <= 1
  ).length;

  const mechOut = getMechanizedFarmingOutput(
    [],
    st.helperMechs,
    gridPowered,
    s.resources.chemfuel ?? 0
  );
  const gestatingPowerW = gridPowered
    ? st.gestationJobs.reduce((sum, j) => sum + j.powerDrawW, 0)
    : 0;
  const totalActiveMechs =
    mechOut.activeAgrihands + mechOut.activeLifters + mechOut.activeConstructoids;

  const headline = `Court: ${activeMandateCount} active mandate${activeMandateCount === 1 ? '' : 's'}, ${activeSchemerCount} schemer${activeSchemerCount === 1 ? '' : 's'} (max plot ${maxCoupPlotProgress}%), ${st.books.length} books (${st.lostDoctrines.length} lost) · Mechs: ${totalActiveMechs} active (${mechOut.activeAgrihands} Agrihand, ${mechOut.activeLifters} Lifter, ${mechOut.activeConstructoids} Constructoid), ${st.gestationJobs.length} gestating.`;

  return {
    day: st.day,
    activeMandateCount,
    expiredMandateCount,
    stewardEfficiencyBonusPct: Math.round(totalEffBonus * 100),
    nobleCount: st.nobles.length,
    activeSchemerCount,
    maxCoupPlotProgress,
    bookCount: st.books.length,
    atRiskBookCount,
    lostDoctrinesCount: st.lostDoctrines.length,
    gestatingMechCount: st.gestationJobs.length,
    activeAgrihands: mechOut.activeAgrihands,
    activeLifters: mechOut.activeLifters,
    activeConstructoids: mechOut.activeConstructoids,
    totalActiveMechs,
    mechPowerDrawW: mechOut.totalPowerDrawW + gestatingPowerW,
    gridPowered,
    headline,
  };
}

function applyLiveHelperMechLaborBonuses(
  s: GameState,
  mechs: readonly ActiveHelperMech[],
  stepDays: number,
  gridPowered: boolean
): LiveMechLaborReport {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const out = getMechanizedFarmingOutput(
    [],
    mechs,
    gridPowered,
    s.resources.chemfuel ?? 0
  );

  if (!gridPowered || stepDays <= 0) {
    return {
      day,
      powered: gridPowered,
      activeAgrihands: 0,
      activeLifters: 0,
      activeConstructoids: 0,
      rawFoodHarvested: 0,
      haulTrips: 0,
      groundItemsHauled: 0,
      structuresRepaired: 0,
      buildWorkApplied: 0,
      powerDrawW: out.totalPowerDrawW,
    };
  }

  let rawFoodHarvested = 0;
  if (out.activeAgrihands > 0) {
    // Advance growing crops deterministically and credit autonomous Agrihand harvest yield
    const cropBoost = Math.min(0.35, 0.08 * out.activeAgrihands * stepDays);
    for (let y = 0; y < s.height; y++) {
      const row = s.tiles[y];
      if (!row) continue;
      for (let x = 0; x < s.width; x++) {
        const t = row[x];
        if (t?.crop && t.cropGrowth > 0 && t.cropGrowth < 1) {
          t.cropGrowth = Math.min(1, Math.round((t.cropGrowth + cropBoost) * 1000) / 1000);
        }
      }
    }
    rawFoodHarvested = Math.min(30, out.activeAgrihands * 3 * stepDays);
    s.resources.raw_food = (s.resources.raw_food ?? 0) + rawFoodHarvested;
  }

  let groundItemsHauled = 0;
  const haulTrips = out.lifterHaulTripsPerDay * stepDays;
  if (out.activeLifters > 0) {
    // Sweep loose ground items into stockpiles deterministically
    const maxItemsToHaul = out.activeLifters * 2 * stepDays;
    if (Array.isArray(s.groundItems) && s.groundItems.length > 0) {
      const remaining: typeof s.groundItems = [];
      for (const item of s.groundItems) {
        if (
          groundItemsHauled < maxItemsToHaul &&
          item &&
          typeof item.amount === 'number' &&
          item.amount > 0 &&
          typeof item.type === 'string' &&
          item.type in s.resources
        ) {
          const resKey = item.type as keyof typeof s.resources;
          const currentVal = s.resources[resKey];
          if (typeof currentVal === 'number') {
            (s.resources as unknown as Record<string, number>)[resKey] =
              currentVal + item.amount;
            groundItemsHauled += 1;
            continue;
          }
        }
        remaining.push(item);
      }
      s.groundItems = remaining;
    }
  }

  let structuresRepaired = 0;
  let buildWorkApplied = 0;
  if (out.activeConstructoids > 0) {
    let repairBudget = out.constructoidWorkPerDay * stepDays;
    for (let y = 0; y < s.height && repairBudget > 0; y++) {
      const row = s.tiles[y];
      if (!row) continue;
      for (let x = 0; x < s.width && repairBudget > 0; x++) {
        const stObj = row[x]?.structure;
        if (stObj && stObj.hp > 0 && stObj.hp < stObj.maxHp) {
          const heal = Math.min(repairBudget, stObj.maxHp - stObj.hp);
          stObj.hp = Math.min(stObj.maxHp, stObj.hp + heal);
          repairBudget -= heal;
          buildWorkApplied += heal;
          structuresRepaired += 1;
        }
      }
    }
  }

  return {
    day,
    powered: true,
    activeAgrihands: out.activeAgrihands,
    activeLifters: out.activeLifters,
    activeConstructoids: out.activeConstructoids,
    rawFoodHarvested,
    haulTrips,
    groundItemsHauled,
    structuresRepaired,
    buildWorkApplied,
    powerDrawW: out.totalPowerDrawW,
  };
}

function stepLiveWave39NorlandCourtDaily(s: GameState): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const isPersisted = Boolean(aug.livingExpansion?.norlandCourt || aug.wave39NorlandCourt);

  // Strictly lazy-initialize on Day 10+ (or when explicitly activated via wrappers);
  // Day 1-9 saves & tests stay 100% untouched.
  if (day < NORLAND_COURT_START_DAY && !isPersisted) {
    return;
  }

  let st = getLiveNorlandCourtState(s);

  // First-time lazy initialization on Day 10+
  if (!isPersisted) {
    st = { ...cloneLiveNorlandCourtState(st), day };
    setLiveNorlandCourtState(s, st);
    const summary = getLiveNorlandCourtSummary(s);
    recordNorlandCourtThoughtAndChronicle(s, {
      title: 'Norland Court & Mech Bay Chartered',
      headline: `Day ${day}: ${summary.headline}`,
      newsCategory: 'house',
      plan: 'norland_court_init',
      aiCategory: 'diplomacy',
      actorId: 'norland_court_chancellor',
      actorName: resolveCurrentMayor(s).name ?? 'Court Chancellor',
      situation: 'Colony matured into an organized court with 3-day steward mandates, physical knowledge books, and a biotech mech bay.',
      decision: 'Charter Noble Steward mandates, register archive volumes, and prepare Biotech Mech Gestator',
      outcome: summary.headline,
    });
    return;
  }

  if (day <= st.day) {
    return;
  }

  const prevDay = st.day;
  const stepDays = day - prevDay;
  const next = cloneLiveNorlandCourtState(st);
  const gridPowered = getColonyPower(s).powered;
  const chancellorName = resolveCurrentMayor(s).name ?? 'Court Chancellor';
  let emittedEvent = false;

  // 1. Check sole-master mortal Knowledge Book loss on newly deceased colonists
  const deadProcessed = new Set(next.processedDeadPawnIds);
  const mortalLossEvents: MortalKnowledgeLossEvent[] = [];
  for (const pawn of s.pawns) {
    if (pawn.faction === 'colony' && pawn.dead && !deadProcessed.has(pawn.id)) {
      deadProcessed.add(pawn.id);
      next.processedDeadPawnIds.push(pawn.id);
      const lossRes = onScholarDeathCheckKnowledgeLoss(next.books, pawn.id);
      for (const docId of lossRes.lostDoctrines) {
        if (!next.lostDoctrines.includes(docId)) {
          next.lostDoctrines.push(docId);
        }
      }
      for (const ev of lossRes.events) {
        mortalLossEvents.push(ev);
      }
    }
  }

  if (mortalLossEvents.length > 0) {
    emittedEvent = true;
    const first = mortalLossEvents[0];
    next.chronicle = [...next.chronicle.slice(-5), first.chronicleLine];
    recordNorlandCourtThoughtAndChronicle(s, {
      title: `Mortal Knowledge Lost: ${first.title}`,
      headline: `${first.chronicleLine}${mortalLossEvents.length > 1 ? ` (+${mortalLossEvents.length - 1} more doctrine lost)` : ''}`,
      newsCategory: 'ring',
      plan: `norland_mortal_loss_${first.bookId}_d${day}`,
      aiCategory: 'research',
      actorId: 'norland_court_chancellor',
      actorName: chancellorName,
      situation: `Sole living scholar holding "${first.title}" perished with 0 physical backup copies in the archive.`,
      decision: 'Record doctrine loss and prioritize transcribing remaining single-copy books',
      outcome: `Colony lost operational access to ${first.doctrineId.replace(/_/g, ' ')}.`,
    });
  }

  // 2. Tick 3-day Steward Mandates and detect newly expired mandates
  const newlyExpiredMandates: StewardMandateEvaluation[] = [];
  for (const m of next.mandates) {
    const prevEval = evaluateStewardMandate(m, prevDay);
    const curEval = evaluateStewardMandate(m, day);
    if (curEval.expired && !prevEval.expired) {
      newlyExpiredMandates.push(curEval);
    }
  }
  if (newlyExpiredMandates.length > 0) {
    emittedEvent = true;
    const first = newlyExpiredMandates[0];
    const stewardName =
      s.pawns.find((p) => p.id === first.stewardId)?.name ??
      next.nobles.find((n) => n.nobleId === first.stewardId)?.name ??
      first.stewardId;
    const line = `${stewardName}'s 3-day Steward Mandate expired on Day ${day}; workshop +${Math.round(STEWARD_EFFICIENCY_BONUS * 100)}% bonus paused until renewed.`;
    next.chronicle = [...next.chronicle.slice(-5), line];
    recordNorlandCourtThoughtAndChronicle(s, {
      title: `Steward Mandate Expired: ${stewardName}`,
      headline: line,
      newsCategory: 'house',
      plan: `norland_mandate_exp_${first.stewardId}_d${day}`,
      aiCategory: 'economy',
      actorId: 'norland_court_chancellor',
      actorName: chancellorName,
      situation: `${stewardName}'s 3-day mandate overseeing ${first.assignedBuildingCount} buildings lapsed.`,
      decision: `Flag ${stewardName} for mandate renewal (${LIVE_STEWARD_MANDATE_RENEWAL_SILVER_COST} Silver)`,
      outcome: 'Steward efficiency bonus awaits renewal.',
    });
  }

  // 3. Evaluate Noble Schemer intrigue, real personalSilver bribes & coup challenges
  let latestBribeLine: string | null = null;
  let latestCoupLine: string | null = null;
  let latestNewSchemerLine: string | null = null;
  for (let d = prevDay + 1; d <= day; d++) {
    const intrigueRes = stepNobleCourtIntrigue(next.nobles, d, next.seed, { vigilance: 0 });
    if (intrigueRes.coupChallenges.length > 0) {
      latestCoupLine = intrigueRes.coupChallenges[0].chronicleLine;
    } else if (intrigueRes.bribes.length > 0) {
      latestBribeLine = intrigueRes.bribes[0].chronicleLine;
    } else if (intrigueRes.newSchemerIds.length > 0) {
      latestNewSchemerLine =
        intrigueRes.chronicleLines.find((l) => l.includes('scheming')) ?? null;
    }
  }

  if (latestCoupLine) {
    emittedEvent = true;
    next.chronicle = [...next.chronicle.slice(-5), latestCoupLine];
    recordNorlandCourtThoughtAndChronicle(s, {
      title: 'Court Coup Challenge!',
      headline: latestCoupLine,
      newsCategory: 'ring',
      plan: `norland_coup_d${day}`,
      aiCategory: 'defense',
      actorId: 'norland_court_chancellor',
      actorName: chancellorName,
      situation: 'A scheming noble reached 100% coup plot progress through paid faction bribes.',
      decision: 'Sound court alarm and mobilize counter-plot action immediately',
      outcome: latestCoupLine,
    });
  } else if (latestBribeLine || latestNewSchemerLine) {
    emittedEvent = true;
    const line = latestBribeLine ?? latestNewSchemerLine!;
    next.chronicle = [...next.chronicle.slice(-5), line];
    recordNorlandCourtThoughtAndChronicle(s, {
      title: latestBribeLine ? 'Court Bribery Detected' : 'Noble Turned Schemer',
      headline: line,
      newsCategory: 'ring',
      plan: `norland_intrigue_d${day}`,
      aiCategory: 'diplomacy',
      actorId: 'norland_court_chancellor',
      actorName: chancellorName,
      situation: 'Noble jealousy and ambition are fueling covert court intrigue.',
      decision: `Monitor schemer plot or counter for ${LIVE_COUNTER_PLOT_SILVER_COST} Silver`,
      outcome: line,
    });
  }

  // 4. Advance Biotech Helper Mech gestation & apply active Helper Mech labor bonuses
  const gestRes = stepMechGestation(next.gestationJobs, stepDays, gridPowered, day);
  next.gestationJobs = gestRes.remainingJobs;
  if (gestRes.completedMechs.length > 0) {
    for (const mech of gestRes.completedMechs) {
      if (next.helperMechs.length < MAX_COLONY_HELPER_MECHS) {
        next.helperMechs.push(mech);
      }
    }
    emittedEvent = true;
    const first = gestRes.completedMechs[0];
    const spec = BIOTECH_MECH_SPECS[first.kind];
    const line = `${spec.name} completed gestation on Day ${day} and entered active colony duty (${next.helperMechs.length}/${MAX_COLONY_HELPER_MECHS} mechs).`;
    next.chronicle = [...next.chronicle.slice(-5), line];
    recordNorlandCourtThoughtAndChronicle(s, {
      title: `Helper Mech Online: ${spec.name}`,
      headline: line,
      newsCategory: 'house',
      plan: `norland_mech_ready_${first.id}`,
      aiCategory: 'building',
      actorId: 'norland_court_chancellor',
      actorName: chancellorName,
      situation: `${spec.name} finished multi-day gestation under grid power.`,
      decision: `Deploy ${spec.name} to autonomous colony labor`,
      outcome: spec.role,
    });
  }

  const laborReport = applyLiveHelperMechLaborBonuses(s, next.helperMechs, stepDays, gridPowered);
  next.totalMechRawFoodHarvested += laborReport.rawFoodHarvested;
  next.totalMechHaulTrips += laborReport.haulTrips;
  next.totalMechBuildWork += laborReport.buildWorkApplied;

  next.day = day;
  setLiveNorlandCourtState(s, next);

  if (
    !emittedEvent &&
    (laborReport.rawFoodHarvested > 0 ||
      laborReport.groundItemsHauled > 0 ||
      laborReport.structuresRepaired > 0)
  ) {
    emittedEvent = true;
    const line = `Day ${day} Helper Mechs: +${laborReport.rawFoodHarvested} raw food (${laborReport.activeAgrihands} Agrihand), ${laborReport.haulTrips} haul trips (${laborReport.activeLifters} Lifter), ${laborReport.buildWorkApplied} repair work across ${laborReport.structuresRepaired} structure${laborReport.structuresRepaired === 1 ? '' : 's'} (${laborReport.activeConstructoids} Constructoid).`;
    recordNorlandCourtThoughtAndChronicle(s, {
      title: 'Biotech Helper Mech Shift Report',
      headline: line,
      newsCategory: 'house',
      plan: `norland_mech_labor_d${day}`,
      aiCategory: 'economy',
      actorId: 'norland_court_chancellor',
      actorName: chancellorName,
      situation: `Active helper mechs operated on powered grid (${laborReport.powerDrawW}W).`,
      decision: 'Apply daily Agrihand, Lifter, and Constructoid colony labor output',
      outcome: line,
    });
  } else if (!emittedEvent && day % 5 === 0) {
    const summary = getLiveNorlandCourtSummary(s);
    recordNorlandCourtThoughtAndChronicle(s, {
      title: 'Norland Court & Mech Bay Digest',
      headline: `Day ${day}: ${summary.headline}`,
      newsCategory: 'house',
      plan: `norland_court_digest_d${day}`,
      aiCategory: 'diplomacy',
      actorId: 'norland_court_chancellor',
      actorName: chancellorName,
      situation: 'Periodic noble court stability, archive preservation, and mech bay audit.',
      decision: 'Publish plain-English Norland Court & Helper Mech readiness digest',
      outcome: summary.headline,
    });
  }
}

// ============================================================================
// Wave 41 Track 1 — Live Strategic Enemy Sieges, Sappers & Breachers AI Bridge
// ============================================================================

export const LIVE_STRATEGIC_SIEGE_START_DAY = 5;
export const LIVE_STRATEGIC_SIEGE_MAX_SAVE_BYTES = 2400;
export const LIVE_SIEGE_SORTIE_REST_COST = 12;

/** Real zero-freebie colony resource cost per counter-battery mortar shell. */
export const LIVE_COUNTER_BATTERY_SHELL_COSTS: Readonly<
  Record<SiegeShellKind, { readonly steel: number; readonly chemfuel: number }>
> = {
  he: { steel: 15, chemfuel: 10 },
  incendiary: { steel: 10, chemfuel: 15 },
  emp: { steel: 20, chemfuel: 12 },
};

export type CompactStrategicSiegeSave = Record<string, unknown> & {
  v: number;
  st: number[];
  /** Last stepped integer 1-second simulation bucket (`Math.floor(gameTime + 1e-6)`). */
  lb?: number;
};

export interface LiveStrategicSiegeSummary {
  initialized: boolean;
  unlocked: boolean;
  unlockDay: number;
  currentDay: number;
  colonyWealth: number;
  threatLevel: StrategicSiegeAiMindDigest['threatLevel'];
  headline: string;
  activeRaid: ActiveStrategicRaid | null;
  activeArchetype: StrategicRaidArchetypeId | null;
  activeArchetypeLabel: string | null;
  activePhase: StrategicRaidPhase | null;
  unlockedArchetypes: StrategicRaidArchetypeId[];
  weakestFlank: SiegeFlank;
  overallVulnerabilityScore: number;
  unprotectedWallCount: number;
  turretCoveredWallCount: number;
  colonyMortarCount: number;
  counterBatteryReady: boolean;
  totalRaidsLaunched: number;
  totalShellsFiredByEnemy: number;
  totalCounterBatteryWins: number;
  totalWallsBreached: number;
  totalShieldsOverloaded: number;
  alerts: string[];
  recommendations: string[];
  chronicleTail: string[];
  saveBytes: number;
}

export interface TriggerLiveStrategicSiegeOptions {
  factionName?: string;
  stagingDurationSec?: number;
  colonyWealthOverride?: number;
  respectUnlockGate?: boolean;
  replaceActive?: boolean;
}

export interface TriggerLiveStrategicSiegeResult {
  ok: boolean;
  reason?: string;
  raid: ActiveStrategicRaid | null;
  analysis: ColonyWeaknessAnalysis;
  digest: StrategicSiegeAiMindDigest;
  state: StrategicSiegeState;
}

export interface FireLiveCounterBatteryOptions {
  shellCount?: number;
  accuracyBonus?: number;
  requireMortarStructure?: boolean;
  seedSalt?: number | string;
}

export interface FireLiveCounterBatteryResult {
  ok: boolean;
  reason?: string;
  shellType: SiegeShellKind;
  shellsFired: number;
  steelSpent: number;
  chemfuelSpent: number;
  result: CounterBatteryResult | null;
  state: StrategicSiegeState;
}

export interface OrderLiveSiegeSortieOptions {
  colonistIds?: string[];
  maxColonists?: number;
}

export interface OrderLiveSiegeSortieResult {
  ok: boolean;
  reason?: string;
  participatingPawnIds: string[];
  assaultDamage: number;
  raidersEliminated: number;
  shellingHalted: boolean;
  newCampStatus: SiegeCampStatus | null;
  campResult: AssaultSiegeCampResult | null;
  colonistCounterDamage: number;
  summary: string;
  state: StrategicSiegeState;
}

function getStrategicSiegeTimeBucket(s: GameState): number {
  const t = Number.isFinite(s.gameTime) ? Math.max(0, s.gameTime) : 0;
  return Math.floor(t + 1e-6);
}

function deriveStrategicSiegeSeed(s: GameState): number {
  const baseSeed =
    typeof s.mapSeed === 'number' && Number.isFinite(s.mapSeed) ? Math.trunc(s.mapSeed) : 41001;
  return mixSiegeSeed(baseSeed, 'wave41_strategic_siege');
}

function cloneStrategicSiegeState(state: StrategicSiegeState): StrategicSiegeState {
  return deserializeStrategicSiegeState(serializeStrategicSiegeState(state));
}

function encodeCompactStrategicSiegeForSave(
  state: StrategicSiegeState,
  lastBucket?: number,
  aggressivePrune = false
): CompactStrategicSiegeSave {
  const maxChronicle = aggressivePrune ? 2 : 5;
  const trimmed: StrategicSiegeState = {
    ...state,
    chronicle: state.chronicle.slice(-maxChronicle),
  };
  const wire = JSON.parse(serializeStrategicSiegeState(trimmed)) as CompactStrategicSiegeSave;
  if (typeof lastBucket === 'number' && Number.isFinite(lastBucket) && lastBucket >= 0) {
    wire.lb = Math.floor(lastBucket);
  }
  const encoder = new TextEncoder();
  while (
    encoder.encode(JSON.stringify(wire)).length > LIVE_STRATEGIC_SIEGE_MAX_SAVE_BYTES &&
    Array.isArray(wire.ch) &&
    wire.ch.length > 0
  ) {
    wire.ch.shift();
  }
  return wire;
}

function estimateLiveColonyWealthForSiege(s: GameState): number {
  const r = s.resources;
  const resourceWealth =
    Math.max(0, r.silver ?? 0) * 1.0 +
    Math.max(0, r.steel ?? 0) * 2.0 +
    Math.max(0, r.wood ?? 0) * 1.0 +
    Math.max(0, r.stone ?? 0) * 1.5 +
    Math.max(0, r.component ?? 0) * 32.0 +
    Math.max(0, r.chemfuel ?? 0) * 2.5 +
    Math.max(0, r.meal ?? 0) * 12.0 +
    Math.max(0, r.raw_food ?? 0) * 4.0 +
    Math.max(0, r.medicine ?? 0) * 18.0;

  let livingColonists = 0;
  for (const p of s.pawns) {
    if (p.faction === 'colony' && !p.dead) livingColonists += 1;
  }

  let intactStructures = 0;
  for (let y = 0; y < s.height; y++) {
    const row = s.tiles[y];
    if (!row) continue;
    for (let x = 0; x < s.width; x++) {
      const st = row[x]?.structure;
      if (st && st.hp > 0) intactStructures += 1;
    }
  }

  return Math.max(0, Math.round(resourceWealth + livingColonists * 800 + intactStructures * 65));
}

function countIntactColonyMortars(s: GameState): number {
  let count = 0;
  for (let y = 0; y < s.height; y++) {
    const row = s.tiles[y];
    if (!row) continue;
    for (let x = 0; x < s.width; x++) {
      const st = row[x]?.structure;
      if (st && st.type === 'mortar' && st.hp > 0) {
        count += 1;
      }
    }
  }
  return count;
}

function classifyWallMaterialForSiege(structureType: string): WallMaterialKind | null {
  if (structureType === 'wood_wall') return 'wood';
  if (structureType === 'stone_wall') return 'stone';
  if (structureType === 'steel_wall') return 'steel';
  if (structureType === 'plasteel_wall') return 'plasteel';
  return null;
}

function classifyInteriorTargetKindForSiege(
  structureType: string
): { kind: ColonyInteriorTarget['kind']; value: number } | null {
  if (structureType === 'bed' || structureType === 'double_bed' || structureType === 'royal_bed') {
    return { kind: 'bedroom', value: 120 };
  }
  if (
    structureType === 'stockpile' ||
    structureType === 'shelf' ||
    structureType === 'storage_crate' ||
    structureType === 'freezer'
  ) {
    return { kind: 'depot', value: 150 };
  }
  if (
    structureType === 'workbench' ||
    structureType === 'research_bench' ||
    structureType === 'stove' ||
    structureType === 'electric_stove' ||
    structureType === 'machining_table' ||
    structureType === 'smithy' ||
    structureType === 'smelter'
  ) {
    return { kind: 'workshop', value: 110 };
  }
  if (structureType === 'hospital_bed' || structureType === 'med_bay') {
    return { kind: 'hospital', value: 130 };
  }
  if (
    structureType === 'solar_panel' ||
    structureType === 'wind_turbine' ||
    structureType === 'wood_generator' ||
    structureType === 'geothermal_generator' ||
    structureType === 'chemfuel_generator' ||
    structureType === 'ship_reactor'
  ) {
    return { kind: 'generator', value: 140 };
  }
  if (structureType === 'battery') {
    return { kind: 'battery', value: 130 };
  }
  if (structureType === 'power_conduit') {
    return { kind: 'power_conduit', value: 90 };
  }
  return null;
}

/** Pure read-only extraction of `ColonyTacticalSnapshot` from live `GameState`. */
function buildColonyTacticalSnapshotFromGameState(s: GameState): ColonyTacticalSnapshot {
  const gridPowered = getColonyPower(s).powered;
  const walls: ColonyPerimeterWall[] = [];
  const turrets: ColonyTurretSensor[] = [];
  const interiorTargets: ColonyInteriorTarget[] = [];
  const powerConduits: ColonyInteriorTarget[] = [];

  for (let y = 0; y < s.height; y++) {
    const row = s.tiles[y];
    if (!row) continue;
    for (let x = 0; x < s.width; x++) {
      const st = row[x]?.structure;
      if (!st || st.hp <= 0) continue;

      const wallMat = classifyWallMaterialForSiege(st.type);
      if (wallMat) {
        walls.push({
          id: `wall_${x}_${y}`,
          x,
          y,
          hp: st.hp,
          maxHp: st.maxHp,
          material: wallMat,
          isPerimeter: true,
        });
        continue;
      }

      if (st.type === 'turret') {
        turrets.push({
          id: `turret_${x}_${y}`,
          x,
          y,
          range: 12,
          enabled: true,
          powered: gridPowered,
        });
        continue;
      }

      const interior = classifyInteriorTargetKindForSiege(st.type);
      if (interior) {
        const entry: ColonyInteriorTarget = {
          id: `${st.type}_${x}_${y}`,
          kind: interior.kind,
          x,
          y,
          value: interior.value,
          hp: st.hp,
          maxHp: st.maxHp,
        };
        if (interior.kind === 'power_conduit') {
          powerConduits.push(entry);
        } else {
          interiorTargets.push(entry);
        }
      }
    }
  }

  const shieldBeltWearers: ColonyShieldBeltWearer[] = [];
  for (const pawn of s.pawns) {
    if (pawn.faction !== 'colony' || pawn.dead || !isAtCamp(pawn)) continue;
    const loadout = getPawnPowerArmorLoadout(s, pawn.id);
    const belt = loadout?.shieldBelt;
    if (belt && !belt.broken && belt.energy > 0) {
      shieldBeltWearers.push({
        id: pawn.id,
        name: pawn.name,
        x: Math.round(pawn.x),
        y: Math.round(pawn.y),
        shieldHp: Math.round(belt.energy),
        shieldMaxHp: Math.round(belt.maxEnergy),
      });
    }
  }

  return {
    width: Math.max(16, Math.floor(s.width || 40)),
    height: Math.max(16, Math.floor(s.height || 30)),
    walls,
    turrets,
    interiorTargets,
    powerConduits,
    shieldBeltWearers,
  };
}

function recordStrategicSiegeThoughtAndChronicle(
  s: GameState,
  opts: {
    title: string;
    headline: string;
    plan: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 12)));
  const mayor = resolveCurrentMayor(s);
  const commanderName = mayor.name ?? 'Defense Commander';
  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: 'strategic_siege_director',
    actorName: 'Tactical Defense AI',
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: 'defense',
    situation: opts.situation,
    optionsConsidered: [
      { label: opts.decision, score: 92, chosen: true },
      {
        label: 'Hold static killbox and ignore siege camp or sapper breach',
        score: 26,
        rejectedReason: 'Static defense gets shelled every 18s or bypassed on unprotected flanks',
      },
    ],
    decision: opts.decision,
    actionTaken: opts.headline,
    outcome: opts.outcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: 'strategic_siege_director',
    speakerName: 'Tactical Defense AI',
    speakerRole: 'Defense AI',
    targetName: commanderName,
    intent: 'warning',
    message: opts.headline,
    linkedDecisionId,
  });
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: mayor.id ?? 'colony_commander',
    speakerName: commanderName,
    speakerRole: 'Leader AI',
    targetName: 'Tactical Defense AI',
    intent: 'approval',
    message: opts.outcome,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);
  announceWave32Chronicle(s, opts.title, opts.headline, 'ring', opts.plan);
}

/**
 * Pure read-only accessor for Wave 41 Live Strategic Siege AI state.
 * Never mutates `s` or creates `livingExpansion` on Day 1-4 saves.
 */
export function getLiveStrategicSiegeState(s: GameState): StrategicSiegeState {
  const aug = s as BridgeAugmentedState;
  const cache = getExpansionCache(s);
  const persisted = aug.livingExpansion?.strategicSiege ?? aug.wave41StrategicSiege;
  const day = Math.max(1, Math.floor(s.day ?? 1));

  if (
    cache.strategicSiege &&
    cache.strategicSiegeSourceRef === persisted &&
    (persisted !== undefined || cache.strategicSiege.currentDay === day)
  ) {
    return cache.strategicSiege;
  }

  const hydrated =
    persisted && typeof persisted === 'object' && typeof persisted.v === 'number'
      ? deserializeStrategicSiegeState(persisted)
      : createInitialStrategicSiegeState(deriveStrategicSiegeSeed(s), day);

  cache.strategicSiege = hydrated;
  cache.strategicSiegeSourceRef = persisted;
  return hydrated;
}

/**
 * Persists `StrategicSiegeState` compactly (< 2.5 KB) under
 * `livingExpansion.strategicSiege` (and `wave41StrategicSiege` save mirror for
 * lossless `storage.ts` round-trips).
 */
export function setLiveStrategicSiegeState(
  s: GameState,
  next: StrategicSiegeState
): StrategicSiegeState {
  const aug = s as BridgeAugmentedState;
  const exp = ensureLivingExpansionStorage(s);
  const cache = getExpansionCache(s);
  const bucket = getStrategicSiegeTimeBucket(s);
  const compact = encodeCompactStrategicSiegeForSave(next, bucket, false);
  exp.strategicSiege = compact;
  aug.wave41StrategicSiege = compact;
  cache.strategicSiege = next;
  cache.strategicSiegeSourceRef = compact;
  const clock = runtimeClocks.get(s);
  if (clock) {
    clock.lastStrategicSiegeBucket = bucket;
  }
  return next;
}

/**
 * Pure read-only tactical summary of the live Strategic Siege AI for HUD,
 * Chronicle, and Live AI Mind views. Never mutates `s`.
 */
export function getLiveStrategicSiegeSummary(s: GameState): LiveStrategicSiegeSummary {
  const aug = s as BridgeAugmentedState;
  const initialized = Boolean(aug.livingExpansion?.strategicSiege || aug.wave41StrategicSiege);
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const state = getLiveStrategicSiegeState(s);
  const snapshot = buildColonyTacticalSnapshotFromGameState(s);
  const analysis = analyzeColonyWeaknesses(snapshot);
  const colonyWealth = estimateLiveColonyWealthForSiege(s);
  const digest = buildStrategicSiegeAiMindDigest(state, { colonyWealth, analysis });
  const colonyMortarCount = countIntactColonyMortars(s);
  const heCost = LIVE_COUNTER_BATTERY_SHELL_COSTS.he;
  const hasActiveCamp = Boolean(
    state.activeRaid &&
      state.activeRaid.archetype === 'mortar_siege' &&
      state.activeRaid.siegeCamp &&
      state.activeRaid.siegeCamp.status !== 'defeated' &&
      state.activeRaid.siegeCamp.status !== 'counter_battered'
  );
  const counterBatteryReady =
    hasActiveCamp &&
    Math.floor(s.resources.steel ?? 0) >= heCost.steel &&
    Math.floor(s.resources.chemfuel ?? 0) >= heCost.chemfuel;

  const compact = encodeCompactStrategicSiegeForSave(state, getStrategicSiegeTimeBucket(s), false);
  const saveBytes = new TextEncoder().encode(JSON.stringify(compact)).length;
  const activeRaid =
    state.activeRaid && state.activeRaid.phase !== 'repelled' ? state.activeRaid : null;

  return {
    initialized,
    unlocked: day >= LIVE_STRATEGIC_SIEGE_START_DAY || initialized,
    unlockDay: LIVE_STRATEGIC_SIEGE_START_DAY,
    currentDay: Math.max(day, state.currentDay),
    colonyWealth,
    threatLevel: digest.threatLevel,
    headline: digest.headline,
    activeRaid,
    activeArchetype: digest.activeArchetype,
    activeArchetypeLabel: digest.activeArchetype
      ? STRATEGIC_RAID_ARCHETYPE_CATALOG[digest.activeArchetype].label
      : null,
    activePhase: digest.activePhase,
    unlockedArchetypes: digest.unlockedArchetypes,
    weakestFlank: analysis.weakestFlank,
    overallVulnerabilityScore: analysis.overallVulnerabilityScore,
    unprotectedWallCount: analysis.unprotectedWallCount,
    turretCoveredWallCount: analysis.turretCoveredWallCount,
    colonyMortarCount,
    counterBatteryReady,
    totalRaidsLaunched: state.totalRaidsLaunched,
    totalShellsFiredByEnemy: state.totalShellsFiredByEnemy,
    totalCounterBatteryWins: state.totalCounterBatteryWins,
    totalWallsBreached: state.totalWallsBreached,
    totalShieldsOverloaded: state.totalShieldsOverloaded,
    alerts: digest.alerts,
    recommendations: digest.recommendations,
    chronicleTail: formatStrategicSiegeChronicleDigest(state, 5),
    saveBytes,
  };
}

/**
 * Explicitly launches a live Strategic Siege AI operation (Direct Assault,
 * Wall Sapper, Fortified Mortar Siege, or Drop-Pod Breacher) against the
 * colony's real perimeter/turret/shield snapshot. Zero enemy nerfs.
 */
export function triggerLiveStrategicSiege(
  s: GameState,
  archetype?: StrategicRaidArchetypeId,
  options?: TriggerLiveStrategicSiegeOptions
): TriggerLiveStrategicSiegeResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const current = cloneStrategicSiegeState(getLiveStrategicSiegeState(s));
  const snapshot = buildColonyTacticalSnapshotFromGameState(s);
  const colonyWealth = Math.max(
    0,
    options?.colonyWealthOverride ?? estimateLiveColonyWealthForSiege(s)
  );

  if (
    !options?.replaceActive &&
    current.activeRaid &&
    current.activeRaid.phase !== 'repelled'
  ) {
    const analysis = analyzeColonyWeaknesses(snapshot);
    const digest = buildStrategicSiegeAiMindDigest(current, { colonyWealth, analysis });
    return {
      ok: false,
      reason: 'active_siege_in_progress',
      raid: current.activeRaid,
      analysis,
      digest,
      state: getLiveStrategicSiegeState(s),
    };
  }

  if (
    archetype &&
    options?.respectUnlockGate &&
    !isRaidArchetypeUnlocked(archetype, day, colonyWealth)
  ) {
    const analysis = analyzeColonyWeaknesses(snapshot);
    const digest = buildStrategicSiegeAiMindDigest(current, { colonyWealth, analysis });
    return {
      ok: false,
      reason: `Archetype ${archetype} is locked at Day ${day}, Wealth ${colonyWealth}.`,
      raid: null,
      analysis,
      digest,
      state: getLiveStrategicSiegeState(s),
    };
  }

  const launchRes = launchStrategicRaid(current, {
    colonyDay: day,
    colonyWealth,
    snapshot,
    factionName: options?.factionName,
    forceArchetype: archetype,
    stagingDurationSec: options?.stagingDurationSec,
  });

  if (!launchRes.ok || !launchRes.raid) {
    const digest = buildStrategicSiegeAiMindDigest(current, {
      colonyWealth,
      analysis: launchRes.analysis,
    });
    return {
      ok: false,
      reason: launchRes.reason ?? 'launch_failed',
      raid: null,
      analysis: launchRes.analysis,
      digest,
      state: getLiveStrategicSiegeState(s),
    };
  }

  setLiveStrategicSiegeState(s, current);
  const digest = buildStrategicSiegeAiMindDigest(current, {
    colonyWealth,
    analysis: launchRes.analysis,
  });
  const spec = STRATEGIC_RAID_ARCHETYPE_CATALOG[launchRes.raid.archetype];
  const latestChronicle =
    current.chronicle[current.chronicle.length - 1]?.text ?? digest.headline;

  recordStrategicSiegeThoughtAndChronicle(s, {
    title: `Strategic Siege Alert: ${spec.label}`,
    headline: latestChronicle,
    plan: `w41_siege_launch_${launchRes.raid.id}`,
    situation: `${launchRes.raid.factionName} launched ${spec.label} (${launchRes.raid.raidersAlive} full-strength raiders) on ${launchRes.raid.flank} flank.`,
    decision: digest.recommendations[0] ?? 'Mobilize perimeter counter-measures immediately',
    outcome: digest.headline,
  });

  return {
    ok: true,
    raid: launchRes.raid,
    analysis: launchRes.analysis,
    digest,
    state: current,
  };
}

/**
 * Real-cost, zero-freebie wrapper: fires colony counter-battery mortar shells
 * against an active enemy siege camp, debiting real Steel & Chemfuel from
 * `s.resources`. Rejects with zero mutation if resources are insufficient or
 * no siege camp is active.
 */
export function fireLiveCounterBattery(
  s: GameState,
  shellType: SiegeShellKind = 'he',
  options?: FireLiveCounterBatteryOptions
): FireLiveCounterBatteryResult {
  const current = getLiveStrategicSiegeState(s);
  const raid = current.activeRaid;
  if (
    !raid ||
    raid.archetype !== 'mortar_siege' ||
    !raid.siegeCamp ||
    raid.siegeCamp.status === 'defeated' ||
    raid.siegeCamp.status === 'counter_battered'
  ) {
    return {
      ok: false,
      reason: 'no_active_siege_camp',
      shellType,
      shellsFired: 0,
      steelSpent: 0,
      chemfuelSpent: 0,
      result: null,
      state: current,
    };
  }

  const mortarCount = countIntactColonyMortars(s);
  if (options?.requireMortarStructure && mortarCount <= 0) {
    return {
      ok: false,
      reason: 'no_mortar_emplacement',
      shellType,
      shellsFired: 0,
      steelSpent: 0,
      chemfuelSpent: 0,
      result: null,
      state: current,
    };
  }

  const shellCount = Math.max(1, Math.min(6, Math.floor(options?.shellCount ?? 1)));
  const unitCost = LIVE_COUNTER_BATTERY_SHELL_COSTS[shellType];
  const steelCost = unitCost.steel * shellCount;
  const chemfuelCost = unitCost.chemfuel * shellCount;
  const steelAvail = Math.max(0, Math.floor(s.resources.steel ?? 0));
  const chemfuelAvail = Math.max(0, Math.floor(s.resources.chemfuel ?? 0));

  if (steelAvail < steelCost) {
    return {
      ok: false,
      reason: 'insufficient_steel',
      shellType,
      shellsFired: 0,
      steelSpent: 0,
      chemfuelSpent: 0,
      result: null,
      state: current,
    };
  }
  if (chemfuelAvail < chemfuelCost) {
    return {
      ok: false,
      reason: 'insufficient_chemfuel',
      shellType,
      shellsFired: 0,
      steelSpent: 0,
      chemfuelSpent: 0,
      result: null,
      state: current,
    };
  }

  // Real zero-freebie resource debit
  s.resources.steel = steelAvail - steelCost;
  s.resources.chemfuel = chemfuelAvail - chemfuelCost;

  const next = cloneStrategicSiegeState(current);
  const mortarBonus = mortarCount >= 2 ? 0.15 : mortarCount === 1 ? 0.08 : 0;
  const cbRes = resolveColonyCounterBattery(next, {
    shellKind: shellType,
    shellCount,
    accuracyBonus: (options?.accuracyBonus ?? 0) + mortarBonus,
    seedSalt: options?.seedSalt ?? `${s.day}:${getStrategicSiegeTimeBucket(s)}`,
  });

  setLiveStrategicSiegeState(s, next);
  recordStrategicSiegeThoughtAndChronicle(s, {
    title: cbRes.campNeutralized ? 'Counter-Battery Victory!' : 'Counter-Battery Barrage Fired',
    headline: `${cbRes.summary} (Spent ${steelCost} Steel, ${chemfuelCost} Chemfuel).`,
    plan: `w41_cb_${raid.id}_${next.activeRaid?.siegeCamp?.counterBatteryHits ?? 0}`,
    situation: `Enemy mortar siege camp on ${raid.flank} flank required counter-battery suppression.`,
    decision: `Expend ${steelCost} Steel + ${chemfuelCost} Chemfuel for ${shellCount} ${shellType.toUpperCase()} counter-battery shell(s)`,
    outcome: cbRes.summary,
  });

  return {
    ok: true,
    shellType,
    shellsFired: cbRes.shellsFired,
    steelSpent: steelCost,
    chemfuelSpent: chemfuelCost,
    result: cbRes,
    state: next,
  };
}

/**
 * Real-cost, zero-freebie wrapper: orders able-bodied living colony defenders
 * to sally out and assault the active siege camp (or engage active siege
 * raiders). Draws real combat strength from participating colonists, applies
 * real fatigue (`rest`) cost and deterministic enemy counter-fire damage
 * (zero enemy nerfs).
 */
export function orderLiveSiegeSortie(
  s: GameState,
  options?: OrderLiveSiegeSortieOptions
): OrderLiveSiegeSortieResult {
  const current = getLiveStrategicSiegeState(s);
  const raid = current.activeRaid;
  if (!raid || raid.phase === 'repelled') {
    return {
      ok: false,
      reason: 'no_active_siege',
      participatingPawnIds: [],
      assaultDamage: 0,
      raidersEliminated: 0,
      shellingHalted: false,
      newCampStatus: null,
      campResult: null,
      colonistCounterDamage: 0,
      summary: 'No active strategic siege to sortie against.',
      state: current,
    };
  }

  const eligible = s.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p) && p.hp > 15
  );
  const maxSquad = Math.max(1, Math.min(8, Math.floor(options?.maxColonists ?? 4)));
  const requestedSet =
    options?.colonistIds && options.colonistIds.length > 0
      ? new Set(options.colonistIds)
      : null;

  const squad = (
    requestedSet ? eligible.filter((p) => requestedSet.has(p.id)) : eligible
  )
    .slice()
    .sort((a, b) => {
      const scoreA = (a.skills?.shooting ?? 0) + (a.skills?.melee ?? 0) + a.hp * 0.1;
      const scoreB = (b.skills?.shooting ?? 0) + (b.skills?.melee ?? 0) + b.hp * 0.1;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return a.id.localeCompare(b.id);
    })
    .slice(0, maxSquad);

  if (squad.length === 0) {
    return {
      ok: false,
      reason: 'no_able_colonists',
      participatingPawnIds: [],
      assaultDamage: 0,
      raidersEliminated: 0,
      shellingHalted: false,
      newCampStatus: raid.siegeCamp?.status ?? null,
      campResult: null,
      colonistCounterDamage: 0,
      summary: 'No able-bodied colonists available at camp for a siege sortie.',
      state: current,
    };
  }

  let assaultDamage = 0;
  for (const pawn of squad) {
    const combatSkill = Math.max(pawn.skills?.shooting ?? 0, pawn.skills?.melee ?? 0);
    const hpRatio = pawn.maxHp > 0 ? Math.max(0.25, Math.min(1, pawn.hp / pawn.maxHp)) : 1;
    const weaponFactor = pawn.weapon && pawn.weapon !== 'club' ? 1.35 : 1.0;
    assaultDamage += Math.round((48 + combatSkill * 8) * hpRatio * weaponFactor);
  }

  const next = cloneStrategicSiegeState(current);
  const nextRaid = next.activeRaid!;
  let campResult: AssaultSiegeCampResult | null = null;
  let raidersEliminated = 0;
  let shellingHalted = false;
  let newCampStatus: SiegeCampStatus | null = null;
  let summary = '';

  if (nextRaid.archetype === 'mortar_siege' && nextRaid.siegeCamp) {
    campResult = assaultSiegeCamp(next, assaultDamage);
    raidersEliminated = campResult.raidersEliminated;
    shellingHalted = campResult.shellingHalted;
    newCampStatus = campResult.newCampStatus;
    summary = campResult.summary;
  } else {
    const kills = Math.min(
      nextRaid.raidersAlive,
      Math.max(1, Math.floor(assaultDamage / Math.max(1, nextRaid.raiderHpEach)))
    );
    nextRaid.raidersAlive = Math.max(0, nextRaid.raidersAlive - kills);
    raidersEliminated = kills;
    if (nextRaid.raidersAlive <= 0) {
      nextRaid.phase = 'repelled';
    }
    summary =
      nextRaid.raidersAlive <= 0
        ? `Colony sortie (${squad.length} defenders) repelled the ${STRATEGIC_RAID_ARCHETYPE_CATALOG[nextRaid.archetype].label} (${kills} raiders eliminated).`
        : `Colony sortie (${squad.length} defenders) engaged ${nextRaid.factionName} (${kills} raiders eliminated, ${nextRaid.raidersAlive} remaining).`;
    next.chronicle.push({
      day: Math.max(1, Math.floor(s.day ?? 1)),
      sec: Math.round(nextRaid.elapsedSec),
      archetype: nextRaid.archetype,
      text: summary.slice(0, 140),
    });
  }

  // Real fatigue & deterministic enemy return-fire damage (zero enemy nerfs)
  let colonistCounterDamage = 0;
  const survivingRaiders = nextRaid.raidersAlive;
  for (let i = 0; i < squad.length; i++) {
    const pawn = squad[i];
    pawn.rest = Math.max(5, Math.round((pawn.rest ?? 60) - LIVE_SIEGE_SORTIE_REST_COST));
    if (survivingRaiders > 0) {
      const rawReturn = Math.round(
        Math.min(18, (nextRaid.raiderDpsEach * 0.45 * Math.min(3, survivingRaiders)) / squad.length)
      );
      const armorScale = pawn.hasArmor ? 0.65 : 1.0;
      const dmg = Math.max(1, Math.round(rawReturn * armorScale));
      const applied = Math.min(Math.max(0, pawn.hp - 10), dmg);
      pawn.hp = Math.max(10, pawn.hp - applied);
      colonistCounterDamage += applied;
    }
  }

  setLiveStrategicSiegeState(s, next);
  recordStrategicSiegeThoughtAndChronicle(s, {
    title: nextRaid.phase === 'repelled' ? 'Siege Repelled by Sortie' : 'Colony Siege Sortie Ordered',
    headline: summary,
    plan: `w41_sortie_${nextRaid.id}_${nextRaid.raidersAlive}`,
    situation: `${squad.length} defenders sallied against ${nextRaid.factionName} (${nextRaid.archetype}).`,
    decision: `Commit ${squad.length} colonists to direct sortie (${assaultDamage} assault damage)`,
    outcome: `${summary} (${colonistCounterDamage} return-fire dmg taken by squad).`,
  });

  return {
    ok: true,
    participatingPawnIds: squad.map((p) => p.id),
    assaultDamage,
    raidersEliminated,
    shellingHalted,
    newCampStatus,
    campResult,
    colonistCounterDamage,
    summary,
    state: next,
  };
}

function applyLiveSiegeStepEffects(
  s: GameState,
  state: StrategicSiegeState,
  stepRes: StrategicSiegeStepResult
): void {
  const raid = state.activeRaid;
  if (!raid) return;

  // 1. Enemy mortar volley real map impact & fire ignition
  for (const volley of stepRes.mortarVolleys) {
    const ix = Math.max(0, Math.min(s.width - 1, Math.round(volley.impactX)));
    const iy = Math.max(0, Math.min(s.height - 1, Math.round(volley.impactY)));
    const tile = s.tiles[iy]?.[ix];
    if (tile) {
      if (tile.structure && tile.structure.hp > 0) {
        const dmg = Math.min(tile.structure.hp, Math.round(volley.damage * 0.5));
        tile.structure.hp -= dmg;
        if (tile.structure.hp <= 0) {
          tile.structure = null;
        }
      }
      if (volley.ignitedFire) {
        tile.fire = Math.max(tile.fire ?? 0, 0.65);
      }
    }
  }

  // 2. Sapper wall damage & live wall breach on map tile
  if (raid.sapperOp && stepRes.sapperWallDamage > 0) {
    const wx = Math.max(0, Math.min(s.width - 1, Math.round(raid.sapperOp.targetWallX)));
    const wy = Math.max(0, Math.min(s.height - 1, Math.round(raid.sapperOp.targetWallY)));
    const wallTile = s.tiles[wy]?.[wx];
    if (wallTile?.structure && classifyWallMaterialForSiege(wallTile.structure.type)) {
      wallTile.structure.hp = Math.max(0, Math.round(raid.sapperOp.targetWallHp));
      if (raid.sapperOp.breached || wallTile.structure.hp <= 0) {
        wallTile.structure = null;
      }
    }
  }

  // 3. Breacher EMP overload against live Shield Belts & colony battery reserve
  if (stepRes.breacherEmpTriggered && raid.breacherOp) {
    for (const wearerId of raid.breacherOp.overloadedShieldWearerIds) {
      const loadout = getPawnPowerArmorLoadout(s, wearerId);
      if (loadout?.shieldBelt) {
        loadout.shieldBelt.energy = 0;
        loadout.shieldBelt.broken = true;
      }
    }
    if (raid.breacherOp.disabledConduitIds.length > 0 && typeof s.batteryCharge === 'number') {
      s.batteryCharge = Math.max(0, s.batteryCharge - 120);
    }
  }
}

/**
 * Deterministic 1-second-bucket active siege stepper.
 * Runs in O(1) on sub-second ticks and stays 100% dormant on Day 1-4 saves
 * unless explicitly activated via wrappers. Guarantees 30Hz === 60Hz parity.
 */
function stepLiveWave41StrategicSiege1s(s: GameState, clock: BridgeRuntimeClock): void {
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.strategicSiege ?? aug.wave41StrategicSiege;
  if (!persisted) return;

  const state = getLiveStrategicSiegeState(s);
  const raid = state.activeRaid;
  if (!raid || raid.phase === 'repelled') return;

  const bucketSec = getStrategicSiegeTimeBucket(s);
  if (clock.lastStrategicSiegeBucket === -Infinity) {
    clock.lastStrategicSiegeBucket =
      typeof persisted.lb === 'number' && Number.isFinite(persisted.lb)
        ? Math.floor(persisted.lb)
        : bucketSec;
  }
  if (bucketSec <= clock.lastStrategicSiegeBucket) {
    return;
  }

  const deltaSec = Math.min(300, bucketSec - clock.lastStrategicSiegeBucket);
  clock.lastStrategicSiegeBucket = bucketSec;

  const next = cloneStrategicSiegeState(state);
  next.currentDay = Math.max(next.currentDay, Math.max(1, Math.floor(s.day ?? 1)));
  const snapshot = buildColonyTacticalSnapshotFromGameState(s);
  const aggregatedEvents: string[] = [];
  let totalVolleys = 0;
  let breachedWall = false;
  let empTriggered = false;
  let campToAssault = false;

  // Step in exact 1-second increments so 30Hz, 60Hz & coarse steps stay bit-for-bit identical
  for (let i = 0; i < deltaSec; i++) {
    if (!next.activeRaid || next.activeRaid.phase === 'repelled') break;
    const stepRes = stepStrategicSiegeAi(next, 1, snapshot);
    applyLiveSiegeStepEffects(s, next, stepRes);
    totalVolleys += stepRes.mortarVolleys.length;
    if (stepRes.sapperWallBreached) breachedWall = true;
    if (stepRes.breacherEmpTriggered) empTriggered = true;
    if (stepRes.campTransitionedToAssault) campToAssault = true;
    for (const ev of stepRes.events) {
      aggregatedEvents.push(ev);
    }
  }

  setLiveStrategicSiegeState(s, next);

  if (aggregatedEvents.length > 0) {
    const headline = aggregatedEvents[aggregatedEvents.length - 1];
    const activeAfter = next.activeRaid;
    const title = breachedWall
      ? 'Perimeter Wall Breached by Sappers!'
      : empTriggered
        ? 'Drop-Pod Breacher EMP Strike!'
        : totalVolleys > 0
          ? 'Enemy Mortar Shell Impact!'
          : campToAssault
            ? 'Siegers Charging Colony!'
            : 'Strategic Siege Update';
    recordStrategicSiegeThoughtAndChronicle(s, {
      title,
      headline,
      plan: `w41_step_${activeAfter?.id ?? 'siege'}_${bucketSec}`,
      situation: `Active ${activeAfter ? STRATEGIC_RAID_ARCHETYPE_CATALOG[activeAfter.archetype].label : 'siege'} at elapsed ${Math.round(activeAfter?.elapsedSec ?? 0)}s.`,
      decision:
        activeAfter?.archetype === 'mortar_siege'
          ? `Counter-battery enemy camp or order sortie before next ${ENEMY_MORTAR_SHELL_INTERVAL_SEC}s mortar volley`
          : 'Direct colony defenders to intercept breachers and seal perimeter',
      outcome: headline,
    });
  }
}

/**
 * Day 5+ lazy initialization and daily day-counter sync for Wave 41 Strategic
 * Siege AI. Strictly untouched on Day 1-4 saves & tests.
 */
function stepLiveWave41StrategicSiegeDaily(s: GameState, clock: BridgeRuntimeClock): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const isPersisted = Boolean(aug.livingExpansion?.strategicSiege || aug.wave41StrategicSiege);

  // Strictly lazy-initialize on Day 5+ (or when explicitly activated via wrappers);
  // Day 1-4 saves & tests stay 100% untouched.
  if (day < LIVE_STRATEGIC_SIEGE_START_DAY && !isPersisted) {
    return;
  }

  const bucketSec = getStrategicSiegeTimeBucket(s);
  if (!isPersisted) {
    const initial = createInitialStrategicSiegeState(deriveStrategicSiegeSeed(s), day);
    setLiveStrategicSiegeState(s, initial);
    clock.lastStrategicSiegeBucket = bucketSec;
    return;
  }

  const current = getLiveStrategicSiegeState(s);
  if (day > current.currentDay) {
    const next = cloneStrategicSiegeState(current);
    next.currentDay = day;
    setLiveStrategicSiegeState(s, next);
  }
}

// ============================================================================
// Wave 42 Track 2 — Live Multi-District City Planner Bridge (Day 14+ Gated)
// Wires Wave 40's 4-quarter city scorer & autonomous real-cost district planner
// live into stepLiveRuntimeBridge on Day 14+ (100% untouched on Day 1-13),
// with deterministic 1-day / 1s-bucket cadence, compact < 1.5 KB persistence
// under livingExpansion.cityQuarters, plain-English Chronicle & AI Mind
// milestone logging, exact 30Hz === 60Hz parity, and zero nondeterministic RNG.
// ============================================================================

export const LIVE_CITY_QUARTERS_START_DAY = 14;
export const LIVE_CITY_QUARTERS_SAVE_VERSION = 1 as const;

export interface CompactCityQuarterEntry {
  /** District quarter identifier */
  id: DistrictQuarterId;
  /** Current quarter score (0..100) */
  sc: number;
  /** Current tier rank: 0=nascent, 1=developing, 2=established, 3=metropolitan */
  t: 0 | 1 | 2 | 3;
  /** Highest milestone tier rank reached (monotonic 0..3) */
  ht: 0 | 1 | 2 | 3;
  /** Built structures counted in quarter */
  st: number;
  /** Enclosed rooms counted in quarter */
  rm: number;
}

export interface CompactLiveCityQuartersSave {
  /** Schema version */
  v: 1;
  /** Last integer day evaluated */
  d: number;
  /** Last quantized 1-second time bucket evaluated */
  lb: number;
  /** Overall city score (0..100) */
  os: number;
  /** City tier rank: 0=frontier_outpost, 1=district_town, 2=regional_city, 3=citadel_metropolis */
  ct: 0 | 1 | 2 | 3;
  /** Total real-cost district plans executed by the live bridge */
  tp: number;
  /** Total quarter tier milestones reached */
  tm: number;
  /** Compact summary of most recent district plan (<= 96 chars) */
  lp?: string;
  /** Day of most recent district plan */
  lpd?: number;
  /** Compact 4-quarter metrics */
  q: CompactCityQuarterEntry[];
}

export interface LiveCityQuarterView {
  id: DistrictQuarterId;
  name: DistrictQuarterName;
  score: number;
  tier: DistrictQuarterTier;
  tierRank: 0 | 1 | 2 | 3;
  highestTier: DistrictQuarterTier;
  highestTierRank: 0 | 1 | 2 | 3;
  structureCount: number;
  roomCount: number;
  strengths: string[];
  deficits: string[];
  recommendedActionLabel: string | null;
}

export interface LiveCityQuartersSnapshot {
  initialized: boolean;
  unlocked: boolean;
  unlockDay: number;
  day: number;
  lastEvaluatedDay: number;
  lastEvaluatedBucket: number;
  overallScore: number;
  cityTier: DistrictCityTier;
  cityTierLabel: string;
  weakestQuarter: DistrictQuarterId;
  strongestQuarter: DistrictQuarterId;
  recommendedQuarter: DistrictQuarterId | null;
  totalPlansExecuted: number;
  totalMilestonesReached: number;
  lastPlannedSummary: string | null;
  lastPlannedDay: number | null;
  quarters: LiveCityQuarterView[];
  digest: string;
  saveBytes: number;
}

const QUARTER_TIER_ORDER: readonly DistrictQuarterTier[] = [
  'nascent',
  'developing',
  'established',
  'metropolitan',
];

const QUARTER_TIER_LABELS: readonly string[] = [
  'Tier 0 (Nascent)',
  'Tier 1 (Developing)',
  'Tier 2 (Established)',
  'Tier 3 (Metropolitan)',
];

const CITY_TIER_ORDER: readonly DistrictCityTier[] = [
  'frontier_outpost',
  'district_town',
  'regional_city',
  'citadel_metropolis',
];

const CITY_TIER_LABELS: Record<DistrictCityTier, string> = {
  frontier_outpost: 'Frontier Outpost',
  district_town: 'District Town',
  regional_city: 'Regional City',
  citadel_metropolis: 'Citadel Metropolis',
};

function quarterTierToRank(tier: DistrictQuarterTier): 0 | 1 | 2 | 3 {
  const idx = QUARTER_TIER_ORDER.indexOf(tier);
  return (idx >= 0 && idx <= 3 ? idx : 0) as 0 | 1 | 2 | 3;
}

function rankToQuarterTier(rank: number): DistrictQuarterTier {
  const clamped = Math.max(0, Math.min(3, Math.floor(rank)));
  return QUARTER_TIER_ORDER[clamped];
}

function formatQuarterTierLabel(rank: number): string {
  const clamped = Math.max(0, Math.min(3, Math.floor(rank)));
  return QUARTER_TIER_LABELS[clamped];
}

function cityTierToRank(tier: DistrictCityTier): 0 | 1 | 2 | 3 {
  const idx = CITY_TIER_ORDER.indexOf(tier);
  return (idx >= 0 && idx <= 3 ? idx : 0) as 0 | 1 | 2 | 3;
}

function formatCityTierLabel(tier: DistrictCityTier): string {
  return CITY_TIER_LABELS[tier] ?? 'Frontier Outpost';
}

function getCityQuartersTimeBucket(s: GameState): number {
  const t = Number.isFinite(s.gameTime) ? Math.max(0, s.gameTime) : 0;
  return Math.floor(t + 1e-6);
}

function encodeCompactCityQuartersForSave(
  raw: CompactLiveCityQuartersSave
): CompactLiveCityQuartersSave {
  const out: CompactLiveCityQuartersSave = {
    v: LIVE_CITY_QUARTERS_SAVE_VERSION,
    d: Math.max(1, Math.floor(raw.d || 1)),
    lb: Math.max(0, Math.floor(raw.lb || 0)),
    os: Math.max(0, Math.min(100, Math.round(raw.os || 0))),
    ct: Math.max(0, Math.min(3, Math.floor(raw.ct || 0))) as 0 | 1 | 2 | 3,
    tp: Math.max(0, Math.floor(raw.tp || 0)),
    tm: Math.max(0, Math.floor(raw.tm || 0)),
    q: (Array.isArray(raw.q) ? raw.q.slice(0, 4) : []).map((entry) => ({
      id: entry.id,
      sc: Math.max(0, Math.min(100, Math.round(entry.sc || 0))),
      t: Math.max(0, Math.min(3, Math.floor(entry.t || 0))) as 0 | 1 | 2 | 3,
      ht: Math.max(0, Math.min(3, Math.floor(entry.ht || 0))) as 0 | 1 | 2 | 3,
      st: Math.max(0, Math.floor(entry.st || 0)),
      rm: Math.max(0, Math.floor(entry.rm || 0)),
    })),
  };
  if (typeof raw.lp === 'string' && raw.lp.length > 0) {
    out.lp = raw.lp.slice(0, 96);
  }
  if (typeof raw.lpd === 'number' && Number.isFinite(raw.lpd) && raw.lpd >= 1) {
    out.lpd = Math.floor(raw.lpd);
  }
  return out;
}

function recordCityDistrictThoughtAndChronicle(
  s: GameState,
  opts: {
    title: string;
    headline: string;
    plan: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 12)));
  const mayor = resolveCurrentMayor(s);
  const leaderName = mayor.name ?? 'Colony Steward';
  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: 'city_district_architect',
    actorName: 'City Architect AI',
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: 'building',
    situation: opts.situation,
    optionsConsidered: [
      { label: opts.decision, score: 90, chosen: true },
      {
        label: 'Defer district growth and leave quarters unplanned',
        score: 30,
        rejectedReason: 'Colony reserves and infrastructure support balanced multi-district growth',
      },
    ],
    decision: opts.decision,
    actionTaken: opts.headline,
    outcome: opts.outcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: 'city_district_architect',
    speakerName: 'City Architect AI',
    speakerRole: 'Architect AI',
    targetName: leaderName,
    intent: 'proposal',
    message: opts.headline,
    linkedDecisionId,
  });
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: mayor.id ?? 'colony_steward',
    speakerName: leaderName,
    speakerRole: 'Leader AI',
    targetName: 'City Architect AI',
    intent: 'approval',
    message: opts.outcome,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);
  announceWave32Chronicle(s, opts.title, opts.headline, 'ring', opts.plan);
}

/**
 * Pure read-only snapshot of Wave 42 Live Multi-District City Quarters.
 * Never mutates `s` or creates `livingExpansion` on Day 1-13 saves.
 */
export function getLiveCityQuartersSnapshot(s: GameState): LiveCityQuartersSnapshot {
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.cityQuarters ?? aug.wave42CityQuarters;
  const initialized = Boolean(persisted);
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const report = evaluateColonyDistrictQuarters(s);

  const persistedById = new Map<DistrictQuarterId, CompactCityQuarterEntry>();
  if (persisted && Array.isArray(persisted.q)) {
    for (const entry of persisted.q) {
      persistedById.set(entry.id, entry);
    }
  }

  const quarters: LiveCityQuarterView[] = report.quarters.map((q) => {
    const tierRank = quarterTierToRank(q.tier);
    const saved = persistedById.get(q.id);
    const highestRank = (
      saved ? Math.max(saved.ht, tierRank) : tierRank
    ) as 0 | 1 | 2 | 3;
    return {
      id: q.id,
      name: q.name,
      score: q.score,
      tier: q.tier,
      tierRank,
      highestTier: rankToQuarterTier(highestRank),
      highestTierRank: highestRank,
      structureCount: q.structureCount,
      roomCount: q.roomCount,
      strengths: q.strengths,
      deficits: q.deficits,
      recommendedActionLabel: q.recommendedAction ? q.recommendedAction.label : null,
    };
  });

  const saveBytes = persisted
    ? new TextEncoder().encode(JSON.stringify(encodeCompactCityQuartersForSave(persisted))).length
    : 0;

  return {
    initialized,
    unlocked: report.unlocked || initialized,
    unlockDay: LIVE_CITY_QUARTERS_START_DAY,
    day,
    lastEvaluatedDay: persisted ? persisted.d : 0,
    lastEvaluatedBucket: persisted ? persisted.lb : 0,
    overallScore: report.overallScore,
    cityTier: report.cityTier,
    cityTierLabel: formatCityTierLabel(report.cityTier),
    weakestQuarter: report.weakestQuarter,
    strongestQuarter: report.strongestQuarter,
    recommendedQuarter: report.recommendedQuarter,
    totalPlansExecuted: persisted ? persisted.tp : 0,
    totalMilestonesReached: persisted ? persisted.tm : 0,
    lastPlannedSummary: persisted?.lp ?? null,
    lastPlannedDay: persisted?.lpd ?? null,
    quarters,
    digest: report.digest,
    saveBytes,
  };
}

/**
 * Deterministic 1-day / 1s-bucket live multi-district city planner stepper.
 * Strictly untouched on Day 1-13. Guarantees exact 30Hz === 60Hz parity.
 */
function stepLiveWave42CityQuarters(s: GameState, clock: BridgeRuntimeClock): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const existing = aug.livingExpansion?.cityQuarters ?? aug.wave42CityQuarters;

  // Strictly untouched on Day 1-13 unless already persisted
  if (day < LIVE_CITY_QUARTERS_START_DAY && !existing) {
    return;
  }

  const bucketSec = getCityQuartersTimeBucket(s);
  if (clock.lastCityQuartersBucket === -Infinity && existing) {
    clock.lastCityQuartersBucket = existing.lb;
  }

  const isFirstInit = !existing;
  const isNewDay = Boolean(existing && day > existing.d);
  const isNewSecond = bucketSec > clock.lastCityQuartersBucket;

  if (!isFirstInit && !isNewDay && !isNewSecond) {
    return;
  }

  clock.lastCityQuartersBucket = bucketSec;

  // Evaluate the 4 named quarters (pure read-only)
  let report = evaluateColonyDistrictQuarters(s);

  // Run real-cost autonomous multi-district planning on Day 14+ lazy-init and each new day
  // (strictly real costs, zero freebies; never steals plots/labor from unsheltered colonies,
  // small <3-colonist camps, or active dorm/starship autonomy projects)
  let planRes: AutonomousDistrictPlanResult | null = null;
  if (isFirstInit || isNewDay) {
    const aliveCols = s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
    const idx = getColonyIndex(s);
    const shelteredBeds = idx.shelteredBeds;
    const hasCivicCore =
      aliveCols >= 4 ||
      (idx.structureCounts.tavern_bar ?? 0) > 0 ||
      (idx.structureCounts.hearth_cafe ?? 0) > 0 ||
      (idx.structureCounts.game_hall ?? 0) > 0;
    const waitingForStarshipReactor = Boolean(
      s.research?.unlocked?.starship && (idx.structureCounts.ship_reactor ?? 0) === 0
    );
    const hasPendingWork =
      idx.blueprints.length > 0 ||
      (s.wardrobe?.orders?.length ?? 0) > 0 ||
      waitingForStarshipReactor ||
      Boolean(
        s.milestones &&
          ((s.milestones.irrigator && !s.milestones.irrigator.done) ||
            (s.milestones.ship_reactor && !s.milestones.ship_reactor.done))
      );
    const hasUrgentProject = Boolean(
      s.autonomy?.projects?.some(
        (p) =>
          p.status !== 'operational' &&
          p.status !== 'used' &&
          p.status !== 'cancelled' &&
          p.goal === 'dorm'
      )
    );
    if (
      aliveCols >= 3 &&
      shelteredBeds >= aliveCols &&
      hasCivicCore &&
      !hasUrgentProject &&
      !hasPendingWork
    ) {
      planRes = planAutonomousCityDistricts(s);
      report = planRes.report;
    }
  }

  const prevById = new Map<DistrictQuarterId, CompactCityQuarterEntry>();
  if (existing && Array.isArray(existing.q)) {
    for (const entry of existing.q) {
      prevById.set(entry.id, entry);
    }
  }

  let totalPlans = existing ? existing.tp : 0;
  let totalMilestones = existing ? existing.tm : 0;
  let lastPlannedSummary = existing?.lp;
  let lastPlannedDay = existing?.lpd;

  if (planRes?.planned && planRes.quarterName && planRes.label) {
    totalPlans += 1;
    lastPlannedSummary = `${planRes.quarterName}: ${planRes.label}`.slice(0, 96);
    lastPlannedDay = day;
    const cellCount = planRes.cells?.length ?? 1;
    recordCityDistrictThoughtAndChronicle(s, {
      title: `District Expansion: ${planRes.quarterName}`,
      headline: `${planRes.quarterName} commissioned ${planRes.label} (${cellCount} tile${cellCount === 1 ? '' : 's'}) using colony reserves.`,
      plan: `w42_plan_${planRes.quarterId}_${day}_${totalPlans}`,
      situation: `Day ${day} city audit selected ${planRes.quarterName} for real-cost expansion.`,
      decision: `Commission ${planRes.label} in ${planRes.quarterName}`,
      outcome: `Blueprints placed cleanly with real materials deducted (${planRes.reason}).`,
    });
  }

  const nextQuarters: CompactCityQuarterEntry[] = [];
  for (const q of report.quarters) {
    const tierRank = quarterTierToRank(q.tier);
    const prev = prevById.get(q.id);
    const prevHighest = prev ? prev.ht : tierRank;
    const nextHighest = (tierRank > prevHighest ? tierRank : prevHighest) as 0 | 1 | 2 | 3;

    if (prev && tierRank > prevHighest) {
      totalMilestones += 1;
      const fromLabel = formatQuarterTierLabel(prevHighest);
      const toLabel = formatQuarterTierLabel(tierRank);
      recordCityDistrictThoughtAndChronicle(s, {
        title: `${q.name} Reached ${toLabel}`,
        headline: `${q.name} advanced from ${fromLabel} to ${toLabel} (score ${q.score}/100, ${q.structureCount} structures).`,
        plan: `w42_milestone_${q.id}_t${tierRank}`,
        situation: `${q.name} reached ${q.score}/100 across ${q.structureCount} structures and ${q.roomCount} rooms.`,
        decision: `Record ${q.name} milestone advancement to ${toLabel}`,
        outcome: `Overall colony city rating is now ${report.overallScore}/100 (${formatCityTierLabel(report.cityTier)}).`,
      });
    }

    nextQuarters.push({
      id: q.id,
      sc: q.score,
      t: tierRank,
      ht: nextHighest,
      st: q.structureCount,
      rm: q.roomCount,
    });
  }

  const compact = encodeCompactCityQuartersForSave({
    v: LIVE_CITY_QUARTERS_SAVE_VERSION,
    d: day,
    lb: bucketSec,
    os: report.overallScore,
    ct: cityTierToRank(report.cityTier),
    tp: totalPlans,
    tm: totalMilestones,
    ...(lastPlannedSummary ? { lp: lastPlannedSummary } : {}),
    ...(typeof lastPlannedDay === 'number' ? { lpd: lastPlannedDay } : {}),
    q: nextQuarters,
  });

  const exp = ensureLivingExpansionStorage(s);
  exp.cityQuarters = compact;
  aug.wave42CityQuarters = compact;
}

// ============================================================================
// Wave 43 Track 2 — Live Marriages, Children, Schooling & Colony Innovation Bridge
// ============================================================================
// Day 12+ live dynasty lifecycle (marriages, child/apprentice growth & schooling
// progression with inherited traits & mentors) and Day 14+ open-ended Colony
// Innovation Proposals using real colony reserves.
// Strictly untouched on Day 1-11 (innovations strictly untouched on Day 1-13).
// Ultra-compact (< 1.2 KB) save under livingExpansion.dynastyInnov (+ wave43DynastyInnov
// mirror), deterministic 1-day / 1s-bucket cadence (zero-RNG, 30Hz === 60Hz).

export const LIVE_DYNASTY_START_DAY = 12;
export const LIVE_INNOVATION_START_DAY = 14;
export const LIVE_CHILD_ADULT_GRADUATION_DAYS = 8;
export const LIVE_DYNASTY_INNOV_SAVE_VERSION = 1 as const;
const LIVE_DYNASTY_INNOV_MAX_BYTES = 1200;

export type DynastyChildStage = 'infant' | 'child' | 'apprentice' | 'young_adult';
export type DynastyChildActivity =
  | 'playing_courtyard'
  | 'shadowing_mentor'
  | 'light_errands'
  | 'schooling_desk';
export type DynastyChildGrowthPhase = 'infant' | 'child' | 'apprentice' | 'adult';
export type DynastyChildRoamingZone = 'courtyard' | 'workshop' | 'home';
export type ColonyInnovationStatus = 'proposed' | 'in_progress' | 'completed';
export type ColonyInnovationDomain =
  | 'energy'
  | 'agriculture'
  | 'medicine'
  | 'defense'
  | 'industry'
  | 'civic';

export interface ColonyInnovationCost {
  wood: number;
  steel: number;
  silver: number;
  component: number;
}

export interface CompactDynastyMarriageEntry {
  id: string;
  a: string;
  an: string;
  b: string;
  bn: string;
  d: number;
  h: string;
  v: string;
}

export interface CompactDynastyChildEntry {
  id: string;
  n: string;
  pa: string;
  pb: string;
  bd: number;
  st: 0 | 1 | 2 | 3;
  sc: number;
  tr: string;
  m?: string;
  mn?: string;
  gd?: number;
  /** Wave 46: compact daily activity index (0..3). */
  ac?: 0 | 1 | 2 | 3;
  /** Wave 46: deterministic roaming tile X coordinate. */
  x?: number;
  /** Wave 46: deterministic roaming tile Y coordinate. */
  y?: number;
  /** Wave 46: spawned real adult colonist Pawn.id on Day 8+ graduation. */
  ap?: string;
  /** Wave 46: integer day when child graduated into a real working adult colonist. */
  ad?: number;
}

export interface CompactColonyInnovationEntry {
  id: string;
  pid: string;
  pn: string;
  d: number;
  st: 0 | 1 | 2;
  pr: number;
  fc: number;
  bd?: number;
}

export interface CompactLiveDynastyInnovSave {
  v: 1;
  d: number;
  lb: number;
  tw: number;
  tg: number;
  tb: number;
  m: CompactDynastyMarriageEntry[];
  c: CompactDynastyChildEntry[];
  i: CompactColonyInnovationEntry[];
}

export interface LiveDynastyMarriageView {
  id: string;
  partnerAId: string;
  partnerAName: string;
  partnerBId: string;
  partnerBName: string;
  weddingDay: number;
  houseName: string;
  venue: string;
}

export interface LiveDynastyChildView {
  id: string;
  name: string;
  parentAName: string;
  parentBName: string;
  birthDay: number;
  ageDays: number;
  stage: DynastyChildStage;
  stageRank: 0 | 1 | 2 | 3;
  stageLabel: string;
  schoolingPct: number;
  inheritedTrait: string;
  mentorId: string | null;
  mentorName: string | null;
  graduatedDay: number | null;
  /** Wave 46: Living & moving child daily activity. */
  activity: DynastyChildActivity;
  activityLabel: string;
  /** Wave 46: Deterministic roaming map coordinates near courtyard/workshop/home. */
  x: number;
  y: number;
  roamingZone: DynastyChildRoamingZone;
  /** Wave 46: Explicit 8-day growth timeline: Infant (0-2) -> Child (2-5) -> Apprentice (5-8) -> Adult (8+). */
  growthPhase: DynastyChildGrowthPhase;
  growthDaysRemaining: number;
  adultGraduationDay: number | null;
  adultPawnId: string | null;
  graduatedToAdult: boolean;
}

export interface LiveColonyInnovationView {
  id: string;
  title: string;
  domain: ColonyInnovationDomain;
  summary: string;
  proposerId: string;
  proposerName: string;
  proposedDay: number;
  status: ColonyInnovationStatus;
  progressPct: number;
  fundingCount: number;
  cost: ColonyInnovationCost;
  breakthroughDay: number | null;
}

export interface LiveDynastyInnovSnapshot {
  initialized: boolean;
  dynastyUnlocked: boolean;
  innovationUnlocked: boolean;
  dynastyUnlockDay: number;
  innovationUnlockDay: number;
  day: number;
  lastEvaluatedDay: number;
  lastEvaluatedBucket: number;
  totalWeddings: number;
  totalGraduations: number;
  totalBreakthroughs: number;
  marriages: LiveDynastyMarriageView[];
  children: LiveDynastyChildView[];
  innovations: LiveColonyInnovationView[];
  digest: string;
  saveBytes: number;
}

export interface FundLiveColonyInnovationResult {
  ok: boolean;
  reason:
    | 'funded'
    | 'breakthrough'
    | 'too_early'
    | 'proposal_not_found'
    | 'already_completed'
    | 'insufficient_resources';
  proposalId: string;
  title?: string;
  status?: ColonyInnovationStatus;
  progressPct: number;
  breakthroughReached: boolean;
  costPaid: ColonyInnovationCost;
  summary: string;
}

interface ColonyInnovationSpec {
  id: string;
  title: string;
  domain: ColonyInnovationDomain;
  summary: string;
  cost: ColonyInnovationCost;
}

const COLONY_INNOVATION_CATALOG: readonly ColonyInnovationSpec[] = [
  {
    id: 'thermal-reclaim',
    title: 'Thermal Reclaim Loop',
    domain: 'energy',
    summary: 'Recaptures forge waste heat to stabilize winter workshops.',
    cost: { wood: 25, steel: 30, silver: 35, component: 1 },
  },
  {
    id: 'hydro-seed-vault',
    title: 'Hydroponic Seed Vault',
    domain: 'agriculture',
    summary: 'Preserves high-yield frontier cultivars against cold snaps.',
    cost: { wood: 40, steel: 20, silver: 30, component: 1 },
  },
  {
    id: 'modular-triage-kit',
    title: 'Modular Field Triage Kit',
    domain: 'medicine',
    summary: 'Standardizes sterile splint and salve kits for faster recovery.',
    cost: { wood: 15, steel: 25, silver: 40, component: 2 },
  },
  {
    id: 'bastion-optic-relay',
    title: 'Perimeter Optic Relay',
    domain: 'defense',
    summary: 'Links watchtower mirrors for earlier flank raid warnings.',
    cost: { wood: 20, steel: 35, silver: 45, component: 2 },
  },
  {
    id: 'alloy-loom-press',
    title: 'Composite Alloy Press',
    domain: 'industry',
    summary: 'Tempers lighter workshop tools from reclaimed frontier scrap.',
    cost: { wood: 30, steel: 40, silver: 35, component: 1 },
  },
  {
    id: 'civic-archive-press',
    title: 'Colony Chronicle Press',
    domain: 'civic',
    summary: 'Prints apprenticeship primers and settlement histories for students.',
    cost: { wood: 45, steel: 15, silver: 35, component: 1 },
  },
];

const DYNASTY_CHILD_STAGES: readonly DynastyChildStage[] = [
  'infant',
  'child',
  'apprentice',
  'young_adult',
];

const DYNASTY_CHILD_STAGE_LABELS: readonly string[] = [
  'Infant',
  'Child',
  'Apprentice',
  'Young Adult',
];

const DYNASTY_CHILD_NAMES: readonly string[] = [
  'Sora',
  'Mina',
  'Taro',
  'Lina',
  'Kael',
  'Nora',
  'Ewan',
  'Yuna',
  'Bram',
  'Cleo',
  'Oren',
  'Tessa',
];

const DYNASTY_INHERITED_TRAITS: readonly string[] = [
  'Quick Learner',
  'Steadfast',
  'Nimble Hands',
  'Keen Eye',
  'Warm Heart',
  'Iron Will',
];

const DYNASTY_WEDDING_VENUES: readonly string[] = [
  'Hearth Hall',
  'Colony Square',
  'Lantern Courtyard',
  'Timber Pavilion',
];

const DYNASTY_CHILD_SCHEDULE_WINDOW_SEC = 36;
const DYNASTY_CHILD_MAX_STEP_PER_QUARTER = 0.15;
const DYNASTY_CHILD_MAX_STEP_CAP = 0.34;
const DYNASTY_TEXT_ENCODER = new TextEncoder();

function roundChildCoord(v: number): number {
  return Math.round(Math.max(0, v) * 100) / 100;
}

function getDynastyInnovTimeBucket(s: GameState): number {
  const t = Number.isFinite(s.gameTime) ? Math.max(0, s.gameTime) : 0;
  return Math.floor(t + 1e-6);
}

function getDynastyChildQuarterBucket(s: GameState): number {
  const t = Number.isFinite(s.gameTime) ? Math.max(0, s.gameTime) : 0;
  return Math.floor(t * 4 + 4e-6);
}

function computeChildPersonalSeatOffset(childId: string): { dx: number; dy: number } {
  const seatSeed = hashStringSeed(`kid_seat|${childId}`);
  const dx = ((seatSeed % 121) - 60) / 100; // stable [-0.60..+0.60]
  const dy = (((seatSeed >>> 8) % 121) - 60) / 100; // stable [-0.60..+0.60]
  return { dx, dy };
}

function findNearestWalkableChildSpawn(
  s: GameState,
  rawX: number,
  rawY: number
): { x: number; y: number } {
  const maxX = Math.max(2, (s.width || 40) - 2);
  const maxY = Math.max(2, (s.height || 40) - 2);
  const clampedX = Math.max(1, Math.min(maxX, rawX));
  const clampedY = Math.max(1, Math.min(maxY, rawY));
  const tiles = s.tiles;
  if (!Array.isArray(tiles) || tiles.length === 0) {
    return { x: roundChildCoord(clampedX), y: roundChildCoord(clampedY) };
  }
  const baseTx = Math.max(1, Math.min(maxX, Math.floor(clampedX)));
  const baseTy = Math.max(1, Math.min(maxY, Math.floor(clampedY)));
  const baseTile = tiles[baseTy]?.[baseTx];
  if (baseTile && isTileWalkable(baseTile, 'colony')) {
    return { x: roundChildCoord(clampedX), y: roundChildCoord(clampedY) };
  }
  let found = false;
  let bestX = clampedX;
  let bestY = clampedY;
  let bestDistSq = Infinity;
  for (let r = 1; r <= 6; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const tx = baseTx + dx;
        const ty = baseTy + dy;
        if (tx < 1 || tx > maxX || ty < 1 || ty > maxY) continue;
        const tile = tiles[ty]?.[tx];
        if (!tile || !isTileWalkable(tile, 'colony')) continue;
        const cx = tx + 0.5;
        const cy = ty + 0.5;
        const distSq = (cx - clampedX) * (cx - clampedX) + (cy - clampedY) * (cy - clampedY);
        if (!found || distSq < bestDistSq - 1e-9) {
          found = true;
          bestX = roundChildCoord(cx);
          bestY = roundChildCoord(cy);
          bestDistSq = distSq;
        }
      }
    }
    if (found) return { x: bestX, y: bestY };
  }
  return { x: roundChildCoord(clampedX), y: roundChildCoord(clampedY) };
}

function sanitizePlainLabel(text: string, maxLen: number): string {
  return text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function getInnovationSpecById(id: string): ColonyInnovationSpec {
  return (
    COLONY_INNOVATION_CATALOG.find((spec) => spec.id === id) ?? COLONY_INNOVATION_CATALOG[0]
  );
}

function childRankToStage(rank: number): DynastyChildStage {
  const clamped = Math.max(0, Math.min(3, Math.floor(rank)));
  return DYNASTY_CHILD_STAGES[clamped];
}

function childRankToLabel(rank: number): string {
  const clamped = Math.max(0, Math.min(3, Math.floor(rank)));
  return DYNASTY_CHILD_STAGE_LABELS[clamped];
}

function innovationRankToStatus(rank: number): ColonyInnovationStatus {
  if (rank >= 2) return 'completed';
  if (rank === 1) return 'in_progress';
  return 'proposed';
}

function computeChildStageRank(schoolingPct: number): 0 | 1 | 2 | 3 {
  if (schoolingPct >= 100) return 3;
  if (schoolingPct >= 55) return 2;
  if (schoolingPct >= 20) return 1;
  return 0;
}

const DYNASTY_CHILD_ACTIVITIES: readonly DynastyChildActivity[] = [
  'playing_courtyard',
  'shadowing_mentor',
  'light_errands',
  'schooling_desk',
];

const DYNASTY_CHILD_ACTIVITY_LABELS: Readonly<Record<DynastyChildActivity, string>> = {
  playing_courtyard: 'Playing in Courtyard',
  shadowing_mentor: 'Shadowing Mentor',
  light_errands: 'Running Light Errands',
  schooling_desk: 'Studying at Schooling Desk',
};

const DYNASTY_TRAIT_DESCRIPTIONS: Readonly<Record<string, string>> = {
  'Quick Learner': 'Absorbs frontier research and new skills rapidly.',
  Steadfast: 'Stays calm under pressure and excels at heavy construction and mining.',
  'Nimble Hands': 'Deft workshop hands that speed building and field repairs.',
  'Keen Eye': 'Sharp frontier aim suited for perimeter defense and scouting.',
  'Warm Heart': 'Uplifts colony morale and cares steadily for injured neighbors.',
  'Iron Will': 'Endures long frontier shifts with strong resilience.',
};

function childActivityIndexToId(code: number | undefined): DynastyChildActivity {
  const clamped = Math.max(0, Math.min(3, Math.floor(code ?? 0)));
  return DYNASTY_CHILD_ACTIVITIES[clamped];
}

function childActivityToRoamingZone(activity: DynastyChildActivity): DynastyChildRoamingZone {
  if (activity === 'shadowing_mentor' || activity === 'schooling_desk') return 'workshop';
  if (activity === 'light_errands') return 'home';
  return 'courtyard';
}

function computeChildGrowthPhase(
  ageDays: number,
  graduatedToAdult: boolean
): DynastyChildGrowthPhase {
  if (graduatedToAdult || ageDays >= LIVE_CHILD_ADULT_GRADUATION_DAYS) return 'adult';
  if (ageDays >= 5) return 'apprentice';
  if (ageDays >= 2) return 'child';
  return 'infant';
}

function findColonyChildAnchors(s: GameState): {
  courtyard: { x: number; y: number };
  workshop: { x: number; y: number };
  home: { x: number; y: number };
  schoolhouse?: { x: number; y: number };
} {
  const cx = Math.max(3, Math.min((s.width || 40) - 4, Math.floor((s.width || 40) / 2)));
  const cy = Math.max(3, Math.min((s.height || 40) - 4, Math.floor((s.height || 40) / 2)));
  let courtyard = { x: cx, y: cy };
  let workshop = { x: Math.min((s.width || 40) - 3, cx + 2), y: Math.max(2, cy - 2) };
  let home = { x: Math.max(2, cx - 3), y: Math.max(2, cy - 2) };
  let schoolhouse: { x: number; y: number } | undefined;
  let foundCourtyard = false;
  let foundWorkshop = false;
  let foundHome = false;

  const idx = getColonyIndex(s);
  const desks = idx.structureTiles.school_desk;
  if (desks && desks.length > 0) {
    const deskTile =
      desks.find(
        (t) => t.structure && t.structure.hp > 0 && isTileEnclosed(s, t.x, t.y)
      ) ?? desks.find((t) => t.structure && t.structure.hp > 0);
    if (deskTile) {
      schoolhouse = { x: deskTile.x, y: deskTile.y };
    }
  }

  const tiles = s.tiles;
  if (Array.isArray(tiles)) {
    for (let y = 1; y < tiles.length - 1; y++) {
      const row = tiles[y];
      if (!Array.isArray(row)) continue;
      for (let x = 1; x < row.length - 1; x++) {
        const stType = row[x]?.structure?.type;
        if (!stType) continue;
        if (!foundCourtyard && (stType === 'hearth_cafe' || stType === 'table' || stType === 'campfire')) {
          courtyard = { x, y };
          foundCourtyard = true;
        } else if (!foundWorkshop && (stType === 'research_bench' || stType === 'forge' || stType === 'machining_table')) {
          workshop = { x, y };
          foundWorkshop = true;
        } else if (!foundHome && stType === 'bed') {
          home = { x, y };
          foundHome = true;
        }
        if (foundCourtyard && foundWorkshop && foundHome) break;
      }
      if (foundCourtyard && foundWorkshop && foundHome) break;
    }
  }
  return schoolhouse ? { courtyard, workshop, home, schoolhouse } : { courtyard, workshop, home };
}

function computeDeterministicChildActivityAndPos(
  s: GameState,
  child: CompactDynastyChildEntry,
  day: number,
  bucketSec: number,
  anchors: {
    courtyard: { x: number; y: number };
    workshop: { x: number; y: number };
    home: { x: number; y: number };
    schoolhouse?: { x: number; y: number };
  },
  maxStepTiles: number
): { ac: 0 | 1 | 2 | 3; x: number; y: number } {
  const maxX = Math.max(2, (s.width || 40) - 2);
  const maxY = Math.max(2, (s.height || 40) - 2);
  const clampX = (v: number): number => Math.max(1, Math.min(maxX, v));
  const clampY = (v: number): number => Math.max(1, Math.min(maxY, v));
  const ageDays = Math.max(0, day - child.bd);

  const hour = Number.isFinite(s.hour) ? s.hour : 12;
  const isNight = hour < 6 || hour >= 20;
  const weatherType = String(s.weather?.type ?? 'clear').toLowerCase();
  const isBadWeather =
    weatherType === 'rain' ||
    weatherType === 'storm' ||
    weatherType === 'snow' ||
    weatherType === 'cold_snap';
  const shelterIndoors = isNight || isBadWeather;

  // Keep each child's activity & destination anchor stable for 36 game-seconds
  const scheduleBucket = Math.floor(Math.max(0, bucketSec) / DYNASTY_CHILD_SCHEDULE_WINDOW_SEC);
  const baseSeed = hashStringSeed(`${s.colonyName || 'New Horizon'}|kid_act|${child.id}|${day}`);

  let ac: 0 | 1 | 2 | 3 = 0;
  if (shelterIndoors) {
    ac = anchors.schoolhouse && ageDays >= 2 ? 3 : 2;
  } else if (ageDays < 2) {
    const infantPool: readonly (0 | 2)[] = [0, 2];
    ac = infantPool[(baseSeed + scheduleBucket) % infantPool.length];
  } else if (ageDays < 5) {
    const childPool: readonly (0 | 2 | 3)[] = [3, 0, 2];
    ac = childPool[(baseSeed + scheduleBucket) % childPool.length];
  } else {
    const appPool: readonly (0 | 1 | 2 | 3)[] = [3, 1, 0, 2];
    ac = appPool[(baseSeed + scheduleBucket) % appPool.length];
  }

  const hasValidPos =
    typeof child.x === 'number' &&
    Number.isFinite(child.x) &&
    typeof child.y === 'number' &&
    Number.isFinite(child.y);
  const seat = computeChildPersonalSeatOffset(child.id);
  const stepCap = Math.max(0, Math.min(DYNASTY_CHILD_MAX_STEP_CAP, maxStepTiles));

  // If graduated to a real working adult pawn, follow liveAdult.x/y smoothly without snapping
  if (child.ap) {
    const liveAdult = (s.pawns ?? []).find((p) => p.id === child.ap && !p.dead);
    if (liveAdult && Number.isFinite(liveAdult.x) && Number.isFinite(liveAdult.y)) {
      const targetX = roundChildCoord(clampX(liveAdult.x));
      const targetY = roundChildCoord(clampY(liveAdult.y));
      if (!hasValidPos) {
        return { ac, x: targetX, y: targetY };
      }
      const curX = clampX(child.x as number);
      const curY = clampY(child.y as number);
      const dx = targetX - curX;
      const dy = targetY - curY;
      const dist = Math.hypot(dx, dy);
      if (dist <= 0.01 || stepCap <= 0) {
        return { ac, x: roundChildCoord(curX), y: roundChildCoord(curY) };
      }
      if (dist <= stepCap) {
        return { ac, x: targetX, y: targetY };
      }
      const ratio = stepCap / dist;
      return {
        ac,
        x: roundChildCoord(clampX(curX + dx * ratio)),
        y: roundChildCoord(clampY(curY + dy * ratio)),
      };
    }
  }

  // On child birth or missing initial coordinates, place directly at schoolhouse ?? home ?? courtyard
  if (!hasValidPos) {
    const initAnchor = anchors.schoolhouse ?? anchors.home ?? anchors.courtyard;
    return {
      ac,
      x: roundChildCoord(clampX(initAnchor.x + seat.dx)),
      y: roundChildCoord(clampY(initAnchor.y + seat.dy)),
    };
  }

  // Resolve continuous walk destination anchor with weather/night & activity awareness
  let anchor = anchors.courtyard;
  if (shelterIndoors) {
    anchor = anchors.schoolhouse ?? anchors.home ?? anchors.courtyard;
  } else if (ac === 3) {
    anchor = anchors.schoolhouse ?? anchors.workshop;
  } else if (ac === 0) {
    anchor = anchors.courtyard;
  } else if (ac === 1) {
    const mentorPawn = child.m
      ? (s.pawns ?? []).find((p) => p.id === child.m && !p.dead && !p.downed)
      : undefined;
    anchor =
      mentorPawn && Number.isFinite(mentorPawn.x) && Number.isFinite(mentorPawn.y)
        ? { x: clampX(mentorPawn.x), y: clampY(mentorPawn.y) }
        : anchors.workshop;
  } else if (ac === 2) {
    anchor = anchors.home;
  }

  const targetX = clampX(anchor.x + seat.dx);
  const targetY = clampY(anchor.y + seat.dy);
  const curX = clampX(child.x as number);
  const curY = clampY(child.y as number);
  const dx = targetX - curX;
  const dy = targetY - curY;
  const dist = Math.hypot(dx, dy);

  if (dist <= 0.01 || stepCap <= 0) {
    return {
      ac,
      x: roundChildCoord(curX),
      y: roundChildCoord(curY),
    };
  }
  if (dist <= stepCap) {
    return {
      ac,
      x: roundChildCoord(targetX),
      y: roundChildCoord(targetY),
    };
  }
  const ratio = stepCap / dist;
  return {
    ac,
    x: roundChildCoord(clampX(curX + dx * ratio)),
    y: roundChildCoord(clampY(curY + dy * ratio)),
  };
}

function spawnGraduatedDynastyAdultPawn(
  s: GameState,
  child: CompactDynastyChildEntry,
  day: number
): Pawn {
  const pawnId = `dyn-${child.id}`.slice(0, 14);
  const existingPawn = (s.pawns ?? []).find((p) => p.id === pawnId);
  if (existingPawn) {
    return existingPawn;
  }

  const colonyPawns = (s.pawns ?? []).filter((p) => p.faction === 'colony');
  const parentA = colonyPawns.find((p) => sanitizePlainLabel(p.name, 16) === child.pa);
  const parentB = colonyPawns.find((p) => sanitizePlainLabel(p.name, 16) === child.pb);
  const mentor = child.m ? colonyPawns.find((p) => p.id === child.m) : undefined;
  const template = parentA ?? parentB ?? mentor ?? colonyPawns[0];

  const inheritSkill = (key: keyof Pawn['skills'], base: number): number => {
    const vals: number[] = [];
    if (parentA?.skills?.[key] !== undefined) vals.push(parentA.skills[key]);
    if (parentB?.skills?.[key] !== undefined) vals.push(parentB.skills[key]);
    if (mentor?.skills?.[key] !== undefined) vals.push(mentor.skills[key]);
    if (vals.length === 0) return base;
    const avg = Math.round(vals.reduce((sum, v) => sum + v, 0) / vals.length);
    return Math.max(3, Math.min(12, avg));
  };

  const skills: Pawn['skills'] = {
    shooting: inheritSkill('shooting', 5),
    melee: inheritSkill('melee', 5),
    construction: inheritSkill('construction', 6),
    mining: inheritSkill('mining', 5),
    growing: inheritSkill('growing', 5),
    cooking: inheritSkill('cooking', 5),
    medical: inheritSkill('medical', 4),
    intellectual: inheritSkill('intellectual', 6),
  };

  if (child.tr === 'Quick Learner') skills.intellectual = Math.min(14, skills.intellectual + 2);
  else if (child.tr === 'Steadfast') skills.mining = Math.min(14, skills.mining + 2);
  else if (child.tr === 'Nimble Hands') skills.construction = Math.min(14, skills.construction + 2);
  else if (child.tr === 'Keen Eye') skills.shooting = Math.min(14, skills.shooting + 2);
  else if (child.tr === 'Warm Heart') skills.medical = Math.min(14, skills.medical + 2);
  else if (child.tr === 'Iron Will') skills.melee = Math.min(14, skills.melee + 2);

  const fallbackAnchors = findColonyChildAnchors(s);
  const fallbackAnchor =
    fallbackAnchors.schoolhouse ?? fallbackAnchors.home ?? fallbackAnchors.courtyard;
  const rawSpawnX =
    typeof child.x === 'number' && Number.isFinite(child.x) ? child.x : fallbackAnchor.x;
  const rawSpawnY =
    typeof child.y === 'number' && Number.isFinite(child.y) ? child.y : fallbackAnchor.y;
  const walkableSpawn = findNearestWalkableChildSpawn(s, rawSpawnX, rawSpawnY);
  const spawnX = walkableSpawn.x;
  const spawnY = walkableSpawn.y;

  const familyIds: string[] = [];
  if (parentA) familyIds.push(parentA.id);
  if (parentB && !familyIds.includes(parentB.id)) familyIds.push(parentB.id);

  const graduatedPawn: Pawn = {
    id: pawnId,
    name: child.n,
    faction: 'colony',
    x: spawnX,
    y: spawnY,
    hp: 100,
    maxHp: 100,
    bleeding: 0,
    downed: false,
    dead: false,
    age: 18,
    isYouth: false,
    familyIds,
    mentorId: child.m,
    backstory: `Raised in the colony by ${child.pa} and ${child.pb}${child.mn ? `, mentored by ${child.mn}` : ''}.`,
    skinColor: template?.skinColor ?? '#e0b899',
    shirtColor: template?.shirtColor ?? '#3b82f6',
    hairColor: template?.hairColor ?? '#3f2a1d',
    food: 88,
    rest: 88,
    joy: 80,
    social: 80,
    comfort: 75,
    mood: 84,
    targetMood: 84,
    thoughts: [],
    memories: [],
    mentalBreakUntil: 0,
    trait: child.tr,
    traitDesc:
      DYNASTY_TRAIT_DESCRIPTIONS[child.tr] ?? 'Raised in the colony with strong frontier instincts.',
    skills,
    roles: {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: skills.medical >= 5,
      hauler: true,
      researcher: skills.intellectual >= 6,
    },
    weapon: 'knife',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Ready for colony work' },
    facing: 1,
    bobPhase: 0,
  };

  s.pawns.push(graduatedPawn);
  return graduatedPawn;
}

function encodeCompactDynastyInnovForSave(
  raw: CompactLiveDynastyInnovSave,
  aggressivePrune = false,
  stage2 = false
): CompactLiveDynastyInnovSave {
  const maxMarriages = stage2 ? 1 : aggressivePrune ? 2 : 3;
  const maxInnovations = stage2 ? 2 : 3;
  const byteBudget = stage2 ? 640 : aggressivePrune ? 820 : LIVE_DYNASTY_INNOV_MAX_BYTES;
  const rawChildren = Array.isArray(raw.c) ? raw.c : [];
  const selectedChildren = rawChildren.slice(-3);

  const rawInnovs = Array.isArray(raw.i) ? raw.i : [];
  let selectedInnovs = rawInnovs.slice(-maxInnovations);
  if (aggressivePrune && rawInnovs.length > maxInnovations) {
    const activeInnovs = rawInnovs.filter((e) => e.st === 1);
    const unlockedInnovs = rawInnovs.filter((e) => e.st === 2);
    const proposedInnovs = rawInnovs.filter((e) => e.st !== 1 && e.st !== 2);
    selectedInnovs = [
      ...activeInnovs,
      ...unlockedInnovs.slice(-maxInnovations),
      ...proposedInnovs.slice(-1),
    ].slice(0, maxInnovations);
  }

  const out: CompactLiveDynastyInnovSave = {
    v: LIVE_DYNASTY_INNOV_SAVE_VERSION,
    d: Math.max(1, Math.floor(raw.d || 1)),
    lb: Math.max(0, Math.floor(raw.lb || 0)),
    tw: Math.max(0, Math.floor(raw.tw || 0)),
    tg: Math.max(0, Math.floor(raw.tg || 0)),
    tb: Math.max(0, Math.floor(raw.tb || 0)),
    m: (Array.isArray(raw.m) ? raw.m.slice(-maxMarriages) : []).map((entry) => ({
      id: String(entry.id || 'w1').slice(0, 12),
      a: String(entry.a || '').slice(0, 24),
      an: sanitizePlainLabel(String(entry.an || 'Colonist'), stage2 ? 14 : 18),
      b: String(entry.b || '').slice(0, 24),
      bn: sanitizePlainLabel(String(entry.bn || 'Colonist'), stage2 ? 14 : 18),
      d: Math.max(1, Math.floor(entry.d || 1)),
      h: sanitizePlainLabel(String(entry.h || 'Founders House'), stage2 ? 14 : 22),
      v: sanitizePlainLabel(String(entry.v || 'Hearth Hall'), stage2 ? 14 : 18),
    })),
    c: selectedChildren.map((entry) => {
      const sc = Math.max(0, Math.min(100, Math.round(entry.sc || 0)));
      const st = Math.max(0, Math.min(3, Math.floor(entry.st ?? computeChildStageRank(sc)))) as
        | 0
        | 1
        | 2
        | 3;
      const item: CompactDynastyChildEntry = {
        id: String(entry.id || 'c1').slice(0, 12),
        n: sanitizePlainLabel(String(entry.n || 'Sora'), 16),
        pa: sanitizePlainLabel(String(entry.pa || 'Parent'), stage2 ? 12 : 16),
        pb: sanitizePlainLabel(String(entry.pb || 'Parent'), stage2 ? 12 : 16),
        bd: Math.max(1, Math.floor(entry.bd || 1)),
        st,
        sc,
        tr: sanitizePlainLabel(String(entry.tr || 'Quick Learner'), stage2 ? 14 : 18),
      };
      if (typeof entry.m === 'string' && entry.m.length > 0) {
        item.m = entry.m.slice(0, 24);
      }
      if (typeof entry.mn === 'string' && entry.mn.length > 0) {
        item.mn = sanitizePlainLabel(entry.mn, 16);
      }
      if (typeof entry.gd === 'number' && Number.isFinite(entry.gd) && entry.gd >= 1) {
        item.gd = Math.floor(entry.gd);
      }
      if (typeof entry.ac === 'number' && Number.isFinite(entry.ac)) {
        item.ac = Math.max(0, Math.min(3, Math.floor(entry.ac))) as 0 | 1 | 2 | 3;
      }
      if (typeof entry.x === 'number' && Number.isFinite(entry.x)) {
        item.x = roundChildCoord(entry.x);
      }
      if (typeof entry.y === 'number' && Number.isFinite(entry.y)) {
        item.y = roundChildCoord(entry.y);
      }
      if (typeof entry.ap === 'string' && entry.ap.length > 0) {
        item.ap = entry.ap.slice(0, 16);
      }
      if (typeof entry.ad === 'number' && Number.isFinite(entry.ad) && entry.ad >= 1) {
        item.ad = Math.floor(entry.ad);
      }
      return item;
    }),
    i: selectedInnovs.map((entry) => {
      const pr = Math.max(0, Math.min(100, Math.round(entry.pr || 0)));
      const st = Math.max(0, Math.min(2, Math.floor(entry.st ?? (pr >= 100 ? 2 : 0)))) as
        | 0
        | 1
        | 2;
      const item: CompactColonyInnovationEntry = {
        id: String(entry.id || COLONY_INNOVATION_CATALOG[0].id).slice(0, 22),
        pid: String(entry.pid || '').slice(0, 24),
        pn: sanitizePlainLabel(String(entry.pn || 'Colonist'), stage2 ? 14 : 18),
        d: Math.max(1, Math.floor(entry.d || 1)),
        st,
        pr,
        fc: Math.max(0, Math.floor(entry.fc || 0)),
      };
      if (typeof entry.bd === 'number' && Number.isFinite(entry.bd) && entry.bd >= 1) {
        item.bd = Math.floor(entry.bd);
      }
      return item;
    }),
  };

  while (DYNASTY_TEXT_ENCODER.encode(JSON.stringify(out)).length >= byteBudget) {
    if (out.m.length > (stage2 ? 0 : 1)) {
      out.m.shift();
    } else if (out.i.length > 1) {
      const dropInnovIdx = out.i.findIndex((inv) => inv.st !== 1);
      if (dropInnovIdx >= 0) out.i.splice(dropInnovIdx, 1);
      else out.i.shift();
    } else if (
      DYNASTY_TEXT_ENCODER.encode(JSON.stringify(out)).length >= LIVE_DYNASTY_INNOV_MAX_BYTES &&
      out.c.length > 1
    ) {
      out.c.shift();
    } else {
      break;
    }
  }
  return out;
}

function recordDynastyInnovThoughtAndChronicle(
  s: GameState,
  opts: {
    actorId: string;
    actorName: string;
    category: AiThoughtCategory;
    title: string;
    headline: string;
    plan: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 12)));
  const mayor = resolveCurrentMayor(s);
  const leaderName = sanitizePlainLabel(mayor.name ?? 'Colony Steward', 24);
  const cleanTitle = sanitizePlainLabel(opts.title, 96);
  const cleanHeadline = sanitizePlainLabel(opts.headline, 180);
  const cleanSituation = sanitizePlainLabel(opts.situation, 160);
  const cleanDecision = sanitizePlainLabel(opts.decision, 120);
  const cleanOutcome = sanitizePlainLabel(opts.outcome, 160);

  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: opts.actorId,
    actorName: opts.actorName,
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.category,
    situation: cleanSituation,
    optionsConsidered: [
      { label: cleanDecision, score: 92, chosen: true },
      {
        label: 'Defer colony milestone and keep routine schedule',
        score: 28,
        rejectedReason: 'Settlement readiness and community morale support advancing this milestone',
      },
    ],
    decision: cleanDecision,
    actionTaken: cleanHeadline,
    outcome: cleanOutcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: opts.actorId,
    speakerName: opts.actorName,
    speakerRole: 'Specialist AI',
    targetName: leaderName,
    intent: 'report',
    message: cleanHeadline,
    linkedDecisionId,
  });
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: mayor.id ?? 'colony_steward',
    speakerName: leaderName,
    speakerRole: 'Leader AI',
    targetName: opts.actorName,
    intent: 'approval',
    message: cleanOutcome,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);
  announceWave32Chronicle(s, cleanTitle, cleanHeadline, 'ring', opts.plan);
}

function hasResourcesForCost(s: GameState, cost: ColonyInnovationCost, multiplier = 1): boolean {
  const r = s.resources;
  return (
    (r.wood ?? 0) >= cost.wood * multiplier &&
    (r.steel ?? 0) >= cost.steel * multiplier &&
    (r.silver ?? 0) >= cost.silver * multiplier &&
    (r.component ?? 0) >= cost.component * multiplier
  );
}

function deductInnovationCost(s: GameState, cost: ColonyInnovationCost): void {
  s.resources.wood = Math.max(0, (s.resources.wood ?? 0) - cost.wood);
  s.resources.steel = Math.max(0, (s.resources.steel ?? 0) - cost.steel);
  s.resources.silver = Math.max(0, (s.resources.silver ?? 0) - cost.silver);
  s.resources.component = Math.max(0, (s.resources.component ?? 0) - cost.component);
}

function pickDeterministicMentor(
  adults: Pawn[],
  excludeNames: readonly string[]
): { id: string; name: string } | null {
  if (adults.length === 0) return null;
  const preferred = adults.filter(
    (p) => !excludeNames.includes(sanitizePlainLabel(p.name, 18))
  );
  const pool = preferred.length > 0 ? preferred : adults;
  const sorted = [...pool].sort(
    (a, b) =>
      (b.skills.intellectual + b.skills.construction) -
        (a.skills.intellectual + a.skills.construction) || a.id.localeCompare(b.id)
  );
  const chosen = sorted[0];
  return chosen ? { id: chosen.id, name: sanitizePlainLabel(chosen.name, 16) } : null;
}

function pickWeddingVenue(s: GameState, seed: number): string {
  const idx = getColonyIndex(s);
  if ((idx.structureCounts.hearth_cafe ?? 0) > 0) return 'Hearth Hall';
  if ((idx.structureCounts.tavern_bar ?? 0) > 0) return 'Tavern Courtyard';
  if ((idx.structureCounts.game_hall ?? 0) > 0) return 'Festival Hall';
  return DYNASTY_WEDDING_VENUES[seed % DYNASTY_WEDDING_VENUES.length];
}

function buildDynastyInnovDigest(
  initialized: boolean,
  day: number,
  marriages: LiveDynastyMarriageView[],
  children: LiveDynastyChildView[],
  innovations: LiveColonyInnovationView[]
): string {
  if (!initialized) {
    return `Dynasty ceremonies open on Day ${LIVE_DYNASTY_START_DAY} and Colony Innovations open on Day ${LIVE_INNOVATION_START_DAY} (currently Day ${day}).`;
  }
  const activeInnov = innovations.filter((x) => x.status !== 'completed').length;
  const doneInnov = innovations.filter((x) => x.status === 'completed').length;
  return `Day ${day}: ${marriages.length} marriage${marriages.length === 1 ? '' : 's'}, ${children.length} youth in schooling, ${activeInnov} active and ${doneInnov} completed frontier innovation${doneInnov === 1 ? '' : 's'}.`;
}

/**
 * Pure read-only snapshot of Wave 43 Live Dynasty (Marriages/Children/Schooling)
 * and Colony Innovation Proposals. Never mutates `s` or creates `livingExpansion`
 * on Day 1-11 saves.
 */
export function getLiveDynastyInnovSnapshot(s: GameState): LiveDynastyInnovSnapshot {
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.dynastyInnov ?? aug.wave43DynastyInnov;
  const initialized = Boolean(persisted);
  const day = Math.max(1, Math.floor(s.day ?? 1));

  const marriages: LiveDynastyMarriageView[] = (persisted?.m ?? []).map((entry) => ({
    id: entry.id,
    partnerAId: entry.a,
    partnerAName: entry.an,
    partnerBId: entry.b,
    partnerBName: entry.bn,
    weddingDay: entry.d,
    houseName: entry.h,
    venue: entry.v,
  }));

  const defaultCx = Math.max(1, Math.floor((s.width || 40) / 2));
  const defaultCy = Math.max(1, Math.floor((s.height || 40) / 2));
  const children: LiveDynastyChildView[] = (persisted?.c ?? []).map((entry) => {
    const rank = Math.max(0, Math.min(3, Math.floor(entry.st))) as 0 | 1 | 2 | 3;
    const ageDays = Math.max(0, day - entry.bd);
    const activity = childActivityIndexToId(entry.ac);
    const adultPawnId = typeof entry.ap === 'string' && entry.ap.length > 0 ? entry.ap : null;
    const graduatedToAdult = Boolean(adultPawnId);
    const growthPhase = computeChildGrowthPhase(ageDays, graduatedToAdult);
    return {
      id: entry.id,
      name: entry.n,
      parentAName: entry.pa,
      parentBName: entry.pb,
      birthDay: entry.bd,
      ageDays,
      stage: childRankToStage(rank),
      stageRank: rank,
      stageLabel: childRankToLabel(rank),
      schoolingPct: Math.max(0, Math.min(100, Math.round(entry.sc))),
      inheritedTrait: entry.tr,
      mentorId: entry.m ?? null,
      mentorName: entry.mn ?? null,
      graduatedDay: typeof entry.gd === 'number' ? entry.gd : null,
      activity,
      activityLabel: DYNASTY_CHILD_ACTIVITY_LABELS[activity],
      x: typeof entry.x === 'number' && Number.isFinite(entry.x) ? entry.x : defaultCx,
      y: typeof entry.y === 'number' && Number.isFinite(entry.y) ? entry.y : defaultCy,
      roamingZone: childActivityToRoamingZone(activity),
      growthPhase,
      growthDaysRemaining: graduatedToAdult
        ? 0
        : Math.max(0, LIVE_CHILD_ADULT_GRADUATION_DAYS - ageDays),
      adultGraduationDay: typeof entry.ad === 'number' ? entry.ad : null,
      adultPawnId,
      graduatedToAdult,
    };
  });

  const innovations: LiveColonyInnovationView[] = (persisted?.i ?? []).map((entry) => {
    const spec = getInnovationSpecById(entry.id);
    const rank = Math.max(0, Math.min(2, Math.floor(entry.st))) as 0 | 1 | 2;
    return {
      id: entry.id,
      title: spec.title,
      domain: spec.domain,
      summary: spec.summary,
      proposerId: entry.pid,
      proposerName: entry.pn,
      proposedDay: entry.d,
      status: innovationRankToStatus(rank),
      progressPct: Math.max(0, Math.min(100, Math.round(entry.pr))),
      fundingCount: Math.max(0, Math.floor(entry.fc)),
      cost: { ...spec.cost },
      breakthroughDay: typeof entry.bd === 'number' ? entry.bd : null,
    };
  });

  const saveBytes = persisted
    ? new TextEncoder().encode(JSON.stringify(encodeCompactDynastyInnovForSave(persisted))).length
    : 0;

  return {
    initialized,
    dynastyUnlocked: day >= LIVE_DYNASTY_START_DAY || initialized,
    innovationUnlocked: day >= LIVE_INNOVATION_START_DAY || innovations.length > 0,
    dynastyUnlockDay: LIVE_DYNASTY_START_DAY,
    innovationUnlockDay: LIVE_INNOVATION_START_DAY,
    day,
    lastEvaluatedDay: persisted ? persisted.d : 0,
    lastEvaluatedBucket: persisted ? persisted.lb : 0,
    totalWeddings: persisted ? persisted.tw : 0,
    totalGraduations: persisted ? persisted.tg : 0,
    totalBreakthroughs: persisted ? persisted.tb : 0,
    marriages,
    children,
    innovations,
    digest: buildDynastyInnovDigest(initialized, day, marriages, children, innovations),
    saveBytes,
  };
}

/**
 * Paid real-cost action to fund an open Colony Innovation Proposal using colony reserves.
 * Strictly zero freebies: fails cleanly with 0 resource deduction when reserves are insufficient
 * or when called before Day 14 on an uninitialized colony.
 */
export function fundLiveColonyInnovation(
  s: GameState,
  proposalId: string
): FundLiveColonyInnovationResult {
  const zeroCost: ColonyInnovationCost = { wood: 0, steel: 0, silver: 0, component: 0 };
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const existing = aug.livingExpansion?.dynastyInnov ?? aug.wave43DynastyInnov;

  if (day < LIVE_INNOVATION_START_DAY && !existing) {
    return {
      ok: false,
      reason: 'too_early',
      proposalId,
      progressPct: 0,
      breakthroughReached: false,
      costPaid: zeroCost,
      summary: `Colony Innovation funding unlocks on Day ${LIVE_INNOVATION_START_DAY}.`,
    };
  }

  if (!existing) {
    return {
      ok: false,
      reason: 'proposal_not_found',
      proposalId,
      progressPct: 0,
      breakthroughReached: false,
      costPaid: zeroCost,
      summary: 'No active Colony Innovation proposal exists yet.',
    };
  }

  const nextState: CompactLiveDynastyInnovSave = encodeCompactDynastyInnovForSave({
    ...existing,
    m: existing.m.map((x) => ({ ...x })),
    c: existing.c.map((x) => ({ ...x })),
    i: existing.i.map((x) => ({ ...x })),
  });

  const target = nextState.i.find((item) => item.id === proposalId);
  if (!target) {
    return {
      ok: false,
      reason: 'proposal_not_found',
      proposalId,
      progressPct: 0,
      breakthroughReached: false,
      costPaid: zeroCost,
      summary: `Innovation proposal ${sanitizePlainLabel(proposalId, 24)} was not found.`,
    };
  }

  const spec = getInnovationSpecById(target.id);
  if (target.st === 2 || target.pr >= 100) {
    return {
      ok: false,
      reason: 'already_completed',
      proposalId,
      title: spec.title,
      status: 'completed',
      progressPct: 100,
      breakthroughReached: false,
      costPaid: zeroCost,
      summary: `${spec.title} has already achieved a breakthrough.`,
    };
  }

  if (!hasResourcesForCost(s, spec.cost, 1)) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      proposalId,
      title: spec.title,
      status: innovationRankToStatus(target.st),
      progressPct: target.pr,
      breakthroughReached: false,
      costPaid: zeroCost,
      summary: `Insufficient colony reserves to fund ${spec.title} (requires ${spec.cost.wood} wood, ${spec.cost.steel} steel, ${spec.cost.silver} silver, ${spec.cost.component} component).`,
    };
  }

  deductInnovationCost(s, spec.cost);
  target.fc += 1;
  target.pr = Math.min(100, target.pr + 50);
  const breakthroughReached = target.pr >= 100;
  target.st = breakthroughReached ? 2 : 1;
  if (breakthroughReached) {
    target.bd = day;
    nextState.tb += 1;
    recordDynastyInnovThoughtAndChronicle(s, {
      actorId: 'colony_innovation_lead',
      actorName: 'Frontier Innovation Lead AI',
      category: 'innovation',
      title: `Innovation Breakthrough: ${spec.title}`,
      headline: `${target.pn} completed the ${spec.title} experiment using real colony reserves. ${spec.summary}`,
      plan: `w43_innov_done_${target.id}_${day}`,
      situation: `Day ${day} funded frontier experiment ${spec.title} reached 100% completion.`,
      decision: `Certify ${spec.title} breakthrough for colony adoption`,
      outcome: `${spec.summary} Total colony breakthroughs: ${nextState.tb}.`,
    });
  } else {
    recordDynastyInnovThoughtAndChronicle(s, {
      actorId: 'colony_innovation_lead',
      actorName: 'Frontier Innovation Lead AI',
      category: 'innovation',
      title: `Innovation Funded: ${spec.title}`,
      headline: `Colony reserves funded ${spec.title} (${target.pr}% progress), proposed by ${target.pn}.`,
      plan: `w43_innov_fund_${target.id}_${target.fc}`,
      situation: `Day ${day} colony reserves allocated ${spec.cost.steel} steel and ${spec.cost.silver} silver to ${spec.title}.`,
      decision: `Fund ${spec.title} frontier experiment`,
      outcome: `${spec.title} is now in progress at ${target.pr}% completion.`,
    });
  }

  nextState.d = Math.max(nextState.d, day);
  nextState.lb = Math.max(nextState.lb, getDynastyInnovTimeBucket(s));
  const compact = encodeCompactDynastyInnovForSave(nextState);
  const exp = ensureLivingExpansionStorage(s);
  exp.dynastyInnov = compact;
  aug.wave43DynastyInnov = compact;

  return {
    ok: true,
    reason: breakthroughReached ? 'breakthrough' : 'funded',
    proposalId,
    title: spec.title,
    status: innovationRankToStatus(target.st),
    progressPct: target.pr,
    breakthroughReached,
    costPaid: { ...spec.cost },
    summary: breakthroughReached
      ? `${spec.title} reached 100% breakthrough!`
      : `${spec.title} funded to ${target.pr}% progress.`,
  };
}

/**
 * Deterministic 1-day / 1s-bucket live Dynasty (Marriages/Children/Schooling)
 * and Colony Innovation Proposals stepper.
 * Strictly untouched on Day 1-11 (innovations untouched on Day 1-13).
 * Guarantees zero-RNG determinism and exact 30Hz === 60Hz parity.
 */
function stepLiveWave43DynastyInnov(s: GameState, clock: BridgeRuntimeClock): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const existing = aug.livingExpansion?.dynastyInnov ?? aug.wave43DynastyInnov;

  // Strictly untouched on Day 1-11 unless already persisted
  if (day < LIVE_DYNASTY_START_DAY && !existing) {
    return;
  }

  const quarterSec = getDynastyChildQuarterBucket(s);
  const bucketSec = Math.floor(quarterSec / 4);
  if (clock.lastDynastyInnovBucket === -Infinity && existing) {
    clock.lastDynastyInnovBucket = existing.lb;
  }
  if (clock.lastDynastyChildQuarterBucket === -Infinity && existing) {
    clock.lastDynastyChildQuarterBucket =
      bucketSec <= existing.lb ? quarterSec : existing.lb * 4 + 3;
  }

  const hasTrackedChildren = Boolean(existing && existing.c.length > 0);
  const isFirstInit = !existing;
  const isNewDay = Boolean(existing && day > existing.d);
  const isNewSecond = bucketSec > clock.lastDynastyInnovBucket;
  const isNewQuarter =
    hasTrackedChildren && quarterSec > clock.lastDynastyChildQuarterBucket;

  if (!isFirstInit && !isNewDay && !isNewSecond && !isNewQuarter) {
    return;
  }

  const prevQuarterBucket =
    clock.lastDynastyChildQuarterBucket === -Infinity
      ? quarterSec
      : clock.lastDynastyChildQuarterBucket;
  const elapsedQuarters = Math.max(0, quarterSec - prevQuarterBucket);
  if (bucketSec > clock.lastDynastyInnovBucket || isFirstInit || isNewDay) {
    clock.lastDynastyInnovBucket = bucketSec;
  }
  if (quarterSec > clock.lastDynastyChildQuarterBucket || isFirstInit || isNewDay) {
    clock.lastDynastyChildQuarterBucket = quarterSec;
  }

  const nextState: CompactLiveDynastyInnovSave = existing
    ? {
        v: LIVE_DYNASTY_INNOV_SAVE_VERSION,
        d: Math.max(existing.d, day),
        lb: Math.max(existing.lb, bucketSec),
        tw: existing.tw,
        tg: existing.tg,
        tb: existing.tb,
        m: existing.m.map((x) => ({ ...x })),
        c: existing.c.map((x) => ({ ...x })),
        i: existing.i.map((x) => ({ ...x })),
      }
    : {
        v: LIVE_DYNASTY_INNOV_SAVE_VERSION,
        d: day,
        lb: bucketSec,
        tw: 0,
        tg: 0,
        tb: 0,
        m: [],
        c: [],
        i: [],
      };

  // Run daily dynasty & innovation transitions strictly on first init or day rollover
  if (isFirstInit || isNewDay) {
    const aliveAdults = s.pawns
      .filter((p) => p.faction === 'colony' && !p.dead && !p.downed)
      .sort((a, b) => a.id.localeCompare(b.id));
    const raidActive = hasActiveColonyRaid(s);
    const idx = getColonyIndex(s);
    const hasSchoolDesk =
      (idx.structureCounts.research_bench ?? 0) > 0 || (idx.structureCounts.table ?? 0) > 0;
    const hasEnclosedSchoolhouse = countEnclosedOperationalSchoolDesks(s) > 0;

    // 1. Visible Marriage Ceremonies (Day 12+, peaceful colony, 2+ unmarried living adults)
    if (!raidActive && aliveAdults.length >= 2 && nextState.m.length < 3) {
      const marriedIds = new Set<string>();
      for (const m of nextState.m) {
        marriedIds.add(m.a);
        marriedIds.add(m.b);
      }
      const lastWedDay =
        nextState.m.length > 0 ? nextState.m[nextState.m.length - 1].d : 0;
      const canMarryToday = nextState.m.length === 0 || day - lastWedDay >= 4;
      const singles = aliveAdults.filter((p) => !marriedIds.has(p.id));
      if (canMarryToday && singles.length >= 2) {
        const partnerA = singles[0];
        const partnerB = singles[1];
        const wedNum = nextState.tw + 1;
        const nameA = sanitizePlainLabel(partnerA.name, 18);
        const nameB = sanitizePlainLabel(partnerB.name, 18);
        const firstWord = nameA.split(' ')[0] || 'Frontier';
        const houseName = sanitizePlainLabel(`House ${firstWord}`, 22);
        const seed = hashStringSeed(`${s.colonyName || 'New Horizon'}:${s.biome}|wed|${day}|${partnerA.id}|${partnerB.id}`);
        const venue = pickWeddingVenue(s, seed);

        nextState.tw = wedNum;
        nextState.m.push({
          id: `w${wedNum}`,
          a: partnerA.id,
          an: nameA,
          b: partnerB.id,
          bn: nameB,
          d: day,
          h: houseName,
          v: venue,
        });

        recordDynastyInnovThoughtAndChronicle(s, {
          actorId: 'colony_dynasty_steward',
          actorName: 'Dynasty Chronicler AI',
          category: 'faith',
          title: `Colony Wedding: ${nameA} & ${nameB}`,
          headline: `${nameA} and ${nameB} celebrated their wedding at ${venue}, founding ${houseName}.`,
          plan: `w43_wedding_${wedNum}_${day}`,
          situation: `Day ${day} colony bonds matured between ${nameA} and ${nameB}.`,
          decision: `Host wedding ceremony at ${venue} for ${houseName}`,
          outcome: `${houseName} established; total colony weddings: ${wedNum}.`,
        });
      }
    }

    // 2. Existing Child/Apprentice Growth & Schooling Progression (infant -> child -> apprentice -> young_adult)
    //    + Wave 46: Day 8+ graduation into a REAL working Adult Colonist on s.pawns
    //    + Wave 49: Enclosed physical school_desk grants +8 daily schooling progress & Schoolhouse Playroom stories
    const schoolhouseEnrolledKids: CompactDynastyChildEntry[] = [];
    for (const child of nextState.c) {
      if (day <= child.bd) continue;

      if (!(child.st >= 3 && child.sc >= 100)) {
        const mentor = pickDeterministicMentor(aliveAdults, [child.pa, child.pb]);
        if (mentor && !child.m) {
          child.m = mentor.id;
          child.mn = mentor.name;
        }

        const prevStage = child.st;
        let gain = 20 + (child.m ? 5 : 0) + (hasSchoolDesk ? 5 : 0);
        // Guarantee smooth progression through every stage (infant -> child -> apprentice -> young_adult)
        if (prevStage === 0) {
          gain = Math.min(gain, 25);
        } else if (prevStage === 1) {
          gain = Math.min(gain, 35);
        }
        if (hasEnclosedSchoolhouse) {
          const bonus = WAVE49_SCHOOLHOUSE_DAILY_BONUS;
          if (prevStage === 0) {
            gain = Math.min(Math.max(gain, 54 - child.sc), gain + bonus);
          } else if (prevStage === 1) {
            gain = Math.min(Math.max(gain, 99 - child.sc), gain + bonus);
          } else {
            gain += bonus;
          }
        }
        child.sc = Math.min(100, child.sc + gain);
        child.st = computeChildStageRank(child.sc);

        if (prevStage < 3 && child.st === 3) {
          child.gd = day;
          nextState.tg += 1;
          const mentorLabel = child.mn ?? 'Colony Mentors';
          recordDynastyInnovThoughtAndChronicle(s, {
            actorId: 'colony_dynasty_steward',
            actorName: 'Dynasty Chronicler AI',
            category: 'research',
            title: `Schooling Graduation: ${child.n}`,
            headline: `${child.n} (${child.pa} & ${child.pb}) completed 100% schooling under ${mentorLabel} and came of age as a young adult with the ${child.tr} trait.`,
            plan: `w43_grad_${child.id}_${day}`,
            situation: `Day ${day} apprentice ${child.n} reached 100% schooling under mentor ${mentorLabel}.`,
            decision: `Certify ${child.n} as a young adult frontier citizen`,
            outcome: `${child.n} graduated with inherited trait ${child.tr} (total graduations: ${nextState.tg}).`,
          });
        }
      }

      if (hasEnclosedSchoolhouse && !child.ap) {
        schoolhouseEnrolledKids.push(child);
      }

      // Wave 46: Explicit 8-day timeline -> Graduate into a REAL working Adult Colonist on Day 8+
      const ageDays = Math.max(0, day - child.bd);
      if (ageDays >= LIVE_CHILD_ADULT_GRADUATION_DAYS && !child.ap) {
        const adultPawn = spawnGraduatedDynastyAdultPawn(s, child, day);
        child.ap = adultPawn.id;
        child.ad = day;
        if (child.st < 3) {
          child.st = 3;
          child.sc = 100;
          child.gd = child.gd ?? day;
          nextState.tg += 1;
        }
        const mentorLabel = child.mn ?? 'Colony Mentors';
        recordDynastyInnovThoughtAndChronicle(s, {
          actorId: 'colony_dynasty_steward',
          actorName: 'Dynasty Chronicler AI',
          category: 'research',
          title: `Adult Colonist Graduation: ${child.n}`,
          headline: `${child.n} (child of ${child.pa} and ${child.pb}) completed the 8-day apprenticeship under ${mentorLabel} and joined the colony workforce as a full adult colonist with the ${child.tr} trait.`,
          plan: `w46_adult_grad_${child.id}_${day}`,
          situation: `Day ${day} colony youth ${child.n} reached Day 8 adulthood after living and learning across the settlement.`,
          decision: `Induct ${child.n} into the active adult colonist roster with inherited traits and skills`,
          outcome: `${child.n} is now an active working adult colonist (construction ${adultPawn.skills.construction}, intellectual ${adultPawn.skills.intellectual}).`,
        });
      }
    }

    // Wave 49 Track 2: Periodic heartwarming plain-English Schoolhouse Playroom Chronicle & AI Mind moment
    if (hasEnclosedSchoolhouse && schoolhouseEnrolledKids.length > 0) {
      const recentSchoolMoment = (s.campNews?.entries ?? []).some(
        (entry) => entry.plan.startsWith('w49_schoolhouse_') && day - entry.day < 2
      );
      if (!recentSchoolMoment) {
        const kidNames = schoolhouseEnrolledKids
          .map((c) => sanitizePlainLabel(c.n, 18))
          .filter(Boolean);
        if (kidNames.length > 0) {
          const namesPhrase =
            kidNames.length === 1
              ? kidNames[0]
              : kidNames.length === 2
                ? `${kidNames[0]} and ${kidNames[1]}`
                : `${kidNames.slice(0, -1).join(', ')}, and ${kidNames[kidNames.length - 1]}`;
          const activitySeed = hashStringSeed(
            `${s.colonyName || 'New Horizon'}|w49_schoolhouse|${day}|${kidNames.join(',')}`
          );
          const activityPhrase =
            WAVE49_SCHOOLHOUSE_PLAYROOM_ACTIVITIES[
              activitySeed % WAVE49_SCHOOLHOUSE_PLAYROOM_ACTIVITIES.length
            ];
          recordDynastyInnovThoughtAndChronicle(s, {
            actorId: 'colony_dynasty_steward',
            actorName: 'Schoolhouse Mentor AI',
            category: 'research',
            title: 'Schoolhouse Playroom Lesson',
            headline: `${namesPhrase} ${activityPhrase}.`,
            plan: `w49_schoolhouse_${day}`,
            situation: `Day ${day} enclosed Schoolhouse Playroom sheltered ${namesPhrase} during daily lessons and indoor play.`,
            decision: 'Guide lessons and creative play inside the Schoolhouse Playroom',
            outcome: `${namesPhrase} gained +8 bonus schooling progress inside the warm Schoolhouse Playroom.`,
          });
        }
      }
    }

    // 3. New Child Birth for Married Couples (starting day after wedding, capped at 3 tracked youth)
    if (!raidActive && nextState.m.length > 0 && nextState.c.length < 3) {
      const lastBirthDay =
        nextState.c.length > 0 ? nextState.c[nextState.c.length - 1].bd : 0;
      const eligibleCouple = nextState.m.find(
        (m) => day > m.d && (nextState.c.length === 0 || day - lastBirthDay >= 4)
      );
      if (eligibleCouple) {
        const childNum = nextState.c.length + nextState.tg + 1;
        const seed = hashStringSeed(
          `${s.colonyName || 'New Horizon'}:${s.biome}|child|${day}|${eligibleCouple.id}|${childNum}`
        );
        const childName = DYNASTY_CHILD_NAMES[seed % DYNASTY_CHILD_NAMES.length];
        const inheritedTrait =
          DYNASTY_INHERITED_TRAITS[(seed >>> 4) % DYNASTY_INHERITED_TRAITS.length];
        const mentor = pickDeterministicMentor(aliveAdults, [
          eligibleCouple.an,
          eligibleCouple.bn,
        ]);

        nextState.c.push({
          id: `c${childNum}`,
          n: childName,
          pa: eligibleCouple.an,
          pb: eligibleCouple.bn,
          bd: day,
          st: 0,
          sc: 0,
          tr: inheritedTrait,
          ...(mentor ? { m: mentor.id, mn: mentor.name } : {}),
        });
      }
    }

    // 4. Day 14+ Open-Ended Colony Innovation Proposals (strictly Day 1-13 untouched!)
    if (day >= LIVE_INNOVATION_START_DAY && !raidActive && aliveAdults.length >= 3) {
      // 4a. Advance already-funded in_progress innovations daily
      const dailyResearchGain = (idx.structureCounts.research_bench ?? 0) > 0 ? 35 : 25;
      for (const innov of nextState.i) {
        if (innov.st === 1 && innov.pr < 100 && day > innov.d) {
          innov.pr = Math.min(100, innov.pr + dailyResearchGain);
          if (innov.pr >= 100) {
            innov.st = 2;
            innov.bd = day;
            nextState.tb += 1;
            const spec = getInnovationSpecById(innov.id);
            recordDynastyInnovThoughtAndChronicle(s, {
              actorId: 'colony_innovation_lead',
              actorName: 'Frontier Innovation Lead AI',
              category: 'innovation',
              title: `Innovation Breakthrough: ${spec.title}`,
              headline: `${innov.pn} completed the ${spec.title} frontier experiment. ${spec.summary}`,
              plan: `w43_innov_daily_done_${innov.id}_${day}`,
              situation: `Day ${day} funded frontier experiment ${spec.title} reached 100% completion.`,
              decision: `Certify ${spec.title} breakthrough for colony adoption`,
              outcome: `${spec.summary} Total colony breakthroughs: ${nextState.tb}.`,
            });
          }
        }
      }

      // 4b. Propose a new open-ended frontier experiment if fewer than 2 open proposals
      const openCount = nextState.i.filter((x) => x.st < 2).length;
      if (openCount < 2 && nextState.i.length < 3) {
        const existingIds = new Set(nextState.i.map((x) => x.id));
        const availableSpecs = COLONY_INNOVATION_CATALOG.filter(
          (spec) => !existingIds.has(spec.id)
        );
        if (availableSpecs.length > 0) {
          const seed = hashStringSeed(`${s.colonyName || 'New Horizon'}:${s.biome}|innov|${day}|${nextState.i.length}`);
          const chosenSpec = availableSpecs[seed % availableSpecs.length];
          const proposer = [...aliveAdults].sort(
            (a, b) =>
              (b.skills.intellectual + b.skills.construction) -
                (a.skills.intellectual + a.skills.construction) || a.id.localeCompare(b.id)
          )[0];
          const proposerName = sanitizePlainLabel(proposer.name, 18);
          nextState.i.push({
            id: chosenSpec.id,
            pid: proposer.id,
            pn: proposerName,
            d: day,
            st: 0,
            pr: 0,
            fc: 0,
          });
        }
      }

      // 4c. Conservative autonomous real-cost funding on Day 15+ (strict surplus shield: >= 3x cost)
      // Never steals reserves from unsheltered camps or active urgent dorm/starship milestones
      const shelteredBeds = idx.shelteredBeds;
      const waitingForStarshipReactor = Boolean(
        s.research?.unlocked?.starship && (idx.structureCounts.ship_reactor ?? 0) === 0
      );
      const hasUrgentMilestone =
        waitingForStarshipReactor ||
        Boolean(
          s.milestones &&
            ((s.milestones.irrigator && !s.milestones.irrigator.done) ||
              (s.milestones.ship_reactor && !s.milestones.ship_reactor.done))
        );
      if (
        handsFreeActive(s) &&
        aliveAdults.length >= 4 &&
        shelteredBeds >= aliveAdults.length &&
        !hasUrgentMilestone
      ) {
        const waitingProp = nextState.i.find(
          (x) => x.st === 0 && day > x.d && hasResourcesForCost(s, getInnovationSpecById(x.id).cost, 3)
        );
        if (waitingProp) {
          const spec = getInnovationSpecById(waitingProp.id);
          deductInnovationCost(s, spec.cost);
          waitingProp.fc += 1;
          waitingProp.pr = Math.min(100, waitingProp.pr + 50);
          waitingProp.st = waitingProp.pr >= 100 ? 2 : 1;
          if (waitingProp.st === 2) {
            waitingProp.bd = day;
            nextState.tb += 1;
          }
        }
      }
    }
  }

  // Wave 57: Deterministic quarter-second smooth walking for living dynasty children
  if (nextState.c.length > 0) {
    const anchors = findColonyChildAnchors(s);
    const maxStepTiles =
      elapsedQuarters > 0
        ? Math.min(DYNASTY_CHILD_MAX_STEP_CAP, elapsedQuarters * DYNASTY_CHILD_MAX_STEP_PER_QUARTER)
        : 0;
    for (const child of nextState.c) {
      const motion = computeDeterministicChildActivityAndPos(
        s,
        child,
        day,
        bucketSec,
        anchors,
        maxStepTiles
      );
      child.ac = motion.ac;
      child.x = motion.x;
      child.y = motion.y;
    }
  }

  const compact = encodeCompactDynastyInnovForSave(nextState);
  const exp = ensureLivingExpansionStorage(s);
  exp.dynastyInnov = compact;
  aug.wave43DynastyInnov = compact;
}

// ============================================================================
// Wave 45 Track 2 — Live Maritime Galleons, Viking Sea-Raiders & Norland
// Market Shocks Bridge
//
// Strictly lazy-initialized on Day >= 10 (100% untouched on Day 1-9 so legacy
// and early-day saves remain bit-for-bit identical).
// Deterministic 30Hz === 60Hz parity, zero non-seeded RNG, compact < 1.2 KB
// save under livingExpansion.maritimePolitics (+ wave45MaritimePolitics mirror
// deduplicated in storage.ts).
// ============================================================================

export const LIVE_MARITIME_POLITICS_START_DAY = 10;
export const LIVE_MARITIME_POLITICS_SAVE_VERSION = 1;
export const LIVE_MARITIME_POLITICS_MAX_SAVE_BYTES = 1180;

export interface CompactLiveMaritimePoliticsSave {
  v: 1;
  /** Last integer day evaluated by the live maritime bridge. */
  d: number;
  /** Colony scholarly books stock tracked for maritime trade & tribute. */
  bk: number;
  /** Compact serialized MaritimeTradePoliticsState object (strictly < 1.2 KB). */
  p: Record<string, unknown>;
}

export interface LiveMaritimeFactionView {
  id: FederationFactionId;
  label: string;
  standing: number;
  stance: DiplomaticStance;
  stanceLabel: string;
}

export interface LiveMaritimeShockView {
  id: ClimateTradeShockId;
  label: string;
  summary: string;
  startedDay: number;
  remainingDays: number;
  intensity: number;
}

export interface LiveMaritimePoliticsSnapshot {
  initialized: boolean;
  unlocked: boolean;
  unlockDay: number;
  day: number;
  lastEvaluatedDay: number;
  activeGalleon: ActiveMerchantGalleon | null;
  nextGalleonArrivalDay: number;
  activeVikingRaid: ActiveVikingRaid | null;
  nextVikingRaidDay: number;
  raiderBoldness: number;
  raidsRepelled: number;
  raidsParleyed: number;
  raidsLost: number;
  activeShock: LiveMaritimeShockView;
  quotes: CommodityQuote[];
  factions: LiveMaritimeFactionView[];
  speculationAlerts: SpeculationAlertEntry[];
  colonyBooks: number;
  chronicleDigest: string;
  aiMindDigest: string;
  saveBytes: number;
}

export type LiveMaritimeTradeRejectReason = MaritimeTradeRejectReason | 'too_early';

export interface LiveMaritimeTradeActionResult
  extends Omit<ExecuteMaritimeTradeResult, 'reason'> {
  reason?: LiveMaritimeTradeRejectReason;
}

export type LiveVikingParleyRejectReason = VikingParleyRejectReason | 'too_early';

export interface LiveVikingParleyActionResult
  extends Omit<ResolveVikingParleyResult, 'reason'> {
  reason?: LiveVikingParleyRejectReason;
}

function toPlainMaritimeEnglish(text: string, maxLen = 180): string {
  return sanitizePlainLabel(text.replace(/_/g, ' '), maxLen);
}

function deriveMaritimePoliticsSeed(s: GameState): number {
  return ((deriveWorldSeed(s) ^ 0x45a7c91b) >>> 0) || 4502;
}

function encodeCompactMaritimePoliticsForSave(
  st: MaritimeTradePoliticsState,
  colonyBooks: number,
  aggressivePrune = false
): CompactLiveMaritimePoliticsSave {
  const maxChronicle = aggressivePrune ? 1 : 2;
  const maxAlerts = aggressivePrune ? 2 : 3;
  const trimmed: MaritimeTradePoliticsState = {
    ...st,
    speculationAlerts: st.speculationAlerts.slice(-maxAlerts),
    chronicle: st.chronicle.slice(-maxChronicle).map((entry) => ({
      day: entry.day,
      category: entry.category,
      text: toPlainMaritimeEnglish(entry.text, 88),
    })),
  };

  const payloadObj = JSON.parse(
    serializeMaritimeTradePoliticsState(trimmed)
  ) as Record<string, unknown>;
  const wrapped: CompactLiveMaritimePoliticsSave = {
    v: LIVE_MARITIME_POLITICS_SAVE_VERSION,
    d: Math.max(1, Math.floor(st.day)),
    bk: Math.max(0, Math.floor(colonyBooks)),
    p: payloadObj,
  };

  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(wrapped)).length;
  if (bytes > LIVE_MARITIME_POLITICS_MAX_SAVE_BYTES && Array.isArray(payloadObj.ch)) {
    while (bytes > LIVE_MARITIME_POLITICS_MAX_SAVE_BYTES && payloadObj.ch.length > 0) {
      payloadObj.ch.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }
  if (bytes > LIVE_MARITIME_POLITICS_MAX_SAVE_BYTES && Array.isArray(payloadObj.al)) {
    while (bytes > LIVE_MARITIME_POLITICS_MAX_SAVE_BYTES && payloadObj.al.length > 0) {
      payloadObj.al.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }
  return wrapped;
}

function decodeCompactMaritimePoliticsFromSave(
  saved: CompactLiveMaritimePoliticsSave | undefined
): { state: MaritimeTradePoliticsState; colonyBooks: number } | null {
  if (!saved || typeof saved !== 'object' || !saved.p) return null;
  try {
    const rawStr = typeof saved.p === 'string' ? saved.p : JSON.stringify(saved.p);
    const state = deserializeMaritimeTradePoliticsState(rawStr);
    const colonyBooks =
      typeof saved.bk === 'number' && Number.isFinite(saved.bk)
        ? Math.max(0, Math.floor(saved.bk))
        : 0;
    return { state, colonyBooks };
  } catch {
    return null;
  }
}

function setLiveMaritimePoliticsState(
  s: GameState,
  st: MaritimeTradePoliticsState,
  colonyBooks: number
): CompactLiveMaritimePoliticsSave {
  const compact = encodeCompactMaritimePoliticsForSave(st, colonyBooks, false);
  const exp = ensureLivingExpansionStorage(s);
  exp.maritimePolitics = compact;
  (s as BridgeAugmentedState).wave45MaritimePolitics = compact;
  return compact;
}

function readColonyMaritimeInventory(s: GameState, colonyBooks: number): ColonyMaritimeInventory {
  return {
    silver: Math.max(0, Math.floor(s.resources.silver ?? 0)),
    timber: Math.max(0, Math.floor(s.resources.wood ?? 0)),
    steel: Math.max(0, Math.floor(s.resources.steel ?? 0)),
    books: Math.max(0, Math.floor(colonyBooks)),
    components: Math.max(0, Math.floor(s.resources.component ?? 0)),
  };
}

function applyColonyMaritimeInventory(s: GameState, inv: ColonyMaritimeInventory): number {
  s.resources.silver = Math.max(0, Math.floor(inv.silver));
  s.resources.wood = Math.max(0, Math.floor(inv.timber));
  s.resources.steel = Math.max(0, Math.floor(inv.steel));
  s.resources.component = Math.max(0, Math.floor(inv.components));
  return Math.max(0, Math.floor(inv.books));
}

function computeLiveColonyMaritimeWealth(s: GameState, colonyBooks: number): number {
  const r = s.resources;
  return Math.max(
    0,
    Math.round(
      (r.silver ?? 0) +
        (r.wood ?? 0) * 1.5 +
        (r.steel ?? 0) * 4 +
        (r.component ?? 0) * 18 +
        colonyBooks * 35
    )
  );
}

function computeLiveCoastalDefense(s: GameState): {
  colonyDefensePower: number;
  coastalTurretBonus: number;
} {
  const aliveColonists = (s.pawns ?? []).filter(
    (p) => p.faction === 'colony' && !p.dead && !p.downed
  );
  let pawnPower = 0;
  for (const p of aliveColonists) {
    const combatSkill = Math.max(p.skills?.shooting ?? 0, p.skills?.melee ?? 0);
    pawnPower += 18 + combatSkill * 4;
  }
  const idx = getColonyIndex(s);
  const turrets = idx.structureCounts.turret ?? 0;
  const sandbags = idx.structureCounts.sandbag ?? 0;
  const coastalTurretBonus = Math.min(180, turrets * 28 + Math.min(10, sandbags) * 3);
  return {
    colonyDefensePower: Math.round(pawnPower),
    coastalTurretBonus: Math.round(coastalTurretBonus),
  };
}

function recordMaritimeThoughtAndChronicle(
  s: GameState,
  opts: {
    actorId: string;
    actorName: string;
    aiCategory: AiThoughtCategory;
    newsCategory: NewsCategory;
    title: string;
    headline: string;
    plan: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 12)));
  const mayor = resolveCurrentMayor(s);
  const leaderName = toPlainMaritimeEnglish(mayor.name ?? 'Colony Steward', 24);
  const cleanTitle = toPlainMaritimeEnglish(opts.title, 96);
  const cleanHeadline = toPlainMaritimeEnglish(opts.headline, 180);
  const cleanSituation = toPlainMaritimeEnglish(opts.situation, 160);
  const cleanDecision = toPlainMaritimeEnglish(opts.decision, 120);
  const cleanOutcome = toPlainMaritimeEnglish(opts.outcome, 160);

  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: opts.actorId,
    actorName: opts.actorName,
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: cleanSituation,
    optionsConsidered: [
      { label: cleanDecision, score: 92, chosen: true },
      {
        label: 'Leave harbor shipping and coastal watch unmonitored',
        score: 24,
        rejectedReason: 'Active coastal commerce and Viking sea-raiders require prompt oversight',
      },
    ],
    decision: cleanDecision,
    actionTaken: cleanHeadline,
    outcome: cleanOutcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: opts.actorId,
    speakerName: opts.actorName,
    speakerRole: 'Harbor Master AI',
    targetName: leaderName,
    intent: 'report',
    message: cleanHeadline,
    linkedDecisionId,
  });
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: mayor.id ?? 'colony_steward',
    speakerName: leaderName,
    speakerRole: 'Leader AI',
    targetName: opts.actorName,
    intent: 'approval',
    message: cleanOutcome,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);
  announceWave32Chronicle(s, cleanTitle, cleanHeadline, opts.newsCategory, opts.plan);
}

/**
 * Pure read-only snapshot of Wave 45 Live Maritime Galleons, Viking Sea-Raiders,
 * Norland Market Saturation & Regional Climate Shocks.
 * Strictly never mutates `s` on Day 1-9 or any day.
 */
export function getLiveMaritimePoliticsSnapshot(s: GameState): LiveMaritimePoliticsSnapshot {
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.maritimePolitics ?? aug.wave45MaritimePolitics;
  const decoded = decodeCompactMaritimePoliticsFromSave(persisted);
  const day = Math.max(1, Math.floor(s.day ?? 1));

  if (!decoded) {
    const calmDef = CLIMATE_TRADE_SHOCK_CATALOG.calm_seas;
    return {
      initialized: false,
      unlocked: day >= LIVE_MARITIME_POLITICS_START_DAY,
      unlockDay: LIVE_MARITIME_POLITICS_START_DAY,
      day,
      lastEvaluatedDay: 0,
      activeGalleon: null,
      nextGalleonArrivalDay: LIVE_MARITIME_POLITICS_START_DAY,
      activeVikingRaid: null,
      nextVikingRaidDay: LIVE_MARITIME_POLITICS_START_DAY + 5,
      raiderBoldness: 1,
      raidsRepelled: 0,
      raidsParleyed: 0,
      raidsLost: 0,
      activeShock: {
        id: 'calm_seas',
        label: calmDef.label,
        summary: calmDef.summary,
        startedDay: day,
        remainingDays: 0,
        intensity: 1,
      },
      quotes: [],
      factions: FEDERATION_FACTION_IDS.map((id) => ({
        id,
        label: FEDERATION_FACTION_LABELS[id],
        standing: 0,
        stance: 'neutral' as DiplomaticStance,
        stanceLabel: DIPLOMATIC_STANCE_LABELS.neutral,
      })),
      speculationAlerts: [],
      colonyBooks: 0,
      chronicleDigest: `Coastal wharf and maritime shipping routes open on Day ${LIVE_MARITIME_POLITICS_START_DAY} (currently Day ${day}).`,
      aiMindDigest: `Harbor Master AI stands by until Day ${LIVE_MARITIME_POLITICS_START_DAY} when merchant galleons begin coastal port calls.`,
      saveBytes: 0,
    };
  }

  const { state: st, colonyBooks } = decoded;
  const shockDef = CLIMATE_TRADE_SHOCK_CATALOG[st.activeShock.id];
  const quotes = MARITIME_COMMODITY_IDS.map((id) => getCommodityQuote(st, id));
  const factions: LiveMaritimeFactionView[] = FEDERATION_FACTION_IDS.map((id) => {
    const f = st.factions[id];
    return {
      id,
      label: FEDERATION_FACTION_LABELS[id],
      standing: f.standing,
      stance: f.stance,
      stanceLabel: DIPLOMATIC_STANCE_LABELS[f.stance],
    };
  });
  const saveBytes = new TextEncoder().encode(
    JSON.stringify(encodeCompactMaritimePoliticsForSave(st, colonyBooks, false))
  ).length;

  return {
    initialized: true,
    unlocked: true,
    unlockDay: LIVE_MARITIME_POLITICS_START_DAY,
    day,
    lastEvaluatedDay: st.day,
    activeGalleon: st.activeGalleon
      ? { ...st.activeGalleon, stock: { ...st.activeGalleon.stock } }
      : null,
    nextGalleonArrivalDay: st.nextGalleonArrivalDay,
    activeVikingRaid: st.activeVikingRaid ? { ...st.activeVikingRaid } : null,
    nextVikingRaidDay: st.nextVikingRaidDay,
    raiderBoldness: st.raiderBoldness,
    raidsRepelled: st.raidsRepelled,
    raidsParleyed: st.raidsParleyed,
    raidsLost: st.raidsLost,
    activeShock: {
      id: st.activeShock.id,
      label: shockDef.label,
      summary: shockDef.summary,
      startedDay: st.activeShock.startedDay,
      remainingDays: st.activeShock.remainingDays,
      intensity: st.activeShock.intensity,
    },
    quotes,
    factions,
    speculationAlerts: st.speculationAlerts.map((a) => ({ ...a })),
    colonyBooks,
    chronicleDigest: toPlainMaritimeEnglish(formatMaritimeChronicleDigest(st), 360),
    aiMindDigest: toPlainMaritimeEnglish(buildMaritimeAiMindDigest(st), 360),
    saveBytes,
  };
}

/**
 * Execute a zero-arbitrage buy/sell trade with the currently anchored Merchant Galleon.
 * Deducts/credits real colony resources (`silver`, `wood`, `steel`, `component`) and
 * `colonyBooks`, updates Norland domestic market saturation & speculation alerts, and
 * logs plain-English milestones to Colony Chronicle and AI Mind stream.
 */
export function executeLiveMaritimeGalleonTrade(
  s: GameState,
  input: {
    side: 'buy' | 'sell';
    commodity: MaritimeCommodityId;
    quantity: number;
  }
): LiveMaritimeTradeActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.maritimePolitics ?? aug.wave45MaritimePolitics;
  const decoded = decodeCompactMaritimePoliticsFromSave(persisted);

  if (day < LIVE_MARITIME_POLITICS_START_DAY && !decoded) {
    return {
      ok: false,
      reason: 'too_early',
      side: input.side,
      commodity: input.commodity,
      quantity: 0,
      totalSilver: 0,
      averageUnitPrice: 0,
      multiplierBefore: 1,
      multiplierAfter: 1,
      speculationAlertRaised: false,
      summary: `Maritime galleon commerce unlocks on Day ${LIVE_MARITIME_POLITICS_START_DAY}.`,
    };
  }

  if (!decoded) {
    return {
      ok: false,
      reason: 'no_galleon_docked',
      side: input.side,
      commodity: input.commodity,
      quantity: 0,
      totalSilver: 0,
      averageUnitPrice: 0,
      multiplierBefore: 1,
      multiplierAfter: 1,
      speculationAlertRaised: false,
      summary: 'No merchant galleon is currently anchored at the wharf.',
    };
  }

  const { state: st } = decoded;
  const inv = readColonyMaritimeInventory(s, decoded.colonyBooks);
  const res = executeMaritimeTrade(st, {
    side: input.side,
    commodity: input.commodity,
    quantity: input.quantity,
    inventory: inv,
    day,
  });

  if (!res.ok) {
    return res;
  }

  const nextBooks = applyColonyMaritimeInventory(s, inv);
  setLiveMaritimePoliticsState(s, st, nextBooks);

  const commodityLabel = MARITIME_COMMODITY_CATALOG[input.commodity].label;
  const multPct = Math.round(res.multiplierAfter * 100);
  if (res.speculationAlertRaised) {
    recordMaritimeThoughtAndChronicle(s, {
      actorId: 'maritime_harbor_master',
      actorName: 'Harbor Master AI',
      aiCategory: 'economy',
      newsCategory: 'market',
      title: `Norland Market Alert: ${commodityLabel} Saturated`,
      headline: `${res.summary} Domestic ${commodityLabel} market cap dropped to ${multPct}%.`,
      plan: `w45_maritime_sat_${input.commodity}_${day}`,
      situation: `Heavy coastal selling pushed ${commodityLabel} domestic market multiplier down to ${multPct}%.`,
      decision: `Issue Norland speculation watch on ${commodityLabel} and throttle surplus dumping`,
      outcome: `Colony treasury holds ${inv.silver} silver; ${commodityLabel} market cap stands at ${multPct}%.`,
    });
  } else {
    recordMaritimeThoughtAndChronicle(s, {
      actorId: 'maritime_harbor_master',
      actorName: 'Harbor Master AI',
      aiCategory: 'economy',
      newsCategory: 'market',
      title: `Maritime Cargo Trade: ${commodityLabel}`,
      headline: res.summary,
      plan: `w45_maritime_trade_${input.side}_${input.commodity}_${day}`,
      situation: `Day ${day} coastal exchange completed at fair zero-arbitrage spread.`,
      decision: `${input.side === 'buy' ? 'Purchase' : 'Sell'} ${res.quantity} ${commodityLabel} at the wharf`,
      outcome: `Treasury now holds ${inv.silver} silver; ${commodityLabel} market cap is ${multPct}%.`,
    });
  }

  return res;
}

/**
 * Resolve an active Viking Longship sea-raider threat via paid Tribute Parley,
 * zero-nerf Coastal Defense Clash, or Allied Federation Naval Escort.
 */
export function resolveLiveVikingSeaRaid(
  s: GameState,
  input: {
    choice: VikingParleyChoice;
    colonyDefensePower?: number;
    coastalTurretBonus?: number;
  }
): LiveVikingParleyActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.maritimePolitics ?? aug.wave45MaritimePolitics;
  const decoded = decodeCompactMaritimePoliticsFromSave(persisted);

  if (day < LIVE_MARITIME_POLITICS_START_DAY && !decoded) {
    return {
      ok: false,
      reason: 'too_early',
      choice: input.choice,
      outcome: 'rejected',
      effectiveRaiderForce: 0,
      effectiveDefensePower: 0,
      defenderCasualties: 0,
      silverDelta: 0,
      commodityDelta: {},
      summary: `Coastal sea-raider watch unlocks on Day ${LIVE_MARITIME_POLITICS_START_DAY}.`,
    };
  }

  if (!decoded) {
    return {
      ok: false,
      reason: 'no_active_raid',
      choice: input.choice,
      outcome: 'rejected',
      effectiveRaiderForce: 0,
      effectiveDefensePower: 0,
      defenderCasualties: 0,
      silverDelta: 0,
      commodityDelta: {},
      summary: 'No Viking longships are currently threatening the coast.',
    };
  }

  const { state: st } = decoded;
  const inv = readColonyMaritimeInventory(s, decoded.colonyBooks);
  const liveDef = computeLiveCoastalDefense(s);
  const res = resolveVikingParley(st, {
    choice: input.choice,
    inventory: inv,
    colonyDefensePower:
      input.colonyDefensePower !== undefined ? input.colonyDefensePower : liveDef.colonyDefensePower,
    coastalTurretBonus:
      input.coastalTurretBonus !== undefined ? input.coastalTurretBonus : liveDef.coastalTurretBonus,
    day,
  });

  if (!res.ok) {
    return res;
  }

  const nextBooks = applyColonyMaritimeInventory(s, inv);
  setLiveMaritimePoliticsState(s, st, nextBooks);

  const title =
    res.outcome === 'tribute_paid'
      ? 'Viking Parley: Tribute Paid'
      : res.outcome === 'raiders_repelled'
        ? 'Coastal Defense Victory: Viking Raiders Repelled'
        : 'Coastal Breach: Viking Raiders Plundered Wharf';
  const decision =
    input.choice === 'pay_tribute'
      ? 'Pay Viking tribute parley to avert coastal bloodshed'
      : input.choice === 'federation_escort'
        ? 'Engage Viking longships with Federation naval escort'
        : 'Meet Viking longships in full-strength coastal defense clash';

  recordMaritimeThoughtAndChronicle(s, {
    actorId: 'maritime_harbor_master',
    actorName: 'Harbor Master AI',
    aiCategory: input.choice === 'pay_tribute' ? 'diplomacy' : 'defense',
    newsCategory: input.choice === 'pay_tribute' ? 'market' : 'ring',
    title,
    headline: res.summary,
    plan: `w45_viking_${res.outcome}_${day}`,
    situation: `Day ${day} Viking longship confrontation resolved (raider force ${res.effectiveRaiderForce}).`,
    decision,
    outcome: `Record: ${st.raidsRepelled} repelled, ${st.raidsParleyed} parleyed, ${st.raidsLost} breached.`,
  });

  return res;
}

/**
 * Deterministic Day 10+ daily progression for Live Maritime Galleons, Viking
 * Sea-Raiders, Norland Market Saturation recovery, and Regional Climate Shocks.
 * Strictly returns null and leaves GameState 100% untouched on Day 1-9.
 */
export function stepMaritimeTradePoliticsDaily(
  s: GameState,
  opts?: { forceShockId?: ClimateTradeShockId }
): StepMaritimeDayResult | null {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.maritimePolitics ?? aug.wave45MaritimePolitics;
  const decoded = decodeCompactMaritimePoliticsFromSave(persisted);

  // Strictly untouched on Day 1-9 unless already persisted
  if (day < LIVE_MARITIME_POLITICS_START_DAY && !decoded) {
    return null;
  }

  // First-time lazy initialization on Day >= 10
  if (!decoded) {
    const st = createMaritimeTradePoliticsState(deriveMaritimePoliticsSeed(s), day);
    if (opts?.forceShockId && opts.forceShockId !== st.activeShock.id) {
      st.activeShock = {
        id: opts.forceShockId,
        startedDay: day,
        remainingDays: 4,
        intensity: opts.forceShockId === 'calm_seas' ? 1 : 2,
      };
    }
    setLiveMaritimePoliticsState(s, st, 0);

    const g = st.activeGalleon;
    const shockLabel = CLIMATE_TRADE_SHOCK_CATALOG[st.activeShock.id].label;
    const headline = g
      ? `${g.name} (${FEDERATION_FACTION_LABELS[g.factionId]}) under ${g.captainName} anchored at the wharf with ${g.silverPurse} silver purse under ${shockLabel}.`
      : `Harbor watch established under ${shockLabel}; next merchant galleon expected Day ${st.nextGalleonArrivalDay}.`;

    recordMaritimeThoughtAndChronicle(s, {
      actorId: 'maritime_harbor_master',
      actorName: 'Harbor Master AI',
      aiCategory: 'economy',
      newsCategory: 'market',
      title: g ? `Merchant Galleon Docked: ${g.name}` : 'Maritime Harbor Watch Open',
      headline,
      plan: `w45_maritime_init_${day}`,
      situation: `Day ${day} coastal trade lanes opened with ${shockLabel} across the strait.`,
      decision: 'Open harbor ledger for rotating merchant galleons and coastal sea-raider watch',
      outcome: buildMaritimeAiMindDigest(st),
    });

    return {
      day,
      galleonArrived: Boolean(g),
      galleonDeparted: false,
      vikingRaidSpawned: false,
      vikingAutoClashed: false,
      shockChanged: Boolean(opts?.forceShockId && opts.forceShockId !== 'calm_seas'),
      activeShockId: st.activeShock.id,
      diplomaticShifts: [],
      events: [headline],
    };
  }

  const { state: st } = decoded;
  let colonyBooks = decoded.colonyBooks;

  if (day <= st.day && !opts?.forceShockId) {
    return null;
  }

  // Step deterministically day-by-day (capped at 20 intermediate steps if a test jumps days)
  const targetDay = Math.max(st.day + 1, day);
  const startStepDay = Math.max(st.day + 1, targetDay - 19);
  const inv = readColonyMaritimeInventory(s, colonyBooks);
  const liveDef = computeLiveCoastalDefense(s);
  const totalDefense = liveDef.colonyDefensePower + liveDef.coastalTurretBonus;
  const hasPoweredLogisticsRelay = hasPoweredGravOrPhaseLogistics(s);

  let lastResult: StepMaritimeDayResult | null = null;
  let anyGalleonArrived = false;
  let anyGalleonDeparted = false;
  let anyVikingSpawned = false;
  let anyVikingAutoClashed = false;
  let anyShockChanged = false;
  const allDipShifts: StepMaritimeDayResult['diplomaticShifts'] = [];
  const allEvents: string[] = [];

  for (let stepDay = startStepDay; stepDay <= targetDay; stepDay += 1) {
    const isFinalStep = stepDay === targetDay;
    const stepRes = stepMaritimeTradePoliticsDay(st, {
      day: stepDay,
      colonyWealth: computeLiveColonyMaritimeWealth(s, inv.books),
      colonyDefensePower: totalDefense,
      colonyInventory: inv,
      forceShockId: isFinalStep ? opts?.forceShockId : undefined,
    });
    // Wave 49 Track 2: Powered grav_pad / phase_gate shortens merchant galleon arrival cooldown by 1 day
    if (hasPoweredLogisticsRelay && !st.activeGalleon) {
      if (stepRes.galleonDeparted && st.nextGalleonArrivalDay > stepDay + 1) {
        st.nextGalleonArrivalDay = Math.max(stepDay + 1, st.nextGalleonArrivalDay - 1);
      } else if (!stepRes.galleonDeparted && st.nextGalleonArrivalDay - stepDay >= 2) {
        st.nextGalleonArrivalDay = Math.max(stepDay + 1, st.nextGalleonArrivalDay - 1);
      }
    }
    lastResult = stepRes;
    if (stepRes.galleonArrived) anyGalleonArrived = true;
    if (stepRes.galleonDeparted) anyGalleonDeparted = true;
    if (stepRes.vikingRaidSpawned) anyVikingSpawned = true;
    if (stepRes.vikingAutoClashed) anyVikingAutoClashed = true;
    if (stepRes.shockChanged) anyShockChanged = true;
    if (stepRes.diplomaticShifts.length > 0) {
      allDipShifts.push(...stepRes.diplomaticShifts);
    }
    if (stepRes.events.length > 0) {
      allEvents.push(...stepRes.events);
    }
  }

  if (anyVikingAutoClashed) {
    colonyBooks = applyColonyMaritimeInventory(s, inv);
  }

  setLiveMaritimePoliticsState(s, st, colonyBooks);

  // Emit concise plain-English milestones to Colony Chronicle & AI Mind stream
  if (anyVikingSpawned && st.activeVikingRaid) {
    const raid = st.activeVikingRaid;
    const tributeLabel = MARITIME_COMMODITY_CATALOG[raid.tributeCommodity].label;
    recordMaritimeThoughtAndChronicle(s, {
      actorId: 'maritime_harbor_master',
      actorName: 'Harbor Master AI',
      aiCategory: 'defense',
      newsCategory: 'ring',
      title: `Viking Longships Sighted: ${raid.clanName}`,
      headline: `${raid.warlordName} arrived with ${raid.longshipCount} longships (force ${raid.raiderForce}), demanding ${raid.tributeSilver} silver and ${raid.tributeCommodityQty} ${tributeLabel} by Day ${raid.deadlineDay}.`,
      plan: `w45_viking_sight_${raid.raidId}`,
      situation: `Viking sea-raiders are off the coast; deadline expires after Day ${raid.deadlineDay}.`,
      decision: 'Alert colony leadership to choose tribute parley, coastal defense clash, or Federation escort',
      outcome: `Colony coastal defense rated at ${totalDefense} against full-strength raider force ${raid.raiderForce}.`,
    });
  } else if (anyVikingAutoClashed) {
    const latest =
      st.chronicle.length > 0
        ? st.chronicle[st.chronicle.length - 1].text
        : 'Unanswered Viking longships clashed with coastal defenders at full strength.';
    recordMaritimeThoughtAndChronicle(s, {
      actorId: 'maritime_harbor_master',
      actorName: 'Harbor Master AI',
      aiCategory: 'defense',
      newsCategory: 'ring',
      title: 'Coastal Defense Clash: Viking Deadline Expired',
      headline: latest,
      plan: `w45_viking_autoclash_${st.day}`,
      situation: `Viking parley deadline passed on Day ${st.day}, triggering a full-strength coastal clash.`,
      decision: 'Engage sea-raiders with active coastal garrison',
      outcome: `Updated tally: ${st.raidsRepelled} repelled, ${st.raidsParleyed} parleyed, ${st.raidsLost} breached.`,
    });
  }

  if (anyShockChanged) {
    const shockDef = CLIMATE_TRADE_SHOCK_CATALOG[st.activeShock.id];
    recordMaritimeThoughtAndChronicle(s, {
      actorId: 'maritime_harbor_master',
      actorName: 'Harbor Master AI',
      aiCategory: 'economy',
      newsCategory: 'market',
      title: `Maritime Climate Shift: ${shockDef.label}`,
      headline: `${shockDef.label} settled across the strait for ${st.activeShock.remainingDays} days. ${shockDef.summary}`,
      plan: `w45_climate_${st.activeShock.id}_${st.day}`,
      situation: `Regional maritime weather shifted to ${shockDef.label} on Day ${st.day}.`,
      decision: `Reprice harbor shipping forecasts for ${shockDef.label}`,
      outcome: buildMaritimeAiMindDigest(st),
    });
  }

  if (anyGalleonArrived && st.activeGalleon) {
    const g = st.activeGalleon;
    recordMaritimeThoughtAndChronicle(s, {
      actorId: 'maritime_harbor_master',
      actorName: 'Harbor Master AI',
      aiCategory: 'economy',
      newsCategory: 'market',
      title: `Merchant Galleon Docked: ${g.name}`,
      headline: `${g.name} (${FEDERATION_FACTION_LABELS[g.factionId]}) anchored under ${g.captainName} with ${g.silverPurse} silver purse until Day ${g.departureDay}.`,
      plan: `w45_galleon_arrive_${st.day}`,
      situation: `Rotating merchant hull ${g.name} opened fair-spread cargo trade at the wharf.`,
      decision: `Inspect ${g.name} bulk timber, forged steel, scholarly books, and components`,
      outcome: formatMaritimeChronicleDigest(st),
    });
  } else if (anyGalleonDeparted && !st.activeGalleon) {
    recordMaritimeThoughtAndChronicle(s, {
      actorId: 'maritime_harbor_master',
      actorName: 'Harbor Master AI',
      aiCategory: 'economy',
      newsCategory: 'market',
      title: 'Merchant Galleon Weighed Anchor',
      headline: `The docked merchant galleon departed on Day ${st.day}; next hull expected Day ${st.nextGalleonArrivalDay}.`,
      plan: `w45_galleon_depart_${st.day}`,
      situation: `Harbor wharf cleared after scheduled merchant departure on Day ${st.day}.`,
      decision: 'Prepare harbor stockpiles while domestic market saturation recovers',
      outcome: `Next merchant galleon ETA: Day ${st.nextGalleonArrivalDay}.`,
    });
  }

  if (allDipShifts.length > 0) {
    const shift = allDipShifts[allDipShifts.length - 1];
    const factionLabel = FEDERATION_FACTION_LABELS[shift.factionId];
    const fromLabel = DIPLOMATIC_STANCE_LABELS[shift.from];
    const toLabel = DIPLOMATIC_STANCE_LABELS[shift.to];
    recordMaritimeThoughtAndChronicle(s, {
      actorId: 'maritime_harbor_master',
      actorName: 'Harbor Master AI',
      aiCategory: 'diplomacy',
      newsCategory: 'market',
      title: `Federation Diplomacy Shift: ${factionLabel}`,
      headline: `${factionLabel} shifted maritime diplomatic stance from ${fromLabel} to ${toLabel}.`,
      plan: `w45_dip_shift_${shift.factionId}_${st.day}`,
      situation: `Coastal trade politics adjusted ${factionLabel} standing to ${toLabel}.`,
      decision: `Update maritime tariff and escort expectations with ${factionLabel}`,
      outcome: buildMaritimeAiMindDigest(st),
    });
  }

  return (
    lastResult && {
      day: st.day,
      galleonArrived: anyGalleonArrived,
      galleonDeparted: anyGalleonDeparted,
      vikingRaidSpawned: anyVikingSpawned,
      vikingAutoClashed: anyVikingAutoClashed,
      shockChanged: anyShockChanged,
      activeShockId: st.activeShock.id,
      diplomaticShifts: allDipShifts,
      events: allEvents,
    }
  );
}

// ============================================================================
// Wave 46 Track 4 — Live Alien Salvage, Xeno-Decoding Lab & Ascension Bridge
//
// Strictly lazy-initialized on Day >= 10 (100% untouched on Day 1-9 so legacy
// and early-day saves remain bit-for-bit identical).
// Deterministic 30Hz === 60Hz parity, zero non-seeded RNG, compact < 1.2 KB
// save under livingExpansion.alienAscension (+ wave46AlienAscension mirror
// deduplicated in storage.ts).
// CRITICAL ESM RULE: All top-level constants use literal numbers (never
// imported constants) to guarantee zero Rollup circular TDZ issues.
// ============================================================================

export const LIVE_ALIEN_ASCENSION_START_DAY = 10;
export const LIVE_ALIEN_ASCENSION_SAVE_VERSION = 1;
export const LIVE_ALIEN_ASCENSION_MAX_SAVE_BYTES = 1180;
export const LIVE_MAJOR_RAID_SALVAGE_START_DAY = 14;
export const LIVE_MAJOR_RAID_SALVAGE_MIN_DEFEATED_RAIDERS = 4;
export const LIVE_MAJOR_RAID_SALVAGE_COOLDOWN_DAYS = 4;

export interface CompactLiveAlienAscensionSave {
  v: 1;
  /** Last integer day evaluated by the live alien ascension bridge. */
  d: number;
  /** Compact serialized AlienTechAscensionState object (strictly < 1.2 KB). */
  p: Record<string, unknown>;
  /** Last observed `state.raidsDefeated` cursor for Day 14+ major raid salvage tracking. */
  lr?: number;
  /** Last observed `state.stats.raidersDefeated` cursor for per-raid defeated raider count. */
  lk?: number;
  /** Last Day a Day 14+ major raid salvage artifact was recovered (4-day cooldown). */
  lc?: number;
}

export interface LiveRaidAlienSalvageOptions {
  raidSucceeded?: boolean;
  sourceFactionName?: string;
  rivalTechTier?: RivalVaultTier;
  raidPowerScore?: number;
  raidIndex?: number;
  /** Optional deterministic vault breach guarantee when raid victory opens an ancient vault. */
  forceVaultBreach?: boolean;
}

export interface LiveRaidAlienDiscoveryResult extends RaidAlienDiscoveryResult {
  tooEarly?: boolean;
  alienCrashRumorBoostApplied?: boolean;
  rumorDiscoveryBonus?: number;
  rumorMatchedFaction?: string | null;
}

export interface LiveAlienAscensionSnapshot {
  initialized: boolean;
  unlocked: boolean;
  unlockDay: number;
  day: number;
  lastEvaluatedDay: number;
  salvage: AlienSalvagePool;
  totalSalvageCount: number;
  unlockedTechs: AlienBlueprintId[];
  activeDecoding: ActiveXenoDecoding | null;
  craftedEquipment: Record<AlienEquipmentId, number>;
  androids: AscendedXenoAndroid[];
  builtTransports: Record<AlienTransportId, number>;
  builtCivics: Record<AlienCivicId, number>;
  provenance: RaidSalvageProvenance[];
  modifiers: AlienAscensionModifiers;
  totalRaidsDiscovered: number;
  dryRaidStreak: number;
  totalEurekas: number;
  totalGlitches: number;
  chronicleDigest: string;
  aiMindDigest: string;
  saveBytes: number;
}

const LIVE_ALIEN_BLUEPRINT_ALIASES: Readonly<Record<string, AlienBlueprintId>> = {
  plasma_lance: 'phase_lance_rifle',
  phase_lance: 'phase_lance_rifle',
  plasma_lance_rifle: 'phase_lance_rifle',
  xeno_forge: 'phase_lance_rifle',
  xeno_forge_foundry: 'phase_lance_rifle',
  singularity_cannon: 'singularity_arc_cannon',
  arc_cannon: 'singularity_arc_cannon',
  plasma_glaive: 'plasma_edge_glaive',
  phase_glaive: 'plasma_edge_glaive',
  edge_glaive: 'plasma_edge_glaive',
  phase_exo_armor: 'adaptive_phase_exo_armor',
  adaptive_exo_armor: 'adaptive_phase_exo_armor',
  exo_armor: 'adaptive_phase_exo_armor',
  phase_armor: 'adaptive_phase_exo_armor',
  android_chassis: 'xeno_android_chassis',
  android_cradle: 'xeno_android_chassis',
  android_ascension_cradle: 'xeno_android_chassis',
  xeno_android: 'xeno_android_chassis',
  grav_pad: 'anti_grav_skimmer',
  anti_grav_skimmer_pad: 'anti_grav_skimmer',
  grav_skimmer: 'anti_grav_skimmer',
  skimmer: 'anti_grav_skimmer',
  phase_gate: 'phase_gate_teleporter',
  teleporter: 'phase_gate_teleporter',
  xeno_gravship: 'xeno_drive_gravship',
  gravship: 'xeno_drive_gravship',
  dream_dome: 'holographic_dream_dome',
  holographic_dome: 'holographic_dream_dome',
  zero_g: 'zero_g_arena',
  zero_g_chamber: 'zero_g_arena',
  empathic_spire: 'empathic_resonance_spire',
  resonance_spire: 'empathic_resonance_spire',
  xeno_lab: 'empathic_resonance_spire',
  xeno_decoding_lab: 'empathic_resonance_spire',
  zero_point_reactor: 'zero_point_generator',
  zero_point_gen: 'zero_point_generator',
  zero_point: 'zero_point_generator',
  bio_wall: 'bio_alloy_wall',
  bio_alloy: 'bio_alloy_wall',
  bio_alloy_citadel_wall: 'bio_alloy_wall',
  synth_kitchen: 'molecular_synth_kitchen',
  molecular_kitchen: 'molecular_synth_kitchen',
};

function resolveCanonicalLiveAlienBlueprintId(raw: unknown): AlienBlueprintId | null {
  if (typeof raw !== 'string') return null;
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!key) return null;
  if (Object.prototype.hasOwnProperty.call(ALIEN_BLUEPRINT_CATALOG, key)) {
    return key as AlienBlueprintId;
  }
  if (Object.prototype.hasOwnProperty.call(LIVE_ALIEN_BLUEPRINT_ALIASES, key)) {
    return LIVE_ALIEN_BLUEPRINT_ALIASES[key];
  }
  return null;
}

function extractWorld2CarriedAlienBlueprints(s: GameState): AlienBlueprintId[] {
  const aug = s as BridgeAugmentedState;
  const exp = aug.livingExpansion;
  if (!exp || typeof exp !== 'object') return [];
  const activeExo = exp.activeExoplanet;
  const worldNumber =
    activeExo && typeof activeExo.worldNumber === 'number' && Number.isFinite(activeExo.worldNumber)
      ? Math.floor(activeExo.worldNumber)
      : 0;
  if (worldNumber < 2) return [];

  const rawLists: unknown[] = [];
  const carryover = exp.exoplanetCarryover;
  if (carryover && typeof carryover === 'object' && !Array.isArray(carryover)) {
    if (Array.isArray(carryover.decodedBlueprints)) rawLists.push(...carryover.decodedBlueprints);
    if (Array.isArray(carryover.carriedAlienBlueprints)) {
      rawLists.push(...carryover.carriedAlienBlueprints);
    }
  }
  const alienTech = exp.alienTech;
  if (alienTech && typeof alienTech === 'object' && !Array.isArray(alienTech)) {
    if (Array.isArray(alienTech.decodedBlueprints)) rawLists.push(...alienTech.decodedBlueprints);
    if (Array.isArray(alienTech.carriedAlienBlueprints)) {
      rawLists.push(...alienTech.carriedAlienBlueprints);
    }
  }

  const out: AlienBlueprintId[] = [];
  const seen = new Set<AlienBlueprintId>();
  for (const item of rawLists) {
    const resolved = resolveCanonicalLiveAlienBlueprintId(item);
    if (!resolved || seen.has(resolved)) continue;
    seen.add(resolved);
    out.push(resolved);
  }
  return out;
}

function toPlainAlienEnglish(text: string, maxLen = 180): string {
  return sanitizePlainLabel(text.replace(/_/g, ' '), maxLen);
}

function deriveAlienAscensionSeed(s: GameState): number {
  return ((deriveWorldSeed(s) ^ 0x46b8d21f) >>> 0) || 4604;
}

function readColonyAlienMaterials(s: GameState): ColonyMaterialPool {
  return {
    steel: Math.max(0, Math.floor(s.resources.steel ?? 0)),
    silver: Math.max(0, Math.floor(s.resources.silver ?? 0)),
    component: Math.max(0, Math.floor(s.resources.component ?? 0)),
  };
}

function applyColonyAlienMaterials(s: GameState, pool: ColonyMaterialPool): void {
  s.resources.steel = Math.max(0, Math.floor(pool.steel));
  s.resources.silver = Math.max(0, Math.floor(pool.silver));
  s.resources.component = Math.max(0, Math.floor(pool.component));
}

function encodeCompactAlienAscensionForSave(
  st: AlienTechAscensionState,
  aggressivePrune = false
): CompactLiveAlienAscensionSave {
  const maxEntries = aggressivePrune ? 1 : 2;
  const trimmed: AlienTechAscensionState = {
    ...st,
    provenance: st.provenance.slice(-maxEntries).map((p) => ({
      ...p,
      sourceFaction: toPlainAlienEnglish(p.sourceFaction, 20),
      chronicleLine: toPlainAlienEnglish(p.chronicleLine, 72),
    })),
    chronicle: st.chronicle.slice(-maxEntries).map((c) => ({
      ...c,
      text: toPlainAlienEnglish(c.text, 72),
    })),
  };

  const payloadObj = JSON.parse(serializeAlienTechAscension(trimmed)) as Record<string, unknown>;
  const wrapped: CompactLiveAlienAscensionSave = {
    v: LIVE_ALIEN_ASCENSION_SAVE_VERSION,
    d: Math.max(1, Math.floor(st.day)),
    p: payloadObj,
  };

  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(wrapped)).length;
  if (bytes > LIVE_ALIEN_ASCENSION_MAX_SAVE_BYTES && Array.isArray(payloadObj.ch)) {
    while (bytes > LIVE_ALIEN_ASCENSION_MAX_SAVE_BYTES && payloadObj.ch.length > 0) {
      payloadObj.ch.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }
  if (bytes > LIVE_ALIEN_ASCENSION_MAX_SAVE_BYTES && Array.isArray(payloadObj.pr)) {
    while (bytes > LIVE_ALIEN_ASCENSION_MAX_SAVE_BYTES && payloadObj.pr.length > 0) {
      payloadObj.pr.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }
  return wrapped;
}

function decodeCompactAlienAscensionFromSave(
  saved: CompactLiveAlienAscensionSave | undefined
): AlienTechAscensionState | null {
  if (!saved || typeof saved !== 'object' || !saved.p) return null;
  try {
    const rawStr = typeof saved.p === 'string' ? saved.p : JSON.stringify(saved.p);
    return deserializeAlienTechAscension(rawStr);
  } catch {
    return null;
  }
}

function setLiveAlienAscensionState(
  s: GameState,
  st: AlienTechAscensionState,
  meta?: { lr?: number; lk?: number; lc?: number }
): CompactLiveAlienAscensionSave {
  const aug = s as BridgeAugmentedState;
  const prev = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;
  const compact = copyAlienAscensionMeta(prev, encodeCompactAlienAscensionForSave(st, false));
  if (meta) {
    if (typeof meta.lr === 'number' && Number.isFinite(meta.lr)) {
      compact.lr = Math.max(0, Math.floor(meta.lr));
    }
    if (typeof meta.lk === 'number' && Number.isFinite(meta.lk)) {
      compact.lk = Math.max(0, Math.floor(meta.lk));
    }
    if (typeof meta.lc === 'number' && Number.isFinite(meta.lc) && meta.lc > 0) {
      compact.lc = Math.max(1, Math.floor(meta.lc));
    }
  }
  const exp = ensureLivingExpansionStorage(s);
  exp.alienAscension = compact;
  aug.wave46AlienAscension = compact;
  return compact;
}

function resolveColonyResearchLabAndScientist(s: GameState): {
  hasResearchLab: boolean;
  labPowered: boolean;
  scientistName: string;
  scientistIntellectual: number;
} {
  const idx = getColonyIndex(s);
  const alienGrid = getAlienPhysicalGridSummary(s);
  const hasResearchLab =
    (idx.structureCounts.research_bench ?? 0) > 0 ||
    (idx.structureCounts.multi_analyzer ?? 0) > 0 ||
    (idx.structureCounts.fabrication_bench ?? 0) > 0 ||
    alienGrid.xenoLab.operational > 0;
  const power = getColonyPower(s);
  const labPowered =
    !alienGrid.solarFlare &&
    (power.generated > 0 ||
      (s.batteryCharge ?? 0) > 0 ||
      alienGrid.zeroPointPowerW > 0 ||
      (idx.structureCounts.solar_panel ?? 0) > 0 ||
      (idx.structureCounts.geothermal_generator ?? 0) > 0 ||
      (idx.structureCounts.wood_generator ?? 0) > 0 ||
      (idx.structureCounts.chemfuel_generator ?? 0) > 0 ||
      (idx.structureCounts.wind_turbine ?? 0) > 0 ||
      (idx.structureCounts.vanometric_cell ?? 0) > 0);

  const alive = (s.pawns ?? [])
    .filter((p) => p.faction === 'colony' && !p.dead && !p.downed)
    .sort((a, b) => (b.skills?.intellectual ?? 0) - (a.skills?.intellectual ?? 0) || a.id.localeCompare(b.id));
  const lead = alive[0];
  return {
    hasResearchLab,
    labPowered,
    scientistName: toPlainAlienEnglish(lead?.name ?? 'Lead Scientist', 24),
    scientistIntellectual: Math.max(0, Math.floor(lead?.skills?.intellectual ?? 8)),
  };
}

function pickColonyEngineerName(s: GameState, fallback: string): string {
  const alive = (s.pawns ?? [])
    .filter((p) => p.faction === 'colony' && !p.dead && !p.downed)
    .sort((a, b) => (b.skills?.construction ?? 0) - (a.skills?.construction ?? 0) || a.id.localeCompare(b.id));
  return toPlainAlienEnglish(alive[0]?.name ?? fallback, 24);
}

function recordAlienAscensionThoughtAndChronicle(
  s: GameState,
  opts: {
    aiCategory: AiThoughtCategory;
    newsCategory: NewsCategory;
    title: string;
    headline: string;
    plan: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 12)));
  const mayor = resolveCurrentMayor(s);
  const leaderName = toPlainAlienEnglish(mayor.name ?? 'Colony Steward', 24);
  const cleanTitle = toPlainAlienEnglish(opts.title, 96);
  const cleanHeadline = toPlainAlienEnglish(opts.headline, 180);
  const cleanSituation = toPlainAlienEnglish(opts.situation, 160);
  const cleanDecision = toPlainAlienEnglish(opts.decision, 120);
  const cleanOutcome = toPlainAlienEnglish(opts.outcome, 160);

  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: 'xeno_decoding_director',
    actorName: 'Xeno-Decoding Director AI',
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: cleanSituation,
    optionsConsidered: [
      { label: cleanDecision, score: 94, chosen: true },
      {
        label: 'Seal recovered off-world artifacts in storage untouched',
        score: 22,
        rejectedReason: 'Controlled Xeno-Decoding Lab study unlocks decisive late-game resilience',
      },
    ],
    decision: cleanDecision,
    actionTaken: cleanHeadline,
    outcome: cleanOutcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: 'xeno_decoding_director',
    speakerName: 'Xeno-Decoding Director AI',
    speakerRole: 'Xeno-Lab Director AI',
    targetName: leaderName,
    intent: 'report',
    message: cleanHeadline,
    linkedDecisionId,
  });
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: mayor.id ?? 'colony_steward',
    speakerName: leaderName,
    speakerRole: 'Leader AI',
    targetName: 'Xeno-Decoding Director AI',
    intent: 'approval',
    message: cleanOutcome,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);
  announceWave32Chronicle(s, cleanTitle, cleanHeadline, opts.newsCategory, opts.plan);
}

/**
 * Pure read-only snapshot of Wave 46 Live Alien Salvage, Xeno-Decoding Lab
 * & Civilization Ascension state. Strictly never mutates `s` on Day 1-9 or any day.
 */
export function getLiveAlienAscensionSnapshot(s: GameState): LiveAlienAscensionSnapshot {
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;
  const decoded = decodeCompactAlienAscensionFromSave(persisted);
  const day = Math.max(1, Math.floor(s.day ?? 1));

  if (!decoded) {
    const emptyState = createAlienTechAscensionState(4604, day);
    return {
      initialized: false,
      unlocked: day >= LIVE_ALIEN_ASCENSION_START_DAY,
      unlockDay: LIVE_ALIEN_ASCENSION_START_DAY,
      day,
      lastEvaluatedDay: 0,
      salvage: createEmptySalvagePool(),
      totalSalvageCount: 0,
      unlockedTechs: [],
      activeDecoding: null,
      craftedEquipment: { ...emptyState.craftedEquipment },
      androids: [],
      builtTransports: { ...emptyState.builtTransports },
      builtCivics: { ...emptyState.builtCivics },
      provenance: [],
      modifiers: getAlienAscensionModifiers(emptyState, 'spacer'),
      totalRaidsDiscovered: 0,
      dryRaidStreak: 0,
      totalEurekas: 0,
      totalGlitches: 0,
      chronicleDigest: `Alien Salvage vaults unlock on Day ${LIVE_ALIEN_ASCENSION_START_DAY} via successful Offensive Raids (currently Day ${day}).`,
      aiMindDigest: `Xeno-Decoding Lab stands by until Day ${LIVE_ALIEN_ASCENSION_START_DAY} when Offensive Raids can uncover off-world Alien Crash Journey relics.`,
      saveBytes: 0,
    };
  }

  const totalSalvageCount = ALIEN_SALVAGE_IDS.reduce(
    (sum, id) => sum + Math.max(0, decoded.salvage[id] ?? 0),
    0
  );
  const saveBytes = persisted
    ? new TextEncoder().encode(JSON.stringify(encodeCompactAlienAscensionForSave(decoded, false))).length
    : 0;

  return {
    initialized: true,
    unlocked: true,
    unlockDay: LIVE_ALIEN_ASCENSION_START_DAY,
    day,
    lastEvaluatedDay: persisted ? persisted.d : decoded.day,
    salvage: { ...decoded.salvage },
    totalSalvageCount,
    unlockedTechs: [...decoded.unlockedTechs],
    activeDecoding: decoded.activeDecoding ? { ...decoded.activeDecoding } : null,
    craftedEquipment: { ...decoded.craftedEquipment },
    androids: decoded.androids.map((a) => ({ ...a })),
    builtTransports: { ...decoded.builtTransports },
    builtCivics: { ...decoded.builtCivics },
    provenance: decoded.provenance.map((p) => ({ ...p, artifacts: [...p.artifacts] })),
    modifiers: getAlienAscensionModifiers(decoded, 'spacer'),
    totalRaidsDiscovered: decoded.totalRaidsDiscovered,
    dryRaidStreak: decoded.dryRaidStreak,
    totalEurekas: decoded.totalEurekas,
    totalGlitches: decoded.totalGlitches,
    chronicleDigest: formatAlienAscensionChronicleDigest(decoded, 4),
    aiMindDigest: buildAlienAscensionAiMindDigest(decoded),
    saveBytes,
  };
}

/**
 * Hooks into Offensive Raid victories for Alien Crash Journey storytelling.
 * Strictly untouched on Day 1-9. Awards 1-2 rare Alien Salvage Artifacts on
 * vault breach and logs vivid plain-English Chronicle & AI Mind entries.
 */
export function triggerLiveRaidAlienSalvageDiscovery(
  s: GameState,
  opts: LiveRaidAlienSalvageOptions = {}
): LiveRaidAlienDiscoveryResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;

  if (day < LIVE_ALIEN_ASCENSION_START_DAY && !persisted) {
    return {
      discovered: false,
      artifactsAwarded: [],
      provenance: null,
      chronicleLine: null,
      reason: `Alien vault salvage discoveries unlock on Day ${LIVE_ALIEN_ASCENSION_START_DAY} or later.`,
      tooEarly: true,
    };
  }

  const raidSucceeded = opts.raidSucceeded !== false;
  if (!raidSucceeded) {
    return {
      discovered: false,
      artifactsAwarded: [],
      provenance: null,
      chronicleLine: null,
      reason: 'Offensive raid did not succeed; rival vault remained sealed.',
    };
  }

  const st =
    decodeCompactAlienAscensionFromSave(persisted) ??
    createAlienTechAscensionState(deriveAlienAscensionSeed(s), day);
  const factionName = toPlainAlienEnglish(opts.sourceFactionName ?? 'Rival Stronghold', 30);
  const baseTier: RivalVaultTier = opts.rivalTechTier ?? (day >= 20 ? 'spacer' : 'industrial');
  const basePowerScore = opts.raidPowerScore ?? Math.max(120, (s.pawns?.length ?? 4) * 35);

  // Wave 47 Track 2 cross-hook: active alien_crash_rumor world flags boost Offensive Raid Alien Salvage discovery
  const rumorIntel = peekActiveAlienCrashRumorIntel(s, day, factionName);
  const rumorBonus = rumorIntel.bonus;
  const effectiveTier: RivalVaultTier =
    rumorBonus <= 0
      ? baseTier
      : baseTier === 'primitive'
        ? rumorBonus >= 0.25
          ? 'spacer'
          : 'industrial'
        : baseTier === 'industrial'
          ? rumorBonus >= 0.25
            ? 'ancient'
            : 'spacer'
          : 'ancient';
  const effectivePowerScore = rumorBonus > 0 ? Math.max(basePowerScore, 200) : basePowerScore;

  let raidIdx = opts.raidIndex ?? st.totalRaidsDiscovered + st.dryRaidStreak;
  const dryStreakBefore = st.dryRaidStreak;
  let result = rollRaidAlienSalvageDiscovery(st, {
    raidDay: day,
    raidSucceeded: true,
    sourceFactionName: factionName,
    rivalTechTier: effectiveTier,
    raidPowerScore: effectivePowerScore,
    raidIndex: raidIdx,
  });

  // Scout-guided rumor leads grant deterministic follow-up vault sweeps if the outer cache missed
  if (!result.discovered && rumorBonus > 0) {
    const extraPasses = rumorBonus >= 0.25 || rumorIntel.directFactionMatch ? 4 : 2;
    for (let pass = 1; pass <= extraPasses && !result.discovered; pass++) {
      st.dryRaidStreak = dryStreakBefore;
      result = rollRaidAlienSalvageDiscovery(st, {
        raidDay: day,
        raidSucceeded: true,
        sourceFactionName: factionName,
        rivalTechTier: effectiveTier,
        raidPowerScore: effectivePowerScore,
        raidIndex: raidIdx + pass * 17,
      });
    }
    if (!result.discovered) {
      st.dryRaidStreak = dryStreakBefore + 1;
    }
  }

  if (!result.discovered && opts.forceVaultBreach) {
    for (let attempt = 1; attempt <= 12 && !result.discovered; attempt++) {
      raidIdx += 1;
      result = rollRaidAlienSalvageDiscovery(st, {
        raidDay: day,
        raidSucceeded: true,
        sourceFactionName: factionName,
        rivalTechTier: 'ancient',
        raidPowerScore: Math.max(220, effectivePowerScore),
        raidIndex: raidIdx,
      });
    }
  }

  setLiveAlienAscensionState(s, st);

  if (result.discovered && result.chronicleLine) {
    const names = result.artifactsAwarded.map((id) => ALIEN_SALVAGE_CATALOG[id].name).join(' and ');
    const rumorNote =
      rumorBonus > 0
        ? ` Scout intelligence from an active Alien Crash Rumor${rumorIntel.matchedFaction ? ` tracking ${rumorIntel.matchedFaction}` : ''} guided raiders straight to the hidden vault.`
        : '';
    recordAlienAscensionThoughtAndChronicle(s, {
      aiCategory: 'research',
      newsCategory: 'ring',
      title: `Alien Salvage Recovered: ${names}`,
      headline: `${result.chronicleLine}${rumorNote}`,
      plan: `w46_alien_salvage_${day}_${st.totalRaidsDiscovered}`,
      situation: `Day ${day} victorious offensive raid against ${factionName} breached a sealed off-world crash vault${rumorBonus > 0 ? ' using active Alien Crash Rumor scout leads' : ''}.`,
      decision: `Secure ${names} for the Xeno-Decoding Lab vault`,
      outcome: buildAlienAscensionAiMindDigest(st),
    });
  }

  return {
    ...result,
    alienCrashRumorBoostApplied: rumorBonus > 0,
    rumorDiscoveryBonus: rumorBonus,
    rumorMatchedFaction: rumorIntel.matchedFaction,
  };
}

/**
 * Paid live action to begin multi-day Xeno-Decoding Lab reverse-engineering
 * of an alien blueprint using real colony Steel, Silver, Components & Alien Salvage.
 */
export function startLiveXenoDecoding(
  s: GameState,
  techId: AlienBlueprintId
): XenoActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;

  if (day < LIVE_ALIEN_ASCENSION_START_DAY && !persisted) {
    return {
      ok: false,
      reason: `Xeno-Decoding Lab unlocks on Day ${LIVE_ALIEN_ASCENSION_START_DAY} after raid salvage discovery.`,
    };
  }

  const st =
    decodeCompactAlienAscensionFromSave(persisted) ??
    createAlienTechAscensionState(deriveAlienAscensionSeed(s), day);
  const lab = resolveColonyResearchLabAndScientist(s);
  const materials = readColonyAlienMaterials(s);

  const res = startXenoDecoding(st, techId, {
    day,
    hasResearchLab: lab.hasResearchLab,
    scientistName: lab.scientistName,
    scientistIntellectual: lab.scientistIntellectual,
    materials,
  });

  if (res.ok) {
    applyColonyAlienMaterials(s, materials);
    setLiveAlienAscensionState(s, st);
    const def = ALIEN_BLUEPRINT_CATALOG[techId];
    recordAlienAscensionThoughtAndChronicle(s, {
      aiCategory: 'research',
      newsCategory: 'ring',
      title: `Xeno-Decoding Started: ${def.name}`,
      headline: res.chronicleLine ?? `${lab.scientistName} began reverse-engineering ${def.name} in the Xeno-Decoding Lab.`,
      plan: `w46_xeno_decode_start_${techId}_${day}`,
      situation: `Day ${day} Xeno-Decoding Lab committed real colony reserves and Alien Salvage to ${def.name}.`,
      decision: `Reverse-engineer ${def.name} over ${def.decodeDays} days`,
      outcome: buildAlienAscensionAiMindDigest(st),
    });
  }

  return res;
}

/**
 * Paid live action to forge a decoded Alien Weapon or Adaptive Phase Exo-Armor
 * using real colony materials & Alien Salvage.
 */
export function forgeLiveAlienGear(
  s: GameState,
  itemId: AlienEquipmentId
): XenoActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;

  if (day < LIVE_ALIEN_ASCENSION_START_DAY && !persisted) {
    return {
      ok: false,
      reason: `Alien armory fabrication unlocks on Day ${LIVE_ALIEN_ASCENSION_START_DAY}.`,
    };
  }

  const st =
    decodeCompactAlienAscensionFromSave(persisted) ??
    createAlienTechAscensionState(deriveAlienAscensionSeed(s), day);
  const materials = readColonyAlienMaterials(s);
  const builderName = pickColonyEngineerName(s, 'Master Armorer');

  const res = craftAlienEquipment(st, itemId, {
    day,
    materials,
    builderName,
  });

  if (res.ok) {
    applyColonyAlienMaterials(s, materials);
    setLiveAlienAscensionState(s, st);
    const def = ALIEN_BLUEPRINT_CATALOG[itemId];
    recordAlienAscensionThoughtAndChronicle(s, {
      aiCategory: 'defense',
      newsCategory: 'ring',
      title: `Alien Gear Forged: ${def.name}`,
      headline: res.chronicleLine ?? `${builderName} forged ${def.name} from reverse-engineered alien alloys.`,
      plan: `w46_alien_gear_${itemId}_${day}_${st.craftedEquipment[itemId]}`,
      situation: `Day ${day} colony armory fabricated ${def.name} using verified Alien Salvage and colony metals.`,
      decision: `Commission ${def.name} for frontier defense squads`,
      outcome: buildAlienAscensionAiMindDigest(st),
    });
  }

  return res;
}

/**
 * Paid live action to ascend a living colonist into a Xeno-Android Chassis
 * with Ideoligion cultural reaction, bleeding/infection immunity & +28% efficiency.
 */
export function ascendLiveColonistToAndroid(
  s: GameState,
  pawnId: string
): AscendColonistResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;

  if (day < LIVE_ALIEN_ASCENSION_START_DAY && !persisted) {
    return {
      ok: false,
      reason: `Xeno-Android Body Ascension unlocks on Day ${LIVE_ALIEN_ASCENSION_START_DAY}.`,
      android: null,
      ideoligionReaction: null,
    };
  }

  const pawn = (s.pawns ?? []).find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead);
  if (!pawn) {
    return {
      ok: false,
      reason: 'Selected colonist is not available for Xeno-Android Body Ascension.',
      android: null,
      ideoligionReaction: null,
    };
  }

  const st =
    decodeCompactAlienAscensionFromSave(persisted) ??
    createAlienTechAscensionState(deriveAlienAscensionSeed(s), day);
  const idx = getColonyIndex(s);
  const alienGrid = getAlienPhysicalGridSummary(s);
  const hasMedicalOrCyberLab =
    (idx.structureCounts.research_bench ?? 0) > 0 ||
    (idx.structureCounts.fabrication_bench ?? 0) > 0 ||
    (idx.structureCounts.multi_analyzer ?? 0) > 0 ||
    (idx.structureCounts.drug_lab ?? 0) > 0 ||
    (idx.structureCounts.bed ?? 0) > 0 ||
    alienGrid.androidCradle.operational > 0;
  const materials = readColonyAlienMaterials(s);
  const colonyCreed = aug.livingExpansion?.ideoligion?.colonyCreed;

  const res = ascendColonistToAndroid(st, {
    colonistId: pawn.id,
    colonistName: pawn.name,
    day,
    hasMedicalOrCyberLab,
    materials,
    colonyCreed,
  });

  if (res.ok && res.android) {
    applyColonyAlienMaterials(s, materials);
    pawn.bleeding = 0;
    pawn.illness = null;
    pawn.hasBionic = true;
    pawn.epithet = 'Xeno-Android';
    if (res.ideoligionReaction) {
      const moodDelta = Math.max(-10, Math.min(12, res.ideoligionReaction.colonyMoraleDelta));
      for (const p of s.pawns ?? []) {
        if (p.faction === 'colony' && !p.dead) {
          p.mood = Math.max(15, Math.min(100, (p.mood ?? 70) + moodDelta));
        }
      }
    }
    setLiveAlienAscensionState(s, st);
    recordAlienAscensionThoughtAndChronicle(s, {
      aiCategory: 'faith',
      newsCategory: 'ring',
      title: `Xeno-Android Ascension: ${res.android.colonistName}`,
      headline: res.chronicleLine ?? `${res.android.colonistName} ascended into a Xeno-Android chassis.`,
      plan: `w46_android_${pawn.id}_${day}`,
      situation: `Day ${day} cybernetic surgery transitioned ${res.android.colonistName} into a synthetic Xeno-Android chassis.`,
      decision: `Complete Xeno-Android Body Ascension for ${res.android.colonistName}`,
      outcome: res.ideoligionReaction?.chronicleLine ?? buildAlienAscensionAiMindDigest(st),
    });
  }

  return res;
}

/**
 * Paid live action to build a decoded Alien Transport (Anti-Grav Skimmer,
 * Phase-Gate Teleporter, Xeno-Drive Gravship) or Alien Civic Marvel
 * (Dream Dome, Zero-G Arena, Empathic Spire, 5000W Zero-Point Generator,
 * Bio-Alloy Wall, Molecular Synth-Kitchen).
 */
export function buildLiveAlienStructure(
  s: GameState,
  structureId: AlienTransportId | AlienCivicId
): XenoActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;

  if (day < LIVE_ALIEN_ASCENSION_START_DAY && !persisted) {
    return {
      ok: false,
      reason: `Alien infrastructure construction unlocks on Day ${LIVE_ALIEN_ASCENSION_START_DAY}.`,
    };
  }

  const st =
    decodeCompactAlienAscensionFromSave(persisted) ??
    createAlienTechAscensionState(deriveAlienAscensionSeed(s), day);
  const materials = readColonyAlienMaterials(s);
  const builderName = pickColonyEngineerName(s, 'Chief Engineer');

  const isTransport = (ALIEN_TRANSPORT_IDS as readonly string[]).includes(structureId);
  const isCivic = (ALIEN_CIVIC_IDS as readonly string[]).includes(structureId);
  if (!isTransport && !isCivic) {
    return { ok: false, reason: 'Unknown alien structure blueprint requested.' };
  }

  const res = isTransport
    ? constructAlienTransport(st, structureId as AlienTransportId, { day, materials, builderName })
    : constructAlienCivicMarvel(st, structureId as AlienCivicId, { day, materials, builderName });

  if (res.ok) {
    applyColonyAlienMaterials(s, materials);
    setLiveAlienAscensionState(s, st);
    const def = ALIEN_BLUEPRINT_CATALOG[structureId];
    recordAlienAscensionThoughtAndChronicle(s, {
      aiCategory: 'economy',
      newsCategory: 'ring',
      title: `Alien Marvel Built: ${def.name}`,
      headline: res.chronicleLine ?? `${builderName} completed ${def.name}.`,
      plan: `w46_alien_struct_${structureId}_${day}`,
      situation: `Day ${day} colony engineers assembled ${def.name} using reverse-engineered alien blueprints.`,
      decision: `Bring ${def.name} online for the settlement`,
      outcome: buildAlienAscensionAiMindDigest(st),
    });
  }

  return res;
}

export interface LiveMajorRaidAlienSalvageResult {
  recovered: boolean;
  salvageId: AlienSalvageId | null;
  defeatedRaiders: number;
  day: number;
  reason: string;
}

/**
 * Evaluates genuine Day 14+ defensive major raid victories (>= 4 defeated raiders,
 * 4-day cooldown, real combat victory only, ZERO freebies) and deterministically
 * recovers +1 Alien Salvage into `livingExpansion.alienAscension` with plain-English
 * Chronicle + AI Mind entries. Strictly zero-op on Day 1-9.
 */
function evaluateLiveMajorRaidAlienSalvage(
  s: GameState,
  clock?: BridgeRuntimeClock
): LiveMajorRaidAlienSalvageResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const raidsDefeatedNow = Math.max(0, Math.floor(s.raidsDefeated ?? 0));
  const raidersDefeatedNow = Math.max(0, Math.floor(s.stats?.raidersDefeated ?? 0));

  // Strict Day 1-9 isolation: never mutate GameState or livingExpansion before Day 10
  if (day < LIVE_ALIEN_ASCENSION_START_DAY) {
    if (clock) {
      clock.lastMajorRaidSalvageRaidsObserved = raidsDefeatedNow;
      clock.lastMajorRaidSalvageRaidersObserved = raidersDefeatedNow;
      clock.lastMajorRaidSalvageWaveRaiderIds.clear();
    }
    return {
      recovered: false,
      salvageId: null,
      defeatedRaiders: 0,
      day,
      reason: 'Day 1-9 strictly isolated.',
    };
  }

  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;

  const campRaiders = (s.pawns ?? []).filter(
    (p) => p.faction === 'raider' && isAtCamp(p) && p.job?.label !== 'Leaving with tribute'
  );
  const activeCampRaiders = campRaiders.filter((p) => !p.dead && !p.downed);

  // Track active wave raider IDs while combat is ongoing (never award mid-combat)
  if (activeCampRaiders.length > 0 || hasActiveColonyRaid(s)) {
    if (clock) {
      for (const r of campRaiders) {
        clock.lastMajorRaidSalvageWaveRaiderIds.add(r.id);
      }
    }
    return {
      recovered: false,
      salvageId: null,
      defeatedRaiders: 0,
      day,
      reason: 'Raid combat still active.',
    };
  }

  // Day 10-13: keep baseline cursors synced so pre-Day-14 raid kills never roll into Day 14+
  if (day < LIVE_MAJOR_RAID_SALVAGE_START_DAY) {
    if (clock) {
      clock.lastMajorRaidSalvageRaidsObserved = raidsDefeatedNow;
      clock.lastMajorRaidSalvageRaidersObserved = raidersDefeatedNow;
      clock.lastMajorRaidSalvageWaveRaiderIds.clear();
    }
    if (persisted) {
      persisted.lr = raidsDefeatedNow;
      persisted.lk = raidersDefeatedNow;
    }
    return {
      recovered: false,
      salvageId: null,
      defeatedRaiders: 0,
      day,
      reason: `Major raid salvage recovery unlocks on Day ${LIVE_MAJOR_RAID_SALVAGE_START_DAY}.`,
    };
  }

  const hasPersistedCursor = Boolean(persisted && typeof persisted.lr === 'number');
  if (!hasPersistedCursor && !clock) {
    if (persisted) {
      persisted.lr = raidsDefeatedNow;
      persisted.lk = raidersDefeatedNow;
    }
    return {
      recovered: false,
      salvageId: null,
      defeatedRaiders: 0,
      day,
      reason: 'Initialized Day 14+ raid victory cursor without fabricating historical salvage.',
    };
  }

  const prevRaids = hasPersistedCursor
    ? Math.max(0, Math.floor(persisted!.lr!))
    : clock!.lastMajorRaidSalvageRaidsObserved;
  const prevRaiders =
    persisted && typeof persisted.lk === 'number'
      ? Math.max(0, Math.floor(persisted.lk))
      : clock
        ? clock.lastMajorRaidSalvageRaidersObserved
        : raidersDefeatedNow;

  // No new genuine combat raid victory recorded
  if (raidsDefeatedNow <= prevRaids) {
    if (persisted && persisted.lr === undefined) {
      persisted.lr = raidsDefeatedNow;
      persisted.lk = raidersDefeatedNow;
    }
    if (clock) {
      clock.lastMajorRaidSalvageRaidsObserved = raidsDefeatedNow;
      if (clock.lastMajorRaidSalvageWaveRaiderIds.size > 0) {
        clock.lastMajorRaidSalvageWaveRaiderIds.clear();
      }
    }
    return {
      recovered: false,
      salvageId: null,
      defeatedRaiders: 0,
      day,
      reason: 'No new combat raid victory observed.',
    };
  }

  // Genuine combat raid victory observed (`s.raidsDefeated` increased after real defense)
  const killDelta = Math.max(0, raidersDefeatedNow - prevRaiders);
  const waveIds = clock?.lastMajorRaidSalvageWaveRaiderIds;
  let downedInWave = 0;
  for (const p of s.pawns ?? []) {
    if (
      p.faction === 'raider' &&
      !p.dead &&
      p.downed &&
      p.job?.label !== 'Leaving with tribute' &&
      (!waveIds || waveIds.size === 0 || waveIds.has(p.id))
    ) {
      downedInWave += 1;
    }
  }
  let trackedWaveDefeated = 0;
  if (waveIds && waveIds.size > 0) {
    for (const id of waveIds) {
      const p = (s.pawns ?? []).find((x) => x.id === id);
      if (!p || p.dead || p.downed) {
        trackedWaveDefeated += 1;
      }
    }
  }
  const defeatedRaiders = Math.max(killDelta + downedInWave, trackedWaveDefeated);

  const lastCooldownDay =
    persisted && typeof persisted.lc === 'number' && Number.isFinite(persisted.lc)
      ? Math.max(0, Math.floor(persisted.lc))
      : 0;
  const cooldownReady =
    lastCooldownDay === 0 || day - lastCooldownDay >= LIVE_MAJOR_RAID_SALVAGE_COOLDOWN_DAYS;
  const hasLivingDefender = (s.pawns ?? []).some((p) => p.faction === 'colony' && !p.dead);

  // Consume this raid victory cursor cleanly regardless of threshold/cooldown so kills never roll over
  if (clock) {
    clock.lastMajorRaidSalvageRaidsObserved = raidsDefeatedNow;
    clock.lastMajorRaidSalvageRaidersObserved = raidersDefeatedNow;
    clock.lastMajorRaidSalvageWaveRaiderIds.clear();
  }

  if (!hasLivingDefender) {
    if (persisted) {
      persisted.lr = raidsDefeatedNow;
      persisted.lk = raidersDefeatedNow;
    }
    return {
      recovered: false,
      salvageId: null,
      defeatedRaiders,
      day,
      reason: 'No living defenders remain to recover battlefield salvage.',
    };
  }

  if (defeatedRaiders < LIVE_MAJOR_RAID_SALVAGE_MIN_DEFEATED_RAIDERS) {
    if (persisted) {
      persisted.lr = raidsDefeatedNow;
      persisted.lk = raidersDefeatedNow;
    }
    return {
      recovered: false,
      salvageId: null,
      defeatedRaiders,
      day,
      reason: `Skirmish had ${defeatedRaiders} defeated raiders (minimum ${LIVE_MAJOR_RAID_SALVAGE_MIN_DEFEATED_RAIDERS} required for Alien Salvage recovery).`,
    };
  }

  if (!cooldownReady) {
    if (persisted) {
      persisted.lr = raidsDefeatedNow;
      persisted.lk = raidersDefeatedNow;
    }
    return {
      recovered: false,
      salvageId: null,
      defeatedRaiders,
      day,
      reason: `Major raid salvage recovery cooling down (${day - lastCooldownDay}/${LIVE_MAJOR_RAID_SALVAGE_COOLDOWN_DAYS} days elapsed).`,
    };
  }

  // Deterministic +1 earned Alien Salvage recovery (zero non-seeded RNG, zero freebies)
  const st =
    decodeCompactAlienAscensionFromSave(persisted) ??
    createAlienTechAscensionState(deriveAlienAscensionSeed(s), day);
  const hashVal = hashStringSeed(
    `major_raid_salvage:${deriveAlienAscensionSeed(s)}:${day}:${raidsDefeatedNow}:${defeatedRaiders}:${st.totalRaidsDiscovered}`
  );
  const salvageId: AlienSalvageId = ALIEN_SALVAGE_IDS[hashVal % ALIEN_SALVAGE_IDS.length];
  const salvageSpec = ALIEN_SALVAGE_CATALOG[salvageId];

  st.day = Math.max(st.day, day);
  st.salvage[salvageId] = Math.max(0, Math.floor(st.salvage[salvageId] ?? 0)) + 1;
  st.totalRaidsDiscovered += 1;

  const chronicleLine = `Day ${day}: Defenders defeated ${defeatedRaiders} raiders in a major assault and recovered 1 ${salvageSpec.name} from the wreckage.`;
  st.provenance.push({
    raidDay: day,
    sourceFaction: 'Raider Warband',
    artifacts: [salvageId],
    chronicleLine,
  });
  if (st.provenance.length > 6) {
    st.provenance.splice(0, st.provenance.length - 6);
  }
  st.chronicle.push({
    day,
    kind: 'discovery',
    text: chronicleLine,
  });
  if (st.chronicle.length > 8) {
    st.chronicle.splice(0, st.chronicle.length - 8);
  }

  setLiveAlienAscensionState(s, st, {
    lr: raidsDefeatedNow,
    lk: raidersDefeatedNow,
    lc: day,
  });

  if (!s.care?.active) {
    recordAlienAscensionThoughtAndChronicle(s, {
      aiCategory: 'defense',
      newsCategory: 'ring',
      title: `Major Raid Salvage Recovered: ${salvageSpec.name}`,
      headline: chronicleLine,
      plan: `w56_major_raid_salvage_${day}_${raidsDefeatedNow}`,
      situation: `Day ${day} perimeter defenders won a major combat raid with ${defeatedRaiders} defeated raiders.`,
      decision: `Secure 1 recovered ${salvageSpec.name} from the raid wreckage for the Xeno-Decoding Lab`,
      outcome: buildAlienAscensionAiMindDigest(st),
    });
  }

  return {
    recovered: true,
    salvageId,
    defeatedRaiders,
    day,
    reason: chronicleLine,
  };
}

/**
 * Daily deterministic live stepper for Wave 46 Alien Salvage, Xeno-Decoding Lab
 * & Ascension modifiers. Strictly untouched on Day 1-9; idempotent per integer day
 * so 30Hz === 60Hz parity holds bit-for-bit.
 */
export function stepLiveAlienTechDaily(s: GameState): StepXenoDecodingResult | null {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;

  if (day < LIVE_ALIEN_ASCENSION_START_DAY && !persisted) {
    return null;
  }

  const carriedExoBlueprints = extractWorld2CarriedAlienBlueprints(s);
  const decodedExisting = decodeCompactAlienAscensionFromSave(persisted);
  const missingCarriedBlueprints =
    carriedExoBlueprints.length > 0
      ? carriedExoBlueprints.filter((bp) => !decodedExisting?.unlockedTechs.includes(bp))
      : [];

  const isFirstInit = !persisted;
  if (!isFirstInit && persisted && day <= persisted.d) {
    if (missingCarriedBlueprints.length > 0 && decodedExisting) {
      for (const bp of missingCarriedBlueprints) {
        if (!decodedExisting.unlockedTechs.includes(bp)) {
          decodedExisting.unlockedTechs.push(bp);
        }
      }
      setLiveAlienAscensionState(s, decodedExisting);
    }
    evaluateLiveMajorRaidAlienSalvage(s, runtimeClocks.get(s));
    return null;
  }

  const st =
    decodedExisting ??
    createAlienTechAscensionState(deriveAlienAscensionSeed(s), day);

  // World #2+ Exoplanet blueprint carryover hydration (idempotent, zero freebie salvage!)
  if (missingCarriedBlueprints.length > 0) {
    for (const bp of missingCarriedBlueprints) {
      if (!st.unlockedTechs.includes(bp)) {
        st.unlockedTechs.push(bp);
      }
    }
  }

  let stepResult: StepXenoDecodingResult | null = null;
  const lab = resolveColonyResearchLabAndScientist(s);
  const alienGrid = getAlienPhysicalGridSummary(s);
  const hasPoweredPhysicalXenoLab = alienGrid.gridPowered && alienGrid.xenoLab.operational > 0;
  const hasPoweredPhysicalDreamDome =
    day >= WAVE49_FACILITY_SYNERGY_START_DAY &&
    alienGrid.gridPowered &&
    alienGrid.dreamDome.operational > 0;
  const modsBefore = getAlienAscensionModifiers(st, 'spacer');
  const labPowered = lab.labPowered || modsBefore.cleanPowerWatts > 0;

  // Step active multi-day Xeno-Decoding project for each elapsed integer day
  const startDay = isFirstInit ? day : Math.max(st.day + 1, persisted ? persisted.d + 1 : day);
  for (let d = startDay; d <= day; d++) {
    st.day = d;
    if (st.activeDecoding) {
      const progressBefore = st.activeDecoding.progressDays;
      const decodingBlueprintId = st.activeDecoding.blueprintId;
      const decodingDuration = st.activeDecoding.durationDays;
      const decodingScientist = st.activeDecoding.scientistName;
      const res = stepXenoDecodingDaily(st, {
        day: d,
        hasResearchLab: lab.hasResearchLab,
        labPowered,
        scientistIntellectual: lab.scientistIntellectual,
      });
      stepResult = res;

      // Wave 49 Track 2: Operational powered physical xeno_lab grants +35% faster daily decoding
      let physicalLabAccelerated = false;
      if (
        hasPoweredPhysicalXenoLab &&
        res.ok &&
        res.outcome !== 'paused' &&
        res.outcome !== 'idle' &&
        !res.completed &&
        st.activeDecoding
      ) {
        const baseGain = Math.max(0, st.activeDecoding.progressDays - progressBefore);
        const bonusGain = Math.round(baseGain * (WAVE49_XENO_LAB_SPEED_MULTIPLIER - 1) * 100) / 100;
        if (bonusGain > 0) {
          physicalLabAccelerated = true;
          st.activeDecoding.progressDays = Math.min(
            st.activeDecoding.durationDays,
            Math.round((st.activeDecoding.progressDays + bonusGain) * 100) / 100
          );
          res.progressDays = st.activeDecoding.progressDays;
          if (st.activeDecoding.progressDays >= st.activeDecoding.durationDays) {
            const unlockedId = st.activeDecoding.blueprintId;
            const def = ALIEN_BLUEPRINT_CATALOG[unlockedId];
            if (!st.unlockedTechs.includes(unlockedId)) {
              st.unlockedTechs.push(unlockedId);
            }
            const completionLine = `Day ${d}: Xeno-Decoding complete! ${decodingScientist} unlocked ${def.name} ahead of schedule using the powered Xeno-Decoding Lab.`;
            st.chronicle.push({ day: d, kind: 'unlocked', text: completionLine });
            if (st.chronicle.length > 24) {
              st.chronicle.splice(0, st.chronicle.length - 24);
            }
            st.activeDecoding = null;
            res.active = false;
            res.completed = true;
            res.progressDays = def.decodeDays;
            res.durationDays = def.decodeDays;
            res.unlockedBlueprintId = unlockedId;
            res.chronicleLine = completionLine;
          }
        }
      }

      if (res.completed && res.unlockedBlueprintId) {
        const def = ALIEN_BLUEPRINT_CATALOG[res.unlockedBlueprintId];
        recordAlienAscensionThoughtAndChronicle(s, {
          aiCategory: 'research',
          newsCategory: 'ring',
          title: `Xeno-Decoding Breakthrough: ${def.name}`,
          headline: res.chronicleLine ?? `Xeno-Decoding Lab unlocked ${def.name} for colony production.`,
          plan: `w46_xeno_unlocked_${res.unlockedBlueprintId}_${d}`,
          situation: `Day ${d} Xeno-Decoding Lab completed reverse-engineering ${def.name}.`,
          decision: `Certify ${def.name} blueprint for colony fabrication`,
          outcome: buildAlienAscensionAiMindDigest(st),
        });
      } else if ((res.outcome === 'eureka' || res.outcome === 'glitch') && res.chronicleLine) {
        recordAlienAscensionThoughtAndChronicle(s, {
          aiCategory: 'research',
          newsCategory: 'ring',
          title:
            res.outcome === 'eureka'
              ? 'Xeno-Decoding Lab Eureka'
              : 'Xeno-Decoding Lab Calibration Glitch',
          headline: res.chronicleLine,
          plan: `w46_xeno_${res.outcome}_${d}`,
          situation: `Day ${d} reverse-engineering cycle recorded a ${res.outcome} event.`,
          decision:
            res.outcome === 'eureka'
              ? 'Accelerate alien blueprint decoding using harmonic cipher insight'
              : 'Stabilize containment relays and resume lab decoding safely',
          outcome: buildAlienAscensionAiMindDigest(st),
        });
      }

      if (physicalLabAccelerated && !res.completed) {
        const activeDef = ALIEN_BLUEPRINT_CATALOG[decodingBlueprintId];
        const pct = Math.min(99, Math.round((res.progressDays / Math.max(1, decodingDuration)) * 100));
        const cleanScientist = toPlainAlienEnglish(decodingScientist, 24);
        const labNote = `Powered Xeno-Decoding Lab accelerated ${cleanScientist} on ${activeDef.name} by 35% (${res.progressDays.toFixed(2)} of ${decodingDuration} days, ${pct}% complete).`;
        let stream = getLiveAiMindStream(s);
        stream = recordAiThought(stream, {
          day: d,
          hour: Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 12))),
          actorId: 'xeno_decoding_director',
          actorName: 'Xeno-Decoding Director AI',
          actorRole: 'steward',
          brainSource: 'tactical_brain',
          category: 'research',
          situation: `Day ${d} powered Xeno-Decoding Lab focused dedicated optics on ${activeDef.name}.`,
          optionsConsidered: [
            {
              label: `Run high-gain harmonic scan for ${activeDef.name} in the powered Xeno-Decoding Lab`,
              score: 95,
              chosen: true,
            },
            {
              label: 'Fall back to unassisted bench decoding',
              score: 32,
              rejectedReason: 'The powered Xeno-Decoding Lab accelerates reverse-engineering by 35%',
            },
          ],
          decision: `Accelerate ${activeDef.name} reverse-engineering in the physical Xeno-Decoding Lab`,
          actionTaken: labNote,
          outcome: `${activeDef.name} advanced to ${pct}% completion using existing colony grid power.`,
        });
        setLiveAiMindStream(s, stream);
      }
    }
  }

  // Apply balanced capped daily Alien Ascension modifiers to live colony state
  const mods = getAlienAscensionModifiers(st, 'spacer');

  // 1. Zero-Point Generator clean power top-up for colony batteries
  if (mods.cleanPowerWatts > 0) {
    const idx = getColonyIndex(s);
    const batteryCount = idx.structureCounts.battery ?? 0;
    if (batteryCount > 0) {
      const maxCharge = batteryCount * 400;
      const topUp = Math.min(200, Math.round(mods.cleanPowerWatts / 50));
      s.batteryCharge = Math.min(maxCharge, (s.batteryCharge ?? 0) + topUp);
    }
  }

  // 2. Alien Civic Marvels mood & harmony lift (gentle capped lift toward 95)
  if (mods.colonyMoodBonus > 0) {
    const dailyLift = Math.min(4, Math.max(1, Math.round(mods.colonyMoodBonus / 4)));
    for (const p of s.pawns ?? []) {
      if (p.faction === 'colony' && !p.dead && (p.mood ?? 70) < 95) {
        p.mood = Math.min(95, (p.mood ?? 70) + dailyLift);
      }
    }
  }

  // 2b. Wave 49 Track 2: Operational powered Holographic Dream-Dome lifts awake camp colonists (+4 mood, +6 joy, capped)
  if (hasPoweredPhysicalDreamDome) {
    for (const p of s.pawns ?? []) {
      if (
        p.faction === 'colony' &&
        !p.dead &&
        !p.downed &&
        isAtCamp(p) &&
        p.job?.type !== 'sleep'
      ) {
        p.mood = Math.min(100, Math.round((p.mood ?? 70) + WAVE49_DREAM_DOME_MOOD_BONUS));
        p.joy = Math.min(100, Math.round((p.joy ?? 70) + WAVE49_DREAM_DOME_JOY_BONUS));
      }
    }
  }

  // 3. Bio-Alloy Wall overnight self-healing (capped by wallSelfHealPerDayPct)
  if (mods.wallSelfHealPerDayPct > 0 && Array.isArray(s.tiles)) {
    const healFrac = Math.min(0.35, mods.wallSelfHealPerDayPct / 100);
    for (const row of s.tiles) {
      if (!Array.isArray(row)) continue;
      for (const tile of row) {
        const stObj = tile?.structure;
        if (
          stObj &&
          (stObj.type === 'wood_wall' ||
            stObj.type === 'stone_wall' ||
            stObj.type === 'bio_alloy_wall') &&
          stObj.hp < stObj.maxHp
        ) {
          stObj.hp = Math.min(stObj.maxHp, stObj.hp + Math.max(1, Math.ceil(stObj.maxHp * healFrac)));
        }
      }
    }
  }

  // 4. Xeno-Android colonists maintain bleeding & infection immunity daily
  if (st.androids.length > 0) {
    const androidIds = new Set(st.androids.map((a) => a.colonistId));
    for (const p of s.pawns ?? []) {
      if (p.faction === 'colony' && !p.dead && androidIds.has(p.id)) {
        p.bleeding = 0;
        p.illness = null;
      }
    }
  }

  const activeClock = runtimeClocks.get(s);
  const initCursorMeta =
    persisted?.lr !== undefined
      ? undefined
      : {
          lr: activeClock
            ? activeClock.lastMajorRaidSalvageRaidsObserved
            : Math.max(0, Math.floor(s.raidsDefeated ?? 0)),
          lk: activeClock
            ? activeClock.lastMajorRaidSalvageRaidersObserved
            : Math.max(0, Math.floor(s.stats?.raidersDefeated ?? 0)),
        };
  setLiveAlienAscensionState(s, st, initCursorMeta);
  evaluateLiveMajorRaidAlienSalvage(s, activeClock);
  return stepResult;
}

/**
 * Alias for `stepLiveAlienTechDaily` for callers referencing `stepLiveAlienAscension`.
 */
export function stepLiveAlienAscension(s: GameState): StepXenoDecodingResult | null {
  return stepLiveAlienTechDaily(s);
}

// ============================================================================
// Wave 47 Track 2 — Live Dynamic Storyteller & Surprise Events Bridge
//
// Strictly lazy-initialized on Day >= 4 (100% untouched on Day 1-3 so early
// survival and legacy saves remain bit-for-bit identical).
// Deterministic 30Hz === 60Hz parity, zero unseeded randomness, compact
// < 1.2 KB save under livingExpansion.storyteller (+ wave47Storyteller mirror
// deduplicated in storage.ts).
// CRITICAL ESM RULE: All top-level constants use literal numbers (never
// imported constants) to guarantee zero Rollup circular TDZ issues.
// ============================================================================

export const LIVE_STORYTELLER_START_DAY = 4;
export const LIVE_STORYTELLER_SAVE_VERSION = 1;
export const LIVE_STORYTELLER_MAX_SAVE_BYTES = 1180;

export interface CompactLiveDynamicStorytellerSave {
  v: 1;
  /** Last integer day evaluated by the live dynamic storyteller bridge. */
  d: number;
  /** Compact serialized DynamicStorytellerState payload object (strictly < 1.2 KB). */
  p: Record<string, unknown>;
}

export interface LiveDynamicStorytellerSnapshot {
  initialized: boolean;
  unlocked: boolean;
  unlockDay: number;
  day: number;
  lastEvaluatedDay: number;
  persona: StorytellerPersona;
  personaLabel: string;
  era: CivilizationEra;
  colonyTension: number;
  recentDramaCooldown: number;
  eventsTriggered: number;
  eventsResolved: number;
  activeEvent: ActiveStorytellerEvent | null;
  activeChoices: readonly StorytellerChoiceDef[];
  activeModifiers: ActiveStorytellerModifier[];
  modifiers: StorytellerAggregateModifiers;
  alienCrashRumorFactions: AlienCrashRumorMark[];
  factionPacts: FactionPactRecord[];
  chronicle: StorytellerChronicleEntry[];
  chronicleDigest: string[];
  aiMindDigest: StorytellerAiMindDigest;
  autopilotActive: boolean;
  saveBytes: number;
}

export interface LiveDynamicStorytellerStepResult {
  day: number;
  triggered: boolean;
  autoResolved: boolean;
  activeEvent: ActiveStorytellerEvent | null;
  autoResolution: StorytellerAutoResolveResult | null;
  step: StorytellerDailyStepResult | null;
  colonyTension: number;
  recentDramaCooldown: number;
  reason: string;
}

function toPlainStorytellerEnglish(text: string, maxLen = 180): string {
  return sanitizePlainLabel(text.replace(/_/g, ' '), maxLen);
}

function deriveStorytellerSeed(s: GameState): number {
  return ((deriveWorldSeed(s) ^ 0x47c5a913) >>> 0) || 4702;
}

function deriveStorytellerPersona(s: GameState): StorytellerPersona {
  if (s.directorId === 'zero_signal') return 'randy';
  if (s.directorId === 'kestrel') return 'norland_chronicle';
  return 'cassandra';
}

function deriveStorytellerEra(s: GameState, day: number): CivilizationEra {
  const aug = s as BridgeAugmentedState;
  const alienPersisted = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;
  const alienDecoded = decodeCompactAlienAscensionFromSave(alienPersisted);
  if (alienDecoded && alienDecoded.unlockedTechs.length > 0) {
    return 'alien';
  }
  if (s.research?.unlocked?.starship || s.research?.unlocked?.precision_turrets) {
    return 'spacer';
  }
  if (s.research?.unlocked?.electricity || s.research?.unlocked?.armory || day >= 12) {
    return 'industrial';
  }
  return 'primitive';
}

function readColonyStorytellerResources(s: GameState): StorytellerResourcePool {
  const meal = Math.max(0, Math.floor(s.resources.meal ?? 0));
  const rawFood = Math.max(0, Math.floor(s.resources.raw_food ?? 0));
  return {
    silver: Math.max(0, Math.floor(s.resources.silver ?? 0)),
    food: meal + rawFood,
    wood: Math.max(0, Math.floor(s.resources.wood ?? 0)),
    steel: Math.max(0, Math.floor(s.resources.steel ?? 0)),
    stone: Math.max(0, Math.floor(s.resources.stone ?? 0)),
    medicine: Math.max(0, Math.floor(s.resources.medicine ?? 0)),
    components: Math.max(0, Math.floor(s.resources.component ?? 0)),
  };
}

function applyColonyStorytellerResourceDelta(
  s: GameState,
  before: StorytellerResourcePool,
  after: StorytellerResourcePool
): void {
  const silverDelta = Math.trunc(after.silver - before.silver);
  if (silverDelta !== 0) {
    s.resources.silver = Math.max(0, Math.floor((s.resources.silver ?? 0) + silverDelta));
  }
  const woodDelta = Math.trunc(after.wood - before.wood);
  if (woodDelta !== 0) {
    s.resources.wood = Math.max(0, Math.floor((s.resources.wood ?? 0) + woodDelta));
  }
  const steelDelta = Math.trunc(after.steel - before.steel);
  if (steelDelta !== 0) {
    s.resources.steel = Math.max(0, Math.floor((s.resources.steel ?? 0) + steelDelta));
  }
  const stoneDelta = Math.trunc(after.stone - before.stone);
  if (stoneDelta !== 0) {
    s.resources.stone = Math.max(0, Math.floor((s.resources.stone ?? 0) + stoneDelta));
  }
  const medDelta = Math.trunc(after.medicine - before.medicine);
  if (medDelta !== 0) {
    s.resources.medicine = Math.max(0, Math.floor((s.resources.medicine ?? 0) + medDelta));
  }
  const compDelta = Math.trunc(after.components - before.components);
  if (compDelta !== 0) {
    s.resources.component = Math.max(0, Math.floor((s.resources.component ?? 0) + compDelta));
  }
  const foodDelta = Math.trunc(after.food - before.food);
  if (foodDelta < 0) {
    let remaining = -foodDelta;
    const mealAvail = Math.max(0, Math.floor(s.resources.meal ?? 0));
    const mealSpend = Math.min(mealAvail, remaining);
    s.resources.meal = Math.max(0, (s.resources.meal ?? 0) - mealSpend);
    remaining -= mealSpend;
    if (remaining > 0) {
      const rawAvail = Math.max(0, Math.floor(s.resources.raw_food ?? 0));
      const rawSpend = Math.min(rawAvail, remaining);
      s.resources.raw_food = Math.max(0, (s.resources.raw_food ?? 0) - rawSpend);
    }
  } else if (foodDelta > 0) {
    s.resources.meal = Math.max(0, Math.floor((s.resources.meal ?? 0) + foodDelta));
  }
}

function buildStorytellerContextForColony(s: GameState, day: number): {
  era: CivilizationEra;
  wealth: number;
  dynasty: StorytellerDynastySnapshot;
  autopilotPosture: AutopilotPosture;
} {
  const aug = s as BridgeAugmentedState;
  const idx = getColonyIndex(s);
  const livingColonists = (s.pawns ?? [])
    .filter((p) => p.faction === 'colony' && !p.dead)
    .sort((a, b) => a.id.localeCompare(b.id));
  const averageMood =
    livingColonists.length > 0
      ? Math.round(
          livingColonists.reduce((sum, p) => sum + (Number.isFinite(p.mood) ? p.mood : 65), 0) /
            livingColonists.length
        )
      : 65;
  const colonistNames = livingColonists
    .slice(0, 8)
    .map((p) => toPlainStorytellerEnglish(p.name, 24))
    .filter(Boolean);
  const rivalFactionNames = (s.factions ?? [])
    .filter((f) => Boolean(f?.name))
    .map((f) => toPlainStorytellerEnglish(f.name, 28))
    .filter(Boolean);

  const pool = readColonyStorytellerResources(s);
  const wealth = Math.max(
    200,
    Math.round(
      pool.silver +
        pool.steel * 2 +
        pool.wood * 2 +
        pool.stone +
        pool.food * 3 +
        pool.medicine * 20 +
        pool.components * 35 +
        livingColonists.length * 120
    )
  );

  const creed = aug.livingExpansion?.ideoligion?.colonyCreed;
  const dynasty: StorytellerDynastySnapshot = {
    hasNobles: Boolean(aug.livingExpansion?.norlandCourt) || livingColonists.length >= 4,
    hasChildren:
      livingColonists.some((p) => Boolean(p.isYouth)) ||
      (aug.livingExpansion?.dynastyInnov?.c?.length ?? 0) > 0,
    hasRivalFactions: rivalFactionNames.length > 0,
    hasCoastalPort: Boolean(aug.livingExpansion?.maritimePolitics),
    hasTavern:
      (idx.structureCounts.tavern_bar ?? 0) > 0 || (idx.structureCounts.hearth_cafe ?? 0) > 0,
    hasSingularityFollowers: creed === 'church_of_singularity' || creed === 'archon_logic_creed',
    colonistCount: livingColonists.length,
    averageMood,
    matriarchStanding: Math.round(aug.livingExpansion?.ideoligion?.matriarch?.standing ?? 50),
    colonistNames: colonistNames.length > 0 ? colonistNames : undefined,
    rivalFactionNames: rivalFactionNames.length > 0 ? rivalFactionNames : undefined,
  };

  let autopilotPosture: AutopilotPosture = 'balanced';
  if (s.directorId === 'zero_signal') autopilotPosture = 'ambitious';
  else if (s.directorId === 'kestrel') autopilotPosture = 'diplomatic';
  else if (averageMood < 45) autopilotPosture = 'cautious';

  return {
    era: deriveStorytellerEra(s, day),
    wealth,
    dynasty,
    autopilotPosture,
  };
}

function encodeCompactStorytellerForSave(
  st: DynamicStorytellerState,
  aggressivePrune = false
): CompactLiveDynamicStorytellerSave {
  const maxChronicle = aggressivePrune ? 1 : 2;
  const maxSummary = aggressivePrune ? 72 : 96;
  const trimmed: DynamicStorytellerState = {
    ...st,
    activeEvent: st.activeEvent
      ? {
          ...st.activeEvent,
          title: toPlainStorytellerEnglish(st.activeEvent.title, 48),
          summary: toPlainStorytellerEnglish(st.activeEvent.summary, 110),
          subjectName: toPlainStorytellerEnglish(st.activeEvent.subjectName, 24),
          factionName: toPlainStorytellerEnglish(st.activeEvent.factionName, 26),
        }
      : null,
    activeModifiers: st.activeModifiers.slice(-(aggressivePrune ? 2 : 3)).map((m) => ({
      ...m,
      label: toPlainStorytellerEnglish(m.label, 32),
    })),
    alienCrashRumorFactions: st.alienCrashRumorFactions.slice(-3).map((r) => ({
      ...r,
      factionName: toPlainStorytellerEnglish(r.factionName, 26),
    })),
    factionPacts: st.factionPacts.slice(-3).map((p) => ({
      ...p,
      factionName: toPlainStorytellerEnglish(p.factionName, 26),
    })),
    chronicle: st.chronicle.slice(-maxChronicle).map((entry) => ({
      day: entry.day,
      title: toPlainStorytellerEnglish(entry.title, 40),
      summary: toPlainStorytellerEnglish(entry.summary, maxSummary),
    })),
  };

  const payloadObj = JSON.parse(serializeDynamicStoryteller(trimmed)) as Record<string, unknown>;
  const wrapped: CompactLiveDynamicStorytellerSave = {
    v: LIVE_STORYTELLER_SAVE_VERSION,
    d: Math.max(1, Math.floor(st.day)),
    p: payloadObj,
  };

  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(wrapped)).length;
  if (bytes > LIVE_STORYTELLER_MAX_SAVE_BYTES && Array.isArray(payloadObj.ch)) {
    while (bytes > LIVE_STORYTELLER_MAX_SAVE_BYTES && payloadObj.ch.length > 1) {
      payloadObj.ch.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }
  if (bytes > LIVE_STORYTELLER_MAX_SAVE_BYTES && Array.isArray(payloadObj.am)) {
    while (bytes > LIVE_STORYTELLER_MAX_SAVE_BYTES && payloadObj.am.length > 1) {
      payloadObj.am.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }
  if (bytes > LIVE_STORYTELLER_MAX_SAVE_BYTES && Array.isArray(payloadObj.fp)) {
    while (bytes > LIVE_STORYTELLER_MAX_SAVE_BYTES && payloadObj.fp.length > 1) {
      payloadObj.fp.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }
  if (bytes > LIVE_STORYTELLER_MAX_SAVE_BYTES && Array.isArray(payloadObj.ch)) {
    while (bytes > LIVE_STORYTELLER_MAX_SAVE_BYTES && payloadObj.ch.length > 0) {
      payloadObj.ch.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }
  if (bytes > LIVE_STORYTELLER_MAX_SAVE_BYTES && Array.isArray(payloadObj.ae) && typeof payloadObj.ae[3] === 'string') {
    payloadObj.ae[3] = payloadObj.ae[3].slice(0, 64);
  }
  return wrapped;
}

function decodeCompactStorytellerFromSave(
  saved: CompactLiveDynamicStorytellerSave | undefined
): DynamicStorytellerState | null {
  if (!saved || typeof saved !== 'object' || !saved.p) return null;
  try {
    const rawStr = typeof saved.p === 'string' ? saved.p : JSON.stringify(saved.p);
    return deserializeDynamicStoryteller(rawStr);
  } catch {
    return null;
  }
}

function setLiveDynamicStorytellerState(
  s: GameState,
  st: DynamicStorytellerState
): CompactLiveDynamicStorytellerSave {
  const compact = encodeCompactStorytellerForSave(st, false);
  const exp = ensureLivingExpansionStorage(s);
  exp.storyteller = compact;
  (s as BridgeAugmentedState).wave47Storyteller = compact;
  return compact;
}

function peekActiveAlienCrashRumorIntel(
  s: GameState,
  day: number,
  targetFactionName: string
): { bonus: number; matchedFaction: string | null; directFactionMatch: boolean } {
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.storyteller ?? aug.wave47Storyteller;
  const st = decodeCompactStorytellerFromSave(persisted);
  if (!st) {
    return { bonus: 0, matchedFaction: null, directFactionMatch: false };
  }
  const activeRumors = st.alienCrashRumorFactions.filter(
    (r) => r.expiresOnDay >= day && r.raidDiscoveryBonus > 0
  );
  if (activeRumors.length === 0) {
    return { bonus: 0, matchedFaction: null, directFactionMatch: false };
  }
  const lowerTarget = targetFactionName.trim().toLowerCase();
  const matched = activeRumors.find((r) => {
    const lowerRumor = r.factionName.trim().toLowerCase();
    return (
      lowerRumor === lowerTarget ||
      (lowerTarget.length >= 4 && lowerRumor.includes(lowerTarget)) ||
      (lowerRumor.length >= 4 && lowerTarget.includes(lowerRumor))
    );
  });
  if (matched) {
    return {
      bonus: Math.min(0.5, Math.round((matched.raidDiscoveryBonus + 0.1) * 100) / 100),
      matchedFaction: matched.factionName,
      directFactionMatch: true,
    };
  }
  const aggregate = activeRumors.reduce((sum, r) => sum + r.raidDiscoveryBonus, 0);
  return {
    bonus: Math.min(0.5, Math.round(aggregate * 100) / 100),
    matchedFaction: activeRumors[0].factionName,
    directFactionMatch: false,
  };
}

function applyStorytellerResolutionEffects(
  s: GameState,
  poolBefore: StorytellerResourcePool,
  poolAfter: StorytellerResourcePool,
  activeBefore: ActiveStorytellerEvent,
  res: StorytellerResolutionResult
): void {
  applyColonyStorytellerResourceDelta(s, poolBefore, poolAfter);

  // 1. Real colony morale shift across living colonists
  if (res.moraleDelta !== 0) {
    const boundedMood = Math.max(-12, Math.min(12, Math.round(res.moraleDelta)));
    for (const p of s.pawns ?? []) {
      if (p.faction === 'colony' && !p.dead) {
        p.mood = Math.max(10, Math.min(100, Math.round((p.mood ?? 70) + boundedMood)));
      }
    }
  }

  // 2. Real faction diplomatic standing adjustment
  if (res.diplomacyDelta !== 0 && Array.isArray(s.factions) && s.factions.length > 0) {
    const lowerFaction = activeBefore.factionName.toLowerCase();
    const matched =
      s.factions.find((f) => f.name.toLowerCase() === lowerFaction) ??
      s.factions.find(
        (f) =>
          f.name.toLowerCase().includes(lowerFaction) ||
          lowerFaction.includes(f.name.toLowerCase())
      ) ??
      s.factions[0];
    if (matched) {
      const boundedDip = Math.max(-18, Math.min(18, Math.round(res.diplomacyDelta)));
      matched.goodwill = Math.max(-100, Math.min(100, Math.round((matched.goodwill ?? 0) + boundedDip)));
    }
  }

  // 3. Real Matriarch standing adjustment when Ideoligion state is active
  const aug = s as BridgeAugmentedState;
  if (res.matriarchStandingDelta !== 0 && aug.livingExpansion?.ideoligion?.matriarch) {
    const curStanding = aug.livingExpansion.ideoligion.matriarch.standing ?? 10;
    aug.livingExpansion.ideoligion.matriarch.standing = Math.max(
      -100,
      Math.min(100, Math.round(curStanding + res.matriarchStandingDelta))
    );
  }

  // 4. Real non-lethal collateral hazard injury when rushing dangerous extraction
  if (res.worldEffect === 'collateral_injury') {
    const candidates = (s.pawns ?? [])
      .filter((p) => p.faction === 'colony' && !p.dead && !p.downed)
      .sort((a, b) => a.id.localeCompare(b.id));
    if (candidates.length > 0) {
      const victimIdx = Math.abs(Math.floor(s.day ?? 4)) % candidates.length;
      const victim = candidates[victimIdx];
      const minSafeHp = Math.max(20, Math.ceil((victim.maxHp || 100) * 0.5));
      victim.hp = Math.max(minSafeHp, Math.round(victim.hp - 12));
    }
  }
}

function recordStorytellerThoughtAndChronicle(
  s: GameState,
  opts: {
    aiCategory: AiThoughtCategory;
    title: string;
    headline: string;
    plan: string;
    situation: string;
    decision: string;
    outcome: string;
    announceChronicle?: boolean;
  }
): void {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const hour = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 12)));
  const mayor = resolveCurrentMayor(s);
  const leaderName = toPlainStorytellerEnglish(mayor.name ?? 'Colony Steward', 24);
  const cleanTitle = toPlainStorytellerEnglish(opts.title, 96);
  const cleanHeadline = toPlainStorytellerEnglish(opts.headline, 180);
  const cleanSituation = toPlainStorytellerEnglish(opts.situation, 160);
  const cleanDecision = toPlainStorytellerEnglish(opts.decision, 120);
  const cleanOutcome = toPlainStorytellerEnglish(opts.outcome, 160);

  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: 'dynamic_storyteller_director',
    actorName: 'Storyteller Chronicler AI',
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: cleanSituation,
    optionsConsidered: [
      { label: cleanDecision, score: 92, chosen: true },
      {
        label: 'Hold colony posture steady without reacting to the turn',
        score: 28,
        rejectedReason: 'Emergent frontier events reward timely leadership and reserve discipline',
      },
    ],
    decision: cleanDecision,
    actionTaken: cleanHeadline,
    outcome: cleanOutcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: 'dynamic_storyteller_director',
    speakerName: 'Storyteller Chronicler AI',
    speakerRole: 'Chronicle Director AI',
    targetName: leaderName,
    intent: 'report',
    message: cleanHeadline,
    linkedDecisionId,
  });
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: mayor.id ?? 'colony_steward',
    speakerName: leaderName,
    speakerRole: 'Leader AI',
    targetName: 'Storyteller Chronicler AI',
    intent: 'approval',
    message: cleanOutcome,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);

  if (opts.announceChronicle !== false) {
    announceWave32Chronicle(s, cleanTitle, cleanHeadline, 'ring', opts.plan);
  }
}

function mapStorytellerArchetypeToAiCategory(
  archetypeId: SurpriseEventArchetypeId
): AiThoughtCategory {
  const cat = SURPRISE_EVENT_CATALOG[archetypeId].category;
  if (cat === 'xeno_world') return 'research';
  if (cat === 'economy_trade' || cat === 'agronomy_weather') return 'economy';
  if (cat === 'faith_culture') return 'faith';
  if (cat === 'hazard_frontier') return 'defense';
  return 'diplomacy';
}

/**
 * Pure read-only snapshot of Wave 47 Live Dynamic Storyteller & Surprise Events state.
 * Strictly never mutates `s` on Day 1-3 or any day.
 */
export function getLiveDynamicStorytellerSnapshot(s: GameState): LiveDynamicStorytellerSnapshot {
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.storyteller ?? aug.wave47Storyteller;
  const decoded = decodeCompactStorytellerFromSave(persisted);
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const autopilotActive = handsFreeActive(s) || s.autopilot?.enabled === true;

  if (!decoded) {
    const persona = deriveStorytellerPersona(s);
    const empty = createDynamicStorytellerState(4702, persona);
    empty.day = day;
    return {
      initialized: false,
      unlocked: day >= LIVE_STORYTELLER_START_DAY,
      unlockDay: LIVE_STORYTELLER_START_DAY,
      day,
      lastEvaluatedDay: 0,
      persona,
      personaLabel: STORYTELLER_PERSONA_LABELS[persona],
      era: deriveStorytellerEra(s, day),
      colonyTension: empty.colonyTension,
      recentDramaCooldown: empty.recentDramaCooldown,
      eventsTriggered: 0,
      eventsResolved: 0,
      activeEvent: null,
      activeChoices: [],
      activeModifiers: [],
      modifiers: getStorytellerActiveModifiers(empty),
      alienCrashRumorFactions: [],
      factionPacts: [],
      chronicle: [],
      chronicleDigest: [
        `Dynamic Storyteller surprise events begin on Day ${LIVE_STORYTELLER_START_DAY} (currently Day ${day}).`,
      ],
      aiMindDigest: buildStorytellerAiMindDigest(empty),
      autopilotActive,
      saveBytes: 0,
    };
  }

  const saveBytes = persisted
    ? new TextEncoder().encode(JSON.stringify(encodeCompactStorytellerForSave(decoded, false))).length
    : 0;

  return {
    initialized: true,
    unlocked: true,
    unlockDay: LIVE_STORYTELLER_START_DAY,
    day,
    lastEvaluatedDay: persisted ? persisted.d : decoded.day,
    persona: decoded.persona,
    personaLabel: STORYTELLER_PERSONA_LABELS[decoded.persona],
    era: decoded.era,
    colonyTension: decoded.colonyTension,
    recentDramaCooldown: decoded.recentDramaCooldown,
    eventsTriggered: decoded.eventsTriggered,
    eventsResolved: decoded.eventsResolved,
    activeEvent: decoded.activeEvent ? { ...decoded.activeEvent } : null,
    activeChoices: getActiveEventChoices(decoded),
    activeModifiers: decoded.activeModifiers.map((m) => ({ ...m })),
    modifiers: getStorytellerActiveModifiers(decoded),
    alienCrashRumorFactions: decoded.alienCrashRumorFactions.map((r) => ({ ...r })),
    factionPacts: decoded.factionPacts.map((p) => ({ ...p })),
    chronicle: decoded.chronicle.map((c) => ({ ...c })),
    chronicleDigest: formatStorytellerChronicleDigest(decoded, 4),
    aiMindDigest: buildStorytellerAiMindDigest(decoded),
    autopilotActive,
    saveBytes,
  };
}

/**
 * Triggers a specific Surprise Event archetype cleanly on Day >= 4.
 * Strictly untouched on Day 1-3 (returns null without mutating state).
 */
export function triggerLiveStorytellerEvent(
  s: GameState,
  archetypeId: SurpriseEventArchetypeId
): ActiveStorytellerEvent | null {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.storyteller ?? aug.wave47Storyteller;

  if (day < LIVE_STORYTELLER_START_DAY && !persisted) {
    return null;
  }

  const st =
    decodeCompactStorytellerFromSave(persisted) ??
    createDynamicStorytellerState(deriveStorytellerSeed(s), deriveStorytellerPersona(s));
  const ctx = buildStorytellerContextForColony(s, day);
  st.era = ctx.era;
  st.wealth = ctx.wealth;
  const active = triggerStorytellerEvent(st, archetypeId, day, ctx.dynasty);
  setLiveDynamicStorytellerState(s, st);
  return active;
}

/**
 * Manual-play resolution for an active Surprise Event choice.
 * Enforces strict zero-freebie atomic shortfall checks, deducts real resources,
 * applies real morale/diplomacy/Matriarch/world outcomes, and logs plain-English
 * Chronicle + AI Mind entries. Strictly untouched on Day 1-3.
 */
export function resolveLiveStorytellerChoice(
  s: GameState,
  choiceId: string
): StorytellerResolutionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.storyteller ?? aug.wave47Storyteller;

  if (day < LIVE_STORYTELLER_START_DAY && !persisted) {
    return {
      ok: false,
      reason: `Dynamic Storyteller surprise events unlock on Day ${LIVE_STORYTELLER_START_DAY}.`,
      shortfall: [],
      moraleDelta: 0,
      tensionDelta: 0,
      diplomacyDelta: 0,
      matriarchStandingDelta: 0,
    };
  }

  const st = decodeCompactStorytellerFromSave(persisted);
  if (!st || !st.activeEvent) {
    return {
      ok: false,
      reason: 'There is no active surprise event awaiting a colony choice.',
      shortfall: [],
      moraleDelta: 0,
      tensionDelta: 0,
      diplomacyDelta: 0,
      matriarchStandingDelta: 0,
    };
  }

  const activeBefore: ActiveStorytellerEvent = { ...st.activeEvent };
  const poolBefore = readColonyStorytellerResources(s);
  const poolAfter: StorytellerResourcePool = { ...poolBefore };
  const res = resolveStorytellerEvent(st, choiceId, poolAfter);

  if (res.ok) {
    applyStorytellerResolutionEffects(s, poolBefore, poolAfter, activeBefore, res);
    setLiveDynamicStorytellerState(s, st);
    const aiCategory = mapStorytellerArchetypeToAiCategory(activeBefore.archetypeId);
    recordStorytellerThoughtAndChronicle(s, {
      aiCategory,
      title: `Surprise Event: ${activeBefore.title}`,
      headline: res.summary ?? `${activeBefore.title} resolved via ${res.choiceLabel ?? 'colony decree'}.`,
      plan: `w47_story_${activeBefore.archetypeId}_${day}_${st.eventsResolved}`,
      situation: activeBefore.summary,
      decision: res.choiceLabel ?? 'Resolve surprise event',
      outcome: buildStorytellerAiMindDigest(st).pacingNote,
    });
  }

  return res;
}

/**
 * Daily deterministic live stepper for Wave 47 Dynamic Storyteller & Surprise Events.
 * Strictly untouched on Day 1-3; idempotent per integer day for 30Hz === 60Hz parity.
 * When handsFreeActive(s) / Autopilot is active, automatically resolves pending
 * surprise events cleanly with real resource/morale/standing outcomes and
 * plain-English Chronicle + AI Mind entries (ZERO nagging popups in Autopilot!).
 */
export function stepLiveDynamicStorytellerDaily(
  s: GameState
): LiveDynamicStorytellerStepResult | null {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.storyteller ?? aug.wave47Storyteller;

  if (day < LIVE_STORYTELLER_START_DAY && !persisted) {
    return null;
  }

  // Respect Suite 61 trader-care silence and Suite 106 pending milestone resource fixtures
  if (s.care?.active) {
    return null;
  }
  const hasPendingCoreMilestone = Boolean(
    (s.milestones?.irrigator && !s.milestones.irrigator.done) ||
      (s.milestones?.ship_reactor && !s.milestones.ship_reactor.done)
  );
  if (hasPendingCoreMilestone && !persisted) {
    return null;
  }

  const isAutoMode = handsFreeActive(s) || s.autopilot?.enabled === true;
  const hasPendingPersisted = Boolean(
    persisted &&
      persisted.p &&
      typeof persisted.p === 'object' &&
      (persisted.p as { ae?: unknown }).ae
  );

  // O(1) idempotency guard for 30Hz === 60Hz parity on the same integer day
  if (persisted && day <= persisted.d && !(isAutoMode && hasPendingPersisted)) {
    return null;
  }

  const isFirstInit = !persisted;
  const st =
    decodeCompactStorytellerFromSave(persisted) ??
    createDynamicStorytellerState(deriveStorytellerSeed(s), deriveStorytellerPersona(s));
  if (isFirstInit) {
    st.day = day;
    st.recentDramaCooldown = 3;
    st.daysSinceLastEvent = 0;
    setLiveDynamicStorytellerState(s, st);
    return {
      day,
      triggered: false,
      autoResolved: false,
      activeEvent: null,
      autoResolution: null,
      step: null,
      colonyTension: st.colonyTension,
      recentDramaCooldown: st.recentDramaCooldown,
      reason: 'Dynamic Storyteller initialized cleanly for upcoming frontier days.',
    };
  }

  const ctx = buildStorytellerContextForColony(s, day);
  let lastStep: StorytellerDailyStepResult | null = null;
  let anyTriggered = false;
  let anyAutoResolved = false;
  let lastAutoRes: StorytellerAutoResolveResult | null = null;

  // Same-day Autopilot takeover cleanly auto-resolves a pending manual event immediately
  if (persisted && day <= persisted.d && isAutoMode && st.activeEvent) {
    const activeBefore: ActiveStorytellerEvent = { ...st.activeEvent };
    const poolBefore = readColonyStorytellerResources(s);
    const poolAfter: StorytellerResourcePool = { ...poolBefore };
    const autoRes = autoResolveStorytellerEvent(st, poolAfter, {
      posture: ctx.autopilotPosture,
      dynasty: ctx.dynasty,
    });
    if (autoRes.ok) {
      anyAutoResolved = true;
      lastAutoRes = autoRes;
      applyStorytellerResolutionEffects(s, poolBefore, poolAfter, activeBefore, autoRes);
      recordStorytellerThoughtAndChronicle(s, {
        aiCategory: mapStorytellerArchetypeToAiCategory(activeBefore.archetypeId),
        title: `Surprise Event Resolved: ${activeBefore.title}`,
        headline: autoRes.summary ?? autoRes.rationale,
        plan: `w47_story_auto_${activeBefore.archetypeId}_${day}_${st.eventsResolved}`,
        situation: activeBefore.summary,
        decision: autoRes.choiceLabel ?? 'Autopilot resolution',
        outcome: autoRes.rationale,
      });
    }
    setLiveDynamicStorytellerState(s, st);
    return {
      day,
      triggered: false,
      autoResolved: anyAutoResolved,
      activeEvent: st.activeEvent ? { ...st.activeEvent } : null,
      autoResolution: lastAutoRes,
      step: null,
      colonyTension: st.colonyTension,
      recentDramaCooldown: st.recentDramaCooldown,
      reason: lastAutoRes?.rationale ?? 'Autopilot handled pending surprise event.',
    };
  }

  // Advance deterministically across elapsed integer days (bounded to max 14 catch-up steps)
  const rawStartDay = isFirstInit ? day : Math.max(st.day + 1, persisted ? persisted.d + 1 : day);
  const startDay = Math.max(rawStartDay, day - 13);

  for (let d = startDay; d <= day; d++) {
    const pendingBeforeStep = st.activeEvent ? { ...st.activeEvent } : null;
    let poolBefore = readColonyStorytellerResources(s);
    let poolAfter: StorytellerResourcePool = { ...poolBefore };

    const stepRes = stepDynamicStorytellerDaily(st, {
      day: d,
      era: ctx.era,
      wealth: ctx.wealth,
      dynasty: ctx.dynasty,
      resources: poolAfter,
      autopilotPosture: ctx.autopilotPosture,
      autoResolveExpired: true,
    });
    lastStep = stepRes;

    // Apply effects if an expired pending event was auto-resolved by the pacing director
    if (stepRes.expiredAutoResolved && stepRes.autoResolution?.ok && pendingBeforeStep) {
      anyAutoResolved = true;
      lastAutoRes = stepRes.autoResolution;
      applyStorytellerResolutionEffects(s, poolBefore, poolAfter, pendingBeforeStep, stepRes.autoResolution);
      recordStorytellerThoughtAndChronicle(s, {
        aiCategory: mapStorytellerArchetypeToAiCategory(pendingBeforeStep.archetypeId),
        title: `Surprise Event Resolved: ${pendingBeforeStep.title}`,
        headline: stepRes.autoResolution.summary ?? stepRes.autoResolution.rationale,
        plan: `w47_story_exp_${pendingBeforeStep.archetypeId}_${d}_${st.eventsResolved}`,
        situation: pendingBeforeStep.summary,
        decision: stepRes.autoResolution.choiceLabel ?? 'Automatic colony response',
        outcome: stepRes.autoResolution.rationale,
      });
      poolBefore = readColonyStorytellerResources(s);
      poolAfter = { ...poolBefore };
    }

    if (stepRes.triggered && stepRes.activeEvent) {
      anyTriggered = true;
    }

    // In Autopilot / hands-free mode, immediately resolve pending surprise events (ZERO nagging popups!)
    if (isAutoMode && st.activeEvent) {
      const activeBefore: ActiveStorytellerEvent = { ...st.activeEvent };
      poolBefore = readColonyStorytellerResources(s);
      poolAfter = { ...poolBefore };
      const autoRes = autoResolveStorytellerEvent(st, poolAfter, {
        posture: ctx.autopilotPosture,
        dynasty: ctx.dynasty,
      });
      if (autoRes.ok) {
        anyAutoResolved = true;
        lastAutoRes = autoRes;
        applyStorytellerResolutionEffects(s, poolBefore, poolAfter, activeBefore, autoRes);
        recordStorytellerThoughtAndChronicle(s, {
          aiCategory: mapStorytellerArchetypeToAiCategory(activeBefore.archetypeId),
          title: `Surprise Event: ${activeBefore.title}`,
          headline: autoRes.summary ?? autoRes.rationale,
          plan: `w47_story_auto_${activeBefore.archetypeId}_${d}_${st.eventsResolved}`,
          situation: activeBefore.summary,
          decision: autoRes.choiceLabel ?? 'Autopilot response',
          outcome: autoRes.rationale,
        });
      }
    } else if (!isAutoMode && stepRes.triggered && stepRes.activeEvent) {
      recordStorytellerThoughtAndChronicle(s, {
        aiCategory: mapStorytellerArchetypeToAiCategory(stepRes.activeEvent.archetypeId),
        title: `Surprise Event: ${stepRes.activeEvent.title}`,
        headline: stepRes.activeEvent.summary,
        plan: `w47_story_pending_${stepRes.activeEvent.archetypeId}_${d}`,
        situation: stepRes.activeEvent.summary,
        decision: `Surface ${stepRes.activeEvent.title} in the Live Drama Ribbon for player choice`,
        outcome: buildStorytellerAiMindDigest(st).headline,
        announceChronicle: false,
      });
    }
  }

  // Wave 49 Track 2: Powered Holographic Dream-Dome gently calms colony tension (-2/day on Day >= 10)
  if (day >= WAVE49_FACILITY_SYNERGY_START_DAY) {
    const dreamGrid = getAlienPhysicalGridSummary(s);
    if (dreamGrid.gridPowered && dreamGrid.dreamDome.operational > 0) {
      st.colonyTension = Math.max(
        0,
        Math.round(st.colonyTension - WAVE49_DREAM_DOME_TENSION_CALM)
      );
    }
  }

  // Apply gentle capped daily morale aura from active storyteller modifiers
  const activeMods = getStorytellerActiveModifiers(st);
  if (activeMods.moraleAuraDelta !== 0) {
    const dailyAura = Math.max(-2, Math.min(3, Math.round(activeMods.moraleAuraDelta / 2)));
    if (dailyAura !== 0) {
      for (const p of s.pawns ?? []) {
        if (p.faction === 'colony' && !p.dead) {
          const curMood = p.mood ?? 70;
          if ((dailyAura > 0 && curMood < 95) || (dailyAura < 0 && curMood > 25)) {
            p.mood = Math.max(25, Math.min(95, Math.round(curMood + dailyAura)));
          }
        }
      }
    }
  }

  setLiveDynamicStorytellerState(s, st);

  return {
    day,
    triggered: anyTriggered,
    autoResolved: anyAutoResolved,
    activeEvent: st.activeEvent ? { ...st.activeEvent } : null,
    autoResolution: lastAutoRes,
    step: lastStep,
    colonyTension: st.colonyTension,
    recentDramaCooldown: st.recentDramaCooldown,
    reason: lastAutoRes?.rationale ?? lastStep?.reason ?? 'Dynamic storyteller evaluated colony pacing.',
  };
}

// ============================================================================
// Wave 49 Track 2 — Live Physical Schoolhouse, Xeno-Lab, Dream-Dome,
// Grav-Pad & Phase-Gate Facility Synergy Bridge
//
// Strictly Day 1-3 untouched; 0-cost no-op whenever none of the structures are
// built so ALL legacy fixtures stay 100% deterministic.
// CRITICAL ESM RULE: All top-level constants use literal numbers (never
// imported constants) to guarantee zero Rollup circular TDZ issues.
// ============================================================================

export const WAVE49_FACILITY_SYNERGY_START_DAY = 10;
export const WAVE49_SCHOOLHOUSE_DAILY_BONUS = 8;
export const WAVE49_SCHOOLHOUSE_BONUS_PCT = 40;
export const WAVE49_XENO_LAB_SPEED_MULTIPLIER = 1.35;
export const WAVE49_DREAM_DOME_MOOD_BONUS = 4;
export const WAVE49_DREAM_DOME_JOY_BONUS = 6;
export const WAVE49_DREAM_DOME_TENSION_CALM = 2;
export const WAVE49_GRAV_PAD_SPEED_MULTIPLIER = 1.35;
export const WAVE49_PHASE_GATE_LOGISTICS_BONUS_PCT = 35;

export interface ColonyPhysicalFacilitySynergies {
  schoolhouseBonusPct: number;
  xenoLabSpeedMultiplier: number;
  dreamDomeMoodBonus: number;
  gravPadExpeditionSpeedMultiplier: number;
  phaseGateLogisticsBonusPct: number;
  zeroPointActiveW: number;
  bioAlloyWallCount: number;
}

const WAVE49_SCHOOLHOUSE_PLAYROOM_ACTIVITIES: readonly string[] = [
  'practiced frontier navigation and built wooden toys inside the Schoolhouse Playroom',
  'sketched star charts and traded riddle stories inside the Schoolhouse Playroom',
  'learned timber joinery and painted trail maps inside the Schoolhouse Playroom',
  'practiced frontier botany and played tabletop games inside the Schoolhouse Playroom',
];

function countEnclosedOperationalSchoolDesks(s: GameState): number {
  const idx = getColonyIndex(s);
  const desks = idx.structureTiles.school_desk;
  if (!desks || desks.length === 0) return 0;
  let count = 0;
  for (const tile of desks) {
    const st = tile.structure;
    if (!st || st.type !== 'school_desk' || st.hp <= 0 || st.brokenDown) continue;
    if ((tile.fire && tile.fire > 0) || tile.designation === 'deconstruct') continue;
    if (isTileEnclosed(s, tile.x, tile.y)) {
      count += 1;
    }
  }
  return count;
}

function hasPoweredGravOrPhaseLogistics(s: GameState): boolean {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (day < WAVE49_FACILITY_SYNERGY_START_DAY) return false;
  const grid = getAlienPhysicalGridSummary(s);
  return grid.gridPowered && (grid.gravPad.operational > 0 || grid.phaseGate.operational > 0);
}

/**
 * Pure read-only summary of live physical facility synergies from Wave 48's
 * buildable Schoolhouse and Alien facilities. Strictly zero state mutation;
 * reports 0 additive bonuses and 1.0x multipliers when structures are unbuilt,
 * outdoors (for school_desk), broken, or unpowered.
 */
export function getColonyPhysicalFacilitySynergies(
  s: GameState
): ColonyPhysicalFacilitySynergies {
  const grid = getAlienPhysicalGridSummary(s);
  const enclosedSchoolDesks = countEnclosedOperationalSchoolDesks(s);
  const powered = grid.gridPowered;
  const hasPoweredXenoLab = powered && grid.xenoLab.operational > 0;
  const hasPoweredDreamDome = powered && grid.dreamDome.operational > 0;
  const hasPoweredGravPad = powered && grid.gravPad.operational > 0;
  const hasPoweredPhaseGate = powered && grid.phaseGate.operational > 0;

  return {
    schoolhouseBonusPct: enclosedSchoolDesks > 0 ? WAVE49_SCHOOLHOUSE_BONUS_PCT : 0,
    xenoLabSpeedMultiplier: hasPoweredXenoLab ? WAVE49_XENO_LAB_SPEED_MULTIPLIER : 1,
    dreamDomeMoodBonus: hasPoweredDreamDome ? WAVE49_DREAM_DOME_MOOD_BONUS : 0,
    gravPadExpeditionSpeedMultiplier: hasPoweredGravPad
      ? WAVE49_GRAV_PAD_SPEED_MULTIPLIER
      : 1,
    phaseGateLogisticsBonusPct: hasPoweredPhaseGate
      ? WAVE49_PHASE_GATE_LOGISTICS_BONUS_PCT
      : 0,
    zeroPointActiveW: grid.zeroPointPowerW,
    bioAlloyWallCount: grid.bioAlloyWallCount,
  };
}

// ============================================================================
// Wave 50 Track 1 — Live Territory Expansion, Daughter Colonies & Off-World
// Planet Migration Bridge
//
// Strictly untouched on Day 1-11 (0 bytes written, 0 state/resource mutations).
// Deterministic 30Hz === 60Hz parity, zero unseeded randomness, compact
// < 1.4 KB save under livingExpansion.offworld (+ wave50Offworld mirror
// deduplicated in storage.ts).
// CRITICAL ESM RULE: All top-level constants use literal numbers (never
// imported constants) to guarantee zero Rollup circular TDZ issues.
// ============================================================================

export const LIVE_OFFWORLD_START_DAY = 12;
export const LIVE_OFFWORLD_SAVE_VERSION = 1;
export const LIVE_OFFWORLD_MAX_SAVE_BYTES = 1380;
export const LIVE_OFFWORLD_MAX_DAUGHTER_COLONIES = 3;

export interface CompactLiveOffworldSave {
  v: 1;
  /** Last integer day evaluated by the live off-world migration bridge. */
  d: number;
  /** Compact serialized OffworldMigrationState payload object (strictly < 1.4 KB). */
  p: Record<string, unknown>;
}

export interface LiveFoundDaughterColonyOptions {
  colonyName?: string;
  regionName?: string;
}

export interface LiveFoundDaughterColonyResult extends FoundDaughterColonyResult {
  saveBytes: number;
}

export interface LiveUpgradeDaughterColonyResult extends UpgradeDaughterColonyResult {
  saveBytes: number;
}

export interface LiveReinforceDaughterColonyResult extends ReinforceDaughterColonyResult {
  saveBytes: number;
}

export interface LiveOffworldLaunchOptions {
  founderIds?: readonly string[];
  androidIds?: readonly string[];
  knowledgeBooks?: readonly OffworldKnowledgeBookEntry[];
  alienBlueprints?: readonly string[];
  dynastyName?: string;
  eraReached?: CivilizationEraLabel;
}

export interface LiveOffworldLaunchResult extends ExecuteOffworldMigrationResult {
  worldNumber: number;
  worldsAscended: number;
  saveBytes: number;
}

export interface LiveOffworldStepOptions {
  forceRaidColonyId?: string;
}

export interface LiveOffworldStepResult {
  day: number;
  initializedNow: boolean;
  steppedSimulation: boolean;
  logisticsAccelerated: boolean;
  tributeDeliveries: TributeDeliveryRecord[];
  raidEvents: DailyRaidEventRecord[];
  totalResearchCredited: number;
  researchTechId: TechId | null;
  researchTechUnlocked: boolean;
  totalAlienSignalIntel: number;
  activeColonyCount: number;
  activeRaidCount: number;
  worldNumber: number;
  worldsAscended: number;
  saveBytes: number;
}

export interface LiveOffworldMigrationSnapshot {
  initialized: boolean;
  unlocked: boolean;
  unlockDay: number;
  day: number;
  lastEvaluatedDay: number;
  worldNumber: number;
  worldsAscended: number;
  currentPlanetName: string;
  currentExoplanetId: ExoplanetId | null;
  daughterColonies: DaughterColonyRecord[];
  activeDaughterColonies: number;
  maxDaughterColonies: number;
  activeFrontierRaids: number;
  totalTributeShipments: number;
  accumulatedResearchPoints: number;
  accumulatedAlienSignalIntel: number;
  alliedStarFederationPartners: number;
  totalLegacyPrestige: number;
  chartedExoplanets: ExoplanetId[];
  legacyArchive: InterstellarLegacyRecord[];
  chronicle: OffworldChronicleEntry[];
  chronicleDigest: string;
  aiMindDigest: string;
  summary: OffworldMigrationSummary;
  logisticsAccelerated: boolean;
  starshipStatus: ModularStarshipStatus;
  alienTechContext: AlienTechLaunchContext;
  launchManifestPreview: OffworldLaunchManifest;
  exoplanetReadiness: Record<ExoplanetId, OffworldLaunchReadiness>;
  anyExoplanetLaunchReady: boolean;
  saveBytes: number;
}

function toPlainOffworldEnglish(text: string, maxLen = 180): string {
  return sanitizePlainLabel(text.replace(/_/g, ' '), maxLen);
}

function getOffworldUtf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

function deriveOffworldSeed(s: GameState): number {
  return ((deriveWorldSeed(s) ^ 0x50e7a93d) >>> 0) || 5001;
}

function formatPlainOffworldVesselLabel(mode: LaunchVesselMode): string {
  if (mode === 'dual_fleet') return 'Modular Starship and Xeno-Drive Gravship Fleet';
  if (mode === 'xeno_drive_gravship') return 'Xeno-Drive Gravship';
  if (mode === 'modular_starship') return 'Modular Starship';
  return 'No Interstellar Vessel';
}

function formatPlainOffworldEraLabel(era: CivilizationEraLabel): string {
  if (era === 'alien') return 'Alien Ascension Era';
  if (era === 'spacer') return 'Spacer Era';
  if (era === 'industrial') return 'Industrial Era';
  return 'Primitive Era';
}

function formatPlainOffworldSupplyCost(manifest: Readonly<SupplyCostManifest>): string {
  const parts: string[] = [];
  const keys = [
    'wood',
    'steel',
    'stone',
    'raw_food',
    'meal',
    'cloth',
    'silver',
    'component',
    'chemfuel',
  ] as const;
  for (const key of keys) {
    const qty = Math.max(0, Math.floor(manifest[key] ?? 0));
    if (qty > 0) {
      parts.push(`${qty} ${OFFWORLD_RESOURCE_LABELS[key]}`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'no supplies';
}

function readLiveOffworldSupplyPool(s: GameState): Required<ColonySupplyPool> {
  const extRes = s.resources as unknown as Record<string, number | undefined>;
  const wardrobeCloth =
    s.wardrobe && typeof s.wardrobe.cloth === 'number' && Number.isFinite(s.wardrobe.cloth)
      ? Math.max(0, Math.floor(s.wardrobe.cloth))
      : 0;
  const fallbackResCloth =
    typeof extRes.cloth === 'number' && Number.isFinite(extRes.cloth)
      ? Math.max(0, Math.floor(extRes.cloth))
      : 0;
  return createColonySupplyPool({
    wood: s.resources?.wood ?? 0,
    steel: s.resources?.steel ?? 0,
    stone: s.resources?.stone ?? 0,
    raw_food: s.resources?.raw_food ?? 0,
    meal: s.resources?.meal ?? 0,
    cloth: wardrobeCloth > 0 ? wardrobeCloth : fallbackResCloth,
    silver: s.resources?.silver ?? 0,
    component: s.resources?.component ?? 0,
    chemfuel: s.resources?.chemfuel ?? 0,
  });
}

function applyLiveOffworldSupplyDelta(
  s: GameState,
  before: Required<ColonySupplyPool>,
  after: Required<ColonySupplyPool>
): void {
  const applyCore = (
    key: 'wood' | 'steel' | 'stone' | 'raw_food' | 'meal' | 'silver' | 'component' | 'chemfuel'
  ): void => {
    const delta = Math.trunc((after[key] ?? 0) - (before[key] ?? 0));
    if (delta === 0) return;
    const cur = typeof s.resources[key] === 'number' && Number.isFinite(s.resources[key])
      ? (s.resources[key] as number)
      : 0;
    s.resources[key] = Math.max(0, Math.floor(cur + delta));
  };

  applyCore('wood');
  applyCore('steel');
  applyCore('stone');
  applyCore('raw_food');
  applyCore('meal');
  applyCore('silver');
  applyCore('component');
  applyCore('chemfuel');

  const clothDelta = Math.trunc((after.cloth ?? 0) - (before.cloth ?? 0));
  if (clothDelta !== 0) {
    if (!s.wardrobe) {
      s.wardrobe = { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [] };
    }
    const curCloth = Number.isFinite(s.wardrobe.cloth) ? s.wardrobe.cloth : 0;
    s.wardrobe.cloth = Math.max(0, Math.floor(curCloth + clothDelta));
  }
}

function creditLiveOffworldResearchPoints(
  s: GameState,
  points: number
): { credited: number; techId: TechId | null; techUnlocked: boolean } {
  const cleanPts = Math.max(0, Math.floor(points));
  if (cleanPts <= 0 || !s.research) {
    return { credited: 0, techId: null, techUnlocked: false };
  }

  let targetDef = s.research.activeTech
    ? TECH_TREE.find((t) => t.id === s.research.activeTech && !s.research.unlocked[t.id])
    : undefined;

  if (!targetDef) {
    targetDef = TECH_TREE.find(
      (t) =>
        !s.research.unlocked[t.id] &&
        (t.requires ?? []).every((req) => Boolean(s.research.unlocked[req]))
    );
  }

  if (targetDef) {
    const prev = Math.max(0, Number(s.research.progress[targetDef.id] ?? 0));
    const next = Math.min(targetDef.cost, prev + cleanPts);
    s.research.progress[targetDef.id] = next;
    let techUnlocked = false;
    if (next >= targetDef.cost && !s.research.unlocked[targetDef.id]) {
      s.research.unlocked[targetDef.id] = true;
      techUnlocked = true;
      if (s.research.activeTech === targetDef.id) {
        s.research.activeTech = null;
      }
    }
    return { credited: cleanPts, techId: targetDef.id, techUnlocked };
  }

  // Fallback once every base tech is unlocked: credit lead researcher's accumulated points
  const researchers = (s.pawns ?? [])
    .filter((p) => p.faction === 'colony' && !p.dead)
    .sort((a, b) => (b.skills?.intellectual ?? 0) - (a.skills?.intellectual ?? 0) || a.id.localeCompare(b.id));
  const lead = researchers[0];
  if (lead) {
    const stats =
      lead.lifeStats ??
      (lead.lifeStats = {
        joinedDay: Math.max(1, Math.floor(s.day ?? 1)),
        structuresBuilt: 0,
        mealsCooked: 0,
        raidersDowned: 0,
        alliesRescued: 0,
        patientsTended: 0,
        cropsHarvested: 0,
        tilesMined: 0,
        researchPoints: 0,
        expeditionsReturned: 0,
      });
    stats.researchPoints = Math.round(((stats.researchPoints ?? 0) + cleanPts) * 100) / 100;
    return { credited: cleanPts, techId: null, techUnlocked: false };
  }

  return { credited: 0, techId: null, techUnlocked: false };
}

function encodeCompactOffworldForSave(
  st: OffworldMigrationState,
  aggressivePrune = false
): CompactLiveOffworldSave {
  const maxChronicle = aggressivePrune ? 1 : 2;
  const maxLegacy = aggressivePrune ? 2 : 4;
  const maxTextLen = aggressivePrune ? 68 : 88;
  const byteLimit = aggressivePrune ? 1240 : LIVE_OFFWORLD_MAX_SAVE_BYTES;

  const trimmed: OffworldMigrationState = {
    ...st,
    currentPlanetName: toPlainOffworldEnglish(st.currentPlanetName, 22),
    daughterColonies: st.daughterColonies.slice(0, LIVE_OFFWORLD_MAX_DAUGHTER_COLONIES).map((c) => ({
      ...c,
      name: toPlainOffworldEnglish(c.name, 20),
      regionName: toPlainOffworldEnglish(c.regionName, 20),
      founders: c.founders.slice(0, aggressivePrune ? 1 : 2).map((f) => ({
        id: f.id.slice(0, 14),
        name: toPlainOffworldEnglish(f.name, 16),
      })),
      activeRaid: c.activeRaid
        ? {
            ...c.activeRaid,
            raiderFaction: toPlainOffworldEnglish(c.activeRaid.raiderFaction, 20),
          }
        : null,
    })),
    legacyArchive: st.legacyArchive.slice(-maxLegacy).map((rec) => ({
      ...rec,
      colonyName: toPlainOffworldEnglish(rec.colonyName, 18),
      originPlanetName: toPlainOffworldEnglish(rec.originPlanetName, 18),
      foundingDynastyName: toPlainOffworldEnglish(rec.foundingDynastyName, 18),
      departedFounderNames: rec.departedFounderNames
        .slice(0, aggressivePrune ? 2 : 4)
        .map((n) => toPlainOffworldEnglish(n, 14)),
      alliedPartnerNames: rec.alliedPartnerNames
        .slice(0, aggressivePrune ? 2 : 3)
        .map((n) => toPlainOffworldEnglish(n, 16)),
      alienBlueprintsCarried: rec.alienBlueprintsCarried.slice(0, 14),
    })),
    chronicle: st.chronicle.slice(-maxChronicle).map((entry) => ({
      day: entry.day,
      kind: entry.kind,
      text: toPlainOffworldEnglish(entry.text, maxTextLen),
    })),
  };

  const payloadObj = JSON.parse(serializeOffworldMigration(trimmed)) as Record<string, unknown>;
  const wrapped: CompactLiveOffworldSave = {
    v: LIVE_OFFWORLD_SAVE_VERSION,
    d: Math.max(1, Math.floor(st.day)),
    p: payloadObj,
  };

  let bytes = getOffworldUtf8Bytes(JSON.stringify(wrapped));

  if (bytes >= byteLimit && Array.isArray(payloadObj.ch)) {
    while (bytes >= byteLimit && payloadObj.ch.length > 0) {
      payloadObj.ch.shift();
      bytes = getOffworldUtf8Bytes(JSON.stringify(wrapped));
    }
  }

  if (bytes >= byteLimit && Array.isArray(payloadObj.la)) {
    while (bytes >= byteLimit && payloadObj.la.length > 2) {
      payloadObj.la.shift();
      bytes = getOffworldUtf8Bytes(JSON.stringify(wrapped));
    }
    if (bytes >= byteLimit) {
      for (const row of payloadObj.la) {
        if (Array.isArray(row) && row.length >= 15) {
          if (Array.isArray(row[8]) && row[8].length > 2) row[8] = row[8].slice(0, 2);
          if (Array.isArray(row[13]) && row[13].length > 2) row[13] = row[13].slice(0, 2);
        }
      }
      bytes = getOffworldUtf8Bytes(JSON.stringify(wrapped));
    }
    while (bytes >= byteLimit && payloadObj.la.length > 1) {
      payloadObj.la.shift();
      bytes = getOffworldUtf8Bytes(JSON.stringify(wrapped));
    }
  }

  if (bytes >= byteLimit && Array.isArray(payloadObj.dc)) {
    for (const row of payloadObj.dc) {
      if (Array.isArray(row) && row.length >= 18) {
        if (typeof row[1] === 'string' && row[1].length > 14) row[1] = row[1].slice(0, 14);
        if (typeof row[2] === 'string' && row[2].length > 14) row[2] = row[2].slice(0, 14);
        if (Array.isArray(row[16]) && row[16].length > 1) row[16] = row[16].slice(0, 1);
      }
    }
    bytes = getOffworldUtf8Bytes(JSON.stringify(wrapped));
  }

  if (bytes >= byteLimit && Array.isArray(payloadObj.la) && payloadObj.la.length > 0) {
    for (const row of payloadObj.la) {
      if (Array.isArray(row) && row.length >= 15) {
        if (Array.isArray(row[8]) && row[8].length > 1) row[8] = row[8].slice(0, 1);
        if (Array.isArray(row[13])) row[13] = [];
      }
    }
  }

  return wrapped;
}

function decodeCompactOffworldFromSave(
  saved: CompactLiveOffworldSave | unknown | undefined
): OffworldMigrationState | null {
  if (!saved) return null;
  try {
    if (typeof saved === 'string') {
      return saved.trim().startsWith('{') ? deserializeOffworldMigration(saved) : null;
    }
    if (typeof saved !== 'object' || Array.isArray(saved)) return null;
    const obj = saved as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      const rawStr = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
      return deserializeOffworldMigration(rawStr);
    }
    if (Array.isArray(obj.dc) && Array.isArray(obj.st)) {
      return deserializeOffworldMigration(JSON.stringify(obj));
    }
    if (Array.isArray(obj.daughterColonies) && typeof obj.worldNumber === 'number') {
      return deserializeOffworldMigration(
        serializeOffworldMigration(obj as unknown as OffworldMigrationState)
      );
    }
    return null;
  } catch {
    return null;
  }
}

function getPersistedOffworldDay(
  saved: CompactLiveOffworldSave | unknown | undefined,
  decoded: OffworldMigrationState | null
): number {
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    const d = (saved as { d?: unknown }).d;
    if (typeof d === 'number' && Number.isFinite(d) && d >= 1) {
      return Math.floor(d);
    }
  }
  return decoded ? decoded.day : 0;
}

function setLiveOffworldMigrationState(
  s: GameState,
  st: OffworldMigrationState
): CompactLiveOffworldSave {
  const compact = encodeCompactOffworldForSave(st, false);
  const exp = ensureLivingExpansionStorage(s);
  exp.offworld = compact;
  (s as BridgeAugmentedState).wave50Offworld = compact;
  return compact;
}

function buildLiveModularStarshipStatus(s: GameState): ModularStarshipStatus {
  const chk = getModularShipChecklist(s);
  return {
    hasReactor: chk.hasReactor,
    connectedBeams: chk.connectedBeams,
    requiredBeams: chk.requiredBeams,
    connectedEngines: chk.connectedEngines,
    requiredEngines: chk.requiredEngines,
    connectedAiCores: chk.connectedAiCores,
    requiredAiCores: chk.requiredAiCores,
    connectedCaskets: chk.connectedCaskets,
    requiredCaskets: chk.requiredCaskets,
    hullComplete: chk.hullComplete,
  };
}

function readLiveAlienStateReadOnly(s: GameState): AlienTechAscensionState | null {
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;
  return decodeCompactAlienAscensionFromSave(persisted);
}

function buildLiveAlienTechLaunchContext(
  alienSt: AlienTechAscensionState | null
): AlienTechLaunchContext {
  if (!alienSt) {
    return {
      xenoDriveGravshipBuilt: 0,
      decodedAlienBlueprints: [],
      ascendedAndroidCount: 0,
    };
  }
  return {
    xenoDriveGravshipBuilt: Math.max(0, Math.floor(alienSt.builtTransports.xeno_drive_gravship ?? 0)),
    decodedAlienBlueprints: [...alienSt.unlockedTechs],
    ascendedAndroidCount: alienSt.androids.length,
  };
}

function resolveLiveOffworldEra(
  s: GameState,
  alienSt: AlienTechAscensionState | null,
  day: number
): CivilizationEraLabel {
  if (alienSt && alienSt.unlockedTechs.length > 0) {
    return 'alien';
  }
  if (s.research?.unlocked?.starship || s.research?.unlocked?.precision_turrets) {
    return 'spacer';
  }
  if (s.research?.unlocked?.electricity || s.research?.unlocked?.armory || day >= 12) {
    return 'industrial';
  }
  return 'primitive';
}

function resolvePawnPrimarySpecialty(p: Pawn): string {
  const skills = p.skills;
  const pairs: Array<[number, string]> = [
    [skills?.intellectual ?? 0, 'Scholar'],
    [skills?.construction ?? 0, 'Architect'],
    [skills?.shooting ?? 0, 'Marksman'],
    [skills?.melee ?? 0, 'Vanguard'],
    [skills?.medical ?? 0, 'Medic'],
    [skills?.cooking ?? 0, 'Chef'],
    [skills?.growing ?? 0, 'Agronomist'],
    [skills?.mining ?? 0, 'Prospector'],
  ];
  pairs.sort((a, b) => b[0] - a[0] || a[1].localeCompare(b[1]));
  return pairs[0]?.[1] ?? 'Pioneer';
}

function gatherLiveKnowledgeBooksReadOnly(s: GameState): OffworldKnowledgeBookEntry[] {
  const aug = s as BridgeAugmentedState;
  const books: OffworldKnowledgeBookEntry[] = [];
  const seen = new Set<string>();

  const ncRaw = aug.livingExpansion?.norlandCourt ?? aug.wave39NorlandCourt;
  if (ncRaw) {
    try {
      const nc = decodeCompactNorlandCourtSave(ncRaw);
      for (const b of nc.books) {
        if (b.copies <= 0 || seen.has(b.id)) continue;
        seen.add(b.id);
        books.push({
          id: b.id,
          title: toPlainOffworldEnglish(b.title, 30),
          doctrineId: b.doctrineId,
        });
      }
    } catch {
      // ignore unreadable court archive in read-only scan
    }
  }

  const manuals = s.wardrobe?.manuals ?? [];
  for (const m of manuals) {
    if (!m || m.usesLeft <= 0 || seen.has(m.id)) continue;
    seen.add(m.id);
    books.push({
      id: m.id,
      title: toPlainOffworldEnglish(m.title, 30),
      doctrineId: m.skill,
    });
  }

  books.sort((a, b) => a.id.localeCompare(b.id));
  return books.slice(0, 8);
}

function buildLiveOffworldLaunchManifest(
  s: GameState,
  alienSt: AlienTechAscensionState | null,
  starship: ModularStarshipStatus,
  opts?: LiveOffworldLaunchOptions
): OffworldLaunchManifest {
  const aug = s as BridgeAugmentedState;
  const allAndroids: OffworldAndroidManifestEntry[] = (alienSt?.androids ?? []).map((a) => ({
    id: a.colonistId,
    name: toPlainOffworldEnglish(a.colonistName, 20),
    chassisTier: 'Xeno-Android',
  }));
  const androids = opts?.androidIds
    ? allAndroids
        .filter((a) => opts.androidIds!.includes(a.id))
        .slice(0, 6)
    : allAndroids.slice(0, 6);
  const androidIdSet = new Set(androids.map((a) => a.id));

  const marriedIds = new Set<string>();
  const dynastyRaw = aug.livingExpansion?.dynastyInnov ?? aug.wave43DynastyInnov;
  if (dynastyRaw && Array.isArray(dynastyRaw.m)) {
    for (const pair of dynastyRaw.m) {
      if (pair?.a) marriedIds.add(pair.a);
      if (pair?.b) marriedIds.add(pair.b);
    }
  }
  const childIdSet = new Set<string>();
  if (dynastyRaw && Array.isArray(dynastyRaw.c)) {
    for (const child of dynastyRaw.c) {
      if (child?.id) childIdSet.add(child.id);
    }
  }

  const livingNonAndroid = (s.pawns ?? []).filter(
    (p) => p.faction === 'colony' && !p.dead && !androidIdSet.has(p.id)
  );

  const toFounderEntry = (p: Pawn): OffworldFounderManifestEntry => {
    const isMayor = p.id === s.mayorId || Boolean(p.isMayor);
    const isChild = Boolean(p.isYouth) || childIdSet.has(p.id);
    const dynastyRole = isMayor
      ? 'Colony Leader'
      : isChild
        ? 'Dynasty Heir'
        : marriedIds.has(p.id)
          ? 'Dynasty Founder'
          : 'Pioneer Founder';
    return {
      id: p.id,
      name: toPlainOffworldEnglish(p.name, 18),
      dynastyRole,
      generation: isChild ? 2 : 1,
      specialty: resolvePawnPrimarySpecialty(p),
    };
  };

  let founders: OffworldFounderManifestEntry[];
  if (opts?.founderIds) {
    const picked: OffworldFounderManifestEntry[] = [];
    const seen = new Set<string>();
    for (const fid of opts.founderIds) {
      if (seen.has(fid)) continue;
      const pawn = livingNonAndroid.find((p) => p.id === fid);
      if (pawn) {
        seen.add(fid);
        picked.push(toFounderEntry(pawn));
      }
    }
    founders = picked;
  } else {
    const sorted = [...livingNonAndroid].sort((a, b) => {
      const aMayor = a.id === s.mayorId || a.isMayor ? 1 : 0;
      const bMayor = b.id === s.mayorId || b.isMayor ? 1 : 0;
      if (aMayor !== bMayor) return bMayor - aMayor;
      const aAdult = a.isYouth ? 0 : 1;
      const bAdult = b.isYouth ? 0 : 1;
      if (aAdult !== bAdult) return bAdult - aAdult;
      const aDyn = marriedIds.has(a.id) ? 1 : 0;
      const bDyn = marriedIds.has(b.id) ? 1 : 0;
      if (aDyn !== bDyn) return bDyn - aDyn;
      const aScore =
        (a.skills?.intellectual ?? 0) +
        (a.skills?.construction ?? 0) +
        (a.skills?.shooting ?? 0) +
        (a.skills?.medical ?? 0);
      const bScore =
        (b.skills?.intellectual ?? 0) +
        (b.skills?.construction ?? 0) +
        (b.skills?.shooting ?? 0) +
        (b.skills?.medical ?? 0);
      return bScore - aScore || a.id.localeCompare(b.id);
    });
    const hasGravship = (alienSt?.builtTransports.xeno_drive_gravship ?? 0) >= 1;
    const founderCap = hasGravship
      ? 6
      : starship.connectedCaskets > 0
        ? Math.min(6, Math.max(1, starship.connectedCaskets))
        : 6;
    founders = sorted.slice(0, founderCap).map(toFounderEntry);
  }

  const knowledgeBooks = opts?.knowledgeBooks
    ? opts.knowledgeBooks.slice(0, 8).map((b) => ({
        id: b.id,
        title: toPlainOffworldEnglish(b.title, 30),
        doctrineId: b.doctrineId,
      }))
    : gatherLiveKnowledgeBooksReadOnly(s);

  const decodedAlienBlueprints = opts?.alienBlueprints
    ? [...opts.alienBlueprints]
    : (alienSt?.unlockedTechs ?? []).slice(0, 14);

  return {
    founders,
    androids,
    knowledgeBooks,
    decodedAlienBlueprints,
  };
}

function recordOffworldThoughtAndChronicle(
  s: GameState,
  opts: {
    day?: number;
    hour?: number;
    aiCategory: AiThoughtCategory;
    newsCategory: NewsCategory;
    title: string;
    headline: string;
    plan: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(opts.day ?? s.day ?? 1));
  const hour = Math.max(
    0,
    Math.min(23, Math.floor(Number.isFinite(opts.hour ?? s.hour) ? (opts.hour ?? s.hour) : 10))
  );
  const mayor = resolveCurrentMayor(s);
  const leaderName = toPlainOffworldEnglish(mayor.name ?? 'Colony Steward', 24);
  const cleanTitle = toPlainOffworldEnglish(opts.title, 96);
  const cleanHeadline = toPlainOffworldEnglish(opts.headline, 190);
  const cleanSituation = toPlainOffworldEnglish(opts.situation, 170);
  const cleanDecision = toPlainOffworldEnglish(opts.decision, 130);
  const cleanOutcome = toPlainOffworldEnglish(opts.outcome, 170);

  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: 'frontier-expansion-director',
    actorName: 'Frontier Expansion Director AI',
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: cleanSituation,
    optionsConsidered: [
      { label: cleanDecision, score: 95, chosen: true },
      {
        label: 'Hold current frontier borders without launching expansion logistics',
        score: 26,
        rejectedReason: 'Active regional outposts and interstellar readiness strengthen multi-world survival',
      },
    ],
    decision: cleanDecision,
    actionTaken: cleanHeadline,
    outcome: cleanOutcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: 'frontier-expansion-director',
    speakerName: 'Frontier Expansion Director AI',
    speakerRole: 'Interstellar Navigator AI',
    targetName: leaderName,
    intent: 'report',
    message: cleanHeadline,
    linkedDecisionId,
  });
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: mayor.id ?? 'colony-steward',
    speakerName: leaderName,
    speakerRole: 'Leader AI',
    targetName: 'Frontier Expansion Director AI',
    intent: 'approval',
    message: cleanOutcome,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);
  announceWave32Chronicle(s, cleanTitle, cleanHeadline, opts.newsCategory, opts.plan);
}

/**
 * Pure read-only snapshot of Wave 50 Live Frontier Daughter Colonies &
 * Off-World Planet Migration state. Strictly never mutates `s` on any day.
 */
export function getLiveOffworldMigrationSnapshot(
  s: GameState
): LiveOffworldMigrationSnapshot {
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.offworld ?? aug.wave50Offworld;
  const decoded = decodeCompactOffworldFromSave(persisted);
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const st = decoded ?? createOffworldMigrationState(deriveOffworldSeed(s), day);
  const summary = getOffworldMigrationSummary(st);

  const starshipStatus = buildLiveModularStarshipStatus(s);
  const alienSt = readLiveAlienStateReadOnly(s);
  const alienTechContext = buildLiveAlienTechLaunchContext(alienSt);
  const supplies = readLiveOffworldSupplyPool(s);
  const launchManifestPreview = buildLiveOffworldLaunchManifest(s, alienSt, starshipStatus);

  const exoplanetReadiness = {} as Record<ExoplanetId, OffworldLaunchReadiness>;
  let anyExoplanetLaunchReady = false;
  for (const exoId of EXOPLANET_IDS) {
    const evalRes = evaluateOffworldLaunchReadiness(st, {
      exoplanetId: exoId,
      starship: starshipStatus,
      alienTech: alienTechContext,
      supplies,
      manifest: launchManifestPreview,
    });
    exoplanetReadiness[exoId] = evalRes;
    if (evalRes.ready) anyExoplanetLaunchReady = true;
  }

  const saveBytes =
    decoded && persisted
      ? getOffworldUtf8Bytes(JSON.stringify(encodeCompactOffworldForSave(decoded, false)))
      : 0;

  return {
    initialized: Boolean(decoded),
    unlocked: Boolean(decoded) || day >= LIVE_OFFWORLD_START_DAY,
    unlockDay: LIVE_OFFWORLD_START_DAY,
    day,
    lastEvaluatedDay: decoded ? getPersistedOffworldDay(persisted, decoded) : 0,
    worldNumber: st.worldNumber,
    worldsAscended: st.totalMigrationsCompleted,
    currentPlanetName: st.currentPlanetName,
    currentExoplanetId: st.currentExoplanetId,
    daughterColonies: st.daughterColonies.map((c) => ({
      ...c,
      founders: c.founders.map((f) => ({ ...f })),
      activeRaid: c.activeRaid
        ? { ...c.activeRaid, reinforceCost: { ...c.activeRaid.reinforceCost } }
        : null,
    })),
    activeDaughterColonies: summary.activeDaughterColonies,
    maxDaughterColonies: summary.maxDaughterColonies,
    activeFrontierRaids: summary.activeFrontierRaids,
    totalTributeShipments: summary.totalTributeShipments,
    accumulatedResearchPoints: summary.accumulatedResearchPoints,
    accumulatedAlienSignalIntel: summary.accumulatedAlienSignalIntel,
    alliedStarFederationPartners: summary.alliedStarFederationPartners,
    totalLegacyPrestige: summary.totalLegacyPrestige,
    chartedExoplanets: [...st.chartedExoplanets],
    legacyArchive: st.legacyArchive.map((rec) => ({
      ...rec,
      departedFounderNames: [...rec.departedFounderNames],
      alienBlueprintsCarried: [...rec.alienBlueprintsCarried],
      alliedPartnerNames: [...rec.alliedPartnerNames],
    })),
    chronicle: st.chronicle.map((e) => ({ ...e })),
    chronicleDigest: formatOffworldChronicleDigest(st, 5),
    aiMindDigest: buildOffworldMigrationAiMindDigest(st),
    summary,
    logisticsAccelerated: hasPoweredGravOrPhaseLogistics(s),
    starshipStatus,
    alienTechContext,
    launchManifestPreview,
    exoplanetReadiness,
    anyExoplanetLaunchReady,
    saveBytes,
  };
}

/**
 * Live atomic paid action to charter a specialized Frontier Daughter Colony.
 * Strictly untouched on Day 1-11; rejects shortfalls with 0 resource or state mutation.
 */
export function foundLiveDaughterColony(
  s: GameState,
  specialization: DaughterColonySpecialization,
  founderId?: string,
  opts?: LiveFoundDaughterColonyOptions
): LiveFoundDaughterColonyResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.offworld ?? aug.wave50Offworld;

  if (day < LIVE_OFFWORLD_START_DAY && !persisted) {
    return {
      ok: false,
      colony: null,
      costPaid: {},
      missingSupplies: {},
      reason: `Frontier Daughter Colonies unlock on Day ${LIVE_OFFWORLD_START_DAY} (currently Day ${day}).`,
      saveBytes: 0,
    };
  }

  const decoded = decodeCompactOffworldFromSave(persisted);
  const existingBytes =
    decoded && persisted
      ? getOffworldUtf8Bytes(JSON.stringify(encodeCompactOffworldForSave(decoded, false)))
      : 0;
  const st = decoded ?? createOffworldMigrationState(deriveOffworldSeed(s), day);

  const stationedIds = new Set<string>();
  for (const existing of st.daughterColonies) {
    for (const f of existing.founders) {
      stationedIds.add(f.id);
    }
  }

  const livingCrew = (s.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead);
  let founders: DaughterFounderInput[] = [];

  if (founderId !== undefined && founderId !== '') {
    const chosen = livingCrew.find((p) => p.id === founderId && !p.downed);
    if (!chosen) {
      return {
        ok: false,
        colony: null,
        costPaid: {},
        missingSupplies: {},
        reason: 'Selected founder colonist is unavailable to charter a Daughter Colony.',
        saveBytes: existingBytes,
      };
    }
    founders = [
      {
        id: chosen.id,
        name: toPlainOffworldEnglish(chosen.name, 20),
        isAdult: !chosen.isYouth,
        role: resolvePawnPrimarySpecialty(chosen),
      },
    ];
  } else {
    const candidates = livingCrew
      .filter((p) => !p.downed && !p.isYouth && !stationedIds.has(p.id))
      .sort((a, b) => {
        const aScore =
          (a.skills?.construction ?? 0) +
          (a.skills?.shooting ?? 0) +
          (a.skills?.intellectual ?? 0);
        const bScore =
          (b.skills?.construction ?? 0) +
          (b.skills?.shooting ?? 0) +
          (b.skills?.intellectual ?? 0);
        return bScore - aScore || a.id.localeCompare(b.id);
      });
    if (candidates[0]) {
      founders = [
        {
          id: candidates[0].id,
          name: toPlainOffworldEnglish(candidates[0].name, 20),
          isAdult: true,
          role: resolvePawnPrimarySpecialty(candidates[0]),
        },
      ];
    }
  }

  const poolBefore = readLiveOffworldSupplyPool(s);
  const poolAfter: Required<ColonySupplyPool> = { ...poolBefore };

  const res = foundDaughterColony(st, {
    day,
    specialization,
    colonyName: opts?.colonyName,
    regionName: opts?.regionName,
    founders,
    supplies: poolAfter,
  });

  if (!res.ok || !res.colony) {
    return {
      ...res,
      saveBytes: existingBytes,
    };
  }

  applyLiveOffworldSupplyDelta(s, poolBefore, poolAfter);
  const saved = setLiveOffworldMigrationState(s, st);
  const saveBytes = getOffworldUtf8Bytes(JSON.stringify(saved));
  const spec = DAUGHTER_COLONY_CATALOG[res.colony.specialization];
  const leadFounder = res.colony.founders[0]?.name ?? 'Frontier Pioneer';
  const costText = formatPlainOffworldSupplyCost(res.costPaid);

  recordOffworldThoughtAndChronicle(s, {
    aiCategory: 'economy',
    newsCategory: 'ring',
    title: `Daughter Colony Chartered: ${res.colony.name}`,
    headline: `${leadFounder} chartered ${res.colony.name}, a ${spec.name} in ${res.colony.regionName}, committing ${costText}.`,
    plan: `w50-found-${res.colony.id}-d${day}`,
    situation: `Day ${day} colony reserves supported frontier territory expansion into ${res.colony.regionName}.`,
    decision: `Charter ${res.colony.name} as a Tier 1 ${spec.shortLabel}`,
    outcome: buildOffworldMigrationAiMindDigest(st),
  });

  return {
    ...res,
    saveBytes,
  };
}

/**
 * Live atomic paid action to upgrade a Frontier Daughter Colony from Tier 1 to 2 or 3.
 * Strictly untouched on Day 1-11; rejects shortfalls or raided/damaged colonies with 0 mutation.
 */
export function upgradeLiveDaughterColony(
  s: GameState,
  colonyId: string
): LiveUpgradeDaughterColonyResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.offworld ?? aug.wave50Offworld;

  if (day < LIVE_OFFWORLD_START_DAY && !persisted) {
    return {
      ok: false,
      colony: null,
      previousTier: null,
      newTier: null,
      costPaid: {},
      missingSupplies: {},
      reason: `Frontier Daughter Colonies unlock on Day ${LIVE_OFFWORLD_START_DAY}.`,
      saveBytes: 0,
    };
  }

  const st = decodeCompactOffworldFromSave(persisted);
  if (!st) {
    return {
      ok: false,
      colony: null,
      previousTier: null,
      newTier: null,
      costPaid: {},
      missingSupplies: {},
      reason: 'No active Frontier Daughter Colonies exist yet.',
      saveBytes: 0,
    };
  }

  const existingBytes = getOffworldUtf8Bytes(JSON.stringify(encodeCompactOffworldForSave(st, false)));
  const poolBefore = readLiveOffworldSupplyPool(s);
  const poolAfter: Required<ColonySupplyPool> = { ...poolBefore };

  const res = upgradeDaughterColony(st, colonyId, {
    day,
    supplies: poolAfter,
  });

  if (!res.ok || !res.colony || !res.newTier) {
    return {
      ...res,
      saveBytes: existingBytes,
    };
  }

  applyLiveOffworldSupplyDelta(s, poolBefore, poolAfter);
  const saved = setLiveOffworldMigrationState(s, st);
  const saveBytes = getOffworldUtf8Bytes(JSON.stringify(saved));
  const spec = DAUGHTER_COLONY_CATALOG[res.colony.specialization];
  const costText = formatPlainOffworldSupplyCost(res.costPaid);

  recordOffworldThoughtAndChronicle(s, {
    aiCategory: 'economy',
    newsCategory: 'ring',
    title: `Outpost Expanded: ${res.colony.name} Tier ${res.newTier}`,
    headline: `${res.colony.name} expanded to Tier ${res.newTier} ${spec.shortLabel} using ${costText}, lifting regional tribute capacity.`,
    plan: `w50-upgrade-${res.colony.id}-t${res.newTier}-d${day}`,
    situation: `Day ${day} surplus supplies enabled frontier infrastructure expansion at ${res.colony.name}.`,
    decision: `Upgrade ${res.colony.name} to Tier ${res.newTier} ${spec.shortLabel}`,
    outcome: buildOffworldMigrationAiMindDigest(st),
  });

  return {
    ...res,
    saveBytes,
  };
}

/**
 * Live atomic paid action to dispatch defense relief to a Daughter Colony (repelling
 * an active frontier raid or bolstering perimeter garrison). Rejects shortfalls with 0 mutation.
 */
export function reinforceLiveDaughterColony(
  s: GameState,
  colonyId: string
): LiveReinforceDaughterColonyResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.offworld ?? aug.wave50Offworld;

  if (day < LIVE_OFFWORLD_START_DAY && !persisted) {
    return {
      ok: false,
      colony: null,
      repelledActiveRaid: false,
      costPaid: {},
      missingSupplies: {},
      newGarrisonStrength: 0,
      newIntegrity: 0,
      reason: `Frontier Daughter Colonies unlock on Day ${LIVE_OFFWORLD_START_DAY}.`,
      saveBytes: 0,
    };
  }

  const st = decodeCompactOffworldFromSave(persisted);
  if (!st) {
    return {
      ok: false,
      colony: null,
      repelledActiveRaid: false,
      costPaid: {},
      missingSupplies: {},
      newGarrisonStrength: 0,
      newIntegrity: 0,
      reason: 'No active Frontier Daughter Colonies exist yet.',
      saveBytes: 0,
    };
  }

  const existingBytes = getOffworldUtf8Bytes(JSON.stringify(encodeCompactOffworldForSave(st, false)));
  const targetBefore = st.daughterColonies.find((c) => c.id === colonyId) ?? null;
  const raiderBefore = targetBefore?.activeRaid?.raiderFaction ?? null;
  const poolBefore = readLiveOffworldSupplyPool(s);
  const poolAfter: Required<ColonySupplyPool> = { ...poolBefore };

  const res = reinforceDaughterColonyDefense(st, colonyId, {
    day,
    supplies: poolAfter,
  });

  if (!res.ok || !res.colony) {
    return {
      ...res,
      saveBytes: existingBytes,
    };
  }

  applyLiveOffworldSupplyDelta(s, poolBefore, poolAfter);
  const saved = setLiveOffworldMigrationState(s, st);
  const saveBytes = getOffworldUtf8Bytes(JSON.stringify(saved));
  const costText = formatPlainOffworldSupplyCost(res.costPaid);

  const title = res.repelledActiveRaid
    ? `Frontier Raid Repelled: ${res.colony.name}`
    : `Frontier Garrison Bolstered: ${res.colony.name}`;
  const headline = res.repelledActiveRaid
    ? `Relief squad reinforced ${res.colony.name} (${costText}) and drove back ${raiderBefore ?? 'frontier raiders'}, lifting garrison to ${res.newGarrisonStrength}.`
    : `Colony dispatch bolstered ${res.colony.name} perimeter defenses (${costText}), reaching ${res.newGarrisonStrength} garrison strength and ${res.newIntegrity}% integrity.`;

  recordOffworldThoughtAndChronicle(s, {
    aiCategory: 'defense',
    newsCategory: 'ring',
    title,
    headline,
    plan: `w50-reinforce-${res.colony.id}-d${day}-${res.colony.raidsRepelled}`,
    situation: res.repelledActiveRaid
      ? `${res.colony.name} faced an active siege by ${raiderBefore ?? 'hostile raiders'} requiring paid defense relief.`
      : `Day ${day} defense review prioritized fortifying ${res.colony.name} along the frontier.`,
    decision: res.repelledActiveRaid
      ? `Dispatch armed relief column to break the siege at ${res.colony.name}`
      : `Reinforce ${res.colony.name} frontier perimeter garrison`,
    outcome: buildOffworldMigrationAiMindDigest(st),
  });

  return {
    ...res,
    saveBytes,
  };
}

/**
 * Live atomic paid action to launch an Off-World Planet Migration to a target Exoplanet.
 * Verifies real Modular Starship (`getModularShipChecklist`) OR Xeno-Drive Gravship
 * (`alienTechAscension`), enforces Archon Prime Alien Tech gate, deducts real Chemfuel
 * & Meals from `s.resources`, gathers Dynasty Founders, Ascended Xeno-Androids, Knowledge
 * Books & Decoded Alien Blueprints, archives the Interstellar Legacy (`World #N -> #N+1`),
 * and logs an unforgettable plain-English Chronicle & AI Mind milestone.
 */
export function launchLiveOffworldPlanetMigration(
  s: GameState,
  exoplanetId: ExoplanetId,
  opts?: LiveOffworldLaunchOptions
): LiveOffworldLaunchResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.offworld ?? aug.wave50Offworld;

  const decoded = decodeCompactOffworldFromSave(persisted);
  const existingBytes =
    decoded && persisted
      ? getOffworldUtf8Bytes(JSON.stringify(encodeCompactOffworldForSave(decoded, false)))
      : 0;
  const st = decoded ?? createOffworldMigrationState(deriveOffworldSeed(s), day);

  const starship = buildLiveModularStarshipStatus(s);
  const alienSt = readLiveAlienStateReadOnly(s);
  const alienTech = buildLiveAlienTechLaunchContext(alienSt);
  const poolBefore = readLiveOffworldSupplyPool(s);
  const poolAfter: Required<ColonySupplyPool> = { ...poolBefore };
  const manifest = buildLiveOffworldLaunchManifest(s, alienSt, starship, opts);

  if (day < LIVE_OFFWORLD_START_DAY && !persisted) {
    const readiness = evaluateOffworldLaunchReadiness(st, {
      exoplanetId,
      starship,
      alienTech,
      supplies: poolBefore,
      manifest,
    });
    const earlyReason = `Off-World Exoplanet Migration unlocks on Day ${LIVE_OFFWORLD_START_DAY} (currently Day ${day}).`;
    return {
      ok: false,
      readiness: {
        ...readiness,
        ready: false,
        blockers: [earlyReason, ...readiness.blockers],
        summary: earlyReason,
      },
      costPaid: { chemfuel: 0, meal: 0 },
      legacyRecord: null,
      seedManifest: null,
      reason: earlyReason,
      worldNumber: st.worldNumber,
      worldsAscended: st.totalMigrationsCompleted,
      saveBytes: 0,
    };
  }

  const tree = getFamilyTreeSummary(s);
  const firstHouseName =
    tree.heirlooms.length > 0 ? tree.heirlooms[tree.heirlooms.length - 1].houseName : undefined;
  const dynastyName = opts?.dynastyName ?? firstHouseName;
  const eraReached = opts?.eraReached ?? resolveLiveOffworldEra(s, alienSt, day);
  const colonyName = toPlainOffworldEnglish(s.colonyName || 'New Horizon', 22);

  const res = executeOffworldPlanetMigration(st, {
    day,
    colonyName,
    dynastyName,
    eraReached,
    exoplanetId,
    starship,
    alienTech,
    supplies: poolAfter,
    manifest,
  });

  if (!res.ok || !res.legacyRecord || !res.seedManifest) {
    return {
      ...res,
      worldNumber: st.worldNumber,
      worldsAscended: st.totalMigrationsCompleted,
      saveBytes: existingBytes,
    };
  }

  applyLiveOffworldSupplyDelta(s, poolBefore, poolAfter);
  const saved = setLiveOffworldMigrationState(s, st);
  const saveBytes = getOffworldUtf8Bytes(JSON.stringify(saved));

  const exo = EXOPLANET_CATALOG[exoplanetId];
  const vesselLabel = formatPlainOffworldVesselLabel(res.legacyRecord.vesselMode);
  const eraLabel = formatPlainOffworldEraLabel(res.legacyRecord.eraReached);
  const bpSample = res.seedManifest.decodedAlienBlueprints
    .slice(0, 3)
    .map((bp) => formatPlainAlienBlueprintName(bp))
    .join(', ');
  const manifestNoteParts: string[] = [];
  if (res.seedManifest.heirloomFounders.length > 0) {
    manifestNoteParts.push(
      `${res.seedManifest.heirloomFounders.length} Dynasty Founder${res.seedManifest.heirloomFounders.length === 1 ? '' : 's'}`
    );
  }
  if (res.seedManifest.xenoAndroids.length > 0) {
    manifestNoteParts.push(
      `${res.seedManifest.xenoAndroids.length} Ascended Xeno-Android${res.seedManifest.xenoAndroids.length === 1 ? '' : 's'}`
    );
  }
  if (res.seedManifest.knowledgeBooks.length > 0) {
    manifestNoteParts.push(
      `${res.seedManifest.knowledgeBooks.length} Knowledge Book${res.seedManifest.knowledgeBooks.length === 1 ? '' : 's'}`
    );
  }
  if (res.seedManifest.decodedAlienBlueprints.length > 0) {
    manifestNoteParts.push(
      `${res.seedManifest.decodedAlienBlueprints.length} Alien Blueprint${res.seedManifest.decodedAlienBlueprints.length === 1 ? '' : 's'}${bpSample ? ` (${bpSample})` : ''}`
    );
  }
  const manifestSummary =
    manifestNoteParts.length > 0 ? manifestNoteParts.join(', ') : 'pioneer charter manifest';

  const milestoneHeadline =
    `Interstellar Ascension! World #${res.legacyRecord.worldNumber} (${res.legacyRecord.colonyName}) lifted off aboard ${vesselLabel} for ${exo.name} (World #${res.seedManifest.worldNumber}, ${eraLabel}), carrying ${manifestSummary} with ${res.costPaid.chemfuel} Chemfuel and ${res.costPaid.meal} Meals.`;

  recordOffworldThoughtAndChronicle(s, {
    aiCategory: 'diplomacy',
    newsCategory: 'ring',
    title: `Interstellar Migration: World #${res.legacyRecord.worldNumber} to ${exo.name}`,
    headline: milestoneHeadline,
    plan: `w50-migrate-w${res.seedManifest.worldNumber}-${exo.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-d${day}`,
    situation: `Day ${day} launch control verified ${vesselLabel}, orbital fuel reserves, and dynasty carryover cargo for ${exo.name}.`,
    decision: `Authorize World #${res.seedManifest.worldNumber} exoplanet migration to ${exo.name}`,
    outcome: `Interstellar Legacy archived (+${res.legacyRecord.legacyPrestigeAwarded} Legacy Prestige; ${st.alliedStarFederationPartners} Allied Star-Federation partner${st.alliedStarFederationPartners === 1 ? '' : 's'}).`,
  });

  return {
    ...res,
    worldNumber: st.worldNumber,
    worldsAscended: st.totalMigrationsCompleted,
    saveBytes,
  };
}

/**
 * Daily deterministic live stepper for Wave 50 Frontier Daughter Colonies &
 * Off-World Planet Migration.
 * - Strictly untouched on Day 1-11 (0 bytes written, 0 mutations).
 * - Respects `s.care?.active` silence and idempotency per integer day (30Hz === 60Hz).
 * - Steps `stepOffworldMigrationDaily` ONLY when `daughterColonies.length > 0` or
 *   `worldsAscended > 0` so colonies without outposts suffer 0 resource mutations.
 * - Credits bounded tribute shipments cleanly to `s.resources`, `s.wardrobe.cloth`,
 *   and active `s.research`, honoring powered `grav_pad` / `phase_gate` logistics.
 */
export function stepLiveOffworldMigrationDaily(
  s: GameState,
  opts?: LiveOffworldStepOptions
): LiveOffworldStepResult | null {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.offworld ?? aug.wave50Offworld;

  // Strictly untouched on Day 1-11 (0 bytes written, 0 mutations)
  if (day < LIVE_OFFWORLD_START_DAY && !persisted) {
    return null;
  }

  // Preserve Suite 61 trader-care / active care silence
  if (s.care?.active && !opts?.forceRaidColonyId) {
    return null;
  }

  const decoded = decodeCompactOffworldFromSave(persisted);
  const lastEvalDay = getPersistedOffworldDay(persisted, decoded);

  // O(1) idempotency guard for exact 30Hz === 60Hz parity
  if (decoded && day <= lastEvalDay && !opts?.forceRaidColonyId) {
    return null;
  }

  const logisticsAccelerated = hasPoweredGravOrPhaseLogistics(s);

  // Clean first-time Day 12+ initialization with 0 resource/chronicle changes
  if (!decoded) {
    const fresh = createOffworldMigrationState(deriveOffworldSeed(s), day);
    const saved = setLiveOffworldMigrationState(s, fresh);
    return {
      day,
      initializedNow: true,
      steppedSimulation: false,
      logisticsAccelerated,
      tributeDeliveries: [],
      raidEvents: [],
      totalResearchCredited: 0,
      researchTechId: null,
      researchTechUnlocked: false,
      totalAlienSignalIntel: 0,
      activeColonyCount: 0,
      activeRaidCount: 0,
      worldNumber: fresh.worldNumber,
      worldsAscended: fresh.totalMigrationsCompleted,
      saveBytes: getOffworldUtf8Bytes(JSON.stringify(saved)),
    };
  }

  // Only step off-world daily simulation when daughter colonies exist or worlds have ascended
  const shouldStep =
    decoded.daughterColonies.length > 0 ||
    decoded.totalMigrationsCompleted > 0 ||
    Boolean(opts?.forceRaidColonyId);

  if (!shouldStep) {
    decoded.day = day;
    const saved = setLiveOffworldMigrationState(s, decoded);
    return {
      day,
      initializedNow: false,
      steppedSimulation: false,
      logisticsAccelerated,
      tributeDeliveries: [],
      raidEvents: [],
      totalResearchCredited: 0,
      researchTechId: null,
      researchTechUnlocked: false,
      totalAlienSignalIntel: 0,
      activeColonyCount: 0,
      activeRaidCount: 0,
      worldNumber: decoded.worldNumber,
      worldsAscended: decoded.totalMigrationsCompleted,
      saveBytes: getOffworldUtf8Bytes(JSON.stringify(saved)),
    };
  }

  const startDay =
    opts?.forceRaidColonyId && day <= lastEvalDay
      ? day
      : Math.max(Math.max(decoded.day + 1, lastEvalDay + 1), day - 13);

  const allTributes: TributeDeliveryRecord[] = [];
  const allRaids: DailyRaidEventRecord[] = [];
  let totalResearchCredited = 0;
  let lastResearchTechId: TechId | null = null;
  let anyTechUnlocked = false;
  let totalAlienSignalIntel = 0;

  for (let d = startDay; d <= day; d += 1) {
    // Honor powered grav_pad / phase_gate logistics acceleration (1-day faster tribute relay per cycle)
    if (logisticsAccelerated) {
      for (const colony of decoded.daughterColonies) {
        const spec = DAUGHTER_COLONY_CATALOG[colony.specialization];
        if (
          colony.status === 'active' &&
          !colony.activeRaid &&
          colony.daysUntilNextTribute === spec.tributeIntervalDays &&
          spec.tributeIntervalDays > 2
        ) {
          colony.daysUntilNextTribute = Math.max(2, colony.daysUntilNextTribute - 1);
        }
      }
    }

    const poolBefore = readLiveOffworldSupplyPool(s);
    const poolAfter: Required<ColonySupplyPool> = { ...poolBefore };
    const stepRes = stepOffworldMigrationDaily(decoded, {
      day: d,
      supplies: poolAfter,
      forceRaidColonyId: d === day ? opts?.forceRaidColonyId : undefined,
    });

    applyLiveOffworldSupplyDelta(s, poolBefore, poolAfter);

    if (stepRes.totalResearchYield > 0) {
      const researchRes = creditLiveOffworldResearchPoints(s, stepRes.totalResearchYield);
      totalResearchCredited += researchRes.credited;
      if (researchRes.techId) lastResearchTechId = researchRes.techId;
      if (researchRes.techUnlocked) anyTechUnlocked = true;
    }

    totalAlienSignalIntel += stepRes.totalAlienSignalIntel;
    allTributes.push(...stepRes.tributeDeliveries);
    allRaids.push(...stepRes.raidEvents);

    const logHour = d === day
      ? Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 8)))
      : 8;

    for (const delivery of stepRes.tributeDeliveries) {
      const yieldParts: string[] = [];
      const resText = formatPlainOffworldSupplyCost(delivery.resources);
      if (resText !== 'no supplies') yieldParts.push(resText);
      if (delivery.researchPoints > 0) {
        yieldParts.push(`${delivery.researchPoints} Research Points`);
      }
      if (delivery.alienSignalIntel > 0) {
        yieldParts.push(`${delivery.alienSignalIntel} Alien Signal Intel`);
      }
      const relayNote = logisticsAccelerated
        ? ' via powered Grav-Pad and Phase-Gate relay'
        : '';
      const spec = DAUGHTER_COLONY_CATALOG[delivery.specialization];
      recordOffworldThoughtAndChronicle(s, {
        day: d,
        hour: logHour,
        aiCategory: delivery.researchPoints > 0 ? 'research' : 'economy',
        newsCategory: 'ring',
        title: `Tribute Shipment: ${delivery.colonyName}`,
        headline: `${delivery.colonyName} (Tier ${delivery.tier} ${spec.shortLabel}) delivered ${yieldParts.join(', ')}${relayNote}.`,
        plan: `w50-tribute-${delivery.colonyId}-d${d}`,
        situation: `Day ${d} regional supply convoy arrived from ${delivery.colonyName}.`,
        decision: `Receive and store Tier ${delivery.tier} tribute shipment from ${delivery.colonyName}`,
        outcome: buildOffworldMigrationAiMindDigest(decoded),
      });
    }

    for (const raidEv of stepRes.raidEvents) {
      const raidTitle =
        raidEv.outcome === 'alert_raised'
          ? `Frontier Raid Alert: ${raidEv.colonyName}`
          : raidEv.outcome === 'garrison_held'
            ? `Frontier Garrison Held: ${raidEv.colonyName}`
            : `Frontier Raid Breach: ${raidEv.colonyName}`;
      const raidDecision =
        raidEv.outcome === 'alert_raised'
          ? `Mobilize paid defense relief for ${raidEv.colonyName} before the raid deadline`
          : raidEv.outcome === 'garrison_held'
            ? `Record victorious frontier defense at ${raidEv.colonyName}`
            : `Assess damage and schedule paid repairs for ${raidEv.colonyName}`;
      recordOffworldThoughtAndChronicle(s, {
        day: d,
        hour: logHour,
        aiCategory: 'defense',
        newsCategory: 'ring',
        title: raidTitle,
        headline: raidEv.summary,
        plan: `w50-raid-${raidEv.colonyId}-${raidEv.outcome}-d${d}`,
        situation: `Day ${d} frontier telemetry reported ${raidEv.raiderFaction} engaging ${raidEv.colonyName} (threat ${raidEv.threatStrength}).`,
        decision: raidDecision,
        outcome: buildOffworldMigrationAiMindDigest(decoded),
      });
    }
  }

  const saved = setLiveOffworldMigrationState(s, decoded);
  const saveBytes = getOffworldUtf8Bytes(JSON.stringify(saved));

  return {
    day,
    initializedNow: false,
    steppedSimulation: true,
    logisticsAccelerated,
    tributeDeliveries: allTributes,
    raidEvents: allRaids,
    totalResearchCredited,
    researchTechId: lastResearchTechId,
    researchTechUnlocked: anyTechUnlocked,
    totalAlienSignalIntel,
    activeColonyCount: decoded.daughterColonies.length,
    activeRaidCount: decoded.daughterColonies.filter((c) => c.activeRaid !== null).length,
    worldNumber: decoded.worldNumber,
    worldsAscended: decoded.totalMigrationsCompleted,
    saveBytes,
  };
}

// ============================================================================
// Wave 51 Track 2 — Live Active Exoplanet World Modifiers & Legacy Continuity
//
// Strictly isolated from World #1 ordinary homeworlds (0 work, 0 mutations when
// livingExpansion.activeExoplanet is absent or worldNumber < 2).
// Idempotent once-per-day deterministic modifier step (exact 30Hz === 60Hz parity,
// zero unseeded RNG, zero freebies, zero enemy nerfs, 100% plain English).
// CRITICAL ESM RULE: All top-level constants use literal numbers (never
// imported constants) and never import mapGen.ts to prevent Rollup TDZ cycles.
// ============================================================================

export const LIVE_EXOPLANET_SAVE_VERSION = 1;
export const LIVE_EXOPLANET_MAX_SAVE_BYTES = 450;
export const LIVE_EXOPLANET_GAIA_CROP_BOOST = 0.14;
export const LIVE_EXOPLANET_GAIA_MOOD_UPLIFT = 1;
export const LIVE_EXOPLANET_GAIA_MOOD_CAP = 94;
export const LIVE_EXOPLANET_FORGE_RESEARCH_BONUS = 14;
export const LIVE_EXOPLANET_FORGE_DRILL_BOOST = 0.2;
export const LIVE_EXOPLANET_FORGE_ORDER_BOOST = 1.25;
export const LIVE_EXOPLANET_ARCHON_DECODE_BONUS_DAYS = 0.25;
export const LIVE_EXOPLANET_CRIMSON_TENSION_STEP = 3;
export const LIVE_EXOPLANET_CRIMSON_TENSION_CAP = 88;
export const LIVE_EXOPLANET_CRIMSON_VALOR_PER_RAID = 25;

export type LiveExoplanetId =
  | ExoplanetId
  | 'verdant_gaia_iv'
  | 'crystalline_forge_ix'
  | 'archon_prime';

export interface ActiveExoplanetRecord {
  id: LiveExoplanetId;
  name: string;
  worldNumber: number;
  dynastyName: string;
  vesselMode: LaunchVesselMode | string;
  originColonyName: string;
  modifiers?: Partial<ExoplanetWorldModifiers>;
  booksCarried: number;
  blueprintsCarried: number;
  foundersCarried: number;
  androidsCarried: number;
  geo?: Array<[number, number]>;
}

export interface CompactLiveExoplanetRuntimeSave {
  v: 1;
  /** Last integer day on which Wave 51 Exoplanet daily world modifiers stepped. */
  d: number;
  /** Last observed state.raidsDefeated count for Crimson Frontier valor prestige tracking. */
  r: number;
  /** Cumulative Crimson Frontier valor prestige awarded from real raid victories. */
  vp: number;
  /** Compact summary marker of the latest daily planetary effect. */
  m?: string;
}

export interface LiveExoplanetHeirloomCounts {
  foundersCarried: number;
  androidsCarried: number;
  booksCarried: number;
  blueprintsCarried: number;
}

export interface LiveExoplanetWorldSnapshot {
  id: LiveExoplanetId;
  canonicalId: ExoplanetId;
  name: string;
  tagline: string;
  worldNumber: number;
  dynastyName: string;
  vesselMode: LaunchVesselMode | string;
  vesselLabel: string;
  originColonyName: string;
  modifiers: ExoplanetWorldModifiers;
  heirlooms: LiveExoplanetHeirloomCounts;
  foundersCarried: number;
  androidsCarried: number;
  booksCarried: number;
  blueprintsCarried: number;
  dailyModifierLabel: string;
  dailyModifierSummary: string;
  lastModifierDay: number;
  valorPrestigeEarned: number;
  threatRating: 1 | 2 | 3 | 4 | 5;
  activeExoplanetBytes: number;
}

export interface LiveExoplanetDailyStepResult {
  day: number;
  id: LiveExoplanetId;
  canonicalId: ExoplanetId;
  planetName: string;
  worldNumber: number;
  cropsAccelerated: number;
  moodUpliftedColonists: number;
  forgeResearchCredited: number;
  forgeResearchTechId: TechId | null;
  forgeResearchUnlocked: boolean;
  forgeDrillBoosted: boolean;
  forgeSmelterAccelerated: boolean;
  forgeOrdersAdvanced: number;
  archonDecodeBonusDays: number;
  archonDecodeCompleted: boolean;
  archonUnlockedBlueprintId: AlienBlueprintId | null;
  crimsonTensionDelta: number;
  crimsonNewRaidVictories: number;
  crimsonValorPrestigeAwarded: number;
  totalValorPrestigeEarned: number;
  dailySummary: string;
  activeExoplanetBytes: number;
}

function normalizeLiveExoplanetId(rawId: unknown): ExoplanetId | null {
  if (typeof rawId !== 'string') return null;
  const key = rawId.trim().toLowerCase();
  if (key === 'verdant_gaia' || key === 'verdant_gaia_iv') return 'verdant_gaia';
  if (key === 'crystalline_forge' || key === 'crystalline_forge_ix') return 'crystalline_forge';
  if (key === 'archon_relic_world' || key === 'archon_prime') return 'archon_relic_world';
  if (key === 'crimson_frontier') return 'crimson_frontier';
  return null;
}

function readActiveExoplanetRecordReadOnly(
  s: GameState
): { raw: ActiveExoplanetRecord; canonicalId: ExoplanetId; worldNumber: number } | null {
  if (!s || typeof s !== 'object') return null;
  const aug = s as BridgeAugmentedState;
  const candidate = aug.livingExpansion?.activeExoplanet;
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return null;
  }
  const rec = candidate as unknown as Record<string, unknown>;
  const canonicalId = normalizeLiveExoplanetId(rec.id);
  if (!canonicalId) {
    return null;
  }
  const rawWorld = rec.worldNumber;
  const worldNumber =
    typeof rawWorld === 'number' && Number.isFinite(rawWorld) ? Math.floor(rawWorld) : 2;
  if (worldNumber < 2) {
    return null;
  }
  return {
    raw: candidate,
    canonicalId,
    worldNumber,
  };
}

function resolveExoplanetVesselLabel(mode: unknown): string {
  if (mode === 'dual_fleet') return 'Modular Starship and Xeno-Drive Gravship Fleet';
  if (mode === 'xeno_drive_gravship') return 'Xeno-Drive Gravship';
  if (mode === 'modular_starship') return 'Modular Starship';
  if (typeof mode === 'string' && mode.trim().length > 0 && mode !== 'none') {
    return toPlainOffworldEnglish(mode, 36);
  }
  return 'Interstellar Ark Vessel';
}

function getExoplanetDailyModifierCopy(
  canonicalId: ExoplanetId,
  valorPrestigeEarned: number
): { label: string; summary: string } {
  if (canonicalId === 'verdant_gaia') {
    return {
      label: 'Lush Biosphere Growth',
      summary:
        'Accelerates actively planted crops (+14% daily growth) and lifts awake colonists with gentle frontier wonder (+1 mood).',
    };
  }
  if (canonicalId === 'crystalline_forge') {
    return {
      label: 'Crystalline Vein Resonance',
      summary:
        'Accelerates active industrial metallurgy research, powered deep drills, smelters, and forge orders when real workshops operate.',
    };
  }
  if (canonicalId === 'archon_relic_world') {
    return {
      label: 'Archon Monolith Signal',
      summary:
        'Accelerates active powered Xeno-Decoding projects by +25% daily progress through ancient monolith harmonic resonance.',
    };
  }
  const valorNote =
    valorPrestigeEarned > 0
      ? ` Earned +${valorPrestigeEarned} Valor Prestige from frontier victories.`
      : '';
  return {
    label: 'Crimson Frontier Pressure',
    summary: `Heightened orbital warband pressure (+3 daily raid tension) with +25 Valor Prestige tracked for every real raid victory.${valorNote}`,
  };
}

function countOperationalExoplanetStructure(
  s: GameState,
  type: Exclude<Structure['type'], 'wood_floor' | 'stone_floor'>
): number {
  const tiles = getColonyIndex(s).structureTiles[type] ?? [];
  let count = 0;
  for (let i = 0; i < tiles.length; i += 1) {
    const t = tiles[i];
    if (!t?.structure || t.structure.type !== type) continue;
    if (t.structure.hp <= 0 || t.structure.brokenDown) continue;
    if ((t.fire && t.fire > 0) || t.designation === 'deconstruct') continue;
    count += 1;
  }
  return count;
}

function isCrystallineIndustrialTech(techId: TechId): boolean {
  return (
    techId === 'metallurgy' ||
    techId === 'stonecutting' ||
    techId === 'armory' ||
    techId === 'electricity' ||
    techId === 'precision_turrets' ||
    techId === 'starship'
  );
}

function recordExoplanetThoughtAndChronicle(
  s: GameState,
  opts: {
    day: number;
    aiCategory: AiThoughtCategory;
    emitChronicle: boolean;
    newsCategory?: NewsCategory;
    title: string;
    headline: string;
    plan: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(opts.day));
  const hour = Math.max(
    0,
    Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 8))
  );
  const mayor = resolveCurrentMayor(s);
  const leaderName = toPlainOffworldEnglish(mayor.name ?? 'Colony Steward', 24);
  const cleanTitle = toPlainOffworldEnglish(opts.title, 96);
  const cleanHeadline = toPlainOffworldEnglish(opts.headline, 190);
  const cleanSituation = toPlainOffworldEnglish(opts.situation, 170);
  const cleanDecision = toPlainOffworldEnglish(opts.decision, 130);
  const cleanOutcome = toPlainOffworldEnglish(opts.outcome, 170);

  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: 'exoplanet-survey-director',
    actorName: 'Exoplanet Survey Director AI',
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: cleanSituation,
    optionsConsidered: [
      { label: cleanDecision, score: 94, chosen: true },
      {
        label: 'Ignore planetary telemetry and apply baseline homeworld assumptions',
        score: 24,
        rejectedReason: 'Adapting daily colony operations to real exoplanet conditions improves long-term resilience',
      },
    ],
    decision: cleanDecision,
    actionTaken: cleanHeadline,
    outcome: cleanOutcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: 'exoplanet-survey-director',
    speakerName: 'Exoplanet Survey Director AI',
    speakerRole: 'Planetary Ecology AI',
    targetName: leaderName,
    intent: 'report',
    message: cleanHeadline,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);

  if (opts.emitChronicle) {
    announceWave32Chronicle(
      s,
      cleanTitle,
      cleanHeadline,
      opts.newsCategory ?? 'ring',
      opts.plan
    );
  }
}

/**
 * Pure read-only zero-mutation snapshot of the active World #2+ Exoplanet colony.
 * Returns `null` on ordinary World #1 homeworld colonies (0 work, 0 mutations).
 */
export function getLiveExoplanetWorldSnapshot(
  s: GameState
): LiveExoplanetWorldSnapshot | null {
  const active = readActiveExoplanetRecordReadOnly(s);
  if (!active) {
    return null;
  }

  const { raw, canonicalId, worldNumber } = active;
  const spec = EXOPLANET_CATALOG[canonicalId];
  const aug = s as BridgeAugmentedState;
  const runtime = aug.livingExpansion?.exoplanetRuntime;
  const lastModifierDay =
    runtime && typeof runtime.d === 'number' && Number.isFinite(runtime.d)
      ? Math.max(0, Math.floor(runtime.d))
      : 0;
  const valorPrestigeEarned =
    runtime && typeof runtime.vp === 'number' && Number.isFinite(runtime.vp)
      ? Math.max(0, Math.floor(runtime.vp))
      : 0;

  const planetName =
    typeof raw.name === 'string' && raw.name.trim().length > 0 && !raw.name.includes('_')
      ? raw.name.trim().slice(0, 32)
      : spec.name;
  const dynastyName =
    typeof raw.dynastyName === 'string' && raw.dynastyName.trim().length > 0
      ? toPlainOffworldEnglish(raw.dynastyName, 28)
      : 'Frontier Dynasty';
  const originColonyName =
    typeof raw.originColonyName === 'string' && raw.originColonyName.trim().length > 0
      ? toPlainOffworldEnglish(raw.originColonyName, 28)
      : 'New Horizon';
  const vesselMode =
    typeof raw.vesselMode === 'string' && raw.vesselMode.trim().length > 0
      ? raw.vesselMode.trim()
      : 'modular_starship';
  const vesselLabel = resolveExoplanetVesselLabel(vesselMode);

  const cleanCount = (val: unknown): number =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0;
  const foundersCarried = cleanCount(raw.foundersCarried);
  const androidsCarried = cleanCount(raw.androidsCarried);
  const booksCarried = cleanCount(raw.booksCarried);
  const blueprintsCarried = cleanCount(raw.blueprintsCarried);

  const rawMods = raw.modifiers ?? {};
  const pickMod = (val: unknown, fallback: number): number =>
    typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  const modifiers: ExoplanetWorldModifiers = {
    richSoilMultiplier: pickMod(rawMods.richSoilMultiplier, spec.worldModifiers.richSoilMultiplier),
    mineralMultiplier: pickMod(rawMods.mineralMultiplier, spec.worldModifiers.mineralMultiplier),
    geothermalBonus: pickMod(rawMods.geothermalBonus, spec.worldModifiers.geothermalBonus),
    wildlifeDensity: pickMod(rawMods.wildlifeDensity, spec.worldModifiers.wildlifeDensity),
    threatScale: pickMod(rawMods.threatScale, spec.worldModifiers.threatScale),
    alienRuinDensity: pickMod(rawMods.alienRuinDensity, spec.worldModifiers.alienRuinDensity),
  };

  const copy = getExoplanetDailyModifierCopy(canonicalId, valorPrestigeEarned);
  const activeExoplanetBytes = getOffworldUtf8Bytes(JSON.stringify(raw));

  return {
    id: raw.id,
    canonicalId,
    name: planetName,
    tagline: spec.tagline,
    worldNumber,
    dynastyName,
    vesselMode,
    vesselLabel,
    originColonyName,
    modifiers,
    heirlooms: {
      foundersCarried,
      androidsCarried,
      booksCarried,
      blueprintsCarried,
    },
    foundersCarried,
    androidsCarried,
    booksCarried,
    blueprintsCarried,
    dailyModifierLabel: copy.label,
    dailyModifierSummary: copy.summary,
    lastModifierDay,
    valorPrestigeEarned,
    threatRating: spec.threatRating,
    activeExoplanetBytes,
  };
}

/**
 * Idempotent once-per-day deterministic modifier step for World #2+ Exoplanet colonies.
 * - STRICT HOMEWORLD ISOLATION: returns `null` immediately with ZERO work and ZERO
 *   mutation whenever `livingExpansion.activeExoplanet` is absent or `worldNumber < 2`.
 * - Exact `30Hz === 60Hz` parity via integer-day cursor (`livingExpansion.exoplanetRuntime.d`).
 * - Zero freebies and zero enemy nerfs across all 4 Exoplanets.
 */
export function stepLiveExoplanetWorldDaily(
  s: GameState
): LiveExoplanetDailyStepResult | null {
  const active = readActiveExoplanetRecordReadOnly(s);
  if (!active) {
    return null;
  }
  if (s.gameOver || s.victory || s.care?.active) {
    return null;
  }

  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const existingRuntime = aug.livingExpansion?.exoplanetRuntime;
  const lastDay =
    existingRuntime && typeof existingRuntime.d === 'number' && Number.isFinite(existingRuntime.d)
      ? Math.floor(existingRuntime.d)
      : 0;

  // O(1) per-integer-day idempotency guard (guarantees exact 30Hz === 60Hz parity)
  if (day <= lastDay) {
    return null;
  }

  const { raw, canonicalId, worldNumber } = active;
  const spec = EXOPLANET_CATALOG[canonicalId];
  const planetName =
    typeof raw.name === 'string' && raw.name.trim().length > 0 && !raw.name.includes('_')
      ? raw.name.trim().slice(0, 32)
      : spec.name;

  let cropsAccelerated = 0;
  let moodUpliftedColonists = 0;
  let forgeResearchCredited = 0;
  let forgeResearchTechId: TechId | null = null;
  let forgeResearchUnlocked = false;
  let forgeDrillBoosted = false;
  let forgeSmelterAccelerated = false;
  let forgeOrdersAdvanced = 0;
  let archonDecodeBonusDays = 0;
  let archonDecodeCompleted = false;
  let archonUnlockedBlueprintId: AlienBlueprintId | null = null;
  let crimsonTensionDelta = 0;
  let crimsonNewRaidVictories = 0;
  let crimsonValorPrestigeAwarded = 0;

  const prevObservedRaids =
    existingRuntime && typeof existingRuntime.r === 'number' && Number.isFinite(existingRuntime.r)
      ? Math.max(0, Math.floor(existingRuntime.r))
      : 0;
  let nextObservedRaids = prevObservedRaids;
  let nextValorPrestige =
    existingRuntime && typeof existingRuntime.vp === 'number' && Number.isFinite(existingRuntime.vp)
      ? Math.max(0, Math.floor(existingRuntime.vp))
      : 0;
  let dailySummary = '';
  let runtimeMarker = 'idle';

  // ── 1. Verdant Gaia-IV: Planted Crop Growth (+0.14 <= 1.0) & Gentle Mood Wonder (+1) ──
  if (canonicalId === 'verdant_gaia') {
    if (Array.isArray(s.tiles)) {
      for (let y = 0; y < s.height; y += 1) {
        const row = s.tiles[y];
        if (!Array.isArray(row)) continue;
        for (let x = 0; x < s.width; x += 1) {
          const t = row[x];
          if (
            t &&
            (t.natural === 'crop_rice' || Boolean(t.crop)) &&
            typeof t.cropGrowth === 'number' &&
            Number.isFinite(t.cropGrowth) &&
            t.cropGrowth > 0 &&
            t.cropGrowth < 1 &&
            !(t.fire && t.fire > 0)
          ) {
            t.cropGrowth = Math.min(
              1,
              Math.round((t.cropGrowth + LIVE_EXOPLANET_GAIA_CROP_BOOST) * 1000) / 1000
            );
            cropsAccelerated += 1;
          }
        }
      }
    }

    for (const p of s.pawns ?? []) {
      if (
        p.faction === 'colony' &&
        !p.dead &&
        !p.downed &&
        isAtCamp(p) &&
        p.job?.type !== 'sleep' &&
        (p.mood ?? 70) < LIVE_EXOPLANET_GAIA_MOOD_CAP
      ) {
        p.mood = Math.min(
          LIVE_EXOPLANET_GAIA_MOOD_CAP,
          Math.round((p.mood ?? 70) + LIVE_EXOPLANET_GAIA_MOOD_UPLIFT)
        );
        moodUpliftedColonists += 1;
      }
    }

    runtimeMarker = `gaia:${cropsAccelerated}:${moodUpliftedColonists}`;
    dailySummary =
      cropsAccelerated > 0
        ? `${planetName} fertile biosphere accelerated ${cropsAccelerated} planted crop ${cropsAccelerated === 1 ? 'plot' : 'plots'} (+14% growth) and lifted ${moodUpliftedColonists} awake ${moodUpliftedColonists === 1 ? 'colonist' : 'colonists'} (+1 mood wonder).`
        : `${planetName} lush atmosphere lifted ${moodUpliftedColonists} awake ${moodUpliftedColonists === 1 ? 'colonist' : 'colonists'} (+1 mood wonder); sow crop fields to harness the fertile loam.`;

    recordExoplanetThoughtAndChronicle(s, {
      day,
      aiCategory: 'economy',
      emitChronicle: false,
      title: `${planetName} Biosphere Report`,
      headline: dailySummary,
      plan: `w51-exoplanet-gaia-d${day}`,
      situation: `Day ${day} World #${worldNumber} survey tracked ${cropsAccelerated} growing crop plots across ${planetName}.`,
      decision: `Channel ${planetName} rich soil vitality into actively planted frontier plots`,
      outcome: dailySummary,
    });
  }

  // ── 2. Crystalline Forge-IX: Active Industrial Research & Powered Smelter/Drill/Forge Boost ──
  else if (canonicalId === 'crystalline_forge') {
    const power = getColonyPower(s);
    const gridPowered = power.powered && s.weather?.type !== 'solar_flare';
    const forgeCount = countOperationalExoplanetStructure(s, 'forge');
    const stonecutterCount = countOperationalExoplanetStructure(s, 'stonecutter');
    const researchBenchCount = countOperationalExoplanetStructure(s, 'research_bench');
    const electricSmelterCount = gridPowered
      ? countOperationalExoplanetStructure(s, 'electric_smelter')
      : 0;
    const machiningCount = gridPowered
      ? countOperationalExoplanetStructure(s, 'machining_table')
      : 0;
    const deepDrillCount = gridPowered ? countOperationalExoplanetStructure(s, 'deep_drill') : 0;
    const fabricationCount = gridPowered
      ? countOperationalExoplanetStructure(s, 'fabrication_bench')
      : 0;
    const xenoForgeCount = gridPowered ? countOperationalExoplanetStructure(s, 'xeno_forge') : 0;

    const activeWorkshopCount =
      forgeCount +
      stonecutterCount +
      electricSmelterCount +
      machiningCount +
      deepDrillCount +
      fabricationCount +
      xenoForgeCount;
    const hasIndustrialBase =
      activeWorkshopCount > 0 || (gridPowered && researchBenchCount > 0);

    const effectParts: string[] = [];

    if (hasIndustrialBase) {
      // A. Active steel/ore/industrial research progress boost (ONLY when explicitly active & unlocked=false)
      const activeTech = s.research?.activeTech ?? null;
      if (
        activeTech &&
        isCrystallineIndustrialTech(activeTech) &&
        !s.research.unlocked[activeTech]
      ) {
        const def = TECH_TREE.find((t) => t.id === activeTech);
        if (def) {
          const prev = Math.max(0, Number(s.research.progress[activeTech] ?? 0));
          const next = Math.min(def.cost, prev + LIVE_EXOPLANET_FORGE_RESEARCH_BONUS);
          const gained = Math.max(0, next - prev);
          if (gained > 0) {
            s.research.progress[activeTech] = next;
            forgeResearchCredited = gained;
            forgeResearchTechId = activeTech;
            if (next >= def.cost) {
              s.research.unlocked[activeTech] = true;
              forgeResearchUnlocked = true;
              if (s.research.activeTech === activeTech) {
                s.research.activeTech = null;
              }
            }
            effectParts.push(
              `+${gained} research progress toward ${def.name}${forgeResearchUnlocked ? ' (completed)' : ''}`
            );
          }
        }
      }

      // B. Powered Deep Drill accumulator acceleration (zero free ore directly spawned)
      if (deepDrillCount > 0) {
        const prevAcc =
          typeof s.deepDrillAccumulator === 'number' &&
          Number.isFinite(s.deepDrillAccumulator) &&
          s.deepDrillAccumulator >= 0
            ? s.deepDrillAccumulator
            : 0;
        const nextAcc = Math.min(
          0.95,
          Math.round((prevAcc + LIVE_EXOPLANET_FORGE_DRILL_BOOST) * 1000) / 1000
        );
        if (nextAcc > prevAcc) {
          s.deepDrillAccumulator = nextAcc;
          forgeDrillBoosted = true;
          effectParts.push('accelerated powered Deep Drill vein extraction');
        }
      }

      // C. Powered Electric Smelter thermal cycling boost (zero free steel)
      if (
        electricSmelterCount > 0 &&
        typeof s.smelterCooldownUntil === 'number' &&
        Number.isFinite(s.smelterCooldownUntil) &&
        s.smelterCooldownUntil > s.gameTime
      ) {
        const remaining = s.smelterCooldownUntil - s.gameTime;
        s.smelterCooldownUntil = Math.round((s.gameTime + remaining * 0.6) * 100) / 100;
        forgeSmelterAccelerated = true;
        effectParts.push('accelerated Electric Smelter thermal cycling');
      }

      // D. Operational Forge queued metalworking order progress boost (zero free items)
      if (forgeCount > 0 && Array.isArray(s.productionQueue?.orders)) {
        for (const order of s.productionQueue.orders) {
          if (
            order &&
            (order.product === 'tools' || order.product === 'picks') &&
            typeof order.work === 'number' &&
            Number.isFinite(order.work) &&
            order.work >= 0 &&
            order.work < 4.75
          ) {
            order.work = Math.min(
              4.75,
              Math.round((order.work + LIVE_EXOPLANET_FORGE_ORDER_BOOST) * 100) / 100
            );
            forgeOrdersAdvanced += 1;
            effectParts.push('advanced queued Forge metalwork');
            break;
          }
        }
      }
    }

    runtimeMarker = `forge:${forgeResearchCredited}:${forgeDrillBoosted ? 1 : 0}:${forgeSmelterAccelerated ? 1 : 0}:${forgeOrdersAdvanced}`;
    if (effectParts.length > 0) {
      dailySummary = `${planetName} crystalline vein resonance ${effectParts.join(', ')} across active colony workshops.`;
    } else if (hasIndustrialBase) {
      dailySummary = `${planetName} crystalline ore veins resonated beneath operational workshops; assign metallurgy research or powered smelting to harness the surge.`;
    } else {
      dailySummary = `${planetName} mineral seams lie dormant until real workshops and grid power come online (zero unworked bonus).`;
    }

    recordExoplanetThoughtAndChronicle(s, {
      day,
      aiCategory: forgeResearchCredited > 0 ? 'research' : 'economy',
      emitChronicle: hasIndustrialBase,
      newsCategory: 'ring',
      title: `Crystalline Vein Resonance: ${planetName}`,
      headline: dailySummary,
      plan: `w51-exoplanet-forge-d${day}`,
      situation: `Day ${day} World #${worldNumber} industrial sensors monitored crystalline ore veins on ${planetName}.`,
      decision: hasIndustrialBase
        ? `Route crystalline geothermal resonance through active workshops on ${planetName}`
        : `Stand by until powered workshops are built on ${planetName}`,
      outcome: dailySummary,
    });
  }

  // ── 3. Archon Prime: +25% Daily Xeno-Decoding Progress (ONLY When Active Project Exists) ──
  else if (canonicalId === 'archon_relic_world') {
    const alienPersisted = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension;
    const alienSt = decodeCompactAlienAscensionFromSave(alienPersisted);
    const lab = resolveColonyResearchLabAndScientist(s);
    const alienMods = alienSt ? getAlienAscensionModifiers(alienSt, 'spacer') : null;
    const labOnline =
      lab.hasResearchLab &&
      (lab.labPowered || Boolean(alienMods && alienMods.cleanPowerWatts > 0));

    if (alienSt && alienSt.activeDecoding && labOnline) {
      const targetId = alienSt.activeDecoding.blueprintId;
      const def = ALIEN_BLUEPRINT_CATALOG[targetId];
      const scientistName = toPlainOffworldEnglish(alienSt.activeDecoding.scientistName, 24);
      const prevProgress = alienSt.activeDecoding.progressDays;
      const nextProgress = Math.min(
        alienSt.activeDecoding.durationDays,
        Math.round((prevProgress + LIVE_EXOPLANET_ARCHON_DECODE_BONUS_DAYS) * 100) / 100
      );
      archonDecodeBonusDays = Math.max(0, Math.round((nextProgress - prevProgress) * 100) / 100);

      if (archonDecodeBonusDays > 0) {
        alienSt.activeDecoding.progressDays = nextProgress;
        if (nextProgress >= alienSt.activeDecoding.durationDays) {
          if (!alienSt.unlockedTechs.includes(targetId)) {
            alienSt.unlockedTechs.push(targetId);
          }
          const unlockLine = `Day ${day}: Ancient monolith signal on ${planetName} helped ${scientistName} finish decoding ${def.name}!`;
          alienSt.chronicle.push({ day, kind: 'unlocked', text: unlockLine });
          if (alienSt.chronicle.length > 24) {
            alienSt.chronicle.splice(0, alienSt.chronicle.length - 24);
          }
          alienSt.activeDecoding = null;
          archonDecodeCompleted = true;
          archonUnlockedBlueprintId = targetId;
          dailySummary = unlockLine;
        } else {
          const pct = Math.min(
            99,
            Math.round((nextProgress / Math.max(1, alienSt.activeDecoding.durationDays)) * 100)
          );
          dailySummary = `Ancient Archon monolith signal on ${planetName} accelerated ${scientistName} on ${def.name} by +25% daily decode progress (${nextProgress.toFixed(2)} of ${alienSt.activeDecoding.durationDays} days, ${pct}% complete).`;
        }
        setLiveAlienAscensionState(s, alienSt);
      }
    }

    if (!dailySummary) {
      dailySummary =
        alienSt && alienSt.activeDecoding
          ? `Ancient Archon monolith signal pulsed across ${planetName}, awaiting a powered research lab to accelerate active decoding.`
          : `Ancient Archon monolith signal hummed across ${planetName} ruins; start a Xeno-Decoding project in a powered lab to gain +25% daily decode speed.`;
    }

    runtimeMarker = `archon:${Math.round(archonDecodeBonusDays * 100)}:${archonDecodeCompleted ? 1 : 0}`;
    recordExoplanetThoughtAndChronicle(s, {
      day,
      aiCategory: 'research',
      emitChronicle: archonDecodeCompleted,
      newsCategory: 'ring',
      title: archonDecodeCompleted
        ? `Archon Monolith Breakthrough: ${planetName}`
        : `Archon Monolith Signal: ${planetName}`,
      headline: dailySummary,
      plan: `w51-exoplanet-archon-d${day}`,
      situation: `Day ${day} World #${worldNumber} xeno-sensors logged ancient Archon monolith transmissions on ${planetName}.`,
      decision:
        archonDecodeBonusDays > 0
          ? `Sync active Xeno-Decoding optics with the ${planetName} monolith signal (+25% daily progress)`
          : `Record passive Archon monolith telemetry on ${planetName} without fabricating unresearched blueprints`,
      outcome: dailySummary,
    });
  }

  // ── 4. Crimson Frontier: Heightened Raid Tension & Real Raid-Victory Valor Prestige ──
  else if (canonicalId === 'crimson_frontier') {
    if (!s.directorState) {
      s.directorState = {
        directorId: s.directorId ?? 'vera',
        tension: 12,
        lastThreatAt: 0,
        lastGoodAt: 0,
        raidMemory: { lastFailedAtTrap: false, lastFailedAtTurret: false, raidsCount: 0 },
      };
    }
    const prevTension = Number.isFinite(s.directorState.tension) ? s.directorState.tension : 12;
    const nextTension = Math.min(
      LIVE_EXOPLANET_CRIMSON_TENSION_CAP,
      Math.max(0, Math.round(prevTension + LIVE_EXOPLANET_CRIMSON_TENSION_STEP))
    );
    crimsonTensionDelta = Math.max(0, nextTension - Math.round(prevTension));
    s.directorState.tension = nextTension;

    const currentRaidsDefeated = Math.max(0, Math.floor(s.raidsDefeated ?? 0));
    crimsonNewRaidVictories = Math.max(0, currentRaidsDefeated - prevObservedRaids);
    nextObservedRaids = Math.max(prevObservedRaids, currentRaidsDefeated);

    if (crimsonNewRaidVictories > 0) {
      crimsonValorPrestigeAwarded =
        crimsonNewRaidVictories * LIVE_EXOPLANET_CRIMSON_VALOR_PER_RAID;
      nextValorPrestige += crimsonValorPrestigeAwarded;

      const persistedOffworld = aug.livingExpansion?.offworld ?? aug.wave50Offworld;
      const decodedOffworld = decodeCompactOffworldFromSave(persistedOffworld);
      if (decodedOffworld) {
        decodedOffworld.totalLegacyPrestige =
          Math.max(0, Math.floor(decodedOffworld.totalLegacyPrestige)) +
          crimsonValorPrestigeAwarded;
        setLiveOffworldMigrationState(s, decodedOffworld);
      }
    }

    runtimeMarker = `crimson:${crimsonTensionDelta}:${nextValorPrestige}`;
    dailySummary =
      crimsonValorPrestigeAwarded > 0
        ? `${planetName} recorded ${crimsonNewRaidVictories} hard-won raid ${crimsonNewRaidVictories === 1 ? 'victory' : 'victories'} (+${crimsonValorPrestigeAwarded} Valor Prestige; ${nextValorPrestige} total) as frontier warband pressure rose to tension ${nextTension}.`
        : `${planetName} orbital storms and hostile warbands raised frontier threat pressure to tension ${nextTension} (full-strength raiders; hold the perimeter to earn Valor Prestige).`;

    recordExoplanetThoughtAndChronicle(s, {
      day,
      aiCategory: 'defense',
      emitChronicle: crimsonValorPrestigeAwarded > 0,
      newsCategory: 'ring',
      title:
        crimsonValorPrestigeAwarded > 0
          ? `Crimson Frontier Valor: +${crimsonValorPrestigeAwarded} Prestige`
          : `Crimson Frontier Threat Watch`,
      headline: dailySummary,
      plan: `w51-exoplanet-crimson-d${day}`,
      situation: `Day ${day} World #${worldNumber} perimeter radar tracked heightened hostile warband movements across ${planetName}.`,
      decision:
        crimsonValorPrestigeAwarded > 0
          ? `Archive +${crimsonValorPrestigeAwarded} Valor Prestige for surviving ${planetName} raids at full difficulty`
          : `Maintain hardened perimeter readiness under rising ${planetName} threat pressure`,
      outcome: dailySummary,
    });
  }

  const exp = ensureLivingExpansionStorage(s);
  exp.exoplanetRuntime = {
    v: LIVE_EXOPLANET_SAVE_VERSION,
    d: day,
    r: nextObservedRaids,
    vp: nextValorPrestige,
    m: runtimeMarker.slice(0, 28),
  };

  return {
    day,
    id: raw.id,
    canonicalId,
    planetName,
    worldNumber,
    cropsAccelerated,
    moodUpliftedColonists,
    forgeResearchCredited,
    forgeResearchTechId,
    forgeResearchUnlocked,
    forgeDrillBoosted,
    forgeSmelterAccelerated,
    forgeOrdersAdvanced,
    archonDecodeBonusDays,
    archonDecodeCompleted,
    archonUnlockedBlueprintId,
    crimsonTensionDelta,
    crimsonNewRaidVictories,
    crimsonValorPrestigeAwarded,
    totalValorPrestigeEarned: nextValorPrestige,
    dailySummary,
    activeExoplanetBytes: getOffworldUtf8Bytes(JSON.stringify(raw)),
  };
}

// ============================================================================
// Wave 53 Track 1 — Live Living Town Festivals / Colonist Memoirs & Rival
// Empire Geopolitics Runtime Bridge
//
// Strictly untouched on Day 1-7 (townMemoirs unlocks Day 8+; rivalGeopolitics
// unlocks Day 14+). Respects Suite 61 s.care.active silence, exact 30Hz === 60Hz
// deterministic parity, zero non-seeded randomness, zero freebies, zero enemy
// nerfs, 100% plain-English Chronicle/worldNews/AI Mind prose, and compact
// { v: 1, d, p } save envelopes (< 1.4 KB normal / < 2.0 KB max).
// CRITICAL ESM RULE: All top-level constants use literal numbers ONLY (never
// imported constants) to guarantee zero Rollup circular TDZ issues.
// ============================================================================

export const LIVE_TOWN_MEMOIRS_START_DAY = 8;
export const LIVE_TOWN_MEMOIRS_SAVE_VERSION = 1;
export const LIVE_TOWN_MEMOIRS_MAX_SAVE_BYTES = 1380;
export const LIVE_TOWN_MEMOIRS_HARD_MAX_BYTES = 2000;
export const LIVE_TOWN_FESTIVAL_MOOD_CAP = 96;
export const LIVE_TOWN_FESTIVAL_AURA_MAX_STEP = 6;

export const LIVE_RIVAL_GEOPOLITICS_START_DAY = 14;
export const LIVE_RIVAL_GEOPOLITICS_SAVE_VERSION = 1;
export const LIVE_RIVAL_GEOPOLITICS_MAX_SAVE_BYTES = 1380;
export const LIVE_RIVAL_GEOPOLITICS_HARD_MAX_BYTES = 2000;
export const LIVE_CRUSADE_TENSION_CAP = 95;

export interface CompactLiveTownMemoirsSave {
  v: 1;
  /** Last integer day evaluated by the live living-town festivals & memoirs bridge. */
  d: number;
  /** Compact serialized LivingTownMemoirsState payload object (strictly < 1.4 KB normal / < 2.0 KB max). */
  p: Record<string, unknown>;
}

export interface CompactLiveRivalGeopoliticsSave {
  v: 1;
  /** Last integer day evaluated by the live rival empire geopolitics bridge. */
  d: number;
  /** Compact serialized RivalGeopoliticsState payload object (strictly < 1.4 KB normal / < 2.0 KB max). */
  p: Record<string, unknown>;
}

export interface LiveHostTownFestivalOptions {
  honorees?: readonly string[];
  inviteNeighbors?: boolean;
  invitedNeighborName?: string;
}

export interface LiveHostTownFestivalResult extends HostTownFestivalResult {
  moraleUpliftedColonists: number;
  saveBytes: number;
}

export interface LiveTownMemoirsStepResult {
  day: number;
  initializedNow: boolean;
  season: TownSeasonType;
  seasonLabel: string;
  activeFestival: ActiveTownFestival | null;
  concludedFestival: ActiveTownFestival | null;
  activeMoraleCapBonus: number;
  moraleUpliftedColonists: number;
  newMemoirChaptersRecorded: number;
  newMemorialsInscribed: number;
  recordedKinds: MemoirMilestoneKind[];
  livingMemoirCount: number;
  memorialEpitaphCount: number;
  saveBytes: number;
}

export interface LiveTownMemoirsSnapshot {
  initialized: boolean;
  unlocked: boolean;
  unlockDay: number;
  day: number;
  lastEvaluatedDay: number;
  season: TownSeasonType;
  seasonLabel: string;
  year: number;
  dayInSeason: number;
  activeFestival: ActiveTownFestival | null;
  seasonalFestivalReady: boolean;
  recommendedSeasonalFestivalId: SeasonalFestivalId | null;
  recommendedSeasonalFestivalName: string | null;
  totalFestivalsHosted: number;
  seasonalFestivalsHosted: number;
  milestoneCeremoniesHosted: number;
  averageAttendanceRate: number;
  lastFestivalDay: number;
  lastFestivalId: TownFestivalId | null;
  lastFestivalName: string | null;
  activeMoraleCapBonus: number;
  livingMemoirs: ColonistBiographyView[];
  memorialHall: MemorialHallEpitaph[];
  livingMemoirCount: number;
  memorialEpitaphCount: number;
  totalLivingChapters: number;
  festivalAvailability: Record<TownFestivalId, FestivalPreflightCheck>;
  recentChronicle: string[];
  chronicleDigest: string;
  aiMindDigest: string;
  summary: LivingTownMemoirsSummary;
  saveBytes: number;
}

export interface LiveRivalGeopoliticsActionResult extends GeopoliticsActionResult {
  saveBytes: number;
  tensionAfter: number;
}

export interface LiveRivalGeopoliticsStepResult {
  day: number;
  initializedNow: boolean;
  skipped: boolean;
  colonyPowerScore: number;
  coalitionThreat: number;
  counterCoalitionDeterrence: number;
  events: GeopoliticsDailyEvent[];
  newMissionaries: IdeoligionMissionaryWave[];
  newUltimatums: CrusadeUltimatum[];
  triggeredRaids: ActiveCrusadeRaidAlert[];
  worldNewsPublished: number;
  tensionAfter: number;
  saveBytes: number;
}

export interface LiveRivalGeopoliticsSnapshot {
  initialized: boolean;
  unlocked: boolean;
  unlockDay: number;
  day: number;
  lastEvaluatedDay: number;
  empires: readonly RivalEmpireSummaryCard[];
  blocs: readonly GeopoliticalBlocSummary[];
  activeUltimatums: readonly (CrusadeUltimatum & { readonly daysRemaining: number })[];
  activeMissionaries: readonly (IdeoligionMissionaryWave & { readonly daysRemaining: number })[];
  activeRaidAlerts: readonly ActiveCrusadeRaidAlert[];
  raidAlertActive: boolean;
  debateActive: boolean;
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
  totalCrusadeRaidsRepelled: number;
  availableBooks: number;
  headline: string;
  aiMindDigest: string;
  chronicleDigest: string;
  recentChronicle: readonly string[];
  summary: RivalGeopoliticsSummary;
  saveBytes: number;
}

function toPlainWave53English(text: string, maxLen = 180): string {
  const deSnaked = String(text ?? '').replace(
    /\b([a-z][a-z0-9]*)_([a-z0-9_]+)\b/g,
    (_m, head: string, tail: string) => `${head} ${tail.replace(/_/g, ' ')}`
  );
  return sanitizePlainLabel(deSnaked.replace(/_/g, ' '), maxLen);
}

function getWave53Utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

function deriveTownMemoirsSeed(s: GameState): number {
  return ((deriveWorldSeed(s) ^ 0x53a1c72b) >>> 0) || 5301;
}

function deriveRivalGeopoliticsSeed(s: GameState): number {
  return ((deriveWorldSeed(s) ^ 0x53b4e91f) >>> 0) || 5302;
}

function resolveLiveTownSeason(s: GameState): TownSeasonType {
  if (
    s.season === 'spring' ||
    s.season === 'summer' ||
    s.season === 'autumn' ||
    s.season === 'winter'
  ) {
    return s.season;
  }
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const idx = Math.floor((day - 1) / 3) % 4;
  return (['spring', 'summer', 'autumn', 'winter'] as const)[idx];
}

function pushWave53WorldNews(s: GameState, rawLine: string): boolean {
  const clean = toPlainWave53English(rawLine, 148);
  if (!clean) return false;
  if (!Array.isArray(s.worldNews)) {
    s.worldNews = [];
  }
  if (s.worldNews[0] === clean || s.worldNews.includes(clean)) {
    return false;
  }
  s.worldNews.unshift(clean);
  if (s.worldNews.length > 8) {
    s.worldNews.length = 8;
  }
  return true;
}

function applyBoundedAwakeColonyMoodDelta(
  s: GameState,
  delta: number,
  cap = LIVE_TOWN_FESTIVAL_MOOD_CAP
): number {
  const cleanDelta = Math.trunc(delta);
  if (cleanDelta === 0) return 0;
  let affected = 0;
  for (const p of s.pawns ?? []) {
    if (p.faction !== 'colony' || p.dead || p.downed || p.job?.type === 'sleep') continue;
    const current = Number.isFinite(p.mood) ? p.mood : 70;
    if (cleanDelta > 0) {
      if (current >= cap) continue;
      const next = Math.min(cap, Math.round(current + cleanDelta));
      if (next > current) {
        p.mood = next;
        affected += 1;
      }
    } else {
      const next = Math.max(18, Math.round(current + cleanDelta));
      if (next !== current) {
        p.mood = next;
        affected += 1;
      }
    }
  }
  return affected;
}

function applyBoundedColonyFaithDelta(s: GameState, faithDelta: number): void {
  const delta = Math.trunc(faithDelta);
  if (delta === 0) return;
  const aug = s as BridgeAugmentedState;
  const ideoligion = aug.livingExpansion?.ideoligion;
  if (!ideoligion || typeof ideoligion !== 'object') return;
  if (ideoligion.matriarch && typeof ideoligion.matriarch.standing === 'number') {
    ideoligion.matriarch.standing = Math.max(
      0,
      Math.min(100, Math.round(ideoligion.matriarch.standing + delta))
    );
  }
}

// ----------------------------------------------------------------------------
// Part A — Living Town Festivals & Colonist Life-Story Memoirs (Day 8+ Lazy)
// ----------------------------------------------------------------------------

function encodeCompactTownMemoirsForSave(
  core: LivingTownMemoirsState,
  evalDay: number,
  aggressivePrune = false
): CompactLiveTownMemoirsSave {
  const maxChronicle = aggressivePrune ? 1 : 2;
  const maxLiving = aggressivePrune ? 10 : 14;
  const maxMemorial = aggressivePrune ? 6 : 10;
  const maxChapters = aggressivePrune ? 3 : 5;
  const byteLimit = aggressivePrune ? 1180 : LIVE_TOWN_MEMOIRS_MAX_SAVE_BYTES;

  const trimmed: LivingTownMemoirsState = {
    ...core,
    livingMemoirs: core.livingMemoirs.slice(0, maxLiving).map((m) => ({
      ...m,
      colonistName: toPlainWave53English(m.colonistName, 22),
      chapters: m.chapters.slice(0, maxChapters).map((ch) => ({
        ...ch,
        detail: toPlainWave53English(ch.detail, aggressivePrune ? 32 : 48),
      })),
    })),
    memorialHall: core.memorialHall.slice(0, maxMemorial).map((m) => ({
      ...m,
      colonistName: toPlainWave53English(m.colonistName, 22),
      epitaph: toPlainWave53English(m.epitaph, aggressivePrune ? 40 : 56),
    })),
    chronicle: core.chronicle.slice(-maxChronicle).map((entry) => ({
      day: entry.day,
      kind: entry.kind,
      text: toPlainWave53English(entry.text, aggressivePrune ? 60 : 78),
    })),
  };

  const payloadObj = JSON.parse(serializeLivingTownMemoirs(trimmed)) as Record<string, unknown>;
  const wrapped: CompactLiveTownMemoirsSave = {
    v: LIVE_TOWN_MEMOIRS_SAVE_VERSION,
    d: Math.max(1, Math.floor(evalDay)),
    p: payloadObj,
  };

  let bytes = getWave53Utf8Bytes(JSON.stringify(wrapped));
  if (bytes >= byteLimit && Array.isArray(payloadObj.ch)) {
    while (bytes >= byteLimit && payloadObj.ch.length > 0) {
      payloadObj.ch.shift();
      bytes = getWave53Utf8Bytes(JSON.stringify(wrapped));
    }
  }
  if (bytes >= byteLimit && Array.isArray(payloadObj.lm)) {
    for (const maxLen of [24, 12, 0]) {
      for (const row of payloadObj.lm) {
        if (Array.isArray(row) && Array.isArray(row[5])) {
          for (const ch of row[5]) {
            if (Array.isArray(ch) && typeof ch[2] === 'string' && ch[2].length > maxLen) {
              ch[2] = maxLen === 0 ? '' : ch[2].slice(0, maxLen).trim();
            }
          }
        }
      }
      bytes = getWave53Utf8Bytes(JSON.stringify(wrapped));
      if (bytes < byteLimit) break;
    }
  }
  if (bytes >= byteLimit && Array.isArray(payloadObj.mh)) {
    for (const maxLen of [36, 18, 0]) {
      for (const row of payloadObj.mh) {
        if (Array.isArray(row) && typeof row[6] === 'string' && row[6].length > maxLen) {
          row[6] = maxLen === 0 ? '' : row[6].slice(0, maxLen).trim();
        }
      }
      bytes = getWave53Utf8Bytes(JSON.stringify(wrapped));
      if (bytes < byteLimit) break;
    }
  }
  if (bytes >= byteLimit && Array.isArray(payloadObj.lm)) {
    for (const cap of [3, 2, 1]) {
      for (const row of payloadObj.lm) {
        if (Array.isArray(row) && Array.isArray(row[5])) {
          const chList = row[5] as unknown[];
          while (chList.length > cap) {
            const firstKind = Array.isArray(chList[0]) ? Number(chList[0][0]) : -1;
            if (chList.length >= 2 && (firstKind === 0 || firstKind === 1)) {
              chList.splice(1, 1);
            } else {
              chList.shift();
            }
          }
        }
      }
      bytes = getWave53Utf8Bytes(JSON.stringify(wrapped));
      if (bytes < byteLimit) break;
    }
  }
  if (bytes >= byteLimit && Array.isArray(payloadObj.mh)) {
    while (bytes >= byteLimit && payloadObj.mh.length > 0) {
      payloadObj.mh.shift();
      bytes = getWave53Utf8Bytes(JSON.stringify(wrapped));
    }
  }
  if (bytes >= byteLimit && Array.isArray(payloadObj.lm)) {
    while (bytes >= byteLimit && payloadObj.lm.length > 0) {
      payloadObj.lm.shift();
      bytes = getWave53Utf8Bytes(JSON.stringify(wrapped));
    }
  }

  return wrapped;
}

function decodeCompactTownMemoirsFromSave(
  saved: CompactLiveTownMemoirsSave | unknown | undefined
): LivingTownMemoirsState | null {
  if (!saved) return null;
  try {
    if (typeof saved === 'string') {
      return saved.trim().startsWith('{') ? deserializeLivingTownMemoirs(saved) : null;
    }
    if (typeof saved !== 'object' || Array.isArray(saved)) return null;
    const obj = saved as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      const rawStr = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
      return deserializeLivingTownMemoirs(rawStr);
    }
    if (Array.isArray(obj.st) && (Array.isArray(obj.lm) || Array.isArray(obj.mh))) {
      return deserializeLivingTownMemoirs(JSON.stringify(obj));
    }
    if (Array.isArray(obj.livingMemoirs) && Array.isArray(obj.memorialHall)) {
      return deserializeLivingTownMemoirs(
        serializeLivingTownMemoirs(obj as unknown as LivingTownMemoirsState)
      );
    }
    return null;
  } catch {
    return null;
  }
}

function getPersistedTownMemoirsDay(
  saved: CompactLiveTownMemoirsSave | unknown | undefined,
  decoded: LivingTownMemoirsState | null
): number {
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    const d = (saved as { d?: unknown }).d;
    if (typeof d === 'number' && Number.isFinite(d) && d >= 1) {
      return Math.floor(d);
    }
  }
  return decoded ? decoded.day : 0;
}

function setLiveTownMemoirsState(
  s: GameState,
  core: LivingTownMemoirsState,
  evalDay: number
): CompactLiveTownMemoirsSave {
  const compact = encodeCompactTownMemoirsForSave(core, evalDay, false);
  const exp = ensureLivingExpansionStorage(s);
  exp.townMemoirs = compact;
  return compact;
}

function readLiveTownFestivalSupplyPool(s: GameState): TownFestivalSupplyPool {
  return createTownFestivalSupplyPool({
    meal: s.resources?.meal ?? 0,
    wood: s.resources?.wood ?? 0,
    silver: s.resources?.silver ?? 0,
  });
}

function applyLiveTownFestivalSupplyDeltaAtomic(
  s: GameState,
  before: TownFestivalSupplyPool,
  after: TownFestivalSupplyPool
): boolean {
  const mealSpent = Math.max(0, Math.trunc(before.meal - after.meal));
  const woodSpent = Math.max(0, Math.trunc(before.wood - after.wood));
  const silverSpent = Math.max(0, Math.trunc(before.silver - after.silver));
  const curMeal = Number.isFinite(s.resources?.meal) ? s.resources.meal : 0;
  const curWood = Number.isFinite(s.resources?.wood) ? s.resources.wood : 0;
  const curSilver = Number.isFinite(s.resources?.silver) ? s.resources.silver : 0;

  if (curMeal < mealSpent || curWood < woodSpent || curSilver < silverSpent) {
    return false;
  }
  s.resources.meal = Math.max(0, Math.floor(curMeal - mealSpent));
  s.resources.wood = Math.max(0, Math.floor(curWood - woodSpent));
  s.resources.silver = Math.max(0, Math.floor(curSilver - silverSpent));
  return true;
}

function formatPlainTownFestivalCost(cost: Readonly<{ meal: number; wood: number; silver: number }>): string {
  const parts: string[] = [];
  if (cost.meal > 0) parts.push(`${cost.meal} ${TOWN_FESTIVAL_RESOURCE_LABELS.meal}`);
  if (cost.wood > 0) parts.push(`${cost.wood} ${TOWN_FESTIVAL_RESOURCE_LABELS.wood}`);
  if (cost.silver > 0) parts.push(`${cost.silver} ${TOWN_FESTIVAL_RESOURCE_LABELS.silver}`);
  return parts.length > 0 ? parts.join(', ') : 'no supplies';
}

function recordTownMemoirsThoughtAndChronicle(
  s: GameState,
  opts: {
    day: number;
    aiCategory: AiThoughtCategory;
    emitChronicle: boolean;
    newsCategory?: NewsCategory;
    title: string;
    headline: string;
    plan: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(opts.day));
  const hour = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 12)));
  const mayor = resolveCurrentMayor(s);
  const leaderName = toPlainWave53English(mayor.name ?? 'Colony Steward', 24);
  const cleanTitle = toPlainWave53English(opts.title, 96);
  const cleanHeadline = toPlainWave53English(opts.headline, 188);
  const cleanSituation = toPlainWave53English(opts.situation, 168);
  const cleanDecision = toPlainWave53English(opts.decision, 128);
  const cleanOutcome = toPlainWave53English(opts.outcome, 168);

  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: 'town-cultural-steward',
    actorName: 'Town Cultural Steward AI',
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: cleanSituation,
    optionsConsidered: [
      { label: cleanDecision, score: 94, chosen: true },
      {
        label: 'Defer town celebrations and chronicle recording until reserves climb further',
        score: 28,
        rejectedReason: 'Preserving living memoirs and timely seasonal feasts strengthens frontier resilience',
      },
    ],
    decision: cleanDecision,
    actionTaken: cleanHeadline,
    outcome: cleanOutcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: 'town-cultural-steward',
    speakerName: 'Town Cultural Steward AI',
    speakerRole: 'Town Chronicler AI',
    targetName: leaderName,
    intent: 'report',
    message: cleanHeadline,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);

  if (opts.emitChronicle) {
    announceWave32Chronicle(
      s,
      cleanTitle,
      cleanHeadline,
      opts.newsCategory ?? 'house',
      opts.plan
    );
  }
}

function normalizeMemoirColonistId(rawId: string, fallbackName: string): string {
  const cleaned = String(rawId ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 20);
  if (cleaned) return cleaned;
  const slug = String(fallbackName ?? 'settler')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 18);
  return slug || 'settler';
}

function syncLiveColonistMemoirs(
  s: GameState,
  core: LivingTownMemoirsState,
  day: number
): {
  chaptersRecorded: number;
  memorialsInscribed: number;
  recordedKinds: MemoirMilestoneKind[];
  notableHighlights: Array<{ kind: MemoirMilestoneKind; colonistName: string; entry: string }>;
} {
  const aug = s as BridgeAugmentedState;
  const colonyName = toPlainWave53English(s.colonyName || 'New Horizon', 24);
  let chaptersRecorded = 0;
  let memorialsInscribed = 0;
  const recordedKinds: MemoirMilestoneKind[] = [];
  const notableHighlights: Array<{
    kind: MemoirMilestoneKind;
    colonistName: string;
    entry: string;
  }> = [];

  const isMemorialized = (id: string): boolean =>
    core.memorialHall.some((m) => m.colonistId === id);
  const findLiving = (id: string) =>
    core.livingMemoirs.find((m) => m.colonistId === id);
  const hasChapterKind = (
    id: string,
    kind: Exclude<MemoirMilestoneKind, 'memorial_epitaph'>
  ): boolean => {
    const rec = findLiving(id);
    return Boolean(rec && rec.chapters.some((ch) => ch.kind === kind));
  };

  // 1. Fallen colonists -> Memorial Hall epitaphs from state.memorials (run FIRST so fallen never re-enter livingMemoirs)
  for (const mem of s.memorials ?? []) {
    if (!mem || !mem.name) continue;
    const cleanId = normalizeMemoirColonistId(mem.id, mem.name);
    if (isMemorialized(cleanId)) continue;
    const cleanName = toPlainWave53English(mem.name, 24);
    const causeClean = mem.causeOfDeath ? toPlainWave53English(mem.causeOfDeath, 48) : '';
    const detailRaw =
      mem.epitaph && mem.epitaph.trim().length > 0
        ? toPlainWave53English(mem.epitaph, 64)
        : causeClean
          ? `Remembered with honor after falling to ${causeClean}.`
          : `Remembered in the Memorial Hall for steadfast frontier service.`;
    const honoredDay = Math.max(1, Math.floor(mem.diedDay || day));
    const res = recordColonistMemoirMilestone(
      core,
      cleanId,
      cleanName,
      'memorial_epitaph',
      detailRaw,
      honoredDay
    );
    if (res.ok && !res.duplicate && res.recordedIn === 'memorial_hall') {
      memorialsInscribed += 1;
      recordedKinds.push('memorial_epitaph');
      if (res.chronicleEntry) {
        notableHighlights.push({
          kind: 'memorial_epitaph',
          colonistName: cleanName,
          entry: res.chronicleEntry,
        });
      }
    }
  }

  // Also memorialize any colonist already tracked in livingMemoirs who is now dead without a state.memorials record
  for (const p of s.pawns ?? []) {
    if (p.faction !== 'colony' || !p.dead) continue;
    const cleanId = normalizeMemoirColonistId(p.id, p.name);
    if (isMemorialized(cleanId) || !findLiving(cleanId)) continue;
    const cleanName = toPlainWave53English(p.name, 24);
    const res = recordColonistMemoirMilestone(
      core,
      cleanId,
      cleanName,
      'memorial_epitaph',
      `Laid to rest with honor after faithful service to ${colonyName}.`,
      day
    );
    if (res.ok && !res.duplicate && res.recordedIn === 'memorial_hall') {
      memorialsInscribed += 1;
      recordedKinds.push('memorial_epitaph');
      if (res.chronicleEntry) {
        notableHighlights.push({
          kind: 'memorial_epitaph',
          colonistName: cleanName,
          entry: res.chronicleEntry,
        });
      }
    }
  }

  const dynastyRaw = aug.livingExpansion?.dynastyInnov ?? aug.wave43DynastyInnov;
  const dynastyChildren = Array.isArray(dynastyRaw?.c) ? dynastyRaw.c : [];
  const dynastyMarriages = Array.isArray(dynastyRaw?.m) ? dynastyRaw.m : [];
  const childByPawnId = new Map<string, CompactDynastyChildEntry>();
  for (const child of dynastyChildren) {
    if (child?.id) childByPawnId.set(normalizeMemoirColonistId(child.id, child.n), child);
    if (child?.ap) childByPawnId.set(normalizeMemoirColonistId(child.ap, child.n), child);
  }

  const livingPawns = (s.pawns ?? [])
    .filter((p) => p.faction === 'colony' && !p.dead)
    .sort((a, b) => a.id.localeCompare(b.id));
  const pawnById = new Map<string, Pawn>();
  for (const p of livingPawns) {
    pawnById.set(normalizeMemoirColonistId(p.id, p.name), p);
  }

  // 2. Arrival / Birth chapters for living colonists and un-graduated dynasty children
  for (const p of livingPawns) {
    const cleanId = normalizeMemoirColonistId(p.id, p.name);
    if (isMemorialized(cleanId)) continue;
    if (hasChapterKind(cleanId, 'arrival') || hasChapterKind(cleanId, 'birth')) continue;

    const cleanName = toPlainWave53English(p.name, 24);
    const matchedChild = childByPawnId.get(cleanId);
    const backstoryLower = String(p.backstory ?? '').toLowerCase();
    const isColonyBorn =
      Boolean(matchedChild) ||
      backstoryLower.includes('colony-born') ||
      backstoryLower.includes('born in') ||
      (Boolean(p.isYouth) && (p.lifeStats?.joinedDay ?? 1) > 1);

    const originKind: 'arrival' | 'birth' = isColonyBorn ? 'birth' : 'arrival';
    const originDay = Math.max(
      1,
      Math.floor(matchedChild?.bd ?? p.lifeStats?.joinedDay ?? 1)
    );
    const detail = matchedChild
      ? `Born in ${colonyName} to ${toPlainWave53English(matchedChild.pa, 18)} and ${toPlainWave53English(matchedChild.pb, 18)}.`
      : originKind === 'birth'
        ? `Born under the roofs of ${colonyName} as a new frontier generation.`
        : `Arrived to help build ${colonyName} on the frontier.`;

    const res = recordColonistMemoirMilestone(core, cleanId, cleanName, originKind, detail, originDay);
    if (res.ok && !res.duplicate && res.recordedIn === 'living_memoir') {
      chaptersRecorded += 1;
      recordedKinds.push(originKind);
    }
  }

  for (const child of dynastyChildren) {
    if (!child || !child.id || !child.n || child.ap) continue;
    const cleanId = normalizeMemoirColonistId(child.id, child.n);
    if (isMemorialized(cleanId) || pawnById.has(cleanId)) continue;
    if (hasChapterKind(cleanId, 'birth')) continue;
    const cleanName = toPlainWave53English(child.n, 24);
    const res = recordColonistMemoirMilestone(
      core,
      cleanId,
      cleanName,
      'birth',
      `Born in ${colonyName} to ${toPlainWave53English(child.pa, 18)} and ${toPlainWave53English(child.pb, 18)}.`,
      Math.max(1, Math.floor(child.bd || day))
    );
    if (res.ok && !res.duplicate && res.recordedIn === 'living_memoir') {
      chaptersRecorded += 1;
      recordedKinds.push('birth');
    }
  }

  // 3. Marriage chapters (from Wave 43 Dynasty marriages & live state.relationships spouse edges)
  for (const m of dynastyMarriages) {
    if (!m || !m.a || !m.b) continue;
    const idA = normalizeMemoirColonistId(m.a, m.an);
    const idB = normalizeMemoirColonistId(m.b, m.bn);
    const nameA = toPlainWave53English(m.an || pawnById.get(idA)?.name || 'Settler', 24);
    const nameB = toPlainWave53English(m.bn || pawnById.get(idB)?.name || 'Settler', 24);
    const house = toPlainWave53English(m.h || colonyName, 24);
    const wedDay = Math.max(1, Math.floor(m.d || day));

    const pairs: Array<[string, string, string]> = [
      [idA, nameA, nameB],
      [idB, nameB, nameA],
    ];
    for (const [cid, cname, spouseName] of pairs) {
      if (isMemorialized(cid) || hasChapterKind(cid, 'marriage')) continue;
      const res = recordColonistMemoirMilestone(
        core,
        cid,
        cname,
        'marriage',
        `Exchanged marriage vows with ${spouseName} (${house}).`,
        wedDay
      );
      if (res.ok && !res.duplicate && res.recordedIn === 'living_memoir') {
        chaptersRecorded += 1;
        recordedKinds.push('marriage');
        if (res.chronicleEntry) {
          notableHighlights.push({ kind: 'marriage', colonistName: cname, entry: res.chronicleEntry });
        }
      }
    }
  }

  if (s.relationships && typeof s.relationships === 'object') {
    for (const pA of livingPawns) {
      const edges = s.relationships[pA.id];
      if (!edges || typeof edges !== 'object') continue;
      const idA = normalizeMemoirColonistId(pA.id, pA.name);
      if (isMemorialized(idA) || hasChapterKind(idA, 'marriage')) continue;
      for (const [otherRawId, edge] of Object.entries(edges)) {
        if (!edge || edge.status !== 'spouse') continue;
        const pB = livingPawns.find((cand) => cand.id === otherRawId);
        if (!pB) continue;
        const spouseName = toPlainWave53English(pB.name, 24);
        const res = recordColonistMemoirMilestone(
          core,
          idA,
          toPlainWave53English(pA.name, 24),
          'marriage',
          `Exchanged marriage vows with ${spouseName} in ${colonyName}.`,
          day
        );
        if (res.ok && !res.duplicate && res.recordedIn === 'living_memoir') {
          chaptersRecorded += 1;
          recordedKinds.push('marriage');
          if (res.chronicleEntry) {
            notableHighlights.push({
              kind: 'marriage',
              colonistName: toPlainWave53English(pA.name, 24),
              entry: res.chronicleEntry,
            });
          }
        }
        break;
      }
    }
  }

  // 4. Schoolhouse Graduation chapters (from Wave 43 Dynasty children & Civic Politics life-stage transitions)
  for (const child of dynastyChildren) {
    if (!child) continue;
    const isGraduated = Boolean(child.ad || child.gd || child.st === 3);
    if (!isGraduated) continue;
    const targetRawId = child.ap || child.id;
    const cleanId = normalizeMemoirColonistId(targetRawId, child.n);
    if (isMemorialized(cleanId) || hasChapterKind(cleanId, 'graduation')) continue;
    const cleanName = toPlainWave53English(pawnById.get(cleanId)?.name || child.n, 24);
    const gradDay = Math.max(1, Math.floor(child.ad ?? child.gd ?? day));
    const mentorNote = child.mn ? ` under mentor ${toPlainWave53English(child.mn, 20)}` : '';
    const res = recordColonistMemoirMilestone(
      core,
      cleanId,
      cleanName,
      'graduation',
      `Graduated from the colony schoolhouse${mentorNote}.`,
      gradDay
    );
    if (res.ok && !res.duplicate && res.recordedIn === 'living_memoir') {
      chaptersRecorded += 1;
      recordedKinds.push('graduation');
      if (res.chronicleEntry) {
        notableHighlights.push({
          kind: 'graduation',
          colonistName: cleanName,
          entry: res.chronicleEntry,
        });
      }
    }
  }

  const transitions = aug.civicPolitics16?.lifeStageTransitions ?? [];
  for (const tr of transitions) {
    if (!tr || tr.toStage !== 'adult' || !tr.pawnId) continue;
    const cleanId = normalizeMemoirColonistId(tr.pawnId, tr.pawnName ?? 'Scholar');
    if (isMemorialized(cleanId) || hasChapterKind(cleanId, 'graduation')) continue;
    const cleanName = toPlainWave53English(
      pawnById.get(cleanId)?.name || tr.pawnName || 'Colony Scholar',
      24
    );
    const res = recordColonistMemoirMilestone(
      core,
      cleanId,
      cleanName,
      'graduation',
      `Completed youth apprenticeship and stepped into full colony adulthood.`,
      Math.max(1, Math.floor(tr.day || day))
    );
    if (res.ok && !res.duplicate && res.recordedIn === 'living_memoir') {
      chaptersRecorded += 1;
      recordedKinds.push('graduation');
      if (res.chronicleEntry) {
        notableHighlights.push({
          kind: 'graduation',
          colonistName: cleanName,
          entry: res.chronicleEntry,
        });
      }
    }
  }

  // 5. Battlefield Valor on real raid victories (zero duplicates across repeated days)
  const raidsDefeated = Math.max(0, Math.floor(s.raidsDefeated ?? 0));
  if (raidsDefeated > 0 && livingPawns.length > 0) {
    let recordedValorCount = 0;
    let hasCurrentRaidNumber = false;
    const raidTag = `raid victory #${raidsDefeated}`;
    for (const m of core.livingMemoirs) {
      for (const ch of m.chapters) {
        if (ch.kind === 'battle_valor') {
          recordedValorCount += 1;
          if (ch.detail.toLowerCase().includes(raidTag)) {
            hasCurrentRaidNumber = true;
          }
        }
      }
    }
    for (const mh of core.memorialHall) {
      if (mh.notableKinds.includes('battle_valor')) {
        recordedValorCount += 1;
      }
    }

    if (raidsDefeated > recordedValorCount && !hasCurrentRaidNumber) {
      const hero = [...livingPawns].sort((a, b) => {
        const aKills = a.lifeStats?.raidersDowned ?? 0;
        const bKills = b.lifeStats?.raidersDowned ?? 0;
        if (aKills !== bKills) return bKills - aKills;
        const aCombat = (a.skills?.shooting ?? 0) + (a.skills?.melee ?? 0);
        const bCombat = (b.skills?.shooting ?? 0) + (b.skills?.melee ?? 0);
        if (aCombat !== bCombat) return bCombat - aCombat;
        return a.id.localeCompare(b.id);
      })[0];
      const heroId = normalizeMemoirColonistId(hero.id, hero.name);
      const heroName = toPlainWave53English(hero.name, 24);
      if (!isMemorialized(heroId)) {
        const res = recordColonistMemoirMilestone(
          core,
          heroId,
          heroName,
          'battle_valor',
          `Held the colony perimeter to secure raid victory #${raidsDefeated}.`,
          day
        );
        if (res.ok && !res.duplicate && res.recordedIn === 'living_memoir') {
          chaptersRecorded += 1;
          recordedKinds.push('battle_valor');
          if (res.chronicleEntry) {
            notableHighlights.push({
              kind: 'battle_valor',
              colonistName: heroName,
              entry: res.chronicleEntry,
            });
          }
        }
      }
    }
  }

  // 6. Alien Ascension chapters for Ascended Xeno-Androids
  const alienSt = readLiveAlienStateReadOnly(s);
  const androidRecords: Array<{ id: string; name: string; day: number }> = [];
  for (const android of alienSt?.androids ?? []) {
    if (!android?.colonistId) continue;
    androidRecords.push({
      id: android.colonistId,
      name: android.colonistName || 'Xeno-Android',
      day: Math.max(1, Math.floor(android.ascendedDay || day)),
    });
  }
  const carriedAlien = aug.livingExpansion?.alienTech;
  if (carriedAlien && typeof carriedAlien === 'object') {
    const rawList = (carriedAlien.xenoAndroids ?? carriedAlien.androids) as unknown;
    if (Array.isArray(rawList)) {
      for (const entry of rawList) {
        if (entry && typeof entry === 'object') {
          const rec = entry as { id?: string; colonistId?: string; name?: string; colonistName?: string };
          const cid = rec.colonistId ?? rec.id;
          if (cid && !androidRecords.some((a) => a.id === cid)) {
            androidRecords.push({
              id: cid,
              name: rec.colonistName ?? rec.name ?? 'Xeno-Android',
              day,
            });
          }
        }
      }
    }
  }

  for (const android of androidRecords) {
    const cleanId = normalizeMemoirColonistId(android.id, android.name);
    if (isMemorialized(cleanId) || hasChapterKind(cleanId, 'alien_ascension')) continue;
    const cleanName = toPlainWave53English(pawnById.get(cleanId)?.name || android.name, 24);
    const res = recordColonistMemoirMilestone(
      core,
      cleanId,
      cleanName,
      'alien_ascension',
      `Ascended into a Xeno-Android guardian of ${colonyName}.`,
      android.day
    );
    if (res.ok && !res.duplicate && res.recordedIn === 'living_memoir') {
      chaptersRecorded += 1;
      recordedKinds.push('alien_ascension');
      if (res.chronicleEntry) {
        notableHighlights.push({
          kind: 'alien_ascension',
          colonistName: cleanName,
          entry: res.chronicleEntry,
        });
      }
    }
  }

  // 7. Masterwork craft chapters from colony masterwork sculptures
  for (const sc of s.sculptures ?? []) {
    if (!sc || sc.quality !== 'masterwork' || !sc.artist) continue;
    const artistLower = sc.artist.trim().toLowerCase();
    const artistPawn = livingPawns.find((p) => p.name.trim().toLowerCase() === artistLower);
    if (!artistPawn) continue;
    const cleanId = normalizeMemoirColonistId(artistPawn.id, artistPawn.name);
    if (isMemorialized(cleanId) || hasChapterKind(cleanId, 'masterwork_craft')) continue;
    const cleanName = toPlainWave53English(artistPawn.name, 24);
    const title = toPlainWave53English(sc.title || 'Frontier Sculpture', 36);
    const res = recordColonistMemoirMilestone(
      core,
      cleanId,
      cleanName,
      'masterwork_craft',
      `Carved the masterwork sculpture ${title}.`,
      Math.max(1, Math.floor(sc.createdDay || day))
    );
    if (res.ok && !res.duplicate && res.recordedIn === 'living_memoir') {
      chaptersRecorded += 1;
      recordedKinds.push('masterwork_craft');
    }
  }

  return {
    chaptersRecorded,
    memorialsInscribed,
    recordedKinds,
    notableHighlights,
  };
}

/**
 * Pure read-only snapshot of Wave 53 Living Town Festivals & Colonist Memoirs state.
 * Guaranteed zero mutations to `s` on any day.
 */
export function getLiveTownMemoirsSnapshot(s: GameState): LiveTownMemoirsSnapshot {
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.townMemoirs;
  const decoded = decodeCompactTownMemoirsFromSave(persisted);
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const season = resolveLiveTownSeason(s);
  const core = decoded ?? createLivingTownMemoirsState(deriveTownMemoirsSeed(s), day, season);
  const summary = getLivingTownMemoirsSummary(core);
  const pool = readLiveTownFestivalSupplyPool(s);
  const livingPawns = (s.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead);
  const participants: FestivalParticipantInput[] = livingPawns
    .filter((p) => !p.downed)
    .slice(0, 12)
    .map((p) => ({ id: p.id, name: toPlainWave53English(p.name, 22) }));

  const festivalAvailability = {} as Record<TownFestivalId, FestivalPreflightCheck>;
  for (const festId of TOWN_FESTIVAL_IDS) {
    if (day < LIVE_TOWN_MEMOIRS_START_DAY && !decoded) {
      festivalAvailability[festId] = {
        canHost: false,
        cooldownRemaining: 0,
        shortfalls: [],
        reason: `Town Festivals unlock on Day ${LIVE_TOWN_MEMOIRS_START_DAY} (currently Day ${day}).`,
      };
    } else {
      festivalAvailability[festId] = canHostTownFestival(core, festId, pool, {
        day,
        season,
        participants,
        colonyPopulation: livingPawns.length,
      });
    }
  }

  const saveBytes =
    decoded && persisted
      ? getWave53Utf8Bytes(
          JSON.stringify(
            encodeCompactTownMemoirsForSave(
              decoded,
              getPersistedTownMemoirsDay(persisted, decoded),
              false
            )
          )
        )
      : 0;

  return {
    initialized: Boolean(decoded),
    unlocked: Boolean(decoded) || day >= LIVE_TOWN_MEMOIRS_START_DAY,
    unlockDay: LIVE_TOWN_MEMOIRS_START_DAY,
    day,
    lastEvaluatedDay: decoded ? getPersistedTownMemoirsDay(persisted, decoded) : 0,
    season: decoded ? core.season : season,
    seasonLabel: TOWN_SEASON_LABELS[decoded ? core.season : season],
    year: summary.year,
    dayInSeason: summary.dayInSeason,
    activeFestival: summary.activeFestival,
    seasonalFestivalReady: summary.seasonalFestivalReady,
    recommendedSeasonalFestivalId: summary.recommendedSeasonalFestivalId,
    recommendedSeasonalFestivalName: summary.recommendedSeasonalFestivalName,
    totalFestivalsHosted: summary.totalFestivalsHosted,
    seasonalFestivalsHosted: summary.seasonalFestivalsHosted,
    milestoneCeremoniesHosted: summary.milestoneCeremoniesHosted,
    averageAttendanceRate: summary.averageAttendanceRate,
    lastFestivalDay: summary.lastFestivalDay,
    lastFestivalId: summary.lastFestivalId,
    lastFestivalName: summary.lastFestivalName,
    activeMoraleCapBonus: summary.activeMoraleCapBonus,
    livingMemoirs: listLivingMemoirs(core),
    memorialHall: listMemorialHallEpitaphs(core),
    livingMemoirCount: summary.livingMemoirCount,
    memorialEpitaphCount: summary.memorialEpitaphCount,
    totalLivingChapters: summary.totalLivingChapters,
    festivalAvailability,
    recentChronicle: summary.recentChronicle,
    chronicleDigest: formatTownChronicleDigest(core, 5),
    aiMindDigest: buildLivingTownAiMindDigest(core),
    summary,
    saveBytes,
  };
}

/**
 * Pure read-only biography lookup for a single living or memorialized colonist.
 * Guaranteed zero mutations to `s`.
 */
export function getLiveColonistBiography(
  s: GameState,
  colonistId: string
): ColonistBiographyView | null {
  const aug = s as BridgeAugmentedState;
  const decoded = decodeCompactTownMemoirsFromSave(aug.livingExpansion?.townMemoirs);
  if (!decoded) return null;
  return getColonistBiography(decoded, colonistId);
}

/**
 * Live atomic paid action to host a Seasonal Grand Festival or Milestone Town Ceremony.
 * Strictly untouched on Day 1-7; deducts real Meals, Wood & Silver atomically from
 * `s.resources`, rejects shortfalls with 0 mutations, applies bounded morale aura onto
 * awake colony pawns, and records plain-English Chronicle & AI Mind entries.
 */
export function executeLiveHostTownFestival(
  s: GameState,
  festivalId: TownFestivalId,
  opts?: LiveHostTownFestivalOptions
): LiveHostTownFestivalResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const season = resolveLiveTownSeason(s);
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.townMemoirs;

  if (day < LIVE_TOWN_MEMOIRS_START_DAY && !persisted) {
    const spec = TOWN_FESTIVAL_CATALOG[festivalId];
    return {
      ok: false,
      festivalId,
      festivalName: spec ? spec.name : 'Town Festival',
      day,
      season,
      costPaid: { meal: 0, wood: 0, silver: 0 },
      shortfalls: [],
      moraleBoost: 0,
      effectiveMoraleApplied: 0,
      moraleCap: 12,
      unityBoost: 0,
      socialBondPairsBoosted: 0,
      neighborGoodwillDelta: 0,
      invitedNeighborName: null,
      attendeeCount: 0,
      attendanceRate: 0,
      featuredColonists: [],
      honorees: [],
      activeFestival: null,
      chronicleEntry: '',
      aiMindEntry: '',
      reason: `Town Festivals and Colonist Memoirs unlock on Day ${LIVE_TOWN_MEMOIRS_START_DAY} (currently Day ${day}).`,
      moraleUpliftedColonists: 0,
      saveBytes: 0,
    };
  }

  const decoded = decodeCompactTownMemoirsFromSave(persisted);
  const existingBytes =
    decoded && persisted
      ? getWave53Utf8Bytes(
          JSON.stringify(
            encodeCompactTownMemoirsForSave(
              decoded,
              getPersistedTownMemoirsDay(persisted, decoded),
              false
            )
          )
        )
      : 0;
  const core = decoded ?? createLivingTownMemoirsState(deriveTownMemoirsSeed(s), day, season);

  const livingPawns = (s.pawns ?? [])
    .filter((p) => p.faction === 'colony' && !p.dead)
    .sort((a, b) => a.id.localeCompare(b.id));
  const awakePawns = livingPawns.filter((p) => !p.downed && p.job?.type !== 'sleep');
  const attendingPawns = awakePawns.length > 0 ? awakePawns : livingPawns.filter((p) => !p.downed);
  const participants: FestivalParticipantInput[] = attendingPawns.map((p) => ({
    id: p.id,
    name: toPlainWave53English(p.name, 22),
    role: resolvePawnPrimarySpecialty(p),
  }));

  const friendlyFaction = (s.factions ?? [])
    .filter((f) => f && f.goodwill >= -10 && Boolean(f.name))
    .sort((a, b) => b.goodwill - a.goodwill || a.name.localeCompare(b.name))[0];
  const invitedNeighborName =
    opts?.invitedNeighborName ??
    (friendlyFaction ? toPlainWave53English(friendlyFaction.name, 26) : undefined);

  const poolBefore = readLiveTownFestivalSupplyPool(s);
  const poolAfter: TownFestivalSupplyPool = { ...poolBefore };
  const res = hostTownFestival(core, festivalId, poolAfter, {
    day,
    season,
    participants,
    honorees: opts?.honorees,
    colonyPopulation: livingPawns.length,
    inviteNeighbors: opts?.inviteNeighbors,
    invitedNeighborName,
    colonyName: toPlainWave53English(s.colonyName || 'New Horizon', 24),
  });

  if (!res.ok) {
    return {
      ...res,
      moraleUpliftedColonists: 0,
      saveBytes: existingBytes,
    };
  }

  const debited = applyLiveTownFestivalSupplyDeltaAtomic(s, poolBefore, poolAfter);
  if (!debited) {
    return {
      ...res,
      ok: false,
      errorCode: 'insufficient_supplies',
      costPaid: { meal: 0, wood: 0, silver: 0 },
      moraleBoost: 0,
      effectiveMoraleApplied: 0,
      unityBoost: 0,
      socialBondPairsBoosted: 0,
      neighborGoodwillDelta: 0,
      activeFestival: decoded ? decoded.activeFestival : null,
      reason: 'Colony reserves could not cover the festival hosting cost.',
      moraleUpliftedColonists: 0,
      saveBytes: existingBytes,
    };
  }

  // Apply bounded morale aura onto awake colony pawns (strictly capped <= LIVE_TOWN_FESTIVAL_MOOD_CAP)
  const moodBoostToApply = Math.min(
    LIVE_TOWN_FESTIVAL_AURA_MAX_STEP,
    Math.max(1, Math.round(res.effectiveMoraleApplied || res.moraleBoost))
  );
  const moraleUpliftedColonists = applyBoundedAwakeColonyMoodDelta(
    s,
    moodBoostToApply,
    LIVE_TOWN_FESTIVAL_MOOD_CAP
  );
  for (const p of awakePawns) {
    p.joy = Math.min(100, Math.round((p.joy ?? 75) + 4));
    p.social = Math.min(100, Math.round((p.social ?? 75) + 4));
  }

  // Apply invited neighbor goodwill boost cleanly if a matching faction exists
  if (res.neighborGoodwillDelta > 0 && friendlyFaction) {
    friendlyFaction.goodwill = Math.min(
      100,
      Math.round(friendlyFaction.goodwill + res.neighborGoodwillDelta)
    );
  }

  // Ensure living memoirs stay synced on freshly initialized hosting
  if (!decoded) {
    syncLiveColonistMemoirs(s, core, day);
  }

  const evalDay = Math.max(getPersistedTownMemoirsDay(persisted, decoded), day);
  const saved = setLiveTownMemoirsState(s, core, evalDay);
  const saveBytes = getWave53Utf8Bytes(JSON.stringify(saved));
  const costText = formatPlainTownFestivalCost(res.costPaid);

  recordTownMemoirsThoughtAndChronicle(s, {
    day,
    aiCategory: 'faith',
    emitChronicle: true,
    newsCategory: 'house',
    title: `Town Celebration: ${res.festivalName}`,
    headline: res.chronicleEntry,
    plan: `w53-town-fest-${festivalId.replace(/_/g, '-')}-d${day}`,
    situation: `Day ${day} ${TOWN_SEASON_LABELS[season]} reserves (${costText}) supported hosting ${res.festivalName} for ${res.attendeeCount} townsfolk.`,
    decision: `Host ${res.festivalName} (${costText}) to strengthen colony morale and civic unity`,
    outcome: res.aiMindEntry || buildLivingTownAiMindDigest(core),
  });

  return {
    ...res,
    moraleUpliftedColonists,
    saveBytes,
  };
}

/**
 * Daily deterministic live stepper for Wave 53 Living Town Festivals & Colonist Memoirs.
 * - Strictly untouched on Day 1-7 (0 bytes written, 0 state mutations).
 * - Respects Suite 61 `s.care.active` silence and O(1) per-day idempotency (30Hz === 60Hz).
 * - Calls `stepTownFestivalsDaily`, syncs bounded morale aura onto awake colony pawns,
 *   and automatically records real colonist memoir chapters & Memorial Hall epitaphs with 0 duplicates.
 */
export function stepLiveTownMemoirsDaily(s: GameState): LiveTownMemoirsStepResult | null {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.townMemoirs;

  // Strictly untouched on Day 1-7
  if (day < LIVE_TOWN_MEMOIRS_START_DAY && !persisted) {
    return null;
  }

  // Suite 61 active care silence guard
  if (s.care?.active) {
    return null;
  }

  const decoded = decodeCompactTownMemoirsFromSave(persisted);
  const lastEvalDay = getPersistedTownMemoirsDay(persisted, decoded);

  // O(1) per-day idempotency guard for exact 30Hz === 60Hz parity
  if (decoded && day <= lastEvalDay) {
    return null;
  }

  const season = resolveLiveTownSeason(s);
  const initializedNow = !decoded;
  const core = decoded ?? createLivingTownMemoirsState(deriveTownMemoirsSeed(s), day, season);

  const livingPawns = (s.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead);
  const awakePawns = livingPawns.filter((p) => !p.downed && p.job?.type !== 'sleep');

  const dailyStep = stepTownFestivalsDaily(core, {
    day,
    season,
    colonyPopulation: livingPawns.length,
    awakeColonistCount: awakePawns.length,
  });

  // Sync bounded morale aura onto awake colony pawns when festival spirit is active
  let moraleUpliftedColonists = 0;
  if (core.activeMoraleCapBonus > 0) {
    const auraStep = Math.min(
      LIVE_TOWN_FESTIVAL_AURA_MAX_STEP,
      Math.max(1, Math.round(core.activeMoraleCapBonus / 3))
    );
    moraleUpliftedColonists = applyBoundedAwakeColonyMoodDelta(
      s,
      auraStep,
      LIVE_TOWN_FESTIVAL_MOOD_CAP
    );
  }

  // Auto-record real colonist memoir chapters & Memorial Hall epitaphs (0 duplicates)
  const syncRes = syncLiveColonistMemoirs(s, core, day);

  // Persist compact { v: 1, d, p } envelope (< 1.4 KB)
  const saved = setLiveTownMemoirsState(s, core, day);
  const saveBytes = getWave53Utf8Bytes(JSON.stringify(saved));

  // Log concluded festival or major new memoir chapters into AI Mind / Chronicle (quiet on plain first init)
  if (dailyStep.concludedFestival) {
    recordTownMemoirsThoughtAndChronicle(s, {
      day,
      aiCategory: 'faith',
      emitChronicle: false,
      newsCategory: 'house',
      title: `Festival Concluded: ${dailyStep.concludedFestival.name}`,
      headline:
        dailyStep.aiMindNote ??
        `${dailyStep.concludedFestival.name} concluded after bringing the settlement together.`,
      plan: `w53-town-conclude-d${day}`,
      situation: `Day ${day} morning ledger closed ${dailyStep.concludedFestival.name} (${dailyStep.concludedFestival.attendeeCount} attendees).`,
      decision: `Archive town celebration attendance and carry lingering +${core.activeMoraleCapBonus} mood aura`,
      outcome: buildLivingTownAiMindDigest(core),
    });
  } else if (syncRes.notableHighlights.length > 0 && !initializedNow) {
    const lead = syncRes.notableHighlights[0];
    const kindLabel = MEMOIR_KIND_LABELS[lead.kind];
    recordTownMemoirsThoughtAndChronicle(s, {
      day,
      aiCategory:
        lead.kind === 'battle_valor'
          ? 'defense'
          : lead.kind === 'alien_ascension'
            ? 'research'
            : 'faith',
      emitChronicle: lead.kind === 'memorial_epitaph' || lead.kind === 'alien_ascension',
      newsCategory: 'house',
      title:
        lead.kind === 'memorial_epitaph'
          ? `Memorial Hall: ${lead.colonistName}`
          : `Colonist Memoir: ${lead.colonistName}`,
      headline: lead.entry,
      plan: `w53-memoir-${lead.kind.replace(/_/g, '-')}-d${day}`,
      situation: `Day ${day} colony chronicle recorded a new ${kindLabel} chapter for ${lead.colonistName}.`,
      decision: `Inscribe ${lead.colonistName}'s ${kindLabel} in the living town archive`,
      outcome: buildLivingTownAiMindDigest(core),
    });
  }

  return {
    day,
    initializedNow,
    season: dailyStep.season,
    seasonLabel: dailyStep.seasonLabel,
    activeFestival: dailyStep.activeFestival,
    concludedFestival: dailyStep.concludedFestival,
    activeMoraleCapBonus: core.activeMoraleCapBonus,
    moraleUpliftedColonists,
    newMemoirChaptersRecorded: syncRes.chaptersRecorded,
    newMemorialsInscribed: syncRes.memorialsInscribed,
    recordedKinds: syncRes.recordedKinds,
    livingMemoirCount: core.livingMemoirs.length,
    memorialEpitaphCount: core.memorialHall.length,
    saveBytes,
  };
}

// ----------------------------------------------------------------------------
// Part B — Rival Empire Geopolitics, Ideoligion Crusades & Peace Summits (Day 14+ Lazy)
// ----------------------------------------------------------------------------

function encodeCompactRivalGeopoliticsForSave(
  core: RivalGeopoliticsState,
  evalDay: number,
  aggressivePrune = false
): CompactLiveRivalGeopoliticsSave {
  const maxChronicle = aggressivePrune ? 1 : 2;
  const maxAiMind = aggressivePrune ? 1 : 2;
  const byteLimit = aggressivePrune ? 1180 : LIVE_RIVAL_GEOPOLITICS_MAX_SAVE_BYTES;

  const trimmed: RivalGeopoliticsState = {
    ...core,
    chronicle: core.chronicle.slice(-maxChronicle).map((entry) => ({
      day: entry.day,
      kind: entry.kind,
      text: toPlainWave53English(entry.text, aggressivePrune ? 60 : 76),
    })),
    aiMindLog: core.aiMindLog.slice(-maxAiMind).map((entry) => ({
      day: entry.day,
      text: toPlainWave53English(entry.text, aggressivePrune ? 54 : 68),
    })),
  };

  const payloadObj = JSON.parse(serializeRivalGeopolitics(trimmed)) as Record<string, unknown>;
  const wrapped: CompactLiveRivalGeopoliticsSave = {
    v: LIVE_RIVAL_GEOPOLITICS_SAVE_VERSION,
    d: Math.max(1, Math.floor(evalDay)),
    p: payloadObj,
  };

  let bytes = getWave53Utf8Bytes(JSON.stringify(wrapped));
  if (bytes >= byteLimit && Array.isArray(payloadObj.am)) {
    while (bytes >= byteLimit && payloadObj.am.length > 0) {
      payloadObj.am.shift();
      bytes = getWave53Utf8Bytes(JSON.stringify(wrapped));
    }
  }
  if (bytes >= byteLimit && Array.isArray(payloadObj.ch)) {
    while (bytes >= byteLimit && payloadObj.ch.length > 0) {
      payloadObj.ch.shift();
      bytes = getWave53Utf8Bytes(JSON.stringify(wrapped));
    }
  }
  if (bytes >= byteLimit && Array.isArray(payloadObj.b)) {
    for (const row of payloadObj.b) {
      if (Array.isArray(row) && typeof row[6] === 'string' && row[6].length > 20) {
        row[6] = row[6].slice(0, 20).trim();
      }
    }
  }

  return wrapped;
}

function decodeCompactRivalGeopoliticsFromSave(
  saved: CompactLiveRivalGeopoliticsSave | unknown | undefined
): RivalGeopoliticsState | null {
  if (!saved) return null;
  try {
    if (typeof saved === 'string') {
      return saved.trim().startsWith('{') ? deserializeRivalGeopolitics(saved) : null;
    }
    if (typeof saved !== 'object' || Array.isArray(saved)) return null;
    const obj = saved as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      const rawStr = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
      return deserializeRivalGeopolitics(rawStr);
    }
    if (Array.isArray(obj.e) && Array.isArray(obj.st)) {
      return deserializeRivalGeopolitics(JSON.stringify(obj));
    }
    if (Array.isArray(obj.empires) && Array.isArray(obj.blocs)) {
      return deserializeRivalGeopolitics(
        serializeRivalGeopolitics(obj as unknown as RivalGeopoliticsState)
      );
    }
    return null;
  } catch {
    return null;
  }
}

function getPersistedRivalGeopoliticsDay(
  saved: CompactLiveRivalGeopoliticsSave | unknown | undefined,
  decoded: RivalGeopoliticsState | null
): number {
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    const d = (saved as { d?: unknown }).d;
    if (typeof d === 'number' && Number.isFinite(d) && d >= 1) {
      return Math.floor(d);
    }
  }
  return decoded ? decoded.lastSimulatedDay || decoded.day : 0;
}

function setLiveRivalGeopoliticsState(
  s: GameState,
  core: RivalGeopoliticsState,
  evalDay: number
): CompactLiveRivalGeopoliticsSave {
  const compact = encodeCompactRivalGeopoliticsForSave(core, evalDay, false);
  const exp = ensureLivingExpansionStorage(s);
  exp.rivalGeopolitics = compact;
  return compact;
}

function countLiveGeopoliticsBooksReadOnly(s: GameState): number {
  const aug = s as BridgeAugmentedState;
  let total = 0;

  const resExtra = s.resources as unknown as Record<string, unknown>;
  if (typeof resExtra?.books === 'number' && Number.isFinite(resExtra.books)) {
    total += Math.max(0, Math.floor(resExtra.books));
  }

  const mp = aug.livingExpansion?.maritimePolitics ?? aug.wave45MaritimePolitics;
  if (mp && typeof mp === 'object' && typeof mp.bk === 'number' && Number.isFinite(mp.bk)) {
    total += Math.max(0, Math.floor(mp.bk));
  }

  const ncRaw = aug.livingExpansion?.norlandCourt ?? aug.wave39NorlandCourt;
  if (ncRaw) {
    try {
      const nc = decodeCompactNorlandCourtSave(ncRaw);
      for (const b of nc.books) {
        if (b && typeof b.copies === 'number' && Number.isFinite(b.copies) && b.copies > 0) {
          total += Math.floor(b.copies);
        }
      }
    } catch {
      // ignore malformed court archive during read-only scan
    }
  }

  for (const m of s.wardrobe?.manuals ?? []) {
    if (m && typeof m.usesLeft === 'number' && Number.isFinite(m.usesLeft) && m.usesLeft > 0) {
      total += Math.floor(m.usesLeft);
    }
  }

  return total;
}

function readLiveGeopoliticsSupplyPool(s: GameState): GeopoliticsSupplyPool {
  return createGeopoliticsSupplyPool({
    silver: s.resources?.silver ?? 0,
    meal: s.resources?.meal ?? 0,
    steel: s.resources?.steel ?? 0,
    books: countLiveGeopoliticsBooksReadOnly(s),
  });
}

function applyLiveGeopoliticsSupplyDeltaAtomic(
  s: GameState,
  before: GeopoliticsSupplyPool,
  after: GeopoliticsSupplyPool
): boolean {
  const silverSpend = Math.max(0, Math.trunc(before.silver - after.silver));
  const mealSpend = Math.max(0, Math.trunc(before.meal - after.meal));
  const steelSpend = Math.max(0, Math.trunc(before.steel - after.steel));
  const booksSpend = Math.max(0, Math.trunc(before.books - after.books));

  const curSilver = Number.isFinite(s.resources?.silver) ? s.resources.silver : 0;
  const curMeal = Number.isFinite(s.resources?.meal) ? s.resources.meal : 0;
  const curSteel = Number.isFinite(s.resources?.steel) ? s.resources.steel : 0;
  const curBooks = countLiveGeopoliticsBooksReadOnly(s);

  if (
    curSilver < silverSpend ||
    curMeal < mealSpend ||
    curSteel < steelSpend ||
    curBooks < booksSpend
  ) {
    return false;
  }

  // Snapshot before any mutation so rollback is 100% atomic on unexpected invariants
  const aug = s as BridgeAugmentedState;
  const resExtra = s.resources as unknown as Record<string, number | undefined>;
  const snapSilver = s.resources.silver;
  const snapMeal = s.resources.meal;
  const snapSteel = s.resources.steel;
  const snapResBooks = resExtra.books;
  const snapMpBk = aug.livingExpansion?.maritimePolitics?.bk;
  const snapWave45Bk = aug.wave45MaritimePolitics?.bk;
  const snapManualUses = (s.wardrobe?.manuals ?? []).map((m) => m.usesLeft);
  const snapNorland = aug.livingExpansion?.norlandCourt
    ? structuredClone(aug.livingExpansion.norlandCourt)
    : undefined;
  const snapWave39 = aug.wave39NorlandCourt ? structuredClone(aug.wave39NorlandCourt) : undefined;

  try {
    if (silverSpend > 0) s.resources.silver = Math.max(0, Math.floor(curSilver - silverSpend));
    if (mealSpend > 0) s.resources.meal = Math.max(0, Math.floor(curMeal - mealSpend));
    if (steelSpend > 0) s.resources.steel = Math.max(0, Math.floor(curSteel - steelSpend));

    if (booksSpend > 0) {
      let remaining = booksSpend;

      // 1. Direct s.resources.books if present
      if (
        remaining > 0 &&
        typeof resExtra.books === 'number' &&
        Number.isFinite(resExtra.books) &&
        resExtra.books > 0
      ) {
        const take = Math.min(Math.floor(resExtra.books), remaining);
        resExtra.books = Math.max(0, Math.floor(resExtra.books) - take);
        remaining -= take;
      }

      // 2. Wave 45 Maritime scholarly books stock
      const mp = aug.livingExpansion?.maritimePolitics ?? aug.wave45MaritimePolitics;
      if (remaining > 0 && mp && typeof mp.bk === 'number' && Number.isFinite(mp.bk) && mp.bk > 0) {
        const take = Math.min(Math.floor(mp.bk), remaining);
        const nextBk = Math.max(0, Math.floor(mp.bk) - take);
        if (aug.livingExpansion?.maritimePolitics) aug.livingExpansion.maritimePolitics.bk = nextBk;
        if (aug.wave45MaritimePolitics) aug.wave45MaritimePolitics.bk = nextBk;
        remaining -= take;
      }

      // 3. Wave 39 Norland Court physical Knowledge Book copies (prefer duplicate copies first)
      const ncRaw = aug.livingExpansion?.norlandCourt ?? aug.wave39NorlandCourt;
      if (remaining > 0 && ncRaw) {
        const nc = decodeCompactNorlandCourtSave(ncRaw);
        let ncChanged = false;
        for (const pass of [2, 1]) {
          for (const b of nc.books) {
            if (remaining <= 0) break;
            const copies = Math.max(0, Math.floor(b.copies ?? 0));
            const avail = pass === 2 ? Math.max(0, copies - 1) : copies;
            if (avail <= 0) continue;
            const take = Math.min(avail, remaining);
            b.copies = Math.max(0, copies - take);
            remaining -= take;
            ncChanged = true;
          }
        }
        if (ncChanged) {
          setLiveNorlandCourtState(s, nc);
        }
      }

      // 4. Colony wardrobe scholarly manuals
      if (remaining > 0 && Array.isArray(s.wardrobe?.manuals)) {
        for (const m of s.wardrobe.manuals) {
          if (remaining <= 0) break;
          const avail = Math.max(0, Math.floor(m.usesLeft ?? 0));
          if (avail <= 0) continue;
          const take = Math.min(avail, remaining);
          m.usesLeft = Math.max(0, avail - take);
          remaining -= take;
        }
      }

      if (remaining > 0) {
        throw new Error('Book deduction shortfall rollback');
      }
    }

    return true;
  } catch {
    s.resources.silver = snapSilver;
    s.resources.meal = snapMeal;
    s.resources.steel = snapSteel;
    if (snapResBooks !== undefined) resExtra.books = snapResBooks;
    if (aug.livingExpansion?.maritimePolitics && snapMpBk !== undefined) {
      aug.livingExpansion.maritimePolitics.bk = snapMpBk;
    }
    if (aug.wave45MaritimePolitics && snapWave45Bk !== undefined) {
      aug.wave45MaritimePolitics.bk = snapWave45Bk;
    }
    if (Array.isArray(s.wardrobe?.manuals)) {
      for (let i = 0; i < snapManualUses.length && i < s.wardrobe.manuals.length; i += 1) {
        s.wardrobe.manuals[i].usesLeft = snapManualUses[i];
      }
    }
    if (aug.livingExpansion && snapNorland !== undefined) {
      aug.livingExpansion.norlandCourt = snapNorland;
    }
    if (snapWave39 !== undefined) {
      aug.wave39NorlandCourt = snapWave39;
    }
    return false;
  }
}

function formatPlainGeopoliticsCost(cost: Readonly<RivalSupplyCostManifest>): string {
  const parts: string[] = [];
  for (const key of ['silver', 'meal', 'steel', 'books'] as const) {
    const qty = Math.max(0, Math.floor(cost[key] ?? 0));
    if (qty > 0) {
      parts.push(`${qty} ${GEOPOLITICS_RESOURCE_LABELS[key]}`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'no supplies';
}

function computeLiveColonyGeopoliticsMetrics(
  s: GameState,
  day: number
): {
  day: number;
  colonyPop: number;
  colonyWealth: number;
  colonyIdeoligion: string;
  daughterColonies: number;
  alienBlueprints: number;
} {
  const aug = s as BridgeAugmentedState;
  const colonyPop = (s.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead).length;
  const r = s.resources;
  const colonyWealth = Math.max(
    0,
    Math.round(
      (r?.silver ?? 0) +
        (r?.wood ?? 0) * 1.5 +
        (r?.steel ?? 0) * 3.5 +
        (r?.stone ?? 0) * 1.5 +
        (r?.meal ?? 0) * 4 +
        (r?.medicine ?? 0) * 18 +
        (r?.component ?? 0) * 30 +
        (r?.chemfuel ?? 0) * 4 +
        colonyPop * 150
    )
  );
  const colonyIdeoligion = aug.livingExpansion?.ideoligion?.colonyCreed ?? 'church_of_dawn';
  const offworldDecoded = decodeCompactOffworldFromSave(
    aug.livingExpansion?.offworld ?? aug.wave50Offworld
  );
  const daughterColonies = offworldDecoded?.daughterColonies.length ?? 0;

  const alienDecoded = readLiveAlienStateReadOnly(s);
  const carriedBps = Array.isArray(aug.livingExpansion?.alienTech?.decodedBlueprints)
    ? (aug.livingExpansion!.alienTech!.decodedBlueprints as unknown[]).length
    : 0;
  const alienBlueprints = Math.max(alienDecoded?.unlockedTechs.length ?? 0, carriedBps);

  return {
    day,
    colonyPop,
    colonyWealth,
    colonyIdeoligion,
    daughterColonies,
    alienBlueprints,
  };
}

function ensureColonyDirectorStateForGeopolitics(s: GameState): NonNullable<GameState['directorState']> {
  if (!s.directorState) {
    s.directorState = {
      directorId: s.directorId ?? 'vera',
      tension: 12,
      lastThreatAt: 0,
      lastGoodAt: 0,
      raidMemory: { lastFailedAtTrap: false, lastFailedAtTurret: false, raidsCount: 0 },
    };
  }
  return s.directorState;
}

function escalateLiveCrusadeRaidPressure(
  s: GameState,
  raidAlert: ActiveCrusadeRaidAlert,
  day: number,
  isNewAlert: boolean
): number {
  const ds = ensureColonyDirectorStateForGeopolitics(s);
  const prevTension = Number.isFinite(ds.tension) ? ds.tension : 12;
  const tensionStep = isNewAlert
    ? Math.max(10, Math.round(raidAlert.raidStrength * 0.22))
    : 3;
  const nextTension = Math.min(
    LIVE_CRUSADE_TENSION_CAP,
    Math.max(Math.round(prevTension), Math.round(prevTension + tensionStep))
  );
  ds.tension = nextTension;

  if (isNewAlert) {
    const title = `Crusade Raid Alert: ${raidAlert.empireName}`;
    const detail = `${raidAlert.empireName} crusaders are marching at full strength ${raidAlert.raidStrength} (force x${raidAlert.raiderForceMultiplier.toFixed(2)}, +${raidAlert.valorPrestigeReward} Valor Prestige on victory).`;
    addAlert(s, title, toPlainWave53English(detail, 170), 'danger');
    pushWave53WorldNews(s, `Day ${day}: ${detail}`);
  }

  return nextTension;
}

function recordGeopoliticsThoughtAndChronicle(
  s: GameState,
  opts: {
    day: number;
    aiCategory: AiThoughtCategory;
    emitChronicle: boolean;
    emitWorldNews: boolean;
    newsCategory?: NewsCategory;
    title: string;
    headline: string;
    plan: string;
    situation: string;
    decision: string;
    outcome: string;
  }
): void {
  const day = Math.max(1, Math.floor(opts.day));
  const hour = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 12)));
  const mayor = resolveCurrentMayor(s);
  const leaderName = toPlainWave53English(mayor.name ?? 'Colony Steward', 24);
  const cleanTitle = toPlainWave53English(opts.title, 96);
  const cleanHeadline = toPlainWave53English(opts.headline, 188);
  const cleanSituation = toPlainWave53English(opts.situation, 168);
  const cleanDecision = toPlainWave53English(opts.decision, 128);
  const cleanOutcome = toPlainWave53English(opts.outcome, 168);

  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: 'geopolitics-council-ai',
    actorName: 'Geopolitics Council AI',
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: cleanSituation,
    optionsConsidered: [
      { label: cleanDecision, score: 94, chosen: true },
      {
        label: 'Ignore foreign blocs and ideological ultimatums across the frontier',
        score: 22,
        rejectedReason: 'Unaddressed rival coalitions and crusade deadlines escalate into full-strength raids',
      },
    ],
    decision: cleanDecision,
    actionTaken: cleanHeadline,
    outcome: cleanOutcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: 'geopolitics-council-ai',
    speakerName: 'Geopolitics Council AI',
    speakerRole: 'Foreign Envoy AI',
    targetName: leaderName,
    intent: 'report',
    message: cleanHeadline,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);

  if (opts.emitWorldNews) {
    pushWave53WorldNews(s, `Day ${day}: ${cleanHeadline}`);
  }
  if (opts.emitChronicle) {
    announceWave32Chronicle(
      s,
      cleanTitle,
      cleanHeadline,
      opts.newsCategory ?? 'ring',
      opts.plan
    );
  }
}

function buildEarlyLockedGeopoliticsActionResult(
  s: GameState,
  day: number,
  empireId?: RivalEmpireId
): LiveRivalGeopoliticsActionResult {
  return {
    ok: false,
    code: 'empire_not_found',
    reason: `Rival Empire Geopolitics unlocks on Day ${LIVE_RIVAL_GEOPOLITICS_START_DAY} (currently Day ${day}).`,
    costPaid: {},
    shortfalls: [],
    ...(empireId ? { empireId } : {}),
    moodDelta: 0,
    faithDelta: 0,
    valorPrestigeAwarded: 0,
    coalitionThreatAfter: 0,
    counterCoalitionDeterrenceAfter: 0,
    raidTriggered: null,
    chronicleEntry: null,
    aiMindEntry: null,
    saveBytes: 0,
    tensionAfter: Math.round(s.directorState?.tension ?? 12),
  };
}

/**
 * Pure read-only snapshot of Wave 53 Live Rival Empire Geopolitics state.
 * Guaranteed zero mutations to `s` on any day.
 */
export function getLiveRivalGeopoliticsSnapshot(s: GameState): LiveRivalGeopoliticsSnapshot {
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.rivalGeopolitics;
  const decoded = decodeCompactRivalGeopoliticsFromSave(persisted);
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const core = decoded ?? createRivalGeopoliticsState(deriveRivalGeopoliticsSeed(s), day);
  const summary = getRivalGeopoliticsSummary(core);

  const saveBytes =
    decoded && persisted
      ? getWave53Utf8Bytes(
          JSON.stringify(
            encodeCompactRivalGeopoliticsForSave(
              decoded,
              getPersistedRivalGeopoliticsDay(persisted, decoded),
              false
            )
          )
        )
      : 0;

  return {
    initialized: Boolean(decoded),
    unlocked: Boolean(decoded) || day >= LIVE_RIVAL_GEOPOLITICS_START_DAY,
    unlockDay: LIVE_RIVAL_GEOPOLITICS_START_DAY,
    day,
    lastEvaluatedDay: decoded ? getPersistedRivalGeopoliticsDay(persisted, decoded) : 0,
    empires: summary.empires,
    blocs: summary.blocs,
    activeUltimatums: summary.activeUltimatums,
    activeMissionaries: summary.activeMissionaries,
    activeRaidAlerts: summary.activeRaidAlerts,
    raidAlertActive: summary.raidAlertActive,
    debateActive: summary.debateActive,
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
    totalCrusadeRaidsRepelled: summary.totalCrusadeRaidsRepelled,
    availableBooks: countLiveGeopoliticsBooksReadOnly(s),
    headline: summary.headline,
    aiMindDigest: buildRivalGeopoliticsAiMindDigest(core),
    chronicleDigest: formatRivalGeopoliticsChronicleDigest(core),
    recentChronicle: summary.recentChronicle,
    summary,
    saveBytes,
  };
}

/**
 * Live atomic paid action: Convene a Peace Summit with a Rival Empire (Silver + Meals).
 * Strictly untouched on Day 1-13; rejects shortfalls/cooldowns/active marches with 0 mutation.
 */
export function executeLivePeaceSummit(
  s: GameState,
  empireId: RivalEmpireId
): LiveRivalGeopoliticsActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.rivalGeopolitics;

  if (day < LIVE_RIVAL_GEOPOLITICS_START_DAY && !persisted) {
    return buildEarlyLockedGeopoliticsActionResult(s, day, empireId);
  }

  const decoded = decodeCompactRivalGeopoliticsFromSave(persisted);
  const existingBytes =
    decoded && persisted
      ? getWave53Utf8Bytes(
          JSON.stringify(
            encodeCompactRivalGeopoliticsForSave(
              decoded,
              getPersistedRivalGeopoliticsDay(persisted, decoded),
              false
            )
          )
        )
      : 0;
  const core = decoded ?? createRivalGeopoliticsState(deriveRivalGeopoliticsSeed(s), day);

  const poolBefore = readLiveGeopoliticsSupplyPool(s);
  const poolAfter: GeopoliticsSupplyPool = { ...poolBefore };
  const res = convenePeaceSummit(core, empireId, poolAfter, day);

  if (!res.ok) {
    return {
      ...res,
      saveBytes: existingBytes,
      tensionAfter: Math.round(s.directorState?.tension ?? 12),
    };
  }

  const debited = applyLiveGeopoliticsSupplyDeltaAtomic(s, poolBefore, poolAfter);
  if (!debited) {
    return {
      ...res,
      ok: false,
      code: 'insufficient_supplies',
      costPaid: {},
      reason: 'Colony reserves could not satisfy the Peace Summit hosting cost.',
      saveBytes: existingBytes,
      tensionAfter: Math.round(s.directorState?.tension ?? 12),
    };
  }

  applyBoundedAwakeColonyMoodDelta(s, res.moodDelta, LIVE_TOWN_FESTIVAL_MOOD_CAP);
  applyBoundedColonyFaithDelta(s, res.faithDelta);

  const evalDay = Math.max(getPersistedRivalGeopoliticsDay(persisted, decoded), day);
  const saved = setLiveRivalGeopoliticsState(s, core, evalDay);
  const saveBytes = getWave53Utf8Bytes(JSON.stringify(saved));
  const empName = RIVAL_EMPIRE_CATALOG[empireId]?.name ?? 'Rival Empire';
  const stanceLabel = res.newStance ? RIVAL_DIPLOMATIC_STANCE_LABELS[res.newStance] : 'Neutral';
  const costText = formatPlainGeopoliticsCost(res.costPaid);

  recordGeopoliticsThoughtAndChronicle(s, {
    day,
    aiCategory: 'diplomacy',
    emitChronicle: true,
    emitWorldNews: true,
    newsCategory: 'ring',
    title: `Peace Summit: ${empName}`,
    headline:
      res.chronicleEntry ??
      `Peace Summit with ${empName} (${costText}) restored ${stanceLabel} diplomatic ties.`,
    plan: `w53-geo-summit-${empireId.replace(/_/g, '-')}-d${day}`,
    situation: `Day ${day} frontier envoy reserves (${costText}) enabled formal Peace Summit talks with ${empName}.`,
    decision: `Convene Peace Summit with ${empName} (${costText}) to secure a truce and ease coalition pressure`,
    outcome: res.aiMindEntry ?? buildRivalGeopoliticsAiMindDigest(core),
  });

  return {
    ...res,
    saveBytes,
    tensionAfter: Math.round(s.directorState?.tension ?? 12),
  };
}

/**
 * Live atomic paid action: Resolve an active Rival Ideoligion Missionary wave
 * (Counter-Debate or Open Dialogue, paid in Silver + Knowledge Books).
 * Strictly untouched on Day 1-13; rejects shortfalls or missing waves with 0 mutation.
 */
export function executeLiveCounterMissionary(
  s: GameState,
  empireId: RivalEmpireId,
  approach: MissionaryResponseMode = 'counter_debate'
): LiveRivalGeopoliticsActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.rivalGeopolitics;

  if (day < LIVE_RIVAL_GEOPOLITICS_START_DAY && !persisted) {
    return buildEarlyLockedGeopoliticsActionResult(s, day, empireId);
  }

  const decoded = decodeCompactRivalGeopoliticsFromSave(persisted);
  const existingBytes =
    decoded && persisted
      ? getWave53Utf8Bytes(
          JSON.stringify(
            encodeCompactRivalGeopoliticsForSave(
              decoded,
              getPersistedRivalGeopoliticsDay(persisted, decoded),
              false
            )
          )
        )
      : 0;
  const core = decoded ?? createRivalGeopoliticsState(deriveRivalGeopoliticsSeed(s), day);

  const poolBefore = readLiveGeopoliticsSupplyPool(s);
  const poolAfter: GeopoliticsSupplyPool = { ...poolBefore };
  const res = dispatchCounterMissionary(core, empireId, poolAfter, day, approach);

  if (!res.ok) {
    return {
      ...res,
      saveBytes: existingBytes,
      tensionAfter: Math.round(s.directorState?.tension ?? 12),
    };
  }

  const debited = applyLiveGeopoliticsSupplyDeltaAtomic(s, poolBefore, poolAfter);
  if (!debited) {
    return {
      ...res,
      ok: false,
      code: 'insufficient_supplies',
      costPaid: {},
      reason: 'Colony reserves could not satisfy the counter-missionary Silver and Knowledge Book cost.',
      saveBytes: existingBytes,
      tensionAfter: Math.round(s.directorState?.tension ?? 12),
    };
  }

  applyBoundedAwakeColonyMoodDelta(s, res.moodDelta, LIVE_TOWN_FESTIVAL_MOOD_CAP);
  applyBoundedColonyFaithDelta(s, res.faithDelta);

  const evalDay = Math.max(getPersistedRivalGeopoliticsDay(persisted, decoded), day);
  const saved = setLiveRivalGeopoliticsState(s, core, evalDay);
  const saveBytes = getWave53Utf8Bytes(JSON.stringify(saved));
  const empName = RIVAL_EMPIRE_CATALOG[empireId]?.name ?? 'Rival Empire';
  const costText = formatPlainGeopoliticsCost(res.costPaid);
  const approachLabel =
    approach === 'tolerate_integrate' ? 'Open Dialogue' : 'Scholarly Counter-Debate';

  recordGeopoliticsThoughtAndChronicle(s, {
    day,
    aiCategory: 'diplomacy',
    emitChronicle: true,
    emitWorldNews: true,
    newsCategory: 'belief',
    title: `Missionary Response: ${empName}`,
    headline:
      res.chronicleEntry ??
      `Colony answered ${empName} missionaries via ${approachLabel} (${costText}).`,
    plan: `w53-geo-missionary-${empireId.replace(/_/g, '-')}-d${day}`,
    situation: `Day ${day} foreign preachers from ${empName} challenged colony doctrine across the town square.`,
    decision: `Resolve ${empName} missionary wave through ${approachLabel} (${costText})`,
    outcome: res.aiMindEntry ?? buildRivalGeopoliticsAiMindDigest(core),
  });

  return {
    ...res,
    saveBytes,
    tensionAfter: Math.round(s.directorState?.tension ?? 12),
  };
}

/**
 * Live atomic paid action: Forge or expand the Frontier Counter-Coalition Pact
 * with a friendly Rival Empire (relation >= +20, paid in Silver + Steel).
 * Strictly untouched on Day 1-13; rejects shortfalls or low relations with 0 mutation.
 */
export function executeLiveForgeCounterCoalition(
  s: GameState,
  empireId: RivalEmpireId
): LiveRivalGeopoliticsActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.rivalGeopolitics;

  if (day < LIVE_RIVAL_GEOPOLITICS_START_DAY && !persisted) {
    return buildEarlyLockedGeopoliticsActionResult(s, day, empireId);
  }

  const decoded = decodeCompactRivalGeopoliticsFromSave(persisted);
  const existingBytes =
    decoded && persisted
      ? getWave53Utf8Bytes(
          JSON.stringify(
            encodeCompactRivalGeopoliticsForSave(
              decoded,
              getPersistedRivalGeopoliticsDay(persisted, decoded),
              false
            )
          )
        )
      : 0;
  const core = decoded ?? createRivalGeopoliticsState(deriveRivalGeopoliticsSeed(s), day);

  const poolBefore = readLiveGeopoliticsSupplyPool(s);
  const poolAfter: GeopoliticsSupplyPool = { ...poolBefore };
  const res = forgeCounterCoalition(core, empireId, poolAfter, day);

  if (!res.ok) {
    return {
      ...res,
      saveBytes: existingBytes,
      tensionAfter: Math.round(s.directorState?.tension ?? 12),
    };
  }

  const debited = applyLiveGeopoliticsSupplyDeltaAtomic(s, poolBefore, poolAfter);
  if (!debited) {
    return {
      ...res,
      ok: false,
      code: 'insufficient_supplies',
      costPaid: {},
      reason: 'Colony reserves could not satisfy the Counter-Coalition Pact Silver and Steel cost.',
      saveBytes: existingBytes,
      tensionAfter: Math.round(s.directorState?.tension ?? 12),
    };
  }

  applyBoundedAwakeColonyMoodDelta(s, res.moodDelta, LIVE_TOWN_FESTIVAL_MOOD_CAP);
  applyBoundedColonyFaithDelta(s, res.faithDelta);

  const evalDay = Math.max(getPersistedRivalGeopoliticsDay(persisted, decoded), day);
  const saved = setLiveRivalGeopoliticsState(s, core, evalDay);
  const saveBytes = getWave53Utf8Bytes(JSON.stringify(saved));
  const empName = RIVAL_EMPIRE_CATALOG[empireId]?.name ?? 'Rival Empire';
  const costText = formatPlainGeopoliticsCost(res.costPaid);

  recordGeopoliticsThoughtAndChronicle(s, {
    day,
    aiCategory: 'diplomacy',
    emitChronicle: true,
    emitWorldNews: true,
    newsCategory: 'ring',
    title: `Counter-Coalition Pact: ${empName}`,
    headline:
      res.chronicleEntry ??
      `${empName} joined the Frontier Counter-Coalition Pact (${costText}), raising deterrence to ${res.counterCoalitionDeterrenceAfter}%.`,
    plan: `w53-geo-pact-${empireId.replace(/_/g, '-')}-d${day}`,
    situation: `Day ${day} diplomatic alignment with ${empName} unlocked a mutual deterrence alliance.`,
    decision: `Sign Counter-Coalition Pact with ${empName} (${costText}) to deter hostile Crusades`,
    outcome: res.aiMindEntry ?? buildRivalGeopoliticsAiMindDigest(core),
  });

  return {
    ...res,
    saveBytes,
    tensionAfter: Math.round(s.directorState?.tension ?? 12),
  };
}

/**
 * Live atomic action: Answer an active Crusade Ultimatum via Pay Tribute,
 * Summit Parley, or Defy Crusade (which triggers an un-nerfed full-strength
 * Crusade Raid alert and escalates authentic raid pressure).
 * Strictly untouched on Day 1-13; rejects shortfalls with 0 mutation.
 */
export function executeLiveResolveCrusadeUltimatum(
  s: GameState,
  ultimatumId: string,
  choice: CrusadeUltimatumChoice
): LiveRivalGeopoliticsActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.rivalGeopolitics;

  if (day < LIVE_RIVAL_GEOPOLITICS_START_DAY && !persisted) {
    return buildEarlyLockedGeopoliticsActionResult(s, day);
  }

  const decoded = decodeCompactRivalGeopoliticsFromSave(persisted);
  if (!decoded) {
    return {
      ok: false,
      code: 'ultimatum_not_found',
      reason: 'No active Rival Empire Crusade Ultimatum exists to answer.',
      costPaid: {},
      shortfalls: [],
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: 0,
      counterCoalitionDeterrenceAfter: 0,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
      saveBytes: 0,
      tensionAfter: Math.round(s.directorState?.tension ?? 12),
    };
  }

  const existingBytes = getWave53Utf8Bytes(
    JSON.stringify(
      encodeCompactRivalGeopoliticsForSave(
        decoded,
        getPersistedRivalGeopoliticsDay(persisted, decoded),
        false
      )
    )
  );
  const poolBefore = readLiveGeopoliticsSupplyPool(s);
  const poolAfter: GeopoliticsSupplyPool = { ...poolBefore };
  const res = resolveCrusadeUltimatum(decoded, ultimatumId, choice, poolAfter, day);

  if (!res.ok) {
    return {
      ...res,
      saveBytes: existingBytes,
      tensionAfter: Math.round(s.directorState?.tension ?? 12),
    };
  }

  const debited = applyLiveGeopoliticsSupplyDeltaAtomic(s, poolBefore, poolAfter);
  if (!debited) {
    return {
      ...res,
      ok: false,
      code: 'insufficient_supplies',
      costPaid: {},
      reason: 'Colony reserves could not satisfy the Crusade Ultimatum response cost.',
      saveBytes: existingBytes,
      tensionAfter: Math.round(s.directorState?.tension ?? 12),
    };
  }

  applyBoundedAwakeColonyMoodDelta(s, res.moodDelta, LIVE_TOWN_FESTIVAL_MOOD_CAP);
  applyBoundedColonyFaithDelta(s, res.faithDelta);

  let tensionAfter = Math.round(s.directorState?.tension ?? 12);
  if (res.raidTriggered) {
    tensionAfter = escalateLiveCrusadeRaidPressure(s, res.raidTriggered, day, true);
  }

  const evalDay = Math.max(getPersistedRivalGeopoliticsDay(persisted, decoded), day);
  const saved = setLiveRivalGeopoliticsState(s, decoded, evalDay);
  const saveBytes = getWave53Utf8Bytes(JSON.stringify(saved));
  const empName = res.empireId
    ? (RIVAL_EMPIRE_CATALOG[res.empireId]?.name ?? 'Rival Empire')
    : 'Rival Empire';
  const costText = formatPlainGeopoliticsCost(res.costPaid);
  const choiceLabel =
    choice === 'pay_tribute'
      ? `Pay Tribute (${costText})`
      : choice === 'summit_parley'
        ? `Convene Emergency Peace Summit (${costText})`
        : 'Defy Crusade Ultimatum';

  recordGeopoliticsThoughtAndChronicle(s, {
    day,
    aiCategory: choice === 'defy_crusade' ? 'defense' : 'diplomacy',
    emitChronicle: true,
    emitWorldNews: true,
    newsCategory: 'ring',
    title:
      choice === 'defy_crusade'
        ? `Crusade Defied: ${empName}`
        : choice === 'pay_tribute'
          ? `Tribute Delivered: ${empName}`
          : `Crusade Averted: ${empName}`,
    headline:
      res.chronicleEntry ?? `${choiceLabel} answered the Crusade Ultimatum from ${empName}.`,
    plan: `w53-geo-ult-${ultimatumId}-${choice.replace(/_/g, '-')}-d${day}`,
    situation: `Day ${day} colony council weighed ${empName}'s Crusade Ultimatum before the 3-day deadline.`,
    decision: `${choiceLabel} against ${empName}`,
    outcome: res.aiMindEntry ?? buildRivalGeopoliticsAiMindDigest(decoded),
  });

  return {
    ...res,
    saveBytes,
    tensionAfter,
  };
}

/**
 * Live action to settle an active Crusade Raid alert after real combat concludes,
 * awarding authentic Valor Prestige on survival (and syncing into Interstellar Legacy
 * prestige if offworld migration state is initialized).
 */
export function recordLiveCrusadeRaidOutcome(
  s: GameState,
  raidAlertId: string,
  survived: boolean
): LiveRivalGeopoliticsActionResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.rivalGeopolitics;
  const decoded = decodeCompactRivalGeopoliticsFromSave(persisted);

  if (!decoded) {
    return {
      ok: false,
      code: 'raid_not_found',
      reason: 'No active Crusade Raid alert exists to settle.',
      costPaid: {},
      shortfalls: [],
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: 0,
      counterCoalitionDeterrenceAfter: 0,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
      saveBytes: 0,
      tensionAfter: Math.round(s.directorState?.tension ?? 12),
    };
  }

  const existingBytes = getWave53Utf8Bytes(
    JSON.stringify(
      encodeCompactRivalGeopoliticsForSave(
        decoded,
        getPersistedRivalGeopoliticsDay(persisted, decoded),
        false
      )
    )
  );
  const res = recordCrusadeRaidOutcome(decoded, raidAlertId, survived, day);
  if (!res.ok) {
    return {
      ...res,
      saveBytes: existingBytes,
      tensionAfter: Math.round(s.directorState?.tension ?? 12),
    };
  }

  applyBoundedAwakeColonyMoodDelta(s, res.moodDelta, LIVE_TOWN_FESTIVAL_MOOD_CAP);
  applyBoundedColonyFaithDelta(s, res.faithDelta);

  if (survived && res.valorPrestigeAwarded > 0) {
    const offworldDecoded = decodeCompactOffworldFromSave(
      aug.livingExpansion?.offworld ?? aug.wave50Offworld
    );
    if (offworldDecoded) {
      offworldDecoded.totalLegacyPrestige =
        Math.max(0, Math.floor(offworldDecoded.totalLegacyPrestige)) + res.valorPrestigeAwarded;
      setLiveOffworldMigrationState(s, offworldDecoded);
    }
  }

  const evalDay = Math.max(getPersistedRivalGeopoliticsDay(persisted, decoded), day);
  const saved = setLiveRivalGeopoliticsState(s, decoded, evalDay);
  const saveBytes = getWave53Utf8Bytes(JSON.stringify(saved));
  const empName = res.empireId
    ? (RIVAL_EMPIRE_CATALOG[res.empireId]?.name ?? 'Rival Empire')
    : 'Rival Empire';

  recordGeopoliticsThoughtAndChronicle(s, {
    day,
    aiCategory: 'defense',
    emitChronicle: true,
    emitWorldNews: true,
    newsCategory: 'ring',
    title: survived
      ? `Crusade Repelled: ${empName}`
      : `Crusade Breach: ${empName}`,
    headline:
      res.chronicleEntry ??
      (survived
        ? `Colony defenders repelled ${empName}'s Crusade Raid.`
        : `${empName}'s Crusade Raid breached outer defenses.`),
    plan: `w53-geo-raid-outcome-${raidAlertId}-d${day}`,
    situation: `Day ${day} perimeter battle against ${empName} crusaders concluded.`,
    decision: survived
      ? `Archive +${res.valorPrestigeAwarded} Valor Prestige from defeating ${empName}'s full-strength Crusade`
      : `Assess perimeter losses and reinforce defenses against ${empName}`,
    outcome: res.aiMindEntry ?? buildRivalGeopoliticsAiMindDigest(decoded),
  });

  return {
    ...res,
    saveBytes,
    tensionAfter: Math.round(s.directorState?.tension ?? 12),
  };
}

/**
 * Daily deterministic live stepper for Wave 53 Rival Empire Geopolitics.
 * - Strictly untouched on Day 1-13 (0 bytes written, 0 state mutations).
 * - Respects Suite 61 `s.care.active` silence and O(1) per-day idempotency (30Hz === 60Hz).
 * - Steps `stepRivalGeopoliticsDaily` using live colony metrics (pop, wealth, ideoligion,
 *   daughter colonies, alien blueprints), logs major headlines into `state.worldNews` /
 *   AI Mind, and escalates unaddressed/defied Crusade Raid alerts into authentic raid
 *   pressure with ZERO enemy nerfs.
 */
export function stepLiveRivalGeopoliticsDaily(
  s: GameState
): LiveRivalGeopoliticsStepResult | null {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.rivalGeopolitics;

  // Strictly untouched on Day 1-13
  if (day < LIVE_RIVAL_GEOPOLITICS_START_DAY && !persisted) {
    return null;
  }

  // Suite 61 active care silence guard
  if (s.care?.active) {
    return null;
  }

  const decoded = decodeCompactRivalGeopoliticsFromSave(persisted);
  const lastEvalDay = getPersistedRivalGeopoliticsDay(persisted, decoded);

  // O(1) per-day idempotency guard for exact 30Hz === 60Hz parity
  if (decoded && day <= lastEvalDay) {
    return null;
  }

  const initializedNow = !decoded;
  const core = decoded ?? createRivalGeopoliticsState(deriveRivalGeopoliticsSeed(s), day);
  const metrics = computeLiveColonyGeopoliticsMetrics(s, day);
  const dailyRes = stepRivalGeopoliticsDaily(core, metrics);

  applyBoundedAwakeColonyMoodDelta(s, dailyRes.moodDelta, LIVE_TOWN_FESTIVAL_MOOD_CAP);
  applyBoundedColonyFaithDelta(s, dailyRes.faithDelta);

  let worldNewsPublished = 0;
  let tensionAfter = Math.round(s.directorState?.tension ?? 12);

  // Escalate newly triggered expired-ultimatum Crusade Raids into authentic raid pressure (ZERO enemy nerfs!)
  for (const raidAlert of dailyRes.triggeredRaids) {
    tensionAfter = escalateLiveCrusadeRaidPressure(s, raidAlert, day, true);
    worldNewsPublished += 1;
  }

  // Maintain steady authentic pressure while any unaddressed/defied Crusade Raid alert remains active
  if (dailyRes.triggeredRaids.length === 0 && core.activeRaidAlerts.length > 0) {
    tensionAfter = escalateLiveCrusadeRaidPressure(s, core.activeRaidAlerts[0], day, false);
  }

  // Publish major geopolitical headlines (Coalition formed, Missionary wave, Crusade Ultimatum, Crusade Raid)
  let primaryHeadlineEvent: GeopoliticsDailyEvent | null = null;
  for (const ev of dailyRes.events) {
    if (
      ev.kind === 'bloc_formed' ||
      ev.kind === 'missionary' ||
      ev.kind === 'ultimatum' ||
      ev.kind === 'crusade_raid'
    ) {
      if (ev.kind !== 'crusade_raid') {
        if (pushWave53WorldNews(s, `Day ${day}: ${ev.summary}`)) {
          worldNewsPublished += 1;
        }
      }
      if (ev.kind === 'ultimatum') {
        const ult = dailyRes.newUltimatums.find((u) => u.empireId === ev.empireId);
        addAlert(
          s,
          `Crusade Ultimatum: ${ult?.empireName ?? 'Rival Empire'}`,
          toPlainWave53English(ev.summary, 160),
          'warn'
        );
      }
      if (
        !primaryHeadlineEvent ||
        ev.kind === 'crusade_raid' ||
        (ev.kind === 'ultimatum' && primaryHeadlineEvent.kind !== 'crusade_raid') ||
        (ev.kind === 'bloc_formed' && primaryHeadlineEvent.kind === 'missionary')
      ) {
        primaryHeadlineEvent = ev;
      }
    }
  }

  if (primaryHeadlineEvent) {
    const titleByKind: Record<string, string> = {
      crusade_raid: 'Crusade Raid Inbound',
      ultimatum: 'Rival Crusade Ultimatum',
      bloc_formed: 'Frontier Coalition Formed',
      missionary: 'Ideoligion Missionaries Arrived',
    };
    recordGeopoliticsThoughtAndChronicle(s, {
      day,
      aiCategory:
        primaryHeadlineEvent.kind === 'crusade_raid' || primaryHeadlineEvent.kind === 'ultimatum'
          ? 'defense'
          : 'diplomacy',
      emitChronicle:
        primaryHeadlineEvent.kind === 'crusade_raid' ||
        primaryHeadlineEvent.kind === 'ultimatum' ||
        primaryHeadlineEvent.kind === 'bloc_formed',
      emitWorldNews: false, // already pushed above to prevent duplicate worldNews entries
      newsCategory: primaryHeadlineEvent.kind === 'missionary' ? 'belief' : 'ring',
      title: titleByKind[primaryHeadlineEvent.kind] ?? 'Frontier Geopolitics Dispatch',
      headline: primaryHeadlineEvent.summary,
      plan: `w53-geo-${primaryHeadlineEvent.kind.replace(/_/g, '-')}-d${day}`,
      situation: `Day ${day} frontier intelligence tracked 5 rival powers (colony power ${dailyRes.colonyPowerScore}, coalition threat ${dailyRes.coalitionThreat}%).`,
      decision:
        primaryHeadlineEvent.kind === 'crusade_raid'
          ? 'Sound perimeter battle stations for full-strength Crusade defense'
          : primaryHeadlineEvent.kind === 'ultimatum'
            ? 'Evaluate Peace Summit, Tribute, or Defiance before the 3-day ultimatum deadline'
            : primaryHeadlineEvent.kind === 'missionary'
              ? 'Prepare Silver and Knowledge Books for scholarly debate or open dialogue'
              : 'Monitor shifting rival blocs and consider a Counter-Coalition Pact',
      outcome: buildRivalGeopoliticsAiMindDigest(core),
    });
  }

  const saved = setLiveRivalGeopoliticsState(s, core, day);
  const saveBytes = getWave53Utf8Bytes(JSON.stringify(saved));

  return {
    day,
    initializedNow,
    skipped: dailyRes.skipped,
    colonyPowerScore: dailyRes.colonyPowerScore,
    coalitionThreat: dailyRes.coalitionThreat,
    counterCoalitionDeterrence: dailyRes.counterCoalitionDeterrence,
    events: dailyRes.events,
    newMissionaries: dailyRes.newMissionaries,
    newUltimatums: dailyRes.newUltimatums,
    triggeredRaids: dailyRes.triggeredRaids,
    worldNewsPublished,
    tensionAfter,
    saveBytes,
  };
}

// ============================================================================
// Wave 62 Track 1 — Live RimWorld Medical Disease/Immunity, Bionic Surgery,
// 7-Tier Quality Masterwork & Mood/Mental Breaks/Joy Variety/Room Impressiveness
// Bridge (Day 8+ Lazy, 30Hz === 60Hz Bit-Exact, zero non-seeded RNG, <= 900 B each)
// ============================================================================

export const LIVE_MED_MOOD_START_DAY = 8;
export const LIVE_MED_QUAL_MAX_SAVE_BYTES = 900;
export const LIVE_MOOD_MENTAL_MAX_SAVE_BYTES = 900;
export const LIVE_DISEASE_OUTBREAK_COOLDOWN_DAYS = 7;

export const LIVE_TEND_MEDICINE_COST: Readonly<Record<MedicineTier, number>> = Object.freeze({
  herbal: 1,
  industrial: 1,
  glitterworld: 2,
});

export interface LiveCraftResourceCost {
  readonly steel: number;
  readonly wood: number;
  readonly component: number;
  readonly silver: number;
}

export const LIVE_CRAFT_CATEGORY_COSTS: Readonly<Record<CraftItemCategory, LiveCraftResourceCost>> =
  Object.freeze({
    weapon: Object.freeze({ steel: 35, wood: 10, component: 1, silver: 0 }),
    armor: Object.freeze({ steel: 45, wood: 0, component: 1, silver: 0 }),
    bed: Object.freeze({ steel: 10, wood: 35, component: 0, silver: 0 }),
    sculpture: Object.freeze({ steel: 0, wood: 40, component: 0, silver: 15 }),
    apparel: Object.freeze({ steel: 15, wood: 20, component: 0, silver: 10 }),
    bionic: Object.freeze({ steel: 55, wood: 0, component: 3, silver: 120 }),
  });

export interface CompactLiveRimworldMedQualSave {
  v: number;
  s: number;
  d: number;
  c: string;
  q: number;
  st: number[];
  ac: unknown[];
  bi: unknown[];
  ft: unknown[];
  aw: unknown[];
  ev: unknown[];
  /** Last bridge daily evaluation integer day (for O(1) 30Hz === 60Hz idempotency). */
  ld?: number;
  /** Last periodic outbreak integer day (for fair cooldown). */
  od?: number;
}

export interface CompactLiveRimworldMoodMentalSave {
  v: number;
  s: number;
  d: number;
  st: number[];
  co: unknown[];
  rm: unknown[];
  ch: unknown[];
  /** Last bridge daily evaluation integer day (for O(1) 30Hz === 60Hz idempotency). */
  ld?: number;
}

export interface LiveDiseaseOutbreakResult {
  ok: boolean;
  colonistId: string | null;
  colonistName: string | null;
  diseaseId: DiseaseId | null;
  diseaseLabel: string | null;
  lethal: boolean;
  day: number;
  summary: string;
  saveBytes: number;
}

export interface LiveTendColonistDiseaseOptions {
  diseaseId?: DiseaseId;
  medicineTier?: MedicineTier;
  doctorPawnId?: string;
}

export interface LiveTendColonistDiseaseResult {
  ok: boolean;
  colonistId: string;
  colonistName: string;
  diseaseId: DiseaseId | null;
  diseaseLabel: string | null;
  medicineTier: MedicineTier;
  medicineLabel: string;
  medicineCostPaid: number;
  tendQuality: number;
  inHospitalBed: boolean;
  hasVitalsMonitor: boolean;
  cleanRoom: boolean;
  doctorName: string;
  summary: string;
  saveBytes: number;
}

export interface LiveBionicSurgeryOptions {
  doctorPawnId?: string;
  medicineTier?: MedicineTier;
}

export interface LiveBionicSurgeryResult {
  ok: boolean;
  outcome: SurgeryOutcomeKind;
  outcomeLabel: string;
  installed: boolean;
  colonistId: string;
  colonistName: string;
  implantId: BionicImplantId;
  implantLabel: string;
  successChance: number;
  roll: number;
  inspiredSurgeryUsed: boolean;
  costPaid: SurgeryResourceCost;
  injuryDamage: number;
  recoveryDays: number;
  colonistBonuses: BionicStatBonuses;
  summary: string;
  saveBytes: number;
}

export interface LiveCraftQualityItemOptions {
  itemName: string;
  itemCategory: CraftItemCategory;
  crafterPawnId?: string;
  baseMarketValue?: number;
  milestone?: string;
  commemoratedColonist?: string;
  costOverride?: Partial<LiveCraftResourceCost>;
}

export interface LiveCraftQualityItemResult {
  ok: boolean;
  itemName: string;
  itemCategory: CraftItemCategory;
  categoryLabel: string;
  crafterId: string | null;
  crafterName: string;
  quality: CraftQualityTier | null;
  qualityLabel: string | null;
  baseQuality: CraftQualityTier | null;
  inspiredCreativityUsed: boolean;
  costPaid: LiveCraftResourceCost;
  marketValue: number;
  buyPrice: number;
  sellPrice: number;
  engraving: ArtEngraving | null;
  summary: string;
  saveBytes: number;
}

export interface LiveMedMoodDailyStepResult {
  day: number;
  initializedNow: boolean;
  outbreakTriggered: LiveDiseaseOutbreakResult | null;
  autoTendsPerformed: number;
  medicineConsumed: number;
  curedCases: number;
  fatalCases: number;
  roomsEvaluated: number;
  joySessionsLogged: number;
  breaksTriggered: number;
  catharsisGranted: number;
  inspirationsTriggered: number;
  mealsBinged: number;
  structureDamageHp: number;
  medQualSaveBytes: number;
  moodMentalSaveBytes: number;
}

export interface LiveMedMoodUiSnapshot {
  initialized: boolean;
  unlocked: boolean;
  unlockDay: number;
  day: number;
  headline: string;
  medical: {
    activeCases: Array<{
      colonistId: string;
      colonistName: string;
      diseaseId: DiseaseId;
      diseaseLabel: string;
      lethal: boolean;
      severity: number;
      immunity: number;
      severityPercent: number;
      immunityPercent: number;
      tendedToday: boolean;
      tendQualityPercent: number;
      raceStatus: 'winning' | 'close' | 'critical' | 'chronic';
      statusLabel: string;
    }>;
    bionics: Array<{
      colonistId: string;
      colonistName: string;
      implants: BionicImplantId[];
      implantLabels: string[];
      bonuses: BionicStatBonuses;
    }>;
    fatalities: Array<{
      colonistId: string;
      colonistName: string;
      diseaseId: DiseaseId;
      diseaseLabel: string;
      day: number;
    }>;
    masterworks: Array<{
      itemName: string;
      itemCategory: CraftItemCategory;
      categoryLabel: string;
      quality: Extract<CraftQualityTier, 'excellent' | 'masterwork' | 'legendary'>;
      qualityLabel: string;
      crafterName: string;
      day: number;
      title: string;
      description: string;
    }>;
    stats: MedicalQualityStats;
    digest: MedicalQualityDigest;
  };
  mood: {
    rooms: RoomImpressivenessReport[];
    colonists: Array<{
      colonistId: string;
      colonistName: string;
      joyLevel: number;
      distinctJoyKinds: number;
      joyVarietyMoodDelta: number;
      topToleranceKind: JoyKind;
      topToleranceLabel: string;
      topTolerancePct: number;
      topFreshness: JoyFreshnessLabel;
      joyTolerance: Record<JoyKind, number>;
      activeBreak: ActiveMentalBreak | null;
      catharsis: ActiveCatharsis | null;
      inspiration: ActiveInspiration | null;
      insultPenalty: number;
    }>;
    activeBreaksCount: number;
    activeCatharsisCount: number;
    activeInspirationsCount: number;
    averageJoyLevel: number;
    averageRoomScore: number;
    bestRoomLabel: string | null;
    digest: MoodMentalDigest;
  };
  saveBytes: {
    medQual: number;
    moodMental: number;
    total: number;
  };
}

function toPlainWave62English(text: string, maxLen = 160): string {
  return toPlainWave53English(text, maxLen);
}

function deriveMedQualSeed(s: GameState): number {
  return ((deriveWorldSeed(s) ^ 0x62a1d301) >>> 0) || 6201;
}

function deriveMoodMentalSeed(s: GameState): number {
  return ((deriveWorldSeed(s) ^ 0x62b2e402) >>> 0) || 6202;
}

function quantizedBridgeTimeForDay(s: GameState, day: number): number {
  const hourInt = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 10)));
  return Math.round((Math.max(1, day) - 1) * SECONDS_PER_DAY + hourInt * (SECONDS_PER_DAY / 24));
}

function upsertLiveMedMoodThought(
  pawn: Pawn,
  id: string,
  label: string,
  moodDelta: number,
  durationSec: number,
  baseQuantizedTime: number
): void {
  if (!Array.isArray(pawn.thoughts)) pawn.thoughts = [];
  const cleanLabel = toPlainWave62English(label, 48);
  const expiresAt = Math.round(baseQuantizedTime + durationSec);
  const existing = pawn.thoughts.find((t) => t.id === id);
  if (existing) {
    existing.label = cleanLabel;
    existing.moodDelta = moodDelta;
    existing.expiresAt = Math.max(existing.expiresAt, expiresAt);
  } else {
    pawn.thoughts.push({ id, label: cleanLabel, moodDelta, expiresAt });
    if (pawn.thoughts.length > 14) {
      pawn.thoughts.splice(0, pawn.thoughts.length - 14);
    }
  }
}

function inferMedQualOutbreakDay(
  state: Readonly<RimworldMedicalQualityState>,
  explicitOd: number
): number {
  let latest = Math.max(0, Math.floor(explicitOd));
  for (const c of state.activeCases) {
    if (c.contractedDay > latest) latest = Math.floor(c.contractedDay);
  }
  for (const e of state.recentEvents) {
    if (e.kind === 'disease' && e.day > latest) latest = Math.floor(e.day);
  }
  for (const f of state.fatalities) {
    if (f.day > latest) latest = Math.floor(f.day);
  }
  return latest;
}

function decodeCompactRimworldMedQualFromSave(
  saved: unknown
): { state: RimworldMedicalQualityState; lastEvalDay: number; lastOutbreakDay: number } | null {
  if (!saved) return null;
  try {
    let rawObj: Record<string, unknown> | null = null;
    if (typeof saved === 'string') {
      if (!saved.trim().startsWith('{')) return null;
      const parsed = JSON.parse(saved) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) rawObj = parsed;
    } else if (typeof saved === 'object' && !Array.isArray(saved)) {
      rawObj = saved as Record<string, unknown>;
    }
    if (!rawObj) return null;

    let payloadObj: Record<string, unknown> = rawObj;
    let outerDay: number | null = null;
    let outerOd = 0;

    if ('p' in rawObj && rawObj.p !== undefined) {
      if (typeof rawObj.d === 'number' && Number.isFinite(rawObj.d)) {
        outerDay = Math.max(0, Math.floor(rawObj.d));
      }
      if (typeof rawObj.od === 'number' && Number.isFinite(rawObj.od)) {
        outerOd = Math.max(0, Math.floor(rawObj.od));
      }
      if (typeof rawObj.p === 'string') {
        const inner = JSON.parse(rawObj.p) as Record<string, unknown>;
        if (!inner || typeof inner !== 'object' || Array.isArray(inner)) return null;
        payloadObj = inner;
      } else if (rawObj.p && typeof rawObj.p === 'object' && !Array.isArray(rawObj.p)) {
        payloadObj = rawObj.p as Record<string, unknown>;
      } else {
        return null;
      }
    }

    let state: RimworldMedicalQualityState;
    if (Array.isArray(payloadObj.st)) {
      state = deserializeMedicalQualityFromSave(JSON.stringify(payloadObj));
    } else if (Array.isArray(payloadObj.activeCases) && payloadObj.stats) {
      state = deserializeMedicalQualityFromSave(
        serializeMedicalQualityForSave(payloadObj as unknown as RimworldMedicalQualityState)
      );
    } else {
      return null;
    }

    const rawLd =
      typeof payloadObj.ld === 'number' && Number.isFinite(payloadObj.ld)
        ? Math.max(0, Math.floor(payloadObj.ld))
        : typeof rawObj.ld === 'number' && Number.isFinite(rawObj.ld)
          ? Math.max(0, Math.floor(rawObj.ld))
          : outerDay !== null
            ? outerDay
            : state.day;

    const rawOd = Math.max(
      outerOd,
      typeof payloadObj.od === 'number' && Number.isFinite(payloadObj.od)
        ? Math.max(0, Math.floor(payloadObj.od))
        : 0,
      typeof rawObj.od === 'number' && Number.isFinite(rawObj.od)
        ? Math.max(0, Math.floor(rawObj.od))
        : 0
    );

    return {
      state,
      lastEvalDay: rawLd,
      lastOutbreakDay: inferMedQualOutbreakDay(state, rawOd),
    };
  } catch {
    return null;
  }
}

function encodeCompactRimworldMedQualForSave(
  core: Readonly<RimworldMedicalQualityState>,
  meta: { lastEvalDay: number; lastOutbreakDay?: number },
  aggressivePrune = false
): CompactLiveRimworldMedQualSave {
  const byteLimit = aggressivePrune ? 540 : 880;
  const maxEv = aggressivePrune ? 1 : 2;
  const maxFt = aggressivePrune ? 1 : 3;
  const maxAw = aggressivePrune ? 2 : 3;
  const maxEvLen = aggressivePrune ? 44 : 64;

  const trimmed: RimworldMedicalQualityState = {
    ...core,
    colonyName: toPlainWave62English(core.colonyName, 16),
    activeCases: core.activeCases.slice(0, 8).map((c) => ({
      ...c,
      colonistName: toPlainWave62English(c.colonistName, aggressivePrune ? 12 : 16),
    })),
    bionicLoadouts: core.bionicLoadouts
      .filter((b) => b.implants.length > 0)
      .slice(0, aggressivePrune ? 8 : 12)
      .map((b) => ({
        ...b,
        colonistName: toPlainWave62English(b.colonistName, aggressivePrune ? 12 : 16),
        implants: [...b.implants],
      })),
    fatalities: core.fatalities.slice(-maxFt).map((f) => ({
      ...f,
      colonistName: toPlainWave62English(f.colonistName, 14),
    })),
    artWorks: core.artWorks.slice(-maxAw).map((w) => ({
      ...w,
      itemName: toPlainWave62English(w.itemName, 18),
      crafterName: toPlainWave62English(w.crafterName, 14),
      colonyName: toPlainWave62English(w.colonyName, 14),
      milestone: toPlainWave62English(w.milestone, aggressivePrune ? 18 : 28),
      commemoratedColonist: toPlainWave62English(w.commemoratedColonist, 14),
    })),
    recentEvents: core.recentEvents.slice(-maxEv).map((e) => ({
      ...e,
      text: toPlainWave62English(e.text, maxEvLen),
    })),
  };

  const payload = JSON.parse(
    serializeMedicalQualityForSave(trimmed)
  ) as CompactLiveRimworldMedQualSave;
  payload.ld = Math.max(0, Math.floor(meta.lastEvalDay));
  const od = inferMedQualOutbreakDay(core, meta.lastOutbreakDay ?? 0);
  if (od > 0) payload.od = od;

  const measure = (): number => getLivingExpansionByteLength(payload);
  let bytes = measure();

  // Progressive byte-budget compaction preserving active cases & bionics first
  while (bytes > byteLimit && Array.isArray(payload.ev) && payload.ev.length > 0) {
    payload.ev.shift();
    bytes = measure();
  }
  if (bytes > byteLimit && Array.isArray(payload.aw)) {
    for (const row of payload.aw) {
      if (Array.isArray(row)) {
        if (typeof row[7] === 'string' && row[7].length > 0) row[7] = '';
        if (typeof row[8] === 'string' && row[8].length > 10) row[8] = row[8].slice(0, 10).trim();
        if (typeof row[5] === 'string' && row[5].length > 10) row[5] = row[5].slice(0, 10).trim();
      }
    }
    bytes = measure();
  }
  while (bytes > byteLimit && Array.isArray(payload.ft) && payload.ft.length > 1) {
    payload.ft.shift();
    bytes = measure();
  }
  while (bytes > byteLimit && Array.isArray(payload.aw) && payload.aw.length > 1) {
    payload.aw.shift();
    bytes = measure();
  }
  if (bytes > byteLimit && Array.isArray(payload.ft) && payload.ft.length > 0) {
    payload.ft = [];
    bytes = measure();
  }
  if (bytes > byteLimit && Array.isArray(payload.aw) && payload.aw.length > 0) {
    payload.aw = [];
    bytes = measure();
  }
  if (bytes > byteLimit && Array.isArray(payload.bi)) {
    for (const row of payload.bi) {
      if (Array.isArray(row) && typeof row[1] === 'string' && row[1].length > 10) {
        row[1] = row[1].slice(0, 10).trim();
      }
    }
    bytes = measure();
  }
  if (bytes > byteLimit && Array.isArray(payload.ac)) {
    for (const row of payload.ac) {
      if (Array.isArray(row) && typeof row[1] === 'string' && row[1].length > 10) {
        row[1] = row[1].slice(0, 10).trim();
      }
    }
    bytes = measure();
  }

  return payload;
}

function trimCompactRimworldMedQualStage2(
  src: CompactLiveRimworldMedQualSave,
  clearAllHistory: boolean
): CompactLiveRimworldMedQualSave {
  const next: CompactLiveRimworldMedQualSave = {
    ...src,
    ev: clearAllHistory
      ? []
      : Array.isArray(src.ev)
        ? src.ev.slice(-1).map((row) =>
            Array.isArray(row) && typeof row[2] === 'string' && row[2].length > 42
              ? [row[0], row[1], row[2].slice(0, 42).trim()]
              : row
          )
        : [],
    ft: Array.isArray(src.ft) ? src.ft.slice(-(clearAllHistory ? 1 : 2)) : [],
    aw: Array.isArray(src.aw)
      ? src.aw.slice(-(clearAllHistory ? 1 : 2)).map((row) => {
          if (!Array.isArray(row)) return row;
          const copy = [...row];
          if (clearAllHistory && typeof copy[7] === 'string') copy[7] = '';
          return copy;
        })
      : [],
  };
  return next;
}

function decodeCompactRimworldMoodMentalFromSave(
  saved: unknown
): { state: RimworldMoodMentalState; lastEvalDay: number } | null {
  if (!saved) return null;
  try {
    let rawObj: Record<string, unknown> | null = null;
    if (typeof saved === 'string') {
      if (!saved.trim().startsWith('{')) return null;
      const parsed = JSON.parse(saved) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) rawObj = parsed;
    } else if (typeof saved === 'object' && !Array.isArray(saved)) {
      rawObj = saved as Record<string, unknown>;
    }
    if (!rawObj) return null;

    let payloadObj: Record<string, unknown> = rawObj;
    let outerDay: number | null = null;

    if ('p' in rawObj && rawObj.p !== undefined) {
      if (typeof rawObj.d === 'number' && Number.isFinite(rawObj.d)) {
        outerDay = Math.max(0, Math.floor(rawObj.d));
      }
      if (typeof rawObj.p === 'string') {
        const inner = JSON.parse(rawObj.p) as Record<string, unknown>;
        if (!inner || typeof inner !== 'object' || Array.isArray(inner)) return null;
        payloadObj = inner;
      } else if (rawObj.p && typeof rawObj.p === 'object' && !Array.isArray(rawObj.p)) {
        payloadObj = rawObj.p as Record<string, unknown>;
      } else {
        return null;
      }
    }

    let state: RimworldMoodMentalState;
    if (Array.isArray(payloadObj.st) && Array.isArray(payloadObj.co)) {
      state = deserializeMoodMentalFromSave(payloadObj);
    } else if (Array.isArray(payloadObj.colonists) && Array.isArray(payloadObj.rooms)) {
      state = deserializeMoodMentalFromSave(
        serializeMoodMentalForSave(payloadObj as unknown as RimworldMoodMentalState)
      );
    } else {
      return null;
    }

    const lastEvalDay =
      typeof payloadObj.ld === 'number' && Number.isFinite(payloadObj.ld)
        ? Math.max(0, Math.floor(payloadObj.ld))
        : typeof rawObj.ld === 'number' && Number.isFinite(rawObj.ld)
          ? Math.max(0, Math.floor(rawObj.ld))
          : outerDay !== null
            ? outerDay
            : Math.floor(state.day);

    return { state, lastEvalDay };
  } catch {
    return null;
  }
}

function moodColonistPriority(c: Readonly<ColonistMoodMentalRecord>): number {
  let score = 0;
  if (c.activeBreak) score += 1000;
  if (c.inspiration) score += 600;
  if (c.catharsis) score += 400;
  if (c.insultRemainingDays > 0) score += 150;
  if (c.breakStress > 0) score += Math.min(100, c.breakStress);
  const maxTol = Math.max(...JOY_KINDS.map((k) => c.joyTolerance[k] ?? 0));
  score += maxTol * 0.5;
  return score;
}

function encodeCompactRimworldMoodMentalForSave(
  core: Readonly<RimworldMoodMentalState>,
  meta: { lastEvalDay: number },
  aggressivePrune = false
): CompactLiveRimworldMoodMentalSave {
  const byteLimit = aggressivePrune ? 520 : 880;
  const maxCols = aggressivePrune ? 5 : 8;
  const maxRooms = aggressivePrune ? 4 : 5;
  const maxCh = aggressivePrune ? 1 : 2;
  const maxNameLen = aggressivePrune ? 12 : 16;
  const maxRoomNameLen = aggressivePrune ? 14 : 18;
  const maxChLen = aggressivePrune ? 44 : 60;

  const prioritizedCols = [...core.colonists]
    .sort((a, b) => moodColonistPriority(b) - moodColonistPriority(a) || a.id.localeCompare(b.id))
    .slice(0, maxCols)
    .map((c) => {
      const roundedTol = {} as Record<JoyKind, number>;
      for (const k of JOY_KINDS) {
        roundedTol[k] = Math.round(Math.max(0, Math.min(100, c.joyTolerance[k] ?? 0)));
      }
      return {
        ...c,
        name: toPlainWave62English(c.name, maxNameLen),
        joyLevel: Math.round(Math.max(0, Math.min(100, c.joyLevel))),
        joyTolerance: roundedTol,
        breakStress: Math.round(Math.max(0, Math.min(100, c.breakStress))),
        insultPenalty: Math.round(Math.max(0, c.insultPenalty)),
        insultRemainingDays: Math.round(Math.max(0, c.insultRemainingDays) * 10) / 10,
      };
    });

  const roundedRooms = core.rooms.slice(0, maxRooms).map((r) => ({
    ...r,
    name: toPlainWave62English(r.name, maxRoomNameLen),
    area: Math.max(1, Math.round(r.area)),
    wealth: Math.max(0, Math.round(r.wealth)),
    beauty: Math.round(r.beauty * 10) / 10,
    cleanliness: Math.round(r.cleanliness * 10) / 10,
  }));

  const trimmed: RimworldMoodMentalState = {
    ...core,
    day: Math.max(1, Math.floor(core.day)),
    colonists: prioritizedCols,
    rooms: roundedRooms,
    chronicle: core.chronicle.slice(-maxCh).map((e) => ({
      ...e,
      day: Math.max(1, Math.floor(e.day)),
      text: toPlainWave62English(e.text, maxChLen),
    })),
  };

  const payload = JSON.parse(
    serializeMoodMentalForSave(trimmed)
  ) as CompactLiveRimworldMoodMentalSave;
  payload.ld = Math.max(0, Math.floor(meta.lastEvalDay));

  const isNotableCoRow = (row: unknown): boolean =>
    Array.isArray(row) && (row[6] !== 0 || row[7] !== 0 || row[8] !== 0);

  const measure = (): number => getLivingExpansionByteLength(payload);
  let bytes = measure();

  while (bytes > byteLimit && Array.isArray(payload.ch) && payload.ch.length > 0) {
    payload.ch.shift();
    bytes = measure();
  }
  if (bytes > byteLimit && Array.isArray(payload.rm)) {
    for (const row of payload.rm) {
      if (Array.isArray(row) && typeof row[1] === 'string' && row[1].length > 10) {
        row[1] = row[1].slice(0, 10).trim();
      }
    }
    bytes = measure();
  }
  if (bytes > byteLimit && Array.isArray(payload.co)) {
    for (const row of payload.co) {
      if (Array.isArray(row) && typeof row[1] === 'string' && row[1].length > 10) {
        row[1] = row[1].slice(0, 10).trim();
      }
    }
    bytes = measure();
  }
  while (bytes > byteLimit && Array.isArray(payload.rm) && payload.rm.length > 2) {
    payload.rm.pop();
    bytes = measure();
  }
  while (bytes > byteLimit && Array.isArray(payload.co) && payload.co.length > 2) {
    // Drop lowest-priority non-active colonist from the tail first
    let dropIdx = -1;
    for (let i = payload.co.length - 1; i >= 0; i--) {
      if (!isNotableCoRow(payload.co[i])) {
        dropIdx = i;
        break;
      }
    }
    if (dropIdx < 0) break;
    payload.co.splice(dropIdx, 1);
    bytes = measure();
  }
  while (bytes > byteLimit && Array.isArray(payload.rm) && payload.rm.length > 1) {
    payload.rm.pop();
    bytes = measure();
  }

  return payload;
}

function trimCompactRimworldMoodMentalStage2(
  src: CompactLiveRimworldMoodMentalSave,
  clearAllHistory: boolean
): CompactLiveRimworldMoodMentalSave {
  const isNotable = (row: unknown): boolean =>
    Array.isArray(row) && (row[6] !== 0 || row[7] !== 0 || row[8] !== 0);
  const srcCo = Array.isArray(src.co) ? src.co : [];
  const notable = srcCo.filter(isNotable);
  const calm = srcCo.filter((r) => !isNotable(r));
  const maxCols = clearAllHistory ? 3 : 4;
  const keptCo = [...notable, ...calm].slice(0, Math.max(notable.length, maxCols));
  const maxRooms = clearAllHistory ? 2 : 3;
  return {
    ...src,
    ch: clearAllHistory
      ? []
      : Array.isArray(src.ch)
        ? src.ch.slice(-1).map((row) =>
            Array.isArray(row) && typeof row[2] === 'string' && row[2].length > 40
              ? [row[0], row[1], row[2].slice(0, 40).trim()]
              : row
          )
        : [],
    rm: Array.isArray(src.rm) ? src.rm.slice(0, maxRooms) : [],
    co: keptCo,
  };
}

function trimCompactRimworldMoodMentalExtreme(
  src: CompactLiveRimworldMoodMentalSave
): CompactLiveRimworldMoodMentalSave {
  const isNotable = (row: unknown): boolean =>
    Array.isArray(row) && (row[6] !== 0 || row[7] !== 0 || row[8] !== 0);
  const srcCo = Array.isArray(src.co) ? src.co : [];
  const notable = srcCo.filter(isNotable);
  const calm = srcCo.filter((r) => !isNotable(r));
  const keptCo = notable.length > 0 ? notable : calm.slice(0, 1);
  return {
    ...src,
    ch: [],
    rm: Array.isArray(src.rm) ? src.rm.slice(0, 1) : [],
    co: keptCo,
  };
}

function persistLiveRimworldMedQual(
  s: GameState,
  core: RimworldMedicalQualityState,
  meta: { lastEvalDay: number; lastOutbreakDay?: number }
): CompactLiveRimworldMedQualSave {
  const compact = encodeCompactRimworldMedQualForSave(core, meta, false);
  const exp = ensureLivingExpansionStorage(s);
  exp.rimworldMedQual = compact;
  return compact;
}

function persistLiveRimworldMoodMental(
  s: GameState,
  core: RimworldMoodMentalState,
  meta: { lastEvalDay: number }
): CompactLiveRimworldMoodMentalSave {
  const compact = encodeCompactRimworldMoodMentalForSave(core, meta, false);
  const exp = ensureLivingExpansionStorage(s);
  exp.rimworldMoodMental = compact;
  return compact;
}

function recordMedMoodThoughtAndChronicle(
  s: GameState,
  opts: {
    day: number;
    actorId: 'chief-medical-officer' | 'colony-morale-steward';
    actorName: string;
    aiCategory: AiThoughtCategory;
    emitChronicle: boolean;
    newsCategory?: NewsCategory;
    title: string;
    headline: string;
    plan: string;
    situation: string;
    decision: string;
    outcome: string;
    actorPawn?: Pawn | null;
  }
): void {
  const day = Math.max(1, Math.floor(opts.day));
  const hour = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 12)));
  const mayor = resolveCurrentMayor(s);
  const leaderName = toPlainWave62English(mayor.name ?? 'Colony Steward', 24);
  const cleanTitle = toPlainWave62English(opts.title, 92);
  const cleanHeadline = toPlainWave62English(opts.headline, 180);
  const cleanSituation = toPlainWave62English(opts.situation, 160);
  const cleanDecision = toPlainWave62English(opts.decision, 124);
  const cleanOutcome = toPlainWave62English(opts.outcome, 160);

  let stream = getLiveAiMindStream(s);
  stream = recordAiThought(stream, {
    day,
    hour,
    actorId: opts.actorId,
    actorName: opts.actorName,
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: opts.aiCategory,
    situation: cleanSituation,
    optionsConsidered: [
      { label: cleanDecision, score: 94, chosen: true },
      {
        label: 'Wait another day before acting on medical or morale signals',
        score: 26,
        rejectedReason: 'Timely clinical care and morale stewardship prevent cascading frontier crises',
      },
    ],
    decision: cleanDecision,
    actionTaken: cleanHeadline,
    outcome: cleanOutcome,
  });
  const linkedDecisionId = stream.thoughts[stream.thoughts.length - 1]?.id;
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: opts.actorId,
    speakerName: opts.actorName,
    speakerRole: opts.actorName,
    targetName: leaderName,
    intent: 'report',
    message: cleanHeadline,
    linkedDecisionId,
  });
  stream = recordInterAiDialogue(stream, {
    day,
    hour,
    speakerId: 'colony-leader',
    speakerName: leaderName,
    speakerRole: 'Colony Leader',
    targetName: opts.actorName,
    intent: 'approval',
    message: `Acknowledged: ${cleanDecision}.`,
    linkedDecisionId,
  });
  setLiveAiMindStream(s, stream);

  if (opts.emitChronicle) {
    announceWave32Chronicle(
      s,
      cleanTitle,
      cleanHeadline,
      opts.newsCategory ?? 'house',
      opts.plan,
      opts.actorPawn
    );
  }
}

interface LiveMedicalFacilityContext {
  hasHospitalBed: boolean;
  inHospitalBed: boolean;
  hasVitalsMonitor: boolean;
  cleanRoom: boolean;
  roomCleanliness: number;
  roomLight: number;
  inBedRest: boolean;
  bestDoctorPawn: Pawn | null;
  doctorSkill: number;
  doctorName: string;
}

function assessLiveMedicalFacilities(
  s: GameState,
  patientId?: string,
  preferredDoctorId?: string
): LiveMedicalFacilityContext {
  const idx = getColonyIndex(s);
  const w = s.width;
  const medBedTiles = (idx.structureTiles.med_bed ?? []).filter(
    (t) => t.structure && t.structure.hp > 0 && !t.structure.brokenDown && !t.fire
  );

  let bestMedBedScore = -Infinity;
  let hasHospitalBed = false;
  let hasVitalsMonitor = false;
  let cleanRoom = false;
  let roomCleanliness = 0;
  let roomLight = 0.85;

  for (const t of medBedTiles) {
    hasHospitalBed = true;
    const rid = idx.roomGrid[t.y * w + t.x] ?? 0;
    const room = rid > 0 ? idx.rooms.get(rid) : undefined;
    const vitals =
      hasNearbyVitalsMonitor(s, t.x, t.y) ||
      Boolean(
        room &&
          (idx.structureTiles.multi_analyzer ?? []).some(
            (m) => (idx.roomGrid[m.y * w + m.x] ?? 0) === rid
          )
      );
    const tileFilth = t.filth ?? 0;
    const cleanVal = room
      ? Math.max(-2.0, Math.min(1.0, (room.cleanliness - 0.55) * 2.0 - room.filthCount * 0.25))
      : Math.max(-1.5, Math.min(0.4, 0.2 - tileFilth * 2.0));
    const isClean = room ? room.cleanliness >= 0.85 && room.filthCount === 0 : tileFilth <= 0.05;
    const light = room ? (room.hasLight ? 1.0 : 0.45) : 0.7;
    const score = (room?.enclosed ? 10 : 0) + (vitals ? 8 : 0) + (isClean ? 6 : 0) + cleanVal * 3 + light * 2;
    if (score > bestMedBedScore) {
      bestMedBedScore = score;
      hasVitalsMonitor = vitals;
      cleanRoom = isClean;
      roomCleanliness = Math.round(cleanVal * 100) / 100;
      roomLight = light;
    }
  }

  const hasRegularBed = idx.shelteredBeds > 0 || (idx.structureCounts.bed ?? 0) > 0;
  if (!hasHospitalBed) {
    // Check clean enclosed bedroom cleanliness if no hospital bed
    let bestBedroomClean = 0;
    let bestBedroomLight = 0.7;
    let foundBedroom = false;
    for (const room of idx.rooms.values()) {
      if (room.kind === 'bedroom' || room.kind === 'barracks') {
        const cVal = Math.max(-2.0, Math.min(0.8, (room.cleanliness - 0.55) * 2.0 - room.filthCount * 0.25));
        if (!foundBedroom || cVal > bestBedroomClean) {
          foundBedroom = true;
          bestBedroomClean = cVal;
          bestBedroomLight = room.hasLight ? 1.0 : 0.45;
          cleanRoom = room.cleanliness >= 0.88 && room.filthCount === 0;
        }
      }
    }
    roomCleanliness = Math.round(bestBedroomClean * 100) / 100;
    roomLight = bestBedroomLight;
  }

  const livingAtCamp = getLivingAtCampColonists(s).filter((p) => !p.downed);
  let bestDoctorPawn: Pawn | null = null;
  if (preferredDoctorId) {
    bestDoctorPawn = livingAtCamp.find((p) => p.id === preferredDoctorId) ?? null;
  }
  if (!bestDoctorPawn) {
    const otherDocs = livingAtCamp
      .filter((p) => p.id !== patientId)
      .sort(
        (a, b) =>
          (b.roles?.doctor ? 1 : 0) - (a.roles?.doctor ? 1 : 0) ||
          (b.skills?.medical ?? 0) - (a.skills?.medical ?? 0) ||
          a.id.localeCompare(b.id)
      );
    bestDoctorPawn = otherDocs[0] ?? livingAtCamp.find((p) => p.id === patientId) ?? null;
  }

  const doctorSkill = bestDoctorPawn
    ? Math.max(0, Math.min(20, Math.round(bestDoctorPawn.skills?.medical ?? 0)))
    : 0;
  const doctorName = bestDoctorPawn
    ? toPlainWave62English(bestDoctorPawn.name, 20)
    : 'Colony Medic';

  return {
    hasHospitalBed,
    inHospitalBed: hasHospitalBed,
    hasVitalsMonitor,
    cleanRoom,
    roomCleanliness,
    roomLight,
    inBedRest: hasHospitalBed || hasRegularBed,
    bestDoctorPawn,
    doctorSkill,
    doctorName,
  };
}

function resolveAutoTendMedicineTier(
  s: GameState,
  inHospitalBed: boolean
): MedicineTier | null {
  const medAvail = Math.max(0, Math.floor(s.resources?.medicine ?? 0));
  if (medAvail < 1) return null;
  const idx = getColonyIndex(s);
  if (
    inHospitalBed &&
    medAvail >= 4 &&
    (Boolean(s.research?.unlocked?.starship) || (idx.structureCounts.xeno_lab ?? 0) > 0)
  ) {
    return 'glitterworld';
  }
  if (
    inHospitalBed ||
    Boolean(s.research?.unlocked?.medicine_craft) ||
    (idx.structureCounts.drug_lab ?? 0) > 0
  ) {
    return 'industrial';
  }
  return 'herbal';
}

function evaluateLiveColonyRooms(s: GameState): RoomEvaluationInput[] {
  const idx = getColonyIndex(s);
  if (idx.rooms.size === 0) return [];

  const w = s.width;
  const h = s.height;

  interface RoomTileAccum {
    tileCount: number;
    wealth: number;
    beautySum: number;
    filthSum: number;
    filthTiles: number;
    stoneFloors: number;
    woodFloors: number;
    masterworks: number;
    hasDreamDome: boolean;
    hasTavern: boolean;
    hasCafe: boolean;
    hasGameHall: boolean;
    hasMedBed: boolean;
    hasTable: boolean;
  }

  const accums = new Map<number, RoomTileAccum>();
  const ensureAccum = (rid: number): RoomTileAccum => {
    let a = accums.get(rid);
    if (!a) {
      a = {
        tileCount: 0,
        wealth: 0,
        beautySum: 0,
        filthSum: 0,
        filthTiles: 0,
        stoneFloors: 0,
        woodFloors: 0,
        masterworks: 0,
        hasDreamDome: false,
        hasTavern: false,
        hasCafe: false,
        hasGameHall: false,
        hasMedBed: false,
        hasTable: false,
      };
      accums.set(rid, a);
    }
    return a;
  };

  for (let y = 0; y < h; y++) {
    const row = s.tiles[y];
    const rowOffset = y * w;
    for (let x = 0; x < w; x++) {
      const rid = idx.roomGrid[rowOffset + x];
      if (rid <= 0) continue;
      const t = row[x];
      const a = ensureAccum(rid);
      a.tileCount += 1;
      if (t.terrain === 'stone_floor') {
        a.stoneFloors += 1;
        a.wealth += 28;
        a.beautySum += 1.4;
      } else if (t.terrain === 'wood_floor') {
        a.woodFloors += 1;
        a.wealth += 14;
        a.beautySum += 0.8;
      } else {
        a.beautySum -= 0.4;
      }
      const filth = t.filth ?? 0;
      if (filth > 0.05) {
        a.filthSum += filth;
        a.filthTiles += 1;
        a.beautySum -= filth * 4.0;
      }
      const st = t.structure;
      if (st && st.hp > 0) {
        switch (st.type) {
          case 'med_bed':
            a.hasMedBed = true;
            a.wealth += 320;
            a.beautySum += 0.8;
            break;
          case 'bed':
            a.wealth += 150;
            a.beautySum += 0.6;
            break;
          case 'table':
            a.hasTable = true;
            a.wealth += 120;
            a.beautySum += 0.9;
            break;
          case 'tavern_bar':
            a.hasTavern = true;
            a.wealth += 380;
            a.beautySum += 2.2;
            break;
          case 'hearth_cafe':
            a.hasCafe = true;
            a.wealth += 360;
            a.beautySum += 2.4;
            break;
          case 'game_hall':
            a.hasGameHall = true;
            a.wealth += 340;
            a.beautySum += 2.0;
            break;
          case 'dream_dome':
            a.hasDreamDome = true;
            a.wealth += 980;
            a.beautySum += 5.5;
            break;
          case 'multi_analyzer':
            a.wealth += 520;
            a.beautySum += 1.2;
            break;
          case 'school_desk':
            a.wealth += 180;
            a.beautySum += 1.1;
            break;
          case 'lamp':
          case 'sun_lamp':
            a.wealth += 75;
            a.beautySum += 0.7;
            break;
          case 'heater':
          case 'cooler':
            a.wealth += 130;
            a.beautySum += 0.3;
            break;
          case 'shelf':
          case 'tool_cabinet':
            a.wealth += 90;
            a.beautySum += 0.4;
            break;
          default:
            a.wealth += 110;
            break;
        }
        if (st.quality === 'masterwork') {
          a.masterworks += 1;
          a.wealth += 420;
          a.beautySum += 3.2;
        }
      }
    }
  }

  const sculptureCount = s.sculptures?.length ?? 0;
  const sculptureWealthBoost = (s.sculptures ?? []).reduce(
    (sum, sc) => sum + Math.max(0, Math.round(sc?.silverValue ?? 0)),
    0
  );
  const sculptureBeautyBoost = (s.sculptures ?? []).reduce(
    (sum, sc) => sum + Math.max(0, sc?.beauty ?? 0),
    0
  );

  const byRole = new Map<RoomRole, { score: number; input: RoomEvaluationInput }>();

  for (const [rid, room] of idx.rooms.entries()) {
    if (!room.enclosed || room.tileCount < 2) continue;
    const acc = accums.get(rid);
    if (!acc || acc.tileCount <= 0) continue;

    let role: RoomRole | null = null;
    let roomName = '';
    if (acc.hasDreamDome) {
      role = 'throne_room';
      roomName = 'Dream Dome Hall';
    } else if (room.kind === 'hospital' || acc.hasMedBed) {
      role = 'hospital';
      roomName = 'Colony Hospital';
    } else if (room.kind === 'tavern' || room.kind === 'cafe' || room.kind === 'entertainment') {
      role = 'rec_room';
      roomName = acc.hasTavern
        ? 'Frontier Tavern'
        : acc.hasCafe
          ? 'Hearth Cafe'
          : 'Recreation Hall';
    } else if (room.kind === 'dining' || (room.kind === 'kitchen' && acc.hasTable)) {
      role = 'dining_room';
      roomName = 'Dining Hall';
    } else if (room.kind === 'bedroom' || room.kind === 'barracks') {
      role = 'bedroom';
      roomName = room.kind === 'bedroom' ? 'Private Bedroom' : 'Colony Quarters';
    } else if (
      acc.masterworks >= 1 &&
      acc.stoneFloors >= Math.ceil(acc.tileCount * 0.5) &&
      acc.tileCount >= 9
    ) {
      role = 'throne_room';
      roomName = 'Council Hall';
    }
    if (!role) continue;

    const avgFilth = acc.filthSum / acc.tileCount;
    const filthFraction = acc.filthTiles / acc.tileCount;
    const stoneRatio = acc.stoneFloors / acc.tileCount;
    const woodRatio = acc.woodFloors / acc.tileCount;

    let cleanliness: number;
    if (acc.filthTiles === 0 && room.filthCount === 0) {
      cleanliness =
        role === 'hospital' && stoneRatio >= 0.5
          ? 0.8
          : stoneRatio >= 0.5
            ? 0.6
            : woodRatio >= 0.5
              ? 0.35
              : 0.1;
    } else {
      cleanliness = Math.max(-4.5, 0.2 - avgFilth * 6.0 - filthFraction * 2.8);
    }

    const socialRoleBonus =
      role === 'rec_room' || role === 'dining_room' || role === 'throne_room' ? 1 : 0;
    const wealth =
      acc.wealth +
      (socialRoleBonus && sculptureCount > 0 ? Math.min(1800, Math.round(sculptureWealthBoost * 0.5)) : 0);
    const beauty =
      acc.beautySum / acc.tileCount +
      (room.hasLight ? 0.8 : -0.4) +
      (socialRoleBonus && sculptureCount > 0 ? Math.min(6, sculptureBeautyBoost * 0.12) : 0);

    const candidate: RoomEvaluationInput = {
      id: `live-${role}`,
      name: roomName,
      role,
      area: acc.tileCount,
      wealth: Math.round(wealth),
      beauty: Math.round(beauty * 10) / 10,
      cleanliness: Math.round(cleanliness * 100) / 100,
    };
    const evaluated = calculateRoomImpressiveness(candidate);
    const prev = byRole.get(role);
    // Prefer higher-value room per role (or replace if first)
    if (!prev || evaluated.score > prev.score) {
      byRole.set(role, { score: evaluated.score, input: candidate });
    }
  }

  return Array.from(byRole.values()).map((entry) => entry.input);
}

interface LiveAvailableJoyVenue {
  kind: JoyKind;
  venueQuality: number;
}

function resolveLiveJoyKindsAvailable(s: GameState): LiveAvailableJoyVenue[] {
  const idx = getColonyIndex(s);
  const venues: LiveAvailableJoyVenue[] = [];

  if (
    (idx.structureCounts.hearth_cafe ?? 0) > 0 ||
    (idx.structureCounts.campfire ?? 0) > 0 ||
    (idx.structureCounts.table ?? 0) > 0
  ) {
    venues.push({
      kind: 'social_hearth',
      venueQuality: (idx.structureCounts.hearth_cafe ?? 0) > 0 ? 1.25 : 1.0,
    });
  }
  if (
    (idx.structureCounts.tavern_bar ?? 0) > 0 ||
    (idx.structureCounts.brewery ?? 0) > 0
  ) {
    venues.push({
      kind: 'tavern_brew',
      venueQuality: (idx.structureCounts.tavern_bar ?? 0) > 0 ? 1.25 : 1.05,
    });
  }
  if (
    (idx.structureCounts.game_hall ?? 0) > 0 ||
    (idx.structureCounts.horseshoe_pin ?? 0) > 0
  ) {
    venues.push({
      kind: 'dexterity_games',
      venueQuality: (idx.structureCounts.game_hall ?? 0) > 0 ? 1.2 : 1.0,
    });
  }
  if (
    (idx.structureCounts.game_hall ?? 0) > 0 ||
    (idx.structureCounts.research_bench ?? 0) > 0 ||
    (idx.structureCounts.school_desk ?? 0) > 0
  ) {
    venues.push({
      kind: 'cerebral_chess',
      venueQuality: (idx.structureCounts.game_hall ?? 0) > 0 ? 1.2 : 1.05,
    });
  }
  if ((s.sculptures?.length ?? 0) > 0 || (idx.structureCounts.art_bench ?? 0) > 0) {
    venues.push({
      kind: 'art_gallery',
      venueQuality: (s.sculptures?.length ?? 0) >= 2 ? 1.3 : 1.1,
    });
  }
  if ((idx.structureCounts.dream_dome ?? 0) > 0) {
    venues.push({
      kind: 'cosmic_dream_dome',
      venueQuality: 1.4,
    });
  }

  // Always available outdoor trail stroll (if no indoor venues built, colonists fall back to solitary_walk and build boredom)
  if (venues.length === 0 || venues.length < 3) {
    venues.push({ kind: 'solitary_walk', venueQuality: 0.95 });
  }
  return venues;
}

function pickBiomeWeightedDisease(
  seed: number,
  day: number,
  biome: GameState['biome']
): DiseaseId {
  const weights: Array<{ id: DiseaseId; w: number }> =
    biome === 'desert'
      ? [
          { id: 'malaria', w: 100 },
          { id: 'plague', w: 80 },
          { id: 'flu', w: 60 },
          { id: 'gut_worms', w: 50 },
          { id: 'muscle_parasites', w: 40 },
        ]
      : biome === 'tundra'
        ? [
            { id: 'flu', w: 120 },
            { id: 'muscle_parasites', w: 60 },
            { id: 'gut_worms', w: 45 },
            { id: 'plague', w: 55 },
            { id: 'malaria', w: 20 },
          ]
        : [
            { id: 'flu', w: 100 },
            { id: 'plague', w: 70 },
            { id: 'malaria', w: 60 },
            { id: 'gut_worms', w: 50 },
            { id: 'muscle_parasites', w: 50 },
          ];

  const total = weights.reduce((acc, item) => acc + item.w, 0);
  const roll = deterministicUnitFloat(seed, day, 'disease-pick', biome) * total;
  let acc = 0;
  for (const item of weights) {
    acc += item.w;
    if (roll < acc) return item.id;
  }
  return weights[0].id;
}

function mapRimworldBreakToPawnBreakType(
  breakId: MentalBreakId
): Pawn['mentalBreakType'] {
  switch (breakId) {
    case 'food_binge':
      return 'food_binge';
    case 'hide_in_room':
      return 'hide_in_room';
    case 'insulting_spree':
      return 'insulting_spree';
    case 'berserk_rage':
    case 'tantrum':
      return 'berserk';
    default:
      return 'daze';
  }
}

function applyLethalDiseaseCasualty(
  s: GameState,
  fatalCase: {
    colonistId: string;
    colonistName: string;
    diseaseId: DiseaseId;
    diseaseLabel: string;
    day: number;
    severityAtDeath: number;
    immunityAtDeath: number;
  },
  baseQuantizedTime: number
): void {
  const pawn = (s.pawns ?? []).find(
    (p) => p.id === fatalCase.colonistId && p.faction === 'colony'
  );
  if (pawn && !pawn.dead) {
    pawn.hp = 0;
    pawn.bleeding = 0;
    pawn.downed = true;
    pawn.dead = true;
    pawn.illness = null;
    pawn.job = { type: 'idle', label: `Succumbed to ${fatalCase.diseaseLabel}` };

    if (!Array.isArray(s.memorials)) s.memorials = [];
    const alreadyMemorialized = s.memorials.some((m) => m.id === pawn.id);
    if (!alreadyMemorialized) {
      s.memorials.push({
        id: pawn.id,
        name: toPlainWave62English(pawn.name, 24),
        backstory: toPlainWave62English(pawn.backstory || 'Frontier Settler', 48),
        trait: toPlainWave62English(pawn.trait || 'Steadfast', 24),
        joinedDay: Math.max(1, Math.floor(pawn.lifeStats?.joinedDay ?? 1)),
        diedDay: fatalCase.day,
        causeOfDeath: `Succumbed to ${fatalCase.diseaseLabel}`,
        epitaph: `Lost to ${fatalCase.diseaseLabel} on Day ${fatalCase.day} when immunity fell short (${Math.round(fatalCase.immunityAtDeath * 100)}%).`,
      });
    }

    // Authentic grief impact on surviving fellow colonists
    for (const peer of s.pawns ?? []) {
      if (peer.faction !== 'colony' || peer.dead || peer.id === pawn.id) continue;
      upsertLiveMedMoodThought(
        peer,
        `rw_disease_grief_${pawn.id}`,
        `Grieving ${toPlainWave62English(pawn.name, 16)} (${fatalCase.diseaseLabel})`,
        -10,
        SECONDS_PER_DAY * 3,
        baseQuantizedTime
      );
      peer.mood = Math.max(5, Math.round((peer.mood ?? 65) - 8));
    }
  }

  const msg = `${toPlainWave62English(fatalCase.colonistName, 20)} succumbed to ${fatalCase.diseaseLabel} on Day ${fatalCase.day} (immunity reached ${Math.round(fatalCase.immunityAtDeath * 100)}%).`;
  addAlert(s, `Medical Fatality: ${fatalCase.diseaseLabel}`, msg, 'danger');
  recordMedMoodThoughtAndChronicle(s, {
    day: fatalCase.day,
    actorId: 'chief-medical-officer',
    actorName: 'Chief Medical Officer AI',
    aiCategory: 'medical',
    emitChronicle: true,
    newsCategory: 'house',
    title: `Infirmary Tragedy: ${fatalCase.diseaseLabel}`,
    headline: msg,
    plan: `w62-med-fatality-${fatalCase.colonistId}-d${fatalCase.day}`,
    situation: `Untreated or overwhelming ${fatalCase.diseaseLabel} pushed severity to 100% before full immunity developed.`,
    decision: 'Expand hospital beds, keep medicine stocked, and assign skilled medics immediately',
    outcome: msg,
  });
}

/**
 * Triggers a deterministic RimWorld disease outbreak on a living camp colonist (Day 8+).
 * Zero nerfs, zero non-seeded RNG, strictly untouched on Day 1-7 unless already initialized.
 */
export function triggerLiveDiseaseOutbreak(
  s: GameState,
  opts?: { colonistId?: string; diseaseId?: DiseaseId }
): LiveDiseaseOutbreakResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.rimworldMedQual;

  if (day < LIVE_MED_MOOD_START_DAY && !persisted) {
    return {
      ok: false,
      colonistId: null,
      colonistName: null,
      diseaseId: null,
      diseaseLabel: null,
      lethal: false,
      day,
      summary: `RimWorld medical outbreaks unlock on Day ${LIVE_MED_MOOD_START_DAY} (currently Day ${day}).`,
      saveBytes: 0,
    };
  }

  const decoded = decodeCompactRimworldMedQualFromSave(persisted);
  const medCore =
    decoded?.state ??
    createRimworldMedicalQualityState(
      deriveMedQualSeed(s),
      day,
      toPlainWave62English(s.colonyName || 'New Horizon', 22)
    );
  const lastEvalDay = decoded?.lastEvalDay ?? 0;

  const livingCamp = getLivingAtCampColonists(s).sort((a, b) => a.id.localeCompare(b.id));
  const targetPawn = opts?.colonistId
    ? livingCamp.find((p) => p.id === opts.colonistId) ?? null
    : livingCamp[
        Math.min(
          livingCamp.length - 1,
          Math.floor(
            deterministicUnitFloat(medCore.seed, day, 'victim-select', s.colonyName || 'col') *
              livingCamp.length
          )
        )
      ] ?? null;

  if (!targetPawn) {
    return {
      ok: false,
      colonistId: null,
      colonistName: null,
      diseaseId: null,
      diseaseLabel: null,
      lethal: false,
      day,
      summary: 'No eligible living colony settler available for medical outbreak.',
      saveBytes: persisted ? getLivingExpansionByteLength(persisted) : 0,
    };
  }

  const diseaseId =
    opts?.diseaseId && DISEASE_CATALOG[opts.diseaseId]
      ? opts.diseaseId
      : pickBiomeWeightedDisease(medCore.seed, day, s.biome);
  const res = triggerDiseaseOutbreak(medCore, {
    colonistId: targetPawn.id,
    colonistName: toPlainWave62English(targetPawn.name, 20),
    diseaseId,
    day,
    ageYears: typeof targetPawn.age === 'number' && Number.isFinite(targetPawn.age) ? targetPawn.age : 30,
  });

  if (!res.ok || !res.caseRecord || !res.disease) {
    return {
      ok: false,
      colonistId: targetPawn.id,
      colonistName: toPlainWave62English(targetPawn.name, 20),
      diseaseId,
      diseaseLabel: DISEASE_CATALOG[diseaseId]?.label ?? null,
      lethal: Boolean(DISEASE_CATALOG[diseaseId]?.lethal),
      day,
      summary: toPlainWave62English(res.summary, 140),
      saveBytes: persisted ? getLivingExpansionByteLength(persisted) : 0,
    };
  }

  targetPawn.illness = {
    name: res.disease.label,
    severity: res.caseRecord.severity,
    immunity: res.caseRecord.immunity,
  };

  const saved = persistLiveRimworldMedQual(s, medCore, {
    lastEvalDay,
    lastOutbreakDay: day,
  });
  const saveBytes = getLivingExpansionByteLength(saved);
  const headline = `${toPlainWave62English(targetPawn.name, 20)} contracted ${res.disease.label} on Day ${day}${res.disease.lethal ? ' (lethal without tending and hospital care)' : ''}.`;
  addAlert(s, `Disease Outbreak: ${res.disease.label}`, headline, res.disease.lethal ? 'warn' : 'info');
  recordMedMoodThoughtAndChronicle(s, {
    day,
    actorId: 'chief-medical-officer',
    actorName: 'Chief Medical Officer AI',
    aiCategory: 'medical',
    emitChronicle: true,
    newsCategory: 'house',
    title: `Disease Outbreak: ${res.disease.label}`,
    headline,
    plan: `w62-med-outbreak-${targetPawn.id}-${diseaseId}-d${day}`,
    situation: `${toPlainWave62English(targetPawn.name, 20)} developed ${res.disease.label} (${Math.round(res.caseRecord.severity * 100)}% initial severity).`,
    decision: `Assign a colony doctor with real medicine and a clean hospital bed to win the immunity race`,
    outcome: getMedicalQualityDigest(medCore).medicalSummary,
    actorPawn: targetPawn,
  });

  return {
    ok: true,
    colonistId: targetPawn.id,
    colonistName: toPlainWave62English(targetPawn.name, 20),
    diseaseId: res.disease.id,
    diseaseLabel: res.disease.label,
    lethal: res.disease.lethal,
    day,
    summary: headline,
    saveBytes,
  };
}

/**
 * Paid live action wrapper for tending a colonist's active RimWorld disease.
 * Deducts REAL `s.resources.medicine` atomically with strict rollback on shortfall (ZERO freebies!).
 */
export function tendLiveColonistDisease(
  s: GameState,
  colonistId: string,
  opts?: LiveTendColonistDiseaseOptions
): LiveTendColonistDiseaseResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persisted = aug.livingExpansion?.rimworldMedQual;
  const fallbackTier: MedicineTier = opts?.medicineTier ?? 'industrial';
  const fallbackLabel = MEDICINE_CATALOG[fallbackTier]?.label ?? 'Industrial Medicine';
  const existingBytes = persisted ? getLivingExpansionByteLength(persisted) : 0;

  if (day < LIVE_MED_MOOD_START_DAY && !persisted) {
    return {
      ok: false,
      colonistId,
      colonistName: toPlainWave62English(colonistId, 20),
      diseaseId: opts?.diseaseId ?? null,
      diseaseLabel: opts?.diseaseId ? DISEASE_CATALOG[opts.diseaseId]?.label ?? null : null,
      medicineTier: fallbackTier,
      medicineLabel: fallbackLabel,
      medicineCostPaid: 0,
      tendQuality: 0,
      inHospitalBed: false,
      hasVitalsMonitor: false,
      cleanRoom: false,
      doctorName: 'Colony Medic',
      summary: `RimWorld medical tending unlocks on Day ${LIVE_MED_MOOD_START_DAY} (currently Day ${day}).`,
      saveBytes: 0,
    };
  }

  const decoded = decodeCompactRimworldMedQualFromSave(persisted);
  if (!decoded) {
    return {
      ok: false,
      colonistId,
      colonistName: toPlainWave62English(colonistId, 20),
      diseaseId: opts?.diseaseId ?? null,
      diseaseLabel: opts?.diseaseId ? DISEASE_CATALOG[opts.diseaseId]?.label ?? null : null,
      medicineTier: fallbackTier,
      medicineLabel: fallbackLabel,
      medicineCostPaid: 0,
      tendQuality: 0,
      inHospitalBed: false,
      hasVitalsMonitor: false,
      cleanRoom: false,
      doctorName: 'Colony Medic',
      summary: 'No active RimWorld medical case exists for tending.',
      saveBytes: 0,
    };
  }

  const medCore = decoded.state;
  const patientPawn = (s.pawns ?? []).find((p) => p.id === colonistId && p.faction === 'colony' && !p.dead);
  const patientName = toPlainWave62English(patientPawn?.name ?? colonistId, 20);
  const fac = assessLiveMedicalFacilities(s, colonistId, opts?.doctorPawnId);

  const chosenTier: MedicineTier =
    opts?.medicineTier && MEDICINE_CATALOG[opts.medicineTier]
      ? opts.medicineTier
      : resolveAutoTendMedicineTier(s, fac.inHospitalBed) ?? 'herbal';
  const medSpec = MEDICINE_CATALOG[chosenTier];
  const medCost = LIVE_TEND_MEDICINE_COST[chosenTier];
  const availMedicine = Math.max(0, Math.floor(s.resources?.medicine ?? 0));

  if (availMedicine < medCost) {
    return {
      ok: false,
      colonistId,
      colonistName: patientName,
      diseaseId: opts?.diseaseId ?? null,
      diseaseLabel: opts?.diseaseId ? DISEASE_CATALOG[opts.diseaseId]?.label ?? null : null,
      medicineTier: chosenTier,
      medicineLabel: medSpec.label,
      medicineCostPaid: 0,
      tendQuality: 0,
      inHospitalBed: fac.inHospitalBed,
      hasVitalsMonitor: fac.hasVitalsMonitor,
      cleanRoom: fac.cleanRoom,
      doctorName: fac.doctorName,
      summary: `Insufficient Medicine to tend ${patientName} with ${medSpec.label} (need ${medCost}, have ${availMedicine}).`,
      saveBytes: existingBytes,
    };
  }

  // Clone-safe pool for pure system call; commit to s.resources ONLY on ok === true
  const pool = createMedicalSupplyPool({ [chosenTier]: 1 });
  const prevMed = s.resources.medicine;
  const res: TendDiseaseResult = tendColonistDisease(medCore, {
    colonistId,
    diseaseId: opts?.diseaseId,
    medicineTier: chosenTier,
    doctorSkill: fac.doctorSkill,
    doctorName: fac.doctorName,
    inHospitalBed: fac.inHospitalBed,
    hasVitalsMonitor: fac.hasVitalsMonitor,
    cleanRoom: fac.cleanRoom,
    medicineStock: pool,
    day,
  });

  if (!res.ok || !res.medicineConsumed || !res.diseaseId || !res.caseRecord) {
    s.resources.medicine = prevMed;
    return {
      ok: false,
      colonistId,
      colonistName: patientName,
      diseaseId: res.diseaseId,
      diseaseLabel: res.diseaseId ? DISEASE_CATALOG[res.diseaseId].label : null,
      medicineTier: chosenTier,
      medicineLabel: medSpec.label,
      medicineCostPaid: 0,
      tendQuality: 0,
      inHospitalBed: fac.inHospitalBed,
      hasVitalsMonitor: fac.hasVitalsMonitor,
      cleanRoom: fac.cleanRoom,
      doctorName: fac.doctorName,
      summary: toPlainWave62English(res.summary, 140),
      saveBytes: existingBytes,
    };
  }

  // Atomic deduction of REAL colony medicine
  s.resources.medicine = Math.max(0, prevMed - medCost);
  if (patientPawn) {
    patientPawn.illness = {
      name: DISEASE_CATALOG[res.diseaseId].label,
      severity: res.caseRecord.severity,
      immunity: res.caseRecord.immunity,
    };
  }
  if (fac.bestDoctorPawn?.lifeStats) {
    fac.bestDoctorPawn.lifeStats.patientsTended += 1;
  }

  const saved = persistLiveRimworldMedQual(s, medCore, {
    lastEvalDay: decoded.lastEvalDay,
    lastOutbreakDay: decoded.lastOutbreakDay,
  });
  const saveBytes = getLivingExpansionByteLength(saved);
  const summary = toPlainWave62English(res.summary, 150);

  recordMedMoodThoughtAndChronicle(s, {
    day,
    actorId: 'chief-medical-officer',
    actorName: 'Chief Medical Officer AI',
    aiCategory: 'medical',
    emitChronicle: false,
    title: `Medical Tending: ${DISEASE_CATALOG[res.diseaseId].label}`,
    headline: summary,
    plan: `w62-med-tend-${colonistId}-d${day}`,
    situation: `${patientName} required clinical treatment for ${DISEASE_CATALOG[res.diseaseId].label} (${Math.round(res.caseRecord.severity * 100)}% severity vs ${Math.round(res.caseRecord.immunity * 100)}% immunity).`,
    decision: `Spend ${medCost} Medicine (${medSpec.label}) with ${fac.doctorName} (Medical ${fac.doctorSkill})`,
    outcome: summary,
    actorPawn: fac.bestDoctorPawn,
  });

  return {
    ok: true,
    colonistId,
    colonistName: patientName,
    diseaseId: res.diseaseId,
    diseaseLabel: DISEASE_CATALOG[res.diseaseId].label,
    medicineTier: chosenTier,
    medicineLabel: medSpec.label,
    medicineCostPaid: medCost,
    tendQuality: res.tendQuality,
    inHospitalBed: fac.inHospitalBed,
    hasVitalsMonitor: fac.hasVitalsMonitor,
    cleanRoom: fac.cleanRoom,
    doctorName: fac.doctorName,
    summary,
    saveBytes,
  };
}

/**
 * Paid live action wrapper for RimWorld Bionic Organ Surgery.
 * Atomically verifies & deducts REAL `s.resources` (`steel`, `component`, `medicine`, `silver`)
 * with strict rollback on shortfall (ZERO freebies!). Consumes `Inspired Surgery` if held by surgeon.
 */
export function performLiveBionicSurgery(
  s: GameState,
  colonistId: string,
  implantId: BionicImplantId,
  opts?: LiveBionicSurgeryOptions
): LiveBionicSurgeryResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persistedMed = aug.livingExpansion?.rimworldMedQual;
  const zeroCost: SurgeryResourceCost = { steel: 0, component: 0, medicine: 0, silver: 0 };
  const spec = BIONIC_IMPLANT_CATALOG[implantId];
  const existingBytes = persistedMed ? getLivingExpansionByteLength(persistedMed) : 0;

  if (day < LIVE_MED_MOOD_START_DAY && !persistedMed) {
    return {
      ok: false,
      outcome: 'rejected_insufficient_resources',
      outcomeLabel: 'Locked Until Day 8',
      installed: false,
      colonistId,
      colonistName: toPlainWave62English(colonistId, 20),
      implantId,
      implantLabel: spec?.label ?? 'Unknown Implant',
      successChance: 0,
      roll: 1,
      inspiredSurgeryUsed: false,
      costPaid: zeroCost,
      injuryDamage: 0,
      recoveryDays: 0,
      colonistBonuses: { moving: 0, manipulation: 0, sight: 0, research: 0, immunity: 0 },
      summary: `Bionic surgery unlocks on Day ${LIVE_MED_MOOD_START_DAY} (currently Day ${day}).`,
      saveBytes: 0,
    };
  }

  const decodedMed = decodeCompactRimworldMedQualFromSave(persistedMed);
  const medCore =
    decodedMed?.state ??
    createRimworldMedicalQualityState(
      deriveMedQualSeed(s),
      day,
      toPlainWave62English(s.colonyName || 'New Horizon', 22)
    );

  const patientPawn = (s.pawns ?? []).find(
    (p) => p.id === colonistId && p.faction === 'colony' && !p.dead && isAtCamp(p)
  );
  const patientName = toPlainWave62English(patientPawn?.name ?? colonistId, 20);

  if (!patientPawn) {
    return {
      ok: false,
      outcome: 'rejected_invalid_implant',
      outcomeLabel: 'Patient Unavailable',
      installed: false,
      colonistId,
      colonistName: patientName,
      implantId,
      implantLabel: spec?.label ?? 'Unknown Implant',
      successChance: 0,
      roll: 1,
      inspiredSurgeryUsed: false,
      costPaid: zeroCost,
      injuryDamage: 0,
      recoveryDays: 0,
      colonistBonuses: getColonistBionicBonuses(medCore, colonistId),
      summary: `${patientName} must be alive and at camp for bionic surgery.`,
      saveBytes: existingBytes,
    };
  }

  const fac = assessLiveMedicalFacilities(s, colonistId, opts?.doctorPawnId);
  const medTier: MedicineTier =
    opts?.medicineTier && MEDICINE_CATALOG[opts.medicineTier]
      ? opts.medicineTier
      : resolveAutoTendMedicineTier(s, fac.inHospitalBed) ?? 'industrial';

  // Check if surgeon currently holds Inspired Surgery (+30% surgical safety)
  const decodedMood = decodeCompactRimworldMoodMentalFromSave(aug.livingExpansion?.rimworldMoodMental);
  let moodCore = decodedMood?.state ?? null;
  let inspiredSurgery = false;
  if (moodCore && fac.bestDoctorPawn) {
    const docRecord = moodCore.colonists.find((c) => c.id === fac.bestDoctorPawn!.id);
    if (docRecord?.inspiration?.id === 'inspired_surgery') {
      inspiredSurgery = true;
    }
  }

  // Snapshot REAL resources for atomic commit / rollback
  const beforeSteel = Math.max(0, Math.floor(s.resources?.steel ?? 0));
  const beforeComp = Math.max(0, Math.floor(s.resources?.component ?? 0));
  const beforeMed = Math.max(0, Math.floor(s.resources?.medicine ?? 0));
  const beforeSilver = Math.max(0, Math.floor(s.resources?.silver ?? 0));
  const supplies = createSurgerySupplyPool({
    steel: beforeSteel,
    component: beforeComp,
    medicine: beforeMed,
    silver: beforeSilver,
  });

  const res: BionicSurgeryResult = performBionicSurgery(medCore, {
    colonistId: patientPawn.id,
    colonistName: patientName,
    implantId,
    doctorSkill: fac.doctorSkill,
    doctorName: fac.doctorName,
    supplies,
    inHospitalBed: fac.inHospitalBed,
    hasVitalsMonitor: fac.hasVitalsMonitor,
    roomCleanliness: fac.roomCleanliness,
    roomLight: fac.roomLight,
    medicineTier: medTier,
    inspiredSurgery,
    day,
  });

  // Strict atomic rollback on any pre-flight rejection (ZERO resources deducted!)
  if (
    res.outcome === 'rejected_insufficient_resources' ||
    res.outcome === 'rejected_already_installed' ||
    res.outcome === 'rejected_invalid_implant'
  ) {
    return {
      ok: false,
      outcome: res.outcome,
      outcomeLabel: res.outcomeLabel,
      installed: false,
      colonistId: patientPawn.id,
      colonistName: patientName,
      implantId: res.implantId,
      implantLabel: res.implantLabel,
      successChance: res.successChance,
      roll: res.roll,
      inspiredSurgeryUsed: false,
      costPaid: zeroCost,
      injuryDamage: 0,
      recoveryDays: 0,
      colonistBonuses: res.colonistBonuses,
      summary: toPlainWave62English(res.summary, 150),
      saveBytes: existingBytes,
    };
  }

  // Commit REAL resource deductions atomically (applies to both success and genuine surgical failure!)
  s.resources.steel = Math.max(0, (s.resources.steel ?? 0) - res.costPaid.steel);
  s.resources.component = Math.max(0, (s.resources.component ?? 0) - res.costPaid.component);
  s.resources.medicine = Math.max(0, (s.resources.medicine ?? 0) - res.costPaid.medicine);
  s.resources.silver = Math.max(0, (s.resources.silver ?? 0) - res.costPaid.silver);

  // Consume single-use Inspired Surgery if used
  if (inspiredSurgery && moodCore && fac.bestDoctorPawn) {
    const consumed = consumeColonistInspiration(moodCore, {
      colonistId: fac.bestDoctorPawn.id,
      expectedInspiration: 'inspired_surgery',
      baseSurgerySuccessChance: Math.max(0.05, res.successChance - 0.3),
    });
    moodCore = consumed.state;
    persistLiveRimworldMoodMental(s, moodCore, {
      lastEvalDay: decodedMood?.lastEvalDay ?? 0,
    });
  }

  const baseQTime = quantizedBridgeTimeForDay(s, day);
  if (res.installed) {
    patientPawn.hasBionic = true;
    const hpBoost =
      implantId === 'bionic_heart' ||
      implantId === 'bionic_spine' ||
      implantId === 'archotech_neural_core'
        ? 15
        : 10;
    patientPawn.maxHp = Math.min(180, Math.round(patientPawn.maxHp + hpBoost));
    patientPawn.hp = Math.min(patientPawn.maxHp, Math.round(patientPawn.hp + hpBoost));
    upsertLiveMedMoodThought(
      patientPawn,
      `rw_bionic_${implantId}`,
      `${res.implantLabel} installed`,
      6,
      SECONDS_PER_DAY * 4,
      baseQTime
    );
  } else if (res.injuryDamage > 0) {
    patientPawn.hp = Math.max(5, Math.round(patientPawn.hp - res.injuryDamage));
    patientPawn.medicalRecoveryUntil = baseQTime + res.recoveryDays * 20;
    upsertLiveMedMoodThought(
      patientPawn,
      `rw_botched_surgery`,
      `Surgical trauma (${res.implantLabel})`,
      -8,
      SECONDS_PER_DAY * 2,
      baseQTime
    );
    addAlert(s, `Surgical Failure: ${res.implantLabel}`, toPlainWave62English(res.summary, 150), 'warn');
  }

  const saved = persistLiveRimworldMedQual(s, medCore, {
    lastEvalDay: decodedMed?.lastEvalDay ?? 0,
    lastOutbreakDay: decodedMed?.lastOutbreakDay ?? 0,
  });
  const saveBytes = getLivingExpansionByteLength(saved);
  const summary = toPlainWave62English(res.summary, 160);

  recordMedMoodThoughtAndChronicle(s, {
    day,
    actorId: 'chief-medical-officer',
    actorName: 'Chief Medical Officer AI',
    aiCategory: 'medical',
    emitChronicle: true,
    newsCategory: 'house',
    title: res.installed ? `Bionic Implant: ${res.implantLabel}` : `Botched Surgery: ${res.implantLabel}`,
    headline: summary,
    plan: `w62-surgery-${patientPawn.id}-${implantId}-d${day}`,
    situation: `${fac.doctorName} operated on ${patientName} (${Math.round(res.successChance * 100)}% safety chance, ${res.costPaid.steel} Steel, ${res.costPaid.component} Components, ${res.costPaid.medicine} Medicine, ${res.costPaid.silver} Silver).`,
    decision: res.installed
      ? `Install ${res.implantLabel} to permanently enhance colonist capability`
      : `Stabilize surgical trauma and improve sterile hospital lighting before retrying`,
    outcome: summary,
    actorPawn: patientPawn,
  });

  return {
    ok: res.ok,
    outcome: res.outcome,
    outcomeLabel: res.outcomeLabel,
    installed: res.installed,
    colonistId: patientPawn.id,
    colonistName: patientName,
    implantId: res.implantId,
    implantLabel: res.implantLabel,
    successChance: res.successChance,
    roll: res.roll,
    inspiredSurgeryUsed: inspiredSurgery,
    costPaid: res.costPaid,
    injuryDamage: res.injuryDamage,
    recoveryDays: res.recoveryDays,
    colonistBonuses: res.colonistBonuses,
    summary,
    saveBytes,
  };
}

/**
 * Paid live action wrapper for RimWorld 7-Tier Quality Crafting & Masterwork/Legendary Art Engravings.
 * Atomically verifies & deducts REAL `s.resources` (`steel`, `wood`, `component`, `silver`)
 * with strict rollback on shortfall (ZERO freebies!). Automatically channels & consumes
 * `Inspired Creativity` (+2 quality tiers up to Legendary) when held by the crafter!
 */
export function craftLiveQualityItem(
  s: GameState,
  opts: LiveCraftQualityItemOptions
): LiveCraftQualityItemResult {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persistedMed = aug.livingExpansion?.rimworldMedQual;
  const zeroCost: LiveCraftResourceCost = { steel: 0, wood: 0, component: 0, silver: 0 };
  const category: CraftItemCategory = CRAFT_CATEGORY_LABELS[opts.itemCategory]
    ? opts.itemCategory
    : 'weapon';
  const categoryLabel = CRAFT_CATEGORY_LABELS[category];
  const cleanItemName = toPlainWave62English(opts.itemName || categoryLabel, 24);
  const existingBytes = persistedMed ? getLivingExpansionByteLength(persistedMed) : 0;

  if (day < LIVE_MED_MOOD_START_DAY && !persistedMed) {
    return {
      ok: false,
      itemName: cleanItemName,
      itemCategory: category,
      categoryLabel,
      crafterId: null,
      crafterName: 'Master Artisan',
      quality: null,
      qualityLabel: null,
      baseQuality: null,
      inspiredCreativityUsed: false,
      costPaid: zeroCost,
      marketValue: 0,
      buyPrice: 0,
      sellPrice: 0,
      engraving: null,
      summary: `Quality craftsmanship unlocks on Day ${LIVE_MED_MOOD_START_DAY} (currently Day ${day}).`,
      saveBytes: 0,
    };
  }

  const baseCost = LIVE_CRAFT_CATEGORY_COSTS[category];
  const cost: LiveCraftResourceCost = {
    steel: Math.max(0, Math.floor(opts.costOverride?.steel ?? baseCost.steel)),
    wood: Math.max(0, Math.floor(opts.costOverride?.wood ?? baseCost.wood)),
    component: Math.max(0, Math.floor(opts.costOverride?.component ?? baseCost.component)),
    silver: Math.max(0, Math.floor(opts.costOverride?.silver ?? baseCost.silver)),
  };
  // Enforce zero freebies even if caller passed all zeros
  const effectiveCost: LiveCraftResourceCost =
    cost.steel + cost.wood + cost.component + cost.silver > 0 ? cost : baseCost;

  const availSteel = Math.max(0, Math.floor(s.resources?.steel ?? 0));
  const availWood = Math.max(0, Math.floor(s.resources?.wood ?? 0));
  const availComp = Math.max(0, Math.floor(s.resources?.component ?? 0));
  const availSilver = Math.max(0, Math.floor(s.resources?.silver ?? 0));

  const missing: string[] = [];
  if (availSteel < effectiveCost.steel) missing.push(`${effectiveCost.steel - availSteel} Steel`);
  if (availWood < effectiveCost.wood) missing.push(`${effectiveCost.wood - availWood} Wood`);
  if (availComp < effectiveCost.component) missing.push(`${effectiveCost.component - availComp} Components`);
  if (availSilver < effectiveCost.silver) missing.push(`${effectiveCost.silver - availSilver} Silver`);

  const livingCamp = getLivingAtCampColonists(s).filter((p) => !p.downed);
  const crafterPawn = opts.crafterPawnId
    ? livingCamp.find((p) => p.id === opts.crafterPawnId) ?? null
    : [...livingCamp].sort(
        (a, b) =>
          Math.max(b.skills?.construction ?? 0, b.skills?.intellectual ?? 0) -
            Math.max(a.skills?.construction ?? 0, a.skills?.intellectual ?? 0) ||
          a.id.localeCompare(b.id)
      )[0] ?? null;

  const crafterName = crafterPawn ? toPlainWave62English(crafterPawn.name, 20) : 'Master Artisan';

  if (missing.length > 0 || !crafterPawn) {
    return {
      ok: false,
      itemName: cleanItemName,
      itemCategory: category,
      categoryLabel,
      crafterId: crafterPawn?.id ?? null,
      crafterName,
      quality: null,
      qualityLabel: null,
      baseQuality: null,
      inspiredCreativityUsed: false,
      costPaid: zeroCost,
      marketValue: 0,
      buyPrice: 0,
      sellPrice: 0,
      engraving: null,
      summary: !crafterPawn
        ? 'No available colonist artisan at camp to craft this work.'
        : `Insufficient materials to craft ${cleanItemName}: missing ${missing.join(', ')}.`,
      saveBytes: existingBytes,
    };
  }

  const decodedMed = decodeCompactRimworldMedQualFromSave(persistedMed);
  const medCore =
    decodedMed?.state ??
    createRimworldMedicalQualityState(
      deriveMedQualSeed(s),
      day,
      toPlainWave62English(s.colonyName || 'New Horizon', 22)
    );

  // Check if crafter holds Inspired Creativity in rimworldMoodMental (+2 tiers up to Legendary!)
  const decodedMood = decodeCompactRimworldMoodMentalFromSave(aug.livingExpansion?.rimworldMoodMental);
  let moodCore = decodedMood?.state ?? null;
  let inspiredCreativity = false;
  if (moodCore) {
    const moodRec = moodCore.colonists.find((c) => c.id === crafterPawn.id);
    if (moodRec?.inspiration?.id === 'inspired_creativity') {
      inspiredCreativity = true;
    }
  }

  // Atomic deduction of REAL colony resources (all checked above!)
  s.resources.steel = Math.max(0, (s.resources.steel ?? 0) - effectiveCost.steel);
  s.resources.wood = Math.max(0, (s.resources.wood ?? 0) - effectiveCost.wood);
  s.resources.component = Math.max(0, (s.resources.component ?? 0) - effectiveCost.component);
  s.resources.silver = Math.max(0, (s.resources.silver ?? 0) - effectiveCost.silver);

  const crafterSkill = Math.max(
    0,
    Math.min(
      20,
      Math.round(
        category === 'bionic'
          ? Math.max(crafterPawn.skills?.intellectual ?? 0, crafterPawn.skills?.construction ?? 0)
          : Math.max(crafterPawn.skills?.construction ?? 0, crafterPawn.skills?.mining ?? 0)
      )
    )
  );
  const rollRes: CraftQualityRollResult = rollCraftQualityWithEngraving(medCore, {
    itemName: cleanItemName,
    itemCategory: category,
    baseMarketValue: opts.baseMarketValue,
    crafterSkill,
    crafterName,
    inspiredCreativity,
    colonyName: toPlainWave62English(s.colonyName || 'New Horizon', 22),
    day,
    milestone: opts.milestone,
    commemoratedColonist: opts.commemoratedColonist,
    traderSkill: crafterPawn.skills?.intellectual ?? 5,
  });

  // Consume single-use Inspired Creativity cleanly after applying it
  if (inspiredCreativity && moodCore) {
    const consumed = consumeColonistInspiration(moodCore, {
      colonistId: crafterPawn.id,
      expectedInspiration: 'inspired_creativity',
      baseQualityTier: rollRes.baseQuality,
    });
    moodCore = consumed.state;
    persistLiveRimworldMoodMental(s, moodCore, {
      lastEvalDay: decodedMood?.lastEvalDay ?? 0,
    });
  }

  // If crafting a fine sculpture, record in s.sculptures (capped at 12 so saves stay lean)
  if (category === 'sculpture' && rollRes.tierIndex >= 2) {
    if (!Array.isArray(s.sculptures)) s.sculptures = [];
    const scQual: 'normal' | 'good' | 'excellent' | 'masterwork' =
      rollRes.quality === 'legendary' || rollRes.quality === 'masterwork'
        ? 'masterwork'
        : rollRes.quality === 'excellent'
          ? 'excellent'
          : rollRes.quality === 'good'
            ? 'good'
            : 'normal';
    s.sculptures.push({
      id: `w62_sc_${day}_${medCore.actionSeq}`,
      title: rollRes.engraving?.title ?? cleanItemName,
      artist: crafterName,
      quality: scQual,
      beauty: Math.round(6 * rollRes.statMultipliers.sculptureBeauty),
      silverValue: rollRes.market.marketValue,
      createdDay: day,
    });
    if (s.sculptures.length > 12) {
      s.sculptures.splice(0, s.sculptures.length - 12);
    }
  }

  const saved = persistLiveRimworldMedQual(s, medCore, {
    lastEvalDay: decodedMed?.lastEvalDay ?? 0,
    lastOutbreakDay: decodedMed?.lastOutbreakDay ?? 0,
  });
  const saveBytes = getLivingExpansionByteLength(saved);
  const summary = toPlainWave62English(rollRes.summary, 160);

  if (rollRes.quality === 'masterwork' || rollRes.quality === 'legendary') {
    const titleStr = rollRes.engraving?.title ? ` titled "${rollRes.engraving.title}"` : '';
    const headline = `${crafterName} crafted a ${rollRes.qualityLabel} ${cleanItemName}${titleStr} valued at ${rollRes.market.marketValue} Silver.`;
    addAlert(s, `${rollRes.qualityLabel} Crafted!`, headline, 'good');
    recordMedMoodThoughtAndChronicle(s, {
      day,
      actorId: 'colony-morale-steward',
      actorName: 'Colony Morale & Craft Steward AI',
      aiCategory: 'economy',
      emitChronicle: true,
      newsCategory: 'house',
      title: `${rollRes.qualityLabel} Craft: ${cleanItemName}`,
      headline,
      plan: `w62-craft-${rollRes.quality}-${medCore.actionSeq}-d${day}`,
      situation: `${crafterName} (Skill ${crafterSkill}${inspiredCreativity ? ', Inspired Creativity' : ''}) forged ${cleanItemName} using real colony stocks.`,
      decision: `Inscribe the ${rollRes.qualityLabel} work in the colony ledger`,
      outcome: rollRes.engraving?.description ?? summary,
      actorPawn: crafterPawn,
    });
  }

  return {
    ok: true,
    itemName: cleanItemName,
    itemCategory: category,
    categoryLabel,
    crafterId: crafterPawn.id,
    crafterName,
    quality: rollRes.quality,
    qualityLabel: rollRes.qualityLabel,
    baseQuality: rollRes.baseQuality,
    inspiredCreativityUsed: inspiredCreativity,
    costPaid: effectiveCost,
    marketValue: rollRes.market.marketValue,
    buyPrice: rollRes.market.buyPrice,
    sellPrice: rollRes.market.sellPrice,
    engraving: rollRes.engraving,
    summary,
    saveBytes,
  };
}

/**
 * Daily deterministic live stepper for Wave 62 Track 1 RimWorld Medical/Quality
 * & Mood/Mental Breaks/Joy Variety/Room Impressiveness/Inspirations.
 * - Strictly untouched on Days 1-7 (0 bytes written, 0 state mutations).
 * - Respects Suite 61 `s.care.active` silence and O(1) per-day idempotency (`30Hz === 60Hz`).
 * - Zero non-seeded RNG, zero freebies, zero disease nerfs, 100% plain English.
 */
export function stepLiveMedMoodDaily(s: GameState): LiveMedMoodDailyStepResult | null {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persistedMed = aug.livingExpansion?.rimworldMedQual;
  const persistedMood = aug.livingExpansion?.rimworldMoodMental;

  // 1. Strict Day 1-7 zero-touch isolation
  if (day < LIVE_MED_MOOD_START_DAY && !persistedMed && !persistedMood) {
    return null;
  }

  // 2. Suite 61 active care silence guard
  if (s.care?.active) {
    return null;
  }

  const decodedMed = decodeCompactRimworldMedQualFromSave(persistedMed);
  const decodedMood = decodeCompactRimworldMoodMentalFromSave(persistedMood);

  // 3. O(1) per-day idempotency guard for exact 30Hz === 60Hz parity
  if (
    decodedMed &&
    decodedMood &&
    day <= decodedMed.lastEvalDay &&
    day <= decodedMood.lastEvalDay
  ) {
    return null;
  }

  const initializedNow = !decodedMed && !decodedMood;
  const colonyName = toPlainWave62English(s.colonyName || 'New Horizon', 22);
  const medCore =
    decodedMed?.state ?? createRimworldMedicalQualityState(deriveMedQualSeed(s), day, colonyName);
  let lastOutbreakDay = decodedMed?.lastOutbreakDay ?? 0;

  let moodCore =
    decodedMood?.state ??
    createRimworldMoodMentalState({
      seed: deriveMoodMentalSeed(s),
      day: Math.max(1, day - 1),
    });
  if (moodCore.day < day - 1) {
    moodCore = { ...moodCore, day: Math.max(1, day - 1) };
  }

  const baseQuantizedTime = quantizedBridgeTimeForDay(s, day);
  const livingCamp = getLivingAtCampColonists(s).sort((a, b) => a.id.localeCompare(b.id));

  // ── PART B FIRST: Live Room Impressiveness & Joy Variety (so hospital room buff feeds medical!) ──
  const liveRooms = evaluateLiveColonyRooms(s);
  const roomReports = liveRooms.map((r) => calculateRoomImpressiveness(r));
  const hospitalReport = roomReports.find((r) => r.role === 'hospital') ?? null;
  const hospitalRoomImmunityBonus = hospitalReport
    ? Math.max(-0.06, Math.min(0.12, hospitalReport.roleBuff.immunityGainBonusPct / 100))
    : 0;
  const bestRecReport =
    roomReports.find((r) => r.role === 'rec_room') ??
    roomReports.find((r) => r.role === 'dining_room') ??
    null;

  // Record daily live joy activity from actual colony venues (builds boredom if only 1 venue!)
  const availableJoyVenues = resolveLiveJoyKindsAvailable(s);
  const festivalActive = isColonyFestivalDay(s);
  let joySessionsLogged = 0;

  for (const p of livingCamp) {
    if (p.downed) continue;
    const existingMoodRec = moodCore.colonists.find((c) => c.id === p.id);
    if (existingMoodRec?.activeBreak) continue;

    // Pick lowest-tolerance available venues with deterministic tie-break so varied colonies
    // enjoy midday + evening recreation across distinct venues (reaching 4-5 active joy kinds),
    // while barren single-venue colonies repeat their sole pastime and build boredom tolerance.
    const rankedVenues = [...availableJoyVenues].sort((a, b) => {
      const tolA = existingMoodRec?.joyTolerance[a.kind] ?? 0;
      const tolB = existingMoodRec?.joyTolerance[b.kind] ?? 0;
      if (Math.abs(tolA - tolB) >= 4) return tolA - tolB;
      const hA = deterministicUnitFloat(moodCore.seed, day, p.id, `joy-${a.kind}`);
      const hB = deterministicUnitFloat(moodCore.seed, day, p.id, `joy-${b.kind}`);
      return hA - hB;
    });
    const sessionCount = rankedVenues.length >= 2 ? 2 : 1;
    for (let sIdx = 0; sIdx < sessionCount; sIdx++) {
      const chosenVenue = rankedVenues[sIdx];
      if (!chosenVenue) break;
      const joyRes = recordColonistJoyActivity(moodCore, {
        colonistId: p.id,
        colonistName: toPlainWave62English(p.name, 20),
        joyKind: chosenVenue.kind,
        durationHours: 1.5,
        venueQualityMultiplier: chosenVenue.venueQuality,
        roomImpressivenessTier: bestRecReport?.tier,
        festivalActive,
      });
      moodCore = joyRes.state;
      if (joyRes.result.ok) joySessionsLogged += 1;
    }
  }

  // Build real structure targets for Tantrum / Berserk Rage damage (zero fake damage)
  const structureTargets: ColonyStructureTarget[] = [];
  const structureTileLookup = new Map<string, Tile>();
  const idx = getColonyIndex(s);
  const smashableTypes: readonly Structure['type'][] = [
    'table',
    'shelf',
    'tavern_bar',
    'hearth_cafe',
    'game_hall',
    'bed',
    'research_bench',
    'forge',
  ];
  for (const stType of smashableTypes) {
    const tiles = idx.structureTiles[stType] ?? [];
    for (const tile of tiles) {
      if (!tile.structure || tile.structure.hp <= 0) continue;
      const sid = `${tile.x},${tile.y}`;
      structureTargets.push({
        id: sid,
        name: toPlainWave62English(tile.structure.type, 24),
        hp: tile.structure.hp,
        maxHp: tile.structure.maxHp,
      });
      structureTileLookup.set(sid, tile);
      if (structureTargets.length >= 16) break;
    }
    if (structureTargets.length >= 16) break;
  }

  // Step Mood, 3-Tier Mental Breaks, Catharsis (+25), & High-Mood (>= 80) Inspirations
  const moodInputs: ColonistDailyMoodInput[] = livingCamp.slice(0, 16).map((p) => ({
    id: p.id,
    name: toPlainWave62English(p.name, 20),
    mood: Number.isFinite(p.mood) ? p.mood : 65,
    skills: {
      crafting: Math.max(p.skills?.construction ?? 0, p.skills?.mining ?? 0),
      medical: p.skills?.medical ?? 0,
      animals: p.skills?.growing ?? 0,
      shooting: p.skills?.shooting ?? 0,
      social: p.skills?.intellectual ?? 0,
    },
    applyComputedMoodModifiers: true,
  }));

  const availMealsBefore = Math.max(0, Math.floor(s.resources?.meal ?? 0));
  const moodStep = stepMoodMentalDaily(moodCore, {
    colonists: moodInputs,
    deltaDays: 1,
    colonyMealsAvailable: availMealsBefore,
    colonyStructures: structureTargets,
    rooms: liveRooms,
  });
  moodCore = moodStep.state;
  const moodReport: MoodMentalDailyReport = moodStep.report;

  // Apply real Food Binge meal deduction (ZERO freebies!)
  if (moodReport.mealsConsumedByBinge > 0) {
    const deducted = Math.min(availMealsBefore, moodReport.mealsConsumedByBinge);
    s.resources.meal = Math.max(0, (s.resources.meal ?? 0) - deducted);
  }

  // Apply real Tantrum / Berserk Rage structure HP damage onto live colony tiles!
  if (moodReport.structureDamages.length > 0) {
    let anyDestroyed = false;
    for (const dmg of moodReport.structureDamages) {
      const tile = structureTileLookup.get(dmg.structureId);
      if (!tile?.structure) continue;
      tile.structure.hp = Math.max(0, Math.round(tile.structure.hp - dmg.damageApplied));
      if (tile.structure.hp <= 0) {
        tile.structure = null;
        anyDestroyed = true;
      }
    }
    if (anyDestroyed) markGridDirty(s);
  }

  // Sync triggered Mental Breaks onto live Pawns + emit plain-English Chronicle & AI Mind
  for (const tb of moodReport.triggeredBreaks) {
    const pawn = livingCamp.find((p) => p.id === tb.colonistId);
    if (pawn) {
      pawn.mentalBreakUntil = Math.max(
        pawn.mentalBreakUntil ?? 0,
        baseQuantizedTime + Math.round(tb.durationDays * SECONDS_PER_DAY * 0.6)
      );
      pawn.mentalBreakType = mapRimworldBreakToPawnBreakType(tb.breakId);
    }
    const spec = MENTAL_BREAK_CATALOG[tb.breakId];
    const impactNote =
      tb.mealsConsumed > 0
        ? ` (${tb.mealsConsumed} stored meals consumed)`
        : tb.structureDamageHp > 0
          ? ` (${tb.structureDamageHp} structure HP smashed)`
          : tb.insultedColonistIds.length > 0
            ? ` (${tb.insultedColonistIds.length} settlers insulted)`
            : '';
    const headline = `${toPlainWave62English(tb.colonistName, 20)} suffered a ${spec.severityLabel} mental break: ${tb.breakLabel}${impactNote}.`;
    addAlert(s, `Mental Break: ${tb.breakLabel}`, headline, tb.severity === 'extreme' ? 'danger' : 'warn');
    recordMedMoodThoughtAndChronicle(s, {
      day,
      actorId: 'colony-morale-steward',
      actorName: 'Colony Morale & Craft Steward AI',
      aiCategory: 'medical',
      emitChronicle: true,
      newsCategory: 'house',
      title: `Mental Break: ${tb.breakLabel}`,
      headline,
      plan: `w62-break-${tb.colonistId}-${tb.breakId}-d${day}`,
      situation: `${toPlainWave62English(tb.colonistName, 20)} crossed the ${spec.severityLabel} mental break threshold.`,
      decision: 'Improve room cleanliness, meals, and recreation variety so colonists recover cleanly into Catharsis',
      outcome: getMoodMentalDigest(moodCore).mentalHealthSummary,
      actorPawn: pawn,
    });
  }

  // Apply Insulting Spree social mood penalty onto insulted peers
  for (const insultedId of moodReport.insultedColonistIds) {
    const peer = livingCamp.find((p) => p.id === insultedId);
    if (!peer) continue;
    upsertLiveMedMoodThought(
      peer,
      'rw_insulted_spree',
      'Insulted during mental break',
      -6,
      SECONDS_PER_DAY * 1.5,
      baseQuantizedTime
    );
  }

  // Apply Catharsis (+25 mood) recovery boost onto live Pawns + plain-English Chronicle & AI Mind
  for (const rec of moodReport.recoveredWithCatharsis) {
    const pawn = livingCamp.find((p) => p.id === rec.colonistId);
    if (pawn) {
      pawn.mentalBreakUntil = 0;
      pawn.mentalBreakType = null;
      pawn.mood = Math.min(100, Math.round((pawn.mood ?? 50) + 18));
      upsertLiveMedMoodThought(
        pawn,
        'rw_catharsis',
        `Catharsis (+${rec.catharsisMoodBonus})`,
        rec.catharsisMoodBonus,
        SECONDS_PER_DAY * rec.catharsisDurationDays,
        baseQuantizedTime
      );
    }
    const headline = `${toPlainWave62English(rec.colonistName, 20)} recovered from ${rec.recoveredFromLabel} with Catharsis (+${rec.catharsisMoodBonus} mood for ${rec.catharsisDurationDays} days).`;
    recordMedMoodThoughtAndChronicle(s, {
      day,
      actorId: 'colony-morale-steward',
      actorName: 'Colony Morale & Craft Steward AI',
      aiCategory: 'faith',
      emitChronicle: true,
      newsCategory: 'house',
      title: `Catharsis Recovery: ${toPlainWave62English(rec.colonistName, 20)}`,
      headline,
      plan: `w62-catharsis-${rec.colonistId}-d${day}`,
      situation: `${toPlainWave62English(rec.colonistName, 20)} came out of ${rec.recoveredFromLabel} without restraint.`,
      decision: 'Allow renewed emotional balance to stabilize colony morale',
      outcome: headline,
      actorPawn: pawn,
    });
  }

  // Sync High-Mood (>= 80) Inspirations + plain-English Chronicle & AI Mind
  for (const insp of moodReport.triggeredInspirations) {
    const pawn = livingCamp.find((p) => p.id === insp.colonistId);
    if (pawn) {
      upsertLiveMedMoodThought(
        pawn,
        `rw_inspiration_${insp.inspirationId}`,
        `${insp.inspirationLabel}`,
        4,
        SECONDS_PER_DAY * insp.durationDays,
        baseQuantizedTime
      );
    }
    const headline = `${toPlainWave62English(insp.colonistName, 20)} felt high-mood ${insp.inspirationLabel} for ${insp.durationDays} days!`;
    addAlert(s, `Inspiration: ${insp.inspirationLabel}`, headline, 'good');
    recordMedMoodThoughtAndChronicle(s, {
      day,
      actorId: 'colony-morale-steward',
      actorName: 'Colony Morale & Craft Steward AI',
      aiCategory: 'economy',
      emitChronicle: true,
      newsCategory: 'house',
      title: `High-Mood Inspiration: ${insp.inspirationLabel}`,
      headline,
      plan: `w62-insp-${insp.colonistId}-${insp.inspirationId}-d${day}`,
      situation: `Sustained high morale (>= 80) sparked ${insp.inspirationLabel} in ${toPlainWave62English(insp.colonistName, 20)}.`,
      decision:
        insp.inspirationId === 'inspired_creativity'
          ? 'Channel Inspired Creativity into a Masterwork or Legendary craft project'
          : insp.inspirationId === 'inspired_surgery'
            ? 'Schedule high-precision Bionic Organ Surgery while surgical safety is boosted'
            : `Leverage ${insp.inspirationLabel} across colony operations`,
      outcome: getMoodMentalDigest(moodCore).inspirationsSummary,
      actorPawn: pawn,
    });
  }

  // Sync bounded Room Impressiveness & Joy Variety thoughts onto calm awake colonists
  for (const cs of moodReport.colonistSummaries) {
    if (cs.activeBreakId) continue;
    const pawn = livingCamp.find((p) => p.id === cs.colonistId);
    if (!pawn) continue;
    if (cs.roomMoodBonus !== 0 && roomReports.length > 0) {
      const topRoom = [...roomReports].sort((a, b) => b.score - a.score)[0];
      upsertLiveMedMoodThought(
        pawn,
        'rw_room_impressiveness',
        `${topRoom.tierLabel} ${topRoom.roleLabel}`,
        Math.max(-6, Math.min(8, Math.round(cs.roomMoodBonus))),
        SECONDS_PER_DAY * 1.2,
        baseQuantizedTime
      );
    }
    if (cs.joyVarietyMoodDelta !== 0) {
      upsertLiveMedMoodThought(
        pawn,
        'rw_joy_variety',
        cs.joyVarietyMoodDelta > 0 ? 'Varied Colony Recreation' : 'Bored of Repetitive Pastimes',
        Math.max(-4, Math.min(8, cs.joyVarietyMoodDelta)),
        SECONDS_PER_DAY * 1.2,
        baseQuantizedTime
      );
    }
  }

  // ── PART A: Medical Disease Tending, Immunity Race, Fatality Resolution & Periodic Outbreaks ──
  let autoTendsPerformed = 0;
  let medicineConsumed = 0;
  const careByColonist: Record<string, Partial<Omit<ColonistCareContext, 'colonistId'>>> = {};

  // Build real care context & run automatic tending for active cases with Hospital/Bed + Doctor + Medicine
  const prioritizedCases = [...medCore.activeCases].sort((a, b) => {
    const aLethal = DISEASE_CATALOG[a.diseaseId].lethal ? 1 : 0;
    const bLethal = DISEASE_CATALOG[b.diseaseId].lethal ? 1 : 0;
    if (aLethal !== bLethal) return bLethal - aLethal;
    return b.severity - a.severity;
  });

  for (const activeCase of prioritizedCases) {
    const pawn = livingCamp.find((p) => p.id === activeCase.colonistId);
    const fac = assessLiveMedicalFacilities(s, activeCase.colonistId);
    careByColonist[activeCase.colonistId] = {
      inBedRest: Boolean(pawn && fac.inBedRest),
      inHospitalBed: Boolean(pawn && fac.inHospitalBed),
      hasVitalsMonitor: Boolean(pawn && fac.hasVitalsMonitor),
      cleanRoom: Boolean(pawn && fac.cleanRoom),
      immunizerBonus: fac.inHospitalBed ? hospitalRoomImmunityBonus : 0,
      ageYears:
        pawn && typeof pawn.age === 'number' && Number.isFinite(pawn.age)
          ? pawn.age
          : activeCase.ageYears,
    };

    // Automatic tending: requires live pawn, available doctor, real medicine, and Hospital/Med Bed (or sheltered bed)
    if (pawn && activeCase.tendRemainingDays <= 0 && fac.bestDoctorPawn && fac.inBedRest) {
      const medTier = resolveAutoTendMedicineTier(s, fac.inHospitalBed);
      if (medTier) {
        const medCost = LIVE_TEND_MEDICINE_COST[medTier];
        const availMed = Math.max(0, Math.floor(s.resources?.medicine ?? 0));
        if (availMed >= medCost) {
          const pool = createMedicalSupplyPool({ [medTier]: 1 });
          const tendRes = tendColonistDisease(medCore, {
            colonistId: activeCase.colonistId,
            diseaseId: activeCase.diseaseId,
            medicineTier: medTier,
            doctorSkill: fac.doctorSkill,
            doctorName: fac.doctorName,
            inHospitalBed: fac.inHospitalBed,
            hasVitalsMonitor: fac.hasVitalsMonitor,
            cleanRoom: fac.cleanRoom,
            medicineStock: pool,
            day,
          });
          if (tendRes.ok && tendRes.medicineConsumed) {
            s.resources.medicine = Math.max(0, (s.resources.medicine ?? 0) - medCost);
            autoTendsPerformed += 1;
            medicineConsumed += medCost;
            if (fac.bestDoctorPawn.lifeStats) {
              fac.bestDoctorPawn.lifeStats.patientsTended += 1;
            }
          }
        }
      }
    }
  }

  // Advance daily immunity vs severity race for all active cases
  const medStep = stepMedicalQualityDaily(medCore, {
    day,
    days: 1,
    careByColonist,
  });

  // Sync surviving active cases onto pawn.illness
  for (const activeCase of medCore.activeCases) {
    const pawn = livingCamp.find((p) => p.id === activeCase.colonistId);
    if (pawn) {
      pawn.illness = {
        name: DISEASE_CATALOG[activeCase.diseaseId].label,
        severity: activeCase.severity,
        immunity: activeCase.immunity,
      };
    }
  }

  // Handle cured cases cleanly
  for (const cured of medStep.curedCases) {
    const pawn = livingCamp.find((p) => p.id === cured.colonistId);
    if (pawn) {
      if (!medCore.activeCases.some((c) => c.colonistId === cured.colonistId)) {
        pawn.illness = null;
      }
      upsertLiveMedMoodThought(
        pawn,
        `rw_cured_${cured.diseaseId}`,
        `Recovered from ${cured.diseaseLabel}`,
        6,
        SECONDS_PER_DAY * 2,
        baseQuantizedTime
      );
    }
    const headline = `${toPlainWave62English(cured.colonistName, 20)} overcame ${cured.diseaseLabel} with full immunity on Day ${day}.`;
    recordMedMoodThoughtAndChronicle(s, {
      day,
      actorId: 'chief-medical-officer',
      actorName: 'Chief Medical Officer AI',
      aiCategory: 'medical',
      emitChronicle: true,
      newsCategory: 'house',
      title: `Full Recovery: ${cured.diseaseLabel}`,
      headline,
      plan: `w62-med-cure-${cured.colonistId}-${cured.diseaseId}-d${day}`,
      situation: `${toPlainWave62English(cured.colonistName, 20)} won the immunity race against ${cured.diseaseLabel}.`,
      decision: 'Clear patient from hospital quarantine and return to colony duty',
      outcome: getMedicalQualityDigest(medCore).medicalSummary,
      actorPawn: pawn,
    });
  }

  // Handle lethal disease casualties with authentic medical crisis consequences
  for (const fatal of medStep.fatalCases) {
    applyLethalDiseaseCasualty(s, fatal, baseQuantizedTime);
  }

  // Periodic deterministic Day 8+ disease outbreaks with fair cooldown (7 days, zero nerfs!)
  let outbreakTriggered: LiveDiseaseOutbreakResult | null = null;
  const remainingLiving = getLivingAtCampColonists(s).sort((a, b) => a.id.localeCompare(b.id));
  const cooldownElapsed = lastOutbreakDay === 0 ? day >= LIVE_MED_MOOD_START_DAY + 3 : day - lastOutbreakDay >= LIVE_DISEASE_OUTBREAK_COOLDOWN_DAYS;
  if (
    !initializedNow &&
    medCore.activeCases.length === 0 &&
    cooldownElapsed &&
    remainingLiving.length >= 3 &&
    !hasActiveColonyRaid(s)
  ) {
    const outbreakRoll = deterministicUnitFloat(medCore.seed, day, 'periodic-outbreak', s.biome);
    const daysSinceLast = lastOutbreakDay === 0 ? day - LIVE_MED_MOOD_START_DAY : day - lastOutbreakDay;
    // Fair deterministic cadence (~18% daily once cooldown elapsed, rising gently with elapsed days)
    const outbreakChance = Math.min(0.45, 0.16 + Math.max(0, daysSinceLast - LIVE_DISEASE_OUTBREAK_COOLDOWN_DAYS) * 0.05);
    if (outbreakRoll < outbreakChance) {
      // Pick non-youth adult colonist deterministically (zero favoritism, authentic frontier hazard)
      const adults = remainingLiving.filter((p) => !p.isYouth);
      const pool = adults.length > 0 ? adults : remainingLiving;
      const victimIdx = Math.min(
        pool.length - 1,
        Math.floor(deterministicUnitFloat(medCore.seed, day, 'outbreak-victim', s.biome) * pool.length)
      );
      const victim = pool[victimIdx];
      const diseaseId = pickBiomeWeightedDisease(medCore.seed, day, s.biome);
      const res = triggerDiseaseOutbreak(medCore, {
        colonistId: victim.id,
        colonistName: toPlainWave62English(victim.name, 20),
        diseaseId,
        day,
        ageYears: typeof victim.age === 'number' && Number.isFinite(victim.age) ? victim.age : 30,
      });
      if (res.ok && res.caseRecord && res.disease) {
        lastOutbreakDay = day;
        victim.illness = {
          name: res.disease.label,
          severity: res.caseRecord.severity,
          immunity: res.caseRecord.immunity,
        };
        const headline = `${toPlainWave62English(victim.name, 20)} contracted ${res.disease.label} on Day ${day}${res.disease.lethal ? ' (seek hospital bed and medicine)' : ''}.`;
        addAlert(
          s,
          `Disease Outbreak: ${res.disease.label}`,
          headline,
          res.disease.lethal ? 'warn' : 'info'
        );
        recordMedMoodThoughtAndChronicle(s, {
          day,
          actorId: 'chief-medical-officer',
          actorName: 'Chief Medical Officer AI',
          aiCategory: 'medical',
          emitChronicle: true,
          newsCategory: 'house',
          title: `Disease Outbreak: ${res.disease.label}`,
          headline,
          plan: `w62-periodic-outbreak-${victim.id}-${diseaseId}-d${day}`,
          situation: `Day ${day} colony medical watch detected ${res.disease.label} in ${toPlainWave62English(victim.name, 20)}.`,
          decision: 'Treat immediately with colony medicine and hospital bed rest to beat disease severity',
          outcome: getMedicalQualityDigest(medCore).medicalSummary,
          actorPawn: victim,
        });
        outbreakTriggered = {
          ok: true,
          colonistId: victim.id,
          colonistName: toPlainWave62English(victim.name, 20),
          diseaseId: res.disease.id,
          diseaseLabel: res.disease.label,
          lethal: res.disease.lethal,
          day,
          summary: headline,
          saveBytes: 0,
        };
      }
    }
  }

  // Persist compact <= 900 B payloads strictly inside state.livingExpansion
  const savedMed = persistLiveRimworldMedQual(s, medCore, {
    lastEvalDay: day,
    lastOutbreakDay,
  });
  const savedMood = persistLiveRimworldMoodMental(s, moodCore, {
    lastEvalDay: day,
  });
  const medQualSaveBytes = getLivingExpansionByteLength(savedMed);
  const moodMentalSaveBytes = getLivingExpansionByteLength(savedMood);
  if (outbreakTriggered) {
    outbreakTriggered.saveBytes = medQualSaveBytes;
  }

  return {
    day,
    initializedNow,
    outbreakTriggered,
    autoTendsPerformed,
    medicineConsumed,
    curedCases: medStep.curedCases.length,
    fatalCases: medStep.fatalCases.length,
    roomsEvaluated: liveRooms.length,
    joySessionsLogged,
    breaksTriggered: moodReport.triggeredBreaks.length,
    catharsisGranted: moodReport.recoveredWithCatharsis.length,
    inspirationsTriggered: moodReport.triggeredInspirations.length,
    mealsBinged: moodReport.mealsConsumedByBinge,
    structureDamageHp: moodReport.totalStructureDamageHp,
    medQualSaveBytes,
    moodMentalSaveBytes,
  };
}

/**
 * Pure zero-mutation read-only UI & Renderer snapshot for Wave 62 Medical/Quality
 * & Mood/Mental/Rooms/Inspirations. Safe on Days 1-7 and legacy sparse saves.
 */
export function getLiveMedMoodUiSnapshot(s: GameState): LiveMedMoodUiSnapshot {
  const day = Math.max(1, Math.floor(s?.day ?? 1));
  const aug = s as BridgeAugmentedState;
  const persistedMed = aug?.livingExpansion?.rimworldMedQual;
  const persistedMood = aug?.livingExpansion?.rimworldMoodMental;

  const decodedMed = decodeCompactRimworldMedQualFromSave(persistedMed);
  const decodedMood = decodeCompactRimworldMoodMentalFromSave(persistedMood);
  const initialized = Boolean(decodedMed || decodedMood);
  const colonyName = toPlainWave62English(s?.colonyName || 'New Horizon', 22);

  const medCore =
    decodedMed?.state ?? createRimworldMedicalQualityState(deriveMedQualSeed(s), day, colonyName);
  const moodCore =
    decodedMood?.state ?? createRimworldMoodMentalState({ seed: deriveMoodMentalSeed(s), day });

  const medDigest = getMedicalQualityDigest(medCore);
  const moodDigest = getMoodMentalDigest(moodCore);

  const activeCases = medCore.activeCases.map((c) => {
    const spec = DISEASE_CATALOG[c.diseaseId];
    const patientDigest = medDigest.activePatients.find(
      (p) => p.colonistId === c.colonistId && p.diseaseLabel === spec.label
    );
    return {
      colonistId: c.colonistId,
      colonistName: toPlainWave62English(c.colonistName, 20),
      diseaseId: c.diseaseId,
      diseaseLabel: spec.label,
      lethal: spec.lethal,
      severity: c.severity,
      immunity: c.immunity,
      severityPercent: Math.round(c.severity * 100),
      immunityPercent: Math.round(c.immunity * 100),
      tendedToday: c.tendRemainingDays > 0,
      tendQualityPercent: Math.round(c.activeTendQuality * 100),
      raceStatus: patientDigest?.raceStatus ?? (spec.lethal ? 'close' : 'chronic'),
      statusLabel: patientDigest?.statusLabel ?? (spec.lethal ? 'Close Immunity Race' : 'Chronic Treatment'),
    };
  });

  const bionics = medCore.bionicLoadouts
    .filter((b) => b.implants.length > 0)
    .map((b) => ({
      colonistId: b.colonistId,
      colonistName: toPlainWave62English(b.colonistName, 20),
      implants: [...b.implants],
      implantLabels: b.implants.map((id) => BIONIC_IMPLANT_CATALOG[id]?.label ?? 'Bionic Implant'),
      bonuses: getColonistBionicBonuses(medCore, b.colonistId),
    }));

  const fatalities = medCore.fatalities.map((f) => ({
    colonistId: f.colonistId,
    colonistName: toPlainWave62English(f.colonistName, 20),
    diseaseId: f.diseaseId,
    diseaseLabel: DISEASE_CATALOG[f.diseaseId]?.label ?? 'Illness',
    day: f.day,
  }));

  const masterworks = medCore.artWorks.map((w) => ({
    itemName: toPlainWave62English(w.itemName, 24),
    itemCategory: w.itemCategory,
    categoryLabel: CRAFT_CATEGORY_LABELS[w.itemCategory] ?? 'Crafted Work',
    quality: w.quality,
    qualityLabel: QUALITY_TIER_CATALOG[w.quality]?.label ?? 'Excellent',
    crafterName: toPlainWave62English(w.crafterName, 20),
    day: w.day,
    title: toPlainWave62English(w.engraving.title, 44),
    description: toPlainWave62English(w.engraving.description, 160),
  }));

  const roomInputs: RoomEvaluationInput[] =
    moodCore.rooms.length > 0
      ? moodCore.rooms
      : s?.tiles
        ? evaluateLiveColonyRooms(s)
        : [];
  const rooms = roomInputs
    .map((r) => calculateRoomImpressiveness(r))
    .sort((a, b) => b.score - a.score);

  const colonists = moodCore.colonists.map((c) => {
    const variety = computeJoyVarietyMoodDelta(c.recentJoyKindsMask, c.joyTolerance);
    let topKind: JoyKind = JOY_KINDS[0];
    let topPct = -1;
    for (const k of JOY_KINDS) {
      const pct = c.joyTolerance[k] ?? 0;
      if (pct > topPct) {
        topPct = pct;
        topKind = k;
      }
    }
    return {
      colonistId: c.id,
      colonistName: toPlainWave62English(c.name, 20),
      joyLevel: c.joyLevel,
      distinctJoyKinds: variety.distinctKinds,
      joyVarietyMoodDelta: variety.moodDelta,
      topToleranceKind: topKind,
      topToleranceLabel: JOY_KIND_CATALOG[topKind].label,
      topTolerancePct: Math.max(0, Math.round(topPct)),
      topFreshness: getJoyFreshnessLabel(Math.max(0, topPct)),
      joyTolerance: { ...c.joyTolerance },
      activeBreak: c.activeBreak ? { ...c.activeBreak } : null,
      catharsis: c.catharsis ? { ...c.catharsis } : null,
      inspiration: c.inspiration ? { ...c.inspiration } : null,
      insultPenalty: c.insultRemainingDays > 0 ? c.insultPenalty : 0,
    };
  });

  const avgRoomScore =
    rooms.length > 0
      ? Math.round((rooms.reduce((sum, r) => sum + r.score, 0) / rooms.length) * 10) / 10
      : 0;
  const bestRoomLabel = rooms.length > 0 ? `${rooms[0].name} (${rooms[0].tierLabel})` : null;

  const medQualBytes = persistedMed ? getLivingExpansionByteLength(persistedMed) : 0;
  const moodMentalBytes = persistedMood ? getLivingExpansionByteLength(persistedMood) : 0;

  const headline = !initialized
    ? day < LIVE_MED_MOOD_START_DAY
      ? `Clinic & Morale Ledger activates on Day ${LIVE_MED_MOOD_START_DAY} (Day ${day}).`
      : `Clinic & Morale Ledger ready on Day ${day}.`
    : activeCases.length > 0
      ? `${activeCases.length} active illness${activeCases.length === 1 ? '' : 'es'}, ${moodDigest.activeBreakCount} break${moodDigest.activeBreakCount === 1 ? '' : 's'}, ${moodDigest.activeInspirationCount} inspiration${moodDigest.activeInspirationCount === 1 ? '' : 's'}.`
      : `Healthy clinic (${bionics.length} bionic settler${bionics.length === 1 ? '' : 's'}, ${masterworks.length} engraved work${masterworks.length === 1 ? '' : 's'}), ${rooms.length} rated room${rooms.length === 1 ? '' : 's'}.`;

  return {
    initialized,
    unlocked: initialized || day >= LIVE_MED_MOOD_START_DAY,
    unlockDay: LIVE_MED_MOOD_START_DAY,
    day,
    headline: toPlainWave62English(headline, 160),
    medical: {
      activeCases,
      bionics,
      fatalities,
      masterworks,
      stats: { ...medCore.stats },
      digest: medDigest,
    },
    mood: {
      rooms,
      colonists,
      activeBreaksCount: moodDigest.activeBreakCount,
      activeCatharsisCount: moodDigest.activeCatharsisCount,
      activeInspirationsCount: moodDigest.activeInspirationCount,
      averageJoyLevel: moodDigest.averageJoyLevel,
      averageRoomScore: avgRoomScore,
      bestRoomLabel,
      digest: moodDigest,
    },
    saveBytes: {
      medQual: medQualBytes,
      moodMental: moodMentalBytes,
      total: medQualBytes + moodMentalBytes,
    },
  };
}

// ============================================================================
// Public Entry Points
// ============================================================================

/**
 * Coarse, deterministic, low-overhead runtime bridge called from `stepSimulation`.
 * Never runs while paused or ended, never mutates Math.random() / simulationRandom(),
 * never fabricates resources, and never grants combat buffs.
 */
export function stepLiveRuntimeBridge(s: GameState, dt?: number): void {
  if (!s || s.speed === 0 || s.gameOver || s.victory || !Number.isFinite(s.gameTime)) {
    return;
  }

  const clock = getOrCreateClock(s);

  // Per-tick Allied Frontier Ranger steering, combat engagement & post-victory departure
  const tickDt =
    typeof dt === 'number' && Number.isFinite(dt) && dt > 0
      ? Math.min(1, dt)
      : clock.lastTickSim >= 0 && s.gameTime > clock.lastTickSim
        ? Math.min(1, s.gameTime - clock.lastTickSim)
        : 0;
  clock.lastTickSim = s.gameTime;
  if (tickDt > 0) {
    stepAlliedRangers(s, tickDt, { fromSimulation: dt === undefined });
  }

  // Wave 41 Track 1: O(1) deterministic 1s-bucket active strategic siege stepper
  // (18s enemy mortar shelling, sapper wall mining, drop-pod breacher EMP/axe).
  stepLiveWave41StrategicSiege1s(s, clock);

  // Wave 42 Track 2: O(1) deterministic Day 14+ 1-day / 1s-bucket live multi-district
  // city planner bridge (strictly untouched on Day 1-13).
  stepLiveWave42CityQuarters(s, clock);

  // Wave 43 Track 2: O(1) deterministic Day 12+ Live Dynasty (Marriages/Children/Schooling)
  // & Day 14+ Colony Innovation Proposals bridge (strictly untouched on Day 1-11).
  stepLiveWave43DynastyInnov(s, clock);

  if (s.gameTime < clock.lastCoarseSim) {
    clock.lastCoarseSim = s.gameTime - COARSE_INTERVAL_SEC;
  }
  const isFirstRun = clock.lastCoarseSim === -Infinity;
  const coarseDue = isFirstRun || s.gameTime - clock.lastCoarseSim >= COARSE_INTERVAL_SEC;
  const dailyDue = s.day > clock.lastDailyBoundaryDay;

  if (!coarseDue && !dailyDue) {
    // O(1) mid-interval raid onset trigger for Live AI Mind Council stream only
    const raidSignalNow = Boolean(s.defense || s.pendingRaidNegotiation);
    if (clock.lastCouncilSim !== -Infinity && raidSignalNow !== clock.lastCouncilRaidSignal) {
      clock.lastCouncilRaidSignal = raidSignalNow;
      stepLiveGroundedCouncilStream(s, clock, false);
    }
    // O(1) quantized integer-hour trigger for Day 8+ evening nightlife, morning hangover & post-raid cleaner
    if (s.day >= 8) {
      const hourInt = Math.max(0, Math.min(23, Math.floor(Number.isFinite(s.hour) ? s.hour : 12)));
      const hourKey = Math.floor(s.day) * 24 + hourInt;
      const w32 = (s as BridgeAugmentedState).wave32Life;
      if (!w32 || hourKey > w32.ch || (hourKey > w32.nh && (hourInt >= 19 || (hourInt >= 6 && hourInt <= 10)))) {
        stepLiveWave32NightlifeAndCleaner(s, clock);
      }
    }
    return;
  }

  if (coarseDue) {
    clock.lastCoarseSim = s.gameTime;
  }

  // 1. Signature stories (weather history, deer-bush provenance, rejected travelers, Rex care)
  stepSignatureStoriesLive(s, clock);

  // 2. Everyday bonds & civic politics (beds, Rex/tool, Sari hearth, kinship grief, commitments, life stages)
  stepEverydayBondsAndPoliticsLive(s, clock, dailyDue);

  // 3. Settlement tier, 24h forecast & haul logistics audit
  stepCivicForecastAndLogisticsLive(s, clock);

  // 4. World history, flank raid memory, lodging guests, distant cities & ending readiness
  stepGeopoliticsTacticalAndEndingsLive(s, clock, dailyDue);

  // 5. Daily regional market & artisan guild contract sync + Autopilot surplus fulfillment,
  //    Day 6+ culture/relics & Seasonal Frontier Fairs (Day 15, 30, 45...)
  if (dailyDue) {
    ensureRegionalMarketAndContractsCurrent(s);
    stepAutopilotGuildContracts(s);
    stepAutopilotCultureAndRelics(s);
    stepAutopilotSeasonalFrontierFair(s);
  }

  // 5b. Wave 22 Track 5: Autonomous Leader Caravan Trading during active hands-free visits
  if (handsFreeActive(s) && s.trader?.available) {
    stepAutopilotLeaderTrading(s);
  }

  // 5c. Wave 24 Track 3: Safe, conservative Autopilot World Diplomacy (allied raid aid & surplus gifts)
  if (handsFreeActive(s) && s.autopilot?.enabled === true && s.care?.active?.kind !== 'trader') {
    stepAutopilotDiplomacy(s);
  }

  // 5d. Wave 26 Track 2: Live Livestock Ranching & Captive/Warden Governance
  stepLiveRanchAndCaptives(s, { dailyDue });

  // 5e. Wave 30 P0 Live Expansion: Daily Grand Overworld, Living Professions,
  //     Domestic Economy & Ideoligion tick + Day-8+ Anti-Gabut Proactive Steward AI +
  //     Live Grounded Inter-AI Council Stream
  stepLiveExpansionDaily(s);
  stepLiveProactiveSteward(s, clock, dailyDue);
  stepLiveGroundedCouncilStream(s, clock, dailyDue);

  // 5f. Wave 32 Track 1: Day-8+ Live Evening Tavern Nightlife, Post-Raid Cleaner,
  //     Regimes & Religious Civil Wars, Companion Pets & Frontier Transport
  stepLiveWave32NightlifeAndCleaner(s, clock);
  stepLiveWave32LifeDaily(s);

  // 5g. Wave 33 Track 1: Day-10+ Live Out-of-the-Box Emergent Sandbox
  //     (AI Schism, Forbidden Lab, Exiled Nemesis Rivals & Underground Black Market)
  stepLiveWave33EmergentDaily(s);

  // 5h. Wave 35 Track 1: Day-10+ Live Multi-Colony Echo Federation
  //     (Inter-Colony Convoys, Council Votes, Coalition Raids & Secession Crises)
  stepLiveWave35FederationDaily(s);

  // 5i. Wave 36 Track 1: Day-8+ Live Structures, Furniture, Temperature & Recreation
  //     (Passive Cooler wood fuel draw, Cold-Chain Freezer state, Room Comfort & Recreation digests)
  stepLiveWave36StructuresTempDaily(s);

  // 5j. Wave 37 Track 1: Day-10+ Live Comms Console, Orbital Trade Beacon & Transport Pods
  //     (Orbital Trade Ship rotation, arriving Transport Pod settlement, Chronicle & AI Mind digests)
  stepLiveWave37CommsOrbitalDaily(s);

  // 5k. Wave 38 Track 1: Day-12+ Live Anomaly (Void Monolith & Containment) + Odyssey (Gravship)
  //     (Bioferrite harvest, Dark Research study, blackout-sensitive Escape Risk, Gravship settlement)
  stepLiveWave38AnomalyOdysseyDaily(s);

  // 5l. Wave 39 Track 1: Day-10+ Live Norland Court (Noble Stewards, Schemer Coups,
  //     Physical Knowledge Books) & Biotech Helper Mechs (Agrihand, Lifter, Constructoid)
  stepLiveWave39NorlandCourtDaily(s);

  // 5m. Wave 41 Track 1: Day-5+ Live Strategic Enemy Sieges, Sappers & Breachers AI
  //     (Lazy Day-5+ init + daily sync; active sieges step on 1s buckets above)
  stepLiveWave41StrategicSiegeDaily(s, clock);

  // 5n. Wave 45 Track 2: Day-10+ Live Maritime Galleons, Viking Sea-Raiders & Norland
  //     Market Shocks Bridge (strictly untouched on Day 1-9)
  stepMaritimeTradePoliticsDaily(s);

  // 5o. Wave 46 Track 4 + Wave 56 Track 3: Day-10+ Live Alien Salvage, Xeno-Decoding Lab
  //     & Ascension Bridge + Day-14+ Major Raid Victory Earned Salvage Recovery
  //     (strictly untouched on Day 1-9; advances decoding & applies capped daily modifiers)
  evaluateLiveMajorRaidAlienSalvage(s, clock);
  stepLiveAlienTechDaily(s);

  // 5p. Wave 47 Track 2: Day-4+ Live Dynamic Storyteller & Surprise Events Bridge
  //     (strictly untouched on Day 1-3; auto-resolves cleanly in Autopilot with 0 popups)
  stepLiveDynamicStorytellerDaily(s);

  // 5q. Wave 50 Track 1: Day-12+ Live Frontier Daughter Colonies & Off-World Planet Migration Bridge
  //     (strictly untouched on Day 1-11; steps tributes/raids only once daughter colonies or ascended worlds exist)
  stepLiveOffworldMigrationDaily(s);

  // 5r. Wave 51 Track 2: Live Active Exoplanet World Modifiers & Legacy Continuity Bridge
  //     (strictly 0-work / 0-mutation no-op on World #1 ordinary homeworlds; idempotent once per day on World #2+)
  stepLiveExoplanetWorldDaily(s);

  // 5s. Wave 53 Track 1A: Day-8+ Live Living Town Festivals & Colonist Life-Story Memoirs Bridge
  //     (strictly untouched on Day 1-7; respects Suite 61 s.care.active silence; exact 30Hz === 60Hz)
  stepLiveTownMemoirsDaily(s);

  // 5t. Wave 53 Track 1B: Day-14+ Live Rival Empire Geopolitics, Crusades & Peace Summits Bridge
  //     (strictly untouched on Day 1-13; respects Suite 61 s.care.active silence; exact 30Hz === 60Hz)
  stepLiveRivalGeopoliticsDaily(s);

  // 5u. Wave 62 Track 1: Day-8+ Live RimWorld Disease/Immunity, Bionic Surgery, Quality Masterwork
  //     & Mood/Mental Breaks/Joy Variety/Room Impressiveness/Inspirations Bridge
  //     (strictly untouched on Day 1-7; respects Suite 61 s.care.active silence; exact 30Hz === 60Hz)
  stepLiveMedMoodDaily(s);

  // 6. Live per-room thermal cache refresh & deterministic score-ranked Storylet Director
  getCachedRoomThermalMap(s);
  stepStoryletDirector18(s);

  // Keep live campNews bounded at 24 entries (guarantees 0 unread ID evictions during busy rollovers;
  // save-time pruning in storage.ts keeps Autopilot saves strictly < 120 KB).
  trimLiveCampNews(s);

  if (dailyDue) {
    // Keep live state.livingExpansion strictly < 9.6 KB (< 10 KB) when all 20+ late-game
    // subsystems + Exoplanet coexist (runs once per day boundary -> zero per-tick overhead,
    // exact 30Hz === 60Hz parity, and NEVER trims live aiMind).
    const liveExp = (s as BridgeAugmentedState).livingExpansion;
    if (liveExp && getLivingExpansionByteLength(liveExp) > LIVING_EXPANSION_STAGE1_THRESHOLD_BYTES) {
      applyLivingExpansionBudgetDiet(s, liveExp);
    }
    clock.lastDailyBoundaryDay = s.day;
  }
}

/**
 * Read-only colony runtime summary for UI panels (WatchBar, Colony Overview, Chronicle, Endings).
 * Guaranteed pure read-only: never mutates `s` or triggers side effects.
 */
export function getLiveColonyRuntimeSnapshot(s: GameState): LiveColonyRuntimeSnapshot {
  const aug = s as BridgeAugmentedState;
  const clock = runtimeClocks.get(s);

  // 1. Settlement tier (prefer cached report; read-only fallback if bridge hasn't stepped yet)
  const report = clock?.lastSettlementReport ?? null;
  const reachedCount = aug.civicSystems14
    ? Object.keys(aug.civicSystems14.reachedTiers ?? {}).length
    : 0;
  const tierId: SettlementTierId = report
    ? report.currentTier
    : reachedCount >= 4
      ? 'regional_network'
      : reachedCount === 3
        ? 'civic_town'
        : reachedCount === 2
          ? 'powered_settlement'
          : reachedCount === 1
            ? 'productive_village'
            : 'camp';
  const displayTier = mapDisplayTier(tierId);
  const settlementTier = {
    tier: displayTier,
    tierId,
    civicLabel: report?.tierLabel ?? displayTier,
    nextTierLabel: report?.nextTierLabel ?? (tierId === 'camp' ? 'Productive Village' : null),
    nextTierProgress: report?.nextTierProgress ?? 0,
    unlockedFacilities: report?.unlockedFacilities.length ?? 0,
    summary:
      report?.summary ?? `${displayTier} — growing frontier settlement on Day ${s.day}.`,
  };

  // 2. Active scene cue (pure read-only priority check)
  const priorityEvent = prioritizeSingleMapEvent(s);
  let activeCue: LiveRuntimeCueSummary | null = null;
  if (priorityEvent) {
    activeCue = {
      id: priorityEvent.id,
      category: priorityEvent.category,
      headline: priorityEvent.title,
      subline: priorityEvent.summary,
      actionHint: priorityEvent.nextAction,
      focusX: priorityEvent.focusX,
      focusY: priorityEvent.focusY,
      actorId: priorityEvent.actorId,
    };
  } else {
    const candidates = collectOnMapSceneCandidates(s).sort(
      (a, b) => b.priority - a.priority || a.id.localeCompare(b.id)
    );
    const top = candidates[0];
    if (top) {
      activeCue = {
        id: top.id,
        category: top.category,
        headline: top.headline,
        subline: top.subline,
        actionHint: top.actionHint,
        focusX: top.focusX,
        focusY: top.focusY,
        actorId: top.actorId,
      };
    }
  }

  // 3. Forecast & haul summary (pure read-only)
  const forecast = computeColonyForecast(s);
  const power = getColonyPower(s);
  const haul = clock?.lastHaulAudit ?? auditLongHaulLogistics(s);
  const effectiveMeals = Math.floor(
    forecast.effectiveStock.meal + forecast.effectiveStock.raw_food * 0.5
  );
  const daysOfFoodLeft = Number.isFinite(forecast.consumptionRate.daysOfFoodLeft)
    ? Math.round(forecast.consumptionRate.daysOfFoodLeft * 10) / 10
    : 0;
  const powerNetW = Math.round(power.generated - power.demand);
  const forecastSummary: LiveForecastSummary = {
    daysOfFoodLeft,
    mealsPerDay: Math.round(forecast.consumptionRate.mealsPerDay * 10) / 10,
    effectiveMeals,
    woodStock: Math.floor(forecast.effectiveStock.wood),
    woodPerDayEstimate: Math.round(forecast.consumptionRate.woodPerDayEstimate * 10) / 10,
    powerGeneratedW: Math.round(power.generated),
    powerDemandW: Math.round(power.demand),
    powerNetW,
    batteryChargeWh: Math.round(power.storedWh),
    powered: power.powered,
    haulAvgOneWayTiles: haul.avgOneWayDistance,
    haulExceedsThreshold: haul.exceedsThreshold,
    coldRisk: forecast.seasonalPressure.coldRisk,
    summaryLine: `Food ${daysOfFoodLeft}d (${effectiveMeals} meals) · Wood ${Math.floor(forecast.effectiveStock.wood)} · Power ${powerNetW >= 0 ? '+' : ''}${powerNetW}W`,
  };

  // 4. Active stories count & pure read-only Family Legacy / Raider Commander summaries
  const ss = aug.signatureStories16;
  const eb = aug.everydayBonds16;
  const cp = aug.civicPolitics16;
  const tm = aug.tacticalMedicine17;
  const flankEncounters = tm
    ? (['N', 'S', 'E', 'W'] as const).reduce(
        (sum, f) => sum + (tm.flankMemory[f]?.encounters ?? 0),
        0
      )
    : 0;
  const tree = getFamilyTreeSummary(s);
  const gen2Count = Object.entries(tree.generationCounts).reduce(
    (sum, [genStr, count]) => (Number(genStr) >= 2 ? sum + count : sum),
    0
  );
  const latestHeirloom =
    tree.heirlooms.length > 0 ? tree.heirlooms[tree.heirlooms.length - 1] : null;
  const familySummary: LiveFamilySummary = {
    totalFamilies: tree.totalFamilies,
    highestGeneration: tree.highestGeneration,
    gen2Count,
    mentorshipCount: tree.mentorshipPairs.length,
    heirloomCount: tree.heirlooms.length,
    latestHeirloomName: latestHeirloom ? latestHeirloom.itemName : null,
    headline: tree.headline,
  };
  const cmdSummary = getRaiderCommanderSummary(s);
  const raiderCommanderSummary: LiveRaiderCommanderSummary = {
    lastTactic: cmdSummary.lastTactic,
    lastPrimaryFlank: cmdSummary.lastPrimaryFlank,
    lastFeintFlank: cmdSummary.lastFeintFlank,
    woundedRecoveredTotal: cmdSummary.woundedRecoveredTotal,
    parleysIssued: cmdSummary.parleysIssued,
    historyCount: cmdSummary.historyCount,
  };
  const activeStoriesCount =
    (ss?.weatherHistory.length ? 1 : 0) +
    (ss?.berryProvenance.namedRecipes.length ?? 0) +
    (ss?.rejectedTravelers.length ?? 0) +
    (ss?.rexAttachment ? 1 : 0) +
    (eb?.openingArcs.length ?? 0) +
    (eb?.sariArcs.length ?? 0) +
    (eb?.bedContentions.length ?? 0) +
    (eb?.familyLegacy?.heirlooms.length ?? 0) +
    (cp?.griefRecords.length ?? 0) +
    (cp?.commitments.filter((c) => c.status === 'active').length ?? 0) +
    (flankEncounters > 0 ? 1 : 0) +
    (cmdSummary.historyCount > 0 ? 1 : 0);

  // 5. Recent concise English civic highlights (pure read-only, capped at 6)
  const highlights: string[] = [];
  if (isColonyFestivalDay(s)) {
    const festHistory = cp?.festivalHistory ?? [];
    let todayFest: (typeof festHistory)[number] | undefined;
    for (let i = festHistory.length - 1; i >= 0; i--) {
      if (festHistory[i].day === s.day) {
        todayFest = festHistory[i];
        break;
      }
    }
    highlights.push(
      todayFest
        ? `Festival Day: ${todayFest.title} (${todayFest.participantIds.length} celebrating).`
        : 'Festival Day: Colony celebration active.'
    );
  }
  const activeEdicts = getActiveColonyEdicts(s);
  if (activeEdicts.length > 0) {
    const edictLabels = activeEdicts.map((e) => COLONY_EDICT_CATALOG[e.id].label).join(', ');
    highlights.push(`Charter Edicts (${activeEdicts.length}): ${edictLabels}.`);
  }
  const activeCitizenVenues = (cp?.enterprises ?? []).filter(
    (e) =>
      e.active &&
      (e.kind === 'tavern' || e.venueType === 'tavern_bar' || e.venueType === 'hearth_cafe')
  );
  if (activeCitizenVenues.length > 0) {
    const venueNames = activeCitizenVenues
      .slice(0, 2)
      .map((e) => e.name)
      .join(', ');
    highlights.push(
      `Citizen Taverns/Cafes (${activeCitizenVenues.length}): ${venueNames}.`
    );
  }
  if (gen2Count > 0 && highlights.length < 6) {
    const houseCount = Math.max(1, tree.totalFamilies);
    highlights.push(
      `Family Legacy: ${gen2Count} Gen-2${tree.highestGeneration > 2 ? '+' : ''} ${gen2Count === 1 ? 'child' : 'children'} across ${houseCount} ${houseCount === 1 ? 'house' : 'houses'}.`
    );
  }
  if (latestHeirloom && highlights.length < 6) {
    highlights.push(
      `Family Heirloom: "${latestHeirloom.itemName}" (${latestHeirloom.houseName}).`
    );
  }
  const activeTraditions = getActiveColonyTraditions(s);
  if (activeTraditions.length > 0 && highlights.length < 6) {
    const traditionLabels = activeTraditions
      .map((id) => COLONY_TRADITION_CATALOG[id].label)
      .join(', ');
    highlights.push(`Cultural Traditions (${activeTraditions.length}): ${traditionLabels}.`);
  }
  const pendingHearing = findActivePublicHearingCase(s);
  if (pendingHearing && highlights.length < 6) {
    highlights.push(`Public Hearing: ${pendingHearing.headline} (${pendingHearing.venueLabel}).`);
  }
  const relicsSummary = getInstalledRelicsSummary(s);
  if (relicsSummary.installedIds.length > 0 && highlights.length < 6) {
    const relicLabels = relicsSummary.installedIds
      .map((id) => `${FRONTIER_RELIC_CATALOG[id].name} (${FRONTIER_RELIC_CATALOG[id].effectLabel})`)
      .join(', ');
    highlights.push(`Installed Relics (${relicsSummary.installedIds.length}): ${relicLabels}.`);
  }
  const frontlineEvents = getWorldFrontlineEvents(s);
  const latestFrontline =
    frontlineEvents.length > 0 ? frontlineEvents[frontlineEvents.length - 1] : null;
  if (latestFrontline && highlights.length < 6) {
    highlights.push(`Frontline Dispatch: ${latestFrontline.impactSummary}`);
  }
  const openContracts = getOpenArtisanContracts(s);
  const readyContract = openContracts.find(
    (c) => getArtisanContractInventoryCount(s, c) >= c.quantityRequired
  );
  const contractReadyHighlight = readyContract
    ? `Guild Contract Ready: ${readyContract.quantityRequired} ${readyContract.itemLabel} for ${readyContract.factionName} (+${readyContract.silverPayout} Silver).`
    : null;
  const marketView = s.regionalMarket ? getRegionalMarketModifiers(s) : null;
  const marketHighlight = marketView
    ? `Regional Market: ${marketView.name} (${marketView.highlightedCommodity.replace(/_/g, ' ')} ${marketView.highlightedDeltaPct >= 0 ? '+' : ''}${marketView.highlightedDeltaPct}%).`
    : null;
  if (contractReadyHighlight && highlights.length < 6) {
    highlights.push(contractReadyHighlight);
  } else if (marketHighlight && highlights.length < 6) {
    highlights.push(marketHighlight);
  }
  const newsBudget = Math.max(1, 4 - highlights.length);
  for (const entry of (s.campNews?.entries ?? []).slice(0, newsBudget)) {
    if (highlights.length >= 6) break;
    highlights.push(`${entry.title}: ${entry.text}`);
  }
  if (contractReadyHighlight && marketHighlight && highlights.length < 6) {
    highlights.push(marketHighlight);
  }
  const sariArc = eb?.sariArcs[0];
  if (sariArc && sariArc.chronicle.length > 0 && highlights.length < 6) {
    highlights.push(sariArc.chronicle[sariArc.chronicle.length - 1]);
  }
  const geo = aug.geopoliticsLegacy17;
  if (geo?.autonomousCities.length && highlights.length < 6) {
    const c0 = geo.autonomousCities[0];
    highlights.push(
      `${c0.cityName} (${c0.policy.replace(/_/g, ' ')}) led by ${c0.leader.name}.`
    );
  }
  const recentCivicHighlights = highlights.slice(0, 6);

  // 6. World history summary (RF-262)
  const worldHistorySummary =
    geo?.preLandingHistory?.regionalStateSummary ??
    `Uncharted ${s.biome} frontier region (Day ${s.day}).`;

  // 7. 3-branch ending readiness (RF-238 — pure read-only)
  const stayReport = evaluateStayAndProsperReadiness(s);
  const oldCityAid = evaluateOldCityPowerAid(s);
  const idx = getColonyIndex(s);
  const livingCount = s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
  const resolvedNodes = (s.worldNodes ?? []).filter((n) => n.resolved).length;
  const alliedFactions = (s.factions ?? []).filter((f) => f.goodwill >= 35).length;

  // Migrate / Frontier Network readiness
  const migrateChecks = [
    livingCount >= 3,
    effectiveMeals >= Math.max(10, livingCount * 3),
    resolvedNodes >= 1 || alliedFactions >= 1 || (s.echoColonies?.length ?? 0) > 0,
    oldCityAid.available || (s.resources.silver ?? 0) >= 80,
  ];
  const migrateScore = Math.round(
    (migrateChecks.filter(Boolean).length / migrateChecks.length) * 100
  );
  const migrateReady = migrateChecks.every(Boolean);

  // Leave World / Orbital Launch readiness
  const hasStarshipTech = Boolean(s.research?.unlocked?.starship);
  const hasReactor = (idx.structureCounts.ship_reactor ?? 0) > 0;
  const orbitalStage = aug.transportOrbit17?.orbital?.currentStage ?? 'unstarted';
  const orbitChecks = [
    Boolean(s.research?.unlocked?.electricity),
    hasStarshipTech,
    hasReactor,
    s.shipLaunch?.active || orbitalStage === 'player_launch_decision' || power.powered,
  ];
  const orbitScore = Math.round(
    (orbitChecks.filter(Boolean).length / orbitChecks.length) * 100
  );
  const orbitReady = hasStarshipTech && hasReactor && power.powered;

  const stayAndProsper: LiveEndingBranchReadiness = {
    branch: 'stay_and_endure',
    label: 'Stay & Prosper',
    ready: stayReport.ready,
    score: stayReport.score,
    summary: stayReport.ready
      ? 'All 5 settlement pillars met for an independent charter.'
      : stayReport.unmetRequirements[0] ?? 'Strengthen shelter, food, and civic base.',
  };
  const migrateFrontier: LiveEndingBranchReadiness = {
    branch: 'migrate_frontier',
    label: 'Frontier Migration',
    ready: migrateReady,
    score: migrateScore,
    summary: migrateReady
      ? 'Caravan reserves and regional ties are ready for frontier migration.'
      : 'Build regional ties and travel rations for a frontier march.',
  };
  const leaveOrbit: LiveEndingBranchReadiness = {
    branch: 'leave_world_orbit',
    label: 'Orbital Launch',
    ready: orbitReady,
    score: orbitScore,
    summary: orbitReady
      ? 'Starship reactor powered and awaiting player launch authorization.'
      : hasStarshipTech
        ? 'Build and power the Ship Reactor to ready launch.'
        : 'Research Electricity and Starship engineering to unlock orbit.',
  };

  const branches = [stayAndProsper, migrateFrontier, leaveOrbit];
  branches.sort((a, b) => b.score - a.score);

  const cellar = computeCellarShelfLife(s);
  const storyletSummary = getStoryletDirectorSummary(s);
  const totalActiveStories = activeStoriesCount + (storyletSummary.activeStorylet ? 1 : 0);

  return {
    day: s.day,
    gameTime: s.gameTime,
    settlementTier,
    activeCue,
    forecastSummary,
    activeStoriesCount: totalActiveStories,
    recentCivicHighlights,
    worldHistorySummary,
    endingReadiness: {
      stayAndProsper,
      migrateFrontier,
      leaveOrbit,
      highestScoreBranch: branches[0].branch,
    },
    thermalSummary: {
      coldCellarActive: cellar.isColdCellar,
      storageRoomTemp: cellar.roomTemp,
      storageLabel: cellar.label,
      shelfLifeMultiplier: cellar.shelfLifeMultiplier,
      enclosedRoomsTracked: idx.rooms.size,
    },
    storyletSummary,
    familySummary,
    raiderCommanderSummary,
  };
}
