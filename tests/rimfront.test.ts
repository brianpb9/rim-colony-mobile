import {runSupplyJobTests} from './supplyJobs.test';
import {runMilestoneTests} from './milestones.test';
import {runHousingRecoveryTests} from './housingRecovery.test';
import {runJobForemanTests} from './jobForeman.test';
import {runAutoIndustryTests} from './autoIndustry.test';
import {runStockDeliveryTests} from './stockDelivery.test';
import {runFoodchainTests} from './foodchain.test';
import {runEndgameTests} from './endgame.test';
import {runProductionTests} from './production.test';
import {runFieldCropsTests} from './fieldCrops.test';
import {runNeighborhoodTests} from './neighborhood.test';
import {runGarmentTests} from './garments.test';
import {runPhoneOpenAITests} from './phoneOpenAI.test';
import { runOrdinaryHouseTests } from './ordinaryHouse.test';
import { runPrivateDebtTests } from './privateDebts.test';
import { runOrdinaryMarketTests } from './ordinaryMarket.test';
import { runLastPayTests } from './lastPay.test';
import { runPantryCareTests } from './pantryCare.test';
import { runFieldSenseTests } from './fieldSense.test';
import { runBriefingTests } from './briefing.test';
import { runMobilePlanTests } from './mobilePlan.test';
import { runInfirmaryTests } from './infirmary.test';
import { runBeliefsTests } from './beliefs.test';
import { runEconomyTests } from './economy.test';
import { runLegacyPoliticsTests } from './legacyPolitics.test';
import { runWorkCapacityTests } from './workCapacity.test';
import { runAdviserTests } from './adviser.test';
import { runLandscapeTests } from './landscape.test';
import { runSuccessionTests } from './succession.test';
import { runWeaponOrderTests } from './weaponOrders.test';
import { runRecipeTests } from './recipes.test';
import { runResearchOnlyTests } from './researchOnly.test';
import { runZoneCareTests } from './zoneCare.test';
import { runWardrobeTests } from './wardrobe.test';
import { runInitiativeTests } from './initiative.test';
import { runCombatOrderTests } from './combatOrders.test';
import { runAutopilotTests } from './autopilot.test';
import { runPowerPlanTests } from './powerPlan.test';
import { runBurialTests } from './burial.test';
import { runFoodRunTests } from './foodRun.test';
import { runWoodSupplyTests } from './woodSupply.test';
import { runLateLifeTests } from './lateLife.test';
import { runSquadTests } from './squad.test';
import { runBleedResponseTests } from './bleedResponse.test';
import { runMandateTests } from './mandate.test';
import { runReadinessTests } from './readiness.test';
import { runCareTests } from './care.test';
import { runTriageSafetyTests } from './triageSafety.test';
import { runWatchContinuityTests } from './watchContinuity.test';
import { runWatchSessionTests } from './watchSession.test';
import { runWatchDirectorTests } from './watchDirector.test';
import { runDeliberationTests } from './deliberation.test';
import { runHandsFreeTests } from './handsFree.test';
import { runContinuityTests } from './continuity.test';
import { runDiningTests } from './dining.test';
import { runDefenseTests } from './defense.test';
import { runSaveSafetyTests } from './saveSafety.test';
import { runRaidExitTests } from './raidExit.test';
import { runRiverReunionTests } from './riverReunion.test';
import { runPhoneBrainTests } from './phoneBrain.test';
import { runIdleAndForemanTests } from './idleAndForeman.test';
import { runEconomyChainTests } from './economyChain.test';
import { runLivingGrowth14Tests } from './livingGrowth14.test';
import { runProduction15Tests } from './production15.test';
import { runLivingStories16Tests } from './livingStories16.test';
import { runWorldDiplomacy17Tests } from './worldDiplomacy17.test';
import { runCivicGrowth14Tests } from './civicGrowth14.test';
import { runUxControls18Tests } from './uxControls18.test';
import { runSignatureStories16Tests } from './signatureStories16.test';
import { runMaterialChains15Tests } from './materialChains15.test';
import { runSupplyLogistics15Tests } from './supplyLogistics15.test';
import { runTransportOrbit17Tests } from './transportOrbit17.test';
import { runCivicPolitics16Tests } from './civicPolitics16.test';
import { runPerfPlatform18Tests } from './perfPlatform18.test';
import { runReadinessSurvival14Tests } from './readinessSurvival14.test';
import { runSettlementContinuity14Tests } from './settlementContinuity14.test';
import { runCognitionAndMemory16Tests } from './cognitionAndMemory16.test';
import { runEverydayBonds16Tests } from './everydayBonds16.test';
import { runSocietyLegacy16Tests } from './societyLegacy16.test';
import { runTacticalMedicine17Tests } from './tacticalMedicine17.test';
import { runGeopoliticsLegacy17Tests } from './geopoliticsLegacy17.test';
import { runUxAndContent18Tests } from './uxAndContent18.test';
import { runReleaseVerification18Tests } from './releaseVerification18.test';
import { runDefense5Raider18Tests } from './defense5Raider18.test';
import { runWatchInspectorUiTests } from './watchInspectorUi.test';
import { runWorldVisuals25dTests } from './worldVisuals25d.test';
import { runHearthsidePackaging18Tests } from './hearthsidePackaging18.test';
import { runSocietyWorldUiTests } from './societyWorldUi.test';
import { runHybridCouncil18Tests } from './hybridCouncil18.test';
import { runLiveRuntimeBridgeTests } from './liveRuntimeBridge.test';
import { runCivArchitectBiomes18Tests } from './civArchitectBiomes18.test';
import { runAutopilotZeroNag18Tests } from './autopilotZeroNag18.test';
import { runPhoneBrainStickyTests } from './phoneBrainSticky.test';
import { runDepthCraftingHeirlooms18Tests } from './depthCraftingHeirlooms18.test';
import { runDepthPsychSocial18Tests } from './depthPsychSocial18.test';
import { runDepthCombatMed18Tests } from './depthCombatMed18.test';
import { runDepthWorldLegacy18Tests } from './depthWorldLegacy18.test';
import { runDepthThermoStorylet18Tests } from './depthThermoStorylet18.test';
import { runDepthDistrictEntertainment18Tests } from './depthDistrictEntertainment18.test';
import { runWave9Day14CivTests } from './wave9Day14Civ.test';
import { runWave9LlmCivDirectorTests } from './wave9LlmCivDirector.test';
import { runWave9StoryletBattleUiTests } from './wave9StoryletBattleUi.test';
import { runWave9HardBiomeDefenseTests } from './wave9HardBiomeDefense.test';
import { runWave10LivingMapTests } from './wave10LivingMap.test';
import { runWave10CharacterSoulUiTests } from './wave10CharacterSoulUi.test';
import { runWave10LiveDramaRibbonTests } from './wave10LiveDramaRibbon.test';
import { runWave10WorldInnUiTests } from './wave10WorldInnUi.test';
import { runWave10EraForgeUiTests } from './wave10EraForgeUi.test';
import { runWave11SocialDramaTests } from './wave11SocialDrama.test';
import { runWave11LivingWorldTests } from './wave11LivingWorld.test';
import { runWave11AutoEraGrowthTests } from './wave11AutoEraGrowth.test';
import { runWave11MobilePolishTests } from './wave11MobilePolish.test';
import { runWave12EnclosedVillageTests } from './wave12EnclosedVillage.test';
import { runWave12SmartSimsTests } from './wave12SmartSims.test';
import { runWave12InstantLlmBrainTests } from './wave12InstantLlmBrain.test';
import { runWave12PhysicalVisitorsTests } from './wave12PhysicalVisitors.test';
import { runWave13Visuals25dTests } from './wave13Visuals25d.test';
import { runWave13FestivalsEdictsTests } from './wave13FestivalsEdicts.test';
import { runWave13MysteryExpeditionsTests } from './wave13MysteryExpeditions.test';
import { runWave13WatchGatesHudTests } from './wave13WatchGatesHud.test';
import { runWave14LiveCivicLoopTests } from './wave14LiveCivicLoop.test';
import { runWave14CivicEdictsUiTests } from './wave14CivicEdictsUi.test';
import { runWave14LlmGovernanceTests } from './wave14LlmGovernance.test';
import { runWave14WorldMysteryUiTests } from './wave14WorldMysteryUi.test';
import { runWave15CombatTacticsTests } from './wave15CombatTactics.test';
import { runWave15FamilyGenerationsTests } from './wave15FamilyGenerations.test';
import { runWave15EchoDynastyTests } from './wave15EchoDynasty.test';
import { runWave15LandscapeHudPolishTests } from './wave15LandscapeHudPolish.test';
import { runWave16LiveFamilyRaiderTests } from './wave16LiveFamilyRaider.test';
import { runWave16FamilyDynastyUiTests } from './wave16FamilyDynastyUi.test';
import { runWave16LlmDynastyDiplomatTests } from './wave16LlmDynastyDiplomat.test';
import { runWave16AtmosphereAudioTests } from './wave16AtmosphereAudio.test';
import { runWave17MobileDramaPolishTests } from './wave17MobileDramaPolish.test';
import { runWave17SelfTendMedicalTests } from './wave17SelfTendMedical.test';
import { runWave17DynamicEconomyTests } from './wave17DynamicEconomy.test';
import { runWave17CrewVoicesTests } from './wave17CrewVoices.test';
import { runWave18MarketContractsUiTests } from './wave18MarketContractsUi.test';
import { runWave18LlmMarketTraderTests } from './wave18LlmMarketTrader.test';
import { runWave18AutopilotTradeTownTests } from './wave18AutopilotTradeTown.test';
import { runWave18RaiderParleyUiTests } from './wave18RaiderParleyUi.test';
import { runWave19LivingCultureTests } from './wave19LivingCulture.test';
import { runWave19FrontierRelicsTests } from './wave19FrontierRelics.test';
import { runWave19LivingSquareVisualsTests } from './wave19LivingSquareVisuals.test';
import { runWave19QaMicroPolishTests } from './wave19QaMicroPolish.test';
import { runWave20LiveCultureRelicsTests } from './wave20LiveCultureRelics.test';
import { runWave20CultureHearingsUiTests } from './wave20CultureHearingsUi.test';
import { runWave20RelicsFrontlineUiTests } from './wave20RelicsFrontlineUi.test';
import { runWave20LlmCultureRelicsTests } from './wave20LlmCultureRelics.test';
import { runWave21NewsGapAndTownPulseTests } from './wave21NewsGapAndTownPulse.test';
import { runWave21LandscapeHudZeroOverlapTests } from './wave21LandscapeHudZeroOverlap.test';
import { runWave21LoreAndGrammarTests } from './wave21LoreAndGrammar.test';
import { runWave21LivingVisualsTests } from './wave21LivingVisuals.test';
import { runWave22FarmsKitchenScaleTests } from './wave22FarmsKitchenScale.test';
import { runWave22IndoorArmoryWardrobeTests } from './wave22IndoorArmoryWardrobe.test';
import { runWave22VisibleStockpileVisualsTests } from './wave22VisibleStockpileVisuals.test';
import { runWave22SmartTechSocialAiTests } from './wave22SmartTechSocialAi.test';
import { runWave22LeaderHandsFreeTests } from './wave22LeaderHandsFree.test';
import { runWave22ApparelHelmetArmorTests } from './wave22ApparelHelmetArmor.test';
import { runWave23ModularStarshipTests } from './wave23ModularStarship.test';
import { runWave23StarshipHelmetVisualsTests } from './wave23StarshipHelmetVisuals.test';
import { runWave23DepotArmorShipUiTests } from './wave23DepotArmorShipUi.test';
import { runWave23ShipAutopilotLlmTests } from './wave23ShipAutopilotLlm.test';
import { runWave24TileInspectorAndQaPolishTests } from './wave24TileInspectorAndQaPolish.test';
import { runWave24GearMaintenanceSalvageTests } from './wave24GearMaintenanceSalvage.test';
import { runWave24DiplomacyCaravanAlliesTests } from './wave24DiplomacyCaravanAllies.test';
import { runWave24LaunchAlliesVisualsTests } from './wave24LaunchAlliesVisuals.test';
import { runWave25DiplomacyAlliesUiTests } from './wave25DiplomacyAlliesUi.test';
import { runWave25MendSalvageUiTests } from './wave25MendSalvageUi.test';
import { runWave25LlmDiplomacyMaintenanceTests } from './wave25LlmDiplomacyMaintenance.test';
import { runWave25SeasonalWeatherLifeTests } from './wave25SeasonalWeatherLife.test';
import { runWave26ProductionMachinesTests } from './wave26ProductionMachines.test';
import { runWave26RanchCaptiveLiveTests } from './wave26RanchCaptiveLive.test';
import { runWave26RanchCaptiveUiTests } from './wave26RanchCaptiveUi.test';
import { runWave26MachinesRanchVisualsTests } from './wave26MachinesRanchVisuals.test';
import { runWave27ProductionMachinesIITests } from './wave27ProductionMachinesII.test';
import { runWave27MachineRepairUiTests } from './wave27MachineRepairUi.test';
import { runWave27AutopilotIndustryLlmTests } from './wave27AutopilotIndustryLlm.test';
import { runWave27MachinesIIVisualsTests } from './wave27MachinesIIVisuals.test';
import { runWave28ProductionMachinesIIITests } from './wave28ProductionMachinesIII.test';
import { runWave28BundleDietAndMachineUiTests } from './wave28BundleDietAndMachineUi.test';
import { runWave28AutopilotProdIIILlmTests } from './wave28AutopilotProdIIILlm.test';
import { runWave28MachinesIIIVisualsTests } from './wave28MachinesIIIVisuals.test';
import { runWave29PowerGridCoreTests } from './wave29PowerGridCore.test';
import { runWave29PowerGridUiTests } from './wave29PowerGridUi.test';
import { runWave29AutopilotPowerLlmTests } from './wave29AutopilotPowerLlm.test';
import { runWave29PowerGridVisualsTests } from './wave29PowerGridVisuals.test';
import { runWave30CleanDelegationAiTests } from './wave30CleanDelegationAi.test';
import { runWave30Day30DeadlockFixTests } from './wave30Day30DeadlockFix.test';
import { runWave30LiveAiMindHudTests } from './wave30LiveAiMindHud.test';
import { runWave30LiveBridgeStewardTests } from './wave30LiveBridgeSteward.test';
import { runWave30LiveWorldMapUiTests } from './wave30LiveWorldMapUi.test';
import { runWave30SocietyFaithUiTests } from './wave30SocietyFaithUi.test';
import { runWave30TacticalAssaultUiTests } from './wave30TacticalAssaultUi.test';
import { runWave30TechBionicsModuleTests } from './wave30TechBionicsModule.test';
import { runWave31IdeoligionFaithModuleTests } from './wave31IdeoligionFaithModule.test';
import { runWave32LivingJobsMarketModuleTests } from './wave32LivingJobsMarketModule.test';
import { runWave33ArchitecturalEvolutionModuleTests } from './wave33ArchitecturalEvolutionModule.test';
import { runWave34FrontierTransportModuleTests } from './wave34FrontierTransportModule.test';
import { runWave35NorlandCourtCombatModuleTests } from './wave35NorlandCourtCombatModule.test';
import { runWave36DynamicThreatDirectorModuleTests } from './wave36DynamicThreatDirectorModule.test';
import { runWave37GrandWorldMapModuleTests } from './wave37GrandWorldMapModule.test';
import { runWave38GrandWorldMapCanvasTests } from './wave38GrandWorldMapCanvas.test';
import { runWave39LayeredDefenseModuleTests } from './wave39LayeredDefenseModule.test';
import { runWave40OffensiveRaidMapModuleTests } from './wave40OffensiveRaidMapModule.test';
import { runWave41AiMindDialogueModuleTests } from './wave41AiMindDialogueModule.test';
import { runWave42ProactiveStewardAiTests } from './wave42ProactiveStewardAi.test';
import { runWave43ArchitectCleanerNightlifeTests } from './wave43ArchitectCleanerNightlife.test';
import { runWave44GovernmentCivilWarModuleTests } from './wave44GovernmentCivilWarModule.test';
import { runWave45MayorPetsAndCivDriveTests } from './wave45MayorPetsAndCivDrive.test';
import { runWave31LiveMedZzztEngineTests } from './wave31LiveMedZzztEngine.test';
import { runWave31LiveThreatsDefenseTests } from './wave31LiveThreatsDefense.test';
import { runWave31LiveEstatesCivicTests } from './wave31LiveEstatesCivic.test';
import { runWave31LiveTransportCourtLlmTests } from './wave31LiveTransportCourtLlm.test';
import { runWave31FrontierLife25dTests } from './wave31FrontierLife25d.test';
import { runWave32LiveBridgeLifeTests } from './wave32LiveBridgeLife.test';
import { runWave32SocietyRegimesPetsUiTests } from './wave32SocietyRegimesPetsUi.test';
import { runWave32TechBooksLabUiTests } from './wave32TechBooksLabUi.test';
import { runWave32TileFrontierUiTests } from './wave32TileFrontierUi.test';
import { runWave32EmergentSandboxEventsTests } from './wave32EmergentSandboxEvents.test';
import { runWave33LiveEmergentBridgeTests } from './wave33LiveEmergentBridge.test';
import { runWave33RimworldWeaponsArmorTests } from './wave33RimworldWeaponsArmor.test';
import { runWave33BlackMarketNemesisUiTests } from './wave33BlackMarketNemesisUi.test';
import { runWave33LlmEmergentArmorTests } from './wave33LlmEmergentArmor.test';
import { runWave34LiveArmorEngineTests } from './wave34LiveArmorEngine.test';
import { runWave34ArmorMarvels25dTests } from './wave34ArmorMarvels25d.test';
import { runWave34ArmoryPowerUiTests } from './wave34ArmoryPowerUi.test';
import { runWave34MultiColonyFederationTests } from './wave34MultiColonyFederation.test';
import { runWave35LiveFederationBridgeTests } from './wave35LiveFederationBridge.test';
import { runWave35FederationWorldUiTests } from './wave35FederationWorldUi.test';
import { runWave35AutoArmorFedAiTests } from './wave35AutoArmorFedAi.test';
import { runWave35StructuresTempTests } from './wave35StructuresTemp.test';
import { runWave36LiveStructTempBridgeTests } from './wave36LiveStructTempBridge.test';
import { runWave36StructTemp25dTests } from './wave36StructTemp25d.test';
import { runWave36TileComfortUiTests } from './wave36TileComfortUi.test';
import { runWave36CommsOrbitalPodsTests } from './wave36CommsOrbitalPods.test';
import { runWave37LiveCommsPodsBridgeTests } from './wave37LiveCommsPodsBridge.test';
import { runWave37OrbitalPodsUiTests } from './wave37OrbitalPodsUi.test';
import { runWave37OrbitalPods25dTests } from './wave37OrbitalPods25d.test';
import { runWave37AnomalyOdysseyTests } from './wave37AnomalyOdyssey.test';
import { runWave38LiveAnomOdysBridgeTests } from './wave38LiveAnomOdysBridge.test';
import { runWave38AnomOdysWorldUiTests } from './wave38AnomOdysWorldUi.test';
import { runWave38AnomOdys25dTests } from './wave38AnomOdys25d.test';
import { runWave38LlmOrbitalAnomTests } from './wave38LlmOrbitalAnom.test';
import { runWave39LiveCourtMechsBridgeTests } from './wave39LiveCourtMechsBridge.test';
import { runWave39CourtMechsUiTests } from './wave39CourtMechsUi.test';
import { runWave39MechsCourt25dTests } from './wave39MechsCourt25d.test';
import { runWave39AutoColdMechsTests } from './wave39AutoColdMechs.test';
import { runWave40StrategicSiegeAiTests } from './wave40StrategicSiegeAi.test';
import { runWave40LlmCourtMechsTests } from './wave40LlmCourtMechs.test';
import { runWave40DistrictPlannerTests } from './wave40DistrictPlanner.test';
import { runWave40WatchBarPolishTests } from './wave40WatchBarPolish.test';
import { runWave41LiveSiegeAiBridgeTests } from './wave41LiveSiegeAiBridge.test';
import { runWave41SiegeFx25dTests } from './wave41SiegeFx25d.test';
import { runWave41SiegeCmdUiTests } from './wave41SiegeCmdUi.test';
import { runWave41LlmSiegeDirTests } from './wave41LlmSiegeDir.test';
import { runWave42AutoSiegeRespTests } from './wave42AutoSiegeResp.test';
import { runWave42LiveDistrictsBridgeTests } from './wave42LiveDistrictsBridge.test';
import { runWave42QuarterFx25dTests } from './wave42QuarterFx25d.test';
import { runWave42TileDistrictUiTests } from './wave42TileDistrictUi.test';
import { runWave43ExperimentalInnovationTests } from './wave43ExperimentalInnovation.test';
import { runWave43LiveDynastyKidsBridgeTests } from './wave43LiveDynastyKidsBridge.test';
import { runWave43WeddingKids25dTests } from './wave43WeddingKids25d.test';
import { runWave43DynastyInnovUiTests } from './wave43DynastyInnovUi.test';
import { runWave44LlmInnovDynTests } from './wave44LlmInnovDyn.test';
import { runWave44AutoInnovDynTests } from './wave44AutoInnovDyn.test';
import { runWave44AiMindInnovUiTests } from './wave44AiMindInnovUi.test';
import { runWave44MaritimeTradePoliticsTests } from './wave44MaritimeTradePolitics.test';
import { runWave45AlienTechAscensionTests } from './wave45AlienTechAscension.test';
import { runWave45LiveMaritimeBridgeTests } from './wave45LiveMaritimeBridge.test';
import { runWave45RendererMaritimeShipsTests } from './wave45RendererMaritimeShips.test';
import { runWave45MaritimePortUiTests } from './wave45MaritimePortUi.test';
import { runWave46RendererVolumetric25dTests } from './wave46RendererVolumetric25d.test';
import { runWave46TechCivMissionTests } from './wave46TechCivMission.test';
import { runWave46DynamicStorytellerTests } from './wave46DynamicStoryteller.test';
import { runWave46LiveAlienKidsBridgeTests } from './wave46LiveAlienKidsBridge.test';
import { runWave47Day63GridCityAntiDeadlockTests } from './wave47Day63GridCityAntiDeadlock.test';
import { runWave47LiveStorytellerBridgeUiTests } from './wave47LiveStorytellerBridgeUi.test';
import { runWave47AlienLabUiTests } from './wave47AlienLabUi.test';
import { runWave47RendererAlienInteriorsTests } from './wave47RendererAlienInteriors.test';
import { runWave48AlienBuildMachinesTests } from './wave48AlienBuildMachines.test';
import { runWave48MasterCitySchoolTests } from './wave48MasterCitySchool.test';
import { runWave48RendererSmoothKidsAlienTests } from './wave48RendererSmoothKidsAlien.test';
import { runWave48AlienBuildTileUiTests } from './wave48AlienBuildTileUi.test';
import { runWave49LlmAlienCityTests } from './wave49LlmAlienCity.test';
import { runWave49LiveAlienSchoolTests } from './wave49LiveAlienSchool.test';
import { runWave49OffworldMigrationTests } from './wave49OffworldMigration.test';
import { runWave49UiCitySchoolHudTests } from './wave49UiCitySchoolHud.test';
import { runWave50LiveOffworldBridgeTests } from './wave50LiveOffworldBridge.test';
import { runWave50OffworldColoniesUiTests } from './wave50OffworldColoniesUi.test';
import { runWave50RendererOffworldFxTests } from './wave50RendererOffworldFx.test';
import { runWave50LlmAutoExpansionTests } from './wave50LlmAutoExpansion.test';
import { runWave51ExoplanetNewWorldTests } from './wave51ExoplanetNewWorld.test';
import { runWave51LiveExoplanetBridgeTests } from './wave51LiveExoplanetBridge.test';
import { runWave51RendererExoplanetFxTests } from './wave51RendererExoplanetFx.test';
import { runWave51ExoplanetLegacyUiTests } from './wave51ExoplanetLegacyUi.test';
import { runWave52RivalGeopoliticsTests } from './wave52RivalGeopolitics.test';
import { runWave52LivingTownMemoirsTests } from './wave52LivingTownMemoirs.test';
import { runWave52AppNewWorldLaunchTests } from './wave52AppNewWorldLaunch.test';
import { runWave52AutonomousDistrictScaleTests } from './wave52AutonomousDistrictScale.test';
import { runWave53LiveGeoTownBridgeTests } from './wave53LiveGeoTownBridge.test';
import { runWave53GeoMemoirsUiTests } from './wave53GeoMemoirsUi.test';
import { runWave53RendererFestivalGeoFxTests } from './wave53RendererFestivalGeoFx.test';
import { runWave53LlmGeoFestivalTests } from './wave53LlmGeoFestival.test';
import { runWave54MobileBuildHudPolishTests } from './wave54MobileBuildHudPolish.test';
import { runWave54AiMindDramaUxPolishTests } from './wave54AiMindDramaUxPolish.test';
import { runWave54WatchResearchUxPolishTests } from './wave54WatchResearchUxPolish.test';
import { runWave54SocietyTileUxPolishTests } from './wave54SocietyTileUxPolish.test';
import { runWave55MultiBiomeStressBenchTests } from './wave55MultiBiomeStressBench.test';
import { runWave56ShipSchoolDefenseFixTests } from './wave56ShipSchoolDefenseFix.test';
import { runWave56AlienRaidSupplyFixTests } from './wave56AlienRaidSupplyFix.test';
import { runWave56LiveAlienDietFixTests } from './wave56LiveAlienDietFix.test';
import { runWave56ExoplanetBlueprintCarryFixTests } from './wave56ExoplanetBlueprintCarryFix.test';
import { runWave57SmoothKidsBridgeTests } from './wave57SmoothKidsBridge.test';
import { runWave57SmoothKidsRendererTests } from './wave57SmoothKidsRenderer.test';
import { runWave57ZeroGabutGatheringTests } from './wave57ZeroGabutGathering.test';
import { runWave57CompAlienClassicFixTests } from './wave57CompAlienClassicFix.test';
import { runWave59MobileHudZeroOverlapTests } from './wave59MobileHudZeroOverlap.test';
import { runWave59AiMindZeroTruncationTests } from './wave59AiMindZeroTruncation.test';
import { runWave59SpeechHudClampTests } from './wave59SpeechHudClamp.test';
import { runWave61RimworldMedQualTests } from './wave61RimworldMedQual.test';
import { runWave61RimworldMoodMentalTests } from './wave61RimworldMoodMental.test';
import { runWave61MultiUniverseCoreTests } from './wave61MultiUniverseCore.test';
import { runWave61RendererMedQualFxTests } from './wave61RendererMedQualFx.test';
import { runWave62LiveMedMoodBridgeTests } from './wave62LiveMedMoodBridge.test';
import { runWave62UiMedMoodQualTests } from './wave62UiMedMoodQual.test';
import { runWave62AutoLlmMedMoodTests } from './wave62AutoLlmMedMood.test';
import { runWave62RimworldAgriTamingTests } from './wave62RimworldAgriTaming.test';
import { runWave63LiveAgriCaravanBridgeTests } from './wave63LiveAgriCaravanBridge.test';
import { runWave63UiAgriCaravansTests } from './wave63UiAgriCaravans.test';
import { runWave63AutoLlmAgriCaravanTests } from './wave63AutoLlmAgriCaravan.test';
import { runWave63RendererAgriCaravanFxTests } from './wave63RendererAgriCaravanFx.test';
import { runWave64MechanoidClustersCoreTests } from './wave64MechanoidClustersCore.test';
import { runWave64RoyaltyPsycastsCoreTests } from './wave64RoyaltyPsycastsCore.test';
import { runWave64BiotechXenogeneticsCoreTests } from './wave64BiotechXenogeneticsCore.test';
import { runWave64IdeologyPreceptsCoreTests } from './wave64IdeologyPreceptsCore.test';
import { runWave65LiveMechRoyaltyBridgeTests } from './wave65LiveMechRoyaltyBridge.test';
import { runWave65UiMechRoyaltyTests } from './wave65UiMechRoyalty.test';
import { runWave65AutoLlmMechRoyaltyTests } from './wave65AutoLlmMechRoyalty.test';
import { runWave65RendererMechRoyaltyFxTests } from './wave65RendererMechRoyaltyFx.test';
import { runWave66LiveBiotechIdeoBridgeTests } from './wave66LiveBiotechIdeoBridge.test';
import { runWave66UiBiotechIdeoTests } from './wave66UiBiotechIdeo.test';
import { runWave66AutoLlmBiotechIdeoTests } from './wave66AutoLlmBiotechIdeo.test';
import { runWave66RendererBiotechIdeoFxTests } from './wave66RendererBiotechIdeoFx.test';
import { runWave67CrossDlcSynergyCoreTests } from './wave67CrossDlcSynergyCore.test';
import { runWave67LiveQualityCombatEngineTests } from './wave67LiveQualityCombatEngine.test';
import { runWave67FreeThinkingSimMindsCoreTests } from './wave67FreeThinkingSimMindsCore.test';
import { runWave67RendererSynergyBossFxTests } from './wave67RendererSynergyBossFx.test';
import { runWave68LiveSynergySimMindsBridgeTests } from './wave68LiveSynergySimMindsBridge.test';
import { runWave68UiBossSimMindsTests } from './wave68UiBossSimMinds.test';
import { runWave68AutoLlmSynergyMindsTests } from './wave68AutoLlmSynergyMinds.test';
import { runWave68MultiEraArchitecturalEvolutionTests } from './wave68MultiEraArchitecturalEvolution.test';
import { runWave69LiveMultiEraArchBridgeTests } from './wave69LiveMultiEraArchBridge.test';
import { runWave69UiMultiEraArchTests } from './wave69UiMultiEraArch.test';
import { runWave69AutoLlmMultiEraArchTests } from './wave69AutoLlmMultiEraArch.test';
import { runWave69RendererMultiEraArchFxTests } from './wave69RendererMultiEraArchFx.test';
import { runCampLifeTests, runCampMatrix, runCouncilTests } from './campLife.test';
import { runRescueTestsLiving } from './rescue.test';
import { runSocialLivingTests } from './socialLiving.test';
import { runCrewTests } from './crew.test';
import { runEntryTests } from './entry.test';
import { runLibraryTests } from './library.test';
import { runJacketProjectTests } from './jacketProject.test';
import { runProjectTests } from './projects.test';
import { runProjectSiteTests } from './projectSites.test';
import { runAudioBankTests } from './audioBank.test';
import { runDeerShelterTests } from './deerShelter.test';
import { runAudioTests } from './audio.test';
import { runChronicleTests } from './chronicle.test';
import { runWildlifeTests } from './wildlife.test';
import { runRestTests } from './rest.test';
import { runRiverTests, runRescueTests, runContinuousTests } from './river.test';
import { runJourneyTests } from './journey.test';
import { runAwayTests } from './away.test';
import { runBattleMemoryTests } from './battle-memory.test';
import { SoundManager } from '../src/game/sound';
import { applyToolBatch, prefabCost, undoLastBuildBatch } from '../src/game/engine';
import { ROOM_PREFABS } from '../src/game/constants';
import {
  BASE_UNIT_PRICES,
  DEFAULT_TRADER_SILVER,
  DEFAULT_TRADER_STOCK,
  SECONDS_PER_DAY,
  STRUCTURES,
  TECH_TREE,
  TRADE_OFFERS,
  TradeOffer,
  WEAPONS,
} from '../src/game/constants';
import {
  getColonyIndex,
  invalidateColonyIndex,
  markGridDirty,
} from '../src/game/colonyIndex';
import { chooseUtilityJob, explainWhyNotWorking } from '../src/game/ai/utility';
import {
  addAlert,
  applyToolAtTile,
  canFactionDamage,
  commandRescuePawn,
  craftWeapon,
  equipColonistWeapon,
  executeTrade,
  getColonyPower,
  getCriticalTriageStatus,
  getCurrentMilestone,
  getPawnImpairment,
  getShelterStatus,
  hasLineOfSight,
  maybeTriggerClassicHumanMoment,
  relocateStructureWithHistory,
  repairStructureAt,
  resolveArrivalEvent,
  resolveOwedLifeOffer,
  resolvePostRaidProposal,
  resolveRaidNegotiation,
  selectResearchTech,
  setPawnPriority,
  startEchoWorldMigration,
  startShipLaunch,
  stepSimulation,
  triggerStorytellerEvent,
  useFieldMedkit,
} from '../src/game/engine';
import {
  createColonist,
  createDeer,
  createHealthyBodyParts,
  createInitialGameState,
  uid,
} from '../src/game/mapGen';
import {
  computeReachableTiles,
  findNearestWalkable,
  findReachableEdgeSpawn,
} from '../src/game/pathfinding';
import {
  adjustRelation,
  evaluateReciprocityForPawn,
  getRelation,
  recordRescueBond,
  respondToReciprocityOffer,
  tickPromisesAndConsequences,
} from '../src/game/social/social';
import {
  COLONY_KEY_PREFIX,
  LEGACY_SAVE_KEY,
  MAX_SAVE_SLOTS,
  SLOTS_INDEX_KEY,
  encodeTiles,
  listSaveSlots,
  loadPlayerLegacy,
  loadSaveSlot,
  recoverOrphanedSlots,
  saveGame,
  togglePinSaveSlot,
} from '../src/game/storage';
import {
  hasUrgentColonyCrisis,
  initStoryPrototypes,
  resolveBedJacketChoice,
  resolveOffBeatSignalChoice,
  stepEarlyPrototypes,
} from '../src/game/story/earlyPrototypes';
import { extractRealStoryMoments } from '../src/game/story/chronicle';
import {
  actOnRiverLead,
  callRexToPawn,
  chooseFirstLightPath,
  customizeFirstLightCamp,
  getScoutChoreImpact,
  placePortableLamp,
  settleRiverLight,
  stepFirstLight,
  triggerLampBlink,
} from '../src/game/story/firstLight';
import { GameState, Pawn, ResourceType, TechId } from '../src/game/types';
import {
  buildEchoRecordFromState,
  getOfferEffectivePrice,
  launchExpedition,
  resolveExpeditionChoice,
  runVault30SeedComparison,
  stepExpeditions,
  stepLivingWorldDay,
  tickEchoColonies,
} from '../src/game/world/livingWorld';

// ---------------------------------------------------------------------------
// Minimal Deterministic Test Harness
// ---------------------------------------------------------------------------

interface SuiteResult {
  name: string;
  passed: boolean;
  assertions: number;
  durationMs: number;
  detail?: string;
  error?: string;
}

interface MockStorageWithQuota extends Storage {
  __setQuotaError?: (enabled: boolean) => void;
}

let currentSuiteAssertions = 0;

function assert(condition: unknown, message: string): asserts condition {
  currentSuiteAssertions += 1;
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  currentSuiteAssertions += 1;
  if (actual !== expected) {
    throw new Error(
      `Assertion failed: ${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`
    );
  }
}

function withSeededRandom<T>(seed: number, fn: () => T): T {
  const orig = Math.random;
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

function withRandomSequence<T>(values: number[], fn: () => T): T {
  const orig = Math.random;
  let idx = 0;
  Math.random = () => {
    const v = values[idx % values.length];
    idx += 1;
    return v;
  };
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

function resetStorage(): MockStorageWithQuota {
  const storage = globalThis.localStorage as MockStorageWithQuota;
  storage.__setQuotaError?.(false);
  storage.clear();
  return storage;
}

/**
 * Creates a deterministic GameState whose opening roll is guaranteed to avoid
 * random bonus colonists (openingRoll === 0) so scenario crew counts stay exact.
 */
function createCleanState(
  colonyName: string,
  biome: GameState['biome'] = 'temperate',
  difficulty: GameState['difficulty'] = 'classic',
  scenario: GameState['scenario'] = 'crashlanded'
): GameState {
  // Find a deterministic seed that avoids openingRoll === 0 (Escape Pod Survivor)
  for (let seed = 101; seed < 200; seed++) {
    const s = withSeededRandom(seed, () =>
      createInitialGameState(colonyName, biome, difficulty, scenario)
    );
    if (s.openingEventTitle !== 'Escape Pod Survivor') {
      invalidateColonyIndex();
      return s;
    }
  }
  return createInitialGameState(colonyName, biome, difficulty, scenario);
}

function clearTileArea(
  state: GameState,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const tile = state.tiles[y]?.[x];
      if (!tile) continue;
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.cropGrowth = 0;
      tile.structure = null;
      tile.blueprint = null;
      tile.designation = 'none';
      tile.fire = 0;
      tile.filth = 0;
    }
  }
  markGridDirty(state);
}

// ---------------------------------------------------------------------------
// Suite 1: P0-01 Save Integrity
// ---------------------------------------------------------------------------
function suite1SaveIntegrity(): string {
  const storage = resetStorage();

  // 1a. Colony A survives creating Colony B without saving B
  const colA = createCleanState('Aegis Outpost', 'temperate', 'classic', 'crashlanded');
  colA.day = 2;
  colA.resources.silver = 515;
  const saveRes1 = saveGame(colA);
  assert(saveRes1.ok, 'Initial saveGame(colA) should succeed');
  assert(Boolean(colA.colonyId), 'saveGame(colA) must assign colonyId');

  // Create Colony B without saving it
  const colB = createCleanState('Boreal Ghost', 'tundra', 'classic', 'lost_tribe');
  assert(colB.colonyName === 'Boreal Ghost', 'Colony B created in memory');

  const slotsAfterB = listSaveSlots();
  assert(
    slotsAfterB.some((slot) => slot.colonyId === colA.colonyId && slot.colonyName === 'Aegis Outpost'),
    'Colony A must remain listed in listSaveSlots() after creating unsaved Colony B'
  );
  const loadedA = loadSaveSlot(colA.colonyId!);
  assert(loadedA !== null, 'Colony A must remain loadable via loadSaveSlot()');
  assertEqual(loadedA.colonyName, 'Aegis Outpost', 'Loaded Colony A name matches');
  assertEqual(loadedA.resources.silver, 515, 'Loaded Colony A resources match');

  // 1b. Second save creates `_bak` mirror; corrupting primary recovers automatically
  colA.day = 4;
  colA.resources.silver = 888;
  const saveRes2 = saveGame(colA);
  assert(saveRes2.ok, 'Second saveGame(colA) should succeed and write _bak mirror');
  assert(
    storage.getItem(`${COLONY_KEY_PREFIX}${colA.colonyId}_bak`) !== null,
    'Backup mirror key (_bak) must exist after second save'
  );

  // Corrupt primary slot JSON
  storage.setItem(`${COLONY_KEY_PREFIX}${colA.colonyId}`, '{corrupted_json:::invalid');
  const recovered = loadSaveSlot(colA.colonyId!);
  assert(recovered !== null, 'loadSaveSlot must automatically recover from _bak mirror');
  assertEqual(recovered.recoveredFromBackup, true, 'recoveredFromBackup flag must be true');
  assertEqual(recovered.colonyName, 'Aegis Outpost', 'Recovered colony name matches');
  assertEqual(recovered.day, 2, 'Recovered state reflects prior valid _bak snapshot (day 2)');
  assertEqual(recovered.resources.silver, 515, 'Recovered silver matches _bak snapshot');
  assert(
    recovered.alerts.some((a) => a.title === 'Colony Recovered from Backup'),
    'Recovery alert must be added on backup restore'
  );

  // 1c. Legacy v2 auto-migration
  resetStorage();
  const legacyV2 = createCleanState('Legacy Frontier', 'desert', 'classic', 'crashlanded');
  delete legacyV2.colonyId;
  delete legacyV2.weaponStash;
  delete legacyV2.directorState;
  legacyV2.day = 5;
  legacyV2.resources.steel = 240;
  storage.setItem(LEGACY_SAVE_KEY, JSON.stringify(legacyV2));

  const migratedSlots = listSaveSlots();
  assertEqual(migratedSlots.length, 1, 'Legacy v2 save must auto-migrate into v3 slots index');
  assertEqual(
    storage.getItem(LEGACY_SAVE_KEY),
    null,
    'Legacy v2 key must be removed after verified migration'
  );
  const migratedLoaded = loadSaveSlot(migratedSlots[0].colonyId);
  assert(migratedLoaded !== null, 'Migrated v2 colony must load cleanly via loadSaveSlot');
  assertEqual(migratedLoaded.colonyName, 'Legacy Frontier', 'Migrated colony name preserved');
  assertEqual(migratedLoaded.day, 5, 'Migrated colony day preserved');
  assertEqual(migratedLoaded.resources.steel, 240, 'Migrated colony resources preserved');
  assert(Boolean(migratedLoaded.weaponStash), 'Migrated state backfills weaponStash');
  assert(Boolean(migratedLoaded.directorState), 'Migrated state backfills directorState');

  // 1d. Compressed tile payload < 90 KB
  const payloadBytes = migratedSlots[0].bytes;
  const encodedTilesBytes = new TextEncoder().encode(
    JSON.stringify(encodeTiles(colA.tiles))
  ).length;
  assert(
    encodedTilesBytes < 90 * 1024,
    `Encoded tiles payload must be < 90 KB (got ${(encodedTilesBytes / 1024).toFixed(1)} KB)`
  );
  assert(
    payloadBytes < 90 * 1024,
    `Full compressed save payload must be < 90 KB (got ${(payloadBytes / 1024).toFixed(1)} KB)`
  );

  // 1e. QuotaExceededError returns { ok: false } honestly
  storage.__setQuotaError?.(true);
  const colQuota = createCleanState('Quota Colony', 'temperate', 'classic', 'crashlanded');
  const quotaRes = saveGame(colQuota);
  storage.__setQuotaError?.(false);
  assertEqual(quotaRes.ok, false, 'saveGame must return { ok: false } on QuotaExceededError');
  assert(
    typeof quotaRes.error === 'string' && /quota/i.test(quotaRes.error),
    'QuotaExceededError result must include descriptive quota error message'
  );

  return `encodedTiles=${(encodedTilesBytes / 1024).toFixed(1)}KB, fullSave=${(payloadBytes / 1024).toFixed(1)}KB`;
}

// ---------------------------------------------------------------------------
// Suite 2: P0-02 Zero-Arbitrage Economy
// ---------------------------------------------------------------------------
function suite2ZeroArbitrageEconomy(): string {
  const mults = [0.82, 1.0, 1.25];
  const offersByRes = new Map<Exclude<ResourceType, 'silver'>, { buy?: TradeOffer; sell?: TradeOffer }>();

  for (const offer of TRADE_OFFERS) {
    const entry = offersByRes.get(offer.resource) ?? {};
    if (offer.side === 'buy') entry.buy = offer;
    else entry.sell = offer;
    offersByRes.set(offer.resource, entry);
  }

  let pairsChecked = 0;

  for (const mult of mults) {
    const marketMults: Partial<Record<ResourceType, number>> = {
      wood: mult,
      stone: mult,
      steel: mult,
      raw_food: mult,
      meal: mult,
      medicine: mult,
    };

    // Check every resource present in TRADE_OFFERS (and synthetic mirror leg if one-sided)
    for (const [res, pair] of offersByRes.entries()) {
      const baseUnit = BASE_UNIT_PRICES[res];
      const buyOffer: TradeOffer = pair.buy ?? {
        id: `synthetic_buy_${res}`,
        label: `Buy 10 ${res}`,
        side: 'buy',
        resource: res,
        quantity: 10,
        give: { type: 'silver', amount: Math.ceil(10 * baseUnit * 1.35) },
        receive: { type: res, amount: 10 },
      };
      const sellOffer: TradeOffer = pair.sell ?? {
        id: `synthetic_sell_${res}`,
        label: `Sell 10 ${res}`,
        side: 'sell',
        resource: res,
        quantity: 10,
        give: { type: res, amount: 10 },
        receive: { type: 'silver', amount: Math.max(1, Math.floor(10 * baseUnit * 0.72)) },
      };

      const buyEff = getOfferEffectivePrice(buyOffer, marketMults);
      const sellEff = getOfferEffectivePrice(sellOffer, marketMults);

      // Item quantities must never be scaled by market multipliers
      assertEqual(
        buyEff.receiveAmount,
        buyOffer.receive.amount,
        `Buy item quantity for ${res} at mult=${mult} must remain fixed`
      );
      assertEqual(
        sellEff.giveAmount,
        sellOffer.give.amount,
        `Sell item quantity for ${res} at mult=${mult} must remain fixed`
      );

      // Net 0 items round-trip: buy sellQty * buyQty items, then sell buyQty * sellQty items
      const buyCount = sellEff.giveAmount;
      const sellCount = buyEff.receiveAmount;
      const netItems = buyCount * buyEff.receiveAmount - sellCount * sellEff.giveAmount;
      assertEqual(netItems, 0, `Round-trip net items for ${res} must be 0`);

      const silverSpent = buyCount * buyEff.giveAmount;
      const silverEarned = sellCount * sellEff.receiveAmount;
      const silverDelta = silverEarned - silverSpent;

      assert(
        silverDelta < 0,
        `Buy-then-sell net 0 ${res} at mult=${mult} must have strict negative Silver delta (got ${silverDelta})`
      );
      assert(
        buyEff.unitPrice > sellEff.unitPrice * 1.35,
        `Buy unit price (${buyEff.unitPrice}) must exceed 1.35x sell unit price (${sellEff.unitPrice}) for ${res} at mult=${mult}`
      );
      pairsChecked++;
    }

    // Live executeTrade round-trip on the real two-sided pair in TRADE_OFFERS (buy_meals: 6, sell_meals: 5)
    const s = createCleanState('Market Test', 'temperate', 'classic', 'crashlanded');
    s.marketMultipliers = { ...marketMults };
    s.trader = {
      available: true,
      leavesAt: 9999,
      name: 'Audit Caravan',
      factionId: 'starfarer_guild',
      stock: { ...DEFAULT_TRADER_STOCK, meal: 100 },
      traderSilver: 2000,
      visitId: `visit_roundtrip_${mult}`,
    };
    s.resources.silver = 2000;
    const startMeals = s.resources.meal;
    const startSilver = s.resources.silver;

    // Buy 5x6 = 30 meals, then sell 6x5 = 30 meals (net 0 meals)
    for (let i = 0; i < 5; i++) {
      assert(executeTrade(s, 'buy_meals'), `buy_meals #${i + 1} should succeed at mult=${mult}`);
    }
    for (let i = 0; i < 6; i++) {
      assert(executeTrade(s, 'sell_meals'), `sell_meals #${i + 1} should succeed at mult=${mult}`);
    }
    assertEqual(s.resources.meal, startMeals, `Net meals after round-trip at mult=${mult} must be unchanged`);
    assert(
      s.resources.silver < startSilver,
      `Live executeTrade round-trip at mult=${mult} must result in strict negative Silver delta (${s.resources.silver - startSilver})`
    );
  }

  // Trader availability, stock depletion, and traderSilver depletion checks
  const s = createCleanState('Trade Limits', 'temperate', 'classic', 'crashlanded');
  s.marketMultipliers = { wood: 1.0, steel: 1.0 };
  s.resources.silver = 1000;
  s.resources.wood = 200;

  // Fails when trader.available === false
  s.trader.available = false;
  assertEqual(executeTrade(s, 'buy_steel'), false, 'executeTrade must fail when trader.available === false');
  assertEqual(executeTrade(s, 'sell_wood'), false, 'sell offer must fail when trader.available === false');

  // Fails when stock runs out
  s.trader = {
    available: true,
    leavesAt: 9999,
    name: 'Limited Stock Caravan',
    factionId: 'starfarer_guild',
    stock: { steel: 35 },
    traderSilver: 40,
    visitId: 'visit_limits',
  };
  assertEqual(executeTrade(s, 'buy_steel'), true, 'First buy_steel succeeds with 35 stock');
  assertEqual(s.trader.stock?.steel, 0, 'Trader steel stock depletes to 0');
  const silverBeforeOos = s.resources.silver;
  assertEqual(executeTrade(s, 'buy_steel'), false, 'Second buy_steel must fail when stock runs out');
  assertEqual(s.resources.silver, silverBeforeOos, 'Player silver unchanged when buy fails for zero stock');

  // Fails when traderSilver runs out
  s.trader.traderSilver = 40;
  assertEqual(executeTrade(s, 'sell_wood'), true, 'First sell_wood (32 Ag) succeeds with 40 traderSilver');
  assert(
    (s.trader.traderSilver ?? 0) < 32,
    'Trader silver drops below cost of another sell_wood'
  );
  const woodBeforeEmpty = s.resources.wood;
  assertEqual(executeTrade(s, 'sell_wood'), false, 'Second sell_wood must fail when traderSilver runs out');
  assertEqual(s.resources.wood, woodBeforeEmpty, 'Player wood unchanged when sell fails for low traderSilver');

  return `${pairsChecked} resource/mult pairs verified, zero arbitrage`;
}

// ---------------------------------------------------------------------------
// Suite 3: P0-03 Owned Armory & Crafting
// ---------------------------------------------------------------------------
function suite3OwnedArmoryAndCrafting(): string {
  const s = createCleanState('Zero Armory', 'temperate', 'classic', 'naked_brutality');
  const lina = s.pawns.find((p) => p.faction === 'colony');
  assert(lina !== undefined, 'Zero-Manifest must spawn Lina');
  assertEqual(lina.weapon, 'fists', 'Zero-Manifest colonist must start with fists');

  const initialStashTotal = Object.values(s.weaponStash ?? {}).reduce((a, b) => a + (b ?? 0), 0);
  assertEqual(initialStashTotal, 0, 'Zero-Manifest must start with 0 weapons in weaponStash');

  // Cannot equip unowned SMG
  assertEqual(
    equipColonistWeapon(s, lina.id, 'smg'),
    false,
    'equipColonistWeapon(smg) must return false when not owned'
  );
  assertEqual(lina.weapon, 'fists', 'Colonist weapon must remain fists after rejected equip');

  // Cannot craft SMG without 'armory' tech even with enough Steel
  s.resources.steel = 100;
  assertEqual(
    craftWeapon(s, 'smg'),
    false,
    'craftWeapon(smg) must fail when armory tech is locked'
  );
  assertEqual(s.resources.steel, 100, 'Steel must not be deducted on failed craft');

  // Unlock 'armory' -> craft & equip SMG to Lina
  s.research.unlocked.armory = true;
  const smgSteelCost = WEAPONS.smg.craftCost!.steel!;
  assertEqual(
    craftWeapon(s, 'smg', lina.id),
    true,
    'craftWeapon(smg, lina.id) must succeed once armory is unlocked and Steel is available'
  );
  assertEqual(
    s.resources.steel,
    100 - smgSteelCost,
    `Steel must be deducted by exact SMG cost (${smgSteelCost})`
  );
  assertEqual(lina.weapon, 'smg', 'Lina must now have smg equipped');
  assertEqual(s.weaponStash?.smg ?? 0, 0, 'Stash must have 0 remaining SMGs after equipping to Lina');

  // Second colonist CANNOT duplicate that single SMG
  const usedNames = new Set(s.pawns.map((p) => p.name));
  const secondCol = createColonist(lina.x + 1, lina.y, 1, 'fists', usedNames);
  s.pawns.push(secondCol);
  assertEqual(
    equipColonistWeapon(s, secondCol.id, 'smg'),
    false,
    'Second colonist cannot duplicate Lina\'s equipped SMG'
  );
  assertEqual(secondCol.weapon, 'fists', 'Second colonist weapon remains fists');
  assertEqual(lina.weapon, 'smg', 'Lina retains her SMG');

  // Unequipping to fists returns 1 SMG to weaponStash
  assertEqual(
    equipColonistWeapon(s, lina.id, 'fists'),
    true,
    'Unequipping SMG to fists must succeed'
  );
  assertEqual(lina.weapon, 'fists', 'Lina is now unarmed (fists)');
  assertEqual(s.weaponStash?.smg, 1, 'Unequipping must return exactly 1 SMG to weaponStash');

  // Now second colonist can legitimately equip the returned SMG
  assertEqual(
    equipColonistWeapon(s, secondCol.id, 'smg'),
    true,
    'Second colonist can equip the returned SMG from stash'
  );
  assertEqual(s.weaponStash?.smg, 0, 'Stash drops back to 0 once second colonist equips SMG');

  return 'owned armory, tech gate, steel cost, anti-duplication verified';
}

// ---------------------------------------------------------------------------
// Suite 4: P0-04 Combat Matrix, Swept Raycast, Clock & Zero-Manifest Loot
// ---------------------------------------------------------------------------
function suite4CombatSweptClockZeroLoot(): string {
  // 4a. 7x7 Faction Damage Matrix
  assertEqual(canFactionDamage('trader', 'colony'), false, 'Trader must NOT damage colony');
  assertEqual(canFactionDamage('trader', 'raider'), true, 'Trader MUST be able to damage raider');
  assertEqual(canFactionDamage('colony', 'trader'), false, 'Colony must NOT damage friendly trader');
  assertEqual(canFactionDamage('colony', 'raider'), true, 'Colony MUST damage raider');
  assertEqual(canFactionDamage('raider', 'colony'), true, 'Raider MUST damage colony');
  assertEqual(canFactionDamage('raider', 'trader'), true, 'Raider MUST damage trader');

  // 4b. High-speed charge_rifle projectile at 3x speed (rawDt = 0.1) stopped by 1-tile stone wall
  const sWall = createCleanState('Raycast Test', 'temperate', 'classic', 'crashlanded');
  sWall.nextEventAt = 99999;
  clearTileArea(sWall, 14, 15, 32, 22);
  // Move existing pawns far away on the same horizontal axis (y=18.5) so nothing interferes
  for (const p of sWall.pawns) {
    if (p.faction === 'colony') {
      p.x = 5.5;
      p.y = 18.5;
      p.drafted = true;
      p.weapon = 'fists';
    }
  }
  // Place 1-tile stone wall at (20, 18)
  sWall.tiles[18][20].structure = { type: 'stone_wall', hp: 340, maxHp: 340 };
  markGridDirty(sWall);

  const targetRaider: Pawn = {
    ...createColonist(22.5, 18.5, 9, 'fists', new Set(['TargetDummy'])),
    id: 'raider_wall_test',
    name: 'WallDummy',
    faction: 'raider',
    hp: 100,
    maxHp: 100,
  };
  sWall.pawns.push(targetRaider);

  // At speed=3, rawDt=0.1 -> dt=0.32 -> charge_rifle moves 34 * 0.32 = 10.88 tiles in 1 tick!
  sWall.projectiles.push({
    id: 'charge_wall_test',
    x: 17.5,
    y: 18.5,
    prevX: 17.5,
    prevY: 18.5,
    vx: WEAPONS.charge_rifle.projectileSpeed,
    vy: 0,
    targetX: 28.5,
    targetY: 18.5,
    damage: WEAPONS.charge_rifle.damage,
    sourceFaction: 'colony',
    color: WEAPONS.charge_rifle.color,
    life: 1.2,
  });

  sWall.speed = 3;
  stepSimulation(sWall, 0.1);
  assertEqual(
    sWall.projectiles.length,
    0,
    'High-speed charge_rifle projectile must be terminated upon hitting 1-tile stone wall'
  );
  assertEqual(
    targetRaider.hp,
    100,
    'Target behind 1-tile stone wall must take 0 damage (zero wall tunneling at 3x speed)'
  );

  // Control check: remove wall -> exact same high-speed projectile DOES hit target
  sWall.tiles[18][20].structure = null;
  markGridDirty(sWall);
  targetRaider.x = 22.5;
  targetRaider.y = 18.5;
  targetRaider.path = [];
  sWall.projectiles.push({
    id: 'charge_open_test',
    x: 17.5,
    y: 18.5,
    prevX: 17.5,
    prevY: 18.5,
    vx: WEAPONS.charge_rifle.projectileSpeed,
    vy: 0,
    targetX: 28.5,
    targetY: 18.5,
    damage: WEAPONS.charge_rifle.damage,
    sourceFaction: 'colony',
    color: WEAPONS.charge_rifle.color,
    life: 1.2,
  });
  stepSimulation(sWall, 0.1);
  assert(
    targetRaider.hp < 100,
    'Control: without wall, swept charge_rifle projectile hits target cleanly'
  );

  // 4c. Midnight Clock Rollover: Day 1 starts at 07:30 -> rolls to Day 2 at 00:00 (NOT 07:30!)
  const sClock = createCleanState('Clock Test', 'temperate', 'classic', 'crashlanded');
  sClock.nextEventAt = 99999;
  sClock.speed = 1;
  assertEqual(sClock.day, 1, 'Colony starts on Day 1');
  assertEqual(sClock.hour, 7.5, 'Colony starts at 07:30');

  // 16.5 game hours from 07:30 to 24:00 = (16.5 / 24) * SECONDS_PER_DAY = 82.5s
  const secToMidnight = (16.5 / 24) * SECONDS_PER_DAY;
  sClock.gameTime = secToMidnight - 0.5; // 23:54
  stepSimulation(sClock, 0.05);
  assertEqual(sClock.day, 1, 'Before 00:00 midnight, day must still be 1');
  assert(sClock.hour > 23.5 && sClock.hour < 24, 'Clock should be just before midnight');

  // Cross midnight (00:00)
  for (let i = 0; i < 10; i++) {
    stepSimulation(sClock, 0.08);
  }
  assertEqual(sClock.day, 2, 'Crossing 00:00 midnight must roll day from 1 to 2');
  assert(sClock.hour >= 0 && sClock.hour < 1.0, `Hour just after midnight must be 00:xx (got ${sClock.hour.toFixed(2)})`);

  // Verify 07:30 on Day 2 stays Day 2 (does NOT double-roll at 07:30)
  sClock.gameTime = SECONDS_PER_DAY;
  stepSimulation(sClock, 0.05);
  assertEqual(sClock.day, 2, 'At 07:30 on Day 2, day must remain 2');

  // 4d. Zero-Manifest Loot check: 0 groundItems and 0 resources
  const sZero = createInitialGameState('Zero Loot', 'tundra', 'chill', 'naked_brutality');
  assertEqual(sZero.groundItems.length, 0, 'Zero-Manifest must spawn with 0 groundItems');
  const resKeys: ResourceType[] = ['wood', 'steel', 'stone', 'raw_food', 'meal', 'medicine', 'silver'];
  for (const key of resKeys) {
    assertEqual(sZero.resources[key], 0, `Zero-Manifest resource ${key} must be 0`);
  }

  return 'matrix + 10.88-tile swept raycast + 00:00 midnight rollover + zero-manifest loot verified';
}

// ---------------------------------------------------------------------------
// Suite 5: P1-01 & P1-02 Adaptive Enclosed Shelter Milestones
// ---------------------------------------------------------------------------
function suite5AdaptiveEnclosedShelter(): string {
  const s = createCleanState('Shelter Test', 'temperate', 'classic', 'crashlanded');
  const aliveCols = s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
  assertEqual(aliveCols, 3, 'Drop-Pod Survivors should have 3 living colonists');

  // Clear a 7x6 patch and place 3 beds in open air
  clearTileArea(s, 17, 13, 24, 19);
  s.tiles[16][19].structure = { type: 'bed', hp: 90, maxHp: 90 };
  s.tiles[16][20].structure = { type: 'bed', hp: 90, maxHp: 90 };
  s.tiles[16][21].structure = { type: 'bed', hp: 90, maxHp: 90 };
  markGridDirty(s);

  const openShelter = getShelterStatus(s);
  const openMilestone = getCurrentMilestone(s);
  assertEqual(openShelter.beds, 3, '3 open-air beds placed');
  assertEqual(openShelter.shelteredBeds, 0, 'Open-air beds must count as 0 shelteredBeds');
  assertEqual(openMilestone.step, 1, 'Milestone must stay at Step 1 when beds are in open air');

  // Enclose the 3 beds with a 5x4 Wood Wall box (x=18..22, y=15..18) + 1 Door at (20, 18)
  for (let x = 18; x <= 22; x++) {
    s.tiles[15][x].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
    s.tiles[18][x].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
  }
  for (let y = 16; y <= 17; y++) {
    s.tiles[y][18].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
    s.tiles[y][22].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
  }
  s.tiles[18][20].structure = { type: 'door', hp: 110, maxHp: 110 };
  markGridDirty(s);

  const enclosedShelter = getShelterStatus(s);
  const enclosedMilestone = getCurrentMilestone(s);
  assertEqual(enclosedShelter.shelteredBeds, 3, 'All 3 beds inside walls + door must count as shelteredBeds');
  assert(enclosedShelter.enclosedRooms >= 1, 'Enclosed room must be detected by flood-fill');
  assertEqual(enclosedMilestone.step, 2, 'Milestone must advance to Step 2 once 3 beds are enclosed');

  // Adaptive scenario targets: Wayfarer Clan (5 beds) & Charter Envoy (1 bed)
  const tribe = createCleanState('Wayfarer Test', 'temperate', 'classic', 'lost_tribe');
  const tribeShelter = getShelterStatus(tribe);
  const tribeMilestone = getCurrentMilestone(tribe);
  assertEqual(tribeShelter.neededBeds, 5, 'Wayfarer Clan must require 5 sheltered beds');
  assertEqual(tribeMilestone.total, 5, 'Wayfarer Clan Step 1 milestone target must be 5');

  const envoy = createCleanState('Envoy Test', 'temperate', 'classic', 'rich_explorer');
  const envoyShelter = getShelterStatus(envoy);
  const envoyMilestone = getCurrentMilestone(envoy);
  assertEqual(envoyShelter.neededBeds, 1, 'Charter Envoy must require 1 sheltered bed');
  assertEqual(envoyMilestone.total, 1, 'Charter Envoy Step 1 milestone target must be 1');

  return 'Drop-Pod(3), Wayfarer(5), Envoy(1) & enclosed flood-fill verified';
}

// ---------------------------------------------------------------------------
// Suite 6: Part 5 Research Pacing & Prerequisites
// ---------------------------------------------------------------------------
function suite6ResearchPacingAndPrereqs(): string {
  const s = createCleanState('Research Test', 'temperate', 'classic', 'crashlanded');
  s.nextEventAt = 99999;

  // Prerequisite enforcement
  assertEqual(
    selectResearchTech(s, 'starship'),
    false,
    'selectResearchTech(starship) must return false when electricity/precision_turrets are locked'
  );
  assert(
    s.research.activeTech !== 'starship',
    'activeTech must not be set to locked starship tech'
  );
  assertEqual(
    selectResearchTech(s, 'armory'),
    false,
    'selectResearchTech(armory) must return false when electricity is locked'
  );

  // Setup a single dedicated scholar at a Research Desk
  const scholar = s.pawns.find((p) => p.faction === 'colony')!;
  s.pawns = [scholar]; // keep single scholar so no other pawn auto-selects next tech
  const deskX = 27;
  const deskY = 18;
  clearTileArea(s, deskX - 2, deskY - 2, deskX + 2, deskY + 2);
  s.tiles[deskY][deskX].structure = { type: 'research_bench', hp: 110, maxHp: 110 };
  markGridDirty(s);

  scholar.x = deskX + 0.5;
  scholar.y = deskY + 1.2;
  scholar.food = 100;
  scholar.rest = 100;
  scholar.skills.intellectual = 10;
  scholar.roles = {
    builder: false,
    miner: false,
    grower: false,
    cook: false,
    doctor: false,
    hauler: false,
    researcher: true,
  };
  scholar.priorities = {
    builder: 0,
    miner: 0,
    grower: 0,
    cook: 0,
    doctor: 0,
    hauler: 0,
    researcher: 1,
  };
  scholar.path = [];

  assertEqual(selectResearchTech(s, 'electricity'), true, 'selectResearchTech(electricity) succeeds');
  s.research.progress.electricity = 0;
  scholar.job = { type: 'research', targetX: deskX, targetY: deskY, label: 'Researching' };

  // Simulate 30 seconds at 1x speed (300 ticks * 0.1s)
  s.speed = 1;
  for (let i = 0; i < 300; i++) {
    scholar.food = 100;
    scholar.rest = 100;
    stepSimulation(s, 0.1);
  }
  const rpAfter30s = s.research.progress.electricity;
  assert(rpAfter30s > 5, `Scholar should make meaningful RP progress in 30s (got ${rpAfter30s.toFixed(1)})`);
  assert(
    rpAfter30s < 120 && !s.research.unlocked.electricity,
    `30s at 1x speed must NOT unlock Tier-1 electricity (120 RP; got ${rpAfter30s.toFixed(1)} RP)`
  );

  // Completing a tech sets activeTech = null (no silent auto-advance)
  s.research.progress.electricity = 119.6;
  scholar.job = { type: 'research', targetX: deskX, targetY: deskY, label: 'Researching' };
  let guard = 0;
  while (!s.research.unlocked.electricity && guard < 100) {
    stepSimulation(s, 0.1);
    guard++;
  }
  assertEqual(s.research.unlocked.electricity, true, 'Electricity should unlock upon reaching 120 RP');
  assertEqual(
    s.research.activeTech,
    null,
    'Completing a tech must set activeTech = null (no silent auto-advance)'
  );

  return `30s scholar progress=${rpAfter30s.toFixed(1)}/120 RP, prereqs & null-on-complete verified`;
}

// ---------------------------------------------------------------------------
// Suite 7: Part 10 Per-Limb Health, Impairment & Realistic Medkit
// ---------------------------------------------------------------------------
function suite7PerLimbHealthAndMedkit(): string {
  const s = createCleanState('Medical Test', 'temperate', 'classic', 'crashlanded');
  s.nextEventAt = 99999;
  const col = s.pawns.find((p) => p.faction === 'colony')!;
  s.pawns = [col];
  clearTileArea(s, 18, 15, 28, 21);

  col.x = 22.5;
  col.y = 18.5;
  col.hp = col.maxHp;
  col.hasArmor = false;
  col.drafted = true;
  col.path = [];
  s.speed = 1;

  // Baseline healthy impairment
  const baseImp = getPawnImpairment(col);
  assertEqual(baseImp.moveMult, 1.0, 'Healthy colonist has moveMult === 1.0');
  assertEqual(baseImp.workMult, 1.0, 'Healthy colonist has workMult === 1.0');
  assertEqual(baseImp.accuracyMult, 1.0, 'Healthy colonist has accuracyMult === 1.0');

  // Hit colonist with real hostile projectiles targeting arm (roll 0.40) and leg (roll 0.75)
  const hitWithRoll = (rollVal: number) => {
    s.projectiles.push({
      id: uid('rproj'),
      x: 21.8,
      y: 18.5,
      prevX: 21.8,
      prevY: 18.5,
      vx: 24,
      vy: 0,
      targetX: 23.5,
      targetY: 18.5,
      damage: 20,
      sourceFaction: 'raider',
      color: '#ef4444',
      life: 0.6,
    });
    withRandomSequence([rollVal], () => {
      stepSimulation(s, 0.05);
    });
  };

  hitWithRoll(0.4); // left_arm
  hitWithRoll(0.75); // left_leg

  assert(Boolean(col.bodyParts), 'Colonist must have bodyParts record');
  assert(
    col.bodyParts!.left_arm.status !== 'healthy',
    'left_arm must record injury status after combat hit'
  );
  assert(
    col.bodyParts!.left_leg.status !== 'healthy',
    'left_leg must record injury status after combat hit'
  );

  const injuredImp = getPawnImpairment(col);
  assert(injuredImp.woundedParts.length >= 2, 'woundedParts must list damaged limbs');
  assert(injuredImp.moveMult < 1.0, `Injured leg must reduce moveMult < 1.0 (got ${injuredImp.moveMult})`);
  assert(injuredImp.workMult < 1.0, `Injured arm must reduce workMult < 1.0 (got ${injuredImp.workMult})`);
  assert(
    injuredImp.accuracyMult < 1.0,
    `Injured arm must reduce accuracyMult < 1.0 (got ${injuredImp.accuracyMult})`
  );

  // Medkit while paused (speed === 0) must return false
  col.hp = 14;
  col.downed = true;
  col.bleeding = 0.85;
  s.resources.medicine = 5;
  s.speed = 0;

  assertEqual(useFieldMedkit(s, col.id), false, 'useFieldMedkit must return false while speed === 0');
  assertEqual(s.resources.medicine, 5, 'Medicine must not be consumed while paused');
  assertEqual(col.hp, 14, 'HP must remain 14 while paused');
  assertEqual(col.bleeding, 0.85, 'Bleeding must remain unchanged while paused');

  // Medkit while unpaused stabilizes bleeding and adds +18 HP (not instant full HP!)
  s.speed = 1;
  assertEqual(useFieldMedkit(s, col.id), true, 'useFieldMedkit must succeed while unpaused');
  assertEqual(col.bleeding, 0, 'useFieldMedkit must stabilize bleeding to 0');
  assertEqual(col.hp, 32, 'useFieldMedkit from downed 14 HP must add +18 HP -> 32 HP (not instant full HP)');
  assert(col.hp < col.maxHp, 'Stabilized pawn must not instantly jump to maxHp');
  assertEqual(col.downed, true, 'Critically wounded pawn (<35% HP) remains stabilized/downed until bed/doctor');
  assertEqual(s.resources.medicine, 4, 'useFieldMedkit must consume 1 Medicine');
  assertEqual(col.bodyParts!.left_arm.treated, true, 'Wounded left_arm marked treated by medkit');
  assertEqual(col.bodyParts!.left_leg.bleeding, 0, 'Wounded left_leg bleeding stopped');

  return `impairment(move=${injuredImp.moveMult.toFixed(2)}, work=${injuredImp.workMult.toFixed(2)}, acc=${injuredImp.accuracyMult.toFixed(2)}), medkit +18HP`;
}

// ---------------------------------------------------------------------------
// Suite 8: Part 14 Power Consistency — Reactor, Solar Flare & Turrets
// ---------------------------------------------------------------------------
function suite8PowerReactorFlareTurrets(): string {
  const s = createCleanState('Power Test', 'temperate', 'classic', 'crashlanded');
  s.nextEventAt = 99999;
  clearTileArea(s, 18, 12, 34, 24);

  // Move colonists far away and unarmed so only turrets fire
  for (const p of s.pawns) {
    if (p.faction === 'colony') {
      p.x = 4.5;
      p.y = 4.5;
      p.drafted = true;
      p.weapon = 'fists';
    }
  }

  // Place Ship Reactor + connected support hull with 0W grid -> startShipLaunch must fail
  s.tiles[16][24].structure = { type: 'ship_reactor', hp: 450, maxHp: 450 };
  s.tiles[16][25].structure = { type: 'ship_beam', hp: 220, maxHp: 220 };
  s.tiles[16][26].structure = { type: 'ship_beam', hp: 220, maxHp: 220 };
  s.tiles[15][25].structure = { type: 'ship_engine', hp: 300, maxHp: 300 };
  s.tiles[17][25].structure = { type: 'ship_engine', hp: 300, maxHp: 300 };
  s.tiles[16][27].structure = { type: 'ship_ai_core', hp: 280, maxHp: 280 };
  s.tiles[15][26].structure = { type: 'ship_casket', hp: 200, maxHp: 200 };
  s.tiles[17][26].structure = { type: 'ship_casket', hp: 200, maxHp: 200 };
  s.tiles[15][27].structure = { type: 'ship_casket', hp: 200, maxHp: 200 };
  s.batteryCharge = 0;
  s.weather = { type: 'clear', endsAt: 99999 };
  s.gameTime = 22.5; // 12:00 noon
  s.hour = 12.0;
  markGridDirty(s);

  assertEqual(getColonyPower(s).generated, 0, 'Power generated must be 0W with no Solar/Battery');
  assertEqual(startShipLaunch(s), false, 'startShipLaunch must fail at 0W');
  assertEqual(s.shipLaunch.active, false, 'shipLaunch.active must remain false');

  // Add Solar Panel + Battery -> startShipLaunch succeeds!
  s.tiles[16][22].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
  s.tiles[16][23].structure = { type: 'battery', hp: 100, maxHp: 100 };
  s.batteryCharge = 300;
  markGridDirty(s);

  assertEqual(startShipLaunch(s), true, 'startShipLaunch must succeed with Solar + Battery powered');
  assertEqual(s.shipLaunch.active, true, 'shipLaunch.active must become true');
  s.shipLaunch.nextWaveAt = 99999;

  // Step briefly in clear weather -> progress rises
  s.speed = 1;
  for (let i = 0; i < 10; i++) {
    stepSimulation(s, 0.05);
  }
  const progressBeforeFlare = s.shipLaunch.progress;
  assert(progressBeforeFlare > 0, 'Ship launch progress must increase when powered in clear weather');

  // Place Auto-Turret + nearby hostile raider with clear LoS
  s.tiles[18][25].structure = { type: 'turret', hp: 160, maxHp: 160, cooldown: 0 };
  markGridDirty(s);
  const raider: Pawn = {
    ...createColonist(29.5, 18.5, 11, 'fists', new Set(['FlareTarget'])),
    id: 'raider_flare_target',
    name: 'FlareRaider',
    faction: 'raider',
    hp: 100,
    maxHp: 100,
  };
  s.pawns.push(raider);

  // Trigger Solar Flare -> shipLaunch.progress MUST NOT increase & Auto-Turret MUST NOT fire
  s.weather = { type: 'solar_flare', endsAt: s.gameTime + 100 };
  s.projectiles = [];
  for (let i = 0; i < 20; i++) {
    stepSimulation(s, 0.05);
  }
  assertEqual(
    s.shipLaunch.progress,
    progressBeforeFlare,
    'During solar_flare, shipLaunch.progress must NOT increase'
  );
  assertEqual(
    s.projectiles.filter((p) => p.id.startsWith('tproj')).length,
    0,
    'During solar_flare, Auto-Turrets must NOT fire projectiles'
  );

  assertEqual(raider.hp,100,'During the flare, no same-frame shot may hit either');
  // Control: clear solar flare -> Auto-Turret fires & shipLaunch resumes
  s.weather = { type: 'clear', endsAt: s.gameTime + 100 };
  s.tiles[18][25].structure!.cooldown = 0;
  const enemyBefore=raider.hp;
  let turretFired = false;
  for (let i = 0; i < 6; i++) {
    stepSimulation(s, 0.05);
    // A nearby raider can be hit within the very first 50 ms tick.
    if (s.projectiles.some((p) => p.id.startsWith('tproj')) ||
        (raider.hp < enemyBefore && (s.tiles[18][25].structure!.cooldown??0)>0)) {
      turretFired = true;
    }
  }
  assert(turretFired, 'Control: Auto-Turret fires once solar_flare clears and grid is powered');
  assert(
    s.shipLaunch.progress > progressBeforeFlare,
    'Control: shipLaunch.progress resumes once solar_flare clears'
  );

  // Battery charging during day solar surplus & discharging at night
  const sBat = createCleanState('Battery Test', 'temperate', 'classic', 'crashlanded');
  sBat.nextEventAt = 99999;
  clearTileArea(sBat, 20, 15, 28, 21);
  sBat.tiles[18][22].structure = { type: 'solar_panel', hp: 130, maxHp: 130 }; // +420W day, 0W night
  sBat.tiles[18][23].structure = { type: 'battery', hp: 100, maxHp: 100 }; // 600 Wh max
  sBat.tiles[18][24].structure = { type: 'lamp', hp: 60, maxHp: 60 }; // 40W demand
  sBat.weather = { type: 'clear', endsAt: 99999 };
  sBat.batteryCharge = 200;
  sBat.speed = 1;
  markGridDirty(sBat);

  // Noon (hour 12.0 -> gameTime = 22.5s): +380W surplus charges battery
  sBat.gameTime = 22.5;
  for (let i = 0; i < 20; i++) {
    stepSimulation(sBat, 0.1);
  }
  const chargeAfterDay = sBat.batteryCharge ?? 0;
  assert(
    chargeAfterDay > 200,
    `Battery must charge during daytime solar surplus (200 -> ${chargeAfterDay.toFixed(1)} Wh)`
  );

  // Night (hour 22.5 -> gameTime = 75s): 0W solar, 40W demand discharges battery
  sBat.gameTime = 75;
  for (let i = 0; i < 20; i++) {
    stepSimulation(sBat, 0.1);
  }
  const chargeAfterNight = sBat.batteryCharge ?? 0;
  assert(
    chargeAfterNight < chargeAfterDay,
    `Battery must discharge at night (${chargeAfterDay.toFixed(1)} -> ${chargeAfterNight.toFixed(1)} Wh)`
  );

  return `battery day=${chargeAfterDay.toFixed(1)}Wh -> night=${chargeAfterNight.toFixed(1)}Wh, flare blocks launch & turrets`;
}

// ---------------------------------------------------------------------------
// Suite 9: Explainable AI WHY? & Owed Life 3-Act Arc
// ---------------------------------------------------------------------------
function suite9ExplainableAiAndOwedLife(): string {
  const s = createCleanState('AI & OwedLife', 'temperate', 'classic', 'crashlanded');
  const colonists = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  assert(colonists.length >= 2, 'Need at least 2 colonists for Owed Life arc');
  const [rescuer, saved] = colonists;

  // Give rescuer multiple competing candidates (e.g. build blueprint + hungry eat)
  const bx = Math.floor(rescuer.x) + 1;
  const by = Math.floor(rescuer.y);
  clearTileArea(s, bx - 1, by - 1, bx + 1, by + 1);
  s.tiles[by][bx].blueprint = { structure: 'wood_wall', progress: 0, workRequired: 2.0 };
  rescuer.food = 25;
  markGridDirty(s);

  const picked = chooseUtilityJob(s, rescuer, 20, true);
  assertEqual(picked, true, 'chooseUtilityJob must pick a valid reachable job');
  assert(
    Array.isArray(rescuer.lastDecisionTrace) && rescuer.lastDecisionTrace.length >= 2,
    'pawn.lastDecisionTrace must record real competing scored candidates'
  );
  for (const entry of rescuer.lastDecisionTrace!) {
    assert(typeof entry.label === 'string' && entry.label.length > 0, 'Trace entry must have label');
    assert(typeof entry.score === 'number' && Number.isFinite(entry.score), 'Trace entry must have finite score');
    assert(typeof entry.reason === 'string' && entry.reason.length > 0, 'Trace entry must have reason');
  }
  assert(
    rescuer.lastDecisionTrace!.some((e) => e.chosen === true),
    'Exactly one top decision trace entry must be marked chosen'
  );
  assert(
    typeof rescuer.lastWorkReason === 'string' && rescuer.lastWorkReason.length > 0,
    'pawn.lastWorkReason must explain why the job was chosen'
  );

  // explainWhyNotWorking returns real diagnostic strings
  const whyHungry = explainWhyNotWorking(s, rescuer);
  assert(
    Array.isArray(whyHungry) && whyHungry.length > 0 && whyHungry.every((r) => typeof r === 'string' && r.length > 0),
    'explainWhyNotWorking must return non-empty array of real strings'
  );
  rescuer.drafted = true;
  const whyDrafted = explainWhyNotWorking(s, rescuer);
  assert(
    whyDrafted.some((r) => /drafted/i.test(r)),
    'explainWhyNotWorking must identify drafted state'
  );
  rescuer.drafted = false;

  // Owed Life 3-Act Arc
  const bonded = recordRescueBond(s, rescuer, saved, addAlert);
  assertEqual(bonded, true, 'recordRescueBond must succeed for two living colonists');
  assertEqual(s.owedLifeArc?.stage, 'bonded', 'Owed Life arc starts in bonded stage');
  assertEqual(saved.owedLifeTo, rescuer.id, 'saved.owedLifeTo must reference rescuer');
  assert((rescuer.lifeStats?.alliesRescued ?? 0) >= 1, 'rescuer.lifeStats.alliesRescued must increment');

  // Advance 2 days via stepLivingWorldDay -> Act 2 ('quest_offered') + 'owed_life_kin' node spawns
  s.day += 1;
  stepLivingWorldDay(s, addAlert);
  s.day += 1;
  stepLivingWorldDay(s, addAlert);

  assertEqual(
    s.owedLifeArc?.stage,
    'quest_offered',
    'Advancing 2 days via stepLivingWorldDay must transition owedLifeArc to quest_offered'
  );
  const kinNode = s.worldNodes?.find((n) => n.id === 'owed_life_kin');
  assert(Boolean(kinNode), 'owed_life_kin World Node must spawn');
  assertEqual(kinNode?.discovered, true, 'owed_life_kin node must be discovered');
  assertEqual(kinNode?.resolved, false, 'owed_life_kin node must be unresolved');

  // Resolve Act 2 offer via resolveOwedLifeOffer(s, 'promise')
  const promiseMsg = resolveOwedLifeOffer(s, 'promise');
  assert(
    typeof promiseMsg === 'string' && promiseMsg.length > 0,
    'resolveOwedLifeOffer(promise) must return confirmation message'
  );
  assertEqual(
    s.owedLifeArc?.stage,
    'promised',
    'resolveOwedLifeOffer(promise) must advance owedLifeArc to promised'
  );

  return `trace=${rescuer.lastDecisionTrace!.length} candidates, OwedLife bonded->quest_offered->promised`;
}

// ---------------------------------------------------------------------------
// Suite 10: Part 17 Performance Benchmark (50 Pawns x 60 Ticks)
// ---------------------------------------------------------------------------
function suite10PerformanceBenchmark(): string {
  const s = createCleanState('Perf Bench', 'temperate', 'classic', 'crashlanded');
  s.nextEventAt = 99999;

  // Keep only initial colonists, then scale up to exactly 25 colonists + 15 raiders + 10 wildlife = 50 pawns
  const cols = s.pawns.filter((p) => p.faction === 'colony');
  const usedNames = new Set(cols.map((p) => p.name));
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);

  while (cols.length < 25) {
    const idx = cols.length;
    const spot = findNearestWalkable(
      s,
      cx + ((idx % 7) - 3) * 1.5,
      cy + (Math.floor(idx / 7) - 2) * 1.5,
      'colony'
    );
    const col = createColonist(spot.x, spot.y, idx, idx % 2 === 0 ? 'pistol' : 'rifle', usedNames);
    cols.push(col);
  }

  const raiders: Pawn[] = [];
  for (let i = 0; i < 15; i++) {
    const spot = findNearestWalkable(s, 4 + (i % 5) * 2, 5 + Math.floor(i / 5) * 4, 'raider');
    const r = createColonist(spot.x, spot.y, 100 + i, i % 2 === 0 ? 'bow' : 'smg', usedNames);
    r.id = uid('bench_raider');
    r.faction = 'raider';
    r.raiderRole = i % 2 === 0 ? 'flanker' : 'sniper';
    r.job = { type: 'attack', label: 'Benchmark raid' };
    raiders.push(r);
  }

  const wildlife: Pawn[] = [];
  for (let i = 0; i < 10; i++) {
    const spot = findNearestWalkable(s, s.width - 6 - (i % 4) * 2, 6 + Math.floor(i / 4) * 5, 'wildlife');
    wildlife.push(createDeer(spot.x, spot.y));
  }

  s.pawns = [...cols, ...raiders, ...wildlife];
  assertEqual(s.pawns.length, 50, 'Benchmark must run with exactly 50 pawns (25 col + 25 hostile/wildlife)');

  // Prime ColonyIndex cache and run 60 simulation ticks
  getColonyIndex(s);
  s.speed = 1;

  let maxTickMs = 0;
  const startMs = performance.now();
  for (let tick = 0; tick < 60; tick++) {
    s.speed = 1; // ensure simulation stays active across all 60 ticks
    const t0 = performance.now();
    stepSimulation(s, 0.05);
    const elapsed = performance.now() - t0;
    if (elapsed > maxTickMs) maxTickMs = elapsed;
  }
  const totalMs = performance.now() - startMs;
  const avgTickMs = totalMs / 60;

  assert(
    avgTickMs < 12,
    `Average tick time for 50 pawns must be < 12ms (got ${avgTickMs.toFixed(2)}ms)`
  );

  // Verify zero NaN coordinates across all pawns and projectiles
  for (const p of s.pawns) {
    assert(
      Number.isFinite(p.x) && Number.isFinite(p.y) && !Number.isNaN(p.x) && !Number.isNaN(p.y),
      `Pawn ${p.id} (${p.name}) has invalid coordinates (${p.x}, ${p.y})`
    );
  }
  for (const proj of s.projectiles) {
    assert(
      Number.isFinite(proj.x) && Number.isFinite(proj.y),
      `Projectile ${proj.id} has invalid coordinates (${proj.x}, ${proj.y})`
    );
  }

  return `50 pawns x 60 ticks: avg=${avgTickMs.toFixed(2)}ms/tick, max=${maxTickMs.toFixed(2)}ms, 0 NaN coords`;
}

// ---------------------------------------------------------------------------
// Suite 11: Expedition Depletion, Physical Cargo on Return & Zero Farming
// ---------------------------------------------------------------------------
function suite11ExpeditionDepletionAndCargo(): string {
  return withSeededRandom(1101, () => {
    const s = createCleanState('Expedition QA', 'temperate', 'classic', 'crashlanded');
    s.nextEventAt = 99999;

    assertEqual(selectResearchTech(s, 'electricity'), true, 'Select electricity tech for radio RP');
    s.research.progress.electricity = 0;

    const scout = s.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    scout.skills.intellectual = 10; // Guarantees decode skill check (difficulty 6) passes

    const signalNode = s.worldNodes?.find((n) => n.id === 'node_signal_404');
    const bunkerNode = s.worldNodes?.find((n) => n.id === 'node_bunker_d7');
    assert(Boolean(signalNode), 'Signal 404 Crater node must exist');
    assert(Boolean(bunkerNode), 'Buried Bunker Delta-7 node must exist');
    assertEqual(signalNode!.name, 'Signal 404 Crater', 'Signal 404 Crater name matches');
    assertEqual(bunkerNode!.discovered, false, 'Buried Bunker Delta-7 starts undiscovered');

    const steelBefore = s.resources.steel;
    const silverBefore = s.resources.silver;
    const rpBefore = s.research.progress.electricity;

    // 1. Launch expedition to Signal 404 Crater
    const launched = launchExpedition(s, 'node_signal_404', [scout.id], addAlert);
    assertEqual(launched, true, 'First launchExpedition to Signal 404 Crater must succeed');
    assertEqual(s.activeExpeditions?.length, 1, 'Exactly 1 active expedition after launch');
    assert(Boolean(scout.awayOnExpeditionId), 'Scout must be detached on expedition');

    const exp = s.activeExpeditions![0];
    assertEqual(exp.status, 'traveling', 'Expedition starts in traveling status');

    // 2. Advance to arrival -> dilemma
    s.gameTime = exp.arrivesAt + 0.1;
    stepExpeditions(s, addAlert);
    assertEqual(exp.status, 'dilemma', 'Expedition must reach dilemma status at arrivesAt');

    // 3. Choose 'decode' -> radio rewards immediate, physical cargo held until return
    const msg = resolveExpeditionChoice(s, exp.id, 'decode');
    assert(msg.length > 0, 'resolveExpeditionChoice(decode) must return outcome message');
    assertEqual(exp.status, 'returning', 'Expedition must transition to returning after choice');
    assertEqual(
      s.research.progress.electricity,
      rpBefore + 18,
      'Radio Tech RP (+18) must be credited immediately on decode'
    );
    assertEqual(bunkerNode!.discovered, true, 'Buried Bunker Delta-7 must be discovered on decode');
    assertEqual(signalNode!.unlockedNext, true, 'Signal 404 unlockedNext flag must be true');
    assertEqual(signalNode!.resolved, true, 'Signal 404 resolved flag must be true');
    assertEqual(signalNode!.resolvedDay, s.day, 'Signal 404 resolvedDay must equal current day');

    // Physical Steel & Silver MUST NOT be credited while returning!
    assertEqual(
      s.resources.steel,
      steelBefore,
      'Physical Steel must NOT be credited while expedition is still returning'
    );
    assertEqual(
      s.resources.silver,
      silverBefore,
      'Physical Silver must NOT be credited while expedition is still returning'
    );

    // 4. Advance to returnsAt -> physical cargo IS credited upon safe return
    s.gameTime = exp.returnsAt + 0.1;
    stepExpeditions(s, addAlert);
    assertEqual(s.activeExpeditions?.length, 0, 'Expedition completes and clears on return');
    assertEqual(scout.awayOnExpeditionId, null, 'Scout returns to camp');
    assertEqual(
      s.resources.steel,
      steelBefore + 50,
      'Physical Steel (+50) must be credited upon safe return'
    );
    assertEqual(
      s.resources.silver,
      silverBefore + 95,
      'Physical Silver (+95) must be credited upon safe return'
    );

    // 5. Hard-block 2nd dispatch to depleted Signal 404 Crater
    const steelAfterReturn = s.resources.steel;
    const silverAfterReturn = s.resources.silver;
    const rpAfterReturn = s.research.progress.electricity;

    const secondLaunch = launchExpedition(s, 'node_signal_404', [scout.id], addAlert);
    assertEqual(secondLaunch, false, '2nd launchExpedition to depleted Signal 404 Crater must return false');
    assertEqual(s.activeExpeditions?.length, 0, 'No expedition queued on blocked re-dispatch');
    assertEqual(scout.awayOnExpeditionId, null, '0 pawns detached on blocked re-dispatch');
    assertEqual(s.resources.steel, steelAfterReturn, '0 extra Steel on blocked re-dispatch');
    assertEqual(s.resources.silver, silverAfterReturn, '0 extra Silver on blocked re-dispatch');
    assertEqual(s.research.progress.electricity, rpAfterReturn, '0 extra RP on blocked re-dispatch');

    // 6. Direct resolveExpeditionChoice on depleted node yields 0 extra rewards
    const fakeExpId = uid('exp_exploit');
    s.activeExpeditions!.push({
      id: fakeExpId,
      nodeId: 'node_signal_404',
      nodeName: 'Signal 404 Crater',
      pawnIds: [scout.id],
      departedAt: s.gameTime,
      arrivesAt: s.gameTime,
      returnsAt: s.gameTime + 20,
      status: 'dilemma',
      choices: [{ id: 'decode', label: 'Decode', desc: 'Exploit attempt' }],
    });
    const exploitMsg = resolveExpeditionChoice(s, fakeExpId, 'decode');
    assert(
      /depleted/i.test(exploitMsg),
      `Direct resolveExpeditionChoice on depleted node must report depleted (got "${exploitMsg}")`
    );
    const fakeExp = s.activeExpeditions!.find((e) => e.id === fakeExpId)!;
    s.gameTime = fakeExp.returnsAt + 0.1;
    stepExpeditions(s, addAlert);
    assertEqual(s.resources.steel, steelAfterReturn, 'Direct resolve on depleted node grants 0 Steel');
    assertEqual(s.resources.silver, silverAfterReturn, 'Direct resolve on depleted node grants 0 Silver');
    assertEqual(s.research.progress.electricity, rpAfterReturn, 'Direct resolve on depleted node grants 0 RP');

    return 'radio RP immediate, cargo +50S/+95Ag on return, depleted re-dispatch & direct resolve hard-blocked';
  });
}

// ---------------------------------------------------------------------------
// Suite 12: Echo Colony Real Roster, 0-Survivor Ghost Outpost, Daily Sim & Refusal
// ---------------------------------------------------------------------------
function suite12EchoColonyRealRosterSimAndRefusal(): string {
  return withSeededRandom(1202, () => {
    // 12a. Solo Migration (naked_brutality / 1 colonist Lina, 0 Steel, 7 Meals)
    const sSolo = createCleanState('Silent Ridge', 'tundra', 'classic', 'naked_brutality');
    const soloCols = sSolo.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    assertEqual(soloCols.length, 1, 'naked_brutality starts with exactly 1 colonist');
    const lina = soloCols[0];
    lina.name = 'Lina';
    sSolo.resources = {
      wood: 0,
      steel: 0,
      stone: 0,
      raw_food: 0,
      meal: 7,
      medicine: 0,
      silver: 0,
    };

    const directEcho = buildEchoRecordFromState(sSolo, 120, [lina.id]);
    assertEqual(directEcho.population, 0, 'Direct solo buildEchoRecordFromState has population === 0');
    assertEqual(directEcho.status, 'abandoned', 'Direct solo Echo has status === abandoned');
    assertEqual(directEcho.leaderName, null, 'Direct solo Echo has leaderName === null');
    assertEqual(directEcho.stockpile?.steel, 0, 'Direct solo Echo stockpile steel === 0');
    assertEqual(directEcho.stockpile?.meal, 7, 'Direct solo Echo stockpile meal === 7');

    const migratedSolo = startEchoWorldMigration(sSolo, 'New Dawn Solo', [lina.id], 'temperate');
    const ghostEcho = migratedSolo.echoColonies?.[0];
    assert(Boolean(ghostEcho), 'startEchoWorldMigration must create EchoColonyRecord');
    assertEqual(ghostEcho!.population, 0, 'Migrated solo Echo population === 0');
    assertEqual(ghostEcho!.status, 'abandoned', 'Migrated solo Echo status === abandoned');
    assertEqual(ghostEcho!.leaderName, null, 'Migrated solo Echo leaderName === null');
    assertEqual(ghostEcho!.stockpile?.steel, 0, 'Migrated solo Echo starts with 0 Steel');
    assertEqual(ghostEcho!.stockpile?.meal, 7, 'Migrated solo Echo starts with 7 Meals');

    // Run tickEchoColonies across 5 days -> never conjures resources or survivors!
    for (let d = 2; d <= 6; d++) {
      migratedSolo.day = d;
      tickEchoColonies(migratedSolo);
      assertEqual(ghostEcho!.population, 0, `Abandoned Echo population stays 0 on Day ${d}`);
      assertEqual(ghostEcho!.status, 'abandoned', `Abandoned Echo status stays abandoned on Day ${d}`);
      assertEqual(ghostEcho!.stockpile?.steel, 0, `Abandoned Echo never conjures Steel on Day ${d}`);
      assertEqual(ghostEcho!.stockpile?.silver, 0, `Abandoned Echo never conjures Silver on Day ${d}`);
      assert(
        (ghostEcho!.stockpile?.meal ?? 0) <= 7 && (ghostEcho!.stockpile?.meal ?? 0) >= 0,
        `Abandoned Echo meals stay bounded in [0, 7] on Day ${d}`
      );
    }

    // Visit abandoned Echo node -> salvage yields ONLY real leftover stockpile (0 Steel, <= 7 Meals)
    const ghostNode = migratedSolo.worldNodes?.find((n) => n.kind === 'echo_city');
    assert(Boolean(ghostNode), 'Abandoned Echo world node must exist');
    const ghostScout = migratedSolo.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    const leftoverMeals = ghostEcho!.stockpile?.meal ?? 0;
    const soloSteelBefore = migratedSolo.resources.steel;
    const soloSilverBefore = migratedSolo.resources.silver;
    const soloMealBefore = migratedSolo.resources.meal;

    assertEqual(
      launchExpedition(migratedSolo, ghostNode!.id, [ghostScout.id], addAlert),
      true,
      'First expedition to abandoned Echo outpost succeeds'
    );
    const ghostExp = migratedSolo.activeExpeditions![0];
    migratedSolo.gameTime = ghostExp.arrivesAt + 0.1;
    stepExpeditions(migratedSolo, addAlert);
    assertEqual(ghostExp.status, 'dilemma', 'Abandoned Echo expedition reaches dilemma');

    resolveExpeditionChoice(migratedSolo, ghostExp.id, 'salvage_all');
    assertEqual(ghostEcho!.salvaged, true, 'Abandoned Echo marked salvaged === true');
    assertEqual(ghostNode!.resolved, true, 'Abandoned Echo world node marked resolved === true');
    assertEqual(
      migratedSolo.resources.meal,
      soloMealBefore,
      'Salvaged meals held in cargo until return'
    );

    migratedSolo.gameTime = ghostExp.returnsAt + 0.1;
    stepExpeditions(migratedSolo, addAlert);
    assertEqual(migratedSolo.resources.steel, soloSteelBefore, 'Salvaging 0-Steel Echo yields 0 Steel');
    assertEqual(migratedSolo.resources.silver, soloSilverBefore, 'Salvaging 0-Silver Echo yields 0 Silver');
    assertEqual(
      migratedSolo.resources.meal,
      soloMealBefore + leftoverMeals,
      'Salvaging abandoned Echo yields ONLY real leftover Meals'
    );
    assert(leftoverMeals <= 7, 'Leftover Meals salvaged must be <= 7');

    // 2nd dispatch to salvaged abandoned Echo is hard-blocked
    assertEqual(
      launchExpedition(migratedSolo, ghostNode!.id, [ghostScout.id], addAlert),
      false,
      '2nd dispatch to salvaged abandoned Echo outpost must be hard-blocked'
    );

    // 12b. Multi-Colonist Migration (4 colonists, 1 migrates, 3 stay behind)
    const sMulti = createCleanState('Ironspire', 'temperate', 'classic', 'crashlanded');
    const existingCols = sMulti.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const usedNames = new Set(existingCols.map((p) => p.name));
    const fourthCol = createColonist(24.5, 18.5, 4, 'pistol', usedNames);
    sMulti.pawns.push(fourthCol);

    const allFour = sMulti.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    assertEqual(allFour.length, 4, 'Multi-colonist test has 4 living colonists');
    for (const c of allFour) c.mood = 75;
    sMulti.resources.wood = 70;
    sMulti.resources.steel = 85;
    sMulti.resources.meal = 24;
    sMulti.resources.medicine = 4;
    sMulti.resources.silver = 130;

    const migratingPawn = allFour[0];
    const stayingNames = new Set(allFour.slice(1).map((p) => p.name));

    const migratedMulti = startEchoWorldMigration(sMulti, 'Vanguard II', [migratingPawn.id], 'desert');
    const livingEcho = migratedMulti.echoColonies?.[0];
    assert(Boolean(livingEcho), 'Multi-colonist migration must produce living Echo record');
    assertEqual(livingEcho!.population, 3, 'Living Echo must have population === 3');
    assertEqual(livingEcho!.remainingRoster?.length, 3, 'Living Echo remainingRoster.length === 3');
    assert(
      Boolean(livingEcho!.leaderName) && stayingNames.has(livingEcho!.leaderName!),
      `Living Echo leaderName (${livingEcho!.leaderName}) must be one of the 3 staying colonists`
    );
    assert(
      livingEcho!.leaderName !== migratingPawn.name,
      'Living Echo leaderName must NOT be the migrating colonist'
    );
    assert(
      livingEcho!.status === 'thriving' || livingEcho!.status === 'struggling',
      `Living Echo status must be thriving or struggling (got ${livingEcho!.status})`
    );

    // Advance 6 days calling tickEchoColonies -> chronicle grows & real stockpile changes
    const snapBeforeSim = { ...livingEcho!.stockpile! };
    for (let d = 2; d <= 7; d++) {
      migratedMulti.day = d;
      tickEchoColonies(migratedMulti);
    }
    assert(
      (livingEcho!.chronicle?.length ?? 0) >= 2,
      `Echo chronicle must grow across 6 days (got ${livingEcho!.chronicle?.length ?? 0} entries)`
    );
    const spAfterSim = livingEcho!.stockpile!;
    const stockpileChanged =
      spAfterSim.wood !== snapBeforeSim.wood ||
      spAfterSim.steel !== snapBeforeSim.steel ||
      spAfterSim.silver !== snapBeforeSim.silver ||
      spAfterSim.meal !== snapBeforeSim.meal;
    assert(stockpileChanged, 'Echo Colony real stockpile must evolve during 6 days of autonomous sim');

    const livingNode = migratedMulti.worldNodes?.find((n) => n.kind === 'echo_city')!;
    const scoutMulti = migratedMulti.pawns.find((p) => p.faction === 'colony' && !p.dead)!;

    // Helper to dispatch an expedition to livingNode and resolve a choice through return
    const runEchoVisit = (choiceId: string): string => {
      assertEqual(
        launchExpedition(migratedMulti, livingNode.id, [scoutMulti.id], addAlert),
        true,
        `Launch expedition to living Echo (${choiceId})`
      );
      const exp = migratedMulti.activeExpeditions![0];
      migratedMulti.gameTime = exp.arrivesAt + 0.1;
      stepExpeditions(migratedMulti, addAlert);
      const out = resolveExpeditionChoice(migratedMulti, exp.id, choiceId);
      migratedMulti.gameTime = exp.returnsAt + 0.1;
      stepExpeditions(migratedMulti, addAlert);
      return out;
    };

    // Force low goodwill (5) & low stockpile -> aid MUST BE REFUSED with 0 transfer
    livingEcho!.goodwill = 5;
    livingEcho!.lastAidDay = undefined;
    livingEcho!.stockpile = { wood: 15, steel: 10, stone: 10, meal: 3, medicine: 1, silver: 15 };
    const pSteelRef = migratedMulti.resources.steel;
    const pMealRef = migratedMulti.resources.meal;
    const pSilverRef = migratedMulti.resources.silver;

    const refusedMsg = runEchoVisit('aid');
    assert(
      /refused|apologized|declined/i.test(refusedMsg),
      `Low goodwill aid must be refused (got "${refusedMsg}")`
    );
    assertEqual(migratedMulti.resources.steel, pSteelRef, 'Refused aid transfers 0 Steel');
    assertEqual(migratedMulti.resources.meal, pMealRef, 'Refused aid transfers 0 Meals');
    assertEqual(migratedMulti.resources.silver, pSilverRef, 'Refused aid transfers 0 Silver');
    assertEqual(livingEcho!.stockpile.steel, 10, 'Refused aid deducts 0 Steel from Echo');
    assertEqual(livingEcho!.stockpile.meal, 3, 'Refused aid deducts 0 Meals from Echo');
    assertEqual(livingEcho!.stockpile.silver, 15, 'Refused aid deducts 0 Silver from Echo');

    // Restore healthy stockpile & goodwill (70) -> aid succeeds & strictly deducts from Echo stockpile
    livingEcho!.goodwill = 70;
    livingEcho!.status = 'thriving';
    livingEcho!.lastAidDay = undefined;
    livingEcho!.stockpile = { wood: 80, steel: 100, stone: 40, meal: 30, medicine: 5, silver: 150 };

    const echoBeforeAid = { ...livingEcho!.stockpile };
    const pSteelBeforeAid = migratedMulti.resources.steel;
    const pMealBeforeAid = migratedMulti.resources.meal;
    const pSilverBeforeAid = migratedMulti.resources.silver;

    assertEqual(
      launchExpedition(migratedMulti, livingNode.id, [scoutMulti.id], addAlert),
      true,
      'Launch aid expedition to healthy allied Echo'
    );
    const aidExp = migratedMulti.activeExpeditions![0];
    migratedMulti.gameTime = aidExp.arrivesAt + 0.1;
    stepExpeditions(migratedMulti, addAlert);
    const aidMsg = resolveExpeditionChoice(migratedMulti, aidExp.id, 'aid');
    assert(/transferred real surplus aid/i.test(aidMsg), `Aid should succeed (got "${aidMsg}")`);

    const deductedSteel = echoBeforeAid.steel - livingEcho!.stockpile.steel;
    const deductedMeal = echoBeforeAid.meal - livingEcho!.stockpile.meal;
    const deductedSilver = echoBeforeAid.silver - livingEcho!.stockpile.silver;
    assert(deductedSteel > 0, `Echo stockpile must strictly deduct Steel (deducted ${deductedSteel})`);
    assert(deductedMeal > 0, `Echo stockpile must strictly deduct Meals (deducted ${deductedMeal})`);
    assert(deductedSilver > 0, `Echo stockpile must strictly deduct Silver (deducted ${deductedSilver})`);

    // Cargo held until return
    assertEqual(migratedMulti.resources.steel, pSteelBeforeAid, 'Aid Steel held until return');
    migratedMulti.gameTime = aidExp.returnsAt + 0.1;
    stepExpeditions(migratedMulti, addAlert);

    assertEqual(
      migratedMulti.resources.steel,
      pSteelBeforeAid + deductedSteel,
      'Player receives exact Steel deducted from Echo stockpile'
    );
    assertEqual(
      migratedMulti.resources.meal,
      pMealBeforeAid + deductedMeal,
      'Player receives exact Meals deducted from Echo stockpile'
    );
    assertEqual(
      migratedMulti.resources.silver,
      pSilverBeforeAid + deductedSilver,
      'Player receives exact Silver deducted from Echo stockpile'
    );

    // 2nd immediate request within 4-day cooldown MUST be refused!
    const echoBeforeCd = { ...livingEcho!.stockpile };
    const pSteelBeforeCd = migratedMulti.resources.steel;
    const pMealBeforeCd = migratedMulti.resources.meal;
    const pSilverBeforeCd = migratedMulti.resources.silver;

    migratedMulti.day += 1; // Only 1 day elapsed (< 4d cooldown)
    const cooldownMsg = runEchoVisit('aid');
    assert(
      /declined|recover/i.test(cooldownMsg),
      `Aid within 4-day cooldown must be refused (got "${cooldownMsg}")`
    );
    assertEqual(migratedMulti.resources.steel, pSteelBeforeCd, 'Cooldown refusal transfers 0 Steel');
    assertEqual(migratedMulti.resources.meal, pMealBeforeCd, 'Cooldown refusal transfers 0 Meals');
    assertEqual(migratedMulti.resources.silver, pSilverBeforeCd, 'Cooldown refusal transfers 0 Silver');
    assertEqual(livingEcho!.stockpile.steel, echoBeforeCd.steel, 'Cooldown refusal deducts 0 Steel from Echo');

    return `solo ghost(0 pop, 0 steel, ${leftoverMeals} meals) + living echo(pop=3, leader=${livingEcho!.leaderName}, aid -${deductedSteel}S/-${deductedMeal}M/-${deductedSilver}Ag, cooldown enforced)`;
  });
}

// ---------------------------------------------------------------------------
// Suite 13: Bulletproof Enemy Spawn, Sapper Breaching, Adaptive Raids & Tribute Counter
// ---------------------------------------------------------------------------
function suite13EnemySpawnSapperAdaptiveAndTribute(): string {
  return withSeededRandom(1303, () => {
    // 13a. Seal entire West edge with solid rock -> findReachableEdgeSpawn picks reachable open edge !== 'W'
    const sWest = createCleanState('West Seal QA', 'temperate', 'classic', 'crashlanded');
    const cx = Math.floor(sWest.width / 2);
    const cy = Math.floor(sWest.height / 2);
    clearTileArea(sWest, 0, 0, sWest.width - 1, sWest.height - 1);

    for (let y = 0; y < sWest.height; y++) {
      for (let x = 0; x <= 3; x++) {
        const t = sWest.tiles[y][x];
        t.natural = 'rock';
        t.naturalHp = 120;
        t.structure = null;
      }
    }
    markGridDirty(sWest);

    const westFallback = findReachableEdgeSpawn(sWest, 'W', cx, cy);
    assert(
      westFallback.edge !== 'W',
      `Sealed West edge must redirect spawn to an open edge (got ${westFallback.edge})`
    );
    assertEqual(westFallback.blockedPreferredEdge, true, 'blockedPreferredEdge must be true');
    const reachMap = computeReachableTiles(sWest, cx, cy, 'colony');
    const sx = Math.floor(westFallback.x);
    const sy = Math.floor(westFallback.y);
    assertEqual(
      reachMap[sy * sWest.width + sx],
      1,
      `Fallback spawn (${sx},${sy}) on edge ${westFallback.edge} must be reachable from colony center`
    );

    // 13b. Seal ALL 4 edges with solid rock ring -> raiders spawn as sappers, breach rock, bump gridVersion & raidMemory
    const sBox = createCleanState('All Sealed QA', 'temperate', 'classic', 'crashlanded');
    sBox.nextEventAt = 99999;
    sBox.resources.silver = 10; // Avoid raid negotiation modal interfering
    clearTileArea(sBox, 0, 0, sBox.width - 1, sBox.height - 1);

    // Park colonists safely at center, unarmed & drafted so they don't kill sappers before breach
    const bcx = Math.floor(sBox.width / 2);
    const bcy = Math.floor(sBox.height / 2);
    for (const p of sBox.pawns) {
      if (p.faction === 'colony') {
        p.x = bcx + 0.5;
        p.y = bcy + 0.5;
        p.drafted = true;
        p.weapon = 'fists';
        p.path = [];
      }
    }

    // Complete 1-tile rock perimeter ring at x=3, x=w-4, y=3, y=h-4 (sealing all 4 edges' border coords [1..2] & [w-3..w-2])
    const ringCoords: Array<{ x: number; y: number }> = [];
    for (let x = 3; x <= sBox.width - 4; x++) {
      ringCoords.push({ x, y: 3 }, { x, y: sBox.height - 4 });
    }
    for (let y = 4; y <= sBox.height - 5; y++) {
      ringCoords.push({ x: 3, y }, { x: sBox.width - 4, y });
    }
    for (const c of ringCoords) {
      sBox.tiles[c.y][c.x].natural = 'rock';
      sBox.tiles[c.y][c.x].naturalHp = 80;
    }
    markGridDirty(sBox);

    const gridVersionBefore = sBox.gridVersion ?? 0;
    triggerStorytellerEvent(sBox, 'raid');

    const sappers = sBox.pawns.filter((p) => p.faction === 'raider' && !p.dead);
    assert(sappers.length > 0, 'Sealed-perimeter raid must spawn raiders');
    assert(
      sappers.some((r) => r.raiderRole === 'sapper'),
      'Raiders against a sealed perimeter must spawn with sapper role'
    );

    sBox.speed = 1;
    let sawBreachTarget = false;
    let rockBroken = false;
    for (let tick = 0; tick < 120; tick++) {
      sBox.speed = 1;
      stepSimulation(sBox, 0.1);
      if (sappers.some((r) => Boolean(r.breachTarget))) {
        sawBreachTarget = true;
      }
      if (ringCoords.some((c) => sBox.tiles[c.y][c.x].natural === 'none')) {
        rockBroken = true;
        break;
      }
    }

    assertEqual(sawBreachTarget, true, 'Sapper must assign breachTarget on blocking rock');
    assertEqual(rockBroken, true, 'Sapper must bash through blocking rock until it breaks');
    assert(
      (sBox.gridVersion ?? 0) > gridVersionBefore,
      `gridVersion must increment when rock is breached (${gridVersionBefore} -> ${sBox.gridVersion})`
    );
    assert(
      (sBox.directorState?.raidMemory.wallBreachesNeeded ?? 0) >= 1,
      'raidMemory.wallBreachesNeeded must be >= 1 after sapper breach'
    );

    // 13c. Tribute Payment: Silver decreases, raiders leave with tribute, raidsDefeated does NOT increment
    const sTrib = createCleanState('Tribute QA', 'temperate', 'classic', 'crashlanded');
    sTrib.nextEventAt = 99999;
    sTrib.resources.silver = 250;
    sTrib.raidsDefeated = 0;
    clearTileArea(sTrib, 0, 0, sTrib.width - 1, sTrib.height - 1);
    for (const p of sTrib.pawns) {
      if (p.faction === 'colony') {
        p.x = Math.floor(sTrib.width / 2) + 0.5;
        p.y = Math.floor(sTrib.height / 2) + 0.5;
        p.drafted = true;
        p.weapon = 'fists';
        p.path = [];
      }
    }

    triggerStorytellerEvent(sTrib, 'raid');
    assert(Boolean(sTrib.pendingRaidNegotiation), 'Raid with >=45 Silver must offer pendingRaidNegotiation');
    const demand = sTrib.pendingRaidNegotiation!.demandSilver;
    const silverBeforeTribute = sTrib.resources.silver;

    assertEqual(resolveRaidNegotiation(sTrib, true), true, 'resolveRaidNegotiation(true) must succeed');
    assertEqual(
      sTrib.resources.silver,
      silverBeforeTribute - demand,
      `Paying tribute must deduct ${demand} Silver`
    );

    const tributeRaiders = sTrib.pawns.filter((p) => p.faction === 'raider' && !p.dead);
    assert(tributeRaiders.length > 0, 'Tribute raiders exist before exiting map');
    for (const r of tributeRaiders) {
      assertEqual(r.fleeing, true, 'Tribute raider must have fleeing === true');
      assertEqual(r.job.label, 'Leaving with tribute', 'Tribute raider job label must be Leaving with tribute');
    }

    // Step until all tribute raiders exit the map
    sTrib.speed = 3;
    for (let tick = 0; tick < 180; tick++) {
      sTrib.speed = 3;
      stepSimulation(sTrib, 0.1);
      const active = sTrib.pawns.filter((p) => p.faction === 'raider' && !p.dead && !p.downed);
      if (active.length === 0) break;
    }

    const remainingRaiders = sTrib.pawns.filter((p) => p.faction === 'raider' && !p.dead && !p.downed);
    assertEqual(remainingRaiders.length, 0, 'All tribute raiders must exit the map cleanly');
    assertEqual(
      sTrib.raidsDefeated,
      0,
      'state.raidsDefeated must NOT increment when raiders withdraw with paid tribute'
    );

    return `west->${westFallback.edge}, sapper rock breach (mem=${sBox.directorState?.raidMemory.wallBreachesNeeded}), tribute -${demand}Ag & raidsDefeated=0`;
  });
}

// ---------------------------------------------------------------------------
// Suite 14: 15-Slot Save Protection, Pin Immunity, Auto-Legacy Archiving & Orphan Recovery
// ---------------------------------------------------------------------------
function suite14SaveSlotsPinLegacyAndOrphanRecovery(): string {
  const storage = resetStorage();

  // Save slot #1 ("New Horizon") with a memorial and pin it
  const horizon = createCleanState('New Horizon', 'temperate', 'classic', 'crashlanded');
  horizon.day = 6;
  horizon.memorials = [
    {
      id: 'mem_taro_1',
      name: 'Taro',
      backstory: 'Orbital Welder',
      trait: 'Brave',
      joinedDay: 1,
      diedDay: 4,
      causeOfDeath: 'Bloodclaw firefight',
      epitaph: 'Held the western timber barricade so two friends could live.',
    },
  ];
  const res1 = saveGame(horizon);
  assertEqual(res1.ok, true, 'Saving New Horizon succeeds');
  const horizonId = horizon.colonyId!;
  assertEqual(togglePinSaveSlot(horizonId), true, 'Pinning New Horizon returns true');

  // Reuse a fast template clone to create 15 more distinct colonies (slots #2..#16)
  const baseTemplate = createCleanState('Frontier Template', 'desert', 'classic', 'crashlanded');
  const savedIds: string[] = [horizonId];

  for (let i = 2; i <= 16; i++) {
    const col: GameState = {
      ...baseTemplate,
      colonyId: `col_slot_qa_${i}`,
      colonyName: `Frontier ${i}`,
      day: i,
      saveRevision: 0,
      lastSavedAt: undefined,
      memorials: [],
      alerts: [],
      chronicle: [],
    };
    const r = saveGame(col);
    assertEqual(r.ok, true, `Saving colony #${i} (Frontier ${i}) must succeed`);
    savedIds.push(col.colonyId!);
  }

  const slotsAfter16 = listSaveSlots();
  assertEqual(
    slotsAfter16.length,
    MAX_SAVE_SLOTS,
    `listSaveSlots().length must be capped at ${MAX_SAVE_SLOTS}`
  );

  const horizonSlot = slotsAfter16.find((s) => s.colonyId === horizonId);
  assert(Boolean(horizonSlot), 'Pinned New Horizon MUST survive 16-colony save overflow');
  assertEqual(horizonSlot!.pinned, true, 'New Horizon remains marked pinned === true');

  const loadedHorizon = loadSaveSlot(horizonId);
  assert(loadedHorizon !== null, 'Pinned New Horizon must remain loadable');
  assertEqual(loadedHorizon.colonyName, 'New Horizon', 'Loaded New Horizon name matches');
  assertEqual(loadedHorizon.memorials?.length, 1, 'Pinned New Horizon memorial preserved');
  assertEqual(loadedHorizon.memorials?.[0]?.name, 'Taro', 'Memorial colonist name preserved');

  // Oldest unpinned slot (Frontier 2) must be evicted from active slots AND archived in PlayerLegacy
  assert(
    !slotsAfter16.some((s) => s.colonyName === 'Frontier 2'),
    'Oldest unpinned colony (Frontier 2) must be evicted when saving slot #16'
  );
  const legacy = loadPlayerLegacy();
  assert(
    legacy.archives.some((a) => a.colonyName === 'Frontier 2'),
    'Evicted unpinned colony (Frontier 2) must be automatically archived into PlayerLegacy.archives'
  );

  // Wipe SLOTS_INDEX_KEY while leaving rimfront_colony_v3_* keys intact -> recoverOrphanedSlots restores them!
  storage.removeItem(SLOTS_INDEX_KEY);
  assertEqual(storage.getItem(SLOTS_INDEX_KEY), null, 'SLOTS_INDEX_KEY wiped for orphan recovery test');

  const recoveredViaList = listSaveSlots();
  assertEqual(
    recoveredViaList.length,
    MAX_SAVE_SLOTS,
    'listSaveSlots() must recover all 15 orphaned colony saves from storage keys'
  );
  assert(
    recoveredViaList.some((s) => s.colonyId === horizonId && s.colonyName === 'New Horizon'),
    'Recovered slots include New Horizon'
  );
  assert(
    recoveredViaList.some((s) => s.colonyName === 'Frontier 16'),
    'Recovered slots include Frontier 16'
  );

  // Also test direct recoverOrphanedSlots(storage) call with wiped index
  storage.removeItem(SLOTS_INDEX_KEY);
  const directRecovered = recoverOrphanedSlots(storage);
  assertEqual(
    directRecovered.length,
    MAX_SAVE_SLOTS,
    'Direct recoverOrphanedSlots(storage) restores all 15 colony keys'
  );

  return `15-slot cap, pinned New Horizon + memorial immune, Frontier 2 auto-archived, 15/15 orphans recovered`;
}

// ---------------------------------------------------------------------------
// Suite 15: Research Off Stop, Stale Suggestion, Recruited joinedDay, Modal Medkit & Broken-Promise AI
// ---------------------------------------------------------------------------
function suite15ResearchOffSuggestionJoinedDayMedkitAndPromiseAI(): string {
  return withSeededRandom(1505, () => {
    // 15a. Research Off Instant Stop
    const sRes = createCleanState('Research Off QA', 'temperate', 'classic', 'crashlanded');
    sRes.nextEventAt = 99999;
    const scholar = sRes.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    sRes.pawns = [scholar];
    const deskX = 24;
    const deskY = 18;
    clearTileArea(sRes, deskX - 2, deskY - 2, deskX + 2, deskY + 2);
    sRes.tiles[deskY][deskX].structure = { type: 'research_bench', hp: 110, maxHp: 110 };
    markGridDirty(sRes);

    scholar.x = deskX + 0.5;
    scholar.y = deskY + 1.1;
    scholar.food = 100;
    scholar.rest = 100;
    scholar.skills.intellectual = 10;
    scholar.roles = {
      builder: false,
      miner: false,
      grower: false,
      cook: false,
      doctor: false,
      hauler: false,
      researcher: true,
    };
    scholar.priorities = {
      builder: 0,
      miner: 0,
      grower: 0,
      cook: 0,
      doctor: 0,
      hauler: 0,
      researcher: 1,
    };
    assertEqual(selectResearchTech(sRes, 'electricity'), true, 'Select electricity tech');
    sRes.research.progress.electricity = 0;
    scholar.job = { type: 'research', targetX: deskX, targetY: deskY, label: 'Researching' };

    sRes.speed = 1;
    for (let i = 0; i < 3; i++) {
      stepSimulation(sRes, 0.1);
    }
    const rpAfter3 = sRes.research.progress.electricity;
    assert(rpAfter3 > 0, `Research RP must increase over 3 ticks (got ${rpAfter3.toFixed(3)})`);

    assertEqual(
      setPawnPriority(sRes, scholar.id, 'researcher', 0),
      true,
      'setPawnPriority(researcher, 0) succeeds'
    );
    assertEqual(scholar.roles.researcher, false, 'researcher role disabled immediately');
    assertEqual(scholar.job.type, 'idle', 'Active research job cancels immediately to idle');

    for (let i = 0; i < 10; i++) {
      stepSimulation(sRes, 0.1);
    }
    assertEqual(
      sRes.research.progress.electricity,
      rpAfter3,
      '10 more ticks with Research Off must produce 0.00 additional RP'
    );

    // 15b. Stale Suggestion Auto-Clear
    const sSug = createCleanState('Suggestion QA', 'temperate', 'classic', 'crashlanded');
    sSug.nextEventAt = 99999;
    const sugPawn = sSug.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    clearTileArea(sSug, 22, 16, 26, 20);
    sSug.pendingSuggestion = {
      id: 'sug_desk_qa',
      pawnId: sugPawn.id,
      pawnName: sugPawn.name,
      message: 'Let us build a Research Desk to unlock Solar & Batteries!',
      actionLabel: 'Build Research Desk',
      actionKind: 'build_desk',
      createdAt: sSug.gameTime,
    };
    // Place completed research_bench manually without clicking Approve
    sSug.tiles[18][24].structure = { type: 'research_bench', hp: 110, maxHp: 110 };
    markGridDirty(sSug);

    sSug.speed = 1;
    stepSimulation(sSug, 0.05);
    assertEqual(
      sSug.pendingSuggestion,
      null,
      'Stale build_desk suggestion must auto-clear to null once research_bench exists'
    );
    assert(
      sugPawn.thoughts.some((t) => t.id === 'suggestion_fulfilled_build_desk' && t.moodDelta > 0),
      'Suggesting pawn must receive positive acknowledgment thought when suggestion auto-clears'
    );

    // 15c. Recruited joinedDay & Backstory Preservation
    const sArr = createCleanState('Arrival QA', 'temperate', 'classic', 'crashlanded');
    sArr.nextEventAt = 99999;
    sArr.day = 3;
    triggerStorytellerEvent(sArr, 'wanderer');
    assert(Boolean(sArr.pendingEvent), 'triggerStorytellerEvent(wanderer) must open pendingEvent');
    const candId = sArr.pendingEvent!.candidate.id;
    sArr.pendingEvent!.backstory = 'Orbital Cartographer';
    sArr.pendingEvent!.candidate.backstory = 'Orbital Cartographer';

    assertEqual(resolveArrivalEvent(sArr, 'accept'), true, 'resolveArrivalEvent(accept) succeeds');
    const recruited = sArr.pawns.find((p) => p.id === candId);
    assert(Boolean(recruited), 'Recruited stranger must be in state.pawns');
    assertEqual(recruited!.faction, 'colony', 'Recruited stranger has colony faction');
    assertEqual(
      recruited!.lifeStats?.joinedDay,
      3,
      'Recruited stranger lifeStats.joinedDay must equal arrival day (3)'
    );
    assertEqual(
      recruited!.backstory,
      'Orbital Cartographer',
      'Recruited stranger backstory must be preserved verbatim'
    );

    // 15d. Modal-Paused Medkit
    const sMed = createCleanState('Modal Medkit QA', 'temperate', 'classic', 'crashlanded');
    const patient = sMed.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    patient.hp = 50;
    patient.maxHp = 100;
    patient.bleeding = 0.6;
    patient.medicalRecoveryUntil = 0;
    sMed.resources.medicine = 3;
    sMed.speed = 0;
    sMed.pauseReason = 'modal';

    assertEqual(
      useFieldMedkit(sMed, patient.id),
      true,
      'useFieldMedkit must succeed when paused by modal (pauseReason === modal)'
    );
    assertEqual(sMed.resources.medicine, 2, 'Modal-paused medkit decrements medicine by 1');
    assertEqual(patient.hp, 68, 'Modal-paused medkit increases HP by +18 (50 -> 68)');
    assertEqual(patient.bleeding, 0, 'Modal-paused medkit stops bleeding');

    // Control: manual pause still blocks medkit
    patient.medicalRecoveryUntil = 0;
    sMed.pauseReason = 'manual';
    assertEqual(
      useFieldMedkit(sMed, patient.id),
      false,
      'Control: manual pause (pauseReason === manual) still blocks useFieldMedkit'
    );

    // 15e. Broken-Promise AI Fallout
    const sProm = createCleanState('Promise AI QA', 'temperate', 'classic', 'crashlanded');
    sProm.nextEventAt = 99999;
    const cols = sProm.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const [rescuer, saved] = cols;
    clearTileArea(sProm, 20, 14, 28, 22);
    saved.x = 24.5;
    saved.y = 18.5;
    // Place campfire + blueprint so utility AI has competing work & protest candidates
    sProm.tiles[18][23].structure = { type: 'campfire', hp: 80, maxHp: 80 };
    sProm.tiles[18][26].blueprint = { structure: 'wood_wall', progress: 0, workRequired: 2.0 };
    markGridDirty(sProm);

    assertEqual(recordRescueBond(sProm, rescuer, saved, addAlert), true, 'recordRescueBond succeeds');
    sProm.day += 1;
    stepLivingWorldDay(sProm, addAlert);
    sProm.day += 1;
    stepLivingWorldDay(sProm, addAlert);
    assertEqual(sProm.owedLifeArc?.stage, 'quest_offered', 'Owed Life reaches quest_offered');

    resolveOwedLifeOffer(sProm, 'promise');
    assertEqual(sProm.owedLifeArc?.stage, 'promised', 'Owed Life reaches promised');
    const deadline = sProm.owedLifeArc?.promiseDeadlineDay ?? sProm.day + 4;
    assertEqual(deadline, sProm.day + 4, 'Promise deadline is day + 4');

    // Advance past deadline without sending expedition
    sProm.day = deadline + 1;
    tickPromisesAndConsequences(sProm, addAlert);

    assertEqual(sProm.owedLifeArc?.stage, 'broken', 'Expired promise transitions owedLifeArc to broken');
    assert(
      Boolean(saved.memories?.some((m) => m.kind === 'broken_promise')),
      'Broken promise adds permanent broken_promise memory'
    );

    saved.food = 85;
    saved.rest = 85;
    saved.joy = 65;
    saved.drafted = false;
    saved.job = { type: 'idle', label: 'Idle' };
    chooseUtilityJob(sProm, saved, 20, true);
    assert(
      Boolean(
        saved.lastDecisionTrace?.some(
          (t) =>
            /Protesting broken promise/i.test(t.reason) || /Protesting broken promise/i.test(t.label)
        )
      ),
      'chooseUtilityJob must reflect "Protesting broken promise" in lastDecisionTrace'
    );

    return `researchOff(+0.00RP), staleSuggestion cleared, joinedDay=3+backstory, modalMedkit(+18HP), brokenPromise trace verified`;
  });
}

// ---------------------------------------------------------------------------
// Suite 16: Priority 7 — Long-Horizon Headless Simulation Benchmark (Day 10, 30, 100, 300)
// ---------------------------------------------------------------------------
function suite16LongHorizonBalancingBenchmark(): string {
  resetStorage();

  return withSeededRandom(1606, () => {
    const s = createCleanState('Long Horizon', 'temperate', 'classic', 'crashlanded');
    s.nextEventAt = 99999;

    // Establish a sustainable base + Echo Colony for 300-day longitudinal simulation
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    clearTileArea(s, cx - 5, cy - 4, cx + 5, cy + 4);

    // Enclosed shelter with 3 beds + hearth + dining + power + research desk
    for (let x = cx - 3; x <= cx + 1; x++) {
      s.tiles[cy - 3][x].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
      s.tiles[cy][x].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
    }
    for (let y = cy - 2; y <= cy - 1; y++) {
      s.tiles[y][cx - 3].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
      s.tiles[y][cx + 1].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
    }
    s.tiles[cy][cx - 1].structure = { type: 'door', hp: 110, maxHp: 110 };
    s.tiles[cy - 2][cx - 2].structure = { type: 'bed', hp: 90, maxHp: 90 };
    s.tiles[cy - 2][cx - 1].structure = { type: 'bed', hp: 90, maxHp: 90 };
    s.tiles[cy - 2][cx].structure = { type: 'bed', hp: 90, maxHp: 90 };
    s.tiles[cy + 1][cx - 2].structure = { type: 'campfire', hp: 80, maxHp: 80 };
    s.tiles[cy + 1][cx - 1].structure = { type: 'table', hp: 90, maxHp: 90 };
    s.tiles[cy + 1][cx + 1].structure = { type: 'research_bench', hp: 110, maxHp: 110 };
    s.tiles[cy + 2][cx - 2].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[cy + 2][cx - 1].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.tiles[cy + 2][cx + 2].structure = { type: 'turret', hp: 160, maxHp: 160, cooldown: 0 };
    s.batteryCharge = 400;
    markGridDirty(s);

    // Attach a living Echo Colony so daily Echo simulation runs across all 300 days
    s.echoColonies = [
      {
        id: 'echo_long_horizon',
        name: 'Aurelia Sister',
        biome: 'temperate',
        dayFounded: 1,
        dayArchived: 1,
        population: 3,
        wealth: 900,
        goodwill: 60,
        legacyBonus: 'Autonomous Echo Ally · Surplus Aid & Trade',
        status: 'thriving',
        leaderName: 'Elena',
        leaderTrait: 'Kind',
        remainingRoster: [
          { name: 'Elena', trait: 'Kind', role: 'Scholar' },
          { name: 'Marcus', trait: 'Hardy', role: 'Guard' },
          { name: 'Sora', trait: 'Quick', role: 'Farmer' },
        ],
        stockpile: { wood: 80, steel: 70, stone: 40, meal: 24, medicine: 5, silver: 140 },
        edicts: ['free_market'],
        salvaged: false,
        chronicle: ['Day 1: Elena assumed leadership of 3 settlers after Echo Migration.'],
      },
    ];

    const deskX = cx + 1;
    const deskY = cy + 1;
    const cols = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const scholar = cols[0];
    scholar.x = deskX + 0.5;
    scholar.y = deskY + 1.1;
    scholar.skills.intellectual = 10;
    scholar.roles = {
      builder: false,
      miner: false,
      grower: false,
      cook: false,
      doctor: false,
      hauler: false,
      researcher: true,
    };
    scholar.priorities = {
      builder: 0,
      miner: 0,
      grower: 0,
      cook: 0,
      doctor: 0,
      hauler: 0,
      researcher: 1,
    };
    for (const c of cols) {
      c.weapon = 'rifle';
      c.hasArmor = true;
    }

    const techOrder: TechId[] = [
      'electricity',
      'stonecutting',
      'medicine_craft',
      'armory',
      'precision_turrets',
      'starship',
    ];
    selectResearchTech(s, 'electricity');

    const countUnlockedTechs = () =>
      TECH_TREE.filter((t) => Boolean(s.research.unlocked[t.id])).length;
    const totalRpEarned = () =>
      TECH_TREE.reduce((sum, t) => sum + (s.research.progress[t.id] ?? 0), 0);

    const checkpoints = new Set([10, 30, 100, 300]);
    const checkpointSummaries: string[] = [];
    let rpAtDay10 = 0;

    for (let day = 1; day <= 300; day++) {
      s.day = day;
      s.gameTime = (day - 1) * SECONDS_PER_DAY + 22.5; // Noon each day
      s.hour = 12;
      s.nextEventAt = s.gameTime + 99999;

      if (day > 1) {
        stepLivingWorldDay(s, addAlert);
      }

      // Ensure active tech stays queued as earlier techs unlock naturally
      if (!s.research.activeTech) {
        for (const tid of techOrder) {
          if (!s.research.unlocked[tid] && selectResearchTech(s, tid)) {
            break;
          }
        }
      }

      // Sustain living colony economy & run daily simulation ticks
      s.resources.meal = Math.max(s.resources.meal, 15);
      for (const c of cols) {
        if (!c.dead) {
          c.hp = c.maxHp;
          c.downed = false;
          c.bleeding = 0;
          c.food = 90;
          c.rest = 90;
          c.mood = Math.max(c.mood, 65);
        }
      }
      if (s.research.activeTech && !scholar.dead) {
        scholar.x = deskX + 0.5;
        scholar.y = deskY + 1.1;
        scholar.path = [];
        scholar.job = { type: 'research', targetX: deskX, targetY: deskY, label: 'Researching' };
      }

      // Run 5 ticks/day at 3x speed (dt=0.32s * 5 = 1.6s/day -> realistic ~1.1 RP/day pacing across 300 days)
      s.speed = 3;
      s.pendingEvent = null;
      for (let t = 0; t < 5; t++) {
        stepSimulation(s, 0.1);
      }

      // Day 2 pacing invariant: NOT all 6 techs done on Day 2!
      if (day === 2) {
        assert(
          countUnlockedTechs() < 6,
          `Research pacing failed: all 6 techs must NOT unlock by Day 2 (unlocked=${countUnlockedTechs()})`
        );
      }

      if (checkpoints.has(day)) {
        // Spawn a real checkpoint raid to validate pathfinding, stuckTimer & tick latency
        s.pendingRaidNegotiation = null;
        triggerStorytellerEvent(s, 'raid');
        s.pendingRaidNegotiation = null;
        s.speed = 1;

        const burstTicks = 20;
        const t0 = performance.now();
        for (let t = 0; t < burstTicks; t++) {
          s.speed = 1;
          s.pendingEvent = null;
          stepSimulation(s, 0.08);
        }
        const avgTickMs = (performance.now() - t0) / burstTicks;

        // 1. 0 NaN coordinates across all pawns & projectiles
        for (const p of s.pawns) {
          assert(
            Number.isFinite(p.x) && Number.isFinite(p.y) && !Number.isNaN(p.x) && !Number.isNaN(p.y),
            `Day ${day}: Pawn ${p.id} has NaN/invalid coords (${p.x}, ${p.y})`
          );
        }
        for (const proj of s.projectiles) {
          assert(
            Number.isFinite(proj.x) && Number.isFinite(proj.y),
            `Day ${day}: Projectile ${proj.id} has NaN/invalid coords`
          );
        }

        // 2. 0 negative or non-finite resources
        for (const [k, val] of Object.entries(s.resources)) {
          assert(
            Number.isFinite(val) && val >= 0,
            `Day ${day}: Resource ${k} must be finite & >= 0 (got ${val})`
          );
        }

        // 3. 0 permanently stuck raiders (stuckTimer < 20)
        const raiders = s.pawns.filter((p) => p.faction === 'raider' && !p.dead);
        for (const r of raiders) {
          assert(
            (r.stuckTimer ?? 0) < 20,
            `Day ${day}: Raider ${r.id} permanently stuck (stuckTimer=${r.stuckTimer})`
          );
        }

        // 4. Echo Colony stockpiles non-negative and bounded (no runaway overflow)
        for (const ec of s.echoColonies ?? []) {
          const sp = ec.stockpile;
          assert(Boolean(sp), `Day ${day}: Echo Colony ${ec.name} has stockpile`);
          assert(sp!.wood >= 0 && sp!.wood <= 999, `Day ${day}: Echo wood bounded (${sp!.wood})`);
          assert(sp!.steel >= 0 && sp!.steel <= 999, `Day ${day}: Echo steel bounded (${sp!.steel})`);
          assert(sp!.stone >= 0 && sp!.stone <= 999, `Day ${day}: Echo stone bounded (${sp!.stone})`);
          assert(sp!.meal >= 0 && sp!.meal <= 120, `Day ${day}: Echo meal bounded (${sp!.meal})`);
          assert(sp!.medicine >= 0 && sp!.medicine <= 40, `Day ${day}: Echo medicine bounded (${sp!.medicine})`);
          assert(sp!.silver >= 0 && sp!.silver <= 2500, `Day ${day}: Echo silver bounded (${sp!.silver})`);
        }

        // 5. Save payload size < 120 KB & avg tick time < 10 ms/tick
        const saveRes = saveGame(s);
        assertEqual(saveRes.ok, true, `Day ${day}: saveGame must succeed`);
        const saveKb = (saveRes.bytes ?? 0) / 1024;
        assert(
          (saveRes.bytes ?? 0) < 120 * 1024,
          `Day ${day}: Save payload must be < 120 KB (got ${saveKb.toFixed(1)} KB)`
        );
        assert(
          avgTickMs < 10,
          `Day ${day}: Average tick time must be < 10 ms/tick (got ${avgTickMs.toFixed(2)} ms)`
        );

        const unlocked = countUnlockedTechs();
        if (day === 10) rpAtDay10 = totalRpEarned();

        checkpointSummaries.push(
          `D${day}(tech=${unlocked}/6, tick=${avgTickMs.toFixed(2)}ms, save=${saveKb.toFixed(1)}KB, echoPop=${s.echoColonies?.[0]?.population ?? 0})`
        );

        // Clear checkpoint raiders so subsequent days run cleanly without corpse buildup
        s.pawns = s.pawns.filter((p) => p.faction !== 'raider');
        s.projectiles = [];
      }
    }

    // Verify steady research unlocks across mid/late game (Day 10 -> Day 300)
    assert(
      totalRpEarned() > rpAtDay10 + 150,
      `Research must progress steadily from Day 10 (${rpAtDay10.toFixed(0)} RP) to Day 300 (${totalRpEarned().toFixed(0)} RP)`
    );
    assert(
      countUnlockedTechs() >= 2,
      `At least 2 techs should unlock over 300-day horizon (got ${countUnlockedTechs()}/6)`
    );

    return checkpointSummaries.join(' | ');
  });
}

// ---------------------------------------------------------------------------
// Suite 17: First Light 30m Opening Prototype — A/B Isolation, 2 Divergent
//           Choices from Identical Save, Ignore Path, 1x/3x & Save/Reload
// ---------------------------------------------------------------------------
function suite17FirstLightPrototype(): string {
  resetStorage();

  return withSeededRandom(17071, () => {
    // =========================================================================
    // 1. A/B & Scenario Isolation
    // =========================================================================
    const classicDefault = createInitialGameState(
      'Classic Default',
      'temperate',
      'classic',
      'crashlanded'
    );
    const classicExplicitOff = createInitialGameState(
      'Classic Off',
      'temperate',
      'classic',
      'crashlanded',
      undefined,
      undefined,
      false
    );
    assert(classicDefault.firstLight == null, 'Classic default opening must keep state.firstLight == null');
    assert(classicExplicitOff.firstLight == null, 'Classic explicit false opening must keep state.firstLight == null');
    assertEqual(classicExplicitOff.nextEventAt, 70, 'Classic opening preserves original nextEventAt=70');
    const classicDiscoveredCount = (classicExplicitOff.worldNodes ?? []).filter((n) => n.discovered).length;
    assert(
      classicDiscoveredCount >= 4,
      `Classic opening preserves original multi-node discovery (got ${classicDiscoveredCount})`
    );
    for (let i = 0; i < 10; i++) {
      stepSimulation(classicExplicitOff, 0.1);
    }
    assert(
      classicExplicitOff.firstLight == null,
      'Classic opening must never initialize firstLight during simulation ticks'
    );

    // Solo scenarios must NEVER initialize firstLight and NEVER spawn Rex even when firstLightPrototype=true
    for (const soloScenario of ['naked_brutality', 'rich_explorer'] as const) {
      const soloState = createInitialGameState(
        `Solo ${soloScenario}`,
        'temperate',
        'classic',
        soloScenario,
        undefined,
        undefined,
        true
      );
      assert(
        soloState.firstLight == null,
        `Solo scenario '${soloScenario}' must NEVER initialize firstLight even if firstLightPrototype=true`
      );
      const soloPets = soloState.pawns.filter((p) => p.faction === 'pet');
      assertEqual(
        soloPets.length,
        0,
        `Solo scenario '${soloScenario}' must NEVER spawn Rex (got ${soloPets.length} pets)`
      );
    }

    // Drop-Pod Survivors (crashlanded) with firstLightPrototype=true
    const flState = createInitialGameState(
      'Drift Haven',
      'temperate',
      'classic',
      'crashlanded',
      undefined,
      undefined,
      true
    );
    invalidateColonyIndex();
    assert(flState.firstLight != null && flState.firstLight.enabled === true, 'crashlanded + firstLightPrototype=true must enable firstLight');
    assertEqual(flState.firstLight.stage, 'rex_wrench', 'First Light must start in stage rex_wrench');
    assertEqual(flState.firstLight.rexHasWrench, true, 'First Light must start with rexHasWrench=true');
    const flRex = flState.pawns.find((p) => p.faction === 'pet' && !p.dead);
    assert(Boolean(flRex), 'First Light crashlanded colony must spawn Rex');

    const totalNodes = (flState.worldNodes ?? []).length;
    const flDiscoveredNodes = (flState.worldNodes ?? []).filter((n) => n.discovered);
    assert(totalNodes >= 7, `Expected full worldNodes graph (>=7 nodes, got ${totalNodes})`);
    assertEqual(
      flDiscoveredNodes.length,
      1,
      `First Light must keep distant worldNodes fogged (only 1 nearby signal node discovered, not all ${totalNodes})`
    );
    assertEqual(
      flDiscoveredNodes[0].kind,
      'signal',
      'The single initially discovered First Light world node must be the nearby signal node'
    );

    // =========================================================================
    // 2. Beat 1 Interactive Call vs Full Ignore Path (1x and 3x)
    // =========================================================================
    const wrenchOwner =
      flState.pawns.find((p) => p.id === flState.firstLight!.wrenchOwnerId && !p.dead) ??
      flState.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    assert(Boolean(wrenchOwner), 'Wrench owner colonist must exist');
    const prevMemories = wrenchOwner.memories?.length ?? 0;

    const callOk = callRexToPawn(flState, wrenchOwner.id);
    assertEqual(callOk, true, 'callRexToPawn must return true during rex_wrench');
    assertEqual(flState.firstLight!.rexHasWrench, false, 'callRexToPawn must clear rexHasWrench');
    assertEqual(flState.firstLight!.rexGreetedById, wrenchOwner.id, 'callRexToPawn must record rexGreetedById');
    assert(
      flState.firstLight!.rexGreetingStyle === 'warm' || flState.firstLight!.rexGreetingStyle === 'strict',
      `callRexToPawn must record rexGreetingStyle (got ${flState.firstLight!.rexGreetingStyle})`
    );
    assertEqual(flState.firstLight!.rexOutcome, 'called', 'Calling Rex to wrench owner records rexOutcome=called');
    const updatedMemories = wrenchOwner.memories ?? [];
    assert(
      updatedMemories.length > prevMemories &&
        updatedMemories.some((m) => /rex/i.test(m.summary) && /wrench/i.test(m.summary)),
      'callRexToPawn must record a real PawnMemory about Rex returning the wrench'
    );
    assertEqual(flState.firstLight!.stage, 'lamp_setup', 'callRexToPawn must advance stage to lamp_setup');
    const spots = flState.firstLight!.suggestedSpots ?? [];
    assert(spots.length >= 1, 'lamp_setup must compute real measured suggestedSpots');
    for (const sp of spots) {
      const tile = flState.tiles[sp.y]?.[sp.x];
      assert(Boolean(tile) && tile.terrain !== 'water', `Suggested spot (${sp.x},${sp.y}) must be on dry land`);
      assert(
        typeof sp.coverScore === 'number' &&
          Number.isFinite(sp.coverScore) &&
          sp.coverScore >= 0 &&
          typeof sp.sightScore === 'number' &&
          Number.isFinite(sp.sightScore) &&
          sp.sightScore >= 0 &&
          sp.reason.length > 0,
        `Suggested spot ${sp.id} must carry real measured coverScore/sightScore & reason`
      );
    }

    // Separate Full Ignore Colony: never tap Rex, never place lamp, simulate across 1x & 3x
    const ignoreState = createInitialGameState(
      'Quiet Drift',
      'temperate',
      'classic',
      'crashlanded',
      undefined,
      undefined,
      true
    );
    invalidateColonyIndex();
    assertEqual(ignoreState.firstLight?.stage, 'rex_wrench', 'Ignore colony starts in rex_wrench');

    // Run 1x simulation ticks past Beat 1 self-return window (32s)
    ignoreState.speed = 1;
    for (let i = 0; i < 340 && ignoreState.firstLight!.stage === 'rex_wrench'; i++) {
      stepSimulation(ignoreState, 0.1);
    }
    assertEqual(
      ignoreState.firstLight!.rexOutcome,
      'self_returned',
      'Ignoring Rex must trigger graceful self_returned outcome'
    );
    assertEqual(ignoreState.firstLight!.rexHasWrench, false, 'Self-returned Rex must clear rexHasWrench');
    assertEqual(ignoreState.firstLight!.stage, 'lamp_setup', 'Ignore path advances smoothly to lamp_setup');
    assertEqual(ignoreState.speed, 1, 'Ignore path must never block/freeze speed controls at 1x');
    assert(ignoreState.pauseReason == null && !ignoreState.gameOver, 'Ignore path must never lock or penalize player');

    // Verify zero negative First Light penalties on any colonist
    for (const col of ignoreState.pawns.filter((p) => p.faction === 'colony' && !p.dead)) {
      const negativeFlThought = col.thoughts.find(
        (t) => t.id.startsWith('first_light') && t.moodDelta < 0
      );
      assert(
        !negativeFlThought,
        `Ignore path must apply zero negative First Light mood penalties (found ${negativeFlThought?.id})`
      );
    }

    // Switch to 3x speed (still never placing a lamp!) and advance to signal_reply
    ignoreState.speed = 3;
    for (let i = 0; i < 360 && ignoreState.firstLight!.stage === 'lamp_setup'; i++) {
      stepSimulation(ignoreState, 0.1);
    }
    assertEqual(
      ignoreState.firstLight!.stage,
      'signal_reply',
      'Full ignore path must gracefully reach signal_reply across 1x/3x without placing a lamp'
    );
    assertEqual(ignoreState.firstLight!.lampPlaced, false, 'Ignore path reached signal_reply with lamp still unplaced');
    assertEqual(ignoreState.speed, 3, 'Ignore path must keep 3x controls unblocked');
    assert(ignoreState.pauseReason == null, 'Ignore path must have zero forced pauses');
    for (const p of ignoreState.pawns) {
      assert(Number.isFinite(p.x) && Number.isFinite(p.y), `Ignore path pawn ${p.id} coords must stay finite`);
    }

    // =========================================================================
    // 3. Beat 2 & 3 (Lamp Placement, Relocation, Pennant/Nickname & 1x/3x Blink Mirror)
    // =========================================================================
    invalidateColonyIndex();
    const spot0 = spots[0];
    const placed1 = placePortableLamp(flState, spot0.x, spot0.y);
    assertEqual(placed1, true, 'Initial placePortableLamp on suggested spot must succeed');
    assertEqual(flState.firstLight!.lampPlaced, true, 'lampPlaced must become true');
    assertEqual(flState.firstLight!.lampX, spot0.x, 'lampX must match first placement');
    assertEqual(flState.firstLight!.lampY, spot0.y, 'lampY must match first placement');
    assert(
      flState.pawns
        .filter((p) => p.faction === 'colony' && !p.dead)
        .every((p) => p.thoughts.some((t) => t.id === 'first_light_lamp' && t.moodDelta > 0)),
      'First lamp placement must grant warm camp lamp mood buff to living colonists'
    );

    // Relocate Portable Lamp to a second valid tile
    let secondSpot = spots.find((s) => s.x !== spot0.x || s.y !== spot0.y);
    if (!secondSpot) {
      const alt = findNearestWalkable(flState, spot0.x + 2.5, spot0.y + 1.5, 'colony');
      secondSpot = {
        id: 'lookout',
        label: 'Relocated Spot',
        reason: 'Alternate dry tile',
        x: Math.floor(alt.x),
        y: Math.floor(alt.y),
        coverScore: 0,
        sightScore: 0,
      };
    }
    const relocated = placePortableLamp(flState, secondSpot.x, secondSpot.y);
    assertEqual(relocated, true, 'Relocating Portable Lamp to second valid tile must succeed');
    assertEqual(flState.firstLight!.lampX, secondSpot.x, 'Relocated lampX must update');
    assertEqual(flState.firstLight!.lampY, secondSpot.y, 'Relocated lampY must update');

    // Customize camp label & banner color
    const customOk = customizeFirstLightCamp(flState, 'Lantern Rest', '#65B5CE');
    assertEqual(customOk, true, 'customizeFirstLightCamp must succeed');
    assertEqual(flState.firstLight!.campLabel, 'Lantern Rest', 'campLabel must be updated to Lantern Rest');
    assertEqual(flState.firstLight!.campBannerColor, '#65B5CE', 'campBannerColor must be updated to #65B5CE');
    assertEqual(flState.firstLight!.campCustomized, true, 'campCustomized must become true');

    // Advance from lamp_setup into signal_reply across 1x & 3x ticks
    flState.speed = 1;
    for (let i = 0; i < 60 && flState.firstLight!.stage === 'lamp_setup'; i++) {
      flState.pendingEvent = null;
      stepSimulation(flState, 0.1);
    }
    flState.speed = 3;
    for (let i = 0; i < 120 && flState.firstLight!.stage === 'lamp_setup'; i++) {
      flState.pendingEvent = null;
      stepSimulation(flState, 0.1);
    }
    assertEqual(flState.firstLight!.stage, 'signal_reply', 'Placed lamp must advance cleanly into signal_reply');
    assertEqual(
      (flState.worldNodes ?? []).filter((n) => n.discovered).length,
      1,
      'Entering signal_reply must still keep distant worldNodes fogged (1 discovered)'
    );

    // Verify 1x and 3x blink exact mirror
    flState.speed = 1;
    const blink1Ok = triggerLampBlink(flState, 1);
    assertEqual(blink1Ok, true, 'triggerLampBlink(state, 1) must succeed in signal_reply');
    assertEqual(flState.firstLight!.playerBlinkPattern, 1, '1x blink sets playerBlinkPattern=1');
    assertEqual(flState.firstLight!.replyBlinkPattern, 1, '1x blink mirrors replyBlinkPattern=1');
    stepSimulation(flState, 0.1);

    flState.speed = 3;
    const blink3Ok = triggerLampBlink(flState, 3);
    assertEqual(blink3Ok, true, 'triggerLampBlink(state, 3) must succeed in signal_reply');
    assertEqual(flState.firstLight!.playerBlinkPattern, 3, '3x blink sets playerBlinkPattern=3');
    assertEqual(flState.firstLight!.replyBlinkPattern, 3, '3x blink mirrors replyBlinkPattern=3 exactly');

    // =========================================================================
    // 4. Identical Save -> Two Divergent Choices (send_scout vs camp_beacon)
    //    + Shortcut +22% Speed + Idempotency + Save/Reload Metadata
    // =========================================================================
    // Step smoothly from signal_reply -> stranger_choice -> strangerHelpfulDeedDone
    for (
      let i = 0;
      i < 220 &&
      (flState.firstLight!.stage !== 'stranger_choice' || !flState.firstLight!.strangerHelpfulDeedDone);
      i++
    ) {
      flState.pendingEvent = null;
      flState.pendingRaidNegotiation = null;
      stepSimulation(flState, 0.1);
    }
    assertEqual(flState.firstLight!.stage, 'stranger_choice', 'Must advance cleanly to stranger_choice');
    assertEqual(
      flState.firstLight!.strangerHelpfulDeedDone,
      true,
      'Stranger must complete helpful crate deed before choice snapshot'
    );
    assert(
      Boolean(flState.firstLight!.strangerId) &&
        flState.pawns.some((p) => p.id === flState.firstLight!.strangerId && p.faction === 'visitor' && !p.dead),
      'Visiting wayfarer pawn must be present at stranger_choice'
    );

    // Save exact snapshot to storage and load TWO independent clones
    const baseSave = saveGame(flState);
    assertEqual(baseSave.ok, true, 'Saving stranger_choice snapshot must succeed');
    assert(Boolean(flState.colonyId), 'Saved colony must have colonyId');
    const sharedColonyId = flState.colonyId!;

    const cloneA = loadSaveSlot(sharedColonyId);
    const cloneB = loadSaveSlot(sharedColonyId);
    assert(cloneA !== null && cloneB !== null, 'Both clones must load cleanly from identical saved slot');
    assert(cloneA !== cloneB, 'Loaded clones must be independent object graphs');
    assertEqual(cloneA.firstLight?.stage, 'stranger_choice', 'Clone A restored at stranger_choice');
    assertEqual(cloneB.firstLight?.stage, 'stranger_choice', 'Clone B restored at stranger_choice');
    assertEqual(cloneA.firstLight?.strangerHelpfulDeedDone, true, 'Clone A preserved strangerHelpfulDeedDone');
    assertEqual(cloneB.firstLight?.strangerHelpfulDeedDone, true, 'Clone B preserved strangerHelpfulDeedDone');

    // --- Branch A: send_scout ---
    const scoutA = cloneA.pawns.find((p) => p.faction === 'colony' && !p.dead && !p.downed)!;
    assert(Boolean(scoutA), 'Clone A must have an available scout');
    const choreImpact = getScoutChoreImpact(cloneA, scoutA.id);
    assert(
      choreImpact.pausedChore.length > 0 && choreImpact.speedGain.includes('+22%'),
      'getScoutChoreImpact must report paused chore and +22% speed gain'
    );
    const popBeforeA = cloneA.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
    chooseFirstLightPath(cloneA, 'send_scout', scoutA.id);
    assertEqual(cloneA.firstLight!.choiceMade, 'send_scout', 'Branch A records choiceMade=send_scout');
    assertEqual(scoutA.awayOnExpeditionId, 'first_light_scout', 'Branch A dispatches chosen scout');
    assert(
      typeof cloneA.firstLight!.scoutReturnsAt === 'number',
      'Branch A sets scoutReturnsAt timestamp'
    );

    // Idempotency check on Branch A: repeated calls must NOT duplicate pawns or lamps or flip choice
    chooseFirstLightPath(cloneA, 'send_scout', scoutA.id);
    chooseFirstLightPath(cloneA, 'camp_beacon');
    assertEqual(cloneA.firstLight!.choiceMade, 'send_scout', 'Idempotency: Branch A choice must stay send_scout');
    assertEqual(cloneA.firstLight!.secondLampX, undefined, 'Idempotency: Branch A must NOT plant a second lamp');
    assertEqual(
      cloneA.pawns.filter((p) => p.faction === 'colony' && !p.dead).length,
      popBeforeA,
      'Idempotency: repeated chooseFirstLightPath must NOT duplicate colonists in Branch A'
    );

    // Advance Branch A to scoutReturnsAt
    cloneA.speed = 3;
    const targetReturnTime = cloneA.firstLight!.scoutReturnsAt! + 0.5;
    for (let i = 0; i < 120 && (cloneA.gameTime < targetReturnTime || !cloneA.firstLight!.scoutReturned); i++) {
      cloneA.pendingEvent = null;
      cloneA.pendingRaidNegotiation = null;
      stepSimulation(cloneA, 0.1);
    }
    assertEqual(cloneA.firstLight!.scoutReturned, true, 'Branch A scout must return after scoutReturnsAt');
    const shortcutTiles = cloneA.firstLight!.shortcutTiles ?? [];
    assert(
      shortcutTiles.length >= 6,
      `Branch A must create persistent shortcutTiles >= 6 (got ${shortcutTiles.length})`
    );
    assertEqual(cloneA.firstLight!.stage, 'aftermath_open', 'Branch A must transition to aftermath_open on return');
    assertEqual(scoutA.awayOnExpeditionId, null, 'Returned scout must be back on-map (awayOnExpeditionId=null)');
    assertEqual(
      cloneA.pawns.filter((p) => p.faction === 'colony' && !p.dead).length,
      popBeforeA,
      'Branch A colony population stays unchanged (no duplicate scout)'
    );

    // --- Branch B: camp_beacon ---
    const popBeforeB = cloneB.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
    const strangerIdB = cloneB.firstLight!.strangerId!;
    chooseFirstLightPath(cloneB, 'camp_beacon');
    const popAfterB = cloneB.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
    assertEqual(cloneB.firstLight!.choiceMade, 'camp_beacon', 'Branch B records choiceMade=camp_beacon');
    assertEqual(popAfterB, popBeforeB + 1, 'Branch B must recruit the wayfarer (+1 colony population)');
    const recruitedStranger = cloneB.pawns.find((p) => p.id === strangerIdB && p.faction === 'colony');
    assert(Boolean(recruitedStranger), 'Wayfarer must join colony faction in Branch B');
    assertEqual(
      recruitedStranger!.lifeStats?.joinedDay,
      cloneB.day,
      'Recruited wayfarer must record joinedDay === cloneB.day'
    );
    assert(
      typeof cloneB.firstLight!.secondLampX === 'number' &&
        typeof cloneB.firstLight!.secondLampY === 'number',
      'Branch B must plant second crossroads lamp (secondLampX/Y)'
    );
    assert(
      !cloneB.firstLight!.shortcutTiles || cloneB.firstLight!.shortcutTiles.length === 0,
      'Branch B must NOT create shortcutTiles (genuinely divergent world state from Branch A)'
    );
    assertEqual(cloneB.firstLight!.stage, 'aftermath_open', 'Branch B transitions directly to aftermath_open');

    // Idempotency check on Branch B: repeated calls must NOT duplicate pawns or lamps
    const lampXBeforeRepeat = cloneB.firstLight!.secondLampX;
    const lampYBeforeRepeat = cloneB.firstLight!.secondLampY;
    chooseFirstLightPath(cloneB, 'camp_beacon');
    chooseFirstLightPath(cloneB, 'send_scout');
    assertEqual(
      cloneB.pawns.filter((p) => p.faction === 'colony' && !p.dead).length,
      popBeforeB + 1,
      'Idempotency: calling chooseFirstLightPath again on Branch B must NOT duplicate recruited pawn'
    );
    assertEqual(cloneB.firstLight!.secondLampX, lampXBeforeRepeat, 'Idempotency: secondLampX unchanged');
    assertEqual(cloneB.firstLight!.secondLampY, lampYBeforeRepeat, 'Idempotency: secondLampY unchanged');

    // --- Verify +22% movement speed boost on shortcut tile (Branch A vs identical tile in Branch B) ---
    const testShortcutTile = shortcutTiles[0];
    const walkerA = cloneA.pawns.find((p) => p.faction === 'colony' && !p.dead && !p.downed && p.id !== scoutA.id) ?? scoutA;
    const walkerB = cloneB.pawns.find((p) => p.id === walkerA.id)!;
    assert(Boolean(walkerA) && Boolean(walkerB), 'Matching colonist must exist in both clones for speed comparison');

    // Normalize both walkers on the exact same tile coordinates so ONLY shortcutTiles differs
    for (const [st, w] of [
      [cloneA, walkerA],
      [cloneB, walkerB],
    ] as const) {
      st.speed = 1;
      st.rallyUntil = 0;
      st.pendingEvent = null;
      st.pendingRaidNegotiation = null;
      w.hp = w.maxHp;
      w.downed = false;
      w.bleeding = 0;
      for (const slot of ['head', 'torso', 'left_arm', 'right_arm', 'left_leg', 'right_leg'] as const) {
        if (w.bodyParts?.[slot]) {
          w.bodyParts[slot].hp = w.bodyParts[slot].maxHp;
          w.bodyParts[slot].bleeding = 0;
          w.bodyParts[slot].status = 'healthy';
        }
      }
      w.drafted = true;
      w.x = testShortcutTile.x + 0.15;
      w.y = testShortcutTile.y + 0.5;
      w.path = [{ x: testShortcutTile.x + 0.95, y: testShortcutTile.y + 0.5 }];
    }
    invalidateColonyIndex();
    stepSimulation(cloneA, 0.1);
    const distShortcut = walkerA.x - (testShortcutTile.x + 0.15);

    invalidateColonyIndex();
    stepSimulation(cloneB, 0.1);
    const distNormal = walkerB.x - (testShortcutTile.x + 0.15);

    const speedRatio = distShortcut / distNormal;
    assert(
      distNormal > 0 && Math.abs(speedRatio - 1.22) < 0.01,
      `Colonist walking on shortcut tile must get +22% speed (expected ~1.22x, got ${speedRatio.toFixed(4)}x)`
    );
    walkerA.drafted = false;
    walkerB.drafted = false;

    // --- River Lead Action + Save/Reload Metadata Verification ---
    const leadOk = actOnRiverLead(cloneA, 'marked');
    assertEqual(leadOk, true, 'actOnRiverLead(cloneA, "marked") must succeed');
    assertEqual(cloneA.firstLight!.riverLeadAction, 'marked', 'riverLeadAction must be set to marked');
    assert(
      typeof cloneA.firstLight!.riverLeadSummary === 'string' &&
        cloneA.firstLight!.riverLeadSummary.length > 0,
      'actOnRiverLead must populate non-empty riverLeadSummary'
    );

    const finalSave = saveGame(cloneA);
    assertEqual(finalSave.ok, true, 'Final saveGame(cloneA) must succeed');

    const slots = listSaveSlots();
    const meta = slots.find((s) => s.colonyId === cloneA.colonyId);
    assert(Boolean(meta), 'Saved First Light colony must appear in listSaveSlots()');
    assertEqual(meta!.campLabel, 'Lantern Rest', 'listSaveSlots() must preserve campLabel="Lantern Rest"');
    assertEqual(meta!.campBannerColor, '#65B5CE', 'listSaveSlots() must preserve campBannerColor="#65B5CE"');
    assert(
      typeof meta!.firstLightLead === 'string' && meta!.firstLightLead.trim().length > 0,
      'listSaveSlots() must preserve non-empty firstLightLead'
    );

    const reloaded = loadSaveSlot(cloneA.colonyId!);
    assert(reloaded !== null && reloaded.firstLight != null, 'loadSaveSlot must restore full firstLight state');
    assertEqual(reloaded.firstLight!.stage, 'aftermath_open', 'Reloaded stage must remain aftermath_open');
    assertEqual(reloaded.firstLight!.choiceMade, 'send_scout', 'Reloaded choiceMade must remain send_scout');
    assertEqual(reloaded.firstLight!.scoutReturned, true, 'Reloaded scoutReturned must remain true');
    assertEqual(reloaded.firstLight!.campLabel, 'Lantern Rest', 'Reloaded campLabel must remain Lantern Rest');
    assertEqual(reloaded.firstLight!.campBannerColor, '#65B5CE', 'Reloaded campBannerColor must remain #65B5CE');
    assertEqual(reloaded.firstLight!.riverLeadAction, 'marked', 'Reloaded riverLeadAction must remain marked');
    assertEqual(
      reloaded.firstLight!.shortcutTiles?.length,
      shortcutTiles.length,
      'Reloaded shortcutTiles must match saved count'
    );
    assertEqual(reloaded.firstLight!.lampX, secondSpot.x, 'Reloaded lampX must preserve relocated lamp');
    assertEqual(reloaded.firstLight!.lampY, secondSpot.y, 'Reloaded lampY must preserve relocated lamp');

    return (
      `A/B isolated (classic=null, solos=0 Rex, FL=1/${totalNodes} nodes) | ` +
      `ignore=self_returned->signal_reply | blink=3x mirror | ` +
      `branchA(shortcut=${shortcutTiles.length}t, speed=${speedRatio.toFixed(2)}x) vs ` +
      `branchB(pop=${popBeforeB}->${popAfterB}, lamp2=${cloneB.firstLight!.secondLampX},${cloneB.firstLight!.secondLampY}) | ` +
      `slot="${meta!.campLabel}"(${meta!.campBannerColor})`
    );
  });
}

// ---------------------------------------------------------------------------
// Runner Export
// ---------------------------------------------------------------------------

function suiteStarterDorm(): string {
  const s = createInitialGameState('Dorm');
  const dorm = ROOM_PREFABS.find(p => p.id === 'dorm_3bed')!;
  const place = () => applyToolBatch(s, [{ x: 10, y: 10 }], { category: 'prefab', prefab: dorm.id });
  const plots = dorm.cells.map(c => s.tiles[c.dy + 10][c.dx + 10]);
  for (const t of plots) {
    t.terrain = 'dirt';
    t.structure = null;
    t.natural = 'none';
    t.blueprint = null;
  }
  s.resources.wood = 130;
  const wood = prefabCost(dorm).wood!;
  const failure = place();
  assert(failure.placed === 0 && failure.missingResource?.missing === wood - 130, 'Shortfall not reported');
  assert(s.resources.wood === 130 && plots.every(t => !t.blueprint), 'Partial charge or blueprint');
  s.resources.wood = wood;
  plots[plots.length - 1].natural = 'rock';
  assert(place().placed === 0 && s.resources.wood === wood && plots.every(t => !t.blueprint), 'Partial plan on rock');
  plots[plots.length - 1].natural = 'none';
  plots[0].natural = 'tree';
  assertEqual(place().placed, 1, 'Full dorm');
  assertEqual(plots.filter(t => t.blueprint?.structure === 'bed').length, 3, 'All beds planned');
  assertEqual(s.resources.wood, 0, 'Exact price');
  assertEqual(undoLastBuildBatch(s), plots.length, 'Full undo');
  assertEqual(s.resources.wood, wood, 'Refund');
  assertEqual(plots[0].natural, 'tree', 'No instant harvest on placement or undo');
  assertEqual(undoLastBuildBatch(s), 0, 'No repeat refund');
  return `130 wood cannot buy the ${wood}-wood dorm. Three beds and full refund verified.`;
}

function suite25ClassicMomentAndReciprocity(): string {
  return withSeededRandom(2501, () => {
    resetStorage();

    // 1. Classic Early Moment triggers once on Classic (>= 2 colonists, firstLight == null)
    const classic = createCleanState('ClassicMomentQC', 'temperate', 'classic', 'crashlanded');
    assertEqual(classic.firstLight ?? null, null, 'Classic run must not enable First Light');
    const classicCols = classic.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    assert(classicCols.length >= 2, 'Classic crashlanded must start with >= 2 colonists');

    classic.gameTime = 10;
    maybeTriggerClassicHumanMoment(classic);
    assert(!classic.classicMomentTriggered, 'Classic early moment must not fire before gameTime 22');

    classic.gameTime = 30;
    maybeTriggerClassicHumanMoment(classic);
    assertEqual(classic.classicMomentTriggered, true, 'Classic early moment must trigger at gameTime 30');
    const hadBubble = classic.pawns.some(
      (p) => Boolean(p.speechBubble) && (p.speechBubble!.until ?? 0) > classic.gameTime
    );
    assert(hadBubble, 'Classic early moment must produce a visible in-world speech bubble');

    // Clear bubbles and re-invoke: must stay strictly one-shot
    for (const p of classic.pawns) {
      p.speechBubble = null;
    }
    classic.gameTime = 45;
    maybeTriggerClassicHumanMoment(classic);
    const reTriggeredBubble = classic.pawns.some((p) => Boolean(p.speechBubble));
    assertEqual(reTriggeredBubble, false, 'Classic early moment must only trigger once');

    // Solo (naked_brutality) must stay silent
    const solo = createCleanState('SoloMomentQC', 'temperate', 'classic', 'naked_brutality');
    const soloLiving = solo.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    assertEqual(soloLiving.length, 1, 'Naked brutality must start with exactly 1 colonist');
    solo.gameTime = 35;
    maybeTriggerClassicHumanMoment(solo);
    assert(!solo.classicMomentTriggered, 'Classic early moment must stay silent on solo scenario');
    assert(!soloLiving[0].speechBubble, 'Solo colonist must not emit classic moment bubble');

    // 2. Reciprocity 3-Way Proof from Identical Saved Snapshot
    const base = createCleanState('ReciprocityQC', 'temperate', 'classic', 'crashlanded');
    base.nextEventAt = 99999;
    base.speed = 1;
    base.resources.wood = 45;
    const baseCols = base.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const rescuer = baseCols[0];
    const saved = baseCols[1];

    clearTileArea(base, 12, 12, 24, 24);
    rescuer.x = 17.5;
    rescuer.y = 17.5;
    saved.x = 18.5;
    saved.y = 17.5;
    saved.hp = saved.maxHp;
    saved.bleeding = 0;
    saved.downed = false;
    saved.drafted = false;
    saved.awayOnExpeditionId = null;
    saved.roles.builder = true;
    saved.job = { type: 'idle', label: 'Idle' };
    markGridDirty(base);
    invalidateColonyIndex();

    assertEqual(recordRescueBond(base, rescuer, saved), true, 'recordRescueBond must succeed');
    const savedLifeMem = saved.memories?.find(
      (m) => m.kind === 'saved_life' && m.otherId === rescuer.id
    );
    const rescuerLifeMem = rescuer.memories?.find(
      (m) => m.kind === 'saved_life' && m.otherId === saved.id
    );
    assert(Boolean(savedLifeMem?.eventId), 'Saved colonist must have saved_life memory with eventId');
    assertEqual(
      rescuerLifeMem?.eventId,
      savedLifeMem!.eventId,
      'Rescuer and saved colonist must share exact rescue eventId'
    );
    const sharedEventId = savedLifeMem!.eventId!;

    const saveBase = saveGame(base);
    assertEqual(saveBase.ok, true, 'Base reciprocity snapshot must save cleanly');
    const baseColonyId = base.colonyId!;

    // Load all THREE branches from the exact same saved snapshot
    const branchA = loadSaveSlot(baseColonyId)!;
    const branchB = loadSaveSlot(baseColonyId)!;
    const branchC = loadSaveSlot(baseColonyId)!;
    assert(Boolean(branchA && branchB && branchC), 'All 3 branches must load from identical save');

    // --- Branch A: accept build_bed with Wood >= 15 ---
    invalidateColonyIndex();
    const helperA = branchA.pawns.find((p) => p.id === saved.id)!;
    const benefA = branchA.pawns.find((p) => p.id === rescuer.id)!;
    const bedCostWood = STRUCTURES.bed.cost.wood ?? 18;
    const woodBeforeA = branchA.resources.wood;
    assert(woodBeforeA >= bedCostWood, `Branch A must start with Wood >= ${bedCostWood}`);

    const offerA = evaluateReciprocityForPawn(branchA, helperA.id, benefA.id, sharedEventId);
    assert(offerA !== null, 'Branch A must produce a reciprocity offer');
    assertEqual(offerA.kind, 'build_bed', `Branch A offer must be build_bed when beds < pop & wood >= ${bedCostWood}`);
    assertEqual(offerA.eventId, sharedEventId, 'Branch A offer must carry exact shared eventId');
    assertEqual(offerA.status, 'pending', 'New reciprocity offer must start pending');

    const acceptedA = respondToReciprocityOffer(branchA, offerA.id, 'accept');
    assertEqual(acceptedA, true, 'respondToReciprocityOffer(accept) must succeed');
    assertEqual(branchA.resources.wood, woodBeforeA - bedCostWood, `Accepting build_bed must deduct ${bedCostWood} Wood`);
    assertEqual(offerA.status, 'accepted', 'Accepted offer status must be accepted');
    assert(
      typeof offerA.targetX === 'number' && typeof offerA.targetY === 'number',
      'Accepted build_bed must record blueprint tile coordinates'
    );
    const bedTx = offerA.targetX!;
    const bedTy = offerA.targetY!;
    assertEqual(
      branchA.tiles[bedTy][bedTx].blueprint?.structure,
      'bed',
      'Accepting build_bed must place a real bed blueprint'
    );
    assert(
      helperA.memories?.some((m) => m.kind === 'reciprocity' && m.eventId === sharedEventId),
      'Helper must log reciprocity memory with exact shared eventId'
    );
    assert(
      benefA.memories?.some((m) => m.kind === 'reciprocity' && m.eventId === sharedEventId),
      'Beneficiary must log reciprocity memory with exact shared eventId'
    );
    assert(
      branchA.eventHistory?.some((e) => e.id === sharedEventId),
      'Chronicle (eventHistory) must log reciprocity event with exact shared eventId'
    );

    // Complete the bed blueprint via simulation step
    helperA.x = bedTx + 0.5;
    helperA.y = bedTy + 0.5;
    helperA.path = [];
    helperA.drafted = false;
    helperA.job = {
      type: 'build',
      targetX: bedTx,
      targetY: bedTy,
      progress: 0,
      progressMax: branchA.tiles[bedTy][bedTx].blueprint!.workRequired,
      label: `Building bed for ${benefA.name}`,
    };
    branchA.nextEventAt = 99999;
    branchA.speed = 1;
    for (let i = 0; i < 60 && !branchA.tiles[bedTy][bedTx].structure; i++) {
      stepSimulation(branchA, 0.25);
    }

    const builtBed = branchA.tiles[bedTy][bedTx].structure;
    assert(builtBed?.type === 'bed', 'Reciprocity bed blueprint must finish into a built bed');
    assertEqual(
      builtBed!.history?.reciprocalForName,
      benefA.name,
      'Completed reciprocity bed must stamp structure.history.reciprocalForName'
    );
    assertEqual(
      builtBed!.history?.eventId,
      sharedEventId,
      'Completed reciprocity bed must stamp exact shared eventId'
    );
    assertEqual(offerA.status, 'completed', 'Reciprocity offer status must become completed');

    // Save/reload Branch A and confirm history persists
    branchA.colonyId = uid('col_recip_a');
    assertEqual(saveGame(branchA).ok, true, 'Branch A save must succeed');
    const reloadedA = loadSaveSlot(branchA.colonyId)!;
    assert(reloadedA !== null, 'Branch A must reload cleanly');
    const reloadedBed = reloadedA.tiles[bedTy][bedTx].structure;
    assertEqual(
      reloadedBed?.history?.reciprocalForName,
      benefA.name,
      'Reloaded bed must preserve structure.history.reciprocalForName'
    );
    assertEqual(
      reloadedBed?.history?.eventId,
      sharedEventId,
      'Reloaded bed must preserve structure.history.eventId'
    );

    // --- Branch B: defer ---
    invalidateColonyIndex();
    const helperB = branchB.pawns.find((p) => p.id === saved.id)!;
    const benefB = branchB.pawns.find((p) => p.id === rescuer.id)!;
    const woodBeforeB = branchB.resources.wood;
    const relBeforeB = getRelation(branchB, helperB.id, benefB.id).opinion;

    const offerB = evaluateReciprocityForPawn(branchB, helperB.id, benefB.id, sharedEventId);
    assert(offerB !== null && offerB.kind === 'build_bed', 'Branch B must evaluate identical build_bed offer');
    const deferredB = respondToReciprocityOffer(branchB, offerB.id, 'defer');
    assertEqual(deferredB, true, 'respondToReciprocityOffer(defer) must succeed');
    assertEqual(branchB.resources.wood, woodBeforeB, 'Deferring reciprocity must spend 0 Wood');
    assertEqual(offerB.status, 'deferred', 'Deferring reciprocity must set status === deferred');
    assert(
      getRelation(branchB, helperB.id, benefB.id).opinion >= relBeforeB && helperB.owedLifeTo === benefB.id,
      'Deferring reciprocity must preserve the colonist bond'
    );

    branchB.colonyId = uid('col_recip_b');
    assertEqual(saveGame(branchB).ok, true, 'Branch B save must succeed');
    const reloadedB = loadSaveSlot(branchB.colonyId)!;
    assertEqual(
      reloadedB.reciprocityOffers?.find((o) => o.id === offerB.id)?.status,
      'deferred',
      'Deferred reciprocity status must survive save/reload'
    );
    assertEqual(reloadedB.resources.wood, woodBeforeB, 'Deferred wood count must survive save/reload');

    // --- Branch C: helper away on expedition ---
    invalidateColonyIndex();
    const helperC = branchC.pawns.find((p) => p.id === saved.id)!;
    const benefC = branchC.pawns.find((p) => p.id === rescuer.id)!;
    const targetNode = branchC.worldNodes?.find((n) => n.discovered && !n.resolved);
    if (targetNode) {
      const launched = launchExpedition(branchC, targetNode.id, [helperC.id], () => {});
      assertEqual(launched, true, 'Branch C helper expedition launch must succeed');
    } else {
      helperC.awayOnExpeditionId = 'exp_away_proof';
    }
    assert(Boolean(helperC.awayOnExpeditionId), 'Branch C helper must be away on expedition');
    const offerC = evaluateReciprocityForPawn(branchC, helperC.id, benefC.id, sharedEventId);
    assertEqual(offerC, null, 'evaluateReciprocityForPawn must return null while helper is away on expedition');

    // --- Beneficiary dead -> finish_project / watch_loved_one ---
    const deadBase1 = loadSaveSlot(baseColonyId)!;
    const helperD1 = deadBase1.pawns.find((p) => p.id === saved.id)!;
    const benefD1 = deadBase1.pawns.find((p) => p.id === rescuer.id)!;
    benefD1.dead = true;
    benefD1.bondedPetId = undefined;
    if (deadBase1.relationships?.[benefD1.id]) {
      for (const edge of Object.values(deadBase1.relationships[benefD1.id])) {
        if (edge.status === 'lover' || edge.status === 'spouse') edge.status = 'friend';
      }
    }
    const offerFinish = evaluateReciprocityForPawn(deadBase1, helperD1.id, benefD1.id, sharedEventId);
    assert(offerFinish !== null, 'Dead beneficiary with no living loved one must still generate offer');
    assertEqual(offerFinish.kind, 'finish_project', 'Dead beneficiary without loved one must offer finish_project');
    assertEqual(offerFinish.costWood, 0, 'finish_project must cost 0 wood');
    assertEqual(respondToReciprocityOffer(deadBase1, offerFinish.id, 'accept'), true, 'Accepting finish_project must succeed');

    const deadBase2 = loadSaveSlot(baseColonyId)!;
    const helperD2 = deadBase2.pawns.find((p) => p.id === saved.id)!;
    const benefD2 = deadBase2.pawns.find((p) => p.id === rescuer.id)!;
    const thirdCol = deadBase2.pawns.find(
      (p) => p.faction === 'colony' && !p.dead && p.id !== helperD2.id && p.id !== benefD2.id
    )!;
    benefD2.dead = true;
    if (!deadBase2.relationships) deadBase2.relationships = {};
    if (!deadBase2.relationships[benefD2.id]) deadBase2.relationships[benefD2.id] = {};
    deadBase2.relationships[benefD2.id][thirdCol.id] = {
      opinion: 85,
      status: 'spouse',
      lastInteractAt: 0,
      sharedEvents: 2,
    };
    const offerWatch = evaluateReciprocityForPawn(deadBase2, helperD2.id, benefD2.id, sharedEventId);
    assert(offerWatch !== null, 'Dead beneficiary with living spouse must generate watch_loved_one offer');
    assertEqual(offerWatch.kind, 'watch_loved_one', 'Dead beneficiary with living loved one must offer watch_loved_one');
    assertEqual(offerWatch.costWood, 0, 'watch_loved_one must cost 0 wood');

    return (
      `classicMoment=once(solo=silent) | 3-way save(${sharedEventId}): ` +
      `A=build_bed(-${bedCostWood}W,history+reload), B=defer(0W,bond+reload), C=away(null) | ` +
      `deadBeneficiary=${offerFinish.kind}/${offerWatch.kind}`
    );
  });
}

function suite26ObjectHistoryAndEchoMigration(): string {
  return withSeededRandom(2601, () => {
    resetStorage();

    // 1. Persistent Object History: Build -> First Sleep -> Damage/Repair -> Relocate -> Save/Reload
    const state = createCleanState('ObjectHistoryQC', 'temperate', 'classic', 'crashlanded');
    state.nextEventAt = 99999;
    state.speed = 1;
    state.day = 3;
    state.resources.wood = 60;

    const cols = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const builder = cols[0];
    const sleeper = cols[1];

    const x1 = 15;
    const y1 = 15;
    const x2 = 18;
    const y2 = 15;
    clearTileArea(state, 13, 13, 21, 18);
    markGridDirty(state);

    // Build bed via blueprint completion
    const placed = applyToolBatch(state, [{ x: x1, y: y1 }], { category: 'build', structure: 'bed' });
    assertEqual(placed.placed, 1, 'Bed blueprint placement must succeed');
    assertEqual(state.tiles[y1][x1].blueprint?.structure, 'bed', 'Blueprint at (x1, y1) must be bed');

    builder.x = x1 + 0.5;
    builder.y = y1 + 0.5;
    builder.path = [];
    builder.drafted = false;
    builder.job = {
      type: 'build',
      targetX: x1,
      targetY: y1,
      progress: 0,
      progressMax: state.tiles[y1][x1].blueprint!.workRequired,
      label: 'Building Bed',
    };
    for (let i = 0; i < 60 && !state.tiles[y1][x1].structure; i++) {
      stepSimulation(state, 0.25);
    }

    const bed1 = state.tiles[y1][x1].structure;
    assert(bed1?.type === 'bed', 'Bed blueprint must complete into bed structure');
    assertEqual(bed1!.history?.builtByName, builder.name, 'Bed history must record builtByName');
    assertEqual(bed1!.history?.builtDay, 3, 'Bed history must record builtDay');

    // Record first sleep
    sleeper.x = x1 + 0.5;
    sleeper.y = y1 + 0.5;
    sleeper.path = [];
    sleeper.drafted = false;
    sleeper.rest = 18;
    sleeper.job = {
      type: 'sleep',
      targetX: x1,
      targetY: y1,
      label: 'Sleeping in Bed',
    };
    stepSimulation(state, 0.2);
    assertEqual(
      bed1!.history?.firstUserName,
      sleeper.name,
      'First sleep must stamp structure.history.firstUserName'
    );

    // Damage bed and repair via repairStructureAt
    bed1!.hp = Math.max(1, Math.floor(bed1!.maxHp * 0.45));
    const repaired = repairStructureAt(state, x1, y1);
    assertEqual(repaired, true, 'repairStructureAt must repair damaged bed');
    assertEqual(bed1!.hp, bed1!.maxHp, 'Repaired bed must restore full maxHp');
    assert(
      bed1!.history?.notes?.some((n) => n.includes('Repaired on Day')),
      'repairStructureAt must append "Repaired on Day" note to structure.history.notes'
    );

    const expectedHistoryId = bed1!.history!.id;
    const expectedNotes = [...(bed1!.history!.notes ?? [])];

    // Relocate bed via relocateStructureWithHistory(state, x1, y1, x2, y2)
    const relocated = relocateStructureWithHistory(state, x1, y1, x2, y2);
    assertEqual(relocated, true, 'relocateStructureWithHistory must succeed to open tile');
    assertEqual(state.tiles[y1][x1].structure, null, 'Old tile (x1, y1) must be empty after relocation');
    const movedBed = state.tiles[y2][x2].structure;
    assert(movedBed?.type === 'bed', 'New tile (x2, y2) must hold the relocated bed');
    assertEqual(movedBed!.history?.id, expectedHistoryId, 'Relocated bed must preserve history id');
    assertEqual(movedBed!.history?.builtByName, builder.name, 'Relocated bed must preserve builtByName');
    assertEqual(movedBed!.history?.builtDay, 3, 'Relocated bed must preserve builtDay');
    assertEqual(movedBed!.history?.firstUserName, sleeper.name, 'Relocated bed must preserve firstUserName');
    assertEqual(
      JSON.stringify(movedBed!.history?.notes ?? []),
      JSON.stringify(expectedNotes),
      'Relocated bed must preserve exact repair notes'
    );

    // Save/reload and verify moved bed history survives intact
    assertEqual(saveGame(state).ok, true, 'Relocated bed state must save cleanly');
    const reloadedHist = loadSaveSlot(state.colonyId!)!;
    assertEqual(reloadedHist.tiles[y1][x1].structure, null, 'Reloaded old tile must remain empty');
    const reloadedMovedBed = reloadedHist.tiles[y2][x2].structure;
    assertEqual(reloadedMovedBed?.type, 'bed', 'Reloaded new tile must contain relocated bed');
    assertEqual(reloadedMovedBed?.history?.id, expectedHistoryId, 'Reloaded bed must keep exact history id');
    assertEqual(reloadedMovedBed?.history?.builtByName, builder.name, 'Reloaded bed must keep builtByName');
    assertEqual(reloadedMovedBed?.history?.firstUserName, sleeper.name, 'Reloaded bed must keep firstUserName');
    assert(
      reloadedMovedBed?.history?.notes?.some((n) => n.includes('Repaired on Day')),
      'Reloaded bed must keep "Repaired on Day" note'
    );

    // 2. Named Pennant Echo Migration WITH remaining colonists (1 leaves, 2 stay) + Sora Upriver Report
    const originLiving = createInitialGameState(
      'Moss Haven',
      'temperate',
      'classic',
      'crashlanded',
      undefined,
      undefined,
      true
    );
    customizeFirstLightCamp(originLiving, 'Moss Bend', '#65B5CE');
    assertEqual(originLiving.firstLight?.campLabel, 'Moss Bend', 'Origin campLabel must be Moss Bend');
    assertEqual(originLiving.firstLight?.campBannerColor, '#65B5CE', 'Origin campBannerColor must be #65B5CE');

    const livingOriginCrew = originLiving.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    assert(livingOriginCrew.length >= 3, 'First Light origin must have >= 3 colonists');
    // Keep exact 3 colonists so 1 leaves, 2 stay
    const threeCrew = livingOriginCrew.slice(0, 3);
    originLiving.pawns = threeCrew;
    const migrant = threeCrew[0];
    const stayers = [threeCrew[1], threeCrew[2]];
    originLiving.resources.wood = 64;
    originLiving.resources.steel = 35;
    originLiving.resources.meal = 22;

    const migratedLiving = startEchoWorldMigration(originLiving, 'North Crossing', [migrant.id], 'tundra');
    const echoLiving = migratedLiving.echoColonies?.[0];
    assert(Boolean(echoLiving), 'Echo migration must create an EchoColonyRecord');
    assertEqual(echoLiving!.campLabel, 'Moss Bend', 'Echo must preserve campLabel="Moss Bend"');
    assertEqual(echoLiving!.campBannerColor, '#65B5CE', 'Echo must preserve campBannerColor="#65B5CE"');
    assertEqual(echoLiving!.population, 2, 'Echo population must be exact 2 remaining colonists');
    assert(echoLiving!.status !== 'abandoned', 'Echo with 2 remaining colonists must not be abandoned');

    const newCityColonists = migratedLiving.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const newCityNames = new Set(newCityColonists.map((p) => p.name));
    const echoRosterNames = (echoLiving!.remainingRoster ?? []).map((r) => r.name);
    assertEqual(echoRosterNames.length, 2, 'remainingRoster must contain the 2 staying colonists');
    assert(!echoRosterNames.includes(migrant.name), 'remainingRoster must strictly exclude migrant');
    assert(
      stayers.every((s) => echoRosterNames.includes(s.name) && !newCityNames.has(s.name)),
      'Zero duplicate colonist between migrated colony and Echo remainingRoster'
    );
    assert(
      Boolean(echoLiving!.leaderName) && echoRosterNames.includes(echoLiving!.leaderName!),
      'Echo leaderName must be a real staying resident'
    );

    // Verify Sora's upriver follow-up (riverWatch.phase = 'trail') even when ALL 7 world nodes are discovered
    const flLiving = createInitialGameState(
      'Downstream Camp',
      'temperate',
      'classic',
      'crashlanded',
      undefined,
      migratedLiving.echoColonies,
      true
    );
    assert((flLiving.worldNodes?.length ?? 0) >= 7, 'World map must have >= 7 world nodes');
    for (const node of flLiving.worldNodes ?? []) {
      node.discovered = true;
    }
    assert(
      flLiving.worldNodes!.every((n) => n.discovered),
      'All world nodes must already be discovered prior to Sora trail report'
    );
    const witnessLiving = flLiving.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    flLiving.firstLight!.stage = 'aftermath_open';
    flLiving.firstLight!.choiceDay = 1;
    flLiving.firstLight!.missingFriendName = 'Sora';
    flLiving.firstLight!.riverLeadPos = { x: 14, y: 14 };
    flLiving.firstLight!.riverLeadAction = 'marked';
    flLiving.firstLight!.riverWatch = {
      method: 'marked',
      replyAt: 10,
      phase: 'answered',
      witnessId: witnessLiving.id,
    };
    assertEqual(settleRiverLight(flLiving, 'trail'), true, 'settleRiverLight(trail) must succeed even with all nodes discovered');
    assertEqual(flLiving.firstLight!.riverWatch!.phase, 'trail', 'riverWatch phase must transition to trail');

    flLiving.day = 4;
    flLiving.gameTime = 200;
    flLiving.nextEventAt = 99999;
    flLiving.speed = 1;
    stepSimulation(flLiving, 0.2);

    const reportLiving = flLiving.firstLight!.upriverReport;
    assert(Boolean(reportLiving), 'Sora upriver follow-up must generate fl.upriverReport');
    assertEqual(reportLiving!.echoName, echoLiving!.name, 'upriverReport must name real Echo colony');
    assertEqual(reportLiving!.foundPennant, 'Moss Bend', 'upriverReport must carry Moss Bend pennant');
    assertEqual(reportLiving!.foundBannerColor, '#65B5CE', 'upriverReport must carry #65B5CE banner color');
    assert(
      reportLiving!.summary.includes(echoLiving!.leaderName!) &&
        reportLiving!.summary.includes('Moss Bend') &&
        reportLiving!.summary.includes(`${echoLiving!.population} settlers`),
      `upriverReport must name real Echo leader & residents (got: ${reportLiving!.summary})`
    );

    // 3. Named Pennant Echo Migration WITHOUT remaining colonists (solo leaves -> abandoned)
    const originSolo = createInitialGameState(
      'Quiet Shoal',
      'temperate',
      'classic',
      'crashlanded',
      undefined,
      undefined,
      true
    );
    customizeFirstLightCamp(originSolo, 'Moss Bend', '#65B5CE');
    const loneColonist = originSolo.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    originSolo.pawns = [loneColonist];
    originSolo.resources.wood = 42;
    originSolo.resources.steel = 19;
    originSolo.resources.meal = 7;

    const migratedAbandoned = startEchoWorldMigration(originSolo, 'Far Ridge', [loneColonist.id], 'desert');
    const echoAbandoned = migratedAbandoned.echoColonies?.[0];
    assert(Boolean(echoAbandoned), 'Solo Echo migration must create abandoned EchoColonyRecord');
    assertEqual(echoAbandoned!.status, 'abandoned', 'Solo departure must mark Echo status as abandoned');
    assertEqual(echoAbandoned!.population, 0, 'Abandoned Echo must have population 0');
    assertEqual(echoAbandoned!.campLabel, 'Moss Bend', 'Abandoned Echo must retain Moss Bend pennant');
    assertEqual(echoAbandoned!.campBannerColor, '#65B5CE', 'Abandoned Echo must retain #65B5CE banner color');
    assertEqual(echoAbandoned!.stockpile.wood, 42, 'Abandoned Echo must record exact leftover wood');
    assertEqual(echoAbandoned!.stockpile.steel, 19, 'Abandoned Echo must record exact leftover steel');
    assertEqual(echoAbandoned!.stockpile.meal, 7, 'Abandoned Echo must record exact leftover meals');

    const flAbandoned = createInitialGameState(
      'Lower Bend',
      'temperate',
      'classic',
      'crashlanded',
      undefined,
      migratedAbandoned.echoColonies,
      true
    );
    for (const node of flAbandoned.worldNodes ?? []) {
      node.discovered = true;
    }
    const witnessAband = flAbandoned.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    flAbandoned.firstLight!.stage = 'aftermath_open';
    flAbandoned.firstLight!.choiceDay = 1;
    flAbandoned.firstLight!.missingFriendName = 'Sora';
    flAbandoned.firstLight!.riverLeadPos = { x: 14, y: 14 };
    flAbandoned.firstLight!.riverLeadAction = 'found';
    flAbandoned.firstLight!.riverWatch = {
      method: 'marked',
      replyAt: 10,
      phase: 'trail',
      witnessId: witnessAband.id,
    };
    flAbandoned.day = 4;
    flAbandoned.gameTime = 200;
    flAbandoned.nextEventAt = 99999;
    flAbandoned.speed = 1;
    stepSimulation(flAbandoned, 0.2);

    const reportAbandoned = flAbandoned.firstLight!.upriverReport;
    assert(Boolean(reportAbandoned), 'Abandoned Echo upriver follow-up must generate fl.upriverReport');
    assertEqual(reportAbandoned!.foundPennant, 'Moss Bend', 'Abandoned upriverReport must find Moss Bend pennant');
    assertEqual(reportAbandoned!.foundBannerColor, '#65B5CE', 'Abandoned upriverReport must preserve banner color');
    assert(
      reportAbandoned!.summary.includes('abandoned') &&
        reportAbandoned!.summary.includes('Moss Bend') &&
        reportAbandoned!.summary.includes('42 Wood') &&
        reportAbandoned!.summary.includes('19 Steel') &&
        reportAbandoned!.summary.includes('7 Meals'),
      `Abandoned upriverReport must cite old pennant & real leftover stockpile (got: ${reportAbandoned!.summary})`
    );

    return (
      `bedHistory(built=${builder.name}/D3, firstUser=${sleeper.name}, repaired+moved->${x2},${y2}+reload) | ` +
      `echoLiving(Moss Bend, pop=2, leader=${echoLiving!.leaderName}, 0 dupes) | ` +
      `echoAbandoned(Moss Bend, 42W/19S/7M)`
    );
  });
}

function suite27TriageVault30SeedAndPostRaid(): string {
  return withSeededRandom(2701, () => {
    resetStorage();

    // 1. Critical Triage Status: Drafted honest reason -> Active rescuer & ETA
    const triageState = createCleanState('TriageQC', 'temperate', 'classic', 'crashlanded');
    triageState.nextEventAt = 99999;
    triageState.speed = 1;
    assertEqual(getCriticalTriageStatus(triageState), null, 'Healthy colony must return null critical triage status');

    const tCols = triageState.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const patient = tCols[0];
    const medic = tCols[1];
    const third = tCols[2];
    clearTileArea(triageState, 12, 12, 24, 24);
    patient.x = 15.5;
    patient.y = 16.5;
    medic.x = 21.5;
    medic.y = 16.5;
    third.x = 22.5;
    third.y = 17.5;
    medic.skills.medical = 10;
    third.skills.medical = 2;

    patient.hp = 18;
    patient.bleeding = 2.4;
    patient.downed = true;

    // Draft all other colonists -> honest noSafeRescuerReason
    medic.drafted = true;
    third.drafted = true;
    const draftedTriage = getCriticalTriageStatus(triageState);
    assert(draftedTriage !== null, 'Critical downed/bleeding colonist must surface in getCriticalTriageStatus');
    assertEqual(draftedTriage!.patientId, patient.id, 'Critical triage must identify exact patient');
    assertEqual(draftedTriage!.downed, true, 'Critical triage must report downed=true');
    assertEqual(draftedTriage!.rescuerId, undefined, 'No active rescuer when all others are drafted');
    assert(
      typeof draftedTriage!.noSafeRescuerReason === 'string' &&
        draftedTriage!.noSafeRescuerReason.toLowerCase().includes('drafted'),
      `Drafted triage must explain why nobody is rescuing (got: ${draftedTriage!.noSafeRescuerReason})`
    );

    // Dispatch rescue -> identifies active rescuer & etaSec
    const rescuedDispatched = commandRescuePawn(triageState, patient.id);
    assertEqual(rescuedDispatched, true, 'commandRescuePawn must dispatch best medic');
    const activeTriage = getCriticalTriageStatus(triageState);
    assert(activeTriage !== null, 'Active rescue triage status must remain non-null');
    assertEqual(activeTriage!.patientId, patient.id, 'Active rescue must target same patient');
    assertEqual(activeTriage!.rescuerId, medic.id, 'Active rescue must report best medic as rescuer');
    assertEqual(activeTriage!.rescuerName, medic.name, 'Active rescue must report rescuer name');
    assert(
      typeof activeTriage!.etaSec === 'number' && activeTriage!.etaSec >= 1,
      `Active rescue must compute positive etaSec (got: ${activeTriage!.etaSec})`
    );
    assertEqual(activeTriage!.noSafeRescuerReason, undefined, 'Active rescue must clear noSafeRescuerReason');

    // 2. 30-Seed Vault Tactical Comparison
    const vaultRes = runVault30SeedComparison(() =>
      createInitialGameState('VaultQC', 'temperate', 'classic', 'crashlanded')
    );
    assertEqual(vaultRes.seeds, 30, 'Vault tactical comparison must run exactly 30 seeds');

    const knifeAssault = vaultRes.profiles.knife_only.assault;
    const rangedAssault = vaultRes.profiles.ranged_rifle.assault;
    const knifeCommune = vaultRes.profiles.knife_only.commune;
    const knifeSalvage = vaultRes.profiles.knife_only.salvage;
    const mixedAssault = vaultRes.profiles.mixed_squad.assault;

    assert(
      knifeAssault.passRate < rangedAssault.passRate,
      `knife_only+assault passRate (${knifeAssault.passRate}) must be lower than ranged_rifle+assault (${rangedAssault.passRate})`
    );
    assert(
      knifeAssault.avgWounds > rangedAssault.avgWounds,
      `knife_only+assault avgWounds (${knifeAssault.avgWounds}) must exceed ranged_rifle+assault (${rangedAssault.avgWounds})`
    );
    assert(
      knifeCommune.passRate > knifeAssault.passRate && knifeCommune.passRate >= 0.4,
      `knife_only+commune (Hacking) must remain viable (${knifeCommune.passRate} vs assault ${knifeAssault.passRate})`
    );
    assert(
      knifeSalvage.passRate > knifeAssault.passRate && knifeSalvage.passRate >= 0.5,
      `knife_only+salvage (Distraction) must remain viable (${knifeSalvage.passRate} vs assault ${knifeAssault.passRate})`
    );

    // 3. Trigger & Resolve Post-Raid Proposal across 'reinforce', 'triage', and 'ignore'
    const raidBase = createCleanState('PostRaidQC', 'temperate', 'classic', 'crashlanded');
    raidBase.nextEventAt = 99999;
    raidBase.speed = 1;
    raidBase.day = 5;
    raidBase.resources.steel = 50;
    raidBase.resources.medicine = 5;
    raidBase.resources.wood = 40;

    clearTileArea(raidBase, 10, 14, 26, 22);
    // Place a damaged wood wall on the east flank so proposal detects breached perimeter
    const wallX = 16;
    const wallY = 17;
    raidBase.tiles[wallY][wallX].structure = {
      type: 'wood_wall',
      hp: 45,
      maxHp: 120,
      history: { id: uid('hist_wall'), builtDay: 1 },
    };
    markGridDirty(raidBase);

    const defenders = raidBase.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const shooter = defenders[0];
    const wounded = defenders[1];
    shooter.x = 12.5;
    shooter.y = 18.5;
    shooter.drafted = true;
    shooter.attackCooldown = 100;

    wounded.x = 13.5;
    wounded.y = 19.5;
    wounded.hp = 50;
    wounded.maxHp = 100;
    wounded.bleeding = 1.6;
    wounded.drafted = true;

    const raider: Pawn = {
      ...createColonist(22.5, 18.5, 1, 'fists', new Set()),
      name: 'Vane',
      faction: 'raider',
      attackCooldown: 100,
      hasArmor: false,
    };
    raidBase.pawns.push(raider);
    if (raidBase.directorState) {
      raidBase.directorState.raidMemory.lastEntryEdge = 'E';
    }

    // Kill the last hostile through real projectile collision to trigger finishDefense -> postRaidProposal
    raidBase.projectiles.push({
      id: 'shot_postraid_test',
      x: raider.x - 0.6,
      prevX: raider.x - 0.6,
      y: raider.y,
      prevY: raider.y,
      vx: 24,
      vy: 0,
      life: 1,
      targetX: raider.x,
      targetY: raider.y,
      sourceFaction: 'colony',
      sourceId: shooter.id,
      color: '#fff',
      damage: 180,
    });
    withRandomSequence([0.8], () => {
      stepSimulation(raidBase, 0.04);
    });

    assertEqual(raider.dead, true, 'Final raider must be defeated by colony shot');
    assert(raidBase.postRaidProposal != null, 'Defeating raid must automatically create postRaidProposal');
    const proposalEdge = raidBase.postRaidProposal!.edge;
    const proposalEventId = raidBase.postRaidProposal!.eventId;
    assert(Boolean(proposalEdge), 'postRaidProposal must capture attack edge');

    // Save triggered postRaidProposal and load 3 identical branches for reinforce / triage / ignore
    assertEqual(saveGame(raidBase).ok, true, 'Post-raid proposal state must save cleanly');
    const raidSaveId = raidBase.colonyId!;

    // Branch 1: 'reinforce'
    const raidReinforce = loadSaveSlot(raidSaveId)!;
    const steelBefore = raidReinforce.resources.steel;
    const reinforceMsg = resolvePostRaidProposal(raidReinforce, 'reinforce');
    assert(reinforceMsg.length > 0, 'resolvePostRaidProposal(reinforce) must return summary');
    assertEqual(raidReinforce.resources.steel, steelBefore - 20, 'reinforce must deduct 20 steel');
    assertEqual(
      raidReinforce.tiles[wallY][wallX].structure?.hp,
      raidReinforce.tiles[wallY][wallX].structure?.maxHp,
      'reinforce must repair damaged walls to full maxHp'
    );
    assertEqual(
      raidReinforce.directorState?.raidMemory?.lastBlockedEdge,
      proposalEdge,
      'reinforce must stamp raidMemory.lastBlockedEdge to the defended flank'
    );
    assertEqual(raidReinforce.postRaidProposal, null, 'reinforce must clear active postRaidProposal');
    assert(
      raidReinforce.eventHistory?.some((e) => e.id === proposalEventId),
      'reinforce must record Chronicle entry'
    );

    // Branch 2: 'triage'
    const raidTriage = loadSaveSlot(raidSaveId)!;
    const medsBefore = raidTriage.resources.medicine;
    const woundedTriage = raidTriage.pawns.find((p) => p.id === wounded.id)!;
    const hpBefore = woundedTriage.hp;
    const triageMsg = resolvePostRaidProposal(raidTriage, 'triage');
    assert(triageMsg.length > 0, 'resolvePostRaidProposal(triage) must return summary');
    assertEqual(raidTriage.resources.medicine, medsBefore - 1, 'triage must deduct 1 medicine');
    assertEqual(
      woundedTriage.hp,
      Math.min(woundedTriage.maxHp, hpBefore + 22),
      'triage must heal wounded colonist by +22 HP'
    );
    assertEqual(woundedTriage.bleeding, 0, 'triage must stop bleeding');
    assertEqual(raidTriage.postRaidProposal, null, 'triage must clear active postRaidProposal');

    // Branch 3: 'ignore'
    const raidIgnore = loadSaveSlot(raidSaveId)!;
    const steelIgnoreBefore = raidIgnore.resources.steel;
    const medsIgnoreBefore = raidIgnore.resources.medicine;
    const woodIgnoreBefore = raidIgnore.resources.wood;
    const ignoreMsg = resolvePostRaidProposal(raidIgnore, 'ignore');
    assert(ignoreMsg.length > 0, 'resolvePostRaidProposal(ignore) must return summary');
    assertEqual(raidIgnore.resources.steel, steelIgnoreBefore, 'ignore must spend 0 steel');
    assertEqual(raidIgnore.resources.medicine, medsIgnoreBefore, 'ignore must spend 0 medicine');
    assertEqual(raidIgnore.resources.wood, woodIgnoreBefore, 'ignore must spend 0 wood');
    assertEqual(raidIgnore.postRaidProposal, null, 'ignore must clear active postRaidProposal');

    const pct = (v: number) => `${Math.round(v * 100)}%`;
    return (
      `triage(drafted->${medic.name} ETA ${activeTriage!.etaSec}s) | ` +
      `Vault30[knifeAssault=${pct(knifeAssault.passRate)}/${knifeAssault.avgWounds}dmg vs ` +
      `rangedAssault=${pct(rangedAssault.passRate)}/${rangedAssault.avgWounds}dmg, ` +
      `mixedAssault=${pct(mixedAssault.passRate)}/${mixedAssault.avgWounds}dmg, ` +
      `knifeCommune=${pct(knifeCommune.passRate)}, knifeSalvage=${pct(knifeSalvage.passRate)}] | ` +
      `postRaid(reinforce=-20S/edge=${proposalEdge}, triage=-1M/+22HP, ignore=0)`
    );
  });
}

// ---------------------------------------------------------------------------
// Suite 34: P0 Echo Migration Unfrozen Crew, P1 Drafted LOS & P1 Reciprocity Parity
// ---------------------------------------------------------------------------
function suite34EchoMigrationDraftedLosAndReciprocityParity(): string {
  resetStorage();

  return withSeededRandom(3401, () => {
    // =========================================================================
    // 1. P0 Echo Migration — Unfrozen Crew, Relationships, BodyParts & Abandoned Alert
    // =========================================================================
    const origin = createCleanState('Old Frontier', 'temperate', 'classic', 'crashlanded');
    origin.gameTime = 900;
    origin.nextEventAt = 99999;

    const originCols = origin.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    assert(originCols.length >= 3, 'Origin colony must have >= 3 living colonists');
    const c0 = originCols[0];
    const c1 = originCols[1];
    const stayer = originCols[2];

    for (const carried of [c0, c1]) {
      carried.lastAiEval = 895;
      carried.idleWaitUntil = 950;
      carried.repathCooldown = 920;
      carried.thoughts.push({
        id: 'echo_carry_warmth',
        label: 'Shared watch by the fire',
        moodDelta: 6,
        expiresAt: 1020,
      });
    }

    // Injure a body part on c0 to confirm migration heals per-limb state
    c0.bodyParts = createHealthyBodyParts(c0.maxHp);
    c0.bodyParts.left_arm = {
      slot: 'left_arm',
      hp: 8,
      maxHp: c0.bodyParts.left_arm.maxHp,
      status: 'wounded',
      injuryLabel: 'Shrapnel laceration',
      bleeding: 0.9,
      treated: false,
    };
    c0.hp = Math.max(25, c0.maxHp - 35);
    c0.bleeding = 0.9;

    // Mutual positive relationship between carried pawns + relation with non-carried stayer
    adjustRelation(origin, c0.id, c1.id, 45, true);
    adjustRelation(origin, c0.id, stayer.id, 30, true);
    const mutualOpinionAB = getRelation(origin, c0.id, c1.id).opinion;
    const mutualOpinionBA = getRelation(origin, c1.id, c0.id).opinion;
    assert(
      mutualOpinionAB >= 40 && mutualOpinionBA >= 35,
      `Mutual carried relationship should be positive (got ${mutualOpinionAB}/${mutualOpinionBA})`
    );

    const next = startEchoWorldMigration(origin, 'Echo Haven', [c0.id, c1.id], 'temperate');
    invalidateColonyIndex();

    assertEqual(next.gameTime, 0, 'Migrated colony gameTime must reset to 0');
    const mc0 = next.pawns.find((p) => p.id === c0.id);
    const mc1 = next.pawns.find((p) => p.id === c1.id);
    assert(Boolean(mc0 && mc1), 'Both carried colonists must arrive in migrated colony');

    for (const mp of [mc0!, mc1!]) {
      assert(
        (mp.lastAiEval ?? 0) <= 0,
        `Carried pawn ${mp.name} lastAiEval must be reset <= 0 (got ${mp.lastAiEval})`
      );
      assert(
        (mp.idleWaitUntil ?? 0) <= 0,
        `Carried pawn ${mp.name} idleWaitUntil must be reset <= 0 (got ${mp.idleWaitUntil})`
      );
      assert(
        (mp.repathCooldown ?? 0) <= 0,
        `Carried pawn ${mp.name} repathCooldown must be reset <= 0 (got ${mp.repathCooldown})`
      );
      const carriedThought = mp.thoughts.find((t) => t.id === 'echo_carry_warmth');
      if (carriedThought) {
        assert(
          carriedThought.expiresAt < 900,
          `Carried thought expiresAt must be rebased to new gameTime (got ${carriedThought.expiresAt})`
        );
      }
    }

    // Mutual relationship preserved & non-carried stayer pruned
    assertEqual(
      getRelation(next, mc0!.id, mc1!.id).opinion,
      mutualOpinionAB,
      'Mutual carried relationship (c0 -> c1) must be preserved across Echo Migration'
    );
    assertEqual(
      getRelation(next, mc1!.id, mc0!.id).opinion,
      mutualOpinionBA,
      'Mutual carried relationship (c1 -> c0) must be preserved across Echo Migration'
    );
    assert(
      !next.relationships?.[stayer.id],
      'Non-carried colonist must be pruned as source key in migrated relationships'
    );
    assert(
      !next.relationships?.[mc0!.id]?.[stayer.id],
      'Non-carried colonist must be pruned as target key in migrated relationships'
    );

    // Carried pawns' bodyParts healed completely
    assert(Boolean(mc0!.bodyParts), 'Carried colonist must retain bodyParts map');
    for (const part of Object.values(mc0!.bodyParts!)) {
      assertEqual(part.hp, part.maxHp, `Carried body part ${part.slot} must heal to maxHp`);
      assertEqual(part.bleeding, 0, `Carried body part ${part.slot} must stop bleeding`);
    }

    // Stepping simulation immediately evaluates & moves carried pawns (not frozen until gameTime=900)
    next.crashPods = [];
    next.nextEventAt = 99999;
    next.speed = 1;
    const baseTx = Math.floor(mc0!.x);
    const baseTy = Math.floor(mc0!.y);
    clearTileArea(next, baseTx - 3, baseTy - 3, baseTx + 4, baseTy + 3);
    const bpX = Math.min(next.width - 2, baseTx + 2);
    const bpY = baseTy;
    next.tiles[bpY][bpX].blueprint = {
      structure: 'wood_wall',
      progress: 0,
      workRequired: STRUCTURES.wood_wall.work,
    };
    mc0!.roles.builder = true;
    mc0!.priorities = { ...(mc0!.priorities ?? { builder: 2, miner: 2, grower: 2, cook: 2, doctor: 2, hauler: 2, researcher: 2 }), builder: 1 };
    mc0!.drafted = false;
    mc0!.job = { type: 'idle', label: 'Idle' };
    markGridDirty(next);
    const startX = mc0!.x;
    const startY = mc0!.y;
    for (let i = 0; i < 20; i++) {
      stepSimulation(next, 0.2);
    }
    const movedDist = Math.hypot(mc0!.x - startX, mc0!.y - startY);
    assert(
      (mc0!.lastAiEval ?? 0) > 0,
      `Carried pawn must evaluate AI immediately after migration (lastAiEval=${mc0!.lastAiEval}, gameTime=${next.gameTime.toFixed(1)})`
    );
    assert(
      mc0!.job.type !== 'idle' || movedDist > 0.05 || next.tiles[bpY][bpX].structure != null,
      `Carried pawn must act or move immediately instead of freezing (job=${mc0!.job.type}, moved=${movedDist.toFixed(2)})`
    );

    // 0 colonists left behind -> abandoned Echo alert must NOT falsely claim old colony "thrives"
    const soloOrigin = createCleanState('Empty Hollow', 'temperate', 'classic', 'crashlanded');
    const lone = soloOrigin.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    soloOrigin.pawns = [lone];
    const nextAband = startEchoWorldMigration(soloOrigin, 'New Dawn', [lone.id], 'desert');
    assertEqual(
      nextAband.echoColonies?.[0]?.status,
      'abandoned',
      'Migrating all colonists must archive old colony as abandoned'
    );
    assert(
      !nextAband.alerts.some((a) => /thrives/i.test(`${a.title} ${a.message}`)),
      'Abandoned Echo migration alert must NOT falsely claim the old colony thrives'
    );

    // =========================================================================
    // 2. P1 Drafted Colonist LOS Target-Lock Fix
    // =========================================================================
    const losState = createCleanState('Drafted LOS QA', 'temperate', 'classic', 'crashlanded');
    losState.nextEventAt = 99999;
    losState.speed = 1;
    losState.crashPods = [];
    clearTileArea(losState, 8, 10, 30, 24);

    const shooter = losState.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    shooter.x = 16.5;
    shooter.y = 16.5;
    shooter.weapon = 'rifle';
    shooter.drafted = true;
    shooter.draftAttackId = undefined;
    shooter.path = [];
    shooter.attackCooldown = 0;
    shooter.skills.shooting = 12;
    shooter.hp = shooter.maxHp;
    shooter.bleeding = 0;

    // Solid stone wall at x=14 blocking LOS to the closer west raider
    for (let wy = 14; wy <= 18; wy++) {
      losState.tiles[wy][14].structure = { type: 'stone_wall', hp: 340, maxHp: 340 };
    }

    const walledRaider: Pawn = {
      ...createColonist(12.5, 16.5, 1, 'fists', new Set()),
      name: 'Walled Raider',
      faction: 'raider',
      hp: 100,
      maxHp: 100,
      attackCooldown: 100,
      hasArmor: false,
    };
    const openRaider: Pawn = {
      ...createColonist(22.5, 16.5, 1, 'fists', new Set()),
      name: 'Open Raider',
      faction: 'raider',
      hp: 100,
      maxHp: 100,
      attackCooldown: 100,
      hasArmor: false,
    };
    losState.pawns = [shooter, walledRaider, openRaider];
    markGridDirty(losState);
    invalidateColonyIndex();

    assert(
      Math.hypot(walledRaider.x - shooter.x, walledRaider.y - shooter.y) <
        Math.hypot(openRaider.x - shooter.x, openRaider.y - shooter.y),
      'Test setup: walledRaider must be closer than openRaider'
    );
    assert(
      Math.hypot(openRaider.x - shooter.x, openRaider.y - shooter.y) <= WEAPONS.rifle.range,
      'Test setup: openRaider must be within rifle range'
    );
    assertEqual(
      hasLineOfSight(losState, shooter.x, shooter.y, walledRaider.x, walledRaider.y),
      false,
      'Test setup: stone wall must block LOS to walledRaider'
    );
    assertEqual(
      hasLineOfSight(losState, shooter.x, shooter.y, openRaider.x, openRaider.y),
      true,
      'Test setup: clear open LOS to openRaider'
    );

    let targetedOpenRaider = false;
    for (let i = 0; i < 45 && openRaider.hp === openRaider.maxHp && !openRaider.dead; i++) {
      walledRaider.x = 12.5;
      walledRaider.y = 16.5;
      walledRaider.path = [];
      openRaider.x = 22.5;
      openRaider.y = 16.5;
      openRaider.path = [];
      stepSimulation(losState, 0.08);
      if (shooter.job.type === 'attack' && shooter.job.targetId === openRaider.id) {
        targetedOpenRaider = true;
      }
    }
    assert(
      targetedOpenRaider,
      `Drafted colonist must acquire openRaider instead of locking onto walledRaider (job=${shooter.job.type}:${shooter.job.targetId})`
    );
    assert(
      openRaider.hp < openRaider.maxHp || openRaider.dead,
      `Drafted colonist must fire at and damage openRaider (hp=${openRaider.hp}/${openRaider.maxHp})`
    );
    assertEqual(
      walledRaider.hp,
      walledRaider.maxHp,
      'Walled-off raider must take 0 damage through solid stone wall'
    );

    // =========================================================================
    // 3. P1 Reciprocity build_bed 18W Cost & st === 'bed' Structure Parity
    // =========================================================================
    assertEqual(STRUCTURES.bed.cost.wood, 18, 'STRUCTURES.bed.cost.wood must equal 18');

    const rState = createCleanState('Reciprocity Parity', 'temperate', 'classic', 'crashlanded');
    rState.nextEventAt = 99999;
    rState.speed = 1;
    rState.crashPods = [];
    rState.resources.wood = 40;
    clearTileArea(rState, 12, 12, 24, 24);
    for (const row of rState.tiles) {
      for (const t of row) {
        if (t.structure?.type === 'bed') t.structure = null;
      }
    }

    const rCols = rState.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const rescuer = rCols[0];
    const saved = rCols[1];
    rescuer.x = 17.5;
    rescuer.y = 17.5;
    saved.x = 18.5;
    saved.y = 17.5;
    saved.hp = saved.maxHp;
    saved.bleeding = 0;
    saved.downed = false;
    saved.drafted = false;
    saved.awayOnExpeditionId = null;
    saved.roles.builder = true;
    saved.job = { type: 'idle', label: 'Idle' };
    markGridDirty(rState);
    invalidateColonyIndex();

    assertEqual(recordRescueBond(rState, rescuer, saved), true, 'recordRescueBond must succeed');
    const offer = evaluateReciprocityForPawn(rState, saved.id, rescuer.id, 'evt_recip_18w');
    assert(offer !== null, 'evaluateReciprocityForPawn must return a reciprocity offer');
    assertEqual(offer!.kind, 'build_bed', 'Offer kind must be build_bed');
    assertEqual(
      offer!.costWood,
      STRUCTURES.bed.cost.wood,
      'build_bed offer costWood must equal exact STRUCTURES.bed.cost.wood (18)'
    );

    const woodBeforeAccept = rState.resources.wood;
    assertEqual(
      respondToReciprocityOffer(rState, offer!.id, 'accept'),
      true,
      'Accepting build_bed reciprocity offer must succeed'
    );
    assertEqual(
      rState.resources.wood,
      woodBeforeAccept - (STRUCTURES.bed.cost.wood ?? 18),
      'Accepting build_bed must charge exact STRUCTURES.bed.cost.wood (18)'
    );
    const tx = offer!.targetX!;
    const ty = offer!.targetY!;
    assertEqual(
      rState.tiles[ty][tx].blueprint?.structure,
      'bed',
      'Accepted build_bed must place a bed blueprint on target tile'
    );

    // Cancel bed blueprint -> exact wood returned (zero net gain / zero arbitrage)
    assertEqual(
      applyToolAtTile(rState, tx, ty, { category: 'orders', action: 'cancel' }),
      true,
      'Canceling reciprocity bed blueprint must succeed'
    );
    assertEqual(
      rState.resources.wood,
      woodBeforeAccept,
      'Canceling reciprocity bed blueprint must return exact wood with zero net gain'
    );

    // Completing a non-bed structure (wood_wall) on target tile must NOT satisfy build_bed offer
    assertEqual(
      applyToolAtTile(rState, tx, ty, { category: 'build', structure: 'wood_wall' }),
      true,
      'Placing non-bed wood_wall blueprint on target tile must succeed'
    );
    saved.x = tx + 0.5;
    saved.y = ty + 0.5;
    saved.path = [];
    saved.drafted = false;
    saved.job = {
      type: 'build',
      targetX: tx,
      targetY: ty,
      progress: 0,
      progressMax: rState.tiles[ty][tx].blueprint!.workRequired,
      label: 'Building Wall',
    };
    for (let i = 0; i < 60 && !rState.tiles[ty][tx].structure; i++) {
      stepSimulation(rState, 0.25);
    }
    assertEqual(
      rState.tiles[ty][tx].structure?.type,
      'wood_wall',
      'Non-bed blueprint must finish into wood_wall'
    );
    assertEqual(
      offer!.status,
      'accepted',
      'Completing a non-bed structure on target tile must NOT mark build_bed offer completed'
    );
    assert(
      !rState.tiles[ty][tx].structure?.history?.reciprocalForName,
      'Non-bed structure must NOT receive reciprocity bed history'
    );

    return (
      `echoUnfrozen(t=0, aiEval=${mc0!.lastAiEval?.toFixed(2)}, rel=${mutualOpinionAB}/${mutualOpinionBA}, healed, abandAlertOK) | ` +
      `draftedLOS(openHP=${openRaider.hp}/${openRaider.maxHp}, walledHP=${walledRaider.hp}) | ` +
      `recipParity(cost=${STRUCTURES.bed.cost.wood}W, cancelDelta=0, wallIgnored)`
    );
  });
}

// ---------------------------------------------------------------------------
// Suite 35: Section 4 Early Story Prototypes (Jacket on Empty Bed & Off-Beat River Reply)
// ---------------------------------------------------------------------------
function suite35EarlyStoryPrototypes(): string {
  resetStorage();

  return withSeededRandom(3501, () => {
    const clearAllStructures = (s: GameState) => {
      for (const row of s.tiles) {
        for (const t of row) {
          t.structure = null;
          t.blueprint = null;
          t.fire = 0;
        }
      }
      markGridDirty(s);
      invalidateColonyIndex();
    };

    const prepareBedPrototypeState = (seed: number) => {
      const s = createInitialGameState(
        'Bed Jacket Camp',
        'temperate',
        'classic',
        'crashlanded',
        undefined,
        undefined,
        true
      );
      initStoryPrototypes(s, true, seed);
      s.crashPods = [];
      s.nextEventAt = 99999;
      s.speed = 1;
      s.day = 2;
      s.hour = 14;
      s.gameTime = 160;
      clearAllStructures(s);
      clearTileArea(s, 14, 14, 24, 22);

      const cols = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
      assert(cols.length >= 3, 'Prototype camp must have >= 3 living colonists');
      const [explorer, friend, third] = cols;
      for (const c of cols) {
        c.hp = c.maxHp;
        c.bleeding = 0;
        c.downed = false;
        c.drafted = false;
        c.food = 90;
        c.rest = 85;
        c.mood = 75;
        c.awayOnExpeditionId = null;
      }
      explorer.x = 17.5;
      explorer.y = 17.5;
      friend.x = 18.5;
      friend.y = 17.5;
      third.x = 19.5;
      third.y = 17.5;

      // Establish close friendship between explorer and friend
      adjustRelation(s, explorer.id, friend.id, 60, true);

      // Send explorer on an actual expedition (sets both awayOnExpeditionId & activeExpeditions)
      const node = s.worldNodes?.find((n) => n.discovered && !n.resolved) ?? s.worldNodes?.[0];
      if (node) {
        node.discovered = true;
        node.resolved = false;
        const launched = launchExpedition(s, node.id, [explorer.id], () => {});
        assertEqual(launched, true, 'Explorer expedition launch must succeed');
      } else {
        explorer.awayOnExpeditionId = 'exp_proto_bed';
      }
      assert(Boolean(explorer.awayOnExpeditionId), 'Explorer must be away on expedition');

      return { s, explorer, friend, third };
    };

    // =========================================================================
    // 1. Feature-Toggle Isolation
    // =========================================================================
    const sOff = createInitialGameState(
      'Toggle Off Camp',
      'temperate',
      'classic',
      'crashlanded',
      undefined,
      undefined,
      true
    );
    initStoryPrototypes(sOff, false, 42);
    assertEqual(
      sOff.storyPrototypes?.enabled,
      false,
      'initStoryPrototypes(false) must set storyPrototypes.enabled === false'
    );
    sOff.crashPods = [];
    sOff.nextEventAt = 99999;
    sOff.speed = 1;
    sOff.day = 2;
    sOff.hour = 21;
    sOff.gameTime = 160;
    sOff.firstLight!.lampPlaced = true;
    sOff.firstLight!.lampX = 18;
    sOff.firstLight!.lampY = 18;
    clearTileArea(sOff, 15, 15, 22, 20);
    sOff.tiles[16][18].structure = { type: 'bed', hp: 90, maxHp: 90 };
    sOff.tiles[16][20].structure = { type: 'bed', hp: 90, maxHp: 90 };
    markGridDirty(sOff);
    const offCols = sOff.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    adjustRelation(sOff, offCols[0].id, offCols[1].id, 60, true);
    offCols[0].awayOnExpeditionId = 'exp_toggle_off';

    for (let i = 0; i < 20; i++) {
      sOff.gameTime += 0.5;
      stepEarlyPrototypes(sOff, 0.5);
      stepSimulation(sOff, 0.1);
    }
    assert(
      sOff.storyPrototypes?.bedJacket == null,
      'Disabled storyPrototypes must NEVER create bedJacket'
    );
    assert(
      sOff.storyPrototypes?.offBeatSignal == null,
      'Disabled storyPrototypes must NEVER create offBeatSignal'
    );

    // =========================================================================
    // 2. Prototype 1 — Jacket on Empty Bed
    // =========================================================================
    const { s: sBed, explorer, friend, third } = prepareBedPrototypeState(1001);

    // 2a. Never locks last bed (only 1 built bed on entire map)
    sBed.tiles[16][18].structure = {
      type: 'bed',
      hp: 90,
      maxHp: 90,
      claimedBy: explorer.id,
      history: {
        id: uid('hist'),
        builtById: explorer.id,
        builtByName: explorer.name,
        builtDay: 1,
        firstUserId: explorer.id,
        firstUserName: explorer.name,
      },
    };
    markGridDirty(sBed);
    invalidateColonyIndex();

    for (let i = 0; i < 25; i++) {
      sBed.gameTime += 0.5;
      stepEarlyPrototypes(sBed, 0.5);
    }
    assert(
      sBed.storyPrototypes?.bedJacket == null,
      'bedJacket must NOT trigger when only 1 bed exists (never lock the last bed)'
    );

    // 2b. Triggers with >= 2 beds without creating any economic resource item
    sBed.tiles[16][20].structure = { type: 'bed', hp: 90, maxHp: 90 };
    sBed.tiles[18][20].structure = { type: 'table', hp: 90, maxHp: 90 };
    markGridDirty(sBed);
    invalidateColonyIndex();

    const resourcesBeforeJacket = JSON.stringify(sBed.resources);
    const groundItemsBeforeJacket = sBed.groundItems.length;

    for (let i = 0; i < 60 && !sBed.storyPrototypes?.bedJacket; i++) {
      sBed.gameTime += 0.5;
      stepEarlyPrototypes(sBed, 0.5);
    }
    const bj = sBed.storyPrototypes?.bedJacket;
    assert(bj != null, 'bedJacket must trigger with >= 2 beds, away explorer, and close friend');
    assertEqual(bj!.stage, 'on_bed', 'bedJacket must start in on_bed stage');
    assertEqual(bj!.explorerId, explorer.id, 'bedJacket must reference the away explorer');
    assert(
      Boolean(bj!.eventId) && bj!.clothColor.length > 0,
      'bedJacket must persist non-empty eventId and clothColor'
    );
    assertEqual(
      JSON.stringify(sBed.resources),
      resourcesBeforeJacket,
      'bedJacket must NOT create or modify any economic resources'
    );
    assertEqual(
      sBed.groundItems.length,
      groundItemsBeforeJacket,
      'bedJacket must NOT spawn economic ground items'
    );

    // Transition to victim_waiting (non-critical injured/exhausted camp colonist needing a bed)
    const otherBedX = bj!.bedX === 18 ? 20 : 18;
    const otherBedTile = sBed.tiles[16][otherBedX];
    if (otherBedTile?.structure) {
      otherBedTile.structure.claimedBy = friend.id;
    }
    friend.x = otherBedX + 0.5;
    friend.y = 16.5;
    friend.job = { type: 'sleep', targetX: otherBedX, targetY: 16, label: 'Sleeping' };

    third.hp = Math.round(third.maxHp * 0.6);
    third.bleeding = 0;
    third.downed = false;
    third.rest = 16;

    for (let i = 0; i < 80 && sBed.storyPrototypes!.bedJacket!.stage === 'on_bed'; i++) {
      sBed.gameTime += 0.5;
      stepEarlyPrototypes(sBed, 0.5);
    }
    assertEqual(
      sBed.storyPrototypes!.bedJacket!.stage,
      'victim_waiting',
      'bedJacket must advance to victim_waiting when a tired/injured colonist needs a bed'
    );

    const origBjEventId = sBed.storyPrototypes!.bedJacket!.eventId;
    const origBedX = sBed.storyPrototypes!.bedJacket!.bedX;
    const origBedY = sBed.storyPrototypes!.bedJacket!.bedY;
    const origClothColor = sBed.storyPrototypes!.bedJacket!.clothColor;

    // Clone identical JSON snapshot at victim_waiting for Branch A vs Branch B divergence
    const bjSnapshotJson = JSON.stringify(sBed);
    const stateA: GameState = JSON.parse(bjSnapshotJson);
    const stateB: GameState = JSON.parse(bjSnapshotJson);

    // Branch A: yield_to_victim -> transitions to on_chair, sets chairX/chairY, frees bed
    const msgA = resolveBedJacketChoice(stateA, 'yield_to_victim');
    assert(msgA.length > 0, 'resolveBedJacketChoice(yield_to_victim) must return a summary');
    const bjA = stateA.storyPrototypes!.bedJacket!;
    assertEqual(bjA.stage, 'on_chair', 'yield_to_victim must transition bedJacket to on_chair');
    assertEqual(bjA.decision, 'yield_to_victim', 'yield_to_victim must record decision');
    assert(
      typeof bjA.chairX === 'number' && typeof bjA.chairY === 'number',
      `yield_to_victim must record chairX/chairY (got ${bjA.chairX}, ${bjA.chairY})`
    );
    const occA = stateA.pawns.find((p) => p.id === bjA.occupantId);
    assert(
      Boolean(
        occA &&
          occA.job.type === 'sleep' &&
          occA.job.targetX === origBedX &&
          occA.job.targetY === origBedY
      ),
      'yield_to_victim must free the reserved bed and send the waiting colonist to sleep in it'
    );

    // Save/reload preservation mid-event (at on_chair with chairX/chairY set)
    const reloadedMidA: GameState = JSON.parse(JSON.stringify(stateA));
    const reloadedBjA = reloadedMidA.storyPrototypes!.bedJacket!;
    assertEqual(reloadedBjA.eventId, origBjEventId, 'Reloaded bedJacket must preserve eventId');
    assertEqual(reloadedBjA.stage, 'on_chair', 'Reloaded bedJacket must preserve stage');
    assertEqual(reloadedBjA.bedX, origBedX, 'Reloaded bedJacket must preserve bedX');
    assertEqual(reloadedBjA.bedY, origBedY, 'Reloaded bedJacket must preserve bedY');
    assertEqual(reloadedBjA.chairX, bjA.chairX, 'Reloaded bedJacket must preserve chairX');
    assertEqual(reloadedBjA.chairY, bjA.chairY, 'Reloaded bedJacket must preserve chairY');
    assertEqual(reloadedBjA.clothColor, origClothColor, 'Reloaded bedJacket must preserve clothColor');

    // Also verify storage saveGame / loadSaveSlot roundtrip
    reloadedMidA.colonyId = uid('col_proto_bj');
    assertEqual(saveGame(reloadedMidA).ok, true, 'saveGame must succeed mid-bedJacket event');
    const diskReloadedA = loadSaveSlot(reloadedMidA.colonyId!)!;
    assertEqual(
      diskReloadedA.storyPrototypes?.bedJacket?.eventId,
      origBjEventId,
      'Disk save/reload must preserve bedJacket eventId'
    );
    assertEqual(
      diskReloadedA.storyPrototypes?.bedJacket?.chairX,
      bjA.chairX,
      'Disk save/reload must preserve bedJacket chairX'
    );

    // Return explorer on Branch A
    const expA = reloadedMidA.pawns.find((p) => p.id === explorer.id)!;
    expA.awayOnExpeditionId = null;
    reloadedMidA.activeExpeditions = [];
    for (let i = 0; i < 40 && reloadedMidA.storyPrototypes!.bedJacket!.stage !== 'resolved'; i++) {
      reloadedMidA.gameTime += 0.5;
      stepEarlyPrototypes(reloadedMidA, 0.5);
    }
    assertEqual(
      reloadedMidA.storyPrototypes!.bedJacket!.stage,
      'resolved',
      'Explorer return on Branch A must resolve bedJacket'
    );
    assertEqual(
      reloadedMidA.storyPrototypes!.bedJacket!.eventId,
      origBjEventId,
      'Resolved Branch A must preserve persistent eventId'
    );
    const outcomeA = reloadedMidA.storyPrototypes!.bedJacket!.outcome ?? '';
    assert(outcomeA.length > 0, 'Branch A return reaction must populate honest outcome');

    // Branch B: keep_reserved -> keeps on_bed, distinct outcome & mood/relationship delta on return
    const msgB = resolveBedJacketChoice(stateB, 'keep_reserved');
    assert(msgB.length > 0, 'resolveBedJacketChoice(keep_reserved) must return a summary');
    const bjB = stateB.storyPrototypes!.bedJacket!;
    assertEqual(bjB.stage, 'on_bed', 'keep_reserved must keep bedJacket in on_bed stage');
    assertEqual(bjB.decision, 'keep_reserved', 'keep_reserved must record decision');

    const expB = stateB.pawns.find((p) => p.id === explorer.id)!;
    expB.awayOnExpeditionId = null;
    stateB.activeExpeditions = [];
    for (let i = 0; i < 40 && stateB.storyPrototypes!.bedJacket!.stage !== 'resolved'; i++) {
      stateB.gameTime += 0.5;
      stepEarlyPrototypes(stateB, 0.5);
    }
    assertEqual(
      stateB.storyPrototypes!.bedJacket!.stage,
      'resolved',
      'Explorer return on Branch B must resolve bedJacket'
    );
    assertEqual(
      stateB.storyPrototypes!.bedJacket!.eventId,
      origBjEventId,
      'Resolved Branch B must preserve persistent eventId'
    );
    const outcomeB = stateB.storyPrototypes!.bedJacket!.outcome ?? '';
    assert(outcomeB.length > 0, 'Branch B return reaction must populate outcome');
    assert(
      outcomeA !== outcomeB,
      `Branch A and Branch B must diverge with distinct outcomes (A="${outcomeA}", B="${outcomeB}")`
    );

    const relA = getRelation(reloadedMidA, explorer.id, third.id).opinion;
    const relB = getRelation(stateB, explorer.id, third.id).opinion;
    const relFriendA = getRelation(reloadedMidA, explorer.id, bjA.placedById).opinion;
    const relFriendB = getRelation(stateB, explorer.id, bjB.placedById).opinion;
    const thoughtsSigA = JSON.stringify(expA.thoughts.map((t) => `${t.id}:${t.moodDelta}`));
    const thoughtsSigB = JSON.stringify(expB.thoughts.map((t) => `${t.id}:${t.moodDelta}`));
    assert(
      relA !== relB || relFriendA !== relFriendB || thoughtsSigA !== thoughtsSigB,
      'Branch A and Branch B must produce distinct mood/relationship deltas on return'
    );

    // =========================================================================
    // 3. Prototype 2 — Off-Beat River Reply
    // =========================================================================
    const sSig = createInitialGameState(
      'Lantern Bend',
      'temperate',
      'classic',
      'crashlanded',
      undefined,
      undefined,
      true
    );
    initStoryPrototypes(sSig, true, 2026);
    sSig.crashPods = [];
    sSig.nextEventAt = 99999;
    sSig.speed = 1;
    sSig.day = 2;
    sSig.hour = 21;
    sSig.gameTime = 160;
    sSig.firstLight!.lampPlaced = false;

    // 3a. Requires lantern: does NOT trigger when lampPlaced === false
    for (let i = 0; i < 25; i++) {
      sSig.gameTime += 0.5;
      stepEarlyPrototypes(sSig, 0.5);
    }
    assert(
      sSig.storyPrototypes?.offBeatSignal == null,
      'offBeatSignal must NOT trigger when firstLight.lampPlaced is false'
    );

    // 3b. Triggers at night with lampPlaced === true & persists source across reload
    sSig.firstLight!.lampPlaced = true;
    sSig.firstLight!.lampX = 18;
    sSig.firstLight!.lampY = 18;
    for (let i = 0; i < 60 && !sSig.storyPrototypes?.offBeatSignal; i++) {
      sSig.gameTime += 0.5;
      stepEarlyPrototypes(sSig, 0.5);
    }
    const sig = sSig.storyPrototypes?.offBeatSignal;
    assert(sig != null, 'offBeatSignal must trigger at night (hour=21) once lantern is placed');
    assertEqual(sig!.stage, 'heard', 'offBeatSignal must start in heard stage');
    assert(
      sig!.source === 'lost_traveler' || sig!.source === 'metal_wreckage',
      `offBeatSignal must commit to concrete source (got ${sig!.source})`
    );
    assert(
      Number.isFinite(sig!.sourceX) && Number.isFinite(sig!.sourceY),
      'offBeatSignal must commit to concrete (sourceX, sourceY)'
    );
    const origSource = sig!.source;
    const origSourceX = sig!.sourceX;
    const origSourceY = sig!.sourceY;
    const origSigEventId = sig!.eventId;
    assert(Boolean(origSigEventId), 'offBeatSignal must persist non-empty eventId');

    // Serialize/reload and step -> source, sourceX, sourceY, eventId NEVER change
    sSig.colonyId = uid('col_proto_sig');
    assertEqual(saveGame(sSig).ok, true, 'saveGame must succeed with active offBeatSignal');
    const sigReloaded = loadSaveSlot(sSig.colonyId!)!;
    for (let i = 0; i < 5; i++) {
      sigReloaded.gameTime += 0.5;
      stepEarlyPrototypes(sigReloaded, 0.5);
    }
    const sigAfterReload = sigReloaded.storyPrototypes!.offBeatSignal!;
    assertEqual(sigAfterReload.source, origSource, 'offBeatSignal.source must NEVER change after reload');
    assertEqual(sigAfterReload.sourceX, origSourceX, 'offBeatSignal.sourceX must NEVER change after reload');
    assertEqual(sigAfterReload.sourceY, origSourceY, 'offBeatSignal.sourceY must NEVER change after reload');
    assertEqual(sigAfterReload.eventId, origSigEventId, 'offBeatSignal.eventId must NEVER change after reload');

    // 3c. Talin recognition when Talin is recruited in camp
    const sTalin = createInitialGameState(
      'Talin Watch',
      'temperate',
      'classic',
      'crashlanded',
      undefined,
      undefined,
      true
    );
    initStoryPrototypes(sTalin, true, 3030);
    sTalin.crashPods = [];
    sTalin.nextEventAt = 99999;
    sTalin.speed = 1;
    sTalin.day = 2;
    sTalin.hour = 21;
    sTalin.gameTime = 160;
    sTalin.firstLight!.lampPlaced = true;
    sTalin.firstLight!.lampX = 18;
    sTalin.firstLight!.lampY = 18;
    const talin = createColonist(18.5, 18.5, 2, 'knife', new Set());
    talin.name = 'Talin';
    talin.faction = 'colony';
    sTalin.pawns.push(talin);

    for (let i = 0; i < 60 && !sTalin.storyPrototypes?.offBeatSignal; i++) {
      sTalin.gameTime += 0.5;
      stepEarlyPrototypes(sTalin, 0.5);
    }
    assert(sTalin.storyPrototypes?.offBeatSignal != null, 'Talin camp must trigger offBeatSignal');
    assertEqual(
      sTalin.storyPrototypes!.offBeatSignal!.recognizedByName,
      'Talin',
      'When Talin is recruited in camp, offBeatSignal.recognizedByName must be Talin'
    );

    // 3d. 3 divergent choices from identical save at heard stage
    const sigSnapJson = JSON.stringify(sSig);
    const sigA: GameState = JSON.parse(sigSnapJson);
    const sigB: GameState = JSON.parse(sigSnapJson);
    const sigC: GameState = JSON.parse(sigSnapJson);

    // Branch A: send_scout -> scouting, spends real scout energy/time, resolves after scoutReturnsAt
    const scoutA = sigA.pawns.find((p) => p.faction === 'colony' && !p.dead && !p.downed)!;
    scoutA.rest = 90;
    const restBeforeScout = scoutA.rest;
    const msgSigA = resolveOffBeatSignalChoice(sigA, 'send_scout', scoutA.id);
    assert(msgSigA.length > 0, 'resolveOffBeatSignalChoice(send_scout) must return a summary');
    const stSigA = sigA.storyPrototypes!.offBeatSignal!;
    assertEqual(stSigA.stage, 'scouting', 'send_scout must transition stage to scouting');
    assertEqual(stSigA.decision, 'send_scout', 'send_scout must record decision');
    assertEqual(stSigA.scoutId, scoutA.id, 'send_scout must record scoutId');
    assert(
      typeof stSigA.scoutReturnsAt === 'number' && stSigA.scoutReturnsAt > sigA.gameTime,
      `send_scout must set future scoutReturnsAt (got ${stSigA.scoutReturnsAt} vs gameTime ${sigA.gameTime})`
    );
    sigA.gameTime = stSigA.scoutReturnsAt! + 1;
    stepEarlyPrototypes(sigA, 0.5);
    assertEqual(stSigA.stage, 'resolved', 'send_scout must resolve after scoutReturnsAt');
    assertEqual(stSigA.source, origSource, 'Resolved scout outcome must keep original source');
    assert(Boolean(stSigA.outcome), 'Resolved scout must record concrete outcome');
    assert(
      scoutA.rest < restBeforeScout,
      `send_scout must spend real scout energy/rest (before=${restBeforeScout}, after=${scoutA.rest})`
    );

    // Branch B: watch_dawn -> watching_dawn, resolves when morning (hour >= 6) arrives
    const msgSigB = resolveOffBeatSignalChoice(sigB, 'watch_dawn');
    assert(msgSigB.length > 0, 'resolveOffBeatSignalChoice(watch_dawn) must return a summary');
    const stSigB = sigB.storyPrototypes!.offBeatSignal!;
    assertEqual(stSigB.stage, 'watching_dawn', 'watch_dawn must transition stage to watching_dawn');
    assertEqual(stSigB.decision, 'watch_dawn', 'watch_dawn must record decision');
    sigB.hour = 22;
    sigB.gameTime += 1;
    stepEarlyPrototypes(sigB, 0.5);
    assertEqual(
      stSigB.stage,
      'watching_dawn',
      'watch_dawn must stay watching_dawn during the night before dawn'
    );
    sigB.day += 1;
    sigB.hour = 6.5;
    sigB.gameTime += 10;
    stepEarlyPrototypes(sigB, 0.5);
    assertEqual(stSigB.stage, 'resolved', 'watch_dawn must resolve once morning (hour >= 6) arrives');
    assertEqual(stSigB.source, origSource, 'Resolved dawn watch must keep original source');
    assert(Boolean(stSigB.outcome), 'Resolved dawn watch must record concrete observation');

    // Branch C: shutter_lantern -> shuttered cleanly without phantom rewards
    const resBeforeShutter = JSON.stringify(sigC.resources);
    const msgSigC = resolveOffBeatSignalChoice(sigC, 'shutter_lantern');
    assert(msgSigC.length > 0, 'resolveOffBeatSignalChoice(shutter_lantern) must return a summary');
    const stSigC = sigC.storyPrototypes!.offBeatSignal!;
    assertEqual(stSigC.stage, 'shuttered', 'shutter_lantern must transition stage to shuttered');
    assertEqual(stSigC.decision, 'shutter_lantern', 'shutter_lantern must record decision');
    assertEqual(
      JSON.stringify(sigC.resources),
      resBeforeShutter,
      'shutter_lantern must NOT award any phantom resources'
    );

    // =========================================================================
    // 4. Story Director Safety Priority (Active Raid & Critical Bleeding Deferral)
    // =========================================================================
    const { s: sCrisis, friend: crisisFriend } = prepareBedPrototypeState(4040);
    sCrisis.tiles[16][18].structure = { type: 'bed', hp: 90, maxHp: 90 };
    sCrisis.tiles[16][20].structure = { type: 'bed', hp: 90, maxHp: 90 };
    sCrisis.firstLight!.lampPlaced = true;
    sCrisis.firstLight!.lampX = 18;
    sCrisis.firstLight!.lampY = 18;
    sCrisis.hour = 21;
    markGridDirty(sCrisis);
    invalidateColonyIndex();

    assertEqual(
      hasUrgentColonyCrisis(sCrisis),
      false,
      'Peaceful healthy colony must report hasUrgentColonyCrisis === false'
    );

    // Active raid defers both casual prototypes
    const crisisRaider: Pawn = {
      ...createColonist(5.5, 5.5, 1, 'knife', new Set()),
      name: 'Crisis Raider',
      faction: 'raider',
      hp: 100,
      maxHp: 100,
      dead: false,
      downed: false,
    };
    sCrisis.pawns.push(crisisRaider);
    assertEqual(
      hasUrgentColonyCrisis(sCrisis),
      true,
      'Active hostile raider must set hasUrgentColonyCrisis === true'
    );
    for (let i = 0; i < 25; i++) {
      sCrisis.gameTime += 0.5;
      stepEarlyPrototypes(sCrisis, 0.5);
    }
    assert(
      sCrisis.storyPrototypes?.bedJacket == null && sCrisis.storyPrototypes?.offBeatSignal == null,
      'Active raid must defer casual prototype triggers'
    );

    // Remove raider, trigger critical bleeding -> still defers casual prototypes
    sCrisis.pawns = sCrisis.pawns.filter((p) => p.id !== crisisRaider.id);
    crisisFriend.hp = 18;
    crisisFriend.bleeding = 2.2;
    crisisFriend.downed = true;
    assertEqual(
      hasUrgentColonyCrisis(sCrisis),
      true,
      'Critical bleeding colonist must set hasUrgentColonyCrisis === true'
    );
    for (let i = 0; i < 25; i++) {
      sCrisis.gameTime += 0.5;
      stepEarlyPrototypes(sCrisis, 0.5);
    }
    assert(
      sCrisis.storyPrototypes?.bedJacket == null && sCrisis.storyPrototypes?.offBeatSignal == null,
      'Critical bleeding must defer casual prototype triggers'
    );

    return (
      `toggleOff=clean | bedJacket(1bed=blocked, 2bed=0res, yield->on_chair vs keep->on_bed, reloadOK) | ` +
      `offBeat(noLamp=blocked, src=${origSource}@${origSourceX},${origSourceY}, talin=OK, 3-branch) | ` +
      `crisisDefer(raid+bleed)`
    );
  });
}

// ===========================================================================
// SUITE 36: Raid Balance, Off-Map Attribution, Parley Count Sync & Copy Polish
// ===========================================================================
function suite36RaidBalanceOffMapAttributionAndCopyPolish(): string {
  return withSeededRandom(3601, () => {
    // -----------------------------------------------------------------------
    // 1. Off-map colonist does NOT receive "survived the attack" / Colony Defense
    //    credit when a raid at camp finishes, while at-camp defenders DO.
    // -----------------------------------------------------------------------
    const sAttr = createCleanState('Attr Watch', 'temperate', 'classic', 'crashlanded');
    sAttr.nextEventAt = 99999;
    clearTileArea(sAttr, 0, 0, sAttr.width - 1, sAttr.height - 1);
    const colsAttr = sAttr.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    assert(colsAttr.length >= 3, 'Suite 36 requires at least 3 starting colonists');

    const [defenderA, defenderB, awayScout] = colsAttr;
    defenderA.x = 12.5;
    defenderA.y = 14.5;
    defenderA.drafted = true;
    defenderA.attackCooldown = 100;
    defenderA.memories = [];

    defenderB.x = 13.5;
    defenderB.y = 15.5;
    defenderB.drafted = true;
    defenderB.attackCooldown = 100;
    defenderB.memories = [];

    awayScout.awayOnExpeditionId = 'first_light_scout';
    awayScout.drafted = false;
    awayScout.memories = [];
    awayScout.thoughts = [];

    const loneRaider: Pawn = {
      ...createColonist(20.5, 14.5, 1, 'fists', new Set()),
      name: 'Rask',
      faction: 'raider',
      attackCooldown: 100,
      hasArmor: false,
    };
    sAttr.pawns.push(loneRaider);

    sAttr.projectiles.push({
      id: 'shot_suite36_attr',
      x: loneRaider.x - 0.5,
      prevX: loneRaider.x - 0.5,
      y: loneRaider.y,
      prevY: loneRaider.y,
      vx: 24,
      vy: 0,
      life: 1,
      targetX: loneRaider.x,
      targetY: loneRaider.y,
      sourceFaction: 'colony',
      sourceId: defenderA.id,
      color: '#fff',
      damage: 180,
    });
    withRandomSequence([0.85], () => {
      stepSimulation(sAttr, 0.04);
    });

    assertEqual(loneRaider.dead, true, 'Camp raider must be defeated to trigger finishDefense');
    assert(
      (defenderA.memories ?? []).some((m) => m.kind === 'raid_survived'),
      'At-camp shooter defender must receive raid_survived memory'
    );
    assert(
      (defenderB.memories ?? []).some(
        (m) => m.kind === 'raid_survived' && m.summary.includes('survived the attack')
      ),
      'At-camp fellow defender must receive "survived the attack" memory'
    );
    assert(
      !(awayScout.memories ?? []).some(
        (m) => m.kind === 'raid_survived' || m.summary.includes('survived the attack')
      ),
      'Off-map colonist (awayOnExpeditionId set) must NOT receive raid_survived or "survived the attack" memory'
    );
    assert(
      !(awayScout.thoughts ?? []).some((t) => t.id === 'raid_won'),
      'Off-map colonist must NOT receive raid_won thought'
    );
    const momentsAttr = extractRealStoryMoments(sAttr);
    const defenseMomentsForAway = momentsAttr.filter(
      (m) =>
        m.tags.includes('raid_survived') &&
        (m.actorIds.includes(awayScout.id) || m.detail.includes(`${awayScout.name} survived the attack`))
    );
    assertEqual(
      defenseMomentsForAway.length,
      0,
      'Off-map colonist must NOT appear in Chronicle raid_survived / defense moments'
    );

    // -----------------------------------------------------------------------
    // 2. Day 5 starter camp raid balance & Parley raiderCount exact sync
    // -----------------------------------------------------------------------
    const sDay5 = createCleanState('Day5 Starter', 'temperate', 'classic', 'crashlanded');
    sDay5.day = 5;
    sDay5.nextEventAt = 99999;
    sDay5.shipLaunch.active = false;
    sDay5.resources.silver = 250;
    sDay5.pendingRaidNegotiation = null;
    clearTileArea(sDay5, 0, 0, sDay5.width - 1, sDay5.height - 1);

    // 2 colonists at camp + 1 away scouting -> 2 living camp colonists, 0 turrets
    const day5Cols = sDay5.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    day5Cols[0].x = 18.5;
    day5Cols[0].y = 18.5;
    day5Cols[1].x = 19.5;
    day5Cols[1].y = 18.5;
    for (let i = 2; i < day5Cols.length; i++) {
      day5Cols[i].awayOnExpeditionId = 'first_light_scout';
    }

    triggerStorytellerEvent(sDay5, 'raid');
    const day5Hostiles = sDay5.pawns.filter(
      (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed
    );
    assert(
      day5Hostiles.length >= 1 && day5Hostiles.length <= 3,
      `Day 5 starter camp (2 camp colonists, 0 turrets) must spawn <= 3 raiders (got ${day5Hostiles.length})`
    );
    const day5Automatons = day5Hostiles.filter(
      (p) =>
        p.trait === 'Automaton' ||
        p.name === 'Drift Strider' ||
        p.factionId === 'mechanoid_hive'
    );
    assertEqual(
      day5Automatons.length,
      0,
      'Day 5 starter camp must spawn 0 Automatons'
    );
    assert(
      !(sDay5.alerts[0]?.title ?? '').includes('Automaton'),
      'Day 5 starter raid alert must NOT say Automaton'
    );
    assert(
      sDay5.pendingRaidNegotiation != null,
      'Day 5 raid with >= 45 silver must create pendingRaidNegotiation'
    );
    assertEqual(
      sDay5.pendingRaidNegotiation!.raiderCount,
      day5Hostiles.length,
      'Day 5 pendingRaidNegotiation.raiderCount must equal exact living hostiles count'
    );

    // Day 8+ late-game check: Automaton spawns AND Parley raiderCount matches total living hostiles (incl. Automaton)
    const sDay8 = createCleanState('Day8 Late', 'temperate', 'classic', 'crashlanded');
    sDay8.day = 8;
    sDay8.nextEventAt = 99999;
    sDay8.shipLaunch.active = false;
    sDay8.resources.silver = 300;
    sDay8.pendingRaidNegotiation = null;
    clearTileArea(sDay8, 0, 0, sDay8.width - 1, sDay8.height - 1);
    for (const c of sDay8.pawns) {
      if (c.faction === 'colony') {
        c.x = 18.5;
        c.y = 18.5;
      }
    }
    triggerStorytellerEvent(sDay8, 'raid');
    const day8Hostiles = sDay8.pawns.filter(
      (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed
    );
    const day8Automatons = day8Hostiles.filter(
      (p) => p.trait === 'Automaton' || p.name === 'Drift Strider'
    );
    assertEqual(day8Automatons.length, 1, 'Day 8 raid must include 1 Automaton (Drift Strider)');
    assert(sDay8.pendingRaidNegotiation != null, 'Day 8 raid with >= 45 silver must create pendingRaidNegotiation');
    assertEqual(
      sDay8.pendingRaidNegotiation!.raiderCount,
      day8Hostiles.length,
      'Day 8 pendingRaidNegotiation.raiderCount must include Automaton and match exact living hostiles count'
    );

    // -----------------------------------------------------------------------
    // 3. Post-Raid Proposal quote starts with an uppercase letter ("Our medic...")
    // -----------------------------------------------------------------------
    const sProp = createCleanState('Medic Quote', 'temperate', 'classic', 'crashlanded');
    sProp.nextEventAt = 99999;
    sProp.postRaidProposal = null;
    clearTileArea(sProp, 0, 0, sProp.width - 1, sProp.height - 1);
    const propCols = sProp.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const propShooter = propCols[0];
    const propMedic = propCols[1];
    propShooter.x = 12.5;
    propShooter.y = 16.5;
    propShooter.hp = propShooter.maxHp;
    propShooter.bleeding = 0;
    propShooter.roles.doctor = false;
    propShooter.drafted = true;
    propShooter.attackCooldown = 100;

    propMedic.x = 13.5;
    propMedic.y = 17.5;
    propMedic.roles.doctor = true;
    propMedic.hp = 45;
    propMedic.maxHp = 100;
    propMedic.bleeding = 1.2;
    propMedic.drafted = true;
    propMedic.attackCooldown = 100;

    for (let i = 2; i < propCols.length; i++) {
      propCols[i].hp = propCols[i].maxHp;
      propCols[i].bleeding = 0;
      propCols[i].roles.doctor = false;
    }

    const propRaider: Pawn = {
      ...createColonist(21.5, 16.5, 1, 'fists', new Set()),
      name: 'Korr',
      faction: 'raider',
      attackCooldown: 100,
      hasArmor: false,
    };
    sProp.pawns.push(propRaider);
    sProp.projectiles.push({
      id: 'shot_suite36_prop',
      x: propRaider.x - 0.5,
      prevX: propRaider.x - 0.5,
      y: propRaider.y,
      prevY: propRaider.y,
      vx: 24,
      vy: 0,
      life: 1,
      targetX: propRaider.x,
      targetY: propRaider.y,
      sourceFaction: 'colony',
      sourceId: propShooter.id,
      color: '#fff',
      damage: 180,
    });
    withRandomSequence([0.85], () => {
      stepSimulation(sProp, 0.04);
    });

    assert(sProp.postRaidProposal != null, 'Defeating raid with wounded medic must create postRaidProposal');
    assertEqual(
      sProp.postRaidProposal!.issueKind,
      'injured_medic',
      'Post-raid proposal with no damaged structures and wounded medic must be injured_medic'
    );
    const quoteMatch = sProp.postRaidProposal!.issueSummary.match(/:\s*"(.+)"$/);
    assert(quoteMatch != null && quoteMatch[1].length > 0, 'Post-raid issueSummary must contain quoted speech');
    const quoteText = quoteMatch![1];
    assert(
      /^[A-Z]/.test(quoteText),
      `Post-raid proposal quote must start with an uppercase letter (got "${quoteText}")`
    );
    assert(
      quoteText.startsWith('Our medic '),
      `Wounded medic post-raid proposal quote must start with "Our medic " (got "${quoteText}")`
    );

    // -----------------------------------------------------------------------
    // 4. First Light Sora Beat 4 text has no "))" or " ." typo
    // -----------------------------------------------------------------------
    const sFL = createInitialGameState(
      'First Light Copy',
      'temperate',
      'classic',
      'crashlanded',
      undefined,
      undefined,
      true
    );
    sFL.nextEventAt = 99999;
    const fl = sFL.firstLight!;
    assert(fl && fl.enabled, 'First Light state must be enabled');
    // Advance cleanly into Beat 4 (stranger_choice) and trigger Sora's helpful deed
    fl.stage = 'signal_reply';
    fl.signalTriggeredAt = sFL.gameTime - 30;
    stepFirstLight(sFL, 0.5);
    assertEqual(fl.stage, 'stranger_choice', 'First Light must enter stranger_choice stage');
    // Let Sora arrive / time-complete the helpful deed
    sFL.gameTime += 50;
    stepFirstLight(sFL, 0.5);
    assertEqual(fl.strangerHelpfulDeedDone, true, 'Sora must perform helpful deed in Beat 4');
    const deedLabel = fl.strangerHelpfulDeedLabel ?? '';
    assert(deedLabel.length > 0, 'strangerHelpfulDeedLabel must be populated');
    assert(
      !deedLabel.includes('(') && !deedLabel.includes(')'),
      `strangerHelpfulDeedLabel must not contain nested parentheses (got "${deedLabel}")`
    );
    const renderedBeat4 = `${fl.strangerName ?? 'Sora'} (${deedLabel.toLowerCase()}) — searching for ${fl.missingFriendName ?? 'Talin'}.`;
    assert(
      !renderedBeat4.includes('))'),
      `First Light Beat 4 text must not contain double closing paren "))" (got "${renderedBeat4}")`
    );
    assert(
      !renderedBeat4.includes(' .'),
      `First Light Beat 4 text must not contain stray space before period " ." (got "${renderedBeat4}")`
    );

    return (
      `offMapAttr=clean | day5(raiders=${day5Hostiles.length}, mechs=0, parley=${sDay5.pendingRaidNegotiation!.raiderCount}) | ` +
      `day8(raiders=${day8Hostiles.length}, mechs=${day8Automatons.length}, parley=${sDay8.pendingRaidNegotiation!.raiderCount}) | ` +
      `quote="${quoteText.slice(0, 24)}..." | beat4=clean`
    );
  });
}

// ---------------------------------------------------------------------------
// Suite 37: iPhone AudioSession / Click Unlock / Repair Chime & Large-Room / Rock Shelter Detection
// ---------------------------------------------------------------------------
async function suite37IphoneAudioAndLargeRoomShelterDetection(): Promise<string> {
  // 1. Natural rock & steel_ore walls enclose a mountain-base room
  const sRock = createCleanState('Mountain Base', 'temperate', 'classic', 'crashlanded');
  clearTileArea(sRock, 6, 6, 15, 15);
  for (let x = 8; x <= 12; x++) {
    sRock.tiles[8][x].natural = x % 2 === 0 ? 'rock' : 'steel_ore';
    sRock.tiles[8][x].naturalHp = 220;
    sRock.tiles[12][x].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
  }
  for (let y = 9; y <= 11; y++) {
    sRock.tiles[y][8].natural = 'rock';
    sRock.tiles[y][8].naturalHp = 220;
    sRock.tiles[y][12].natural = 'steel_ore';
    sRock.tiles[y][12].naturalHp = 220;
  }
  sRock.tiles[12][10].structure = { type: 'door', hp: 110, maxHp: 110 };
  sRock.tiles[10][10].structure = { type: 'bed', hp: 90, maxHp: 90 };
  markGridDirty(sRock);
  const rockStatus = getShelterStatus(sRock);
  assertEqual(rockStatus.beds, 1, 'Mountain base should have 1 built bed');
  assertEqual(rockStatus.shelteredBeds, 1, 'Natural rock and steel_ore perimeter must enclose room');
  assertEqual(rockStatus.exposedBeds, 0, 'Rock-enclosed bed must not be reported as exposed');

  // 2. Large compound (>140 tiles: 14x14 = 196 interior tiles) + tight 1x1 bed alcove both count as sheltered
  const sCompound = createCleanState('Iron Mesa', 'temperate', 'classic', 'crashlanded');
  clearTileArea(sCompound, 3, 3, 28, 24);
  // 14x14 interior (x=6..19, y=6..19 = 196 tiles), perimeter at x=5..20, y=5..20
  for (let x = 5; x <= 20; x++) {
    sCompound.tiles[5][x].structure = { type: 'stone_wall', hp: 220, maxHp: 220 };
    sCompound.tiles[20][x].structure = { type: 'stone_wall', hp: 220, maxHp: 220 };
  }
  for (let y = 6; y <= 19; y++) {
    sCompound.tiles[y][5].structure = { type: 'stone_wall', hp: 220, maxHp: 220 };
    sCompound.tiles[y][20].structure = { type: 'stone_wall', hp: 220, maxHp: 220 };
  }
  sCompound.tiles[20][12].structure = { type: 'door', hp: 110, maxHp: 110 };
  for (let i = 0; i < 7; i++) {
    sCompound.tiles[8][7 + i * 2].structure = { type: 'bed', hp: 90, maxHp: 90 };
  }
  // Tight 1-tile alcove at (24, 10) enclosed by 3 walls + 1 door
  sCompound.tiles[9][24].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
  sCompound.tiles[10][23].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
  sCompound.tiles[10][25].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
  sCompound.tiles[11][24].structure = { type: 'door', hp: 110, maxHp: 110 };
  sCompound.tiles[10][24].structure = { type: 'bed', hp: 90, maxHp: 90 };
  markGridDirty(sCompound);
  const compoundStatus = getShelterStatus(sCompound);
  assertEqual(compoundStatus.beds, 8, 'Iron Mesa compound should have 8 built beds');
  assertEqual(
    compoundStatus.shelteredBeds,
    8,
    'All 8 beds (7 in 196-tile compound + 1 in 1x1 alcove) must count as sheltered'
  );
  assertEqual(compoundStatus.exposedBeds, 0, 'No beds should be exposed in enclosed compound + alcove');
  assertEqual(compoundStatus.exposedBedCoords.length, 0, 'exposedBedCoords should be empty');

  // 3. Exact reporting: 6 indoor beds, 2 outdoor beds, 1 bed blueprint
  const sMixed = createCleanState('Mixed Shelter', 'temperate', 'classic', 'crashlanded');
  const usedMixedNames = new Set(sMixed.pawns.map((p) => p.name));
  while (sMixed.pawns.filter((p) => p.faction === 'colony' && !p.dead).length < 8) {
    const idx = sMixed.pawns.length;
    sMixed.pawns.push(createColonist(12.5, 12.5, idx, 'fists', usedMixedNames));
  }
  clearTileArea(sMixed, 4, 4, 24, 20);
  // Enclosed 8x4 interior room (x=7..14, y=7..10)
  for (let x = 6; x <= 15; x++) {
    sMixed.tiles[6][x].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
    sMixed.tiles[11][x].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
  }
  for (let y = 7; y <= 10; y++) {
    sMixed.tiles[y][6].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
    sMixed.tiles[y][15].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
  }
  sMixed.tiles[11][10].structure = { type: 'door', hp: 110, maxHp: 110 };
  for (let i = 0; i < 6; i++) {
    sMixed.tiles[8][7 + i].structure = { type: 'bed', hp: 90, maxHp: 90 };
  }
  // 2 outdoor beds + 1 bed blueprint
  sMixed.tiles[15][8].structure = { type: 'bed', hp: 90, maxHp: 90 };
  sMixed.tiles[15][10].structure = { type: 'med_bed', hp: 100, maxHp: 100 };
  sMixed.tiles[15][12].blueprint = { structure: 'bed', progress: 0, workRequired: 3.5 };
  markGridDirty(sMixed);

  const mixedStatus = getShelterStatus(sMixed);
  assertEqual(mixedStatus.beds, 8, 'Mixed shelter should report 8 total built beds');
  assertEqual(mixedStatus.shelteredBeds, 6, 'Mixed shelter should report 6 sheltered beds');
  assertEqual(mixedStatus.exposedBeds, 2, 'Mixed shelter should report 2 exposed beds');
  assertEqual(mixedStatus.exposedBedCoords.length, 2, 'exposedBedCoords should contain 2 coordinates');
  assertEqual(mixedStatus.blueprintBeds, 1, 'Mixed shelter should report 1 bed blueprint');
  const exposedSet = new Set(mixedStatus.exposedBedCoords.map((c) => `${c.x},${c.y}`));
  assert(exposedSet.has('8,15') && exposedSet.has('10,15'), 'exposedBedCoords must match exact outdoor beds');

  const mixedMilestone = getCurrentMilestone(sMixed);
  assertEqual(mixedMilestone.step, 1, 'Milestone stays at Step 1 while only 6/8 beds are sheltered');
  assertEqual(mixedMilestone.done, 6, 'Milestone done should be 6 sheltered beds');
  assertEqual(mixedMilestone.total, 8, 'Milestone total should be 8 needed beds');
  assert(
    mixedMilestone.tip.includes('2 built beds are still outdoors'),
    `Milestone tip should explain exposed beds (got "${mixedMilestone.tip}")`
  );
  assert(
    (mixedMilestone.subStatus ?? '').includes('Built 8 (6/8 sheltered, 2 exposed, +1 building)'),
    `Milestone subStatus should summarize built/sheltered/exposed/building (got "${mixedMilestone.subStatus}")`
  );

  // 4. SoundManager iOS AudioSession, click unlock listener, and deferred repairAudio('signal') chime
  const savedGlobals = new Map<string, PropertyDescriptor | undefined>();
  const mockAudioSession = { type: 'ambient' };
  const contexts: MockAudioCtx[] = [];
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  let nextTimerId = 1;

  class MockParam {
    value = 1;
    cancelScheduledValues() {}
    setValueAtTime(v: number) { this.value = v; }
    setTargetAtTime(v: number) { this.value = v; }
    linearRampToValueAtTime(v: number) { this.value = v; }
    exponentialRampToValueAtTime(v: number) { this.value = v; }
  }
  class MockNode {
    gain = new MockParam();
    frequency = new MockParam();
    Q = new MockParam();
    playbackRate = new MockParam();
    threshold = new MockParam();
    knee = new MockParam();
    ratio = new MockParam();
    attack = new MockParam();
    release = new MockParam();
    started = false;
    loop = false;
    connect(dest: MockNode) { return dest; }
    disconnect() {}
    start() { this.started = true; }
    stop() {}
  }
  class MockAudioCtx {
    state: 'suspended' | 'running' | 'closed' = 'suspended';
    currentTime = 0;
    sampleRate = 8000;
    destination = new MockNode();
    tones: MockNode[] = [];
    deferResume = false;
    releaseResume: Array<() => void> = [];
    onstatechange?: () => void;
    constructor() { contexts.push(this); }
    createGain() { return new MockNode(); }
    createDynamicsCompressor() { return new MockNode(); }
    createBiquadFilter() { return new MockNode(); }
    createBuffer(_ch: number, n: number) { return { getChannelData: () => new Float32Array(n) }; }
    createBufferSource() { return new MockNode(); }
    createOscillator() { const o = new MockNode(); this.tones.push(o); return o; }
    async close() { this.state = 'closed'; }
    async suspend() { this.state = 'suspended'; }
    async resume() {
      if (this.deferResume) {
        await new Promise<void>((resolve) => this.releaseResume.push(resolve));
      }
      this.state = 'running';
      this.onstatechange?.();
    }
  }

  let deferNextCtx = false;
  class ControlledAudioCtx extends MockAudioCtx {
    constructor() {
      super();
      this.deferResume = deferNextCtx;
    }
  }

  const storage = new Map<string, string>();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = Object.assign(new EventTarget(), {
    AudioContext: ControlledAudioCtx,
    localStorage: {
      setItem: (k: string, v: string) => storage.set(k, v),
      getItem: (k: string) => storage.get(k) ?? null,
    },
    setTimeout: (_fn: () => void, _ms?: number) => {
      const id = nextTimerId++;
      timers.set(id, id as unknown as ReturnType<typeof setTimeout>);
      return id;
    },
    clearTimeout: (id: number) => { timers.delete(id); },
    setInterval: (_fn: () => void, _ms?: number) => {
      const id = nextTimerId++;
      timers.set(id, id as unknown as ReturnType<typeof setTimeout>);
      return id;
    },
    clearInterval: (id: number) => { timers.delete(id); },
  });

  const overrides: Record<string, unknown> = {
    window: win,
    document: doc,
    AudioContext: ControlledAudioCtx,
    localStorage: win.localStorage,
    navigator: { audioSession: mockAudioSession },
  };

  try {
    for (const [key, val] of Object.entries(overrides)) {
      savedGlobals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { value: val, configurable: true, writable: true });
    }

    const mgr = new SoundManager();
    mgr.setMusicMuted(true); // Keep music silent so oscillators created are strictly from SFX chime
    assertEqual(contexts.length, 0, 'SoundManager must not create AudioContext before user gesture');
    assertEqual(mockAudioSession.type, 'ambient', 'audioSession should remain untouched before gesture');

    // Click unlock listener must unlock audio and set iOS playback session
    win.dispatchEvent(new Event('click'));
    for (let i = 0; i < 6; i++) await Promise.resolve();
    assertEqual(contexts.length, 1, 'Click event must unlock and create AudioContext');
    assertEqual(
      mockAudioSession.type,
      'playback',
      'Unlock must set navigator.audioSession.type to playback'
    );
    const diagAfterClick = mgr.getDiagnosticStatus();
    assertEqual(diagAfterClick.state, 'running', 'Diagnostic status should report running after click unlock');
    assertEqual(diagAfterClick.playbackSession, 'playback', 'Diagnostic status should report playback session');
    assertEqual(diagAfterClick.muted, false, 'Diagnostic status should report unmuted');

    // repairAudio('signal') while ctx.resume() is suspended/pending must queue chime and play once resumed
    deferNextCtx = true;
    mgr.repairAudio('signal');
    assertEqual(contexts.length, 2, 'repairAudio should rebuild AudioContext');
    const repairedCtx = contexts[1];
    assertEqual(repairedCtx.state, 'suspended', 'Repaired AudioContext starts suspended while resume is pending');
    assertEqual(
      repairedCtx.tones.length,
      0,
      'Queued signal chime must wait until AudioContext enters running state'
    );
    assert(repairedCtx.releaseResume.length === 1, 'repairAudio must have initiated resume() on rebuilt context');

    // Resolve resume() -> active(ctx) must consume pendingTestCue and synthesize the signal chime
    repairedCtx.releaseResume.shift()!();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assertEqual(repairedCtx.state, 'running', 'Repaired context should transition to running after resume');
    assert(
      repairedCtx.tones.length >= 4 && repairedCtx.tones.every((t) => t.started),
      `repairAudio("signal") must play confirmation chime once running (tones=${repairedCtx.tones.length})`
    );
    mgr.setMuted(true);
  } finally {
    for (const [key, desc] of savedGlobals) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else Reflect.deleteProperty(globalThis, key);
    }
  }

  return 'rockEnclosure=1/1 | compound196+alcove1x1=8/8 | mixed(6/8,2exp,+1bp) | iOSAudioSession+click+repairChime=PASS';
}

const SUITES: Array<{ name: string; fn: () => string | Promise<string> }> = [
  { name: 'Suite 1 (P0-01 Save Integrity)', fn: suite1SaveIntegrity },
  { name: 'Suite 2 (P0-02 Zero-Arbitrage Economy)', fn: suite2ZeroArbitrageEconomy },
  { name: 'Suite 3 (P0-03 Owned Armory & Crafting)', fn: suite3OwnedArmoryAndCrafting },
  { name: 'Suite 4 (P0-04 Combat Matrix, Swept Raycast, Clock & Zero-Manifest Loot)', fn: suite4CombatSweptClockZeroLoot },
  { name: 'Suite 5 (P1-01 & P1-02 Adaptive Enclosed Shelter Milestones)', fn: suite5AdaptiveEnclosedShelter },
  { name: 'Suite 6 (Part 5 Research Pacing & Prerequisites)', fn: suite6ResearchPacingAndPrereqs },
  { name: 'Suite 7 (Part 10 Per-Limb Health, Impairment & Realistic Medkit)', fn: suite7PerLimbHealthAndMedkit },
  { name: 'Suite 8 (Part 14 Power Consistency — Reactor, Solar Flare & Turrets)', fn: suite8PowerReactorFlareTurrets },
  { name: 'Suite 9 (Explainable AI WHY? & Owed Life 3-Act Arc)', fn: suite9ExplainableAiAndOwedLife },
  { name: 'Suite 10 (Part 17 Performance Benchmark)', fn: suite10PerformanceBenchmark },
  { name: 'Suite 11 (Expedition Depletion, Physical Cargo on Return & Zero Farming)', fn: suite11ExpeditionDepletionAndCargo },
  { name: 'Suite 12 (Echo Colony Real Roster, 0-Survivor Ghost Outpost, Daily Sim & Refusal)', fn: suite12EchoColonyRealRosterSimAndRefusal },
  { name: 'Suite 13 (Bulletproof Enemy Spawn, Sapper Breaching, Adaptive Raids & Tribute Counter)', fn: suite13EnemySpawnSapperAdaptiveAndTribute },
  { name: 'Suite 14 (15-Slot Save Protection, Pin Immunity, Auto-Legacy Archiving & Orphan Recovery)', fn: suite14SaveSlotsPinLegacyAndOrphanRecovery },
  { name: 'Suite 15 (Research Off Stop, Stale Suggestion, Recruited joinedDay, Modal Medkit & Broken-Promise AI)', fn: suite15ResearchOffSuggestionJoinedDayMedkitAndPromiseAI },
  { name: 'Suite 16 (Priority 7 — Long-Horizon Headless Balancing: Day 10, 30, 100, 300)', fn: suite16LongHorizonBalancingBenchmark },
  { name: 'Suite 17 (First Light 30m Opening Prototype — A/B Isolation, 2 Divergent Choices from Identical Save, Ignore Path, 1x/3x & Save/Reload)', fn: suite17FirstLightPrototype },
  { name: 'Suite 18 (River lantern)', fn: () => {
    const r = runRiverTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 19 (Rescue and critical bleeding)', fn: () => {
    const r = runRescueTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 20 (Battle memories)', fn: () => {
    const r = runBattleMemoryTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 21 (Traveler isolation)', fn: () => {
    const r = runAwayTests();
    currentSuiteAssertions += r.assertions;
    return 'No jobs, local hits or drafting while away';
  } },
  { name: 'Suite 22 (Journey rendering)', fn: () => withSeededRandom(183, () => {
    const result = runJourneyTests();
    assert(result.length > 0, 'Traveler renderer checks did not complete');
    return result;
  }) },
  { name: 'Suite 23 (Prefab cost and placement)', fn: suiteStarterDorm },
  { name: 'Suite 24 (From Rex to river medic and reload)', fn: () => {
    const r = runContinuousTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 25 (Tahap 1 — Classic Early Moment & Reciprocity 3-Way Proof from Identical Save)', fn: suite25ClassicMomentAndReciprocity },
  { name: 'Suite 26 (Tahap 2 — Persistent Object History Across Move/Repair & Named Pennant Echo Migration + Sora Upriver Report)', fn: suite26ObjectHistoryAndEchoMigration },
  { name: 'Suite 27 (Tahap 3 — Critical Triage Status, 30-Seed Vault Tactical Comparison & Post-Raid Proposal)', fn: suite27TriageVault30SeedAndPostRaid },
  { name: 'Suite 28 (Walk, lie down and recover)', fn: async () => {
    const r = await runRestTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 29 (Species and motion)', fn: async () => {
    const r = await runWildlifeTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 30 (Story chronology and physical welcome)', fn: async () => {
    const r = await runChronicleTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 31 (Mobile audio lifecycle and mix)', fn: async () => {
    const r = await runAudioTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 32 (A deer in the rain)', fn: async () => {
    const r = await runDeerShelterTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 33 (Foley and adaptive soundtrack)', fn: async () => {
    const r = await runAudioBankTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 34 (P0 Echo Migration Unfrozen Crew, P1 Drafted LOS & P1 Reciprocity Parity)', fn: suite34EchoMigrationDraftedLosAndReciprocityParity },
  { name: 'Suite 35 (Section 4 Early Story Prototypes — Jacket on Empty Bed & Off-Beat River Reply)', fn: suite35EarlyStoryPrototypes },
  { name: 'Suite 36 (Raid Balance, Off-Map Attribution, Parley Count Sync & Copy Polish)', fn: suite36RaidBalanceOffMapAttributionAndCopyPolish },
  { name: 'Suite 37 (iPhone AudioSession, Click Unlock, Repair Chime & Large-Room/Rock Shelter Detection)', fn: suite37IphoneAudioAndLargeRoomShelterDetection },
  { name: 'Suite 38 (ProjectSite)', fn: () => withSeededRandom(3800, () => {
    const r = runProjectSiteTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 39 (Project)', fn: () => withSeededRandom(3900, () => {
    const r = runProjectTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 40 (JacketProject)', fn: () => withSeededRandom(4000, () => {
    const r = runJacketProjectTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 41 (Colony library)', fn: () => withSeededRandom(4100, () => {
    const r = runLibraryTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 42 (Entry and first decision)', fn: () => withSeededRandom(4200, () => {
    const r = runEntryTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 43 (Crew)', fn: () => withSeededRandom(4300, () => {
    const r = runCrewTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 44 (Relationships and succession)', fn: () => withSeededRandom(4400, () => {
    const r = runSocialLivingTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 45 (Rescue and shelter)', fn: () => withSeededRandom(4500, () => {
    const r = runRescueTestsLiving();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 46 (The Last Meal)', fn: () => withSeededRandom(4600, () => {
    const r = runCampLifeTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 47 (River reunion)', fn: () => withSeededRandom(4700, () => {
    const r = runRiverReunionTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 48 (Council)', fn: () => withSeededRandom(4800, () => {
    const r = runCouncilTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 49 (Camp openings)', fn: () => {
    const r = runCampMatrix();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 50 (Hostile withdrawal)', fn: () => {
    const r = runRaidExitTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 51 (Save conflicts)', fn: () => withSeededRandom(5100, () => {
    const r = runSaveSafetyTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 52 (Emergency orders)', fn: () => withSeededRandom(5200, () => {
    const r = runDefenseTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 53 (Shared table)', fn: () => withSeededRandom(5300, () => {
    const r = runDiningTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 54 (Replay and history)', fn: () => withSeededRandom(5400, () => {
    const r = runContinuityTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 55 (handsFree)', fn: () => withSeededRandom(5500, () => {
    const r = runHandsFreeTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 56 (deliberation)', fn: () => withSeededRandom(5600, () => {
    const r = runDeliberationTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 57 (watchDirector)', fn: () => withSeededRandom(5700, () => {
    const r = runWatchDirectorTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 58 (Hands-free lifecycle)', fn: () => withSeededRandom(5800, () => {
    const r = runWatchSessionTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 59 (Colony continuity)', fn: () => withSeededRandom(5900, () => {
    const r = runWatchContinuityTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 60 (Rescue safety)', fn: () => withSeededRandom(6000, () => {
    const r = runTriageSafetyTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 61 (Kin and shared shifts)', fn: () => withSeededRandom(6100, () => {
    const r = runCareTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 62 (After-action decisions)', fn: () => withSeededRandom(6200, () => {
    const r = runReadinessTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 63 (Mandates and beds)', fn: () => withSeededRandom(6300, () => {
    const r = runMandateTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 64 (Control bleeding)', fn: () => withSeededRandom(6400, () => {
    const r = runBleedResponseTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 65 (Guard tactics)', fn: () => withSeededRandom(6500, () => {
    const r = runSquadTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 66 (Visits and challenges)', fn: () => withSeededRandom(6600, () => {
    const r = runLateLifeTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 67 (Small timber runs)', fn: () => withSeededRandom(6700, () => {
    const r = runWoodSupplyTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 68 (Forage and harvest)', fn: () => withSeededRandom(6800, () => {
    const r = runFoodRunTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 69 (Working solar power)', fn: () => withSeededRandom(6900, () => {
    const r = runPowerPlanTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 70 (Burial and remembrance)', fn: () => withSeededRandom(7000, () => {
    const r = runBurialTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 71 (Autopilot)', fn: () => withSeededRandom(7100, () => {
    const r = runAutopilotTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 72 (Combat orders)', fn: () => withSeededRandom(7200, () => {
    const r = runCombatOrderTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 73 (Initiatives)', fn: () => withSeededRandom(7300, () => {
    const r = runInitiativeTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 74 (Wardrobe)', fn: () => withSeededRandom(7400, () => {
    const r = runWardrobeTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 75 (Zone controls)', fn: () => withSeededRandom(7500, () => {
    const r = runZoneCareTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 76 (Research only)', fn: () => withSeededRandom(7600, () => {
    const r = runResearchOnlyTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 77 (Kitchen orders)', fn: () => withSeededRandom(7700, () => {
    const r = runRecipeTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 78 (Weapon orders)', fn: () => withSeededRandom(7800, () => {
    const r = runWeaponOrderTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 79 (Vacant shifts)', fn: () => withSeededRandom(7900, () => {
    const r = runSuccessionTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 80 (Landing sites)', fn: () => withSeededRandom(8000, () => {
    const r = runLandscapeTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 81 (Optional adviser)', fn: () => withSeededRandom(8100, () => {
    const r = runAdviserTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 82 (Work capacity)', fn: () => withSeededRandom(8200, () => {
    const r = runWorkCapacityTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 83 (Household succession and intrigue)', fn: () => withSeededRandom(8300, () => {
    const r = runLegacyPoliticsTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 84 (Economy and industry)', fn: () => withSeededRandom(8400, () => {
    const r = runEconomyTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 85 (Belief and dissent)', fn: () => withSeededRandom(8500, () => {
    const r = runBeliefsTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 86 (Infirmary and aftercare)', fn: () => withSeededRandom(8600, () => {
    const r = runInfirmaryTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 87 (Mobile shift plans)', fn: () => withSeededRandom(8700, () => {
    const r = runMobilePlanTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 88 (Camp briefing)', fn: () => withSeededRandom(8800, () => {
    const r = runBriefingTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 89 (Reachable jobs)', fn: () => withSeededRandom(8900, () => {
    const r = runFieldSenseTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 90 (Food storage and serving safety)', fn: () => withSeededRandom(9000, () => {
    const r = runPantryCareTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 91 (Last pay)', fn: () => withSeededRandom(9100, () => {
    const r = runLastPayTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 92 (Independent merchants)', fn: () => withSeededRandom(9200, () => {
    const r = runOrdinaryMarketTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 93 (Loans, grief and witnesses)', fn: () => withSeededRandom(9300, () => {
    const r = runPrivateDebtTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 94 (Household rivalries)', fn: () => withSeededRandom(9400, () => {
    const r = runOrdinaryHouseTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  }) },
  { name: 'Suite 95 (PhoneOpenAI)', fn: async () => {
    const r = await runPhoneOpenAITests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 96 (Garment)', fn: async () => {
    const r = await runGarmentTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 97 (Neighborhood)', fn: async () => {
    const r = await runNeighborhoodTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 98 (FieldCrops)', fn: async () => {
    const r = await runFieldCropsTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name: 'Suite 99 (Production)', fn: async () => {
    const r = await runProductionTests();
    currentSuiteAssertions += r.assertions;
    return r.detail;
  } },
  { name:'Suite 100 (Endgame departure)', fn:()=>{
    const r=runEndgameTests();currentSuiteAssertions+=r.assertions;return r.detail;
  }},
  { name:'Suite 101 (Farm to table and forge)', fn:()=>{
    const r=runFoodchainTests();currentSuiteAssertions+=r.assertions;return r.detail;
  }},
  { name:'Suite 102 (Workshop initiative)', fn:async()=>{
    const r=await runAutoIndustryTests();currentSuiteAssertions+=r.assertions;return r.detail;
  }},
  { name:'Suite 103 (Stockpile deliveries)', fn:async()=>{
    const r=await runStockDeliveryTests();currentSuiteAssertions+=r.assertions;return r.detail;
  }},
  {name:'Suite 104 (Assigned orders)',fn:async()=>{const r=await runJobForemanTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 105 (Housing recovery)',fn:async()=>{const r=await runHousingRecoveryTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 106 (milestones)',fn:async()=>{const r=await runMilestoneTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 107 (supplyJobs)',fn:async()=>{const r=await runSupplyJobTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 108 (PhoneBrain & API adviser RF-320)',fn:async()=>{const r=await runPhoneBrainTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 109 (Idle telemetry, foreman & forecast RF-208/077/166/167)',fn:async()=>{const r=await runIdleAndForemanTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 110 (Economy, weapon, armor, storage & power chains)',fn:async()=>{const r=await runEconomyChainTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 111 (Living growth 1.4.0 — rooms, thermal, crops & load shedding)',fn:async()=>{const r=await runLivingGrowth14Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 112 (Production 1.5.0 — nutrition, item lineage & modular craft)',fn:async()=>{const r=await runProduction15Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 113 (Living stories 1.6.0 — Remembering dedup, family & costly choices)',fn:async()=>{const r=await runLivingStories16Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 114 (World & Diplomacy 1.7.0 — world calendar, expeditions & 3-branch endings)',fn:async()=>{const r=await runWorldDiplomacy17Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 115 (Civic growth 1.4.0 — tiers, utilities, wet wardrobe, husbandry & roof support)',fn:async()=>{const r=await runCivicGrowth14Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 116 (UX & Explainability 1.8.0 — challenge codes & foreman/inspector transparency)',fn:async()=>{const r=await runUxControls18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 117 (Signature Stories 1.6.0 — Stopped Watch, Deer Bush Soup, Rejected Traveler & Rex)',fn:async()=>{const r=await runSignatureStories16Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 118 (Material Chains 1.5.0 — wood/stone/steel, reservations, quality, ore/tanning/armor/carry/bills)',fn:async()=>{const r=await runMaterialChains15Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 119 (Supply & Logistics 1.5.0 — time-to-food, haul depots, upkeep, manuals, style & festive/medical menu)',fn:async()=>{const r=await runSupplyLogistics15Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 120 (Transport & Orbit 1.7.0 — shipyards, airlift, orbital launch gate, site archetypes & causal ledger)',fn:async()=>{const r=await runTransportOrbit17Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 121 (Civic Politics 1.6.0 — delegated commitments, kinship grief, HVAC feasibility, tavern & life stages)',fn:async()=>{const r=await runCivicPolitics16Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 122 (Performance & Platform 1.8.0 — code-splitting, audio/SW/server contract, PWA & touch targets)',fn:async()=>{const r=await runPerfPlatform18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 123 (Readiness Survival 1.4.0 — 2nd rifle budget, cardinal ore mining & vest targeting)',fn:async()=>{const r=await runReadinessSurvival14Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 124 (Settlement Continuity 1.4.0 — distant city LOD, outage pivot, experience loop & start matrix)',fn:async()=>{const r=await runSettlementContinuity14Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 125 (Cognition & Memory 1.6.0 — 3-horizon planner, epistemic ledger, learning divergence & causal graph)',fn:async()=>{const r=await runCognitionAndMemory16Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 126 (Everyday Bonds 1.6.0 — gatherings, Sari tavern arc, bed yield, portion check, dining & hygiene)',fn:async()=>{const r=await runEverydayBonds16Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 127 (Society & Legacy 1.6.0 — households, justice, wages, strikes, secrets, succession & cues)',fn:async()=>{const r=await runSocietyLegacy16Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 128 (Tactical Medicine 1.7.0 — 3-tier response, flank memory, physiology, etiology, prosthetics & siege)',fn:async()=>{const r=await runTacticalMedicine17Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 129 (Geopolitics & Legacy 1.7.0 — world history, dynamic trade, anomaly, post-orbit & campaign legacy)',fn:async()=>{const r=await runGeopoliticsLegacy17Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 130 (UX & Content Platform 1.8.0 — story dedup, map cues, mood tracer, content packs & Title challenge code)',fn:async()=>{const r=await runUxAndContent18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 131 (Release Verification & Regresi Closure — RF-049/164 + 14 multi-system QC invariants)',fn:async()=>{const r=await runReleaseVerification18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 132 (5-Raider Tactical Defense 1.8.0 — focus fire, exposure scaling, cover breakout, volley fire & rescue discipline)',fn:async()=>{const r=await runDefense5Raider18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 133 (Watch & Colonist Inspector UI 1.8.0 — 3-horizon plan, why-idle, mood tracer, bonds & 44px touch)',fn:async()=>{const r=await runWatchInspectorUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 134 (World Visuals 2.5D 1.8.0 — swaying foliage, smoke/embers, 3-stage blueprints, garments & RF-309 cues)',fn:async()=>{const r=await runWorldVisuals25dTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 135 (Hearthside Preview & Packaging 1.8.0 — cosmetic-only catalog, zero P2W & Google Play manifest)',fn:async()=>{const r=await runHearthsidePackaging18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 136 (Society & World UI 1.8.0 — Civic Dynasty, Laws/Justice, Households, World Calendar, Maritime & Orbital)',fn:async()=>{const r=await runSocietyWorldUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 137 (Hybrid LLM Council 1.8.0 — OpenAI/Gemini/Anthropic/Bridge, custom/unlimited calls & zero key leak)',fn:async()=>{const r=await runHybridCouncil18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 138 (Live Runtime Bridge 1.8.0 — 15 subsystems wired live, <120KB saves & 30Hz/60Hz parity)',fn:async()=>{const r=await runLiveRuntimeBridgeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 139 (Civ Architect & Hard Biomes 1.8.0 — multi-phase expansion, Desert/Tundra planning & breach repair)',fn:async()=>{const r=await runCivArchitectBiomes18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 140 (Autopilot Zero-Nag & Saga UI 1.8.0 — suppressed Autopilot PlanCards, Do-Until-X & Colony Saga Card)',fn:async()=>{const r=await runAutopilotZeroNag18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 141 (Sticky Device API Key 1.8.0 — localStorage persistence, Take Over auto-resume & zero save leak)',fn:async()=>{const r=await runPhoneBrainStickyTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 142 (Depth Crafting & Living Heirlooms 1.8.0 — Do-Until-X quotas, CDDA tools, 7-tier forge & Expert Manuals)',fn:async()=>{const r=await runDepthCraftingHeirlooms18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 143 (Depth Psychology & Bonds 1.8.0 — CK3 8-vector stress, DF 8+8 memory ring, Wildermyth bonds & witness gossip)',fn:async()=>{const r=await runDepthPsychSocial18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 144 (Depth Combat & Medicine 1.8.0 — infection race, forgeable prosthetics, Mortal Choice & Commander AI)',fn:async()=>{const r=await runDepthCombatMed18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 145 (Depth World & Meta-Legacy 1.8.0 — Kenshi histfigs, Clanfolk Inn, Favors/Demands, Sine Wave & Vault)',fn:async()=>{const r=await runDepthWorldLegacy18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 146 (Depth Thermo & Storylets 1.8.0 — live per-room thermo, <5°C Cold Cellars, room synergy & Storylet Director)',fn:async()=>{const r=await runDepthThermoStorylet18Tests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 147 (District Architect, Tavern, Cafe & Entertainment 1.8.0 — spacious halls, Production Hall & social venues)',fn:async()=>{const r=runDepthDistrictEntertainment18Tests();assertEqual(r.failed,0,'Suite 147 must have 0 failed checks');currentSuiteAssertions+=r.passed;return `${r.passed} district/tavern/cafe/entertainment checks passed`}},
  {name:'Suite 148 (Wave 9 Day 14 Civilization Expansion — visible Tavern/Cafe/Game Hall, Production Hall & surplus cooking)',fn:async()=>{const r=await runWave9Day14CivTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 149 (Wave 9 LLM Civilization Director — rich district/quota/stress telemetry & safe Leader/Crew directives)',fn:async()=>{const r=await runWave9LlmCivDirectorTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 150 (Wave 9 Storylet, Mortal Choice & Battle Scales UI — CK3 stress preview pills, zero-nag & WatchBar districts)',fn:async()=>{const r=await runWave9StoryletBattleUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 151 (Wave 9 Hard-Biome Autonomous Defense — turret-arc rally, Lost Tribe readiness & crossfire-safe triage)',fn:async()=>{const r=await runWave9HardBiomeDefenseTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 152 (Wave 10 Living Map & Zoom-In Life — diegetic room/temp labels, venue sparks/steam & two-way chatter)',fn:async()=>{const r=await runWave10LivingMapTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 153 (Wave 10 Character Soul UI — CK3 8-vectors, Stress 0..400, DF 8+8 memories, Secrets/Hooks & Heirlooms)',fn:async()=>{const r=await runWave10CharacterSoulUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 154 (Wave 10 Live AI Mind & Drama Ribbon — collapsible non-blocking Leader/Crew/Drama/World ticker & drawer)',fn:async()=>{const r=await runWave10LiveDramaRibbonTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 155 (Wave 10 Interactive World, Frontier Inn & Politics UI — guests, Histfigs, Favors/Demands & Leverage Hooks)',fn:async()=>{const r=await runWave10WorldInnUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 156 (Wave 10 Era Roadmap & Heirloom Forge UI — 5-era tracker, CDDA tools, Prosthetics, Tuning & Expert Manuals)',fn:async()=>{const r=await runWave10EraForgeUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 157 (Wave 11 Organic Social Drama — Day 3-14 Core Memories, Wildermyth Bonds, Witnessed Secrets & Storylets)',fn:async()=>{const r=await runWave11SocialDramaTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 158 (Wave 11 Organic Living World — Histfigs Dispatches, Faction Commissions, Demands & Frontier Inn)',fn:async()=>{const r=await runWave11LivingWorldTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 159 (Wave 11 Auto Era Growth — Stone Cold Cellars, Clinics, Leader District Focus & Living Heirlooms)',fn:async()=>{const r=await runWave11AutoEraGrowthTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 160 (Wave 11 390px Mobile Polish — Society, WatchBar, Drama Ribbon, Profile & EraForge touch/fit)',fn:async()=>{const r=await runWave11MobilePolishTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 161 (Wave 12 Real Enclosed Frontier Village — Production/Tavern/Cafe Halls, Entry Walkways & Knife->Rifle Defense)',fn:async()=>{const r=await runWave12EnclosedVillageTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 162 (Wave 12 Smart Zero-Idle Sims — Time-of-Day Venue Rotation, Active Tavern/Cafe/Game Life & Research Balance)',fn:async()=>{const r=await runWave12SmartSimsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 163 (Wave 12 Instant Visible LLM Leader+Crew — 30s/1m/2m/5m Cadence, Ask Leader Now, On-Map Speech & Storylets)',fn:async()=>{const r=await runWave12InstantLlmBrainTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 164 (Wave 12 Physical Frontier Inn Guests & Tavern Traders — On-Map Sprites, Banter, Overnight Beds & Zero Recruitment)',fn:async()=>{const r=await runWave12PhysicalVisitorsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 165 (Wave 13 2.5D Cozy Village Craft — Swinging Hall Signboards, Porch Lanterns, Leader Crown, Venue Notes & Guest Packs)',fn:async()=>{const r=await runWave13Visuals25dTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 166 (Wave 13 Living Colony Edicts, Tavern Festivals & Private Enterprises — Real Meal Feasts, Silver Conservation & 4 Tradeoff Edicts)',fn:async()=>{const r=await runWave13FestivalsEdictsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 167 (Wave 13 Frontier Mystery Chains & Surplus Autopilot Scouting — Observatory->Archive, Sanatorium->Conservatory & Safe Auto Scouts)',fn:async()=>{const r=await runWave13MysteryExpeditionsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 168 (Wave 13 Watch Gates, Physical Inn Guests & Leader Decree HUD — 1-Tap Gates Toggle, Inn Pan Pill & AI Decree Ribbon)',fn:async()=>{const r=await runWave13WatchGatesHudTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 169 (Wave 14 Live Civic Loop & Utility AI Edicts/Festivals — Daily Enterprise/Festival Stepping, Utility Shifts & Survival Invariant)',fn:async()=>{const r=await runWave14LiveCivicLoopTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 170 (Wave 14 Civic Charter Edicts, Frontier Festivals & Citizen Venues UI — Max-2 Tradeoff Controls, Meal Costs & 390px Mobile Fit)',fn:async()=>{const r=await runWave14CivicEdictsUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 171 (Wave 14 Leader LLM Civic Governance — Compact Context, Strict Edict/Festival Parser, Real Costs & On-Map Decrees)',fn:async()=>{const r=await runWave14LlmGovernanceTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 172 (Wave 14 Frontier Mystery Chains & Autonomous Scouting UI — 3 Multi-Stage Chains, Anti-Farming Clarity & Scouting Gates)',fn:async()=>{const r=await runWave14WorldMysteryUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 173 (Wave 15 Smart Armory, Tactical Defense & Raider Commander AI — Real Paid Arming, Wounded Peel-Back, Triage & Flank/Parley AI)',fn:async()=>{const r=await runWave15CombatTacticsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 174 (Wave 15 Multi-Generation Family Legacy & 2.5D Life Stages — Kinship Oaths, Open-Gate Gen-2 Births, Child/Elder Silhouettes & Hearth Sparks)',fn:async()=>{const r=await runWave15FamilyGenerationsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 175 (Wave 15 Echo Dynasty & Autonomous Sister Cities — Truthful Reserves, Ghost Outposts, Trade Pact/Federation Treaties & WorldModal UI)',fn:async()=>{const r=await runWave15EchoDynastyTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 176 (Wave 15 Landscape 844x390 Overlap Fix, 390px Colony Name Fit & Day-1 WatchBar Leader Pill — Zero Occlusion & >=44px Mobile UX)',fn:async()=>{const r=await runWave15LandscapeHudPolishTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 177 (Wave 16 Live Family Legacy & Raider Commander Wiring — Daily Gen-2/Heirloom Stepping, Deduped Raid Tactics & <120KB Save)',fn:async()=>{const r=await runWave16LiveFamilyRaiderTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 178 (Wave 16 Frontier Family Tree UI, Family Growth Toggle & Profile Lineage Badges — Gen-2/Heirloom Cards, >=44px & 390px Fit)',fn:async()=>{const r=await runWave16FamilyDynastyUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 179 (Wave 16 Leader LLM Echo Diplomacy & Tactical Intel — Compact Context, Strict echo_treaty Parser, 1-for-1 Conservation & Zero Leaks)',fn:async()=>{const r=await runWave16LlmDynastyDiplomatTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 180 (Wave 16 Living Frontier Soundscape, Festival Garlands, Seasonal Motes & Raider Banners — Mobile WebAudio Recovery & 2.5D Parity)',fn:async()=>{const r=await runWave16AtmosphereAudioTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 181 (Wave 17 Live Mobile QA Polish — Clean Drama Copy, 844x390 Filter/Alert Clearance, Sticky Quick Inspector & Accessible Echo Buttons)',fn:async()=>{const r=await runWave17MobileDramaPolishTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 182 (Wave 17 Emergency Field Self-Tend & Fleeing-Raid Triage — Medicine/Cloth Staunching, Immediate Rescue & Zero Raider Nerfs)',fn:async()=>{const r=await runWave17SelfTendMedicalTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 183 (Wave 17 Dynamic Regional Supply/Demand Markets & Artisan Guild Contracts — 1,920-Point Zero-Arbitrage Sweep & Atomic Contracts)',fn:async()=>{const r=await runWave17DynamicEconomyTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 184 (Wave 17 Expressive Crew Voices & Sticky Saved API Key Confidence UI — Grounded Character Speech, Saved-Key Mask & Council Feed)',fn:async()=>{const r=await runWave17CrewVoicesTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 185 (Wave 18 Regional Market Shifts & Artisan Guild Contracts UI — Trade Banner, 1-Tap Atomic Fulfillment, World Pulse & 390px Fit)',fn:async()=>{const r=await runWave18MarketContractsUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 186 (Wave 18 Leader LLM Market & Artisan Contract Governance — Read-Only Market Context, Strict fulfill_contract Parser & Atomic Execution)',fn:async()=>{const r=await runWave18LlmMarketTraderTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 187 (Wave 18 Living Commercial Frontier Town — Autopilot Surplus Guild Contracts, Safe Buffers & Paid Artisan Workshop Priority)',fn:async()=>{const r=await runWave18AutopilotTradeTownTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 188 (Wave 18 Raider Commander Tactical Parley Modal & WatchBar Trade Pulse — Force Comparison, Tribute Clarity & Day-1 Leader Pill)',fn:async()=>{const r=await runWave18RaiderParleyUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 189 (Wave 19 Colony Cultural Traditions & Public Hearth Assemblies — Max-2 Milestone Traditions, 3 Dispute Rulings & Zero-Sum Restitution)',fn:async()=>{const r=await runWave19LivingCultureTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 190 (Wave 19 Discoverable 1-of-1 Frontier Relics & Dynamic Frontline Events — Vault Relics, Paid Installation & Clean Frontier Journalism)',fn:async()=>{const r=await runWave19FrontierRelicsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 191 (Wave 19 2.5D Living Town Square — Dynamic Chimney Smoke, Dusk Embers, Market Stall Canopies, Relic Pedestals & Twilight Lanterns)',fn:async()=>{const r=await runWave19LivingSquareVisualsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 192 (Wave 19 Live Mobile QA Micro-Polish — Zero 844x390 Undo/Storylet Overlap, PhoneBrain Unlimited Fit, Clean Drama Copy & Echo Wrap)',fn:async()=>{const r=await runWave19QaMicroPolishTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 193 (Wave 20 Live Culture, Hearings, Frontline & 1-of-1 Relic Effects — +15% Solar, +18% Cold Crops, Safe Autopilot & <120KB Save)',fn:async()=>{const r=await runWave20LiveCultureRelicsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 194 (Wave 20 Colony Cultural Traditions & Public Hearth Assemblies UI — Milestone Progress, 3 Zero-Sum Rulings, >=44px & 390px Fit)',fn:async()=>{const r=await runWave20CultureHearingsUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 195 (Wave 20 Ancient Frontier Relics & Frontline Wire UI — Paid 1-Tap Relic Install, Clean Journalism, >=44px & 390px Fit)',fn:async()=>{const r=await runWave20RelicsFrontlineUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 196 (Wave 20 Leader LLM Culture, Hearings & Relics Governance — Read-Only <=1650 Brief, Strict Parser, Crew Isolation & Zero Leaks)',fn:async()=>{const r=await runWave20LlmCultureRelicsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 197 (Wave 21 Zero News-Gap Ring Buffer, Seasonal Frontier Fairs & Colony Chronicle Pulse — Contiguous IDs, Paid Fairs & <120KB Save)',fn:async()=>{const r=await runWave21NewsGapAndTownPulseTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 198 (Wave 21 Live Mobile QA HUD Zero-Overlap — 844x390 Build Mode Yielding, 390x844 Minimap Clearance & Landscape WatchBar Width)',fn:async()=>{const r=await runWave21LandscapeHudZeroOverlapTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 199 (Wave 21 Secret Reveal Grammar Fix, Relic Vault Stage Parity & Relic Lore Chronicle — Clean English & Stage-3 Archon Alignment)',fn:async()=>{const r=await runWave21LoreAndGrammarTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 200 (Wave 21 2.5D Living Craft, Tavern Nightlife, Weather Atmosphere, Festival Sky Lanterns & Semantic Speech Badges — Zero Math.random & Parity)',fn:async()=>{const r=await runWave21LivingVisualsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 201 (Wave 22 Dynamic Population-Scaling Farms, Fiber/Medicine Beds, Multi-Stove Kitchens & RimWorld Bulk Cook x4 — 8 Raw -> 4 Meals Conservation)',fn:async()=>{const r=await runWave22FarmsKitchenScaleTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 202 (Wave 22 Indoor Wardrobe & Armory Depot Room, Spare Clothes/Weapons/Skill Manuals/Sculptures & Physical Indoor Shelf Pickup / Tattered Swap)',fn:async()=>{const r=await runWave22IndoorArmoryWardrobeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 203 (Wave 22 Visible 2.5D Stockpile & Indoor Shelf Goods + Hauler Carry Parcels — Folded Coats, Weapon Racks, Medkits, Books, Sculptures & Parity)',fn:async()=>{const r=await runWave22VisibleStockpileVisualsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 204 (Wave 22 Goal-Driven Civilization Tech AI, Socialization -> Eureka Breakthroughs & RimWorld Inspirations, and Leader LLM research_focus)',fn:async()=>{const r=await runWave22SmartTechSocialAiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 205 (Wave 22 True Hands-Free Autopilot — Leader Auto-Recruits Newcomers, Auto-Trades Caravans via executeTrade & Zero Blocking Chores)',fn:async()=>{const r=await runWave22LeaderHandsFreeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 206 (Wave 22 Apparel & 3-Tier Craftable Helmet Combat Armor — Quality Scaling, Headshot Mitigation, Combat Wear & Single-Custody Equip)',fn:async()=>{const r=await runWave22ApparelHelmetArmorTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 207 (Wave 23 Modular Starship & Support Systems — Structural Beams, Twin Thrusters, AI Core, Cryptosleep Caskets & Connected Hull BFS)',fn:async()=>{const r=await runWave23ModularStarshipTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 208 (Wave 23 2.5D Modular Starship Hull/Thrusters/Cryopods & Visible Colonist/Shelf Helmets — Zero Math.random, lowPerf Culling & Parity)',fn:async()=>{const r=await runWave23StarshipHelmetVisualsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 209 (Wave 23 Colonist Combat Armor & Helmet Rack UI + Indoor Wardrobe/Armory Depot Ledger & Modular Ship Readiness Checklist)',fn:async()=>{const r=await runWave23DepotArmorShipUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 210 (Wave 23 Late-Game Autopilot Modular Starship Assembly & Leader LLM Ship/Armor/Depot Telemetry — Real Paid Hull & <=1650 Brief)',fn:async()=>{const r=await runWave23ShipAutopilotLlmTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 211 (Wave 24 1-Tap Map Tile Inspector for Indoor Depots & Modular Starship + Wave 23 Mobile QA Polish — Zero Overlap, >=44px & <=285 kB)',fn:async()=>{const r=await runWave24TileInspectorAndQaPolishTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 212 (Wave 24 Paid Apparel Mending, Helmet Refurbishing, Surplus Weapon Salvage & Autonomous Workshop Maintenance — Zero Arbitrage & <120KB)',fn:async()=>{const r=await runWave24GearMaintenanceSalvageTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 213 (Wave 24 RimWorld/Norland World Diplomacy — Paid Diplomatic Gifts, Allied Frontier Rangers & Safe Autopilot Diplomacy)',fn:async()=>{const r=await runWave24DiplomacyCaravanAlliesTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 214 (Wave 24 2.5D Multi-Stage Starship Launch Spectacle, Allied Ranger Badges & Mending/Forge Sparks — Zero Math.random, lowPerf & Parity)',fn:async()=>{const r=await runWave24LaunchAlliesVisualsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 215 (Wave 25 Frontier Diplomacy, Gift Caravan & Call Allied Rangers UI in WorldModal — Real Debits, >=44px, 390px Fit & <=285 kB)',fn:async()=>{const r=await runWave25DiplomacyAlliesUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 216 (Wave 25 1-Tap Mend Apparel, Refurbish Helmet & Armory Surplus Weapon Salvage UI — Zero Freebies, Zero Arbitrage & >=44px)',fn:async()=>{const r=await runWave25MendSalvageUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 217 (Wave 25 Leader LLM Diplomacy Directives send_gift/call_allies & Gear Maintenance Telemetry — Safe Reserves, Crew Isolation & <=1650 Brief)',fn:async()=>{const r=await runWave25LlmDiplomacyMaintenanceTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 218 (Wave 25 Seasonal Weather Life — Storm/Cold-Snap/Heat-Wave Indoor Shelter, Autumn Harvest Urgency & Cold-Chain Meal Preservation)',fn:async()=>{const r=await runWave25SeasonalWeatherLifeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 219 (Wave 26 RimWorld Production Machines I — Stonecutter, Machining Table, Tool Cabinet +24%, Multi-Analyzer +20%, Components & Electric-Only Breakdowns)',fn:async()=>{const r=await runWave26ProductionMachinesTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 220 (Wave 26 Living Livestock Ranching & Captive/Warden Governance — Paid Herd Yields, Raider Detention, Persuasion/Ransom/Release & Autopilot)',fn:async()=>{const r=await runWave26RanchCaptiveLiveTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 221 (Wave 26 Frontier Ranch & Captive Warden UI + Landscape LiveDramaRibbon Clearance — >=44px, 390px Fit, Zero Overlap & <=285 kB)',fn:async()=>{const r=await runWave26RanchCaptiveUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 222 (Wave 26 2.5D RimWorld Production Machines, Electric Breakdown Sparks & Living Livestock Herd — Zero Math.random, lowPerf & Parity)',fn:async()=>{const r=await runWave26MachinesRanchVisualsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 223 (Wave 27 RimWorld Production Machines II — Chemfuel, Butcher Table, Nutrient Paste, Brewery, Hydroponics, Biofuel Refinery & Fabrication Bench)',fn:async()=>{const r=await runWave27ProductionMachinesIITests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 224 (Wave 27 1-Tap Machine Breakdown Repair & Workshop Control UI — TileContextCard, Industrial Machines Ledger, >=44px & <=285 kB)',fn:async()=>{const r=await runWave27MachineRepairUiTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 225 (Wave 27 Autonomous Component Repair, Workshop Link & Refinery/Fabrication Autopilot + Leader LLM Industrial Directives — <=1650 Brief & Crew Isolation)',fn:async()=>{const r=await runWave27AutopilotIndustryLlmTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 226 (Wave 27 2.5D RimWorld Production Machines II Visuals — Butcher, Paste, Brewery, Hydroponics, Refinery, Fabrication, Zero Math.random & Parity)',fn:async()=>{const r=await runWave27MachinesIIVisualsTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 227 (Wave 28 RimWorld Production Machines III — Electric Smelter, Deep Drill, Drug Lab, Art Bench, Sun Lamp 350W Daytime & Zero Arbitrage)',fn:async()=>{const r=await runWave28ProductionMachinesIIITests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 228 (Wave 28 Entry Bundle Diet <=260 kB + 1-Tap Machine & Frontier Sculpture UI — TileContextCard, ResearchTradeModal & >=44px)',fn:async()=>{const r=await runWave28BundleDietAndMachineUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 229 (Wave 28 Autopilot Late-Game Drug Lab/Smelter/Art Bench & Leader LLM Industrial Directives — Day 10+/14+ Scaling & Crew Isolation)',fn:async()=>{const r=await runWave28AutopilotProdIIILlmTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 230 (Wave 28 2.5D RimWorld Production Machines III Visuals — Smelter, Deep Drill, Drug Lab, Art Bench, Sun Lamp & Parity)',fn:async()=>{const r=await runWave28MachinesIIIVisualsTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 231 (Wave 29 RimWorld Power Grid Core — Wood/Chemfuel Generators, Wind Clearance, Watermill, Geothermal 3600W Geysers, Vanometric & Power Switch)',fn:async()=>{const r=await runWave29PowerGridCoreTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 232 (Wave 29 RimWorld Power Grid Breakdown, Refuel & Switch UI — TileContextCard, Overview Card, >=44px & <=165 kB)',fn:async()=>{const r=await runWave29PowerGridUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 233 (Wave 29 Autopilot Generator Refueling, Power Grid Scaling & Leader LLM Power Directives — <=1650 Brief & Crew Isolation)',fn:async()=>{const r=await runWave29AutopilotPowerLlmTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 234 (Wave 29 2.5D RimWorld Power Generators & Untapped Steam Geysers Visuals — Zero Math.random, lowPerf & Parity)',fn:async()=>{const r=await runWave29PowerGridVisualsTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 235 (Wave 30 P0 Live Utility AI Cleaning Urgency, Wall Repair Priority & Anti-Endless-Research Delegation)',fn:async()=>{const r=await runWave30CleanDelegationAiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 236 (Wave 30 P0 Live Day 30+ Deadlock Fix — Universal Breached Building Repair, Zero Permanent Raid Veto & Auto Starship Launch)',fn:async()=>{const r=await runWave30Day30DeadlockFixTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 237 (Wave 30 P0 Live AI Mind & Inter-AI Council Chat HUD — WatchBar 1-Tap Pill & PhoneBrain Mind Tab)',fn:async()=>{const r=await runWave30LiveAiMindHudTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 238 (Wave 30 P0 Live Runtime Bridge Steward — Day 61 Auto Mining/Chopping/Reforestation, Live AI Mind & Grand World Tick)',fn:async()=>{const r=await runWave30LiveBridgeStewardTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 239 (Wave 30 P0 Live Grand Continental Atlas, Offensive Raid Launch & Norland Shadow Ops in WorldModal)',fn:async()=>{const r=await runWave30LiveWorldMapUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 240 (Wave 30 P0 Live Religions/AI Cult, 14 Living Professions/Market & 3-Tier Bionics Clinic UI in CivicDynastyTab)',fn:async()=>{const r=await runWave30SocietyFaithUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 241 (Wave 30 Interactive 24x18 Tactical Assault Map View — 4 Architectures, 5 Strategies, Physical Loot & Extraction UI)',fn:async()=>{const r=await runWave30TacticalAssaultUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 242 (Deep 22-Node 6-Era Tech Tree + Mandatory Multi-Day Bed Rest, Combat Limb Loss & Peg-Leg/Steel/Bionic/Neural AI Implants)',fn:async()=>{const r=await runWave30TechBionicsModuleTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 243 (RimWorld Ideoligion, Religions Traditional -> AI Singularity Machine Cults, Specialist Roles & Matriarch 5-8d Prophecies)',fn:async()=>{const r=await runWave31IdeoligionFaithModuleTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 244 (14 Living Professions + Norland Wage Circulation, Domestic Market, Commodity Market Cap & Captive Labor Shift)',fn:async()=>{const r=await runWave32LivingJobsMarketModuleTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 245 (Civilization Architectural Tier-Up Wood->Stone->Steel, 5 Grand Blueprints, Mechanized Farming & Biotech Helper Mechs)',fn:async()=>{const r=await runWave33ArchitecturalEvolutionModuleTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 246 (Frontier Fishing Piers, Wild Horse Taming/Mounted Riding & 5-Mode Transport Fleet — Boats, Wagons, Rovers, Pods)',fn:async()=>{const r=await runWave34FrontierTransportModuleTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 247 (Norland Injury-Ticket Combat, Noble Stewards 3-Day Mandates & Coups, Physical Knowledge Books, Shadow Ops & AI Innovation Lab)',fn:async()=>{const r=await runWave35NorlandCourtCombatModuleTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 248 (Non-Repetitive RimWorld Dynamic Threat & Disaster Director — Wildlife, 7 Disasters, Viking Longships, Kingdoms, Drop-Pods & Mechs)',fn:async()=>{const r=await runWave36DynamicThreatDirectorModuleTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 249 (Living 16x12 Grand Overworld Map — 7 Unique Regions, 6 World Powers, Clans, Multi-Day Expeditions & Autonomous Geopolitics)',fn:async()=>{const r=await runWave37GrandWorldMapModuleTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 250 (Illustrated Continental Grand World Map Canvas — Cartographic SVG, Clan Borders, Sea Lanes & 0 Plain Dots)',fn:async()=>{const r=await runWave38GrandWorldMapCanvasTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 251 (RimWorld Strong Layered Defense — 55%/75% Cover, 6 Turret Types + Mortar, Spike Traps + 5 IEDs & Chain-Explosion Physics)',fn:async()=>{const r=await runWave39LayeredDefenseModuleTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 252 (RimWorld-Style Offensive Faction & Kingdom Raids — Switchable 24x18 Tactical Assault Maps, Looting & Extraction)',fn:async()=>{const r=await runWave40OffensiveRaidMapModuleTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 253 (Transparent AI Mind-Reader, Ranked Decision Explainability & Inter-AI Council Dialogue Panel)',fn:async()=>{const r=await runWave41AiMindDialogueModuleTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 254 (Proactive Colony Steward AI — Day 61 Anti-Gabut Mining, Expanding Chopping, Natural Reforestation & Deadlock Sweeper)',fn:async()=>{const r=await runWave42ProactiveStewardAiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 255 (Dedicated Master Architect Road Paving, Post-Raid Colony Cleaner & Evening Tavern Nightlife/Drinking Revelry)',fn:async()=>{const r=await runWave43ArchitectCleanerNightlifeTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 256 (Autonomous Prison, Physical Carry-to-Hospital Rescue, Corpse Burial, Military Corps, Dictator Drift & Religious Civil Wars)',fn:async()=>{const r=await runWave44GovernmentCivilWarModuleTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 257 (Mayor Manor & Council Hall, Visible Weddings, Tracker Dog/Husky/Mastiff/Cat Pets & Proactive Raid/Trade/Colonize Civ Drive)',fn:async()=>{const r=await runWave45MayorPetsAndCivDriveTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 258 (Wave 31 Live Medical Bed Rest, Physical Carry-to-Hospital Rescue, Combat Limb Loss & Peg-Leg/Steel/Bionic Surgery + Battery Zzzt in engine.ts)',fn:async()=>{const r=await runWave31LiveMedZzztEngineTests();if(!r.passed)throw new Error(r.detail);currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 259 (Wave 31 Live RimWorld Dynamic Threat Director, Norland Injury-Ticket Combat & Strong Layered Defense in world.ts)',fn:async()=>{runWave31LiveThreatsDefenseTests();currentSuiteAssertions+=1;return 'Wave 31 Track 2 live threats, Norland injury-ticket combat & layered defense verified'}},
  {name:'Suite 260 (Wave 31 Live Architectural Tier-Up Wood->Stone->Steel, Grand Estates, Master Architect Roads, Prison/Burial & Mayor Landmarks in neighborhood.ts)',fn:async()=>{const r=await runWave31LiveEstatesCivicTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 261 (Wave 31 Live Transport, Norland Court/Books, Regimes/Civil War, Pets & Proactive Civ Drive Leader LLM Directives in adviser.ts)',fn:async()=>{const r=await runWave31LiveTransportCourtLlmTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 262 (Wave 31 2.5D Frontier Life Visuals — Prosthetics/Bionics, Companion Pets, Horses/Boats/Longships & Civic Landmarks in renderer.ts)',fn:async()=>{const r=runWave31FrontierLife25dTests();if(r.failed>0)throw new Error(r.errors.join('; '));currentSuiteAssertions+=r.passed;return `Wave 31 2.5D Frontier Life visuals verified (${r.passed} assertions, 0 Math.random, 0 NaN, Suite 203 clean)`}},
  {name:'Suite 263 (Wave 32 Live Bridge Nightlife, Post-Raid Cleaner, Regimes & Civil Wars, Companion Pets & Frontier Transport — <120KB Save & 30Hz===60Hz Parity)',fn:async()=>{const r=runWave32LiveBridgeLifeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 264 (Wave 32 Society UI — Government/Regimes/Civil War & Companion Pets/Horse Stable/Civic Landmarks in CivicDynastyTab)',fn:async()=>{const r=runWave32SocietyRegimesPetsUiTests();if(r.failed>0)throw new Error(r.summary);currentSuiteAssertions+=r.passed;return r.summary}},
  {name:'Suite 265 (Wave 32 Research UI — 6-Era 22-Node Deep Tech Tree, Norland Physical Knowledge Books & AI Innovation Lab / Mechs in ResearchTradeModal)',fn:async()=>{runWave32TechBooksLabUiTests();currentSuiteAssertions+=6;return 'Wave 32 Track 3 ResearchTradeModal Deep Tech Tree, Physical Books & AI Innovation Lab / Mechs UI verified'}},
  {name:'Suite 266 (Wave 32 1-Tap TileContextCard — Layered Defense Cover/Turrets/IEDs, Paid Wall Tier-Up Wood->Stone->Steel, Hospital Bed Rest & Riverbank Pier)',fn:async()=>{const r=await runWave32TileFrontierUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 267 (Wave 32 Out-of-the-Box Emergent Sandbox — AI Schism/Machine Awakening, 6 Forbidden Lab Accidental Inventions, Exiled Nemesis Rivals & Underground Black Market)',fn:async()=>{const r=await runWave32EmergentSandboxEventsTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 268 (Wave 33 Live Bridge Emergent Sandbox — Day 10+ AI Schism, Forbidden Lab, Exiled Nemesis Returns & Black Market Heat — <116KB Save & 30Hz===60Hz Parity)',fn:async()=>{const r=runWave33LiveEmergentBridgeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 269 (Wave 33 RimWorld Weapons & Layered Power Armor — 10 Weapons, 7 Quality Tiers, Sharp/Blunt/Heat 3-Tier Armor Roll, Flak->Cataphract, Shield Belts & Zero Arbitrage)',fn:async()=>{const r=await runWave33RimworldWeaponsArmorTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 270 (Wave 33 Underground Black Market, Exiled Nemesis Rivals & AI Schism UI in WorldModal — 390x844 Zero-Overflow, >=44px & Zero Mutation)',fn:async()=>{const r=await runWave33BlackMarketNemesisUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 271 (Wave 33 Leader LLM Emergent Sandbox Directives — trigger_lab_experiment, parley_nemesis & mediate_ai_schism — <=1650 Brief & Crew Isolation)',fn:async()=>{const r=await runWave33LlmEmergentArmorTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 272 (Wave 34 Live RimWorld Power Armor, Shield Belts & 3-Tier Armor Rolls in engine.ts — EMP Pop, Recharge Parity & Zero Freebies)',fn:async()=>{const r=await runWave34LiveArmorEngineTests();if(!r.passed)throw new Error(r.detail);currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 273 (Wave 34 2.5D Power Armor Silhouettes, Glowing Shield Belt Domes, 6 Forbidden Lab Marvels & Nemesis Badges in renderer.ts)',fn:async()=>{const r=runWave34ArmorMarvels25dTests();if(r.failed>0)throw new Error(`Wave 34 2.5D failed ${r.failed} checks`);currentSuiteAssertions+=r.passed;return `Wave 34 2.5D Power Armor, Shield Belt domes, Forbidden Lab marvels & Nemesis crest verified (${r.passed} assertions, 0 Math.random, 0 NaN, Suite 203 clean)`}},
  {name:'Suite 274 (Wave 34 RimWorld Layered Power Armor & Shield Belt Armory UI in WeaponOrders — 10 Weapons, 7 Quality Tiers, >=44px & Zero Freebies)',fn:async()=>{const r=await runWave34ArmoryPowerUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 275 (Wave 34 Multi-Colony Echo Federation — Defense Pacts, Zero-Arbitrage Inter-Colony Convoys, Coalition Raids & Secession Crises)',fn:async()=>{const r=await runWave34MultiColonyFederationTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 276 (Wave 35 Live Echo Federation Bridge — Day 10+ Convoys, Council Votes, Coalition Raids & Secession Crises — <116KB Save & 30Hz===60Hz Parity)',fn:async()=>{const r=runWave35LiveFederationBridgeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 277 (Wave 35 Echo Federation Council, Inter-Colony Convoys & Coalition Wars UI in WorldModal — 390x844 Zero-Overflow, >=44px & Zero Mutation)',fn:async()=>{const r=await runWave35FederationWorldUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 278 (Wave 35 Autopilot Power Armor/Shield Belts & Federation Leader LLM Directives — Day 10+ Shields, <=1650 Brief & Crew Isolation)',fn:async()=>{const r=await runWave35AutoArmorFedAiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 279 (Wave 35 RimWorld Structures, Furniture Comfort Links, Temperature Cold-Chain & Recreation Depth — Zero Arbitrage & <4KB Save)',fn:async()=>{const r=await runWave35StructuresTempTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 280 (Wave 36 Live Structures/Furniture/Temperature Bridge — Day 8+ Cold-Chain Freezer, Passive Cooler Fuel, Room Comfort — <116KB Save & 30Hz===60Hz Parity)',fn:async()=>{const r=runWave36LiveStructTempBridgeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 281 (Wave 36 2.5D RimWorld Structures, Furniture, Temperature & Recreation Visuals in renderer.ts — 0 Math.random, 0 NaN & Suite 203 Clean)',fn:async()=>{const r=runWave36StructTemp25dTests();if(r.failed>0)throw new Error(`Wave 36 2.5D failed ${r.failed} checks`);currentSuiteAssertions+=r.passed;return `Wave 36 2.5D Structures/Furniture/Temp/Recreation verified (${r.passed} assertions, 0 Math.random, 0 NaN, Suite 203 clean)`}},
  {name:'Suite 282 (Wave 36 1-Tap Room Comfort, Cold-Chain Freezer & Autodoor/Cooler Controls in TileContextCard — >=44px, Zero Mutation & Suites 211/224/266 Clean)',fn:async()=>{const r=await runWave36TileComfortUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 283 (Wave 36 RimWorld Comms Console, Orbital Trade Beacon & Chemfuel Transport Pods — Zero Arbitrage & <4KB Save)',fn:async()=>{const r=await runWave36CommsOrbitalPodsTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 284 (Wave 37 Live Comms Console, Orbital Trade Beacon & Chemfuel Transport Pods Bridge — Day 10+ Rotation, <116KB Save & 30Hz===60Hz Parity)',fn:async()=>{const r=runWave37LiveCommsPodsBridgeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 285 (Wave 37 Orbital Trade Ships, Comms Console & Transport Pods UI in ResearchTradeModal — >=44px, Zero Arbitrage & Suite 232 Clean)',fn:async()=>{const r=runWave37OrbitalPodsUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 286 (Wave 37 2.5D Comms Console Dish, Orbital Trade Beacon Radius-7 & Pod Launcher Launch Streak in renderer.ts — 0 Math.random & Suite 203 Clean)',fn:async()=>{const r=runWave37OrbitalPods25dTests();if(r.failed>0)throw new Error(`Wave 37 2.5D failed ${r.failed} checks`);currentSuiteAssertions+=r.passed;return `Wave 37 2.5D Comms Console, Orbital Beacon & Pod Launcher verified (${r.passed} assertions, 0 Math.random, 0 NaN, Suite 203 clean)`}},
  {name:'Suite 287 (Wave 37 RimWorld Anomaly Void Monolith/Containment & Odyssey Modular Gravship 5 Landmarks — Zero Freebies & <4KB Save)',fn:async()=>{const r=await runWave37AnomalyOdysseyTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 288 (Wave 38 Live Anomaly Void Monolith/Containment & Odyssey Gravship Bridge — Day 12+ Escape Checks, <116KB Save & 30Hz===60Hz Parity)',fn:async()=>{const r=runWave38LiveAnomOdysBridgeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 289 (Wave 38 Odyssey Gravship Expeditions & Anomaly Containment UI in WorldModal — 390x844 Zero-Overflow, >=44px & Zero Mutation)',fn:async()=>{const r=await runWave38AnomOdysWorldUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 290 (Wave 38 2.5D Void Monolith, Containment Cells/Bioferrite Harvester & Modular Gravship Pad in renderer.ts — 0 Math.random & Suite 203 Clean)',fn:async()=>{const r=runWave38AnomOdys25dTests();if(r.failed>0)throw new Error(`Wave 38 2.5D failed ${r.failed} checks`);currentSuiteAssertions+=r.passed;return `Wave 38 2.5D Void Monolith, Containment Cells & Modular Gravship verified (${r.passed} assertions, 0 Math.random, 0 NaN, Suite 203 clean)`}},
  {name:'Suite 291 (Wave 38 Leader LLM Orbital/Pods & Anomaly/Gravship Directives — launch_transport_pod, launch_gravship_expedition & reinforce_containment)',fn:async()=>{const r=await runWave38LlmOrbitalAnomTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 292 (Wave 39 Live Norland Noble Court, 3-Day Steward Mandates, Schemer Intrigue & Biotech Helper Mechs Bridge — <116KB Save & 30Hz===60Hz Parity)',fn:async()=>{const r=runWave39LiveCourtMechsBridgeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 293 (Wave 39 Norland Noble Court, 3-Day Mandates, Mortal Knowledge Books & Biotech Helper Mech Bay UI in CivicDynastyTab — >=44px & Zero Mutation)',fn:async()=>{const r=runWave39CourtMechsUiTests();if(r.failed>0)throw new Error(r.summary);currentSuiteAssertions+=r.passed;return r.summary}},
  {name:'Suite 294 (Wave 39 2.5D Mech Gestator, Agrihand/Lifter/Constructoid Helper Mechs & Noble Steward/Schemer Auras in renderer.ts — 0 Math.random & Suite 203 Clean)',fn:async()=>{const r=runWave39MechsCourt25dTests();if(r.failed>0)throw new Error(`Wave 39 2.5D failed ${r.failed} checks`);currentSuiteAssertions+=r.passed;return `Wave 39 2.5D Mech Gestator, Helper Mechs & Noble Court visuals verified (${r.passed} assertions, 0 Math.random, 0 NaN, Suite 203 clean)`}},
  {name:'Suite 295 (Wave 39 Autopilot Cold-Chain/Comfort Scaling & Biotech Helper Mech Gestation in autoIndustry.ts — Day 10+ Shields & Zero Freebies)',fn:async()=>{const r=await runWave39AutoColdMechsTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 296 (Wave 40 RimWorld Strategic Enemy Sieges, Sappers & Breachers AI — 4 Archetypes, 18s Mortar Shelling, Counter-Battery & Zero Enemy Nerfs)',fn:async()=>{const r=await runWave40StrategicSiegeAiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 297 (Wave 40 Leader LLM Norland Court & Biotech Helper Mechs Directives — renew_steward_mandate, counter_schemer_plot & gestate_helper_mech)',fn:async()=>{const r=await runWave40LlmCourtMechsTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 298 (Wave 40 Living Multi-District City Planning in neighborhood.ts — 4 Named Quarters, Day 14+ Real-Cost Blueprints & Path Clearance)',fn:async()=>{const r=runWave40DistrictPlannerTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 299 (Wave 40 Civilization Pulse & Mobile WatchBar UX Polish — 390x844/844x390 Zero-Clutter, >=44px & Suite 237 Clean)',fn:async()=>{const r=runWave40WatchBarPolishTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 300 (Wave 41 Live Strategic Enemy Sieges/Sappers/Breachers Bridge — Day 5+ Lazy-Init, 18s Mortar Shelling, Paid Counter-Battery & 30Hz===60Hz Parity)',fn:async()=>{const r=runWave41LiveSiegeAiBridgeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 301 (Wave 41 2.5D Strategic Siege Visuals in renderer.ts — Sandbag Mortar Camp, Incoming Reticle/Tracer, Sapper Dust & Breacher EMP Ring, 0 Math.random)',fn:async()=>{const r=runWave41SiegeFx25dTests();if(r.failed>0)throw new Error(`Wave 41 2.5D Siege FX failed ${r.failed} checks`);currentSuiteAssertions+=r.passed;return `Wave 41 2.5D Siege FX verified (${r.passed} assertions, 0 Math.random, 0 NaN, Suite 203 clean)`}},
  {name:'Suite 302 (Wave 41 Active Siege Counter-Battery & Tactical Threat Intel UI in WorldModal — 390x844/844x390, >=44px & Zero Mutation)',fn:async()=>{const r=await runWave41SiegeCmdUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 303 (Wave 41 Leader LLM Strategic Siege Directives in adviser.ts — fire_counter_battery & order_siege_sortie, <=1650 Brief & Crew Isolated)',fn:async()=>{const r=await runWave41LlmSiegeDirTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 304 (Wave 42 Autopilot Strategic Siege Response in autoIndustry.ts — Paid Counter-Battery, Sortie & Day 12+ Blind-Spot Fortification)',fn:async()=>{const r=await runWave42AutoSiegeRespTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 305 (Wave 42 Live Multi-District City Planner Bridge — Day 14+ 4 Quarters, 373B Payload, <116KB Save & 30Hz===60Hz Parity)',fn:async()=>{const r=runWave42LiveDistrictsBridgeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 306 (Wave 42 2.5D Multi-District Quarter Banners & Street Lanterns in renderer.ts — 4 Quarters, 0 Math.random & Suite 203 Clean)',fn:async()=>{const r=runWave42QuarterFx25dTests();if(r.failed>0)throw new Error(`Wave 42 2.5D Quarter FX failed ${r.failed} checks`);currentSuiteAssertions+=r.passed;return `Wave 42 2.5D Quarter Banners verified (${r.passed} assertions, 0 Math.random, 0 NaN, Suite 203 clean)`}},
  {name:'Suite 307 (Wave 42 1-Tap District Quarter & Siege Fortification Tile Inspector in TileContextCard — >=44px, Paid Fortify & Zero Mutation)',fn:async()=>{const r=await runWave42TileDistrictUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 308 (Wave 43 Open-Ended Colony Experimental Innovation Engine — 12 Innovations, 6 Domains, Real Costs, Eureka/Setback & <2KB Save)',fn:async()=>{const r=await runWave43ExperimentalInnovationTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 309 (Wave 43 Live Marriages, Child Schooling & Experimental Innovation Bridge — Day 12+/14+, 493B Payload, <116KB Save & 30Hz===60Hz)',fn:async()=>{const r=runWave43LiveDynastyKidsBridgeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 310 (Wave 43 2.5D Wedding Arch, Child Schooling & Innovation Lab Hologram in renderer.ts — 0 Math.random, 0 NaN & Suite 203 Clean)',fn:async()=>{const r=runWave43WeddingKids25dTests();if(r.failed>0)throw new Error(`Wave 43 2.5D failed ${r.failed} checks`);currentSuiteAssertions+=r.passed;return `Wave 43 2.5D Wedding/Kids/Hologram visuals verified (${r.passed} assertions, 0 Math.random, 0 NaN, Suite 203 clean)`}},
  {name:'Suite 311 (Wave 43 Dynasty Marriages/Schooling & Experimental Innovation Lab UI in CivicDynastyTab — >=44px, Paid Funding & Zero Mutation)',fn:async()=>{const r=runWave43DynastyInnovUiTests();if(r.failed>0)throw new Error(r.summary);currentSuiteAssertions+=r.passed;return r.summary}},
  {name:'Suite 312 (Wave 44 Leader LLM Free-Thinking Innovation & Dynasty Directives in adviser.ts — fund_innovation, sponsor_schooling & propose_frontier_doctrine)',fn:async()=>{const r=await runWave44LlmInnovDynTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 313 (Wave 44 Autopilot Experimental Innovation Funding & Child Mentorship in autoIndustry.ts — Day 14+ Shields & Zero Freebies)',fn:async()=>{const r=await runWave44AutoInnovDynTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 314 (Wave 44 Live AI Mind Innovation & Dynasty Debate Stream in AiMindFeedPanel — Filter Chips, >=44px & Zero Mutation)',fn:async()=>{const r=runWave44AiMindInnovUiTests();if(r.failed>0)throw new Error(r.summary);currentSuiteAssertions+=r.passed;return r.summary}},
  {name:'Suite 315 (Wave 44 Maritime Viking/Merchant Ships, Norland Market Saturation & World Climate Shocks Core — Zero Arbitrage & <2.5KB Save)',fn:async()=>{const r=await runWave44MaritimeTradePoliticsTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 316 (Wave 45 Alien Salvage & Xeno-Tech Ascension Core — Raid Discovery, 4 Alien Domains, Xeno-Androids, Zero Arbitrage & <2.5KB Save)',fn:async()=>{const r=await runWave45AlienTechAscensionTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 317 (Wave 45 Live Maritime Galleons, Viking Sea-Raiders & Norland Market Shocks Bridge — Day 10+, 528B Payload, <116KB Save & 30Hz===60Hz)',fn:async()=>{const r=await runWave45LiveMaritimeBridgeTests();currentSuiteAssertions+=r.assertions;return r.detail}},
  {name:'Suite 318 (Wave 45 2.5D Maritime Merchant Galleons, Viking Longships & Climate Shock FX in renderer.ts — 0 Math.random, 0 NaN & Suite 203 Clean)',fn:async()=>{const r=runWave45RendererMaritimeShipsTests();if(r.failed>0)throw new Error(`Wave 45 2.5D Maritime failed ${r.failed} checks`);currentSuiteAssertions+=r.passed;return `Wave 45 2.5D Maritime Ships verified (${r.passed} assertions, fully deterministic, 0 NaN, Suite 203 clean)`}},
  {name:'Suite 319 (Wave 45 Mobile Maritime Harbor, Viking Sea-Raid Parley & Norland Market Speculation UI in WorldModal — >=44px & Zero Mutation)',fn:async()=>{const r=await runWave45MaritimePortUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 320 (Wave 46 2.5D Volumetric Visual Overhaul in renderer.ts — Living Moving Kids, Sandbags, Traps/IEDs, Tables, Crops, Turrets/Mortars & Animals)',fn:async()=>{const r=runWave46RendererVolumetric25dTests();if(r.failed>0)throw new Error(`Wave 46 2.5D Volumetric failed ${r.failed} checks`);currentSuiteAssertions+=r.passed;return `Wave 46 2.5D Volumetric Visual Overhaul verified (${r.passed} assertions, fully deterministic, 0 NaN, Suite 203 clean)`}},
  {name:'Suite 321 (Wave 46 7-Stage Civilization Mission Director, Anti-Stuck Chopping/Mining Watchdog & Tech Completion Strategist in autoIndustry.ts)',fn:async()=>{const r=await runWave46TechCivMissionTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 322 (Wave 46 Dynamic Storyteller & Surprise Events Engine — 13 RimWorld/Norland Archetypes, Zero Freebies & <2.5KB Save)',fn:async()=>{const r=await runWave46DynamicStorytellerTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 323 (Wave 46 Live Alien Salvage, Xeno-Decoding Lab & Living Moving Children 8-Day Adult Graduation Bridge — <116KB Save & 30Hz===60Hz)',fn:async()=>{const r=await runWave46LiveAlienKidsBridgeTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 324 (Wave 47 P0 Day-63 Stuck-Blueprint Anti-Deadlock, Growing Stockpiles, 3 Specialized Storage Rooms, Grid City & Diverse Defenses)',fn:async()=>{const r=await runWave47Day63GridCityAntiDeadlockTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 325 (Wave 47 Live Dynamic Storyteller Bridge, Alien Crash Rumor Boost & Surprise Event LiveDramaRibbon — >=44px, <116KB Save & 30Hz===60Hz)',fn:async()=>{const r=await runWave47LiveStorytellerBridgeUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 326 (Wave 47 Mobile Xeno-Decoding Lab, Alien Arsenal & Xeno-Android Ascension UI in ResearchTradeModal — >=44px & Zero Mutation)',fn:async()=>{const r=await runWave47AlienLabUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 327 (Wave 47 2.5D Xeno-Androids, Alien Tech Structures & Rich Organized Room Interiors in renderer.ts — 0 Math.random, 0 NaN & Suite 203 Clean)',fn:async()=>{const r=runWave47RendererAlienInteriorsTests();if(r.failed>0)throw new Error(`Wave 47 2.5D Alien & Interiors failed ${r.failed} checks`);currentSuiteAssertions+=r.passed;return `Wave 47 2.5D Alien Tech, Xeno-Androids & Organized Room Interiors verified (${r.passed} assertions, fully deterministic, 0 NaN, Suite 203 clean)`}},
  {name:'Suite 328 (Wave 48 Physical Buildable Alien Production, +5000W Zero-Point Power, Self-Healing Bio-Alloy Walls & Children School Desk in engine.ts)',fn:async()=>{const r=runWave48AlienBuildMachinesTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 329 (Wave 48 Master City Grid 2-Tile Avenues, Automated Indoor Children Schoolhouse/Playroom & Physical Alien Facility Auto-Builder)',fn:async()=>{const r=runWave48MasterCitySchoolTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 330 (Wave 48 P0 Zero-Teleport Smooth-Walking Named Children & Full 2.5D Art for All 10 Physical Alien & Schoolhouse Structures in renderer.ts)',fn:async()=>{const r=runWave48RendererSmoothKidsAlienTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 331 (Wave 48 Mobile Build Menu SVG Icons & 1-Tap Alien Machine / Schoolhouse Tile Inspector UI in BuildIcon & TileContextCard — >=44px & Zero Mutation)',fn:async()=>{const r=runWave48AlienBuildTileUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 332 (Wave 49 Leader LLM Alien Forge, Masterplan City & Schoolhouse Strategic Directives in adviser.ts — <=1650 Brief & Crew Isolation)',fn:async()=>{const r=await runWave49LlmAlienCityTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 333 (Wave 49 Live Physical Schoolhouse, Xeno-Lab, Dream-Dome, Grav-Pad & Phase-Gate Synergy Bridge + Save Diet Hardening — <105KB Save & 30Hz===60Hz)',fn:async()=>{const r=runWave49LiveAlienSchoolTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 334 (Wave 49 Frontier Daughter Colonies & Off-World Planet Migration Core — 3 Specializations, 4 Exoplanets, Heirloom Carryover & <2.5KB Save)',fn:async()=>{const r=runWave49OffworldMigrationTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 335 (Wave 49 7-Stage Mission, Master City Grid, Schoolhouse & Physical Alien Facility HUD in EraForgeRoadmapModal & WatchBar — >=44px & Zero Mutation)',fn:async()=>{const r=runWave49UiCitySchoolHudTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 336 (Wave 50 Live Daughter Colonies, Frontier Raid Relief & Off-World Exoplanet Migration Bridge + Save Deduplication — <1.4KB Payload, <105KB Save & 30Hz===60Hz)',fn:async()=>{const r=await runWave50LiveOffworldBridgeTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 337 (Wave 50 Mobile Daughter Colonies Founding/Upgrade/Defense & Off-World Exoplanet Migration Launch UI in WorldModal — >=44px & Zero Mutation)',fn:async()=>{const r=await runWave50OffworldColoniesUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 338 (Wave 50 2.5D Daughter Colony Supply Shuttles, Frontier Raid Distress Beacons & Off-World Warp Launch FX in renderer.ts — 0 Math.random, 0 NaN & Suite 203 Clean)',fn:async()=>{const r=await runWave50RendererOffworldFxTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 339 (Wave 50 Leader LLM & Autopilot Daughter Colony Defense, Autonomous Outpost Chartering & Off-World Readiness in adviser.ts & autoIndustry.ts — <=1650 Brief & Crew Isolation)',fn:async()=>{const r=await runWave50LlmAutoExpansionTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 340 (Wave 51 Real Playable New-World Exoplanet Colony Engine in mapGen.ts — 4 Exoplanets Terrain/Biome Modifiers, Dynasty/Android/Book/Blueprint Carryover & Zero Freebies)',fn:async()=>{const r=await runWave51ExoplanetNewWorldTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 341 (Wave 51 Live Active Exoplanet Daily World Modifiers & Legacy Save Continuity in liveRuntimeBridge.ts & storage.ts — World #1 Isolation, <105KB Save & 30Hz===60Hz)',fn:async()=>{const r=await runWave51LiveExoplanetBridgeTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 342 (Wave 51 2.5D Volumetric Exoplanet Atmosphere, Alien Sky Tints & Planetary Landmarks in renderer.ts — World #1 No-Op, 0 Math.random, 0 NaN & Suite 203 Clean)',fn:async()=>{const r=await runWave51RendererExoplanetFxTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 343 (Wave 51 Interstellar Legacy TitleDashboard Banner & Active Exoplanet HUD in EraForgeRoadmapModal — SSR Verified, >=44px & Zero Mutation)',fn:async()=>{const r=await runWave51ExoplanetLegacyUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 344 (Wave 52 Living World Rival Empire Geopolitics, Ideoligion Missionaries, Crusade Ultimatums & Peace Summits Core — Zero Nerfs & <2.0KB Save)',fn:async()=>{const r=await runWave52RivalGeopoliticsTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 345 (Wave 52 Seasonal Grand Festivals, Milestone Ceremonies & Colonist Life-Story Memoirs / Memorial Hall Core — Zero Freebies & <2.0KB Save)',fn:async()=>{const r=await runWave52LivingTownMemoirsTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 346 (Wave 52 Live Playable New-World Exoplanet Touchdown Pipeline in App.tsx & WorldModal.tsx — All 4 Exoplanets, Save Continuity & >=44px)',fn:async()=>{const r=await runWave52AppNewWorldLaunchTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 347 (Wave 52 Cross-Biome Autonomous Multi-District Civilization Scaling, Thermal/Hydroponics Resilience & Zero-Stall Recovery across Temperate/Tundra/Desert)',fn:async()=>{const r=await runWave52AutonomousDistrictScaleTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 348 (Wave 53 Live Rival Empire Geopolitics & Seasonal Town Festivals/Memoirs Bridge + Save Continuity — Day 1-7 Isolation, <105KB Save & 30Hz===60Hz)',fn:async()=>{const r=await runWave53LiveGeoTownBridgeTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 349 (Wave 53 Mobile Rival Geopolitics Council in WorldModal & Colonist Memoirs / Memorial Hall / Town Festivals UI in CharacterProfileModal — >=44px & Zero Mutation)',fn:async()=>{const r=await runWave53GeoMemoirsUiTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 350 (Wave 53 2.5D Seasonal Grand Festival Parades, Floating Lanterns, Milestone Pavilions & Rival Crusade Banners in renderer.ts — 0 Math.random, 0 NaN & Suite 203 Clean)',fn:async()=>{const r=await runWave53RendererFestivalGeoFxTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 351 (Wave 53 Leader LLM & Autopilot Proactive Geopolitics Diplomacy & Seasonal Town Festivals in adviser.ts & autoIndustry.ts — <=1650 Brief & Crew Isolation)',fn:async()=>{const r=await runWave53LlmGeoFestivalTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 352 (Wave 54 Mobile Build Drawer Quick-Filters & Power/Alien/Schoolhouse/Defense Placement Guide in App.tsx — >=44px, 0 Snake Case & <=165kB Entry)',fn:async()=>{const r=await runWave54MobileBuildHudPolishTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 353 (Wave 54 Mobile AI Mind Clarity Filters, Plain-English Speaker Badges & Live Drama Ribbon Priority Pills — SSR Verified, >=44px & Zero Mutation)',fn:async()=>{const r=await runWave54AiMindDramaUxPolishTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 354 (Wave 54 Mobile WatchBar Zero-Overlap Audit & Civilization Tech-to-Alien Ascension Path Strip in ResearchTradeModal — SSR Verified, >=44px & Zero Mutation)',fn:async()=>{const r=await runWave54WatchResearchUxPolishTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 355 (Wave 54 Mobile Tile Inspector 6-Tile Power Proximity & Output Clarity + Society Overview Banner in TileContextCard & SocietyModal — SSR Verified, >=44px)',fn:async()=>{const r=await runWave54SocietyTileUxPolishTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 356 (Wave 55 Multi-Biome & World #2 Exoplanet Autopilot Stress Benchmark across Temperate/Tundra/Desert + Gaia/Archon — 0 Flags, Smooth Kids & Lossless Save)',fn:async()=>{const r=await runWave55MultiBiomeStressBenchTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 357 (Wave 56 Starship 6/6 Completion Anti-Deadlock, Unblocked Schoolhouse/Alien Facilities & Early Classic/Desert Survival Build Order in neighborhood.ts)',fn:async()=>{const r=await runWave56ShipSchoolDefenseFixTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 358 (Wave 56 Proactive Paid Day 14+ Alien Salvage Raids, Xeno-Decoding, Component Fabrication & Classic/Desert Arming in autoIndustry.ts)',fn:async()=>{const r=await runWave56AlienRaidSupplyFixTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 359 (Wave 56 Hard <10KB 20-Subsystem livingExpansion Diet, Earned Major Raid Alien Salvage & Lean Non-Colony Pawn Saves in liveRuntimeBridge.ts & storage.ts)',fn:async()=>{const r=await runWave56LiveAlienDietFixTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 360 (Wave 56 World #2+ Exoplanet decodedAlienBlueprints / carriedAlienBlueprints Hydration into livingExpansion.alienAscension in mapGen.ts)',fn:async()=>{const r=await runWave56ExoplanetBlueprintCarryFixTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 361 (Wave 57 Zero-Teleport Continuous Smooth Child Walking & 2-Decimal Float Persistence in liveRuntimeBridge.ts — 0 Teleports, 30Hz===60Hz & <9.6KB Diet)',fn:async()=>{const r=await runWave57SmoothKidsBridgeTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 362 (Wave 57 Zero-Teleport 2.5D Live Child Tracking & Smooth Dawn/Dusk Transition in renderer.ts — <=0.14*TILE_SIZE, 0 Math.random & Suite 203 Clean)',fn:async()=>{const r=await runWave57SmoothKidsRendererTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 363 (Wave 57 Zero-Gabut Day 4+ Proactive Woodcutting/Mining, 3-Tier Indoor Schoolhouse & Unblocked Physical Alien Facilities in neighborhood.ts & proactiveColonySteward.ts)',fn:async()=>{const r=await runWave57ZeroGabutGatheringTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 364 (Wave 57 Day 12+ 8-Component Alien Supply Target & Classic Desert/Tundra Early Survival Arming in autoIndustry.ts — 0 Freebies & Suite 61/110 Clean)',fn:async()=>{const r=await runWave57CompAlienClassicFixTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 365 (Wave 59 Mobile HUD Zero-Overlap, Offline Zero-Error Fonts & Build Drawer 44px Quick-Filter Guide in App.tsx, index.css, CombatOrders.tsx & index.html)',fn:async()=>{const r=await runWave59MobileHudZeroOverlapTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 366 (Wave 59 AI Mind Feed & PhoneBrain Zero-Truncation 390x844 Mobile Polish — SSR Verified, >=44px & 0 Raw snake_case)',fn:async()=>{const r=await runWave59AiMindZeroTruncationTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 367 (Wave 59 2.5D Canvas Speech Bubble & Floating Text HUD Safe-Zone Clamping across 390x844 & 844x390 in renderer.ts — 0 Math.random & Suite 203 Clean)',fn:async()=>{const r=await runWave59SpeechHudClampTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 368 (Wave 61 RimWorld Disease/Immunity Race, 6 Bionic Organs Surgery & 7-Tier Masterwork/Legendary Quality Core — Zero Arbitrage & <2.5KB Save)',fn:async()=>{const r=await runWave61RimworldMedQualTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 369 (Wave 61 RimWorld 3-Tier Mental Breaks + Catharsis, 7-Kind Joy Variety/Tolerance, 7-Tier Room Impressiveness & 6 High-Mood Inspirations Core — <2.5KB Save)',fn:async()=>{const r=await runWave61RimworldMoodMentalTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 370 (Wave 61 Galactic Star-Sectors, 5 Alien Civilizations, Orbital Megastructures & 4 Parallel Universes Multiverse Expansion Core — Zero Arbitrage & <3KB Save)',fn:async()=>{const r=await runWave61MultiUniverseCoreTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 371 (Wave 61 2.5D Volumetric Med/Quality/Inspiration/Multiverse Rift FX & 390x844 Plans/Watch Speech Clearance in renderer.ts — 0 Math.random & Suite 203 Clean)',fn:async()=>{const r=await runWave61RendererMedQualFxTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 372 (Wave 62 Live RimWorld Disease/Immunity, Bionic Organs, 7-Tier Quality & Mood/Mental/Rooms/Joy/Inspirations Bridge + <9.6KB Diet — 30Hz===60Hz & <115KB Save)',fn:async()=>{const r=await runWave62LiveMedMoodBridgeTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 373 (Wave 62 Mobile Clinic/Disease/Bionics/Joy/Mental/Inspirations UI in CharacterProfileModal & Room Impressiveness/Quality Card in TileContextCard — SSR, >=44px & Zero Mutation)',fn:async()=>{const r=await runWave62UiMedMoodQualTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 374 (Wave 62 Autopilot Outbreak Tending, Inspired Masterwork Crafting, Bionic Surgery & Leader LLM Medical/Mood Directives in autoIndustry.ts & adviser.ts — <=1650 Brief & Crew Isolation)',fn:async()=>{const r=await runWave62AutoLlmMedMoodTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 375 (Wave 62 Deep RimWorld Soil Fertility, Crop Blight, Toxic Fallout/Volcanic Winter, 4-Tier Animal Training/Bonding & Pack-Animal World Caravans/Quests Core — <2.5KB Save)',fn:async()=>{const r=await runWave62RimworldAgriTamingTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 376 (Wave 63 Live RimWorld Soil Fertility, Crop Blight, Prolonged Hazards, Animal Training/Bonding & Pack-Animal Caravans/6 Quests Bridge + <9.6KB Diet — 30Hz===60Hz & <115KB Save)',fn:async()=>{const r=await runWave63LiveAgriCaravanBridgeTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 377 (Wave 63 Mobile Pack-Animal World Caravans/6 Quests UI in WorldModal & Soil Fertility/Crop Blight/4-Tier Animal Training UI in CivicDynastyTab — SSR, >=44px & Zero Mutation)',fn:async()=>{const r=await runWave63UiAgriCaravansTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 378 (Wave 63 Autopilot Crop Blight Quarantine, Animal Training & Autonomous Pack-Animal Quest Caravans + Leader LLM Agri Directives in autoIndustry.ts & adviser.ts — <=1650 Brief & Crew Isolation)',fn:async()=>{const r=await runWave63AutoLlmAgriCaravanTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 379 (Wave 63 2.5D Volumetric Crop Blight Spores, Climate Hazard Atmospheres, Trained Companion Pack-Saddles/Collars & Pack-Animal Caravan Silhouettes in renderer.ts — 0 Math.random & Suite 203 Clean)',fn:async()=>{const r=await runWave63RendererAgriCaravanFxTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 380 (Wave 64 RimWorld Mechanoid Hives & Clusters Core — Auto-Mortars, Proximity/Countdown Activators, High/Low Bullet Shields, Psychic Suppressor, Defoliator, Toxic Spewer, 4 Mechs & EMP Adaptation — 0 Enemy Nerfs & <2.5KB Save)',fn:async()=>{const r=await runWave64MechanoidClustersCoreTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 381 (Wave 64 RimWorld Royalty Imperial Titles, Throne Rooms, 5 Meditation Focuses, Neural Heat/Psyfocus, 8 Tactical Psycasts & 3 Imperial Permits Core — Zero Arbitrage & <2.5KB Save)',fn:async()=>{const r=await runWave64RoyaltyPsycastsCoreTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 382 (Wave 64 RimWorld Biotech Xenogenetics, 12 Heritable Genes & Exact -5..+5 Metabolic Efficiency, Gene Extractor, Xenogerms, Mechanitor Bandwidth, 4 Combat Mechs & Toxic Wastepacks Core — <2.5KB Save)',fn:async()=>{const r=await runWave64BiotechXenogeneticsCoreTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 383 (Wave 64 RimWorld Deep Ideology Precepts, 8 Memes, 12 Precepts, Moral Guide Certainty Conversion, 5 Altar Rituals & 3 Sacred Relic Hunt Chains Core — Zero Arbitrage & <2.5KB Save)',fn:async()=>{const r=await runWave64IdeologyPreceptsCoreTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 384 (Wave 65 Live Mechanoid Clusters & Royalty Imperial Titles / 8 Tactical Psycasts / 3 Imperial Permits Bridge + <9.6KB Diet — 30Hz===60Hz & <115KB Save)',fn:async()=>{const r=await runWave65LiveMechRoyaltyBridgeTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 385 (Wave 65 Mobile Mechanoid Cluster Tactical Radar/Strike Deck in WorldModal & Imperial Title/Throne/8 Psycasts/3 Permits Deck in CharacterProfileModal — SSR, >=44px & Zero Mutation)',fn:async()=>{const r=await runWave65UiMechRoyaltyTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 386 (Wave 65 Autopilot Mechanoid EMP/Assault/Salvage & Royalty Bestowing/Psycasts/Meditation + Leader LLM Directives in autoIndustry.ts & adviser.ts — <=1650 Brief & Crew Isolation)',fn:async()=>{const r=await runWave65AutoLlmMechRoyaltyTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 387 (Wave 65 2.5D Volumetric Mechanoid Clusters, High/Low Bullet Shield Domes, Psychic Suppressor Waves, 4 Mech Silhouettes & Imperial Crown/Throne/Psycast FX in renderer.ts — 0 Math.random & Suite 203 Clean)',fn:async()=>{const r=await runWave65RendererMechRoyaltyFxTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 388 (Wave 66 Live Biotech Xenogenetics / 4 Combat Mechs / Wastepacks & Deep Ideology Precepts / 5 Altar Rituals / 3 Sacred Relic Hunts Bridge + <9.6KB Diet — 30Hz===60Hz & <115KB Save)',fn:async()=>{const r=await runWave66LiveBiotechIdeoBridgeTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 389 (Wave 66 Mobile Biotech Xenogenetics & Combat Mechanitor Deck in ResearchTradeModal & Deep Ideology Precepts / Rituals / Relics Deck in CivicDynastyTab — SSR, >=44px & Zero Mutation)',fn:async()=>{const r=await runWave66UiBiotechIdeoTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 390 (Wave 66 Autopilot Biotech Wastepack Atomizer / Gene Extraction / Combat Mechs & Ideology Altar Rituals / Relic Hunts + Leader LLM Directives in autoIndustry.ts & adviser.ts — <=1650 Brief & Crew Isolation)',fn:async()=>{const r=await runWave66AutoLlmBiotechIdeoTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 391 (Wave 66 2.5D Volumetric Xenogerm DNA Helix, 4 Combat Mechs, Wastepacks/Pollution & Ideology Altar Sanctuary / Sacred Relic Halos / Moral Guide Lantern in renderer.ts — 0 Math.random & Suite 203 Clean)',fn:async()=>{const r=await runWave66RendererBiotechIdeoFxTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 392 (Wave 67 RimWorld Cross-DLC Synergy & Endgame Mechanoid Boss Chains Core — Quality x Power Armor, Court x Royalty x Relics, Diabolus/Warqueen/Apocriton Bosses & Void Psychic Resonance — 0 Enemy Nerfs & <2.5KB Save)',fn:async()=>{const r=await runWave67CrossDlcSynergyCoreTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 393 (Wave 67 Live 7-Tier Quality, Bionic Organs, Biotech Combat Genes & Imperial Royalty Composure in engine.ts — Day 1-7 Bit-Exact, <=1.65x Cap, 0 Enemy Nerfs & 30Hz===60Hz)',fn:async()=>{const r=await runWave67LiveQualityCombatEngineTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 394 (Wave 67 Free-Thinking Individual Sim Minds Core — 8 Life Ambitions & Career Arcs, 4 Organic Civic Factions, Autonomous Cost-Honest Sim Proposals, Multi-Sim Debates & Hands-Free Leader Resolution — <2.5KB Save)',fn:async()=>{const r=await runWave67FreeThinkingSimMindsCoreTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 395 (Wave 67 2.5D Volumetric Diabolus/Warqueen/Apocriton Mechanoid Bosses, Cross-DLC Elite/Void-Relic Auras & HUD-Clamped Sim Ambition Debate Crests in renderer.ts — 0 Math.random & Suite 203 Clean)',fn:async()=>{const r=await runWave67RendererSynergyBossFxTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 396 (Wave 68 Live Cross-DLC Synergy / 3 Unnerfed Mechanoid Bosses & Free-Thinking Individual Sim Minds Bridge + <9.6KB Diet — 30Hz===60Hz & <115KB Save)',fn:async()=>{const r=await runWave68LiveSynergySimMindsBridgeTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 397 (Wave 68 Mobile Mechanoid Boss Command & Cross-DLC Synergy Deck in WorldModal & Free-Thinking Sim Ambitions / 4 Civic Factions / Multi-Sim Debate UI in AiMindFeedPanel — SSR, >=44px & Zero Mutation)',fn:async()=>{const r=await runWave68UiBossSimMindsTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 398 (Wave 68 Autopilot Mechanoid Boss Counterplay / Hands-Free Sim Proposal Governance & Leader LLM Directives in autoIndustry.ts & adviser.ts — <=1650 Brief & Crew Isolation)',fn:async()=>{const r=await runWave68AutoLlmSynergyMindsTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 399 (Wave 68 Multi-Era Autonomous Architectural Evolution — 5 Material Tiers Wood->Stone->Steel->Bio-Alloy->Crystal-Alloy, 5 Megastructure Wings & Day 1->330 Biome-Aware Zero-Stall Planner — Zero Arbitrage & <2KB Save)',fn:async()=>{const r=await runWave68MultiEraArchitecturalEvolutionTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 400 (Wave 69 Live Multi-Era 5-Tier Architectural Evolution & 5 Megastructure Wings Bridge + Wall Self-Repair & Biome Insulation + <9.6KB Diet — 30Hz===60Hz & <115KB Save)',fn:async()=>{const r=await runWave69LiveMultiEraArchBridgeTests();if(!r.passed)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 401 (Wave 69 Mobile Multi-Era 5-Tier Architecture Ladder & 5 Megastructure Wings UI in EraForgeRoadmapModal & TileContextCard — SSR, >=44px, Zero Mutation & Zero Bridge Imports)',fn:async()=>{const r=await runWave69UiMultiEraArchTests();if(!r.passed||r.passed!==r.assertions)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 402 (Wave 69 Autopilot Biome-Aware Multi-Era Architectural Progression & 3 Paid Leader LLM Directives in autoIndustry.ts & adviser.ts — <=1650 Brief & Crew Isolation)',fn:async()=>{const r=await runWave69AutoLlmMultiEraArchTests();if(!r.passed||r.passed!==r.assertions)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
  {name:'Suite 403 (Wave 69 2.5D Volumetric Bio-Alloy / Photonic Crystal-Alloy Citadels, 5 Megastructure Wing Landmarks/Scaffolding & Tundra/Desert Thermal FX in renderer.ts — 0 Math.random & Suite 203 Clean)',fn:async()=>{const r=await runWave69RendererMultiEraArchFxTests();if(!r.passed||r.passed!==r.assertions)throw new Error(r.summary);currentSuiteAssertions+=r.assertions;return r.summary}},
];

export async function runAllTests(opts?: { shardIndex?: number; shardTotal?: number; soloOnly?: boolean }) {
  const results: SuiteResult[] = [];
  let assertionsPassed = 0;
  let assertionsFailed = 0;

  const isTimingBenchmark = (name: string) => name.includes('Performance Benchmark');
  const shardTotal = opts?.shardTotal && opts.shardTotal > 1 ? Math.floor(opts.shardTotal) : 1;
  const shardIndex = opts?.shardIndex !== undefined ? Math.floor(opts.shardIndex) : 0;
  const activeSuites = opts?.soloOnly
    ? SUITES.filter((s) => isTimingBenchmark(s.name))
    : shardTotal > 1
      ? SUITES.filter((s, idx) => !isTimingBenchmark(s.name) && idx % shardTotal === shardIndex)
      : SUITES;

  if (shardTotal === 1 && !opts?.soloOnly) {
    console.log(`Running RimFront Mobile Automated QA & Regression Suite (${SUITES.length} suites)...\n`);
  }

  for (const suite of activeSuites) {
    currentSuiteAssertions = 0;
    const t0 = performance.now();
    try {
      const detail = await suite.fn();
      const durationMs = performance.now() - t0;
      assertionsPassed += currentSuiteAssertions;
      results.push({
        name: suite.name,
        passed: true,
        assertions: currentSuiteAssertions,
        durationMs,
        detail,
      });
      console.log(
        `  PASS  ${suite.name} (${currentSuiteAssertions} assertions, ${durationMs.toFixed(1)}ms)` +
          (detail ? `\n        -> ${detail}` : '')
      );
    } catch (err) {
      const durationMs = performance.now() - t0;
      const msg = err instanceof Error ? err.message : String(err);
      assertionsPassed += Math.max(0, currentSuiteAssertions - 1);
      assertionsFailed += 1;
      results.push({
        name: suite.name,
        passed: false,
        assertions: currentSuiteAssertions,
        durationMs,
        error: msg,
      });
      console.error(
        `  FAIL  ${suite.name} (${durationMs.toFixed(1)}ms)\n        -> ${msg}`
      );
    }
  }

  const suitesPassed = results.filter((r) => r.passed).length;
  const suitesFailed = results.length - suitesPassed;

  return {
    suitesTotal: results.length,
    suitesPassed,
    suitesFailed,
    assertionsTotal: assertionsPassed + assertionsFailed,
    assertionsPassed,
    assertionsFailed,
    results,
  };
}
